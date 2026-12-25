/*
 * PIXEL ARENA - 聖誕版的都市街區（V0.22，偷禮物模式的地圖 shared/yuletown.js）的畫面：積雪的街道、屋頂、彩燈、中央的大聖誕樹、兩隊的煙囪
 *
 * 整張地圖在第一次要用的時候畫一次、存成一張圖（paint() 只算像素，Node 也能載入）；每一幀只多畫：
 *   閃爍的燈泡（畫面裡的四分之一左右，一顆一個小方塊）、樹頂的星星、煙囪口的火光、幾十片雪花。
 * sprites.js 的 mapLayer() 看到 theme 'yule' 就來拿 layer()；render.js 在地圖之後呼叫 ground()、最上層呼叫 over()。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.PA.Yuletown = factory(root.PA);
})(typeof self !== 'undefined' ? self : this, function (PA) {
  'use strict';
  var T = 16, TAU = Math.PI * 2;
  var BULB = [[255, 90, 82], [255, 210, 74], [95, 208, 138], [90, 168, 255], [255, 156, 220]];
  var INK = [22, 20, 34], GLOW = [255, 214, 120];
  function hx(s) { var v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function pal() { return Array.prototype.map.call(arguments, hx); }
  var ROAD = pal('#5d6a88', '#66749a', '#7382a6', '#8494b6'), WALK = pal('#8391b0', '#91a0bf', '#a2b0cc', '#b6c2da'), STONE = pal('#565b75', '#646a86', '#747b98', '#97a3bf'),
    DEEP = pal('#a3b1cc', '#b4c1d9', '#c5d0e4', '#d9e2f0'), ICE = pal('#5f93b8', '#74a8ca', '#8dbeda', '#c4e4f2'), WOOD = pal('#4f3527', '#644432', '#7a553c', '#8c6547'),
    SNOW = pal('#9fadc9', '#bccae0', '#d8e2f0', '#f4f8fd'), ROOF = pal('#4b3444', '#5c3f4c', '#6f4c55'), WALL = pal('#4a2028', '#6b2f33', '#8a4340', '#a85b4c'),
    PINE = pal('#0f2a26', '#17413a', '#22594b', '#357560', '#5a9a7c'), BRICK = pal('#3a1712', '#5e261c', '#84382a', '#a5513c');
  var CAR = [pal('#7a1f2a', '#a8323c', '#d3575a'), pal('#23456e', '#35659a', '#5f92c4'), pal('#55606e', '#75828f', '#9dabb6'), pal('#8a6420', '#bd8c30', '#e2b95a')];
  var TEAM = [pal('#8f1f24', '#e8483f', '#ff9d8f'), pal('#23688f', '#6cc6f0', '#d3f1ff')];

  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, y, s) {                                // 平滑的雜訊：雪面的起伏
    var fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
  }
  function step(P, v) { return P[Math.max(0, Math.min(P.length - 1, Math.floor(v * P.length)))]; }

  /* 整張地圖。回傳 { w, h, d（RGBA）, bulbs [[x, y, 顏色]…], fires [[x, y]…] } */
  function paint(map) {
    var w = map.W * T, h = map.H * T, d = new Uint8ClampedArray(w * h * 4), bulbs = [], fires = [], x, y, i, c, H = map.heist;
    function put(px, py, q) { px = Math.round(px); py = Math.round(py); if (px < 0 || py < 0 || px >= w || py >= h) return; var k = (py * w + px) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = 255; }
    function mix(px, py, q, a) { px = Math.round(px); py = Math.round(py); if (px < 0 || py < 0 || px >= w || py >= h) return; var k = (py * w + px) * 4; d[k] += (q[0] - d[k]) * a; d[k + 1] += (q[1] - d[k + 1]) * a; d[k + 2] += (q[2] - d[k + 2]) * a; }
    function rect(px, py, a, b, q) { for (var j = 0; j < b; j++) for (var k = 0; k < a; k++) put(px + k, py + j, q); }
    function shade(px, py, a, b, s) { for (var j = 0; j < b; j++) for (var k = 0; k < a; k++) mix(px + k, py + j, INK, s); }
    function disc(cx, cy, r, f) { for (var j = -Math.ceil(r); j <= r; j++) for (var k = -Math.ceil(r); k <= r; k++) { var q = k * k + j * j; if (q <= r * r) f(cx + k, cy + j, Math.sqrt(q) / r, k, j); } }
    function tile(tx, ty) { return tx < 0 || ty < 0 || tx >= map.W || ty >= map.H ? 'X' : map.tiles[ty][tx]; }
    function solid(ch) { return ch === 'X' || ch === '#'; }
    function bulb(px, py, n) { n = Math.round(n); var q = BULB[((n % 5) + 5) % 5]; bulbs.push([Math.round(px), Math.round(py), ((n % 5) + 5) % 5]); put(px, py, q); mix(px + 1, py, q, 0.45); mix(px - 1, py, q, 0.45); mix(px, py + 1, q, 0.45); mix(px, py - 1, q, 0.45); }
    // 不分區塊的暖光（窗戶、火）：地上的雪被照亮
    function light(cx, cy, r, q, a) { disc(cx, cy, r, function (px, py, k) { var s = a * (1 - k) * (1 - k); s = Math.floor(s * 12 + hash(px, py) * 0.9) / 12; if (s > 0) mix(px, py, q, s); }); }

    // ---- 地面 ----
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var ch = tile(x >> 4, y >> 4), lx = x & 15, ly = y & 15, n = noise(x, y, 22) * 0.6 + noise(x + 900, y, 7) * 0.4, s = hash(x, y), P;
      if (ch === '.') {
        c = step(ROAD, n * 0.75 + s * 0.12 + 0.08);
        var hor = tile((x >> 4) - 2, y >> 4) === '.' && tile((x >> 4) + 2, y >> 4) === '.', tr = hor ? y : x, al = hor ? x : y;      // 車輪壓過的痕跡：順著路
        if ((tr + Math.round(Math.sin(al / 37) * 2)) % 32 === 11 || (tr + Math.round(Math.sin(al / 37) * 2)) % 32 === 19) c = (al + tr) % 4 < 3 ? ROAD[0] : ROAD[1];
      } else if (ch === '+') {
        var row = y >> 3, off = (row & 1) * 6, sx = (x + off) % 14, sy = y & 7;
        c = sx === 0 || sy === 0 ? step(STONE, 0.75 + s * 0.24) : STONE[Math.min(2, Math.floor(hash(Math.floor((x + off) / 14), row) * 2.4 + (sy === 1 ? 0.7 : 0)))];
        if (n > 0.62) c = step(WALK, (n - 0.62) * 2 + s * 0.3);
      } else if (ch === '_') { c = WOOD[((y >> 2) + (hash(x >> 5, y >> 2) > 0.5 ? 1 : 0)) % 3]; if ((y & 3) === 3) c = WOOD[0]; else if (s > 0.94) c = WOOD[3]; }
      else if (ch === 'c') { c = step(ROAD, n * 0.6 + s * 0.14); var bay = (x - 12) % 56; if (y < 200 && (bay === 0 || bay === 1) && y > 14 && y < 52 && n < 0.7) c = WALK[3]; if (n > 0.6) c = step(WALK, (n - 0.6) * 1.6 + s * 0.2); }      // 停車場：格線只露出一部分
      else if (ch === 'g') c = step(DEEP, n * 0.95 + s * 0.08);
      else if (ch === 'i') { c = step(ICE, noise(x + 300, y * 2, 16) * 0.62 + 0.05); if (Math.abs(noise(x, y, 26) - 0.5) < 0.012 || (x + y * 2) % 61 < 2 && n > 0.45) c = ICE[3]; }
      else { c = step(WALK, n * 0.8 + s * 0.12); if ((lx === 0 || ly === 0) && n < 0.6) c = WALK[0]; }
      put(x, y, c);
    }
    // 不同地面的交界：一條被推到旁邊的雪
    for (y = 1; y < map.H - 1; y++) for (x = 1; x < map.W - 1; x++) {
      c = tile(x, y); if (c !== '.' && c !== '_') continue;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (v) {
        var o = tile(x + v[0], y + v[1]); if (o === c || solid(o) || (c === '_' && o === '_')) return;
        for (i = 0; i < 16; i++) { var e = 1 + Math.floor(hash(x * 16 + i, y * 31 + v[0] + 3 * v[1]) * 2.4), j; for (j = 0; j < e; j++) put(v[0] ? x * T + (v[0] > 0 ? 15 - j : j) : x * T + i, v[1] ? y * T + (v[1] > 0 ? 15 - j : j) : y * T + i, j ? SNOW[1] : SNOW[2]); }
      });
    }
    // ---- 房子的影子、屋頂、店面的牆 ----
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) if (solid(tile(x, y))) { if (!solid(tile(x, y + 1))) shade(x * T, y * T + 16, 16, 5, 0.34); if (!solid(tile(x + 1, y))) shade(x * T + 16, y * T, 3, 16, 0.24); }
    for (y = 0; y < map.H; y++) for (x = 0; x < map.W; x++) {
      c = tile(x, y); if (!solid(c)) continue;
      var X = x * T, Y = y * T, up = solid(tile(x, y - 1)), dn = solid(tile(x, y + 1)), lf = solid(tile(x - 1, y)), rt = solid(tile(x + 1, y)), j, k;
      for (j = 0; j < 16; j++) for (k = 0; k < 16; k++) {
        var q, m = noise(X + k + 500, Y + j, 14);
        if (c === 'X') { q = step(SNOW, 0.32 + m * 0.62 + (hash(X + k, Y + j) - 0.5) * 0.1); if (((Y + j) % 9 === 0) && m < 0.55) q = SNOW[0]; if (m < 0.2) q = (Y + j) % 5 === 0 ? ROOF[0] : ROOF[1 + ((X + k >> 2) + (Y + j) / 5 & 1)]; }
        else { q = j < 9 || dn ? step(SNOW, 0.45 + m * 0.55) : WALL[((X + k + ((Y + j >> 2) & 1) * 4) % 8 === 0 || (Y + j) % 4 === 0) ? 0 : 1 + (hash(X + k >> 3, Y + j >> 2) > 0.5 ? 1 : 0)]; }
        put(X + k, Y + j, q);
      }
      if (!up) rect(X, Y, 16, 1, SNOW[3]); if (!lf) rect(X, Y, 1, 16, SNOW[3]);
      if (!rt) rect(X + 15, Y, 1, 16, SNOW[0]);
      if (!dn) { if (c === 'X') { rect(X, Y + 10, 16, 6, ROOF[0]); for (k = 0; k < 16; k++) { j = Math.floor(hash(X + k >> 1, Y) * 4); rect(X + k, Y + 10, 1, j, SNOW[2]); if (k % 5 === 1) rect(X + k, Y + 12, 1, 2, ROOF[2]); } } rect(X, Y + 15, 16, 1, INK); }
      // 沿著屋簷的彩燈：只掛在看得到街上的那幾邊
      for (k = 2; k < 16; k += 5) {
        if (!dn) bulb(X + k, Y + 10 + ((x * 16 + k) % 10 < 5 ? 1 : 2), x * 3 + (k - 2) / 5);
        if (!up && y > 0) bulb(X + k, Y + 1, x * 3 + (k - 2) / 5 + 2);
        if (!lf && x > 0) bulb(X + 1, Y + k, y * 3 + (k - 2) / 5);
        if (!rt && x < map.W - 1) bulb(X + 14, Y + k, y * 3 + (k - 2) / 5 + 1);
      }
      if (c === '#' && !dn && x % 2 === 0 && lf && rt) { rect(X + 3, Y + 11, 9, 4, hx('#3b2a34')); rect(X + 4, Y + 12, 7, 2, GLOW); put(X + 7, Y + 12, WALL[1]); put(X + 7, Y + 13, WALL[1]); light(X + 8, Y + 21, 13, GLOW, 0.4); }      // 亮著的窗
    }
    // ---- 煙囪旁邊送禮物的範圍：紅隊是連續的線、冰藍隊是一段一段的 ----
    H.stacks.forEach(function (s, t) { for (i = 0; i < 400; i++) { var a = i / 400 * TAU, r = map.heistZone || 48; if (t === 1 && i % 25 > 14) continue; put(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, TEAM[t][1]); if (i % 2) put(s.x + Math.cos(a) * (r - 1), s.y + Math.sin(a) * (r - 1), TEAM[t][0]); } });

    // ---- 物件 ----
    function box(o, q, top) { shade(o.x + 2, o.y + o.h, o.w, 3, 0.36); rect(o.x, o.y, o.w, o.h, INK); rect(o.x + 1, o.y + 1, o.w - 2, o.h - 2, q); if (top) rect(o.x + 1, o.y + 1, o.w - 2, 1, top); }
    function pine(cx, cy, R, big) {                        // 從上面看的樹：一圈一圈往外的枝條，尖端積著雪
      shade(cx - R + 3, cy + 4, R * 2 - 2, R, 0.2);
      disc(cx, cy, R, function (px, py, k, dx, dy) {
        var a = Math.atan2(dy, dx), r = k * R, arms = big ? 22 : 11, ring = r / (big ? 7.2 : 3.4), jag = Math.abs(((a / TAU * arms + Math.floor(ring) * 0.5) % 1 + 1) % 1 - 0.5) * 2;
        if (r > R - (1 - jag) * (big ? 6 : 3)) return;
        var f = ring - Math.floor(ring) + jag * 0.35, li = (-dx - dy) / (R * 2.2);
        var q = PINE[Math.max(0, Math.min(4, Math.floor(1.3 + f * 1.6 + li * 1.6 + (hash(px, py) - 0.5) * 0.9)))];
        if (f > 1.02 && hash(px >> 1, py >> 1) > 0.42 - li) q = step(SNOW, 0.45 + li * 0.5 + hash(px, py) * 0.3);
        put(px, py, q);
      });
    }
    function wreath(cx, cy) { disc(cx, cy, 3, function (px, py, k) { if (k > 0.45) put(px, py, PINE[2 + (px + py & 1)]); }); put(cx, cy + 3, BULB[0]); }
    map.objects.forEach(function (o, no) {
      var cx = o.x + o.w / 2, cy = o.y + o.h / 2, a, r, k, j, C;
      switch (o.type) {
        case 'hearth':                                     // 隊伍的煙囪：從上面看，紅磚、積雪的邊、中間黑黑的煙道和火光；四個角是隊伍的旗布
          C = TEAM[o.v]; shade(o.x + 3, o.y + o.h, o.w, 6, 0.36); rect(o.x, o.y, o.w, o.h, INK);
          for (j = 1; j < o.h - 1; j++) for (k = 1; k < o.w - 1; k++) put(o.x + k, o.y + j, (j % 5 === 0 || (k + (Math.floor(j / 5) & 1) * 4) % 8 === 0) ? BRICK[0] : BRICK[1 + (hash((k + (Math.floor(j / 5) & 1) * 4) >> 3, j / 5 | 0) * 2.6 | 0)]);
          rect(o.x + 1, o.y + 1, o.w - 2, 3, SNOW[3]); rect(o.x + 1, o.y + 1, 3, o.h - 2, SNOW[2]); rect(o.x + o.w - 3, o.y + 1, 2, o.h - 6, SNOW[1]);
          for (k = 0; k < o.w - 2; k++) rect(o.x + 1 + k, o.y + 4, 1, Math.floor(hash(k, no) * 3), SNOW[2]);
          rect(o.x + 7, o.y + 7, 18, 18, INK); rect(o.x + 8, o.y + 8, 16, 16, hx('#0d0a12')); rect(o.x + 8, o.y + 8, 16, 2, hx('#241418'));
          rect(o.x + 1, o.y + o.h - 6, o.w - 2, 4, C[1]); rect(o.x + 1, o.y + o.h - 6, o.w - 2, 1, C[2]); rect(o.x + 1, o.y + o.h - 2, o.w - 2, 1, C[0]);
          for (k = 0; k < 5; k++) if (o.v) { rect(o.x + 4 + k * 6, o.y + o.h - 5, 1, 2, C[0]); } else rect(o.x + 3 + k * 6, o.y + o.h - 5, 3, 1, SNOW[3]);
          fires.push([Math.round(cx), Math.round(cy)]); break;
        case 'xtree': if (o.v === 0) pine(Math.round(cx), Math.round(cy), 37, true); break;
        case 'pine': pine(Math.round(cx), Math.round(cy), 9, false); bulb(cx - 3, cy + 2, no); bulb(cx + 3, cy - 2, no + 2); bulb(cx + 1, cy + 5, no + 3); break;
        case 'hedge':
          shade(o.x + 2, o.y + o.h, o.w, 4, 0.36);
          for (j = 0; j < o.h; j++) for (k = 0; k < o.w; k++) { a = k === 0 || j === 0 || k === o.w - 1 || j === o.h - 1; put(o.x + k, o.y + j, a ? PINE[0] : (noise(o.x + k, o.y + j, 5) > 0.55 ? step(SNOW, 0.35 + hash(k, j) * 0.6) : PINE[1 + (hash(k >> 1, j >> 1) * 3 | 0)])); }
          for (j = 4; j < o.h; j += 8) bulb(o.x + (j % 16 < 8 ? 2 : o.w - 3), o.y + j, j / 8 + no); break;
        case 'snowman':
          shade(cx - 4, cy + 5, 12, 4, 0.3); disc(cx, cy + 1, 6.4, function (px, py, q, dx, dy) { put(px, py, q > 0.88 ? SNOW[0] : (dx + dy > 4 ? SNOW[1] : SNOW[3])); });
          disc(cx, cy - 2, 3.6, function (px, py, q, dx, dy) { put(px, py, q > 0.85 ? SNOW[0] : (dx + dy > 2 ? SNOW[2] : SNOW[3])); });
          put(cx - 1, cy - 3, INK); put(cx + 1, cy - 3, INK); rect(cx, cy - 1, 1, 2, hx('#f08a3a')); rect(cx - 4, cy + 1, 8, 1, TEAM[cx < w / 2 ? 0 : 1][1]); rect(cx + 2, cy + 1, 2, 4, TEAM[cx < w / 2 ? 0 : 1][0]); break;
        case 'bank':
          shade(o.x + 2, o.y + o.h - 1, o.w - 2, 4, 0.22);
          for (j = 0; j < o.h; j++) for (k = 0; k < o.w; k++) { a = (k + 0.5 - o.w / 2) / (o.w / 2); r = (j + 0.5 - o.h / 2) / (o.h / 2); a = Math.pow(Math.abs(a), 3.2) + Math.pow(Math.abs(r), 3.2) + (noise(o.x + k, o.y + j, 5) - 0.5) * 0.3; if (a < 1.05) put(o.x + k, o.y + j, a > 0.9 ? SNOW[0] : step(SNOW, 0.62 - r * 0.32 + noise(o.x + k, o.y + j, 6) * 0.3)); } break;
        case 'post': shade(o.x + 1, o.y + 6, 6, 3, 0.3); light(cx, cy, 34, GLOW, 0.5); rect(o.x, o.y, 6, 6, INK); rect(o.x + 1, o.y + 1, 4, 4, GLOW); rect(o.x + 2, o.y + 2, 2, 2, hx('#fff7da')); break;
        case 'car':
          C = CAR[o.v % 4]; shade(o.x + 2, o.y + o.h - 1, o.w, 5, 0.36); a = o.w > o.h;
          for (j = 0; j < o.h; j++) for (k = 0; k < o.w; k++) {
            var L = a ? k : j, S = a ? j : k, len = a ? o.w : o.h, wid = a ? o.h : o.w, e = Math.min(L, len - 1 - L), f = Math.min(S, wid - 1 - S);
            if (e + f < 2) continue;
            var qq = e === 0 || f === 0 ? INK : (e === 1 || f === 1 ? C[0] : C[1]);
            if (e > 1 && f > 1) { if (L > 7 && L < 10 || L > len - 9 && L < len - 6) qq = hx('#26324a'); else if (L >= 10 && L <= len - 9 || L <= 5) qq = noise(o.x + k, o.y + j, 5) > 0.28 ? step(SNOW, 0.5 + hash(k, j) * 0.45) : C[2]; }
            if (e === 1 && (f === 2 || f === 3)) qq = L < 4 ? GLOW : BULB[0];
            put(o.x + k, o.y + j, qq);
          } break;
        case 'shelf':
          if (o.h > o.w || o.h > 12) { box(o, WOOD[1], WOOD[3]); for (j = 3; j < o.h - 5; j += 5) for (k = 2; k < o.w - 4; k += 5) { C = o.v < 2 ? BULB[(k + j + o.v + no) % 5] : [hx('#d9a05a'), hx('#e8c88a'), hx('#b5683a')][(k + j + no) % 3]; rect(o.x + k, o.y + j, 4, 4, C); if (o.v < 2) { rect(o.x + k + 1, o.y + j, 1, 4, SNOW[3]); rect(o.x + k, o.y + j + 1, 4, 1, SNOW[3]); } else put(o.x + k, o.y + j, SNOW[3]); } break; }
          box(o, WOOD[1], WOOD[3]); for (k = 3; k < o.w - 5; k += 5) { C = o.v < 2 ? BULB[(k + o.v + no) % 5] : [hx('#d9a05a'), hx('#e8c88a'), hx('#b5683a')][(k + no) % 3]; rect(o.x + k, o.y + 3, 4, 4, C); put(o.x + k, o.y + 3, SNOW[3]); if (o.v < 2) rect(o.x + k + 1, o.y + 3, 1, 4, SNOW[3]); else put(o.x + k + 2, o.y + 5, WOOD[0]); } break;
        case 'stall':                                      // 市集的攤子：條紋的布棚，上面一層薄雪
          C = [TEAM[0], [hx('#1f4a38'), hx('#2f8a5d'), hx('#7fd0a0')], [hx('#8a6420'), hx('#e0a63a'), hx('#ffe08a')], TEAM[1]][o.v % 4]; shade(o.x + 2, o.y + o.h, o.w, 5, 0.36); rect(o.x, o.y, o.w, o.h, INK);
          for (j = 1; j < o.h - 1; j++) for (k = 1; k < o.w - 1; k++) put(o.x + k, o.y + j, noise(o.x + k, o.y + j, 6) > 0.7 ? SNOW[2] : ((k - 1) % 8 < 4 ? (j > o.h - 5 ? C[0] : C[1]) : (j > o.h - 5 ? SNOW[1] : SNOW[3])));
          for (k = 4; k < o.w - 2; k += 6) bulb(o.x + k, o.y + o.h - 1, k + no); break;
        case 'pump':                                       // 加油機
          box(o, STONE[3], SNOW[3]); rect(o.x + 1, o.y + 1, o.w - 2, 4, SNOW[2]); rect(o.x + 7, o.y + 5, 10, 5, BULB[o.v ? 3 : 0]); rect(o.x + 9, o.y + 6, 6, 2, GLOW); put(o.x + 4, o.y + 8, INK); put(o.x + o.w - 5, o.y + 8, INK); break;
        case 'crate': box(o, WOOD[2], WOOD[3]); rect(o.x + 1, o.y + 1, o.w - 2, 4, SNOW[2]); for (k = 3; k < o.w - 2; k += 4) rect(o.x + k, o.y + 5, 1, o.h - 6, WOOD[0]); break;
        case 'barrel': shade(o.x + 2, o.y + o.h, o.w, 3, 0.32); disc(cx - 0.5, cy - 0.5, 5, function (px, py, q, dx, dy) { put(px, py, q > 0.86 ? INK : (q > 0.7 ? STONE[2] : (dx + dy < 2 ? SNOW[3] : SNOW[1]))); }); break;
        case 'supply': break;
        default: box(o, WALK[1], SNOW[3]);
      }
    });
    // ---- 大聖誕樹的燈：一圈一圈繞上去；樹頂的星星由 ground() 畫 ----
    [[31, 20], [24, 15], [17, 11], [10, 7]].forEach(function (r, k) { for (i = 0; i < r[1]; i++) { var a = (i + k * 0.4) / r[1] * TAU; bulb(H.tree.x + Math.cos(a) * r[0], H.tree.y + Math.sin(a) * r[0], i + k); } });
    light(H.tree.x, H.tree.y, 78, GLOW, 0.16);
    if (map.supplies) map.supplies.forEach(function (s) { if (s.x) wreath(s.x, s.y - 11); });
    return { w: w, h: h, d: d, bulbs: bulbs, fires: fires };
  }

  // ------------------------------------------------------------------ 逐格的小圖
  var SW = 23, FW = 16;
  function star(f) {                                       // 樹頂的星星：光芒一格一格轉
    var d = new Uint8ClampedArray(SW * SW * 4), x, y, c = 11;
    for (y = 0; y < SW; y++) for (x = 0; x < SW; x++) {
      var dx = x - c, dy = y - c, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + Math.PI / 2, k = Math.abs(((a / TAU * 5) % 1 + 1) % 1 - 0.5) * 2, R = 3.4 + k * k * 5, q = null, i = (y * SW + x) * 4;
      if (r <= R) q = r > R - 1.1 ? hx('#b9823a') : (r < 2.4 || k > 0.8 ? hx('#fff7da') : hx('#ffd24a'));
      else { var ray = Math.abs((((a + f * TAU / 32) / TAU * 8) % 1 + 1) % 1 - 0.5); if (ray < 0.07 && r < 11 && (Math.round(r) + f) % 3) q = hx('#ffe58a'); }
      if (q) { d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255; }
    }
    return { w: SW, h: SW, d: d };
  }
  function fire(f) {                                       // 煙道裡的火
    var d = new Uint8ClampedArray(FW * FW * 4), x, y;
    for (y = 0; y < FW; y++) for (x = 0; x < FW; x++) {
      var v = 1 - Math.hypot(x - 7.5, (y - 9) * 1.1) / 8 + (noise(x * 3 + f * 37, y * 3 - f * 11, 7) - 0.5) * 0.9, q = v > 0.72 ? hx('#fff2b8') : (v > 0.52 ? hx('#ffb43a') : (v > 0.34 ? hx('#e85a2a') : (v > 0.2 ? hx('#7a2218') : null))), i = (y * FW + x) * 4;
      if (q) { d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255; }
    }
    return { w: FW, h: FW, d: d };
  }

  // ------------------------------------------------------------------ 畫到畫面上（瀏覽器）
  var cache = null, store = {}, flakes = null;
  function canvas(P) { var c = document.createElement('canvas'), g, im; c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); return c; }
  function img(k, f) { return store[k] || (store[k] = canvas(f())); }
  function layer(map) {
    if (!cache || cache.src !== map) {
      map.heistZone = PA.MODES.get('heist').heist.zone;
      var P = paint(map); cache = { src: map, canvas: canvas(P), bulbs: P.bulbs.sort(function (a, b) { return a[0] - b[0]; }), fires: P.fires };
    }
    return cache.canvas;
  }
  var ON = ['#ffc9c4', '#fff6cf', '#c8f7d8', '#cfe5ff', '#ffe0f4'], HALO = ['#ff5a52', '#ffd24a', '#5fd08a', '#5aa8ff', '#ff9cdc'];
  function ground(g, cam, vw, vh, now) {
    if (!cache) return;
    var l = cache.bulbs, i, b, t = Math.floor(now * 2.2), H = cache.src.heist;
    for (i = 0; i < l.length; i++) {                       // 輪流亮起來的燈泡（照 x 排好了，超過畫面右邊就停）
      b = l[i]; if (b[0] < cam.x) continue; if (b[0] > cam.x + vw) break;
      if (b[1] < cam.y || b[1] > cam.y + vh || (i * 7 + t) % 4) continue;
      g.fillStyle = HALO[b[2]]; g.fillRect(b[0] - 1, b[1] - 1, 3, 3); g.fillStyle = ON[b[2]]; g.fillRect(b[0], b[1], 1, 1);
    }
    for (i = 0; i < cache.fires.length; i++) { b = cache.fires[i]; if (Math.abs(b[0] - cam.x - vw / 2) < vw / 2 + 12 && Math.abs(b[1] - cam.y - vh / 2) < vh / 2 + 12) (function (f) { g.drawImage(img('f' + f, function () { return fire(f); }), b[0] - 8, b[1] - 8); })(Math.floor(now * 9 + i * 3) % 8); }
    if (Math.abs(H.tree.x - cam.x - vw / 2) < vw / 2 + 14 && Math.abs(H.tree.y - cam.y - vh / 2) < vh / 2 + 14) (function (f) { g.drawImage(img('s' + f, function () { return star(f); }), H.tree.x - 11, H.tree.y - 11); })(Math.floor(now * 6) % 4);
  }
  // 飄雪：固定在世界裡（鏡頭移動時雪不會黏在畫面上），三種大小
  function over(g, cam, vw, vh, now) {
    var i, f, x, y, W0 = vw + 16, H0 = vh + 16;
    if (!flakes) { flakes = []; for (i = 0; i < 46; i++) flakes.push([hash(i, 1) * 4096, hash(i, 2) * 4096, 14 + hash(i, 3) * 20, i % 6 === 0 ? 2 : 1]); }
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i]; x = f[0] + Math.sin(now * 0.7 + i) * 6 + now * 5 - cam.x; y = f[1] + now * f[2] - cam.y;
      x = Math.floor(((x % W0) + W0) % W0) - 8; y = Math.floor(((y % H0) + H0) % H0) - 8;
      g.fillStyle = i & 1 ? '#f4f8fd' : '#c9d6ea'; g.fillRect(cam.x + x, cam.y + y, f[3], f[3]);
    }
  }
  return { paint: paint, star: star, fire: fire, layer: layer, ground: ground, over: over, TEAM: TEAM };
});
