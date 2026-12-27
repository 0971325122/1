'use strict';
/*
 * PIXEL ARENA - 抵押品倉庫的守夜人、舊館、拍賣（V0.58；數字在 shared/nook.js 的 RULES）
 *
 * 守夜人（keeper）：提著燈在貨架之間走。他只聽得到、看不到——跑步、走路、翻東西會發出聲音，站著不動他就算走到旁邊也不知道你在。聽到聲音就走過去看，碰到人就抓。
 *   只有倉庫裡有人的時候才會動；位置放在快照 nd（只送給在倉庫裡的人）。
 * 舊館：賭場等級夠高的時候木板自己鬆開（每次有人當眾公開做局的證據，賭場等級加一），或拿生鏽的鑰匙從小教堂的地窖進去。賭注是舊硬幣，換不到籌碼，只能在櫃檯換東西。
 * 拍賣（Auction）：預展 → 三件，一件一件喊 → 休息。有人過期沒贖的抵押也會被拿上來。喊到第三次、槌子要落下的那一刻舉手，就是當場用更貴的價錢買下。
 *
 * 快照 nw.a = [0 休息／1 預展／2 喊價, 還有幾秒, 第幾件, 東西（ITEMS 的編號）, 現在的價錢, 誰喊的（0 別的客人）, 抵押是誰的, 第幾格, [三件的編號]]
 */
const C = require('../shared/casino.js');
const N = require('../shared/nook.js');
const G = require('../shared/gamble.js');
const { spread, navOf } = require('./casinolaw.js');
const { RULES: R, ITEMS, itemAt } = N, T = 16, W = C.W;

class Auction {
  constructor(k) { this.k = k; this.phase = 'rest'; this.until = 12; this.lots = []; this.i = 0; this.price = 0; this.lead = null; this.npcAt = 0; this.limit = 0; }
  get now() { return this.k.now; }
  left(p) { if (this.lead === p) { this.lead = null; this.k.ver++; } }
  prepare() {
    const k = this.k, l = ITEMS.filter((q) => /^l\d/.test(q.id)).map((q) => ({ item: q.i, base: q.lot })); G.shuffle(l, k.rnd); this.lots = l.slice(0, R.auction.lots); const jars = k.jars.filter((j) => j.late() && !j.hold); if (jars.length) { const j = jars[Math.floor(k.rnd() * jars.length)]; this.lots[Math.floor(k.rnd() * this.lots.length)] = { item: itemAt.jar, base: Math.round(j.q.n * 1.4), jar: j }; }
    this.phase = 'show'; this.until = this.now + R.auction.show; k.ver++;
  }
  open(i) {
    const k = this.k, L = this.lots[i]; if (!L) { this.phase = 'rest'; this.until = this.now + R.auction.rest; k.ver++; return; } if (L.jar && (L.jar.hold || k.jars.indexOf(L.jar) < 0)) return this.open(i + 1);
    this.phase = 'lot'; this.i = i; this.price = Math.round(L.base * 0.4); this.lead = null; this.limit = L.base * (0.65 + k.rnd() * 0.75); this.until = this.now + R.auction.lot; this.npcAt = this.now + 3 + k.rnd() * 3; if (L.jar) { const o = k.room.byId.get(L.jar.by); if (o && o.sid === L.jar.sid) k.tell(o, (C.areaAt(o.x, o.y) || {}).id === 'auction' ? 'yourlot' : 'soldlot', L.jar.q.k); } k.ver++;
  }
  next() { return Math.max(this.price + 1, Math.ceil(this.price * (1 + R.auction.step))); }
  // 舉手
  raise(p) {
    const k = this.k; if (this.phase !== 'lot') return k.tell(p, 'nolot'); if (this.lead === p) return k.tell(p, 'yours'); if (k.st(p).bag.length >= R.bag) return k.tell(p, 'bagfull'); const slip = this.until - this.now < R.auction.slip, n = slip ? Math.ceil(this.next() * R.auction.slip) : this.next(); if (n > p.cz.chips) return k.c.sayTo(p, 8, n);
    this.refund(); k.c.pit.take(p, n); this.lead = p; this.price = n; k.world('gavel', p.x, p.y, p, slip ? 2 : 0); k.log(p, 'bid', n); if (slip) { k.tell(p, 'slip', n); return this.sold(); } this.until = Math.max(this.until, this.now + 6); this.npcAt = this.now + 2 + k.rnd() * 3; k.ver++; return k.tell(p, 'raised', n);
  }
  refund() { if (this.lead && !this.k.c.pit.gone(this.lead)) { this.k.c.pit.give(this.lead, this.price); this.k.tell(this.lead, 'outbid', this.next()); } this.lead = null; }
  sold() {
    const k = this.k, L = this.lots[this.i], p = this.lead, q = C.npcs.find((n) => n.name === '拍賣師'); k.world('gavel', q.x, q.y, null, 1); if (p && !k.c.pit.gone(p)) { if (L.jar) { if (L.jar.by === p.id && L.jar.sid === p.sid) k.redeem(p, L.jar.q); else k.carry(p, L.jar); } else { k.st(p).bag.push([L.item, this.price]); k.touch(p); } k.tell(p, 'won', L.item, this.price); k.log(p, 'lot', L.item); } this.lead = null; const i = this.i; this.phase = 'gap'; this.i = i; this.until = this.now + 3; k.ver++; return true;
  }
  tick(now) {
    if (this.phase === 'rest') { if (now >= this.until) this.prepare(); return; } if (this.phase === 'show') { if (now >= this.until) this.open(0); return; } if (this.phase === 'gap') { if (now >= this.until) this.open(this.i + 1); return; }
    if (now >= this.until) { this.sold(); return; } if (now >= this.npcAt && this.until - now > 2) { this.npcAt = now + 2.5 + this.k.rnd() * 4; const n = this.next(); if (n <= this.limit) { this.refund(); this.price = n; this.until = Math.max(this.until, now + 6); this.k.ver++; } }
  }
  view() { const P = { rest: 0, show: 1, lot: 2, gap: 0 }[this.phase], u = Math.max(0, Math.round((this.until - this.now) * 10) / 10); if (!P) return [0, this.phase === 'gap' ? u + 0.1 : u]; const L = this.lots[P === 2 ? this.i : 0], l = this.lots.map((q) => q.item); return [P, u, this.i, P === 2 ? L.item : -1, this.price, this.lead ? this.lead.id : 0, P === 2 && L.jar ? L.jar.by : 0, P === 2 && L.jar ? L.jar.q.k : 0, l]; }
}

exports.install = function (Nook) {
  const P = Nook.prototype, on = (id, f) => { P['on_' + id] = f; }, done = (id, f) => { P['done_' + id] = f; }, pick = (id, f) => { P['pick_' + id] = f; };
  const F = C.floors[3], AT = (x, y) => ({ x: (F.at[0] + x) * T, y: (F.at[1] + y) * T });
  P.depotSetup = function () { const q = AT(89.5, 18.4); this.keeper = { x: q.x, y: q.y, a: 0, mode: 0, goal: null, field: null, wait: 0, heard: 0 }; this.auction = new Auction(this); };

  // ================================================================== 守夜人
  P.watchman = function (now) {
    const D = R.depot, w = this.keeper, l = this.people((p) => !p.gst && (C.areaAt(p.x, p.y) || {}).id === 'depot'), dt = 1 / 30; if (!l.length) { w.mode = 0; w.heard = 0; return; } let best = null, bd = 1e9;
    for (const p of l) { if (this.uniform(p) || p.cz.held || p.cz.lv >= C.NO) continue; const k = this.st(p), d = Math.hypot(p.x - w.x, p.y - w.y), ear = k.work ? D.hear.open : p.moving ? (p.sprinting ? D.hear.run : D.hear.walk) : 0; if (d < D.catch && (p.moving || k.work || w.mode === 2 && d < 9)) { w.mode = 0; w.goal = null; w.wait = now + 3; this.nab(p); return; } if (d < ear && d < bd) { bd = d; best = p; } }
    if (best && now >= w.heard) { w.heard = now + 0.5; if (w.mode !== 2) this.world('steam', w.x, w.y, null, 1); w.mode = 2; w.goal = { x: best.x, y: best.y }; w.field = null; }
    if (now < w.wait) return; const g = w.goal; if (!g || Math.hypot(g.x - w.x, g.y - w.y) < 9) { if (w.mode === 2) { w.mode = 1; w.wait = now + 2.6; } else { w.mode = this.rnd() < 0.35 ? 1 : 0; w.wait = now + (w.mode ? 2 : 0.4); const q = this.cell('depot'); w.goal = { x: q[0], y: q[1] }; w.field = null; return; } w.goal = null; return; }
    const NAV = navOf(this.room.map); if (!w.field) w.field = spread(NAV, g.x, g.y, 90, null); const at = (x, y) => Math.floor(y / T) * W + Math.floor(x / T), k = at(w.x, w.y), n = w.field[k]; let tx = g.x, ty = g.y; if (n > 1) { let b = -1, bv = n; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const m = k + dy * W + dx; if (w.field[m] && w.field[m] < bv) { bv = w.field[m]; b = m; } } if (b >= 0) { tx = (b % W + 0.5) * T; ty = (Math.floor(b / W) + 0.5) * T; } } else if (!n) { w.goal = null; return; }
    const d = Math.hypot(tx - w.x, ty - w.y) || 1, v = Math.min(d, D.speed[w.mode === 2 ? 1 : 0] * dt); w.x += (tx - w.x) / d * v; w.y += (ty - w.y) / d * v; w.a = Math.atan2(ty - w.y, tx - w.x);
  };
  P.nab = function (p) { const L = this.c.law; this.tell(p, 'nabbed'); this.world('grate', p.x, p.y, p, 9); if (!p.cz.stars) { p.cz.stars = 1; p.cz.ver = 0; } this.log(p, 'nabbed'); L.arrest(p, { z: { id: 0 } }); };
  on('rack', function (p, q, k) { if (this.now < (k.cool['r' + q.i] || 0)) return this.tell(p, 'searched'); this.world('steam', p.x, p.y, p, 0); return this.start(p, q, R.depot.pick); });
  done('rack', function (p, q, k) {
    k.cool['r' + q.i] = this.now + 45; const l = this.jars.filter((j) => j.depot && !j.hold), own = l.find((j) => j.by === p.id && j.sid === p.sid); this.log(p, 'rack'); if (own) { const n = own.q.n; this.redeem(p, own.q); void n; return void this.tell(p, 'stoleback', own.q.k); }
    if (l.length && this.rnd() < 0.7 && k.bag.length < R.bag) return void this.carry(p, l[Math.floor(this.rnd() * l.length)]); if (this.rnd() < 0.14 && k.bag.length < R.bag) { const o = ITEMS.filter((e) => /^l\d/.test(e.id)), e = o[Math.floor(this.rnd() * o.length)]; k.bag.push([e.i, Math.round(e.lot * 0.6)]); this.touch(p); return void this.tell(p, 'foundlot', e.i); } this.tell(p, 'dust', G.pick(this.rnd, 6));
  });
  on('trunk', function (p, q) { this.world('steam', p.x, p.y, p, 0); return this.paper(p, 'trunk', q.arg); });

  // ================================================================== 舊館
  on('photo', function (p) { this.clue(p, 'photo'); return this.paper(p, 'photo'); });
  P.coins = function (p, n) { this.st(p).oc += n; this.dirty(p); };
  on('crank', function (p, q, k) { if (this.now < (k.cool.crank || 0)) return true; if (k.oc < R.old.crank) return this.tell(p, 'nocoin'); k.cool.crank = this.now + 1.6; const r = this.rnd(), n = r < 0.42 ? 0 : r < 0.8 ? 1 : r < 0.95 ? 2 : 5; this.coins(p, n - R.old.crank); this.world('light', q.x, q.y, p, 1 + n); this.log(p, 'crank'); return this.tell(p, n > 1 ? 'crankwin' : n ? 'cranksame' : 'cranklose', n); });
  on('oldt', function (p) { return this.menu(p, 'oldt'); });
  pick('oldt', function (p, i, a, k) { const n = R.old.bet[a]; if ((i !== 0 && i !== 1) || !n || this.now < (k.cool.oldt || 0)) return; if (k.oc < n) return void this.tell(p, 'nocoin'); k.cool.oldt = this.now + 1.2; const w = this.rnd() < R.old.back, hi = w ? i === 1 : i === 0, d = 1 + G.pick(this.rnd, 3) + (hi ? 3 : 0); this.coins(p, w ? n : -n); this.log(p, 'oldbet', n); this.tell(p, w ? 'oldwin' : 'oldlose', n, d); this.world('light', p.x, p.y, p, 1 + (w ? n : 0)); });
  P.oldCounter = function (p) { const k = this.st(p); if (!k.met) { k.met = true; this.coins(p, R.old.gift); this.tell(p, 'pushed', R.old.gift); } return this.menu(p, 'oldbar', [k.own || 0]); };
  pick('oldbar', function (p, i, a, k) { const d = R.shop[i]; if (!d) return; if (d.outfit !== undefined && (k.own || 0) & (1 << d.outfit)) return; if (k.oc < d.cost) return void this.tell(p, 'nocoin'); if (d.item) { if (k.bag.length >= R.bag) return void this.tell(p, 'bagfull'); k.bag.push([itemAt[d.item], 0]); } else { k.own = (k.own || 0) | (1 << d.outfit); k.fit = d.outfit; this.ver++; } this.coins(p, -d.cost); this.log(p, 'oldbuy', i); this.tell(p, 'nodded', i); });

  // ================================================================== 拍賣廳、準備室
  on('look', function (p, q) { const A = this.auction, i = A.lots[q.arg]; if (!i) return this.tell(p, 'emptystand'); return this.paper(p, 'lot', [i.item, i.jar ? i.jar.by : 0, i.jar ? i.jar.q.k : 0, Math.round(i.base * 0.4)]); });
  on('bid', function (p) { return this.auction.raise(p); });
  on('covered', function (p, q) { this.world('breath', q.x, q.y, p, 0); this.log(p, 'covered'); return this.tell(p, 'breath'); });
};
