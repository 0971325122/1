'use strict';
/*
 * 魅魔的半身（只在製作時用）：坐在圓桌後面，一手托著臉。照對戰中的樣子：往外捲的彎角、尖耳、深紫長髮、收在背後的蝙蝠翼、尾端一顆愛心的長尾、發光的粉紫色眼睛。
 * 穿著高領長袖的黑色禮服，外面一件鑲邊的短披肩，黑手套。單位公尺，桌面 y = 0.82，肩膀約 1.1，頭的中心約 1.3。臉朝 +z，她的左手是 +x（畫面右邊）。
 */
const E = require('./engine.js'), { Scene, T, lerp3, add3, norm3, mix, smooth, clamp, n3, fbm, tex } = E;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const el = (x, y, z, rx, ry, rz) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; };
const cap = (x, y, z, a, b, r0, r1) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * h, y - a[1] - dy * h, z - a[2] - dz * h) - mix(r0, r1, h); };
function along(p, d, hint) { const y = norm3(d), k = hint[0] * y[0] + hint[1] * y[1] + hint[2] * y[2], z = norm3([hint[0] - y[0] * k, hint[1] - y[1] * k, hint[2] - y[2] * k]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p); }
const spline = (P, t) => { const n = P.length - 1, u = clamp(t) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)]; return [0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f)); };

// 收起來的翼：從肩胛往上到翼腕（有一根爪），再往下散成三根指骨，指骨中間的膜往裡凹
const TIPS = [[0.365, 1.06], [0.335, 0.86], [0.2, 0.76]], WRIST = [0.262, 1.555], ROOT = [0.045, 1.08], EDGE = (() => { const p = [[0.045, 0.8], ROOT, [0.12, 1.33], WRIST, [0.318, 1.42], [0.352, 1.24], TIPS[0]]; for (let i = 0; i < 2; i++) { const a = TIPS[i], b = TIPS[i + 1]; for (let j = 1; j <= 3; j++) { const t = j / 4, k = Math.sin(t * Math.PI) * 0.05; p.push([mix(a[0], b[0], t) - k * 0.75, mix(a[1], b[1], t) + k * 0.6]); } p.push(b); } p.push([0.12, 0.8]); return p; })();
function poly(x, y) { let d = 1e9, s = 1; for (let i = 0, j = EDGE.length - 1; i < EDGE.length; j = i++) { const a = EDGE[i], b = EDGE[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by); const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * Math.sqrt(d); }

/*
 * P = { breath 0～1, head { yaw, pitch, roll }, open 眼睛張多開, eye 眼睛多亮, smile, tail 尾巴的相位（弧度，繞一圈接得起來）, call 0～1 右手從桌上抬起來, hook 0～1 食指勾起來, wing 0～1 雙翼從背後升起來多少, fat 尾巴粗多少（隔著簾子看影子的時候才看得清楚）}
 */
// part：'main' = 尾巴以外、'tail' = 只有尾巴（停留的時候只有尾巴在動，其他的不用每一格重算）
module.exports = function body(P, part, table) {
  const S = new Scene(); if (table) table(S); const br = P.breath || 0;
  const VELVET = S.mat({ a: 0.13, s: 0.05, p: 5, b: 0.012, tex: (x, y, z) => { const f = fbm(x * 9, y * 7, z * 9), w = Math.sin(Math.atan2(x, z) * 9 + f * 5) * 0.5; tex(f * 0.8 + w * 0.6, 0.8 + f * 0.4 + w * 0.12); } });
  // 披肩：直的褶，下緣一道細細的鑲邊、裡面再一道
  const CAPE = S.mat({ a: 0.19, s: 0.09, p: 7, b: 0.01, tex: (x, y, z) => { const a = Math.atan2(x, z), f = fbm(x * 9, y * 9, z * 9), e = y - capeHem(a), tr = smooth(0.0085, 0.006, Math.abs(e - 0.009)) + smooth(0.0028, 0.0014, Math.abs(e - 0.026)), open = z > 0 ? smooth(0.0062, 0.0035, Math.abs(Math.abs(x) - 0.011 - (0.05 - y) * 0.16)) : 0, t = clamp(tr + open); tex(f * 0.6 + t * 0.8, 0.8 + f * 0.4 + t * 2.6); } });
  const GLOVE = S.mat({ a: 0.24, s: 0.26, p: 10, b: 0.006, tex: (x, y, z) => { const g = n3(x * 50, y * 50, z * 50); tex(g, 0.85 + g * 0.3); } }), TRIM = S.mat({ a: 0.5, s: 0.7, p: 14, b: 0 }), SLEEVE = S.mat({ a: 0.15, s: 0.08, p: 7, b: 0.03, tex: (x, y, z) => { const a = Math.atan2(x, z), w = n3(y * 24 + Math.sin(a) * 2, a * 0.8 + 6, 3); tex(w, 0.72 + w * 0.55); } });
  const SKIN = S.mat({ a: 0.45, s: 0.06, p: 9 }), HORN = S.mat({ a: 0.2, s: 0.36, p: 10, b: 0.02, tex: (x, y, z, q) => { const u = (y / q.x + 1) * 0.5, k = Math.sin((y) * 420) * 0.5 + 0.5; tex(k * 1.2, 0.7 + k * 0.5, q.tip ? 0.5 : 0); } });
  const MEMB = S.mat({ a: 0.22, s: 0.04, p: 6, b: 0.012, tex: (x, y, z) => { const f = fbm(x * 6, y * 5, 3), v = Math.pow(1 - Math.abs(Math.sin((x * 9 - y * 4) + f * 5)), 8) * 0.6; tex(f * 0.7 + v, 0.72 + f * 0.6 - v * 0.2); } }), BONE = S.mat({ a: 0.18, s: 0.2, p: 9 }), TAIL = S.mat({ a: 0.24, s: 0.3, p: 8 }), HEART = S.mat({ a: 0.5, s: 0.3, p: 9, tex: (x, y, z) => { tex(0, 1, x < -0.006 && y > 0.004 && Math.hypot(x + 0.0145, y - 0.0125) < 0.0075 ? 0.75 : x * 0.8 - y > 0.012 ? 0.25 : 0.5); } }), GEM = S.mat({ em: 0.46 });
  const HAIR = S.mat({ a: 0.17, s: 0.4, p: 8, b: 0.012, tex: (x, y, z) => { const a = Math.atan2(x + 0.02, z), q = n3(a * 15 + 30, y * 4 + 4, 2) * 0.6 + n3(a * 38, y * 6, 7) * 0.4; tex(q, 0.55 + q * 0.9); } }), LOCK = S.mat({ a: 0.17, s: 0.3, p: 7, b: 0.005, tex: (x, y, z) => { const q = n3(x * 150, 5, z * 120) * 0.65 + n3(x * 340 + 3, 9, z * 200) * 0.35; tex(q, 0.55 + q * 0.9); } });
  const sm = P.smile === undefined ? 0.3 : P.smile, op = P.open === undefined ? 0.6 : P.open, eye = P.eye === undefined ? 1 : P.eye;
  const FACE = S.mat({ a: 0.47, s: 0.07, p: 8, b: 0.0025, tex: (x, y, z) => { let a = 1, em = 0; if (z > 0.01) {
    const ax = Math.abs(x), u = (ax - 0.0305) / 0.0175, ey = -0.0035 + 0.0034 * u, c = Math.sqrt(Math.max(0, 1 - u * u)), up = ey + (0.0098 * op + 0.0006) * Math.pow(c, 0.8), lo = ey - 0.0058 * Math.min(1, op * 1.5) * c;
    if (Math.abs(u) < 1) { if (y < up && y > lo) { const ir = Math.hypot(ax - 0.0302 - (x > 0 ? -1 : 1) * 0.0, (y - ey - 0.0012) * 0.95); a *= ir < 0.0088 ? 0.12 : 0.5; if (ir < 0.0088) em = eye * (Math.hypot((ax - 0.0302) * 2.3, (y - ey - 0.0012) * 0.9) < 0.0046 ? 0.12 : 0.5 + 0.34 * smooth(0.0085, 0.003, ir)); } }
    if (u > -1.02 && u < 1.34) { const lid = u < 1 ? up : ey + (u - 1) * 0.012, th = 0.0018 + 0.0014 * smooth(-0.6, 1, u); if (y > lid - 0.0009 && y < lid + th * smooth(1.36, 1.0, u) + 0.0004) a *= 0.07; else if (y > lid + 0.0046 && y < lid + 0.0056 && u < 0.95) a *= 0.62; else if (u < 1 && Math.abs(y - lo) < 0.0008) a *= 0.45; else if (y > lid && y < lid + 0.0085) a *= 0.8; }
    const bw = 0.0225 + 0.0052 * smooth(0.012, 0.04, ax) - 0.007 * smooth(0.04, 0.056, ax); if (ax > 0.0125 && ax < 0.054 && Math.abs(y - bw) < 0.0021 * smooth(0.055, 0.03, ax) + 0.0005) a *= 0.22;
    const ly = -0.0612 + sm * 0.0042 * Math.pow(ax / 0.017, 2), lw = 0.0168; if (ax < lw) { const v = Math.sqrt(1 - Math.pow(ax / lw, 2)), hi = ly + 0.0042 * v * (1 - 0.35 * Math.exp(-Math.pow(ax / 0.0035, 2))), bo = ly - 0.0056 * v; if (y < hi && y > bo) a *= Math.abs(y - ly) < 0.0009 ? 0.12 : y > ly ? 0.36 : 0.5; } else if (ax < lw + 0.0035 && Math.abs(y - ly - 0.0008) < 0.0011) a *= 0.45;
    if (Math.hypot(ax - 0.0062, (y + 0.0345) * 1.3) < 0.0024) a *= 0.4; }
    tex(0, a, em); } });

  if (part === 'tail') { tail(); return S; }
  const ch = new T(null, [0, 1.0, -0.035]).at([0, 0, 0], 5, 0, 0);
  // ---- 收在背後的雙翼
  const wx = mix(0.5, 1, P.wing), wy = -0.5 * (1 - P.wing); for (const s of part === 'figure' ? [] : [1, -1]) { /* part：wings 只要雙翼、figure 不要雙翼 */
    const F = new T(null, [0, 0, -0.17]).at([0, 0, 0], 0, s * 12, 0), v = (q, z) => F.p([s * q[0] * wx, q[1] + wy, z || 0]);
    S.group(0); const C = F.at([s * 0.2 * wx, 1.15 + wy, 0]); S.sdf(C, (x, y, z) => { const X = s * x / wx + 0.2, Y = y + 1.15, far = Math.max(Math.abs(x) - 0.19 * wx, Math.abs(y) - 0.42, Math.abs(z) - 0.05); if (far > 0.03) return far; const zz = z + 0.03 * Math.sin((X - 0.05) * 14) * smooth(1.5, 1.0, Y), d = poly(X, Y) * wx, t = Math.abs(zz) - 0.0025; return Math.max(d, t); }, 0.47, MEMB, 0.8);
    S.group(0.012); S.cone(v(ROOT), v([0.13, 1.345]), 0.022, 0.018, BONE); S.cone(v([0.13, 1.345]), v(WRIST), 0.018, 0.015, BONE); S.cone(v(WRIST), v([0.285, 1.625], 0.02), 0.012, 0.0015, BONE);
    const w = v(WRIST, 0.004); for (const [t, m] of [[TIPS[0], [0.338, 1.3]], [TIPS[1], [0.306, 1.22]], [TIPS[2], [0.225, 1.17]]]) { S.group(0.006); S.cone(w, v(m, 0.006), 0.0105, 0.0085, BONE); S.cone(v(m, 0.006), v(t, 0.004), 0.0085, 0.003, BONE); }
  }
  if (part === 'wings') return S;
  // ---- 身體：高領、披肩（從脖子蓋到手肘上面）、胸口一顆心形的別針
  S.group(0.02); S.cone(ch.p([0, -0.24, -0.01]), ch.p([0, 0.0, -0.02]), 0.085, 0.082, VELVET); S.ell(ch.at([0, 0.06, -0.01]), [0.14, 0.05, 0.06], VELVET);
  const capeR = (y, a) => { const sa = Math.abs(Math.sin(a)), t = clamp((0.155 - y) / 0.29), sh = 0.052 + 0.145 * Math.pow(smooth(0.0, 0.5, t), 0.8) * mix(0.72, 1, sa) + 0.034 * smooth(0.45, 1, t); return sh + (Math.sin(a * 13 + 0.5) * 0.006 + Math.sin(a * 21) * 0.0025) * smooth(0.3, 1, t) + br * 0.0015; };
  S.group(0); S.sdf(ch.at([0, 0, 0]), (x, y, z) => { const zz = z / 0.72, r = Math.sqrt(x * x + zz * zz), far = Math.max((r - 0.25) * 0.7, y - 0.16, -0.16 - y); if (far > 0.03) return far; const a = Math.atan2(x, zz); return Math.max((r - capeR(Math.max(-0.14, Math.min(0.155, y)), a)) * 0.5, y - 0.155, capeHem(a) - y); }, 0.31, CAPE, 0.95);
  S.group(0.003); S.turn(ch.at([0, 0.13, 0.004], 4), -0.02, 0.062, 1, 0.95, (y, a) => 0.05 + y * 0.12 + 0.004 * smooth(0.05, 0.062, y), VELVET, 0.1); S.group(0); S.turn(ch.at([0, 0.13, 0.004], 4), 0.055, 0.0625, 1, 0.95, () => 0.0605, TRIM, 0.09);
  { const g = ch.at([0, 0.138, 0.062], -8); S.group(0.003); for (const s of [1, -1]) S.ell(g.at([s * 0.0062, 0.0035, 0], 0, 0, s * -38), [0.0092, 0.0135, 0.006], GEM); }

  // ---- 頭
  const hd = P.head || {}, H = new T(null, [0.012, 1.302, 0.052 + br * 0.001]).at([0, 0, 0], hd.pitch || 0, hd.yaw || 0, hd.roll || 0); S.group(0.01); S.cone(ch.p([0, 0.14, 0]), H.p([0, -0.05, -0.02]), 0.043, 0.04, SKIN);
  S.group(0); S.sdf(H, (x, y, z) => { const far = Math.sqrt(x * x + y * y + z * z) - 0.128; if (far > 0.03) return far; const ax = Math.abs(x); let d = el(x, y - 0.028, z + 0.012, 0.071, 0.088, 0.088); d = smin(d, el(x, y + 0.028, z - 0.022, 0.054, 0.077, 0.06), 0.03); d = smin(d, el(x, y + 0.0885, z - 0.0465, 0.0155, 0.015, 0.0185), 0.038); d = smin(d, el(ax - 0.0365, y + 0.0265, z - 0.052, 0.0175, 0.0155, 0.018), 0.026); d = smin(d, el(ax - 0.034, y + 0.056, z - 0.022, 0.016, 0.026, 0.026), 0.03);
    if (z > 0.02) { d = smin(d, cap(x, y, z, [0, 0.004, 0.0805], [0, -0.031, 0.0965], 0.0042, 0.0052), 0.0125); d = smin(d, el(ax - 0.0065, y + 0.0335, z - 0.0865, 0.0045, 0.004, 0.007), 0.006); d = smax(d, -el(ax - 0.031, y + 0.002, z - 0.0935, 0.0195, 0.0115, 0.0125), 0.013); d = smin(d, el(x, y + 0.0585, z - 0.0765, 0.013, 0.0042, 0.008), 0.006); d = smin(d, el(x, y + 0.0655, z - 0.0755, 0.011, 0.005, 0.0085), 0.006); } return d; }, 0.15, FACE);
  // 尖耳
  for (const s of [1, -1]) { S.group(0.012); S.cone(H.p([s * 0.068, -0.006, -0.004]), H.p([s * 0.098, 0.018, -0.02]), 0.0165, 0.0115, SKIN); S.cone(H.p([s * 0.098, 0.018, -0.02]), H.p([s * 0.138, 0.05, -0.036]), 0.0115, 0.0015, SKIN); }
  // 頭髮：旁分，一邊垂在眼睛旁邊；長髮從兩肩前面落下來
  S.group(0.006); S.sdf(H, (x, y, z) => { const far = el(x, y - 0.02, z + 0.016, 0.1, 0.125, 0.115); if (far > 0.03) return far; const a = Math.atan2(x, z), st = n3(a * 14 + 9, y * 5, 3) * 0.007; let d = el(x, y - 0.034, z + 0.016, 0.0825, 0.096, 0.1) - st + 0.003; const part = x + 0.018, line = 0.074 - Math.pow(Math.abs(part) / 0.075, 1.5) * (part > 0 ? 0.088 : 0.072), open = Math.min(line - y, z - 0.008); d = smax(d, open, 0.007); return smax(d, -(y + 0.09), 0.02); }, 0.17, HAIR, 0.65);
  const lock = (pts, r) => { S.group(0.012); const n = (pts.length - 1) * 2, R = r.map((v) => [v, 0, 0]); for (let i = 0; i < n; i++) S.cone(spline(pts, i / n), spline(pts, (i + 1) / n), Math.max(0.0015, spline(R, i / n)[0]), Math.max(0.0015, spline(R, (i + 1) / n)[0]), LOCK); };
  lock([H.p([-0.02, 0.112, 0.062]), H.p([0.02, 0.092, 0.085]), H.p([0.052, 0.05, 0.0745]), H.p([0.069, 0.0, 0.055]), H.p([0.074, -0.06, 0.05]), H.p([0.066, -0.1, 0.062])], [0.007, 0.012, 0.013, 0.0125, 0.01, 0.002]);
  lock([H.p([-0.018, 0.112, 0.062]), H.p([-0.046, 0.075, 0.076]), H.p([-0.066, 0.02, 0.06]), H.p([-0.077, -0.05, 0.052]), H.p([-0.081, -0.115, 0.058]), H.p([-0.07, -0.165, 0.074])], [0.007, 0.0125, 0.0135, 0.0135, 0.012, 0.002]);
  // 長髮大部分撥到背後，只有兩綹從臉旁邊往外落在肩上：影子才看得到脖子、肩膀和托臉的手
  lock([H.p([-0.074, 0.02, -0.01]), H.p([-0.092, -0.06, 0.02]), ch.p([-0.098, 0.12, 0.08]), ch.p([-0.112, 0.03, 0.12]), ch.p([-0.096, -0.07, 0.14]), ch.p([-0.118, -0.17, 0.14])], [0.015, 0.0135, 0.0135, 0.0145, 0.012, 0.002]);
  lock([H.p([0.076, 0.03, -0.03]), H.p([0.088, -0.04, -0.05]), ch.p([0.092, 0.13, -0.07]), ch.p([0.1, 0.04, -0.08]), ch.p([0.1, -0.05, -0.08]), ch.p([0.1, -0.14, -0.08])], [0.014, 0.0125, 0.012, 0.012, 0.01, 0.002]);
  S.group(0.03); S.ell(H.at([-0.01, -0.06, -0.085]), [0.05, 0.1, 0.04], LOCK);
  // 彎角：從頭頂兩側往外、再往上彎，尖端收向中間（只看影子也不會像耳朵）；角尖是代表色
  for (const s of [1, -1]) { const Q = [[0.04, 0.09, 0.012], [0.078, 0.128, 0.002], [0.126, 0.15, -0.004], [0.163, 0.186, -0.004], [0.168, 0.24, 0.004], [0.14, 0.286, 0.012]]; S.group(0); const n = 12; for (let i = 0; i < n; i++) { const a = spline(Q, i / n), b = spline(Q, (i + 1) / n), r = (k) => 0.0215 * Math.pow(1 - k, 0.62) + 0.0015, c = S.cone(H.p([s * a[0], a[1], a[2]]), H.p([s * b[0], b[1], b[2]]), r(i / n), r((i + 1) / n), HORN); if (i >= n - 2) c.tip = 1; } }
  // 額前一條細鍊，中間一顆小寶石
  { const g = H.at([-0.001, 0.05, 0.0815], -24); S.group(0.002); S.ell(g, [0.0045, 0.0062, 0.004], GEM); }

  // ---- 手
  const hand = (F, s, q) => {      // q.k 手畫大多少、q.m 料子（勾手指的那隻手靠近燈，亮一點）
    const K = q.k || 1, M = q.m === undefined ? GLOVE : q.m;
    S.group(0.011); S.box(F.at([0, 0.04 * K, 0]), [0.029 * K, 0.041 * K, 0.0115 * K], 0.01, M); S.cone(F.p([0, -0.03, 0]), F.p([0, 0.02 * K, 0]), 0.0185, 0.021 * K, M); S.group(0.004);
    for (let j = 0; j < 4; j++) { const cu = q.curl[j]; let f = F.at([(-0.0215 + j * 0.0145) * s * K, 0.076 * K, 0], 0, 0, (j - 1.5) * -(q.spread || 3) * s), p = f.t; const L = [0.068, 0.076, 0.071, 0.057][j] * K; [0.45, 0.31, 0.27].forEach((k, i) => { f = f.at([0, 0, 0], [60, 85, 55][i] * cu, 0, 0); const e = f.p([0, L * k, 0]), r = (0.0082 - i * 0.0011) * K; S.cone(p, e, r, r * 0.86, M); p = e; f = new T(f.R, e); }); }
    let f = F.at([-0.026 * s * K, 0.014 * K, 0.004], 0, 0, (q.thumb || 34) * s), p = f.t; for (const [i, l] of [[0, 0.036], [1, 0.03]]) { f = f.at([0, 0, 0], 14 * i + (q.tc || 0), 0, -12 * s * i); const e = f.p([0, l * K, 0]); S.cone(p, e, (0.0095 - i * 0.0015) * K, (0.008 - i * 0.002) * K, M); p = e; f = new T(f.R, e); } };
  const arm = (s, sh, e, wr) => { S.group(0.03); S.ell(new T(null, sh), [0.05, 0.048, 0.048], SLEEVE); S.cone(sh, e, 0.047, 0.04, SLEEVE); S.cone(e, lerp3(e, wr, 0.8), 0.04, 0.027, SLEEVE); S.group(0); S.cone(lerp3(e, wr, 0.79), lerp3(e, wr, 0.83), 0.0285, 0.0285, TRIM); S.group(0.004); S.cone(lerp3(e, wr, 0.82), wr, 0.0245, 0.0195, GLOVE); };
  // 左手（畫面右邊）：手肘撐在桌上，手掌托著臉頰
  const lw = [0.1, 1.105, 0.135], le = [0.185, 0.862, 0.12]; arm(1, ch.p([0.15, 0.07, 0]), le, lw); const jaw = H.p([0.058, -0.052, 0.034]); hand(along(lw, norm3(add3(jaw, lw, -1)), [-0.75, 0.1, -0.65]), 1, { curl: [0.2, 0.24, 0.3, 0.38], spread: 5, thumb: 46 });
  // 右手：平放在桌上；出戰時抬起來，食指勾一勾
  const c = P.call || 0, rw = lerp3(lerp3([-0.035, 0.848, 0.235], [-0.19, 0.96, 0.38], smooth(0, 0.6, c)), [-0.215, 1.065, 0.41], smooth(0.3, 1, c)), re = lerp3([-0.23, 0.862, 0.12], [-0.262, 0.868, 0.27], c); arm(-1, ch.p([-0.15, 0.07, 0]), re, rw);
  const lay = [0.97, 0.02, 0.22], up = norm3([-0.06, 1, 0.12]), hk = P.hook || 0, k2 = smooth(0.35, 1, c), LITG = k2 > 0 ? S.mat({ a: 0.24 + 0.15 * k2, s: 0.26 + 0.1 * k2, p: 10 }) : GLOVE; hand(along(rw, norm3(lerp3(lay, up, k2)), norm3(lerp3([0, -1, 0.1], [0.96, -0.02, 0.28], k2))), -1, { curl: [mix(0.14, mix(0.04, 0.92, hk), k2), mix(0.17, 1.12, k2), mix(0.2, 1.2, k2), mix(0.24, 1.25, k2)], spread: mix(3, 1, k2), thumb: mix(30, 16, k2), tc: k2 * 26, k: 1 + 0.2 * k2, m: LITG });

  // ---- 尾巴：從身後繞到旁邊往上，尾端一顆愛心，慢慢擺
  function tail() { const ta = P.tail || 0, s1 = Math.sin(ta), s2 = Math.sin(ta - 0.9), s3 = Math.sin(ta - 1.7), TP = [[0.14, 0.8, -0.14], [0.31, 0.835, -0.02], [0.425 + s1 * 0.008, 0.93, 0.05], [0.43 + s2 * 0.016, 1.085, 0.07], [0.36 + s2 * 0.024, 1.21, 0.07], [0.33 + s3 * 0.036, 1.33, 0.07]]; S.group(0.004); const n = 18, fat = 1 + (P.fat || 0); for (let i = 0; i < n; i++) S.cone(spline(TP, i / n), spline(TP, (i + 1) / n), mix(0.0165, 0.0075, i / n) * fat, mix(0.0165, 0.0075, (i + 1) / n) * fat, TAIL);
  { const a = spline(TP, 0.97), b = TP[5], d = norm3(add3(b, a, -1)), F = along(b, d, [0, 0, 1]), h = 0.066; S.group(0.004); S.sdf(F.at([0, h * 0.5, 0]), (x, y, z) => { const X = Math.abs(x) / h, Y = y / h + 0.54; let d; if (X + Y > 1) d = Math.hypot(X - 0.25, Y - 0.75) - 0.3536; else { const m = 0.5 * Math.max(X + Y, 0); d = Math.sqrt(Math.min(X * X + (Y - 1) * (Y - 1), (X - m) * (X - m) + (Y - m) * (Y - m))) * (X < Y ? -1 : 1); } d *= h; const th = 0.016 * Math.sqrt(clamp(-d / 0.02)) + 0.002; return Math.max(d, Math.abs(z) - th); }, 0.06, HEART, 0.7); S.heart = F.p([0, h * 0.7, 0]); } }
  S.head = H; S.eyes = [1, -1].map((q) => H.p([q * 0.0302, -0.003, 0.09])); return S;
};
function capeHem(a) { return -0.135 + 0.028 * Math.abs(Math.sin(a)) - 0.008 * Math.abs(Math.sin(a * 6.5)); }
