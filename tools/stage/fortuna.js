'use strict';
/*
 * 選角動畫：福爾圖娜（金）——她不出現，畫面裡只有一座巨大的時鐘、一架天秤（使用者 2026-12-27 指定）
 *   登場 48 格：黑暗裡只有金色的指針在飛快地轉，看不到鐘面；越轉越慢，光慢慢亮起，鐘面浮現。鏡頭往後退，天秤從黑暗裡出現，兩邊大幅搖擺，最後停在平衡——一邊放著一枚金幣，另一邊是空的，卻是平的
 *   停留 32 格（頭尾接得起來）：秒針每 8 格往前跳一下，又被拉回原位；天秤很慢地一高一低；齒輪慢慢轉
 *   出戰 15 格：天秤往金幣那邊整個沉下去，同一刻三根指針轉到十二點停住，鐘面亮起一次，收黑，最後只剩停在十二點的金色指針
 * 金色只有：三根指針、金幣、天秤的細鍊、鐘面外圈一點反光。模型在 fortuna-body.js。
 */
const E = require('./engine.js'), B = require('./fortuna-body.js'), { finish } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, norm3, add3, len3, project } = E;
const RAMP = ['#050403', '#0b0a08', '#14110e', '#1f1b17', '#2e2923', '#403a32', '#575045', '#716a5d', '#918a7c', '#b3ada0', '#d6d2c8', '#f7f5ef'], KEY = ['#5b3b0a', '#a87316', '#f0b838', '#ffe08e', '#fffbe6'];
const SEG = { in: 48, stay: 32, out: 15 }, TAU = Math.PI * 2, C = [0, 1.12, -3.8], YB = 0.212, LAST = 40;      // C：鐘面的圓心；YB：天秤底座多高
const STOPF = 32, SINK = 6;      // 登場第幾格指針停下來；出戰第幾格天秤沉到底、指針敲在十二點
function camAt(f) { const k = smooth(4, 43, Math.min(LAST, Math.floor(f / 4) * 4)); return { p: [0, mix(1.36, 1.76, k), mix(2.0, 5.0, k)], look: [0, mix(1.12, 1.255, k), mix(-3.8, -0.2, k)], fov: 26 }; }
function basis(cam) { const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360); return (x, y) => { const a = (x - W / 2) / foc, b = -(y - H / 2) / foc; return norm3([f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b]); }; }

// ================================================================ 時鐘：照高度打光。光從左上來
const K = norm3([-0.46, 0.62, 0.62]), HV = norm3([K[0], K[1], K[2] + 1]), SS = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
const shade = (hx, hy, h, e, a, sp) => { let nx = -(hx - h) / e, ny = -(hy - h) / e, nz = 1; const l = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= l; ny *= l; nz *= l; return a * (0.26 + 0.86 * Math.max(0, nx * K[0] + ny * K[1] + nz * K[2])) + sp * a * Math.pow(Math.max(0, nx * HV[0] + ny * HV[1] + nz * HV[2]), 26); };
const pool = (x, y) => 0.42 + 0.72 * Math.exp(-((x + 0.25) * (x + 0.25) * 0.42 + (y - 0.45) * (y - 0.45) * 0.62));
const cache = new Map();
// 不會動的部分（一個鏡頭位置算一次）：out.L 亮度、out.H 這一點有幾成是中間挖空的地方、out.G 外圈的金色反光
function clock(cam) {
  const key = cam.p.join(); if (cache.has(key)) return cache.get(key); if (cache.size > 1) cache.clear(); const ray = basis(cam), L = new Float32Array(N), HO = new Float32Array(N), GO = new Float32Array(N), X = new Float32Array(N), Y = new Float32Array(N), e = 0.006;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    let l = 0, h = 0, g = 0; for (const [a, b] of SS) { const d = ray(x + a, y + b), t = (C[2] - cam.p[2]) / d[2], u = d[0] * t + cam.p[0] - C[0], v = d[1] * t + cam.p[1] - C[1]; X[p] += u / 4; Y[p] += v / 4; let F = B.face(u, v); const r = Math.hypot(u, v); if (r > B.R.out) { l += 0.035 + 0.07 * Math.exp(-Math.pow(Math.max(0, r - B.R.out) / 0.5, 2)); continue; } if (F.hole) { h++; continue; } const h0 = F.h, al = F.a, gd = F.gold; F = B.face(u + e, v); const hx = F.hole ? h0 - 0.02 : F.h; F = B.face(u, v + e); const hy = F.hole ? h0 - 0.02 : F.h; l += shade(hx, hy, h0, e, al, r > B.R.bez || r < B.R.inn ? 0.9 : 0.25) * pool(u, v); if (gd) g += Math.exp(-Math.pow((Math.atan2(u, v) + 0.62) / 0.3, 2)); }
    L[p] = l / 4; HO[p] = h / 4; GO[p] = g / 4;
  }
  // 鐘在後面，稍微失焦一點點（字還是認得出來），天秤才跳得出來
  const o = { L: soft(L, 0.7), HO, GO, X, Y }; cache.set(key, o); return o;
}
// 齒輪：挖空的地方才看得到，比較深、比較暗，上緣和左緣有鐘面投下來的影子
const soft = (s, k) => { const d = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X0 = x + i, Y0 = y + j; if (X0 < 0 || Y0 < 0 || X0 >= W || Y0 >= H) continue; const w = (2 - Math.abs(i)) * (2 - Math.abs(j)); v += s[Y0 * W + X0] * w; n += w; } d[y * W + x] = mix(s[y * W + x], v / n, k); } return d; };
let gcache = { k: '' }; function wheels(cam, c, t) {
  const key = cam.p.join() + '|' + t.toFixed(4); if (gcache.k === key) return gcache.v; const ray = basis(cam), O = new Float32Array(N), e = 0.006; for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { if (c.HO[p] <= 0) continue; let l = 0; for (const [a, b] of SS) { const d = ray(x + a, y + b), k = (C[2] - 0.14 - cam.p[2]) / d[2], u = d[0] * k + cam.p[0] - C[0], v = d[1] * k + cam.p[1] - C[1], sh = smooth(0.02, 0.26, B.R.hole - Math.hypot(u - 0.1, v + 0.13)); let G = B.gears(u, v, t); if (G.h < -1) { l += 0.03 + 0.02 * sh; continue; } const h = G.h, al = G.a; G = B.gears(u + e, v, t); const hx = Math.max(-0.02, G.h); G = B.gears(u, v + e, t); const hy = Math.max(-0.02, G.h); l += shade(hx, hy, h, e, al, 0.7) * pool(u, v) * (0.34 + 0.5 * sh); } O[p] = l / 4; }
  gcache = { k: key, v: soft(O, 0.8) }; return gcache.v;
}
// 三根指針疊到畫面上（z 由後到前）。an = [時, 分, 秒] 從十二點順時針幾弧度；mo = 這一格各轉了多少（糊掉）；k 多亮；sh 影子多深（只落在鐘面上，挖空的地方沒有）
function hands(out, cam, an, mo, k, sh, hole) {
  const ray = basis(cam), bright = (h, u, v, a) => { const s = v > 0 ? 1 : -1, nx = Math.cos(a) * s * 0.55, ny = -Math.sin(a) * s * 0.55, q = Math.max(0, (nx * K[0] + ny * K[1] + K[2] * 0.8) / 1.05), gl = Math.exp(-Math.pow((u / h.L - 0.62) / 0.09, 2)) * (s * Math.cos(a) < 0 ? 0.25 : 0); return clamp(0.24 + 0.52 * q + gl); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; let s1 = 0; const A = [0, 0, 0], Q = [0, 0, 0]; let any = false;
    for (let j = 0; j < 4; j++) { const d = ray(x + SS[j][0], y + SS[j][1]); for (let i = 0; i < 3; i++) { const h = B.HANDS[i], t = (C[2] + h.z - cam.p[2]) / d[2], X = d[0] * t + cam.p[0] - C[0], Y = d[1] * t + cam.p[1] - C[1], r2 = X * X + Y * Y; if (r2 > h.L * h.L + 0.01) continue; const n = mo[i] > 0.02 ? 12 : 1; for (let m = 0; m < n; m++) { const a = an[i] - (n > 1 ? mo[i] * (m + j / 4) / n : 0), c = Math.cos(a), s = Math.sin(a), u = X * s + Y * c, v = X * c - Y * s; if (h.f(u, v) < 0) { A[i] += 1 / n / 4; Q[i] += bright(h, u, v, a) / n / 4; any = true; } } }
      if (sh > 0) { const t = (C[2] - cam.p[2]) / d[2], X = d[0] * t + cam.p[0] - C[0], Y = d[1] * t + cam.p[1] - C[1]; if (X * X + Y * Y < 2.8) for (let i = 0; i < 3; i++) { if (mo[i] > 0.05) continue; const h = B.HANDS[i], X1 = X - h.z * 0.75, Y1 = Y + h.z * 1.0, c = Math.cos(an[i]), s = Math.sin(an[i]); if (h.f(X1 * s + Y1 * c, X1 * c - Y1 * s) < 0.004) { s1 += 0.25; break; } } } }
    if (s1 > 0) out.L[p] *= 1 - 0.6 * sh * s1 * (1 - hole[p]); if (!any) continue; for (let i = 0; i < 3; i++) { if (A[i] <= 0) continue; const a = Q[i] / A[i]; const fan = mo[i] > 0.12, c = fan ? clamp(0.05 + A[i] * 2.6) : Math.min(1, A[i] * 1.25); out.A[p] = A[i] > 0.45 ? a * k * c : Math.max(out.A[p] * (1 - A[i]), a * k * c); out.L[p] *= 1 - A[i]; } }      // 轉太快的糊成一片淡淡的金色扇形
}

// ================================================================ 動作
const REST = [304.6, 57, 281].map((d) => d * Math.PI / 180);      // 十點九分四十七秒
const spin = (f, turns) => { const u = Math.min(1, f / STOPF); return -turns * TAU * Math.pow(1 - u, 2.6); };
function anglesIn(f) { return REST.map((r, i) => r + spin(f, [1.1, 2.6, 5.2][i])); }
const jerk = [0, 0.8, 1.1, 0.5, 0, 0, 0, 0];      // 秒針：往前跳一格、衝過頭一點、被拉回來
const wave = (t) => 2.5 * Math.sin(t * TAU);                   // 停留時天秤的擺動
function swing(f) { const u = Math.max(0, f - 14); return 23 * Math.exp(-u / 17) * Math.cos(u / 13 * TAU) * (1 - smooth(37, 47, f)) + wave((f - SEG.in) / SEG.stay) * smooth(30, 46, f); }
const FALL = [0, -2.2, 0.5, 6, 14, 22.5, 28.5, 26.2, 27.8, 27.2, 27.5];

function draw(seg, f, o) {
  o = o || {}; const ss = o.ss || 1, cam = camAt(seg === 'in' ? f : 99), out = E.frame(), c = clock(cam);
  // 光：鐘面多亮（fl）、天秤多亮（sl）、指針多亮（hk）
  const q = f - f % 4; let fl = 1, sl = 1, hk = 1, flash = 0; if (seg === 'in') { fl = smooth(8, 34, q + 2); sl = smooth(14, 38, q + 2); hk = [0.35, 0.7, 1][f] || 1; }
  if (seg === 'out') { flash = [1, 1, 0.45, 0.45][f - SINK] || 0; const dim = [0.62, 0.3, 0.1][f - 10]; fl = sl = f < 10 ? 1 : dim === undefined ? 0 : dim; if (f === SEG.out - 1) hk = 0.72; }
  const loop = seg === 'in' ? (f - SEG.in) / SEG.stay : seg === 'stay' ? f / SEG.stay : f / SEG.stay, g2 = seg === 'in' && f < 40 ? q : f - f % 2, gt = seg === 'in' ? (g2 - SEG.in) / SEG.stay : g2 / SEG.stay;
  // 指針
  let an = REST.slice(), mo = [0, 0, 0]; if (seg === 'in') { an = anglesIn(f); const b = anglesIn(f - 1); mo = an.map((a, i) => Math.min(0.95, (a - b[i]) * 0.6)); if (f >= STOPF + 2) an[2] += jerk[f % 8] * TAU / 60; } else if (seg === 'stay') an[2] += jerk[f % 8] * TAU / 60;
  else { const T0 = [TAU, TAU * 2, TAU * 3], u = (x) => Math.pow(clamp((x - 0.6) / (SINK - 0.6)), 1.5), at = (x) => REST.map((r, i) => mix(r, T0[i], u(x))); an = at(f); if (f === SINK + 1) an = an.map((a, i) => a + [0.008, 0.014, 0.03][i]); const b = at(f - 1); mo = f < SINK ? an.map((a, i) => Math.min(0.95, (a - b[i]) * 0.6)) : [0, 0, 0]; }
  // 鐘面、齒輪。敲鐘那一刻從圓心亮開，只有一次
  const wh = fl > 0.02 ? wheels(cam, c, gt) : null; for (let p = 0; p < N; p++) { const r = Math.hypot(c.X[p], c.Y[p]), b = 1 + flash * (0.5 + 0.75 * Math.exp(-r * r * 0.9)); let l = c.L[p]; if (c.HO[p] > 0 && wh) l += wh[p] * c.HO[p]; out.L[p] = Math.min(0.94, l * fl * 0.92 * b + flash * 0.03 * (r < 1.95 ? 1 : 0)); const a = c.GO[p]; if (a > 0.25) out.A[p] = clamp(a * 0.55) * fl; }
  hands(out, cam, an, mo, hk, fl, c.HO);
  // 天秤
  if (sl > 0.01) {
    const th = seg === 'in' ? swing(f < 36 ? f : f - f % 2) : seg === 'stay' ? wave((f - f % 4) / SEG.stay) : FALL[Math.min(10, f)], S = B.scale({ th, y: YB }), it = E.frame(); E.render(S, cam, { ss, key: { d: [-0.5, 0.72, 0.55], i: 0.95, soft: 6 }, fill: { d: [0.5, 0.1, 0.9], i: 0.2 }, rim: { d: [0.45, 0.55, -0.7], i: 1.9 + flash * 1.4 }, amb: 0.26, far: 12, only: [120, 60, 520, H] }, it);
    for (let p = 0; p < N; p++) { const m = it.M[p] / 255; if (m <= 0) continue; const y = Math.floor(p / W), l = it.L[p] * sl * mix(1, 0.42, smooth(326, 356, y)) * (1 - flash * 0.25); let a = it.A[p]; if (a > 0) a = clamp(0.1 + it.L[p] * 0.5) * sl; out.L[p] = mix(out.L[p], l, m); out.A[p] = a * m + out.A[p] * (1 - m); out.Z[p] = it.Z[p]; }
    // 細鍊：一節一節的金色，從橫樑尾端的鉤子直直垂到盤口。被擋住的地方不畫（照離鏡頭的真正距離比）
    for (const pan of S.pans) for (const [a, b] of pan.chain) { const p0 = project(cam, a), p1 = project(cam, b), n = Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * 1.5); for (let i = 0; i <= n; i++) { const u = i / n, w = [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)], x = Math.floor(mix(p0[0], p1[0], u)), y = Math.floor(mix(p0[1], p1[1], u)); if (x < 0 || y < 0 || x >= W || y >= H) continue; const p = y * W + x, d = len3(add3(w, cam.p, -1)); if (out.Z[p] < d - 0.004) continue; out.A[p] = Math.max(out.A[p], 0.52 * (0.75 + 0.25 * sl) * smooth(0.02, 0.5, sl)); out.L[p] *= 0.5; } }
  }
  // 收尾：四周壓暗（指針最後要留著，所以自己收黑，不用 fadeOut）
  finish(out, 1, 0.8); return out;
}
module.exports = { id: 'fortuna', RAMP, KEY, SEG, FX: 'dust', draw, swing, FALL, anglesIn };
