'use strict';
/*
 * 選角動畫：歌利亞（暗橙）
 *   登場 60 格：燒過的戰場、濃煙，地上插著普通人大小的長矛和劍。煙裡走出來的東西一直變高，頭超出畫面；鏡頭往上抬，才看到頭盔
 *   停留 32 格（頭尾接得起來）：沉重的呼吸，肩甲、腿甲上下起伏，甲縫裡的餘火跟著亮暗
 *   出戰 15 格：把拖在身後的大劍掄起來，從鏡頭前面掃過去，畫面劇震，收黑
 */
const E = require('./engine.js'), body = require('./goliath-body.js'), { puff, glow, smear, finish, fadeIn, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project, lerp3, add3, norm3, Scene, T, tex } = E;
const RAMP = ['#060504', '#0d0a09', '#17120f', '#231b17', '#322721', '#45372e', '#5c4a3f', '#776254', '#957f6f', '#b5a192', '#d5c6b9', '#f3ebe2'], KEY = ['#5c1c06', '#b4460c', '#f0852a', '#ffc678', '#fff3dc'];
const SEG = { in: 60, stay: 32, out: 15 }, TAU = Math.PI * 2, STEP = 8, STRIDE = 1.75, STEPS = 5, STOP = STEP * STEPS, HIT = 7;
// 鏡頭很低。先平看，等他走到跟前再往上抬
function camAt(t) { const a = clamp(Math.floor((t + 2) / STEP) / STEPS), b = smooth(33, 55, Math.min(54, Math.floor(t / 2) * 2)); return { p: [0, 0.75, mix(8.6, 7.1, a)], look: [0, mix(0.92, 3.42, b), 0], fov: 38 }; }      // 每踩一步，鏡頭推近一下

// ================================================================ 動作
const REST = { root: [0, 0, 0], yaw: 0, lean: 7, twist: -5, sway: 0, hip: 1.95, breath: 0, foot: [[0.62, 0.26, 0.2], [-0.58, 0.26, -0.12]], toe: [0, 0], head: { pitch: 9, yaw: 5, roll: 0 }, heat: 0.42, hand: { p: [-1.7, 1.9, 0.25], d: [-0.4, -0.4, -0.82], side: [0.5, -0.86, 0.1], pole: [-1, -0.2, -0.4] }, left: [1.7, 1.8, 0.45] };
const copy = (o) => JSON.parse(JSON.stringify(o)), mv = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : a.map((v, i) => mix(v, b[i], k))), hold = (a, b, k) => ({ p: mv(a.p, b.p, k), d: norm3(mv(norm3(a.d), norm3(b.d), k)), side: mv(a.side, b.side, k), pole: mv(a.pole, b.pole, k) });
function poseIn(f) {
  const P = copy(REST), n = f / STEP; P.heat = 0.42 * smooth(50, 57, f);
  if (f < STOP) {      // 一步一秒：先抬腳、往前、整個人壓下去
    const i = Math.floor(n), u = n - i, st = i % 2, S = STRIDE, q = smooth(0.08, 0.78, u), pr = 0.35 * u + 0.65 * smooth(0.1, 0.95, u), z = (i + pr - STEPS) * S, pl = (0.5 - pr) * S, sw = (2 * q - 0.5 - pr) * S, up = Math.sin(q * Math.PI) * 0.34, land = u > 0.7 ? Math.sin((u - 0.7) / 0.3 * Math.PI) : 0, toe = q < 0.4 ? -26 * Math.sin(q / 0.4 * Math.PI) : 14 * Math.sin((q - 0.4) / 0.6 * Math.PI);      // 撐著的腳釘在原地，另一隻從後面跨到前面
    if (st) { P.foot = [[0.56, 0.26, pl], [-0.56, 0.26 + up, sw]]; P.toe = [0, toe]; } else { P.foot = [[0.56, 0.26 + up, sw], [-0.56, 0.26, pl]]; P.toe = [toe, 0]; }
    const lean = Math.sin(u * Math.PI) * (st ? 1 : -1); P.root = [lean * 0.1, 0, z]; P.sway = lean * -2.6; P.hip = 1.84 + 0.05 * Math.sin(u * Math.PI) - 0.07 * land; P.lean = 11 + 2.5 * land; P.twist = (st ? 6 : -6) * Math.cos(u * Math.PI); P.head = { pitch: 9 - 2 * land, yaw: -P.twist * 0.6, roll: 0 }; P.hand.p[1] += -0.08 * land; P.left = [1.66, 1.8, 0.2 + (st ? 0.35 : -0.35) * -Math.cos(u * Math.PI)]; P.hand.p[2] += (st ? 0.12 : -0.12) * Math.cos(u * Math.PI); P.breath = 0.2;
  } else {      // 停下來：後面那隻腳跟上，站定，抬起頭
    const t = f - STOP, k = smooth(0, 7, t), e = smooth(0, 5, t); P.hip = mix(1.84, 1.95, k); P.lean = mix(11, 7, k) - 2.5 * Math.sin(clamp((t - 6) / 13) * Math.PI); P.breath = mix(0.2, 0, k) + Math.sin(clamp((t - 5) / 14) * Math.PI) * 0.8; P.foot = [[mix(0.56, 0.62, k), 0.26, mix(STRIDE * 0.5, 0.2, k)], [mix(-0.56, -0.58, k), 0.26 + Math.sin(e * Math.PI) * 0.14, mix(-STRIDE * 0.5, -0.12, e)]];
    P.left = lerp3([1.66, 1.8, 0.55], REST.left, k); P.twist = mix(6, -5, k); P.head = { pitch: mix(9, 24, smooth(0, 5, t)) - 15 * smooth(9, 17, t), yaw: mix(-3.6, 5, k), roll: 0 }; P.root = [0, 0, 0]; P.hand.p[2] += -0.12 * (1 - k); }
  return P;
}
function poseStay(f) { const P = copy(REST), a = f / SEG.stay * TAU, b = 0.5 - 0.5 * Math.cos(a); P.breath = b; P.lean = 7 - b * 3.4; P.head.pitch = 9 - b * 1.5; P.hip += b * 0.02; P.heat = 0.42 + b * 0.4; P.hand.p[1] += b * 0.05; P.left[1] += b * 0.05; P.left[0] += b * 0.02; return P; }
// 出戰：身體往右後擰、劍從背後拖起來 → 跨一步，整個人轉過去的一刀從鏡頭前掃過
const H0 = REST.hand, BACK = { p: [-1.86, 1.85, -0.5], d: [-0.6, -0.26, -0.76], side: [0.3, -0.9, 0.2], pole: [-1, 0, -0.5] }, WIND = { p: [-2.0, 2.2, -0.25], d: [-0.9, -0.12, -0.42], side: [0, -1, 0.1], pole: [-0.8, 0.2, -0.8] }, S1 = { p: [-1.7, 2.12, 0.95], d: [-0.55, -0.06, 0.83], side: [0.1, -1, 0], pole: [-1, 0, 0] }, S2 = { p: [0.05, 1.95, 1.65], d: [0.25, -0.04, 0.97], side: [0, -1, 0], pole: [-1, 0, 0.2] }, S3 = { p: [1.35, 1.9, 0.95], d: [0.95, 0.0, 0.3], side: [0, -1, 0], pole: [-0.4, 0, 1] };
function poseOut(f) {
  const P = copy(REST), keys = [[0, H0], [2, BACK], [4.6, WIND], [5.4, WIND], [6.1, S1], [HIT, S2], [HIT + 1, S3], [99, S3]]; let i = 0; while (f > keys[i + 1][0]) i++; P.hand = hold(keys[i][1], keys[i + 1][1], (f - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
  const w = smooth(0, 4.6, f), g = smooth(5.2, HIT + 1, f); P.twist = -5 - 34 * w + 88 * g; P.lean = mix(mix(7, 3, w), 20, g); P.hip = mix(1.95 - 0.1 * w, 1.74, g); P.root = [0, 0, 0.9 * g]; P.head = { pitch: mix(9, 14, w), yaw: -P.twist * 0.62, roll: 0 }; P.foot = [[mix(0.62, 0.66, w), 0.26 + 0.1 * Math.sin(clamp((f - 4.4) / 2) * Math.PI), mix(mix(0.2, 0.05, w), 0.75, g)], [mix(-0.58, -0.66, w), 0.26, mix(mix(-0.12, -0.5, w), -1.2, g)]]; P.left = lerp3(lerp3(REST.left, [1.5, 2.3, 0.9], w), [1.8, 1.7, -0.7], g); P.heat = mix(0.42, 1, w); P.breath = w * (1 - g); if (f > HIT + 1) { const e = smooth(HIT + 1, 13, f); P.lean += e * 5; P.hip -= e * 0.12; P.twist += e * 8; P.hand.p = add3(P.hand.p, [0.12, -0.12, -0.15], e); P.hand.d = norm3(add3(P.hand.d, [0, -0.16, -0.3], e)); } return P;
}

// ================================================================ 戰場：燒焦的地、插著的長矛、斷劍、盾、倒下的旗（都是普通人的大小）
const lie = (x, z) => (fbm(x * 0.45 + 2, 0.3, z * 0.45) - 0.5) * 0.7 * smooth(0.8, 3.2, Math.abs(x) + Math.max(0, z - 2) * 0.2) + (fbm(x * 2.2, 1, z * 2.2) - 0.5) * 0.12 + (n3(x * 12, 3, z * 12) - 0.5) * 0.018;
// 還在燒的火：一撮一撮的根，熱氣往上捲。src = [[x, y, 高, 半寬, 往旁邊飄多少], …]，t 整輪接得起來
const wave = (x, y, z) => n3(x, y, z) * 0.62 + n3(x * 2 + 11, y * 2, z + 5) * 0.38;
function fire(out, src, t, o) {
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (const s of src) { x0 = Math.min(x0, s[0] - s[3] * 2 - Math.abs(s[4] || 0)); x1 = Math.max(x1, s[0] + s[3] * 2 + Math.abs(s[4] || 0)); y0 = Math.min(y0, s[1] - s[2] * 1.2); y1 = Math.max(y1, s[1] + s[3] * 0.7); }
  const sc = o.cell, tt = ((t % 1) + 1) % 1 * 32, k = o.k === undefined ? 1 : o.k; if (k <= 0) return;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x1); x++) {
    const p = y * W + x; if (o.z !== undefined && out.Z[p] < o.z) continue; let h = 0; const wob = wave(x / sc / 1.6 + 3, y / sc * 0.45 + tt, o.seed || 0) - 0.5;
    for (const s of src) { const v = (s[1] - y) / s[2]; if (v < -s[3] / s[2] * 0.7 || v > 1.15) continue; const vv = Math.max(0, v), u = Math.abs(x + 0.5 - s[0] - (s[4] || 0) * vv * (0.4 + 0.6 * vv) + wob * s[3] * 2.4 * vv) / s[3], wd = v < 0 ? Math.sqrt(Math.max(0, 1 - Math.pow(v * s[2] / s[3] / 0.7, 2))) : Math.pow(Math.max(0, 1 - vv / 1.1), 0.75) * (1 + 0.35 * Math.sin(Math.min(1, vv * 1.6) * Math.PI)), q = (wd - u) * (1 - 0.5 * vv); if (q > h) h = q; }
    if (h <= 0) continue; const n = wave(x / sc, y / sc * 0.5 + tt, (o.seed || 0) + 2), g = h * 1.2 + (n - 0.58) * 1.3; if (g < 0.1) continue; const a = clamp(g < 0.34 ? 0.24 + (g - 0.1) * 0.7 : g < 0.78 ? 0.41 + (g - 0.34) * 0.72 : 0.73 + (g - 0.78) * 0.62) * k; if (a > out.A[p]) out.A[p] = a;
  }
}
const FIRES = [[-3.9, -7.4, 0.62, 1], [2.6, -10.5, 0.36, 3], [-7.6, -12, 0.8, 5], [5.2, -6.4, 0.5, 7]];
let base = null; const cache = new Map();
function field() {
  const S = new Scene(), r = rng(29), WOOD = S.mat({ a: 0.12, b: 0.02, tex: (x, y, z) => { const g = n3(x * 40, y * 5, z * 40); tex(g, 0.6 + g * 0.6); } }), IR = S.mat({ a: 0.26, s: 0.5, p: 12, b: 0.02, tex: (x, y, z) => { const g = fbm(x * 9, y * 9, z * 9); tex(g, 0.7 + g * 0.6); } }), CL = S.mat({ a: 0.12, b: 0.02, tex: (x, y, z) => { const g = Math.sin(x * 40) * 0.4 + n3(x * 12, y * 12, z * 12); tex(g, 0.6 + g * 0.4); } }), G = (x, z) => lie(x, z);
  const spear = (x, z, ax, az, L) => { const f = new T(null, [x, G(x, z) - 0.15, z], ax, 0, az).at([0, 0, 0], ax, 0, az); S.group(0); S.cone(f.p([0, 0, 0]), f.p([0, L, 0]), 0.02, 0.018, WOOD); if (r() < 0.75) { S.cone(f.p([0, L - 0.02, 0]), f.p([0, L + 0.1, 0]), 0.026, 0.045, IR); S.cone(f.p([0, L + 0.1, 0]), f.p([0, L + 0.34, 0]), 0.045, 0.003, IR); } };
  const sword = (x, z, ax, az) => { const f = new T(null, [x, G(x, z), z]).at([0, 0, 0], ax, r() * 90, az); S.group(0); S.box(f.at([0, 0.3, 0]), [0.032, 0.42, 0.008], 0.006, IR); S.box(f.at([0, 0.72, 0]), [0.13, 0.018, 0.018], 0.012, IR); S.cone(f.p([0, 0.72, 0]), f.p([0, 0.92, 0]), 0.018, 0.018, WOOD); S.ell(f.at([0, 0.94, 0]), [0.032, 0.032, 0.032], IR); };
  for (const [x, z, a, b, L] of [[-2.25, 1.6, 8, 12, 2.0], [-3.1, -0.6, -6, -9, 2.2], [2.5, 0.9, 5, -16, 1.9], [3.3, -2.4, -8, 10, 2.3], [-1.9, -4.4, 4, -14, 2.0], [2.0, -5.6, -4, 6, 2.1], [-4.6, -5, 6, 11, 2.2], [4.8, -6.6, 0, -8, 2.2], [-3.4, -9, 3, 7, 2.2], [3.0, -10.5, -5, -10, 2.2], [-6.4, -8.4, 0, 14, 2.3], [6.6, -3.4, 6, -12, 2.1], [-5.4, 0.6, 4, -13, 2.1], [1.35, -9.2, 2, 12, 2.1]]) spear(x, z, a, b, L);
  for (const [x, z, a, b] of [[1.75, 2.3, 10, 9], [-1.45, 2.9, -8, -13], [3.9, 0.4, 6, 15], [-4.0, 1.1, -12, 10], [2.7, -3.9, 5, -11], [-2.7, -2.6, 9, 13]]) sword(x, z, a, b);
  S.group(0); for (const [x, z, a, b] of [[-2.9, 2.6, 62, 20], [3.1, 2.0, -58, -30], [-1.2, -6.4, 66, 10]]) { const f = new T(null, [x, G(x, z) + 0.12, z]).at([0, 0, 0], a, b, 0); S.ell(f, [0.4, 0.4, 0.09], IR); S.ell(f.at([0, 0, 0.09]), [0.1, 0.1, 0.06], IR); }
  for (const [x, z] of [[1.15, 3.1], [-3.6, 3.1], [2.3, -1.7]]) S.ell(new T(null, [x, G(x, z) + 0.08, z]).at([0, 0, 0], 30, 40, 70), [0.15, 0.19, 0.17], IR, -0.09);      // 頭盔
  { const f = new T(null, [-3.75, -0.2, -2.2]).at([0, 0, 0], 4, 0, 9); S.cone(f.p([0, 0, 0]), f.p([0, 3.5, 0]), 0.03, 0.026, WOOD); S.cone(f.p([-0.1, 3.4, 0]), f.p([0.95, 3.32, 0]), 0.022, 0.02, WOOD); S.sdf(f.at([0.45, 3.3, 0]), (x, y, z) => { const v = -y, i = Math.floor(x * 9 + 20), L = 1.2 - 0.75 * n3(i * 0.7, 2, 3) + Math.sin(x * 21) * 0.05; return Math.max(Math.abs(z - 0.04 * Math.sin(x * 8 + v * 3)) - 0.012, Math.abs(x) - 0.42 + v * 0.05, y, (v - L) * 0.5); }, 1.4, CL, 0.6); }
  return S;
}
const LOOK = { key: { d: [-0.6, 0.75, 0.55], i: 1.12, soft: 7 }, fill: { d: [0.35, -0.12, 1], i: 0.4 }, rim: { d: [0.35, 0.25, -0.75], i: 3.0 }, amb: 0.24, ground: lie, gmat: 0.36, gkey: 1.0, gamb: 1.3, far: 60 };

// 畫面上的一點 → 世界裡的方向
function ray(cam) { const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360), sc = cam.shift || [0, 0]; return (x, y) => { const a = (x + 0.5 - W / 2 - sc[0]) / foc, b = -(y + 0.5 - H / 2 - sc[1]) / foc; return [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b]; }; }
// 煙：站在原地的幾道煙幕，離鏡頭近的先蓋上去。他從後面走過來，一道一道穿過去。[離多遠, 多濃, 樣子, 多亮]
const VEIL = [[2.6, 0.3, 3, 0.3], [-1.2, 0.42, 11, 0.5], [-3.6, 0.55, 19, 0.6], [-6, 0.66, 27, 0.68], [-9, 0.76, 35, 0.74], [-13, 0.8, 44, 0.78]];
function stageAt(cam, ss) {
  const key = cam.p.join() + cam.look.join() + ss + (cam.shift || ''); if (cache.has(key)) return cache.get(key); base = base || field(); const a = E.frame(), plain = E.frame(), dir = ray(cam), veil = [], sky = new Float32Array(N);
  E.render(base, cam, Object.assign({}, LOOK, { ss }), a); E.render(new Scene(), cam, Object.assign({}, LOOK, { ss: 1 }), plain);
  // 天：低低的濃煙，地平線後面燒著的亮光（在他背後）
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = dir(x, y), u = d[0] / -d[2], v = d[1] / -d[2], c = fbm(u * 5 + 3, v * 7 - u, 2.2), g = Math.exp(-u * u * 9 - Math.pow((v - 0.2) / 0.36, 2)); sky[y * W + x] = clamp(0.14 + g * 0.72 + (c - 0.5) * 0.5 * (0.3 + g)); }
  for (const [z, k, seed, lum] of VEIL) { const m = new Float32Array(N), l = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = dir(x, y); if (d[2] >= 0) continue; const t = (z - cam.p[2]) / d[2], X = d[0] * t, Y = cam.p[1] + d[1] * t; if (Y < -0.6) continue; const n = fbm(X * 0.42 + seed, Y * 0.36 - X * 0.1, seed * 0.3), low = smooth(5.5, 0.2, Y), g = Math.exp(-Math.pow(X / 3.6, 2) - Math.pow((Y - 2.6) / 3.2, 2)); m[y * W + x] = clamp(smooth(0.3, 0.68, n + low * 0.2) * k * (0.45 + 0.55 * low) * smooth(-0.6, 0.1, Y)); l[y * W + x] = lum * (0.3 + 0.9 * g) + (n - 0.5) * 0.26 * (0.4 + g); } veil.push({ z, m, l }); }
  const v = { a, plain, veil, sky }; if (cache.size > 2) cache.clear(); cache.set(key, v); return v;
}

// 他在畫面上佔哪一塊（影子往右邊多留一點），其他地方不用算
function bounds(S, cam) { let a = W, b = 0, c = H, d = 0; for (const q of S.q) { const p = project(cam, [q.cx, q.cy, q.cz]); if (p[2] < q.B + 0.1) return [0, 0, W, H]; const r = q.B * p[3] * 1.15 + 3; a = Math.min(a, p[0] - r); b = Math.max(b, p[0] + r); c = Math.min(c, p[1] - r); d = Math.max(d, p[1] + r); } const g = project(cam, [0, 0, S.root[2]])[3]; return [Math.max(0, Math.floor(a)), Math.max(0, Math.floor(c)), Math.min(W, Math.ceil(b + g * 2.2)), Math.min(H, Math.ceil(d + 4))]; }

function draw(seg, f, o) {
  o = o || {}; const ss = o.ss || 1, P = seg === 'in' ? poseIn(f < STOP ? f : f & ~1) : seg === 'stay' ? poseStay(f & ~1) : poseOut(f), cam = camAt(seg === 'in' ? f : 60), S = body(P), I = S.info, out = E.frame(), him = E.frame();
  if (seg === 'out' && f >= HIT - 1) cam.shift = [[5, -2], [-13, 9], [11, -8], [-7, 5], [4, -3], [-2, 1], [0, 0], [0, 0], [0, 0]][f - HIT + 1];
  const B = stageAt(cam, ss); const box = bounds(S, cam); if (box[2] > box[0] && box[3] > box[1]) E.render(S, cam, Object.assign({}, LOOK, { ss, only: box }), him);
  const seen = seg === 'in' ? smooth(3, 21, f) : 1;      // 一開始只有煙
  for (let p = 0; p < N; p++) {
    let l = B.a.L[p]; const z0 = B.a.Z[p]; if (z0 > 1e8) l = B.sky[p]; else if (B.a.M[p] < 128 && him.M[p] < 128 && B.plain.L[p] > 0.004 && him.L[p] > 0) l *= clamp(him.L[p] / B.plain.L[p]);
    const m = him.M[p] / 255 * seen, zb = z0 > 1e8 ? 1e9 : z0, hz = him.Z[p]; let h = him.L[p], ha = him.A[p];
    for (let i = B.veil.length - 1; i >= 0; i--) { const V = B.veil[i], d = cam.p[2] - V.z, k = V.m[p]; if (k <= 0) continue; if (d < zb) l = mix(l, V.l[p], k * smooth(0, 1.2, zb - d)); if (m > 0 && d < hz) { const q = k * smooth(0, 1.6, hz - d); h = mix(h, V.l[p], q); ha *= 1 - q; } }
    out.L[p] = clamp(m > 0 ? mix(l, h, m) : l); out.A[p] = ha; out.Z[p] = Math.min(zb, hz); out.M[p] = him.M[p];
  }
  if (seg === 'in') for (let i = 0; i < STEPS; i++) { const u = (f - i * STEP - 6) / 7; if (u < 0 || u >= 1) continue; const q = project(cam, [i % 2 ? -0.56 : 0.56, 0.05, (i + 1.5 - STEPS) * STRIDE]); for (const e of [1, -1]) puff(out, q[0] + e * (0.3 + u * 0.7) * q[3], q[1] - u * 0.14 * q[3], (0.36 + u * 0.7) * q[3], (0.14 + u * 0.3) * q[3], (1 - u) * 0.62 * seen, i * 3 + e + u, 0.42); }      // 腳踩下去揚起的灰
  // 遠處還在燒的幾小撮火
  const loop = (seg === 'in' ? f - SEG.in : f) / SEG.stay; for (const [x, z, h, sd] of FIRES) { const q = project(cam, [x, lie(x, z), z]); if (q[2] < 1 || q[1] > H + 40) continue; const hh = h * q[3]; const keep = Float32Array.from(out.L); glow(out, q[0], q[1] - hh * 0.4, hh * 2.6, 0.12, 0); for (let p = 0; p < N; p++) if (out.Z[p] < q[2] - 0.9) out.L[p] = keep[p];      // 火光不蓋到前面的東西
    fire(out, [[q[0], q[1], hh, hh * 0.3, hh * 0.2], [q[0] - hh * 0.4, q[1] + 1, hh * 0.55, hh * 0.24, hh * 0.1], [q[0] + hh * 0.42, q[1] + 1, hh * 0.45, hh * 0.22, hh * 0.1]], loop, { cell: Math.max(2.2, hh * 0.2), seed: sd, k: 0.62, z: q[2] - 0.9 }); }
  if (seg === 'out' && f >= HIT - 1) {      // 掃過去：刀光、被帶起來的煙浪、火星
    if (f === HIT) smear(out, [-40, 262], [250, 372], [606, 62], 0.05, 0.98, 0.8, 16, 62); if (f === HIT + 1) smear(out, [60, 330], [430, 330], [700, 120], 0.25, 1, 0.62, 20, 74);
    const t = f - HIT; if (t >= 1) { const k = Math.min(1, t / 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, u = (x - 330 - t * 34) / (250 + t * 60), v = (y - 330 + t * 14) / (90 + t * 46), q = 1 - u * u - v * v; if (q <= 0) continue; const n = fbm((x - t * 46) / 52, y / 34 + t * 0.3, 5 + t * 0.4), c = clamp(q * 1.5) * smooth(0.34, 0.68, n + q * 0.2) * (0.35 + 0.5 * k); out.L[p] = mix(out.L[p], 0.2 + n * 0.32, c); out.A[p] *= 1 - c * 0.8; } }
    const r = rng(47); for (let i = 0; i < 46; i++) { const a = r(), v = 60 + r() * 150, x0 = 90 + r() * 430, y0 = 250 - a * 120 + r() * 60, tt = t + 0.6 - r() * 0.8; if (tt <= 0 || tt > 4) continue; const x = x0 + v * tt * 0.62, y = y0 - (30 + r() * 60) * tt + 11 * tt * tt, L = Math.max(1, 7 - tt * 2); for (let j = 0; j < L; j++) { const X = Math.round(x - j * 1.6), Y = Math.round(y + j * 0.5); if (X >= 0 && Y >= 0 && X < W && Y < H) out.A[Y * W + X] = Math.max(out.A[Y * W + X], (0.85 - tt * 0.15) * (1 - j / L)); } }
    const dk = [1, 1, 0.94, 0.84, 0.7, 0.62, 0.6, 0.6, 0.6][f - HIT + 1]; for (let p = 0; p < N; p++) out.L[p] *= dk; }
  return finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.8);
}
module.exports = { id: 'goliath', RAMP, KEY, SEG, FX: 'ember', draw };
