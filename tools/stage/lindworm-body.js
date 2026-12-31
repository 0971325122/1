'use strict';
/*
 * 林德蠕龍的全身（只在製作時用）：北歐傳說裡沒有翅膀、沒有後腳、只有一對前爪的長蛇龍。造型是自己設計的。
 * 一條十二公尺多的身體，青苔色的大鱗片一片壓著一片（往尾巴的方向疊），背上一排深色的棘，腹部是一格一格淺色的腹甲；
 * 頭是扁長的龍頭：兩支往後彎的骨白色的角、眉骨底下一對琥珀色的豎瞳、上下兩排骨白色的牙。前爪各三趾加一根後趾。
 * 單位公尺，鏡頭在 +z 那一邊。
 *
 * 整條身體照「頭走過的路」擺：先定一條固定的路（PATH：從鏡頭底下過來 → 尾巴拐一個彎 → 繞一圈 → 在圈的右前方立起來 → 脖子往圈的中間彎），
 * 身體上離頭 a 公尺的那一點，就在路上「頭的位置往回 a 公尺」的地方。登場時整條往前爬（remain 越來越小），每一節都走頭走過的路。
 * 鱗片、棘的位置是照 a 算的，所以跟著身體走；鱗片的花樣不是貼圖，是打光時照位置算出來的凹凸與深淺。
 *
 *   P = { remain 還要爬幾公尺才到定位, neck { n2, n3 脖子兩個控制點各移多少, dir 頭朝哪裡 }（只在 remain = 0 時用）,
 *         head { pitch 低頭, yaw, roll }, jaw 嘴張幾度, eye 眼睛張多開 0～1, tongue 舌頭伸多長 0～1, tflick 舌尖擺動的相位,
 *         br(a) 身上這一點吸了多少氣 0～1（鱗片張開、身體脹大）, chest 胸口再鼓多少 0～1, tail(a) 尾巴末端左右擺幾公尺, glow 喉嚨裡的毒光 0～1,
 *         arm [{ reach 往前伸 0～1, hook 搭到自己身上 0～1 }, …]（0 = 畫面左邊那隻） }
 *   回傳 Scene，多帶 eyes、mouth、nostrils、headT、tip、spine（一節一節的位置與粗細，檢查穿模用）
 */
const E = require('./engine.js'), { Scene, T, knee, lerp3, norm3, mix, smooth, clamp, n3, fbm, tex } = E;
const RAD = Math.PI / 180, TAU = Math.PI * 2;
const add = (a, b, k) => { k = k === undefined ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const el = (x, y, z, rx, ry, rz) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; };
const rnd = (i, j) => n3(i & 31, (j + (i >> 5) * 7) & 31, 11);      // 整數 → 0～1，每次都一樣
// z 軸朝 f、y 軸盡量朝 u 的座標
function basis(p, f, u) { const z = norm3(f), k = dot(u, z), y = norm3([u[0] - z[0] * k, u[1] - z[1] * k, u[2] - z[2] * k]), x = cross(y, z); return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p); }

// ================================================================ 地：緩緩起伏，長滿一團一團的青苔
function G(x, z) { return 0.2 * (fbm(x * 0.3 + 3, 0.5, z * 0.3 + 1) - 0.5) + 0.05 * (fbm(x * 2.1 + 5, 1.7, z * 2.1) - 0.5) + 0.016 * (n3(x * 8, 3, z * 8) - 0.5); }

// ================================================================ 路
const R1 = 1.45, DX = R1 - 1.3, JOINT = 95, TAILREST = 1.9, SINK = 0.035;      // 圈的半徑、尾巴從圈的哪個角度接出去、定位後尾巴留在圈外幾公尺、身體陷進青苔多深
const NECK = { S1: [1.02 + DX, 0.80, 0.60], N1: [0.89 + DX, 1.3, 0.72], N2: [0.60 + DX, 1.76, 0.93], N3: [0.44 + DX, 1.86, 1.42], dir: [0.1, -0.3, 1] };      // [x, 離地多高, z]
function turtle(p, ang, segs, step) { const out = []; let x = p[0], z = p[1], a = ang * RAD; for (const [len, k] of segs) { const n = Math.round(len / step), ds = len / n; for (let i = 0; i < n; i++) { a += k * ds / 2; x += Math.cos(a) * ds; z += Math.sin(a) * ds; a += k * ds / 2; out.push([x, 0, z]); } } return out; }
// 平滑地穿過每一個控制點（向心 Catmull-Rom），回傳密密的一串點和每個控制點在第幾個
function crom(P, step) {
  const out = [], mark = [], d = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) || 1e-4, L = (a, b, ta, tb, t) => { const k = (t - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  for (let i = 0; i + 1 < P.length; i++) {
    const p1 = P[i], p2 = P[i + 1], p0 = P[i - 1] || add(p1, sub(p1, p2)), p3 = P[i + 2] || add(p2, sub(p2, p1)), t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]) / step)); mark.push(out.length);
    for (let j = 0; j < n; j++) { const t = t1 + (t2 - t1) * j / n, A1 = L(p0, p1, 0, t1, t), A2 = L(p1, p2, t1, t2, t), A3 = L(p2, p3, t2, t3, t), B1 = L(A1, A2, 0, t2, t), B2 = L(A2, A3, t1, t3, t); out.push(L(B1, B2, t1, t2, t)); }
  }
  mark.push(out.length); out.push(P[P.length - 1]); return { pts: out, mark };
}
function buildPath(nk) {
  nk = nk || {}; const C = [], j0 = [R1 * Math.cos(JOINT * RAD), R1 * Math.sin(JOINT * RAD)];
  // 尾巴那一頭：從接點往回走——先貼著圈的前面往右，拐一個彎朝鏡頭，再從鏡頭底下出去
  const tail = turtle(j0, JOINT - 90, [[0.9, 0], [0.907, 1 / 0.65], [2.2, 1 / 2.8], [9.5, 0]], 0.25).reverse(); for (const p of tail) C.push(p);
  const iJoint = C.length; C.push([j0[0], 0, j0[1]]);
  for (let a = JOINT + 9; a < 272; a += 9) C.push([R1 * Math.cos(a * RAD), 0, R1 * Math.sin(a * RAD)]);                                     // 圈：前面往左、左邊往後、後面往右
  for (let a = 272; a <= 356; a += 9) { const r = R1 - 0.17 * smooth(278, 350, a); C.push([r * Math.cos(a * RAD), 0, r * Math.sin(a * RAD)]); }      // 右邊朝鏡頭回來，稍微往裡收
  C.push([1.115 + DX, 0.02, 0.06], [1.09 + DX, 0.16, 0.27], [1.06 + DX, 0.46, 0.45]);                                                                    // 開始立起來
  const iS1 = C.length, v = (p, m) => (m ? add(p, m) : p), N3 = v(NECK.N3, nk.n3); C.push(NECK.S1, NECK.N1, v(NECK.N2, nk.n2), N3, add(N3, norm3(nk.dir || NECK.dir), 1.6));
  const cr = crom(C, 0.02), raw = cr.pts.slice(0, cr.mark[C.length - 2] + 1), pts = [raw[0]], U = [0]; let acc = 0;
  for (let i = 1; i < raw.length; i++) { const a = raw[i - 1], b = raw[i]; acc += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); pts.push(b); U.push(acc); }
  const at = (u) => { u = clamp(u / acc) * acc; let lo = 0, hi = U.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (U[m] <= u) lo = m; else hi = m; } const k = (u - U[lo]) / (U[hi] - U[lo] || 1); return lerp3(pts[lo], pts[hi], k); };
  return { at, len: acc, uJoint: U[cr.mark[iJoint]], uS1: U[cr.mark[iS1]] };
}
const REST = buildPath(), ASH = REST.len - REST.uS1, LEN = REST.len - REST.uJoint + TAILREST;      // ASH：頭的後緣到肩膀幾公尺；LEN：到尾巴尖幾公尺
const SL = 0.3, NA = 10, BELLY = 2.2;      // 一片鱗多長、一圈幾片、從背中線轉幾弧度以後是腹甲
// 離頭 a 公尺的地方多粗
function radius(a) { const d = LEN - a, r = 0.2 + 0.055 * smooth(0.25, 2.0, a) + 0.015 * smooth(2.0, 4.5, a); return Math.min(r, 0.27 * Math.pow(Math.max(0, d) / 1.5, 0.6) + 0.02); }
// 棘：照 a 排，高矮不一
const SPINES = []; for (let k = 0, a = 0.16; a < LEN - 0.5; k++, a += SL) SPINES.push({ a, h: (0.46 + 0.4 * rnd(k, 3)) * (0.6 + 0.4 * smooth(0.2, 2.2, a)) * (0.25 + 0.75 * smooth(0.4, 4.2, LEN - a)), lean: 22 + 16 * rnd(k, 9) });
// 兩隻前爪搭在身上哪裡（a）：剛好在兩根棘的中間
const mid = (a) => { let b = SPINES[0]; for (const s of SPINES) if (Math.abs(s.a + SL / 2 - a) < Math.abs(b.a + SL / 2 - a)) b = s; return b.a + SL / 2; };
const GRIP = [mid(LEN - 1.3), mid(LEN - 0.8)], AARM = ASH + 0.1;      // 左、右（畫面上）；肩膀在 a = AARM

// ================================================================ 頭（頭自己的座標：+z 鼻尖、+y 頭頂；原點在後腦接脖子的地方）
const HS = 1.3, ML = -0.05, HC = 0.38, JH = [0, ML, 0.03], EYE = [0.158, 0.064, 0.31];      // 嘴的那條線、算距離時的中心、下顎的軸、眼睛
function skull(x, y, z) {
  const ax = Math.abs(x); let d = el(x, y - 0.035, z - 0.14, 0.205, 0.165, 0.215);
  d = smin(d, el(x, y - 0.005, z - 0.42, 0.165, 0.11, 0.25), 0.06); d = smin(d, el(x, y, z - 0.66, 0.118, 0.082, 0.17), 0.05);
  d = smin(d, el(ax - 0.14, y - 0.125, z - 0.25, 0.06, 0.04, 0.12), 0.035);      // 眉骨
  d = smin(d, el(ax - 0.055, y - 0.055, z - 0.77, 0.036, 0.03, 0.045), 0.02);    // 鼻孔的隆起
  d = smin(d, el(ax - 0.175, y, z - 0.07, 0.065, 0.11, 0.13), 0.04);             // 下顎的肌肉
  d = smin(d, el(ax - EYE[0] + 0.006, y - EYE[1], z - EYE[2], 0.04, 0.04, 0.055), 0.012);      // 眼球
  d = smax(d, Math.min(ML - y, z - 0.04), 0.01);                                 // 嘴的那條線以下切掉
  return smax(d, -el(x, y - ML, z - 0.42, 0.115, 0.06, 0.27), 0.01);             // 上顎裡面是凹的，放得下下排的牙
}
function mandible(x, y, z) {      // 下顎自己的座標：原點在軸上，y = 0 是咬合面
  let d = el(x, y + 0.055, z - 0.3, 0.118, 0.078, 0.37); d = smin(d, el(x, y + 0.05, z - 0.03, 0.165, 0.1, 0.12), 0.04);
  d = smax(d, y, 0.008); return smax(d, -el(x, y, z - 0.33, 0.085, 0.04, 0.26), 0.01);
}
// 頭的這個高度、這個前後位置有多寬
const widthOf = (f, y, z) => { for (let x = 0.3; x > 0; x -= 0.001) if (f(x, y, z) < 0) return x; return 0; };      // 從外面往裡找到邊
const TEETH = { up: [], lo: [] };
{ const zs = [0.13, 0.2, 0.275, 0.35, 0.43, 0.51, 0.585, 0.655, 0.715, 0.765], len = [0.04, 0.05, 0.055, 0.05, 0.06, 0.055, 0.075, 0.105, 0.07, 0.05];
  zs.forEach((z, i) => { const w = widthOf(skull, ML + 0.014, z); TEETH.up.push({ b: [w - 0.012, ML + 0.012, z], t: [w - 0.003, ML - len[i], z - 0.012], r: 0.011 + len[i] * 0.08 }); });
  [0.17, 0.25, 0.33, 0.41, 0.48, 0.545, 0.6].forEach((z, i) => { const w = widthOf(mandible, -0.045, z - JH[2]), l = [0.035, 0.04, 0.045, 0.04, 0.05, 0.06, 0.045][i]; TEETH.lo.push({ b: [w - 0.016, -0.012, z - JH[2]], t: [w - 0.024, l, z - JH[2] - 0.006], r: 0.01 + l * 0.07 }); }); }

function body(P) {
  P = P || {}; const S = new Scene(), remain = P.remain || 0, br = P.br || (() => 0), chest = P.chest || 0, path = remain > 0 || !P.neck ? REST : buildPath(P.neck), stretch = (path.len - path.uS1) / ASH;
  const rad = (a) => radius(a) * (1 + 0.032 * br(a) + 0.07 * chest * Math.exp(-Math.pow((a - 2.4) / 1.1, 2)));
  const uOf = (a) => (a >= ASH ? path.uS1 - remain - (a - ASH) : path.uS1 - remain + (ASH - a) * stretch);
  // ---- 一節一節的位置
  const sp = []; for (let a = 0; ; a = a < ASH - 0.001 ? Math.min(ASH, a + 0.07) : a + 0.11) { const e = a >= LEN - 0.02; if (e) a = LEN; const q = path.at(uOf(a)), r = rad(a); let x = q[0], z = q[2]; if (P.tail) { const w = P.tail(a); if (w) { const q2 = path.at(uOf(a) + 0.05), tx = q2[0] - q[0], tz = q2[2] - q[2], l = Math.hypot(tx, tz) || 1; x += -tz / l * w; z += tx / l * w; } } sp.push({ a, r, p: [x, q[1] + r - Math.min(SINK, r * 0.3) + G(x, z), z] }); if (e) break; }
  const n = sp.length; let up = [0, 1, 0];
  for (let i = n - 1; i >= 0; i--) { const s = sp[i], t = norm3(sub(sp[Math.max(0, i - 1)].p, sp[Math.min(n - 1, i + 1)].p)), k = dot(up, t), tr = norm3([up[0] - t[0] * k, up[1] - t[1] * k, up[2] - t[2] * k]), wu = norm3([-t[0] * t[1], 1 - t[1] * t[1] + 1e-6, -t[2] * t[1]]), w = smooth(0.8, 0.45, Math.abs(t[1])); up = norm3(lerp3(tr, wu, w)); s.t = t; s.up = up; s.side = cross(t, up); }
  const frame = (a) => { let i = 0; while (i < n - 2 && sp[i + 1].a < a) i++; const A = sp[i], B = sp[i + 1], k = clamp((a - A.a) / (B.a - A.a)); return { p: lerp3(A.p, B.p, k), r: mix(A.r, B.r, k), t: norm3(lerp3(A.t, B.t, k)), up: norm3(lerp3(A.up, B.up, k)), side: norm3(lerp3(A.side, B.side, k)) }; };

  // ---- 料子
  const SCALE = S.mat({ a: 0.47, s: 0.09, p: 12, b: 0.034, tex: (lx, ly, lz, q) => {
    const t = clamp((ly + q.x) / (2 * q.x)), a = q.a0 + (q.a1 - q.a0) * t, rr = q.y + (q.z - q.y) * t, ph = Math.atan2(lx * q.uz - lz * q.ux, lx * q.ux + lz * q.uz), wb = smooth(BELLY - 0.07, BELLY + 0.07, Math.abs(ph)), lift = q.bl; let h = 0, al = 1;
    if (wb < 1) {
      const u = a / SL, v = ph / TAU * NA;
      for (let i = Math.ceil(u - 1.05); i <= u + 0.7; i++) {      // 靠頭的那一片壓在上面：從最靠頭的找起
        const off = i & 1 ? 0.5 : 0, j = Math.round(v - off), dv = (v - off - j) / 0.62, du = u - i, s = du > 0 ? du / 1.05 : du / 0.7, e = s * s + dv * dv * (1 + 0.8 * Math.max(0, s)); if (e >= 1) continue;
        const m = 1 - Math.sqrt(e), edge = smooth(0, 0.2, m), hv = rnd(i, j), keel = Math.exp(-dv * dv / 0.035) * smooth(-0.8, 0.3, s);
        h = ((0.25 + 0.75 * smooth(-1, 0.9, s)) * (1 - 0.3 * dv * dv) + 0.14 * keel) * edge * (1 + 0.55 * lift);
        al = (0.74 + 0.4 * smooth(-0.5, 1, s) + 0.1 * keel) * (0.86 + 0.28 * hv); al = mix(mix(0.34, 1.9, lift * 0.8), al, smooth(0, 0.11 + 0.1 * lift, m)); break;      // 鱗片的縫：平常是暗的，吸氣張開時露出底下淺色的皮
      }
    }
    if (wb > 0) { const f = a / (SL * 0.5), g = f - Math.floor(f), mid = Math.exp(-Math.pow((Math.PI - Math.abs(ph)) / 0.07, 2)); h = mix(h, Math.pow(g, 0.6) * 0.8, wb); al = mix(al, 1.86 * (0.84 + 0.18 * g) * (1 - 0.42 * smooth(0.14, 0, g)) * (1 - 0.2 * mid), wb); }
    al *= 0.84 + 0.32 * fbm(a * 0.9 + 3, ph * 0.8, 5.5); tex(h * smooth(0.03, 0.12, rr), al); } });
  const SPINE = S.mat({ a: 0.19, s: 0.14, p: 9, b: 0.01, tex: (x, y, z) => { const g = n3(x * 60, y * 22, z * 60); tex(g, 0.8 + g * 0.4); } });
  const BONE = S.mat({ a: 1.05, s: 0.25, p: 11, b: 0.008, tex: (x, y, z) => { const g = Math.sin(y * 150 + n3(x * 30, y * 30, z * 30) * 3); tex(g, 0.92 + g * 0.08); } });
  const LEG = S.mat({ a: 0.47, s: 0.16, p: 10, b: 0.02, tex: (x, y, z) => { const a = Math.atan2(x, z), g = Math.sin(y * 62 + Math.sin(a * 3) * 1.5) * Math.sin(a * 5 + y * 20), f = fbm(x * 14, y * 14, z * 14); tex(g * 0.6 + f * 0.4, 0.8 + g * 0.16 + f * 0.26); } });
  const TONGUE = S.mat({ a: 0.62, s: 0.3, p: 14 });
  const eyeOpen = P.eye === undefined ? 1 : P.eye, gl = P.glow || 0;
  const hide = (x, y, z) => { const c = fbm(x * 9 + 2, y * 9, z * 7), pl = Math.sin(z * 38 + c * 6) * Math.sin(Math.abs(x) * 34 + y * 26 + c * 5); return [pl * 0.5 + c * 0.7, 0.8 + 0.3 * c + 0.1 * pl]; };
  const HEAD = S.mat({ a: 0.5, s: 0.2, p: 12, b: 0.014, tex: (x, y, z0) => {
    x /= HS; y /= HS; const z = z0 / HS + HC, ax = Math.abs(x); let [h, al] = hide(x, y, z), em = 0;
    if (y < ML + 0.006 && z > 0.05) { al = 0.2; h = 0; if (gl > 0) em = gl * 0.6 * Math.exp(-(Math.pow(z - 0.2, 2) + x * x) / 0.05); } else if (z > 0.06) al *= 1 - 0.3 * smooth(ML + 0.035, ML + 0.008, y);      // 嘴裡、嘴唇
    al *= 1 + 0.25 * smooth(0.06, 0.13, y) * smooth(0.6, 0.3, z) * smooth(0.1, 0.0, ax);                                                 // 鼻梁到額頭亮一點
    if (Math.hypot((ax - 0.057) / 0.015, (y - 0.066) / 0.012, (z - 0.8) / 0.024) < 1) al *= 0.1;                                          // 鼻孔
    if (ax > 0.09) { const ez = (z - EYE[2]) / 0.06, ey = (y - EYE[1]) / (0.04 * Math.max(0.06, eyeOpen)), er = Math.hypot(ez, ey, (ax - EYE[0]) / 0.06); if (er < 1.5) { al *= mix(0.3, 1, smooth(1, 1.5, er)); h = 0; if (er < 1) { if (Math.abs(ez - ey * 0.04) < 0.26 * (1 - 0.55 * ey * ey) && Math.abs(y - EYE[1]) < 0.033) al = 0.04; else { em = 1; al = 6; } } } }      // 眼窩、琥珀色的虹膜、豎瞳
    tex(h, al, em); } });
  const JAW = S.mat({ a: 0.5, s: 0.2, p: 12, b: 0.014, tex: (x, y, z0) => { x /= HS; y /= HS; const z = z0 / HS + 0.3; let [h, al] = hide(x, y, z + 0.4); let em = 0; if (y > -0.012) { al = 0.2; h = 0; if (gl > 0) em = gl * 0.55 * Math.exp(-(Math.pow(z - 0.17, 2) + x * x) / 0.045); } else al *= (1 - 0.3 * smooth(-0.04, -0.014, y)) * (1 + 0.7 * smooth(-0.07, -0.12, y)); tex(h, al, em); } });      // 咬合面是暗的，下巴底下接腹甲的淺色

  // ---- 身體：一節一節的管子，頭尾相接
  S.group(0); for (let i = 0; i + 1 < n; i++) { const A = sp[i], B = sp[i + 1]; if (i < 3) continue; const q = S.cone(A.p, B.p, A.r, B.r, SCALE), u = norm3(add(A.up, B.up)); q.a0 = A.a; q.a1 = B.a; q.ux = q.r0 * u[0] + q.r1 * u[1] + q.r2 * u[2]; q.uz = q.r6 * u[0] + q.r7 * u[1] + q.r8 * u[2]; q.bl = br((A.a + B.a) / 2); }
  // ---- 背上的棘
  for (const s of SPINES) { if (Math.min(Math.abs(s.a - GRIP[0]), Math.abs(s.a - GRIP[1])) < SL * 0.75) continue; const f = frame(s.a), h = s.h * f.r, c = Math.cos(s.lean * RAD), k = Math.sin(s.lean * RAD), b = add(f.p, f.up, f.r - 0.03), d = [f.up[0] * c - f.t[0] * k, f.up[1] * c - f.t[1] * k, f.up[2] * c - f.t[2] * k]; S.cone(b, add(b, d, h + 0.03), 0.045 + h * 0.2, 0.004, SPINE); }

  // ---- 頭
  // 頭朝哪裡：脖子立起來的時候頭不會跟著朝天，level 越大越接近平視；yaw 是繞著地面的直軸轉
  const hd = P.head || {}, t0 = sp[0].t, u0 = sp[0].up, lv = hd.level || 0, hz = norm3([t0[0] - u0[0] * t0[1], 0, t0[2] - u0[2] * t0[1]]), yw = (hd.yaw || 0) * RAD, F0 = norm3(lerp3(t0, hz, lv)), F = [F0[0] * Math.cos(yw) + F0[2] * Math.sin(yw), F0[1], -F0[0] * Math.sin(yw) + F0[2] * Math.cos(yw)];
  const Hr = basis(sp[0].p, F, norm3(lerp3(u0, [0, 1, 0], lv))).at([0, 0, 0], hd.pitch || 0, 0, hd.roll || 0), jaw = P.jaw || 0, Jr = Hr.at([JH[0] * HS, JH[1] * HS, JH[2] * HS], jaw, 0, 0), Hd = { p: (v) => Hr.p([v[0] * HS, v[1] * HS, v[2] * HS]) }, J = { p: (v) => Jr.p([v[0] * HS, v[1] * HS, v[2] * HS]) };
  S.group(0.06); for (let i = 0; i < 3; i++) { const A = sp[i], B = sp[i + 1], q = S.cone(A.p, B.p, A.r, B.r, SCALE), u = norm3(add(A.up, B.up)); q.a0 = A.a; q.a1 = B.a; q.ux = q.r0 * u[0] + q.r1 * u[1] + q.r2 * u[2]; q.uz = q.r6 * u[0] + q.r7 * u[1] + q.r8 * u[2]; q.bl = br(A.a); }
  S.sdf(Hr.at([0, 0, HC * HS]), (x, y, z) => skull(x / HS, y / HS, z / HS + HC) * HS, 0.58 * HS, HEAD, 0.72);
  S.group(0); S.sdf(Jr.at([0, 0, 0.3 * HS]), (x, y, z) => mandible(x / HS, y / HS, z / HS + 0.3) * HS, 0.5 * HS, JAW, 0.72);
  // 牙：上排掛在嘴唇外面，嘴閉著也看得到；下排藏在上顎裡面，張嘴才露出來
  for (const s of [1, -1]) { for (const t of TEETH.up) S.cone(Hd.p([t.b[0] * s, t.b[1], t.b[2]]), Hd.p([t.t[0] * s, t.t[1], t.t[2]]), t.r * HS, 0.0035, BONE); for (const t of TEETH.lo) S.cone(J.p([t.b[0] * s, t.b[1], t.b[2]]), J.p([t.t[0] * s, t.t[1], t.t[2]]), t.r * HS, 0.003, BONE); }
  // 舌頭：平常收在嘴裡；伸出來時前端分岔
  S.group(0.01); S.cone(J.p([0, -0.022, 0.1]), J.p([0, -0.016, 0.42]), 0.04, 0.026, TONGUE);
  if (P.tongue > 0) { const e = P.tongue, w = P.tflick || 0, a = J.p([0, -0.012, 0.42]), b = J.p([0, 0.014, 0.66]), c = J.p([0, 0.012 + Math.sin(w) * 0.03 * e, 0.66 + 0.2 * e]); S.cone(a, b, 0.02, 0.011, TONGUE); S.cone(b, c, 0.011, 0.008, TONGUE); for (const s of [1, -1]) S.cone(c, J.p([s * 0.035 * e, 0.012 + Math.sin(w) * 0.03 * e + Math.sin(w + 1) * 0.035 * e, 0.66 + 0.33 * e]), 0.007, 0.003, TONGUE); }
  if (P.glow > 0) { S.group(0); S.ell(Hr.at([0, (ML - 0.03) * HS, 0.2 * HS]), [0.055 * HS, 0.036 * HS, 0.1 * HS], S.mat({ em: 0.28 + 0.34 * P.glow })); }
  // 角：兩支大的往後彎；臉頰各兩根短的
  for (const s of [1, -1]) {
    S.group(0.012); const hp = [[0.105, 0.14, 0.03], [0.15, 0.225, -0.12], [0.195, 0.33, -0.29], [0.215, 0.46, -0.42], [0.2, 0.585, -0.47]].map((v) => Hd.p([v[0] * s, v[1], v[2]])), hr = [0.062, 0.052, 0.037, 0.021, 0.004]; for (let i = 0; i < 4; i++) S.cone(hp[i], hp[i + 1], hr[i], hr[i + 1], BONE);
    S.group(0.008); S.cone(Hd.p([s * 0.2, -0.0, 0.0]), Hd.p([s * 0.33, 0.03, -0.17]), 0.036, 0.004, BONE); S.cone(Hd.p([s * 0.19, -0.085, 0.02]), Hd.p([s * 0.285, -0.12, -0.11]), 0.03, 0.004, BONE);
  }
  S.group(0); for (const [z, h] of [[0.36, 0.035], [0.25, 0.06], [0.13, 0.085], [0.02, 0.1]]) S.cone(Hd.p([0, 0.17 - Math.pow(z - 0.14, 2) * 0.7, z]), Hd.p([0, 0.2 + h, z - 0.05 - h * 0.5]), 0.03, 0.004, SPINE);

  // ---- 前爪
  const sh = frame(AARM), ven = [-sh.up[0], -sh.up[1], -sh.up[2]], back = [-sh.t[0], -sh.t[1], -sh.t[2]], arms = P.arm || [{}, {}], hands = [];
  [0, 1].forEach((ix) => {
    const A = arms[ix] || {}, sgn = dot(sh.side, [1, 0, 0]) * (ix ? 1 : -1) >= 0 ? 1 : -1, sd = [sh.side[0] * sgn, sh.side[1] * sgn, sh.side[2] * sgn], reach = A.reach || 0, hook = A.hook || 0;
    const J0 = add(add(sh.p, sd, sh.r * 0.8), ven, sh.r * 0.3), L1 = 0.56, L2 = 0.56, wup = [0, 1, 0];
    // 搭上去的手：扣住自己的身體（這一節在 GRIP[ix]）。no：那一節「朝外」的那一邊（離肩膀遠的那邊）；at(轉幾度, 離表面多遠, 沿著身體移多少)
    const g = frame(GRIP[ix]), tt = g.t; let no = norm3(cross(wup, tt)); if (dot(no, sub(g.p, J0)) < 0) no = [-no[0], -no[1], -no[2]];
    const at = (deg, off, along) => { const c = along ? frame(GRIP[ix] - along) : g; let m = norm3(cross(wup, c.t)); if (dot(m, no) < 0) m = [-m[0], -m[1], -m[2]]; return add(add(c.p, m, (c.r + off) * Math.sin(deg * RAD)), wup, (c.r + off) * Math.cos(deg * RAD)); };
    const hk = { wrist: at(-30, 0.115), toes: [-1, 0, 1].map((j) => [at(-3, 0.068, j * 0.062), at(23, 0.054, j * 0.072), at(50, 0.05, j * 0.08), at(80, 0.02, j * 0.08)]), dew: [at(-34, 0.06, -0.02), at(-52, 0.045, -0.03), at(-74, 0.018, -0.03)] };
    // 收著：貼在身體兩側往後折；伸出去：舉到要搭的地方上面；再放下去
    const fT = frame(AARM + 0.44), sT = dot(fT.side, sd) >= 0 ? 1 : -1, wTuck = add(add(fT.p, fT.side, sT * (fT.r + 0.085)), wup, 0.02), bT = frame(AARM + 0.8).t, wHover = add(add(hk.wrist, wup, 0.2), no, -0.1); let wr = add(lerp3(wTuck, wHover, reach), wup, Math.sin(reach * Math.PI) * 0.1), fd = norm3(lerp3([-bT[0], -bT[1] + 0.08, -bT[2]], add(no, wup, -0.25), reach)), pn = norm3(lerp3(add(wup, sd, -0.3), add(wup, no, 0.5), reach)); pn = [pn[0] * (reach > 0.5 ? -1 : 1), pn[1] * (reach > 0.5 ? -1 : 1), pn[2] * (reach > 0.5 ? -1 : 1)];
    // 自由的手：手指的方向 fd、掌心朝 pn
    const k0 = dot(pn, fd); pn = norm3([pn[0] - fd[0] * k0, pn[1] - fd[1] * k0, pn[2] - fd[2] * k0]); const hs = cross(fd, pn), curl = mix(0.3, 0.6, reach), free = { wrist: wr, toes: [], dew: null };
    for (const j of [-1, 0, 1]) { const dir = norm3(add(fd, hs, j * 0.3)), rotd = (ang) => add([dir[0] * Math.cos(ang), dir[1] * Math.cos(ang), dir[2] * Math.cos(ang)], pn, Math.sin(ang)), b = add(add(wr, fd, 0.13), hs, j * 0.066), p1 = add(b, rotd(0.3 * curl), 0.13), p2 = add(p1, rotd(0.95 * curl), 0.11), tp = add(p2, rotd(1.7 * curl), 0.14); free.toes.push([b, p1, p2, tp]); }
    { const b = add(add(wr, fd, 0.04), hs, -0.02), p1 = add(add(b, fd, -0.07), pn, 0.05); free.dew = [b, p1, add(add(p1, fd, -0.03), pn, 0.1)]; }
    // 沒搭上去的時候：手不能陷進身體或地裡，陷進去就推出來
    if (hook < 1) { const fix = (q, r) => { for (let it = 0; it < 3; it++) for (let i = 0; i + 1 < n; i++) { const A = sp[i], Bq = sp[i + 1]; if ((A.a < AARM - 0.25 || A.a > AARM + 1.6) && Math.abs(A.a - GRIP[ix]) > 0.9) continue; const d = sub(Bq.p, A.p), w = sub(q, A.p), h = clamp(dot(w, d) / dot(d, d)), c = add(A.p, d, h), v = sub(q, c), l = Math.hypot(v[0], v[1], v[2]) || 1e-6, need = mix(A.r, Bq.r, h) + r + 0.02; if (l < need) { q[0] = c[0] + v[0] / l * need; q[1] = c[1] + v[1] / l * need; q[2] = c[2] + v[2] / l * need; } } const gy = G(q[0], q[2]) + r + 0.012; if (q[1] < gy) q[1] = gy; };
      const both = (a, b, r) => { for (const k of [0.33, 0.67]) { const m = lerp3(a, b, k), m0 = m.slice(); fix(m, r); for (let i = 0; i < 3; i++) { a[i] += m[i] - m0[i]; b[i] += m[i] - m0[i]; } } };      // 兩個關節中間那一段也不能陷進去
      fix(free.wrist, 0.06); for (const t of free.toes) { fix(t[0], 0.042); fix(t[1], 0.038); fix(t[2], 0.032); fix(t[3], 0.006); both(t[0], t[1], 0.04); both(t[1], t[2], 0.035); both(t[2], t[3], 0.02); } fix(free.dew[0], 0.036); fix(free.dew[1], 0.03); fix(free.dew[2], 0.006); both(free.dew[1], free.dew[2], 0.02); }
    let hand = free; if (hook > 0) { const arc = Math.sin(hook * Math.PI) * 0.07, L = (a, b) => { const q = lerp3(a, b, hook); q[1] += arc; return q; }; hand = { wrist: L(free.wrist, hk.wrist), toes: free.toes.map((t, i) => t.map((p, m) => L(p, hk.toes[i][m]))), dew: free.dew.map((p, m) => L(p, hk.dew[m])) }; }
    wr = hand.wrist; const pole = norm3(add(add(sd, sh.up, 0.5), back, 0.35 + 0.5 * (1 - reach))), el = knee(J0, wr, L1, L2, pole);
    S.group(0.05); S.ell(new T(null, J0), [0.13, 0.13, 0.13], LEG); S.cone(J0, el, 0.115, 0.088, LEG); S.cone(el, wr, 0.088, 0.06, LEG);
    S.group(0.02); const kn = lerp3(lerp3(hand.toes[0][0], hand.toes[2][0], 0.5), wr, 0.1); S.cone(wr, kn, 0.056, 0.058, LEG);
    for (const t of hand.toes) { S.group(0.012); S.cone(kn, t[0], 0.05, 0.04, LEG); S.cone(t[0], t[1], 0.04, 0.036, LEG); S.cone(t[1], t[2], 0.036, 0.03, LEG); S.group(0); S.cone(lerp3(t[1], t[2], 0.86), t[3], 0.024, 0.0035, BONE); }
    S.group(0.012); S.cone(wr, hand.dew[0], 0.045, 0.034, LEG); S.cone(hand.dew[0], hand.dew[1], 0.034, 0.028, LEG); S.group(0); S.cone(lerp3(hand.dew[0], hand.dew[1], 0.8), hand.dew[2], 0.022, 0.0035, BONE);
    hands.push({ J0, el, wrist: wr, toes: hand.toes, dew: hand.dew, gap: Math.hypot(...sub(wr, J0)) });
  });

  S.headT = Hr; S.jawT = Jr; S.eyes = [1, -1].map((s) => Hd.p([s * (EYE[0] + 0.036), EYE[1], EYE[2]])); S.mouth = Hd.p([0, ML - 0.02, 0.62]); S.throat = Hd.p([0, ML - 0.03, 0.3]); S.nostrils = [1, -1].map((s) => Hd.p([s * 0.057, 0.07, 0.83]));
  S.tip = sp[n - 1].p; S.spine = sp; S.hands = hands; S.frame = frame; return S;
}
module.exports = { body, G, REST, LEN, ASH, AARM, GRIP, SL, radius, skull, mandible, TEETH, ML, JH, buildPath };
