/*
 * PIXEL ARENA - 角色「歌利亞勇士」（V0.50）用到的東西的像素影格：舉劍的範圍、裂開一大片的地面、砍進地裡的劍旁邊翻起來的土、頭上「劍拔不出來」的記號
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d（RGBA） }。貼到畫面上的是 titan.js。重斬的刀光用歌利亞的 goliathart.js cleave()。
 * 他的範圍是半徑 154 px 的大半圈，每個方向各存一張太佔記憶體，所以：範圍只畫一整個圓的花紋、貼的時候照方向裁成扇形；刀光和裂痕只算朝右的那一張，貼的時候轉到準確的方向（不平滑，還是一格一格的像素）。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./goliathart.js'), require('./mikoart.js')); else root.PA.TitanArt = factory(root.PA.GoliathArt, root.PA.MikoArt); })(typeof self !== 'undefined' ? self : this, function (A, M) {
  'use strict';
  var Pix = M.Pix, hash = A.hash, TAU = Math.PI * 2, INK = '#0b0b0f', D = A.D, E = A.E, FOE = A.FOE, OWN = A.OWN;

  // 舉劍的範圍：整個圓。k 舉到幾成（0 ~ STEP，由裡往外填滿），foe 1 = 敵人的（紅）
  var STEP = A.STEP;
  function disc(k, R, foe) {
    var n = Math.ceil(R * 2 + 5), P = Pix(n, n), c = (n - 1) / 2, C = foe ? FOE : OWN, x, y, full = k >= STEP, lim = R * k / STEP;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy); if (d > R + 0.5 || d < 20) continue;
      if (d > R - 1.6) { if (full || (x + y) % 6 < 4) P.set(x, y, full ? C[3] : C[2], full ? 255 : 225); continue; }
      if (d > R - 6) { if ((x + y) & 1) P.set(x, y, C[1], full ? 200 : 120); continue; }
      if (d < lim) { if (Math.abs(d - lim) < 1.8 && !full) P.set(x, y, C[2], 200); else if (((x >> 1) + (y >> 1)) % 3 === 0) P.set(x, y, C[1], full ? 150 : 100); }
      else if ((x + y * 3) % 11 === 0) P.set(x, y, C[1], 70);
    }
    return P;
  }

  /*
   * 地面裂開的一大片扇形（朝右）。v 哪一種 0 ~ 1、old 0 ~ OLD − 1 = 裂痕從外往裡一塊一塊被灰塵補上
   * lines() 是裂痕走過的每一點 [x, y, 離中心幾成, 粗細]，冷的裂痕和燒著的裂痕（ember）用同一份
   */
  var OLD = 6, cache = {};
  function lines(v, R, half) {
    var key = v + ',' + R + ',' + half; if (cache[key]) return cache[key];
    var out = [], i, s = 40 + v * 17, N = 13;
    function walk(x, y, a, L, w, dep) {
      var t = 0, seg = 0, da = 0, d, q;
      while (t < L) {
        if (seg <= 0) { seg = 5 + hash(out.length, s) * 9; da = (hash(out.length + 7, s) - 0.5) * 1.2; if (dep < 2 && t > 12 && hash(out.length + 3, s) < 0.34) walk(x, y, a + (hash(out.length, s + 1) < 0.5 ? -1 : 1) * (0.5 + hash(out.length, s + 2) * 0.6), (L - t) * (0.3 + hash(out.length, s + 3) * 0.35), w * 0.6, dep + 1); }
        x += Math.cos(a + da); y += Math.sin(a + da); t++; seg--; d = Math.sqrt(x * x + y * y); q = Math.abs(Math.atan2(y, x));
        if (d > R || q > half) break; out.push([x, y, d / R, w * (1 - t / L * 0.75)]);
      }
    }
    for (i = 0; i < N; i++) { var a = (i / (N - 1) * 2 - 1) * (half - 0.08) + (hash(i, s) - 0.5) * 0.12, r0 = 24 + hash(i, s + 5) * 10; walk(Math.cos(a) * r0, Math.sin(a) * r0, a, R * (0.72 + 0.28 * hash(i, s + 6)), i % 3 === 0 ? 3.4 : 2.4, 0); }
    // 橫的裂痕：地塊一片一片斷開
    [0.42, 0.68, 0.9].forEach(function (k, j) { for (var b = -half; b < half; b += 0.012) { if (hash(Math.floor(b * 5) + 30, s + j) < 0.42) continue; var rr = R * k + (hash(Math.floor(b * 22) + 60, s + j) - 0.5) * 9; out.push([Math.cos(b) * rr, Math.sin(b) * rr, k, 1.5 - j * 0.3]); } });
    return (cache[key] = out);
  }
  function crack(v, old, R, half) {
    var n = R * 2 + 9, P = Pix(n, n), c = (n - 1) / 2, L = lines(v, R, half), i, q, x, y, w;
    function gone(x, y, k) { return old && hash((x >> 2) + 9, (y >> 2) + v) < (old / OLD) * (0.55 + k * 0.75); }
    for (i = 0; i < L.length; i++) { q = L[i]; x = c + q[0]; y = c + q[1]; if (gone(x, y, q[2])) continue; w = q[3]; P.set(x, y + w * 0.5 + 1, D[3], 200); if (w > 1.6) P.set(x - 1, y + w * 0.5 + 1, D[4], 170); }      // 翹起來的那一邊亮一點
    for (i = 0; i < L.length; i++) { q = L[i]; x = c + q[0]; y = c + q[1]; if (gone(x, y, q[2])) continue; w = q[3]; P.dot(x, y, w * 0.5, INK, 235); }
    for (i = 0; i < 260; i++) { var a = (hash(i, 71 + v) * 2 - 1) * half, r = R * Math.sqrt(0.05 + 0.95 * hash(i, 72 + v)); x = c + Math.cos(a) * r; y = c + Math.sin(a) * r; if (gone(x, y, r / R)) continue; P.set(x, y, D[1 + (i % 4)], 220); if (i % 5 === 0) { P.set(x + 1, y, D[2], 220); P.set(x, y + 1, INK, 200); } }      // 碎石子
    return P;
  }
  // 裂縫裡燒著的光（越戰越勇五層揮過的地方）：f 0 ~ 3，越來越暗、越來越少
  var EMBER = 4;
  function ember(v, f, R, half) {
    var n = R * 2 + 9, P = Pix(n, n), c = (n - 1) / 2, L = lines(v, R, half), i, q, col = [E[4], E[3], E[2], E[1]][f], low = [E[3], E[2], E[1], E[0]][f];
    for (i = 0; i < L.length; i++) { q = L[i]; if (q[3] < 1 || hash(i >> 2, 5 + f) < f * 0.2) continue; P.set(c + q[0], c + q[1], q[3] > 1.8 && hash(i >> 1, 8) < 0.5 ? col : low, 255); }
    return P;
  }
  // 劍尖插進去的地方翻起來的土。f 0 ~ 3：一次比一次鬆（往外掉的土塊愈多）
  function mound(f) {
    var P = Pix(31, 25), i, a, r, x, y;
    for (i = 0; i < 9; i++) { a = i / 9 * TAU + hash(i, 3) * 0.5; for (r = 3; r < 9 + hash(i, 4) * 6; r++) { x = 15 + Math.cos(a + Math.sin(r) * 0.12) * r; y = 13 + Math.sin(a + Math.sin(r) * 0.12) * r * 0.75; P.set(x, y, INK); if (r < 9) P.set(x, y + 1, D[1]); } }
    for (i = 0; i < 15; i++) { a = i / 15 * TAU; r = 5 + hash(i, 9 + f) * 2 + f * 0.8; x = 15 + Math.cos(a) * r; y = 13 + Math.sin(a) * r * 0.72; P.dot(x, y, 1 + hash(i, 6) * 1.2, D[2 + (i % 2)]); P.set(x - 1, y - 1, D[4]); }
    P.dot(15, 13, 3, INK); return P;
  }
  // 頭上的記號：一把插在地裡的劍、旁邊兩道往上拔的箭頭。f 0 ~ 1 一上一下；foe 1 = 敵人的（金色：現在可以打他）、0 = 自己和隊友
  function stuck(f, foe) {
    var P = Pix(21, 19), rows = ['....w....', '....w....', '..ggggg..', '....G....', '....G....', '....G....', '....G....', '....G....', '.dddddDd.', 'dDddddddD'], C = { w: '#6a4c46', g: '#c9ccd6', G: '#8d93a4', d: D[2], D: D[4] }, x, y, c = foe ? '#ffd24a' : '#8b9ab4';
    for (y = 0; y < rows.length; y++) for (x = 0; x < 9; x++) if (C[rows[y][x]]) P.set(6 + x, 5 + y - (y < 8 ? f : 0), C[rows[y][x]]);
    for (y = 0; y < 3; y++) { P.set(3 - y, 7 + y - f * 2, c); P.set(3 + y, 7 + y - f * 2, c); P.set(17 - y, 7 + y - f * 2, c); P.set(17 + y, 7 + y - f * 2, c); }
    P.ink(INK); return P;
  }
  return { disc: disc, STEP: STEP, crack: crack, OLD: OLD, ember: ember, EMBER: EMBER, mound: mound, stuck: stuck, lines: lines };
});
