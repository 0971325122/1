'use strict';
/*
 * 傷害控制的立體身體（只在製作時用）。照對戰中的樣子：黑色修女袍、白色頭巾（包住頭髮和下巴的白色內帽、胸前一片白領、背後垂下來的白紗），蒼白、沒有表情的臉，眼睛半闔；
 * 右大腿外側一排小刀，左腰掛一台方方的小電擊器，一把長柄消防斧（柄是鮮紅色，全身只有它有顏色）。
 * 單位公尺，腳底 y = 0，頭頂約 1.75。臉朝 +z（鏡頭），她的左手是 +x（畫面右邊）。
 *
 *   P = { root 整個人在哪裡, turn 轉幾度, hip 骨盆多高, lean 往前彎, twist 胸口再轉, sway, breath 0～1, head { pitch 正的 = 低頭, yaw, roll }, wind 白紗的相位（弧度）, gust 白紗擺多大, drag 白紗被拖在後面多少,
 *         foot [左, 右] 腳踝 [x, y, z], toe [左, 右] 腳尖抬幾度, hem 裙襬另外的擺動（弧度）, hemk 擺多大,
 *         axe { p 握把的尾端, d 從尾端往斧頭的方向, b 斧刃朝哪裡 },
 *         R / L 手：grip() 握著柄、rest() 疊在柄的尾端、open() 空著，也可以用 blend() 混兩個 }              // foot、axe、手都相對 root（不跟著 turn 轉）
 *   回傳 Scene，info = { head 座標, device 電極的兩個尖端, axe 座標, blade 斧刃上的幾點, hands [右, 左] 座標 }
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, norm3, len3, knee, n3, fbm, tex, smooth, mix, clamp } = E;
const RED = 0.5;                                          // 料子的 TE 寫這個 = 紅柄；damagecontrol.js 再照那一點有多亮換成代表色
const AXE = { len: 1.06, eye: 1.0, r: 0.0142 };         // 從柄的尾端到斧頭頂多長、斧頭的中心在哪裡、柄多粗
const UPPER = 0.285, FORE = 0.255, HS = 1.2;             // 上臂、前臂；頭放大一點，臉才看得清楚
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ortho = (v, y) => { const k = dot(v, y); return norm3([v[0] - y[0] * k, v[1] - y[1] * k, v[2] - y[2] * k]); };
const axes = (x, y, z, o) => new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], o);
// y 軸沿著 d、z 軸盡量靠近 up
const alongZ = (o, d, up) => { const y = norm3(d), z = ortho(up, y); return axes(cross(y, z), y, z, o); };
const alongX = (o, d, hint) => { const y = norm3(d), x = ortho(hint, y); return axes(x, y, cross(x, y), o); };
const col = (f, i) => [f.R[i], f.R[3 + i], f.R[6 + i]];
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, a, b, c) => { const X = (x - cx) / a, Y = (y - cy) / b, Z = (z - cz) / c, k = Math.sqrt(X * X + Y * Y + Z * Z), u = X / a, v = Y / b, w = Z / c, k1 = Math.sqrt(u * u + v * v + w * w); return k1 < 1e-9 ? -Math.min(a, b, c) : k * (k - 1) / k1; };
const seg = (x, y, z, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(ra, rb, t); };

// 臉：圓潤、平靜；眼皮鼓起來、蓋住一半的眼睛
function face(x, y, z) {
  const X = Math.abs(x); let d = ell(x, y, z, 0, 0.036, -0.012, 0.073, 0.096, 0.092); d = smin(d, ell(x, y, z, 0, -0.036, 0.022, 0.0535, 0.064, 0.0625), 0.05); d = smin(d, ell(x, y, z, 0, -0.088, 0.054, 0.016, 0.0145, 0.016), 0.04);
  d = smin(d, ell(X, y, z, 0.033, -0.028, 0.05, 0.027, 0.027, 0.0275), 0.04); d = -smin(-d, ell(X, y, z, 0.0285, 0.008, 0.1015, 0.02, 0.0125, 0.0165), 0.016); d = smin(d, ell(X, y, z, 0.0285, 0.0055, 0.071, 0.0165, 0.01, 0.0125), 0.008);
  d = smin(d, seg(x, y, z, [0, 0.016, 0.0805], [0, -0.0245, 0.0935], 0.0042, 0.0062), 0.016); d = smin(d, ell(x, y, z, 0, -0.0275, 0.088, 0.0105, 0.0045, 0.0065), 0.007);
  d = smin(d, ell(x, y, z, 0, -0.0545, 0.0775, 0.0145, 0.0042, 0.007), 0.007); d = smin(d, ell(x, y, z, 0, -0.063, 0.0765, 0.012, 0.005, 0.007), 0.008); return d;
}
// 上身的粗細（胸口的座標）
const torsoR = (y, a) => { const top = smooth(0.13, 0.215, y), f = Math.max(0, Math.cos(a)); return (0.115 + 0.026 * smooth(-0.2, 0.02, y) + 0.013 * Math.exp(-Math.pow((y - 0.01) / 0.075, 2)) * f) * (1 - top * mix(0.62, 0.3, Math.abs(Math.sin(a)))); };
const TZ = 0.72, SZ = 0.82, LEN = 0.955;

// ================================================================ 手：手掌一塊、四根手指各三節、拇指兩節。座標：y 往手指、z 手背、x 側面（右手的拇指在 -x）
const CURL = { grip: [[36, 78, 36], [40, 86, 36], [38, 82, 36], [34, 66, 42]], rest: [[14, 30, 22], [17, 34, 24], [21, 36, 26], [27, 40, 28]], lay: [[10, 24, 18], [12, 28, 20], [15, 30, 22], [20, 34, 24]], open: [[16, 22, 14], [20, 26, 16], [25, 30, 18], [30, 34, 20]], press: [[4, 12, 8], [34, 50, 30], [46, 60, 40], [50, 62, 40]] };
const POLE = (s) => [s * 0.8, -0.75, -0.3];
const ROD = [0, 0.034, -0.0312];                          // 握著的時候，柄的軸心在手掌座標的哪裡
// s = 1 左手、-1 右手。t = 離柄尾多遠；side = 手掌在柄的哪一邊（手背朝哪裡）
// flip：拇指朝柄尾（從上面提著、拖著走）；沒寫 = 拇指朝斧頭（揮的時候）
function grip(s, axe, t, side, flip) { const d = norm3(axe.d), x = (s > 0) === !flip ? d : d.map((v) => -v), z = ortho(side, d), y = cross(z, x), c = add3(axe.p, d, t); return { f: axes(x, y, z, c).at(ROD.map((v) => -v)), c: CURL.grip, th: 1, s }; }
function rest(s, p, d, up, c) { return { f: alongZ(p, d, up), c: CURL[c || 'rest'], th: 0, s }; }
const open = (s, p, d, up, c) => rest(s, p, d, up, c || 'open');
function blend(a, b, k, off) { const y = norm3(lerp3(col(a.f, 1), col(b.f, 1), k)), z = ortho(lerp3(col(a.f, 2), col(b.f, 2), k), y), o = add3(lerp3(a.f.t, b.f.t, k), off || [0, 0, 0], Math.sin(k * Math.PI)); return { f: axes(cross(y, z), y, z, o), c: a.c.map((q, i) => q.map((v, j) => mix(v, b.c[i][j], k))), th: mix(a.th, b.th, k), s: a.s }; }
function hand(S, h, root, SKIN, CREASE) {
  const F = new T(E.mul3(root.R, h.f.R), root.p(h.f.t)), s = h.s; S.group(0.008); S.box(F.at([0, -0.002, 0]), [0.0375, 0.0435, 0.0125], 0.0115, SKIN, 3); S.cone(F.p([0, -0.066, 0]), F.p([0, -0.03, 0]), 0.0185, 0.0225, SKIN); S.ell(F.at([s * 0.022, -0.016, -0.008]), [0.015, 0.027, 0.0125], SKIN);
  const pts = []; for (let j = 0; j < 4; j++) { const q = pts[j] = []; const x = s * (0.027 - j * 0.0182), l = [0.92, 1, 0.96, 0.84][j]; let f = F.at([x, 0.036 - Math.abs(j - 1.2) * 0.0025, -0.001], 0, 0, s * (1.2 - j) * 2.2 * (1 - h.th)), a = f.t; S.group(0.002); h.c[j].forEach((c, i) => { f = f.at([0, 0, 0], -c); const e = f.p([0, [0.04, 0.027, 0.0215][i] * l, 0]); S.cone(a, e, [0.0094, 0.0086, 0.008][i], [0.0086, 0.008, 0.0062][i], SKIN); q.push(add3(a, col(f, 2), 0.0052), add3(e, col(f, 2), 0.0052)); f = new T(f.R, e); a = e; }); }
  S.group(0); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i += 2) S.cone(lerp3(pts[j][i], pts[j + 1][i], 0.5), lerp3(pts[j][i + 1], pts[j + 1][i + 1], 0.5), 0.0034, 0.0034, CREASE);      // 手指和手指中間的縫
  // 拇指：握的時候從另一邊扣住，放鬆的時候沿著手掌邊
  const k = h.th, A = F.p([s * 0.03, -0.018, -0.006]), B = F.p(lerp3([s * 0.0475, 0.012, -0.012], [s * 0.048, 0.004, -0.032], k)), C = F.p(lerp3([s * 0.049, 0.037, -0.016], [s * 0.045, 0.026, -0.0525], k)); S.group(0.004); S.cone(A, B, 0.0118, 0.0102, SKIN); S.cone(B, C, 0.0102, 0.0072, SKIN);
  return { F, wrist: F.p([0, -0.058, 0]), back: norm3(add3(F.p([0, 0, 0]), F.p([0, 1, 0]), -1)) };
}

function axeFrame(a) { return alongX(a.p, a.d.map((v) => -v), a.b.map((v) => -v)); }      // 原點在柄尾、y 往柄尾的外面、-x 是斧刃
const BLADE = [[-0.172, -0.057], [-0.184, 0], [-0.184, 0.05], [-0.168, 0.112], [0.162, -0.028], [0.02, -0.06], [-0.02, -0.06]];      // 斧頭最外面的幾點（斧頭中心的座標）
// 斧頭拖在地上：握的地方不動，找一個剛好讓最低的一點碰到地面的角度。az = 往旁邊、往後
function dragDir(p, out, back, b, floor) { let lo = 0.2, hi = 1.5; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2, d = norm3([out * Math.cos(m), -Math.sin(m), back * Math.cos(m)]), F = axeFrame({ p, d, b }).at([0, -AXE.eye, 0]); let y = 9; for (const q of BLADE) y = Math.min(y, F.p([q[0], q[1], 0])[1]); if (y < floor) hi = m; else lo = m; } return norm3([out * Math.cos(lo), -Math.sin(lo), back * Math.cos(lo)]); }

function body(P) {
  const S = new Scene(), br = P.breath || 0, W = P.wind || 0, gu = P.gust === undefined ? 1 : P.gust, hk = P.hemk || 0, hp = P.hem || 0;
  // ---- 料子
  const WOOL = S.mat({ a: 0.13, s: 0.12, p: 6, b: 0.012, tex: (x, y, z) => { const g = fbm(x * 9, y * 4, z * 9); tex(g * 0.3, 0.85 + g * 0.3); } }), SLEEVE = S.mat({ a: 0.135, s: 0.12, p: 6, b: 0.012, tex: (x, y, z, q) => { const a = Math.atan2(x, z), g = Math.sin(a * 3 + y * 16) * 0.5 + fbm(x * 12, y * 7, z * 12), inn = q.fn && Math.hypot(x, z) < 0.04 && y > 0; tex(inn ? 0 : g * 0.3, inn ? 0.25 : 0.82 + g * 0.22); } });
  const SKIRT = S.mat({ a: 0.13, s: 0.13, p: 6, b: 0.012, tex: (x, Y, z) => { const y = Y - 0.45, a = Math.atan2(x, z / SZ), g = fbm(x * 9, y * 3, z * 9), sc = Math.abs(x) - 0.088 - 0.03 * clamp(-y); let v = 0.84 + g * 0.3; if (z > 0 && y < 0.02) { if (sc < 0) v *= 1.3; if (Math.abs(sc - 0.004) < 0.0058) v *= 0.45; } const st = z > 0 || x < 0 ? Math.abs(y + 0.222 + a * 0.03) : 1; if (st < 0.0125 && a < -0.08) v = st > 0.008 ? 3.2 : 2.1; tex(g * 0.2, v); } });
  const HABIT = S.mat({ a: 0.13, s: 0.12, p: 6, b: 0.01, tex: (x, y, z) => { const g = fbm(x * 12, y * 8, z * 12), sc = Math.abs(x) - 0.088; let v = 0.85 + g * 0.3; if (z > 0) { if (sc < 0) v *= 1.3; if (Math.abs(sc - 0.004) < 0.0055) v *= 0.45; } tex(g * 0.25, v); } });
  const LINEN = S.mat({ a: 0.86, s: 0.04, p: 8 }), COIF = S.mat({ a: 0.95, s: 0.04, p: 8, b: 0.006, tex: (x, y, z) => { const e = Math.sqrt(Math.pow(x / 0.06, 2) + Math.pow((y + 0.0165) / 0.0765, 2)), l = z > 0.02 && y > -0.03 && Math.abs(e - 1.24) < 0.045 ? 1 : 0; tex(-l, 1 - l * 0.35); } });
  const VEIL = S.mat({ a: 0.78, s: 0.04, p: 8, b: 0.008, tex: (x, y, z) => { const g = fbm(x * 9, y * 5, z * 9), inn = 0; tex(g * 0.1, 0.95 + g * 0.08 - inn); } }), CUFF = S.mat({ a: 0.8, s: 0.04, p: 8 });
  const SKIN = S.mat({ a: 0.76, s: 0.06, p: 10 }), CREASE = S.mat({ a: 0.26 }), SHOE = S.mat({ a: 0.07, s: 0.9, p: 16 }), LEATHER = S.mat({ a: 0.2, s: 0.4, p: 10 }), STEEL = S.mat({ a: 0.5, s: 1, p: 14 }), DARK = S.mat({ a: 0.05, s: 0.3, p: 12 }), BOX = S.mat({ a: 0.36, s: 0.5, p: 12 });
  const FACE = S.mat({ a: 0.82, s: 0.05, p: 10, b: 0, tex: (x, y, z) => {
    const X = Math.abs(x); let a = 1; if (z > 0.02) {
      const by = 0.0315 + (X - 0.012) * 0.16 - Math.max(0, X - 0.034) * 0.55; if (X > 0.011 && X < 0.049 && Math.abs(y - by) < 0.0026) a = 0.52;      // 淡淡的眉
      const u = (X - 0.0285) / 0.0155, lash = -0.0008 - 0.0042 * u * u + 0.0008 * u; if (Math.abs(u) < 1.06) { if (Math.abs(y - lash) < 0.0029) a = 0.1; else if (y < lash && y > lash - 0.0072 * (1 - u * u * 0.9)) a = Math.abs(u) < 0.5 ? 0.16 : 0.6; else if (y > lash && Math.abs(y - lash - 0.0115 + 0.0045 * u * u) < 0.0013) a = 0.66; else if (y < lash && y > lash - 0.013) a = 0.86; }
      const m = X / 0.0165; if (m < 1 && Math.abs(y + 0.0588) < 0.0021) a = 0.34; else if (m < 1 && y < -0.0505 - 0.002 * m && y > -0.0685 + 0.0055 * m * m) a = 0.62; if (X > 0.003 && X < 0.009 && Math.abs(y + 0.0325) < 0.0017 && z > 0.08) a = 0.5;
    } tex(0, a); } });

  const root = new T(null, P.root || [0, 0, 0]), rt = root.at([0, 0, 0], 0, P.turn || 0, 0), hipY = P.hip === undefined ? 0.98 : P.hip, pel = rt.at([0, hipY, 0], 0, 0, 0), chest = rt.at([0, hipY, 0]).at([0, 0, 0], P.lean || 0, 0, P.sway || 0).at([0, 0.24, 0], -br * 0.6, P.twist || 0, -(P.sway || 0) * 0.6);
  const I = { mats: { SKIN, CUFF, SLEEVE, SKIRT, HABIT, LINEN, VEIL, SHOE, BOX, LEATHER, STEEL, CREASE, COIF, FACE } };

  // ---- 裙子：一道一道直的褶；往前、往後的那條腿把布頂起來，腳尖從襬下露出一點
  const feet = P.foot || [[0.085, 0.045, 0.03], [-0.085, 0.045, 0.0]], loc = feet.map((q) => { const c = Math.cos((P.turn || 0) * Math.PI / 180), s = Math.sin((P.turn || 0) * Math.PI / 180); return [q[0] * c - q[2] * s, q[1], q[0] * s + q[2] * c]; });
  const base = (t) => 0.118 + 0.058 * smooth(0, 0.16, t) + 0.118 * Math.pow(t, 1.05), skirtR = (y, a) => {
    const t = clamp((0.05 - y) / (LEN + 0.05)); let r = base(t) + (Math.sin(a * 9 + Math.sin(a * 2 + 1) * 1.3) * 0.6 + Math.sin(a * 17 + 2) * 0.25) * 0.011 * smooth(0.08, 0.6, t) + Math.sin(a * 2 + hp - t * 1.5) * 0.02 * t * t * hk;
    for (const q of loc) { const f = q[2] + 0.105 - base(1) * SZ, b = -q[2] + 0.07 - base(1) * SZ, a0 = q[0] > 0 ? 0.3 : -0.3; if (f > 0) { const d = a - a0; r += f * 1.15 * Math.exp(-d * d / 0.3) * smooth(0.22, 0.95, t); } if (b > 0) { let d = Math.abs(a) - Math.PI + 0.3; if (a * a0 < 0) d = 1.4; r += b * 1.1 * Math.exp(-d * d / 0.3) * smooth(0.3, 1, t); } } return r; };
  const hemAt = (a) => { let h = Math.max(-LEN, 0.016 - hipY); for (const q of loc) { const k = clamp((q[2] + 0.02) / 0.25) * 0.045 + Math.max(0, q[1] - 0.05) * 0.5, d = a - (q[0] > 0 ? 0.3 : -0.3); if (k > 0) h += k * Math.exp(-d * d / 0.16); } return h; };
  S.group(0); S.sdf(pel.at([0, -0.45, 0]), (x, Y, z) => { const y = Y - 0.45, zz = z / SZ, r = Math.sqrt(x * x + zz * zz), q = Math.max((r - 0.24 - 0.32 * clamp((0.05 - y) / 1)) * 0.7, y - 0.05, -LEN - 0.03 - y); if (q > 0.03) return q; const a = Math.atan2(x, zz); return Math.max((r - skirtR(Math.max(-LEN, Math.min(0.05, y)), a)) * 0.52, y - 0.05, hemAt(a) - y); }, 0.78, SKIRT, 1);
  feet.forEach((q, i) => { const F = root.at(q, 0, (P.turn || 0) + (i ? -5 : 5), 0).at([0, 0, 0], -((P.toe || [0, 0])[i])); S.group(0.02); S.ell(F.at([0, -0.014, 0.055], 5), [0.039, 0.029, 0.083], SHOE); S.cone(F.p([0, 0.02, -0.01]), F.p([0, 0.1, -0.015]), 0.034, 0.03, SHOE); S.ell(F.at([0, -0.016, -0.03]), [0.032, 0.028, 0.04], SHOE); });

  // ---- 腰帶、電擊器、大腿上的一排刀
  S.group(0); S.turn(pel, -0.008, 0.044, 1, TZ + 0.06, () => 0.1265, LEATHER, 0.2); S.box(pel.at([0, 0.018, 0.1005]), [0.021, 0.021, 0.006], 0.004, STEEL);
  const onSkirt = (a, y, off) => { const at = (A, Y) => { const r = skirtR(Y, A) + off / 0.9; return [Math.sin(A) * r, Y, Math.cos(A) * r * SZ]; }, p = at(a, y), dx = norm3(add3(at(a + 0.12, y), at(a - 0.12, y), -1)), dy = norm3(add3(at(a, y + 0.05), at(a, y - 0.05), -1)), z = norm3(cross(dx, dy)), y2 = ortho(dy, z); return new T(E.mul3(pel.R, axes(cross(y2, z), y2, z, p).R), pel.p(p)); };
  { const D = onSkirt(0.72, -0.115, 0.027); S.cone(D.p([-0.024, 0.05, -0.012]), D.p([-0.02, 0.118, -0.03]), 0.006, 0.006, LEATHER); S.cone(D.p([0.024, 0.05, -0.012]), D.p([0.02, 0.118, -0.03]), 0.006, 0.006, LEATHER); S.box(D, [0.038, 0.055, 0.02], 0.006, BOX); S.box(D.at([0, -0.014, 0.021]), [0.027, 0.03, 0.003], 0.002, DARK); S.ell(D.at([0, 0.033, 0.019]), [0.0125, 0.0125, 0.006], S.mat({ a: 0.86, s: 0.4, p: 12 })); for (let i = 0; i < 3; i++) S.box(D.at([0, -0.03 + i * 0.015, 0.0245]), [0.02, 0.0028, 0.002], 0.0015, STEEL);
    I.device = [1, -1].map((s) => { const a = D.p([s * 0.019, 0.055, 0.008]), b = D.p([s * 0.021, 0.088, 0.016]); S.cone(a, b, 0.0055, 0.0042, STEEL); S.ell(new T(null, b), [0.0068, 0.0068, 0.0068], STEEL); return b; }); I.box = D; }
  { const K0 = onSkirt(-0.66, -0.236, 0.008); S.box(K0, [0.062, 0.05, 0.005], 0.004, LEATHER, 1.2); for (let i = 0; i < 4; i++) { const K = onSkirt(-0.895 + i * 0.152, -0.232, 0.021).at([0, 0, 0], 0, 0, 5); S.cone(K.p([0, 0.026, 0]), K.p([0, 0.078, 0]), 0.0066, 0.0074, STEEL); S.box(K.at([0, 0.02, 0]), [0.0105, 0.0042, 0.0062], 0.002, STEEL); S.box(K.at([0, -0.03, -0.006]), [0.0085, 0.045, 0.0045], 0.002, STEEL, 0, 0.6); } S.box(onSkirt(-0.66, -0.232, 0.021), [0.066, 0.009, 0.0045], 0.003, LEATHER, 1.2); for (const a of [-0.84, -0.48]) S.cone(onSkirt(a, -0.19, 0.008).t, onSkirt(a * 0.96, -0.012, 0.004).t, 0.0055, 0.0055, LEATHER); }

  // ---- 上身、白領
  const shY = 0.178 + br * 0.006, sh = [1, -1].map((s) => chest.p([s * (0.158), shY, -0.004])); S.group(0.03); S.turn(chest, -0.235, 0.215, 1, TZ, (y, a) => torsoR(y, a) + br * 0.0025, HABIT, 0.36);
  const bib = (a) => 0.055 + 0.125 * Math.pow(Math.min(1, Math.abs(a) / 1.75), 1.7); S.group(0.016); S.sdf(chest.at([0, 0.15, 0.0]), (x, Y, z) => { const y = Y + 0.15, zz = z / TZ, r = Math.sqrt(x * x + zz * zz), a = Math.atan2(x, zz); if (r > 0.24) return r - 0.2; const R = y < 0.2 ? torsoR(y, a) + 0.0105 : mix(torsoR(0.2, a) + 0.0105, 0.062, smooth(0.2, 0.25, y)); return smax((r - R - br * 0.0025) * 0.6, Math.max(bib(a) - y, y - 0.29), 0.008); }, 0.24, LINEN, 1);

  // ---- 頭：臉、內帽、白紗
  const hd = P.head || {}, H0 = chest.at([0, 0.235, -0.01]).at([0, 0, 0], hd.pitch || 0, hd.yaw || 0, hd.roll || 0).at([0, 0.135, 0.022]), H = H0; I.head = new T(H.R.map((v) => v * HS), H.t); const sc = (fn) => (x, y, z) => fn(x / HS, y / HS, z / HS) * HS, big = (m) => { const t = S.mats[m].tex; S.mats[m].tex = (x, y, z, q) => t(x / HS, y / HS, z / HS, q); }; big(FACE); big(COIF);
  S.group(0); S.sdf(H, sc((x, y, z) => { const far = Math.hypot(x, y, z) - 0.15; return far > 0.03 ? far : Math.max(face(x, y, z), -0.02 - z); }), 0.16 * HS, FACE, 0.85);
  // 內帽：包住頭和下巴，只露出一個橢圓的臉
  S.group(0.01); S.sdf(H, sc((x, y, z) => { const far = Math.hypot(x, y, z) - 0.16; if (far > 0.03) return far; let d = ell(x, y, z, 0, 0.032, -0.012, 0.083, 0.112, 0.1055); d = smin(d, ell(x, y, z, 0, -0.06, 0.006, 0.066, 0.066, 0.076), 0.05); const o = (1 - Math.sqrt(Math.pow(x / 0.058, 2) + Math.pow((y + 0.0165) / 0.0745, 2))) * 0.058; return z > 0.012 ? smax(d, o, 0.006) : smax(d, Math.min(o, 0.012 - z + 0), 0.004); }), 0.17 * HS, COIF, 0.75);
  S.cone(chest.p([0, 0.19, -0.004]), H.p([0, -0.085, -0.004]), 0.062, 0.066, LINEN);
  // 白紗：從頭頂往後蓋，到肩膀收到手臂後面，垂到上臂
  const sw = (k, a) => (Math.sin(W + k) * 0.75 + Math.sin(W * 2 + k * 2.1) * 0.25) * a * gu, drag = P.drag || 0;
  S.group(0.02); S.sdf(H, sc((x, y, z) => { const far = Math.hypot(x, y, z + 0.02) - 0.18; if (far > 0.03) return far; const d = ell(x, y, z, 0, 0.036, -0.026, 0.0985, 0.1225, 0.116), edge = z - (0.05 - 0.5 * Math.max(0, 0.05 - y) * 0.5); return smax(smax(d, edge, 0.012), -0.05 - y, 0.02); }), 0.19 * HS, VEIL, 0.75);
  const hx = (H.t[0] - chest.p([0, 0.37, 0.012])[0]), VT = 0.43, VB = -0.1, veilR = (t, a) => 0.1 + 0.075 * smooth(0.2, 0.46, t) + 0.155 * Math.pow(t, 1.6) + (Math.sin(a * 11 + 0.6) * 0.65 + Math.sin(a * 19 + 2) * 0.35) * 0.0105 * smooth(0.22, 0.75, t) + sw(a * 1.5 - t * 1.6, 0.011) * t * t;
  S.sdf(chest.at([0, 0.165, -0.068]), (X, Y, Z) => { const y = Y + 0.165, far = Math.hypot(X, Y * 0.9, Z) - 0.36; if (far > 0.03) return far; const t = clamp((VT - y) / (VT - VB)), x = X - hx * (1 - smooth(0.1, 0.5, t)) - sw(t * 1.3, 0.013) * t * t, z = (Z + 0.014 + (0.075 + drag * 0.14) * t * t) / 0.72, r = Math.sqrt(x * x + z * z), a = Math.atan2(x, z), A = Math.abs(a), op = mix(1.12, 1.78, smooth(0.14, 0.44, t)), d = Math.abs(r - veilR(t, a)) * 0.62 - 0.0085, lo = VB + 0.012 * Math.sin(a * 11 + 0.6); return Math.max(smax(d, lo - y, 0.012), (op - A) * Math.max(0.06, r) * 0.7, y - VT + 0.05); }, 0.4, VEIL, 0.8);

  // ---- 斧頭：長長的紅柄，尾端一個握把頭；斧頭一邊是刃、一邊是鎬尖
  const WOOD = S.mat({ a: 0.55, s: 0.5, p: 12, b: 0.002, tex: (x, y, z) => { const g = n3(x * 90, y * 6, z * 90); tex(0, 0.9 + g * 0.2, RED); } }), HEAD = S.mat({ a: 0.42, s: 1.1, p: 11, b: 0.006, tex: (x, y, z, q) => { const g = fbm(x * 26, y * 26, z * 26), e = 0; tex(g * 0.3, 0.72 + g * 0.3); } }), BIT = S.mat({ a: 0.42, s: 1.1, p: 11, b: 0.005, tex: (x, y, z) => { const g = fbm(x * 26, y * 26, z * 26), q = (y - 0.022) / 0.2, ed = 0.184 * Math.sqrt(Math.max(0.1, 1 - q * q)), e = smooth(0.034, 0.026, ed + x); tex(g * 0.3, 0.7 + g * 0.3 + e * 1.1); } });
  const q0 = S.q.length, A = axeFrame(P.axe), AX = new T(A.R, root.p(A.t)), C = AX.at([0, -AXE.eye, 0]); S.group(0.004); S.cone(AX.p([0, -0.026, 0]), AX.p([0, -AXE.len + 0.006, 0]), AXE.r, AXE.r + 0.001, WOOD); S.cone(AX.p([0, -0.009, 0]), AX.p([0, -0.03, 0]), 0.0185, 0.0165, WOOD);
  S.group(0.01); S.box(C, [0.027, 0.043, 0.0215], 0.007, HEAD); S.group(0); S.sdf(C, (x, y, z) => { const u = clamp(-x / 0.184), lo = -0.043 - 0.014 * u * u, hi = 0.04 + 0.078 * Math.pow(u, 1.7), q = (y - 0.022) / 0.2, ed = 0.184 * Math.sqrt(Math.max(0.1, 1 - q * q)); return Math.max((lo - y) * 0.9, (y - hi) * 0.72, -x - ed, x - 0.01, (Math.abs(z) - 0.0195 * (1 - 0.88 * Math.pow(u, 0.8)) - 0.001) * 0.95); }, 0.22, BIT, 0.85); S.sdf(C, (x, y, z) => { const t = clamp((x - 0.01) / 0.15), yy = y + 0.03 * t * t; return Math.max(Math.abs(yy) - 0.03 * (1 - t) - 0.0028, Math.abs(z) - 0.016 * (1 - t) - 0.003, x - 0.162, 0.005 - x); }, 0.18, HEAD, 0.72);
  I.axeQ = [q0, S.q.length]; I.axe = AX; I.blade = BLADE.map((q) => C.p([q[0], q[1], 0])); I.tip = C.p([-0.187, 0, 0]);

  // ---- 手臂：寬寬的修女袖子，袖口是平的、裡面一截白袖
  I.hands = []; I.cuff = []; [[-1, P.R], [1, P.L]].forEach(([s, h]) => {
    const G = hand(S, h, root, SKIN, CREASE), a = sh[s > 0 ? 0 : 1], w = G.wrist, e = knee(a, w, UPPER, FORE, h.pole || POLE(s)); I.hands.push(G.F);
    S.group(0.035); S.ell(new T(chest.R, a), [0.058, 0.052, 0.056], SLEEVE); S.cone(a, e, 0.053, 0.046, SLEEVE); S.cone(e, lerp3(e, w, 0.4), 0.046, 0.048, SLEEVE); const L = len3(add3(w, e, -1)), SF = alongX(lerp3(e, w, 0.3), add3(w, e, -1), [0, 0, 1]), l1 = L * 0.58, dn = ((g) => [g[0], g[2]])([-SF.R[3], 0, -SF.R[5]]);      // dn：布往下墜的方向（袖子座標的 x、z）
    S.group(0.02); S.sdf(SF, (x, y, z) => { const t = clamp(y / l1), ox = dn[0] * 0.022 * t, oz = dn[1] * 0.022 * t, r = Math.hypot(x - ox, z - oz), R = 0.047 + 0.017 * t, d = r - R; return Math.max(d * 0.9, y - l1, -0.02 - y, -Math.max(r - R + 0.007, 0.05 - (y - l1 + 0.07) - 0.02)); }, 0.24, SLEEVE, 0.9);
    S.group(0); S.cone(lerp3(e, w, 0.5), lerp3(e, w, 0.955), 0.03, 0.0262, CUFF); I.cuff.push([e, w]);
  });
  S.info = I; return S;
}
module.exports = { body, grip, rest, open, blend, POLE, dragDir, axeFrame, AXE, RED, HS };
