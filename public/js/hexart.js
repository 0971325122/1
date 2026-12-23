/*
 * PIXEL ARENA - 魔彈射手特效用的像素圖（V0.16）：法陣、藍黑色的火、魔彈、彈道、爆開、心形標記、鎖鏈
 *
 * 全部是「一格一格算出來的影格」：法陣轉動的每一格都重新把線畫一次、火焰是小型的燃燒模擬跑出來的循環，不是拿一張圖去轉、去縮放、去淡入淡出。
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入。每個函式回傳一格 { w, h, ox, oy（原點在這一格裡的位置）, d（RGBA） }；
 * public/js/devilshot.js 第一次用到某一格才算、算好貼到 canvas 上存起來，之後每一幀只是貼圖。
 *
 *   circle(o)     法陣的一格。o = { r 半徑, k 壓扁多少（1 = 平放在地上、從正上方看；越小越側面）, phi 長軸朝哪個方向, f 第幾格, n 一圈循環幾格, p 展開幾成 0 ~ 1, tone 配色, rich 細節多寡 0 ~ 2 }
 *   strip(o)      一段斜的帶子（彈道、光束、虛線），沿著彈道一段一段接起來。o = { kind, ang, f }：回傳多 dx、dy（下一段往哪裡接）、len（一段多長）
 *   fire(o)       一整套循環的火焰影格（陣列）。o = { kind }；多給 f（第幾格）就只算那一格
 *   bolt(o)       飛行中的魔彈。o = { ang, f, tone }
 *   burst(o)      爆開的一格。o = { r, f, n, tone, seed }
 *   heart(f)      愛人的標記
 *   link(f)       碎掉的鎖鏈環
 *   bullet(kind)、chains(f)   HUD 用的子彈、纏住技能圖示的鎖鏈
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.HexArt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TAU = Math.PI * 2;
  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  // 藍黑色的火：由外到內 = 近黑、深藍黑、深藍、藍、淺藍、白
  var FIRE = ['#04060e', '#0c1534', '#1b3a96', '#3f6bff', '#94b8ff', '#f2f7ff'], FIREC = FIRE.map(hex);
  var RED = ['#0c0408', '#300a18', '#8a1026', '#ff2f45', '#ff9aa2', '#fff2f2'], REDC = RED.map(hex);
  // 法陣的配色：[主線（金）, 暗金, 副線（藍）, 暗藍, 亮點]
  var TONES = {
    main: ['#e9c25c', '#9a7428', '#5f8dff', '#2a4aa8', '#fff6d8'],
    dim: ['#8f7c4a', '#5c4f30', '#46609c', '#28386a', '#c8c4b0'],           // 還沒畫下去的預覽
    dark: ['#b8934a', '#6a5020', '#3a5ac8', '#1c2f74', '#f0e2b8'],          // 立體法陣背向玩家的那一層
    red: ['#ff5a5f', '#8a1026', '#5f8dff', '#2a4aa8', '#fff2f2']
  }, TONEC = {};
  for (var tn in TONES) TONEC[tn] = TONES[tn].map(hex);
  var INK = hex('#05070f');

  function hash(a, b, c) { var h = (a * 374761393 + b * 668265263 + (c || 0) * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function Pix(w, h, ox, oy) { this.w = w; this.h = h; this.ox = ox; this.oy = oy; this.d = new Uint8ClampedArray(w * h * 4); }
  Pix.prototype.put = function (x, y, c, a) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    var i = (y * this.w + x) * 4, d = this.d;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a === undefined ? 255 : a;
  };
  Pix.prototype.line = function (x0, y0, x1, y1, c, a) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy, e2;
    for (;;) { this.put(x0, y0, c, a); if (x0 === x1 && y0 === y1) return; e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  };
  // 外框：有畫東西的像素旁邊補一圈近黑色（亮的地板上也看得清楚細線）
  Pix.prototype.outline = function (a) {
    var w = this.w, h = this.h, d = this.d, m = new Uint8Array(w * h), x, y, i;
    for (i = 0; i < w * h; i++) m[i] = d[i * 4 + 3] ? 1 : 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x; if (m[i]) continue;
      if ((x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w])) { d[i * 4] = INK[0]; d[i * 4 + 1] = INK[1]; d[i * 4 + 2] = INK[2]; d[i * 4 + 3] = a; }
    }
    return this;
  };

  // ---------------------------------------------------------------- 法陣
  /*
   * 一個圓盤，照長軸方向 phi、壓扁程度 k 投影到畫面上，再把每一條線重新畫一次：
   *   外圈雙線（金、藍）、兩圈之間一圈會轉的符文、反方向轉的六芒星、六個角上的小圓、內圈和中間的眼。
   * 圖案每 60° 重複一次，所以轉 60° 切成 n 格就可以一直循環。p < 1 = 還在展開：外圈沿著圓周畫過去，接著六芒星的線從角上伸出來，最後點亮中心。
   */
  function circle(o) {
    var r = o.r, k = o.k === undefined ? 1 : o.k, phi = o.phi || 0, n = o.n || 12, f = o.f || 0, p = o.p === undefined ? 1 : o.p, T = TONEC[o.tone || 'main'], rich = o.rich === undefined ? (r >= 26 ? 2 : (r >= 15 ? 1 : 0)) : o.rich;
    var c = Math.cos(phi), s = Math.sin(phi), hw = Math.ceil(Math.sqrt(r * r * c * c + r * r * k * k * s * s)) + 3, hh = Math.ceil(Math.sqrt(r * r * s * s + r * r * k * k * c * c)) + 3;
    var P = new Pix(hw * 2 + 1, hh * 2 + 1, hw, hh), rot = TAU / 6 * (f % n) / n, i, j, a, q, m, A, B;
    // 圓盤上的一點（半徑 q、角度 a）→ 畫面
    function at(q, a) { var u = Math.cos(a) * q * r, v = Math.sin(a) * q * r * k; return [hw + u * c - v * s, hh + u * s + v * c]; }
    function near(a) { return Math.sin(a); }                       // 靠近自己的那一半（> 0）亮、遠的那一半暗：看得出是立起來的
    function ring(q, col, dim, from, to, gap) {
      var len = to - from, steps = Math.max(6, Math.ceil(Math.abs(len) * q * r * 1.25)), x;
      for (j = 0; j <= steps; j++) { a = from + len * j / steps; if (gap && (Math.floor(a / TAU * gap + 100) & 1)) continue; x = at(q, a); P.put(x[0], x[1], k < 0.95 && near(a) < -0.25 ? dim : col); }
    }
    function seg(q0, a0, q1, a1, col, part) { A = at(q0, a0); B = at(q1, a1); P.line(A[0], A[1], A[0] + (B[0] - A[0]) * part, A[1] + (B[1] - A[1]) * part, col); }
    var p1 = clamp01(p / 0.5), p2 = clamp01((p - 0.35) / 0.4), p3 = clamp01((p - 0.7) / 0.3);
    if (p2 > 0) {                                                  // 六芒星：兩個三角形，反方向轉
      for (i = 0; i < 6; i++) seg(0.82, -rot + i * TAU / 6, 0.82, -rot + (i + 2) * TAU / 6, i & 1 ? T[3] : T[2], p2);
      if (rich > 1) for (i = 0; i < 6; i++) seg(0.44, rot + i * TAU / 6, 0.82, rot + i * TAU / 6 + TAU / 12, T[3], p2);
    }
    if (p1 > 0) {
      ring(0.84, T[2], T[3], -Math.PI / 2, -Math.PI / 2 + TAU * p1);
      ring(1, T[0], T[1], Math.PI / 2, Math.PI / 2 + TAU * p1);
    }
    if (p2 > 0) {                                                  // 兩圈之間的符文：每 60° 一組（長畫、點、彎鉤）
      m = Math.floor(6 * p2 + 0.001);
      for (i = 0; i < m; i++) {
        a = rot + i * TAU / 6;
        A = at(0.88, a); B = at(0.97, a); P.line(A[0], A[1], B[0], B[1], T[4]);
        if (rich > 0) { A = at(0.92, a + TAU / 18); P.put(A[0], A[1], T[0]); A = at(0.88, a + TAU / 9); B = at(0.95, a + TAU / 9 + 0.05); P.line(A[0], A[1], B[0], B[1], T[0]); }
      }
      if (rich > 0) for (i = 0; i < m; i++) {                      // 六個角上的小圓
        a = -rot + i * TAU / 6; A = at(0.82, a); q = rich > 1 ? 2.4 : 1.4;
        for (j = 0; j < 10; j++) P.put(A[0] + Math.cos(j * TAU / 10) * q, A[1] + Math.sin(j * TAU / 10) * q * (k < 0.7 ? 0.7 : 1), T[0]);
        P.put(A[0], A[1], T[4]);
      }
    }
    if (p3 > 0) {
      ring(0.42, T[0], T[1], 0, TAU * p3);
      if (rich > 1) ring(0.36, T[2], T[3], 0, TAU * p3, 24);
      A = at(0, 0); P.put(A[0], A[1], T[4]);
      if (rich > 0) for (i = 0; i < 4; i++) { B = at(0.16, rot * 1.5 + i * TAU / 4); P.line(A[0], A[1], B[0], B[1], i & 1 ? T[2] : T[4]); }
      P.put(A[0], A[1], T[4]);
    }
    return P.outline(150);
  }
  // 地上的圓形影子（網點，級數越高越密）：r 半徑、k 壓扁、lv 1 ~ 4
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function shadow(o) {
    var r = o.r, k = o.k === undefined ? 1 : o.k, lv = o.lv || 1, h = Math.ceil(r * k), P = new Pix(r * 2 + 1, h * 2 + 1, r, h), x, y, d, th = [0, 2.2, 4.4, 6.6, 9][lv];
    for (y = 0; y <= h * 2; y++) for (x = 0; x <= r * 2; x++) {
      d = Math.sqrt((x - r) * (x - r) + (y - h) * (y - h) / (k * k)) / r; if (d > 1) continue;
      if (BAYER[(y & 3) * 4 + (x & 3)] < th * (d > 0.82 ? 1.35 : 1)) P.put(x, y, INK, 150);
    }
    return P;
  }

  // ---------------------------------------------------------------- 沿著彈道接起來的一段一段
  /*
   * kind：
   *   path   法陣射出去的路徑：藍色虛線夾著往前跑的金色箭頭（4 格循環）
   *   line   第七發魔彈的預告線：兩條細的金線、中間一串往前跑的菱形（6 格循環）
   *   streak 魔彈剛飛過去的光跡（4 格，越來越細、最後碎成火星）
   *   beam   第七發魔彈（5 格：整條白光 → 藍白 → 藍 → 被火咬碎 → 殘火）
   *   scorch 燒焦的彈道（3 格循環，縫裡的餘火一閃一閃）
   *   rstreak 掉頭那一發的光跡（紅芯）
   * 一段的長度 L 固定，圖案每 L 像素重複，接縫最多差一格像素。
   */
  var STRIP = { path: { L: 48, half: 4, n: 4 }, line: { L: 60, half: 7, n: 6 }, streak: { L: 64, half: 4, n: 4 }, rstreak: { L: 64, half: 4, n: 4 }, beam: { L: 96, half: 13, n: 5 }, scorch: { L: 72, half: 5, n: 3 } };
  function stripPix(kind, al, pe, f, o) {
    var L = STRIP[kind].L, q = Math.abs(pe), z, w, c, k, m;
    if (kind === 'path') {
      z = ((al - f * 3) % 12 + 12) % 12; m = ((al - f * 12) % 48 + 48) % 48;
      if (m < 6 && Math.abs(q - (5 - m) * 0.6) < 0.75) return col(o, TONEC.main[m > 3 ? 4 : 0], 255);      // 箭頭
      if (m >= 6 && m < 9 && q < 0.6) return col(o, TONEC.main[0], 255);
      if (z < 6 && q < 0.6) return col(o, TONEC.main[z < 2 ? 4 : 2], 235);
      if (z < 6 && q < 1.6) return col(o, INK, 130);
      return false;
    }
    if (kind === 'line') {
      z = ((al - f * 5) % 30 + 30) % 30;
      if (Math.abs(q - 5) < 0.6) return col(o, TONEC.main[(Math.floor(al / 3) + f) % 5 === 0 ? 4 : 1], 235);
      if (z < 10 && Math.abs(q + Math.abs(z - 5) * 0.6 - 3) < 0.7) return col(o, TONEC.main[2], 255);
      if (z < 10 && q + Math.abs(z - 5) * 0.6 < 1) return col(o, TONEC.main[4], 255);
      if (q < 0.6 && z >= 13 && z < 27) return col(o, TONEC.main[3], 220);
      return false;
    }
    if (kind === 'streak' || kind === 'rstreak') {
      c = kind === 'streak' ? FIREC : REDC; w = [2.7, 2.1, 1.5, 1.2][f];
      k = hash(Math.floor(((al % L) + L) % L / 3), f, 3);
      if (f > 1 && k < (f - 1) * 0.34) return false;
      w += (k - 0.5) * 0.9;
      if (q > w) return false;
      m = q / w; return col(o, c[f === 0 ? (m < 0.4 ? 5 : (m < 0.75 ? 4 : 2)) : (f === 1 ? (m < 0.4 ? 4 : (m < 0.8 ? 3 : 1)) : (m < 0.5 ? 3 : 1))], 255);
    }
    if (kind === 'beam') {
      z = ((al % L) + L) % L;
      k = hash(Math.floor(z / 4), f, 5) * 0.6 + hash(Math.floor(z / 8), f, 7) * 0.4;
      w = [11, 8.5, 7, 6, 4.5][f] + (k - 0.5) * [1.5, 3, 5, 6, 6][f];
      if (f >= 3 && hash(Math.floor(z / 3), Math.floor(pe / 3) + 9, f) < (f - 2) * 0.33) return false;
      if (q > w) return false;
      m = q / w;
      return col(o, FIREC[f === 0 ? (m < 0.62 ? 5 : (m < 0.8 ? 4 : (m < 0.92 ? 2 : 0))) : (f === 1 ? (m < 0.34 ? 5 : (m < 0.56 ? 4 : (m < 0.76 ? 3 : (m < 0.9 ? 2 : 0)))) : (f === 2 ? (m < 0.16 ? 5 : (m < 0.36 ? 4 : (m < 0.6 ? 3 : (m < 0.84 ? 1 : 0)))) : (f === 3 ? (m < 0.3 ? 3 : (m < 0.6 ? 2 : 0)) : (m < 0.35 ? 2 : (m < 0.7 ? 1 : 0)))))], 255);
    }
    if (kind === 'scorch') {
      z = ((al % L) + L) % L; k = hash(Math.floor(z / 5), 0, 11); w = 2.2 + k * 2.4;
      if (q > w) return false;
      m = Math.sin(z / L * TAU * 3) * 1.1;                          // 一道彎彎曲曲的裂縫
      if (Math.abs(pe - m) < 0.75) { c = hash(Math.floor(z / 6), f, 13); return col(o, FIREC[c > 0.72 ? 4 : (c > 0.35 ? 3 : 2)], 255); }
      return ((Math.round(al) + Math.round(pe)) & 1) && q > w - 1.4 ? false : col(o, FIREC[0], 185);
    }
    return false;
  }
  function col(o, c, a) { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = a; return true; }
  function strip(o) {
    var S = STRIP[o.kind], ca = Math.cos(o.ang), sa = Math.sin(o.ang), dx = ca * S.L, dy = sa * S.L, h = S.half + 1;
    var x0 = Math.floor(Math.min(0, dx) - h), y0 = Math.floor(Math.min(0, dy) - h), w = Math.ceil(Math.max(0, dx) + h) - x0 + 1, hh = Math.ceil(Math.max(0, dy) + h) - y0 + 1;
    var P = new Pix(w, hh, -x0, -y0), x, y, al, pe, q = [0, 0, 0, 0], i;
    for (y = 0; y < hh; y++) for (x = 0; x < w; x++) {
      al = (x + x0) * ca + (y + y0) * sa; if (al < -0.5 || al >= S.L + 0.5) continue;
      pe = -(x + x0) * sa + (y + y0) * ca; if (Math.abs(pe) > S.half + 0.7) continue;
      if (stripPix(o.kind, al, pe, o.f || 0, q)) { i = (y * w + x) * 4; P.d[i] = q[0]; P.d[i + 1] = q[1]; P.d[i + 2] = q[2]; P.d[i + 3] = q[3]; }
    }
    P.dx = dx; P.dy = dy; P.len = S.L;
    return P;
  }

  // ---------------------------------------------------------------- 火
  /*
   * 每一格都重新算：幾條火舌各自一長一短地竄（高度、左右扭動的相位都是這一格的函式），外圍近黑、往裡是深藍、藍、淺藍，根部中間是白的；尖端不時甩出一小塊火星往上飄。
   * 所有的動都是「n 格剛好一個循環」，所以第 n 格接得回第 0 格。
   * kind：
   *   body  身上燒著的火（11×17）　gun 槍管上的小火舌（7×11）　ground0 / ground / ground2 留在地上的火（13×17：剛竄起來、正旺、快熄了）
   *   edge  畫面邊緣的火（64 寬、左右接得起來，lv 0 ~ 6 越來越高）　heart 愛人標記後面的火（19×22）　red 反噬的紅火（11×17）
   * 火舌 = [離中間多遠, 高度, 根部半寬, 相位, 一個循環竄幾次]
   */
  var FIRES = {
    body: { w: 11, h: 17, n: 8, t: [[-2.6, 9, 2.4, 0.1, 1], [0.3, 14, 3, 0.45, 1], [3, 8, 2.2, 0.8, 2]] },
    gun: { w: 7, h: 11, n: 6, t: [[-1, 6, 1.5, 0.2, 1], [0.6, 9, 1.8, 0.7, 1]] },
    ground0: { w: 13, h: 17, n: 8, t: [[-2, 5, 2.2, 0.3, 1], [1.4, 7, 2.4, 0.8, 1]] },
    ground: { w: 13, h: 17, n: 8, t: [[-3.6, 8, 2.4, 0, 1], [-0.4, 14, 3.1, 0.4, 1], [3.4, 10, 2.5, 0.75, 1]] },
    ground2: { w: 13, h: 17, n: 8, t: [[-3, 3.6, 1.8, 0.1, 2], [0.4, 6, 1.9, 0.6, 1], [3.4, 3.2, 1.6, 0.9, 1]] },
    heart: { w: 19, h: 22, n: 8, t: [[-6, 11, 2.8, 0, 1], [-2.4, 18, 3.4, 0.3, 1], [2.2, 20, 3.4, 0.62, 1], [6, 12, 2.8, 0.85, 1]] },
    red: { w: 11, h: 17, n: 8, red: true, t: [[-2.6, 9, 2.4, 0.1, 1], [0.3, 14, 3, 0.45, 1], [3, 8, 2.2, 0.8, 2]] }
  };
  var EDGE_H = [9, 12, 15, 19, 23, 28, 34];
  function edgeTongues(lv) {                                       // 一段 64 px 裡的火舌：一長一短交錯，越旺越寬
    var H = EDGE_H[lv] - 2, n = [13, 12, 11, 10, 9, 8, 8][lv], out = [], i;
    for (i = 0; i < n; i++) out.push([(i + 0.5 + (hash(i, lv, 41) - 0.5) * 0.6) * 64 / n, H * (0.45 + 0.55 * hash(i, lv, 43)), 64 / n * (0.62 + 0.25 * hash(i, lv, 45)), hash(i, lv, 47), hash(i, lv, 49) < 0.3 ? 2 : 1]);
    return out;
  }
  function fire(o) {
    var kind = o.kind, E = kind === 'edge', lv = o.lv || 0, S = E ? { w: 64, h: EDGE_H[lv], n: 8, t: edgeTongues(lv) } : FIRES[kind];
    var w = S.w, h = S.h, n = S.n, pal = S.red ? REDC : FIREC, c = E ? 0 : (w - 1) / 2, out = [], f, x, y, i, T, H, ph, u, v, m, best, dx, sp;
    var one = o.f !== undefined, f0 = one ? ((o.f | 0) % n + n) % n : 0;      // 只要一格（第一次用到才算那一格，慢的裝置才不會一次算八格卡一下）
    for (f = f0; f < (one ? f0 + 1 : n); f++) {
      var P = new Pix(w, h, E ? 0 : (w >> 1), E ? 0 : h - 1), t = f / n;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        u = h - 1 - y; best = 0;
        for (i = 0; i < S.t.length; i++) {
          T = S.t[i]; ph = TAU * (t * T[4] + T[3]);
          H = T[1] * (0.74 + 0.26 * Math.sin(ph)); if (u > H + 5) continue;
          dx = x - c - T[0]; if (E) dx = ((dx + 32) % 64 + 64) % 64 - 32;
          dx -= Math.sin(u * 0.42 - TAU * t + T[3] * 9) * Math.min(2.6, u * 0.16);      // 往上走的扭動
          v = u / H;
          if (v < 1) { m = 1 - Math.abs(dx) / Math.max(0.5, T[2] * (1 - Math.pow(v, 1.5)) + 0.35); if (m > 0) { m = Math.min(1, m * 1.12) * (1 - v * 0.55) + 0.12; if (m > best) best = m; } }
          else {                                                   // 尖端甩出去的一小塊
            sp = (t * T[4] + T[3] + 0.25) % 1; if (Math.abs(u - (T[1] * 0.95 + sp * 5)) < 1.1 && Math.abs(dx) < 0.9 && sp < 0.7) best = Math.max(best, sp < 0.35 ? 0.62 : 0.4);
          }
        }
        if (E) best = Math.max(best, 0.95 - u * (0.3 - lv * 0.03));      // 貼著邊的那一條一直是亮的
        if (best <= 0.1) continue;
        P.put(x, y, pal[best > 0.97 ? 5 : (best > 0.82 ? 4 : (best > 0.6 ? 3 : (best > 0.44 ? 2 : (best > 0.28 ? 1 : 0))))], best <= 0.28 ? 215 : 255);
      }
      out.push(P);
    }
    return out;
  }
  // 把一格轉 90° 的倍數（畫面邊緣的火：上、左、右三邊）：q = 1 順時針 90°、2 = 180°、3 = 270°
  function turn(P, q) {
    var w = q & 1 ? P.h : P.w, h = q & 1 ? P.w : P.h, R = new Pix(w, h, 0, 0), x, y, i, j, k;
    for (y = 0; y < P.h; y++) for (x = 0; x < P.w; x++) {
      i = (y * P.w + x) * 4; if (!P.d[i + 3]) continue;
      j = q === 1 ? (x * w + (P.h - 1 - y)) : (q === 2 ? ((P.h - 1 - y) * w + (P.w - 1 - x)) : ((P.w - 1 - x) * w + y));
      for (k = 0; k < 4; k++) R.d[j * 4 + k] = P.d[i + k];
    }
    return R;
  }

  // ---------------------------------------------------------------- 飛行中的魔彈：尖的彈頭、往後拖的火（3 格，每一格火舌的形狀不一樣）
  function bolt(o) {
    var C = 26, P = new Pix(C * 2 + 1, C * 2 + 1, C, C), ca = Math.cos(o.ang), sa = Math.sin(o.ang), f = o.f || 0, pal = o.tone === 'red' ? REDC : FIREC, x, y, a, p, w, m, i;
    for (y = -C; y <= C; y++) for (x = -C; x <= C; x++) {
      a = x * ca + y * sa; p = -x * sa + y * ca;
      if (a > 6 || a < -24) continue;
      if (a > -4) w = a > 0 ? 3.1 * Math.sqrt(Math.max(0, 1 - a / 6.2)) : 3.1;
      else { m = (-4 - a) / 20; w = 3.4 * (1 - m) + 0.9 * Math.sin(a * 0.9 + f * 2.1) * m + (hash(Math.floor(a / 2) + 40, f, 21) - 0.5) * 1.8 * m; p += Math.sin(a * 0.45 + f * 2.09) * m * 1.7; }
      if (Math.abs(p) > w) continue;
      m = Math.abs(p) / Math.max(0.6, w); i = a > -4 ? (m < 0.5 ? 5 : (m < 0.82 ? 4 : 0)) : (a > -11 ? (m < 0.35 ? 5 : (m < 0.65 ? 4 : (m < 0.85 ? 3 : 0))) : (m < 0.3 ? 4 : (m < 0.6 ? 3 : (m < 0.82 ? 1 : 0))));
      P.put(x + C, y + C, pal[i]);
    }
    return P;
  }

  // ---------------------------------------------------------------- 爆開：白光 → 往外竄的火舌 → 只剩近黑的煙絲。每個方向的長短不一樣，每一格重新算
  function burst(o) {
    var r = o.r, n = o.n || 7, f = o.f || 0, sd = (o.seed || 0) * 97, pal = o.tone === 'red' ? REDC : FIREC, P = new Pix(r * 2 + 1, r * 2 + 1, r, r), t = (f + 1) / n, x, y, d, a, l, inn, m, i, N = 11, rays = [], q;
    for (i = 0; i < N; i++) rays.push([(i + (hash(i, 1, sd) - 0.5) * 0.7) * TAU / N, (0.5 + 0.5 * hash(i, 2, sd)) * (i % 3 ? 0.78 : 1), 0.2 + 0.16 * hash(i, 3, sd)]);
    for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) {
      d = Math.sqrt(x * x + y * y) / r; if (d > 1) continue;
      a = Math.atan2(y, x); l = 0.34;
      for (i = 0; i < N; i++) { q = Math.abs(((a - rays[i][0]) % TAU + TAU * 1.5) % TAU - Math.PI); if (q < rays[i][2]) { m = 0.34 + (rays[i][1] - 0.34) * (1 - q / rays[i][2]); if (m > l) l = m; } }      // 尖尖的火舌
      l *= Math.min(1, 0.4 + t * 1.1); inn = Math.max(0, (t - 0.34) / 0.66) * l * 1.04;
      if (d > l || d < inn) continue;
      if (t > 0.55 && hash(x >> 1, (y >> 1) + 40, sd + f) < (t - 0.5) * 1.2) continue;       // 後面幾格碎成一片一片
      m = (d - inn) / Math.max(0.02, l - inn); m = m * 0.72 + t * 0.6;
      P.put(x + r, y + r, pal[m < 0.34 ? 5 : (m < 0.52 ? 4 : (m < 0.76 ? 3 : (m < 0.96 ? 2 : (m < 1.1 ? 1 : 0))))]);
    }
    return P;
  }

  // ---------------------------------------------------------------- 愛人的標記：一顆被魔彈貫穿的心，背後燒著藍黑色的火（8 格；心每半輪跳一下——兩張不同大小的圖）
  var HEART = [[
    '....kk...kk......',
    '...kbbk.kbbk.....',
    '..kbssbkbbbbk....',
    '..kbsbbbbbbbk....',
    '.kkkkkkkkkkkkkkk.',
    'kdGGyyGGGGGyyWWwk',
    '.kkkkkkkkkkkkkkk.',
    '...kbbbbbbbk.....',
    '....kbbbbbk......',
    '.....kbbbk.......',
    '......kbk........',
    '.......k.........'
  ], [
    '...kkk...kkk.....',
    '..kbbbk.kbbbk....',
    '.kbsssbkbbbbbk...',
    '.kbssbbbbbbbbk...',
    '.kkkkkkkkkkkkkkk.',
    'kdGyyGGGGGyyWWwwk',
    '.kkkkkkkkkkkkkkk.',
    '..kbbbbbbbbbk....',
    '...kbbbbbbbk.....',
    '....kbbbbbk......',
    '.....kbbbk.......',
    '......kkk........'
  ]];
  var HPAL = { k: INK, b: FIREC[3], s: FIREC[5], G: hex('#c99a3a'), y: hex('#ffe7a0'), d: hex('#6a4a18'), W: hex('#dfe8ff'), w: hex('#ffffff') };
  var heartFire = null;
  function heart(f) {
    if (!heartFire) heartFire = fire({ kind: 'heart' });
    var P = new Pix(21, 26, 10, 25), F = heartFire[f % 8], big = (f % 8) < 2 ? 1 : 0, rows = HEART[big], x, y, i, c;
    for (y = 0; y < F.h; y++) for (x = 0; x < F.w; x++) { i = (y * F.w + x) * 4; if (F.d[i + 3]) P.put(x + 1, y, [F.d[i], F.d[i + 1], F.d[i + 2]], F.d[i + 3]); }
    for (y = 0; y < rows.length; y++) for (x = 0; x < rows[y].length; x++) { c = HPAL[rows[y].charAt(x)]; if (c) P.put(x + 2, y + 13, c); }
    return P;
  }
  // 沒有火的小心（邊緣的方向提示用）
  function heartSmall() {
    var rows = ['.kk.kk.', 'kbskbbk', 'kbbbbbk', '.kbbbk.', '..kbk..', '...k...'], P = new Pix(7, 6, 3, 3), x, y, c;
    for (y = 0; y < 6; y++) for (x = 0; x < 7; x++) { c = HPAL[rows[y].charAt(x)]; if (c) P.put(x, y, c); }
    return P;
  }
  // 自己本體的小圖示（寬簷帽，邊緣的方向提示用）
  function hatSmall() {
    var rows = ['...kkk...', '..kcCck..', '.kcCCcck.', 'kkGGGGGkk', 'kcccccCck', '.kkkkkkk.'], pal = { k: INK, c: hex('#2a2f45'), C: hex('#46598c'), G: hex('#e9c25c') }, P = new Pix(9, 6, 4, 3), x, y, c;
    for (y = 0; y < 6; y++) for (x = 0; x < 9; x++) { c = pal[rows[y].charAt(x)]; if (c) P.put(x, y, c); }
    return P;
  }
  // 箭頭（指向 ang）：3 格，尖端的亮點往前跑
  function arrow(o) {
    var P = new Pix(17, 17, 8, 8), ca = Math.cos(o.ang), sa = Math.sin(o.ang), T = TONEC.main, x, y, a, p;
    for (y = -8; y <= 8; y++) for (x = -8; x <= 8; x++) {
      a = x * ca + y * sa; p = Math.abs(-x * sa + y * ca);
      if (a > 6 || a < -5 || p > (6 - a) * 0.62 || p < (-1 - a) * 0.9) continue;
      P.put(x + 8, y + 8, a > 6 - (o.f || 0) * 3 - 3 && a < 6 - (o.f || 0) * 3 ? T[4] : (o.blue ? T[2] : T[0]));
    }
    return P.outline(230);
  }

  // ---------------------------------------------------------------- 碎掉的鎖鏈環：一個環在空中翻轉的 6 格（正面 → 側面 → 正面）
  function link(f) {
    var P = new Pix(9, 9, 4, 4), k = Math.abs(Math.cos(f / 6 * Math.PI)), T = TONEC.main, i, a, x, y;
    for (i = 0; i < 22; i++) { a = i / 22 * TAU; x = Math.cos(a) * 3.4; y = Math.sin(a) * 2.4 * k; P.put(4 + x, 4 + y, Math.sin(a) < 0 ? T[0] : T[1]); }
    P.put(4 + 3.4, 4, T[4]);
    return P.outline(230);
  }
  // 地面被打到的一小圈火星（傾洩魔彈的每一道光落地；5 格）
  function splash(f, seed) {
    var P = new Pix(23, 15, 11, 9), i, a, d, x, y, n = 9;
    if (f < 2) for (i = 0; i < 26; i++) { a = i / 26 * TAU; P.put(11 + Math.cos(a) * (3 + f * 3), 9 + Math.sin(a) * (1.6 + f * 1.5), FIREC[f ? 3 : 5]); }
    for (i = 0; i < n; i++) {
      a = -Math.PI * (0.08 + 0.84 * hash(i, seed, 31)); d = (4 + 7 * hash(i, seed, 33)) * (f + 1) / 5;
      x = 11 + Math.cos(a) * d; y = 9 + Math.sin(a) * d * 1.05 + (f * f) * 0.35;
      P.put(x, y, FIREC[Math.max(1, 5 - f - (i & 1))]); if (f < 3) P.put(x, y + 1, FIREC[Math.max(0, 3 - f)]);
    }
    if (f === 0) { P.put(11, 8, FIREC[5]); P.put(10, 8, FIREC[5]); P.put(12, 8, FIREC[5]); P.put(11, 7, FIREC[5]); P.put(11, 9, FIREC[4]); }
    return P;
  }

  // ---------------------------------------------------------------- HUD：剩幾發的子彈、纏住技能圖示的鎖鏈
  var STEEL = ['#0c0a12', '#3a3f55', '#6d748c', '#aab4c4', '#eef2f8'].map(hex);
  // 一顆子彈（7×12）。kind：0 射掉了（只剩空殼的輪廓）、1 魔彈（藍）、2 最後一發（紅）
  function bullet(kind) {
    var R = ['..ooo..', '..oWo..', '.oqWqo.', '.oaqqo.', '.oaaqo.', '.oAaao.', '.oyyYo.', '.oYYVo.', '.oyyYo.', '.oyyYo.', '.oYYVo.', '..ooo..'], F = kind === 2 ? REDC : FIREC, P = new Pix(7, 12, 0, 0), x, y, c;
    var M = kind ? { o: INK, W: F[5], q: F[4], a: F[3], A: F[2], y: hex('#e9c25c'), Y: hex('#9a7428'), V: hex('#6a5020') } : { o: STEEL[1], W: hex('#1b1e2b'), q: hex('#1b1e2b'), a: hex('#161822'), A: hex('#161822'), y: hex('#1b1e2b'), Y: hex('#161822'), V: hex('#161822') };
    for (y = 0; y < 12; y++) for (x = 0; x < 7; x++) { c = M[R[y].charAt(x)]; if (c) P.put(x, y, c); }
    return P;
  }
  // 纏在技能圖示上的鎖鏈（28×28）。f = 0 纏得緊緊的、-1 扯了一下（整條偏一格）、1 ~ 5 碎開飛散的五格
  function chains(f) {
    var n = 28, P = new Pix(n, n, 0, 0), L = [[-2, 5, 30, 23], [30, 5, -2, 23]], b, i, k, x, y, a, dx, dy, q, sh = f < 0 ? 1 : 0, br = f > 0 ? f : 0;
    for (b = 0; b < 2; b++) for (i = 0; i <= 11; i++) {
      k = i / 11; x = L[b][0] + (L[b][2] - L[b][0]) * k; y = L[b][1] + (L[b][3] - L[b][1]) * k + (b ? -sh : sh);
      if (br) {                                             // 一環一環往外飛，先飛的先不見
        if (hash(i, b, 41) < (br - 2) * 0.33) continue;
        dx = x - 14; dy = y - 14; a = Math.atan2(dy, dx) + (hash(i, b, 42) - 0.5) * 1.6; q = br * (1.6 + 2.6 * hash(i, b, 43)); x += Math.cos(a) * q; y += Math.sin(a) * q + br * br * 0.45;
      }
      x = Math.round(x); y = Math.round(y);
      if ((i + br) & 1) { P.put(x - 1, y, STEEL[2]); P.put(x, y, STEEL[3]); P.put(x + 1, y, STEEL[2]); P.put(x, y + 1, STEEL[1]); }                       // 側面的一環
      else { [[-1, -1, 3], [0, -1, 4], [1, -1, 3], [-2, 0, 3], [2, 0, 2], [-1, 1, 2], [0, 1, 1], [1, 1, 1]].forEach(function (o) { P.put(x + o[0], y + o[1], STEEL[o[2]]); }); }      // 正面的一環（中間是空的）
    }
    if (!br) {                                              // 中間的鎖
      var LK = ['..ggg..', '.g...g.', '.g...g.', 'yyyyyyy', 'yYYoYYy', 'yYYoYYy', 'yYYYYYy', 'VVVVVVV'], LM = { g: STEEL[3], y: hex('#fff6d8'), Y: hex('#e9c25c'), o: INK, V: hex('#9a7428') };
      for (y = 0; y < 8; y++) for (x = 0; x < 7; x++) { k = LM[LK[y].charAt(x)]; if (k) P.put(10 + x + 1, 10 + y + sh, k); }
    }
    return P.outline(255);
  }

  return { bullet: bullet, chains: chains, circle: circle, shadow: shadow, strip: strip, STRIP: STRIP, fire: fire, turn: turn, bolt: bolt, burst: burst, heart: heart, heartSmall: heartSmall, hatSmall: hatSmall, arrow: arrow, link: link, splash: splash,
    FIRE: FIRE, RED: RED, TONES: TONES, EDGE_H: EDGE_H, hash: hash };
});
