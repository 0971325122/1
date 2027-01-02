'use strict';
/*
 * PIXEL ARENA - 戰壕（V0.73）的俯視圖。
 *   node tools/map-trench.js [輸出檔 dist/map-trench.png] [倍率 1]          遊戲裡的樣子（機槍、補給箱都畫上去）
 *   node tools/map-trench.js --plan [輸出檔] [倍率]                        另外標出重生點（綠）、補給（藍，中央那個金色）、機槍的射界（橘）、一次炮擊的落點（紅圈）
 * docs/map-trench.png 是用 --plan 產生的，再由 docs 的網頁疊上文字。
 */
const fs = require('fs'), path = require('path'), A = require('../public/js/trenchart.js'), MAPS = require('../shared/maps.js'), { png, scale, blit } = require('./map-image.js');

function render(plan) {
  const m = MAPS.byId.trench, K = m.trench, P = A.paint(m);
  const put = (x, y, c, a) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= P.w || y >= P.h) return; const i = (y * P.w + x) * 4; for (let q = 0; q < 3; q++) P.d[i + q] += (c[q] - P.d[i + q]) * a; };
  const dot = (x, y, r, c) => { for (let j = -r - 2; j <= r + 2; j++) for (let i = -r - 2; i <= r + 2; i++) { const d = Math.hypot(i, j); if (d <= r + 1.6) put(x + i, y + j, d > r ? [12, 12, 14] : c, 1); } };
  const ring = (x, y, r, c, w) => { for (let i = 0; i < r * 14; i++) for (let k = 0; k < w; k++) { const a = i / (r * 14) * Math.PI * 2; put(x + Math.cos(a) * (r - k), y + Math.sin(a) * (r - k), c, 0.9); } };
  K.guns.forEach((g) => {
    blit(P, A.tripod(g.face), g.x, g.y); blit(P, A.gun(g.face ? 36 : 0, 0, 0, false), g.x, g.y);
    if (plan) for (let a = -60; a <= 60; a += 0.12) for (let d = 30; d < K.gun.range; d += 1) { const t = g.face + a * Math.PI / 180, x = g.mx + Math.cos(t) * d, y = g.y + Math.sin(t) * d; if (d > K.gun.range - 3 || Math.abs(a) > 59.6) put(x, y, [255, 150, 60], 0.5); else if ((Math.round(x) + Math.round(y)) % 7 === 0) put(x, y, [255, 150, 60], 0.12); }
  });
  m.supplies.forEach((s, i) => dot(s.x, s.y, 5, i === K.rich.i ? [255, 214, 90] : [90, 170, 255]));
  if (plan) { m.spawns.forEach((s) => dot(s.x, s.y, 4, [90, 235, 130])); [[540, 130], [620, 250], [760, 180], [830, 300], [560, 480], [700, 560], [860, 620], [900, 110], [640, 660], [780, 440], [500, 300], [392, 200], [290, 560], [952, 520]].forEach(([x, y]) => blit(P, A.mark(8, K.mortar.r, false), x, y)); }
  return P;
}
module.exports = { render };
if (require.main === module) {
  const a = process.argv.slice(2), plan = a[0] === '--plan'; if (plan) a.shift();
  const out = path.resolve(a[0] || 'dist/map-trench.png'), k = +a[1] || 1, P = render(plan); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, png(scale(P, k))); console.log(out + '　' + P.w * k + '×' + P.h * k);
}
