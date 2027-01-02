/*
 * PIXEL ARENA - 角色「巫女」（V0.27）用到的東西的像素影格：符紙、結界、淨化、鳥居、烈焰、白痕、神龕、絲線、重力、紙垂的弧
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d（RGBA）, z }；z = 2 的圖用半解析度畫，貼的時候放大兩倍（範圍大的才這樣）。
 * 貼到畫面上、存起來重複用的是 kagura.js。動畫全部是一格一格算出來的，不是移動、縮放、淡入淡出同一張圖。
 * 配色：和魂 = 白、緋紅、淡金；荒魂 = 赤紅、黑、白。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PA.MikoArt = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TAU = Math.PI * 2, INK = '#14101a';
  var WHITE = ['#a79fa6', '#d8d0cc', '#f6efe2', '#ffffff'], RED = ['#3a0810', '#7a0f1c', '#c8202f', '#ff4a4a', '#ff9a8c'], GOLD = ['#8a6a2c', '#d8b05a', '#f3d68a', '#fff6cf'];
  var HELL = ['#0b0609', '#26080d', '#5c0c14', '#b3161f', '#ff3a2e', '#ff8a3c', '#ffe6b8', '#ffffff'], WOOD = ['#4a0d10', '#8c1a1c', '#c9302a', '#ee5a40'];

  function rgb(c) { return parseInt(c.substr(1), 16); }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function Pix(w, h, z) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    var d = new Uint8ClampedArray(w * h * 4);
    return {
      w: w, h: h, d: d, z: z || 1,
      set: function (x, y, c, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var i = (y * w + x) * 4, v = rgb(c); d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255; d[i + 3] = a === undefined ? 255 : a; },
      has: function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0; },
      cut: function (x, y) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) d[(y * w + x) * 4 + 3] = 0; },
      rect: function (x, y, a, b, c, al) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) this.set(x + i, y + j, c, al); },
      dot: function (x, y, r, c, al) { for (var j = -Math.ceil(r); j <= r; j++) for (var i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r + 0.3) this.set(x + i, y + j, c, al); },
      line: function (x0, y0, x1, y1, r, c, al) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) this.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r, c, al); },
      ring: function (x, y, r, t, c, al, from, to) { var n = Math.ceil(r * 7), i, k; for (i = 0; i < n; i++) { var a = i / n * TAU; if (from !== undefined && (i / n < from || i / n > to)) continue; for (k = 0; k < t; k++) this.set(x + Math.cos(a) * (r - k), y + Math.sin(a) * (r - k), c, al); } },
      ink: function (c) { var o = [], x, y; for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (!this.has(x, y) && (this.has(x - 1, y) || this.has(x + 1, y) || this.has(x, y - 1) || this.has(x, y + 1))) o.push([x, y]); for (x = 0; x < o.length; x++) this.set(o[x][0], o[x][1], c || INK); return this; }
    };
  }
  // 一張符紙：中心 (x, y)、朝向 a、f 0 ~ 7 = 翻面翻到哪裡（窄的時候是側面）
  function paper(P, x, y, a, f, evil, big) {
    var c = Math.cos(a), s = Math.sin(a), L = big ? 6 : 4.4, W = (big ? 3.4 : 2.5) * Math.abs(Math.cos(f / 8 * Math.PI)) + 0.4, p, q;
    for (p = -L; p <= L; p += 0.5) for (q = -W; q <= W; q += 0.5) {
      var m = Math.abs(q) < W * 0.24 && Math.abs(p) < L * 0.66 || (Math.abs(p + L * 0.45) < 0.6 && Math.abs(q) < W * 0.6);
      P.set(x + p * c - q * s, y + p * s + q * c, evil ? (m ? HELL[4] : (p > L * 0.6 ? HELL[5] : HELL[2])) : (m ? RED[2] : (f > 4 ? WHITE[1] : (p < -L + 1 || q > W - 0.6 ? WHITE[1] : WHITE[3]))));
    }
  }

  // ---------------------------------------------------------------- 和魂：結界
  /*
   * 立著的結界（半解析度）。r 半徑、f 0 ~ 7（注連繩慢慢轉、底下的符文一節一節亮）、hurt 0 ~ 2（裂痕）、foe = 對自己有敵意的（緋紅；自己人的是淡金）
   */
  var WARD = 8;
  function ward(r, f, hurt, foe) {
    var R = r / 2, n = Math.ceil(R * 2 + 14), P = Pix(n, n, 2), c = n / 2 - 0.5, i, k, a, m, A = foe ? RED[3] : GOLD[2], B = foe ? RED[2] : GOLD[1], t = f / WARD;
    for (i = 0; i < n * n; i++) { var x = i % n, y = (i / n) | 0, d = Math.hypot(x - c, y - c); if (d < R - 2) { if ((x * 2 + y * 3 + f) % 11 === 0 && d > R * 0.72) P.set(x, y, foe ? RED[2] : WHITE[2], 80); else if (d > R * 0.9 && (x + y) & 1) P.set(x, y, foe ? RED[1] : GOLD[2], 70); } }
    P.ring(c, c, R * 0.82, 1, B, 130); P.ring(c, c, R - 3, 1, A, 200);
    for (k = 0; k < 16; k++) if ((k + f) % 4 < 2) P.ring(c, c, R * 0.86, 1, foe ? RED[4] : GOLD[3], 230, (k + 0.15) / 16, (k + 0.8) / 16);
    m = Math.ceil(R * 7);                                  // 注連繩：紅白兩股絞在一起
    for (i = 0; i < m; i++) { a = i / m * TAU; var u = Math.floor((a * R + t * 8) / 2) & 3; if (hurt && hash((a * 20) | 0, 3) < hurt * 0.16) continue; for (k = -1; k <= 1; k++) P.set(c + Math.cos(a) * (R + k), c + Math.sin(a) * (R + k), k === 1 ? INK : (((u + (k + 1)) & 3) < 2 ? WHITE[3 - (k & 1)] : (foe ? RED[3] : RED[2]))); }
    for (k = 0; k < 24; k++) {                             // 垂在繩子裡側的小紙垂
      if (k % 3 === 0) continue; a = (k + 0.5) / 24 * TAU; var sw = ((k + f) & 3) - 1.5; if (hurt && hash(k, 9) < hurt * 0.25) continue;
      for (i = 0; i < 4; i++) P.dot(c + Math.cos(a) * (R - 3 - i * 1.3) - Math.sin(a) * ((i & 1 ? 0.9 : -0.9) + sw * i * 0.18), c + Math.sin(a) * (R - 3 - i * 1.3) + Math.cos(a) * ((i & 1 ? 0.9 : -0.9) + sw * i * 0.18), 0.5, i & 1 ? WHITE[1] : WHITE[3]);
    }
    for (k = 0; k < 8; k++) { a = k / 8 * TAU - Math.PI / 2; paper(P, c + Math.cos(a) * (R + 0.5), c + Math.sin(a) * (R + 0.5), a, [0, 1, 0, 7, 0, 1, 0, 7][(f + k) & 7], false, false); }      // 八張符
    for (k = 0; k < hurt * 4; k++) { a = hash(k, 21) * TAU; var px = c + Math.cos(a) * R, py = c + Math.sin(a) * R; for (i = 0; i < 6; i++) { var nx = px - Math.cos(a) * 2 + (hash(k, i) - 0.5) * 4, ny = py - Math.sin(a) * 2 + (hash(i, k) - 0.5) * 4; P.line(px, py, nx, ny, 0, WHITE[3]); px = nx; py = ny; } }
    return P;
  }
  // 結界碎掉／收起來：一片一片往外崩（0 ~ 6）
  var BREAK = 7;
  function wardBreak(r, f) {
    var R = r / 2, n = Math.ceil(R * 2 + 34), P = Pix(n, n, 2), c = n / 2 - 0.5, k, u = f / BREAK;
    for (k = 0; k < 44; k++) { var a = (k + hash(k, 2) * 0.7) / 44 * TAU, rr = R + u * (4 + hash(k, 5) * 13), s = (1 - u) * (1.6 + hash(k, 7) * 1.8); if (s < 0.5) continue; var x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr + u * u * 6, b = a + hash(k, 4) * 3 + u * 4; P.line(x - Math.cos(b) * s, y - Math.sin(b) * s, x + Math.cos(b) * s, y + Math.sin(b) * s, s > 1.7 ? 0.8 : 0.3, k % 3 ? WHITE[3] : (k % 2 ? RED[2] : GOLD[2])); }
    for (k = 0; k < 8; k++) if (f < 5) { var q = k / 8 * TAU - Math.PI / 2; paper(P, c + Math.cos(q) * (R + u * 10), c + Math.sin(q) * (R + u * 10) + u * u * 8, q + u * 3, (f * 3 + k) & 7, false, false); }
    return P;
  }
  // 撞在邊界上：從撞到的地方往兩邊跑開的一段漣漪（48×48，切線方向朝上下；q = 16 個方向）0 ~ 4
  var TAP = 5;
  function tap(q, f, foe) {
    var P = Pix(48, 48), a = q / 16 * TAU, i, k, L = 5 + f * 4.4;
    for (k = 0; k < 3; k++) for (i = -L; i <= L; i += 0.5) { if (f > 2 && hash(i * 2 | 0, k) < (f - 2) * 0.32) continue; var cv = i * i / 190 + k * 3 - f; P.set(24 - Math.cos(a) * cv - Math.sin(a) * i, 24 - Math.sin(a) * cv + Math.cos(a) * i, k === 0 ? WHITE[3] : (k === 1 ? (foe ? RED[3] : GOLD[2]) : (foe ? RED[2] : GOLD[1]))); }
    for (k = 0; k < 6; k++) { var b = a + (hash(k, q) - 0.5) * 2.6, r = 4 + f * (2 + hash(k, 3) * 3); if (f < 4) P.dot(24 + Math.cos(b) * r, 24 + Math.sin(b) * r, f < 2 ? 1 : 0, k & 1 ? WHITE[3] : GOLD[2]); }
    return P;
  }

  // ---------------------------------------------------------------- 和魂：神樂、淨化
  // 跳舞時腳下的一圈：符紙和鈴的光點繞著轉（72×72）0 ~ 7；ans = 神明回應（多一圈金色的花）
  var DANCE = 8;
  function dance(f, ans) {
    var P = Pix(76, 76), c = 37.5, k, a, t = f / DANCE * TAU / 6, i;
    P.ring(c, c, 27, 1, GOLD[2], 200); P.ring(c, c, 24, 1, WHITE[2], 130);
    for (k = 0; k < 6; k++) { a = k / 6 * TAU + t; paper(P, c + Math.cos(a) * 31, c + Math.sin(a) * 31, a + Math.PI / 2, (f + k * 2) & 7, false, false); var b = a + TAU / 12; P.dot(c + Math.cos(b) * 27, c + Math.sin(b) * 27, (f + k) & 1 ? 1.4 : 1, (f + k) & 1 ? GOLD[3] : GOLD[1]); for (i = 0; i < 5; i++) P.set(c + Math.cos(b - 0.1 - i * 0.07) * (27 - i * 0.5), c + Math.sin(b - 0.1 - i * 0.07) * (27 - i * 0.5), GOLD[1], 200 - i * 30); }
    if (ans) for (k = 0; k < 10; k++) { a = k / 10 * TAU - t * 1.6; var r = 16 + ((k + f) & 1) * 1.5; P.dot(c + Math.cos(a) * r, c + Math.sin(a) * r, 1.6, k & 1 ? RED[4] : GOLD[2]); P.set(c + Math.cos(a) * r, c + Math.sin(a) * r, WHITE[3]); }
    return P;
  }
  // 清掉負面狀態：黑氣被撕成碎片、一圈白光往上掀（40×52）0 ~ 6
  var CLEAN = 7;
  function clean(f) {
    var P = Pix(40, 52), k, u = f / CLEAN, y0 = 46 - u * 40;
    for (k = 0; k < 14; k++) { var x = 20 + (hash(k, 1) - 0.5) * (18 + u * 16), y = 42 - hash(k, 2) * 20 - u * (10 + hash(k, 3) * 18), s = (1 - u) * 2.4; if (s > 0.4) P.dot(x, y, s * (0.4 + hash(k, 4) * 0.6), k % 3 ? '#2a1c30' : '#4c3558'); }
    for (k = -14; k <= 14; k++) { var dy = Math.sqrt(Math.max(0, 196 - k * k)) * 0.34; if (f < 6 || (k & 1)) { P.set(20 + k, y0 + dy, WHITE[3]); P.set(20 + k, y0 + dy + 1, GOLD[2]); P.set(20 + k, y0 - dy, GOLD[2]); if ((k + f) % 4 === 0) P.line(20 + k, y0 + dy + 2, 20 + k, y0 + dy + 6 - f * 0.5, 0, WHITE[2], 170); } }
    return P;
  }
  /*
   * 清淨事祓（半解析度）0 ~ 8：一圈白光從御幣往外推到半徑 r，光過去的地方留下一格一格的清水紋、飄起符紙和白色的花瓣，最後從中間開始散掉
   */
  var HARAE = 9;
  function harae(r, f, ans) {
    var R = r / 2, n = Math.ceil(R * 2 + 12), P = Pix(n, n, 2), c = n / 2 - 0.5, x, y, d, k, u = Math.min(1, (f + 1) / 5), front = R * (1 - (1 - u) * (1 - u)), back = f < 4 ? 0 : R * (f - 3) / 6;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      d = Math.hypot(x - c, y - c); if (d > front || d < back) continue;
      var e = front - d;
      if (e < 1.5) P.set(x, y, WHITE[3]); else if (e < 4) P.set(x, y, (x + y) & 1 ? GOLD[3] : WHITE[2], 230); else if (e < 11 && (x + y + f) % 3 === 0) P.set(x, y, GOLD[2], 200);
      else { var q = Math.floor(d / 6), w = Math.sin(Math.atan2(y - c, x - c) * 8 + q * 2 + f * 0.7) * 1.3; if (Math.abs((d + w) % 6 - 3) < 0.55 && hash((x >> 2) + f, y >> 2) > 0.25 + f * 0.06) P.set(x, y, q & 1 ? WHITE[2] : GOLD[2], 170 - f * 8); }
    }
    for (k = 0; k < (ans ? 26 : 18); k++) { var a = hash(k, 6) * TAU, rr = Math.sqrt(hash(k, 8)) * R * 0.95; if (rr > front - 3 || rr < back) continue; var px = c + Math.cos(a + f * 0.05) * rr, py = c + Math.sin(a + f * 0.05) * rr - f * (1 + hash(k, 9)); if (k % 3 === 0) paper(P, px, py, a + f * 0.6, (f * 2 + k) & 7, false, false); else { P.dot(px, py, 0.9, k % 2 ? WHITE[3] : (ans ? GOLD[3] : RED[4])); P.set(px + ((f + k) & 1 ? 1 : -1), py + 1, k % 2 ? WHITE[1] : RED[3]); } }
    if (f < 2) { P.dot(c, c, 7 - f * 3, WHITE[3]); for (k = 0; k < 8; k++) P.line(c, c, c + Math.cos(k / 8 * TAU) * (14 + f * 8), c + Math.sin(k / 8 * TAU) * (14 + f * 8), 0.3, k & 1 ? GOLD[2] : WHITE[3]); }
    return P;
  }
  // 鳥居（正面）：f 0 ~ 5 從地裡一節一節升起來；h 高矮。faint = 滿層時身後那一座（只有淡淡的輪廓，f 0 ~ 3 是光在柱子上走）
  var TORII = 6;
  function torii(f, faint) {
    var W = faint ? 46 : 32, H = faint ? 38 : 28, P = Pix(W, H), up = faint ? H : Math.round(H * [0.18, 0.4, 0.62, 0.84, 1.0, 1.0][f]), y0 = H - up, m = W / 2 - 0.5, px = Math.round(W * 0.29), i, y;
    function at(x, y1, c, al) { y1 += y0; if (y1 < H) P.set(x, y1, c, al); }
    if (faint) {
      for (i = -m; i <= m; i++) { y = Math.round(i * i / 110); at(m + i, 4 - y + 2, (i + f * 6 + 40) % 24 < 5 ? WHITE[3] : GOLD[2], 175); if (Math.abs(i) < m - 2) at(m + i, 7 - y + 1, GOLD[1], 120); }
      for (i = -px - 3; i <= px + 3; i++) at(m + i, 14, GOLD[2], 150);
      for (y = 8; y < H; y++) for (i = -1; i <= 1; i += 2) { var lit = (y + (i > 0 ? 7 : 0) + f * 7) % 28 < 6; at(m + i * px, y, lit ? WHITE[3] : GOLD[2], lit ? 220 : 165); at(m + i * (px + 2), y, lit ? GOLD[3] : GOLD[1], lit ? 180 : 100); }
      at(m, 9, WHITE[3], 190); at(m, 10, WHITE[3], 190); at(m, 11, GOLD[2], 190); at(m, 12, GOLD[2], 190); return P;
    }
    for (y = 6; y < H; y++) for (i = -1; i <= 1; i += 2) { at(m + i * px - 1, y, WOOD[1]); at(m + i * px, y, WOOD[2]); at(m + i * px + 1, y, i > 0 ? WOOD[0] : WOOD[3]); }
    for (i = -px - 4; i <= px + 4; i++) { at(m + i, 11, WOOD[2]); at(m + i, 12, WOOD[0]); }
    for (i = -m; i <= m; i++) { y = 3 - Math.round(i * i / 100); at(m + i, y, HELL[0]); at(m + i, y + 1, HELL[1]); at(m + i, y + 2, WOOD[3]); at(m + i, y + 3, WOOD[1]); }
    at(m, 8, HELL[0]); at(m, 9, GOLD[2]); at(m, 10, GOLD[1]);
    for (i = 0; i < (f < 5 ? 7 : 0); i++) P.dot(m + (i % 2 ? 1 : -1) * px + (hash(i, f) - 0.5) * 9, H - 2 - hash(f, i) * 4, 1, i & 1 ? '#5a4a48' : '#8a7670');      // 掀起來的土
    return P.ink(HELL[0]);
  }

  // ---------------------------------------------------------------- 御幣的弧（普攻）
  // 一次揮擊：紙垂甩出去的帶子。q = 24 個方向、f 0 ~ 4、sd 揮的方向、fin 第三下（往前推）、r 半徑、evil 荒魂（燃燒）
  var WHIP = 5;
  function whip(q, f, sd, fin, r, evil) {
    var n = r * 2 + 16, P = Pix(n, n), c = n / 2 - 0.5, a0 = q / 24 * TAU, k, i, half = fin ? 0.52 : 0.96, lead = [0.35, 0.8, 1, 1, 1][f], tail = [0, 0.1, 0.42, 0.7, 0.88][f];
    for (k = 0; k < 2; k++) {                              // 兩串紙垂各拖一道鋸齒的帶子
      var R = r - 2 - k * 9 - (fin ? 0 : f), N = Math.ceil(R * half * 2.2);
      for (i = 0; i <= N; i++) {
        var u = i / N; if (u < tail || u > lead) continue;
        var a = a0 + sd * (u * 2 - 1) * half, z = ((u * 11 + k * 0.5) % 1), rr = R + (z < 0.5 ? z : 1 - z) * 9 - 2, w = (1.8 - k * 0.5) * Math.sin(Math.min(1, (u - tail) / (lead - tail + 0.001)) * 2.4 + 0.3), j;
        for (j = -w; j <= w; j += 0.5) P.set(c + Math.cos(a) * (rr + j), c + Math.sin(a) * (rr + j), evil ? (j > w * 0.3 ? HELL[5] : (j > -w * 0.4 ? HELL[4] : HELL[2])) : (j > 0 ? WHITE[3] : (((u * 11 + k) | 0) & 1 ? WHITE[2] : WHITE[1])));
      }
    }
    for (k = 0; k < 7; k++) { var u2 = tail + (lead - tail) * hash(k, q), b = a0 + sd * (u2 * 2 - 1) * half, r2 = r - 14 + hash(k, f) * 17; if (f < 4) P.dot(c + Math.cos(b) * r2, c + Math.sin(b) * r2, evil && k & 1 ? 1 : 0.4, evil ? HELL[5 + (k & 1)] : (k & 1 ? RED[2] : GOLD[2])); }
    return P;
  }
  // 飛出去的紙垂（15×15，朝 q = 16 個方向）0 ~ 3 翻動
  function shide(q, f, evil) {
    var P = Pix(17, 17), a = q / 16 * TAU, c = Math.cos(a), s = Math.sin(a), i, p, o;
    for (i = 0; i < 4; i++) for (p = 0; p < 3; p += 0.5) for (o = -1.4; o <= 1.4; o += 0.5) { var l = 5.5 - i * 3 - p, t = o + ((i + (f >> 1)) & 1 ? 1.1 : -1.1) * (f & 1 ? 0.6 : 1); P.set(8 + l * c - t * s, 8 + l * s + t * c, evil ? HELL[[7, 6, 5, 3][i]] : (i & 1 ? WHITE[1] : WHITE[3])); }
    P.set(8 + 6 * c, 8 + 6 * s, evil ? HELL[4] : RED[2]); return P.ink(evil ? HELL[1] : INK);
  }

  // ---------------------------------------------------------------- 荒魂：烈焰
  // 一撮地上的火（17×22，底在下緣）v 0 ~ 2 高矮、f 0 ~ 5。黑色的外焰、赤紅的火身，芯是白的
  var FIRE = 6;
  function flame(v, f) {
    var H = [20, 15, 11][v], P = Pix(17, 22), y, x;
    for (y = 0; y < H; y++) {
      var u = y / H, w = (1 - u) * (1.05 + 0.25 * Math.sin(u * 7 + f)) * (v === 2 ? 4.4 : 6) * (u < 0.12 ? 0.8 : 1), cx = 8 + Math.sin(u * 4.4 - f / FIRE * TAU + v * 2) * 2.6 * u;
      for (x = -Math.ceil(w); x <= w; x++) { if (Math.abs(x) > w) continue; var k = Math.abs(x) / (w + 0.01) + u * 0.62; P.set(cx + x, 21 - y, k > 1.16 ? HELL[1] : (k > 0.86 ? HELL[3] : (k > 0.56 ? HELL[4] : (k > 0.3 ? HELL[5] : HELL[6])))); }
    }
    for (x = 0; x < 3; x++) { y = H + ((f * 2 + x * 3) % 7) - 3; P.set(8 + Math.sin(f + x * 2) * 4, 21 - y, x ? HELL[4] : HELL[5]); }
    return P;
  }
  // 森羅炎象的斬擊（半解析度）0 ~ 6：一道火牆從一邊掃到另一邊，前緣是白的，拖著黑煙和火舌
  var SLASH = 7;
  function homura(q, f, range, arc) {
    var R = range / 2 + 4, n = Math.ceil(R * 2 + 6), P = Pix(n, n, 2), c = n / 2 - 0.5, a0 = q / 24 * TAU, half = arc * Math.PI / 360 + 0.05, x, y, lead = [-0.4, 0.3, 0.92, 1.1, 1.2, 1.3, 1.4][f], wid = [0.5, 0.95, 1.5, 1.5, 1.2, 0.9, 0.6][f], reach = [0.6, 0.86, 1, 1.02, 1.04, 1.05, 1.06][f];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.hypot(dx, dy) / R; if (d < 0.12 || d > reach) continue;
      var da = Math.atan2(dy, dx) - a0; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; if (Math.abs(da) > half) continue;
      var u = da / half, b = (lead - u) / wid, t = hash((d * 22 + f) | 0, ((da + 4) * 16) | 0) * 0.34, e = b + t + (1 - d) * 0.3; if (b < 0 || e > 1.12) continue;
      if (f > 3 && hash(x + f * 7, y) < (f - 3) * 0.22) continue;
      P.set(x, y, e < 0.16 ? HELL[7] : (e < 0.34 ? HELL[6] : (e < 0.54 ? HELL[5] : (e < 0.76 ? HELL[4] : (e < 0.95 ? HELL[3] : HELL[1])))));
    }
    return P;
  }
  // 地上燒焦的扇形（半解析度）
  function burnt(q, range, arc) {
    var R = range / 2, n = Math.ceil(R * 2 + 6), P = Pix(n, n, 2), c = n / 2 - 0.5, a0 = q / 24 * TAU, half = arc * Math.PI / 360, x, y;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) { var dx = x - c, dy = y - c, d = Math.hypot(dx, dy), da = Math.atan2(dy, dx) - a0; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))); if (d > R || d < 4 || da > half) continue; var h = hash(x >> 1, y >> 1); if (d > R - 2 || da > half - 1.6 / d) P.set(x, y, h > 0.4 ? HELL[4] : HELL[3], 220); else if (h > 0.3) P.set(x, y, h > 0.93 ? HELL[4] : (h > 0.82 ? HELL[2] : HELL[0]), h > 0.82 ? 200 : 130); }
    return P;
  }
  // 身上的黑紅的火（31×33）0 ~ 5
  function scorch(f) {
    var P = Pix(31, 33), k, i, F = [flame(2, f), flame(1, (f + 2) % 6), flame(2, (f + 4) % 6)];
    for (k = 0; k < 3; k++) for (i = 0; i < 17 * 22; i++) if (F[k].d[i * 4 + 3]) { var x = (i % 17) + [-1, 7, 15][k], y = ((i / 17) | 0) + [9, 4, 10][k], o = (y * 31 + x) * 4; if (x < 0 || x > 30 || y > 32) continue; P.d[o] = F[k].d[i * 4]; P.d[o + 1] = F[k].d[i * 4 + 1]; P.d[o + 2] = F[k].d[i * 4 + 2]; P.d[o + 3] = 255; }
    return P;
  }

  // ---------------------------------------------------------------- 荒魂：無我
  // 一刀（白、邊上帶一點黑紅）：q 24 個方向、f 0 ~ 3
  var CUT = 4;
  function cut(q, f, sd, r) {
    var n = r * 2 + 10, P = Pix(n, n), c = n / 2 - 0.5, a0 = q / 24 * TAU, i, N = Math.ceil(r * 2.6), lead = [0.55, 1, 1, 1][f], tail = [0, 0.05, 0.4, 0.75][f];
    for (i = 0; i <= N; i++) { var u = i / N; if (u < tail || u > lead) continue; var a = a0 + sd * (u * 2 - 1) * 0.92, w = Math.sin((u - tail) / (lead - tail + 0.01) * Math.PI) * [4, 5, 3, 1.4][f] + 0.3, j; for (j = -w; j <= w * 0.5; j += 0.5) P.set(c + Math.cos(a) * (r + j), c + Math.sin(a) * (r + j), j > -w * 0.55 ? '#ffffff' : (j > -w * 0.8 ? RED[3] : HELL[1])); }
    return P;
  }
  // 留在空中的白痕：空間裂開一道縫。q = 48 個方向（一半就轉一圈）、f 0 裂開、1 2 停著（裡面的星屑在動）、3 4 合起來
  var SCAR = 5;
  function scar(q, f, L) {
    var n = L + 12, P = Pix(n, n), c = n / 2 - 0.5, a = q / 48 * Math.PI, i, j, h = L / 2;
    for (i = -h; i <= h; i += 0.5) { var u = Math.abs(i) / h, w = (1 - u * u) * [1.4, 3, 2.7, 1.7, 0.6][f] + 0.2; if (f === 4 && hash(i * 2 | 0, 3) < 0.35) continue; for (j = -w - 1; j <= w + 1; j += 0.5) { var o = Math.abs(j), k = o > w ? (j > 0 ? HELL[2] : HELL[0]) : (o > w * 0.45 || w < 1 ? '#ffffff' : (hash((i + f * 5) | 0, j * 2 | 0) > 0.8 ? '#ffffff' : '#e9e2f4')); P.set(c + Math.cos(a) * i - Math.sin(a) * j, c + Math.sin(a) * i + Math.cos(a) * j, k, o > w ? 190 : 255); } }
    return P;
  }

  // ---------------------------------------------------------------- 荒魂：三千大世界
  // 腳下的神龕（半解析度）f 0 ~ 5 一圈一圈展開、6 = 全部打開；glow 0 ~ 3 蓄力到幾成（紋路越來越紅）
  var SHRINE = 6;
  function shrine(r, f, glow) {
    var R = r / 2, n = Math.ceil(R * 2 + 8), P = Pix(n, n, 2), c = n / 2 - 0.5, x, y, open = Math.min(1, (f + 1) / SHRINE), k, L = [HELL[2], '#7d1118', HELL[3], '#dc2a24'][glow];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.hypot(dx, dy); if (d > R * open) continue;
      var a = (Math.atan2(dy, dx) / TAU + 1) % 1, seg = (a * 8) % 1, m = d / R, col = null, al = 165;
      if (d > R * open - 1.6) { col = f < SHRINE ? HELL[6] : HELL[4]; al = 255; }
      else if (m > 0.86) { col = ((a * 48) | 0) & 1 ? HELL[1] : HELL[0]; if (Math.abs(m - 0.875) < 0.013) { col = L; al = 235; } al = Math.max(al, 200); }
      else if (Math.abs(m - 0.62) < 0.012 || Math.abs(m - 0.3) < 0.02) { col = L; al = 230; }
      else if (m > 0.62) { col = (Math.abs(seg - 0.5) < 0.02 / m + 0.012) ? L : (Math.abs(seg - 0.5) > 0.44 ? HELL[1] : HELL[0]); if (Math.abs(((m - 0.62) / 0.24) - Math.abs(seg - 0.5) * 2) < 0.07) { col = L; al = 220; } }
      else if (m > 0.3) { var p = Math.abs(dx), q = Math.abs(dy); col = ((p | 0) % 6 === 0 || (q | 0) % 6 === 0) ? HELL[2] : HELL[0]; if (glow > 1 && (p | 0) % 6 === 0 && (q | 0) % 6 === 0) col = HELL[3]; }
      else { col = HELL[1]; if (Math.abs(seg - 0.5) < 0.09 && d > 4) col = L; }
      P.set(x, y, col, al);
    }
    for (k = 0; k < 8 * open; k++) paper(P, c + Math.cos(k / 8 * TAU) * R * 0.46, c + Math.sin(k / 8 * TAU) * R * 0.46, k / 8 * TAU, 0, true, false);
    return P;
  }
  // 從天上降下來的一束絲線（22×(H)），底端收在被綁的人身上。f 0 ~ 2 落下、3 ~ 6 繃著顫動、7 8 一根一根斷掉
  var THREAD = 9;
  function threads(f) {
    var H = 132, P = Pix(27, H), k, y, dn = f < 3 ? [0.35, 0.72, 1][f] : 1;
    for (k = 0; k < 5; k++) { var x0 = 2 + k * 5.6, cutAt = f > 6 ? hash(k, f) * H * (f === 8 ? 0.45 : 0.9) : H; for (y = 0; y < H * dn && y < cutAt; y++) { var u = y / H, x = x0 + (13 - x0) * u * u + Math.sin(u * 9 + k * 2 + f * 2.1) * (1 - u) * (f > 2 ? 0.9 : 0.3); P.set(x, y, (y * 3 + k * 17 + f * 11) % 46 < 5 ? RED[4] : (k & 1 ? RED[2] : RED[3]), Math.min(y * 7, 205)); } }
    return P;
  }
  // 纏在身上的絲線（38×32）0 ~ 3
  function bound(f) {
    var P = Pix(38, 32), k, i;
    for (k = 0; k < 4; k++) for (i = 0; i < 80; i++) { var a = i / 80 * TAU, x = 19 + Math.cos(a) * (13.5 - (k & 1)), y = 9 + k * 4.6 + Math.sin(a) * (3 + (k & 1)) + Math.sin(a * 3 + f * 1.57 + k) * 0.7; if (Math.sin(a) < -0.2 && (i & 1)) continue; P.set(x, y, (i + f * 9 + k * 13) % 34 < 5 ? RED[4] : (Math.sin(a) > 0 ? RED[3] : RED[1])); if (Math.sin(a) > 0) P.set(x, y + 1, RED[0], 200); }
    return P;
  }
  // 第一斬（半解析度）0 ~ 7：火焰繞著整個圈橫掃一圈，越外面越旺
  var SWEEP = 8;
  function sweep(r, f, q) {
    var R = r / 2 + 3, n = Math.ceil(R * 2 + 4), P = Pix(n, n, 2), c = n / 2 - 0.5, a0 = q / 24 * TAU, x, y, head = [0.24, 0.55, 0.86, 1.08, 1.2, 1.3, 1.4, 1.5][f];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.hypot(dx, dy) / R; if (d > 1 || d < 0.1) continue;
      var u = ((Math.atan2(dy, dx) - a0) / TAU + 2) % 1, b = head - u; if (b < 0) continue;
      var h = hash((u * 60) | 0, (d * 14 + f) | 0), e = b * 1.6 + h * 0.3 + (1 - d) * 0.42; if (e > 1.15 || (f > 4 && hash(x, y + f) < (f - 4) * 0.24)) continue;
      P.set(x, y, e < 0.14 ? HELL[7] : (e < 0.3 ? HELL[6] : (e < 0.5 ? HELL[5] : (e < 0.74 ? HELL[4] : (e < 0.96 ? HELL[3] : HELL[1])))));
    }
    return P;
  }
  // 第二斬（半解析度）0 ~ 5：重力壓下來——暗下去的一塊、往中間擠的圈、往下的白線；6 = 留在地上的塌陷和裂縫
  var PRESS = 6;
  function press(r, f) {
    var R = r / 2, n = Math.ceil(R * 2 + 8), P = Pix(n, n, 2), c = n / 2 - 0.5, x, y, k, i;
    if (f < PRESS) {
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) { var d = Math.hypot(x - c, y - c); if (d > R) continue; if ((x + y) & 1 || f < 2) P.set(x, y, HELL[0], [90, 170, 190, 150, 110, 70][f]); var q = (d / R * 5 + f * 0.8) % 1; if (q < 0.1 && f > 0) P.set(x, y, f < 3 ? HELL[7] : HELL[4], f < 3 ? 230 : 150); }
      for (k = 0; k < 40; k++) { var a = hash(k, 1) * TAU, rr = Math.sqrt(hash(k, 2)) * R * 0.94, px = c + Math.cos(a) * rr, py = c + Math.sin(a) * rr, l = [4, 13, 10, 6, 3, 0][f]; for (i = 0; i < l; i++) P.set(px, py - l + i, i > l - 3 ? '#ffffff' : HELL[4], 230); }
      return P;
    }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) { var d2 = Math.hypot(x - c, y - c) / R; if (d2 > 1) continue; if (d2 > 0.95) P.set(x, y, y > c ? HELL[2] : HELL[0], 200); else if (d2 > 0.9) P.set(x, y, HELL[0], 150); else if (((x + y) & 1) && d2 > 0.5) P.set(x, y, HELL[0], 90); }
    for (k = 0; k < 11; k++) { var b = k / 11 * TAU + hash(k, 3) * 0.4, qx = c, qy = c, m = 6 + hash(k, 4) * 5; for (i = 0; i < m; i++) { b += (hash(k, i) - 0.5) * 0.9; var wx = qx + Math.cos(b) * R / 10, wy = qy + Math.sin(b) * R / 10; if (Math.hypot(wx - c, wy - c) > R - 2) break; P.line(qx, qy, wx, wy, i < 3 ? 0.8 : 0.3, HELL[0]); P.line(qx + 1, qy + 1, wx + 1, wy + 1, 0, i < 4 ? HELL[4] : HELL[2]); qx = wx; qy = wy; } }
    return P;
  }
  // 跪倒：頭上往下壓的三個箭形（27×18）0 ~ 3
  function weight(f) { var P = Pix(27, 20), k, i; for (k = 0; k < 3; k++) { var y = ((k * 6 + f * 1.5) % 18) - 2; for (i = -9 + k; i <= 9 - k; i++) { P.set(13 + i, y + 6 - Math.abs(i) * 0.5, k === 0 ? '#ffffff' : HELL[4]); P.set(13 + i, y + 7 - Math.abs(i) * 0.5, HELL[2]); } } return P; }

  // ---------------------------------------------------------------- 森羅：隔著牆的光點、陷阱的封條
  function mote(f) { var P = Pix(13, 13), k, r = [2, 2.6, 3, 2.6][f]; P.dot(6, 6, r + 2, GOLD[2], 60); P.dot(6, 6, r, GOLD[2], 130); P.dot(6, 6, 1, WHITE[3], 230); for (k = 0; k < 4; k++) { var a = k / 4 * TAU + (f & 1) * 0.4; P.set(6 + Math.cos(a) * (r + 2), 6 + Math.sin(a) * (r + 2), GOLD[3], 190); } return P; }
  function seal(f) { var P = Pix(23, 23), k; for (k = 0; k < 4; k++) P.ring(11, 11, 10, 1, RED[3], 235, (k + (f % 4) / 4 + 0.1) / 4 % 1, Math.min(1, (k + (f % 4) / 4 + 0.1) / 4 % 1 + 0.14)); paper(P, 11, 11, -0.9, [0, 0, 1, 0][f & 3], false, true); P.line(7, 7, 15, 15, 0.5, RED[2]); P.line(15, 7, 7, 15, 0.5, RED[2]); return P; }
  // 詠唱、蓄力的時候往身邊聚的一圈字（60×60）0 ~ 5；evil = 荒魂
  function chant(f, evil) { var P = Pix(64, 64), k, i, a, c = 31.5, R = 29 - f * 1.4; for (k = 0; k < 12; k++) { a = k / 12 * TAU + f * 0.1; var x = c + Math.cos(a) * R, y = c + Math.sin(a) * R; for (i = 0; i < 5; i++) P.set(x + (hash(k, i) * 5 | 0) - 2, y + i - 2, evil ? HELL[4] : (k & 1 ? RED[2] : GOLD[2]), 230); P.line(x - 2, y - 2 + (k % 3), x + 2, y - 2 + (k % 3), 0, evil ? HELL[6] : WHITE[3]); } return P; }

  // HUD 的一格「供奉」（7×13）：0 空的、1 有、2 滿層（金色）；evil = 荒魂
  function pip(k, evil) { var P = Pix(7, 13), x, y; for (y = 0; y < 13; y++) for (x = 0; x < 7; x++) { var e = x === 0 || x === 6 || y === 0 || y === 12; P.set(x, y, e ? INK : (k === 0 ? '#2e2e3a' : (evil ? HELL[k === 2 ? 5 : 4] : (k === 2 ? GOLD[2] : WHITE[2])))); } if (k) { P.rect(3, 3, 1, 7, evil ? HELL[1] : RED[2]); P.rect(2, 4, 3, 1, evil ? HELL[1] : RED[2]); P.rect(2, 8, 3, 1, evil ? HELL[1] : RED[2]); } return P; }
  return {
    Pix: Pix, hash: hash, paper: paper, WHITE: WHITE, RED: RED, GOLD: GOLD, HELL: HELL, WOOD: WOOD,
    ward: ward, WARD: WARD, wardBreak: wardBreak, BREAK: BREAK, tap: tap, TAP: TAP, dance: dance, DANCE: DANCE, clean: clean, CLEAN: CLEAN, harae: harae, HARAE: HARAE, torii: torii, TORII: TORII,
    whip: whip, WHIP: WHIP, shide: shide, flame: flame, FIRE: FIRE, homura: homura, SLASH: SLASH, burnt: burnt, scorch: scorch, cut: cut, CUT: CUT, scar: scar, SCAR: SCAR,
    shrine: shrine, SHRINE: SHRINE, threads: threads, THREAD: THREAD, bound: bound, sweep: sweep, SWEEP: SWEEP, press: press, PRESS: PRESS, weight: weight, mote: mote, seal: seal, chant: chant, pip: pip
  };
});
