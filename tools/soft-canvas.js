'use strict';
/*
 * PIXEL ARENA - 在 Node 裡用的小畫布（V0.55）：只做角色圖用得到的那幾個指令，最近點取樣、不做反鋸齒，不用裝任何套件。
 * 用到沒有做的指令會直接丟錯，不會悄悄少畫東西。
 *   new Canvas(w, h)      和瀏覽器的 <canvas> 一樣有 width / height / getContext('2d')；像素在 .d（RGBA）
 *   png(w, h, rgba)       編成 PNG（zlib 最高壓縮，每一列挑最小的濾波）
 */
const zlib = require('zlib');

function color(s) {
  let m = /^#([0-9a-f]{6})$/i.exec(s); if (m) { const v = parseInt(m[1], 16); return [v >> 16, v >> 8 & 255, v & 255, 1]; }
  m = /^#([0-9a-f]{3})$/i.exec(s); if (m) return m[1].split('').map((c) => parseInt(c + c, 16)).concat(1);
  m = /^rgba?\(([^)]+)\)$/i.exec(s); if (m) { const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
  throw new Error('不認得的顏色：' + s);
}
class Ctx {
  constructor(c) { this.canvas = c; this.fillStyle = '#000000'; this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.imageSmoothingEnabled = false; this.imageSmoothingQuality = 'low'; this.m = [1, 0, 0, 1, 0, 0]; this.st = []; }
  save() { this.st.push([this.m.slice(), this.fillStyle, this.globalAlpha, this.globalCompositeOperation]); }
  restore() { const s = this.st.pop(); if (s) [this.m, this.fillStyle, this.globalAlpha, this.globalCompositeOperation] = s; }
  setTransform(a, b, c, d, e, f) { this.m = [a, b, c, d, e, f]; }
  transform(a, b, c, d, e, f) { const m = this.m; this.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; }
  translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
  scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0); }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(x, y, w, h) { const o = this.createImageData(w, h), c = this.canvas; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= c.width || Y >= c.height) continue; const p = (Y * c.width + X) * 4, q = (j * w + i) * 4; for (let k = 0; k < 4; k++) o.data[q + k] = c.d[p + k]; } return o; }
  putImageData(im, x, y) { const c = this.canvas; for (let j = 0; j < im.height; j++) for (let i = 0; i < im.width; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= c.width || Y >= c.height) continue; const p = (Y * c.width + X) * 4, q = (j * im.width + i) * 4; for (let k = 0; k < 4; k++) c.d[p + k] = im.data[q + k]; } }
  // 把 (x, y, w, h) 這塊照現在的變形鋪到畫布上：f(u, v) 回傳這一點的顏色 [r, g, b, 0～1]，u、v 是 0～1
  area(x, y, w, h, f) {
    if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } if (!w || !h) return;
    const m = this.m, det = m[0] * m[3] - m[1] * m[2], c = this.canvas, op = this.globalCompositeOperation; if (!det) return;
    const P = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map((p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]);
    const all = op === 'source-in', X0 = all ? 0 : Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])))), X1 = all ? c.width : Math.min(c.width, Math.ceil(Math.max(...P.map((p) => p[0])))), Y0 = all ? 0 : Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])))), Y1 = all ? c.height : Math.min(c.height, Math.ceil(Math.max(...P.map((p) => p[1]))));
    if (op !== 'source-over' && op !== 'source-in') throw new Error('沒有做的混合方式：' + op);
    for (let Y = Y0; Y < Y1; Y++) for (let X = X0; X < X1; X++) {
      const a = X + 0.5 - m[4], b = Y + 0.5 - m[5], u = ((m[3] * a - m[2] * b) / det - x) / w, v = ((m[0] * b - m[1] * a) / det - y) / h, q = (Y * c.width + X) * 4, d = c.d;
      const s = u >= 0 && u < 1 && v >= 0 && v < 1 ? f(u, v) : null, sa = s ? s[3] * this.globalAlpha : 0;
      if (all) { const o = sa * d[q + 3] / 255; if (s) { d[q] = s[0]; d[q + 1] = s[1]; d[q + 2] = s[2]; } d[q + 3] = Math.round(o * 255); continue; }
      if (sa <= 0) continue;
      const da = d[q + 3] / 255, oa = sa + da * (1 - sa); for (let k = 0; k < 3; k++) d[q + k] = Math.round((s[k] * sa + d[q + k] * da * (1 - sa)) / oa); d[q + 3] = Math.round(oa * 255);
    }
  }
  fillRect(x, y, w, h) { const c = color(this.fillStyle); this.area(x, y, w, h, () => c); }
  clearRect(x, y, w, h) { const c = this.canvas; for (let Y = Math.max(0, Math.round(y)); Y < Math.min(c.height, y + h); Y++) c.d.fill(0, (Y * c.width + Math.max(0, Math.round(x))) * 4, (Y * c.width + Math.min(c.width, Math.round(x + w))) * 4); }
  drawImage(im, a, b, c, d, e, f, g, h) {
    if (!im || !im.d) throw new Error('drawImage 的來源不是畫布');
    let sx = 0, sy = 0, sw = im.width, sh = im.height, x = a, y = b, w = im.width, H = im.height;
    if (e !== undefined) { sx = a; sy = b; sw = c; sh = d; x = e; y = f; w = g; H = h; } else if (c !== undefined) { w = c; H = d; }
    const o = [0, 0, 0, 0]; this.area(x, y, w, H, (u, v) => { const X = Math.floor(sx + u * sw), Y = Math.floor(sy + v * sh); if (X < 0 || Y < 0 || X >= im.width || Y >= im.height) return null; const q = (Y * im.width + X) * 4; if (!im.d[q + 3]) return null; o[0] = im.d[q]; o[1] = im.d[q + 1]; o[2] = im.d[q + 2]; o[3] = im.d[q + 3] / 255; return o; });
  }
}
class Canvas {
  constructor(w, h) { this.tagName = 'CANVAS'; this.w = w || 300; this.h = h || 150; this.d = null; this.reset(); }
  reset() { this.d = new Uint8ClampedArray(this.w * this.h * 4); this.ctx = null; }
  get width() { return this.w; } set width(v) { this.w = Math.floor(v); this.reset(); }
  get height() { return this.h; } set height(v) { this.h = Math.floor(v); this.reset(); }
  getContext() { return this.ctx || (this.ctx = new Ctx(this)); }
}

// ------------------------------------------------------------------ PNG
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; }
function png(w, h, d) {
  const n = w * 4, raw = Buffer.alloc((n + 1) * h), tryB = [0, 1, 2, 3, 4].map(() => Buffer.alloc(n));
  for (let y = 0; y < h; y++) {
    let best = 0, sum = Infinity;
    for (let f = 0; f < 5; f++) {
      let s = 0; for (let i = 0; i < n; i++) {
        const x = d[y * n + i], a = i >= 4 ? d[y * n + i - 4] : 0, b = y ? d[(y - 1) * n + i] : 0, c = y && i >= 4 ? d[(y - 1) * n + i - 4] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const v = (x - (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; tryB[f][i] = v; s += v < 128 ? v : 256 - v;
      }
      if (s < sum) { sum = s; best = f; }
    }
    raw[y * (n + 1)] = best; tryB[best].copy(raw, y * (n + 1) + 1);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
module.exports = { Canvas, png };
