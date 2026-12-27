'use strict';
/*
 * 巫女的身體（只在製作時用）。全程戴著般若面（自己設計的：骨白漆面、兩支細角、深皺的眉、裂開的嘴和尖牙），不露臉。其他照對戰中的樣子：白色小袖、寬大的袖子鑲著緋紅的滾邊，緋紅袴；黑長髮用紅白紙繩束起；右手一支御幣（木桿、兩串白色紙垂）。
 * 荒魂（P.wild 0～1）：衣襬轉黑、面具的眼睛發紅、頭髮揚起來。長刀只出現在她背後的影子上（miko.js 的 shade），身上不畫。
 * 單位公尺，腳底 y = 0，頭頂約 1.62。臉朝 +z，她的左手是 +x（畫面右邊）。
 * 紅色的布不自己發光：料子的 TE 寫 RED（繩子、滾邊）或 HK（袴）當記號，miko.js 再照那一點有多亮換成代表色。
 */
const E = require('./engine.js'), { Scene, T, knee, lerp3, add3, norm3, mix, smooth, clamp, n3, fbm, tex } = E, RED = 0.5, HK = 0.22;
// MK：面具比臉大多少（底下的尺寸都還沒乘）。般若面的嘴：往兩邊大大裂開、嘴角往上。回傳 [上緣, 下緣]；lipAt = 在嘴的外面多遠
const MK = 1.1, MW = 0.0605, mouth = (x) => { const u = x / MW, q = u * u; return q > 1 ? null : [-0.0415 - 0.0075 * q + 0.008 * q * q, -0.0885 + 0.034 * q + 0.0135 * q * q * q]; };
const lipAt = (x, y) => { let d = 1; for (let i = -14; i <= 14; i++) { const X = i / 14 * MW, m = mouth(X); d = Math.min(d, Math.hypot(x - X, y - m[0]), Math.hypot(x - X, y - m[1])); } const m = mouth(x); return m && y < m[0] && y > m[1] ? -d : d; };
const sock = (ax, y) => { const X = ax - 0.034, Y = y - 0.0105 - X * 0.3; return Math.hypot(X / 0.0235, Y / 0.0122); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const el = (x, y, z, rx, ry, rz) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; };
const cap = (x, y, z, a, b, r0, r1) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * h, y - a[1] - dy * h, z - a[2] - dz * h) - mix(r0, r1, h); };
const spline = (P, t) => { const n = P.length - 1, u = clamp(t) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)]; return [0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f)); };
// 整個人放大 k 倍（鏡頭也放大一樣多）：engine.js 量「凹的地方多暗」用的是固定的公尺數，真人大小的手臂和身體中間會全黑，放大以後才剛好
const SCALE = 2.4; function grow(S, k) {
  for (const m of S.mats) if (m.tex) { const t = m.tex; m.tex = (x, y, z, q) => t(x / k, y / k, z / k, q); m.b *= k; }
  for (const q of S.q) { q.cx *= k; q.cy *= k; q.cz *= k; q.B *= k; q.k *= k; if (q.t === 5) { const f = q.fn; q.fn = (x, y, z) => f(x / k, y / k, z / k) * k; continue; } if (q.t === 4) { const f = q.fn; q.fn = (y, a) => f(y / k, a) * k; q.y *= k; q.z *= k; continue; } q.x *= k; q.y *= k; q.z *= k; q.w *= k; q.e /= k; if (q.cut > -9) q.cut *= k; } return S; }
function along(p, d, hint) { const y = norm3(d), k = hint[0] * y[0] + hint[1] * y[1] + hint[2] * y[2], z = norm3([hint[0] - y[0] * k, hint[1] - y[1] * k, hint[2] - y[2] * k]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p); }

/*
 * P = { root, yaw, lean, sway 身體往旁邊歪, breath 0～1, wind 風（弧度，繞一圈接得起來）, wind2 吹御幣的風（沒寫 = 一樣）, gust 風多大, step [左腳往前多少, 右腳] －1～1, foot [左 [x, y, z], 右], head { yaw, pitch, roll }, eyeGlow 面具的眼睛亮多少, burn 紙垂燒多少,
 *       R { p 右手, d 御幣朝哪裡, pole, low 拳頭下面露出多長的柄 }, L { p, pole }, shide 紙垂擺多少, fly 紙垂往哪裡甩 [x, y, z], wild 0～1 }
 */
module.exports = function body(P) {
  const S = new Scene(), W = P.wind || 0, gu = P.gust === undefined ? 1 : P.gust, wild = P.wild || 0, W2 = P.wind2 === undefined ? W : P.wind2, sway = (w, k, s) => (Math.sin(w + k) * 0.7 + Math.sin(w * 2 + k * 2.3) * 0.3) * s * gu, sw = (k, s) => sway(W, k, s), sp = (k, s) => sway(W2, k, s);      // sw 袖子、頭髮；sp 御幣和紙垂
  const fold = (f, s) => (x, y, z) => { const w = Math.sin(x * f + fbm(x * 5 + s, y * 3, z * 5) * 3.5 + y * 5); tex(w * 0.4 + fbm(x * 14, y * 9, z * 14 + s) * 0.2, 0.94 + w * 0.06); };
  // 料子的 n 只是名字：檢查身體各部分有沒有互相穿過去的時候用
  const KOSODE = S.mat({ n: 'KOSODE', a: 0.85, b: 0.014, tex: (x, y, z) => {      // 小袖：交叉的領子（白領裡面露一條紅的）、胸前的褶
    const f = fbm(x * 12, y * 9, z * 12), w = Math.sin(x * 40 + y * 26 + f * 3) * 0.3; let a = 0.94 + w * 0.06 + f * 0.05, h = f * 0.2 + w * 0.5, em = 0;
    if (z > 0) { const c = Math.abs(x) - (y - 0.045) * 0.42, r = -Math.abs(x) + (y - 0.1) * 0.52, over = x + (y - 0.045) * 0.42; const d = Math.abs(over) < 0.02 || Math.abs(c) < 0.018 ? 1 : 0; if (y > -0.05) { a += d * 0.06; h += d * 0.9; if (r > 0) a = 0.62; if (Math.abs(r) < 0.0085) em = RED; const e = Math.abs(over + 0.024) < 0.0035 && y < 0.05 ? 1 : 0; a *= 1 - e * 0.35; } }
    tex(h, a, em); } });
  const SLV = S.mat({ n: 'SLV', a: 0.96, b: 0.012, tex: (X0, Y0, z, q) => { const x = X0 / q.sh[1], y = Y0 - q.sh[0] * X0, w = Math.sin(x * 26 + y * 2), e = Math.abs(y + 0.366) < 0.0055 || Math.abs(y + 0.343) < 0.0032 || Math.abs(x - 0.1045) < 0.0045 ? RED : 0; tex(w * 0.25 * smooth(0.02, -0.2, y), 0.95 + w * 0.05 * smooth(0.0, -0.2, y), e); } }), ARM = S.mat({ n: 'ARM', a: 0.84, b: 0.016, tex: fold(30, 4) });
  const HAK = S.mat({ n: 'HAK', a: 0.5, s: 0.05, p: 7, b: 0.012, tex: (x, Y, z) => { const y = Y - 0.4, a = Math.atan2(x, z / 0.76), f = fbm(x * 9, y * 5, z * 9), pl = Math.abs(((a * 3.1 + 40.5) % 1) - 0.5) * 2, dk = wild * smooth(-0.36, -0.86, y + (f - 0.5) * 0.3); tex(f * 0.12 + smooth(0.8, 1, pl) * -0.7, (0.95 + f * 0.05 - smooth(0.7, 1, pl) * 0.34) * (1 - dk * 0.92), HK); } }), BELT = S.mat({ n: 'BELT', a: 0.5, b: 0.008, tex: (x, y, z) => { const f = Math.sin(y * 90 + x * 30) * 0.4; tex(f, 0.92 + f * 0.12, HK); } }), OBI = S.mat({ n: 'OBI', a: 0.62, s: 0.05, p: 8, b: 0.008, tex: (x, y, z) => { const f = Math.sin(y * 90 + x * 30) * 0.4; tex(f, 0.92 + f * 0.12, RED); } });
  const HAIR = S.mat({ n: 'HAIR', a: 0.11, s: 0.4, p: 9, b: 0.012, tex: (x, y, z) => { const a = Math.atan2(x, z), q = n3(a * 16 + 30, y * 3 + 4, 2) * 0.6 + n3(a * 40, y * 5, 7) * 0.4; tex(q, 0.62 + q * 0.75); } }), LOCK = S.mat({ n: 'LOCK', a: 0.11, s: 0.4, p: 9, b: 0.01, tex: (x, y, z) => { const q = n3(x * 210, 4, z * 160) * 0.65 + n3(x * 460 + 3, 9, z * 240) * 0.35; tex(q * 0.4, 0.8 + q * 0.4); } });
  const SIDE = S.mat({ n: 'SIDE', a: 0.1, s: 0.34, p: 8 }), CORD = S.mat({ n: 'CORD', a: 0.86, b: 0.01, tex: (x, y, z) => { const k = ((y * 62 + 40) % 1) < 0.5; tex(k ? 0.4 : 0, k ? 0.8 : 1, k ? RED : 0); } }), PAPER = S.mat({ n: 'PAPER', a: 0.98, b: 0.004, tex: (x, y, z) => { const c = Math.abs(x) < 0.004 ? 0.85 : 1, bu = P.burn || 0, n = fbm(x * 34 + 7, y * 34 + (P.root[2] || 0), z * 9 + 2), ch = bu * smooth(0.35, 0.62, n + bu * 0.14); tex(0, c * (1 - ch * 0.93), bu * RED * smooth(0.42, 0.52, n) * smooth(0.72, 0.6, n) * 1.6); } }), WOOD = S.mat({ n: 'WOOD', a: 0.34, s: 0.1, p: 9, b: 0.008, tex: (x, y, z) => { const g = n3(x * 90, y * 7, z * 90); tex(g, 0.75 + g * 0.5); } });
  const SKIN = S.mat({ n: 'SKIN', a: 0.72, s: 0.05, p: 8 }), TABI = S.mat({ n: 'TABI', a: 0.56 }), GETA = S.mat({ n: 'GETA', a: 0.3 }), GOLD = S.mat({ n: 'GOLD', a: 0.5, s: 0.7, p: 14 }), DARK = S.mat({ n: 'DARK', a: 0.05 });
  // 般若面：骨白的漆、細裂痕、凹的地方積著舊色；牙齒畫在嘴裡，嘴唇、眼眶一點朱紅
  const MASK = S.mat({ n: 'MASK', a: 0.86, s: 0.2, p: 12, b: 0.004, tex: (X0, Y0, Z0) => {
    const x = X0 / MK, y = Y0 / MK, z = Z0 / MK, ax = Math.abs(x), f = fbm(x * 22 + 3, y * 22, z * 22), cr = Math.abs(fbm(x * 13 + 9, y * 11 + 4, 7) - 0.5) < 0.0055 ? 1 : 0; let a = 0.95 + f * 0.1 - cr * 0.3, em = 0, h = f * 0.2 - cr;
    if (z > 0.03) {
      const line = (d, w, k) => { const q = smooth(w, w * 0.35, Math.abs(d)) * k; a *= 1 - q; h -= q; };
      // 眉間的直紋、眉頭上面一道一道的皺、鼻翼往外到嘴角的兩道深溝
      if (y > 0.024) line(ax - 0.0065 - (y - 0.03) * 0.1, 0.0026, 0.75 * smooth(0.078, 0.05, y)); const br = 0.026 + (ax - 0.01) * 0.62; if (ax > 0.008) { line(y - br - 0.0165, 0.0026, 0.6 * smooth(0.062, 0.04, ax)); line(y - br - 0.0265, 0.0022, 0.4 * smooth(0.054, 0.03, ax)); }
      if (ax > 0.012 && ax < 0.072) { line(y + 0.0235 - (ax - 0.014) * 0.05 + Math.pow((ax - 0.03) / 0.03, 2) * 0.004, 0.0032, 0.7 * smooth(0.074, 0.055, ax)); }
      const e = sock(ax, y); if (e < 1) { a *= mix(0.16, 0.7, smooth(0.55, 1, e)); } if (e > 0.8 && e < 1.16 && y < 0.012 + (ax - 0.034) * 0.3) em = RED * 0.7;      // 下眼眶沾一點朱紅
      const m = mouth(x); if (m) { const [top, bot] = m, u2 = (x / MW) * (x / MW), tooth = Math.abs((((ax / 0.0092) + 10) % 1) - 0.5) < 0.41, up = 0.0105 * (1 - 0.3 * u2), dn = 0.0092 * (1 - 0.3 * u2), fu = 1 - Math.abs(ax - 0.0315) / 0.0056, fd = 1 - Math.abs(ax - 0.0225) / 0.005;
        if (y < top && y > bot) { const T1 = top - y, T2 = y - bot; if ((T1 < up && tooth) || T1 < 0.0235 * fu || (T2 < dn && tooth) || T2 < 0.0205 * fd) { a = T1 < T2 ? 3 : 1.7; em = 0; h = 0; } else { a = 0.02; em = 0; h = 0; } } }      // 牙齒在鼻子的影子裡，要畫得比漆面亮
      const o = lipAt(x, y); if (o > 0 && o < 0.0056) { em = RED * 0.72; a = 0.6; h = smooth(0, 0.003, o) * 0.8; }
    }
    tex(h, a, em); } });
  const EYEB = S.mat({ n: 'EYEB', a: 1.5, s: 0.9, p: 16, b: 0, tex: (x, y, z) => { const g = P.eyeGlow || 0, r = Math.hypot(x, y * 1.05); tex(0, r < 0.0056 ? 0.02 : 1, g > 0 ? g * (r < 0.0056 ? 1 : 0.62) : 0); } }), HORN = S.mat({ n: 'HORN', a: 0.7, s: 0.3, p: 10, b: 0.006, tex: (x, y, z) => { const g = n3(x * 60, y * 24, z * 60); tex(g * 0.3, 0.9 + g * 0.14); } });

  const quiet = P.hem === undefined ? 1 : P.hem, qk = (s) => (s > 0 ? quiet : 1);      // 停留的時候只有御幣那一邊的袖子、紙垂、鬢髮在動
  const br = P.breath || 0, root = new T(null, P.root || [0, 0, 0]).at([0, 0, 0], 0, P.yaw || 0, 0), pel = root.at([0, 0.96, 0], (P.lean || 0) * 0.4, 0, P.sway || 0), ch = pel.at([0, 0.24, 0], (P.lean || 0) * 0.6, P.twist || 0, -(P.sway || 0) * 0.6);
  // ---- 袴：從腰往下散開，一道一道的褶；往前的那條腿把布頂起來
  const st = P.step || [0, 0], LEN = 0.9, gh = gu * (P.hem === undefined ? 1 : P.hem);      // hem：裙襬動多少（停留的時候不動，才不會每一格都要重存一大片）
  const hakR = (y, a) => {
    const t = clamp((0.09 - y) / (LEN + 0.09)), pl = 1 - Math.pow(Math.abs(((a * 3.1 + 40.5) % 1) - 0.5) * 2, 3), split = Math.exp(-Math.pow(a / 0.1, 2)) * 0.022 * smooth(0.25, 0.8, t); let r = 0.122 + 0.19 * Math.pow(t, 0.92) + 0.02 * smooth(0.03, 0.1, t) + pl * 0.017 * smooth(0.05, 0.5, t) - split;
    for (const s of [0, 1]) { const c = s ? -0.55 : 0.55, d = a - c; r += Math.max(-0.4, st[s]) * 0.15 * Math.exp(-d * d / 0.24) * smooth(0.2, 0.75, t); }
    return r + Math.sin(a * 2 + W + t * 2.4) * 0.011 * t * gh + Math.sin(a * 5 - W * 2 + t * 4) * 0.006 * t * gh; }, hem = (a) => -LEN + 0.018 * Math.sin(a * 3 + W) * gh + 0.05 * Math.max(0, st[0]) * Math.exp(-Math.pow((a - 0.5) / 0.5, 2)) + 0.05 * Math.max(0, st[1]) * Math.exp(-Math.pow((a + 0.5) / 0.5, 2));
  S.group(0); S.sdf(pel.at([0, -0.4, 0]), (x, Y, z) => { const y = Y - 0.4, zz = z / 0.76, r = Math.sqrt(x * x + zz * zz), q = Math.max((r - 0.17 - 0.3 * clamp((0.09 - y) / 0.95)) * 0.62, y - 0.09, -LEN - 0.03 - y); if (q > 0.03) return q; const a = Math.atan2(x, zz); return Math.max((r - hakR(Math.max(-LEN, Math.min(0.09, y)), a)) * 0.42, y - 0.09, hem(a) - y); }, 0.74, HAK, 1);
  // 腳：白足袋、木屐
  (P.foot || [[0.085, 0, 0.05], [-0.085, 0, 0.0]]).forEach((q, i) => { const F = root.at(q, 0, i ? -6 : 6, 0); S.group(0.02); S.ell(F.at([0, 0.075, 0.05], 8), [0.04, 0.036, 0.105], TABI); S.cone(F.p([0, 0.09, 0.0]), F.p([0, 0.16, -0.01]), 0.034, 0.034, TABI); S.group(0); S.box(F.at([0, 0.035, 0.03]), [0.05, 0.011, 0.125], 0.006, GETA); for (const z of [0.09, -0.03]) S.box(F.at([0, 0.012, z]), [0.045, 0.016, 0.013], 0.003, GETA); });
  // ---- 上身
  S.group(0.03); S.turn(ch, -0.21, 0.225, 1, 0.68, (y, a) => { const top = smooth(0.12, 0.225, y); return (0.126 + 0.02 * smooth(-0.18, 0.04, y) + 0.008 * Math.exp(-Math.pow((y - 0.02) / 0.07, 2)) * Math.max(0, Math.cos(a)) + 0.004 * Math.sin(a * 9 + y * 20) * smooth(-0.02, -0.18, y)) * (1 - top * mix(0.68, 0.42, Math.abs(Math.sin(a)))) + br * 0.002; }, KOSODE, 0.36);
  S.group(0.01); S.turn(pel, 0.03, 0.115, 1, 0.74, () => 0.1345, BELT, 0.2);
  // 腰前面的大蝴蝶結，兩條帶子垂下來
  S.group(0.008); const kn = pel.at([0, 0.068, 0.11]); S.ell(kn, [0.022, 0.024, 0.018], OBI); for (const s of [1, -1]) { S.ell(kn.at([s * 0.05, 0.008, -0.004], 0, s * 14, s * 12), [0.046, 0.03, 0.013], OBI); let q = kn.at([s * 0.012, -0.01, 0.006], -16, 0, s * 9); for (let i = 0; i < 2; i++) { const n = q.at([0, -0.115, 0], 7 + sw(i + s, 2.4) * quiet, 0, s * -2 + sw(i * 0.8 + s, 3) * quiet); S.box(new T(q.R, lerp3(q.t, n.t, 0.5)), [0.0135, 0.06, 0.005], 0.004, OBI); q = n; } }

  // ---- 頭
  const hd = P.head || {}, H = ch.at([0, 0.365, 0.026], 0, 0, 0).at([0, 0, 0], (hd.pitch || 0), hd.yaw || 0, hd.roll || 0); S.group(0.012); S.cone(ch.p([0, 0.18, -0.002]), H.p([0, -0.05, -0.034]), 0.041, 0.036, SKIN);
  S.group(0); S.ell(H.at([0, 0.02, -0.02]), [0.068, 0.088, 0.082], DARK);      // 頭：面具後面看不到臉，只留一個暗的形狀
  // 般若面：蓋住額頭到下巴，比臉大一圈，下緣離脖子有一截
  S.sdf(H, (X0, Y0, Z0) => { const x = X0 / MK, y = Y0 / MK, z = Z0 / MK, far = Math.sqrt(x * x + y * y + z * z) - 0.142; if (far > 0.03) return far * MK; const ax = Math.abs(x); let d = el(x, y + 0.008, z - 0.01, 0.0745, 0.109, 0.091); d = smin(d, el(x, y + 0.102, z - 0.072, 0.024, 0.0165, 0.024), 0.03);
    d = smin(d, cap(ax, y, z, [0.0115, 0.0265, 0.1015], [0.059, 0.058, 0.0685], 0.0105, 0.0065), 0.011); d = smin(d, el(ax - 0.05, y + 0.0085, z - 0.075, 0.02, 0.0125, 0.021), 0.016); d = smin(d, cap(x, y, z, [0, 0.02, 0.099], [0, -0.0215, 0.1225], 0.0075, 0.0105), 0.01); d = smin(d, el(ax - 0.0125, y + 0.0235, z - 0.11, 0.0095, 0.0085, 0.011), 0.006);
    const X = ax - 0.034; d = smax(d, -el(X, y - 0.0105 - X * 0.3, z - 0.106, 0.0235, 0.0122, 0.03), 0.005); d = smax(d, -el(ax - 0.062, y + 0.054, z - 0.082, 0.013, 0.026, 0.018), 0.014);
    const m = mouth(x); if (m && y < m[0] + 0.004 && y > m[1] - 0.004) d += 0.0045 * smooth(-0.003, 0.003, Math.min(m[0] - y, y - m[1])); return smax(d, 0.014 - z, 0.004) * MK; }, 0.16 * MK, MASK, 0.7);
  for (const s of [1, -1]) S.ell(H.at([s * 0.034 * MK, 0.0095 * MK, 0.0755 * MK]), [0.0175, 0.0175, 0.0175], EYEB);
  // 兩支細長、微彎的角，往上往外
  for (const s of [1, -1]) { const Q = [[0.042, 0.085, 0.084], [0.056, 0.118, 0.092], [0.0745, 0.153, 0.088], [0.0905, 0.189, 0.068], [0.099, 0.223, 0.038]]; S.group(0); for (let i = 0; i < 9; i++) S.cone(H.p(spline(Q, i / 9).map((v, j) => (j ? v : v * s))), H.p(spline(Q, (i + 1) / 9).map((v, j) => (j ? v : v * s))), mix(0.0135, 0.0018, Math.pow(i / 9, 1.1)), mix(0.0135, 0.0018, Math.pow((i + 1) / 9, 1.1)), HORN); }
  // 面具的繩子：朱紅的細繩，從鬢角斜斜往上繞過頭髮，到後腦綁起來
  for (const s of [1, -1]) { const Q = [[0.074, 0.036, 0.082], [0.085, 0.056, 0.055], [0.0805, 0.084, 0.022], [0.056, 0.117, -0.01]]; S.group(0); for (let i = 0; i < 6; i++) S.cone(H.p(spline(Q, i / 6).map((v, j) => (j ? v : v * s))), H.p(spline(Q, (i + 1) / 6).map((v, j) => (j ? v : v * s))), 0.0034, 0.0034, OBI); }
  // 頭髮：齊瀏海、兩邊長長的鬢髮、背後一大把；用紅白紙繩束起來
  const blow = wild * 0.06; S.group(0.006);
  S.sdf(H, (x, y, z) => { const far = el(x, y - 0.02, z + 0.016, 0.1, 0.13, 0.115); if (far > 0.03) return far; const a = Math.atan2(x, z), ax = Math.abs(x), st1 = n3(a * 15 + 9, y * 4, 3) * 0.007; let d = el(x, y - 0.032, z + 0.016, 0.083, 0.095, 0.1) - st1 + 0.003; const open = Math.min(0.075 - y, z - 0.012); d = smax(d, open, 0.006); return smax(d, -(y + 0.1), 0.02); }, 0.17, HAIR, 0.65);
  // 瀏海：從頭頂往前垂，蓋住面具的上緣；角是長在面具上的，頭髮在角的根部往兩邊分開
  S.sdf(H, (x, y, z) => { const far = el(x, y - 0.03, z + 0.004, 0.1, 0.12, 0.135); if (far > 0.03) return far; const a = Math.atan2(x, z), ax = Math.abs(x); let d = el(x, y - 0.03, z + 0.006, 0.0865, 0.0985, 0.1185) - n3(a * 17 + 9, y * 3, 3) * 0.007 + 0.003; const cut = 0.0675 + 0.0065 * Math.abs(Math.sin(a * 11 + 0.4)) - 0.05 * smooth(0.066, 0.082, ax); d = smax(d, 0.019 - cap(ax, y, z, [0.036, 0.05, 0.105], [0.056, 0.118, 0.092], 0, 0), 0.004); return smax(smax(d, cut - y, 0.004), 0.0 - z, 0.03); }, 0.17, HAIR, 0.65);
  for (const s of [1, -1]) {
    const pts = [H.p([s * 0.077, 0.05, 0.05]), H.p([s * 0.0925, -0.05, 0.056]), H.p([s * (0.0925 + blow), -0.15, 0.07]), ch.p([s * (0.092 + blow * 1.6) + sw(s, 0.004), 0.135 + blow, 0.112]), ch.p([s * (0.089 + blow * 2.4) + sw(s + 0.5, 0.008), 0.02 + blow * 2, 0.137])], n = 14, r = (t) => (t < 0.5 ? mix(0.0135, 0.0165, t * 2) : mix(0.0165, 0.0025, Math.pow((t - 0.5) * 2, 1.5)));
    S.group(0.01); for (let i = 0; i < n; i++) S.cone(spline(pts, i / n), spline(pts, (i + 1) / n), r(i / n), r((i + 1) / n), SIDE); S.group(0.002); S.cone(spline(pts, 0.44), spline(pts, 0.53), 0.0205, 0.0205, CORD);
    // 頭後面的紙繩結：兩片往外張的白紙圈
    S.group(0.004); const B = H.at([s * 0.05, -0.052, -0.095], 0, s * -18, s * -16); S.ell(B.at([s * 0.055, 0.012, 0]), [0.05, 0.026, 0.012], PAPER); S.ell(B.at([s * 0.05, -0.034, 0.004], 0, 0, s * -34), [0.046, 0.016, 0.01], CORD);
  }
  S.group(0.04); for (let j = 0; j < 5; j++) { const x = (j - 2) * 0.052, L = [0.62, 0.74, 0.8, 0.72, 0.6][j]; let p = H.p([x * 0.7, -0.05, -0.085]), q; for (let i = 1; i <= 4; i++) { const t = i / 4; q = H.p([x * (0.8 + t * (1.5 + wild * 2.4)) + sw(j * 0.5 + i * 0.6, 0.03 * t) * quiet + (j - 2) * wild * 0.06 * t, -0.05 - L * t * (1 - wild * 0.55), -0.1 - 0.05 * t]); S.cone(p, q, mix(0.05, 0.034, (i - 1) / 4), i === 4 ? 0.006 : mix(0.05, 0.034, t), LOCK); p = q; } }

  // ---- 手臂和大袖子
  const hand = (F, grip) => { S.group(0.008); S.ell(F.at([0, 0.03, 0]), [0.025, 0.036, 0.0145], SKIN); for (let j = 0; j < 4; j++) { let f = F.at([-0.018 + j * 0.012, 0.055, 0], grip ? 62 : 14, 0, (j - 1.5) * -3), p = f.t; for (const [l, b] of [[0.03, grip ? 70 : 16], [0.026, 0]]) { const e = f.p([0, l, 0]); S.cone(p, e, 0.0074, 0.0062, SKIN); f = new T(f.R, e).at([0, 0, 0], b, 0, 0); p = e; } } S.cone(F.p([-0.02, 0.02, 0.004]), F.p([grip ? -0.012 : -0.036, 0.056, grip ? 0.022 : 0.012]), 0.0082, 0.0066, SKIN); };
  for (const s of [1, -1]) {
    const q = s > 0 ? P.L : P.R, sh = ch.p([s * 0.142, 0.135 + br * 0.003, 0]), wr = root.p(q.p), e = knee(sh, wr, 0.27, 0.24, q.pole || [s, -0.6, -0.4]), dir = norm3(add3(wr, e, -1));
    // 袖子：上緣沿著前臂，布一律直直往下垂（手舉高的時候也是），下緣兩道紅線、袖口一道；面盡量朝前面。sl = 前臂多斜、cs = 斜的時候橫向變窄多少
    const h = norm3([dir[0] * 1.5, 0, dir[2] * 0.45]), sl = Math.max(-1.6, Math.min(1.6, dir[1] / Math.max(0.2, dir[0] * h[0] + dir[2] * h[2]))), cs = 1 / Math.sqrt(1 + sl * sl), lip = 0.62 / (1 + Math.abs(sl) * 0.9), mid = lerp3(e, wr, 0.5), F = new T([h[0], 0, -h[2], 0, 1, 0, h[2], 0, h[0]], mid).at([-0.004, 0, 0], sw(s * 1.3, 2.6) * qk(s) - s * 7 + (q.flare || 0), 0, sw(s + 2, 2.4) * qk(s) + (q.swing === undefined ? s * 3 : q.swing + s * 3));
    const slv = (X0, Y0, Z) => { const X = X0 / cs, Y = Y0 - sl * X0, A0 = Math.max(Math.abs(X) - 0.16, 0), B0 = Math.max(Math.abs(Y + 0.172) - 0.23, 0), C0 = Math.max(Math.abs(Z) - 0.09, 0), far = Math.sqrt(A0 * A0 + B0 * B0 + C0 * C0); if (far > 0.03) return far; const t = clamp(-Y / 0.4), zz = Z - Math.sin(X * 24 + t * 2.2 + W * qk(s) + s) * 0.013 * t - sw(t * 2 + s, 0.02) * t * qk(s), th = mix(0.05, 0.017, smooth(0, 0.6, t)), r = 0.05, lo = 0.13 * smooth(0.07, -0.12, X), a = Math.abs(X - 0.0075) - 0.1045 + r, b = Math.abs(Y + 0.172 - lo * 0.5) - 0.222 + lo * 0.5 + r, d2 = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r, q = Math.abs(zz) - th; return Math.hypot(Math.max(d2, 0), Math.max(q, 0)) + Math.min(0, Math.max(d2, q)) - 0.004; };
    S.group(0.05); S.ell(new T(ch.R, sh), [0.052, 0.047, 0.05], ARM); S.cone(sh, e, 0.05, 0.062, ARM); S.cone(add3(lerp3(sh, e, 0.5), [0, -0.05, 0]), add3(e, [0, -0.07, 0]), 0.036, 0.05, ARM); S.cone(e, lerp3(e, wr, 0.9), 0.056, 0.024, ARM); S.sdf(F, slv, 0.55, SLV, lip).sh = [sl, cs]; S.group(0.006); S.cone(lerp3(e, wr, 0.5), wr, 0.024, 0.019, SKIN);
    const F1 = along(wr, s < 0 ? norm3(add3(dir, q.d, 0.0)) : dir, s < 0 ? [0.5, -0.2, 0.8] : [-0.6, 0.5, 0.6]); if (s > 0) hand(along(add3(wr, dir, 0.014), norm3(add3(dir, [0.05, -0.42, 0.06])), [-0.5, 0.35, 0.75]), false);
    else {                                                  // 御幣：木桿從拳頭裡穿過去，上面兩串紙垂
      const D = norm3(q.d.map((v, i) => root.R[i * 3] * q.d[0] + root.R[i * 3 + 1] * q.d[1] + root.R[i * 3 + 2] * q.d[2])), g = add3(wr, dir, 0.045), HF = along(g, D, [0.2, 0, 1]); S.group(0.008); S.box(HF.at([0, 0.0, -0.0265]), [0.0205, 0.034, 0.012], 0.011, SKIN); S.cone(wr, HF.p([0.002, -0.004, -0.026]), 0.019, 0.017, SKIN);
      S.group(0.0025); for (let j = 0; j < 4; j++) { const Y = -0.0255 + j * 0.0165, c = [[-0.0215, Y, -0.02], [-0.0235, Y, 0.002], [-0.013, Y + 0.001, 0.0185], [0.005, Y + 0.001, 0.0205], [0.0165, Y, 0.0105]]; for (let i = 0; i < 4; i++) S.cone(HF.p(c[i]), HF.p(c[i + 1]), 0.0078, 0.0076 - i * 0.0004, SKIN); }
      { const c = [[0.0205, 0.012, -0.022], [0.023, 0.034, 0.002], [0.0085, 0.043, 0.0195], [-0.007, 0.043, 0.0205]]; for (let i = 0; i < 3; i++) S.cone(HF.p(c[i]), HF.p(c[i + 1]), 0.0088, 0.0082, SKIN); }
      const low = q.low || 0.17, bot = HF.p([0, -low, 0]), top = HF.p([0, 0.5, 0]); S.group(0); S.cone(bot, top, 0.0105, 0.0095, WOOD); S.cone(HF.p([0, 0.44, 0]), HF.p([0, 0.49, 0]), 0.0145, 0.0145, CORD); if (low > 0.1) S.ell(new T(null, bot), [0.017, 0.017, 0.017], GOLD); const tl = 1 - smooth(0.3, 0.9, P.burn || 0); if (tl > 0.05 && low > 0.1) S.cone(bot, add3(bot, [sp(0.4, 0.012) * quiet, -0.1 * tl, 0.004]), 0.005, 0.009, OBI);
      const fl = P.fly || [0, 0, 0], am = P.shide === undefined ? 1 : P.shide, SH = []; for (const k of [1, -1]) {      // 一串四折：左一片、右一片往下接
        const dn = norm3(add3([k * 0.15, -1, 0.05 * k], fl)); let p = HF.p([k * 0.0405, 0.468, 0.031]); const sx = norm3(add3([1, 0, 0], dn, -dn[0])); const zz = [sx[1] * dn[2] - sx[2] * dn[1], sx[2] * dn[0] - sx[0] * dn[2], sx[0] * dn[1] - sx[1] * dn[0]];
        for (let i = 0; i < 4; i++) { const w = i ? sp(i * 0.9 + k * 2, 7 + i * 2) * am : 0, G = new T([sx[0], -dn[0], -zz[0], sx[1], -dn[1], -zz[1], sx[2], -dn[2], -zz[2]], p).at([0, 0, 0], (i % 2 ? -13 : 13) + w * 0.6, w * 0.8 - (i ? k * 6 : 0), k * (i % 2 ? 10 : -8) + w * 0.7), c = G.at([k * (i % 2 ? 0.017 : -0.006), -0.0465, 0]); S.group(0); S.box(c, [0.035, 0.0455, 0.0022], 0.0016, PAPER); SH.push(c.t); p = G.p([k * (i % 2 ? 0.026 : 0.012), -0.0945, 0]); }
      } S.shide = SH; S.tip = top;
    }
  }
  S.head = H; S.chest = ch; S.eyes = [1, -1].map((s) => H.p([s * 0.034 * MK, 0.0095 * MK, 0.09 * MK])); return grow(S, SCALE);
};
module.exports.RED = RED; module.exports.HK = HK; module.exports.SCALE = SCALE;
