/*
 * PIXEL ARENA - 連線層（V0.2）
 *   - 連到 Socket.IO 伺服器、登入玩家資料（hello）、加入公開房間（模式 / 地圖 / 配置）
 *   - 自己的角色：客戶端預測（立刻動）+ 伺服器校正（伺服器說了算）
 *   - 其他玩家與投擲物：在兩個快照之間內插，畫面才會平滑
 *   - 房間內斷線：自動重新連線並用金鑰接回原本的角色；回應伺服器心跳（延遲補償靠它量延遲）
 * 這裡沒有任何傷害、命中、冷卻或拾取判定，那些全在伺服器。
 *
 * 目前地圖一律放在 PA.MAP（這個檔案維護），其他模組在「呼叫當下」讀它，不要在載入時存起來。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, IN = CFG.IN;
  var STEP_MS = 1000 / CFG.TICK_RATE;
  var INTERP_TICKS = CFG.INTERP_TICKS || 2.5;     // 其他玩家的畫面延後幾個 tick（吸收網路抖動）
  var ID_KEY = 'pixel-arena-id-v2';               // {pid, token, name}：這個瀏覽器的玩家身分（V0.2 新增，不動 V0.1 的設定鍵）
  var REQ_TIMEOUT = 6000;
  var FROZEN = FL.GRAB | FL.DOWN | FL.DASH;       // 位置完全由伺服器決定的狀態
  var PIN_BIT = (PA.CHARACTERS && PA.CHARACTERS.pinBit) || 0;        // V0.9.4：被釘住也是（旗標位元用完了，這一個在角色狀態那一欄：row[8]）
  var ACT = PA.ACT;
  // 測試用角色的通關字串：網址的 ?test=xxx（只寫 ?test 就當成 '1'）。伺服器沒開 PA_TEST_CHARS 的話帶了也沒用。
  // 擁有者代碼（V0.4.2）：在「設定 → 擁有者模式」輸入的那一組，存在這個瀏覽器（OWNER_KEY）；網址有 ?test= 的話以網址為準。
  var OWNER_KEY = 'pixel-arena-owner-v1';
  var TEST_KEY = (function () {
    try { var q = new URLSearchParams(window.location.search); if (q.has('test')) return q.get('test') || '1'; } catch (e) { /* 繼續看存檔 */ }
    try { var s = window.localStorage.getItem(OWNER_KEY); return typeof s === 'string' ? s.slice(0, 64) : ''; } catch (e2) { return ''; }
  })();
  // 管理員（V0.36.2，神父的控制台）：網址有沒有 test（單機版要有才開放）；輸入過的管理員代碼只放在這個變數裡，
  // 不存進瀏覽器（重新整理就要再輸入一次），只用來在斷線重連之後自動再驗證一次。
  // 勾了「記住這台裝置」（V0.40.1）：存在瀏覽器的是伺服器發的通行證（PASS_KEY，30 天），不是代碼。
  var PASS_KEY = 'pixel-arena-admin-pass-v1';
  function adminPass() { try { return window.localStorage.getItem(PASS_KEY) || ''; } catch (e) { return ''; } }
  function keepPass(v) { try { if (v) window.localStorage.setItem(PASS_KEY, v); else window.localStorage.removeItem(PASS_KEY); } catch (e) { /* 存不了就只在這次有效 */ } }
  var URL_TEST = (function () { try { return new URLSearchParams(window.location.search).has('test'); } catch (e) { return false; } })();
  var adminCode = '';
  // 快照第 8 欄是「正在做的動作」。滯空與落地硬直期間位置和方向也由伺服器決定。
  function actOf(row) { return (row && row[7]) || 0; }
  // 角色技能的強化作用中（伺服器用旗標告訴我們）：移動預測要乘上同一個倍率
  // V0.8.1：終結技（開幕）的強化也是同一個旗標；是哪一招看伺服器送的 cfu，還沒送到就找角色身上的 buff 或終結技
  function buffMove(f) {
    if (!(f & FL.BUFF) || !Net.char) return 1;
    var C = PA.CHARACTERS, ch = Net.char, mm = Net.me, k = mm && mm.cfu >= 0 ? C.skillByUid(ch, mm.cfu) : null;
    if (!k || (k.kind !== 'buff' && !k.ult)) k = C.skillOfKind(ch, 'buff') || ch.ult;
    return k && k.moveMult ? k.moveMult : 1;
  }
  // 角色被動（血之歡喜）的增益、減益也會改移動速度：狀態在自己那一列的第 9 欄，換算用和伺服器同一個函式
  function passMove() {
    var P = Net.char && Net.char.passive, ps = Net.mine ? (Net.mine[8] || 0) : 0;
    return P && ps ? PA.CHARACTERS.passiveMods(P, ps).moveMult : 1;
  }
  // 按住角色技能瞄準（坍縮）、持續施放（永恆血夜）或蓄力（毀滅之戟）時的移動速度倍率
  // （是哪一格的技能看伺服器送的 cfs；還沒送到的那一瞬間照動作找角色身上那一種技能）
  function holdMove(act) {
    if (act === ACT.UNWRAP) return Net.char && Net.char.gifts ? Net.char.gifts.openMoveMult : 1;      // V0.21（聖誕魔人）：正在拆禮物
    if (act === ACT.KAGURA || act === ACT.HARAE) return 1;      // V0.27（巫女）：倍率已經算在 cm 裡
    if (act === ACT.SWELL) { var sw0 = Net.char && PA.CHARACTERS.skillOfKind(Net.char, 'pop'); return sw0 ? sw0.chargeMoveMult : 1; }      // V0.62（快樂玫瑰）：蓄力
    if (act === ACT.RWIND || act === ACT.RHOLD) { var ir0 = Net.char && PA.CHARACTERS.skillOfKind(Net.char, 'onrush'); return ir0 ? ir0.chargeMoveMult : 1; }      // V0.67（禁軍）：拖著鐧蓄力
    if (act === ACT.MEDIC) return Net.char && Net.char.aux && Net.char.aux.castMoveMult ? Net.char.aux.castMoveMult : 1;      // V0.71（傷害控制）：施放醫療包
    if (act === ACT.CAIM) { var jv0 = Net.char && PA.CHARACTERS.skillOfKind(Net.char, 'javelin'); return jv0 ? jv0.chargeMoveMult : 1; }      // V0.68.1：舉著鐧瞄準
    if (act === ACT.LANCE) { var lk0 = Net.char && PA.CHARACTERS.skillOfKind(Net.char, 'transfix'); return lk0 ? lk0.holdMoveMult : 1; }      // V0.66（月面騎士）：舉槍瞄準，慢慢走（方向照準心，不鎖）
    if (act === ACT.KEEN || act === ACT.WAIL) { var kw0 = Net.char && PA.CHARACTERS.skillOfKind(Net.char, act === ACT.KEEN && Net.setNow() ? 'stillsong' : 'keening'); return kw0 ? (act === ACT.WAIL && kw0.endless ? kw0.endless.moveMult : kw0.chargeMoveMult) : 1; }      // V0.51（女妖）：吟唱、無盡悲嘆
    if (act === ACT.DON) return Net.char && Net.char.guise ? Net.char.guise.donMoveMult : 1;      // V0.17（皮行者）：正在穿皮
    var C = PA.CHARACTERS, ch = Net.char, mm = Net.me, k = !ch || !mm ? null : (mm.cfu >= 0 ? C.skillByUid(ch, mm.cfu) : (mm.cfs >= 0 ? C.skillAt(ch, mm.cfs) : null));
    if (!ch) return 1;
    var chan = act === ACT.SPRAY || act === ACT.ALOFT;      // V0.9.4：噴出血流、升空中（倍率是那個技能的 moveMult）
    if (!k || k.kind === 'weapon') k = act === ACT.CHAR_CAST ? C.skillOfKind(ch, 'bloodnight') : (act === ACT.CHAR_WIND ? C.windSkill(ch) : (chan ? C.skillOfKind(ch, act === ACT.SPRAY ? 'torrent' : 'lash') : C.holdSkill(ch)));
    if (!k) return 1;
    return (act === ACT.CHAR_CAST || chan ? k.moveMult : (act === ACT.CHAR_WIND ? k.chargeMoveMult : k.holdMoveMult)) || 1;
  }
  // 站在別人的寒氣裡（伺服器用旗標告訴我們，倍率在自己那一包的 cm）：移動預測要乘上同一個倍率
  // V0.8：被「古老的窸窣」罩住也會變慢，倍率併在同一個 cm 裡
  // V0.12：cm 變成「減速 × 加速」合起來的倍率（卑賤之物、深淵、被奪取、貪求的階段、奪取的加成…），不是 1 伺服器就送——有送就乘上去，不再看旗標
  // （原本要有寒氣或窸窣的旗標才算，品牌經理的啟示、神域的減速就預測不到）
  function chillMove() { return Net.me && typeof Net.me.cm === 'number' ? Net.me.cm : 1; }      // V0.21：被彩燈纏住的時候是 0
  // 「無止境的飢餓」（V0.7.2）的等級在自己那一列的第 9 欄：移動速度倍率照同一個函式算
  function hungerMove(f) {
    var C = PA.CHARACTERS, ch = Net.char, m = ch && ch.hunger ? C.hungerMods(ch.hunger, C.hungerOfBits(ch, Net.mine ? (Net.mine[8] || 0) : 0)) : null;
    return m ? (f & FL.ONSLAUGHT ? m.rushMult : m.moveMult) : 1;      // V0.61：超速進擊中不算飢餓自己的減速
  }
  // 超速進擊中（V0.7.2，伺服器用旗標告訴我們）：盾一直舉著、移動速度 = 基礎 × 這個倍率（0 = 沒有）
  function rushMove(f) { var k = (f & FL.ONSLAUGHT) && Net.char ? PA.CHARACTERS.skillOfKind(Net.char, 'onslaught') : null; if (!k && Net.me && Net.me.ig && Net.me.ig[0] > 0 && !(Net.me.ig[4] > 0) && !(Net.me.ig[9] > 0)) k = PA.CHARACTERS.skillOfKind(Net.char, 'bastion'); return k ? k.moveMult : 0; }      // V0.67：牢不可破中舉盾不減速
  function charIdx(id) { var r = Net.roster[id]; return r ? r.ch : 0; }
  // V0.9.5（品牌經理）：技能施放中（伸手、舉錘衝鋒、躍起）位置和方向也由伺服器決定
  function carried(row) { return !!row && (!!(row[6] & FROZEN) || !!((row[8] || 0) & PIN_BIT) || row[7] === ACT.AIR || row[7] === ACT.LAND || row[7] === ACT.BAT || row[7] === ACT.POUNCE || row[7] === ACT.DECREE || row[7] === ACT.CRUSADE || row[7] === ACT.VAULT || row[7] === ACT.BEHEAD || row[7] === ACT.WRATH || row[7] === ACT.LURE || row[7] === ACT.GULP || row[7] === ACT.FLUE || row[7] === ACT.SLIDE || row[7] === ACT.ORBIT || row[7] === ACT.FURIOSO || row[7] === ACT.TOSSED || row[7] === ACT.SKID || row[7] === ACT.RISE || row[7] === ACT.PODIUM || row[7] === ACT.DACAPO || row[7] === ACT.ABOARD || row[7] === ACT.MLEAP || row[7] === ACT.ESCALATE || row[7] === ACT.ZAP || row[7] === ACT.PURGE || row[7] === ACT.WARD || row[7] === ACT.ONRUSH || row[7] === ACT.RSLAM); }      // V0.66：躍進的騰空、落地後的連擊（貼著對方、方向鎖在他身上）      // V0.11：連斬中也是；V0.12：躍起俯衝中、被魅惑（由伺服器帶著走）      // V0.9.4：撲向目標中也是
  // 方向由伺服器決定的期間（畫自己的時候用伺服器的角度）：上面那些，加上噴出血流中（V0.9.4：方向只能慢慢轉）
  function aimLocked(row) { return (carried(row) && row[7] !== ACT.WARD && row[7] !== ACT.SLIDE && row[7] !== ACT.ORBIT && !(row[7] >= ACT.RISE && row[7] <= ACT.DACAPO)) || (!!row && (row[7] === ACT.SPRAY || row[7] === ACT.HEXSKILL || row[7] === ACT.HEXDOOM || row[7] === ACT.CLEAVE || row[7] === ACT.SPENT || row[7] === ACT.BURY)); }      // V0.16：凝聚技能、第七發掉頭
  // 「保存神域」（V0.9.5）的層數在自己那一列的第 9 欄：移動速度倍率照同一個函式算；被釘子釘住的人走不動（方向照樣可以轉）
  function domainNow() { return PA.CHARACTERS.domainOfBits(Net.char, Net.mine ? (Net.mine[8] || 0) : 0); }
  function domainMove() { var ch = Net.char; return ch && ch.domain ? PA.CHARACTERS.domainMods(ch.domain, domainNow()).move : 1; }
  function nailed(row) { return !!row && PA.CHARACTERS.nailedOfBits(row[8] || 0); }
  // V0.11（杜拉罕）：騎在馬上（自己那一列的第 9 欄）移動速度乘上騎乘的倍率；被破防的期間盾舉不起來（伺服器在 me.gk 送還剩幾秒）
  function rideMove() { var ch = Net.char; return ch && ch.mount && Net.mine && PA.CHARACTERS.mountedOfBits(Net.mine[8] || 0) ? ch.mount.moveMult : 1; }
  // 走路撞牆的半徑（eq.r）：穿著皮的時候照皮的主人（server/body.js 的 stepEq）
  function stepEq() {
    var car0 = Net.eq && Net.eq.car && Net.me && Net.me.car;      // V0.64：車輛這一刻的最高速度、加速的倍率（全速、開著後門；伺服器在 me.car 的第 4、5 個）
    if (car0 && (car0[3] !== 1 || car0[4] !== 1)) { var qc = {}, fc; for (fc in Net.eq) qc[fc] = Net.eq[fc]; qc.cap = car0[3]; qc.acc = car0[4]; return qc; }
    var gr = Net.char && Net.char.grace, bl = gr && Net.me && Net.me.vf ? Net.me.vf[3] : 0;      // V0.43：加護-赫爾墨斯，每層體力消耗 ×0.95（伺服器 phDrain 的同一條公式）
    if (bl > 0) { var q = {}, f; for (f in Net.eq) q[f] = Net.eq[f]; q.drainMult *= Math.pow(1 - gr.stamina, bl); return q; }
    var w = Net.wr && Net.wr[Net.myId], eq = Net.eq, b = w && PA.CHARACTERS.at(w.ch).stats.body, r = w ? (b ? b.walk : 0) : eq.r;
    if (r === eq.r) return eq;
    var o = {}; for (var k in eq) o[k] = eq[k]; o.r = r; return o;
  }
  function guardBroken() { return !!(Net.me && Net.me.gk > 0); }
  // V0.13（劇本）：按鍵過濾、能不能動、移動速度的倍率由 public/js/story.js 照伺服器給的 sy 算（和 server/story.js 的 gate、moveMult 同一套規則）
  function drama() { var D = PA.Story; return D && D.on ? D : null; }
  // V0.12（魅魔這一類）：自己的被動 craving 現在第幾階——伺服器給自己的 me.cv[0]，還沒送到就看快照 sx 清單裡自己的位元（沒有這個被動 = 0）
  function stageNow() {
    var mm = Net.me;
    if (mm && mm.cv) return mm.cv[0] | 0;
    return PA.CHARACTERS.lureOf(Net.sx[Net.myId] || 0).stage;
  }

  var socket = null, listeners = {};
  var snaps = [];                         // 最近的快照 {t, p, map: id -> 列, g: id -> [id,code,x,y] 或 null}
  var base = null;                        // 「tick 0」對應的本機時間（毫秒），用來把本機時間換成伺服器 tick
  var pending = [];                       // 已送出、伺服器還沒確認的輸入
  var seq = 0;
  var pred = { x: 0, y: 0, st: 100, ex: 0, moving: false, sprinting: false, ch: 0, cvx: 0, cvy: 0 };      // ch / cvx / cvy：V0.64 車輛的車頭方向和速度（shared/map.js 的 stepCar）
  var errX = 0, errY = 0;                 // 校正時的誤差，慢慢消掉而不是瞬移
  var localW = 5, switchAt = -1e9, wInit = false;
  var NO_SLOTS = [null, null, null], slotSig = null, slotCache = NO_SLOTS;   // Q / E / C 三格（skillsNow 的快取）
  var NO_CDS = [-1, -1, -1], cdOut = [-1, -1, -1];                            // 三格的冷卻（cdsNow 用）
  var pingTimer = null, resumeTimer = null;
  var lastJoin = null;                    // 上次加入用的選項（重連接不回時用同樣的設定重新加入）
  var picking = null, pickNo = 0;         // V0.72：還在選角（大廳按了「開始」、還沒進場）時的那一份選擇；斷線重連會自己再進去選
  var resumeKey = null;                   // {room, rk}
  var helloed = false;                    // 這次開啟頁面後是否 hello 過（重連時要再 hello 一次）
  var lastHelloName = '';

  PA.MAP = PA.MAPS.get('ruins');

  function emit(name, a, b) { var L = listeners[name]; if (L) for (var i = 0; i < L.length; i++) L[i](a, b); }
  function now() { return performance.now(); }
  function lerpAngle(a, b, t) { var d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
  // V0.17（皮行者）：穿著皮的自己、隊友——外觀、手上的武器、看得出來的狀態換成皮的主人；rw = 真的拿著的武器、cid = 外套顏色照哪個編號、skin = 皮的主人叫什麼
  function dress(o) {
    var k = Net.wr && Net.wr[o.id];
    if (!k || !o.alive) return o;
    o.rw = o.w; o.ch = k.ch; o.w = k.w; o.ps = k.ps; o.lx = o.lx | k.lx; o.cid = k.cid; o.skin = k.name;
    if (!o.me) o.hp = k.hp;                                // 自己的血條照自己的上限畫（me.mh）
    return o;
  }
  function online() { return !!socket && socket.connected; }

  // ------------------------------------------------------------------ 玩家身分（localStorage）
  function loadIdent() {
    try {
      var o = JSON.parse(window.localStorage.getItem(ID_KEY) || 'null');
      if (o && typeof o.pid === 'string' && typeof o.token === 'string') return { pid: o.pid, token: o.token, name: typeof o.name === 'string' ? o.name : '' };
    } catch (e) { /* 讀不到就當作沒有 */ }
    return null;
  }
  function saveIdent(o) { try { window.localStorage.setItem(ID_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } }

  // 送出一個要回應的請求；伺服器太久沒回就回報失敗（只會呼叫 cb 一次）
  function request(name, payload, hasPayload, cb) {
    if (!online()) { if (cb) cb({ ok: false, error: '尚未連上伺服器' }); return; }
    var done = false, timer = setTimeout(function () { if (!done) { done = true; if (cb) cb({ ok: false, error: '伺服器沒有回應' }); } }, REQ_TIMEOUT);
    function back(res) {
      if (done) return; done = true; clearTimeout(timer);
      if (!res || typeof res !== 'object') res = { ok: false, error: '伺服器沒有回應' };
      if (typeof res.db === 'boolean') Net.db = res.db;
      if (res.profile && typeof res.profile === 'object') { Net.profile = res.profile; emit('profile', Net.profile); }
      if (cb) cb(res);
    }
    if (hasPayload) socket.emit(name, payload, back); else socket.emit(name, back);
  }

  function setMap(id, always) {
    var m = id === 'casino' && PA.MAPS.casinoFloor ? (PA.MAP && PA.MAP.casino ? PA.MAP : PA.MAPS.casinoFloor(0)) : PA.MAPS.get(id), changed = m !== PA.MAP;      // V0.59：賭場一次只載一層（casino.js 的 loadFloor 換）
    PA.MAP = m; Net.mapId = m.id;
    if (changed || always) emit('map', m);
  }

  // 有才送的清單 [[編號, 值…], …] → { 編號: 值 }；fd 的第三個是還剩幾秒（V0.33）
  var EMPTY_FT = [], NO_ID = {};
  function byId(l) { if (!l || !l.length) return NO_ID; var o = {}, i; for (i = 0; i < l.length; i++) o[l[i][0]] = l[i].length > 2 ? l[i][2] : l[i][1]; return o; }

  function resetWorld() {
    Net.me = null; Net.mine = null; Net.supplies = 0; Net.items = []; Net.smokes = []; Net.fogs = []; Net.frosts = []; Net.grenades = []; Net.mists = [];
    Net.zones = []; Net.links = []; Net.stains = []; Net.bo = null; Net.bd = null;
    Net.gf = null;
    Net.sx = {}; Net.pits = [];                           // V0.12：魅魔這一類的狀態位元、場上的深淵
    Net.wr = {};                                          // V0.17（皮行者）：自己和隊友現在穿著誰的皮
    Net.ft = []; Net.fd = {}; Net.fb = {}; Net.as = {};      // V0.33：福爾圖娜的線、命運目標、獎勵、每個人的助攻
    Net.lm = null; Net.lar = null;                        // V0.54（歌劇院）
    Net.mo = [];                                          // V0.51（女妖）
    Net.bl = []; Net.sw = [];                             // V0.62（快樂玫瑰）
    Net.lf = [];                                          // V0.68.1：被龍吼掀起來的人
    Net.ig = [];                                          // V0.67（禁軍）
    Net.aid = [];                                         // V0.71（傷害控制）
    Net.ryu = [];                                         // V0.68（如意）
    Net.mst = [];                                         // V0.66（月面騎士）
    Net.lw = []; Net.vp = [];                             // V0.63（林德蠕龍）
    Net.hdc = []; Net.hdm = []; Net.hdt = [];                // V0.64（獵犬）
    Net.rq = []; Net.vq = []; Net.eq2 = []; Net.ec = []; Net.cq = [];      // V0.65（利刃）
    Net.pd = []; Net.vi = null; Net.lo = [];              // V0.47（樂團指揮；格式在 server/maestro.js 開頭）：指揮台、全場的生命、殘血的敵人
    Net.rg = []; Net.kw = []; Net.kf = []; Net.kz = []; Net.yc = []; Net.yb = []; Net.yx = []; Net.yn = []; Net.ytl = {};      // V0.21：煙囪、地上的盒子、咬著人的盒子、聖誕驚魂夜；ytl = 自己和隊友放過的陷阱
    Net.hc = null; Net.hb = null; Net.hp = null;          // V0.16：射擊法陣、會轉彎的魔彈、傾洩魔彈
    Net.sy = null;                                        // V0.13：劇本給自己的那一份
    Net.flg = null;                                      // V0.69：奪旗的兩面旗
    Net.hs = null; Net.hg = []; Net.hk = {};              // V0.22：偷禮物模式
    Net.cm = null; Net.rd = false;                        // V0.42
    snaps = []; base = null; pending = []; seq = 0; errX = errY = 0; switchAt = -1e9; wInit = false;
    pred.st = (Net.eq && Net.eq.stMax) || CFG.STAMINA_MAX; pred.ex = 0; pred.moving = false; pred.sprinting = false;
  }

  function applyJoin(res) {
    Net.joined = true; Net.reconnecting = false;
    Net.myId = res.id; Net.room = res.room; Net.myName = res.name; Net.maxPlayers = res.max;
    Net.modeId = res.mode || 'ffa'; Net.mode = PA.MODES.get(Net.modeId) || PA.MODES.get('ffa');
    Net.legacy = !!res.legacy; Net.free = !!res.free;
    Net.story = res.story && typeof res.story === 'object' ? res.story : null;      // V0.13：劇本模式的房間 { script, seats, code }
    Net.loadout = res.loadout || null;
    Net.skills = Array.isArray(res.skills) ? res.skills.slice(0, 3) : [null, null, null];      // Q / E / C 裡沿用武器技能的格子（其他格看角色）
    Net.slots = Array.isArray(res.slots) ? res.slots.slice() : null;
    // 角色：伺服器說了算（res.ch）；數值已經併在 equipMods 裡（移動速度、體力、生命上限）
    Net.char = PA.CHARACTERS.get(typeof res.ch === 'string' ? res.ch : (Net.loadout && Net.loadout.c));
    Net.eq = PA.Loadout.equipMods(Net.loadout ? Net.loadout : { c: Net.char.id });
    if (Net.mode.casino) Net.eq = PA.CASINO.gear(Net.eq, Net.loadout);      // V0.56：賭場裡不耗體力（和 server/casino.js 同一個函式）
    var m = Array.isArray(res.match) ? res.match : [0, 0, 1];
    Net.match = { state: m[0], left: -1, round: m[2] };
    resumeKey = typeof res.rk === 'string' ? { room: res.room, rk: res.rk } : null;
    Net.roster = {};
    resetWorld();
    if (Net.slots && Net.slots.length) localW = Net.slots[0];
    setMap(res.map, true);
  }

  function joinPayload(o, resume) {
    var d = { name: o.name };
    if (typeof o.mode === 'string' && o.mode) d.mode = o.mode;
    if (typeof o.map === 'string' && o.map) d.map = o.map;
    if (typeof o.boss === 'string' && o.boss) d.boss = o.boss;              // Boss 模式（V0.10）打哪一隻；不送 = 隨機
    if (o.story && typeof o.story === 'object') d.story = o.story;          // 劇本模式（V0.13）：{ script, seats, code, at, docs }
    if (o.loadout && typeof o.loadout === 'object') d.loadout = o.loadout;
    if (typeof o.slot === 'number' && o.slot === Math.floor(o.slot)) d.slot = o.slot;
    if (resume) d.resume = resume;
    if (o.pick) d.pick = 1;                                                 // V0.72：先選角再進場
    if (TEST_KEY) d.tk = TEST_KEY;
    return d;
  }

  // ------------------------------------------------------------------ 斷線重連
  function stopResumeTimer() { if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; } }
  function giveUp(msg) {
    stopResumeTimer();
    var was = Net.joined;
    Net.joined = false; Net.reconnecting = false; resumeKey = null;
    if (was) { emit('resume', false); emit('leave', msg); }
  }
  // ------------------------------------------------------------------ 選角階段（V0.72；格式在 server/draft.js 開頭）
  function askPick(cb) {
    var no = ++pickNo, o = picking;
    Net.hello(o.name, function (h) {
      if (no !== pickNo || !picking) return;
      if (!h || !h.ok) { cb({ ok: false, error: (h && h.error) || '登入失敗' }); return; }
      request('join', joinPayload(o, null), true, function (res) { if (no !== pickNo || !picking) return; if (res.ok && res.pick) emit('pick', res.pick); cb(res); });
    });
  }
  function pickFailed(msg) { if (!picking) return; picking = null; pickNo++; emit('pickfail', msg); }

  function tryResume() {
    if (!Net.reconnecting || !lastJoin || !resumeKey) return;
    var key = resumeKey;
    function go() {
      if (!Net.reconnecting || !online()) return;
      request('join', joinPayload(lastJoin, key), true, function (res) {
        if (!Net.reconnecting) return;
        if (res.ok) {
          stopResumeTimer();
          applyJoin(res);
          emit('status');
          emit('resume', !!res.resumed);       // false = 原本的角色已經過期，已用同樣的設定重新加入
        } else if (online()) giveUp(res.error || '重新連線失敗');
        // 還沒連上（請求逾時）：等下一次 connect 再試，或由計時器放棄
      });
    }
    if (helloed) Net.hello(lastHelloName, go); else go();
  }

  // 問伺服器這條連線能不能用測試用角色；可以的話打開角色設定檔的開關，大廳的角色選單才會出現
  function askCaps(cb) {
    request('caps', { tk: TEST_KEY }, true, function (res) {
      var on = !!(res && res.ok && res.testChars);
      if (PA.CHARACTERS.enableTest) PA.CHARACTERS.enableTest(on);
      var ev0 = JSON.stringify(Net.events);
      Net.caps = (res && res.ok) ? res : null;
      if (Net.caps && Net.caps.events) Net.events = Net.caps.events;      // V0.22：限時活動的模式現在開不開（伺服器說了算）
      if (on !== Net.testChars || ev0 !== JSON.stringify(Net.events)) { Net.testChars = on; emit('caps', on); }
      if (PA.soloLink) PA.soloLink();          // V0.41.1：大廳「單機模式」的連結要不要帶 &test
      emit('owner', on);
      if (cb) cb(res || { ok: false });
    });
  }

  // 向伺服器驗證管理員身分。線上：送代碼（伺服器比對主機的 PA_ADMIN_CODE）；單機：不用代碼，網址有 test 才送 tu
  // keep = 記住這台裝置；沒有給 code 就用瀏覽器裡的通行證
  function adminAsk(code, cb, keep) {
    var d = { a: 'auth' }, pass = '', solo = !!PA.SOLO || !!(Net.caps && Net.caps.solo);
    code = typeof code === 'string' ? code.trim().slice(0, 200) : '';
    if (solo) { if (URL_TEST) d.tu = 1; } else if (code) { d.code = code; if (keep) d.keep = true; } else d.pass = pass = adminPass();
    request('adm', d, true, function (res) {
      var on = !!(res && res.ok);
      adminCode = on && !solo ? code : (res && res.reason ? '' : adminCode);      // 伺服器說不對就忘掉；只是沒回應的話留著，重連再試
      if (!solo && code && on) keepPass(keep && typeof res.pass === 'string' ? res.pass : '');      // 輸入代碼而沒有勾：之前記住的也一起忘掉
      if (pass && res && res.reason === 'pass') keepPass('');                                        // 過期了、代碼換過了
      Net.admin = on;
      emit('admin', on, res || { ok: false });
      if (cb) cb(res || { ok: false });
    });
  }

  // 問完 caps 之後：該自動驗證的就驗證（單機看網址；線上用這次輸入過的代碼，或瀏覽器記住的通行證）
  function autoAdmin(c) {
    if (!c || !c.ok) return;
    if (c.solo) { if (URL_TEST) adminAsk(''); return; }
    if (c.adminSet && !c.admin && (adminCode || adminPass())) adminAsk(adminCode, null, !!adminPass());
  }

  var Net = PA.Net = {
    admin: false,                         // V0.36.2：這條連線是不是管理員（伺服器說了算；每一條指令伺服器都會再檢查一次）
    tm: false,                            // V0.36.2：這一場是不是測試場（不計戰績）
    urlTest: URL_TEST,
    adminAuth: function (code, cb, keep) { if (online()) adminAsk(code, cb, keep); else if (cb) cb({ ok: false, error: '尚未連上伺服器' }); },
    get adminKept() { return !!adminPass(); },      // 這個瀏覽器有沒有記住（V0.40.1）
    adminOut: function (cb) { adminCode = ''; keepPass(''); Net.admin = false; emit('admin', false, { ok: true }); request('adm', { a: 'out' }, true, cb); },
    adminRun: function (line, cb) { request('adm', { a: 'run', line: String(line).slice(0, 200) }, true, cb); },
    testChars: false,                     // 這條連線能不能用測試用角色（伺服器說了算）
    events: {},                           // 限時活動的模式（V0.22）{ 模式: 開不開 }；伺服器回答之前當作沒開
    askCaps: askCaps,
    // 等一下會進的那間房裡有哪些角色（V0.74；格式見 server/index.js 的 'cast'）；沒有回應就當作不知道
    cast: function (sel, cb) { request('cast', { mode: sel.mode, map: sel.map, boss: sel.boss }, true, cb); },
    caps: null,                           // 伺服器上次的回答 { testChars, all, codeSet, locked, solo }
    get ownerCode() { return TEST_KEY; },
    // 設定（或清掉）擁有者代碼：記在這個瀏覽器，馬上問伺服器對不對。cb(伺服器的回答)
    setOwnerCode: function (code, cb) {
      TEST_KEY = String(code || '').trim().slice(0, 64);
      try { if (TEST_KEY) window.localStorage.setItem(OWNER_KEY, TEST_KEY); else window.localStorage.removeItem(OWNER_KEY); } catch (e) { /* 存不了就只在這次有效 */ }
      if (!TEST_KEY) { adminCode = ''; keepPass(''); }                          // 擁有者代碼清掉：管理員也一起忘掉
      if (online()) askCaps(function (c) { if (cb) cb(c); if (Net.admin && !(c && c.admin)) { Net.admin = false; emit('admin', false, { ok: true }); } autoAdmin(c); }); else if (cb) cb({ ok: false, error: '尚未連上伺服器' });
    },
    status: 'connecting',                 // connecting | online | offline | error
    statusText: '連線中…',
    ping: -1,
    joined: false,
    reconnecting: false,
    myId: 0, room: '', myName: '', maxPlayers: 16,
    db: null,                             // 伺服器有沒有開資料庫：null 還不知道 / true / false
    profile: null,                        // 伺服器的玩家資料（沒有就是 null）
    get hasIdentity() { return !!loadIdent(); },
    modeId: 'ffa', mode: PA.MODES.get('ffa'), mapId: PA.MAP.id, legacy: false, free: false,
    loadout: null, skills: [null, null, null], fk: null, slots: null, eq: PA.Loadout.equipMods(null),
    char: PA.CHARACTERS.get(null),         // 自己這一場用的角色（shared/characters.js）
    match: { state: 0, left: -1, round: 0 },
    bo: null, bd: null,                   // Boss 模式（V0.10）：bo 狀態（格式見 server/boss.js 開頭）、bd 每個人打了 Boss 多少傷害 { 編號: 傷害 }
    zw: null,                             // 喪屍模式的波次（V0.9，見 onSnapshot）
    rd: false,                            // 自己這一隊有別人（V0.35；V0.42 起不一定要是夢魘，見 onSnapshot）
    cm: null,                             // V0.42：隊長、戰術、建議、自己的指令、對我還有效的指令（格式在 server/orders.js 開頭）
    story: null, sy: null,                // 劇本模式（V0.13）：這個房間 { script, seats, code }、伺服器給自己的那一份
    roster: {},                           // id -> {id, name, kills, deaths, gone, ch(角色編號)}
    me: null,                             // 最新快照裡只給自己的資料
    mine: null,                           // 最新快照裡自己的那一列
    supplies: 0,
    items: [],                            // 地面物品 [{id, x, y, kind, sub}]
    smokes: [],                           // 煙霧區 [{x, y, r, until}]，until 以 performance.now()/1000 為基準
    fogs: [],                             // 角色死亡留下的霧 [{x, y, r, until, ch(留下霧的角色編號)}]
    frosts: [],                           // 寒氣 [{x, y, r, until, born, stuck(武器還插在這裡), ang(插著的角度), o(留下寒氣的人)}]
    // V0.8（巫妖）留在場上的東西 [{id, kind(1 火浪 2 漩渦 3 安息之臂 4 黑影), x, y, r, until, born, o(施放者), shade(陰影放的), ang, arc, p1}]
    zones: [],
    links: [],                            // 融合之線 [{until, o(施放者), share(傳遞比例 %), ids(串著的人)}]
    mists: [],                            // 血液擴散的血霧（V0.8.1）[{x, y, r, until, born, o(主人)}]
    // V0.12（魅魔這一類；格式見 server/succubus.js 開頭）：
    sx: {},                               // 玩家編號 → 狀態位元（魅惑、卑賤之物、俯首、被奪取、慾望幾層、craving 第幾階…；沒列 = 0）。讀法：Net.lureOf(id)
    pits: [],                             // 場上的深淵 [{id, o(主人), x, y, r, until, from(什麼時候成形), born}]，時間和 zones 同一個基準（performance.now()/1000）
    // V0.16（魔彈射手；格式見 server/marksman.js 開頭）；沒有的時候是 null，時間和 zones 同一個基準
    hc: null,                             // 射擊法陣、凝聚中的技能 [{o(誰的), k(2 畫 3 前搖 4 第七發魔彈 5 貫穿魔彈), x, y, ang, until, dur(一共幾秒), born, tid(目標)}]
    hb: null,                             // 會轉彎的魔彈 [{id, k(2 追蹤 3 掉頭的第七發), x, y, ang, o, tid}]
    hp: null,                             // 傾洩魔彈 [{id, x, y, r, age(浮現幾秒了), delay, dur, o}]
    stains: [],                           // 地上的血跡（V0.9.4，被動 harvest）[{id, x, y, until, born, o(主人)}]
    grenades: [],                         // 最新快照的投擲物原始資料 [[id, code, x, y]]（畫面請用 grenadeList()）
    latestTick: 0,
    kickMsg: '',
    stats: { snaps: 0, bytesHint: 0, corrections: 0, resumes: 0, heartbeats: 0 },

    // 同一個事件可以有多個監聽者
    on: function (name, f) { (listeners[name] || (listeners[name] = [])).push(f); },

    // 動態載入 socket.io 用戶端（伺服器會在 /socket.io/socket.io.js 提供），再建立連線
    connect: function () {
      var url = (window.PA_SERVER_URL || '').replace(/\/+$/, '');
      function fail(msg) { Net.status = 'error'; Net.statusText = msg; emit('status'); }
      function start() {
        try { socket = window.io(url || undefined, { transports: ['websocket', 'polling'], reconnectionDelay: 800, reconnectionDelayMax: 4000 }); }
        catch (e) { fail('無法建立連線'); return; }
        socket.on('connect', function () {
          Net.status = 'online'; Net.statusText = PA.SOLO ? '單機模式 · 不需要網路' : '已連線'; emit('status'); doPing();
          // V0.36.2：新的連線還不是管理員。單機（網址有 test）自動開；線上只有這一次開網頁輸入過代碼才自動再驗證
          if (Net.admin) { Net.admin = false; emit('admin', false, { ok: false }); }
          askCaps(autoAdmin);
          if (Net.reconnecting) { tryResume(); return; }
          if (picking) { askPick(function (r) { if (!r.ok) pickFailed(r.error || '加入失敗'); }); return; }
          var id = loadIdent();
          if (id) Net.hello(PA.Settings.data.name || id.name || '');           // 回訪玩家：自動登入，大廳馬上有資料
          else request('profile', null, false, function () { emit('profile', Net.profile); });   // 新訪客：不建立資料，只問伺服器有沒有開資料庫
        });
        socket.on('disconnect', function (reason) {
          Net.status = 'offline'; Net.ping = -1;
          var kicked = !!Net.kickMsg, byServer = reason === 'io server disconnect';
          if (picking) { pickNo++; if (kicked || byServer) pickFailed(Net.kickMsg || '與伺服器的連線中斷了'); else emit('pick', null); }      // V0.72：選角中斷線，連回來再選
          if (Net.joined && !kicked && !byServer && resumeKey) {
            // 房間內非主動斷線：保留畫面，等重新連上後接回原本的角色
            Net.statusText = '連線中斷，正在重新連線…';
            if (!Net.reconnecting) {
              Net.reconnecting = true;
              stopResumeTimer();
              resumeTimer = setTimeout(function () { giveUp('連線中斷太久，已離開戰場'); }, (CFG.RESUME_WINDOW + 5) * 1000);
              emit('status'); emit('reconnecting');
            } else emit('status');
            return;
          }
          var was = Net.joined;
          Net.statusText = '連線中斷，正在重新連線…'; Net.joined = false; Net.reconnecting = false; stopResumeTimer();
          emit('status');
          if (was) emit('leave', '與伺服器的連線中斷了');
          if (byServer) setTimeout(function () { if (socket && !socket.connected) socket.connect(); }, 1500);   // 被伺服器切斷不會自動重連，自己連回大廳
        });
        socket.on('connect_error', function () { if (Net.status !== 'online') { Net.status = 'offline'; Net.statusText = '連不上伺服器，重試中…'; emit('status'); } });
        socket.on('kick', function (msg) { Net.kickMsg = String(msg || ''); emit('kick', Net.kickMsg); });
        socket.on('sp', function (ack) { Net.stats.heartbeats++; if (typeof ack === 'function') ack(); });     // 伺服器心跳：一定要回，延遲補償靠它量往返時間
        socket.on('unlock', function (ids) { emit('unlock', Array.isArray(ids) ? ids : []); Net.fetchProfile(); });
        socket.on('s', onSnapshot);
        socket.on('pk', function (v) { if (picking && v && typeof v === 'object') emit('pick', v); });      // V0.72：選角的狀態
        socket.on('pkgo', function (res) {                    // 進場了：內容和 join 的回應一樣
          if (!picking) return; if (!res || !res.ok) { pickFailed((res && res.error) || '加入失敗'); return; }
          lastJoin = Object.assign({}, picking, { pick: false, loadout: res.loadout || picking.loadout }); picking = null; pickNo++; applyJoin(res); emit('pickgo', res);
        });
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(doPing, 2000);
      }
      if (window.io) { start(); return; }
      var s = document.createElement('script');
      s.src = url + '/socket.io/socket.io.js';
      s.onload = start;
      s.onerror = function () { fail('找不到遊戲伺服器（這個頁面需要由 Node 伺服器提供）'); };
      document.head.appendChild(s);
    },

    // ---------------------------------------------------------------- 玩家資料
    // 登入：帶著這個瀏覽器存的身分；沒有身分或伺服器不認得就建立新的玩家資料
    hello: function (name, cb) {
      var id = loadIdent() || {};
      name = String(name || '') || id.name || '';          // 沒給名字就沿用上次的，免得伺服器幫回訪玩家改成隨機名字
      request('hello', { pid: id.pid, token: id.token, name: name }, true, function (res) {
        if (res.ok) {
          helloed = true; lastHelloName = res.name || name;
          if (res.db) {
            if (res.token) saveIdent({ pid: res.pid, token: res.token, name: res.name || '' });       // 新建立：金鑰只會回傳這一次
            else if (id.pid) saveIdent({ pid: id.pid, token: id.token, name: res.name || id.name || '' });
          } else { Net.profile = null; emit('profile', null); }
        }
        if (cb) cb(res);
      });
    },
    fetchProfile: function (cb) { request('profile', null, false, cb); },
    saveLoadouts: function (list, active, cb) { request('saveLoadouts', { list: list, active: active }, true, cb); },
    setTitle: function (id, cb) { request('title', String(id), true, cb); },
    board: function (sort, cb) { request('board', { sort: sort || 'kills' }, true, cb); },

    // ---------------------------------------------------------------- 進出房間
    // opts: {name, mode, map, loadout, slot}；也接受 V0.1 的寫法 join(name, cb)
    join: function (opts, cb) {
      if (typeof opts === 'string') opts = { name: opts };
      opts = opts || {};
      cb = cb || function () {};
      if (!online()) { cb({ ok: false, error: '尚未連上伺服器' }); return; }
      Net.kickMsg = '';
      var o = { name: String(opts.name || ''), mode: opts.mode, boss: opts.boss, map: opts.map, loadout: opts.loadout, slot: opts.slot, story: opts.story };
      request('join', joinPayload(o, null), true, function (res) {
        if (res.ok) { lastJoin = o; applyJoin(res); }
        else if (!res.error) res.error = '加入失敗';
        cb(res);
      });
    },

    // 沒加入房間時切換大廳背景的地圖；加入中不做事
    // V0.72：大廳按「開始」→ 選角。之後的狀態走 'pick' 事件（null = 斷線中）、進場是 'pickgo'、進不去是 'pickfail'
    pick: function (opts) {
      Net.kickMsg = ''; picking = { name: String(opts.name || ''), mode: opts.mode, boss: opts.boss, map: opts.map, loadout: opts.loadout, pick: true };
      if (online()) askPick(function (r) { if (!r.ok) pickFailed(r.error || '加入失敗'); });      // 還沒連上：連上的時候會自己去問
    },
    get picking() { return !!picking; },
    pickSend: function (d) { if (picking && online()) { if (d[0] === 'c') picking.loadout = d[1]; socket.emit('pk', d); } },
    casino: function (d) { if (Net.joined && online()) socket.emit('z', d); },      // V0.56：賭場的訊息（格式在 server/casino.js 開頭）
    previewMap: function (id) { if (!Net.joined) setMap(id || 'ruins', false); },

    leave: function () {
      stopResumeTimer(); if (picking) { picking = null; pickNo++; if (online()) socket.emit('leave', function () {}); }
      var was = Net.joined;
      Net.joined = false; Net.reconnecting = false; resumeKey = null;
      if (was && online()) socket.emit('leave', function () {});      // 留著連線（身分還在），只離開房間
    },

    get weapon() { return localW; },
    // Q / E / C 三格現在放什麼（PA.slotSkills 的格式）：角色決定，伺服器送來的 ks 是沿用武器技能的那幾格。
    // 有些角色的技能跟著手上的武器變（V0.7.1 吸血鬼）：看本機預測的武器，按 1、2 的當下就換
    skillsNow: function () {
      if (Net.mode && Net.mode.skills === false) return NO_SLOTS;
      var C = PA.CHARACTERS, ch = Net.char, byW = !!ch && C.hasWeaponSkills(ch), wid = byW && PA.WEAPONS[localW] ? PA.WEAPONS[localW].id : null;
      var gi = Net.setNow();                                  // 有兩套技能組的角色（V0.8 巫妖）：現在是第幾套
      var lv = ch && ch.domain ? domainNow() : 0;              // 被動 domain 的層數（V0.9.5）：到了門檻，那一格換成強化版
      var ks = Net.me && Net.me.ks ? Net.me.ks : Net.skills, sig = (ch ? ch.id : '') + '|' + (ks ? ks.join(',') : '') + '|' + (wid || '') + '|' + gi + '|' + lv;
      if (sig !== slotSig) { slotSig = sig; slotCache = PA.slotSkills(ch, ks, wid, gi, lv); }
      return slotCache;
    },
    // 現在是第幾套技能組（伺服器說了算：在自己那一列的角色狀態裡；沒有兩套的角色是 0）
    setNow: function () { return PA.CHARACTERS.setOfBits(Net.char, Net.mine ? (Net.mine[8] || 0) : 0);
    },
    // 三格各自的冷卻（-1 = 那一格沒有技能）。伺服器有送每個技能的冷卻（cdu，技能跟著武器變的角色才有）就照 uid 對，
    // 換武器的那一瞬間不會拿到上一把的冷卻；沒有就用伺服器照它那邊的武器算好的 cds
    cdsNow: function () {
      var mm = Net.me, cds = mm && mm.cds ? mm.cds : NO_CDS, cu = mm && mm.cdu, sk = Net.skillsNow();
      if (!cu) return cds;
      for (var i = 0; i < 3; i++) {
        var d = sk[i];
        cdOut[i] = !d ? -1 : (d.k && cu[d.k.uid] !== undefined ? cu[d.k.uid] : Math.max(0, cds[i] || 0));
      }
      return cdOut;
    },
    myAct: function () { return actOf(Net.mine); },
    // 這把武器現在能不能用（V0.8.1）：角色資料的 locks 寫了要被動的第幾項增益，那一項在自己那一列的第 9 欄
    // V0.12：再看 stageLocks（被動 craving 升到第幾階才能用：魅魔的暴食的渴望）
    weaponOpen: function (idx) {
      var ch = Net.char, w = PA.WEAPONS[idx];
      if (!ch || !w) return true;
      if (ch.stageLocks && !PA.CHARACTERS.stageWeaponOpen(ch, w.id, stageNow())) return false;
      if (!ch.locks) return true;
      return PA.CHARACTERS.weaponUnlocked(ch, w.id, Net.mine ? (Net.mine[8] || 0) : 0);
    },
    // V0.12（魅魔這一類）：某個人身上的狀態（{ charm, abject, bow, envied, desire, stage, noble, envy, haze }）、自己的 craving 第幾階、
    // 第二套技能組現在換不換得過去（沒有兩套的角色 = false；不用升階的角色 = true）
    lureOf: function (id) { return PA.CHARACTERS.lureOf(Net.sx[id] || 0); },
    stageNow: stageNow,
    setOpen: function () { return PA.CHARACTERS.setOpen(Net.char, stageNow(), Net.me && Net.me.bn ? Net.me.bn[0] : 0); },      // V0.53：淚水
    switchWeapon: function (idx) {
      var w = PA.WEAPONS[idx];
      if (!Net.joined || Net.reconnecting || !w || idx === localW) return false;
      if (w.type !== 'gun' && w.type !== 'melee') return false;
      if (Net.mode && Net.mode.guns === false && w.type === 'gun' && !w.anyMode) return false;
      if (Net.slots && Net.slots.indexOf(idx) < 0) return false;                          // 不在目前配置裡
      if (w.charOnly && !Net.slots && (!Net.char || w.charOnly !== Net.char.id)) return false;   // 別的角色的專屬武器
      if (!Net.weaponOpen(idx)) return false;                                             // 還沒解鎖（V0.8.1 硬血長矛要「杯中滿溢」）
      if (Net.me && Net.me.sk !== 0) return false;                                        // 蓄力中伺服器不會讓你換
      if (carried(Net.mine)) return false;                               // 抓取、被壓制、衝刺中也不行
      if (PA.Liturgy && PA.Liturgy.closed(4)) return false;                              // V0.36：換武器被 Close 關掉了
      if (!online()) return false;
      localW = idx; switchAt = now();
      socket.emit('w', idx);
      return true;
    },
    reload: function () { if (Net.joined && online()) socket.emit('r'); },
    use: function () { if (Net.joined && online()) socket.emit('u'); },
    // V0.42：說話（標記、輪盤、隊長的指令、回覆；格式在 server/orders.js 開頭）。cb(伺服器的回應)
    say: function (d, cb) { if (Net.joined && online()) request('c', d, true, cb); },
    pickFlue: function (id) { if (Net.joined && online()) socket.emit('k', id); },         // V0.21：鑽煙囪，選單選好的那一座的編號
    sendStory: function (d) { if (Net.joined && online()) socket.emit('y', d); },          // 劇本（V0.13）：['next', 第幾句]、['close']、['alone']、['pick', 第幾次問, 第幾個]、['ending', 'full' | 'mild']

    // 每個固定步長呼叫一次：送出輸入，並立刻在本機預測移動（規則和伺服器的 modsOf / stepPlayer 一樣）
    // dist：準心離自己多遠（像素）。全員——處刑！的落點用，其他時候伺服器不看。
    // way：魔彈射手用滾輪轉過的法陣方向（V0.27.1）；沒滾過就不給，封包和以前一樣是四個數字
    step: function (bits, aim, dist, way) {
      if (!Net.joined || Net.reconnecting || !online()) return;
      seq++;
      aim = Math.round(aim * 1000) / 1000;
      dist = Math.max(0, Math.min(2000, Math.round(dist || 0)));
      var dm = drama(); if (dm) bits = dm.gate(bits);
      if (Net.mode.casino && PA.CasinoLaw && (PA.CasinoLaw.frozen() || PA.Lounge && PA.Lounge.frozen())) bits = 0;      // V0.56：被警衛抓住、已經離場——不能動（伺服器也是這樣算）
      if (PA.MAP.tokyo && PA.Tokyo && PA.Tokyo.aboard(pred.x, pred.y)) bits &= IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT | IN.SPRINT;      // V0.60：在電車上只能走路
      socket.emit('i', typeof way === 'number' ? [seq, bits, aim, dist, Math.round(way * 1000) / 1000] : [seq, bits, aim, dist]);
      if (PA.Trench && PA.Trench.gate(1023) !== 1023) bits = 0;      // V0.73：在重機槍上——開火照樣送出去（上面那一行），自己不會走動
      var alive = !!(Net.mine && (Net.mine[6] & FL.ALIVE)) && Net.match.state !== 2;      // 結算畫面：伺服器不移動任何人
      var m = { mult: 0, canSprint: false };
      if (alive) {
        var f = Net.mine[6], w = PA.WEAPONS[localW], sk = Net.me ? Net.me.sk : 0, stun = !!(f & FL.STUN), swing = !!(f & FL.SWING), rush = rushMove(f);
        m = PA.moveMods(localW, {
          blocking: !!w.shield && (!!(bits & IN.ALT) || rush > 0) && !stun && sk === 0 && (!swing || rush > 0) && !guardBroken(),
          steady: !!(bits & IN.ALT), swinging: swing, act: actOf(Net.mine), stunned: stun,
          frozen: carried(Net.mine) || nailed(Net.mine),
          flinch: (f & FL.FLINCH) ? CFG.FLINCH_MULT : 0,
          eqMove: Net.eq.moveMult * buffMove(f) * passMove() * chillMove() * hungerMove(f) * domainMove() * rideMove() * (PA.MAP.tokyo && PA.Tokyo ? PA.Tokyo.slow() : 1) * (dm ? dm.speed() : 1),
          holdMove: holdMove(actOf(Net.mine)),
          rush: rush
        });
        if (m.canSprint && PA.Liturgy && PA.Liturgy.closed(3)) m.canSprint = false;      // V0.36：衝刺被 Close 關掉了（伺服器也是這樣算）
        PA.MAP.stepPlayer(pred, bits, m.mult, m.canSprint, stepEq());
      }
      pending.push({ seq: seq, bits: bits, mult: m.mult, cs: m.canSprint, alive: alive });
      if (pending.length > 60) pending.shift();
    },

    // 畫面用的自己位置（預測位置 + 尚未消化完的校正誤差）
    myPos: function () { return { x: pred.x + errX, y: pred.y + errY }; },
    carPred: function () { return Net.eq && Net.eq.car ? pred : null; },      // V0.64：自己這輛車預測到哪裡了（車頭方向 ch、速度 cvx / cvy）
    myStamina: function () { return pred.st; },
    myExhausted: function () { return !!pred.ex; },
    settle: function () { errX = errY = 0; },                // V0.65：位置直接跟上，不慢慢補
    decayError: function (dt) { var k = Math.exp(-14 * dt); errX *= k; errY *= k; if (Math.abs(errX) < 0.02) errX = 0; if (Math.abs(errY) < 0.02) errY = 0; },

    // 目前該畫的所有玩家（自己用預測，別人用內插）。最新快照裡沒有的人（被閃光或煙霧遮住）不會出現。
    entities: function (localAim) {
      var out = [];
      if (!snaps.length) return out;
      var last = snaps[snaps.length - 1], pair = pick(), a = pair.a, b = pair.b, k = pair.k, i;
      for (i = 0; i < last.p.length; i++) {
        var L = last.p[i], id = L[0];
        if (id === Net.myId) {
          var dm = drama(), lock = aimLocked(L) || (!!dm && dm.steered());                  // 伺服器鎖定方向的期間用伺服器的角度
          // sx / sy：陰影的位置（V0.8；陰影不在就是 null）
          out.push(dress({ id: id, x: pred.x + errX, y: pred.y + errY, aim: lock ? L[3] : localAim, hp: L[4], w: localW, fl: L[6], act: actOf(L), alive: !!(L[6] & FL.ALIVE), me: true, ch: charIdx(id), ps: L[8] || 0,
            sx: L.length > 10 ? L[9] : null, sy: L.length > 10 ? L[10] : null, lx: Net.sx[id] || 0 }));      // lx：魅魔這一類的狀態位元（V0.12）
          continue;
        }
        var A = a.map[id], B = b ? b.map[id] : null, x, y, aim, S;
        if (A && B) {
          var dx = B[1] - A[1], dy = B[2] - A[2];
          if (b.cut && b.cut[id]) { S = A; x = S[1]; y = S[2]; aim = S[3]; }      // V0.65：到了那一刻才直接出現在新的位置，中間沒有過程
          else if (dx * dx + dy * dy > 3600 || !(A[6] & FL.ALIVE) || !(B[6] & FL.ALIVE)) { S = k < 0.5 ? A : B; x = S[1]; y = S[2]; aim = S[3]; }   // 重生瞬移：不要內插
          else { x = A[1] + dx * k; y = A[2] + dy * k; aim = lerpAngle(A[3], B[3], k); S = k < 0.5 ? A : B; }
        } else { S = A || L; x = S[1]; y = S[2]; aim = S[3]; }
        var shx = null, shy = null;
        if (S.length > 10) {                                 // 陰影：兩個快照都有就內插（差太多 = 跟著瞬移，不內插）
          shx = S[9]; shy = S[10];
          if (A && B && A.length > 10 && B.length > 10 && Math.abs(B[9] - A[9]) < 60 && Math.abs(B[10] - A[10]) < 60) { shx = A[9] + (B[9] - A[9]) * k; shy = A[10] + (B[10] - A[10]) * k; }
        }
        out.push(dress({ id: id, x: x, y: y, aim: aim, hp: L[4], w: S[5], fl: S[6], act: actOf(S), alive: !!(S[6] & FL.ALIVE), me: false, ch: charIdx(id), ps: S[8] || 0, sx: shx, sy: shy, lx: Net.sx[id] || 0 }));
      }
      return out;
    },

    // 飛行中的投擲物 [{id, code, x, y}]：只列最新快照裡還在的（爆炸事件一到就消失），位置用快照內插
    grenadeList: function () {
      var out = [];
      if (!snaps.length) return out;
      var last = snaps[snaps.length - 1];
      if (!last.g) return out;
      var pair = pick(), a = pair.a, b = pair.b, k = pair.k;
      for (var id in last.g) {
        var L = last.g[id], A = a.g ? a.g[id] : null, B = b && b.g ? b.g[id] : null, x = L[2], y = L[3];
        if (A && B) { x = A[2] + (B[2] - A[2]) * k; y = A[3] + (B[3] - A[3]) * k; }
        else if (A) { x = A[2]; y = A[3]; }
        out.push({ id: L[0], code: L[1], x: x, y: y });
      }
      return out;
    },

    // 給測試或除錯看的
    debugState: function () {
      return { pending: pending.length, errX: errX, errY: errY, snaps: snaps.length, seq: seq, predX: pred.x, predY: pred.y,
        reconnecting: Net.reconnecting, heartbeats: Net.stats.heartbeats, corrections: Net.stats.corrections, map: PA.MAP.id };
    },
    // 測試用：模擬網路突然中斷（直接關掉底層傳輸，不是正常離線），用來驗證自動重連
    debugDrop: function () {
      if (!socket || !socket.io || !socket.io.engine) return false;
      socket.io.engine.close();
      return true;
    }
  };

  // 找出畫面時間（延後 INTERP_TICKS）前後的兩個快照與內插比例
  function pick() {
    var last = snaps[snaps.length - 1];
    var rt = base === null ? last.t : (now() - base) / STEP_MS - INTERP_TICKS;
    var a = null, b = null, i;
    for (i = snaps.length - 1; i >= 0; i--) { if (snaps[i].t <= rt) { a = snaps[i]; b = snaps[i + 1] || null; break; } }
    if (!a) { a = snaps[0]; b = null; }
    return { a: a, b: b, k: b ? Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t))) : 0 };
  }

  function doPing() {
    if (!online()) return;
    var t = now();
    socket.emit('pg', t, function (t0) { if (t0 === t) { Net.ping = Math.round(now() - t); emit('status'); } });
  }

  // V0.16（魔彈射手）：射擊法陣、會轉彎的魔彈、傾洩魔彈。同一個人同一種法陣沿用原本的開始時間，動畫才不會重來
  function onHex(s, tp) {
    var i, j, r, o, out, old = Net.hc || [];
    if (Array.isArray(s.hc)) {
      out = [];
      for (i = 0; i < s.hc.length; i++) {
        r = s.hc[i]; o = { o: r[0], k: r[1], x: r[2], y: r[3], ang: r[4], until: tp + r[5], dur: r[5], born: tp, tid: r[6] || 0 };
        for (j = 0; j < old.length; j++) if (old[j].o === o.o && (old[j].k === o.k || (old[j].k === 2 && o.k === 3))) { o.born = old[j].born; if (old[j].k === o.k) { o.dur = old[j].dur; if (Math.abs(old[j].until - o.until) < 0.2) o.until = old[j].until; } break; }
        out.push(o);
      }
      Net.hc = out;
    } else Net.hc = null;
    if (Array.isArray(s.hb)) { out = []; for (i = 0; i < s.hb.length; i++) { r = s.hb[i]; out.push({ id: r[0], k: r[1], x: r[2], y: r[3], ang: r[4], o: r[5], tid: r[6] || 0 }); } Net.hb = out; } else Net.hb = null;
    if (Array.isArray(s.hp)) { out = []; for (i = 0; i < s.hp.length; i++) { r = s.hp[i]; out.push({ id: r[0], x: r[1], y: r[2], r: r[3], age: r[4], delay: r[5], dur: r[6], o: r[7] }); } Net.hp = out; } else Net.hp = null;
  }

  function onSnapshot(s) {
    if (!Net.joined || Net.reconnecting || !s || !Array.isArray(s.p) || !s.me) return;
    var t = now(), i;

    // --- 換地圖（下一回合）：這個快照的位置已經是新地圖上的，先換圖、丟掉舊的快照與預測 ---
    if (s.e) for (i = 0; i < s.e.length; i++) if (s.e[i][0] === 'map') {
      snaps = []; pending = []; errX = errY = 0; Net.mine = null; Net.items = []; Net.smokes = []; Net.fogs = []; Net.frosts = []; Net.zones = []; Net.links = []; Net.mists = []; Net.stains = []; Net.sx = {}; Net.pits = []; Net.wr = {}; Net.hc = Net.hb = Net.hp = null; Net.ft = []; Net.fd = {}; Net.fb = {}; Net.pd = []; Net.vi = null; Net.lo = []; Net.rg = []; Net.kw = []; Net.kf = []; Net.kz = []; Net.yc = []; Net.yb = []; Net.yx = []; Net.yn = []; Net.ytl = {};
      setMap(s.e[i][1], true);
    }

    // --- 時間同步：估計 tick 0 對應的本機時間，緩慢修正 ---
    var sample = t - s.t * STEP_MS;
    if (base === null || Math.abs(sample - base) > 400) base = sample;
    else base += (sample - base) * (sample < base ? 0.1 : 0.02);

    // --- 存快照 ---
    var map = {}, gm = null;
    for (i = 0; i < s.p.length; i++) map[s.p[i][0]] = s.p[i];
    if (s.g && s.g.length) { gm = {}; for (i = 0; i < s.g.length; i++) gm[s.g[i][0]] = s.g[i]; }
    var cut = null; if (s.e) for (i = 0; i < s.e.length; i++) if (s.e[i][0] === 'Zh') (cut || (cut = {}))[s.e[i][1]] = 1;      // V0.65：非線性移動——這一個快照的位置不和前一個內插
    snaps.push({ t: s.t, p: s.p, map: map, g: gm, cut: cut });
    if (snaps.length > 40) snaps.shift();
    Net.latestTick = s.t; Net.supplies = s.sp; Net.me = s.me; Net.stats.snaps++;
    Net.grenades = s.g || [];
    if (Array.isArray(s.m)) { Net.match.state = s.m[0]; Net.match.left = s.m[1]; Net.match.round = s.m[2]; }
    // 喪屍模式（V0.9）：[第幾波, 階段（0 休息、1 進行中）, 這一波還剩幾隻, 休息還剩幾秒, 撐了幾秒]；其他模式沒有
    Net.zw = Array.isArray(s.zw) ? s.zw : null;
    // 偷禮物模式（V0.22；格式在 server/heist.js 開頭）：比分每次都送、地上的禮物有變才送、背著禮物的人有才送
    if (s.flg) Net.flg = s.flg;
    if (s.hs) { Net.hs = s.hs; Net.hk = {}; for (i = 0; s.hk && i < s.hk.length; i++) Net.hk[s.hk[i][0]] = [s.hk[i][1], s.hk[i][2]]; if (s.hg) Net.hg = s.hg; }
    Net.gf = Array.isArray(s.gf) ? s.gf : null;            // V0.10.1：場上的神域（保存神域的宣告）[[主人, x, y, 半徑, 還剩幾秒], …]；有才送
    Net.bo = Array.isArray(s.bo) ? s.bo : null;
    if (s.sy && typeof s.sy === 'object') {                // V0.13：劇本給自己的那一份（格式見 server/story.js 開頭）：只送有變的，接在原本那一份上。門開關了，移動預測用的地圖要跟著換
      var syn = {}, syk; if (!s.sy.f && Net.sy) for (syk in Net.sy) syn[syk] = Net.sy[syk];
      for (syk in s.sy) if (syk !== 'x' && syk !== 'f') syn[syk] = s.sy[syk];
      (s.sy.x || []).forEach(function (q) { delete syn[q]; });
      Net.sy = syn; if (PA.MAP.setDoorBits) PA.MAP.setDoorBits(syn.dr || 0);
      if (drama()) PA.Story.sync(syn);
    }
    if (s.cz && PA.Casino) PA.Casino.sync(s.cz); if ((s.nk || s.nw || s.nd !== undefined) && PA.Nook) PA.Nook.net(s); if (PA.Lounge && (s.lu || s.lw || s.lc !== undefined || s.ln !== undefined)) PA.Lounge.net(s);      /* V0.58：格式在 server/nook.js 開頭 */ if (s.ch && PA.Cheat) PA.Cheat.sync(s.ch); if ((s.gt !== undefined || s.gm || s.hr) && PA.Pit) PA.Pit.net(s);            // V0.56（賭場；格式在 server/casino.js 開頭）：哪些門開著、自己的會員等級。門擋不擋人要在下面的校正之前換好
    // V0.12：sx = 每個人身上魅魔這一類的狀態位元（只列不是 0 的人，每一次都送；沒送 = 大家都是 0）、ab = 場上的深淵（有才送，每一次都送）
    var sxm = {};
    if (Array.isArray(s.sx)) for (i = 0; i < s.sx.length; i++) sxm[s.sx[i][0]] = s.sx[i][1] | 0;
    Net.sx = sxm;
    // V0.17（皮行者）：偽裝中的自己和隊友要畫成誰（伺服器每一包都送；沒有 = 沒有人穿著）。敵人穿著的時候收到的直接就是另一個人的列，這裡不會知道
    var wrm = {};
    for (i = 0; s.wr && i < s.wr.length; i++) { var wq = s.wr[i]; wrm[wq[0]] = { ch: wq[1], w: wq[2], ps: wq[3], name: wq[4] || PA.CHARACTERS.at(wq[1]).name, maxHp: wq[5], lx: wq[6] || 0, cid: wq[7], hp: wq[8] }; }
    Net.wr = wrm;
    if (Array.isArray(s.ab) && s.ab.length) {
      var pits = [], tp = t / 1000, oldp = Net.pits || [], pj;
      for (i = 0; i < s.ab.length; i++) {
        // from：還沒成形 = 現在 + 還要幾秒；第一次看到就已經成形的（中途走進視野）= 早就成形了
        var pr = s.ab[i], po = { id: pr[0], o: pr[1], x: pr[2], y: pr[3], r: pr[4], until: tp + pr[5], from: pr[6] > 0 ? tp + pr[6] : tp - 1, born: tp };
        for (pj = 0; pj < oldp.length; pj++) if (oldp[pj].id === po.id && oldp[pj].o === po.o) { po.born = oldp[pj].born; po.from = oldp[pj].from; break; }      // 原本就在的保留出現、成形的時間（動畫不會重來）
        pits.push(po);
      }
      Net.pits = pits;
    } else if (Net.pits.length) Net.pits = [];
    // V0.21（聖誕魔人；格式在 server/yulefiend.js 開頭）：有才送，每一次都送
    Net.yc = s.yc || []; Net.yb = s.yb || []; Net.yx = s.yx || []; Net.yn = s.yn || [];
    Net.tm = !!s.tm;            // V0.36.2：測試場（用過管理員指令，這一場不計戰績）
    Net.xs = s.xs || null;      // V0.36（神父；格式在 server/priest.js 開頭）：身上的釘、被 Close 的功能、被固定的人、Shift+Delete 的進度
    Net.ft = s.ft || EMPTY_FT; Net.fd = byId(s.fd); Net.fb = byId(s.fb); if (s.as) Net.as = byId(s.as);      // V0.33（福爾圖娜；格式在 server/fortuna.js 開頭）
    if (s.tk && PA.Tokyo) PA.Tokyo.sync(s.tk, s.me);      // V0.60（東京）：電車的階段——要在移動預測之前（車身擋不擋人）
    if (PA.Trench) PA.Trench.sync(s.tw, s.tc);            // V0.73（戰壕；格式在 server/trench.js 開頭）：彈坑、自己在不在機槍上——要在移動預測之前
    Net.lm = s.lm || null; Net.lar = s.lar || null; if (PA.OperaHouse && PA.MAP.opera) PA.OperaHouse.wreckage();      // V0.54（歌劇院；格式在 server/opera.js 開頭）：水晶燈、誰戴著半邊面具
    Net.bl = s.bl || []; Net.sw = s.sw || [];             // V0.62（快樂玫瑰；格式在 server/rose.js 開頭）：每個人身上的快感、正在脹大的頭
    Net.aid = s.aid || [];                                // V0.71（格式在 server/minilove.js 開頭）：緊急醫療的持續回復
    Net.ryu = s.ryu || [];                                // V0.68（如意；格式在 server/ruyi.js 開頭）：寶珠、高山流水
    Net.lf = s.lf || [];
    Net.ig = s.ig || [];                                  // V0.67（禁軍；格式在 server/imperial.js 開頭）：牢不可破、暴怒還剩幾秒、蓄力了多久
    Net.mst = s.mst || [];                                // V0.66（月面騎士；格式在 server/lunar.js 開頭）：每個月面騎士的光澤、混濁還剩幾秒
    Net.lw = s.wm || []; Net.vp = s.vp || [];      // V0.63（林德蠕龍；格式在 server/lindworm.js 開頭）：每一隻的龍鱗和身體（快照的 wm；lw 是賭場休閒樓層的）、地上的毒液
    Net.rq = s.rq || []; Net.vq = s.vq || []; Net.eq2 = s.eq || []; Net.ec = s.ec || []; Net.cq = s.cq || [];      // V0.65（利刃；格式在 server/blade.js 開頭）：國度、空洞、身上的算式、原地的那一個、趨同性消耗
    Net.hdc = s.hdc || []; Net.hdm = s.hdm || []; Net.hdt = s.hdt || [];      // V0.64（獵犬；格式在 server/hound.js 開頭）：每輛車的車頭方向和狀態、飛行中的飛彈、被標定的人
    Net.mo = s.mo || [];                                  // V0.51（女妖；格式在 server/banshee.js 開頭）：停在每個人身上的蝴蝶
    Net.pd = s.pd || []; Net.vi = s.vi || null; Net.lo = s.lo || [];      // V0.47（樂團指揮；格式在 server/maestro.js 開頭）
    Net.rg = s.rg || [];                                  // V0.43（魅影；格式在 server/phantom.js 開頭）：凝固的血
    Net.kw = s.kw || []; Net.kf = s.kf || []; Net.kz = s.kz || [];      // V0.27（巫女；格式在 server/miko.js 開頭）
    // V0.35：隊友說的話（格式在 server/radio.js 開頭）；有隊友的模式裡，有這一欄 = 同一隊有別人。自由混戰（V0.42）有人說話才有
    if (s.cm) { Net.cm = s.cm; emit('orders'); }
    Net.rd = Array.isArray(s.rd) && !!(Net.mode.coop || Net.mode.teams); if (s.rd && s.rd.length) emit('say', s.rd);
    if (s.me && s.me.yt) for (i = 0; i < s.me.yt.length; i++) Net.ytl[s.me.yt[i][0]] = 1;
    onHex(s, t / 1000);                                    // V0.16：法陣、魔彈（有才送，每一次都送）
    if (Array.isArray(s.bd)) { var bdm = {}; for (i = 0; i < s.bd.length; i++) bdm[s.bd[i][0]] = s.bd[i][1]; Net.bd = bdm; emit('damage'); }
    Net.slots = Array.isArray(s.me.sl) ? s.me.sl : null;
    var mine = map[Net.myId];
    var wasAlive = Net.mine ? !!(Net.mine[6] & FL.ALIVE) : false;
    Net.mine = mine || null;

    // --- 地面物品、煙霧（有變才會送） ---
    if (s.it) {
      var items = [];
      for (i = 0; i < s.it.length; i++) { var it = s.it[i]; items.push({ id: it[0], x: it[1], y: it[2], kind: it[3], sub: it[4] }); }
      Net.items = items; emit('items');
    }
    if (s.sm) {
      var sm = [], ts = t / 1000;
      for (i = 0; i < s.sm.length; i++) sm.push({ x: s.sm[i][0], y: s.sm[i][1], r: s.sm[i][2], until: ts + s.sm[i][3], ours: !!s.sm[i][4] });      // ours（V0.64）：自己人放的煙霧彈，看得穿
      Net.smokes = sm;
    }
    if (s.fg) {
      var fg = [], tf = t / 1000;
      for (i = 0; i < s.fg.length; i++) fg.push({ x: s.fg[i][0], y: s.fg[i][1], r: s.fg[i][2], until: tf + s.fg[i][3], ch: s.fg[i][4] || 0 });
      Net.fogs = fg;
    }
    if (s.fz) {                                             // 寒氣：清單有變才會送。原本就在的那幾片保留出現的時間（畫面的淡入不會重來）
      var fz = [], tz = t / 1000, oldz = Net.frosts || [], zj;
      for (i = 0; i < s.fz.length; i++) {
        var zr = s.fz[i], zo = { x: zr[0], y: zr[1], r: zr[2], until: tz + zr[3], born: tz, stuck: !!zr[4], ang: zr[5] || 0, o: zr[6] || 0, ruin: !!zr[7] };
        for (zj = 0; zj < oldz.length; zj++) if (oldz[zj].x === zo.x && oldz[zj].y === zo.y && oldz[zj].o === zo.o) { zo.born = oldz[zj].born; break; }
        fz.push(zo);
      }
      Net.frosts = fz;
    }
    if (s.zn) {                                             // V0.8：巫妖留在場上的東西（清單有變才會送）。出現的時間照伺服器說的「已經過了幾秒」往回推
      var zn = [], tn = t / 1000;
      for (i = 0; i < s.zn.length; i++) {
        var q0 = s.zn[i];
        zn.push({ kind: q0[0], x: q0[1], y: q0[2], r: q0[3], until: tn + q0[4], born: tn - q0[5], o: q0[6] || 0, shade: !!q0[7], ang: q0[8] || 0, arc: q0[9] || 0, p1: q0[10] || 0, id: q0[11] || 0 });
      }
      Net.zones = zn;
    }
    if (s.lk) {
      var lk = [], tl = t / 1000;
      for (i = 0; i < s.lk.length; i++) lk.push({ until: tl + s.lk[i][0], o: s.lk[i][1] || 0, share: s.lk[i][2] || 0, ids: s.lk[i].slice(3) });
      Net.links = lk;
    }
    if (s.ms) {                                             // V0.8.1：血液擴散留下的血霧（清單有變才會送）。原本就在的那幾片保留出現的時間
      var ms = [], tm = t / 1000, oldm = Net.mists || [], mj;
      for (i = 0; i < s.ms.length; i++) {
        var mr = s.ms[i], mo = { x: mr[0], y: mr[1], r: mr[2], until: tm + mr[3], born: tm, o: mr[4] || 0 };
        for (mj = 0; mj < oldm.length; mj++) if (oldm[mj].x === mo.x && oldm[mj].y === mo.y && oldm[mj].o === mo.o) { mo.born = oldm[mj].born; break; }
        ms.push(mo);
      }
      Net.mists = ms;
    }

    if (s.bs) {                                             // V0.9.4：地上的血跡（被動 harvest；清單有變才會送）。原本就在的保留出現的時間
      var bs = [], tb = t / 1000, oldb = Net.stains || [], bj;
      for (i = 0; i < s.bs.length; i++) {
        var br = s.bs[i], bo = { id: br[0], x: br[1], y: br[2], until: tb + br[3], born: tb, o: br[4] || 0 };
        for (bj = 0; bj < oldb.length; bj++) if (oldb[bj].id === bo.id && oldb[bj].x === bo.x && oldb[bj].y === bo.y) { bo.born = oldb[bj].born; break; }
        bs.push(bo);
      }
      Net.stains = bs;
    }

    // --- 名單 / 排行榜 ---
    if (s.ro) {
      var old = Net.roster, r = {}, joinedIds = [];
      for (i = 0; i < s.ro.length; i++) {
        var e = s.ro[i];
        r[e[0]] = { id: e[0], name: e[1], kills: e[2], deaths: e[3], gone: !!e[4], ch: e[6] || 0, npc: !!e[7], mo: e[8] || 0, lord: e[9] || 0, alias: !!e[10], team: e[11], ht: e[12] || 0 };      // team / ht（V0.22 偷禮物）：隊伍、這一局送進多少分
           // npc：喪屍（V0.9，第 8 個 = 1）；mo：召喚物的主人（V0.9.1，第 9 個）；lord：眷屬的君王（V0.9.4，第 10 個）
        if (!old[e[0]] && !e[7] && !e[10]) joinedIds.push(e[0]);      // alias（V0.17，第 11 個 = 1）：偽裝用的化名，不是真的有人加入
      }
      var first = !Object.keys(old).length;
      Net.roster = r;
      // 自己的角色以伺服器的名單為準（正常情況進房間後不會變；變了就把數值倍率一起換掉，移動預測才對得上）
      var mineR = r[Net.myId], myChar = mineR ? PA.CHARACTERS.at(mineR.ch) : null;
      if (myChar && myChar !== Net.char) {
        Net.char = myChar;
        var lo2 = {}; for (var lk in (Net.loadout || {})) lo2[lk] = Net.loadout[lk];
        lo2.c = myChar.id; Net.eq = PA.Loadout.equipMods(lo2); if (Net.mode.casino) Net.eq = PA.CASINO.gear(Net.eq, lo2);
      }
      emit('roster', first ? [] : joinedIds);
    }

    // --- 自己：伺服器校正 ---
    if (mine) {
      if (PA.MAP.casino && PA.Casino && PA.Casino.follow(mine[1], mine[2])) { pending = []; errX = errY = 0; }      // V0.59：到了另一層，先把那一層載好
      var alive = !!(mine[6] & FL.ALIVE), map0 = PA.MAP, eq = stepEq();
      while (pending.length && pending[0].seq <= s.me.a) pending.shift();
      var ox = pred.x, oy = pred.y;
      pred.x = mine[1]; pred.y = mine[2]; pred.st = s.me.st; pred.ex = s.me.ex;
      if (s.me.car) { pred.ch = s.me.car[0]; pred.cvx = s.me.car[1]; pred.cvy = s.me.car[2]; }      // V0.64：車輛的方向和速度也對回伺服器的，再把還沒確認的輸入重跑一次
      if (alive) for (i = 0; i < pending.length; i++) { var q = pending[i]; if (q.alive) map0.stepPlayer(pred, q.bits, q.mult, q.cs, eq); }
      var ex = ox - pred.x, ey = oy - pred.y, d2 = ex * ex + ey * ey;
      if (!alive || !wasAlive || d2 > 48 * 48 || carried(mine) || nailed(mine)) { errX = 0; errY = 0; }   // 重生、差太多、或位置由伺服器帶著走：直接跟上
      else if (d2 > 0.0001) { errX += ex; errY += ey; if (d2 > 4) Net.stats.corrections++; }
      // 武器：剛加入時以伺服器為準；送出切換一小段時間後也以伺服器為準（撿武器、模式換武器都從這裡同步）
      if (!wInit) { wInit = true; localW = mine[5]; }
      else if (mine[5] !== localW && t - switchAt > 600) localW = mine[5];
    }

    // --- 事件（開槍、命中、死亡…）---
    if (s.e) for (i = 0; i < s.e.length; i++) emit('event', s.e[i]);
    emit('snapshot', s);
  }
})();
