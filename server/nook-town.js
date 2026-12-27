'use strict';
/*
 * PIXEL ARENA - 典當行、裁縫店、小教堂、醫務室（V0.58；數字在 shared/nook.js 的 RULES）
 *
 * 抵押：把自己這個角色的 Q／E／C 其中一格交給放貸人，馬上拿到籌碼（算在本錢裡，不算贏的）；那一格在賭場裡就按不出來，贖回才還你。
 *   每一筆是 k.pw 的一列 { ch 哪個角色, k 第幾格, n 多少, due 什麼時候到期, late 過期了, gone 被別人買走或拿走了 }，也是牆上的一個罐子 this.jars。
 *   罐子一開始在店裡，放久了搬去地下室的倉庫（贖回一樣找他）。過期之後誰都買得到，也可能被拿去拍賣；原主人仍然可以用比較貴的價錢贖回。
 *   罐子被別人拿在手上的時候，這一場都贖不回來，要那個人自己還你；離開賭場之後罐子回到店裡，下次進來可以再贖。
 * 小教堂：不能動武、不能放技能，警衛不進來，但是會在門口等。
 */
const C = require('../shared/casino.js');
const N = require('../shared/nook.js');
const G = require('../shared/gamble.js');
const CH = require('../shared/characters.js');
const { RULES: R, ITEMS, itemAt } = N;

exports.install = function (Nook) {
  const P = Nook.prototype, on = (id, f) => { P['on_' + id] = f; }, pick = (id, f) => { P['pick_' + id] = f; }, turnTo = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const DOOR = (() => { const d = C.doors.find((q) => q.id === 'chapelS').leafBox; return { x: d.x + d.w / 2, y: d.y + d.h + 34 }; })();
  P.townSetup = function () { this.jars = []; this.jarId = 1; };

  // ================================================================== 典當行
  // 打開選單的時候給：[抵押得出去的格, 自己的抵押, 買得到的罐子, 口袋裡收的東西]
  P.pawnShop = function (p) {
    const k = this.st(p), free = [0, 1, 2].filter((i) => (p.cs[i] || p.ks[i]) && !k.pw.some((q) => q.ch === p.chr.id && q.k === i)); return this.menu(p, 'pawn', [free, k.pw.map((q) => [q.k, this.owed(q), q.late ? 1 : 0, q.gone ? 1 : 0, q.ch === p.chr.id ? 1 : 0, Math.max(0, CH.list.findIndex((c) => c.id === q.ch))]), this.jars.filter((j) => j.late() && j.hold === 0 && j.by !== p.id).slice(0, 5).map((j) => [j.id, j.by, j.q.k, this.price(j)]), k.bag.map((q, i) => [i, this.worth(q)]).filter((q) => q[1] > 0)]);
  };
  P.owed = function (q) { return Math.ceil(q.n * (q.late ? R.pawn.late : 1 + R.pawn.fee)); };
  P.price = function (j) { return Math.ceil(j.q.n * R.pawn.late); };
  P.worth = function (q) { const I = ITEMS[q[0]]; if (I.id === 'jar') { const j = this.jars.find((o) => o.id === q[1]); return j ? Math.floor(j.q.n * R.auction.resale) : 0; } return I.lot ? Math.floor((q[1] || I.lot) * R.auction.resale) : 0; };
  // 把抵押的東西裝進罐子，擺到牆上
  P.shelve = function (p, q) {
    const self = this, j = { id: this.jarId++, by: p.id, sid: p.sid, q, hold: 0, at: this.now, depot: false, away: false, late: () => !!q.late, row: () => [j.id, j.by, q.k, j.hold ? 2 : j.depot ? 1 : 0, q.late ? 1 : 0, j.hold] }; q.jar = j.id; this.jars.push(j); this.ver++; void self; return j;
  };
  P.unshelve = function (j) { const i = this.jars.indexOf(j); if (i >= 0) this.jars.splice(i, 1); this.ver++; };
  // 還給原主人：技能拿回來
  P.redeem = function (p, q) { const k = this.st(p), i = k.pw.indexOf(q), j = this.jars.find((o) => o.id === q.jar); if (i >= 0) k.pw.splice(i, 1); if (j) this.unshelve(j); this.dirty(p); this.world('jar', p.x, p.y, p, q.k); };
  pick('pawn', function (p, i, a, k) {
    const s = p.cz; if (i === 0) {
      if (a < 0 || a > 2 || !(p.cs[a] || p.ks[a]) || k.pw.length >= 6 || k.pw.some((q) => q.ch === p.chr.id && q.k === a)) return; const n = R.pawn.sums[a], q = { ch: p.chr.id, k: a, n, due: this.now + R.pawn.due, at: this.now, late: false, gone: false }; k.pw.push(q); this.shelve(p, q); this.give(p, n); s.seed += n; this.dirty(p); this.world('jar', p.x, p.y, p, a); this.log(p, 'pawn', a); this.tell(p, 'pawnin', a, n); return;
    }
    if (i === 1) { const q = k.pw[a]; if (!q) return; if (q.gone) return void this.tell(p, 'jargone'); const n = this.owed(q); if (!this.pay(p, n)) return; s.seed = Math.max(0, s.seed - q.n); this.redeem(p, q); this.log(p, 'redeem', q.k); this.tell(p, 'pawnout', q.k); return; }
    if (i === 2) { const j = this.jars.find((o) => o.id === a); if (!j || !j.late() || j.hold || j.by === p.id) return void this.tell(p, 'jargone'); if (k.bag.length >= R.bag) return void this.tell(p, 'bagfull'); if (this.pay(p, this.price(j))) { this.log(p, 'buyjar', j.by); this.carry(p, j); } return; }
    if (i === 3) { const q = k.bag[a]; if (!q) return; const n = this.worth(q); if (!n) return void this.tell(p, 'nosale'); k.bag.splice(a, 1); if (ITEMS[q[0]].id === 'jar') { const j = this.jars.find((o) => o.id === q[1]); if (j) this.unhand(j); } this.give(p, n); this.touch(p); this.tell(p, 'soldit', q[0], n); }
  });
  // 罐子到了別人手上：原主人胸口一緊
  P.carry = function (p, j) { j.hold = p.id; j.hsid = p.sid; j.q.gone = true; this.st(p).bag.push([itemAt.jar, j.id]); this.touch(p); this.ver++; const o = this.room.byId.get(j.by); if (o && o.sid === j.sid && o !== p) { this.touch(o); this.tell(o, 'chill', j.q.k); this.world('jar', o.x, o.y, o, 4); } this.tell(p, 'jarget', j.q.k, j.by); };
  P.unhand = function (j) { j.hold = 0; j.depot = false; j.at = this.now; j.q.gone = false; const o = this.room.byId.get(j.by); if (o && o.sid === j.sid) this.touch(o); if (j.away) this.unshelve(j); this.ver++; };
  const pocket = P.pocket; P.pocket = function (p, i, to) {
    const k = this.st(p), q = k.bag[i]; if (!q || ITEMS[q[0]].id !== 'jar') return pocket.call(this, p, i, to); const j = this.jars.find((o) => o.id === q[1]), o = this.room.byId.get(to); if (!to) return void this.tell(p, 'jarwarm'); if (!j || !o || o.id !== j.by || o.sid !== j.sid || Math.hypot(o.x - p.x, o.y - p.y) > 60) return void this.tell(p, 'notyours'); k.bag.splice(i, 1); this.touch(p); const w = this.st(o).pw.find((e) => e.jar === j.id); if (w) this.redeem(o, w); this.c.mood(p, 2); this.tell(p, 'gaveback', j.q.k, o.id); this.tell(o, 'gotback', j.q.k, p.id); this.log(p, 'gaveback', o.id);
  };
  // 罐子放久了搬去倉庫；拿著罐子的人離開了，罐子回到店裡；原主人離開了，罐子就不擺了
  P.jarTick = function (now) { for (let i = this.jars.length - 1; i >= 0; i--) { const j = this.jars[i]; if (j.hold) { const h = this.room.byId.get(j.hold); if (!h || h.sid !== j.hsid || !h.cz || !this.st(h).bag.some((q) => q[0] === itemAt.jar && q[1] === j.id)) this.unhand(j); } else if (j.away) { this.jars.splice(i, 1); this.ver++; } else if (!j.depot && now - j.at > R.pawn.move) { j.depot = true; this.ver++; } } };
  on('jar', function (p) { this.clue(p, 'jar'); return this.paper(p, 'jar'); });
  on('jars', function (p) { return this.paper(p, 'jars', this.jars.filter((j) => !j.hold).slice(0, 6).map((j) => [j.by, j.q.k, j.late() ? 1 : 0, j.depot ? 1 : 0])); });

  // ================================================================== 裁縫店
  P.tailorShop = function (p) { const k = this.st(p); return this.menu(p, 'tailor', [k.own || 0, k.fit, p.cz.dg ? 1 : 0]); };
  pick('tailor', function (p, i, a, k) {
    const s = p.cz, L = R.outfits; if (i < L.length) { const d = L[i], had = (k.own || 0) & (1 << i); if (d.old && !had) return; if (k.fit === i) return; if (!had && !this.pay(p, d.cost)) return; k.own = (k.own || 0) | (1 << i); k.fit = i; this.ver++; this.dirty(p); this.log(p, 'dressed', i); this.tell(p, 'fitted', i); return; }
    if (i === 10) { k.fit = -1; this.ver++; this.touch(p); this.tell(p, 'plain'); return; }
    if (i === 11) { const F = R.fake; if (s.dg) return void this.c.note(p, 4); if (s.stars && this.now - s.seenAt < 1.2) return void this.c.note(p, 3); if (!this.pay(p, F.cost)) return; s.dg = this.now + F.last; s.fake = true; this.c.law.sheath(p); s.ver = 0; this.c.ver++; this.log(p, 'fake'); this.tell(p, 'fake', F.last); }
  });
  on('dummy', function (p, q, k) { this.log(p, 'dummy'); return this.tell(p, q.arg === 1 ? 'dummymoved' : 'dummy', q.arg === 1 ? N.pose(k.visit, 1) : q.arg); });
  on('mirror', function (p) { const d = turnTo(p.aim, R.mirror.aim); if (d <= R.mirror.wide) { this.hold('mirror', 3.4); const b = C.doors[this.D.mirror].leafBox; this.log(p, 'mirror'); return this.world('door', b.x, b.y + b.h / 2, p, 3); } return this.tell(p, d < 0.75 ? 'creak' : 'mirror', p.aim > 0 ? 1 : 0); });

  // ================================================================== 小教堂
  // 躲進小教堂的人：警衛在門口等。回傳門口那一點，或 null
  P.asylum = function (p) { return this.holy(p) ? DOOR : null; };
  on('confess', function (p, q, k) { const seen = [], K = p.cz.log || []; for (let i = K.length - 1; i >= 0 && seen.length < 4; i--) if (seen.indexOf(K[i].k) < 0) seen.push(K[i].k); const { KINDS } = require('./casinolaw.js'); return this.menu(p, 'confess', [seen.map((s) => KINDS.indexOf(s)), k.conf ? 1 : 0]); });
  pick('confess', function (p, i, a, k) {
    if (i < 0 || i > 40) return; const s = p.cz; for (const o of this.people((q) => q !== p && this.holy(q) && Math.hypot(q.x - p.x, q.y - p.y) < R.confess.near)) this.tell(o, 'confession', i, p.id); this.log(p, 'confess'); this.world('candle', p.x, p.y, p, 9); if (k.conf) return void this.tell(p, 'again'); k.conf = 1; if (s.stars) { s.stars--; s.seenAt = this.now; s.ver = 0; this.c.ver++; this.tell(p, 'absolved', s.stars); } else this.tell(p, 'heardyou');
  });
  on('cushion', function (p) { return this.tell(p, 'warm'); });
  on('candle', function (p, q, k) { if (this.now < (k.cool.wax || 0)) return true; if (!this.pay(p, 1)) return true; k.cool.wax = this.now + 4; this.wax = Math.min(12, this.wax + 1); this.ver++; this.log(p, 'candle'); this.world('candle', q.x, q.y, p, this.wax); return this.tell(p, 'lit', G.pick(this.rnd, 3)); });

  // ================================================================== 醫務室
  P.clinic = function (p) { return this.menu(p, 'doctor', [Math.ceil((p.maxHp - p.hp) * R.doctor.per), this.dizzy(p) ? 1 : 0, this.st(p).shot ? 1 : 0]); };
  P.dizzy = function (p) { return this.c.pit.cheat.knack.loose(p) > 1; };
  pick('doctor', function (p, i, a, k) {
    const s = p.cz, D = R.doctor; if (i === 0) { const n = Math.ceil((p.maxHp - p.hp) * D.per); if (n <= 0) return void this.c.note(p, 13); if (!this.pay(p, n)) return; this.room.heal(p, p.maxHp - p.hp); this.log(p, 'doctor'); this.tell(p, 'mended'); return; }
    if (i === 1) { if (!this.dizzy(p)) return void this.tell(p, 'sober'); if (this.pay(p, D.sober)) { this.c.pit.cheat.knack.sober(p); this.tell(p, 'sobered'); } return; }
    if (i === 2) { if (!k.shot) return void this.tell(p, 'noshot'); if (this.pay(p, D.shot)) { k.shot = 0; this.tell(p, 'mended'); } return; }
    if (i === 3) { if (k.drug) return void this.tell(p, 'dosed'); if (!this.pay(p, 40)) return; k.drug = { heal: D.drug.heal, until: this.now + D.drug.last, at: this.now + 1 }; this.log(p, 'doctor'); this.paper(p, 'rx', p.id * 7 + Math.floor(this.now)); } void s;
  });
  on('patient', function (p) { this.world('eyes', C.npcs.find((n) => n.name === '醫生').x, C.npcs.find((n) => n.name === '醫生').y, p, 1); return this.tell(p, 'resting'); });
};
