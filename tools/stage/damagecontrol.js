'use strict';
/*
 * 選角動畫：傷害控制（冷冷的灰綠，代表色只有斧柄的紅）
 *   登場 48 格：友愛部一條沒有窗、乾淨得過頭的白瓷磚走廊。盡頭的日光燈先亮：一台老式的百貨公司電梯、半圓的樓層指針，上面一張巨大的眼睛海報。燈一對一對往這邊亮過來，她也一步一步走過來，斧頭拖在地上擦出一點火花；
 *               停下來，把斧頭轉到身前立好，兩手疊在紅柄的尾端。指針盤剛好在她頭的後面，像聖像的光環
 *   停留 32 格（頭尾接得起來）：呼吸、白紗輕輕晃、一根燈管閃一次、海報的瞳孔慢慢移動、電梯的指針走一格
 *   出戰 16 格：一手把斧頭提起來，左手按下腰上的電擊器，燈暗下去、電弧由下往上照亮她的臉兩格；斧頭橫掃過整個畫面，燈全滅，只剩一支紅色的柄，收黑
 * 模型在 damagecontrol-body.js。
 */
const E = require('./engine.js'), B = require('./damagecontrol-body.js'), { puff, glow, smear, finish, fadeIn, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project, norm3, add3, lerp3 } = E;
const RAMP = ['#040605', '#090d0b', '#101513', '#1a211e', '#27302c', '#38433e', '#4d5953', '#67746d', '#85928a', '#a6b2aa', '#cad3cc', '#f0f4ef'], KEY = ['#3a0c0b', '#7d1a17', '#c8312b', '#e65a48', '#ffd8c8'];
const SEG = { in: 48, stay: 32, out: 16 }, TAU = Math.PI * 2, GO = 2, STEP = 4, STOP = GO + STEP * 8, SET = 40, SWING = 7;      // STOP：第幾格站定；SET：斧頭立到地上；SWING：出戰第幾格斧頭掃過鏡頭
const copy = (o) => JSON.parse(JSON.stringify(o));
const mixv = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : a.map((v, i) => mixv(v, b[i], k)));
const K = (f, ks) => { if (f <= ks[0][0]) return ks[0][1]; let i = 0; while (i < ks.length - 2 && f >= ks[i + 1][0]) i++; const a = ks[i], b = ks[i + 1], u = clamp((f - a[0]) / (b[0] - a[0])); return mixv(a[1], b[1], u * u * (3 - 2 * u)); };

// ================================================================ 鏡頭：一直水平看過去（走廊的直線才是直的），高低用 shift 調。登場只在燈亮的那一格往前一步
const FOC = 862, fovOf = (foc) => 2 * Math.atan(180 / foc) * 180 / Math.PI, CAM = { h: 1.15, d: 6.2, s: 5 };
const mk = (h, d, s, x) => ({ p: [x || 0, h, d], look: [x || 0, h, 0], fov: fovOf(FOC), shift: [0, s] });
function camAt(seg, f) {
  if (seg === 'stay') return mk(CAM.h, CAM.d, CAM.s); if (seg === 'in') { let n = 0; for (const t of ON) if (f >= t) n++; return mk(CAM.h, CAM.d + [1.5, 1.5, 1.2, 0.9, 0.55, 0.22, 0][n], CAM.s); }
  const k = [0, 0, 0.3, 0.72, 1][Math.min(4, f)]; return mk(mix(CAM.h, 1.42, k), mix(CAM.d, 3.45, k), mix(CAM.s, -2, k));
}
// 六對日光燈（由遠到近）各亮多少：先閃一下再亮
const LZ = [-8.1, -6.1, -4.1, -2.1, 0.1, 2.5], ON = [2, 7, 14, 20, 26, 32];
function lampsAt(seg, f) {
  const on = LZ.map(() => [1, 1]);
  if (seg === 'in') ON.forEach((t, i) => { const q = f - t, v = q < 0 ? 0 : i === 0 ? [0.7, 0.12, 1][q] : [0.55, 1][q]; on[i] = [v === undefined ? 1 : v, v === undefined ? 1 : v]; });
  if (seg === 'stay') { const q = f - 19; if (q >= 0 && q < 2) on[1] = [1, [0.12, 0.6][q]]; }
  if (seg === 'out') { const v = [1, 1, 1, 0.5, 0.12, 0.12, 0.12, 0.6, 0, 0, 0, 0, 0, 0, 0, 0][f]; return LZ.map((z, i) => (f === 3 && i % 2 ? [0.9, 0.35] : [v, v])); } return on;
}

// ================================================================ 動作
// 手疊在斧柄的尾端；斧頭立在身前
const AXR = { p: [0, B.AXE.len + 0.002, 0.335], d: [0, -1, 0], b: [-1, 0, 0] }, RH = () => B.rest(-1, [-0.006, 1.084, 0.35], [0.6, -0.36, 0.7], [0.1, 1, 0.4]), LH = () => B.rest(1, [0.014, 1.124, 0.36], [-0.56, -0.46, 0.7], [-0.1, 1, 0.5], 'lay');
const REST = () => ({ root: [0, 0, 0], turn: 0, hip: 0.98, lean: 1, twist: 0, sway: 0, breath: 0, head: { pitch: 5, yaw: 0, roll: 0 }, wind: 0, gust: 1, drag: 0, foot: [[0.085, 0.045, 0.03], [-0.085, 0.045, 0.0]], toe: [0, 0], hem: 0, hemk: 0, axe: copy(AXR), R: RH(), L: LH() });
function poseStay(f) { const P = REST(), a = f / 32 * TAU, a2 = (f - f % 2) / 32 * TAU; P.breath = 0.5 - 0.5 * Math.cos(a2); P.wind = a2; P.gust = 1.5; return P; }

// 走路：八步，每步四格
const STR = 0.55, Z0 = -STR * 7, footZ = (k) => (k < 0 ? Z0 - STR * 0.5 : Z0 + STR * k);
function gait(f) {
  const t = (f - GO) / STEP, k = Math.floor(t), u = clamp(t - k), feet = [0, 1].map((s) => { let last = -1; for (let i = 0; i < 9; i++) if (i % 2 === s && i < k) last = i; const a = last < 0 ? footZ(-1) : Math.min(0.02, footZ(last)), b = Math.min(s ? 0 : 0.03, footZ(k)); if (k < 0 || k > 8 || k % 2 !== s) return [a, 0, 0]; const e = smooth(0, 1, u); return [mix(a, b, e), Math.sin(u * Math.PI) * 0.06, u < 0.5 ? -16 * Math.sin(u * TAU) : 12 * Math.sin((u - 0.5) * TAU)]; });
  return { feet, k, u, moving: k >= 0 && k <= 8, swing: k % 2 };
}
function poseIn(f) {
  const P = REST(), g = gait(f), walk = smooth(GO - 1, GO + 2, f) * (1 - smooth(STOP - 1, STOP + 3, f)), z = (g.feet[0][0] + g.feet[1][0]) / 2, st = g.moving ? (g.swing ? -1 : 1) : 0, bob = Math.sin(g.u * Math.PI);
  P.root = [-0.014 * st * bob * walk, 0, z]; P.foot = [0, 1].map((i) => [(i ? -0.082 : 0.085) - P.root[0], 0.045 + g.feet[i][1], g.feet[i][0] - z]); P.toe = g.feet.map((q) => q[2]); P.hip = 0.98 - 0.014 * (1 - bob) * walk; P.sway = -0.8 * st * bob * walk; P.twist = 2.5 * st * Math.cos(g.u * Math.PI) * walk; P.lean = mix(1, 2, walk);
  P.hemk = walk; P.hem = f / 8 * TAU; P.wind = (f - SEG.in) / 32 * TAU + walk * f * 0.5; P.gust = mix(1.5, 1.8, walk); P.drag = 0.55 * walk; P.head = { pitch: mix(5, 9, 1 - smooth(SET, SET + 5, f)), yaw: 0, roll: 0 };
  // 斧頭：拖在右後方 → 從外側繞到身前 → 立好；右手放開、疊上去，左手再疊上來
  const by = -0.012 * (1 - bob) * walk, hp = [-0.285, 0.9 + by, -0.03 - 0.02 * st * Math.cos(g.u * Math.PI) * walk], db = norm3([0.25, -0.42, 0.42]), dd = B.dragDir(hp, -0.42, -0.9, db, 0.004), DRAG = [hp, dd, db];
  const A = f < STOP + 0.5 ? DRAG : K(f, [[STOP, DRAG], [STOP + 1.6, [[-0.4, 1.0, 0.1], [-0.72, -0.69, -0.05], [0, -0.5, 0.8]]], [STOP + 3, [[-0.26, 1.13, 0.33], [-0.5, -0.8, 0.34], [-0.6, -0.3, 0.6]]], [STOP + 4.6, [[-0.02, 1.15, 0.36], [-0.06, -1, 0.03], [-1, 0, 0.2]]], [SET, [AXR.p, AXR.d, AXR.b]], [99, [AXR.p, AXR.d, AXR.b]]]);
  P.axe = { p: A[0], d: norm3(A[1]), b: norm3(A[2]) }; const side = K(f, [[STOP, [-1, 0.12, 0.25]], [STOP + 3, [-0.8, 0.1, 0.6]], [SET, [-0.75, 0.05, 0.66]]]), G = B.grip(-1, P.axe, 0.085, side, true); P.R = f <= SET ? G : B.blend(G, RH(), smooth(SET, SET + 3, f), [-0.045, 0.085, 0.035]); if (f < STOP + 3) P.R.pole = [-0.8, -0.3, -0.45]; else P.R.pole = mixv([-0.8, -0.3, -0.45], B.POLE(-1), smooth(STOP + 2, SET, f));
  const hang = B.open(1, [0.27 + 0.004 * st, 0.9 + by, 0.02 + 0.05 * st * Math.cos(g.u * Math.PI) * walk], [-0.02, -1, 0.16], [1, -0.05, 0.35]); P.L = B.blend(hang, LH(), smooth(SET - 1, SET + 5, f), [0.07, 0.13, 0.08]); P.L.pole = mixv([0.8, -0.3, -0.45], B.POLE(1), smooth(SET - 1, SET + 4, f)); return P;
}
// 出戰的斧頭：[右手, 從柄尾往斧頭的方向, 斧刃朝哪裡, 右手離柄尾多遠]。提起來的時候手順著柄往斧頭滑，揮出去再滑回尾端
const OUTK = [[0, [[0, 0.962, 0.335], [0, -1, 0], [-1, 0, 0], 0.1]], [1, [[-0.035, 1.02, 0.365], [-0.07, -0.99, 0.08], [-1, 0, 0.1], 0.13]], [2, [[-0.24, 1.13, 0.43], [-0.87, -0.4, -0.1], [-0.3, 0.5, 0.8], 0.24]], [3, [[-0.37, 1.3, 0.35], [-0.34, 0.93, 0.06], [-0.95, -0.2, 0.2], 0.4]], [4, [[-0.365, 1.345, 0.33], [-0.1, 0.98, -0.1], [-1, -0.1, 0.25], 0.43]], [5, [[-0.37, 1.355, 0.325], [-0.11, 0.98, -0.13], [-1, -0.1, 0.25], 0.43]], [6, [[-0.42, 1.5, 0.14], [-0.52, 0.66, -0.52], [-0.7, 0.1, 0.7], 0.3]],
  [SWING, [[-0.02, 1.28, 0.5], [0.74, -0.28, 0.58], [-0.3, -0.93, -0.07], 0.13]], [8, [[0.02, 1.32, 0.45], [0.84, -0.46, 0.3], [0.4, -0.5, -0.76], 0.13]], [12, [[-0.06, 1.34, 0.42], [0.36, -0.92, 0.16], [0.6, -0.2, -0.76], 0.13]], [16, [[-0.08, 1.34, 0.42], [0.24, -0.96, 0.14], [0.6, -0.2, -0.76], 0.13]]];
const axeAt = (t) => { const [h, d0, b, g] = K(t, OUTK), d = norm3(d0); return { axe: { p: add3(h, d, -g), d, b: norm3(b) }, g }; };
function poseOut(f) {
  const P = REST(), t = f, A = axeAt(t); P.wind = f / 32 * TAU;
  P.axe = f === 0 ? copy(AXR) : A.axe; const side = K(t, [[0, [0.3, -0.7, 0.6]], [2, [0.4, -0.8, -0.34]], [3, [-0.75, 0.2, -0.3]], [6, [-0.8, 0.3, -0.3]], [7, [-0.5, 0.86, 0]], [8, [-0.2, 0.9, 0.4]], [16, [-0.3, 0.6, 0.7]]]), G = B.grip(-1, P.axe, A.g, norm3(side)); P.R = f === 0 ? RH() : f === 1 ? B.rest(-1, add3(add3(P.axe.p, [-0.006, 0.019, 0.015]), [-0.03, 0, 0.005]), [0.66, -0.34, 0.66], [-0.1, 1, 0.4]) : G; P.R.pole = K(t, [[0, B.POLE(-1)], [3, [-0.8, -0.8, -0.5]], [6, [-0.9, -0.6, -0.2]], [7, [-0.9, -0.5, 0]], [16, [-1, -0.6, 0]]]);
  const dev = B.open(1, [0.222, 0.936, 0.214], [-0.66, -0.62, 0.05], [0.45, -0.3, 0.84], 'press'); P.L = B.blend(LH(), dev, smooth(0, 3, t), [0.05, 0.03, 0.06]); P.L.pole = mixv(B.POLE(1), [1, -0.3, -0.5], smooth(0, 3, t));
  P.turn = K(t, [[0, 0], [3, -5], [6, -9], [8, 9], [16, 8]]); P.twist = K(t, [[0, 0], [3, -6], [6, -15], [8, 15], [16, 10]]); P.lean = K(t, [[0, 1], [3, 0], [6, -1], [8, 6], [16, 4]]); P.head = { pitch: K(t, [[0, 5], [4, 2], [16, 3]]), yaw: K(t, [[0, 0], [3, 7], [6, 15], [8, -14], [16, -12]]), roll: 0 }; P.gust = K(t, [[0, 1.5], [6, 1.5], [8, 3.2], [16, 1]]); return P;
}

// ================================================================ 景：走廊。光線打到哪一面、那裡的瓷磚、每根燈管照過來多少
const CW = 1.9, CH = 4.3, EZ = -9, TYH = 2.84, TXX = CW - 0.11, HALF = 0.62, memo = {};
function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }
const line = (v, T, g, fp) => { const d = Math.abs(v / T - Math.round(v / T)) * T; return clamp(((g + fp) / 2 - d) / fp) * Math.min(1, g / fp) * smooth(T * 0.9, T * 0.35, fp) + (g / T) * smooth(T * 0.35, T * 0.9, fp); };
function lit(x, y, z, nx, ny, nz, on) { let s = 0; for (let i = 0; i < LZ.length; i++) for (const q of [1, 0]) { const p = on[i][q]; if (p <= 0) continue; for (let j = -1; j <= 1; j++) { const X = (q ? TXX : -TXX) - x, Y = TYH - y, Z = LZ[i] + j * HALF * 0.66 - z, r2 = X * X + Y * Y + Z * Z, c = (X * nx + Y * ny + Z * nz) / Math.sqrt(r2 + 0.01); s += p * (Math.max(0, c) + 0.16) / (0.45 + r2); } } return 1 - Math.exp(-s * 0.95); }
function wallA(y, u, seed, fp, fq) {      // 直的牆：一公尺二以下貼深一點的磚，中間一條黑線
  const row = Math.floor(y / 0.2), a = 0.8 + 0.09 * (n3(Math.floor(u / 0.2) * 3 + seed, row * 3 + 0.5, 2) - 0.5), lo = y < 1.2 ? 0.74 : 1, st = clamp((0.045 - Math.abs(y - 1.24)) / fq + 0.5), ft = clamp((0.14 - y) / fq + 0.5), g = Math.max(line(u, 0.2, 0.011, fp), line(y, 0.2, 0.011, fq)); return a * lo * (1 - 0.5 * g) * (1 - 0.72 * st) * (1 - 0.55 * ft);
}
function room(cam, on) { return once('room', [cam.p, cam.shift, on], () => {
  const L = new Float32Array(N), Z = new Float32Array(N).fill(1e9), wall = new Float32Array(N), D = cam.p[2], hh = cam.p[1];
  const hit = (ox, oy, oz, dx, dy, dz) => { const tx = dx ? ((dx > 0 ? CW : -CW) - ox) / dx : 1e9, ty = dy ? ((dy > 0 ? CH : 0) - oy) / dy : 1e9, tz = (EZ - oz) / dz; return tz < tx && tz < ty ? [tz, 2] : tx < ty ? [tx, 0] : [ty, 1]; };
  const see = (ox, oy, oz, dx, dy, dz, px, fine) => { const [t, k] = hit(ox, oy, oz, dx, dy, dz), x = ox + dx * t, y = oy + dy * t, z = oz + dz * t, w = Math.max(0.003, px * t); if (k === 2) return [lit(x, y, z, 0, 0, 1, on) * 0.62, t, 2, x, y, z]; if (k === 0) { const s = x > 0 ? -1 : 1; return [lit(x, y, z, s, 0, 0, on) * wallA(y, z, s * 7 + 9, w / Math.max(0.02, Math.abs(dx)), w), t, 0, x, y, z]; } if (y > 1) return [lit(x, y, z, 0, -1, 0, on) * 0.5, t, 1, x, y, z]; const g = Math.max(line(x, 0.38, 0.012, w), line(z + 0.1, 0.38, 0.012, w / Math.max(0.02, Math.abs(dy)))), n = n3(Math.floor(x / 0.38) * 3 + 20, Math.floor((z + 0.1) / 0.38) * 3 + 50, 5) - 0.5; return [lit(x, y, z, 0, 1, 0, on) * (0.56 + n * 0.07) * (1 - 0.5 * g), t, 3, x, y, z]; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let l = 0, e = 0, zz = 0; for (const o of [0.25, 0.75]) { const dx = (x + o - 320) / FOC, dy = -(y + 1 - o - 180 - cam.shift[1]) / FOC, q = see(0, hh, D, dx, dy, -1, 1 / FOC); let v = q[0]; zz = q[1];
      if (q[2] === 3) { const c = Math.abs(dy) / Math.hypot(dx, dy, 1), F = 0.05 + 0.55 * Math.pow(1 - c, 7), r = see(q[3], 0.001, q[5], dx, -dy, -1, 1 / FOC * 2.5); let s = r[0] * (r[2] === 2 ? 0.6 : 1); for (let i = 0; i < 6; i++) for (const m of [0, 1]) if (on[i][m]) { const tx = m ? TXX : -TXX, t2 = (tx - q[3]) / (dx || 1e-6), zq = q[5] - t2; if (t2 > 0) { const yq = -dy * t2, a = Math.exp(-Math.pow((yq - TYH) / 0.07, 2)) * smooth(HALF + 0.1, HALF - 0.05, Math.abs(zq - LZ[i])); s += a * 1.5 * on[i][m]; } } v = v * (1 - F * 0.5) + s * F; }
      if (q[2] === 2) e += q[0] / 2; l += v / 2; }
    const p = y * W + x; L[p] = l; Z[p] = zz * Math.hypot((x - 320) / FOC, (y - 180 - cam.shift[1]) / FOC, 1); wall[p] = e; }
  return { L, Z, wall }; }); }
// 盡頭那面牆上的東西：電梯、半圓的樓層指針、眼睛海報、兩個店徽（斜坡上的一顆圓石）。回傳多白；負的 = 自己發光
const DIAL = [0, 2.2, 0.8], EYE = [0, 3.57];
function endA(x, y, o) {
  const X = Math.abs(x), dx = x - DIAL[0], dy = y - DIAL[1], r = Math.hypot(dx, dy);
  // 海報：深色的底，一隻眼睛，往外射的線
  if (X < 1.34 && y > 3.08 && y < 4.1) {
    if (X > 1.29 || y < 3.125 || y > 4.055) return 0.9; const ex = x / 1.02, top = 0.4 * (1 - ex * ex), ey = y - EYE[1], q = ex * ex < 1 ? (ey > 0 ? ey / Math.max(0.001, top) : -ey / Math.max(0.001, top * 0.78)) : 9;
    if (q < 1) { if (ey > 0 && top - ey < 0.05 * (1 - 0.5 * ex * ex)) return 0.1; const ix = x - o.look[0], iy = ey - 0.02 - o.look[1], ir = Math.hypot(ix, iy); if (ir < 0.085) return Math.hypot(ix + 0.03, iy - 0.035) < 0.03 ? 1.25 : 0.04; if (ir < 0.265) { if (ir > 0.235) return 0.08; const a = Math.atan2(iy, ix); return 0.3 + 0.22 * Math.sin(a * 22) * smooth(0.1, 0.2, ir); } return 1.3; }
    const a = Math.atan2(ey * 1.5, x), ray = Math.abs(((a / TAU * 26 + 40.5) % 1) - 0.5) * 2; if (q < 1.16 || (X < 1.1 && ex * ex >= 1 && Math.abs(ey) < 0.02)) return 0.1; return ray > 0.62 && Math.hypot(x / 1.3, ey / 0.52) < 1.05 ? 0.42 : 0.1;
  }
  // 指針盤
  if (r < DIAL[2] && dy > -0.05) {
    if (r > DIAL[2] - 0.045 || dy < 0) return 0.95; const a = Math.atan2(dy, dx) / Math.PI, h = o.hand; const u = dx * Math.cos(h) + dy * Math.sin(h), v = Math.abs(-dx * Math.sin(h) + dy * Math.cos(h)); if (u > 0 && u < 0.66 && v < 0.032 * (1 - u / 0.7) + 0.008) return -1; const k = a * 10, n = Math.abs(k - Math.round(k)) * Math.PI / 10 * r, big = Math.round(k); if (big >= 1 && big <= 9 && r > 0.6 && r < 0.72 && n < 0.02) return 1; if (big >= 1 && big <= 9 && Math.hypot(n, r - 0.53) < 0.03) return 0.62; if (Math.abs(r - 0.42) < 0.008) return 0.35; return 0.13;
  }
  if (r < DIAL[2] + 0.07 && dy > -0.05) return 0.24;
  // 店徽
  { const px = X - 1.5, py = y - 1.98, pr = Math.hypot(px, py); if (pr < 0.25) { if (pr > 0.21) return 0.16; const sx = x > 0 ? px : -px, sl = -0.07 + sx * 0.5; if (py < sl && py > -0.13) return 0.12; if (Math.hypot(sx - 0.035, py - 0.055) < 0.068) return 0.12; return -0.8; } }
  // 電梯：石頭的框、兩扇拉絲的鋼門，門上是往上收的線
  if (X < 1.13 && y < 2.15) {
    if (X > 0.93 || y > 2.05) { const e = Math.min(1.13 - X, X > 0.93 ? X - 0.93 : 9, y > 2.05 && X < 0.93 ? y - 2.05 : 9); return e < 0.02 ? 0.12 : 0.4; } if (X < 0.014 || y < 0.03) return 0.06; const u = X / 0.93; if (Math.abs(u - 0.06) < 0.012 || Math.abs(u - 0.95) < 0.014 || Math.abs(y - 1.97) < 0.012 || Math.abs(y - 0.12) < 0.012) return 0.3; if (y > 1.97 || y < 0.12) return 0.58;
    const c = y - 0.5 - (1 - u) * 0.9; if (Math.abs(c) < 0.014 || Math.abs(c - 0.16) < 0.009 || Math.abs(c - 0.28) < 0.006) return 0.28; if (c > 0.28) { const g = Math.abs(((X / 0.116) % 1) - 0.5); return g > 0.4 ? 0.34 : 0.62 - g * 0.1; } return c < 0 ? 0.5 : 0.57;
  }
  return 2;
}
function endwall(out, cam, R, o) {
  const d = cam.p[2] - EZ, s = d / FOC; for (let y = 0; y < H; y++) { const Y0 = cam.p[1] - (y - 180 - cam.shift[1]) * s; if (Y0 < 0 || Y0 - s > CH) continue; for (let x = 0; x < W; x++) { const p = y * W + x; if (R.wall[p] <= 0 && o.lum <= 0) continue; const X0 = (x - 320) * s; if (Math.abs(X0) > CW + s) continue; let l = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const X = X0 + (i + 0.5) / 3 * s, Y = Y0 - (j + 0.5) / 3 * s; let a = endA(X, Y, o); if (a === 2) a = wallA(Y, X, 30, s, s) * 1.02; l += a < 0 ? -a * o.lum * 0.95 : a * R.wall[p] * 1.5; } if (R.wall[p] > 0) out.L[p] = l / 9; } }
}
// 一條亮線（燈管、電弧）：世界座標的兩點，r = 多粗（公尺），比 z 近的東西擋得住
function rod(out, cam, a, b, r, l, min) { const p = project(cam, a), q = project(cam, b), n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) * 2) + 1; for (let i = 0; i <= n; i++) { const u = i / n, x = mix(p[0], q[0], u), y = mix(p[1], q[1], u), z = mix(p[2], q[2], u), R = Math.max(min || 0.5, r * FOC / z); for (let Y = Math.floor(y - R); Y <= y + R; Y++) for (let X = Math.floor(x - R); X <= x + R; X++) { if (X < 0 || Y < 0 || X >= W || Y >= H || Math.hypot(X + 0.5 - x, Y + 0.5 - y) > R) continue; const k = Y * W + X; if (out.Z[k] < z - 0.05) continue; out.L[k] = l; } } }
function tubes(out, cam, on) { for (let i = 0; i < 6; i++) for (const s of [1, 0]) { const X = s ? TXX : -TXX, z1 = Math.min(LZ[i] + HALF, cam.p[2] - 1.5), z0 = LZ[i] - HALF; if (z1 < z0 + 0.1) continue; const v = on[i][s]; rod(out, cam, [X * 1.03, TYH + 0.045, z0 - 0.05], [X * 1.03, TYH + 0.045, z1 + 0.05], 0.05, 0.1 + 0.16 * v); rod(out, cam, [X, TYH, z0], [X, TYH, z1], 0.026, v > 0 ? 0.55 + 0.45 * v : 0.2, 0.8); if (v > 0.3) for (const z of [z0, LZ[i], z1]) { const q = project(cam, [X, TYH, z]); glow(out, q[0], q[1], 0.5 * q[3], 0.1 * v, 0); } } }

// ================================================================ 她身上的光：前面、後面各有幾盞亮著
function lightOf(z, on, o) {
  let back = 0, front = 0; LZ.forEach((L, i) => { const v = (on[i][0] + on[i][1]) / 2, r = L - z; back += v * smooth(0.9, -0.5, r) / (1 + r * r * 0.1); front += v * smooth(-1.5, 0.5, r) / (1 + Math.max(0, r - 1) * 0.35 + r * r * 0.03); });
  return { ss: o.ss || 1, key: { d: [-0.45, 0.42, 0.9], i: 0.03 + 0.5 * Math.min(1.35, front), soft: 14 }, fill: { d: [0.45, -0.1, 0.9], i: 0.03 + 0.36 * Math.min(1.35, front) }, rim: { d: [0.15, 0.55, -0.8], i: (0.5 + 2.2 * Math.min(1.5, back)) * (1 - 0.6 * Math.min(1, front)) }, amb: 0.07 + 0.11 * Math.min(1.5, front) + 0.16 * Math.min(1, back), far: 40 };
}
// 電弧：一條一直折的線
function bolt(out, cam, a, b, seed, r, l, amp) { const R = rng(seed), n = 7; let p = a; for (let i = 1; i <= n; i++) { const u = i / n, k = Math.sin(u * Math.PI) * amp, q = i === n ? b : add3(lerp3(a, b, u), [(R() - 0.5) * k, (R() - 0.5) * k, (R() - 0.5) * k * 0.4]); rod(out, cam, p, q, r, l, 0.6); p = q; } }
// 人物的明暗收成一階一階（網點只留在兩階交接的地方）：臉才不會被網點蓋成一片雜點
const flat = (l) => { const v = l * 11, i = Math.floor(v); return (i + smooth(0.22, 0.78, v - i) * 0.999) / 11; };
// 一兩點孤零零的亮點、白紗下緣一條細細的亮線（布的邊緣剛好對到背光）拿掉；y0～y1 = 下巴到腰，手附近不動
function specks(F, y0, y1, hands) { const b = Float32Array.from(F.L); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x, v = b[p]; if (v < 0.28 || !F.M[p]) continue; if (hands.some((h) => Math.hypot(x - h[0], y - h[1]) < h[2])) continue; if (y > y0 && y < y1 && !F.A[p]) { const u = b[p - 2 * W], d = F.M[p + 2 * W] ? b[p + 2 * W] : 0.1; if (u < v * 0.5 && d < v * 0.5) { F.L[p] = Math.max(u, d); continue; } } let n = 0, s = 0; for (const d of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) { if (F.M[p + d] && b[p + d] > v * 0.55) n++; s += F.M[p + d] ? b[p + d] : 0.1; } if (n < 3) F.L[p] = Math.min(v, s / 8); } }
function draw(seg, f, o) {
  o = o || {}; const P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), cam = o.cam || camAt(seg, f), on = lampsAt(seg, f), out = E.frame(), R = room(cam, on), total = on.reduce((s, v) => s + v[0] + v[1], 0) / 12;
  out.L.set(R.L); out.Z.set(R.Z); const tick = Math.PI * (seg === 'in' ? K(f, [[3, 0.84], [13, 0.3], [99, 0.3]]) : seg === 'stay' ? { 9: 0.26, 10: 0.19, 26: 0.24, 27: 0.31 }[f] || (f > 10 && f < 26 ? 0.2 : 0.3) : 0.3);      // 登場：電梯剛停下來；停留：指針走一格，再走回來
  // 瞳孔：登場時往下看著她走近；停留時慢慢往左、往右再回來；出戰時看著鏡頭
  const look = seg === 'stay' ? [0.3 * Math.sin((f - f % 2) / 32 * TAU) * (0.75 + 0.25 * Math.cos((f - f % 2) / 32 * TAU)), -0.03] : [0, -0.03]; endwall(out, cam, R, { hand: tick, look, lum: on[0][0] > 0 ? 0.35 + 0.65 * on[0][0] : 0 }); tubes(out, cam, on);
  // 她
  const S = B.body(P), I = S.info, L = lightOf(P.root[2], on, o), arc = seg === 'out' ? [0, 0, 0, 0.25, 1, 0.85, 0.12, 0, 0][f] || 0 : 0, dark = seg === 'out' && f > SWING;
  if (arc) { L.fill = { d: [0.28, -0.5, 0.82], i: 0.13 + arc * 1.35 }; L.key.i = Math.max(0.05, L.key.i * 1); L.amb += arc * 0.05; L.rim.i = Math.max(L.rim.i, 0.5); } if (dark) { L.key.i = 0.9; L.amb = 0.2; }      // 全黑以後只算斧柄的明暗
  const her = E.frame();
  // 地上：倒影和腳下的影子
  const mir = E.frame(), mc = { p: [cam.p[0], -cam.p[1], cam.p[2]], look: [cam.look[0], -cam.look[1], 0], fov: cam.fov, shift: [0, -cam.shift[1]] }, fy = Math.floor(project(cam, [0, 0, P.root[2] - 0.45])[1]); if (fy < H && !dark) E.render(S, mc, Object.assign({}, L, { ss: 1, only: [120, 0, 520, H - fy] }), mir);
  if (!dark) for (let y = Math.max(0, fy - 2); y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, dy = (y + 0.5 - 180 - cam.shift[1]) / FOC; if (dy <= 0) continue; const t = cam.p[1] / dy, X = (x + 0.5 - 320) / FOC * t, Zw = cam.p[2] - t; if (Math.abs(X) > CW || Zw < EZ) continue; const hx = X - P.root[0], hz = Zw - P.root[2] - 0.03, s = Math.exp(-(hx * hx / 0.17 + hz * hz / 0.12)), s2 = Math.exp(-(hx * hx / 0.5 + hz * hz / 0.4)); out.L[p] *= 1 - 0.62 * s - 0.2 * s2; const q = (H - 1 - y) * W + x, m = mir.M[q] / 255; if (m > 0 && mir.Z[q] > t * 0.98) { const k = 0.42 * m; out.L[p] = mix(out.L[p], mir.L[q] * 0.75, k); if (mir.A[q] > B.RED * 0.5) out.L[p] = mix(out.L[p], 0.06, 0.5); } }
  if (dark) S.q = S.q.slice(I.axeQ[0], I.axeQ[0] + 2); E.render(S, cam, L, her); specks(her, Math.round(project(cam, add3(I.head.t, [0, -0.2, 0]))[1]), Math.round(project(cam, [0, 1.05, P.root[2]])[1]), I.hands.map((h) => { const q = project(cam, h.t); return [q[0], q[1], 0.12 * q[3]]; }));
  for (let p = 0; p < N; p++) { const m = her.M[p] / 255; if (m <= 0) continue; const a1 = her.A[p] / B.RED, red = a1 > 0.5; if (dark) { out.L[p] = 0; } else { out.L[p] = mix(out.L[p], flat(Math.min(her.L[p], 1)), m); out.Z[p] = her.Z[p]; } if (red) { out.A[p] = Math.min(0.72, 0.3 + her.L[p] * 0.6) * (dark ? [0.95, 0.9, 0.8, 0.7, 0.6, 0.6, 0.6, 0.6][f - SWING - 1] : Math.max(0.8, Math.min(1, total * 1.5 + arc))); out.L[p] = Math.min(out.L[p], 0.1); } }
  if (dark) for (let p = 0; p < N; p++) out.L[p] = 0;
  // 斧頭拖過地面的火花
  if (seg === 'in' && f >= GO && f < STOP + 1) { const r = rng(f * 31 + 5), low = I.blade.reduce((s, q) => (q[1] < s[1] ? q : s)); const n = f % 4 === 1 || f % 4 === 2 ? 11 : 5; for (let i = 0; i < n; i++) { const v = 0.05 + r() * 0.2, an = Math.PI * (0.55 + r() * 0.6), q = add3(low, [Math.cos(an) * v, 0.01 + Math.abs(Math.sin(an)) * v * 0.6 * r(), -v * 0.6]), w = add3(q, [Math.cos(an) * 0.03, 0.008, -0.02]); rod(out, cam, q, w, 0.002, 0.8 + 0.2 * r(), 0.5); } const c = project(cam, low); glow(out, c[0], c[1], 0.1 * c[3], 0.22, 0); }
  if (arc > 0.2) { const [d1, d2] = I.device, H1 = I.hands[1].p([-0.02, 0.05, 0]), up = add3(I.head.t, [0.16, -0.12, 0.12]); bolt(out, cam, d1, d2, f * 7 + 1, 0.003, 1, 0.05); if (arc > 0.5) { const s = f * 13; bolt(out, cam, d1, add3(d1, [0.1, 0.36, 0.14]), s + 2, 0.0028, 1, 0.1); bolt(out, cam, d2, add3(d2, [-0.09, 0.4, 0.16]), s + 3, 0.0028, 1, 0.12); bolt(out, cam, add3(d2, [-0.05, 0.1, 0.06]), add3(d2, [-0.24, 0.12, 0.16]), s + 4, 0.002, 0.9, 0.1); bolt(out, cam, d1, add3(d1, [0.2, -0.08, 0.12]), s + 5, 0.002, 0.9, 0.1); } const c = project(cam, lerp3(d1, d2, 0.5)); glow(out, c[0], c[1], 0.55 * c[3], 0.3 * arc, 0); glow(out, c[0], c[1], 0.1 * c[3], 0.6 * arc, 0); }
  if (seg === 'out' && f === SWING) { smear(out, [120, 26], [512, 22], [546, 322], 0, 0.98, 1.4, 12, 40); smear(out, [150, 60], [470, 60], [505, 288], 0.1, 0.96, 0.8, 4, 12); }      // 斧刃從左上劈到右下
  if (seg === 'in' && f >= SET && f < SET + 4) { const q = project(cam, [0, 0.02, P.root[2] + 0.36]), t = (f - SET + 0.5) / 4; puff(out, q[0], q[1], (0.14 + t * 0.22) * q[3], (0.03 + t * 0.03) * q[3], (1 - t) * 0.35, 3 + t, 0.5); }
  return finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.78);
}
module.exports = { id: 'damagecontrol', RAMP, KEY, SEG, FX: '', draw, pose: { in: poseIn, stay: poseStay, out: poseOut }, cam: camAt };
