'use strict';
/*
 * PIXEL ARENA - 賭場的賠率核對（V0.56 第 6 批）：node tools/casino-odds.js [每種幾局，預設 100000] [只跑哪一種]
 *
 * 用伺服器真正的程式打：押格子的用同一個 draw()／back()，黑傑克、老虎機、賽馬、對賭的桌子都是 server/ 裡的那幾個 class，只是不用等倒數。
 * 印出來的「賭場優勢」= 平均每押 100 籌碼，賭場留下多少。±是 95% 的誤差。
 */
const C = require('../shared/casino.js'), G = require('../shared/gamble.js'), { Room } = require('../server/room.js'), { Loadout } = require('../shared/weapons.js');
const N = Math.max(1000, +process.argv[2] || 100000), ONLY = process.argv[3] || '';

function setup(n) {
  const r = new Room('odds', { testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }), l = []; r.casino.pit.patrons.frozen = true; r.casino.law.frozen = true;
  for (let i = 0; i < n; i++) { const p = r.addPlayer({ id: 's' + i, emit() {} }, 'p' + i, { loadout: Loadout.normalize({ c: 'vampire', t: 'frag', e: {} }), rk: 'k' + i }); r.casino.enter(p, { test: true }); r.casino.setLevel(p, 11); p.cz.chips = 1e12; l.push(p); } return { r, l, pit: r.casino.pit };
}
class Tally { constructor() { this.n = 0; this.bet = 0; this.net = 0; this.sq = 0; } add(bet, back) { const x = bet - back; this.n++; this.bet += bet; this.net += x; this.sq += x * x; } get edge() { return this.net / this.bet * 100; } get err() { const m = this.net / this.n, v = this.sq / this.n - m * m; return 1.96 * Math.sqrt(v / this.n) / (this.bet / this.n) * 100; } }
const table = (pit, game) => pit.tables.find((t) => t.d.game === game);

// 押格子：每一格各押 N 局（同一次開獎大家一起算）
const memo = {}; function spots(id) { return memo[id] || (memo[id] = spots1(id)); }
function spots1(id) { const g = G.GAMES[id], T = g.spots.map(() => new Tally()), rnd = require('../server/gamble.js').random, seen = new Map(); for (let i = 0; i < N; i++) { const o = g.draw(rnd), k = String(o), q = seen.get(k); if (q) q[1]++; else seen.set(k, [o, 1]); }
  for (const [o, n] of seen.values()) for (let k = 0; k < T.length; k++) { const x = 1 - g.back(k, o); T[k].n += n; T[k].bet += n; T[k].net += x * n; T[k].sq += x * x * n; } const real = g.spots.map((s, i) => { let e = 0; for (const [o, p] of g.all()) e += p * g.back(i, o); return (1 - e) * 100; }); return g.spots.map((s, i) => ({ name: s.name, edge: T[i].edge, err: T[i].err, real: real[i] })); }

// 黑傑克：照基本打法，一桌六個人
function jack() {
  const { r, l, pit } = setup(6), t = table(pit, 'jack'), T = new Tally(); l.forEach((p, i) => { p.cz.seat = { t, i }; t.sit(p, i); }); let guard = 0;
  while (T.n < N) {
    t.open(); for (const p of l) t.act(p, ['b', 0, 100]); t.deal(); if (t.phase !== 'deal') throw new Error('沒有發牌 ' + t.phase); t.next();
    while (t.phase === 'play') { const s = t.seats[t.turn], h = s.hands[t.hand], c = t.can(s); t.move(s, G.basic(h.c, t.house[0], c.d, c.p)); if (++guard > 1e9) throw new Error('停不下來'); }
    t.pay(); for (const s of t.sitting()) { let bet = 0; for (const h of s.hands) bet += h.bet; T.add(100, 100 - bet + s.won); } r.events.length = 0;      // 優勢照原本的一份注算（一般的講法）
  } return T;
}
function slots() { const { r, l, pit } = setup(1), p = l[0], T = new Tally(), R = new Tally(), m = Object.values(C.machines)[0]; pit.machine(p, m); const M = p.cz.mach, go = (X, rig) => { for (let i = 0; i < N; i++) { M.q.net = 0; M.q.rig = rig; M.until = 0; pit.spin(p, 5); const e = M.res; if (e.rig !== rig) throw new Error('做局的狀態不對'); X.add(5, e.k * e.n); pit.reel(p, M); r.events.length = 0; } }; go(T, false); go(R, true); return { fair: T, rig: R }; }
function race() { const { pit } = setup(1), t = pit.race, W = new Tally(), P = new Tally(), Q = new Tally(), S = new Tally(); for (let i = 0; i < N; i++) { if (i % 20 === 0) t.make(); else { t.form = t.hs.map(() => G.formOf(pit.rnd)); t.look = t.form.map((f) => (pit.rnd() < 0.6 ? f : G.formOf(pit.rnd))); } const w = t.hs.map((h, k) => G.power(h, t.form[k])), o = G.finishOrder(w, pit.rnd), a = G.pick(pit.rnd, 6), q = 12 + G.pick(pit.rnd, 15); W.add(10, G.raceHit(a, o) ? 10 * t.odds[a] : 0); P.add(10, G.raceHit(6 + a, o) ? 10 * t.odds[6 + a] : 0); Q.add(10, G.raceHit(q, o) ? 10 * t.odds[q] : 0); let b = 0; for (let k = 1; k < 6; k++) if (t.look[k] > t.look[b] || (t.look[k] === t.look[b] && t.odds[k] < t.odds[b])) b = k; S.add(10, G.raceHit(b, o) ? 10 * t.odds[b] : 0); } return { win: W, place: P, pair: Q, look: S }; }
// 對賭：全部的人放進去多少、拿回來多少
function versus(id, n, play) { const { r, l, pit } = setup(n), t = table(pit, id), T = new Tally(); l.forEach((p, i) => { p.cz.seat = { t, i }; t.sit(p, i); }); const K = Math.min(N, id === 'chain' || id === 'last' ? 20000 : 3000); for (let i = 0; i < K; i++) { for (const p of l) p.cz.chips = 1e7; const a = l.reduce((x, p) => x + p.cz.chips, 0); t.act(l[0], ['join', 1]); for (const p of l) t.act(p, ['join', 1]); t.phase = 'ready'; t.until = 0; r.time += 1; t.tick(r.time); let guard = 0; while (t.phase !== 'show') { r.time += 100; play(t, l, r); if (t.phase !== 'show') t.tick(r.time); if (++guard > 5000) throw new Error(id + ' 停不下來'); } const put = t.play.reduce((x, s) => x + s.paid, 0), b = l.reduce((x, p) => x + p.cz.chips, 0); T.add(id === 'thirteen' ? a - b > 0 ? (a - b) / 0.03 : 1 : put, id === 'thirteen' ? (a - b > 0 ? (a - b) / 0.03 : 1) - (a - b) : put - (a - b)); r.time += 100; t.tick(r.time); r.events.length = 0; } return T; }

const rows = [], want = (k) => !ONLY || ONLY === k, f = (v) => (v < 0 ? '' : ' ') + v.toFixed(2) + '%';
module.exports = { spots, jack, slots, race, versus, setup, Tally, table };
if (require.main === module) {
  console.log('每種 ' + N + ' 局。賭場優勢（±95% 誤差）　理論值　規格寫的');
  const SPEC = { bigsmall: '2.8%', sum7: '16.7%', sicbo: '大小 2.8%，其他 7～19%', mini: '7.7%', amer: '5.3%', french: '2.7%，退半注的押法 1.35%', wheel54: '11～24%' };
  for (const id of Object.keys(SPEC)) { if (!want(id)) continue; const l = spots(id), by = new Map(); l.forEach((q) => { const k = q.real.toFixed(2); (by.get(k) || by.set(k, []).get(k)).push(q); }); console.log('\n' + G.GAMES[id].name + '　規格：' + SPEC[id]); for (const [k, q] of by) { const e = q.reduce((a, x) => a + x.edge, 0) / q.length, s = q[0].err; console.log('  ' + f(e) + ' ±' + s.toFixed(2) + '　理論 ' + k + '%　' + (q.length > 6 ? q.length + ' 格' : q.map((x) => x.name).join('、'))); } }
  if (want('jack')) { const T = jack(); console.log('\n黑傑克（基本打法）　規格：約 0.5%\n  ' + f(T.edge) + ' ±' + T.err.toFixed(2) + '　' + T.n + ' 手'); }
  if (want('slots')) { const S = slots(); console.log('\n老虎機　規格：平常約 8%\n  ' + f(S.fair.edge) + ' ±' + S.fair.err.toFixed(2) + '　理論 ' + ((1 - G.slotReturn()) * 100).toFixed(2) + '%　平常\n  ' + f(S.rig.edge) + ' ±' + S.rig.err.toFixed(2) + '　做局的時候'); }
  if (want('race')) { const R = race(); console.log('\n賽馬　規格：約 10%'); console.log('  ' + f(R.win.edge) + ' ±' + R.win.err.toFixed(2) + '　獨贏（隨便押一匹）\n  ' + f(R.place.edge) + ' ±' + R.place.err.toFixed(2) + '　位置\n  ' + f(R.pair.edge) + ' ±' + R.pair.err.toFixed(2) + '　連贏\n  ' + f(R.look.edge) + ' ±' + R.look.err.toFixed(2) + '　獨贏，只押看起來狀態最好的那一匹（會看的人）'); }
  if (want('versus')) { const quick = (t, l) => { for (const p of l) t.act(p, ['roll']); }; console.log('\n玩家對賭　規格：抽 3%'); for (const [id, n, fn] of [['chain', 4, quick], ['last', 6, quick], ['bluff', 4, () => {}], ['holdem', 6, (t, l) => { const s = t.turn >= 0 && t.play[t.turn]; if (t.phase === 'turn' && s) t.move(s.p, s, [Math.random() < 0.15 ? 'fold' : Math.random() < 0.1 ? 'all' : 'call']); void l; }], ['thirteen', 4, () => {}]]) { const T = versus(id, n, fn); console.log('  ' + f(T.edge) + '　' + G.GAMES[id].name + '（' + T.n + ' 局）'); } }
  setTimeout(() => process.exit(0), 50);
}
void rows;
