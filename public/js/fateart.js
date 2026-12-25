/*
 * PIXEL ARENA - 角色「福爾圖娜」（V0.33）用到的東西的像素影格：命運之輪、頭上的輪盤標記、金幣、擊殺獎勵、道破的鎖、金線救命、腳邊的微光、線斷掉
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d（RGBA）, z }（格式和 mikoart.js 一樣，用它的 Pix）。
 * 貼到畫面上、存起來重複用的是 destiny.js。動畫全部是一格一格算出來的，不是移動、縮放、淡入淡出同一張圖。
 * 配色：白、黑、金三色，絲線是金色和銀色，盟約最後幾秒轉紅。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./mikoart.js')); else root.PA.FateArt = factory(root.PA.MikoArt); })(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  var Pix = M.Pix, hash = M.hash, TAU = Math.PI * 2, INK = '#15131c';
  var W = ['#8d8a9a', '#c9c6d2', '#f1eff2', '#ffffff'], K = ['#0c0b11', '#1c1b24', '#33323f', '#54535f'], G = ['#6b4a16', '#a8782a', '#e0ad3c', '#f8dd84', '#fff8d8'], S = ['#5f6884', '#97a2bd', '#d3dbea', '#ffffff'], R = ['#5a0f18', '#a81e2c', '#ee4450', '#ffb0a8'];
  function lineCols(n) { return n === 3 ? [R[0], R[1], R[2], R[3]] : (n === 2 ? S : [G[0], G[1], G[2], G[4]]); }

  /*
   * 命運之輪：外圈金邊、黑白相間的八格、八根伸出去的把手，其中一根頂著白色的寶石（看得出轉到哪裡）。
   * r 半徑、s 轉到第幾步（一圈 STEPS 步）、grow 0 ~ 4（4 = 完整；之前是外圈從上面往兩邊接起來、一格一格補上）、lit 亮起來
   */
  var STEPS = 24, GROW = 4;
  function wheel(r, s, grow, lit) {
    var n = Math.ceil(r * 2 + 13), P = Pix(n, n), c = (n - 1) / 2, th = s / STEPS * TAU, i, x, y, k, a, open = grow >= GROW ? 1 : (grow + 1) / (GROW + 1);
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.hypot(dx, dy); if (d > r - 2 || d < r * 0.2) continue;
      a = ((Math.atan2(dy, dx) - th) / TAU * 8 % 8 + 8) % 8; k = Math.floor(a); if (grow < GROW && k >= (grow + 1) * 1.6) continue;
      var edge = a - k < 0.7 / (d * TAU / 8) || d > r - 3.2;
      P.set(x, y, k & 1 ? (edge ? K[2] : (d < r * 0.5 ? K[0] : K[1])) : (edge ? W[1] : (lit && (x + y) % 3 === 0 ? G[4] : (d < r * 0.5 ? W[2] : W[3]))));
    }
    var m = Math.ceil(r * 8);
    for (i = 0; i < m; i++) { a = i / m * TAU; if (Math.abs(((a / TAU + 0.25) % 1) * 2 - 1) < 1 - open) continue; var tick = Math.floor((a - th) / TAU * 48 + 480) & 1; for (k = -1; k <= 1; k++) P.set(c + Math.cos(a) * (r + k), c + Math.sin(a) * (r + k), k === 1 ? G[1] : (k === 0 ? (tick ? G[3] : G[2]) : (lit ? G[3] : G[1]))); }
    P.ring(c, c, r * 0.56, 1, G[1], 255, 0, open);
    for (i = 0; i < 8; i++) {                                // 把手
      if (i / 8 >= open) continue; a = th + i / 8 * TAU; var ca = Math.cos(a), sa = Math.sin(a);
      P.line(c + ca * r * 0.2, c + sa * r * 0.2, c + ca * (r + 2), c + sa * (r + 2), 0, i & 1 ? G[2] : G[3]); P.dot(c + ca * (r + 3.4), c + sa * (r + 3.4), i ? 0.9 : 1.6, i ? G[2] : W[3]);
    }
    P.dot(c, c, r * 0.2, G[2]); P.dot(c - 0.6, c - 0.6, Math.max(0.6, r * 0.09), G[4]);
    return P.ink(INK);
  }
  // 頭上的輪盤標記（命運目標）：小輪子一直轉，上面一個往下指的針。19×21，f 0 ~ 11
  var MARK = 12;
  function mark(f) {
    var P = Pix(19, 21), c = 9, cy = 12, x, y, a, k, th = f / MARK * TAU;
    for (y = 0; y < 21; y++) for (x = 0; x < 19; x++) { var d = Math.hypot(x - c, y - cy); if (d > 6.6) continue; if (d > 5.1) { P.set(x, y, (Math.floor((Math.atan2(y - cy, x - c) - th) / TAU * 16 + 32) & 1) ? G[3] : G[2]); continue; } a = ((Math.atan2(y - cy, x - c) - th) / TAU * 8 % 8 + 8) % 8; k = Math.floor(a); P.set(x, y, k === 0 ? R[2] : (k & 1 ? K[1] : W[3])); }
    for (k = 0; k < 8; k++) { a = th + k / 8 * TAU; P.set(c + Math.cos(a) * 7.6, cy + Math.sin(a) * 7.6, G[3]); P.set(c + Math.cos(a) * 8.4, cy + Math.sin(a) * 8.4, W[3]); }      // 把手
    P.dot(c, cy, 1.3, G[3]); P.set(c, cy, G[1]);
    P.rect(c - 2, 1, 5, 2, G[3]); P.rect(c - 1, 3, 3, 2, G[2]); P.set(c, 5, G[4]); P.set(c, 6, G[4]);
    return P.ink(INK);
  }
  // 命運目標腳下的一圈：四段刻度輪流亮（37×27 的橢圓），f 0 ~ 7
  var TARGET = 8;
  function target(f) {
    var P = Pix(37, 27), i, n = 120;
    for (i = 0; i < n; i++) { var a = i / n * TAU, u = (i / n * 24 + f / 2) % 6, on = u < 3.6; if (on) { P.set(18 + Math.cos(a) * 16, 13 + Math.sin(a) * 11, u < 1 ? W[3] : G[2]); P.set(18 + Math.cos(a) * 17, 13 + Math.sin(a) * 12, K[1]); } }
    for (i = 0; i < 4; i++) { var b = i / 4 * TAU + f / TARGET * TAU / 4, r0 = 11 + (f & 1); P.line(18 + Math.cos(b) * r0, 13 + Math.sin(b) * r0 * 0.69, 18 + Math.cos(b) * 15, 13 + Math.sin(b) * 10.4, 0, R[2]); }
    return P;
  }
  // 金幣：翻面轉一圈 8 格；一面是輪子、一面是眼睛。r 3 小、5 大
  var COIN = 8;
  function coin(f, r) {
    var n = r * 2 + 3, P = Pix(n, n), c = r + 1, w = Math.abs(Math.cos(f / COIN * TAU)) * r, x, y;
    if (w < 0.8) { P.line(c, c - r, c, c + r, 0, G[2]); P.line(c + 1, c - r + 1, c + 1, c + r - 1, 0, G[1]); return P.ink(INK); }
    for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) { var d = (x * x) / (w * w + 0.3) + (y * y) / (r * r + 0.3); if (d > 1) continue; P.set(c + x, c + y, d > 0.62 ? (x + y < 0 ? G[4] : G[1]) : (x + y < -1 ? G[3] : G[2])); }
    if (r > 3 && w > 3) { if (f < 2 || f > 6) { P.line(c - 2, c, c + 2, c, 0, G[1]); P.line(c, c - 2, c, c + 2, 0, G[1]); } else { P.line(c - 2, c, c + 2, c, 0, G[0]); P.set(c, c - 1, G[0]); P.set(c, c + 1, G[0]); } } else if (w > 2) P.set(c, c, G[1]);
    return P.ink(INK);
  }
  // 擊殺命運目標的四種獎勵的圖案（13×13）：1 回復、2 護甲、3 移速、4 傷害
  var BOON = [null,
    ['......o......', '....oowoo....', '...o.www.o...', '....owwwo....', '..o..www..o..', '.oowwwwwwwoo.', 'owwwwwwwwwwwo', '.oowwwwwwwoo.', '..o..www..o..', '....owwwo....', '...o.www.o...', '....oowoo....', '......o......'],
    ['.ooooooooooo.', '.owwwwwkkkko.', '.owwwwwkkkko.', '.owwwwwkkkko.', '.owwwwwkkkko.', '.okkkkkwwwwo.', '.okkkkkwwwwo.', '.okkkkkwwwwo.', '..okkkkwwwo..', '..okkkkwwwo..', '...okkkwwo...', '....okkwo....', '.....ooo.....'],
    ['.............', '.ww......oo..', 'owwww...oww..', '.owwwwwowww..', '..owwwwwwwwo.', '...oowwwwwwo.', '.wwwwwwwwwwo.', '..ooowwwwwoo.', '....owwwwwo..', '..wwwwoowwwo.', '...ooo..owwo.', '.........ooo.', '.............'],
    ['...........ww', '..........www', '.........www.', '........www..', '.......www...', '......www....', '.oo..www.....', '..oowww......', '..kooo.......', '..kkoo.......', '.kk..oo......', 'ok....o......', 'oo...........']];
  function glyph(P, x0, y0, rows) { for (var y = 0; y < rows.length; y++) for (var x = 0; x < rows[y].length; x++) { var c = rows[y][x]; if (c !== '.') P.set(x0 + x, y0 + y, c === 'w' ? W[3] : (c === 'k' ? K[2] : G[2])); } }
  // 揭曉獎勵：大金幣從側面翻開，變成一圈金邊裡的圖案，最後金邊一段一段散掉。27×27，f 0 ~ 9
  var REVEAL = 10;
  function reveal(n, f) {
    var P = Pix(27, 27), i, x, y, c = 13, w = f < 4 ? [2, 10, 4, 11][f] : 11;
    if (f < 3) { for (y = -11; y <= 11; y++) for (x = -w; x <= w; x++) { var d = (x * x) / (w * w + 0.3) + y * y / 121.3; if (d <= 1) P.set(c + x, c + y, d > 0.74 ? (x + y < 0 ? G[4] : G[1]) : (f === 1 ? (((x + 20) >> 1) + ((y + 20) >> 1) & 1 ? G[2] : G[3]) : G[2])); } return P.ink(INK); }
    if (f < 8) for (y = -10; y <= 10; y++) for (x = -10; x <= 10; x++) if (x * x + y * y <= 104) P.set(c + x, c + y, x * x + y * y > 78 ? K[0] : (f === 3 ? G[4] : K[1]));
    for (i = 0; i < 96; i++) { var a = i / 96 * TAU, u = Math.floor(i / 8); if (f > 6 && hash(u, 3) < (f - 6) * 0.32) continue; var rr = 11 + (f > 7 ? (f - 7) * 0.8 : 0); P.set(c + Math.cos(a) * rr, c + Math.sin(a) * rr, (i + f * 3) % 24 < 6 ? G[4] : G[2]); P.set(c + Math.cos(a) * (rr + 1), c + Math.sin(a) * (rr + 1), G[1]); }
    if (f !== 3) glyph(P, 7, 7 - (f > 7 ? f - 7 : 0), BOON[n] || BOON[1]);
    return P.ink(INK);
  }
  // 道破：黑白的鎖從兩邊扣上，鎖鏈繞一圈收緊，喀一聲鎖死，然後鑰匙孔裂開。41×41，f 0 ~ 8
  var LOCK = 9;
  function lock(f) {
    var P = Pix(41, 41), c = 20, i, k, r = [19, 16, 13, 11, 11, 11, 11, 12, 14][f], cut = f > 6 ? (f - 6) * 0.4 : 0;
    for (i = 0; i < 28; i++) { if (f < 3 && i / 28 > (f + 1) / 3.4) continue; if (hash(i, 7) < cut) continue; var a = i / 28 * TAU * (1) - Math.PI / 2 + f * 0.05, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r * 0.62 + 4; if (i & 1) P.dot(x, y, 1.1, W[2]); else { P.dot(x, y, 0.6, K[3]); P.set(x, y, W[1]); } }      // 鎖鏈
    var g = f < 3 ? [6, 4, 2][f] : 0;
    for (k = -1; k <= 1; k += 2) { P.rect(k < 0 ? c - 6 - g : c + g, 14, 6, 10, k < 0 ? W[2] : K[1]); P.rect(k < 0 ? c - 6 - g : c + 5 + g, 14, 1, 10, G[2]); P.rect(k < 0 ? c - 6 - g : c + g, 14, 6, 1, G[3]); P.rect(k < 0 ? c - 6 - g : c + g, 23, 6, 1, G[1]); }
    var up = f < 3 ? 4 - f : 0; for (i = 0; i <= 12; i++) { var b = Math.PI + i / 12 * Math.PI; P.dot(c - 0.5 + Math.cos(b) * 3.6, 13.6 - up + Math.sin(b) * 5, 0.7, i < 6 ? G[3] : G[1]); }      // 鎖頭的彎環扣下來
    if (f >= 3) { P.dot(c - 0.5, 17.6, 1.4, f === 3 || f === 4 ? W[3] : G[3]); P.rect(c - 1, 18, 2, 4, f === 3 || f === 4 ? W[3] : G[3]); }
    if (f === 3 || f === 4) for (i = 0; i < 8; i++) { var s = i / 8 * TAU + 0.2, q = 13 + (f - 3) * 4; P.line(c + Math.cos(s) * q, 19 + Math.sin(s) * q, c + Math.cos(s) * (q + 4 - (f - 3) * 2), 19 + Math.sin(s) * (q + 4 - (f - 3) * 2), 0, i & 1 ? W[3] : G[3]); }
    if (f > 6) { P.line(c - 0, 14, c - 2, 18, 0, INK); P.line(c - 2, 18, c + 1, 24, 0, INK); }
    return P.ink(INK);
  }
  // 金線救了一命：四面八方的金線往中間收緊、打成一個結，再把一圈碎金幣彈開。65×65，f 0 ~ 9
  var SAVE = 10;
  function save(f) {
    var P = Pix(65, 65), c = 32, i, k, a, u;
    for (i = 0; i < 12; i++) {
      a = i / 12 * TAU + 0.15; if (f > 6 && hash(i, 4) < (f - 6) * 0.34) continue;
      var far = f < 4 ? 31 - f * 1 : 27 - (f - 4) * 1.5, near = f < 4 ? 24 - f * 6 : 5 + (f - 4) * 3.4; if (near >= far) continue;
      for (u = near; u < far; u += 0.7) { var wob = Math.sin(u * 0.45 + i + f) * (f < 4 ? 2.4 - f * 0.6 : 0.8); P.set(c + Math.cos(a) * u - Math.sin(a) * wob, c + Math.sin(a) * u + Math.cos(a) * wob, u < near + 4 ? G[4] : ((u | 0) & 3 ? G[3] : G[2])); }
    }
    if (f >= 2 && f < 8) { var r = [0, 0, 5, 8, 11, 12, 13, 13][f]; for (k = 0; k < 3; k++) for (i = 0; i < 60; i++) { a = i / 60 * TAU; var e = k * TAU / 6 + f * 0.12, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.36; P.set(c + x * Math.cos(e) - y * Math.sin(e), c + x * Math.sin(e) + y * Math.cos(e), (i + k * 9 + f * 4) % 20 < 8 ? G[4] : G[2]); } }
    if (f >= 4) for (i = 0; i < 10; i++) { a = i / 10 * TAU + 0.3; u = 12 + (f - 4) * 3.6; if (f < 9) { P.dot(c + Math.cos(a) * u, c + Math.sin(a) * u, f < 7 ? 1.4 : 0.8, (i + f) & 1 ? G[3] : G[2]); P.set(c + Math.cos(a) * u - 1, c + Math.sin(a) * u - 1, G[4]); } }
    if (f === 3 || f === 4) P.dot(c, c, 4 - (f - 3) * 2, W[3]);
    return P;
  }
  // 腳邊的微光（只畫在她自己的畫面上）：銀 = 白襪那隻腳、金 = 黑襪那隻腳。15×11，f 0 ~ 5
  function glow(line, f) {
    var P = Pix(21, 19), C = lineCols(line), i, x, y, b = [0, 1, 1, 0, -1, -1][f];
    for (y = -5; y <= 5; y++) for (x = -7; x <= 7; x++) { var d = Math.hypot(x / 7, y / 5.2); if (d > 0.72 + b * 0.05) continue; if (((x + y + 40) & 1) === 0 || d < 0.3) P.set(10 + x, 11 + y, d < 0.4 ? C[2] : C[1]); }      // 地上的一小片光
    for (i = 0; i < 48; i++) { var a = i / 48 * TAU; if ((i + f * 2) % 12 < 3) continue; P.set(10 + Math.cos(a) * (6.4 + b * 0.5), 11 + Math.sin(a) * (4.7 + b * 0.4), (i + f * 3) % 12 < 3 ? C[3] : C[2]); }
    for (i = 0; i < 4; i++) { var u = (f + i * 2) % 6; P.set(3 + i * 5, 12 - u * 2, u < 3 ? C[3] : C[2]); }
    return P;
  }
  // 線的頭：一根針拉著線。13×13，q 16 個方向、f 0 ~ 1
  function needle(q, f, line) { var P = Pix(13, 13), a = q / 16 * TAU, c = Math.cos(a), s = Math.sin(a), C = lineCols(line); P.line(6 - c * 4, 6 - s * 4, 6 + c * 4, 6 + s * 4, 0.6, C[2]); P.set(6 + c * 5, 6 + s * 5, C[3]); P.set(6 + c * 2, 6 + s * 2, C[3]); P.ring(6 - c * 3.4, 6 - s * 3.4, 1.4, 1, f ? C[3] : C[1]); return P.ink(INK); }
  // 線斷掉：兩邊的線頭往回捲，中間爆開碎屑。33×33，q 8 個方向（0 ~ 180°）、f 0 ~ 5
  var SNAP = 6;
  function snap(q, f, line) {
    var P = Pix(33, 33), a = q / 8 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), C = lineCols(line), k, i;
    for (k = -1; k <= 1; k += 2) { var x = 16 + ca * k * (16), y = 16 + sa * k * 16, h = a + (k > 0 ? Math.PI : 0); for (i = 0; i < 22 - f * 2.6; i++) { var cv = i > 8 ? (i - 8) * 0.05 * f : 0; h += cv * 0.5; x += Math.cos(h) * 0.8; y += Math.sin(h) * 0.8; P.set(x, y, i & 3 ? C[2] : C[3]); } }
    if (f < 5) for (i = 0; i < 8; i++) { var b = i / 8 * TAU + 0.4, r = 2 + f * 2.4 * (0.7 + hash(i, 5) * 0.6); P.dot(16 + Math.cos(b) * r, 16 + Math.sin(b) * r, f < 2 ? 0.8 : 0, i & 1 ? C[3] : C[2]); }
    if (f === 0) { P.line(10, 16, 22, 16, 0, W[3]); P.line(16, 10, 16, 22, 0, W[3]); }
    return P;
  }
  // 繫在人身上的結：7×7，f 0 ~ 3 兩條尾巴輪流擺
  function knot(line, f) { var P = Pix(9, 9), C = lineCols(line), t = [0, 1, 0, -1][f]; P.ring(2.4, 3, 1.6, 1, C[2]); P.ring(5.6, 3, 1.6, 1, C[2]); P.set(4, 3, C[3]); P.set(4, 4, C[3]); P.line(4, 4, 3 + t, 7, 0, C[1]); P.line(4, 4, 6 + t, 7, 0, C[2]); return P.ink(INK); }
  // 獎勵還在身上：移速（腳後的三道金線）、傷害（繞著的兩把小刃）。31×21，f 0 ~ 5
  function boost(n, f) {
    var P = Pix(31, 21), i;
    if (n === 1) { for (i = 0; i < 5; i++) { var u = (f + i * 2) % 6, x = 3 + i * 6; P.line(x, 17 - u * 2, x, 13 - u * 2, 0, u < 4 ? G[3] : G[1]); P.set(x, 12 - u * 2, W[3]); } return P; }
    for (i = 0; i < 3; i++) { var a = i / 3 * TAU + f / 6 * TAU / 3, cx = 15 + Math.cos(a) * 12.5, cy = 10 + Math.sin(a) * 8; P.line(cx - Math.sin(a) * 3, cy + Math.cos(a) * 2, cx + Math.sin(a) * 3, cy - Math.cos(a) * 2, 0, W[3]); P.set(cx - Math.sin(a) * 3, cy + Math.cos(a) * 2, G[2]); P.set(cx - Math.sin(a) * 2, cy + Math.cos(a) * 1.4, G[3]); }
    return P;
  }
  // 小輪盤（HUD）：指針在上面，轉到的那一格是下一條線的顏色；s 0 ~ 23 轉到哪裡。41×41
  function dial(s, line) { var P = wheel(14, s, GROW, false), c = (P.w - 1) / 2, C = lineCols(line); P.dot(c, c, 4.4, INK); P.dot(c, c, 3.6, C[2]); P.dot(c - 0.8, c - 0.8, 1.4, C[3]); P.rect(c - 2, 0, 5, 2, G[4]); P.rect(c - 1, 2, 3, 2, G[3]); P.set(c, 4, G[2]); return P; }

  return { Pix: Pix, hash: hash, W: W, K: K, G: G, S: S, R: R, lineCols: lineCols, wheel: wheel, STEPS: STEPS, GROW: GROW, mark: mark, MARK: MARK, target: target, TARGET: TARGET, coin: coin, COIN: COIN, reveal: reveal, REVEAL: REVEAL,
    lock: lock, LOCK: LOCK, save: save, SAVE: SAVE, glow: glow, needle: needle, snap: snap, SNAP: SNAP, knot: knot, boost: boost, dial: dial, BOON: BOON, glyph: glyph };
});
