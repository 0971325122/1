'use strict';
/*
 * 選角動畫：魔彈射手（藍黑）
 *   登場 52 格：荒廢的塔頂，雲從很大的月亮前面散開，露出一個背對鏡頭站著的人。火光從他握槍的地方往上，沿著槍管一路燒到槍口
 *   停留 32 格（頭尾接得起來）：帽簷、大衣、長髮被風吹動，槍上的火明明滅滅
 *   出戰 15 格：回頭、轉身，把槍抵上肩膀對準鏡頭，槍口的法陣一圈一圈亮起，收黑
 * 造型照對戰中和高清全身像的樣子，身體在 marksman-body.js。
 */
const E = require('./engine.js'), body = require('./marksman-body.js'), { finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, Scene, T, project, lerp3, norm3, tex } = E;
const RAMP = ['#03040a', '#070a15', '#0d1223', '#151c34', '#1f2947', '#2d3a5e', '#414f78', '#5b6a94', '#7c8ab0', '#a3aecb', '#cdd5e6', '#eef2fa'], KEY = ['#14287a', '#2850e0', '#4f8cff', '#aed0ff', '#f3f8ff'];
const SEG = { in: 52, stay: 32, out: 15 }, TAU = Math.PI * 2, CX = 326, MR = 134;      // CX、MR：月亮在畫面哪裡、多大
function camAt(t) { const k = step(t, 48); return { p: [0, mix(1.12, 0.98, k), mix(6.7, 5.35, k)], look: [0.05, mix(1.5, 1.27, k), 0], fov: 26 }; }

// ================================================================ 塔頂：石板、缺了一大半的矮牆、塌掉的拱
function stones() {
  const S = new Scene(), r = rng(31), M = [0, 1, 2].map((k) => S.mat({ a: 0.3 + k * 0.04, s: 0.06, p: 6, b: 0.035, snow: 0, tex: (x, y, z) => { const g = n3(x * 6 + k * 7, y * 6, z * 6), c = smooth(0.62, 0.72, n3(x * 3 + k, y * 3 + 5, z * 3)); tex(g * 0.8 - c * 0.7, 0.74 + g * 0.4 - c * 0.2); } }));
  const FLOOR = S.mat({ a: 0.24, s: 0.1, p: 6, b: 0.03, snow: 0, tex: (x, y, z) => { const row = Math.floor(z / 0.52 + 40), u = x / 0.86 + (row % 2) * 0.5 + 40, du = Math.abs(u - Math.round(u)) * 0.86, v = z / 0.52 + 40, dv = Math.abs(v - Math.round(v)) * 0.52, j = smooth(0.022, 0.006, Math.min(du, dv) + (n3(x * 9, 1, z * 9) - 0.5) * 0.02), id = n3(Math.round(u - 0.5) * 3.7, row * 2.3, 1), g = fbm(x * 6, 2, z * 6); tex(g * 0.5 - j * 1.6 + id * 0.3, (0.62 + id * 0.4 + g * 0.3) * (1 - j * 0.75)); } });
  S.group(0); S.box(new T(null, [0, -0.2, 0.6]), [4.6, 0.2, 1.95], 0.03, FLOOR);
  const block = (x, y, z, a, b, c, ry, rz) => { S.group(0); S.box(new T(null, [x, y, z]).at([0, 0, 0], 0, ry || 0, rz || 0), [a, b, c], 0.035, M[Math.floor(r() * 3)]); };
  // 一層一層的石塊：越靠中間缺得越多
  const top = (x) => { const d = Math.abs(x - 0.06); return d < 0.78 ? 0 : d < 1.1 ? 1 : d < 1.5 ? 2 : x < 0 ? 9 : d < 1.9 ? 4 : d < 2.4 ? 3 : 6; };
  for (let row = 0; row < 11; row++) for (let i = -9; i <= 9; i++) { const x = (i + (row % 2) * 0.5) * 0.44; if (row >= top(x)) continue; const e = row === top(x) - 1; block(x + (r() - 0.5) * 0.03, 0.13 + row * 0.262, -1.12 + (r() - 0.5) * 0.06, 0.212, 0.125, 0.2, (r() - 0.5) * 5, e ? (r() - 0.5) * 9 : 0); }
  // 左邊還站著的一段拱
  for (let i = 0; i < 5; i++) { const a = (182 - i * 15) * Math.PI / 180, R = 1.55, x = 0.0 + Math.cos(a) * R, y = 2.3 + Math.sin(a) * R * 0.92; if (i > 3) break; S.group(0); S.box(new T(null, [x, y, -1.12]).at([0, 0, 0], 0, 0, a * 180 / Math.PI), [0.19, 0.2, 0.2], 0.03, M[i % 3]); }
  for (const [x, z, s, q] of [[-0.95, -0.55, 0.13, 20], [-1.25, 0.2, 0.17, -35], [1.15, -0.5, 0.15, 48], [1.45, 0.35, 0.2, 12], [0.86, -0.82, 0.09, 70], [-0.72, -0.86, 0.08, 10]]) block(x, s * 0.7, z, s * 1.2, s * 0.8, s, q, 6);
  return S;
}
let rock = null, scene = null;

// ================================================================ 火：一撮一撮往上舔的火舌。pts = 沿著槍管的點（畫面座標）、lit = 燒到哪裡（0～1）
const TG = []; { const r = rng(808); for (let i = 0; i < 28; i++) TG.push({ s: (i + r() * 0.9) / 28, ph: r(), h: 0.58 + Math.pow(r(), 1.6) * 0.95, side: r() < 0.62 ? -1 : 1, n: r() < 0.4 ? 3 : 2, w: r() * 9, k: r() }); }
function fire(out, at, lit, t, px, wind) {
  const e0 = at(0), e1 = at(1), low = mix(0.36, 1, smooth(40, 170, Math.hypot(e1[0] - e0[0], e1[1] - e0[1])));      // 槍指著鏡頭的時候火舌矮一點，不擋住臉
  const core = new Uint8Array(N); for (let i = 0; i <= 500; i++) { const b = at(i / 500), r = px * b[2] * 0.017; for (let j = -Math.ceil(r); j <= r; j++) for (let m = -Math.ceil(r); m <= r; m++) { const X = Math.floor(b[0] + m), Y = Math.floor(b[1] + j); if (X >= 0 && Y >= 0 && X < W && Y < H && m * m + j * j <= r * r) core[Y * W + X] = 1; } }
  const tongue = (x, y, h, w0, lean, sd, k) => { for (let j = 0; j <= h; j++) { const v = j / h, w = w0 * Math.pow(Math.sin(Math.pow(clamp(v * 0.94 + 0.06), 0.55) * Math.PI), 0.9), cx = x + lean * h * v * v + Math.sin(v * 5 + sd) * h * 0.07 * v; for (let i = Math.floor(cx - w); i <= cx + w; i++) { const X = i, Y = Math.round(y - j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X, d = Math.abs(i + 0.5 - cx) / Math.max(0.7, w), a = clamp((1.05 - d * 0.75) * (1 - v * 0.62)) * k; if (!core[p]) out.A[p] = Math.max(out.A[p], a); } } };
  for (const q of TG) { if (q.s > lit) continue; const u = (t * q.n + q.ph) % 1, near = smooth(0, 0.12, lit - q.s + 0.02), g = Math.sin(Math.pow(u, 0.7) * Math.PI), b = at(q.s), sc = px * b[2]; if (g < 0.12) continue; tongue(b[0] + q.side * sc * 0.016 + Math.sin(q.w) * sc * 0.01, b[1] - u * sc * 0.05, Math.max(3, sc * 0.17 * low * q.h * g * (0.5 + 0.5 * near)), Math.max(1.1, sc * 0.019 * (0.6 + 0.5 * q.h) * (0.5 + 0.5 * g)), wind * (0.3 + q.k * 0.4) + q.side * 0.16, q.w + u * 6, 0.5 + 0.45 * g); }
  // 貼著槍身的那一條：細細的、明暗不一
  for (let i = 0; i <= 700; i++) { const s = i / 700; if (s > lit) break; const b = at(s), sc = px * b[2], f = n3(s * 22, t * 32, 3) * 0.62 + n3(s * 55, t * 64, 8) * 0.38, a = clamp((f - 0.36) * 2.1), x = b[0] + (n3(s * 30, t * 32, 6) - 0.62) * sc * 0.034, r = Math.max(0, Math.round(sc * 0.013 * a)); if (a < 0.3) continue; for (let j = 0; j <= r; j++) for (let m = 0; m <= r; m++) { const X = Math.floor(x + m), Y = Math.floor(b[1] + j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X; out.A[p] = Math.max(out.A[p], 0.18 + a * 0.8); } }
}
// 法陣：on = 亮到第幾步（0～1）。外面兩圈、刻度、七芒星（七發魔彈）、七個小圈
function circle(out, cx, cy, R, on, spin, k) {
  const dot = (x, y, a, w) => { const X = Math.floor(x), Y = Math.floor(y); for (let j = 0; j < (w || 1); j++) for (let i = 0; i < (w || 1); i++) { if (X + i < 0 || Y + j < 0 || X + i >= W || Y + j >= H) continue; const p = (Y + j) * W + X + i; out.A[p] = Math.max(out.A[p], a * k); } };
  const arc = (r, from, to, a, w) => { const n = Math.ceil(r * Math.abs(to - from) * 1.3) + 1; for (let i = 0; i <= n; i++) { const g = from + (to - from) * i / n; dot(cx + Math.cos(g) * r, cy + Math.sin(g) * r, a, w); } }, line = (a, b, v, to) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.2); for (let i = 0; i <= n * to; i++) dot(mix(a[0], b[0], i / n), mix(a[1], b[1], i / n), v, 1); };
  const st = (a, b) => smooth(a, b, on), P = []; for (let i = 0; i < 7; i++) { const g = spin + i / 7 * TAU - Math.PI / 2; P.push([cx + Math.cos(g) * R * 0.74, cy + Math.sin(g) * R * 0.74]); }
  arc(R * 0.2, -spin, -spin + TAU * st(0, 0.3), 0.95, 2); 
  for (let i = 0; i < 7; i++) { if (st(0.25, 0.6) > 0) line(P[i], P[(i + 3) % 7], 0.62, st(0.25, 0.6)); if (st(0.4, 0.7) > 0) { arc(R * 0.075, 0, 0, 0, 1); const n = 26; for (let j = 0; j <= n * st(0.4, 0.7); j++) { const g = j / n * TAU; dot(P[i][0] + Math.cos(g) * R * 0.07, P[i][1] + Math.sin(g) * R * 0.07, 0.8, 1); } } }
  const o = st(0.35, 0.85); arc(R, -spin - 1, -spin - 1 + TAU * o, 1, 2);
  const r = rng(99); for (let i = 0; i < 21; i++) { const g = spin * 0.5 + i / 21 * TAU, a = r(), b = r(); if (i / 21 > o) continue; const c = Math.cos(g), s = Math.sin(g), q = (u, v) => [cx + c * (R * 0.92 + u) - s * v, cy + s * (R * 0.92 + u) + c * v], h = R * 0.045, l = (A, B) => line(q(...A), q(...B), 0.8, 1); l([-h, 0], [h, 0]); if (a < 0.4) l([h * 0.2, 0], [h, h]); else if (a < 0.75) l([-h, -h * 0.8], [h * 0.2, h * 0.8]); if (b < 0.45) l([-h * 0.4, 0], [-h, -h]); else if (b < 0.7) l([h, -h * 0.7], [0, h * 0.7]); }
}

// ================================================================ 動作
const GR = { b: [-0.4, 0, -0.03], d: norm3([-0.115, 1, 0.02]), up: [0, 0, 1] }, RIGHT = [-0.7, -0.5, -0.55];
const REST = () => ({ yaw: 180 + 7, hip: 0.985, lean: 2, twist: 0, sway: 0, head: { yaw: 0, pitch: 3, roll: 0 }, foot: [[0.15, 0.075, 0.04], [-0.15, 0.075, -0.02]], w: 0, gust: 1, gun: GR, grip: 1.08, fore: [0.31, 0.8, 0.05], elbow: [[0.7, -0.4, -0.5], RIGHT], breath: 0, lift: [0, 0.75] });
const mv = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), gunMix = (a, b, k) => ({ b: mv(a.b, b.b, k), d: norm3(mv(a.d, b.d, k)), up: norm3(mv(a.up, b.up, k)) });
const YAW = 187, TURN = 217, MUZZLE = [-0.09, 0.94, 1.92];      // MUZZLE：瞄準的時候槍口在哪裡（世界座標，離鏡頭很近）
const aim = (yaw, b, to) => { const r = -yaw * Math.PI / 180, c = Math.cos(r), n = Math.sin(r), q = [to[0] * c + to[2] * n, to[1], -to[0] * n + to[2] * c]; return { b, d: norm3([q[0] - b[0], q[1] - b[1], q[2] - b[2]]), up: [0, 1, 0] }; };
function poseOut(f) {
  const P = REST(), look = smooth(0, 2.2, f), turn = smooth(1.2, 5.6, f), up = smooth(1.6, 6, f), a = Math.sin(clamp((f - 1) / 5.6) * Math.PI), kick = smooth(6.4, 7.6, f) * (1 - smooth(8, 11, f));
  P.yaw = YAW - TURN * turn;      // 往右轉過來：槍跟著身體掃過去
  P.head = { yaw: mix(0, -62, look) * (1 - smooth(2.4, 5, f)) + 27 * up, pitch: mix(3, 4, up), roll: -7 * up }; P.tip = mix(4, -9, up); P.lean = mix(2, 6, up); P.hip = 0.985 - 0.06 * up; P.twist = -8 * a - 8 * up - 10 * smooth(3.5, 5, f);
  const AIMP = aim(P.yaw, [-0.135, 1.4, 0.09], MUZZLE), key = [[0, GR], [1, GR], [2, { b: [-0.38, 0.1, 0], d: norm3([-0.15, 1, 0.09]), up: [0.05, 0.1, 1] }], [3, { b: [-0.475, 0.41, 0.11], d: norm3([-0.1, 0.9, 0.34]), up: [0.2, -0.2, 0.9] }], [4, { b: [-0.19, 0.95, 0.21], d: norm3([0.42, 0.8, 0.42]), up: [0, -0.3, 0.9] }], [5, Object.assign(gunMix({ b: [0, 0, 0], d: norm3([0.42, 0.8, 0.42]), up: [0, 0.6, -0.6] }, AIMP, 0.5), { b: [-0.2, 1.16, 0.09] })], [6, AIMP], [99, AIMP]];
  let i = 0; while (f >= key[i + 1][0]) i++; P.gun = f >= 6 ? AIMP : gunMix(key[i][1], key[i + 1][1], (f - key[i][0]) / (key[i + 1][0] - key[i][0]));
  // 兩隻手：一開始右手握著槍管；第 4 格換到槍托後面的握把，左手接住前面的護木
  P.out = f >= 1; const wood = { cz: -0.003, rg: 0.0395 }; P.right = f < 3.5 ? Object.assign({ at: mix(1.12, 1.06, clamp(f / 3)), dir: [-0.9, 0, 0.35] }, wood) : { at: 0.38, cz: -0.02, rg: 0.038, dir: f < 4.5 ? [0.75, 0.45, 0.3] : [0.9, -0.3, 0.2] }; P.left = f < 3.5 ? { p: E.lerp3([0.31, 0.8, 0.05], [0.2, 1.05, 0.34], smooth(1, 3, f)) } : Object.assign({ at: f < 4.5 ? 0.76 : f < 5.5 ? 0.735 : 0.7, dir: [-0.9, 0.1, 0.25] }, wood); P.grip = 1.08; P.fore = [0.31, 0.8, 0.05];
  P.foot = [[mix(0.15, 0.2, up), 0.075 + 0.07 * a, mix(0.04, 0.2, up)], [mix(-0.15, -0.21, up), 0.075, mix(-0.02, -0.26, up)]]; P.elbow = f < 1 ? P.elbow : f < 3.5 ? [[0.7, -0.6, -0.3], [-0.7, -0.5, -0.4]] : f < 4.5 ? [[0.8, -0.7, 0], [-0.8, -0.75, 0]] : [[0.45, -1, 0], [-0.6, -1, -0.1]]; P.flare = a * 0.85 + kick * 0.35; P.lag = 46 * a - 14 * kick; P.lift = [0.7 * up, 0.75]; P.w = f / 16; P.whip = a * 0.5; P.gust = 1 + kick * 0.5; return P;
}

function draw(seg, f, o) {
  o = o || {}; rock = rock || stones(); const t = seg === 'in' ? f : SEG.in, cam = camAt(t), out = E.frame(), loop = (((seg === 'in' ? f - SEG.in : f) / SEG.stay) % 1 + 1) % 1, P = seg === 'out' ? poseOut(f) : REST();
  if (seg !== 'out') P.w = seg === 'in' && f < 48 ? Math.floor(loop * 16) / 16 : loop;      // 登場的時候衣服兩格動一次（檔案小很多，看不太出來）
  const br = Math.round((0.5 - 0.5 * Math.cos(loop * TAU)) * 4) / 4;      // 呼吸一階一階來，上半身大部分的格子才不用重存
  if (seg === 'stay') { P.breath = br * 0.8; P.head.pitch += br * 1.4; }
  const lit = seg === 'in' ? smooth(22, 40, f) * 1.02 : 1.02; if (seg === 'in') { P.head.yaw = 14 * smooth(20, 26, f) * (1 - smooth(34, 46, f)); P.head.pitch += 5 * smooth(20, 26, f) * (1 - smooth(34, 46, f)); }
  const flick = 0.82 + Math.round(1.6 * Math.sin(Math.floor(loop * 8) / 8 * TAU * 3 + 1) + 1.1 * Math.sin(Math.floor(loop * 8) / 8 * TAU * 5 + 2)) * 0.07, on = seg === 'out' ? smooth(5.6, 9.4, f) : 0;
  // ---- 景（鏡頭沒動就不用重算）：天、月亮、雲、遠山、石頭。石頭上他的影子用站著不動的樣子
  const k = step(t, 48), my = mix(150, 142, k), mr = MR * mix(0.93, 1, k), veil = seg === 'in' ? 1 - smooth(2, 22, Math.floor(f / 2) * 2) : 0, drift = seg === 'in' ? Math.floor(f / 2) * 2 / 26 : 0, moonK = 1 - veil * 0.85, key = Math.floor(Math.min(48, t) / 4);
  const lamp = { key: { d: [0.12, 0.44, -1], i: 1.25, soft: 10 }, fill: { d: [-0.55, 0.35, 0.8], i: 0.34 }, rim: { d: [0.1, 0.35, -1], i: 1.9 }, amb: 0.27, far: 30, fog: { k: 0.02, l: 0.2, from: 5 } };
  if (!scene || scene.key !== key) {
    const B = E.frame(), hz = project(cam, [0, 0.2, -60])[1], sky = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x + 0.5 - CX, v = y + 0.5 - my, d = Math.sqrt(u * u + v * v); let l = 0.085 + 0.27 * Math.exp(-Math.max(0, d - mr) / 74) + (fbm(x / 110 + 3, y / 30, 5) - 0.5) * 0.12; const e = clamp(mr - d + 0.5);
      if (e > 0) { const a = u / mr, b = v / mr, q = fbm(a * 2.6 + 9, b * 2.6 + 4, 1.5), m = smooth(0.38, 0.66, q), c = n3(a * 13, b * 13, 4), cr = smooth(0.72, 0.9, n3(a * 8 + 3, b * 8, 9)); l = mix(l, 0.655 - m * 0.15 + (c - 0.5) * 0.055 - cr * 0.05 - 0.13 * Math.pow(d / mr, 5) + a * -0.03, e); }
      const st = smooth(0.5, 0.74, fbm(x / 150 + 1.7, y / 15 + 8, 2.2)) * smooth(my - 10, my + 90, y) * 0.62; l = mix(l, 0.24, st * 0.75);      // 月亮前面幾道薄雲（不動）
      const ridge = hz - 7 - fbm(x / 60 + 2, 1, 3) * 34 - fbm(x / 14, 5, 3) * 7, far = hz + 6 - fbm(x / 34 + 8, 2, 7) * 26; if (y > ridge) l = mix(l, 0.22, smooth(0, 2, y - ridge) * 0.85);
      if (y > far) { const m = fbm(x / 90, y / 15, 3), c = Math.exp(-Math.pow((x - CX) / 170, 2)); l = 0.15 + (smooth(0.34, 0.7, m) * 0.2 + 0.12) * smooth(far, far + 26, y) * (0.3 + 1.0 * c); }      // 山腳下的雲海，被月光照亮
      sky[y * W + x] = l; }
    B.L.set(sky); const only = new Scene(); only.q = rock.q; only.mats = rock.mats; E.render(only, cam, Object.assign({}, lamp, { ss: 1 }), B);
    const F = E.frame(), S = body(REST()), n = S.mats.length, zone = [150, 296, 490, H]; F.L.set(B.L); S.q.push(...rock.q.map((q) => Object.assign({}, q, { m: q.m + n, g: q.g + 1000 }))); S.mats.push(...rock.mats); E.render(S, cam, Object.assign({ only: zone }, lamp, { ss: 1 }), F);
    for (let y = zone[1]; y < H; y++) for (let x = zone[0]; x < zone[2]; x++) { const p = y * W + x; let same = true; for (const q of [p, p - 1, p + 1, p - W, p + W]) if (q < N && Math.abs(F.Z[q] - B.Z[q]) > 0.03) same = false; if (same) B.L[p] = Math.min(B.L[p], F.L[p]); }
    scene = { key, sky, L: B.L, M: B.M, Z: B.Z };
  }
  // 雲從月亮前面散開（登場）
  for (let p = 0; p < N; p++) out.L[p] = scene.L[p] * mix(0.42, 1, moonK);
  if (veil > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, a = 1 - scene.M[p] / 255; if (a <= 0) continue; const c = fbm(x / 130 - drift, y / 52 + 1, 6.5), w = smooth(0.62 - veil * 0.5, 0.8 - veil * 0.5, c), l = mix(scene.sky[p] * mix(0.75, 1, moonK), 0.12 + c * 0.14, clamp(w * 1.05) * (0.35 + 0.65 * Math.min(1, veil * 2))); out.L[p] = mix(out.L[p], l, a); }
  // ---- 他
  const S = body(P), him = E.frame(), glowK = on; E.render(S, cam, Object.assign({}, lamp, { ss: o.ss || 1, key: { d: lamp.key.d, i: 1.25 * moonK, soft: 10 }, fill: { d: [-0.55, 0.35, 0.8], i: 0.72 * mix(0.12, 1, moonK) + glowK * 0.3 }, rim: { d: lamp.rim.d, i: 2.6 * moonK }, amb: 0.34 * mix(0.3, 1, moonK) + glowK * 0.04, far: 12, only: [140, 0, 510, H] }), him);
  let hands = null; for (let p = 0; p < N; p++) { const m = him.M[p] / 255; if (m > 0 && him.Z[p] < scene.Z[p]) { out.L[p] = mix(out.L[p], him.L[p], m); if (him.A[p] > 0 && him.A[p] < 0.01) { hands = hands || new Uint8Array(N); hands[p] = him.A[p] > 0.0015 ? 1 : 0; out.A[p] = 0; } else out.A[p] = him.A[p]; out.M[p] = him.M[p]; } }
  // ---- 槍上的火，照亮旁邊的衣服
  const G0 = 0.62, G1 = S.LEN - 0.02, at = (s) => { const q = project(cam, S.gun.p([0, mix(G0, G1, s), 0.014])); return [q[0], q[1], q[3] / 136]; };
  if (lit > 0) { const a = at(0), b = at(Math.min(1, lit)), dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1, dim = mix(0.3, 1, smooth(60, 190, Math.sqrt(q))); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (out.M[p] < 40) continue; const s = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / q), d = Math.hypot(x - a[0] - dx * s, y - a[1] - dy * s); if (d < 80) out.L[p] = out.L[p] * (1 + 1.7 * dim * Math.exp(-d / 36) * flick * Math.min(1, lit * 1.4)) + 0.075 * dim * Math.exp(-d / 30) * flick * Math.min(1, lit * 1.4); if (d < 12) out.L[p] = Math.min(out.L[p], 0.55 + out.L[p] * 0.1); } }
  const E0 = out.A; if (lit > 0) fire(out, at, lit, seg === 'out' ? f / 32 : loop, 136, seg === 'out' ? -0.3 : -0.55); if (hands) for (let p = 0; p < N; p++) if (hands[p]) out.A[p] = 0;
  if (seg === 'out') for (const e of S.eyes) { const q = project(cam, e), X = Math.round(q[0]), Y = Math.round(q[1]), p = Y * W + X; if (him.Z[p] > q[2] - 0.05) for (let i = -1; i <= 1; i++) out.A[p + i] = Math.max(out.A[p + i], i ? 0.62 : 0.95); }
  if (on > 0) { const m = project(cam, S.gun.p([0, S.LEN + 0.03, 0.014])); circle(out, m[0], m[1], 66 + 20 * smooth(5.6, 11, f), on, f * 0.05, clamp(0.35 + on * 0.75)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.hypot(x - m[0], y - m[1]); if (d < 150) out.L[y * W + x] = clamp(out.L[y * W + x] + 0.07 * on * Math.pow(1 - d / 150, 2)); } }
  finish(out, seg === 'in' ? fadeIn(f, 8) : seg === 'out' ? fadeOut(f, SEG.out) : 1); for (let p = 0; p < N; p++) if (out.A[p] < 0.15) out.A[p] = 0; return out;
}
module.exports = { id: 'marksman', RAMP, KEY, SEG, FX: 'ember', draw };
