'use strict';
/*
 * 歌利亞的立體身體（只在製作時用）。照對戰中的樣子：黑鐵重甲、方方厚厚的大肩甲、一圈墊高的頸甲、平頂圓桶頭盔只有正面一道細縫，剪影就是一整塊黑鐵；沒有鹿角、沒有盾、沒有鏽，只有刀劍留下的淺痕。大劍幾乎和他等長。
 * 單位是公尺：頭盔頂約 4.7（普通人 1.8）。面向鏡頭（+z），右手（拿劍的那隻）在畫面左邊（-x）。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, norm3, knee, n3, fbm, tex, smooth, mix, clamp } = E;

// 黑鐵：鑄鐵的粗面、一道一道長短不一的刀痕
function iron(seed) { return (x, y, z, q) => {
  const a = fbm(x * 3 + seed, y * 3, z * 3), g = n3(x * 34, y * 34, z * 34 + seed); let s = 0;
  for (const [c, d, k] of [[0.88, 0.47, 0], [0.5, -0.87, 4]]) { const u = x * c + y * d, v = -x * d + y * c; s = Math.max(s, Math.pow(n3(u * 1.9 + seed * 5 + k, v * 24, z * 2 + seed), 15) * smooth(0.68, 0.76, n3(u * 1.3 + k, v * 1.3, seed + 3 + k))); }
  let w = 0; if (q && q.t === 2) { const dx = q.x + q.w - Math.abs(x), dy = q.y + q.w - Math.abs(y), dz = q.z + q.w - Math.abs(z + q.e * x * x), m = Math.max(dx, dy, dz), n = dx + dy + dz - m, lo = Math.min(dx, dy, dz), e = n - lo; w = smooth(0.05, 0.0, e + (n3(x * 9 + seed, y * 9, z * 9) - 0.35) * 0.075); }      // 板子的邊角磨得比較亮，一段有一段沒有
  tex(a * 0.9 + g * 0.14 - s * 5 - w * 0.5, 0.7 + a * 0.46 + g * 0.1 + s * 3 + w * 1.35); }; }
function mail(x, y, z) { const a = Math.atan2(x, z) * 9, k = Math.sin(a + (Math.floor(y * 22) & 1) * Math.PI) * Math.sin(y * 22 * Math.PI); tex(k, 0.7 + k * 0.45); }

/*
 * P = { root, yaw, lean, twist, sway, hip 骨盆多高, breath 0～1, foot [左, 右] 腳踝（相對 root）, toe, head { pitch, yaw, roll }, heat 甲縫和頭盔縫裡的光 0～1,
 *       hand { p 右手（相對 root）, d 劍尖往哪指, side 刃的方向, pole 手肘往哪彎 }, left 左手（相對 root）, two 左手也握在柄上 }
 */
module.exports = function body(P) {
  const S = new Scene(), info = {}, heat = P.heat === undefined ? 0.5 : P.heat, br = P.breath || 0;
  const IRON = S.mat({ a: 0.215, s: 0.5, p: 12, tex: iron(1), b: 0.018 }), PLATE = S.mat({ a: 0.25, s: 0.62, p: 13, tex: iron(4), b: 0.016 }), DARK = S.mat({ a: 0.1, s: 0.15, p: 9, tex: iron(7), b: 0.014 }), EDGE = S.mat({ a: 0.34, s: 0.8, p: 16, tex: iron(9), b: 0.008 }), MAIL = S.mat({ a: 0.12, s: 0.3, p: 12, tex: mail, b: 0.012 }), WRAP = S.mat({ a: 0.16, b: 0.02, tex: (x, y, z) => { const k = Math.sin(y * 46 + Math.atan2(x, z)); tex(k, 0.75 + k * 0.25); } });
  const PIT = S.mat({ a: 0.006 }), CORE = S.mat({ a: 0.05, b: 0.02, tex: (x, y, z) => { const n = fbm(x * 7 + 3, y * 7, z * 7), k = smooth(0.52, 0.72, n); tex(n, 0.7 + n * 0.5, k * (0.12 + 0.5 * heat)); } }), EYE = S.mat({ em: 0.3 + 0.4 * heat });
  const root = new T(null, P.root).at([0, 0, 0], 0, P.yaw || 0, 0), hipY = P.hip || 1.95, pel = root.at([0, hipY, 0], (P.lean || 0) * 0.35, (P.twist || 0) * 0.35, 0), chest = pel.at([0, 1.12, 0.03 + (P.lean || 0) * 0.006], (P.lean || 0) * 0.65 - br * 1.5, (P.twist || 0) * 0.65, P.sway || 0);
  const bolt = (f, x, y, z, r) => S.ell(f.at([x, y, z]), [r || 0.036, r || 0.036, r || 0.036], EDGE);
  // 一塊方方的厚鐵板：外面再鑲一圈亮邊
  const slab = (f, r, rd, m, bend, taper) => { S.box(f, r, rd, m, bend, taper); };

  // 一圈鐵甲：從 a 到 b，兩頭是平的，ra → rb
  const tube = (a, b, ra, rb, m) => { const d = add3(b, a, -1), L = Math.hypot(d[0], d[1], d[2]), y = [d[0] / L, d[1] / L, d[2] / L], h = Math.abs(y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x = norm3([h[1] * y[2] - h[2] * y[1], h[2] * y[0] - h[0] * y[2], h[0] * y[1] - h[1] * y[0]]), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], f = new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], lerp3(a, b, 0.5)), hh = L / 2; S.group(0); S.sdf(f, (X, Y, Z) => { const r = Math.hypot(X, Z), q = r - mix(ra, rb, clamp((Y + hh) / L)) + 0.02, v = Math.abs(Y) - hh + 0.02, A = Math.max(q, 0), B = Math.max(v, 0); return Math.hypot(A, B) + Math.min(0, Math.max(q, v)) - 0.02; }, Math.hypot(hh, Math.max(ra, rb)) + 0.02, m, 0.85); };

  // 沿著 d 往下排的一片甲的座標：y 朝上（跟 d 相反）、z 盡量朝 n
  const facing = (p, d, n) => { const y = norm3([-d[0], -d[1], -d[2]]), k = n[0] * y[0] + n[1] * y[1] + n[2] * y[2], z = norm3([n[0] - y[0] * k, n[1] - y[1] * k, n[2] - y[2] * k]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p); };

  // ---- 腿：大腿、方護膝、脛甲、厚鐵靴
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1, hip = pel.p([s * 0.42, -0.02, 0]), ank = root.p(P.foot[i]), kn = knee(hip, ank, 0.92, 0.86, [s * 0.3, 0, 1]), toe = (P.toe && P.toe[i]) || 0, F0 = root.at(P.foot[i], -toe, s * 14, 0), low = Math.min(...[[0, -0.27, 0.6], [0, -0.27, -0.3]].map((v) => F0.p(v)[1])) - P.root[1], F = new T(F0.R, add3(F0.t, [0, Math.max(0, 0.005 - low), 0])), sh = norm3(add3(kn, ank, -1)), SH = new T([root.R[0], sh[0], root.R[2], root.R[3], sh[1], root.R[5], root.R[6], sh[2], root.R[8]], lerp3(kn, ank, 0.52));
    S.group(0.06); S.cone(hip, kn, 0.38, 0.29, MAIL); S.cone(kn, ank, 0.29, 0.24, MAIL);
    // 腿甲：三排（正面、外側、後外側），一片疊一片，跟著大腿一起動
    const td = norm3(add3(kn, hip, -1)); for (const [th, r0, wd] of [[126, 0.4, 0.27], [66, 0.415, 0.26], [0, 0.462, 0.265]]) { const an = th * Math.PI / 180, n = add3(root.p([s * Math.sin(an), 0, Math.cos(an)]), root.p([0, 0, 0]), -1); for (let k = 4; k >= 0; k--) { const l = facing(add3(add3(hip, td, -0.02 + k * (th < 30 ? 0.158 : 0.14)), n, r0 - k * 0.011), td, n); S.group(0); S.box(l, [wd, 0.115, 0.026], 0.018, k & 1 ? IRON : PLATE, th ? 0.7 : 0.45); if (th < 100) for (const e of [0.19, -0.19]) bolt(l, e, 0.0, 0.012, 0.022); } }
    S.group(0);
    S.box(SH.at([0, 0, 0.05], 0, s * 10, 0), [0.32, 0.42, 0.31], 0.05, IRON, 0.5, 0.12);
    { const K = new T(root.R, kn).at([s * 0.02, -0.02, 0.2], -4, s * 8, 0); S.box(K, [0.33, 0.25, 0.17], 0.04, PLATE, 0.7); bolt(K, 0, 0.02, 0.17, 0.05); }
    S.group(0.05); S.box(F.at([0, -0.09, 0.14]), [0.31, 0.18, 0.48], 0.06, IRON); S.box(F.at([0, 0.07, -0.02]), [0.29, 0.17, 0.29], 0.06, IRON); S.group(0); S.box(F.at([0, -0.02, 0.5], 24), [0.27, 0.05, 0.14], 0.045, EDGE);
  }
  // ---- 骨盆、腰帶、一圈寬寬的腿甲
  S.group(0.08); S.ell(pel.at([0, 0, 0]), [0.72, 0.4, 0.5], DARK); S.group(0); S.box(pel.at([0, 0.2, 0]), [0.82, 0.1, 0.55], 0.07, DARK, 0.1); S.box(pel.at([0, 0.2, 0.56]), [0.2, 0.15, 0.05], 0.04, PLATE); bolt(pel, 0, 0.2, 0.62, 0.05);
  // 中間垂下來的一條窄甲
  for (let k = 3; k >= 0; k--) { const l = pel.at([0, 0.02 - k * 0.15, 0.53 + k * 0.012], -5, 0, 0); S.group(0); S.box(l, [0.125 - k * 0.006, 0.11, 0.028], 0.02, k & 1 ? PLATE : IRON, 0.6); bolt(l, 0, 0.0, 0.03, 0.022); }
  // ---- 軀幹：每一片都是左右兩塊、在中間折出一道稜（光才會分成兩面）
  S.group(0.08); S.ell(chest.at([0, -0.5, 0.02]), [0.78, 0.6, 0.5], CORE); S.ell(chest.at([0, 0.2, -0.04]), [1.08, 0.58, 0.5], CORE); for (const s of [1, -1]) S.ell(chest.at([s * 0.92, -0.02, 0.05]), [0.36, 0.56, 0.5], MAIL);
  const keel = (f, w, h, t, a, m, taper) => { S.group(0.02); for (const s of [1, -1]) S.box(f.at([s * w * 0.5 * Math.cos(a * Math.PI / 180), 0, -w * 0.5 * Math.sin(a * Math.PI / 180)], 0, s * a, 0), [w * 0.52, h, t], 0.03, m, 0.16, taper || 0); };
  for (let j = 0; j < 5; j++) keel(chest.at([0, -0.98 + j * 0.135 + br * j * 0.009, 0.5 + j * 0.026], -9, 0, 0), 0.78 + j * 0.035, 0.092, 0.06, 26, j & 1 ? PLATE : IRON);
  const C = chest.at([0, 0.12 + br * 0.02, 0.62 + br * 0.035], -9, 0, 0); keel(C, 1.12 + br * 0.012, 0.53, 0.09, 27, IRON, 0.16); S.group(0); S.cone(C.p([0, 0.44, 0.085]), C.p([0, -0.52, 0.095]), 0.034, 0.028, EDGE);
  for (let k = 0; k < 2; k++) keel(C.at([0, -0.3 - k * 0.12, 0.05 - k * 0.018], -4), 0.82 - k * 0.06, 0.11, 0.055, 26, PLATE, 0); for (const s of [1, -1]) for (let k = 0; k < 6; k++) bolt(C, s * (0.16 + k * 0.15), 0.46 - k * 0.004, 0.07 - (0.16 + k * 0.15) * 0.52, 0.021);
  // ---- 頸甲：一圈墊高的鐵，頭盔沉在裡面
  const NK = chest.at([0, 0.66, 0.1], 9); S.group(0); S.sdf(NK, (x, y, z) => { const r = Math.hypot(x * 0.84, z), R = 0.5 + y * 0.26, h = 0.24 - 0.4 * smooth(-0.05, 0.42, z); return Math.max(Math.abs(r - R) - 0.055, y - h, -0.3 - y); }, 0.85, PLATE, 0.7); S.sdf(NK, (x, y, z) => { const r = Math.hypot(x * 0.84, z), h = 0.24 - 0.4 * smooth(-0.05, 0.42, z), a = r - 0.5 - h * 0.26, b = y - h; return Math.hypot(a, b) - 0.042; }, 0.85, EDGE, 0.7); S.ell(NK.at([0, -0.12, 0]), [0.52, 0.16, 0.46], PIT);
  // ---- 肩甲：最上面一塊方方的厚鐵，下面一片疊一片順著手臂往下；內側立著一片護頸板，高過下巴
  const arms = {};
  for (const s of [1, -1]) {
    const J = chest.at([s * 1.06, 0.44 + br * 0.055, 0], 0, 0, s * (-4 + br * 2)); arms[s] = J;
    S.group(0); S.ell(J.at([s * 0.24, -0.2, 0], 0, 0, s * -12), [0.44, 0.5, 0.55], CORE);
    const Q = J.at([s * 0.17, 0.17, 0], 0, 0, s * -10); S.box(Q, [0.6, 0.2, 0.72], 0.05, PLATE); S.box(Q.at([s * -0.04, 0.2, 0]), [0.5, 0.07, 0.6], 0.045, IRON); for (let k = 0; k < 7; k++) bolt(Q, -0.5 + k * 0.167, -0.13, 0.715, 0.024);
    S.box(J.at([s * -0.36, 0.44, 0.06], 4, 0, s * 13), [0.045, 0.26, 0.5], 0.03, PLATE); S.box(J.at([s * -0.36, 0.44, 0.06], 4, 0, s * 13).at([0, 0.25, 0]), [0.06, 0.03, 0.51], 0.025, EDGE);
  }
  // ---- 大劍：一大片黑鐵，兩側的刃磨亮，中間一道血槽，幾個缺口
  const LEN = 3.7, HW = 0.31, hand = root.p(P.hand.p), D = norm3(add3(root.p(P.hand.d), root.p([0, 0, 0]), -1)), h0 = add3(root.p(P.hand.side), root.p([0, 0, 0]), -1), k0 = h0[0] * D[0] + h0[1] * D[1] + h0[2] * D[2], hx = norm3([h0[0] - D[0] * k0, h0[1] - D[1] * k0, h0[2] - D[2] * k0]), hz = [hx[1] * D[2] - hx[2] * D[1], hx[2] * D[0] - hx[0] * D[2], hx[0] * D[1] - hx[1] * D[0]], SW = new T([hx[0], D[0], hz[0], hx[1], D[1], hz[1], hx[2], D[2], hz[2]], hand);
  const wide = (yy) => HW * (yy < 0.3 ? 0.82 + yy * 0.6 : 1) * (yy > LEN - 0.55 ? 1 - Math.pow(clamp((yy - LEN + 0.55) / 0.55), 1.3) * 0.98 : 1);
  const BLADE = S.mat({ a: 0.26, s: 0.95, p: 11, b: 0.012, tex: (x, y, z) => { const yy = y + LEN / 2, a = fbm(x * 4, y * 2, z * 4), ed = smooth(0.1, 0.05, wide(yy) - Math.abs(x)), f = Math.abs(x) < 0.055 && yy < LEN * 0.72 ? 1 : 0, u = x * 0.9 + y * 0.44, v = -x * 0.44 + y * 0.9, s = Math.pow(n3(u * 3, v * 22, 5), 12); tex(-f * 1.4 + a * 0.5 - s * 3 + ed * 0.5, 0.74 + a * 0.4 + ed * 1.5 - f * 0.45 + s * 2.5); } });
  S.group(0); S.sdf(SW.at([0, 0.34 + LEN / 2, 0]), (x, y, z) => { const yy = y + LEN / 2, w = wide(yy) - 0.05 * smooth(0.76, 0.9, n3(yy * 4.4, x > 0 ? 3 : 8, 2)), t = 0.055 * (1 - 0.86 * smooth(w * 0.62, w, Math.abs(x))) + 0.003; return Math.max((Math.abs(x) - w) * 0.8, Math.abs(z) - t, -yy, yy - LEN); }, LEN * 0.52, BLADE, 0.6);
  S.group(0.02); S.cone(SW.p([0, -0.85, 0]), SW.p([0, 0.3, 0]), 0.062, 0.066, WRAP); S.ell(SW.at([0, -0.92, 0]), [0.12, 0.13, 0.11], EDGE); S.group(0.03); S.box(SW.at([0, 0.32, 0]), [0.56, 0.075, 0.1], 0.05, PLATE); S.ell(SW.at([0.58, 0.32, 0]), [0.1, 0.1, 0.1], EDGE); S.ell(SW.at([-0.58, 0.32, 0]), [0.1, 0.1, 0.1], EDGE);
  // 肩甲下面那幾片：順著上臂往下排，手臂往哪裡伸就跟著轉（不然手一伸出去就從甲片中間穿過）
  const lames = (s, el) => {
    const J = arms[s], o = J.p([0, 0, 0]), d0 = norm3(add3(J.p([s * 0.066, -0.15, 0]), o, -1)), jx = add3(J.p([1, 0, 0]), o, -1); let p = J.p([s * 0.33, -0.05 + br * 0.03, 0]); const ud = norm3(add3(el, p, -1)), list = [];
    for (let k = 0; k < 6; k++) { const d = norm3(lerp3(d0, ud, smooth(0, 4, k))), y = [-d[0], -d[1], -d[2]], q = jx[0] * y[0] + jx[1] * y[1] + jx[2] * y[2], x = norm3([jx[0] - y[0] * q, jx[1] - y[1] * q, jx[2] - y[2] * q]), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; if (k) p = add3(p, d, 0.152); list.push(new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p)); }
    for (let k = 5; k >= 0; k--) { const l = list[k], hz = 0.68 - k * 0.036; S.group(0); S.box(l.at([0, 0, 0], -5, 0, s * -7), [0.5 - k * 0.03, 0.105, hz], 0.028, k & 1 ? IRON : PLATE); if (k < 5) for (const e of [0.42, -0.42]) bolt(l, e * (1 - k * 0.07), -0.015, hz - 0.01, 0.026); }
  };
  // ---- 手臂：粗厚的前臂甲、鐵手套
  for (const s of [1, -1]) {
    const a = arms[s].p([s * 0.24, -0.3, 0]), h0 = s > 0 ? (P.two ? SW.p([0, -0.55, 0]) : root.p(P.left)) : hand, el = knee(a, h0, 0.86, 0.84, s > 0 ? (P.lpole || [0.8, -0.5, -0.5]) : (P.hand.pole || [-0.8, -0.4, -0.5])), grip = s < 0 || P.two, v = add3(el, h0, -1), k9 = v[0] * D[0] + v[1] * D[1] + v[2] * D[2], h = grip ? add3(h0, norm3(add3(v, D, -k9)), 0.14 + 0.2 * smooth(0.3, 0.9, Math.max(0, -k9 / Math.hypot(v[0], v[1], v[2])))) : h0;      // 手腕在劍柄旁邊，劍柄才不會插進前臂
   
    lames(s, el); S.group(0.04); S.cone(a, el, 0.3, 0.26, MAIL); S.cone(el, lerp3(el, h, 0.86), 0.24, 0.15, MAIL); if (grip) S.cone(lerp3(h0, h, 0.35), lerp3(el, h, 0.93), 0.13, 0.15, IRON); else S.cone(lerp3(el, h, 0.8), h, 0.15, 0.13, IRON); S.group(0); const up = norm3(add3(el, a, -1)), out = norm3(add3(el, lerp3(a, h, 0.5), -1)); for (const k of [0.5, 0.68]) tube(lerp3(a, el, k), lerp3(a, el, k + 0.2), 0.31, 0.345, k < 0.6 ? IRON : PLATE);
    S.ell(new T(null, el), [0.3, 0.3, 0.3], PLATE); S.group(0.03); S.cone(add3(el, out, 0.14), add3(el, out, 0.44), 0.16, 0.02, PLATE); for (let k = 0; k < 4; k++) tube(lerp3(el, h, 0.18 + k * 0.13), lerp3(el, h, 0.35 + k * 0.13), 0.275 - k * 0.022, 0.32 - k * 0.026, k & 1 ? PLATE : IRON); tube(lerp3(el, h, 0.7), lerp3(el, h, 0.84), 0.2, 0.245, PLATE); tube(lerp3(el, h, 0.825), lerp3(el, h, 0.85), 0.252, 0.256, EDGE);
    const G = s < 0 || P.two ? SW.at([0, s > 0 ? -0.55 : 0, 0]) : new T(chest.R, h); S.group(0.04); if (s < 0 || P.two) { S.box(G, [0.15, 0.17, 0.16], 0.07, IRON); for (let j = 0; j < 4; j++) S.cone(G.p([-0.13, -0.13 + j * 0.087, 0.1]), G.p([0.14, -0.13 + j * 0.087, 0.14]), 0.055, 0.048, PLATE); } else { S.box(G.at([0, -0.05, 0]), [0.17, 0.17, 0.15], 0.07, IRON); for (let j = 0; j < 4; j++) { const p = G.p([-0.12 + j * 0.08, -0.17, 0.08]), q = G.p([-0.13 + j * 0.085, -0.31, 0.14]); S.cone(p, q, 0.052, 0.046, PLATE); S.cone(q, G.p([-0.12 + j * 0.08, -0.38, 0.05]), 0.046, 0.034, PLATE); } }
  }
  // ---- 頭盔：平頂的圓桶、正面一條稜、一道細縫，縫的深處一點餘火
  const hd = P.head || {}, HELM = S.mat({ a: 0.27, s: 0.8, p: 13, tex: iron(12), b: 0.014 }), HS = 1.24, HM = chest.at([0, 1.13 + br * 0.014, 0.25], hd.pitch || 0, hd.yaw || 0, hd.roll || 0);
  const RR = (y) => 0.33 * HS - y * 0.05, HH = 0.4 * HS, front = (x, y) => Math.sqrt(Math.max(0, RR(y) * RR(y) - x * x)) / 0.88;
  S.group(0); S.sdf(HM, (x, y, z) => { const zz = z > 0 ? z * 0.88 : z, r = Math.hypot(x, zz), a = r - RR(y) + 0.04, b = Math.abs(y) - HH + 0.04, A = Math.max(a, 0), B = Math.max(b, 0), d = Math.hypot(A, B) + Math.min(0, Math.max(a, b)) - 0.04, cut = Math.max(Math.abs(y - 0.075) - 0.028, Math.abs(x) - 0.325, 0.05 - z); return Math.max(d, -cut); }, 0.8, HELM, 0.75);
  for (const [y0, y1] of [[HH - 0.03, 0.14], [0.01, -HH]]) S.cone(HM.p([0, y0, front(0, y0) + 0.006]), HM.p([0, y1, front(0, y1) + 0.006]), 0.036, 0.036, EDGE);
  const band = (y, r, m) => { S.group(0); for (let j = 0; j < 14; j++) { const t = (k) => { const a = (k / 14 - 0.5) * Math.PI * 1.25; return HM.p([Math.sin(a) * RR(y), y, Math.cos(a) * RR(y) / 0.88]); }; S.cone(t(j), t(j + 1), r, r, m || HELM); } }; band(0.135, 0.026, EDGE); band(0.012, 0.024); band(-HH + 0.02, 0.036); band(HH - 0.03, 0.022);
  S.cone(HM.p([0, HH + 0.005, -0.34]), HM.p([0, HH + 0.005, 0.42]), 0.032, 0.032, EDGE); for (const s of [1, -1]) for (const y of [0.3, -0.2]) { const a = s * 0.75; bolt(HM, Math.sin(a) * RR(y), y, Math.cos(a) * RR(y) / 0.88, 0.024); }
   if (heat > 0.02) for (let j = 0; j < 8; j++) { const q = (k) => { const x = (k / 8 - 0.5) * 2 * (0.12 + 0.12 * heat); return HM.p([x, 0.082, front(x, 0.075) - 0.055]); }; S.cone(q(j), q(j + 1), 0.012, 0.012, EYE); }
  // 插在甲縫裡、折斷的箭和一截長矛（普通人用的，看得出他有多大）
  const shaft = (p, d, L, r) => { const q = add3(p, norm3(d), L); S.group(0); S.cone(p, q, r, r, WRAP); return q; };
  { const J = arms[-1], K = arms[1], q = shaft(J.p([-0.5, 0.2, 0.5]), [-0.5, 0.75, 0.35], 0.5, 0.012); for (const e of [0.03, -0.03]) S.cone(q, add3(q, [e, -0.1, 0]), 0.012, 0.008, WRAP); shaft(J.p([-0.2, 0.3, 0.2]), [-0.2, 0.9, 0.3], 0.3, 0.012); shaft(K.p([0.42, -0.1, 0.55]), [0.55, 0.5, 0.6], 0.42, 0.012); shaft(K.p([0.05, 0.3, -0.1]), [0.32, 0.95, -0.1], 0.95, 0.02); }
  info.head = HM; info.slit = HM.p([0, 0.075, 0.46]); info.sword = SW; info.tip = SW.p([0, 0.34 + LEN, 0]); info.mid = SW.p([0, 0.34 + LEN * 0.6, 0]); S.info = info; S.root = P.root; return S;
};
