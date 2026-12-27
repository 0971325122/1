'use strict';
/*
 * 巫妖的立體身體（只在製作時用）。照對戰中的樣子：骷髏頭、殘缺的王冠（後面缺一段、尖齒有長有短）、破舊的長袍（下襬參差不齊）、領口看得到肋骨、枯骨的手、繞著身體的卷軸。浮在半空，沒有腳。
 * 單位：公尺。面向鏡頭（+z），他的右手在畫面左邊。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, knee, norm3, n3, fbm, tex, smooth, mix, clamp } = E, TAU = Math.PI * 2;
const ell = (x, y, z, cx, cy, cz, a, b, c) => { const X = (x - cx) / a, Y = (y - cy) / b, Z = (z - cz) / c, k = Math.sqrt(X * X + Y * Y + Z * Z), u = X / a, v = Y / b, w = Z / c, k1 = Math.sqrt(u * u + v * v + w * w); return k1 < 1e-9 ? -Math.min(a, b, c) : k * (k - 1) / k1; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k), hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7 + 1.3) * 43758.5453; return s - Math.floor(s); }, tri = (v) => Math.abs((v - Math.floor(v)) * 2 - 1);

// 符文：畫在 0～1 × 0～1.5 的格子裡的幾條線
const GLYPH = [[[0.5, 0, 0.5, 1.5], [0.1, 0.45, 0.5, 0], [0.9, 0.45, 0.5, 0]], [[0.15, 0, 0.15, 1.5], [0.15, 0.3, 0.85, 0], [0.15, 0.85, 0.85, 0.5]], [[0.1, 0, 0.9, 1.5], [0.9, 0, 0.1, 1.5]], [[0.2, 0, 0.2, 1.5], [0.8, 0, 0.8, 1.5], [0.2, 0.5, 0.8, 1]], [[0.5, 0, 0.9, 0.5], [0.9, 0.5, 0.1, 1], [0.1, 1, 0.5, 1.5]], [[0.5, 0, 0.5, 1.5], [0.1, 1.1, 0.5, 1.5], [0.9, 1.1, 0.5, 1.5], [0.15, 0.5, 0.85, 0.5]], [[0.15, 1.5, 0.15, 0.2], [0.15, 0.2, 0.85, 0.7], [0.85, 0.7, 0.85, 1.5]], [[0.5, 0, 0.1, 0.55], [0.1, 0.55, 0.5, 1.1], [0.5, 1.1, 0.9, 0.55], [0.9, 0.55, 0.5, 0], [0.5, 1.1, 0.5, 1.5]]];
function glyph(i, u, v) { let d = 9; for (const [a, b, c, e] of GLYPH[i % GLYPH.length]) { const x = c - a, y = e - b, t = clamp(((u - a) * x + (v - b) * y) / (x * x + y * y)); d = Math.min(d, Math.hypot(u - a - x * t, v - b - y * t)); } return d; }

function skull(x, y, z) {
  const X = Math.abs(x); let d = ell(x, y, z, 0, 0.055, -0.02, 0.1, 0.105, 0.122); d = smin(d, ell(x, y, z, 0, 0.0, 0.045, 0.074, 0.075, 0.066), 0.03); d = smin(d, ell(X, y, z, 0.062, -0.022, 0.052, 0.026, 0.017, 0.045), 0.02); d = smin(d, ell(x, y, z, 0, -0.058, 0.062, 0.043, 0.034, 0.048), 0.022); d = smin(d, ell(X, y, z, 0.04, 0.056, 0.086, 0.036, 0.011, 0.018), 0.016);
  d = smax(d, -ell(X, y, z, 0.0405, 0.016, 0.106, 0.0275, 0.0265, 0.05), 0.012); d = smax(d, -ell(X, y, z, 0.0085, -0.031, 0.118, 0.0095, 0.018, 0.03), 0.006); d = smax(d, -ell(X, y, z, 0.084, -0.052, 0.03, 0.026, 0.036, 0.04), 0.02); return d;
}
function jaw(x, y, z) { const X = Math.abs(x); let d = ell(x, y, z, 0, -0.112, 0.052, 0.048, 0.03, 0.052); d = smin(d, ell(X, y, z, 0.056, -0.075, 0.005, 0.011, 0.05, 0.02), 0.03); return smax(d, -ell(x, y, z, 0, -0.105, 0.0, 0.04, 0.05, 0.05), 0.01); }

// 長袍多寬：肩、腰、往下散開；褶子越往下越深
function robeR(y, a, w) { const top = y > 1.76 ? 0.262 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 1.76) / 0.115, 2))) : y > 1.3 ? mix(0.172, 0.262, smooth(1.28, 1.74, y)) : 0.172 + 0.33 * Math.pow(smooth(1.36, 0.15, y), 0.9); return top + (Math.sin(a * 9 + 0.5 + Math.sin(w + y * 3) * 0.35) * 0.55 + Math.sin(a * 17 + 1 + Math.sin(w * 1 + y * 5 + 1) * 0.4) * 0.45) * (0.004 + 0.036 * smooth(1.35, 0.3, y)); }
const SZ = 0.74, MID = 1.05, hemY = (a) => 0.3 + 0.2 * tri(a * 13 / TAU + 0.2) * (0.45 + 0.55 * hash(Math.floor(a * 13 / TAU + 0.2), 3)) + 0.05 * tri(a * 31 / TAU);

/*
 * P = { up 浮多高, w 布在擺的相位, breath, lean, twist, head { pitch, yaw, roll }, r { p 右手腕, ax, ay, az, curl, spread, size }, l 同樣（左手）, build 0～1 長袍拼了多少（1 = 整件）, sheets [{ p, r [ax, ay, az], a 多亮 }] 飛著的紙,
 *       scroll { rot 轉到哪裡（一輪 = 1/5 圈）, ext 展開多少 0～1, lit 上面的字多亮 }, bone 頭骨看得到多少, runes [每一個 0～1] 袍子中間那一排 }
 */
module.exports = function body(P) {
  const S = new Scene(), w = P.w || 0, br = P.breath || 0, build = P.build === undefined ? 1 : P.build, base = new T(null, [0, P.up || 0, P.z || 0]).at([0, 1.3, 0], P.lean || 0, P.twist || 0, 0).at([0, -1.3, 0]);
  let part = 'robe'; const push = S.push.bind(S); S.push = (o) => { o.part = part; return push(o); };      // 每個形狀都標了是哪個部位，檢查有沒有互相穿過去用
  const BONE = S.mat({ a: 0.74, s: 0.12, p: 12, b: 0.004, tex: (x, y, z) => { const g = fbm(x * 26, y * 26, z * 26), c = Math.pow(1 - Math.abs(n3(x * 18 + 4, y * 18, z * 18) - 0.5) * 2, 14); tex(g * 0.6 - c, 0.82 + g * 0.24 - c * 0.5); } });
  const SKULL = S.mat({ a: 0.78, s: 0.14, p: 12, b: 0.004, tex: (x, y, z) => { const X = Math.abs(x), g = fbm(x * 22, y * 22, z * 22), c = Math.pow(1 - Math.abs(n3(x * 15 + 4, y * 15, z * 15) - 0.5) * 2, 18) * smooth(0.02, 0.07, y); let a = 0.78 + g * 0.35 - c * 0.55, h = g - c; if (z > 0.03 && y < -0.052 && y > -0.106 && X < 0.05) { const t = Math.abs(((x / 0.0125 + 40.5) % 1) - 0.5), line = Math.abs(y + 0.079) < 0.0036; if (line || t > 0.4) { a = 0.14; } else a = 1.05; } const e = ell(X, y, z, 0.0405, 0.016, 0.106, 0.026, 0.025, 0.055); if (e < 0.004) a *= 0.08; tex(h, a); } });
  const GOLD = S.mat({ a: 0.4, s: 0.95, p: 12, b: 0.006, tex: (x, y, z) => { const g = fbm(x * 30, y * 30, z * 30); tex(g, 0.6 + g * 0.7); } }), VOID = S.mat({ a: 0.03 });
  // 長袍：一格一格的舊紙拼起來的布，看得到淡淡的字行；中間一條直的，上面一個個符文
  const cell = (y, a) => [Math.floor(y / 0.15 + (Math.floor(a / 0.42) % 2) * 0.5), Math.floor(a / 0.42)], when = (c) => clamp((c[0] - 1) / 11 * 0.78 + hash(c[0], c[1]) * 0.2);      // 這一片什麼時候補上（從下往上）
  const PANEL = (x, y, z) => z > 0 && y < 1.2 && Math.abs(x) < 0.052 + (1.2 - y) * 0.028;
  const ROBE = S.mat({ a: 0.3, s: 0.05, p: 6, b: 0.011, tex: (x, y, z) => {
    y += MID; const a = Math.atan2(x, z / SZ), c = cell(y, a), fy = y / 0.15 + (c[1] & 1) * 0.5 - c[0], fa = a / 0.42 - c[1], ed = Math.min(fy, 1 - fy, fa * 1.4, (1 - fa) * 1.4), g = n3(x * 24, y * 16, z * 24), h = hash(c[0] + 3, c[1]), old = P.age === undefined ? 1 : smooth(0.02, 0.42, P.age - when(c)); const low = smooth(0.16, 0.0, fy - 0.12 * n3(fa * 5, c[0], c[1] + 3)), Fo = Math.sin(a * 9 + 0.5) * 0.55 + Math.sin(a * 17 + 1) * 0.45; let k = (0.88 + h * 0.2 + g * 0.1) * (1 + 0.38 * Fo * smooth(1.5, 0.9, y)), e = 0, H = g * 0.3 - low * 0.22;
    const row = fy * 9, line = Math.abs(row - Math.floor(row) - 0.5) < 0.2 && hash(Math.floor(fa * 14), c[0] * 9 + Math.floor(row)) > 0.3 && ed > 0.14; if (line) k *= mix(0.6, 1, old); k *= 1 - low * 0.16; if (build < 1 && ed < 0.05) k *= 0.6;
    if (z > 0 && y > 1.37 && Math.abs(x) < 0.115 * smooth(1.36, 1.74, y) + 0.008) { k = 0.12; H = 0; }
    if (PANEL(x, y, z)) { const pw = 0.052 + (1.2 - y) * 0.028, b = Math.abs(Math.abs(x) - pw + 0.007) < 0.005; H = 0.4; k = b ? 2.2 : 0.5; const q = (1.17 - y) / 0.135, i = Math.floor(q); if (i >= 0 && i < 7 && P.runes && P.runes[i] > 0) { const d = glyph(i * 3 + 1, x / 0.062 + 0.5, (q - i) * 1.9 - 0.2); if (d < 0.13) e = P.runes[i]; } }
    tex(H, mix(2.9 * (line ? 0.7 : 1) * (0.8 + h * 0.4), k, old), e); } });
  if (build > 0) S.group(0).sdf(base.at([0, MID, 0]), (x, y, z) => { y += MID; const a = Math.atan2(x, z / SZ), r = Math.hypot(x, z / SZ), R = robeR(y, a, w) + br * 0.004 * smooth(1.2, 1.6, y); let d = (r - R) * 0.7; d = Math.max(d, hemY(a) + 0.02 * Math.sin(w + a * 3) - y, y - 1.872); if (build < 1) { d = Math.abs(d) - 0.008; if (when(cell(y, a)) > build) d = Math.max(d, 0.02); } return d; }, 0.98, ROBE, 0.62);
  const show = P.show === undefined || P.show;
  if (show) {
    // ---- 披肩（破破爛爛的一圈）、高領、肩上的骨刺、腰帶
    // 手臂先擺好：披肩要蓋在上面（arms 的 a、R、hem = 手臂往哪個方向、披肩在那裡要撐多寬、下襬停在哪裡）
    const loc = (p) => { const R = base.R, d = [p[0] - base.t[0], p[1] - base.t[1], p[2] - base.t[2]]; return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]]; };
    const arms = [[-1, P.r], [1, P.l]].map(([s, H]) => { const sh = base.p([s * 0.23, 1.735, 0.02]), h = H.p, el = knee(sh, h, 0.38, 0.44, H.pole || [s * 0.8, -0.7, -0.2]), e = loc(el), q0 = Math.hypot(0.23, 0.02 / SZ), q1 = Math.hypot(e[0], e[2] / SZ), dr = Math.max(0.06, q1 - q0), dy = Math.max(0.05, 1.735 - e[1]), m = 0.142 * Math.hypot(dr, dy) / dr; return { s, H, sh, h, el, a: Math.atan2(e[0], e[2] / SZ), R: (y) => Math.min(0.66, q0 + (1.735 + m - y) * dr / dy), hem: 1.8 - mix(0.31, 0.22, smooth(0.2, 0.75, (h[1] - el[1]) / 0.44)) * dy / Math.hypot(dr, dy) }; });
    const near = (a, A) => { let d = Math.abs(a - A.a); if (d > Math.PI) d = TAU - d; if (d > 1) return 0; d /= 0.6; d *= d; return Math.exp(-d * d); };
    const mR = (y, a) => { let r = mR0(y, a); for (const A of arms) r += near(a, A) * Math.max(0, A.R(y) - r); return r; }, mHem = (a) => { let h = mHem0(a); for (const A of arms) h = mix(h, Math.max(h, A.hem), near(a, A)); return h; };
    part = 'mantle'; const mR0 = (y, a) => { const d = 1.89 - y; return 0.1 + 0.235 * smooth(-0.025, 0.12, d) + 0.075 * smooth(0.14, 0.45, d) + (Math.sin(a * 11 + 0.4) * 0.6 + Math.sin(a * 19 + 2 + Math.sin(w) * 0.3) * 0.4) * 0.016 * smooth(0.05, 0.3, d); }, mHem0 = (a) => 1.47 + 0.13 * tri(a * 9 / TAU + 0.35) * (0.5 + 0.5 * hash(Math.floor(a * 9 / TAU + 0.35), 8));
    const MANT = S.mat({ a: 0.36, s: 0.08, p: 6, b: 0.01, tex: (x, y, z) => { const g = n3(x * 20, y * 20, z * 20), a = Math.atan2(x, z / SZ), Y = y + 1.68, e = smooth(0.022, 0.008, Y - mHem(a)), f = smooth(0.03, 0.01, (Math.abs(a) - 0.36 - (1.9 - Y) * 0.7) * 0.25); tex(g * 0.25 + (e + f) * 0.8, 0.85 + g * 0.15 + Math.max(e, f) * 1.5); } });
    S.group(0); S.sdf(base.at([0, 1.68, 0]), (x, y, z) => { const Y = y + 1.68, r = Math.hypot(x, z / SZ), out = Math.max(Y - 1.905, 1.4 - Y, (r - 0.7) * 0.68); if (out > 0.06) return out; const a = Math.atan2(x, z / SZ), d = Math.abs(r - mR(Y, a)) * 0.68 - 0.009; return Math.max(d, mHem(a) - Y, Y - 1.905, (0.36 + (1.9 - Y) * 0.7 - Math.abs(a)) * Math.max(0.05, r) * 0.8); }, 0.68, MANT, 0.55); part = 'collar';
    const cR = (y) => 0.105 + 0.42 * y + 0.5 * y * y, cT = (a) => 0.21 - 0.045 * Math.pow(Math.max(0, a - 1.7) / 1.44, 1.3) - 0.05 * tri(a * 3.1) * hash(Math.floor(a * 3.1), 5), COL = S.mat({ a: 0.3, s: 0.12, p: 7, b: 0.006, tex: (x, y, z) => { const inn = Math.hypot(x, z / 0.9) < cR(y), g = n3(x * 60, y * 60, z * 60); tex(g, (inn ? 0.5 : 1.1) + g * 0.2); } });
    S.sdf(base.at([0, 1.84, 0]), (x, y, z) => { const a = Math.abs(Math.atan2(x, z / 0.9)), r = Math.hypot(x, z / 0.9), k = clamp(y / 0.21), d = Math.abs(r - cR(y)) * 0.8 - 0.008; return Math.max(d, (0.75 + 0.85 * k - a) * Math.max(0.05, r) * 0.7, (y - cT(a)) * 0.8, -0.03 - y); }, 0.33, COL, 0.65);
    part = 'spike'; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { // 骨刺的根長在披肩的表面上
      const y = [1.8, 1.735, 1.655][i], a = s * (1.3 + i * 0.1), r = mR(y, a) + 0.004, x0 = Math.abs(Math.sin(a) * r), z0 = Math.cos(a) * r * SZ, b = base.p([s * x0, y, z0]), m = base.p([s * (x0 + 0.05 + i * 0.022), y + 0.105 - i * 0.012, z0 + 0.012]), t = base.p([s * (x0 + 0.04 + i * 0.045), y + 0.23 - i * 0.045, z0 + 0.03]); S.group(0.01); S.cone(b, m, 0.024, 0.017, BONE); S.cone(m, t, 0.017, 0.002, BONE); }
    part = 'belt'; S.group(0); S.sdf(base.at([0, 1.29, 0]), (x, y, z) => { const r = Math.hypot(x, z / SZ), d = Math.max(Math.abs(r - 0.186) * 0.75 - 0.012, Math.abs(y + 0.02 * Math.cos(Math.atan2(x, z))) - 0.034); return d; }, 0.22, GOLD, 0.8); S.group(0.01); S.ell(base.at([0, 1.275, 0.146]), [0.04, 0.042, 0.03], BONE); S.ell(base.at([0, 1.24, 0.15]), [0.024, 0.022, 0.022], BONE); S.group(0); for (const s of [1, -1]) S.ell(base.at([s * 0.0155, 1.274, 0.172]), [0.0105, 0.011, 0.012], VOID);
    // ---- 領口裡的肋骨
    part = 'ribs'; S.group(0.008); S.cone(base.p([0, 1.78, 0.185]), base.p([0, 1.47, 0.172]), 0.014, 0.01, BONE); for (let i = 0; i < 5; i++) for (const s of [1, -1]) { const y = 1.75 - i * 0.062, k = 1 - i * 0.15; S.cone(base.p([0, y, 0.19]), base.p([s * 0.05 * k, y + 0.014, 0.189]), 0.0105, 0.0105, BONE); S.cone(base.p([s * 0.05 * k, y + 0.014, 0.189]), base.p([s * 0.105 * k, y - 0.012, 0.166]), 0.0105, 0.008, BONE); }
    for (let i = 0; i < 4; i++) { S.group(0.006); S.ell(base.at([0, 1.86 + i * 0.034, 0.055 + i * 0.006]), [0.034, 0.014, 0.034], BONE); }
    // ---- 手臂：寬袖子、垂下來的破布、兩根前臂骨、枯骨的手
    const SLV = S.mat({ a: 0.46, s: 0.06, p: 6, b: 0.014, tex: (x, y, z, q) => { const f = q.fold(x, y, z); tex(f[0] * 0.8, f[1] ? 0.15 : 0.85 + f[0] * 0.55 + f[2] * 0.6); } });
    for (const { s, H, sh, h, el } of arms) {
      const D = norm3(add3(h, el, -1)), rise = smooth(0.2, 0.75, D[1]), cu = mix(H.cuff || 0.62, 0.2, rise), cuff = lerp3(el, h, cu); part = 'sleeve' + s; S.group(0); sleeve(S, SLV, sh, el, cuff, D, rise, w, s);
      part = 'arm' + s; const nx = norm3([D[1], -D[0], 0.2]), in0 = lerp3(el, h, cu * 0.45); S.group(0.004); for (const k of [1, -1]) S.cone(add3(in0, nx, k * 0.017), add3(h, nx, k * 0.011), 0.0115, 0.011, BONE); hand(S, new T(null, h).at([0, 0, 0], H.ax || 0, H.ay || 0, H.az || 0), s, H, BONE);
    }
  }
  // ---- 飛著的紙
  part = 'sheet';
  if (P.sheets && P.sheets.length) { const lv = {}; for (const q of P.sheets) { const k = Math.round(q.a * 10); if (lv[k] === undefined) lv[k] = S.mat({ a: q.a, b: 0.0, tex: (x, y, z) => { const r = y / 0.02, l = Math.abs(r - Math.floor(r) - 0.5) < 0.26 && Math.abs(x) < 0.05 && Math.abs(y) < 0.075 && hash(Math.floor(x / 0.014), Math.floor(r)) > 0.25; tex(0, l ? 0.7 : 1); } }); S.group(0); S.box(new T(null, q.p).at([0, 0, 0], ...q.r), [0.068, 0.092, 0.005], 0.003, lv[k], 2.6 * (q.bend || 1)); } }
  // ---- 頭骨、王冠
  part = 'skull'; const hd = P.head || {}, H = base.at([0, 2.07, 0.075], (hd.pitch || 0), hd.yaw || 0, hd.roll || 0); S.head = H;
  if ((P.bone === undefined ? 1 : P.bone) > 0) {
    S.group(0); S.sdf(H, skull, 0.19, SKULL, 0.85); S.sdf(H.at([0, -(P.gape || 0) * 0.02, 0], (P.gape || 0) * 10, 0, 0), jaw, 0.19, SKULL, 0.85);
    // 王冠：後面左邊缺了一段，尖齒長短不一，有一支斷了
    part = 'crown'; const C = H.at([0, 0.118, -0.012], -7, 0, 3), spike = [0.9, 0.5, 0.8, 1, 0.22, 1.1, 0.7, 0.12, 0.95], top = (a) => { const q = (a / TAU + 0.5) * 9 + 0.5, i = ((Math.floor(q) % 9) + 9) % 9, t = 1 - tri(q); return 0.042 + 0.098 * spike[i] * Math.pow(1 - t, 1.25); };
    S.sdf(C, (x, y, z) => { const a = Math.atan2(x, z), r = Math.hypot(x * 1.04, z * 0.9), R = 0.108 + y * 0.2; return Math.max(Math.abs(r - R) - 0.0065, (y - top(a)) * 0.6, -y); }, 0.22, GOLD, 0.75); S.sdf(C, (x, y, z) => { const r = Math.hypot(x * 1.04, z * 0.9); return Math.hypot(r - 0.111, y - 0.006) - 0.009; }, 0.16, GOLD, 0.85);
    for (const [a, k] of [[0, 1], [0.75, 0.75], [-0.8, 0.75]]) S.ell(C.at([Math.sin(a) * 0.113, 0.028, Math.cos(a) * 0.126]), [0.011 * k, 0.013 * k, 0.009], S.mat({ a: 0.1, s: 0.5, p: 10, tex: () => tex(0, 1, 0.42 * (P.gem === undefined ? 1 : P.gem)) }));
  }
  // ---- 卷軸：五張一樣的，沿著斜斜的一圈繞著他轉；兩端有木軸。一輪轉 1/5 圈，下一張剛好補上
  part = 'scroll'; const sc = P.scroll; if (sc && sc.ext > 0.02) {
    const RR = 0.78, SY = sc.y || 1.2, C5 = TAU / 5, half = 0.43 * sc.ext, tilt = (a) => 0.15 * Math.sin(a + 0.5), hh = 0.128, PAPER = S.mat({ a: 0.62, b: 0.003, tex: (x, y, z) => { const a = Math.atan2(x, z) - sc.rot * C5, b = (((a + TAU * 2) % C5) - C5 / 2) * RR, v = y - tilt(Math.atan2(x, z)), g = n3(b * 7 + 3, v * 7, 1), eg = smooth(0.016, 0.0, hh - Math.abs(v)); let k = 0.88 + g * 0.1 - eg * 0.3, e = 0; const u = b / 0.092 + 40.5, i = Math.floor(u), r = Math.floor((v + 0.094) / 0.094); if (r >= 0 && r < 2 && Math.abs(i - 40) < 3) { const d = glyph(i * 5 + r * 3, (u - i) * 1.5 - 0.25, 1.5 - ((v + 0.094) / 0.094 - r) * 1.9 + 0.2); if (d < 0.16) { k = 0.38; if (hash(i, 4 + r) > 0.78) e = 0.36 * sc.lit; } } if (Math.hypot(x, z) < RR) { k *= 0.55; e *= 0.4; } tex(g * 0.5, k, e); } });
    S.group(0).sdf(base.at([0, SY, 0]), (x, y, z) => { const A = Math.atan2(x, z), a = A - sc.rot * C5, m = ((a + TAU * 2) % C5) - C5 / 2, r = Math.hypot(x, z), wv = 0.012 * Math.sin(m * 9); return Math.max(Math.abs(r - RR - wv) - 0.0045, Math.abs(y - tilt(A)) - hh, (Math.abs(m) - half) * RR); }, 1.0, PAPER, 0.75);
    const WOOD = S.mat({ a: 0.3, s: 0.2, p: 9, b: 0.004, tex: (x, y, z) => { const g = n3(x * 80, y * 14, z * 80); tex(g, 0.7 + g * 0.5); } }); for (let i = 0; i < 5; i++) for (const s of [1, -1]) { const a = (i + 0.5 + sc.rot) * C5 + s * half, y = SY + tilt(a), p = [Math.sin(a) * RR, y, Math.cos(a) * RR]; S.group(0); S.cone(base.p([p[0], y - 0.165, p[2]]), base.p([p[0], y + 0.165, p[2]]), 0.0165, 0.0165, WOOD); for (const k of [1, -1]) S.ell(base.at([p[0], y + k * 0.165, p[2]]), [0.023, 0.017, 0.023], GOLD); }
  }
  return S;
};
/*
 * 寬袖子：上臂一段管子，手肘以下像鐘一樣張開；朝下的那一邊會垂下去（手越平舉垂得越多）。手舉起來的時候袖子滑到手肘，剩下的布從手肘往下垂成一片、有直的褶子，下襬是破的。
 * 袖口是空的，手臂從裡面伸出來。rise = 手舉起來多少 0～1
 */
function sleeve(S, m, sh, el, cf, D, rise, w, s) {
  const len = Math.hypot(cf[0] - el[0], cf[1] - el[1], cf[2] - el[2]), U = [el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]], ul = Math.hypot(...U), g = [-D[0] * -D[1], -1 + D[1] * D[1], -D[2] * -D[1]], gl = Math.hypot(...g), G = gl > 1e-4 ? g.map((v) => v / gl) : [0, -1, 0], sd = [D[1] * G[2] - D[2] * G[1], D[2] * G[0] - D[0] * G[2], D[0] * G[1] - D[1] * G[0]];
  const hx = norm3([sh[0] - el[0], 0, (sh[2] - el[2]) * 0.4 + 1e-4]), hz = [-hx[2], 0, hx[0]], hangL = 0.4 * rise, c = [el[0] * 0.75 + sh[0] * 0.25, el[1] - 0.08 * rise, el[2] * 0.75 + sh[2] * 0.25];
  // 先用粗的範圍擋掉離得遠的（離多遠只會估少、不會估多）：上臂、手肘以下、垂下來的那一片
  const far1 = (p, a, v, l2, r) => { const x = p[0] - a[0], y = p[1] - a[1], z = p[2] - a[2], k = clamp((x * v[0] + y * v[1] + z * v[2]) / l2); return Math.hypot(x - v[0] * k, y - v[1] * k, z - v[2] * k) - r; }, V = [cf[0] - el[0], cf[1] - el[1], cf[2] - el[2]], wide = 0.135 + 0.33 * gl * (1 - rise * 0.8), HV = [0, -hangL, 0];
  const rough = (x, y, z) => { const p = [x + c[0], y + c[1], z + c[2]]; let d = Math.min(far1(p, sh, U, ul * ul, 0.095), far1(p, el, V, len * len, wide)); if (rise > 0.05) d = Math.min(d, far1(p, el, HV, hangL * hangL, 0.24)); return d; };
  const reach = (p, r) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) + r, Bs = Math.max(reach(sh, 0.1), reach(el, 0.1), reach(cf, wide), rise > 0.05 ? reach([el[0], el[1] - hangL, el[2]], 0.24) : 0);
  // 回傳 [離多遠, 是不是在袖口裡面, 褶子, 是不是布邊]
  const at = (x, y, z) => {
    const p = [x + c[0], y + c[1], z + c[2]], u = [p[0] - sh[0], p[1] - sh[1], p[2] - sh[2]], k = clamp((u[0] * U[0] + u[1] * U[1] + u[2] * U[2]) / (ul * ul)), pu = Math.hypot(u[0] - U[0] * k, u[1] - U[1] * k, u[2] - U[2] * k), du = pu - 0.08;
    const q = [p[0] - el[0], p[1] - el[1], p[2] - el[2]], a0 = q[0] * D[0] + q[1] * D[1] + q[2] * D[2], t = clamp(a0 / len), o = [q[0] - D[0] * t * len, q[1] - D[1] * t * len, q[2] - D[2] * t * len], dn = o[0] * G[0] + o[1] * G[1] + o[2] * G[2], sdv = o[0] * sd[0] + o[1] * sd[1] + o[2] * sd[2], ax = o[0] * D[0] + o[1] * D[1] + o[2] * D[2];
    const an = Math.atan2(sdv, dn), fold = Math.sin(an * 7 + s) * 0.6 + Math.sin(an * 12 + 2 + Math.sin(w) * 0.4) * 0.4, r = mix(0.082, 0.112, Math.pow(t, 1.4)) + fold * 0.008 * t, ext = (0.02 + 0.27 * Math.pow(t, 1.2)) * gl * (1 - rise * 0.8) * (1 + 0.12 * tri(an * 2.4)), kk = dn > 0 ? r / (r + ext) : 1; let df = (Math.hypot(dn * kk, sdv, ax) - r) * (dn > 0 ? Math.max(0.42, kk) : 0.9), inn = false; const lip = (a0 / len - 1) * len; if (t > 0.35 && df < -0.011) { inn = true; df = Math.max(df, -(df + 0.011) * 0.9); } df = Math.max(df, lip);
    let d = du, f = 0, e = 0, ins = false; const h = Math.max(0.045 - Math.abs(du - df), 0) / 0.045; if (df < du) { d = df; f = fold * t; ins = inn; e = smooth(0.016, 0.006, -lip) * (inn ? 0 : 1); } d -= ins ? 0 : h * h * 0.045 * 0.25;
    if (rise > 0.05) {      // 從手肘垂下來的那一片
      const Y = el[1] + 0.045 - p[1], v = clamp(Y / (hangL + 0.045)), mx = q[0] * hx[0] + q[2] * hx[2] - 0.055 * v, mz = q[0] * hz[0] + q[2] * hz[2] - 0.006, wx = mix(0.078, 0.135, Math.pow(v, 0.8)), wz = mix(0.078, 0.062, v), b = Math.atan2(mx / wx, mz / wz), pl = Math.sin(b * 5 + 0.6 + Math.sin(w + v * 2) * 0.25) * 0.6 + Math.sin(b * 9 + 2) * 0.4, rr = Math.hypot(mx / wx, mz / wz), dd = (rr - 1 - pl * 0.17 * v) * Math.min(wx, wz) * 0.8, hem = hangL * (1 - 0.26 * tri(b * 1.6 + 0.3) * (0.5 + 0.5 * hash(Math.floor(b * 1.6 + 0.3), 7))), dl = Math.max(dd, Y - hem - 0.045, -Y); const h2 = Math.max(0.05 - Math.abs(d - dl), 0) / 0.05; if (dl < d) { d = dl; f = pl * v; ins = false; e = smooth(0.02, 0.008, hem + 0.045 - Y); } d -= ins ? 0 : h2 * h2 * 0.05 * 0.25;
    }
    return [d, ins, f, e];
  };
  const o = S.sdf(new T(null, c), (x, y, z) => { const q = rough(x, y, z); return q > 0.05 ? q : at(x, y, z)[0]; }, Bs, m, 0.62); o.fold = (x, y, z) => { const r = at(x, y, z); return [r[2], r[1], r[3]]; };
}
// 枯骨的手：掌骨、三節指骨、指尖是尖的。F 的 y = 手指往哪裡、z = 掌心朝哪裡；curl 每一節彎幾度、spread 張開
function hand(S, F, s, H, m) {
  const k = (H.size || 1) * 1.42, sp = H.spread === undefined ? 1 : H.spread, cu = H.curl === undefined ? 22 : H.curl; S.group(0.006); for (let i = 0; i < 4; i++) S.ell(F.at([(i - 1.5) * 0.011 * k, 0.012 * k, 0]), [0.0095 * k, 0.0115 * k, 0.01 * k], m);
  const fin = [[-0.027, 0.074, -13, 1], [-0.0095, 0.082, -4, 1.12], [0.0095, 0.08, 5, 1.06], [0.026, 0.07, 14, 0.86]];
  for (let i = 0; i < 4; i++) { const [x, y, a, l] = fin[i], c = cu * (1 + 0.16 * Math.sin(i * 2.3 + (H.ph || 0))); let f = F.at([x * 0.45 * k, 0.018 * k, 0]), t = F.p([x * k * (0.8 + 0.2 * sp), y * k, 0]); S.cone(f.t, t, 0.0062 * k, 0.0072 * k, m); let q = F.at([x * k * (0.8 + 0.2 * sp), y * k, 0], 0, 0, -a * sp); for (let j = 0; j < 3; j++) { q = q.at([0, 0, 0], c, 0, 0); const L = [0.046, 0.032, 0.028][j] * l * k, e = q.p([0, L, 0]); S.ell(new T(null, q.t), [0.0088 * k * (1 - j * 0.1), 0.0088 * k * (1 - j * 0.1), 0.0088 * k * (1 - j * 0.1)], m); S.cone(q.t, e, 0.0064 * k * (1 - j * 0.12), (j === 2 ? 0.0018 : 0.0056) * k, m); q = new T(q.R, e); } }
  { let q = F.at([-s * -0.018 * k, 0.018 * k, 0.004 * k], 0, 0, s * -(28 + 30 * sp)); for (let j = 0; j < 3; j++) { if (j) q = q.at([0, 0, 0], cu * 0.7, 0, s * 8); const L = [0.046, 0.034, 0.028][j] * k, e = q.p([0, L, 0]); S.cone(q.t, e, 0.0072 * k, (j === 2 ? 0.0018 : 0.006) * k, m); S.ell(new T(null, e), j === 2 ? [0.002, 0.002, 0.002] : [0.0086 * k, 0.0086 * k, 0.0086 * k], m); q = new T(q.R, e); } }
}
module.exports.glyph = glyph; module.exports.robeR = robeR; module.exports.hash = hash;
