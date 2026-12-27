'use strict';
/*
 * 福爾圖娜那一幕的兩樣東西（只在製作時用）：一座巨大的時鐘、一架天秤。沒有人（使用者 2026-12-27 指定）。單位：公尺。
 *
 *   時鐘：一片正對鏡頭的浮雕。face(x, y) 回傳每一點多高、多亮，照高度算出斜面再打光（比立體形狀快，羅馬數字也利落）。圓心是 (0, 0)、往上 +y。
 *         外框（繩紋）→ 分鐘刻度 → 羅馬數字 → 內圈 → 中間挖空，看得到後面五個互相咬著的齒輪 → 三根指針一根比一根靠前（HANDS 的 z）
 *         齒輪：同一條節線速度，相鄰的一個齒對另一個的齒縫（GEARS 的 ph 是算出來的）。一輪轉 4 個齒，每個齒輪的輻條數 = 齒數 ÷ 4，所以剛好接得起來
 *   天秤：scale({ th 橫樑轉幾度（正的 = 金幣那邊往下）}) 回傳 Scene。橫樑穿過中柱頂上的叉架（前後兩支、中間留空），秤盤永遠在橫樑尾端正下方，鍊子長度不變。
 * 每個形狀都標了是哪個部位（part），away() 可以量離一點多遠，拿來檢查有沒有互相穿過去。
 */
const E = require('./engine.js'), { Scene, T, add3, norm3, n3, fbm, tex, smooth, mix, clamp } = E, TAU = Math.PI * 2;

// ================================================================ 時鐘
const R = { out: 1.92, bez: 1.7, min: 1.6, num: 1.41, inn: 1.22, hole: 1.12 };
// 羅馬數字：每個字母幾筆 [x0, y0, x1, y1, 半寬]，y −0.5～0.5
const GL = { I: [0.3, [[0, -0.5, 0, 0.5, 0.062], [-0.1, 0.475, 0.1, 0.475, 0.026], [-0.1, -0.475, 0.1, -0.475, 0.026]]], V: [0.68, [[-0.24, 0.5, 0, -0.5, 0.066], [0.24, 0.5, 0.01, -0.47, 0.03], [-0.34, 0.475, -0.14, 0.475, 0.026], [0.15, 0.475, 0.33, 0.475, 0.026]]], X: [0.72, [[-0.25, 0.5, 0.25, -0.5, 0.066], [0.25, 0.5, -0.25, -0.5, 0.03], [-0.35, 0.475, -0.15, 0.475, 0.026], [0.16, 0.475, 0.34, 0.475, 0.026], [-0.34, -0.475, -0.16, -0.475, 0.026], [0.15, -0.475, 0.35, -0.475, 0.026]]] };
const NUM = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].map((s) => { const w = [...s].reduce((v, c) => v + GL[c][0], 0); let x = -w / 2; const out = []; for (const c of s) { const g = GL[c]; for (const [a, b, d, e, h] of g[1]) out.push([x + g[0] / 2 + a, b, x + g[0] / 2 + d, e, h]); x += g[0]; } return out; });
const NH = 0.335;      // 字高
function numeral(i, u, v) { let d = 9; u /= NH; v /= NH; for (const [a, b, c, e, h] of NUM[i]) { const x = c - a, y = e - b, k = clamp(((u - a) * x + (v - b) * y) / (x * x + y * y)); d = Math.min(d, Math.hypot(u - a - x * k, v - b - y * k) - h); } return d * NH; }
const F = { h: 0, a: 0, hole: false, gold: 0 };
function face(x, y) {
  const r = Math.hypot(x, y), a = Math.atan2(x, y); F.h = 0; F.a = 0; F.hole = false; F.gold = 0; if (r > R.out) return F;
  if (r > R.bez) { const u = (r - R.bez) / (R.out - R.bez), rope = Math.sin(a * 90 + u * 9); F.h = 0.1 * Math.sin(u * Math.PI) ** 0.6 + (u > 0.3 && u < 0.72 ? 0.014 * rope * Math.sin((u - 0.3) / 0.42 * Math.PI) : 0) - (Math.abs(u - 0.26) < 0.035 || Math.abs(u - 0.76) < 0.035 ? 0.02 : 0); F.a = 0.82 + (n3(x * 9, y * 9, 1) - 0.5) * 0.3; F.gold = u > 0.8 && u < 0.9 ? 1 : 0; return F; }
  if (r < R.hole) {                                        // 中間：四根彎彎的橋臂架著軸心
    const q = Math.abs((((a + TAU / 8 + 0.16 * Math.sin(r * 5.2)) % (TAU / 4)) + TAU / 4) % (TAU / 4) - TAU / 8) * r, w = 0.024 + 0.02 * Math.pow(Math.abs(Math.sin(r * 5.6)), 3), hub = r - 0.17, e = Math.max(q - w, 0.1 - r); const d = Math.min(e, hub); if (d > 0) { F.hole = true; return F; } F.h = -0.045 + 0.028 * smooth(0, 0.022, -d) + (r < 0.13 ? 0.012 * Math.cos(r * 90) : 0); F.a = 0.66; return F; }
  if (r < R.inn) { const u = (r - R.hole) / (R.inn - R.hole), leaf = Math.abs(Math.sin(a * 36)); F.h = 0.05 * Math.sin(u * Math.PI) ** 0.7 + (u > 0.25 && u < 0.75 ? 0.012 * leaf : 0); F.a = 0.7; return F; }
  // 石頭的鐘面：斑駁、幾條細裂紋
  const g = fbm(x * 3 + 4, y * 3, 2), cr = Math.pow(1 - Math.abs(n3(x * 2.3 + 8, y * 2.3, 5) - 0.5) * 2, 40); F.a = 0.34 + (g - 0.5) * 0.16 - cr * 0.16; F.h = -cr * 0.006;
  if (Math.abs(r - R.min) < 0.006 || Math.abs(r - 1.685) < 0.006) { F.a = 0.66; F.h += 0.004; }
  if (r > R.min + 0.012 && r < 1.675) { const k = a / (TAU / 60), i = Math.round(k), d = Math.abs(k - i) * TAU / 60 * r, big = i % 5 === 0; if (d < (big ? 0.017 : 0.0062)) { F.a = big ? 1.05 : 0.78; F.h += 0.008; } }
  else if (r < R.min) { const i = ((Math.round(a / (TAU / 12)) % 12) + 12) % 12, b = i * TAU / 12, c = Math.cos(b), s = Math.sin(b), d = numeral(i, x * c - y * s, x * s + y * c - R.num); if (d < 0.004) { const k = smooth(0.004, -0.007, d); F.h += 0.024 * k; F.a = mix(F.a * 0.5, 1.22, k); } else if (d < 0.02) F.a *= 0.62; }
  return F;
}
// ---- 齒輪：[圓心 x, y, 齒數]；模數 M。相鄰的一個一個接上去：[接誰, 往哪個方向（度）, 齒數]
const M = 0.025, STEP = 4, GEARS = [{ x: -0.52, y: 0.34, z: 40, ph: 0.05, dir: 1 }];
for (const [from, deg, z] of [[0, 8, 24], [1, -50, 32], [0, -95, 16], [3, -25, 32]]) { const g = GEARS[from], al = deg * Math.PI / 180, D = (g.z + z) * M / 2, s = (g.ph - al) * g.z * M / 2, r = z * M / 2; GEARS.push({ x: g.x + Math.cos(al) * D, y: g.y + Math.sin(al) * D, z, ph: al + Math.PI - (s + Math.PI * M / 2) / r, dir: -g.dir }); }
const edge = (g, an, t) => { const c = Math.cos(g.z * (an - g.ph - g.dir * t * STEP * TAU / g.z)); return g.z * M / 2 + M * Math.max(-1.18, Math.min(0.92, c * 1.8 - 0.34)); };      // 齒的外緣（t = 一輪的幾分之幾）；留一點點間隙
const G = { h: -9, a: 0 };
function gears(x, y, t) {
  G.h = -9; G.a = 0; for (const g of GEARS) { const dx = x - g.x, dy = y - g.y, r = Math.hypot(dx, dy), P = g.z * M / 2; if (r > P + M) continue; const an = Math.atan2(dy, dx), e = edge(g, an, t); if (r > e) continue;
    const n = g.z / 4, w = an - g.ph - g.dir * t * STEP * TAU / g.z, k = w / (TAU / n), sp = Math.abs(k - Math.round(k)) * TAU / n * r, inner = P - 0.075, hub = 0.055 + P * 0.1; let d = Math.min(0.02, e - r); if (r < inner && r > hub) d = Math.max(Math.min(sp < 0.021 ? 0.021 - sp : -1, 0.02), inner - r < 0.004 ? 0.002 : -1, r - hub < 0.004 ? 0.002 : -1); if (d < 0) continue;
    G.h = 0.03 * smooth(0, 0.014, d) + (Math.abs(r - inner - 0.03) < 0.006 ? -0.008 : 0) + (r < hub * 0.45 ? 0.012 : 0); G.a = 0.58; return G; }
  return G;
}
// ---- 指針：u 沿著針、v 左右。回傳離邊多遠（負的 = 在裡面）。z = 離鐘面多高：時針 → 分針 → 秒針，一根比一根靠前
const ring = (u, v, c, r, h) => { const d = Math.hypot(u - c, v); return Math.max(d - r, h - d); };
const HANDS = [
  { L: 0.86, z: 0.055, f: (u, v) => { const V = Math.abs(v), s = clamp((u - 0.56) / 0.3); return Math.min(Math.hypot(u, v) - 0.075, Math.max(V - 0.0165, -u - 0.13, u - 0.44), ring(u, v, 0.49, 0.07, 0.037), u > 0.545 && u < 0.86 ? V - 0.056 * Math.pow(Math.sin(Math.pow(s, 0.62) * Math.PI), 0.9) - 0.002 : 9, Math.hypot(u + 0.14, v) - 0.032); } },
  { L: 1.37, z: 0.09, f: (u, v) => { const V = Math.abs(v), s = clamp((u - 1.02) / 0.35); return Math.min(Math.hypot(u, v) - 0.055, Math.max(V - 0.0125, -u - 0.18, u - 0.93), ring(u, v, 0.965, 0.048, 0.024), u > 1.0 && u < 1.37 ? V - 0.034 * Math.pow(Math.sin(Math.pow(s, 0.6) * Math.PI), 0.9) - 0.0015 : 9, Math.hypot(u + 0.19, v) - 0.026); } },
  { L: 1.5, z: 0.125, f: (u, v) => { const V = Math.abs(v); return Math.min(Math.hypot(u, v) - 0.034, Math.max(V - mix(0.0095, 0.004, clamp(u / 1.5)), -u - 0.155, u - 1.5), ring(u, v, -0.195, 0.045, 0.024)); } }];

// ================================================================ 天秤
const ARM = 0.53, PIV = 0.86, DROP = 0.46, PAN = 0.18, SZ = -0.32;      // 橫樑半長、支點離底座多高、鍊子頂到盤口多高、鍊子掛在盤口多遠的地方、前後在哪裡
const CH = [30, 150, 270].map((d) => [Math.cos(d * Math.PI / 180) * PAN, 0.033, Math.sin(d * Math.PI / 180) * PAN]);      // 三條鍊子掛在盤口的哪裡（兩條在兩側偏前，一條在正後面：都不會從金幣前面經過）
// 中柱一圈一圈的輪廓：高度 → 多粗
function column(y, an) {
  if (y < 0.026) return 0.205; if (y < 0.034) return 0.19; if (y < 0.052) return 0.182 + 0.004 * Math.cos(an * 30); if (y < 0.1) return mix(0.165, 0.062, smooth(0.052, 0.1, y)); if (y < 0.126) return 0.05 + 0.026 * Math.sin((y - 0.1) / 0.026 * Math.PI); if (y < 0.25) return 0.034 + 0.034 * Math.pow(Math.sin((y - 0.126) / 0.124 * Math.PI), 1.2) * (1 + 0.12 * Math.cos(an * 8));
  if (y < 0.272) return 0.036 + 0.016 * Math.sin((y - 0.25) / 0.022 * Math.PI); if (y < 0.455) return 0.031 * (1 + 0.09 * Math.cos(an * 9)); if (y < 0.49) return 0.034 + 0.017 * Math.sin((y - 0.455) / 0.035 * Math.PI); if (y < 0.645) return 0.028 * (1 + 0.09 * Math.cos(an * 9)); if (y < 0.668) return 0.03 + 0.016 * Math.sin((y - 0.645) / 0.023 * Math.PI); return mix(0.03, 0.05, smooth(0.668, 0.712, y));
}
// 秤盤的剖面：一條折線（離中心多遠, 多高）
const DISH = [[0, 0], [0.14, 0], [0.172, 0.018], [0.184, 0.033], [0.19, 0.034]];
const dish = (r, y) => { let d = 9; for (let i = 0; i < 4; i++) { const a = DISH[i], b = DISH[i + 1], x = b[0] - a[0], h = b[1] - a[1], k = clamp(((r - a[0]) * x + (y - a[1]) * h) / (x * x + h * h)); d = Math.min(d, Math.hypot(r - a[0] - x * k, y - a[1] - h * k)); } return d - 0.0048; };
const COIN = { r: 0.1, h: 0.0135, y: 0.019 };      // 平放在盤底中間
function scale(P) {
  const S = new Scene(); let part = ''; const push = S.push.bind(S); S.push = (o) => { o.part = part; return push(o); };
  const worn = (k) => (x, y, z) => { const g = fbm(x * 14, y * 14, z * 14), s = Math.pow(n3(x * 60, y * 20, z * 60), 6); tex(g * 0.6 - s * 0.5, 0.72 + g * k + s * 0.2); };
  const SIL = S.mat({ a: 0.56, s: 0.75, p: 13, b: 0.006, tex: worn(0.5) }), DISHM = S.mat({ a: 0.5, s: 0.9, p: 12, b: 0.004, tex: (x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(x, z), g = n3(x * 20, y * 20, z * 20), l = Math.abs(r - 0.11) < 0.004 || Math.abs(r - 0.13) < 0.003 || (r > 0.113 && r < 0.128 && Math.sin(a * 28) > 0.55); tex(l ? -0.6 : g * 0.3, (0.8 + g * 0.35) * (l ? 0.55 : 1)); } }), STONE = S.mat({ a: 0.34, s: 0.05, p: 6, b: 0.014, tex: (x, y, z) => { const g = fbm(x * 7, y * 7, z * 7); tex(g * 1.3, 0.6 + g * 0.75); } });
  const AU = S.mat({ a: 0.9, s: 0.9, p: 10, b: 0.02, tex: (x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(x, z), star = r - 0.034 - 0.03 * Math.pow(Math.abs(Math.cos(a * 2.5)), 5); const h = r > 0.086 ? 0.5 : star < 0 ? 0.55 : r < 0.08 && r > 0.074 ? 0.25 : 0; tex(h, 1, 0.5); } });
  const O = new T(null, [0, P.y || 0, SZ]), c = Math.cos((P.th || 0) * Math.PI / 180), s = Math.sin((P.th || 0) * Math.PI / 180);
  // 石頭底座、中柱
  part = 'plinth'; S.group(0); S.box(O.at([0, -0.03, 0]), [0.34, 0.03, 0.3], 0.008, STONE); S.box(O.at([0, -0.26, 0]), [0.3, 0.2, 0.26], 0.01, STONE);
  part = 'post'; S.turn(O, 0.001, 0.712, 1, 1, column, SIL, 0.74); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * TAU / 4; S.group(0.01); S.ell(O.at([Math.cos(a) * 0.196, 0.022, Math.sin(a) * 0.196]), [0.03, 0.02, 0.03], SIL); }
  // 叉架：前後兩支往上、頂上接起來，上面一顆寶珠和尖頂；橫樑從兩支中間穿過去
  part = 'yoke'; S.group(0.012); for (const k of [1, -1]) { S.cone(O.p([0, 0.7, k * 0.03]), O.p([0, 0.765, k * 0.046]), 0.013, 0.0115, SIL); S.cone(O.p([0, 0.765, k * 0.046]), O.p([0, 0.91, k * 0.046]), 0.0115, 0.0105, SIL); S.cone(O.p([0, 0.91, k * 0.046]), O.p([0, 0.934, 0]), 0.0105, 0.012, SIL); S.ell(O.at([0, PIV, k * 0.047]), [0.02, 0.02, 0.0115], SIL); }
  S.ell(O.at([0, 0.961, 0]), [0.021, 0.024, 0.021], SIL); S.cone(O.p([0, 0.981, 0]), O.p([0, 1.036, 0]), 0.0085, 0.0015, SIL);
  // 橫樑（跟著轉）：天鵝頸的兩臂、下面一道卷草、中間的圓盤、前面往下的指標
  part = 'beam'; const BB = (v) => O.p([-v[0] * c - v[1] * s, PIV - v[0] * s + v[1] * c, v[2] || 0]);      // v[0] 正的 = 金幣那一邊（畫面左邊），th 正的 = 那一邊往下
  const up = [], ur = []; for (let i = 0; i <= 14; i++) { const t = i / 14; up.push([ARM * t, -0.004 * t + 0.056 * Math.sin(Math.pow(t, 0.74) * Math.PI) - 0.006 * Math.sin(t * TAU)]); ur.push(mix(0.025, 0.0105, Math.pow(t, 0.8))); }
  const lo = [[0.012, -0.022], [0.08, -0.018], [0.15, 0.002], [0.215, 0.032]];
  S.group(0.01); S.ell(new T(null, BB([0, 0, 0])), [0.036, 0.036, 0.024], SIL); for (const k of [1, -1]) { for (let i = 0; i < 14; i++) S.cone(BB([k * up[i][0], up[i][1]]), BB([k * up[i + 1][0], up[i + 1][1]]), ur[i], ur[i + 1], SIL); for (let i = 0; i < 3; i++) S.cone(BB([k * lo[i][0], lo[i][1]]), BB([k * lo[i + 1][0], lo[i + 1][1]]), 0.0085, 0.0075, SIL); S.ell(new T(null, BB([k * 0.25, 0.052])), [0.021, 0.021, 0.015], SIL); S.ell(new T(null, BB([k * ARM, -0.004])), [0.015, 0.015, 0.012], SIL); S.ell(new T(null, BB([k * 0.15, 0.002])), [0.0125, 0.0125, 0.011], SIL); }
  part = 'needle'; S.group(0.004); S.cone(BB([0, 0, -0.055]), BB([0, 0, 0.07]), 0.0075, 0.0075, SIL); S.ell(new T(null, BB([0, 0, 0.07])), [0.016, 0.016, 0.007], SIL); S.cone(BB([0, -0.01, 0.071]), BB([0, -0.165, 0.071]), 0.0055, 0.0015, SIL);
  // 兩個秤盤：永遠在橫樑尾端的正下方。k = 1 是金幣那邊（畫面左邊）
  S.pans = []; for (const k of [1, -1]) { const e = BB([k * ARM, -0.004]), top = add3(e, [0, -0.03, 0]), C = new T(null, add3(top, [0, -DROP - 0.033, 0])); part = 'hook'; S.group(0.003); S.cone(add3(e, [0, -0.012, 0]), top, 0.0042, 0.0042, SIL);
    part = 'pan'; S.group(0); S.sdf(C, (x, y, z) => dish(Math.hypot(x, z), y), 0.2, DISHM, 0.95); S.group(0.008); S.ell(C.at([0, -0.012, 0]), [0.022, 0.012, 0.022], SIL);
    const chain = [[add3(e, [0, -0.012, 0]), top], ...CH.map((v) => [top, C.p(v)])]; S.pans.push({ top, C, chain, coin: k === 1 }); if (k === 1) { part = 'coin'; S.group(0); S.coin = S.sdf(C.at([0, COIN.y, 0]), (x, y, z) => { const r = Math.hypot(x, z), a = r - COIN.r, b = Math.abs(y) - COIN.h, A = Math.max(a, 0), D = Math.max(b, 0); return Math.sqrt(A * A + D * D) + Math.min(0, Math.max(a, b)); }, 0.105, AU, 0.95); } }
  return S;
}
// 量一個形狀離一點多遠（引擎沒有開放，只抄這裡用得到的幾種），檢查穿模用
function away(q, X, Y, Z) {
  const dx = X - q.cx, dy = Y - q.cy, dz = Z - q.cz, x = q.r0 * dx + q.r1 * dy + q.r2 * dz, y = q.r3 * dx + q.r4 * dy + q.r5 * dz, z = q.r6 * dx + q.r7 * dy + q.r8 * dz;
  if (q.t === 0) { const h = clamp((y + q.x) / (2 * q.x)); return Math.hypot(x, y - (h * 2 - 1) * q.x, z) - (q.y + (q.z - q.y) * h); }
  if (q.t === 1) { const a = x / q.x, b = y / q.y, c = z / q.z, k = Math.hypot(a, b, c), k1 = Math.hypot(a / q.x, b / q.y, c / q.z); return k1 < 1e-9 ? -Math.min(q.x, q.y, q.z) : k * (k - 1) / k1; }
  if (q.t === 5) return q.fn(x, y, z); if (q.t === 4) { const r = Math.hypot(x / q.x, z / q.w), yy = Math.min(q.z, Math.max(q.y, y)); return Math.max(r - q.fn(yy, Math.atan2(x, z)), q.y - y, y - q.z); }
  const a = Math.abs(x) - q.x, b = Math.abs(y) - q.y, c = Math.abs(z) - q.z; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c)) - q.w;
}
module.exports = { R, face, gears, GEARS, edge, HANDS, scale, away, SZ, PIV, ARM, DROP };
