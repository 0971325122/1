'use strict';
/*
 * PIXEL ARENA - 把一張地圖從正上方整張畫成 PNG（V0.54）。目前只有自己畫像素的地圖畫得出來（歌劇院）。
 *
 *   node tools/map-image.js [輸出檔 dist/map-opera.png（docs/map-opera.png 是另外疊過文字的，不要蓋掉）] [倍率 2]
 *       標出各區域的名字、重生點（綠色）、補給箱（藍色）、半邊面具可能出現的位置（白色面具）、水晶燈砸中（紅圈）和濺射（黃圈）的範圍。
 *   node tools/map-image.js --plain [輸出檔] [倍率]     只有地圖本身
 * 區域的名字是文字，像素圖裡沒有字型，所以另外輸出一個同名的 .json（名字和位置），由 docs 的網頁或別的工具疊上去。
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const A = require('../public/js/operaart.js'), MAPS = require('../shared/maps.js');

function png(P) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), b = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
  const raw = Buffer.alloc((P.w * 4 + 1) * P.h); for (let y = 0; y < P.h; y++) Buffer.from(P.d.buffer, P.d.byteOffset + y * P.w * 4, P.w * 4).copy(raw, y * (P.w * 4 + 1) + 1);
  const h = Buffer.alloc(13); h.writeUInt32BE(P.w, 0); h.writeUInt32BE(P.h, 4); h[8] = 8; h[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function scale(P, k) { const o = { w: P.w * k, h: P.h * k, d: new Uint8ClampedArray(P.w * P.h * k * k * 4) }; for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const i = ((y / k | 0) * P.w + (x / k | 0)) * 4, j = (y * o.w + x) * 4; for (let q = 0; q < 4; q++) o.d[j + q] = P.d[i + q]; } return o; }
function blit(P, Q, x, y) { x = Math.round(x) - (Q.ax || 0); y = Math.round(y) - (Q.ay || 0); for (let j = 0; j < Q.h; j++) for (let i = 0; i < Q.w; i++) { const s = (j * Q.w + i) * 4, a = Q.d[s + 3] / 255, X = x + i, Y = y + j; if (!a || X < 0 || Y < 0 || X >= P.w || Y >= P.h) continue; const t = (Y * P.w + X) * 4; for (let q = 0; q < 3; q++) P.d[t + q] += (Q.d[s + q] - P.d[t + q]) * a; } }
function ring(P, cx, cy, r, c, w) { for (let i = 0; i < r * 12; i++) { const a = i / (r * 12) * Math.PI * 2; for (let k = 0; k < (w || 1); k++) { const x = Math.round(cx + Math.cos(a) * (r - k)), y = Math.round(cy + Math.sin(a) * (r - k)); if (x < 0 || y < 0 || x >= P.w || y >= P.h) continue; const t = (y * P.w + x) * 4; P.d[t] = c[0]; P.d[t + 1] = c[1]; P.d[t + 2] = c[2]; } } }
function dot(P, cx, cy, r, c) { for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const d = Math.hypot(x, y); if (d > r + 1) continue; const t = ((Math.round(cy) + y) * P.w + Math.round(cx) + x) * 4; const q = d > r ? [10, 8, 14] : c; P.d[t] = q[0]; P.d[t + 1] = q[1]; P.d[t + 2] = q[2]; } }

module.exports = { png, scale, blit };
if (require.main === module) {
  const a = process.argv.slice(2), plain = a[0] === '--plain'; if (plain) a.shift();
  const out = path.resolve(a[0] || 'dist/map-opera.png'), k = +a[1] || 2, m = MAPS.byId.opera, O = m.opera, P = A.paint(m);
  m.veils.forEach((v) => blit(P, A.curtain(v.w, v.h, 0), v.x, v.y));
  m.supplies.forEach((s) => { dot(P, s.x, s.y, 4, plain ? [214, 80, 70] : [90, 170, 255]); });
  if (!plain) {
    ring(P, O.lamp.x, O.lamp.y, O.lamp.splashR, [255, 214, 90], 2); ring(P, O.lamp.x, O.lamp.y, O.lamp.hitR, [255, 70, 60], 2);
    m.spawns.forEach((s) => dot(P, s.x, s.y, 4, [80, 230, 120])); O.mask.spots.forEach((s) => { dot(P, s.x, s.y, 7, [40, 26, 48]); blit(P, A.maskItem(0), s.x, s.y); });
  }
  const L = A.lamp(0); if (plain) blit(P, L, O.lamp.x, O.lamp.y);
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, png(scale(P, k)));
  console.log(out + '　' + P.w * k + '×' + P.h * k + '　重生點 ' + m.spawns.length + '、補給箱 ' + m.supplies.length + '、面具的位置 ' + O.mask.spots.length);
}
