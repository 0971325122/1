/*
 * PIXEL ARENA - 歌劇院（V0.54）的像素圖：整張地圖、水晶燈（掛著、搖晃、掉下來、殘骸）、布幕、半邊面具
 *
 * 只算像素，不碰 canvas，Node 也能載入（tools/map-image.js 畫俯視圖、test/client-smoke.js 檢查用）。放到畫面上的是 public/js/operahouse.js。
 * 每一個函式回傳 { w, h, d（RGBA）}，有 ax、ay 的話是對準位置的那一點。
 *
 * 地圖的光：先照材質上色，再乘上「環境光＋每一盞燈」。大水晶燈照亮的部分也畫在地圖上；它掉下來之後，dark() 那一張（大廳的範圍）蓋上去就暗了。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.OperaArt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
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

  // 深紅絨布、暗金雕飾、昏黃燭光
  var INK = [16, 9, 14], RED = pal('#360d15', '#45121b', '#561721', '#6e202a', '#8c343b'), AISLE = pal('#521520', '#621c26', '#74252d', '#8f3d40'), SEAT = pal('#7d1822', '#97222c', '#b2323a', '#cf5553'), WINE = pal('#33101c', '#431626', '#561d30', '#6d283c'),
    GOLD = pal('#4a3214', '#73501f', '#a5782f', '#d1a548', '#f3d27c'), PLANK = pal('#5a3a22', '#6e482a', '#835835', '#9a6c42', '#b4854f'), DUST = pal('#33271f', '#403026', '#4e3b2e', '#5f493a'),
    PIT = pal('#1d1517', '#271c1d', '#322425', '#40302d'), PARQ = pal('#3a241b', '#472d21', '#563829', '#664433'), MARB = pal('#a8977f', '#bdac91', '#d2c2a5', '#e6d9bf'), OXB = pal('#4d1a20', '#5e2229', '#722d33'),
    SERV = pal('#3d3530', '#4a413a', '#584d44', '#695d51'), WALL = pal('#231016', '#30161d', '#3f1e26', '#522832'), OUT = pal('#120a0f', '#1a0f15', '#23151c'), IVORY = pal('#a79a86', '#cfc3ad', '#efe6d2', '#fffaf0'),
    WOOD = pal('#2a1710', '#3f2417', '#593521', '#774b2d'), GLASS = pal('#7fa3b8', '#b6d3df', '#e6f5fa'), FIRE = pal('#ffb648', '#ffe09a', '#fff8e0');

  function Pix(w, h) {
    var d = new Uint8ClampedArray(w * h * 4);
    var P = {
      w: w, h: h, d: d,
      put: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = a === undefined ? 255 : a; },
      get: function (x, y) { if (x < 0 || y < 0 || x >= w || y >= h) return 0; return d[(y * w + x) * 4 + 3]; },
      mix: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; d[k] += (q[0] - d[k]) * a; d[k + 1] += (q[1] - d[k + 1]) * a; d[k + 2] += (q[2] - d[k + 2]) * a; },
      rect: function (x, y, a, b, q) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) P.put(x + i, y + j, q); },
      shade: function (x, y, a, b, s) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) P.mix(x + i, y + j, INK, s); },
      disc: function (cx, cy, r, f) { for (var j = -Math.ceil(r); j <= r; j++) for (var i = -Math.ceil(r); i <= r; i++) { var q = i * i + j * j; if (q <= r * r) f(cx + i, cy + j, Math.sqrt(q) / r, i, j); } },
      line: function (x0, y0, x1, y1, q) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) P.put(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, q); }
    };
    return P;
  }

  // ================================================================== 整張地圖
  // bare = true：不打光（檢查材質用）
  function paint(map, bare) {
    var w = map.W * T, h = map.H * T, P = Pix(w, h), put = P.put, mix = P.mix, rect = P.rect, shade = P.shade, O = map.opera, L = O.lamp, x, y, i, j, k, c, lights = [], candles = [];
    function tile(tx, ty) { return tx < 0 || ty < 0 || tx >= map.W || ty >= map.H ? 'X' : map.tiles[ty][tx]; }
    function solid(ch) { return ch === 'X' || ch === '#'; }
    function light(cx, cy, r, a, q) { lights.push([cx, cy, r, a, q || [255, 190, 110]]); }
    function candle(cx, cy) { candles.push([Math.round(cx), Math.round(cy)]); }

    // ---- 地板 ----
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var ch = tile(x >> 4, y >> 4), lx = x & 15, ly = y & 15, n = noise(x, y, 19) * 0.6 + noise(x + 700, y, 6) * 0.4, s = hash(x, y), u, v;
      if (ch === 'r') {                                    // 大廳的地毯：暗紅、織出來的菱形花紋
        u = (x + y) % 24; v = (x - y + 4800) % 24; c = step(RED, 0.18 + n * 0.4 + s * 0.1); if (u === 0 || v === 0) c = RED[2]; if (u + v < 5 && u + v > 1) c = s > 0.3 ? GOLD[0] : RED[3];
      } else if (ch === 'a') {                             // 走道：亮一點的長地毯，兩側有金邊
        c = step(AISLE, 0.12 + n * 0.55 + s * 0.12); if ((x + y * 2) % 37 === 0) c = AISLE[2];
        for (k = 0; k < 4; k++) { var e = [lx, 15 - lx, ly, 15 - ly][k], o = tile((x >> 4) + [-1, 1, 0, 0][k], (y >> 4) + [0, 0, -1, 1][k]); if (o !== 'a' && o !== 't' && e < 4) c = e === 1 || e === 3 ? GOLD[2] : (e === 2 ? AISLE[0] : RED[0]); }
      } else if (ch === 'w') {                             // 舞台：打過蠟的木地板，橫的長條；前緣磨得發亮
        k = y >> 2; c = PLANK[1 + Math.floor(hash(k, (x + hash(k, 7) * 80) / 56 | 0) * 2.99)]; if ((y & 3) === 3) c = PLANK[0]; else if (s > 0.95) c = PLANK[4]; if ((x + Math.floor(hash(k, 7) * 80)) % 56 === 0) c = PLANK[0];
      } else if (ch === 'd') {                             // 後台：沒有上蠟、積灰的木板
        k = y >> 3; c = DUST[1 + Math.floor(hash(k, x / 40 | 0) * 2.4)]; if ((y & 7) === 7) c = DUST[0]; if (n > 0.68) c = DUST[3]; if ((x + k * 13) % 40 === 0) c = DUST[0];
      } else if (ch === 'q') { c = step(PIT, 0.2 + n * 0.5 + s * 0.12); if ((x + y) % 11 === 0 && s > 0.4) c = PIT[0]; }
      else if (ch === 't') {                               // 階梯：一階一階，金色的壓條
        var side = (x >> 4) === 9 || (x >> 4) === map.W - 10; k = side ? lx : ly; c = step(AISLE, 0.2 + n * 0.3 + (k & 7) / 16); if ((k & 7) === 0) c = GOLD[2]; if ((k & 7) === 7) c = RED[0];
        if (!side && (lx < 2 && tile((x >> 4) - 1, y >> 4) !== 't' || lx > 13 && tile((x >> 4) + 1, y >> 4) !== 't')) c = lx === 0 || lx === 15 ? GOLD[3] : GOLD[1];
      } else if (ch === 'b') { c = step(WINE, 0.2 + n * 0.45 + s * 0.12); if ((x % 12 === 0 && y % 12 === 0) || (x % 12 === 6 && y % 12 === 6)) c = GOLD[1]; }
      else if (ch === 'h') {                               // 側廊：人字拼的深色木地板，中間一條窄地毯
        u = ((x + y) >> 2) + (((x - y + 4096) >> 3) & 1) * 3; c = PARQ[Math.floor(hash(u, (x - y + 4096) >> 3) * 3.2) & 3]; if (((x + y) & 3) === 0) c = PARQ[0];
        var ax = Math.abs(x - 40), bx = Math.abs(x - (w - 40)), run = Math.min(ax, bx); if (run < 9 && y > 52 && y < h - 20) c = run > 7 ? GOLD[1] : step(AISLE, 0.05 + n * 0.45 + s * 0.1);
        if (((y >> 4) === 14 || (y >> 4) === 15) && (x >> 4) > 3 && (x >> 4) < map.W - 4) { k = Math.abs(y - 240); c = k < 9 ? (k > 7 ? GOLD[1] : step(AISLE, 0.05 + n * 0.45 + s * 0.1)) : c; }
      } else if (ch === 'm') {                             // 入口大廳：米白和暗紅的大理石
        u = x >> 4; v = y >> 4; c = ((u + v) & 1) ? step(MARB, 0.15 + n * 0.6) : step(OXB, 0.1 + n * 0.8); if (Math.abs(noise(x, y, 23) - 0.5) < 0.012) c = ((u + v) & 1) ? MARB[0] : OXB[2]; if (lx === 0 || ly === 0) c = GOLD[0];
      } else { k = y >> 2; c = SERV[Math.floor(hash(k, x / 30 | 0) * 3) + (n > 0.62 ? 1 : 0)]; if ((y & 3) === 3) c = SERV[0]; }
      put(x, y, c);
    }
    // 舞台中央的圓形投影（帷幕前的紋樣）
    P.disc(34 * T, 12 * T, 34, function (px, py, q) { if (q > 0.96 || (q > 0.8 && q < 0.83)) mix(px, py, GOLD[1], 0.55); });
    // 入口大廳中央的徽章
    P.disc(34 * T, 39.6 * T, 24, function (px, py, q, dx, dy) { var a = Math.atan2(dy, dx), st = Math.abs(((a / TAU * 8) % 1 + 1) % 1 - 0.5) * 2; put(px, py, q > 0.92 ? GOLD[3] : (q > 0.86 ? OXB[0] : (q < 0.3 + st * 0.5 ? (st > 0.5 ? GOLD[2] : GOLD[1]) : MARB[2]))); });

    // ---- 牆 ----
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) if (solid(tile(x, y))) { if (!solid(tile(x, y + 1))) shade(x * T, y * T + 16, 16, 6, 0.42); if (!solid(tile(x + 1, y))) shade(x * T + 16, y * T, 3, 16, 0.26); }
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) {
      c = tile(x, y); if (!solid(c)) continue;
      var X = x * T, Y = y * T, up = solid(tile(x, y - 1)), dn = solid(tile(x, y + 1)), lf = solid(tile(x - 1, y)), rt = solid(tile(x + 1, y)), W = c === 'X' ? OUT : WALL;
      for (j = 0; j < 16; j++) for (k = 0; k < 16; k++) {
        var q; if (dn || j < 8) { q = step(W, 0.25 + noise(X + k, Y + j, 9) * 0.5); if (c === '#' && ((X + k + Y + j) % 16 === 0 || (X + k - Y - j + 4096) % 16 === 0)) q = W[0]; }
        else q = j < 11 ? W[2] : (((X + k) % 8 === 0) ? W[0] : W[1]);      // 朝南的那一面：壁板
        put(X + k, Y + j, q);
      }
      if (c === '#') {
        if (!up) { rect(X, Y, 16, 1, GOLD[2]); rect(X, Y + 1, 16, 1, GOLD[0]); } if (!lf) { rect(X, Y, 1, 16, GOLD[1]); } if (!rt) { rect(X + 15, Y, 1, 16, GOLD[1]); }
        if (!dn) { rect(X, Y + 8, 16, 1, GOLD[3]); rect(X, Y + 9, 16, 1, GOLD[1]); rect(X, Y + 15, 16, 1, INK); if (x % 2) { put(X + 8, Y + 12, GOLD[2]); put(X + 7, Y + 13, GOLD[1]); put(X + 9, Y + 13, GOLD[1]); } }
      } else if (!dn) { rect(X, Y + 12, 16, 1, GOLD[1]); rect(X, Y + 15, 16, 1, INK); }
      // 壁燈：朝南的牆每隔幾格一盞；東西兩側廊的外牆也有
      if (!dn && (x * 7 + y * 3) % 5 === 1 && lf && rt) { rect(X + 7, Y + 10, 3, 3, GOLD[3]); put(X + 8, Y + 9, FIRE[2]); candle(X + 8, Y + 8); light(X + 8, Y + 20, 62, 0.85); }
      if (x === 0 && y % 6 === 4 || x === map.W - 1 && y % 6 === 4) { k = x ? X + 1 : X + 13; rect(k, Y + 7, 3, 3, GOLD[3]); candle(k + 1, Y + 7); light(x ? X - 6 : X + 22, Y + 8, 58, 0.8); }
    }
    // ---- 欄杆、舞台的邊、樂池的圍欄、櫃台 ----
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) if (tile(x, y) === '~') {
      X = x * T; Y = y * T;
      if (y === 16) {                                      // 舞台的邊：金色的飾板和一排腳燈
        rect(X, Y, 16, 5, PLANK[1]); rect(X, Y, 16, 1, PLANK[4]); rect(X, Y + 5, 16, 1, GOLD[3]); rect(X, Y + 6, 16, 8, WINE[1]); rect(X, Y + 14, 16, 2, INK); for (k = 0; k < 16; k += 4) rect(X + k, Y + 7, 1, 6, GOLD[1]); rect(X + 6, Y + 1, 4, 3, GOLD[2]); rect(X + 7, Y + 1, 2, 2, FIRE[1]); if (x % 3 === 1) light(X + 8, Y - 10, 54, 0.5, [255, 214, 150]);
      } else if (y === 20) { rect(X, Y, 16, 16, RED[1]); rect(X, Y + 3, 16, 3, GOLD[2]); rect(X, Y + 3, 16, 1, GOLD[4]); rect(X, Y + 6, 16, 5, WINE[0]); for (k = 1; k < 16; k += 5) rect(X + k, Y + 6, 2, 5, GOLD[1]); rect(X, Y + 11, 16, 1, INK); }
      else if (y === 40) { rect(X, Y, 16, 16, WOOD[1]); rect(X, Y + 2, 16, 8, WOOD[3]); rect(X, Y + 2, 16, 1, GOLD[3]); rect(X, Y + 10, 16, 5, WOOD[0]); if (x & 1) rect(X + 4, Y + 4, 6, 4, IVORY[2]); else { put(X + 8, Y + 5, GOLD[4]); put(X + 9, Y + 6, GOLD[2]); } }
      else { rect(X, Y, 16, 16, WINE[0]); rect(X + 4, Y, 8, 16, RED[3]); rect(X + 4, Y, 1, 16, GOLD[4]); rect(X + 11, Y, 1, 16, GOLD[1]); rect(X + 5, Y, 2, 16, RED[4]); for (j = 2; j < 16; j += 5) { rect(X + 1, Y + j, 2, 2, GOLD[2]); rect(X + 13, Y + j, 2, 2, GOLD[2]); } }      // 包廂：絨布的扶手
    }

    // ---- 擺設 ----
    function box(o, q, top, lo) { shade(o.x + 2, o.y + o.h, o.w, 3, 0.4); rect(o.x, o.y, o.w, o.h, INK); rect(o.x + 1, o.y + 1, o.w - 2, o.h - 2, q); if (top) rect(o.x + 1, o.y + 1, o.w - 2, 1, top); if (lo) rect(o.x + 1, o.y + o.h - 2, o.w - 2, 1, lo); }
    function flower(cx, cy) { P.disc(cx, cy, 5, function (px, py, q) { if (hash(px, py) > 0.25) put(px, py, hash(px * 3, py) > 0.72 ? AISLE[3] : (q > 0.6 ? hx('#27402a') : hx('#3c5c38'))); }); }
    map.objects.forEach(function (o, no) {
      var cx = o.x + o.w / 2, cy = o.y + o.h / 2, a, b, C;
      switch (o.type) {
        case 'seats':                                      // 一排座椅：從上面看，紅絨的坐墊、金色的椅背（朝著舞台，椅背在南邊）
          shade(o.x + 1, o.y + o.h, o.w, 4, 0.45); rect(o.x, o.y, o.w, o.h, INK); a = Math.floor((o.w - 2) / 9);
          for (k = 0; k < a; k++) {
            var sx = o.x + 1 + Math.round(k * (o.w - 2) / a), sw = Math.round((k + 1) * (o.w - 2) / a) - Math.round(k * (o.w - 2) / a) - 1; b = hash(k, no * 13);
            rect(sx, o.y + 1, sw, 6, SEAT[0]); rect(sx + 1, o.y + 1, sw - 2, 4, b > 0.82 ? SEAT[1] : SEAT[2]); rect(sx + 1, o.y + 1, sw - 3, 1, SEAT[3]);
            rect(sx, o.y + 7, sw, 3, RED[1]); rect(sx, o.y + 7, sw, 1, GOLD[3]); rect(sx, o.y + 10, sw, 1, GOLD[1]); rect(sx + sw, o.y + 1, 1, 10, GOLD[0]);
            if (b > 0.9) { rect(sx + 2, o.y + 2, 4, 3, IVORY[2]); put(sx + 3, o.y + 3, WOOD[1]); put(sx + 4, o.y + 4, WOOD[1]); } else if (b < 0.045) { rect(sx + 1, o.y + 2, 5, 3, WOOD[1]); rect(sx + 2, o.y + 2, 3, 1, GOLD[2]); }      // 留在座位上的節目單、看戲用的望遠鏡
          } break;
        case 'stand':                                      // 樂手的椅子和譜架，樂器還擱在椅子上
          for (k = 0; k < 2; k++) {
            a = o.x + 1 + k * 13; shade(a, o.y + 11, 11, 3, 0.4); rect(a, o.y + 4, 11, 9, INK); rect(a + 1, o.y + 5, 9, 7, WOOD[2]); rect(a + 1, o.y + 5, 9, 1, WOOD[3]);
            rect(a + 1, o.y, 9, 4, INK); rect(a + 2, o.y + 1, 7, 2, IVORY[2]); put(a + 4, o.y + 1, INK); put(a + 6, o.y + 2, INK);
            b = (o.v + k) % 3;
            if (b === 0) { P.disc(a + 4, o.y + 9, 2, function (px, py) { put(px, py, PLANK[3]); }); P.disc(a + 7, o.y + 7.6, 1.6, function (px, py) { put(px, py, PLANK[2]); }); P.line(a + 7, o.y + 7, a + 10, o.y + 5, WOOD[0]); }
            else if (b === 1) { P.line(a + 2, o.y + 10, a + 9, o.y + 6, GOLD[3]); rect(a + 1, o.y + 9, 3, 3, GOLD[4]); put(a + 6, o.y + 9, GOLD[2]); }
            else { P.line(a + 2, o.y + 6, a + 9, o.y + 10, INK); P.line(a + 2, o.y + 7, a + 8, o.y + 10, IVORY[1]); }
          } break;
        case 'piano':
          shade(o.x + 2, o.y + o.h, o.w, 4, 0.45); rect(o.x, o.y, o.w, o.h, INK); for (j = 1; j < 11; j++) for (k = 1; k < o.w - 1; k++) if (k < 24 || j < 11 - (k - 24) * 0.5) put(o.x + k, o.y + j, j === 1 ? hx('#5a5260') : hx(noise(o.x + k, o.y + j, 7) > 0.6 ? '#2e2832' : '#231e27'));
          rect(o.x + 2, o.y + 11, 30, 4, IVORY[3]); for (k = 3; k < 31; k += 3) if (k % 7 !== 2) rect(o.x + k, o.y + 11, 1, 2, INK); rect(o.x + 9, o.y + 4, 10, 5, IVORY[2]); put(o.x + 11, o.y + 6, INK); put(o.x + 14, o.y + 7, INK); break;
        case 'harp': shade(o.x + 1, o.y + o.h - 1, o.w, 4, 0.4); P.line(o.x + 1, o.y + 1, o.x + 16, o.y + 2, GOLD[4]); P.line(o.x + 1, o.y + 1, o.x + 4, o.y + 12, GOLD[3]); P.line(o.x + 16, o.y + 2, o.x + 5, o.y + 12, GOLD[2]); P.line(o.x + 16, o.y + 3, o.x + 6, o.y + 13, GOLD[1]); for (k = 3; k < 15; k += 2) P.line(o.x + k, o.y + 2, o.x + k * 0.25 + 4, o.y + 11, IVORY[1]); break;
        case 'urn': shade(o.x + 1, o.y + o.h - 1, o.w, 4, 0.4); P.disc(cx, cy, 6.4, function (px, py, q, dx, dy) { put(px, py, q > 0.88 ? INK : (q > 0.7 ? (dx + dy < 0 ? GOLD[4] : GOLD[2]) : WOOD[0])); }); flower(cx, cy - 1); break;
        case 'throne': shade(o.x + 2, o.y + o.h, o.w, 5, 0.45); rect(o.x, o.y, o.w, o.h, INK); rect(o.x + 1, o.y + 1, o.w - 2, 5, GOLD[3]); rect(o.x + 2, o.y + 2, o.w - 4, 2, RED[3]); for (k = 2; k < o.w - 2; k += 4) put(o.x + k, o.y, GOLD[4]); rect(o.x + 1, o.y + 6, 3, 10, GOLD[2]); rect(o.x + o.w - 4, o.y + 6, 3, 10, GOLD[2]); rect(o.x + 4, o.y + 6, o.w - 8, 11, AISLE[2]); rect(o.x + 5, o.y + 7, o.w - 10, 2, AISLE[3]); rect(o.x + 8, o.y + 11, 5, 3, GOLD[4]); break;
        case 'trunk': box(o, WOOD[2], WOOD[3], WOOD[0]); rect(o.x + 4, o.y, 2, o.h, GOLD[1]); rect(o.x + o.w - 6, o.y, 2, o.h, GOLD[1]); rect(o.x + o.w / 2 - 1, o.y + o.h - 5, 3, 3, GOLD[4]); if (o.v) { rect(o.x + 8, o.y + 1, 7, 4, AISLE[2]); rect(o.x + 9, o.y - 1, 4, 3, AISLE[3]); } break;
        case 'flat':                                       // 佈景板：正面朝不同方向，畫著山、宮殿、月亮
          shade(o.x + 2, o.y + 2, o.w, o.h, 0.35); rect(o.x, o.y, o.w, o.h, INK);
          if (o.w > 12) { for (j = 1; j < o.h - 1; j++) for (k = 1; k < o.w - 1; k++) { a = noise(o.x + k, 3, 6) * 7; put(o.x + k, o.y + j, j < 2 ? WOOD[3] : (j > 11 - a ? hx('#2f3f55') : hx(j < 6 ? '#4c5f86' : '#8a7ca0'))); } P.disc(o.x + o.w - 7, o.y + 5, 2.4, function (px, py) { put(px, py, IVORY[3]); }); }
          else { rect(o.x + 1, o.y + 1, 2, o.h - 2, WOOD[3]); rect(o.x + 3, o.y + 1, 4, o.h - 2, [hx('#3d5a4a'), hx('#6d4a35'), hx('#5b4a7a')][o.v % 3]); for (j = 2; j < o.h - 2; j += 4) rect(o.x + 4, o.y + j, 2, 2, [hx('#6f9474'), hx('#a87a4c'), hx('#8d7bb4')][o.v % 3]); } break;
        case 'crates': for (j = 0; j + 9 <= o.h; j += 10) for (k = 0; k + 10 <= o.w; k += 11) { a = { x: o.x + k, y: o.y + j, w: Math.min(11, o.w - k), h: Math.min(10, o.h - j) }; box(a, hash(k, j + no) > 0.5 ? WOOD[2] : PLANK[1], WOOD[3], WOOD[0]); rect(a.x + 2, a.y + 4, a.w - 4, 1, WOOD[0]); } rect(o.x + 3, o.y + 2, 6, 4, GOLD[3]); rect(o.x + 4, o.y + 3, 4, 2, IVORY[2]); break;
        case 'rack':                                       // 掛滿戲服（衣帽間是大衣）的桿子
          shade(o.x + 1, o.y + o.h, o.w, 4, 0.4); rect(o.x, o.y, o.w, 2, GOLD[2]); C = o.v === 2 ? [hx('#2b2a35'), hx('#3d3027'), hx('#4a4550'), hx('#5a1f28')] : [hx('#7a1f2f'), hx('#28516a'), hx('#8a6a2a'), hx('#4a3a6e'), hx('#d8cdb8')];
          for (k = 0; k + 5 <= o.w; k += 5) { a = C[Math.floor(hash(k, no) * C.length)]; b = o.h - 1 - Math.floor(hash(k, no + 5) * 3); rect(o.x + k, o.y + 1, 5, b, INK); rect(o.x + k + 1, o.y + 2, 3, b - 2, a); rect(o.x + k + 1, o.y + 2, 1, b - 2, [Math.min(255, a[0] + 34), Math.min(255, a[1] + 30), Math.min(255, a[2] + 30)]); } break;
        case 'statue': case 'dress':
          shade(o.x + 2, o.y + o.h - 2, o.w, 6, 0.4); rect(o.x, o.y, o.w, o.h, INK); rect(o.x + 1, o.y + 1, o.w - 2, o.h - 2, o.type === 'dress' ? SERV[1] : MARB[0]); rect(o.x + 1, o.y + 1, o.w - 2, 1, MARB[2]); a = o.w / 2 - 3;
          if (o.type === 'dress') P.disc(cx, cy, a, function (px, py, q, dx, dy) { put(px, py, q > 0.85 ? RED[1] : (((Math.atan2(dy, dx) * 5 | 0) & 1) ? AISLE[2] : AISLE[1])); });
          else { P.disc(cx, cy + 1, a, function (px, py, q, dx, dy) { put(px, py, dx + dy < -a * 0.4 ? IVORY[3] : (q > 0.86 ? IVORY[0] : IVORY[1])); }); P.disc(cx, cy - 1, a * 0.42, function (px, py, q, dx, dy) { put(px, py, dx + dy < 0 ? IVORY[3] : IVORY[2]); }); } P.disc(cx, cy, 1.6, function (px, py) { if (o.type === 'dress') put(px, py, GOLD[4]); }); break;
        case 'vanity':                                     // 化妝台：鏡子四周一圈燈泡
          box(o, WOOD[2], WOOD[3], WOOD[0]); a = o.w > o.h; if (a) { rect(o.x + 6, o.y + 1, o.w - 12, 4, GLASS[1]); rect(o.x + 8, o.y + 1, 8, 2, GLASS[2]); for (k = 4; k < o.w - 2; k += 6) { rect(o.x + k, o.y + 5, 2, 2, FIRE[1]); } rect(o.x + 9, o.y + 8, 3, 3, AISLE[3]); rect(o.x + 16, o.y + 8, 5, 2, IVORY[2]); light(cx, o.y + 18, 56, 0.75, [255, 214, 160]); }
          else { rect(o.x + o.w - 5, o.y + 5, 4, o.h - 10, GLASS[1]); rect(o.x + o.w - 3, o.y + 7, 2, 8, GLASS[2]); for (k = 3; k < o.h - 2; k += 6) rect(o.x + o.w - 8, o.y + k, 2, 2, FIRE[1]); rect(o.x + 2, o.y + 8, 3, 3, AISLE[3]); rect(o.x + 2, o.y + 18, 3, 5, IVORY[2]); light(o.x - 8, cy, 56, 0.75, [255, 214, 160]); } break;
        case 'ropes': P.disc(cx, cy, 6, function (px, py, q) { put(px, py, (q * 6 | 0) & 1 ? PLANK[3] : PLANK[1]); }); break;
        case 'bench': box(o, AISLE[1], AISLE[3], RED[0]); if (o.w > o.h) { rect(o.x + 1, o.y + o.h - 3, o.w - 2, 2, GOLD[2]); for (k = 6; k < o.w - 3; k += 7) put(o.x + k, o.y + 4, RED[0]); } else { rect(o.x + 1, o.y + 1, 2, o.h - 2, GOLD[2]); for (k = 5; k < o.h - 3; k += 7) put(o.x + 6, o.y + k, RED[0]); } break;
        case 'chair': box(o, AISLE[2], AISLE[3], RED[0]); rect(o.x + 1, o.y + 1, 10, 2, GOLD[3]); rect(o.x + 3, o.y + 5, 5, 4, AISLE[3]); break;
        case 'column': shade(o.x + 2, o.y + o.h - 2, o.w, 7, 0.4); rect(o.x, o.y, o.w, o.h, INK); rect(o.x + 1, o.y + 1, o.w - 2, o.h - 2, GOLD[1]); P.disc(cx - 0.5, cy - 0.5, Math.min(o.w, o.h) / 2 - 2, function (px, py, q, dx, dy) { put(px, py, dx + dy < -3 ? MARB[3] : (q > 0.8 ? MARB[0] : MARB[2])); }); if (o.v) light(cx, cy + 16, 48, 0.6); break;
        case 'booth': box(o, WOOD[2], GOLD[3], WOOD[0]); for (k = 3; k < o.w - 12; k += 14) { rect(o.x + k, o.y + 3, 10, 7, WOOD[0]); rect(o.x + k + 1, o.y + 4, 8, 4, [IVORY[2], hx('#c58a4a'), hx('#7a9a86')][(k / 14 | 0) % 3]); rect(o.x + k + 2, o.y + 5, 5, 1, WOOD[1]); } break;
        case 'supply': break;
        default: box(o, SERV[2], SERV[3], SERV[0]);
      }
    });
    // ---- 舞台兩側的布幕在地上的影子、桿子（布幕本身由 curtain() 畫在人的上面）----
    map.veils.forEach(function (v) { shade(v.x - 2, v.y, v.w + 8, v.h, 0.3); });
    // ---- 節目單散落一地：大廳、走道、入口大廳 ----
    for (i = 0; i < 90; i++) {
      x = 10 * T + hash(i, 91) * 48 * T; y = (i % 4 === 0 ? 37 * T + hash(i, 92) * 7 * T : 21 * T + hash(i, 92) * 15 * T); c = tile(x >> 4, y >> 4); if ('ram'.indexOf(c) < 0) continue; x = Math.round(x); y = Math.round(y);
      a0(x, y, i);
    }
    function a0(px, py, n) { var t = n % 3, q = hash(n, 5) > 0.3 ? IVORY[2] : IVORY[1]; mix(px + 1, py + 3, INK, 0.4); mix(px + 3, py + 3, INK, 0.4); if (t === 0) { rect(px, py, 4, 3, q); put(px + 1, py + 1, RED[2]); put(px + 2, py + 1, RED[2]); } else if (t === 1) { rect(px, py, 3, 4, q); put(px + 1, py + 1, GOLD[1]); put(px + 1, py + 2, GOLD[1]); } else { put(px, py + 1, q); rect(px + 1, py, 2, 3, q); put(px + 3, py + 1, IVORY[0]); } }

    // ---- 打光 ----
    if (!bare) {
      light(L.x, L.y, 250, 1.05, [255, 206, 140]); light(L.x, L.y, 90, 0.35, [255, 224, 170]);      // 大水晶燈
      light(34 * T, 12.4 * T, 170, 0.75, [255, 226, 180]);                                          // 舞台的頂光：視野最開闊，也最亮
      light(22 * T, 40.5 * T, 80, 0.5); light(46 * T, 40.5 * T, 80, 0.5); light(34 * T, 39.6 * T, 84, 0.6);
      for (i = 0; i < 4; i++) { y = (19 + i * 5) * T; light(6.5 * T, y - 14, 34, 0.5); light(w - 6.5 * T, y - 14, 34, 0.5); }
      light(9 * T, 8 * T, 70, 0.4); light(20 * T, 6.4 * T, 60, 0.32); light(48 * T, 6.4 * T, 60, 0.32);
      var R = new Float32Array(w * h), G = new Float32Array(w * h), B = new Float32Array(w * h);
      lights.forEach(function (l) {
        var x0 = Math.max(0, Math.floor(l[0] - l[2])), x1 = Math.min(w - 1, Math.ceil(l[0] + l[2])), y0 = Math.max(0, Math.floor(l[1] - l[2])), y1 = Math.min(h - 1, Math.ceil(l[1] + l[2])), px, py, q, m;
        for (py = y0; py <= y1; py++) for (px = x0; px <= x1; px++) { q = 1 - Math.sqrt((px - l[0]) * (px - l[0]) + (py - l[1]) * (py - l[1])) / l[2]; if (q <= 0) continue; q = q * q * (3 - 2 * q) * l[3]; m = py * w + px; R[m] += q * l[4][0] / 255; G[m] += q * l[4][1] / 255; B[m] += q * l[4][2] / 255; }
      });
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        i = y * w + x; k = i * 4; var dith = (hash(x, y) - 0.5) * 0.07, amb = 0.66;
        P.d[k] *= amb + 0.03 + Math.min(0.72, Math.floor((R[i] * 0.62 + dith) * 14) / 14); P.d[k + 1] *= amb - 0.03 + Math.min(0.66, Math.floor((G[i] * 0.6 + dith) * 14) / 14); P.d[k + 2] *= amb + 0.05 + Math.min(0.5, Math.floor((B[i] * 0.5 + dith) * 14) / 14);
      }
      candles.forEach(function (q) { put(q[0], q[1], FIRE[2]); put(q[0], q[1] - 1, FIRE[1]); });
    }
    return { w: w, h: h, d: P.d, candles: candles };
  }

  // 水晶燈沒了：蓋在大廳上面的暗（離燈越近暗得越多，因為原本是它照亮的），邊緣用網點散開
  function dark(map) {
    var H = map.opera.hall, L = map.opera.lamp, x0 = H.x0 * T, y0 = H.y0 * T, w = (H.x1 - H.x0 + 1) * T, h = (H.y1 - H.y0 + 1) * T, P = Pix(w, h), x, y, e, a;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { e = Math.hypot(x + x0 - L.x, y + y0 - L.y) / 250; a = 0.36 + 0.26 * Math.max(0, 1 - e); a = Math.floor((a + (hash(x, y) - 0.5) * 0.05) * 16) / 16; P.put(x, y, [10, 5, 18], a * 255); }
    P.x = x0; P.y = y0; return P;
  }

  // ================================================================== 大水晶燈
  var LR = 44, LS = 104;             // 半徑、格子的邊長
  /*
   * 從正上方看：三圈金色的環、十二支燭臂、中間一顆水晶球；環和環之間是空的，看得到底下的人。
   *   f 第幾格（0 ~ 3，燭火和水晶輪流亮）；lit = 亮著幾成（0 ~ 1）；lack = 少了多少水晶（0 ~ 1）；tilt = 歪了多少像素；grow = 整盞多大（掉下來的時候離鏡頭越遠越小）；spin = 轉了多少
   */
  function lamp(f, o) {
    o = o || {}; var P = Pix(LS, LS), c = LS / 2, R = LR * (o.grow || 1), lit = o.lit === undefined ? 1 : o.lit, lack = o.lack || 0, tx = (o.tilt || 0), sp = o.spin || 0, i, j, a, r, x, y, n;
    function ring(rr, q, w2, dx) { n = Math.ceil(rr * 7); for (i = 0; i < n; i++) { a = i / n * TAU; for (j = 0; j < w2; j++) P.put(c + dx + Math.cos(a) * (rr - j), c + dx * 0.4 + Math.sin(a) * (rr - j), j === 0 ? INK : (Math.sin(a + 2.2) > 0.2 ? q[4] : (Math.sin(a + 2.2) > -0.5 ? q[3] : q[2]))); } }
    ring(R, GOLD, 4, tx); ring(R * 0.66, GOLD, 3, tx * 0.6); ring(R * 0.34, GOLD, 3, tx * 0.3);
    for (i = 0; i < 12; i++) {                             // 燭臂
      a = (i + 0.5) / 12 * TAU + sp; P.line(c + Math.cos(a) * R * 0.2, c + Math.sin(a) * R * 0.2, c + tx + Math.cos(a) * (R - 3), c + tx * 0.4 + Math.sin(a) * (R - 3), GOLD[2]);
      x = c + tx + Math.cos(a) * (R - 1); y = c + tx * 0.4 + Math.sin(a) * (R - 1); P.disc(x, y, 3, function (px, py, q) { P.put(px, py, q > 0.8 ? INK : IVORY[2]); });
      if (lit > 0 && hash(i, 77) < lit) { P.put(x, y, FIRE[2]); P.put(x, y - 1, FIRE[1]); if ((i + f) % 4 < 2) { P.put(x + 1, y, FIRE[0]); P.put(x - 1, y, FIRE[0]); P.put(x, y - 2, FIRE[0]); } } else P.put(x, y, WOOD[0]);
    }
    for (r = 0; r < 3; r++) { n = [40, 26, 14][r]; for (i = 0; i < n; i++) {      // 一圈一圈垂下來的水晶
      if (hash(i, r + 31) < lack) continue; a = (i + (r & 1) * 0.5) / n * TAU + sp * 0.6; var rr = R * [0.86, 0.52, 0.24][r], q = GLASS[(i + f + r) % 3 === 0 ? 2 : ((i + r) % 2)]; x = Math.round(c + tx * (0.8 - r * 0.25) + Math.cos(a) * rr); y = Math.round(c + Math.sin(a) * rr); P.put(x, y, q); P.put(x, y + 1, GLASS[0]); if ((i * 5 + f * 3 + r) % 13 === 0 && lit > 0.3) { P.put(x - 1, y, IVORY[3]); P.put(x + 1, y, IVORY[3]); P.put(x, y - 1, IVORY[3]); }
    } }
    P.disc(c, c, R * 0.15, function (px, py, k, dx, dy) { P.put(px, py, k > 0.86 ? INK : (dx + dy < -2 ? IVORY[3] : (((dx + dy + f) & 3) === 0 ? GLASS[2] : GLASS[1]))); });
    P.ax = P.ay = c; return P;
  }
  // 掉下來：第 f 格（0 ~ 7）。離鏡頭越來越遠，所以整盞越來越小、轉起來、燭火一支一支滅掉
  function drop(f) { return lamp(f & 3, { grow: 1.16 - f * 0.028, lit: Math.max(0, 0.7 - f * 0.12), lack: 0.35, tilt: [0, 1, 2, 2, 1, 0, -1, -2][f], spin: f * 0.09 }); }
  // 地上的影子：第 f 格（0 ~ 7），越來越大、越來越深；外圈是網點
  function shadow(f) {
    var P = Pix(LS, LS), c = LS / 2, R = 12 + f * 4.6; P.disc(c, c, R, function (px, py, k) { px = Math.round(px); py = Math.round(py); if (k > 0.72 && ((px + py) & 1)) return; P.put(px, py, [8, 4, 10], k > 0.9 ? 90 + f * 12 : 104 + f * 16); });
    P.ax = P.ay = c; return P;
  }
  // 殘骸：摔歪的環、斷掉的燭臂、一堆碎水晶
  function wreck() {
    var P = Pix(76, 76), c = 38, i, a, r, n;
    P.disc(c + 2, c + 5, 31, function (px, py, k) { if (k < 0.8 || ((Math.round(px) + Math.round(py)) & 1)) P.put(px, py, INK, 130); });
    [[24, 0.72, 0.3, 0], [17, 0.6, -0.8, 3], [9, 0.8, 1.1, -3]].forEach(function (e, j) { n = e[0] * 8; for (i = 0; i < n; i++) { a = i / n * TAU; if (j === 0 && a > 1.2 && a < 1.7) continue; var x = Math.cos(a) * e[0], y = Math.sin(a) * e[0] * e[1], cs = Math.cos(e[2]), sn = Math.sin(e[2]); for (r = 0; r < 4; r++) P.put(c + e[3] + x * cs - y * sn, c + x * sn + y * cs + r - 1, r === 3 ? INK : (r === 0 ? GOLD[4] : (Math.sin(a) > 0 ? GOLD[2] : GOLD[3]))); } });
    for (i = 0; i < 9; i++) { a = hash(i, 3) * TAU; r = 5 + hash(i, 4) * 18; P.line(c + Math.cos(a) * r * 0.4, c + Math.sin(a) * r * 0.4, c + Math.cos(a) * r, c + Math.sin(a) * r, i & 1 ? GOLD[1] : GOLD[3]); P.disc(c + Math.cos(a) * r, c + Math.sin(a) * r, 2, function (px, py, k) { P.put(px, py, k > 0.7 ? INK : IVORY[1]); }); }
    for (i = 0; i < 150; i++) { a = hash(i, 11) * TAU; r = Math.sqrt(hash(i, 12)) * 27; var gx = Math.round(c + Math.cos(a) * r), gy = Math.round(c + Math.sin(a) * r * 0.9); P.put(gx, gy, GLASS[Math.floor(hash(i, 13) * 3)]); if (i % 6 === 0) { P.put(gx + 1, gy, GLASS[1]); P.put(gx, gy + 1, GLASS[0]); } }
    P.ax = P.ay = c; return P;
  }
  // 炸開到四周的碎玻璃：第 k 階段（0 剛落地 ~ 3 快沒了），越後面剩越少
  function shardsOnFloor(k, r) {
    var P = Pix(r * 2, r * 2), i, a, d, q; for (i = 0; i < 520; i++) { if (hash(i, 40) < k * 0.26) continue; a = hash(i, 41) * TAU; d = (0.12 + Math.pow(hash(i, 42), 0.8) * 0.88) * r; q = GLASS[Math.floor(hash(i, 43) * 3)]; P.put(r + Math.cos(a) * d, r + Math.sin(a) * d, q, 230); if (i % 5 === 0) P.put(r + Math.cos(a) * d + 1, r + Math.sin(a) * d, GLASS[0], 200); if (i % 17 === 0) P.put(r + Math.cos(a) * d, r + Math.sin(a) * d + 1, GOLD[3], 220); }
    P.ax = P.ay = r; return P;
  }
  // 反光：四格，一閃就沒了
  function glint(f) { var P = Pix(9, 9), s = [1, 3, 4, 2][f], i; P.put(4, 4, IVORY[3]); for (i = 1; i <= s; i++) { var a = i === s ? 140 : 235; P.put(4 + i, 4, GLASS[2], a); P.put(4 - i, 4, GLASS[2], a); P.put(4, 4 + i, GLASS[2], a); P.put(4, 4 - i, GLASS[2], a); } P.ax = P.ay = 4; return P; }
  // 飛在空中的一片玻璃：n 哪一種（0 ~ 3）、f 翻到第幾格（0 ~ 5）
  function shard(n, f) { var P = Pix(9, 9), a = f / 6 * Math.PI + n, L = [4, 3, 2.4, 1.6][n], W = Math.abs(Math.cos(f / 6 * Math.PI)) * [2, 1.6, 1.4, 1][n] + 0.4, i, j; for (i = -L; i <= L; i += 0.5) for (j = -W * (1 - Math.abs(i) / (L + 0.6)); j <= W * (1 - Math.abs(i) / (L + 0.6)); j += 0.5) P.put(4 + Math.cos(a) * i - Math.sin(a) * j, 4 + Math.sin(a) * i + Math.cos(a) * j, f === 0 || f === 3 ? IVORY[3] : (j < 0 ? GLASS[2] : GLASS[1])); P.ax = P.ay = 4; return P; }
  // 落地的那一圈：第 f 格（0 ~ 7）
  function burst(f) {
    var R = 24 + f * 19, P = Pix(R * 2 + 8, R * 2 + 8), c = R + 4, i, n = Math.ceil(R * 7), a, w2 = Math.max(1, 7 - f), j; for (i = 0; i < n; i++) { a = i / n * TAU; for (j = 0; j < w2; j++) { if (f > 3 && ((i >> 1) + j) % (f - 1) > 1) continue; var rr = R - j + Math.sin(a * 9 + f) * 2; P.put(c + Math.cos(a) * rr, c + Math.sin(a) * rr, j < w2 * 0.35 ? IVORY[3] : (j < w2 * 0.7 ? FIRE[1] : GOLD[3])); } }
    if (f < 3) P.disc(c, c, R * [0.9, 0.62, 0.3][f], function (px, py, k) { px = Math.round(px); py = Math.round(py); if (f && ((px + py) & 1)) return; P.put(px, py, k < 0.6 ? IVORY[3] : FIRE[1], 235); });
    P.ax = P.ay = c; return P;
  }

  // ================================================================== 布幕（從上面看：一道有皺褶的厚絨布）
  function curtain(w, h, f) {
    var P = Pix(w + 4, h + 4), x, y, k; for (y = 0; y < h; y++) { k = Math.sin((y + f * 0.7) / 4.2) + Math.sin(y / 9.7 + f * 0.5) * 0.6; for (x = 0; x < w; x++) { var off = Math.round(k * 0.9), q = Math.cos((y + f * 0.7) / 4.2); P.put(2 + x + off, 2 + y, x === 0 || x === w - 1 ? INK : (q > 0.5 ? AISLE[2] : (q > -0.3 ? RED[3] : RED[1]))); } if (y % 28 < 2) P.put(2 + (w >> 1) + Math.round(k * 0.9), 2 + y, GOLD[3]); }
    P.rect(1, 0, w + 2, 3, GOLD[2]); P.rect(1, h + 1, w + 2, 3, GOLD[2]); P.ax = 2; P.ay = 2; return P;
  }

  // ================================================================== 半邊面具
  // 地上的：正面，只有左半邊的白色面具，眼洞和一道金邊。f = 光澤掃過第幾格（0 ~ 5）
  function maskItem(f) {
    var rows = ['....oooo.', '..oowwwgo', '.owwwwwgo', '.owwwwwgo', 'owooowwgo', 'owoooowgo', 'owwoowwgo', 'owwwwwggo', '.owwwwgo.', '.owwwggo.', '..owwgo..', '...ooo...'], P = Pix(9, 12), M = { o: INK, w: IVORY[2], g: GOLD[3] };
    rows.forEach(function (r, y) { for (var x = 0; x < r.length; x++) if (M[r[x]]) P.put(x, y, r[x] === 'w' ? (x + y - f * 4 === 1 || x + y - f * 4 === 2 ? IVORY[3] : (x + y > 11 ? IVORY[1] : IVORY[2])) : M[r[x]]); });
    P.ax = 4; P.ay = 6; return P;
  }
  /*
   * 戴在臉上的：從正上方看，臉朝 dir（0 ~ 7）那一邊的一片弧形；只蓋住左半邊，full = 和魅影原本的合成一整張。k = 頭的大小倍率
   */
  function maskFace(dir, k, full) {
    var S2 = 35, P = Pix(S2, S2), c = 17, a0 = dir * Math.PI / 4, r1 = 6.4 * k, r0 = 2 * k, i, j, a, on = {}, key;
    for (j = -16; j <= 16; j++) for (i = -16; i <= 16; i++) {
      var d = Math.hypot(i, j); if (d > r1 || d < r0) continue; a = Math.atan2(j, i) - a0; a = Math.atan2(Math.sin(a), Math.cos(a)); if (a > 1.35 || a < (full ? -1.35 : -0.12)) continue;
      var eye = Math.hypot(d - r1 * 0.68, (Math.abs(a) - 0.56) * r1 * 0.7) < 1.05 * k; on[(c + i) + ',' + (c + j)] = eye ? INK : (d > r1 - 1 ? IVORY[1] : (a < 0.1 && !full ? GOLD[3] : (d < r0 + 1.2 ? IVORY[2] : IVORY[3]))); if (full && Math.abs(a) < 0.11) on[(c + i) + ',' + (c + j)] = GOLD[4];
    }
    for (key in on) { var p = key.split(','); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (v) { if (!on[(+p[0] + v[0]) + ',' + (+p[1] + v[1])]) P.put(+p[0] + v[0], +p[1] + v[1], INK, 200); }); }
    for (key in on) { p = key.split(','); P.put(+p[0], +p[1], on[key]); }
    P.ax = P.ay = c; return P;
  }
  // 碎掉的面具：六種碎片、翻四格
  function maskBit(n, f) { var P = Pix(7, 7), a = n + f * 0.8, L = 1.4 + (n % 3) * 0.7, W = f === 2 ? 0.5 : 1.3, i, j; for (i = -L; i <= L; i += 0.5) for (j = -W; j <= W; j += 0.5) P.put(3 + Math.cos(a) * i - Math.sin(a) * j, 3 + Math.sin(a) * i + Math.cos(a) * j, f === 1 ? IVORY[3] : (n === 2 ? GOLD[3] : IVORY[j < 0 ? 2 : 1])); P.ax = P.ay = 3; return P; }
  // 血條的位置：看不到狀態的人只有一個小小的面具記號
  function maskMark() { var P = Pix(9, 5); ['.oooo....', 'owwwgo...', 'owowgo...', '.owgo....', '..oo.....'].forEach(function (r, y) { for (var x = 0; x < 9; x++) if (r[x] !== '.') P.put(x + 1, y, r[x] === 'o' ? INK : (r[x] === 'g' ? GOLD[3] : IVORY[3])); }); P.ax = 4; P.ay = 2; return P; }
  // HUD 上的水晶燈（13×11）
  function lampIcon(on) { var P = Pix(13, 11), G2 = on ? GOLD : [GOLD[0], GOLD[0], GOLD[0], GOLD[1], GOLD[1]]; P.rect(6, 0, 1, 3, G2[2]); P.rect(1, 3, 11, 1, G2[3]); P.rect(0, 4, 13, 1, G2[2]); [1, 4, 8, 11].forEach(function (x) { P.put(x, 2, on ? FIRE[1] : WOOD[1]); P.put(x, 5, on ? GLASS[2] : SERV[2]); P.put(x, 6, on ? GLASS[1] : SERV[1]); }); P.rect(4, 5, 5, 1, G2[3]); P.rect(5, 6, 3, 3, on ? GLASS[1] : SERV[1]); P.put(6, 9, on ? GLASS[2] : SERV[2]); return P; }

  return { paint: paint, dark: dark, lamp: lamp, drop: drop, shadow: shadow, wreck: wreck, floor: shardsOnFloor, glint: glint, shard: shard, burst: burst, curtain: curtain, maskItem: maskItem, maskFace: maskFace, maskBit: maskBit, maskMark: maskMark, lampIcon: lampIcon, LR: LR, GOLD: GOLD, IVORY: IVORY, GLASS: GLASS, FIRE: FIRE };
});
