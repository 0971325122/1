'use strict';
/*
 * PIXEL ARENA - 把賭場的地圖從正上方畫成 PNG（V0.56）
 *   node tools/casino-image.js <輸出檔> [樓層 G] [x0 y0 x1 y1（格，那一層的座標）] [倍率 1]
 */
const fs = require('fs'), path = require('path'), { png, scale } = require('./map-image.js'), A = require('../public/js/casinoart.js'), C = require('../shared/casino.js');
const a = process.argv.slice(2), F = C.floors.find((f) => f.id === (a[1] || 'G')), r = a.length >= 6 ? a.slice(2, 6).map(Number) : [0, F.y0, F.w, F.h], k = +(a[6] || 1), S = A.CH;
const x0 = (F.at[0] + r[0]) * 16, y0 = (F.at[1] + r[1]) * 16, w = (r[2] - r[0]) * 16, h = (r[3] - r[1]) * 16, P = { w, h, d: new Uint8ClampedArray(w * h * 4) }; let n = 0, ms = 0, worst = 0;
for (let cy = Math.floor(y0 / S); cy * S < y0 + h; cy++) for (let cx = Math.floor(x0 / S); cx * S < x0 + w; cx++) {
  const t = process.hrtime.bigint(), Q = A.chunk(cx, cy), d = Number(process.hrtime.bigint() - t) / 1e6; n++; ms += d; worst = Math.max(worst, d);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const X = cx * S + i - x0, Y = cy * S + j - y0; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const s = (j * S + i) * 4, t2 = (Y * w + X) * 4; for (let q = 0; q < 4; q++) P.d[t2 + q] = Q.d[s + q]; }
}
fs.mkdirSync(path.dirname(path.resolve(a[0])), { recursive: true }); fs.writeFileSync(a[0], png(k === 1 ? P : scale(P, k))); console.log(a[0] + '　' + w * k + '×' + h * k + '　' + n + ' 塊，平均 ' + (ms / n).toFixed(1) + ' ms、最慢 ' + worst.toFixed(1) + ' ms');
