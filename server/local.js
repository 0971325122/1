'use strict';
/*
 * PIXEL ARENA V0.2.2 - 單機模式的「本機伺服器」
 *
 * 把伺服器的對戰模擬（server/room.js，一行都沒改）整個搬到瀏覽器裡跑，再放進電腦對手（server/bots.js）。
 * 對前端提供和 Socket.IO 一樣的介面：socket.on(名稱, 函式)、socket.emit(名稱, 資料, 回應函式)、'connect'、'disconnect'，
 * 所以前端的 net.js 不用改就能接上；處理每個訊息的規則照 server/index.js（名字清理、模式與地圖檢查、Loadout.normalize…）。
 *
 * 跟連線版的差別：
 *   ・沒有網路：訊息在同一個網頁裡傳，但一樣是非同步、一樣會複製一份（跟經過網路的 JSON 相同），前端拿不到伺服器的物件。
 *   ・一個網頁只有一間房：真人玩家 + 指定數量的電腦對手。
 *   ・沒有資料庫：玩家資料、統計、排行榜都不保存（回應 db:false，跟沒開資料庫的連線伺服器一樣）。
 *   ・可以暫停：paused = true 時整個世界停住（切到別的分頁、打開設定時）。
 *
 * 在 Node 裡也能直接用（測試就是這樣跑的）：
 *   const { LocalServer } = require('./server/local.js');
 *   const srv = new LocalServer({ bots: 5, level: 'normal', defer: (f) => f() });
 *   const sock = srv.socket(); sock.on('s', ...); sock.connect(); sock.emit('join', { mode: 'ffa' }, cb);
 *   srv.step();   // 推進一個 tick（1/30 秒）
 */
const CFG = require('../shared/config.js');
const MODES = require('../shared/modes.js');
const MAPS = require('../shared/maps.js');
const { Loadout } = require('../shared/weapons.js');
const { Room } = require('./room.js');
const { cleanOptions: cleanStory } = require('./story.js');
const Bots = require('./bots.js');
const Levels = require('./botlevels.js');
const Lineup = require('./lineup.js');
const Draft = require('./draft.js');
const { Teams } = require('./teams.js');

const BOT_COUNTS = [1, 3, 5, 7, 11, 15];
const MAX_PLAYERS = 16;
const STEP_MS = 1000 / CFG.TICK_RATE;
const LATE_MS = 24;                            // 兩幀隔這麼久就算晚到（60 Hz 是 16.7，掉一格是 33.3）

function cleanName(raw) {                     // 和 server/index.js 一樣
  let s = typeof raw === 'string' ? raw : '';
  s = s.replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, CFG.NAME_MAX).join('');
  if (!s) s = '玩家' + Math.floor(100 + Math.random() * 900);
  return s;
}
// 模擬經過網路：一律複製一份（JSON 規則和 Socket.IO 一樣）
function wire(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function defaultDefer(f) {
  if (typeof queueMicrotask === 'function') queueMicrotask(f);
  else Promise.resolve().then(f);
}
function randKey(rnd) { let s = ''; for (let i = 0; i < 24; i++) s += Math.floor(rnd() * 16).toString(16); return s; }
// 限時活動的模式開不開（V0.22）：照伺服器在 /solo/sim.js 前面附的那一行（PA_EVENT：開關和伺服器的時間）；單獨的單機版沒有伺服器，就看這台裝置的日期
const EV = (typeof self !== 'undefined' && self.PA_EVENT) || {}, EV_T0 = Date.now();
function eventNow() { return Number.isFinite(EV.now) ? EV.now + (Date.now() - EV_T0) : Date.now(); }
function clampInt(v, lo, hi, d) { v = Number(v); if (!Number.isFinite(v)) return d; return Math.max(lo, Math.min(hi, Math.round(v))); }

// ------------------------------------------------------------------ 前端拿到的 socket（取代 Socket.IO 的用戶端）
let sockSeq = 0;
class ClientSocket {
  constructor(server) {
    this.server = server;
    this.id = 'local-' + (++sockSeq);
    this.connected = false;
    this.handlers = Object.create(null);
    const self = this;
    // net.js 的 debugDrop() 會呼叫 socket.io.engine.close()：模擬網路突然斷掉，之後自動重連
    this.io = { engine: { close() { self.drop(); } } };
    // 給房間用的「伺服器端 socket」：房間呼叫 emit('s', 快照) 就送到前端
    this.peer = { id: this.id, emit: (name, data) => self.deliver(name, [data]) };
  }
  on(name, fn) { (this.handlers[name] || (this.handlers[name] = [])).push(fn); return this; }
  off(name, fn) { const a = this.handlers[name]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } return this; }
  fire(name, args) {
    const a = this.handlers[name];
    if (!a) return;
    for (const fn of a.slice()) {
      try { fn.apply(null, args); } catch (e) { this.server.report(e); }
    }
  }
  // 伺服器 → 前端
  deliver(name, args) {
    if (!this.connected) return;
    const data = wire(args);
    this.server.defer(() => { if (this.connected) this.fire(name, data); });
  }
  // 前端 → 伺服器
  emit(name) {
    const args = Array.prototype.slice.call(arguments, 1);
    let cb = null;
    if (args.length && typeof args[args.length - 1] === 'function') cb = args.pop();
    if (!this.connected) return this;
    const data = wire(args);
    const ack = cb ? (res) => { const r = wire(res); this.server.defer(() => cb(r)); } : null;
    this.server.defer(() => { if (this.connected) this.server.handle(this, name, data, ack); });
    return this;
  }
  timeout() { return this; }
  connect() {
    if (this.connected || this.connecting) return this;
    this.connecting = true;
    this.server.whenReady(() => {
      this.connecting = false;
      if (this.connected) return;
      this.connected = true;
      this.server.attach(this);
      this.fire('connect', []);
    });
    return this;
  }
  // 前端主動斷線（Socket.IO 的 disconnect()）
  disconnect() {
    if (!this.connected) return this;
    this.connected = false;
    this.server.detach(this, 'client namespace disconnect');
    this.server.defer(() => this.fire('disconnect', ['io client disconnect']));
    return this;
  }
  close() { return this.disconnect(); }
  // 模擬網路中斷：房間保留角色，0.3 秒後自動重連（跟 Socket.IO 的自動重連一樣）
  drop() {
    if (!this.connected) return;
    this.connected = false;
    this.server.detach(this, 'transport close');
    this.server.defer(() => this.fire('disconnect', ['transport close']));
    setTimeout(() => this.connect(), 300);
  }
}

// ------------------------------------------------------------------ 本機伺服器
const CASINO_KEY = 'pa_casino_member';      // V0.56：單機的賭場會員資料存在這個瀏覽器
class LocalServer {
  constructor(opts) {
    opts = opts || {};
    this.botCount = clampInt(opts.bots, 0, MAX_PLAYERS - 1, 5);
    this.level = Levels.clean(opts.level, 'normal');      // 對手難度
    this.mate = Levels.clean(opts.mate, null);            // 隊友難度（V0.32）；null = 沒有分開設定，跟對手一樣（以前的設定就是這樣）
    this.rnd = opts.rnd || Math.random;
    this.defer = opts.defer || defaultDefer;
    this.onError = opts.onError || null;
    this.eventForce = opts.event || EV.force || 'auto';      // 'on' | 'off' | 'auto'
    this.now = opts.now || eventNow;
    this.room = null;
    this.pick = null;                  // V0.72：還在選角的那一場（房間先開好、還不推進；server/draft.js）
    this.clients = new Map();          // socket.id -> { sock, player }
    this.brains = [];
    this.paused = false;
    this.tight = 0;                                      // 空檔不夠用：接下來幾刻自己安排夢魘什麼時候想（early）
    this.late = 0; this.light = 0;                       // 最近有幾成的幀晚到、接下來幾刻夢魘少想一點（V0.32）
    this.acc = 0;
    this.ready = true;
    this.waiting = [];
    this.roomSeq = 1;
    this.errors = 0;
  }

  // 下一場（下次加入）要用的設定
  configure(o) {
    o = o || {};
    if (o.bots !== undefined) this.botCount = clampInt(o.bots, 0, MAX_PLAYERS - 1, this.botCount);
    if (Levels.has(o.level)) this.level = o.level;
    if (Levels.has(o.mate)) this.mate = o.mate;
    const hz = this.room && this.room.sides;             // V0.22 兩隊對抗：下一次補人就照新的設定
    if (hz) { hz.resize(this.botCount); hz.relevel(this.level, this.mateLevel); }
    return { bots: this.botCount, level: this.level, mate: this.mateLevel };
  }

  get mateLevel() { return this.mate || this.level; }
  socket() { return new ClientSocket(this); }
  whenReady(fn) { if (this.ready) this.defer(fn); else this.waiting.push(fn); }
  report(e) { this.errors++; if (this.onError) this.onError(e); else if (typeof console !== 'undefined') console.error(e); }

  attach(sock) { if (!this.clients.has(sock.id)) this.clients.set(sock.id, { sock, player: null }); }
  detach(sock, reason) {
    const c = this.clients.get(sock.id);
    if (!c) return;
    // 主動斷線 = 離開；其他原因先保留角色等重連（和 server/index.js 一樣）
    this.leaveRoom(c, reason !== 'client namespace disconnect' && reason !== 'server namespace disconnect');
    this.clients.delete(sock.id);
  }

  leaveRoom(c, keep) {
    if (c.picker) { const m = c.picker; c.picker = null; this.pick = null; m.draft.drop(m); return; }      // V0.72：選角中離開
    if (!c.player || !this.room) { c.player = null; return; }
    if (keep) this.room.detachPlayer(c.sock.id);
    else this.room.removePlayer(c.sock.id);
    c.player = null;
    // 房裡沒有真人了：整間房收掉（電腦對手跟著離開）
    let humans = 0;
    for (const p of this.room.players.values()) if (!p.bot) humans++;
    if (!humans) this.closeRoom();
  }

  closeRoom() { this.room = null; this.brains = []; }

  // 伺服器請大家回大廳（跟連線版一樣：先送原因，再由伺服器這邊切斷；前端會自己連回來）
  kickAll(msg) {
    for (const c of [...this.clients.values()]) {
      const s = c.sock;
      if (!c.player) continue;
      s.deliver('kick', [msg]);
      this.defer(() => { s.connected = false; this.detach(s, 'server namespace disconnect'); s.fire('disconnect', ['io server disconnect']); });
    }
  }

  modeOpen(id) { return MODES.open(id, this.now(), this.eventForce); }
  events() { const o = {}; for (const id of MODES.order) if (MODES.get(id).event) o[id] = this.modeOpen(id); return o; }

  // 處理前端送來的訊息（規則照 server/index.js）
  handle(sock, name, args, cb) {
    const c = this.clients.get(sock.id);
    if (!c) return;
    const fn = cb || function () {};
    const data = args[0];
    try {
      switch (name) {
        case 'hello':
          if (!data || typeof data !== 'object') { fn({ ok: false, error: '格式不正確' }); return; }
          fn({ ok: true, db: false, name: cleanName(data.name), reason: '單機模式' });
          return;
        case 'profile': fn({ ok: false, db: false }); return;
        case 'saveLoadouts': fn({ ok: false, db: false, error: '單機模式的配置只存在這個瀏覽器' }); return;
        case 'title': fn({ ok: false }); return;
        case 'board': fn({ ok: true, db: false, sort: data && typeof data.sort === 'string' ? data.sort : 'kills', rows: [], matches: [] }); return;
        case 'caps': fn({ ok: true, testChars: !!(data && typeof data === 'object' && data.tk), solo: true, codeSet: true, events: this.events(), adminSet: true, admin: c.admin === true }); return;      // 單機：網址有 test 就開放測試用角色（只有自己和電腦對手）
        case 'join': this.join(c, data, fn); return;
        case 'leave': this.leaveRoom(c, false); fn({ ok: true }); return;
        case 'pk': if (c.picker) c.picker.draft.take(c.picker, data); return;      // V0.72 選角
        case 'i': if (c.player && this.room) this.room.onInput(c.player, data); return;
        case 'w': if (c.player && this.room) this.room.onSwitch(c.player, data); return;
        case 'r': if (c.player && this.room) this.room.onReload(c.player); return;
        case 'u': if (c.player && this.room) this.room.onUse(c.player); return;
        case 'k': if (c.player && this.room) this.room.onPick(c.player, data); return;      // V0.21 煙囪選單
        case 'c': if (c.player && this.room) { const r = this.room.onSay(c.player, data); if (r) fn(r); } return;      // V0.42 真人說話
        case 'z': if (c.player && this.room && this.room.casino) this.room.casino.onMessage(c.player, data); return;      // V0.56 賭場
        case 'y': if (c.player && this.room && this.room.story) this.room.story.onMessage(c.player, data); return;      // V0.13 劇本
        // V0.36.2 管理員指令（神父的控制台）：單機版沒有代碼，網址有加 &test（前端送 tu）才開放；檢查和執行跟線上是同一份（server/admin.js）
        case 'adm':
          if (!data || typeof data !== 'object') { fn({ ok: false, msg: '格式不正確' }); return; }
          if (data.a === 'auth') { c.admin = data.tu === 1; fn(c.admin ? { ok: true, solo: true } : { ok: false, reason: 'solo', solo: true }); return; }
          if (data.a === 'out') { c.admin = false; fn({ ok: true }); return; }
          if (data.a === 'run') {
            if (!c.player || !this.room) { fn({ ok: false, msg: '要先進入對戰' }); return; }
            fn(this.room.adminRun(c.player, data.line, { admin: c.admin === true, ip: 'solo' }));
            return;
          }
          fn({ ok: false, msg: '格式不正確' });
          return;
        case 'pg': return;                    // 不回應延遲測量：單機沒有網路延遲，畫面也就不顯示延遲
        default: return;
      }
    } catch (e) { this.report(e); }
  }

  join(c, data, fn) {
    if (c.player || c.picker) { fn({ ok: false, error: '已經在房間裡了' }); return; }
    if (data !== undefined && data !== null && typeof data !== 'object') { fn({ ok: false, error: '格式不正確' }); return; }
    data = data || {};
    const name = cleanName(data.name);
    const r0 = this.room;

    // 重新連線（debugDrop 之後）：接回原本的角色
    if (r0 && data.resume && typeof data.resume === 'object' && typeof data.resume.rk === 'string' && data.resume.room === r0.id) {
      const p0 = r0.resumePlayer(data.resume.rk, c.sock.peer);
      if (p0) {
        c.player = p0;
        fn(Object.assign({ ok: true, resumed: true, id: p0.id, room: r0.id, name: p0.name, max: r0.maxPlayers, tick: r0.tick,
          tickRate: CFG.TICK_RATE, version: CFG.VERSION, rk: p0.rk }, r0.info(p0)));
        return;
      }
    }

    const mode = MODES.get(data.mode) ? data.mode : 'ffa';
    if (MODES.get(mode).trial && !data.tk) { fn({ ok: false, error: '「' + MODES.get(mode).name + '」還在製作中，還沒開放' }); return; }      // V0.56
    if (!this.modeOpen(mode)) { fn({ ok: false, error: '「' + MODES.get(mode).name + '」的活動已經結束了', events: this.events() }); return; }      // V0.22
    const mapId = typeof data.map === 'string' && MAPS.byId[data.map] ? data.map : null;
    // 單機設定也可以跟著加入一起送（solo.js 會帶上），不送就用目前的設定
    if (data.solo && typeof data.solo === 'object') this.configure(data.solo);

    const story = MODES.get(mode).story ? Object.assign(cleanStory(data.story), { seats: 1 }) : null;      // V0.13：單機的劇本只有自己一個人，沒有電腦對手
    const room = new Room('solo' + (this.roomSeq++), { maxPlayers: story ? 1 : MAX_PLAYERS, mode, map: mapId, boss: data.boss, story, hooks: { onCasino: (pid, d) => { try { localStorage.setItem(CASINO_KEY, JSON.stringify(d)); } catch (e) { /* 無痕模式：不存 */ } } },
      level: this.level, mate: this.mateLevel, team: Teams.sizeFor(MODES.get(mode), this.botCount), eventOpen: () => this.modeOpen(mode) });   // 每一場一個新編號：舊的重連金鑰不會接到新的一場
    room.solo = { bots: this.botCount, level: this.level, mate: this.mateLevel };
    const loadout = Loadout.normalize(data.loadout && typeof data.loadout === 'object' ? data.loadout : null, { testChars: !!data.tk });
    // V0.72：先選角（劇本的角色是固定的，跳過）。選好了 server/draft.js 才叫 enter()
    if (data.pick && !story) {
      this.room = null; this.brains = []; this.pick = room;
      const m = { sock: c.sock.peer, name, loadout, tests: !!data.tk, enter: (q, mates) => { c.picker = null; this.pick = null; const res = this.enter(c, room, name, q.loadout, data, mates, q.team); q.player = c.player; return res.ok ? res : null; } };
      c.picker = m; fn({ ok: true, pick: Draft.open(room, m, { level: this.level, mate: this.mateLevel, bots: this.botCount, rnd: this.rnd }) }); return;
    }
    fn(this.enter(c, room, name, loadout, data));
  }

  // 進場。mates、team（V0.72）：選角的時候講好的電腦隊友（沒有就照原本的抽）、哪一隊
  enter(c, room, name, loadout, data, mates, team) {
    const story = room.story; this.room = room; this.brains = [];
    const rk = randKey(this.rnd);
    const p = room.addPlayer(c.sock.peer, name, { loadout, pid: null, rk, team });
    if (!p) { this.closeRoom(); return { ok: false, error: '建立對戰失敗' }; }
    c.player = p;
    if (story) room.story.onMessage(p, ['ending', data.story && data.story.ending]);      // 結尾過場的設定（同 server/index.js）
    if (room.sides) room.sides.sync();                   // V0.22 兩隊對抗：補位的電腦由房間自己管（server/teams.js），每一隊的人數照大廳選的電腦數量
    else if (room.casino) { room.casino.enter(p, { test: true }); try { room.casino.member(p, JSON.parse(localStorage.getItem(CASINO_KEY) || 'null')); } catch (e) { /* 沒有存過 */ } }      // V0.56 賭場：沒有電腦對手；單機要加 ?test 才進得來，所以一定可以調會員等級試走
    else if (!story) this.addBots(this.botCount, room.coop ? mates : null);
    return Object.assign({ ok: true, id: p.id, room: room.id, name, max: room.maxPlayers, tick: room.tick, tickRate: CFG.TICK_RATE,
      version: CFG.VERSION, rk, solo: { bots: this.bots, level: this.level, mate: this.mateLevel } }, room.info(p));
  }

  get bots() { return this.room && this.room.sides ? this.room.sides.bots.length : this.brains.length; }

  addBots(n, as0) {
    const room = this.room;
    const names = Bots.NAMES.slice();
    for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); const t = names[i]; names[i] = names[j]; names[j] = t; }
    const start = Math.floor(this.rnd() * Bots.ARCHETYPES.length);
    // V0.49：夢魘隊友看隊上缺什麼定位來挑角色（喪屍、Boss）
    const mates = room.coop && Levels.picks(this.mateLevel) ? Bots.ARCHETYPES.map((a, i) => i).filter((i) => room.mode.id !== 'boss' || Bots.ARCHETYPES[i].boss !== false).map((i) => [this.rnd(), i]).sort((a, b) => a[0] - b[0]).map((q) => q[1]) : null, have = [...room.players.values()].filter((p) => !p.zb).map((p) => ({ c: p.chr.id }));
    for (let i = 0; i < n && !room.full; i++) {
      const seat = mates ? Lineup.pick(mates, have, n) : -1, pal = as0 && as0[i], as = pal ? pal.loadout : seat >= 0 ? Bots.loadoutOf(seat) : null; if (as) have.push({ c: as.c });
      const sock = { id: 'bot-' + (i + 1), emit() {} };
      const name = pal ? pal.name : Bots.NAME_PREFIX + (names[i % names.length] || ('電腦' + (i + 1)));
      const p = room.addPlayer(sock, name, { loadout: as || Bots.pickLoadout(this.rnd, start + i, room.mode.id), pid: null, rk: null });
      if (!p) break;
      this.brains.push(Levels.make(room, p, room.coop ? this.mateLevel : this.level, this.rnd));      // V0.32：合作的模式（喪屍、Boss）裡電腦是隊友
    }
  }

  // 推進一個 tick：電腦對手先決定這一刻的操作 → 房間模擬 → 把快照送給前端
  step() {
    const room = this.room;
    if (this.pick) { try { Draft.tick(this.pick, 1 / CFG.TICK_RATE); } catch (e) { this.report(e); } return; }      // V0.72：還在選角，房間不推進
    if (!room) return;
    if (this.undecided) this.tight = 90; else if (this.tight > 0) this.tight--;      // 模擬的時候還有人沒想好 = 空檔不夠用：接下來 3 秒改回自己安排（early）
    if (this.light > 0) this.light--;
    for (const b of this.crew) if (b.ease) b.ease(this.light > 0);
    try {
      // V0.36.2 管理員指令：clear 收掉的電腦，腦也跟著收；freeze 的時候不讓它們決定操作（room.adminTick 會讓它們什麼都不按）
      if (room.adm && room.adm.dropped) { this.brains = this.brains.filter((b) => room.players.get(b.p.sid) === b.p); room.adm.dropped = false; }
      if (!(room.adm && room.adm.frozen)) for (const b of this.brains) b.tick();
      room.step();
      // 被打到的電腦對手：記下是誰打的（事件在 broadcast 時才會清掉）
      for (const e of room.events) {
        if (e[0] !== 'hit' || !e[2]) continue;
        const v = room.byId.get(e[1]);
        if (v && v.bot) { const b = this.brains.find((x) => x.p === v); if (b) b.hurt(e[2]); }
      }
      room.broadcast();
      if (room.shut) { this.kickAll(room.shut); return; }      // V0.22：限時活動結束、最後一場也打完了
      // 真人斷線太久被房間移除：整間房收掉
      if (room.tick % CFG.TICK_RATE === 0) {
        let humans = 0;
        for (const p of room.players.values()) if (!p.bot) humans++;
        if (!humans && this.room === room) this.closeRoom();
      }
    } catch (e) { this.report(e); }
  }

  // 依實際經過的時間推進（瀏覽器的計時器用）；卡太久就放棄追趕，不會一次衝很多 tick
  // spare = 瀏覽器會在空檔叫 think()：平常就不用在這裡先想
  advance(ms, spare) {
    if (this.paused || !(this.room || this.pick)) { this.acc = 0; return 0; }
    this.acc += ms;
    if (this.acc > STEP_MS * 8) this.acc = STEP_MS * 8;
    // 畫面跟不上（最近一秒左右，八幀裡有一幀以上晚到）：接下來 20 秒夢魘少想一點，之後再試試看。只看裝置快慢，每個夢魘都一樣，和場上發生什麼事無關
    this.late += ((ms > LATE_MS ? 1 : 0) - this.late) * 0.02;
    if (this.late > 0.12) this.light = 600;
    let n = 0;
    while (this.acc >= STEP_MS) { this.acc -= STEP_MS; this.step(); n++; }
    if (!n && ms > 0 && !(spare && !this.tight)) this.early(Math.ceil((STEP_MS - this.acc) / ms));
    return n;
  }
  // 會提早想的電腦（夢魘）先把下一刻想好，工作才不會全部擠在模擬的那一幀（V0.32）。什麼時候想結果都一樣：看的是同一個畫面。
  // 有空檔就叫 think()，一次想一個（瀏覽器畫完一幀、下一幀還沒開始的時候；public/js/solo.js）；
  // 還沒想好的，在沒有模擬的那一幀想（left = 到下一刻之前還有幾幀，含這一幀，照這個分成幾份）；再來不及就等模擬的時候才想。
  get crew() { return !this.room ? [] : this.room.sides ? this.room.sides.bots : this.brains; }
  get undecided() { let n = 0; for (const b of this.crew) if (b.early && !b.ready) n++; return n; }
  think() { for (const b of this.crew) if (b.early && !b.ready) { b.early(); return true; } return false; }
  early(left) { for (let n = Math.ceil(this.undecided / Math.max(1, left)); n > 0 && this.think(); n--); }

  // 給測試和除錯看的
  get human() { for (const c of this.clients.values()) if (c.player) return c.player; return null; }
  info() {
    const r = this.room;
    return {
      room: r ? r.id : null, mode: r ? r.mode.id : null, map: r ? r.map.id : null, tick: r ? r.tick : 0,
      state: r ? r.match.state : -1, round: r ? r.match.round : 0, players: r ? r.players.size : 0,
      bots: this.bots, level: this.level, mate: this.mateLevel, paused: this.paused
    };
  }
}

module.exports = { LocalServer, ClientSocket, BOT_COUNTS, cleanName, Bots, Levels, STEP_MS };
