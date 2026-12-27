'use strict';
/*
 * 選角動畫：杜拉罕（幽藍）
 *   登場 56 格：起霧的石橋。先是馬蹄聲，霧裡一點藍火一上一下地走近；馬停下來，霧散開，才看得出騎士沒有頭
 *   停留 32 格（頭尾接得起來）：馬低頭噴氣，頸子上、鬃毛、尾巴的藍火飄動
 *   出戰 15 格：拔出掛在馬鞍旁的大劍，馬立起前腳，劍尖指向鏡頭，收黑
 */
const E = require('./engine.js'), body = require('./dullahan-body.js'), { puff, glow, smear, finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project, lerp3, add3, norm3, Scene, T, tex } = E;
const RAMP = ['#040509', '#080b14', '#0e1320', '#161d2f', '#202a40', '#2e3a54', '#414e6a', '#596884', '#7785a0', '#9ba8be', '#c4cedd', '#eaf0f7'], KEY = ['#12297a', '#2358d8', '#4f9cff', '#aed8ff', '#f4fbff'];
const SEG = { in: 56, stay: 32, out: 15 }, TAU = Math.PI * 2;
const YAW = 33, WALK = 44, CYC = 8, STRIDE = 1.75, DUTY = 0.62, HIT = 8;      // 走到第幾格停、幾格一個循環（四個蹄聲）、一個循環走多遠、第幾格指向鏡頭
function camAt(t) { const k = step(t, 52); return { p: [0.02, mix(1.45, 1.2, k), mix(9.6, 7.35, k)], look: [0.02, mix(1.7, 1.78, k), 0], fov: 29 }; }

// ================================================================ 動作
const REST = { root: [0, 0, 0], yaw: YAW, pitch: 0, bob: 0, roll: 0, hoof: [[0.2, 0.2, 0.52], [-0.2, 0.2, 0.36], [0.2, 0.2, -0.72], [-0.2, 0.2, -0.88]], flex: [0, 0, 0, 0], neck: 3, head: 0, hyaw: -10, rune: 0, lean: 4, twist: -4, sway: 0, breath: 0, wind: 0, blow: 0.1, ear: 0, hand: {} };
const copy = (o) => JSON.parse(JSON.stringify(o));
const away = (r, v) => add3(r.p(v), r.p([0, 0, 0]), -1);
// 掛在馬鞍旁的劍：柄朝上、劍尖往後下方，右手搭在柄上
function hang(P) { const r = new T(null, P.root).at([0, P.bob || 0, 0], 0, P.yaw, P.roll || 0); P.hand = { on: 0.375, world: r.p([-0.62, 2.1, 0.3]), d: away(r, [-0.13, -0.86, -0.42]), side: [0.93, -0.3, 0.2] }; return P; }
// 路線：直直走過來，最後兩步慢慢轉成斜的
const PATH = []; { let x = 0, z = 0; for (let f = WALK; f >= 0; f--) { const y = mix(-7, YAW, smooth(24, WALK, f)), v = STRIDE / CYC * smooth(WALK + 1.5, WALK - 4, f); PATH[f] = [x, z, y]; x -= Math.sin(y * Math.PI / 180) * v; z -= Math.cos(y * Math.PI / 180) * v; } }
function gait(P, ph, k) {      // 慢步：左後、左前、右後、右前，一次一個蹄子
  [0.25, 0.75, 0, 0.5].forEach((off, i) => { const u = ((ph - off) % 1 + 1) % 1, S = STRIDE * DUTY / 2, z0 = i < 2 ? 0.44 : -0.8; let z, y = 0.2, fl = 0; if (u < DUTY) { z = mix(S, -S, u / DUTY); fl = u > DUTY - 0.12 ? (u - DUTY + 0.12) / 0.12 * 26 : 0; } else { const q = (u - DUTY) / (1 - DUTY); z = mix(-S, S, smooth(0, 1, q)); y += Math.sin(Math.min(1, q * 1.08) * Math.PI) * (i < 2 ? 0.27 : 0.2); fl = 26 + 44 * Math.sin(q * Math.PI) - 26 * q; }
    P.hoof[i] = [mix(P.hoof[i][0], (i % 2 ? -0.17 : 0.17), k), mix(P.hoof[i][1], y, k), mix(P.hoof[i][2], z0 + z, k)]; P.flex[i] = fl * k; });
  P.bob = -0.02 * k + 0.022 * k * Math.cos(ph * 2 * TAU); P.roll = 1.2 * k * Math.sin(ph * TAU); P.neck += k * 5 * Math.sin(ph * 2 * TAU + 0.8); P.sway = -1.6 * k * Math.sin(ph * TAU); P.lean += k * 1.5 * Math.cos(ph * 2 * TAU);
}
function poseIn(f) {
  const P = copy(REST); P.wind = ((f - SEG.in) / SEG.stay % 1 + 1) % 1;
  if (f < WALK) { const q = PATH[f]; P.root = [q[0], 0, q[1]]; P.yaw = q[2]; P.hyaw = mix(-2, -10, smooth(26, WALK, f)); gait(P, f / CYC, 1); }
  else { const k = f - WALK; gait(P, WALK / CYC, 1 - smooth(0, 3.4, k)); const sh = [0, 3, 7, 4, -4, -7, -3, 1, 1, 0, 0, 0][k] || 0; P.neck += -sh * 1.6; P.head += sh; P.hyaw += [0, -3, 5, 9, -8, 6, -3, 0, 0, 0, 0, 0][k] || 0; }      // 停下來，甩一下頭
  return hang(P);
}
function poseStay(f) { const P = copy(REST), a = f / SEG.stay * TAU, b = smooth(0.05, 0.95, 0.5 - 0.5 * Math.cos(a)); P.wind = f / SEG.stay; P.neck = 3 + b * 27;      // 騎士不呼吸，坐著一動也不動：只有馬、披風和火在動
  P.head = b * 9 + (f >= 15 && f <= 18 ? [3, 5, 3, 1][f - 15] : 0); P.ear = b; return hang(P); }
// 出戰：拔劍 → 舉高、馬往後坐 → 人立 → 劍指鏡頭
function poseOut(f) {
  const P = copy(REST), h0 = hang(copy(REST)).hand; P.wind = f / SEG.stay; const up = smooth(1.6, 7, f), sit = Math.sin(clamp(f / 4) * Math.PI) * (f < 4 ? 1 : 0);
  P.pitch = 5 * sit - 47 * up; P.bob = -0.05 * sit + 0.1 * up; P.neck = mix(3, 24, up); P.head = mix(0, 10, up) + (f > 7 ? Math.sin(f * 1.9) * 4 : 0); P.hyaw = mix(-10, 4, up); P.ear = 1;
  if (f >= 2) { P.air = true; const r = up, w = Math.sin(f * 1.25), a = [[0.2, mix(0.26, 0.78, r) + w * 0.09, mix(0.52, 1.02, r) + w * 0.05], [-0.2, mix(0.24, 0.62, r) - w * 0.09, mix(0.4, 0.86, r) - w * 0.05]]; P.hoof[0] = a[0]; P.hoof[1] = a[1]; P.flex[0] = 62 * r; P.flex[1] = 70 * r; } P.hoof[2] = [0.24, 0.2, mix(-0.72, -0.5, up)]; P.hoof[3] = [-0.24, 0.2, mix(-0.88, -0.7, up)]; P.blow = mix(0.1, 0.75, smooth(3, 9, f)); P.lean = mix(4, 12, up); P.twist = mix(-4, -14, smooth(4.5, HIT, f)) - 14 * Math.sin(clamp(f / 5) * Math.PI);
  const PT = { world: [-0.98, 2.6, 0.62], d: [0.4, -0.36, 0.85], side: [0.93, 0.34, 0] }, keys = [[0, h0], [2, { world: [-0.94, 2.45, 0.2], d: [-0.25, -0.92, 0.2], side: [0.95, -0.25, 0.2] }], [3, { world: [-1.05, 2.62, 0.14], d: [-0.85, -0.3, 0.42], side: [0.3, 0.2, 0.9] }], [4, { world: [-1.11, 2.78, 0.06], d: [-0.72, 0.62, 0.1], side: [0.6, 0.7, 0.3] }], [6, { world: [-1.06, 2.84, -0.16], d: [-0.42, 0.66, -0.62], side: [0.9, 0.42, 0.1] }], [7, { world: [-0.98, 2.84, 0.2], d: [-0.12, 0.42, 0.9], side: [0.97, 0.2, 0] }], [HIT, PT], [99, PT]];
  let i = 0; while (f >= keys[i + 1][0]) i++; const A = keys[i][1], B = keys[i + 1][1], k = clamp((f - keys[i][0]) / (keys[i + 1][0] - keys[i][0])); P.hand = { world: lerp3(A.world, B.world, k), d: norm3(lerp3(norm3(A.d), norm3(B.d), k)), side: lerp3(A.side, B.side, k), on: 0.375 * (1 - smooth(0, 1.6, f)), len: 1 + 0.26 * smooth(6.4, HIT, f) }; if (f >= 3) P.pole = [-0.9, -0.3, -0.5]; P.rune = 1.5 * smooth(2.5, HIT, f); return P;
}

// ================================================================ 橋：石板、兩邊的矮牆
function stone(x, y, z, q) { const a = fbm(x * 3 + q.cx * 3, y * 3, z * 3 + q.cz), b = n3(x * 24, y * 24, z * 24 + q.cz), cr = Math.pow(n3(x * 9 + q.cz * 5, y * 9, z * 9), 6), m = smooth(0.5, 0.7, fbm(x * 2 + 9, y * 2, z * 2 + q.cz)); tex(a * 1.2 + b * 0.35 - cr * 1.5, 0.62 + a * 0.5 + b * 0.12 - m * 0.3); }
function walls() {
  const S = new Scene(), ST = S.mat({ a: 0.36, s: 0.06, p: 6, tex: stone, b: 0.03 }), r = rng(71);
  for (const s of [1, -1]) for (let i = 0; i < 26; i++) {
    const z = 5.6 - i * 1.1, x = s * 2.3; if (i % 4 === 1) { S.group(0); S.box(new T(null, [x, 0.62, z]), [0.27, 0.68, 0.27], 0.03, ST); S.box(new T(null, [x, 1.33, z]), [0.33, 0.07, 0.33], 0.03, ST); S.box(new T(null, [x, 1.46, z]), [0.2, 0.09, 0.2], 0.05, ST); }
    const h = 0.4 + (r() < 0.25 ? -0.12 : 0); S.group(0); for (let j = 0; j < 2; j++) S.box(new T(null, [x + (r() - 0.5) * 0.05, 0.2 + j * h * 0.95, z + (j ? 0.3 : 0)], 0, (r() - 0.5) * 3, (r() - 0.5) * 2), [0.17, 0.2, 0.535], 0.03, ST); if (r() < 0.85) S.box(new T(null, [x, 0.86 - (0.4 - h), z + 0.1]).at([0, 0, 0], 0, (r() - 0.5) * 4, (r() - 0.5) * 3), [0.24, 0.065, 0.53], 0.03, ST);
  }
  return S;
}
function paving(x, z) { const row = Math.floor(z / 0.62), xo = x / 0.86 + (row & 1) * 0.5 + n3(row * 1.7, 2, 1) * 0.3, cx = xo - Math.floor(xo), cz = z / 0.62 - row, e = Math.min(cx * 0.86, (1 - cx) * 0.86, cz * 0.62, (1 - cz) * 0.62), h = n3(Math.floor(xo) * 3.3 + 5, row * 2.7 + 9, 4); return -0.035 * smooth(0.05, 0.01, e) + (h - 0.5) * 0.03 + (n3(x * 9, 3, z * 9) - 0.5) * 0.008; }

// ================================================================ 火：一撮一撮的根，熱氣往上捲。src = [[x, y, 高, 半寬, 往旁邊飄多少], …]，t = 第幾格 ÷ 32（整輪接得起來）
const wave = (x, y, z) => n3(x, y, z) * 0.62 + n3(x * 2 + 11, y * 2, z + 5) * 0.38;
function fire(out, src, t, o) {
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (const s of src) { x0 = Math.min(x0, s[0] - s[3] * 2 - Math.abs(s[4] || 0)); x1 = Math.max(x1, s[0] + s[3] * 2 + Math.abs(s[4] || 0)); y0 = Math.min(y0, s[1] - s[2] * 1.2); y1 = Math.max(y1, s[1] + s[3] * 0.7); }
  const sc = o.cell, tt = ((t % 1) + 1) % 1 * 32, k = o.k === undefined ? 1 : o.k; if (k <= 0) return;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x1); x++) {
    const p = y * W + x; if (o.z !== undefined && out.Z[p] < o.z) continue; let h = 0; const wob = wave(x / sc / 1.6 + 3, y / sc * 0.45 + tt, o.seed || 0) - 0.5;
    for (const s of src) { if (s[5] !== undefined && out.Z[p] < s[5]) continue; const v = (s[1] - y) / s[2]; if (v < -s[3] / s[2] * 0.7 || v > 1.15) continue; const vv = Math.max(0, v), u = Math.abs(x + 0.5 - s[0] - (s[4] || 0) * vv * (0.4 + 0.6 * vv) + wob * s[3] * 2.4 * vv) / s[3], wd = v < 0 ? Math.sqrt(Math.max(0, 1 - Math.pow(v * s[2] / s[3] / 0.7, 2))) : Math.pow(Math.max(0, 1 - vv / 1.1), 0.75) * (1 + 0.35 * Math.sin(Math.min(1, vv * 1.6) * Math.PI)), q = (wd - u) * (1 - 0.5 * vv); if (q > h) h = q; }
    if (h <= 0) continue; const n = wave(x / sc, y / sc * 0.5 + tt, (o.seed || 0) + 2), g = h * 1.2 + (n - 0.58) * 1.3; if (g < 0.1) continue; if (g > 0.86 && k > 0.6) { out.A[p] = 0; out.L[p] = Math.max(out.L[p], 0.8 + (g - 0.86) * 0.5); continue; } const a = clamp(g < 0.34 ? 0.26 + (g - 0.1) * 0.7 : 0.43 + (g - 0.34) * 0.75) * k; if (a > out.A[p] && out.L[p] < 0.8) out.A[p] = a;
  }
}

// ================================================================ 沒有他的橋：每一步鏡頭算一次就好
let base = null; const cache = new Map(), LOOK = { key: { d: [-0.62, 0.8, 0.5], i: 0.95, soft: 7 }, fill: { d: [0.4, 0.15, 1], i: 0.4 }, rim: { d: [0.55, 0.45, -0.8], i: 1.6 }, amb: 0.27, ground: paving, gmat: 0.46, gkey: 0.8, gamb: 1.3, far: 34 };
function stageAt(cam, ss) { const key = cam.p.join() + ss + (cam.shift || ''); if (cache.has(key)) return cache.get(key); base = base || walls(); const a = E.frame(), b = E.frame(); E.render(base, cam, Object.assign({}, LOOK, { ss }), a); E.render(new Scene(), cam, Object.assign({}, LOOK, { ss: 1 }), b); const v = { a, plain: b }; if (cache.size > 3) cache.clear(); cache.set(key, v); return v; }

function draw(seg, f, o) {
  o = o || {}; const t = seg === 'in' ? f : SEG.in, cam = camAt(t), out = E.frame(), loop = seg === 'in' ? (f - SEG.in) / SEG.stay : f / SEG.stay, ss = o.ss || 1;
  const P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), S = body(P), I = S.info; if (seg === 'out' && f > 2) cam.shift = [[0, 0], [0, 12], [0, 12], [0, 26], [0, 26], [3, 34], [-2, 27], [0, 30]][Math.min(7, f - 3)];      // 馬立起來，鏡頭跟著抬
  const B = stageAt(cam, ss), vis = seg === 'in' ? smooth(14, 50, f) : 1;
  // 只算他站的那一塊；石板上的影子＝有他的地面 ÷ 沒有他的地面
  const c = project(cam, add3(P.root, [-0.1, 1.7, 0])), wd = (seg === 'out' ? 1.75 : 1.45) * c[3], box = [Math.max(0, Math.floor(c[0] - wd)), Math.max(0, Math.floor(c[1] - 2.3 * c[3])), Math.min(W, Math.ceil(c[0] + wd + 1.1 * c[3])), Math.min(H, Math.ceil(c[1] + 2.1 * c[3]))], him = E.frame();
  E.render(S, cam, Object.assign({}, LOOK, { ss, only: box }), him);
  // 霧：越遠越濃，他背後的霧裡有一片月光
  const mz = project(cam, [0.05, 2.45, -14]), dist = cam.p[2] - P.root[2], gone = 1 - Math.exp(-Math.max(0, dist - 7.4) * 0.2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, u = (x - mz[0]) / 190, v = (y - mz[1]) / 170, g = Math.exp(-u * u - v * v), n = fbm(x / 90 + 1, y / 44, 3.3), air = 0.115 + g * 0.52 + (n - 0.5) * 0.2 * (0.35 + g), z = B.a.Z[p], hor = smooth(205, 260, y) * (1 - smooth(262, 330, y)); let l = B.a.L[p];
    if (B.a.M[p] < 128 && him.L[p] > 0 && him.M[p] < 128 && B.plain.L[p] > 0.004) l *= clamp(him.L[p] / B.plain.L[p]); const k = z > 1e8 ? 1 : Math.max(1 - Math.exp(-Math.max(0, z - 5.4) * 0.15), hor * 0.34 * smooth(0.3, 0.7, fbm(x / 70 + 8, y / 16, 1) + 0.12)); l = mix(l, air, k); const m = him.M[p] / 255; out.Z[p] = Math.min(z, him.Z[p]); out.M[p] = him.M[p];
    if (m > 0) { l = mix(l, mix(him.L[p], air * 0.72, gone * (1 - vis * 0.5) + (1 - vis) * 0.3), m * (seg === 'in' ? smooth(11, 30, f) : 1)); out.A[p] = him.A[p] * mix(0.35, 1, vis); } out.L[p] = clamp(l);
  }
  // 火：一開始隔著霧，只有朦朧的一點
  const n = project(cam, I.neck), s = n[3], big = seg === 'out' ? 1 + 0.5 * smooth(3, HIT, f) : 1, fk = seg === 'in' ? smooth(3, 13, f) * mix(0.62, 1, smooth(16, 40, f)) : 1, dr = seg === 'in' && f < WALK ? -0.1 * s : 0, L = (seg === 'in' && f < WALK ? 0.1 : 0) + (seg === 'out' ? 0.12 * smooth(3, HIT, f) : 0);
  fire(out, [[n[0], n[1], 0.5 * s * big, 0.1 * s, -4 + dr], [n[0] - 0.07 * s, n[1], 0.28 * s * big, 0.056 * s, -7 + dr], [n[0] + 0.07 * s, n[1] + 1, 0.32 * s * big, 0.056 * s, 5 + dr]], loop, { cell: 0.085 * s, z: n[2] - 0.05, seed: 1, k: fk });
  // 鬃毛、尾巴：每一撮都有自己離鏡頭多遠，被身體、腿、大劍擋住的就不畫
  const M = I.mane.map((q) => project(cam, q)); fire(out, M.map((q, i) => [q[0], q[1] + 0.03 * q[3], (0.09 + 0.125 * Math.abs(Math.sin(i * 1.75 + 0.4))) * q[3], (0.054 + 0.012 * Math.sin(i * 2.9)) * q[3], -(0.13 + L) * q[3], q[2] - 0.13]), loop, { cell: 0.062 * s, seed: 7, k: fk * 0.86 });
  const fl = project(cam, I.forelock); fire(out, [[fl[0], fl[1], 0.13 * s, 0.035 * s, -0.05 * s, fl[2] - 0.13]], loop, { cell: 0.05 * s, seed: 9, k: fk * 0.8 });
  const tl = I.tail.map((q) => project(cam, q)); fire(out, tl.map((q, i) => { const k = i / 15; return [q[0], q[1], (0.15 - k * 0.03 + 0.04 * Math.sin(i * 2.1)) * q[3], (0.068 - k * 0.038) * q[3], -0.06 * q[3], q[2] - 0.05]; }), loop, { cell: 0.07 * s, seed: 4, k: fk * 0.8 });
  for (const q of I.eyes) { const e = project(cam, q), X = Math.round(e[0]), Y = Math.round(e[1]); if (X > 1 && Y > 1 && X < W - 1 && Y < H - 1 && out.Z[Y * W + X] > e[2] - 0.12) glow(out, e[0], e[1], Math.max(2.5, 0.055 * s), 0, 0.34 * fk); }
  glow(out, n[0], n[1] - 0.15 * s, 0.75 * s * big, 0.09 * fk, 0);
  // 噴氣：從兩個鼻孔往下、往外散
  const nose = project(cam, lerp3(I.nose[0], I.nose[1], 0.5)), hz = I.headZ; const snort = (k, w) => { if (k <= 0 || k >= 1) return; for (const e of [1, -1]) puff(out, nose[0] + (hz[0] * 0.16 + e * 0.17) * k * s * w, nose[1] + (0.03 + k * 0.46) * s * w, (0.06 + k * 0.24) * s * w, (0.06 + k * 0.27) * s * w, Math.sin(Math.min(1, k * 0.9 + 0.2) * Math.PI) * 0.95, 3 + e * 2 + k * 1.2, 0.66); };
  if (seg === 'stay') snort((f - 15) / 9, 1); if (seg === 'in') { snort((f - WALK - 1) / 8, 0.9); for (const a of [16, 26, 36]) snort((f - a) / 6, 0.6); } if (seg === 'out') snort((f - 6) / 6, 1.1);
  // 蹄子踩下去：石板上一點霧
  if (seg === 'in' && f < WALK + 2) for (let j = 0; j < 4; j++) { const off = [0.25, 0.75, 0, 0.5][j], u = ((f / CYC - off) % 1 + 1) % 1; if (u < 0.3 && f > 18) { const q = project(cam, I.hoof[j]); puff(out, q[0], q[1], (0.12 + u * 0.9) * q[3], (0.05 + u * 0.25) * q[3], (0.3 - u) * 1.4 * vis, j * 3 + u * 3, 0.36); } }
  if (seg === 'out' && f === HIT) { const a = project(cam, body(poseOut(HIT - 1)).info.tip), e = project(cam, lerp3(I.hand, I.tip, 0.72)); smear(out, a, [a[0] + 46, a[1] + 34], e, 0.1, 0.97, 0.8, 3, 13); }
  if (seg === 'out' && f >= HIT) { const e = project(cam, I.tip); glow(out, e[0], e[1], 13 - (f - HIT) * 2, 0.3, 0); const dk = [1, 0.92, 0.74, 0.5, 0.36, 0.3, 0.3][f - HIT]; for (let p = 0; p < N; p++) out.L[p] *= dk; }
  return finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.8);
}
module.exports = { id: 'dullahan', RAMP, KEY, SEG, FX: '', draw };
