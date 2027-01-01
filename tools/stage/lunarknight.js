'use strict';
/*
 * 選角動畫：月面騎士（月長石的藍白）
 *   登場 48 格：灰白的荒地，地平線上一輪低垂的大月亮。他單膝跪著、低著頭，右手握著插在地上的劍，盾立在身邊；胸口的月長石還是混濁的。
 *              石頭先透出一點藍，他抬頭、起身，把盾提到身前，手按上劍首；胸口和盾面的月長石一階一階亮成藍白
 *   停留 32 格（頭尾接得起來）：持盾站定。呼吸、衣襬輕輕擺，兩顆月長石的光一明一暗
 *   出戰 16 格：手離開劍首、伸到肩後抽出對折的長槍，槍在頭上翻開、鎖直；側身引槍，擲出——一道筆直的月白光痕橫過畫面，收黑
 * 盔甲是厚重的銀白板甲（V0.66.1，使用者指定），站起來之後閃著光：星芒、掃過的亮帶、身體外面一圈淡光（shine）。
 * 色階是冷的灰，代表色只給月長石和擲出去的那一道光。模型在 lunarknight-body.js。
 */
const E = require('./engine.js'), B = require('./lunarknight-body.js'), { glow, finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project, norm3, add3, Scene, T } = E;
const RAMP = ['#05060a', '#0a0c12', '#11141c', '#1a1e28', '#252a36', '#323846', '#434a5a', '#596172', '#747c8e', '#959dae', '#bcc3d0', '#e9edf3'], KEY = ['#1d3358', '#3d6cae', '#7fb0ee', '#bcd8ff', '#eef4ff'];
const SEG = { in: 48, stay: 32, out: 16 }, TAU = Math.PI * 2, HIT = 8;      // HIT：出戰第幾格長槍離手
function camAt(t) { const k = step(t, 40); return { p: [0, 0.85, mix(6.5, 5.25, k)], look: [0, mix(0.84, 0.93, k), 0], fov: 26 }; }
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }

// ================================================================ 動作
const copy = (o) => JSON.parse(JSON.stringify(o));
const mixv = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : Array.isArray(a) ? a.map((v, i) => mixv(v, b[i], k)) : Object.fromEntries(Object.keys(a).map((n) => [n, b[n] === undefined ? a[n] : mixv(a[n], b[n], k)])));
// 照時間表取值：[[第幾格, 值], …]，兩個定點之間慢進慢出
const K = (f, ks) => { let i = 0; while (i < ks.length - 2 && f >= ks[i + 1][0]) i++; const a = ks[i], b = ks[i + 1], u = clamp((f - a[0]) / (b[0] - a[0])); return mixv(a[1], b[1], u * u * (3 - 2 * u)); };
const AXIS = B.swordAxis();
// 持盾站定：左腳在前、身體微微側向他的右邊，盾提在左前方，右手按著劍首
const REST = { hip: 0.962, hipz: 0.05, kpole: [[0.12, 0, 1], [-0.12, 0, 1]], turn: -16, lean: 2, twist: 4, sway: 0, breath: 0, head: { pitch: 1, yaw: 12, roll: 0 }, foot: [[0.17, 0.09, 0.26], [-0.16, 0.09, -0.13]], toe: [0, 0],
  sh: { p: [0.34, 1.0, 0.36], ax: -3, ay: 14, az: -3 }, R: { p: B.swordAt(1.05), d: AXIS }, spear: { back: 1 }, skirt: 0, back: 0, lu: 1, ls: 1 };
// 單膝跪著：右膝著地、左腳踩在前面，盾的下緣立在地上，右手握著劍柄
const KNEEL = { hip: 0.556, hipz: 0.0, kpole: [[0.12, 0, 1], [0.14, 0, 1]], turn: -6, lean: 16, twist: 0, sway: 0, breath: 0, head: { pitch: 32, yaw: 4, roll: 0 }, foot: [[0.17, 0.09, 0.26], [-0.14, 0.2, -0.32]], toe: [0, -74],
  sh: { p: [0.48, 0.385, 0.34], ax: 0, ay: 26, az: 0 }, R: { p: B.swordAt(0.95), d: AXIS }, spear: { back: 1 }, skirt: 0, back: 42, lu: 0, ls: 0 };
function poseStay(f) {
  const P = copy(REST), a = f / SEG.stay * TAU, b = 0.5 - 0.5 * Math.cos(a); P.breath = b; P.head.yaw += Math.sin(a) * 2.5; P.head.pitch -= b * 1.6; P.sh.p[1] += b * 0.011; P.skirt = a;
  P.lu = 0.7 + 0.3 * (0.5 + 0.5 * Math.cos(a)); P.ls = 0.7 + 0.3 * (0.5 + 0.5 * Math.cos(a - 0.9)); return P;
}
function poseIn(f) {
  const k = smooth(15, 33, f), P = mixv(KNEEL, REST, k), q = poseStay(f - SEG.in), w = smooth(36, 47, f);
  P.head.pitch = mix(32, REST.head.pitch, smooth(8, 20, f)); P.lean = mix(16, 2, k) + Math.sin(k * Math.PI) * 7;      // 先抬頭；起身時上身先往前壓
  const s = smooth(23, 31, f); P.foot[0] = REST.foot[0].slice(); P.foot[1] = mixv(KNEEL.foot[1], REST.foot[1], s); P.foot[1][1] += Math.sin(s * Math.PI) * 0.012; P.toe = [0, mix(-74, 0, smooth(22, 29, f))];      // 左腳一直踩著不動；右腳等站起來一半才收上來
  P.sh = mixv(KNEEL.sh, REST.sh, smooth(16, 35, f)); P.R = { p: B.swordAt(mix(0.95, 1.05, smooth(20, 33, f))), d: AXIS }; P.back = 42 * (1 - smooth(15, 27, f));
  // 光澤：先是胸口透出一點，站起來以後兩顆才一階一階亮起來
  P.lu = mix(mix(0, 0.34, smooth(4, 13, f)), q.lu, smooth(26, 41, f)); P.ls = mix(0, q.ls, smooth(29, 44, f));
  P.breath = q.breath * w; P.head.yaw += (q.head.yaw - REST.head.yaw) * w; P.head.pitch += (q.head.pitch - REST.head.pitch) * w; P.sh.p[1] += (q.sh.p[1] - REST.sh.p[1]) * w; P.skirt = q.skirt; return P;
}
const AIM = norm3([-0.6, -0.16, 1]);      // 長槍往哪裡擲：鏡頭的左前方
function poseOut(f) {
  const P = copy(REST);
  P.turn = K(f, [[0, -16], [3, -16], [7, -40], [8, -8], [10, 10], [16, 12]]); P.twist = K(f, [[0, 4], [2, 0], [7, -30], [8, 18], [10, 26], [16, 26]]); P.lean = K(f, [[0, 2], [3, 0], [7, -5], [8, 12], [10, 20], [16, 20]]);
  P.hip = K(f, [[0, 0.962], [5, 0.962], [7, 0.945], [8, 0.935], [10, 0.925], [16, 0.925]]); P.hipz = K(f, [[0, 0.05], [5, 0.03], [7, -0.03], [8, 0.13], [10, 0.17], [16, 0.17]]);
  P.foot[1] = K(f, [[0, [-0.16, 0.09, -0.13]], [7, [-0.16, 0.09, -0.13]], [9, [-0.16, 0.15, -0.12]], [16, [-0.16, 0.15, -0.12]]]); P.toe = [0, K(f, [[0, 0], [7, 0], [9, -28], [16, -28]])];
  P.head = { pitch: K(f, [[0, 1], [7, -2], [8, 4], [16, 6]]), yaw: K(f, [[0, 12], [2, 0], [7, 38], [8, -26], [10, -40], [16, -40]]), roll: 0 };
  P.sh = K(f, [[0, REST.sh], [4, { p: [0.34, 1.02, 0.36], ax: -3, ay: 14, az: -3 }], [7, { p: [0.22, 1.1, 0.5], ax: -6, ay: -12, az: 4 }], [8, { p: [0.42, 1.0, 0.24], ax: -2, ay: 45, az: -4 }], [10, { p: [0.5, 0.95, 0.08], ax: 4, ay: 68, az: -8 }], [16, { p: [0.5, 0.95, 0.08], ax: 4, ay: 68, az: -8 }]]);
  P.skirt = f * 0.5; P.back = K(f, [[0, 0], [7, 0], [9, 14], [16, 10]]);
  // 右手：離開劍首 → 伸到肩後握住槍尾 → 往上抽出來 → 前半截往外翻開、鎖直，手順著槍桿滑到中段 → 引到耳後 → 擲出 → 順勢甩下來
  const C = B.frames(P).chest, G = C.p(B.BACKGRIP), up = C.p(add3(B.BACKGRIP, B.BACKDIR, -0.26)), bd = add3(C.p(B.BACKDIR), C.p([0, 0, 0]), -1);
  const hand = [B.swordAt(1.05), [-0.38, 1.28, 0.14], G, up, [-0.4, 1.93, 0.02], [-0.46, 1.88, -0.1], [-0.47, 1.79, -0.24], [-0.44, 1.7, -0.38], [-0.5, 1.6, 0.42], [-0.16, 1.32, 0.6], [0.0, 1.1, 0.56], [0.02, 1.02, 0.52]][Math.min(11, f)];
  const dir = [AXIS, [-0.3, 0.9, 0.3], bd, bd, [-0.2, -0.9, 0.35], [-0.5, -0.45, 0.75], [-0.62, -0.02, 0.95], AIM, AIM, [-0.4, -0.5, 0.8], [-0.2, -0.8, 0.5], [-0.2, -0.8, 0.5]][Math.min(11, f)];
  P.R = { p: hand, d: dir, pole: f >= 1 && f <= HIT ? [-1, f >= 6 ? -0.1 : 0.5, f >= 6 ? -0.5 : 0.2] : undefined };
  P.spear = f < 3 ? { back: 1 } : f < HIT ? { d: dir, grip: [0.12, 0.3, 0.55, 0.75, 0.75][f - 3], fold: [1, 0.72, 0.3, 0, 0][f - 3], side: [-0.6, 0.2, 0.5], glow: [0, 0, 0.3, 0.7, 1][f - 3] } : null;
  return P;
}

// ================================================================ 景：灰白的荒地（緩坡、幾個淺坑、碎石），地平線上一輪大月亮
const PITS = [[-2.3, -3.2, 0.95], [2.7, -5.4, 1.5], [1.55, 1.5, 0.34], [-1.5, 1.9, 0.26], [0.6, -9.5, 2.2], [-4.6, -8, 1.8], [4.2, -1.2, 0.6], [-3.4, 0.6, 0.5]];
function ground(x, z) {
  const r = Math.hypot(x, z - 0.1), far = smooth(0.7, 3, r); let h = (fbm(x * 0.33 + 3, 0.5, z * 0.33) - 0.5) * 0.55 * smooth(1.5, 9, r) + (n3(x * 2.1 + 1, 2, z * 2.1) - 0.5) * 0.07 * far + (n3(x * 8, 1, z * 8) - 0.5) * 0.014 * (0.25 + 0.75 * far);
  for (const c of PITS) { const d = Math.hypot(x - c[0], z - c[1]) / c[2]; if (d < 1.7) h += c[2] * (-0.2 * Math.exp(-d * d * 3) + 0.09 * Math.exp(-(d - 1) * (d - 1) * 14)); }
  return h;
}
function rocks(S) { const ROCK = S.mat({ a: 0.5, b: 0.03, tex: (x, y, z) => { const g = fbm(x * 18, y * 18, z * 18); E.tex(g, 0.7 + g * 0.6); } });
  for (const [x, z, r, a] of [[0.95, 0.85, 0.07, 20], [-1.15, -0.5, 0.1, 70], [1.7, -1.6, 0.14, 40], [-0.75, 1.25, 0.045, 10], [-2.1, -2.2, 0.17, 120], [2.5, 0.3, 0.09, 55], [0.45, 1.6, 0.035, 80], [-1.75, 0.55, 0.06, 33]]) { S.group(0); S.ell(new T(null, [x, ground(x, z) + r * 0.3, z]).at([0, 0, 0], a * 0.2, a, a * 0.3), [r * 1.25, r * 0.7, r], ROCK); } }
const MOON = [0.5, 7.3, -40], MOONR = 6.1, FOGL = 0.4;
function sky(cam) { return once('sky', [cam.p, cam.look], () => {
  const L = new Float32Array(N), hz = project(cam, [0, 0, -600])[1], m = project(cam, MOON), R = MOONR * m[3], r = rng(1313), stars = [];
  for (let i = 0; i < 90; i++) stars.push([Math.floor(r() * W), Math.floor(r() * (hz - 14)), 0.32 + r() * 0.5]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; if (y > hz + 3) { L[p] = FOGL; continue; }
    const v = (hz - y) / 180, dx = x + 0.5 - m[0], dy = y + 0.5 - m[1], d = Math.hypot(dx, dy) / R; let l = 0.03 + 0.09 * Math.exp(-v * 5.5) + 0.12 * Math.exp(-Math.max(0, d - 1) * 3.2);
    if (d < 1.01) { const u = dx / R, w = dy / R, mare = fbm(u * 2.1 + 5, w * 2.1 + 2, 1.7), lit = 0.43 + 0.13 * Math.sqrt(Math.max(0, 1 - d * d)) - smooth(0.5, 0.66, mare) * 0.1 + (fbm(u * 8, w * 8, 4) - 0.5) * 0.05; l = mix(l, lit, clamp((1.01 - d) * R * 0.7)); }
    // 地平線上一道低低的山脊，月亮的下緣沉在後面
    const ridge = hz - (5 + 13 * fbm(x / 95 + 3, 1, 2) + 5 * fbm(x / 21, 4, 1) + 9 * Math.exp(-Math.pow((x - 520) / 70, 2)) + 6 * Math.exp(-Math.pow((x - 110) / 50, 2)));
    if (y > ridge) l = mix(0.15, FOGL * 0.82, smooth(ridge, hz + 3, y)) + (n3(x / 6, y / 3, 2) - 0.5) * 0.03;
    L[p] = l;
  }
  for (const s of stars) { const dx = s[0] - m[0], dy = s[1] - m[1]; if (s[1] > 2 && Math.hypot(dx, dy) > R * 1.25 && L[s[1] * W + s[0]] < 0.1) L[s[1] * W + s[0]] = s[2]; }
  return L; }); }

// 擲出去的光痕：3D 的一條直線 a → b，一欄一欄畫（近鏡頭的那一頭寬一點）。芯是最亮的代表色，外面一圈暗一點；k 多亮、wide 多粗、gap 斷開多少
function streak(out, cam, a, b, k, wide, gap, seed) {
  const cs = (q) => { const c = project(cam, q), foc = c[3] * c[2], sc = cam.shift || [0, 0]; return [(c[0] - W / 2 - sc[0]) * c[2] / foc, -(c[1] - H / 2 - sc[1]) * c[2] / foc, c[2], foc]; }, A = cs(a), Bq = cs(b), foc = A[3], sc = cam.shift || [0, 0];
  for (let X = 0; X < W; X++) { const u = (X + 0.5 - W / 2 - sc[0]) / foc, den = (Bq[0] - A[0]) - u * (Bq[2] - A[2]); if (Math.abs(den) < 1e-9) continue; const t = (u * A[2] - A[0]) / den; if (t < 0 || t > 1) continue; const z = mix(A[2], Bq[2], t); if (z < 0.2) continue;
    if (gap && n3(X / 9 + seed * 7, seed, 3) < gap) continue; const cy = H / 2 + sc[1] - mix(A[1], Bq[1], t) / z * foc, w = Math.min(2.6, Math.max(0.8, 0.011 * foc / z)) * wide * Math.min(1, 0.35 + t * 14);
    for (let Y = Math.floor(cy - w * 3.4); Y <= Math.ceil(cy + w * 3.4); Y++) { if (Y < 0 || Y >= H) continue; const e = Math.abs(Y + 0.5 - cy) / w, p = Y * W + X, v = e < 1 ? k : e < 2 ? k * 0.56 : k * 0.3 * Math.max(0, 1 - (e - 2) / 1.4); if (v > out.A[p]) out.A[p] = v; out.L[p] = Math.max(out.L[p], 0.2 * k * Math.max(0, 1 - e / 3.4)); } }
}

/*
 * 銀白盔甲的光芒（V0.66.1）：三樣都是每一格重新算的
 *   一道亮帶從左上往右下掃過整個人（只有本來就亮的甲片會亮，縫隙照樣暗）：登場起身之後一次、停留一輪一次、擲槍前一次
 *   星芒：盔甲上最亮的那幾點輪流閃，六格一個循環（點 → 小十字 → 大十字加斜的 → 大十字 → 小十字 → 點）
 *   身體外面一圈很淡的光
 * 停留的時間表用「第幾格 mod 32」，頭尾接得起來。
 */
const SWEEP = { in: [30, 44], stay: [6, 20], out: [0, 7] };
const GLINT = {
  in: [['rim', 24, 13], ['paulR', 29, 17], ['brow', 33, 15], ['chest', 36, 12], ['paulL', 38, 17], ['kneeL', 41, 12]],
  stay: [['paulR', 1, 15], ['brow', 7, 13], ['rim', 11, 15], ['paulL', 15, 14], ['kneeL', 19, 11], ['chest', 23, 11], ['low', 26, 12]],
  out: [['rim', 1, 14], ['brow', 4, 13], ['paulL', 7, 17], ['kneeL', 9, 12], ['low', 10, 11]]
};
function star(out, x, y, r, k) {
  const add = (X, Y, v) => { if (X >= 0 && Y >= 0 && X < W && Y < H) { const p = Y * W + X; out.L[p] = Math.max(out.L[p], v); out.A[p] = 0; } };
  for (let d = -r; d <= r; d++) { const v = k * (1 - Math.abs(d) / (r + 1) * 0.55); add(x + d, y, v); add(x, y + d, v); if (Math.abs(d) < r * 0.3) { add(x + d, y + 1, v * 0.9); add(x + 1, y + d, v * 0.9); } }
  for (let d = 1; d <= r * 0.34; d++) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(x + a * d, y + b * d, k * 0.8);
  glow(out, x, y, r * 1.5, 0.3 * k, 0);
}
function shine(out, cam, I, seg, f, lit) {
  const mid = project(cam, I.chest.p([0, -0.1, 0])), R = mid[3] * 1.05, x0 = Math.max(0, Math.floor(mid[0] - R)), x1 = Math.min(W, Math.ceil(mid[0] + R)), sw = SWEEP[seg], u = (f - sw[0]) / (sw[1] - sw[0]);
  for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const p = y * W + x; if (out.M[p] > 60 && Math.abs(out.Z[p] - mid[2]) < 1.1) { const l = out.L[p], v = l < 0.16 ? l : Math.min(0.97, 0.16 + Math.pow((Math.min(1, l) - 0.16) / 0.84, 0.78) * 0.84); out.L[p] = mix(l, v, lit); } }      // 中間調往上推：甲片是銀白的，縫隙照樣暗
  if (u >= 0 && u <= 1) { const c = mix(-1.25, 1.25, u); for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const p = y * W + x; if (out.M[p] < 128 || out.L[p] < 0.22 || Math.abs(out.Z[p] - mid[2]) > 0.75) continue; const q = ((x - mid[0]) + (y - mid[1]) * 0.55) / mid[3] - c, b = Math.max(0, 1 - Math.abs(q) / 0.15); out.L[p] = Math.min(1, out.L[p] + b * 0.45 * smooth(0.2, 0.55, out.L[p])); } }
  for (const [n, t0, r] of GLINT[seg]) {
    const k = f - t0; if (k < 0 || k > 5) continue; const c = project(cam, I.shine[n]), cx = Math.round(c[0]), cy = Math.round(c[1]); let bx = -1, by = 0, bv = 0.3;
    for (let y = cy - 9; y <= cy + 9; y++) for (let x = cx - 9; x <= cx + 9; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const p = y * W + x, v = out.L[p] - Math.hypot(x - cx, y - cy) * 0.012; if (out.M[p] > 128 && v > bv) { bv = v; bx = x; by = y; } }
    if (bx >= 0) star(out, bx, by, Math.max(1, Math.round(r * [0.2, 0.6, 1, 0.8, 0.45, 0.15][k])), [0.8, 1, 1, 1, 0.95, 0.75][k]);
  }
  // 身體外面的光：離人越近越亮（只加在背景上）
  if (lit > 0.05) { const B0 = aura(out, x0, x1); for (let p = 0; p < N; p++) if (B0[p] > 0 && out.M[p] < 128) out.L[p] = Math.min(1, out.L[p] + B0[p] * 0.5 * lit); }
}
// 人的輪廓往外糊開（兩次方框模糊），地上的石頭不算
function aura(out, x0, x1) {
  const r = 11, a = new Float32Array(N), b = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) { const p = y * W + x; a[p] = out.M[p] > 128 && Math.abs(out.Z[p] - 5.3) < 1.6 && Math.abs(x - (x0 + x1) / 2) < (x1 - x0) * 0.42 ? 1 : 0; }
  for (let n = 0; n < 2; n++) { for (let y = 0; y < H; y++) { let t = 0; for (let x = -r; x < W; x++) { if (x + r < W) t += a[y * W + x + r]; if (x - r - 1 >= 0) t -= a[y * W + x - r - 1]; if (x >= 0) b[y * W + x] = t / (2 * r + 1); } } for (let x = 0; x < W; x++) { let t = 0; for (let y = -r; y < H; y++) { if (y + r < H) t += b[(y + r) * W + x]; if (y - r - 1 >= 0) t -= b[(y - r - 1) * W + x]; if (y >= 0) a[y * W + x] = t / (2 * r + 1); } } }
  return a;
}

const LOOK = { fill: { d: [0.35, 0.15, 0.95], i: 0.36 }, rim: { d: [0.15, 0.45, -0.88], i: 1.25 }, amb: 0.44, ground, gmat: 0.76, gkey: 0.82, gamb: 0.68, fog: { k: 0.045, l: FOGL, from: 7 }, far: 60 };
function draw(seg, f, o) {
  o = o || {}; const cam = camAt(seg === 'in' ? f : SEG.in), P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), out = E.frame(), S = B.body(P), I = S.info;
  if (seg === 'out' && (f === HIT || f === HIT + 1)) cam.shift = f === HIT ? [-4, 2] : [2, -1];
  out.L.set(sky(cam)); rocks(S);
  const lit = seg === 'in' ? smooth(6, 40, f) : 1;      // 一開始只有背後的月光，月長石亮起來，正面才有光
  E.render(S, cam, Object.assign({}, LOOK, { ss: o.ss || 1, key: { d: [-0.5, 0.8, 0.55], i: mix(0.36, 0.66, lit), soft: 8 }, fill: { d: LOOK.fill.d, i: mix(0.1, LOOK.fill.i, lit) }, amb: mix(0.3, LOOK.amb, lit), gamb: 0.3 / mix(0.3, LOOK.amb, lit), gkey: 0.82 * 0.95 / mix(0.36, 0.66, lit) }), out);
  shine(out, cam, I, seg, f, lit);
  // 月長石旁邊一圈淡淡的光（石頭被擋住的時候不畫）
  for (const [q, k, r] of [[I.stoneC, P.lu, 0.11], [I.stoneS, P.ls, 0.15]]) { const c = project(cam, q), X = Math.round(c[0]), Y = Math.round(c[1]); if (k > 0.05 && X > 0 && Y > 0 && X < W && Y < H && out.Z[Y * W + X] > c[2] - 0.05) glow(out, c[0], c[1], r * c[3] * (0.7 + 0.3 * k), 0.1 * k, 0.17 * k * k); }
  if (seg === 'out') {
    if (I.tip && P.spear.glow) { const c = project(cam, I.tip); glow(out, c[0], c[1], 9 * P.spear.glow, 0.12 * P.spear.glow, 0.3 * P.spear.glow); }
    if (f >= HIT) { const R0 = poseOut(HIT).R.p, t = f - HIT, a = add3(R0, AIM, -0.25), b = add3(R0, AIM, 6.2);      // 擲出去：整條光痕一格就到底，之後一格一格變細、斷開、散掉
      if (t === 0) streak(out, cam, a, b, 1, 1.25, 0, 1); else if (t === 1) streak(out, cam, a, b, 0.8, 0.95, 0, 1); else if (t === 2) streak(out, cam, a, b, 0.58, 0.7, 0.3, 2); else if (t === 3) streak(out, cam, a, b, 0.4, 0.55, 0.48, 3); else if (t === 4) streak(out, cam, a, b, 0.24, 0.5, 0.6, 4); }
  }
  return finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.72);
}
module.exports = { id: 'lunarknight', RAMP, KEY, SEG, FX: 'dust', draw, pose: { in: poseIn, stay: poseStay, out: poseOut } };      // pose：檢查姿勢用（手搆不搆得到、有沒有陷進地裡）
