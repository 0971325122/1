/*
 * PIXEL ARENA - 角色「聖誕魔人」（V0.21）用到的東西的像素影格：禮物盒、張開嘴的盒子、煙囪、長爪、煤灰、整人玩具、纏在身上的彩燈、八種禮物的小圖
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d }（RGBA）。貼到畫面上、存起來重複用的是 yulenight.js。
 * 動畫全部是一格一格算出來的，不是移動、縮放、淡入淡出同一張圖。
 *
 * box(f) 是放在地上的盒子：**禮物和陷阱用同一張圖**，這個檔案裡沒有第二種。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PA.YuleArt = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TAU = Math.PI * 2, INK = '#14121c';
  var RED = ['#3d0a10', '#6e141c', '#a3212b', '#d8404a', '#ff8a86'], GREEN = ['#0c241c', '#1f4a38', '#2f6b4d', '#57a273'], COAL = ['#08070b', '#15131a', '#28252f', '#45414d', '#6b6675'];
  var GOLD = ['#6a4a1c', '#b9823a', '#ffd24a', '#fff2b8'], SNOW = ['#9aa3b5', '#cfd6e4', '#f4f6fb'], BONE = ['#7a7058', '#c9bd9c', '#f6efd8'], BRICK = ['#3a1712', '#5e261c', '#84382a', '#a5513c'], MEAT = ['#2a060c', '#5a0f1a', '#8c1c2a', '#c8404e'];
  var BULB = ['#ff5a52', '#ffd24a', '#5fd08a', '#5aa8ff'];

  function rgb(c) { return parseInt(c.substr(1), 16); }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function Pix(w, h) {
    var d = new Uint8ClampedArray(w * h * 4);
    return {
      w: w, h: h, d: d,
      set: function (x, y, c) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var i = (y * w + x) * 4, v = rgb(c); d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255; d[i + 3] = 255; },
      has: function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0; },
      cut: function (x, y) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) d[(y * w + x) * 4 + 3] = 0; },
      rect: function (x, y, a, b, c) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) this.set(x + i, y + j, c); },
      dot: function (x, y, r, c) { for (var j = -Math.ceil(r); j <= r; j++) for (var i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r + 0.3) this.set(x + i, y + j, c); },
      line: function (x0, y0, x1, y1, r, c) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) this.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r, c); },
      rows: function (x, y, R, pal) { for (var j = 0; j < R.length; j++) for (var i = 0; i < R[j].length; i++) { var c = R[j].charAt(i); if (c !== '.' && pal[c]) this.set(x + i, y + j, pal[c]); } },
      ink: function (c) {                                  // 外面描一圈
        var o = [], x, y; for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (!this.has(x, y) && (this.has(x - 1, y) || this.has(x + 1, y) || this.has(x, y - 1) || this.has(x, y + 1))) o.push([x, y]);
        for (x = 0; x < o.length; x++) this.set(o[x][0], o[x][1], c || INK); return this;
      }
    };
  }

  // ---------------------------------------------------------------- 地上的禮物盒（15×15）。f 0 ~ 7：緞帶上的一點反光慢慢走過去
  function box(f) {
    var P = Pix(15, 15), i;
    P.rect(2, 5, 11, 8, RED[2]); P.rect(2, 11, 11, 2, RED[1]); P.rect(2, 4, 11, 2, RED[3]); P.rect(1, 5, 13, 1, RED[3]); P.rect(1, 6, 13, 1, RED[1]);
    P.rect(6, 4, 3, 9, GREEN[2]); P.rect(6, 4, 1, 9, GREEN[3]); P.rect(6, 12, 3, 1, GREEN[1]);
    P.rows(3, 1, ['.gg...gg.', 'gGGg.gGGg', '.gggGggg.', '...ggg...'], { g: GREEN[2], G: GREEN[3] });
    P.ink();
    i = f - 1; if (i >= 0 && i < 5) { P.set(3 + i * 2, 5, RED[4]); P.set(3 + i * 2, 8 - (i & 1), i === 2 ? '#c9f0d2' : RED[3]); }
    return P;
  }

  /*
   * 張開嘴的盒子（50×50，從正上方看；盒子的中心在 25,25）：四片蓋子往外翻開、裡面一圈一圈的牙齒和喉嚨。
   * f 0 ~ 3 張開、4 ~ 9 咀嚼（循環：牙齒一圈一圈往裡收、盒子鼓起來）、10 ~ 12 吐出來（嘴開到最大、舌頭甩出來）、13 ~ 15 垮掉
   */
  var MAW = 16;
  function maw(f) {
    var P = Pix(50, 50), c = 25, open = f < 4 ? [0.35, 0.7, 1, 1.12][f] : (f < 10 ? [0.82, 0.62, 0.5, 0.62, 0.8, 0.92][f - 4] : (f < 13 ? [1.1, 1.25, 1.05][f - 10] : [0.7, 0.45, 0.2][f - 13]));
    var R = Math.min(17, 14.5 * open), half = 12, flap = f < 4 ? [2, 5, 8, 9][f] : (f < 10 ? [8, 7, 6, 6, 7, 8][f - 4] : (f < 13 ? 10 : [8, 5, 3][f - 13])), i, j, a, r, d, k, bulge = f >= 4 && f < 10 ? [0, 1, 2, 2, 1, 0][f - 4] : 0;
    function side(n, u) { return n === 0 ? [c + u, c - half] : (n === 1 ? [c + half, c + u] : (n === 2 ? [c + u, c + half] : [c - half, c + u])); }
    var out = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (k = 0; k < 4; k++) for (j = 1; j <= flap; j++) for (i = -half + (j >> 1); i <= half - (j >> 1); i++) {      // 翻開的四片盒蓋：外面紅紙、裡面墨綠，緞帶斷成兩截
      if (f >= 13 && hash(i + k * 40, j) < (f - 12) * 0.3) continue;
      var s = side(k, i), x = s[0] + out[k][0] * j, y = s[1] + out[k][1] * j;
      P.set(x, y, j === flap ? RED[3] : (Math.abs(i) < 2 ? GREEN[3] : ((i + j) & 3 ? RED[k === 2 ? 1 : 2] : RED[1])));
    }
    for (j = -half - bulge; j <= half + bulge; j++) for (i = -half - bulge; i <= half + bulge; i++) {      // 盒子的邊（鼓起來的時候變圓）
      if (bulge && Math.hypot(i, j) > half + bulge + 3) continue;
      P.set(c + i, c + j, Math.max(Math.abs(i), Math.abs(j)) >= half + bulge - 1 ? RED[1] : (Math.abs(i) < 2 || Math.abs(j) < 2 ? GREEN[2] : RED[2]));
    }
    for (j = -20; j <= 20; j++) for (i = -20; i <= 20; i++) { d = Math.hypot(i, j); if (d > R) continue; P.set(c + i, c + j, d > R - 1.6 ? MEAT[3] : (d > R * 0.62 ? MEAT[2] : (d > R * 0.36 ? MEAT[1] : MEAT[0]))); }
    var rings = [[R + 0.5, 11, R * 0.5, 0], [R * 0.58, 6, R * 0.3, 0.3 + f * 0.25]];                    // 兩圈尖牙，之間看得到肉
    for (k = 0; k < 2; k++) for (i = 0; i < rings[k][1]; i++) {
      a = (i + 0.5) / rings[k][1] * TAU + rings[k][3]; var len = rings[k][2] * (0.8 + hash(i, k) * 0.45), w0 = k ? 1 : Math.max(1, R * 0.15);
      for (j = 0; j <= len; j += 0.5) { r = rings[k][0] - j; for (d = -w0 * (1 - j / len); d <= w0 * (1 - j / len) + 0.01; d += 0.5) P.set(c + Math.cos(a) * r - Math.sin(a) * d, c + Math.sin(a) * r + Math.cos(a) * d, j > len * 0.55 ? BONE[2] : (d > 0 ? BONE[0] : BONE[1])); }
    }
    if (f >= 2 && f < 13) {                                // 舌頭：張嘴、吐出來的時候甩到盒子外面，嚼的時候在裡面捲
      var tl = f < 4 ? 8 + (f - 2) * 8 : (f < 10 ? 5 : [20, 23, 16][f - 10]), wv = f * 0.9, px = c, py = c;
      for (i = 0; i <= tl; i++) { var u = i / tl, tx = c + Math.sin(u * 4 + wv) * (3 + u * 3), ty = c + i; P.dot(tx, ty, u > 0.85 ? 1 : 2, MEAT[3]); P.set(tx, ty, '#f08a90'); px = tx; py = ty; }
      P.set(px - 1, py + 2, MEAT[3]); P.set(px + 1, py + 2, MEAT[3]);
    }
    if (f >= 4 && f < 13) for (i = 0; i < 5; i++) P.set(c + Math.cos(i * 2.1 + f) * (R + 2), c + Math.sin(i * 2.1 + f) * (R + 2), MEAT[3]);      // 口水和血
    return P.ink();
  }

  /*
   * 煙囪（28×38，長好之後洞的中心在 14,14）：俯視的磚造方筒，看得到上緣和朝下的那一面，頂上積著髒雪。
   * grow 0 ~ 4：從地裡一層一層疊上來（4 = 完整）；hurt 0 ~ 2：破損（裂縫 → 缺角）；lit：聖誕驚魂夜的時候洞裡透出紅光（0 = 沒有、1／2 兩格明滅）
   */
  function chimney(grow, hurt, lit) {
    var P = Pix(28, 38), wall = [1, 3, 6, 9, 11][grow], top = 15 - wall, x, y, i, row, c;
    var bot = top + 20;
    for (y = 0; y < wall; y++) for (x = 4; x < 24; x++) {  // 朝下的那一面
      row = Math.floor(y / 3); c = (y % 3 === 2 || (x + (row & 1) * 3) % 6 === 0) ? BRICK[0] : (hash(x + (row & 1) * 3 - (x + (row & 1) * 3) % 6, row) > 0.6 ? BRICK[2] : BRICK[1]);
      P.set(x, bot + y, c);
    }
    for (y = 0; y < 20; y++) for (x = 4; x < 24; x++) {    // 上緣的一圈磚
      var ex = Math.min(x - 4, 23 - x), ey = Math.min(y, 19 - y), e = Math.min(ex, ey);
      if (e >= 5) { P.set(x, top + y, lit ? (e >= 7 ? (lit === 2 ? '#ff5a3c' : '#c8301f') : (lit === 2 ? '#8c1c1a' : '#5a1014')) : (y < 8 ? COAL[2] : (e >= 7 ? COAL[0] : COAL[1]))); continue; }
      i = ex < ey ? y : x; c = i % 5 === 0 ? BRICK[1] : (hash(Math.floor(i / 5), ex < ey ? 1 + (x > 13 ? 1 : 0) : 5 + (y > 9 ? 1 : 0)) > 0.5 ? BRICK[3] : BRICK[2]);
      P.set(x, top + y, e === 4 ? BRICK[0] : c);
    }
    if (grow >= 3) for (x = 3; x < 25; x++) {              // 髒雪：上緣一條、兩個角垂下來
      i = 1 + Math.floor(hash(x >> 1, 3) * 3) + (x < 7 || x > 20 ? 2 : 0);
      for (y = -1; y < i; y++) P.set(x, top + y, y === i - 1 ? SNOW[0] : (y < 0 ? SNOW[2] : SNOW[1]));
      if (hash(x >> 1, 9) > 0.62) P.set(x, bot - 1, SNOW[1]);
    }
    if (hurt >= 1) { P.line(6, top + 14, 10, bot + 3, 0, INK); P.line(10, bot + 3, 8, bot + 7, 0, INK); P.line(20, top + 3, 22, top + 9, 0, INK); P.line(17, bot + 1, 19, bot + 6, 0, INK); }
    if (hurt >= 2) for (y = 0; y < 38; y++) for (x = 0; x < 28; x++) if ((x > 17 && y > bot - 9 + (24 - x) * 0.9 + hash(x >> 1, y >> 1) * 3 && y < bot + 1) || (x < 8 && y < top + 7 - x * 0.6 + hash(x, y >> 1) * 2)) P.cut(x, y);
    P.ink();
    if (grow < 4) for (i = 0; i < 10; i++) { x = 14 + Math.cos(i * 0.7 + grow) * (10 + hash(i, grow) * 4); y = bot + wall - 1 + hash(i, grow + 4) * 5; P.dot(x, y, hash(i, 7) > 0.5 ? 1 : 0, i % 3 ? COAL[3] : BRICK[2]); }      // 冒出來時擠開的碎土
    return P;
  }
  // 煙囪拆掉：磚塊散開落下（六格，56×56）
  var RUIN = 6;
  function ruin(f) {
    var P = Pix(56, 56), i, k = (f + 1) / RUIN;
    for (i = 0; i < 26; i++) {
      var a = hash(i, 1) * TAU, r = (6 + hash(i, 2) * 20) * Math.sqrt(k), z = Math.sin(Math.min(1, k * (1 + hash(i, 3) * 0.4)) * Math.PI) * (6 + hash(i, 4) * 10), x = 28 + Math.cos(a) * r, y = 30 + Math.sin(a) * r * 0.7 - z;
      if (f === RUIN - 1 && i % 3 === 0) continue;
      P.rect(Math.round(x) - 2, Math.round(y) - 1, 4, 3, BRICK[2 + (i & 1)]); P.rect(Math.round(x) - 2, Math.round(y) + 1, 4, 1, BRICK[0]); if ((i + f) % 4 === 0) P.set(x, y - 1, SNOW[1]);
    }
    for (i = 0; i < 9 - f; i++) P.dot(28 + Math.cos(i * 0.8) * (6 + f * 4), 30 + Math.sin(i * 0.8) * (4 + f * 3) - f, Math.max(0, 3 - (f >> 1)), COAL[2 + (i & 1)]);
    return P.ink();
  }

  /*
   * 長爪：從煙囪的洞裡伸出來。q = 24 個方向、len = 要伸多長（8 的倍數）、f 0 ~ 3 往外伸（手指張開）、4 抓住（握拳）、5 ~ 7 縮回去。圖的正中央是洞。
   */
  var CLAW = 8;
  function claw(q, len, f) {
    var n = (len + 22) * 2, P = Pix(n, n), c = n / 2, a = q * TAU / 24, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, k = [0.34, 0.68, 0.94, 1, 1, 0.76, 0.46, 0.2][f], L = len * k, grab = f >= 4, i, j, u, x, y, bend = 7 * (1 - k) + 3;
    var seg = Math.max(3, Math.round(L)), hx = 0, hy = 0;
    for (i = 0; i <= seg; i++) {                           // 手臂：一節一節的，中間細、關節粗，外側一排剛毛
      u = i / seg; var off = Math.sin(u * Math.PI * 1.7 + 0.4) * bend, r = (i % 11 < 2 ? 2 : 1); x = c + ux * L * u + vx * off; y = c + uy * L * u + vy * off;
      P.dot(x, y, r + 0.6, COAL[1]); P.set(x - vx, y - vy, COAL[3]); if (i % 11 < 2) P.set(x, y, COAL[4]);
      if (i % 5 === 3) { P.set(x + vx * 3, y + vy * 3, COAL[2]); P.set(x + vx * 4 - ux, y + vy * 4 - uy, COAL[2]); }
      if (i < 5 && i > 0) P.dot(x, y, 3 - (i >> 1), i < 3 ? RED[2] : SNOW[1]);      // 根部破掉的紅袖口和髒白毛邊
      hx = x; hy = y;
    }
    P.dot(hx, hy, 3, COAL[1]); P.dot(hx - vx, hy - vy, 1, COAL[3]);
    for (j = 0; j < 4; j++) {                              // 四根手指：張開 / 握起來
      var s = (j - 1.5) * (grab ? 0.42 : 0.5), fa = a + s, fl = grab ? 6 : 9 - Math.abs(j - 1.5), kx = hx + Math.cos(fa) * fl, ky = hy + Math.sin(fa) * fl, ta = grab ? a - s * 2.4 + (j < 2 ? 0.7 : -0.7) : a + s * 0.35, tx = kx + Math.cos(ta) * (grab ? 5 : 7), ty = ky + Math.sin(ta) * (grab ? 5 : 7);
      P.line(hx, hy, kx, ky, 1, COAL[1]); P.line(hx, hy, kx, ky, 0, COAL[3]); P.line(kx, ky, tx, ty, 0, BONE[1]); P.set(tx, ty, BONE[2]); P.set(kx, ky, COAL[4]);
    }
    return P.ink('#050408');
  }

  // 鑽出來時噴出的一圈煤灰（R = 半徑，八格）：一團一團往外滾的黑煙，邊上夾著幾點還紅著的炭
  var SOOT = 8;
  function soot(f, R) {
    var n = R * 2 + 20, P = Pix(n, n), c = n / 2, i, a, r, s, k = (f + 1) / SOOT, x, y;
    for (i = 0; i < 30; i++) {
      a = i / 30 * TAU + hash(i, 2) * 0.3; r = R * Math.pow(k, 0.55) * (0.72 + hash(i, 3) * 0.28); s = f < 5 ? 4.5 + hash(i, 4) * 3.5 - Math.abs(f - 2) * 0.6 : 6.5 - (f - 4) * 1.1;
      if (f >= 6 && (i + f) % 3 === 0) continue;
      x = c + Math.cos(a) * r; y = c + Math.sin(a) * r - k * 3;
      P.dot(x, y, s, COAL[1]); P.dot(x - 1, y - 1, s * 0.62, COAL[2]); P.dot(x - 2, y - 2, s * 0.28, COAL[3 + (f < 3 ? 1 : 0)]);
    }
    if (f < 3) for (i = 0; i < 12; i++) { a = i / 12 * TAU + 0.2; r = R * (0.16 + f * 0.12); P.dot(c + Math.cos(a) * r, c + Math.sin(a) * r, 5 - f, COAL[1 + (i & 1)]); }
    if (f >= 3) for (i = 0; i < n * n; i++) { x = i % n; y = (i / n) | 0; if (P.d[i * 4 + 3] && ((x + y * 2) % 5 < f - 3 && f < 7 || f === 7 && (x + y * 2) % 5 < 3 || hash(x >> 2, y >> 2) < (f - 4) * 0.12)) P.cut(x, y); }      // 散開：網點越來越稀
    for (i = 0; i < 18; i++) { a = hash(i, 6) * TAU; r = R * Math.min(1, k * (0.6 + hash(i, 7) * 0.6)); if (f > 5 && i & 1) continue; P.set(c + Math.cos(a) * r, c + Math.sin(a) * r, i % 3 ? '#ff7a3c' : GOLD[2]); }
    return P;
  }
  // 煙囪冒的煙（18×26，八格循環；底下中央 = 洞口）。thick：有人正要鑽出來
  function smoke(f, thick) {
    var P = Pix(26, 34), i, k, r;
    for (i = 0; i < (thick ? 7 : 4); i++) {
      k = ((f / 8) + i / (thick ? 7 : 4)) % 1; r = (thick ? 2.4 : 1.4) + k * (thick ? 4.5 : 3) - (k > 0.75 ? (k - 0.75) * 10 : 0);
      var x = 13 + Math.sin(k * 5 + i) * (2 + k * 4), y = 31 - k * 25; if (r <= 0.4) continue;
      P.dot(x, y, r, COAL[1]); P.dot(x - 1, y - 1, r * 0.5, COAL[2 + (thick ? 1 : 0)]);
    }
    return P;
  }

  // 整人玩具：盒子裡彈出來的小丑（36×46，盒底在下緣中間；六格：盒蓋掀開 → 彈出 → 彈到最高 → 晃 → 晃 → 炸開前鼓起來）
  var JACK = 6;
  function jack(f) {
    var P = Pix(36, 46), h = [3, 12, 24, 20, 22, 18][f], sw = [0, 2, 0, -4, 4, 0][f], i, x, y, big = f === 5 ? 2 : 0;
    P.rect(11, 34, 14, 10, GREEN[2]); P.rect(11, 41, 14, 3, GREEN[1]); P.rect(17, 34, 2, 10, GOLD[1]); P.rect(10, 33, 16, 2, GREEN[3]);
    if (f > 0) { P.line(10, 33, 4, 26 + f, 1, RED[2]); }   // 掀開的蓋子
    for (i = 0; i < h; i++) { x = 18 + sw * i / h + Math.sin(i * 1.5) * 3; y = 33 - i; P.set(x, y, i % 4 < 2 ? SNOW[1] : SNOW[0]); P.set(x + 1, y, COAL[3]); }      // 彈簧
    x = 18 + sw; y = 31 - h;
    P.dot(x, y, 5 + big, BONE[2]); P.dot(x - 5 - big, y - 1, 2, RED[3]); P.dot(x + 5 + big, y - 1, 2, RED[3]);
    for (i = 0; i < 7; i++) P.rect(Math.round(x) - 5 + i, Math.round(y) - 5 - big - (i > 3 ? 7 - i : i), 5 - Math.abs(3 - i) + 3, 1, i & 1 ? RED[2] : GREEN[2]);
    P.dot(x - 2, y - 1, 1, INK); P.dot(x + 2, y - 1, 1, INK); P.set(x - 2, y - 1, GOLD[2]); P.set(x + 2, y - 1, GOLD[2]); P.dot(x, y + 1, 1, RED[3]);
    P.line(x - 3, y + 3, x + 3, y + 3, 0, INK); P.set(x - 4, y + 2, INK); P.set(x + 4, y + 2, INK); P.set(x - 1, y + 3, BONE[2]); P.set(x + 1, y + 3, BONE[2]);
    return P.ink();
  }
  // 整人玩具炸開：一圈火和彩色紙花（R = 半徑，七格）
  var BLAST = 7;
  function blast(f, R) {
    var n = R * 2 + 16, P = Pix(n, n), c = n / 2, i, a, r, k = (f + 1) / BLAST, col = [RED[3], GREEN[3], GOLD[2], SNOW[2]];
    for (var L = 0; L < 4; L++) for (i = 0; f < 5 && i < 34; i++) {      // 火：四層一團一團往外滾，外紅內黃，越後面破得越開
      a = i / 34 * TAU + L * 0.4; r = R * [0.3, 0.6, 0.84, 0.94, 0.97][f] * (1 - L * 0.17) * (0.86 + hash(i, f + L * 9) * 0.2); if (f > 2 && hash(i, L + 20) < (f - 2) * 0.32) continue;
      P.dot(c + Math.cos(a) * r, c + Math.sin(a) * r, [6, 6.5, 5, 3.6, 2][f] - L * 0.6, [['#ff7a3c', '#ffd24a', '#fff2b8', '#fffbe8'], ['#ff7a3c', '#ffd24a', '#fff2b8', '#ffd24a'], ['#c8401f', '#ff7a3c', '#ffd24a', '#ff7a3c'], ['#5e261c', '#c8401f', '#ff7a3c', '#8c2a1c'], ['#28252f', '#5e261c', '#45414d', '#28252f']][f][L]);
    }
    if (f === 0) P.dot(c, c, 13, '#fffbe8');
    for (i = 0; i < 70; i++) {
      a = hash(i, 11) * TAU; r = R * Math.min(1, Math.sqrt(k) * (0.45 + hash(i, 12) * 0.6)); if (f > 4 && (i + f) % 3 === 0) continue;
      var x = c + Math.cos(a) * r, y = c + Math.sin(a) * r + k * k * 6; P.set(x, y, col[i & 3]); if ((i + f) & 1) P.set(x + 1, y, col[i & 3]); else P.set(x, y + 1, col[i & 3]);
    }
    return P;
  }

  // 彩燈：一圈一圈纏在身上（34×30；四格，亮的燈一顆一顆往前跑）
  function lights(f) {
    var P = Pix(34, 30), k, i, a, x, y, n = 0;
    for (k = 0; k < 3; k++) for (i = 0; i <= 26; i++) {
      a = i / 26 * Math.PI; x = 17 + Math.cos(a) * (12 - k); y = 6 + k * 7 + Math.sin(a) * 5 + (i % 6 > 2 ? 1 : 0); P.set(x, y, GREEN[1]);
      if (i % 5 === 2) { P.dot(x, y + 1, (n + f) % 4 === 0 ? 1 : 0, (n + f) % 4 < 2 ? BULB[n % 4] : RED[0]); if ((n + f) % 4 === 0) P.set(x, y + 1, '#ffffff'); n++; }
    }
    return P;
  }
  // 煤炭的火（20×20，四格）
  function ember(f) {
    var P = Pix(20, 20), i, j, h;
    for (i = 0; i < 18; i++) { h = 4 + hash(i >> 1, f) * 9 * Math.sin((i + 1) / 19 * Math.PI); for (j = 0; j < h; j++) if (j > h * 0.5 || (i + j + f) % 3) P.set(1 + i, 18 - j, j > h * 0.72 ? '#8c2a1c' : (j > h * 0.4 ? '#ff5a2c' : GOLD[2])); }
    return P;
  }
  // 驚惶的標記（13×13，三格）：抖動的鈴鐺和兩側的震紋
  function dread(f) {
    var P = Pix(13, 13), o = [0, 1, 0][f];
    P.rows(3 + (f === 2 ? -1 : o), 2, ['..kk...', '..RR...', '.RRRr..', '.RRRr..', '.RRRr..', 'RRRRRr.', 'kkkkkk.', '..RR...'], { k: INK, R: RED[3], r: RED[2] });
    P.ink(); if (f !== 1) { P.set(0, 3, BONE[2]); P.set(1, 2, BONE[2]); P.set(12, 3, BONE[2]); P.set(11, 2, BONE[2]); } P.set(0, 7, BONE[2]); P.set(0, 8, BONE[2]); P.set(12, 7, BONE[2]); P.set(12, 8, BONE[2]);
    return P;
  }
  // 鈴鐺的聲波：兩側一段一段的弧（r 由裡往外五格）
  function chime(f) {
    var P = Pix(48, 48), i, a, r = 9 + f * 3; for (i = -8; i <= 8; i++) { a = i / 8 * 0.75; if (f > 2 && i % 3 === 0) continue; P.set(24 + Math.cos(a) * r, 24 + Math.sin(a) * r, f < 2 ? GOLD[2] : GOLD[1]); P.set(24 - Math.cos(a) * r, 24 + Math.sin(a) * r, f < 2 ? GOLD[2] : GOLD[1]); } return P;
  }
  // 樺樹枝甩過去的樣子：五、六根細枝各拖一道弧（24 個方向 × 5 格）。step 2（第三下）= 由上往下抽
  var LASH = 5;
  function lash(q, f, sd, fin, R) {
    var n = (R + 6) * 2, P = Pix(n, n), c = n / 2, a0 = q * TAU / 24, half = fin ? 0.42 : 0.95, k, i, u, a, r, t0 = [0, 0.05, 0.3, 0.55, 0.78][f], t1 = [0.4, 0.95, 1, 1, 1][f];
    for (k = 0; k < 6; k++) for (i = 0; i <= 70; i++) {
      u = i / 70 + (k % 3) * 0.04; if (u < t0 || u > t1) continue; if (f > 2 && (i + k * 5) % 7 > (f === 3 ? 4 : 1)) continue;
      if (fin) { a = a0 + (k - 2.5) * 0.13 + sd * 0.05 * Math.sin(u * 6 + k); r = R * (0.25 + 0.78 * u); } else { a = a0 + sd * (-half + 2 * half * u); r = R - k * 3.4 - 2.5 * Math.abs(u - 0.5) + Math.sin(i * 0.3 + k * 2) * 0.9; }
      P.set(c + Math.cos(a) * r, c + Math.sin(a) * r, f < 2 ? (k & 1 ? BONE[1] : BONE[2]) : (f === 2 ? (k & 1 ? '#8a6a4c' : BONE[1]) : '#6a4c38'));
    }
    return P;
  }

  // ---------------------------------------------------------------- 八種禮物的小圖（13×13；順序和 CHARS.gifts 一樣）
  var GP = { k: INK, r: RED[2], R: RED[3], q: RED[4], g: GREEN[2], G: GREEN[3], w: SNOW[2], s: SNOW[1], S: SNOW[0], y: GOLD[2], Y: GOLD[1], n: '#7a4a2c', N: '#4a2a1a', c: COAL[2], C: COAL[3], b: BULB[3], o: '#ff7a3c', e: BONE[2], E: BONE[1] };
  var GIFTS = [
    ['...s...s.....', '..s...s......', '...s...s.....', '.............', '.kkkkkkkkk...', '.kwnwnnwnkkk.', '.kNnnwnnNkRk.', '.kRRRRRRRkRk.', '.krRwwwRrkRk.', '.krRRRRRrkk..', '.krrrrrrrk...', '..kkkkkkk....', '.............'],
    ['.............', '..kk.........', '.kRRk........', '.kRkRk..kk...', '.kRk.kkkRRk..', '.kRRRRRRRRk..', '.krrrrrrrRRk.', '..kYkkkYkkRk.', '..kYk.kYk.kk.', '.kYYYYYYYYYk.', '..kkkkkkkkk..', '.............', '.............'],
    ['.............', '..kkk...kkk..', '.krrrkkkrrrk.', 'krRRRwwwRRRrk', 'krkRRRRRRRkrk', 'krkRwRwRwRkrk', 'kkkRRRRRRRkkk', '..kwgwgwgwk..', '..kRRRRRRRk..', '..kRwRwRwRk..', '..krrrrrrrk..', '..kkkkkkkkk..', '.............'],
    ['..........kk.', '.........kEek', '........kEek.', '.......kEek..', '......kEek...', '.....kEek....', '.kk.kEek.....', '.kGkEek......', '..kGkk.......', '..kkGk.......', '.krkkGk......', '.kkk.kk......', '.............'],
    ['.............', '......kk.....', '....kkCCkk...', '...kCCcccCk..', '..kCccockcck.', '.kCccokccCck.', '.kccockCcocck', '.kcCcccoccock', '.kccccokcccck', '..kcockcccck.', '...kkccckkk..', '.....kkk.....', '.............'],
    ['.............', 'gg.......gg..', '..gg...gg..g.', '.R..ggg..y..g', 'qRR..b..yyy.g', '.R..bbb..y.g.', '.....b...gg..', '..ggg.ggg....', '.g..y....g...', '.g.yyy..GGG..', '..g.y....G.g.', '...gg...gg...', '.............'],
    ['.............', '.kk.......kk.', 'krrkkkkkkkrrk', 'krkkkkkkkkkrk', '.kkcccccckk..', '.krkkkkkkrk..', '.krRRggRRrk..', '.krRRggRRrk..', '.krRRggRRrk..', '.krRRggRRrk..', '.krrrggrrrk..', '.kkkkkkkkkk..', '.............'],
    ['......y......', '.....rgr.....', '....rrgrr....', '...kkkkkkk...', '..keekeekek..', '.RkekeeekekR.', '.RkeeeRReekR.', '..kekeeekek..', '...kekkkek...', '....kkkkk....', '...s.S.s.....', '....S.s.S....', '..kkkkkkkkk..']
  ];
  function gift(i) { var P = Pix(13, 13); P.rows(0, 0, GIFTS[i] || GIFTS[6], GP); return P; }

  return { Pix: Pix, hash: hash, RED: RED, GREEN: GREEN, COAL: COAL, GOLD: GOLD, SNOW: SNOW, BONE: BONE, BRICK: BRICK, MEAT: MEAT, BULB: BULB,
    box: box, maw: maw, MAW: MAW, chimney: chimney, ruin: ruin, RUIN: RUIN, claw: claw, CLAW: CLAW, soot: soot, SOOT: SOOT, smoke: smoke, jack: jack, JACK: JACK, blast: blast, BLAST: BLAST,
    lights: lights, ember: ember, dread: dread, chime: chime, lash: lash, LASH: LASH, gift: gift, GIFTS: GIFTS };
});
