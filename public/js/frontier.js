/*
 * PIXEL ARENA - 北境關隘的畫面（V0.13，劇本用的地圖 shared/pass.js；其他地圖還是 sprites.js 的 buildMapLayer）
 *
 *   layer(map, 階段)          整張底圖（雪地、石路、牆、擺設），一個階段畫一次存起來
 *   setStage(階段)            1 = 雪鏟得很乾淨、燈火通明；數字越大雪越厚、還亮著的燈越少（燈的 till）
 *   ground(g, cam, 寬, 高, now)   底圖上面、人的下面：門、雪堆、火、腳印
 *   over(g, cam, 寬, 高, now)     人的上面：樹梢、屋頂、炊煙、光線、飄雪、山口的霧
 *   update(dt, now, { eye, self, ents, snap })   屋頂淡入淡出、腳印、雪花（eye = 從哪裡看、self = 自己，snap = 這一格直接跳過去、不淡）
 *   setLight(光線, 幾秒)      dawn / day / dusk / evening / night / wake（之後的部分要別的時段就在 LIGHTS 加一筆）
 *   puff(x, y)、flare(x, y)   鏟雪揚起的雪、添柴時竄起來的火星
 *
 * 繪圖量（V0.9.6 的教訓）：大的東西都畫一次存成離屏圖再貼；每一幀畫的只有看得到的門、火、光圈和一百多片雪。
 */
(function () {
  'use strict';
  var PA = window.PA, T = 16, S = PA.Sprites, mk = S.mk, ctxOf = S.ctxOf, rng = S.rng;
  var FLAKES = 130, PRINTS = 220;

  // ================================================================ 顏色
  var C = {
    out: '#14161f',
    snow: ['#8191ad', '#9dacc6', '#b5c3d8', '#c9d5e5', '#dae4f0', '#edf3f9'], slush: ['#848fa1', '#97a3b5'],
    road: ['#4b515e', '#565d6b', '#626a79', '#6d7585'], roadL: '#3c414d',
    slab: ['#565d6b', '#606877', '#6a7282'], slabL: '#434956', slabH: '#7b8394',
    walk: ['#505664', '#5b6270', '#666d7c'], walkL: '#3a3f4b',
    wood: ['#4c3627', '#573f2d', '#624733', '#6d503a'], woodL: '#35251b', stone: ['#474c56', '#51565f', '#5a5f69'], stoneL: '#363a43',
    dirt: ['#4c3f2d', '#574833', '#62523a'], straw: ['#9a7f46', '#b8995a', '#cfb375'],
    rock: ['#161a24', '#1f2531', '#2a313f', '#384152', '#495366'],
    face: ['#3b404c', '#464c59', '#525967'], faceL: '#282c36', cut: '#2a2e39', cutH: '#3c4250',
    tim: ['#3a281c', '#533a28', '#6e4e36', '#8a6444'], iron: ['#23262f', '#3a3f4b', '#555c6b', '#7d8698'], ice: '#cfe6f6', iceH: '#f2faff',
    gold: ['#7a5a24', '#b98d3c', '#e0b95e', '#f6dd96'], red: ['#5c1f24', '#7e2b30', '#9c3a3c'], cloth: ['#7c776c', '#a29c8e', '#c6c0b1', '#e2ddd0'], fur: '#5d5044', clay: '#a88a66', paper: ['#b7aa8a', '#d3c7a6', '#e8dfc4'],
    leaf: ['#1d2f2c', '#28413b', '#35544a'], wool: ['#3d4552', '#4c5665', '#5e6979'], blood: ['#4a0c14', '#6e121c']
  };
  function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  var RGB = {}; (function () { for (var k in C) RGB[k] = typeof C[k] === 'string' ? rgb(C[k]) : C[k].map(rgb); })();

  // ================================================================ 雜訊（一張固定的亂數表，內插）
  var LAT = 64, lat = new Float32Array(LAT * LAT);
  (function () { var r = rng(20130); for (var i = 0; i < lat.length; i++) lat[i] = r(); })();
  function vn(x, y) {
    var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, a, b, c, d;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    a = lat[(y0 & 63) * LAT + (x0 & 63)]; b = lat[(y0 & 63) * LAT + ((x0 + 1) & 63)]; c = lat[((y0 + 1) & 63) * LAT + (x0 & 63)]; d = lat[((y0 + 1) & 63) * LAT + ((x0 + 1) & 63)];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function h2(x, y) { return lat[((y * 7 + (x >> 6) * 13) & 63) * LAT + ((x * 5 + (y >> 6) * 11) & 63)]; }
  function dune(x, y) { return vn(x / 47, y / 41) * 1.1 + vn(x / 19 + 9, y / 15 + 3) * 0.42 + vn(x / 8 + 5, y / 6 + 7) * 0.13; }

  function crag(x, y) { return vn(x / 38, y / 27) * 1.25 + vn(x / 15 + 4, y / 11 + 8) * 0.42 + vn(x / 5, y / 4.4) * 0.09; }

  // ================================================================ 地面
  // 每一種地磚有多少雪（0～1）。室內不看雪
  var DEEP = { s: 1, ':': 0.06, '+': 0.04, w: 0.3, t: 0.2, o: 1, X: 1, '#': 0.52, '~': 0.8 };
  function indoor(c) { return c === '_' || c === 'c' || c === 'h'; }

  function terrain(map, stage) {
    var W = map.PW, H = map.PH, tw = map.W, th = map.H, cv = mk(W, H), g = ctxOf(cv), im = g.createImageData(W, H), d = im.data, x, y, tx, ty, c, o;
    var add = (stage - 1) * 0.34;                          // 階段越後面，路上積回來的雪越多
    var depth = new Float32Array(tw * th);
    for (ty = 0; ty < th; ty++) for (tx = 0; tx < tw; tx++) { c = map.tiles[ty][tx]; depth[ty * tw + tx] = indoor(c) ? 0.12 : Math.min(1, (DEEP[c] === undefined ? 1 : DEEP[c]) + (c === ':' || c === '+' || c === 'w' || c === 't' ? add : 0)); }
    function at(x, y) { return depth[Math.max(0, Math.min(th - 1, y)) * tw + Math.max(0, Math.min(tw - 1, x))]; }
    function deep(x, y) {                                   // 這個像素有多少雪：格子中間取值、四格內插，再加一點亂數，邊界就不會是直的
      var gx = x / T - 0.5, gy = y / T - 0.5, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
      var a = at(x0, y0), b = at(x0 + 1, y0), c2 = at(x0, y0 + 1), d2 = at(x0 + 1, y0 + 1);
      return a + (b - a) * fx + (c2 - a) * fy + (a - b - c2 + d2) * fx * fy + (vn(x / 9, y / 9) - 0.5) * 0.34 + (vn(x / 3.4 + 20, y / 3.4) - 0.5) * 0.16;
    }
    function put(p, k) { d[o] = p[0] * (k || 1); d[o + 1] = p[1] * (k || 1); d[o + 2] = p[2] * (k || 1); d[o + 3] = 255; }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      o = (y * W + x) * 4; tx = x >> 4; ty = y >> 4; c = map.tiles[ty][tx];
      var ix = x & 15, iy = y & 15, k, n, q;
      if (c === 'X') {                                      // 山壁：往左上的面積著雪
        n = crag(x, y); q = (n - crag(x - 4, y - 4)) * 3.2;
        if (q > 0.36 && n > 0.86) put(RGB.snow[q > 0.62 ? 3 : (q > 0.48 ? 2 : 1)]);
        else put(RGB.rock[Math.max(0, Math.min(4, Math.floor(1.7 + q * 2.6 + (n - 0.8) * 1.4 + (h2(x, y) - 0.5) * 0.3)))]);
        continue;
      }
      if (c === '_') {                                      // 木地板：橫的長板
        var row = Math.floor(y / 6), off = (row * 29 + (row & 1) * 17) % 46, seam = (x + off) % 46;
        if (y % 6 === 5 || seam === 0) put(RGB.woodL);
        else { k = Math.floor(h2(Math.floor((x + off) / 46) + row * 3, row) * 4) & 3; q = vn(x / 7 + row * 5, y * 1.3) > 0.7 ? 0.9 : 1; put(RGB.wood[k], y % 6 === 0 ? 1.12 * q : q); }
        continue;
      }
      if (c === 'c') {                                      // 石地板
        var cx = x % 12, cy = y % 12;
        if (cx === 0 || cy === 0) put(RGB.stoneL); else put(RGB.stone[Math.floor(h2(x / 12 | 0, y / 12 | 0) * 3) % 3], (cx === 1 || cy === 1) ? 1.12 : (h2(x, y) > 0.94 ? 0.86 : 1));
        continue;
      }
      if (c === 'h') { n = vn(x / 6, y / 5); put(RGB.dirt[n > 0.62 ? 2 : (n > 0.36 ? 1 : 0)], h2(x, y) > 0.9 ? 1.18 : 1); continue; }
      n = deep(x, y);
      var here = c === '~' ? 1 : n;
      if (here > 0.5) {                                     // 雪：看坡度分明暗
        q = (dune(x, y) - dune(x + 5, y + 5)) * 1.3;
        if (n < 0.98) q += (n - deep(x + 3, y + 3)) * -1.5;      // 路邊鏟出來的雪堤：靠路的那一面有影子
        k = 3 + Math.round(q * 4 + (h2(x, y) - 0.5) * 0.6);
        put(RGB.snow[Math.max(0, Math.min(5, k))]);
        if (h2(x + 3, y + 5) > 0.988 && k > 2) put(RGB.snow[5]);
        continue;
      }
      if (here > 0.4 && ((x + y) & 1)) { put(RGB.slush[h2(x, y) > 0.5 ? 1 : 0]); continue; }      // 邊緣：踩髒的雪
      if (c === '+' || c === 'o') {                         // 廣場的石板：兩種大小交錯
        var sy = y % 24, big = sy < 14, ry = big ? sy : sy - 14, rh = big ? 14 : 10, rw = big ? 22 : 16, sx = (x + (Math.floor(y / 24) * 9) + (big ? 0 : 5)) % rw;
        if (sx === 0 || ry === 0) put(vn(x / 5, y / 5) > 0.66 ? RGB.slush[1] : RGB.slabL);
        else { k = Math.floor(h2(Math.floor((x + (big ? 0 : 5)) / rw), Math.floor(y / 24) * 2 + (big ? 0 : 1)) * 3) % 3; put(sx === 1 || ry === 1 ? RGB.slabH : RGB.slab[k], h2(x, y) > 0.95 ? 0.88 : 1); }
        continue;
      }
      if (c === 'w' || c === '#') {                         // 牆頂、牆上走道：一格一塊的大石板
        if (ix === 0 || iy === 0) put(RGB.walkL); else put(RGB.walk[Math.floor(h2(tx, ty) * 3) % 3], ix === 1 || iy === 1 ? 1.14 : (h2(x, y) > 0.94 ? 0.88 : 1));
        continue;
      }
      if (c === 't') { q = x % 6; put(q === 0 ? RGB.walkL : RGB.walk[2], q === 1 ? 1.24 : 1 - q * 0.035); continue; }      // 石階：往東一階一階下去
      // 石子路：不規則的小石塊
      var r2 = Math.floor(y / 6), jx = x + ((r2 * 5) % 9) + Math.round(vn(r2 * 1.7, x / 21) * 3), px = jx % 9, py = y % 6;
      if (px === 0 || py === 0 || ((px === 1 || px === 8) && (py === 1 || py === 5))) put(RGB.roadL);
      else put(RGB.road[Math.floor(h2(Math.floor(jx / 9), r2) * 4) & 3], py === 1 ? 1.12 : (py === 5 ? 0.9 : 1));
    }
    g.putImageData(im, 0, 0);
    return cv;
  }

  // ================================================================ 小工具
  function B(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  // 有外框、上亮下暗的一塊：p = [暗, 中, 亮]
  function box(g, x, y, w, h, p, o) { x = Math.round(x); y = Math.round(y); B(g, o || C.out, x, y, w, h); B(g, p[1], x + 1, y + 1, w - 2, h - 2); B(g, p[2], x + 1, y + 1, w - 2, 1); B(g, p[0], x + 1, y + h - 2, w - 2, 1); }
  function disc(g, c, cx, cy, rx, ry) { ry = ry || rx; g.fillStyle = c; for (var y = -Math.ceil(ry); y <= Math.ceil(ry); y++) { var k = 1 - (y * y) / (ry * ry); if (k <= 0) continue; var w = Math.round(rx * Math.sqrt(k)); if (w > 0) g.fillRect(Math.round(cx) - w, Math.round(cy) + y, w * 2 + 1, 1); } }
  function shadow(g, x, y, w, h, d) { B(g, 'rgba(24,32,54,0.3)', x + (d || 2), y + (d || 2), w, h); }
  // 積在東西上面的雪：下緣高高低低
  function cap(g, x, y, w, h, seed) {
    x = Math.round(x); y = Math.round(y); var i, e;
    for (i = 0; i < w; i++) { e = h - 1 + Math.round(vn((x + i) / 4 + (seed || 0), y / 7) * 2.4 - 0.7); if (e < 1) e = 1; B(g, C.snow[4], x + i, y, 1, e); B(g, C.snow[2], x + i, y + e - 1, 1, 1); }
    B(g, C.snow[5], x + 1, y, w - 2, 1);
  }
  function icicles(g, x, y, w, seed) { for (var i = 1; i < w - 1; i++) { var v = h2(x + i + (seed || 0) * 17, y); if (v > 0.56) { var l = v > 0.9 ? 4 : (v > 0.75 ? 3 : 1); B(g, C.ice, x + i, y, 1, l); if (l > 2) B(g, C.iceH, x + i, y, 1, 1); if (l > 2) i++; } } }
  function stones(g, x, y, w, h, seed) {                     // 一片石牆面
    B(g, C.faceL, x, y, w, h);
    for (var r = 0; r * 4 < h; r++) for (var i = -((r & 1) * 5); i < w; i += 9) {
      var x0 = Math.max(0, i), x1 = Math.min(w, i + 8), hh = Math.min(3, h - r * 4); if (x1 <= x0) continue;
      var k = Math.floor(h2(x + i + (seed || 0), y + r * 4) * 3) % 3; B(g, C.face[k], x + x0, y + r * 4, x1 - x0, hh); if (hh > 1) B(g, C.face[Math.min(2, k + 1)], x + x0, y + r * 4, x1 - x0, 1);
    }
  }

  // ================================================================ 牆
  function walls(g, map) {
    var tx, ty, c, x, y;
    function at(x, y) { var r = map.tiles[y]; return r ? r[x] : 'X'; }
    function solid(c) { return c === '#' || c === 'X' || c === undefined; }
    function inRoof(x, y) { for (var i = 0; i < map.zones.length; i++) { var z = map.zones[i]; if (z.roof && x * T >= z.x && x * T < z.x + z.w && y * T >= z.y && y * T < z.y + z.h) return true; } return false; }
    // 影子先畫
    g.fillStyle = 'rgba(24,32,54,0.32)';
    for (ty = 0; ty < map.H; ty++) for (tx = 0; tx < map.W; tx++) if (at(tx, ty) === '#') {
      if (!solid(at(tx + 1, ty))) g.fillRect(tx * T + T, ty * T + 4, 5, T);
      if (!solid(at(tx, ty + 1))) g.fillRect(tx * T + 4, ty * T + T, T, 5);
    }
    for (ty = 0; ty < map.H; ty++) for (tx = 0; tx < map.W; tx++) {
      c = at(tx, ty); x = tx * T; y = ty * T;
      if (c === '#') {
        var face = !solid(at(tx, ty + 1)), roof = inRoof(tx, ty), top = face ? 8 : T, L = !solid(at(tx - 1, ty)), R = !solid(at(tx + 1, ty)), U = !solid(at(tx, ty - 1));
        if (roof) {                                          // 房子的牆：平常蓋在屋頂底下，進屋時看到的是切開的牆頂
          B(g, C.cut, x, y, T, top); if (U) B(g, C.cutH, x, y, T, 1); if (L) B(g, C.cutH, x, y, 1, top); if (R) B(g, C.out, x + T - 1, y, 1, top);
          for (var i = 0; i < 3; i++) { var a = h2(tx * 5 + i, ty * 3); B(g, C.cutH, x + 2 + Math.floor(a * 11), y + 2 + Math.floor(h2(i, tx + ty) * (top - 4)), 2, 1); }
        } else {                                             // 關隘的城牆：頂上厚厚一層雪，外緣有垛口
          if (U) { B(g, C.out, x, y, T, 1); } if (L) B(g, C.out, x, y, 1, top); if (R) B(g, C.out, x + T - 1, y, 1, top);
        }
        if (face) { if (!roof) B(g, C.snow[1], x, y + top - 1, T, 1); stones(g, x, y + top, T, T - top - 1, tx * 3); B(g, C.out, x, y + T - 1, T, 1); if (L) B(g, C.out, x, y + top, 1, T - top); if (R) B(g, C.out, x + T - 1, y + top, 1, T - top); if (!roof) icicles(g, x, y + top, T, ty); }
      } else if (c === '~') {                                // 走道內側的矮牆
        B(g, C.out, x + 3, y, 10, T); B(g, C.walk[1], x + 4, y, 8, T); B(g, C.walk[2], x + 4, y, 2, T); cap(g, x + 4, y, 8, T, 2);
        if (at(tx, ty - 1) !== '~') B(g, C.out, x + 3, y, 10, 1); if (at(tx, ty + 1) !== '~') { B(g, C.out, x + 3, y + T - 1, 10, 1); }
        B(g, 'rgba(24,32,54,0.28)', x + 13, y, 3, T);
      } else if (c === 'X') {                                // 山壁腳下的影子
        if (!solid(at(tx, ty + 1)) && at(tx, ty + 1) !== '~') B(g, 'rgba(10,14,26,0.4)', x, y + T, T, 3);
      }
    }
    // 垛口：西牆的外緣、北牆和南牆的外緣
    for (ty = 8; ty < 43; ty++) for (y = 0; y < T; y += 8) { x = 3 * T; if (((ty * 2 + (y >> 3)) & 1)) { B(g, C.out, x, ty * T + y, 7, 8); B(g, C.rock[2], x, ty * T + y + 1, 6, 6); } else B(g, C.snow[5], x + 1, ty * T + y, 5, 1); }
    for (tx = 3; tx < 67; tx++) if (tx < 27 || tx > 42) for (x = 0; x < T; x += 8) if (((tx * 2 + (x >> 3)) & 1)) { B(g, C.out, tx * T + x, 5 * T, 8, 6); B(g, C.rock[2], tx * T + x + 1, 5 * T, 6, 5); }
  }

  // ================================================================ 擺設（人的下面）
  function logEnd(g, x, y, r) { disc(g, C.out, x, y, r + 1); disc(g, C.tim[2], x, y, r); disc(g, C.straw[2], x, y, r - 1); B(g, C.tim[2], x, y, 1, 1); }
  function crate(g, o, snow) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); B(g, C.tim[1], o.x + 3, o.y + 2, 1, o.h - 4); B(g, C.tim[1], o.x + o.w - 4, o.y + 2, 1, o.h - 4); B(g, C.iron[2], o.x + 1, o.y + 1, 2, 2); B(g, C.iron[2], o.x + o.w - 3, o.y + 1, 2, 2); if (snow) cap(g, o.x + 1, o.y + 1, o.w - 2, 5 + (o.v & 1) * 2, o.x); }
  function barrel(g, o, snow) { var cx = o.x + o.w / 2, cy = o.y + o.h / 2; shadow(g, o.x + 1, o.y + 1, o.w, o.h); disc(g, C.out, cx, cy, 5.4); disc(g, C.tim[1], cx, cy, 4.6); disc(g, C.iron[1], cx, cy, 3.6); disc(g, C.tim[2], cx, cy, 3); B(g, C.tim[1], cx - 1, cy - 2, 1, 5); B(g, C.tim[1], cx + 1, cy - 2, 1, 5); if (snow) { disc(g, C.snow[3], cx, cy - 0.5, 3.8); disc(g, C.snow[5], cx - 1, cy - 1, 2); } }
  function flat(g, o, p, h) { shadow(g, o.x, o.y, o.w, o.h, 3); box(g, o.x, o.y, o.w, o.h, p); if (h) B(g, p[0], o.x + 1, o.y + o.h - 1 - h, o.w - 2, h); }
  function paper(g, x, y, w, h) { B(g, C.paper[0], x, y, w, h); B(g, C.paper[2], x, y, w - 1, h - 1); for (var i = 2; i < h - 1; i += 2) B(g, '#8f8468', x + 1, y + i, Math.max(1, w - 3 - (i % 3)), 1); }
  function bed(g, o) {
    var top = o.v < 10 || o.v === 20, big = o.v === 20, x = o.x, y = o.y, w = o.w, h = o.h, py = top ? y + 2 : y + h - 8, by = top ? y + 9 : y + 1, bh = h - 10, wl = o.v === 30 || o.v === 31 ? C.cloth : C.wool;
    shadow(g, x, y, w, h); box(g, x, y, w, h, [C.tim[0], C.tim[1], C.tim[2]]);
    B(g, C.cloth[1], x + 2, y + 2, w - 4, h - 4);
    B(g, C.cloth[0], x + 3, py, w - 6, 6); B(g, C.cloth[3], x + 3, py, w - 6, 5); B(g, C.cloth[2], x + 3, py + 3, w - 6, 2);
    B(g, wl[1], x + 2, by, w - 4, bh); B(g, wl[2], x + 2, top ? by : by + bh - 3, w - 4, 3); B(g, wl[0], x + 2, by + (bh >> 1), w - 4, 1); B(g, wl[0], x + (w >> 1), by + 4, 1, bh - 6);
    if (big) { B(g, C.fur, x + 2, by + bh - 7, w - 4, 6); B(g, C.tim[1], x + 2, by + bh - 7, w - 4, 1); }
  }
  var DRAW = {
    bell: function (g, o) { shadow(g, o.x, o.y + 1, o.w, o.h, 3); box(g, o.x, o.y, 5, o.h, [C.tim[0], C.tim[1], C.tim[2]]); box(g, o.x + o.w - 5, o.y, 5, o.h, [C.tim[0], C.tim[1], C.tim[2]]); B(g, C.tim[0], o.x + 5, o.y + 3, o.w - 10, 2); },
    fire: function (g, o) {
      var cx = o.x + o.w / 2, cy = o.y + o.h / 2, i, a; disc(g, 'rgba(20,16,20,0.5)', cx, cy + 1, 16, 11); disc(g, '#1b171b', cx, cy, 9, 6);
      for (i = 0; i < 12; i++) { a = i / 12 * 6.2832; var x = Math.round(cx + Math.cos(a) * 9) - 2, y = Math.round(cy + Math.sin(a) * 6.4) - 2; B(g, C.out, x, y, 5, 4); B(g, C.face[1 + (i & 1)], x + 1, y, 3, 3); B(g, C.road[3], x + 1, y, 3, 1); }
      B(g, C.tim[0], cx - 6, cy - 1, 12, 2); B(g, C.tim[1], cx - 4, cy - 3, 3, 7); B(g, C.tim[1], cx + 2, cy - 3, 3, 7);
    },
    wood: function (g, o) {
      shadow(g, o.x, o.y, o.w, o.h, 4); B(g, C.out, o.x - 1, o.y - 4, o.w + 2, o.h + 5); B(g, C.tim[0], o.x, o.y - 3, o.w, o.h + 3);
      for (var r = 0; r < 3; r++) for (var x = 3 + (r & 1) * 3; x < o.w - 1; x += 6) logEnd(g, o.x + x, o.y + o.h - 3 - r * 5, 2);
      cap(g, o.x, o.y - 3, o.w, 5, 4);
    },
    block: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); disc(g, C.out, o.x + 4, o.y + 4, 5.4, 4.6); disc(g, C.tim[2], o.x + 4, o.y + 4, 4.4, 3.6); disc(g, C.straw[1], o.x + 4, o.y + 3, 3.4, 2.4); B(g, C.tim[2], o.x + 3, o.y + 3, 3, 1); },
    bench: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); B(g, C.tim[1], o.x + 3, o.y + 2, 1, o.h - 4); },
    crate: function (g, o, out) { crate(g, o, out); }, barrel: function (g, o, out) { barrel(g, o, out); },
    board: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); B(g, C.out, o.x - 1, o.y - 9, o.w + 2, 14); B(g, C.tim[1], o.x, o.y - 8, o.w, 12); B(g, C.tim[2], o.x, o.y - 8, o.w, 1); paper(g, o.x + 2, o.y - 6, 5, 7); paper(g, o.x + 9, o.y - 5, 4, 5); paper(g, o.x + 14, o.y - 6, 5, 6); cap(g, o.x - 1, o.y - 11, o.w + 2, 3, 9); },
    dummy: function (g, o) { shadow(g, o.x - 3, o.y + 2, 14, 6); B(g, C.out, o.x - 5, o.y - 3, 18, 5); B(g, C.tim[2], o.x - 4, o.y - 2, 16, 3); disc(g, C.out, o.x + 4, o.y, 5.4); disc(g, C.straw[0], o.x + 4, o.y, 4.4); disc(g, C.straw[1], o.x + 3, o.y - 1, 3); B(g, C.red[1], o.x + 3, o.y - 1, 2, 2); B(g, C.straw[2], o.x + 1, o.y - 3, 1, 1); B(g, C.straw[2], o.x + 6, o.y + 2, 1, 1); },
    rack: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); B(g, C.out, o.x, o.y - 1, o.w, o.h + 1); B(g, C.tim[1], o.x + 1, o.y, o.w - 2, o.h - 1); for (var i = 0; i < 4; i++) { var x = o.x + 3 + i * 5; B(g, C.tim[3], x, o.y - 9, 1, 12); B(g, C.iron[3], x - 1, o.y - 12, 3, 3); B(g, '#e6edf6', x, o.y - 13, 1, 2); } },
    pine: function (g, o) { shadow(g, o.x - 6, o.y - 1, 22, 12, 4); disc(g, 'rgba(24,32,54,0.25)', o.x + 6, o.y + 6, 13, 9); disc(g, C.out, o.x + 4, o.y + 4, 4); disc(g, C.tim[1], o.x + 4, o.y + 4, 3); },
    desk: function (g, o) {
      flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 3);
      if (o.v === 1) { paper(g, o.x + 9, o.y + 2, 6, 7); paper(g, o.x + 13, o.y + 3, 6, 6); B(g, C.tim[0], o.x + 21, o.y + 2, 4, 5); B(g, C.cloth[3], o.x + 22, o.y + 3, 2, 3); B(g, '#1b1d2a', o.x + 5, o.y + 3, 3, 3); return; }
      B(g, C.paper[0], o.x + 8, o.y + 1, 24, 10); B(g, C.paper[1], o.x + 9, o.y + 2, 22, 8); B(g, '#8f7a52', o.x + 12, o.y + 4, 7, 1); B(g, '#8f7a52', o.x + 18, o.y + 5, 1, 4); B(g, '#6f7f8a', o.x + 21, o.y + 3, 7, 2); B(g, C.red[2], o.x + 24, o.y + 6, 2, 2); B(g, C.iron[2], o.x + 35, o.y + 3, 4, 4); B(g, C.gold[2], o.x + 3, o.y + 3, 3, 3);
    },
    chair: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[2]]); },
    shelf: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); box(g, o.x, o.y - 5, o.w, o.h + 5, [C.tim[0], C.tim[1], C.tim[2]]); for (var i = 0, x = o.x + 2; x < o.x + o.w - 3; i++) { var w = 2 + (i * 7 % 2), col = [C.red[1], C.wool[1], C.gold[0], C.leaf[2], C.cloth[1]][(i * 3 + o.v) % 5]; B(g, col, x, o.y - 3 + (i % 3 === 1 ? 1 : 0), w, 5); B(g, 'rgba(255,255,255,0.18)', x, o.y - 3, 1, 4); x += w + (i % 4 === 3 ? 2 : 0); } B(g, C.tim[0], o.x + 1, o.y + 3, o.w - 2, 1); },
    trunk: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[2]]); B(g, C.iron[2], o.x + 3, o.y + 1, 1, o.h - 2); B(g, C.iron[2], o.x + o.w - 4, o.y + 1, 1, o.h - 2); B(g, C.gold[1], o.x + (o.w >> 1) - 1, o.y + (o.h >> 1), 2, 2); },
    stove: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); box(g, o.x, o.y, o.w, o.h, [C.iron[0], C.iron[1], C.iron[2]]); disc(g, C.iron[0], o.x + o.w / 2, o.y + 5, 3.4); disc(g, C.iron[3], o.x + o.w / 2, o.y + 5, 2.4); disc(g, C.iron[1], o.x + o.w / 2, o.y + 5, 1.6); B(g, '#ff9a3c', o.x + 4, o.y + o.h - 3, o.w - 8, 2); B(g, '#ffd27a', o.x + 5, o.y + o.h - 3, o.w - 10, 1); },
    hearth: function (g, o) { stones(g, o.x - 3, o.y - 9, o.w + 6, o.h + 9, 3); B(g, C.out, o.x - 4, o.y - 10, o.w + 8, 1); B(g, C.out, o.x - 4, o.y - 9, 1, o.h + 9); B(g, C.out, o.x + o.w + 3, o.y - 9, 1, o.h + 9); B(g, C.tim[1], o.x - 4, o.y - 7, o.w + 8, 3); B(g, C.tim[2], o.x - 4, o.y - 7, o.w + 8, 1); B(g, '#120d10', o.x + 6, o.y - 3, o.w - 12, o.h + 2); B(g, C.face[0], o.x + 2, o.y + o.h - 1, o.w - 4, 3); B(g, C.tim[1], o.x + 11, o.y + 4, o.w - 22, 3); B(g, C.tim[0], o.x + 13, o.y + 2, 9, 2); B(g, C.gold[1], o.x + 4, o.y - 10, 2, 3); B(g, C.clay, o.x + o.w - 8, o.y - 10, 4, 3); },
    table: function (g, o) {
      flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 2); var i, x; for (i = 1; i < 6; i++) B(g, C.tim[1], o.x + i * 18, o.y + 1, 1, o.h - 3);
      for (i = 0; i < 6; i++) { x = o.x + 8 + i * 17 + (o.v * 5 % 7); if ((i * 3 + o.v) % 4 === 3) { B(g, C.tim[0], x, o.y + 4, 4, 3); B(g, C.straw[1], x, o.y + 3, 4, 2); } else { B(g, C.tim[0], x, o.y + 3, 5, 5); B(g, C.clay, x, o.y + 3, 4, 3); B(g, C.clay, x + 1, o.y + 2, 2, 5); B(g, '#8a5a34', x + 1, o.y + 3, 2, 2); } }
    },
    logs: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); B(g, C.out, o.x, o.y - 1, o.w, o.h + 1); for (var i = 0; i < 3; i++) logEnd(g, o.x + 4 + i * 6, o.y + 5, 2); logEnd(g, o.x + 7, o.y + 1, 2); logEnd(g, o.x + 13, o.y + 1, 2); },
    range: function (g, o) {
      stones(g, o.x - 2, o.y - 6, o.w + 4, o.h + 6, 7); B(g, C.out, o.x - 3, o.y - 7, o.w + 6, 1); B(g, C.out, o.x - 3, o.y - 6, 1, o.h + 6); B(g, C.out, o.x + o.w + 2, o.y - 6, 1, o.h + 6);
      for (var i = 0; i < 2; i++) { var cx = o.x + 14 + i * 24, cy = o.y + 1; disc(g, C.out, cx, cy, 8.6, 6.6); disc(g, C.iron[1], cx, cy, 7.6, 5.6); disc(g, C.iron[2], cx, cy - 1, 6.8, 4.8); disc(g, i ? '#9a6a3a' : '#8a5a34', cx, cy, 5.8, 3.8); B(g, '#c08a4e', cx - 3, cy - 1, 3, 1); B(g, '#c08a4e', cx + 1, cy + 1, 2, 1); B(g, '#120d10', cx - 5, o.y + o.h - 3, 10, 4); B(g, '#ff9a3c', cx - 4, o.y + o.h - 1, 8, 2); }
    },
    counter: function (g, o) {
      flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 2);
      if (o.v) { for (var i = 0; i < 3; i++) { disc(g, C.leaf[2], o.x + 5, o.y + 6 + i * 11, 2.6); disc(g, '#6f9a6a', o.x + 4, o.y + 5 + i * 11, 1.4); } B(g, C.iron[3], o.x + 3, o.y + 12, 5, 1); B(g, C.tim[0], o.x + 8, o.y + 12, 1, 1); return; }
      B(g, C.red[0], o.x + 3, o.y + 8, 9, 8); B(g, C.paper[2], o.x + 4, o.y + 9, 3, 6); B(g, C.paper[1], o.x + 8, o.y + 9, 3, 6); B(g, '#8f8468', o.x + 4, o.y + 10, 3, 1); B(g, '#8f8468', o.x + 8, o.y + 12, 3, 1);      // 攤開的帳本
      B(g, C.clay, o.x + 4, o.y + 20, 4, 3); B(g, '#1b1d2a', o.x + 10, o.y + 5, 2, 2);
    },
    sack: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); disc(g, C.out, o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2 + 0.6); disc(g, '#a08a62', o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 1, o.h / 2 - 0.4); disc(g, '#bba47a', o.x + o.w / 2 - 1, o.y + o.h / 2 - 1, o.w / 2 - 3, o.h / 2 - 2); B(g, '#7d6844', o.x + o.w - 6, o.y + 3, 1, o.h - 6); B(g, C.red[1], o.x + 4, o.y + (o.h >> 1), 3, 1); },
    bed: function (g, o) { bed(g, o); },
    drawer: function (g, o) { flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 0); for (var i = 0; i < 3; i++) { B(g, C.tim[0], o.x + o.w - 4, o.y + 2 + i * 6, 3, 5); B(g, C.gold[1], o.x + o.w - 2, o.y + 4 + i * 6, 1, 1); } B(g, C.cloth[3], o.x + 2, o.y + 4, 4, 5); B(g, C.red[2], o.x + 3, o.y + 6, 2, 1); B(g, '#8fb7a8', o.x + 3, o.y + 13, 2, 3); },
    medshelf: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[2]]); for (var i = 0; i < 9; i++) { var y = o.y + 2 + i * 4, col = ['#7fb0a4', '#c7a45a', '#a85a4e', '#b9c4d2', '#7a8fb8'][(i * 3) % 5]; B(g, col, o.x + 2, y, 2, 3); B(g, '#e8f1f4', o.x + 2, y, 1, 1); B(g, ['#c7a45a', '#b9c4d2', '#7fb0a4'][i % 3], o.x + 5, y, 2, 3); } },
    stall: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); B(g, C.out, o.x - 1, o.y, o.w + 2, o.h); B(g, C.tim[1], o.x, o.y + 1, o.w, o.h - 2); B(g, C.tim[2], o.x, o.y + 1, 1, o.h - 2); for (var y = 6; y < o.h; y += 12) B(g, C.tim[0], o.x, o.y + y, o.w, 1); },
    trough: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[2]]); B(g, '#26303c', o.x + 2, o.y + 2, o.w - 4, o.h - 4); B(g, C.snow[2], o.x + 3, o.y + 5, o.w - 6, 7); },
    hay: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); disc(g, C.out, o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2); disc(g, C.straw[0], o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 1, o.h / 2 - 1); var r = rng(77); for (var i = 0; i < 40; i++) { var a = r() * 6.28, k = Math.sqrt(r()) * 0.85; B(g, C.straw[1 + (i & 1)], o.x + o.w / 2 + Math.cos(a) * k * o.w / 2, o.y + o.h / 2 + Math.sin(a) * k * o.h / 2, 3, 1); } },
    well: function (g, o) { var cx = o.x + o.w / 2, cy = o.y + o.h / 2; shadow(g, o.x, o.y, o.w, o.h, 4); disc(g, C.out, cx, cy, 11.4, 9); disc(g, C.face[2], cx, cy, 10.4, 8); disc(g, C.snow[4], cx, cy - 0.6, 10, 7.2); disc(g, C.face[0], cx, cy, 7.4, 5.2); disc(g, '#0d1220', cx, cy + 0.6, 6.4, 4.2); B(g, C.tim[1], cx - 13, cy - 2, 26, 3); B(g, C.tim[3], cx - 13, cy - 2, 26, 1); B(g, C.straw[2], cx - 1, cy - 1, 1, 6); cap(g, cx - 13, cy - 4, 26, 2, 3); },
    sled: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); for (var i = 0; i < 2; i++) { B(g, C.out, o.x, o.y + 1 + i * 10, o.w, 3); B(g, C.tim[3], o.x + 1, o.y + 2 + i * 10, o.w - 2, 1); } for (i = 0; i < 6; i++) { B(g, C.out, o.x + 5 + i * 5, o.y, 4, o.h); B(g, C.tim[2], o.x + 6 + i * 5, o.y + 1, 2, o.h - 2); } cap(g, o.x + 8, o.y + 3, 20, 7, 6); },
    cart: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 4); B(g, C.out, o.x - 3, o.y + 5, 4, 9); B(g, C.out, o.x + o.w - 1, o.y + 5, 4, 9); B(g, C.tim[0], o.x - 2, o.y + 6, 2, 7); B(g, C.tim[0], o.x + o.w, o.y + 6, 2, 7); box(g, o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); for (var i = 4; i < o.w - 2; i += 4) B(g, C.tim[1], o.x + i, o.y + 1, 1, o.h - 2); cap(g, o.x + 2, o.y + 2, o.w - 4, 16, 8); B(g, C.tim[2], o.x + 4, o.y + o.h, 2, 8); B(g, C.tim[2], o.x + o.w - 6, o.y + o.h, 2, 8); }
  };
  var DECO = {
    axe: function (g, o) { B(g, C.tim[3], o.x + 2, o.y + 1, 1, 7); B(g, C.iron[3], o.x, o.y, 4, 3); B(g, '#e6edf6', o.x, o.y, 1, 3); },
    chips: function (g, o) { var r = rng(5); for (var i = 0; i < 26; i++) B(g, i % 3 ? C.straw[2] : C.tim[3], o.x + r() * o.w, o.y + r() * o.h, 1 + (i & 1), 1); },
    shovel: function (g, o) { B(g, C.tim[3], o.x + 2, o.y, 1, 8); B(g, C.iron[2], o.x, o.y + 7, 5, 5); B(g, C.iron[3], o.x, o.y + 7, 5, 1); },
    rug: function (g, o) {
      var p = o.v === 1 ? ['#3b4a43', '#4d6057', '#8a8a62'] : (o.v === 2 ? ['#4a3a30', '#5d4a3b', '#8c7452'] : [C.red[0], C.red[1], C.gold[1]]), x = o.x, y = o.y, w = o.w, h = o.h, i;
      B(g, p[0], x, y, w, h); B(g, p[1], x + 1, y + 1, w - 2, h - 2); B(g, p[2], x + 3, y + 3, w - 6, 1); B(g, p[2], x + 3, y + h - 4, w - 6, 1); B(g, p[2], x + 3, y + 3, 1, h - 6); B(g, p[2], x + w - 4, y + 3, 1, h - 6);
      for (i = 8; i < (w > h ? w : h) - 8; i += 8) { if (w > h) { B(g, p[2], x + i, y + (h >> 1), 3, 1); B(g, p[2], x + i + 1, y + (h >> 1) - 1, 1, 3); } else { B(g, p[2], x + (w >> 1), y + i, 1, 3); B(g, p[2], x + (w >> 1) - 1, y + i + 1, 3, 1); } }
      for (i = 0; i < h; i += 2) { B(g, p[2], x - 1, y + i, 1, 1); B(g, p[2], x + w, y + i, 1, 1); }
    },
    banner: function (g, o) { B(g, C.out, o.x - 1, o.y - 1, o.w + 2, o.h + 1); B(g, '#27365a', o.x, o.y, o.w, o.h - 2); B(g, '#34476f', o.x, o.y, 2, o.h - 2); B(g, C.cloth[3], o.x + 5, o.y + 2, 4, 1); B(g, C.cloth[3], o.x + 4, o.y + 3, 6, 3); B(g, C.cloth[3], o.x + 6, o.y + 6, 2, 2); for (var i = 0; i < o.w; i += 4) B(g, '#27365a', o.x + i, o.y + o.h - 2, 2, 2); },
    benchH: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 2); B(g, C.out, o.x, o.y, o.w, o.h); B(g, C.tim[2], o.x + 1, o.y + 1, o.w - 2, o.h - 2); B(g, C.tim[3], o.x + 1, o.y + 1, o.w - 2, 1); for (var i = 26; i < o.w; i += 26) B(g, C.tim[0], o.x + i, o.y + 1, 1, o.h - 2); },
    hang: function (g, o) { var i, x = o.x, y = o.y; if (o.v) { x -= 12; y -= 2; } B(g, C.iron[1], x, y, 24, 1); for (i = 0; i < 5; i++) { var k = x + 2 + i * 5; if (i % 2) { B(g, C.iron[2], k, y + 1, 3, 3); B(g, C.iron[3], k, y + 1, 3, 1); } else { B(g, C.leaf[2], k, y + 1, 2, 4); B(g, '#8a9a52', k, y + 1, 1, 2); } } },
    curtain: function (g, o) { B(g, C.out, o.x - 1, o.y - 1, o.w + 2, o.h + 2); B(g, C.cloth[2], o.x, o.y, o.w, o.h); for (var i = 0; i < o.h; i += 4) B(g, C.cloth[1], o.x, o.y + i, o.w, 1); },
    straw: function (g, o) { var r = rng(31); for (var i = 0; i < 90; i++) B(g, C.straw[i % 3], o.x + r() * o.w, o.y + r() * o.h, 2 + (i & 1), 1); },
    ropes: function (g, o) { for (var i = 0; i < 2; i++) { disc(g, C.tim[0], o.x + 4 + i * 6, o.y + 4, 4, 3); disc(g, C.straw[1], o.x + 4 + i * 6, o.y + 4, 3.2, 2.3); disc(g, C.tim[0], o.x + 4 + i * 6, o.y + 4, 1.6, 1); } }
  };
  function isOut(map, o) { var c = map.tiles[Math.floor((o.y + o.h / 2) / T)][Math.floor((o.x + o.w / 2) / T)]; return !indoor(c); }

  // 燈的本體（火焰是動的，在 ground 畫）
  function lampBody(g, l) {
    var x = Math.round(l.x), y = Math.round(l.y);
    if (l.kind === 'torch') { B(g, C.out, x - 2, y - 1, 5, 6); B(g, C.iron[2], x - 1, y, 3, 2); B(g, C.tim[2], x, y + 2, 1, 3); }
    else if (l.kind === 'post') { shadow(g, x - 2, y - 2, 6, 6); B(g, C.out, x - 3, y - 3, 7, 7); B(g, C.iron[1], x - 2, y - 2, 5, 5); B(g, C.iron[3], x - 2, y - 2, 5, 1); }
    else if (l.kind === 'brazier') { shadow(g, x - 4, y - 3, 9, 8); disc(g, C.out, x, y, 5.4); disc(g, C.iron[1], x, y, 4.4); disc(g, '#1b1216', x, y, 3.2); }
    else if (l.kind === 'candle') { B(g, C.gold[0], x - 2, y + 1, 5, 2); B(g, C.cloth[3], x - 1, y - 1, 2, 3); }
  }

  // ================================================================ 門、雪堆：關著和開著各一張
  // 一堆雪：橢圓的小丘，看坡度分明暗
  function mound(w, h, seed) {
    var cv = mk(w + 8, h + 8), g = ctxOf(cv), im = g.createImageData(w + 8, h + 8), d = im.data, x, y, cx = w / 2 + 2, cy = h / 2 + 2;
    function hgt(x, y) { var a = (x - cx) / (w / 2 + 1), b = (y - cy) / (h / 2 + 1), k = 1 - Math.sqrt(a * a + b * b) + (vn(x / 6 + seed * 9, y / 5) - 0.5) * 0.46; return k; }
    for (y = 0; y < h + 8; y++) for (x = 0; x < w + 8; x++) {
      var k = hgt(x, y), o = (y * (w + 8) + x) * 4, c;
      if (k > 0) { var q = (k - hgt(x - 2, y - 2)) * 3.4; c = RGB.snow[Math.max(1, Math.min(5, 3 + Math.round(q * 2.4 + (k > 0.5 ? 0.6 : 0))))]; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; } else if (hgt(x - 3, y - 3) > 0) { d[o] = 24; d[o + 1] = 32; d[o + 2] = 54; d[o + 3] = 90; }
    }
    g.putImageData(im, 0, 0);
    return { img: cv, dx: -2, dy: -2 };
  }
  function sweepings(w, h, seed) {                          // 鏟掉之後：地上剩一點碎雪
    var cv = mk(w + 8, h + 8), g = ctxOf(cv), r = rng(seed * 31 + 7), i;
    for (i = 0; i < 26; i++) { var a = r() * 6.28, k = 0.5 + r() * 0.5; B(g, i % 3 ? C.snow[3] : C.slush[1], w / 2 + 2 + Math.cos(a) * k * w * 0.52, h / 2 + 2 + Math.sin(a) * k * h * 0.52, 1 + (i % 3), 1); }
    return { img: cv, dx: -2, dy: -2 };
  }
  function planks(g, x, y, w, h, vertical) {
    B(g, C.out, x, y, w, h); B(g, C.tim[1], x + 1, y + 1, w - 2, h - 2);
    if (vertical) { for (var i = 1; i < w - 1; i += 4) { B(g, C.tim[2], x + i, y + 1, 3, h - 2); B(g, C.tim[3], x + i, y + 1, 1, h - 2); } } else for (i = 1; i < h - 1; i += 4) { B(g, C.tim[2], x + 1, y + i, w - 2, 3); B(g, C.tim[3], x + 1, y + i, w - 2, 1); }
  }
  function doorArt(map, d) {
    var up = false, left = false, z = null, i, cv, g;
    for (i = 0; i < map.zones.length; i++) if (map.zones[i].doors.indexOf(d.id) >= 0) z = map.zones[i];
    if (z) { up = d.y + d.h / 2 > z.y + z.h / 2; left = d.x + d.w / 2 > z.x + z.w / 2; }      // 房間在門的哪一邊：門往裡面開
    if (d.type === 'pile') return { shut: mound(d.w, d.h, d.v + 1), open: sweepings(d.w, d.h, d.v + 1) };
    if (d.type === 'drift') return { shut: mound(d.w, d.h, 9), open: sweepings(d.w, d.h, 9) };
    if (d.type === 'gate') {                                // 關隘的大門：兩扇包鐵的厚木門，門下積著雪
      cv = mk(d.w + 12, 40); g = ctxOf(cv);
      B(g, C.out, 0, 2, d.w + 12, 9); B(g, C.tim[1], 1, 3, d.w + 10, 7); B(g, C.tim[3], 1, 3, d.w + 10, 1); cap(g, 0, 0, d.w + 12, 6, 5);
      planks(g, 6, 11, d.w / 2, 24, true); planks(g, 6 + d.w / 2, 11, d.w / 2, 24, true);
      for (i = 0; i < 2; i++) { B(g, C.iron[0], 6, 15 + i * 11, d.w, 3); B(g, C.iron[2], 6, 15 + i * 11, d.w, 1); for (var k = 0; k < 9; k++) B(g, C.iron[3], 9 + k * 7, 16 + i * 11, 1, 1); }
      B(g, C.gold[1], 6 + d.w / 2 - 5, 21, 3, 4); B(g, C.gold[1], 6 + d.w / 2 + 3, 21, 3, 4); B(g, C.out, 6 + d.w / 2 - 4, 22, 1, 2); B(g, C.out, 6 + d.w / 2 + 4, 22, 1, 2);
      icicles(g, 2, 11, d.w + 8, 4); for (i = 0; i < d.w; i++) { k = 1 + Math.round(vn(i / 7, 3) * 5); B(g, C.snow[4], 6 + i, 36 - k, 1, k + 1); B(g, C.snow[2], 6 + i, 36, 1, 1); }
      return { shut: { img: cv, dx: -6, dy: -14 }, open: null };
    }
    var shut, open;
    if (d.type === 'doorV') {                               // 開在左右牆上的門
      cv = mk(d.w + 2, d.h); g = ctxOf(cv); planks(g, 1, 0, d.w, d.h >> 1, false); planks(g, 1, d.h >> 1, d.w, d.h - (d.h >> 1), false); B(g, C.iron[2], 3, 3, 1, d.h - 6); B(g, C.gold[1], left ? 3 : d.w - 3, (d.h >> 1) - 4, 2, 2); B(g, C.gold[1], left ? 3 : d.w - 3, (d.h >> 1) + 2, 2, 2);
      shut = { img: cv, dx: -1, dy: 0 };
      cv = mk(18, d.h); g = ctxOf(cv); planks(g, 0, 0, 17, 4, false); planks(g, 0, d.h - 4, 17, 4, false); B(g, C.iron[2], 3, 1, 1, 2); B(g, C.iron[2], 12, 1, 1, 2); B(g, C.iron[2], 3, d.h - 3, 1, 2); B(g, C.iron[2], 12, d.h - 3, 1, 2);
      open = { img: cv, dx: left ? -12 : 2, dy: 0 };
    } else {
      cv = mk(d.w, 14); g = ctxOf(cv); planks(g, 0, 0, d.w >> 1, 14, true); planks(g, d.w >> 1, 0, d.w - (d.w >> 1), 14, true); B(g, C.iron[1], 0, 3, d.w, 2); B(g, C.iron[3], 0, 3, d.w, 1); B(g, C.iron[1], 0, 10, d.w, 1); B(g, C.gold[1], (d.w >> 1) - 4, 6, 2, 2); B(g, C.gold[1], (d.w >> 1) + 2, 6, 2, 2);
      shut = { img: cv, dx: 0, dy: -4 };
      cv = mk(d.w, 18); g = ctxOf(cv); planks(g, 0, 0, 4, 17, true); planks(g, d.w - 4, 0, 4, 17, true);
      open = { img: cv, dx: 0, dy: up ? -12 : 2 };
    }
    return { shut: shut, open: open };
  }

  // ================================================================ 屋頂：蓋在人上面，走進去才淡掉
  var CHIMNEY = { mess: [54, 11.4], kitchen: [64, 11.3], dorm: [24, 37.2], cmd: [18.9, 13.6] };
  // 屋頂蓋到哪裡：和隔壁共用的牆各蓋一半；南邊看得到牆面的留 8 px
  function roofRect(map, z) {
    var x0 = z.x - 2, y0 = z.y - 2, x1 = z.x + z.w + 2, y1 = z.y + z.h, i, o;
    for (i = 0; i < map.zones.length; i++) {
      o = map.zones[i]; if (o === z || !o.roof) continue;
      var ov = Math.min(z.y + z.h, o.y + o.h) - Math.max(z.y, o.y), oh = Math.min(z.x + z.w, o.x + o.w) - Math.max(z.x, o.x);
      if (ov > T && o.x === z.x + z.w - T) x1 = z.x + z.w - 8; if (ov > T && z.x === o.x + o.w - T) x0 = z.x + 8;
      if (oh > T && o.y === z.y + z.h - T) y1 = z.y + z.h - 8; if (oh > T && z.y === o.y + o.h - T) y0 = z.y + 8;
    }
    if (y1 === z.y + z.h) { var ty = (z.y + z.h) / T, below = map.tiles[ty] ? map.tiles[ty][Math.floor((z.x + z.w / 2) / T)] : 'X'; if (below !== '#' && below !== 'X') y1 -= 9; }
    return [x0, y0, x1, y1];
  }
  // 屋頂打開時，屋裡的光照到哪裡：到自己的牆為止，和隔壁共用的牆只算自己這一半（另一半蓋著隔壁的屋頂）
  function litRect(map, z) {
    var q = roofRect(map, z), x0 = Math.max(z.x, q[0]), y0 = Math.max(z.y, q[1]), x1 = Math.min(z.x + z.w, q[2]), y1 = q[3] === z.y + z.h - 8 ? q[3] : z.y + z.h;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function roofArt(map, z) {
    var q = roofRect(map, z), w = q[2] - q[0], h = q[3] - q[1], cv = mk(w, h + 6), g = ctxOf(cv), im = g.createImageData(w, h + 6), d = im.data, x, y, i, wide = w >= h, ch = CHIMNEY[z.id], eave = q[3] !== z.y + z.h;
    var mid = (wide ? h : w) / 2;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var o = (y * w + x) * 4, p = wide ? y : x, far = Math.abs(p - mid) / mid, wx = x + q[0], wy = y + q[1], c, k;
      var bare = ch ? Math.hypot(wx - ch[0] * T, (wy - ch[1] * T) * 1.15) - 17 - vn(wx / 5, wy / 5) * 9 : 99;      // 煙囪旁邊的雪化掉了，露出木瓦
      if (far > 0.8) bare = Math.min(bare, (0.74 - vn(wx / 17 + 3, wy / 17) + (1 - far) * 1.5) * 40);
      if (bare < 0) {
        var row = Math.floor(p / 5), t = p % 5, s0 = ((wide ? x : y) + (row & 1) * 4) % 8;
        c = t === 0 || s0 === 0 ? RGB.tim[0] : RGB.tim[(h2((wide ? x : y) >> 3, row) > 0.5 ? 1 : 2)]; k = p < mid ? 1 : 0.8;
      } else {
        k = 3.4 - (p < mid ? 0 : 1.05) + (dune(wx * 1.1, wy * 1.1) - dune(wx * 1.1 + 5, wy * 1.1 + 5)) * 4.6 + (h2(wx, wy) - 0.5) * 0.6;
        if (Math.abs(p - mid) < 1) k = 4.6; else if (p - mid > 0 && p - mid < 3) k -= 0.8;
        if (bare < 2) k -= 1.4;
        c = RGB.snow[Math.max(0, Math.min(5, Math.round(k)))]; k = 1;
      }
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { c = RGB.out; k = 1; } else if (x === 1 || y === 1) { c = RGB.snow[5]; k = 1; } else if (y >= h - 3 || x >= w - 3) { c = RGB.snow[1]; k = 1; }
      d[o] = c[0] * k; d[o + 1] = c[1] * k; d[o + 2] = c[2] * k; d[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    if (eave) icicles(g, 0, h, w, z.x);
    // 門口留一個缺口：看得到門、看得到走進去的人
    for (i = 0; i < z.doors.length; i++) {
      var dr = map.door(z.doors[i]); if (!dr) continue;
      var nx = dr.x - q[0], ny = dr.y - q[1];
      if (dr.type === 'doorV') { if (dr.x < z.x + z.w / 2) { g.clearRect(0, ny - 1, 13, dr.h + 2); B(g, C.out, 13, ny - 2, 1, dr.h + 4); B(g, C.out, 0, ny - 2, 14, 1); B(g, C.out, 0, ny + dr.h + 1, 14, 1); } } else if (ny < h / 2) { g.clearRect(nx - 1, 0, dr.w + 2, 16); B(g, C.out, nx - 2, 16, dr.w + 4, 1); B(g, C.out, nx - 2, 0, 1, 17); B(g, C.out, nx + dr.w + 1, 0, 1, 17); }
    }
    if (ch) { x = Math.round(ch[0] * T - q[0]); y = Math.round(ch[1] * T - q[1]); B(g, 'rgba(24,32,54,0.35)', x - 4, y - 2, 17, 14); B(g, C.out, x - 8, y - 9, 16, 17); stones(g, x - 7, y - 1, 14, 8, 2); B(g, C.face[2], x - 7, y - 8, 14, 7); B(g, C.snow[5], x - 7, y - 8, 14, 2); B(g, C.snow[4], x - 7, y - 6, 2, 4); B(g, '#0c0d14', x - 4, y - 6, 8, 4); }
    return { img: cv, x: q[0], y: q[1], w: w, h: h, eave: eave };
  }

  // ================================================================ 蓋在人上面的高東西：樹梢、鐘架
  function pineArt(v) {
    var R = 15, cv = mk(R * 2 + 2, R * 2 + 2), g = ctxOf(cv), im = g.createImageData(R * 2 + 2, R * 2 + 2), d = im.data, x, y;
    for (y = 0; y < R * 2 + 2; y++) for (x = 0; x < R * 2 + 2; x++) {
      var dx = x - R, dy = y - R, a = Math.atan2(dy, dx), r = Math.hypot(dx, dy), best = -1, k, o = (y * (R * 2 + 2) + x) * 4, c;
      for (k = 0; k < 4; k++) { var rr = (R - 1 - k * 3.6) * (0.82 + 0.18 * Math.cos((a + k * 0.7 + v) * (9 - k))); if (r < rr) best = k + (rr - r < 1.4 ? 0.5 : 0); }
      if (best < 0) continue;
      var lit = (-dx - dy) / R + (vn(x / 3 + v * 7, y / 3) - 0.5) * 1.1;
      c = best % 1 ? RGB.leaf[0] : (lit > 0.42 ? RGB.snow[lit > 0.95 ? 5 : 4] : (lit > 0.12 ? RGB.snow[2] : RGB.leaf[lit > -0.4 ? 2 : 1]));
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { img: cv, dx: -R, dy: -R };
  }
  function bellArt(o) {
    var cv = mk(o.w + 8, 30), g = ctxOf(cv), i;
    B(g, C.out, 4, 8, 5, 20); B(g, C.tim[1], 5, 8, 3, 19); B(g, C.tim[2], 5, 8, 1, 19); B(g, C.out, o.w - 1, 8, 5, 20); B(g, C.tim[1], o.w, 8, 3, 19); B(g, C.tim[2], o.w, 8, 1, 19);
    B(g, C.out, 0, 3, o.w + 8, 7); B(g, C.tim[2], 1, 4, o.w + 6, 5); B(g, C.tim[3], 1, 4, o.w + 6, 1); cap(g, 0, 0, o.w + 8, 5, 3);
    var rows = [3, 4, 4, 5, 5, 5, 6, 7], cx = (o.w + 8) >> 1;
    for (i = 0; i < rows.length; i++) { B(g, C.out, cx - rows[i] - 1, 10 + i, rows[i] * 2 + 2, 1); B(g, C.gold[1], cx - rows[i], 10 + i, rows[i] * 2, 1); B(g, C.gold[2], cx - rows[i] + 1, 10 + i, 2, 1); B(g, C.gold[0], cx + rows[i] - 2, 10 + i, 2, 1); }
    B(g, C.out, cx - 8, 18, 16, 1); B(g, C.gold[3], cx - 3, 11, 1, 4); B(g, C.iron[0], cx - 1, 19, 2, 3);
    return { img: cv, dx: -4, dy: -18 };
  }
  function topsOf(map) {
    var out = [], pines = [pineArt(0), pineArt(1), pineArt(2)], i, o, p;
    for (i = 0; i < map.objects.length; i++) {
      o = map.objects[i];
      if (o.type === 'pine') { p = pines[o.v % 3]; out.push({ img: p.img, x: Math.round(o.x + o.w / 2) + p.dx, y: Math.round(o.y + o.h / 2) + p.dy - 4 }); }
      else if (o.type === 'bell') { p = bellArt(o); out.push({ img: p.img, x: o.x + p.dx, y: o.y + p.dy }); }
    }
    return out;
  }

  // ================================================================ 火焰、光圈、煙、霧
  function flameStrip(w, h, n, seed) {
    var cv = mk(w * n, h), g = ctxOf(cv), i, x, y, pal = ['#a83218', '#e8622a', '#ffab3e', '#ffe08a', '#fff8dc'];
    for (i = 0; i < n; i++) for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var up = 1 - y / h, dx = Math.abs((x + 0.5) / w - 0.5 - (vn(i * 3.1 + seed, y / 3) - 0.5) * 0.4 * up) * 2, k = (1 - up * 0.92) - dx + (vn(x / 1.9 + i * 5 + seed, y / 2.4 + i * 2.3) - 0.5) * 0.62;
      if (k > 0.04) { g.fillStyle = pal[Math.min(4, Math.floor(k * 5.2 + (1 - up) * 0.6))]; g.fillRect(i * w + x, y, 1, 1); }
    }
    return { img: cv, w: w, h: h, n: n };
  }
  var glows = {};
  function glow(r, tint) {                                   // 一圈光：一階一階往外變淡
    var k = r + tint, o = glows[k]; if (o) return o;
    var cv = mk(r * 2, r * 2), g = ctxOf(cv), im = g.createImageData(r * 2, r * 2), d = im.data, c = rgb(tint), x, y;
    for (y = 0; y < r * 2; y++) for (x = 0; x < r * 2; x++) {
      var q = 1 - Math.hypot(x + 0.5 - r, y + 0.5 - r) / r, i = (y * r * 2 + x) * 4; if (q <= 0) continue;
      q = Math.min(1, Math.pow(q, 1.15) * 1.12); q = Math.floor(q * 13 + (((x + y) & 1) ? 0.62 : 0.2)) / 13; if (q <= 0) continue;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.min(255, q * 255);
    }
    g.putImageData(im, 0, 0);
    return (glows[k] = cv);
  }
  function puffArt(r, c) { var cv = mk(r * 2 + 2, r * 2 + 2), g = ctxOf(cv); disc(g, c, r, r, r); return cv; }
  function fogArt() {
    var W = 256, H = 112, cv = mk(W, H), g = ctxOf(cv), im = g.createImageData(W, H), d = im.data, x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var a = x / W, n0 = vn(x / 30, y / 17) * 0.7 + vn(x / 12, y / 9) * 0.3, n1 = vn((x - W) / 30, y / 17) * 0.7 + vn((x - W) / 12, y / 9) * 0.3, n = n0 * (1 - a) + n1 * a, v = Math.min(1, 0.45 + (n - 0.3) * 1.9), i = (y * W + x) * 4;
      if (v <= 0) continue; v = Math.floor(v * 7 + (((x + y) & 1) ? 0.6 : 0.2)) / 7;
      d[i] = 206; d[i + 1] = 217; d[i + 2] = 233; d[i + 3] = 235 * v;
    }
    g.putImageData(im, 0, 0); return cv;
  }

  function fogMask() {                                      // 霧只留在山口：中間濃，往兩邊的山壁和往城門淡掉
    var W = 28 * T, H = 112, cv = mk(W, H), g = ctxOf(cv), im = g.createImageData(W, H), d = im.data, x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var a = Math.min(1, x / 88) * Math.min(1, (W - x) / 88), b = y < 44 ? 1 : Math.max(0, 1 - (y - 44) / 46), k = Math.max(0, Math.min(1, a * b + (vn(x / 21, y / 16) - 0.5) * 0.5 * (a * b < 0.98 ? 1 : 0)));
      d[(y * W + x) * 4 + 3] = Math.floor(k * 9 + (((x + y) & 1) ? 0.6 : 0.2)) / 9 * 255;
    }
    g.putImageData(im, 0, 0); return cv;
  }

  // ================================================================ 光線
  // out 屋外、in 屋內（屋頂打開、看得到裡面的時候）的底色；lamp 燈有多亮；snow 雪下多大；glow 火光疊多少
  var LIGHTS = {
    dawn: { out: [166, 170, 208], inn: [122, 112, 124], lamp: 0.75, glow: 0.5, snow: 0.8 },
    day: { out: [238, 242, 252], inn: [178, 166, 158], lamp: 0.42, glow: 0.25, snow: 0.75 },
    dusk: { out: [226, 182, 172], inn: [142, 122, 120], lamp: 0.8, glow: 0.5, snow: 0.8 },
    evening: { out: [82, 94, 136], inn: [104, 90, 98], lamp: 1, glow: 0.8, snow: 1 },
    night: { out: [62, 73, 114], inn: [66, 68, 98], lamp: 1, glow: 0.75, snow: 1 },
    wake: { out: [58, 68, 106], inn: [118, 122, 152], lamp: 1, glow: 0.8, snow: 1 }
  };
  var TINT = { fire: '#ffc07a', torch: '#ffc384', post: '#ffcd92', brazier: '#ffbb76', hearth: '#ffbf7c', candle: '#ffd19a', stove: '#ffb06a' };
  var light = null, want = LIGHTS.day, lerpT = 0;
  function mixLight(k) { var i, key; for (key in want) { if (typeof want[key] === 'number') light[key] += (want[key] - light[key]) * k; else for (i = 0; i < 3; i++) light[key][i] += (want[key][i] - light[key][i]) * k; } }
  function setLight(id, sec) {
    want = LIGHTS[id] || LIGHTS.day; lerpT = sec || 0;
    if (!light || !lerpT) light = { out: want.out.slice(), inn: want.inn.slice(), lamp: want.lamp, glow: want.glow, snow: want.snow };
  }

  // ================================================================ 每一張地圖準備一次的東西
  var layers = {}, stage = 1, set = null;
  // 房子南面牆上的窗 [x, y（牆的那一排）, 哪一間]：屋裡有燈就是亮的
  var WINDOWS = [[12.3, 17, 'cmd'], [18.9, 17, 'cmd'], [49.8, 22, 'mess'], [53.2, 22, 'mess'], [57.6, 22, 'mess'], [62.6, 22, 'store']];
  function windows(g, st) {
    for (var i = 0; i < WINDOWS.length; i++) { var w = WINDOWS[i], x = Math.round(w[0] * T), y = w[1] * T + 8, on = w[2] === 'store' ? 0 : (w[2] === 'cmd' ? st <= 3 : st <= 2); B(g, C.out, x - 1, y, 10, 7); B(g, on ? '#ffcf7a' : '#1b2230', x, y + 1, 8, 5); if (on) B(g, '#fff0bf', x + 1, y + 2, 3, 2); else B(g, '#33405a', x + 1, y + 1, 2, 1); B(g, C.tim[1], x + 4, y + 1, 1, 5); B(g, C.snow[4], x - 1, y + 6, 10, 1); }
  }
  function build(map, st) {
    var cv = terrain(map, st), g = ctxOf(cv), i, o;
    walls(g, map); windows(g, st);
    for (i = 0; i < map.decos.length; i++) { o = map.decos[i]; if (DECO[o.type]) DECO[o.type](g, o); }
    for (i = 0; i < map.objects.length; i++) { o = map.objects[i]; if (DRAW[o.type]) DRAW[o.type](g, o, isOut(map, o)); }
    for (i = 0; i < map.lamps.length; i++) lampBody(g, map.lamps[i]);
    return cv;
  }
  function prepare(map) {
    if (set && set.map === map) return set;
    var i, z;
    set = { map: map, doors: [], roofs: [], lamps: [], tops: topsOf(map), fog: fogArt(), mask: fogMask(), smoke: [puffArt(3, '#8d97a8'), puffArt(5, '#8d97a8'), puffArt(7, '#8d97a8')], prints: [], pn: 0, flakes: [], bits: [], lm: null, gait: {} };
    set.flame = { fire: flameStrip(20, 24, 6, 1), torch: flameStrip(5, 8, 5, 2), post: flameStrip(3, 5, 5, 6), brazier: flameStrip(9, 11, 5, 3), hearth: flameStrip(26, 9, 6, 4), candle: flameStrip(3, 5, 4, 5), stove: flameStrip(6, 3, 4, 7) };
    for (i = 0; i < map.doors.length; i++) set.doors.push({ d: map.doors[i], art: doorArt(map, map.doors[i]) });
    for (i = 0; i < map.zones.length; i++) { z = map.zones[i]; if (z.roof) set.roofs.push({ z: z, lit: litRect(map, z), art: roofArt(map, z), a: 1, ch: CHIMNEY[z.id] || null }); }
    for (i = 0; i < map.lamps.length; i++) { var l = map.lamps[i], q = { x: Math.round(l.x), y: Math.round(l.y), r: Math.round(l.r), kind: l.kind, till: l.till, roof: null, k: i * 1.7 }; for (var j = 0; j < set.roofs.length; j++) { z = set.roofs[j].z; if (l.x > z.x + 4 && l.x < z.x + z.w - 4 && l.y > z.y + 4 && l.y < z.y + z.h - 4) q.roof = set.roofs[j]; } set.lamps.push(q); }
    var r = rng(99); for (i = 0; i < FLAKES; i++) set.flakes.push({ x: r() * 640, y: r() * 400, v: 16 + r() * 26, w: r() * 6.28, s: r() < 0.2 ? 2 : 1, p: 0.75 + r() * 0.4, a: 0.5 + r() * 0.5 });
    return set;
  }

  // ================================================================ 每一幀
  // 看得到屋裡嗎：自己、鏡頭鎖定的地方有一個在裡面，或在開著的門旁邊。食堂和廚房中間沒有門，算同一間
  var LINK = { mess: 'kitchen', kitchen: 'mess' };
  function inZone(z, x, y) { return x > z.x + 5 && x < z.x + z.w - 5 && y > z.y + 5 && y < z.y + z.h - 5; }
  function opened(map, z, x, y) {
    if (inZone(z, x, y)) return true;
    for (var i = 0; i < z.doors.length; i++) { var d = map.door(z.doors[i]); if (d && d.open && Math.abs(x - (d.x + d.w / 2)) < d.w / 2 + 14 && Math.abs(y - (d.y + d.h / 2)) < d.h / 2 + 14) return true; }
    return false;
  }
  function update(dt, now, st) {
    var map = PA.MAP; if (!map || map.theme !== 'pass') return;
    var q = prepare(map), i, j, o, e, seen = {};
    if (!light) setLight('day');
    if (lerpT > 0) { mixLight(Math.min(1, dt / lerpT * 2.2)); }
    var eye = st.eye, self = st.self;
    for (i = 0; i < q.roofs.length; i++) if ((eye && opened(map, q.roofs[i].z, eye.x, eye.y)) || (self && opened(map, q.roofs[i].z, self.x, self.y))) seen[q.roofs[i].z.id] = 1;
    for (i in LINK) if (seen[LINK[i]]) seen[i] = 1;
    for (i = 0; i < q.roofs.length; i++) { o = q.roofs[i]; var to = seen[o.z.id] ? 0 : 1; o.a += Math.max(-dt * 5, Math.min(dt * 4, to - o.a)); if (st.snap) o.a = to; }
    // 腳印：踩在厚雪上才有，一步一個，左右錯開
    for (i = 0; i < (st.ents || []).length; i++) {
      e = st.ents[i]; if (!e.alive) continue;
      var g0 = q.gait[e.id] || (q.gait[e.id] = { x: e.x, y: e.y, s: 1 }), dx = e.x - g0.x, dy = e.y - g0.y, dd = dx * dx + dy * dy;
      if (dd > 1600) { g0.x = e.x; g0.y = e.y; continue; }
      if (dd < 42) continue;
      var a = Math.atan2(dy, dx), row = map.tiles[e.y >> 4], c = row ? row[e.x >> 4] : 'X'; g0.x = e.x; g0.y = e.y; g0.s = -g0.s;
      if (c === 's') { j = q.pn++ % PRINTS; q.prints[j] = { x: Math.round(e.x - Math.sin(a) * 2.4 * g0.s), y: Math.round(e.y + 4 + Math.cos(a) * 2.4 * g0.s), h: Math.abs(Math.cos(a)) > 0.7, t: now }; }
    }
    // 飛起來的碎雪、火星
    for (i = q.bits.length - 1; i >= 0; i--) { o = q.bits[i]; o.t += dt; if (o.t > o.life) { q.bits.splice(i, 1); continue; } o.x += o.vx * dt; o.y += o.vy * dt; o.vy += o.g * dt; }
  }
  function burst(x, y, n, kind) {
    if (!set) return;
    for (var i = 0; i < n && set.bits.length < 160; i++) { var a = Math.random() * 6.28, v = 10 + Math.random() * 34; set.bits.push(kind === 'spark' ? { x: x + (Math.random() - 0.5) * 12, y: y, vx: Math.cos(a) * 12, vy: -20 - Math.random() * 46, g: -6, t: 0, life: 0.6 + Math.random() * 0.9, c: ['#ffe08a', '#ffab3e', '#e8622a'][i % 3], s: 1 } : { x: x + Math.cos(a) * 5, y: y + Math.sin(a) * 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 18, g: 90, t: 0, life: 0.35 + Math.random() * 0.45, c: C.snow[3 + (i % 3)], s: 1 + (i & 1) }); }
  }
  function view(cam, w, h, x, y, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + w + m && y < cam.y + h + m; }

  function ground(g, cam, vw, vh, now) {
    var map = PA.MAP; if (!map || map.theme !== 'pass') return;
    var q = prepare(map), i, o, d, a;
    for (i = 0; i < q.prints.length; i++) { o = q.prints[i]; var age = now - o.t; if (age > 42 || !view(cam, vw, vh, o.x, o.y, 2)) continue; g.globalAlpha = age > 24 ? Math.max(0, 1 - (age - 24) / 18) * 0.75 : 0.75; g.fillStyle = '#7f92b4'; if (o.h) g.fillRect(o.x - 1, o.y, 3, 2); else g.fillRect(o.x, o.y - 1, 2, 3); }
    g.globalAlpha = 1;
    for (i = 0; i < q.doors.length; i++) { d = q.doors[i].d; a = d.open ? q.doors[i].art.open : q.doors[i].art.shut; if (a && view(cam, vw, vh, d.x + d.w / 2, d.y + d.h / 2, 60)) g.drawImage(a.img, d.x + a.dx, d.y + a.dy); }
    for (i = 0; i < q.lamps.length; i++) {                   // 火焰
      o = q.lamps[i]; if (o.till < stage || !view(cam, vw, vh, o.x, o.y, 24)) continue;
      var f = q.flame[o.kind], n = Math.floor(now * (o.kind === 'candle' || o.kind === 'post' ? 5 : 9) + o.k) % f.n, up = o.kind === 'fire' ? 4 : (o.kind === 'hearth' ? 5 : (o.kind === 'brazier' ? 2 : (o.kind === 'stove' ? 7 : (o.kind === 'post' ? 2 : -1))));
      g.drawImage(f.img, n * f.w, 0, f.w, f.h, o.x - (f.w >> 1), o.y - f.h + up, f.w, f.h);
    }
  }

  function over(g, cam, vw, vh, now) {
    var map = PA.MAP; if (!map || map.theme !== 'pass') return;
    var q = prepare(map), i, j, o, a, r, x, y;
    for (i = 0; i < q.bits.length; i++) { o = q.bits[i]; g.globalAlpha = Math.min(1, (1 - o.t / o.life) * 2); g.fillStyle = o.c; g.fillRect(Math.round(o.x), Math.round(o.y), o.s, o.s); }
    g.globalAlpha = 1;
    for (i = 0; i < q.tops.length; i++) { o = q.tops[i]; if (view(cam, vw, vh, o.x + 16, o.y + 16, 24)) g.drawImage(o.img, o.x, o.y); }
    for (i = 0; i < q.roofs.length; i++) {
      r = q.roofs[i]; a = r.art; if (r.a <= 0.01 || a.x > cam.x + vw || a.y > cam.y + vh || a.x + a.w < cam.x || a.y + a.h + 6 < cam.y) continue;
      g.globalAlpha = r.a; g.drawImage(a.img, a.x, a.y);
    }
    g.globalAlpha = 1;
    // 炊煙：鍋爐、壁爐、火爐還燒著才有
    for (i = -1; i < q.roofs.length; i++) {
      r = i < 0 ? null : q.roofs[i]; if (r && (!r.ch || r.a < 0.5)) continue;
      x = r ? r.ch[0] * T : 34 * T; y = r ? r.ch[1] * T - 6 : 20.4 * T; if (!view(cam, vw, vh, x, y - 20, 60) || (stage > 2 && r && r.z.id !== 'mess')) continue;
      for (j = 0; j < 5; j++) { var ag = (now * 0.16 + j / 5 + (i + 1) * 0.13) % 1; g.globalAlpha = (1 - ag) * 0.3; o = q.smoke[ag < 0.3 ? 0 : (ag < 0.65 ? 1 : 2)]; g.drawImage(o, Math.round(x + Math.sin(now * 0.7 + j * 2 + ag * 3) * 3 + ag * 22) - (o.width >> 1), Math.round(y - ag * 46) - (o.height >> 1)); }
    }
    g.globalAlpha = 1;
    // 山口的霧：兩層往不同方向慢慢飄
    if (cam.y < 96 && cam.x < 49 * T && cam.x + vw > 21 * T) {
      var fc = q.fc || (q.fc = mk(28 * T, 112)), fg = q.fg || (q.fg = ctxOf(fc));
      fg.globalCompositeOperation = 'source-over'; fg.clearRect(0, 0, fc.width, fc.height);
      for (j = 0; j < 2; j++) { x = -(((now * (j ? 7 : -5)) % 256) + 256) % 256; fg.globalAlpha = j ? 0.8 : 1; for (; x < fc.width; x += 256) fg.drawImage(q.fog, Math.round(x), j * 6 - 6); }
      fg.globalAlpha = 1; fg.globalCompositeOperation = 'destination-in'; fg.drawImage(q.mask, 0, 0);
      g.drawImage(fc, 21 * T, -8);
    }
    lighting(g, cam, vw, vh, now, q);
    snowfall(g, cam, vw, vh, now, q);
  }

  // 光：先在小畫布上把「有多亮」畫好（底色＋每盞燈一圈），再乘到整個畫面上
  function css(c) { return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')'; }
  function lighting(g, cam, vw, vh, now, q) {
    var L = q.lm, i, o, r, z, G;
    if (!L || L.width !== vw || L.height !== vh) { L = q.lm = mk(vw, vh); q.lg = ctxOf(L); }
    G = q.lg; G.globalAlpha = 1; G.fillStyle = css(light.out); G.fillRect(0, 0, vw, vh);
    var lampAt = function (o, clip) {
      var rr = o.r, im = glow(rr, TINT[o.kind]), fl = 0.9 + 0.07 * Math.sin(now * 9 + o.k * 3) + 0.05 * Math.sin(now * 23 + o.k), x = o.x - rr - cam.x, y = o.y - rr - cam.y;
      G.globalAlpha = Math.max(0, Math.min(1, light.lamp * fl * (clip ? 1 - clip.a : 1)));
      if (!clip) { G.drawImage(im, x, y); return; }
      z = clip.lit; var x0 = Math.max(o.x - rr, z.x), y0 = Math.max(o.y - rr, z.y), x1 = Math.min(o.x + rr, z.x + z.w), y1 = Math.min(o.y + rr, z.y + z.h);
      if (x1 > x0 && y1 > y0) G.drawImage(im, x0 - (o.x - rr), y0 - (o.y - rr), x1 - x0, y1 - y0, x0 - cam.x, y0 - cam.y, x1 - x0, y1 - y0);
    };
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (!o.roof && o.till >= stage && view(cam, vw, vh, o.x, o.y, o.r)) lampAt(o, null); }
    // 屋裡：看得到裡面的那幾間換成屋內的底色，再加屋內的燈
    for (i = 0; i < q.roofs.length; i++) { r = q.roofs[i]; if (r.a > 0.98) continue; z = r.lit; G.globalAlpha = 1 - r.a; G.fillStyle = css(light.inn); G.fillRect(z.x - cam.x, z.y - cam.y, z.w, z.h); }
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (o.roof && o.roof.a < 0.98 && o.till >= stage && view(cam, vw, vh, o.x, o.y, o.r)) lampAt(o, o.roof); }
    // 從屋裡透出來的光：南邊牆上的窗、開著的門口
    if (light.lamp > 0.6) for (i = 0; i < WINDOWS.length; i++) { o = WINDOWS[i]; if (o[2] === 'store' || (stage > 2 && o[2] !== 'cmd') || !view(cam, vw, vh, o[0] * T, o[1] * T, 50)) continue; G.globalAlpha = light.lamp * 0.5; G.drawImage(glow(34, TINT.hearth), 0, 26, 68, 42, o[0] * T + 4 - 34 - cam.x, o[1] * T + 9 - cam.y, 68, 42); }
    if (light.lamp > 0.6) for (i = 0; i < q.doors.length; i++) { var d = q.doors[i].d, own = null, j; if (!d.open || d.type === 'pile' || d.type === 'drift' || d.type === 'gate') continue; for (j = 0; j < q.roofs.length; j++) if (q.roofs[j].z.doors.indexOf(d.id) >= 0) own = q.roofs[j]; if (!own || !view(cam, vw, vh, d.x, d.y, 60)) continue; G.globalAlpha = light.lamp * 0.55 * own.a; G.drawImage(glow(44, TINT.hearth), d.x + d.w / 2 - 44 - cam.x, d.y + d.h / 2 - 44 - cam.y); }
    G.globalAlpha = 1;
    g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(L, cam.x, cam.y);
    g.globalCompositeOperation = 'lighter';                   // 火本身的光暈
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (o.till < stage || (o.roof && o.roof.a > 0.5) || !view(cam, vw, vh, o.x, o.y, 30)) continue; var hr = o.kind === 'fire' ? 34 : (o.kind === 'hearth' ? 30 : (o.kind === 'candle' || o.kind === 'post' ? 12 : 17)); g.globalAlpha = light.glow * (0.3 + 0.05 * Math.sin(now * 11 + o.k * 2)); g.drawImage(glow(hr, TINT[o.kind]), o.x - hr, o.y - hr - 2); }
    g.restore();
  }

  // 雪：跟著鏡頭繞回來的一百多片；看得到屋裡的地方不下
  function snowfall(g, cam, vw, vh, now, q) {
    var W = vw + 40, H = vh + 40, i, j, f, n = Math.round(FLAKES * light.snow), ins = [], z;
    for (i = 0; i < q.roofs.length; i++) if (q.roofs[i].a < 0.5) ins.push(q.roofs[i].z);
    var wind = Math.sin(now * 0.21) * 9 + Math.sin(now * 0.53 + 1) * 5 - 12;
    g.fillStyle = '#f4f8fd';
    for (i = 0; i < n; i++) {
      f = q.flakes[i];
      var x = f.x - now * 13 * f.p + Math.sin(now * 1.1 + f.w) * 5 + wind * 0.8 - cam.x * f.p, y = f.y + now * f.v - cam.y * f.p;
      x = ((x % W) + W) % W - 20; y = ((y % H) + H) % H - 20;
      var wx = x + cam.x, wy = y + cam.y, skip = false;
      for (j = 0; j < ins.length; j++) { z = ins[j]; if (wx > z.x + 6 && wx < z.x + z.w - 6 && wy > z.y + 6 && wy < z.y + z.h - 8) { skip = true; break; } }
      if (skip) continue;
      g.globalAlpha = f.a; g.fillRect(Math.round(wx), Math.round(wy), f.s, f.s);
    }
    g.globalAlpha = 1;
  }

  PA.Frontier = {
    C: C, LIGHTS: LIGHTS,
    layer: function (map, st) { var k = st || stage, L = layers[k]; if (!L || L.src !== map) L = layers[k] = { src: map, canvas: build(map, k) }; return L.canvas; },
    prepare: prepare,
    setStage: function (n) { stage = Math.max(1, Math.min(3, n || 1)); },
    stage: function () { return stage; },
    setLight: setLight, light: function () { return light; },
    update: update, ground: ground, over: over,
    // 這個位置現在蓋在屋頂底下、看不到
    covered: function (x, y) { for (var i = 0; set && i < set.roofs.length; i++) { var r = set.roofs[i], z = r.z; if (r.a > 0.5 && x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return true; } return false; },
    puff: function (x, y) { burst(x, y, 26, 'snow'); }, flare: function (x, y) { burst(x, y, 24, 'spark'); },
    reset: function () { if (set) { set.prints = []; set.pn = 0; set.bits = []; set.gait = {}; } },
    // 測試、除錯用：每間屋頂現在多透明
    debug: function () { var o = {}; if (set) set.roofs.forEach(function (r) { o[r.z.id] = Math.round(r.a * 100) / 100; }); return { roofs: o, prints: set ? set.prints.length : 0, stage: stage, light: light }; }
  };
})();
