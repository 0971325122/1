/*
 * PIXEL ARENA - 東京（V0.60）的像素圖：街道、地鐵站、東京塔展望台、電車裡、塔下的整座城市、電車、螢幕看板、撐傘的人
 *
 * 只算像素，不碰 canvas，Node 也能載入（tools/map-tokyo.js 畫俯視圖）。放到畫面上的是 public/js/tokyo.js。
 * 每一個函式回傳 { w, h, d（RGBA） }，有 ax、ay 的話是對準位置的那一點。
 *   paint(map, 第幾層)  → 多 glow（會閃的招牌 [x, y, w, h, 顏色]）、red（屋頂的紅色航空燈 [x, y]）、screens（四面大螢幕）
 * 打光：先照材質上色，再乘上「環境光＋每一盞燈」；濕的地面另外把燈的顏色往下拉長，變成倒影。店名、廣告都是自己編的。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.TokyoArt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var T = 16, TAU = Math.PI * 2;
  function hx(s) { var v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function pal() { return Array.prototype.map.call(arguments, hx); }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, y, s) { var fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v; }
  function step(P, v) { return P[Math.max(0, Math.min(P.length - 1, Math.floor(v * P.length)))]; }

  var INK = [9, 9, 18], ROAD = pal('#2a2c3d', '#313447', '#393c51', '#43465c'), WALKW = pal('#454a5e', '#50556a', '#5b6177', '#6a7087'), PLAZA = pal('#50505f', '#5d5d6d', '#6b6a7a', '#7b7a8a'), LANE = pal('#3a3743', '#46424e', '#524d59', '#625c66'),
    WOODF = pal('#5c3d28', '#6e4a30', '#81583a', '#966a48'), TILEF = pal('#8f97a8', '#a3abbb', '#b8c0ce', '#ccd3de'), CARPET = pal('#2a1f4a', '#35285c', '#42326f', '#5a4590'), GRASS = pal('#27382c', '#2f4433', '#39513c', '#466048'), SAND = pal('#5f5d58', '#6c6a64', '#7a7770', '#8a877e'),
    STONE = pal('#6b6e74', '#7a7d84', '#8a8e95', '#9da1a8'), ROOF = pal('#171a29', '#1d2132', '#242940', '#2f3550'), FACE = pal('#232638', '#2d3147', '#3a3f59', '#4a506e'), RED = pal('#5c1a18', '#8e2a20', '#c4402a', '#ee6a3c', '#ffa063'), STEEL = pal('#3a3f4c', '#4b5160', '#5f6676', '#798192', '#9aa2b2'),
    PLAT = pal('#6e7280', '#7b7f8d', '#898d9b', '#9a9eab'), BALL = pal('#262329', '#312d33', '#3d383e', '#4b454a'), WOOD = pal('#2f1d15', '#47291b', '#643c26', '#855537'), GOLD = pal('#6e4a1e', '#a5762c', '#e0b04a', '#ffe08a'), PAPER = pal('#b8b1a0', '#dcd5c2', '#f3eddc');
  var NEON = { pink: [255, 74, 150], cyan: [70, 226, 255], amber: [255, 176, 64], red: [255, 70, 56], lime: [150, 255, 120], violet: [170, 110, 255], white: [224, 236, 255], blue: [80, 130, 255] }, NK = ['pink', 'cyan', 'amber', 'violet', 'lime', 'blue', 'red'];
  // 5×5 的字（自己編的店名用）
  var GL = { ネ: '..#..#####...#.#####..#..', コ: '#####....#....#....#####', マ: '#####....#.#.#...#.....#.', ル: '.#.#..#.#..#.#.##.##..##.', ヨ: '#####....#.####....######', ユ: '####....#....#....#.#####', メ: '...#.#..#..##...##..#...#'.replace(/ /g, ''), ホ: '..#..#####..#..#.#.##.#.#', シ: '##...##..#....#...#.###..', ラ: '.###......#####....#..##.', オ: '...#.#####..##..#.#.#..#.', ケ: '.#....#####..#...#...#...', ノ: '....#....#...#...#...#...', タ: '..###..#.####.#...#...#..', 夢: '#########.#####..#.#.##..', 酒: '#.####.#.#.####.####..#.#'.slice(0, 25), 本: '..#..#####.###.#.#.#..#..', 湯: '#.###..###.####..#.##.#.#', 夜: '#####.##...#####..#.##..#' };
  GL['メ'] = '....##..#..##...##..#....'; GL['ー'] = '..........#####..........';

  function Pix(w, h) {
    var d = new Uint8ClampedArray(w * h * 4);
    var P = { w: w, h: h, d: d,
      put: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = a === undefined ? 255 : a; },
      mix: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; if (!d[k + 3]) return; d[k] += (q[0] - d[k]) * a; d[k + 1] += (q[1] - d[k + 1]) * a; d[k + 2] += (q[2] - d[k + 2]) * a; },
      add: function (x, y, q, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var k = (y * w + x) * 4; if (!d[k + 3]) return; d[k] += q[0] * a; d[k + 1] += q[1] * a; d[k + 2] += q[2] * a; },
      rect: function (x, y, a, b, q, al) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) P.put(x + i, y + j, q, al); },
      shade: function (x, y, a, b, s) { for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) P.mix(x + i, y + j, INK, s); },
      disc: function (cx, cy, r, f) { for (var j = -Math.ceil(r); j <= r; j++) for (var i = -Math.ceil(r); i <= r; i++) { var q = i * i + j * j; if (q <= r * r) f(cx + i, cy + j, Math.sqrt(q) / r, i, j); } },
      line: function (x0, y0, x1, y1, q, al) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) P.put(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, q, al); },
      word: function (s, x, y, q, down) { for (var n = 0; n < s.length; n++) { var g = GL[s[n]]; if (!g) continue; for (var i = 0; i < 25; i++) if (g[i] === '#') P.put(x + (down ? 0 : n * 6) + i % 5, y + (down ? n * 6 : 0) + (i / 5 | 0), q); } }
    };
    return P;
  }
  // 燈：兩個像素一格累加，最後乘上去
  function Light(w, h, amb) {
    var W = Math.ceil(w / 2), H = Math.ceil(h / 2), b = new Float32Array(W * H * 3), i; for (i = 0; i < W * H; i++) { b[i * 3] = amb[0]; b[i * 3 + 1] = amb[1]; b[i * 3 + 2] = amb[2]; }
    return { add: function (cx, cy, r, a, q, sy) { cx /= 2; cy /= 2; r /= 2; sy = sy || 1; for (var y = Math.max(0, Math.floor(cy - r * sy)); y <= Math.min(H - 1, cy + r * sy); y++) for (var x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) { var dx = x - cx, dy = (y - cy) / sy, k = 1 - Math.sqrt(dx * dx + dy * dy) / r; if (k <= 0) continue; k = k * k * a; var j = (y * W + x) * 3; b[j] += q[0] / 255 * k; b[j + 1] += q[1] / 255 * k; b[j + 2] += q[2] / 255 * k; } },
      done: function (P) { var d = P.d; for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var k = (y * w + x) * 4, j = ((y >> 1) * W + (x >> 1)) * 3, n = 1 + (((x * 7 + y * 13) & 7) - 3.5) * 0.012; if (!d[k + 3]) continue; d[k] *= b[j] * n; d[k + 1] *= b[j + 1] * n; d[k + 2] *= b[j + 2] * n; } } };
  }

  // ================================================================== 共用：一層的底
  function base(map, fi, P, wet) {
    var F = map.tokyo.floors[fi], ox = F.x, oy = F.y, put = P.put, x, y, k, c;
    function tile(tx, ty) { var r = map.tiles[ty]; return r && r[tx] !== undefined && tx >= F.x0 && tx <= F.x1 && ty >= F.y0 && ty <= F.y1 ? r[tx] : 'X'; }
    for (y = 0; y < P.h; y++) for (x = 0; x < P.w; x++) {
      var wx = x + ox, wy = y + oy, tx = wx >> 4, ty = wy >> 4, ch = tile(tx, ty), lx = wx & 15, ly = wy & 15, n = noise(wx, wy, 17) * 0.6 + noise(wx + 500, wy, 5) * 0.4, s = hash(wx, wy);
      if (ch === 'V' || ch === 'X' || ch === '#') continue;      // 半空留透明
      if (ch === '.') { c = step(ROAD, 0.1 + n * 0.62 + s * 0.16); if (Math.abs(noise(wx, wy, 46) - 0.5) < 0.006) c = ROAD[0]; }
      else if (ch === ':') { c = step(WALKW, 0.1 + n * 0.45 + s * 0.12 + hash(wx >> 3, wy >> 3) * 0.2); if ((wx & 7) === 0 || (wy & 7) === 0) c = WALKW[0]; for (k = 0; k < 4; k++) if (tile(tx + [-1, 1, 0, 0][k], ty + [0, 0, -1, 1][k]) === '.' && [lx, 15 - lx, ly, 15 - ly][k] < 2) c = [lx, 15 - lx, ly, 15 - ly][k] ? WALKW[1] : WALKW[3]; }
      else if (ch === '+') { c = step(PLAZA, 0.15 + n * 0.4 + hash(wx >> 4, wy >> 4) * 0.25); if (lx === 0 || ly === 0) c = PLAZA[0]; }
      else if (ch === 'i') { k = (wy >> 3); var q0 = (wx + (k & 1) * 5) % 11; c = step(LANE, 0.1 + n * 0.4 + hash((wx + (k & 1) * 5) / 11 | 0, k) * 0.4); if (q0 === 0 || (wy & 7) === 0) c = LANE[0]; }
      else if (ch === '_') { k = wy >> 2; c = WOODF[Math.floor(hash(k, (wx + k * 17) / 34 | 0) * 2.8) + (s > 0.9 ? 1 : 0)]; if ((wy & 3) === 3) c = WOODF[0]; }
      else if (ch === 'v') { c = TILEF[((tx + ty) & 1) + (n > 0.6 ? 1 : 0)]; if (lx === 0 || ly === 0) c = TILEF[0]; if (((lx * 3 + ly) % 19) === 0 && n > 0.62) c = TILEF[3]; }
      else if (ch === 'e') { c = step(CARPET, 0.15 + n * 0.5 + s * 0.12); if (((wx * 3 + wy * 5) % 47) < 2) c = [hx('#c74a94'), hx('#3fa9c4'), hx('#d8a23c')][(wx + wy) % 3]; }
      else if (ch === 'g') c = step(GRASS, 0.1 + n * 0.6 + s * 0.25);
      else if (ch === 's') { c = step(SAND, 0.1 + n * 0.5 + s * 0.35); if ((wy + Math.round(Math.sin(wx / 23) * 2)) % 6 === 0) c = SAND[0]; }
      else if (ch === 'n') { k = wy >> 3; c = step(STONE, 0.15 + n * 0.4 + hash(tx, k) * 0.35); if ((wx + (k & 1) * 8) % 16 === 0 || (wy & 7) === 0) c = STONE[0]; }
      else if (ch === 'k') c = STEEL[1];
      else if (ch === 'p') { c = step(PLAT, 0.2 + n * 0.35 + hash(tx, ty) * 0.15); if (lx === 0 || ly === 0) c = PLAT[0]; }
      else if (ch === 'y') { c = step(PLAT, 0.2 + n * 0.35); var up = tile(tx, ty + 1) === 'r' || tile(tx, ty + 1) === '~' || tile(tx, ty + 1) === 'b' || ty < map.tokyo.train.y0, e = up ? 15 - ly : ly; if (e < 2) c = PAPER[2]; else if (e >= 4 && e < 10) c = ((lx & 3) === 1 && (ly & 3) === 1) ? hx('#a8801c') : hx('#e2b32e'); }
      else if (ch === 'r') { k = wy - map.tokyo.train.y0 * T; c = step(BALL, 0.1 + n * 0.5 + s * 0.35); if (wx % 9 < 4 && k > 12 && k < 52) c = step(WOOD, 0.25 + s * 0.3); [18, 45].forEach(function (r) { if (k === r || k === r + 1) c = k === r ? STEEL[4] : STEEL[2]; if (k === r + 2) c = INK; }); if (k > 29 && k < 33) c = step(pal('#1a1620', '#241f2a'), n); }
      else if (ch === 'b') { c = STEEL[(wy >> 2) & 1 ? 2 : 3]; if ((wx + wy) % 8 === 0) c = STEEL[1]; if (lx === 0) c = STEEL[1]; }
      else if (ch === 'o') { k = Math.sqrt(Math.pow(wx - map.tokyo.fall.tx, 2) + Math.pow(wy - map.tokyo.fall.ty, 2)); c = step(pal('#4a4652', '#58535f', '#67616d', '#77707c'), 0.15 + n * 0.4 + ((k / 20 | 0) & 1) * 0.22); if (Math.abs(k % 20) < 1) c = GOLD[0]; }
      else if (ch === 'w') { var g = (lx + ly) % 6 === 0 || (lx - ly + 16) % 6 === 0; c = g ? STEEL[2] : STEEL[0]; if (s > 0.93) c = STEEL[1]; for (k = 0; k < 4; k++) { var o = tile(tx + [-1, 1, 0, 0][k], ty + [0, 0, -1, 1][k]), e2 = [lx, 15 - lx, ly, 15 - ly][k]; if (o === 'V' && e2 < 4) c = e2 === 0 ? RED[4] : e2 < 3 ? RED[2] : RED[0]; } }
      else if (ch === 'c') { c = step(pal('#4a5668', '#556276', '#617084'), 0.2 + n * 0.5); if (lx === 0 || ly === 7) c = hx('#3f4a5b'); }
      else if (ch === '~') c = STEEL[0]; else c = STEEL[1];
      put(x, y, c);
    }
    return { tile: tile, ox: ox, oy: oy, F: F };
  }
  // 建築的屋頂與朝南的牆面
  function walls(P, B, map, face) {
    var F = B.F, x, y, i, j; for (y = F.y0; y <= F.y1; y++) for (x = F.x0; x <= F.x1; x++) {
      var c = B.tile(x, y); if (c !== '#' && c !== 'X' || c === 'X' && F.look === 2) continue; var X = x * T - B.ox, Y = y * T - B.oy, dn = 'X#'.indexOf(B.tile(x, y + 1)) >= 0, up = 'X#'.indexOf(B.tile(x, y - 1)) >= 0, lf = 'X#'.indexOf(B.tile(x - 1, y)) >= 0, rt = 'X#'.indexOf(B.tile(x + 1, y)) >= 0;
      for (j = 0; j < 16; j++) for (i = 0; i < 16; i++) { var q = step(c === 'X' ? pal('#0c0e18', '#101321', '#151928') : ROOF, 0.2 + noise(X + i, Y + j, 11) * 0.45 + hash(X + i, Y + j) * 0.12); if (!dn && j >= 7) q = j === 7 ? FACE[3] : (((X + i) % 8 < 5 && j > 8 && j < 13) ? (hash((X + i) >> 3, y) > 0.55 ? face : FACE[0]) : FACE[1]); P.put(X + i, Y + j, q); }
      if (!up) P.rect(X, Y, 16, 1, ROOF[3]); if (!lf) P.rect(X, Y, 1, 16, ROOF[3]); if (!rt) P.rect(X + 15, Y, 1, 16, ROOF[3]); if (!dn) { P.rect(X, Y + 15, 16, 1, INK); P.shade(X, Y + 16, 16, 5, 0.4); }
      if (!rt) P.shade(X + 16, Y, 3, 16, 0.25);
    }
  }
  function box(P, o, q, top, lo) { P.shade(o.x + 2, o.y + o.h, o.w, 3, 0.45); P.rect(o.x, o.y, o.w, o.h, INK); P.rect(o.x + 1, o.y + 1, o.w - 2, o.h - 2, q); if (top) P.rect(o.x + 1, o.y + 1, o.w - 2, 1, top); if (lo) P.rect(o.x + 1, o.y + o.h - 2, o.w - 2, 1, lo); }

  // ---- 擺設。L(x, y, r, a, 顏色) = 加一盞燈 ----
  function props(P, B, map, L) {
    map.objects.forEach(function (o0, no) {
      if (map.floorOf(o0.x + o0.w / 2, o0.y + o0.h / 2) !== B.F.look && map.tokyo.floors[map.floorOf(o0.x + o0.w / 2, o0.y + o0.h / 2)] !== B.F) return;
      var o = { x: o0.x - B.ox, y: o0.y - B.oy, w: o0.w, h: o0.h, v: o0.v }, cx = o.x + o.w / 2, cy = o.y + o.h / 2, wide = o.w >= o.h, k, j, a, C, R = P.rect, len = wide ? o.w : o.h;
      switch (o0.type) {
        case 'taxi': C = [pal('#c98a1e', '#efb53a', '#ffd873'), pal('#2c6e58', '#3c8f72', '#66b897'), pal('#8c93a4', '#b9c0ce', '#dfe5ee'), pal('#40465c', '#565e78', '#7a839e')][o.v % 4]; P.shade(o.x + 2, o.y + o.h - 1, o.w, 5, 0.5);
          for (j = 0; j < o.h; j++) for (k = 0; k < o.w; k++) { a = wide ? [k, j, o.w, o.h] : [j, k, o.h, o.w]; if ((a[0] < 2 || a[0] > a[2] - 3) && (a[1] < 1 || a[1] > a[3] - 2)) continue; var glass = (a[0] > 6 && a[0] < 10 || a[0] > a[2] - 9 && a[0] < a[2] - 5) && a[1] > 1 && a[1] < a[3] - 2; P.put(o.x + k, o.y + j, a[1] === 0 || a[1] === a[3] - 1 || a[0] === 0 || a[0] === a[2] - 1 ? INK : glass ? hx('#22344f') : a[1] < 3 ? C[2] : a[1] > a[3] - 4 ? C[0] : C[1]); }
          if (wide) { R(o.x + 13, o.y + 5, 5, 4, PAPER[2]); R(o.x + 1, o.y + 2, 1, 3, NEON.white); R(o.x + 1, o.y + 9, 1, 3, NEON.white); R(o.x + 28, o.y + 2, 1, 3, NEON.red); R(o.x + 28, o.y + 9, 1, 3, NEON.red); L(o.x - 8, cy, 44, 0.8, [255, 236, 190]); L(o.x + 34, cy, 26, 0.6, NEON.red); } else { R(o.x + 5, o.y + 13, 4, 5, PAPER[2]); R(o.x + 2, o.y + 1, 3, 1, NEON.white); R(o.x + 9, o.y + 1, 3, 1, NEON.white); R(o.x + 2, o.y + 28, 3, 1, NEON.red); R(o.x + 9, o.y + 28, 3, 1, NEON.red); L(cx, o.y - 8, 44, 0.8, [255, 236, 190]); } break;
        case 'vend': box(P, o, [hx('#c2382f'), hx('#2f62b8'), hx('#d9dee8')][o.v % 3], null, INK); for (k = 2; k < len - 3; k += 4) { if (wide) { R(o.x + k, o.y + 3, 3, 3, [NEON.lime, NEON.amber, NEON.cyan, NEON.pink][(k / 4 | 0) % 4]); R(o.x + k, o.y + 7, 3, 1, PAPER[2]); } else R(o.x + 3, o.y + k, 3, 3, [NEON.lime, NEON.amber, NEON.cyan, NEON.pink][(k / 4 | 0) % 4]); } L(cx, cy + 14, 52, 1, [200, 226, 255]); break;
        case 'arcade': C = NEON[NK[no % NK.length]]; box(P, o, hx('#1c1830'), hx('#4a3d78')); for (k = 2; k + 8 < len; k += 11) { C = NEON[NK[(no + k) % NK.length]]; if (wide) { R(o.x + k, o.y + 2, 9, 6, hx('#0a1022')); R(o.x + k + 1, o.y + 3, 7, 4, C); R(o.x + k + 2 + k % 4, o.y + 4, 2, 2, NEON.white); R(o.x + k, o.y + 9, 9, 2, hx('#39305e')); P.put(o.x + k + 2, o.y + 9, NEON.red); P.put(o.x + k + 6, o.y + 9, NEON.amber); } else { R(o.x + 3, o.y + k, 7, 8, hx('#0a1022')); R(o.x + 4, o.y + k + 1, 5, 6, C); R(o.x + 5, o.y + k + 2 + k % 3, 2, 2, NEON.white); } L(o.x + (wide ? k + 4 : 6), o.y + (wide ? 12 : k + 4), 34, 0.75, C); } break;
        case 'claw': box(P, o, hx('#e86aa6'), hx('#ffc1dc')); R(o.x + 3, o.y + 3, 10, 9, hx('#a9d8f0')); for (k = 0; k < 7; k++) R(o.x + 4 + k % 4 * 2, o.y + 7 + (k >> 2) * 2, 2, 2, NEON[NK[k]]); L(cx, cy, 36, 0.8, NEON.pink); break;
        case 'counter': box(P, o, hx('#dfe3ea'), PAPER[2], hx('#9aa2b2')); for (k = 4; k < len - 6; k += 9) { C = [hx('#c9a24a'), hx('#5b7bb5'), hx('#b55b6e'), hx('#4d8f7a')][(k + no) % 4]; if (wide) R(o.x + k, o.y + 4, 5, 5, C); else R(o.x + 4, o.y + k, 5, 5, C); } L(cx, cy, 60, 0.55, [255, 244, 220]); break;
        case 'shelf': case 'fridge': case 'rack': box(P, o, o0.type === 'fridge' ? hx('#c8e4f0') : hx('#77808f'), PAPER[2]); for (j = 2; j < o.h - 3; j += 4) for (k = 2; k < o.w - 3; k += 3) R(o.x + k, o.y + j, 2, 3, [hx('#d8574a'), hx('#e8b44a'), hx('#4a9ad8'), hx('#5ab87a'), hx('#e8e4dc'), hx('#a06ac8')][Math.floor(hash(k + no * 31, j) * 6)]); if (o0.type === 'fridge') L(cx, cy + 10, 60, 0.7, [190, 232, 255]); break;
        case 'bar': box(P, o, WOOD[2], WOOD[3], WOOD[0]); for (k = 5; k < len - 5; k += 10) { a = wide ? [o.x + k, o.y + 5] : [o.x + 5, o.y + k]; if (hash(k, no) > 0.45) { P.disc(a[0], a[1], 2.4, function (x, y, q) { P.put(x, y, q > 0.7 ? hx('#8c2f2a') : PAPER[1]); }); } else R(a[0], a[1] - 2, 2, 4, hx('#6fa06a')); } L(cx, cy + 6, 58, 0.6, [255, 178, 96]); break;
        case 'stool': P.shade(o.x + 1, o.y + o.h - 2, o.w, 4, 0.4); P.disc(cx, cy, 6.5, function (x, y, q) { P.put(x, y, q > 0.86 ? INK : q > 0.6 ? WOOD[2] : hx('#a83a34')); }); break;
        case 'planter': box(P, o, hx('#565c6e'), hx('#7d8498')); for (k = 3; k < len - 3; k += 4) P.disc(wide ? o.x + k : cx, wide ? cy - 1 : o.y + k, 3.2, function (x, y) { if (hash(x, y) > 0.2) P.put(x, y, step(GRASS, 0.3 + hash(x * 3, y) * 0.7)); }); break;
        case 'sign': box(P, o, hx('#171a2c'), hx('#444b68')); C = o.v ? NEON.cyan : NEON.pink; P.word(o.v ? 'ヨルオケ' : 'ホシメン', o.x + 3, o.y + 4, C, true); L(cx, cy, 58, 0.9, C); break;
        case 'kiosk': box(P, o, hx('#e8ebf2'), PAPER[2], hx('#a0a8ba')); R(o.x + 3, o.y + 12, 18, 6, hx('#2c4a86')); R(o.x + 10, o.y + 4, 4, 4, NEON.red); L(cx, cy + 14, 56, 0.9, NEON.red); break;
        case 'barrier': box(P, o, hx('#d8dce6'), PAPER[2]); for (k = 2; k < len - 2; k += 5) { if (wide) R(o.x + k, o.y + 1, 2, o.h - 2, NEON.red); else R(o.x + 1, o.y + k, o.w - 2, 2, NEON.red); } break;
        case 'pole': P.shade(o.x + 3, o.y + 6, 10, 4, 0.4); P.disc(cx, cy, 4, function (x, y, q, dx) { P.put(x, y, q > 0.85 ? INK : dx < 0 ? STEEL[4] : STEEL[2]); }); L(cx, cy + 10, 74, 0.75, [255, 214, 150]); break;
        case 'bench': box(P, o, WOOD[2], WOOD[3], WOOD[0]); break;
        case 'crate': box(P, o, hx('#c9a23a'), hx('#f0cf6a'), hx('#7a5c18')); for (k = 2; k < 10; k += 3) for (j = 2; j < 10; j += 3) R(o.x + k, o.y + j, 2, 2, hx('#5a3c1c')); break;
        case 'bin': box(P, o, hx('#4c5a78'), hx('#7888aa')); P.disc(cx, cy, 3, function (x, y) { P.put(x, y, INK); }); break;
        case 'bike': for (k = 0; k < 2; k++) P.disc(wide ? o.x + 5 + k * 15 : cx, wide ? cy : o.y + 5 + k * 15, 4.6, function (x, y, q) { if (q > 0.72) P.put(x, y, STEEL[3]); }); if (wide) { P.line(o.x + 5, cy, o.x + 20, cy - 1, NEON.red); P.line(o.x + 20, cy - 4, o.x + 20, cy + 4, STEEL[4]); R(o.x + 8, cy - 2, 4, 3, WOOD[0]); } else { P.line(cx, o.y + 5, cx, o.y + 20, NEON.cyan); P.line(cx - 4, o.y + 20, cx + 4, o.y + 20, STEEL[4]); } break;
        case 'tree': P.shade(o.x + 2, o.y + 6, o.w + 4, o.h, 0.3); P.disc(cx, cy, o.w / 2 + 3, function (x, y, q, dx, dy) { if (hash(x, y) > q * q * 0.55) P.put(x, y, o.v >= 2 && hash(x >> 1, y >> 1) > 0.72 ? hx('#e6a3bd') : step(GRASS, 0.55 - (dx + dy) / o.w * 0.7 + hash(x, y * 3) * 0.3)); }); break;
        case 'ac': box(P, o, hx('#9aa3b4'), hx('#c7cedb')); P.disc(cx, cy, 4, function (x, y, q) { P.put(x, y, q > 0.8 || hash(x, y) > 0.6 ? STEEL[1] : INK); }); break;
        case 'lantern': P.shade(o.x + 2, o.y + 8, 10, 5, 0.4); R(o.x, o.y, 10, 10, INK); R(o.x + 1, o.y + 1, 8, 8, STONE[2]); R(o.x + 1, o.y + 1, 8, 1, STONE[3]); R(o.x + 3, o.y + 3, 4, 4, NEON.amber); P.put(o.x + 4, o.y + 4, PAPER[2]); L(cx, cy + 4, 60, 0.95, [255, 176, 90]); break;
        case 'offer': box(P, o, WOOD[1], WOOD[3]); for (k = 3; k < 16; k += 3) R(o.x + k, o.y + 3, 1, 4, GOLD[1]); break;
        case 'basin': box(P, o, STONE[1], STONE[3]); R(o.x + 3, o.y + 3, 14, 7, hx('#2f5a78')); R(o.x + 5, o.y + 4, 5, 1, hx('#8fc4dc')); break;
        case 'pillar': P.shade(o.x + 2, o.y + 10, 12, 7, 0.45); box(P, o, hx('#c9ced8'), PAPER[2], STEEL[3]); R(o.x + 1, o.y + 5, 10, 3, hx('#2f8f7a')); break;
        case 'board': box(P, o, INK, STEEL[2]); R(o.x + 3, o.y + 3, 12, 2, NEON.amber); R(o.x + 3, o.y + 6, 18, 1, NEON.lime); L(cx, cy + 8, 40, 0.5, NEON.amber); break;
        case 'scope': P.disc(cx, cy, 4.4, function (x, y, q) { P.put(x, y, q > 0.8 ? INK : q > 0.45 ? STEEL[4] : hx('#2a5a7a')); }); break;
        case 'beam': box(P, o, RED[2], RED[4], RED[0]); P.line(o.x + 2, o.y + 2, o.x + 11, o.y + 11, RED[1]); P.line(o.x + 11, o.y + 2, o.x + 2, o.y + 11, RED[1]); break;
        case 'supply': break;
        default: box(P, o, STEEL[2], STEEL[4], STEEL[0]);
      }
    });
  }

  // 踏板：樓梯一階一階、電梯是亮著的轎廂、手扶梯有黃邊
  function pads(P, B, map, L) {
    map.tokyo.links.forEach(function (l) {
      if (map.tokyo.floors[l.f] !== B.F) return; var x = l.x - B.ox, y = l.y - B.oy, k, c = l.f === 0 ? (l.wait || l.id === 'steps' ? NEON.red : NEON.cyan) : NEON.lime, ver = Math.abs(l.land.y - l.cy) > Math.abs(l.land.x - l.cx), s = ver ? Math.sign(l.cy - l.land.y) : Math.sign(l.cx - l.land.x);
      if (l.kind === 'lift') { P.rect(x, y, 32, 32, INK); P.rect(x + 2, y + 2, 28, 28, hx('#b9c2d2')); for (k = 5; k < 28; k += 6) P.rect(x + k, y + 3, 1, 26, hx('#97a1b4')); P.rect(s > 0 ? x : x + 29, y, 3, 32, GOLD[2]); }
      else for (k = 0; k < 32; k++) { var q = s > 0 ? k : 31 - k, v = q % 5 === 0 ? (l.kind === 'escal' ? GOLD[2] : PAPER[1]) : step(STEEL, 0.75 - q / 46); if (ver) P.rect(x, y + k, 32, 1, v); else P.rect(x + k, y, 1, 32, v); }
      if (l.kind !== 'lift') { if (ver) { P.rect(x, y, 2, 32, c); P.rect(x + 30, y, 2, 32, c); } else { P.rect(x, y, 32, 2, c); P.rect(x, y + 30, 32, 2, c); } } L(x + 16, y + 16, 66, 1.1, c);
    });
  }

  // ================================================================== 街道
  function street(map) {
    var F = map.tokyo.floors[0], P = Pix(F.w, F.h), B = base(map, 0, P), L = Light(F.w, F.h, [0.36, 0.39, 0.58]), K = map.tokyo, glow = [], red = [], refl = [], x, y, i, j, k;
    function lit(cx, cy, r, a, q) { L.add(cx, cy, r, a, q); if (a >= 0.6) refl.push([cx, cy, r, a, q]); }
    // 標線：斑馬線、車道線
    function road(px, py, q, a) { if (B.tile(px >> 4, py >> 4) === '.' && hash(px, py) > 0.16) P.mix(px, py, q, a); }
    for (x = 16; x < 71 * T; x++) if (x < 30 * T || x > 42 * T) for (j = 0; j < 2; j++) if (x % 28 < 15) road(x, 26 * T - 1 + j, PAPER[2], 0.7);
    for (y = 32 * T; y < 47 * T; y++) if (y % 28 < 15) for (j = 0; j < 2; j++) road(36 * T - 1 + j, y, PAPER[2], 0.7);
    for (i = 0; i < 4; i++) for (y = 23 * T; y < 29 * T; y++) if (y % 12 < 7) for (x = 0; x < 26; x++) { if (i === 0) road(28 * T + x + 2, y, PAPER[2], 0.75); if (i === 1) road(42 * T + x + 4, y, PAPER[2], 0.75); }
    for (x = 32 * T; x < 40 * T; x++) if (x % 12 < 7) for (y = 0; y < 26; y++) { road(x, 21 * T + y - 6, PAPER[2], 0.7); road(x, 30 * T + y - 12, PAPER[2], 0.75); }
    for (i = -80; i < 80; i++) if (((i + 200) % 13) < 7) for (j = -9; j < 9; j++) { road(36 * T + i + j * 0.4, 26 * T + i * 0.72 - j, PAPER[2], 0.5); road(36 * T - i + j * 0.4, 26 * T + i * 0.72 + j, PAPER[2], 0.5); }      // 路口中間的斜斑馬線
    // 塔底廣場的圓形紋樣
    P.disc(36 * T, 9 * T, 150, function (px, py, q) { if (B.tile(px >> 4, py >> 4) === '+' && (Math.abs(q - 0.93) < 0.012 || Math.abs(q - 0.62) < 0.01)) P.mix(px, py, RED[2], 0.7); });
    walls(P, B, map, hx('#ffd98a'));
    // 屋頂上的東西：水塔、空調、紅色航空燈
    for (y = 1; y < 46; y++) for (x = 1; x < 70; x++) { if (B.tile(x, y) !== '#' || B.tile(x + 1, y) !== '#' || B.tile(x, y + 1) !== '#' || B.tile(x + 1, y + 1) !== '#') continue; k = hash(x, y * 7); if (k > 0.94) box(P, { x: x * T + 6, y: y * T + 5, w: 16, h: 12 }, STEEL[1], STEEL[3]); else if (k < 0.035) { P.disc(x * T + 15, y * T + 14, 7, function (px, py, q) { P.put(px, py, q > 0.85 ? INK : q > 0.5 ? STEEL[2] : STEEL[3]); }); red.push([x * T + 15, y * T + 14]); } }
    // 塔腳：紅色的鋼架
    K.legs.forEach(function (q) { var X = q[0] * T, Y = q[1] * T; P.shade(X + 4, Y + 48, 48, 10, 0.5); P.rect(X, Y, 48, 48, INK); P.rect(X + 1, Y + 1, 46, 46, RED[2]); P.rect(X + 1, Y + 1, 46, 3, RED[4]); P.rect(X + 1, Y + 1, 3, 46, RED[3]); P.rect(X + 6, Y + 6, 36, 36, RED[0]); for (var a = 0; a < 36; a++) for (var b = 0; b < 4; b++) { P.put(X + 6 + a, Y + 6 + a + b - 2 > Y + 41 ? Y + 41 : Math.max(Y + 6, Y + 6 + a + b - 2), RED[3]); P.put(X + 41 - a, Math.min(Y + 41, Math.max(Y + 6, Y + 6 + a + b - 2)), RED[2]); } P.rect(X + 20, Y + 20, 8, 8, RED[4]); P.rect(X, Y + 44, 48, 4, RED[1]); lit(X + 24, Y + 24, 150, 1.1, [255, 92, 56]); });
    // 電梯與樓梯的入口
    var c0 = K.core, X0 = c0[0] * T, Y0 = c0[1] * T, W0 = (c0[2] - c0[0] + 1) * T, H0 = (c0[3] - c0[1] + 1) * T; for (j = 0; j < H0; j++) for (i = 0; i < W0; i++) if (B.tile((X0 + i) >> 4, (Y0 + j) >> 4) === '#') P.put(X0 + i, Y0 + j, i < 2 || j < 2 || i > W0 - 3 ? RED[3] : (i + j) % 16 < 2 || (i - j + 160) % 16 < 2 ? RED[1] : hx('#3a2430')); P.rect(X0 + 40, Y0 + 14, 48, 12, hx('#1a1420')); P.word('ユメノタ', X0 + 47, Y0 + 17, NEON.amber); glow.push([X0 + 45, Y0 + 15, 38, 9, NEON.amber]); lit(X0 + 64, Y0 + 50, 130, 1, [255, 120, 70]);
    props(P, B, map, lit); pads(P, B, map, lit);
    // 紅燈籠、布簾
    [[8, 4], [12, 8], [15, 8], [8, 11], [11, 11], [19, 4], [22, 4], [17, 8], [20, 8], [19, 11], [22, 11], [7, 15], [12, 12], [24, 13], [24, 16], [17, 19], [20, 19]].forEach(function (q) { var X = q[0] * T + 8, Y = q[1] * T + 13; P.disc(X, Y, 4, function (px, py, r) { P.put(px, py, r > 0.8 ? RED[1] : r > 0.45 ? NEON.red : [255, 168, 96]); }); P.rect(X - 2, Y - 5, 5, 1, INK); P.rect(X - 2, Y + 4, 5, 1, INK); lit(X, Y + 5, 62, 1, [255, 86, 50]); glow.push([X - 3, Y - 3, 7, 7, NEON.red]); });
    [[9, 4], [13, 8], [20, 4], [18, 8], [9, 11], [20, 11], [18, 20], [45, 32], [45, 39]].forEach(function (q) { for (i = 0; i < 4; i++) { P.rect(q[0] * T + i * 8, q[1] * T + 5, 7, 7, i & 1 ? hx('#27457c') : hx('#2f5494')); P.rect(q[0] * T + i * 8 + 2, q[1] * T + 7, 3, 3, PAPER[1]); } });
    // 霓虹招牌：貼在朝街的牆上（橫的）
    var SG = [['ネコマル', 21, 32, 'lime'], ['ヨルオケ', 15, 20, 'violet'], ['ホシメン', 43, 32, 'amber'], ['ユメ本', 49, 4, 'cyan'], ['湯ノ夜', 7, 20, 'pink'], ['コマオケ', 56, 20, 'pink'], ['シラユメ', 61, 20, 'cyan'], ['夜酒', 21, 20, 'red'], ['夢ノ湯', 9, 32, 'violet'], ['ネル夢', 60, 32, 'blue'], ['ヨル本', 63, 4, 'amber'], ['酒ノ夢', 2, 4, 'red'], ['マルコメ', 50, 10, 'lime'], ['ホラーメ', 25, 32, 'pink'], ['ヨシノ夜', 49, 32, 'violet']];
    SG.forEach(function (q) { var n = q[0].length * 6 + 5, X = q[1] * T + 3, Y = q[2] * T + 2, C = NEON[q[3]]; P.rect(X, Y, n, 11, INK); P.rect(X + 1, Y + 1, n - 2, 9, [C[0] * 0.16 | 0, C[1] * 0.16 | 0, C[2] * 0.2 | 0]); P.word(q[0], X + 3, Y + 3, C); glow.push([X, Y, n, 11, C]); lit(X + n / 2, Y + 24, 92, 1.15, C); });
    // 住宅的窗、鳥居、拜殿
    [[8, 33], [10, 43], [25, 43], [58, 43], [66, 9]].forEach(function (q) { if (B.tile(q[0], q[1]) === '#') { P.rect(q[0] * T + 3, q[1] * T + 3, 10, 6, [255, 214, 140]); P.rect(q[0] * T + 7, q[1] * T + 3, 1, 6, INK); } });
    function torii(cx, y0, w) { P.shade(cx - w / 2 + 3, y0 + 9, w, 6, 0.4); P.rect(cx - w / 2 - 4, y0, w + 8, 3, INK); P.rect(cx - w / 2 - 3, y0, w + 6, 2, RED[3]); P.rect(cx - w / 2, y0 + 5, w, 2, RED[2]); P.rect(cx - w / 2, y0 + 2, 3, 9, RED[2]); P.rect(cx + w / 2 - 3, y0 + 2, 3, 9, RED[2]); lit(cx, y0 + 12, 54, 0.6, [255, 130, 80]); }
    torii(56 * T, 31 * T + 4, 34); torii(56 * T, 33 * T + 8, 34); torii(43 * T + 4, 40 * T - 8, 30);
    var HX = 58 * T, HY = 34 * T; P.rect(HX, HY, 64, 48, INK); for (j = 0; j < 40; j++) P.rect(HX + 1, HY + 1 + j, 62, 1, step(WOOD, 0.25 + ((j % 5) / 8) + (j > 18 && j < 21 ? 0.4 : 0))); P.rect(HX + 1, HY + 19, 62, 2, GOLD[2]); P.rect(HX + 4, HY + 41, 56, 5, WOOD[1]); P.rect(HX + 28, HY + 40, 8, 7, PAPER[2]); for (i = 0; i < 9; i++) P.rect(HX + 14 + i * 4, HY + 42, 2, 3, i & 1 ? PAPER[2] : GOLD[2]); lit(HX + 32, HY + 56, 70, 0.8, [255, 190, 110]);
    // 東京塔的紅光照在整個街道上（越靠近塔越紅，走到哪裡都看得到一點）
    L.add(36 * T, 8 * T, 760, 0.55, [255, 70, 44]); L.add(36 * T, 26 * T, 210, 0.7, [170, 190, 255]);
    L.done(P);
    // 濕的地面：燈往下拉長的倒影、水窪
    function wet(px, py) { var c = B.tile(px >> 4, py >> 4); return c === '.' ? 1 : c === ':' || c === '+' || c === 'i' || c === 'n' ? 0.6 : 0; }
    refl.forEach(function (q) { var len = q[2] * 1.25, w = 3 + q[2] * 0.1; for (var b = 4; b < len; b++) { var row = noise(q[0], (q[1] + b) * 3, 5), ww = w * (0.55 + row * 0.9), sh = Math.round((noise(q[1], (q[1] + b), 3) - 0.5) * 5); if (row < 0.3) continue; for (var a = -ww; a <= ww; a++) { var px = Math.round(q[0] + a + sh), py = Math.round(q[1] + b), m = wet(px, py); if (m) P.add(px, py, q[4], m * 0.3 * q[3] * (1 - b / len) * (1 - Math.abs(a) / (ww + 1))); } } });
    var pud = []; for (y = 0; y < F.h; y++) for (x = 0; x < F.w; x++) { var m = wet(x, y); if (!m) continue; var v = noise(x, y * 1.7, 34) + noise(x + 90, y * 1.7, 11) * 0.25; if (v > 0.93) { var e = v < 0.955, r = 1 - Math.min(1, Math.hypot(x - 36 * T, y - 8 * T) / 900); if (e) P.mix(x, y, [104, 122, 172], 0.2); else { P.mix(x, y, [30, 36, 66], 0.42); P.add(x, y, [120, 150, 220], 0.05 + noise(x, y * 4, 9) * 0.1); if (noise(x * 2.4, y * 0.5, 9) > 0.6) P.add(x, y, [255, 84, 52], r * 0.13); if ((x + y * 3) % 401 === 0) pud.push([x, y]); } } }
    P.glow = glow; P.red = red; P.pud = pud; P.screens = [[20.2, 19, 72, 26, 0], [47.6, 19.6, 72, 24, 1], [25, 31.1, 78, 30, 2], [41, 31.1, 60, 30, 3]].map(function (q) { return [q[0] * T, q[1] * T, q[2], q[3], q[4]]; });
    return P;
  }

  // ================================================================== 地鐵站
  function station(map) {
    var F = map.tokyo.floors[1], P = Pix(F.w, F.h), B = base(map, 1, P), L = Light(F.w, F.h, [0.52, 0.56, 0.6]), i, x;
    function lit(cx, cy, r, a, q) { L.add(cx, cy, r, a, q); }
    walls(P, B, map, hx('#9fe0d0')); for (x = 0; x < 60; x++) { if (B.tile(x, B.F.y0 + 1) === 'p') { P.rect(x * T, 6, 16, 4, hx('#2f8f7a')); P.rect(x * T, 6, 16, 1, hx('#57c4aa')); } P.rect(x * T, 14 * T + 16, 16, 3, hx('#2f8f7a')); }
    // 天橋的扶手與影子、安全線邊的陰影
    P.shade(27 * T - 3, 6 * T, 6 * T + 6, 4 * T, 0.12); for (i = 0; i < 2; i++) { x = i ? 32 * T : 27 * T; P.rect(x, 6 * T, 16, 64, STEEL[0]); P.rect(x + 5, 6 * T, 5, 64, STEEL[4]); P.rect(x + 5, 6 * T, 1, 64, PAPER[2]); for (var k = 0; k < 64; k += 8) P.rect(x + 2, 6 * T + k, 11, 2, STEEL[2]); }
    for (x = 2 * T; x < 58 * T; x++) if (B.tile(x >> 4, F.y0 + 6) === 'r') { for (i = 0; i < 9; i++) P.mix(x, 6 * T + i, INK, 0.6 - i * 0.06); }
    for (i = 0; i < 9; i++) { P.rect(1 * T, 6 * T + i * 7, 16, 7, i & 1 ? INK : [18, 16, 26]); P.rect(58 * T, 6 * T + i * 7, 16, 7, i & 1 ? INK : [18, 16, 26]); }
    props(P, B, map, lit); pads(P, B, map, lit);
    for (x = 6; x < 58; x += 7) { lit(x * T, 3 * T, 82, 0.62, [214, 240, 255]); lit(x * T, 13 * T, 82, 0.62, [214, 240, 255]); }
    // 海報（自己編的）
    [[8, 'pink', 'ホシ'], [23, 'amber', '湯'], [38, 'cyan', 'ヨル'], [52, 'violet', '夢']].forEach(function (q) { var X = q[0] * T; P.rect(X, 2, 22, 11, INK); P.rect(X + 1, 3, 20, 9, NEON[q[1]].map(function (v) { return v * 0.55 | 0; })); P.word(q[2], X + 5, 5, PAPER[2]); });
    L.done(P);
    for (var y = 0; y < F.h; y++) for (x = 0; x < F.w; x++) { var c = B.tile(x >> 4, (y >> 4) + F.y0); if ((c === 'p' || c === 'y') && noise(x, y * 1.4, 20) > 0.72) P.add(x, y, [150, 190, 210], 0.14); }      // 帶進來的雨水
    P.glow = []; P.red = []; P.pud = []; P.screens = []; return P;
  }

  // ================================================================== 東京塔（半空的地方是透明的，底下另外畫城市）
  function tower(map) {
    var F = map.tokyo.floors[2], P = Pix(F.w, F.h), B = base(map, 2, P), L = Light(F.w, F.h, [0.5, 0.5, 0.68]), K = map.tokyo, TX = K.tower[0] * T - F.x, TY = K.tower[1] * T - F.y, glow = [], red = [], x, y, i, j;
    function lit(cx, cy, r, a, q) { L.add(cx, cy, r, a, q); }
    // 鋼梁側面：往下看得到的厚度
    for (y = F.y0 + 1; y <= F.y1; y++) for (x = F.x0; x <= F.x1; x++) if (B.tile(x, y) === 'V' && B.tile(x, y - 1) !== 'V' && B.tile(x, y - 1) !== 'X') { var X = x * T - F.x, Y = y * T - F.y; P.rect(X, Y, 16, 2, RED[1]); P.rect(X, Y + 2, 16, 1, INK); for (i = 0; i < 14; i++) { P.put(X + 1 + i, Y + 3 + Math.abs(7 - i), RED[0]); } }
    // 玻璃（還在的）與碎掉的
    for (y = F.y0; y <= F.y1; y++) for (x = F.x0; x <= F.x1; x++) if (B.tile(x, y) === '~') { X = x * T - F.x; Y = y * T - F.y; for (j = 0; j < 16; j++) for (i = 0; i < 16; i++) P.put(X + i, Y + j, (i + j) % 16 < 3 ? hx('#b9dcec') : (i + j) % 16 < 5 ? hx('#7aa6bf') : hx('#3f5f78')); P.rect(X, Y, 16, 1, GOLD[2]); P.rect(X, Y, 1, 16, GOLD[1]); P.rect(X, Y + 15, 16, 1, GOLD[0]); P.rect(X + 15, Y, 1, 16, GOLD[0]); }
    K.broken.forEach(function (q, n) { X = q[0] * T - F.x; Y = q[1] * T - F.y; for (i = 0; i < 13; i++) { var a = hash(n, i) * 15, b = hash(i, n + 9) * 15; P.put(X + a, Y + b, i % 3 ? hx('#b9dcec') : hx('#ffffff')); if (i % 4 === 0) P.put(X + a + 1, Y + b, hx('#7aa6bf')); } P.rect(X, Y, 2, 3, GOLD[1]); P.rect(X + 13, Y + 12, 3, 3, GOLD[1]); });
    walls(P, B, map, hx('#ffd98a')); var S = TX + 10 * T, U = TY + 10 * T; for (j = 0; j < 128; j++) for (i = 0; i < 128; i++) if (B.tile((S + i + F.x) >> 4, (U + j + F.y) >> 4) === '#') P.put(S + i, U + j, i < 3 || j < 3 || i > 124 || j > 124 ? RED[3] : (i + j) % 22 < 3 || (i - j + 220) % 22 < 3 ? RED[2] : hx('#2a2030')); P.disc(S + 64, U + 64, 15, function (px, py, q) { P.put(px, py, q > 0.88 ? GOLD[2] : q > 0.6 ? RED[2] : q > 0.3 ? RED[4] : [255, 240, 200]); }); red.push([S + 64, U + 64]);
    props(P, B, map, lit); pads(P, B, map, lit);
    [[0, 0], [27, 0], [0, 27], [27, 27], [13.5, 0], [13.5, 27], [0, 10], [27, 18]].forEach(function (q) { red.push([TX + q[0] * T + 8, TY + q[1] * T + 8]); lit(TX + q[0] * T + 8, TY + q[1] * T + 8, 90, 0.9, [255, 70, 50]); });
    for (i = 0; i < 8; i++) lit(S + 64 + Math.cos(i / 8 * TAU) * 112, U + 64 + Math.sin(i / 8 * TAU) * 112, 74, 0.75, [255, 214, 150]); lit(S + 64, U + 64, 330, 0.55, [255, 96, 60]);
    L.done(P); P.glow = glow; P.red = red; P.pud = []; P.screens = []; return P;
  }
  // 塔下的整座城市：很遠、很多燈。畫面移動的時候動得比較慢
  function city(w, h) {
    var P = Pix(w, h), x, y, i, j, r, roads = [], G = 46;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var n = noise(x, y, 70); P.put(x, y, [12 + n * 12, 13 + n * 12, 30 + n * 20]); }
    // 街廓：一塊一塊的屋頂，窗光聚在一起；有的街廓亮、有的暗
    for (y = -G; y < h + G; y += G) for (x = -G; x < w + G; x += G) {
      var bx = x + Math.round(Math.sin(y / 170) * 14), by = y + Math.round(Math.sin(x / 210) * 12), hot = noise(x + 999, y, 150), tint = hash(x, y) > 0.8 ? NEON[NK[Math.floor(hash(y, x) * 7)]] : [255, 190, 112];
      for (j = 0; j < 3; j++) for (i = 0; i < 3; i++) {
        r = hash(x + i * 7, y + j * 11); if (r < 0.1) continue; var X = bx + 4 + i * 13 + (r * 3 | 0), Y = by + 4 + j * 13 + (r * 2 | 0), W = 9 + (r * 3 | 0), H = 9 + (hash(i + y, j + x) * 3 | 0), c = 24 + r * 26;
        P.rect(X + 1, Y + 1, W, H, [6, 6, 14]); P.rect(X, Y, W, H, [c, c + 3, c + 24]); P.rect(X, Y, W, 1, [c + 22, c + 26, c + 50]); if (r > 0.86) { P.rect(X + 3, Y + 3, 3, 3, [255, 70, 56]); }
        for (var q = 0; q < 9; q++) if (hash(X + q, Y) < hot * 1.05 - 0.12) { var lx = X + 1 + (q % 3) * 3, ly = Y + 2 + (q / 3 | 0) * 3; P.put(lx, ly, tint); if (hot > 0.55) P.put(lx + 1, ly, [tint[0] * 0.7, tint[1] * 0.7, tint[2] * 0.7]); }
      }
      if (hot > 0.62) P.disc(bx + 23, by + 23, 26, function (a, b, k) { P.add(a, b, tint, 0.16 * (1 - k)); });
      // 街道：車燈一點一點
      for (i = 0; i < G; i++) { P.put(bx + i, by + 1, [34, 30, 44]); P.put(bx + 1, by + i, [34, 30, 44]); if (i % 6 === 0) { P.put(bx + i, by, hot > 0.4 ? [226, 168, 92] : [120, 96, 80]); P.put(bx, by + i, hot > 0.4 ? [226, 168, 92] : [120, 96, 80]); } }
    }
    // 高速公路和一條河
    for (i = -40; i < w + 40; i++) { y = h * 0.74 + Math.sin(i / 130) * 46; for (j = 0; j < 34; j++) P.put(i, y + j, step(pal('#0b1230', '#0e173a', '#132047'), noise(i, (y + j) * 3, 14))); if (i % 11 < 2) for (j = 4; j < 16; j++) if (noise(i, j, 3) > 0.4) P.add(i, y + j, [255, 170, 90], 0.3 * (1 - j / 16)); }
    [[0.08, 0.16, 0.34], [0.9, 0.02, 1.95], [0.02, 0.98, -0.62]].forEach(function (q, n) { roads.push([q[0] * w, q[1] * h, q[2]]); for (var t = -60; t < w + h; t++) { var cx = q[0] * w + Math.cos(q[2]) * t, cy = q[1] * h + Math.sin(q[2]) * t; for (j = -4; j <= 4; j++) P.put(cx - Math.sin(q[2]) * j, cy + Math.cos(q[2]) * j, Math.abs(j) === 4 ? [255, 186, 104] : [46, 40, 58]); if (t % 3 === 0) P.disc(cx, cy, 9, function (a, b, k) { P.add(a, b, [255, 150, 70], 0.025 * (1 - k)); }); } });
    P.disc(w * 0.5, h * 0.5, 90, function (a, b, q) { P.add(a, b, [255, 70, 44], 0.3 * (1 - q)); });      // 塔底的紅光
    P.roads = roads; return P;
  }

  // ================================================================== 電車（一節車廂；屋頂掀開看得到裡面）。open = 車門開多少（0 ~ 2）
  function car(c, open, fr) {
    var w = (c.x1 - c.x0 + 1) * T, h = 64, P = Pix(w, h), i, k, x; P.rect(0, 0, w, h, INK); P.rect(1, 1, w - 2, h - 2, hx('#c8d0dc')); P.rect(1, 2, w - 2, 2, hx('#2f8f7a')); P.rect(1, h - 4, w - 2, 2, hx('#2f8f7a')); P.rect(5, 6, w - 10, h - 12, hx('#5c6a7e'));
    for (x = 6; x < w - 6; x++) for (k = 7; k < h - 7; k++) if (hash(x, k) > 0.93) P.put(x, k, hx('#697890')); P.rect(6, 31, w - 12, 2, hx('#6d7c93')); for (x = 12; x < w - 10; x += 12) { P.put(x, 22, PAPER[2]); P.put(x, 42, PAPER[2]); }
    var doors = c.door.map(function (d) { return (d - c.x0) * T; });
    [0, 1].forEach(function (s) {                              // 兩排長椅和低著頭的乘客：從頭到尾不會抬頭
      for (x = 8; x < w - 14; x += 13) { var on = doors.some(function (d) { return x + 12 > d - 3 && x < d + 35; }); if (on) continue; var y = s ? h - 16 : 7; P.rect(x, y, 12, 9, hx('#3b2d56')); P.rect(x, s ? y + 6 : y, 12, 3, hx('#54417a')); if (hash(x, s + c.x0) > 0.3) { var C = [hx('#23262f'), hx('#2f3540'), hx('#3a2f38'), hx('#2b3a4a'), hx('#4a4238')][Math.floor(hash(x, s * 7 + 3) * 5)], cy = s ? y + 1 : y + 7; P.rect(x + 1, s ? y : y + 3, 10, 6, INK); P.rect(x + 2, s ? y + 1 : y + 3, 8, 5, C); P.disc(x + 6, cy, 3, function (a, b, q, dx, dy) { P.put(a, b, q > 0.9 ? INK : (s ? dy < 1 : dy > -1) ? hx('#17151c') : hx('#231f28')); }); if (hash(x, 77 + s) > 0.55) { P.rect(x + 5, s ? cy - 5 : cy + 4, 3, 2, hx('#9fc8e8')); } } }
      doors.forEach(function (d) { var y = s ? h - 6 : 0, g = open * 8; P.rect(d, y, 32, 6, open >= 2 ? hx('#5c6a7e') : INK); if (open < 2) { P.rect(d, y + 1, 16 - g, 4, hx('#aab4c4')); P.rect(d + 16 + g, y + 1, 16 - g, 4, hx('#aab4c4')); P.rect(d + 4, y + 2, Math.max(0, 9 - g), 2, hx('#4a86a8')); P.rect(d + 20 + g, y + 2, Math.max(0, 9 - g), 2, hx('#4a86a8')); } P.rect(d - 1, y, 1, 6, GOLD[2]); P.rect(d + 32, y, 1, 6, GOLD[2]); });
    });
    for (i = 0; i < w; i += 40) P.disc(i + 20, 32, 17, function (a, b, q) { P.add(a, b, [150, 170, 150], 0.14 * (1 - q)); }); return P;
  }
  // 撐傘的人（從上面看只有傘和腳）：k 顏色、f 走路的四格
  function brolly(k, f) {
    var P = Pix(22, 24), C = [pal('#1b1e2c', '#262a3c', '#363c54'), pal('#3c1a28', '#552437', '#74324c'), pal('#8a93a8', '#aab4c8', '#ccd6e6'), pal('#173640', '#1f4a57', '#2d6675')][k % 4], a = [2, 0, -2, 0][f & 3]; P.ax = 11; P.ay = 12;
    P.rect(7, 15 + a, 3, 5, INK, 235); P.rect(12, 15 - a, 3, 5, INK, 235); P.disc(11, 10, 9.4, function (x, y, q, dx, dy) { var g = ((Math.atan2(dy, dx) / TAU * 8 + 8) % 1); P.put(x, y, q > 0.93 ? INK : g < 0.13 || g > 0.9 ? C[0] : dx + dy < -3 ? C[2] : C[1], k % 4 === 2 ? 200 : 245); }); P.put(11, 10, PAPER[2]); return P;
  }
  // 大螢幕的廣告：n 第幾面、f 第幾格。全部自己編的
  function screen(w, h, n, f) {
    var P = Pix(w, h), t = f % 24, ad = (n + (f / 24 | 0)) % 4, i, j, A = [NEON.pink, NEON.cyan, NEON.amber, NEON.violet][ad], D = [[40, 8, 46], [6, 26, 50], [54, 24, 8], [22, 10, 54]][ad]; P.rect(0, 0, w, h, INK);
    for (j = 2; j < h - 2; j++) for (i = 2; i < w - 2; i++) { var q = D.slice(), v; if (ad === 0) { v = Math.hypot(i - w / 2, (j - h / 2) * 1.5) - t * 3; if (((v / 7 | 0) & 1) === 0) q = [90, 16, 74]; } else if (ad === 1) { v = Math.sin(i / 7 + t / 3.8) * 4 + h * 0.62; if (j > v) q = [16, 90, 134]; if (Math.abs(j - v) < 1) q = NEON.cyan; } else if (ad === 2) { if (((i + j + t * 2) / 9 | 0) & 1) q = [120, 56, 14]; } else { if (hash((i / 3 | 0) + (t >> 1), j / 3 | 0) > 0.93) q = NEON.white; } P.put(i, j, (j & 1) ? q : [q[0] * 0.82, q[1] * 0.82, q[2] * 0.82]); }
    if (ad === 0) { var ex = w - 18, ey = h / 2 + (t % 8 < 4 ? 0 : 1); P.disc(ex, ey, 8, function (x, y, r) { P.put(x, y, r > 0.86 ? INK : PAPER[2]); }); P.rect(ex - 7, ey - 9, 4, 5, PAPER[2]); P.rect(ex + 3, ey - 9, 4, 5, PAPER[2]); P.put(ex - 3, ey - 1, INK); P.put(ex + 3, ey - 1, INK); if (t < 21) { P.put(ex - 3, ey, INK); P.put(ex + 3, ey, INK); } P.rect(ex - 1, ey + 2, 3, 1, NEON.pink); }      // 招財的白貓（自己畫的吉祥物）
    var s = ['ネコマル', 'ヨルノ湯', 'ホシメン', 'ユメオケ'][ad], sx = ad === 0 ? 7 : ((t < 12 ? 6 + t : 18)); P.word(s, sx, h / 2 - 3, A); if (t % 6 < 4) P.rect(sx, h - 7, s.length * 6 - 1, 2, NEON.white); P.color = A; return P;
  }
  function icon(rows, m) { var P = Pix(rows[0].length, rows.length); rows.forEach(function (r, y) { for (var x = 0; x < r.length; x++) if (m[r[x]]) P.put(x, y, m[r[x]]); }); return P; }
  return { T: T, NEON: NEON, paint: function (map, fi) { return [street, station, tower][fi](map); }, city: city, car: car, brolly: brolly, screen: screen, hash: hash, noise: noise, Pix: Pix, icon: icon };
});
