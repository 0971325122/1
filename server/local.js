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

const BOT_COUNTS = [1, 3, 5, 7, 11, 15];
const MAX_PLAYERS = 16;
const STEP_MS = 1000 / CFG.TICK_RATE;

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
class LocalServer {
  constructor(opts) {
    opts = opts || {};
    this.botCount = clampInt(opts.bots, 0, MAX_PLAYERS - 1, 5);
    this.level = Bots.LEVELS[opts.level] ? opts.level : 'normal';
    this.rnd = opts.rnd || Math.random;
    this.defer = opts.defer || defaultDefer;
    this.onError = opts.onError || null;
    this.room = null;
    this.clients = new Map();          // socket.id -> { sock, player }
    this.brains = [];
    this.paused = false;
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
    if (o.level !== undefined && Bots.LEVELS[o.level]) this.level = o.level;
    return { bots: this.botCount, level: this.level };
  }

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
        case 'caps': fn({ ok: true, testChars: !!(data && typeof data === 'object' && data.tk), solo: true, codeSet: true }); return;      // 單機：網址有 test 就開放測試用角色（只有自己和電腦對手）
        case 'join': this.join(c, data, fn); return;
        case 'leave': this.leaveRoom(c, false); fn({ ok: true }); return;
        case 'i': if (c.player && this.room) this.room.onInput(c.player, data); return;
        case 'w': if (c.player && this.room) this.room.onSwitch(c.player, data); return;
        case 'r': if (c.player && this.room) this.room.onReload(c.player); return;
        case 'u': if (c.player && this.room) this.room.onUse(c.player); return;
        case 'y': if (c.player && this.room && this.room.story) this.room.story.onMessage(c.player, data); return;      // V0.13 劇本
        case 'pg': return;                    // 不回應延遲測量：單機沒有網路延遲，畫面也就不顯示延遲
        default: return;
      }
    } catch (e) { this.report(e); }
  }

  join(c, data, fn) {
    if (c.player) { fn({ ok: false, error: '已經在房間裡了' }); return; }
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
    const mapId = typeof data.map === 'string' && MAPS.byId[data.map] ? data.map : null;
    // 單機設定也可以跟著加入一起送（solo.js 會帶上），不送就用目前的設定
    if (data.solo && typeof data.solo === 'object') this.configure(data.solo);

    const story = MODES.get(mode).story ? Object.assign(cleanStory(data.story), { seats: 1 }) : null;      // V0.13：單機的劇本只有自己一個人，沒有電腦對手
    const room = new Room('solo' + (this.roomSeq++), { maxPlayers: story ? 1 : MAX_PLAYERS, mode, map: mapId, boss: data.boss, story, hooks: {} });   // 每一場一個新編號：舊的重連金鑰不會接到新的一場
    room.solo = { bots: this.botCount, level: this.level };
    this.room = room; this.brains = [];
    const loadout = Loadout.normalize(data.loadout && typeof data.loadout === 'object' ? data.loadout : null, { testChars: !!data.tk });
    const rk = randKey(this.rnd);
    const p = room.addPlayer(c.sock.peer, name, { loadout, pid: null, rk });
    if (!p) { this.closeRoom(); fn({ ok: false, error: '建立對戰失敗' }); return; }
    c.player = p;
    if (story) room.story.onMessage(p, ['ending', data.story && data.story.ending]);      // 結尾過場的設定（同 server/index.js）
    if (!story) this.addBots(this.botCount, !!data.tk);
    fn(Object.assign({ ok: true, id: p.id, room: room.id, name, max: room.maxPlayers, tick: room.tick, tickRate: CFG.TICK_RATE,
      version: CFG.VERSION, rk, solo: { bots: this.brains.length, level: this.level } }, room.info(p)));
  }

  // test：開了測試開關（網址有 test）——每 5 名電腦有 2 名用測試用角色（V0.16 魔彈射手、V0.17 皮行者），看得到電腦怎麼用
  addBots(n, test) {
    const room = this.room;
    const names = Bots.NAMES.slice();
    for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); const t = names[i]; names[i] = names[j]; names[j] = t; }
    const start = Math.floor(this.rnd() * Bots.ARCHETYPES.length);
    for (let i = 0; i < n && !room.full; i++) {
      const sock = { id: 'bot-' + (i + 1), emit() {} };
      const name = Bots.NAME_PREFIX + (names[i % names.length] || ('電腦' + (i + 1)));
      const p = room.addPlayer(sock, name, { loadout: test && (i % 5 === 1 || i % 5 === 3) ? Bots.pickTestLoadout(Math.floor(i / 5) * 2 + (i % 5 === 3 ? 1 : 0)) : Bots.pickLoadout(this.rnd, start + i), pid: null, rk: null });
      if (!p) break;
      p.socket = null;                 // 電腦對手不需要快照
      p.bot = true;
      this.brains.push(new Bots.Bot(room, p, this.level, this.rnd));
    }
  }

  // 推進一個 tick：電腦對手先決定這一刻的操作 → 房間模擬 → 把快照送給前端
  step() {
    const room = this.room;
    if (!room) return;
    try {
      for (const b of this.brains) b.tick();
      room.step();
      // 被打到的電腦對手：記下是誰打的（事件在 broadcast 時才會清掉）
      for (const e of room.events) {
        if (e[0] !== 'hit' || !e[2]) continue;
        const v = room.byId.get(e[1]);
        if (v && v.bot) { const b = this.brains.find((x) => x.p === v); if (b) b.hurt(e[2]); }
      }
      room.broadcast();
      // 真人斷線太久被房間移除：整間房收掉
      if (room.tick % CFG.TICK_RATE === 0) {
        let humans = 0;
        for (const p of room.players.values()) if (!p.bot) humans++;
        if (!humans && this.room === room) this.closeRoom();
      }
    } catch (e) { this.report(e); }
  }

  // 依實際經過的時間推進（瀏覽器的計時器用）；卡太久就放棄追趕，不會一次衝很多 tick
  advance(ms) {
    if (this.paused || !this.room) { this.acc = 0; return 0; }
    this.acc += ms;
    if (this.acc > STEP_MS * 8) this.acc = STEP_MS * 8;
    let n = 0;
    while (this.acc >= STEP_MS) { this.acc -= STEP_MS; this.step(); n++; }
    return n;
  }

  // 給測試和除錯看的
  get human() { for (const c of this.clients.values()) if (c.player) return c.player; return null; }
  info() {
    const r = this.room;
    return {
      room: r ? r.id : null, mode: r ? r.mode.id : null, map: r ? r.map.id : null, tick: r ? r.tick : 0,
      state: r ? r.match.state : -1, round: r ? r.match.round : 0, players: r ? r.players.size : 0,
      bots: this.brains.length, level: this.level, paused: this.paused
    };
  }
}

module.exports = { LocalServer, ClientSocket, BOT_COUNTS, cleanName, Bots, STEP_MS };
