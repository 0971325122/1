'use strict';
/*
 * PIXEL ARENA - 賭場的小東西（V0.58）：每一區能做什麼、藏著什麼、什麼時候會變
 *
 * 位置、數字、時間表在 shared/nook.js；這個檔是共用的骨架（按下去、做一件要花時間的事、坐下、口袋、線索、送給瀏覽器的東西），每一區的內容分在：
 *   nook-rooms.js  原有區域      nook-town.js  典當行、裁縫店、小教堂、醫務室      nook-ring.js  地下拳場
 *   nook-depot.js  抵押品倉庫、舊館、拍賣      各檔把方法裝到 Nook.prototype：on_<spot id>（按下去）、done_<spot id>（花時間的事做完）、pick_<選單>（選了一項）
 *
 * 自己的狀態在 p.cz.nk（fresh()）。永久保留的只有線索、舊硬幣、保管箱裡的東西、還沒贖的抵押、來過幾次（store 的 nook 欄，JSON）。
 *
 * 協定（瀏覽器 → 伺服器，socket 'z'）：
 *   ['n', 第幾個 SPOT] 按下去      ['nm', 第幾種選單, 第幾項, 參數] 選單      ['nq', 彈對幾個音] 彈完琴      ['ni', 口袋第幾格, 0 用／給誰的編號] 口袋裡的東西
 * 協定（伺服器 → 瀏覽器）：
 *   事件 ['Nt', 玩家, 代號, 數字, 其他] 一句話（nooklines.js 的 SAY）      ['Np', 玩家, 哪一張紙, 資料] 打開一張紙（nookpaper.js）
 *        ['Nm', 玩家, 第幾種選單, 資料] 打開選單      ['Nb', 玩家, 幾秒] 開始做一件要花時間的事      ['Ns', 玩家, 第幾條線索] 剛剛看到一條新線索（只有一聲輕響）
 *        ['Nq', 玩家, 種子, 幾個音, 一拍幾秒] 開始彈琴      ['Nl', 玩家, 幾秒, [[x, y, 0 人 1 警衛 2 指定的人]…]] 小地圖上標出來
 *        ['Nw', 哪一種（WORLD）, x, y, 玩家, 數字] 附近的人都看得到、聽得到
 *   快照 nk = 自己的（有變才送）：c 線索、o 舊硬幣、b 口袋 [[東西, 數字]…]、x 保管箱、p 抵押 [[技能格, 幾塊, 還有幾秒, 狀態]…]、f 穿哪一件、m 臭幾秒、u 制服幾秒、s 坐著、h 躲著、w 手上的事還要幾秒、t 來過幾次、k 被抵押的技能格
 *        nw = 大家共用的（有變才送）：g 氣氛 0～3、n 名單、r 紅廳多深、h 女神像底下還開幾秒、s [曲子, 還有幾秒]、d 沙地多亂、o 舊館開了沒、q 紙條、j 罐子、c 植物 [角度, 長度]、f 花還開幾秒、i 琴聲還停幾秒、e 蠟燭、a 拍賣、v 拳場、l 每個人的打扮 [[玩家, 幾號]…]
 *        nd = [x, y, 面向, 0 走 1 聽 2 追]：守夜人在哪裡（只送給在倉庫裡的人）
 */
const C = require('../shared/casino.js');
const N = require('../shared/nook.js');
const CFG = require('../shared/config.js');
const G = require('../shared/gamble.js');
const { cellsOf } = require('./casinolaw.js');
const { RULES: R, ITEMS, itemAt, CLUES, MENUS, SPOTS } = N, { IN } = CFG;

// 附近的人都看得到的事
const WORLD = { kick: 1, feed: 2, wish: 3, shake: 4, light: 5, crowd: 6, song: 7, breath: 8, knock: 9, candle: 10, gong: 11, flower: 12, note: 13, eyes: 14, bell: 15, door: 16, splash: 17, tray: 18, bang: 19, ko: 20, jar: 21, cheer: 22, grate: 23, word: 24, coin: 25, gavel: 26, steam: 27, curl: 28 };
const HANDS = IN.FIRE | IN.ALT | IN.THROW, SKILL = [IN.SKILL, IN.SKILL2, IN.SKILL3], ALLSK = IN.SKILL | IN.SKILL2 | IN.SKILL3 | IN.CSKILL | IN.ULT | IN.FLY;
const STATIC = 8;                                       // 名單上不是玩家的名字有幾個（nooklines.js 的 WHO）

class Nook {
  constructor(casino) {
    this.c = casino; this.room = casino.room; this.ver = 1; this.rnd = Math.random; this.open = new Map(); this.used = new Map();      // open：暫時打開的門 → 到什麼時候；used：這個東西什麼時候才能再用
    this.gloom = 0; this.glow = 0; this.board = []; this.boardAt = 0; this.crossed = new Map(); this.hatchUntil = 0; this.nextCoin = 8; this.song = { i: 0, until: 0 }; this.hushUntil = 0; this.hushAt = 0; this.redDeep = 0; this.lost = []; this.sand = 0; this.wax = 0; this.lies = 0; this.creep = { a: -0.8, l: 26 }; this.notes = []; this.noteId = 1; this.meals = []; this.was = {}; this.cells = {}; this.tunnel = { cell1: 0, cell2: 0 };
    this.setup();
  }
  get now() { return this.room.time; }

  // ------------------------------------------------------------------ 每個人自己的
  fresh() { return { cl: 0, oc: 0, visit: 1, bag: [], box: [], pw: [], sit: null, work: null, smell: 0, uni: 0, hide: null, fit: -1, signed: false, conf: 0, diary: [], cool: {}, drug: null, met: false, play: null, shakes: [], jarOf: null, ver: 0, fake: false, stay: 0 }; }
  st(p) { const s = this.c.stateOf(p); return s.nk || (s.nk = this.fresh()); }
  // 讀出上一次留下來的
  load(p, text) { const k = this.st(p); let d = null; try { d = JSON.parse(text || 'null'); } catch (e) { return; } if (!d || typeof d !== 'object') return; const n = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0); k.cl |= n(d.c) & N.ALL; k.oc += Math.min(999, n(d.o)); k.visit = n(d.v) + 1; if (Array.isArray(d.b)) for (const q of d.b.slice(0, 12)) if (Array.isArray(q) && ITEMS[q[0]] && ITEMS[q[0]].keep) k.box.push([q[0], n(q[1])]); if (Array.isArray(d.p)) for (const q of d.p.slice(0, 6)) if (Array.isArray(q) && typeof q[0] === 'string' && q[1] >= 0 && q[1] < 3 && Number.isInteger(q[1])) k.pw.push({ ch: q[0], k: q[1], n: Math.min(5000, n(q[2])), due: -1, at: -1, gone: false }); this.touch(p); }
  dump(p) { const k = this.st(p); return JSON.stringify({ c: k.cl, o: k.oc, v: k.visit, b: k.box, p: k.pw.map((q) => [q.ch, q.k, q.n]) }); }
  dirty(p) { const s = p.cz; s.dirty = true; this.touch(p); }
  touch(p) { this.st(p).ver = 0; }
  // 重新進場：衣服、口袋、線索都留著；簽過的名字、告解要重來
  renew(p) { const k = this.st(p); k.visit++; k.signed = false; k.conf = 0; k.met = false; k.bag = []; k.uni = 0; k.smell = 0; k.sit = k.hide = k.work = k.drug = null; k.diary = []; this.touch(p); }
  left(p) { const k = p.cz && p.cz.nk; if (!k) return; for (const j of this.jars) if (j.by === p.id && j.sid === p.sid) j.away = true; this.ring.left(p); this.auction.left(p); }

  // ------------------------------------------------------------------ 送東西給瀏覽器
  tell(p, code, n, x) { if (!p.gst && !p.cg) this.room.events.push(['Nt', p.id, code, n === undefined ? 0 : n, x === undefined ? 0 : x]); return true; }
  paper(p, id, data) { this.room.events.push(['Np', p.id, id, data === undefined ? 0 : data]); return true; }
  menu(p, kind, data) { this.room.events.push(['Nm', p.id, MENUS.indexOf(kind), data === undefined ? 0 : data]); return true; }
  world(kind, x, y, p, n) { this.room.events.push(['Nw', WORLD[kind], Math.round(x), Math.round(y), p ? p.id : 0, n || 0]); return true; }
  clue(p, id) { const k = this.st(p), i = CLUES.indexOf(id); if (k.cl & (1 << i)) return false; k.cl |= 1 << i; this.dirty(p); this.room.events.push(['Ns', p.id, i]); return true; }
  // 經理的檔案：每個人剛剛做過的事 [代號, 數字, 什麼時候]
  log(p, code, n) { if (p.gst || !p.cz) return; const l = this.st(p).diary; if (l.length && l[l.length - 1][0] === code) l.pop(); l.push([code, n || 0, Math.round(this.now)]); if (l.length > 8) l.shift(); }

  // ------------------------------------------------------------------ 籌碼、口袋
  pay(p, n) { return this.c.pay(p, n); }
  give(p, n) { const s = p.cz; s.chips += n; s.ver = 0; }
  // 送的籌碼算在本錢裡：不影響「這一趟淨賺」
  has(p, id) { return this.st(p).bag.some((q) => q[0] === itemAt[id]); }
  add(p, id, n) { const k = this.st(p); if (k.bag.length >= R.bag) { this.tell(p, 'bagfull'); return false; } k.bag.push([typeof id === 'number' ? id : itemAt[id], n || 0]); this.touch(p); return true; }
  take(p, id) { const k = this.st(p), i = k.bag.findIndex((q) => q[0] === itemAt[id]); if (i < 0) return null; const q = k.bag.splice(i, 1)[0]; this.touch(p); return q; }
  cooled(key, sec) { if (this.now < (this.used.get(key) || 0)) return false; this.used.set(key, this.now + sec); return true; }

  // ------------------------------------------------------------------ 按下去
  ctx(p) { const s = p.cz; return { lv: s.lv, hatch: this.now < this.hatchUntil, lot: this.auction.phase === 'lot', show: this.auction.phase !== 'rest' }; }
  // F：沒有別的用途的時候輪到最近的那一個
  use(p) { const q = N.pick(p.x, p.y, this.ctx(p))[0]; return q ? this.act(p, q.i) : false; }
  busy(p) { const s = p.cz; return !this.c.free(p) || s.seat || s.mach || s.jail && 0 || s.out || this.ring.fighter(p) || this.c.lounge.busy(p); }
  act(p, i) {
    const q = SPOTS[i]; if (!q || this.busy(p)) return false; const F = C.floorAt(p.x, p.y), k = this.st(p); if (!F || F.i !== q.f || N.reach(q, p.x, p.y) > q.r + 8 || !N.allow(q, this.ctx(p))) return false; if (this.now < (k.tap || 0)) return true; k.tap = this.now + 0.35; if (k.work) return true; if (this.c.lounge.handles(q)) return this.c.lounge.act(p, q); const f = this['on_' + q.id]; return f ? f.call(this, p, q, k) !== false : false;
  }
  // 要花時間的事：站著別動
  start(p, q, sec, extra) { const k = this.st(p); k.sit = null; k.work = Object.assign({ q, until: this.now + sec, x: p.x, y: p.y }, extra); this.room.events.push(['Nb', p.id, sec]); this.touch(p); return true; }
  sitDown(p, q, o) { const k = this.st(p); if (k.sit) { k.sit = null; this.touch(p); return true; } const T = R.sit.talk; k.sit = Object.assign({ q, x: p.x, y: p.y, at: this.now + 1, talk: this.now + T[0] * 0.5 + this.rnd() * 3, heal: R.sit.heal, a: (C.areaAt(p.x, p.y) || {}).id }, o); this.touch(p); return true; }
  message(p, d) {
    const s = p.cz; if (d[0] === 'n') return Number.isInteger(d[1]) && d.length === 2 ? (this.act(p, d[1]), true) : false;
    if (d[0] === 'nq') return Number.isInteger(d[1]) && d.length === 2 ? (this.played(p, d[1]), true) : false;
    if (d[0] === 'ni') return Number.isInteger(d[1]) && Number.isInteger(d[2]) && d.length === 3 ? (this.pocket(p, d[1], d[2]), true) : false;
    if (d[0] !== 'nm' || d.length < 3 || d.length > 4 || !d.slice(1).every(Number.isInteger)) return false; const kind = MENUS[d[1]]; if (!kind || this.busy(p) || s.jail && kind !== 'knock') return true; if (!this.at(p, kind)) { this.tell(p, 'far'); return true; } this['pick_' + kind](p, d[2], d[3] === undefined ? -1 : d[3], this.st(p)); return true;
  }
  // 還在那個人、那個東西旁邊嗎
  at(p, kind) {
    const NPC = { tailor: '裁縫', doctor: '醫生', ring: '場主', oldbar: '櫃檯後的人', pawn: '放貸人' }, SP = { confess: 'confess', song: 'song', snack: 'snack', meal: 'meal', bell: 'bell', rail: 'rail', knock: 'knock', file: 'file', find: 'find', keep: 'keep', oldt: 'oldt' };
    if (NPC[kind]) return C.npcs.some((n) => n.name === NPC[kind] && Math.hypot(n.x - p.x, n.y - p.y) < 90 && C.areaAt(n.x, n.y) === C.areaAt(p.x, p.y)); if (kind === 'sign') { const A = C.areaAt(p.x, p.y); return !!A && A.id === 'red'; }
    return SPOTS.some((q) => q.id === SP[kind] && C.floorAt(p.x, p.y) === C.floors[q.f] && N.reach(q, p.x, p.y) < q.r + 26);
  }
  // 口袋裡的東西：用掉，或送給旁邊的人
  pocket(p, i, to) {
    const k = this.st(p), q = k.bag[i]; if (!q || this.busy(p)) return; const I = ITEMS[q[0]];
    if (!to) { if (!I.use) return void this.tell(p, 'nouse'); k.bag.splice(i, 1); if (this.c.lounge.useItem(p, I.id, q[1])) { this.touch(p); return; } if (I.id === 'skel') { p.cz.pass = { until: this.now + R.skel, lv: C.NO }; this.tell(p, 'skel', R.skel); } this.touch(p); return; }
    const o = this.room.byId.get(to); if (!I.gift || !o || o === p || !o.cz || !o.alive || o.zb && !o.gst || C.floorAt(o.x, o.y) !== C.floorAt(p.x, p.y) || Math.hypot(o.x - p.x, o.y - p.y) > 60) return void this.tell(p, 'far'); if (!o.gst && this.st(o).bag.length >= R.bag) return void this.tell(p, 'theirbag');
    k.bag.splice(i, 1); if (!o.gst) { this.st(o).bag.push(q); this.touch(o); } this.touch(p); this.c.mood(p, 1); this.c.mood(o, 1); this.world('flower', o.x, o.y, o, q[0]); this.tell(p, 'gave', q[0], o.id); this.tell(o, 'got', q[0], p.id); this.log(p, 'gift', o.id);
  }

  // ------------------------------------------------------------------ 其他檔案會來問的
  // 走路的速度倍率：硬幣廳人多的時候擠不動
  moveOf(p) { const A = C.areaAt(p.x, p.y), k = p.cz && p.cz.nk; let m = A && A.id === 'coin' && N.rush(this.now) ? R.rush.slow : 1; if (k && k.hide) m *= 0.6; return m; }
  // 警衛看得到多遠：硬幣廳人多的時候好躲
  sightOf(p) { const A = C.areaAt(p.x, p.y); return (A && A.id === 'coin' && N.rush(this.now) ? R.rush.sight : 1) * this.c.lounge.seen(p); }
  holy(p) { const A = C.areaAt(p.x, p.y); return !!A && A.id === 'chapel'; }
  // 警衛看不到、認不出來：躲在植物後面、穿著制服（要貼到面前才認得出來）
  unseen(p, d) { const k = p.cz && p.cz.nk; if (!k) return false; return !!(k.hide || (this.now < k.uni && (d > 26 || !p.cz.stars))); }
  uniform(p) { const k = p.cz && p.cz.nk; return !!k && this.now < k.uni; }
  // 按鍵：小教堂裡不能動武；抵押掉的技能按了沒反應；坐著的時候放技能也會先站起來
  gate(p, bits) {
    const k = p.cz && p.cz.nk; if (!k) return bits; if (this.ring.fighter(p)) return bits; if (this.holy(p)) bits &= ~(HANDS | ALLSK);
    if (k.pw.length) for (const q of k.pw) if (q.ch === p.chr.id && bits & SKILL[q.k]) { bits &= ~SKILL[q.k]; if (this.now > (k.lockAt || 0)) { k.lockAt = this.now + 3; this.tell(p, 'pawned', q.k); } } return bits;
  }
  // 發生了什麼事：氣氛、名單上的名字、經理的檔案
  heard(kind, p, n) {
    const W = { ko: 0.24, kill: 0.3, arrest: 0.13, broke: 0.12, expose: 0.4, jackpot: -0.35, big: -0.08 }[kind]; if (W) { this.gloom = Math.max(0, Math.min(1, this.gloom + W)); this.glow = 0; }
    if (p && p.cz && (kind === 'arrest' || kind === 'down' || kind === 'broke' || kind === 'jail')) this.cross(p); if (p && !p.gst && p.cz) this.log(p, kind, n);
  }
  cross(p) { if (!this.crossed.has(p.id)) { this.crossed.set(p.id, this.now + 120); if (this.board.some((q) => q[0] === p.id)) this.names(); } }
  lie() { this.lies = this.now + R.petals; this.ver++; }
  // 紅廳：有人輸掉重要的東西
  fell(p, paid) { const A = C.areaAt(p.x, p.y); if (!A || A.id !== 'red' || paid < 50 || p.cz.chips > paid * (1 - R.red.deep) / R.red.deep) return; this.sink(p); }
  sink(p) { this.redDeep = Math.min(R.red.most, this.redDeep + 1); this.lost.push(p ? p.id : 0); if (this.lost.length > 5) this.lost.shift(); this.ver++; }

  // ------------------------------------------------------------------ 門
  hold(id, sec) { const d = C.doors.find((q) => q.id === id); if (d) this.open.set(d.i, this.now + sec); }
  doorsFor(near) {
    const now = this.now; for (const [i, u] of this.open) if (now < u) near.add(i); else this.open.delete(i);
    if (this.oldOpen()) near.add(this.D.boards); if (N.gap(now)) near.add(this.D.guardS); if (this.ring.gateOpen) near.add(this.D.cageS);
  }
  oldOpen() { return this.c.pit.level >= R.old.level; }

  // ------------------------------------------------------------------ 每個 tick（tick 傳進來的時候已經隔了幾格）
  tick(now) {
    this.ring.tick(now); this.auction.tick(now); this.watchman(now); if (this.room.tick % 3) return; const T = this.room.tick % 15 === 0;
    for (const p of this.room.players.values()) { const s = p.cz; if (!s || p.cg || p.gst || p.zb || !s.nk) continue; this.person(p, s, s.nk, now); }
    if (T) this.slow(now); this.rooms(now);
  }
  person(p, s, k, now) {
    if (!p.alive || s.held || s.out) { if (k.sit || k.work || k.hide) { k.sit = k.work = k.hide = null; this.touch(p); } return; }
    if (k.work) { const w = k.work; if (Math.hypot(p.x - w.x, p.y - w.y) > 6) { k.work = null; this.room.events.push(['Nb', p.id, 0]); this.touch(p); } else if (now >= w.until) { k.work = null; this.touch(p); this['done_' + w.q.id](p, w.q, k, w); } }
    if (k.sit) this.sitting(p, k, now); else if (s.rest && s.rest.a === 'dining' && now >= s.rest.talk) { s.rest.talk = now + R.sit.talk[0] + this.rnd() * (R.sit.talk[1] - R.sit.talk[0]); this.overhear(p, s.rest); }      // 餐廳：坐著就聽得到隔壁桌
    if (k.hide && Math.hypot(p.x - k.hide.x, p.y - k.hide.y) > 7) { k.hide = null; this.touch(p); this.c.ver++; }
    if (k.uni && now >= k.uni) { k.uni = 0; this.touch(p); this.ver++; } if (k.smell && now >= k.smell) { k.smell = 0; this.touch(p); this.ver++; }
    if (k.drug) { if (now >= k.drug.until) k.drug = null; else if (now >= k.drug.at) { k.drug.at = now + 1; if (p.hp < p.maxHp) this.room.heal(p, k.drug.heal); } }
    for (const q of k.pw) { if (q.due < 0) { q.due = now + R.pawn.due; q.at = now; this.shelve(p, q); } if (!q.late && now >= q.due) { q.late = true; this.touch(p); this.tell(p, 'overdue', q.k); this.ver++; } }
  }
  sitting(p, k, now) {
    const S = k.sit; if (Math.hypot(p.x - S.x, p.y - S.y) > 5) { k.sit = null; this.touch(p); return; } if (now >= S.at) { S.at = now + 1; if (S.heal && p.hp < p.maxHp) this.room.heal(p, S.heal); } if (S.until && now >= S.until) { k.sit = null; this.touch(p); this.tell(p, 'woke'); return; }
    if (now >= S.talk && !S.quiet) { const L = S.a === 'bar' ? N.late(now) : 0, T = R.sit.talk; S.talk = now + (T[0] + this.rnd() * (T[1] - T[0])) * (1 - 0.45 * L); this.overhear(p, S); }
  }
  // 每半秒
  slow(now) {
    // 氣氛慢慢回來
    this.gloom = Math.max(0, this.gloom - 0.0045); const g = Math.min(3, Math.floor(this.gloom * 4)); if (g !== this.was.g) { this.was.g = g; this.ver++; } if (now >= this.boardAt) { this.boardAt = now + 20; this.names(); }
    for (const [k, u] of this.crossed) if (now >= u) { this.crossed.delete(k); this.boardAt = Math.min(this.boardAt, now + 1); }
    for (const id of ['h', 's', 'i', 'f']) { const v = now < { h: this.hatchUntil, s: this.song.until, i: this.hushUntil, f: this.lies }[id]; if (v !== this.was[id]) { this.was[id] = v; this.ver++; } }
    const o = this.oldOpen(); if (o !== this.was.o) { this.was.o = o; this.ver++; if (o) { const d = C.doors[this.D.boards].leafBox; this.world('door', d.x + d.w / 2, d.y, null, 1); } }
  }
  // 名單：這一晚贏最多的人；空的位子放場上看不到的人。出了事的名字被劃掉
  names() {
    const l = []; for (const p of this.room.players.values()) { const s = p.cz; if (!s || p.cg || (p.zb && !p.gst) || s.base < 1 && !p.gst) continue; const n = this.c.net(s); if (n > 0) l.push([p.id, n, this.crossed.has(p.id) ? 1 : 0]); }
    l.sort((a, b) => b[1] - a[1]); l.length = Math.min(l.length, 4); const n = N.turn(this.now).n; for (let i = 0; l.length < 6; i++) { const k = (n + i * 3) % STATIC; if (l.some((q) => q[0] === -1 - k)) { l.push([-1 - (k + 1) % STATIC, 0, 0]); continue; } l.push([-1 - k, 900 - i * 130 + (n * 37 + k * 53) % 90, i === 1 && N.turn(this.now).k % 6 > 2 ? 1 : 0]); }
    l.sort((a, b) => b[1] - a[1]); const s = JSON.stringify(l); if (s !== JSON.stringify(this.board)) { this.board = l; this.ver++; }
  }
  people(f) { const l = []; for (const p of this.room.players.values()) if (p.alive && !p.gone && p.cz && !p.cg && (!p.zb || p.gst) && (!f || f(p))) l.push(p); return l; }
  cell(id) { const l = this.cells[id] || (this.cells[id] = cellsOf(this.room.map, C.byId[id])); return l[Math.floor(this.rnd() * l.length)]; }

  // ------------------------------------------------------------------ 送給玩家
  wear(p) { const k = p.cz && p.cz.nk; return !k ? 0 : this.now < k.uni ? 1 : k.fit >= 0 && !(this.ring && this.ring.fighter(p)) ? 2 + k.fit : 0; }
  snap(p, msg) {
    const k = this.st(p), now = this.now, r = (v) => Math.max(0, Math.round((v - now) * 10) / 10);
    if (!k.ver) { k.ver = 1; const o = { c: k.cl, o: k.oc, b: k.bag, t: k.visit }; if (k.box.length) o.x = k.box; if (k.pw.length) o.p = k.pw.map((q) => [q.k, q.n, q.due < 0 ? R.pawn.due : r(q.due), q.gone ? 2 : q.late ? 1 : 0, q.ch]); if (k.fit >= 0) o.f = k.fit + 1; if (now < k.smell) o.m = r(k.smell); if (now < k.uni) o.u = r(k.uni); if (k.sit) o.s = k.sit.nap ? 2 : 1; if (k.hide) o.h = 1; if (k.work) o.w = r(k.work.until); msg.nk = o; }
    if (k.wver !== this.ver) {
      k.wver = this.ver; const w = { g: this.was.g || 0, n: this.board, r: this.redDeep, d: Math.round(this.sand * 100) / 100, j: this.jars.map((j) => j.row()), c: [Math.round(this.creep.a * 100) / 100, Math.round(this.creep.l)], e: this.wax }; if (now < this.hatchUntil) w.h = r(this.hatchUntil); if (now < this.song.until) w.s = [this.song.i, r(this.song.until)]; if (this.oldOpen()) w.o = 1; if (this.notes.length) w.q = this.notes.map((q) => [q.id, Math.round(q.x), Math.round(q.y), q.k, q.by]); if (now < this.lies) w.f = r(this.lies); if (now < this.hushUntil) w.i = r(this.hushUntil);
      w.a = this.auction.view(); w.v = this.ring.view(); const l = []; for (const q of this.room.players.values()) { const n = this.wear(q); if (n) l.push([q.id, n]); } if (l.length) w.l = l; msg.nw = w;
    }
    const A = C.areaAt(p.x, p.y); if (A && A.id === 'depot') { const q = this.keeper; msg.nd = [Math.round(q.x), Math.round(q.y), Math.round(q.a * 100) / 100, q.mode]; } else if (k.inDepot) msg.nd = 0; k.inDepot = !!A && A.id === 'depot';
  }
  // 事件給誰看
  sees(p, e) { const k = e[0]; if (k === 'Nw') return this.room.near(p, e[2], e[3], e[1] === WORLD.knock || e[1] === WORLD.word ? 130 : e[1] === WORLD.gong || e[1] === WORLD.ko || e[1] === WORLD.gavel ? 640 : 330); if (k === 'Nb') { if (e[1] === p.id) return true; const q = this.room.byId.get(e[1]); return !!q && this.room.near(p, q.x, q.y, 260); } return e[1] === p.id; }
}

require('./nook-rooms.js').install(Nook, { WORLD });
require('./nook-town.js').install(Nook, { WORLD });
require('./nook-ring.js').install(Nook, { WORLD });
require('./nook-depot.js').install(Nook, { WORLD });
module.exports = { Nook, WORLD };
void G;
