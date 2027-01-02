/*
 * PIXEL ARENA - 角色「魅影」（V0.43）用到的東西的像素影格：九種武器（短杖一節一節展開）、刀光、刺擊、鞭子、槍口、面具碎片、布片、加護的標記、凝固的血、聚光燈
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d（RGBA） }（用 mikoart.js 的 Pix）。貼到畫面上、存起來重複用的是 masque.js。
 * 動畫全部是一格一格算出來的，不是移動、縮放、淡入淡出同一張圖。配色：黑、暗紅、銀白。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./mikoart.js')); else root.PA.PhantomArt = factory(root.PA.MikoArt); })(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  var Pix = M.Pix, hash = M.hash, TAU = Math.PI * 2, INK = '#0b0a10';
  var S = ['#4a4c5a', '#868a9a', '#c9ccd6', '#eef0f7', '#ffffff'], R = ['#2a0810', '#5a0f1c', '#94182c', '#c82640', '#ff6a78'], K = ['#0c0b11', '#1a1821', '#2c2936', '#45404f'], G = ['#6b4a16', '#a8782a', '#e0ad3c', '#f8dd84', '#fffbe0'], W = ['#5a4038', '#8a6456', '#b48e7c'], P0 = ['#a9a4ae', '#d8d5da', '#f4f2ee', '#ffffff'];
  // 每一種武器：len 從手往前多長、back 手後面多長、寬（往兩邊各幾格）。順序就是 form.no：手斧、錐、手半劍、槍、錘子、大劍、長槍、鞭子（握柄）、鐮刀
  var LEN = [18, 14, 27, 13, 19, 38, 50, 9, 36], BACK = [3, 3, 5, 3, 3, 8, 14, 3, 8], HALF = [7, 3, 5, 5, 6, 7, 5, 3, 14];

  // 平放、往右指的樣子。(x, y) = 手的位置（x 往前、y 往右手邊是正的）
  function flat(no) {
    var H = HALF[no], P = Pix(LEN[no] + BACK[no] + 1, H * 2 + 1), ox = BACK[no], oy = H, i, j;
    function rod(a, b, c, d) { for (i = a; i <= b; i++) { P.set(ox + i, oy, i % 7 === 3 ? (d || S[1]) : c); } }
    function px(x, y, c) { P.set(ox + x, oy + y, c); }
    switch (no) {
      case 0: rod(-3, 15, W[1]); for (i = 0; i < 7; i++) for (j = -1; j <= 6; j++) { var e = 6.4 - Math.abs(i - 3) * 0.5; if (j <= e && !(j < 2 && (i < 1 || i > 5))) px(10 + i, j, j > e - 1.2 ? S[4] : (j > 3 ? S[2] : S[1])); } px(12, -2, S[1]); px(13, -2, S[2]); break;      // 手斧
      case 1: rod(-3, 2, K[2]); px(-3, -1, S[2]); px(-3, 1, S[1]); px(3, -1, S[1]); px(3, 0, S[2]); px(3, 1, S[1]); for (i = 4; i <= 13; i++) { px(i, 0, i > 10 ? S[4] : S[3]); if (i < 8) px(i, 1, S[1]); } break;      // 錐
      case 2: rod(-5, 1, K[2]); px(-5, 0, S[3]); for (j = -4; j <= 4; j++) px(2, j, Math.abs(j) > 3 ? S[3] : S[1]); for (i = 3; i <= 26; i++) { px(i, 0, S[1]); if (i < 25) { px(i, -1, S[4]); px(i, 1, S[2]); } } px(26, 0, S[4]); break;      // 手半劍
      case 3: for (i = -1; i <= 12; i++) { px(i, 0, S[2]); px(i, -1, i > 1 ? S[3] : S[1]); if (i > 1 && i < 9) px(i, 1, W[1]); } for (j = 1; j <= 4; j++) { px(-2 - (j >> 1), j, W[1]); px(-1 - (j >> 1), j, W[0]); } px(1, 2, S[1]); px(2, 2, S[1]); px(12, -1, S[4]); px(0, -2, S[2]); break;      // 決鬥手槍
      case 4: rod(-3, 14, W[1]); for (i = 11; i <= 17; i++) for (j = -5; j <= 5; j++) if (!(Math.abs(j) < 1 && false)) px(i, j, Math.abs(j) > 4 ? S[3] : (i < 13 ? S[2] : (i > 15 ? S[0] : S[1]))); px(18, 0, S[3]); break;      // 錘子
      case 5: rod(-8, 2, K[2]); px(-8, 0, R[3]); px(-8, -1, S[2]); px(-8, 1, S[2]); for (j = -6; j <= 6; j++) { px(3, j, S[2]); if (Math.abs(j) > 4) px(4, j, S[3]); } for (i = 4; i <= 37; i++) { var h = i > 33 ? 37 - i : 3; for (j = -h; j <= h; j++) px(i, j, j === -h ? S[4] : (j === 0 && i < 30 ? R[2] : (j > 1 ? S[1] : S[2]))); } break;      // 大劍：中間一道暗紅的血槽
      case 6: rod(-14, 40, K[3], S[2]); for (i = 38; i <= 49; i++) { var l = i < 42 ? i - 38 : Math.round((49 - i) * 0.55); for (j = -l; j <= l; j++) px(i, j, j < 0 ? S[4] : (j ? S[1] : S[3])); } px(37, -2, R[3]); px(37, 2, R[3]); px(36, -3, R[2]); px(36, 3, R[2]); break;      // 長槍
      case 7: rod(-3, 8, W[1]); px(-3, 0, S[3]); px(8, 0, S[2]); px(8, 1, R[2]); break;      // 鞭子的握柄（鞭身另外畫）
      case 8: rod(-8, 33, K[3], S[1]); for (i = 0; i <= 60; i++) { var a = i / 60 * 1.75, r = 15, cx = 33 - Math.sin(a) * r * 1.05, cy = -13 + (1 - Math.cos(a)) * 0 + 0; cy = -(Math.sin(a * 0.9) * 13); cx = 34 - (1 - Math.cos(a)) * 17; px(Math.round(cx), Math.round(cy), S[4]); if (i < 52) { px(Math.round(cx) - 1, Math.round(cy) + 1, S[2]); px(Math.round(cx) - 1, Math.round(cy), S[3]); if (i < 36) px(Math.round(cx) - 2, Math.round(cy) + 1, S[1]); } } px(33, 0, S[2]); px(33, 1, S[3]); break;      // 鐮刀
    }
    return { P: P, ox: ox, oy: oy };
  }
  function staff() { var P = Pix(16, 5), i; for (i = 3; i < 15; i++) P.set(i, 2, i > 12 ? S[2] : W[1]); P.dot(1.5, 2, 1.1, S[3]); P.set(1, 1, S[4]); return { P: P, ox: 3, oy: 2 }; }
  var FLAT = [];
  /*
   * 拿在手上的樣子：no 哪一種、stage 0 短杖、1 展開到一半（金屬片一節一節往前伸，中間還有縫）、2 完全展開；q 方向 0 ~ 31。回傳的圖裡 (ax, ay) 是手的位置
   */
  function weapon(no, stage, q) {
    var f = stage === 0 ? staff() : (FLAT[no] || (FLAT[no] = flat(no))), src = f.P, a = q / 32 * TAU, c = Math.cos(a), s = Math.sin(a), far = Math.max(src.w - f.ox, f.ox, src.h) + 2, n = far * 2 + 1, P = Pix(n, n), x, y;
    var cut = Math.round((src.w - f.ox) * 0.62);
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - far, dy = y - far, u = Math.round(dx * c + dy * s), v = Math.round(-dx * s + dy * c), sx = u + f.ox, sy = v + f.oy;
      if (stage === 1) { if (u > cut || (u > 2 && ((u + (v & 1)) % 4 === 3))) continue; }
      if (sx < 0 || sy < 0 || sx >= src.w || sy >= src.h) continue; var i = (sy * src.w + sx) * 4; if (!src.d[i + 3]) continue;
      var o = (y * n + x) * 4; P.d[o] = src.d[i]; P.d[o + 1] = src.d[i + 1]; P.d[o + 2] = src.d[i + 2]; P.d[o + 3] = 255;
    }
    P.ink(INK); P.ax = far; P.ay = far; return P;
  }

  // 刀光：從右往左掃過去的一道弧。f 0 ~ 5：前三格弧往前長、最亮的是刀尖；後三格從尾巴開始斷成一片一片黑紅的碎布。R 半徑、half 半個角度、th 多厚
  var ARC = 6;
  function arc(q, f, Rr, half, th, red) {
    var n = Math.ceil(Rr * 2 + 5), P = Pix(n, n), c = (n - 1) / 2, a0 = q / 16 * TAU, x, y, head = f < 3 ? [0.42, 0.8, 1][f] : 1, tail = f < 2 ? 0 : [0.06, 0.3, 0.54, 0.76][f - 2];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy); if (d > Rr + 0.5 || d < Rr - th - 1) continue;
      var da = Math.atan2(dy, dx) - a0; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; if (Math.abs(da) > half) continue;
      var u = (half - da) / (half * 2); if (u > head || u < tail) continue;                  // u：0 = 右邊起點、1 = 左邊終點
      var k = (u - tail) / Math.max(0.05, head - tail), w = th * Math.pow(Math.sin(Math.min(1, k * 0.92 + 0.08) * Math.PI * 0.62), 0.8), g = Rr - d; if (g > w) continue;
      if (f > 2 && hash((x >> 1) + 31, (y >> 1) + f * 7) < (f - 2) * 0.24) continue;
      P.set(x, y, f > 3 ? (g < 1 ? S[1] : (hash(x, y) < 0.5 ? K[2] : R[1])) : (g < 1 ? S[4] : (g < w * 0.4 ? S[3] : (g < w * 0.68 ? (red ? R[3] : S[2]) : (hash(x >> 1, y) < 0.5 ? R[2] : K[2])))));
    }
    return P;
  }
  // 直刺：一道從手上往前射出去的長光。f 0 ~ 4
  var STAB = 5;
  function stab(q, f, L, th) {
    var n = Math.ceil(L * 2 + 5), P = Pix(n, n), c = (n - 1) / 2, a = q / 16 * TAU, ca = Math.cos(a), sa = Math.sin(a), x, y, head = [0.55, 1, 1, 1, 1][f], tail = [0.12, 0.16, 0.4, 0.62, 0.82][f];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, u = (dx * ca + dy * sa) / L, v = Math.abs(-dx * sa + dy * ca); if (u < tail || u > head) continue;
      var w = th * Math.min(1, (head - u) * 5 + 0.12) * (0.55 + 0.45 * (u - tail) / Math.max(0.05, head - tail)); if (v > w) continue; if (f > 2 && hash(x >> 1, (y >> 1) + f) < 0.4) continue;
      P.set(x, y, f > 2 ? (v < 0.8 ? S[1] : R[1]) : (v < 0.9 ? S[4] : (v < w * 0.6 ? S[2] : R[2])));
    }
    return P;
  }
  // 鞭子：握柄甩出去的一條線，前半是大彎，最後啪一聲拉直。f 0 ~ 5
  var LASH = 6;
  function lash(q, f, L) {
    var n = Math.ceil(L * 2 + 9), P = Pix(n, n), c = (n - 1) / 2, a = q / 16 * TAU, ca = Math.cos(a), sa = Math.sin(a), i, ext = [0.45, 0.8, 1, 1, 0.8, 0.5][f], bend = [20, 13, 1.5, -3, -9, -13][f];
    for (i = 0; i <= L * 2; i++) {
      var t = i / (L * 2), u = 8 + t * (L - 8) * ext, v = Math.sin(t * Math.PI * (f < 2 ? 1.15 : 1.6)) * bend * (0.35 + t * 0.65), x = c + ca * u - sa * v, y = c + sa * u + ca * v; if (f > 3 && hash(i >> 2, f) < 0.3) continue;
      P.set(x, y, t > 0.9 && f === 2 ? S[4] : (i % 7 < 2 ? R[3] : R[2])); P.set(x - sa, y + ca, t < 0.75 ? R[1] : R[2]); if (t < 0.4) P.set(x + sa, y - ca, K[2]);
    }
    if (f === 2) { var tx = c + ca * L, ty = c + sa * L; for (i = 0; i < 8; i++) P.line(tx + Math.cos(i / 8 * TAU) * 2, ty + Math.sin(i / 8 * TAU) * 2, tx + Math.cos(i / 8 * TAU) * (i & 1 ? 4 : 6), ty + Math.sin(i / 8 * TAU) * (i & 1 ? 4 : 6), 0, S[4]); }
    return P;
  }
  // 槍口：一朵往前開的火光，接著是黑紅的煙捲成玫瑰的樣子散掉。f 0 ~ 5
  var FLASH = 6;
  function flash(q, f) {
    var n = 45, P = Pix(n, n), c = 22, a = q / 16 * TAU, i, ca = Math.cos(a), sa = Math.sin(a);
    if (f < 2) { for (i = -3; i <= 3; i++) { var b = a + i * 0.3, l = (f ? 9 : 14) - Math.abs(i) * 2.4; P.line(c, c, c + Math.cos(b) * l, c + Math.sin(b) * l, f ? 0 : 0.6, i ? S[3] : S[4]); } P.dot(c, c, 2.4, S[4]); }
    else for (i = 0; i < 46; i++) { var t = i / 46, r = 1 + t * (4 + f * 1.4), th = t * 11 + f * 0.5; if (hash(i, f) < (f - 2) * 0.27) continue; P.set(c + ca * (f * 2.4) + Math.cos(th) * r, c + sa * (f * 2.4) + Math.sin(th) * r - f, i & 1 ? R[2 - (f > 3 ? 1 : 0)] : K[3]); }
    return P;
  }
  // 重砸：地上裂開的一圈，碎石往外跳。f 0 ~ 4
  var QUAKE = 5;
  function quake(f) {
    var n = 49, P = Pix(n, n), c = 24, i, r = [7, 13, 17, 19, 20][f];
    for (i = 0; i < 9; i++) { var a = i / 9 * TAU + 0.3, l = r * (0.7 + hash(i, 5) * 0.5), m = l * 0.55, b = a + (hash(i, 9) - 0.5) * 0.9; if (f > 3 && i & 1) continue; P.line(c + Math.cos(a) * 3, c + Math.sin(a) * 3, c + Math.cos(b) * m, c + Math.sin(b) * m, 0, K[0]); P.line(c + Math.cos(b) * m, c + Math.sin(b) * m, c + Math.cos(a) * l, c + Math.sin(a) * l, 0, K[1]); if (f < 4) P.rect(Math.round(c + Math.cos(a) * (l + 3)), Math.round(c + Math.sin(a) * (l + 3) - [2, 4, 3, 0][f]), 2, 2, S[1]); }
    if (f < 2) P.ring(c, c, r, 1, S[4]); if (f === 1) P.ring(c, c, r - 3, 1, S[2]);
    return P;
  }
  // 面具的碎片：k 哪一塊（0 ~ 5）、f 翻到第幾格（0 ~ 7）；有眼洞的那一塊看得出來是面具
  function shard(k, f) {
    var P = Pix(9, 9), c = 4, a = f / 8 * TAU, w = Math.abs(Math.cos(a)), i, j, sh = [[-3, -3, 3, 1], [-2, -3, 3, 3], [-3, -1, 2, 3], [-2, -2, 3, 2], [-3, -2, 1, 3], [-1, -3, 2, 2]][k % 6];
    for (j = sh[1]; j <= sh[3]; j++) for (i = sh[0]; i <= sh[2]; i++) { if (i + j > 4 || i - j < -4 || (hash(i + 9, j + k * 5) < 0.12 && Math.abs(i) > 1)) continue; if (k === 0 && Math.abs(i) < 2 && j === -1) continue; P.set(c + Math.round(i * (0.3 + 0.7 * w)), c + j, w < 0.35 ? P0[0] : (i + j < -1 ? P0[3] : (i + j > 2 ? P0[0] : P0[2]))); }
    return P.ink(INK);
  }
  // 飄落的黑色碎布：左右翻面。k 0 ~ 3、f 0 ~ 7
  function scrap(k, f) {
    var P = Pix(9, 7), w = [4, 3, 2, 1, 0, 1, 2, 3][f], i, j, lean = f < 4 ? 1 : -1;
    for (j = 0; j < 3 + (k & 1); j++) for (i = -w; i <= w; i++) { if (hash(i + 5, j + k * 3) < 0.14) continue; P.set(4 + i, 1 + j + Math.round(i * 0.3 * lean), f > 4 ? (j ? R[1] : R[2]) : (j ? K[1] : K[3])); }
    return P;
  }
  // 頭上的標記（神明指定的人）：一根金杖、兩片翅膀上下拍。21×19，f 0 ~ 7
  var OMEN = 8;
  function omen(f) {
    var P = Pix(23, 19), c = 11, w = [0, 1, 2, 3, 3, 2, 1, 0][f], i, s;
    for (s = -1; s <= 1; s += 2) for (i = 0; i < 9; i++) { var y = 5 - Math.round(Math.sin(i / 9 * 2) * (4 - w * 1.6)) + (i > 5 ? w : 0); P.set(c + s * (2 + i), y, i > 6 ? G[4] : G[3]); if (i < 8) P.set(c + s * (2 + i), y + 1, G[2]); if (i < 6) P.set(c + s * (2 + i), y + 2, i & 1 ? G[2] : G[1]); if (i < 3) P.set(c + s * (2 + i), y + 3, G[1]); }
    P.rect(c, 2, 1, 14, G[3]); P.dot(c, 2, 1.2, G[4]); for (i = 0; i < 9; i++) { var v = Math.round(Math.sin(i * 0.9 + f * TAU / 8) * 2); P.set(c + v, 6 + i, G[4]); P.set(c - v, 6 + i, R[3]); } P.set(c, 17, G[4]);      // 兩條蛇繞著往上爬
    return P.ink(INK);
  }
  // 得到加護：兩片大翅膀從背後張開，羽毛一根一根散成金粉。f 0 ~ 9
  var WING = 10;
  function wing(f) {
    var P = Pix(75, 45), c = 37, cy = 27, s, i, j, open = Math.min(1, (f + 1) / 4);
    for (s = -1; s <= 1; s += 2) for (i = 0; i < 9; i++) { var a = -0.35 - i * 0.17 * open - (1 - open) * 1.2, l = (14 + i * 2.1 - Math.max(0, i - 6) * 3) * (0.5 + 0.5 * open), x0 = c + s * (3 + i * 0.8), y0 = cy - i * 0.6; if (f > 5 && hash(i, s + 4) < (f - 5) * 0.27) continue; for (j = 0; j < l; j++) { var x = x0 + s * Math.cos(a) * j * 1.1, y = y0 + Math.sin(a) * j + j * j * 0.012; P.set(x, y, j > l - 4 ? G[4] : (i & 1 ? G[2] : G[3])); P.set(x, y + 1, G[1]); } }
    return P;
  }
  // 地上凝固的血：一圈暗紅的血，表面結成硬塊、立起一片一片血晶。r 半徑、f 0 ~ 3 長出來、4 ~ 7 停著（反光走一圈）
  var CLOT = 8;
  function clot(r, f) {
    var n = r * 2 + 19, P = Pix(n, n), c = (n - 1) / 2, x, y, i, open = f < 4 ? (f + 1) / 4 : 1;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy), a = (Math.atan2(dy, dx) / TAU + 1) % 1, w = 2.6 + hash(Math.floor(a * 26), r) * 2.4 + Math.sin(a * 40) * 0.7, g = Math.abs(d - r); if (g > w || a > open) continue;
      P.set(x, y, g > w - 1 ? R[0] : (g > w - 2 ? R[1] : (hash(x >> 1, y >> 1) < 0.24 ? R[3] : R[2])));
      if (f > 3 && g < 1.2 && Math.floor(a * 16) === ((f - 4) * 4 + 1) % 16) P.set(x, y, R[4]);
    }
    for (i = 0; i < 14; i++) { var b = i / 14 * TAU + 0.2; if (i / 14 > open) continue; var h = 3 + Math.floor(hash(i, 3) * 4), bx = Math.round(c + Math.cos(b) * r), by = Math.round(c + Math.sin(b) * r); for (var j = 0; j < h; j++) { P.set(bx, by - j, j > h - 2 ? R[4] : R[3]); if (j < h - 1) P.set(bx + 1, by - j, R[1]); } }
    return P;
  }
  // 環繞的殘影拖著的弧：黑紅兩色，頭粗尾細。q 16 方向、R 半徑
  function streak(q, r, k) {
    var n = r * 2 + 13, P = Pix(n, n), c = (n - 1) / 2, a0 = q / 16 * TAU, i, m = Math.ceil(r * 2.6);
    for (i = 0; i < m; i++) { var u = i / m, a = a0 - u * 1.9, w = (1 - u) * 3.4, j; for (j = -w; j <= w; j++) { if (hash(i >> 2, (j | 0) + k * 9) < u * 0.6) continue; P.set(c + Math.cos(a) * (r + j), c + Math.sin(a) * (r + j), Math.abs(j) < 0.8 && u < 0.5 ? R[4] : (j < 0 ? R[2] : (u < 0.4 ? R[1] : K[1]))); } }
    return P;
  }
  // 聚光燈：地上一塊階梯狀的亮圈（兩階，不閃）。r 半徑
  function spot(r) {
    var n = r * 2 + 3, h = Math.ceil(r * 1.5) + 3, P = Pix(n, h), cx = r + 1, cy = (h - 1) / 2, x, y;
    for (y = 0; y < h; y++) for (x = 0; x < n; x++) { var d = Math.sqrt(Math.pow((x - cx) / r, 2) + Math.pow((y - cy) / (r * 0.75), 2)); if (d > 1) continue; P.set(x, y, '#fff6ea', d > 0.94 ? 62 : (d > 0.62 ? 26 : 44)); }
    return P;
  }
  // 準心旁「看不到下一把」的問號（斬斷思維）
  function blind(f) { var P = Pix(12, 12), q = ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'], x, y; for (y = 0; y < 7; y++) for (x = 0; x < 5; x++) if (q[y][x] === '#' && !(f && hash(x, y) < 0.3)) P.rect(1 + x * 2, y + 2 + (y > 3 ? 1 : 0), 2, 1, f ? R[2] : R[3]); return P.ink(INK); }

  return { Pix: Pix, hash: hash, S: S, R: R, K: K, G: G, W: P0, INK: INK, LEN: LEN, ARC: ARC, STAB: STAB, LASH: LASH, FLASH: FLASH, QUAKE: QUAKE, OMEN: OMEN, WING: WING, CLOT: CLOT,
    flat: flat, weapon: weapon, arc: arc, stab: stab, lash: lash, flash: flash, quake: quake, shard: shard, scrap: scrap, omen: omen, wing: wing, clot: clot, streak: streak, spot: spot, blind: blind };
});
