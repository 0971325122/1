'use strict';
/*
 * 禁軍的立體身體（只在製作時用）：近黑的冷調重甲，一片一片疊起來的肩甲、腹甲、札甲裙；全罩的黑盔，正面是往前突出的尖面甲、兩側各一支往後上方挑的尖角，不露臉；
 * 盔頂一束很長的銀白盔纓；黑披風（內襯暗紅）滾一圈灰白的獸毛，肩上一圈毛領。左手一面幾乎跟人一樣高的黑鋼巨盾，浮雕一條銀色的龍；右手一支「鐧」：沒有刃、四道稜、一節一節像竹子的鋼棍。
 * 單位公尺，面向 +z（鏡頭），他的左手（盾）在 +x（畫面右邊）。腳底 y = 0，盔頂約 2.0，角尖約 2.35。
 *
 *   P = { root 整個人在哪裡, turn 轉幾度（負的 = 轉向他的右邊）, hip 骨盆多高, hipz, lean 往前彎, twist 胸口再轉, sway, breath 0～1, head { pitch 正的 = 低頭, yaw, roll },
 *         foot [左, 右] 腳踝, toe [左, 右] 腳尖抬幾度, sh { p 盾的中心, ax, ay, az }, R { p 右手, d 鐧往哪裡指, pole 手肘往哪邊 },      // foot、sh、R 都相對 root（不跟著 turn 轉）
 *         wind 風的相位（弧度）, gust 風多強（盔纓；披風另外用 windC、gustC）, drag 披風和盔纓被拖在後面多少（走路、揮鐧）, heat 甲縫多紅 0～1（超過 0.4 裙甲的縫也透出來）, sheen 龍紋的銀光多亮 0～1, glow 龍紋多亮（0～1 是刻溝和鱗縫，超過 1 整條龍都燒起來）}
 *   回傳 Scene，info = { head, chest, mouth, shield, tip 鐧尖, guard 鐧的護手, hand, tag 哪幾個形狀是什麼（檢查穿模用） }
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, norm3, knee, n3, fbm, tex, smooth, mix, clamp, rng } = E;
const hy = (a, b) => Math.sqrt(a * a + b * b), hy3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const ortho = (v, y) => { const k = dot(v, y); return norm3([v[0] - y[0] * k, v[1] - y[1] * k, v[2] - y[2] * k]); };
// 一組座標：原點 o、y 軸沿著 d、x 軸盡量靠近 hint
function along(o, d, hint) { const y = norm3(d), x = ortho(hint, y), z = cross(x, y); return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], o); }
const dirOf = (f, v) => sub(f.p(v), f.p([0, 0, 0]));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const ellD = (x, y, z, a, b, c) => { const k0 = hy3(x / a, y / b, z / c), k1 = hy3(x / a / a, y / b / b, z / c / c); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const coneD = (x, y, z, A, B, ra, rb) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], h = clamp(((x - A[0]) * ux + (y - A[1]) * uy + (z - A[2]) * uz) / (ux * ux + uy * uy + uz * uz)); return hy3(x - A[0] - ux * h, y - A[1] - uy * h, z - A[2] - uz * h) - ra - (rb - ra) * h; };

// ---- 固定的尺寸
const THIGH = 0.47, SHIN = 0.47, UPPER = 0.32, FORE = 0.3, REACH = UPPER + FORE;
const MACE = { from: 0.15, len: 0.98, seg: 7, r: 0.049 };                        // 鐧：手握的地方到護手、鐧身多長、幾節、多粗
const TIPAT = MACE.from + MACE.len;                                             // 手到鐧尖
const SH = { w: 0.41, h: 0.87, bend: 0.5 }, GRIP = [-0.13, 0.3, -0.1];        // 盾：半寬、半高、往後彎多少；握的地方

// ================================================================ 盾：輪廓是上面切角、下面收成鈍尖的長盾
const SHP = [[0, SH.h], [0.25, SH.h], [SH.w, 0.66], [SH.w, -0.4], [0.17, -SH.h + 0.05], [0.09, -SH.h], [0, -SH.h]], PL = [];
for (let i = 0; i < SHP.length - 1; i++) { const a = SHP[i], b = SHP[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, s = nx * a[0] + ny * a[1] < 0 ? -1 : 1; PL.push([nx * s, ny * s, (nx * a[0] + ny * a[1]) * s]); }
const outline = (x, y) => { const ax = Math.abs(x); let d = -9; for (const p of PL) { const v = ax * p[0] + y * p[1] - p[2]; if (v > d) d = v; } return d; };

/*
 * 盾面的龍：先畫成一張圖（1 公分 = 4 點）。h = 浮雕多高 0～1、g = 龍的外緣那一圈刻溝（透出紅光的地方）、eye = 眼睛。
 * 正面的龍頭在上半（鹿角、眉、鬃、鬚、鼻、牙），身體在下面盤一個 S，三隻爪，尾巴收在盾尖。單位公分，中心 = 盾的中心。
 */
const DK = 4, DW = 84 * DK, DH = 176 * DK; let DR = null;
function dragon() {
  if (DR) return DR; const h = new Float32Array(DW * DH), g = new Float32Array(DW * DH), eye = new Float32Array(DW * DH);
  const spline = (P, n) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, q = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); o.push([q(0), q(1)]); } } o.push(P[P.length - 1].slice()); return o; };
  const at = (to, x, y, v) => { const X = Math.round((x + 42) * DK), Y = Math.round((88 - y) * DK); if (X >= 0 && Y >= 0 && X < DW && Y < DH) { const p = Y * DW + X; if (v > to[p]) to[p] = v; } };
  // 一筆：沿著曲線，半寬 w(t)，中間鼓起來；top = 多高；scale = 身上的鱗
  const stroke = (P, w, top, flip, scale) => { const S = spline(P, 24); let s = 0; for (let i = 0; i < S.length - 1; i++) { const a = S[i], b = S[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; for (let q = 0; q < l; q += 0.12) { const t = (i + q / l) / (S.length - 1), W = w(t), cx = mix(a[0], b[0], q / l), cy = mix(a[1], b[1], q / l); for (let e = -W; e <= W; e += 0.12) { const u = e / W; let v = top * (0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - u * u))); if (scale) { const r = (s + q + Math.abs(u) * 2.6) / 4.4, fr = r - Math.floor(r); v *= Math.abs(u) > 0.9 ? 1 : 0.5 + 0.5 * fr; } at(h, (cx + nx * e) * (flip ? -1 : 1), cy + ny * e, v); } } s += l; } };
  const both = (P, w, top) => { stroke(P, w, top, false); stroke(P, w, top, true); }, tp = (a, b, k) => (t) => mix(a, b, Math.pow(t, k || 1));
  // 身體（先畫，頭壓在上面）：盤一個大 S，背上一排往後倒的火焰鰭
  const BODY = [[3, 24], [18, 14], [25, 0], [17, -14], [0, -21], [-17, -28], [-23, -41], [-13, -53], [2, -57], [10, -64], [6, -72], [0, -79]], BS = spline(BODY, 12);
  const fin = (k, side, L) => { const a = BS[k], b = BS[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, nx = -ty * side, ny = tx * side, w = 8.2 - 6.6 * Math.pow(k / BS.length, 2.2); stroke([[a[0] + nx * w * 0.5, a[1] + ny * w * 0.5], [a[0] + nx * (w + L * 0.35) + tx * L * 0.25, a[1] + ny * (w + L * 0.35) + ty * L * 0.25], [a[0] + nx * (w + L * 0.5) + tx * L, a[1] + ny * (w + L * 0.5) + ty * L]], tp(2.7, 0.25), 0.62, false); };
  for (let k = 15; k < 52; k += 5) fin(k, 1, 8); for (let k = 58; k < 100; k += 7) fin(k, 1, 6.5); fin(112, 1, 6); fin(116, -1, 6.5); fin(104, -1, 5.5);
  stroke(BODY, (t) => (t < 0.1 ? 6 : 8.4 - 7.2 * Math.pow(t, 2.2)), 0.8, false, true);
  // 爪：三根往內勾的長爪，後面一根短的
  const claw = (x, y, a) => { const at2 = (r, d) => [x + Math.cos(d * Math.PI / 180) * r, y + Math.sin(d * Math.PI / 180) * r]; stroke([at2(-2, a), at2(2.2, a)], () => 2.7, 1, false); for (const [e, L, c] of [[-74, 11, 34], [-4, 12.5, 14], [66, 11, -34], [176, 7, 24]]) stroke([at2(1.5, a + e), at2(L * 0.62, a + e + c * 0.2), at2(L, a + e + c)], tp(1.9, 0.2, 1.2), 1, false); };
  stroke([[19, -9], [30, -17], [26, -27]], tp(4.6, 2.4), 0.79, false); claw(25, -31, -112); stroke([[-14, -25], [-28, -19], [-26, -7]], tp(4.6, 2.4), 0.79, false); claw(-25, -2, 74); stroke([[-20, -46], [-26, -56], [-17, -66]], tp(3.8, 2), 0.79, false); claw(-13, -68, -35);
  // 頭：鬃毛往外射開 → 角 → 臉
  for (const [x0, y0, x1, y1, x2, y2] of [[8, 43, 17, 51, 24, 64], [10, 41, 21, 46, 32, 55], [10, 37, 23, 37, 35, 42], [10, 32, 22, 29, 35, 29], [9, 27, 20, 20, 32, 16], [7, 22, 14, 11, 23, 5]]) both([[x0, y0], [x1, y1], [x2, y2]], tp(4.2, 0.3), 0.58);
  both([[5, 45], [10, 55], [8.5, 65], [14.5, 78]], tp(3.2, 0.6), 0.95); both([[9.5, 56], [17, 62], [19.5, 71]], tp(2.3, 0.5), 0.9);
  both([[6, 21], [16, 13], [28, 17], [32.5, 27], [29, 34]], tp(1.7, 0.5), 0.95);
  stroke([[0, 55], [0, 45], [0, 34]], (t) => 5 + 4.6 * Math.sin(t * Math.PI * 0.8), 0.8, false); both([[0.5, 38], [8, 40.5], [17.5, 50]], tp(3.9, 0.5, 0.8), 1); both([[9.5, 31], [12.5, 27], [10.5, 22]], tp(3.2, 1.4), 0.8);
  stroke([[0, 39], [0, 31], [0, 22.5]], (t) => 3.4 + 4.2 * t * t, 1, false); both([[1.5, 22.5], [6.5, 22], [9, 26]], tp(3.6, 2), 1); both([[9, 24], [8.5, 14], [1, 9]], tp(2.8, 2), 0.85);
  both([[6, 20], [5.6, 14]], tp(1.5, 0.3), 1); both([[2, 19.5], [2, 16.6]], tp(1.1, 0.4), 1); both([[2.4, 9.5], [2.3, 12.5]], tp(1, 0.3), 1); both([[3.5, 9], [9, 3], [6.5, -5]], tp(2.2, 0.35), 0.75); stroke([[0, 9], [1, 1], [0, -10]], tp(2.4, 0.35), 0.8, false);
  for (const s of [1, -1]) for (let e = -3.4; e <= 3.4; e += 0.1) for (let v = -1.9; v <= 1.9; v += 0.1) if (Math.abs(v) < 1.75 * (1 - e * e / 11.6)) at(eye, s * (7.6 + e), 34.6 + e * 0.42 + v, 1);
  // 龍的外緣一圈刻溝：離龍 1.3 公分以內的空白
  const R = Math.round(1.25 * DK); for (let y = R; y < DH - R; y++) for (let x = R; x < DW - R; x++) { const p = y * DW + x; if (h[p] > 0.05) continue; let m = 0; for (let j = -R; j <= R && !m; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R && h[p + j * DW + i] > 0.05) { m = 1; break; } g[p] = m; }
  return DR = { h, g, eye };
}
const pick = (m, x, y) => { const X = (x * 100 + 42) * DK, Y = (88 - y * 100) * DK, a = Math.floor(X), b = Math.floor(Y); if (a < 0 || b < 0 || a >= DW - 1 || b >= DH - 1) return 0; const u = X - a, v = Y - b, p = b * DW + a; return (m[p] * (1 - u) + m[p + 1] * u) * (1 - v) + (m[p + DW] * (1 - u) + m[p + DW + 1] * u) * v; };

function frames(P) {
  const root = new T(null, P.root || [0, 0, 0]), rt = root.at([0, 0, 0], 0, P.turn || 0, 0), br = P.breath || 0;
  const pelvis = rt.at([0, P.hip === undefined ? 0.99 : P.hip, P.hipz || 0], (P.lean || 0) * 0.35, 0, 0), chest = pelvis.at([0, 0.36, 0], (P.lean || 0) * 0.65 - br * 1.4, P.twist || 0, P.sway || 0);
  return { root, rt, pelvis, chest, shoulder: [1, -1].map((s) => chest.p([s * 0.285, 0.19 + br * 0.008, -0.01])) };
}

function body(P) {
  const S = new Scene(), I = { tag: {} }, br = P.breath || 0, heat = P.heat === undefined ? 0.3 : P.heat, gl = P.glow || 0, sheen = P.sheen === undefined ? 1 : P.sheen, D = dragon(), ph = P.wind || 0, gust = P.gust === undefined ? 1 : P.gust, phC = P.windC === undefined ? ph : P.windC, gustC = P.gustC === undefined ? gust : P.gustC, drag = P.drag || 0;
  const mark = (n, fn) => { const a = S.q.length; fn(); (I.tag[n] = I.tag[n] || []).push([a, S.q.length]); };
  // ---- 料子：黑鋼（粗的鍛打面＋幾道舊刀痕）、磨亮的邊、底下的鎖子甲
  const iron = (seed) => (x, y, z, q) => { const a = fbm(x * 7 + seed, y * 7, z * 7), u = x * 0.8 + y * 0.6, v = -x * 0.6 + y * 0.8, s = Math.pow(n3(u * 4 + seed * 5, v * 46, z * 4 + seed), 15) * smooth(0.6, 0.72, n3(u * 3, v * 3, seed + 3)); let w = 0;
    if (q && q.t === 2) { const dx = q.x + q.w - Math.abs(x), dy = q.y + q.w - Math.abs(y); w = smooth(0.012, 0.0, Math.min(dx, dy) + (n3(x * 22 + seed, y * 22, z * 22) - 0.3) * 0.012); } tex(a * 0.22 - s * 0.6, 0.78 + a * 0.34 + s * 1.2 + w * 1.1); };
  const PLATE = S.mat({ a: 0.2, s: 1.0, p: 13, b: 0.01, tex: iron(1) }), PLATE2 = S.mat({ a: 0.14, s: 0.8, p: 12, b: 0.01, tex: iron(6) }), EDGE = S.mat({ a: 0.5, s: 1.2, p: 14 }), DARK = S.mat({ a: 0.05, s: 0.1, p: 8 }), LEATHER = S.mat({ a: 0.22, s: 0.25, p: 9 }), STEEL = S.mat({ a: 0.42, s: 1.2, p: 16 });
  const MAIL = S.mat({ a: 0.1, s: 0.4, p: 9, b: 0.01, tex: (x, y, z) => { const g = Math.sin(x * 330 + Math.sin(y * 330)) * Math.sin(y * 330) * Math.cos(z * 330); tex(g * 0.4, 0.8 + g * 0.4); } });
  const RED = S.mat({ a: 0.1, tex: (x, y, z) => tex(0, 1, heat * (0.75 + 0.35 * n3(x * 30, y * 30, z * 30))) });      // 甲縫：裡面透出暗紅光
  const FUR = S.mat({ a: 0.62, s: 0.1, p: 6, b: 0.006, tex: (x, y, z) => { const a = n3(Math.atan2(x, z) * 3, y * 14, 2); tex(a * 0.3, 0.84 + a * 0.26); } }), FURD = S.mat({ a: 0.36 });
  const HAIR = S.mat({ a: 0.72, s: 0.3, p: 9, b: 0.008, tex: (x, y, z) => { const a = Math.sin(Math.atan2(x, z) * 6 + n3(y * 12, x * 9, 3) * 4); tex(a * 0.2, 0.84 + a * 0.12); } });

  const F = frames(P), root = F.root, rt = F.rt, pelvis = F.pelvis, chest = F.chest, up = dirOf(chest, [0, 1, 0]), fwd = dirOf(rt, [0, 0, 1]), R3 = (v) => root.p(v);

  // ================================================================ 腿：脛甲一片疊一片、護膝一個尖、厚的鐵靴
  I.knee = []; I.ank = []; const legs = [];
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1, hip = pelvis.p([s * 0.11, -0.05, 0]), ank = R3(P.foot[i]), kn = knee(hip, ank, THIGH, SHIN, dirOf(rt, [s * 0.22, 0, 1])), toe = (P.toe && P.toe[i]) || 0, sd = norm3(sub(ank, kn)), td = norm3(sub(kn, hip)), fs = ortho(fwd, sd); I.knee[i] = kn; I.ank[i] = ank; legs[i] = { hip, kn, ank, td, sd };
    mark('leg', () => {
      S.group(0.02); S.cone(hip, kn, 0.1, 0.085, MAIL); S.cone(kn, ank, 0.075, 0.055, MAIL);
      for (let k = 3; k >= 0; k--) { S.group(0); S.cone(add3(lerp3(kn, ank, 0.16 + k * 0.19), fs, 0.012), add3(lerp3(kn, ank, 0.31 + k * 0.19), fs, 0.012), 0.083 - k * 0.006, 0.093 - k * 0.006, k & 1 ? PLATE2 : PLATE); }
      S.group(0); S.box(along(add3(lerp3(kn, ank, 0.52), fs, 0.09), [-sd[0], -sd[1], -sd[2]], cross(fs, sd)), [0.022, 0.17, 0.014], 0.01, EDGE);      // 脛骨前面一道稜
      const FO = new T(null, ank).at([0, 0, 0], 0, (P.turn || 0) * 0.6 + (s > 0 ? 10 : -20), 0).at([0, 0, 0], -toe, 0, 0);
      S.group(0.02); S.box(FO.at([0, -0.045, 0.075]), [0.078, 0.05, 0.155], 0.025, PLATE2); S.ell(new T(null, ank), [0.072, 0.07, 0.078], PLATE2); S.group(0); for (let j = 0; j < 4; j++) S.ell(FO.at([0, -0.03 - j * 0.006, 0.03 + j * 0.045], 14, 0, 0), [0.09 - j * 0.003, 0.068 - j * 0.006, 0.045], j & 1 ? PLATE2 : PLATE); S.group(0.01); S.cone(FO.p([0, -0.05, 0.19]), FO.p([0, -0.052, 0.275]), 0.05, 0.012, EDGE);      // 鞋尖
      I.sole = I.sole || []; I.sole[i] = Math.min(FO.p([0, -0.09, 0.2])[1], FO.p([0, -0.09, -0.07])[1]);
    });
  }

  // ================================================================ 札甲裙：把兩條腿整個包在裡面的一塊（所以膝蓋怎麼抬都不會穿出來），表面一排一排往下疊的甲片
  const PV = new T(null, pelvis.p([0, 0, 0])), loc = (q) => sub(q, PV.t), L0 = legs.map((g) => { const dn = add3(g.kn, [0, -0.3, 0]); return [loc(add3(g.hip, [0, 0.06, 0])), loc(add3(g.kn, fwd, 0.03)), loc(add3(dn, fwd, 0.0))]; });
  const HEM = -0.6 + Math.min(0, (P.hip === undefined ? 0 : 0)), ROW = 0.108, yaw = Math.atan2(fwd[0], fwd[2]), sk = 0, blob = (x, y, z) => { let d = ellD(x, y - 0.06, z, 0.215, 0.2, 0.18); for (const g of L0) d = smin(d, smin(coneD(x, y, z, g[0], g[1], 0.165, 0.15), coneD(x, y, z, g[1], g[2], 0.15, 0.185 + sk), 0.06), 0.16); return d; };
  const surf = (an, y) => { let r = 0.05; const c = Math.cos(an + yaw), s = Math.sin(an + yaw); for (let k = 0; k < 40; k++) { const d = blob(s * r, y, c * r); if (d > -0.002) break; r += Math.max(0.004, -d * 0.8); } return [s * r, y, c * r]; };      // 裙子在這個方向、這個高度的表面
  const SKIRT = S.mat({ a: 0.19, s: 0.6, p: 14, b: 0.012, tex: (x, y, z) => {
    const r = (0.2 - y) / ROW, j = Math.floor(r), fr = r - j, an = Math.atan2(x, z) - yaw, u = an * 4.3 + (j & 1) * 0.5, cu = Math.abs(u - Math.floor(u) - 0.5) * 2, gap = smooth(0.86, 0.95, cu), lip = smooth(0.8, 0.9, fr), n = fbm(x * 9, y * 9, z * 9);
    tex(-gap * 0.5 + lip * 0.3 + n * 0.12, (0.7 + n * 0.34) * (1 - gap * 0.6) * (1 + lip * 1.3) * (fr < 0.14 ? 0.35 : 1), fr < 0.12 && n3(an * 4 + j, j * 3, 5) > 0.42 ? Math.max(0, heat - 0.4) * 2.2 : 0); } });
  mark('skirt', () => { S.group(0); S.sdf(PV, (x, y, z) => { const r = (0.2 - y) / ROW, fr = r - Math.floor(r), d = blob(x, y, z) - 0.018 * fr; return Math.max(d, HEM - y + 0.014 * Math.sin(Math.atan2(x, z) * 7), y - 0.16); }, 0.8, SKIRT, 0.62);
    // 正中間垂下來的長甲：四節，每一節三道直稜；貼著裙子的表面
    for (let k = 4; k >= 0; k--) { const y = -0.02 - k * 0.118, a = surf(0, y + 0.05), b = surf(0, y - 0.05), o = lerp3(a, b, 0.5), v = norm3(sub(a, b)), fr = along(add3(add3(PV.t, o), fwd, 0.032), v, dirOf(rt, [1, 0, 0])); S.group(0); S.box(fr, [0.078 - k * 0.003, 0.07, 0.014], 0.008, k & 1 ? PLATE2 : PLATE, 1.2); for (const e of [-0.045, 0, 0.045]) S.box(fr.at([e, 0, 0.012 - e * e * 1.2]), [0.009, 0.062, 0.009], 0.006, e ? PLATE2 : EDGE); }
    { const y = -0.59, o = surf(0, y), fr = new T(rt.R, add3(add3(PV.t, o), fwd, 0.03)); S.group(0.004); S.box(fr.at([0, 0.02, 0], 0, 0, 45), [0.038, 0.038, 0.013], 0.005, EDGE); } });
  // ================================================================ 腰、腹甲、胸甲
  mark('torso', () => {
    S.group(0.03); S.ell(pelvis.at([0, 0.2, 0]), [0.18, 0.2, 0.135], DARK); S.ell(chest.at([0, 0.0, -0.01]), [0.23, 0.22, 0.15], DARK);
    const BW = (f, y, rx, rz, h, m) => { S.group(0); S.sdf(f.at([0, y, 0]), (x, Y, z) => { const q = hy(x / rx, z / rz), d = (q - 1) * Math.min(rx, rz); return Math.max(Math.abs(d) - 0.014, Math.abs(Y) - h) + 0; }, Math.max(rx, rz) + 0.05, m, 0.7); };
    BW(pelvis, 0.13, 0.226, 0.19, 0.03, LEATHER); S.group(0); S.box(pelvis.at([0, 0.13, 0.2]), [0.052, 0.045, 0.016], 0.01, EDGE); S.box(pelvis.at([0, 0.13, 0.212]), [0.03, 0.024, 0.012], 0.006, DARK); BW(pelvis, 0.085, 0.235, 0.198, 0.012, EDGE);
    for (let j = 0; j < 4; j++) { const w = 0.205 + j * 0.009; S.group(0); S.sdf(pelvis.at([0, 0.185 + j * 0.052, 0.0], j * -1), (x, y, z) => { const k = z > 0 ? 0.035 * Math.max(0, 1 - Math.abs(x) / 0.14) : 0, d = (hy(x / w, (z - k) / (0.162 + j * 0.004)) - 1) * 0.16; return Math.max(Math.abs(d + y * 0.3) - 0.011, Math.abs(y) - 0.031); }, 0.3, j & 1 ? PLATE2 : PLATE, 0.65); }      // 腹甲：四圈，中間折一道稜
    const CH = chest.at([0, 0.045, 0.01], -5, 0, 0), bz = 0.198 + br * 0.008, CM = S.mat({ a: 0.21, s: 1.1, p: 14, b: 0.012, tex: (x, y, z) => { const a = fbm(x * 7 + 1, y * 7, z * 7), g = n3(x * 60, y * 60, z * 60), ax = Math.abs(x), l1 = Math.abs(y - 0.02 + ax * 0.75 - 0.03), l2 = Math.abs(y - 0.085 - ax * 0.42), cut = z > 0 && (l1 < 0.006 && ax < 0.16 || l2 < 0.006 && ax > 0.045 && ax < 0.24) ? 1 : 0, ed = z > 0 && !cut && (l1 < 0.016 && ax < 0.16 || l2 < 0.015 && ax > 0.045 && ax < 0.24) ? 1 : 0, lo = smooth(-0.112, -0.122, y); tex(a * 0.25 + g * 0.05 - cut, (0.75 + a * 0.4) * (cut ? 0.2 : 1) * (1 + ed * 0.9 + lo * 1.2), cut ? heat * 0.9 : 0); } });
    S.group(0); S.sdf(CH, (x, y, z) => { const k = 1 - 0.16 * smooth(0.04, -0.14, y), kz = z > 0 ? 0.05 * Math.max(0, 1 - Math.abs(x) / 0.17) : 0; return Math.max(ellD(x / k, y, z - kz, 0.275, 0.22, bz) * k, -0.135 - y); }, 0.34, CM, 0.66);      // 厚胸甲：中間一道船首一樣的稜
    // 護喉：三層往上收
    S.group(0); S.cone(chest.p([0, 0.2, 0]), chest.p([0, 0.36, 0.01]), 0.065, 0.06, DARK);
    for (let j = 0; j < 3; j++) S.sdf(chest.at([0, 0.235 + j * 0.036, 0.012], -7, 0, 0), (x, y, z) => { const kz = z > 0 ? 0.03 * Math.max(0, 1 - Math.abs(x) / 0.1) : 0; return Math.max(Math.abs(hy(x / 1.12, z - kz) - 0.128 + j * 0.016 + y * 0.55) - 0.009, Math.abs(y) - 0.027); }, 0.22, j & 1 ? PLATE2 : PLATE, 0.6);
  });

  // ================================================================ 頭：全罩的黑盔
  const hd = P.head || {}, H = chest.at([0, 0.432 + br * 0.004, 0.03], hd.pitch || 0, hd.yaw || 0, hd.roll || 0);
  mark('head', () => {
    const slit = (x, y) => { const ax = Math.abs(x); return ax > 0.012 && ax < 0.088 && Math.abs(y - 0.028 - ax * 0.42) < 0.0095 * (1 - 0.5 * smooth(0.05, 0.088, ax)); };
    const MASK = S.mat({ a: 0.15, s: 0.55, p: 16, b: 0.008, tex: (x, y, z) => { const ax = Math.abs(x), a = fbm(x * 22, y * 22, z * 22), cut = z > 0.02 && slit(x, y), vent = z > 0.05 && ax > 0.016 && ax < 0.075 && y < -0.04 && y > -0.12 && Math.abs(((y + ax * 0.5 + 0.3) / 0.021) % 1 - 0.5) < 0.17, br1 = z > 0.02 && !cut && Math.abs(y - 0.046 - ax * 0.42) < 0.008 && ax < 0.1, kl = ax < 0.007; tex(a * 0.2 - (cut || vent ? 1 : 0) + (br1 || kl ? 0.5 : 0), (0.8 + a * 0.4) * (cut ? 0.02 : vent ? 0.25 : 1) * (br1 || kl ? 3 : 1), cut ? 0.5 : 0); } });
    const HELM = S.mat({ a: 0.17, s: 0.9, p: 16, b: 0.008, tex: (x, y, z) => { const a = fbm(x * 18, y * 18, z * 18), seam = Math.abs(Math.abs(x) - 0.045 - (z + 0.05) * 0.1) < 0.0035 && y > 0.06; tex(a * 0.2 - (seam ? 0.8 : 0), (0.8 + a * 0.35) * (seam ? 0.35 : 1)); } });
    S.group(0);      // 面甲：四片斜面夾出一個往前突的尖，像鳥喙
    S.sdf(H, (x, y, z) => { const q = hy3(x, y, z) - 0.27; if (q > 0.05) return q; const ax = Math.abs(x); return Math.max(ax * 0.86 + z * 0.51 - 0.12, y * 0.62 + z * 0.785 - 0.158, -y * 0.78 + z * 0.626 - 0.178, ax - 0.104, -0.01 - z, y - 0.15, -0.185 - y); }, 0.3, MASK, 0.95);
    S.sdf(H, (x, y, z) => { const q = hy3(x, y - 0.03, z) - 0.24; if (q > 0.05) return q; const r = hy(y - 0.045, z + 0.02), comb = Math.max(Math.abs(x) - 0.01, r - 0.158 + Math.max(0, 0.03 - y) * 0.7), d = smin(ellD(x, y - 0.045, z + 0.02, 0.116, 0.138, 0.138), comb, 0.014), fl = ellD(x, y + 0.085, z + 0.045, 0.122, 0.08, 0.125); return Math.max(smin(d, fl, 0.04), (0.07 + (z - 0.05) * 1.3 - y) / 1.64); }, 0.3, HELM, 0.7);
    S.group(0); S.sdf(H, (x, y, z) => { const q = hy3(x, y, z) - 0.2; if (q > 0.05) return q; const yy = y - 0.088 + z * 0.1; return Math.max(Math.abs(ellD(x, y - 0.045, z + 0.02, 0.116, 0.138, 0.138) - 0.006) - 0.008, Math.abs(yy) - 0.014, 0.02 - z); }, 0.22, EDGE, 0.7);      // 眉上一道亮邊
    // 兩支尖角：扁的鐵片，從耳邊往後上方挑，根部寬、尖端細
    for (const s of [1, -1]) { const c = [[0.095, 0.035, 0.03], [0.148, 0.13, -0.005], [0.172, 0.245, -0.055], [0.178, 0.385, -0.13]].map((v) => H.p([v[0] * s, v[1], v[2]])), w = [0.056, 0.05, 0.034, 0.003]; S.group(0.012); for (let k = 0; k < 3; k++) S.sdf(along(lerp3(c[k], c[k + 1], 0.5), sub(c[k + 1], c[k]), dirOf(H, [0, 0, 1])), ((L, a, b) => (x, y, z) => { const t = clamp(y / L + 0.5), ww = mix(a, b, t), dy = Math.max(0, Math.abs(y) - L / 2); return hy(Math.max(0, Math.abs(x) * 0.5 + Math.abs(z) * 1.25 - ww * 0.5), dy) - 0.002 + Math.min(0, Math.abs(x) * 0.5 + Math.abs(z) * 1.25 - ww * 0.5); })(Math.hypot(...sub(c[k + 1], c[k])), w[k], w[k + 1]), 0.13, STEEL, 0.7); S.group(0.01); S.ell(H.at([s * 0.112, 0.02, 0.0]), [0.022, 0.05, 0.05], PLATE); S.ell(H.at([s * 0.128, 0.02, 0.0]), [0.012, 0.022, 0.022], EDGE); }
    S.group(0.01); S.cone(H.p([0, 0.17, -0.06]), H.p([0, 0.24, -0.1]), 0.034, 0.026, EDGE);      // 插盔纓的管子
  });
  I.head = H; I.chest = chest; I.mouth = H.p([0, -0.1, 0.19]);

  // ================================================================ 盔纓：很長的一束銀白馬尾，被風往畫面左邊帶；七股，越往尾端越散
  mark('hair', () => {
    const r0 = H.p([0, 0.235, -0.098]), ctl = [[0, 0, 0], [-0.05, 0.055, -0.08], [-0.2, 0.03, -0.17], [-0.42, -0.1, -0.22], [-0.61, -0.37, -0.23], [-0.75, -0.72, -0.21], [-0.95, -1.05, -0.16]], rr = rng(71), spl = (t) => { const u = t * (ctl.length - 1), i = Math.min(ctl.length - 2, Math.floor(u)), k = u - i, a = ctl[Math.max(0, i - 1)], b = ctl[i], c = ctl[i + 1], d = ctl[Math.min(ctl.length - 1, i + 2)]; return [0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * k + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * k * k + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * k * k * k)); };
    for (let n = 0; n < 13; n++) { const ox = (rr() - 0.5) * 0.24, oy = (rr() - 0.5) * 0.2, oz = (rr() - 0.5) * 0.12, len = 0.7 + rr() * 0.3, fat = 0.68 + rr() * 0.42, pp = rr() * 1.6; let prev = null, pr = 0; S.group(0.006);
      for (let k = 0; k <= 9; k++) { const t = k / 9 * len, c = spl(t), sp = smooth(0.0, 0.8, t), wv = sp * gust; const q = add3(r0, [c[0] * (1 + 0.1 * (gust - 1)) + ox * sp * 1.1 + wv * 0.035 * Math.sin(ph - t * 5 + pp), c[1] + oy * sp + wv * 0.045 * Math.sin(ph - t * 6 + pp + 1.1) + drag * t * t * 0.35, c[2] + oz * sp - drag * t * 0.5]), w = fat * (0.02 + 0.036 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.72)) * (1 - Math.pow(k / 9, 3.2) * 0.93); if (prev) S.cone(prev, q, pr, w, HAIR); prev = q; pr = w; } } });

  // ================================================================ 披風：一整片布，從肩後垂下來，左邊（畫面）被風掀開，看得到暗紅的內襯；邊上滾一圈灰白的毛
  const CF = new T(rt.R, add3(chest.p([0, 0.2, -0.12]), [0, 0, 0])).at([0, 0, 0], 0, (P.twist || 0) * 0.5, 0), LENC = 1.36 + (P.hip ? (P.hip - 0.99) : 0), flap = (s, x) => Math.sin(phC - s * 2.4 + x * 2.2);
  const capeW = (s) => 0.3 + 0.2 * smooth(0, 0.35, s) + 0.11 * s, capeX = (s) => -0.02 - (0.1 + 0.05 * gustC) * s * s - 0.014 * s * gustC * Math.sin(phC - s * 2), fold = (s, x) => Math.sin(x * 21 + s * 1.5 + 0.7) * 0.03 * smooth(0.08, 0.7, s) + Math.sin(x * 9 - s * 2) * 0.03 * smooth(0.1, 1, s);
  const capeZ = (s, x) => { const e = x / capeW(s); return -(0.05 + 0.1 * s + (0.03 + drag * 0.55) * s * s) + e * e * (0.1 + 0.1 * s) * (x < 0 ? 1.15 : 0.5) + fold(s, x) + flap(s, x) * 0.022 * s * gustC * smooth(0.1, -0.7, e); }, capeP = (s, e) => { const x = e * capeW(s); return CF.p([x + capeX(s), -s, capeZ(s, x)]); };
  const hemAt = (e) => LENC * (1 - 0.06 * e * e) + 0.012 * Math.sin(e * 14), CAPE = S.mat({ a: 0.1, s: 0.1, p: 6, b: 0.01, tex: (x, y, z) => { const s = -y, X = x - capeX(s), inner = z > capeZ(s, X), n = n3(x * 40, y * 40, z * 40), f = clamp(0.5 + fold(s, X) * 14); tex(n * 0.1, inner ? 0.6 + f * 0.5 : 0.9, inner ? (0.02 + 0.2 * f * f * smooth(0.1, 0.4, s)) * (sheen < 1 ? 0 : 1) : 0); } });
  mark('cape', () => {
    S.group(0); S.sdf(CF, (x, y, z) => { const s = -y, c = clamp(s / 1.5) * 1.5, X = x - capeX(c), w = capeW(c); return Math.max((Math.abs(z - capeZ(c, clamp((X + w) / (2 * w)) * 2 * w - w)) - 0.011) * 0.8, (Math.abs(X) - w) * 0.9, -s, s - hemAt(X / w)); }, 1.62, CAPE, 0.6);
    // 毛邊：沿著左緣、下緣、右緣一圈，一撮一撮往外翹
    const rim = [], rr = rng(5); for (let k = 0; k <= 12; k++) rim.push([0.1 + k / 12 * (hemAt(-1) - 0.1), -1]); for (let k = 1; k <= 16; k++) { const e = -1 + k / 8; rim.push([hemAt(e), e]); } for (let k = 11; k >= 3; k--) rim.push([0.1 + k / 12 * (hemAt(1) - 0.1), 1]);
    const pts = rim.map(([s, e]) => capeP(s, e)), mid = capeP(0.7, 0); S.group(0.02); for (let k = 0; k < pts.length - 1; k++) S.cone(pts[k], pts[k + 1], 0.042, 0.042, FURD);
    S.group(0.006); for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < (k > 21 ? 3 : 8); j++) { const t = rr(), a = lerp3(pts[k], pts[k + 1], t), o = ortho(sub(a, mid), norm3(sub(pts[k + 1], pts[k]))), lead = rr() < 0.55 ? 1 : 0, v = norm3([o[0] * (0.5 + lead) + (rr() - 0.5) * 0.8, o[1] * 0.8 - 0.55 + (rr() - 0.5) * 0.6, lead ? (rr() - 0.5) * 0.6 : 0.55 + rr() * 0.5]), L = lead ? 0.08 + rr() * 0.06 : 0.05 + rr() * 0.03, b = add3(a, v, 0.022); let tip = add3(b, v, L); if (tip[1] < (P.floor === undefined ? -9 : P.floor) + 0.012) tip = [tip[0], (P.floor || 0) + 0.012, tip[2]]; S.cone(b, tip, 0.026, 0.003, FUR); } });
  // 肩上一圈毛領：前面低、後面高
  mark('collar', () => { const rr = rng(23), ring = [], N2 = 26; for (let k = 0; k <= N2; k++) { const a = k / N2 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); if (c > 0.8) { ring.push(null); continue; } ring.push(chest.p([s * 0.27, 0.31 + 0.075 * smooth(0.5, -1, c) - 0.05 * smooth(0.35, 0.8, c), c * 0.17 - 0.035])); }
    for (let k = 0; k < N2; k++) { const a = ring[k], b = ring[k + 1]; if (!a || !b) continue; S.group(0.02); S.cone(a, b, 0.05, 0.05, FURD); S.group(0.006); for (let j = 0; j < 9; j++) { const q = lerp3(a, b, rr()), o = norm3(sub(q, chest.p([0, 0.16, -0.03]))), v = norm3([o[0] * (rr() * 1.5 - 0.35) + (rr() - 0.5) * 0.5, o[1] * 0.5 + (rr() - 0.3) * 1.2, o[2] * 0.5 + 0.3 + (rr() - 0.5) * 1.3]), L = 0.07 + rr() * 0.055, st = add3(q, v, 0.035), e = add3(add3(st, v, L), [-0.018, -0.012, 0]); S.cone(st, e, 0.028, 0.003, FUR); } } });

  // ================================================================ 盾
  const shT = new T(null, R3(P.sh.p)).at([0, 0, 0], P.sh.ax || 0, P.sh.ay || 0, P.sh.az || 0), grip = shT.p(GRIP);
  const SHM = S.mat({ a: 1, s: 0.25 + 0.55 * sheen, p: 14, b: 0.02, tex: (x, y, z) => {
    if (z < -SH.bend * x * x - 0.004) { tex(0, 0.08); return; } const ed = -outline(x, y), rim = ed < 0.05 ? 1 : 0, groove = ed > 0.05 && ed < 0.06 || ed > 0.078 && ed < 0.083 ? 1 : 0, a = fbm(x * 7 + 3, y * 7, 2), g = n3(x * 90, y * 90, 3), u = x * 0.7 + y * 0.7, v = y * 0.7 - x * 0.7, sc = Math.pow(n3(u * 3, v * 40, 8), 14) * 1.5, h = rim ? 0 : pick(D.h, x, y), gr = rim ? 0 : pick(D.g, x, y), ey = pick(D.eye, x, y);
    const line = Math.abs(ed - 0.025) < 0.003 && rim ? 1 : 0, riv = rim && hy(ed - 0.025, (Math.abs((y * 9) % 1) - 0.5) / 9) < 0.011 ? 1 : 0, edge = rim && ed < 0.008 ? 1 : 0;
    tex(h * 0.9 + a * 0.15 + g * 0.03 + riv * 0.5 - groove * 0.8 - line * (riv ? 0 : 0.4) - sc * 0.3, (h > 0.03 ? (0.3 + h * 0.52) * sheen : rim ? 0.17 + a * 0.12 + edge * 0.35 + riv * 0.3 : (0.07 + a * 0.07) * (groove ? 0.3 : 1)) * (1 - gr * (h > 0.03 ? 0 : 0.6)) + sc * 0.12, ey > 0.4 ? 0.3 + gl * 0.7 : h < 0.3 && gr > 0.3 ? Math.min(1, gl) * (0.5 + 0.4 * gr) : h > 0.05 ? Math.max(0, gl - 0.55) * (h < 0.8 ? 0.85 - h * 0.2 : 0) + Math.max(0, gl - 1) * (1 + h * 0.8) : 0); } });
  mark('shield', () => {
    S.group(0); S.sdf(shT, (x, y, z) => { const o = outline(x, y), zz = z + SH.bend * x * x; if (o > 0.1 || Math.abs(zz) > 0.14) return Math.max(o, Math.abs(zz) - 0.05) * 0.9; const ed = -o, t = 0.02 + (ed < 0.05 ? 0.02 : 0.01 * pick(D.h, x, y)) + (ed < 0.02 ? (ed - 0.02) * 0.6 : 0); return Math.max(o, zz - t, -zz - 0.02); }, Math.hypot(SH.w, SH.h) + 0.06, SHM, 0.72);
    for (const s of [1, -1]) { S.group(0); S.box(shT.at([s * 0.352, 0.57, 0.052 - SH.bend * 0.12], 0, s * 18, s * -24), [0.034, 0.085, 0.014], 0.008, STEEL); S.box(shT.at([s * 0.318, -0.56, 0.056 - SH.bend * 0.1], 0, s * 18, s * -28), [0.03, 0.08, 0.014], 0.008, STEEL); }      // 四角加厚的鐵片
    S.group(0.01); S.cone(shT.p([-0.13, 0.17, -0.1]), shT.p([-0.13, 0.43, -0.1]), 0.016, 0.016, LEATHER); });

  // ================================================================ 鐧：四道稜（方的鋼條轉 45 度，正面是一條稜，左右兩面一亮一暗），一節一節，節的地方鼓一圈；頭是鈍的四角錐，沒有刃
  const Rh = { p: R3(P.R.p), d: norm3(P.R.d) }, rd = Rh.d, MF = along(Rh.p, rd, P.R.side || [1, 0, 0.35]);
  const MACEM = S.mat({ a: 0.36, s: 1.5, p: 9, b: 0.008, tex: (x, y, z) => { const r = (y + MACE.len / 2) / (MACE.len / MACE.seg), fr = r - Math.floor(r), nd = Math.min(fr, 1 - fr), a = fbm(x * 14, y * 6, z * 14), ax = Math.abs(x), az = Math.abs(z), ed = smooth(0.012, 0.002, Math.min(ax, az)), dk = nd > 0.13 && nd < 0.17 ? 1 : 0; tex(a * 0.3 - dk, (0.6 + a * 0.45) * (1 + ed * 0.7) * (nd < 0.13 ? 1.35 : 1) * (dk ? 0.25 : 1)); } });
  const mh = MACE.len / 2, mseg = MACE.len / MACE.seg, mr = (y) => { const t = clamp(y / MACE.len + 0.5), r = (y + mh) / mseg, fr = r - Math.floor(r), nd = Math.min(fr, 1 - fr) * mseg; return mix(MACE.r * 1.08, MACE.r * 0.86, t) * (0.87 + 0.13 * Math.pow(Math.abs(fr - 0.5) * 2, 2)) + 0.009 * smooth(0.024, 0.014, nd); };
  mark('mace', () => {
    S.group(0); S.sdf(MF.at([0, MACE.from + mh, 0]), (x, y, z) => { const yy = clamp((y + mh) / MACE.len) * MACE.len - mh, sq = (Math.abs(x) + Math.abs(z)) * 0.7071, tipc = y - mh + 0.055 > 0 ? (y - mh + 0.055) * 0.62 : 0; return Math.max(sq - mr(yy) * 0.93 + tipc, hy(x, z) - mr(yy) * 1.2 + tipc, -y - mh, y - mh); }, mh + 0.06, MACEM, 0.72);
    S.group(0.004); S.sdf(MF.at([0, MACE.from - 0.014, 0]), (x, y, z) => Math.max((Math.abs(x) + Math.abs(z)) * 0.7071 - 0.085 + Math.abs(y) * 0.7, Math.max(Math.abs(x), Math.abs(z)) - 0.094, Math.abs(y) - 0.022), 0.13, STEEL, 0.75);      // 護手：一塊厚的方盤
    S.group(0); S.cone(MF.p([0, -0.12, 0]), MF.p([0, 0.13, 0]), 0.0215, 0.0225, LEATHER); for (let j = 0; j < 3; j++) S.cone(MF.p([0, 0.1 + j * 0.012, 0]), MF.p([0, 0.102 + j * 0.012, 0]), 0.026, 0.026, EDGE); S.group(0.008); S.ell(MF.at([0, -0.145, 0]), [0.04, 0.034, 0.04], STEEL); S.cone(MF.p([0, -0.16, 0]), MF.p([0, -0.2, 0]), 0.022, 0.008, STEEL); });
  I.hand = Rh.p; I.tip = MF.p([0, TIPAT, 0]); I.guard = MF.p([0, MACE.from, 0]); I.mace = MF; I.grip = grip; I.shoulder = F.shoulder;

  // ================================================================ 手臂：上臂一片一片、護肘一個尖、前臂往外張的厚護臂、鐵手套；肩甲四片，方方厚厚，順著手臂往下疊
  for (const s of [1, -1]) {
    const a = F.shoulder[s > 0 ? 0 : 1], h0 = s > 0 ? grip : Rh.p, pole = s > 0 ? (P.lpole || dirOf(chest, [0.8, -0.6, -0.5])) : (P.R.pole || dirOf(chest, [-0.9, -0.5, -0.5]));
    let h = h0; if (s < 0) { const e0 = knee(a, h0, UPPER, FORE, pole), v = sub(e0, h0), k = dot(v, rd), o = norm3(add3(v, rd, -k)); h = add3(h0, o, 0.02); } else h = add3(h0, dirOf(shT, [0, 0, -1]), 0.02);
    const el = knee(a, h, UPPER, FORE, pole), ad = norm3(sub(el, a)), fd = norm3(sub(h, el)), wr = add3(h, fd, -0.045), nm = s > 0 ? 'armL' : 'armR'; I['el' + s] = el;
    mark(nm, () => {
      S.group(0.02); S.ell(new T(chest.R, a), [0.1, 0.1, 0.1], DARK); S.cone(a, el, 0.078, 0.066, MAIL); S.cone(el, wr, 0.062, 0.045, MAIL); S.group(0); S.cone(lerp3(a, el, 0.52), lerp3(a, el, 0.86), 0.084, 0.086, PLATE2); S.cone(lerp3(a, el, 0.83), lerp3(a, el, 0.86), 0.09, 0.09, EDGE);
      { const fo = norm3(sub(el, lerp3(a, h, 0.5))); S.group(0.01); S.ell(new T(null, el), [0.082, 0.082, 0.082], PLATE); S.cone(add3(el, fo, 0.05), add3(el, fo, 0.135), 0.045, 0.006, EDGE); }
      // 護臂：三節往手腕收，靠手肘那一頭張開
      for (let k = 0; k < 3; k++) { S.group(0); S.cone(lerp3(el, wr, 0.2 + k * 0.24), lerp3(el, wr, 0.42 + k * 0.24), 0.083 - k * 0.006, 0.075 - k * 0.007, k & 1 ? PLATE2 : PLATE); S.cone(lerp3(el, wr, 0.2 + k * 0.24), lerp3(el, wr, 0.22 + k * 0.24), 0.087 - k * 0.006, 0.0865 - k * 0.006, k ? PLATE2 : EDGE); } S.cone(lerp3(el, wr, 0.9), wr, 0.064, 0.072, EDGE); });
    mark(nm === 'armL' ? 'handL' : 'handR', () => {
      if (s > 0) { const G = along(h0, dirOf(shT, [0, 1, 0]), dirOf(shT, [1, 0, 0])); S.group(0.012); S.box(G.at([0, 0, -0.018]), [0.045, 0.055, 0.04], 0.02, PLATE2); }
      else { const e1 = ortho(sub(wr, h0), rd), HF = along(h0, rd, cross(rd, e1)); S.group(0.012);      // 拳頭：手背在手腕那一側，四根手指和拇指繞過握把
        S.box(HF.at([0, 0, dot(dirOf(HF, [0, 0, 1]), e1) > 0 ? 0.026 : -0.026]), [0.047, 0.056, 0.03], 0.018, PLATE2); const zs = dot(dirOf(HF, [0, 0, 1]), e1) > 0 ? -1 : 1; for (let j = 0; j < 4; j++) { const y = -0.042 + j * 0.028; S.group(0.006); S.cone(HF.p([0.04, y, -zs * 0.008]), HF.p([0.034, y, zs * 0.028]), 0.0165, 0.016, PLATE); S.cone(HF.p([0.034, y, zs * 0.028]), HF.p([-0.028, y, zs * 0.031]), 0.016, 0.014, PLATE); } S.cone(HF.p([-0.04, 0.02, -zs * 0.01]), HF.p([-0.02, 0.045, zs * 0.03]), 0.017, 0.014, PLATE2); } });
    // 肩甲
    mark(nm === 'armL' ? 'paulL' : 'paulR', () => {
      const fz = dirOf(chest, [0, 0, 1]), af = norm3(add3(ad, fz, -dot(ad, fz) * 0.75)), d0 = norm3(dirOf(chest, [s * 0.3, -0.95, 0])); let p = add3(add3(a, up, 0.065), dirOf(chest, [s, 0, 0]), 0.055); const L = [];
      for (let k = 0; k < 4; k++) { const d = norm3(lerp3(d0, af, smooth(-0.2, 3, k))); if (k) p = add3(p, d, 0.078); const y = [-d[0], -d[1], -d[2]], z = ortho(fz, y), x = cross(y, z), out = s > 0 ? x : [-x[0], -x[1], -x[2]], q = add3(p, out, 0.012 * k); L.push(new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], q)); }
      for (let k = 3; k >= 0; k--) { const f = L[k].at([0, 0, 0], 0, 0, s * -9), w = 0.162 - k * 0.011, d = 0.186 - k * 0.013; S.group(0);
        S.sdf(f, (x, y, z) => { const q = Math.max(0, hy(Math.max(0, Math.abs(x) - w + 0.06), Math.max(0, Math.abs(z) - d + 0.07)) - 0.06 + y * 0.28), yy = Math.abs(y) - 0.055; return Math.max(hy(Math.max(0, Math.abs(x) - w + 0.06), Math.max(0, Math.abs(z) - d + 0.07)) - 0.06 + y * 0.28, yy); }, 0.27, k & 1 ? PLATE2 : PLATE, 0.8);
        S.sdf(f.at([0, -0.047, 0]), (x, y, z) => Math.max(hy(Math.max(0, Math.abs(x) - w + 0.06), Math.max(0, Math.abs(z) - d + 0.07)) - 0.078, Math.abs(y) - 0.009), 0.27, EDGE, 0.85); if (k) S.sdf(f.at([0, 0.053, 0]), (x, y, z) => Math.max(hy(Math.max(0, Math.abs(x) - w + 0.06), Math.max(0, Math.abs(z) - d + 0.07)) - 0.05, Math.abs(y) - 0.006), 0.27, RED, 0.85); }
      const t = L[0].at([0, 0.055, 0], 0, 0, s * -9); S.group(0.02); S.box(t.at([s * 0.01, 0.0, 0]), [0.125, 0.025, 0.15], 0.022, PLATE); S.group(0); S.box(t.at([s * 0.02, 0.035, 0]), [0.016, 0.03, 0.13], 0.01, EDGE); });      // 頂上一道稜
  }
  I.shield = shT; I.foot = shT.p([0, -SH.h, 0]); S.info = I; S.root = P.root; return S;
}
module.exports = { body, frames, dragon, MACE, TIPAT, SH, GRIP, REACH, THIGH, SHIN, outline };
