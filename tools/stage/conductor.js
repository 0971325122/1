'use strict';
/*
 * 選角動畫：樂團指揮（銀白）
 *   登場 56 格：坐滿影子的樂池，各自拉著弓在調音。他從後面走出來，調音停了；走上指揮台，舉起指揮棒，所有的弓一起舉到弦上，全場安靜
 *   停留 32 格（頭尾接得起來）：指揮棒停在空中，影子樂手一動也不動地等著他。只有呼吸、燕尾、棒尖的一點光
 *   出戰 15 格：吸一口氣、揮下指揮棒，所有弓同時拉動
 * 造型照對戰中的樣子，人在 conductor-body.js。
 */
const E = require('./engine.js'), { maestro, player, MARK, FLESH, CLOTH, WHITE } = require('./conductor-body.js'), { finish, fadeIn, fadeOut, step, glow, smear } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, Scene, T, project, lerp3, norm3, add3 } = E;
const RAMP = ['#04050a', '#090c14', '#101520', '#181f2f', '#232c40', '#323d54', '#465269', '#5f6b82', '#7f8a9f', '#a3adbe', '#c5ccd8', '#e0e4eb'], KEY = ['#4f5f7e', '#93a4c4', '#cfdaed', '#eef4ff', '#ffffff'];
const SEG = { in: 56, stay: 32, out: 15 }, TAU = Math.PI * 2, PAGE = 0.02, WALK = 10, PER = 4, STEPS = 5, UP = WALK + STEPS * PER, HIT = 7;      // WALK：第幾格開始走、UP：踏上指揮台、HIT：棒子落下
function camAt(t) { const k = step(t, 52); return { p: [0, mix(1.8, 1.62, k), mix(6.7, 3.95, k)], look: [0, mix(1.4, 1.66, k), 0], fov: 26 }; }

// ================================================================ 動作
const HOLD = { p: [-0.37, 1.58, 0.27], back: [-0.6, 0.3, -0.5], curl: [0.28, 0.85, 0.95, 1], thumb: 0.9, pole: [-1, -0.75, 0.1] }, LEFT = { p: [0.38, 1.44, 0.32], ax: 6, ay: -22, az: -12, curl: [0.1, 0.2, 0.32, 0.4], thumb: 0.15, spread: 0.12, pole: [1, -0.8, 0.05] }, BATON = norm3([0.4, 0.74, 0.42]);
const mv = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), hand = (a, b, k) => { const o = { p: mv(a.p, b.p, k), pole: mv(a.pole, b.pole, k), curl: mv(a.curl, b.curl, k), spread: mix(a.spread || 0.06, b.spread || 0.06, k) }; if (a.back) o.back = mv(a.back, b.back, k); for (const q of ['ax', 'ay', 'az', 'thumb']) o[q] = mix(a[q] || 0, b[q] || 0, k); return o; };
const REST = () => ({ root: [0, 0.326, 0], yaw: 0, hip: 0.985, lean: 1, twist: 0, breath: 0, w: 0, head: { yaw: -4, pitch: 5, roll: 0 }, foot: [[0.12, 0.07, 0.03], [-0.12, 0.07, 0]], R: hand(HOLD, HOLD, 0), L: hand(LEFT, LEFT, 0), baton: BATON });
const DOWNR = { p: [-0.3, 0.93, 0.1], back: [-1, 0, 0], curl: [0.28, 0.85, 0.95, 1], thumb: 0.9, pole: [-0.6, -0.4, -0.7] }, DOWNL = { p: [0.31, 0.92, 0.06], ax: 176, ay: 0, az: -4, curl: [0.35, 0.4, 0.45, 0.5], thumb: 0.4, pole: [0.6, -0.4, -0.7] };
const BEHIND = 0.78, FROM = [2.1, 0, -1.2], MIDP = [0.9, 0, -0.85];      // 從右後方兩排樂手中間的走道出來
const pathAt = (k) => { const v = 1 - k; return [v * v * FROM[0] + 2 * v * k * MIDP[0], 0, v * v * FROM[2] + 2 * v * k * MIDP[2] - k * k * BEHIND]; };
function poseIn(f) {
  const P = REST(); P.w = (f - SEG.in) / SEG.stay; if (f < WALK) return null; const n = (f - WALK) / PER;
  if (f < UP) {
    const i = Math.floor(n), u = n - i, k = (i + u) / STEPS, p = pathAt(k), q = pathAt(Math.min(1, k + 0.02)), o = pathAt(k - 0.02), st = i % 2, L = 0.3, plant = L * (1 - 2 * u), swing = mix(-L, i === STEPS - 1 ? 0.02 : L, smooth(0.1, 0.95, u)), hi = Math.sin(smooth(0.05, 0.95, u) * Math.PI) * 0.09, bob = 0.018 * Math.cos(u * TAU);
    P.root = p; P.yaw = Math.atan2(q[0] - o[0], q[2] - o[2]) * 180 / Math.PI; P.hip = 0.95 - bob; P.lean = 4; P.foot = st ? [[0.09, 0.07, plant], [-0.09, 0.07 + hi, swing]] : [[0.09, 0.07 + hi, swing], [-0.09, 0.07, plant]]; const sw = Math.cos(u * Math.PI) * (st ? 1 : -1); P.R = hand(DOWNR, DOWNR, 0); P.L = hand(DOWNL, DOWNL, 0); P.R.p = add3(DOWNR.p, [0, 0, 0.14 * sw]); P.L.p = add3(DOWNL.p, [0, 0, -0.14 * sw]); P.baton = norm3([-0.1, -0.5, 0.85]); P.twist = sw * 4; P.head = { yaw: 0, pitch: 4, roll: 0 }; P.tail = 5; return P;
  }
  // 踏上指揮台：左腳先抬過台階的邊、踩上去，身體跟上，右腳再上來。腳的位置用世界座標算，才不會陷進台階
  const TOP = 0.326, y0 = Math.atan2(pathAt(1)[0] - pathAt(0.98)[0], pathAt(1)[2] - pathAt(0.98)[2]) * 180 / Math.PI, a = smooth(UP + 0.8, UP + 4, f), b = smooth(UP + 2, UP + 6, f), rise = smooth(39, 48, f), rl = smooth(41, 50, f);
  const E0 = pathAt(1), yaw = mix(y0, 0, b); P.root = [mix(E0[0], 0, a), TOP * a, mix(-BEHIND, 0, smooth(UP, UP + 5.4, f))]; P.yaw = yaw; P.hip = 0.985 - 0.05 * Math.sin(a * Math.PI); P.tail = 5 * (1 - b); P.lean = mix(4, 1, b) + 5 * Math.sin(a * Math.PI);
  const sideOf = (s, r, y) => { const c = Math.cos(y * Math.PI / 180), n = Math.sin(y * Math.PI / 180); return [r[0] + c * s, r[1], r[2] - n * s]; }, hop = (p, q, u) => { const h = Math.max(p[1], q[1]) + 0.07; return [mix(p[0], q[0], smooth(0.15, 1, u)), u < 0.45 ? mix(p[1], h, smooth(0, 0.45, u)) : mix(h, q[1], smooth(0.62, 1, u)), mix(p[2], q[2], smooth(0.22, 1, u))]; };
  const S0 = [E0[0], 0, -BEHIND], L0 = sideOf(0.09, S0, y0), R0 = sideOf(-0.09, S0, y0), L1 = [0.12, TOP, 0.03], R1 = [-0.12, TOP, 0], U = (x0, x1) => clamp((f - x0) / (x1 - x0)), wl = add3(f < UP + 2.6 ? hop([L0[0], 0, L0[2]], [L1[0], TOP, -0.2], U(UP, UP + 2.4)) : hop([L1[0], TOP, -0.2], L1, U(UP + 4.6, UP + 6.4)).map((v, i) => (i === 1 ? TOP + (v - TOP) * 0.5 : v)), [0, 0.07, 0]), wr = add3(hop([R0[0], 0, R0[2]], R1, U(UP + 2.4, UP + 5)), [0, 0.07, 0]);
  const loc = (q) => { const c = Math.cos(yaw * Math.PI / 180), n = Math.sin(yaw * Math.PI / 180), d = add3(q, P.root, -1); return [c * d[0] - n * d[2], d[1], n * d[0] + c * d[2]]; }; P.foot = [loc(wl), loc(wr)];
  // 先低頭，兩手慢慢抬起來
  P.head = { yaw: mix(0, -4, rise), pitch: mix(4, 14, smooth(UP + 4, 39, f)) - 9 * smooth(42, 50, f), roll: 0 }; const DB = norm3(mv([-0.1, -0.5, 0.85], [-0.02, -0.88, 0.47], b)), MR = { p: [-0.33, 1.3, 0.34], back: [-0.5, 0.85, -0.2], curl: [0.28, 0.85, 0.95, 1], thumb: 0.9, pole: [-1, -0.6, -0.2] }, ML = { p: [0.32, 1.24, 0.34], ax: 60, ay: -20, az: -10, curl: [0.2, 0.3, 0.4, 0.45], thumb: 0.2, spread: 0.1, pole: [1, -0.6, -0.2] };
  P.R = rise < 0.5 ? hand(DOWNR, MR, rise * 2) : hand(MR, HOLD, rise * 2 - 1); P.L = rl < 0.5 ? hand(DOWNL, ML, rl * 2) : hand(ML, LEFT, rl * 2 - 1); P.baton = rise < 0.5 ? norm3(mv(DB, [0.3, 0.25, 0.9], rise * 2)) : norm3(mv([0.3, 0.25, 0.9], BATON, rise * 2 - 1)); return P;
}
const HIGH = { p: [-0.33, 1.72, 0.18], back: [-0.5, 0.5, -0.6], curl: [0.28, 0.85, 0.95, 1], thumb: 0.9, pole: [-1, -0.4, 0.1] }, LOWR = { p: [-0.42, 1.12, 0.42], back: [-0.3, 1, 0.3], curl: [0.28, 0.85, 0.95, 1], thumb: 0.9, pole: [-1, -0.2, -0.4] }, HIGHL = Object.assign({}, LEFT, { p: [0.38, 1.6, 0.24], ax: -10 }), LOWL = { p: [0.46, 1.16, 0.4], ax: 80, ay: -26, az: 0, curl: [0.15, 0.2, 0.25, 0.3], thumb: 0.1, spread: 0.16, pole: [1, -0.2, -0.4] };
function poseOut(f) {
  const P = REST(), up = smooth(0, 4, f), dn = smooth(5, HIT, f), after = smooth(HIT, HIT + 4, f); P.w = f / 20; P.R = f < 5 ? hand(HOLD, HIGH, up) : hand(HIGH, LOWR, dn); P.L = f < 5 ? hand(LEFT, HIGHL, up) : hand(HIGHL, LOWL, dn); const B1 = norm3([0.72, 0.62, 0.05]), B2 = norm3([-0.12, -0.42, 0.9]); P.baton = f < 5 ? norm3(mv(BATON, B1, up)) : norm3(mv(B1, B2, dn));
  P.R.p = add3(P.R.p, [-0.06 * after, 0.05 * after, 0]); P.L.p = add3(P.L.p, [0.05 * after, 0.05 * after, 0]); P.lean = mix(1 - 3 * up, 15, dn) - 4 * after; P.hip = 0.985 + 0.015 * up - 0.06 * dn + 0.03 * after; P.breath = up * (1 - dn) * 1.2; P.head = { yaw: -4 + 4 * dn, pitch: mix(5 - 6 * up, 10, dn), roll: 5 * dn }; P.twist = -7 * dn; P.tail = 14 * dn - 5 * after; P.sway = 1 + dn * 2; return P;
}

// ================================================================ 樂手坐在哪裡：[樂器, x, z, 往上墊高, 面向哪裡（度）, 種子]
const AIR = norm3([-0.3, 1, 0.05]);
const SEATS = [      // 最後一欄：弓只露出一條暗暗的亮邊
  ['violin', -0.88, 0.95, 0, 150, 0], ['cello', 0.92, 0.9, 0, -150, 0], ['violin', -1.32, -0.15, 0.05, 108, 1], ['violin', 1.46, 0.0, 0.05, -108, 1],
  ['cello', -0.92, -1.38, 0.28, 26, 0], ['violin', 0.72, -1.94, 0.3, -22, 0], ['bass', -1.36, -2.1, 0.3, 34, 1], ['bass', 1.42, -2.6, 0.3, -30, 0],
  // 下面這些只有登場的遠景看得到（坐滿整個樂池），推近以後都在畫面外
  ['violin', -1.02, 2.1, 0, 160, 0], ['cello', 1.05, 2.05, 0, -160, 0], ['violin', -1.85, 1.5, 0, 132, 0], ['violin', 1.9, 1.45, 0, -132, 1], ['violin', -2.25, 0.3, 0.05, 100, 1], ['cello', 2.3, 0.35, 0.05, -100, 0], ['violin', -2.15, -1.1, 0.25, 60, 0], ['violin', 2.75, -0.7, 0.2, -70, 1], ['bass', -2.4, -2.3, 0.3, 40, 0], ['bass', 2.5, -2.4, 0.3, -40, 1]
];
function orchestra(state, cam) {      // state(i) = { bow, up, sway }；鏡頭看不到的人不用畫
  const S = new Scene(), M = { BODY: S.mat({ name: 'body', a: 0.1, s: 0.05, p: 6 }), WOOD: S.mat({ name: 'wood', a: 0.13, s: 0.5, p: 12 }), BOW: S.mat({ name: 'bow', a: 0.6, tex: () => E.tex(0, 1, PAGE * 3) }), DIM: S.mat({ name: 'bow', a: 0.6, tex: () => E.tex(0, 1, PAGE * 2) }), thin: 0.0052 }, DESK = S.mat({ name: 'desk', a: 0.08, s: 0.2 }), SHEET = S.mat({ name: 'desk', a: 0.8, tex: (x, y) => { const r = (y + 0.5) / 0.045, k = r - Math.floor(r), st = Math.abs(x) < 0.15 && k > 0.3 && k < 0.72 ? 1 : 0, nt = st && n3(x * 90, Math.floor(r) * 7, 3) > 0.62 ? 1 : 0; E.tex(0, 1, PAGE * (Math.abs(x) < 0.004 ? 0.45 : 1 - 0.28 * st - 0.42 * nt)); } }), LAMP = S.mat({ em: 0.8 }), PODIUM = S.mat({ name: 'podium', a: 0.16, s: 0.14, p: 8, b: 0.01, tex: (x, y, z) => { const g = n3(x * 6, y * 60, z * 40); E.tex(g, 0.8 + g * 0.3, CLOTH); } }), RAIL = S.mat({ a: 0.4, s: 1, p: 14 });
  S.group(0); S.box(new T(null, [0, 0.14, 0]), [0.56, 0.18, 0.46], 0.02, PODIUM); S.box(new T(null, [0, 0.31, 0]), [0.58, 0.014, 0.48], 0.01, PODIUM);
  S.lamps = []; S.bows = []; SEATS.forEach(([kind, x, z, y, yaw, dim], i) => {
    const at = project(cam, [x, 1, z]); if (at[2] < 0.6 || Math.abs(at[0] - W / 2) > W / 2 + at[3] * 0.75) { S.bows.push(null); return; }
    const st = state(i, kind), pl = player(S, M, { kind, x, y, z, yaw, bow: st.bow, up: st.up, air: st.air, aim: AIR, dim, sway: st.sway, roll: st.roll }); S.bows.push([pl.hand, pl.tip]); if (i > 1) return;
    // 譜架：一根柱子、斜斜的板子、照著譜的小燈
    const F = new T(null, [x, y, z]).at([0, 0, 0], 0, yaw, 0), D = F.at([-0.05, 1.06, 0.66], 0, 180, 0).at([0, 0, 0], -28, 0, 0); S.group(0); S.cone(F.p([-0.05, 0, 0.69]), D.p([0, -0.04, -0.03]), 0.01, 0.008, DESK); S.box(D.at([0, 0, -0.01]), [0.2, 0.135, 0.008], 0.005, DESK); S.box(D.at([0, 0.01, 0.004]), [0.17, 0.112, 0.004], 0.002, SHEET); S.ell(D.at([0, 0.15, 0.045]), [0.034, 0.0075, 0.009], LAMP); S.lamps.push([D.p([0, 0.15, 0.045]), D.p([0, 0, 0.0]), D]); });
  return S;
}
// ================================================================ 後面的觀眾席：一層一層的包廂，全是黑的，只有正中間一盞追光燈從最後面照過來
function hall(cam) {
  const L = new Float32Array(N), c = project(cam, [0, 2.75, -9]), px = c[3]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - c[0]) / px, v = (c[1] - y - 0.5) / px, g = Math.exp(-u * u / 3.4 - v * v / 2.6), g2 = Math.exp(-u * u / 14 - v * v / 7); let l = 0.085 + 0.36 * g + 0.15 * g2 + (fbm(x / 70, y / 50, 3) - 0.5) * 0.07;
    for (let i = 0; i < 4; i++) { const yy = 0.55 - i * 0.92 + u * u * (0.045 + i * 0.012), d = v - yy; if (d > 0 || d < -0.34) continue; const e = -d / 0.34, box = Math.abs(((u * (1 + i * 0.03)) * 1.15 + 50.5) % 1 - 0.5); l = e < 0.12 ? l * 1.0 + 0.07 : e < 0.42 ? mix(l * 0.55, 0.06, 0.4) + (box > 0.46 ? 0.05 : 0) + 0.02 * Math.sin(u * 40) * (e < 0.35 ? 1 : 0) : l * 0.62; if (e > 0.45 && box > 0.465) l *= 1.35; }
    const r = Math.hypot(u, v * 1.0); l += 0.42 * Math.exp(-r * r / 0.028) + 0.13 * Math.exp(-r / 0.42); const pit = Math.exp(-u * u / 6) * smooth(-1.0, -2.3, v); l = mix(l, 0.27 + (fbm(x / 60, y / 26, 6) - 0.5) * 0.12, pit * 0.75); L[y * W + x] = l; } return L;
}
let back = null, orch = null, ORDER = null;
const lampOf = { ss: 1, key: { d: [0, 0.42, -1], i: 0.85, soft: 8 }, fill: { d: [0, -0.2, 1], i: 0.12 }, rim: { d: [0, 0.35, -1], i: 5.5 }, amb: 0.2, far: 20, fog: { k: 0.05, l: 0.27, from: 4.4 } };
// 每個人的弓：調音的時候各拉各的 → 停 → 放低 → 一起舉起來
function bows(seg, f) {
  // 調音的時候兩格動一次、身體不動：十五個人一起動很佔檔案
  if (seg === 'in' && f < 45) { const stop = 21, F = f < stop + 5 ? Math.floor(f / 2) * 2 : 99; return { key: 'in' + F, fn: (i) => { const r = n3(i * 3.7, 1, 1), t = Math.min(F, stop - 2 + (i % 3)) / (8 + r * 7) + r * 6, tri = Math.abs((t % 2) - 1) * 2 - 1, dn = smooth(stop - 1, stop + 4, F - (i % 3) * 0.3); return { bow: tri * 0.85 * (1 - dn) - 0.6 * dn, up: 1 - dn, sway: 0.2, roll: 0 }; } }; }
  if (seg === 'in' && f < 51) { const u = smooth(45, 50, f); return { key: 'up' + f, fn: () => ({ bow: -0.6, up: u, air: u, sway: 0.2 + 0.2 * u, roll: 0 }) }; }
  if (seg === 'out' && f > HIT - 3) { const dn = smooth(HIT - 2, HIT, f), a = smooth(HIT - 0.4, HIT + 3.4, f); return { key: 'out' + f, fn: (i) => ({ bow: mix(-1, 1, a), up: 1, air: 1 - dn, sway: 0.4 + 1.0 * dn, roll: 6 * a * (i % 2 ? 1 : -1) }) }; }
  return { key: 'still', fn: () => ({ bow: -0.6, up: 1, air: 1, sway: 0.4, roll: 0 }) };
}
const tone = (v) => clamp(0.24 + 0.76 * Math.pow(clamp(v / 1.8), 1.3)), white = (v) => 0.42 + 0.55 * Math.pow(clamp(v / 1.3), 0.85), flesh = (v) => 0.86 * Math.pow(clamp(v / 1.1), 0.5);      // 棒子 → 代表色；手套：色階最亮的那幾階；皮膚：陰影提亮

function draw(seg, f, o) {
  o = o || {}; const t = seg === 'in' ? f : SEG.in, cam = camAt(t), out = E.frame(), loop = (((seg === 'in' ? f - SEG.in : f) / SEG.stay) % 1 + 1) % 1, P = seg === 'in' ? poseIn(f) : seg === 'out' ? poseOut(f) : REST(), ck = Math.floor(Math.min(52, t) / 4);
  if (seg === 'stay') { const b = 0.5 - 0.5 * Math.cos(loop * TAU); P.w = loop; P.breath = b; P.head.pitch += b * 1.4; P.R.p = add3(P.R.p, [0, b * 0.006, 0]); P.L.p = add3(P.L.p, [0, b * 0.009, 0]); P.baton = norm3(add3(P.baton, [Math.sin(loop * TAU) * 0.012, 0, 0])); }
  const lit = seg === 'in' ? 0.45 + 0.55 * smooth(UP - 3, UP + 8, f) : 1, burst = seg === 'out' ? smooth(HIT - 1.5, HIT + 0.5, f) : 0;
  if (!back || back.key !== ck) back = { key: ck, L: hall(cam) };
  const bw = bows(seg, f), ok = ck + bw.key + (o.ss || 1); if (!orch || orch.key !== ok) { const S = orchestra(bw.fn, cam), B = E.frame(); B.L.set(back.L); E.render(S, cam, Object.assign({}, lampOf, { ss: o.ss || 1 }), B); orch = { key: ok, B, lamps: S.lamps, bows: S.bows }; }
  // 紙和弓：A 裡的小記號換成固定的亮度。弓平常是暗暗的銀色，一起拉動的時候才亮
  const bowL = 0.5 + 0.34 * (seg === 'out' ? smooth(HIT - 2, HIT, f) * (1 - smooth(HIT + 2, HIT + 5, f) * 0.5) : 0), dimL = seg === 'out' ? mix(0.26, bowL * 0.85, smooth(HIT - 2, HIT, f)) : 0.26, B = orch.B; for (let p = 0; p < N; p++) { let l = B.L[p], a = B.A[p]; if (a > 0 && a < CLOTH * 2) { if (l > 0.16) l = 0.16 + (l - 0.16) * 0.25; a = 0; } else if (a > 0 && a < 0.1) { const c = clamp(a / PAGE); const k = a / PAGE; l = mix(l, k < 1 ? 0.42 : k < 2 ? mix(0.42, dimL, k - 1) : mix(dimL, bowL, k - 2), c); a = 0; } out.L[p] = l + burst * 0.05 * (B.M[p] ? 0 : back.L[p]); out.A[p] = a; out.Z[p] = B.Z[p]; }
  // 弓掃過去的殘影
  if (seg === 'out' && f >= HIT - 1 && f <= HIT + 3) { const old = orchestra(bows(seg, f - 1).fn, cam).bows; orch.bows.forEach((q, i) => { if (!q) return; const [h1, t1] = q, [h0, t0] = old[i]; const ta = project(cam, t0), tb = project(cam, t1), J = Math.max(12, Math.min(90, Math.ceil(Math.hypot(tb[0] - ta[0], tb[1] - ta[1])))); for (let j = 0; j < J; j++) { const k = j / J, a = project(cam, lerp3(h0, h1, k)), b = project(cam, lerp3(t0, t1, k)), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let m = 0; m <= n; m++) { const u = m / n, x = Math.round(mix(a[0], b[0], u)), y = Math.round(mix(a[1], b[1], u)); if (x < 0 || y < 0 || x >= W || y >= H) continue; const p = y * W + x; if (out.Z[p] < mix(a[2], b[2], u) - 0.12) continue; const v = 0.1 + 0.26 * k * k * (0.4 + 0.6 * u); if (v > out.L[p]) out.L[p] = v; } } }); }
  // 譜架的小燈：一點光暈
  for (const [q, pg] of orch.lamps) { const g = project(cam, q); if (g[2] > 0.4) glow(out, g[0], g[1] + 3, 0.24 * g[3], 0.1, 0); }
  // ---- 他
  let S = null; if (P) {
    S = maestro(P); const him = E.frame(); E.render(S, cam, { ss: o.ss || 1, key: { d: [-0.5, 0.5, 0.85], i: 1.2 * lit + 0.05, soft: 9 }, fill: { d: [0.25, -0.5, 1], i: 0.8 * lit + 0.06 + burst * 0.16 }, rim: { d: [0.1, 0.4, -1], i: 2.4 + 2.6 * (seg === 'in' ? 1 - smooth(UP - 2, UP + 5, f) : 0) }, amb: 0.24 * (0.4 + 0.6 * lit), far: 14, only: seg === 'in' && f < 20 ? [130, 0, 620, H] : [130, 0, 510, H] }, him);
    const vis = seg === 'in' ? smooth(WALK - 1, WALK + 5, f) : 1; for (let p = 0; p < N; p++) { const m = him.M[p] / 255 * vis; if (m <= 0 || him.Z[p] > B.Z[p]) continue; let l = him.L[p], a = 0; const A = him.A[p]; if (A > MARK * 0.45) { const cov = Math.min(1, A / MARK); a = vis < 0.7 ? 0 : tone(l / Math.max(0.5, cov)) * clamp(cov * 1.4) * (0.3 + 0.7 * lit); l = 0.8 * lit; } else if (A > WHITE * 0.5) l = mix(l, white(l) * (0.4 + 0.6 * lit), clamp(A / WHITE)); else if (A > FLESH * 0.3) l = mix(l, flesh(l), clamp(A / FLESH)); else if (A > 0 && l > 0.2) l = mix(l, 0.2 + (l - 0.2) * 0.22, clamp(A / CLOTH)); out.L[p] = mix(out.L[p], l, m); out.A[p] = Math.max(a, out.A[p] * (1 - m)); out.M[p] = him.M[p]; }
    // 棒尖的一點光
    const tq = S.tip && project(cam, S.tip), tp = tq && Math.round(tq[1]) * W + Math.round(tq[0]); if (tq && lit > 0.5 && tq[1] > 3 && B.Z[tp] > tq[2] - 0.015 && him.Z[tp] > tq[2] - 0.015) { const q = tq, tw = seg === 'stay' ? 0.86 + 0.14 * Math.cos(loop * TAU * 2) : 1; glow(out, q[0], q[1], 13, 0.12 * lit, 0); const X = Math.round(q[0]), Y = Math.round(q[1]); for (let d = -3; d <= 3; d++) for (const [dx, dy] of [[d, 0], [0, d]]) { const x = X + dx, y = Y + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const a = [1, 0.8, 0.42, 0.24][Math.abs(d)] * lit * tw; out.A[y * W + x] = Math.max(out.A[y * W + x], a); } }
  }
  if (seg === 'out' && (f === HIT - 1 || f === HIT)) { const o0 = project(cam, maestro(poseOut(HIT - 2)).tip), o1 = project(cam, S.tip), m = [Math.min(o0[0], o1[0]) - 58, (o0[1] + o1[1]) / 2 - 24]; smear(out, o0, m, o1, f === HIT ? 0.35 : 0, 1, 0.8, 1.5, 7); }
  return finish(out, seg === 'in' ? fadeIn(f, 8) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.7);
}
module.exports = { id: 'conductor', RAMP, KEY, SEG, FX: '', draw };
