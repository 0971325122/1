'use strict';
/*
 * 選角動畫：吸血鬼（暗紅）
 *   登場 52 格：一張很長的餐桌，兩排空椅子，燒完的燭台，只剩盡頭一根蠟燭。燭火晃了一下、暗下去——再亮起來的時候，空椅子上已經坐著他，舉起高腳杯
 *   停留 32 格（頭尾接得起來）：輕輕轉動酒杯，酒貼著杯壁繞，燭火慢慢晃
 *   出戰 16 格：杯子從手裡落下、倒在桌上，他不見了，酒順著桌面往鏡頭流過來，收黑
 * 只有酒、眼睛、燭火和披風的內襯是紅的；燭火也用同一條色階，沒有橘色。
 */
const E = require('./engine.js'), body = require('./vampire-body.js'), { glow, finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, Scene, T, project, lerp3, norm3, add3, tex } = E;
const RAMP = ['#050304', '#0c0708', '#160e10', '#23171a', '#332326', '#473236', '#5f4649', '#7a5e60', '#987b7b', '#b89c99', '#d8c1bb', '#f5e9e3'], KEY = ['#4c0911', '#96121f', '#dd2a3a', '#ff8d86', '#fff1ea'];
const SEG = { in: 52, stay: 32, out: 16 }, TAU = Math.PI * 2;
const TY = 0.78, CAN = [0.37, 0, 0.62], WICK = 1.105, FLICK = 22, SIT = 25, DROP = 4, LAND = 7;      // 桌面多高、蠟燭在哪、第幾格燭火晃、第幾格坐著、第幾格鬆手、第幾格杯子倒在桌上

function camAt(f, dn) { const k = step(f, 44); dn = dn || 0; return { p: [0, mix(2.1, 1.8, k) + dn * 0.16, mix(7.4, 3.42, k)], look: [0, mix(1.3, 1.215, k) - dn * 0.4, dn * 0.2], fov: 26 }; }
function basis(cam) { const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360); return (x, y) => { const a = (x + 0.5 - W / 2) / foc, b = -(y + 0.5 - H / 2) / foc; return norm3([f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b]); }; }

// ================================================================ 飯廳：長桌、椅子、燭台（不會動的東西，一個鏡頭位置只算一次）
function hall() {
  const S = new Scene();
  const WOOD = S.mat({ a: 0.62, s: 0, b: 0.004, tex: (x, y, z) => { const pl = Math.abs(((x + 5) % 0.206) - 0.103) > 0.0995, g = fbm(x * 26, 2, z * 1.6), h = n3(x * 90, 1, z * 5); tex(0, (0.62 + g * 0.6 + h * 0.12) * (pl ? 0.35 : 1)); } }), DARK = S.mat({ a: 0.2, s: 0.1, p: 8, b: 0.01, tex: (x, y, z) => { const g = n3(x * 40, y * 5, z * 40); tex(g, 0.7 + g * 0.5); } });
  const SEAT = S.mat({ a: 0.72, s: 0.05, b: 0.02, tex: (x, y, z) => { const u = x / 0.09, v = y / 0.105, a = Math.abs(((u + v + 40) % 1) - 0.5), b = Math.abs(((u - v + 40) % 1) - 0.5), k = Math.min(a, b); tex(smooth(0, 0.22, k) * 1.2, 0.55 + 0.6 * smooth(0, 0.16, k)); } }), WAX = S.mat({ a: 0.72, b: 0.01, tex: (x, y, z) => { const g = n3(Math.atan2(x, z) * 2.4, y * 9, 3); tex(g, 0.8 + g * 0.3); } }), SILVER = S.mat({ a: 0.42, s: 0.5, p: 9 }), CHAIR = S.mat({ a: 0.85, s: 0.1, p: 8, b: 0.01, tex: (x, y, z) => { const g = n3(x * 40, y * 5, z * 40); tex(g, 0.7 + g * 0.5); } });
  S.group(0); S.box(new T(null, [0, TY - 0.035, 4.8]), [0.62, 0.035, 4.5], 0.012, WOOD); S.box(new T(null, [0, TY - 0.13, 4.8]), [0.55, 0.06, 4.42], 0.01, DARK);
  // 他的椅子：高高的椅背、兩根柱子、頂上一道尖拱
  const C = new T(null, [0, 0, -0.4]); S.box(C.at([0, 1.1, 0]), [0.262, 0.82, 0.03], 0.02, SEAT); S.group(0.02); for (const s of [1, -1]) { S.cone(C.p([s * 0.292, 0.4, 0]), C.p([s * 0.292, 1.98, 0]), 0.034, 0.03, DARK); S.cone(C.p([s * 0.292, 1.98, 0]), C.p([s * 0.292, 2.14, 0]), 0.026, 0.003, DARK); S.ell(C.at([s * 0.292, 1.99, 0]), [0.042, 0.03, 0.042], DARK); S.cone(C.p([s * 0.292, 1.93, 0]), C.p([s * 0.15, 2.05, 0]), 0.03, 0.028, DARK); S.cone(C.p([s * 0.15, 2.05, 0]), C.p([0, 2.2, 0]), 0.028, 0.026, DARK); }
  S.cone(C.p([0, 2.18, 0]), C.p([0, 2.34, 0]), 0.028, 0.003, DARK); S.box(C.at([0, 1.97, 0]), [0.26, 0.075, 0.02], 0.01, DARK);
  // 兩排空椅子
  for (let i = 0; i < 6; i++) for (const s of [1, -1]) { const q = new T(null, [s * (0.98 + (i * 7 % 3) * 0.03), 0, 1.25 + i * 1.02 + (s > 0 ? 0.08 : 0)]).at([0, 0, 0], 0, s * (i % 3 - 1) * 5, 0); S.group(0); S.box(q.at([0, 1.08, 0]), [0.022, 0.4, 0.19], 0.015, CHAIR); S.group(0.015); for (const k of [1, -1]) { S.cone(q.p([0, 0.3, k * 0.215]), q.p([0, 1.52, k * 0.215]), 0.026, 0.022, CHAIR); S.cone(q.p([0, 1.52, k * 0.215]), q.p([0, 1.63, k * 0.215]), 0.02, 0.003, CHAIR); S.cone(q.p([0, 1.47, k * 0.215]), q.p([0, 1.6, 0]), 0.024, 0.024, CHAIR); } }
  // 燭台：點著的那一根、燒完的好幾根
  const stick = (x, z, top, r) => { const b = [x, TY, z]; S.group(0.012); S.ell(new T(null, [x, TY + 0.012, z]), [0.062, 0.014, 0.062], SILVER); S.cone([x, TY + 0.01, z], [x, TY + 0.1, z], 0.022, 0.011, SILVER); S.ell(new T(null, [x, TY + 0.11, z]), [0.021, 0.015, 0.021], SILVER); S.cone([x, TY + 0.11, z], [x, TY + 0.165, z], 0.011, 0.02, SILVER); S.ell(new T(null, [x, TY + 0.17, z]), [0.043, 0.009, 0.043], SILVER); S.group(0.01); S.cone([x, TY + 0.175, z], [x, top, z], r, r * 0.94, WAX); for (let i = 0; i < 4; i++) { const a = i * 1.9 + x * 7 + z, l = 0.03 + ((i * 37 + z * 10) % 5) * 0.011; S.cone([x + Math.cos(a) * r, top - 0.004, z + Math.sin(a) * r], [x + Math.cos(a) * r * 1.12, Math.max(TY + 0.175, top - l), z + Math.sin(a) * r * 1.12], 0.004, 0.0065, WAX); } S.group(0); S.cone([x, top, z], [x + 0.002, top + 0.014, z], 0.0026, 0.002, DARK); return b; };
  stick(CAN[0], CAN[2], WICK - 0.012, 0.0165); stick(-0.47, 1.52, TY + 0.225, 0.017); stick(0.5, 1.72, TY + 0.2, 0.018); stick(-0.5, 2.75, TY + 0.24, 0.017); stick(0.49, 3.0, TY + 0.212, 0.018); stick(-0.48, 4.3, TY + 0.2, 0.017); stick(0.49, 4.7, TY + 0.23, 0.017);
  for (const [x, z] of [[-0.42, 1.12], [0.43, 1.32], [-0.42, 2.15], [0.42, 2.36], [-0.42, 3.3], [0.42, 3.5]]) { S.group(0); S.ell(new T(null, [x, TY + 0.004, z]), [0.115, 0.008, 0.115], SILVER); S.ell(new T(null, [x, TY + 0.01, z]), [0.075, 0.006, 0.075], DARK); }
  return S;
}
// 牆：一扇尖拱的大窗，外面一片微光；兩邊是暗的石柱和垂下來的帷幕
function wall(x, y) {
  const X = Math.abs(x), st = 1.75, top = st + Math.sqrt(Math.max(0, 1.56 * 1.56 - Math.pow(X + 0.62, 2))) * 0.86, inside = X < 0.94 && y > 0.9 && y < top; if (!inside) { const e = Math.min(0.2, Math.max(X - 0.94, X < 0.94 ? y - top : 0)), fr = e < 0.11 ? 0.17 - e * 0.6 : 0.055, fold = X > 1.35 ? 0.5 + 0.5 * Math.sin(X * 26 + Math.sin(y * 1.2) * 0.7) : 0; return fr + (n3(x * 3, y * 3, 1) - 0.5) * 0.03 + fold * 0.035 * smooth(2.6, 1.4, X); }
  const c = fbm(x * 1.1 + 5, y * 1.4, 2), g = Math.exp(-(x * x) * 0.9 - Math.pow(y - 1.75, 2) * 0.6); let l = 0.25 + g * 0.3 + (c - 0.5) * 0.3; const mu = Math.min(Math.abs(X - 0.315), Math.abs(X - 0.94)), sub = Math.abs(Math.hypot(((X < 0.315 ? X : X - 0.63)), Math.max(0, y - 1.98)) - 0.315); if (mu < 0.026 && y < 2.1 || (y > 1.98 && sub < 0.024 && X < 0.94) || y < 0.95) l = 0.075; else { const lead = Math.min(Math.abs(((x * 0.86 + y) * 7 + 90) % 1 - 0.5), Math.abs(((x * 0.86 - y) * 7 + 90) % 1 - 0.5)); if (lead < 0.055) l *= 0.62; } return l;
}
const cache = new Map();
function room(cam, ss) {
  const key = cam.p.join() + ss; if (cache.has(key)) return cache.get(key); if (cache.size > 2) cache.clear(); const out = E.frame(), ray = basis(cam), dist = new Float32Array(N), wz = -2.7;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let l = 0; for (let j = 0; j < 2; j++) { const d = ray(x + (j ? 0.25 : -0.25), y + (j ? -0.25 : 0.25)), t = (wz - cam.p[2]) / d[2]; l += wall(cam.p[0] + d[0] * t, cam.p[1] + d[1] * t) / 2; } out.L[y * W + x] = l; }
  const back = Float32Array.from(out.L); E.render(hall(), cam, { ss, key: { d: [0.25, 0.8, 0.5], i: 0.1, soft: 6 }, rim: { d: [0, 0.35, -1], i: 0.42 }, amb: 0.95, far: 30 }, out);
  // 只有一根蠟燭：離它越遠越暗。桌面是磨亮的木頭，看得到燭光的倒影
  const lit = new Float32Array(N), base = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, m = out.M[p] / 255; if (!m) { base[p] = back[p]; continue; } const d = ray(x, y), t = out.Z[p], q = [cam.p[0] + d[0] * t, cam.p[1] + d[1] * t, cam.p[2] + d[2] * t], r = Math.hypot(q[0] - CAN[0], q[1] - WICK - 0.03, q[2] - CAN[2]); let k = 0.62 / (0.12 + r * r * 0.9) * 0.32; dist[p] = r;
    if (Math.abs(q[1] - TY) < 0.004) { const a = d[1], fr = Math.pow(1 - Math.abs(a), 3), rx = [d[0], -d[1], d[2]], tw = (-2.7 - q[2]) / rx[2], wx = q[0] + rx[0] * tw, wy = q[1] + rx[1] * tw; base[p] = out.L[p] * 0.1 + wall(wx, wy) * fr * 0.36 * (Math.abs(q[0]) < 0.6 ? 1 : 0); }
    else base[p] = out.L[p] * 0.2; base[p] = mix(back[p], base[p], m); lit[p] = out.L[p] * k * m; }
  const r = { base, lit, Z: out.Z, M: out.M, dist }; cache.set(key, r); return r;
}

// ================================================================ 酒杯：畫在畫面上（玻璃透明），ang = 倒了幾度、sl = 酒面斜多少、vol = 還有多少酒。(x, y) 是手握的地方，s = 1 公尺幾個像素
const GRIP = 0.05;
function glass(out, x, y, s, ang, sl, vol, z, dim, dimA) {
  s *= 1.3; const c = Math.cos(ang), n = Math.sin(ang), R = 0.2 * s, bowl = (v) => { const t = (v - 0.084) / 0.108; return t < 0 || t > 1 ? 0 : t < 0.52 ? 0.045 * Math.sqrt(1 - Math.pow(1 - t / 0.52, 2)) : 0.045 - 0.01 * Math.pow((t - 0.52) / 0.48, 2); };
  for (let j = Math.floor(y - R); j <= y + R; j++) for (let i = Math.floor(x - R); i <= x + R; i++) {
    if (i < 0 || j < 0 || i >= W || j >= H) continue; const p = j * W + i; if (z && out.Z[p] < z) continue; let L = 0, wL = 0, A = 0, wA = 0;
    for (let q = 0; q < 9; q++) {
      const X = (i + (q % 3 + 0.5) / 3 - x) / s, Y = -(j + (Math.floor(q / 3) + 0.5) / 3 - y) / s, u = X * c - Y * n, v = X * n + Y * c + GRIP, a = Math.abs(u), r = bowl(v); let l = 0, w = 0;
      if (r > 0 && a < r) {
        const e = a / r, inW = e < 0.95 && v > 0.088, up = (X + u * 0) * sl + (Y - (0.13 - GRIP) * c) , lv = 0.01 + (vol - 1) * 0.08; if (inW && vol > 0 && up < lv) { const surf = up > lv - 0.0052, side = u / r; A += surf ? 0.66 : 0.34 + 0.16 * Math.max(0, side) + (side > 0.55 && side < 0.8 ? 0.36 : 0) - 0.08 * Math.max(0, -side); wA++; }
        if (e > 0.88) { l = 0.52; w = 0.75; } else if (u / r > 0.5 && u / r < 0.68 && v > 0.115) { l = 0.94; w = 0.85; } else if (u / r < -0.62 && u / r > -0.74 && v > 0.12) { l = 0.6; w = 0.5; } else { l = 0.42; w = 0.13; } if (v > 0.187) { l = 0.78; w = 0.8; }
      } else if (v > -0.011 && v <= 0.09 && a < 0.0042 + 0.004 * smooth(0.075, 0.09, v) + 0.006 * smooth(-0.001, -0.011, v)) { l = u > 0 ? 0.8 : 0.4; w = 0.8; } else if (Math.abs(v + 0.014) < 0.005 && a < 0.036) { l = 0.62 + 0.3 * (u > 0.008 && u < 0.026); w = 0.9; }
      L += l * w; wL += w;
    }
    if (wA > 0) { out.A[p] = Math.max(0.0, A / wA) * Math.min(1, wA / 5) * dimA; out.L[p] *= 0.4; } if (wL > 0) { const k = wL / 9, l = L / wL * (dim === undefined ? 1 : dim); if (wA > 3 && l > 0.85) out.A[p] = 0.86 * dimA; else if (wA <= 3) { out.L[p] = mix(out.L[p], l, Math.min(1, k)); out.A[p] *= 1 - k; } }
  }
}
// 燭火：中間亮、外圈紅。pow = 多旺、lean = 往旁邊倒
function fire(out, x, y, h, t, pow, lean) {
  const a = t * TAU, sw = Math.sin(a * 2 + 1) * 0.07 + Math.sin(a * 5 + 2) * 0.035 + lean, hh = Math.max(1.5, h * pow * (1 + Math.sin(a * 3) * 0.07 + Math.sin(a * 6 + 1) * 0.04)), wd = h * 0.2 * Math.pow(pow, 0.4);
  for (let j = 0; j <= Math.ceil(hh); j++) { const v = clamp(j / hh), w = wd * Math.pow(Math.max(0, Math.sin(Math.pow(v, 0.55) * Math.PI)), 0.8) + (j < 2 ? 0.5 : 0), cx = x + sw * h * v * v; for (let i = Math.floor(cx - w); i <= cx + w; i++) { const Y = Math.round(y - j); if (i < 0 || Y < 0 || i >= W || Y >= H) continue; const p = Y * W + i, d = Math.abs(i + 0.5 - cx) / Math.max(0.6, w); out.L[p] = 0; out.A[p] = v < 0.72 && d < 0.62 ? 1 : d < 0.85 && v < 0.85 ? 0.8 : 0.58; } }
}

// 眼睛：兩點紅光，遠的時候也至少一個像素
function eyes(out, es, k) { for (const e of es) { const u = e[3] / 230, w = Math.max(0.6, 2.4 * u), h = Math.max(0.6, 1.25 * u); for (let y = Math.floor(e[1] - h - 1); y <= e[1] + h + 1; y++) for (let x = Math.floor(e[0] - w - 1); x <= e[0] + w + 1; x++) { const a = (x + 0.5 - e[0]) / w, b = (y + 0.5 - e[1]) / h, q = a * a + b * b, p = y * W + x; if (q < 1) out.A[p] = Math.max(out.A[p], (q < 0.35 ? 0.8 : 0.56) * k); else if (q < 2.6) out.A[p] = Math.max(out.A[p], 0.16 * k); } } }

// ================================================================ 動作
const REST = { hand: [-0.335, 1.325, 0.2], wrist: { ax: 0, ay: 6, az: 2 }, left: [0.205, 0.812, 0.4], head: { pitch: 3, yaw: -4, roll: 2 }, lean: 0, breath: 0, open: 0, eye: 1, smile: 1, tap: 0 }, LOW = [-0.2, TY + 0.14, 0.44];
const copy = () => JSON.parse(JSON.stringify(REST));
function poseIn(f) { const P = copy(), k = smooth(31, 43, f), q = smooth(33, 45, f); P.hand = lerp3(LOW, REST.hand, k); P.hand[0] -= Math.sin(k * Math.PI) * 0.05; P.hand[2] += Math.sin(k * Math.PI) * 0.05; P.wrist = { ax: 0, ay: mix(0, 6, k), az: mix(0, 2, q) }; P.head = { pitch: mix(15, 3, smooth(29, 40, f)), yaw: mix(3, -4, smooth(36, 48, f)), roll: mix(0, 2, q) }; P.lean = mix(5, 0, k); P.eye = smooth(SIT - 1, SIT + 1, f); P.smile = smooth(42, 48, f); P.sl = Math.sin((f - 31) * 0.8) * 0.3 * Math.sin(k * Math.PI); P.ga = 0; return P; }
// 呼吸兩格動一次，酒杯每一格都動
function poseStay(f) { const P = copy(), a = f / SEG.stay * TAU, a2 = (f - f % 2) / SEG.stay * TAU, b = 0.5 - 0.5 * Math.cos(a2); P.breath = b; const s = Math.sin(a * 2), c = Math.cos(a * 2) - 1; P.hand[0] += s * 0.0075; P.hand[1] += c * 0.003 + b * 0.004; P.wrist.az += s * 5; P.wrist.ay += c * 5; P.sl = -Math.sin(a * 2 - 0.7) * 0.3 + Math.sin(-0.7) * 0.3 * 0; P.head.yaw += Math.sin(a2) * 1.5; P.head.roll += b * 1.2; return P; }
function poseOut(f) { const P = copy(), k = smooth(0, 3, f), g = smooth(2.2, DROP, f); P.head = { pitch: mix(3, 9, k), yaw: mix(-4, 0, k), roll: mix(2, 5, k) }; P.lean = 5 * k; P.open = g; P.wrist.az = mix(2, 10, g); P.hand[0] -= g * 0.05; P.sl = Math.sin(0.7) * 0.3 * (1 - k); return P; }

// 倒在桌上的酒：從杯口往鏡頭流，前緣有幾道舌頭；紅得很深，只有燭光的倒影和邊緣是亮的
const POUR = [0.04, 0.575];      // 杯口的位置
function spill(out, cam, R, f, pw) {
  const t = f - LAND; if (t < 0) return; const ray = basis(cam), go = [0.05, 0.16, 0.3, 0.46, 0.64, 0.84, 1.05, 1.2, 1.3][Math.min(8, t)], wd = 0.075 + 0.2 * smooth(0, 0.9, go), S = new Float32Array(N).fill(-1), m = project(cam, [CAN[0], 2 * TY - WICK - 0.04, CAN[2]]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (R.M[p] < 128) continue; const d = ray(x, y), q = [cam.p[0] + d[0] * R.Z[p], cam.p[1] + d[1] * R.Z[p], cam.p[2] + d[2] * R.Z[p]]; if (Math.abs(q[1] - TY) > 0.004) continue;
    const u = q[0] - POUR[0] - 0.05 * Math.sin((q[2] - POUR[1]) * 7), v = q[2] - POUR[1], n = (fbm(u * 6 + 3, v * 5, 2) - 0.5) * 0.24 * (0.3 + go), tongue = 0.12 * go * Math.sin(u * 17 + 1) + 0.08 * go * Math.sin(u * 31 + 2), a = Math.abs(u) / wd, front = go * (1 - a * a * 0.42) + tongue + n, back = -0.05 - Math.min(0.09, go * 0.2) * (1 - a * a); S[p] = Math.min(front - v, (v - back) * 1.2, (wd * (0.55 + 0.5 * smooth(-0.1, 0.35, v)) - Math.abs(u) + n * 0.6)); }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x, s = S[p]; if (s <= -0.012) continue; if (s <= 0) { out.L[p] *= 0.55; continue; } const rim = smooth(0.012, 0.004, s) * (S[p - W] < s ? 1 : 0.35), rx = (x - m[0]) / 9, ry = (y - m[1]) / 70, sp = Math.exp(-rx * rx) * Math.exp(-ry * ry) * pw; const wv = n3(x / 52 + 2, y / 15, 5) * 0.75 + n3(x / 19 + 5, y / 6, 2) * 0.25 + Math.exp(-Math.pow((x - m[0]) / 80, 2)) * 0.07, a = smooth(0.35, 0.43, wv) * 0.2 + smooth(0.62, 0.72, wv) * 0.22 + rim * 0.42 + sp * 0.9; out.A[p] = a < 0.06 ? 0 : Math.min(0.95, a * (0.4 + 0.6 * pw)); out.L[p] = 0.055 + clamp(s * 3) * 0.02; }
}
function drops(out, cam, f, s) { const t = f - LAND + 0.6; if (t < 0 || t > 3) return; for (let i = 0; i < 16; i++) { const a = i * 2.4, v = 0.3 + (i * 7 % 5) * 0.12, T = t / 8, y = TY + 0.03 + (0.9 + (i * 3 % 4) * 0.35) * T - 4.9 * T * T; if (y < TY) continue; const q = project(cam, [POUR[0] + 0.04 + Math.cos(a) * v * T, y, POUR[1] + 0.05 + Math.sin(a) * v * T + T * 0.3]), r = i % 3 ? 1 : 1.6; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (j * j + k * k < r * r) { const X = Math.round(q[0]) + k, Y = Math.round(q[1]) + j; if (X >= 0 && Y >= 0 && X < W && Y < H) out.A[Y * W + X] = 0.5; } } }

// 掉到一半，酒從杯口甩出去：一串由大到小的酒滴，照拋物線
function pour(out, q, ang) {
  const s = q[3] * 1.3, mx = q[0] + Math.sin(ang) * 0.142 * s, my = q[1] - Math.cos(ang) * 0.142 * s;
  for (let i = 0; i < 9; i++) { const t = i / 8, x = mx + t * 0.12 * s + Math.sin(i * 2.3) * 1.5, y = my + t * 0.02 * s + t * t * 0.2 * s, r = [4, 3.6, 3.8, 2.8, 2.4, 2.6, 1.6, 1.4, 1][i]; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (a * a + b * b < r * r) { const X = Math.round(x + a), Y = Math.round(y + b); if (X >= 0 && Y >= 0 && X < W && Y < H) { out.A[Y * W + X] = Math.max(out.A[Y * W + X], b < -r * 0.3 ? 0.5 : 0.3); out.L[Y * W + X] *= 0.4; } } }
}

function draw(seg, f, o) {
  o = o || {}; const ss = o.ss || 1, T0 = seg === 'in' ? f : 99, cam = camAt(T0, seg === 'out' ? smooth(LAND - 1.5, 12.5, f < 8 ? 0 : Math.floor(f / 2) * 2) : 0), R = room(cam, ss), out = E.frame(), loop = seg === 'in' ? (f - SEG.in) / SEG.stay : seg === 'stay' ? f / SEG.stay : f / 16;
  // 燭火多旺
  let pw = 1, lean = 0; if (seg === 'in' && f >= FLICK) { const i = f - FLICK; pw = [0.92, 0.6, 0.28, 0.12, 0.1, 0.16, 0.42, 0.75, 1.12, 1.06][i] || 1; lean = [0.35, 0.75, 0.9, 0.5, 0.1, 0, -0.12, -0.08, 0.04, 0][i] || 0; }
  if (seg === 'out') { pw = [1, 1, 0.92, 0.7, 0.42, 0.2, 0.26, 0.6, 0.9, 1][f] || 1; lean = [0, 0, 0.15, 0.5, 0.8, 0.8, 0.4, 0.1, 0, 0][f] || 0; }
  let ep = 1; if (seg === 'in' && f > FLICK && f < FLICK + 7) ep = [0.55, 0.12, 0.12, 0.12, 0.12, 0.5][f - FLICK - 1]; if (seg === 'out') ep = [1, 1, 1, 0.5, 0.5, 0.16, 0.16, 0.6][f] || 1;      // 房間的明暗一階一階變（每變一次就要重送整張）
  const amb = 0.62 + 0.38 * Math.min(1, ep); out.Z.set(R.Z); out.M.set(R.M); for (let p = 0; p < N; p++) out.L[p] = R.base[p] * amb + R.lit[p] * ep;
  // 他
  const here = seg === 'in' ? f >= SIT : seg === 'stay' || f < 5, P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f);
  if (here) {
    const S = body(P), him = E.frame(), dimA = 0.2 + 0.8 * Math.min(1, pw), gem = project(cam, S.head.p([0, -0.2, 0.08])); E.render(S, cam, { ss, key: { d: [0.62, -0.02, 0.72], i: 0.95 * pw, soft: 6 }, fill: { d: [-0.7, 0.45, 0.6], i: 0.14 + 0.08 * pw }, rim: { d: [-0.25, 0.45, -0.85], i: 1.25 }, amb: 0.1 + 0.12 * pw, far: 20 }, him);
    for (let p = 0; p < N; p++) { const m = him.M[p] / 255; if (m <= 0 || him.Z[p] > R.Z[p]) continue; let a = him.A[p], l = him.L[p]; if (a > 0 && a < 0.6) { a = Math.min(0.46, a > 0.5 ? 0.17 + l * 0.75 : 0.04 + l * 1.3) * dimA; l *= 0.5; } else if (a > 0.6 && Math.hypot(p % W - gem[0], p / W - gem[1]) < 9) a *= dimA; out.L[p] = mix(out.L[p], l, m); out.A[p] = a * m; out.Z[p] = him.Z[p]; }
    const q = project(cam, P.hand), gz = q[2] - 0.004, a0 = project(cam, S.handF.p([0, -0.05, 0])), a1 = project(cam, S.handF.p([0, 0.1, 0]));      // 杯子的傾斜 = 手的傾斜
    if (seg !== 'out' || f < DROP) glass(out, q[0], q[1], q[3], Math.atan2(a1[0] - a0[0], a0[1] - a1[1]), P.sl || 0, 1, gz, 0.35 + 0.65 * pw, dimA); S.eyes = [1, -1].map((s) => project(cam, S.head.p([s * 0.0315, 0.0095, 0.1]))); if (P.eye > 0.1) eyes(out, S.eyes, P.eye);
  }
  if (seg === 'out' && f === 5) eyes(out, [1, -1].map((s) => project(cam, body(poseOut(4)).head.p([s * 0.0315, 0.0095, 0.1]))), 0.8);      // 眼睛最後才不見
  if (seg === 'out' && f >= DROP) {                      // 杯子：鬆手、翻著往下掉、倒在桌上滾一下
    spill(out, cam, R, f, pw); const k = [[-0.305, 1.285, 0.3, 0.12], [-0.29, 1.18, 0.38, 0.5], [-0.25, 1.0, 0.47, 1.05], [-0.2, TY + 0.054, 0.56, 1.56], [-0.196, TY + 0.064, 0.565, 1.44], [-0.2, TY + 0.055, 0.565, 1.55], [-0.2, TY + 0.054, 0.565, 1.52]][Math.min(6, f - DROP)], q = project(cam, k);
    glass(out, q[0], q[1], q[3], k[3], [0.1, 0.5, 0.9][f - DROP] || 0, f < LAND ? 1 : 0, 0, 0.5 + 0.5 * pw, 0.3 + 0.7 * pw); if (f === DROP + 2) pour(out, q, k[3]); drops(out, cam, f);
  }
  // 蠟燭
  const c = project(cam, [CAN[0], WICK, CAN[2]]), u = c[3] / 230; if (pw > 0.05) { glow(out, c[0], c[1] - 7 * u, 74 * u, 0.17 * ep, 0); glow(out, c[0], c[1] - 6 * u, 15 * u, 0.1 * pw, 0); glow(out, c[0], c[1] - 8 * u, 9 * u, 0, 0.26 * pw, 1.35); fire(out, c[0], c[1], 17 * u, loop, pw, lean); const m = project(cam, [CAN[0], 2 * TY - WICK, CAN[2]]); glow(out, m[0], m[1] + 3 * u, 10 * u, 0.2 * ep, 0, 2.6); }
  finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1); return out;
}
module.exports = { id: 'vampire', RAMP, KEY, SEG, FX: 'dust', draw };
