'use strict';
/*
 * 選角動畫：巫女（朱紅）。全程戴著般若面，不露臉（面具是自己設計的，畫在 miko-body.js）
 *   登場 40 格：千鳥居底下的石階，盡頭一片霧光。鈴聲響起，她從階梯盡頭一階一階走下來——先看到兩支角和一張白白的面具，紙垂飄過畫面
 *   停留 32 格（頭尾接得起來）：頭很慢地偏一下，面具的表情跟著變；御幣輕晃，袖子、鬢髮隨風
 *   出戰 15 格：背後霧裡的影子變成荒魂的樣子，面具的眼睛亮起朱紅，紙垂燒起來，朝鏡頭揮下御幣。收黑，最後剩下面具的兩隻眼睛
 * 只有袴、紙繩、滾邊、鳥居受光的邊、面具的嘴唇和眼眶是朱紅，其他都是灰的。
 */
const E = require('./engine.js'), body = require('./miko-body.js'), { glow, finish, fadeIn, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, project, Scene, T } = E, RED = body.RED, SC = body.SCALE;
const RAMP = ['#060506', '#0d0b0c', '#161314', '#211e1f', '#2f2b2c', '#413b3c', '#575050', '#706968', '#8e8784', '#b0a9a4', '#d5cec8', '#f6f2ec'], KEY = ['#4d1010', '#8f1d1a', '#d8402a', '#ff9d6b', '#fff0dc'];
const SEG = { in: 40, stay: 32, out: 15 }, TAU = Math.PI * 2;
const TREAD = 0.55, RISE = 0.15, TOP = 7, PER = 4, WALK = 4;      // 一階多深、多高、幾階到頂、幾格走一階、第幾格開始走
const stair = (n) => Math.min(TOP, n) * RISE;                      // 第 n 階多高（她最後站在第 0 階）
// back：出戰時退後兩步，讓背後的影子站得下
function camAt(t, back) { const k = step(t, 28), q = back || 0; return { p: [0, mix(mix(0.28, 1.13, k), 1.0, q), mix(mix(5.2, 2.08, k), 2.8, q)], look: [0, mix(mix(0.86, 1.228, k), 1.12, q), 0], fov: 38 }; }

// ================================================================ 景：石階、一座一座的鳥居
function place() {
  const S = new Scene();
  const stone = S.mat({ a: 0.62, b: 0.03, tex: (x, y, z) => { const f = fbm(x * 3 + 5, y * 9, z * 6); E.tex(f * 0.3, 0.84 + f * 0.18); } });
  // 柱子朝隧道裡面的那一側、橫梁的下緣沾到盡頭的光：只有那一道邊是朱紅（圓柱的座標：z 軸 = 世界的 −x）
  const post = (s) => S.mat({ a: 0.24, b: 0.01, tex: (x, y, z) => { const g = fbm(x * 9, y * 1.6, z * 9), e = smooth(0.62, 0.95, s * z / Math.hypot(x, z) + (g - 0.5) * 0.24) * (x < 0.03 ? 1 : 0); E.tex(g * 0.4, 0.9 + g * 0.16, e); } }), PL = post(-1), PR = post(1);
  const wood = S.mat({ a: 0.24, b: 0.01, tex: (x, y, z, q) => { const g = fbm(x * 1.6, y * 9, z * 9), v = Math.abs(q.r4) > 0.5 ? (y + q.y + q.w) : (q.z + q.w - z); E.tex(g * 0.4, 0.9 + g * 0.16, smooth(0.032, 0.014, v + (g - 0.5) * 0.02) * smooth(1.4, 0.8, Math.abs(x))); } }), dark = S.mat({ a: 0.12, tex: (x, y, z) => { E.tex(0, 1); }, b: 0 });
  S.group(0); for (let n = -7; n < TOP; n++) S.box(new T(null, [0, stair(n) - 0.2, -n * TREAD]), [1.5, 0.2, TREAD / 2 + 0.02], 0.02, stone); S.box(new T(null, [0, stair(TOP) - 0.2, -TOP * TREAD - 9 + TREAD / 2]), [1.5, 0.2, 9], 0.02, stone);
  for (let i = -2; i < 10; i++) { const z = -0.85 - i * 1.3, n = Math.max(-7, Math.round(-z / TREAD)), y = stair(n) - 0.05, lean = Math.sin(i * 5.3) * 0.5, F = new T(null, [Math.sin(i * 3.1) * 0.015, y, z]).at([0, 0, 0], 0, Math.sin(i * 2.2) * 1.2, lean); for (const s of [1, -1]) { S.group(0); S.cone(F.p([s * 1.19, 0, 0]), F.p([s * 1.13, 2.36, 0]), 0.088, 0.076, s > 0 ? PR : PL); S.cone(F.p([s * 1.19, 0, 0]), F.p([s * 1.188, 0.24, 0]), 0.1, 0.1, dark); }
    S.group(0); S.box(F.at([0, 1.98, 0]), [1.36, 0.06, 0.045], 0.012, wood); S.box(F.at([0, 2.18, 0]), [0.06, 0.14, 0.035], 0.01, wood); S.box(F.at([0, 2.4, 0], 90, 0, 0), [1.55, 0.055, 0.05], 0.012, wood, 0.028); S.box(F.at([0, 2.5, 0], 90, 0, 0), [1.64, 0.075, 0.03], 0.012, dark, 0.03); }
  return S;
}
// 霧光：隧道盡頭最亮，往外暗下去
function light(cam) { const c = project(cam, [0, stair(TOP) + 0.95, -14]); return (x, y) => { const u = (x + 0.5 - c[0]) / 150, v = (y + 0.5 - c[1]) / 118, g = Math.exp(-u * u - v * v), w = Math.exp(-u * u * 0.22 - v * v * 0.3); return 0.09 + 0.24 * w + 0.6 * g; }; }
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }
// 紅色的東西：料子只寫了記號，照那一點有多亮換成代表色——暗的地方是前兩階、受光的地方第三階；底下的亮度壓平，兩種顏色才不會打架
function tint(F, i) {
  const a = F.A[i]; if (a <= 0) return; const l = F.L[i]; if (Math.abs(a - body.HK) < 0.02) { F.A[i] = 0.07 + 0.48 * smooth(0.12, 0.72, l) + 0.1 * smooth(0.75, 1, l); F.L[i] = 0.09; return; }
  const c = clamp(a / RED); if (a > RED * 1.05) return; F.A[i] = c * (0.22 + 0.4 * smooth(0.1, 0.8, l)); F.L[i] = mix(l, 0.16, c * 0.8);
}
function scenery(cam) {
  return once('place', cam, () => {
    const F = E.frame(), lit = light(cam); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const tr = Math.pow(n3(x / 11 + 3, 2, 1), 2) * smooth(60, 200, Math.abs(x - 320)); F.L[y * W + x] = lit(x, y) * (1 - tr * 0.75) * (0.94 + 0.12 * fbm(x / 90, y / 60, 3)); }
    const sky = Float32Array.from(F.L); E.render(place(), cam, { ss: 1, key: { d: [0.05, 0.42, -1], i: 1.5, soft: 5 }, fill: { d: [0.1, 0.5, 1], i: 0.07 }, rim: { d: [0, 0.25, -1], i: 1.5 }, amb: 0.11, far: 40 }, F);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, z = F.Z[p]; if (z > 1e8) continue; const d = z - cam.p[2], near = smooth(-0.4, 3.4, d), fog = 1 - Math.exp(-Math.max(0, d - 0.5) * 0.2), e = F.A[p]; F.L[p] = mix(F.L[p] * mix(0.55, 1, smooth(-1, 2.6, d)), sky[p] * 1.05, fog); F.A[p] = e * near * 0.56 * (1 - fog * 0.72); if (F.A[p] < 0.2) F.A[p] = 0; else F.L[p] = Math.min(F.L[p], 0.2); }
    F.sky = sky; return F; });
}

// ================================================================ 她的動作
const HR = { p: [-0.36, 1.11, 0.16], d: [0.0, 1, -0.06], pole: [-0.3, -1, -0.5] }, HL = { p: [0.415, 1.05, 0.12], pole: [0.3, -1, -0.5] };
const REST = () => ({ root: [0, 0, 0], yaw: 5, lean: 2, sway: 0, breath: 0, wind: 0, gust: 1, step: [0.25, 0], foot: [[0.085, 0, 0.07], [-0.085, 0, -0.01]], head: { yaw: -7, pitch: 5, roll: 3 }, R: { p: HR.p.slice(), d: HR.d.slice(), pole: HR.pole }, L: { p: HL.p.slice(), pole: HL.pole }, shide: 1, wild: 0 });
function poseIn(f) {
  const P = REST(), s = Math.max(0, Math.min(TOP, (f - WALK) / PER)), i = Math.min(TOP - 1, Math.floor(s)), u = s >= TOP ? 1 : s - i, going = f >= WALK && s < TOP, from = TOP - i, y = mix(stair(from), stair(from - 1), smooth(0.25, 0.85, u)), z = -mix(from, from - 1, smooth(0.05, 0.95, u)) * TREAD, L = i % 2 === 0;      // L：這一步是左腳先下去
  P.root = [0, y, z]; const amp = going ? 1 : 0, sw = Math.sin(u * Math.PI) * amp; P.root[1] -= 0.018 * sw; P.sway = (L ? -1 : 1) * 1.5 * sw; P.wind = (f - SEG.in) / SEG.stay * TAU; if (f >= 35) { P.wind2 = Math.floor((f - SEG.in) / 2) * 2 / SEG.stay * TAU; P.wind = Math.floor((f - SEG.in + 1) / 2) * 2 / SEG.stay * TAU; }
  // 往下踏的那隻腳：從上上一階跨過來，腳跟過了石階的邊才往下放；另一隻留在原來那一階
  if (going) { const zk = smooth(0, 0.72, u), z0 = -(i ? from + 1 : from) * TREAD, z1 = -(from - 1) * TREAD, fz = mix(z0, z1, zk), n = (q) => Math.max(0, Math.round(-(q - 0.012) / TREAD)), fy = Math.max(stair(n(fz - 0.1)), stair(n(fz + 0.16))) + Math.sin(zk * Math.PI) * 0.05, lead = [0.085, fy - P.root[1], fz - z + 0.02], stay = [0.085, stair(from) - P.root[1], -from * TREAD - z + 0.02], flip = (q) => [-q[0], q[1], q[2]]; P.foot = L ? [lead, flip(stay)] : [stay, flip(lead)]; P.step = L ? [sw * 0.95 + 0.2, -0.25 * sw] : [-0.25 * sw + 0.1, sw * 0.95]; }
  P.R.p[1] += -0.014 * sw; P.R.d[0] += (L ? 0.05 : -0.05) * sw; P.L.swing = (L ? 3 : -1) * sw; P.R.swing = (L ? 1 : -3) * sw; P.gust = mix(1.5, 1, smooth(29, 35, f)); P.hem = 1 - smooth(29, 34.5, f); P.shide = mix(1.7, 1, smooth(31, 39, f)); P.head.pitch = mix(10, 5, smooth(27, 34, f));  return P;
}
// 停留：頭很慢地偏一下（能劇的動法：角度一變，面具的表情就不一樣）。御幣和紙垂在雙數格動，頭、袖子和鬢髮輪流在單數格動——每一格都有東西在動，要存的卻少很多
function poseStay(f) { const P = REST(), at = (n, o) => Math.floor((f + o) / n) * n / SEG.stay * TAU, a = at(2, 0), h = at(4, 3) , b = at(4, 1); P.wind = b; P.wind2 = a; P.hem = 0; nod(P, h); return P; }
function nod(P, h) { P.head.roll += (1 - Math.cos(h)) * -1.7; P.head.pitch += (1 - Math.cos(h)) * 1.3; P.head.yaw += Math.sin(h) * 1.5; }
// 停留的時候紙垂會掃過的那一塊：後面鳥居的紅邊在這裡先拿掉，紙垂動的時候代表色就完全不用重存
function swept(cam) { return once('swept', cam, () => { const M = new Uint8Array(N); for (let f = 0; f < SEG.stay; f += 2) for (const q of body(poseStay(f)).shide) { const c = project(cam, q), r = 0.066 * c[3]; for (let y = Math.max(0, Math.floor(c[1] - r)); y < Math.min(H, c[1] + r); y++) for (let x = Math.max(0, Math.floor(c[0] - r)); x < c[0] + r; x++) if (Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]) < r) M[y * W + x] = 1; } return M; }); }
const HIT = 8;
// 右手和御幣：舉到頭的左上方 → 從旁邊繞下來 → 揮到身前。身體往前傾，臉一直看得到
const KEYS = [[0, HR], [2.6, { p: [-0.43, 1.5, 0.12], d: [-0.3, 1, -0.24], pole: [-0.9, -0.6, 0.1] }], [5, { p: [-0.41, 1.68, 0.1], d: [-0.34, 0.86, -0.38], pole: [-1, -0.1, 0.5] }], [5.8, { p: [-0.41, 1.68, 0.1], d: [-0.34, 0.86, -0.38], pole: [-1, -0.1, 0.5] }], [7, { p: [-0.42, 1.36, 0.34], d: [-0.5, 0.55, 0.67], pole: [-1, -0.2, 0] }], [HIT, { p: [-0.12, 1.02, 0.5], d: [0.42, -0.34, 0.84], pole: [-1, -0.4, 0] }], [99, { p: [-0.1, 1.0, 0.5], d: [0.44, -0.38, 0.8], pole: [-1, -0.4, 0] }]];
function poseOut(f) {
  const P = REST(), up = smooth(0, 5, f), dn = smooth(5.8, HIT, f), v = (a, b, k) => a.map((q, i) => mix(q, b[i], k)); let i = 0; while (f > KEYS[i + 1][0]) i++; const [fa, A] = KEYS[i], [fb, B] = KEYS[i + 1], k = smooth(0, 1, (f - fa) / (fb - fa)), kk = i >= 3 ? (f - fa) / (fb - fa) : k; P.wind = Math.min(f, 9) / 11 * TAU; P.gust = 1 + 1.6 * up; P.hem = up;
  P.R = { low: mix(0.17, 0.04, smooth(1.6, 3.6, f)), p: v(A.p, B.p, kk), d: v(A.d, B.d, kk), pole: v(A.pole, B.pole, kk), swing: -16 * up + 22 * dn }; P.L.p = v(HL.p, [0.4, 1.06, -0.06], up); P.L.swing = 12 * up;
  P.lean = mix(mix(2, -5, up), 17, dn); P.yaw = mix(mix(5, -10, up), 14, dn); P.head = { yaw: mix(mix(-7, 10, up), -12, dn), pitch: mix(mix(5, 8, up), -13, dn), roll: mix(3, -2, up) }; P.wild = smooth(1.5, 5, f); P.eyeGlow = smooth(2, 5, f) * 0.8; P.burn = smooth(1.5, 5, f); P.fly = dn > 0 ? [-0.5 * dn, 1.1 * dn, -0.9 * dn] : [0.2 * up, 0.2 * up, -0.3 * up]; P.step = [mix(0.25, 0.9, dn), 0]; P.foot = [[0.085, 0, mix(0.07, 0.1, dn)], [-0.085, 0, -0.01]]; return P;
}

// ================================================================ 飄過畫面的紙垂：四折的紙條，一張一張翻
const PAPERS = [[168, 30, 6, 3.4, 9, 0.9, 1], [-90, 45, 8, 4.2, 14, 2.4, 1.5], [215, -30, 12, 2.3, 13, 4.1, 1.2], [-125, 80, 15, 3.6, 17, 0.4, 1.8], [205, -10, 18, 2.4, 17, 3.3, 1.6]];      // [x, y, 第幾格出現, 每格往右, 每格往下, 相位, 多大]
// 一張：四折的閃電形，a 整張轉多少、tw 翻到哪一面（側面的時候很窄）、al 多實
function slip(out, x, y, s, a, tw, l, al) {
  const w = 7 * s, h = 8.5 * s, fo = 0.28 + 0.72 * Math.abs(Math.cos(tw)), c = Math.cos(a), n = Math.sin(a), R = Math.ceil(h * 2.6); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = Math.round(x + i), Y = Math.round(y + j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const u = (i * c + j * n) / fo, v = -i * n + j * c + u * 0.42 + h * 2, k = Math.floor(v / h); if (k < 0 || k > 3 || Math.abs(u - (k % 2 ? 0.34 : -0.34) * w) > w * 0.64) continue; const p = Y * W + X; out.L[p] = mix(out.L[p], l * (k % 2 ? 0.7 : 1) * (0.72 + 0.28 * Math.cos(tw + k * 0.5)) + 0.06, al); out.A[p] *= 1 - al; } }

function draw(seg, f, o) {
  o = o || {}; if (seg === 'stay' && f % 2 === 0 && f > 0 && !o.crop) { const r = paint(seg, f, o); r.A.set(paint(seg, f - 1, o).A); return r; }      // 雙數格只有紙垂在動，它沒有代表色：代表色直接用前一格的，就不用重存
  return paint(seg, f, o);
}
function paint(seg, f, o) {
  const ss = o.ss || 1, t = seg === 'in' ? f : SEG.in, cam = camAt(t, seg === 'out' ? (f < 2 ? 0 : 1) : 0), P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), bg = scenery(cam), out = { L: Float32Array.from(bg.L), A: Float32Array.from(bg.A), Z: Float32Array.from(bg.Z), M: new Uint8Array(N) };
  if (seg === 'stay' || (seg === 'in' && f >= 32) || (seg === 'out' && f < 1)) { const M = swept(cam); for (let p = 0; p < N; p++) if (M[p]) out.A[p] = 0; }
  if (seg === 'out') shade(out, cam, f);
  // ---- 她
  const S = body(P), F = E.frame(), r0 = P.root, c = project(cam, [0, r0[1] + 0.85, r0[2]]), box = [Math.max(0, Math.floor(c[0] - 0.72 * c[3])), Math.max(0, Math.floor(c[1] - 1.1 * c[3])), Math.min(W, Math.ceil(c[0] + 0.72 * c[3])), Math.min(H, Math.ceil(c[1] + 1.1 * c[3]))];
  if (seg === 'out' && f > 0) { box[0] = 60; box[1] = 0; box[2] = 580; box[3] = H; }
  const big = { p: cam.p.map((v) => v * SC), look: cam.look.map((v) => v * SC), fov: cam.fov, shift: cam.shift }; if (o.crop) for (let i = 0; i < 4; i++) box[i] = i < 2 ? Math.max(box[i], o.crop[i]) : Math.min(box[i], o.crop[i]);
  E.render(S, big, { ss, key: { d: [0.55, 0.72, 0.66], i: 1.08, soft: 3.5 }, fill: { d: [-0.6, 0.08, 0.8], i: 0.56 }, rim: { d: [0.12, 0.55, -0.85], i: 1.2 }, amb: 0.24, only: box, far: 30 * SC }, F); for (let p = 0; p < N; p++) if (F.Z[p] < 1e8) F.Z[p] /= SC;
  const vis = seg === 'in' ? smooth(3, 13, f) : 1, sil = seg === 'in' ? smooth(9, 19, f) : 1, mist = seg === 'in' ? mix(0.34, 0.16, smooth(7, 27, f)) : 0.16;      // 剛出現的時候霧比較濃、只是一個暗的人影
  const hq = project(cam, S.head.p([0, -0.135, 0.06])), early = seg === 'in' && f < 20 ? smooth(4, 10, f) : 0;      // 遠遠的先看到兩支角和一張白白的面具，身體後來才清楚
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) { const p = y * W + x, top = early && y < hq[1] && Math.abs(x - hq[0]) < 0.12 * hq[3], m = F.M[p] / 255 * (top ? Math.max(vis, early) : vis); if (m <= 0 || F.Z[p] > bg.Z[p] + 0.03) continue; tint(F, p); F.L[p] *= mix(0.3, 1, top ? Math.max(sil, early) : sil); F.A[p] *= smooth(0.05, 0.6, sil); const fog = (1 - Math.exp(-Math.max(0, F.Z[p] - cam.p[2] - 0.2) * mist)) * (top ? 0.45 : 1); out.L[p] = mix(out.L[p], mix(F.L[p], bg.sky[p], fog), m); out.A[p] = mix(out.A[p], F.A[p] * (1 - fog * 0.8), m); out.Z[p] = F.Z[p]; out.M[p] = F.M[p]; }
  // 飄過去的紙垂
  if (seg === 'in') for (const [x, y, at, vx, vy, ph, s] of PAPERS) { const n = f - at; if (n < 0 || n > 17) continue; slip(out, 200 + x + n * vx + Math.sin(n * 0.42 + ph) * 13, y + n * vy * 0.85 - 20, s, Math.sin(n * 0.5 + ph) * 0.7 + 0.3, n * 0.62 + ph, 0.85, smooth(-1, 3, n) * smooth(18, 12, n)); }
  if (seg === 'out') burn(out, cam, S, f);
  finish(out, seg === 'in' ? fadeIn(f) : 1, 0.86);
  if (seg === 'out' && f >= 11) { const e = S.eyes.map((q) => project(cam, q)), r = 0.022 * e[0][3]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, near = e.some((q) => Math.hypot(x + 0.5 - q[0], y + 0.5 - q[1]) < r); out.L[p] *= [0.7, 0.34, 0.08, 0][f - 11]; out.A[p] *= near && out.A[p] > 0.4 ? [1, 1, 0.9, 0][f - 11] : [0.85, 0.42, 0, 0][f - 11]; } }      // 收黑：面具的兩隻眼睛最後才滅
  return out;
}
// 她背後霧裡的影子：從她自己的樣子變成荒魂——頭髮往上揚、背後多一把長刀、眼睛不畫在影子上（發紅的是面具的眼睛）
function shade(out, cam, f) {
  const k = smooth(0.4, 5.4, f), k2 = smooth(8, 13.5, f), feet = project(cam, [0, 0, 0]), s = mix(feet[3] * 0.96, 300, k) + 170 * k2, by = mix(feet[1], 46 + 1.515 * 300, k) + 170 * 1.515 * k2, L = [], add = (a, b, c, d, r0, r1) => L.push([a, b, c, d, r0, r1]), w = Math.min(f, 6) * 0.9;
  add(0, 0, 0, 1.0, 0.36, 0.14); add(0, 0.95, 0, 1.3, 0.14, 0.12); add(-0.14, 1.33, 0.14, 1.33, 0.06, 0.06); add(0, 1.35, 0, 1.52, 0.05, 0.1); for (const q of [1, -1]) { add(q * 0.14, 1.31, q * 0.42, 1.12, 0.06, 0.07); add(q * 0.41, 1.08, q * mix(0.42, 0.52, k), mix(0.75, 0.6, k), 0.095, 0.05); }
  for (let i = 0; i < 9; i++) { const wide = i / 8 * 2 - 1; let g = mix(-Math.PI / 2, Math.PI / 2 - wide * 1.95, k), x = wide * 0.07, y = 1.53; const len = 0.095 + 0.028 * ((i * 5) % 4) + 0.02 * Math.abs(wide); for (let j = 0; j < 4; j++) { const X = x + Math.cos(g) * len * k, Y = y + Math.sin(g) * len * k; add(x, y, X, Y, 0.05 * (1 - j / 4), 0.05 * (1 - (j + 1) / 4) + 0.002); x = X; y = Y; g += Math.sin(w + i * 1.7 + j * 1.1) * 0.42; } }
  if (k > 0.2) { add(-0.4, 1.78, 0.56, 0.62, 0.017 * k, 0.02 * k); add(-0.245, 1.55, -0.175, 1.607, 0.018 * k, 0.018 * k); }
  const x0 = 320; for (let y = 0; y < H; y++) for (let x = 60; x < 580; x++) { const X = (x + 0.5 - x0) / s, Y = (by - y) / s; let d = 1; for (const c of L) { const dx = c[2] - c[0], dy = c[3] - c[1], h = clamp(((X - c[0]) * dx + (Y - c[1]) * dy) / (dx * dx + dy * dy || 1e-6)), q = Math.hypot(X - c[0] - dx * h, Y - c[1] - dy * h) - mix(c[4], c[5], h), kk = 0.035, m = Math.max(kk - Math.abs(q - d), 0) / kk; d = Math.min(d, q) - m * m * kk * 0.25; } const m = smooth(0.02, -0.012, d) * smooth(0, 1.6, f) * smooth(360 + 60 * k2, 250 + 110 * k2, y), p = y * W + x; out.L[p] *= 1 - 0.86 * m; out.A[p] *= 1 - 0.95 * m; }
}
// 一朵火：下面圓、上面尖，邊上捲著（x, y 是根）
function fire(out, x, y, h, t, seed) {
  for (let j = -Math.ceil(h * 0.2); j <= h; j++) { const v = j / h, w = h * 0.27 * (v < 0 ? Math.sqrt(Math.max(0, 1 - v * v * 25)) : Math.pow(1 - v, 0.75) * (1 + 0.5 * Math.sin(v * 7 + t * 5 + seed) * v)), cx = x + Math.sin(v * 4.2 - t * 6 + seed) * h * 0.16 * Math.max(0, v); for (let i = Math.floor(cx - w); i <= cx + w; i++) { const Y = Math.round(y - j); if (i < 0 || Y < 0 || i >= W || Y >= H) continue; const d = Math.abs(i + 0.5 - cx) / Math.max(0.6, w), n = fbm(i / 5 + seed * 3, Y / 7 + t * 6, seed), a = clamp(1.15 - d * 0.75 - Math.max(0, v) * 0.75 + (n - 0.5) * 0.9), p = Y * W + i; if (a > 0.2) out.A[p] = Math.max(out.A[p], a * 0.95); else if (a > 0.1) out.L[p] = Math.max(out.L[p], 0.45); } }
}
// 紙垂燒起來；揮下來的時候帶著一道火
function burn(out, cam, S, f) {
  const e = smooth(1.5, 4, f), T0 = f / 8; if (e > 0 && f <= HIT + 1) for (let i = 0; i < S.shide.length; i++) { const q = project(cam, S.shide[i]), h = (0.17 + 0.07 * Math.sin(f * 2 + i * 2.1)) * q[3] * e; if (q[1] > H + 40) continue; if (i % 2) glow(out, q[0], q[1] - h * 0.3, h * 1.9, 0.2 * e, 0); fire(out, q[0], q[1] + 0.03 * q[3], h, T0 + i * 0.37, i * 1.7); }
  if (f < HIT - 1 || f > HIT + 2) return; const tip = (t) => { const c = camAt(SEG.in, 1), q = project(c, body(poseOut(t)).tip); return [q[0], q[1]]; }, A = tip(5.8), M = tip(7), C0 = tip(HIT), C = [C0[0] + (C0[0] - M[0]) * 0.35, C0[1] + 46], B = [M[0] * 2 - (A[0] + C0[0]) / 2 - 26, M[1] * 2 - (A[1] + C0[1]) / 2], [from, to, k] = [[0.02, 0.6, 1], [0.2, 1.08, 1], [0.5, 1.08, 0.7], [0.72, 1.08, 0.42]][f - HIT + 1]; firearc(out, A, B, C, from, to, k, f);
}
// 御幣劃過去的火：一絲一絲的，前緣捲起來、後面散掉
function firearc(out, A, B, C, from, to, k, f) {
  for (let i = 0; i <= 1100; i++) { const u = mix(from, to, i / 1100), v = 1 - u, x = v * v * A[0] + 2 * u * v * B[0] + u * u * C[0], y = v * v * A[1] + 2 * u * v * B[1] + u * u * C[1]; let tx = 2 * v * (B[0] - A[0]) + 2 * u * (C[0] - B[0]), ty = 2 * v * (B[1] - A[1]) + 2 * u * (C[1] - B[1]); const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; const w = 5 + 30 * u * u, q = (u - from) / (to - from);
    for (let d = -w; d <= w; d += 0.5) { const e = d / w, st = n3(e * 7 + 4, u * 2.2, f), lick = fbm(e * 3.4 + 9, u * 9 - f * 1.7, f * 0.6), lead = to - 0.13 * e * e - 0.1 * lick; if (u > lead) continue; const c = smooth(0, 0.75, q + (lick - 0.5) * 0.5) * smooth(1.02, 0.42, Math.abs(e) + (0.52 - lick) * 1.5) * k; if (c < 0.08) continue; const X = Math.round(x - ty * d), Y = Math.round(y + tx * d); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X, hot = smooth(0.2, 0.0, lead - u), a = c * (0.1 + 0.75 * st * st + 0.3 * (lick - 0.4)) + hot * 0.4 * c; if (a > 0.3 && a > out.A[p]) { out.A[p] = Math.min(0.95, a); out.L[p] = 0.2; } else if (!(out.A[p] > 0.3)) { out.L[p] = mix(out.L[p], 0.2 + a * 0.62, clamp(c * 1.4)); out.A[p] = 0; } } }
}
module.exports = { id: 'miko', RAMP, KEY, SEG, FX: '', draw, pose: { in: poseIn, stay: poseStay, out: poseOut } };
