'use strict';
/*
 * 選角動畫：溫迪戈（冰藍）
 *   登場 56 格：夜裡的雪原、一排枯樹。其中兩棵「樹」歪了一下——是他的鹿角。他拖著長戟走出來，停下，把長戟立起來
 *   停留 32 格（頭尾接得起來）：沉重的呼吸，面甲縫裡吐出白霧，盾上結霜，破布輕輕擺
 *   出戰 15 格：舉起長戟砸進雪地，雪塵蓋滿畫面，收黑
 * 鏡頭貼近地面往上看，眼睛是對戰中的冰藍。
 */
const E = require('./engine.js'), body = require('./wendigo-body.js'), { puff, smear } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, Layer, project, lerp3, norm3 } = E;
const RAMP = ['#04060a', '#080d14', '#0e1722', '#162332', '#213244', '#304558', '#435b6e', '#5b7486', '#7890a0', '#9bb0bd', '#c3d2db', '#eaf2f6'], KEY = ['#0f3a56', '#2a7fae', '#6cc8f0', '#c4f0ff', '#f4fdff'];
const SEG = { in: 56, stay: 32, out: 15 }, TAU = Math.PI * 2;

// ================================================================ 鏡頭與動作
const Z0 = -8, STEP = 1.6, WALK = 18, PER = 6, STEPS = 5, STOP = WALK + STEPS * PER;      // 第幾格開始走、一步幾格、走幾步
function camAt(t) { t = Math.min(SEG.in, Math.floor(t / 4) * 4); const k = smooth(-6, 52, t);      // 推近是半秒一步
  return { p: [0, mix(2.3, 1.3, k), mix(12.6, 9.7, k)], look: [0, mix(2.1, 2.64, k), 0], fov: 26 }; }
const REST = { root: [0, 0, 0], yaw: 0, hip: 1.42, lean: 9, twist: 0, sway: 0, foot: [[0.42, 0.14, 0.12], [-0.4, 0.14, -0.06]], toe: [0, 0], head: { pitch: 4, yaw: -5, roll: 0 }, sh: { p: [0.98, 1.5, 0.62], ax: -3, ay: 16, az: -4 }, hd: { p: [-1.16, 1.78, 0.34], d: [-0.07, 1, -0.03], roll: 14, up: 1.62 }, frost: 0.75, eye: 1, wind: 0, breath: 0 };
const DRAG = { p: [-0.98, 1.2, -0.12], d: norm3([-0.13, -0.37, -0.92]), roll: 70, up: 1.5 }, CARRY = { p: [1.06, 1.52, 1.0], ax: 4, ay: 26, az: -7 };      // 盾要拿得夠前面：走路時肩甲和膝蓋都會往前
const mv = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : a.map((v, i) => mix(v, b[i], k)));
const hold = (a, b, k) => ({ p: mv(a.p, b.p, k), d: norm3(mv(a.d, b.d, k)), roll: mix(a.roll, b.roll, k), up: mix(a.up, b.up, k), pole: b.pole || a.pole });
const shield = (a, b, k) => ({ p: mv(a.p, b.p, k), ax: mix(a.ax, b.ax, k), ay: mix(a.ay, b.ay, k), az: mix(a.az, b.az, k) });

function poseIn(f) {
  const P = JSON.parse(JSON.stringify(REST)), n = (f - WALK) / PER; P.frost = 0.75;
  if (f < STOP) {
    const i = Math.max(0, Math.floor(n)), u = n < 0 ? 0 : n - i, z = Z0 + (n < 0 ? 0 : (i + u) * STEP), st = i % 2;      // st：0 = 右腳撐著（畫面左邊）
    const ease = n < 0 ? 0 : 1, bob = ease * (-0.07 * Math.cos(u * TAU) * 0.6 - 0.035), sw = ease * Math.sin(u * Math.PI) * (st ? 3.4 : -3.4);
    const plant = 0.8 * (1 - 2 * u) * ease, swing = -0.8 * (1 - 2 * smooth(0.12, 0.95, u)) * ease, lift = ease * Math.sin(smooth(0.05, 0.95, u) * Math.PI) * 0.26, a = [0.36, 0.14, plant], b = [-0.36, 0.14 + lift, swing];
    if (st) { P.foot = [a, b]; P.toe = [0, u < 0.4 ? -24 * (1 - u) : 16 * u]; } else { P.foot = [[0.36, 0.14 + lift, swing], [-0.36, 0.14, plant]]; P.toe = [u < 0.4 ? -24 * (1 - u) : 16 * u, 0]; }
    if (!ease) P.foot = [[0.36, 0.14, 0.2], [-0.36, 0.14, -0.25]];
    P.root = [0.05 * sw, 0, z]; P.hip = 1.33 + bob; P.lean = 15; P.sway = sw * 0.9; P.twist = (st ? 5 : -5) * Math.cos(u * Math.PI) * ease; P.hd = hold(DRAG, DRAG, 0); P.sh = shield(CARRY, CARRY, 0); P.sh.p[1] += bob; P.hd.p[1] += bob * 0.5;
    // 「樹」先歪一下：頭慢慢轉過來，再抬起來
    const tilt = smooth(8, 11, f) * (1 - smooth(13, 17, f)); P.head = { pitch: 10 - smooth(12, 20, f) * 5, yaw: mix(-26, 0, smooth(9, 16, f)) + sw, roll: tilt * 11 - (1 - smooth(8, 12, f)) * 4 };
    P.eye = smooth(20, 27, f); P.wind = f / 32;
  } else {
    // 停下來，把長戟從背後掄到身邊、立起來
    const k = smooth(0, 5.2, f - STOP), q = Math.min(1, k), mid = { p: [-1.35, 1.75, 0.1], d: norm3([-0.7, 0.6, -0.52]), roll: 40, up: 1.56 };
    P.hd = q < 0.5 ? hold(DRAG, mid, q * 2) : hold(mid, REST.hd, q * 2 - 1); P.sh = shield(CARRY, REST.sh, smooth(0, 6, f - STOP)); P.lean = mix(15, 9, q) - Math.sin(q * Math.PI) * 5; P.hip = mix(1.27, 1.42, smooth(0, 4, f - STOP)); P.twist = Math.sin(q * Math.PI) * -9; P.root = [0, 0, 0];
    const kf = smooth(0, 3, f - STOP); P.foot = [[mix(0.36, 0.42, kf), 0.14, mix(0.8, 0.12, kf)], [-0.4, 0.14 + Math.sin(kf * Math.PI) * 0.1, mix(-0.8, -0.06, kf)]]; P.head = { pitch: mix(5, 4, q), yaw: mix(0, -5, q), roll: 0 }; P.wind = f / 32;
  }
  return P;
}
function poseStay(f) {
  const P = JSON.parse(JSON.stringify(REST)), a = f / SEG.stay * TAU, b = 0.5 - 0.5 * Math.cos(a); P.breath = b; P.wind = f / SEG.stay; P.head.pitch += -b * 2.2; P.sh.p[1] += b * 0.022; P.hd.p[1] += b * 0.012; P.hip += b * 0.008;
  P.head.yaw += Math.sin(a) * 1.6; P.frost = 0.75; return P;
}
const UPH = { p: [-1.22, 2.5, 0.35], d: norm3([-0.24, 0.97, 0.08]), roll: 20, up: 2.3, pole: [-1, -0.2, -0.3] }, TOP = { p: [-1.08, 2.75, 0.45], d: norm3([-0.3, 0.8, -0.5]), roll: 24, up: 2.55, pole: [-1, 0.1, -0.2] };
// 舉起來時刃在後、柄尾在前；砸下去時柄從右肩外面過去——戟柄 4 公尺多，稍微往裡斜就會插進身體
const MIDA = { p: [-1.28, 2.7, 0.85], d: norm3([0.08, 0.6, 0.79]), roll: 26, up: 2.3, pole: [-1, 0.1, -0.1] };
const MIDH = { p: [-0.78, 1.95, 1.4], d: norm3([0.42, -0.3, 0.86]), roll: 50, up: 2.0, pole: [-1, 0, 0] }, DOWN = { p: [-0.86, 1.45, 1.55], d: norm3([0.42, -0.44, 0.8]), roll: 50, up: 2.0, pole: [-1, 0, 0] };
const HIT = 8;                                           // 第幾格砸到地上
function poseOut(f) {
  const P = JSON.parse(JSON.stringify(REST)), keys = [[0, REST.hd], [2.4, UPH], [4.4, TOP], [5.3, TOP], [6, MIDA], [7, MIDH], [HIT, DOWN], [99, DOWN]]; let i = 0; while (f > keys[i + 1][0]) i++;
  P.hd = hold(keys[i][1], keys[i + 1][1], (f - keys[i][0]) / (keys[i + 1][0] - keys[i][0])); const up = smooth(0, 4.4, f), dn = smooth(5.3, HIT, f);
  P.lean = mix(mix(9, -9, up), 34, dn); P.twist = mix(mix(0, -12, up), 10, dn); P.hip = mix(mix(1.42, 1.44, up), 1.16, dn); P.head = { pitch: mix(mix(4, 10, up), -12, dn), yaw: mix(-5, 0, up), roll: 0 }; P.breath = up * (1 - dn);
  P.foot = [[0.42, 0.14, mix(0.12, 0.5, dn)], [-0.42, 0.14, mix(-0.06, -0.3, up)]]; P.sh = shield(REST.sh, { p: [1.2, 1.42, 0.86], ax: 6, ay: 30, az: -12 }, up); P.wind = f / 15; return P;
}

// ================================================================ 景：一排一排的枯樹。畫的時候 1 公尺 = PPU 個像素
const PPU = 74, LW = 1900, LH = 860; let layers = null;
function tree(L, r, x, base, tall, thick, lum, lean) {
  function branch(px, py, a, len, rad, d) {
    const seg = 3 + (d === 0 ? 3 : 0); let qx = px, qy = py, ang = a; const curl = (r() - 0.5) * 0.5;
    for (let i = 0; i < seg; i++) {
      const l = len / seg, nx = qx + Math.cos(ang) * l, ny = qy + Math.sin(ang) * l, r0 = rad * (1 - i / seg * 0.55), r1 = rad * (1 - (i + 1) / seg * 0.55); L.line(qx, qy, nx, ny, r0, r1, (k, s) => lum + (s < 0.3 && r0 > 1.6 ? 0.05 : 0));
      if (d < 4 && (d > 0 || i >= 2) && r() < (d === 0 ? 0.95 : 0.8)) { const side = r() < 0.5 ? -1 : 1; branch(nx, ny, ang + side * (0.5 + r() * 0.55), len * (0.42 + r() * 0.24), r1 * 0.66, d + 1); if (d === 0 && r() < 0.6) branch(nx, ny, ang - side * (0.6 + r() * 0.4), len * (0.34 + r() * 0.2), r1 * 0.55, d + 1); }
      qx = nx; qy = ny; ang += curl / seg + (r() - 0.5) * 0.3; ang += (-Math.PI / 2 - ang) * 0.13;
    }
  }
  branch(x, base, -Math.PI / 2 + (lean || 0), tall, thick, 0);
}
function build() {
  const mk = (seed, n, tall, thick, lum, gap, z, wide) => { const L = new Layer(LW, LH), r = rng(seed); for (let i = 0; i < n; i++) { const x = LW / 2 + ((i + 0.5) / n - 0.5) * wide * PPU + (r() - 0.5) * 60; if (gap && Math.abs(x - LW / 2) < gap * PPU) continue; tree(L, r, x, LH - 20, PPU * (tall[0] + r() * tall[1]), thick * (0.75 + r() * 0.5), lum + (r() - 0.5) * 0.03, (r() - 0.5) * 0.2); } L.z = z; return L; };
  return { far: mk(11, 34, [3.2, 2.4], 5, 0.33, 0, -17, 26), mid: mk(27, 17, [2.4, 1.6], 5.5, 0.2, 1.5, -10.5, 22), near: mk(41, 8, [5, 3], 12, 0.045, 3.1, -2.5, 15), bush: mk(63, 40, [0.5, 0.9], 3, 0.15, 0, -9.4, 20) };
}
function put(out, cam, L, x) { const g = project(cam, [x || 0, 0, L.z]); if (g[2] < 0.5) return; L.onto(out, g[0], g[1], LW / 2, LH - 20, g[3] / PPU, null, g[2]); }

// 地：緩緩的雪堆，拖出來的一道溝、一個一個腳印
function groundOf(trail, zNow) {
  return (x, z) => {
    let h = (fbm(x * 0.5 + 3, 0.5, z * 0.5) - 0.5) * 0.4 * smooth(0.2, 2.4, Math.abs(x) + Math.max(0, -z - 6) * 0.4) + (n3(x * 7, 1, z * 7) - 0.5) * 0.02;
    if (trail) { const d = Math.abs(x + 1.35 + (n3(z * 0.8, 3, 1) - 0.5) * 0.22); if (z < zNow - 1.9 && z > Z0 - 3) h += -0.13 * Math.exp(-d * d * 90) + 0.055 * Math.exp(-(d - 0.2) * (d - 0.2) * 160); }
    for (let i = 0; i <= STEPS; i++) { const pz = Z0 + (i - 0.5) * STEP + 0.05, px = i % 2 ? 0.36 : -0.36; if (pz > zNow + 0.5) break; const dx = (x - px) / 0.2, dz = (z - pz) / 0.34, q = dx * dx + dz * dz; if (q < 4) h += -0.1 * Math.exp(-q * q) + 0.03 * Math.exp(-(q - 1.7) * (q - 1.7) * 3); }
    return h;
  };
}

function draw(seg, f, o) {
  o = o || {}; layers = layers || build();
  const T = seg === 'in' ? f : seg === 'stay' ? SEG.in : SEG.in, P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), cam = camAt(T), out = E.frame(), S = body(P), zN = P.root[2];
  if (seg === 'out' && f >= HIT) { const a = [[3, 9], [-4, -6], [2, 4], [-1, -2]][f - HIT] || [0, 0]; cam.shift = a; }
  const hz = project(cam, [0, 0, -40])[1];
  // 天：雲慢慢地移，地平線附近有一片雪光
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x - 320) / 330, v = (y - hz) / 230, c = fbm(x / 120 + 4, y / 46, 2.4), gl = Math.exp(-u * u * 1.5) * Math.exp(-(v + 0.1) * (v + 0.1) * 2.1); out.L[y * W + x] = clamp(0.2 + gl * 0.36 + (c - 0.5) * 0.26 * (0.45 + gl)); }
  // 人和地
  const deep = seg === 'in' ? 1 - smooth(18, 36, f) : 0, rimK = seg === 'in' ? smooth(16, 40, f) : 1, bg = E.frame(); bg.L.set(out.L);
  const look = { ss: o.ss || 1, key: { d: [-0.55, 0.9, 0.55], i: 0.92 * rimK + 0.02, soft: 8 }, fill: { d: [0.4, 0.05, 1], i: 0.24 * rimK }, rim: { d: [0.75, 0.4, -0.75], i: 0.2 + 0.85 * rimK }, amb: 0.3 * (0.12 + 0.88 * rimK), gamb: 1 / (0.12 + 0.88 * rimK) * 1.15, gkey: 0.42 / Math.max(0.3, rimK), snowOn: 1, ground: groundOf(true, zN), gmat: 0.86, fog: { k: 0.05, l: 0.4, from: 9 }, far: 34 };
  E.render(S, cam, look, out); E.render(new E.Scene(), cam, Object.assign({}, look, { ss: 1 }), bg); const plain = Float32Array.from(bg.L);
  // 沒有他的景：樹從遠到近疊上去
  put(bg, cam, layers.far); put(bg, cam, layers.mid); put(bg, cam, layers.bush);
  // 林子底下一片暗：身體藏在裡面，只有鹿角露在天色前面
  const g0 = project(cam, [0, 0, -9.5]), g1 = project(cam, [0, 3.0, -9.5]); for (let y = 0; y < Math.min(H, g0[1] + 4); y++) for (let x = 0; x < W; x++) { const p = y * W + x, v = smooth(g1[1] - 26, g1[1] + 34, y + (fbm(x / 23, y / 60, 7) - 0.5) * 60) * (1 - smooth(g0[1] - 6, g0[1] + 4, y)); if (bg.Z[p] > g0[2] - 1.5) bg.L[p] = mix(bg.L[p], 0.15 + (n3(x / 3, y / 90, 5) - 0.5) * 0.07, v * 0.84); }
  // 把他疊上去。一開始身體和林子一樣暗，整個看不見，只剩鹿角；走出來才慢慢有光
  const h0 = project(cam, S.head.p([0, 0.72, -0.18]))[1];
  for (let p = 0; p < N; p++) {
    const m = out.M[p] / 255; if (m <= 0) { out.L[p] = plain[p] > 0.004 ? bg.L[p] * mix(clamp(out.L[p] / plain[p]), 1, deep) : bg.L[p]; continue; }
    const v = deep * smooth(h0 - 7, h0 + 5, Math.floor(p / W)), him = mix(out.L[p], 0.225, deep * 0.94); out.L[p] = mix(bg.L[p], him, m * (1 - v)); if (v > 0.9) out.A[p] *= 0.5;
  }
  put(out, cam, layers.near);
  // 眼睛旁邊一點點藍光
  for (const s of [1, -1]) { const q = project(cam, S.head.p([s * 0.1, 0.162, 0.29])), r = 0.085 * q[3], e = P.eye; if (e > 0.02 && out.Z[(Math.round(q[1]) * W + Math.round(q[0]))] > q[2] - 0.4) for (let y = Math.floor(q[1] - r); y <= q[1] + r; y++) for (let x = Math.floor(q[0] - r * 1.5); x <= q[0] + r * 1.5; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const a = (x + 0.5 - q[0]) / (r * 1.5), b = (y + 0.5 - q[1]) / r, d = 1 - a * a - b * b; if (d > 0) { const p = y * W + x; out.A[p] = Math.max(out.A[p], d * d * 0.16 * e); } } }
  const m = project(cam, S.mouth);
  if (seg === 'stay') { const u = f / SEG.stay; for (let i = 0; i < 2; i++) { const k = u - 0.42 - i * 0.07; if (k > 0 && k < 0.5) { const t = k / 0.5; puff(out, m[0] - 6 - t * 26 - i * 9, m[1] + 8 + t * 16 - i * 5, 12 + t * 46, 8 + t * 24, Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.62, 3 + i * 5 + t * 1.4, 0.5); } } }
  if (seg === 'in') { const s = f - WALK; for (let i = 0; i < 3; i++) { const t = (f - 27 - i * 9) / 7; if (t > 0 && t < 1) puff(out, m[0] - 4 - t * 12, m[1] + 4 + t * 8, (6 + t * 26) * (m[3] / 85), (5 + t * 14) * (m[3] / 85), Math.sin(t * Math.PI) * 0.5, 9 + i * 3 + t, 0.46); }
    if (s >= 0) for (let i = 0; i <= STEPS; i++) { const t = (s - i * PER) / 5; if (t >= 0 && t < 1) { const q = project(cam, [i % 2 ? 0.36 : -0.36, 0.1, Z0 + (i + 0.5) * STEP]); if (i < STEPS) puff(out, q[0], q[1], (0.4 + t * 0.6) * q[3], (0.16 + t * 0.24) * q[3], (1 - t) * 0.5, i * 3 + t, 0.5); } }
    const t = (f - STOP - 5) / 4; if (t >= 0 && t < 1) { const q = project(cam, [-1.27, 0.1, 0.36]); puff(out, q[0], q[1], 24 + t * 40, 9 + t * 15, (1 - t) * 0.6, 31 + t, 0.52); } }
  if (seg === 'out' && f === HIT - 1) smear(out, [196, 52], [300, -34], [322, 356], 0.04, 1, 1, 7, 69); if (seg === 'out' && f === HIT) smear(out, [196, 52], [300, -34], [322, 356], 0.45, 1, 0.55, 7, 69);
  if (seg === 'out' && f >= HIT) {                       // 砸下去：雪塵從落點往上往外翻，蓋滿畫面，再一階一階收黑。最亮只到灰白，不閃
    const t = (f - HIT + 0.6) / 4.2, cxx = 330, cyy = 330; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, a = (x - cxx) / (120 + t * 520), b = (y - cyy) / (70 + t * 560), r = Math.sqrt(a * a + b * b), n = fbm(x / 46 + (x - cxx) * -0.004 * t, y / 38 + t * 2.4, t * 1.3 + 3), k = smooth(1.12, 0.5, r + (0.5 - n) * 0.95); out.L[p] = mix(out.L[p], 0.3 + n * 0.5 - r * 0.1, clamp(k * 1.25)); out.A[p] *= 1 - k; }
  }
  // 四周壓暗，左右特別暗；淡入、收黑一階一階來
  const fade = seg === 'in' ? Math.min(1, Math.ceil((f + 1) / 8 * 6) / 6) : seg === 'out' ? (f >= 12 ? [0.62, 0.3, 0][f - 12] : 1) : 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, a = (x - 320) / 320, b = (y - 176) / 220, d = clamp(1.1 - Math.pow(Math.abs(a), 2.4) * 0.72 - b * b * 0.24); out.L[p] = clamp(out.L[p] * d * fade); out.A[p] *= fade; }
  return out;
}
module.exports = { id: 'wendigo', RAMP, KEY, SEG, FX: 'snow', draw };
