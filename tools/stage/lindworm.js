'use strict';
/*
 * 選角動畫：林德蠕龍（毒液的綠）
 *   登場 56 格：夜裡長滿青苔的丘陵。鏡頭貼著地，一條長滿鱗片的身體從鏡頭底下不斷往前爬，圈的前緣也一路從右往左滑過去，好幾秒都沒有結束；
 *              頭從右後方繞過來，在自己的尾巴後面慢慢立起來、轉向鏡頭，兩隻前爪一隻一隻搭上自己的身體。尾巴尖最後才滑進畫面
 *   停留 32 格（頭尾接得起來）：盤成一圈。吸氣時整條身體的鱗片從頭往尾巴一路張開、露出底下淺色的皮，吐氣時合上；吐一次舌頭、眨一次眼，尾巴尖輕輕擺
 *   出戰 16 格：頭往後仰、胸口鼓起來、喉嚨裡亮起毒光，接著朝鏡頭張開嘴——毒霧從嘴裡湧出來，淹沒整個畫面，收黑
 * 色階是青苔的綠（第 9、10 階是腹甲的淺黃和骨白，最亮那一階留給琥珀色的眼睛，所以其他東西都壓在第 10 階以下），代表色是毒液的綠。
 * 模型在 lindworm-body.js：整條身體照「頭走過的路」擺，登場就是整條沿著那條路往前爬，沒有一格是把圖平移出來的。
 */
const E = require('./engine.js'), B = require('./lindworm-body.js'), { finish, fadeIn, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, project, norm3, T } = E;
const RAMP = ['#040705', '#0a110c', '#121d14', '#1b2b1e', '#243527', '#2f4630', '#3f5a3a', '#55753f', '#6b8f52', '#c9c49a', '#e6dfc4', '#f2b632'], KEY = ['#16401c', '#2f7d32', '#58a93e', '#7fd04a', '#dcf7a6'];
const SEG = { in: 56, stay: 32, out: 16 }, TAU = Math.PI * 2, CAP = 0.875;      // CAP：眼睛以外最亮到哪裡（再亮就會染到琥珀色那一階）
const TOTAL = 4.6, CRUISE = 36, SLOW = 16, STOP = CRUISE + SLOW, SPEED = TOTAL / (CRUISE + SLOW / 2);      // 登場一共爬幾公尺；前 36 格等速，再用 16 格慢慢停下來
const remainAt = (f) => TOTAL - SPEED * (f <= CRUISE ? f : f >= STOP ? CRUISE + SLOW / 2 : CRUISE + (f - CRUISE) - Math.pow(f - CRUISE, 2) / (2 * SLOW));
const SPEW = 7;                                                                // 出戰第幾格毒霧噴出來
function camAt(t, push) { const k = smooth(16, 44, Math.min(44, Math.floor(t / 4) * 4)), p = push || 0;      // 前兩秒鏡頭不動（貼著地看身體爬過去），接著半秒一步往上、往後退
  return { p: [mix(mix(0.6, 0.25, k), 0.3, p), mix(mix(0.8, 2.3, k), 2.25, p), mix(mix(8.9, 10.4, k), 8.3, p)], look: [mix(mix(0.5, 0.25, k), 0.5, p), mix(mix(1.3, 1.25, k), 1.75, p), 0.4], fov: 24 }; }
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }

// ================================================================ 動作
function poseStay(f, k) {      // k：動作的幅度（登場的最後幾格慢慢加上去）
  // 頭一動也不動地盯著鏡頭（只吐舌頭、眨眼），動的是身體：呼吸兩格變一次（很慢，看不出來是跳的），尾巴尖每一格都動。也省檔案：同一格要更新的地方少
  k = k === undefined ? 1 : k; const a = f / SEG.stay * TAU, ab = Math.floor(f / 2) * 2 / SEG.stay * TAU, ff = ((f % SEG.stay) + SEG.stay) % SEG.stay;
  const P = { remain: 0, br: (x) => Math.round((0.5 - 0.5 * Math.cos(ab - x * 0.24)) * k * 3) / 3,      // 分成幾階：一圈一圈張開的鱗片沿著身體往後傳（也省檔案：同一格只有正在變的那幾段要更新）
    arm: [{ reach: 1, hook: 1 }, { reach: 1, hook: 1 }] };
  P.neck = { n2: [0, 0, 0], n3: [0, 0, 0] };
  P.head = { pitch: 6, yaw: -14, roll: 3, level: 0.65 };
  P.eye = k >= 1 && ff >= 15 && ff <= 17 ? [0.5, 0.07, 0.55][ff - 15] : 1;
  if (k >= 1 && ff >= 4 && ff <= 10) { P.jaw = [1.5, 4, 4.5, 4.5, 4.5, 4, 1.5][ff - 4]; if (ff >= 5 && ff <= 9) { P.tongue = [0.5, 1, 0.85, 1, 0.45][ff - 5]; P.tflick = ff * 2.4; } }
  P.tail = (x) => { const u = (x - (B.LEN - 0.66)) / 0.66; return u > 0 ? 0.12 * u * u * Math.sin(2 * a - (B.LEN - x) * 3.2) * k : 0; };
  return P;
}
function poseIn(f) {
  const rem = remainAt(f), k = smooth(49, 55, f), P = poseStay(f - SEG.in, k); P.remain = rem; if (rem > 0) delete P.neck;
  P.eye = f >= 48 && f <= 50 ? [0.5, 0.07, 0.55][f - 48] : 1;
  P.arm = [{ reach: smooth(38, 44, f), hook: smooth(44, 47, f) }, { reach: smooth(42, 48, f), hook: smooth(48, 51, f) }]; P.head.yaw = mix(-72 * smooth(17, 25, f), P.head.yaw, smooth(34, 51, f)); P.head.pitch *= smooth(30, 50, f);
  P.jaw = 5 * smooth(24, 30, f) * (1 - smooth(40, 46, f));      // 立起來的時候嘴微微張開
  return P;
}
function poseOut(f) {
  const P = poseStay(0), b = P.neck, up = smooth(0, 4, f) * (1 - smooth(4, 6.2, f)), lu = smooth(4, 6.2, f), shake = f > 7 ? Math.sin(f * 2.6) * Math.exp(-(f - 7) / 3) : 0, v = (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
  P.neck = { n2: v(b.n2, [-0.05 * up + 0.02 * lu, 0.12 * up - 0.05 * lu, -0.26 * up + 0.3 * lu]), n3: v(b.n3, [-0.06 * up + 0.01 * lu + 0.012 * shake, 0.24 * up - 0.24 * lu, -0.42 * up + 0.6 * lu]), dir: norm3([0.05, -0.2 + 0.32 * up - 0.06 * lu, 1]) };
  P.head = { pitch: P.head.pitch - 9 * up - 24 * lu + 1.5 * shake, yaw: P.head.yaw * (1 - smooth(0, 4, f)), roll: 2 * shake, level: 0.65 };
  P.jaw = 9 * up + 54 * lu + 3 * shake; P.chest = up + 0.35 * lu; P.glow = smooth(1.5, 5, f); P.eye = 1 - 0.5 * up; return P;
}
const pose = (seg, f) => (seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f));
const camOf = (seg, f) => (seg === 'in' ? camAt(f) : seg === 'stay' ? camAt(SEG.in) : camAt(SEG.in, smooth(0, 9, Math.floor(f / 4) * 4)));

// ================================================================ 景
function rays(cam) { const f = norm3([cam.look[0] - cam.p[0], cam.look[1] - cam.p[1], cam.look[2] - cam.p[2]]), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360);
  return (x, y) => { const a = (x + 0.5 - W / 2) / foc, b = -(y + 0.5 - H / 2) / foc, d = [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b], l = 1 / Math.hypot(d[0], d[1], d[2]); return [d[0] * l, d[1] * l, d[2] * l]; }; }
// 遠處：天上一片雲後面的光，三排越來越遠的丘陵，谷底積著霧；最近那一排上面立著幾塊石頭
const STONES = [[-7.6, 0.5, 2.3], [-6.1, 0.38, 1.5], [6.4, 0.55, 2.6], [8.3, 0.36, 1.7], [9.4, 0.3, 1.1]];
const ridge = [(X) => 6.5 + 9 * (fbm(X / 24 + 1, 0.3, 4) - 0.5) + 1.2 * (fbm(X / 5, 1.3, 2) - 0.5), (X) => 3.4 + 6.4 * (fbm(X / 13 + 7, 0.3, 9) - 0.5) + 0.8 * (fbm(X / 3, 2.3, 6) - 0.5), (X) => Math.max(0.5, 1.5 + 4.2 * (fbm(X / 8 + 3, 0.3, 5) - 0.5) + 0.4 * (fbm(X / 1.7, 3.3, 8) - 0.5))];
function sky(cam) { return once('sky', cam, () => {
  const L = new Float32Array(N), R = rays(cam), D = [62, 36, 21], dark = [0.165, 0.115, 0.065], pale = [0.25, 0.2, 0.15];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = R(x, y), tf = 80 / -d[2], Xf = cam.p[0] + d[0] * tf, Yf = cam.p[1] + d[1] * tf, g = Math.exp(-Math.pow((Xf - 1.5) / 30, 2) - Math.pow((Yf - 11) / 13, 2)), c = fbm(Xf / 15 + 4, Yf / 5.5, 2.4);
    let l = Yf < 0 ? 0.2 : 0.115 + 0.25 * g + (c - 0.5) * 0.2 * (0.45 + g);
    for (let k = 0; k < 3; k++) { const t = D[k] / -d[2], X = cam.p[0] + d[0] * t, Y = cam.p[1] + d[1] * t, h = ridge[k](X); let hit = Y < h;
      if (k === 2) for (const [sx, sw, sh] of STONES) { const base = ridge[2](sx) - 0.4, v = (Y - base) / sh; if (v > 0 && v < 1 && Math.abs(X - sx - v * 0.25 * sw) < sw * (1 - 0.3 * v * v)) { hit = true; break; } }
      if (hit) l = mix(dark[k], pale[k], Math.pow(smooth(h, -1, Y), 1.4)) * (0.9 + 0.2 * fbm(X * 0.8 + k, Y * 0.8, k * 3 + 1)); }
    L[y * W + x] = Math.min(0.62, l);
  } return L; }); }
// 近處的東西：長滿青苔的土丘、立著和倒著的石頭、幾顆圓石。都不會動
function scenery(S) {
  const MOSS = S.mat({ a: 0.4, s: 0.03, p: 6, b: 0.11, tex: (x, y, z) => { const f = fbm(x * 1.4 + 2, y * 1.4, z * 1.4), g = fbm(x * 5, y * 5, z * 5); E.tex(f * 1.2 + g * 0.5, 0.72 + 0.5 * f + 0.24 * g); } });
  const STONE = S.mat({ a: 0.3, s: 0.06, p: 8, b: 0.03, tex: (x, y, z) => { const f = fbm(x * 3 + 1, y * 1.2, z * 3), g = fbm(x * 9, y * 9, z * 9), moss = smooth(0.45, 0.7, fbm(x * 2.2 + 7, y * 1.6, z * 2.2) + y * 0.12); E.tex(f + g * 0.5 + moss * 0.8, 0.66 + 0.4 * f + 0.2 * g + 0.5 * moss); } });
  S.group(0); S.ell(new T(null, [-6.2, -0.4, -7.5]), [4.6, 2.3, 3.6], MOSS); S.ell(new T(null, [5.8, -0.5, -9.5]), [5.2, 2.9, 4.2], MOSS); S.ell(new T(null, [-0.8, -0.6, -14]), [7, 2.2, 4], MOSS);
  S.box(new T(null, [-3.0, 1.2, -2.7]).at([0, 0, 0], 4, 20, 7), [0.44, 1.6, 0.27], 0.09, STONE, 0, 0.18); S.box(new T(null, [3.5, 1.5, -4.4]).at([0, 0, 0], -3, -15, -5), [0.52, 2.0, 0.3], 0.1, STONE, 0, 0.2); S.box(new T(null, [-3.7, 0.16, 0.7]).at([0, 0, 0], 0, 35, 84), [0.33, 1.05, 0.26], 0.09, STONE);
  const ROCK = S.mat({ a: 0.3, s: 0.05, p: 8, b: 0.045, tex: (x, y, z) => { const f = fbm(x * 4 + 1, y * 4, z * 4), g = fbm(x * 13, y * 13, z * 13), cap = smooth(0.02, 0.2, y + (f - 0.5) * 0.3); E.tex(f + g * 0.5 + cap * 0.6, 0.6 + 0.3 * f + 0.6 * cap * (0.6 + 0.8 * g)); } });      // 圓石：頂上一層青苔
  for (const [x, z, r, s] of [[-2.2, 2.1, 0.5, 1], [2.75, 0.1, 0.46, 2], [-1.15, 3.9, 0.3, 3], [3.1, 2.3, 0.34, 4], [-4.6, -1.6, 0.6, 5], [2.3, -3.2, 0.42, 6]]) S.ell(new T(null, [x, B.G(x, z) + r * 0.25, z]).at([0, 0, 0], s * 5, s * 50, 0), [r, r * 0.72, r * 0.86], ROCK);
}

// 一片薄薄的霧（在比 z 遠的東西前面）：中間濃、邊上淡，不會動
function haze(out, x, y, rx, ry, k, lum, z) { for (let j = Math.max(0, Math.floor(y - ry)); j < Math.min(H, y + ry); j++) for (let i = Math.max(0, Math.floor(x - rx)); i < Math.min(W, x + rx); i++) { const a = (i - x) / rx, b = (j - y) / ry, q = 1 - a * a - b * b; if (q <= 0) continue; const p = j * W + i; if (out.Z[p] < z) continue; const n = fbm(i / 90 + 3, j / 30, 6.5); out.L[p] = mix(out.L[p], lum + (n - 0.5) * 0.1, q * q * (0.75 + 0.5 * n) * k); } }

// ================================================================ 毒霧
// 鼻孔裡冒出來的一小縷（停留時吐氣）
function wisp(out, x, y, r, a, seed, z) { for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(H, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(W, x + r); i++) { const u = (i + 0.5 - x) / r, v = (j + 0.5 - y) / r, q = 1 - u * u - v * v; if (q <= 0) continue; const p = j * W + i; if (z && out.Z[p] < z) continue; const n = fbm(i / 7 + seed, j / 6 - seed * 0.6, seed * 0.5); out.A[p] = Math.max(out.A[p], a * q * smooth(0.3, 0.7, n + q * 0.25)); } }
// 從嘴裡湧出來，一團一團往外翻，最後蓋滿畫面。t = 噴出來以後第幾格。深綠為主，只有翻起來的那一面和剛出口的地方亮
function venom(out, t, mx, my) {
  const Rf = 30 + Math.pow(t + 0.7, 1.3) * 84, full = smooth(2.6, 4.6, t), s1 = 1 / (58 * (1 + 0.16 * t)), s2 = 1 / (20 * (1 + 0.22 * t)), nz = (x, y) => fbm((x - mx) * s1 + 3, (y - my) * s1 * 1.25 + 7, t * 0.3 + 1) * 0.68 + fbm((x - mx) * s2 + 9, (y - my) * s2 * 1.2, t * 0.45 + 4) * 0.32;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, dx = x - mx, dy = (y - my) * 1.15, r = Math.hypot(dx, dy), n = nz(x, y), edge = r + (n - 0.5) * 210;
    const dn = Math.max(smooth(Rf, Rf - 60 - 20 * t, edge), full * 0.94); if (dn <= 0.003) continue;
    const lit = clamp(0.5 + (nz(x + 5, y - 5) - n) * 9), roll = smooth(0.4, 0.72, n), core = Math.exp(-r / (30 + 14 * t)) * (0.4 + 0.6 * n) * (1 - 0.7 * full), front = smooth(Rf - 110, Rf - 30, edge) * (1 - full);
    const a = dn * (0.1 + 0.15 * roll + 0.24 * roll * lit + 0.12 * front * lit + 0.55 * core);
    out.A[p] = Math.max(out.A[p] * (1 - dn), Math.min(0.98, a)); out.L[p] = mix(out.L[p], 0.02 + 0.05 * n, smooth(0.1, 0.34, dn) * 0.95);      // 霧的最外緣只有稀稀的綠點，底下的畫面不壓暗
  }
}

function draw(seg, f, o) {
  o = o || {}; const cam = camOf(seg, f), P = pose(seg, f), out = E.frame(), S = B.body(P), R = rays(cam);
  out.L.set(sky(cam)); scenery(S);
  E.render(S, cam, { ss: o.ss || 1, key: { d: [0.46, 0.72, 0.52], i: 0.9, soft: 7 }, fill: { d: [-0.5, 0.15, 0.8], i: 0.14 }, rim: { d: [-0.4, 0.4, -0.82], i: 0.6 }, amb: 0.27, ground: B.G, gmat: 0.36, fog: { k: 0.045, l: 0.2, from: 7 }, far: 45 }, out);
  // 地上的青苔：一塊深一塊淺，近的地方看得出一粒一粒
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { if (out.M[p] || out.Z[p] > 1e8) continue; const d = R(x, y), t = out.Z[p], X = cam.p[0] + d[0] * t, Z = cam.p[2] + d[2] * t, k = Math.exp(-Math.max(0, t - 7) * 0.045); const m = fbm(X * 1.3 + 1, 2.2, Z * 1.3), c = fbm(X * 4.6, 7.1, Z * 4.6); out.L[p] *= 1 + k * ((m - 0.5) * 1.1 + (smooth(0.52, 0.7, c) - 0.25) * 0.42 * smooth(22, 9, t) + (n3(X * 13, 5, Z * 13) - 0.5) * 0.2 * smooth(15, 6, t)); }
  // 谷底的霧（在牠後面）
  for (const [X, Y, Z, rx, ry, k, l] of [[0.8, 2.0, -7, 8, 2.8, 0.7, 0.41], [-6.5, 0.5, -5.5, 5, 1.2, 0.4, 0.28], [7.5, 0.5, -5, 5, 1.3, 0.4, 0.28], [-1.5, 0.6, -12, 10, 1.6, 0.5, 0.31]]) { const q = project(cam, [X, Y, Z]); haze(out, q[0], q[1], rx * q[3], ry * q[3], k, l, q[2] - 1.5); }
  // 眼睛：先記下是哪幾個點，收尾以後再點亮
  const eyes = []; for (const e of S.eyes) { const q = project(cam, e), r = 0.085 * q[3] + 1.5; for (let y = Math.max(0, Math.floor(q[1] - r)); y <= Math.min(H - 1, q[1] + r); y++) for (let x = Math.max(0, Math.floor(q[0] - r)); x <= Math.min(W - 1, q[0] + r); x++) { const p = y * W + x; if (out.A[p] > 0) { if (out.A[p] >= 0.5) eyes.push(p); out.A[p] = 0; } } }
  if (seg === 'stay' && f >= 18 && f <= 29) { const t = (f - 18) / 11; for (const [i, e] of S.nostrils.entries()) { const q = project(cam, e); wisp(out, q[0] + (i ? -1 : 1) * t * 4 - t * 5, q[1] + 2 + t * 15, 4 + t * 10, 0.27 * Math.sin(Math.min(1, t * 1.25) * Math.PI), 4 + i * 7 + t * 0.9, q[2] - 0.5); } }
  if (seg === 'out') {
        if (f >= SPEW) { const q = project(cam, B.body(poseOut(SPEW + 1)).mouth); venom(out, f - SPEW, q[0], q[1]); }
  }
  finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.7);
  const fade = seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1;
  for (let p = 0; p < N; p++) if (out.L[p] > CAP) out.L[p] = CAP; for (const p of eyes) if (out.A[p] < 0.04) out.L[p] = fade;
  return out;
}
module.exports = { id: 'lindworm', RAMP, KEY, SEG, FX: 'dust', draw, pose, camOf };
