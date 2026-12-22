'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本模式（伺服器這一側的引擎）
 *
 * 一部劇本 = 一張專用的地圖（shared/pass.js）＋ 一份演出（server/story-winter.js：角色、場景、台詞）。
 * 這個檔案只有「怎麼演」的工具，不寫任何一部劇本的內容：
 *   流程   用 generator 一段一段寫（run）：yield 秒數 = 等幾秒、yield 函式 = 等到它回傳 true、yield 另一段的把手 = 等那一段演完、yield* = 接著演。
 *   演員   守軍是 addPlayer(…, { npc }) 加進來的玩家（p.zb = 1），沒有操作，位置由這裡沿著路線帶著走（walk）。
 *   玩家   每個人各自一份狀態 p.sy：面板、任務、台詞、文件、黑幕、鎖不鎖移動、開放哪些按鍵。改的時候第一個參數（to）說要改誰的。
 *   互動   prop() 登記一個可以按 F 的地方；room.onUse → use()。畫面上點的東西（台詞往下、關文件…）走 say()（訊息 'y'）。
 * room.js 只有接點（找「V0.13」），規則都在這裡：這個模式沒有勝負、不記戰績、演員不會被打到（除非演出說可以）。
 *
 * 劇本自己的時鐘是 this.clock：有人斷線等重連時停住，其他人不會錯過演出。座標在這個檔案的介面上一律是「格」（16 px），裡面才換成像素。
 *
 * 快照多一欄 sy（每個人各自一份，內容有變才送整份）：
 *   sc 場景代號, ro 角色（'lead' / 'mate'）, lt 光線, sg 地圖的階段（燈、雪）, dr 開著的門（位元）,
 *   pn 角色面板 [身分, 第幾天, 擊殺（文字或 null）, 另一個數字或 null, 第幾版], tk 任務 [[文字, 做完了嗎, 小字], …],
 *   ln 現在這句話 [序號, 名字, 角色編號, 說話的人, 文字, 0 說話 / 1 敘述, 幾秒], pr 可以按 F 的地方 [[代號, x, y, 半徑, 文字, 優先], …]（跟著人走的：x = 那個人的編號、y = null）, as 坐著就能按 F 做的事 [文字],
 *   go 小箭頭指的地方 [[x, y] 或 [那個人的編號], …], ar 武器拿在手上, nm 名牌上的稱呼 [[編號, 稱呼], …]（和角色資料不一樣的才有）,
 *   dc 打開的文件 [代號, 標題, 樣式, [頁…]], dl 找到的文件 [[代號, 標題, 樣式, [頁…]], …], bg 黑幕 [0～1, 幾秒, 標題, 小標],
 *   lk 鎖住移動, al 開放的按鍵（位元）, mv 移動速度倍率（不是 1 才有）, hd 姿勢 [[編號, 姿勢], …], bd 地上的人 [[x, y, 角色編號, 角度], …],
 *   cm 鏡頭 [x, y], hu 沒有聲音, wk 正在做事 [一共幾秒, 開始的時刻], nd 結束了 ['done', 標題, 小標] ／ ['left'] 有人離開 ／ ['error'], wt 等人中 [暗號], ps 有人斷線
 * 事件 ['sy', 給誰（0 = 大家）, 種類, …]：'sfx' 音效, x, y ／ 'bub' 誰, 文字, 幾秒 ／ 'shake' 強度 ／ 'glyph' 誰, [每一組幾個字], 幾秒 ／ 'got' 文件代號, 標題 ／ 'puff' x, y（像素） ／ 'flare' x, y
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const DATA = require('../shared/story.js');
const { Nav, segClear } = require('./bots.js');

const T = CFG.TILE, DT = CFG.DT, IN = CFG.IN;
const MOVE_BITS = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT;
const EPS = 1e-6;
const DEG = Math.PI / 180;
const CODE_MAX = 12;

const SCRIPTS = { winter: require('./story-winter.js') };

function turnTo(a, b, k) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= k) return b;
  a += d > 0 ? k : -k;
  return a > Math.PI ? a - Math.PI * 2 : (a < -Math.PI ? a + Math.PI * 2 : a);
}
function r1(v) { return Math.round(v * 10) / 10; }
function r2(v) { return Math.round(v * 100) / 100; }

function newState(role) {
  return {
    role,
    panel: null, tasks: null, goal: null, line: null, next: 0, doc: null, docThen: null, docs: [], black: [1, 0, '', ''], cam: null, hush: false, light: null, end: null,
    lock: true, allow: 0, face: null, carry: null, work: null, ask: null, pose: 0, bodies: [], chat: null,
    sent: ''
  };
}

/*
 * 從瀏覽器送來的劇本選項整理成乾淨的一份（index.js 分房、local.js 開房都用它）：
 *   { script 哪一部, seats 1 | 2, code 雙人配對的暗號, at 從哪個場景開始, docs 之前找到的文件 }
 */
function cleanOptions(o) {
  o = o && typeof o === 'object' ? o : {};
  const script = typeof o.script === 'string' && Object.prototype.hasOwnProperty.call(SCRIPTS, o.script) ? o.script : 'winter';
  const def = SCRIPTS[script];
  const docs = Array.isArray(o.docs) ? o.docs.filter(d => typeof d === 'string' && def.docIds.indexOf(d) >= 0).slice(0, 32) : [];
  return {
    script, seats: o.seats === 2 ? 2 : 1,
    code: typeof o.code === 'string' ? o.code.replace(/\s+/g, '').slice(0, CODE_MAX) : '',
    at: typeof o.at === 'string' && def.scenes.indexOf(o.at) >= 0 ? o.at : def.scenes[0],
    docs: docs.filter((d, i) => docs.indexOf(d) === i)
  };
}

class Story {
  static mapOf(opts) { return DATA.SCRIPTS[cleanOptions(opts).script].map; }

  constructor(room, opts) {
    const o = cleanOptions(opts);
    this.room = room;
    this.def = SCRIPTS[o.script];
    this.script = o.script; this.seats = o.seats; this.code = o.code; this.at = o.at; this.docs0 = o.docs;
    this.map = room.map;
    this.clock = 0;
    this.started = false; this.over = false; this.why = '';
    this.cos = [];                       // 正在演的每一段
    this.actors = new Map();             // 代號 → 演員 { key, p, name, path, pi, speed, want, talk, pose, hold }
    this.props = new Map();              // 代號 → 可以按 F 的地方
    this.world = { scene: 'wait', stage: 1, light: 'day', arms: false };
    this.lineSeq = 0;
    this.nav = null; this.navBits = -1;
    this.mem = {};                       // 演出自己要記的東西
  }

  // ------------------------------------------------------------------ 誰在場
  people() { const r = []; for (const p of this.room.players.values()) if (p.sy) r.push(p); return r; }
  person(role) { for (const p of this.room.players.values()) if (p.sy && p.sy.role === role) return p; return null; }
  get here() { let n = 0; for (const p of this.room.players.values()) if (p.sy && !p.gone) n++; return n; }

  // 演出裡的代號 → 房間裡的玩家物件：玩家扮演的角色找那位玩家，沒有人扮演就找演員
  body(key) {
    const role = this.def.roleOf[key];
    const p = role ? this.person(role) : null;
    if (p) return p;
    const a = this.actors.get(key);
    return a ? a.p : null;
  }
  charOf(key) { const c = this.def.cast[key]; return CHARS.get(c.char); }

  // ------------------------------------------------------------------ 進出（room.js 呼叫）
  // 真人加入：先來的是 lead、後來的是 mate；配置換成那個角色（玩家自己的配置不用）
  enter(p) {
    const role = this.person('lead') ? 'mate' : 'lead';
    p.sy = newState(role);
    p.lo = { c: this.def.cast[this.def.roles[role]].char, t: null, e: { h: null, b: null, x: null } };
    if (role === 'lead') p.sy.docs = this.docs0.map(id => this.def.doc(id)).filter(Boolean);
  }
  spawnAt() { const s = this.def.waitAt; return { x: s[0] * T, y: s[1] * T }; }
  // 離開（主動離開、或斷線太久）
  leave(p) {                                                   // 這時候 p 已經不在 room.players 裡了
    const role = p.sy ? p.sy.role : null;
    if (!role || this.over) return;
    if (!this.started) {                                       // 還在等人：留下來的人變成先來的
      const q = this.people()[0];
      if (q && q.sy.role !== 'lead') { q.sy = null; this.enter(q); this.room.equip(q); q.hp = q.maxHp; this.room.rosterDirty = true; }
      return;
    }
    if (role === 'mate') this.def.takeOver(this, p);           // 後來的那位走了：由演員接著演
    else if (!this.people().some(q => q.sy.end)) this.finish('left');
  }
  // 斷線重連：回到原來的地方
  back(p) {
    p.alive = true; p.respawnAt = 0; p.hFrom = this.room.tick;
    p.hp = Math.max(1, p.hp); p.sy.sent = '';
  }
  // 等人的時候改成一個人先開始
  alone() { if (!this.started && this.here >= 1) this.seats = 1; }
  finish(why) { this.over = true; this.why = why; this.cos.length = 0; for (const p of this.people()) Object.assign(p.sy, { line: null, doc: null, ask: null, tasks: null, goal: null, lock: true, black: [1, 1, '', ''] }); }

  // ------------------------------------------------------------------ 流程
  run(gen) { const h = { gen, until: 0, cond: null, done: false }; this.cos.push(h); this.pump(h); return h; }
  stop(h) { if (h && !h.done) { h.done = true; try { h.gen.return(); } catch (e) { /* 收尾失敗就算了 */ } } }
  pump(h) {
    for (let i = 0; i < 64 && !h.done; i++) {
      if (h.cond) { if (!h.cond()) return; h.cond = null; }
      if (h.until > this.clock + EPS) return;
      let r;
      try { r = h.gen.next(); } catch (e) { h.done = true; h.failed = e; if (typeof console !== 'undefined') console.error('劇本演到一半出錯', e); return; }
      if (r.done) { h.done = true; return; }
      const y = r.value;
      if (typeof y === 'number') h.until = this.clock + y;
      else if (typeof y === 'function') h.cond = y;
      else if (y && typeof y === 'object' && 'done' in y) h.cond = () => y.done;
    }
  }
  // 等到條件成立，最多等幾秒：yield s.until(() => …, 20)
  until(fn, max) { const t = this.clock + max; return () => this.clock >= t - EPS || fn(); }

  begin() {
    this.started = true;
    this.room.rosterDirty = true;
    this.def.setup(this);
    this.main = this.run(this.def.main(this));
  }

  // 每個 tick 先跑這裡（room.step 開頭）
  tick() {
    if (this.over) return;
    if (!this.started) { if (this.here >= this.seats) this.begin(); else return; }
    if (this.people().some(p => p.gone)) return;               // 有人斷線：停在這裡等他
    this.clock += DT;
    for (const a of this.actors.values()) this.moveActor(a);
    for (let i = 0; i < this.cos.length; i++) this.pump(this.cos[i]);
    if (this.cos.some(h => h.done)) this.cos = this.cos.filter(h => !h.done);
    if (this.main && this.main.failed) this.finish('error');
    for (const p of this.people()) this.tickPerson(p);
  }

  tickPerson(p) {
    const s = p.sy, w = s.work;
    if (w && this.clock >= w.until - EPS) { s.work = null; s.pose = w.back; w.done(p); }
    p.st = p.eq.stMax || CFG.STAMINA_MAX; p.ex = 0;            // 這個模式不管體力
    if (this.frozen(p) && s.face) { const q = s.face; p.aim = turnTo(p.aim, Math.atan2(q.y - p.y, q.x - p.x), 8 * DT); }
  }

  // ------------------------------------------------------------------ 演員
  // 叫一位演員上場（第一次會建立），站到指定的地方
  actor(key, x, y, deg) {
    let a = this.actors.get(key);
    if (!a) {
      const c = this.def.cast[key], zid = this.room.nextNpcId();
      const p = this.room.addPlayer({ id: 'y' + zid, emit() {} }, '', { npc: c.char, zid });
      a = { key, p, path: null, pi: 0, speed: 0, want: 0, talk: null, hold: 0, pose: 0, flee: null, foe: false, onHurt: null, onDown: null };
      p.sa = a;
      this.actors.set(key, a);
    }
    if (x !== undefined) this.put(key, x, y, deg);
    return a;
  }
  hide(key) { const a = this.actors.get(key); if (a) { a.path = null; a.talk = null; a.flee = null; a.p.moving = false; a.p.alive = false; a.p.respawnAt = Infinity; } }

  // 直接站到某個地方（玩家扮演的角色也可以）
  put(key, x, y, deg) {
    const p = this.body(key); if (!p) return;
    p.x = x * T; p.y = y * T; p.kvx = 0; p.kvy = 0; p.hFrom = this.room.tick; p.moving = false; p.swing = null; p.queue = [];
    if (deg !== undefined) p.aim = deg * DEG;
    if (p.sa) {
      const a = p.sa; a.path = null; a.want = p.aim; a.talk = null; a.hold = 0; a.pose = 0;
      if (!p.alive) { p.alive = true; p.hp = p.maxHp; p.respawnAt = 0; p.invulnUntil = 0; }
    }
  }
  // 幾秒之內移到 (x, y)（格）：演出要人站到固定的位置時用，比直接換位置自然
  *slide(key, x, y, sec) {
    const p0 = this.body(key); if (!p0) return;
    const x0 = p0.x, y0 = p0.y, t0 = this.clock;
    for (;;) {
      const p = this.body(key); if (!p) return;
      const k = Math.min(1, (this.clock - t0) / sec), e = k * k * (3 - 2 * k);
      p.x = x0 + (x * T - x0) * e; p.y = y0 + (y * T - y0) * e; p.kvx = 0; p.kvy = 0; p.hFrom = this.room.tick;
      if (k >= 1) return;
      yield CFG.DT;
    }
  }
  pose(key, n) { const p = this.body(key); if (!p) return; if (p.sa) p.sa.pose = n; else if (p.sy) p.sy.pose = n; }
  face(key, to, y) {                                           // 面向另一個角色、或一個地方
    const p = this.body(key); if (!p) return;
    const q = typeof to === 'string' ? this.body(to) : { x: to * T, y: y * T };
    if (!q) return;
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    if (p.sa) p.sa.want = ang; else if (p.sy) p.sy.face = { x: q.x, y: q.y };
  }
  look(key, deg) { const p = this.body(key); if (!p) return; if (p.sa) p.sa.want = deg * DEG; else if (p.sy) p.sy.face = { x: p.x + Math.cos(deg * DEG) * 50, y: p.y + Math.sin(deg * DEG) * 50 }; }

  route(x0, y0, x1, y1) {
    const bits = this.map.doorBits(), R = CFG.PLAYER_R;
    if (!this.nav || bits !== this.navBits) { this.nav = new Nav(this.map); this.navBits = bits; }
    const pts = this.nav.find(x0, y0, x1, y1, 9000);
    if (!pts) return [x1, y1];
    if (pts.found) { pts[pts.length - 2] = x1; pts[pts.length - 1] = y1; }
    // 把鋸齒拉直：能直直走過去的就不繞格點
    const out = []; let cx = x0, cy = y0, i = 0;
    while (i < pts.length) {
      let j = i;
      while (j + 2 < pts.length && segClear(this.map, cx, cy, pts[j + 2], pts[j + 3], R)) j += 2;
      cx = pts[j]; cy = pts[j + 1]; out.push(cx, cy); i = j + 2;
    }
    return out;
  }
  // 開始走過去（不等他走到）；speed 是像素／秒
  go(key, x, y, speed) {
    const p = this.body(key); if (!p || !p.sa) return null;
    const a = p.sa;
    a.path = this.route(p.x, p.y, x * T, y * T); a.pi = 0; a.speed = speed || 46;
    if (a.pose !== DATA.POSE.CARRY && a.pose !== DATA.POSE.CUP) a.pose = 0;      // 搬著東西、端著碗可以走，其他姿勢要先站起來
    return a;
  }
  *walk(key, x, y, speed) { const a = this.go(key, x, y, speed); if (a) yield () => !a.path; }

  moveActor(a) {
    const p = a.p;
    if (!p.alive) return;
    p.idleTicks = 0; p.bits = 0; p.moving = false;
    if (a.path && !a.talk && this.clock >= a.hold) {
      let left = a.speed * DT;
      while (left > EPS && a.path) {
        const tx = a.path[a.pi], ty = a.path[a.pi + 1], dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
        if (d > 0.01) a.want = Math.atan2(dy, dx);
        if (d <= left) { p.x = tx; p.y = ty; left -= d; a.pi += 2; if (a.pi >= a.path.length) a.path = null; } else { p.x += dx / d * left; p.y += dy / d * left; left = 0; }
      }
      p.moving = true;
    }
    if (a.flee) this.backOff(a);
    const w = a.talk ? Math.atan2(a.talk.y - p.y, a.talk.x - p.x) : a.want;
    p.aim = turnTo(p.aim, w, 9 * DT);
  }

  // 一直面向某個人、靠近了就往後退（退到牆邊沿著牆挪，退無可退就停住）
  backOff(a) {
    const p = a.p, f = a.flee, q = this.body(f.from); if (!q) return;
    const ang = Math.atan2(p.y - q.y, p.x - q.x), d = Math.hypot(p.x - q.x, p.y - q.y), step = f.speed * DT, R = CFG.PLAYER_R;
    a.want = Math.atan2(q.y - p.y, q.x - p.x);
    if (d > f.r) return;
    for (const k of [0, 0.5, -0.5, 1, -1, 1.45, -1.45]) {
      const s = k * (f.side || 1), dx = Math.cos(ang + s), dy = Math.sin(ang + s);
      if (this.map.circleBlocked(p.x + dx * 4, p.y + dy * 4, R)) continue;
      if (k) f.side = s > 0 ? 1 : -1;                          // 往同一邊繞，不要左右抖
      p.x += dx * step; p.y += dy * step; p.moving = true;
      return;
    }
  }

  // ------------------------------------------------------------------ 每個人看到的東西
  // to：不給 = 所有人；'lead' / 'mate' = 那個角色；玩家物件 = 那個人
  to(to) { if (!to) return this.people(); if (typeof to === 'string') { const p = this.person(to); return p ? [p] : []; } return [to]; }
  set(to, o) { for (const p of this.to(to)) Object.assign(p.sy, o); }
  panel(to, who, day, kills, ate) {
    for (const p of this.to(to)) {
      const old = p.sy.panel, ver = old ? (old[0] !== who ? old[4] + 1 : old[4]) : 1;
      p.sy.panel = [who, day, kills === undefined ? null : kills, ate === undefined ? null : ate, ver];
    }
  }
  // 任務：[[文字, 做完了嗎, 小字], …]；不給就收起來
  task(to, list) { this.set(to, { tasks: list && list.length ? list.map(l => (typeof l === 'string' ? [l, 0, ''] : [l[0], l[1] ? 1 : 0, l[2] || ''])) : null }); }
  black(to, k, sec, title, sub) { this.set(to, { black: [k, sec || 0, title || '', sub || ''] }); }
  // 只留下主線那一段，其他還在演的（來回走的哨、閒聊…）都收掉
  settle() { for (const h of this.cos.slice()) if (h !== this.main) this.stop(h); }
  // 換場：演到哪一場、地圖的階段、光線、武器拿不拿在手上
  scene(id, stage, light, arms) { Object.assign(this.world, { scene: id, stage, light, arms: !!arms }); this.set(null, { light: null }); }
  // 收掉每個人手上的事（說到一半的話、打開的文件、搬著的東西…）
  fresh() {
    for (const p of this.people()) {
      this.hush(p);
      Object.assign(p.sy, { doc: null, docThen: null, work: null, ask: null, carry: null, pose: 0, cam: null, goal: null, face: null, bodies: [], hush: false, light: null });
    }
  }
  // 坐著就能按 F 做的事（喝湯…）；不給文字 = 收起來
  ask(p, text, use) { p.sy.ask = text ? { text, use } : null; }
  // 換一個角色的樣子和數值（生命照比例留著）
  turn(key, charId) {
    const p = this.body(key); if (!p) return;
    const k = p.maxHp ? p.hp / p.maxHp : 1;
    p.lo = Object.assign({}, p.lo, { c: charId }); this.room.equip(p); p.hp = Math.max(1, Math.round(p.maxHp * k));
    this.room.rosterDirty = true;
  }
  camera(to, x, y) { this.set(to, { cam: x === undefined || x === null ? null : [Math.round(x * T), Math.round(y * T)] }); }
  light(id, to) { if (to) this.set(to, { light: id }); else { this.world.light = id; this.set(null, { light: null }); } }
  door(id, open) { if (this.map.setDoor(id, open)) return true; return false; }
  // 鎖住：不能走、不能轉向（演出用）；free 解開並開放哪些按鍵
  hold(to) { this.set(to, { lock: true, face: null }); for (const p of this.to(to)) { p.swing = null; p.blocking = false; p.moving = false; } }
  free(to, allow) { this.set(to, { lock: false, face: null }); if (allow !== undefined) this.set(to, { allow }); }
  emit(to, kind, ...a) {
    if (!to) { this.room.events.push(['sy', 0, kind, ...a]); return; }
    for (const p of this.to(to)) this.room.events.push(['sy', p.id, kind, ...a]);
  }
  sfx(to, name, x, y) { this.emit(to, 'sfx', name, x === undefined ? null : Math.round(x * T), y === undefined ? null : Math.round(y * T)); }
  // 頭上冒一句短短的話（路過聽到的）
  bubble(key, text, sec, to) { const p = this.body(key); if (p && p.alive) this.emit(to, 'bub', p.id, text, sec || 2.6); }
  // 地上躺著一個人（像素座標、弧度）
  lay(to, key, x, y, ang) { for (const p of this.to(to)) p.sy.bodies = p.sy.bodies.concat([[Math.round(x), Math.round(y), this.charOf(key).idx, r2(ang)]]); }

  // ------------------------------------------------------------------ 台詞
  /*
   * 演一句：l = { who 誰說的（沒有 = 敘述）, text }。時間到、或看著的人都按了 F 就往下。
   * o: { to 給誰看, time 幾秒, near 要離這個演員夠近才繼續（走遠了就停）, gap 說完停多久 }
   */
  *say(l, o) {
    o = o || {};
    const to = this.to(o.to), n = ++this.lineSeq;
    const time = o.time || Math.max(2.1, 1.2 + l.text.length * 0.135);
    const who = l.who ? this.body(l.who) : null, c = l.who ? this.def.cast[l.who] : null;
    const L = [n, c ? c.name : '', c ? this.charOf(l.who).idx : 0, who ? who.id : 0, l.text, l.who ? 0 : 1, r1(time)];
    for (const p of to) { p.sy.line = L; p.sy.next = 0; }
    const seen = () => to.filter(p => p.sy && !p.gone && this.room.players.get(p.sid) === p);
    yield this.until(() => { const s = seen(); return s.length > 0 && s.every(p => p.sy.next === n); }, time);
    for (const p of seen()) if (p.sy.line === L) p.sy.line = null;
    yield o.gap === undefined ? 0.18 : o.gap;
  }
  // 一位玩家找演員閒聊：對方停下來面向他，一句一句講，走遠了就算了
  chat(p, key, lines, after) {
    if (p.sy.chat && !p.sy.chat.done) return;
    p.sy.chat = this.run(this.chatting(p, key, lines, after));
  }
  *chatting(p, key, lines, after) {
    const q = this.body(key), a = q ? q.sa : null;
    if (a) a.talk = p;
    try {
      for (const t of lines) {
        const n = ++this.lineSeq, time = Math.max(2.1, 1.2 + t.length * 0.135);
        const L = [n, this.def.cast[key].name, this.charOf(key).idx, q ? q.id : 0, t, 0, r1(time)];
        p.sy.line = L; p.sy.next = 0;
        yield this.until(() => p.sy.next === n || !this.close(p, q, 62), time);
        if (p.sy.line === L) p.sy.line = null;
        if (!this.close(p, q, 62)) break;
        yield 0.12;
      }
    } finally { if (a) { a.talk = null; a.hold = this.clock + 0.5; } }
    if (after) after();
  }
  hush(p) { if (!p || !p.sy) return; if (p.sy.chat) { this.stop(p.sy.chat); p.sy.chat = null; } p.sy.line = null; }      // 正式的演出要開始了：閒聊到一半的收掉
  close(p, q, d) { return !!p && !!q && Math.hypot(p.x - q.x, p.y - q.y) <= d; }

  // ------------------------------------------------------------------ 互動
  /*
   * 登記一個可以按 F 的地方。o: { x, y（格）或 at（跟著哪個演員）, r 多近（像素）, text 或 text(p), show(p) 這個人現在看不看得到, use(p),
   *   pri 優先（預設 1；說話是 0：旁邊同時有事可以做的時候先做事） }。同樣優先的選最近的；瀏覽器用一樣的規則挑出要顯示哪一個（public/js/story.js 的 nearest）
   */
  prop(id, o) { this.props.set(id, Object.assign({ id, r: 22, pri: 1 }, o)); }
  drop(id) { this.props.delete(id); }
  clearProps() { this.props.clear(); }
  propAt(o) { if (o.at) { const q = this.body(o.at); return q && q.alive ? q : null; } return { x: o.x * T, y: o.y * T }; }
  propsFor(p) {
    const out = [], s = p.sy;
    if (s.lock || s.work || s.doc) return out;
    for (const o of this.props.values()) {
      if (o.show && !o.show(p)) continue;
      const a = this.propAt(o); if (!a) continue;
      const at = o.at ? [a.id, null] : [Math.round(a.x), Math.round(a.y)];      // 跟著人走的只送編號：他走動的時候不用一直重送
      out.push([o.id, at[0], at[1], o.r, typeof o.text === 'function' ? o.text(p) : o.text, o.pri]);
    }
    return out;
  }
  // 站在這裡按 F 碰得到哪一個；slack = 放寬幾個像素
  reach(p, slack) {
    let best = null, bd = Infinity;
    if (!p.sy.lock) for (const o of this.props.values()) {
      if (o.show && !o.show(p)) continue;
      const a = this.propAt(o); if (!a) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d <= o.r + slack && (!best || o.pri > best.pri || (o.pri === best.pri && d < bd))) { bd = d; best = o; }
    }
    return best;
  }
  // F 鍵
  use(p) {
    const s = p.sy;
    if (!s || this.over || !this.started || !p.alive) return;
    if (s.doc) { this.closeDoc(p); return; }
    if (s.work) return;
    if (s.ask && !s.line) { s.ask.use(p); return; }
    const best = this.reach(p, 0) || this.reach(p, 6);      // 瀏覽器畫的位置和這裡差一點點：畫面上看得到提示的時候，按了就要有用
    if (s.line && (s.lock || !best || (s.chat && !s.chat.done))) { s.next = s.line[0]; return; }
    if (best) best.use(p);
  }
  // 從畫面上點的（訊息 'y'）：['next', 序號] 這句看完了、['close'] 關掉文件、['alone'] 不等人了
  onMessage(p, d) {
    if (!Array.isArray(d) || typeof d[0] !== 'string' || !p.sy) return false;
    const s = p.sy;
    if (d[0] === 'next') { if (s.line && s.line[0] === d[1]) s.next = d[1]; } else if (d[0] === 'close') { if (s.doc) this.closeDoc(p); } else if (d[0] === 'alone') this.alone(); else return false;
    return true;
  }
  // 做一件要花時間的事（鏟雪…）：這段時間不能走
  work(p, sec, pose, done) { const s = p.sy; if (s.work) return; s.work = { t0: this.clock, until: this.clock + sec, sec, back: s.pose, done }; s.pose = pose; }

  // 文件：找到就收進身上，之後可以再翻出來看
  read(p, id, then) {
    const s = p.sy; let d = s.docs.find(x => x[0].split(':')[0] === id.split(':')[0]);
    if (!d) { d = this.def.doc(id); if (!d) return; s.docs = s.docs.concat([d]); this.emit(p, 'got', d[0], d[1]); }
    s.doc = d; s.docThen = then || null;
  }
  closeDoc(p) { const f = p.sy.docThen; p.sy.doc = null; p.sy.docThen = null; if (f) f(p); }

  // ------------------------------------------------------------------ 對戰規則的接點（room.js 呼叫）
  frozen(p) { const s = p.sy; return !!s && (s.lock || !!s.work || !!s.doc); }
  // 這一刻哪些按鍵有用（room.applyInput）
  gate(p, bits) {
    const s = p.sy; if (!s) return bits;
    if (this.frozen(p) || this.over) return 0;
    return bits & (MOVE_BITS | (s.carry ? 0 : IN.SPRINT) | s.allow);
  }
  moveMult(p) { const s = p.sy; return !s ? 1 : (this.frozen(p) ? 0 : (s.carry ? 0.78 : 1)); }
  // 打得到誰：只有演出說是對手的那一個、而且是先來的那位打的
  canHurt(v, a) { return !!(v.sa && v.sa.foe && a && a.sy && a.sy.role === 'lead' && !this.over); }
  hurt(v, a) { const f = v.sa && v.sa.onHurt; if (f) f(v, a); }
  // 演員被打倒：不記擊殺、不掉東西，交給演出
  killed(v, a) { const f = v.sa && v.sa.onDown; if (f) f(v, a); }
  // 這個事件要不要送給這個人：true / false；undefined = 照一般的規則。畫面全黑的人聽不到場上的聲音
  sees(p, e) {
    const k = e[0];
    if (k === 'sy') return e[1] === 0 || e[1] === p.id;
    if (k === 'left' || k === 'gone' || k === 'back') return true;
    if (k === 'spawn' || k === 'die' || k === 'w' || k === 'combo') return false;
    const s = p.sy;
    return s && s.black && s.black[0] >= 1 ? false : undefined;
  }

  // ------------------------------------------------------------------ 送給瀏覽器
  // 名單裡的角色可以由劇本決定：def.seen(劇本, 誰在看, 看誰) 回傳角色 id；沒有就照原本的
  roster(p, ro) {
    if (!this.def.seen || !p.sy) return ro;
    return ro.map(r => { const q = this.room.byId.get(r[0]); const c = q ? this.def.seen(this, p, q) : null; if (!c) return r; const n = r.slice(); n[6] = CHARS.get(c).idx; return n; });
  }
  snap(p) {
    const s = p.sy, w = this.world;
    if (!s) return null;
    const o = { sc: w.scene, ro: s.role, lt: s.light || w.light, sg: w.stage, dr: this.map.doorBits() };
    if (!this.started) o.wt = [this.code];
    if (this.over) o.nd = [this.why];
    if (s.end) o.nd = s.end;
    if (s.panel) o.pn = s.panel;
    if (s.tasks) o.tk = s.tasks;
    if (s.line) o.ln = s.line;
    if (s.doc) o.dc = s.doc;
    if (s.docs.length) o.dl = s.docs;
    if (s.black) o.bg = s.black;
    if (s.lock) o.lk = 1;
    if (s.allow) o.al = s.allow;
    if (s.carry) o.mv = 0.78;
    if (s.cam) o.cm = s.cam;
    if (s.hush) o.hu = 1;
    if (w.arms) o.ar = 1;
    if (s.ask) o.as = [s.ask.text];
    if (s.goal && !s.lock && !s.doc) o.go = s.goal(p).map(q => (q.length === 1 ? q : [Math.round(q[0] / 8) * 8, Math.round(q[1] / 8) * 8]));
    if (s.work) o.wk = [s.work.sec, r1(s.work.t0)];
    if (s.bodies.length) o.bd = s.bodies;
    if (this.def.nameFor) {
      const nm = [];
      for (const q of this.room.players.values()) { const n = this.def.nameFor(this, p, q); if (n) nm.push([q.id, n]); }
      if (nm.length) o.nm = nm;
    }
    if (this.started && this.people().some(q => q.gone)) o.ps = 1;
    const pr = this.propsFor(p); if (pr.length) o.pr = pr;
    const hd = [];
    for (const q of this.room.players.values()) { if (!q.alive) continue; const n = q.sa ? q.sa.pose : (q.sy ? q.sy.pose : 0); if (n) hd.push([q.id, n]); }
    if (hd.length) o.hd = hd;
    const j = JSON.stringify(o);
    if (j === s.sent) return null;
    s.sent = j;
    return o;
  }
  info() { return { script: this.script, seats: this.seats, code: this.code }; }

  // 測試指令（testHooks）：{ cmd: 'story', … }
  debug(p, d) {
    if (d.jump) { this.jump(d.jump); }
    if (d.put) { p.x = d.put[0] * T; p.y = d.put[1] * T; p.hFrom = this.room.tick; }
    if (d.warp) this.clock += d.warp;
    const s = p.sy || {};
    return {
      started: this.started, over: this.over, why: this.why, clock: r2(this.clock), scene: this.world.scene, role: s.role, panel: s.panel, tasks: s.tasks, line: s.line, doc: s.doc, docs: (s.docs || []).map(x => x[0]),
      lock: !!s.lock, allow: s.allow, carry: s.carry, work: !!s.work, ask: s.ask ? s.ask.text : null, black: s.black, end: s.end, hush: !!s.hush, bodies: s.bodies, pose: s.pose, props: p.sy ? this.propsFor(p) : [],
      doors: this.map.doors.filter(x => x.open).map(x => x.id), mem: Object.assign({}, this.mem),
      cast: Array.from(this.actors.values()).filter(a => a.p.alive).map(a => [a.key, a.p.id, r1(a.p.x / T), r1(a.p.y / T), a.p.hp, a.pose || 0, a.path ? 1 : 0])
    };
  }
  // 直接跳到某一場（測試、從選單接著玩）
  jump(id) {
    if (this.def.scenes.indexOf(id) < 0) return;
    for (const h of this.cos.slice()) this.stop(h);
    this.cos = []; this.at = id; this.over = false;
    if (!this.started) { this.seats = 1; this.begin(); return; }
    this.def.setup(this);
    this.main = this.run(this.def.main(this));
  }
}

module.exports = { Story, cleanOptions, SCRIPTS };
