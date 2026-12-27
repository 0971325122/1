'use strict';
/*
 * 吸血鬼的立體上半身（只在製作時用）。照對戰中的樣子：蒼白的臉、往後梳的黑色短髮（前額一個美人尖）、尖耳朵、暗紅內襯的黑色高領披風、白領巾和一顆紅寶石。
 * 單位：公尺。坐在長桌盡頭，面向鏡頭（+z）；右手（畫面左邊）舉杯，左手搭在桌上。
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, knee, n3, fbm, tex, smooth, mix, clamp } = E;
const D2R = Math.PI / 180, ell = (x, y, z, cx, cy, cz, a, b, c) => { const X = (x - cx) / a, Y = (y - cy) / b, Z = (z - cz) / c, k = Math.sqrt(X * X + Y * Y + Z * Z), u = X / a, v = Y / b, w = Z / c, k1 = Math.sqrt(u * u + v * v + w * w); return k1 < 1e-9 ? -Math.min(a, b, c) : k * (k - 1) / k1; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, seg = (x, y, z, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(ra, rb, t); };

// 臉：額頭、顴骨、眉骨、鼻子、下巴抹在一起，眼窩往裡凹
function face(x, y, z) {
  const X = Math.abs(x); let d = ell(x, y, z, 0, 0.035, -0.012, 0.079, 0.1, 0.098); d = smin(d, ell(x, y, z, 0, -0.05, 0.022, 0.058, 0.072, 0.07), 0.035); d = smin(d, ell(x, y, z, 0, -0.113, 0.062, 0.02, 0.017, 0.02), 0.03);
  d = smin(d, ell(X, y, z, 0.045, -0.018, 0.056, 0.024, 0.014, 0.027), 0.022); d = smin(d, ell(X, y, z, 0.028, 0.034, 0.08, 0.03, 0.009, 0.012), 0.016);
  d = -smin(-d, ell(X, y, z, 0.031, 0.011, 0.098, 0.021, 0.0115, 0.018), 0.012); d = -smin(-d, ell(X, y, z, 0.05, -0.062, 0.062, 0.014, 0.028, 0.014), 0.024);
  d = smin(d, seg(x, y, z, [0, 0.026, 0.088], [0, -0.028, 0.113], 0.0068, 0.0092), 0.012); d = smin(d, ell(X, y, z, 0.011, -0.031, 0.094, 0.0075, 0.0065, 0.009), 0.008);
  d = smin(d, ell(x, y, z, 0, -0.063, 0.082, 0.021, 0.0052, 0.01), 0.007); d = smin(d, ell(x, y, z, 0, -0.077, 0.079, 0.016, 0.006, 0.01), 0.007); return d;
}
// 頭髮的邊：中間一個尖，兩邊往上退，到鬢角再下來
const hairline = (X) => 0.074 - 0.0 + (X < 0.034 ? 0.022 * Math.sin(X / 0.034 * Math.PI / 2) : 0.022 - 2.1 * (X - 0.034) * (X - 0.034) * 12);
function hair(x, y, z) { const X = Math.abs(x); let d = ell(x, y, z, 0, 0.045, -0.02, 0.0845, 0.107, 0.106); d = smin(d, ell(x, y, z, 0, -0.02, -0.055, 0.074, 0.075, 0.062), 0.03); const cut = z > 0.028 ? hairline(X) - y : Math.min(hairline(X) - y, 0.0) + 0, back = mix(-0.06, hairline(X), smooth(-0.004, 0.03, z)) - y; return Math.max(d, Math.min(cut + 1, back)); }

/*
 * P = { breath, lean, head { pitch, yaw, roll }, hand 右手（握杯腳的地方）, wrist { ax, ay, az }, left 左手, open 右手張開 0～1, eye 0～1, lid 眼皮 }
 */
module.exports = function body(P) {
  const S = new Scene(), br = P.breath || 0, eye = P.eye === undefined ? 1 : P.eye;
  const SKIN = S.mat({ a: 0.86, s: 0.1, p: 10, snow: 0, b: 0.0 }), HAND = S.mat({ a: 0.72, s: 0.08, p: 10, snow: 0 }), COAT = S.mat({ a: 0.12, s: 0.16, p: 9, snow: 0, b: 0.006, tex: (x, y, z) => { const g = n3(x * 14, y * 9, z * 14); tex(g, 0.9 + g * 0.2); } });
  const HAIR = S.mat({ a: 0.075, s: 0.8, p: 14, snow: 0, b: 0.004, tex: (x, y, z) => { const a = Math.atan2(x, y - 0.03) * 11, g = Math.sin(a * 2.2 + n3(x * 20, y * 8, z * 8) * 2) * 0.6 + n3(x * 150, 2, z * 6) * 0.6; tex(g, 0.8 + g * 0.4); } });
  const LINEN = S.mat({ a: 0.74, snow: 0, b: 0.006, tex: (x, y, z) => { const g = Math.sin(x * 190 + Math.sin(y * 60) * 1.4); tex(g, 0.86 + g * 0.16); } }), GEM = S.mat({ a: 0.2, s: 0.6, p: 12, snow: 0, tex: () => tex(0, 1, 0.62) }), SILVER = S.mat({ a: 0.4, s: 0.7, p: 14, snow: 0 });
  // 臉上的顏色：眉毛、眼睛、嘴。眼睛是代表色
  const FACE = S.mat({ a: 0.86, s: 0.08, p: 10, snow: 0, b: 0.0, tex: (x, y, z) => {
    const X = Math.abs(x); let a = 1, e = 0; if (z > 0.03) {
      const by = 0.0285 + (X - 0.012) * 0.3 - Math.max(0, X - 0.044) * 0.95; if (X > 0.009 && X < 0.057 && Math.abs(y - by) < 0.0058 - Math.max(0, X - 0.03) * 0.13) a = 0.09;
      const ex = (X - 0.0315) / 0.0145, ey = (y - 0.0095 - ex * 0.0018) / (0.0066 * (P.lid === undefined ? 1 : P.lid)), q = ex * ex + ey * ey; if (q < 1) { a = 0.55; if (Math.abs(ex + (x > 0 ? 0.1 : -0.1) * 0) < 0.52) { e = 0.74 * eye; } if (ey > 0.55) { a = 0.1; e *= 0.45; } } else if (q < 2.1) a = 0.38; else if (q < 5 && y < 0.012) a = 0.74;
      const mx = X / 0.024, my = -0.0695 + (P.smile || 0) * mx * mx * 0.006; if (mx < 1 && Math.abs(y - my) < 0.0024) a = 0.13; else if (mx < 0.85 && Math.abs(y - my) < 0.0068) a = 0.66;
    } tex(0, a, e); } });
  const base = new T(null, [0, 1.265 + br * 0.006, -0.12]).at([0, 0, 0], P.lean || 0, 0, 0), chest = base.at([0, -0.2, 0]);

  // ---- 上身：西裝、翻領、領巾、紅寶石
  S.group(0.05); S.ell(chest.at([0, 0.06, 0]), [0.185 + br * 0.003, 0.2, 0.118 + br * 0.006], COAT); S.ell(chest.at([0, -0.24, 0.0]), [0.165, 0.34, 0.11], COAT); S.cone(chest.p([-0.12, -0.5, 0.05]), chest.p([0.12, -0.5, 0.05]), 0.12, 0.12, COAT);
  for (const s of [1, -1]) S.ell(base.at([s * 0.175, -0.035, 0], 0, 0, s * -12), [0.075, 0.062, 0.075], COAT);
  S.group(0.0); for (const s of [1, -1]) { S.box(chest.at([s * 0.062, 0.045, 0.108], -8, s * 26, s * 17), [0.032, 0.125, 0.008], 0.006, COAT); S.box(chest.at([s * 0.088, 0.115, 0.1], -10, s * 34, s * -28), [0.04, 0.022, 0.008], 0.006, COAT); }
  S.box(chest.at([0, 0.02, 0.098], -5, 0, 0), [0.04, 0.17, 0.02], 0.012, S.mat({ a: 0.2, s: 0.1, p: 8, snow: 0 })); for (let i = 0; i < 4; i++) S.ell(chest.at([0, -0.02 - i * 0.055, 0.121 - i * 0.001]), [0.006, 0.006, 0.005], SILVER);
  S.group(0.012); for (let i = 0; i < 3; i++) S.ell(base.at([0, 0.018 - i * 0.038, 0.098 + i * 0.012], 12, 0, 0), [0.042 + i * 0.006, 0.028, 0.022], LINEN); S.cone(base.p([-0.04, 0.05, 0.05]), base.p([0.04, 0.05, 0.05]), 0.03, 0.03, LINEN);
  S.group(0); S.ell(base.at([0, 0.024, 0.13]), [0.0135, 0.016, 0.01], GEM); S.ell(base.at([0, 0.024, 0.122]), [0.019, 0.021, 0.01], SILVER);

  // ---- 披風：從肩上往下，前面敞開；裡面是暗紅的（代表色，量到的亮度再決定多紅）
  const capeR = (y, an) => { const d = -y; return 0.1 + 0.145 * smooth(-0.015, 0.075, d) + 0.055 * smooth(0.08, 0.5, d) + (Math.sin(an * 9 + 0.7) * 0.6 + Math.sin(an * 15 + 2) * 0.4) * 0.011 * smooth(0.06, 0.3, d); };
  const CAPE = S.mat({ a: 0.1, s: 0.2, p: 7, snow: 0, b: 0.006, tex: (x, y, z) => { const an = Math.atan2(x, z / 0.72), r = Math.hypot(x, z / 0.72), inn = r < capeR(y, an) - 0.001; tex(n3(x * 16, y * 16, z * 16), inn ? 1.5 + 1.1 * (Math.sin(an * 9 + 0.7) * 0.6 + Math.sin(an * 21 + 2) * 0.4) : 0.9, inn && Math.abs(an) < (46 + 26 * smooth(0, -0.3, y)) * D2R + 0.06 ? 0.42 : 0); } });
  S.sdf(base, (x, y, z) => { const an = Math.atan2(x, z / 0.72), r = Math.hypot(x, z / 0.72), d = Math.abs(r - capeR(y, an)) * 0.72 - 0.006, o = (46 + 26 * smooth(0, -0.3, y)) * D2R; return Math.max(d, (o - Math.abs(an)) * Math.max(0.05, r) * 0.8, y - 0.03, -0.8 - y); }, 0.92, CAPE, 0.62);
  // 高領：從鎖骨往外、往上張開，兩個尖角
  const colR = (y) => 0.088 + 0.36 * y + 0.5 * y * y, colTop = (A) => 0.262 - 0.05 * Math.pow(Math.max(0, A - 1.95) / 1.19, 1.2);
  const COLLAR = S.mat({ a: 0.12, s: 0.25, p: 8, snow: 0, b: 0.005, tex: (x, y, z) => { const r = Math.hypot(x, z / 0.9), inn = r < colR(y), an = Math.abs(Math.atan2(x, z / 0.9)), k = clamp(y / 0.262), e = Math.min((an - 0.72 - 1.2 * Math.pow(k, 0.9)) * Math.max(0.05, r) * 0.7, (colTop(an) - y) * 0.9), fold = Math.sin(Math.atan2(x, z) * 19 + y * 6) > 0.9 && y > 0.05; tex(0, inn ? 0.6 + 1.6 * smooth(0.02, 0.25, y) + 0.3 * Math.sin(Math.atan2(x, z) * 19 + y * 6) : 1, inn && (e < 0.0115 || fold && e < 0.034) ? 0.55 : 0); } });      // 內襯只有邊緣和幾道褶是紅的，其他是暗的
  S.sdf(base, (x, y, z) => { const an = Math.abs(Math.atan2(x, z / 0.9)), r = Math.hypot(x, z / 0.9), d = Math.abs(r - colR(y)) * 0.85 - 0.0055, k = clamp(y / 0.262), o = 0.72 + 1.2 * Math.pow(k, 0.9); return Math.max(d, (o - an) * Math.max(0.05, r) * 0.7, (y - colTop(an)) * 0.9, -0.03 - y); }, 0.36, COLLAR, 0.7);
  for (const s of [1, -1]) S.ell(base.at([s * 0.072, 0.0, 0.085]), [0.013, 0.013, 0.008], SILVER);

  // ---- 手臂。右手握杯腳：掌心朝內、手指從前面繞過去
  const arm = (s, h, pole) => { const a = base.p([s * 0.185, -0.045, 0.01]), el = knee(a, h, 0.29, 0.27, pole); S.group(0.03); S.cone(a, el, 0.06, 0.047, COAT); S.cone(el, lerp3(el, h, 0.8), 0.049, 0.037, COAT); S.group(0); S.cone(lerp3(el, h, 0.74), lerp3(el, h, 0.86), 0.041, 0.043, COAT); S.cone(lerp3(el, h, 0.84), lerp3(el, h, 0.93), 0.032, 0.034, LINEN); return el; };
  const w = P.wrist || {}, HF = new T(null, P.hand).at([0, 0, 0], w.ax || 0, w.ay || 0, w.az || 0), op = P.open || 0;
  arm(-1, HF.p([-0.084, -0.034, -0.026]), [-0.85, -0.6, 0.15]);
  // HF 的原點 = 杯腳中間，y 沿著杯腳往上。手掌在杯腳旁邊（畫面左邊），四根手指疊著從前面繞過去，拇指從後面扶著；離杯腳都留了玻璃和手指的厚度，不會互相穿過去
  S.group(0.012); S.ell(HF.at([-0.037, -0.001, -0.002], 0, 0, 8), [0.017, 0.038, 0.024], HAND); S.cone(HF.p([-0.084, -0.034, -0.024]), HF.p([-0.046, -0.012, -0.008]), 0.02, 0.022, HAND);
  S.group(0); for (let j = 0; j < 4; j++) { const y = 0.0285 - j * 0.0195, l = [0.94, 1.04, 1, 0.84][j], out = j === 3 ? 0.35 : 0, b = HF.p([-0.04, y * 0.98, 0.012]), m = HF.p([mix(-0.015, -0.034, op), y + op * (0.006 - j * 0.003), 0.0315 * l + op * 0.012]), n = HF.p([mix(0.0155 + out * 0.008, -0.03, op), y - 0.002 - out * 0.012 + op * (0.02 - j * 0.013), mix(0.026 + out * 0.012, 0.074, op)]), t = HF.p([mix(0.0245 + out * 0.03, -0.034, op), y - 0.005 - out * 0.026 + op * (0.036 - j * 0.02), mix(0.009 + out * 0.03, 0.094, op)]); S.cone(b, m, 0.0082, 0.0076, HAND); S.cone(m, n, 0.0076, 0.0062, HAND); S.cone(n, t, 0.0062, 0.003, HAND); }
  { const b = HF.p([-0.036, 0.014, -0.012]), m = HF.p([mix(-0.012, -0.03, op), 0.03, -0.0245]), t = HF.p([mix(0.016, -0.02, op), 0.0385 + op * 0.02, -0.0225]); S.cone(b, m, 0.0105, 0.0088, HAND); S.cone(m, t, 0.0088, 0.0046, HAND); }
  // 左手搭在桌上：手背朝上，長長的手指往前伸
  const lh = P.left || [0.215, 0.812, 0.36], LF = new T(null, lh).at([0, 0, 0], 0, -14, 0); arm(1, LF.p([0.01, 0.02, -0.06]), [0.8, -0.35, -0.3]);
  S.group(0.012); S.ell(LF.at([0, 0.004, 0], 8), [0.036, 0.015, 0.042], HAND); S.cone(LF.p([0.004, 0.012, -0.05]), LF.p([0, 0.006, -0.01]), 0.021, 0.022, HAND); S.group(0.003);
  for (let j = 0; j < 4; j++) { const x = -0.026 + j * 0.0165, l = [0.052, 0.062, 0.058, 0.044][j], tp = (P.tap || 0) * (j === 1 ? 1 : j === 0 ? 0.4 : 0), k = LF.p([x, 0.018 + tp * 0.012, 0.045 + l * 0.32]), t = LF.p([x * 1.22, -0.012 + tp * 0.02, 0.05 + l]); S.cone(LF.p([x * 0.9, 0.006, 0.03]), k, 0.0098, 0.0088, HAND); S.cone(k, t, 0.0088, 0.005, HAND); }
  S.cone(LF.p([-0.034, 0, 0]), LF.p([-0.052, -0.006, 0.036]), 0.0105, 0.007, HAND);

  // ---- 頭
  const hd = P.head || {}, neck = base.p([0, 0.03, 0.0]), H = base.at([0, 0.222, 0.05], hd.pitch || 0, hd.yaw || 0, hd.roll || 0); S.group(0.02); S.cone(neck, H.p([0, -0.05, -0.02]), 0.05, 0.047, SKIN);
  S.group(0); S.sdf(H, face, 0.17, FACE, 0.85); S.sdf(H, hair, 0.18, HAIR, 0.8);
  S.group(0.01); for (const s of [1, -1]) { S.ell(H.at([s * 0.081, 0.004, -0.006], 0, s * 20, s * -8), [0.009, 0.024, 0.016], SKIN); S.cone(H.p([s * 0.084, 0.014, -0.008]), H.p([s * 0.098, 0.062, -0.022]), 0.0105, 0.0018, SKIN); }
  S.head = H; S.handF = HF; return S;
};
