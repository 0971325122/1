'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本模式（伺服器這一側的引擎）
 *
 * 一部劇本 = 一張專用的地圖（shared/pass.js）＋ 一份演出（server/story-winter.js：角色、場景、台詞）。
 * 這個檔案只有「怎麼演」的工具，不寫任何一部劇本的內容：
 *   流程   用 generator 一段一段寫（run）：yield 秒數 = 等幾秒、yield 函式 = 等到它回傳 true、yield 另一段的把手 = 等那一段演完、yield* = 接著演。
 *   演員   守軍是 addPlayer(…, { npc }) 加進來的玩家（p.zb = 1），沒有操作，位置由這裡沿著路線帶著走（walk）。
 *   玩家   每個人各自一份狀態 p.sy：面板、任務、台詞、文件、黑幕、鎖不鎖移動、開放哪些按鍵。改的時候第一個參數（to）說要改誰的。
 *   互動   prop() 登記一個可以按 F 的地方；room.onUse → use()。畫面上點的東西（台詞往下、關文件、選一個…）走 onMessage()（訊息 'y'）。
 *   各看各的  演員的 only = 只有那個角色看得到（位置、動作、說的話、聲音都不送給另一位）；looks、view = 在那個角色眼裡長什麼樣子、什麼姿勢。
 *   對打   演員追人、出手、倒下在 server/story-fight.js。
 * room.js 只有接點（找「V0.13」），規則都在這裡：這個模式沒有勝負、不記戰績、演員不會被打到（除非演出說可以）。
 *
 * 劇本自己的時鐘是 this.clock：有人斷線等重連時停住，其他人不會錯過演出。座標在這個檔案的介面上一律是「格」（16 px），裡面才換成像素。
 *
 * 快照多一欄 sy（每個人各自一份）：只送有變的那幾項；x = 不見了的項目 [名稱, …]，f = 1 表示這是完整的一份（剛加入、重新連上）。有這些：
 *   lo 提早熄掉的燈 [第幾盞（shared/pass.js 的順序）, …], ns 不留腳印的那幾個人也沒有影子, ft 腳印特別大的那個人 [編號, 大小], br 自己的呼吸聽起來多重 [0～5, 1 = 偶爾多一聲],
 *   sc 場景代號, ro 角色（'lead' / 'mate'）, lt 光線, sg 地圖的階段（燈、雪；和光線一樣可以每個人不同）, dr 開著的門（位元）,
 *   pn 角色面板 [身分, 第幾天, 擊殺（文字或 null）, 另一個數字或 null, 第幾版, 最下面多一行字（有才有）], tk 任務 [[文字, 做完了嗎, 小字], …],
 *   ln 現在這句話 [序號, 名字, 角色編號, 說話的人, 文字, 0 說話 / 1 敘述 / 2 敘述而且按了也不會消失, 幾秒], pr 可以按 F 的地方 [[代號, x, y, 半徑, 文字, 優先], …]（跟著人走的：x = 那個人的編號、y = null）, as 坐著就能按 F 做的事 [文字],
 *   go 小箭頭指的地方 [[x, y] 或 [那個人的編號], …], ar 武器拿在手上, nm 名牌上的稱呼 [[編號, 稱呼], …]（和角色資料不一樣的才有）,
 *   kl 面板上「擊殺」那一行底下展開的名單 [名字, …]（一行一行加上去）, hz 面板上的生命當作 0,
 *   op 要他選一個 [第幾次問, 問的話（可以是空的）, [[文字, 1 = 灰的], …]]（灰的照樣點得到，點了怎樣由演出決定；多一欄 'list' = 排成一張名單）, nt 畫面上方一直留著的一行小字, vs 蓋住整個畫面的收尾動畫（第幾種；public/js/vista.js）,
 *   dc 打開的文件 [代號, 標題, 樣式, [頁…]], dl 找到的文件 [[代號, 標題, 樣式, [頁…]], …], bg 黑幕 [0～1, 幾秒, 標題, 小標, 樣子（1 = 白的、2 = 標題是一句話；沒有 = 平常的）],
 *   kz 這一部自己要送的（劇本的 hud() 回傳的那一份；《神無月》的格式寫在 server/story-kannazuki.js 開頭，V0.70）,
 *   lk 鎖住移動, al 開放的按鍵（位元）, mv 移動速度倍率（不是 1 才有）, hd 姿勢 [[編號, 姿勢], …], bd 地上的人 [[x, y, 角色編號, 角度], …],
 *   it 手上的東西 [[編號, 代號（shared/story.js 的 ITEM）], …], mk 地上的東西 [[種類（MARK）, x, y, 角度], …], nf 不畫腳印的人 [編號, …], fc 哪幾扇門換一個樣子 [門的代號, …],
 *   sk 那一層的樣子 [裂了幾道, 縫好幾道, 練過了嗎], cu 特寫 [哪一種（SHOT）, …, 第幾次], cd 這一段還有多久 [一共幾秒, 剩幾秒, 第幾次], qt 走路沒有聲音的人 [編號, …], sf 動作有多僵 [編號, 0～3]（V0.23）,
 *   bk 只能往這幾個方向走（移動的位元；身體一直面向前面的人）, ah 別人手上的武器拿出來了（自己沒有武器，V0.28）,
 *   cm 鏡頭 [x, y] 或 [跟著誰的編號], hu 沒有聲音, wk 正在做事 [一共幾秒, 開始的時刻], nd 結束了 ['done', 標題, 小標] ／ ['left'] 有人離開 ／ ['error'], wt 等人中 [暗號], ps 有人斷線
 * 事件 ['sy', 給誰（0 = 大家）, 種類, …]：'sfx' 音效, x, y ／ 'bub' 誰, 文字, 幾秒 ／ 'shake' 強度 ／ 'glyph' 誰, [每一組幾個字], 幾秒 ／ 'got' 文件代號, 標題 ／ 'card' 標題, 文字（記住了一件事）／ 'puff' x, y（像素） ／ 'flare' x, y
 *   ／ 'splinter' x, y（像素）, 幾片（木頭碎開）／ 'act' 誰, 哪一種動作（shared/story.js 的 ACT）, 幾秒 ／ 'fall' 角色編號, x, y, 角度（倒下、過一會兒就不見）／ 'grow' 誰, 第幾級 ／ 'trail' [x, y, x, y, …], 腳印多大, 1 = 接在原本的後面（像素；沿著這條線留下一串腳印）
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const DATA = require('../shared/story.js');
const { Nav, segClear } = require('./bots.js');
const { install: installFight } = require('./story-fight.js');

const T = CFG.TILE, DT = CFG.DT, IN = CFG.IN;
const MOVE_BITS = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT;
const EPS = 1e-6;
const DEG = Math.PI / 180;
const CODE_MAX = 12;
const FEED_AT = [3, 5, 9, 14];             // 劇本裡吃到第幾個升一級（見 feed）
const BACK = 0.6;                            // 往後退的時候走多快

const SCRIPTS = { winter: require('./story-winter.js'), scrawl: require('./story-scrawl.js'), kannazuki: require('./story-kannazuki.js') };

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
    only: null, looks: null, view: null, item: 0, foe: false, onHurt: null, onDown: null, marks: [], faces: null,
    pick: null, stage: 0, kills: null, note: '', vista: 0, spent: false, skin: null, shot: null, timer: null,
    breath: null, down: false, sent: null, moves: null, onFire: null, firing: false,
    keys: null, held: 0, skip: -1                              // V0.70：keys = { 位元: 按下去的時候叫一次 }（不會真的放技能）、skip = 什麼時候按了跳過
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
  const docs = Array.isArray(o.docs) ? o.docs.filter(d => typeof d === 'string' && (def.docIds.indexOf(d) >= 0 || (!!def.docOk && def.docOk(d)))).slice(0, 32) : [];
  return {
    script, seats: o.seats === 2 && !def.solo ? 2 : 1,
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
    this.closing = false;                // 各演各的收尾了：有人離開、斷線，另一位照樣演完
    this.cos = [];                       // 正在演的每一段
    this.actors = new Map();             // 代號 → 演員（欄位見 actor()）
    this.props = new Map();              // 代號 → 可以按 F 的地方
    this.world = { scene: 'wait', stage: 1, light: 'day', arms: false, out: [], thin: false, feet: 0, quiet: [], stiff: null };      // quiet = 走路沒有聲音的（代號）、stiff = [代號, 動作有多僵]、out = 提早熄掉的燈、thin = 不留腳印的人也沒有影子、feet = 那個人的腳印大小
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
    if (role === 'mate' || this.closing) this.def.takeOver(this, p);      // 後來的那位走了：由演員接著演（收尾的時候誰走都一樣）
    else this.finish('left');
  }
  // 斷線重連：回到原來的地方
  back(p) {
    p.sy.sent = null; p.hFrom = this.room.tick;
    if (p.sy.down) return;                                     // 演到他已經倒下了：回來也還是躺著
    p.alive = true; p.respawnAt = 0; p.hp = Math.max(1, p.hp);
  }
  // 等人的時候改成一個人先開始
  alone() { if (!this.started && this.here >= 1) this.seats = 1; }
  finish(why) { this.over = true; this.why = why; this.cos.length = 0; for (const p of this.people()) Object.assign(p.sy, { line: null, doc: null, ask: null, pick: null, note: '', vista: 0, shot: null, timer: null, tasks: null, goal: null, lock: true, black: [1, 1, '', ''] }); }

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
    this.started = true; this.closing = false;
    this.room.rosterDirty = true;
    this.def.setup(this);
    this.main = this.run(this.def.main(this));
  }

  // 每個 tick 先跑這裡（room.step 開頭）
  tick() {
    if (this.over) return;
    if (!this.started) { if (this.here >= this.seats) this.begin(); else return; }
    if (!this.closing && this.people().some(p => p.gone)) return;               // 有人斷線：停在這裡等他
    this.clock += DT;
    for (const a of this.actors.values()) this.moveActor(a);
    for (let i = 0; i < this.cos.length; i++) this.pump(this.cos[i]);
    if (this.def.tick) this.def.tick(this);                    // V0.70：劇本自己每一格要算的
    if (this.cos.some(h => h.done)) this.cos = this.cos.filter(h => !h.done);
    if (this.main && this.main.failed) this.finish('error');
    for (const p of this.people()) this.tickPerson(p);
  }

  tickPerson(p) {
    const s = p.sy, w = s.work;
    if (w && this.clock >= w.until - EPS) { s.work = null; s.pose = w.back; w.done(p); }
    p.st = p.eq.stMax || CFG.STAMINA_MAX; p.ex = 0;            // 這個模式不管體力
    if (this.steered(p) && s.face) { const q = s.face; p.aim = turnTo(p.aim, Math.atan2(q.y - p.y, q.x - p.x), 8 * DT); }
  }

  // ------------------------------------------------------------------ 演員
  /*
   * 叫一位演員上場（第一次會建立），站到指定的地方。演員的欄位：
   *   path / pi / speed 正在走的路線、want 想轉去的方向、talk 停下來面向誰、hold 停到什麼時候、pose 姿勢（shared/story.js 的 POSE）、item 手上的東西（ITEM）
   *   only 只有哪個角色看得到（'lead' / 'mate'；null = 都看得到）、looks { 角色: 角色 id } 在他眼裡長什麼樣子、view { 角色: { pose, item, deg } } 在他眼裡是什麼姿勢、拿著什麼、面向哪裡
   *   flee 一直往後退、ai 每個 tick 自己決定怎麼動（函式）、fight 對打的設定（server/story-fight.js）
   *   foe 先來的那位打不打得到、onHurt / onDown 被打到、被打倒、melt 倒下之後過一會兒就不見
   */
  actor(key, x, y, deg) {
    let a = this.actors.get(key);
    if (!a) {
      const c = this.def.cast[key], zid = this.room.nextNpcId();
      const p = this.room.addPlayer({ id: 'y' + zid, emit() {} }, '', { npc: c.char, zid });
      a = { key, p, path: null, pi: 0, speed: 0, want: 0, talk: null, hold: 0, pose: 0, item: 0, only: c.only || null, looks: null, view: null, flee: null, ai: null, fight: null, foe: false, onHurt: null, onDown: null, melt: !!c.melt };
      p.sa = a;
      this.actors.set(key, a);
    }
    if (x !== undefined) this.put(key, x, y, deg);
    return a;
  }
  // 下場：身上的設定也回到 cast 寫的樣子
  hide(key) {
    const a = this.actors.get(key), c = this.def.cast[key]; if (!a) return;
    if (a.looks) this.room.rosterDirty = true;
    Object.assign(a, { path: null, talk: null, flee: null, ai: null, fight: null, foe: false, onHurt: null, onDown: null, pose: 0, item: 0, only: c.only || null, looks: null, view: null, melt: !!c.melt });
    a.p.moving = false; a.p.alive = false; a.p.respawnAt = Infinity;
  }
  // 只給某個角色看（不給 = 大家都看得到）
  show(key, role) { const a = this.actors.get(key); if (a) { a.only = role || null; this.room.rosterDirty = true; } }
  // 誰看得到他：自己一定看得到自己；only 不是自己這個角色的就看不到
  visible(p, q) { const a = q && (q.sa || q.sy); return !a || p === q || !a.only || !p.sy || a.only === p.sy.role; }
  // 在某個角色眼裡換一個樣子（不給 = 換回來）；不分是演員還是玩家
  guise(key, role, charId) {
    const p = this.body(key), a = p && (p.sa || p.sy); if (!a) return;
    a.looks = Object.assign({}, a.looks, { [role]: charId || null }); this.room.rosterDirty = true;
  }
  item(key, n) { const p = this.body(key), a = p && (p.sa || p.sy); if (a) a.item = n || 0; }
  // 玩家扮演的角色：倒下（不會再起來）；倒下之後又出現在場上（面板上的生命照樣是 0）
  downed(p) { p.alive = false; p.hp = 0; p.respawnAt = Infinity; p.moving = false; p.sy.down = true; }
  rise(p) { if (p.alive || !p.sy.down) return; p.alive = !p.gone; p.hp = p.maxHp; p.respawnAt = 0; p.sy.down = false; p.sy.spent = true; }
  // 只有某個角色看到的姿勢、手上的東西、面向（o = { pose, item, deg }，沒寫的照原本；不給 = 拿掉）
  seem(key, role, o) { const p = this.body(key), a = p && (p.sa || p.sy); if (a) a.view = Object.assign({}, a.view, { [role]: o || undefined }); }

  // 直接站到某個地方（玩家扮演的角色也可以）
  put(key, x, y, deg) {
    const p = this.body(key); if (!p) return;
    p.x = x * T; p.y = y * T; p.kvx = 0; p.kvy = 0; p.hFrom = this.room.tick; p.moving = false; p.swing = null; p.queue = [];
    if (deg !== undefined) p.aim = deg * DEG;
    if (p.sa) {
      const a = p.sa; a.path = null; a.want = p.aim; a.talk = null; a.hold = 0; a.pose = 0; a.view = null;
      if (!p.alive) { p.alive = true; p.hp = p.maxHp; p.respawnAt = 0; p.invulnUntil = 0; p.stunUntil = 0; }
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
    if (a.pose !== DATA.POSE.CARRY && a.pose !== DATA.POSE.CUP && a.pose !== DATA.POSE.TRAY && a.pose !== DATA.POSE.MIRROR) a.pose = 0;      // 搬著東西、端著碗可以走，其他姿勢要先站起來
    return a;
  }
  *walk(key, x, y, speed) {
    const p = this.body(key); if (!p) return;
    if (p.sa) { this.go(key, x, y, speed); yield () => !p.sa.path; return; }
    // 玩家扮演的角色：鎖住的時候由演出帶著他走
    const path = this.route(p.x, p.y, x * T, y * T);
    for (let i = 0; i < path.length;) {
      const q = this.body(key); if (!q) return;
      let left = (speed || 46) * DT;
      while (left > EPS && i < path.length) {
        const dx = path[i] - q.x, dy = path[i + 1] - q.y, d = Math.hypot(dx, dy);
        if (d > 1) { if (q.sy) q.sy.face = { x: path[i], y: path[i + 1] }; else if (q.sa) q.sa.want = Math.atan2(dy, dx); }
        if (d <= left) { q.x = path[i]; q.y = path[i + 1]; left -= d; i += 2; } else { q.x += dx / d * left; q.y += dy / d * left; left = 0; }
      }
      q.kvx = 0; q.kvy = 0; q.hFrom = this.room.tick;
      yield DT;
    }
  }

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
    if (!a.talk) { if (a.flee) this.backOff(a); else if (a.ai) a.ai(a); }
    if (!p.alive) return;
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
  // 待在現在這個位置、擺著現在這個姿勢；from 靠近 r（像素）以內就面向他往後退，走遠了再回來
  shy(key, o) {
    const a = this.actors.get(key); if (!a) return;
    const home = [a.p.x, a.p.y], deg = a.want, pose = a.pose, nav = {}, f = Object.assign({ from: 'shield', r: 56, speed: 40 }, o);
    let away = 0;
    a.path = null; a.flee = null;
    a.ai = q => {
      const p = q.p, w = this.body(f.from), d = w && w.alive ? Math.hypot(w.x - p.x, w.y - p.y) : Infinity;
      if (d < f.r) { q.pose = 0; q.flee = f; this.backOff(q); q.flee = null; away = this.clock + 1.4; return; }
      if (this.clock < away) { q.want = Math.atan2(w.y - p.y, w.x - p.x); return; }
      if (Math.hypot(home[0] - p.x, home[1] - p.y) < 3) { q.want = deg; q.pose = pose; return; }
      const ang = this.toward(q, home[0], home[1], nav);
      if (ang !== null) { q.want = ang; this.shift(q, Math.cos(ang) * 38, Math.sin(ang) * 38); }
    };
  }
  // 跟在一個人後面走：離他 d（像素）就停
  follow(key, who, d, speed) {
    const a = this.actors.get(key), nav = {}; if (!a) return;
    a.path = null; a.flee = null; a.pose = 0;
    a.ai = q => {
      const p = q.p, w = this.body(who); if (!w) return;
      const g = Math.hypot(w.x - p.x, w.y - p.y), ang = this.toward(q, w.x, w.y, nav);
      if (ang !== null) q.want = g < d ? Math.atan2(w.y - p.y, w.x - p.x) : ang;
      this.step(q, g > d ? ang : null, speed);
    };
  }
  // 往 (tx, ty)（像素）挪一步：碰到牆就貼著滑過去。回傳真的動了多少
  shift(a, vx, vy) {
    const p = a.p, o = this.map.moveCircle(p.x, p.y, vx * DT, vy * DT, CFG.PLAYER_R), d = Math.hypot(o.x - p.x, o.y - p.y);
    p.x = o.x; p.y = o.y; if (d > 0.05) p.moving = true;
    return d;
  }
  // 朝一個會動的目標走：看得到就直直走，看不到就找路（每隔一下才重找）。回傳走的方向（弧度；已經到了 = null）
  toward(a, tx, ty, o) {
    const p = a.p, now = this.clock, d = Math.hypot(tx - p.x, ty - p.y);
    if (d < 1) return null;
    if (!(now < o.look)) { o.look = now + 0.2 + Math.random() * 0.1; o.clear = segClear(this.map, p.x, p.y, tx, ty, CFG.PLAYER_R - 0.5); }
    if (o.clear) { o.path = null; return Math.atan2(ty - p.y, tx - p.x); }
    if (!o.path || now >= o.plan) { o.plan = now + 0.7 + Math.random() * 0.5; o.path = this.route(p.x, p.y, tx, ty); o.pi = 0; }
    while (o.pi + 2 < o.path.length && Math.hypot(o.path[o.pi] - p.x, o.path[o.pi + 1] - p.y) < 3) o.pi += 2;
    return Math.atan2(o.path[o.pi + 1] - p.y, o.path[o.pi] - p.x);
  }

  // ------------------------------------------------------------------ 每個人看到的東西
  // to：不給 = 所有人；'lead' / 'mate' = 那個角色；玩家物件 = 那個人；陣列 = 這幾個
  to(to) { if (!to) return this.people(); if (typeof to === 'string') { const p = this.person(to); return p ? [p] : []; } return Array.isArray(to) ? to.map(q => this.to(q)[0]).filter(Boolean) : (to.sy ? [to] : []); }
  // 離某個角色 d 像素以內的人（聽得到他說話的）
  within(key, d) { const q = this.body(key); return this.people().filter(p => p === q || this.close(p, q, d)); }
  set(to, o) { for (const p of this.to(to)) Object.assign(p.sy, o); }
  // who 可以是空的（那一格什麼都不寫）；換成另一個稱呼的時候版本加一，畫面上會整張換掉。state = 最下面多一行字（有才送）
  panel(to, who, day, kills, ate, state) {
    for (const p of this.to(to)) {
      const old = p.sy.panel, ver = old ? (!this.def.soft && who && old[0] !== who ? old[4] + 1 : old[4]) : 1;
      p.sy.panel = [who, day, kills === undefined ? null : kills, ate === undefined ? null : ate, ver].concat(state ? [state] : []);
    }
  }
  // （劇本寫 soft 的話不換版本：舊的稱呼淡掉、新的浮上來）
  // 任務：[[文字, 做完了嗎, 小字], …]；不給就收起來
  task(to, list) { this.set(to, { tasks: list && list.length ? list.map(l => (typeof l === 'string' ? [l, 0, ''] : [l[0], l[1] ? 1 : 0, l[2] || ''])) : null }); }
  black(to, k, sec, title, sub, look) { this.set(to, { black: [k, sec || 0, title || '', sub || ''].concat(look ? [look] : []) }); }      // look：1 = 白的、2 = 標題是一句話
  // 只留下主線那一段，其他還在演的（來回走的哨、閒聊…）都收掉
  settle() { for (const h of this.cos.slice()) if (h !== this.main) this.stop(h); }
  // 換場：演到哪一場、地圖的階段、光線、武器拿不拿在手上
  scene(id, stage, light, arms) { Object.assign(this.world, { scene: id, stage, light, arms: !!arms, armed: false }); this.set(null, { light: null, stage: 0 }); }
  // 收掉每個人手上的事（說到一半的話、打開的文件、搬著的東西…）
  fresh() {
    for (const p of this.people()) {
      this.hush(p);
      Object.assign(p.sy, { doc: null, docThen: null, work: null, ask: null, carry: null, pose: 0, cam: null, goal: null, face: null, bodies: [], hush: false, light: null, only: null, looks: null, view: null, item: 0, foe: false, onHurt: null, onDown: null, marks: [], faces: null, pick: null, stage: 0, note: '', vista: 0, shot: null, timer: null, moves: null, onFire: null });
    }
  }
  // 特寫：蓋住畫面的一張近景（台詞、選項照樣疊在上面）；不給 = 收起來
  shot(to, ...a) { for (const p of this.to(to)) p.sy.shot = a.length ? a.concat([(this.shotSeq = (this.shotSeq || 0) + 1)]) : null; }
  // 這一段只有幾秒（畫面上一根燒短的蠟燭）；不給 = 收起來
  timer(to, sec) { for (const p of this.to(to)) p.sy.timer = sec ? { sec, end: this.clock + sec, v: [sec, sec, (this.timeSeq = (this.timeSeq || 0) + 1)] } : null; }
  // 要一個人選：q = 問的話（可以是空的）、opts = [[文字, 灰的嗎], …]、on(第幾個) 每點一次叫一次（灰的也會叫）。沒有時限；不給 opts = 收起來
  // look = 'list'：很多個，排成一張名單
  offer(p, q, opts, on, look) { if (p && p.sy) p.sy.pick = opts ? { n: (this.pickSeq = (this.pickSeq || 0) + 1), q: q || '', opts: opts.map(o => [o[0], o[1] ? 1 : 0]), on, look: look || '' } : null; }
  // 坐著就能按 F 做的事（喝湯…）；不給文字 = 收起來
  ask(p, text, use) { p.sy.ask = text ? { text, use } : null; }
  // 換一個角色的樣子和數值（生命照比例留著）
  turn(key, charId) {
    const p = this.body(key); if (!p) return;
    const k = p.maxHp ? p.hp / p.maxHp : 1;
    p.lo = Object.assign({}, p.lo, { c: charId }); this.room.equip(p); p.hp = Math.max(1, Math.round(p.maxHp * k));
    this.room.rosterDirty = true;
  }
  // 被動「無止境的飢餓」直接設到吃掉 n 個（不出提示、不送升級事件）。這一次升到第幾級就回傳幾（沒有升 = 0）
  feed(key, n) {
    const p = this.body(key), H = p && p.chr.hunger; if (!H) return 0;
    const old = p.hg, was = p.hl;
    // 劇本照自己的門檻升級（V0.44 起對戰的門檻是 3／6／10／15）：什麼時候變大是照演出排的，不跟著對戰的平衡改
    p.dk = n; p.hl = Math.min(H.tiers.length, FEED_AT.filter((at) => n >= at).length); p.hg = CHARS.hungerMods(H, p.hl);
    p.maxHp = Math.max(1, p.maxHp + p.hg.hpAdd - old.hpAdd); p.hp = Math.min(p.hp, p.maxHp);
    if (p.hg.regen > 0 && !(old.regen > 0)) p.hgT = this.room.time + H.regenTick;
    return p.hl > was ? p.hl : 0;
  }
  // 慢慢回復生命（amount 點，sec 秒內回完；還沒回完又來一次就加在一起）
  mend(key, amount, sec) {
    const p = this.body(key); if (!p) return;
    const left = Math.round(amount) + (p.regen ? p.regen.left : 0);
    p.regen = { left, rate: left / sec, acc: 0, until: this.room.time + sec, slot: -1, uid: -1 };
  }
  // 看哪裡：(x, y) 格，或跟著一個角色（代號）；不給 = 回到自己身上
  camera(to, x, y) { this.set(to, { cam: x === undefined || x === null ? null : (typeof x === 'string' ? x : [Math.round(x * T), Math.round(y * T)]) }); }
  light(id, to) { if (to) this.set(to, { light: id }); else { this.world.light = id; this.set(null, { light: null }); } }
  // 把第 i 盞燈熄掉（大家都看得到）；outs(清單) = 直接換成這幾盞
  snuff(i) { const l = this.map.lamps[i]; if (!l || this.world.out.indexOf(i) >= 0) return; this.world.out = this.world.out.concat([i]); this.sfx(null, 'blow', l.x / T, l.y / T); }
  outs(list) { this.world.out = (list || []).slice(); }
  door(id, open) { if (this.map.setDoor(id, open)) return true; return false; }
  // 鎖住：不能走、不能轉向（演出用）；free 解開並開放哪些按鍵
  hold(to) { this.set(to, { lock: true, face: null }); for (const p of this.to(to)) this.calm(p); }
  // 手上正在做的動作都停下來（揮到一半的、蓄力中的、衝鋒中的）；擲出去的武器直接回到手上
  calm(p) {
    const R = this.room;
    p.swing = null; p.blocking = false; p.moving = false; p.kvx = 0; p.kvy = 0; p.firePressT = -1; p.kPressT = [-1, -1, -1];
    if (p.hw) R.cancelHurl(p, R.time, false);
    if (p.od) R.endOnslaught(p, R.time, 1);
    if (p.thrown) { p.thrown = false; R.spears = R.spears.filter(q => q.o !== p.id); R.events.push(['hl', p.id, 9, 0, 0]); }
    if (R.frosts.some(q => q.o === p.id)) { R.frosts = R.frosts.filter(q => q.o !== p.id); R.fxVer++; }
  }
  free(to, allow) { this.set(to, { lock: false, face: null }); if (allow !== undefined) this.set(to, { allow }); }
  emit(to, kind, ...a) {
    if (!to) { this.room.events.push(['sy', 0, kind, ...a]); return; }
    for (const p of this.to(to)) this.room.events.push(['sy', p.id, kind, ...a]);
  }
  sfx(to, name, x, y) { this.emit(to, 'sfx', name, x === undefined ? null : Math.round(x * T), y === undefined ? null : Math.round(y * T)); }
  // 頭上冒一句短短的話（路過聽到的）
  bubble(key, text, sec, to) { const p = this.body(key); if (p && p.alive) this.emit(to || (p.sa && p.sa.only), 'bub', p.id, text, sec || 2.6); }
  // 地上躺著一個人（像素座標、弧度）
  lay(to, key, x, y, ang, dry) { for (const p of this.to(to)) p.sy.bodies = p.sy.bodies.concat([[Math.round(x), Math.round(y), this.charOf(key).idx, r2(ang)].concat(dry ? [1] : [])]); }      // dry = 底下沒有血
  // 地上放一樣東西（座標是格）；同一個代號再放一次 = 換掉，不給種類 = 拿走
  mark(to, id, kind, x, y, deg) {
    for (const p of this.to(to)) {
      const keep = p.sy.marks.filter(m => m.id !== id);
      p.sy.marks = kind ? keep.concat([{ id, v: [kind, Math.round(x * T), Math.round(y * T), r2((deg || 0) * DEG)] }]) : keep;
    }
  }

  // ------------------------------------------------------------------ 台詞
  /*
   * 演一句：l = { who 誰說的（沒有 = 敘述）, text }。時間到、或看著的人都按了「往下」就往下。
   * o: { to 給誰看, time 幾秒, wait 只等這個角色按（其他人看得到就好）, by 由哪一位演員說, gap 說完停多久 }
   */
  *say(l, o) {
    o = o || {};
    const key = o.by || l.who, who = key ? this.body(key) : null, c = key ? this.def.cast[key] : null;      // by：這句由哪一位演員說（同一個角色有兩位的時候）
    const to = this.to(o.to || (who && who.sa && who.sa.only)), n = ++this.lineSeq;
    if (!to.length) return;
    const time = o.time || Math.max(2.1, 1.2 + l.text.length * 0.135);
    const L = [n, c ? c.name : '', c ? (who && who.sy ? who.chr.idx : this.charOf(key).idx) : 0, who ? who.id : 0, l.text, key ? (o.bare ? 3 : 0) : (o.stay ? 2 : 1), r1(time)];      // stay：一直留著，到它回傳 true 為止；bare：只有名字和字，沒有框和頭像
    for (const p of to) { p.sy.line = L; p.sy.next = 0; }
    const seen = () => to.filter(p => p.sy && !p.gone && this.room.players.get(p.sid) === p);
    yield this.until(() => { if (o.stay) return !seen().length || o.stay(); const s = seen().filter(p => !o.wait || p.sy.role === o.wait); return s.length > 0 && s.every(p => p.sy.next === n); }, time);
    for (const p of seen()) if (p.sy.line === L) p.sy.line = null;
    yield o.gap === undefined ? 0.18 : o.gap;
  }
  // 一位玩家找演員閒聊：對方停下來面向他，一句一句講，走遠了就算了。一句是字，或 [誰說的, 字]（自己也有話要說的時候）
  chat(p, key, lines, after) {
    if (p.sy.chat && !p.sy.chat.done) return;
    p.sy.chat = this.run(this.chatting(p, key, lines, after));
  }
  *chatting(p, key, lines, after) {
    const q = this.body(key), a = q ? q.sa : null;
    if (a) a.talk = p;
    try {
      for (const l of lines) {
        const k = typeof l === 'string' ? key : l[0], t = typeof l === 'string' ? l : l[1], w = this.body(k);
        const n = ++this.lineSeq, time = Math.max(2.1, 1.2 + t.length * 0.135);
        const L = [n, this.def.cast[k].name, w && w.sy ? w.chr.idx : this.charOf(k).idx, w ? w.id : 0, t, 0, r1(time)];
        p.sy.line = L; p.sy.next = 0;
        yield this.until(() => !p.sy || p.sy.next === n || !this.close(p, q, 62), time);
        if (!p.sy) return;                                   // 講到一半離開了
        if (p.sy.line === L) p.sy.line = null;
        if (!this.close(p, q, 62)) break;
        yield 0.12;
        if (!p.sy) return;
      }
    } finally { if (a) { a.talk = null; a.hold = this.clock + 0.5; } }
    if (after) after();
  }
  hush(p) { if (!p || !p.sy) return; if (p.sy.chat) { this.stop(p.sy.chat); p.sy.chat = null; } p.sy.line = null; }      // 正式的演出要開始了：閒聊到一半的收掉
  close(p, q, d) { return !!p && !!q && Math.hypot(p.x - q.x, p.y - q.y) <= d; }

  // ------------------------------------------------------------------ 互動
  /*
   * 登記一個可以按 F 的地方。o: { x, y（格）或 at（跟著哪個演員）或 pos()（會換位置的，回傳 [x, y] 或 null；V0.70）, r 多近（像素）, text 或 text(p), show(p) 這個人現在看不看得到, use(p),
   *   pri 優先（預設 1；說話是 0：旁邊同時有事可以做的時候先做事） }。同樣優先的選最近的；瀏覽器用一樣的規則挑出要顯示哪一個（public/js/story.js 的 nearest）
   */
  prop(id, o) { this.props.set(id, Object.assign({ id, r: 22, pri: 1 }, o)); }
  drop(id) { this.props.delete(id); }
  clearProps() { this.props.clear(); }
  propAt(o) { if (o.pos) { const q = o.pos(); return q ? { x: q[0] * T, y: q[1] * T } : null; } if (o.at) { const q = this.body(o.at); return q && q.alive ? q : null; } return { x: o.x * T, y: o.y * T }; }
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
  // F 鍵：只用來和人、東西互動
  use(p) {
    const s = p.sy;
    if (!s || this.over || !this.started || !p.alive) return;
    if (s.doc || s.work) return;                             // 台詞往下、翻頁、放下文件走 onMessage（空白鍵、Enter、點畫面）
    if (s.ask) { if (!s.line) s.ask.use(p); return; }
    const best = this.reach(p, 0) || this.reach(p, 6);      // 瀏覽器畫的位置和這裡差一點點：畫面上看得到提示的時候，按了就要有用
    if (best && !(s.chat && !s.chat.done)) best.use(p);
  }
  // 從畫面上點的（訊息 'y'）：['next', 序號] 這句看完了、['close'] 關掉文件、['alone'] 不等人了、['pick', 第幾次問, 第幾個] 選了這個、['ending', 'full' | 'mild'] 結尾過場的設定（每個人各自一份，跟著人走，換場不會變）
  onMessage(p, d) {
    if (!Array.isArray(d) || typeof d[0] !== 'string' || !p.sy) return false;
    const s = p.sy;
    if (d[0] === 'next') { if (s.line && s.line[0] === d[1]) s.next = d[1]; } else if (d[0] === 'close') { if (s.doc) this.closeDoc(p); } else if (d[0] === 'alone') this.alone();
    else if (d[0] === 'pick') { if (s.pick && !this.over && s.pick.n === d[1] && Number.isInteger(d[2]) && s.pick.opts[d[2]]) s.pick.on(d[2]); }
    else if (d[0] === 'skip') p.sy.skip = this.clock;
    else if (this.def.message && this.def.message(this, p, d)) return true;      // V0.70：這一部自己的訊息
    else if (d[0] === 'ending') p.ending = DATA.CLOSING.list.some(q => q[0] === d[1]) ? d[1] : undefined;
    else return false;
    return true;
  }
  // 做一件要花時間的事（鏟雪…）：這段時間不能走
  work(p, sec, pose, done) { const s = p.sy; if (s.work) return; s.work = { t0: this.clock, until: this.clock + sec, sec, back: s.pose, done }; s.pose = pose; }

  // 文件：找到就收進身上，之後可以再翻出來看
  read(p, id, then) {
    const s = p.sy, k = id.split(':')[0], had = s.docs.find(x => x[0].split(':')[0] === k), d = had && (this.def.fixed || []).indexOf(k) >= 0 ? had : this.def.doc(id);
    if (!d) return;
    if (!had) { s.docs = s.docs.concat([d]); this.emit(p, 'got', d[0], d[1]); } else if (had !== d) this.swap(p, id);
    s.doc = d; s.docThen = then || null; s.docAt = this.clock;
  }
  // 身上那一份換成另一個版本（同一個代號、冒號後面不一樣）；沒有撿過就算了
  swap(p, id) { const d = this.def.doc(id), k = id.split(':')[0]; if (d && p && p.sy) p.sy.docs = p.sy.docs.map(x => (x[0].split(':')[0] === k ? d : x)); }
  // 貼在牆上、放在桌上的：看完就放回去，不收進身上
  peek(p, id, then) { const d = this.def.doc(id); if (!d) return; p.sy.doc = d; p.sy.docThen = then || null; p.sy.docAt = this.clock; }
  closeDoc(p) { const f = p.sy.docThen; p.sy.doc = null; p.sy.docThen = null; if (f) f(p); }

  // ------------------------------------------------------------------ 對戰規則的接點（room.js 呼叫）
  frozen(p) { const s = p.sy; return !!s && (s.lock || !!s.work || !!s.doc); }
  // 身體面向哪裡由演出決定（只能往後退的時候也是：moves = 可以走的那幾個方向，V0.28）
  steered(p) { return this.frozen(p) || (!!p.sy && p.sy.moves !== null); }
  // 這一刻哪些按鍵有用（room.applyInput）；onFire = 按下攻擊的時候叫一次，不會真的打出去
  gate(p, bits) {
    const s = p.sy; if (!s) return bits;
    if (this.frozen(p) || this.over) return 0;
    let b = bits & (MOVE_BITS | (s.carry || s.moves !== null ? 0 : IN.SPRINT) | s.allow);
    if (s.moves !== null) b &= ~MOVE_BITS | s.moves;
    if (s.keys) { let down = 0; for (const k in s.keys) { const n = +k; if (b & n) { b &= ~n; down |= n; if (!(s.held & n)) { s.held |= n; s.keys[k](p); } } } s.held = down; }      // V0.70
    if (s.onFire) { const on = (b & IN.FIRE) !== 0; b &= ~IN.FIRE; if (on && !s.firing) { s.firing = true; s.onFire(p); } else if (!on) s.firing = false; }
    return b;
  }
  moveMult(p) { const s = p.sy; return !s ? 1 : (this.frozen(p) ? 0 : (s.moves !== null ? BACK : (s.carry ? 0.78 : 1))); }
  // 打得到誰：只有演出說是對手的那幾個、而且是先來的那位打的
  canHurt(v, a) { const q = v.sa || v.sy; return !!(q && q.foe && a && a.sy && a.sy.role === 'lead' && !this.over); }
  // 不會互相打到（各種攻擊找目標時先問這個：站在旁邊的人掃不到）
  ally(a, b) { return !this.canHurt(a, b) && !this.canHurt(b, a); }
  hurt(v, a) { const f = (v.sa || v.sy).onHurt; if (f) f(v, a); }
  // 被打倒：不記擊殺、不掉東西，交給演出
  killed(v, a) { const q = v.sa || v.sy, f = q.onDown; if (v.sa) this.fallen(v.sa, a); if (f) f(v, a); }
  // 這個事件要不要送給這個人：true / false；undefined = 照一般的規則。畫面全黑的人聽不到場上的聲音
  sees(p, e) {
    const k = e[0];
    if (k === 'sy') return e[1] === 0 || e[1] === p.id;
    if (k === 'left' || k === 'gone' || k === 'back') return true;
    if (k === 'spawn' || k === 'die' || k === 'w' || k === 'combo') return false;
    if ((k === 'hit' || k === 'sw') && (!this.visible(p, this.room.byId.get(e[1])) || (k === 'hit' && !this.visible(p, this.room.byId.get(e[2]))))) return false;      // 看不到的人打出來的、挨打的
    const s = p.sy;
    return s && s.black && s.black[0] >= 1 ? false : undefined;
  }

  // ------------------------------------------------------------------ 送給瀏覽器
  // 名單裡的角色：在這個人眼裡換了樣子的（guise；自己也可以）換成那一個，看不到的不列
  roster(p, ro) {
    if (!p.sy) return ro;
    const role = p.sy.role, out = [];
    for (const r of ro) {
      const q = this.room.byId.get(r[0]), a = q ? q.sa || q.sy : null, c = a && a.looks ? a.looks[role] : null;
      if (q && !this.visible(p, q)) continue;
      if (!c) { out.push(r); continue; }
      const n = r.slice(); n[6] = CHARS.get(c).idx; out.push(n);
    }
    return out;
  }
  // 快照裡每個人的那一列：看不到的不送、在這個人眼裡面向別的地方的換掉（room.broadcast）
  rows(p, rows) {
    if (!p.sy) return rows;
    const of = r => this.room.byId.get(r[0]), turned = r => { const q = of(r), a = q && q !== p && (q.sa || q.sy), v = a && a.view && a.view[p.sy.role]; return v && v.deg !== undefined ? v.deg * DEG : null; };
    if (rows.every(r => this.visible(p, of(r)) && turned(r) === null)) return rows;
    return rows.filter(r => this.visible(p, of(r))).map(r => { const d = turned(r); if (d === null) return r; const n = r.slice(); n[3] = r2(d); return n; });
  }
  snap(p) {
    const s = p.sy, w = this.world;
    if (!s) return null;
    const o = { sc: w.scene, ro: s.role, lt: s.light || w.light, sg: s.stage || w.stage, dr: this.map.doorBits() };
    if (!this.started) o.wt = [this.code];
    if (this.over) o.nd = [this.why];
    if (s.end) o.nd = s.end;
    if (s.panel) o.pn = s.panel;
    if (s.panel && s.kills) o.kl = s.kills;
    if (s.spent) o.hz = 1;
    if (s.pick) o.op = [s.pick.n, s.pick.q, s.pick.opts].concat(s.pick.look ? [s.pick.look] : []);
    if (s.note) o.nt = s.note;
    if (s.vista) o.vs = s.vista;
    if (s.tasks) o.tk = s.tasks;
    if (s.line) o.ln = s.line;
    if (s.doc) o.dc = s.doc;
    if (s.docs.length) o.dl = s.docs;
    if (s.black) o.bg = s.black;
    if (s.lock) o.lk = 1;
    if (s.allow) o.al = s.allow;
    if (s.moves !== null) { o.mv = BACK; o.bk = s.moves; } else if (s.carry) o.mv = 0.78;
    const cam = typeof s.cam === 'string' ? (this.body(s.cam) ? [this.body(s.cam).id] : null) : s.cam;
    if (cam) o.cm = cam;
    if (s.hush) o.hu = 1;
    if (w.arms) o.ar = 1; else if (w.armed) o.ah = 1;
    if (s.ask) o.as = [s.ask.text];
    if (s.goal && !s.lock && !s.doc) o.go = s.goal(p).map(q => (q.length === 1 ? q : [Math.round(q[0] / 8) * 8, Math.round(q[1] / 8) * 8]));
    if (s.work) o.wk = [s.work.sec, r1(s.work.t0)];
    if (s.bodies.length) o.bd = s.bodies;
    if (this.def.nameFor) {
      const nm = [];
      for (const q of this.room.players.values()) { const n = this.def.nameFor(this, p, q); if (n) nm.push([q.id, n]); }
      if (nm.length) o.nm = nm;
    }
    if (this.started && !this.closing && this.people().some(q => q.gone)) o.ps = 1;
    const pr = this.propsFor(p); if (pr.length) o.pr = pr;
    const hd = [], it = [], nf = [];
    for (const q of this.room.players.values()) {
      const a = q.sa || q.sy; if (!q.alive || !a || !this.visible(p, q)) continue;
      const w = a.view && a.view[s.role], n = w && w.pose !== undefined ? w.pose : a.pose, g = w && w.item !== undefined ? w.item : a.item;
      if (n) hd.push([q.id, n]);
      if (g) it.push([q.id, g]);
      if (a.only && !this.def.prints) nf.push(q.id);
    }
    if (hd.length) o.hd = hd;
    if (it.length) o.it = it;
    if (nf.length) o.nf = nf;
    if (nf.length && w.thin) o.ns = 1;
    if (w.out.length) o.lo = w.out;
    if (w.feet) { const q = this.body(this.def.roles.lead); if (q && q.alive) o.ft = [q.id, w.feet]; }
    if (s.breath) o.br = [s.breath, p.ending === 'mild' ? 0 : 1];
    if (s.marks.length) o.mk = s.marks.map(m => m.v);
    if (s.faces) o.fc = s.faces;
    if (s.skin) o.sk = s.skin;
    if (s.shot) o.cu = s.shot;
    if (this.def.hud) { const q = this.def.hud(this, p); if (q) o.kz = q; }
    if (s.timer) { if (!s.sent) s.timer.v = [s.timer.sec, r1(Math.max(0, s.timer.end - this.clock)), s.timer.v[2] + 0.5]; o.cd = s.timer.v; }      // 重新連上的人：從現在剩的開始算
    const ids = keys => keys.map(k => this.body(k)).filter(q => q && q.alive && this.visible(p, q)).map(q => q.id);
    if (w.quiet.length) { const l = ids(w.quiet); if (l.length) o.qt = l; }
    if (w.stiff && w.stiff[1]) { const l = ids([w.stiff[0]]); if (l.length) o.sf = [l[0], w.stiff[1]]; }
    return this.changes(s, o);
  }
  // 和上一次送的比，只留有變的（都沒變 = null）
  changes(s, o) {
    const out = {}, old = s.sent; let any = false;
    if (!old) { s.sent = {}; out.f = 1; any = true; }
    for (const k of Object.keys(o)) { const j = JSON.stringify(o[k]); if (s.sent[k] !== j) { s.sent[k] = j; out[k] = o[k]; any = true; } }
    const off = Object.keys(s.sent).filter(k => o[k] === undefined);
    if (off.length) { for (const k of off) delete s.sent[k]; out.x = off; any = true; }
    return any ? out : null;
  }
  info() { return { script: this.script, seats: this.seats, code: this.code }; }

  // 測試指令（testHooks）：{ cmd: 'story', … }
  debug(p, d) {
    if (d.jump) { this.jump(d.jump); }
    if (d.put) { const q = d.key ? this.body(d.key) : p; if (q) { q.x = d.put[0] * T; q.y = d.put[1] * T; q.hFrom = this.room.tick; } }
    if (d.warp) this.clock += d.warp;
    if (this.def.debug && d.kz) this.def.debug(this, p, d.kz);
    const s = p.sy || {};
    return {
      started: this.started, over: this.over, why: this.why, clock: r2(this.clock), scene: this.world.scene, role: s.role, panel: s.panel, tasks: s.tasks, line: s.line, doc: s.doc, docs: (s.docs || []).map(x => x[0]),
      lock: !!s.lock, allow: s.allow, carry: s.carry, work: !!s.work, ask: s.ask ? s.ask.text : null, black: s.black, end: s.end, hush: !!s.hush, bodies: s.bodies, pose: s.pose, props: p.sy ? this.propsFor(p) : [],
      doors: this.map.doors.filter(x => x.open).map(x => x.id), mem: Object.assign({}, this.mem),
      cast: Array.from(this.actors.values()).filter(a => a.p.alive).map(a => [a.key, a.p.id, r1(a.p.x / T), r1(a.p.y / T), a.p.hp, a.pose || 0, a.path ? 1 : 0, a.only || '', a.item || 0, a.foe ? 1 : 0]),
      marks: s.marks, faces: s.faces, out: this.world.out, feet: this.world.feet, thin: this.world.thin, breath: s.breath, pick: s.pick ? [s.pick.n, s.pick.q, s.pick.opts].concat(s.pick.look ? [s.pick.look] : []) : null, kills: s.kills, vista: s.vista, note: s.note, stage: s.stage || this.world.stage, light: s.light || this.world.light, ending: p.ending || '', closing: this.closing, skin: s.skin, shot: s.shot, timer: s.timer ? r1(s.timer.end - this.clock) : null
    };
  }
  // 直接跳到某一場（測試、從選單接著玩）
  jump(id) {
    if (this.def.scenes.indexOf(id) < 0) return;
    for (const h of this.cos.slice()) this.stop(h);
    this.cos = []; this.at = id; this.over = false; this.closing = false;
    if (!this.started) { this.seats = 1; this.begin(); return; }
    this.def.setup(this);
    this.main = this.run(this.def.main(this));
  }
}

installFight(Story);

module.exports = { Story, cleanOptions, SCRIPTS };
