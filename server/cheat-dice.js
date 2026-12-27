'use strict';
/*
 * PIXEL ARENA - 骰桌的五招（V0.57；共同的流程在 server/cheat.js，數字在 shared/cheat.js）
 *
 * 換過的骰子在 桌子.cx.fake = { by 誰的, kind 'plain'／'bias'／'load', face 哪一面, left 換的人已經離開 }，一次只換得了一顆：
 *   大小、總和、骰寶：莊家那幾顆裡的一顆      接龍：大家輪流用的兩顆裡的一顆（所以下一個人也會用到）      淘汰、吹牛：只有自己那一份裡的一顆
 * 偏心、灌鉛：自己開的桌直接生效；別的桌先在口袋裡弄好（p.cz.ch.tune），再用「換骰」放上桌。
 * 換的人走了沒換回來，下一次擲的時候就會被發現（found）。灌了鉛的骰子，下一個拿起來的人一定知道；莊家的桌子前四局沒事，之後荷官會拿起來看。開出三同的時候荷官會驗骰子（灌鉛的一定驗得出來）。
 * 偷骰（p.cz.ch.die）：淘汰的時候自己最低就重擲比較小的那一顆；吹牛開盅差一個的時候改一顆。用掉就沒了。
 * 假搖骰（p.cz.ch.hold）：下一次擲直接用上一次的點數（p.cz.ch.roll）。
 */
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const { RULES: R, LACK } = X;
const KINDS = { plain: 0, bias: 1, load: 2 }, NOISE = { plain: 0.01, bias: 0.02, load: 0.1 };      // 每擲一次，旁邊的人聽出不對的機會

exports.install = function (Sleight) {
  const P = Sleight.prototype, own = (t) => t.g.kind === 'last' || t.g.kind === 'bluff';

  P.can_dswap = function (p, t) { const f = t.cx.fake; if (f && f.by !== p) return LACK.on; if (!f && !this.has(p, 'dice')) return LACK.dice; if (t.g.kind === 'spots' && t.phase !== 'bet' && t.phase !== 'pay') return LACK.before; return t.phase === 'seen' ? LACK.before : 0; };
  P.do_dswap = function (p, t) { const x = t.cx, c = this.st(p); if (x.fake) x.fake = null; else x.fake = Object.assign({ by: p, left: false }, c.tune || { kind: 'plain', face: 0 }); t.ver++; return { back: !x.fake }; };
  const tune = (kind) => { P['can_' + kind] = function (p, t, a) { if (a !== undefined && !(a >= 1 && a <= 6)) return LACK.dice; const f = t.cx.fake; if (f) return LACK.on; return t.host === p || this.has(p, 'dice') ? 0 : LACK.dice; }; P['do_' + kind] = function (p, t, a) { if (!(a >= 1 && a <= 6)) return {}; if (t.host === p) t.cx.fake = { by: p, kind, face: a, left: false }; else this.st(p).tune = { kind, face: a }; t.ver++; return {}; }; };
  tune('bias'); tune('load');

  P.can_dsteal = function (p, t) { const s = t.seatOf(p), c = this.st(p); if (c.die) return LACK.holding; return s && s.in && !s.out && t.busy ? 0 : LACK.hand; };
  P.do_dsteal = function (p, t) { this.st(p).die = { t }; t.ver++; return {}; };
  P.can_dfake = function (p, t) { const c = this.st(p), s = t.seatOf(p); if (c.hold) return LACK.on; return c.roll && c.roll.t === t ? (s && s.in && !s.out && t.busy ? 0 : LACK.hand) : LACK.last; };
  P.do_dfake = function (p, t) { this.st(p).hold = t; t.ver++; return {}; };

  // ------------------------------------------------------------------ 擲的時候
  P.die6 = function () { return 1 + G.pick(this.rnd, 6); };
  P.fakeOne = function (f) { return f.kind === 'plain' ? this.die6() : X.fakeDie(this.rnd, f.kind, f.face); };
  // 有動過手腳的骰子在桌上滾：偶爾有人聽得出來
  P.noise = function (t, f) { if (this.rnd() < NOISE[f.kind]) this.leave(f.by, { k: X.byId[f.kind === 'load' ? 'load' : 'bias'].i, cat: 'dice', grade: 2, tell: f.kind === 'load' ? 12 : 11, as: 57, size: 0, t, seen: true }, t.g.kind === 'spots' ? 1.4 : 0.7); };
  // 換的人已經走了：下一個拿到的人發現
  P.found = function (t, q) { const f = t.cx.fake; if (!f) return; t.cx.fake = null; t.ver++; this.gh(t.d.x, t.d.y, 3, t.d.i, 1); if (q && !q.gst) this.gc(q, 27); if (!this.pit.gone(f.by) && f.by.alive && !f.by.cz.out && !f.by.cz.jail) this.caught(f.by, { cat: 'dice', grade: 2, t, k: X.byId.dswap.i }, null, { hard: true }); };
  P.houseDice = function (t, out) { const f = t.cx.fake; if (!f) return out; if (f.left) { this.found(t, null); return out; } const o = out.slice(), H = R.house; o[Math.floor(this.rnd() * o.length)] = this.fakeOne(f); f.n = (f.n || 0) + 1; if ((f.n > H.free && this.rnd() < (f.kind === 'load' ? H.load : H.bias * (f.n - H.free) * (f.n - H.free))) || (o.length === 3 && o[0] === o[1] && o[1] === o[2] && this.rnd() < H.triple[f.kind])) { this.found(t, null); return o; } this.noise(t, f); return o; };      // 荷官拿起來看、開出三同要驗：當場抓到，這一局的注沒收
  // 記住每個人上一次擲的，假搖骰用
  P.keep = function (p, t, l) { const c = this.st(p), was = c.hold === t && c.roll && c.roll.t === t ? c.roll.l : null; if (c.hold === t) c.hold = null; const o = was ? was.slice(0, l.length).concat(l.slice(was.length)) : l; c.roll = { t, l: o.slice() }; return o; };
  P.chainDice = function (t, out) {
    const s = t.play[t.turn], f = t.cx.fake; let o = out.slice(); if (!s) return o; if (f && f.left) this.found(t, s.p); else if (f) { o[this.rnd() < 0.5 ? 0 : 1] = this.fakeOne(f); this.noise(t, f); if (s.p !== f.by && this.rnd() < (R.feel[f.kind] || 0.02)) this.heavy(s.p, f, t); } return this.keep(s.p, t, o);
  };
  // 拿起來就知道有問題：這一刻他指得出來是誰的
  P.heavy = function (q, f, t) { const rec = this.leave(f.by, { k: X.byId.load.i, cat: 'dice', grade: 2, tell: 12, as: 0, size: 1, t, seen: false }, 1e9); rec.tellAt = this.now; this.tells.splice(this.tells.indexOf(rec), 1); rec.by.add(q.id); if (q.gst) this.mind.saw(q, f.by, 12, 2); else { this.gc(q, 27); this.tell(q, f.by, 12, 1); } };
  P.lastDice = function (t, list) {
    const f = t.cx.fake, l = list.map((q) => { const s = t.seats[q[0]]; if (!s) return q; let o = [q[1], q[2]]; if (f && f.by === s.p) { if (f.left) this.found(t, null); else { o[this.rnd() < 0.5 ? 0 : 1] = this.fakeOne(f); this.noise(t, f); } } o = this.keep(s.p, t, o); return [q[0], o[0], o[1]]; });
    const low = () => Math.min(...l.map((q) => q[1] + q[2])); for (const q of l) { const s = t.seats[q[0]], c = s && this.st(s.p); if (!c || !c.die || c.die.t !== t || q[1] + q[2] !== low()) continue; const i = q[1] <= q[2] ? 1 : 2; q[i] = Math.max(q[i], this.die6()); this.used(s.p, c, t); } return l;      // 藏著的那一顆：重擲之後挑大的放回去
  };
  P.used = function (p, c, t) { c.die = null; c.sent = ''; this.leave(p, { k: X.byId.dsteal.i, cat: 'dice', grade: 2, tell: 13, as: 57, size: 0, t, seen: this.rnd() < X.seen(1, this.watchers(p).length, this.lv(p, 'dsteal'), 0.6) }, 0.5); };
  // 吹牛發骰子
  P.handDice = function (t, s) { let l = Array.from({ length: s.n }, () => this.die6()); const f = t.cx.fake; if (f && f.by === s.p && l.length) { if (f.left) this.found(t, null); else l[0] = this.fakeOne(f); } l = this.keep(s.p, t, l); return l.sort(); };
  // 吹牛開盅之前：藏著骰子的人（喊的人或開的人）差一個就改一顆
  P.opening = function (t, who) {
    const [n, f] = t.bid, all = () => { let k = 0; for (const q of t.play) if (!q.out) k += G.countFace(q.dice, f); return k; }; for (const s of [t.by, who]) { const c = this.st(s.p); if (!c.die || c.die.t !== t || s.out) continue; const k = all(); if (s === t.by && k === n - 1) { const i = s.dice.findIndex((d) => d !== f && d !== 1); if (i >= 0) { s.dice[i] = f; this.used(s.p, c, t); } } else if (s === who && k === n) { const i = s.dice.findIndex((d) => d === f || d === 1); if (i >= 0) { s.dice[i] = f === 6 ? 5 : f + 1; this.used(s.p, c, t); } } }
  };

  P.seeDice = function (t, p, v, o) { const x = t.cx, c = p.cz.ch; if (!c || t.g.wheel || t.g.rim) return; if (x.fake && x.fake.by === p) o.fake = [KINDS[x.fake.kind], x.fake.face]; if (c.tune) o.tune = [KINDS[c.tune.kind], c.tune.face]; if (c.hold === t) o.hold = c.roll.l; if (c.die && c.die.t === t) o.die = 1; void own; };
};
