'use strict';
/*
 * 選角動畫：皮行者（骨白）
 *   登場 52 格：小屋裡一盞油燈、一面掛鏡。一個普通人背對著你整理衣領——鏡子裡的他慢了半拍。他停住了，影子沒有
 *   停留 32 格（頭尾接得起來）：他站著一動也不動，只有牆上的影子在動
 *   出戰 15 格：頭整個轉過來，身體沒有動。臉上的笑太大了。燈滅，剩下牙齒和眼睛
 */
const E = require('./engine.js'), body = require('./skinwalker-body.js'), { glow, flame, finish, fadeIn, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, project } = E;
const RAMP = ['#070605', '#0e0c0a', '#191511', '#27211a', '#383027', '#4c4236', '#625647', '#7b6d5b', '#978873', '#b5a690', '#d4c8b4', '#f1eadc'], KEY = ['#6b5230', '#b08d55', '#e2c98f', '#f6ead0', '#fffdf6'];
const SEG = { in: 52, stay: 32, out: 15 }, TAU = Math.PI * 2, ZW = -0.95, LAG = 5;      // ZW 牆有多遠、LAG 鏡子慢幾格
const LAMP = [0.44, 0.98, 0.16], MIRROR = [0.45, 1.62], ROOT = [-0.06, 0, 0];
function camAt(t, push) { const k = step(t, 48), z = mix(mix(4.7, 3.55, k), 1.95, push || 0); return { p: [mix(0.0, -0.02, push || 0), mix(mix(1.33, 1.27, k), 1.54, push || 0), z], look: [mix(0, -0.05, push || 0), mix(mix(1.33, 1.27, k), 1.58, push || 0), 0], fov: 24 }; }

// ================================================================ 動作
const COLLAR_R = { p: [-0.098, 0.236, 0.075], d: [0.3, 0.32, -0.9], n: [1, 0, 0.3], curl: 0.42, pole: [-1, -1, 0], spread: 0.9 }, COLLAR_L = Object.assign({}, COLLAR_R, { p: [0.098, 0.236, 0.075], d: [-0.3, 0.32, -0.9], n: [-1, 0, 0.3], pole: [1, -1, 0] });
const HANG_L = { p: [0.34, -0.4, 0.02], d: [0.02, -1, -0.04], n: [-0.35, 0, 1], curl: 0.26, pole: [1, 0.1, -0.5], spread: 1.3 };
const mv = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : a.map((v, i) => mix(v, b[i], k))), blend = (a, b, k) => { const o = {}; for (const i in a) o[i] = mv(a[i], b[i], k); return o; };
const REST = () => ({ root: ROOT, yaw: 168, lean: 3, sway: 0, twist: 0, twistNeck: 0, seam: 1, head: { yaw: 0, pitch: 4, roll: 0 }, smile: 0, eye: 0, breath: 0, L: HANG_L, R: COLLAR_R });
// 登場：f 可以是小數、可以小於 0。拉左邊的領子、右邊的領子、歪一下頭、左手放下來，然後整個人停住
function poseIn(f) {
  const P = REST(), tug = (c, w) => Math.exp(-Math.pow((f - c) / w, 2)), a = tug(10, 2.2) - tug(15, 2), b = tug(20, 2.2) - tug(25.5, 2), hang = smooth(33, 41, f);
  P.L = blend(COLLAR_L, HANG_L, hang); P.R = Object.assign({}, COLLAR_R); if (hang < 1) P.L = Object.assign(P.L, { p: [P.L.p[0] + 0.03 * a * (1 - hang) + Math.sin(hang * Math.PI) * 0.12, P.L.p[1] + 0.03 * a * (1 - hang), P.L.p[2] + 0.02 * a], pole: [P.L.pole[0], P.L.pole[1] + 0.55 * Math.max(0, a) * (1 - hang), P.L.pole[2]] });
  P.R.p = [P.R.p[0] - 0.03 * b, P.R.p[1] + 0.03 * b, P.R.p[2] + 0.02 * b]; P.R.pole = [-1, -1 + 0.55 * Math.max(0, b), 0]; P.head = { yaw: a * 13 - b * 13, pitch: 4 - 7 * Math.abs(a) - 7 * Math.abs(b), roll: a * 11 - b * 11 }; P.sway = a * 3 - b * 3; P.L.lift = a * 0.02; P.R.lift = b * 0.02; P.tug = [a, b];
  return P;
}
function poseOut(f) { const P = REST(), k = smooth(1, 7.5, f); P.head = { yaw: mix(0, 176, k), pitch: mix(4, -3, k), roll: mix(0, 9, smooth(5, 9, f)) }; P.twistNeck = k; P.smile = smooth(4, 8.5, f); P.eye = smooth(6, 8, f); P.R = Object.assign({}, COLLAR_R, { p: mv(COLLAR_R.p, [-0.112, 0.2, 0.05], smooth(2, 7, f)), curl: mix(0.42, 0.7, smooth(2, 7, f)) }); return P; }

// ================================================================ 牆、桌子：照油燈的遠近打光（同一個鏡頭位置只算一次）
let wallKey = '', wall = null;
function ray(cam) { const f = E.norm3(E.add3(cam.look, cam.p, -1)), r = E.norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360); return (x, y) => { const a = (x + 0.5 - W / 2) / foc, b = -(y + 0.5 - H / 2) / foc; return [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b]; }; }
function wallAt(cam) {
  const key = cam.p.join(); if (key === wallKey) return wall; const R = ray(cam), l = new Float32Array(N), X = new Float32Array(N), Y = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, d = R(x, y), t = (ZW - cam.p[2]) / d[2], wx = cam.p[0] + d[0] * t, wy = cam.p[1] + d[1] * t; X[p] = wx; Y[p] = wy;
    const bh = 0.185, row = Math.floor(wy / bh + 0.35), v = wy / bh + 0.35 - row, cut = ((n3(row * 7.3, 4, 1) * 2.4 + wx + 9) % 1.7), g = fbm(wx * 2.6 + row * 5.1, wy * 34, row * 1.7), knot = Math.exp(-Math.pow((wx - (n3(row * 3.1, 9, 2) - 0.5) * 3) / 0.035, 2) - Math.pow((v - 0.5) / 0.16, 2)), gap = smooth(0.05, 0.015, Math.min(v, 1 - v)) + smooth(0.014, 0.005, Math.min(cut, 1.7 - cut)), nail = Math.hypot(Math.min(cut, 1.7 - cut) - 0.035, (Math.abs(v - 0.5) - 0.3) * bh) < 0.007 ? 1 : 0;
    const dx = LAMP[0] - wx, dy = LAMP[1] + 0.12 - wy, dz = LAMP[2] - ZW, r2 = dx * dx + dy * dy + dz * dz, tilt = (v - 0.5) * -0.35, nl = (dz + dy * tilt) / Math.sqrt(r2), li = 1.9 * nl / (2.2 + r2);
    l[p] = (0.03 + li) * (0.72 + g * 0.62 + (n3(row * 2.3, 1, 7) - 0.5) * 0.22) * (1 - clamp(gap) * 0.7) * (1 - knot * 0.45) * (1 - nail * 0.6);
  }
  wallKey = key; return (wall = { l, X, Y });
}

// 他站著不動的時候每一格都一樣：同一個姿勢、同一個鏡頭只算一次
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }

// ================================================================ 影子：一節一節的骨頭（牆上的座標，公尺）。k = 0 還像他，1 = 不是人
const HUMAN = { hip: [-0.44, 0.7], chest: [-0.5, 1.5], neck: [-0.52, 1.7], head: [-0.535, 1.88], jaw: [-0.535, 1.84], shL: [-0.75, 1.6], elL: [-0.96, 1.3], haL: [-0.66, 1.68], shR: [-0.28, 1.58], elR: [-0.1, 1.28], haR: [-0.39, 1.68] };
const BEAST = { hip: [-0.37, 0.72], chest: [-0.43, 1.36], neck: [-0.47, 1.73], head: [-0.65, 1.85], jaw: [-0.83, 1.74], shL: [-0.58, 1.5], elL: [-0.96, 1.53], haL: [-0.9, 1.06], shR: [-0.27, 1.72], elR: [-0.1, 2.12], haR: [0.11, 1.93] };
function bones(k, u, grow, tug) {      // u = 這一輪走到哪裡（0～1）、grow 出戰時張開多少、tug 拉領子的動作（還像他的時候跟著他動）
  const a = u * TAU, B = {}, j = (n, s, q) => Math.sin(a * n + q) * s; for (const i in HUMAN) B[i] = [mix(HUMAN[i][0], BEAST[i][0], k), mix(HUMAN[i][1], BEAST[i][1], k)];
  if (tug) { const [p, q] = tug, h = 1 - k; for (const i of ['head', 'jaw']) B[i][0] += (p - q) * -0.035 * h; B.elL[1] += Math.max(0, p) * 0.2 * h; B.elL[0] -= Math.max(0, p) * 0.05 * h; B.elR[1] += Math.max(0, q) * 0.2 * h; B.shL[1] += p * 0.03 * h; B.shR[1] += q * 0.03 * h; }
  const m = (i, x, y) => { B[i][0] += x * k; B[i][1] += y * k; }, hx = j(1, 0.03, 0) + j(2, 0.012, 1), hy = j(1, 0.03, 1.2) + grow * 0.05;
  m('head', hx, hy); m('jaw', hx * 1.5, hy * 2.2 + j(2, 0.015, 0)); m('chest', j(1, 0.012, 0.4), j(1, 0.012, 0)); m('elL', j(1, 0.03, 2) - grow * 0.06, j(1, 0.05, 1.5) + grow * 0.2); m('haL', j(1, 0.06, 2.6) - grow * 0.05, j(1, 0.07, 2.2) + grow * 0.42); m('elR', j(1, 0.035, 4), j(1, 0.025, 4.4)); m('haR', j(1, 0.05, 4.8) + grow * 0.03, j(1, 0.06, 5) - grow * 0.05);
  const L = []; const add = (p, q, r0, r1) => L.push([p[0], p[1], q[0], q[1], r0, r1]);
  add([B.hip[0], 0.3], B.hip, 0.2, 0.19); add(B.hip, B.chest, 0.19, mix(0.21, 0.2, k)); add(B.chest, B.neck, mix(0.12, 0.17, k), mix(0.075, 0.12, k)); add(B.shL, B.shR, 0.085, 0.09); add(B.neck, B.head, mix(0.09, 0.07, k), mix(0.115, 0.082, k)); add(B.head, B.jaw, mix(0.115, 0.08, k), mix(0.115, 0.026, k));
  if (k > 0.05) { const q = [B.head[0] - 0.015, B.head[1] - 0.05], o = 0.075 + 0.035 * Math.sin(a + 0.6) + grow * 0.07; add(q, [mix(q[0], B.jaw[0] + 0.05, 1), B.jaw[1] - o - 0.03], 0.045, 0.012); }      // 下巴張開
  for (const s of ['L', 'R']) { add(B['sh' + s], B['el' + s], mix(0.07, 0.052, k), mix(0.06, 0.034, k)); add(B['el' + s], B['ha' + s], mix(0.058, 0.036, k), mix(0.045, 0.024, k)); }
  // 三根長爪
  if (k > 0.05) for (const s of ['L', 'R']) { const e = B['el' + s], h = B['ha' + s], g = Math.atan2(h[1] - e[1], h[0] - e[0]) - (s === 'R' ? 0.35 : 0), n = s === 'L' ? 1 : -1; for (let i = 0; i < 3; i++) { const sp = (i - 1) * (0.4 + 0.16 * Math.sin(a + i + n) + grow * 0.2), g1 = g + sp, c = Math.sin(a * 2 + i * 1.3 + n) * 0.22, p = [h[0] + Math.cos(g1) * 0.11 * k, h[1] + Math.sin(g1) * 0.11 * k], g2 = g1 - sp * 0.9 + c * k + n * 0.2; add(h, p, 0.02, 0.017); add(p, [p[0] + Math.cos(g2) * 0.19 * k, p[1] + Math.sin(g2) * 0.19 * k], 0.017, 0.002); } }
  // 背上裂開翹起來的皮：一根一根的尖
  if (k > 0.05) for (let i = 0; i < 4; i++) { const t = i / 3, x = mix(B.neck[0] - 0.09, B.shR[0] + 0.08, t), y = mix(B.neck[1] + 0.09, B.shR[1] + 0.03, t), g = 1.95 - t * 1.05 + 0.08 * Math.sin(a + i); add([x, y], [x + Math.cos(g) * 0.15 * k, y + Math.sin(g) * 0.15 * k], 0.036, 0.003); }
  return L;
}
function castShadow(out, w, L, soft, dark, amb) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, X = w.X[p], Y = w.Y[p]; if (X > 0.6 || X < -1.5) continue; let d = 1; for (const c of L) { const dx = c[2] - c[0], dy = c[3] - c[1], h = clamp(((X - c[0]) * dx + (Y - c[1]) * dy) / (dx * dx + dy * dy || 1e-6)), q = Math.hypot(X - c[0] - dx * h, Y - c[1] - dy * h) - mix(c[4], c[5], h), k = 0.05, s = Math.max(k - Math.abs(q - d), 0) / k; d = Math.min(d, q) - s * s * k * 0.25; } const s = smooth(soft, -soft, d) * dark; out.L[p] = mix(out.L[p], out.L[p] * amb, s); }
}

function draw(seg, f, o) {
  o = o || {}; const out = E.frame(), ss = o.ss || 1, t = seg === 'in' ? f : SEG.in, push = seg === 'out' ? smooth(2, 11, Math.floor(f / 4) * 4) : 0, cam = camAt(t, push);
  const P = seg === 'in' ? poseIn(f) : seg === 'stay' ? REST() : poseOut(f), Pm = seg === 'in' ? poseIn(f - LAG) : seg === 'stay' ? REST() : poseOut(f - LAG), loop = seg === 'in' ? (f - SEG.in) / SEG.stay : f / SEG.stay;
  const lit = seg === 'in' ? smooth(-2, 9, f) : seg === 'out' ? [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.72, 0.4, 0.12, 0, 0][f] : 1;      // 油燈多亮
  // ---- 牆和影子
  const w = wallAt(cam); out.L.set(w.l); const sk = seg === 'in' ? smooth(26, 50, f) : 1; castShadow(out, w, bones(sk, ((loop % 1) + 1) % 1, seg === 'out' ? smooth(2, 9, f) : 0, P.tug), 0.026, 1, 0.17);
  // ---- 鏡子：先另外畫正面的他，左右對調再貼上去
  mirror(out, cam, Pm, ss, lit);
  // ---- 他
  const [him, box] = once('him', [P, cam, ss], () => { const S = body(P), h0 = project(cam, S.head.t), box = [Math.max(0, Math.floor(h0[0] - 0.62 * h0[3])), Math.max(0, Math.floor(h0[1] - 0.24 * h0[3])), Math.min(W, Math.ceil(h0[0] + 0.62 * h0[3])), H], him = E.frame();
    E.render(S, cam, { ss, key: { d: [0.72, -0.12, 0.6], i: 1.5, soft: 6 }, fill: { d: [-0.8, 0.5, 0.35], i: 0.2 }, rim: { d: [-0.75, 0.35, -0.55], i: 1.1 }, amb: 0.17, only: box, far: 12 }, him); return [him, box]; });
  const R = ray(cam); for (let y = box[1]; y < H; y++) for (let x = box[0]; x < box[2]; x++) { const p = y * W + x, m = him.M[p] / 255; if (m <= 0) continue; const d = R(x, y), l = Math.hypot(d[0], d[1], d[2]), z = him.Z[p] / l, q = [cam.p[0] + d[0] * z, cam.p[1] + d[1] * z, cam.p[2] + d[2] * z], r2 = Math.pow(LAMP[0] - q[0], 2) + Math.pow(LAMP[1] + 0.12 - q[1], 2) + Math.pow(LAMP[2] - q[2], 2); out.L[p] = mix(out.L[p], him.L[p] * clamp(0.5 + 0.5 / (0.6 + r2 * 1.4)), m); out.A[p] = him.A[p]; out.Z[p] = him.Z[p]; out.M[p] = him.M[p]; }
  lampAndTable(out, cam, loop, lit, ss);
  // 燈暗下去的時候，代表色（牙齒、眼睛）最後才滅
  for (let p = 0; p < N; p++) out.L[p] *= 0.12 + 0.88 * lit;
  finish(out, seg === 'in' ? fadeIn(f) : 1, 0.86); if (seg === 'out' && f >= 12) { const k = [0.8, 0.45, 0][f - 12]; for (let p = 0; p < N; p++) { out.L[p] *= [0.6, 0.2, 0][f - 12]; out.A[p] *= k; } }
  return out;
}
function mirror(out, cam, P, ss, lit) {
  const c = project(cam, [MIRROR[0], MIRROR[1], ZW + 0.03]), s = c[3], rx = 0.165 * s, ry = 0.24 * s, ti = 0.05, bx = Math.ceil(rx * 1.35), by = Math.ceil(ry * 1.3);
  const Q = Object.assign({}, P, { root: [0, 0, 0], yaw: 6, head: { yaw: (P.head.yaw || 0) - 4, pitch: P.head.pitch, roll: P.head.roll } }), mc = { p: [0, 1.6, 3.9 * 262 / s], look: [0, 1.57, 0], fov: 24 }; mc.p[2] = (H / 2) / Math.tan(12 * Math.PI / 180) / (0.8 * s);
  const im = once('mirror', [Q, mc, ss], () => { const im = E.frame(); E.render(body(Q), mc, { ss, key: { d: [0.35, -0.5, 0.75], i: 0.95, soft: 6 }, rim: { d: [-0.6, 0.4, -0.7], i: 0.5 }, amb: 0.13, only: [320 - bx, 180 - by, 320 + bx, 180 + by], far: 12 }, im); return im; });
  // 掛繩、釘子
  const top = [c[0] + ti * ry, c[1] - ry * 1.05], nail = project(cam, [MIRROR[0] + 0.012, MIRROR[1] + 0.36, ZW]);
  for (const k of [-1, 1]) { const e = [top[0] + k * rx * 0.55, top[1] + ry * 0.12], n = 60; for (let i = 0; i <= n; i++) { const x = Math.round(mix(nail[0], e[0], i / n)), y = Math.round(mix(nail[1], e[1], i / n)); if (y >= 0) { out.L[y * W + x] *= 0.35; } } }
  for (let y = Math.max(0, Math.floor(c[1] - by)); y < c[1] + by; y++) for (let x = Math.floor(c[0] - bx); x < c[0] + bx; x++) {
    const p = y * W + x, u0 = x + 0.5 - c[0], v0 = y + 0.5 - c[1], u = u0 * Math.cos(ti) + v0 * Math.sin(ti), v = -u0 * Math.sin(ti) + v0 * Math.cos(ti), r = Math.hypot(u / rx, v / ry), fr = r - 1;
    if (r < 1) { const q = Math.round(180 + v) * W + Math.round(320 - u), m = im.M[q] / 255, st = fbm(x / 9 + 3, y / 9, 5), sheen = smooth(0.1, 0.0, Math.abs((u / rx) * 0.8 + v / ry + 0.42)) * 0.05 + smooth(0.05, 0, Math.abs((u / rx) * 0.8 + v / ry + 0.16)) * 0.035, edge = smooth(0.78, 1, r); let l = 0.075 + 0.05 * clamp(0.5 + v / ry * 0.5) + (st - 0.5) * 0.04; l = mix(l, im.L[q] * 0.8 + 0.02, m); out.L[p] = (l + sheen) * (1 - edge * 0.45) + smooth(0.62, 0.72, st) * 0.03; out.A[p] = im.A[q] * 0.8; }
    else if (fr < 0.2) { const k = fr / 0.2, a = Math.atan2(v / ry, u / rx), n = Math.sin(k * Math.PI), nx = Math.cos(a) * (k - 0.5) * 2, ny = Math.sin(a) * (k - 0.5) * 2, li = clamp(0.5 + ny * 0.55 + nx * 0.1), carve = Math.pow(Math.abs(Math.sin(a * 11)), 3) * 0.25; out.L[p] = (0.09 + 0.36 * li * n) * (0.8 + 0.4 * n3(a * 14, r * 9, 3)) * (1 - carve * k); }
    else if (fr < 0.36 && v0 < ry) out.L[p] *= mix(0.55, 1, smooth(0.2, 0.36, fr));
  }
}
function lampAndTable(out, cam, loop, lit, ss) {
  const S = new E.Scene(), wood = S.mat({ a: 0.24, s: 0.12, p: 10, b: 0.012, tex: (x, y, z) => { const g = fbm(x * 3, y * 9, z * 26); E.tex(g, 0.7 + g * 0.6); } }), brass = S.mat({ a: 0.3, s: 0.9, p: 16, b: 0.006, tex: (x, y, z) => { const g = n3(x * 40, y * 40, z * 40); E.tex(g, 0.8 + g * 0.4); } }), T0 = new E.T(null, [LAMP[0], LAMP[1], LAMP[2]]);
  S.group(0); S.box(new E.T(null, [0.86, 0.79, 0.0]), [0.64, 0.028, 0.3], 0.008, wood); S.box(new E.T(null, [0.86, 0.7, 0.26]), [0.6, 0.06, 0.012], 0.006, wood); S.box(new E.T(null, [0.3, 0.4, 0.2]), [0.035, 0.36, 0.035], 0.006, wood);
  S.group(0.012); const b = 0.822 - LAMP[1]; S.ell(T0.at([0, b + 0.01, 0]), [0.075, 0.014, 0.075], brass); S.cone(T0.p([0, b + 0.01, 0]), T0.p([0, b + 0.05, 0]), 0.026, 0.02, brass); S.ell(T0.at([0, b + 0.085, 0]), [0.066, 0.042, 0.066], brass); S.group(0.004); S.cone(T0.p([0, b + 0.118, 0]), T0.p([0, b + 0.142, 0]), 0.031, 0.034, brass); S.cone(T0.p([0.03, b + 0.13, 0.012]), T0.p([0.062, b + 0.13, 0.024]), 0.0045, 0.0045, brass); S.ell(T0.at([0.066, b + 0.13, 0.025]), [0.006, 0.013, 0.013], brass);
  const q = project(cam, [LAMP[0], LAMP[1] + 0.012, LAMP[2]]), k = q[3];
  const x0 = Math.max(0, Math.floor(q[0] - 0.16 * k)), y0 = Math.max(0, Math.floor(q[1] - 0.05 * k)); if (x0 >= W || y0 >= H) return;
  E.render(S, cam, { ss, key: { d: [-0.25, 0.95, 0.4], i: 0.62, soft: 6 }, rim: { d: [0.3, 0.6, -0.7], i: 0.5 }, amb: 0.14, only: [x0, y0, W, H], far: 12 }, out);
  // 火在玻璃罩裡面
  const base = [q[0], q[1] - 0.004 * k], h = 0.062 * k; if (lit > 0.02) { glow(out, base[0], base[1] - h * 0.5, 0.33 * k, 0.2 * lit, 0); glow(out, base[0], base[1] - h * 0.5, 0.09 * k, 0.2 * lit, 0.3 * lit); flame(out, base[0], base[1], h * (0.35 + 0.65 * lit), ((loop % 1) + 1) % 1, 1.3); }
  for (let y = Math.floor(q[1] - 0.235 * k); y <= q[1] + 1; y++) { const v = (q[1] - y) / (0.235 * k), r = k * (0.026 + 0.02 * Math.exp(-Math.pow((v - 0.27) / 0.2, 2)) + 0.004 * smooth(0.85, 1, v)); if (y < 0 || y >= H) continue; for (let x = Math.floor(q[0] - r - 1); x <= q[0] + r + 1; x++) { const e = Math.abs(x + 0.5 - q[0]) / r, p = y * W + x; if (e > 1.02) continue; const a = smooth(0.72, 1, e) * 0.24 + (Math.abs((x + 0.5 - q[0]) / r + 0.55) < 0.12 && v > 0.1 && v < 0.9 ? 0.3 : 0) + (v > 0.985 ? 0.12 : 0); out.L[p] = clamp(out.L[p] + a * (0.25 + 0.75 * lit)); } }
}
module.exports = { id: 'skinwalker', RAMP, KEY, SEG, FX: 'dust', draw, POSE: { HANG_L, COLLAR_R, COLLAR_L } };
