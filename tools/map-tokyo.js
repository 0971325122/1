'use strict';
/*
 * PIXEL ARENA - 東京（V0.60）三層的俯視圖。
 *   node tools/map-tokyo.js [輸出資料夾 dist/tokyo] [倍率 1]
 * 每一層兩張：<層>.png = 遊戲裡的樣子；<層>-plan.png = 標出重生點（綠）、補給箱（藍，塔上那個是金色）、出入口（青框）、邊緣（紅線）、軌道（橘色斜線）、車門（黃）。
 */
const fs = require('fs'), path = require('path'), A = require('../public/js/tokyoart.js'), MAPS = require('../shared/maps.js'), { png, scale } = require('./map-image.js');
const T = 16, m = MAPS.byId.tokyo, K = m.tokyo, out = path.resolve(process.argv[2] || 'dist/tokyo'), k = +process.argv[3] || 1; fs.mkdirSync(out, { recursive: true });
const put = (P, x, y, c, a) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= P.w || y >= P.h) return; const i = (y * P.w + x) * 4, s = a === undefined ? 1 : a; for (let q = 0; q < 3; q++) P.d[i + q] = P.d[i + q] * (1 - s) + c[q] * s; P.d[i + 3] = 255; };
const dot = (P, x, y, r, c) => { for (let j = -r - 2; j <= r + 2; j++) for (let i = -r - 2; i <= r + 2; i++) { const d = Math.hypot(i, j); if (d <= r + 1.6) put(P, x + i, y + j, d > r ? [8, 8, 14] : c); } };
const frame = (P, x, y, w, h, c, t) => { for (let q = 0; q < t; q++) { for (let i = -q; i < w + q; i++) { put(P, x + i, y - q, c); put(P, x + i, y + h - 1 + q, c); } for (let j = -q; j < h + q; j++) { put(P, x - q, y + j, c); put(P, x + w - 1 + q, y + j, c); } } };
['street', 'station', 'tower'].forEach((id, f) => {
  const F = K.floors[f], P = A.paint(m, f);
  if (f === 2) { const C = A.city(F.w, F.h); for (let i = 0; i < P.d.length; i += 4) if (!P.d[i + 3]) { P.d[i] = C.d[i]; P.d[i + 1] = C.d[i + 1]; P.d[i + 2] = C.d[i + 2]; P.d[i + 3] = 255; } }
  P.screens.forEach((s) => { const Q = A.screen(s[2], s[3], s[4], 9); for (let y = 0; y < Q.h; y++) for (let x = 0; x < Q.w; x++) { const i = (y * Q.w + x) * 4; put(P, s[0] + x, s[1] + y, [Q.d[i], Q.d[i + 1], Q.d[i + 2]]); } });
  const at = (q) => K.floorAt(q.x, q.y) === f, rich = (s) => K.floorAt(s.x, s.y) === 2;
  m.supplies.filter(at).forEach((s) => dot(P, s.x - F.x, s.y - F.y, 4, rich(s) ? [255, 214, 90] : [90, 170, 255]));
  fs.writeFileSync(path.join(out, id + '.png'), png(scale(P, k)));
  for (let y = F.y0; y <= F.y1; y++) for (let x = F.x0; x <= F.x1; x++) {
    const c = m.tiles[y][x], X = x * T - F.x, Y = y * T - F.y;
    if (c === 'r') for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) if ((X + i + Y + j) % 8 < 3) put(P, X + i, Y + j, [255, 140, 40], 0.75);
    if (c !== 'V' && c !== 'X') [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([a, b]) => { if (m.tiles[y + b][x + a] === 'V') for (let i = 0; i < T; i++) for (let q = 0; q < 3; q++) put(P, a ? X + (a > 0 ? 15 - q : q) : X + i, a ? Y + i : Y + (b > 0 ? 15 - q : q), [255, 40, 60]); });
  }
  if (f === 1) K.train.cars.forEach((c) => c.door.forEach((d) => { for (const yy of [K.train.y0 * T - 4, (K.train.y1 + 1) * T]) for (let i = 0; i < 32; i++) for (let q = 0; q < 4; q++) put(P, d * T + i, yy - F.y + q, [255, 230, 70]); }));
  K.links.filter((l) => l.f === f).forEach((l) => frame(P, l.x - F.x, l.y - F.y, l.w, l.h, [70, 240, 255], 3)); m.spawns.filter(at).forEach((s) => dot(P, s.x - F.x, s.y - F.y, 5, [80, 235, 120])); m.supplies.filter(at).forEach((s) => dot(P, s.x - F.x, s.y - F.y, 6, rich(s) ? [255, 214, 90] : [90, 170, 255]));
  fs.writeFileSync(path.join(out, id + '-plan.png'), png(scale(P, k))); console.log(id, P.w + '×' + P.h);
});
