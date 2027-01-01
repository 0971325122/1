'use strict';
/*
 * 選角動畫：禁軍（暗紅）
 *   登場 44 格：夜裡的宮門，門後一片霧光。霧裡浮出一個人影，越走越近、越走越黑，每一步都沉；走到石階頂端停住，把跟人一樣高的巨盾頓在石階上——塵土揚起、盾上的龍頭閃了一下，龍眼和面甲的眼縫亮起來
 *   停留 32 格（頭尾接得起來）：就是這個畫面（使用者指定）：石階頂端一個全黑的剪影，只有眼縫和龍眼是紅的。人不動，只有盔纓、毛邊、火、很淡的白氣、紅眼微微明滅
 *   出戰 14 格：龍頭燒紅，光把甲冑一階一階照出來，鐧引到身後；停一格，右腳重重踏下一階，鏡頭撞上去，鐧橫掃，石階裂開，收黑
 * 色階是冷的鐵灰，代表色只給眼睛、龍頭、甲縫、火盆和披風的內襯。模型在 imperial-body.js。
 */
const E = require('./engine.js'), B = require('./imperial-body.js'), { puff, glow, finish, fadeIn, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project, norm3, add3, lerp3, Scene, T, tex } = E;
const RAMP = ['#050507', '#0a0b0e', '#111318', '#1a1d23', '#252930', '#333841', '#444a55', '#5a616c', '#757c86', '#979da5', '#c0c4c9', '#eceded'], KEY = ['#380c10', '#74141a', '#b9251f', '#dd4630', '#ffd6b8'];
const SEG = { in: 44, stay: 32, out: 14 }, TAU = Math.PI * 2, PLANT = 34, HIT = 7;      // PLANT：第幾格盾頓在石階上；HIT：出戰第幾格踏下去、鐧掃過鏡頭
const DIM = 0.05;      // 登場和停留有多少正面的光：只剩剪影
// 鏡頭：登場每一步踩實的那一格才往前頂一下，停留完全不動；出戰跟著那一踏撞上去
const CAM = { p: [0, 1.152, 7.678], look: [-0.005, 1.302, 0], fov: 26 }, FAR = { p: [0, 1.25, 8.7], look: [0, 1.36, 0], fov: 26 }, NEAR = { p: [0, 1.25, 3.72], look: [0, 1.52, -2.75], fov: 26 };
function camAt(seg, f) {
  if (seg === 'stay') return copy(CAM); if (seg === 'out') return mixv(CAM, NEAR, [0, 0, 0.02, 0.06, 0.12, 0.14, 0.52, 0.93, 1][Math.min(8, f)]);
  let t = 0; for (const a of LAND) if (f >= a[0]) t = a[0]; return mixv(FAR, CAM, smooth(-4, LAND[LAND.length - 1][0], t));
}
// 風吹的東西（盔纓、披風、毛邊）：一輪 32 格剛好接回來
function breeze(P, f) { const a = f / 32 * TAU; P.wind = a; P.gust = 1 + 0.35 * Math.sin(a + 1); return P; }

// ================================================================ 動作
const copy = (o) => JSON.parse(JSON.stringify(o));
const mixv = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : Array.isArray(a) ? a.map((v, i) => mixv(v, b[i], k)) : Object.fromEntries(Object.keys(a).map((n) => [n, b[n] === undefined ? a[n] : mixv(a[n], b[n], k)])));
const K = (f, ks) => { let i = 0; while (i < ks.length - 2 && f >= ks[i + 1][0]) i++; const a = ks[i], b = ks[i + 1], u = clamp((f - a[0]) / (b[0] - a[0])); return mixv(a[1], b[1], u * u * (3 - 2 * u)); };
const TOP = [0, 0.6, -2.75];      // 站在石階頂端的哪裡
const REST = { root: TOP, turn: -2, hip: 0.965, hipz: 0, lean: 5, twist: 0, sway: 0, breath: 0, head: { pitch: 7, yaw: -4, roll: 0 }, foot: [[0.2, 0.09, 0.12], [-0.2, 0.09, -0.12]], toe: [0, 0],
  sh: { p: [0.55, B.SH.h - 0.005, 0.5], ax: -2, ay: 13, az: 0 }, R: { p: [-0.495, 0.962, 0.17], d: norm3([-0.46, -0.83, 0.3]) }, wind: 0, gust: 1, drag: 0, heat: 0, glow: 0, sheen: 0.26, eye: 0.62, deye: 0.5, floor: TOP[1] };
// 如山不動：身體、盾、鐧完全不動，只有風和眼睛
function poseStay(f) { const P = breeze(copy(REST), f), a = f / 32 * TAU; P.eye = 0.62 + 0.1 * Math.sin(a); P.deye = 0.5 + 0.12 * Math.sin(a - 0.9); return P; }
// 走路：每一步 [哪隻腳（0 左 1 右）, 落在哪裡 x, z, 幾格]。石階兩級、平台一層
const RISE = 0.2, TREAD = 0.66, EDGE0 = -0.8, floorAt = (z) => (z > EDGE0 ? 0 : z > EDGE0 - TREAD ? RISE : z > EDGE0 - TREAD * 2 ? RISE * 2 : RISE * 3), ANK = 0.09;
const START = [[0.2, -5.28], [-0.2, -5.42]], WALK = [[0, 0.19, -4.72, 6], [1, -0.19, -4.1, 6], [0, 0.19, -3.48, 6], [1, -0.2, TOP[2] - 0.12, 6], [0, 0.2, TOP[2] + 0.12, 5]], GO = 2;
const LAND = []; { let t = GO; for (const s of WALK) { t += s[3]; LAND.push([t - 2, s[1], s[2]]); } }
const CARRY = { p: [0.54, 1.05, 0.59], ax: -4, ay: 14, az: -3 }, TOTE = { p: [-0.51, 1.03, 0.15], d: norm3([-0.5, -0.62, 0.6]) };
function gait(f) {      // 兩隻腳在哪裡、身體在哪裡
  const feet = [START[0].slice(), START[1].slice()], y = [floorAt(START[0][1]), floorAt(START[1][1])]; let t = GO, last = -1, z = (feet[0][1] + feet[1][1]) / 2, h = y[0], swing = -1, u = 0, dur = 1, lift = 0;
  for (let i = 0; i < WALK.length; i++) {
    const [s, x, zz, n] = WALK[i]; if (f < t) break; const u0 = (f - t) / n, i0 = f - t; if (u0 >= 1) { feet[s] = [x, zz]; y[s] = floorAt(zz); z = (feet[0][1] + feet[1][1]) / 2; h = Math.min(y[0], y[1]); last = i; t += n; continue; }
    u = Math.min(1, (i0 + 1) / (n - 1)); swing = s; dur = n; const a = feet[s].slice(), ya = y[s], yb = floorAt(zz), z1 = (feet[1 - s][1] + zz) / 2, h1 = Math.min(y[1 - s], yb), e = smooth(0.08, 0.88, u), big = Math.abs(zz - a[1]) / 1.2; lift = Math.sin(smooth(0.02, 0.9, u) * Math.PI) * 0.17 * Math.min(1, big + 0.25);
    feet[s] = [mix(a[0], x, e), mix(a[1], zz, e)]; y[s] = Math.max(mix(ya, yb, smooth(0.45, 0.95, u)) + lift, 0); z = mix(z, z1, 0.25 * u + 0.75 * smooth(0, 1, u)); h = mix(h, h1, smooth(0.5, 1, u)); break;
  }
  return { feet, y, z, h, swing, u, last, i0: f - t, dur };
}
// 一步 = 抬腳、跨、踩實（整個人往下一沉），再停一格：重的東西不會一直滑著走
function poseIn(f) {
  const P = copy(REST), g = gait(f), go = smooth(GO - 1, GO + 2, f) * (1 - smooth(30, 32, f)), st = g.swing === 0 ? 1 : g.swing === 1 ? -1 : 0, sw = st * Math.sin(g.u * Math.PI);      // st：身體往撐著的那隻腳擺
  P.root = [-0.045 * sw, g.h, g.z]; P.foot = [0, 1].map((i) => [g.feet[i][0] - P.root[0], g.y[i] - g.h + ANK, g.feet[i][1] - g.z]); P.toe = [0, 0]; if (g.swing >= 0) P.toe[g.swing] = g.u < 0.35 ? -26 * Math.sin(g.u / 0.35 * Math.PI * 0.5) : mix(-26, 16, smooth(0.35, 0.8, g.u)) * (1 - smooth(0.9, 1, g.u));
  const sink = 0.055 * (g.swing < 0 ? 0 : g.u >= 1 ? 1 : g.last >= 0 && g.i0 === 0 ? 0.45 : 0), set = (a, b) => smooth(a, b, f);
  P.hip = mix(0.95, REST.hip, set(27, 33)) - sink * go + 0.012 * sw * st * go; P.lean = mix(7, REST.lean, set(27, 33)) + sink * go * 40; P.twist = st * 5 * Math.cos(g.u * Math.PI) * (1 - set(26, 30)); P.sway = -sw * 1.6;
  P.head = { pitch: mix(mix(11, 14, set(24, 32)), REST.head.pitch, set(PLANT, PLANT + 4)) + sink * go * 30, yaw: mix(0, REST.head.yaw, set(26, 32)), roll: 0 };      // 盾頓下去以後才慢慢抬起頭
  // 盾：提著走 → 舉高一點 → 頓下去
  const bob = -sink * go * 0.7, CY = copy(CARRY), UP = { p: [0.55, 1.13, 0.54], ax: -5, ay: 13, az: -3 }; CY.p[1] += bob + 0.012 * sw; CY.az += sw * 1.2;
  P.sh = f < 30 ? CY : f >= PLANT ? copy(REST.sh) : mixv(CY, UP, set(29, 32)); if (f === PLANT - 1) P.sh = mixv(UP, REST.sh, 0.45);
  const TT = copy(TOTE); TT.p[1] += bob; TT.p[2] += 0.05 * sw; P.R = K(f, [[PLANT + 1, TT], [PLANT + 4, REST.R], [99, REST.R]]); P.R.d = norm3(P.R.d);
  breeze(P, f - SEG.in); P.drag = 0.3 * (1 - smooth(28, 38, f)); const fl = f - PLANT, q = poseStay(f - SEG.in);
  P.glow = [0.85, 0.85, 0.5, 0.5, 0.24, 0.24][fl] || 0; P.eye = [0, 0.25, 0.5, 0.8, 0.95, 0.85, 0.75][fl]; if (P.eye === undefined) P.eye = fl < 0 ? 0 : q.eye; P.deye = [1, 1, 0.9, 0.8, 0.7, 0.6, 0.5][fl]; if (P.deye === undefined) P.deye = fl < 0 ? 0 : q.deye; P.floor = f < 30 ? -9 : TOP[1]; return P;
}
const LIT = [0, 0, 0.12, 0.34, 0.62, 0.66, 0.85, 1];      // 出戰第幾格照亮多少
function poseOut(f) {
  const P = breeze(copy(REST), f), k0 = LIT[Math.min(7, f)]; f = Math.min(f, 9) === 5 ? 4.999 : Math.min(f, 9); const fi = Math.round(f);
  P.root = [0, K(f, [[0, TOP[1]], [5, TOP[1]], [HIT, 0.47], [9, 0.46], [16, 0.46]]), K(f, [[0, TOP[2]], [5, TOP[2]], [HIT, TOP[2] + 0.56], [9, TOP[2] + 0.66], [16, TOP[2] + 0.66]])]; P.hipz = K(f, [[0, 0], [4, -0.05], [5, -0.05], [HIT, 0], [16, 0]]);
  P.turn = K(f, [[0, -2], [4, -26], [5, -26], [HIT, -8], [9, 21], [16, 21]]); P.twist = K(f, [[0, 0], [4, -24], [5, -24], [HIT, 0], [9, 23], [16, 23]]); P.lean = K(f, [[0, 5], [4, -3], [5, -3], [HIT, 12], [9, 17], [16, 17]]); P.hip = K(f, [[0, 0.965], [4, 0.97], [5, 0.97], [HIT, 0.885], [9, 0.88], [16, 0.885]]);
  // 停一格，右腳重重踏下一階（左腳和盾留在平台上撐著）；腳的位置是世界座標，再換成相對身體的
  const ft = (a) => K(f, a).map((v, i) => v - P.root[i]), A = [0.2, 0.69, TOP[2] + 0.12], C = [-0.2, 0.69, TOP[2] - 0.12], U = [-0.24, 0.86, TOP[2] + 0.36], D = [-0.25, 0.49, -1.78];
  P.foot = [ft([[0, A], [6, A], [9, [0.21, 0.76, TOP[2] + 0.2]], [16, [0.21, 0.76, TOP[2] + 0.2]]]), ft([[0, C], [1, C], [4, U], [5, U], [6, [-0.25, 0.84, -2.02]], [HIT, D], [16, D]])]; P.toe = [K(f, [[0, 0], [6, 0], [9, -30], [16, -30]]), K(f, [[0, 0], [1, 0], [4, 14], [5, 14], [HIT, 0], [16, 0]])];
  P.head = { pitch: K(f, [[0, 7], [4, 3], [5, 3], [HIT, -4], [9, 0], [16, 0]]), yaw: K(f, [[0, -4], [4, 38], [5, 38], [HIT, 4], [9, -26], [16, -26]]), roll: 0 };
  P.sh = K(f, [[0, REST.sh], [5, REST.sh], [6, { p: [0.57, 1.02, 0.54], ax: -5, ay: 10, az: -3 }], [HIT, { p: [0.6, 1.02, 0.46], ax: -3, ay: 20, az: -5 }], [9, { p: [0.66, 1.02, 0.34], ax: -2, ay: 34, az: -6 }], [16, { p: [0.66, 1.02, 0.34], ax: -2, ay: 34, az: -6 }]]);
  const hand = [REST.R.p, [-0.6, 1.14, 0.16], [-0.68, 1.3, 0.06], [-0.7, 1.42, -0.1], [-0.7, 1.47, -0.18], [-0.7, 1.47, -0.18], [-0.66, 1.52, 0.2], [-0.46, 1.24, 0.5], [0.04, 1.1, 0.6], [0.2, 1.06, 0.55]][fi];
  const dir = [REST.R.d, [-0.68, -0.66, 0.32], [-0.84, -0.3, 0.3], [-0.72, 0.4, -0.35], [-0.6, 0.62, -0.5], [-0.6, 0.62, -0.5], [-0.7, 0.66, 0.24], [-0.74, -0.24, 0.62], [0.56, -0.36, 0.75], [0.92, -0.14, 0.36]][fi];
  P.R = { p: hand, d: norm3(dir), pole: fi >= 2 && fi <= 6 ? [-0.8, -0.5, -0.4] : fi > 6 ? [-0.7, -0.6, 0.1] : undefined, side: fi >= 2 ? [0, 1, 0.2] : undefined };
  P.glow = [0, 0.3, 0.55, 0.75, 0.9, 0.9, 1, 1.1, 1.2, 1.1][fi]; P.deye = [0.5, 0.75, 0.9, 1, 1, 1, 1, 1, 1, 1][fi]; P.eye = mix(0.62, 0.8, k0); P.sheen = mix(REST.sheen, 1, k0); P.heat = 0.6 * k0; P.drag = K(f, [[0, 0], [5, 0.05], [HIT, 0.5], [9, 0.2], [16, 0.2]]); P.floor = f < 6 ? TOP[1] : -9; return P;
}

// ================================================================ 景：宮門、兩扇門、石階、一對火盆；門後是霧和遠處的大殿
const GZ = -3.95, GW = 1.62;      // 門的平面、半寬
const BRZ = [[-1.47, -0.42], [1.47, -0.42]], BRH = 0.94;
function ground(x, z) {      // 一塊一塊的石板
  const j = Math.floor(z / 0.72), u = x / 1.05 + (j & 1) * 0.5, a = Math.abs(u - Math.round(u)) * 1.05, b = Math.abs(z / 0.72 - Math.round(z / 0.72)) * 0.72, t = n3(Math.floor(u) * 3 + 1.5, j * 3 + 0.5, 4) - 0.5;
  return -0.02 * smooth(0.035, 0.008, Math.min(a, b)) + t * 0.012 + (fbm(x * 3, 1, z * 3) - 0.5) * 0.02;
}
function scenery(S, open) {
  const stone = (seed, a) => S.mat({ a, s: 0.12, p: 8, b: 0.02, snow: 1, tex: (x, y, z, q) => { const g = fbm(x * 5 + seed, y * 5, z * 5), h = 0.5, j = Math.abs(x / 1.3 + seed * 0.37 - Math.round(x / 1.3 + seed * 0.37)) * 1.3 < 0.012 ? 1 : 0; let w = 0; if (q.t === 2) { const dy = q.y + q.w - y, dz = q.z + q.w - z; w = smooth(0.05, 0, dy + dz + (h - 0.5) * 0.05); } tex(g * 0.25 - j, (0.8 + g * 0.3 + w * 0.5) * (j ? 0.35 : 1)); } });
  for (let k = 0; k < 2; k++) { S.group(0); S.box(new T(null, [0, RISE * (k + 1) - 0.25, EDGE0 - TREAD * k - 2]), [2.62, 0.25, 2], 0.018, stone(k + 1, 0.34)); }
  S.group(0); S.box(new T(null, [0, RISE * 3 - 0.3, EDGE0 - TREAD * 2 - 20]), [9, 0.3, 20], 0.018, stone(4, 0.36));
  for (const s of [1, -1]) { S.group(0); S.box(new T(null, [s * 2.8, 0.35, -2.2]), [0.3, 0.52, 1.5], 0.03, stone(6.3, 0.3)); S.box(new T(null, [s * 2.8, 0.55, -0.75]), [0.36, 0.72, 0.3], 0.04, stone(7.3, 0.32)); }      // 石階兩旁的矮牆
  const WALL = S.mat({ a: 0.2, s: 0, b: 0.02, tex: (x, y, z) => { const j = Math.floor(y / 0.42), u = x / 1.1 + (j & 1) * 0.5, a = Math.abs(u - Math.round(u)) * 1.1, b = Math.abs(y / 0.42 - Math.round(y / 0.42)) * 0.42, g = fbm(x * 2, y * 2, z * 2), m = Math.min(a, b) < 0.016 ? 1 : 0; tex(0, (0.8 + g * 0.2) * (m ? 0.6 : 1)); } }), POST = S.mat({ a: 0.3, s: 0.3, p: 9, tex: (x, y, z) => { const g = n3(x * 20, y * 1.2, z * 20); tex(g * 0.3, 0.7 + g * 0.5); } });
  for (const s of [1, -1]) { S.group(0); S.box(new T(null, [s * (GW + 0.3 + 3), 4, GZ - 0.4]), [3, 4.5, 0.45], 0.02, WALL); S.box(new T(null, [s * (GW + 0.14), 4, GZ - 0.2]), [0.15, 4.5, 0.42], 0.03, POST); S.box(new T(null, [s * (GW + 0.02), 0.72, GZ + 0.12]), [0.24, 0.2, 0.3], 0.05, stone(8, 0.4)); }
  // 門扇：往外推開，釘著一排一排的門釘，一人高的地方一個門環
  const DOOR = S.mat({ a: 0.26, s: 0.25, p: 8, b: 0.01, tex: (x, y, z) => { const g = n3(x * 26, y * 1.6, z * 9), e = Math.abs(x / 0.27 - Math.round(x / 0.27)) < 0.02 ? 1 : 0; tex(0, (0.85 + g * 0.15) * (e ? 0.5 : 1)); } }), STUD = S.mat({ a: 0.42, s: 1, p: 12 });
  for (const s of [1, -1]) { const hinge = new T(null, [s * GW, 0.6, GZ + 0.16]).at([0, 0, 0], 0, s * mix(1.2, 97, open), 0), M = hinge.at([-s * 0.8, 2.3, 0]); S.group(0); S.box(M, [0.8, 2.28, 0.06], 0.015, DOOR); for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) for (const q of [0.06, -0.06]) S.ell(M.at([-0.6 + i * 0.4, -1.9 + j * 0.66, q]), [0.07, 0.07, 0.055], STUD); }
  const IRONB = S.mat({ a: 0.2, s: 0.9, p: 11, tex: (x, y, z) => { const g = fbm(x * 9, y * 9, z * 9); tex(g * 0.5, 0.7 + g * 0.6); } });
  for (const [x, z] of BRZ) { S.group(0.01); for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + 0.5, c = Math.cos(a), s = Math.sin(a); S.cone([x + c * 0.12, BRH - 0.12, z + s * 0.12], [x + c * 0.1, 0.4, z + s * 0.1], 0.026, 0.02, IRONB); S.cone([x + c * 0.1, 0.4, z + s * 0.1], [x + c * 0.2, 0.02, z + s * 0.2], 0.02, 0.026, IRONB); } S.cone([x, 0.38, z - 0.09], [x, 0.38, z + 0.09], 0.016, 0.016, IRONB);
    S.group(0); S.sdf(new T(null, [x, BRH, z]), (X, Y, Z) => { const r = Math.hypot(X, Z), q = Math.hypot(r, Y * 1.5) - 0.235; return Math.max(Math.abs(q) - 0.016, Y); }, 0.3, IRONB, 0.6); S.sdf(new T(null, [x, BRH, z]), (X, Y, Z) => Math.hypot(Math.hypot(X, Z) - 0.237, Y) - 0.022, 0.28, IRONB, 0.9); S.ell(new T(null, [x, BRH - 0.05, z]), [0.2, 0.05, 0.2], S.mat({ em: 0.42 })); }
}
const FOGL = 0.43;
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }
// 門後：霧光、遠處一座兩重簷的大殿
function sky(cam) { return once('sky', [cam.p, cam.look, cam.shift || 0], () => {
  const L = new Float32Array(N), q = (x, y) => project(cam, [x, y, -46]), hz = q(0, 0.6), c = q(0, 9), u = c[3];
  const roof = (X, Y, cx, y0, w, h) => { const x = Math.abs(X - cx) / u, y = (y0 - Y) / u; if (y > h || x > w) return false; const e = x / w; return y > 0.55 * e * e * e * e * 2.2 - 0.05 && y < h * Math.pow(1 - e, 0.6) + 0.55 * Math.pow(e, 5) * 2.2 + 0.28; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = (x - 320) / u, Y = (hz[1] - y) / u, d = Math.hypot(X / 9, (Y - 7) / 10); let l = 0.27 + 0.42 * Math.exp(-d * d * 0.55) + (fbm(x / 90 + 3, y / 34, 2) - 0.5) * 0.1; l = mix(l, FOGL, smooth(4, 0, Y)); let b = false;
    if (roof(x, y, 320, hz[1] - 7.4 * u, 11, 3.4) || roof(x, y, 320, hz[1] - 12.2 * u, 8.4, 3.2)) b = true; else if (Math.abs(X) < 8.6 && Y > 1 && Y < 7.6) b = Math.abs(X / 1.9 - Math.round(X / 1.9)) < 0.17 || Y > 6.6; else if (Math.abs(X) < 6.6 && Y > 7 && Y < 12.4) b = true; if (b) l -= 0.045 * smooth(1.5, 7, Y); L[y * W + x] = l; }
  return L; }); }

// 火盆的火：雜訊往上捲，形狀收成一尖一尖。n3 每 32 格重複一次，所以一輪剛好接得起來
function fire(out, x, y, s, t, seed, z) {
  const hh = s * 1.5, ww = s * 0.72, per = (a, b, c) => n3(((a % 32) + 32) % 32, ((b % 32) + 32) % 32, c);
  for (let j = Math.floor(-s * 0.16); j < hh * 1.25; j++) for (let i = Math.floor(-ww * 1.3); i <= ww * 1.3; i++) { const X = Math.round(x + i), Y = Math.round(y - j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X; if (out.Z[p] < z - 0.24) continue; const v = j / hh, sway = (per(3 + seed, v * 2 - t * 32 * 0.25 + 8, seed) - 0.5) * 0.5 * v, e = i / ww - sway;
    const a = per(i / s * 5 + seed * 3, j / s * 3.4 - t * 32, seed + 2), b = per(i / s * 10 + seed, j / s * 7 - t * 64, seed + 7), q = (1 - Math.pow(Math.abs(e) / (1 - 0.72 * clamp(v)), 2)) * (v < 0 ? 1 + v * 3 : 1) - v * 0.85 + (a - 0.5) * 1.25 + (b - 0.5) * 0.45; if (q > 0.1) { out.A[p] = Math.max(out.A[p], clamp(0.3 + q * 0.62 - v * 0.22)); } }
}
// 火盆旁邊的光暈：比火盆近的東西擋得住
function halo(out, x, y, r, l, a, z) { for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(H, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(W, x + r); i++) { const p = j * W + i, u = (i + 0.5 - x) / r, v = (j + 0.5 - y) / r, q = 1 - u * u - v * v; if (q <= 0 || out.Z[p] < z - 0.3) continue; out.L[p] = clamp(out.L[p] + l * q * q); if (a) out.A[p] = Math.max(out.A[p], a * q * q); } }
// 畫面上每一點在世界的哪裡（Z 是沿著光線的距離）
function spots(cam) { const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360), sc = cam.shift || [0, 0]; return (x, y, z) => { const a = (x + 0.5 - W / 2 - sc[0]) / foc, b = -(y + 0.5 - H / 2 - sc[1]) / foc, l = z / Math.hypot(1, a, b); return [cam.p[0] + (f[0] + r[0] * a + u[0] * b) * l, cam.p[1] + (f[1] + r[1] * a + u[1] * b) * l, cam.p[2] + (f[2] + r[2] * a + u[2] * b) * l]; }; }
// 火光照在旁邊的東西上：從深度算出表面朝哪裡，再打一盞點光源
function firelight(out, cam, k) {
  const at = spots(cam), Z = out.Z, add = new Float32Array(N), pos = new Float32Array(N * 3); for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { if (Z[p] > 14) { pos[p * 3] = 1e6; continue; } const q = at(x, y, Z[p]); pos[p * 3] = q[0]; pos[p * 3 + 1] = q[1]; pos[p * 3 + 2] = q[2]; }
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const p = y * W + x; if (pos[p * 3] > 1e5) continue; const d = (a, b) => { const A = Math.abs(Z[a] - Z[p]) < Math.abs(Z[b] - Z[p]) ? [a, p] : [p, b]; return [0, 1, 2].map((i) => pos[A[1] * 3 + i] - pos[A[0] * 3 + i]); }, u = d(p - 2, p + 2), v = d(p + W * 2, p - W * 2); let n = norm3([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    let s = 0; for (const b of BRZ) { const l = [b[0] - pos[p * 3], BRH + 0.2 - pos[p * 3 + 1], b[1] + 0.1 - pos[p * 3 + 2]], r2 = l[0] * l[0] + l[1] * l[1] + l[2] * l[2], r = Math.sqrt(r2), c = (n[0] * l[0] + n[1] * l[1] + n[2] * l[2]) / r; s += Math.max(0, c * 0.7 + 0.3) * 0.9 / (0.35 + r2); } add[p] = s; }
  for (let p = 0; p < N; p++) out.L[p] += add[p] * k * (0.1 + out.L[p] * 0.9);
}
// 鐧掃過去的那一片光：一格裡面走過的每一小段連起來。list = [[護手, 鐧尖], …]
function sweep(out, cam, list, k, red) {
  const add = new Float32Array(N), n = list.length - 1; for (let i = 0; i < n; i++) { const a = list[i], b = list[i + 1], pa = a.map((v) => project(cam, v)), pb = b.map((v) => project(cam, v)); for (let s = 0; s < 46; s++) for (let t = 0; t <= 420; t++) { const u = s / 46, q = t / 420, x = mix(mix(pa[0][0], pa[1][0], q), mix(pb[0][0], pb[1][0], q), u), y = mix(mix(pa[0][1], pa[1][1], q), mix(pb[0][1], pb[1][1], q), u), X = Math.round(x), Y = Math.round(y); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const age = (i + u) / n, st = 0.5 + 0.5 * n3(q * 22, age * 1.5, 3), v = Math.pow(age, 0.9) * smooth(0.0, 0.4, q) * smooth(1, 0.96, q) * st * k; const p = Y * W + X; if (v > add[p]) add[p] = v; } }
  for (let p = 0; p < N; p++) if (add[p] > 0.03) { out.L[p] = mix(out.L[p], 0.3 + 0.66 * add[p], clamp(add[p] * 1.3)); if (out.A[p] > 0) out.A[p] *= 1 - clamp(add[p] * 1.5); }
}
// 地上的裂縫：從腳下往外爬，縫裡透一點紅光
function cracks(out, cam, cx, cz, grow, red) {
  const r = rng(404), foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360), sc = cam.shift || [0, 0], zk = (X, Y) => 1 / Math.hypot(1, (X + 0.5 - W / 2 - sc[0]) / foc, (Y + 0.5 - H / 2 - sc[1]) / foc), put = (x, z, w, v) => { const q = project(cam, [x, floorAt(z), z]), X = Math.round(q[0]), Y = Math.round(q[1]); for (let i = 0; i < w; i++) if (X + i >= 0 && X + i < W && Y >= 0 && Y < H) { const p = Y * W + X + i; if (Math.abs(out.Z[p] * zk(X + i, Y) - q[2]) < 0.1) { out.L[p] = 0.03; out.A[p] = Math.max(out.A[p], v); } } };
  for (let k = 0; k < 11; k++) { let a = k / 11 * TAU + r() * 0.4, x = cx, z = cz, L = (0.5 + r() * 0.75) * grow; for (let d = 0; d < L; d += 0.006) { if (r() < 0.05) a += (r() - 0.5) * 1.1; x += Math.cos(a) * 0.006; z += Math.sin(a) * 0.006; put(x, z, d < L * 0.5 ? 3 : 2, red * (1 - d / L) * 0.8); } }
}

/*
 * 沒在動的東西要真的一點都不動（檔案只存有變的方塊）。光線走到表面停下來的位置，會因為旁邊有沒有會動的東西差一點點，景上就有看不出來、但每格都不同的雜訊。
 * 所以另外畫一張沒有人的景（人站定以後再加一張停留的第 0 格），同一個表面、亮度又差不多的點就直接用那一張的；真的有影子落上去的才用新算的。
 */
function steady(out, cam, near, open, light, P, seg, f, o) {
  const use = (ref, far) => { for (let p = 0; p < N; p++) { if (Math.abs(out.Z[p] - ref.Z[p]) > far && !(out.Z[p] > 1e8 && ref.Z[p] > 1e8)) continue; const d = out.L[p] - ref.L[p], a = Math.abs(d); if (a < 0.1) { out.Z[p] = ref.Z[p]; out.L[p] = ref.L[p] + Math.sign(d) * Math.max(0, a - 0.03) * 1.43; } if (Math.abs(out.A[p] - ref.A[p]) < 0.06) out.A[p] = ref.A[p]; } };
  const shot = (S) => { const r = E.frame(); r.L.set(sky(cam)); E.render(S, cam, light, r); return r; };
  const bare = once('empty', [cam, near, open, o.ss], () => { const S = new Scene(); scenery(S, open); return shot(S); }); use(bare, 0.25);
  if (seg === 'stay' && f || seg === 'out' && f < 2 || seg === 'in' && f > PLANT) use(once('still', [cam, o.ss], () => { const S = B.body(poseStay(0)); scenery(S, 1); return shot(S); }), 0.05);
  return bare;
}
const LOOK = { rim: { d: [0.3, 0.42, -0.88], i: 1.9 }, ground, gmat: 0.56, fog: { k: 0.055, l: FOGL, from: 8.6 }, far: 60 };
function draw(seg, f, o) {
  o = o || {}; const P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), cam = o.cam || camAt(seg, f), out = E.frame();
  if (seg === 'in' && f >= PLANT && f < PLANT + 3) cam.shift = [0, [4, 0, 0][f - PLANT]]; if (seg === 'out' && f >= HIT) cam.shift = [0, 5];
  const S = B.body(P), I = S.info; if (o.hide) { const cut = new Set(); for (const n of o.hide) for (const [a, b] of I.tag[n]) for (let i = a; i < b; i++) cut.add(i); S.q = S.q.filter((q, i) => !cut.has(i)); } const open = 1, near = seg === 'out' ? mix(DIM, 1, LIT[Math.min(7, f)]) : DIM; scenery(S, open);
  const s0 = sky(cam); for (let p = 0; p < N; p++) out.L[p] = s0[p];
  const light = Object.assign({}, LOOK, { ss: o.ss || 1, key: { d: [-0.55, 0.75, 0.6], i: mix(0.1, 1.05, near), soft: 7 }, fill: { d: [0.5, 0.05, 0.9], i: mix(0.05, 0.42, near) }, amb: mix(0.12, 0.42, near), gamb: mix(2.1, 0.9, near), gkey: mix(3, 0.5, near) }); E.render(S, cam, light, out);
  const bare = steady(out, cam, near, open, light, P, seg, f, o), veil = seg === 'in' ? 0.9 * (1 - smooth(-5.7, -3.5, P.root[2])) : 0;
  if (veil > 0) for (let p = 0; p < N; p++) if (bare.Z[p] - out.Z[p] > 0.3 && out.M[p]) { out.L[p] = mix(out.L[p], bare.L[p], veil); out.A[p] *= 1 - veil; }      // 還在門後的霧裡：只是一個淡淡的影子
  firelight(out, cam, 0.4); const lum = clamp((near - DIM) / (1 - DIM)), top = mix(0.15, 1, smooth(0, 0.4, lum)); if (top < 1 && veil === 0) for (let p = 0; p < N; p++) if (out.M[p] === 255 && bare.Z[p] - out.Z[p] > 0.3 && out.L[p] > top) out.L[p] = top;      // 剪影上不留零星的亮點
  const ft = (((seg === 'in' ? f - SEG.in : f) / 32 % 1) + 1) % 1; BRZ.forEach(([x, z], i) => { const q = project(cam, [x, BRH - 0.02, z]); halo(out, q[0], q[1] - 14, 70, 0.1, 0, q[2]); halo(out, q[0], q[1] - 12, 34, 0.08, 0.27, q[2]); fire(out, q[0], q[1], 0.235 * q[3], ft, 3 + i * 4, q[2]); });
  // 呼出的白氣：從面甲底下吐出來，沿著黑色的胸甲往下散
  const m = project(cam, I.mouth), br = (k, s) => { if (k > 0 && k < 1) for (const [x, y, w, h, v] of [[2, 5, 9, 5, 1], [-9, 15, 15, 7, 0.8], [6, 22, 13, 6, 0.7]]) puff(out, m[0] + x * (0.4 + k), m[1] + 4 + y * (0.3 + k), w * (0.6 + k * 1.1), h * (0.6 + k * 0.9), Math.sin(Math.pow(k, 0.6) * Math.PI) * v * mix(0.5, 1, lum), s + x + k * 1.6, mix(0.4, 0.74, lum)); };
  if (seg === 'stay') { const e = f; br((e - 13) / 15, 3); br((e - 15) / 15, 8); } if (seg === 'in' && f > PLANT + 1) br((f - PLANT - 1) / 6, 5); if (seg === 'out') br((f + 1) / 6, 6);
  const dust = (x, z, r, k, t, s) => { const q = project(cam, [x, floorAt(z) + 0.04, z]); puff(out, q[0], q[1] - t * 6, r * (0.5 + t * 0.75) * q[3], r * (0.16 + t * 0.2) * q[3], Math.pow(1 - t, 0.7) * k, s + t * 1.2, mix(0.42, 0.58, lum)); };
  if (seg === 'in') LAND.forEach(([at, x, z], i) => { const t = (f - at) / 5; if (t >= 0 && t < 1 && z > -9) { const y = floorAt(z), q = project(cam, [x, y + 0.04, z + 0.12]); puff(out, q[0], q[1], (0.25 + t * 0.35) * q[3], (0.07 + t * 0.09) * q[3], (1 - t) * 0.4, i * 3 + t, 0.34); } });
  if (seg === 'in' && f >= PLANT) { const t = (f - PLANT + 0.4) / 8; if (t < 1) { dust(TOP[0] + 0.15, TOP[2] + 0.56, 0.6, 1, t, 11); dust(0.95, TOP[2] + 0.54, 0.6, 1, t, 23); dust(0.55, TOP[2] + 0.6, 0.75, 0.9, t * 0.8, 31); } }
  if (seg === 'out') {
    if (f >= HIT) { const t = (f - HIT + 0.5) / 9, g = [0.45, 0.8, 1, 1, 1, 1, 1, 1, 1][f - HIT]; cracks(out, cam, -0.25, -1.72, g, [1, 0.95, 0.8, 0.65, 0.5, 0.4, 0.3, 0.3, 0.3][f - HIT]); dust(-0.5, -1.6, 0.6, 0.9, t, 7); dust(0.0, -1.6, 0.6, 0.9, t, 17); }
    if (f >= HIT - 1 && f <= HIT + 1) { const list = []; for (let i = 0; i <= 10; i++) { const Q = between(f - 1 + i / 10); list.push([Q.guard, Q.tip]); } sweep(out, cam, list, [0.45, 0.95, 1][f - HIT + 1]); }
  }
  calm(out); return finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.8);
}
/*
 * 收乾淨：看不出來、但很佔檔案的細碎明暗抹平（邊不動：跟旁邊差很多的點不參加平均）；被代表色整個蓋住的地方，底下多亮反正看不到，就用旁邊的補平
 */
function calm(out) {
  const L = out.L, A = out.A, b = new Float32Array(N); for (let p = 0; p < N; p++) L[p] = clamp(L[p]);
  for (let n = 0; n < 2; n++) { b.set(L); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x, c = b[p]; let s = c, w = 1; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) { const v = b[p + j * W + i], d = (v - c) / 0.1, k = Math.exp(-d * d) * (i && j ? 0.5 : 0.7); s += v * k; w += k; } L[p] = s / w; } }
  for (let n = 0; n < 14; n++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; if (A[p] > 0.22) L[p] = (L[p - 1] + L[p + 1] + L[p - W] + L[p + W]) / 4; }
}
// 兩格中間的鐧在哪裡（畫掃過去的光用）
function between(f) { const a = Math.floor(f), A = poseOut(a), C = poseOut(Math.min(SEG.out - 1, a + 1)), k = f - a, p = lerp3(add3(A.R.p, A.root), add3(C.R.p, C.root), k), d = norm3(add3(lerp3(A.R.d, C.R.d, k), [0, -1, 0.2], a === HIT ? 0.5 * Math.sin(k * Math.PI) : 0)); return { guard: add3(p, d, B.MACE.from + 0.1), tip: add3(p, d, B.TIPAT) }; }
module.exports = { id: 'imperial', RAMP, KEY, SEG, FX: 'snow', draw, pose: { in: poseIn, stay: poseStay, out: poseOut }, cam: camAt };
