/*
 * PIXEL ARENA - 山上的神社的像素（V0.70，劇本用的地圖 shared/shrine.js）
 *
 * 只算像素、不碰 canvas，瀏覽器和 Node 都能載入。每個函式回傳一張圖 { w, h, d（RGBA）, ax, ay（貼的時候對準哪一點） }；貼到畫面上、燈光、會動的東西在 public/js/shrine.js。
 *   paint(map)            整張底圖：樹林、白砂、石板、屋子裡面、擺設
 *   tops(map)             蓋在人上面的：鳥居的橫梁、大樹的樹冠、手水舍的屋簷、電線
 *   roof(哪一間)          本殿、社務所的屋頂
 *   item(種類, 壞了嗎, 第幾格)   演出放在場上的東西；food(種類)、bell(第幾格)、mud(大小, 第幾格)
 *   kaze(第幾格, 動得多快, 淡) 玩家自己；shade(第幾格) 影子；gust(第幾格, 方向) 風；gulp／splash／ring／boom… 一次性的影格
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.ShrineArt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var T = 16, TAU = Math.PI * 2;
  // ================================================================ 顏色
  var C = {
    out: '#171319', sand: ['#a39c8e', '#b2ab9c', '#c0b9a9', '#ccc5b5', '#d8d2c3'], moss: ['#333f29', '#424f32', '#52613c', '#64744a', '#7a8a58'],
    slab: ['#6a6a72', '#7a7a82', '#898a91', '#989aa0'], slabL: '#4c4b54', slabH: '#adafb3', dirt: ['#4b3a2c', '#5a4735', '#69543f', '#78624a'], wood: ['#5d3d28', '#6c4830', '#7a5338', '#885f41'], woodL: '#3d281c',
    mat: ['#8b8553', '#99935f', '#a7a16c'], matL: '#33402f', road: ['#3e4049', '#464851', '#4e5059'], walk: ['#73736f', '#7f7f7a', '#8b8b85'], walkL: '#5b5b59', burnt: ['#0c0b10', '#131118', '#1b1821', '#25202b'],
    cedar: ['#0e1a18', '#162722', '#20372e', '#2d4a3b', '#41624b'], maple: ['#3d1216', '#6b1d1d', '#9b3022', '#c64d2c', '#e67f45'], amber: ['#4b2a14', '#7c481c', '#ad6c26', '#d69437', '#f0c05c'], gold: ['#5c4416', '#8a6a1e', '#b9912c', '#dcb845', '#f2dc7c'],
    red: ['#5e1712', '#8c2719', '#b93b22', '#dc5d34', '#f08c5c'], tim: ['#2b1c15', '#402b20', '#58402e', '#71553d', '#8d6e50'], plaster: ['#a9a08e', '#c7bfad', '#ddd6c6'], kawara: ['#22262f', '#2f343f', '#3d4350', '#4e5564', '#656d7d'], thatch: ['#2f2820', '#43392c', '#584b39', '#6e5f49', '#86765c'],
    stone: ['#3f4047', '#55565e', '#6d6e76', '#86878e', '#a2a3a8'], white: ['#9a96a0', '#c6c2c8', '#e6e2e2', '#faf8f4'], brass: ['#6a4a1c', '#a87c2e', '#d9b04c', '#f6e09a'], rope: ['#7d6a42', '#a8925c', '#cdb880', '#e6d6a4'], indigo: ['#1c2740', '#2b3b5e', '#3e5480'], paper: ['#b3a78b', '#d6ccb1', '#efe7d0'],
    kaki: ['#8f3a12', '#cf5f1c', '#f0872e', '#ffb765'], ink: '#1d1a22', lava: ['#3a1a0e', '#8a3a12', '#e0702a', '#ffb24a', '#fff0b8']
  };
  var cache = {};
  function rgb(c) { return cache[c] || (cache[c] = [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]); }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vn(x, y) { var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); var a = hash(x0, y0), b = hash(x0 + 1, y0), c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // ================================================================ 一張像素圖
  function Pix(w, h, ax, ay) { this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h)); this.d = new Uint8ClampedArray(this.w * this.h * 4); this.ax = ax || 0; this.ay = ay || 0; }
  var PP = Pix.prototype;
  PP.set = function (x, y, c, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; var i = (y * this.w + x) * 4, v = typeof c === 'string' ? rgb(c) : c, d = this.d; if (a === undefined || a >= 255 || !d[i + 3]) { d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = a === undefined ? 255 : a; } else { a /= 255; d[i] += (v[0] - d[i]) * a; d[i + 1] += (v[1] - d[i + 1]) * a; d[i + 2] += (v[2] - d[i + 2]) * a; d[i + 3] = Math.max(d[i + 3], a * 255); } };
  PP.has = function (x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[(y * this.w + x) * 4 + 3] > 0; };
  PP.mul = function (x, y, k) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; var i = (y * this.w + x) * 4; this.d[i] *= k; this.d[i + 1] *= k; this.d[i + 2] *= k; };
  PP.rect = function (x, y, w, h, c, a) { x = Math.round(x); y = Math.round(y); for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.set(x + i, y + j, c, a); };
  PP.disc = function (x, y, rx, ry, c, a) { if (ry === undefined || ry === null) ry = rx; for (var j = -Math.ceil(ry); j <= ry; j++) for (var i = -Math.ceil(rx); i <= rx; i++) if (i * i / (rx * rx + 0.01) + j * j / (ry * ry + 0.01) <= 1.04) this.set(x + i, y + j, c, a); };
  PP.line = function (x0, y0, x1, y1, c, w, a) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i, k = (w || 1); for (i = 0; i <= n; i++) { var x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (k <= 1) this.set(x, y, c, a); else this.rect(x - (k >> 1), y - (k >> 1), k, k, c, a); } };
  PP.shadow = function (x, y, w, h, k) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.mul(Math.round(x) + i, Math.round(y) + j, k || 0.66); };
  PP.soft = function (x, y, rx, ry, k) { for (var j = -Math.ceil(ry); j <= ry; j++) for (var i = -Math.ceil(rx); i <= rx; i++) if (i * i / (rx * rx) + j * j / (ry * ry) <= 1) this.mul(Math.round(x) + i, Math.round(y) + j, k || 0.66); };
  // 有外框、上亮下暗的一塊；p = [暗, 中, 亮…]
  PP.box = function (x, y, w, h, p, o) { var n = p.length; this.rect(x, y, w, h, o || C.out); this.rect(x + 1, y + 1, w - 2, h - 2, p[Math.min(n - 2, 1)]); this.rect(x + 1, y + 1, w - 2, 1, p[n - 1]); this.rect(x + 1, y + h - 2, w - 2, 1, p[0]); this.rect(x + w - 2, y + 2, 1, h - 3, p[0]); };
  PP.ink = function (c) { var o = [], x, y; for (y = 0; y < this.h; y++) for (x = 0; x < this.w; x++) if (!this.has(x, y) && (this.has(x - 1, y) || this.has(x + 1, y) || this.has(x, y - 1) || this.has(x, y + 1))) o.push(x, y); for (x = 0; x < o.length; x += 2) this.set(o[x], o[x + 1], c || C.out); return this; };
  PP.blit = function (Q, x, y) { x = Math.round(x) - Q.ax; y = Math.round(y) - Q.ay; for (var j = 0; j < Q.h; j++) for (var i = 0; i < Q.w; i++) { var s = (j * Q.w + i) * 4; if (Q.d[s + 3]) this.set(x + i, y + j, [Q.d[s], Q.d[s + 1], Q.d[s + 2]], Q.d[s + 3]); } };

  // ================================================================ 樹冠：一團一團的葉子，左上亮、右下暗
  function crown(P, cx, cy, r, pal, seed, o) {
    o = o || {}; var x, y, R = Math.ceil(r + 2), ry = r * (o.flat || 0.92);
    if (!o.bare) P.soft(cx + 3, cy + 5, r, ry, 0.5);
    for (y = -R; y <= R; y++) for (x = -R; x <= R; x++) {
      var a = Math.atan2(y, x), d = Math.sqrt(x * x / (r * r) + y * y / (ry * ry)), e = 0.86 + 0.2 * vn(a * 2.2 + seed * 7, seed) + 0.1 * (hash(x + seed * 31, y + seed * 17) - 0.5);
      if (d > e) continue;
      var n = vn((x + seed * 40) / 4.2, (y + seed * 23) / 3.6), m = vn((x + seed * 11) / 2.1 + 9, (y - seed * 9) / 1.9), l = 2.15 - (x * 0.55 + y * 0.8) / r * 1.35 + (n - 0.5) * 2.6 + (m - 0.5) * 1.5; if (d > e - 0.12) l -= 1.1;
      P.set(cx + x, cy + y, pal[clamp(Math.floor(l), 0, pal.length - 1)], o.a);
    }
  }
  function leavesOn(P, x0, y0, w, h, n, seed, pals) { for (var i = 0; i < n; i++) { var x = x0 + hash(i, seed) * w, y = y0 + hash(i, seed + 9) * h, p = pals[Math.floor(hash(i, seed + 3) * pals.length)], c = p[2 + Math.floor(hash(i, seed + 5) * 2.9)]; P.set(x, y, c); if (hash(i, seed + 7) > 0.4) P.set(x + 1, y, p[1 + Math.floor(hash(i, seed + 8) * 2)]); if (hash(i, seed + 11) > 0.7) P.set(x, y + 1, p[1]); } }

  // ================================================================ 底圖
  function indoor(c) { return c === '_' || c === 'm'; }
  function ground(P, map) {
    var W = map.W, H = map.H, x, y, c, g = map.tiles;
    function soft(px, py) {                                  // 草地和白砂、土路的邊界：抖一下再看是哪一格
      var jx = px + (vn(px / 5, py / 5) - 0.5) * 11, jy = py + (vn(px / 5 + 40, py / 5) - 0.5) * 11, q = g[clamp(jy >> 4, 0, H - 1)][clamp(jx >> 4, 0, W - 1)], own = g[py >> 4][px >> 4];
      return 'g.dXob'.indexOf(own) >= 0 && 'g.dob'.indexOf(q) >= 0 ? q : own;
    }
    for (y = 0; y < P.h; y++) for (x = 0; x < P.w; x++) {
      c = soft(x, y); var n = vn(x / 9, y / 8), f = hash(x, y), k, col;
      if (c === 'X') { k = vn(x / 7, y / 6); col = k > 0.6 ? C.cedar[1] : C.cedar[0]; }
      else if (c === '.') { k = 2 + (n - 0.5) * 1.6 + (f - 0.5) * 1.9; col = C.sand[clamp(Math.round(k), 0, 4)]; if (((y + Math.round(vn(x / 30, y / 30) * 8)) % 7) === 0 && f < 0.62) col = C.sand[1]; }      // 白砂：掃過的紋路
      else if (c === 'g' || c === '~') { k = 1.9 + (n - 0.5) * 2.4 + (f - 0.5) * 1.5; col = C.moss[clamp(Math.round(k), 0, 4)]; if (f > 0.965) col = C.moss[4]; }
      else if (c === 'd') { k = 1.5 + (n - 0.5) * 2 + (f - 0.5) * 1.1; col = C.dirt[clamp(Math.round(k), 0, 3)]; if (f > 0.985) col = C.stone[2]; }
      else if (c === 'b') { k = 1 + (n - 0.5) * 2.6 + (f - 0.5) * 1.2; col = C.burnt[clamp(Math.round(k), 0, 3)]; }
      else if (c === '=') { var ty = y % 20, row = (y / 20) | 0, tx = (x + row * 13) % 27; if (ty === 0 || tx === 0) col = f > 0.6 ? C.moss[1] : C.slabL; else { k = Math.floor(hash((x + row * 13) / 27 | 0, row) * 2.4) + (f > 0.93 ? -1 : 0); col = ty === 1 || tx === 1 ? C.slabH : C.slab[clamp(k + 1, 0, 3)]; if (ty === 19 || tx === 26) col = C.slab[0]; } }
      else if (c === 't') { var s = y % 8; col = s === 0 ? C.slabH : (s === 1 ? C.slab[3] : (s < 5 ? C.slab[2] : (s < 7 ? C.slab[1] : C.slabL))); if (f > 0.9 && s > 1) col = C.slab[0]; if (x % 29 === 11 && s > 0) col = C.slab[0]; if ((x < 30 * T + 4 || x > 37 * T - 6) && n > 0.42) col = C.moss[1 + (f > 0.5 ? 1 : 0)]; }
      else if (c === '_') { var r2 = Math.floor(y / 7), off = (r2 * 31) % 58, sm = (x + off) % 58; if (y % 7 === 6 || sm === 0) col = C.woodL; else { k = Math.floor(hash((x + off) / 58 | 0, r2) * 3.99); col = C.wood[y % 7 === 0 ? Math.min(3, k + 1) : k]; if (vn(x / 9 + r2 * 4, y) > 0.74) col = C.wood[Math.max(0, k - 1)]; } }
      else if (c === 'm') { var mx = (x - 8) % 32, my = y % 16, hz = ((((x - 8) / 32 | 0) + (y / 16 | 0)) & 1); if (my === 0 || my === 15) col = C.matL; else { col = C.mat[(hz ? x : y) & 1 ? 1 : (f > 0.5 ? 2 : 0)]; if (mx === 0) col = C.mat[0]; } }
      else if (c === 'r') { k = Math.round(1 + (n - 0.5) * 1.5 + (f - 0.5) * 1.3); col = C.road[clamp(k, 0, 2)]; var ry = y - 86 * T; if (ry > 46 && ry < 50 && ((x / 22) | 0) % 2 === 0) col = f > 0.25 ? '#b9b7a8' : col; if (ry === 0 || ry === 95) col = '#8f8f88'; }
      else if (c === 's') { col = x % 16 === 0 || y % 16 === 0 ? C.walkL : C.walk[clamp(Math.round(1 + (f - 0.5) * 1.6), 0, 2)]; }
      else if (c === 'o') { k = (x - 60 * T) / 90 + vn(x / 40, y / 9) * 0.5; col = k > 0.95 ? '#dfe3ea' : (k > 0.7 ? '#c2c9d6' : (k > 0.45 ? '#9ba6ba' : (k > 0.25 ? '#73809a' : '#4d5a72'))); if (y > 120 && y < 126 && k > 0.5) col = '#6f93b8'; }      // 山下的霧；很遠的地方一條藍色
      else col = C.tim[1];
      P.set(x, y, col);
    }
    leavesOn(P, 9 * T, 28 * T, 48 * T, 34 * T, 520, 3, [C.maple, C.amber, C.gold]); leavesOn(P, 4 * T, 4 * T, 56 * T, 24 * T, 420, 5, [C.maple, C.amber]); leavesOn(P, 29 * T, 62 * T, 9 * T, 20 * T, 170, 8, [C.maple, C.amber]); leavesOn(P, 2 * T, 80 * T, 62 * T, 18 * T, 150, 11, [C.amber, C.gold]); leavesOn(P, 56 * T, 24 * T, 6 * T, 46 * T, 160, 21, [C.maple, C.amber]);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (indoor(g[y][x])) { /* 屋子裡沒有落葉：重畫一次 */ for (var j = 0; j < 16; j++) for (var i = 0; i < 16; i++) { var X = x * 16 + i, Y = y * 16 + j; if (g[y][x] === '_') { r2 = Math.floor(Y / 7); off = (r2 * 31) % 58; sm = (X + off) % 58; k = Math.floor(hash((X + off) / 58 | 0, r2) * 3.99); col = Y % 7 === 6 || sm === 0 ? C.woodL : (vn(X / 9 + r2 * 4, Y) > 0.74 ? C.wood[Math.max(0, k - 1)] : C.wood[Y % 7 === 0 ? Math.min(3, k + 1) : k]); } else { mx = (X - 8) % 32; my = Y % 16; hz = ((((X - 8) / 32 | 0) + (Y / 16 | 0)) & 1); col = my === 0 || my === 15 ? C.matL : (mx === 0 ? C.mat[0] : C.mat[(hz ? X : Y) & 1 ? 1 : (hash(X, Y) > 0.5 ? 2 : 0)]); } P.set(X, Y, col); } }
  }
  // 樹林：抖動的格點上一棵一棵排，南邊的蓋住北邊的；靠近路的那一排才有紅葉
  function forest(P, map) {
    var L = [], g = map.tiles, W = map.W, H = map.H, x, y, i;
    var tree = function (px, py) { var tx = px >> 4, ty = py >> 4; return tx < 0 || ty < 0 || tx >= W || ty >= H || g[ty][tx] === 'X'; }, edge = function (px, py, r) { for (var a = 0; a < 8; a++) if (!tree(px + Math.cos(a * 0.785) * r, py + Math.sin(a * 0.785) * r)) return true; return false; };
    for (y = -6; y < P.h + 14; y += 13) for (x = -6; x < P.w + 14; x += 14) {
      var h1 = hash(x, y), h2 = hash(y, x + 5), px = x + (h1 - 0.5) * 11 + ((y / 13) & 1 ? 7 : 0), py = y + (h2 - 0.5) * 9; if (!tree(px, py)) continue;
      var r = 9 + h2 * 5.5; if (edge(px, py, r - 3)) { r = 6.5 + h1 * 2.4; if (edge(px, py, r - 2)) continue; }
      var near = edge(px, py, 30), k = hash(x + 3, y + 7), pal = near ? (k < 0.34 ? C.maple : (k < 0.5 ? C.amber : (k < 0.58 ? C.gold : C.cedar))) : (k < 0.09 ? C.maple : (k < 0.13 ? C.amber : C.cedar));
      L.push([px, py, r, pal, h1 * 9 + h2]);
    }
    L.sort(function (a, b) { return a[1] - b[1]; }); for (i = 0; i < L.length; i++) crown(P, L[i][0], L[i][1], L[i][2], L[i][3], L[i][4], { flat: L[i][3] === C.cedar ? 1 : 0.86 });
  }

  // ================================================================ 牆、玉垣、屋頂
  function walls(P, map) {
    var g = map.tiles, x, y, i;
    for (y = 0; y < 78; y++) for (x = 0; x < map.W; x++) {
      var c = g[y][x], X = x * T, Y = y * T;
      if (c === '#') {                                       // 切開的牆：木框、中間白灰
        P.rect(X, Y, T, T, C.tim[1]); var up = y > 0 && g[y - 1][x] === '#', dn = g[y + 1][x] === '#', lf = g[y][x - 1] === '#', rt = g[y][x + 1] === '#';
        if (lf || rt) { P.rect(X, Y + 3, T, 10, C.plaster[0]); P.rect(X, Y + 4, T, 7, C.plaster[1]); P.rect(X, Y + 4, T, 1, C.plaster[2]); }
        if (up || dn) { P.rect(X + 3, Y + (up ? 0 : 3), 10, T - (up ? 0 : 3) - (dn ? 0 : 3), C.plaster[0]); P.rect(X + 4, Y + (up ? 0 : 4), 7, T - (up ? 0 : 4) - (dn ? 0 : 4), C.plaster[1]); }
        if ((x + y) % 3 === 0 || !(lf && rt) && !(up && dn)) P.box(X + 1, Y + 1, 14, 14, [C.tim[1], C.tim[2], C.tim[3]]);
        if (!dn && !indoor(g[y + 1][x]) ) P.shadow(X, Y + T, T, 4, 0.7);
        if (!up) P.rect(X, Y, T, 1, C.tim[3]); if (!dn) P.rect(X, Y + 15, T, 1, C.out); if (!lf) P.rect(X, Y, 1, T, C.out); if (!rt) P.rect(X + 15, Y, 1, T, C.out);
      } else if (c === '~' && x < 58) {                      // 玉垣：一根一根的石柱
        var hz = g[y][x - 1] === '~' || g[y][x + 1] === '~'; P.shadow(X, Y + 6, T, 9, 0.72);
        if (hz) { P.rect(X, Y + 6, T, 3, C.stone[1]); P.rect(X, Y + 6, T, 1, C.stone[3]); for (i = 0; i < 2; i++) P.box(X + 1 + i * 8, Y + 2, 6, 11, [C.stone[1], C.stone[2], C.stone[4]]); } else { P.rect(X + 7, Y, 3, T, C.stone[1]); P.rect(X + 7, Y, 1, T, C.stone[3]); for (i = 0; i < 2; i++) P.box(X + 4, Y + 1 + i * 8, 9, 6, [C.stone[1], C.stone[2], C.stone[4]]); }
      } else if (c === '~') { P.rect(X + 2, Y, 4, T, C.tim[2]); P.rect(X + 2, Y, 1, T, C.tim[4]); if (y % 2) { P.box(X, Y + 3, 8, 8, [C.tim[1], C.tim[2], C.tim[4]]); } }
    }
  }
  // 一片瓦頂：脊在中間（橫的），瓦一排一排往兩邊下去。holes = 破掉蓋著藍色帆布
  function tiles(P, x, y, w, h, pal, seed, o) {
    o = o || {}; var i, j, mid = Math.round(h * (o.mid || 0.5)); P.shadow(x + 3, y + 5, w, h, 0.55); P.rect(x, y, w, h, C.out);
    for (j = 1; j < h - 1; j++) for (i = 1; i < w - 1; i++) {
      var d = Math.abs(j - mid), south = j > mid, k = (south ? 1.5 : 2.6) - d / h * (south ? 1.6 : 1.9), m = (i + (o.shift || 0)) % 6; k += m === 1 ? 1 : (m === 5 || m === 0 ? -0.9 : 0); if (d % 6 === 5) k -= 0.9; if (d % 6 === 0) k += 0.5; k += (hash(x + i, y + j + seed) - 0.5) * 0.7 + (vn((x + i) / 12, (y + j) / 9) - 0.5) * 0.9;
      P.set(x + i, y + j, pal[clamp(Math.round(k), 0, pal.length - 1)]);
    }
    P.rect(x - 1, y + mid - 3, w + 2, 6, C.out); P.rect(x, y + mid - 2, w, 4, pal[2]); P.rect(x, y + mid - 2, w, 1, pal[4]); for (i = 2; i < w; i += 7) P.rect(x + i, y + mid - 2, 1, 4, pal[1]);
    P.rect(x, y + h - 2, w, 1, pal[1]); for (i = 3; i < w - 2; i += 6) P.set(x + i, y + h - 2, pal[4]);
    (o.holes || []).forEach(function (q) { P.box(x + q[0], y + q[1], q[2], q[3], ['#24527c', '#2f6c9e', '#5f9cc8']); P.line(x + q[0] + 2, y + q[1] + q[3] / 2, x + q[0] + q[2] - 3, y + q[1] + q[3] / 2 - 2, '#24527c'); P.line(x + q[0] + q[2] / 2, y + q[1] + 2, x + q[0] + q[2] / 2 + 2, y + q[1] + q[3] - 3, '#24527c'); [[1, 1], [q[2] - 4, 1], [1, q[3] - 4], [q[2] - 4, q[3] - 4]].forEach(function (z) { P.box(x + q[0] + z[0], y + q[1] + z[1], 4, 4, [C.stone[1], C.stone[2], C.stone[4]]); }); });
  }
  var ROOFS = [C.kawara, ['#2c2420', '#3f332b', '#544439', '#6b5848', '#86705c'], ['#1f2a2c', '#2b3b3e', '#3a4e51', '#4d6467', '#687f81'], ['#33222a', '#4a303b', '#63404e', '#7d5363', '#9a6d7d']];
  function homes(P, map) {
    map.zones.forEach(function (z) {
      var m = /^home(\d+)$/.exec(z.id); if (!m) return; var n = +m[1], south = n > 5, pal = ROOFS[n % 4], h = z.h - (south ? 0 : 12);
      tiles(P, z.x + 2, z.y + (south ? 4 : -4), z.w - 4, h, pal, n * 7, { shift: n * 2, mid: south ? 0.62 : 0.42, holes: n === 2 ? [[18, 20, 46, 30]] : (n === 3 ? [[70, 14, 40, 26], [20, 44, 30, 20]] : (n === 8 ? [[30, 16, 56, 34]] : null)) });
      if (!south) { var y = z.y + z.h - 15, x; P.rect(z.x + 4, y, z.w - 8, 14, C.out); P.rect(z.x + 5, y + 1, z.w - 10, 12, C.plaster[0]); P.rect(z.x + 5, y + 1, z.w - 10, 2, C.tim[0]); for (x = z.x + 12; x < z.x + z.w - 24; x += 26) { P.rect(x, y + 4, 13, 7, C.out); P.rect(x + 1, y + 5, 11, 5, n === 4 || n === 1 ? '#3a4a5e' : '#d9b46a'); P.rect(x + 6, y + 5, 1, 5, C.tim[2]); } P.box(z.x + z.w - 22, y + 3, 11, 11, [C.tim[1], C.tim[2], C.tim[4]]); }
      if (n === 3) { P.rect(z.x + 8, z.y + z.h - 16, 52, 7, C.out); for (x = 0; x < 50; x++) P.rect(z.x + 9 + x, z.y + z.h - 15, 1, 5, (x / 6 | 0) & 1 ? '#e9e2d0' : '#c2473a'); }      // 麵包店的遮陽棚
    });
  }

  // ================================================================ 擺設
  function pot(P, x, y, r, p) { P.disc(x, y, r + 1, null, C.out); P.disc(x, y, r, null, p[1]); P.disc(x - r * 0.25, y - r * 0.3, r * 0.6, null, p[2]); P.set(x - r * 0.4, y - r * 0.5, p[3] || p[2]); }
  function shide(P, x, y) { P.rect(x, y, 3, 2, C.white[3]); P.rect(x + 1, y + 2, 3, 2, C.white[2]); P.rect(x, y + 4, 3, 2, C.white[3]); P.rect(x + 1, y + 6, 2, 2, C.white[1]); }      // 紙垂
  function braid(P, x0, y, x1) { for (var x = x0; x < x1; x++) { var k = (x - x0) / (x1 - x0), sag = Math.round(Math.sin(k * Math.PI) * 3), t = 2 + Math.round(Math.sin(k * Math.PI) * 1.4), j; for (j = -t; j <= t; j++) P.set(x, y + sag + j, Math.abs(j) === t ? C.out : C.rope[clamp(1 + (((x + j) >> 1) & 1) + (j < 0 ? 1 : 0), 0, 3)]); } }      // 注連繩
  var D = {
    throne: function (P, o) {                                // 神座：疊起來的榻榻米，後面立著布幔
      P.shadow(o.x - 4, o.y + 4, o.w + 8, o.h + 12, 0.6); P.box(o.x - 6, o.y - 6, o.w + 12, 9, [C.red[0], C.red[1], C.red[2]]); for (var i = 0; i < 6; i++) P.rect(o.x - 3 + i * 7, o.y - 5, 1, 7, C.red[0]);
      P.box(o.x, o.y + 2, o.w, o.h + 2, [C.mat[0], C.mat[1], C.mat[2]]); P.rect(o.x + 1, o.y + 5, o.w - 2, 1, C.brass[1]); P.rect(o.x + 1, o.y + o.h - 1, o.w - 2, 2, C.indigo[1]); for (i = 0; i < 8; i++) P.set(o.x + 3 + i * 4, o.y + o.h, C.brass[2]);
      P.box(o.x + 8, o.y + 4, o.w - 16, 7, [C.white[0], C.white[1], C.white[3]]); P.rect(o.x - 6, o.y - 7, 3, 20, C.tim[1]); P.rect(o.x + o.w + 3, o.y - 7, 3, 20, C.tim[1]); P.rect(o.x - 5, o.y - 7, 1, 20, C.brass[1]); P.rect(o.x + o.w + 4, o.y - 7, 1, 20, C.brass[1]);
    },
    pillar: function (P, o) { var x = o.x + o.w / 2, y = o.y + o.h / 2, p = o.v ? C.red : C.tim; P.soft(x + 2, y + 4, 7, 5, 0.6); P.disc(x, y, 5.6, null, C.out); P.disc(x, y, 4.6, null, p[1]); P.disc(x - 1, y - 1, 3.2, null, p[2]); P.disc(x - 1.5, y - 1.5, 1.4, null, p[3]); P.rect(x - 1, y - 5, 2, 1, C.brass[2]); P.rect(x - 1, y + 5, 2, 1, C.brass[1]); },
    altar: function (P, o) { P.shadow(o.x + 1, o.y + 4, o.w, o.h + 3, 0.6); P.box(o.x, o.y, o.w, o.h, [C.tim[2], C.tim[3], C.tim[4]]); P.rect(o.x + 3, o.y + 2, o.w - 6, o.h - 4, C.white[2]); P.rect(o.x + 3, o.y + 2, o.w - 6, 1, C.white[3]); P.rect(o.x + 3, o.y + o.h - 3, o.w - 6, 1, C.white[0]); },
    stand: function (P, o) { P.box(o.x, o.y, o.w, o.h + 2, [C.tim[1], C.tim[2], C.tim[3]]); var x = o.x + o.w / 2, y = o.y - 3; P.disc(x, y, 6.4, 4.4, C.out); P.disc(x, y, 5.4, 3.5, C.brass[1]); P.disc(x, y, 4.3, 2.6, '#b8cdd6'); P.line(x - 3, y + 1, x + 1, y - 2, '#f4fbff'); },
    bookrest: function (P, o) { P.shadow(o.x + 2, o.y + 3, o.w, o.h, 0.65); P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); P.rect(o.x + 2, o.y + 1, 12, 6, C.out); P.rect(o.x + 3, o.y + 2, 5, 4, C.paper[2]); P.rect(o.x + 9, o.y + 2, 4, 4, C.paper[1]); P.rect(o.x + 4, o.y + 3, 1, 2, C.ink); P.rect(o.x + 6, o.y + 2, 1, 3, C.ink); P.rect(o.x + 10, o.y + 3, 1, 3, C.ink); },
    chest: function (P, o) { P.shadow(o.x + 2, o.y + 3, o.w, o.h, 0.65); P.box(o.x, o.y, o.w, o.h, [C.tim[0], C.tim[1], C.tim[3]]); P.rect(o.x + 12, o.y + 2, 2, 7, C.brass[1]); P.rect(o.x + 3, o.y + 5, 20, 1, C.tim[0]); P.rect(o.x + 2, o.y + 2, 3, 2, C.brass[1]); P.rect(o.x + 21, o.y + 2, 3, 2, C.brass[1]); },
    drum: function (P, o) { var x = o.x + 8, y = o.y + 8; P.soft(x + 2, y + 5, 11, 8, 0.6); P.rect(x - 10, y + 3, 20, 5, C.out); P.rect(x - 9, y + 4, 18, 3, C.tim[2]); P.disc(x, y, 9, null, C.out); P.disc(x, y, 8, null, C.red[1]); P.disc(x, y, 6.4, null, C.paper[1]); P.disc(x - 1, y - 1, 5, null, C.paper[2]); for (var i = 0; i < 3; i++) { var a = i * 2.09 + 0.4; P.disc(x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4, 1.7, null, C.ink); } for (i = 0; i < 12; i++) P.set(x + Math.cos(i * 0.5236) * 7.4, y + Math.sin(i * 0.5236) * 7.4, C.brass[2]); },
    offertory: function (P, o) { P.shadow(o.x + 2, o.y + 5, o.w, o.h, 0.6); P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[4]]); for (var i = 0; i < 6; i++) { P.rect(o.x + 3, o.y + 2 + i * 1.5, o.w - 6, 1, i & 1 ? C.tim[0] : C.tim[3]); } P.rect(o.x + 1, o.y + 1, 2, o.h - 2, C.brass[1]); P.rect(o.x + o.w - 3, o.y + 1, 2, o.h - 2, C.brass[1]); },
    desk: function (P, o) { P.shadow(o.x + 2, o.y + 4, o.w, o.h, 0.65); P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); P.rect(o.x + 4, o.y + 2, 11, 7, C.out); P.rect(o.x + 5, o.y + 3, 9, 5, '#7c3a3c'); P.rect(o.x + 5, o.y + 3, 9, 1, '#a8585a'); P.rect(o.x + 7, o.y + 4, 3, 3, C.paper[2]); P.rect(o.x + 18, o.y + 2, 6, 5, C.out); P.rect(o.x + 19, o.y + 3, 4, 3, '#4a5560'); P.line(o.x + 16, o.y + 7, o.x + 22, o.y + 8, C.paper[1]); pot(P, o.x + 26, o.y + 4, 2, [C.stone[0], '#6c7d86', '#9db0b8']); },
    stove: function (P, o) { P.box(o.x, o.y, o.w, o.h, [C.stone[0], C.stone[1], C.stone[3]]); P.disc(o.x + 7, o.y + 5, 4.4, 3.6, C.out); P.disc(o.x + 7, o.y + 5, 3, 2.3, C.lava[2]); pot(P, o.x + 18, o.y + 4, 4, ['#4c2f22', '#7c4e36', '#a4714f', '#cb9a74']); P.line(o.x + 21, o.y + 2, o.x + 24, o.y, '#7c4e36', 2); },      // 右邊那一只是土瓶
    shelf: function (P, o) { P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); for (var i = 0; i < 6; i++) P.rect(o.x + 2 + i * 4.5, o.y + 2, 3, 4, [C.indigo[2], C.red[2], C.paper[1], C.moss[3], C.paper[0], C.amber[2]][i]); },
    futon: function (P, o) { P.shadow(o.x + 2, o.y + 3, o.w, o.h, 0.7); P.box(o.x, o.y, o.w, o.h, [C.white[0], C.white[1], C.white[3]]); P.box(o.x + 4, o.y + 2, o.w - 8, 7, [C.white[0], C.white[2], C.white[3]]); P.box(o.x, o.y + 10, o.w, o.h - 10, ['#7a3440', '#9c4a54', '#c07078']); for (var i = 0; i < 9; i++) { var x = o.x + 3 + (i % 3) * 7, y = o.y + 13 + (i / 3 | 0) * 5; P.set(x, y, C.white[3]); P.set(x + 1, y + 1, C.white[3]); } },
    basin: function (P, o) { P.shadow(o.x + 2, o.y + 6, o.w, o.h, 0.6); P.box(o.x, o.y, o.w, o.h, [C.stone[1], C.stone[2], C.stone[4]]); P.rect(o.x + 4, o.y + 3, o.w - 8, o.h - 6, C.out); P.rect(o.x + 5, o.y + 4, o.w - 10, o.h - 8, '#3e6a7c'); for (var i = 0; i < 9; i++) P.rect(o.x + 7 + (i * 11) % 30, o.y + 5 + (i * 3) % 7, 4, 1, i & 1 ? '#6fa0b2' : '#a9d2dc'); P.line(o.x + 2, o.y + 2, o.x + o.w - 3, o.y + 2, '#9aa35a', 2); for (i = 0; i < 3; i++) { P.line(o.x + 10 + i * 10, o.y + 1, o.x + 13 + i * 10, o.y + 9, C.rope[2]); P.disc(o.x + 13 + i * 10, o.y + 9, 1.8, null, C.rope[1]); } },
    ema: function (P, o) { P.shadow(o.x + 2, o.y + 6, o.w, o.h + 4, 0.6); P.rect(o.x - 1, o.y - 5, 3, 17, C.red[1]); P.rect(o.x + o.w - 2, o.y - 5, 3, 17, C.red[1]); P.box(o.x - 3, o.y - 6, o.w + 6, 5, [C.kawara[1], C.kawara[2], C.kawara[4]]); for (var j = 0; j < 2; j++) for (var i = 0; i < 7; i++) { var x = o.x + 3 + i * 6.4 + (j ? 2 : 0), y = o.y + j * 5; P.rect(x, y, 6, 5, C.out); P.rect(x + 1, y + 1, 4, 3, hash(i, j) > 0.5 ? '#d8b078' : '#c79a62'); P.set(x + 2, y + 2, hash(i, j + 3) > 0.6 ? C.red[2] : C.ink); P.set(x + 3, y + 2, C.ink); } },
    lotbox: function (P, o) { P.shadow(o.x + 1, o.y + 4, o.w, o.h, 0.6); P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[4]]); P.disc(o.x + 5, o.y + 4, 2.7, null, C.out); P.disc(o.x + 5, o.y + 4, 1.8, null, C.red[2]); P.line(o.x + 5, o.y + 4, o.x + 8, o.y - 1, C.paper[2]); P.rect(o.x + 9, o.y + 2, 4, 6, C.paper[2]); P.rect(o.x + 10, o.y + 3, 1, 4, C.ink); },
    sacred: function (P, o) { var x = o.x + o.w / 2, y = o.y + o.h / 2; P.soft(x + 4, y + 8, 26, 18, 0.55); P.disc(x, y, 21, 17, C.out); P.disc(x, y, 20, 16, C.tim[1]); for (var i = 0; i < 90; i++) { var a = hash(i, 4) * TAU, r = hash(i, 8); P.line(x + Math.cos(a) * r * 18, y + Math.sin(a) * r * 14, x + Math.cos(a) * (r * 18 + 3), y + Math.sin(a) * (r * 14 + 2.4), i & 1 ? C.tim[2] : C.tim[0]); } for (i = 0; i < 9; i++) { a = i / 9 * TAU + 0.2; P.line(x + Math.cos(a) * 18, y + Math.sin(a) * 14, x + Math.cos(a) * 25, y + Math.sin(a) * 19, C.tim[1], 3); } braid(P, x - 21, y + 7, x + 21); [-14, -5, 5, 13].forEach(function (q) { shide(P, x + q, y + 11 - Math.abs(q) * 0.15); }); },
    wellhead: function (P, o) { P.shadow(o.x + 2, o.y + 5, o.w, o.h, 0.6); P.box(o.x, o.y, o.w, o.h, [C.stone[1], C.stone[2], C.stone[4]]); P.rect(o.x + 4, o.y + 4, o.w - 8, o.h - 8, '#0b1016'); P.line(o.x + 2, o.y + 8, o.x + o.w - 3, o.y + 7, C.tim[3], 2); pot(P, o.x + o.w + 3, o.y + 12, 3.4, [C.tim[1], C.tim[2], C.tim[4]]); },
    shed: function (P, o) { tiles(P, o.x - 2, o.y - 3, o.w + 4, o.h + 3, ROOFS[1], 91, { mid: 0.45 }); P.rect(o.x + 2, o.y + o.h, o.w - 4, 6, C.out); P.rect(o.x + 3, o.y + o.h, o.w - 6, 5, C.tim[2]); P.box(o.x + 20, o.y + o.h - 1, 14, 7, [C.tim[0], C.tim[1], C.tim[3]]); },
    komainu: function (P, o) { var s = o.v ? -1 : 1, x = o.x + 6, y = o.y + 6; P.shadow(o.x + 2, o.y + 5, 12, 12, 0.6); P.box(o.x - 1, o.y - 1, 14, 16, [C.stone[0], C.stone[1], C.stone[3]]); P.disc(x, y + 2, 4, 4.6, C.out); P.disc(x, y + 2, 3.2, 3.8, C.stone[2]); P.disc(x + s, y - 2, 3.6, 3.2, C.out); P.disc(x + s, y - 2, 2.7, 2.4, C.stone[3]); P.set(x + s * 2, y - 3, C.out); P.set(x + s * 2, y - 1, C.red[2]); P.disc(x - s * 3, y + 5, 1.7, null, C.stone[4]); },
    post: function (P, o) { var x = o.x + 5, y = o.y + 5; P.soft(x + 3, y + 5, 8, 6, 0.55); P.disc(x, y, 7, null, C.out); P.disc(x, y, 6, null, C.stone[1]); P.disc(x, y, 4.9, null, C.red[1]); P.disc(x - 1, y - 1, 3.4, null, C.red[2]); P.disc(x - 1.6, y - 1.6, 1.4, null, C.red[4]); },
    bench: function (P, o) { P.shadow(o.x + 2, o.y + 3, o.w, o.h, 0.65); P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[3], C.tim[4]]); P.rect(o.x + 2, o.y + 3, o.w - 4, 1, C.tim[1]); if (!o.v) P.box(o.x + 3, o.y, 10, o.h, [C.red[0], C.red[1], C.red[3]]); },
    oldshrine: function (P, o) { tiles(P, o.x - 3, o.y - 4, o.w + 6, o.h - 2, C.thatch, 55, { mid: 0.5 }); for (var i = 0; i < 60; i++) P.disc(o.x + hash(i, 1) * 34 - 1, o.y - 2 + hash(i, 2) * 18, 1 + hash(i, 3) * 1.6, null, C.moss[1 + (hash(i, 4) * 3 | 0)]); P.rect(o.x + 2, o.y + 17, 28, 7, C.out); P.rect(o.x + 3, o.y + 17, 26, 6, C.tim[1]); P.rect(o.x + 12, o.y + 17, 8, 6, '#0b0a0e'); P.rect(o.x + 4, o.y + 17, 3, 6, C.tim[3]); P.rect(o.x + 25, o.y + 17, 3, 6, C.tim[3]); for (i = 0; i < 4; i++) P.set(o.x + 5, o.y + 18 + i, i & 1 ? C.out : C.tim[4]); braid(P, o.x + 6, o.y + 15, o.x + 26); },
    stone: function (P, o) { var x = o.x + o.w / 2, y = o.y + o.h / 2; P.soft(x + 2, y + 3, o.w * 0.6, o.h * 0.6, 0.6); P.disc(x, y, o.w / 2 + 1, o.h / 2 + 1, C.out); P.disc(x, y, o.w / 2, o.h / 2, C.stone[1]); P.disc(x - 1, y - 1, o.w / 2 - 2, o.h / 2 - 2, C.stone[2]); P.disc(x - 2, y - 2, 2, 1.4, C.stone[3]); P.disc(x + 2, y + 1, 2, 1.4, C.moss[2]); },
    kaki: function (P, o) { var x = o.x + o.w / 2, y = o.y + o.h / 2; P.soft(x + 3, y + 5, 11, 8, 0.6); for (var i = 0; i < 6; i++) { var a = i / 6 * TAU + 0.3; P.line(x, y, x + Math.cos(a) * 11, y + Math.sin(a) * 8, C.tim[1], 3); } P.disc(x, y, 7.6, 6, C.out); P.disc(x, y, 6.6, 5, C.tim[2]); P.disc(x - 1, y - 1, 4, 3, C.tim[3]); },
    sitstone: function (P, o) { D.stone(P, o); var x = o.x + o.w / 2, y = o.y + o.h / 2; P.disc(x - 5, y - 1, 3.6, 2.6, C.stone[4]); P.disc(x + 5, y - 1, 3.6, 2.6, C.stone[4]); },
    stump: function (P, o) { var x = o.x + 6, y = o.y + 5; P.disc(x, y, 6.6, 5.2, C.out); P.disc(x, y, 5.6, 4.2, C.burnt[3]); P.disc(x, y, 3.4, 2.4, C.burnt[1]); P.line(x - 5, y - 2, x - 9, y - 6, C.burnt[2], 2); },
    jizo: function (P, o) { var x = o.x + 4, y = o.y + 4; P.soft(x + 2, y + 3, 5, 4, 0.6); P.disc(x, y + 1, 4.4, 4, C.out); P.disc(x, y + 1, 3.4, 3, C.stone[2]); P.disc(x, y + 2.4, 3, 1.8, C.red[2]); P.disc(x, y - 1, 2.7, null, C.out); P.disc(x, y - 1, 2, null, C.stone[3]); },
    sign: function (P, o) { P.rect(o.x + 5, o.y, 2, 9, C.tim[1]); P.box(o.x, o.y - 3, 13, 7, [C.tim[2], C.tim[3], C.tim[4]]); P.rect(o.x + 3, o.y - 1, 7, 1, C.ink); P.rect(o.x + 3, o.y + 1, 5, 1, C.ink); },
    pole: function (P, o) { var x = o.x + 3, y = o.y + 3; P.soft(x + 2, y + 3, 5, 4, 0.6); P.disc(x, y, 3.8, null, C.out); P.disc(x, y, 2.8, null, C.stone[2]); P.disc(x - 0.6, y - 0.6, 1.4, null, C.stone[4]); },
    vending: function (P, o) { P.shadow(o.x + 1, o.y + 4, o.w, o.h + 2, 0.6); P.box(o.x, o.y, o.w, o.h + 2, ['#8c1f24', '#b8323a', '#e0686c']); P.rect(o.x + 2, o.y + 8, o.w - 4, 4, '#e8f4fa'); for (var i = 0; i < 5; i++) P.rect(o.x + 3 + i * 2, o.y + 9, 1, 2, ['#3d7ab8', '#c2473a', '#4f9a5a', '#d9a33c', '#7a5ab0'][i]); },
    bikes: function (P, o) { for (var i = 0; i < 3; i++) { var x = o.x + 4 + i * 10; P.soft(x + 1, o.y + 5, 3, 6, 0.75); P.line(x, o.y - 3, x, o.y + 1, C.out, 2); P.line(x, o.y + 6, x, o.y + 10, C.out, 2); P.line(x, o.y - 1, x, o.y + 8, ['#8fb0c4', '#c26a4a', '#7a8a58'][i]); P.rect(x - 3, o.y, 7, 1, C.stone[3]); P.rect(x - 1, o.y + 6, 3, 2, C.ink); } },
    mailbox: function (P, o) { P.shadow(o.x + 1, o.y + 3, o.w, o.h, 0.6); P.disc(o.x + 4, o.y + 4, 5, null, C.out); P.disc(o.x + 4, o.y + 4, 4, null, '#b8323a'); P.disc(o.x + 3, o.y + 3, 2, null, '#e0686c'); P.rect(o.x + 1, o.y + 6, 7, 1, C.ink); },
    planter: function (P, o) { P.box(o.x, o.y, o.w, o.h, [C.tim[1], C.tim[2], C.tim[3]]); for (var i = 0; i < 12; i++) P.disc(o.x + 2 + hash(i, o.x) * 14, o.y + 1 + hash(i, 3) * 4, 1.5, null, i % 3 ? C.moss[3] : (o.v ? '#c86aa0' : '#e8c456')); },
    // ---- 只畫、不擋人的
    curtain: function (P, o) { P.rect(o.x, o.y, o.w, o.h, C.out); for (var i = 0; i < o.w - 2; i++) P.rect(o.x + 1 + i, o.y + 1, 1, o.h - 2, i % 3 ? '#8f9a5c' : '#6a7442'); for (i = 0; i < 6; i++) { P.rect(o.x + 6 + i * 37, o.y, 5, o.h, C.red[1]); P.rect(o.x + 7 + i * 37, o.y + 1, 2, o.h - 2, C.brass[2]); } },
    mat: function (P, o) { P.box(o.x, o.y, o.w, o.h, ['#5a2a4a', '#7a3c62', '#9c5a80']); P.rect(o.x + 3, o.y + 3, o.w - 6, o.h - 6, '#874870'); P.set(o.x + o.w / 2, o.y + o.h / 2, C.brass[3]); [[2, 2], [o.w - 3, 2], [2, o.h - 3], [o.w - 3, o.h - 3]].forEach(function (q) { P.set(o.x + q[0], o.y + q[1], C.brass[2]); }); },
    apron: function (P, o) { P.rect(o.x, o.y, 8, 10, C.out); P.rect(o.x + 1, o.y + 1, 6, 8, C.white[2]); P.rect(o.x + 1, o.y + 5, 6, 1, C.red[2]); },
    sword: function (P, o) { P.rect(o.x, o.y, 20, 3, C.out); P.rect(o.x + 1, o.y + 1, 14, 1, C.red[2]); P.rect(o.x + 15, o.y, 2, 3, C.brass[2]); P.rect(o.x + 17, o.y + 1, 3, 1, C.tim[3]); },
    steps: function (P, o) { for (var i = 0; i < 3; i++) P.box(o.x + i * 2, o.y + i * 3, o.w - i * 4, 4, [C.stone[1], C.stone[2], C.stone[3]]); pot(P, o.x + 18, o.y + 2, 1.8, [C.white[0], C.white[1], C.white[3]]); },
    fallen: function (P, o) { for (var i = 0; i < 11; i++) { var x = o.x + hash(i, 61) * o.w, y = o.y + hash(i, 67) * o.h; if (Math.abs(x - o.x - 33) < 8 && y < o.y + 10) continue; P.disc(x, y, 2.2, 2, C.out); P.disc(x, y, 1.6, 1.4, C.kaki[1]); P.set(x - 1, y - 1, C.kaki[3]); } },
    pressed: function (P, o) { for (var i = 0; i < 46; i++) { var a = hash(i, 71) * TAU, r = Math.sqrt(hash(i, 73)), x = o.x + o.w / 2 + Math.cos(a) * r * o.w / 2, y = o.y + o.h / 2 + Math.sin(a) * r * o.h / 2; P.line(x, y, x + 4, y + 1, i & 1 ? C.moss[3] : C.moss[4]); } },
    scorch: function (P, o) {
      var cx = o.x + o.w / 2, cy = o.y + o.h / 2, i; for (i = 0; i < 120; i++) { var a = hash(i, 81) * TAU, r = Math.pow(hash(i, 83), 0.7), x = cx + Math.cos(a) * r * 34, y = cy + Math.sin(a) * r * 29; P.line(x, y, x + Math.cos(a) * 4, y + Math.sin(a) * 3, i % 3 ? C.burnt[0] : C.burnt[3]); }
      P.disc(cx, cy, 9, 7, '#08070b'); P.disc(cx, cy, 6, 4.4, '#020204'); P.line(cx + 9, cy + 4, cx + 15, cy + 1, C.rope[2], 2); P.line(cx + 15, cy + 1, cx + 17, cy + 4, C.rope[3], 2); P.set(cx + 8, cy + 5, C.white[3]); P.disc(cx - 12, cy + 7, 2.4, 1.3, C.out); P.disc(cx - 12, cy + 7, 1.7, 0.8, C.brass[1]); },
    poles: function (P, o) { P.line(o.x, o.y - 6, o.x, o.y + 10, C.tim[2], 2); P.line(o.x + o.w, o.y - 6, o.x + o.w, o.y + 10, C.tim[2], 2); P.line(o.x, o.y, o.x + o.w, o.y, C.tim[4]); P.line(o.x, o.y + 5, o.x + o.w, o.y + 5, C.tim[3]); [[5, 12, C.white], [20, 10, [C.red[0], C.red[1], C.red[2], C.red[3]]], [33, 14, C.white], [50, 9, C.white], [62, 8, ['#31415f', '#43587e', '#5e769e', '#7e95b8']]].forEach(function (q) { P.shadow(o.x + q[0] + 2, o.y + 5, q[1], 9, 0.7); P.rect(o.x + q[0] - 1, o.y - 1, q[1] + 2, 11, C.out); P.rect(o.x + q[0], o.y, q[1], 9, q[2][2]); P.rect(o.x + q[0], o.y, q[1], 1, q[2][3]); P.rect(o.x + q[0] + (q[1] >> 1), o.y + 2, 1, 7, q[2][1]); }); },
    rope: function () { /* 掛在正面，畫在 tops */ }, roofW: function (P, o) { [[2, 2], [o.w - 6, 2], [2, o.h - 6], [o.w - 6, o.h - 6]].forEach(function (q) { P.box(o.x + q[0], o.y + q[1], 5, 5, [C.tim[1], C.tim[2], C.tim[4]]); }); }
  };
  // 燈本體（不含火光）
  function lampBody(P, l) {
    var x = Math.round(l.x), y = Math.round(l.y);
    if (l.kind === 'toro') { P.soft(x + 3, y + 5, 8, 6, 0.6); P.box(x - 6, y - 5, 13, 13, [C.stone[1], C.stone[2], C.stone[4]]); P.box(x - 4, y - 3, 9, 9, [C.stone[0], C.stone[1], C.stone[3]]); P.disc(x, y + 1, 2, null, C.out); if (hash(x, y) > 0.4) { P.disc(x - 4, y + 5, 2, 1.4, C.moss[2]); P.disc(x + 4, y - 3, 1.6, 1.2, C.moss[3]); } }
    else if (l.kind === 'candle') { P.disc(x, y + 2, 3, 2, C.out); P.disc(x, y + 2, 2, 1.2, C.brass[2]); P.rect(x - 1, y - 2, 2, 4, C.white[2]); }
    else if (l.kind === 'andon') { P.shadow(x - 3, y, 9, 8, 0.65); P.box(x - 4, y - 4, 9, 10, [C.tim[1], C.paper[0], C.paper[1]]); P.rect(x - 2, y - 2, 5, 6, C.paper[1]); P.rect(x, y - 3, 1, 8, C.tim[2]); }
    else if (l.kind === 'paper') { P.line(x, y + 8, x, y + 2, C.tim[2], 2); P.disc(x, y, 5.2, 4.6, C.out); P.disc(x, y, 4.2, 3.7, C.red[2]); P.rect(x - 4, y - 1, 9, 1, C.red[1]); P.disc(x - 1, y - 1, 1.6, null, C.red[4]); P.rect(x - 2, y - 5, 5, 2, C.ink); }
    else if (l.kind === 'street') { P.soft(x + 2, y + 3, 4, 3, 0.6); P.disc(x, y, 3.6, null, C.out); P.disc(x, y, 2.6, null, C.stone[3]); P.disc(x, y, 1.4, null, '#f2ecd0'); }
  }
  function paint(map) {
    var P = new Pix(map.PW, map.PH); ground(P, map); forest(P, map); walls(P, map); homes(P, map);
    // 神樂殿：高起來的台子，邊上有欄
    var sx = 45 * T, sy = 49 * T, sw = 11 * T, sh = 11 * T, i; P.shadow(sx + 3, sy + sh, sw, 8, 0.55); P.shadow(sx + sw, sy + 4, 5, sh, 0.6); P.rect(sx - 3, sy - 3, sw + 6, 3, C.red[1]); P.rect(sx - 3, sy - 3, sw + 6, 1, C.red[3]); P.rect(sx - 3, sy, 3, sh, C.red[1]); P.rect(sx + sw, sy, 3, sh, C.red[0]); P.rect(sx - 3, sy + sh, sw + 6, 5, C.red[0]); P.rect(sx - 3, sy + sh, sw + 6, 1, C.red[3]); for (i = 0; i < 12; i++) P.rect(sx - 2 + i * 16, sy - 3, 2, 3, C.brass[2]);
    for (i = 0; i < 64; i++) { var a = i / 64 * TAU; if (i % 4 < 3) P.set(50.5 * T + Math.cos(a) * 26, 54.5 * T + Math.sin(a) * 26, C.woodL); }
    for (i = 0; i < map.decos.length; i++) if (D[map.decos[i].type]) D[map.decos[i].type](P, map.decos[i]);
    for (i = 0; i < map.objects.length; i++) if (D[map.objects[i].type]) D[map.objects[i].type](P, map.objects[i]);
    for (i = 0; i < map.lamps.length; i++) lampBody(P, map.lamps[i]);
    return P;
  }

  // ================================================================ 蓋在人上面的
  function tops(map) {
    var P = new Pix(map.PW, map.PH), x, i;
    // 鳥居：笠木、貫、額
    var tx = 33 * T, ty = 62.4 * T; P.rect(tx - 62, ty - 9, 124, 8, C.out); P.rect(tx - 61, ty - 8, 122, 3, C.kawara[1]); P.rect(tx - 61, ty - 8, 122, 1, C.kawara[3]); P.rect(tx - 60, ty - 5, 120, 3, C.red[2]); P.rect(tx - 60, ty - 5, 120, 1, C.red[4]); P.rect(tx - 54, ty + 1, 108, 5, C.out); P.rect(tx - 53, ty + 2, 106, 3, C.red[1]); P.rect(tx - 53, ty + 2, 106, 1, C.red[3]); P.box(tx - 7, ty - 4, 14, 9, [C.brass[1], C.indigo[1], C.brass[3]]); P.rect(tx - 3, ty - 1, 6, 3, C.brass[2]); braid(P, tx - 40, ty + 7, tx + 40); [-30, -12, 8, 26].forEach(function (q) { shide(P, tx + q, ty + 12); });
    // 手水舍的屋簷（半透明，看得到底下）
    var W = new Pix(64, 36); tiles(W, 0, 0, 64, 36, C.kawara, 12, { mid: 0.5 }); for (i = 3; i < W.d.length; i += 4) if (W.d[i]) W.d[i] = 150; P.blit(W, 21.5 * T - 32, 53.3 * T - 22);
    // 御神木、柿子樹的樹冠（淡一點，走到底下看得到自己）
    crown(P, 49.5 * T, 35 * T, 36, C.cedar, 5, { bare: 1, flat: 0.8, a: 205 }); crown(P, 47.6 * T, 36.3 * T, 20, C.cedar, 8, { bare: 1, a: 205 }); crown(P, 51.5 * T, 36.2 * T, 21, C.cedar, 3, { bare: 1, a: 205 });
    crown(P, 44.6 * T, 11.8 * T, 30, C.amber, 4, { bare: 1, flat: 0.78, a: 190 }); crown(P, 43 * T, 12.9 * T, 17, C.maple, 6, { bare: 1, a: 190 }); for (i = 0; i < 17; i++) { x = 44.6 * T + (hash(i, 31) - 0.5) * 50; var y = 11.9 * T + (hash(i, 37) - 0.5) * 34; P.disc(x, y, 2.9, 2.7, C.out); P.disc(x, y, 2.1, 1.9, C.kaki[i % 3 ? 2 : 1]); P.set(x - 1, y - 1, C.kaki[3]); P.set(x, y - 2, C.moss[2]); }
    P.line(44.2 * T, 9.7 * T, 44.5 * T, 10.4 * T, C.red[2], 2); P.disc(44.4 * T, 9.5 * T, 3.4, 3.1, C.out); P.disc(44.4 * T, 9.5 * T, 2.6, 2.3, C.kaki[2]); P.set(44.2 * T, 9.3 * T, C.kaki[3]);      // 樹頂
    // 本殿正面的注連繩和鈴繩；神樂殿角落之間的繩子
    braid(P, 29.9 * T, 46.4 * T, 36.1 * T); [-34, -18, 14, 32].forEach(function (q) { shide(P, tx + q, 46.9 * T); });
    [[45.3, 49.3, 55.7, 49.3], [45.3, 59.6, 55.7, 59.6]].forEach(function (q) { for (i = 0; i <= 40; i++) { var k = i / 40; P.set((q[0] + (q[2] - q[0]) * k) * T, (q[1] + Math.sin(k * Math.PI) * 0.5) * T, C.rope[2]); if (i % 10 === 5) shide(P, (q[0] + (q[2] - q[0]) * k) * T - 1, (q[1] + Math.sin(k * Math.PI) * 0.5) * T + 1); } });
    // 電線
    var poles = map.objects.filter(function (o) { return o.type === 'pole'; }); function wire(a, b, off) { for (var k = 0; k <= 60; k++) { var q = k / 60; P.set(a.x + 3 + (b.x - a.x) * q + off, a.y + 2 + (b.y - a.y) * q + Math.sin(q * Math.PI) * 7 + off, '#15161c', 200); } } for (i = 0; i < 4; i++) { wire(poles[i], poles[i + 1], -2); wire(poles[i], poles[i + 1], 2); } for (i = 5; i < 9; i++) { wire(poles[i], poles[i + 1], -2); wire(poles[i], poles[i + 1], 2); } wire(poles[2], poles[7], 0); poles.forEach(function (o) { P.rect(o.x - 5, o.y + 1, 16, 2, C.tim[2]); P.rect(o.x - 5, o.y, 2, 2, C.white[2]); P.rect(o.x + 9, o.y, 2, 2, C.white[2]); });
    return P;
  }
  // 屋頂：本殿是厚厚的檜皮葺（中間一條脊、千木和鰹木），社務所是瓦
  function roof(id, map) {
    var z = map.zones.filter(function (q) { return q.id === id; })[0], m = 8, P = new Pix(z.w + m * 2, z.h + m * 2 + 4), w = P.w, h = P.h - 4, i, j; P.x = z.x - m; P.y = z.y - m - 4;
    if (id !== 'hall') { tiles(P, 0, 0, w, h, C.kawara, 33, { mid: 0.5 }); return P; }
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) { var e = Math.round(Math.pow(Math.abs(i - w / 2) / (w / 2), 3) * 5); if (j < 5 - e && j < 3 || j > h - 1) continue; var mid = h * 0.44, d = Math.abs(j - mid), s = j > mid, k = (s ? 1.5 : 2.7) - d / h * (s ? 1.5 : 1.7) + (d % 9 < 1 ? -0.9 : (d % 9 < 2 ? 0.5 : 0)) + (vn(i / 2.4, j / 7) - 0.5) * 1.3 + (vn(i / 26, j / 19) - 0.5) * 1.3; var c = C.thatch[clamp(Math.round(k), 0, 4)]; if (vn(i / 9 + 50, j / 8) > 0.77) c = C.moss[clamp(Math.round(k), 0, 3)]; P.set(i, j, j === 0 || i === 0 || i === w - 1 || j >= h - 1 ? C.out : c); }
    var y = Math.round(h * 0.44); P.rect(0, y - 6, w, 12, C.out); P.rect(1, y - 5, w - 2, 10, C.tim[2]); P.rect(1, y - 5, w - 2, 2, C.tim[4]); P.rect(1, y + 3, w - 2, 2, C.tim[1]);
    for (i = 0; i < 6; i++) { var x = 34 + i * ((w - 68) / 5); P.rect(x - 4, y - 11, 9, 22, C.out); P.rect(x - 3, y - 10, 7, 20, C.tim[3]); P.rect(x - 3, y - 10, 2, 20, C.tim[4]); P.rect(x - 3, y - 10, 7, 2, C.brass[2]); P.rect(x - 3, y + 8, 7, 2, C.brass[1]); }
    [[6, 1], [w - 7, -1]].forEach(function (q) { P.line(q[0], y - 20, q[0] + q[1] * 14, y + 18, C.out, 5); P.line(q[0] + q[1] * 14, y - 20, q[0], y + 18, C.out, 5); P.line(q[0], y - 20, q[0] + q[1] * 14, y + 18, C.tim[3], 3); P.line(q[0] + q[1] * 14, y - 20, q[0], y + 18, C.tim[4], 3); });
    for (j = h; j < h + 4; j++) for (i = 4; i < w - 4; i++) P.set(i, j, C.out, 90); return P;
  }

  // ================================================================ 演出放的東西
  var food = {
    sake: function (P) { P.rect(5, 2, 4, 3, C.white[2]); P.disc(7, 8, 3.4, 3.6, C.white[2]); P.disc(6, 7, 1.6, null, C.white[3]); P.rect(5, 9, 5, 1, C.indigo[2]); P.disc(12, 11, 2.2, 1.6, C.red[1]); P.disc(12, 10.6, 1.4, 0.8, '#d9e6ea'); },
    rice: function (P) { P.disc(7, 9, 4.4, 3, C.red[1]); P.disc(7, 7.4, 3.6, 2.6, C.white[3]); P.disc(6, 6.6, 1.8, 1.2, '#ffffff'); P.rect(4, 10, 7, 1, C.brass[2]); },
    mochi: function (P) { P.disc(7, 9.4, 4.8, 2.8, C.white[1]); P.disc(7, 8.6, 4.4, 2.3, C.white[3]); P.disc(7, 5.6, 3, 2, C.white[3]); P.set(7, 3.6, C.kaki[2]); P.rect(3, 12, 9, 1, C.tim[3]); },
    kaki: function (P) { P.disc(7, 8, 4, 3.5, C.kaki[1]); P.disc(6, 7, 2.5, 2, C.kaki[2]); P.set(5, 6, C.kaki[3]); P.rect(5, 4, 5, 2, C.moss[2]); P.set(7, 3, C.tim[2]); },
    half: function (P) { P.disc(7, 8, 4.2, 3.3, C.kaki[1]); P.disc(7, 7.4, 3.3, 2.3, C.kaki[3]); P.line(7, 6, 7, 9, C.kaki[1]); P.set(5, 7, C.tim[1]); P.set(9, 7, C.tim[1]); P.set(6, 9, C.tim[1]); },
    meat: function (P) { P.disc(7, 10, 6, 3.4, C.white[2]); P.disc(7, 8, 5, 3.6, '#6e1a1e'); P.disc(6, 7, 3.4, 2.2, '#a22c30'); P.disc(8.4, 7.4, 1.5, 1.1, '#f0dcc8'); P.set(4, 6, '#e0686c'); P.set(11, 10, '#8c1418'); P.set(3, 12, '#8c1418'); }
  };
  var THINGS = {
    lant: function (P, b) { if (b) { P.disc(11, 16, 7, 3.4, C.red[0]); P.line(4, 14, 18, 17, C.tim[2], 2); P.disc(14, 15, 4, 3, C.red[1]); P.line(11, 13, 16, 17, C.red[0]); } else { P.line(11, 21, 11, 12, C.tim[2], 2); P.disc(11, 8, 5.4, 6, C.red[2]); P.rect(6, 6, 11, 1, C.red[1]); P.rect(6, 10, 11, 1, C.red[1]); P.disc(9, 6, 2, null, C.red[4]); P.rect(8, 1, 7, 2, C.ink); } },
    jar: function (P, b) { if (b) { [[5, 15], [12, 17], [16, 13], [9, 12]].forEach(function (q, i) { P.disc(q[0], q[1], 3 - (i & 1), 2, C.white[1 + (i & 1)]); }); P.line(8, 18, 15, 15, '#7fa0ac', 1); } else { P.disc(11, 14, 5, 5, C.white[1]); P.disc(10, 13, 3.4, 3.6, C.white[3]); P.disc(11, 9, 2.6, 1.6, C.white[2]); P.disc(11, 9, 1.4, 0.8, C.ink); P.line(11, 9, 8, 2, C.moss[2]); P.line(11, 9, 14, 3, C.moss[3]); [[6, 4], [8, 1.6], [11, 1], [14, 2], [16, 4.4], [12, 4], [9, 5]].forEach(function (q, i) { P.disc(q[0], q[1], 1.7, 1.4, C.moss[1 + i % 3]); }); } },
    screen: function (P, b) { if (b) { P.box(1, 10, 20, 10, [C.tim[1], C.tim[2], C.tim[3]]); P.rect(3, 12, 7, 6, C.paper[1]); P.line(12, 12, 18, 18, C.out); P.rect(12, 12, 6, 3, C.paper[0]); } else { P.box(0, 8, 22, 6, [C.tim[1], C.tim[2], C.tim[3]]); for (var i = 0; i < 3; i++) P.rect(2 + i * 7, 9, 5, 4, i & 1 ? C.brass[2] : C.paper[2]); } },
    broom: function (P, b) { if (b) { P.line(2, 16, 19, 12, C.tim[3], 1); P.disc(4, 16, 3.4, 2.4, C.rope[1]); } else { P.line(11, 2, 11, 14, C.tim[3], 1); P.disc(11, 17, 3, 4, C.rope[1]); P.line(9, 15, 9, 20, C.rope[2]); P.line(12, 15, 13, 20, C.rope[0]); P.rect(9, 13, 5, 1, C.red[2]); } },
    tub: function (P, b) { if (b) { P.disc(11, 15, 8, 4, '#3e6a7c'); P.disc(13, 13, 5, 4, C.tim[2]); P.disc(15, 13, 3, 3, C.tim[0]); } else { P.disc(11, 12, 6.4, 5.4, C.tim[2]); P.disc(11, 11, 5, 4, C.tim[0]); P.disc(11, 11, 4, 3, '#4f7f92'); P.rect(9, 10, 3, 1, '#a9d2dc'); } },
    flag: function (P, b) { if (b) { P.line(1, 18, 20, 14, C.tim[3], 1); P.disc(8, 16, 6, 2.6, C.white[1]); P.rect(5, 15, 4, 1, C.red[2]); } else { P.line(7, 1, 7, 21, C.tim[3], 1); P.rect(8, 2, 7, 15, C.white[2]); P.rect(8, 2, 7, 1, C.white[3]); P.rect(10, 5, 3, 3, C.red[2]); P.rect(10, 10, 3, 4, C.ink); } },
    plaque: function (P, b) { if (b) { [[4, 14], [11, 17], [15, 12]].forEach(function (q) { P.box(q[0], q[1], 7, 5, ['#8f6a3c', '#c79a62', '#e0bc86']); }); } else { P.rect(2, 4, 18, 2, C.red[1]); P.rect(3, 4, 2, 14, C.red[1]); P.rect(17, 4, 2, 14, C.red[1]); for (var i = 0; i < 3; i++) P.box(5 + i * 4, 7 + (i & 1), 5, 6, ['#8f6a3c', '#c79a62', '#e0bc86']); } },
    charm: function (P, b, f) { P.rect(8, 8, 6, 8, C.red[2]); P.rect(8, 8, 6, 1, C.red[4]); P.rect(10, 10, 2, 4, C.brass[3]); P.line(11, 8, 11, 5, C.white[3]); P.disc(11, 5, 1.2, null, C.white[3]); if ((f & 3) === 1) { P.set(16, 6, '#ffffff'); P.set(15, 6, C.brass[3]); P.set(17, 6, C.brass[3]); P.set(16, 5, C.brass[3]); P.set(16, 7, C.brass[3]); } },
    easel: function (P) { P.line(5, 20, 10, 6, C.tim[2], 1); P.line(17, 20, 12, 6, C.tim[2], 1); P.rect(5, 15, 12, 2, C.tim[3]); P.disc(11, 9, 6.2, null, C.out); P.disc(11, 9, 5.2, null, C.brass[2]); P.disc(11, 9, 4, null, '#a9c6d2'); P.line(8, 11, 13, 6, '#f4fbff', 1); P.set(9, 12, '#dff2f8'); },
    seal: function (P, b, f) { P.line(4, 20, 4, 8, C.tim[3], 1); P.line(18, 20, 18, 8, C.tim[3], 1); P.line(4, 9, 18, 9, C.rope[2]); shide(P, 6, 10); shide(P, 14, 10); P.rect(9, 15, 4, 5, C.white[2]); P.rect(9, 19, 4, 1, C.white[0]); if (!b) { var k = f & 3; P.disc(11, 12 - (k === 1 ? 1 : 0), 1.9, 2.8, '#6fd0e0'); P.disc(11, 12.6, 1.1, 1.6, '#e8ffff'); P.set(11 + (k === 2 ? 1 : 0), 8 - (k & 1), '#bff4fa'); } else P.set(11, 14, C.ink); }
  };
  function item(kind, broke, f) { var P = new Pix(22, 22, 11, 17); if (THINGS[kind]) THINGS[kind](P, broke, f || 0); return P.ink(); }
  function dish(kind) { var P = new Pix(15, 15, 7, 10); if (food[kind]) food[kind](P); return P.ink(); }
  // 鈴：0 靜止、1 ~ 6 晃
  function bell(f, small) { var P = new Pix(small ? 11 : 25, small ? 13 : 27, small ? 5 : 12, small ? 3 : 7), s = [0, 1, 0.5, -0.9, -0.3, 0.6, 0][f % 7], r = small ? 2.6 : 5.2, x = (small ? 5 : 12) + s * (small ? 1.6 : 3.4), y = small ? 7 : 11; P.line(small ? 5 : 12, 0, x, y - r, C.rope[2], small ? 1 : 2); P.disc(x, y, r, null, C.brass[1]); P.disc(x - r * 0.25, y - r * 0.3, r * 0.6, null, C.brass[2]); P.set(x - r * 0.45, y - r * 0.5, C.brass[3]); P.rect(x - r * 0.7, y + r * 0.35, r * 1.5, 1, C.ink); if (!small) { P.line(x, y + r, x - s * 3, 25, C.red[2], 2); P.line(x + 2, y + r, x + 2 - s * 4, 24, C.white[2], 1); } return P.ink(); }

  // ================================================================ 玩家自己
  var KAZE = 8;
  function kaze(f, fast, dim) {
    var P = new Pix(44, 44, 22, 22), i, k, t = f / KAZE * TAU;
    for (var y = -9; y <= 9; y++) for (var x = -9; x <= 9; x++) { var a = Math.atan2(y, x), r = Math.hypot(x, y / 0.84), L = 6.6 + Math.sin(a * 3 + t) * 1.2 + Math.sin(a * 2 - t) * 0.9; if (r > L) continue; P.set(22 + x, 23 + y, r > L - 1.2 ? '#2c2633' : (hash(x + f, y) > 0.86 ? '#3d3545' : (x + y < -5 ? '#2b2533' : '#17131c'))); }
    for (k = 0; k < 3; k++) { var q = (f + k * 3) % KAZE, b = k * 2.1 + 0.5, d = 5 + q * 0.5; if (q < 5) { P.disc(22 + Math.cos(b) * d, 24 + Math.sin(b) * d * 0.8 + q * 0.5, 1.7 - q * 0.25, null, '#17131c'); } }      // 往下滴
    P.set(20, 21, '#e9e4f2'); P.set(24, 21, '#e9e4f2'); if (f % KAZE === 5) { P.set(20, 21, '#17131c'); P.set(24, 21, '#17131c'); }
    for (k = 0; k < (fast ? 4 : 3); k++) for (i = 0; i < 26; i++) {      // 繞著的風：一道一道的弧，尾巴淡掉
      var g = t * (k & 1 ? -1 : 1) * 1 + k * 2.1 + i * 0.085 * (k & 1 ? -1 : 1), R = 10.5 + k * 2.5 + Math.sin(g * 2 + k) * 1.3, al = (i / 26) * (dim ? 120 : 235); P.set(22 + Math.cos(g) * R, 22 + Math.sin(g) * R * 0.86, i > 18 ? '#ffffff' : '#cfd8e6', al); if (i > 20) P.set(22 + Math.cos(g) * (R - 1), 22 + Math.sin(g) * (R - 1) * 0.86, '#e8eef6', al);
    }
    return P;
  }
  // 影子
  function shade(f) { var P = new Pix(40, 30, 14, 8), i, x, y, a, r, t = f / KAZE * TAU; for (y = -8; y <= 8; y++) for (x = -12; x <= 12; x++) { a = Math.atan2(y, x); r = Math.hypot(x / 1.1, y / 0.62); if (r < 8 + Math.sin(a * 3 + t) * 1.6) P.set(18 + x, 13 + y, '#06050a', 210); } for (i = 0; i < 5; i++) { a = 0.1 + i * 0.34 + Math.sin(t + i) * 0.12; P.line(18 + Math.cos(a) * 6, 14 + Math.sin(a) * 4, 18 + Math.cos(a) * (15 + Math.sin(t + i * 2) * 2), 14 + Math.sin(a) * 10, '#06050a', 2, 210); } return P; }
  function mud(r, f) { var P = new Pix(30, 22, 15, 11), x, y; for (y = -10; y <= 10; y++) for (x = -14; x <= 14; x++) { var a = Math.atan2(y / 0.66, x), q = Math.hypot(x / 1.16, y / 0.68), L = r * (1 + 0.17 * Math.sin(a * 3 + r) + 0.12 * Math.sin(a * 5 + r * 3)); if (q > L) continue; P.set(15 + x, 11 + y, q > L - 1.3 ? '#2b2432' : '#120f17'); } P.set(15 - r * 0.4, 10 - r * 0.25, '#8f84a6'); P.set(16 - r * 0.4, 10 - r * 0.25, '#4a4258'); P.set(15 + r * 0.2, 11 + r * 0.2, '#3a3245'); if (f % 6 < 2) { P.disc(15 + r * 0.3, 11, 1.4, 1, f % 6 ? '#4a4258' : '#2b2432'); } return P; }
  // ---------------------------------------------------------------- 一次性的影格：每個函式 (第幾格) → 圖；null = 演完了
  var FX = {
    gust: function (f, dir) {                                 // 一陣風：往前推開的弧線和葉子
      if (f > 7) return null; var P = new Pix(150, 150, 75, 75), c = Math.cos(dir), s = Math.sin(dir), k, i, d = 12 + f * 8.4; for (k = 0; k < 4; k++) for (i = -14; i <= 14; i++) { var q = d - k * 7 - i * i * 0.06, o = i * (1.1 + d * 0.022); if (q < 6 || hash(i + k * 40, f >> 1) < f * 0.085) continue; P.set(75 + c * q - s * o, 75 + s * q + c * o, k ? '#cfd8e6' : '#ffffff', 245 - k * 46 - f * 16); }
      for (i = 0; i < 9; i++) { q = d - 4 - hash(i, 3) * 22; o = (hash(i, 5) - 0.5) * (18 + d * 0.7); if (q > 4) { P.set(75 + c * q - s * o, 75 + s * q + c * o, [C.maple, C.amber, C.gold][i % 3][3]); P.set(76 + c * q - s * o, 75 + s * q + c * o, [C.maple, C.amber, C.gold][i % 3][2]); } } return P; },
    splash: function (f, hit) { if (f > 5) return null; var P = new Pix(48, 48, 24, 24), i; for (i = 0; i < 15; i++) { var a = hash(i, 21) * TAU, r = (2 + f * 3.4) * (0.5 + hash(i, 23) * 0.8), z = (1 - f / 6) * (hit ? 3.2 : 2.5); P.disc(24 + Math.cos(a) * r, 24 + Math.sin(a) * r * 0.8 - Math.sin(f / 5 * Math.PI) * 4 * hash(i, 27), z, null, i & 1 ? '#17131c' : '#2c2633'); } if (hit && f < 3) { P.disc(24, 24, 6 - f * 1.6, null, '#e9e4f2'); } return P; },
    suck: function (f) { if (f > 5) return null; var P = new Pix(100, 100, 50, 50), i, k; for (i = 0; i < 20; i++) { var a = hash(i, 41) * TAU + f * 0.25, r = (44 - f * 8) * (0.6 + hash(i, 43) * 0.4); for (k = 0; k < 6; k++) P.set(50 + Math.cos(a + k * 0.05) * (r + k * 1.4), 50 + Math.sin(a + k * 0.05) * (r + k * 1.4) * 0.84, k > 3 ? '#4a4258' : '#1d1826', 240 - k * 30); } return P; },
    ring: function (f, big) { if (f > 6) return null; var n = big ? 130 : 60, P = new Pix(n, n, n / 2, n / 2), c = n / 2, i, r = (big ? 10 : 5) + f * (big ? 8.4 : 3.6), N = Math.ceil(r * 6.4); for (i = 0; i < N; i++) { var a = i / N * TAU; if ((i * 7 + f) % 9 < f) continue; P.set(c + Math.cos(a) * r, c + Math.sin(a) * r * 0.86, f < 3 ? '#fff6cf' : C.brass[2], 250 - f * 26); if (f < 4) P.set(c + Math.cos(a) * (r - 2), c + Math.sin(a) * (r - 2) * 0.86, C.brass[1], 150); } return P; },
    boom: function (f) {                                      // 一圈貼著地面往外跑
      if (f > 9) return null; var P = new Pix(220, 220, 110, 110), i, r = 8 + f * 11.5, N = Math.ceil(r * 6.6); for (i = 0; i < N; i++) { var a = i / N * TAU, w = 5 - f * 0.42; if (hash(i >> 2, f) < f * 0.07) continue; for (var k = 0; k < w; k++) P.set(110 + Math.cos(a) * (r - k), 110 + Math.sin(a) * (r - k) * 0.8, k < 1 ? '#ffffff' : (k < 3 ? '#dfe5ee' : '#aeb7c8'), 250 - f * 20 - k * 20); }
      for (i = 0; i < 11; i++) { a = i / 11 * TAU + hash(i, 51); var L = 12 + hash(i, 53) * 26, x = 110, y = 110; for (k = 0; k < 6; k++) { var nx = x + Math.cos(a) * L / 6, ny = y + Math.sin(a) * L / 6 * 0.8; if (k / 6 < (f + 1) / 3) P.line(x, y, nx, ny, '#201d26', k < 2 ? 2 : 1, 230 - f * 12); x = nx; y = ny; a += (hash(i, k + 60) - 0.5) * 0.9; } } for (i = 0; i < 24; i++) { a = hash(i, 71) * TAU; L = r * (0.5 + hash(i, 73) * 0.6); if (f < 8) P.disc(110 + Math.cos(a) * L, 110 + Math.sin(a) * L * 0.8 - Math.sin(f / 9 * Math.PI) * 14 * hash(i, 77), 2.2 - f * 0.18, null, i & 1 ? '#8d8e96' : '#c6c2c8'); } return P; },
    pop: function (f, kind) { if (f > 7) return null; var P = new Pix(70, 70, 35, 35), i, big = kind === 'brute', pal = kind === 'andon' ? ['#ffe6a0', '#f0872e', '#8a3a12'] : ['#5a5870', '#3b3a4c', '#1d1a28']; for (i = 0; i < (big ? 40 : 20); i++) { var a = hash(i, 91) * TAU, r = (big ? 6 : 3) + f * (big ? 3.4 : 2.4) * (0.4 + hash(i, 93)), z = (big ? 4 : 2.6) * (1 - f / 8); P.disc(35 + Math.cos(a) * r, 35 + Math.sin(a) * r * 0.85 - f * 1.3, z, null, pal[i % 3]); } return P; },
    shard: function (f) { if (f > 6) return null; var P = new Pix(60, 60, 30, 30), i; for (i = 0; i < 16; i++) { var a = hash(i, 101) * TAU, r = f * 3.6 * (0.5 + hash(i, 103)), y = 30 + Math.sin(a) * r * 0.7 - Math.sin(f / 6 * Math.PI) * 9 * hash(i, 107); P.rect(30 + Math.cos(a) * r, y, 1 + (i % 3), 1 + (i & 1), [C.tim[3], C.tim[2], C.paper[1], C.red[2]][i & 3]); } return P; },
    spark: function (f) { if (f > 7) return null; var P = new Pix(80, 80, 40, 40), i; for (i = 0; i < 22; i++) { var a = i / 22 * TAU + f * 0.16, r = 8 + f * 3.6 + hash(i, 111) * 6, c = [C.brass[3], '#ffffff', C.brass[2]][i % 3]; P.set(40 + Math.cos(a) * r, 40 + Math.sin(a) * r * 0.84 - f, c, 255 - f * 24); if (f < 5) { P.set(41 + Math.cos(a) * r, 40 + Math.sin(a) * r * 0.84 - f, c, 160); P.set(40 + Math.cos(a) * r, 41 + Math.sin(a) * r * 0.84 - f, c, 160); } } return P; },
    slam: function (f) { if (f > 6) return null; var P = new Pix(110, 110, 55, 55), i, r = 10 + f * 6, N = Math.ceil(r * 6.2); for (i = 0; i < N; i++) { var a = i / N * TAU; if (hash(i >> 1, f) < f * 0.1) continue; P.set(55 + Math.cos(a) * r, 55 + Math.sin(a) * r * 0.8, '#c9bfae', 230 - f * 26); P.set(55 + Math.cos(a) * (r - 1), 55 + Math.sin(a) * (r - 1) * 0.8, '#6d5f52', 200 - f * 24); } for (i = 0; i < 9; i++) { a = i / 9 * TAU + 0.3; P.line(55 + Math.cos(a) * 6, 55 + Math.sin(a) * 5, 55 + Math.cos(a) * (12 + f * 3), 55 + Math.sin(a) * (9 + f * 2.4), '#1a161c', 1, 230 - f * 30); } return P; },
    claw: function (f) { if (f > 4) return null; var P = new Pix(40, 40, 20, 20), i, k; for (i = -1; i <= 1; i++) for (k = 0; k < 16; k++) if (k / 16 < (f + 1) / 2.5 && k / 16 > (f - 2) / 3) P.rect(9 + k * 1.3 + i * 4, 8 + k * 1.5 - i * 2, 2, 2, k > 11 ? '#ffffff' : '#c2344a', 255 - f * 30); return P; },
    miracle: function (f) {                                   // 風繞著轉三圈，葉子、鈴的光點
      if (f > 15) return null; var P = new Pix(90, 90, 45, 50), i, t = f / 16; for (i = 0; i < 60; i++) { var q = i / 60, g = (t * 3 - q * 0.9) * TAU, R = 16 + 10 * Math.sin(t * Math.PI), u = t - q * 0.3; if (u < 0) continue; P.set(45 + Math.cos(g) * R, 52 + Math.sin(g) * R * 0.5 - u * 26, i < 20 ? '#ffffff' : '#cfd8e6', 240 * (1 - q)); } for (i = 0; i < 12; i++) { g = (t * 3 + i / 12) * TAU; R = 18 + hash(i, 5) * 10; P.rect(45 + Math.cos(g) * R, 50 + Math.sin(g) * R * 0.5 - t * 20 * hash(i, 9), 2, 1, [C.maple, C.amber, C.gold][i % 3][3 + (i & 1)]); } return P; }
  };
  return { C: C, Pix: Pix, paint: paint, tops: tops, roof: roof, item: item, dish: dish, bell: bell, kaze: kaze, KAZE: KAZE, shade: shade, mud: mud, FX: FX, crown: crown, hash: hash, vn: vn, rgb: rgb };
});
