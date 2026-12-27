'use strict';
/*
 * PIXEL ARENA - 把選角動畫錄成 GIF 給人看（V0.55 第二批）
 *   node tools/stage-gif.js wendigo out.gif          登場 → 停留兩輪 → 出戰，每秒 8 格
 * 顏色就是遊戲裡那 17 種（12 階＋代表色 5 階），所以跟遊戲裡一個像素都不差。
 */
const fs = require('fs'), W = 640, H = 360, N = W * H;
const { index, FX, snowAt } = require('../public/js/pickanim.js');      // 變成像素、飄雪：跟遊戲裡同一份
class Bits { constructor() { this.b = []; this.v = 0; this.n = 0; } put(c, k) { this.v |= c << this.n; this.n += k; while (this.n >= 8) { this.b.push(this.v & 255); this.v >>>= 8; this.n -= 8; } } end() { if (this.n) this.b.push(this.v & 255); return this.b; } }
function lzw(px, min) {
  const out = new Bits(), CLR = 1 << min, EOI = CLR + 1; let size = min + 1, next = EOI + 1, dict = new Map(); out.put(CLR, size); let cur = px[0];
  for (let i = 1; i < px.length; i++) { const k = cur * 64 + px[i], hit = dict.get(k); if (hit !== undefined) { cur = hit; continue; } out.put(cur, size); if (next < 4096) { dict.set(k, next); if (next === 1 << size && size < 12) size++; next++; } else { out.put(CLR, size); dict = new Map(); size = min + 1; next = EOI + 1; } cur = px[i]; }
  out.put(cur, size); out.put(EOI, size); return out.end();
}
// frames = [每一點第幾個顏色, …]、pal = ['#rrggbb', …]（最多 31 個，最後留一個當透明）、cs = 一格幾個百分之一秒
function gif(frames, pal, cs, w, h) {
  w = w || W; h = h || H; const o = [Buffer.from('GIF89a')], u16 = (v) => [v & 255, v >> 8], table = []; for (let i = 0; i < 32; i++) { const c = pal[i] || '#000000'; table.push(parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)); }
  o.push(Buffer.from([...u16(w), ...u16(h), 0xf4, 0, 0, ...table, 0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])); let prev = null;
  for (const f of frames) {
    let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1; if (prev) { x0 = w; y0 = h; x1 = -1; y1 = -1; for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) if (f[p] !== prev[p]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) { x0 = y0 = x1 = y1 = 0; } }
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, px = new Uint8Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const p = (y0 + y) * w + x0 + x; px[y * cw + x] = prev && f[p] === prev[p] ? 31 : f[p]; }
    const d = lzw(px, 5), bl = []; for (let i = 0; i < d.length; i += 255) { const s = d.slice(i, i + 255); bl.push(s.length, ...s); }
    o.push(Buffer.from([0x21, 0xf9, 4, 0x05, ...u16(cs), 31, 0, 0x2c, ...u16(x0), ...u16(y0), ...u16(cw), ...u16(ch), 0, 5]), Buffer.from(bl), Buffer.from([0])); prev = f;
  }
  o.push(Buffer.from([0x3b])); return Buffer.concat(o);
}
module.exports = { index, gif };
if (require.main === module) (async () => {
  const [, , id, out, loops] = process.argv, r = await require('./stage-render.js').all(id), q = r.frames, seq = [], add = (g) => q[g].forEach((s, i) => seq.push([s, snowAt(g, i, q[g].length)])); add('in'); for (let i = 0; i < (+loops || 2); i++) add('stay'); add('out');
  const f = seq.map(([s, k], n) => { const px = index(s.L, s.A, new Uint8Array(N)); if (FX[r.D.FX] && k > 0) FX[r.D.FX](px, n, k); return px; }); for (let i = 0; i < 4; i++) f.push(f[f.length - 1]); const b = gif(f, [...r.D.RAMP, ...r.D.KEY], 12); fs.writeFileSync(out, b); console.log(id + '：' + f.length + ' 格、' + (b.length / 1048576).toFixed(1) + ' MB');
})();
