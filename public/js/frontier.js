/*
 * PIXEL ARENA - 北境關隘的畫面（V0.13，劇本用的地圖 shared/pass.js；其他地圖還是 sprites.js 的 buildMapLayer）
 *
 *   layer(map, 階段)          整張底圖（雪地、石路、牆、擺設），一個階段畫一次存起來
 *   setStage(階段)            1 = 雪鏟得很乾淨、燈火通明；數字越大雪越厚、還亮著的燈越少（燈的 till）
 *   ground(g, cam, 寬, 高, now)   底圖上面、人的下面：門、雪堆、火、腳印
 *   over(g, cam, 寬, 高, now)     人的上面：樹梢、屋頂、炊煙、光線、飄雪、山口的霧
 *   update(dt, now, { eye, self, ents, snap })   屋頂淡入淡出、腳印、雪花（eye = 從哪裡看、self = 自己，snap = 這一格直接跳過去、不淡）
 *   setLight(光線, 幾秒)      LIGHTS 裡的代號
 *   setFaces([門的代號, …])   這幾扇門現在換一個樣子（GATED）
 *   puff(x, y)、flare(x, y)、splinter(x, y)   鏟雪揚起的雪、添柴時竄起來的火星、木頭碎開
 *   trail([x, y, x, y, …], 多大, 接著加)    沿著這條線留下一串腳印（一直留著；沒說接著加就先清掉原本的）
 *   mark(g, 種類, x, y, 角度, now)   地上的一樣東西（shared/story.js 的 MARK）
 *
 * 繪圖量（V0.9.6 的教訓）：大的東西都畫一次存成離屏圖再貼；每一幀畫的只有看得到的門、火、光圈和一百多片雪。
 */
(function () {
  'use strict';
  var PA = window.PA, T = 16, S = PA.Sprites, mk = S.mk, ctxOf = S.ctxOf, rng = S.rng;
  var FLAKES = 130, STORM = 210, PRINTS = 360;
  var MARK = PA.STORY.MARK;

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
  var PILED = [0, 0, 0.34, 0.44, 0.54, 0.68, 1.02];          // 階段越後面，路上積回來的雪越多
  function pileUp(st) { return PILED[st] || 0; }
  function snowy(c, st) { return !indoor(c) && c !== '#' && c !== 'X' && c !== 'o' && (DEEP[c] || 0) + (c === 's' ? 0 : pileUp(st)) > 0.6; }

  function terrain(map, stage) {
    var W = map.PW, H = map.PH, tw = map.W, th = map.H, cv = mk(W, H), g = ctxOf(cv), im = g.createImageData(W, H), d = im.data, x, y, tx, ty, c, o;
    var add = pileUp(stage);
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
  // 側躺在地上的長桌、長凳：從上面看到的是板子的邊、伸出來的腳。斜的一欄一欄錯開（不轉畫布），還是一格一格的像素
  //   cx、cy 板子中間；w 多長、th 板子多厚、leg 腳多長；slope 每往右一格往下幾格；up = 腳朝畫面上方
  function onSide(g, cx, cy, w, th, leg, slope, up) {
    var i, k, x0 = Math.round(cx - w / 2), legs = w > 60 ? [7, w - 10] : [4, w - 7];
    var col = function (c, i, a, b) { var y = Math.round(cy + (i - w / 2) * slope); g.fillStyle = c; g.fillRect(x0 + i, up ? y - b : y + a, 1, b - a); };
    for (i = 0; i < w; i++) { var q = Math.round(cy + (i - w / 2) * slope); g.fillStyle = 'rgba(24,32,54,0.3)'; g.fillRect(x0 + i + 2, up ? q - th + 3 : q + 3, 1, th); }
    for (k = 0; k < 2; k++) for (i = -1; i < 4; i++) col(C.out, legs[k] + i, th, th + leg + 1);
    for (i = legs[0]; i < legs[1]; i++) col(C.out, i, th + (leg >> 1) - 1, th + (leg >> 1) + 2);
    for (i = legs[0]; i < legs[1]; i++) col(C.tim[1], i, th + (leg >> 1), th + (leg >> 1) + 1);      // 兩隻腳中間的橫木
    for (k = 0; k < 2; k++) for (i = 0; i < 3; i++) { col(C.tim[i ? 1 : 2], legs[k] + i, th, th + leg); col(C.tim[3], legs[k] + i, th + leg - 1, th + leg); }
    for (i = -1; i <= w; i++) col(C.out, i, -1, th + 1);
    for (i = 0; i < w; i++) { col(i % 18 === 17 ? C.tim[1] : C.tim[2], i, 0, th); col(C.tim[3], i, up ? th - 1 : 0, up ? th : 1); if (th > 2) col(C.tim[1], i, up ? 0 : th - 1, up ? 1 : th); }
  }
  // 翻倒之後散在地上的碗、杯子、碎掉的木板
  var STREWN = [[50.4, 13.9, 0], [52.1, 15.5, 1], [56.6, 15.7, 0], [57.9, 13.2, 1], [58.3, 16.4, 0], [50.1, 18.4, 1], [51.9, 19.2, 0], [55.7, 18.9, 1], [57.2, 20.9, 0], [53.1, 21.1, 1], [49.5, 20.5, 0], [55.1, 15.4, 2], [58.2, 18.0, 2], [50.8, 21.0, 2], [49.7, 15.0, 2]];
  function strewn(g) {
    STREWN.forEach(function (q, n) {
      var x = Math.round(q[0] * T), y = Math.round(q[1] * T);
      if (q[2] === 0) { B(g, 'rgba(24,32,54,0.3)', x - 1, y, 7, 5); disc(g, C.out, x + 1, y + 1, 3.6, 3.2); disc(g, C.clay, x + 1, y + 1, 2.6, 2.2); if (n % 4) { B(g, C.tim[0], x, y, 3, 2); } else B(g, C.road[3], x, y + 1, 3, 1); }      // 碗：有的翻過來
      else if (q[2] === 1) { B(g, C.out, x - 1, y - 1, 8, 6); B(g, C.tim[2], x, y, 5, 4); B(g, C.tim[3], x, y, 5, 1); B(g, C.iron[2], x + 1, y, 1, 4); B(g, C.tim[0], x + 5, y, 1, 4); }      // 倒著的木杯
      else { g.save(); g.translate(x, y); g.rotate(0.5 + n); B(g, C.out, -7, -2, 14, 5); B(g, C.tim[2], -6, -1, 12, 3); B(g, C.tim[3], -6, -1, 12, 1); g.restore(); }
    });
  }
  function flat(g, o, p, h) { shadow(g, o.x, o.y, o.w, o.h, 3); box(g, o.x, o.y, o.w, o.h, p); if (h) B(g, p[0], o.x + 1, o.y + o.h - 1 - h, o.w - 2, h); }
  function paper(g, x, y, w, h) { B(g, C.paper[0], x, y, w, h); B(g, C.paper[2], x, y, w - 1, h - 1); for (var i = 2; i < h - 1; i += 2) B(g, '#8f8468', x + 1, y + i, Math.max(1, w - 3 - (i % 3)), 1); }
  // 每過一個階段，大間就有幾張床的被子收走了（床的編號見 shared/pass.js 的 v）
  var STRIPPED = { 11: 2, 14: 2, 3: 2, 0: 3, 12: 3, 16: 3, 1: 4, 13: 4, 5: 4, 17: 4, 2: 5, 4: 5, 10: 5, 15: 5 }, NEAT = 11;
  function bed(g, o, st) {
    var top = o.v < 10 || o.v === 20, big = o.v === 20, x = o.x, y = o.y, w = o.w, h = o.h, py = top ? y + 2 : y + h - 8, by = top ? y + 9 : y + 1, bh = h - 10, wl = o.v === 30 || o.v === 31 ? C.cloth : C.wool, i;
    shadow(g, x, y, w, h); box(g, x, y, w, h, [C.tim[0], C.tim[1], C.tim[2]]);
    if (STRIPPED[o.v] <= st) { for (i = 3; i < h - 3; i += 4) { B(g, C.tim[1], x + 2, y + i, w - 4, 3); B(g, C.tim[3], x + 2, y + i, w - 4, 1); } return; }      // 只剩床板
    B(g, C.cloth[1], x + 2, y + 2, w - 4, h - 4);
    B(g, C.cloth[0], x + 3, py, w - 6, 6); B(g, C.cloth[3], x + 3, py, w - 6, 5); if (o.v !== NEAT) B(g, C.cloth[2], x + 3, py + 3, w - 6, 2);
    B(g, wl[1], x + 2, by, w - 4, bh); B(g, wl[2], x + 2, top ? by : by + bh - 3, w - 4, 3);
    if (o.v === NEAT) { B(g, wl[2], x + 3, by + 1, 1, bh - 2); B(g, wl[2], x + w - 4, by + 1, 1, bh - 2); return; }      // 四個角都塞得平平整整
    B(g, wl[0], x + 2, by + (bh >> 1), w - 4, 1); B(g, wl[0], x + (w >> 1), by + 4, 1, bh - 6);
    if (!big && o.v < 20) for (i = 0; i < 3; i++) B(g, wl[i & 1 ? 0 : 2], x + 3 + (o.v * 3 + i * 4) % (w - 9), by + 4 + (o.v * 5 + i * 5) % (bh - 6), 4, 1);      // 睡過的樣子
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
    table: function (g, o, out, st) {                       // 桌上的東西一天比一天少，後來什麼都沒有；最後一個樣子：中間那張還好好的，另外兩張翻倒了
      if (st > 5 && o.v !== 1) { onSide(g, o.x + o.w / 2 + (o.v ? 5 : -4), o.y + (o.v ? 11 : 1), o.w, 4, 8, o.v ? -0.035 : 0.045, !!o.v); return; }
      flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 2); var i, x; for (i = 1; i < 6; i++) B(g, C.tim[1], o.x + i * 18, o.y + 1, 1, o.h - 3);
      for (i = 0; i < 6; i++) { x = o.x + 8 + i * 17 + (o.v * 5 % 7); if (st > 4 || (st > 1 && (i + o.v) % (st > 2 ? 5 : 3))) { B(g, C.tim[1], x, o.y + 4, 4, 1); B(g, C.tim[1], x + (i & 1) * 3, o.y + 3, 1, 3); continue; } if ((i * 3 + o.v) % 4 === 3) { B(g, C.tim[0], x, o.y + 4, 4, 3); B(g, C.straw[1], x, o.y + 3, 4, 2); } else { B(g, C.tim[0], x, o.y + 3, 5, 5); B(g, C.clay, x, o.y + 3, 4, 3); B(g, C.clay, x + 1, o.y + 2, 2, 5); B(g, '#8a5a34', x + 1, o.y + 3, 2, 2); } }
    },
    logs: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); B(g, C.out, o.x, o.y - 1, o.w, o.h + 1); for (var i = 0; i < 3; i++) logEnd(g, o.x + 4 + i * 6, o.y + 5, 2); logEnd(g, o.x + 7, o.y + 1, 2); logEnd(g, o.x + 13, o.y + 1, 2); },
    range: function (g, o, out, st) {
      stones(g, o.x - 2, o.y - 6, o.w + 4, o.h + 6, 7); B(g, C.out, o.x - 3, o.y - 7, o.w + 6, 1); B(g, C.out, o.x - 3, o.y - 6, 1, o.h + 6); B(g, C.out, o.x + o.w + 2, o.y - 6, 1, o.h + 6);
      for (var i = 0; i < 2; i++) { var cx = o.x + 14 + i * 24, cy = o.y + 1; disc(g, C.out, cx, cy, 8.6, 6.6); disc(g, C.iron[1], cx, cy, 7.6, 5.6); disc(g, C.iron[2], cx, cy - 1, 6.8, 4.8); if (st > 4) { disc(g, '#14151f', cx, cy, 5.8, 3.8); B(g, C.iron[2], cx - 3, cy + 1, 4, 1); B(g, '#120d10', cx - 5, o.y + o.h - 3, 10, 4); continue; }      // 後來：鍋子是空的、火也熄了
        disc(g, i ? '#9a6a3a' : '#8a5a34', cx, cy, 5.8, 3.8); B(g, '#c08a4e', cx - 3, cy - 1, 3, 1); B(g, '#c08a4e', cx + 1, cy + 1, 2, 1); B(g, '#120d10', cx - 5, o.y + o.h - 3, 10, 4); B(g, '#ff9a3c', cx - 4, o.y + o.h - 1, 8, 2); }
    },
    counter: function (g, o, out, st) {
      flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 2);
      if (o.v) { for (var i = 0; i < 4 - Math.min(3, st); i++) { disc(g, C.leaf[2], o.x + 5, o.y + 6 + i * 11, 2.6); disc(g, '#6f9a6a', o.x + 4, o.y + 5 + i * 11, 1.4); } B(g, C.iron[3], o.x + 3, o.y + 12, 5, 1); B(g, C.tim[0], o.x + 8, o.y + 12, 1, 1); return; }
      B(g, C.red[0], o.x + 3, o.y + 8, 9, 8); B(g, C.paper[2], o.x + 4, o.y + 9, 3, 6); B(g, C.paper[1], o.x + 8, o.y + 9, 3, 6); B(g, '#8f8468', o.x + 4, o.y + 10, 3, 1); B(g, '#8f8468', o.x + 8, o.y + 12, 3, 1);      // 攤開的帳本
      B(g, C.clay, o.x + 4, o.y + 20, 4, 3); B(g, '#1b1d2a', o.x + 10, o.y + 5, 2, 2);
    },
    sack: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); disc(g, C.out, o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2 + 0.6); disc(g, '#a08a62', o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 1, o.h / 2 - 0.4); disc(g, '#bba47a', o.x + o.w / 2 - 1, o.y + o.h / 2 - 1, o.w / 2 - 3, o.h / 2 - 2); B(g, '#7d6844', o.x + o.w - 6, o.y + 3, 1, o.h - 6); B(g, C.red[1], o.x + 4, o.y + (o.h >> 1), 3, 1); },
    bed: function (g, o, out, st) { bed(g, o, st); },
    drawer: function (g, o) { flat(g, o, [C.tim[1], C.tim[2], C.tim[3]], 0); for (var i = 0; i < 3; i++) { B(g, C.tim[0], o.x + o.w - 4, o.y + 2 + i * 6, 3, 5); B(g, C.gold[1], o.x + o.w - 2, o.y + 4 + i * 6, 1, 1); } B(g, C.cloth[3], o.x + 2, o.y + 4, 4, 5); B(g, C.red[2], o.x + 3, o.y + 6, 2, 1); B(g, '#8fb7a8', o.x + 3, o.y + 13, 2, 3); },
    medshelf: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[2]]); for (var i = 0; i < 9; i++) { var y = o.y + 2 + i * 4, col = ['#7fb0a4', '#c7a45a', '#a85a4e', '#b9c4d2', '#7a8fb8'][(i * 3) % 5]; B(g, col, o.x + 2, y, 2, 3); B(g, '#e8f1f4', o.x + 2, y, 1, 1); B(g, ['#c7a45a', '#b9c4d2', '#7fb0a4'][i % 3], o.x + 5, y, 2, 3); } },
    stall: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); B(g, C.out, o.x - 1, o.y, o.w + 2, o.h); B(g, C.tim[1], o.x, o.y + 1, o.w, o.h - 2); B(g, C.tim[2], o.x, o.y + 1, 1, o.h - 2); for (var y = 6; y < o.h; y += 12) B(g, C.tim[0], o.x, o.y + y, o.w, 1); },
    trough: function (g, o) { shadow(g, o.x, o.y, o.w, o.h); box(g, o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[2]]); B(g, '#26303c', o.x + 2, o.y + 2, o.w - 4, o.h - 4); B(g, C.snow[2], o.x + 3, o.y + 5, o.w - 6, 7); },
    hay: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); disc(g, C.out, o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2); disc(g, C.straw[0], o.x + o.w / 2, o.y + o.h / 2, o.w / 2 - 1, o.h / 2 - 1); var r = rng(77); for (var i = 0; i < 40; i++) { var a = r() * 6.28, k = Math.sqrt(r()) * 0.85; B(g, C.straw[1 + (i & 1)], o.x + o.w / 2 + Math.cos(a) * k * o.w / 2, o.y + o.h / 2 + Math.sin(a) * k * o.h / 2, 3, 1); } },
    well: function (g, o) { var cx = o.x + o.w / 2, cy = o.y + o.h / 2; shadow(g, o.x, o.y, o.w, o.h, 4); disc(g, C.out, cx, cy, 11.4, 9); disc(g, C.face[2], cx, cy, 10.4, 8); disc(g, C.snow[4], cx, cy - 0.6, 10, 7.2); disc(g, C.face[0], cx, cy, 7.4, 5.2); disc(g, '#0d1220', cx, cy + 0.6, 6.4, 4.2); B(g, C.tim[1], cx - 13, cy - 2, 26, 3); B(g, C.tim[3], cx - 13, cy - 2, 26, 1); B(g, C.straw[2], cx - 1, cy - 1, 1, 6); cap(g, cx - 13, cy - 4, 26, 2, 3); },
    sled: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 3); for (var i = 0; i < 2; i++) { B(g, C.out, o.x, o.y + 1 + i * 10, o.w, 3); B(g, C.tim[3], o.x + 1, o.y + 2 + i * 10, o.w - 2, 1); } for (i = 0; i < 6; i++) { B(g, C.out, o.x + 5 + i * 5, o.y, 4, o.h); B(g, C.tim[2], o.x + 6 + i * 5, o.y + 1, 2, o.h - 2); } cap(g, o.x + 8, o.y + 3, 20, 7, 6); },
    cart: function (g, o) { shadow(g, o.x, o.y, o.w, o.h, 4); B(g, C.out, o.x - 3, o.y + 5, 4, 9); B(g, C.out, o.x + o.w - 1, o.y + 5, 4, 9); B(g, C.tim[0], o.x - 2, o.y + 6, 2, 7); B(g, C.tim[0], o.x + o.w, o.y + 6, 2, 7); box(g, o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); for (var i = 4; i < o.w - 2; i += 4) B(g, C.tim[1], o.x + i, o.y + 1, 1, o.h - 2); cap(g, o.x + 2, o.y + 2, o.w - 4, 16, 8); B(g, C.tim[2], o.x + 4, o.y + o.h, 2, 8); B(g, C.tim[2], o.x + o.w - 6, o.y + o.h, 2, 8); }
  };
  var KEPT = Math.round(17.73 * T - 2.5);                    // 最後還站著的那條長凳（shared/pass.js）
  function glass(g, x, y) { B(g, C.out, x, y, 12, 14); B(g, C.tim[2], x + 1, y + 1, 10, 12); B(g, C.tim[3], x + 1, y + 1, 10, 1); B(g, '#3c4a5e', x + 2, y + 2, 8, 10); B(g, '#5d7188', x + 2, y + 2, 8, 4); for (var i = 0; i < 5; i++) B(g, '#a9bccd', x + 3 + i, y + 7 - i, 1, 2); }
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
    benchH: function (g, o, st) {
      if (st > 5 && o.y !== KEPT) { var n = Math.round((o.y / T - 13) / 1.4); onSide(g, o.x + o.w / 2 + [-6, 9, 17, 0, -11, 8, 0][n], o.y + [0, 3, 0, 0, 5, 2, 0][n], o.w - 4, 3, 5, [0.09, -0.07, 0.05, 0, 0.1, -0.05, 0][n], n % 2 === 0); return; }
      shadow(g, o.x, o.y, o.w, o.h, 2); B(g, C.out, o.x, o.y, o.w, o.h); B(g, C.tim[2], o.x + 1, o.y + 1, o.w - 2, o.h - 2); B(g, C.tim[3], o.x + 1, o.y + 1, o.w - 2, 1); for (var i = 26; i < o.w; i += 26) B(g, C.tim[0], o.x + i, o.y + 1, 1, o.h - 2); },
    hang: function (g, o) { var i, x = o.x, y = o.y; if (o.v) { x -= 12; y -= 2; } B(g, C.iron[1], x, y, 24, 1); for (i = 0; i < 5; i++) { var k = x + 2 + i * 5; if (i % 2) { B(g, C.iron[2], k, y + 1, 3, 3); B(g, C.iron[3], k, y + 1, 3, 1); } else { B(g, C.leaf[2], k, y + 1, 2, 4); B(g, '#8a9a52', k, y + 1, 1, 2); } } },
    mirror: function (g, o, st) {                          // 掛在牆上的鏡子；後來都蓋上了布
      if (st < 3) { glass(g, o.x, o.y); return; }
      B(g, C.out, o.x - 1, o.y - 1, 14, 16); B(g, C.cloth[1], o.x, o.y, 12, 14); B(g, C.cloth[2], o.x, o.y, 12, 2); B(g, C.cloth[0], o.x + 3, o.y + 2, 1, 11); B(g, C.cloth[2], o.x + 5, o.y + 3, 2, 10); B(g, C.cloth[0], o.x + 9, o.y + 2, 1, 12); B(g, C.out, o.x + 1, o.y + 14, 3, 1); B(g, C.cloth[1], o.x + 6, o.y + 14, 4, 1);
    },
    frame: function (g, o) {                                // 牆邊小門的門框：兩根木柱，地上一道門檻
      B(g, 'rgba(24,32,54,0.28)', o.x + 2, o.y + 5, o.w, o.h - 8); for (var i = 0; i < 2; i++) { var y = i ? o.y + o.h - 5 : o.y; B(g, C.out, o.x - 1, y - 1, o.w + 2, 7); B(g, C.tim[1], o.x, y, o.w, 5); B(g, C.tim[3], o.x, y, o.w, 1); B(g, C.iron[2], o.x + 2, y + 2, 2, 1); }
      B(g, C.tim[0], o.x + (o.w >> 1) - 1, o.y + 5, 2, o.h - 10);
    },
    curtain: function (g, o) { B(g, C.out, o.x - 1, o.y - 1, o.w + 2, o.h + 2); B(g, C.cloth[2], o.x, o.y, o.w, o.h); for (var i = 0; i < o.h; i += 4) B(g, C.cloth[1], o.x, o.y + i, o.w, 1); },
    straw: function (g, o) { var r = rng(31); for (var i = 0; i < 90; i++) B(g, C.straw[i % 3], o.x + r() * o.w, o.y + r() * o.h, 2 + (i & 1), 1); },
    ropes: function (g, o) { for (var i = 0; i < 2; i++) { disc(g, C.tim[0], o.x + 4 + i * 6, o.y + 4, 4, 3); disc(g, C.straw[1], o.x + 4 + i * 6, o.y + 4, 3.2, 2.3); disc(g, C.tim[0], o.x + 4 + i * 6, o.y + 4, 1.6, 1); } }
  };
  function isOut(map, o) { var c = map.tiles[Math.floor((o.y + o.h / 2) / T)][Math.floor((o.x + o.w / 2) / T)]; return !indoor(c); }

  // ================================================================ 某個階段才有的
  // 馬廄：欄位、水槽蒙著一層灰，角落結了蜘蛛網
  function dust(g, map) {
    var r = rng(404), i, z = null, x, y;
    for (i = 0; i < map.zones.length; i++) if (map.zones[i].id === 'stable') z = map.zones[i];
    if (!z) return;
    for (i = 0; i < 520; i++) { x = z.x + 18 + r() * (z.w - 38); y = z.y + 18 + r() * (z.h - 38); var v = vn(x / 23, y / 17); if (v < 0.42) continue; B(g, v > 0.66 ? 'rgba(176,172,164,0.34)' : 'rgba(150,146,140,0.24)', x, y, 2 + (i % 4), 1); }
    for (i = 0; i < map.objects.length; i++) { var o = map.objects[i]; if (o.type !== 'stall' && o.type !== 'trough') continue; for (y = 1; y < o.h - 1; y += 2) if (h2(o.x + y, o.y) > 0.3) B(g, 'rgba(196,192,184,0.5)', o.x, o.y + y, o.w, 1); }
    [[z.x + T, z.y + T, 1, 1], [z.x + z.w - T, z.y + T, -1, 1], [z.x + z.w - T, z.y + z.h - T, -1, -1]].forEach(function (c) {
      for (var k = 5; k <= 15; k += 5) for (var j = 0; j <= k; j++) B(g, 'rgba(222,226,234,0.42)', c[0] + c[2] * j - (c[2] < 0 ? 1 : 0), c[1] + c[3] * (k - j) - (c[3] < 0 ? 1 : 0), 1, 1);
      for (k = 1; k < 16; k++) { B(g, 'rgba(222,226,234,0.34)', c[0] + c[2] * k, c[1] + c[3] * Math.round(k * 0.4), 1, 1); B(g, 'rgba(222,226,234,0.34)', c[0] + c[2] * Math.round(k * 0.4), c[1] + c[3] * k, 1, 1); }
    });
  }
  // 西牆內側的繩子：一頭綁在走道上的鐵環，越過矮牆垂到牆腳
  function rope(g) {
    var y0 = 22 * T, pts = [], i, x, y;
    for (i = 0; i <= 44; i++) { x = 6.15 * T + i; y = y0 + Math.sin(i * 0.17) * 1.6 + (i > 26 ? (i - 26) * 0.24 : 0); pts.push([x, y]); }
    pts.forEach(function (p, n) { B(g, 'rgba(24,32,54,0.35)', p[0] + 1, p[1] + 2, 1, 2); B(g, C.tim[0], p[0], p[1] - 1, 1, 4); B(g, n % 4 < 2 ? C.straw[2] : C.straw[0], p[0], p[1], 1, 2); });
    [12, 25, 37].forEach(function (n) { disc(g, C.tim[0], pts[n][0], pts[n][1] + 0.5, 2.6); disc(g, C.straw[1], pts[n][0], pts[n][1] + 0.5, 1.7); });      // 打的結
    disc(g, C.out, pts[0][0] - 1, y0 + 0.5, 4.4); disc(g, C.iron[2], pts[0][0] - 1, y0 + 0.5, 3.4); disc(g, C.walk[1], pts[0][0] - 1, y0 + 0.5, 1.8);
    x = pts[44][0]; y = pts[44][1]; for (i = 0; i < 26; i++) { var a = i * 0.55, k = 5.4 - i * 0.12; B(g, C.tim[0], x + Math.cos(a) * k, y + 2 + Math.sin(a) * k * 0.7, 2, 2); B(g, C.straw[1 + (i & 1)], x + Math.cos(a) * k, y + 2 + Math.sin(a) * k * 0.7, 1, 1); }      // 多出來的一圈堆在雪上
  }
  // 桌子拖過的痕跡：兩道平行的溝，從各間屋子一路通到食堂門口
  var DRAGS = [[16, 18.5, 17.2, 20.3, 24, 19.6, 33, 17.8, 41, 16.9, 46.6, 16.1], [23, 31.2, 25, 30.2, 31.4, 25, 39.4, 19.6, 46.6, 17.1], [34, 31.2, 36.4, 30.4, 43, 25.6, 45.6, 20.4, 46.7, 16.9]];
  function drags(g) {
    DRAGS.forEach(function (L, n) {
      for (var i = 0; i + 3 < L.length; i += 2) {
        var x0 = L[i] * T, y0 = L[i + 1] * T, x1 = L[i + 2] * T, y1 = L[i + 3] * T, d = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / d, uy = (y1 - y0) / d, k, s, x, y;
        for (k = 0; k < d; k += 0.7) for (s = -1; s <= 1; s += 2) {
          if (h2(k | 0, n * 9 + s + 3) < 0.07) continue;      // 斷斷續續
          var wob = Math.sin((k + i * 40) / 19 + n) * 1.8; x = x0 + ux * k - uy * (s * 7 + wob); y = y0 + uy * k + ux * (s * 7 + wob);
          B(g, C.snow[0], x, y, 2, 2); B(g, C.snow[5], x + (uy > 0.5 ? 2 : 0), y + 2, 1, 1); if (h2(k * 3 | 0, n) > 0.94) B(g, C.tim[2], x + s * 3, y, 2, 1);
        }
      }
    });
  }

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
  // 桌子、長凳、木板、桶子疊成一堆，從裡面頂住門
  function heap(d) {
    var w = d.w + 8, h = d.h + 8, cv = mk(w, h), g = ctxOf(cv), i;
    var slabAt = function (x, y, bw, bh, a) { g.save(); g.translate(x, y); g.rotate(a); shadow(g, -bw / 2, -bh / 2, bw, bh, 2); box(g, -bw / 2, -bh / 2, bw, bh, [C.tim[1], C.tim[2], C.tim[3]]); for (var k = -bw / 2 + 9; k < bw / 2 - 3; k += 9) B(g, C.tim[1], k, -bh / 2 + 1, 1, bh - 2); g.restore(); };
    slabAt(9, h / 2, h - 10, 11, Math.PI / 2 + 0.03); slabAt(19, h * 0.3, 40, 10, Math.PI / 2 - 0.2); slabAt(21, h * 0.72, 38, 10, Math.PI / 2 + 0.24);
    for (i = 0; i < 4; i++) { B(g, C.out, 25 + (i & 1) * 3, 8 + i * 15, 7, 4); B(g, C.tim[3], 26 + (i & 1) * 3, 9 + i * 15, 5, 2); }      // 翻過來的桌腳
    barrel(g, { x: 18, y: 3, w: 9, h: 9 }); barrel(g, { x: 22, y: h - 15, w: 9, h: 9 }); crate(g, { x: 14, y: h / 2 - 6, w: 13, h: 12, v: 0 });
    slabAt(12, h * 0.48, 46, 5, Math.PI / 2 - 0.5); slabAt(13, h * 0.52, 44, 5, Math.PI / 2 + 0.52);
    return { img: cv, dx: -2, dy: -4 };
  }
  // 轉過角度畫的東西邊緣是糊的：每一點改成有、沒有、或影子
  function crisp(cv) {
    var g = ctxOf(cv), im = g.getImageData(0, 0, cv.width, cv.height), d = im.data, i;
    for (i = 3; i < d.length; i += 4) { if (d[i] > 150) d[i] = 255; else if (d[i] > 45) { d[i - 3] = 24; d[i - 2] = 32; d[i - 1] = 54; d[i] = 84; } else d[i] = 0; }
    g.putImageData(im, 0, 0); return cv;
  }
  // 撞開之後：散了一地
  function wreck(d, k) {                                    // k：散開到幾成（每一格各畫一張）
    k = k === undefined ? 1 : k;
    var W = 104, H = 104, cv = mk(W, H), g = ctxOf(cv), r = rng(612), i, a, x, y;
    var bit = function (x, y, bw, bh, a) { g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(a); B(g, 'rgba(24,32,54,0.3)', -bw / 2 + 2, -bh / 2 + 2, bw, bh); B(g, C.out, -bw / 2, -bh / 2, bw, bh); B(g, C.tim[2], -bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2); B(g, C.tim[3], -bw / 2 + 1, -bh / 2 + 1, bw - 2, 1); g.restore(); };
    [[18, 30, 34, 9, 0.5], [22, 78, 36, 10, -0.4], [50, 24, 30, 9, 1.2], [60, 80, 38, 10, 0.25], [80, 40, 26, 8, -0.9], [40, 88, 24, 6, 0.9], [12, 52, 26, 6, 1.4], [84, 70, 22, 6, 0.6]].forEach(function (q) { bit(W / 2 + (q[0] - W / 2) * k, H / 2 + (q[1] - H / 2) * k, q[2], q[3], Math.PI / 2 + (q[4] - Math.PI / 2) * k); });
    for (i = 0; i < 60; i++) { a = r() * 6.28; x = W / 2 + Math.cos(a) * (12 + r() * 38) * k; y = H / 2 + Math.sin(a) * (14 + r() * 36) * k; B(g, i % 3 ? C.tim[3] : C.straw[1], x, y, 1 + (i % 4), 1); }
    barrel(g, { x: Math.round(48 + 22 * k), y: Math.round(48 - 32 * k), w: 9, h: 9 }); barrel(g, { x: Math.round(48 - 20 * k), y: Math.round(48 + 42 * k), w: 9, h: 9 });
    return { img: crisp(cv), dx: d.w / 2 - W / 2 - 6, dy: d.h / 2 - H / 2 };
  }
  // 門框上剩下的碎木、倒在門口的門板
  function splinters(k) {
    k = k === undefined ? 1 : k; var cv = mk(48, 60), g = ctxOf(cv), i;
    planks(g, 20, 0, 9, 9, false); planks(g, 20, 51, 9, 9, false);
    for (i = 0; i < 5; i++) { B(g, C.tim[3], 21 + i * 2, 9, 1, 2 + ((i * 3) % 5)); B(g, C.tim[3], 20 + i * 2, 51 - 2 - ((i * 2) % 5), 1, 3); }
    g.save(); g.translate(Math.round(24 - 12 * k), 20); g.rotate(-0.34 * k); B(g, 'rgba(24,32,54,0.3)', -9, -9, 22, 22); planks(g, -11, -11, 20, 21, true); B(g, C.iron[1], -11, -5, 20, 2); B(g, C.iron[3], -11, -5, 20, 1); g.restore();
    g.save(); g.translate(Math.round(24 - 7 * k), Math.round(38 + 5 * k)); g.rotate(1.57 - 0.97 * k); planks(g, -9, -5, 19, 10, true); B(g, C.iron[1], -9, -1, 19, 2); g.restore();
    return crisp(cv);
  }
  // 左邊牆上的門換成關隘大門的樣子：和北門同一張圖，轉過來立著
  var EAVE = 750, SILL = 763;                               // 食堂屋簷的左邊；屋簷在門口留的缺口到哪裡
  function turned(src) { var c = mk(src.height, src.width), g = ctxOf(c); g.translate(src.height, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0); return c; }
  // 那扇大門被撞開之後：門柱還在，中間只剩參差的斷木，幾塊帶鐵條的門板倒在外面
  function torn(src, gap, n) {      // n：第 0 格整扇門往外鼓、裂開；1～3 門板往外飛；沒給 = 最後的樣子
    var F = n === undefined ? 1 : [0, 0.3, 0.62, 0.88][n], high = n === undefined ? 0 : [0, 7, 9, 4][n];
    var pad = 34, w = src.width, h = src.height, cv = mk(w + pad, h), g = ctxOf(cv), y0 = (h - gap) >> 1, i, k, l;
    g.drawImage(src, pad, 0);
    if (n === 0) {                                       // 中間往外鼓 3 點，一道道裂縫
      for (i = 0; i < gap; i++) { k = Math.round(Math.sin(i / gap * Math.PI) * 3); g.clearRect(pad, y0 + i, w, 1); g.drawImage(src, 0, y0 + i, w, 1, pad - k, y0 + i, w, 1); }
      for (l = 0; l < 5; l++) { var cx = pad + 2, cy = y0 + 6 + l * (gap - 12) / 4; for (i = 0; i < w - 6; i += 2) { B(g, C.out, cx + i, cy, 3, 1); B(g, C.tim[3], cx + i, cy + 1, 2, 1); cy += Math.round((h2(i, l) - 0.5) * 3); } }
      return crisp(cv);
    }
    for (i = 0; i < w; i++) { k = 5 + Math.round(h2(i * 3, 5) * 7); l = 5 + Math.round(h2(i * 5, 9) * 7); g.clearRect(pad + i, y0 + k, 1, gap - k - l); B(g, C.tim[3], pad + i, y0 + k - 1, 1, 1); B(g, C.tim[0], pad + i, h - y0 - l, 1, 1); }
    [[13, y0 + 13, 26, 13, 0.5], [21, y0 + 34, 28, 11, -0.36], [40, y0 + 25, 17, 8, 1.15]].forEach(function (q) {
      g.save(); g.translate(Math.round(pad + 10 + (q[0] - pad - 10) * F), Math.round(y0 + gap / 2 + (q[1] - y0 - gap / 2) * (0.5 + F / 2))); g.rotate(Math.PI / 2 * (1 - F) + q[4] * F); B(g, 'rgba(24,32,54,0.34)', -q[2] / 2 + 2 + high, -q[3] / 2 + 3 + high, q[2], q[3]); planks(g, -q[2] / 2, -q[3] / 2, q[2], q[3], false);
      B(g, C.iron[0], -q[2] / 2 + 5, -q[3] / 2, 3, q[3]); B(g, C.iron[2], -q[2] / 2 + 5, -q[3] / 2, 1, q[3]); B(g, C.iron[3], -q[2] / 2 + 6, -q[3] / 2 + 3, 1, 1); g.restore();
    });
    if (n) for (i = 0; i < 26; i++) B(g, i % 3 ? C.tim[3] : C.tim[2], pad + 8 - h2(i, 3) * 44 * F, h / 2 + (h2(i, 7) - 0.5) * h * (0.4 + F * 0.6), 2 + (i % 3), 2);
    return crisp(cv);
  }
  function doorArt(map, d) {
    var up = false, left = false, z = null, i, cv, g;
    for (i = 0; i < map.zones.length; i++) if (map.zones[i].doors.indexOf(d.id) >= 0) z = map.zones[i];
    if (z) { up = d.y + d.h / 2 > z.y + z.h / 2; left = d.x + d.w / 2 > z.x + z.w / 2; }      // 房間在門的哪一邊：門往裡面開
    if (d.type === 'pile') return { shut: mound(d.w, d.h, d.v + 1), open: sweepings(d.w, d.h, d.v + 1) };
    if (d.type === 'drift') return { shut: mound(d.w, d.h, 9), open: sweepings(d.w, d.h, 9) };
    if (d.type === 'block') return { shut: heap(d), open: null, broke: wreck(d), burst: [0.15, 0.45, 0.75, 0.93].map(function (k) { return wreck(d, k); }) };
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
      if (d.id === 'mess') {
        var big = doorArt(map, map.door('gateN')).shut.img, tn = turned(big);
        var gx = EAVE - 7 - d.x, gy = (d.h - tn.height) >> 1;                        // 門板的底貼著牆（和北門一樣，人站在門前面，不會踩在門上）
        return { shut: shut, open: open, gated: { img: tn, dx: gx, dy: gy }, broke: { img: splinters(), dx: -24, dy: -6 }, ruin: { img: torn(tn, d.h), dx: gx - 34, dy: gy },
          burst: [0.1, 0.4, 0.7, 0.92].map(function (k) { return { img: splinters(k), dx: -24, dy: -6 }; }), fall: [0, 1, 2, 3].map(function (n) { return { img: torn(tn, d.h, n), dx: gx - 34, dy: gy }; }) };
      }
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
    wake: { out: [58, 68, 106], inn: [118, 122, 152], lamp: 1, glow: 0.8, snow: 1 },
    murk: { out: [186, 196, 218], inn: [128, 124, 130], lamp: 0.62, glow: 0.4, snow: 0.95 },      // 天亮了，但是雲很厚
    ashen: { out: [170, 160, 178], inn: [122, 112, 118], lamp: 0.75, glow: 0.5, snow: 1 },
    pale: { out: [176, 186, 212], inn: [92, 92, 108], lamp: 0.7, glow: 0.45, snow: 0.7 },
    bleak: { out: [204, 210, 222], inn: [112, 108, 114], lamp: 0.55, glow: 0.35, snow: 0.9 },
    storm: { out: [96, 100, 134], inn: [104, 92, 100], lamp: 1, glow: 0.8, snow: 1.55 },
    hollow: { out: [104, 114, 150], inn: [128, 134, 160], lamp: 0.5, glow: 0.3, snow: 0.45 },
    hearth: { out: [214, 158, 128], inn: [248, 210, 166], lamp: 0.9, glow: 0.62, snow: 0.4 },
    sunny: { out: [255, 250, 238], inn: [236, 208, 174], lamp: 0.85, glow: 0.45, snow: 0 }
  };
  var TINT = { fire: '#ffc07a', torch: '#ffc384', post: '#ffcd92', brazier: '#ffbb76', hearth: '#ffbf7c', candle: '#ffd19a', stove: '#ffb06a' };
  var light = null, want = LIGHTS.day, lerpT = 0;
  function mixLight(k) { var i, key; for (key in want) { if (typeof want[key] === 'number') light[key] += (want[key] - light[key]) * k; else for (i = 0; i < 3; i++) light[key][i] += (want[key][i] - light[key][i]) * k; } }
  function setLight(id, sec) {
    want = LIGHTS[id] || LIGHTS.day; lerpT = sec || 0;
    if (!light || !lerpT) light = { out: want.out.slice(), inn: want.inn.slice(), lamp: want.lamp, glow: want.glow, snow: want.snow };
  }

  // ================================================================ 每一張地圖準備一次的東西
  var layers = {}, stage = 1, set = null, faces = [], out = {}, feet = null;      // out = 提早熄掉的燈 { 第幾盞: 1 }；feet = 腳印特別大的那個人 [編號, 大小]
  function step(g, o) { var n = o.big || 0, a = 3 + n, b = 2 + ((n + 1) >> 1); if (o.h) g.fillRect(o.x - (a >> 1), o.y - (n >> 2), a, b); else g.fillRect(o.x - (n >> 2), o.y - (a >> 1), b, a);
    if (!o.d) return;      // 看得出往哪邊走的：小的後面多一點腳跟，大的前面多幾個尖
    var f = o.h ? o.d : 0, s = o.h ? 0 : o.d, i;
    if (n) { for (i = -1; i <= 1; i++) g.fillRect(Math.round(o.x + f * ((a >> 1) + 2) + (f ? 0 : i * 2)), Math.round(o.y + s * ((a >> 1) + 2) + (f ? i * 2 : 0)), 1, 1); } else g.fillRect(o.x - f * 3 - (f ? 0 : 0), o.y - s * 3, f ? 1 : b, f ? b : 1);
  }      // 一個腳印：平常 3×2
  function dead(i, o) { return o.till < stage || out[i] === 1; }
  // 房子南面牆上的窗 [x, y（牆的那一排）, 哪一間]：屋裡有燈就是亮的
  var WINDOWS = [[12.3, 17, 'cmd'], [18.9, 17, 'cmd'], [49.8, 22, 'mess'], [53.2, 22, 'mess'], [57.6, 22, 'mess'], [62.6, 22, 'store']];
  function windows(g, st) {
    for (var i = 0; i < WINDOWS.length; i++) { var w = WINDOWS[i], x = Math.round(w[0] * T), y = w[1] * T + 8, on = w[2] === 'store' ? 0 : (w[2] === 'cmd' ? st <= 4 : st <= 5); B(g, C.out, x - 1, y, 10, 7); B(g, on ? '#ffcf7a' : '#1b2230', x, y + 1, 8, 5); if (on) B(g, '#fff0bf', x + 1, y + 2, 3, 2); else B(g, '#33405a', x + 1, y + 1, 2, 1); B(g, C.tim[1], x + 4, y + 1, 1, 5); B(g, C.snow[4], x - 1, y + 6, 10, 1); }
  }
  function build(map, st) {
    var cv = terrain(map, st), g = ctxOf(cv), i, o;
    walls(g, map); windows(g, st);
    for (i = 0; i < map.decos.length; i++) { o = map.decos[i]; if (DECO[o.type]) DECO[o.type](g, o, st); }
    for (i = 0; i < map.objects.length; i++) { o = map.objects[i]; if (DRAW[o.type]) DRAW[o.type](g, o, isOut(map, o), st); }
    for (i = 0; i < map.lamps.length; i++) lampBody(g, map.lamps[i]);
    dust(g, map); if (st > 2) rope(g); if (st > 4) drags(g); if (st > 5) strewn(g);
    return cv;
  }
  function prepare(map) {
    if (set && set.map === map) return set;
    var i, z;
    set = { map: map, trails: [], doors: [], roofs: [], lamps: [], tops: topsOf(map), fog: fogArt(), mask: fogMask(), smoke: [puffArt(3, '#8d97a8'), puffArt(5, '#8d97a8'), puffArt(7, '#8d97a8')], prints: [], pn: 0, flakes: [], bits: [], lm: null, gait: {} };
    set.flame = { fire: flameStrip(20, 24, 6, 1), torch: flameStrip(5, 8, 5, 2), post: flameStrip(3, 5, 5, 6), brazier: flameStrip(9, 11, 5, 3), hearth: flameStrip(26, 9, 6, 4), candle: flameStrip(3, 5, 4, 5), stove: flameStrip(6, 3, 4, 7) };
    for (i = 0; i < map.doors.length; i++) set.doors.push({ d: map.doors[i], art: doorArt(map, map.doors[i]) });
    for (i = 0; i < map.zones.length; i++) { z = map.zones[i]; if (z.roof) set.roofs.push({ z: z, lit: litRect(map, z), art: roofArt(map, z), a: 1, ch: CHIMNEY[z.id] || null }); }
    for (i = 0; i < map.lamps.length; i++) { var l = map.lamps[i], q = { x: Math.round(l.x), y: Math.round(l.y), r: Math.round(l.r), kind: l.kind, till: l.till, roof: null, k: i * 1.7 }; for (var j = 0; j < set.roofs.length; j++) { z = set.roofs[j].z; if (l.x > z.x + 4 && l.x < z.x + z.w - 4 && l.y > z.y + 4 && l.y < z.y + z.h - 4) q.roof = set.roofs[j]; } set.lamps.push(q); }
    var r = rng(99); for (i = 0; i < STORM; i++) set.flakes.push({ x: r() * 640, y: r() * 400, v: 16 + r() * 26, w: r() * 6.28, s: r() < 0.2 ? 2 : 1, p: 0.75 + r() * 0.4, a: 0.5 + r() * 0.5 });
    return set;
  }

  // ================================================================ 每一幀
  // 看得到屋裡嗎：自己、鏡頭鎖定的地方有一個在裡面，或在開著的門旁邊。食堂和廚房中間沒有門，算同一間
  var LINK = { mess: 'kitchen', kitchen: 'mess' };
  function inZone(z, x, y) { return x > z.x + 5 && x < z.x + z.w - 5 && y > z.y + 5 && y < z.y + z.h - 5; }
  function opened(map, z, x, y) {
    if (inZone(z, x, y)) return true;
    var pile = z.id === 'mess' ? map.door('block') : null; if (pile && !pile.open) return false;      // 門後堆著東西：門破了也看不進去
    for (var i = 0; i < z.doors.length; i++) { var d = map.door(z.doors[i]); if (d && d.open && Math.abs(x - (d.x + d.w / 2)) < d.w / 2 + 14 && Math.abs(y - (d.y + d.h / 2)) < d.h / 2 + 14) return true; }
    return false;
  }
  function update(dt, now, st) {
    var map = PA.MAP; if (!map || map.theme !== 'pass') return;
    var q = prepare(map), i, j, o, e, seen = {};
    if (!light) setLight('day');
    if (lerpT > 0) { mixLight(Math.min(1, dt / lerpT * 2.2)); }
    var eye = st.eye, self = st.self; eyeAt = eye || null;
    for (i = 0; i < q.roofs.length; i++) if ((eye && opened(map, q.roofs[i].z, eye.x, eye.y)) || (self && opened(map, q.roofs[i].z, self.x, self.y))) seen[q.roofs[i].z.id] = 1;
    for (i in LINK) if (seen[LINK[i]]) seen[i] = 1;
    for (i = 0; i < q.roofs.length; i++) { o = q.roofs[i]; var to = seen[o.z.id] ? 0 : 1; o.a += Math.max(-dt * 5, Math.min(dt * 4, to - o.a)); if (st.snap) o.a = to; }
    // 腳印：踩在厚雪上才有，一步一個，左右錯開
    for (i = 0; i < (st.ents || []).length; i++) {
      e = st.ents[i]; if (!e.alive || (st.light && st.light[e.id])) continue;      // 有幾個人不留腳印
      var g0 = q.gait[e.id] || (q.gait[e.id] = { x: e.x, y: e.y, s: 1 }), dx = e.x - g0.x, dy = e.y - g0.y, dd = dx * dx + dy * dy;
      if (dd > 1600) { g0.x = e.x; g0.y = e.y; continue; }
      if (dd < 42) continue;
      var a = Math.atan2(dy, dx), row = map.tiles[e.y >> 4], c = row ? row[e.x >> 4] : 'X'; g0.x = e.x; g0.y = e.y; g0.s = -g0.s;
      if (snowy(c, stage)) { j = q.pn++ % PRINTS; q.prints[j] = { x: Math.round(e.x - Math.sin(a) * 2.4 * g0.s), y: Math.round(e.y + 4 + Math.cos(a) * 2.4 * g0.s), h: Math.abs(Math.cos(a)) > 0.7, t: now, big: feet && feet[0] === e.id ? feet[1] : 0 }; }
    }
    // 飛起來的碎雪、火星
    for (i = q.bits.length - 1; i >= 0; i--) { o = q.bits[i]; o.t += dt; if (o.t > o.life) { q.bits.splice(i, 1); continue; } o.x += o.vx * dt; o.y += o.vy * dt; o.vy += o.g * dt; }
  }
  function burst(x, y, n, kind) {
    if (!set) return;
    for (var i = 0; i < n && set.bits.length < 160; i++) { var a = Math.random() * 6.28, v = 10 + Math.random() * 34; set.bits.push(kind === 'chip' ? { x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 30, vx: Math.cos(a) * v * 1.5, vy: Math.sin(a) * v - 14, g: 60, t: 0, life: 0.3 + Math.random() * 0.4, c: [C.tim[3], C.tim[2], C.straw[1]][i % 3], s: 1 + (i & 1) } : kind === 'spark' ? { x: x + (Math.random() - 0.5) * 12, y: y, vx: Math.cos(a) * 12, vy: -20 - Math.random() * 46, g: -6, t: 0, life: 0.6 + Math.random() * 0.9, c: ['#ffe08a', '#ffab3e', '#e8622a'][i % 3], s: 1 } : { x: x + Math.cos(a) * 5, y: y + Math.sin(a) * 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 18, g: 90, t: 0, life: 0.35 + Math.random() * 0.45, c: C.snow[3 + (i % 3)], s: 1 + (i & 1) }); }
  }
  function view(cam, w, h, x, y, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + w + m && y < cam.y + h + m; }

  var HOLE = '#0a0b13';
  function roofed(q, id) { for (var j = 0; j < q.roofs.length; j++) if (q.roofs[j].z.doors.indexOf(id) >= 0) return q.roofs[j].a; return 0; }
  // 門現在是哪一張圖；剛被撞開的時候先演 4 格（每秒 10 格）。as = 換了樣子的那一種
  function doorNow(o, as, now) {
    var d = o.d, r = o.art; if (!d.open) { o.t = null; return as ? r.gated : r.shut; }
    if (stage < 5 || !r.broke) return r.open; if (o.t === null) o.t = now; else if (o.t === undefined) o.t = -9;      // 一開始就開著的不演
    var f = Math.floor((now - o.t) * 10 + 1e-4), L = as ? r.fall : r.burst; return L && f >= 0 && f < L.length ? L[f] : (as ? r.ruin : r.broke);
  }
  function ground(g, cam, vw, vh, now) {
    var map = PA.MAP; if (!map || map.theme !== 'pass') return;
    var q = prepare(map), i, o, d, a, r;
    g.globalAlpha = 0.8; g.fillStyle = '#7488ad';
    for (i = 0; i < q.trails.length; i++) { o = q.trails[i]; if (!view(cam, vw, vh, o.x, o.y, 2)) continue; step(g, o); }
    var stay = stage > 4 ? 150 : (stage > 1 ? 80 : 42);
    for (i = 0; i < q.prints.length; i++) { o = q.prints[i]; var age = now - o.t; if (age > stay || !view(cam, vw, vh, o.x, o.y, 2)) continue; g.globalAlpha = age > stay - 18 ? Math.max(0, (stay - age) / 18) * 0.75 : 0.75; g.fillStyle = '#7f92b4'; step(g, o); }
    g.globalAlpha = 1;
    for (i = 0; i < q.doors.length; i++) {
      d = q.doors[i].d; r = q.doors[i].art; var as = r.gated && faces.indexOf(d.id) >= 0;
      a = doorNow(q.doors[i], as, now);
      if (!a || !view(cam, vw, vh, d.x + d.w / 2, d.y + d.h / 2, 60)) continue;
      if (!as || (d.open && stage < 5)) { g.drawImage(a.img, d.x + a.dx, d.y + a.dy); continue; }
      if (d.open) { g.globalAlpha = roofed(q, d.id); g.fillStyle = HOLE; g.fillRect(EAVE + 2, d.y, SILL - EAVE - 2, d.h); g.globalAlpha = 1; }
      var wide = SILL - d.x - a.dx; g.drawImage(a.img, 0, 0, wide, a.img.height, d.x + a.dx, d.y + a.dy, wide, a.img.height);      // 缺口右邊的蓋在屋頂上，over() 再畫
    }
    for (i = 0; i < q.lamps.length; i++) {                   // 火焰
      o = q.lamps[i]; if (dead(i, o) || !view(cam, vw, vh, o.x, o.y, 24)) continue;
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
    // 換了樣子的門比屋簷高：門柱、屋簷缺口右邊的那一塊蓋在屋頂上；破了以後中間是黑的
    for (i = 0; i < q.doors.length; i++) {
      o = q.doors[i]; if (!o.art.gated) continue; a = doorNow(o, true, now); if (!a || (o.d.open && stage < 5) || faces.indexOf(o.d.id) < 0) continue;
      x = o.d.x + a.dx; y = o.d.y + a.dy; r = roofed(q, o.d.id); if (r <= 0.01 || !view(cam, vw, vh, EAVE + 20, y + 38, 50)) continue;
      var cut = EAVE - x, end = (a.img.height - o.d.h) >> 1, rest = a.img.width - cut, in2 = SILL - x, w2 = a.img.width - in2; g.globalAlpha = r;
      if (o.d.open) { g.fillStyle = HOLE; g.fillRect(SILL, o.d.y, w2 - 4, o.d.h); }
      g.drawImage(a.img, cut, 0, rest, end, EAVE, y, rest, end); g.drawImage(a.img, cut, a.img.height - end, rest, end, EAVE, y + a.img.height - end, rest, end);
      g.drawImage(a.img, in2, end, w2, o.d.h, SILL, o.d.y, w2, o.d.h);
    }
    g.globalAlpha = 1;
    // 炊煙：鍋爐、壁爐、火爐還燒著才有
    for (i = -1; i < q.roofs.length; i++) {
      r = i < 0 ? null : q.roofs[i]; if (r && (!r.ch || r.a < 0.5)) continue;
      x = r ? r.ch[0] * T : 34 * T; y = r ? r.ch[1] * T - 6 : 20.4 * T; if (!view(cam, vw, vh, x, y - 20, 60) || stage > 5 || (stage > 4 && r && r.z.id !== 'mess')) continue;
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
    veil(g, cam, vw, vh);
  }
  // 看得到的範圍：階段越後面越小（天亮的時候淡一點）。一圈漸層畫一次存起來，外面用四個長方形補滿
  var wicks = [];
  var REACH = [0, 0, 250, 205, 165, 135, 0], veils = {}, eyeAt = null;
  function veil(g, cam, vw, vh) {
    var r = REACH[stage] || 0; if (!r || !eyeAt || !light) return;
    var cv = veils[r], k = Math.max(0.3, Math.min(0.86, light.lamp * 0.86 - 0.1)), x = Math.round(eyeAt.x) - r, y = Math.round(eyeAt.y) - r, n = r * 2;
    if (!cv) { cv = veils[r] = mk(n, n); var c = ctxOf(cv), gr = c.createRadialGradient(r, r, r * 0.42, r, r, r); gr.addColorStop(0, 'rgba(6,8,15,0)'); gr.addColorStop(0.55, 'rgba(6,8,15,0.42)'); gr.addColorStop(1, 'rgba(6,8,15,1)'); c.fillStyle = gr; c.fillRect(0, 0, n, n); }
    g.globalAlpha = k; g.drawImage(cv, x, y); g.fillStyle = '#06080f';
    var L = cam.x, R = cam.x + vw, U = cam.y, D = cam.y + vh;
    if (y > U) g.fillRect(L, U, vw, y - U); if (y + n < D) g.fillRect(L, y + n, vw, D - y - n);
    var y0 = Math.max(U, y), y1 = Math.min(D, y + n); if (x > L) g.fillRect(L, y0, x - L, y1 - y0); if (x + n < R) g.fillRect(x + n, y0, R - x - n, y1 - y0);
    g.globalAlpha = 1;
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
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (!o.roof && !dead(i, o) && view(cam, vw, vh, o.x, o.y, o.r)) lampAt(o, null); }
    // 屋裡：看得到裡面的那幾間換成屋內的底色，再加屋內的燈
    for (i = 0; i < q.roofs.length; i++) { r = q.roofs[i]; if (r.a > 0.98) continue; z = r.lit; G.globalAlpha = 1 - r.a; G.fillStyle = css(light.inn); G.fillRect(z.x - cam.x, z.y - cam.y, z.w, z.h); }
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (o.roof && o.roof.a < 0.98 && !dead(i, o) && view(cam, vw, vh, o.x, o.y, o.r)) lampAt(o, o.roof); }
    // 後來才點的蠟燭（V0.24，MARK.CANDLE）：只照亮它在的那一間
    for (i = 0; i < wicks.length; i++) { o = wicks[i]; for (var wr = 0; wr < q.roofs.length; wr++) { r = q.roofs[wr]; if (r.a < 0.98 && o.x > r.z.x && o.x < r.z.x + r.z.w && o.y > r.z.y && o.y < r.z.y + r.z.h) lampAt({ x: o.x, y: o.y, r: 84, kind: 'candle', k: 7 + i }, r); } }
    wicks.length = 0;
    // 從屋裡透出來的光：南邊牆上的窗、開著的門口
    if (light.lamp > 0.6) for (i = 0; i < WINDOWS.length; i++) { o = WINDOWS[i]; if (o[2] === 'store' || (stage > 4 && o[2] !== 'mess') || !view(cam, vw, vh, o[0] * T, o[1] * T, 50)) continue; G.globalAlpha = light.lamp * 0.5; G.drawImage(glow(34, TINT.hearth), 0, 26, 68, 42, o[0] * T + 4 - 34 - cam.x, o[1] * T + 9 - cam.y, 68, 42); }
    if (light.lamp > 0.6) for (i = 0; i < q.doors.length; i++) { var d = q.doors[i].d, own = null, j; if (!d.open || d.type === 'pile' || d.type === 'drift' || d.type === 'gate') continue; for (j = 0; j < q.roofs.length; j++) if (q.roofs[j].z.doors.indexOf(d.id) >= 0) own = q.roofs[j]; if (!own || !view(cam, vw, vh, d.x, d.y, 60)) continue; G.globalAlpha = light.lamp * 0.55 * own.a; G.drawImage(glow(44, TINT.hearth), d.x + d.w / 2 - 44 - cam.x, d.y + d.h / 2 - 44 - cam.y); }
    G.globalAlpha = 1;
    g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(L, cam.x, cam.y);
    g.globalCompositeOperation = 'lighter';                   // 火本身的光暈
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (dead(i, o) || (o.roof && o.roof.a > 0.5) || !view(cam, vw, vh, o.x, o.y, 30)) continue; var hr = o.kind === 'fire' ? 34 : (o.kind === 'hearth' ? 30 : (o.kind === 'candle' || o.kind === 'post' ? 12 : 17)); g.globalAlpha = light.glow * (0.3 + 0.05 * Math.sin(now * 11 + o.k * 2)); g.drawImage(glow(hr, TINT[o.kind]), o.x - hr, o.y - hr - 2); }
    g.restore();
  }

  // 雪：跟著鏡頭繞回來的一百多片；看得到屋裡的地方不下
  function snowfall(g, cam, vw, vh, now, q) {
    var W = vw + 40, H = vh + 40, i, j, f, n = Math.min(STORM, Math.round(FLAKES * light.snow)), ins = [], z;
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

  // ================================================================ 地上的東西（劇本放的）：畫一次存起來，會動的只有熱氣
  var arts = {};
  function markArt(kind) {
    if (arts[kind]) return arts[kind];
    var cv, g, i, r, x, y;
    if (kind === MARK.BOWL) { cv = mk(12, 12); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.3)', 3, 8, 9, 3); disc(g, C.out, 5, 5, 5.2); disc(g, C.clay, 5, 5, 4.2); disc(g, '#8a5a34', 5, 5, 3); B(g, '#c08a4e', 3, 4, 2, 1); B(g, '#c08a4e', 6, 6, 1, 1); }
    else if (kind === MARK.EMPTY) { cv = mk(12, 12); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.3)', 3, 8, 9, 3); disc(g, C.out, 5, 5, 5.2); disc(g, C.clay, 5, 5, 4.2); disc(g, C.tim[0], 5, 5, 3); B(g, '#8f7350', 3, 6, 5, 1); B(g, '#8f7350', 4, 7, 3, 1); }
    else if (kind === MARK.GEAR) {                          // 靠在一起放著的大盾和長戟
      cv = mk(66, 34); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.34)', 8, 7, 27, 22);
      for (y = 0; y < 22; y++) { i = y < 3 ? 3 - y : (y > 15 ? Math.round((y - 15) * 1.3) : 0); B(g, C.out, 5 + i, 4 + y, 26 - i * 2, 1); if (y && y < 21) { B(g, C.iron[2], 6 + i, 4 + y, 24 - i * 2, 1); if (y > 2 && 20 - i * 2 > 4) B(g, y % 5 === 4 ? C.tim[0] : C.tim[2], 8 + i, 4 + y, 20 - i * 2, 1); B(g, C.iron[3], 6 + i, 4 + y, 1, 1); } }
      B(g, C.iron[2], 17, 5, 3, 19); B(g, C.iron[3], 17, 5, 1, 19); disc(g, C.out, 18, 13, 4.6); disc(g, C.iron[2], 18, 13, 3.6); B(g, C.iron[3], 16, 11, 3, 2);
      B(g, 'rgba(24,32,54,0.34)', 5, 29, 58, 3); B(g, C.out, 3, 26, 50, 4); B(g, C.tim[1], 4, 27, 48, 2); B(g, C.tim[3], 4, 27, 48, 1); B(g, C.iron[2], 22, 27, 4, 2); B(g, C.iron[2], 38, 27, 3, 2);
      B(g, C.out, 49, 25, 16, 6); B(g, C.iron[3], 50, 26, 11, 4); B(g, '#e6edf6', 50, 26, 11, 1); B(g, C.iron[3], 61, 27, 3, 2); B(g, C.out, 49, 18, 9, 8); B(g, C.iron[2], 50, 19, 7, 7); B(g, '#e6edf6', 50, 19, 7, 1);
    }
    else if (kind === MARK.DENT) {                          // 雪上坐出來的凹痕：靠牆的背、兩條腿往前伸
      cv = mk(34, 26); g = ctxOf(cv); disc(g, C.snow[1], 10, 12, 9.4, 8.4); disc(g, C.snow[0], 9, 11, 7.6, 6.6); B(g, C.snow[1], 15, 6, 13, 5); B(g, C.snow[0], 15, 6, 12, 3); B(g, C.snow[1], 15, 14, 12, 5); B(g, C.snow[0], 15, 14, 11, 3);
      for (i = 0; i < 22; i++) { var a = i / 22 * 6.28; B(g, C.snow[5], 10 + Math.cos(a) * 10.2, 12 + Math.sin(a) * 9.2, 2, 1); } B(g, C.snow[5], 28, 6, 1, 5); B(g, C.snow[5], 27, 14, 1, 5); B(g, C.slush[0], 6, 9, 5, 4);
    } else if (kind === MARK.BOOK) { cv = mk(13, 11); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.35)', 2, 3, 11, 8); B(g, C.out, 0, 0, 11, 9); B(g, '#5b3324', 1, 1, 9, 7); B(g, '#7a4a33', 1, 1, 9, 1); B(g, C.paper[1], 2, 7, 8, 1); B(g, C.gold[1], 4, 3, 3, 1); B(g, C.gold[1], 5, 4, 1, 2); }
    else if (kind === MARK.SCRAPE) { cv = mk(16, 9); g = ctxOf(cv); for (i = 0; i < 4; i++) { x = 1 + i * 3; for (y = 0; y < 8; y++) { B(g, C.straw[2], x + (y >> 1), y, 1, 1); B(g, C.tim[0], x + (y >> 1) + 1, y, 1, 1); } } }      // 木頭被刮掉一層
    else if (kind === MARK.BLOOD) { cv = mk(40, 30); g = ctxOf(cv); r = rng(66); for (y = 0; y < 30; y++) for (x = 0; x < 40; x++) { var q = Math.hypot((x - 20) / 19, (y - 15) / 14), l = 0.62 + (vn(x / 5, y / 4) - 0.5) * 0.7; if (q < l) B(g, q < l - 0.2 ? C.blood[0] : C.blood[1], x, y, 1, 1); } for (i = 0; i < 14; i++) B(g, C.blood[1], r() * 38, r() * 28, 1 + (i & 1), 1); }
    else if (kind === MARK.TABLE) { cv = mk(56, 20); g = ctxOf(cv); shadow(g, 1, 3, 52, 14, 3); box(g, 0, 2, 52, 13, [C.tim[1], C.tim[2], C.tim[3]]); for (i = 1; i < 4; i++) B(g, C.tim[1], i * 13, 3, 1, 10); B(g, C.tim[0], 1, 13, 50, 1); }
    else if (kind === MARK.CANDLE) { cv = mk(18, 16); g = ctxOf(cv); shadow(g, 2, 4, 13, 9, 2); box(g, 1, 3, 13, 9, [C.tim[1], C.tim[2], C.tim[3]]); disc(g, C.out, 8, 8, 3.4, 2.6); disc(g, C.gold[0], 8, 8, 2.4, 1.7); B(g, C.cloth[3], 7, 4, 2, 4); }      // V0.24 小凳子上的一支蠟燭
    else if (kind === MARK.STOOL) { cv = mk(18, 14); g = ctxOf(cv); shadow(g, 1, 2, 13, 9, 2); box(g, 0, 1, 13, 9, [C.tim[1], C.tim[2], C.tim[3]]); B(g, C.tim[2], 13, 2, 4, 2); B(g, C.tim[2], 13, 7, 4, 2); }
    else if (kind === MARK.PLANKS) { cv = mk(12, 52); g = ctxOf(cv); planks(g, 1, 0, 9, 52, true); for (i = 0; i < 3; i++) { B(g, C.iron[3], 3, 4 + i * 21, 1, 1); B(g, C.iron[3], 7, 4 + i * 21, 1, 1); } }
    else if (kind === MARK.GLASS) { cv = mk(14, 16); g = ctxOf(cv); glass(g, 1, 1); }
    else if (kind === MARK.STAND) {                         // 靠牆的小桌，上面一本攤開的本子
      cv = mk(24, 18); g = ctxOf(cv); shadow(g, 1, 2, 19, 12, 2); box(g, 1, 1, 19, 12, [C.tim[1], C.tim[2], C.tim[3]]); B(g, C.tim[0], 2, 11, 17, 1);
      B(g, '#4a2f22', 5, 3, 11, 7); B(g, C.paper[2], 6, 4, 4, 5); B(g, C.paper[1], 11, 4, 4, 5); for (i = 0; i < 2; i++) { B(g, '#8f8468', 6, 5 + i * 2, 3, 1); B(g, '#8f8468', 11, 5 + i * 2, 3, 1); }
    }
    else if (kind === MARK.NOTE) { cv = mk(9, 11); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.35)', 2, 3, 7, 8); paper(g, 1, 1, 7, 9); B(g, C.iron[3], 4, 1, 1, 1); }
    else if (kind === MARK.STEAM || kind === MARK.BROTH) {  // 爐上的鍋：蓋著、水滾著；打開，裡面清清的
      cv = mk(22, 18); g = ctxOf(cv); disc(g, C.out, 11, 9, 9.4, 7.4); disc(g, C.iron[1], 11, 9, 8.4, 6.4);
      if (kind === MARK.STEAM) { disc(g, C.iron[2], 11, 8, 7.6, 5.4); disc(g, C.iron[3], 10, 7, 5, 3.2); disc(g, C.iron[2], 11, 8, 4.4, 2.8); B(g, C.out, 9, 6, 4, 3); B(g, C.tim[3], 10, 6, 2, 2); }
      else { disc(g, '#26384a', 11, 9, 7, 5); disc(g, '#4f7186', 11, 9, 6, 4); disc(g, '#6f95a8', 10, 8, 4, 2.4); B(g, '#d4e6ee', 7, 7, 3, 1); B(g, '#d4e6ee', 13, 10, 2, 1); }
    }
    else if (kind === MARK.COT) {                           // 被子掀到一邊：床單平平的
      cv = mk(18, 28); g = ctxOf(cv); B(g, C.out, 1, 1, 15, 26); B(g, C.tim[1], 2, 2, 13, 24); B(g, C.cloth[1], 3, 3, 11, 22); B(g, C.cloth[2], 3, 3, 11, 1);
      B(g, C.cloth[3], 4, 19, 9, 5); B(g, C.cloth[0], 4, 24, 9, 1); B(g, C.wool[0], 11, 3, 6, 15); B(g, C.wool[1], 12, 3, 5, 14); B(g, C.wool[2], 12, 3, 1, 14);
    }
    else if (kind === MARK.SPLIT) {                         // 從中間斷掉的床板，兩邊往下塌
      cv = mk(24, 20); g = ctxOf(cv); B(g, '#120d10', 2, 6, 20, 8);
      for (i = 0; i < 3; i++) { B(g, C.tim[3], 1 + i, 3 + i * 5, 8 + (i * 5 % 4), 3); B(g, C.tim[1], 1 + i, 5 + i * 5, 8 + (i * 5 % 4), 1); B(g, C.tim[3], 14 - (i * 3 % 4), 4 + i * 5, 9, 3); B(g, C.straw[1], 9 + (i * 5 % 4), 3 + i * 5, 1, 2); B(g, C.straw[1], 13 - (i * 3 % 4), 5 + i * 5, 1, 2); }
    }
    else if (kind === MARK.AJAR || kind === MARK.SHUT || kind === MARK.LIT) {      // V0.23 牆上的窗：開著（外面的雪）、關著、裡面亮著
      cv = mk(22, 14); g = ctxOf(cv); B(g, C.out, 1, 1, 20, 11); B(g, C.tim[2], 2, 2, 18, 9); B(g, C.tim[3], 2, 2, 18, 1); B(g, C.snow[4], 1, 11, 20, 1);
      if (kind === MARK.AJAR) { B(g, '#0d1422', 4, 3, 14, 7); for (i = 0; i < 9; i++) B(g, C.snow[3 + (i % 3)], 4 + (i * 5) % 13, 3 + (i * 3) % 6, 1, 1); B(g, C.snow[5], 4, 9, 14, 1); B(g, C.tim[3], 0, 3, 3, 8); B(g, C.tim[1], 2, 3, 1, 8); B(g, C.tim[3], 19, 3, 3, 8); B(g, C.tim[1], 19, 3, 1, 8); }
      else { B(g, kind === MARK.LIT ? '#ffc76a' : '#1b2533', 4, 3, 14, 7); if (kind === MARK.LIT) { B(g, '#fff0bf', 5, 4, 5, 3); B(g, '#e79a45', 4, 9, 14, 1); } else B(g, '#33455e', 5, 4, 3, 2); B(g, C.tim[1], 10, 3, 2, 7); B(g, C.tim[1], 4, 6, 14, 1); }
    }
    else if (kind === MARK.VIALS) { cv = mk(18, 12); g = ctxOf(cv); [[1, 2, 0], [8, 1, 0], [11, 7, 1]].forEach(function (q) { var a = q[0], b = q[1]; if (q[2]) { B(g, C.out, a - 1, b - 1, 8, 5); B(g, '#7ea2a0', a, b, 6, 3); B(g, '#cfe4e0', a, b, 5, 1); B(g, C.tim[3], a - 1, b, 1, 3); } else { B(g, 'rgba(24,32,54,0.3)', a + 1, b + 2, 5, 6); B(g, C.out, a, b, 5, 7); B(g, '#7ea2a0', a + 1, b + 1, 3, 5); B(g, '#cfe4e0', a + 1, b + 1, 1, 4); B(g, C.out, a + 2, b + 2, 1, 1); } }); }
    else if (kind === MARK.ROLL || kind === MARK.WRAP) {     // 一大捲布、一小包布
      var big = kind === MARK.ROLL, lw = big ? 40 : 12; cv = mk(lw + 4, big ? 16 : 12); g = ctxOf(cv); shadow(g, 2, 3, lw - 2, big ? 9 : 6, 2);
      for (x = 0; x < lw; x++) { var hh = big ? Math.round(3.4 + 2.2 * Math.sin((x + 3) / 46 * 3.14) + (x > 8 && x < 18 ? 0.8 : 0)) : Math.round(3 + 1.6 * Math.sin(x / 11 * 3.14)), cy0 = big ? 7 : 5; B(g, C.out, x + 1, cy0 - hh - 1, 1, hh * 2 + 3); if (x && x < lw - 1) { B(g, C.cloth[1], x + 1, cy0 - hh, 1, hh * 2 + 1); B(g, C.cloth[2], x + 1, cy0 - hh, 1, hh); B(g, C.cloth[3], x + 1, cy0 - hh + 1, 1, 1); } }
      (big ? [7, 16, 26, 34] : [6]).forEach(function (n) { B(g, '#6d5a40', n, big ? 2 : 2, 1, big ? 11 : 7); });
    }
    else if (kind >= MARK.HOLE && kind <= MARK.MOUND) {      // 雪地：挖了一點、挖深了、放進去了、蓋起來了
      cv = mk(52, 28); g = ctxOf(cv); r = rng(230);
      if (kind === MARK.MOUND) { disc(g, C.snow[1], 26, 16, 21, 9); disc(g, C.snow[4], 25, 14, 20, 8); disc(g, C.snow[5], 23, 12, 14, 5); for (i = 0; i < 16; i++) B(g, C.snow[2 + (i & 1)], 8 + r() * 34, 9 + r() * 11, 2, 1); }
      else {
        for (i = 0; i < 26; i++) { var an = i / 26 * 6.283; disc(g, C.snow[i & 1 ? 5 : 4], 26 + Math.cos(an) * 21, 14 + Math.sin(an) * 9.6, 2.6 + r() * 1.4, 1.8 + r()); }
        disc(g, C.snow[0], 26, 14, 19, 8); if (kind > MARK.HOLE) { disc(g, C.dirt[0], 26, 14.4, 19.4, 8); disc(g, '#2b2620', 26, 15, 17.6, 6.6); } else disc(g, C.slush[0], 26, 15, 15, 5.6);
        if (kind === MARK.LAID) { g.drawImage(markArt(MARK.ROLL), 0, 0, 44, 16, 11, 9, 32, 12); for (i = 0; i < 12; i++) B(g, C.snow[4], 12 + r() * 28, 10 + r() * 8, 2, 1); }
      }
    }
    else if (kind === MARK.TUB || kind === MARK.TRAY) {      // 一盆熱水、一盤工具
      cv = mk(18, 15); g = ctxOf(cv);
      if (kind === MARK.TUB) { B(g, 'rgba(24,32,54,0.3)', 4, 10, 12, 4); disc(g, C.out, 8, 7, 8, 6.4); disc(g, C.iron[3], 8, 7, 7, 5.4); disc(g, '#4f7186', 8, 7, 5.6, 4); disc(g, '#7ea2b4', 7, 6, 3.6, 2.2); B(g, '#d4e6ee', 5, 5, 3, 1); }
      else { shadow(g, 1, 2, 14, 9, 2); box(g, 0, 1, 15, 10, [C.tim[1], C.tim[2], C.tim[3]]); B(g, C.cloth[2], 1, 3, 5, 6); B(g, C.iron[3], 7, 3, 5, 1); B(g, C.tim[0], 12, 3, 2, 1); B(g, C.iron[3], 7, 6, 4, 1); B(g, C.tim[3], 8, 8, 5, 2); }
    }
    else if (kind === MARK.SNOW) {                          // 一盆雪
      cv = mk(18, 15); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.3)', 4, 10, 12, 4); disc(g, C.out, 8, 7, 8, 6.4); disc(g, C.iron[3], 8, 7, 7, 5.4); disc(g, C.snow[2], 8, 7, 6, 4.4); disc(g, C.snow[4], 7.6, 6, 5, 3.4); disc(g, C.snow[5], 7, 5, 3, 1.8); B(g, C.snow[1], 9, 9, 3, 1);
    }
    else if (kind === MARK.CART) { cv = mk(38, 26); g = ctxOf(cv); B(g, 'rgba(24,32,54,0.35)', 2, 7, 35, 17); for (i = 0; i < 2; i++) { B(g, C.out, 8, 1 + i * 19, 12, 4); B(g, C.tim[0], 9, 2 + i * 19, 10, 2); } B(g, C.out, 1, 4, 26, 16); B(g, C.tim[2], 2, 5, 24, 14); for (i = 0; i < 3; i++) B(g, C.tim[1], 2, 9 + i * 4, 24, 1); for (i = 0; i < 2; i++) { B(g, C.out, 27, 5 + i * 11, 10, 3); B(g, C.tim[2], 27, 6 + i * 11, 9, 1); } B(g, C.out, 5, 7, 11, 10); B(g, '#8e8a86', 6, 8, 9, 8); B(g, '#b5b0a8', 6, 8, 9, 3); B(g, '#77736f', 6, 12, 9, 1); }      // V0.26 空的推車，布摺好放在上面
    else if (kind === MARK.BOOTS) { cv = mk(16, 14); g = ctxOf(cv); for (i = 0; i < 2; i++) { x = 1 + i * 7; y = i; B(g, 'rgba(24,32,54,0.35)', x + 1, y + 3, 6, 9); B(g, C.out, x, y, 6, 11); B(g, C.tim[1], x + 1, y + 1, 4, 9); B(g, C.tim[2], x + 1, y + 1, 2, 8); B(g, '#171018', x + 1, y + 7, 4, 3); B(g, C.cloth[1], x + 1, y + 6, 4, 1); } }      // V0.25 一雙靴子
    else if (kind === MARK.PUDDLE) { cv = mk(30, 20); g = ctxOf(cv); for (y = 0; y < 20; y++) for (x = 0; x < 30; x++) { var dd = Math.hypot((x - 13) / 14, (y - 7) / 11) + (vn(x / 4, y / 3) - 0.5) * 0.9; if (dd < 0.62) B(g, dd < 0.4 ? C.snow[5] : C.snow[3], x, y, 1, 1); } }      // 飄進來的雪
    else return null;
    return (arts[kind] = cv);
  }
  function mark(g, kind, x, y, ang, now) {
    var cv = markArt(kind), i; if (!cv) return;
    if (ang) { g.save(); g.translate(x, y); g.rotate(ang); g.drawImage(cv, -(cv.width >> 1), -(cv.height >> 1)); g.restore(); } else g.drawImage(cv, x - (cv.width >> 1), y - (cv.height >> 1));
    if (kind === MARK.CANDLE && set) { wicks.push({ x: x, y: y - 4 }); var wf = set.flame.candle, wn = Math.floor(now * 5) % wf.n; g.drawImage(wf.img, wn * wf.w, 0, wf.w, wf.h, x - (wf.w >> 1), y - 4 - wf.h + 1, wf.w, wf.h); }
    if (kind === MARK.TUB) for (i = 0; i < 3; i++) { var tq = Math.floor((now * 0.6 + i / 3) % 1 * 6); if (tq < 5) B(g, 'rgba(223,232,240,' + (0.5 - tq * 0.09) + ')', x - 3 + i * 3 + [0, 1, 1, 0, -1][tq], y - 4 - tq * 3, 2, 2); }      // 熱氣：一格一格往上
    if (kind === MARK.AJAR) for (i = 0; i < 5; i++) { var aq = Math.floor((now * 0.5 + i * 0.37) % 1 * 9); B(g, C.snow[5], x - 6 + (i * 5) % 13 + [0, 1, 1, 2, 3, 3, 4, 4, 5][aq], y + 3 + aq * 3, 1, 1); }      // 雪飄進來
    if (kind === MARK.STEAM || kind === MARK.BROTH) for (i = 0; i < 6; i++) { var u = (now * 0.5 + i / 6) % 1; g.globalAlpha = (1 - u) * 0.42; g.fillStyle = '#dfe8f0'; g.fillRect(Math.round(x - 6 + i * 2.4 + Math.sin(now * 2.2 + i * 1.7) * 2.4 * u), Math.round(y - 5 - u * 20), 2 + Math.round(u * 3), 2 + Math.round(u * 2)); }
    if (kind === MARK.BOWL) for (i = 0; i < 3; i++) { var k = (now * 0.42 + i / 3) % 1; g.globalAlpha = (1 - k) * 0.5; g.fillStyle = '#eef4fb'; g.fillRect(Math.round(x - 1 + Math.sin(now * 2 + i * 2.4) * 1.8 * k + i - 1), Math.round(y - 3 - k * 11), 1 + (k > 0.4 ? 1 : 0), 2); }
    g.globalAlpha = 1;
  }

  // 屋裡亮著的窗，從外面看（V0.23）：牆邊一條亮的、地上一片往外散開的光
  function gleam(g, x, y, now) {
    var D = [[0, -1], [1, 0], [0, 1], [-1, 0]], i, j, d = null, n, fl = Math.floor(now * 3) % 5 === 0 ? 1 : 0;
    for (n = 4; n < 26 && !d; n += 2) for (i = 0; i < 4; i++) if (!PA.Frontier.covered(x + D[i][0] * n, y + D[i][1] * n)) { d = D[i]; break; } if (!d) return; x += d[0] * n; y += d[1] * n;
    var put = function (c, a, b, w, h) { if (d[0]) B(g, c, d[0] > 0 ? x + a : x - a - h, y + b, h, w); else B(g, c, x + b, d[1] > 0 ? y + a : y - a - h, w, h); };      // a 往外、b 沿著牆
    for (j = 0; j < 7; j++) put('rgba(255,190,96,' + (0.34 - j * 0.045 - fl * 0.02) + ')', j * 3, -8 - j * 2, 16 + j * 4, 3);
    put(C.out, -6, -8, 16, 6); put('#ffc76a', -5, -7, 14, 4); put('#fff0bf', -5, -6, 5, 2); put(C.tim[1], -5, -1, 2, 4);
  }
  PA.Frontier = {
    gleam: gleam,
    C: C, LIGHTS: LIGHTS,
    layer: function (map, st) { var k = st || stage, L = layers[k]; if (!L || L.src !== map) L = layers[k] = { src: map, canvas: build(map, k) }; return L.canvas; },
    prepare: prepare,
    setStage: function (n) { stage = Math.max(1, Math.min(6, n || 1)); },
    stage: function () { return stage; },
    setLight: setLight, light: function () { return light; },
    update: update, ground: ground, over: over,
    // 這個位置現在蓋在屋頂底下、看不到
    covered: function (x, y) { for (var i = 0; set && i < set.roofs.length; i++) { var r = set.roofs[i], z = r.z; if (r.a > 0.5 && x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return true; } return false; },
    puff: function (x, y) { burst(x, y, 26, 'snow'); }, flare: function (x, y) { burst(x, y, 24, 'spark'); }, splinter: function (x, y, n) { burst(x, y, n || 22, 'chip'); },
    setFaces: function (l) { faces = l || []; },
    // 提早熄掉的燈（第幾盞）；腳印特別大的那個人 [編號, 大小]
    setOut: function (l) { out = {}; (l || []).forEach(function (i) { out[i] = 1; }); }, isOut: function (i) { return !!PA.MAP.lamps[i] && dead(i, PA.MAP.lamps[i]); },
    setFeet: function (q) { feet = q || null; },
    lampAt: function (i) { return PA.MAP.lamps[i]; },
    trail: function (pts, big, more) {
      var q = PA.MAP && PA.MAP.theme === 'pass' ? prepare(PA.MAP) : null, i, k, side = 1; if (!q) return;
      if (!more) q.trails = [];
      for (i = 0; i + 3 < pts.length; i += 2) { var dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1], d = Math.hypot(dx, dy), a = Math.atan2(dy, dx); for (k = 0; k < d; k += big ? 7 + big * 2 : 7) { side = -side; q.trails.push({ x: Math.round(pts[i] + dx * k / d - Math.sin(a) * 2.6 * side), y: Math.round(pts[i + 1] + dy * k / d + Math.cos(a) * 2.6 * side + 4), h: Math.abs(Math.cos(a)) > 0.7, d: Math.abs(Math.cos(a)) > 0.7 ? (dx > 0 ? 1 : -1) : (dy > 0 ? 1 : -1), big: big || 0 }); } }
    },
    mark: mark,
    reset: function () { faces = []; out = {}; feet = null; eyeAt = null; if (set) { set.prints = []; set.trails = []; set.pn = 0; set.bits = []; set.gait = {}; } },
    // 測試、除錯用：每間屋頂現在多透明
    debug: function () { var o = {}; if (set) set.roofs.forEach(function (r) { o[r.z.id] = Math.round(r.a * 100) / 100; }); return { roofs: o, prints: set ? set.prints.length : 0, stage: stage, light: light }; }
  };
})();
