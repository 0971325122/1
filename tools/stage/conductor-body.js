'use strict';
/*
 * 樂團指揮和影子樂手的立體身體（只在製作時用）。照對戰中的樣子：銀灰短髮、深藍燕尾服（背後兩片長燕尾）、白背心、白領結、白手套、右手一支白色的細指揮棒；樂手沒有臉，只是剪影。
 * 單位：公尺，面向 +z，他的右手在 -x（畫面左邊）。指揮棒（A = MARK）、手套（WHITE）、皮膚和頭髮（FLESH）、燕尾（CLOTH）的料子帶一個很小的記號，conductor.js 再照打光的結果換算：指揮棒變成代表色，手套用色階最亮的那幾階，皮膚把陰影提亮，燕尾壓住太亮的邊光。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, knee, n3, tex, smooth, clamp, mix, norm3 } = E, TAU = Math.PI * 2, MARK = 0.04, FLESH = 0.004, CLOTH = 0.0004, WHITE = 0.014;
const hyp = (a, b) => Math.sqrt(a * a + b * b), hy3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);      // Math.hypot 很慢
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, a, b, c) => { const k0 = hy3(x / a, y / b, z / c), k1 = hy3(x / a / a, y / b / b, z / c / c); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const seg = (x, y, z, A, B, ra, rb) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], h = clamp(((x - A[0]) * ux + (y - A[1]) * uy + (z - A[2]) * uz) / (ux * ux + uy * uy + uz * uz)); return hy3(x - A[0] - ux * h, y - A[1] - uy * h, z - A[2] - uz * h) - mix(ra, rb, h); };
// 臉：額頭、眉骨、顴骨、鼻梁、抿著的嘴、下巴。比較瘦長，有一點年紀
function face(x, y, z) {
  { const q = hy3(x, y, z) - 0.155; if (q > 0.05) return q; } const ax = Math.abs(x); let d = smin(ell(x, y - 0.045, z + 0.014, 0.075, 0.094, 0.096), ell(x, y + 0.046, z - 0.02, 0.056, 0.074, 0.06), 0.045); d = smin(d, ell(ax - 0.045, y + 0.007, z - 0.055, 0.02, 0.012, 0.021), 0.026); d = smin(d, ell(ax - 0.027, y - 0.037, z - 0.079, 0.029, 0.007, 0.011), 0.014);
  d = smax(d, -ell(ax - 0.031, y - 0.014, z - 0.108, 0.02, 0.0125, 0.02), 0.012); d = smin(d, ell(ax - 0.031, y - 0.012, z - 0.0735, 0.0135, 0.011, 0.0125), 0.004);
  d = smin(d, seg(x, y, z, [0, 0.03, 0.084], [0, -0.02, 0.104], 0.006, 0.0092), 0.012); d = smin(d, ell(ax - 0.008, y + 0.022, z - 0.093, 0.0082, 0.0062, 0.0105), 0.008);
  d = smin(d, ell(x, y + 0.054, z - 0.066, 0.03, 0.026, 0.02), 0.03); d = smin(d, ell(x, y + 0.102, z - 0.059, 0.026, 0.018, 0.02), 0.02); return d;
}
// 眼睛（張開、平靜看著前面）、眉毛、抿著的嘴：畫在皮膚上的深淺
function features(x, y, z) {
  if (z < 0.03) return 1; const ax = Math.abs(x), ex = (ax - 0.031) / 0.0138, ey = y - 0.0115; let t = 1;
  const top = 0.0056 * (1 - ex * ex), bot = -0.0036 * (1 - ex * ex); if (Math.abs(ex) < 1 && ey < top && ey > bot) t = Math.hypot(ax - 0.031, ey - 0.0005) < 0.0046 ? 0.1 : 1.1; if (Math.abs(ex) < 1.08 && Math.abs(ey - top - 0.0012) < 0.0019) t = 0.16;
  const bw = y - 0.0355 - (ax - 0.03) * 0.1; if (ax > 0.013 && ax < 0.05 && Math.abs(bw) < 0.0032 * (1.1 - 0.5 * smooth(0.03, 0.05, ax))) t = 0.62; if (ax < 0.0185 && Math.abs(y + 0.0545 + ax * 0.06) < 0.0021) t = 0.24; return t;
}
/*
 * P = { root, yaw, hip, lean, twist, tiltz, breath, w, head { yaw, pitch, roll }, foot [左, 右], R = { p 手腕（自己的座標）, back 手背朝哪裡, curl, thumb, pole 手肘彎向哪裡 }, L = { p, ax, ay, az, curl, thumb, spread, pole }, baton 棒子往哪裡指（自己的座標） }
 */
function maestro(P) {
  const S = new Scene(), w = (P.w || 0) * TAU, br = P.breath || 0;
  const SKIN = S.mat({ name: 'skin', a: 0.6, s: 0.04, p: 8, tex: (x, y, z) => tex(0, features(x, y, z), FLESH) }), NECK = S.mat({ name: 'neck', a: 0.5, tex: () => tex(0, 1, FLESH) });
  const HAIR = S.mat({ name: 'hair', a: 0.95, s: 0.12, p: 9, b: 0.008, tex: (x, y, z) => { const g = n3(x * 170, y * 14, z * 20), k = n3(x * 60 + z * 16, y * 5, z * 8); tex(g * 0.7 + k * 0.5, 0.42 + g * 0.55 + k * 0.25, FLESH); } });
  const GLOVE = S.mat({ name: 'glove', a: 0.7, s: 0.08, p: 8, tex: (x, y, z, q) => {
    // 手指兩側壓暗，一根一根才分得開（q.side = 手掌左右的方向）
    let k = 1; if (q.side) { const l = hyp(x, z) || 1, c = Math.abs((x * q.r0 + z * q.r6) * q.side[0] + (x * q.r1 + z * q.r7) * q.side[1] + (x * q.r2 + z * q.r8) * q.side[2]) / l; k = 1 - 0.75 * smooth(0.6, 0.95, c); } tex(0, k, WHITE); } });
  const STICK = S.mat({ name: 'stick', a: 1.5, tex: () => tex(0, 1, MARK) }), CORK = S.mat({ name: 'cork', a: 0.3, s: 0.2 }), LINEN = S.mat({ name: 'linen', a: 0.5, s: 0.05 }), COAT = S.mat({ name: 'coat', a: 0.2, s: 0.16, p: 8 }), PANT = S.mat({ name: 'pant', a: 0.1, s: 0.08, p: 8, tex: (x, y, z) => tex(0, 1 + 0.9 * smooth(0.012, 0.004, Math.abs(x)) * (z > 0 ? 1 : 0)) }), SHOE = S.mat({ name: 'shoe', a: 0.08, s: 0.8, p: 16 }), SILVER = S.mat({ name: 'silver', a: 0.6, s: 0.8, p: 12 });
  // 袖子：手肘、肩膀附近一道一道斜的摺痕
  const SLEEVE = S.mat({ name: 'sleeve', a: 0.2, s: 0.18, p: 8, b: 0.016, tex: (x, y, z, q) => { const v = y / q.x, an = Math.atan2(x, z), fo = Math.sin(y * 88 + an * 1.7 + n3(x * 9 + 3, y * 7, z * 9) * 4.5), k = (q.elbow > 0 ? smooth(-0.35, 0.95, v * q.elbow) : smooth(-0.35, 0.95, -v)) * 0.8 + 0.2; tex(fo * k, 1 + fo * k * 0.3); } });
  const root = new T(null, P.root || [0, 0, 0]).at([0, 0, 0], 0, P.yaw || 0, 0), hy = P.hip || 0.98, pelvis = root.at([0, hy, 0], (P.lean || 0) * 0.3, 0, 0), chest = pelvis.at([0, 0.39, 0], (P.lean || 0) * 0.7 - br * 1.0, P.twist || 0, P.tiltz || 0), dir = (v) => add3(root.p(v), root.t, -1);
  const legs = [];
  for (const s of [1, -1]) { const f = P.foot ? P.foot[s > 0 ? 0 : 1] : [s * 0.11, 0.07, 0], hip = pelvis.p([s * 0.085, -0.02, 0]), ank = root.p(f), kn = knee(hip, ank, 0.46, 0.45, dir([s * 0.15, 0, 1])); legs.push([s, hip, kn, ank]); S.group(0.03); S.cone(hip, kn, 0.09, 0.062, PANT); S.cone(kn, ank, 0.062, 0.046, PANT); S.ell(root.at(f, 0, s * 12, 0).at([0, -0.03, 0.07]), [0.042, 0.04, 0.125], SHOE); }
  // ---- 燕尾服：緞面的寬翻領、兩排銀釦、收起來的腰、前面斜斜裁掉，露出白背心和襯衫
  const shape = (y) => { const u = clamp((y + 0.27) / 0.41); return { u, v: 0.024 + 0.034 * Math.sin(Math.min(1, u * 1.1) * Math.PI * 0.6), lw: 0.052 * smooth(0.02, 0.66, u) * (1 - 0.72 * smooth(0.74, 1, u)) }; };
  const JACKET = S.mat({ name: 'jacket', a: 0.2, s: 0.16, p: 8, b: 0.014, tex: (x, y, z) => {
    const ax = Math.abs(x); let a = 1, h = 0; if (z > 0) { const { u, v, lw } = shape(y), lp = v + lw;
      if (ax < v && y > -0.285 + ax * 0.5) { const sh = 0.05 * smooth(0.44, 0.98, u); if (u > 0.44 && ax < sh) { a = 3.3; if (x > -0.002 && x < 0.003 && u < 0.86) a = 2.7; } else { a = 2.35; if (Math.abs(ax - sh) < 0.0045 && u > 0.4) a = 1.5; if (ax < 0.0032) a = 1.8; } if (ax > v - 0.005) a = 0.9; }
      else if (ax < lp && u > 0.02) { a = 1.25 + 0.55 * smooth(0.25, 0.9, (ax - v) / Math.max(0.004, lw)); h = 1.2; if (ax > lp - 0.0052) a = 3.0; const nt = y - 0.062 + (ax - v) * 0.35; if (Math.abs(nt) < 0.004 && ax > v + lw * 0.35) a = 0.5; }
      else { const f = Math.sin(y * 60 + ax * 46 + n3(x * 7, y * 7, 3) * 3) * smooth(0.02, -0.2, y) * smooth(0.05, 0.13, ax); h = f * 0.6; a = 1 + f * 0.2; const dart = Math.abs(ax - 0.094 - (y + 0.12) * 0.1); if (y < 0.0 && dart < 0.003) a = 0.55; } } tex(h, a); } });
  S.group(0.04); const TJ = S.turn(chest, -0.4, 0.15, 1.08, 0.72, (y, a) => (0.106 + 0.07 * smooth(-0.21, 0.0, y) + 0.03 * smooth(-0.21, -0.36, y)) * (1 - 0.45 * smooth(0.06, 0.15, y)) + br * 0.003 * smooth(-0.2, 0, y), JACKET, 0.5); TJ.hem = (a) => -0.275 - 0.1 * smooth(0.25, 1.35, Math.abs(a)); S.cone(chest.p([-0.135, 0.07, 0]), chest.p([0.135, 0.07, 0]), 0.08, 0.08, COAT);
  S.group(0.03); S.ell(pelvis.at([0, 0.03, 0]), [0.125, 0.12, 0.09], PANT); S.group(0); for (const s of [1, -1]) for (let j = 0; j < 3; j++) { const y = -0.045 - j * 0.066, x = s * (0.1 - j * 0.0085), R = 0.106 + 0.07 * smooth(-0.21, 0.0, y), q = Math.min(0.98, x / 1.08 / R * s); S.ell(chest.at([x, y, 0.72 * R * Math.sqrt(1 - q * q) + 0.002]), [0.0085, 0.0085, 0.006], SILVER); }
  // 後面兩片長燕尾：從腰的兩側繞到背後，正面看是大腿兩邊各露出一片，邊緣一道銀邊
  const TLN = 0.72, tl = (P.tail || 0), swy = P.sway || 1, TF = pelvis.at([0, 0.13, 0]);
  // 腿往後擺的時候把那一邊的燕尾頂開（不能穿過去）：push[邊][第幾段] = [那一段腿在哪個方向, 至少要多寬]
  const push = [1, -1].map((sd) => { const [, h, k, n] = legs[sd > 0 ? 0 : 1], o = []; let most = 0; for (let i = 0; i <= 8; i++) { const Y = -TLN * i / 8; let best = null; for (let j = 0; j <= 40; j++) { const u = j / 20, q = u < 1 ? lerp3(h, k, u) : lerp3(k, n, u - 1), r = u < 1 ? mix(0.09, 0.062, u) : mix(0.062, 0.046, u - 1), d = add3(q, TF.t, -1), M = TF.R, x = M[0] * d[0] + M[3] * d[1] + M[6] * d[2], y = M[1] * d[0] + M[4] * d[1] + M[7] * d[2], z = M[2] * d[0] + M[5] * d[1] + M[8] * d[2]; if (!best || Math.abs(y - Y) < best[0]) best = [Math.abs(y - Y), x, z, r]; }
    const a = Math.atan2(best[1] / 1.1, best[2] / 0.82), need = best[0] < 0.05 ? hyp(best[1] / 1.1, best[2] / 0.82) + (best[3] + 0.024) / 0.86 : 0; o.push([a, need]); } return o; });
  const shove = (t, a) => { const l = push[a > 0 ? 0 : 1], i = Math.min(7, Math.floor(t * 8)), k = t * 8 - i, na = l[i][0], nb = l[i + 1][0], da = Math.cos(a - (Math.abs(na - nb) > 3 ? nb : mix(na, nb, k))), n = mix(l[i][1], l[i + 1][1], k); return n * smooth(0.25, 0.92, da) + 0.0; };
  const tB = (t, a) => 0.132 + 0.052 * smooth(0, 0.24, t) + 0.105 * t + tl * 0.0045 * t + Math.sin(a * 7 + Math.sin(w - t * 2.4) * 0.5 * swy) * 0.011 * smooth(0.1, 0.7, t) + Math.sin(w - t * 2.6 + (a > 0 ? 0.8 : 0)) * 0.011 * t * swy, tR = (t, a) => { const b = tB(t, a), n = shove(t, a); return n > b - 0.03 ? smax(b, n, 0.03) : b; }, tO = (t) => 0.62 + 0.85 * smooth(0, 0.3, t) + 0.42 * t;
  const TAIL = S.mat({ name: 'tail', a: 0.22, s: 0.16, p: 7, b: 0.012, tex: (x, y, z) => { const X = x / 1.1, Q = z / 0.82, a = Math.atan2(X, Q), t = clamp(-y / TLN), e = Math.abs(a) - tO(t), f = Math.sin(a * 7 + Math.sin(w - t * 2.4) * 0.5 * swy); const trim = e * tR(t, a) < 0.004; tex(f * t, trim ? 1.5 : hyp(X, Q) < tR(t, a) ? 1.7 + f * 0.8 * t : 1 + f * 0.35 * t, trim ? 0 : CLOTH); } });
  S.sdf(TF, (x, y, z) => { const o = hyp(x, z) - 0.62; if (o > 0.1) return o; if (y > 0.12) return y - 0.01; const X = x / 1.1, Q = z / 0.82, r = hyp(X, Q); if (r < 0.06) return (0.12 - r) * 0.6; const a = Math.atan2(X, Q), t = clamp(-y / TLN), RR = tR(t, a), aa = Math.abs(a); let d = Math.abs(r - RR) * 0.64 - 0.0075; d = Math.max(d, -TLN + 0.24 * smooth(2.5, 1.7, aa) - y, y - 0.012, (tO(t) - aa) * RR * 0.8); return Math.max(d, 0.004 + 0.05 * smooth(0.12, 1, t) - (Math.PI - aa) * RR); }, 0.98, TAIL, 0.72);
  // 領結
  S.group(0.004); const bow = chest.at([0, 0.142, 0.086], -10, 0, 0); for (const s of [1, -1]) S.cone(bow.p([s * 0.007, 0, 0]), bow.p([s * 0.036, 0, -0.008]), 0.0065, 0.0155, LINEN); S.ell(bow.at([0, 0, 0.004]), [0.0085, 0.0095, 0.008], LINEN);
  // ---- 頭：銀灰短髮
  const hd = P.head || {}, neck = chest.at([0, 0.15, 0.0], (hd.pitch || 0) * 0.3, (hd.yaw || 0) * 0.4, 0), H = neck.at([0, 0.165, 0.014], (hd.pitch || 0) * 0.7, (hd.yaw || 0) * 0.6, hd.roll || 0);
  S.group(0); S.cone(neck.p([0, -0.03, -0.004]), H.p([0, -0.05, -0.015]), 0.051, 0.045, NECK); S.turn(neck, -0.045, 0.028, 1, 1, () => 0.061, LINEN, 0.12);
  S.sdf(H, face, 0.18, SKIN, 0.8); for (const s of [1, -1]) { S.group(0.006); S.ell(H.at([s * 0.074, -0.002, -0.006], 0, s * -18, s * 6), [0.009, 0.028, 0.017], NECK); }
  S.group(0); S.sdf(H, (x, y, z) => { const q = hy3(x, y, z) - 0.2; if (q > 0.05) return q; const part = 0.004 * Math.sin(x * 34 + 1.1), d = ell(x, y - 0.054, z + 0.02, 0.085, 0.105, 0.108) + 0.0035 * Math.sin(x * 120 + z * 30) - part - 0.008 * smooth(0.03, 0.08, z) * smooth(0.1, 0.14, y), line = (0.098 + (z - 0.068) * 1.75 + 0.008 * Math.sin(x * 60 + 1) - y) / 2.0; return smax(d, line, 0.006); }, 0.22, HAIR, 0.75);
  for (const s of [1, -1]) { S.group(0.006); S.cone(H.p([s * 0.077, 0.03, 0.012]), H.p([s * 0.073, -0.032, 0.022]), 0.0095, 0.006, HAIR); }
  // ---- 手臂、袖口、白手套、指揮棒
  // 右手握棒：棒子貼在掌心這一面，從食指和拇指中間出去。先決定棒子指哪裡（D）、手背朝哪裡（back），手的方向就跟著定了，棒子永遠不會穿過手
  const grip = (p, D, back) => { const k = back[0] * D[0] + back[1] * D[1] + back[2] * D[2], Z = norm3([back[0] - D[0] * k, back[1] - D[1] * k, back[2] - D[2] * k]), w0 = [Z[1] * D[2] - Z[2] * D[1], Z[2] * D[0] - Z[0] * D[2], Z[0] * D[1] - Z[1] * D[0]], Y = add3([D[0] * 0.866, D[1] * 0.866, D[2] * 0.866], w0, -0.5), X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]]; return new T([X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]], p); };
  const limb = (s, h) => {
    if (!h) return; const sh = chest.p([s * 0.176, 0.072, 0.0]), hp = root.p(h.p), F = s < 0 && P.baton ? grip(hp, norm3(dir(P.baton)), dir(h.back)) : new T(root.R, hp).at([0, 0, 0], h.ax || 0, h.ay || 0, h.az || 0), el = knee(sh, hp, 0.31, 0.275, dir(h.pole || [s * 0.9, -0.7, -0.1])), wr = lerp3(el, hp, 0.84), c = h.curl === undefined ? 0.4 : h.curl;
    S.group(0.03); S.ell(new T(null, sh), [0.08, 0.075, 0.075], COAT); S.cone(sh, el, 0.066, 0.052, SLEEVE).elbow = 1; S.cone(el, wr, 0.053, 0.039, SLEEVE).elbow = -1; const ay = norm3(add3(hp, el, -1)), ax = norm3(Math.abs(ay[1]) < 0.9 ? [ay[2], 0, -ay[0]] : [0, -ay[2], ay[1]]), az = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]], AF = new T([ax[0], ay[0], az[0], ax[1], ay[1], az[1], ax[2], ay[2], az[2]], hp);
    S.group(0); S.turn(AF, -0.062, -0.026, 1, 1, () => 0.0435, SLEEVE, 0.1); S.turn(AF, -0.031, -0.026, 1, 1, () => 0.0445, SILVER, 0.08); S.turn(AF, -0.04, -0.008, 1, 1, () => 0.036, LINEN, 0.08); S.group(0.008);
    // 手的座標：y 往指尖、z 是手背那一面、大拇指在 x × s 那邊。手指一根一根分開
    const side = [F.R[0], F.R[3], F.R[6]], fin = (q) => { q.side = side; q.sep = h.sep === undefined ? 1 : h.sep; return q; }, K = 1.08; S.cone(F.p([0, -0.01, 0]), F.p([0, 0.012, 0]), 0.026, 0.029, GLOVE); S.box(F.at([0, 0.046, 0]), [0.041 * K, 0.044, 0.016], 0.014, GLOVE); S.group(0);
    [[-0.0315, 0.081, 0.036, 0.0092], [-0.0106, 0.089, 0.042, 0.0098], [0.0106, 0.087, 0.04, 0.0096], [0.0305, 0.078, 0.033, 0.0086]].forEach(([x, y, l, r], i) => { const cc = Array.isArray(c) ? c[i] : c, sp = Math.sign(x) * (h.spread || 0.05) * (Math.abs(x) > 0.02 ? 1.5 : 0.5), a1 = cc * 1.25, a2 = a1 + cc * 1.35, a3 = a2 + cc * 0.7, X = x * K, b = F.p([X, y, 0]), m = F.p([X + Math.sin(sp) * l, y + Math.cos(a1) * l, -Math.sin(a1) * l]), n = F.p([X + Math.sin(sp) * l * 1.6, y + Math.cos(a1) * l + Math.cos(a2) * l * 0.66, -Math.sin(a1) * l - Math.sin(a2) * l * 0.66]), t = F.p([X + Math.sin(sp) * l * 2.0, y + Math.cos(a1) * l + Math.cos(a2) * l * 0.66 + Math.cos(a3) * l * 0.44, -Math.sin(a1) * l - Math.sin(a2) * l * 0.66 - Math.sin(a3) * l * 0.44]); fin(S.cone(b, m, r * 1.04, r, GLOVE)); fin(S.cone(m, n, r, r * 0.94, GLOVE)); fin(S.cone(n, t, r * 0.94, r * 0.8, GLOVE)); });
    const th = h.thumb === undefined ? 0.5 : h.thumb, q = s, tb = F.p([q * 0.032, 0.012, -0.004]), tm = F.p([q * (0.062 - th * 0.016), 0.04, -0.01 - th * 0.02]), tt = F.p([q * (0.074 - th * 0.044), 0.073, -0.014 - th * 0.036]); S.group(0.006); S.cone(tb, tm, 0.0135, 0.0115, GLOVE); S.cone(tm, tt, 0.0112, 0.0088, GLOVE);
    if (s < 0 && P.baton) { const D = norm3(dir(P.baton)), g = F.p([-0.004, 0.05, -0.034]); S.group(0); S.cone(add3(g, D, -0.026), add3(g, D, 0.04), 0.0105, 0.0065, CORK); S.cone(add3(g, D, 0.036), add3(g, D, 0.43), 0.0052, 0.0034, STICK); S.tip = add3(g, D, 0.43); S.grip = g; }
  };
  limb(-1, P.R); limb(1, P.L); S.head = H; S.chest = chest; return S;
}

/*
 * 影子樂手：q = { kind "violin" "cello" "bass", x, y, z, yaw 面向哪裡, bow -1（弓根在弦上）～1（拉到弓尖）, up 0～1 弓舉到弦上了沒（0 = 垂著）, air 1 = 弓舉在半空中等, aim 舉著的時候弓尖朝哪裡（世界座標）, sway 身體前後 }
 * 一個人大約二十個形狀；M = { BODY, WOOD, BOW } 三種料子
 */
function player(S, M, q) {
  const F = new T(null, [q.x, q.y || 0, q.z]).at([0, 0, 0], 0, q.yaw || 0, 0), stand = q.kind === 'bass', b = q.bow || 0, up = q.up === undefined ? 1 : q.up, k = q.size || 1, sit = stand ? 0.95 : 0.5, B = F.at([0, sit, 0], 4 + (q.sway || 0) * (q.kind === 'violin' ? 5 : 1.5), 0, q.roll || 0);
  // 身體、頭、腿、椅子
  S.group(0.06); S.cone(B.p([0, 0.02, 0]), B.p([0, 0.4, 0.0]), 0.15 * k, 0.17 * k, M.BODY); S.cone(B.p([-0.13, 0.47, 0]), B.p([0.13, 0.47, 0]), 0.078, 0.078, M.BODY); S.cone(B.p([0, 0.5, 0]), B.p([0, 0.62, 0.02]), 0.055, 0.05, M.BODY); S.group(0.02); S.ell(B.at([0, 0.72, 0.035], 10, 0, q.kind === 'violin' ? -14 : -5), [0.076, 0.112, 0.094], M.BODY);
  S.group(0.03); for (const s of [1, -1]) if (stand) S.cone(F.p([s * 0.09, 0.95, 0]), F.p([s * 0.12, 0.05, 0]), 0.085, 0.05, M.BODY); else { const K = q.kind === 'cello' ? 0.33 : 0.17; S.cone(B.p([s * 0.1, 0, 0]), F.p([s * K, 0.5, 0.4]), 0.085, 0.065, M.BODY); S.cone(F.p([s * K, 0.5, 0.4]), F.p([s * (K - 0.02), 0.05, 0.36]), 0.06, 0.045, M.BODY); }
  if (!stand) { S.group(0); S.box(F.at([0, 0.45, 0]), [0.2, 0.02, 0.2], 0.015, M.BODY); S.box(F.at([0, 0.76, -0.2], -6), [0.18, 0.1, 0.012], 0.01, M.BODY); }
  let c, u, neck;      // c 弓跟弦碰到的地方、u 弓往右手那邊的方向、neck 左手按弦的地方
  if (q.kind === 'violin') { const V = B.at([0.13, 0.57, 0.12]), D = norm3([0.44, -0.04, 0.72]), at = (d) => V.p([D[0] * d, D[1] * d, D[2] * d]); const G = new T(B.R, at(0.12)).at([0, 0, 0], 0, 31, 0); S.group(0.02); S.ell(G.at([0, 0, -0.055], 0, 0, 14), [0.098, 0.028, 0.09], M.WOOD); S.ell(G.at([0, 0, 0.09], 0, 0, 14), [0.08, 0.026, 0.08], M.WOOD); S.group(0); S.cone(at(0.26), at(0.5), 0.014, 0.011, M.WOOD); S.ell(new T(null, at(0.52)), [0.02, 0.022, 0.02], M.WOOD); neck = at(0.43); c = V.p([D[0] * 0.17 + 0.0, D[1] * 0.17 + 0.045, D[2] * 0.17]); u = norm3([-0.78, -0.42, 0.42]); }
  else { const z = stand ? 1.42 : 1, L = F.at([stand ? 0.1 : 0.03, stand ? 0.32 : 0.24, stand ? 0.47 : 0.46], stand ? -14 : -20, 0, stand ? -5 : -4), at = (y, zz) => L.p([0, y * z, zz || 0]); S.group(0.05); S.ell(L.at([0, 0.16 * z, 0]), [0.215 * z, 0.19 * z, 0.075 * z], M.WOOD); S.ell(L.at([0, 0.5 * z, 0]), [0.165 * z, 0.16 * z, 0.068 * z], M.WOOD); S.cone(at(0.2), at(0.5), 0.12 * z, 0.12 * z, M.WOOD); S.group(0); S.cone(at(0.6, 0.05 * z), at(1.1, 0.03 * z), 0.02 * z, 0.016 * z, M.WOOD); S.group(0.01); S.cone(at(1.1, 0.03 * z), at(1.2, 0.0), 0.022 * z, 0.018 * z, M.WOOD); S.ell(L.at([0, 1.21 * z, 0.02 * z]), [0.026 * z, 0.032 * z, 0.032 * z], M.WOOD); for (const s of [1, -1]) S.cone(L.p([0, 1.13 * z, 0]), L.p([s * 0.07 * z, 1.13 * z, 0]), 0.007 * z, 0.01 * z, M.WOOD); S.group(0); S.cone(at(-0.02), at(-0.24 / z), 0.006, 0.005, M.WOOD); neck = at(0.84, 0.075 * z); c = at(0.36, 0.132 * z); u = norm3([-1, -0.12, 0.1]); }
  // 弓：air = 1 舉在半空中等（所有人的弓都朝同一個方向，跟 q.aim 平行），0 = 搭在弦上
  const U = add3(B.p(u), B.t, -1), bl = q.len || 0.6, s0 = mix(0.62, 0.08, clamp((b + 1) / 2)), air = q.air || 0, on = add3(add3(c, U, bl * (0.72 - s0) + 0.04), q.kind === 'violin' ? [0, (1 - up) * -0.2, 0] : [(1 - up) * -0.1, (1 - up) * -0.1, 0].map((v, i) => v + (1 - up) * 0.17 * [F.R[2], F.R[5], F.R[8]][i])), ready = B.p(stand ? [-0.34, 0.52, 0.2] : [-0.31, 0.6, 0.18]);
  const hand = add3(lerp3(on, ready, air), [0, 0.1 * Math.sin(air * Math.PI), 0]), D2 = norm3(lerp3(add3(U, [0, (1 - up) * (q.kind === 'violin' ? 1.2 : 0.5), 0]), (q.aim || [0.2, 1, 0]).map((v) => -v), air));
  const armR = B.p([-0.17, 0.46, 0]), armL = B.p([0.17, 0.46, 0]), pol = (v) => add3(B.p(v), B.t, -1), eR = knee(armR, hand, 0.3, 0.3, pol([-0.7, -0.6, 0.1])), eL = knee(armL, neck, 0.3, 0.3, pol(q.kind === 'violin' ? [0.7, -0.7, 0.1] : [0.95, -0.25, -0.1])); S.group(0.03); S.cone(armR, eR, 0.062, 0.05, M.BODY); S.cone(eR, hand, 0.048, 0.03, M.BODY); S.group(0.012); S.ell(new T(null, hand), [0.04, 0.046, 0.04], M.BODY); S.cone(hand, add3(hand, D2, -0.075), 0.022, 0.012, M.BODY); S.group(0.03); S.cone(armL, eL, 0.056, 0.046, M.BODY); S.cone(eL, neck, 0.044, 0.03, M.BODY); S.ell(new T(null, neck), [0.036, 0.036, 0.036], M.BODY);
  S.group(0); const r0 = add3(hand, D2, 0.028), r1 = add3(hand, D2, -bl); S.cone(r0, r1, M.thin, M.thin * 0.8, q.dim ? M.DIM : M.BOW); return { hand, tip: r1, c };
}
module.exports = { maestro, player, MARK, FLESH, CLOTH, WHITE };
