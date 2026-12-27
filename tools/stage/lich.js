'use strict';
/*
 * 選角動畫：巫妖（青綠）
 *   登場 56 格：塌陷的地下書庫，天花板破了一個洞，一道灰白的光落在書堆上。攤開的書自己翻頁，紙片一張張飛起來，從下往上拼成他的長袍；眼窩裡亮起兩團火，卷軸展開
 *   停留 32 格（頭尾接得起來）：五張卷軸繞著他慢慢轉，長袍的破邊飄著，眼窩的火輕輕跳
 *   出戰 15 格：伸出枯手，符文繞著掌心一個個亮起來，收黑
 * 只有眼窩的火和符文是青綠的。
 */
const E = require('./engine.js'), body = require('./lich-body.js'), { puff, glow, finish, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, Scene, T, project, lerp3, norm3, add3, tex } = E, { glyph, robeR, hash } = body;
const RAMP = ['#030606', '#070d0d', '#0d1717', '#162323', '#213231', '#304442', '#435955', '#5b726b', '#798e84', '#9daca0', '#c6cfc0', '#f0f1e4'], KEY = ['#0a4334', '#17936f', '#52f0b8', '#b2ffe2', '#f3fffa'];
const SEG = { in: 56, stay: 32, out: 15 }, TAU = Math.PI * 2, REACH = 6;
// 前面翻書的時候鏡頭不動，之後半秒一步推近
function camAt(f) { const k = smooth(10, 45, Math.min(44, Math.floor(f / 4) * 4)); return { p: [0, mix(1.75, 1.62, k), mix(6.7, 4.3, k)], look: [0, mix(1.35, 1.58, k), 0], fov: 26 }; }

// ================================================================ 塌掉的書庫
function books(seed, half) {      // 書架的正面：一層一層，每一本的高度、厚度、深淺都不一樣，有的地方空了
  return (x, y, z) => { const r = (y + 9) / 0.37, i = Math.floor(r), v = r - i; if (Math.abs(x) < half * 0.86) { tex(0, 0.5); return; } if (v < 0.075) { tex(1.4, 1.1 + n3(z * 9, y * 30, 2) * 0.4); return; } let u = z / 0.078 + hash(i, seed) * 7; u += Math.sin(u * 0.9 + i) * 0.35; const b = Math.floor(u), q = u - b, h = hash(b, i * 3 + seed), tall = 0.62 + h * 0.3; if (h < 0.16 || v > tall) { tex(-1.2, 0.22); return; } const e = Math.min(q, 1 - q), band = Math.abs(v - 0.3) < 0.02 || Math.abs(v - tall + 0.12) < 0.018; tex(Math.sin(q * Math.PI) * 0.8, (0.5 + hash(b, i + 9) * 0.5) * (band ? 1.25 : 1) * (0.62 + 0.38 * smooth(0, 0.16, e))); };
}
let scene = null; function library() {
  if (scene) return scene; const S = new Scene(), r = rng(431), WOOD = S.mat({ a: 0.34, s: 0.05, p: 8, b: 0.012, tex: (x, y, z) => { const g = n3(x * 30, y * 4, z * 30); tex(g, 0.65 + g * 0.6); } }), STONE = S.mat({ a: 0.42, b: 0.02, tex: (x, y, z) => { const g = fbm(x * 5, y * 5, z * 5); tex(g * 1.5, 0.6 + g * 0.7); } });
  const COVER = [0.2, 0.32, 0.46].map((a) => S.mat({ a, s: 0.05, p: 8, tex: (x, y, z, q) => { const pg = Math.abs(y) < (q.y + q.w) * 0.72 && (x > (q.x + q.w) * 0.86 || Math.abs(z) > (q.z + q.w) * 0.9); tex(0, pg ? 1.9 : 1); } })), PAGE = S.mat({ a: 0.72, tex: (x, y, z) => { const l = Math.abs(((z / 0.022 + 40) % 1) - 0.5) < 0.24 && Math.abs(x) < 0.09; tex(0, l ? 0.72 : 1); } });
  const shelf = (p, rx, ry, rz, hh, hw, seed) => { const m = S.mat({ a: 0.5, s: 0.04, p: 8, b: 0.014, tex: books(seed, 0.17) }), f = new T(null, p).at([0, 0, 0], rx, ry, rz); S.group(0); S.box(f, [0.16, hh, hw], 0.01, m); for (const s of [1, -1]) S.box(f.at([0, 0, s * (hw + 0.03)]), [0.2, hh + 0.04, 0.04], 0.01, WOOD); S.box(f.at([0, hh + 0.05, 0]), [0.22, 0.06, hw + 0.09], 0.02, WOOD); };
  shelf([-1.62, 1.5, 0.35], 0, 6, 2, 1.7, 0.85, 1); shelf([-1.75, 1.45, -1.9], 0, 4, -3, 1.7, 0.95, 2); shelf([-1.7, 1.4, -4.3], 2, 0, 5, 1.7, 1.0, 3); shelf([1.66, 1.5, 0.5], 0, -5, -2, 1.7, 0.8, 4); shelf([1.55, 1.32, -1.55], 3, -8, 17, 1.7, 0.85, 5); shelf([1.8, 1.45, -4.1], 0, 0, -4, 1.7, 1.0, 6);
  shelf([-0.5, 0.75, -5.2], 0, 78, -38, 1.5, 0.7, 7);
  // 斷掉的樑、落下來的石塊、滿地的書
  S.group(0.02); S.cone([-1.9, 3.4, -2.6], [0.95, 0.5, -4.2], 0.11, 0.1, WOOD); S.cone([2.3, 3.7, -3.2], [-0.35, 2.75, -5.4], 0.1, 0.1, WOOD); S.cone([1.05, 0.1, -2.6], [2.0, 2.7, -3.4], 0.075, 0.07, WOOD);
  for (let i = 0; i < 12; i++) { const a = r() * TAU, d = 0.7 + r() * 1.5; S.group(0); S.box(new T(null, [Math.cos(a) * d * 1.1, 0.08 + r() * 0.12, -3.0 + Math.sin(a) * d]).at([0, 0, 0], r() * 50, r() * 180, r() * 50), [0.1 + r() * 0.2, 0.08 + r() * 0.12, 0.1 + r() * 0.16], 0.03, STONE); }
  const pile = (x, z, n, sc) => { let y = 0.02; for (let i = 0; i < n; i++) { const h = 0.022 + r() * 0.026; y += h; S.group(0); S.box(new T(null, [x + (r() - 0.5) * 0.07, y, z + (r() - 0.5) * 0.06]).at([0, 0, 0], (r() - 0.5) * 6, r() * 360, (r() - 0.5) * 8), [0.1 * sc, h, 0.14 * sc], 0.006, COVER[Math.floor(r() * 3)]); y += h; } return y; };
  for (const [x, z, n] of [[-1.05, 0.9, 7], [-0.78, 0.35, 3], [-1.25, 0.1, 10], [1.1, 0.75, 8], [0.86, 0.2, 4], [1.3, -0.15, 11], [-0.92, -1.1, 5], [0.95, -1.2, 6], [-0.35, -1.9, 3], [0.4, -2.3, 4], [0.62, 1.5, 2], [-0.6, 1.75, 2]]) pile(x, z, n, 1);
  for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 2.6, z = -2.6 + r() * 4.6; S.group(0); S.box(new T(null, [x, 0.035 + r() * 0.03, z]).at([0, 0, 0], (r() - 0.5) * 14, r() * 360, (r() - 0.5) * 16), [0.1, 0.022 + r() * 0.014, 0.14], 0.006, COVER[Math.floor(r() * 3)]); }
  for (let i = 0; i < 30; i++) { const x = (r() - 0.5) * 2.7, z = -2.4 + r() * 4.6; S.group(0); S.box(new T(null, [x, 0.02 + r() * 0.02, z]).at([0, 0, 0], (r() - 0.5) * 16, r() * 360, (r() - 0.5) * 16), [0.07, 0.003, 0.095], 0.002, PAGE); }
  // 中間那一疊書，最上面一本攤開著
  const top = pile(BOOK[0], BOOK[2], 9, 1.35); BOOK[1] = top + 0.02; for (const s of [1, -1]) { S.group(0); S.box(new T(null, [BOOK[0] + s * 0.105, top + 0.028, BOOK[2]]).at([0, 0, 0], 14, 0, s * 9), [0.105, 0.016, 0.14], 0.006, PAGE); }
  return (scene = S);
}
const BOOK = [0.02, 0.6, 1.3];
const cache = new Map();
function ruin(cam, ss) {
  const key = cam.p.join() + ss; if (cache.has(key)) return cache.get(key); if (cache.size > 1) cache.clear(); const out = E.frame();
  // 最裡面：灰塵裡一片光
  const c0 = project(cam, [0, 1.75, -6]), hole = project(cam, [0.15, 4.4, -3]); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x - c0[0]) / (1.75 * c0[3]), v = (y - c0[1]) / (2.0 * c0[3]), g = Math.exp(-u * u - v * v), c = fbm(x / 90 + 3, y / 70, 4); out.L[y * W + x] = 0.13 + g * 0.42 + (c - 0.5) * 0.16 * (0.4 + g); }
  E.render(library(), cam, { ss, key: { d: [0.12, 1, 0.05], i: 0.5, soft: 7 }, fill: { d: [0, 0.35, 1], i: 0.16 }, rim: { d: [0, 0.55, -0.9], i: 0.55 }, amb: 0.34, fog: { k: 0.095, l: 0.5, from: 4.2 }, ground: (x, z) => (fbm(x * 1.3, 2, z * 1.3) - 0.45) * 0.16 + (n3(x * 9, 1, z * 9) - 0.5) * 0.02, gmat: 0.6, far: 26 }, out);
  // 從洞裡落下來的光：一道往下散開的光柱，照在中間
  const a = project(cam, [0.02, 3.6, -0.7]), b = project(cam, [0.02, 0.05, -0.7]), bz = b[2]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, k = clamp((y - a[1]) / (b[1] - a[1])), cx = mix(a[0], b[0], k), w = mix(0.62, 1.05, k) * b[3], u = (x - cx) / w, s = Math.exp(-u * u * u * u) * (0.8 + 0.4 * fbm(x / 30, y / 240, 3)), z = out.Z[p]; out.L[p] += s * (z > bz ? 0.15 : 0.05) * mix(1, 0.55, k); if (out.M[p] < 1 && z < 40) { const e = project(cam, [0, 0, 0]), d = Math.hypot((x - e[0]) / (1.1 * e[3]), (y - e[1]) / (0.42 * e[3])); out.L[p] *= 0.62 + 0.75 * Math.exp(-d * d); } }
  // 書架和遠處稍微失焦：眼睛留在中間，也省檔案
  const A = out.L, B = new Float32Array(N), C = new Float32Array(N), Q = 4, zf = cam.p[2] - 0.9; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let i = -Q; i <= Q; i++) { const X = x + i; if (X < 0 || X >= W) continue; const w = Q + 1 - Math.abs(i); s += A[y * W + X] * w; n += w; } B[y * W + x] = s / n; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let i = -Q; i <= Q; i++) { const Y = y + i; if (Y < 0 || Y >= H) continue; const w = Q + 1 - Math.abs(i); s += B[Y * W + x] * w; n += w; } C[y * W + x] = s / n; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, k = Math.max(smooth(0.9, 2.0, Math.abs(out.Z[p] - zf)), smooth(95, 170, Math.abs(x - 320))); A[p] = mix(A[p], C[p], k); }
  const r = { L: out.L, Z: out.Z }; cache.set(key, r); return r;
}

// ================================================================ 飛起來的紙：從書堆、地上起飛，繞著中間往上轉，貼到長袍上
const FLY0 = 12, sheets = []; { const r = rng(88); for (let i = 0; i < 42; i++) { const k = i / 42, y = mix(0.45, 1.82, Math.pow(k, 0.92)) + (r() - 0.5) * 0.1, a = r() * TAU, book = i % 3 === 0; sheets.push({ t0: FLY0 - 2 + k * 14 + r(), d: 7.5 + r() * 2, a1: a, y1: y, turn: 1.3 + r() * 0.9, p0: book ? null : [(r() - 0.5) * 2.4, 0.04, -1.2 + r() * 2.8], r0: [r() * 360, r() * 360, r() * 360], s: r() }); } }
function flying(f, build) {
  const out = []; for (const q of sheets) { const t = (f - q.t0) / q.d; if (t < 0 || t > 1) continue; const k = t * t * (3 - 2 * t), p0 = q.p0 || [BOOK[0], BOOK[1] + 0.03, BOOK[2]], r0 = Math.hypot(p0[0], p0[2]), a0 = Math.atan2(p0[0], p0[2]), a = a0 + (q.a1 - a0) * k + q.turn * TAU * k * (1 - k * 0.0) - q.turn * TAU, rr = robeR(q.y1, q.a1, 0) + 0.02, R = mix(r0, rr, Math.pow(k, 0.8)) + Math.sin(k * Math.PI) * 0.42, ang = mix(a0, q.a1 + q.turn * TAU, k), y = mix(p0[1], q.y1, smooth(0, 1, k)) + Math.sin(k * Math.PI) * 0.28; void a;
    const fl = 1 - smooth(0.6, 0.95, t); out.push({ p: [Math.sin(ang) * R, y, Math.cos(ang) * R * mix(1, 0.74, k)], r: [q.r0[0] * fl + f * 23 * fl * (q.s - 0.5), ang * 180 / Math.PI + q.r0[1] * fl, q.r0[2] * fl * 0.6 + f * 17 * fl * (q.s - 0.4)], a: mix(1.35, 0.95, smooth(0.75, 1, t)), bend: 0.4 + fl * 1.6 }); }
  return out;
}
// 攤開的書自己翻頁：一頁一頁從右邊立起來、倒到左邊
function pages(f) { const out = []; for (let i = 0; i < 7; i++) { const t = (f - 7 - i * 1.7) / 3.4; if (t <= 0 || t >= 1) continue; const a = mix(4, 176, t) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); out.push({ p: [BOOK[0] + c * 0.075, BOOK[1] + 0.03 + s * 0.075, BOOK[2]], r: [-90, 0, 0], page: [c, s], a: 0.8 }); } return out; }

const REST = { up: 0, w: 0, breath: 0, lean: 0, twist: 0, head: { pitch: 5, yaw: 0, roll: -4 }, r: { p: [-0.555, 1.72, 0.24], ax: 8, ay: 24, az: 12, curl: 24, spread: 1, size: 1, cuff: 0.4, pole: [-0.45, -1, 0.1] }, l: { p: [0.5, 1.2, 0.33], ax: 128, ay: -14, az: -14, curl: 17, spread: 0.9, size: 1, cuff: 0.6, pole: [0.9, -0.3, -0.35] }, build: 1, scroll: { rot: 0, ext: 1, lit: 1 }, bone: 1, eye: 1, gem: 1, runes: [0, 0, 0, 0, 0, 0, 0] };
const copy = () => JSON.parse(JSON.stringify(REST));
function poseIn(f) {
  const f0 = f; if (f >= 38) f -= f % (f < 48 ? 2 : 4); const P = copy(), u = (f - SEG.in) / SEG.stay, u2 = u, k = smooth(36, 50, f); P.w = u2 * TAU; P.up = Math.sin(u2 * TAU) * 0.02 - 0.05 * (1 - k); P.age = (f - 17) / 18; P.build = f >= 35 ? 1 : clamp(P.age) * 0.965; P.sheets = flying(f); P.vis = smooth(32.5, 37.5, f); P.show = P.vis > 0; P.bone = P.vis > 0 ? 1 : 0; P.head.pitch = mix(26, 5, smooth(37, 47, f)); P.head.roll = mix(0, -4, k); P.eye = smooth(40, 45, f); P.gem = P.eye; P.scroll = { rot: ((f0 < 46 ? f : f0) - SEG.in) / SEG.stay, ext: smooth(40, 52, f - f % 2), lit: smooth(48, 54, f - f % 2) };
  const m = (a, b) => ({ p: lerp3(a.p, b.p, k).map((v, i) => v + (i === 0 ? Math.sign(b.p[0]) * 0.06 * Math.sin(k * Math.PI) : 0)), ax: mix(a.ax, b.ax, k), ay: mix(a.ay, b.ay, k), az: mix(a.az, b.az, k), curl: mix(a.curl, b.curl, k), spread: mix(a.spread, b.spread, k), size: 1, cuff: b.cuff, pole: lerp3([Math.sign(b.p[0]) * 1.1, -0.35, -0.25], b.pole, k) }); P.r = m({ p: [-0.36, 1.1, 0.3], ax: 150, ay: 10, az: 10, curl: 34, spread: 0.6 }, REST.r); P.l = m({ p: [0.36, 1.1, 0.3], ax: 150, ay: -10, az: -10, curl: 34, spread: 0.6 }, REST.l); return P;
}
// 身體半秒動一步（一步不到兩個像素），卷軸和眼窩的火每一格都動，所以卷軸轉得順
function poseStay(f) { const P = copy(), a = (f - f % 4) / SEG.stay * TAU; P.w = a; P.up = Math.sin(a) * 0.02; P.breath = 0.5 - 0.5 * Math.cos(a); P.scroll.rot = f / SEG.stay; P.head.yaw = Math.sin(a) * 2; P.head.roll += (1 - Math.cos(a)) * 0.8; P.r.curl += Math.sin(a) * 5; P.r.ph = 0; P.r.p[1] += Math.sin(a) * 0.022; P.l.p[1] += Math.sin(a) * 0.016; P.r.az += Math.sin(a) * 3; return P; }
function poseOut(f) {
  const P = copy(), a = smooth(0, 2.4, f), k = smooth(1.8, REACH, f), R = REST.r; P.w = f / 32 * TAU; P.up = Math.sin(P.w) * 0.02; P.scroll.rot = f / 32 * (1 + k * 0.6); const z = 0.62 * smooth(1, REACH + 0.6, f), mid = [-0.6, 1.67, 0.32 + z], end = [-0.05, 1.4, 0.8 + z]; P.z = z; P.scroll.lit = f < 5 ? 1 : 0; P.r = { p: lerp3(lerp3(R.p, mid, a), end, k), ax: mix(mix(10, -12, a), 14, k), ay: mix(24, 6, k), az: mix(14, 4, k), curl: mix(mix(24, 40, a), 11, smooth(3.4, REACH, f)), spread: mix(1, 1.3, k), size: mix(1, 1.3, k), cuff: mix(0.4, 0.55, k), pole: [0, 1, 2].map((i) => mix(R.pole[i], [-0.9, -0.7, 0][i], k)) }; P.lean = 9 * k; P.twist = 9 * k; P.head = { pitch: mix(5, 3, k), yaw: mix(0, -6, k), roll: mix(-4, -6, k) }; P.gape = smooth(4, 7, f);
  P.runes = [0, 1, 2, 3, 4, 5, 6].map((i) => 0.62 * smooth(0, 1, f - 4 - i)); return P;
}
// 眼窩裡的火：往上飄的一小團
function fire(out, q, k, t, s) { const u = q[3] / 190, h = 16 * u * k * (1 + 0.14 * Math.sin(t * TAU * 3 + s) + 0.08 * Math.sin(t * TAU * 5 + s * 2)), w = 4.3 * u * Math.sqrt(k); if (k <= 0.03) return; glow(out, q[0], q[1] - 1, 8 * u, 0.0, 0.14 * k); for (let j = -Math.ceil(w); j <= h; j++) for (let i = -Math.ceil(w * 1.6); i <= w * 1.6; i++) { const v = j < 0 ? 0 : j / h, sw = Math.sin(t * TAU * 2 + v * 4 + s) * 1.5 * u * v + Math.sign(s) * v * v * 3.4 * u, ww = j < 0 ? Math.sqrt(Math.max(0, w * w - j * j * 1.4)) : w * Math.pow(1 - v, 1.15) * (1 + 0.22 * Math.sin(v * 8 - t * TAU * 4 + s)), d = Math.abs(i - sw) / Math.max(0.5, ww); if (d > 1) continue; const X = Math.round(q[0] + i), Y = Math.round(q[1] - j + 1); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const p = Y * W + X, a = d < 0.55 && v < 0.22 ? 0.96 : d < 0.72 && v < 0.5 ? 0.64 : 0.4; out.A[p] = Math.max(out.A[p], a); } }
// 掌心外面的一圈符文：一個一個亮
function ring(out, c, R, f) {
  const n = 9, on = (i) => smooth(-0.2, 1, f - REACH + 1 - i * 0.72), seg = (x0, y0, x1, y1, a) => { const L = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5); for (let i = 0; i <= L; i++) { const X = Math.round(mix(x0, x1, i / L)), Y = Math.round(mix(y0, y1, i / L)); if (X >= 0 && Y >= 0 && X < W && Y < H) out.L[Y * W + X] = Math.max(out.L[Y * W + X], a); } };
  const all = clamp((f - REACH + 1) / (n * 0.72)); for (const [r, a] of [[R + 17, 0.62], [R - 17, 0.5]]) for (let i = 0; i < 400 * all; i++) { const g = -Math.PI / 2 + i / 400 * TAU; seg(c[0] + Math.cos(g) * r, c[1] + Math.sin(g) * r, c[0] + Math.cos(g + 0.016) * r, c[1] + Math.sin(g + 0.016) * r, a); }
  for (let i = 0; i < n; i++) { const k = on(i); if (k <= 0) continue; const g = -Math.PI / 2 + (i + 0.5) / n * TAU, x = c[0] + Math.cos(g) * R, y = c[1] + Math.sin(g) * R, fresh = clamp(1.5 - (f - REACH + 1 - i * 0.72) * 0.35); glow(out, x, y, 19, 0.1 * k, 0); for (let v = -11; v <= 11; v++) for (let u = -8; u <= 8; u++) { const d = glyph(i * 3 + 1, u / 13 + 0.5, v / 13 + 0.75); if (d < 0.125) { const X = Math.round(x + u), Y = Math.round(y + v); if (X >= 0 && Y >= 0 && X < W && Y < H) out.A[Y * W + X] = Math.max(out.A[Y * W + X], (d < 0.06 ? 0.55 + 0.35 * fresh : 0.5) * k); } } }
}

function draw(seg, f, o) {
  o = o || {}; const ss = o.ss || 1, cam = camAt(seg === 'in' ? f : 99), R = ruin(cam, ss), out = E.frame(), P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), t = seg === 'in' ? (f - SEG.in) / SEG.stay : f / SEG.stay, dk = seg === 'out' ? smooth(3, 9, f) : 0, db = seg === 'out' ? (f >= 7 ? 1 : f >= 4 ? 0.5 : 0) : 0;
  out.L.set(R.L); out.Z.set(R.Z); if (db) for (let p = 0; p < N; p++) out.L[p] *= 1 - 0.45 * db;
  const pg = seg === 'in' ? pages(f) : [], act = seg !== 'in' || f >= FLY0;
  if (act || pg.length) {
    const sheets0 = P.sheets || []; P.sheets = sheets0; const S = act && (P.build > 0 || sheets0.length) ? body(P) : new Scene(), him = E.frame(); if (pg.length) { const m = S.mat({ a: 1.7 }); S.group(0); for (const q of pg) S.box(new T([q.page[0], -q.page[1], 0, q.page[1], q.page[0], 0, 0, 0, 1], q.p), [0.075, 0.002, 0.125], 0.0015, m); }
    const light = { ss, key: { d: [-0.5, 0.85 - 0.25 * dk, 0.52 + 0.7 * dk], i: 0.95 * (1 - dk * 0.2), soft: 7 }, fill: { d: [0.55 - dk * 0.4, 0.1, 0.9], i: 0.2 + 0.42 * dk }, rim: { d: [0.15, 0.62, -0.8], i: 1.5 }, amb: 0.26, far: 24 }; E.render(S, cam, light, him); const dim = seg === 'in' ? 0.55 + 0.45 * smooth(26, 44, f - f % 4 + 2) : 1;
    for (let p = 0; p < N; p++) { const m = him.M[p] / 255; if (m <= 0 || him.Z[p] > R.Z[p]) continue; out.L[p] = mix(out.L[p], him.L[p] * dim, m); out.A[p] = him.A[p] * m; out.Z[p] = him.Z[p]; }
    if (P.vis > 0 && P.vis < 1) {                        // 頭骨、披肩、手從暗處慢慢看得出來
      const old = E.frame(), Q = Object.assign({}, P, { show: false, bone: 0 }); E.render(body(Q), cam, light, old); for (let p = 0; p < N; p++) { const m = him.M[p] / 255, n = old.M[p] / 255; if (m <= 0 || him.Z[p] > R.Z[p]) continue; const l0 = mix(R.L[p], old.L[p] * dim, old.Z[p] < R.Z[p] ? n : 0), l1 = mix(R.L[p], him.L[p] * dim, m); out.L[p] = mix(l0, l1, P.vis); out.A[p] = him.A[p] * m * P.vis; }
    }
    if (P.bone > 0 && S.head) for (const s of [1, -1]) { const q = project(cam, S.head.p([s * 0.0405, 0.012, 0.098])), z = out.Z[Math.round(q[1]) * W + Math.round(q[0])]; if (z > q[2] - 0.14) fire(out, q, (seg === 'in' ? smooth(s > 0 ? 40 : 42.5, s > 0 ? 45 : 47.5, f) : 1) * (seg === 'out' ? 1 + 0.45 * smooth(4, 7, f) : 1), t, s * 2); }
  }
  if (seg === 'out' && f >= REACH - 1) { const c = project(cam, add3(P.r.p, [0.0, 0.14, 0.05])); ring(out, c, 92, f); }
  finish(out, seg === 'in' ? [0.2, 0.2, 0.45, 0.45, 0.72, 0.72][f] || 1 : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.96); return out;
}
module.exports = { id: 'lich', RAMP, KEY, SEG, FX: 'dust', draw, pose: (seg, f) => (seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f)) };
