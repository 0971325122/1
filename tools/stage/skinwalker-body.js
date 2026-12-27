'use strict';
/*
 * 皮行者披著人皮時的身體（只在製作時用）：一個普通的村民——亞麻襯衫、深色背心、短頭髮。
 * 不對勁的地方：手臂太長、手指太長；後腦到領口有一道粗針腳縫起來的線（對戰中的皮也是縫的）；笑起來的時候嘴一直裂到耳朵。
 * 單位是公尺，腳底 y = 0，頭頂約 1.8。身體自己的座標：臉朝 +z，他的左手是 +x。
 */
const E = require('./engine.js'), { Scene, T, knee, lerp3, norm3, mix, smooth, clamp, n3, fbm, tex } = E;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const el = (x, y, z, rx, ry, rz) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; };
const cap = (x, y, z, a, b, r0, r1) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * h, y - a[1] - dy * h, z - a[2] - dz * h) - mix(r0, r1, h); };
// y 軸朝 d、z 軸盡量朝 hint 的座標
function along(p, d, hint) { const y = norm3(d), k = hint[0] * y[0] + hint[1] * y[1] + hint[2] * y[2], z = norm3([hint[0] - y[0] * k, hint[1] - y[1] * k, hint[2] - y[2] * k]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p); }

// 嘴：u = 左右（0 中間、±1 嘴角），回傳 [嘴的中線有多高, 半張開多少]。w 半寬、c 嘴角翹多高、o 張多開
const mouth = (P, x) => { const w = mix(0.024, 0.071, P.smile), u = x / w, c = mix(-0.001, 0.034, P.smile), o = mix(0.0009, 0.0145, P.smile); return Math.abs(u) > 1 ? null : [-0.0565 + c * u * u, o * Math.pow(1 - u * u, 0.62) + 0.0004, u]; };

/*
 * P = { root, yaw, lean, breath 0～1, twist 上身轉幾度, head { yaw, pitch, roll }, smile 0～1, eye 0～1 眼睛亮多少,
 *       L / R { p 手腕（身體座標）, d 手指朝哪裡, n 掌心朝哪裡, curl 手指彎多少, pole 手肘朝哪裡, spread } }
 */
module.exports = function body(P) {
  const S = new Scene();
  const weave = (s, k) => (x, y, z) => { const f = fbm(x * 9 + s, y * 5, z * 9), w = Math.sin(y * 34 + fbm(x * 7, y * 3, z * 7 + s) * 11) * 0.5; tex(f * 1.1 + w * k, 0.78 + f * 0.4 + w * k * 0.16); };
  const SHIRT = S.mat({ a: 0.66, tex: weave(3, 0.7), b: 0.03 }), SLEEVE = S.mat({ a: 0.62, b: 0.036, tex: (x, y, z) => { const a = Math.atan2(x, z), w = n3(y * 26 + Math.sin(a) * 2.2, a * 0.8 + 6, 3), f = fbm(x * 9, y * 9, z * 9); tex(w * 1.1 + f * 0.5, 0.74 + w * 0.42 + f * 0.1); } }), PANTS = S.mat({ a: 0.13, tex: weave(9, 0.4), b: 0.02 });
  const VEST = S.mat({ a: 0.2, s: 0.05, p: 8, b: 0.02, tex: (x, y, z) => { const f = fbm(x * 8, y * 6, z * 8), seam = smooth(0.006, 0.002, Math.abs(x + 0.002)), side = smooth(0.007, 0.003, Math.abs(Math.abs(x) - 0.088 - y * 0.03)), w = Math.sin(y * 30 + x * 16 + f * 9) * 0.35 * smooth(0.26, 0.06, Math.abs(y - 0.1)); const tw = (Math.floor((x + y) * 260) & 1) * 0.12; tex(f * 0.9 + w - seam * 0.8 - side * 0.5, 0.8 + f * 0.35 + w * 0.2 + tw - seam * 0.45 - side * 0.3); } });
  const stitch = (x, y) => { const c = 0.004 * Math.sin(y * 60), d = Math.abs(x - c), line = smooth(0.0028, 0.0012, d), k = (y * 78) - Math.floor(y * 78), st = Math.abs(k - 0.5 + (x - c) * 6) < 0.16 && d < 0.0125 ? 1 : 0; return Math.max(line, st); };
  const SKIN = S.mat({ a: 0.46, s: 0.06, p: 8, b: 0.008, tex: (x, y, z) => { const g = n3(x * 60, y * 60, z * 60); tex(g * 0.5, 0.86 + g * 0.25); } });
  const NECK = S.mat({ a: 0.52, s: 0.06, p: 8, b: 0.012, tex: (x, y, z) => { const g = n3(x * 60, y * 60, z * 60), s = P.seam && z < 0 ? stitch(x, y) : 0, fold = Math.sin((y + x * 0.5 * P.twistNeck) * 190) * 0.5 * Math.abs(P.twistNeck); tex(g * 0.5 - s * 1.6 + fold, (0.86 + g * 0.25) * (1 - s * 0.82) + fold * 0.12); } });
  const HAIR = S.mat({ a: 0.15, s: 0.16, p: 7, b: 0.03, tex: (x, y, z) => { const a = Math.atan2(x, -z), r = Math.hypot(x, z), q = n3(a * 9 + 20, r * 26 - y * 20, 3) * 0.6 + n3(a * 26 + 9, r * 12 - y * 12, 7) * 0.4, s = P.seam && z < 0 && y < 0.05 ? stitch(x, y) : 0, whorl = smooth(0.018, 0.006, Math.hypot(x - 0.012, z + 0.07)) * (y > 0.06 ? 1 : 0); tex(q - s, (0.55 + q * 0.9) * (1 - s * 0.6) + whorl * 0.4 + s * 0.25); } });
  const BUCK = S.mat({ a: 0.4, s: 0.6, p: 14 });
  const FACE = S.mat({ a: 0.5, s: 0.07, p: 8, b: 0.006, tex: (x, y, z) => {
    const g = n3(x * 70, y * 70, z * 70), s = z < -0.02 ? stitch(x, y) : 0; let a = 0.86 + g * 0.22, h = g * 0.5 - s * 1.4, em = 0; a *= 1 - s * 0.8;
    if (z > 0.0) {
      const ax = Math.abs(x), S1 = P.smile, m = mouth(P, x);
      // 眉毛、眼睛
      const br = Math.exp(-Math.pow((y - 0.031 - 0.006 * S1 + ax * 0.06) / 0.0042, 2)) * smooth(0.056, 0.045, ax) * smooth(0.01, 0.018, ax); a *= 1 - br * 0.62;
      const ey = Math.hypot((ax - 0.032) / 0.0155, (y - 0.0065) / mix(0.0052, 0.0115, S1)); if (ey < 1.18) { a *= ey < 1 ? 0.05 : 0.4; const pu = Math.hypot((ax - 0.032) / 0.0055, (y - 0.0065) / 0.0055); if (P.eye > 0 && pu < 1) em = P.eye * (pu < 0.55 ? 1 : 0.62); }
      const fold = Math.exp(-Math.pow((Math.hypot(ax - 0.012, y + 0.05) - mix(0.034, 0.066, S1)) / 0.0035, 2)) * smooth(-0.075, -0.03, y) * smooth(0.024, 0.0, y); a *= 1 - fold * (0.18 + 0.5 * S1); h -= fold * S1 * 1.2;
      if (m) { const v = (y - m[0]) / m[1]; if (Math.abs(v) < 1.35) { a *= Math.abs(v) < 1 ? 0.03 : 0.42; if (S1 > 0.25 && Math.abs(v) < 0.93) {      // 牙齒：上下兩排，一顆一顆尖的
        const n = 11, t = Math.asin(clamp(Math.abs(m[2]))) / (Math.PI / 2) * n * (m[2] < 0 ? -1 : 1), up = Math.abs(((t + 100) % 1) - 0.5) * 2, dn = Math.abs(((t + 100.5) % 1) - 0.5) * 2, jag = v > 0 ? up : dn, lim = 0.07 + 0.5 * jag * jag; if (Math.abs(v) > lim * 0.55 && jag < 0.9 && Math.abs(v) < 0.93) em = Math.max(em, (0.78 - 0.32 * Math.abs(m[2]) - 0.2 * jag) * smooth(0.25, 0.6, S1)); } } }
    }
    tex(h, a, em); } });

  const br = P.breath || 0, root = new T(null, P.root || [0, 0, 0]).at([0, 0, 0], 0, P.yaw, 0), pel = root.at([0, 0.96, 0], (P.lean || 0) * 0.5, 0, 0), ch = pel.at([0, 0.3, 0], (P.lean || 0) * 0.5, P.twist || 0, P.sway || 0);
  // ---- 褲子、皮帶
  S.group(0.04); S.ell(pel.at([0, -0.05, -0.01]), [0.168, 0.12, 0.115], PANTS); for (const s of [1, -1]) S.cone(pel.p([s * 0.088, -0.07, 0]), root.p([s * 0.1, 0.42, 0.01]), 0.092, 0.07, PANTS);
  // ---- 背心：肩膀寬、腰收一點，後面有一條腰帶扣
  S.group(0.045);
  S.turn(ch, -0.37, 0.235, 1, 0.62, (y, a) => { const sa = Math.abs(Math.sin(a)), w = 0.158 + 0.034 * smooth(-0.2, 0.06, y) + 0.008 * smooth(-0.26, -0.36, y), top = smooth(0.13, 0.235, y), blade = 0.012 * Math.exp(-Math.pow((Math.abs(a) - 2.45) / 0.3, 2) - Math.pow((y - 0.08) / 0.09, 2)), spine = -0.012 * Math.exp(-Math.pow((Math.PI - Math.abs(a)) / 0.22, 2)) * smooth(-0.3, -0.05, y); return (w + blade + spine) * (1 - top * mix(0.74, 0.5, sa)) + br * 0.0025; }, VEST, 0.45);
  for (const s of [1, -1]) S.ell(ch.at([s * 0.105, 0.155, -0.008], 0, 0, s * -20), [0.085, 0.052, 0.07], VEST);
  S.group(0.004); S.box(ch.at([0, -0.19, -0.1], -6), [0.075, 0.011, 0.006], 0.004, VEST); S.box(ch.at([0.012, -0.19, -0.106], -6), [0.017, 0.016, 0.004], 0.003, BUCK);
  // ---- 襯衫領子
  const nk = ch.at([0, 0.215, 0.004], -4, 0, 0);
  S.group(0.006); const C = S.turn(nk, -0.02, 0.052, 1, 0.98, (y, a) => 0.062 - y * 0.1 + 0.016 * smooth(0.036, -0.012, y), SHIRT, 0.12); C.hem = (a) => -0.014 - 0.03 * Math.exp(-Math.pow((Math.abs(a) - 0.34) / 0.2, 2)) + 0.05 * Math.exp(-Math.pow(a / 0.13, 2));
  const hd = P.head, H = ch.at([0, 0.402, 0.034], 0, 0, 0).at([0, 0, 0], hd.pitch || 0, hd.yaw || 0, hd.roll || 0);
    // ---- 頭
  S.group(0.006);
  S.sdf(H, (x, y, z) => {
    const ax = Math.abs(x); let d = el(x, y - 0.03, z + 0.012, 0.075, 0.092, 0.094); d = smin(d, el(x, y + 0.03, z - 0.024, 0.06, 0.083, 0.064), 0.03); d = smin(d, el(x, y + 0.087, z - 0.052, 0.03, 0.022, 0.03), 0.034); d = smin(d, el(ax - 0.044, y + 0.056, z - 0.006, 0.02, 0.03, 0.032), 0.03);
    d = smin(d, el(ax - 0.041, y + 0.018 - 0.006 * P.smile, z - 0.062, 0.02, 0.016, 0.02), 0.026); d = smin(d, el(ax - 0.026, y - 0.03, z - 0.074, 0.026, 0.008, 0.012), 0.016);
    if (z > 0.02) { d = smin(d, cap(x, y, z, [0, 0.014, 0.084], [0, -0.026, 0.104], 0.0065, 0.0095), 0.014); d = smin(d, el(ax - 0.011, y + 0.029, z - 0.092, 0.007, 0.006, 0.009), 0.007); d = smax(d, -el(ax - 0.032, y - 0.006, z - 0.095, 0.019, 0.012, 0.014), 0.012); const m = P.smile > 0.2 && mouth(P, x); if (m) d += clamp((m[1] - Math.abs(y - m[0])) / 0.005) * 0.0045; }
    return smin(d, el(ax - 0.08, y - 0.0 - z * 0.2, z + 0.006, 0.011, 0.031, 0.018), 0.006); }, 0.16, FACE);
  S.sdf(H, (x, y, z) => { const a = Math.atan2(x, -z), tuft = n3(a * 5 + 40, y * 16 + 9, 2) * 0.012 + n3(a * 15, y * 9, 6) * 0.005; let d = el(x, y - 0.037, z + 0.018, 0.081, 0.094, 0.098) - tuft + 0.006; const keep = Math.min(0.062 - y + n3(x * 60 + 9, 2, 1) * 0.012, z - 0.004 + (y < 0.0 ? 0.022 : 0)); d = smax(d, keep, 0.012); return smax(d, -(y + 0.052 + 0.01 * Math.cos(a * 2) - n3(a * 14, 4, 8) * 0.016), 0.01); }, 0.17, HAIR, 0.6);
  S.group(0.02); S.cone(nk.p([0, -0.03, -0.002]), H.p([0, -0.058, -0.028]), 0.055, 0.052, NECK);
  // 頭頂翹起來的幾撮
  S.group(0.006); for (const [a, b, r] of [[[0.02, 0.128, -0.05], [0.045, 0.152, -0.075], 0.01], [[-0.03, 0.127, -0.04], [-0.05, 0.146, -0.07], 0.009], [[-0.01, 0.13, -0.02], [-0.004, 0.152, 0.004], 0.009], [[0.05, 0.11, 0.0], [0.074, 0.122, 0.012], 0.009]]) S.cone(H.p(a), H.p(b), r, 0.002, HAIR);
  // ---- 手臂：袖子有皺褶，手腕露出太長的一截；手指太長
  const fingers = (F, s, q) => {
    S.group(0.012); S.box(F.at([0, 0.045, 0]), [0.035, 0.05, 0.0125], 0.011, SKIN); S.cone(F.p([0, -0.05, 0]), F.p([0, 0.02, 0]), 0.0205, 0.024, SKIN);
    S.group(0.004); const cu = q.curl === undefined ? 0.4 : q.curl, sp = q.spread === undefined ? 1 : q.spread, Ls = [0.125, 0.148, 0.14, 0.112];
    for (let j = 0; j < 4; j++) { let f = F.at([(-0.027 + j * 0.018) * s, 0.09, 0], 0, 0, (j - 1.5) * -5.5 * sp * s), L = Ls[j] * (q.len || 1), p = f.t; const b = cu * (0.85 + 0.12 * ((j * 7) % 3)); [0.42, 0.32, 0.26].forEach((k, i) => { f = f.at([0, 0, 0], [26, 46, 34][i] * b, 0, 0); const e = f.p([0, L * k, 0]), r = 0.0084 - i * 0.0012; S.cone(p, e, r, r * 0.9, SKIN); if (i < 2) S.ell(new T(f.R, e), [r * 1.12, r * 1.12, r * 1.12], SKIN); p = e; f = new T(f.R, e); }); }
    { let f = F.at([-0.034 * s, 0.018, 0.004], 0, 0, 38 * s * (0.6 + 0.4 * sp)), p = f.t; [0.055, 0.045].forEach((l, i) => { f = f.at([0, 0, 0], 16 * cu, 0, -14 * s * i); const e = f.p([0, l * (q.len || 1), 0]); S.cone(p, e, 0.0098 - i * 0.0015, 0.0082 - i * 0.0015, SKIN); p = e; f = new T(f.R, e); }); } };
  for (const s of [1, -1]) {
    const q = s > 0 ? P.L : P.R, sh = ch.p([s * 0.178, 0.148 + br * 0.003 + (q.lift || 0), -0.004]), wr = ch.p(q.p), F0 = along(wr, [0, 1, 2].map((i) => ch.R[i * 3] * q.d[0] + ch.R[i * 3 + 1] * q.d[1] + ch.R[i * 3 + 2] * q.d[2]), [0, 1, 2].map((i) => ch.R[i * 3] * q.n[0] + ch.R[i * 3 + 1] * q.n[1] + ch.R[i * 3 + 2] * q.n[2])), pole = [0, 1, 2].map((i) => ch.R[i * 3] * q.pole[0] + ch.R[i * 3 + 1] * q.pole[1] + ch.R[i * 3 + 2] * q.pole[2]);
    const e = knee(sh, wr, 0.345, 0.36, pole), cu = lerp3(e, wr, 0.8); S.group(0.05); S.ell(new T(ch.R, sh), [0.064, 0.062, 0.062], SLEEVE); S.cone(sh, e, 0.061, 0.057, SLEEVE); S.cone(e, lerp3(e, wr, 0.62), 0.058, 0.053, SLEEVE); S.cone(lerp3(e, wr, 0.62), lerp3(e, wr, 0.74), 0.053, 0.031, SLEEVE); S.group(0.003); S.cone(lerp3(e, wr, 0.735), lerp3(e, wr, 0.83), 0.0335, 0.0325, SHIRT); S.group(0.01); S.cone(cu, wr, 0.0215, 0.02, SKIN); fingers(F0, s, q);
  }
  S.head = H; S.chest = ch; return S;
};
