'use strict';
/*
 * 選角動畫：女妖（淡藍）
 *   登場 50 格：深夜，從屋裡往窗外看，玻璃上都是雨。看久了才發現外面站著一個人；一隻白蝴蝶停上窗框
 *   停留 32 格（頭尾接得起來）：面紗輕輕飄，淚痕發著微光，雨珠往下滑，蝴蝶慢慢開合翅膀
 *   出戰 15 格：她把手貼上玻璃，玻璃從掌心裂開，收黑
 * 造型照對戰中的樣子：黑色蕾絲喪服、從頭頂罩下來的黑面紗、看不到臉，只有兩道淡藍的淚痕、蒼白的手。
 */
const E = require('./engine.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, Scene, T, project, lerp3, knee, tex, norm3 } = E;
const RAMP = ['#05060a', '#0a0c14', '#111622', '#1a2233', '#263148', '#354560', '#495c78', '#617694', '#7e93b0', '#a1b4cc', '#cad8e8', '#eff5fb'], KEY = ['#2a4c72', '#5a98c6', '#bfe4ff', '#e2f4ff', '#ffffff'];
const SEG = { in: 50, stay: 32, out: 15 }, TAU = Math.PI * 2, ZB = -0.36;      // ZB：她站在玻璃外面多遠
const TOUCH = 5, CRACK = [8, 9, 10];
function camAt(t) { t = Math.min(48, Math.floor(t / 4) * 4); const k = smooth(-8, 48, t);      // 推近是半秒一步
  return { p: [0, mix(1.52, 1.55, k), mix(3.0, 2.45, k)], look: [0, mix(1.52, 1.55, k), 0], fov: 26 }; }

// ================================================================ 她
function lady(P) {
  const S = new Scene(), w = P.wind, lean = P.lean || 0, sw = (y, k) => Math.sin(w + y * 5 + (k || 0)) * 0.6 + Math.sin(w * 2 + y * 9 + (k || 0) * 1.7) * 0.22;
  const HEM = (a) => -0.425 - 0.05 * Math.cos(a) - 0.014 * Math.abs(Math.sin(a * 10));      // 面紗下緣：前面長一點，一圈波浪
  // 面紗：很薄。臉的地方透出底下的陰影，鼻梁、顴骨只有一點點起伏；兩道淚痕從眼睛往下，越往下越細
  const VEIL = S.mat({ a: 0.3, s: 0.1, p: 7, b: 0.006, snow: 0, tex: (x, y, z) => {
    const a = Math.atan2(x, z), th = n3(x * 90, y * 90, z * 90), hem = smooth(0.05, 0.012, y - HEM(a)), dots = Math.sin(a * 40) * Math.sin(y * 150), l = hem * (0.5 + 0.5 * dots) + smooth(0.006, 0.002, Math.abs(y - HEM(a) - 0.052)); let em = 0, face = 0;
    if (z > 0.02) {
      face = Math.exp(-Math.pow(x / 0.072, 4) - Math.pow((y + 0.03) / 0.105, 4)); const eye = Math.exp(-Math.pow((Math.abs(x) - 0.041) / 0.021, 2) - Math.pow((y - 0.004) / 0.013, 2)); face = Math.max(face * 0.72, eye * 0.97);
      for (const k of [1, -1]) { const u = -(y + 0.006), L = 0.215 + k * 0.018; if (u < -0.012 || u > L) continue; const wob = k * (0.0405 + Math.max(0, u - 0.03) * 0.1) + (n3(u * 26, k * 3 + 5, 1) - 0.5) * 0.013 * smooth(0, 0.05, u), q = u / L; let bead = 0; for (let i = 0; i < 3; i++) { const c = ((i / 3 + (k > 0 ? 0.13 : 0) + P.flow) % 1), dy = (u - c * L) / 0.011; bead = Math.max(bead, Math.exp(-dy * dy * (dy > 0 ? 2.2 : 0.35)) * Math.sin(Math.min(1, c * 5) * Math.PI / 2) * (1 - c * 0.5)); }
        const well = Math.exp(-Math.pow((u + 0.001) / 0.008, 2)), wd = 0.0028 + 0.0026 * bead + 0.006 * well, d = Math.abs(x - wob) / wd; if (d < 2.6) em = Math.max(em, (d < 1 ? 0.27 + 0.42 * Math.max(bead, well * 0.8) : 0.13 * (2.6 - d) / 1.6) * P.tear * (1 - smooth(0.55, 1, q) * 0.8)); }
    }
    tex(th * 0.4 + l * 1.4, (0.8 + th * 0.25) * (1 - face) + l * 0.75, em); } });
  const GOWN = S.mat({ a: 0.17, s: 0.08, p: 9, b: 0.008, snow: 0, tex: (x, y, z) => { const a = Math.atan2(x, z), d = Math.sin(a * 16 + Math.sin(y * 40)) * Math.sin(y * 62), seam = smooth(0.09, 0.03, Math.abs(a)) * (0.5 + 0.5 * Math.sin(y * 120)); tex(d * 0.5 + seam, 0.82 + d * 0.22 + seam * 0.5); } });
  const SLEEVE = S.mat({ a: 0.18, s: 0.08, p: 9, b: 0.008, snow: 0, tex: (x, y, z) => { const l = Math.sin(y * 70) * Math.sin(Math.atan2(x, z) * 6); tex(l * 0.6, 0.85 + l * 0.35); } }), CUFF = S.mat({ a: 0.42, b: 0.01, snow: 0, tex: (x, y, z) => { const l = Math.abs(Math.sin(Math.atan2(x, z) * 6)); tex(l, 0.55 + l * 0.7); } }), SKIN = S.mat({ a: 0.44, s: 0.12, p: 9, snow: 0, b: 0.004, tex: (x, y, z) => { const g = n3(x * 120, y * 60, z * 120); tex(g, 0.85 + g * 0.3); } });
  const base = new T(null, [P.x || 0, 1.36, ZB + lean * 0.006]), head = base.at([0, 0.36, 0.012 + lean * 0.005], lean * 0.6 + (P.nod || 0), P.turn || 0, P.tilt || 0), br = P.breath || 0;
  // 上身收腰、長裙從腰往外散
  S.group(0.05); S.turn(base, -1.2, 0.13, 1, 0.74, (y, a) => { const bust = 0.128 + 0.012 * Math.exp(-Math.pow((y + 0.02) / 0.06, 2)) * Math.max(0, Math.cos(a)), waist = 0.092 + 0.036 * smooth(-0.24, -0.05, y); return (y > -0.24 ? Math.min(bust, waist) : 0.092 + 0.34 * smooth(-0.24, -0.62, y) + Math.sin(a * 11 + sw(y)) * 0.014 * smooth(-0.26, -0.4, y)) * (1 - 0.5 * smooth(0.07, 0.13, y)) + br * 0.002; }, GOWN, 1.3);
  S.cone(base.p([0.13, 0.095, 0]), base.p([0.165, 0.075, 0]), 0.052, 0.054, SLEEVE); S.cone(base.p([-0.13, 0.095, 0]), base.p([-0.165, 0.075, 0]), 0.052, 0.054, SLEEVE);
  // 面紗：頭頂 → 順著臉旁滑下來 → 搭在肩上 → 胸前收成一個尖。越往下褶越深
  const nose = (y, a) => 0.019 * Math.exp(-Math.pow(a / 0.15, 2) - Math.pow((y + 0.032) / 0.028, 2)) + 0.007 * Math.exp(-Math.pow(a / 0.7, 2) - Math.pow((y - 0.03) / 0.018, 2)) + 0.008 * Math.exp(-Math.pow(a / 0.3, 2) - Math.pow((y + 0.108) / 0.022, 2)) - 0.009 * Math.exp(-Math.pow((Math.abs(a) - 0.42) / 0.2, 2) - Math.pow((y - 0.002) / 0.02, 2));
  S.group(0); const V = S.turn(head, -0.5, 0.152, 1, 0.95, (y, a) => {
    const sa = Math.abs(Math.sin(a)), dome = y > 0 ? 0.108 * Math.pow(Math.max(0, 1 - Math.pow(y / 0.152, 2.1)), 0.52) : 0.108, d = Math.max(0, -y), fall = 0.019 * smooth(0.02, 0.16, d) + 0.1 * smooth(0.145, 0.3, d) * (0.32 + 0.68 * sa) + 0.03 * smooth(0.28, 0.46, d);
    const f = smooth(0.0, 0.4, d), pl = smooth(0.12, 0.02, y) * 0.0022, fold = (Math.sin(a * 8 + 0.6 + sw(y, 1) * 0.8) * 0.55 + Math.sin(a * 15 + sw(y, 2) * 1.1) * 0.45) * (0.0012 + pl + 0.0152 * f), wave = sw(y, a * 0.7) * 0.016 * smooth(0.12, 0.45, d);
    return dome + fall + fold + wave + (y > -0.16 && y < 0.09 ? nose(y, a) : 0); }, VEIL, 0.62); V.hem = HEM;
  // 頭側別著幾朵黑玫瑰，面紗從那裡垂下來
  const ROSE = S.mat({ a: 0.2, s: 0.16, p: 8, b: 0.02, snow: 0, tex: (x, y, z) => { const r = Math.hypot(x, y), q = Math.sin(r * 520 + Math.atan2(y, x) * 2); tex(q, 0.75 + q * 0.4); } });
  for (const [x, y, z, r] of [[-0.066, 0.108, 0.062, 0.027], [-0.032, 0.137, 0.052, 0.023], [-0.094, 0.075, 0.046, 0.02], [-0.07, 0.138, 0.02, 0.019], [-0.112, 0.045, 0.03, 0.013]]) { S.group(0.004); const c = head.at([x, y, z], -34, -28, 0); S.ell(c, [r, r, r * 0.62], ROSE); for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + x * 30; S.ell(c.at([Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66, -r * 0.16]), [r * 0.52, r * 0.52, r * 0.4], ROSE); } }
  // 手：平常交疊在身前；出戰的時候右手（畫面左邊）貼上玻璃
  const arm = (s, hand, up) => { const sh = base.p([s * 0.168, 0.07, 0.01]), el = knee(sh, hand, 0.235, 0.22, up ? [s * 0.9, -0.8, 0.1] : [s * 1, -0.25, -0.3]); S.group(0.03); S.cone(sh, el, 0.052, 0.042, SLEEVE); S.cone(el, lerp3(el, hand, 0.84), 0.042, 0.032, SLEEVE); S.group(0); S.cone(lerp3(el, hand, 0.6), lerp3(el, hand, 0.76), 0.031, 0.04, CUFF); };
  const rest = [[0.036, -0.2, 0.165], [-0.034, -0.186, 0.172]].map((v) => base.p(v)), fold = (c, s, z) => { S.group(0.008); S.ell(new T(null, c).at([s * -0.004, 0, 0.012 + z], 0, 0, s * 68), [0.025, 0.043, 0.015], SKIN); S.group(0.0015); for (let j = 0; j < 4; j++) { const l = [0.82, 1.04, 1, 0.74][j], p = E.add3(c, [s * -0.024, 0.0175 - j * 0.0138, 0.02 + z]), q = E.add3(p, [s * -0.031 * l, -0.009 - j * 0.0012, 0.005]); S.cone(p, q, 0.0074, 0.0064, SKIN); S.cone(q, E.add3(q, [s * -0.025 * l, -0.014, -0.004]), 0.0064, 0.0032, SKIN); } };      // 手指長短不一、指尖收細，疊在上面的手移開時才不會像被切平
  arm(1, rest[0]); fold(rest[0], 1, -0.004);
  if (P.hand <= 0) { arm(-1, rest[1]); fold(rest[1], -1, 0.02); }
  else {
    const k = P.hand, on = [-0.222, 1.545, -0.032], w0 = lerp3(lerp3(rest[1], [-0.26, 1.33, -0.17], smooth(0, 0.6, k)), on, smooth(0.35, 1, k)), sp = smooth(0.55, 1, k); arm(-1, w0, true);
    const F = new T(null, w0).at([0, 0, 0], mix(-55, 0, sp), 0, 8); S.group(0.012); S.box(F.at([0, 0.05, 0]), [0.038, 0.046, 0.013], 0.012, SKIN); S.cone(F.p([0, -0.02, -0.004]), F.p([0, 0.02, 0]), 0.021, 0.025, SKIN);
    const fin = [[-0.03, 0.092, -16, 0.066, 0.0085], [-0.0105, 0.099, -5, 0.08, 0.009], [0.0105, 0.098, 4, 0.076, 0.009], [0.029, 0.09, 14, 0.058, 0.0078], [0.04, 0.036, 50, 0.056, 0.0096]];
    for (const [x, y, a, l, r] of fin) { const g = (a * (0.35 + 0.95 * sp)) * Math.PI / 180, b = F.p([x, y, 0]), m = F.p([x + Math.sin(g) * l * 0.52, y + Math.cos(g) * l * 0.52, 0.01 * (1 - sp)]), t = F.p([x + Math.sin(g) * l, y + Math.cos(g) * l, 0.004]); S.cone(b, m, r, r * 0.92, SKIN); S.cone(m, t, r * 0.92, r * 0.7, SKIN); }
    S.palm = F.p([0, 0.06, 0]);
  }
  S.head = head; return S;
}

// ================================================================ 玻璃上的雨
const drops = [], runs = []; { const r = rng(515); for (let i = 0; i < 620; i++) drops.push({ x: r(), y: r(), s: 0.7 + Math.pow(r(), 3) * 2.6, k: r() }); for (let i = 0; i < 17; i++) runs.push({ x: r(), p: r(), n: r() < 0.35 ? 2 : 1, s: 1.5 + r() * 1.5, w: r() * 9, len: 40 + r() * 90 }); }
// 裂痕：從掌心往外的折線，和一圈一圈接起來的短線
let web = null; function crackWeb() {
  const r = rng(77), n = 13, ray = []; for (let i = 0; i < n; i++) { let a = (i + 0.5 * r()) / n * TAU, d = 9, x = Math.cos(a) * d, y = Math.sin(a) * d; const pts = [[x, y]]; while (d < 460) { const s = 14 + r() * 26 + d * 0.13; a += (r() - 0.5) * 0.36; x += Math.cos(a) * s; y += Math.sin(a) * s; d = Math.hypot(x, y); pts.push([x, y]); } ray.push(pts); }
  const segs = []; ray.forEach((p) => { for (let i = 0; i + 1 < p.length; i++) { segs.push([p[i], p[i + 1], 1]); if (r() < 0.32) { const a = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]) + (r() < 0.5 ? 0.6 : -0.6), l = 14 + r() * 40; segs.push([p[i], [p[i][0] + Math.cos(a) * l, p[i][1] + Math.sin(a) * l], 0.6]); } } });
  for (const rad of [22, 48, 92, 160]) for (let i = 0; i < n; i++) { if (r() < 0.28) continue; const at = (p) => { let k = 0; while (k + 1 < p.length - 1 && Math.hypot(...p[k + 1]) < rad) k++; const a = Math.hypot(...p[k]), b = Math.hypot(...p[k + 1]); return lerp3([...p[k], 0], [...p[k + 1], 0], clamp((rad * (0.9 + 0.25 * r()) - a) / (b - a || 1))); }; segs.push([at(ray[i]), at(ray[(i + 1) % n]), 0.7]); }
  return { segs, ray: ray.map((p) => Math.atan2(p[2][1], p[2][0])).sort((a, b) => a - b) };
}

// ================================================================ 蝴蝶：一片一片的翅膀，open = 張開多少
function butterfly(out, x, y, s, open, tilt, k) {
  const c = Math.cos(tilt), n = Math.sin(tilt), wx = Math.max(0.12, open), px = (X, Y, l) => { X = Math.round(X); Y = Math.round(Y); if (X >= 0 && Y >= 0 && X < W && Y < H) { out.L[Y * W + X] = l * k; out.A[Y * W + X] = 0; } };
  for (let j = -Math.ceil(s * 1.2); j <= s * 1.2; j++) for (let i = -Math.ceil(s * 1.2); i <= s * 1.2; i++) {
    const u0 = (i * c + j * n) / s, v = (-i * n + j * c) / s, u = Math.abs(u0) / wx, r = Math.hypot(u, v), th = Math.atan2(-v, u) * 180 / Math.PI; let R = 0;      // th：往外 0 度、往上 90 度
    if (th > 2 && th < 82) R = 1.06 * Math.pow(Math.sin((th - 2) / 80 * Math.PI), 0.55) * (0.82 + 0.2 * Math.cos((th - 38) / 57)); else if (th <= 2 && th > -80) R = 0.7 * Math.pow(Math.sin((2 - th) / 82 * Math.PI), 0.5) * (1 + (th < -40 && th > -58 ? 0.2 : 0));
    if (r > R) continue; const e = r / R, vein = Math.abs(((th + 90) % 17) - 8.5) < 1.6 && r > 0.25, spot = Math.hypot(u - 0.62, v + 0.4) < 0.1 || Math.hypot(u - 0.42, v - 0.32) < 0.08; px(x + i, y + j, (e > 0.86 ? 0.42 : spot ? 0.4 : vein ? 0.72 : 0.95) * (0.62 + 0.38 * open));
  }
  for (let i = -7; i <= 6; i++) { const q = i / 12 * s, w = i > -5 && i < 3 ? 1 : 0; for (let d = 0; d <= w; d++) px(x - q * n + d * c, y + q * c + d * n, 0.13); }
  for (const d of [1, -1]) for (let i = 1; i <= 5; i++) { const q = -0.5 * s - i * s * 0.09, e = d * i * i * s * 0.013; px(x - q * n * 1 + e * c, y + q * c + e * n, 0.2); }
}

function draw(seg, f, o) {
  o = o || {}; web = web || crackWeb(); const out = E.frame(), t = seg === 'in' ? f : SEG.in, cam = camAt(t), loop = seg === 'in' ? (f - SEG.in) / SEG.stay : f / SEG.stay;      // 雨和風：登場接到停留是連著的
  const P = { flow: ((loop % 1) + 1) % 1, wind: loop * TAU, tear: 1, hand: 0, lean: 0, nod: 0, turn: 0, tilt: 0 };
  let vis = 1; if (seg === 'in') { vis = smooth(11, 38, f); P.tear = smooth(33, 46, f); P.tilt = -3 * smooth(30, 48, f); P.nod = 6 * (1 - smooth(24, 46, f)); } else P.tilt = -3;
  if (seg === 'stay') { P.breath = 0.5 - 0.5 * Math.cos(loop * TAU); P.tear = 0.86 + 0.14 * Math.cos(loop * TAU); P.tilt = -3 + Math.sin(loop * TAU) * 0.7; }
  if (seg === 'out') { P.hand = clamp((f + 0.6) / (TOUCH + 0.2)); P.lean = 9 * smooth(3, 9, f); P.tilt = mix(-3, 5, smooth(1, 8, f)); }
  // 外面：霧裡一片月光，遠遠的矮樹和欄杆
  const hz = project(cam, [0, 0.9, -9])[1], sc = project(cam, [0, 1.5, -9])[3], moon = project(cam, [0.3, 2.05, -9]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - moon[0]) / (3.1 * sc), v = (y - moon[1]) / (2.3 * sc), g = Math.exp(-u * u - v * v), c = fbm(x / 84 + 2, y / 58, 1.7), hed = hz - (0.42 + fbm(x / 40, 3, 1) * 0.55 + fbm(x / 9, 6, 1) * 0.16) * sc; let l = 0.22 + g * 0.45 + (c - 0.5) * 0.22 * (0.5 + g);
    if (y > hed) l = mix(l, 0.19 + (c - 0.5) * 0.08, smooth(0, 12, y - hed) * 0.8); const fx = ((x - 320) / sc + 40.13) % 0.34, fy = (y - hz) / sc; if (fy > -0.42 && (fx < 0.034 || Math.abs(fy + 0.3) < 0.018)) l = mix(l, 0.13, 0.62); l = mix(l, 0.33, smooth(hz - 20, H + 60, y) * 0.4); out.L[y * W + x] = l;
  }
  const bg = Float32Array.from(out.L), S = lady(P), dep = seg === 'out' ? smooth(0, TOUCH, f) : 0;
  E.render(S, cam, { ss: o.ss || 1, key: { d: [-0.75, 0.55, 0.62], i: 1.15, soft: 7 }, fill: { d: [0.75, 0.15, 0.7], i: 0.34 }, rim: { d: [0.3, 0.5, -0.8], i: 1.7 }, amb: 0.34, far: 20 }, out);
  // 一開始她跟霧是同一個顏色，慢慢才看得出來
  for (let p = 0; p < N; p++) { const m = out.M[p] / 255; if (m > 0) { const k = m * vis; out.L[p] = mix(bg[p], out.L[p], k); out.A[p] *= vis; } }
  // 雨絲（外面，很淡）
  { const r = rng(900 + (seg === 'in' ? f + 1000 : seg === 'stay' ? f : f + 500)); for (let i = 0; i < 9; i++) { const x = 180 + r() * 280, y = r() * H * 0.8, l = 16 + r() * 22; for (let j = 0; j < l; j++) { const X = Math.round(x - j * 0.12), Y = Math.round(y + j); if (X >= 0 && X < W && Y < H) out.L[Y * W + X] += 0.06; } } }

  // ---- 玻璃：雨珠像小透鏡（上下顛倒的亮光）、往下滑的水痕、起霧的邊
  const G = [project(cam, [-0.45, 2.3, 0]), project(cam, [0.45, 1.1, 0])], gx0 = G[0][0], gx1 = G[1][0], gy0 = G[0][1], gy1 = G[1][1], gw = gx1 - gx0, gh = gy1 - gy0, ox = new Float32Array(N), oy = new Float32Array(N), li = new Float32Array(N), kk = gw / 250;
  const lens = (cx, cy, r, tall) => { for (let y = Math.max(0, Math.floor(cy - r * tall)); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) { const a = (x + 0.5 - cx) / r, b = (y + 0.5 - cy) / (y < cy ? r * tall : r), q = a * a + b * b; if (q > 1) continue; const p = y * W + x; ox[p] = -a * r * 5; oy[p] = -b * r * 6; li[p] = (b > 0.25 ? 0.13 : b < -0.2 ? -0.1 : 0) + (q > 0.7 ? -0.03 : 0); } };
  for (const r of runs) { const y = gy0 + (((r.p + loop * r.n) % 1 + 1) % 1) * (gh + 60) - 20, X = (yy) => gx0 + r.x * gw + Math.sin(yy / 23 + r.w) * 2.4 + Math.sin(yy / 9 + r.w * 2) * 0.8; for (let j = 0; j < r.len * kk; j++) { const Y = Math.round(y - j), xx = X(Y); if (Y < 0 || Y >= H) continue; for (let i = -1; i <= 1; i++) { const x = Math.round(xx) + i, p = Y * W + x; if (x < 0 || x >= W) continue; ox[p] = i * 5; li[p] += (i === 1 ? 0.06 : i === -1 ? -0.05 : 0.02) * (1 - j / (r.len * kk)); } } lens(X(y), y, r.s * kk, 1.5); }
  for (const d of drops) lens(gx0 + d.x * gw, gy0 + d.y * gh, d.s * kk, 1.15);
  // 裂痕：每一塊碎玻璃往外錯開一點點
  let stage = 0, C = null; if (seg === 'out' && f >= CRACK[0]) { stage = f >= CRACK[2] ? 3 : f >= CRACK[1] ? 2 : 1; C = project(cam, S.palm); const rad = [70, 170, 520][stage - 1]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = x - C[0], b = y - C[1], d = Math.hypot(a, b); if (d > rad || d < 12) continue; const g = Math.atan2(b, a); let i = 0; while (i < web.ray.length && web.ray[i] < g) i++; const h = Math.sin(i * 12.9 + (d > 92 ? 3 : 0) + (d > 48 ? 5 : 0)) * 43758.5, q = h - Math.floor(h), p = y * W + x; ox[p] += Math.cos(q * TAU) * 4.5 * stage * 0.6; oy[p] += Math.sin(q * TAU) * 4.5 * stage * 0.6; li[p] += (q - 0.5) * 0.07; } }
  const L0 = Float32Array.from(out.L), A0 = Float32Array.from(out.A), pick = (B, x, y) => B[Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))];
  const breath = seg === 'out' ? smooth(TOUCH - 1, TOUCH + 2, f) * (1 - smooth(10, 14, f) * 0.3) : 0, PC = S.palm ? project(cam, S.palm) : null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; let l = ox[p] || oy[p] ? pick(L0, x + ox[p], y + oy[p]) : L0[p]; out.A[p] = ox[p] || oy[p] ? pick(A0, x + ox[p] * 0.3, y + oy[p] * 0.3) * 0.8 : A0[p]; l += li[p];
    const ex = Math.min(x - gx0, gx1 - x) / gw, ey = (gy1 - y) / gh, fogK = clamp(smooth(0.1, 0, ex + (fbm(x / 20, y / 26, 9) - 0.5) * 0.08) * 0.3 + smooth(0.24, 0, ey + (fbm(x / 26, y / 18, 4) - 0.5) * 0.12) * 0.42) + (seg === 'in' ? (1 - smooth(6, 36, f)) * 0.3 * fbm(x / 60, y / 80, 2) : 0); l = mix(l, 0.4, fogK);
    if (breath && PC) { const a = (x - PC[0]) / 58, b = (y - PC[1]) / 66, q = 1 - a * a - b * b; if (q > 0 && out.M[p] < 128) l = mix(l, 0.52, smooth(0, 0.7, q + (fbm(x / 9, y / 9, 3) - 0.5) * 0.5) * 0.36 * breath); }
    out.L[p] = l;
  }
  if (stage) { const rad = [70, 170, 520][stage - 1]; for (const [a, b, w] of web.segs) { const da = Math.hypot(a[0], a[1]), db = Math.hypot(b[0], b[1]); if (Math.min(da, db) > rad) continue; const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.4); for (let i = 0; i <= n; i++) { const x = Math.round(C[0] + mix(a[0], b[0], i / n)), y = Math.round(C[1] + mix(a[1], b[1], i / n)); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || Math.hypot(x - C[0], y - C[1]) > rad) continue; const p = y * W + x, g = n3(x / 7, y / 7, 2); out.L[p] = Math.max(out.L[p], (0.5 + g * 0.5) * w); out.L[p + W + 1] *= 0.6; if (w === 1 && da < 60) out.L[p + 1] = Math.max(out.L[p + 1], 0.62); } } }

  // ---- 屋裡：窗框、窗台、窗簾，都很暗，只有朝窗戶的那一邊沾到一點光
  const bars = []; { const X = (x) => project(cam, [x, 1.5, 0.02])[0], Y = (y) => project(cam, [0, y, 0.02])[1]; bars.push([X(-0.15), 0, 0.013, H], [X(0.15), 0, 0.013, H]); for (const y of [1.97, 1.335]) bars.push([W / 2, Y(y), gw, 0.013]); }
  const bw = 0.0105 * G[0][3], sill = project(cam, [0, 1.115, 0.1])[1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; let cover = 0, l = 0; for (const b of bars) { const vert = b[3] === H, d = vert ? x + 0.5 - b[0] : y + 0.5 - b[1]; if (Math.abs(d) < bw * (vert ? 1 : 0.9)) { const k = d / bw; cover = 1; l = Math.max(l, 0.07 + (k > 0.45 ? 0.16 : k < -0.5 ? 0.1 : 0.02) + (n3(x / (vert ? 2 : 14), y / (vert ? 14 : 2), 3) - 0.5) * 0.05); } }
    const e = Math.max(gx0 + 5 - x, x - gx1 + 5); if (e > 0) { cover = 1; const k = smooth(0, 13 * kk, e); l = mix(0.26, 0.075, k) + (n3(x / 2, y / 17, 5) - 0.5) * 0.04; }
    if (y > sill) { cover = 1; const d = y - sill; l = d < 7 ? 0.36 - d * 0.018 : d < 11 ? 0.06 : 0.1 * (1 - smooth(11, 40, d)) + 0.03; l *= 1 - 0.55 * smooth(60, 190, Math.abs(x - 320)); }
    const cx = x < 320 ? gx0 - x : x - gx1, cu = cx + 6 * kk + Math.sin(y / 61 + (x < 320 ? 0 : 2)) * 7 - smooth(0.2, 1, y / H) * 10;      // 窗簾：一道一道的褶
    if (cu > 0) { const q = cu / (15 * kk) + Math.sin(y / 88) * 0.35 + fbm(cu / 60, y / 160, 2) * 1.6, fo = 0.5 + 0.5 * Math.sin(q * 2.3), near = Math.exp(-cu / (58 * kk)); l = 0.035 + fo * (0.05 + 0.25 * near) + (n3(x / 2, y / 5, 8) - 0.5) * 0.03; if (y > sill + 4) l *= 0.8; cover = 1; if (cu < 2.4) l = 0.3 * (0.6 + 0.4 * fo); }
    if (cover) { out.L[p] = l; out.A[p] = 0; }
  }
  // 蝴蝶
  const B0 = project(cam, [0.215, 1.392, 0.03]), bs = 13 * kk; let bx = B0[0] + 1, by = B0[1], op = 1, ti = 0.32, show = 1;
  if (seg === 'in') { const k = clamp((f - 27) / 17), q = 1 - k; if (f < 27) show = 0; bx += Math.sin(q * 5.2) * 62 * q + q * 74; by += -q * 128 + Math.sin(q * 9) * 15 * q; op = f < 44 ? [1, 0.55, 0.16, 0.6][f % 4] : [0.3, 0.7, 1, 1, 0.8, 0.9][Math.min(5, f - 44)]; ti = 0.32 + Math.sin(q * 8) * 0.5 * q; }
  else if (seg === 'stay') { const u = loop; op = 0.64 + 0.36 * Math.cos(u * TAU); if (u > 0.62 && u < 0.72) op = Math.min(op, 0.4); }
  else { const q = clamp((f - CRACK[0] + 1) / 5); op = f < CRACK[0] - 1 ? 1 : [0.2, 1, 0.5][f % 3]; bx += q * 40; by -= q * 95; if (f > 12) show = 0; }
  if (show) butterfly(out, bx, by, bs, op, ti, 0.92);

  const fade = seg === 'in' ? Math.min(1, Math.ceil((f + 1) / 8 * 6) / 6) : seg === 'out' ? (f >= 12 ? [0.6, 0.28, 0][f - 12] : 1) : 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, a = (x - 320) / 320, b = (y - 170) / 220, d = clamp(1.08 - Math.pow(Math.abs(a), 2.6) * 0.7 - b * b * 0.2); out.L[p] = clamp(out.L[p] * d * fade); out.A[p] = clamp(out.A[p] * fade); }
  return out;
}
module.exports = { id: 'banshee', RAMP, KEY, SEG, draw };
