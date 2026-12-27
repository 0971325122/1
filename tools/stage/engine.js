'use strict';
/*
 * PIXEL ARENA - 選角動畫的畫圖工具（V0.55 第二批）：平視、640×360，只在製作的時候用，不會送到玩家的瀏覽器
 *
 * 畫風照 public/js/tableau.js、vista.js：整個畫面一條 12 階低彩度色階、4×4 網點、從深度打光、沒有描邊、四周壓暗，只有代表色是鮮明的。
 * 因為成品會先存成檔案（tools/stage.js），這裡可以慢慢算：人物是真的立體形狀（球、管子、板子），從鏡頭一條一條光線走過去，量到表面再打光——
 *   主光（有影子）、天光（凹的地方比較暗）、背後的邊光、鐵的反光、遠處的霧、朝上的面積雪。
 *
 *   new Scene()            形狀的清單：cone 兩頭粗細不同的管子、ell 橢圓球（cut = 切掉下半）、box 圓角的板子（可以彎）、axe 斧刃、turn 垂下來的布、sdf 自己寫；料子 mat()
 *   T.at(...)              骨架用的座標（位置＋轉向），一節接一節
 *   render(scene, cam, o)  畫一格：out.L 多亮 0～1、out.A 代表色多亮 0～1、out.Z 離鏡頭多遠
 *   Layer                  平面的景（樹、窗框）先畫成比較大的一張，推近時各自放大
 */
const W = 640, H = 360, N = W * H;
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// 立體的雜訊（0～1）
const LN = 32, lat = new Float32Array(LN * LN * LN); { const r = rng(977); for (let i = 0; i < lat.length; i++) lat[i] = r(); }
function n3(x, y, z) {
  let a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), u = x - a, v = y - b, w = z - c; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  a &= 31; b &= 31; c &= 31; const A = (a + 1) & 31, B = ((b + 1) & 31) * LN, C = ((c + 1) & 31) * LN * LN; b *= LN; c *= LN * LN;
  const p = lat[a + b + c], q = lat[A + b + c], r = lat[a + B + c], s = lat[A + B + c], P = lat[a + b + C], Q = lat[A + b + C], R = lat[a + B + C], S = lat[A + B + C];
  const e = p + (q - p) * u, f = r + (s - r) * u, g = P + (Q - P) * u, h = R + (S - R) * u, i = e + (f - e) * v, j = g + (h - g) * v; return i + (j - i) * w;
}
const fbm = (x, y, z) => n3(x, y, z) * 0.55 + n3(x * 2.1 + 7, y * 2.1 + 3, z * 2.1 + 1) * 0.29 + n3(x * 4.3 + 1, y * 4.3 + 9, z * 4.3 + 5) * 0.16;

// ------------------------------------------------------------------ 座標
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function mul3(a, b) { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; }
function rot(ax, ay, az) {      // 度；先轉 z、再 x、再 y
  const r = Math.PI / 180, cx = Math.cos(ax * r), sx = Math.sin(ax * r), cy = Math.cos(ay * r), sy = Math.sin(ay * r), cz = Math.cos(az * r), sz = Math.sin(az * r);
  return mul3([cy, 0, sy, 0, 1, 0, -sy, 0, cy], mul3([1, 0, 0, 0, cx, -sx, 0, sx, cx], [cz, -sz, 0, sz, cz, 0, 0, 0, 1]));
}
class T {
  constructor(R, t) { this.R = R || I3; this.t = t || [0, 0, 0]; }
  p(v) { const R = this.R, t = this.t; return [R[0] * v[0] + R[1] * v[1] + R[2] * v[2] + t[0], R[3] * v[0] + R[4] * v[1] + R[5] * v[2] + t[1], R[6] * v[0] + R[7] * v[1] + R[8] * v[2] + t[2]]; }
  at(v, ax, ay, az) { return new T(ax || ay || az ? mul3(this.R, rot(ax || 0, ay || 0, az || 0)) : this.R, this.p(v)); }
}
const lerp3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const add3 = (a, b, k) => [a[0] + b[0] * (k === undefined ? 1 : k), a[1] + b[1] * (k === undefined ? 1 : k), a[2] + b[2] * (k === undefined ? 1 : k)];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]), norm3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// 兩節骨頭：從 a 到 c，長 l1、l2，彎向 pole；回傳中間的關節
function knee(a, c, l1, l2, pole) {
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], L = Math.min(len3(d), (l1 + l2) * 0.999), n = norm3(d), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const k = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2], q = norm3([pole[0] - n[0] * k, pole[1] - n[1] * k, pole[2] - n[2] * k]); return [a[0] + n[0] * x + q[0] * h, a[1] + n[1] * x + q[1] * h, a[2] + n[2] * x + q[2] * h];
}

// ------------------------------------------------------------------ 形狀
let TH = 0, TA = 1, TE = 0;                       // 料子的函式把凹凸、深淺寫在這裡
class Scene {
  constructor() { this.q = []; this.g = 0; this.mats = []; }
  // o = { a 本身多亮, s 反光, p 反光多集中, tex(lx, ly, lz) 凹凸與深淺, b 凹凸多深, snow 積不積雪, em 自己發光（代表色）}
  mat(o) { this.mats.push(Object.assign({ a: 0.5, s: 0, p: 20, tex: null, b: 0.02, snow: 1, em: 0, thin: 0 }, o)); return this.mats.length - 1; }
  // 同一組的形狀接起來的地方抹圓（k = 抹多大）
  group(k) { this.g++; this.k = k || 0; return this; }
  push(o) { o.g = this.g; o.k = this.k || 0; this.q.push(o); return o; }
  cone(a, b, ra, rb, m) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = len3(d) || 1e-6, y = [d[0] / L, d[1] / L, d[2] / L], h = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const x = norm3([h[1] * y[2] - h[2] * y[1], h[2] * y[0] - h[0] * y[2], h[0] * y[1] - h[1] * y[0]]), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    return this.push({ t: 0, m, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, cz: (a[2] + b[2]) / 2, r0: x[0], r1: x[1], r2: x[2], r3: y[0], r4: y[1], r5: y[2], r6: z[0], r7: z[1], r8: z[2], x: L / 2, y: ra, z: rb, w: 0, e: 0, B: L / 2 + Math.max(ra, rb) });
  }
  // cut：只留下 y 比這個高的上半截，下緣是一道利落的邊（一片一片疊起來的鐵甲）
  ell(f, r, m, cut) { const R = f.R, t = f.t; return this.push({ t: 1, m, cx: t[0], cy: t[1], cz: t[2], r0: R[0], r1: R[3], r2: R[6], r3: R[1], r4: R[4], r5: R[7], r6: R[2], r7: R[5], r8: R[8], x: r[0], y: r[1], z: r[2], w: 0, e: 0, cut: cut === undefined ? -9 : cut, B: Math.max(r[0], r[1], r[2]) }); }
  // r = 半長寬厚、rd = 圓角、bend = 左右往後彎多少（z 減掉 x² × bend）、taper = 往下越來越窄的比例
  box(f, r, rd, m, bend, taper) { const R = f.R, t = f.t; return this.push({ t: 2, m, cx: t[0], cy: t[1], cz: t[2], r0: R[0], r1: R[3], r2: R[6], r3: R[1], r4: R[4], r5: R[7], r6: R[2], r7: R[5], r8: R[8], x: r[0] - rd, y: r[1] - rd, z: Math.max(0.001, r[2] - rd), w: rd, e: bend || 0, tp: taper || 0, B: Math.hypot(r[0], r[1], r[2] + (bend || 0) * r[0] * r[0]) + 0.02 }); }
  // 斧刃：一片扇形的板子。r = [從柄到刃口多寬, 刃口半高, 根部厚]；-x 是刃口
  axe(f, r, m) { const R = f.R, t = f.t; return this.push({ t: 3, m, cx: t[0], cy: t[1], cz: t[2], r0: R[0], r1: R[3], r2: R[6], r3: R[1], r4: R[4], r5: R[7], r6: R[2], r7: R[5], r8: R[8], x: r[0], y: r[1], z: r[2], w: 0, e: 0, B: Math.hypot(r[0], r[1]) + 0.03 }); }
  // 自己寫的形狀：fn(x, y, z) 回傳到表面的距離（裡面是負的），在 f 的座標裡；B = 離中心多遠以內一定裝得下；lip = 距離估得太大的時候乘小一點（預設 0.7）
  sdf(f, fn, B, m, lip) { const M = f.R, t = f.t; return this.push({ t: 5, m, cx: t[0], cy: t[1], cz: t[2], r0: M[0], r1: M[3], r2: M[6], r3: M[1], r4: M[4], r5: M[7], r6: M[2], r7: M[5], r8: M[8], x: lip || 0.7, y: 0, z: 0, w: 0, e: 0, fn, B }); }
  // 垂下來的布：繞著 y 軸，R(y, 角度) = 那個方向多寬（角度 0 = 正前方）；y0～y1 之間，左右、前後各乘上 sx、sz
  turn(f, y0, y1, sx, sz, R, m, B) { const M = f.R, t = f.t; return this.push({ t: 4, m, cx: t[0], cy: t[1], cz: t[2], r0: M[0], r1: M[3], r2: M[6], r3: M[1], r4: M[4], r5: M[7], r6: M[2], r7: M[5], r8: M[8], x: sx, y: y0, z: y1, w: sz, e: 0, fn: R, B: B || Math.max(Math.abs(y0), Math.abs(y1)) * 1.2 }); }
}
function sd(q, X, Y, Z) {
  const dx = X - q.cx, dy = Y - q.cy, dz = Z - q.cz, x = q.r0 * dx + q.r1 * dy + q.r2 * dz, y = q.r3 * dx + q.r4 * dy + q.r5 * dz, z = q.r6 * dx + q.r7 * dy + q.r8 * dz;
  if (q.t === 0) { let h = (y + q.x) / (2 * q.x); h = h < 0 ? 0 : h > 1 ? 1 : h; const v = y - (h * 2 - 1) * q.x; return Math.sqrt(x * x + v * v + z * z) - (q.y + (q.z - q.y) * h); }
  if (q.t === 1) { const a = x / q.x, b = y / q.y, c = z / q.z, k0 = Math.sqrt(a * a + b * b + c * c), d = a / q.x, e = b / q.y, f = c / q.z, k1 = Math.sqrt(d * d + e * e + f * f); const v = k1 < 1e-9 ? -Math.min(q.x, q.y, q.z) : k0 * (k0 - 1) / k1; return q.cut > -9 && q.cut - y > v ? q.cut - y : v; }
  if (q.t === 5) return q.fn(x, y, z) * q.x;
  if (q.t === 4) { const a = x / q.x, c = z / q.w, r = Math.sqrt(a * a + c * c), yy = y < q.y ? q.y : y > q.z ? q.z : y, an = Math.atan2(a, c), d = (r - q.fn(yy, an)) * Math.min(q.x, q.w) * 0.55, lo = q.hem ? q.hem(an) : q.y, e = Math.max(lo - y, y - q.z); return d > e ? d : e; }
  if (q.t === 3) {                                       // 刃口是一段圓弧，上下兩邊往裡凹
    const u = -x / q.x, v = Math.abs(y), hh = q.y * (0.3 + 0.7 * u * u * (u < 0 ? 0 : 1)), edge = Math.sqrt(1 - Math.min(1, (v / q.y) * (v / q.y)) * 0.34), d1 = (v - hh) * 0.72, d2 = -x - q.x * edge, d3 = x - 0.02, a = Math.max(d1, d2, d3), th = Math.max(0.004, q.z * (1 - 0.86 * clamp(u))), c = Math.abs(z) - th;
    const A = a > 0 ? a : 0, C = c > 0 ? c : 0; return (Math.sqrt(A * A + C * C) + Math.min(0, Math.max(a, c))) * 0.8;
  }
  let sx = x; if (q.tp && y < 0) sx = x / Math.max(0.12, 1 - q.tp * Math.pow(-y / q.y, 1.6));
  const a = Math.abs(sx) - q.x, b = Math.abs(y) - q.y, c = Math.abs(z + q.e * x * x) - q.z, A = a > 0 ? a : 0, B = b > 0 ? b : 0, C = c > 0 ? c : 0, m = a > b ? (a > c ? a : c) : (b > c ? b : c);
  return (Math.sqrt(A * A + B * B + C * C) + (m < 0 ? m : 0) - q.w) * (q.e || q.tp ? 0.8 : 1);
}
let HIT = null; const ZERO = [0, 0, 0];
// 清單裡離得最近的表面；far = 比這個還遠就不用算了
function map(list, n, X, Y, Z, far) {
  let best = far, bq = null, gd = 1e9, gq = null, g = -1, k = 0;
  for (let i = 0; i < n; i++) {
    const q = list[i]; if (q.g !== g) { if (gd < best) { best = gd; bq = gq; } g = q.g; k = q.k; gd = 1e9; gq = null; }
    const dx = X - q.cx, dy = Y - q.cy, dz = Z - q.cz, lim = (best < gd ? best : gd) + q.B + k; if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
    const d = sd(q, X, Y, Z);
    if (k > 0 && gd < 1e8) { const h = Math.max(k - Math.abs(d - gd), 0) / k, s = Math.min(d, gd) - h * h * k * 0.25; if (d < gd) gq = q; gd = s; } else if (d < gd) { gd = d; gq = q; }
  }
  if (gd < best) { best = gd; bq = gq; } HIT = bq; return best;
}
function cull(all, ox, oy, oz, dx, dy, dz, out, pad) {
  let n = 0; for (let i = 0; i < all.length; i++) { const q = all[i], x = q.cx - ox, y = q.cy - oy, z = q.cz - oz, t = x * dx + y * dy + z * dz, r = q.B + q.k + pad; if (t < -r) continue; if (x * x + y * y + z * z - t * t < r * r) out[n++] = q; } return n;
}

/*
 * 畫一格。cam = { p 位置, look 看哪裡, fov 上下幾度, roll }；o = {
 *   key { d 光從哪裡來, i 多強, soft }, fill { d, i }, rim { d, i }, amb 天光, fog { k 多濃, l 多亮, y 往上幾公尺淡掉 }, snowOn 積雪 0～1, dark 整個人壓暗 0～1,
 *   ground(x, z) → 高度（沒有 = 不畫地）, gmat 地面多亮, ss 每邊幾個取樣, only [x0, y0, x1, y1] 只畫這一塊 }
 */
function render(S, cam, o, out) {
  const ss = o.ss || 1, L = out.L, A = out.A, Z = out.Z, M = out.M, all = S.q, act = new Array(all.length), sh = new Array(all.length), nr = new Array(all.length);
  const f = norm3([cam.look[0] - cam.p[0], cam.look[1] - cam.p[1], cam.look[2] - cam.p[2]]), rl = (cam.roll || 0) * Math.PI / 180, r0 = norm3([-f[2], 0, f[0]]), u0 = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]];
  const R = add3([r0[0] * Math.cos(rl), r0[1] * Math.cos(rl), r0[2] * Math.cos(rl)], u0, Math.sin(rl)), U = add3([u0[0] * Math.cos(rl), u0[1] * Math.cos(rl), u0[2] * Math.cos(rl)], r0, -Math.sin(rl));
  const foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360), P = cam.p, K = norm3(o.key.d), F = o.fill ? norm3(o.fill.d) : null, RM = o.rim ? norm3(o.rim.d) : null, box = o.only || [0, 0, W, H], G = o.ground, far = o.far || 60;
  const sc = cam.shift || [0, 0];
  function shadow(x, y, z) {
    const n = cull(all, x, y, z, K[0], K[1], K[2], sh, 0.3); let s = 1, t = 0.04; if (!n) return 1; const k = o.key.soft || 9;
    for (let i = 0; i < 40 && t < 7; i++) { const d = map(sh, n, x + K[0] * t, y + K[1] * t, z + K[2] * t, 9); if (d < 0.002) return 0; s = Math.min(s, k * d / t); t += Math.max(0.03, Math.min(0.5, d)); } return clamp(s);
  }
  let cl, ca, cz, cm;
  function shoot(px, py) {
    const a = (px - W / 2 - sc[0]) / foc, b = -(py - H / 2 - sc[1]) / foc; let dx = f[0] + R[0] * a + U[0] * b, dy = f[1] + R[1] * a + U[1] * b, dz = f[2] + R[2] * a + U[2] * b; const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz); dx *= l; dy *= l; dz *= l;
    let tg = far; if (G && dy < -0.0005) { tg = P[1] / -dy; for (let i = 0; i < 4; i++) { const h = G(P[0] + dx * tg, P[2] + dz * tg); tg = (P[1] - h) / -dy; } if (tg > far || tg < 0) tg = far; }
    const n = cull(all, P[0], P[1], P[2], dx, dy, dz, act, 0.02); let t = 1e9, hit = null;
    if (n) {
      let t0 = 1e9, t1 = 0; for (let i = 0; i < n; i++) { const q = act[i], c = (q.cx - P[0]) * dx + (q.cy - P[1]) * dy + (q.cz - P[2]) * dz; t0 = Math.min(t0, c - q.B - q.k); t1 = Math.max(t1, c + q.B + q.k); }
      t = Math.max(0.05, t0); const end = Math.min(t1, tg);
      for (let i = 0; i < 110 && t < end; i++) { const d = map(act, n, P[0] + dx * t, P[1] + dy * t, P[2] + dz * t, 1e3); if (d < 0.0012 * t) { hit = HIT; break; } t += d * 0.86; }
    }
    if (!hit) {
      if (tg >= far) { cl = -1; ca = 0; cz = 1e9; cm = 0; return; }
      const x = P[0] + dx * tg, z = P[2] + dz * tg, y = G(x, z), e = 0.04, nx = (G(x - e, z) - G(x + e, z)) / (2 * e), nz = (G(x, z - e) - G(x, z + e)) / (2 * e), nl = 1 / Math.sqrt(nx * nx + nz * nz + 1);
      const s = shadow(x, y + 0.02, z), oc = clamp(0.35 + map(all, all.length, x, y + 0.25, z, 1.2) * 1.1); let v = o.gmat * (o.amb * (o.gamb || 1) * oc + o.key.i * (o.gkey || 1) * Math.max(0, (nx * K[0] + K[1] + nz * K[2]) * nl) * s);
      cl = v; ca = 0; cz = tg; cm = 1; return;
    }
    const x = P[0] + dx * t, y = P[1] + dy * t, z = P[2] + dz * t, e = 0.0016 * t + 0.002, m = S.mats[hit.m];
    if (m.em) { cl = 0; ca = m.em; cz = t; cm = 3; return; }
    const a1 = map(act, n, x + e, y - e, z - e, 1e3), a2 = map(act, n, x - e, y - e, z + e, 1e3), a3 = map(act, n, x - e, y + e, z - e, 1e3), a4 = map(act, n, x + e, y + e, z + e, 1e3);
    let nx = a1 - a2 - a3 + a4, ny = -a1 - a2 + a3 + a4, nz = -a1 + a2 - a3 + a4, nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= nl; ny *= nl; nz *= nl;
    let glow = 0, alb = m.a; const ox = nx, oy = ny, oz = nz;
    if (m.tex) {
      const q = hit, X = x - q.cx, Y = y - q.cy, Q = z - q.cz, lx = q.r0 * X + q.r1 * Y + q.r2 * Q, ly = q.r3 * X + q.r4 * Y + q.r5 * Q, lz = q.r6 * X + q.r7 * Y + q.r8 * Q, E = 0.012;
      TA = 1; TH = 0; TE = 0; m.tex(lx, ly, lz, q); const h = TH, te = TE; TE = 0; alb *= TA; glow = te; TH = 0; m.tex(lx + E, ly, lz, q); const hx = TH; TH = 0; m.tex(lx, ly + E, lz, q); const hy = TH; TH = 0; m.tex(lx, ly, lz + E, q); const hz = TH;
      const gx = (hx - h) / E * m.b, gy = (hy - h) / E * m.b, gz = (hz - h) / E * m.b; nx -= q.r0 * gx + q.r3 * gy + q.r6 * gz; ny -= q.r1 * gx + q.r4 * gy + q.r7 * gz; nz -= q.r2 * gx + q.r5 * gy + q.r8 * gz; nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= nl; ny *= nl; nz *= nl;
    }
    let oc = 1, nn = 0; for (let i = 0; i < all.length; i++) { const q = all[i], X = q.cx - x, Y = q.cy - y, Q = q.cz - z, r = q.B + q.k + 1.0; if (X * X + Y * Y + Q * Q < r * r) nr[nn++] = q; }      // 凹處的陰影只看附近的形狀
    for (let i = 1; i <= 4; i++) { const h = 0.05 * i * i * 0.55 + 0.02; oc -= Math.max(0, h - map(nr, nn, x + ox * h, y + oy * h, z + oz * h, h * 1.2)) * (1.5 / i); } oc = clamp(oc);
    if (o.snowOn && m.snow) { const c = S.root || ZERO, s = smooth(0.6, 0.95, oy * m.snow + (fbm((x - c[0]) * 4, y * 4, (z - c[2]) * 4 + 3) - 0.5) * 0.8) * o.snowOn * smooth(0.2, 0.8, oc); alb = mix(alb, 0.74, s * 0.9); }
    const kd = Math.max(0, nx * K[0] + ny * K[1] + nz * K[2]), s = kd > 0 || m.s ? shadow(x + ox * 0.02, y + oy * 0.02, z + oz * 0.02) : 0;
    let v = alb * (o.amb * oc * (0.62 + 0.38 * ny) + o.key.i * kd * s); if (F) v += alb * o.fill.i * oc * Math.max(0, nx * F[0] + ny * F[1] + nz * F[2]);
    if (m.s) { const hx = K[0] - dx, hy = K[1] - dy, hz = K[2] - dz, hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz), sp = Math.max(0, (nx * hx + ny * hy + nz * hz) * hl); v += m.s * o.key.i * Math.pow(sp, m.p) * s; }
    if (RM) { const fr = 1 - Math.max(0, -(nx * dx + ny * dy + nz * dz)), rk = Math.max(0, nx * RM[0] + ny * RM[1] + nz * RM[2]); v += o.rim.i * (0.35 + alb) * rk * Math.pow(fr, 1.7) * (0.4 + 0.6 * oc); }
    cl = v * (1 - (o.dark || 0)); ca = glow; cz = t; cm = 2;
  }
  const fog = o.fog; let vl, va, vz, vm;
  const one = (px, py) => { shoot(px, py); va = ca; vz = cz; vm = cm; vl = cl; if (cl >= 0 && fog) vl = mix(cl, fog.l, 1 - Math.exp(-Math.max(0, cz - (fog.from || 0)) * fog.k)); };
  // 先每一點取一個樣；形狀的邊、明暗差很多的地方、發光的地方，再補到 ss × ss 個（其他地方多取也看不出來）
  const x0 = box[0], y0 = box[1], bw = box[2] - x0, bh = box[3] - y0, n = bw * bh, sl = new Float32Array(n), sa = new Float32Array(n), sz = new Float32Array(n), sm = new Uint8Array(n);
  for (let y = 0, i = 0; y < bh; y++) for (let x = 0; x < bw; x++, i++) { one(x0 + x + 0.5, y0 + y + 0.5); sl[i] = vl; sa[i] = va; sz[i] = vz; sm[i] = vm; }
  const put = (i, p, l, a, k, z, m) => { if (k > 0) { L[p] = mix(L[p], l, k); Z[p] = z; M[p] = Math.max(M[p], m > 1 ? Math.round(k * 255) : 0); } A[p] = Math.max(A[p], a); };
  for (let y = 0, i = 0; y < bh; y++) for (let x = 0; x < bw; x++, i++) {
    const p = (y0 + y) * W + x0 + x; let more = false; if (ss > 1) for (const j of [x ? i - 1 : i, x < bw - 1 ? i + 1 : i, y ? i - bw : i, y < bh - 1 ? i + bw : i]) if (sm[j] !== sm[i] || Math.abs(sl[j] - sl[i]) > 0.045 || sa[j] !== sa[i] || Math.abs(sz[j] - sz[i]) > 0.25 + sz[i] * 0.02 && sm[i] > 1) { more = true; break; }
    if (!more) { put(i, p, sl[i], sa[i], sl[i] >= 0 ? 1 : 0, sz[i], sm[i]); continue; }
    let l = 0, a = 0, w = 0, z = 1e9, m = 0; for (let j = 0; j < ss; j++) for (let k = 0; k < ss; k++) { one(x0 + x + (k + 0.5) / ss, y0 + y + (j + 0.5) / ss); if (vl >= 0) { l += vl; w++; if (vz < z) { z = vz; m = vm; } } a += va; } put(i, p, w ? l / w : 0, a / ss / ss, w / ss / ss, z, m);
  }
}
function frame() { return { L: new Float32Array(N), A: new Float32Array(N), Z: new Float32Array(N).fill(1e9), M: new Uint8Array(N) }; }

// ------------------------------------------------------------------ 平面的景：比畫面大的一張，亮度＋遮住多少
class Layer {
  constructor(w, h) { this.w = w; this.h = h; this.l = new Float32Array(w * h); this.a = new Float32Array(w * h); }
  // 一筆：從 a 到 b，粗細 ra → rb，亮度 v（可以是函式）
  line(x0, y0, x1, y1, ra, rb, v) {
    const r = Math.max(ra, rb) + 1, X0 = Math.max(0, Math.floor(Math.min(x0, x1) - r)), X1 = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + r)), Y0 = Math.max(0, Math.floor(Math.min(y0, y1) - r)), Y1 = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + r)), dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1e-6, il = 1 / Math.sqrt(L);
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const k = clamp(((x - x0) * dx + (y - y0) * dy) / L), ex = x - x0 - dx * k, ey = y - y0 - dy * k, d = Math.sqrt(ex * ex + ey * ey) - (ra + (rb - ra) * k), c = clamp(0.5 - d); if (c <= 0) continue; const p = y * this.w + x, side = clamp(((ex * -dy + ey * dx) * il / Math.max(1, ra + (rb - ra) * k) + 1) / 2), t = typeof v === 'function' ? v(k, side, x, y) : v, na = c + this.a[p] * (1 - c); this.l[p] = (t * c + this.l[p] * this.a[p] * (1 - c)) / na; this.a[p] = na; }
  }
  // 疊到畫面上：畫面的 (cx, cy) 對到這一張的 (lx, ly)，放大 k 倍；f(亮度, x, y) 可以再改
  onto(out, cx, cy, lx, ly, k, f, z) {
    const s = 1 / k, w = this.w, h = this.h; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (z !== undefined && out.Z[p] < z) continue; let l = 0, a = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const X = Math.floor(lx + (x + 0.25 + i * 0.5 - cx) * s), Y = Math.floor(ly + (y + 0.25 + j * 0.5 - cy) * s); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = Y * w + X; l += this.l[q] * this.a[q]; a += this.a[q]; }
      if (a <= 0) continue; l /= a; a /= 4; if (f) l = f(l, x, y, a); out.L[p] = mix(out.L[p], l, a); if (z !== undefined && a > 0.5) out.Z[p] = z; } }
}
// 世界裡的一點在畫面的哪裡：[x, y, 離鏡頭多遠, 1 公尺是幾個像素]
function project(cam, q) {
  const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], d = add3(q, cam.p, -1), foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360), sc = cam.shift || [0, 0];
  const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2], y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; return [W / 2 + sc[0] + x / z * foc, H / 2 + sc[1] - y / z * foc, z, foc / z];
}
module.exports = { W, H, N, project, clamp, mix, smooth, rng, n3, fbm, T, rot, mul3, lerp3, add3, len3, norm3, knee, Scene, render, frame, Layer, tex: (h, a, e) => { TH = h; TA = a; TE = e || 0; } };
