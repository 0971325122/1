'use strict';
/*
 * 杜拉罕的立體身體（只在製作時用）：夢魘馬＋無頭騎士。照對戰中的樣子：沒有頭，頸部的鐵領像一只破掉的杯子、裡面是幽藍的火；殘破帶刺的肩甲、撕成一條一條的披風、纏滿荊棘的大劍；黑馬，鬃毛和尾巴是火、眼睛發藍光。
 * 單位是公尺：馬肩高 1.68，騎士的鐵領大約 2.85。馬頭朝 +z；馬的右邊（大劍那一邊）在畫面左邊（-x）。
 * 馬的骨架照真的馬：前腿的「膝蓋」往前彎，後腿的飛節往後彎，蹄子上面一小節斜的是繫部。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, norm3, knee, n3, fbm, tex, smooth, mix, clamp } = E, TAU = Math.PI * 2;

function iron(seed) { return (x, y, z) => { const a = fbm(x * 6 + seed, y * 6, z * 6), r = smooth(0.52, 0.68, fbm(x * 3 + seed * 3, y * 3 + 4, z * 3)), s = Math.pow(n3(x * 40 + y * 17, y * 9 - x * 11, z * 19 + seed), 9); tex(a * 0.7 + r * n3(x * 30, y * 30, z * 30) * 0.7 - s * 0.9, 0.78 + a * 0.4 - r * 0.32 + s * 0.35); }; }
function hide(x, y, z) { const h = n3(x * 60, y * 22, z * 60), m = fbm(x * 5 + 2, y * 5, z * 5); tex(h * 0.35 + m * 0.9, 0.78 + m * 0.36 + h * 0.12); }

/*
 * P = { root [x, y, z], yaw, pitch 馬身抬幾度（人立）, bob 身體上下, roll 左右晃,
 *       hoof [左前, 右前, 左後, 右後] 蹄腕的位置（馬的座標，y = 離地）, flex [四隻] 蹄子往後翻幾度, air 前腳懸空（人立）,
 *       neck 脖子往下壓幾度（0 = 平常）, head 頭再低幾度, hyaw 頭轉哪邊, nose 噴氣 0～1,
 *       lean 騎士往前傾, twist, breath, hand { p 右手（胸口座標）, d 劍往哪指（世界座標）, roll }, hung 劍掛在馬鞍旁邊 0～1, wind 披風 0～1 一輪, blow 披風往後飄多高 }
 */
module.exports = function body(P) {
  const S = new Scene(), info = {};
  const COAT = S.mat({ a: 0.13, s: 0.42, p: 9, tex: hide, b: 0.011 }), LEGM = S.mat({ a: 0.1, s: 0.24, p: 10, tex: hide, b: 0.01 }), HOOF = S.mat({ a: 0.16, s: 0.5, p: 16, tex: iron(12), b: 0.01 }), EYE = S.mat({ em: 0.9 }), PIT = S.mat({ a: 0.012 });
  const IRON = S.mat({ a: 0.24, s: 0.6, p: 15, tex: iron(1), b: 0.016 }), DARK = S.mat({ a: 0.11, s: 0.22, p: 10, tex: iron(5), b: 0.014 }), EDGE = S.mat({ a: 0.36, s: 0.9, p: 20, tex: iron(7), b: 0.01 }), STRAP = S.mat({ a: 0.13, s: 0.25, p: 12, tex: (x, y, z) => { const k = n3(x * 40, y * 40, z * 40); tex(k * 0.5, 0.8 + k * 0.3); }, b: 0.01 });
  const CAPE = S.mat({ a: 0.12, s: 0.05, p: 6, b: 0.012, tex: (x, y, z) => { const w = Math.sin(x * 130) * Math.sin(y * 130) * 0.3 + n3(x * 9, y * 3, 2); tex(w, 0.75 + n3(x * 9, y * 3, 2) * 0.5); } }), THORN = S.mat({ a: 0.17, s: 0.2, p: 10, tex: (x, y, z) => { const k = n3(x * 60, y * 60, z * 60); tex(k, 0.7 + k * 0.6); }, b: 0.012 });
  const CHEST = S.mat({ a: 0.24, s: 0.6, p: 15, b: 0.016, tex: (x, y, z, q) => {                  // 左胸一道裂痕，裡面透出藍光
    iron(1)(x, y, z); if (z < 0.05) return; const u = y - 0.02, c = 0.12 + Math.sin(u * 23) * 0.022 + Math.sin(u * 51 + 1) * 0.011, w = 0.0055 * smooth(-0.2, -0.06, u) * smooth(0.21, 0.08, u), b2 = Math.abs((x - 0.12) - (u - 0.03) * 0.9 - 0.012) < 0.0045 && u > 0.03 && u < 0.11, b3 = Math.abs((x - 0.125) + (u + 0.04) * 0.8) < 0.004 && u < -0.03 && u > -0.1; if (Math.abs(x - c) < w || b2 || b3) { const k = P.glow === undefined ? 1 : P.glow; tex(-0.6, 0.3, 0.42 * k); } } });

  // ================================================================ 馬
  const root = new T(null, P.root).at([0, P.bob || 0, 0], 0, P.yaw || 0, P.roll || 0), HP = [0, 1.18, -0.62], B = root.at(HP, P.pitch || 0, 0, 0).at([-HP[0], -HP[1], -HP[2]]), g = (x, y, z) => B.p([x, y, z]), GR = new T(null, P.root).at([0, 0, 0], 0, P.yaw || 0, 0);
  S.group(0.13);
  S.ell(B.at([0, 1.27, -0.12], 3), [0.325, 0.36, 0.68], COAT); S.ell(B.at([0, 1.26, 0.36]), [0.285, 0.385, 0.36], COAT); S.ell(B.at([0, 1.39, -0.64], 8), [0.3, 0.3, 0.4], COAT); S.ell(B.at([0, 1.57, 0.2], 6), [0.09, 0.11, 0.34], COAT);
  for (const s of [1, -1]) { S.ell(B.at([s * 0.2, 1.33, 0.44], -24), [0.115, 0.34, 0.17], COAT); S.ell(B.at([s * 0.11, 1.14, 0.62], 8, s * 12), [0.135, 0.2, 0.15], COAT); S.ell(B.at([s * 0.2, 1.2, -0.68], 14), [0.145, 0.36, 0.27], COAT); }
  // 四條腿。前腿：肘 → 腕（往前彎）→ 球節 → 繫 → 蹄；後腿：股 → 膝 → 飛節（往後彎）→ 球節 → 繫 → 蹄
  const legs = [[1, 0], [-1, 0], [1, 1], [-1, 1]]; info.hoof = [];
  legs.forEach(([s, hind], i) => {
    const h = P.hoof[i], fl = (P.flex && P.flex[i]) || 0, front = !hind, F = front && P.air ? B.p([h[0], h[1], h[2]]) : GR.p([h[0], h[1] + 0.0, h[2]]); F[1] = Math.max(F[1], P.root[1] + 0.2 + 0.034 * Math.min(1, fl / 26));
    const M = front && P.air ? B : GR; let a;
    if (front) {
      const zz = P.air ? 0 : (h[2] - 0.46) * 0.42, el = g(s * 0.215, 1.0 + Math.abs(zz) * 0.05, 0.42 + zz), up = [0, 0, 1], k = knee(el, F, 0.46, 0.38, P.air ? add3(B.p(up), B.p([0, 0, 0]), -1) : add3(GR.p(up), GR.p([0, 0, 0]), -1)); a = k;
      S.group(0.13); S.cone(g(s * 0.205, 1.2, 0.42 + zz * 0.5), el, 0.13, 0.112, COAT); S.group(0.05); S.cone(el, lerp3(el, k, 0.5), 0.112, 0.082, COAT); S.cone(lerp3(el, k, 0.5), k, 0.082, 0.056, COAT); S.ell(new T(M.R, k), [0.062, 0.075, 0.066], LEGM); S.cone(k, F, 0.047, 0.04, LEGM);
    } else {
      const hp = g(s * 0.19, 1.28, -0.62), back = clamp(((h[2] + 0.82) * 0.5 + 0.12)), hk = add3(F, norm3(add3(GR.p([0, 1, -0.16 + (P.hockz ? P.hockz[i - 2] : 0) + back * 0.1]), GR.p([0, 0, 0]), -1)), 0.44), st = knee(hp, hk, 0.42, 0.46, add3(GR.p([s * 0.1, 0, 1]), GR.p([0, 0, 0]), -1)); a = hk;
      S.group(0.13); S.cone(hp, st, 0.2, 0.15, COAT); S.group(0.06); S.cone(st, lerp3(st, hk, 0.55), 0.145, 0.085, COAT); S.cone(lerp3(st, hk, 0.55), hk, 0.085, 0.055, COAT); S.ell(new T(M.R, add3(hk, GR.R.slice ? [-GR.R[2] * 0.03, 0.02, -GR.R[8] * 0.03] : [0, 0, 0])), [0.055, 0.085, 0.07], LEGM); S.cone(hk, F, 0.052, 0.043, LEGM);
    }
    // 球節、斜的繫部、平底的蹄（踩在地上的時候蹄底是平的，抬起來才跟著往後翻）
    const fw = norm3(add3(M.p([0, 0, 1]), M.p([0, 0, 0]), -1)), r = fl * Math.PI / 180, d = norm3([fw[0] * (0.72 - r * 1.3), -0.8, fw[2] * (0.72 - r * 1.3)]), pa = add3(F, d, 0.12), up = clamp(Math.max(fl / 24, (F[1] - P.root[1] - 0.21) / 0.1)), ax = norm3(lerp3([fw[0] * 0.22, -1, fw[2] * 0.22], d, up)), sole = add3(pa, ax, 0.103);
    S.group(0.04); S.ell(new T(M.R, F), [0.052, 0.055, 0.056], LEGM); S.cone(F, pa, 0.043, 0.05, LEGM); for (let j = 0; j < 3; j++) S.cone(add3(F, d, 0.02), add3(add3(F, d, 0.1), [fw[0] * -0.07 + (j - 1) * 0.03, 0.0, fw[2] * -0.07]), 0.03, 0.012, LEGM);      // 蹄上的長毛
    { const y = [-ax[0], -ax[1], -ax[2]], k = fw[0] * y[0] + fw[1] * y[1] + fw[2] * y[2], z = norm3([fw[0] - y[0] * k, fw[1] - y[1] * k, fw[2] - y[2] * k]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; S.group(0); S.sdf(new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], lerp3(pa, sole, 0.5)), (X, Y, Z) => { const t = clamp(0.5 - Y / 0.103), rr = Math.hypot(X, Z - t * 0.012) - (0.058 + 0.024 * t) + 0.012, v = Math.abs(Y) - 0.0515 + 0.012, A = Math.max(rr, 0), C = Math.max(v, 0); return Math.hypot(A, C) + Math.min(0, Math.max(rr, v)) - 0.012; }, 0.13, HOOF, 0.8); info.hoof[i] = sole; }
  });
  // 脖子：上緣（鬃毛那條線）和下緣兩根管子，中間填滿；頭從頂點往下掛
  const nk = B.at([0, 1.44, 0.42], P.neck || 0, (P.hyaw || 0) * 0.35, 0), N = (y, z, x) => nk.p([x || 0, y, z]), poll = [0.72, 0.6];
  S.group(0.12); S.cone(N(0.14, -0.2), N(0.5, 0.26), 0.12, 0.1, COAT); S.cone(N(0.5, 0.26), N(poll[0], poll[1] - 0.06), 0.1, 0.082, COAT); S.cone(N(-0.16, 0.2), N(0.22, 0.4), 0.19, 0.135, COAT); S.cone(N(0.22, 0.4), N(0.5, 0.58), 0.135, 0.095, COAT); S.cone(N(0.0, 0.0), N(0.34, 0.32), 0.2, 0.12, COAT);
  for (const s of [1, -1]) S.cone(N(-0.02, 0.22, s * 0.08), N(0.52, 0.56, s * 0.04), 0.085, 0.045, COAT);
  const HD = nk.at([0, poll[0] - 0.03, poll[1] + 0.0], 46 + (P.head || 0) - (P.neck || 0) * 0.55, (P.hyaw || 0) * 0.65, 0), hp = (x, y, z) => HD.p([x, y, z]);      // 頭的座標：+z 往鼻子、+y 往額頭
  S.group(0.05); S.cone(hp(0, -0.02, 0.05), hp(0, 0.0, 0.3), 0.105, 0.086, COAT); S.cone(hp(0, 0.0, 0.3), hp(0, -0.02, 0.56), 0.084, 0.062, COAT); S.ell(HD.at([0, -0.03, 0.6], 10), [0.068, 0.062, 0.075], COAT); S.cone(hp(0, -0.1, 0.18), hp(0, -0.085, 0.52), 0.06, 0.04, COAT); S.ell(HD.at([0, -0.095, 0.55]), [0.045, 0.035, 0.05], COAT);
  for (const s of [1, -1]) {
    S.ell(HD.at([s * 0.055, -0.08, 0.13]), [0.05, 0.105, 0.125], COAT); S.ell(HD.at([s * 0.075, 0.045, 0.15], 0, 0, s * -20), [0.038, 0.03, 0.06], COAT); S.cone(hp(s * 0.045, 0.02, 0.24), hp(s * 0.045, -0.02, 0.44), 0.03, 0.02, COAT);      // 頰、眉骨、鼻梁兩側
    S.ell(HD.at([s * 0.045, 0.0, 0.635], 20, s * 30), [0.03, 0.026, 0.034], COAT);
    S.group(0.03); const e0 = hp(s * 0.055, 0.075, -0.02), e1 = hp(s * 0.082, 0.17 , -0.035 - (P.ear || 0) * 0.05), e2 = hp(s * 0.066, 0.245, -0.02 - (P.ear || 0) * 0.11); S.cone(e0, e1, 0.034, 0.036, COAT); S.cone(e1, e2, 0.036, 0.005, COAT); S.group(0.05);
  }
  S.group(0); for (const s of [1, -1]) { S.ell(HD.at([s * 0.056, -0.004, 0.655], 20, s * 40), [0.014, 0.019, 0.02], PIT); S.ell(HD.at([s * 0.1, 0.018, 0.158], 0, s * 20, s * -24), [0.02, 0.0165, 0.032], EYE); }
  // 轡頭、韁繩
  S.group(0.01); const ring = (z, r, y) => { for (let j = 0; j < 10; j++) { const a = j / 10 * TAU, b = (j + 1) / 10 * TAU, q = (t) => hp(Math.cos(t) * r[0], y + Math.sin(t) * r[1], z); S.cone(q(a), q(b), 0.011, 0.011, STRAP); } }; ring(0.42, [0.085, 0.1], -0.035); ring(0.02, [0.112, 0.135], -0.025);
  for (const s of [1, -1]) S.cone(hp(s * 0.112, -0.03, 0.03), hp(s * 0.086, -0.06, 0.42), 0.0095, 0.0095, STRAP); for (const s of [1, -1]) S.ell(HD.at([s * 0.088, -0.075, 0.44]), [0.02, 0.028, 0.028], EDGE);
  // 鬃毛和尾巴的根（火在外面畫）
  info.mane = Array.from({ length: 13 }, (_, i) => i / 12).map((k) => { const p = k < 0.55 ? lerp3([0, 0.25, -0.24], [0, 0.6, 0.2], k / 0.55) : lerp3([0, 0.6, 0.2], [0, poll[0] + 0.07, poll[1] - 0.06], (k - 0.55) / 0.45); return nk.p(p); }); info.forelock = hp(0, 0.1, 0.04); info.dock = g(0, 1.5, -1.02); info.tail = Array.from({ length: 16 }, (_, i) => { const k = i / 15, b = 0.03 + 0.26 * Math.sin(k * 1.8), x = Math.sin((P.wind || 0) * TAU + k * 4) * 0.035 * k - 0.05 * k, d = GR.p([x, 0, -b]), o = GR.p([0, 0, 0]); return add3(add3(info.dock, add3(d, o, -1)), [0, -0.02 - k * 0.7, 0]); }); info.eyes = [1, -1].map((s) => hp(s * 0.112, 0.018, 0.165)); info.nose = [1, -1].map((s) => hp(s * 0.066, -0.01, 0.69)); info.headZ = norm3(add3(hp(0, 0, 1), hp(0, 0, 0), -1));
  S.group(0.04); S.cone(g(0, 1.5, -0.96), g(0, 1.42, -1.1), 0.05, 0.03, COAT);
  // 胸帶、鞍、墊子
  const HB = [[[0, 1.27, -0.12], [0.325, 0.36, 0.68]], [[0, 1.26, 0.36], [0.285, 0.385, 0.36]], [[0.2, 1.33, 0.44], [0.115, 0.34, 0.17]], [[-0.2, 1.33, 0.44], [0.115, 0.34, 0.17]], [[0.11, 1.14, 0.62], [0.135, 0.2, 0.15]], [[-0.11, 1.14, 0.62], [0.135, 0.2, 0.15]]], NB = (() => { const a = (P.neck || 0) * Math.PI / 180, c = Math.cos(a), q = Math.sin(a); return [[0, 1.44 - 0.16 * c - 0.2 * q, 0.42 - 0.16 * q + 0.2 * c], [0.245, 0.245, 0.245]]; })(), out = (p) => Math.min(...[...HB, NB].map(([c, r]) => (Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]) - 1) * Math.min(...r)));
  const band = Array.from({ length: 19 }, (_, j) => { const a = (j / 18 - 0.5) * Math.PI * 1.1, n = [Math.sin(a), 0, Math.cos(a)]; let k = 0.2; while (k < 1.2 && out([n[0] * k * 0.8, 1.3 - n[2] * 0.1, 0.25 + n[2] * k]) < 0.034) k += 0.01; return g(n[0] * k * 0.8, 1.3 - n[2] * 0.1, 0.25 + n[2] * k); });      // 胸帶貼著馬的胸口繞過去
  S.group(0.02); for (let j = 0; j < 18; j++) S.cone(band[j], band[j + 1], 0.024, 0.024, STRAP); S.ell(new T(B.R, band[9]).at([0, 0, 0.018]), [0.05, 0.055, 0.022], EDGE);
  S.group(0.03); S.box(B.at([0, 1.63, -0.12]), [0.2, 0.05, 0.3], 0.045, STRAP, 0); S.ell(B.at([0, 1.72, 0.16], -20), [0.17, 0.1, 0.05], DARK); S.ell(B.at([0, 1.74, -0.42], 20), [0.21, 0.13, 0.05], DARK);
  for (const s of [1, -1]) S.box(B.at([s * 0.31, 1.36, -0.12], 0, 0, s * 9), [0.02, 0.27, 0.26], 0.018, CAPE);

  // ================================================================ 騎士
  const br = P.breath || 0, pel = B.at([0, 1.82, -0.13], -(P.pitch || 0) * 0.72, 0, 0), chest = pel.at([0, 0.5, 0.02], (P.lean || 0) - br * 1.4, P.twist || 0, P.sway || 0);
  S.group(0.05); S.ell(pel.at([0, 0.02, 0]), [0.19, 0.14, 0.165], DARK); S.cone(pel.p([0, 0.05, -0.01]), chest.p([0, -0.12, -0.01]), 0.135, 0.15, DARK);
  for (const s of [1, -1]) {      // 腿：大腿甲、尖的護膝、脛甲、鐵靴、馬鐙
    const hip = pel.p([s * 0.14, -0.02, 0.02]), kn = g(s * 0.44, 1.5, 0.27), an = g(s * 0.43, 1.03, 0.15), fw = add3(g(0, 0, 1), g(0, 0, 0), -1);
    S.group(0.04); S.cone(hip, kn, 0.1, 0.092, IRON); S.cone(kn, an, 0.092, 0.066, IRON); S.group(0.02); S.ell(new T(B.R, kn), [0.112, 0.112, 0.112], IRON); S.cone(add3(kn, fw, 0.06), add3(add3(kn, fw, 0.2), [s * 0.04, 0.09, 0]), 0.052, 0.006, EDGE);
    S.group(0.03); S.cone(add3(an, [0, -0.05, 0]), add3(add3(an, fw, 0.17), [0, -0.07, 0]), 0.06, 0.042, DARK); S.cone(add3(add3(an, fw, 0.17), [0, -0.07, 0]), add3(add3(an, fw, 0.27), [0, -0.05, 0]), 0.042, 0.008, EDGE);
    S.group(0.01); S.cone(add3(an, [s * 0.075, 0.12, 0.02]), add3(an, [s * 0.07, -0.12, 0.05]), 0.01, 0.01, STRAP); S.cone(add3(an, [s * 0.07, -0.12, 0.05]), add3(an, [s * -0.06, -0.12, 0.05]), 0.013, 0.013, EDGE);
    S.group(0); for (let j = 0; j < 3; j++) S.ell(new T(B.R, lerp3(hip, kn, 0.08 + j * 0.2)).at([s * 0.012, 0.012, 0.0], -38, s * 24, s * 40), [0.162 - j * 0.008, 0.15, 0.17 - j * 0.008], IRON, -0.03);
  }
  // 軀幹：收腰的胸甲、中間一道稜、腹甲一片一片
  S.group(0.02); for (let j = 0; j < 4; j++) S.ell(chest.at([0, -0.135 - j * 0.085, 0.01]), [0.228 - j * 0.01, 0.13, 0.2 - j * 0.006], IRON, 0.0);
  S.group(0.05); S.ell(chest.at([0, 0.06, 0.01], -6), [0.285 + br * 0.006, 0.245, 0.215 + br * 0.01], CHEST); S.ell(chest.at([0, 0.2, -0.02]), [0.27, 0.12, 0.17], CHEST); S.group(0.015); S.cone(chest.p([0, 0.2, 0.185]), chest.p([0, -0.1, 0.222]), 0.018, 0.02, EDGE);
  // 肩甲：三片像翅膀一樣往外、往上翹的尖甲，內側立著兩根刺
  const arms = {};
  for (const s of [1, -1]) {
    const J = chest.at([s * 0.31, 0.19 + br * 0.007, 0], 0, 0, s * -4); arms[s] = J;
    S.group(0.012);
    for (let j = 2; j >= 0; j--) { const q = J.at([s * (0.07 + j * 0.012), 0.0 - j * 0.075, 0], 0, 0, s * (-24 - j * 13)); S.ell(q, [0.215 - j * 0.02, 0.15, 0.2 - j * 0.014], IRON, -0.005); const L = 0.2 - j * 0.03; for (const z of [0.075, -0.05]) { S.cone(q.p([s * 0.15, 0.03, z]), q.p([s * (0.16 + L * 0.55), 0.045, z * 0.8]), 0.05, 0.032, IRON); S.cone(q.p([s * (0.16 + L * 0.55), 0.045, z * 0.8]), q.p([s * (0.17 + L), 0.1, z * 0.6]), 0.032, 0.004, EDGE); } }
    S.cone(J.p([s * -0.06, 0.1, 0.02]), J.p([s * -0.03, 0.29, -0.01]), 0.036, 0.004, IRON); S.cone(J.p([s * 0.05, 0.11, 0.0]), J.p([s * 0.12, 0.27, -0.03]), 0.034, 0.004, IRON);
  }
  // 鐵領：破掉的杯子，上緣一圈尖齒，裡面是空的——頭本來在的地方只有火
  const NK = chest.at([0, 0.27, 0.0], 5); info.neck = NK.p([0, 0.05, 0]); info.neckUp = norm3(add3(NK.p([0, 1, 0]), NK.p([0, 0, 0]), -1));
  S.group(0); S.sdf(NK, (x, y, z) => { const r = Math.hypot(x, z * 1.08), a = Math.atan2(x, z), R = 0.122 + y * 0.42, q = (a / TAU * 11 + 40.5) % 1, i = Math.floor(a / TAU * 11 + 40.5), top = 0.07 + (0.055 + 0.03 * Math.sin(i * 2.4)) * (1 - Math.abs(q * 2 - 1)) - 0.02 * Math.cos(a), sh = Math.abs(r - R) - 0.013; return Math.max(sh, y - top, -0.09 - y); }, 0.34, EDGE, 0.6); S.ell(NK.at([0, -0.02, 0]), [0.12, 0.07, 0.115], PIT);
  // ---- 大劍：寬刃、血槽、缺口，荊棘繞著劍身往上爬
  const up3 = P.hand.d, D = norm3(up3), HAND = P.hand.world ? P.hand.world : chest.p(P.hand.p), HA = add3(HAND, D, P.hand.on || 0), LB = 1.66 * (P.hand.len || 1), WB = 0.104, hx0 = P.hand.side || [1, 0, 0], k0 = hx0[0] * D[0] + hx0[1] * D[1] + hx0[2] * D[2], hx = norm3([hx0[0] - D[0] * k0, hx0[1] - D[1] * k0, hx0[2] - D[2] * k0]), hz = [hx[1] * D[2] - hx[2] * D[1], hx[2] * D[0] - hx[0] * D[2], hx[0] * D[1] - hx[1] * D[0]], SW = new T([hx[0], D[0], hz[0], hx[1], D[1], hz[1], hx[2], D[2], hz[2]], HA);      // y 往劍尖、x 是刃的左右
  const STEEL = S.mat({ a: 0.48, s: 1.15, p: 13, b: 0.008, tex: (x, y, z) => { const a = fbm(x * 9, y * 5, z * 9), yy = y + LB / 2, f = Math.abs(x) < 0.022 && yy < LB * 0.78 ? 1 : 0, w = WB * (1 - 0.16 * yy / LB) * (yy > LB - 0.36 ? 1 - Math.pow((yy - LB + 0.36) / 0.36, 1.15) : 1), ed = smooth(0.03, 0.012, w - Math.abs(x)), s = Math.pow(n3(x * 60 + y * 9, y * 30, 3), 8), ru = f && ((yy * 9.5) % 1) < 0.62 && n3(Math.floor(yy * 9.5) * 3.1 + Math.round(x * 90), Math.round(yy * 95) * 0.9, 5) > 0.56 ? 1 : 0; tex(-f * 1.2 + a * 0.5 - s, (0.72 + a * 0.3 + ed * 0.5 - f * 0.5 - s * 0.3), ru ? 0.3 * (P.rune === undefined ? 0.6 : P.rune) : 0); } });
  S.group(0); S.sdf(SW.at([0, 0.19 + LB / 2, 0]), (x, y, z) => { const yy = y + LB / 2, w = WB * (1 - 0.16 * yy / LB) * (yy > LB - 0.36 ? 1 - Math.pow(clamp((yy - LB + 0.36) / 0.36), 1.15) : 1) - 0.026 * smooth(0.72, 0.9, n3(yy * 11, x > 0 ? 3 : 7, 1)) * smooth(LB, LB - 0.3, yy), t = 0.019 * (1 - 0.75 * smooth(w * 0.55, w, Math.abs(x))) + 0.002; return Math.max((Math.abs(x) - w) * 0.8, Math.abs(z) - t, -yy, yy - LB); }, LB * 0.52, STEEL, 0.62);
  S.group(0.015); S.cone(SW.p([0, -0.24, 0]), SW.p([0, 0.17, 0]), 0.021, 0.023, STRAP); S.ell(SW.at([0, -0.27, 0]), [0.042, 0.05, 0.036], EDGE); S.cone(SW.p([-0.05, 0.18, 0]), SW.p([-0.23, 0.25, 0]), 0.036, 0.012, EDGE); S.cone(SW.p([0.05, 0.18, 0]), SW.p([0.23, 0.25, 0]), 0.036, 0.012, EDGE); S.ell(SW.at([0, 0.19, 0]), [0.075, 0.055, 0.045], EDGE);
  { const vine = (t) => { const a = t * TAU * 3.1 + 0.6, r = 1 - t * 0.35; return SW.p([Math.cos(a) * (WB + 0.022) * r, 0.24 + t * 1.24 * (P.hand.len || 1), Math.sin(a) * 0.048]); }; S.group(0.008); const M = 34; for (let j = 0; j < M; j++) { const a = vine(j / M), b = vine((j + 1) / M); S.cone(a, b, 0.0155 - j / M * 0.005, 0.0155 - (j + 1) / M * 0.005, THORN); if (j % 2 === 0) { const ax = SW.p([0, 0.24 + j / M * 1.24 * (P.hand.len || 1), 0]), o = norm3(add3(a, ax, -1)); S.cone(a, add3(add3(a, o, 0.062), D, j % 4 ? 0.024 : -0.02), 0.014, 0.002, THORN); } } }
  // ---- 手臂：右手握劍（或按著掛在馬鞍旁的劍柄），左手拉韁繩
  const lh = P.left ? chest.p(P.left) : g(0.12, 1.98, 0.36);
  for (const s of [1, -1]) {
    const a = arms[s].p([s * 0.05, -0.07, 0]); let h = s > 0 ? lh : HAND; const el = knee(a, h, 0.36, 0.34, (P.pole && s < 0) ? P.pole : add3(chest.p([s * 0.9, -0.6, -0.55]), chest.p([0, 0, 0]), -1));
    if (s < 0) { const v = add3(el, h, -1), k = v[0] * D[0] + v[1] * D[1] + v[2] * D[2], n = norm3(add3(v, D, -k)), c = Math.max(0, -k / E.len3(v)); h = add3(h, n, 0.072 + 0.088 * smooth(0.2, 0.8, c)); }      // 手腕在劍柄旁邊，劍柄的尾端才不會插進前臂
    S.group(0.03); S.cone(a, el, 0.082, 0.066, DARK); S.cone(el, h, 0.078, 0.056, IRON); S.group(0.015); S.ell(new T(null, el), [0.082, 0.082, 0.082], IRON); const o = norm3(add3(el, lerp3(a, h, 0.5), -1)); S.cone(el, add3(el, o, 0.19), 0.05, 0.004, EDGE); const c = lerp3(el, h, 0.72); S.ell(new T(null, c), [0.078, 0.078, 0.078], IRON);
    S.group(0.02); if (s < 0) { const on = P.hand.on || 0, HF = SW.at([0, -on, 0]), w = HF.at([0, 0, 0]), m = add3(h, HF.t, -1); S.cone(add3(HF.t, m, 0.25), h, 0.046, 0.052, IRON); S.box(w, [0.046, 0.056, 0.05], 0.024, IRON); for (let j = 0; j < 4; j++) S.cone(SW.p([-0.045, -on - 0.042 + j * 0.028, 0.03]), SW.p([0.045, -on - 0.042 + j * 0.028, 0.046]), 0.018, 0.015, IRON); }
    else { S.ell(new T(chest.R, h), [0.055, 0.05, 0.06], IRON); for (let j = 0; j < 4; j++) S.cone(add3(h, [-0.03 + j * 0.02, 0.02, 0.03]), add3(h, [-0.03 + j * 0.02, -0.04, 0.055]), 0.016, 0.014, IRON); }
  }
  // 韁繩：從銜鐵沿著脖子外側到手上，碰到脖子就往外繞
  const NECK = [[N(0.14, -0.2), N(0.5, 0.26), 0.12, 0.1], [N(0.5, 0.26), N(poll[0], poll[1] - 0.06), 0.1, 0.082], [N(-0.16, 0.2), N(0.22, 0.4), 0.19, 0.135], [N(0.22, 0.4), N(0.5, 0.58), 0.135, 0.095], [N(0, 0), N(0.34, 0.32), 0.2, 0.12]].concat([1, -1].map((s) => [N(-0.02, 0.22, s * 0.08), N(0.52, 0.56, s * 0.04), 0.085, 0.045]), [[hp(0, -0.02, 0.05), hp(0, 0, 0.3), 0.105, 0.086]]), cap = (p, c) => { const d = add3(c[1], c[0], -1), v = add3(p, c[0], -1), k = clamp((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])); return E.len3(add3(v, d, -k)) - mix(c[2], c[3], k); };
  for (const s of [1, -1]) { const a = hp(s * 0.097, -0.08, 0.44), b = add3(lh, [s * 0.02, -0.02, 0.02]), w = norm3(add3(nk.p([s, 0, 0]), nk.p([0, 0, 0]), -1)), M = 14, pt = []; for (let j = 0; j <= M; j++) { const t = j / M, p = lerp3(a, b, t); p[1] -= Math.sin(t * Math.PI) * 0.06; pt.push(p); }
    const off = pt.map((p, j) => { let o = 0; if (j && j < M) while (o < 0.4 && NECK.some((c) => cap(add3(p, w, o), c) < 0.045)) o += 0.01; return o; }), sm = off.map((o, j) => Math.max(o, ((off[j - 1] || 0) + o + (off[j + 1] || 0)) / 3, (off[j - 1] || 0) * 0.7, (off[j + 1] || 0) * 0.7)); let q = a; for (let j = 1; j <= M; j++) { const p = add3(pt[j], w, j < M ? sm[j] : 0); S.group(0); S.cone(q, p, 0.0105, 0.0105, STRAP); q = p; } }
  // ---- 披風：從肩膀往後垂到馬屁股上，下緣撕成一條一條
  const w = (P.wind || 0) * TAU, CP = chest.at([0, 0.24, -0.12], 32 - (P.blow || 0) * 38 + (P.pitch || 0) * 0.1, 0, 0);
  // 先看布的每一點有沒有碰到馬或騎士，碰到就往後頂開（布搭在馬屁股上，不是穿過去）
  const wide = (v) => 0.3 + v * 0.34, sheet = (x, v) => { const u = x / wide(v), sway = Math.sin(w + v * 4.2) * 0.05 * v + Math.sin(w * 2 + v * 7 + 1) * 0.018 * v; return -0.04 - 0.05 * v + (0.026 + 0.03 * v) * Math.sin(u * 9 + 0.7 + v * 1.4 + Math.sin(w + v * 3) * 0.35) + 0.12 * u * u * (1 - v * 0.4) + sway; };
  const BODY = [[B.at([0, 1.27, -0.12], 3), [0.325, 0.36, 0.68]], [B.at([0, 1.39, -0.64], 8), [0.3, 0.3, 0.4]], [B.at([0.2, 1.2, -0.68], 14), [0.16, 0.36, 0.28]], [B.at([-0.2, 1.2, -0.68], 14), [0.16, 0.36, 0.28]], [B.at([0, 1.74, -0.42], 20), [0.21, 0.13, 0.06]], [B.at([0, 1.4, -0.98]), [0.08, 0.14, 0.14]], [chest.at([0, 0.06, 0.01], -6), [0.285, 0.245, 0.215]], [chest.at([0, 0.2, -0.02]), [0.27, 0.12, 0.17]], [pel, [0.24, 0.2, 0.22]]].concat([1, -1].map((s) => [arms[s].at([s * 0.07, 0, 0], 0, 0, s * -24), [0.215, 0.17, 0.2]]), [1, -1].map((s) => [arms[s].at([s * 0.1, -0.1, 0], 0, 0, s * -44), [0.21, 0.17, 0.19]])).map(([f, r]) => { const R = f.R, t = f.t; return (p) => { const X = p[0] - t[0], Y = p[1] - t[1], Q = p[2] - t[2], a = (R[0] * X + R[3] * Y + R[6] * Q) / r[0], b = (R[1] * X + R[4] * Y + R[7] * Q) / r[1], c = (R[2] * X + R[5] * Y + R[8] * Q) / r[2]; return (Math.sqrt(a * a + b * b + c * c) - 1) * Math.min(r[0], r[1], r[2]); }; });
  const GX = 21, GV = 25, XM = 0.8, VM = 1.55, grid = new Float32Array(GX * GV); for (let j = 0; j < GV; j++) for (let i = 0; i < GX; i++) { const v = j / (GV - 1) * VM, x = (i / (GX - 1) * 2 - 1) * XM; let o = 0; if (v > 0.04) while (o < 0.9 && BODY.some((d) => d(CP.p([x, -v, sheet(x, v) - o])) < 0.04)) o += 0.015; grid[j * GX + i] = o; }
  for (let n = 0; n < 5; n++) { const c = grid.slice(); for (let j = 0; j < GV; j++) for (let i = 0; i < GX; i++) { const at = (a, b) => c[Math.max(0, Math.min(GV - 1, b)) * GX + Math.max(0, Math.min(GX - 1, a))]; grid[j * GX + i] = Math.max(c[j * GX + i], (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1) + c[j * GX + i]) / 5, at(i, j - 1) * 0.94); } }
  const lift = (x, v) => { const a = clamp((x / XM + 1) / 2) * (GX - 1), b = clamp(v / VM) * (GV - 1), i = Math.min(GX - 2, Math.floor(a)), j = Math.min(GV - 2, Math.floor(b)), p = a - i, q = b - j, k = j * GX + i; return (grid[k] * (1 - p) + grid[k + 1] * p) * (1 - q) + (grid[k + GX] * (1 - p) + grid[k + GX + 1] * p) * q; };
  S.group(0); S.sdf(CP, (x, y, z) => {
    const v = -y, W = wide(v), u = x / W, zc = sheet(x, v) - lift(x, v), i = u * 5.5 + 20, c = Math.abs(i - Math.floor(i) - 0.5) * 2, len = 1.32 + 0.16 * Math.sin(Math.floor(i) * 2.7) - 0.36 * Math.pow(c, 1.5), tear = c > 0.8 && v > 0.72 + 0.2 * Math.sin(Math.floor(i + 0.5) * 3.1);
    return Math.max(Math.abs(z - zc) - 0.014, (Math.abs(x) - W) * 0.7, y - 0.03, (v - len) * 0.6, tear ? (c - 0.8) * 0.1 : -1); }, 1.9, CAPE, 0.42);
  info.chest = chest; info.sword = SW; info.tip = SW.p([0, 0.19 + LB, 0]); info.hand = HA; S.info = info; S.root = P.root; return S;
};
