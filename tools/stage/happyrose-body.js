'use strict';
/*
 * 快樂玫瑰的全身（只在製作時用）：一朵大紅花當頭——外圈 8 片、內圈 6 片花瓣層層疊著，中間一顆黃色花心，花心兩旁各一顆圓圓的黑眼睛；
 * 身體是一條從花的背後垂下來的綠藤尾，尾端捲成鉤子，長滿白色的軟刺。沒有手腳，浮在空中。照對戰中的樣子。
 * 單位公尺。花朝 +z（鏡頭）。層架的面 y = 0.72，花盆口 y = 0.91。
 *
 * 花瓣、花心在料子裡留記號（代表色那一層：花瓣 0.5、花心 1），happyrose.js 再照記號把花瓣換成紅色的幾階、花心換成黃色。
 *
 *   P = { x, y 花的中心, pitch（負的 = 仰頭朝天）, yaw, roll, grow 0～1 長多大,
 *         open(i) → 第 i 片花瓣張開多少（0 = 合成花苞、1 = 全開）, flut 花瓣抖動的相位（弧度）,
 *         eye 眼睛張多開（0 = 閉成一條線；undefined = 還沒有眼睛）,
 *         tail { phase 擺動的相位, amp 擺幾度, curl 尾端捲幾度, lean 整條往旁邊偏幾度, fwd 往鏡頭伸多少 } }
 *   回傳 Scene，多帶 eyes（兩隻眼睛在哪裡）、tip（尾巴尖）、path（藤尾一節一節的位置）
 */
const E = require('./engine.js'), { Scene, T, mix, smooth, clamp, n3, fbm, tex } = E, TAU = Math.PI * 2, RAD = Math.PI / 180;
const SOIL = 0.895, LEN = 0.72, SEGS = 18;

// 層架、花盆、兩旁的小盆：都不會動
function shelf(S) {
  const WOOD = S.mat({ a: 0.3, s: 0.06, p: 8, b: 0.006, tex: (x, y, z) => { const g = fbm(x * 3, y * 30, z * 22), l = Math.pow(Math.abs(Math.sin(x * 2.6 + g * 2.2)), 14); tex(g - l * 0.6, 0.72 + g * 0.5 - l * 0.25); } });
  const CLAY = S.mat({ a: 0.4, s: 0.05, p: 6, b: 0.01, tex: (x, y, z) => { const g = fbm(x * 16, y * 16, z * 16), band = Math.abs(y - 0.148) < 0.004 ? 0.55 : 1; tex(g, (0.78 + g * 0.42) * band); } });
  const DIRT = S.mat({ a: 0.11, b: 0.03, tex: (x, y, z) => { const g = n3(x * 70, y * 70, z * 70); tex(g, 0.6 + g * 0.9); } }), LEAF = S.mat({ a: 0.34, s: 0.1, p: 8 });
  S.group(0); S.box(new T(null, [0, 0.698, -0.02]), [2.4, 0.022, 0.24], 0.005, WOOD);
  const pot = (x, z, k) => { const O = new T(null, [x, 0.72, z]); S.group(0); S.turn(O, 0, 0.19 * k, 1, 1, (y) => { const u = y / (0.19 * k); return k * (u > 0.8 ? 0.148 : mix(0.098, 0.134, u)); }, CLAY, 0.3 * k); S.ell(O.at([0, 0.172 * k, 0]), [0.128 * k, 0.012 * k, 0.128 * k], DIRT); return O; };
  pot(0, 0, 1);
  // 兩旁的小盆各一株小苗（在畫面兩邊的暗處）
  for (const s of [1, -1]) { const O = pot(s * 0.66, -0.06, 0.72), b = O.p([0, 0.12, 0]); S.group(0.006); S.cone(b, O.p([s * 0.01, 0.24, 0]), 0.008, 0.006, LEAF); for (const [a, h, l] of [[-50, 0.21, 0.07], [42, 0.24, 0.085], [-18, 0.27, 0.06]]) { const c = O.at([s * 0.01, h, 0], 0, 0, a); S.ell(c.at([0, l, 0]), [0.024, l, 0.008], LEAF); } }
  return S;
}

function body(P, withShelf) {
  const S = new Scene(); if (withShelf !== false) shelf(S);
  const g = P.grow === undefined ? 1 : P.grow, fl = P.flut || 0, open = P.open || (() => 1);
  // 花瓣：一道一道的脈，邊上薄一點
  const PETAL = S.mat({ a: 0.5, s: 0.12, p: 9, b: 0.01, tex: (x, y, z) => { const v = Math.abs(Math.sin(x * 150 / g + Math.sin(y * 30 / g))), l = Math.pow(v, 10) * smooth(-0.08 * g, 0.03 * g, y); tex(-l * 0.25, 1 - l * 0.12, 0.5); } });
  const HEART = S.mat({ a: 0.9, b: 0.02, tex: (x, y, z) => { const r = Math.hypot(x, y) / g, a = Math.atan2(y, x), d = Math.sin(r * 300 + a * 3) * Math.sin(a * 13 + r * 90); tex(d, 1 + d * 0.12, 1); } });
  const EYE = S.mat({ a: 0.012, s: 0, b: 0 }), VINE = S.mat({ a: 0.62, s: 0.14, p: 9, b: 0.006, tex: (x, y, z) => { const l = Math.sin(y * 200); tex(l * 0.2, 0.95 + l * 0.05); } }), SPINE = S.mat({ a: 3.2, b: 0 }), CALYX = S.mat({ a: 0.36, s: 0.08, p: 8 });

  const Hd = new T(null, [P.x || 0, P.y, 0]).at([0, 0, 0], P.pitch || 0, P.yaw || 0, P.roll || 0);
  // ---- 藤尾：從花的背後往下，一節一節照角度接下去（每一格重新擺）
  const tl = P.tail || {}, ph = tl.phase || 0, amp = tl.amp === undefined ? 7 : tl.amp, curl = tl.curl || 0, lean = tl.lean || 0, fwd = tl.fwd === undefined ? 0.1 : tl.fwd;
  const path = [Hd.p([0, 0.01 * g, -0.045 * g])], dirs = [], L = LEN * mix(0.7, 1, g) / SEGS;
  for (let i = 0; i < SEGS; i++) { const s = (i + 0.5) / SEGS, th = (lean * smooth(0, 0.5, s) + amp * Math.sin(ph - s * 2.4 * Math.PI) * (0.25 + 0.75 * s) + curl * Math.pow(smooth(0.42, 1, s), 1.15)) * RAD, f = fwd * smooth(0.1, 0.8, s), k = 1 / Math.hypot(1, f), d = [Math.sin(th) * k, -Math.cos(th) * k, f * k], a = path[i]; dirs.push([th, f]); path.push([a[0] + d[0] * L, a[1] + d[1] * L, a[2] + d[2] * L]); }
  const rad = (s) => mix(0.034, 0.009, Math.pow(s, 0.8)) * mix(0.75, 1, g), hid = (p) => p[1] < SOIL - 0.01 && Math.hypot(p[0], p[2]) < 0.14;      // 還在土裡的那一段不畫
  S.group(0.012); for (let i = 0; i < SEGS; i++) { if (hid(path[i + 1]) && hid(path[i])) continue; S.cone(path[i], path[i + 1], rad(i / SEGS), rad((i + 1) / SEGS), VINE); }
  S.ell(new T(null, path[SEGS]), [0.011, 0.011, 0.011], VINE);
  // 軟刺：左右交錯，有幾根朝著鏡頭
  for (let i = 1; i < SEGS * 2 - 1; i++) { const s = (i + 0.5) / (SEGS * 2), j = Math.min(SEGS - 1, Math.floor(s * SEGS)), u = s * SEGS - j, a = path[j], b = path[j + 1], p = [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)]; if (hid(p)) continue;
    const th = dirs[j][0], side = i % 2 ? 1 : -1, zz = i % 5 === 2 ? 0.85 : i % 3 === 0 ? -0.3 : 0.2, q = 1 / Math.hypot(1, zz), n = [Math.cos(th) * side * q, Math.sin(th) * side * q, zz * q], r = rad(s), ln = mix(0.034, 0.02, s) * (0.85 + 0.3 * n3(i * 3.7, 2, 5)) * mix(0.7, 1, g);
    S.group(0); S.cone([p[0] + n[0] * r * 0.5, p[1] + n[1] * r * 0.5, p[2] + n[2] * r * 0.5], [p[0] + n[0] * (r + ln), p[1] + n[1] * (r + ln), p[2] + n[2] * (r + ln)], 0.0078, 0.002, SPINE); }

  // ---- 花萼：背後一小團綠的，五片尖尖的萼片
  S.group(0.01); S.ell(Hd.at([0, 0, -0.035 * g]), [0.05 * g, 0.05 * g, 0.03 * g], CALYX);
  // ---- 花瓣：外圈 8 片、內圈 6 片。每一片從根部往外翻（tilt 越大越往前合）
  const ring = (n, off, rb, hl, w, z, t0, t1, base) => { for (let i = 0; i < n; i++) { const id = base + i, o = clamp(open(id)), tilt = mix(t1, t0, o) + Math.sin(fl * 2 + id * 1.7) * 3.2 * o, F = Hd.at([0, 0, z * g], 0, 0, off + i * 360 / n).at([0, rb * g * mix(0.72, 1, o), 0], tilt, 0, 0); S.group(0); S.ell(F.at([0, hl * g, 0]), [w * g * mix(0.82, 1, o), hl * g, 0.012 * g], PETAL); } };
  ring(8, 22.5, 0.068, 0.072, 0.064, 0, 9, 80, 0); ring(6, 30, 0.034, 0.06, 0.052, 0.022, 26, 86, 8);
  // ---- 花心、眼睛
  S.group(0); S.ell(Hd.at([0, 0, 0.036 * g]), [0.06 * g, 0.06 * g, 0.03 * g], HEART);
  S.eyes = []; if (P.eye !== undefined) for (const s of [1, -1]) { const c = Hd.at([s * 0.088 * g, -0.006 * g, 0.058 * g]); S.group(0); S.ell(c, [0.027 * g, 0.027 * g * Math.max(0.1, P.eye), 0.017 * g], EYE); S.eyes.push(c.p([0, 0, 0.017 * g])); }
  S.head = Hd; S.tip = path[SEGS]; S.path = path; return S;
}
module.exports = { body, shelf, SOIL };
