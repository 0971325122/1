'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦
 *
 * 只拿得到四樣東西：look（server/senses.js 整理好的「真人看得到的」）、hand（按鍵和準心，和真人送出去的一樣）、自己的配置、亂數。
 * 這個檔案不碰伺服器的狀態，也沒有任何別人的物件；對方的冷卻、護甲、體力都是照看過的事推算的。
 *
 * 兩刻（1/15 秒）想一次，每次做的事（look.due = 輪到我了；錯開的方法見 server/nightmare.js）：
 *   learn  看新的事件：誰放了什麼、哪一下打中了、什麼東西正在飛過來
 *   self   自己現在的武器、速度、冷卻
 *   scan   每個對手「現在」大概在哪裡（看到的是 LAG 之前的畫面，要往前推）、他手上有什麼威脅
 *   think  選目標、選計畫
 *   act    準心、普攻、技能、連段、舉盾、換武器
 *   walk   走位：站著和八個方向各往前想 0.8 秒，好的幾個再細看（走或衝刺、打到之後退開），挑最划得來的
 * 中間那一刻：準心繼續轉向原來要指的地方，按著的鍵（走路、普攻、舉盾）繼續按著，「按一下」的鍵放開。
 * 貼身的時候差一刻就差很多，所以目標在 CLOSE 以內時，中間那一刻也重新看一次時機和出手（只看附近的人，不重新想走位）。
 * 單機的裝置跟不上時（slack，由外殼打開）：每兩次只完整想一次，另一次只看時機；中間那一刻不看。
 * 測試用角色比正式角色強很多，遇到的時候照另一套規矩（V0.34.1，server/mind-rival.js；分級在 server/playbook-rivals.js）。
 *
 * 分數的單位一律是「一條命的幾成」：打掉對方一半的血 = +0.5，自己被打掉三成 = −0.3，這樣才能互相比較。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { WEAPONS, ACT, Loadout, weaponConfig } = require('../shared/weapons.js');
const { Nav, segClear, CELL } = require('./bots.js');       // 只用地圖的尋路和直線檢查
const Book = require('./playbook.js');

const IN = CFG.IN, FL = CFG.FL, DT = CFG.DT, PR = CFG.PLAYER_R, HR = CFG.HIT_R, D2R = Math.PI / 180, TAU = Math.PI * 2, H2 = Math.SQRT1_2;
const about = Book.about;
const SLOT = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const TAIL = WEAPONS.find((w) => w.tail).tail;              // 從地底砸下來的尾巴（環繞世界之蛇）
const DX = [0, 1, H2, 0, -H2, -1, -H2, 0, H2], DY = [0, 0, H2, 1, H2, 0, -H2, -1, -H2];
const DB = [0, IN.RIGHT, IN.RIGHT | IN.DOWN, IN.DOWN, IN.LEFT | IN.DOWN, IN.LEFT, IN.LEFT | IN.UP, IN.UP, IN.RIGHT | IN.UP];
const S = 8, SH = 0.1;                                       // 走位往前想幾步、一步幾秒
const BEAT = 2, STEP = BEAT * DT;                            // 幾個 tick 想一次（和 server/senses.js 的 BEAT 一樣）、兩次之間隔多久
const PX = new Float64Array(S + 1), PY = new Float64Array(S + 1), FD = new Float64Array(S + 1), OUT = { x: 0, y: 0 };
const MEMORY = 6;                                            // 看不到之後還記得幾秒
const CLOSE = 130;
const STUCK_ACTS = new Set([ACT.ZAP, ACT.PURGE, ACT.MEDIC, ACT.BEHEAD, ACT.OPENING, ACT.GNAW, ACT.LURE, ACT.AIR, ACT.BAT, ACT.WRATH, ACT.ASSAULT, ACT.POUNCE, ACT.FEED, ACT.COCOON, ACT.DECREE, ACT.CRUSADE, ACT.VAULT, ACT.TOSSED, ACT.SKID, ACT.SPENT,
  ACT.HEXAIM, ACT.HEXCAST, ACT.HEXSKILL, ACT.HEXDOOM, ACT.GULP, ACT.FLUE, ACT.HOMURA, ACT.SANZEN, ACT.RUSH, ACT.DRAGON, ACT.SLIDE, ACT.ORBIT, ACT.FURIOSO]);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = (x, y) => Math.sqrt(x * x + y * y);              // 比 Math.hypot 快很多（走位一次要算上千次）
const adiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };

// 這張地圖每一格附近有多空曠（0 ~ 1）：站在死巷裡很容易被逼死。只跟地圖有關，算一次就好
const roomy = new WeakMap();
function spacious(map) {
  const key = map.war ? map.trench : map; let o = roomy.get(key); if (o) return o;
  const nav = Nav.of(map), a = new Float32Array(nav.cols * nav.rows), R = 5;
  for (let j = 0; j < nav.rows; j++) for (let i = 0; i < nav.cols; i++) {
    let n = 0, t = 0;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const x = i + di, y = j + dj; t++; if (x >= 0 && y >= 0 && x < nav.cols && y < nav.rows && nav.walk[y * nav.cols + x]) n++; }
    a[j * nav.cols + i] = n / t;
  }
  o = (x, y) => a[clamp(Math.round(y / CELL), 0, nav.rows - 1) * nav.cols + clamp(Math.round(x / CELL), 0, nav.cols - 1)];
  roomy.set(key, o); return o;
}

// 每一格（8 px）離最近的牆或東西至少多遠：旁邊什麼都沒有的地方，走一步、看一條線都不用真的去撞。只跟地圖有關，算一次就好
const gaps = new WeakMap(), FAR = 60;
function gapsOf(map) {
  const key = map.war ? map.trench : map; let o = gaps.get(key); if (o) return o;      // V0.73：戰壕每個房間一份，但是牆都一樣，大家共用
  const cols = Math.ceil(map.PW / 8) + 1, rows = Math.ceil(map.PH / 8) + 1, a = new Float32Array(cols * rows).fill(FAR);
  for (const r of map.rects) for (let j = Math.max(0, Math.floor((r.y - FAR) / 8)); j < rows && j * 8 < r.y + r.h + FAR; j++) for (let i = Math.max(0, Math.floor((r.x - FAR) / 8)); i < cols && i * 8 < r.x + r.w + FAR; i++) {
    const dx = Math.max(0, r.x - (i + 1) * 8, i * 8 - r.x - r.w), dy = Math.max(0, r.y - (j + 1) * 8, j * 8 - r.y - r.h), d = Math.sqrt(dx * dx + dy * dy), k = j * cols + i; if (d < a[k]) a[k] = d;
  }
  // free：這裡站不站得下人（每 4 px 一格，用到才算、算過就記著；抓得寬 2 px，貼著牆走不算撞到）
  const w4 = Math.ceil(map.PW / 4) + 1, b = new Uint8Array(w4 * (Math.ceil(map.PH / 4) + 1));
  o = { at: (x, y) => { const k = (y >> 3) * cols + (x >> 3); return x >= 0 && y >= 0 && k < a.length ? a[k] : 0; },
    free: (x, y) => { if (!(x > 0 && y > 0 && x < map.PW && y < map.PH)) return false; const k = (y >> 2) * w4 + (x >> 2); if (!b[k]) b[k] = map.circleBlocked((x & ~3) + 2, (y & ~3) + 2, PR - 2) ? 2 : 1; return b[k] === 1; } };
  gaps.set(key, o); return o;
}
// 兩點之間看不看得到（和 map.lineOfSight 一樣的答案，只是空曠的地方不用算）
function clearLine(map, G, x0, y0, x1, y1) { return G.at((x0 + x1) / 2, (y0 + y1) / 2) > hyp(x1 - x0, y1 - y0) / 2 || map.lineOfSight(x0, y0, x1, y1); }
// 往前走一段（和 map.moveCircle 一樣的答案）：旁邊空著就直接走過去
const GO = { x: 0, y: 0 };
// 大概會走到哪裡：撞到東西就沿著它滑（走位想得比較後面的那幾步用，不用很準）
function drift(G, x, y, dx, dy) {
  const n = Math.ceil((dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) / 8 : (dy < 0 ? -dy : dy) / 8), ux = dx / n, uy = dy / n;
  if (G.at(x, y) > (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) + PR) { GO.x = x + dx; GO.y = y + dy; return GO; }
  for (let i = 0; i < n; i++) { if (G.free(x + ux, y + uy)) { x += ux; y += uy; } else if (ux && G.free(x + ux, y)) x += ux; else if (uy && G.free(x, y + uy)) y += uy; else break; }
  GO.x = x; GO.y = y; return GO;
}
function glide(map, G, x, y, dx, dy) { if (G.at(x, y) > Math.abs(dx) + Math.abs(dy) + PR) { GO.x = x + dx; GO.y = y + dy; return GO; } return map.moveCircle(x, y, dx, dy, PR, GO); }

/*
 * 這個人手上的武器現在多遠、多痛、多快：只用畫面上看得到的（角色、武器、狀態位元、旗標）。自己和對手用同一套算法。
 */
function armOf(c, wi, bits, fl, lx, act, o) {
  const w = WEAPONS[wi] || WEAPONS[0], gun = w.type === 'gun';
  let dmg = w.damage * (w.pellets || 1), reach = w.range, cd = w.cooldown, move = c.stats.speed / CFG.BASE_SPEED, wu = w.windup || 0, arc = w.arc || 0;
  if (c.passive && bits) { const P = CH.passiveMods(c.passive, bits); dmg += P.damageAdd; cd /= P.attackSpeed; move *= P.moveMult; if (!gun) reach += P.meleeRange; }
  if (c.hunger) { const H = CH.hungerMods(c.hunger, CH.hungerOfBits(c, bits)); dmg += H.damageAdd; cd /= H.attackSpeedMult; move *= fl & FL.ONSLAUGHT ? H.rushMult : H.moveMult; if (!gun) reach *= H.rangeMult; o.hun = H; } else o.hun = null;
  if (c.domain) { const D = CH.domainMods(c.domain, CH.domainOfBits(c, bits)); dmg *= D.damage; cd /= D.attackSpeed; move *= D.move; if (!gun) reach *= D.range; }
  if (c.craving) { const C = CH.cravingMods(c.craving, CH.lureOf(lx).stage); dmg *= C.damage; cd /= C.attackSpeed; move *= C.moveMult; reach *= C.range; }
  if (c.fickle) {                                                // V0.43：每次攻擊隨機抽一種。看不到下一把的時候（別人的、斬斷思維期間自己的）照九種大概的樣子算
    if (w.fickle) { dmg = 26; reach = 66; cd = 0.66; wu = 0.12; arc = 100; }      // 距離抓長一點：不知道下一把是不是長槍、鞭子
    const S = CH.lureOf(lx); if (S.scar && c.mask) { cd /= 1 + c.mask.haste; move *= 1 + c.mask.move; }
    if (S.unbind) { const k = CH.skillOfKind(c, 'unbind'); if (k) { cd /= 1 + k.haste; move *= 1 + k.move; } }
    if (w.bleed) dmg += w.bleed.damage * 0.6;
  }
  if (c.tears && w.moth) { const T = CH.tearMods(c, CH.tearsOfBits(c, bits)); reach = Math.floor(reach * (1 + T.range)); dmg += 5; if (T.shotIll) dmg += 3; cd /= 1 + T.haste; }      // V0.51：蝴蝶疊滿的傷害攤到每一發
  if (w.breath) dmg += w.breath.poison * Math.min(1, cd / w.breath.poisonTime);      // V0.63：毒液吐息——中毒的傷害一起算（再中一次只是重新計時，算得到下一口之前的那幾跳）
  if (c.wyrm && w.chain) { let s = 0; for (const st of w.chain) s += st.dmg || 1; dmg *= s / w.chain.length; }      //        前爪、前爪、尾掃：三下平均
  if (c.luck) dmg *= CFG.CRIT_MULT;                              // 好運：普攻必定暴擊
  if (fl & FL.EMPOWER) { const k = CH.skillOfKind(c, 'empower'); if (k && k.weapon === w.id) { dmg += k.damageAdd + k.bleedDps * cd; reach += k.rangeAdd; arc += k.arcAdd; } }
  if ((fl & FL.FRENZY) && gun) { const k = CH.skillOfKind(c, 'frenzy'); if (k) cd /= k.fireRate; }
  o.bash = false;
  if (fl & FL.ONSLAUGHT) { const k = CH.skillOfKind(c, 'onslaught'); if (k) { o.bash = true; dmg = k.bashDamage + (o.hun ? o.hun.damageAdd : 0); reach = k.bashRange * (o.hun ? o.hun.rangeMult : 1); cd = k.bashCooldown / (o.hun ? o.hun.attackSpeedMult : 1); wu = k.bashWindup; arc = k.bashArc; move *= k.moveMult; } }
  if (act === ACT.MUGA) { const k = CH.skillOfKind(c, 'muga'); if (k) { dmg = k.damage; reach += k.rangeAdd; cd = k.every; wu = 0.03; move *= k.moveMult; } }
  if (CH.mountedOfBits(bits) && c.mount) move *= c.mount.moveMult;
  if (w.heft && CH.lureOf(lx).champ) { const k = CH.skillOfKind(c, 'champion'); if (k) { cd = k.swing; wu = k.windup; move *= k.speed / c.stats.speed; } }      // V0.45：勇士歌利亞
  o.bury = 0; if (w.heft && w.heft.bury) { const h = CH.heftOf(c, w, CH.warOfBits(c, bits)); dmg = h.dmg; cd = h.cd; wu = h.up; o.bury = h.bury; }      // V0.50：歌利亞勇士——層數看得到（甲縫的光、劍刃）
  o.w = w; o.gun = gun; o.dmg = dmg; o.cd = cd; o.wu = wu; o.arc = arc; o.move = move;
  o.R = gun ? reach : reach + HR; o.speed = w.bulletSpeed || 0; o.spread = gun ? ((w.spread || 0) + (w.moveSpread || 0) * 0.7) / 2 * D2R : 0;
  o.dps = dmg / cd; o.act = w.active || 0; o.kb = gun ? 0 : (w.knockback || 0) / CFG.KNOCKBACK_DECAY; o.shield = !!w.shield; o.circle = !!w.circle;
  return o;
}

// 這個人現在有沒有辦法放這一招（等級、層數不夠的不算）——看得到的狀態就能判斷
function usable(c, k, bits, lx, skin) {
  if (!k) return false;
  if (k.kind === 'gnaw') return CH.hungerOfBits(c, bits) >= k.level;
  if (k.ult) return CH.ultUnlocked(c, bits);
  if (k.kind === 'shed') return !!skin;                       // 要先有剝來的皮
  if (k.kind === 'bloodnight') return (bits & 4) !== 0;      // 60 層以上的樣子看得出來，80 層要猜
  if (c.sets && (c.sets.lockStage || c.sets.lockTears) && k.set === 1) return CH.setOpen(c, CH.lureOf(lx).stage, CH.tearsOfBits(c, bits));
  if (k.weapon && !CH.weaponUnlocked(c, k.weapon, bits)) return false;
  return true;
}

// 跟著他走的一圈（香霧、永恆血夜…）：多大、待在裡面每秒大概要付多少（香霧吸滿三秒會被魅惑兩秒、抽走 40）
function auraOf(c, act, lx) {
  if (c.craving && CH.lureOf(lx).haze) { const k = CH.skillOfKind(c, 'haze'); if (k) return { r: k.radius * (CH.lureOf(lx).noble && c.noble ? c.noble.skillRange : 1) + 4, dps: (k.drain + k.charm * 25) / (k.every * k.stacks) }; }
  if (act === ACT.WAIL) { const k = CH.skillOfKind(c, 'keening'); if (k && k.endless) return { r: k.radius * 1.2 + 4, dps: 42 }; }      // V0.51：無盡悲嘆——每秒 25，最後一聲全部引爆
  if (act === ACT.CHAR_CAST) { const k = CH.skillOfKind(c, 'bloodnight'); if (k) return { r: k.radius + 4, dps: k.dps }; }
  return null;
}

// 把人打暈之後，自己還剩幾秒可以接下一招：暈眩的時間扣掉自己還在收招、要走回去的時間。d = 出招時的距離、
// go = 衝刺類的招實際會衝多遠（撞到牆就停；沒給 = 衝到底）、v = 走回去多快（騎著馬快很多）
function spareCc(s, d, go, v) {
  if (!s.cc) return 0;
  const hit = (s.wind ? s.lock - 0.2 : s.delay) + (s.speed ? d / s.speed : 0), end = go || s.max;
  const lock = s.rush && s.speed ? s.lock - (s.max - end) / s.speed : s.lock, back = s.rush ? Math.max(0, hyp(end - d, 46) - 40) / (v || 150) : Math.max(0, (d - 40) / (v || 150));
  return Math.max(0, s.cc - Math.max(0, lock - hit) - back);
}
// 對方有 left 秒不能動的時候，接得上多少傷害：好了的近身技能先算，剩下的時間用普攻
function follow(ready, used, left, arm, unarmed) {
  if (left <= 0.05) return 0; let sum = 0, best = null;
  for (const k of ready) { if (k === used) continue; const a = about(k); if ((a.shape === 'cone' || a.shape === 'lock' || (a.shape === 'self' && !a.wind)) && a.max < 200 && a.dmg > 0 && a.delay < left && (!best || a.dmg > best.dmg)) best = a; }
  if (best) { sum += best.dmg * Math.min(1, (left - best.delay + 0.15) / Math.max(0.1, best.time || 0.1)); left -= best.lock || 0.2; }
  if (left > 0 && !unarmed && !arm.circle) sum += Math.min(left * arm.dps * 0.8 + (left > arm.wu ? arm.dmg * 0.4 : 0), arm.dps * left + arm.dmg);
  return sum;
}

// 一個對手身上的一樣威脅。欄位固定（每一樣都一樣多），引擎才跑得快：走位的時候每一刻要看好幾百次
function threat(R, dmg) { return { R, max: R, dmg, wait: 0, wu: 0, act: 0, cd: 9, use: 1, time: 0, guard: false, firm: false, bury: false, ram: false, gun: false, rush: false, k: null, cc: 0, speed: 0, r: 0, delay: 0, lead: 0, splash: 0, sd: 0, at: 0, cone: 0, ang: 0, beats: null }; }
// 正在過來的危險（line = 沿著一條線飛過來，circle／cone／bar = 預警的形狀）
function danger(k, x, y, at, until, dmg) { return { k, x, y, r: 0, at, until, dmg, burst: 0, who: 0, half: 0, ang: 0, len: 0, w: 0, x1: 0, y1: 0, t0: 0, v: 0, splash: 0, dps: 0, from: 0, to: 0, arc: 0, touch: 0, cage: false }; }

const byD = (a, b) => a.d - b.d;

class Foe {
  constructor(t) {
    this.t = t; this.id = t.id; this.x = t.x; this.y = t.y; this.vx = 0; this.vy = 0; this.d = 1e9; this.ang = 0; this.los = false; this.on = false; this.seen = false;
    this.okN = 2.1; this.okT = 3; this.guess = []; this.lt = -1; this.hx = []; this.hy = []; this.hv = []; this.ht = -1;                       // 「照他現在的方向推 0.25 秒」猜中了幾次 / 猜了幾次
    this.arm = {}; this.ring = null; this.cage = null; this.near = []; this.line = []; this.open = []; this.rush = null; this.wake = false; this.still = 0; this.sp = 80; this.chase = false; this.hp = 100;
    this.push = 0.65; this.pushT = 0; this.kbT = -1e9; this.blind = false; this.losT = -1e9; this.clear = false; this.hpe = 100.5; this.val = 100.5; this.v = 0; this.away = false; this.ready = 0; this.burst = 0; this.aura = null; this.wind = null;
    this.scar = false; this.scarT = -1e9;                              // V0.43：他的面具什麼時候碎的（剛碎的那幾秒先拉開）
    this.nine = 0;                                                     // V0.43：看過他用哪幾種武器打中人（九種都有才放得出 Furioso）
    this.pop = -1e9; this.lowAt = 0; this.mob = false; this.reachT = -1; this.reach = 0; this.sigT = -1e9; this.w0 = -1; this.lx0 = -1; this.fl0 = -1; this.act0 = -1; this.view = null;
  }
  // 大概每秒變幾次方向：直直走的人很好預判，一直換邊的人不好打
  get turn() { return -Math.log(clamp(this.okN / this.okT, 0.08, 0.97)) / 0.25; }
}

class Mind {
  constructor(o) {
    this.look = o.look; this.hand = o.hand; this.rnd = o.rnd; this.turns = o.turns; this.eq = Loadout.equipMods(o.lo); this.lo = o.lo;
    this.phase = Math.floor(this.rnd() * 6); this.thoughts = 0;
    this.stats = { casts: 0, combos: 0, swaps: 0, feints: 0, plans: {} };
    this.foes = new Map(); this.arm = {}; this.wasAlive = false;
    this.err = 0; this.errV = 0; this.myCd = {};
    // 所有欄位一次開好（順序固定）：每個夢魘的形狀一樣，引擎才不用每次重新找欄位
    this.adv = 1; this.atkAt = 0; this.auraR = 0; this.auraV = 0; this.busy = false; this.canRun = false; this.castNext = 0; this.flueAt = 0; this.fly = null; this.giftAt = 0; this.helpless = false; this.hpf = 1; this.idleAt = 0; this.kickD = 0;
    this.la = 0; this.ld = 0; this.metSeen = 0; this.mounted = false; this.muted = false; this.nadeMem = new Map(); this.ovx = 0; this.ovy = 0; this.pickAt = 0; this.planAt = 0; this.ready = []; this.rooted = false; this.set = 0; this.slack = false; this.slowK = 1; this.slowT = 0;
    this.spd = 80; this.st = 100; this.unarmed = false; this.useAt = 0; this.vMe = null; this.selfFoe = { sp: 80 }; this.hisKit = []; this.wait = { id: 0, t: 0, d: 0, last: -9 }; this.waypoint = null; this.wind = null; this.zones = [];
    this.pactId = 0; this.cutAt = 0; this.mateList = []; this.mateBox = {}; this.saved = {}; this.metPact = {}; this.goldNow = false; this.goldT = 0;      // V0.33（mind-fate.js）
    this.stance = ''; this.stanceAt = 0; this.den = null; this.duck = 0;      // V0.34.1（mind-rival.js）
    this.wk = { zones: null, T: null, hp: 100, open: null, G: null, wp: null, atk: 0, melee: false, shield: false, heavy: false, fr: 0, tm: 9, sw: -1, loot: [], run: 0, base: 0, close: false, can: false, cost: 0, best: 0, bdi: 0, brun: 0, di: 0 };
    this.ch = null; this.tm = null;                  // V0.35：思維鏈（mind-chain.js）、隊友交流（mind-talk.js）
    this.lastCd = 0; this.lastForm = null; this.glideAt = 0;               // V0.43：剛剛出手的那一種要等多久（每次不一樣）、下次可以想要不要滑步的時間
    this.tossAt = 0; this.tossTo = null; this.tossBy = 0; this.tossSee = 0; this.tossDone = false; this.maulT = -1;      // V0.45（mind-heft.js）、V0.50（mind-maul.js）
    this.pb = null;                                  // V0.42：混戰的公開短句（mind-pub.js）
    this.cmd = null;                                 // 指揮型角色的指揮邏輯（mind-lead.js）
    this.rs = null;                                  // 推理模式（mind-reason.js）
    this.wy = null; this.swStep = -1; this.swW = -1; // V0.63：林德蠕龍（mind-wyrm.js）；自己上一下揮的是連段的第幾段、哪一把
    this.ry = null;                                  // V0.68：如意（mind-ruyi.js）
    this.nurse = null;                               // V0.71：最後在哪裡看到會治療的隊友（mind-minilove.js）
    this.im = null;                                  // V0.67：禁軍（mind-imperial.js）
    this.ln = null;                                  // V0.66：月面騎士（mind-lunar.js）
    this.reset();
  }

  reset() {
    this.war = null;                                       // V0.73（mind-trench.js）
    this.startTeam(); this.startChain(); this.startPub(); this.startReason(); this.wyrmStart(); this.lunarStart(); this.impStart(); this.ruStart();
    this.aim = this.look.me.aim || 0; this.aimD = 100; this.prev = 0; this.tap = 0; this.want = null; this.calm = false; this.dozed = false; this.bits = 0; this.moveBits = 0; this.di = 0; this.diAt = -1e9; this.run = 0;
    this.T = null; this.plan = { id: 'roam', band: null, wB: 0, wG: 1, wR: 1, cover: 0, sprint: 0, free: 0, ambush: 0 };
    this.intent = null; this.combo = null; this.whiff = null; this.path = null; this.job = null; this.dangers = []; this.bullets = new Map(); this.spears = new Map();
    this.swAt = -1e9; this.shotAt = -1e9; this.lockTo = -1e9; this.swapAt = -1e9; this.hx = []; this.hy = []; this.stuckAt = 0; this.stuckX = 0; this.stuckY = 0; this.kick = 0;
    this.near = []; this.mine = []; this.hurtAt = -1e9; this.hurtBy = 0; this.castAt = {}; this.lastHit = {}; this.scout = null; this.feint = null; this.setAt = -1e9; this.thrAt = -1e9; this.dazeAt = -1e9; this.memo = {};
    this.wantRide = -1e9; this.away = null; this.slipTo = null; this.slipAt = 0; this.lastAt = 0; this.feintAt = 0; this.moveV = 0; this.brace = 0; this.lastGive = 0; this.sc = null; this.aimed = {}; this.beams = []; this.sparV = null; this.rings = []; this.pack = []; this.lastKill = undefined; this.boxAt = {}; this.metAt = -1e9; this.metId = 0; this.patience = 5; this.itch = 0; this.vs = {}; this.duds = new Set(); this.camp = null; this.stance = ''; this.stanceAt = 0; this.den = null; this.duck = 0; this.wantGift = 0; this.standOn = 0; this.standAt = 0;
  }

  tick() {
    const L = this.look, m = L.me, now = L.now;
    if (L.due && L.mail.length) { if (this.pb) this.pubHear(now); else this.hear(now); }      // 倒下的時候也聽得到
    if (!m.alive || !m.c || L.match[0] === 2) { if (this.wasAlive) { this.reset(); this.wasAlive = false; } this.hand.send(0, this.aim, this.aimD); return; }
    if (!this.wasAlive) { this.reset(); this.wasAlive = true; this.stuckX = m.x; this.stuckY = m.y; this.stuckAt = now; }
    this.ownNews(now); if (L.pact || this.pactId) this.pactTick(now);
    if (L.due) {
      this.learn(now);
      // 旁邊什麼事都沒有：這一次跳過。裝置跟不上（slack）：每兩次跳過一次，那一次只看出手的時機
      if (this.slack ? L.odd : this.calm && !L.stir && !this.dozed) this.dozed = true;
      else { this.dozed = false; this.ponder(now); return; }
    }
    if (L.seat < 0 && (L.due || !this.slack) && this.T && this.T.on && this.T.d < CLOSE && !this.arm.circle) {      // 還沒輪到我，但有人貼著：看一下出手的時機
      this.bits = 0; this.tap = 0; this.want = null;
      this.self(now); this.scan(now, true); this.linkTick(now); this.act(now); this.turnTo(now); this.press2(this.moveBits); return;
    }
    // 還沒輪到我：照原來的決定，按一下的鍵放開
    this.turnTo(now); this.prev &= ~this.tap; this.hand.send(this.prev, this.aim, this.aimD);
  }
  // 把這一次決定要按的鍵（加上走路的方向）送出去
  press2(mv) { this.prev = (this.bits & ~15 & ~IN.SPRINT) | mv; this.hand.send(this.prev, this.aim, this.aimD); }
  ponder(now) {
    this.bits = 0; this.tap = 0; this.want = null; this.thoughts++;
    this.self(now); this.scan(now); this.linkTick(now);
    if (this.look.lamp) this.lampTick(now, this.tm.on ? this.knownMates(now) : []);      // V0.54：歌劇院的水晶燈
    if (this.look.war) { this.warTick(now, this.tm.on ? this.knownMates(now) : []); if (this.look.seat >= 0) { this.gunner(now); this.turnTo(now); this.press2(0); this.calm = false; return; } }      // V0.73：戰壕；在重機槍上
    if (this.look.map.tokyo) { this.tokyoTick(now, this.tm.on ? this.knownMates(now) : []); this.shoveKit(now); }      // V0.60：東京
    this.think(now);
    this.act(now);
    const mv = this.glideNow(now, this.walk(now));
    this.turnTo(now); this.press2(mv); const L = this.look;
    this.calm = !this.near.length && !this.intent && !this.dangers.length && !this.bullets.size && !this.spears.size && !this.beams.length && !L.nades.length && !(this.zones && this.zones.length) && !this.arm.circle;
  }

  // ------------------------------------------------------------------ 按鍵
  // 按一下：下一刻就放開（剛剛還按著的話先放開，不然伺服器不會當成「按下」）
  press(b) { if (this.prev & b) { this.bits &= ~b; return false; } this.bits |= b; this.tap |= b; return true; }
  // 準心想指哪裡（分數大的蓋過小的）：角度、距離
  look2(a, d, p) { if (!this.want || p >= this.want.p) this.want = { a, d, p }; }
  turnTo(now) {
    // 手會抖：誤差慢慢飄，大約一兩度
    this.errV += (this.rnd() - 0.5) * 0.007 - this.errV * 0.12 - this.err * 0.02; this.err += this.errV;
    this.err = clamp(this.err, -0.06, 0.06);
    if (!this.want) return;
    const blind = this.look.hud.fb > 0 ? 4 : 1, diff = adiff(this.want.a + this.err * blind, this.aim);
    this.aim = adiff(this.aim + clamp(diff, -0.45, 0.45), 0);
    this.aimD += clamp(this.want.d - this.aimD, -60, 60);
  }
  get off() { return this.want ? Math.abs(adiff(this.want.a, this.aim)) : 9; }

  // ------------------------------------------------------------------ 看到的事
  // 自己的動作馬上知道（每一刻都看）
  ownNews(now) {
    const m = this.look.me; if (this.look.own.length) for (const e of this.look.own) {
      if (e[0] === 'sw') { this.swAt = now; this.swStep = e[3]; this.swW = e[2]; if (m.c.fickle) this.lastCd = this.paceOf(e[2]); }
      else if (e[0] === 'gsw') this.swAt = now;                                // V0.45：大劍開始舉
      else if (e[0] === 'shot') { this.shotAt = now; if (m.c.fickle) this.lastCd = this.paceOf(e[2]); }
      else if (e[0] === 'qsl') { this.swAt = -1e9; this.shotAt = -1e9; }      // 滑步取消收尾：滑完就能再出手
      else if (e[0] === 'cs') {
        const k = CH.skillByUid(m.c, e[5]); if (!k) continue;
        if (m.c.warplate && this.impCs(k, e, now)) continue;                     // V0.67：長驅直入的階段不一樣（mind-imperial.js）
        if (m.c.luster && this.lunarCs(k, e, now)) continue;                     // V0.66：月面騎士的三招階段不一樣（mind-lunar.js）
        if (e[2] === 1) { this.castAt[k.uid] = now; this.tm.offerAt = 0; this.myCd[k.cdUid] = now + k.cooldown; this.link(k, now); this.lockTo = Math.max(this.lockTo, now + (about(k).wind ? 0 : about(k).lock)); this.stats.casts++; }
        else if (e[2] === 2 || e[2] === 6 || e[2] === 4) { if (k.kind === 'dash' || k.kind === 'behead') this.lockTo = now + (k.recover || 0.15); this.memo['end' + k.uid] = now; }
      } else if (e[0] === 'fy') { if (e[2] === 1) this.lockTo = now + e[5]; }
      else if (e[0] === 'w') this.swapAt = now;
      else if (e[0] === 'lwk') this.wyrmPeek(e, now);                          // V0.63：皮行者看到掉在地上的龍鱗
      else if (e[0] === 'Khm') this.lunarHum(e, now);                          // V0.66：被月面騎士的瞄準線掃到了（那一聲低鳴只有自己聽得到）
      else if (e[0] === 'cvx') { if (e[2] && e[3] === 1) this.metPact[e[2]] = now - 20; }      // 這個人現在不能結盟：先不要再試
      else if (e[0] === 'utk') { const k = CH.skillsFor(m.c, WEAPONS[m.w].id, CH.setOfBits(m.c, m.bits))[e[3]]; if (k) this.myCd[k.cdUid] = now + e[4]; }      // 被道破封住的那一招
      else if (this.sc) { if (e[0] === 'hxn') this.sc.heard = now; else if (e[0] === 'hxf') this.sc.fired = now; }
    }
  }
  // 別人的事（過了反應時間才看得到）
  learn(now) {
    const L = this.look, m = L.me; if (L.hud.yu) this.packed(); this.bandLearn(now);
    for (let n = 0; n < L.events.length; n++) {
      const e = L.events[n], seen = L.times[n], f = this.foes.get(e[1]); if (this.tm.on) this.callLearn(e, now);
      switch (e[0]) {
        case 'shot': {
          if (e[1] === m.id || !f) break;
          const w = WEAPONS[e[2]], a = e[5], sp = w.bulletSpeed; if (!a || !sp) break;
          for (let i = 0; i + 1 < a.length; i += 2) this.bullets.set(a[i], { x: e[3], y: e[4], ux: Math.cos(a[i + 1]), uy: Math.sin(a[i + 1]), v: sp, t0: seen, max: e[7] || w.range, dmg: w.damage || (w.thread ? 12 : 0) });      // 盟約的線不會痛，但是不想被連到
          break;
        }
        case 'be': this.bullets.delete(e[1]); break;
        case 'die': this.fallen(e, now); break;
        case 'amd': this.teamAmend(e); break;
        case 'Ihb': case 'Ins': case 'Ilf': this.impNews(e, seen); break;      // V0.68.1：禁軍鎖血、逆鱗；有人被掀到半空
        case 'Kdz': this.lunarSaw(e, now); break;                              // V0.66：有人被強光照到
        case 'hit':
          this.tally(e); if (this.pb) this.pubHit(e, now); else if (this.tm.on) this.roleHit(e, now);
          { const F = this.foes.get(e[2]), W = WEAPONS[e[7]]; if (F && W && W.form && e[3] > 0) F.nine |= 1 << W.form.no; }
          if (e[1] === m.id) { if (e[2] !== m.id) { this.hurtAt = now; this.hurtBy = e[2]; } }
          else if (e[2] === m.id) { if (e[3] > 0) this.lastGive = now; this.lastHit[e[1]] = { t: now, at: seen, w: e[7], dmg: e[3] }; }
          break;
        case 'hl':
          if (e[2] === 1) this.spears.set(e[1], { o: e[1], x0: e[3], y0: e[4], x1: e[5], y1: e[6], t0: seen, t1: seen + e[7], out: true });
          else if (e[2] === 2) this.spears.set(e[1], { o: e[1], x0: e[3], y0: e[4], x1: e[3], y1: e[4], t0: seen, t1: seen, stay: true, back: seen + 3 });
          else if (e[2] >= 4) this.spears.delete(e[1]);
          break;
        case 'gb': if (e[1] !== m.id && e[2] === 1) this.comes(e[4], e[5], e[6], e[7], seen, e[8], HR * 2, 26, 44); break;
        case 'tg': if (e[1] !== m.id) this.warn(e, seen); break;
        case 'tww': if (L.map.trench) { this.falls(e[1], e[2], L.map.trench.mortar.r + 4, seen + e[3], 42); this.warState().until = Math.max(this.warState().until, now + 3); this.planAt = Math.min(this.planAt || 0, now); } break;      // V0.73：炮擊的紅圈
        case 'cx': if (e[1] === 1 && e[6] !== m.id && !this.ally(e[6])) this.falls(e[2], e[3], e[4], seen + e[5], 400); break;                          // 坍縮：圈裡的人直接倒下
        case 'xj': if (e[2] === 1 && e[1] !== m.id && !this.ally(e[1])) this.falls(e[4], e[5], e[6], seen + e[7], 45 * e[8]); break;      // 神父的審判：範圍畫在地上，一秒後三根釘
        case 'xr': if (e[2] === 1 && e[1] !== m.id && !this.ally(e[1])) this.falls(e[3], e[4], e[5], seen + e[6], 50); break;                // 他第二階段巨錘的光柱
        case 'wt': if (e[2] === 1 && e[1] !== m.id && !this.ally(e[1])) this.falls(e[4], e[5], TAIL.radius, seen + e[7], TAIL.damage); break;            // 巨尾的影子
        case 'cs':
          if (f && e[2] === 2 && f.nine) { const k = CH.skillByUid(f.t.c, e[5]); if (k && k.kind === 'furioso') f.nine = 0; }      // V0.43：放完要重新集九種
          // 他朝準心的方向衝過來、射過來（衝撞、飛吻…）：從他出手的地方沿著那條線，算得出什麼時候到
          if (e[2] === 5 && f && e[1] !== m.id) this.impFan(e, f, seen);          // V0.68.1：神龍抬首站定了——那個扇形半秒後吼
          if (e[1] === m.id || !f || e[2] !== 1) break;
          { const k = CH.skillByUid(f.t.c, e[5]), s = k && about(k); if (!s || s.shape !== 'line' || s.wind || !s.speed || !this.hostile(f.t)) break;
            const x = f.t.rush && f.t.rush.t === seen ? f.t.rush.x : f.t.x, y = f.t.rush && f.t.rush.t === seen ? f.t.rush.y : f.t.y;
            this.comes(x, y, x + Math.cos(f.t.aim) * s.max, y + Math.sin(f.t.aim) * s.max, seen + s.delay, s.speed, s.r, s.dmg + follow(f.open, k, spareCc(s, s.max * 0.5), f.arm, f.t.armless), 0); }
          break;
      }
    }
    if (this.bullets.size) for (const [id, b] of this.bullets) if ((now - b.t0) * b.v > b.max + 20) this.bullets.delete(id);
    if (this.spears.size) for (const [id, s] of this.spears) if (now > s.t1 + 6) this.spears.delete(id);
    if (this.dangers.length) this.dangers = this.dangers.filter((d) => now < d.until);
  }
  // 施法預警（Boss 和品牌經理的招式）：[‘tg’, 誰, 形狀 1 圓 2 扇 3 長條, x, y, a, b, 方向, 幾秒, 跟著誰]
  warn(e, t) {
    if (this.ally(e[1])) return;
    const end = t + e[8], d = danger(e[2] === 1 ? 'circle' : e[2] === 2 ? 'cone' : 'bar', e[3], e[4], end, end + (e[2] === 3 ? 0.6 : 0.25), 45);
    if (e[2] === 1) { d.r = e[5]; d.who = e[9] || 0; }
    else if (e[2] === 2) { d.r = e[5]; d.half = (e[6] || 90) * D2R / 2; d.ang = e[7]; }
    else { d.len = e[5]; d.w = (e[6] || 20) / 2; d.ang = e[7]; }
    this.dangers.push(d);
  }
  // 幾秒後會砸在 (x, y) 的一圈
  falls(x, y, r, at, dmg) { const d = danger('circle', x, y, at, at + 0.1, dmg); d.r = r; d.touch = 1; this.dangers.push(d); }
  // 沿著一條線過來的東西：從 (x, y) 到 (x1, y1)，t0 出發、每秒 v px
  comes(x, y, x1, y1, t0, v, r, dmg, splash) {
    const d = danger('line', x, y, t0, t0 + hyp(x1 - x, y1 - y) / v + 0.05, dmg); d.x1 = x1; d.y1 = y1; d.t0 = t0; d.v = v; d.r = r; d.splash = splash; this.dangers.push(d);
  }

  // ------------------------------------------------------------------ 自己
  self(now) {
    const L = this.look, m = L.me, h = L.hud, c = m.c, vf = c.fickle ? h.vf : null, a = armOf(c, vf && vf[0] >= 0 ? this.formAt(vf[0]) : m.w, m.bits, m.fl, m.lx, m.act, this.arm);
    if (vf && c.grace && vf[3] > 0) { const n = vf[3], G = c.grace; a.dmg = (a.dmg + n * G.damage) * (1 + Math.min(1, n * G.crit) * (CFG.CRIT_MULT - 1)); a.cd = Math.max(c.fickle.minGap, a.cd / (1 + n * G.haste)); a.dps = a.dmg / a.cd; a.R = (a.gun ? a.R : a.R - HR) * (1 + n * G.range) + (a.gun ? 0 : HR); }      // 加護：自己知道有幾層
    this.hpf = m.hp / m.max; this.set = CH.setOfBits(c, m.bits); this.st = h.st;
    const eq = this.eq.moveMult / (CH.mods(c.id).moveMult || 1);      // 裝備的部分（角色自己的已經算在 armOf 裡）
    this.spd = CFG.BASE_SPEED * a.move * eq * (h.cm || 1) * (WEAPONS[m.w].moveMult || 1);
    const sw = ((m.fl & FL.SWING) !== 0 || m.act === ACT.HEFT || m.act === ACT.CLEAVE) && !a.gun;
    this.slowT = 0; this.slowK = 1;
    if (sw && !a.bash) { this.slowT = Math.max(0.05, this.swAt + a.wu + (a.w.active || 0.08) + 0.03 - now); this.slowK = a.w.swingMoveMult || 1; }
    if (m.fl & FL.FLINCH) { this.slowT = Math.max(this.slowT, 0.08); this.slowK *= CFG.FLINCH_MULT; }
    this.canRun = !(sw && a.w.swingMoveMult < 1) && !a.bash && !(m.fl & FL.FLINCH);
    this.wind = null;
    if (m.act === ACT.CHAR_WIND || m.act === ACT.HARAE) {
      const k = CH.skillByUid(c, h.cfu); if (k) { this.wind = k; this.slowT = h.cf; this.slowK = k.chargeMoveMult || 0.5; this.canRun = false; }
    }
    if (m.act === ACT.KEEN || m.act === ACT.WAIL) { const k = CH.skillOfKind(c, m.act === ACT.KEEN && this.set ? 'stillsong' : 'keening'); if (k) { if (m.act === ACT.KEEN) this.wind = k; this.slowT = Math.max(0.1, h.bn ? h.bn[4] : 0.5); this.slowK = m.act === ACT.WAIL && k.endless ? k.endless.moveMult : k.chargeMoveMult; this.canRun = false; } }      // V0.51
    if (m.fl & FL.BLOCK && a.w.braceMoveMult && !a.bash) { this.slowT = Math.max(this.slowT, 0.1); this.slowK = Math.min(this.slowK, a.w.braceMoveMult); }
    this.rooted = (m.act >= ACT.RISE && m.act <= ACT.DACAPO) || (m.fl & (FL.STUN | FL.DOWN)) !== 0 || STUCK_ACTS.has(m.act) || CH.nailedOfBits(m.bits) || CH.pinOfBits(m.bits);
    this.helpless = (m.fl & (FL.STUN | FL.DOWN)) !== 0 || m.act === ACT.LURE || CH.pinOfBits(m.bits);
    this.mounted = CH.mountedOfBits(m.bits);
    this.muted = (m.fl & (FL.MUTE | FL.FEAR)) !== 0 || CH.nailedOfBits(m.bits) || CH.lureOf(m.lx).envied && h.mu > 0;
    this.busy = this.helpless || now < this.lockTo || !!this.wind || STUCK_ACTS.has(m.act) || m.act === ACT.HEFT || m.act === ACT.CLEAVE || m.act === ACT.HOIST || m.act === ACT.BURY;
    this.atkAt = vf ? Math.max(this.shotAt, this.swAt) + this.lastCd : (a.gun ? this.shotAt : this.swAt) + a.cd;             // 下一次出得了手是什麼時候
    { const n = this.heftNeed(m); this.keep = n; if (n > this.st) this.atkAt = Math.max(this.atkAt, now + (n - this.st) / (CFG.STAMINA_REGEN * (this.eq.regenMult || 1))); }      // V0.49.1：大劍要體力，不夠就要等回復
    if (c.wyrm) this.atkAt = this.wyrmAtkAt(a);                             // V0.63：兩把武器的冷卻各算各的
    if (now < this.swapAt + 0.3) this.atkAt = Math.max(this.atkAt, this.swapAt + 0.3);
    this.unarmed = !!(c.hunger || CH.skillOfKind(c, 'hurl') || CH.skillOfKind(c, 'javelin')) && this.spears.has(m.id) && !a.bash || !!a.w.inert;      // inert：V0.68，沒有普攻
    // 現在按得下去的技能
    const ks = CH.skillsFor(c, a.w.id, this.set); this.ready = [];
    for (let i = 0; i < 3; i++) {
      let k = ks[i]; if (!k) continue; if (c.domain) k = CH.evolveOf(c, k, CH.domainOfBits(c, m.bits));
      if (h.cds[i] === 0 && usable(c, k, m.bits, m.lx, h.wr && h.wr[0] > 0) && (k.kind !== 'bloodnight' || h.bl >= k.cost) && (k.kind !== 'transfuse' || h.bl >= k.minCost) && (k.kind !== 'vow' || h.ob >= k.cost) && (k.kind !== 'furioso' || this.nineLeft() === 0)) this.ready.push(k);
    }
    if (c.pact && c.pact.unlock && h.pt && h.pt[0] < 2) this.ready.length = 0;      // 契約還沒解除：技能鎖著
    if (c.ult && CH.ultUnlocked(c, m.bits) && h.uc === 0) this.ready.push(c.ult);
    if (c.covenant && h.fn && h.fn[4] > 0 && h.fn[3] === 0 && !L.pact) this.ready.push(c.covenant);
    if (c.mount && h.mt && h.mt[1] === 0 && !this.mounted) this.ready.push(c.mount);
    this.mine.length = 0;                                               // 貼身才打得到的技能：走位的時候會想靠過去
    if (!this.muted) for (const k of this.ready) { const s = about(k); if ((s.shape === 'cone' || s.shape === 'lock' || s.shape === 'self') && s.max < 60 && s.dmg > 0) this.mine.push({ R: s.max - 6, dmg: s.dmg, rdy: Math.max(0, this.lockTo - now) }); }
    { const o = auraOf(c, m.act, m.lx); this.auraR = o ? o.r - 8 : 0; this.auraV = o ? o.dps * 0.8 : 0; }
    this.fly = c.flight && h.fc === 0 && (!c.passive || h.bl >= Math.max(c.flight.need, c.flight.cost)) ? c.flight : null;
    // 對手眼中的我：0.1 ~ 0.27 秒前的速度（他預判時用的就是這個）
    if (L.due) { this.hx.push(m.x); this.hy.push(m.y); if (this.hx.length > 4) { this.hx.shift(); this.hy.shift(); } }
    const n = this.hx.length; if (n >= 4) { this.ovx = (this.hx[2] - this.hx[0]) / (2 * STEP); this.ovy = (this.hy[2] - this.hy[0]) / (2 * STEP); } else { this.ovx = 0; this.ovy = 0; }
    if (c.warplate) this.impSelf();                                      // V0.67：蓄力中走得慢、衝鋒中不能動；牢不可破中的盾擊、暴怒的攻速
    if (c.luster) this.lunarSelf();                                      // V0.66：舉槍瞄準中走得慢；騰空、連擊中不能動
  }
  // V0.43（魅影）：第 no 種武器的代號；出手之後要等多久；九種裡還有幾種沒命中過
  formAt(no) { const c = this.look.me.c, w = WEAPONS[weaponConfig.index[c.weapons[0]]]; return weaponConfig.index[w.fickle[no]]; }
  paceOf(i) { const w = this.lastForm = WEAPONS[i], m = this.look.me, c = m.c, S = CH.lureOf(m.lx), vf = this.look.hud.vf, u = S.unbind && CH.skillOfKind(c, 'unbind'); return w ? Math.max(c.fickle.minGap, w.cooldown / ((S.scar ? 1 + c.mask.haste : 1) * (u ? 1 + u.haste : 1) * (vf ? 1 + vf[3] * c.grace.haste : 1))) : 0.5; }
  nineLeft() { const vf = this.look.hud.vf; if (!vf) return 9; let n = 9; for (let b = vf[1]; b; b &= b - 1) n--; return n; }
  // 吸血鬼：血宴到過「杯中滿溢」了沒（開幕、硬血長矛都開了）
  full() { const c = this.look.me.c; return !!c.ult && CH.ultUnlocked(c, this.look.me.bits); }
  has(kind) { for (const k of this.ready) if (k.kind === kind) return k; return null; }
  // 我這一招還要多久（不在手上的武器、另一套技能組的也算得出來：自己放過什麼自己記得）
  mineCd(kind) { const k = CH.skillOfKind(this.look.me.c, kind); if (!k) return 99; const cu = this.look.hud.cdu; if (cu && cu[k.cdUid] !== undefined) return cu[k.cdUid]; for (const r of this.ready) if (r === k) return 0; return Math.max(0, (this.myCd[k.cdUid] || 0) - this.look.now); }

  // ------------------------------------------------------------------ 對手
  ally(id) { const t = this.look.tracks.get(id), k = this.look.pact; return id === this.look.id || (!!k && k.id === id) || (!!t && !this.hostile(t)); }
  hostile(t) {
    if (this.tm && this.tm.fake[t.id] && this.tm.on) return true;      // V0.38：走路沒聲音、問了又不回答的「隊友」
    const m = this.look.me, md = this.look.mode, me = this.look.roster[m.id];
    if (t.lord && t.lord === m.id) return false;
    if (this.look.pact && (t.id === this.look.pact.id || (t.lord && t.lord === this.look.pact.id))) return false;      // V0.33：盟約——他和他的召喚物這段時間是隊友
    if (me && me.lord && (t.id === me.lord || t.lord === me.lord)) return false;
    if (md.teams || t.team >= 0 && m.team >= 0) return t.team !== m.team;
    if (md.coop) return t.npc || (t.lord > 0 && !!this.look.roster[t.lord] && this.look.roster[t.lord].npc);
    return true;
  }

  // again = 中間那一刻：畫面沒有新的，只把附近的人往前推一刻
  scan(now, again) {
    const L = this.look, m = L.me, G = gapsOf(L.map);
    if (again) { for (const f of this.near) this.foeNow(f, f.t, now, m, L, L.map, G); if (this.near.length > 1) this.near.sort(byD); return; }
    this.near.length = 0; this.rings.length = 0;
    // 立起來的結界：我在裡面還是外面。敵方的結界進不去也出不來，撞上去會受傷、被彈回來
    for (const h of L.haz) if (h.k === 'ward' && h.up && !h.mine && h.until > now) this.rings.push({ x: h.x, y: h.y, r: h.r, in: hyp(m.x - h.x, m.y - h.y) < h.r, until: h.until, hp: h.hp });
    for (const id of this.foes.keys()) if (!L.tracks.has(id)) this.foes.delete(id);
    for (const t of L.tracks.values()) {
      if (!this.hostile(t) || !t.c) { this.foes.delete(t.id); continue; }
      let f = this.foes.get(t.id); if (!f) { f = new Foe(t); this.foes.set(t.id, f); }
      if (this.foeNow(f, t, now, m, L, L.map, G) && f.d < 420) this.near.push(f);
    }
    if (this.near.length > 1) { this.near.sort(byD); if (this.near.length > 5) this.near.length = 5; }
  }

  // 這個人現在大概在哪裡、好不好預判、還有多久動不了。太久沒看到就回傳 false
  foeNow(f, t, now, m, L, map, G) {
    f.t = t; f.seen = t.seen; const age = now - t.t;
    f.on = t.alive && age < MEMORY;
    if (!f.on) { f.near.length = f.line.length = 0; return false; }
    // 往前推到「我的動作生效的那一刻」。被打飛的速度會很快衰減，不能照直線推
    const lead = Math.min(age + DT, t.seen ? 0.3 : 0.5), slide = (t.fl & (FL.STUN | FL.FLINCH)) ? (1 - Math.exp(-CFG.KNOCKBACK_DECAY * lead)) / CFG.KNOCKBACK_DECAY : lead;
    // 走路只有八個方向，往斜的地方走是兩個方向輪流：看最近 0.2 秒平均往哪裡走才準。突然掉頭的話馬上改用現在的
    if (t.seen && t.t !== f.ht) { f.ht = t.t; f.hx.push(t.x); f.hy.push(t.y); f.hv.push(t.t); if (f.hx.length > 4) { f.hx.shift(); f.hy.shift(); f.hv.shift(); } }
    f.vx = t.vx; f.vy = t.vy;
    { const n = f.hx.length - 1, dt = n > 0 ? f.hv[n] - f.hv[0] : 0; if (dt > 0.1 && dt < 0.3 && !(t.fl & (FL.STUN | FL.FLINCH | FL.DASH))) { const ax = (f.hx[n] - f.hx[0]) / dt, ay = (f.hy[n] - f.hy[0]) / dt, av = hyp(ax, ay), iv = hyp(t.vx, t.vy); if (av > 25 && iv > 25 && (ax * t.vx + ay * t.vy) / (av * iv) > 0.7) { f.vx = ax; f.vy = ay; } } }
    if (t.c.slide) {                                                      // V0.43：剛滑完的那一刻，量到的速度還是滑步的速度，不能照那個推
      if (t.fl & FL.DASH) { f.hx.length = 0; f.hy.length = 0; f.hv.length = 0; } else { const v = hyp(f.vx, f.vy), top = f.sp * 1.3; if (v > top) { f.vx *= top / v; f.vy *= top / v; } }
    }
    let gx = f.vx * slide, gy = f.vy * slide; f.wake = false;
    if (t.fl & (FL.STUN | FL.DOWN)) { f.vx = 0; f.vy = 0; f.wake = true; }      // 被打飛的速度不是他自己要走的方向；醒來之後多半會朝我過來
    if ((t.fl & FL.DASH) && t.rush && now - t.rush.t < 1) {                 // 衝刺有固定的距離，衝完就停
      const run = hyp(t.x - t.rush.x, t.y - t.rush.y), v = hyp(t.vx, t.vy) || 1, to = hyp(t.x - m.x, t.y - m.y), hit = t.rush.k.pierce === false && ((m.x - t.x) * t.vx + (m.y - t.y) * t.vy) > 0.93 * to * v ? Math.max(0, to - 12) : 1e9, go = Math.max(0, Math.min(t.rush.k.speed * lead, t.rush.k.distance - run, hit)); gx = t.vx / v * go; gy = t.vy / v * go;
    }
    let q = glide(map, G, t.x, t.y, gx * 0.5, gy * 0.5); q = glide(map, G, q.x, q.y, gx * 0.5, gy * 0.5); f.x = q.x; f.y = q.y;
    f.rush = null;
    if ((t.fl & FL.DASH) && t.rush && now - t.rush.t < 1) {                 // 衝刺的終點看得出來：停在哪裡、還要幾秒、停下來之後收招多久
      const k = t.rush.k, a = hyp(t.vx, t.vy) > 60 ? Math.atan2(t.vy, t.vx) : t.aim, run = hyp(f.x - t.rush.x, f.y - t.rush.y), left = Math.max(0, k.distance - run), n = Math.ceil(left / 12); let x = f.x, y = f.y;
      for (let i = 0; i < n; i++) { q = glide(map, G, x, y, Math.cos(a) * left / n, Math.sin(a) * left / n); if (hyp(q.x - x, q.y - y) < left / n * 0.4) break; x = q.x; y = q.y; if (k.pierce === false && hyp(x - m.x, y - m.y) < 14) break; }      // 不貫穿的：撞到我就停在我面前
      f.rush = { x, y, t: left / k.speed, to: left / k.speed + (k.recover || 0.1), d: hyp(x - m.x, y - m.y), a: Math.atan2(y - m.y, x - m.x) };
    }
    f.part = 0; if (t.body && t.seen) this.wyrmPart(f, t, m, map, G);      // V0.63：拖著長身體的——打離我最近、看得到的那一節（f.x、f.y 換成那一節；頭在 f.wx、f.wy）
    const dx = f.x - m.x, dy = f.y - m.y; f.d = hyp(dx, dy); f.ang = Math.atan2(dy, dx);
    if (f.d < 130 || (this.thoughts + f.id) % 2 === 0 || now - f.losT > 0.15) { f.los = clearLine(map, G, m.x, m.y, f.x, f.y); f.clear = f.los && f.d < 330 && (G.at((m.x + f.x) / 2, (m.y + f.y) / 2) > f.d / 2 + PR || segClear(map, m.x, m.y, f.x, f.y, PR - 0.5)); f.losT = now; }      // clear：兩個人之間走得過去，不會卡到牆角
    f.cage = null; for (const h of L.haz) if (h.k === 'ward' && h.up && h.mine && h.until > now && hyp(f.x - h.x, f.y - h.y) < h.r) f.cage = h;      // 被關在我（或隊友）的結界裡
    f.ring = null; for (const r of this.rings) if ((hyp(f.x - r.x, f.y - r.y) < r.r) !== r.in) f.ring = r;      // 我和他中間隔著一圈結界
    { const s = CH.lureOf(t.lx).scar; if (s !== f.scar) { f.scar = s; if (s && now - t.since > 0.5) f.scarT = now; } }
    f.hp = Math.max(1, t.hp); f.hpe = f.hp + (t.arm > 0 ? Math.min(t.arm, f.hp) : (t.arm === 0 && this.lastHit[t.id] ? 0 : 14));      // 沒打過的人假設穿著輕甲
    if (this.arm && this.arm.w.heft && this.arm.w.heft.armor) f.hpe = f.hp;                          // V0.48.1：我的大劍無視護甲
    if (t.c.hunger) f.hpe /= CH.hungerMods(t.c.hunger, CH.hungerOfBits(t.c, t.bits)).takenMult;      // V0.44：第 3 級起的溫迪戈少受三成傷害
    if (t.c.plating && !Book.magicArm(m)) f.hpe /= 1 - t.c.plating.taken;      // V0.47.1：重甲——我手上的不是法術就少痛四成
    if (t.c.dragonkin) f.hpe = this.wyrmHpe(f, t);                       // V0.63：類龍種少受三成、龍鱗還在少受六成，龍鱗先扣
    if (t.jd > 0) f.hpe = (f.hpe + t.jd) / 0.85;                         // V0.68：如意寶珠——先扣它，而且少受一成五
    if (t.lar) f.hpe += t.lar;                                           // V0.54：半邊面具還擋得掉多少（自己估的）
    if (L.pods.length) f.hpe += this.podHp(f.id);                        // V0.47：站在指揮台上的人，要先打掉台子
    f.val = Math.min(f.hpe, 160);                     // 算「打掉他幾成的命」用的：Boss、喪屍王這種血很多的，打一下一樣值得
    const v = hyp(t.vx, t.vy);
    // 他好不好預判：把 0.25 秒前猜的位置拿來對答案
    if (t.seen && t.t !== f.lt) {
      if (t.t - f.lt > 0.8) f.pop = now;                                   // 剛剛才冒出來（一陣子沒看到了）
      f.lt = t.t; const g = f.guess;
      while (g.length && g[0].t <= t.t + 0.01) { const q0 = g.shift(); if (t.t - q0.t < 0.05) { f.okN = f.okN * 0.93 + (hyp(q0.x - t.x, q0.y - t.y) < 10 ? 1 : 0); f.okT = f.okT * 0.93 + 1; } }
      if (t.fl & (FL.STUN | FL.DOWN | FL.DASH | FL.GRAB | FL.FLINCH)) g.length = 0;
      else if (v > 20) g.push({ t: t.t + 0.25, x: t.x + f.vx * 0.25, y: t.y + f.vy * 0.25 });
    }
    // 他還有多久動不了（被打暈、站著蓄力、連斬…）
    f.still = this.stillFor(t, now);
    if (now - f.sigT > 0.25 || f.w0 !== t.w || f.lx0 !== t.lx || f.fl0 !== (t.fl & (FL.EMPOWER | FL.FRENZY | FL.ONSLAUGHT)) || f.act0 !== t.act) this.arms(f, now);
    const fv = hyp(f.vx, f.vy), radial = fv > 1 ? -(f.vx * dx + f.vy * dy) / (fv * (f.d || 1)) : 0;
    // 他自己想往哪裡走：剛被打到、正在往後彈的那一下不是他的意思。push = 最近一兩秒他多常朝著我走過來（0 ~ 1）
    if (t.fl & (FL.FLINCH | FL.STUN | FL.DOWN | FL.DASH)) f.kbT = now; const own = now - f.kbT > 0.12;
    if (t.seen && own) f.push += ((v > 30 ? clamp(0.5 + radial * 0.6, 0, 1) : 0.5) - f.push) * (1 - Math.exp(-Math.min(0.3, now - f.pushT) / 0.7)); f.pushT = now;
    f.chase = radial > 0.8 && v > 40; f.away = radial < -0.6 && v > 40 && own; f.v = f.wake ? 0 : v;
    f.ready = Math.max(0, (f.arm.w.fickle ? Math.max(t.shotT, t.swT) + f.arm.cd : (f.arm.gun ? t.shotT : t.swT) + f.arm.cd) - now);
    f.blind = !(t.fl & (FL.STUN | FL.DOWN)) && Math.abs(adiff(t.aim, f.ang + Math.PI)) > 1.3;      // 他現在沒有朝著我
    return true;
  }

  stillFor(t, now) {
    let s = 0;
    if (t.fl & (FL.STUN | FL.DOWN)) s = Math.max(0.15, t.stunTo - now);
    else if (t.stunTo > now) s = t.stunTo - now;
    if (t.act === ACT.BEHEAD) { const k = CH.skillOfKind(t.c, 'behead'); s = Math.max(s, (t.act0[ACT.BEHEAD] || now) + (k ? k.total + k.recover : 0.6) - now); }
    else if (t.act === ACT.SANZEN) { const k = CH.skillOfKind(t.c, 'sanzen'); s = Math.max(s, (t.act0[ACT.SANZEN] || now) + (k ? k.total : 5) - now); }
    else if (t.act === ACT.SPENT) s = Math.max(s, (t.act0[ACT.SPENT] || now) + (Mind.hefty(t.c) ? Mind.hefty(t.c).heft.recover : 0.5) - now, 0.1);      // V0.49.1：大劍揮完站著不能動
    else if (t.act === ACT.OPENING || t.act === ACT.GNAW || t.act === ACT.FEED || t.act === ACT.HEXAIM || t.act === ACT.HEXCAST || t.act === ACT.HEXSKILL || t.act === ACT.SKID) s = Math.max(s, 0.4);
    if (CH.nailedOfBits(t.bits) || CH.pinOfBits(t.bits)) s = Math.max(s, 0.5);
    if (t.act === ACT.LURE && !CH.lureOf(t.lx).flee) s = Math.max(s, t.lureTo - now, 0.12);      // 被魅惑：不能操作，慢慢往魅魔走
    return Math.max(0, s);
  }

  // 這個對手身上有哪些威脅：貼身的（near）、直線飛過來的（line）。冷卻是照看過的推算；沒看過就當作好了
  arms(f, now) {
    const t = f.t, c = t.c, a = armOf(c, t.w, t.bits, t.fl, t.lx, t.act, f.arm);
    f.sigT = now; f.w0 = t.w; f.lx0 = t.lx; f.fl0 = t.fl & (FL.EMPOWER | FL.FRENZY | FL.ONSLAUGHT); f.act0 = t.act;
    f.sp = CFG.BASE_SPEED * a.move; f.near.length = 0; f.line.length = 0; f.burst = 0;
    const riding = CH.mountedOfBits(t.bits);
    if (!riding && !(t.armless && !a.bash)) {
      if (a.gun) { if (!a.circle) { const n = threat(a.R, a.dps * 0.5); n.gun = true; n.speed = a.speed; n.r = HR; n.lead = 0.7; f.line.push(n); } }
      else if (!a.w.tail) { const n = threat(a.R, a.dmg); n.wu = a.wu; n.act = a.act; n.cd = a.cd; n.use = 0.95; n.guard = true; n.firm = !!a.w.heft; n.bury = a.bury > 0; f.near.push(n); }      // 巨尾是從地底砸下來的：看影子躲（learn 的 wt）
    }
    if (c.wyrm && f.near.length) this.wyrmArms(f, a, now);                   // V0.63：下一下輪到尾掃的話，搆得到的距離和傷害不一樣
    if (t.act === ACT.BEHEAD) { const k = CH.skillOfKind(c, 'behead'); if (k) { const T = [], t0 = t.act0[ACT.BEHEAD] || now; for (let i = 0; i < k.hits; i++) T.push([t0 + k.first + i * k.interval + (i === k.hits - 1 ? k.finishDelay : 0), i === k.hits - 1 ? k.finishDamage : k.damage]); const n = threat(k.range + HR + 3, k.damage); n.cone = k.arc * D2R / 2 + 0.12; n.ang = t.aim; n.beats = T; f.near.push(n); } }
    if (riding && c.mount) { const n = threat(c.mount.ramRadius + HR, c.mount.ramDamage + 8); n.cd = c.mount.ramEvery; n.ram = true; f.near.push(n); }
    // 正在蓄力：時間到就會放出來，看得到、算得出什麼時候
    f.wind = null;
    if ((t.act === ACT.CHAR_WIND || t.act === ACT.HARAE || t.act === ACT.KEEN) && t.wind) {
      const k = t.wind.k, s = about(k, a.hun), at = t.wind.t + (k.charge || s.delay); f.wind = { k, s, at };
      if (s.shape === 'line') { const n = threat(s.max, s.hit || k.damage || s.dmg); n.speed = s.speed; n.r = s.r; n.at = at; n.lead = 0.5; n.splash = s.splash; n.sd = s.sd || k.blastDamage || 0; n.cc = s.cc; f.line.push(n); }
    }
    f.aura = auraOf(c, t.act, t.lx);
    const all = c.allSkills || []; f.open = [];
    for (const k of all) if (k && !k.evolved && usable(c, k, t.bits, t.lx, t.skin) && !(k.weapon && k.weapon !== a.w.id) && !(c.sets && k.set >= 0 && k.set !== CH.setOfBits(c, t.bits)) && !(t.armless && (k.kind === 'hurl' || k.kind === 'javelin' || k.kind === 'onrush')) && this.foeCd(f, k, now) < 0.7) f.open.push(k);
    for (const k of all) {
      if (!k || k.evolved || !usable(c, k, t.bits, t.lx, t.skin)) continue;
      if (k.weapon && k.weapon !== a.w.id) continue;                                    // 另一把武器的技能：換武器要時間，先不算
      if (c.sets && k.set !== undefined && k.set >= 0 && k.set !== CH.setOfBits(c, t.bits)) continue;
      if (t.armless && (k.kind === 'hurl' || k.kind === 'javelin' || k.kind === 'onrush')) continue;
      if (k.kind === 'furioso') { let n = 0; for (let b = f.nine; b; b &= b - 1) n++; if (n < 7) continue; }      // 看過他用七種以上打中人：差不多集齊了
      const s = about(k, a.hun);
      if (!(s.dmg > 0 || s.cc > 0)) continue;
      const left = this.foeCd(f, k, now); if (left < 2.5) f.burst += s.dmg;
      if (s.shape === 'cone' || (s.shape === 'self' && s.r < 160 && !s.wind) || (s.shape === 'lock' && (s.max < 60 || (this.stance && this.rivalOf(t))))) { const n = threat(s.max, s.dmg + follow(f.open, k, spareCc(s, s.max * 0.6), a, t.armless)); n.wu = s.delay || 0.05; n.time = s.shape === 'cone' ? s.time : 0; n.cd = k.cooldown; n.k = k; n.use = 0.6; f.near.push(n); }
      else if (s.shape === 'line') { const n = threat(s.max, s.dmg + follow(f.open, k, spareCc(s, s.max * 0.5), a, t.armless)); n.speed = s.speed; n.r = s.r; n.use = s.wind ? 0 : 0.7; n.k = k; n.delay = s.wind ? 0 : s.delay; n.lead = 0.3; n.rush = s.rush; n.splash = s.splash; n.sd = s.splash ? s.dmg * 0.7 : 0; f.line.push(n); }
      else if (s.shape === 'spot' && s.delay < 0.6 && s.dmg >= 60 && this.stance && this.rivalOf(t)) { const n = threat(s.max, 400); n.spot = true; n.r = s.r; n.k = k; n.delay = s.delay; n.use = 0.8; f.line.push(n); }      // 隔空一抓就沒命的（坍縮）
    }
  }
  // 他這一招還要幾秒才好（只照看過的推算）
  foeCd(f, k, now) { let at = f.t.casts[k.cdUid]; const q = this.tm.told[f.id]; if (q && q[k.cdUid] > (at === undefined ? -1e9 : at)) at = q[k.cdUid];      // 隊友說看到他交掉了
    return at === undefined ? 0 : Math.max(0, at + k.cooldown - (now === undefined ? this.look.now : now)); }
  // 他還要幾秒才有辦法把我打暈（衝撞、飛戟、飛吻…）。99 = 沒有這種招
  stunner(f) { let b = 99; for (const n of f.line) if (n.k && about(n.k).cc > 0.3) b = Math.min(b, Math.max(this.foeCd(f, n.k), f.still)); for (const n of f.near) if (n.k && about(n.k).cc > 0.3) b = Math.min(b, Math.max(this.foeCd(f, n.k), f.still)); return b; }
  foeCdOf(f, kind) { const k = CH.skillOfKind(f.t.c, kind); return k ? this.foeCd(f, k) : 99; }

  // ------------------------------------------------------------------ 打不打得中
  // 沿著準心出去的東西：dly = 按下去之後幾秒才出手、sp 飛行速度、r 命中半徑
  pLine(f, sp, r, dly) {
    if (f.rush) { const T = (dly || 0) + (sp ? f.rush.d / sp : 0); return T < f.rush.t ? 0.45 : clamp(0.95 - Math.max(0, T - f.rush.to - 0.05) * f.sp / r * 0.5, 0, 1); }      // 他正在衝：瞄他會停下來的地方；路上相撞等於丟銅板
    const fly = (dly || 0) + (sp ? f.d / sp : 0), free = Math.max(0, fly + 0.1 - f.still), lat = Math.max(f.v, f.sp * 0.6) * free, slack = Math.max(1, r - 2.5);
    if (lat <= slack) return 1;
    let keep = Math.exp(-f.turn * free);
    if (f.chase && f.clear) keep = Math.max(keep, 0.86 - free * 0.15);                 // 直直朝我衝過來的人，一直都在這條線上
    else if (!f.clear) keep *= 0.55;                                                   // 正在繞牆角：接下來一定會轉彎
    return clamp(keep * (f.seen ? 0.95 : 0.4) + (1 - keep) * Math.min(1, slack / lat) * 0.6, 0, 1);
  }
  pSpot(f, R, dly) {
    const free = Math.max(0, (dly || 0) + 0.05 - f.still), run = Math.max(f.v, f.sp * 0.8) * free, slack = Math.max(1, R - 6);
    if (run <= slack * 0.5) return 1;
    const keep = Math.exp(-f.turn * free);
    return clamp(keep * 0.95 + (1 - keep) * Math.min(1, slack / run) * 0.8, 0, 1) * (dly > 0.8 ? 0.7 : 1);
  }
  pSelf(f, R, dly) {
    const free = Math.max(0, (dly || 0) + 0.05 - f.still), run = f.sp * 1.3 * free;
    if (f.d + run < R - 2) return 1;
    if (f.cage && f.cage.until - this.look.now > dly) {                                  // 他跑不出結界：看他在圈裡跑得到的地方有幾成打得到
      const m = this.look.me, c = f.cage, e = c.r - 6; let n = 0;
      for (let i = 0; i < 9; i++) { const dx = f.x + DX[i] * run * 0.8 - c.x, dy = f.y + DY[i] * run * 0.8 - c.y, q = Math.min(1, e / (hyp(dx, dy) || 1)); if (hyp(c.x + dx * q - m.x, c.y + dy * q - m.y) < R) n++; }
      return 0.95 * n / 9;
    }
    if (f.d > R) return 0;
    return clamp((R - f.d) / Math.max(8, run), 0, 1) * 0.9;
  }
  // 幾秒之後他大概在哪裡。直直朝我來的人會一直修正方向，所以看的是「他到我」那條線，不是他這一刻的速度（只有八個方向，走斜的時候會左右擺）
  where(f, t, o) {
    const k = Math.max(0, t - f.still), map = this.look.map, m = this.look.me; o = o || OUT; let dx, dy;
    if (f.rush) { const q = f.rush.t > 0 ? Math.min(1, t / f.rush.t) : 1; o.x = f.x + (f.rush.x - f.x) * q; o.y = f.y + (f.rush.y - f.y) * q; return o; }
    if (f.chase) { const go = Math.min(f.v * k, Math.max(0, f.d - 14)); dx = -Math.cos(f.ang) * go; dy = -Math.sin(f.ang) * go; } else { dx = f.vx * k; dy = f.vy * k; }
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 10)); let x = f.x, y = f.y;
    const G = gapsOf(map); if (G.at(x, y) > Math.abs(dx) + Math.abs(dy) + PR) { o.x = x + dx; o.y = y + dy; return o; }
    for (let i = 0; i < n; i++) { const q = glide(map, G, x, y, dx / n, dy / n); x = q.x; y = q.y; }
    o.x = x; o.y = y; return o;
  }
  // 他還有幾秒沒辦法放技能（動不了、或揮到一半）
  cantCast(f, now) { return Math.max(f.still, (f.t.fl & FL.SWING) && !f.arm.gun ? f.t.swT + f.arm.wu + f.arm.act + 0.03 - now : f.t.act === ACT.BURY ? this.maulLeft(f, now) : 0); }
  // 他正在連斬、連打（每一刀什麼時候到都看得出來）：還有幾刀的傷害沒砍完
  beating(f, now) { let sum = 0; for (const n of f.near) if (n.beats) for (const b of n.beats) if (b[0] > now + 0.03) sum += b[1]; return sum; }
  // 沒有無敵、選得到的人
  hittable(f) { return !(this.stance && this.mercy(f)) && !(f.t.fl & FL.INVULN) && f.t.act !== ACT.BAT && f.t.act !== ACT.AIR && f.t.act !== ACT.WRATH && f.t.act !== ACT.ASSAULT && f.t.act !== ACT.VAULT && f.t.act !== ACT.TOSSED; }
}

Mind.armOf = armOf; Mind.usable = usable; Mind.spacious = spacious; Mind.Foe = Foe;
module.exports = { Mind, BEAT, STEP, danger, hyp, armOf, usable, spacious, gapsOf, clearLine, glide, drift, spareCc, follow, clamp, adiff, S, SH, PX, PY, FD, DX, DY, DB, SLOT };
require('./mind-flag.js'); require('./mind-ruyi.js'); require('./mind-imperial.js'); require('./mind-minilove.js'); require('./mind-lunar.js'); require('./mind-wyrm.js'); require('./mind-hound.js'); require('./mind-rose.js'); require('./mind-ruin.js'); require('./mind-tokyo.js'); require('./mind-trench.js'); require('./mind-band.js'); require('./mind-act.js'); require('./mind-link.js'); require('./mind-duel.js'); require('./mind-move.js'); require('./mind-wits.js'); require('./mind-kit.js'); require('./mind-toss.js'); require('./mind-maul.js'); require('./mind-moth.js'); require('./mind-mode.js'); require('./mind-scope.js'); require('./mind-fate.js'); require('./mind-rival.js'); require('./mind-chain.js'); require('./mind-talk.js'); require('./mind-call.js'); require('./mind-play.js'); require('./mind-order.js'); require('./mind-pub.js'); require('./mind-heft.js'); require('./mind-lead.js'); require('./mind-role.js'); require('./mind-man.js'); require('./mind-trait.js'); require('./mind-foil.js'); require('./mind-reason.js'); require('./mind-opera.js');      // 其他的方法（出手、走位）裝到 Mind.prototype 上
