'use strict';
/*
 * 溫迪戈的立體身體（只在製作時用）。照對戰中的樣子：層層的大肩甲、鏽斑、整顆頭包在鐵盔裡、面甲橫縫裡兩點冰藍的光、兩支分岔的鹿角、左手大盾、右手長戟。
 * 單位：腳底到頭盔頂約 3.2，鹿角尖約 4.7。面向鏡頭（+z），他的左手在畫面右邊（+x）。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, knee, n3, fbm, tex, smooth } = E;

// 鐵：敲打的凹痕、刮痕、鏽（粗糙、比較暗）
function iron(seed, lames) {
  return (x, y, z, q) => {
    const a = fbm(x * 5 + seed, y * 5, z * 5), r = smooth(0.54, 0.68, fbm(x * 2.6 + seed * 3, y * 2.6 + 4, z * 2.6)), s = Math.pow(n3(x * 30 + y * 13, y * 7 - x * 9, z * 15 + seed), 9);
    let h = a * 0.7 + r * n3(x * 22, y * 22, z * 22) * 0.6 - s * 0.8; if (lames) { const k = (y / lames) - Math.floor(y / lames); h += smooth(0, 0.16, k) * 1.4; }
    tex(h, 0.82 + a * 0.36 - r * 0.34 + s * 0.3);
  };
}
function bone(seed) { return (x, y, z) => { const g = n3(x * 26 + seed, y * 3.2, z * 26); tex(g * 0.8, 0.74 + g * 0.42); }; }
function cloth(seed) { return (x, y, z) => { const f = Math.sin(x * 30 + n3(x * 4, y * 2, seed) * 5) * 0.5; tex(f + n3(x * 30, y * 30, z * 30) * 0.4, 0.8 + f * 0.25); }; }

/*
 * P = { root [x, y, z], yaw, lean 往前彎幾度, twist 上身轉, breath 0～1, head { pitch, yaw, roll }, foot [左, 右] 腳踝的位置（相對 root）、toe [左右腳尖抬幾度],
 *       sh { p 盾中心, ax, ay, az }, hd { p 右手握的地方, d 長戟往哪裡指（朝刃的那一頭）, roll 刃朝哪邊, up 握的地方離尾端多遠 }, wind 布往旁邊擺 }
 */
module.exports = function body(P) {
  const S = new Scene();
  const IRON = S.mat({ a: 0.27, s: 0.5, p: 14, tex: iron(1), b: 0.02 }), DARK = S.mat({ a: 0.13, s: 0.16, p: 10, tex: iron(5), b: 0.018, snow: 0.8 }), LAME = S.mat({ a: 0.24, s: 0.42, p: 14, tex: iron(9, 0.13), b: 0.016 }), HELM = S.mat({ a: 0.3, s: 0.6, p: 18, tex: iron(3), b: 0.013 });
  const BONE = S.mat({ a: 0.6, s: 0.1, p: 10, tex: bone(2), b: 0.012 }), RAG = S.mat({ a: 0.15, tex: cloth(4), b: 0.03, snow: 0.6 }), WOOD = S.mat({ a: 0.2, s: 0.08, p: 8, tex: bone(8), b: 0.012, snow: 0.7 }), STEEL = S.mat({ a: 0.42, s: 0.9, p: 22, tex: iron(6), b: 0.008, snow: 0.3 });
  const SLIT = S.mat({ a: 0.012, snow: 0 }), EYE = S.mat({ em: 0.62, snow: 0 }), WRAP = S.mat({ a: 0.12, tex: (x, y, z) => { const k = Math.sin(y * 60 + x * 14); tex(k * 0.6, 0.8 + k * 0.2); }, b: 0.02, snow: 0.4 });
  const br = P.breath || 0, root = new T(null, P.root).at([0, 0, 0], 0, P.yaw || 0, 0), hipY = P.hip || 1.42;
  const pelvis = root.at([0, hipY, 0], (P.lean || 0) * 0.35, 0, 0), chest = pelvis.at([0, 0.72, 0.02 + (P.lean || 0) * 0.004], (P.lean || 0) * 0.65 - br * 1.6, P.twist || 0, P.sway || 0);

  // ---- 腿：大腿甲、護膝、脛甲、鐵靴
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1, hip = pelvis.p([s * 0.3, -0.05, 0]), ank = root.p(P.foot[i]), kn = knee(hip, ank, 0.74, 0.72, [s * 0.25, 0, 1]), toe = (P.toe && P.toe[i]) || 0, F = root.at(P.foot[i], -toe, s * 12, 0);
    S.group(0.05); S.cone(hip, kn, 0.26, 0.19, LAME); S.cone(kn, ank, 0.17, 0.135, IRON);
    S.group(0.02); S.ell(new T(root.R, lerp3(kn, add3(kn, [0, 0, 1]), 0.05)).at([0, 0, 0.05], -10, 0, 0), [0.17, 0.2, 0.17], IRON); S.ell(new T(root.R, lerp3(kn, ank, 0.5)).at([0, 0, 0.05], 0, 0, 0), [0.165, 0.34, 0.16], IRON);
    S.group(0.05); S.ell(F.at([0, -0.05, 0.1]), [0.165, 0.12, 0.3], DARK); S.box(F.at([0, -0.02, 0.0]), [0.15, 0.1, 0.17], 0.05, IRON); S.ell(F.at([0, 0.0, 0.2], 14), [0.13, 0.08, 0.17], IRON);
  }
  // ---- 骨盆、腰帶、破布條（左右各一片腿甲）
  S.group(0.06); S.ell(pelvis.at([0, 0.02, 0]), [0.44, 0.27, 0.32], DARK);
  S.group(0); S.box(pelvis.at([0, 0.13, 0.02]), [0.46, 0.055, 0.35], 0.04, WOOD); S.ell(pelvis.at([0, 0.12, 0.37]), [0.1, 0.1, 0.045], STEEL);
  for (const s of [1, -1]) for (let j = 0; j < 3; j++) S.box(pelvis.at([s * (0.33 + j * 0.035), -0.1 - j * 0.15, 0.17 - j * 0.02], -8, s * 36, s * 7), [0.2 - j * 0.012, 0.115, 0.035], 0.03, IRON, 0.5);
  const w = P.wind || 0; for (let j = 0; j < 5; j++) { const x = (j - 2) * 0.095, L = [0.36, 0.52, 0.44, 0.58, 0.33][j], sw = Math.sin(w * Math.PI * 2 + j * 0.8) * 5; S.group(0.03); S.box(pelvis.at([x, -L + 0.06, 0.3 - Math.abs(j - 2) * 0.012], 4 + sw * 0.4, 0, sw), [0.055, L, 0.014], 0.012, RAG); }
  // ---- 軀幹：肚子一片一片的甲、胸甲、中間一道稜
  S.group(0.05); S.ell(chest.at([0, -0.42, 0.0]), [0.45, 0.36, 0.34], LAME);
  S.group(0.07); S.ell(chest.at([0, 0.02, 0.02], -6), [0.62 + br * 0.012, 0.47 + br * 0.012, 0.42 + br * 0.02], IRON); S.group(0); S.ell(chest.at([0, 0.0, 0.03], -6), [0.655 + br * 0.012, 0.5, 0.455 + br * 0.02], IRON, -0.14); S.cone(chest.p([0, 0.3, 0.41 + br * 0.02]), chest.p([0, -0.14, 0.46 + br * 0.02]), 0.045, 0.04, IRON);
  S.group(0.03); S.ell(chest.at([0, 0.4, 0.0]), [0.36, 0.17, 0.31], DARK); S.ell(chest.at([0, 0.44, 0.08], 18), [0.27, 0.1, 0.27], IRON);
  // ---- 肩甲：三片，一片疊一片
  const arms = {};
  for (const s of [1, -1]) {
    const J = chest.at([s * 0.66, 0.3 + br * 0.014, 0], 0, 0, s * -10); arms[s] = J;
    S.group(0); S.ell(J.at([s * 0.36, -0.42, 0], 0, 0, s * -30), [0.3, 0.34, 0.35], IRON, -0.12); S.ell(J.at([s * 0.29, -0.24, 0.0], 0, 0, s * -24), [0.37, 0.36, 0.4], IRON, -0.08); S.ell(J.at([s * 0.16, -0.08, 0], 0, 0, s * -15), [0.47, 0.42, 0.47], IRON, -0.03);
    S.ell(J.at([s * 0.16, -0.08, 0], 0, 0, s * -15), [0.49, 0.05, 0.49], STEEL, -0.045);
    S.cone(J.p([s * -0.1, 0.33, 0.05]), J.p([s * 0.5, 0.14, 0.05]), 0.035, 0.026, STEEL);
    for (let j = 0; j < 3; j++) S.ell(J.at([s * (-0.06 + j * 0.2), 0.05 - j * 0.05, 0.43 - Math.abs(j - 1) * 0.05]), [0.022, 0.022, 0.022], STEEL);
  }
  // ---- 手：左手持盾（盾後面只看得到前臂）、右手握長戟
  const D = E.norm3(P.hd.d), hand = root.p(P.hd.p), shT = root.at(P.sh.p, P.sh.ax || 0, P.sh.ay || 0, P.sh.az || 0), grip = shT.p([0.05, 0.1, -0.16]);
  for (const s of [1, -1]) {
    const a = arms[s].p([s * 0.16, -0.12, 0]), h = s > 0 ? grip : hand, el = knee(a, h, 0.64, 0.6, s > 0 ? [0.8, -0.6, -0.5] : (P.hd.pole || [-0.9, -0.5, -0.35]));
    S.group(0.04); S.cone(a, el, 0.16, 0.13, DARK); S.cone(el, h, 0.155, 0.115, IRON); S.group(0.02); S.ell(new T(null, el), [0.165, 0.165, 0.165], IRON); const c = lerp3(el, h, 0.72); S.ell(new T(null, c), [0.155, 0.155, 0.155], IRON);
  }
  // 握住長戟的手：手掌＋四根手指繞過去
  const hx = E.norm3(E.add3([1, 0, 0], D, -D[0])), hz = [hx[1] * D[2] - hx[2] * D[1], hx[2] * D[0] - hx[0] * D[2], hx[0] * D[1] - hx[1] * D[0]], HF = new T([hx[0], D[0], hz[0], hx[1], D[1], hz[1], hx[2], D[2], hz[2]], hand);
  S.group(0.03); S.box(HF.at([-0.03, 0, -0.01]), [0.095, 0.115, 0.1], 0.04, IRON); for (let j = 0; j < 4; j++) S.cone(HF.p([-0.1, -0.09 + j * 0.06, 0.05]), HF.p([0.09, -0.09 + j * 0.06, 0.1]), 0.036, 0.03, IRON);
  // ---- 長戟：木柄、握把纏布、斧刃、背後的鉤、尖
  const up = P.hd.up || 1.7, tail = E.add3(hand, D, -up), LEN = 4.35, tip = E.add3(tail, D, LEN), rl = (P.hd.roll || 0) * Math.PI / 180, bx = [0, 1, 2].map((i) => hx[i] * Math.cos(rl) + hz[i] * Math.sin(rl)), bz = [bx[1] * D[2] - bx[2] * D[1], bx[2] * D[0] - bx[0] * D[2], bx[0] * D[1] - bx[1] * D[0]];
  const HB = new T([bx[0], D[0], bz[0], bx[1], D[1], bz[1], bx[2], D[2], bz[2]], tail);      // 這一組座標：y 沿著柄、-x 是斧刃那一邊
  S.group(0); S.cone(tail, E.add3(tail, D, LEN - 0.62), 0.042, 0.042, WOOD); S.cone(E.add3(tail, D, up - 0.55), E.add3(tail, D, up + 0.5), 0.056, 0.056, WRAP); S.cone(E.add3(tail, D, -0.02), E.add3(tail, D, 0.12), 0.05, 0.06, STEEL);
  S.group(0.02); S.cone(HB.p([0, LEN - 1.12, 0]), HB.p([0, LEN - 0.5, 0]), 0.062, 0.058, IRON); S.cone(HB.p([0, LEN - 0.5, 0]), HB.p([0, LEN - 0.36, 0]), 0.058, 0.085, STEEL); S.cone(HB.p([0, LEN - 0.36, 0]), HB.p([0, LEN + 0.2, 0]), 0.085, 0.004, STEEL);
  S.group(0); S.axe(HB.at([-0.04, LEN - 0.82, 0]), [0.58, 0.52, 0.045], STEEL);
  S.group(0.02); S.cone(HB.p([0.05, LEN - 0.76, 0]), HB.p([0.27, LEN - 0.78, 0]), 0.05, 0.036, STEEL); S.cone(HB.p([0.27, LEN - 0.78, 0]), HB.p([0.42, LEN - 0.98, 0]), 0.036, 0.005, STEEL);

  // ---- 大盾：直的長方形、往後彎，外圈一圈鐵邊、鉚釘，中間一道脊、一個圓的盾心，兩道斜的條紋（對戰裡是紅的）
  const SH = [0.6, 1.02], SHM = S.mat({ a: 0.21, s: 0.34, p: 12, b: 0.022, snow: 0.6, tex: (x, y, z, q) => {
    const yy = y < 0 ? 1 - 0.42 * Math.pow(-y / SH[1], 1.6) : 1, ed = Math.min(SH[0] * yy - Math.abs(x), SH[1] - Math.abs(y)), rim = 1 - smooth(0.075, 0.095, ed), g = fbm(x * 4 + 3, y * 4, 2), sc = Math.pow(n3(x * 24 + y * 9, y * 4, 7), 6), st = Math.abs(((x * 0.9 + y * 0.42) + 3) % 0.62 - 0.31) < 0.085 && !rim ? 1 : 0;
    const fr = P.frost || 0, ic = fr * smooth(0.13, 0.0, ed - (fbm(x * 7, y * 7, 4) - 0.44) * (0.5 - y * 0.12)), cr = n3(x * 34, y * 34, 3);
    tex(rim * 1.5 + g * 0.8 - sc + ic * cr * 0.7, (0.78 + g * 0.4 + rim * 0.55 - st * 0.45 + sc * 0.4) * (1 - ic * 0.85) + ic * (1.35 + cr * 0.9)); } });
  S.group(0); S.box(shT, [SH[0], SH[1], 0.05], 0.045, SHM, 0.32, 0.42); S.group(0.03); S.cone(shT.p([0, 0.9, 0.05]), shT.p([0, -0.85, 0.05]), 0.045, 0.035, IRON); S.ell(shT.at([0, 0.08, 0.05]), [0.2, 0.2, 0.13], IRON);

  // ---- 頭：鐵盔、往前突的面甲、橫縫、呼吸孔、頭頂的稜
  const hd = P.head || {}, H = chest.at([0, 0.62, 0.2], (hd.pitch || 0) + 6, hd.yaw || 0, hd.roll || 0);
  S.group(0.04); S.ell(H.at([0, 0.2, -0.02]), [0.245, 0.3, 0.29], HELM); S.cone(H.p([0, 0.1, 0.12]), H.p([0, -0.1, 0.24]), 0.19, 0.085, HELM); S.cone(H.p([0.12, 0.02, 0.02]), H.p([0.09, -0.12, 0.1]), 0.14, 0.09, HELM); S.cone(H.p([-0.12, 0.02, 0.02]), H.p([-0.09, -0.12, 0.1]), 0.14, 0.09, HELM);
  S.group(0.02); S.cone(H.p([0, 0.5, -0.16]), H.p([0, 0.36, 0.2]), 0.03, 0.032, HELM); S.cone(H.p([0, 0.36, 0.2]), H.p([0, -0.05, 0.325]), 0.03, 0.02, HELM);
  S.group(0.015); S.box(H.at([0, 0.235, 0.17], -6), [0.21, 0.03, 0.12], 0.02, HELM, 1.6);             // 眉的鐵片
  S.group(0); S.box(H.at([0.108, 0.165, 0.2], -4, 14, -5), [0.088, 0.03, 0.09], 0.012, SLIT); S.box(H.at([-0.108, 0.165, 0.2], -4, -14, 5), [0.088, 0.03, 0.09], 0.012, SLIT);
  const ey = P.eye === undefined ? 1 : P.eye; if (ey > 0) for (const s of [1, -1]) S.ell(H.at([s * 0.1, 0.162, 0.272], 0, s * 14, s * -5), [0.05, 0.017 * ey + 0.002, 0.03], EYE);
  for (const s of [1, -1]) for (let j = 0; j < 3; j++) S.box(H.at([s * (0.05 + j * 0.036), 0.0 - j * 0.004, 0.275 - j * 0.028], -30, s * 30, 0), [0.009, 0.05, 0.03], 0.006, SLIT);

  // ---- 鹿角：主幹往外、往上彎，分岔朝上
  const ant = [[0.17, 0.34, -0.06], [0.4, 0.56, -0.16], [0.7, 0.8, -0.2], [0.93, 1.18, -0.12], [0.97, 1.58, 0.02], [0.86, 1.9, 0.12]], R = [0.075, 0.066, 0.058, 0.05, 0.038, 0.01];
  const tine = [[1, 0.35, [0.34, 1.02, 0.06], 0.045], [2, 0.1, [0.62, 1.36, 0.02], 0.046], [2, 0.75, [1.24, 1.12, -0.18], 0.036], [3, 0.5, [1.28, 1.62, -0.02], 0.038], [3, 0.1, [0.74, 1.62, 0.02], 0.034], [4, 0.3, [1.16, 1.96, 0.04], 0.026], [0, 0.6, [0.3, 0.78, 0.22], 0.036]];
  for (const s of [1, -1]) {
    const v = (a, j) => H.p([s * a[0] * (s > 0 ? 1 : 0.97), a[1] * (s > 0 ? 1 : 0.985) + (s > 0 ? 0 : Math.sin(j * 2.1) * 0.02), a[2]]);
    S.group(0.045); S.ell(H.at([s * 0.17, 0.33, -0.05]), [0.09, 0.07, 0.09], BONE); for (let j = 0; j < 5; j++) S.cone(v(ant[j], j), v(ant[j + 1], j + 1), R[j], R[j + 1], BONE);
    tine.forEach((t, j) => { if (s < 0 && j === 2) return; const b = lerp3(ant[t[0]], ant[t[0] + 1], t[1]), m = lerp3(b, t[2], 0.5); m[0] += 0.045; m[1] -= 0.03; S.cone(v(b, j), v(m, j), t[3], t[3] * 0.75, BONE); S.cone(v(m, j), v(t[2], j), t[3] * 0.75, 0.007, BONE); });
  }
  S.root = P.root; S.head = H; S.mouth = H.p([0, -0.02, 0.36]); S.tip = tip; return S;
};
