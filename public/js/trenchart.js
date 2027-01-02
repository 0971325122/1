/*
 * PIXEL ARENA - 戰壕（V0.73）的像素圖：整張地圖、彈坑、重機槍、落點的紅圈、爆炸、照明彈
 *
 * 只算像素，不碰 canvas，Node 也能載入（tools/map-trench.js 畫俯視圖、測試檢查用）。放到畫面上的是 public/js/trenchwar.js。
 * 每一個函式回傳 { w, h, d（RGBA）}，有 ax、ay 的話是對準位置的那一點。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(Math);
  else { root.PA = root.PA || {}; root.PA.TrenchArt = factory(Math); }      // Math 傳進來當區域變數：整張地圖近百萬個像素，每次都去找全域的會慢很多
})(typeof self !== 'undefined' ? self : this, function (Math) {
  'use strict';
  var T = 16, TAU = Math.PI * 2;
  function hx(s) { var v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function pal() { return Array.prototype.map.call(arguments, hx); }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, y, s) {
    var fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
  }
  function step(P, v) { return P[Math.max(0, Math.min(P.length - 1, Math.floor(v * P.length)))]; }

  // 陰天：泥、濕木頭、麻袋、鏽鐵，飽和度都很低；唯一的亮色是火和紅圈
  var INK = [14, 13, 14], MUD = pal('#39322a', '#433a30', '#4d4337', '#584c3e', '#645747'), CHURN = pal('#2c2824', '#36302a', '#403831', '#4b4238', '#574c3f'), GRASS = pal('#3e4230', '#4c5038', '#5b5e42'),
    DUCK = pal('#3b2f24', '#4c3d2e', '#5f4c39', '#725c45', '#876e53'), PITCH = pal('#1b1917', '#242120', '#2e2a27'), BAG = pal('#4a4232', '#62583f', '#7a6f50', '#938664', '#ab9d78'), WATER = pal('#22292a', '#2b3435', '#364142', '#47555a', '#6b7a7c'),
    IRON = pal('#24262a', '#34373c', '#484c52', '#62676d', '#878c90'), RUST = pal('#3c241b', '#553223', '#71432c', '#8f5a3a'), HULL = pal('#33352c', '#43463a', '#555848', '#696d58', '#80846b'), WOOD = pal('#2b211a', '#3e3025', '#564333', '#6f5842'),
    CANVAS = pal('#4a4a38', '#5c5c46', '#706f55', '#878568'), EARTH = pal('#1d1a18', '#26221e', '#302a25', '#3b342d'), BRASS = pal('#6b5426', '#a3823a', '#d9b85c'), FIRE = pal('#8c3a1c', '#d9662a', '#ffae4a', '#ffe6a0', '#fff9e4');

  var SMOKE = pal('#2b2a2b', '#3a393a', '#4c4b4b', '#625f5c', '#7b7772');

  function Pix(w, h) {
    var d = new Uint8ClampedArray(w * h * 4);
    var P = {
      w: w, h: h, d: d,
      put: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = a === undefined ? 255 : a; },
      mix: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; if (!d[k + 3]) { d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = a * 255; return; } d[k] += (q[0] - d[k]) * a; d[k + 1] += (q[1] - d[k + 1]) * a; d[k + 2] += (q[2] - d[k + 2]) * a; },
      rect: function (x, y, a, b, q) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) P.put(x + i, y + j, q); },
      shade: function (x, y, a, b, s) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) P.mix(x + i, y + j, INK, s); },
      disc: function (cx, cy, r, f) { for (var j = -Math.ceil(r); j <= r; j++) for (var i = -Math.ceil(r); i <= r; i++) { var q = i * i + j * j; if (q <= r * r) f(cx + i, cy + j, Math.sqrt(q) / r, i, j); } },
      line: function (x0, y0, x1, y1, q) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) P.put(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, q); }
    };
    return P;
  }

  // ================================================================== 彈坑（r 半徑、seed 長相、wet 坑底積水）：邊緣是翻出來的土，左上受光、右下是影子
  function pitInto(P, cx, cy, r, seed, wet) {
    var R = Math.ceil(r + 7), i, j;
    for (j = -R; j <= R; j++) for (i = -R; i <= R; i++) {
      var d = Math.sqrt(i * i + j * j), a = Math.atan2(j, i), w = (noise(Math.cos(a) * 9 + seed * 7, Math.sin(a) * 9 + seed * 3, 3) - 0.5) * 5, e = d + w, x = cx + i, y = cy + j, s = hash(x + seed, y);
      var lit = (-i - j) / (d + 1) * 0.5;                  // 1 = 左上、-1 = 右下
      if (e > r + 5) { if (s > 0.86 && e < r + 7) P.put(x, y, CHURN[1]); continue; }
      if (e > r - 1) {                                     // 翻出來的土堆
        var t = (e - r + 1) / 6; if (t > 0.55 && s < (t - 0.5) * 1.6) continue;
        P.put(x, y, step(CHURN, 0.55 + lit * 0.5 + s * 0.16 - t * 0.2)); continue;
      }
      var k = e / r;                                       // 坑裡：左上的內壁背光、右下的內壁受光，越往中間越暗
      var v = k > 0.55 ? 0.42 - lit * 0.55 + s * 0.12 : 0.16 + s * 0.12 - lit * 0.1;
      if (wet && k < 0.52) { P.put(x, y, k > 0.46 ? WATER[0] : step(WATER, 0.25 + noise(x + seed * 11, y * 2, 7) * 0.5 + (s > 0.985 ? 0.4 : 0))); continue; }
      P.put(x, y, v < 0.14 ? PITCH[1] : step(CHURN, v));
    }
    for (i = 0; i < r * 0.5; i++) { var q = hash(i, seed * 5) * TAU, D = r + 3 + hash(i, seed + 9) * 9, X = cx + Math.cos(q) * D, Y = cy + Math.sin(q) * D; P.put(X, Y, CHURN[hash(i, 3) > 0.5 ? 3 : 0]); if (hash(i, 8) > 0.6) P.put(X + 1, Y, CHURN[2]); }
  }
  function crater(r, seed) { var n = Math.ceil(r + 13), P = Pix(n * 2, n * 2); pitInto(P, n, n, r, seed, false); P.ax = P.ay = n; return P; }

  // ================================================================== 整張地圖
  function paint(map) {
    var w = map.W * T, h = map.H * T, P = Pix(w, h), put = P.put, mix = P.mix, rect = P.rect, shade = P.shade, x, y, i, j, k, c, K = map.trench;
    function tile(tx, ty) { return tx < 0 || ty < 0 || tx >= map.W || ty >= map.H ? 'X' : map.tiles[ty][tx]; }
    function floor(ch) { return ch === 'k' || ch === 'l'; }
    function damp(tx, ty) { for (var b = -1; b <= 1; b++) for (var a = -1; a <= 1; a++) if (tile(tx + a, ty + b) === 'p') return true; return false; }
    // 積水：格子的形狀抹圓，邊緣用雜訊弄不規則
    function wet(px, py) { var s = 0, n = 0, a, b; if (!damp(px >> 4, py >> 4)) return 0; px += (noise(px + 31, py, 11) - 0.5) * 14; py += (noise(px, py + 57, 11) - 0.5) * 12; for (b = -2; b <= 2; b++) for (a = -2; a <= 2; a++) if (a * a + b * b < 7) { n++; if (tile((px + a * 7) >> 4, (py + b * 6) >> 4) === 'p') s++; } return s / n + (noise(px, py, 13) - 0.5) * 0.55 + (noise(px + 70, py, 5) - 0.5) * 0.12; }

    // ---- 地面 ----
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var ch = tile(x >> 4, y >> 4), lx = x & 15, ly = y & 15, n = noise(x, y, 26) * 0.5 + noise(x + 500, y, 9) * 0.32 + noise(x, y + 900, 4) * 0.18, s = hash(x, y), q;
      if (ch === 'k') {                                    // 戰壕底：爛泥上鋪木板，兩側留一道泥溝
        var lf = !floor(tile((x - 5) >> 4, y >> 4)), rt = !floor(tile((x + 5) >> 4, y >> 4)), up = !floor(tile(x >> 4, (y - 5) >> 4)), dn = !floor(tile(x >> 4, (y + 4) >> 4));
        var across = floor(tile(x >> 4, (y >> 4) - 1)) && floor(tile(x >> 4, (y >> 4) + 1)) && floor(tile(x >> 4, (y >> 4) - 2));      // 南北向的戰壕：木板橫著鋪
        var v = across ? y : x, u = across ? x : y, no = Math.floor(v / 5), bad = hash(no, (across ? x >> 6 : y >> 6) + 40);
        if (lf || rt || up || dn) q = step(CHURN, 0.05 + n * 0.5); else if (v % 5 === 4 || bad > 0.93) q = PITCH[v % 5 === 4 ? 0 : 1];
        else { q = step(DUCK, 0.16 + bad * 0.36 + n * 0.34 + (v % 5 === 0 ? 0.16 : 0)); if (s > 0.965) q = DUCK[0]; if (u % 32 === 7 && v % 5 === 2) q = IRON[3]; }
        if (noise(x + 90, y + 40, 15) > 0.76) q = [q[0] * 0.72, q[1] * 0.78, q[2] * 0.84];      // 踩濕的地方
      } else if (ch === 'n' || ch === 'w') {
        q = step(CHURN, 0.04 + n * 0.9 + (s - 0.5) * 0.12); if (noise(x, y, 5) > 0.79) q = CHURN[0]; if (s > 0.994) q = BAG[1];
      } else if (ch === '#' || ch === 'X') q = MUD[0];
      else {
        q = step(MUD, 0.02 + n * 0.94 + (s - 0.5) * 0.1); var gr = noise(x + 300, y + 77, 31); if (gr > 0.6 && s > 0.9 - (gr - 0.6) * 1.5) q = GRASS[(s * 97 | 0) % 3];
        var ru = Math.abs(((x + Math.sin(y / 37) * 7) % 96) - 48); if (ru < 4 && ch === 'm' && n < 0.62) q = MUD[ru < 2 ? 0 : 1];      // 車輪壓過的兩道
      }
      if (ch === 'p' || (ch !== 'k' && ch !== 'l' && ch !== '#' && ch !== 'X')) { var wv = wet(x, y); if (wv > 0.4) q = wv < 0.47 ? WATER[0] : step(WATER, 0.2 + noise(x, y * 2.4, 11) * 0.55 + (wv < 0.54 ? -0.1 : 0)); else if (wv > 0.33) q = CHURN[0]; }
      put(x, y, q);
    }
    // ---- 一開始就有的彈坑 ----
    K.craters.forEach(function (o, n) { pitInto(P, Math.round(o[0]), Math.round(o[1]), o[2], n + 3, n % 3 !== 1); });

    // ---- 木梯、出入口：沙袋的缺口，斜靠著一把木梯（往兩邊走的）----
    for (y = 1; y < map.H - 1; y++) for (x = 1; x < map.W - 1; x++) if (tile(x, y) === 'l') {
      var X = x * T, Y = y * T; rect(X, Y, 16, 16, CHURN[1]); for (j = 0; j < 16; j++) for (i = 0; i < 16; i++) put(X + i, Y + j, step(CHURN, 0.1 + noise(X + i, Y + j, 5) * 0.5));
      if (tile(x, y - 1) !== 'l') {                        // 上面那一格畫整把（兩格高，中間的 20 px）
        shade(X - 1, Y + 8, 18, 19, 0.3); rect(X - 2, Y + 6, 20, 2, WOOD[3]); rect(X - 2, Y + 8, 20, 1, WOOD[0]); rect(X - 2, Y + 24, 20, 2, WOOD[3]); rect(X - 2, Y + 26, 20, 1, WOOD[0]);
        for (i = 0; i < 20; i += 4) { rect(X - 2 + i, Y + 8, 2, 16, WOOD[2]); rect(X - 2 + i, Y + 8, 1, 16, WOOD[3]); put(X - 1 + i, Y + 7, IRON[3]); put(X - 1 + i, Y + 25, IRON[3]); }
      }
    }

    // ---- 沙袋牆的影子、沙袋 ----
    function bag(ch) { return ch === '#' || ch === 'X'; }
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) if (bag(tile(x, y)) || tile(x, y) === '~') {
      if (!bag(tile(x, y + 1))) shade(x * T, y * T + 16, 16, 5, 0.42); if (!bag(tile(x + 1, y))) shade(x * T + 16, y * T, 4, 16, 0.34); if (!bag(tile(x - 1, y)) && tile(x - 1, y) === 'k') shade(x * T - 2, y * T, 2, 16, 0.2);
    }
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) {
      c = tile(x, y); X = x * T; Y = y * T;
      if (c === 'X') {                                     // 外框：炸爛的土堤，上面插著斷掉的木樁
        for (j = 0; j < 16; j++) for (i = 0; i < 16; i++) put(X + i, Y + j, step(EARTH, noise(X + i, Y + j, 8) * 0.8 + hash(X + i, Y + j) * 0.2));
        if (!bag(tile(x, y + 1)) || !bag(tile(x, y - 1))) { k = hash(x, y + 5); if (k > 0.5) { rect(X + 5 + k * 4, Y + 3, 3, 8, WOOD[1]); rect(X + 5 + k * 4, Y + 3, 1, 8, WOOD[3]); } }
      } else if (c === '#') {
        for (j = 0; j < 4; j++) {                          // 四排沙袋，上下錯開半個；邊上的那一排亮一點，看得出高度
          var off = (j & 1) * 5 + (y & 1) * 2, edge = (j === 0 && !bag(tile(x, y - 1))) || (j === 3 && !bag(tile(x, y + 1)));
          for (i = 0; i < 16; i++) for (k = 0; k < 4; k++) {
            var bx = X + i + off, id = Math.floor(bx / 10), px = bx - id * 10, tone = hash(id, y * 4 + j), Q;
            if (px === 9 || k === 3) Q = BAG[0]; else { Q = BAG[1 + Math.floor(tone * 1.9) + (k === 0 ? 1 : 0)]; if ((px === 0 || px === 8) && k !== 1) Q = BAG[1]; if (tone > 0.9 && k === 1 && px > 2 && px < 6) Q = MUD[1]; }
            if (!edge && bag(tile(x, y - 1)) && bag(tile(x, y + 1)) && bag(tile(x - 1, y)) && bag(tile(x + 1, y))) Q = [Q[0] * 0.78, Q[1] * 0.78, Q[2] * 0.78];
            put(X + i, Y + j * 4 + k, Q);
          }
        }
        if (!bag(tile(x, y - 1))) for (i = 0; i < 16; i++) mix(X + i, Y, BAG[4], 0.6); if (!bag(tile(x, y + 1))) rect(X, Y + 15, 16, 1, INK); if (!bag(tile(x - 1, y))) for (j = 0; j < 16; j++) mix(X, Y + j, BAG[4], 0.45); if (!bag(tile(x + 1, y))) rect(X + 15, Y, 1, 16, BAG[0]);
      } else if (c === '~') {                              // 射口：只疊一層沙袋，中間墊著木板
        for (j = 0; j < 16; j++) for (i = 0; i < 16; i++) { bx = (Y + j + (i > 7 ? 5 : 0)); id = Math.floor(bx / 10); px = bx - id * 10; put(X + i, Y + j, px === 9 || i === 7 || i === 15 ? PITCH[2] : BAG[(i === 0 || i === 8 ? 2 : 1) + (hash(id, x + i * 0 + (i > 7 ? 9 : 0)) > 0.6 ? 1 : 0)]); }
        if (tile(x, y - 1) !== '~') { rect(X, Y + 11, 16, 10, WOOD[1]); rect(X, Y + 11, 16, 1, WOOD[3]); rect(X, Y + 15, 16, 1, WOOD[0]); }
      }
    }

    // ---- 鐵絲網：交叉的木樁，捲成一圈一圈的刺鐵絲 ----
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) if (tile(x, y) === 'w') {
      X = x * T; Y = y * T; var vert = tile(x, y - 1) === 'w' || tile(x, y + 1) === 'w', L = vert ? Y : X, even = ((vert ? x : y) & 1) === 0;
      if (((vert ? y : x) + (even ? 0 : 1)) % 2 === 0) { P.line(X + 4, Y + 4, X + 11, Y + 11, WOOD[2]); P.line(X + 11, Y + 4, X + 4, Y + 11, WOOD[3]); P.line(X + 5, Y + 4, X + 12, Y + 11, WOOD[0]); put(X + 7, Y + 7, IRON[4]); put(X + 8, Y + 8, IRON[4]); }
      for (k = 0; k < 2; k++) for (i = 0; i < 64; i++) {   // 兩股螺旋
        var tt = (L + i / 4) * 0.62 + k * 2.1, a = L + i / 4 + Math.sin(tt * 1.0) * 3, b = 7.5 + Math.cos(tt) * (5.6 - k), gx = vert ? X + b : a, gy = vert ? a : Y + b;
        mix(gx + 1, gy + 1, INK, 0.34); put(gx, gy, IRON[Math.sin(tt) > 0.3 ? 4 : 3]);
      }
      for (i = 0; i < 5; i++) { var sx = X + 2 + hash(x * 9 + i, y) * 12, sy = Y + 2 + hash(y * 9 + i, x) * 12; put(sx, sy, IRON[4]); put(sx + 1, sy - 1, RUST[3]); }
      if (hash(x, y * 3) > 0.9) { rect(X + 6, Y + 5, 5, 3, CANVAS[1]); rect(X + 7, Y + 8, 2, 4, CANVAS[0]); }      // 勾住的破布
    }

    // ---- 擺設 ----
    map.objects.forEach(function (o, no) { thing(P, o, no); });
    return P;
  }

  function thing(P, o, no) {
    var rect = P.rect, put = P.put, x = o.x, y = o.y, w = o.w, h = o.h, cx = x + w / 2, cy = y + h / 2, i, j, k, a;
    function plank(px, py, pw, ph, q) { rect(px, py, pw, ph, INK); rect(px + 1, py + 1, pw - 2, ph - 2, WOOD[q]); rect(px + 1, py + 1, pw - 2, 1, WOOD[Math.min(3, q + 1)]); }
    if (o.type !== 'supply') P.shade(x + 2, y + h, w, 4, 0.42);
    switch (o.type) {
      case 'stump':                                        // 斷掉的樹幹：從上面看，焦黑的樹皮、裂開的木心，旁邊倒著一截
        for (i = 0; i < 6; i++) { a = i / 6 * TAU + o.v; P.line(cx, cy, cx + Math.cos(a) * 9, cy + Math.sin(a) * 8, WOOD[0]); }
        P.disc(cx, cy, 6.2, function (px, py, k, i2, j2) { put(px, py, k > 0.82 ? WOOD[0] : k > 0.64 ? WOOD[i2 + j2 < 0 ? 2 : 1] : DUCK[2 + ((Math.sqrt(i2 * i2 + j2 * j2) * 1.6 | 0) & 1) + (i2 + j2 < -2 ? 1 : 0)]); });
        P.line(cx - 1, cy - 4, cx + 2, cy + 4, PITCH[0]); P.line(cx - 4, cy + 1, cx + 1, cy, PITCH[0]); put(cx - 5, cy - 4, DUCK[4]); put(cx + 4, cy - 5, DUCK[4]); put(cx + 5, cy + 3, WOOD[3]);
        a = [0.5, 2.4, 4][o.v % 3]; for (i = 9; i < 27; i++) { var px = cx + Math.cos(a) * i, py = cy + Math.sin(a) * i; rect(px - 1, py - 1, 4, 4, INK); } for (i = 9; i < 27; i++) { px = cx + Math.cos(a) * i; py = cy + Math.sin(a) * i; rect(px, py - 1, 2, 3, WOOD[i % 7 === 0 ? 0 : 1]); put(px, py - 1, WOOD[3]); }
        break;
      case 'hedgehog': P.line(x, y + 1, x + 12, y + 11, IRON[0]); P.line(x, y, x + 12, y + 10, RUST[2]); P.line(x + 1, y, x + 12, y + 9, RUST[3]); P.line(x + 12, y + 1, x, y + 12, IRON[0]); P.line(x + 12, y, x, y + 11, RUST[1]); P.line(x + 11, y, x, y + 10, RUST[3]); P.line(x + 6, y - 1, x + 6, y + 13, RUST[2]); P.line(x + 7, y - 1, x + 7, y + 13, IRON[0]); rect(x + 5, y + 5, 3, 3, IRON[4]); break;
      case 'ammo':                                         // 木製彈藥箱：一箱打開，露出黃銅彈帶
        plank(x, y, w, h / 2, 2); plank(x, y + h / 2, w, h / 2, 1); rect(x + 2, y + 3, w - 4, h / 2 - 6, PITCH[0]); for (i = 0; i < w - 5; i += 2) { rect(x + 2 + i, y + 3, 1, h / 2 - 6, BRASS[1]); put(x + 2 + i, y + 3, BRASS[2]); }
        rect(x + 2, y + h / 2 + 4, w - 4, 1, WOOD[0]); rect(x + 4, y + h / 2 + 2, 5, 2, IRON[2]); rect(x + w - 2, y + 2 + (o.v ? 2 : 4), 3, 2, BRASS[1]); break;
      case 'crate': plank(x, y, w, h, 2); P.line(x + 2, y + 2, x + w - 3, y + h - 3, WOOD[0]); P.line(x + w - 3, y + 2, x + 2, y + h - 3, WOOD[0]); put(x + 1, y + 1, IRON[4]); put(x + w - 2, y + h - 2, IRON[3]); break;
      case 'crates': plank(x, y + 1, 13, h - 1, 2); plank(x + 12, y, 14, h - 3, 1); rect(x + 14, y + 2, 10, 1, WOOD[3]); rect(x + 15, y + 5, 7, 3, CANVAS[1]); rect(x + 2, y + 6, 9, 1, WOOD[0]); rect(x + 4, y + 8, 5, 3, IRON[1]); break;
      case 'barrel': P.disc(cx, cy, 4.6, function (px, py, k, i2) { put(px, py, k > 0.84 ? INK : k > 0.66 ? IRON[3] : RUST[i2 < 0 ? 2 : 1]); }); put(cx - 1, cy - 1, IRON[4]); break;
      case 'stove': rect(x, y, w, h, INK); rect(x + 1, y + 1, w - 2, h - 2, IRON[1]); rect(x + 1, y + 1, w - 2, 1, IRON[3]); P.disc(cx, cy, 3.4, function (px, py, k) { put(px, py, k > 0.8 ? IRON[3] : k > 0.45 ? FIRE[0] : FIRE[1]); }); rect(x + w - 4, y + 1, 3, 3, PITCH[0]); break;
      case 'bunk': plank(x, y, w, h, 1); rect(x + 2, y + 2, w - 4, h - 4, CANVAS[1]); for (j = 0; j < h - 5; j += 1) put(x + 3 + ((j * 7) % (w - 6)), y + 3 + j, CANVAS[(j >> 2) & 1 ? 2 : 0]); rect(x + 2, y + (o.v ? 3 : h - 9), w - 4, 6, CANVAS[3]); rect(x + 2, y + (o.v ? 9 : h - 10), w - 4, 1, INK); rect(x + 2, y + (h >> 1), w - 4, 1, CANVAS[0]); break;
      case 'tent':                                         // 帆布帳篷：中間一道脊，兩邊往下斜
        rect(x, y, w, h, INK); for (j = 1; j < h - 1; j++) for (i = 1; i < w - 1; i++) { k = Math.abs(j - h / 2) / (h / 2); put(x + i, y + j, j < h / 2 ? CANVAS[k > 0.1 ? 2 : 3] : CANVAS[k > 0.55 ? 0 : 1]); } rect(x + 1, y + (h >> 1) - 1, w - 2, 1, CANVAS[3]);
        for (i = 7; i < w; i += 8) for (j = 2; j < h - 2; j++) P.mix(x + i, y + j, INK, 0.25); rect(x + w / 2 - 4, y + 4, 8, 6, BAG[4]); rect(x + w / 2 - 1, y + 4, 2, 6, hx('#9a3a32')); rect(x + w / 2 - 4, y + 6, 8, 2, hx('#9a3a32')); for (i = 0; i < 4; i++) { put(x - 2, y + 2 + i * 6, WOOD[3]); put(x + w + 1, y + 2 + i * 6, WOOD[3]); } break;
      case 'howitzer': {                                   // 榴彈炮：炮口朝無人區（左右鏡射）
        var f = cx < 672 ? 1 : -1, at = function (u, v, q) { put(cx + f * u, cy + v, q); }, box = function (u0, v0, u1, v1, q) { for (var b = v0; b <= v1; b++) for (var d = u0; d <= u1; d++) at(d, b, q); };
        box(-16, -6, -2, -4, IRON[1]); box(-16, 4, -2, 6, IRON[1]); box(-16, -6, -2, -6, IRON[3]); box(-16, 4, -2, 4, IRON[3]); box(-17, -8, -15, -3, IRON[0]); box(-17, 3, -15, 8, IRON[0]);
        box(-4, -11, 4, -7, INK); box(-3, -11, 3, -8, WOOD[2]); box(-3, -11, 3, -11, WOOD[3]); box(-4, 7, 4, 11, INK); box(-3, 8, 3, 11, WOOD[1]); for (i = -3; i <= 3; i += 2) { at(i, -9, WOOD[0]); at(i, 10, WOOD[0]); }
        box(-2, -7, 1, 7, HULL[1]); box(-2, -7, -2, 7, HULL[3]); box(-9, -3, 15, 3, INK); box(-8, -2, 14, 2, HULL[2]); box(-8, -2, 14, -2, HULL[4]); box(-8, 2, 14, 2, HULL[0]); box(-11, -3, -7, 3, IRON[1]); box(13, -3, 16, 3, IRON[1]); box(15, -1, 16, 1, PITCH[0]); break;
      }
      case 'tank': tank(P, x, y, w, h); break;
      default: if (o.type !== 'supply') plank(x, y, w, h, 1);
    }
  }

  // 擱淺的坦克：菱形的履帶從車頭繞到車尾，左邊陷在泥裡、履帶斷了一截，側面的炮座歪著
  function tank(P, x, y, w, h) {
    var rect = P.rect, put = P.put, i, j, k, X = x, Y = y;
    P.shade(X + 3, Y + h, w, 6, 0.5); rect(X, Y, w, h, INK);
    for (k = 0; k < 2; k++) {                              // 上下兩條履帶
      var ty = k ? Y + h - 11 : Y; rect(X, ty, w, 11, PITCH[1]);
      for (i = 0; i < w; i++) { var m = (i + k * 3) % 5, q = m === 4 ? PITCH[0] : IRON[m === 0 ? 3 : m === 3 ? 1 : 2]; for (j = 1; j < 10; j++) { var c = q; if (hash(i, j + k * 20) > 0.84) c = RUST[2]; if (j === 1 && m < 4) c = IRON[4]; if (i < 20 - j + k * 5 && noise(X + i, ty + j, 5) > 0.4) c = CHURN[1 + (hash(i, j) * 3 | 0)]; put(X + i, ty + j, c); } }
      rect(X, ty, w, 1, INK); rect(X, ty + 10, w, 1, INK);
    }
    rect(X + 1, Y + 11, w - 2, h - 22, HULL[1]);          // 車身
    for (j = 11; j < h - 11; j++) for (i = 1; i < w - 1; i++) { var n = noise(X + i, Y + j, 7) * 0.5 + hash(X + i, Y + j) * 0.16, v = 0.34 + n * 0.6 - (j - 11) / (h - 22) * 0.2; put(X + i, Y + j, noise(X + i + 40, Y + j, 6) > 0.72 ? RUST[1 + (n * 4 | 0)] : HULL[Math.max(0, Math.min(4, v * 5 | 0))]); }
    for (i = 8; i < w; i += 15) { rect(X + i, Y + 11, 1, h - 22, HULL[0]); for (j = 13; j < h - 12; j += 4) put(X + i + 2, Y + j, HULL[4]); }
    rect(X + 1, Y + 11, w - 2, 1, HULL[4]); rect(X + 1, Y + h - 12, w - 2, 1, INK);
    rect(X + w - 24, Y + 13, 14, h - 26, INK); rect(X + w - 23, Y + 14, 12, h - 28, HULL[3]); rect(X + w - 23, Y + 14, 12, 1, HULL[4]); rect(X + w - 13, Y + 16, 2, h - 32, PITCH[0]);      // 駕駛艙
    P.disc(X + 31, Y + h / 2, 5, function (px, py, k2, a) { put(px, py, k2 > 0.8 ? INK : k2 > 0.55 ? HULL[a < 0 ? 4 : 2] : PITCH[0]); }); rect(X + 33, Y + h / 2 - 8, 6, 5, INK); rect(X + 34, Y + h / 2 - 7, 4, 3, HULL[2]);      // 掀開的艙蓋
    rect(X + 12, Y + h / 2 - 3, 10, 6, INK); for (i = 0; i < 8; i += 2) rect(X + 13 + i, Y + h / 2 - 2, 1, 4, IRON[3]);      // 散熱孔
    for (k = 0; k < 2; k++) { ty = k ? Y + h - 7 : Y - 1; rect(X + 34, ty, 18, 8, INK); rect(X + 35, ty + 1, 16, 6, HULL[2]); rect(X + 35, ty + 1, 16, 1, HULL[4]); rect(X + 50, ty + 2 + k, 11, 4, INK); rect(X + 50, ty + 3 + k, 10, 2, IRON[2]); rect(X + 50, ty + 3 + k, 10, 1, IRON[4]); }      // 兩側的炮座
    P.disc(X + 9, Y + h / 2 + 2, 6, function (px, py, k2) { if (k2 < 0.45) put(px, py, PITCH[0]); else if (hash(px, py) > 0.3) P.mix(px, py, INK, 0.7); });      // 被打穿的洞
    for (i = 0; i < 9; i++) { rect(X - 4 - i * 3, Y + 4 + Math.round(Math.sin(i * 0.9) * 2) + i, 3, 7, INK); rect(X - 4 - i * 3, Y + 5 + Math.round(Math.sin(i * 0.9) * 2) + i, 2, 5, i % 3 ? IRON[2] : RUST[2]); }      // 斷掉的履帶拖在泥裡
    for (i = 0; i < 46; i++) { var a = hash(i, 71) * TAU, r = 0.52 + hash(i, 72) * 0.14; put(X + w / 2 + Math.cos(a) * w * r, Y + h / 2 + Math.sin(a) * h * (r + 0.06), CHURN[hash(i, 73) * 4 | 0]); }
  }

  // ================================================================== 重機槍（轉到任何角度都重新取樣，不會糊）
  // 本地座標：+x = 槍口。hot 0～4 槍管多紅、kick 後座、cover = 蓋著帆布（近戰競技）
  function gunAt(u, v, hot, kick, cover) {
    if (cover) { var e = (u - 1) * (u - 1) / 196 + v * v / 42; return e < 1 ? CANVAS[e > 0.8 ? 0 : v < -2 ? 3 : v < 2 ? 2 : 1] : null; }
    var b = u + kick, av = Math.abs(v), G = [IRON[2], IRON[4], IRON[1]];
    if (u >= 5 && u < 8 && av < 11.5) { if (av < 2.4) return PITCH[0]; return u < 6 ? HULL[4] : u < 7 ? HULL[av > 10 ? 0 : 2] : HULL[0]; }      // 防盾
    if (b >= 7 && b < 21 && av < 2.6) {                    // 水冷套筒：越燙越紅
      if (hot > 0) { var H = [[IRON[2], RUST[2], RUST[3], IRON[1]], [RUST[1], hx('#a8452a'), hx('#c96a3a'), RUST[1]], [hx('#8e2c1c'), hx('#d8502a'), hx('#ff8a4a'), hx('#7a2418')], [hx('#b83a20'), hx('#ff7a3a'), hx('#ffd08a'), hx('#a03018')]][hot - 1]; return v < -1.4 ? H[2] : v > 1.4 ? H[3] : ((b | 0) % 3 === 0 ? H[0] : H[1]); }
      return v < -1.4 ? G[1] : v > 1.4 ? G[2] : ((b | 0) % 3 === 0 ? IRON[1] : G[0]);
    }
    if (b >= 21 && b < 25 && av < 1.4) return hot > 2 ? hx('#ff9a5a') : IRON[b > 24 ? 0 : 3];
    if (b >= -7 && b < 7 && av < 3.4) return av > 2.6 ? INK : v < -1 ? IRON[3] : b < -4 ? IRON[0] : IRON[2];      // 機匣
    if (b >= -10 && b < -6 && av > 1.5 && av < 4) return WOOD[v < 0 ? 3 : 2];                                     // 兩個握把
    if (u >= -4 && u < 3 && v >= 3.4 && v < 10) return ((v | 0) & 1) ? BRASS[2] : BRASS[1];                        // 彈帶垂進箱子
    return null;
  }
  function gun(dir, hot, kick, cover) {                     // dir：0～71，5 度一格
    var n = 30, P = Pix(n * 2, n * 2), a = dir * TAU / 72, c = Math.cos(a), s = Math.sin(a), x, y, q, u, v, m; P.ax = P.ay = n;
    for (y = -n; y < n; y++) for (x = -n; x < n; x++) { u = x * c + y * s; v = -x * s + y * c; m = gunAt(u, v, hot, kick, cover); if (m) P.put(x + n, y + n, m); }
    for (y = 1; y < n * 2 - 1; y++) for (x = 1; x < n * 2 - 1; x++) { q = (y * n * 2 + x) * 4; if (!P.d[q + 3] && ((P.d[q - 1] === 255) || (P.d[q + 7] === 255) || P.d[q - n * 8 + 3] === 255 || P.d[q + n * 8 + 3] === 255)) P.d[q + 3] = 1; }
    for (q = 0; q < P.d.length; q += 4) if (P.d[q + 3] === 1) { P.d[q] = INK[0]; P.d[q + 1] = INK[1]; P.d[q + 2] = INK[2]; P.d[q + 3] = 230; }
    return P;
  }
  // 三腳架（不會轉）
  function tripod(face) { var P = Pix(40, 40), f = face > 1 ? -1 : 1, i; P.ax = P.ay = 20; [[14, -9], [14, 9], [-13, 0]].forEach(function (q) { P.line(20, 21, 20 + f * q[0], 21 + q[1], INK); P.line(20, 20, 20 + f * q[0], 20 + q[1], IRON[3]); P.rect(19 + f * q[0], 19 + q[1], 3, 3, IRON[1]); }); for (i = 0; i < 1; i++) P.disc(20, 20, 4, function (x, y, k) { P.put(x, y, k > 0.8 ? INK : IRON[1]); }); return P; }

  // 槍口的火：四種長相，尖尖的不規則星形
  function muzzle(f) {
    var P = Pix(26, 18); P.ax = 2; P.ay = 9; var L = [20, 13, 17, 10][f], W2 = [4.5, 6, 3.5, 5][f];
    for (var x = 0; x < 24; x++) for (var y = -8; y <= 8; y++) { var k = x / L, e = W2 * Math.sqrt(Math.max(0, k)) * (1 - k) * 2.2 * (0.72 + 0.5 * Math.abs(Math.sin(x * 1.7 + f * 2 + (y > 0 ? 1 : 0)))); if (k >= 1 || Math.abs(y) > e) continue; var t = Math.abs(y) / (e || 1) * 0.7 + k * 0.5; P.put(2 + x, 9 + y, t < 0.3 ? FIRE[4] : t < 0.6 ? FIRE[3] : t < 0.88 ? FIRE[2] : FIRE[1]); }
    return P;
  }

  // ================================================================== 炮擊
  // 落點的紅圈：f 0～9（越接近落地越亮、裡面那一圈越縮越小）、r 半徑；blink = 最後半秒閃的那一格
  function mark(f, r, blink) {
    var n = r + 3, P = Pix(n * 2, n * 2), k = f / 9, inner = r * (1 - k), x, y, A = 70 + k * 185; P.ax = P.ay = n;
    for (y = -n; y < n; y++) for (x = -n; x < n; x++) {
      var d = Math.sqrt(x * x + y * y), a = Math.atan2(y, x), q = null, o = 0;
      if (d <= r + 0.5 && d > r - 1.6) { if (((a / TAU * 24 + 24 + f * 0.25) % 1) < 0.74 || k > 0.6) { q = k > 0.7 ? [255, 96, 64] : [226, 58, 46]; o = A; } }
      else if (Math.abs(d - inner) < 1 && inner > 3) { q = [255, 120, 84]; o = A * 0.8; }
      else if (d < r - 1.6) { q = blink ? [255, 90, 60] : [170, 26, 24]; o = (blink ? 84 : 20 + k * 46) * (((x + y + 400) % 6) < 3 ? 1 : 0.6); }
      if ((Math.abs(x) < 1 && Math.abs(y) > 2 && Math.abs(y) < 7) || (Math.abs(y) < 1 && Math.abs(x) > 2 && Math.abs(x) < 7)) { q = [255, 150, 110]; o = A; }
      if (q && o > 0) P.put(x + n, y + n, q, o);
    }
    return P;
  }
  // 掉下來的炮彈（k 0～3：越來越大）和它拖著的白煙
  function shell(k) { var P = Pix(9, 20), s = 1 + k * 0.6; P.ax = 4; P.ay = 19; for (var j = 0; j < 9 + k * 2; j++) { var w = Math.max(0, Math.min(s, (j < 3 ? j * 0.6 : s))); for (var i = -Math.round(w); i <= Math.round(w); i++) P.put(4 + i, 19 - j, j < 3 ? BRASS[1] : i < 0 ? IRON[4] : IRON[i > 0 ? 1 : 2]); } P.rect(3 - (k > 1 ? 1 : 0), 8 - k, 3 + (k > 1 ? 2 : 0), 2, RUST[2]); return P; }
  // 爆炸：十格。火球 → 泥柱往上炸開、往外翻 → 黑煙散掉
  function blast(f) {
    var n = 52, P = Pix(n * 2, n * 2 + 16), k = f / 9, x, y; P.ax = n; P.ay = n + 16;
    for (y = -n - 14; y < n; y++) for (x = -n; x < n; x++) {
      var yy = y + k * 16, d = Math.sqrt(x * x + yy * yy * 1.15), a = Math.atan2(yy, x), sp = 0.62 + 0.5 * noise(Math.cos(a) * 13 + 30, Math.sin(a) * 13 + 30, 4) + 0.22 * noise(x + f * 3, y, 6), R = (13 + 34 * Math.sqrt(k)) * sp, e = d / R, s = noise(x * 1.1 + f * 9, y * 1.1, 6) * 0.7 + hash(x + f * 31, y) * 0.3, q = null, o = 255;
      if (e > 1) continue; var heat = 1.3 - e - k * 2.3;
      if (heat > 0.75) q = FIRE[4]; else if (heat > 0.45) q = FIRE[3]; else if (heat > 0.18) q = FIRE[2]; else if (heat > -0.04) q = FIRE[1]; else if (heat > -0.2 && k < 0.5) q = FIRE[0];
      else { if (s < k * 0.95 - 0.3 || (e > 0.82 && s < 0.42)) continue; q = k < 0.5 ? (s + (-x - yy) / 160 > 0.62 ? CHURN[4] : s > 0.4 ? EARTH[3] : EARTH[1]) : step(SMOKE, s * 0.8 + (-x - yy) / 200 + 0.12); o = 255 - Math.max(0, k - 0.55) * 430; }
      if (o > 8) P.put(x + n, y + n + 16, q, o);
    }
    return P;
  }
  // 地上的焦痕（落地的那一刻蓋在彈坑上，慢慢淡掉）
  function scorch(r, seed) { var n = r + 12, P = Pix(n * 2, n * 2); P.ax = P.ay = n; for (var i = 0; i < 26; i++) { var a = hash(i, seed) * TAU, L = r * (0.9 + hash(i, seed + 3) * 0.9), d; for (d = r * 0.5; d < L; d++) if (hash(d, i + seed) > d / L * 0.8) P.put(n + Math.cos(a) * d, n + Math.sin(a) * d, INK, 170 * (1 - d / L * 0.7)); } return P; }
  // 照明彈：白熱的光點、十字的光芒（f 0～3 閃爍）
  function flare(f) { var P = Pix(21, 21), i, L = [9, 6, 8, 5][f]; P.ax = P.ay = 10; for (i = -L; i <= L; i++) { var o = 255 * (1 - Math.abs(i) / (L + 1)); P.put(10 + i, 10, [255, 244, 214], o); P.put(10, 10 + i, [255, 244, 214], o * 0.9); } P.disc(10, 10, 2.6, function (x, y, k) { P.put(x, y, k > 0.7 ? [255, 214, 150] : [255, 255, 246]); }); return P; }

  return { paint: paint, crater: crater, gun: gun, tripod: tripod, muzzle: muzzle, mark: mark, shell: shell, blast: blast, scorch: scorch, flare: flare, hash: hash, noise: noise, MUD: MUD, CHURN: CHURN, IRON: IRON, BAG: BAG };
});
