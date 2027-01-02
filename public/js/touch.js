/*
 * PIXEL ARENA - 手機觸控操作（V0.2.1；V0.7 起技能跟著角色）
 *
 *   左半邊螢幕：浮動搖桿移動（手指按在哪裡，搖桿就出現在哪裡；推到底而且沒在攻擊 = 衝刺）
 *   右下大圓：攻擊搖桿。按住 = 攻擊／射擊；拖曳 = 手動瞄準；不拖曳 = 自動瞄準畫面上最近、看得到的敵人
 *   圍在攻擊搖桿旁邊：三個技能欄（角色的 Q / E / C，沒有技能的格子不顯示；按住蓄力、放開發動，跟鍵盤一樣；
 *                     按住時往外拖 = 手動瞄準，全員——處刑！拖得越遠落點越遠；蓄力中把手指拖到上方的「取消」再放開 = 取消）、
 *                     投擲（拖曳瞄準，拖短一點 = 輕拋）、換武器、裝填、舉盾／穩定瞄準（切換）、
 *                     角色的飛行（V0.5.4；角色會飛才出現）。V0.4 ~ V0.6 另外有一顆角色技能鈕（V），V0.7 併進三個技能欄
 *                     V0.8：附屬技能鈕（鍵盤的 V，巫妖的空間巫術；拖曳 = 決定瞬移的方向和距離，點一下 = 往移動方向瞬移到最遠）、
 *                     換技能組鈕（鍵盤的 X）。巫妖的六個技能是「放開才施放」：按住往外拖決定方向與落點，直接點 = 自動對準最近的敵人
 *                     V0.16：魔彈射手（手上的武器有 circle）——點一下攻擊搖桿進入瞄準，準心固定在畫面中央、左邊的搖桿改成移動視角（本體站著不動）；
 *                     按住攻擊搖桿 = 在準心的位置畫法陣，拖曳決定方向，放開射出（拖到「取消」放開 = 不射）；舉盾／瞄準那一顆變成「離開」。
 *                     三個技能放開才施放：瞄準中從準心往外拖、平常從自己往外拖，直接點 = 對準畫面上最近的敵人（牆後面的也算）
 *                     V0.42：「標記」鈕——點一下再點目標 = 標記，按住往外滑 = 輪盤（說什麼、怎麼選在 orders.js）
 *   走到補給箱旁邊會出現「補給」按鈕（V0.7 起地上沒有武器可以撿）；左上角是設定，點上方比分看完整排行，點武器欄直接換武器
 *
 * 觸控和鍵盤滑鼠一樣，只把「這一步按了什麼」與瞄準角度交給 PA.Input → PA.Net，命中、傷害、技能全部仍由伺服器判定。
 * 「自動瞄準」只是幫手指決定瞄準角度：對象只從伺服器已經送到這台裝置、畫面上看得到的玩家裡挑（被煙霧或閃光藏住的人本來就不會送來）。
 *
 * 什麼時候顯示：設定「操作方式」= 自動判斷時，偵測到觸控螢幕（或第一次用手指點畫面）就切到觸控；
 * 之後只要真的移動滑鼠就切回鍵盤滑鼠，電腦上的操作完全照舊。也可以在設定裡固定成其中一種。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, IN = CFG.IN, W = PA.WEAPONS, Settings = PA.Settings;
  var OCT = [IN.RIGHT, IN.RIGHT | IN.DOWN, IN.DOWN, IN.DOWN | IN.LEFT, IN.LEFT, IN.LEFT | IN.UP, IN.UP, IN.UP | IN.RIGHT];
  var SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
  var MOVE_DEAD = 0.22;       // 移動搖桿：推不到這個比例不算移動
  var SPRINT_AT = 0.9;        // 推到這個比例以上（而且沒在攻擊）= 衝刺
  var AIM_DEAD = 0.3;         // 攻擊搖桿：拖超過半徑的這個比例才算手動瞄準
  var THROW_DEAD = 0.3;       // 投擲鈕：拖超過這個比例才算手動瞄準
  var THROW_HOLD = 0.25;      // 放開投擲鈕後，投擲方向與輕拋狀態保留幾秒（伺服器的按鍵緩衝是 0.2 秒）
  var TOUCH_MEMORY = 1000;    // 手指碰過螢幕後多少毫秒內，忽略瀏覽器模擬出來的滑鼠事件

  var el = {}, built = false;
  var active = false, ingame = false, enabled = false, autoTouch = false;
  var lastTouchT = -1e9, mouseTravel = 0, lastMX = -1, lastMY = -1;
  var S = { R: 50, B: 45, MR: 54, pad: 12, l: 0, r: 0, t: 0, b: 0, restX: 70, restY: 290, fcx: 0, fcy: 0 };
  var mv = { id: -1, cx: 0, cy: 0, mag: 0, ang: 0 };                          // 移動搖桿
  var fs = { id: -1, sx: 0, sy: 0, dx: 0, dy: 0, drag: false, ang: 0, tail: false };       // 攻擊搖桿（tail：這一按是在瞄巨尾，V0.19）
  var th = { id: -1, sx: 0, sy: 0, dx: 0, dy: 0, drag: false, lob: false };   // 投擲
  var sk = [-1, -1, -1];                                                      // 三個技能欄目前按著的手指
  var fy = -1;                                                                // 飛行鈕目前按著的手指
  var fd = { sx: 0, sy: 0, dx: 0, dy: 0, drag: false };                         // 飛行鈕的拖曳（V0.65 非線性移動：拖曳決定落點，放開才瞬移）
  var ax = { id: -1, sx: 0, sy: 0, dx: 0, dy: 0, drag: false };               // 附屬技能鈕（V0.8）
  var defer = [false, false, false];                                          // 這一格的技能是「放開才施放」（巫妖的技能）：按住時先不送按鍵
  var LICHK = { condole: 1, lament: 1, orbit: 1, furioso: 1, guide: 1, utter: 1, firewave: 1, whisper: 1, gravearms: 1, vortex: 1, dread: 1, tether: 1, rite: 1, blight: 1, doom: 1, assault: 1, cocoon: 1, verdict: 1, impale: 1, crusade: 1, sever: 1, kiss: 1, abyss: 1, pride: 1, wrath: 1, envy: 1, mimic: 1, seeker: 1, downpour: 1, seventh: 1, kekkai: 1, homura: 1 };   // V0.27：尊神之名（落點）、森羅炎象（方向）。V0.9.2：暗黑強襲也是（拖曳決定準心指著誰；沒拖就自動挑搆得到的敵人）；V0.9.4：繭中謁見也是（拖曳決定血絲往哪裡甩）      // V0.9.5：品牌經理的四招也是（拖曳決定落點、目標、衝鋒的方向）
  LICHK.smokeshot = LICHK.designate = 1;      // V0.64（獵犬）：煙霧彈（拖曳決定方向和遠近）、標定（準心要指著敵人）也是放開才施放
  LICHK.decon = LICHK.escalate = 1;      // V0.66（月面騎士）：強光（方向）、躍進（拖曳決定落點）也是放開才施放；沒拖就自動朝最近的敵人（躍進的落點 = 他的位置）
  /*
   * V0.66「貫穿」（transfix）：按住那一顆就開始舉槍瞄準（沒有時間限制），拖曳決定方向，放開擲出；手指拖到「✕ 取消」上放開 = 不擲（送一步右鍵，跟鍵盤一樣）。
   * 瞄準中舉盾鈕暫時不算數（不然一直按著的舉盾會讓「取消」那一步沒有按下的瞬間），改成點一下 = 取消。
   */
  LICHK.lean = LICHK.dragonroar = 1;      // V0.68.1：鐵山靠、神龍抬首——拖曳決定方向、放開才施放
  LICHK.bastion = 1;      // V0.67（禁軍）：牢不可破——拖曳指到隊友身上、放開才衝過去；沒拖就原地開
  // V0.67「長驅直入」（onrush）和貫穿一樣：按住蓄力、拖曳決定方向、放開就衝、拖到「取消」不衝
  var lanceQuiet = 0, caneL = 450;      // caneL：百步穿楊沒拖曳時自動瞄準的距離（放開那一刻要用）
  function lanceAt(i) { var d = curSkills[i]; return !!d && !!d.k && (d.k.kind === 'transfix' || d.k.kind === 'onrush' || d.k.kind === 'javelin'); }
  function lancing() { var A = PA.ACT || {}; return nowS() < lanceQuiet || (sk[0] >= 0 && lanceAt(0)) || (sk[1] >= 0 && lanceAt(1)) || (sk[2] >= 0 && lanceAt(2)) || !!(view.me && view.me.alive && (view.me.act === A.LANCE || view.me.act === A.RWIND || view.me.act === A.RHOLD || view.me.act === A.CAIM)); }
  LICHK.rectify = LICHK.purge = 1;      // V0.71（傷害控制）：糾正、處決——拖曳指到敵人、放開才施放；沒拖就對準搆得到的最近的敵人
  LICHK.rend = 1;      // V0.68（如意）：肝腸寸斷會讓自己倒下，放開才施放，手指滑開再放就不會誤觸
  LICHK.thrust = LICHK.pop = 1;      // V0.62（快樂玫瑰）：鑽心之愉（方向）、小腦袋瓜要爆炸嘍（準心要指著滿層的人）也是放開才施放；沒拖就自動挑搆得到的敵人
  var PRIESTK = { judgment: 1, torment: 1, erase: 1 }; LICHK.judgment = LICHK.torment = LICHK.erase = 1;      // V0.36（神父）：審判（落點）、受刑吧／Shift+Delete（準心要指在敵人附近）也是放開才施放；沒拖就自動挑搆得到的敵人
  // V0.9.1：食腐者之王的三個技能也是放開才施放（拖曳決定落點）
  // V0.12（魅魔這一類）：飛吻（方向）、深淵（落點）、烙印／奪取（準心要指在敵人附近）、躍起砸地（準心的距離 = 跳多遠）也是放開才施放；
  //   香霧（haze）是按一下就開始蓄力，蓄力中的「取消」沿用 V0.9.4 那一顆（altUsable 的 winding）。
  //   LUREK：這幾種的施放距離會被被動 noble 放大（CHARACTERS.skillRangeMult），拖曳的落點和自動瞄準的距離要跟著算
  var LUREK = { kiss: 1, abyss: 1, pride: 1, wrath: 1, envy: 1 };
  // ---- V0.16（魔彈射手）：這三招不看視線（牆後面的也能指）；瞄準中「準心」不在自己身上，在畫面正中央
  var HEXK = { seeker: 1, downpour: 1, seventh: 1 }, HEX_REACH = 215;
  // V0.19（巨尾）：按住攻擊鈕拖曳決定方向和距離，放開才砸；拖到「取消」放開 = 不砸。沒拖曳就砸向最近的敵人（牆後面的也算）
  function tailOf() { var w = W[PA.Net && PA.Net.weapon !== undefined ? PA.Net.weapon : curW]; return w && w.tail ? w.tail : null; }
  function tailAim() {
    var K = tailOf(), len, f, tg, me = view.me;
    if (fs.drag) { len = Math.sqrt(fs.dx * fs.dx + fs.dy * fs.dy); f = clamp((len - S.R * AIM_DEAD) / (S.R * 1.9), 0, 1); return { a: fs.ang, L: K.min + (K.max - K.min) * f }; }
    tg = me && Settings.data.autoAim ? pickThrough(me.x, me.y) : null;
    if (tg && Math.hypot(tg.x - me.x, tg.y - me.y) <= K.max + K.radius * 0.5) return { a: Math.atan2(tg.y - me.y, tg.x - me.x), L: clamp(Math.hypot(tg.x - me.x, tg.y - me.y), K.min, K.max) };
    return { a: aimA, L: 130 };
  }
  function hexing() { return !!PA.DevilShot && !!PA.DevilShot.aiming; }
  function hexKey() { for (var i = 0; i < 3; i++) { var d = curSkills[i]; if ((sk[i] >= 0 || latch.k[i]) && d && d.k && HEXK[d.k.kind]) return i; } return -1; }
  // 瞄準中的準心（世界座標）：平常是畫面中央；正在畫法陣就是法陣加上拖曳的方向；按著技能鈕往外拖就從中央往外
  function hexPoint(cam) {
    var VW = PA.View.w, VH = PA.View.h, o = { x: cam.x + VW / 2, y: cam.y + VH / 2 }, at = PA.DevilShot.at, i = draggedSkill(), k, tg;
    if (i >= 0) { k = skillAim(i); return { x: o.x + Math.cos(k.a) * k.L, y: o.y + Math.sin(k.a) * k.L }; }
    if (hexKey() >= 0) { tg = Settings.data.autoAim ? pickThrough(o.x, o.y) : null; if (tg) return { x: tg.x, y: tg.y }; return o; }
    if (at && fs.id >= 0) return fs.drag ? { x: at.x + Math.cos(fs.ang) * 60, y: at.y + Math.sin(fs.ang) * 60 } : { x: at.x, y: at.y };
    return o;
  }
  // 這個人是不是自己人：同一隊的人（兩隊對抗）、合作模式的其他玩家、自己召喚的、同一個君王的眷屬
  function mateOf(e) {
    var N = PA.Net, r = N && N.roster ? N.roster[e.id] : null, m = N && N.roster ? N.roster[N.myId] : null;
    if (PA.Story && PA.Story.on && !PA.Story.target(e)) return true;
    if (!r) return false;
    if (PA.Destiny && PA.Destiny.partner() === e.id) return true;      // 盟約裡的那一位（V0.33）
    if (N.mode && N.mode.teams) return !!m && r.team !== undefined && r.team === m.team;      // V0.41：兩隊對抗（召喚物跟主人同一隊）
    return !!(N.mode && N.mode.coop && !r.npc) || (r.mo > 0 && r.mo === N.myId) || (r.lord > 0 && (r.lord === N.myId || (m && r.lord === m.lord))) || (!!m && m.lord > 0 && m.lord === e.id);
  }
  // 畫面上離 (x, y) 最近的敵人，牆擋著也算
  function pickThrough(x, y) {
    var es = view.ents, cam = view.cam, best = null, bd = 1e9, i, e, d;
    for (i = 0; es && cam && i < es.length; i++) {
      e = es[i];
      if (e.me || !e.alive || mateOf(e)) continue;
      if (e.x < cam.x || e.x > cam.x + PA.View.w || e.y < cam.y || e.y > cam.y + PA.View.h) continue;
      d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y); if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function lureF(h, key) { if (h && h[key] !== undefined && h[key] !== null) return h[key]; var mm = PA.Net && PA.Net.me; return mm && mm[key] !== undefined ? mm[key] : null; }
  // 被動 craving 現在第幾階（沒有這個被動 = 0）
  function stageOf(h) { var cv = h && h.char && h.char.craving ? lureF(h, 'cv') : null; return cv ? (cv[0] | 0) : 0; }
  function stageName(C, n) { var t = C && C.tiers ? C.tiers[n - 1] : null; return t && t.name ? t.name : '第 ' + n + ' 階段'; }
  // 這一招現在最遠搆得到多遠（技能資料的 range × 被動 noble 的倍率）
  function reachOf(K) {
    if (!K || !(K.range > 0)) return 0;
    var C = PA.CHARACTERS;
    if (K.kind === 'hurl' && view.ch) return C.hurlStats(K, C.hungerMods(view.ch.hunger, C.hungerLevel(view.ch.hunger, view.dk || 0))).range;      // V0.44：無止境的飢餓第 3 級起擲得更遠
    return K.range * (LUREK[K.kind] && view.ch && C.skillRangeMult ? C.skillRangeMult(view.ch, view.stage || 0) : 1);
  }
  var overCancel = false, cancelShown = false;                                // 蓄力中手指是不是拖到「取消」上面
  var kd = [{ sx: 0, sy: 0, dx: 0, dy: 0, drag: false }, { sx: 0, sy: 0, dx: 0, dy: 0, drag: false }, { sx: 0, sy: 0, dx: 0, dy: 0, drag: false }];   // 技能鈕的拖曳（手動瞄準）
  var SKILL_DEAD = 0.35;      // 技能鈕：拖超過半徑的這個比例才算手動瞄準
  var latch = { fire: false, k: [false, false, false], thr: false, fly: false, cancel: false, aux: false, swap: false, ult: false };   // 點一下就放開也至少送出一步
  var hold = { until: 0, a: 0, L: 110, lob: false, skill: false };
  var curSkills = [null, null, null];                                         // 三個技能鈕現在各是哪個技能（PA.slotSkills 的格式）
  var alt = false, aimA = 0, targetId = 0, thCode = 0, curW = -1;
  var view = { me: null, ents: null, cam: null, mp: null, w: -1, ch: null, stage: 0 };
  var last = {};

  function nowS() { return performance.now() / 1000; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function cls(node, name, on) { if (node && node.classList.contains(name) !== !!on) node.classList.toggle(name, !!on); }
  function mk(tag, id, className, parent) {
    var n = document.createElement(tag);
    if (id) n.id = id;
    if (className) n.className = className;
    if (parent) parent.appendChild(n);
    return n;
  }
  function drawIcon(c, kind, id) {
    if (PA.HUD && PA.HUD.drawIcon) PA.HUD.drawIcon(c, kind, id);
    else if (PA.Sprites && PA.Sprites.drawIcon) { try { PA.Sprites.drawIcon(c, kind, id); } catch (e) { /* 沒有圖示就空著 */ } }
  }
  function clearIcon(c) { c.getContext('2d').clearRect(0, 0, c.width, c.height); }
  function emit(name, a) { if (PA.Input && PA.Input.emit) PA.Input.emit(name, a); }
  function throwDef(code) { var T = PA.THROWABLES || {}, k; for (k in T) if (T[k].code === code) return T[k]; return null; }
  // 投擲物大概會落在多遠（跟伺服器一樣：初速 × 輕拋係數，受阻力減速，到引信時間為止）
  function throwDist(code, lob) {
    var T = throwDef(code);
    if (!T) return lob ? 60 : 110;
    var v = T.speed * (lob ? 0.55 : 1);
    return v / T.drag * (1 - Math.exp(-T.drag * T.fuse));
  }
  // V0.9.4：先蓄力、時間到自己放出去的技能（傾杯成河、苛政…）蓄力中，沒有盾的角色也要有地方按取消——借用舉盾／瞄準那一顆，字換成「取消」
  var winding = false;
  function altUsable() { var wp = W[curW]; return winding || hexing() || (!!wp && (!!wp.shield || !!wp.sniper)); }

  // ------------------------------------------------------------------ 什麼時候用觸控介面
  function coarsePointer() {
    try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true; } catch (e) { /* 舊瀏覽器 */ }
    return false;
  }
  function decide() {
    var c = Settings.data.controls;
    setActive(c === 'touch' ? true : (c === 'mouse' ? false : autoTouch));
  }
  function setActive(on) {
    on = !!on;
    if (on === active) return;
    active = on;
    cls(document.body, 'touch', on);
    resetPointers();
    if (built) {
      var t = document.querySelector('#hud-big-board .board-title');
      if (t) t.textContent = on ? '戰場排行（點上方比分關閉）' : '戰場排行（按住 Tab）';
      layout();
    }
  }
  function setInGame(on) {
    ingame = !!on;
    cls(document.body, 'ingame', ingame);
    resetPointers();
    if (ingame) { boardOff(); last = {}; layout(); }
  }

  function resetPointers() {
    mv.id = -1; mv.mag = 0; fs.id = -1; fs.drag = false; fs.tail = false; th.id = -1; th.drag = false;
    sk[0] = sk[1] = sk[2] = -1; fy = -1; overCancel = false; ax.id = -1; ax.drag = false; defer[0] = defer[1] = defer[2] = false;
    latch.fire = latch.thr = latch.fly = latch.cancel = latch.aux = latch.swap = latch.ult = false; latch.k[0] = latch.k[1] = latch.k[2] = false;
    hold.until = 0; targetId = 0;
    if (!built) return;
    showMoveAtRest();
    knob(el.fireKnob, 0, 0);
    cls(el.fire, 'down', false); cls(el.thr, 'down', false); cls(el.move, 'down', false); cls(el.move, 'sprint', false);
    for (var i = 0; i < 3; i++) cls(el.k[i], 'down', false);
    cls(el.fly, 'down', false); showCancel(false);
    cls(el.aux, 'down', false); cls(el.set, 'down', false); cls(el.ult, 'down', false);
  }

  // ------------------------------------------------------------------ 建立按鈕
  function button(id, cls2, parent) {
    var b = mk('div', id, 'tbtn' + (cls2 ? ' ' + cls2 : ''), parent);
    return b;
  }
  function iconButton(id, parent) {
    var b = button(id, 'icon', parent);
    b.cv = mk('canvas', null, null, b); b.cv.width = 28; b.cv.height = 28;
    b.cd = mk('i', null, 'cd', b);
    b.num = mk('b', null, null, b);
    return b;
  }

  function build() {
    var stage = document.getElementById('stage'), hud = document.getElementById('hud');
    if (!stage || built) return;
    var L = el.layer = mk('div', 'touch', null, null);
    stage.insertBefore(L, hud || null);

    el.zone = mk('div', 'touch-zone', null, L);
    el.move = mk('div', 'touch-move', 'tstick', L);
    el.moveKnob = mk('i', null, 'tknob', el.move);

    el.fire = mk('div', 'touch-fire', 'tstick fire', L);
    el.fireKnob = mk('i', null, 'tknob', el.fire);
    el.fireIcon = mk('canvas', null, null, el.fireKnob); el.fireIcon.width = 28; el.fireIcon.height = 28;

    el.k = [iconButton('touch-k0', L), iconButton('touch-k1', L), iconButton('touch-k2', L)];
    el.none = mk('div', 'touch-none', 'tpill none hidden', L); el.none.textContent = '技能：無';      // V0.63：沒有主動技能的正式角色（林德蠕龍），原本技能鈕的位置只寫一行字，不留空白的按鈕
    el.fly = iconButton('touch-fly', L); cls(el.fly, 'hidden', true);        // 角色的飛行（有飛行的角色才顯示）
    el.aux = iconButton('touch-aux', L); cls(el.aux, 'hidden', true);        // 附屬技能（V0.8；有附屬技能的角色才顯示）
    el.set = iconButton('touch-set', L); cls(el.set, 'hidden', true);        // 換技能組（V0.8；有兩套技能的角色才顯示）
    el.ult = iconButton('touch-ult', L); cls(el.ult, 'hidden', true);        // 終結技（R，V0.8.1；有終結技的角色才顯示）
    el.cancel = mk('div', 'touch-cancel', 'tpill cancel hidden', L); el.cancel.textContent = '✕ 取消';   // 蓄力中拖到這裡放開 = 取消
    el.pick = mk('div', 'touch-pick', null, L);                              // V0.42：等著點目標的時候蓋住整個畫面（在按鈕下面那一層的上面）
    el.mark = button('touch-mark', 'text', L); mk('span', null, null, el.mark).textContent = '標記';
    el.thr = iconButton('touch-throw', L);
    el.swap = iconButton('touch-swap', L);
    el.reload = button('touch-reload', 'text', L); el.reload.cd = mk('i', null, 'fill', el.reload); mk('span', null, null, el.reload).textContent = '裝填';
    el.alt = button('touch-alt', 'text', L); el.altText = mk('span', null, null, el.alt);
    el.use = mk('div', 'touch-use', 'tpill hidden', L);
    el.menu = button('touch-menu', 'text small', L); el.menu.textContent = 'Ⅱ'; el.menu.title = '設定';
    el.safe = mk('div', 'touch-safe', null, L);

    // 直向時的提示（戰鬥畫面只支援橫向）
    el.rotate = mk('div', 'touch-rotate', null, stage);
    mk('div', null, 'rot-icon', el.rotate);
    mk('div', null, 'rot-title', el.rotate).textContent = '請把手機轉成橫向';
    mk('div', null, 'rot-sub', el.rotate).textContent = '戰鬥畫面要橫著拿才玩得到；你的角色還在場上，轉回來就能繼續。';
    var rb = mk('button', null, 'ghost', el.rotate); rb.type = 'button'; rb.textContent = '設定／離開戰場';
    rb.addEventListener('click', function () { emit('menu'); });

    bindControls();
    built = true;
    showMoveAtRest();
  }

  // ------------------------------------------------------------------ 觸控事件
  // 每個控制項自己追蹤一根手指（pointerId），並用 pointer capture 讓手指滑出按鈕也繼續收到移動與放開
  function track(node, down, move, up) {
    node.addEventListener('pointerdown', function (e) {
      if (!active || !ingame) return;
      e.preventDefault();
      if (e.pointerType !== 'mouse') lastTouchT = performance.now();
      if (PA.Audio) PA.Audio.init();
      if (!down(e)) return;
      try { node.setPointerCapture(e.pointerId); } catch (err) { /* 舊瀏覽器 */ }
    });
    node.addEventListener('pointermove', function (e) { if (move) move(e); });
    var end = function (e) { up(e); };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('lostpointercapture', end);
    node.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  function tap(node, f) {
    track(node, function (e) { if (!enabled && node !== el.menu) return false; cls(node, 'down', true); node.tapId = e.pointerId; return true; }, null, function (e) {
      if (node.tapId !== e.pointerId) return;
      node.tapId = -1; cls(node, 'down', false);
      if (e.type === 'pointerup') f();
    });
  }
  function knob(k, x, y) { if (k) k.style.transform = (x || y) ? 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)' : ''; }
  function place(node, cx, cy, w, h) {
    if (!node) return;
    node.style.left = Math.round(cx - w / 2) + 'px'; node.style.top = Math.round(cy - h / 2) + 'px';
    node.style.width = Math.round(w) + 'px'; node.style.height = Math.round(h) + 'px';
  }
  function showMoveAtRest() {
    if (!built) return;
    place(el.move, S.restX, S.restY, S.MR * 2, S.MR * 2);
    knob(el.moveKnob, 0, 0);
    cls(el.move, 'rest', true);
  }

  function bindControls() {
    // ---- 移動：左半邊任何地方按下去，搖桿就以那一點為中心；手指拉太遠時搖桿跟著手指走
    track(el.zone, function (e) {
      if (!enabled || mv.id >= 0) return false;
      mv.id = e.pointerId; mv.mag = 0;
      var r = S.MR;
      mv.cx = clamp(e.clientX, S.l + r * 0.6, window.innerWidth * 0.6);
      mv.cy = clamp(e.clientY, S.t + r * 0.6, window.innerHeight - S.b - r * 0.6);
      place(el.move, mv.cx, mv.cy, r * 2, r * 2);
      cls(el.move, 'rest', false); cls(el.move, 'down', true);
      moveTo(e);
      return true;
    }, function (e) { if (e.pointerId === mv.id) moveTo(e); }, function (e) {
      if (e.pointerId !== mv.id) return;
      mv.id = -1; mv.mag = 0;
      cls(el.move, 'down', false); cls(el.move, 'sprint', false);
      showMoveAtRest();
    });

    // ---- 攻擊搖桿：按下就攻擊；拖曳超過一點點就改成手動瞄準
    track(el.fire, function (e) {
      if (!enabled || fs.id >= 0) return false;
      fs.id = e.pointerId; fs.sx = e.clientX; fs.sy = e.clientY; fs.dx = fs.dy = 0; fs.drag = false;
      fs.tail = !!tailOf(); if (!fs.tail) latch.fire = true; targetId = 0;      // V0.19：巨尾放開才砸
      cls(el.fire, 'down', true);
      overCancel = false; if (hexing() || fs.tail) showCancel(true);      // V0.16：畫法陣的時候也可以拖到「取消」
      return true;
    }, function (e) {
      if (e.pointerId !== fs.id) return;
      fs.dx = e.clientX - fs.sx; fs.dy = e.clientY - fs.sy;
      var d = Math.sqrt(fs.dx * fs.dx + fs.dy * fs.dy), R = S.R;
      if (!fs.drag && d > R * AIM_DEAD) fs.drag = true;
      if (fs.drag) fs.ang = Math.atan2(fs.dy, fs.dx);
      var k = d > R * 0.62 ? R * 0.62 / d : 1;
      knob(el.fireKnob, fs.dx * k, fs.dy * k);
      if (cancelShown && (hexing() || fs.tail)) { overCancel = insideCancel(e.clientX, e.clientY); cls(el.cancel, 'hot', overCancel); }
    }, function (e) {
      if (e.pointerId !== fs.id) return;
      if (fs.tail) {                                        // V0.19：放開 = 砸在圈圈的位置
        if (!overCancel && e.type === 'pointerup' && enabled && tailOf()) { var ta = tailAim(); hold.until = nowS() + THROW_HOLD; hold.a = ta.a; hold.L = ta.L; hold.lob = false; hold.skill = true; aimA = ta.a; latch.fire = true; }
        overCancel = false; showCancel(false); fs.tail = false; fs.drag = false;
      } else if (cancelShown && hexing()) { if (overCancel || e.type !== 'pointerup') latch.cancel = true; overCancel = false; showCancel(false); }
      if (fs.drag) aimA = fs.ang;
      fs.id = -1; fs.drag = false;
      knob(el.fireKnob, 0, 0); cls(el.fire, 'down', false);
    });

    // ---- 三個技能欄（角色的主動技能）：按著就送出按住（蓄力），放開就放開。按住時往外拖 = 手動決定方向（有落點的技能還決定多遠）
    [0, 1, 2].forEach(function (i) {
      var b = el.k[i];
      track(b, function (e) {
        if (!enabled || sk[i] >= 0 || b.classList.contains('empty')) return false;
        sk[i] = e.pointerId; defer[i] = aimOnRelease(i); if (!defer[i]) latch.k[i] = true; cls(b, 'down', true);
        kd[i].sx = e.clientX; kd[i].sy = e.clientY; kd[i].dx = kd[i].dy = 0; kd[i].drag = false;
        overCancel = false; showCancel(holdSkill(i));          // 要蓄力的技能：按住的時候上方出現「取消」
        return true;
      }, function (e) {
        if (e.pointerId !== sk[i]) return;
        kd[i].dx = e.clientX - kd[i].sx; kd[i].dy = e.clientY - kd[i].sy;
        if (!kd[i].drag && Math.sqrt(kd[i].dx * kd[i].dx + kd[i].dy * kd[i].dy) > S.B * SKILL_DEAD) kd[i].drag = true;
        if (cancelShown) { overCancel = insideCancel(e.clientX, e.clientY); cls(el.cancel, 'hot', overCancel); }
      }, function (e) {
        if (e.pointerId !== sk[i]) return;
        if (cancelShown && (overCancel || e.type !== 'pointerup')) {
          // 手指在「取消」上放開（或被系統打斷）：送一步「取消」，伺服器會把蓄力收掉，不會出招
          latch.cancel = true; sk[i] = -1; kd[i].drag = false; cls(b, 'down', false); overCancel = false; showCancel(false);
          if (lanceAt(i)) lanceQuiet = nowS() + 0.3;      // V0.66：收槍的那一步，舉盾鈕先不算數
          return;
        }
        showCancel(false);
        if (kd[i].drag) {
          var kl = skillAim(i), hp = hexing() && view.mp && view.cam ? hexPoint(view.cam) : null;      // V0.16：瞄準中從畫面中央往外拖，換算回從身體看過去的方向和距離
          if (hp) kl = { a: Math.atan2(hp.y - view.mp.y, hp.x - view.mp.x), L: Math.hypot(hp.x - view.mp.x, hp.y - view.mp.y) };
          hold.until = nowS() + THROW_HOLD; hold.a = kl.a; hold.L = kl.L; hold.lob = false; hold.skill = true; aimA = kl.a;
        }   // 放開那一刻的方向和距離多留一下，伺服器才讀得到
        if (defer[i]) { defer[i] = false; if (e.type === 'pointerup' && enabled) latch.k[i] = true; }      // 放開才施放的技能：現在才送出按鍵（被系統打斷就不放）
        if (lanceAt(i)) {                                  // V0.66：放開 = 擲出。槍還沒展開完的話伺服器會等它展開完才擲——方向要留到那時候
          var lw = curSkills[i].k.kind === 'onrush' || curSkills[i].k.kind === 'javelin' ? 0 : view.lk && view.lk.aim >= 0 ? Math.max(0, view.lk.draw - view.lk.aim) : (curSkills[i].k.draw || 0.4);
          if (!kd[i].drag) { hold.a = aimA; hold.L = curSkills[i].k.kind === 'javelin' ? caneL : 200; hold.lob = false; hold.skill = true; }
          hold.until = Math.max(hold.until, nowS() + lw + 0.15); lanceQuiet = nowS() + lw + 0.3;
        }
        sk[i] = -1; kd[i].drag = false; cls(b, 'down', false);
      });
    });

    // ---- 投擲：拖曳瞄準（拖短 = 輕拋，拖長 = 全力丟）；點一下 = 丟向最近的敵人，太近就輕拋
    track(el.thr, function (e) {
      if (!enabled || th.id >= 0) return false;
      th.id = e.pointerId; th.sx = e.clientX; th.sy = e.clientY; th.dx = th.dy = 0; th.drag = false; th.lob = false;
      cls(el.thr, 'down', true);
      return true;
    }, function (e) {
      if (e.pointerId !== th.id) return;
      th.dx = e.clientX - th.sx; th.dy = e.clientY - th.sy;
      var d = Math.sqrt(th.dx * th.dx + th.dy * th.dy);
      if (!th.drag && d > S.R * THROW_DEAD) th.drag = true;
      th.lob = d < S.R * 1.05;
    }, function (e) {
      if (e.pointerId !== th.id) return;
      var a = aimA, lob = false, L = throwDist(thCode, false);
      if (th.drag) { a = Math.atan2(th.dy, th.dx); lob = th.lob; }
      else {
        var tg = Settings.data.autoAim ? pickTarget(throwDist(thCode, false) + 20) : null, me = view.me;
        if (tg && me) {
          var dx = tg.x - me.x, dy = tg.y - me.y, d = Math.sqrt(dx * dx + dy * dy);
          a = Math.atan2(dy, dx); lob = d < (throwDist(thCode, false) + throwDist(thCode, true)) / 2;
        }
      }
      th.id = -1; th.drag = false; cls(el.thr, 'down', false);
      if (e.type !== 'pointerup' || !enabled) return;          // 被系統取消（例如來電）就不丟
      L = throwDist(thCode, lob);
      hold.until = nowS() + THROW_HOLD; hold.a = a; hold.L = L; hold.lob = lob; hold.skill = false;
      aimA = a; latch.thr = true;
    });

    // ---- 角色的飛行：按一下就飛（方向跟攻擊搖桿一樣）
    track(el.fly, function (e) {
      if (!enabled || fy >= 0 || el.fly.classList.contains('hidden')) return false;
      fy = e.pointerId; fd.sx = e.clientX; fd.sy = e.clientY; fd.dx = fd.dy = 0; fd.drag = false; if (!view.hop) latch.fly = true; cls(el.fly, 'down', true);
      return true;
    }, function (e) {
      if (e.pointerId !== fy || !view.hop) return;
      fd.dx = e.clientX - fd.sx; fd.dy = e.clientY - fd.sy; if (!fd.drag && Math.hypot(fd.dx, fd.dy) > S.B * SKILL_DEAD) fd.drag = true;
    }, function (e) {
      if (e.pointerId !== fy) return;
      if (view.hop && e.type === 'pointerup' && enabled) {      // V0.65：和空間巫術的鈕一樣——拖曳 = 方向和距離；直接點 = 往正在走的方向（沒在走就往瞄準的方向）瞬移到最遠
        var fl = fd.drag ? hopAim() : { a: (mv.id >= 0 && mv.mag > MOVE_DEAD ? mv.ang : aimA), L: view.hop.range };
        hold.until = nowS() + THROW_HOLD; hold.a = fl.a; hold.L = fl.L; hold.lob = false; hold.skill = true; aimA = fl.a; latch.fly = true;
      }
      fy = -1; fd.drag = false; cls(el.fly, 'down', false);
    });

    // ---- 附屬技能（V0.8，巫妖的空間巫術）：按住往外拖 = 決定方向和距離（拖到底 = 最遠），放開就瞬移；直接點 = 往正在走的方向（沒在走就往瞄準的方向）瞬移到最遠
    track(el.aux, function (e) {
      if (!enabled || ax.id >= 0 || el.aux.classList.contains('hidden')) return false;
      ax.id = e.pointerId; ax.sx = e.clientX; ax.sy = e.clientY; ax.dx = ax.dy = 0; ax.drag = false; cls(el.aux, 'down', true);
      if (view.aux && view.aux.kind === 'podium') latch.aux = true;      // V0.48：按下去就算，按著不放 = 長按（返始詠嘆調開放時下台）
      return true;
    }, function (e) {
      if (e.pointerId !== ax.id) return;
      ax.dx = e.clientX - ax.sx; ax.dy = e.clientY - ax.sy;
      if (!ax.drag && Math.sqrt(ax.dx * ax.dx + ax.dy * ax.dy) > S.B * SKILL_DEAD) ax.drag = true;
    }, function (e) {
      if (e.pointerId !== ax.id) return;
      var K = view.aux;
      if (K && K.kind === 'flue') { if (e.type === 'pointerup' && enabled) emit('aux'); }      // V0.21：鑽煙囪——叫出選單，用手指點煙囪
      else if (K && K.kind === 'podium') { /* 按下去的時候已經算了 */ }
      else if (K && e.type === 'pointerup' && enabled) {
        var al = ax.drag ? auxAim() : { a: (mv.id >= 0 && mv.mag > MOVE_DEAD ? mv.ang : aimA), L: K.range };
        if (K.kind === 'medkit' && !ax.drag) { var mt = mendTarget(K.range); if (mt) al = mt; }      // V0.71：沒拖 = 搆得到的隊友裡血最少的那一個
        hold.until = nowS() + THROW_HOLD; hold.a = al.a; hold.L = al.L; hold.lob = false; hold.skill = true; aimA = al.a;
        // 盟約（V0.33）：右鍵。直接點 = 射向最近的敵人
        if (K.kind === 'covenant') { latch.cancel = true; var ctg = !ax.drag && view.me && Settings.data.autoAim ? pickTarget(K.range) : null; if (ctg) { hold.a = aimA = Math.atan2(ctg.y - view.me.y, ctg.x - view.me.x); hold.L = Math.hypot(ctg.x - view.me.x, ctg.y - view.me.y); } }
        else latch.aux = true;
      }
      ax.id = -1; ax.drag = false; cls(el.aux, 'down', false);
    });
    // ---- V0.42 標記：點一下 = 等著點目標；按住往外滑 = 輪盤
    track(el.mark, function (e) {
      var O = PA.Orders; if (!enabled || !O || el.mark.id2 >= 0 || !O.touchDown(e.clientX, e.clientY, e.pointerId)) return false; el.mark.id2 = e.pointerId; cls(el.mark, 'down', true); return true;
    }, function (e) { if (e.pointerId === el.mark.id2) PA.Orders.touchMove(e.clientX, e.clientY); }, function (e) {
      if (e.pointerId !== el.mark.id2) return; el.mark.id2 = -1; cls(el.mark, 'down', false); PA.Orders.touchUp(e.clientX, e.clientY, e.type === 'pointerup');
    });
    el.mark.id2 = -1;
    track(el.pick, function (e) { if (!enabled) return false; PA.Orders.pickAt(e.clientX, e.clientY); return true; }, null, function () {});
    tap(el.set, function () { latch.swap = true; });
    // ---- 終結技（R，V0.8.1 吸血鬼的開幕）：點一下就放。開著自動瞄準就先對準範圍內最近的敵人（伺服器挑準心方向上的那一個）
    tap(el.ult, function () {
      if (!enabled || el.ult.classList.contains('hidden')) return;
      var K = view.ult, me = view.me, tg = K && K.range && me && Settings.data.autoAim ? pickTarget(K.range + K.pick * 0.5) : null;
      if (tg) {
        var ua = Math.atan2(tg.y - me.y, tg.x - me.x);
        hold.until = nowS() + THROW_HOLD; hold.a = ua; hold.L = Math.hypot(tg.x - me.x, tg.y - me.y); hold.lob = false; hold.skill = true; aimA = ua; targetId = tg.id;
      }
      latch.ult = true;
    });
    tap(el.swap, function () { emit('cycle', 1); });
    tap(el.reload, function () { emit('reload'); });
    tap(el.alt, function () { if (hexing() || lancing()) latch.cancel = true; else if (altUsable()) alt = !alt; });      // V0.66：舉槍瞄準中點這一顆 = 收槍      // V0.16：瞄準中這一顆是「離開」
    tap(el.use, function () { emit('use'); });
    tap(el.menu, function () { emit('menu'); });

    // ---- HUD 上可以點的東西：比分 = 完整排行榜（再點一次或點排行榜關閉）；武器欄 = 直接換到那一把
    var score = document.getElementById('hud-score'), big = document.getElementById('hud-big-board'), slots = document.getElementById('hud-slots');
    [score, document.getElementById('hud-clash')].forEach(function (n) { if (n) n.addEventListener('pointerdown', function (e) { if (!active || !ingame || !enabled) return; e.preventDefault(); emit('board', !boardIsOn()); }); });
    if (big) big.addEventListener('pointerdown', function (e) { if (!active || !ingame) return; e.preventDefault(); emit('board', false); });
    if (slots) slots.addEventListener('pointerdown', function (e) {
      if (!active || !ingame || !enabled) return;
      var s = e.target && e.target.closest ? e.target.closest('.slot') : null;
      if (!s) return;
      e.preventDefault();
      var i = Array.prototype.indexOf.call(slots.children, s);
      if (i >= 0) emit('weapon', i);
    });
  }
  // 這一格現在是不是「按住蓄力」的技能
  function holdSkill(i) { var d = curSkills[i]; return !!d && (!!d.hold || lanceAt(i)); }      // V0.66：貫穿也是按住（瞄準）、放開（擲出）
  // 這一格現在是不是「放開才施放」的技能（V0.8 巫妖的六個技能：要先決定方向或落點）
  function aimOnRelease(i) { var d = curSkills[i]; return !!d && !!d.k && !!LICHK[d.k.kind]; }
  // 正在按（或剛放開）的技能裡，要自己挑目標的那一種（V0.9.2 暗黑強襲）搆得到多遠：自動瞄準照這個距離找人，不是照手上武器的距離
  function skillReach() { for (var i = 0; i < 3; i++) { var d = curSkills[i]; if ((sk[i] >= 0 || latch.k[i]) && d && d.k && (d.k.kind === 'assault' || d.k.kind === 'impale' || d.k.kind === 'verdict' || d.k.kind === 'condole' || d.k.kind === 'lament' || d.k.kind === 'orbit' || d.k.kind === 'furioso' || d.k.kind === 'guide' || d.k.kind === 'utter' || d.k.kind === 'kekkai' || d.k.kind === 'homura' || d.k.kind === 'thrust' || d.k.kind === 'pop' || d.k.kind === 'decon' || d.k.kind === 'escalate' || d.k.kind === 'rectify' || d.k.kind === 'purge' || d.k.kind === 'transfix' || d.k.kind === 'onrush' || LUREK[d.k.kind] || PRIESTK[d.k.kind])) return reachOf(d.k) + (d.k.kind === 'escalate' ? d.k.lock * 0.5 : 0); } return 0; }      // V0.12：魅魔的五招照被動 noble 放大之後的距離找人
  // 附屬技能鈕拖曳的方向與距離（拖到底 = 最遠）
  function auxAim() {
    var K = view.aux, len = Math.sqrt(ax.dx * ax.dx + ax.dy * ax.dy), f = clamp((len - S.B * SKILL_DEAD) / (S.B * 2.2), 0, 1);
    return { a: Math.atan2(ax.dy, ax.dx), L: K ? (K.minRange || 0) + (K.range - (K.minRange || 0)) * f : 90 };
  }
  // 緊急醫療（V0.71）：range 內血剩最少的隊友在哪個方向、多遠
  function mendTarget(range) {
    var N = PA.Net, l = view.ents, m = view.me, R = N && N.roster, me = R && R[N.myId], b = null, bv = 1e9, i, e, q, d, mx; if (!l || !m || !R) return null;
    for (i = 0; i < l.length; i++) {
      e = l[i]; q = R[e.id]; if (e.me || !e.alive || !q || q.npc || !(N.mode && ((N.mode.teams && me && q.team === me.team) || N.mode.coop))) continue;
      d = Math.hypot(e.x - m.x, e.y - m.y); if (d > range + 6) continue; mx = PA.CHARACTERS.at(e.ch || 0).stats.hp; d = e.hp / mx + d / 1000; if (d < bv) { bv = d; b = e; }
    }
    return b ? { a: Math.atan2(b.y - m.y, b.x - m.x), L: Math.hypot(b.x - m.x, b.y - m.y) } : null;
  }
  function hopAim() { return { a: Math.atan2(fd.dy, fd.dx), L: view.hop.range * clamp((Math.hypot(fd.dx, fd.dy) - S.B * SKILL_DEAD) / (S.B * 2.2), 0.08, 1) }; }      // V0.65
  function showCancel(on) {
    on = !!on; cancelShown = on;
    if (!el.cancel) return;
    if (on && S.cc) { var cp = hexing() ? S.ch : S.cc; el.cancel.style.left = cp[0] + 'px'; el.cancel.style.top = cp[1] + 'px'; }      // V0.16：瞄準中放在左上（正上方是「離開」）
    cls(el.cancel, 'hidden', !on); if (!on) cls(el.cancel, 'hot', false);
  }
  function insideCancel(x, y) {
    var r = el.cancel.getBoundingClientRect(), m = S.B * 0.25;      // 判定框比看到的大一點，比較好拖進去
    return x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m;
  }
  function boardIsOn() { var b = document.getElementById('hud-big-board'); return !!b && !b.classList.contains('hidden'); }
  function boardOff() { if (boardIsOn()) emit('board', false); }

  function moveTo(e) {
    var r = S.MR, dx = e.clientX - mv.cx, dy = e.clientY - mv.cy, d = Math.sqrt(dx * dx + dy * dy);
    if (d > r * 1.15) {                                    // 手指拉超過邊緣：搖桿中心跟過去，回頭時不用拉回原點
      var over = d - r * 1.15;
      mv.cx += dx / d * over; mv.cy += dy / d * over;
      dx = e.clientX - mv.cx; dy = e.clientY - mv.cy; d = r * 1.15;
      place(el.move, mv.cx, mv.cy, r * 2, r * 2);
    }
    mv.mag = Math.min(1, d / r); mv.ang = Math.atan2(dy, dx);
    var k = d > r ? r / d : 1;
    knob(el.moveKnob, dx * k, dy * k);
    cls(el.move, 'sprint', mv.mag >= SPRINT_AT && fs.id < 0);
  }

  // ------------------------------------------------------------------ 自動瞄準：畫面上、射程內、看得到的最近敵人
  function rangeFor(wp) {
    if (!wp) return 120;
    if (wp.type === 'gun') return Math.min(wp.range || 260, 260);
    return (wp.range || 20) + 42;
  }
  function valid(e, me, r2, cam) {
    if (!e || e.me || !e.alive) return false;
    if (PA.Story && PA.Story.on && !PA.Story.target(e)) return false;      // 劇本（V0.13）：只對準打得到的人，不對準旁邊的同伴
    var VW = PA.View ? PA.View.w : CFG.VIEW_W, VH = PA.View ? PA.View.h : CFG.VIEW_H;
    if (e.x < cam.x - 6 || e.x > cam.x + VW + 6 || e.y < cam.y - 6 || e.y > cam.y + VH + 6) return false;
    var dx = e.x - me.x, dy = e.y - me.y;
    if (dx * dx + dy * dy > r2) return false;
    return !PA.MAP.lineOfSight || PA.MAP.lineOfSight(me.x, me.y, e.x, e.y);
  }
  // V0.62：正要放「小腦袋瓜要爆炸嘍」——只挑快感滿層的人
  function popHeld() { for (var i = 0; i < 3; i++) { var d = curSkills[i]; if ((sk[i] >= 0 || latch.k[i]) && d && d.k && d.k.kind === 'pop') return true; } return false; }
  function ripe(id) { var l = PA.Net.bl || [], n = view.ch && view.ch.thrill ? view.ch.thrill.need : 3, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i][1] >= n; return false; }
  function pickTarget(range) {
    var me = view.me, ents = view.ents, cam = view.cam, i, e, pop = popHeld();
    if (!me || !me.alive || !ents || !cam) return null;
    if (pop) { var pb = null, pd = range * range; for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.me || !e.alive || !ripe(e.id)) continue; var px = e.x - me.x, py = e.y - me.y; if (px * px + py * py < pd) { pd = px * px + py * py; pb = e; } } return pb; }
    if (targetId) {                                        // 已經鎖定的人還有效就繼續追他（範圍放寬一點，不會一直跳來跳去）
      for (i = 0; i < ents.length; i++) if (ents[i].id === targetId) { if (valid(ents[i], me, range * range * 1.44, cam)) return ents[i]; break; }
    }
    var best = null, bd = range * range;
    for (i = 0; i < ents.length; i++) {
      e = ents[i];
      if (e.me || !e.alive) continue;
      var dx = e.x - me.x, dy = e.y - me.y, d2 = dx * dx + dy * dy;
      if (d2 >= bd || !valid(e, me, bd, cam)) continue;
      best = e; bd = d2;
    }
    return best;
  }

  // 技能鈕拖曳的方向與距離：有落點的技能（全員——處刑！、毀滅之戟、坍縮）把拖曳長度換成落點距離（拖到底 = 最遠），其他技能只看方向
  function skillAim(i) {
    var d = kd[i], len = Math.sqrt(d.dx * d.dx + d.dy * d.dy), ex = PA.SKILLS && PA.SKILLS.execute, L = 90, cur = curSkills[i];
    var f = clamp((len - S.B * SKILL_DEAD) / (S.B * 2.2), 0, 1), K = cur && cur.k;
    if (ex && cur && cur.id === 'execute') L = ex.rangeMin + (ex.rangeMax - ex.rangeMin) * f;
    else if (K && HEXK[K.kind]) L = 24 + (HEX_REACH - 24) * f;                                     // V0.16：沒有距離限制的技能——拖到底大約到畫面邊緣
    else if (K && K.range > 0) L = (K.minRange || 0) + (reachOf(K) - (K.minRange || 0)) * f;      // V0.12：reachOf = 被動 noble 放大之後的最遠距離（其他角色就是 K.range）
    return { a: Math.atan2(d.dy, d.dx), L: L };
  }
  function draggedSkill() { for (var i = 0; i < 3; i++) if (sk[i] >= 0 && kd[i].drag) return i; return -1; }

  // ------------------------------------------------------------------ 每幀：決定瞄準角度，寫進 PA.Input.mouse（鏡頭、準星、射擊方向都沿用原本的計算）
  function aim(mp, cam, rect, scale, ents, w) {
    if (!active) return;
    var me = null, i;
    for (i = 0; ents && i < ents.length; i++) if (ents[i].me) { me = ents[i]; break; }
    view.me = me; view.ents = ents; view.cam = cam; view.mp = mp; view.w = w;
    var t = nowS(), wp = W[w], steady = alt && wp && wp.sniper, a = aimA, L = steady ? 200 : 64, tg = null;
    var wants = fs.id >= 0 || latch.fire || th.id >= 0 || sk[0] >= 0 || sk[1] >= 0 || sk[2] >= 0 || latch.k[0] || latch.k[1] || latch.k[2];
    var axd = ax.id >= 0 && ax.drag && view.aux && view.aux.kind !== 'podium' ? auxAim() : fy >= 0 && fd.drag && view.hop ? hopAim() : null;                // 正在拖附屬技能鈕（V0.65：或非線性移動的鈕）：準星就是瞬移的落點
    var ds = draggedSkill(), ACT = PA.ACT || {}, exe = PA.SKILLS && PA.SKILLS.execute;
    var leaping = !!(me && exe && me.act === ACT.CHARGE_EXECUTE);
    var hx = t < hold.until ? null : (hexing() && enabled ? hexPoint(cam) : (ds < 0 && hexKey() >= 0 && me && enabled && Settings.data.autoAim ? pickThrough(me.x, me.y) : null));      // V0.16
    if (t < hold.until) { a = hold.a; L = hold.L; }
    else if (hx) { a = Math.atan2(hx.y - mp.y, hx.x - mp.x); L = Math.hypot(hx.x - mp.x, hx.y - mp.y); targetId = 0; }
    else if (axd) { a = axd.a; L = axd.L; targetId = 0; }
    else if (ds >= 0) { var ka = skillAim(ds); a = ka.a; L = ka.L; targetId = 0; }
    else if (leaping && enabled && Settings.data.autoAim && (tg = pickTarget(exe.rangeMax + 10))) {   // 蓄力中沒拖曳：落點自動對準最近的敵人
      a = Math.atan2(tg.y - me.y, tg.x - me.x); L = Math.max(exe.rangeMin, Math.hypot(tg.x - me.x, tg.y - me.y)); targetId = tg.id;
    }
    else if (leaping) { L = 120; }
    else if (me && me.act === ACT.CHAR_HOLD && view.cs) {      // 按住角色技能瞄準（坍縮）：圓圈自動對準最近的敵人，沒有就放在前方
      if (enabled && Settings.data.autoAim && (tg = pickTarget(view.cs.range + view.cs.radius))) { a = Math.atan2(tg.y - me.y, tg.x - me.x); L = Math.hypot(tg.x - me.x, tg.y - me.y); targetId = tg.id; }
      else L = Math.min(view.cs.range, 100);
    }
    else if (me && me.act === ACT.CHAR_WIND && view.hk) {      // 毀滅之戟蓄力中（沒拖曳）：落點自動對準最近的敵人，沒有就丟最遠
      var hk = view.hk, hkR = reachOf(hk);
      if (enabled && Settings.data.autoAim && (tg = pickTarget(hkR + 10))) { a = Math.atan2(tg.y - me.y, tg.x - me.x); L = clamp(Math.hypot(tg.x - me.x, tg.y - me.y), hk.minRange, hkR); targetId = tg.id; }
      else L = hkR;
    }
    else if (me && me.act === ACT.CAIM && view.jv) {           // V0.68.1：舉著鐧（沒拖曳）——落點自動對準最近的敵人，沒有就丟最遠
      if (enabled && Settings.data.autoAim && (tg = pickTarget(view.jv.range + 10))) { a = Math.atan2(tg.y - me.y, tg.x - me.x); L = clamp(Math.hypot(tg.x - me.x, tg.y - me.y), view.jv.minRange, view.jv.range); targetId = tg.id; }
      else L = view.jv.range;
      caneL = L;
    }
    else if (me && me.act === ACT.HOIST) {                     // V0.45：抓著隊友——沒拖曳就擲向 240 px 內最近的敵人，沒有就往前丟最遠
      var so = PA.CHARACTERS.skillOfKind(PA.CHARACTERS.get('goliath'), 'sortie');
      if (fs.id >= 0 && fs.drag) { a = fs.ang; L = so.throwRange; } else if (enabled && Settings.data.autoAim && (tg = pickTarget(so.throwRange + 20))) { a = Math.atan2(tg.y - me.y, tg.x - me.x); L = Math.min(so.throwRange, Math.hypot(tg.x - me.x, tg.y - me.y)); targetId = tg.id; } else { if (mv.id >= 0 && mv.mag > MOVE_DEAD) a = mv.ang; L = so.throwRange; }
    }
    else if (th.id >= 0 && th.drag) { a = Math.atan2(th.dy, th.dx); L = throwDist(thCode, th.lob); }
    else if (fs.id >= 0 && fs.tail && tailOf()) { var tl = tailAim(); a = tl.a; L = tl.L; targetId = 0; }      // V0.19：巨尾
    else if (fs.id >= 0 && fs.drag) { a = fs.ang; L = steady ? 200 : 90; targetId = 0; }
    else if (wants && enabled && Settings.data.autoAim && me && (tg = pickTarget(th.id >= 0 ? throwDist(thCode, false) + 20 : Math.max(rangeFor(wp), skillReach())))) {
      var dx = tg.x - me.x, dy = tg.y - me.y;
      a = Math.atan2(dy, dx); L = Math.max(20, Math.sqrt(dx * dx + dy * dy)); targetId = tg.id;
    } else if (mv.id >= 0 && mv.mag > MOVE_DEAD) { a = mv.ang; targetId = 0; }
    if (!wants) targetId = 0;
    aimA = a;
    var M = PA.Input.mouse;
    M.x = rect.x + (mp.x + Math.cos(a) * L - cam.x) * scale;
    M.y = rect.y + (mp.y + Math.sin(a) * L - cam.y) * scale;
    M.inside = true;
  }

  // ------------------------------------------------------------------ 每個模擬步：把觸控狀態變成輸入位元（併進鍵盤滑鼠的位元）
  function bits(b) {
    if (!active) return b;
    var cp = view.ch && view.ch.vehicle && PA.Net.carPred ? PA.Net.carPred() : null;      // V0.64：開車——搖桿推哪裡，車頭就自己轉向哪裡（推向正後方是倒車）
    if (cp && mv.id >= 0 && mv.mag > MOVE_DEAD) b |= PA.MAP.carSteer(cp.ch, mv.ang, Math.max(0, cp.cvx * Math.cos(cp.ch) + cp.cvy * Math.sin(cp.ch)), true);
    else if (mv.id >= 0 && mv.mag > MOVE_DEAD) {
      var o = Math.round(mv.ang / (Math.PI / 4));
      b |= OCT[((o % 8) + 8) % 8];
      if (mv.mag >= SPRINT_AT && fs.id < 0) b |= IN.SPRINT;
    }
    if ((fs.id >= 0 && !fs.tail) || latch.fire) b |= IN.FIRE;
    if (alt && altUsable() && !lancing()) b |= IN.ALT;      // V0.66：舉槍瞄準中不舉盾（伺服器本來就舉不起來）
    var holding = sk[0] >= 0 || sk[1] >= 0 || sk[2] >= 0;
    for (var i = 0; i < 3; i++) if ((sk[i] >= 0 && !defer[i]) || latch.k[i]) b |= SLOT_BITS[i];
    if (latch.fly) b |= IN.FLY;
    if (latch.aux || (ax.id >= 0 && view.aux && view.aux.kind === 'podium')) b |= IN.CSKILL;                         // 附屬技能（V0.8）
    if (latch.swap) b |= IN.SWAP;                          // 換技能組（V0.8）
    if (latch.ult) b |= IN.ULT;                            // 終結技（V0.8.1）
    if (latch.thr) b |= IN.THROW;
    if (nowS() < hold.until && !hold.skill) { b &= ~IN.ALT; if (hold.lob && !holding) b |= IN.ALT; }   // 投擲那一刻：ALT 只代表要不要輕拋（蓄力中不送，免得被當成取消）
    if (latch.cancel) b |= IN.ALT;                         // 蓄力中拖到「取消」放開：跟鍵盤的右鍵一樣
    latch.fire = latch.thr = latch.fly = latch.cancel = latch.aux = latch.swap = latch.ult = false; latch.k[0] = latch.k[1] = latch.k[2] = false;
    return b;
  }

  // ------------------------------------------------------------------ 投擲瞄準時在畫面上畫落點
  function drawOverlay(og, k, cam, mp) {
    // V0.16：按著貫穿魔彈——圈出現在會選到誰（和伺服器一樣：離準心最近、pick 以內）
    var hi = active && mp ? hexKey() : -1, hk = hi >= 0 ? curSkills[hi].k : null, ap, he;
    if (hk && hk.kind === 'seeker') {
      ap = PA.Game && PA.Game.aimPoint ? PA.Game.aimPoint() : null; he = ap ? pickThrough(ap.x, ap.y) : null;
      if (he && Math.hypot(he.x - ap.x, he.y - ap.y) <= hk.pick) {
        og.save(); og.strokeStyle = '#e9c25c'; og.lineWidth = Math.max(1, k); og.setLineDash([k * 4, k * 3]);
        og.beginPath(); og.arc((he.x - cam.x) * k, (he.y - cam.y) * k, 16 * k, 0, Math.PI * 2); og.stroke(); og.restore();
      }
    }
    if (!active || !mp || th.id < 0 || !th.drag) return;
    var a = Math.atan2(th.dy, th.dx), L = throwDist(thCode, th.lob);
    var x0 = (mp.x - cam.x) * k, y0 = (mp.y - cam.y) * k, x1 = (mp.x + Math.cos(a) * L - cam.x) * k, y1 = (mp.y + Math.sin(a) * L - cam.y) * k;
    og.save();
    og.lineWidth = Math.max(1, k * 0.8);
    og.strokeStyle = th.lob ? 'rgba(143, 255, 176, 0.85)' : 'rgba(242, 192, 55, 0.9)';
    og.setLineDash([k * 3, k * 3]);
    og.beginPath(); og.moveTo(x0 + Math.cos(a) * 8 * k, y0 + Math.sin(a) * 8 * k); og.lineTo(x1, y1); og.stroke();
    og.setLineDash([]);
    og.beginPath(); og.arc(x1, y1, 9 * k, 0, Math.PI * 2); og.stroke();
    og.fillStyle = og.strokeStyle; og.font = Math.round(6 * k) + 'px monospace'; og.textAlign = 'center';
    og.fillText(th.lob ? '輕拋' : '全力', x1, y1 - 12 * k);
    og.restore();
  }

  // ------------------------------------------------------------------ 每幀：按鈕的圖示、冷卻、數量（跟 HUD 用同一份伺服器資料）
  function hud(h, pr) {
    if (!active || !built || !ingame) return;
    var i, id, def, cd, wp = W[h.w];
    cls(el.layer, 'dead', !h.alive);
    cls(el.layer, 'off', !enabled);

    if (h.w !== curW) {
      curW = h.w; alt = false;
      if (wp) drawIcon(el.fireIcon, 'weapon', h.w); else clearIcon(el.fireIcon);
    }
    var wasWinding = winding;
    winding = !!h.alive && (h.act === ((PA.ACT && PA.ACT.CHAR_WIND) || 15) || h.act === PA.ACT.HARAE || h.act === PA.ACT.KEEN) && !(wp && (wp.shield || wp.sniper));
    if (wasWinding && !winding) alt = false;                                    // 蓄力結束（放出去了或取消了）：取消鈕放開
    var altOk = altUsable();
    if (last.altOk !== altOk) { last.altOk = altOk; cls(el.alt, 'hidden', !altOk); }
    if (altOk) {
      var at = hexing() ? '離開' : (winding ? '取消' : (wp.shield ? (h.imp && h.imp.wind >= 0 ? '取消' : h.lunar && h.lunar.aim >= 0 ? '收槍' : '舉盾') : '瞄準'));      // V0.66：舉槍瞄準中這一顆是「收槍」
      if (last.altText !== at) { last.altText = at; el.altText.textContent = at; }
    }
    cls(el.alt, 'on', alt && altOk);
    var gun = !!wp && wp.type === 'gun' && !wp.noAmmo;                         // 不耗彈藥的槍（夜宴）沒有裝填鈕
    if (last.gun !== gun) { last.gun = gun; cls(el.reload, 'hidden', !gun); }
    if (gun) {
      var rv = h.rl > 0 ? Math.round((1 - h.rl) * 100) : 0;
      if (last.rl !== rv) { last.rl = rv; el.reload.cd.style.width = rv + '%'; }
      cls(el.reload, 'low', h.mag <= Math.ceil(wp.mag * 0.25));
    }

    // 技能欄（角色的主動技能，Q / E / C 三格；角色沒有的格子是空的）
    var skills = h.skills || [], cds = h.cds || [], charging = h.sk === 1, ss = h.ss === undefined ? -1 : h.ss, fo = h.fo || 0;
    var cid = h.char ? h.char.id : '', cfs = h.cfs === undefined ? -1 : h.cfs, cfu = h.cfu === undefined ? -1 : h.cfu, cfOn = (h.cf || 0) > 0;
    var stg = stageOf(h), hzv = h.alive ? (lureF(h, 'hz') || 0) : 0, ebs = h.alive ? lureF(h, 'eb') : null, czv = h.alive ? lureF(h, 'cz') : null;      // V0.12：階段、香霧還剩幾秒、奪取的加成、被魅惑
    view.ch = h.char || null; view.stage = stg; view.dk = h.alive ? h.dk || 0 : 0;
    view.cs = h.char ? PA.CHARACTERS.holdSkill(h.char) : null;               // 按住瞄準的角色技能（坍縮）：自動瞄準用
    view.lk = h.lunar || null;                                                // V0.66：舉槍瞄準了多久（放開時槍展開完了沒）
    view.jv = h.char ? PA.CHARACTERS.skillOfKind(h.char, 'javelin') : null;      // V0.68.1：百步穿楊
    view.hk = h.char ? PA.CHARACTERS.skillOfKind(h.char, 'hurl') : null;     // 毀滅之戟：蓄力中自動瞄準用
    var noneT = !!h.char && !h.char.test && !!h.char.allSkills && !h.char.allSkills.some(Boolean) && !(h.char.aux || h.char.ult || h.char.mount || h.char.guise); if (last.noneT !== noneT) { last.noneT = noneT; cls(el.none, 'hidden', !noneT); }      // V0.63
    for (i = 0; i < 3; i++) {
      def = skills[i] || null; var wail = def && def.k && def.k.endless && h.elegy && h.elegy.endless ? def.k.endless : null; id = def ? def.sig + (wail ? '!' : '') : ''; curSkills[i] = def;      // wail：V0.51，十層淚水的 C
      var b = el.k[i];
      if (last['k' + i] !== id) {
        last['k' + i] = id;
        if (wail) drawIcon(b.cv, 'cendless', cid); else if (def) drawIcon(b.cv, def.id ? 'skill' : 'cskill', def.id || (cid + ':' + (def.k && def.k.uid !== undefined ? def.k.uid : i))); else clearIcon(b.cv);
        cls(b, 'empty', !def);
        b.title = def ? (wail || def).name : '';
      }
      cls(b, 'gone', !def && !!h.char && !!h.char.allSkills && !h.char.allSkills.some(Boolean) && (!!h.char.test || !(h.char.aux || h.char.ult || h.char.mount || h.char.guise)));      // V0.19：沒有主動技能的角色，這三顆整個收起來
      cd = def ? Math.max(0, cds[i] || 0) : 0;
      var kk = def ? def.k : null;
      var hazeOn = !!kk && kk.kind === 'haze' && hzv > 0, hazeWind = !!kk && kk.kind === 'haze' && cfOn && (cfu >= 0 ? kk.uid === cfu : cfs === i);      // V0.12：香霧展開中（冷卻的遮罩先不蓋）、蓄力中
      var ch = def && def.cooldown && !hazeOn ? Math.round(Math.min(1, cd / (wail ? wail.cooldown : def.cooldown)) * 100) : 0;
      if (last['cd' + i] !== ch) { last['cd' + i] = ch; b.cd.style.height = ch + '%'; }
      var need = !kk ? 0 : (kk.kind === 'transfuse' ? kk.minCost : (kk.cost || 0));
      var lack = need ? Math.max(0, need - (kk.kind === 'vow' ? Math.max(0, h.ob || 0) : (h.bl || 0))) : 0;      // V0.10.1：誓約消耗的是被動 oath 的層數
      if (kk && kk.kind === 'decon') lack = h.lunar && h.lunar.on && (h.lunar.murk > 0 || h.lunar.n < kk.cost) ? -1 : 0;      // V0.66：消耗的是光澤——不夠或混濁時不亮，不寫數字
      if (kk && kk.kind === 'shed' && h.wr && h.wr[0] === 0) lack = -1;                          // V0.17：撕皮要身上有皮（-1 = 不亮，不寫數字）
                                        // 要消耗層數的技能（永恆血夜、體液循環）：層數不夠就不亮，按鈕上寫還差幾層
      if (kk && kk.piece && h.mae && h.mae.on && (h.mae.ph !== 1 || !(h.mae.nx === kk.piece || (kk.piece === 1 && h.mae.nx === 5)) || (h.mae.nx === kk.piece && h.mae.wait > 0.05))) lack = -1;      // V0.47：還沒登台、V0.48：還沒輪到（-1 = 不亮，不寫數字）
      if (kk && kk.kind === 'furioso' && h.masq && h.masq.on) { lack = 9; for (var nk = 0; nk < 9; nk++) if (h.masq.got & (1 << nk)) lack--; }      // V0.43
      if (kk && kk.kind === 'gnaw' && kk.level > 0 && h.char && h.char.hunger) {               // 主動的食人巫術（V0.7.2）：飢餓的等級不夠，按鈕上寫還要再吃幾人
        var gtier = h.char.hunger.tiers[kk.level - 1];
        lack = gtier ? Math.max(0, gtier.at - (h.dk || 0)) : 0;
      }
      var timed = !kk ? 0 : (kk.uid === h.emu && h.em > 0 ? h.em : (kk.uid === h.fzu && h.fz > 0 ? h.fz : (kk.uid === h.odu && h.od > 0 ? h.od : 0)));   // 猩紅之爪、飢餓狂暴（V0.7.1）、超速進擊（V0.7.2）作用中
      if (kk && h.imp && h.imp.on && h.alive) { if (kk.kind === 'bastion') timed = h.imp.ward; else if (kk.kind === 'rage') timed = h.imp.rage; }      // V0.67
      if (kk && kk.kind === 'champion' && h.go && h.go.on) timed = h.go.champ;                      // V0.45：勇士歌利亞還剩幾秒
      if (kk && kk.kind === 'sortie' && h.go && h.go.on) { if (!h.go.mates) lack = -1; else if (h.go.ask) timed = h.go.left; if (last.soT !== !h.go.mates) { last.soT = !h.go.mates; b.title = last.soT ? '需要隊友' : def.name; if (last.soT) { b.need = b.need || mk('span', null, 'need', b); b.need.textContent = '需要隊友'; } if (b.need) cls(b.need, 'hidden', !last.soT); } } else if (b.need) { cls(b.need, 'hidden', true); last.soT = undefined; }      // 沒有隊友的模式：變灰、註明
      if (kk && kk.piece && h.mae && h.mae.on && h.mae.play === kk.piece) timed = h.mae.playLeft;      // V0.47
      if (kk && kk.kind === 'pop' && h.bloom && h.bloom.swell > 0) timed = h.bloom.swell;          // V0.62：還要蓄力幾秒
      if (kk && kk.kind === 'keening' && h.elegy && h.elegy.left > 0) timed = h.elegy.left;         // V0.51：還要哭幾秒
      if (kk && kk.kind === 'unbind' && h.masq && h.masq.on) timed = h.masq.unb;                    // V0.43：斬斷思維還剩幾秒
      if (hazeOn) timed = hzv;                                                                    // V0.12：香霧展開中、奪取的加成生效中，那一顆也亮著
      else if (kk && kk.kind === 'envy' && ebs && ebs[0] > 0 && !timed) timed = ebs[0];
      var mine = !!kk && ((cfOn && (cfu >= 0 ? kk.uid === cfu : cfs === i)) || timed > 0);
      if (kk && kk.kind === 'javelin' && h.imp && h.imp.cane >= 0) mine = true;      // V0.68.1
      if (kk && kk.kind === 'onrush' && h.imp && h.imp.wind >= 0) mine = true;      // V0.67：蓄力中那一顆亮著
      if (kk && h.lunar && h.alive && ((kk.kind === 'transfix' && h.lunar.aim >= 0) || (kk.kind === 'escalate' && (h.lunar.combo || h.act === PA.ACT.MLEAP)))) mine = true;      // V0.66：舉槍瞄準中、躍起和連擊中，那一顆亮著
      var cn = kk && (kk.kind === 'onslaught' || kk.kind === 'champion' || kk.kind === 'sortie' || kk.kind === 'keening' || kk.kind === 'pop') && timed > 0 ? timed : (hazeWind ? (h.cf || 0) : (hazeOn ? hzv : cd));      // 香霧：蓄力中寫還要蓄幾秒、展開中寫還剩幾秒                            // 超速進擊作用中：顯示還剩幾秒（冷卻等結束才開始算）
      var again = kk && h.dg && h.dg[0] === kk.uid && h.dg[1] > 0 && h.dg[2] > 0 && h.alive ? h.dg : null;      // 衝刺之後還可以再衝（V0.9.2）：按鈕上寫還能衝幾次
      cls(b, 'again', !!again);
      var nt = again ? '×' + again[2] : (cn > 0.05 ? (cn >= 1 ? String(Math.ceil(cn)) : cn.toFixed(1)) : (lack >= 1 && !mine ? '-' + lack : ''));
      if (kk && kk.kind === 'smokeshot' && h.kennel && h.kennel.on && h.kennel.smk > 0 && h.alive) nt = '×' + h.kennel.smk;      // V0.64：煙霧彈還剩幾顆
      if (kk && kk.kind === 'ramp' && h.kennel && h.kennel.on && h.kennel.fix > 0) nt = String(Math.ceil(h.kennel.fix));
      if (last['n' + i] !== nt) { last['n' + i] = nt; b.num.textContent = nt; }
      // V0.16：契約還沒解除——鎖鏈纏著（和 HUD 同一套影格，HUD.chainF：null 沒有、0 纏住、1 ~ 5 碎開）
      var chf = PA.HUD && PA.HUD.chainF !== undefined ? PA.HUD.chainF : null;
      if (last['ch' + i] !== chf) {
        last['ch' + i] = chf;
        if (chf !== null && !b.chain) { b.chain = mk('canvas', null, 'chain', b); b.chain.width = b.chain.height = 28; }
        if (b.chain) { cls(b.chain, 'hidden', chf === null); if (chf !== null) PA.HUD.putChain(b.chain, chf); }
        cls(b, 'chained', chf === 0);
      }
      cls(b, 'ready', !!def && cd <= 0.05 && h.sk === 0 && h.alive && lack === 0 && !mine && chf !== 0);
      if (def && def.k) { cls(b, 'held', mine); cls(b, 'charged', false); }
      else {
        cls(b, 'held', !!def && ((!!def.hold && charging && (ss < 0 || ss === i)) || (!!def.toggle && fo > 0)));
        cls(b, 'charged', !!def && !!def.hold && charging && (ss < 0 || ss === i) && h.ch >= 1);
      }
    }

    // 角色的飛行：有飛行的角色才顯示；沒有血宴時不亮
    var fdef = (h.char && (h.char.flight || h.char.slide || (h.char.vehicle && h.char.vehicle.boost)) && h.fc >= 0) ? h.char.flight || h.char.slide || h.char.vehicle.boost : h.char && h.char.nonlinear && h.fc >= 0 ? h.char.nonlinear : null, fid = fdef ? h.char.id : '';      // V0.64：車輛的「全速」
    view.hop = fdef && h.char.nonlinear || null;          // V0.65
    if (last.fly !== fid) {
      last.fly = fid;
      cls(el.fly, 'hidden', !fdef);
      if (fdef) drawIcon(el.fly.cv, 'cfly', h.char.nonlinear ? 'hop' : h.char.vehicle ? 'boost' : h.char.slide ? 'slide' : 'bat'); else clearIcon(el.fly.cv);
      el.fly.title = fdef ? fdef.name : '';
    }
    if (fdef) {
      var fcd = Math.max(0, h.fc || 0), fcool = fdef.cooldown || fdef.gap, fch = fcool > 0 ? Math.round(Math.min(1, fcd / fcool) * 100) : 0;
      var flack = h.char.passive ? Math.max(0, Math.max(fdef.need, fdef.cost) - (h.bl || 0)) : 0;
      if (last.flyCd !== fch) { last.flyCd = fch; el.fly.cd.style.height = fch + '%'; }
      var hpT = fdef === h.char.nonlinear && h.realm && h.realm.hop, fnt = hpT && hpT[0] > 0 ? '×' + hpT[0] : h.char.slide ? '' : fcd > 0.05 ? (fcd >= 1 ? String(Math.ceil(fcd)) : fcd.toFixed(1)) : (flack > 0 ? '-' + flack : '');
      if (last.flyN !== fnt) { last.flyN = fnt; el.fly.num.textContent = fnt; }
      cls(el.fly, 'ready', fcd <= 0.05 && h.sk === 0 && h.alive && flack <= 0);
    }

    // 附屬技能（V0.8，巫妖的空間巫術）：有的角色才顯示
    var cvf = h.char && h.char.covenant && h.fate && h.fate.fn && h.fate.fn[4] > 0 ? h.fate.fn : null;      // V0.33（福爾圖娜）：同一顆是盟約（右鍵）
    var adef = cvf ? h.char.covenant : (h.char && h.char.aux && h.vc >= 0) ? h.char.aux : null, aid = adef ? h.char.id : '';
    view.aux = adef;
    if (last.aux !== aid) {
      last.aux = aid;
      cls(el.aux, 'hidden', !adef);
      if (cvf) drawIcon(el.aux.cv, 'weapon', 'covenant'); else if (adef) drawIcon(el.aux.cv, 'cskill', h.char.id + ':' + adef.uid); else clearIcon(el.aux.cv);
      el.aux.title = adef ? adef.name : '';
    }
    if (adef) {
      var acd = Math.max(0, cvf ? cvf[3] : h.vc || 0), ach = adef.cooldown > 0 ? Math.round(Math.min(1, acd / adef.cooldown) * 100) : 0;
      if (last.auxCd !== ach) { last.auxCd = ach; el.aux.cd.style.height = ach + '%'; }
      var ant = acd > 0.05 ? (acd >= 1 ? String(Math.ceil(acd)) : acd.toFixed(1)) : '';
      if (last.auxN !== ant) { last.auxN = ant; el.aux.num.textContent = ant; }
      cls(el.aux, 'ready', acd <= 0.05 && h.sk === 0 && h.alive && !(h.fe > 0));
    }
    // 終結技（R，V0.8.1）：有的角色才顯示；要被動的某一項增益才能用，還沒解鎖就不亮、寫還差幾層
    var gft = h.char && h.char.gifts && h.yu ? h.char.gifts : null;      // V0.21（聖誕魔人）：R 那一顆是把禮物放在地上，X 那一顆是自己打開
    var udef = (h.char && h.char.ult && h.uc >= 0) ? h.char.ult : null, uidk = udef ? h.char.id : (gft ? 'g:' + h.char.id : '');
    view.ult = udef; view.gifts = gft;
    if (last.ult !== uidk) {
      last.ult = uidk;
      cls(el.ult, 'hidden', !udef && !gft); cls(el.ult, 'gift', !!gft);
      if (gft) { drawIcon(el.ult.cv, 'ckind', 'putgift'); el.ult.num.textContent = ''; el.ult.cd.style.height = '0%'; last.ultN = null; last.ultCd = -1; }
      else if (udef) drawIcon(el.ult.cv, 'cskill', h.char.id + ':' + udef.uid); else clearIcon(el.ult.cv);
      el.ult.title = udef ? udef.name : (gft ? '把禮物放在地上' : '');
      layout();                                            // 有沒有附屬技能決定 R 鈕放哪裡
    }
    if (udef) {
      var ucd = Math.max(0, h.uc || 0), uch = udef.cooldown > 0 ? Math.round(Math.min(1, ucd / udef.cooldown) * 100) : 0;
      var uTier = udef.tier >= 0 && h.char.passive ? h.char.passive.buffs[udef.tier] : null;
      var uLack = PA.CHARACTERS.ultUnlocked(h.char, h.ps || 0) || !uTier ? 0 : Math.max(1, uTier.at - (h.bl || 0));
      if (udef.kind === 'climax' && h.bloom && !h.bloom.ready) uLack = 0.1;      // V0.62：附近沒有快感滿層的人
      if (last.ultCd !== uch) { last.ultCd = uch; el.ult.cd.style.height = uch + '%'; }
      var unt = ucd > 0.05 ? (ucd >= 1 ? String(Math.ceil(ucd)) : ucd.toFixed(1)) : (uLack > 0 ? '-' + uLack : '');
      if (last.ultN !== unt) { last.ultN = unt; el.ult.num.textContent = unt; }
      cls(el.ult, 'lack', uLack > 0);
      cls(el.ult, 'ready', ucd <= 0.05 && uLack <= 0 && h.sk === 0 && h.alive && !(h.fe > 0));
    }
    // 換技能組（V0.8）：圖示是現在這一套，右下角寫第幾套
    // V0.11：會騎乘的角色（杜拉罕）沒有兩套技能組，同一顆 X 鈕是上馬／下馬——圖示是騎乘，騎著的時候寫還剩幾秒，下馬之後是冷卻
    var sets = (h.char && h.char.sets) || null, gi = sets ? (h.gi ? 1 : 0) : 0, gsk = !!(h.char && h.char.guise && h.wr), mnt = gsk ? h.char.guise : (!sets && h.char && h.char.mount && h.mt ? h.char.mount : null);      // V0.17（皮行者）：同一顆 X 鈕是穿上／脫下剝來的皮
    var mtv = gsk ? [h.wr[0] === 2 ? h.wr[1] : 0, h.wr[4] || 0] : h.mt;
    // V0.12：第二套要被動 craving 升到某一階才換得過去（sets.lockStage）——還鎖著的時候畫第二套的圖示、變暗、打上鎖
    var gLock = !!sets && gi === 0 && (sets.lockStage > 0 || sets.lockTears > 0) && (PA.Net && typeof PA.Net.setOpen === 'function' ? !PA.Net.setOpen() : !PA.CHARACTERS.setOpen(h.char, stg));
    var gsig = gft ? 'g:' + h.char.id : sets ? h.char.id + ':' + gi + (gLock ? ':L' : '') : (mnt ? 'm:' + h.char.id : '');
    view.sets = sets || mnt || gft;
    if (last.set !== gsig) {
      last.set = gsig;
      cls(el.set, 'hidden', !sets && !mnt && !gft); cls(el.set, 'gift', !!gft); cls(el.set, 'mount', !!mnt); if (!mnt) { cls(el.set, 'held', false); cls(el.set, 'ready', false); cls(el.set, 'skin', false); cls(el.set, 'lack', false); }
      cls(el.set, 'locked', gLock);
      if (sets) {
        var gshow = gLock ? 1 : gi, gown = PA.Sprites && PA.Sprites.hasIcon && PA.Sprites.hasIcon('cset', h.char.id + ':' + gshow);      // 角色有自己的技能組圖示就用它
        drawIcon(el.set.cv, 'cset', gown ? h.char.id + ':' + gshow : gshow); el.set.num.textContent = gLock ? '🔒' : String(gi + 1);
        el.set.title = gLock ? sets.list[1].name + '（' + (sets.lockTears ? sets.lockTears + ' 層淚水' : stageName(h.char.craving, sets.lockStage)) + '解鎖）' : sets.list[gi].name; cls(el.set, 'two', gi === 1); el.set.cd.style.height = '0%';
      }
      else if (gft) { drawIcon(el.set.cv, 'ckind', 'unwrap'); el.set.num.textContent = ''; el.set.title = '打開禮物'; cls(el.set, 'two', false); el.set.cd.style.height = '0%'; last.giftN = -1; }
      else if (mnt) { drawIcon(el.set.cv, 'cskill', h.char.id + ':' + mnt.uid); el.set.num.textContent = ''; el.set.title = mnt.name; cls(el.set, 'two', false); last.mntN = null; last.mntCd = -1; }
      layout();                                            // 騎乘鈕放哪裡看 C 那一格有沒有技能（換成別的角色時也要排回去）
    }
    if (mnt) {
      cls(el.set, 'skin', gsk); cls(el.set, 'lack', gsk && h.wr[0] === 0);
      var mOn = mtv[0] > 0, mcd = Math.max(0, mtv[1] || 0), mhh = mOn ? Math.round(Math.min(1, mtv[0] / mnt.duration) * 100) : (mnt.cooldown > 0 ? Math.round(Math.min(1, mcd / mnt.cooldown) * 100) : 0);
      var mnt2 = mOn ? mtv[0].toFixed(1) : (mcd > 0.05 ? (mcd >= 1 ? String(Math.ceil(mcd)) : mcd.toFixed(1)) : '');
      if (last.mntCd !== mhh) { last.mntCd = mhh; el.set.cd.style.height = mhh + '%'; }
      if (last.mntN !== mnt2) { last.mntN = mnt2; el.set.num.textContent = mnt2; }
      cls(el.set, 'held', mOn);
      cls(el.set, 'ready', !mOn && !(gsk && h.wr[0] === 0) && mcd <= 0.05 && h.sk === 0 && h.alive && !(h.fe > 0));
    }
    if (gft) {
      var gn = h.alive ? h.yu[0] : 0, gp = h.yu[1] > 0 ? Math.round(h.yu[1] / gft.open * 100) : 0;
      if (last.giftN !== gn) { last.giftN = gn; el.set.num.textContent = gn ? '×' + gn : ''; }
      if (last.giftP !== gp) { last.giftP = gp; el.set.cd.style.height = gp + '%'; }
      cls(el.set, 'lack', !gn); cls(el.ult, 'lack', !gn); cls(el.set, 'ready', gn > 0 && !gp && h.alive); cls(el.ult, 'ready', gn > 0 && !gp && h.alive);
    }
    cls(el.layer, 'mute', (h.fe || 0) > 0 && h.alive);       // 混亂中：技能鈕變灰
    cls(el.layer, 'charm', !!(czv && czv[0] > 0));           // 被魅惑（V0.12）：什麼都不能按，按鈕全部變灰

    // 投擲物
    var code = h.th ? h.th[0] : 0, cnt = h.th ? h.th[1] : 0, tdef = code ? throwDef(code) : null;
    thCode = code;
    if (last.thCode !== code) {
      last.thCode = code;
      if (tdef) drawIcon(el.thr.cv, 'throw', tdef.id); else clearIcon(el.thr.cv);
      el.thr.title = tdef ? tdef.name : '';
    }
    var tn = tdef ? '×' + cnt : '';
    if (last.thN !== tn) { last.thN = tn; el.thr.num.textContent = tn; }
    cls(el.thr, 'empty', !tdef || cnt <= 0);

    // 換武器：圖示是下一把
    // V0.12：要被動 craving 升階才能用的武器（角色資料的 stageLocks）也跳過；沒有別把可以換、但有一把被階段鎖著 → 按鈕照樣出現，畫那一把（變暗、打上鎖）
    var lockedW = -1, CHS = PA.CHARACTERS;
    var slots = (h.slots || []).filter(function (wi) {
      if (!h.char || !W[wi]) return true;
      if (h.char.locks && !CHS.weaponUnlocked(h.char, W[wi].id, h.ps || 0)) return false;      // 還沒解鎖的武器（V0.8.1）跳過
      if (h.char.stageLocks && CHS.stageWeaponOpen && !CHS.stageWeaponOpen(h.char, W[wi].id, stg)) { if (lockedW < 0) lockedW = wi; return false; }
      return true;
    });
    var pos = slots.indexOf(h.w), next = slots.length > 1 ? slots[((pos < 0 ? 0 : pos + 1) % slots.length)] : -1;
    var swLock = next < 0 && lockedW >= 0, swSig = swLock ? 'L' + lockedW : next, swShow = swLock ? lockedW : next;
    if (last.next !== swSig) {
      last.next = swSig;
      if (swShow >= 0) drawIcon(el.swap.cv, 'weapon', swShow); else clearIcon(el.swap.cv);
      cls(el.swap, 'hidden', swShow < 0); cls(el.swap, 'locked', swLock);
      el.swap.num.textContent = swLock ? '🔒' : '';
      el.swap.title = swLock ? W[lockedW].name + '（' + stageName(h.char.craving, h.char.stageLocks[W[lockedW].id]) + '解鎖）' : (next >= 0 && W[next] ? '換成' + W[next].name : '');
    }

    // V0.42 標記鈕：有人聽得到（有隊友，或自由混戰）才出現；等著點目標的時候亮著，被停住的時候寫還要幾秒
    var O = PA.Orders, N = PA.Net, mk1 = !!O && N && N.mode && !N.mode.story && (N.rd || !(N.mode.coop || N.mode.teams)), pk = !!O && O.picking, qt = O ? O.quiet : 0;
    cls(el.mark, 'hidden', !mk1); cls(el.mark, 'on', pk); cls(el.pick, 'on', pk && h.alive); var ms = qt > 0 ? String(Math.ceil(qt)) : pk ? '取消' : '標記'; if (last.mark !== ms) { last.mark = ms; el.mark.firstChild.textContent = ms; } cls(el.mark, 'quiet', qt > 0);
    // 情境按鈕：補給箱
    var txt = pr && h.alive ? pr.text : '';
    if (last.use !== txt) { last.use = txt; el.use.textContent = txt; cls(el.use, 'hidden', !txt); if (txt) layoutUse(); }
  }

  // ------------------------------------------------------------------ 版面：依螢幕大小、瀏海／手勢列安全區與「按鈕大小」設定排列
  function readSafe() {
    var cs = null;
    try { cs = window.getComputedStyle(el.safe); } catch (e) { cs = null; }
    S.t = cs ? (parseFloat(cs.paddingTop) || 0) : 0; S.r = cs ? (parseFloat(cs.paddingRight) || 0) : 0;
    S.b = cs ? (parseFloat(cs.paddingBottom) || 0) : 0; S.l = cs ? (parseFloat(cs.paddingLeft) || 0) : 0;
  }
  function layout() {
    if (!built) return;
    readSafe();
    var w = window.innerWidth, h = window.innerHeight, vmin = Math.min(w, h), k = +Settings.data.touchSize || 1;
    var R = clamp(vmin * 0.14, 44, 84) * k, B = clamp(vmin * 0.125, 40, 64) * k, MR = clamp(vmin * 0.15, 46, 92) * k, pad = Math.max(10, vmin * 0.03);
    S.R = R; S.B = B; S.MR = MR; S.pad = pad;
    var cx = w - S.r - pad - R * 1.05, cy = h - S.b - pad - R * 1.05;
    S.fcx = cx; S.fcy = cy;
    var st = el.layer.style;
    st.setProperty('--tb', Math.round(B) + 'px'); st.setProperty('--tr', Math.round(R) + 'px'); st.setProperty('--tm', Math.round(MR) + 'px');
    place(el.fire, cx, cy, R * 2.3, R * 2.3);
    el.fire.style.setProperty('--ring', Math.round(R * 2) + 'px');
    var gap = 8 * k, d1 = R + gap + B * 0.7072, d2 = d1 + B + gap, i, a;   // 0.7072B：斜 45° 的方鈕角落也不碰到大圓
    var ring1 = [el.k[0], el.k[1], el.k[2]], ang1 = [180, 225, 270];
    var ring2 = [el.thr, el.swap, el.reload, el.alt], ang2 = [188, 218, 248, 278];
    for (i = 0; i < ring1.length; i++) { a = ang1[i] * Math.PI / 180; place(ring1[i], cx + Math.cos(a) * d1, cy + Math.sin(a) * d1, B, B); }
    place(el.none, cx + Math.cos(ang1[1] * Math.PI / 180) * d1, cy + Math.sin(ang1[1] * Math.PI / 180) * d1, B * 1.5, B * 0.5);      // V0.63
    for (i = 0; i < ring2.length; i++) { a = ang2[i] * Math.PI / 180; place(ring2[i], cx + Math.cos(a) * d2, cy + Math.sin(a) * d2, B, B); }
    // 第三圈：飛行鈕在左邊（196°）；蓄力時的「取消」在正上方
    var d3 = d2 + B + gap, cw = B * 1.7, chh = B * 0.8;
    var a4 = 196 * Math.PI / 180;
    place(el.fly, cx + Math.cos(a4) * d3, cy + Math.sin(a4) * d3, B, B);
    // 附屬技能（V）在第三圈的左上（226°）、換技能組（X）再過去（252°）；沒有飛行的角色，附屬技能放在飛行鈕的位置
    place(el.mark, cx - d3, cy + B * 0.12, B * 1.02, B * 0.86);      // V0.42：飛行鈕下面（攻擊鈕正左方的第三圈）
    var a5 = 226 * Math.PI / 180, a6 = 252 * Math.PI / 180;
    place(el.aux, cx + Math.cos(a5) * d3, cy + Math.sin(a5) * d3, B, B);
    // 騎乘（V0.11）是主要的技能鈕：和其他技能鈕一樣大；C 那一格空著的角色（杜拉罕）就放在 C 的位置（開火鈕正上方，拇指搆得到）
    var isMount = !!(el.set.classList && el.set.classList.contains('mount')), k2Empty = !!(el.k[2].classList && el.k[2].classList.contains('empty'));
    el.k[2].style.display = isMount && k2Empty ? 'none' : '';      // 空著的 C 鈕讓出位置
    if (isMount && k2Empty) { var a2 = ang1[2] * Math.PI / 180; place(el.set, cx + Math.cos(a2) * d1, cy + Math.sin(a2) * d1, B, B); }
    else place(el.set, cx + Math.cos(a6) * d3, cy + Math.sin(a6) * d3, isMount ? B : B * 0.86, isMount ? B : B * 0.86);
    // 終結技（R，V0.8.1）：沒有附屬技能的角色放在附屬技能的位置；兩個都有的話放在換技能組的位置（沒有換技能組時）或飛行鈕下面
    var a7 = (view.gifts ? 196 : view.aux ? (view.sets ? 166 : 252) : 226) * Math.PI / 180;
    var d7 = d3; if (view.aux && view.aux.kind === 'podium') { a7 = 238 * Math.PI / 180; d7 = d2; }      // V0.47：指揮的 R 是主要的技能，放近一點（他只有一把武器、不用裝填，第二圈空著），也不會被小地圖壓到
    place(el.ult, cx + Math.cos(a7) * d7, cy + Math.sin(a7) * d7, B, B);
    place(el.cancel, Math.min(cx, w - S.r - pad - cw / 2), Math.max(S.t + pad + chh / 2, cy - d3 - chh * 0.2), cw, chh);
    S.cc = [parseFloat(el.cancel.style.left) || 0, parseFloat(el.cancel.style.top) || 0];
    S.ch = [Math.round(cx - d3 * 0.62 - cw / 2), Math.round(cy - d3 * 0.8 - chh / 2)];
    S.useX = cx - d2 - B * 0.5 - 8; S.useY = cy - d1;
    layoutUse();
    var mb = Math.round(B * 0.8);
    el.menu.style.left = Math.round(S.l + pad * 0.6) + 'px'; el.menu.style.top = Math.round(S.t + pad * 0.6) + 'px';
    el.menu.style.width = mb + 'px'; el.menu.style.height = mb + 'px';
    S.restX = S.l + pad + MR * 1.15; S.restY = cy;
    if (mv.id < 0) showMoveAtRest();
    // HUD 讓出左上角的設定鈕、右下角的按鈕群
    var bs = document.body.style;
    bs.setProperty('--touch-l', Math.round(S.l + pad * 0.6 + mb + 6) + 'px');
    bs.setProperty('--touch-t', Math.round(S.t + pad * 0.6) + 'px');
    bs.setProperty('--touch-r', Math.round(S.r + pad * 0.6) + 'px');
  }
  function layoutUse() {
    if (!built) return;
    var u = el.use, w = Math.max(S.B * 1.8, u.offsetWidth || 0), h = S.B * 0.9;
    u.style.height = Math.round(h) + 'px';
    u.style.left = Math.round(S.useX - w) + 'px'; u.style.top = Math.round(S.useY - h / 2) + 'px';
  }

  // ------------------------------------------------------------------ 全螢幕、鎖橫向、Android 返回鍵
  function lockLandscape() {
    try {
      var o = window.screen && window.screen.orientation;
      if (o && o.lock) { var p = o.lock('landscape'); if (p && p.catch) p.catch(function () { /* 不支援就算了 */ }); }
    } catch (e) { /* 不支援就算了 */ }
  }
  function fullscreen() {
    var d = document.documentElement, isFs = document.fullscreenElement || document.webkitFullscreenElement;
    var req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (isFs || !req) { lockLandscape(); return; }
    try {
      var p = req.call(d, { navigationUI: 'hide' });
      if (p && p.then) p.then(lockLandscape, function () { /* 使用者或瀏覽器拒絕 */ }); else lockLandscape();
    } catch (e) { /* 舊瀏覽器 */ }
  }
  // 按下「快速加入」時呼叫（必須在點擊事件裡同步呼叫，瀏覽器才允許全螢幕）
  function enterGame() {
    if (!active) return;
    if (Settings.data.fullscreen) fullscreen();
    armBack();
  }
  // 戰鬥中按 Android 返回鍵（或從邊緣滑回上一頁）：先打開設定，不會直接離開網頁
  function armBack() {
    try { if (!window.history.state || !window.history.state.paGame) window.history.pushState({ paGame: 1 }, ''); } catch (e) { /* 不支援就算了 */ }
  }
  function onPopState() {
    if (!active || !ingame) return;
    if (!(PA.HUD && PA.HUD.settingsOpen)) emit('menu');
  }

  // ------------------------------------------------------------------ 對外
  PA.Touch = {
    get active() { return active; },
    get ingame() { return ingame; },
    // V0.27：正在拖曳哪一招、拖到哪裡 { k, a, L }（沒有 = null）：尊神之名的落點預覽用
    skillDrag: function () { var i = active ? draggedSkill() : -1, d = i >= 0 ? curSkills[i] : null, q; if (!d || !d.k) return null; q = skillAim(i); return { k: d.k, a: q.a, L: q.L }; },
    init: function () {
      build();
      autoTouch = coarsePointer();
      decide();
      layout();
      Settings.on(function (key) {
        if (key === 'controls') decide();
        if (key === 'touchSize') layout();
        if (key === 'fullscreen' && Settings.data.fullscreen && active && ingame) fullscreen();
      });
      window.addEventListener('resize', function () { layout(); });
      window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
      window.addEventListener('popstate', onPopState);
      // 自動判斷：手指碰到螢幕就切到觸控；之後真的移動滑鼠就切回鍵盤滑鼠
      window.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
          lastTouchT = performance.now(); mouseTravel = 0;
          if (!autoTouch) { autoTouch = true; decide(); }
        }
      }, true);
      window.addEventListener('touchstart', function () { lastTouchT = performance.now(); }, { capture: true, passive: true });
      window.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse' || performance.now() - lastTouchT < 1500) return;
        if (lastMX >= 0) mouseTravel += Math.abs(e.clientX - lastMX) + Math.abs(e.clientY - lastMY);
        lastMX = e.clientX; lastMY = e.clientY;
        if (autoTouch && mouseTravel > 40) { autoTouch = false; mouseTravel = 0; decide(); }
      }, true);
    },
    layout: layout,
    setInGame: setInGame,
    enterGame: enterGame,
    // 設定面板開關（從設定的「返回」按回來時，重新擋住返回鍵）
    settings: function (on) { if (!on && active && ingame) armBack(); },
    leaveGame: function () {
      setInGame(false);
      try { if (window.history.state && window.history.state.paGame) window.history.back(); } catch (e) { /* 不支援就算了 */ }
    },
    enable: function (v) { enabled = !!v; if (!enabled) { resetPointers(); alt = false; } },
    // 剛碰過螢幕：瀏覽器接著模擬出來的滑鼠事件要忽略
    recentTouch: function () { return performance.now() - lastTouchT < TOUCH_MEMORY; },
    owns: function (node) { return built && !!node && node.nodeType === 1 && (el.layer.contains(node) || el.rotate.contains(node)); },
    get alt() { return active && alt && altUsable(); },
    // V0.16（魔彈射手的瞄準）：攻擊搖桿按著沒有、這一步有沒有按取消、左邊搖桿推多少（-1 ~ 1；推視角用）
    get tailing() { return active && fs.id >= 0 && fs.tail; },      // 正按著攻擊鈕瞄巨尾（V0.19，範圍圈看這個）
    get firing() { return active && (fs.id >= 0 || latch.fire); },
    get canceling() { return active && latch.cancel; },
    get stick() { var m = active && enabled && mv.id >= 0 && mv.mag > MOVE_DEAD ? (mv.mag - MOVE_DEAD) / (1 - MOVE_DEAD) : 0; return { x: Math.cos(mv.ang || 0) * m, y: Math.sin(mv.ang || 0) * m }; },
    aim: aim, bits: bits, hud: hud, drawOverlay: drawOverlay, mateOf: mateOf,
    debug: function () {
      return {
        active: active, ingame: ingame, enabled: enabled, auto: autoTouch, alt: alt, aim: aimA, target: targetId,
        move: { on: mv.id >= 0, mag: mv.mag, ang: mv.ang }, fire: { on: fs.id >= 0, drag: fs.drag }, cancel: { shown: cancelShown, over: overCancel },
        size: { R: S.R, B: S.B, MR: S.MR, fx: S.fcx, fy: S.fcy, l: S.l, r: S.r, t: S.t, b: S.b }
      };
    }
  };
})();
