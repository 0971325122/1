/*
 * PIXEL ARENA - 環繞世界之蛇的站立角色圖（試做）：正面、背面、側面，256×256
 * （俯視的那一套在 serpent.js，兩套可以切換，見設定的「環繞世界之蛇的角色圖」）
 *
 * 看得到臉、豎瞳、長髮、大披風、長靴和全身。程式產生、沒有外部圖片，造型是原創的。
 *
 * 方向和俯視的 8 個方向同一套編號（0 右、順時針）：
 *   2 下 = 正面、6 上 = 背面、0 右／4 左 = 側面、1／3 斜下 = 側面低頭、5／7 斜上 = 側面抬頭
 *   朝左的圖是照同一個姿勢重新打光畫的（光一樣從畫面左上方來），不是把朝右的圖翻過來。
 *
 * 一格一格算（frame()），用到才算；這個檔案同時也是 Web Worker（檔尾的 onmessage），遊戲裡交給背景執行緒先算好。
 * 只算像素（不碰 canvas），Node 也能載入。姿勢 0 ~ 32 的編號和 PA.Serpent.POSE 一樣，後面多三格受傷（HURT 33 ~ 35）。
 *
 * 座標：單位 u（1 u = K 個像素），x 往前（正面、背面是畫面的左右）、y 往上，地面 = 0。
 * 一層一層畫，後畫的蓋住先畫的；最後描邊（每一節的邊用自己顏色的深色、最外圈用很深的藍黑）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.SerpentStand = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 256, N = CELL * CELL, K = 5.6, HU = 0.292, HP = HU * K, CX = 128, FY = 244;      // HU = 頭部的單位（1 = HP 個像素）      // FY = 地面（腳底）在格子裡的高度
  // 畫在畫面上時 SCALE 個圖的像素 = 1 個世界像素：站著約 48 個世界像素高。UP／LIFT／RING／FOOT 都是世界像素；腳底在玩家位置的下面 6
  var SCALE = 4, AX = 128, AY = 220, UP = 17, LIFT = 35, RING = 13, FOOT = (FY - AY) / SCALE;
  var POSE = { IDLE: 0, WALK: 6, KICKR: 14, KICKL: 18, POINT: 22, FALL: 27, HURT: 33 }, POSES = 36;
  var ACTS = { IDLE: { at: 0, n: 6 }, WALK: { at: 6, n: 8 }, KICKR: { at: 14, n: 4 }, KICKL: { at: 18, n: 4 }, POINT: { at: 22, n: 5 }, FALL: { at: 27, n: 6 }, HURT: { at: 33, n: 3 } };
  var SIDE = [1, 1, 0, -1, -1, -1, 0, 1], PITCH = [0, -1, 0, -1, 0, 1, 0, 1], TAU = 6.2832;

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(c, k) { return [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function v2(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }
  function rot(p, a) { var c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function hash(a, b) { var h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); }
  function bez(p, t) {
    var u = 1 - t; if (p.length === 2) return v2(p[0], p[1], t);
    return p.length === 4 ? [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]] : [u * u * p[0][0] + 2 * u * t * p[1][0] + t * t * p[2][0], u * u * p[0][1] + 2 * u * t * p[1][1] + t * t * p[2][1]];
  }

  // ---------------------------------------------------------------- 顏色：每一種六階（暗 → 亮），暗的偏靛、亮的偏青
  function mids(p) { p.m = []; for (var i = 0; i < 5; i++) p.m.push(mix(p[i], p[i + 1], 0.5)); return p; }      // 兩階中間再補一階，明暗才順
  function ramp(c, warm) { return mids(ramp6(c, warm)); }
  function ramp6(c, warm) { var D = warm ? [96, 44, 78] : [14, 12, 46], L = warm ? [255, 250, 240] : [176, 236, 255]; return [mix(mul(c, 0.42), D, 0.3), mix(mul(c, 0.6), D, 0.2), mix(mul(c, 0.8), D, 0.1), c, mix(mul(c, 1.16), L, 0.12), mix(mul(c, 1.3), L, 0.34)]; }
  var CC = {};
  function colorsOf(look) {
    var key = [look.skin, look.hair, look.lining, look.coat, look.trim, look.boots, look.accent, look.glow].join(); if (CC[key]) return CC[key];
    var skin = hex(look.skin || '#f0d9cc'), hair = hex(look.hair || '#23427e'), tip = hex(look.lining || '#37c2ad'), coat = hex(look.coat || '#1c2f66'), trim = hex(look.trim || '#3fb8a8'), boot = hex(look.boots || '#16203f'), scale = hex(look.accent || '#57d8c0'), glow = hex(look.glow || '#c8f26a'), W = [255, 255, 255];
    var C = {
      skin: mids([mix(mul(skin, 0.62), [120, 50, 90], 0.25), mix(mul(skin, 0.78), [150, 70, 100], 0.16), mix(mul(skin, 0.9), [210, 130, 130], 0.12), skin, mix(skin, W, 0.3), mix(skin, W, 0.55)]),
      coat: ramp(mul(coat, 1.12)), inner: ramp(mix(mul(coat, 0.5), [10, 40, 60], 0.3)), trim: ramp(trim), boot: ramp(mix(mul(boot, 1.5), coat, 0.18)), dress: ramp(mix(mul(coat, 0.72), [20, 74, 92], 0.42)), hose: ramp(mix(mul(boot, 1.25), [40, 36, 80], 0.3)), scale: ramp(scale), hair: []
    };
    for (var i = 0; i < 9; i++) C.hair.push(ramp(mix(mul(hair, 1.05), tip, clamp((i - 2.4) / 5.2, 0, 1))));
    C.shine = mix(hair, [150, 205, 255], 0.62); C.glow = glow; C.lash = mix(mul(hair, 0.32), [10, 8, 30], 0.4); C.out = [8, 10, 26];
    C.eye = { L: C.lash, l: mix(C.lash, hair, 0.4), W: [250, 255, 255], w: [226, 236, 244], v: [150, 170, 200], v2: [206, 218, 232], d: mul(mix(glow, [20, 110, 90], 0.62), 0.8), g: mix(glow, [70, 190, 110], 0.42), G: glow, h: mix(glow, W, 0.55), s: [10, 20, 30], k: C.skin[2], K: C.skin[1] };
    C.blush = mix(skin, [240, 124, 132], 0.42); C.blush2 = mix(skin, [240, 124, 132], 0.2); C.mouth = mix(skin, [150, 44, 70], 0.75); C.lip = mix(skin, [214, 100, 112], 0.5); C.gem = [C.eye.s, mix(glow, [30, 120, 80], 0.5), glow, C.eye.h];
    return (CC[key] = C);
  }

  // ---------------------------------------------------------------- 一格的畫布：顏色、第幾層
  function Frame(side) { this.s = side < 0 ? -1 : 1; this.c = new Uint8Array(N * 3); this.o = new Uint8Array(N); this.n = 0; this.lx = -0.62 * this.s; }
  Frame.prototype.layer = function () { return this.flat ? this.n : ++this.n; };      // flat = 畫在現在這一層上面、不另外描邊（五官、手指這種小東西）
  Frame.prototype.cell = function (p) { var x = CX + p[0] * K; return [Math.floor(this.s > 0 ? x : CELL - 0.001 - x), Math.floor(FY - p[1] * K)]; };
  Frame.prototype.put = function (x, y, col, o) {        // x 往前、y 往上，單位是像素
    x += CX; y = FY - 1 - y; if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    if (this.s < 0) x = CELL - 1 - x;
    var i = y * CELL + x; this.c[i * 3] = col[0]; this.c[i * 3 + 1] = col[1]; this.c[i * 3 + 2] = col[2]; this.o[i] = o || this.n;
  };
  Frame.prototype.tone = function (pal, nx, ny, bump) { var q = Math.round(clamp(2.55 + (nx * this.lx + ny * 0.74) * 1.75 + (bump || 0), 0, 5) * 2); return q & 1 && pal.m ? pal.m[q >> 1] : pal[(q + 1) >> 1]; };
  Frame.prototype.ink = function (m, nx, ny, bump) { return typeof m[0] === 'number' ? m : (m.length === 2 ? this.tone(m[0], nx, ny, (bump || 0) + m[1]) : this.tone(m, nx, ny, bump)); };
  // 一條會彎的管子（手、腿、一束頭髮）。r 是 t 的函式或 [頭, 尾]；mat(t 0 ~ 1, w 截面 -1 ~ 1, x, y) → 調色盤、[調色盤, 亮一點暗一點]、或單一顏色或 null
  Frame.prototype.tube = function (pts, r, mat, bump) {
    var o = this.layer(), Ln = 0, S = [], i, n, x, y, x0 = 999, x1 = -999, y0 = 999, y1 = -999, R = 0, fn = typeof mat === 'function', rf = typeof r === 'function' ? r : function (t) { return lerp(r[0], r[1], t); };
    for (i = 1; i < pts.length; i++) Ln += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]);
    n = clamp(Math.ceil(Ln * K / Math.max(1, Math.min(rf(0), rf(1), rf(0.5)) * K * 0.6)), 6, 80);
    for (i = 0; i <= n; i++) { var p = bez(pts, i / n), q = [p[0] * K, p[1] * K, Math.max(0.6, rf(i / n) * K)]; S.push(q); R = Math.max(R, q[2]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (y = Math.floor(y0 - R); y <= y1 + R; y++) { var cy = y + 0.5, row = [], ra = 999, rb = -999, j; for (i = 0; i <= n; i++) if (Math.abs(cy - S[i][1]) < S[i][2]) { row.push(i); ra = Math.min(ra, S[i][0] - S[i][2]); rb = Math.max(rb, S[i][0] + S[i][2]); }
     for (x = Math.floor(ra); x <= rb; x++) {      // 這一列只看碰得到的那幾段
      var cx = x + 0.5, bd = 1, bi = -1;
      for (j = 0; j < row.length; j++) { i = row[j]; var s = S[i], dx = cx - s[0], dy = cy - s[1], rr = s[2], d = dx * dx + dy * dy; if (d > rr * rr) continue; d = Math.sqrt(d) / rr; if (d <= bd) { bd = d; bi = i; } }
      if (bi < 0) continue;
      var b = S[bi], A = S[Math.max(0, bi - 1)], B = S[Math.min(n, bi + 1)], tx = B[0] - A[0], ty = B[1] - A[1], tl = Math.sqrt(tx * tx + ty * ty) || 1, nx = (cx - b[0]) / b[2], ny = (cy - b[1]) / b[2], w = (nx * -ty + ny * tx) / tl;
      var t = clamp((bi + ((cx - b[0]) * tx + (cy - b[1]) * ty) / tl / (Ln * K / n + 0.01)) / n, 0, 1), m = fn ? mat(t, w, x, y) : mat; if (!m) continue;
      this.put(x, y, this.ink(m, nx, ny, bump), o);
    } }
  };
  // 橢圓（可以轉）：mat(u, v, x, y) 的 u、v 是橢圓裡的位置 -1 ~ 1（沒轉之前）
  Frame.prototype.oval = function (C, rx, ry, a, mat, bump) {
    var o = this.layer(), R = Math.max(rx, ry) * K + 1, X = C[0] * K, Y = C[1] * K, x, y, fn = typeof mat === 'function';
    for (y = Math.floor(Y - R); y <= Y + R; y++) for (x = Math.floor(X - R); x <= X + R; x++) {
      var q = rot([x + 0.5 - X, y + 0.5 - Y], -a), u = q[0] / rx / K, v = q[1] / ry / K; if (u * u + v * v > 1) continue;
      var m = fn ? mat(u, v, x, y) : mat; if (m) this.put(x, y, this.ink(m, (x + 0.5 - X) / R, (y + 0.5 - Y) / R, bump), o);
    }
  };
  // 一片平滑的形狀（點用曲線接起來）：mat(nx, ny) 的位置是外框裡的 -1 ~ 1
  Frame.prototype.shape = function (P, mat, bump) {
    var o = this.layer(), V = [], n = P.length, i, j, x, y, x0 = 999, x1 = -999, y0 = 999, y1 = -999, fn = typeof mat === 'function';
    for (i = 0; i < n; i++) { var a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n]; for (j = 0; j < 9; j++) { var t = j / 9, t2 = t * t, t3 = t2 * t, f = function (k) { return K * 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3); }; var q = [f(0), f(1)]; V.push(q); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } }
    for (y = Math.floor(y0); y <= y1; y++) for (x = Math.floor(x0); x <= x1; x++) {
      var cx = x + 0.5, cy = y + 0.5, inn = false; for (i = 0, j = V.length - 1; i < V.length; j = i++) if ((V[i][1] > cy) !== (V[j][1] > cy) && cx < (V[j][0] - V[i][0]) * (cy - V[i][1]) / (V[j][1] - V[i][1]) + V[i][0]) inn = !inn;
      if (!inn) continue;
      var nx = (cx - (x0 + x1) / 2) / ((x1 - x0) / 2), ny = (cy - (y0 + y1) / 2) / ((y1 - y0) / 2), m = fn ? mat(nx, ny, x, y) : mat; if (m) this.put(x, y, this.ink(m, nx * 0.8, ny * 0.8, bump), o);
    }
  };
  // 一片布：後緣 B、前緣 E 各是一條曲線（從上到下），中間照 fn(a 後 0 → 前 1, t 上 0 → 下 1) 上色；sag(a) = 下緣往下垂多少
  Frame.prototype.cloth = function (B, E, sag, fn) {
    var o = this.layer(), i, j, L = 0, H = 0; for (j = 0; j <= 4; j++) { var p = bez(B, j / 4), q = bez(E, j / 4); L = Math.max(L, Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])); }
    H = Math.abs(B[0][1] - B[B.length - 1][1]) + Math.abs(B[0][0] - B[B.length - 1][0]) + Math.abs(E[0][1] - E[E.length - 1][1]) * 0.3 + 2;
    var na = Math.ceil(L * K * 1.35), nt = Math.ceil(H * K * 1.35);
    for (j = 0; j <= nt; j++) { var t = j / nt, b = bez(B, t), e = bez(E, t); for (i = 0; i <= na; i++) { var a = i / na, c = fn(a, t); if (c) this.put(Math.floor(lerp(b[0], e[0], a) * K), Math.floor((lerp(b[1], e[1], a) - sag(a) * t * t) * K), c, o); } }
  };
  // 一小塊照字元畫的圖（眼睛）：C = 中心
  Frame.prototype.stamp = function (C, rows, pal, mirror) {
    var w = rows[0].length, h = rows.length, X = Math.round(C[0] * K - w / 2), Y = Math.round(C[1] * K + h / 2) - 1, x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var ch = rows[y].charAt(mirror ? w - 1 - x : x); if (ch !== '.' && pal[ch]) this.put(X + x, Y - y, pal[ch]); }
  };
  Frame.prototype.dot = function (p, col, w, h) { var X = Math.floor(p[0] * K), Y = Math.floor(p[1] * K); for (var y = 0; y < (h || 1); y++) for (var x = 0; x < (w || 1); x++) this.put(X + x, Y - y, col); };

  // ---------------------------------------------------------------- 材質
  // 一束頭髮：g0 → g1 = 從根到尾用第幾種顏色（0 深藍 ~ 8 青綠）；一絲一絲的深淺跟著 w 走
  function strands(C, g0, g1, seed, n, s0) {              // s0 = 頭髮的反光從 t 多少開始（沒有就不畫）
    n = (n || 8) * 1.05;
    return function (t, w) {
      var q = w * n * 0.5 + seed + Math.sin(t * 4 + seed) * 0.5, k = Math.floor(q), f = q - k, h = hash(k, seed);
      if (s0 !== undefined && t > s0 + h * 0.07 && t < s0 + 0.15 + h * 0.07 && Math.abs(w) < 0.86) return f < 0.24 ? C.hair[0][4] : C.shine;
      return [C.hair[clamp(Math.round(lerp(g0, g1, t) + (h - 0.5) * 1.5), 0, 8)], (f < 0.22 ? -1 : (f > 0.5 && f < 0.72 ? 0.45 : 0)) + (h > 0.72 ? 0.6 : (h < 0.2 ? -0.4 : 0))];
    };
  }
  // 魚鱗一樣的紋路：u、v 用「片」當單位，回傳 0 = 片裡、1 = 邊
  function scaleAt(u, v) { var r = Math.floor(v), x = u + (r & 1) * 0.5, fx = x - Math.floor(x) - 0.5, fy = v - r; return Math.abs(Math.sqrt(fx * fx * 3.4 + fy * fy) - 0.86) < 0.17 ? 1 : 0; }
  // 披風：folds 皺褶幾道、ph 皺褶的位置；e0 / e1 = 後緣、前緣要不要鑲邊（寬多少）
  function capeMat(F, C, folds, ph, e0, e1, wide) {
    return function (a, t) {
      var d = Math.min(1, t * 1.7), f = a * folds * TAU + ph + t * 0.9, s = Math.sin(f), nx = (a * 2 - 1) * 0.62 * F.s * -Math.sign(F.lx * F.s || 1) + Math.cos(f) * 0.6 * d, ny = 0.34 - t * 0.42;
      nx = (a * 2 - 1) * 0.62 + Math.cos(f) * 0.6 * d;
      if (t > 0.9) {                                       // 鑲邊：一排鱗片，下緣是一個一個圓弧
        var u = a * wide * 0.62, q = u - Math.floor(u) - 0.5, z = (t - 0.9) * 10, rim = 1 - q * q * 2.4; if (z > rim) return null;
        return F.tone(C.trim, nx * 0.9, 0.1, z > rim - 0.14 ? -1.5 : (z > rim - 0.3 ? 0.9 : (z < 0.14 ? 0.9 : (Math.abs(q) < 0.05 && z < 0.55 ? 0.7 : (Math.abs(q) > 0.44 ? -1 : -0.1)))));
      }
      if (t > 0.885) return F.tone(C.coat, nx, -0.5, -1.4);
      if (t > 0.872) return F.tone(C.trim, nx, 0, 0.2);
      if (e1 && a > 1 - e1) return F.tone(C.trim, nx * 0.4, 0.3, a > 1 - e1 * 0.35 ? 0.6 : -0.3);
      if (e0 && a < e0) return F.tone(C.trim, nx * 0.4, 0.3, a < e0 * 0.35 ? 0.6 : -0.3);
      var pat = t > 0.6 && scaleAt(a * wide * 0.55, (t - 0.6) * 15) ? 0.3 + (t - 0.6) * 1.6 : 0;
      return F.tone(C.coat, nx, ny, (s < -0.8 && t > 0.14 ? -1 : (s < -0.62 && t > 0.14 ? -0.5 : 0)) + pat);
    };
  }

  // ---------------------------------------------------------------- 零件
  var hose = function (C) { return function (t, w) { return [C.hose, Math.abs(w) < 0.25 ? 0.5 : 0]; }; };
  function bootMat(C, dk) {
    return function (t, w) {
      if (t < 0.12) return [C.trim, dk + (t < 0.03 ? 0.9 : (scaleAt(w * 1.8 + 3, t * 17) ? -0.9 : 0.1))];
      if (t < 0.145) return [C.boot, -1.6];
      if (t > 0.74 && t < 0.8) return Math.abs(w + 0.1) < 0.2 ? [C.trim, 1.2] : [C.trim, dk - 0.9];
      if (Math.abs(w) < 0.3 && t > 0.2 && t < 0.72) { var z = (t * 13) % 1, l = Math.abs(z * 2 - 1) * 0.3; if (Math.abs(Math.abs(w) - l) < 0.08) return [C.trim, dk - 0.8]; }      // 綁帶
      return [C.boot, dk + (w > -0.66 && w < -0.42 ? 1.2 : 0) + (t > 0.8 && t < 0.84 ? -0.8 : 0)];
    };
  }
  // 側面的腿：髖 → 膝 → 踝。toe = 腳掌的角度（0 = 平放）；far = 遠的那一條（暗一階）
  function legSide(F, C, hip, knee, ank, toe, far) {
    var dk = far ? -1.2 : 0, B = [C.boot, dk], th = hose(C);
    F.tube([hip, knee], [1.62, 1.12], function (t, w) { var m = th(t, w); return [m[0], m[1] + dk]; });
    var up = v2(knee, hip, 0.2); F.tube([up, knee, ank], function (t) { return t < 0.12 ? 1.38 : lerp(1.24 + 0.2 * Math.sin(Math.min(1, t * 1.6) * 3.14), 0.86, t); }, bootMat(C, dk));
    function at(x, y) { return add(ank, rot([x, y], toe)); }
    F.shape([at(-1, 0.6), at(-1.2, -0.8), at(-1, -1.45), at(1.2, -1.42), at(3, -1.42), at(3.3, -0.85), at(2.6, -0.15), at(1.3, 0.45), at(0.75, 1.2)], function (nx, ny) { return [C.boot, dk + (ny > 0.2 && nx > 0.2 && nx < 0.6 ? 1.3 : 0)]; });
    F.tube([at(-1.05, -1.38), at(3.1, -1.34)], [0.17, 0.17], C.out);
  }
  // 正面、背面的腿。kind 0 腳尖朝畫面外、1 朝裡（背面）、2 整個鞋底對著鏡頭（正面踹出來）、3 腳跟抬起
  function legFront(F, C, hip, knee, ank, kind, far) {
    var dk = far ? -1 : 0, th = hose(C);
    F.tube([hip, knee], [1.62, 1.15], function (t, w) { var m = th(t, w); return [m[0], m[1] + dk]; });
    if (kind === 2) {                                    // 踹向鏡頭：小腿縮短、鞋底很大
      F.tube([knee, ank], [1.4, 1.9], bootMat(C, dk)); var z = far || 1;
      F.oval(ank, 2.2 * z, 3.1 * z, 0.1, C.boot, 0.4);
      F.oval(add(ank, [0.05, -0.05]), 1.85 * z, 2.7 * z, 0.1, function (u, v, x, y) { return v > -0.32 && v < -0.12 ? C.boot[0] : (y % 5 < 2 && v > -0.12 ? C.boot[1] : [C.hose, 1.1]); }); return;
    }
    F.tube([v2(knee, hip, 0.18), knee, ank], function (t) { return t < 0.12 ? 1.4 : lerp(1.28 + 0.16 * Math.sin(Math.min(1, t * 1.6) * 3.14), 0.92, t); }, bootMat(C, dk));
    if (kind === 1) F.oval(add(ank, [0, -0.6]), 1.05, 0.95, 0, [C.boot, dk]);
    else if (kind === 3) F.oval(add(ank, [0, -0.2]), 1.05, 1.35, 0, [C.boot, dk - 0.8]);
    else { F.oval(add(ank, [0, -0.45]), 1.25, 1.2, 0, function (u, v) { return [C.boot, dk + (v > 0.15 && u < 0.1 && u > -0.55 ? 1.2 : 0)]; }); F.tube([add(ank, [-0.9, -1.55]), add(ank, [0.9, -1.55])], [0.17, 0.17], C.out); }
  }
  // 手：袖子、袖口的鑲邊、前臂一片一片的細鱗、手掌。point = 伸出食指；far 遠的那一隻；fore = 前臂縮多短（1 = 正常）
  function arm(F, C, sh, el, ha, far, point) {
    var dk = far ? -1 : 0, d = Math.atan2(ha[1] - el[1], ha[0] - el[0]);
    F.tube([sh, el], [1.3, 1.3], function (t, w) { return [C.coat, dk + (t < 0.16 ? 0.3 : 0) + (Math.sin(t * 9 + w * 2) < -0.7 ? -0.7 : 0)]; });
    F.tube([el, ha], function (t) { return t < 0.46 ? lerp(1.3, 1.85, t / 0.46) : lerp(0.95, 0.58, t); }, function (t, w) {
      if (t < 0.34) return [C.coat, dk + (Math.sin(w * 5 + t * 6) < -0.75 ? -0.8 : 0)]; if (t < 0.46) return [C.trim, dk + (t < 0.36 ? 0.8 : (scaleAt(w * 2.2 + 3, t * 26) ? -0.9 : 0))];
      return t < 0.9 && w > -0.35 && scaleAt(w * 2 + 3, t * 17) ? [C.scale, dk - 0.4] : (w > 0.1 && t < 0.82 ? [C.scale, dk + 0.5] : [C.skin, dk]);
    });
    function at(x, y) { return add(ha, rot([x, y], d)); }
    F.oval(at(0.35, 0), 0.92, 0.74, d, [C.skin, dk + 0.4]);
    var i; F.flat = 1; if (point) { F.tube([at(0.8, 0.3), at(2.7, 0.36)], [0.3, 0.2], [C.skin, 0.6]); for (i = 0; i < 3; i++) F.tube([at(0.9, 0.02 - i * 0.26), at(1.35, -0.02 - i * 0.26), at(0.95, -0.2 - i * 0.26)], [0.24, 0.2], [C.skin, 0.2 - i * 0.2]); }
    else for (i = 0; i < 4; i++) F.tube([at(0.8, 0.5 - i * 0.33), at(1.55 + (i === 1 || i === 2 ? 0.25 : 0), 0.44 - i * 0.3), at(1.95 + (i === 1 || i === 2 ? 0.25 : 0), 0.22 - i * 0.26)], [0.24, 0.17], [C.skin, dk + (i & 1 ? -0.7 : 0.7)]);
    F.tube([at(0.1, 0.55), at(0.8, 0.98)], [0.27, 0.2], [C.skin, dk + 0.9]); F.flat = 0;      // 拇指
  }

  // ---------------------------------------------------------------- 眼睛（L 睫毛、s 直的瞳孔、d g G h 虹膜從上到下、W 反光、w v 眼白）
  // c 中心、m = 1 外眼角在右邊、-1 在左邊；wd 寬度（側面看過去比較窄）；mode 0 睜眼、1 閉眼、2 痛得瞇起來。單位是像素
  function eye(F, C, c, m, wd, mode, a) {
    var o = F.layer(), X = Math.round(c[0] * K), Y = Math.round(c[1] * K), E = C.eye, x, y, col, ca = Math.cos(a || 0), sa = Math.sin(a || 0);
    for (y = -13; y <= 14; y++) for (x = -13; x <= 13; x++) {
      var u0 = x * ca + y * sa, v = -x * sa + y * ca, u = u0 * m / wd, top = 8.8 - u * u * 0.085 + u * 0.12, bot = -7.6 + u * u * 0.07, d; col = null;
      if (mode === 1) { d = -5.2 + u * u * 0.07; if (Math.abs(u) < 8.6 && v < d + 1.2 && v > d - (Math.abs(u) < 5 ? 1.4 : 0.8)) col = E.L; else if (u > 5 && u < 10.4 && Math.abs(v - (d + (u - 5) * -0.35)) < 0.8) col = E.L; if (col) this_put(F, X + x, Y + y, col, o); continue; }
      if (mode === 2) { d = (u + 6) * 0.42; if (u > -7 && u < 6.6 && (Math.abs(v + 1 - (5.4 - d)) < 1.25 || Math.abs(v + 1 + (5.4 - d)) < 1.25)) col = E.L; if (col) this_put(F, X + x, Y + y, col, o); continue; }
      if (Math.abs(u + 0.2) < 6.9 && v < top && v > bot + Math.max(0, Math.abs(u) - 5) * 1.2) {
        col = v > top - 4 ? E.v : (u > 4.4 || v < bot + 2 ? E.v2 : E.w);                                             // 眼白，上面有睫毛的影子
        var iu = (u + 0.4) / 6, iv = (v - 0.4) / 8.5, r = iu * iu + iv * iv;
        if (r < 1) {
          col = r > 0.8 ? E.l : (iv > 0.42 ? E.d : (iv > 0.02 ? mix(E.d, E.g, (0.42 - iv) / 0.4) : (iv > -0.4 ? mix(E.g, E.G, (0.02 - iv) / 0.42) : E.G)));
          if (iv < -0.3 && r < 0.66 && r > 0.3) col = E.h;                                               // 下半圈透光
          if (Math.abs(u + 0.5) < 1.5 * (1 - iv * iv * 1.35)) col = E.s;                                   // 直的瞳孔
        }
        d = (u0 + 2) / 1.9; r = (v - 3.7) / 2.2; if (d * d + r * r < 1) col = E.W;                        // 反光：永遠在左上
        d = (u0 - 2.6) / 1.3; r = (v + 3.6) / 1.4; if (d * d + r * r < 1) col = E.h;
      }
      d = v - top; if (u > -7.6 && u < 9.6 && d >= -0.4 && d < (u > 0 ? 2.5 - Math.max(0, u - 6) * 0.45 : 2.5 + u * 0.19)) col = E.L;      // 上睫毛
      if (u > 6.6 && u < 11 && Math.abs(v - (top + 1.6 + (u - 6.6) * 0.42)) < 1.1 - (u - 6.6) * 0.16) col = E.L;                              // 眼尾翹起來
      if (u > 5 && u < 9.6 && Math.abs(v - (top - 2 - (u - 5) * 0.1)) < 0.8) col = E.L;
      if (u > -3 && u < 6.8 && v > bot - 1.1 && v <= bot) col = E.l;                                      // 下眼瞼
      if (!col && u > -5 && u < 6.4 && Math.abs(v - top - 4) < 0.55) col = E.k;                          // 雙眼皮
      if (col) this_put(F, X + x, Y + y, col, o);
    }
  }
  function this_put(F, x, y, c, o) { F.put(x, y, c, o); }

  // ---------------------------------------------------------------- 側面的頭
  // H 頭的中心、a 抬頭的角度、o = { blink, hurt, hair: 髮尾往哪裡（離頭）, wave, ph, lock, ground }
  function hairBackSide(F, C, H, a, o) {
    function at(x, y) { return add(H, rot([x * HU, y * HU], a)); }
    var i, n = 8, ord = [0, 7, 1, 6, 2, 5, 3, 4];
    for (i = 0; i < n; i++) (function (k) {
      var sp = k - 3.5, w = Math.sin(o.ph + k * 0.85) * o.wave, root = at(-6 - (3.5 - Math.abs(sp)) * 1.7, 12 - k * 2.6);
      var E = [H[0] + o.hair[0] + sp * 0.95 + w * 0.8, H[1] + o.hair[1] + Math.abs(sp) * 0.9 + hash(k, 3) * 2.4 + w * 0.4], M1 = at(-21 + k * 0.7, 2 - k * 1.8), M2 = [lerp(H[0] - 5, E[0], 0.6) - w - 0.7, lerp(H[1] - 2, E[1], 0.62) + 0.5];
      if (o.ground !== undefined) { E[1] = Math.max(o.ground, E[1]); M2[1] = Math.max(o.ground, M2[1]); }
      F.tube([root, M1, M2, E], function (t) { return t < 0.55 ? lerp(1.4, 1.75, t / 0.55) : lerp(1.75, 0.12, Math.pow((t - 0.55) / 0.45, 0.8)); }, strands(C, 0.6, 8.6, k * 3 + 1, 5), (k & 1 ? -0.25 : 0.1) - (k > 5 ? 0.4 : 0));
    })(ord[i]);
  }
  function ornament(F, C, p, a) { F.oval(p, 1.15, 0.6, a, function (u, v) { return [C.trim, scaleAt(u * 1.6 + 3, v * 1.6 + 3) ? -0.9 : 0.6]; }); }      // 綁住頭髮的鱗片髮飾
  function cheekScales(F, C, at, dir) { [[0, 0], [-2, 1], [-1, -2], [-3, -1], [1, -4], [-2, -4]].forEach(function (q, i) { var p = at(q[0] * dir, q[1]); F.dot(p, C.scale[i & 1 ? 3 : 4], 2, 1); F.dot(add(p, [0, -1 / K]), C.scale[2], 2); }); }
  function headSide(F, C, H, a, o, info) {
    function at(x, y) { return add(H, rot([x * HU, y * HU], a)); }
    var i;
    F.oval(at(-3, 1.5), 4.7, 4.7, a, [C.hair[0], -0.6]);
    F.shape([at(8, 12), at(11.6, 8), at(12.7, 4), at(12.5, 0.4), at(12.1, -2), at(12.9, -4.4), at(14, -6.2), at(13.4, -7.2), at(12.5, -7.6), at(12.9, -8.6), at(12.3, -9.4), at(12.4, -10.3), at(11.6, -11), at(11.3, -12.6), at(9.4, -13.6), at(5.4, -12.4), at(0, -8.6), at(-4, -3), at(-3, 8)], function (nx, ny, x, y) { return [C.skin, ny < -0.8 && nx < 0.3 ? -0.8 : (nx < -0.35 ? -0.8 : 0.9)]; });
    var e = at(8, -2.4); F.flat = 1;
    eye(F, C, e, -1, 0.66, o.blink ? (o.hurt ? 2 : 1) : 0, a);
    F.tube([at(4.8, 5.4 + (o.hurt ? -0.6 : 0)), at(7.6, 6.6), at(10.8, 5.8 + (o.hurt ? 1.4 : -0.4))], [0.13, 0.2], C.eye.l);
    if (o.hurt) F.oval(at(11.2, -9.2), 0.3, 0.32, a, C.mouth); else F.tube([at(10.2, -9.1), at(11.2, -9.5), at(12.3, -9.1)], [0.11, 0.13], C.mouth);
    F.oval(at(5.4, -8), 0.85, 0.42, a, function (u, v) { return u * u + v * v < 0.5 ? C.blush : C.blush2; });
    cheekScales(F, C, function (x, y) { return at(2.4 + x * 1.2, -4.4 + y * 1.2); }, 1); F.flat = 0;
    // 頭髮蓋住頭頂和後腦
    F.shape([at(11.6, 8.6), at(10.4, 14), at(4, 18), at(-5, 18.6), at(-13.6, 14.6), at(-18.6, 6), at(-19, -4), at(-14, -12), at(-7, -10), at(-3.6, -3), at(-1.4, 4.4), at(4.6, 8.4)], function (nx, ny, x, y) {
      var q = rot([(x + 0.5 - H[0] * K) / HP, (y + 0.5 - H[1] * K) / HP], -a), dx = q[0] + 1, dy = q[1] - 19, d = Math.sqrt(dx * dx + dy * dy), an = Math.atan2(dx, -dy), u = an * 14, k = Math.floor(u), f = u - k, z = d + hash(k, 9) * 3;
      if (z > 9.5 && z < 13.6) return f > 0.2 ? C.shine : C.hair[0][4];
      return [C.hair[d > 26 ? 1 : 0], (f < 0.22 ? -1.05 : 0) + (hash(k, 4) - 0.5) * 0.9 + 0.15];
    });
    // 瀏海：一撮一撮往前垂到眼睛上面
    [[-3, 15, -0.6, 0, 1.5], [0, 16.6, 2.6, 3.4, 1.4], [3, 16.4, 6.2, 2.8, 1.45], [5, 15.8, 9.6, 4, 1.3], [6.4, 15, 13, 2.8, 1.15], [7.4, 14, 14.4, 5.4, 0.85]].forEach(function (b, k) { F.tube([at(b[0], b[1] - 0.6), at(lerp(b[0], b[2], 0.75) + 2.2, b[1] - 3.4), at(b[2], b[3])], function (t) { return b[4] * 0.8 * (t < 0.4 ? 1 : 1 - (t - 0.4) * 1.45); }, strands(C, 0, 1.2, k * 5 + 2, 3.4, 0.3), k & 1 ? 0.35 : -0.05); });
    // 耳朵前面的一束長髮：垂到胸前，末端青綠
    var L2 = [lerp(H[0] - 0.2, H[0] + o.hair[0] * 0.3, o.lock), H[1] - 12.8 + o.lock * 4 + Math.sin(o.ph + 1) * 0.3], L1 = at(-2.5, -13); if (o.ground !== undefined) L2[1] = Math.max(o.ground, L2[1]);
    F.tube([at(-2, 8), at(-5, -2), L1, L2], function (t) { return t < 0.5 ? lerp(1.05, 1.3, t * 2) : lerp(1.3, 0.12, (t - 0.5) * 2); }, strands(C, 0.4, 8.4, 11, 4), 0.3);
    ornament(F, C, at(-3.4, -4.6), a);                                              // 綁住那一束的青綠髮飾
    info.head = H; info.eyes = [e];
  }
  function capeSide(F, C, o, part) {
    var B = [o.nb, [lerp(o.nb[0], o.hb[0], 0.42) - 2 - o.bow, lerp(o.nb[1], o.hb[1], 0.36)], o.hb], E = [o.nf, [lerp(o.nf[0], o.hf[0], 0.5) + 1.1, lerp(o.nf[1], o.hf[1], 0.42)], o.hf], w = Math.abs(o.hf[0] - o.hb[0]);
    if (part === 0) { F.cloth(B, E, function () { return -0.5; }, function (a, t) { return t > 0.35 && t < 0.97 ? F.tone(C.inner, a - 0.5 + Math.cos(a * 15 + o.ph) * 0.6, -0.2, 0) : null; }); return; }
    // 前面從胸口往下斜斜打開，看得到裡面的深色衣服
    F.cloth(B, [o.nf, [lerp(o.nf[0], o.hf[0], 0.4) + 0.7, lerp(o.nf[1], o.hf[1], 0.36)], [lerp(o.hb[0], o.hf[0], 0.8), lerp(o.hb[1], o.hf[1], 0.8)]], function (a) { return 0.9 * Math.sin(a * 3.14) + 0.35 * Math.cos(a * 16 + o.ph); }, capeMat(F, C, 2.2, o.ph, 0, 0.07, w));
  }
  function collarSide(F, C, o, a) {                       // 立起來的大領子：後面高、前面低；領口一個盤起來的蛇形扣子
    var b = o.nb, f = o.nf;
    F.tube([add(b, rot([-1.1, 2.3], a)), add(b, rot([-0.8, 0], a)), add(f, [-0.6, -0.8]), add(f, [0.5, 0.2])], [1.2, 0.95], function (t, w) { return w > 0.5 ? [C.trim, w > 0.78 ? 0.7 : -0.2] : [C.coat, 0.3]; });
    clasp(F, C, add(f, [0.4, -0.9]));
  }
  // 裡面的洋裝：上身、腰帶、打褶的短裙、青綠的滾邊。f = 1 正面（中間一排扣子、腰帶上一個結）
  function dressMat(F, C, f) {
    return function (a, t) {
      var n = a * 2 - 1; if (t > 0.93) return F.tone(C.trim, n, 0.1, t < 0.945 ? 0.8 : -0.1);
      if (t > 0.9) return F.tone(C.dress, n, 0, -1);
      if (t > 0.42 && t < 0.5) return F.tone(C.trim, n, 0.1, f && Math.abs(n) < 0.16 ? 1 : (t < 0.435 || t > 0.485 ? -1.4 : -0.3));
      if (t >= 0.5) { var c = Math.cos(a * 27); return F.tone(C.dress, n * 0.6 + c * 0.5, 0.25 - (t - 0.5) * 0.5, 0.35 + (c < -0.8 ? -1 : 0)); }
      if (f && Math.abs(n) < 0.09 && (t * 11) % 1 < 0.45) return F.tone(C.trim, 0, 0.4, 0.8);
      return F.tone(C.dress, n * 0.9, 0.3, 0.5 + (f && Math.abs(Math.abs(n) - 0.3) < 0.04 ? -1.2 : 0) + (t < 0.05 ? 0.8 : 0));
    };
  }
  function clasp(F, C, p) { F.oval(p, 0.9, 0.9, 0, function (u, v) { return [C.trim, 0.7 - (Math.sin(Math.atan2(v, u) * 8) > 0.5 ? 1.1 : 0)]; }); F.oval(p, 0.56, 0.56, 0, function (u, v) { return Math.abs(u) < 0.2 * (1.1 - v * v) ? C.gem[0] : C.gem[v > 0 ? 3 : 2]; }); }

  // ---------------------------------------------------------------- 側面的姿勢。pt = 抬頭幾階（-1 低頭、0 平視、1 抬頭）
  function poseSide(i, pt) {
    var P = {
      hip: [0, 11.6], lean: 0, bob: 0, head: 0, blink: 0, hurt: 0, hair: [-7.4, -17.5], wave: 0.9, ph: 0, lock: 0.12,
      hb: [-11.2, 3.2], hf: [5.6, 3.6], bow: 1.2, cph: 0.5, open: 0.8,
      near: [[0.9, 6.4], [0.1, 1.5], 0], far: [[1.8, 6.4], [2.6, 1.6], 0], arm: [[2.6, 13.8], [5.2, 16.4]], farArm: null, point: 0
    }, w, a, sn, cs;
    P.head = [-0.42, -0.2, 0, 0.22, 0.46][pt + 2]; P.lean = [-0.09, -0.04, 0, 0.05, 0.12][pt + 2];
    if (i < POSE.WALK) {                                 // 站著：呼吸、頭髮和披風飄、眨眼
      w = i; a = w / 6 * 6.2832; P.bob = [0, 0, -0.5, -0.9, -0.6, 0][w]; P.ph = a; P.wave = 1.1; P.hair = [-7.4 + Math.sin(a) * 1.5, -17.5 + Math.cos(a) * 0.5]; P.cph = 0.5 + Math.sin(a) * 0.6; P.hb = [-11.2 - Math.sin(a - 0.8) * 1.2, 3.2 + Math.max(0, Math.sin(a - 0.8)) * 0.8]; P.blink = w === 5 ? 1 : 0;
      P.arm = [[1.9, 12.7 + P.bob], [3.7, 15.5 + P.bob * 0.7]]; P.bow = 1.2 + [0, 0.2, 0.5, 0.7, 0.4, 0.1][w];
    } else if (i < POSE.KICKR) {                         // 走路八格
      w = i - POSE.WALK; a = w / 8 * 6.2832; sn = Math.sin(a); cs = Math.cos(a);
      var foot = function (s, c) { var up = Math.max(0, c); return [[1.6 + s * 3.0 + up * 1.4, 6.5 + up * 1.4], [s * 5.8 - up * 1.4, 1.5 + up * 3.0], up > 0.2 ? -0.5 * up : (s > 0.6 ? 0.3 : (s < -0.6 ? -0.45 : 0))]; };
      P.near = foot(sn, cs); P.far = foot(-sn, -cs); P.bob = Math.abs(cs) * 1.1 - 0.4; P.lean -= 0.1; P.ph = a * 1; P.wave = 1.7; P.hair = [-11.4 - Math.abs(sn) * 0.8, -14.6 + Math.sin(a * 2 - 0.6) * 1.3]; P.lock = 0.4; P.hb = [-14 + sn * 1.0, 5 + Math.sin(a * 2) * 0.9]; P.hf = [4.4 + cs * 0.8, 4.6]; P.bow = 1.9 + Math.sin(a * 2) * 0.4; P.cph = 0.5 + sn * 1.4;
      P.arm = [[2.6 - sn * 1.6, 13.4], [5.0 - sn * 3.2, 14.8 + Math.abs(sn) * 0.8]];
    } else if (i < POSE.POINT) {                         // 踹：收腿、蹬出去、踩滿、收回。左右腳 = 近的、遠的那一條
      var nearK = i < POSE.KICKL; w = (i - POSE.KICKR) % 4;
      var th = [-0.62, -0.32, 0.03, 0.5, 0.98][pt + 2], L = [0, 13.4, 16.6, 10][w], dir = [Math.cos(th), Math.sin(th)], hx = 0.8, hy = 11.6;
      var ank = w === 0 ? [3.4, 6.2 + pt * 0.6] : [hx + dir[0] * L, Math.max(1.8, hy + dir[1] * L)], kn = w === 0 ? [5.4, 12 + pt * 0.5] : (w === 3 ? [hx + dir[0] * 6 + 0.6, hy + dir[1] * 5 + 1.6] : [hx + dir[0] * L * 0.52, hy + dir[1] * L * 0.52 + 0.5]);
      var K = [kn, ank, [0.1, th + 1.15, th + 1.45, th + 0.6][w]], St = [[-0.6, 6.2], [-1.8, 1.5], 0];
      if (nearK) { P.near = K; P.far = St; } else { P.far = K; P.near = St; }
      P.kick = nearK ? 1 : 2; P.lean += [-0.04, 0.24, 0.32, 0.12][w] + Math.max(0, pt) * 0.1 * (w ? 1 : 0); P.head -= [0, 0.16, 0.22, 0.06][w]; P.bob = [-0.8, 0, 0.4, 0][w];
      P.hair = [[-6.4, -17], [-10.4, -12.6], [-13, -9.4], [-9.6, -14.6]][w]; P.hair[0] += Math.max(0, pt) * 1.9 * (w === 1 || w === 2 ? 1 : 0); P.wave = 1.6; P.ph = w * 1.5 + (nearK ? 0 : 0.8); P.lock = [0.1, 0.5, 0.8, 0.4][w];
      P.hb = [[-10, 3.6], [-14.4, 6.2], [-16.4, 9.4], [-12.8, 5]][w]; P.hf = [[3.6, 6], [0.6, 6.6], [-0.8, 7.2], [2.2, 5]][w]; P.bow = [1, 2.4, 3, 1.8][w]; P.cph = 0.5 + w * 1.2;
      P.arm = nearK ? [[-2.8, 14.6], [-6 - w * 0.5, 13.4 + w]] : [[3.4, 15], [6.6, 17.4 + w * 0.4]]; P.farArm = nearK ? [[4.2, 16], [7.4, 18.4]] : [[-3, 15], [-6.4, 15.6]];
    } else if (i < POSE.FALL) {                          // 揮動巨尾：抬手、舉到最高、往下指、指著、放下
      w = i - POSE.POINT; P.point = 1; var dn = [-0.95, -0.72, -0.5, -0.34, -0.2][pt + 2], tip = function (r) { return [1 + Math.cos(dn) * r, 18.4 + Math.sin(dn) * r]; };
      P.arm = [[[5.4, 16.6], [10, 20.4]], [[6.2, 19.6], [10.2, 27.6]], [tip(5), tip(10)], [tip(5.4), tip(10.8)], [[4, 14.6], [8.2, 14.2]]][w];
      P.lean += [0.05, 0.12, -0.12, -0.14, -0.04][w]; P.head += [0.1, 0.24, -0.14, -0.16, 0][w]; P.bob = [0.2, 0.9, -0.8, -0.8, 0][w];
      P.hair = [[-7, -17.6], [-6.4, -18.4], [-10.6, -13], [-11.6, -12.4], [-8.6, -16.4]][w]; P.ph = w * 1.3; P.wave = [1, 1, 2, 1.8, 1.2][w]; P.lock = [0.1, 0, 0.55, 0.5, 0.2][w];
      P.hb = [[-11, 3.6], [-10.6, 4.6], [-15, 6.6], [-14.6, 5.8], [-12, 3.6]][w]; P.hf = [[5, 4.2], [4.4, 5], [5.6, 5], [5.4, 4.6], [5, 3.8]][w]; P.bow = [1.4, 1.8, 2.6, 2.4, 1.5][w]; P.cph = 0.5 + w * 0.9;
    } else if (i >= POSE.HURT) {                         // 受傷：往後一震（閉眼、手擋在前面）、彎腰、站直
      w = i - POSE.HURT; P.blink = w < 2 ? 1 : 0; P.hurt = 1; P.lean = [0.34, -0.2, -0.06][w]; P.head = [0.34, -0.42, -0.14][w]; P.bob = [-0.4, -2, -0.8][w];
      P.near = [[[2.4, 6.6], [2.2, 1.5], 0.25], [[2.4, 5.6], [0.4, 1.5], 0], [[1.4, 6.2], [0.4, 1.5], 0]][w]; P.far = [[[-1, 6.2], [-3.4, 1.6], -0.2], [[3.4, 5.6], [3, 1.6], 0], [[2.2, 6.2], [2.8, 1.6], 0]][w];
      P.hair = [[-4.6, -16.6], [-10, -13], [-8.6, -16.4]][w]; P.wave = [2.2, 1.8, 1.2][w]; P.ph = w * 1.7; P.lock = [0, 0.3, 0.2][w]; P.hb = [[-8.6, 3.2], [-13, 4.2], [-11.8, 3.4]][w]; P.hf = [[7, 5.6], [5.4, 3], [5.4, 3.4]][w]; P.bow = [0.6, 2.4, 1.5][w]; P.cph = 1 + w * 1.4;
      P.arm = [[[4.4, 17], [6.2, 21.4]], [[3.6, 12.6], [4.6, 15.4]], [[2.8, 13.4], [5.2, 15.8]]][w];
    } else {                                             // 倒下的前兩格：往後一晃、跪下
      w = i - POSE.FALL; P.blink = w; P.hurt = 1; P.lean = [0.3, -0.3][w]; P.head = [0.4, -0.62][w]; P.bob = [-0.6, -5.4][w];
      P.near = [[[2.6, 6.4], [3, 1.6], 0.3], [[3.4, 1.9], [-3.6, 1.7], -0.4]][w]; P.far = [[[-1.4, 6.2], [-4, 1.6], -0.2], [[4.4, 2.2], [-2, 1.7], -0.4]][w];
      P.hair = [[-4.4, -16.4], [-7.6, -12.6]][w]; P.wave = 2; P.ph = 1 + w * 2; P.lock = [0, 0.1][w]; P.hb = [[-8.6, 3.8], [-12.4, 1.4]][w]; P.hf = [[6, 6.6], [5.6, 1.8]][w]; P.bow = [0.4, 1.6][w]; P.cph = 2 + w;
      P.arm = [[[4.2, 18], [7, 21.4]], [[4, 9.6], [6.4, 5.6]]][w]; P.farArm = w ? [[4.6, 9], [8, 5]] : null; P.ground = 0.8;
    }
    return tall(P);
  }
  // 上面的姿勢是照 11.6 高的髖寫的；她的腿比較長（髖 HIP 高）：膝蓋、腳踝照比例拉長，手跟著身體往上移，披風的下緣高一點、露出長靴
  var HIP = 14.6;
  function high(y) { return y <= 1.7 ? y : (y < 11.6 ? 1.7 + (y - 1.7) * (HIP - 1.7) / 9.9 : y + HIP - 11.6); }
  function tall(P) {
    var h0 = 11.6 + P.bob, d = high(h0) - h0, leg = function (q) { return q && [[q[0][0], high(q[0][1])], [q[1][0], high(q[1][1])]].concat(q.slice(2)); }, hand = function (p) { return [p[0], p[1] + (p[1] < 7 ? d * 0.4 : d)]; }, hem = function (p) { return p && [p[0] * 0.88, high(p[1]) + (P.ground ? 0.3 : 1.5)]; };
    P.hip = [0, high(h0) - P.bob]; ['near', 'far', 'L', 'R'].forEach(function (k) { if (P[k]) P[k] = leg(P[k]); }); ['hb', 'hf', 'hl', 'hr'].forEach(function (k) { if (P[k]) P[k] = hem(P[k]); });
    ['arm', 'farArm'].forEach(function (k) { if (P[k]) P[k] = [hand(P[k][0]), hand(P[k][1])]; }); if (P.arms) P.arms = P.arms.map(function (q) { return [hand(q[0]), hand(q[1])].concat(q.slice(2)); });
    return P;
  }

  function drawSide(F, C, pi, pt, info) {
    var P = poseSide(pi, pt), hip = [P.hip[0], P.hip[1] + P.bob];
    function up(x, y) { return add(hip, rot([x, y], P.lean)); }
    var O = { nb: up(-2, 8.7), nf: up(1.7, 8.3), hb: P.hb, hf: P.hf, bow: P.bow, ph: P.cph };
    var H = add(up(0.5, 13.3), rot([0.3, 0.2], P.head)), a = P.head + P.lean * 0.5, h = { blink: P.blink, hurt: P.hurt, hair: P.hair, wave: P.wave, ph: P.ph, lock: P.lock, ground: P.ground === undefined ? 0.6 : P.ground };
    function L(q, far) { legSide(F, C, add(hip, [far ? 0.5 : -0.2, 0]), q[0], q[1], q[2], far); }
    var behind = !!P.kick || pi >= POSE.HURT;
    capeSide(F, C, O, 0);
    if (P.farArm) arm(F, C, up(0.8, 7), P.farArm[0], P.farArm[1], true, false);
    if (P.kick !== 2) L(P.far, true);
    if (P.kick !== 1) L(P.near, false);
    F.cloth([up(-1.9, 7.9), up(-1.5, 3.4), up(-3.2, -3.6)], [up(1.8, 7.9), up(1.7, 3.4), up(3.6, -3.4)], function (x) { return 0.2 + 0.2 * Math.cos(x * 20); }, dressMat(F, C, 0));      // 上衣和短裙襬
    capeSide(F, C, O, 1);
    if (P.kick === 1) L(P.near, false);
    if (P.kick === 2) L(P.far, false);
    F.tube([up(0.3, 8.2), add(H, [-0.3, -2.4])], [0.8, 0.85], [C.skin, -1.2]);      // 脖子
    collarSide(F, C, O, P.lean);
    hairBackSide(F, C, H, a, h);
    if (!P.point) arm(F, C, up(behind ? 0 : 0.8, 6.9), P.arm[0], P.arm[1], false, false);
    headSide(F, C, H, a, h, info);
    if (P.point) arm(F, C, up(0.4, 7), P.arm[0], P.arm[1], false, true);
    info.hands = [P.arm[1]]; if (P.kick) info.foot = (P.kick === 1 ? P.near : P.far)[1];
  }

  // ---------------------------------------------------------------- 正面、背面的頭
  // b = 1 背面。o = { blink, hurt, wave, ph, sw 髮尾往旁邊甩多少, len 髮尾離頭多遠, out 往外張開多少, ground }；a 頭往旁邊歪的角度
  function hairFall(F, C, H, a, o, b) {
    var n = b ? 9 : 8, i, ord = b ? [0, 8, 1, 7, 2, 6, 3, 5, 4] : [3, 4, 2, 5, 1, 6, 0, 7];
    for (i = 0; i < n; i++) (function (k) {
      var u = (k - (n - 1) / 2) / ((n - 1) / 2), w = Math.sin(o.ph + k * 1.1) * o.wave, sg = u < 0 ? -1 : 1, au = Math.abs(u);
      var root = add(H, rot(b ? [u * 3.8, 2.2 - au * 2] : [u * 4.1, 0.5], a)), E = [H[0] + u * (b ? 5.8 : 7.6) * o.out + o.sw + w * 0.6, H[1] - o.len + au * (b ? 2.6 : 1.4) + hash(k, 5) * 1.8 + w * 0.3];
      var M1 = add(H, rot([u * (b ? 5.4 : 6.2), -3.6], a)), M2 = [lerp(H[0] + u * 6.2 * o.out, E[0], 0.5) + sg * 0.5 - w * 0.5, lerp(H[1], E[1], 0.62)];
      if (o.ground !== undefined) { E[1] = Math.max(o.ground, E[1]); M2[1] = Math.max(o.ground, M2[1]); }
      F.tube([root, M1, M2, E], function (t) { return t < 0.55 ? lerp(1.35, b ? 1.75 : 1.55, t / 0.55) : lerp(b ? 1.75 : 1.55, 0.12, Math.pow((t - 0.55) / 0.45, 0.8)); }, strands(C, 0.5, 8.6, k * 3 + 2, 5), (k & 1 ? -0.25 : 0.12) - (b ? 0 : 0.5));
    })(ord[i]);
  }
  function capHair(F, C, H, a, back) {                    // 頭頂的頭髮：一絲一絲從髮旋往外，中間一圈反光
    var at = function (x, y) { return add(H, rot([x * HU, y * HU], a)); };
    F.shape(back ? [at(0, 18.6), at(9, 16.8), at(15.6, 10), at(17.4, 0), at(15.4, -10), at(9, -14), at(0, -15), at(-9, -14), at(-15.4, -10), at(-17.4, 0), at(-15.6, 10), at(-9, 16.8)]
      : [at(0, 18.6), at(9, 16.8), at(15.4, 10), at(17, 0), at(15.6, -9), at(12.4, -8), at(11.6, 2), at(6, 7), at(-6, 7), at(-11.6, 2), at(-12.4, -8), at(-15.6, -9), at(-17, 0), at(-15.4, 10), at(-9, 16.8)], function (nx, ny, x, y) {
      var q = rot([(x + 0.5 - H[0] * K) / HP, (y + 0.5 - H[1] * K) / HP], -a), dx = q[0], dy = q[1] - 17, d = Math.sqrt(dx * dx + dy * dy * 1.3), an = Math.atan2(dx, -dy), u = (an + 9) * 8, k = Math.floor(u), f = u - k, z = d + hash(k, 9) * 3;
      if (z > (back ? 11 : 9) && z < (back ? 15.4 : 13)) return f > 0.2 ? C.shine : C.hair[0][4];
      return [C.hair[back && d > 27 ? 1 : 0], (f < 0.2 ? -1.05 : 0) + (hash(k, 4) - 0.5) * 0.9 + 0.1];
    });
  }
  function headFront(F, C, H, a, o, info) {
    function at(x, y) { return add(H, rot([x * HU, y * HU], a)); }
    var i, s;
    F.oval(at(0, 2), 4.6, 4.4, a, [C.hair[0], -1.2]);
    F.shape([at(-11.6, 8), at(-12.4, 0), at(-11.6, -5.4), at(-8, -10), at(-3, -12.8), at(0, -13.4), at(3, -12.8), at(8, -10), at(11.6, -5.4), at(12.4, 0), at(11.6, 8), at(0, 12)], function (nx, ny) { return [C.skin, (Math.abs(nx) > 0.84 ? -0.9 : 0.8) + (ny > 0.3 ? -1.2 : 0)]; });
    F.flat = 1; for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var e = at(6.2 * s, -2.2);
      eye(F, C, e, s, 0.8, o.blink ? (o.hurt ? 2 : 1) : 0, a);
      F.tube([at(3 * s, 5.2 + (o.hurt ? 1 : 0)), at(6 * s, 6.6), at(9.2 * s, 5.4 - (o.hurt ? 1.6 : 0))], [0.18, 0.12], C.eye.l);
      F.oval(at(7.2 * s, -8.4), 0.8, 0.4, a, function (u, v) { return u * u + v * v < 0.5 ? C.blush : C.blush2; });
      cheekScales(F, C, function (x, y) { return at(9.8 * s + x * 0.9, -5.4 + y * 1); }, -s);
    }
    F.oval(at(0.3, -7), 0.17, 0.12, 0, C.skin[1]); F.oval(at(-0.5, -6.4), 0.12, 0.16, 0, C.skin[5]);
    if (o.hurt) F.oval(at(0, -10), 0.36, 0.4, a, function (u, v) { return v < -0.3 ? C.lip : C.mouth; }); else { F.tube([at(-1.5, -9.5), at(0, -10.5), at(1.5, -9.5)], [0.1, 0.1], C.mouth); } F.flat = 0;
    capHair(F, C, H, a, 0);
    [[-4, 15.4, -12, 0, 1], [4, 15.4, 12, -0.4, 1], [-3, 16, -9.8, 4.2, 1.1], [3, 16, 10, 4.4, 1.1], [-2.4, 16.4, -6.4, 3.4, 1.15], [2.4, 16.4, 6.8, 3, 1.15], [-1, 16.8, -2.6, 3.2, 1.1], [1.6, 16.8, 3.2, 3.6, 1.1], [0.4, 17, 0.2, 0, 0.95]].forEach(function (b, k) { F.tube([at(b[0], b[1] - 2), at(lerp(b[0], b[2], 0.75) + (b[2] < 0 ? -1.6 : 1.2), b[1] - 5), at(b[2], b[3])], function (t) { return b[4] * (t < 0.45 ? 1 : 1 - (t - 0.45) * 1.55); }, strands(C, 0, 1.2, k * 5 + 3, 3.4, 0.26), k & 1 ? 0.2 : 0); });
    for (i = 0; i < 2; i++) {                            // 臉兩旁各一束，垂到胸前
      s = i ? 1 : -1; var E = [H[0] + s * 3.5 + o.sw * 0.3 + Math.sin(o.ph + i) * 0.3, H[1] - 13 + (i ? 0.9 : 0)]; if (o.ground !== undefined) E[1] = Math.max(o.ground, E[1]);
      F.tube([at(s * 12.6, 8), at(s * 15.6, -2), at(s * 15, -13), E], function (t) { return t < 0.5 ? lerp(0.95, 1.2, t * 2) : lerp(1.2, 0.12, (t - 0.5) * 2); }, strands(C, 0.4, 8.4, 11 + i * 4, 4), 0.25);
      ornament(F, C, at(s * 14.6, -5.4), a);
    }
    info.head = H; info.eyes = [at(-6, -2.2), at(6, -2.2)];
  }
  function headBack(F, C, H, a, o, info) { capHair(F, C, H, a, 1); hairFall(F, C, H, a, o, 1); capHair(F, C, add(H, [0, 0.6]), a, 0); info.head = H; info.eyes = []; }

  // ---------------------------------------------------------------- 正面、背面的披風。nk 領口中心、hl / hr 下緣的左右兩端、ph 皺褶、open 前面打開多少
  function capeFront(F, C, o, part) {
    var n = o.nk, w = Math.abs(o.hr[0] - o.hl[0]), i, s, h;
    if (part === 0) { F.cloth([add(n, [-2.6, 0]), [n[0] - 4.4, n[1] - 6], add(o.hl, [0.8, 0.6])], [add(n, [2.6, 0]), [n[0] + 4.4, n[1] - 6], add(o.hr, [-0.8, 0.6])], function () { return -0.4; }, function (a, t) { return t > 0.2 ? F.tone(C.inner, a * 1.4 - 0.7 + Math.cos(a * 22 + o.ph) * 0.6, -0.2, 0) : null; }); return; }
    for (i = 0; i < 2; i++) (function () {
      s = i ? 1 : -1; h = i ? o.hr : o.hl;
      var In = [lerp(n[0], h[0], 0.12) + s * (o.open + 1.1), lerp(o.hl[1], o.hr[1], 0.5) + 0.1], A = [add(n, [s * 3, -0.6]), [lerp(n[0] + s * 4.9, h[0], 0.45) + s * 1, lerp(n[1], h[1], 0.34)], h], B = [add(n, [s * 0.3, -0.5]), [n[0] + s * (1.5 + o.open * 0.4), lerp(n[1], In[1], 0.45)], In];
      F.cloth(i ? B : A, i ? A : B, function (a) { return 0.7 * Math.sin(a * 3.14) + 0.3 * Math.cos(a * 11 + o.ph + i); }, capeMat(F, C, 1.35, o.ph + i * 2, i ? 0.12 : 0, i ? 0 : 0.12, w * 0.45));
    })();
  }
  function capeBack(F, C, o) {
    var n = o.nk, w = Math.abs(o.hr[0] - o.hl[0]);
    F.cloth([add(n, [-3, -0.6]), [lerp(n[0] - 4.9, o.hl[0], 0.45) - 1, lerp(n[1], o.hl[1], 0.34)], o.hl], [add(n, [3, -0.6]), [lerp(n[0] + 4.9, o.hr[0], 0.45) + 1, lerp(n[1], o.hr[1], 0.34)], o.hr], function (a) { return 1.1 * Math.sin(a * 3.14) + 0.35 * Math.cos(a * 19 + o.ph); }, capeMat(F, C, 2.9, o.ph, 0, 0, w));
  }
  function collarFront(F, C, n, b) {
    if (b) { F.tube([add(n, [-2.3, 0.2]), add(n, [0, -0.8]), add(n, [2.3, 0.2])], [1.2, 1.2], function (t, w) { return w > 0.5 ? [C.trim, w > 0.78 ? 0.7 : -0.2] : [C.coat, 0.2]; }); return; }
    F.tube([add(n, [-2.5, 1]), add(n, [-1.9, -0.4]), add(n, [-0.3, -1])], [0.95, 0.7], function (t, w) { return w > 0.4 ? [C.trim, 0.3] : [C.coat, 0.4]; });
    F.tube([add(n, [2.5, 1]), add(n, [1.9, -0.4]), add(n, [0.3, -1])], [0.95, 0.7], function (t, w) { return w < -0.4 ? [C.trim, 0.3] : [C.coat, 0]; });
    clasp(F, C, add(n, [0, -1.3]));
  }

  // ---------------------------------------------------------------- 正面、背面的姿勢。b = 1 背面。x 是畫面的左右
  function poseFront(i, b) {
    var w, a, sn, cs, P = { hip: [0, 11.6], sx: 0, tilt: 0, bob: 0, hx: 0, hy: 0, blink: 0, hurt: 0, ph: 0, wave: 0.6, sw: 0, len: 17.6, out: 1, hl: [-8.6, 3.4], hr: [8.6, 3.4], open: 0.9, cph: 0.4,
      L: [[-1.8, 6.4], [-1.9, 1.7], 0], R: [[1.8, 6.4], [1.9, 1.7], 0], arms: [[[-4, 14.4], [-1.5, 16.2], 0]], point: 0 };
    if (b) P.arms = [];
    if (i < POSE.WALK) {                                 // 站著
      w = i; a = w / 6 * TAU; P.bob = [0, 0, -0.4, -0.7, -0.5, 0][w]; P.ph = a; P.wave = 0.9; P.sw = Math.sin(a) * 0.7; P.cph = 0.4 + Math.sin(a) * 0.5; P.blink = w === 5 ? 1 : 0; P.hl = [-8.6 - Math.sin(a) * 0.5, 3.4]; P.hr = [8.6 - Math.sin(a) * 0.5, 3.4]; P.tilt = Math.sin(a) * 0.02;
      if (!b) P.arms = [[[-4, 14.4 + P.bob], [-1.5, 16.2 + P.bob * 0.8], 0]];
    } else if (i < POSE.KICKR) {                         // 走路：一腳往前（畫面上低一點、大一點），一腳往後抬起來
      w = i - POSE.WALK; a = w / 8 * TAU; sn = Math.sin(a); cs = Math.cos(a); var foot = function (s, q) { var f = b ? -q : q, up = Math.max(0, -q) * 2.6; return [[s * (1.8 - Math.max(0, q) * 0.2), 6.4 + up * 0.5 + Math.max(0, f) * 0.5], [s * (1.6 - Math.abs(q) * 0.4), 1.7 + up], q < -0.35 ? 3 : 0]; };
      P.L = foot(-1, sn); P.R = foot(1, -sn); P.bob = Math.abs(cs) * 1.1 - 0.5; P.sx = sn * 0.5; P.tilt = -sn * 0.045; P.ph = a; P.wave = 1; P.sw = -sn * 1.6; P.len = 16.6 + Math.abs(sn) * 0.7; P.out = 1.12 + Math.abs(cs) * 0.08; P.cph = 0.4 + sn * 1.3; P.open = 1.3 + Math.abs(sn) * 0.5;
      P.hl = [-9.4 - sn * 1.1, 4 + Math.max(0, sn) * 0.9]; P.hr = [9.4 - sn * 1.1, 4 + Math.max(0, -sn) * 0.9];
      if (!b) P.arms = [[[-4.2, 14], [-2 + sn * 0.5, 15 + P.bob], 0]];
    } else if (i < POSE.POINT) {                         // 踹：左右腳輪流
      var s = i < POSE.KICKL ? 1 : -1; w = (i - POSE.KICKR) % 4; P.kick = s; P.ph = w * 1.4; P.wave = 1.2; P.bob = [-0.7, 0.2, 0.6, 0][w]; P.sx = -s * [0.4, 0.9, 1.1, 0.5][w]; P.tilt = s * [0.03, 0.09, 0.11, 0.04][w]; P.cph = 0.4 + w * 1.1; P.open = [1.6, 3, 3.6, 2][w];
      P.sw = -s * [0.4, 1.8, 2.6, 1.2][w]; P.len = [17.4, 15.4, 13.8, 16][w]; P.out = [1, 1.3, 1.5, 1.2][w]; P.hl = [[-8.8, 3.6], [-11, 5.4], [-12.4, 7], [-10, 4.6]][w]; P.hr = [[8.8, 3.6], [11, 5.4], [12.4, 7], [10, 4.6]][w];
      var kp = b ? [[[3.4, 11], [2.8, 6.4], 1], [[6.6, 12.4], [12.4, 15.6], 1], [[7.8, 13.6], [15.4, 19.4], 1], [[5.6, 11], [8.4, 8.6], 1]][w] : [[[2.6, 13.4], [2.4, 9.4], 0], [[2.6, 12.6], [2.2, 8.6], 2, 0.86], [[2.2, 11.2], [1.2, 5.4], 2, 1.08], [[2.6, 12], [2.2, 6.6], 0]][w];
      var kk = [[kp[0][0] * s, kp[0][1]], [kp[1][0] * s, kp[1][1]], kp[2], kp[3]], st = [[-1.6 * s, 6.2], [-1.9 * s, 1.7], 0]; if (s > 0) { P.R = kk; P.L = st; } else { P.L = kk; P.R = st; }
      P.arms = [[[-5.8, 15], [-8.6, 17.2 + w * 0.4], 0], [[5.8, 15], [8.6, 16.4 + w * 0.5], 0]];
    } else if (i < POSE.FALL) {                          // 揮動巨尾：手舉高、往下指（正面 = 指向畫面外，背面 = 指向遠處）
      w = i - POSE.POINT; P.point = 1; P.ph = w * 1.2; P.wave = 1; P.sx = [0, -0.3, 0.3, 0.3, 0][w]; P.tilt = [0.02, 0.06, -0.05, -0.05, 0][w]; P.bob = [0.2, 0.8, -0.8, -0.7, 0][w]; P.cph = 0.4 + w * 0.8; P.open = [1.2, 1.4, 2.4, 2.2, 1.3][w]; P.sw = [0, 0.5, -1.4, -1, 0][w]; P.len = [17.4, 18, 15.4, 15.8, 17][w]; P.out = [1, 1, 1.3, 1.25, 1.1][w];
      P.hl = [[-8.6, 3.6], [-8.4, 4.2], [-11, 5], [-10.6, 4.6], [-9.2, 3.6]][w]; P.hr = [[8.6, 3.6], [8.4, 4.2], [11, 5], [10.6, 4.6], [9.2, 3.6]][w];
      P.arms = [b ? [[[6, 17], [8.6, 21.6]], [[7.4, 21], [8.2, 28.6]], [[7, 18.6], [10.8, 23.4]], [[6.4, 18.4], [9.8, 22.8]], [[5.6, 14.6], [7.4, 15.6]]][w] : [[[-6, 17], [-8.6, 21.6]], [[-6.2, 21], [-6.6, 28.4]], [[-5.4, 14.6], [-4.6, 9.8]], [[-5.4, 14.4], [-4.4, 9.2]], [[-4.8, 14], [-4, 12.6]]][w]];
    } else if (i >= POSE.HURT) {
      w = i - POSE.HURT; P.blink = w < 2 ? 1 : 0; P.hurt = 1; P.ph = w * 1.6; P.wave = 1.6; P.bob = [-0.5, -2, -0.8][w]; P.sx = [0.9, -0.6, 0][w]; P.tilt = [-0.14, 0.12, 0.03][w]; P.hy = [0.4, -1, -0.3][w]; P.cph = 1 + w; P.open = [1.8, 1.2, 1][w]; P.sw = [-1.8, 1.4, 0.4][w]; P.len = [16, 16.4, 17.2][w]; P.out = [1.35, 1.1, 1][w];
      P.hl = [[-10.4, 4.4], [-9, 3], [-8.8, 3.2]][w]; P.hr = [[10.4, 4.4], [9, 3], [8.8, 3.2]][w]; P.L = [[[-2.8, 6.2], [-3.4, 1.7], 0], [[-2.6, 5.4], [-2.6, 1.7], 0], P.L][w]; P.R = [[[2.8, 6.2], [3.4, 1.7], 0], [[2.6, 5.4], [2.6, 1.7], 0], P.R][w];
      if (!b) P.arms = [[[[-5, 15.6], [-3.4, 19.8], 0], [[5, 15.6], [3.4, 19.2], 0]], [[[-4.2, 13], [-1.4, 14.6], 0], [[4.2, 13], [1.4, 13.6], 0]], [[[-4, 13.6], [-1.5, 15.2], 0]]][w];
    } else {                                             // 倒下的前兩格：晃一下、跪下
      w = i - POSE.FALL; P.blink = w; P.hurt = 1; P.ph = 1 + w * 2; P.wave = 1.4; P.bob = [-0.6, -5.6][w]; P.sx = [0.8, -0.6][w]; P.tilt = [-0.16, 0.24][w]; P.hy = [0.3, -1.2][w]; P.cph = 2 + w; P.open = [1.6, 1.4][w]; P.sw = [-1.6, 1.8][w]; P.len = [16.4, 14.6][w]; P.out = [1.3, 1.25][w];
      P.hl = [[-10, 4.4], [-10.6, 1.2]][w]; P.hr = [[10, 4.4], [10.6, 1.2]][w]; P.L = [[[-2.8, 6.2], [-3.2, 1.7], 0], [[-2.6, 2.2], [-2.8, 1.6], 3]][w]; P.R = [[[2.8, 6.2], [3.2, 1.7], 0], [[2.6, 2.2], [2.8, 1.6], 3]][w]; P.ground = 0.6;
      if (!b) P.arms = [[[[-5, 15.6], [-4, 20], 0]], [[[-5.4, 8.6], [-5.2, 3], 0], [[5.4, 8.6], [5.4, 3.4], 0]]][w];
    }
    return tall(P);
  }
  function drawFront(F, C, pi, b, info) {
    var P = poseFront(pi, b), hip = [P.hip[0] + P.sx * 0.5, P.hip[1] + P.bob], T = P.tilt;
    function up(x, y) { return add(hip, rot([x, y], -T * 0.6)); }
    var nk = up(P.sx * 0.5, 8.6), O = { nk: nk, hl: P.hl, hr: P.hr, ph: P.cph, open: P.open }, H = add(up(P.sx * 0.7, 13.2), [P.hx, P.hy]);
    var h = { blink: P.blink, hurt: P.hurt, ph: P.ph, wave: P.wave, sw: P.sw, len: P.len, out: P.out, ground: P.ground === undefined ? 0.6 : P.ground };
    function L(q, s) { legFront(F, C, add(hip, [s * 1.25, 0]), q[0], q[1], b && q[2] === 0 ? 1 : q[2], q[3]); }
    function dress() { F.cloth([up(-2.2, 8), up(-1.2, 3.2), up(-3.9, -3.6)], [up(2.2, 8), up(1.2, 3.2), up(3.9, -3.6)], function (a) { return 0.4 * Math.sin(a * 3.14) + 0.18 * Math.cos(a * 27); }, dressMat(F, C, b ? 0 : 1)); }
    function arms(f) { P.arms.forEach(function (q) { var s = q[1][0] + q[0][0] < 0 ? -1 : 1; arm(F, C, up(s * 2.4, 7.2), q[0], q[1], f, P.point); }); }
    if (b) {
      if (P.kick > 0) L(P.R, 1); if (P.kick < 0) L(P.L, -1);
      if (P.arms.length) arms(false);
      if (P.kick !== -1) L(P.L, -1); if (P.kick !== 1) L(P.R, 1);
      dress(); capeBack(F, C, O); collarFront(F, C, nk, 1); headBack(F, C, H, T, h, info);
    } else {
      hairFall(F, C, H, T, h, 0); capeFront(F, C, O, 0);
      if (P.kick !== -1) L(P.L, -1); if (P.kick !== 1) L(P.R, 1);
      dress(); capeFront(F, C, O, 1);
      F.tube([up(0, 7.8), add(H, [0, -3])], [0.85, 0.85], [C.skin, -1.1]);
      if (P.kick > 0) L(P.R, 1); if (P.kick < 0) L(P.L, -1);
      collarFront(F, C, nk, 0);
      if (!P.point || pi > POSE.POINT + 1) { if (!P.point) arms(false); headFront(F, C, H, T, h, info); if (P.point) arms(false); } else { headFront(F, C, H, T, h, info); arms(false); }
    }
    info.hands = P.arms.map(function (q) { return q[1]; }); if (P.kick) info.foot = (P.kick > 0 ? P.R : P.L)[1];
  }

  // 倒下的後四格（三個面共用）：往後倒、落地、躺平、披風慢慢蓋下來。頭在後面、腳在前面
  function drawFall(F, C, w, info) {
    var ang = [0.82, 1.32, 1.5, 1.5][w], hip = [[2.4, 7], [3.4, 3.2], [4, 2.4], [4, 2.3]][w], k = [0, 0.5, 0.85, 1][w];
    function up(x, y) { return add(hip, rot([x, y], ang)); }
    var H = up(0.4, 13 - w * 0.1); H[1] = Math.max(5.2, H[1]);
    legSide(F, C, hip, [[8, 9.4], [9.6, 6], [10.2, 3.6], [10.4, 2.8]][w], [[12, 3], [16, 4], [16.8, 2.1], [17, 2]][w], [0.5, 1.0, 1.3, 1.3][w], true);
    legSide(F, C, hip, [[7.6, 5], [9.4, 2.9], [9.8, 2.2], [10, 2]][w], [[10.6, 1.7], [15.6, 1.9], [16, 1.6], [16, 1.6]][w], [0.2, 0.8, 1.2, 1.25][w], false);
    F.tube([hip, up(0, 7)], [2.2, 1.8], C.dress);
    var h = { blink: 1, hurt: w < 2 ? 1 : 0, hair: [[-8.4, -8], [-9, -4.4], [-8.2, -4], [-8.4, -4.2]][w], wave: [2, 1.4, 0.6, 0.4][w], ph: w * 1.2, lock: [0, 0.3, 0.4, 0.4][w], ground: 0.6 };
    var tp = [[4.4, 12], [4, 8.4], [3.8, 6], [3.8, 5]][w];      // 披風：先被風掀起來，再一格一格塌下來蓋住身體
    F.cloth([up(-1.6, 8), [lerp(H[0], 0, 0.5), tp[1] * 0.5], [-9 + w * 0.6, 0.5]], [up(2.4, 8), tp, [[9, 6.4], [10.8, 3.8], [11.6, 1.6], [12, 0.9]][w]], function (a) { return 0.6 * (1 - k) * Math.sin(a * 3.14); }, capeMat(F, C, 1.7, w * 1.1, 0, 0, 20));
    hairBackSide(F, C, H, ang * 0.86, h);
    headSide(F, C, H, ang * 0.86, h, info);
    var ha = [[-1.4, 11.8], [-1, 8.4], [0.4, 3.2], [0.8, 2.2]][w]; arm(F, C, up(1, 6.4), [[0.6, 10.4], [0.6, 6.8], [1.4, 4.8], [1.8, 4]][w], ha, false, false); info.hands = [ha];
  }

  // 描邊：最外圈很深的藍黑；裡面被上一層蓋住的邊用自己的深色
  function finish(F, C, info, side) {
    var data = new Uint8ClampedArray(N * 4), solid = new Uint8Array(N), x, y, i, k;
    for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
      i = y * CELL + x; var me = F.o[i], q = i * 4, a = x > 0 ? F.o[i - 1] : 0, b = x < CELL - 1 ? F.o[i + 1] : 0, c = y > 0 ? F.o[i - CELL] : 0, d = y < CELL - 1 ? F.o[i + CELL] : 0;
      if (me) {
        k = a > me || b > me || c > me || d > me ? 0.58 : 1; if (k === 1 && (!a || !b || !c || !d)) k = 0.82;
        data[q] = F.c[i * 3] * k; data[q + 1] = F.c[i * 3 + 1] * k; data[q + 2] = F.c[i * 3 + 2] * (k < 1 ? k + 0.06 : 1); data[q + 3] = 255; solid[i] = 1;
      } else if (a || b || c || d) { data[q] = C.out[0]; data[q + 1] = C.out[1]; data[q + 2] = C.out[2]; data[q + 3] = 255; solid[i] = 1; }
    }
    // 裁掉四周的空白（一格少一半以上的記憶體）：x、y = 裁下來的左上角在 256×256 裡的位置
    var x0 = CELL, y0 = CELL, x1 = 0, y1 = 0; for (i = 0; i < N; i++) if (solid[i]) { x = i % CELL; y = (i / CELL) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    var w = x1 - x0 + 1, h = y1 - y0 + 1, cut = new Uint8ClampedArray(w * h * 4); for (y = 0; y < h; y++) cut.set(data.subarray(((y + y0) * CELL + x0) * 4, ((y + y0) * CELL + x0 + w) * 4), y * w * 4);
    function px(p) { return p ? F.cell(p) : null; }
    return { x: x0, y: y0, w: w, h: h, data: cut, info: { head: px(info.head), eyes: (info.eyes || []).map(px), hands: (info.hands || []).map(px), foot: px(info.foot) } };
  }

  /*
   * 算一格：dir 0 ~ 7（0 右、順時針）、pose 0 ~ 35。回傳 { x, y, w, h, data RGBA（裁掉空白之後的那一塊）、info: { head, eyes, hands, foot }（在 256×256 裡的位置，沒有就是 null 或空的）}
   */
  function frame(look, dir, pose) {
    var C = colorsOf(look || {}), F = new Frame(SIDE[dir]), info = {};
    if (pose >= POSE.FALL + 2 && pose < POSE.HURT) drawFall(F, C, pose - POSE.FALL - 2, info); else if (SIDE[dir]) drawSide(F, C, pose, PITCH[dir], info); else drawFront(F, C, pose, dir === 6 ? 1 : 0, info);
    return finish(F, C, info);
  }

  /*
   * 照狀態挑姿勢，和 PA.Serpent.pick 一樣，多兩個：back = 往背後的方向走（腳步倒著播）、hurt = 挨打之後幾秒
   */
  function pick(s) {
    var t = s.t || 0, ph;
    if (s.fall !== undefined && s.fall !== null) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.24 ? 1 : (s.fall < 0.36 ? 2 : (s.fall < 0.5 ? 3 : (s.fall < 0.8 ? 4 : 5)))));
    if (s.kick) return (s.kick.left ? POSE.KICKL : POSE.KICKR) + (s.kick.k < 0.3 ? 0 : (s.kick.k < 0.42 ? 1 : (s.kick.k < 0.78 ? 2 : 3)));
    if (s.point !== undefined && s.point !== null && s.point < 0.5) return POSE.POINT + (s.point < 0.06 ? 0 : (s.point < 0.15 ? 1 : (s.point < 0.22 ? 2 : (s.point < 0.42 ? 3 : 4))));
    if (s.hurt !== undefined && s.hurt !== null && s.hurt < 0.26) return POSE.HURT + (s.hurt < 0.09 ? 0 : (s.hurt < 0.19 ? 1 : 2));
    if (s.moving) { ph = Math.floor(s.phase !== undefined ? s.phase : t / 0.075); if (s.back) ph = -ph; return POSE.WALK + (ph % 8 + 8) % 8; }
    var b = ((t / 0.22) | 0) % 23; return POSE.IDLE + (b === 22 ? 5 : b % 6 === 5 ? 0 : b % 6);
  }

  // 瞄準的角度 → 第幾個方向；last = 現在的方向：要超過交界一點點才換，才不會在正面和側面之間一直跳
  function turn(aim, last) {
    var a = ((aim / TAU * 8) % 8 + 8) % 8, d;
    if (last !== undefined) { d = Math.abs(a - last); if (Math.min(d, 8 - d) < 0.62) return last; }
    return Math.round(a) % 8;
  }

  var API = { frame: frame, pick: pick, turn: turn, CELL: CELL, SCALE: SCALE, AX: AX, AY: AY, FOOT: FOOT, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, ACTS: ACTS, DIRS: 8, SIDE: SIDE, PITCH: PITCH, SPEND: 3 };
  // 當成 Web Worker 載入時：收到 { look, list: [[dir, pose], …] } 就一格一格算好送回去
  if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = function (m) { m.data.list.forEach(function (q) { var f = frame(m.data.look, q[0], q[1]); self.postMessage({ dir: q[0], pose: q[1], f: f }, [f.data.buffer]); }); };
  }
  return API;
});
