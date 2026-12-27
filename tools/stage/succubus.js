'use strict';
/*
 * 選角動畫：魅魔（粉紫）
 *   登場 46 格：三層紗簾，後面的燈光映出一個人影——彎角、收起來的翼、一條慢慢擺動的尾巴。紗簾一層一層拉開，她托著臉，眼睛亮起來
 *   停留 32 格（頭尾接得起來）：尾巴尖慢慢擺動，她看著你，眨一次眼
 *   出戰 15 格：抬起手勾勾食指，紗簾一層一層合上，最後只剩兩隻眼睛的光
 */
const E = require('./engine.js'), body = require('./succubus-body.js'), { finish, fadeIn, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, project, Scene, T } = E;
const RAMP = ['#0a0310', '#170720', '#290c37', '#3f1250', '#5a1b6c', '#782888', '#983aa2', '#b752b6', '#d270c6', '#e694d6', '#f5bfe8', '#fff0fa'], KEY = ['#c23a9c', '#ea5cc0', '#ff86d6', '#ffbdea', '#fff4fc'];
const SEG = { in: 46, stay: 32, out: 15 }, TAU = Math.PI * 2;
function camAt(t) { const k = step(t, 40); return { p: [0, 1.22, mix(3.05, 2.45, k)], look: [0, 1.2, 0], fov: 26 }; }
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }

// ================================================================ 她的動作
const REST = () => ({ breath: 0, head: { yaw: 3, pitch: 2, roll: -12 }, open: 0.62, eye: 1, smile: 0.35, tail: 0, call: 0, hook: 0, wing: 1 });
function poseIn(f) { const P = REST(), k = smooth(15, 28, f); P.tail = (f - SEG.in) / SEG.stay * TAU; P.head = { yaw: mix(-34, 3, k), pitch: mix(-3, 2, k), roll: mix(-4, -12, smooth(24, 35, f)) }; P.open = 0.62 * smooth(33, 37, f); P.eye = smooth(34, 41, f); P.wing = smooth(27, 38, f); return P; }
function poseStay(f) { const P = REST(); P.tail = f / SEG.stay * TAU; if (f >= 18 && f <= 20) P.open = [0.24, 0.0, 0.34][f - 18]; return P; }
function poseOut(f) { const P = REST(); P.tail = f / SEG.stay * TAU * 1.6; P.call = smooth(-0.5, 3.4, f); P.hook = [0, 0, 0, 0, 0.35, 1, 0.25, 0.1, 0.9, 1, 1, 1, 1, 1, 1][f]; P.open = mix(0.62, 0.74, smooth(1, 4, f)); P.smile = mix(0.35, 0.8, smooth(2, 6, f)); P.head.pitch = mix(2, 5, smooth(1, 5, f)); return P; }

// ================================================================ 屋裡：最裡面的簾子，後面有一盞燈
function room(cam, back, wide) { return once('room', [cam, back, wide], () => { const L = new Float32Array(N), c = project(cam, [0.0, 1.42, -0.9]), s = c[3]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = (x + 0.5 - c[0]) / s, Y = (y + 0.5 - c[1]) / s, g = Math.exp(-X * X / mix(0.34, 0.95, wide) - Math.pow(Y + wide * -0.12, 2) / mix(0.4, 0.85, wide)), w = Math.exp(-X * X / 1.1 - Y * Y / 1.3), q = X * 13 + 0.35 * Math.sin(Y * 2.2 + X * 3), fo = Math.pow(0.5 + 0.5 * Math.sin(q + 0.9 * Math.sin(q * 0.5 + 1)), 0.8); L[y * W + x] = 0.05 + (0.17 * w + 0.66 * g * back) * (0.66 + 0.46 * fo); } return L; }); }
function table(S) { const M = S.mat({ a: 0.13, s: 0.42, p: 14, b: 0.003, tex: (x, y, z) => { const g = fbm(x * 4, 2, z * 16); E.tex(g, 0.75 + g * 0.5); } }); S.group(0); S.sdf(new T(null, [0, 0.805, 0.74]), (x, y, z) => { const r = Math.sqrt(x * x + z * z) - 0.68, q = Math.abs(y) - 0.012; return Math.hypot(Math.max(r, 0), Math.max(q, 0)) + Math.min(0, Math.max(r, q)) - 0.005; }, 0.7, M, 0.9); return S; }

// ================================================================ 紗簾：三層，o = 拉開多少（0 合著、1 掛到兩邊）
const LAY = [{ top: 74, tie: 168, bot: 152, n: 8, d: 1, ph: 0.4 }, { top: 92, tie: 188, bot: 172, n: 9, d: 3, ph: 2.1 }, { top: 112, tie: 208, bot: 194, n: 10, d: 4, ph: 3.9 }], TIE = 236;
function edge(l, y) { return y < TIE ? mix(l.top, l.tie, Math.sin(Math.PI / 2 * Math.pow(y / TIE, 1.15))) : mix(l.tie, l.bot, smooth(TIE, TIE + 70, y)); }
function blur(a, r) { const t = new Float32Array(N), o = new Float32Array(N), w = 2 * r + 1; for (let y = 0; y < H; y++) { let s = 0; const b = y * W; for (let x = -r; x <= r; x++) s += a[b + Math.max(0, x)]; for (let x = 0; x < W; x++) { t[b + x] = s / w; s += a[b + Math.min(W - 1, x + r + 1)] - a[b + Math.max(0, x - r)]; } } for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.max(0, y) * W + x]; for (let y = 0; y < H; y++) { o[y * W + x] = s / w; s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } } return o; }
function curtain(out, i, o, lamp, sway, veil) {
  const l = LAY[i], B = o < 0.98 ? blur(blur(out.L, l.d), l.d) : null, k = 1 + 0.05 * Math.sin(o * Math.PI);
  for (let y = 0; y < H; y++) {
    const w = edge(l, y) * o * k, sag = Math.sin(y / 74 + l.ph) * 0.5; for (let x = 0; x < W; x++) {
      const s = x < 320 ? -1 : 1, dx = Math.abs(x + 0.5 - 320), mv = sway && s < 0 ? sway * smooth(40, 200, y) : 0, e = dx - w - mv; if (e < 0) continue; const p = y * W + x, u = e / (344 - w), q = Math.pow(u, 0.86) * l.n + l.ph + s * 0.37 + sag * mix(0.42, 0.16, o), f1 = 0.5 + 0.5 * Math.sin(q * TAU), f2 = 0.5 + 0.5 * Math.sin(q * TAU * 2.1 + 1.3), fo = Math.pow(f1 * 0.78 + f2 * 0.22, 1.25);
      const near = Math.exp(-dx * dx / 62000 - Math.pow((y - 130) / 210, 2)), cloth = 0.075 + (0.13 + 0.34 * near * lamp * (1.2 - i * 0.2)) * fo, tr = mix(0.9, 0.0, smooth(0.35, 0.95, o)) * (0.8 + 0.2 * fo), hem = e < 2.6 ? 0.24 * (0.3 + near) * smooth(0.0, 0.12, o) : e < 4 ? -0.02 : 0;
      let L = B ? mix(cloth, B[p] * (0.84 + 0.24 * fo) + cloth * 0.12, tr) : cloth; if (o > 0.9) { const d = Math.abs(y - TIE - e * 0.12); if (d < 5) L = mix(L, 0.1 + 0.24 * near * (1 - d / 5) + 0.06 * Math.sin(e * 0.9), smooth(0.9, 1, o)); else if (d < 11 && y > TIE) L *= 0.7; } out.L[p] = clamp(L + hem); out.A[p] *= o > 0.9 ? 0 : veil;
    } }
}

// 一隻眼睛：杏仁形的亮光，外圈一層很淡的暈；open 0 = 閉著
function eyeGlow(out, x, y, tilt, open, k) {
  const t = tilt * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), rx = 9, ry = 4.2 * clamp(open), R = 21;
  for (let j = Math.floor(y - R); j <= y + R; j++) for (let i = Math.floor(x - R); i <= x + R; i++) { if (i < 0 || j < 0 || i >= W || j >= H) continue; const a = i + 0.5 - x, b = j + 0.5 - y, u = (a * c + b * s) / rx, v = (-a * s + b * c), p = j * W + i, h = clamp(1 - (a * a + b * b * 1.5) / (R * R)); let A = 0; out.L[p] = clamp(out.L[p] + 0.3 * h * h * k * clamp(open * 1.4)); if (ry > 0.4 && Math.abs(u) < 1) { const e = Math.abs(v) / (ry * Math.pow(1 - u * u, 0.8) + 0.001); if (e < 1) A = Math.max(A, 0.8 - 0.36 * e); } out.A[p] = Math.max(out.A[p], A * k); }
}

// 用一半的解析度算，再放大成原寸（M 蓋住多少、A 代表色）
function half(S, cam, look) {
  const F = E.frame(), O = E.frame(), wide = 2 * Math.atan(2 * Math.tan(cam.fov * Math.PI / 360)) * 180 / Math.PI; E.render(S, Object.assign({}, cam, { fov: wide }), Object.assign({}, look, { only: [160, 90, 480, 270] }), F);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(160, Math.min(478, 160 + x / 2 - 0.25)), v = Math.max(90, Math.min(268, 90 + y / 2 - 0.25)), a = Math.floor(u), b = Math.floor(v), i = u - a, j = v - b, q = b * W + a, p = y * W + x; O.M[p] = Math.round(mix(mix(F.M[q], F.M[q + 1], i), mix(F.M[q + W], F.M[q + W + 1], i), j)); O.L[p] = mix(mix(F.L[q], F.L[q + 1], i), mix(F.L[q + W], F.L[q + W + 1], i), j); O.A[p] = mix(mix(F.A[q], F.A[q + 1], i), mix(F.A[q + W], F.A[q + W + 1], i), j); }
  return O;
}

function draw(seg, f, o) {
  o = o || {}; const t = seg === 'in' ? f : SEG.in, cam = camAt(t), P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), out = E.frame();
  // 每一層拉開多少、裡面的燈、照在她臉上的光
  const op = seg === 'in' ? [0, smooth(17, 31, f), smooth(9, 23, f)] : seg === 'stay' ? [0, 1, 1] : [0, 1 - smooth(7.2, 11, f), 1 - smooth(8.6, 12, f)], back = seg === 'in' ? mix(0.3, 1.25, smooth(1, 14, f)) : seg === 'out' ? mix(1.25, 0.8, smooth(9, 13, f)) : 1.25;
  out.L.set(room(cam, back, 0.8));
  // 桌子和她：只要影子，所以用一半的解析度算（隔著布本來就會糊），翼膜薄，透得過一半的光
  const look = { ss: 1, key: { d: [0, 1, 0], i: 0, soft: 6 }, rim: { d: [0.12, 0.62, -0.77], i: 2.4 }, amb: 0, far: 12 }, top = Math.floor(project(cam, [0, 0.82, 0.05])[1]) - 3;
  const desk = once('desk', cam, () => { const F = E.frame(); E.render(table(new Scene()), cam, Object.assign({}, look, { only: [0, top, W, H] }), F); return F; });
  const Q = Object.assign({}, P, { tail: 0, fat: 0, open: 0, eye: 0, smile: 0 }), her = once('her', [Q, cam], () => half(body(Q, 'figure', table), cam, look)), wings = once('wings', [P.wing, cam], () => half(body(Q, 'wings'), cam, look)), T2 = body(P, 'tail'), tl = half(T2, cam, look), S = once('eyes', [Q, cam], () => body(Q, 'figure'));
  const shade = (F, k, dark) => { for (let p = 0; p < N; p++) if (F.M[p]) out.L[p] = mix(out.L[p], out.L[p] * k + dark + Math.min(0.42, F.L[p] * 1.6) * (F === her && desk.M[p] ? 0.12 : 1), F.M[p] / 255); };
  shade(wings, 0.66, 0.03); shade(tl, 0.06, 0.05); shade(her, 0.04, 0.055); for (let p = 0; p < N; p++) if (desk.M[p] && her.M[p] < 128) out.L[p] = mix(out.L[p], out.L[p] * 0.22 + 0.05, desk.M[p] / 255);
  // 紗簾：從裡面往外一層一層蓋上去。臉永遠在最裡面那層後面，透出來的只有眼睛和尾巴尖的顏色
  const tip = blur(blur(tl.A, 1), 1);
  out.A.fill(0); const sway = seg === 'stay' ? Math.sin(f / SEG.stay * TAU) * 1.6 : 0;
  for (let i = 0; i < 3; i++) curtain(out, i, op[i], seg === 'out' ? mix(1, 0.45, smooth(9, 13, f)) : 1, i === 2 ? sway : 0, 0);
  const shut = 1 - 0.55 * Math.max(1 - op[1], 1 - op[2]);
  { const k = 0.6 * shut * (seg === 'in' ? smooth(16, 30, f) : seg === 'out' ? 1 - smooth(8, 11, f) : 1); for (let p = 0; p < N; p++) if (tip[p] > 0.12) out.A[p] = Math.max(out.A[p], Math.min(1, tip[p] * 1.6) * k); }
  { const q = S.eyes.map((e) => project(cam, e)).sort((a, b) => a[0] - b[0]), an = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) * 180 / Math.PI, k = P.eye * mix(1, 0.85, 1 - shut); if (k > 0.02) q.forEach((c, n) => eyeGlow(out, c[0] + (n ? 2.5 : -2.5), c[1], an + (n ? -9 : 9), P.open / 0.62, k)); }
  finish(out, seg === 'in' ? fadeIn(f) : 1, 0.55); if (seg === 'out' && f >= 11) for (let p = 0; p < N; p++) { out.L[p] *= [0.75, 0.42, 0.12, 0][f - 11]; out.A[p] *= [1, 1, 0.75, 0][f - 11]; }
  return out;
}
module.exports = { id: 'succubus', RAMP, KEY, SEG, FX: 'dust', draw };
