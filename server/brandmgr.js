'use strict';
/*
 * PIXEL ARENA V0.9.5 - 測試用角色「品牌經理」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 之後同一筆資料要做成 Boss 模式的 Boss、最後削數值轉成正式角色，所以這裡的每一段都只看「角色資料的欄位」「技能的 kind」「武器資料的欄位」，
 * 不看角色 id：任何角色在 shared/characters.js 寫了這些欄位就會有同樣的效果，數字全部從資料來。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們
 * （找「V0.9.5」就看得到每一個接點）。
 *
 * ── 被動（角色資料的欄位）─────────────────────────────────────
 *   domain   保存的使命：p.gd = 現在幾層「保存神域」。出生時 start 層（brandSpawn）、擊殺 +kill 層（brandGain，room.js 的 kill()）。
 *            每一層的倍率（CHARS.domainMods）：造成的傷害（damage()）、攻擊速度（attackCd()）、移動速度（modsOf()）、
 *            生命上限（brandHp()）、攻擊範圍（近戰揮擊的距離、砸地衝擊波的長度、衝鋒每一錘的距離）。
 *            層數到了技能的 evolveAt，那一格換成強化版（room.js 的 syncSkills()）
 *   oath     黑之誓約：p.ob = 現在幾層「漆黑之神的加護」。每 per 層，每一次攻擊追加一次釘子追擊（oathChase()）：
 *            釘子一根一根排進 this.nailQ，時間到就釘下去（updateNails()）。「一次攻擊」用一個記號物件分辨（傷害的 o.chase）：
 *            普攻是那一次揮擊（連同它砸地的衝擊波），技能是那一次施放——同一個記號只觸發一次
 * ── 武器（武器資料的欄位）─────────────────────────────────────
 *   slam     揮擊沒打中人就砸在地上：groundSlam() 放出一道沿著揮擊方向往前跑的衝擊波（this.rifts，updateRifts()）
 * ── 主動技能（kind）──────────────────────────────────────────
 *   施放中的狀態都在 p.seq：{ kind, k 技能資料, slot, uid, w 傷害用的武器代號, ph 現在是哪一段, at 這一段到什麼時候, ang 施放方向, tok 釘子追擊的記號, … }
 *   施放中不能自己移動、不能攻擊、方向鎖住、不會被擊退；被暈眩、被抓住就中斷（brandEnd）。躍在空中的那一段用滯空的狀態（p.air.vault），打不到也抓不到。
 *   verdict  審判！：ph 'cast'（伸手）。釘雨自己留在場上（this.hails，updateHails()），人可以先走
 *   impale   釘啊，伸長吧：ph 'mark'（伸手、預警跟著目標）→ 釘子刺出來、釘住（nailDown()）→ 'vault'（躍起）→ 落地衝擊（brandLand()）→ 'recover'
 *   crusade  神之旨意及價值與吾等同在：ph 'windup'（舉錘）→ 'charge'（衝鋒，每隔一段時間 brandStrike() 一錘）→ 'recover'
 *   sever    幾度揮落，吾將斷絕汝之誕生：ph 'pin'（伸手、一排釘子）→ 'windup' → 'charge' → 'wait' → 'vault' → 落地衝擊 → 'recover'
 * ── 被釘住（任何角色都可能）────────────────────────────────────
 *   q.nl = { until, x, y, o 誰釘的 }：位置固定、不會被擊退、不能放技能（Q / E / C、V、R、空白鍵），可以轉向、普攻、舉盾、丟東西。
 *   被抓取技能抓走、被釘他的人的落地衝擊打中，釘子就碎了。被動「不屈」照暈眩的倍率縮短
 *
 * ── 預警（Boss 版直接沿用）─────────────────────────────────────
 *   telegraph(施放者, 形狀, x, y, a, b, 方向, 幾秒, 跟著誰) 只送事件、不做判定：瀏覽器在地上畫金色的預警，時間到剛好填滿。
 *   形狀 1 圓（a = 半徑）、2 扇形（x, y = 頂點，a = 距離、b = 角度）、3 長條（x, y = 起點，a = 長度、b = 半寬）；跟著誰 = 玩家編號（圓心跟著他走）
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['tg', 施放者, 形狀, x, y, a, b, 方向, 幾秒, 跟著誰]                       預警
 *   ['gd', 玩家, 現在幾層, 原本幾層, 原因（1 出生、2 擊殺、3 測試指令）]         保存神域的層數變了（出生的那一次不送，看快照）
 *   ['ob', 玩家, 現在幾層, 原本幾層, 原因（2 強化版的技能、3 測試指令）]         漆黑之神的加護的層數變了
 *   ['nl', 主人, 目標, 幾根, 第一根幾秒後, 每一根隔幾秒]                         釘子追擊（每一根釘下去是一個 'hit' 事件，武器代號 nail_pursuit）
 *   ['np', 被釘住的人, 幾秒, 誰釘的, x, y]                                      被釘住
 *   ['sq', 主人, x, y, 方向, 長度, 速度, 寬度]                                  砸地的衝擊波（打中的人是 'hit' 事件，武器代號就是那把武器）
 *   ['cs', 施放者, 階段, 數字, 格, uid, …]  照 room.js 的格式；這幾種技能用到的階段：
 *     1  發動。verdict：後面是圓心 x、y、半徑、預警秒數、幾波、每波隔幾秒
 *              impale：數字 = 目標，後面是目標的 x、y、預警秒數
 *              crusade / sever：後面是方向、自己的 x、y
 *     6  impale：準心附近沒有目標（不進冷卻）
 *     10 impale：釘子刺出來了（數字 = 釘到誰，0 = 落空；後面是 x、y）
 *     11 躍起（後面是起點 x、y、落點 x、y、滯空秒數、落地衝擊的半徑）
 *     12 落地（數字 = 打中幾人；後面是 x、y、半徑）
 *     13 sever：一排釘子落下（數字 = 釘住幾人；後面是方向、距離、角度、[每個人的編號, x, y, …]）
 *     14 開始衝鋒（後面是方向、x、y）       15 一錘（數字 = 打中幾人；後面是 x、y、第幾錘）       16 衝完（後面是 x、y）
 *     2  結束（數字 0 = 正常、1 = 死亡、2 = 被打斷、3 = 技能不見了）
 * 快照給自己的：me.gd 保存神域幾層、me.ob 漆黑之神的加護幾層、me.nd 自己被釘住還剩幾秒、me.mh 現在的生命上限。
 * 別人的層數和有沒有被釘住在快照那一列的第 9 欄（CHARS.brandBits）。
 *
 * ══ V0.10.1 追加（兩個被動、釘的標記、第二套技能組；一樣只看欄位和 kind）══════════════════
 *   p.gd 改成「現在算幾層」= max(p.gdb 真正有幾層, p.gdx 站在自己的神域裡當作幾層)；改層數一律走 brandGain / domainSync
 *   relic     約定之錘：p.pv = 幾層「保存」、p.pvAt = 下一次什麼時候給（tickRelic）。每 step 層升一階（CHARS.relicTier），
 *             效果（relicMods）：砸地的衝擊波變寬變遠變痛（groundSlam）、巨錘打中的人被刻上釘的標記（damage() 的 o.hammer 或有 slam 的近戰武器）、
 *             每次揮擊都放出衝擊波（room.js 揮擊判定結束的地方）
 *   釘的標記  q.nmk = { until, o 誰刻的, osid }（nailMark）：釘子追擊優先飛向被標記的敵人、傷害提高（oathChase）；神域結束時引爆
 *   laststand 保存神域的宣告（被動）：p.lsN 這條命用掉幾次、p.lsUntil 生命鎖到什麼時候。damage() 扣完生命之後呼叫 lastStandGuard，
 *             處決（monarch.js 的 slay）呼叫 lastStandTry
 *   revelation 啟示：ph 'strike'（舉錘）→ 衝擊波 this.shocks 一圈往外擴（updateShocks）→ 'recover'。掃到的人：傷害、減速 q.bsl、釘的標記
 *   vow        誓約：按下去就生效 p.vow = { until, k }（傷害倍率、不會被擊退暈眩釘住沉默；釘子追擊命中回復生命在 updateNails），ph 'swear' 只是動作
 *   proclaim   保存神域的宣告：ph 'plant'（插錘）→ openField：this.fields 多一片神域（updateFields：自己在裡面 p.gdx、敵人減速 q.fsl、
 *             一波一波的金釘 f.pend）→ 時間到 endField 引爆。被動觸發的那一次不等動作、馬上展開
 * 事件：
 *   ['pv', 玩家, 現在幾層, 原本幾層, 現在第幾階, 原本第幾階, 原因（1 時間到、3 測試指令）]      「保存」的層數變了
 *   ['nm', 被標記的人, 幾秒, 誰刻的, 1 = 新刻上去的（0 = 原本就有，重新計時）]               釘的標記
 *   ['nmx', 被標記的人, 誰刻的]                                                          標記被引爆
 *   ['sl', 被減速的人, 幾秒, 減速百分比, 誰]                                              啟示的減速
 *   ['vw', 玩家, 階段（1 開始、0 結束、2 釘子追擊回復了生命）, 數字（秒數／回復量）]           誓約
 *   ['ls', 玩家, 生命鎖幾秒, 保存神域降到幾層]                                            被動「保存神域的宣告」觸發
 *   ['df', 主人, 階段（1 展開、2 結束並引爆、0 消失）, x, y, 半徑, 展開：幾秒／結束：打中幾人, 展開：1 = 被動觸發的]   神域
 *   ['dn', 主人, 0, 神域的 x, y, 神域的半徑, 預警秒數, 每一根的半徑, [x, y, x, y, …]]        神域裡落下一波金釘
 *   神域結束前 burstWarn 秒另外送一個 'tg'（整片神域的圓）：要引爆了
 *   'cs' 多的階段：1 發動——revelation：x、y、半徑、舉錘秒數；vow：x、y、持續秒數；proclaim：x、y、半徑、插錘秒數、1 = 被動觸發的
 *                 7 vow：層數不夠（數字 = 還差幾層；不進冷卻）   19 revelation：敲下去（x、y、半徑、擴散速度）
 * 快照給自己的：me.pv [保存幾層, 下一次還要幾秒]、me.vw 誓約還剩幾秒、me.ls [被動還剩幾次, 生命還鎖幾秒]、me.nk 自己身上的釘的標記還剩幾秒；
 * 快照的 gf = 附近的神域 [[主人, x, y, 半徑, 還剩幾秒], …]（中途走進視野的人靠它補畫）。別人的狀態在第 9 欄多的位元（CHARS.brandBits2）。
 */
const CFG = require('../shared/config.js');
const { ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const DT = CFG.DT, PR = CFG.PLAYER_R;
const D2R = Math.PI / 180;
const NAIL_W = weaponConfig.nailW, SEVER_W = weaponConfig.severW;
const BRAND_KINDS = { verdict: 1, impale: 1, crusade: 1, sever: 1, revelation: 1, vow: 1, proclaim: 1 };      // V0.10.1：後三種是第二套技能組的
const TG = { CIRCLE: 1, FAN: 2, LANE: 3 };
const NAIL_TRACK = 1.5;          // 預警跟著目標的技能（impale 的 track）：目標跑到 range × 這個倍數以外就釘不到
const DOWN = Math.PI / 2;        // 從天上釘下來的傷害用的方向（畫面往下）
const BODY_GAP = 12;             // 衝鋒時不穿過敵人：停在離他這麼遠的地方頂著打
const FIELD_KB = 220;            // 神域結束引爆時，裡面的人被往外推的力道（V0.10.1）
const FIELD_SLOW_HOLD = 0.2;     // 神域的減速每個 tick 重新給，離開之後留這麼久

function install(Room, T) {
  const { EPS, DASH_STEP, r1, r2, uidOf, cdKey, skillW } = T;
  const P = Room.prototype;

  // ------------------------------------------------------------------ 共用的小工具
  // 這個人現在的「保存神域」倍率（沒有這個被動、0 層 = 全部 1）
  P.brandMods = function (p) { return CHARS.domainMods(p.chr.domain, p.gd); };
  // 快照的角色狀態（第 9 欄）裡的那幾個位元：被釘住、保存神域幾層、釘子追擊幾次
  P.brandBits = function (p) {
    if (!(p.nl || p.gd || p.ob || p.nmk || p.vow || p.pv)) return 0;
    return CHARS.brandBits(!!p.nl, p.gd, CHARS.pursuits(p.chr.oath, p.ob)) | CHARS.brandBits2(!!p.nmk, !!p.vow, CHARS.relicTier(p.chr.relic, p.pv));      // V0.10.1：釘的標記、誓約、約定之錘第幾階
  };
  // 這個人現在的「約定之錘」效果（V0.10.1；沒有這個被動、還沒升階 = 全部沒有）
  P.relicMods = function (p) { const R = p.chr.relic; return CHARS.relicMods(R, R ? CHARS.relicTier(R, p.pv) : 0); };
  // q 身上有沒有 a 刻的「釘的標記」
  P.markedBy = function (a, q, now) { const m = q.nmk; return !!m && m.o === a.id && m.osid === a.sid && now < m.until; };
  // 這個人現在正在做的動作（room.js 的 actOf；0 = 不是這個檔案管的）
  P.brandAct = function (p) {
    const s = p.seq;
    if (!s) return 0;
    return s.ph === 'cast' || s.ph === 'mark' || s.ph === 'pin' ? ACT.DECREE : ACT.CRUSADE;
  };
  // 預警：只送事件
  P.telegraph = function (p, shape, x, y, a, b, ang, dur, follow) {
    this.events.push(['tg', p ? p.id : 0, shape, r1(x), r1(y), Math.round(a), Math.round(b || 0), r2(ang || 0), r2(dur), follow || 0]);
    if (this.boss && p && p.bo) this.boss.onWarn(shape, x, y, a, b || 0, ang || 0, dur, follow || 0);      // V0.10：電腦隊友會躲 Boss 的預警
  };
  // 釘得到、指定得到這個人嗎
  // （合併 V0.9.4 時加的：被血之冊封釘住的、升空中的、在血繭裡的人也釘不到、指定不到——和 monarch.js 的 seizable() 同一套規則）
  P.nailable = function (p, q, now) {
    return q !== p && q.alive && !q.gone && !q.air && !q.grabbedBy && !this.nailProof(q) && now >= q.invulnUntil && now >= q.wuUntil && !this.ally(p, q);
  };
  P.nailProof = function (q) { return !!q.pin || this.aloft(q) || !!this.shellOf(q) || this.steadfast(q); };
  /*
   * 指定一名敵人（和暗黑強襲同一個挑法）：離自己 range 以內（walls：中間不能隔著牆）、離準心 pick 以內的敵人裡，離準心最近的那一個。
   * 客戶端沒送準心距離（電腦對手）就改看瞄準的那條線：離線最近的那一個。
   */
  P.brandTarget = function (p, k, now) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : 0, cx = p.x + ux * ad, cy = p.y + uy * ad;
    let best = null, bestS = 1e9;
    for (const q of this.players.values()) {
      if (!this.nailable(p, q, now)) continue;
      const qn = ad > 0 ? this.closest(q, cx, cy) : this.nearLine(q, p.x, p.y, ux, uy, k.range), dx = qn.x - p.x, dy = qn.y - p.y;
      if (Math.hypot(dx, dy) > k.range + PR) continue;
      let sc;
      if (ad > 0) sc = Math.hypot(qn.x - cx, qn.y - cy);
      else { const along = Math.max(0, Math.min(k.range, dx * ux + dy * uy)); sc = Math.hypot(dx - ux * along, dy - uy * along); }
      if (sc > k.pick + PR || sc >= bestS) continue;
      if (k.walls && !this.losTo(p.x, p.y, q)) continue;
      best = q; bestS = sc;
    }
    return best;
  };

  // ------------------------------------------------------------------ 被動「保存的使命」（domain）、「黑之誓約」（oath）
  // 生命上限 = equip() 算的（角色 × 裝備 + 飢餓）× 神域的倍率。heal：上限提高的那一刻，現有的生命也加上同樣的量
  P.brandHp = function (p, heal) {
    const base = (p.eq.maxHp + p.hg.hpAdd) * (p.bo ? p.bhm : 1), mh = Math.max(1, Math.round(base * this.brandMods(p).hp)), d = mh - p.maxHp;
    p.maxHp = mh;
    if (heal && d > 0 && p.alive) p.hp += d;
    if (p.hp > p.maxHp) p.hp = p.maxHp;
  };
  // 重生的那一刻（room.js 的 spawn：equip 之後、補滿生命之前）：兩個被動從頭來
  P.brandSpawn = function (p) {
    const D = p.chr.domain, O = p.chr.oath;
    p.seq = null; p.nl = null;
    p.gdb = D ? D.start : 0; p.gdx = 0; p.gd = p.gdb; p.ob = O ? O.start : 0;
    // V0.10.1：「保存」從 0 開始、第一次在 every 秒之後給；誓約、身上的標記與減速清掉；被動「保存神域的宣告」補滿
    p.pv = 0; p.pvAt = this.time + (p.chr.relic ? p.chr.relic.every : 0);
    p.vow = null; p.nmk = null; p.bsl = null; p.fsl = null; p.lsN = 0; p.lsUntil = 0;
    if (D) { this.brandHp(p, false); this.syncSkills(p); }
  };
  // 死亡的那一刻（room.js 的 kill()；任何角色）：層數、誓約、身上的釘子與標記都清掉。自己展開的神域在下一個 tick 消失（updateFields）
  P.brandDeath = function (v) {
    v.nl = null; v.gd = 0; v.gdb = 0; v.gdx = 0; v.ob = 0; v.pv = 0;
    if (v.vow) { v.vow = null; this.events.push(['vw', v.id, 0, 0]); }
    v.nmk = null; v.bsl = null; v.fsl = null; v.lsUntil = 0;
  };
  /*
   * 「保存神域」現在算幾層（p.gd）= 真正有的（p.gdb）和站在自己的神域裡當作的（p.gdx）比較大的那一個。
   * 變了就重算生命上限、換強化版的技能、送事件。heal：上限提高的那一刻現有的生命要不要跟著加
   * （擊殺拿到的要加；走進自己的神域那一種不加——不然走進走出可以一直補血）。why：1 出生、2 擊殺、3 測試指令、4 走進自己的神域、5 離開或神域結束、6 被動觸發後降下來
   */
  P.domainSync = function (p, why, heal) {
    const D = p.chr.domain, old = p.gd;
    p.gd = D ? Math.max(0, Math.min(D.max, Math.max(p.gdb || 0, p.gdx || 0))) : 0;
    if (p.gd === old) return 0;
    this.brandHp(p, !!heal);
    this.syncSkills(p);                                  // 到了門檻：那一格換成強化版
    this.events.push(['gd', p.id, p.gd, old, why || 0]);
    return p.gd - old;
  };
  // 「保存神域」多 n 層（負的 = 少）。why：1 出生、2 擊殺、3 測試指令
  P.brandGain = function (p, n, why) {
    const D = p.chr.domain;
    if (!D) return 0;
    p.gdb = Math.max(0, Math.min(D.max, (p.gdb || 0) + Math.round(n)));      // V0.10.1：改的是真正有的那幾層，現在算幾層交給 domainSync
    return this.domainSync(p, why, true);
  };
  // ------------------------------------------------------------------ V0.10.1 被動「約定之錘」（relic）
  // 「保存」多 n 層（負的 = 少）。why：1 時間到、3 測試指令
  P.relicGain = function (p, n, why) {
    const R = p.chr.relic;
    if (!R) return 0;
    const old = p.pv, t0 = CHARS.relicTier(R, old);
    p.pv = Math.max(0, Math.min(R.max, (p.pv || 0) + Math.round(n)));
    if (p.pv !== old) this.events.push(['pv', p.id, p.pv, old, CHARS.relicTier(R, p.pv), t0, why || 0]);
    return p.pv - old;
  };
  // 每個 tick（tickBrand）：每隔 every 秒，身上有幾層保存神域就給「幾層 × per」層（一層都沒有的那一次就跳過）
  P.tickRelic = function (p, now) {
    const R = p.chr.relic;
    if (now < p.pvAt - EPS) return;
    p.pvAt = now + R.every;
    if (p.gd > 0 && p.pv < R.max) this.relicGain(p, p.gd * R.per, 1);
  };
  // 每個 tick（room.js 的 updatePlayer；有這些狀態、或有被動 relic 的人才會到這裡）：到期的清掉、約定之錘計時
  P.tickBrand = function (p, now) {
    if (p.nmk && now >= p.nmk.until - EPS) p.nmk = null;
    if (p.bsl && now >= p.bsl.until - EPS) p.bsl = null;
    if (p.fsl && now >= p.fsl.until - EPS) p.fsl = null;
    if (p.vow && now >= p.vow.until - EPS) { p.vow = null; this.events.push(['vw', p.id, 0, 0]); }
    if (p.chr.relic) this.tickRelic(p, now);
  };
  // 這幾種狀態讓移動速度剩多少（room.js 的 slowOf）：啟示的減速、站在別人的神域裡
  P.brandSlow = function (p, now) { return (p.bsl && now < p.bsl.until ? p.bsl.mult : 1) * (p.fsl && now < p.fsl.until ? p.fsl.mult : 1); };
  // ------------------------------------------------------------------ V0.10.1「釘的標記」
  // a 在 v 身上刻下標記（重新計時）。回傳有沒有刻上去
  P.nailMark = function (v, a, now) {
    const O = a ? a.chr.oath : null;
    if (!O || !v.alive || v === a || this.ally(a, v)) return false;
    const fresh = !this.markedBy(a, v, now);
    v.nmk = { until: now + O.markTime, o: a.id, osid: a.sid };
    this.events.push(['nm', v.id, r2(O.markTime), a.id, fresh ? 1 : 0]);
    return true;
  };
  // 「漆黑之神的加護」多 n 層。why：2 強化版的技能、3 測試指令
  P.oathGain = function (p, n, why) {
    const O = p.chr.oath;
    if (!O) return 0;
    const old = p.ob;
    p.ob = Math.max(0, Math.min(O.max, p.ob + Math.round(n)));
    if (p.ob !== old) this.events.push(['ob', p.id, p.ob, old, why || 0]);
    return p.ob - old;
  };
  /*
   * 釘子追擊：a 的這一次攻擊（記號 tok）第一次真的打到人（v）的時候，照層數排幾根釘子追著他釘下去。
   * 那一下就把 v 打死了：不觸發、記號留著（同一次攻擊還打到別人的話，換那個人被追）。
   */
  P.oathChase = function (a, v, tok, now) {
    const O = a.chr.oath;
    if (!O || tok.chased || !a.alive || v.hp <= 0) return;
    const n = CHARS.pursuits(O, a.ob);
    if (n <= 0) return;
    tok.chased = true;
    // V0.10.1：優先飛向被標記的敵人——打中的這個人自己有標記就釘他，不然改釘 leash 以內最近的一個被標記的敵人；釘在被標記的人身上傷害提高
    let t = v;
    if (!this.markedBy(a, v, now)) {
      let bd = O.leash + PR;
      for (const q of this.players.values()) {
        if (q === a || q === v || !q.alive || q.air || !q.nmk || !this.markedBy(a, q, now) || this.ally(a, q)) continue;
        const d = Math.hypot(q.x - a.x, q.y - a.y);
        if (d < bd) { bd = d; t = q; }
      }
    }
    const dmg = O.damage * (this.markedBy(a, t, now) ? 1 + O.markBonus : 1);
    for (let i = 0; i < n; i++) this.nailQ.push({ at: now + O.delay + O.interval * i, o: a.id, osid: a.sid, t: t.id, tsid: t.sid, dmg, leash: O.leash });
    this.events.push(['nl', a.id, t.id, n, r2(O.delay), r2(O.interval)]);
  };
  // 每個 tick：時間到的釘子釘下去。主人死了、離開了，剩下的釘子就散了；目標死了、打不到、跑太遠，那一根落空
  P.updateNails = function (now) {
    const q = this.nailQ;
    if (!q.length) return;
    let due = null, keep = 0;
    for (let i = 0; i < q.length; i++) { if (now >= q[i].at - EPS) (due || (due = [])).push(q[i]); else q[keep++] = q[i]; }
    q.length = keep;
    if (!due) return;
    for (const n of due) {
      const a = this.byId.get(n.o), v = this.byId.get(n.t);
      if (!a || a.sid !== n.osid || a.gone || !a.alive) continue;
      if (!v || v.sid !== n.tsid || !v.alive || v.air || this.ally(a, v)) continue;
      if (Math.hypot(v.x - a.x, v.y - a.y) > n.leash + PR) continue;
      this.lastDealt = 0;
      this.damage(v, a, n.dmg, { kind: 'skill', w: NAIL_W, dir: DOWN, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true, noflinch: true });
      // V0.10.1：「誓約」生效中——釘子追擊每命中一根回復生命
      if (a.vow && a.alive && this.lastDealt > 0 && a.vow.k.heal > 0) { const h = this.heal(a, a.vow.k.heal); if (h.hp + h.ov > 0) this.events.push(['vw', a.id, 2, h.hp + h.ov]); }
    }
  };

  // ------------------------------------------------------------------ 被釘住
  // 把 q 釘在原地 t 秒（a = 誰釘的）。回傳有沒有釘住
  P.nailDown = function (q, a, t, now) {
    const rs = q.chr.resist;
    t *= rs ? rs.stun : 1;                               // 被動「不屈」：照暈眩的倍率縮短
    if (!(t > 0) || !q.alive || q.air || q.grabbedBy || q.vow || this.nailProof(q)) return false;      // V0.10.1：「誓約」生效中釘不住
    if (q.fs) this.endGrab(q, 2);                        // 他正壓著別人：那個人先被放開
    this.interrupt(q, now);                              // 蓄力、瞄準、衝刺、施放到一半的技能都中斷
    q.kvx = 0; q.kvy = 0;
    q.nl = { until: Math.max(now + t, q.nl ? q.nl.until : 0), x: q.x, y: q.y, o: a ? a.id : 0 };
    this.events.push(['np', q.id, r2(q.nl.until - now), a ? a.id : 0, r1(q.x), r1(q.y)]);
    return true;
  };
  // 每個 tick（room.js 的 updatePlayer 一開始）：被釘住的人位置固定；時間到就鬆開
  P.tickNailed = function (p, now) {
    const n = p.nl;
    if (now >= n.until - EPS || p.pin) { p.nl = null; return; }      // 被血之冊封釘住（V0.9.4 的 p.pin）：金釘就碎了，位置交給那一邊管
    p.x = n.x; p.y = n.y; p.kvx = 0; p.kvy = 0;
  };

  // ------------------------------------------------------------------ 武器的 slam：沒打中人就砸在地上
  /*
   * room.js 的揮擊判定結束、這一下一個人都沒打到的時候呼叫。錘頭砸在身前（揮擊的距離，牆擋住就砸在牆前），
   * 衝擊波從那裡沿著揮擊方向往前跑（牆擋下來的地方就是終點——牆不會動，所以在砸下去的這一刻就定了）。
   */
  P.groundSlam = function (p, s, sw, now) {
    const S = sw.slam, m = this.brandMods(p), map = this.map, ang = p.aim, ux = Math.cos(ang), uy = Math.sin(ang);
    const reach = (sw.range + (s.st.range || 0)) * p.hg.rangeMult * m.range;
    const w0 = map.raycast(p.x, p.y, p.x + ux * reach, p.y + uy * reach);
    const d0 = w0 ? Math.max(0, Math.hypot(w0.x - p.x, w0.y - p.y) - 2) : reach, x0 = p.x + ux * d0, y0 = p.y + uy * d0;
    // V0.10.1：被動 relic（約定之錘）升階之後，衝擊波變寬、變遠、變痛；這一下揮擊已經打到的人（每次揮擊都放衝擊波的那一階）不會再被衝擊波打一次
    const rm = this.relicMods(p), tier = p.pv ? CHARS.relicTier(p.chr.relic, p.pv) : 0, width = S.width * rm.slamWidth;
    let len = S.range * m.range * rm.slamRange;
    const w1 = w0 ? w0 : map.raycast(x0, y0, x0 + ux * len, y0 + uy * len);
    if (w0) len = 0; else if (w1) len = Math.max(0, Math.hypot(w1.x - x0, w1.y - y0));
    this.rifts.push({ x: x0, y: y0, ux, uy, ang, d: 0, len, sp: Math.max(20, S.speed), hw: width / 2, dmg: S.damage * rm.slamDamage, kb: S.knockback || 0, stun: S.stun || 0, o: p.id, osid: p.sid, w: s.w, hit: new Set(s.hit), tok: s, first: true });
    this.events.push(['sq', p.id, r1(x0), r1(y0), r2(ang), Math.round(len), Math.round(S.speed), Math.round(width), tier]);
  };
  // 每個 tick：衝擊波往前跑，這一段掃過的敵人各吃一次傷害
  P.updateRifts = function (now) {
    const rs = this.rifts;
    if (!rs.length) return;
    let keep = 0;
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i], o = this.byId.get(r.o), own = o && o.sid === r.osid && !o.gone ? o : null;
      if (!own) continue;                                // 主人離開了：衝擊波消失
      const d0 = r.first ? -PR - 2 : r.d - PR - 2;       // 第一個 tick 連錘頭砸下去的那一點後面一點也算
      r.first = false;
      r.d = Math.min(r.len, r.d + r.sp * DT);
      for (const q of this.players.values()) {
        if (q === own || this.ally(own, q)) continue;
        if (q.alive && q.sh && q.sh.up && !r.hit.has('s' + q.id)) {      // 路上別人的陰影（V0.8）
          const sx = q.sh.x - r.x, sy = q.sh.y - r.y, sa = sx * r.ux + sy * r.uy;
          if (sa >= d0 && sa <= r.d + PR && Math.abs(sx * r.uy - sy * r.ux) <= r.hw + CFG.HIT_R) { r.hit.add('s' + q.id); this.hitShade(q, own, r.dmg); }
        }
        if (!q.alive || q.air || r.hit.has(q.id)) continue;
        const qn = this.nearLine(q, r.x, r.y, r.ux, r.uy, r.d), dx = qn.x - r.x, dy = qn.y - r.y, along = dx * r.ux + dy * r.uy;
        if (along < d0 || along > r.d + PR || Math.abs(dx * r.uy - dy * r.ux) > r.hw + PR) continue;
        if (!this.losTo(r.x, r.y, q)) continue;
        r.hit.add(q.id);
        this.damage(q, own, r.dmg, { kind: 'melee', w: r.w, dir: r.ang, kb: r.kb, stun: r.stun, x: q.x, y: q.y, nocrit: true, chase: r.tok });
      }
      if (r.d < r.len - 0.001) rs[keep++] = r;
    }
    rs.length = keep;
  };

  // ------------------------------------------------------------------ 釘雨（verdict 留在場上的東西）
  P.updateHails = function (now) {
    const hs = this.hails;
    if (!hs.length) return;
    let keep = 0;
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i], o = this.byId.get(h.o), own = o && o.sid === h.osid && !o.gone ? o : null;
      if (!own) continue;                                // 主人離開了：釘雨停
      while (h.left > 0 && now >= h.next - EPS) {
        h.next += h.every; h.left--;
        for (const q of this.players.values()) {
          if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
          const qn = this.closest(q, h.x, h.y), dx = qn.x - h.x, dy = qn.y - h.y, d = Math.hypot(dx, dy);
          if (d > h.r + PR) continue;
          if (h.walls && !this.losTo(h.x, h.y, q)) continue;
          this.damage(q, own, h.dmg, { kind: 'skill', w: h.w, dir: DOWN, kb: 0, stun: h.stun, x: q.x, y: q.y, nocrit: true, pierce: true, chase: h.tok });
        }
        this.aoeShades(own, h.x, h.y, h.r, h.dmg, false);
      }
      if (h.left > 0) hs[keep++] = h;
    }
    hs.length = keep;
  };

  // ------------------------------------------------------------------ 主動技能
  // 出招的那一刻共通的部分：進冷卻、失去重生無敵、放下手上的事，開一份施放中的狀態
  P.brandBegin = function (p, slot, k, now, free) {
    if (!free) { p.ccd[cdKey(k, slot)] = now + k.cooldown; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; }      // free（V0.10.1）：被動自動施放的那一次，不看冷卻、不進冷卻
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.focus) this.endFocus(p, 0);
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.dash = null; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
    const s = { kind: k.kind, k, slot, uid: uidOf(k, slot), w: k.kind === 'sever' ? SEVER_W : skillW(k, slot), ph: '', t0: now, at: now, ang: p.aim, tok: { chased: false }, n: 0 };
    p.seq = s;
    return s;
  };
  // 第 slot 格剛按下、冷卻好了（room.js 的 startCharSkill 交過來的）。回傳 true = 這次按鍵處理掉了
  P.startBrand = function (p, slot, k, now, ev) {
    if (p.seq) return true;
    if (k.kind === 'verdict') {
      let spot = this.aimSpot(p, k.range);
      if (k.walls) { const w = this.map.raycast(p.x, p.y, spot.x, spot.y); if (w) spot = { x: w.x, y: w.y }; }      // 牆擋得住的版本：落在牆前
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'cast'; s.at = now + k.cast;
      if (Math.hypot(spot.x - p.x, spot.y - p.y) > 1) { s.ang = Math.atan2(spot.y - p.y, spot.x - p.x); p.aim = s.ang; }
      this.hails.push({ x: spot.x, y: spot.y, r: k.radius, next: now + k.warn, left: k.nails, every: k.interval, dmg: k.damage, stun: k.stun, walls: !!k.walls, o: p.id, osid: p.sid, w: s.w, tok: s.tok });
      this.telegraph(p, TG.CIRCLE, spot.x, spot.y, k.radius, 0, 0, k.warn);
      ev(1, 0).push(r1(spot.x), r1(spot.y), Math.round(k.radius), r2(k.warn), k.nails, r2(k.interval));
      if (p.bo && this.boss) this.boss.volley(p, k, s, now);      // V0.10：Boss 的後兩個階段同時對準好幾個人
      return true;
    }
    if (k.kind === 'impale') {
      const q = this.brandTarget(p, k, now);
      if (!q) { ev(6, 0); return true; }                 // 準心附近沒有目標：不發動、不進冷卻
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'mark'; s.at = now + k.warn; s.target = q.id; s.tsid = q.sid; s.tx = q.x; s.ty = q.y;
      if (Math.hypot(q.x - p.x, q.y - p.y) > 1) { s.ang = Math.atan2(q.y - p.y, q.x - p.x); p.aim = s.ang; }
      this.telegraph(p, TG.CIRCLE, q.x, q.y, k.nailRadius, 0, 0, k.warn, k.track ? q.id : 0);
      ev(1, q.id).push(r1(q.x), r1(q.y), r2(k.warn));
      return true;
    }
    // ---- V0.10.1：第二套技能組 ----
    if (k.kind === 'revelation') {                       // 啟示：舉錘（範圍先顯示預警），時間到敲下去
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'strike'; s.at = now + k.cast;
      this.telegraph(p, TG.CIRCLE, p.x, p.y, k.radius, 0, 0, k.cast);
      ev(1, 0).push(r1(p.x), r1(p.y), Math.round(k.radius), r2(k.cast));
      return true;
    }
    if (k.kind === 'vow') {                              // 誓約：層數不夠就不發動、不進冷卻；按下去的那一刻就生效（立誓的動作打不斷）
      if (p.ob < k.cost) { ev(7, k.cost - p.ob); return true; }
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'swear'; s.at = now + k.cast;
      this.oathGain(p, -k.cost, 4);
      p.vow = { until: now + k.duration, k, uid: s.uid, slot };
      p.flinchUntil = 0;
      this.events.push(['vw', p.id, 1, r2(k.duration)]);
      ev(1, 0).push(r1(p.x), r1(p.y), r2(k.duration));
      return true;
    }
    if (k.kind === 'proclaim') {                         // 保存神域的宣告：插錘（範圍先顯示預警），時間到神域展開
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'plant'; s.at = now + k.cast;
      this.telegraph(p, TG.CIRCLE, p.x, p.y, k.radius, 0, 0, k.cast);
      ev(1, 0).push(r1(p.x), r1(p.y), Math.round(k.radius), r2(k.cast), 0);
      return true;
    }
    // crusade / sever
    const s = this.brandBegin(p, slot, k, now);
    ev(1, 0).push(r2(s.ang), r1(p.x), r1(p.y));
    if (k.oathGain > 0) this.oathGain(p, k.oathGain, 2);
    if (k.hasPin) {
      s.ph = 'pin'; s.at = now + k.pinWarn;
      this.telegraph(p, TG.FAN, p.x, p.y, k.pinRange, k.pinArc, s.ang, k.pinWarn);
    } else this.brandWindup(p, s, now);
    return true;
  };
  // 舉錘：這時候衝鋒的路徑就先顯示預警（長度 = 會衝多遠 + 一錘的距離；牆擋下來的地方就是終點）
  P.brandWindup = function (p, s, now) {
    const k = s.k, ux = Math.cos(s.ang), uy = Math.sin(s.ang), reach = k.strikeRange * this.brandMods(p).range;
    const w = this.map.raycast(p.x, p.y, p.x + ux * k.distance, p.y + uy * k.distance);
    const run = w ? Math.max(0, Math.hypot(w.x - p.x, w.y - p.y) - PR) : k.distance;
    s.ph = 'windup'; s.at = now + k.windup;
    this.telegraph(p, TG.LANE, p.x, p.y, run + reach, reach * Math.sin(Math.min(180, k.strikeArc) * D2R / 2), s.ang, k.windup + run / k.speed);
  };
  // 一錘：身前扇形內的敵人（和近戰揮擊同一套判定：牆擋得住、打得到別人的陰影）
  P.brandStrike = function (p, s, now) {
    const k = s.k;
    let n = 0;
    this.meleeArc(p, s.ang, k.strikeRange * this.brandMods(p).range, k.strikeArc, new Set(), 0, (q) => {
      n++;
      this.damage(q, p, k.strikeDamage, { kind: 'skill', w: s.w, dir: s.ang, kb: k.strikeKnockback, stun: k.strikeStun, x: q.x, y: q.y, nocrit: true, chase: s.tok, hammer: true, magic: false });
    }, k.strikeDamage);
    s.n++;
    this.events.push(['cs', p.id, 15, n, s.slot, s.uid, r1(p.x), r1(p.y), s.n]);
  };
  // 躍起：用滯空的狀態（打不到、抓不到），位置由 room.js 的 updateAir 沿直線推進，落地時呼叫 brandLand
  P.brandVault = function (p, s, x1, y1, dur, slam, now) {
    s.ph = 'vault'; s.slam = slam;
    if (Math.hypot(x1 - p.x, y1 - p.y) > 1) { s.ang = Math.atan2(y1 - p.y, x1 - p.x); p.aim = s.ang; }
    if (this.sides) this.sides.spill(p, 1);              // V0.22
    p.air = { x0: p.x, y0: p.y, x1, y1, t0: now, dur, vault: true };
    p.kvx = 0; p.kvy = 0; p.swing = null; p.blocking = false; p.moving = true; p.sprinting = false;
    this.telegraph(p, TG.CIRCLE, x1, y1, slam.radius, 0, 0, dur);
    this.events.push(['cs', p.id, 11, 0, s.slot, s.uid, r1(p.x), r1(p.y), r1(x1), r1(y1), r2(dur), Math.round(slam.radius)]);
  };
  // 落地：圓圈內的敵人都吃傷害（越靠近中心越痛），牆與掩體擋得住。自己釘住的人被這一錘砸到，釘子就碎了（照樣被擊飛）
  P.brandLand = function (p, a, now) {
    const s = p.seq, map = this.map;
    p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
    if (!s || !s.slam) return;
    const m = s.slam;
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const d = this.distTo(q, p.x, p.y);
      if (d > m.radius + PR || !this.losTo(p.x, p.y, q)) continue;
      let dmg = m.dmg;
      if (d > m.full) dmg = m.dmg + (m.dmgMin - m.dmg) * Math.min(1, (d - m.full) / Math.max(1, m.radius - m.full));
      n++;
      if (q.nl && q.nl.o === p.id) q.nl = null;
      this.damage(q, p, dmg, {
        kind: 'skill', w: s.w, dir: d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim, kb: m.kb * (1 - 0.5 * Math.min(1, d / m.radius)), stun: m.stun,
        x: q.x, y: q.y, nocrit: true, fin: true, chase: s.tok, hammer: true, magic: false
      });
      if (!p.alive || p.seq !== s) return;
    }
    this.aoeShades(p, p.x, p.y, m.radius, m.dmg, true, true);
    this.events.push(['cs', p.id, 12, n, s.slot, s.uid, r1(p.x), r1(p.y), Math.round(m.radius)]);
    s.ph = 'recover'; s.at = now + m.recover;
  };
  // reason：0 正常結束、1 死亡、2 被打斷（暈眩、被抓住、離線）、3 技能不見了（測試指令換角色）
  P.brandEnd = function (p, reason) {
    const s = p.seq;
    if (!s) return;
    const now = this.time;
    p.seq = null; p.moving = false;
    if (p.air && p.air.vault) { p.air = null; p.hFrom = this.tick; }
    p.lockUntil = Math.max(p.lockUntil, now + (reason ? CFG.ACT_LOCK : (s.kind === 'verdict' || s.kind === 'vow' ? s.k.recover : 0)));
    this.events.push(['cs', p.id, 2, reason || 0, s.slot, s.uid]);
  };
  // 每個 tick（room.js 的 updatePlayer：滯空的那一段不會到這裡）：照現在是哪一段往下走
  P.updateBrand = function (p, now, stunned) {
    const s = p.seq, k = s.k, map = this.map;
    if (stunned) { this.brandEnd(p, 2); return; }
    p.kvx = 0; p.kvy = 0;                                // 施放中不會被擊退
    p.aim = s.ang;
    if (s.ph === 'charge') {
      // 衝鋒：沿著發動當下的方向一小段一小段推進，撞牆就停；每隔 strikeEvery 秒一錘（第一錘在起跑的那一刻）。
      // 不會穿過敵人：前面有人擋著（被釘住的、被牆卡住的）就頂著他打，沒被釘住的人會被每一錘往前推、跟著追上去。
      // 衝鋒的時間固定（distance ÷ speed），所以被擋住也是揮滿那幾錘
      const ux = Math.cos(s.ang), uy = Math.sin(s.ang);
      let move = Math.min(k.speed * DT, s.left), blocked = false;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const dx = q.x - p.x, dy = q.y - p.y, along = dx * ux + dy * uy;
        if (along > 0 && along < move + BODY_GAP && Math.abs(dx * uy - dy * ux) < PR * 2 + 2) move = Math.max(0, Math.min(move, along - BODY_GAP));
      }
      while (move > 0.001) {
        const st = Math.min(DASH_STEP, move), o = map.moveCircle(p.x, p.y, ux * st, uy * st, PR), adv = (o.x - p.x) * ux + (o.y - p.y) * uy;
        p.x = o.x; p.y = o.y; move -= st; s.left -= st;
        if (adv < st * 0.5) { blocked = true; break; }
      }
      if (now >= s.next - EPS) { s.next += k.strikeEvery; this.brandStrike(p, s, now); if (!p.alive || p.seq !== s) return; }
      if (blocked || s.left <= 0.001 || now >= s.until - EPS) {
        p.moving = false;
        this.events.push(['cs', p.id, 16, s.n, s.slot, s.uid, r1(p.x), r1(p.y)]);
        if (k.hasLeap) { s.ph = 'wait'; s.at = now + k.leapWait; } else { s.ph = 'recover'; s.at = now + k.recover; }
      }
      return;
    }
    if (now < s.at - EPS) return;
    if (s.ph === 'cast' || s.ph === 'recover' || s.ph === 'swear') { this.brandEnd(p, 0); return; }
    if (s.ph === 'strike') {                             // V0.10.1 啟示：敲下去，衝擊波從這裡一圈往外擴
      this.shocks.push({ x: p.x, y: p.y, d: 0, max: k.radius, sp: k.speed, k, w: s.w, o: p.id, osid: p.sid, hit: new Set(), tok: s.tok });
      this.events.push(['cs', p.id, 19, 0, s.slot, s.uid, r1(p.x), r1(p.y), Math.round(k.radius), Math.round(k.speed)]);
      s.ph = 'recover'; s.at = now + k.recover;
      return;
    }
    if (s.ph === 'plant') {                              // V0.10.1 保存神域的宣告：巨錘插進地面，神域展開
      this.openField(p, k, s.slot, now, false);
      s.ph = 'recover'; s.at = now + k.recover;
      return;
    }
    if (s.ph === 'mark') {
      // 釘子刺出來：track = 釘在目標現在的位置（目標不見了、打不到、跑太遠就落空）；不是 track = 釘在發動當下的位置，站在上面的人才會中
      let hit = null;
      if (k.track) {
        const q = this.byId.get(s.target);
        if (q && q.sid === s.tsid && this.nailable(p, q, now) && this.distTo(q, p.x, p.y) <= k.range * NAIL_TRACK + PR) { hit = q; s.tx = q.x; s.ty = q.y; }
      } else {
        let bd = k.nailRadius + PR;
        for (const q of this.players.values()) {
          if (!this.nailable(p, q, now)) continue;
          const d = this.distTo(q, s.tx, s.ty);
          if (d < bd) { bd = d; hit = q; }
        }
      }
      this.events.push(['cs', p.id, 10, hit ? hit.id : 0, s.slot, s.uid, r1(s.tx), r1(s.ty)]);
      if (hit) {
        this.damage(hit, p, k.nailDamage, { kind: 'skill', w: s.w, dir: -DOWN, kb: 0, stun: 0, x: hit.x, y: hit.y, nocrit: true, pierce: true, chase: s.tok, magic: true });
        if (!p.alive || p.seq !== s) return;
        if (hit.alive) this.nailDown(hit, p, k.pin, now);
      }
      // 接著躍起，朝他（落空的話朝釘子的位置）砸下去：落在離目標 landDist 的地方
      const dx = s.tx - p.x, dy = s.ty - p.y, d = Math.hypot(dx, dy), ang = d > 0.5 ? Math.atan2(dy, dx) : s.ang;
      const spot = this.landSpot(p, ang, Math.max(0, d - k.landDist));
      this.brandVault(p, s, spot.x, spot.y, k.leapTime, { radius: k.slamRadius, full: k.slamFull, dmg: k.slamDamage, dmgMin: k.slamDamageMin, kb: k.slamKnockback, stun: k.slamStun, recover: k.recover }, now);
      return;
    }
    if (s.ph === 'pin') {
      // 一排釘子落下：前方扇形內的敵人各受一次傷害並被釘住（牆擋得住）
      const half = k.pinArc * D2R / 2, list = [];
      let n = 0;
      for (const q of this.players.values()) {
        if (!this.nailable(p, q, now)) continue;
        const qn = this.nearArc(q, p.x, p.y, s.ang, half, k.pinRange + PR), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
        if (d > k.pinRange + PR) continue;
        if (d > PR && Math.abs(T.angDiff(Math.atan2(dy, dx), s.ang)) > half) continue;
        if (!this.losTo(p.x, p.y, q)) continue;
        this.damage(q, p, k.pinDamage, { kind: 'skill', w: s.w, dir: DOWN, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, chase: s.tok, magic: true });
        if (!p.alive || p.seq !== s) return;
        if (q.alive && this.nailDown(q, p, k.pinTime, now)) n++;
        list.push(q.id, Math.round(q.x), Math.round(q.y));
      }
      this.events.push(['cs', p.id, 13, n, s.slot, s.uid, r2(s.ang), Math.round(k.pinRange), Math.round(k.pinArc), list]);
      this.brandWindup(p, s, now);
      return;
    }
    if (s.ph === 'windup') {
      s.ph = 'charge'; s.left = k.distance; s.until = now + k.distance / k.speed; s.next = now; s.n = 0; p.moving = true;
      this.events.push(['cs', p.id, 14, 0, s.slot, s.uid, r2(s.ang), r1(p.x), r1(p.y)]);
      return;
    }
    if (s.ph === 'wait') {
      const spot = this.landSpot(p, s.ang, k.leapDist);
      this.brandVault(p, s, spot.x, spot.y, k.leapTime, { radius: k.slamRadius, full: k.slamFull, dmg: k.slamDamage, dmgMin: k.slamDamageMin, kb: k.slamKnockback, stun: k.slamStun, recover: k.recover }, now);
    }
  };

  // ------------------------------------------------------------------ V0.10.1：啟示的衝擊波
  // 每個 tick：圈往外擴，這一段掃到的敵人各吃一次——傷害、大幅減速、釘的標記（牆擋得住的版本要看得到圓心）
  P.updateShocks = function (now) {
    const ss = this.shocks;
    if (!ss.length) return;
    let keep = 0;
    for (let i = 0; i < ss.length; i++) {
      const h = ss[i], k = h.k, o = this.byId.get(h.o), own = o && o.sid === h.osid && !o.gone ? o : null;
      if (!own) continue;                                // 主人離開了：衝擊波消失
      h.d = Math.min(h.max, h.d + h.sp * DT);
      for (const q of this.players.values()) {
        if (q === own || !q.alive || q.air || h.hit.has(q.id) || this.ally(own, q)) continue;
        const qn = this.closest(q, h.x, h.y), dx = qn.x - h.x, dy = qn.y - h.y, d = Math.hypot(dx, dy);
        if (d > h.d + PR) continue;
        if (k.walls && !this.losTo(h.x, h.y, q)) continue;      // 之後繞出來也不補打：圈已經過去了
        h.hit.add(q.id);
        this.lastDealt = 0;
        const res = this.damage(q, own, k.damage, { kind: 'skill', w: h.w, dir: d > 0.5 ? Math.atan2(dy, dx) : 0, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, chase: h.tok });
        if (res === 3 || !q.alive) continue;               // 無敵、隊友、這一下打死了
        if (k.slow > 0 && k.slowTime > 0) { q.bsl = { until: now + k.slowTime, mult: 1 - k.slow }; this.events.push(['sl', q.id, r2(k.slowTime), Math.round(k.slow * 100), own.id]); }
        if (k.mark) this.nailMark(q, own, now);
      }
      if (h.d >= h.max - 0.001) this.aoeShades(own, h.x, h.y, h.max, k.damage, !!k.walls); else ss[keep++] = h;
    }
    ss.length = keep;
  };

  // ------------------------------------------------------------------ V0.10.1：神域（proclaim 留在場上的東西）
  // 展開一片神域。同一個人同時只有一片：舊的那一片先引爆。auto = 被動觸發的
  P.openField = function (p, k, slot, now, auto) {
    for (const f0 of this.fields.slice()) if (f0.o === p.id) this.endField(f0, now, 2);
    if (!p.alive) return null;
    const f = { o: p.id, osid: p.sid, x: p.x, y: p.y, r: k.radius, t0: now, until: now + k.duration, next: now + k.nailEvery, k, w: skillW(k, slot), slot, uid: uidOf(k, slot), auto: !!auto, tok: { chased: false }, pend: [], warned: false };
    this.fields.push(f);
    this.events.push(['df', p.id, 1, r1(f.x), r1(f.y), Math.round(f.r), r2(k.duration), auto ? 1 : 0]);
    if (k.stacks > 0) { p.gdx = k.stacks; this.domainSync(p, 4, false); }      // 自己就站在正中間：視為幾層
    return f;
  };
  // how：2 = 時間到（或被新的一片取代），地上的金釘和敵人身上的標記一起引爆；0 = 主人死了、離開了，直接消失
  P.endField = function (f, now, how) {
    const i = this.fields.indexOf(f);
    if (i < 0) return;
    this.fields.splice(i, 1);
    const o = this.byId.get(f.o), own = o && o.sid === f.osid && !o.gone ? o : null, k = f.k;
    let n = 0;
    if (how === 2 && own && own.alive) {
      for (const q of Array.from(this.players.values())) {
        if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
        const qn = this.closest(q, f.x, f.y), dx = qn.x - f.x, dy = qn.y - f.y, d = Math.hypot(dx, dy), inside = d <= f.r + PR, marked = this.markedBy(own, q, now);
        if (!inside && !marked) continue;
        if (marked) { q.nmk = null; this.events.push(['nmx', q.id, own.id]); }
        n++;
        this.damage(q, own, (inside ? k.burstDamage : 0) + (marked ? k.markDamage : 0), {
          kind: 'skill', w: f.w, dir: d > 0.5 ? Math.atan2(dy, dx) : own.aim, kb: inside ? FIELD_KB : 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, fin: true, chase: f.tok
        });
        if (!own.alive) break;
      }
      if (own.alive) this.aoeShades(own, f.x, f.y, f.r, k.burstDamage, false);
    }
    this.events.push(['df', f.o, how === 2 ? 2 : 0, r1(f.x), r1(f.y), Math.round(f.r), n]);
    if (own) {
      if (f.auto) own.lsUntil = 0;                        // 被動觸發的那一片結束：生命不再鎖住
      if (own.gdx) { own.gdx = 0; this.domainSync(own, 5, false); }
    }
  };
  // 每個 tick：主人在不在裡面、裡面的敵人減速、落下的金釘、時間到引爆
  P.updateFields = function (now) {
    if (!this.fields.length) return;
    for (const f of this.fields.slice()) {
      const k = f.k, o = this.byId.get(f.o), own = o && o.sid === f.osid && !o.gone && o.alive ? o : null;
      if (!own) { this.endField(f, now, 0); continue; }
      const gx = k.stacks > 0 && Math.hypot(own.x - f.x, own.y - f.y) <= f.r ? k.stacks : 0;
      if ((own.gdx || 0) !== gx) { own.gdx = gx; this.domainSync(own, gx ? 4 : 5, false); }
      // 時間到的金釘落下：打那一點附近的敵人（從天上落下來：盾擋不住）
      let due = null, keep = 0;
      for (let i = 0; i < f.pend.length; i++) { if (now >= f.pend[i].at - EPS) (due || (due = [])).push(f.pend[i]); else f.pend[keep++] = f.pend[i]; }
      f.pend.length = keep;
      const inside = [];
      for (const q of this.players.values()) {
        if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
        if (this.distTo(q, f.x, f.y) > f.r + PR) continue;
        inside.push(q);
        if (k.slow > 0) q.fsl = { until: now + FIELD_SLOW_HOLD, mult: 1 - k.slow };
      }
      if (due) for (const nl of due) {
        for (const q of inside) {
          if (!q.alive || q.air || this.distTo(q, nl.x, nl.y) > k.nailRadius + PR) continue;
          this.damage(q, own, k.nailDamage, { kind: 'skill', w: f.w, dir: DOWN, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, chase: f.tok });
          if (!own.alive) break;
        }
        if (!own.alive) break;
        this.aoeShades(own, nl.x, nl.y, k.nailRadius, k.nailDamage, false);
      }
      if (!own.alive) continue;                          // （不該發生：釘子的傷害不會反彈）下一個 tick 會收掉
      // 新的一波：對準裡面每個敵人這一刻的位置（最多 nailMax 個），另外隨機落幾根；最後一波要來得及在結束前落下
      if (now >= f.next - EPS && now + k.nailWarn < f.until - EPS) {
        f.next += k.nailEvery;
        const list = [], at = now + k.nailWarn;
        for (let i = 0; i < inside.length && i < k.nailMax; i++) { const q = inside[i]; f.pend.push({ x: q.x, y: q.y, at }); list.push(Math.round(q.x), Math.round(q.y)); }
        for (let i = 0; i < k.nailExtra; i++) {
          const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (f.r - k.nailRadius), x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d;
          f.pend.push({ x, y, at }); list.push(Math.round(x), Math.round(y));
        }
        if (list.length) this.events.push(['dn', f.o, 0, r1(f.x), r1(f.y), Math.round(f.r), r2(k.nailWarn), Math.round(k.nailRadius), list]);
        if (this.boss && own.bo) for (let i = 0; i + 1 < list.length; i += 2) this.boss.onWarn(TG.CIRCLE, list[i], list[i + 1], k.nailRadius, 0, 0, k.nailWarn, 0);      // Boss 的神域：電腦隊友會躲每一根金釘
      }
      // 快結束了：整片神域亮出引爆的預警（Boss 版電腦隊友看到會往外走）
      if (!f.warned && k.burstWarn > 0 && now >= f.until - k.burstWarn - EPS) { f.warned = true; this.telegraph(own, TG.CIRCLE, f.x, f.y, f.r, 0, 0, Math.max(0.05, f.until - now)); }
      if (now >= f.until - EPS) this.endField(f, now, 2);
    }
  };

  // ------------------------------------------------------------------ V0.10.1 被動「保存神域的宣告」（laststand）
  // 這個人現在能不能觸發（層數看真正有的 p.gdb，站在自己的神域裡「視為」的不算）
  P.lastStandReady = function (v) { const L = v.chr.laststand; return !!L && v.alive && (v.lsN || 0) < L.uses && (v.gdb || 0) >= L.at; };
  // room.js 的 damage() 扣完生命之後呼叫：生命鎖住的期間最少剩 1；歸零而且能觸發就觸發。回傳這一下有沒有被擋下來
  P.lastStandGuard = function (v, now) {
    if (v.hp > 0) return false;
    if (now < v.lsUntil) { v.hp = 1; return true; }
    if (!this.lastStandReady(v)) return false;
    v.hp = 1;
    this.lastStand(v, now);
    return true;
  };
  // 處決（monarch.js 的 slay）呼叫：生命鎖住的期間處決不了；能觸發就算一次致命傷害、觸發。回傳 true = 這一次處決被擋下來了
  P.lastStandTry = function (v, now) {
    if (now < v.lsUntil) return true;
    if (!this.lastStandReady(v)) return false;
    v.hp = 1;
    this.lastStand(v, now);
    return true;
  };
  // 觸發：用掉一次、層數降下來、馬上展開神域（不等插錘的動作）、神域結束以前生命鎖住。手上的事放下，照樣做插錘的動作（被抓著的時候不做）
  P.lastStand = function (v, now) {
    const L = v.chr.laststand, k = v.chr.allSkills[L.uid];
    v.lsN = (v.lsN || 0) + 1;
    v.gdb = Math.min(v.gdb, L.drop);
    v.lsUntil = now + k.duration + 0.1;
    this.events.push(['ls', v.id, r2(k.duration), v.gdb]);
    if (v.seq) this.brandEnd(v, 4);
    this.openField(v, k, k.slot, now, true);              // 站在正中間：p.gdx 讓層數維持在「視為」的那幾層，神域結束才真的降下來
    this.domainSync(v, 6, false);                        // 神域沒有「視為幾層」的話，這裡就降下來
    if (!v.grabbedBy && !v.pin && !v.air && !v.fs && !v.pn && !v.chan) {
      if (v.sk === 1 || v.chold || v.hw || v.focus) this.interrupt(v, now);
      const s = this.brandBegin(v, k.slot, k, now, true);
      s.ph = 'recover'; s.at = now + k.cast;
      this.events.push(['cs', v.id, 1, 0, k.slot, k.uid, r1(v.x), r1(v.y), Math.round(k.radius), r2(k.cast), 1]);
    }
  };

  // ------------------------------------------------------------------ 清理
  // 這個人身上跟這個檔案有關的狀態（離線、結算、測試指令）：施放到一半的技能中斷、身上的釘子鬆開
  P.brandRelease = function (p) {
    if (p.seq) this.brandEnd(p, 2);
    p.nl = null; p.nmk = null; p.bsl = null; p.fsl = null; p.vow = null; p.lsUntil = 0;      // V0.10.1（自己展開的神域在下一個 tick 消失）
  };
  // 場上這個人放的東西全部收掉（測試指令 reset）；不給人 = 全部收掉（換回合）
  P.brandClear = function (p) {
    if (!p) { this.hails.length = 0; this.rifts.length = 0; this.nailQ.length = 0; this.shocks.length = 0; this.fields.length = 0; return; }
    this.shocks = this.shocks.filter(h => h.o !== p.id);
    for (const f of this.fields.slice()) if (f.o === p.id) this.endField(f, this.time, 0);
    this.hails = this.hails.filter(h => h.o !== p.id);
    this.rifts = this.rifts.filter(r => r.o !== p.id);
    this.nailQ = this.nailQ.filter(n => n.o !== p.id && n.t !== p.id);
  };

  // ------------------------------------------------------------------ 測試指令（room.js 的 debug 交過來的；回傳 true = 處理掉了）
  //   domain：{ n } 直接設定「保存神域」幾層（生命上限、強化版的技能跟著重算；full = 補滿血）
  //   oath：{ n } 直接設定「漆黑之神的加護」幾層
  //   nail：{ t, by } 自己被釘住 t 秒（0 = 鬆開；by = 誰釘的）
  P.debugBrand = function (p, d) {
    const now = this.time;
    if (d.cmd === 'domain') {
      if (Number.isInteger(d.n) && p.chr.domain) { this.brandGain(p, d.n - (p.gdb || 0), 3); if (d.full) p.hp = p.maxHp; }
      return true;
    }
    if (d.cmd === 'oath') {
      if (Number.isInteger(d.n) && p.chr.oath) this.oathGain(p, d.n - p.ob, 3);
      return true;
    }
    if (d.cmd === 'nail') {
      if (Number.isFinite(d.t) && d.t > 0) this.nailDown(p, this.byId.get(d.by) || null, d.t, now); else p.nl = null;
      return true;
    }
    // ---- V0.10.1 ----
    //   relic：{ n } 直接設定「保存」幾層；{ t } 下一次幾秒後給
    //   nmark：{ t, by } 自己被刻上釘的標記 t 秒（0 = 清掉；by = 誰刻的）
    //   laststand：{ n } 被動「保存神域的宣告」這條命用掉幾次（0 = 補滿）
    //   bslow：{ t, m } 自己被減速 t 秒、移動速度剩 m 倍（0 = 清掉）
    if (d.cmd === 'relic') {
      if (Number.isInteger(d.n) && p.chr.relic) this.relicGain(p, d.n - p.pv, 3);
      if (Number.isFinite(d.t)) p.pvAt = now + Math.max(0, d.t);
      return true;
    }
    if (d.cmd === 'nmark') {
      const by = this.byId.get(d.by);
      if (Number.isFinite(d.t) && d.t > 0 && by) { p.nmk = { until: now + d.t, o: by.id, osid: by.sid }; this.events.push(['nm', p.id, r2(d.t), by.id, 1]); } else p.nmk = null;
      return true;
    }
    if (d.cmd === 'laststand') {
      if (Number.isInteger(d.n)) p.lsN = Math.max(0, d.n);
      return true;
    }
    if (d.cmd === 'bslow') {
      p.bsl = Number.isFinite(d.t) && d.t > 0 ? { until: now + d.t, mult: Number.isFinite(d.m) ? Math.max(0.05, Math.min(1, d.m)) : 0.1 } : null;
      return true;
    }
    return false;
  };
  // 測試指令回傳的狀態裡，這個檔案的部分
  P.debugBrandState = function (p) {
    const now = this.time, s = p.seq;
    return {
      gd: p.gd, ob: p.ob, chase: CHARS.pursuits(p.chr.oath, p.ob), nl: p.nl ? p.nl.until - now : 0,
      seq: s ? { kind: s.kind, ph: s.ph, left: s.at - now, n: s.n, uid: s.uid } : null, vault: !!(p.air && p.air.vault),
      hails: this.hails.map(h => ({ o: h.o, x: h.x, y: h.y, r: h.r, left: h.left })), rifts: this.rifts.map(r => ({ o: r.o, x: r.x, y: r.y, d: r.d, len: r.len })),
      nails: this.nailQ.map(n => ({ o: n.o, t: n.t, left: n.at - now, dmg: n.dmg })),
      // V0.10.1
      gdb: p.gdb || 0, gdx: p.gdx || 0, pv: p.pv || 0, pvIn: p.chr.relic ? p.pvAt - now : 0, tier: CHARS.relicTier(p.chr.relic, p.pv),
      vow: p.vow ? p.vow.until - now : 0, lsN: p.lsN || 0, lsLock: Math.max(0, (p.lsUntil || 0) - now), nmk: p.nmk ? { left: p.nmk.until - now, o: p.nmk.o } : null,
      bsl: p.bsl ? { left: p.bsl.until - now, mult: p.bsl.mult } : null, fsl: p.fsl && now < p.fsl.until ? p.fsl.mult : 0,
      fields: this.fields.map(f => ({ o: f.o, x: f.x, y: f.y, r: f.r, left: f.until - now, auto: f.auto, pend: f.pend.length })), shocks: this.shocks.map(h => ({ o: h.o, d: h.d, max: h.max }))
    };
  };
}

module.exports = { install, BRAND_KINDS, TG };
