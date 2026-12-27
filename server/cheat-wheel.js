'use strict';
/*
 * PIXEL ARENA - 輪盤的三招（V0.57；共同的流程在 server/cheat.js，數字在 shared/cheat.js）
 *
 * 磁力控制  桌子.cx.mag = { by, l: [格子…] }：下一次轉的時候，球落在這幾格的機率加倍。破綻（球不自然地轉一下）在球快停的時候才出現。
 * 加速球    桌子.cx.ball = { by, t 手感 }：球開始轉之後 .hint = 大概落在哪 12 格，late 秒之內可以用 ['h', 'late', 多少] 在那 12 格各補一注。
 * 作弊輪盤  桌子.cx.rig = { by, color 0 紅 1 黑, until }：指定的顏色開出的機率是 75%，全桌都受影響。要買通荷官，或從員工通道進去動手。
 * wheel(t, out)：轉盤抽出來的格子 → 動過手腳的結果。先看作弊輪盤的顏色，再看磁鐵。
 */
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const { RULES: R, LACK } = X;

exports.install = function (Sleight) {
  const P = Sleight.prototype;
  P.can_magnet = function (p, t, a) { if (!this.has(p, 'magnet')) return LACK.magnet; if (t.phase !== 'bet') return LACK.before; return t.cx.mag || (a !== undefined && t.g.wheel.indexOf(a) < 0) ? LACK.on : 0; };
  P.do_magnet = function (p, t, a) { const at = t.g.wheel.indexOf(a); if (at < 0) return {}; t.cx.mag = { by: p, l: X.arc(t.g.wheel, at, R.arc[t.g.id]) }; t.ver++; return { delay: this.landing(t) }; };
  P.can_fastball = function (p, t) { if (!this.has(p, 'ball')) return LACK.ball; if (t.phase !== 'bet') return LACK.before; return t.cx.ball ? LACK.on : 0; };
  P.do_fastball = function (p, t, a, b, k) { t.cx.ball = { by: p, t: k, hint: null, until: 0 }; this.wear(p, 'ball'); t.ver++; return { delay: this.landing(t) - t.g.spin * 0.6 }; };
  // 球大概幾秒後停下來
  P.landing = function (t) { return Math.max(0.3, t.until - this.now + t.g.spin - 0.5); };
  P.wheelsHere = function (p) { const F = p && G && require('../shared/casino.js').floorAt(p.x, p.y); return F ? this.pit.tables.filter((t) => t.g.wheel && t.d.f === F.i) : []; };
  // 坐在桌邊：要買通荷官。在員工通道：b = 第幾桌（同一層樓的輪盤）
  P.can_rigwheel = function (p, t, a, b) { if (a !== undefined && a !== 0 && a !== 1) return LACK.seat; if (t) { if (!t.g.wheel) return LACK.seat; if (t.cx.rig) return LACK.on; return this.bribed(p, t) ? 0 : LACK.bribe; } const l = this.wheelsHere(p); if (!l.length) return LACK.seat; if (b === undefined) return 0; const q = l.find((x) => x.d.i === b); return !q ? LACK.seat : q.cx.rig ? LACK.on : 0; };
  P.do_rigwheel = function (p, t, a, b) { const q = t || this.wheelsHere(p).find((x) => x.d.i === b); if (!q) return {}; q.cx.rig = { by: p, color: a === 1 ? 1 : 0, until: this.now + R.rig.last, n: 0 }; q.ver++; return {}; };

  P.wheel = function (t, out) {
    const x = t.cx, g = t.g, N = g.wheel.length, rnd = this.rnd, isCol = (n, c) => n >= 1 && n <= g.top && (G.isRed(n, g.top) ? 0 : 1) === c; let o = out;
    if (x.rig && this.now < x.rig.until) { const l = g.wheel.filter((n) => isCol(n, x.rig.color)), m = g.wheel.filter((n) => !isCol(n, x.rig.color)), s = rnd() < R.rig.color ? l : m; o = s[G.pick(rnd, s.length)]; x.rig.n++; if (rnd() < 0.06) this.leave(x.rig.by, { k: X.byId.rigwheel.i, cat: 'wheel', grade: 3, tell: 17, as: 58, size: 1, t, seen: true }, g.spin * 0.5); }
    if (x.mag) { const l = x.mag.l, p = Math.min(0.95, R.pull * l.length / N); const rest = g.wheel.filter((n) => l.indexOf(n) < 0); o = rnd() < p ? l[G.pick(rnd, l.length)] : l.indexOf(o) < 0 ? o : rest[G.pick(rnd, rest.length)]; x.mag = null; }
    if (x.ball) { const b = x.ball, right = rnd() < R.guess[b.t === 0 ? 0 : 1], at = g.wheel.indexOf(o), M = Math.min(R.peek, N - 1), off = G.pick(rnd, M); let from = at - off; if (!right) from = at + 1 + G.pick(rnd, N - M); b.hint = Array.from({ length: M }, (_, i) => g.wheel[((from + i) % N + N) % N]); b.until = this.now + R.late + 0.25; this.gc(b.by, 22, ...b.hint); }
    return o;
  };
  // 加速球補注：每一格各押 n
  P.late = function (p, n) {
    const t = this.tableOf(p), b = t && t.cx.ball; if (!b || b.by !== p || !b.hint || b.done || this.now > b.until || !Number.isInteger(n) || n < t.min) return false; const q = t.bets.get(p), had = q ? q.total : 0, all = n * b.hint.length; if (had + all > G.cap(p.cz.lv)) return this.pit.tell(p, 2, G.cap(p.cz.lv)); if (all > p.cz.chips) return this.pit.tell(p, 1, all);
    b.done = true; this.pit.take(p, all); const m = t.mine(p); for (const k of b.hint) { const i = t.g.at['n' + k]; m.m.set(i, (m.m.get(i) || 0) + n); } m.total += all; t.ver++; return true;
  };
  P.seeWheel = function (t, p, v, o) { const x = t.cx; if (!t.g.wheel) return; if (t.phase === 'bet' && x.ball && x.ball.hint) x.ball = null; if (x.mag && x.mag.by === p) o.mag = x.mag.l; if (x.ball && x.ball.by === p) o.ball = x.ball.hint || 1; if (x.rig && x.rig.by === p) o.rig = [x.rig.color, Math.ceil(x.rig.until - this.now)]; };
};
