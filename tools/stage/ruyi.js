'use strict';
/*
 * 選角動畫：如意（淡藍白）——高山流水，伯牙絕弦
 *   登場 48 格：夜裡，遠山和一片不動的水。看不見的琴上，七根弦由遠到近一根一根亮起來，每響一聲水面就盪開一圈；光從胸口的位置往外聚，聚成一個人形
 *   停留 32 格（頭尾接得起來）：人浮在水面上，很慢地呼吸；一顆寶珠繞著他走一圈；水紋一圈一圈往外，輪到的那根弦輕輕顫一下；水裡有他的倒影
 *   出戰 16 格：手按上弦，七根弦從外往內一根一根崩斷、往兩邊捲開，胸口裂出光；第 8 格整個人碎開，化成七道流光往外飛，收黑
 * 人形和對戰裡一樣是一整塊白：沒有五官、衣服、線條、明暗，只有邊緣的柔光。所以不用立體模型，用一節一節的膠囊算輪廓（融在一起）。
 * 代表色只給弦、寶珠的邊、裂縫和流光。
 */
const E = require('./engine.js'), { glow, finish, fadeIn, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng } = E;
const RAMP = ['#04060b', '#090d15', '#101622', '#182030', '#222c3f', '#2f3b51', '#415069', '#586984', '#7888a2', '#9fadc2', '#cbd5e3', '#ffffff'], KEY = ['#27425f', '#4d7cb4', '#8ab8ee', '#c6e0fb', '#f5fbff'];
const SEG = { in: 48, stay: 32, out: 16 }, TAU = Math.PI * 2, CX = 320, SEA = 282, HIT = 8;      // SEA：水面和岸的交界

// ================================================================ 景：遠山三層、霧、水
const memo = {}; const once = (k, f) => memo[k] || (memo[k] = f());
const ridge = (x, a, b, s) => a - b * fbm(x / 120 + s, s * 1.7, 1) - b * 0.35 * fbm(x / 34 + s * 3, 2, s) - (b * 0.9) * Math.exp(-Math.pow((x - (150 + s * 130)) / 90, 2));
const scene = () => once('bg', () => {
  const L = new Float32Array(N);
  for (let y = 0; y < SEA; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, v = y / SEA; let l = 0.11 + 0.2 * Math.pow(v, 2) + 0.24 * Math.exp(-Math.pow((x - CX) / 210, 2) - Math.pow((y - 180) / 120, 2));      // 人背後的一片微光：襯得出輪廓
    const R = [ridge(x, 236, 92, 0.4), ridge(x, 262, 84, 1.3), ridge(x, 284, 60, 2.5)], T = [0.27, 0.185, 0.11]; for (let i = 0; i < 3; i++) if (y > R[i]) { const fog = Math.exp(-(SEA - y) / 26) * 0.24, up = clamp((y - R[i]) / 70); l = T[i] * (1 - up * 0.35) + fog + (fbm(x / 9, y / 7, i * 5) - 0.5) * 0.03 + 0.05 * Math.exp(-Math.pow((x - CX) / 150, 2)); }
    L[p] = l;
  }
  // 一道橫的霧，壓在山腳
  for (let y = 190; y < SEA; y++) for (let x = 0; x < W; x++) { const f = smooth(0.45, 0.75, fbm(x / 150, y / 22, 9)) * Math.exp(-Math.pow((y - 258) / 22, 2)); L[y * W + x] += f * 0.2; }
  return L;
});

// ================================================================ 人形：膠囊融在一起。單位 = 像素（人站在 CX，y 是畫面的 y）
const sm = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); };
function seg(x, y, a, b, ra, rb) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l > 1e-6 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l) : 0; return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) - mix(ra, rb, t); }
// P = { x, y 整個人移多少, head [x, y], L [[手肘], [手]], R, leg 腿張多開, br 呼吸 }
function bones(P) {
  const y = P.y, b = P.br || 0, s = 124 - b * 1.2, lean = P.lean || 0, B = []; const add = (a, c, ra, rb) => B.push([[a[0] + CX + P.x, a[1] + y], [c[0] + CX + P.x, c[1] + y], ra, rb]);
  add([P.head[0] + lean, P.head[1] - b], [P.head[0] * 0.8 + lean, P.head[1] + 9 - b], 11, 8.6); add([lean * 0.9, 99 - b], [lean * 0.7, 120], 4, 5.4);      // 頭、脖子
  add([-17 + lean * 0.6, s + 1], [17 + lean * 0.6, s + 1], 6.2, 6.2); add([lean * 0.5, 130], [0, 172], 13.5 + b * 0.5, 9); add([-3, 186], [3, 186], 9.6, 9.6);                                                // 肩、胸腹、胯
  for (const [q, d] of [[P.L, -1], [P.R, 1]]) { const sh = [d * 20.5 + lean * 0.6, s + 3]; add(sh, q[0], 5.4, 4.1); add(q[0], q[1], 4.1, 2.5); }
  const g = P.leg === undefined ? 1 : P.leg; for (const d of [-1, 1]) { add([d * 6, 188], [d * (6 + g * 1.6), 228], 7.2, 5); add([d * (6 + g * 1.6), 228], [d * (4.2 + g * 1.8), 273], 5.2, 1.3); }      // 腳尖往下垂：浮著的
  return B;
}
const dist = (B, x, y) => { let d = 99; for (let i = 0; i < B.length; i++) d = i ? sm(d, seg(x, y, B[i][0], B[i][1], B[i][2], B[i][3]), 7) : seg(x, y, B[0][0], B[0][1], B[0][2], B[0][3]); return d; };
// 整張距離圖（只算人附近）
function field(P) { const B = bones(P), D = new Float32Array(N).fill(60), x0 = 190, x1 = 450; for (let y = 24; y < SEA; y++) for (let x = x0; x < x1; x++) D[y * W + x] = dist(B, x + 0.5, y + 0.5); return D; }

// ================================================================ 七根弦：在腰前面，由遠（上、短）到近（下、長）
const STR = Array.from({ length: 7 }, (_, i) => ({ y: 158 + i * 9.5 + i * i * 0.5, x: 112 + i * 9 }));
// k 多亮、vib 抖多大、ph 抖動的相位、cut 從中間斷開幾像素（兩頭往外捲）
function string(out, i, k, vib, ph, cut, D) {
  if (k <= 0) return; const S = STR[i]; for (let x = Math.ceil(CX - S.x); x <= CX + S.x; x++) {
    const u = (x - CX) / S.x, e = Math.abs(x - CX); if (cut > 0 && e < cut) continue; const end = Math.sqrt(Math.max(0, 1 - u * u)); let y = S.y + vib * Math.sin(ph) * Math.cos(u * Math.PI / 2) + vib * 0.4 * Math.sin(ph * 1.7) * Math.sin(u * Math.PI * 2);
    if (cut > 0) { const c = clamp(1 - (e - cut) / 34); y -= c * c * (8 + cut * 0.24) * (i % 2 ? 1 : -1) + Math.sin(e * 0.25 + cut * 0.1) * c * 3; }
    const Y = Math.round(y), p = Y * W + x; if (Y < 0 || Y >= H) continue; const a = k * mix(0.35, 1, end); const on = D && D[p] < 0; out.A[p] = Math.max(out.A[p], on ? 0.34 * a + 0.1 : 0.72 * a); if (on) out.L[p] = mix(out.L[p], 0.5, a); if (a > 0.5 && p + W < N && !on) out.L[p + W] += 0.05 * a;
  }
}

// ================================================================ 動作
const REST = { x: 0, y: 0, head: [0, 84], L: [[-29, 158], [-31, 197]], R: [[29, 158], [31, 197]], leg: 1, br: 0, lean: 0 };
const PLAY = { L: [[-34, 155], [-24, 183]], R: [[34, 155], [24, 183]] };      // 兩手放在弦上
const mv = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mv(v, b[i], k)) : mix(a, b, k));
function poseStay(f) { const a = f / SEG.stay * TAU, b = 0.5 - 0.5 * Math.cos(a), P = JSON.parse(JSON.stringify(REST)); P.br = b * 1.4; P.y = -Math.sin(a) * 2.6; P.L = mv(REST.L, [[-31.5, 157], [-35, 195]], b); P.R = mv(REST.R, [[31.5, 157], [35, 195]], b); P.head[0] = Math.sin(a) * 1.2; P.leg = 1 + b * 0.5; return P; }
function poseIn(f) { const P = poseStay(f - SEG.in), k = smooth(24, 46, f); P.y += (1 - k) * 9; P.L = mv(PLAY.L, P.L, smooth(36, 47, f)); P.R = mv(PLAY.R, P.R, smooth(36, 47, f)); P.head[1] += (1 - smooth(34, 46, f)) * 5; return P; }
function poseOut(f) {
  const P = JSON.parse(JSON.stringify(REST)), k = smooth(0, 3, f), o = smooth(4, 8, f); P.L = mv(mv(REST.L, PLAY.L, k), [[-47, 136], [-76, 122]], o); P.R = mv(mv(REST.R, PLAY.R, k), [[47, 136], [76, 122]], o); P.head = [0, mix(mix(84, 88, k), 78, o)]; P.y = -o * 7; P.leg = 1 + o * 2.4; P.br = o * 2; return P;
}
const snapAt = (i) => 2 + [0, 2, 4, 6, 5, 3, 1].indexOf(i) * 0.86;      // 從外往內崩
// 裂縫：胸口往外七道折線
const CRACKS = once('cr', () => { const r = rng(77), o = []; for (let i = 0; i < 7; i++) { const a = [-1.5, 1.45, -2.6, -0.5, 2.5, 0.55, 3.1][i], n = 7, L = [44, 92, 58, 56, 60, 64, 34][i], q = [[0, 0]]; for (let j = 1; j <= n; j++) { const d = L * j / n, s = (r() - 0.5) * 11; q.push([Math.cos(a) * d - Math.sin(a) * s, Math.sin(a) * d + Math.cos(a) * s]); } o.push(q); } return o; });
const CELLS = once('ce', () => { const r = rng(31), o = []; for (let i = 0; i < 26; i++) { const t = r(), y = 72 + t * 190, x = (r() - 0.5) * (y < 104 ? 26 : y < 200 ? 110 : 34); o.push({ x: CX + x, y, vx: x * 1.5 + (r() - 0.5) * 26, vy: (y - 142) * 0.85 - 16 + (r() - 0.5) * 24 }); } return o; });

// 水面：倒影、微光、水紋。rings = [[多大 0～1, 多亮], …]
function water(out, rings, lit, f32) {
  for (let y = SEA; y < H; y++) { const d = y - SEA, my = Math.round(SEA - 1 - d * 2.5), k = Math.exp(-d / 52); for (let x = 0; x < W; x++) {
    const p = y * W + x, wob = Math.round(Math.sin(y * 0.9 + Math.sin(f32 * TAU) * 1.4) * (0.6 + d * 0.035)); let l = 0.07 + 0.1 * Math.exp(-d / 26); const sx = Math.max(0, Math.min(W - 1, x + wob));
    if (my >= 0) { const q = my * W + sx; l += out.L[q] * 0.42 * k * (0.75 + 0.25 * Math.sin(y * 1.7)); if (out.A[q] > 0.3) out.A[p] = Math.max(out.A[p], out.A[q] * 0.4 * k); } out.L[p] = l + 0.05 * lit * Math.exp(-Math.pow((x - CX) / 70, 2)) * k; } }
  for (const [u, k] of rings) { if (k <= 0) continue; const rx = 14 + u * 190, ry = rx * 0.2; for (let i = 0; i < 900; i++) { const a = i / 900 * TAU, x = Math.round(CX + Math.cos(a) * rx), y = Math.round(SEA + 22 + Math.sin(a) * ry); if (y <= SEA || y >= H || x < 0 || x >= W) continue; const p = y * W + x, v = k * (1 - u) * (0.55 + 0.45 * Math.sin(a)); out.L[p] = Math.min(1, out.L[p] + 0.42 * v); if (y + 1 < H) out.L[p + W] = Math.max(0.02, out.L[p + W] - 0.04 * v); } }
}
function pearl(out, x, y, r, k) { glow(out, x, y, r * 4, 0.24 * k, 0.1 * k); for (let j = -r - 1; j <= r + 1; j++) for (let i = -r - 1; i <= r + 1; i++) { const d = Math.hypot(i, j), p = (Math.round(y) + j) * W + Math.round(x) + i; if (d <= r - 0.6) { out.L[p] = Math.max(out.L[p], k); out.A[p] = 0; } else if (d <= r + 0.5) out.A[p] = Math.max(out.A[p], 0.75 * k); } }

function draw(seg, f) {
  const out = E.frame(), bg = scene(); out.L.set(bg); const P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), D = field(P), t32 = (seg === 'in' ? f - SEG.in : f) / SEG.stay, rings = [];
  const show = seg === 'in' ? smooth(20, 43, f) : 1, burst = seg === 'out' ? f - HIT : -1;
  // ---- 寶珠繞到後面的時候先畫
  const pa = t32 * TAU + 0.6, px = CX + Math.cos(pa) * 74, py = 150 + P.y + Math.sin(pa) * 15, front = Math.sin(pa) >= 0, pk = seg === 'in' ? smooth(40, 46, f) : seg === 'out' ? 1 - smooth(1, 4, f) : 1; if (pk > 0.3 && !front) pearl(out, px, py, 4, pk);
  // ---- 人
  if (show > 0 && burst < 0) for (let y = 24; y < SEA; y++) for (let x = 190; x < 450; x++) {
    const p = y * W + x, d = D[p]; if (d > 46) continue;
    let k = show; if (show < 1) { const r = Math.hypot(x - CX, (y - 142) * 0.72) / 120, n = fbm(x / 13, y / 13, 3) * 0.55; k = clamp((show * 1.75 - r * 0.85 - n) * 4); }      // 從胸口往外聚
    if (d <= 0) { out.L[p] = mix(out.L[p], 1, k); out.M[p] = 255; } else { const g = Math.exp(-d / 5) * 0.6 + Math.exp(-d / 19) * 0.3; out.L[p] = Math.min(1, out.L[p] + g * (show < 1 ? k * 0.6 + show * 0.25 : 1)); }
  }
  // ---- 弦
  for (let i = 0; i < 7; i++) {
    if (seg === 'in') { const t0 = 3 + i * 4.2, a = f - t0; if (a >= 0) { string(out, i, mix(1, 0.62, smooth(0, 8, a)), 5.2 * Math.exp(-a / 3.2), a * 2.6 + i, 0, show > 0.5 ? D : null); rings.push([clamp(a / 15), a < 15 ? 1.1 : 0]); } }
    else if (seg === 'stay') { const a = (f - i * 4 - 2 + 64) % 32; string(out, [3, 0, 5, 1, 6, 2, 4][i], 0.62 + 0.38 * Math.exp(-a / 3), 2.6 * Math.exp(-a / 3.2), a * 2.6, 0, D); }
    else { const a = f - snapAt(i), ten = Math.max(0, 1 - Math.abs(a) / 2.2); if (a < 0) string(out, i, 0.7 + 0.3 * ten, 1.6 * ten, f * 2.9 + i, 0, D); else if (a < 4) string(out, i, clamp(1.1 - a / 4), 0, 0, 10 + a * 30, burst < 0 ? D : null); if (a >= 0) rings.push([clamp(a / 9), 1]); }
  }
  if (seg === 'stay') for (const q of [0, 0.5]) { const u = (f / 32 + q) % 1; rings.push([u, 0.75 * smooth(0, 0.12, u)]); } else if (seg === 'in' && f > 34) for (const q of [0, 0.5]) { const u = ((f - 48) / 32 + q + 8) % 1; rings.push([u, 0.75 * smooth(0, 0.12, u) * smooth(34, 47, f)]); } else if (seg === 'out') for (const q of [0, 0.5]) { const u = (f / 32 + q) % 1; rings.push([u, 0.75 * smooth(0, 0.12, u) * (1 - smooth(0, 5, f))]); }
  if (pk > 0.3 && front) pearl(out, px, py, 4, pk);
  // ---- 出戰：裂縫 → 碎開 → 流光
  if (seg === 'out') {
    const ck = smooth(2.5, 7.5, f), ox = CX, oy = 142 + P.y; if (burst < 0 && ck > 0) for (let i = 0; i < 7; i++) { const q = CRACKS[i], n = q.length - 1, to = clamp(ck * 1.5 - i * 0.07) * n; for (let j = 0; j < n; j++) { const m = Math.min(1, to - j); if (m <= 0) break; for (let s = 0; s <= 1; s += 0.03) { if (s > m) break; const x = Math.round(ox + mix(q[j][0], q[j + 1][0], s)), y = Math.round(oy + mix(q[j][1], q[j + 1][1], s)), w = f >= 6 ? 1 : 0; for (let a = -w; a <= w; a++) { const p = y * W + x + a; if (D[p] < 0) { out.L[p] = 0.3; out.A[p] = a ? 0.3 : 0.55; } } } } }
    if (burst >= 0 && burst < 6) {
      glow(out, CX, 142, 170, [0.42, 0.3, 0.18, 0.1, 0.05, 0][burst], 0);
      const go = [0.16, 0.5, 0.86, 1.15, 1.4, 1.6][burst], th = [0.7, 1.9, 3.6, 5.4, 7.2, 9][burst]; for (const c of CELLS) { const mx = c.vx * go, my = c.vy * go, x0 = Math.max(0, Math.floor(c.x + mx - 46)), x1 = Math.min(W - 1, Math.ceil(c.x + mx + 46)), y0 = Math.max(0, Math.floor(c.y + P.y + my - 46)), y1 = Math.min(SEA - 1, Math.ceil(c.y + P.y + my + 46)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const sx = Math.round(x - mx), sy = Math.round(y - my); if (sx < 190 || sx >= 450 || sy < 24 || sy >= SEA || D[sy * W + sx] > -th * 0.5) continue; let a = 1e9, b = 1e9; for (const q of CELLS) { const d = Math.hypot(sx - q.x, sy - q.y - P.y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } if (Math.hypot(sx - c.x, sy - c.y - P.y) > a + 1e-6 || b - a < th) continue; const p = y * W + x; out.L[p] = 1; out.A[p] = b - a < th + 1.4 ? 0.5 : 0; } }
    }
    if (burst >= 0) for (let i = 0; i < 7; i++) {      // 七道流光：往外、往上彎出去，飛出畫面
      const d = (i - 3) / 3, T = [d * 210 + Math.sign(d || 0.2) * 40, -70 - 60 * Math.cos(d * 1.4)], u1 = clamp((burst + 1.2) / 4.6), u0 = clamp(u1 - 0.34); for (let s = 0; s <= 240; s++) { const u = mix(u0, u1, s / 240), e = s / 240, x = CX + T[0] * u + Math.sin(u * 3.1) * d * 46, y = 142 + T[1] * u * u * 1.7 + 34 * Math.sin(u * 3.1), w = burst > 3 ? 0 : e > 0.6 ? 1 : 0; for (let a = -w; a <= w; a++) { const X = Math.round(x), Y = Math.round(y) + a; if (X < 0 || X >= W || Y < 0 || Y >= SEA || u1 >= 1) continue; const p = Y * W + X; out.L[p] = Math.max(out.L[p], e); out.A[p] = e > 0.85 ? 0 : 0.35 + 0.4 * e; } } }
  }
  water(out, rings, show * (burst > 2 ? 0 : 1), t32);
  const keep = []; for (let p = 0; p < N; p++) if (out.L[p] >= 0.985) keep.push(p);      // 全白的地方收尾之後還是全白（不留灰點）
  const fade = seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1; finish(out, fade, 0.74); for (const p of keep) out.L[p] = Math.max(out.L[p], fade); return out;
}
module.exports = { id: 'ruyi', RAMP, KEY, SEG, FX: 'dust', draw };
