'use strict';
/*
 * 選角動畫：聖誕魔人（血紅）
 *   登場 56 格：深夜的屋子，窗外下著雪，屋裡一棵聖誕樹。彩燈一顆一顆熄掉；最後一顆閃了一下，再亮起來的時候，他已經站在樹旁
 *   停留 32 格（頭尾接得起來）：呼吸、舌頭晃、麻袋裡的東西頂一下，地上的禮物盒偶爾自己動一下；窗外的雪慢慢飄
 *   出戰 15 格：他抬起頭，最後一顆燈也熄了，只剩兩隻眼睛，朝鏡頭靠過來，收黑
 * 雪只在窗戶裡，不用 FX。彩燈全部是代表色的明暗。
 */
const E = require('./engine.js'), body = require('./yulefiend-body.js'), { glow, finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project, lerp3, add3, norm3, Scene, T, Layer, tex } = E;
const RAMP = ['#060405', '#0e090b', '#181114', '#251b1f', '#34272c', '#47373d', '#5e4c52', '#78656b', '#968388', '#b5a4a8', '#d4c8ca', '#f2eced'], KEY = ['#5c0a12', '#ad1420', '#f0343a', '#ff9a8c', '#fff0ea'];
const SEG = { in: 56, stay: 32, out: 15 }, TAU = Math.PI * 2, LAST = 38, SHOW = 41, DARK = 6;      // 第幾格最後一顆閃掉、第幾格再亮起來（他已經在了）、出戰第幾格全暗
function camAt(t) { const k = step(t, 52); return { p: [0.02, mix(1.5, 1.42, k), mix(7.9, 6.5, k)], look: [0.02, mix(1.42, 1.56, k), 0], fov: 28 }; }
const ZW = -1.7, WIN = { x: -0.12, y: 1.98, w: 0.98, h: 0.92 }, TREE = [1.28, 0, -0.75], MOON = norm3([-0.16, 0.62, -0.9]), FX0 = -0.26;

// ================================================================ 聖誕樹：一層一層的枝條和針葉，先畫成一張（1 公尺 = PPU 個像素），多亮照離亮著的燈多近再算
const PPU = 170, TW = 420, TH = 520, TX = TW / 2, TY = TH - 14; let tree = null; const BULB = [];
function plant() {
  const L = new Layer(TW, TH), r = rng(93), H0 = 2.72, rad = (y) => 0.86 * Math.pow(clamp((H0 - y) / (H0 - 0.3)), 0.86) + 0.02; L.line(TX, TY, TX, TY - 0.5 * PPU, 8, 7, 0.2);
  for (let i = 0; i < 16; i++) {      // 從下往上、從後面往前面疊
    const y = 0.42 + i * 0.146, R = rad(y) * (0.94 + r() * 0.14), n = 15; for (let j = 0; j < n; j++) { const a = ((j + 0.5 * (i & 1)) / n) * Math.PI * 1.5 - Math.PI * 0.75, ord = Math.abs(((j * 7) % n)); const b = (((ord + 0.5 * (i & 1)) / n) - 0.5) * Math.PI * 1.6, x = Math.sin(b), z = Math.cos(b), len = R * (0.9 + r() * 0.2), x0 = TX, y0 = TY - (y + 0.17) * PPU, x1 = TX + x * len * PPU, y1 = TY - (y - 0.1 - 0.06 * r()) * PPU + z * 10; const lum = 0.14 + 0.13 * clamp(z) + 0.06 * (r() - 0.5) - 0.0 * a; const S = 12; let px = x0, py = y0; for (let q = 1; q <= S; q++) { const k = q / S, qx = mix(x0, x1, k), qy = mix(y0, y1, k) + Math.sin(k * Math.PI) * -5 + k * k * 7; if (k > 0.3) for (let m = 0; m < 5; m++) { const t = r() * TAU, l = (6 + r() * 7) * (1.1 - k * 0.45); L.line(qx, qy, qx + Math.cos(t) * l * 0.8 + x * 4, qy + Math.abs(Math.sin(t)) * l * 0.62 + 1.5, 0.95, 0.35, lum * (0.82 + r() * 0.55) + k * 0.05); } px = qx; py = qy; } }
  }
  for (let m = 0; m < 16; m++) { const t = -Math.PI / 2 + (r() - 0.5) * 1.6; L.line(TX, TY - 2.62 * PPU, TX + Math.cos(t) * 12, TY - 2.62 * PPU + Math.sin(t) * 22, 1.2, 0.4, 0.2); }
  // 纏在樹上的燈：繞著往下的一條線，看得到前面這一半
  for (let i = 0; i < 40; i++) { const t = i / 39, y = 2.45 - t * 2.0, a = t * TAU * 5.4 + 0.5, z = Math.cos(a), x = Math.sin(a) * rad(y) * 0.98; if (z < -0.12) continue; BULB.push({ at: [TREE[0] + x, y - 0.07, TREE[2] + z * rad(y) * 0.5], s: 0.8 + 0.4 * ((i * 7) % 5) / 5 }); }
  // 窗戶上面垂著的一串
  for (let i = 0; i < 9; i++) { const u = i / 8, x = mix(-1.24, 0.94, u), y = 2.93 - 0.2 * Math.sin(((u * 2) % 1) * Math.PI) + (u > 0.5 ? 0.02 : 0); BULB.push({ at: [x, y, ZW + 0.4], s: 1, swag: 1 }); }
  // 哪一顆第幾格熄：越來越快；最後一顆是他旁邊、樹左邊中間那顆
  const keep = BULB.reduce((b, q, i) => { const c = project(camAt(56), q.at); const d = Math.hypot(c[0] - 392, c[1] - 158); return !q.swag && d < b[1] ? [i, d] : b; }, [0, 1e9])[0], ord = BULB.map((q, i) => i).filter((i) => i !== keep).sort((a, b) => (BULB[b].at[0] - BULB[a].at[0]) * 0.55 + (((b * 31) % 17) - ((a * 31) % 17)) * 0.055);
  ord.forEach((i, j) => { BULB[i].off = Math.round(9 + 26.5 * Math.pow(j / (ord.length - 1), 0.72)); }); BULB[keep].off = 999; BULB[keep].last = true; return L;
}
// 第 i 顆燈現在多亮。熄掉之前會閃一下
function litOf(b, seg, f) {
  if (seg === 'in') { if (b.last) return f < LAST ? 1 : f === LAST ? 0.4 : f < SHOW ? 0 : f === SHOW ? 0.55 : f === SHOW + 1 ? 0.3 : 1; return f < b.off - 2 ? 1 : f === b.off - 2 ? 0.45 : f === b.off - 1 ? 0.9 : 0; }
  if (!b.last) return 0; if (seg === 'stay') return 0.92 + 0.08 * Math.cos((f & ~1) / SEG.stay * TAU * 2); return f < 3 ? 1 : f < DARK ? [0.5, 0.95, 0.3][f - 3] : 0;
}

// ================================================================ 屋子：地板、牆、窗框、窗簾、禮物盒
const wood = (x, y, z) => { const g = n3(x * 7, y * 40, z * 7), h = n3(x * 30, y * 6, z * 30); tex(g * 0.4 + h * 0.06, 0.78 + g * 0.26 + h * 0.03); };
const wrap = (kind) => (x, y, z, q) => { const X = q.x + q.w, Z = q.z + q.w, r = Math.abs(x) < 0.028 || Math.abs(z) < 0.028 ? 1 : 0, p = kind === 1 ? (((x + z) * 9 + 40) % 1 < 0.5 ? 0.25 : 0) : kind === 2 ? (Math.hypot(((x * 11 + 40) % 1) - 0.5, ((y * 11 + 40) % 1) - 0.5) < 0.24 ? 0.5 : 0) : (Math.abs((((y * 8 + x * 2) % 1) + 1) % 1 - 0.5) < 0.12 ? 0.3 : 0); tex(r * 1.2 + n3(x * 40, y * 40, z * 40) * 0.2, r ? 2.1 : 0.72 + p); };
function gift(S, f, r, kind, lift) { const M = S.mat({ a: 0.2, s: 0.25, p: 10, b: 0.008, tex: wrap(kind) }), RB = S.mat({ a: 0.3, s: 0.35, p: 9 }); S.group(0); S.box(f.at([0, r[1], 0]), r, 0.012, M); const lid = f.at([0, r[1] * 2 + 0.02 + (lift || 0), 0], (lift || 0) * 160, 0, (lift || 0) * -120); S.box(lid, [r[0] + 0.014, 0.034, r[2] + 0.014], 0.012, M); S.group(0.01); for (const s of [1, -1]) { S.ell(lid.at([s * 0.055, 0.07, 0], 0, 0, s * -32), [0.062, 0.03, 0.03], RB); S.cone(lid.p([0, 0.045, 0]), lid.p([s * 0.09, 0.03, 0.06]), 0.016, 0.01, RB); } S.ell(lid.at([0, 0.055, 0]), [0.024, 0.024, 0.024], RB); }
const JUMP = { at: [0.5, 0, 0.95], r: [0.17, 0.13, 0.17] };
function room() {
  const S = new Scene(), FR = S.mat({ a: 0.3, s: 0.15, p: 8, b: 0.01, tex: wood }), WL = S.mat({ a: 0.2, b: 0.006, tex: (x, y, z) => { const st = Math.abs((((x * 5.5) % 1) + 1) % 1 - 0.5) < 0.24 ? 0.16 : 0, g = fbm(x * 2, y * 2, 3), m = Math.abs((((x * 5.5) % 1) + 1) % 1 - 0.5) < 0.05 && Math.abs((((y * 5) % 1) + 1) % 1 - 0.5) < 0.18 ? 0.1 : 0; tex(st + m * 0.5, 0.72 + st + g * 0.3 + m); } }), CU = S.mat({ a: 0.17, b: 0.01, tex: (x, y, z) => { const g = n3(x * 60, y * 60, z * 60); tex(g * 0.3, 0.8 + g * 0.25); } });
  const { x, y, w, h } = WIN, z = ZW; S.group(0);
  for (const [cx, cy, a, b] of [[x - w - 3.1, y, 3.0, 2.4], [x + w + 3.1, y, 3.0, 2.4], [x, y + h + 1.1, w + 0.1, 1.0], [x, (y - h) / 2 - 0.05, w + 0.1, (y - h) / 2 + 0.05]]) S.box(new T(null, [cx, cy, z]), [a, b, 0.06], 0.005, WL);
  for (const s of [1, -1]) S.box(new T(null, [x + s * (w + 0.05), y, z + 0.07]), [0.075, h + 0.12, 0.06], 0.015, FR); for (const s of [1, -1]) S.box(new T(null, [x, y + s * (h + 0.05), z + 0.07]), [w + 0.12, 0.07, 0.06], 0.015, FR); S.box(new T(null, [x, y - h - 0.06, z + 0.17]), [w + 0.24, 0.035, 0.17], 0.012, FR);
  S.box(new T(null, [x, y, z + 0.04]), [0.028, h, 0.035], 0.008, FR); for (const s of [1, -1]) S.box(new T(null, [x + s * w / 2, y, z + 0.03]), [0.015, h, 0.025], 0.006, FR); for (const k of [-0.34, 0.33]) S.box(new T(null, [x, y + h * k * 1, z + 0.035]), [w, 0.018, 0.03], 0.006, FR);
  S.box(new T(null, [0, 0.42, z + 0.05]), [7, 0.42, 0.035], 0.01, FR); S.box(new T(null, [0, 0.87, z + 0.09]), [7, 0.035, 0.06], 0.012, FR); for (let i = -8; i <= 8; i++) S.box(new T(null, [i * 0.62 + 0.2, 0.44, z + 0.095]), [0.22, 0.3, 0.012], 0.01, FR);
  for (const s of [1, -1]) S.sdf(new T(null, [x + s * (w + 0.34), 1.55, z + 0.26]), (X, Y, Z) => { const v = (1.55 - Y) / 3.1, wd = 0.34 + 0.06 * v - 0.12 * Math.exp(-Math.pow((Y + 0.25) / 0.3, 2)), zc = 0.05 * Math.sin(X * 34 + Math.sin(Y * 1.6) * 1.3 + (s > 0 ? 1 : 0)) + 0.02 * Math.sin(X * 71 + Y); return Math.max(Math.abs(Z - zc) - 0.02, Math.abs(X + s * 0.1 * Math.exp(-Math.pow((Y + 0.25) / 0.3, 2))) - wd, Math.abs(Y) - 1.52); }, 1.75, CU, 0.45);
  S.cone([x - w - 0.75, 3.12, z + 0.26], [x + w + 0.75, 3.12, z + 0.26], 0.03, 0.03, FR);
  for (const [gx, gz, r, k, a] of [[1.0, 0.28, [0.22, 0.17, 0.2], 1, 14], [1.42, 0.05, [0.26, 0.24, 0.22], 2, -10], [0.93, -0.22, [0.17, 0.27, 0.17], 3, 24], [1.78, 0.2, [0.2, 0.13, 0.24], 1, 30]]) gift(S, new T(null, [gx, 0, gz]).at([0, 0, 0], 0, a, 0), r, k); gift(S, new T(null, [1.02, 0.42, 0.26]).at([0, 0, 0], 0, 38, 0), [0.12, 0.08, 0.12], 2);
  return S;
}
const boards = (x, z) => { const i = Math.floor(x / 0.19), q = x / 0.19 - i, e = Math.min(q, 1 - q) * 0.19, c = ((z + n3(i * 3.7, 1, 1) * 9) / 1.7) % 1, e2 = Math.min(Math.abs(c), Math.abs(1 - Math.abs(c))) * 1.7; return -0.014 * smooth(0.01, 0.002, Math.min(e, e2)) + (n3(i * 2.3, 5, 2) - 0.5) * 0.006 + (n3(x * 60, 2, z * 4) - 0.5) * 0.002; };
const MOONLIT = { key: { d: MOON, i: 0.9, soft: 10 }, fill: { d: [0.1, 0.3, 1], i: 0.85 }, amb: 0.6, ground: boards, gmat: 0.34, gkey: 0, gamb: 0.8, far: 20 }, BULBLIT = { key: { d: [0.5, 0.5, 0.7], i: 0.5, soft: 5 }, amb: 0.28, ground: boards, gmat: 0.36, gkey: 0.7, gamb: 1, far: 20 };
let base = null; const cache = new Map();
function stageAt(cam, ss) {
  const key = cam.p.join() + ss; if (cache.has(key)) return cache.get(key); base = base || room(); tree = tree || plant(); const a = E.frame(), b = E.frame(), sh = new Float32Array(N); E.render(base, cam, Object.assign({}, MOONLIT, { ss }), a); E.render(base, cam, Object.assign({}, BULBLIT, { ss }), b);
  // 月光從窗戶照進來，落在地板上的一格一格
  const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (a.Z[p] > 1e8 || a.M[p] > 127) continue; const A = (x + 0.5 - W / 2) / foc, B = -(y + 0.5 - H / 2) / foc, d = [0, 1, 2].map((i) => f[i] + r[i] * A + u[i] * B), t = -cam.p[1] / d[1], X = cam.p[0] + d[0] * t, Z = cam.p[2] + d[2] * t, k = (ZW - Z) / MOON[2], wx = X + MOON[0] * k - WIN.x, wy = MOON[1] * k - WIN.y, soft = 0.03 + Math.max(0, k) * 0.012; const e = Math.min(WIN.w - Math.abs(wx), WIN.h - Math.abs(wy)), bar = Math.min(Math.abs(wx) - 0.028, Math.abs(Math.abs(wx) - WIN.w / 2) - 0.015, Math.abs(wy + 0.34 * WIN.h) - 0.018, Math.abs(wy - 0.33 * WIN.h) - 0.018); sh[p] = smooth(-soft, soft, e) * mix(0.25, 1, smooth(-soft, soft, bar)); }
  const tr = E.frame(); tr.Z.set(a.Z); tr.L.fill(-1); const g = project(cam, TREE); const al = new Float32Array(N), am = new Float32Array(N); { const s = PPU / g[3]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (a.Z[p] < g[2] - 0.15) continue; let l = 0, c = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const X = Math.floor(TX + (x + (i + 0.5) / 3 - g[0]) * s), Y = Math.floor(TY + (y + (j + 0.5) / 3 - g[1]) * s); if (X < 0 || Y < 0 || X >= TW || Y >= TH) continue; const q = Y * TW + X; l += tree.l[q] * tree.a[q]; c += tree.a[q]; } if (c > 0) { al[p] = l / c; am[p] = c / 9; } } }
  const v = { a, b, sh, al, am, tz: g[2] }; if (cache.size > 2) cache.clear(); cache.set(key, v); return v;
}
// 窗外：雪光、遠遠的一排樹、慢慢飄的雪（一輪整數趟，接得起來）
const FLAKE = []; { const r = rng(61); for (let i = 0; i < 26; i++) FLAKE.push({ x: r(), y: r(), n: r() < 0.6 ? 1 : 2, w: r() * 6.28, s: r() < 0.3 ? 2 : 1 }); }

// ================================================================ 他
const REST = { root: [FX0, 0, 0.1], yaw: 6, lean: 11, twist: -3, sway: -1.5, breath: 0, head: { pitch: 6, yaw: 6, roll: -5 }, eye: 0.42, jaw: 0.12, tongue: 0.95, lick: 0, wind: 0, rod: { p: [-0.6, 1.14, 0.26], d: [-0.47, 0.7, 0.54], bend: 0 }, left: [0.4, 1.84, 0.34] };
const copy = (o) => JSON.parse(JSON.stringify(o)), LUMP = (u) => [[0.3, 0.12 + 0.05 * Math.sin(u), 0.17 + 0.035 * Math.sin(u + 1)], [0.12, -0.34, 0.18 + 0.03 * Math.sin(u * 2 + 2)], [0.36, -0.22 + 0.04 * Math.cos(u), 0.13 + 0.04 * Math.max(0, Math.sin(u * 2))]];
function poseStay(f) { const P = copy(REST), a = f / SEG.stay * TAU, b = 0.5 - 0.5 * Math.cos(a); P.breath = b; P.wind = f / SEG.stay; P.lump = LUMP(a); P.head.pitch += -b * 2.5; P.head.roll += Math.sin(a) * 2; P.lick = Math.sin(a) * 0.6; P.jaw = 0.12 + b * 0.1; P.rod.bend = Math.sin(a) * 0.12; P.eye = 0.4 + b * 0.12; return P; }
function poseOut(f) {      // 慢慢抬起頭、咧開嘴；全暗以後往鏡頭靠過來
  const P = copy(REST), k = smooth(0, 5, f), c = f >= DARK + 1 ? smooth(DARK + 1, 12, f) : 0; P.lump = LUMP(0); P.wind = f / SEG.stay; P.head = { pitch: mix(6, -9, k), yaw: mix(6, -5, k), roll: mix(-5, 8, k) - c * 6 }; P.jaw = mix(0.12, 0.7, k); P.tongue = mix(0.95, 0.5, k); P.lean = mix(11, 6, k) + c * 10; P.twist = mix(-3, 0, k); P.eye = mix(0.4, 1, smooth(1, DARK, f)); P.root = [mix(FX0, 0.0, c), -0.62 * c, 0.1 + c * 3.5]; /* 彎下腰，眼睛一直對著鏡頭 */ P.rod.p = [mix(-0.6, -0.68, k), mix(1.14, 1.42, k), mix(0.26, 0.32, k)]; P.breath = k; return P;
}

function draw(seg, f, o) {
  o = o || {}; const ss = o.ss || 1, t = seg === 'in' ? f : SEG.in, cam = camAt(t), B = stageAt(cam, ss), out = E.frame(), here = seg !== 'in' || f >= SHOW, black = seg === 'out' && f >= DARK;
  const loop = seg === 'in' ? ((f - SEG.in) / SEG.stay % 1 + 1) % 1 : f / SEG.stay, P = seg === 'out' ? poseOut(f) : poseStay((((seg === 'stay' ? f : f - SEG.in) % 32 + 32) % 32) & ~1), lit = BULB.map((b) => litOf(b, seg, f)), sum = BULB.reduce((a, b) => a + (seg === 'in' ? litOf(b, seg, Math.min(f, LAST - 2) & ~3) : 0), 0), pow = Math.pow(sum / BULB.length, 0.75);      // 整間屋子的亮度跟鏡頭一起、半秒才變一次（不然每熄一顆，整張圖都要重存）
  if (black) {      // 只剩兩隻眼睛
    const S = body(P), k = f - DARK; for (const e of S.info.eyes) { const q = project(cam, e), r = Math.max(2.2, 0.024 * q[3]); eye(out, q[0], q[1], r, 1, P.head.roll); glow(out, q[0], q[1], r * 3.4, 0, 0.2); }
    if (k < 1) for (let p = 0; p < N; p++) out.L[p] = 0.0; return finish(out, fadeOut(f, SEG.out), 0.8);
  }
  // 窗外
  const wa = project(cam, [WIN.x - WIN.w, WIN.y + WIN.h, ZW]), wb = project(cam, [WIN.x + WIN.w, WIN.y - WIN.h, ZW]), ww = wb[0] - wa[0], wh = wb[1] - wa[1], dim = seg === 'in' && f >= LAST && f < SHOW ? [0.72, 0.5, 0.5][f - LAST] : 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; let l; if (B.a.Z[p] > 1e8) { const u = (x - wa[0]) / ww, v = (y - wa[1]) / wh, c = fbm(u * 3 + 1, v * 2.4, 4), tr = 0.72 + 0.1 * fbm(u * 7, 1, 2) - 0.13 * Math.pow(Math.abs(Math.sin(u * 23 + Math.sin(u * 9) * 2)), 3) - 0.05 * Math.abs(Math.sin(u * 61)); l = 0.47 + 0.2 * Math.exp(-Math.pow((u - 0.52) / 0.42, 2) - Math.pow((v - 0.42) / 0.5, 2)) + (c - 0.5) * 0.12; if (v > tr) l = v > 0.86 + 0.03 * fbm(u * 5, 2, 2) ? 0.52 : 0.27; const fr = smooth(0.2, 0.02, Math.min(u % 0.5, 0.5 - u % 0.5) * 2 + (1 - v) * 0.4 + fbm(u * 16, v * 16, 1) * 0.12); l = mix(l, 0.62, fr * 0.6); l *= dim; }
    else { l = B.a.L[p] * dim + B.b.L[p] * pow * 0.95 + B.sh[p] * 0.27 * dim; if (B.am[p] > 0) l = mix(l, B.al[p] * (0.62 + 0.45 * pow), B.am[p]); }
    out.L[p] = l; out.Z[p] = B.am[p] > 0.5 ? B.tz : B.a.Z[p];
  }
  for (const s of FLAKE) { const v = (s.y + loop * s.n) % 1, x = Math.round(wa[0] + (s.x + 0.03 * Math.sin(v * 9 + s.w)) * ww), y = Math.round(wa[1] + v * wh); for (let j = 0; j < s.s; j++) for (let i = 0; i < s.s; i++) { const p = (y + j) * W + x + i; if (x + i >= 0 && x + i < W && y + j >= 0 && y + j < H && B.a.Z[p] > 1e8) out.L[p] = 0.92 * dim; } }
  // 燈照亮旁邊的枝條和牆（很多顆疊在一起也不會一片白）
  const add = new Float32Array(N); BULB.forEach((b, i) => { if (lit[i] <= 0) return; const q = project(cam, b.at), R = 0.34 * q[3]; for (let y = Math.max(0, Math.floor(q[1] - R)); y < Math.min(H, q[1] + R); y++) for (let x = Math.max(0, Math.floor(q[0] - R)); x < Math.min(W, q[0] + R); x++) { const p = y * W + x, d = ((x - q[0]) ** 2 + (y - q[1]) ** 2) / (R * R); if (d < 1 && B.a.Z[p] < 1e8) add[p] += (1 - d) * (1 - d) * lit[i] * (b.last ? 1.5 : 1); } }); for (let p = 0; p < N; p++) if (add[p] > 0) out.L[p] += (1 - Math.exp(-add[p] * 1.1)) * (B.am[p] > 0 ? 0.02 + B.al[p] * 1.15 : 0.03 + B.b.L[p] * 0.8);
  // 自己會動的禮物盒（和他一起算，影子才會跟著動）
  const S = here ? body(P) : new Scene(); if (!here) S.root = [0, 0, 0]; const jt = seg === 'stay' ? f : -1, hop = jt === 9 ? 1 : jt === 10 ? 0.4 : jt === 11 ? 0.9 : jt === 23 ? 0.7 : jt === 24 ? 0.25 : 0, tw = jt === 9 ? -4 : jt === 10 ? 3 : jt === 11 ? 5 : jt === 23 ? 4 : jt === 24 ? -2 : 0;
  gift(S, new T(null, JUMP.at).at([0, hop * 0.03, 0], 0, -18 + tw * 1.5, tw), JUMP.r, 2, hop * 0.05);
  const ref = BULB.find((b) => b.last), lk = lit[BULB.indexOf(ref)], him = E.frame(), plain = E.frame(), bx = here ? [130, 0, 470, H] : [330, 230, 450, H], C = { key: { d: [0.72, 0.42, 0.62], i: 0.4 + 0.95 * lk + 0.7 * pow, soft: 6 }, fill: { d: [-0.5, 0.3, 0.85], i: 0.8 }, rim: { d: [-0.2, 0.5, -0.85], i: 3.0 * dim }, amb: 0.36, ground: boards, gmat: 0.3, gkey: 1, gamb: 1, far: 20 };
  E.render(S, cam, Object.assign({}, C, { ss, only: bx, ground: null }), him);
  // 他擋住月光、落在地板上的影子：用幾個簡單的形狀代替就好
  const G = [bx[0], 235, bx[2], H], ga = E.frame(), gl = { key: { d: MOON, i: 1, soft: 5 }, amb: 0.25, ground: boards, gmat: 0.3, gkey: 1, gamb: 1, far: 20, ss: 1, only: G }, SS = new Scene(); SS.mats = S.mats; SS.root = S.root; SS.q = S.q.filter((q) => (q.t < 2 && q.B > 0.14) || (q.t === 2 && q.B > 0.2)).map((q) => Object.assign({}, q, { k: 0 })); if (here) { const R = new T(null, P.root); SS.cone(R.p([0, 1.75, 0]), R.p([0, 1.3, 0]), 0.3, 0.28, 0); SS.cone(R.p([0, 1.2, 0]), R.p([0, 0.85, 0.02]), 0.3, 0.42, 0); }
  E.render(SS, cam, gl, ga); const gk = 'g' + cam.p.join() + bx[0], gb = B[gk] || (B[gk] = E.frame()); if (!gb.done) { E.render(new Scene(), cam, gl, gb); gb.done = true; }
  for (let y = bx[1]; y < bx[3]; y++) for (let x = bx[0]; x < bx[2]; x++) { const p = y * W + x, m = him.M[p] / 255; if (y >= 235 && B.a.M[p] < 128 && ga.M[p] < 128 && gb.L[p] > 0.002) out.L[p] *= mix(1, clamp(ga.L[p] / gb.L[p]), 0.85); if (m > 0 && him.Z[p] < out.Z[p] + 0.02) { out.L[p] = mix(out.L[p], him.L[p], m); out.A[p] = him.A[p]; out.Z[p] = him.Z[p]; } }
  // 燈泡本身
  BULB.forEach((b, i) => { const q = project(cam, b.at), X = Math.round(q[0]), Y = Math.round(q[1]); if (X < 1 || Y < 1 || X >= W - 3 || Y >= H - 4) return; const zq = (b.swag ? q[2] : Math.min(q[2], B.tz)) - 0.04, front = (p) => out.Z[p] < zq;      // 前面有東西擋住的像素就不畫
    const v = lit[i]; for (let y = -3; y <= 3; y++) for (let x = -2; x <= 2; x++) { const d = Math.hypot(x * 1.25, y > 0 ? y * 0.85 : y * 1.1) / (1.9 * b.s); if (d > 1) continue; const p = (Y + y) * W + X + x; if (front(p)) continue; if (v > 0) { out.A[p] = Math.max(out.A[p], (d < 0.5 ? 0.95 : 0.6) * v); } else out.L[p] = x < 0 && y < 0 ? 0.42 : 0.12; } if (v > 0) { const r = (b.last && here ? 9 : 6) * b.s; for (let y = Math.max(0, Math.floor(q[1] - r)); y < Math.min(H, q[1] + r); y++) for (let x = Math.max(0, Math.floor(q[0] - r)); x < Math.min(W, q[0] + r); x++) { const p = y * W + x, d = 1 - ((x + 0.5 - q[0]) ** 2 + (y + 0.5 - q[1]) ** 2) / (r * r); if (d <= 0 || front(p)) continue; out.L[p] = clamp(out.L[p] + 0.05 * d * d); out.A[p] = Math.max(out.A[p], 0.17 * v * d * d); } } });
  if (here) for (const e of S.info.eyes) { const q = project(cam, e); if (P.eye > 0.45) glow(out, q[0], q[1], 7 * P.eye, 0, 0.22 * P.eye); }
  return finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.8);
}
// 一隻眼睛：橫的瞳孔（羊的眼睛）
function eye(out, x, y, r, k, roll) { const c = Math.cos((roll || 0) * Math.PI / 180), s = Math.sin((roll || 0) * Math.PI / 180); for (let j = Math.floor(-r * 2); j <= r * 2; j++) for (let i = Math.floor(-r * 2); i <= r * 2; i++) { const u = (i * c - j * s) / (r * 1.55), v = (i * s + j * c) / (r * 0.86), d = u * u + v * v; if (d > 1) continue; const X = Math.round(x + i), Y = Math.round(y + j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const slit = r > 3 && Math.abs(v) < 0.24 && Math.abs(u) < 0.62; out.A[Y * W + X] = slit ? 0.24 : (d < 0.35 ? 0.98 : d < 0.7 ? 0.8 : 0.55) * k; } }
module.exports = { id: 'yulefiend', RAMP, KEY, SEG, FX: '', draw };
