/*
 * PIXEL ARENA - 撞球室的撞球（V0.59；伺服器與瀏覽器共用同一個算法）
 *
 * 一顆白球、七顆色球、六個袋口。伺服器算完整桿的結果，只把「開始的位置和白球的速度」送給瀏覽器；瀏覽器用同一個 step() 播出來，停下來的位置以伺服器的為準。
 * 只用加減乘除和開根號（每個瀏覽器算出來都一樣），角度在送出去之前就換成速度。
 *   rack()                     開球的擺法 [[x, y, 在桌上嗎]…]，第 0 顆是白球
 *   step(balls, ev)            走 1/120 秒；ev 收集 ['pot', 第幾顆] ['hit', 力道]
 *   run(balls)                 走到全部停下來，回傳 { pots 進了哪幾顆, first 白球先碰到第幾顆（-1 = 沒碰到）, t 幾秒 }
 *   shot(角度, 力道 0～100)      白球的速度
 *   aim(balls, 亂數, 手有多穩)     電腦怎麼打 → [角度, 力道]
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CUE = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const W = 200, H = 100, R = 4, HOLE = 8.4, DT = 1 / 120, DRAG = 46, N = 7, POCKETS = [[0, 0], [W / 2, -1.5], [W, 0], [0, H], [W / 2, H + 1.5], [W, H]], HEAD = [50, 50];
function rack() { const b = [[HEAD[0], HEAD[1], 1]], d = R * 2 + 0.3; let x = 138; for (const [row, n] of [[0, 1], [1, 2], [2, 3], [3, 1]]) { for (let i = 0; i < n; i++) b.push([x + row * d * 0.87, H / 2 + (i - (n - 1) / 2) * d, 1]); } return b.map((q) => [q[0], q[1], q[2], 0, 0]); }
function step(b, ev) {
  let live = false; for (const q of b) { if (!q[2] || (q[3] === 0 && q[4] === 0)) continue; q[0] += q[3] * DT; q[1] += q[4] * DT; const v = Math.sqrt(q[3] * q[3] + q[4] * q[4]), n = v - (DRAG + v * 0.35) * DT; if (n <= 1.2) q[3] = q[4] = 0; else { q[3] *= n / v; q[4] *= n / v; live = true; } }
  for (let i = 0; i < b.length; i++) {
    const p = b[i]; if (!p[2]) continue; for (const k of POCKETS) { const dx = p[0] - k[0], dy = p[1] - k[1]; if (dx * dx + dy * dy < HOLE * HOLE) { p[2] = 0; p[3] = p[4] = 0; if (ev) ev.push(['pot', i]); break; } } if (!p[2]) continue;
    if (p[0] < R) { p[0] = R; p[3] = Math.abs(p[3]) * 0.82; } else if (p[0] > W - R) { p[0] = W - R; p[3] = -Math.abs(p[3]) * 0.82; } if (p[1] < R) { p[1] = R; p[4] = Math.abs(p[4]) * 0.82; } else if (p[1] > H - R) { p[1] = H - R; p[4] = -Math.abs(p[4]) * 0.82; }
    for (let j = i + 1; j < b.length; j++) {
      const q = b[j]; if (!q[2]) continue; let dx = q[0] - p[0], dy = q[1] - p[1], d2 = dx * dx + dy * dy; if (d2 >= 4 * R * R || d2 === 0) continue; const d = Math.sqrt(d2); dx /= d; dy /= d; const push = (2 * R - d) / 2; p[0] -= dx * push; p[1] -= dy * push; q[0] += dx * push; q[1] += dy * push;
      const rel = (p[3] - q[3]) * dx + (p[4] - q[4]) * dy; if (rel <= 0) continue; const k = rel * 0.97; p[3] -= dx * k; p[4] -= dy * k; q[3] += dx * k; q[4] += dy * k; live = true; if (ev) ev.push(['hit', rel, i, j]);
    }
  }
  return live;
}
function run(b) { const ev = [], o = { pots: [], first: -1, t: 0 }; let n = 0; while (step(b, ev) && n < 2400) n++; for (const e of ev) { if (e[0] === 'pot') o.pots.push(e[1]); else if (o.first < 0 && (e[2] === 0 || e[3] === 0)) o.first = e[2] === 0 ? e[3] : e[2]; } o.t = n * DT; for (const q of b) q[3] = q[4] = 0; return o; }
function shot(a, power) { const v = 60 + Math.max(0, Math.min(100, power)) * 3.6; return [Math.round(Math.cos(a) * v * 100) / 100, Math.round(Math.sin(a) * v * 100) / 100]; }
// 兩點之間有沒有別的球擋著
function clear(b, x0, y0, x1, y1, skip) { const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1; for (let i = 0; i < b.length; i++) { if (!b[i][2] || skip.indexOf(i) >= 0) continue; const t = Math.max(0, Math.min(1, ((b[i][0] - x0) * dx + (b[i][1] - y0) * dy) / L2)), ex = x0 + dx * t - b[i][0], ey = y0 + dy * t - b[i][1]; if (ex * ex + ey * ey < 4 * R * R * 0.94) return false; } return true; }
function aim(b, rnd, steady) {
  const c = b[0]; let best = null, bs = -1e9; for (let i = 1; i < b.length; i++) { if (!b[i][2]) continue; for (const k of POCKETS) {
    const dx = k[0] - b[i][0], dy = k[1] - b[i][1], d = Math.sqrt(dx * dx + dy * dy) || 1, gx = b[i][0] - dx / d * 2 * R, gy = b[i][1] - dy / d * 2 * R, cx = gx - c[0], cy = gy - c[1], cd = Math.sqrt(cx * cx + cy * cy) || 1, cut = (cx * dx + cy * dy) / (cd * d); if (cut < 0.25 || !clear(b, c[0], c[1], gx, gy, [0, i]) || !clear(b, b[i][0], b[i][1], k[0], k[1], [0, i])) continue;
    const s = cut * 60 - d * 0.22 - cd * 0.1; if (s > bs) { bs = s; best = [Math.atan2(cy, cx), 22 + (d + cd) * 0.22 / cut]; } } }
  if (!best) { const l = b.map((q, i) => i).filter((i) => i && b[i][2]), q = b[l[Math.floor(rnd() * l.length)] || 1]; best = [Math.atan2(q[1] - c[1], q[0] - c[0]), 55]; } const shake = (rnd() + rnd() + rnd() - 1.5) * steady; return [best[0] + shake, Math.max(14, Math.min(100, best[1] * (0.9 + rnd() * 0.25)))];
}
return { W, H, R, HOLE, DT, N, POCKETS, HEAD, rack, step, run, shot, aim, clear };
});
