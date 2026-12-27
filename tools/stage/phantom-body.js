'use strict';
/*
 * 魅影的立體身體（只在製作時用）。照對戰中的樣子：往後梳的黑髮、黑色晚禮服、V 領裡的白襯衫、白手套、立領長披風（緞面的內襯從裡面翻出來）、遮住他自己右半邊臉的素白面具、銀頭短杖。
 * 單位：公尺，面向 +z，他的右手在 -x（畫面左邊）。面具（A = MARK）和皮膚（A = FLESH）的料子帶一個很小的記號，phantom.js 再照打光的結果換算：面具變成代表色，皮膚和手套（A = WHITE）把陰影提亮一點，還是一般的灰階。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, knee, n3, fbm, tex, smooth, clamp, mix, norm3 } = E, TAU = Math.PI * 2, MARK = 0.04, FLESH = 0.004, WHITE = 0.0004;
const hyp = (a, b) => Math.sqrt(a * a + b * b), hy3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);      // Math.hypot 很慢
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, a, b, c) => { const k0 = hy3(x / a, y / b, z / c), k1 = hy3(x / a / a, y / b / b, z / c / c); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const seg = (x, y, z, A, B, ra, rb) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], h = clamp(((x - A[0]) * ux + (y - A[1]) * uy + (z - A[2]) * uz) / (ux * ux + uy * uy + uz * uz)); return hy3(x - A[0] - ux * h, y - A[1] - uy * h, z - A[2] - uz * h) - mix(ra, rb, h); };
// 臉：額頭、眉骨、顴骨、鼻梁、抿著的嘴、下巴
function face(x, y, z) {
  { const q = hy3(x, y, z) - 0.155; if (q > 0.05) return q; } const ax = Math.abs(x); let d = smin(ell(x, y - 0.045, z + 0.014, 0.075, 0.094, 0.096), ell(x, y + 0.046, z - 0.02, 0.051, 0.07, 0.06), 0.045); d = smin(d, ell(ax - 0.045, y + 0.007, z - 0.055, 0.02, 0.012, 0.021), 0.026); d = smin(d, ell(ax - 0.027, y - 0.037, z - 0.079, 0.029, 0.007, 0.011), 0.014);
  d = smax(d, -ell(ax - 0.031, y - 0.014, z - 0.108, 0.02, 0.0125, 0.02), 0.012); d = smin(d, ell(ax - 0.031, y - 0.012, z - 0.0735, 0.0135, 0.011, 0.0125), 0.004);
  d = smin(d, seg(x, y, z, [0, 0.03, 0.084], [0, -0.02, 0.104], 0.006, 0.0092), 0.012); d = smin(d, ell(ax - 0.008, y + 0.022, z - 0.093, 0.0082, 0.0062, 0.0105), 0.008);
  d = smin(d, ell(x, y + 0.054, z - 0.077, 0.02, 0.009, 0.01), 0.012); d = smin(d, ell(x, y + 0.098, z - 0.062, 0.021, 0.017, 0.019), 0.02); return d;
}
// 眼睛（張開、平靜看著前面）、眉毛、抿著的嘴：畫在皮膚上的深淺
function features(x, y, z) {
  if (z < 0.03) return 1; const ax = Math.abs(x), ex = (ax - 0.031) / 0.0138, ey = y - 0.0115; let t = 1;
  const top = 0.0056 * (1 - ex * ex), bot = -0.0036 * (1 - ex * ex); if (Math.abs(ex) < 1 && ey < top && ey > bot) t = Math.hypot(ax - 0.031, ey - 0.0005) < 0.0046 ? 0.1 : 1.1; if (Math.abs(ex) < 1.08 && Math.abs(ey - top - 0.0012) < 0.0019) t = 0.16;
  const bw = y - 0.0355 - (ax - 0.03) * 0.1; if (ax > 0.013 && ax < 0.05 && Math.abs(bw) < 0.0028 * (1.1 - 0.5 * smooth(0.03, 0.05, ax))) t = 0.2; if (ax < 0.0185 - 0.0 && Math.abs(y + 0.0545 + ax * 0.06) < 0.0021) t = 0.24; return t;
}
/*
 * P = { root, lean, yaw, twist, breath, w 風的相位, sway 披風擺多大, head { yaw, pitch, roll }, mask { on: 戴著 } 或 { p, ax, ay, az }（世界座標）,
 *       R / L = { p 手腕（世界座標）, ax, ay, az, curl 手指彎多少 0～1, thumb, spread 手指張多開, sep 指縫多黑 }, cane { b 杖底, d 往哪裡指 }, open 披風前面多開, eye 0～1 }
 */
module.exports = function body(P) {
  const S = new Scene(), w = (P.w || 0) * TAU, sw = P.sway === undefined ? 1 : P.sway;
  const SKIN = S.mat({ a: 0.6, s: 0.04, p: 8, tex: (x, y, z) => tex(0, features(x, y, z), FLESH) }), NECK = S.mat({ a: 0.5, tex: () => tex(0, 1, FLESH) });
  const HAIR = S.mat({ a: 0.12, s: 0.75, p: 9, b: 0.01, tex: (x, y, z) => { const g = n3(x * 170, y * 14, z * 16), k = n3(x * 60, 2, z * 6); tex(g * 0.7 + k * 0.5, 0.6 + g * 0.8); } });
  const PORC = S.mat({ prop: 1, a: 0.86, s: 0.22, p: 12, tex: (x, y, z) => { const ex = (x + 0.031) / 0.0165, ey = (y - 0.011 - ex * ex * 0.002) / (0.0072 * Math.sqrt(Math.max(0.01, 1 - ex * ex * 0.75))), hole = Math.abs(ex) < 1 && Math.abs(ey) < 1; tex(0, hole ? 0.02 : 1, hole ? 0 : MARK); } }), GLOVE = S.mat({ a: 0.4, s: 0.06, p: 8, tex: (x, y, z, q) => {
    // 手指兩側壓暗，一根一根才分得開（q.side = 手掌左右的方向）
    let k = 1; if (q.side) { const l = hyp(x, z) || 1, c = Math.abs((x * q.r0 + z * q.r6) * q.side[0] + (x * q.r1 + z * q.r7) * q.side[1] + (x * q.r2 + z * q.r8) * q.side[2]) / l; k = 1 - 0.86 * q.sep * smooth(0.6, 0.95, c); } tex(0, k, WHITE); } }), SEAM = S.mat({ a: 0.16, tex: () => tex(0, 1, WHITE) });
  const COAT = S.mat({ a: 0.12, s: 0.12, p: 8, b: 0.008, tex: (x, y, z) => { const g = n3(x * 80, y * 80, z * 80); tex(g * 0.05, 0.97 + g * 0.05); } }), SILVER = S.mat({ a: 0.42, s: 1.1, p: 14 }), CANE = S.mat({ prop: 1, a: 0.12, s: 0.7, p: 12 }), LINEN = S.mat({ a: 0.42, s: 0.05 }), SATIN = S.mat({ a: 0.16, s: 0.6, p: 7 });
  const root = new T(null, P.root || [0, 0, 0]).at([0, 0, 0], 0, P.yaw || 0, 0), br = P.breath || 0, pelvis = root.at([0, 1.0, 0], (P.lean || 0) * 0.3, 0, 0), chest = pelvis.at([0, 0.38, 0], (P.lean || 0) * 0.7 - br * 0.9, P.twist || 0, P.tiltz || 0);

  // ---- 腿（只看得到一點）
  for (const s of [1, -1]) { S.group(0.03); S.cone(pelvis.p([s * 0.08, -0.08, -0.012]), root.p([s * 0.095, 0.52, 0.0]), 0.078, 0.064, COAT); S.cone(root.p([s * 0.095, 0.52, 0.0]), root.p([s * 0.1, 0.08, 0]), 0.062, 0.05, COAT); S.ell(root.at([s * 0.105, 0.045, 0.07], 0, s * 10, 0), [0.045, 0.045, 0.13], SATIN); }
  // ---- 晚禮服：V 領裡的白襯衫、緞面的翻領、收腰
  const JACKET = S.mat({ a: 0.13, s: 0.14, p: 8, b: 0.012, tex: (x, y, z) => {
    const g = n3(x * 80, y * 80, z * 80), ax = Math.abs(x); let a = 0.97 + g * 0.05, h = g * 0.04; if (z > 0) { const v = 0.006 + 0.05 * clamp((y + 0.17) / 0.29), lp = v + 0.034 * smooth(-0.17, 0.02, y) * (1 - 0.5 * smooth(0.06, 0.12, y)); if (y > -0.17 && ax < v) { a = 3.3 - 0.8 * smooth(0.6, 1, ax / v); h = 0; if (Math.abs(x) < 0.004 && y < 0.05 && ((y + 1) % 0.06) < 0.008) a = 1.1; if (y > 0.085 && Math.abs(ax - (0.034 - (y - 0.085) * 0.75)) < 0.0035) a = 1.6; if (ax > v - 0.012 && y < 0.04) a = 2.5; } else if (y > -0.19 && ax < lp + 0.004) { a = ax > lp - 0.004 ? 0.5 : 2.0; h = 1.1; } else if (ax < 0.004 && y <= -0.17) a = 0.4; else if (ax < 0.022 && ax > 0.012 && (Math.abs(y + 0.225) < 0.007)) a = 3; } tex(h, a); } });
  S.group(0.04); S.turn(chest, -0.42, 0.15, 1.08, 0.72, (y, a) => (0.128 + 0.046 * smooth(-0.24, 0.0, y) + 0.02 * smooth(-0.27, -0.42, y)) * (1 - 0.45 * smooth(0.06, 0.15, y)) + br * 0.0025 * smooth(-0.2, 0, y), JACKET, 0.52); S.cone(chest.p([-0.13, 0.07, 0]), chest.p([0.13, 0.07, 0]), 0.082, 0.082, COAT);

  // ---- 頭
  const hd = P.head || {}, neck = chest.at([0, 0.15, 0.0], (hd.pitch || 0) * 0.3, (hd.yaw || 0) * 0.4, 0), H = neck.at([0, 0.165, 0.014], (hd.pitch || 0) * 0.7, (hd.yaw || 0) * 0.6, hd.roll || 0);
  S.group(0); S.cone(neck.p([0, -0.03, -0.004]), H.p([0, -0.05, -0.015]), 0.052, 0.046, NECK); S.turn(neck, -0.045, 0.03, 1, 1, (y) => 0.063, LINEN, 0.12);
  S.sdf(H, face, 0.18, SKIN, 0.8); for (const s of [1, -1]) { S.group(0.006); S.ell(H.at([s * 0.075, -0.002, -0.006], 0, s * -18, s * 6), [0.009, 0.028, 0.017], NECK); }
  S.group(0); S.sdf(H, (x, y, z) => { const d = ell(x, y - 0.052, z + 0.021, 0.083, 0.101, 0.106) + 0.0022 * Math.sin(x * 300), line = (0.104 + (z - 0.07) * 1.55 - 0.014 * Math.exp(-x * x * 2600) - y) / 1.85 - 0.0; return smax(d, line, 0.006); }, 0.2, HAIR, 0.8);
  // ---- 面具：貼著他自己的右半邊臉（-x），過鼻梁一點，下緣到嘴角上面。沒戴的時候是一片單獨的殼
  const mk = P.mask || { on: 1 }, MF = mk.on ? H : new T(null, mk.p).at([0, 0, 0], mk.ax || 0, mk.ay || 0, mk.az || 0);
  if (!mk.none) S.sdf(MF, (x, y, z) => {
    { const q = hy3(x, y, z) - 0.16; if (q > 0.05) return q; } let d = smin(ell(x, y - 0.045, z + 0.014, 0.082, 0.101, 0.103), ell(x, y + 0.046, z - 0.02, 0.059, 0.078, 0.067), 0.05); d = smin(d, ell(x + 0.045, y + 0.007, z - 0.058, 0.022, 0.014, 0.024), 0.026); d = smin(d, ell(x + 0.028, y - 0.0385, z - 0.083, 0.034, 0.009, 0.015), 0.012); d = smin(d, seg(x, y, z, [0, 0.034, 0.088], [0, -0.016, 0.109], 0.0075, 0.0105), 0.013);
    d = smax(d, -ell(x + 0.031, y - 0.011, z - 0.112, 0.021, 0.0135, 0.026), 0.009); d = Math.abs(d) - 0.0034;
    // 邊緣是一條利落的弧線：額頭中間 → 鼻梁 → 鼻尖 → 往外繞過顴骨下面
    const right = x - 0.0035 - 0.0075 * smooth(0.02, -0.012, y) - 0.016 * smooth(0.045, 0.1, y), lw = (x + 0.037) / 0.037, low = (-0.025 - 0.021 * (1 - lw * lw) - y) * 0.85, topc = y - 0.102 + 0.24 * Math.max(0, -x - 0.034), back = 0.014 - z; return smax(smax(smax(d, right, 0.003), low, 0.003), smax(topc * 0.95, back, 0.01), 0.003); }, 0.17, PORC, 0.72);

  // ---- 披風：立領；從肩膀垂到腳踝，前面打開，看得到緞面的內襯
  const CL = 1.42, opn = P.open === undefined ? 1 : P.open, capeR = (y, a) => { const t = clamp(-y / CL), s = smooth(-0.02, 0.13, t), sha = Math.abs(Math.sin(a)); const fold = Math.sin(a * 9 + 0.7 + Math.sin(w - t * 3) * 0.55 * sw) * 0.55 + Math.sin(a * 15 + 2 + Math.sin(w * 2 - t * 5) * 0.4 * sw) * 0.45; return mix(0.088, 0.176 + 0.034 * sha, s) + 0.2 * t + 0.05 * t * t + fold * (0.003 + 0.036 * smooth(0.08, 0.7, t)) + (a > 0 ? 1 : -1) * Math.sin(w - t * 2.4) * 0.014 * t * sw; };
  const half = (t, s) => (0.62 + 0.34 * smooth(0.02, 0.2, t) - 0.12 * smooth(0.3, 0.9, t) + (s > 0 ? 0.06 : 0) + Math.sin(w - t * 3 + s) * 0.05 * t * sw) * opn;
  const CAPE = S.mat({ a: 0.15, s: 0.22, p: 6, b: 0.016, tex: (x, y, z) => { const a = Math.atan2(x / 1.08, z / 0.8), r = hyp(x / 1.08, z / 0.8), inn = r < capeR(y, a) ? 1 : 0, t = clamp(-y / CL), f = Math.sin(a * 9 + 0.7 + Math.sin(w - t * 3) * 0.55 * sw) * 0.55 + Math.sin(a * 15 + 2) * 0.45, g = n3(x * 70, y * 70, z * 70), e = Math.abs(a) - half(t, a), ed = smooth(0.07, 0.03, e) * smooth(0.02, 0.06, t); tex(g * 0.03 + f * t * (inn ? 1.4 : 0.8), inn ? (2.1 + f * 0.9) * (1 - 0.35 * t) : (0.88 + g * 0.03) * (1 + f * 0.45 * smooth(0.05, 0.4, t)) + ed * 1.5); } });
  const cloak = (x, y, z) => { const ex = hyp(x, z) - 0.5; if (ex > 0.12) return ex; if (y > 0.12) return y - 0.02; const X = x / 1.08, Q = z / 0.8, r = hyp(X, Q); if (r < 0.1 && y < -0.2 && y > -CL) return (0.145 - r) * 0.6; const a = Math.atan2(X, Q), t = clamp(-y / CL), RR = capeR(y, a); let d = Math.abs(r - RR) * 0.62 - 0.0065; const lo = -CL + Math.sin(a * 9 + 1) * 0.012; d = Math.max(d, lo - y, y - 0.015); return Math.max(d, (half(t, a) - Math.abs(a)) * RR * 0.75); };
  S.group(0); S.sdf(chest.at([0, 0.155, -0.012]), cloak, 1.55, CAPE, 0.72);
  const COLLAR = S.mat({ a: 0.15, s: 0.2, p: 7, tex: (x, y, z) => { const inn = hyp(x, z) < 0.093 + 0.045 * smooth(-0.02, 0.16, y) ? 1 : 0; tex(0, inn ? 2.4 : 1); } });
  S.sdf(chest.at([0, 0.14, -0.018], -4, 0, 0), (x, y, z) => { if (y > 0.34 || y < -0.12) return Math.max(y - 0.24, -0.02 - y); const r = hyp(x, z), a = Math.atan2(x, z), RR = 0.093 + 0.045 * smooth(-0.02, 0.16, y); const top = 0.125 + 0.03 * smooth(0.8, 1.6, Math.abs(a)) - 0.01 * smooth(2.2, 3.1, Math.abs(a)); let d = Math.abs(r - RR) * 0.8 - 0.0055; d = Math.max(d, y - top, -0.02 - y); return Math.max(d, (0.82 + 0.35 * smooth(0, 0.18, y) - Math.abs(a)) * r * 0.8); }, 0.32, COLLAR, 0.75);

  // ---- 手臂和白手套
  const limb = (s, h) => {
    if (!h) return; const sh = chest.p([s * 0.175, 0.07, 0.0]), F = new T(null, h.p).at([0, 0, 0], h.ax || 0, h.ay || 0, h.az || 0), el = knee(sh, h.p, 0.31, 0.275, h.pole || [s * 0.9, -0.7, -0.25]), wr = lerp3(el, h.p, 0.9), c = h.curl === undefined ? 0.4 : h.curl;
    S.group(0.03); S.cone(sh, el, 0.066, 0.05, COAT); S.cone(el, wr, 0.05, 0.039, COAT); S.group(0); S.cone(lerp3(el, h.p, 0.86), lerp3(el, h.p, 0.97), 0.034, 0.034, LINEN); S.group(0.008);
    // 手的座標：y 往指尖、z 是手背那一面、大拇指在 x × s 那邊。手指一根一根分開，手背三道縫線
    const side = [F.R[0], F.R[3], F.R[6]], fin = (q) => { q.side = side; q.sep = h.sep === undefined ? 1 : h.sep; return q; }, K = 1.08; S.cone(F.p([0, -0.01, 0]), F.p([0, 0.012, 0]), 0.026, 0.029, GLOVE); S.box(F.at([0, 0.046, 0]), [0.041 * K, 0.044, 0.016], 0.014, GLOVE); S.group(0);
    [[-0.0315, 0.081, 0.036, 0.0092], [-0.0106, 0.089, 0.042, 0.0098], [0.0106, 0.087, 0.04, 0.0096], [0.0305, 0.078, 0.033, 0.0086]].forEach(([x, y, l, r], i) => { const cc = Array.isArray(c) ? c[i] : c, sp = Math.sign(x) * (h.spread || 0.05) * (Math.abs(x) > 0.02 ? 1.5 : 0.5), a1 = cc * 1.25, a2 = a1 + cc * 1.35, a3 = a2 + cc * 0.7, X = x * K, b = F.p([X, y, 0]), m = F.p([X + Math.sin(sp) * l, y + Math.cos(a1) * l, -Math.sin(a1) * l]), n = F.p([X + Math.sin(sp) * l * 1.6, y + Math.cos(a1) * l + Math.cos(a2) * l * 0.66, -Math.sin(a1) * l - Math.sin(a2) * l * 0.66]), t = F.p([X + Math.sin(sp) * l * 2.0, y + Math.cos(a1) * l + Math.cos(a2) * l * 0.66 + Math.cos(a3) * l * 0.44, -Math.sin(a1) * l - Math.sin(a2) * l * 0.66 - Math.sin(a3) * l * 0.44]); fin(S.cone(b, m, r * 1.04, r, GLOVE)); fin(S.cone(m, n, r, r * 0.94, GLOVE)); fin(S.cone(n, t, r * 0.94, r * 0.8, GLOVE)); });
    const th = h.thumb === undefined ? 0.5 : h.thumb, q = s, tb = F.p([q * 0.032, 0.012, -0.004]), tm = F.p([q * (0.062 - th * 0.016), 0.04, -0.01 - th * 0.02]), tt = F.p([q * (0.074 - th * 0.044), 0.073, -0.014 - th * 0.036]); S.group(0.006); S.cone(tb, tm, 0.0135, 0.0115, GLOVE); S.cone(tm, tt, 0.0112, 0.0088, GLOVE);
    S.group(0); for (let j = 0; j < 3; j++) S.cone(F.p([(j - 1) * 0.0165, 0.018, 0.0148]), F.p([(j - 1) * 0.0205, 0.066, 0.0152]), 0.0021, 0.0021, SEAM);
  };
  limb(-1, P.R); limb(1, P.L);
  // ---- 銀頭短杖
  if (P.cane) { const TIPM = S.mat({ prop: 1, a: 0.42, s: 1.1, p: 14 }), D = norm3(P.cane.d), b = P.cane.b, at = (k) => add3(b, D, k), CN = 0.96; S.group(0); S.cone(at(0.02), at(CN - 0.06), 0.0085, 0.0115, CANE); S.cone(at(0), at(0.045), 0.0095, 0.0105, TIPM); S.group(0.005); S.cone(at(CN - 0.075), at(CN - 0.035), 0.0135, 0.0125, TIPM); S.ell(new T(null, at(CN)), [0.025, 0.03, 0.025], TIPM); S.top = at(CN); }
  S.head = H; S.maskF = MF; S.chest = chest; return S;
};
module.exports.MARK = MARK; module.exports.FLESH = FLESH; module.exports.WHITE = WHITE;
