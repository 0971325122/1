'use strict';
/*
 * 選角動畫共用的小東西（只在製作時用）：霧、光暈、燭火、刀光、收尾的壓暗。立體形狀和打光在 engine.js。
 * out = engine.js 的 frame()：L 多亮 0～1、A 代表色 0～1、Z 離鏡頭多遠、M 有沒有人物蓋住。
 */
const E = require('./engine.js'), { W, H, N, clamp, mix, smooth, fbm, n3 } = E;

// 一團往外散的霧、雪塵、煙。(x, y) 中心、rx ry 多大、k 多濃、seed 樣子（慢慢加就會翻滾）、lum 多亮、z 有給 = 比這個近的東西擋得住它
function puff(out, x, y, rx, ry, k, seed, lum, z) {
  for (let j = Math.max(0, Math.floor(y - ry)); j < Math.min(H, y + ry); j++) for (let i = Math.max(0, Math.floor(x - rx)); i < Math.min(W, x + rx); i++) { const a = (i - x) / rx, b = (j - y) / ry, q = 1 - a * a - b * b; if (q <= 0) continue; const p = j * W + i; if (z && out.Z[p] < z) continue; const n = fbm(i / 17 + seed, j / 13 - seed * 0.7, seed * 0.4), c = clamp(q * 1.6) * smooth(0.28, 0.72, n + q * 0.22) * k; out.L[p] = mix(out.L[p], lum + (n - 0.5) * 0.16, c); out.A[p] *= 1 - c * 0.8; }
}
// 圓的光暈：l 加到亮度、a 加到代表色（都是中心最強）
function glow(out, x, y, r, l, a, sy) { sy = sy || 1; for (let j = Math.max(0, Math.floor(y - r * sy)); j < Math.min(H, y + r * sy); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(W, x + r); i++) { const u = (i + 0.5 - x) / r, v = (j + 0.5 - y) / (r * sy), q = 1 - u * u - v * v; if (q <= 0) continue; const p = j * W + i, k = q * q; if (l) out.L[p] = clamp(out.L[p] + l * k); if (a) out.A[p] = Math.max(out.A[p], a * k); } }
// 燭火（根在 (x, y)、高 h）：t = 第幾格 ÷ 一輪幾格（整輪接得起來）、seed 每支不一樣。芯是亮的、外圈是代表色
function flame(out, x, y, h, t, seed) {
  const T = t * Math.PI * 2, sw = Math.sin(T * 2 + seed) * 0.1 + Math.sin(T * 5 + seed * 3) * 0.06, hh = h * (1 + Math.sin(T * 3 + seed * 2) * 0.1 + Math.sin(T * 7 + seed) * 0.05);
  for (let j = 0; j <= Math.ceil(hh); j++) { const v = j / hh, w = h * 0.24 * Math.pow(Math.sin(Math.pow(clamp(v), 0.62) * Math.PI), 0.8) + (j === 0 ? 0.6 : 0), cx = x + sw * h * v * v; for (let i = Math.floor(cx - w); i <= cx + w; i++) { const X = i, Y = Math.round(y - j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X, d = Math.abs(i + 0.5 - cx) / Math.max(0.6, w), c = v < 0.62 && d < 0.55; out.A[p] = c ? 1 : 0.62 - 0.3 * v; } }
}
// 刀光：沿著 A → B → C 的弧線，w0 → w1 越來越寬；from～to = 弧線的哪一段（0～1）、k 多強
function smear(out, A, B, C, from, to, k, w0, w1) {
  for (let i = 0; i <= 700; i++) { const u = mix(from, to, i / 700), v = 1 - u, x = v * v * A[0] + 2 * u * v * B[0] + u * u * C[0], y = v * v * A[1] + 2 * u * v * B[1] + u * u * C[1]; let tx = 2 * v * (B[0] - A[0]) + 2 * u * (C[0] - B[0]), ty = 2 * v * (B[1] - A[1]) + 2 * u * (C[1] - B[1]); const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const w = w0 + (w1 - w0) * u * u, q = (u - from) / (to - from); for (let d = -w; d <= w; d += 0.5) { const e = d / w; if (u > to - 0.11 * e * e) continue; const st = 0.55 + 0.45 * n3(e * 9 + 4, u * 1.3, 2), c = clamp(q * 1.5) * smooth(1, 0.55, Math.abs(e)) * st * k; if (c < 0.05) continue; const X = Math.round(x - ty * d), Y = Math.round(y + tx * d); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X, L = 0.3 + 0.62 * c * (0.6 + 0.4 * (1 - Math.abs(e))); if (L > out.L[p]) { out.L[p] = mix(out.L[p], L, clamp(c * 1.4)); out.A[p] *= 1 - c; } } }
}
// 收尾：四周壓暗（左右特別暗，介面要疊在上面）、淡入或收黑（fade 0～1，一階一階給）
function finish(out, fade, side) { side = side === undefined ? 0.72 : side; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, a = (x - 320) / 320, b = (y - 176) / 220, d = clamp(1.1 - Math.pow(Math.abs(a), 2.4) * side - b * b * 0.24); out.L[p] = clamp(out.L[p] * d * fade); out.A[p] = clamp(out.A[p] * fade); } return out; }
// 登場前 n 格一階一階變亮；出戰最後三格收黑
const fadeIn = (f, n) => Math.min(1, Math.ceil((f + 1) / (n || 8) * 6) / 6), fadeOut = (f, len) => (f >= len - 3 ? [0.62, 0.3, 0][f - len + 3] : 1);
// 推近：半秒（4 格）一步，k 0～1 前後慢中間快；last = 最後一步停在第幾格
const step = (f, last) => smooth(-6, last, Math.min(last, Math.floor(f / 4) * 4));
module.exports = { puff, glow, flame, smear, finish, fadeIn, fadeOut, step };
