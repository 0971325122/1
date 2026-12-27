/*
 * PIXEL ARENA - 賭局的像素圖（V0.56 第 6 批，PA.PitArt）：撲克牌、骰子、籌碼、輪盤、倍率轉盤、老虎機的符號、數字
 *
 * 只算像素、不碰 canvas，瀏覽器和 Node 都能載入。每一張回傳 { w, h, d（RGBA） }；用到才算、算過留著。畫到哪裡在 pit.js。
 * 會動的東西是一格一格不同的圖（骰子滾、輪盤轉、轉輪跑），不是把一張圖拿來轉。
 *
 *   cardFace(c) 20×28 的牌（c = 0 ～ 51）   cardBack()   mini(c) 13×18 的小牌   die(點數) 15×15   dieRoll(第幾格) 滾動中的骰子   cup(第幾格) 骰盅
 *   chip(k) 11×11 籌碼（從上面看）   stackSide(k) 13×5 籌碼（從旁邊看）   wheel(數字的順序, 全部幾格, 轉到哪裡, 球在哪一格或 −1) 111×111   rim(排法, 轉到哪裡) 倍率轉盤
 *   symbol(第幾種) 22×22 老虎機的符號   text(字串, 顏色, 放大幾倍) 數字和英文字母
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.PitArt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var INK = [14, 11, 18], TAU = Math.PI * 2, memo = {};
  function hx(s) { var v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function P(w, h) { return { w: w, h: h, d: new Uint8ClampedArray(w * h * 4) }; }
  function put(p, x, y, c, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= p.w || y >= p.h) return; var k = (y * p.w + x) * 4; p.d[k] = c[0]; p.d[k + 1] = c[1]; p.d[k + 2] = c[2]; p.d[k + 3] = a === undefined ? 255 : a; }
  function rect(p, x, y, w, h, c) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) put(p, x + i, y + j, c); }
  function rows(p, x, y, l, cols) { for (var j = 0; j < l.length; j++) for (var i = 0; i < l[j].length; i++) { var c = cols[l[j][i]]; if (c) put(p, x + i, y + j, c); } }
  function once(k, f) { return memo[k] || (memo[k] = f()); }

  // 5×7 的數字和字母
  var GL = { 0: '.###.#...##..###.#.###..##...#.###.', 1: '..#...##....#....#....#....#...###.', 2: '.###.#...#....#...#...#...#...#####', 3: '####.....#....#.###.....#....#####.', 4: '...#...##..#.#.#..#.#####...#....#.', 5: '######....####.....#....##...#.###.', 6: '..##..#...#....####.#...##...#.###.', 7: '#####....#...#...#...#....#....#...', 8: '.###.#...##...#.###.#...##...#.###.', 9: '.###.#...##...#.####....#...#..##..',
    A: '.###.#...##...#######...##...##...#', K: '#...##..#.#.#..##...#.#..#..#.#...#', Q: '.###.#...##...##...##.#.##..#..##.#', J: '..###...#....#....#....#.#..#..##..', B: '####.#...##...#####.#...##...#####.', R: '####.#...##...#####.#.#..#..#.#...#', X: '#...##...#.#.#...#...#.#.#...##...#', '-': '...............#####...............', '+': '.......#....#..#####..#....#.......', ':': '.......#..............#............', 'x': '...............#...#.#.#...#...#.#.' };
  function glyph(p, x, y, ch, c, k) { var g = GL[ch]; if (!g) return; k = k || 1; for (var i = 0; i < 35; i++) if (g[i] === '#') rect(p, x + (i % 5) * k, y + Math.floor(i / 5) * k, k, k, c); }
  function text(s, col, k) { return once('t' + s + col + (k || 1), function () { k = k || 1; s = String(s); var p = P(s.length * 6 * k + k, 9 * k), c = hx(col), i, j, q, n = p.w * p.h; for (i = 0; i < s.length; i++) glyph(p, k + i * 6 * k, k, s[i], c, k); q = []; for (i = 0; i < n; i++) q.push(p.d[i * 4 + 3]); for (i = 0; i < n; i++) if (!q[i]) for (j = -k; j <= k; j += k) if ((q[i + j] && Math.floor((i + j) / p.w) === Math.floor(i / p.w)) || q[i + j * p.w]) { put(p, i % p.w, Math.floor(i / p.w), INK, 230); break; } return p; }); }

  // 花色 7×7：梅花、方塊、紅心、黑桃
  var SUIT = [['..###..', '..###..', '##.#.##', '#######', '##.#.##', '...#...', '..###..'], ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'], ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'], ['...#...', '..###..', '.#####.', '#######', '#######', '.#.#.#.', '..###..']];
  var SMALL = [['.#.', '###', '.#.', '###'], ['.#.', '###', '###', '.#.'], ['#.#', '###', '###', '.#.'], ['.#.', '###', '###', '.#.']];
  var RED = hx('#c8242f'), BLACK = hx('#221c2a'), PAPER = hx('#fbf5e6'), PAPER2 = hx('#e6dcc4'), GOLD = hx('#e0b84a'), RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  function ink(s) { return s === 1 || s === 2 ? RED : BLACK; }
  function frameOf(w, h, q) { var p = P(w, h); rect(p, 1, 0, w - 2, h, INK); rect(p, 0, 1, w, h - 2, INK); rect(p, 1, 1, w - 2, h - 2, q); return p; }
  function rank(p, x, y, r, c) { if (r === 8) { rect(p, x, y, 1, 7, c); glyph(p, x + 2, y, '0', c); } else glyph(p, x, y, RANK[r], c); }
  function cardFace(c) {
    return once('c' + c, function () {
      var r = c % 13, s = Math.floor(c / 13), q = ink(s), p = frameOf(20, 28, PAPER), i, j; rect(p, 1, 26, 18, 1, PAPER2); rect(p, 18, 1, 1, 26, PAPER2); rank(p, 2, 2, r, q); rows(p, 2, 10, SUIT[s], { '#': q });
      if (r >= 9 && r <= 11) {                             // 人頭牌：一個小小的胸像，戴帽子或王冠
        var robe = [hx('#3d6fb8'), hx('#b8303c'), hx('#7a45b8')][r - 9], x = 9, y = 9; rect(p, x, y + 8, 9, 8, robe); rect(p, x + 2, y + 8, 5, 8, GOLD); rect(p, x + 4, y + 8, 1, 8, q); rect(p, x + 2, y + 2, 5, 6, hx('#f0c8a4')); rect(p, x + 3, y + 4, 1, 1, INK); rect(p, x + 5, y + 4, 1, 1, INK); rect(p, x + 4, y + 6, 1, 1, RED); rect(p, x + 1, y + 3, 1, 5, [hx('#c79a4a'), hx('#8a4a1c'), hx('#5a3620')][r - 9]); rect(p, x + 7, y + 3, 1, 5, [hx('#c79a4a'), hx('#8a4a1c'), hx('#5a3620')][r - 9]);
        if (r === 9) { rect(p, x + 1, y, 7, 2, robe); rect(p, x + 6, y - 2, 2, 3, GOLD); } else for (i = 0; i < 7; i++) for (j = 0; j < (i % 2 ? 2 : r === 11 ? 4 : 3); j++) put(p, x + 1 + i, y + 1 - j, i % 2 ? GOLD : (j > 1 ? hx('#fff0a8') : GOLD));
      } else if (r === 12) rows(p, 8, 14, SUIT[s].map(function (l) { return l; }), { '#': q }); else { rows(p, 10, 13, SUIT[s], { '#': q }); }
      return p;
    });
  }
  function cardBack() { return once('back', function () { var p = frameOf(20, 28, hx('#7a2338')), i, j; for (j = 3; j < 25; j++) for (i = 3; i < 17; i++) put(p, i, j, (i + j) % 6 === 0 || (i - j + 60) % 6 === 0 ? GOLD : hx('#5a1626')); for (i = 2; i < 18; i++) { put(p, i, 2, GOLD); put(p, i, 25, GOLD); } for (j = 2; j < 26; j++) { put(p, 2, j, GOLD); put(p, 17, j, GOLD); } return p; }); }
  function mini(c) { return once('m' + c, function () { if (c < 0) { var b = frameOf(13, 18, hx('#7a2338')); for (var j = 2; j < 16; j++) for (var i = 2; i < 11; i++) if ((i + j) % 4 === 0) put(b, i, j, GOLD); return b; } var r = c % 13, s = Math.floor(c / 13), q = ink(s), p = frameOf(13, 18, PAPER); rank(p, r === 8 ? 2 : 3, 2, r, q); rows(p, 3, 10, SUIT[s].slice(0, 7), { '#': q }); return p; }); }

  // ---------------------------------------------------------------- 骰子
  var PIP = { 1: [[7, 7]], 2: [[4, 4], [10, 10]], 3: [[4, 4], [7, 7], [10, 10]], 4: [[4, 4], [10, 4], [4, 10], [10, 10]], 5: [[4, 4], [10, 4], [7, 7], [4, 10], [10, 10]], 6: [[4, 4], [10, 4], [4, 7], [10, 7], [4, 10], [10, 10]] };
  function die(n) { return once('d' + n, function () { var p = frameOf(15, 15, hx('#fdf8ec')); rect(p, 1, 13, 13, 1, hx('#cfc3a8')); rect(p, 13, 1, 1, 13, hx('#cfc3a8')); rect(p, 1, 1, 12, 1, [255, 255, 255]); PIP[n].forEach(function (q) { var c = n === 1 ? RED : BLACK, k = n === 1 ? 2 : 1; rect(p, q[0] - k, q[1] - k + (k > 1 ? 1 : 0), k * 2 + (k > 1 ? 0 : 1), k * 2 + (k > 1 ? 0 : 1), c); if (n !== 1) { put(p, q[0] - 1, q[1] - 1, [90, 84, 96]); } }); return p; }); }
  // 滾動中：八格，每一格轉的角度和看到的面都不一樣
  function dieRoll(f) {
    f = ((f % 8) + 8) % 8; return once('r' + f, function () {
      var p = P(19, 19), a = f * 0.42 + 0.3, c = Math.cos(a), s = Math.sin(a), x, y, u, v, R = 6.4, pip = PIP[[5, 3, 6, 2, 4, 1, 5, 6][f]], i, col, near;
      for (y = 0; y < 19; y++) for (x = 0; x < 19; x++) { u = (x - 9) * c + (y - 9) * s; v = -(x - 9) * s + (y - 9) * c; if (Math.abs(u) > R + 1 || Math.abs(v) > R + 1) continue; if (Math.abs(u) > R || Math.abs(v) > R) { put(p, x, y, INK); continue; } col = v > R - 1.6 || u > R - 1.6 ? hx('#cfc3a8') : hx('#fdf8ec'); for (i = 0; i < pip.length; i++) { near = Math.hypot(u + 7 - pip[i][0], v + 7 - pip[i][1]); if (near < 1.5) col = pip.length === 1 ? RED : BLACK; } put(p, x, y, col); } return p;
    });
  }
  // 骰盅：蓋著、左右搖（f = 0 蓋著不動、1 ～ 4 搖、5 掀起來）
  function cup(f) {
    return once('u' + f, function () {
      var p = P(64, 62), lean = [0, -5, -2, 5, 2, 0][f] || 0, up = f === 5 ? 14 : 0, y, x, w, k, c, L = [hx('#4a1626'), hx('#6d2238'), hx('#93304c'), hx('#b8445f')];
      for (y = 0; y < 34; y++) { w = 15 + Math.round(Math.sqrt(y / 34) * 9); for (x = -w; x <= w; x++) { k = x / w; c = Math.abs(x) >= w - 0.5 || y === 0 ? INK : L[k < -0.6 ? 1 : k < -0.1 ? 3 : k < 0.5 ? 2 : k < 0.8 ? 1 : 0]; if (y > 26 && y < 30 && Math.abs(x) < w) c = k < 0.2 ? GOLD : hx('#a67c12'); put(p, 32 + x + lean * (1 - y / 34), 16 + y - up + (f && f < 5 ? (f & 1 ? 0 : -2) : 0), c); } }
      if (f !== 5) for (x = -26; x <= 26; x++) for (y = 0; y < 5; y++) { k = Math.abs(x) + y * 1.4; if (k < 27) put(p, 32 + x, 50 + y, y === 4 || k > 25.6 ? INK : y === 0 ? GOLD : hx('#6b4a26')); } return p;
    });
  }

  // ---------------------------------------------------------------- 籌碼
  var CHIP = [['#e8e2d4', '#a89f8a'], ['#d8323e', '#8f1c2b'], ['#2f9f5c', '#1a6438'], ['#3f6fe0', '#24458f'], ['#3a3442', '#1c1822'], ['#a05ae0', '#5f2f94'], ['#f0a02e', '#9a5f12'], ['#8df1ff', '#3fa9bd']], WORTH = [1, 5, 20, 100, 500, 2000, 10000, 100000];
  function kindOf(n) { var k = 0; for (var i = 0; i < WORTH.length; i++) if (n >= WORTH[i]) k = i; return k; }
  function chip(k) { return once('h' + k, function () { var p = P(11, 11), a = hx(CHIP[k][0]), b = hx(CHIP[k][1]), x, y, r, an; for (y = 0; y < 11; y++) for (x = 0; x < 11; x++) { r = Math.hypot(x - 5, y - 5); if (r > 5.4) continue; an = (Math.atan2(y - 5, x - 5) / TAU * 8 + 8.5) % 2; put(p, x, y, r > 4.5 ? INK : r > 2.9 ? (an < 1 ? [255, 250, 240] : a) : r > 2.2 ? b : (x + y < 10 ? a : b)); } return p; }); }
  function stackSide(k) { return once('s' + k, function () { var p = P(13, 5), a = hx(CHIP[k][0]), b = hx(CHIP[k][1]), i; rect(p, 0, 1, 13, 3, INK); rect(p, 1, 0, 11, 5, INK); rect(p, 1, 1, 11, 3, a); for (i = 1; i < 12; i += 4) rect(p, i, 1, 2, 3, [255, 250, 240]); rect(p, 1, 3, 11, 1, b); return p; }); }

  // ---------------------------------------------------------------- 輪盤：先算好每個像素的角度和半徑，轉的時候只要換顏色
  var map = {};
  function polar(R) { return map[R] || (map[R] = (function () { var n = R * 2 + 1, a = new Float32Array(n * n), r = new Float32Array(n * n), x, y; for (y = -R; y <= R; y++) for (x = -R; x <= R; x++) { a[(y + R) * n + x + R] = (Math.atan2(x, -y) / TAU + 1) % 1; r[(y + R) * n + x + R] = Math.hypot(x, y); } return { n: n, a: a, r: r }; })()); }      // 角度：正上方是 0，順時針
  var TINY = { 0: '####.##.####', 1: '.#.##..#.###', 2: '##..#.#..###', 3: '###.##..####', 4: '#.######..#.', 5: '####.....###', 6: '#..####.####', 7: '###..#.#..#.', 8: '####.#.#.###', 9: '####.###..#.' };
  function tiny(p, x, y, s, c) { s = String(s); x = Math.round(x - s.length * 2 + 0.5); y = Math.round(y - 2); for (var i = 0; i < s.length; i++) { var g = TINY[s[i]]; for (var k = 0; g && k < 12; k++) if (g[k] === '#') put(p, x + i * 4 + k % 3, y + Math.floor(k / 3), c); } }
  function pocket(n, top) { if (n === 0 || n === 37) return hx('#1f8a52'); if (top === 12) return n % 2 ? RED : hx('#26202e'); return [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].indexOf(n) >= 0 ? RED : hx('#26202e'); }
  // order 數字的順序、turn 轉了幾圈（小數）、ball = { a 角度 0 ～ 1, r 離中心多遠 } 或 null。每一格一張圖，不留（一直在變）
  function wheel(order, top, turn, ball, out) {
    var R = 55, M = polar(R), n = M.n, p = out || P(n, n), i, r, a, k, f, c, N = order.length, W = [hx('#3b2114'), hx('#5d3822'), hx('#85552f'), hx('#a9713f')]; p.d.fill(0);
    for (i = 0; i < n * n; i++) {
      r = M.r[i]; if (r > R) continue; a = (M.a[i] - turn + 100) % 1;
      if (r > R - 1.2) c = INK; else if (r > R - 9) { c = W[r > R - 3 ? 3 : r > R - 6 ? 2 : 1]; if (Math.abs(r - (R - 5)) < 1.4 && Math.abs((M.a[i] * 8) % 1 - 0.5) < 0.05) c = GOLD; } else if (r > R - 10.4) c = GOLD;
      else if (r > 24) { f = a * N; k = Math.floor(f); f -= k; c = pocket(order[k], top); if (f < 0.9 / r * N / TAU || f > 1 - 0.7 / r * N / TAU) c = GOLD; else if (r < 31) c = [c[0] * 0.62 | 0, c[1] * 0.62 | 0, c[2] * 0.62 | 0]; else if (r > R - 13) c = [Math.min(255, c[0] * 1.2) | 0, Math.min(255, c[1] * 1.2) | 0, Math.min(255, c[2] * 1.2) | 0]; }
      else if (r > 22.6) c = GOLD; else if (r > 8) { f = (a * 4) % 1; c = W[f < 0.5 ? (r > 15 ? 2 : 3) : (r > 15 ? 1 : 2)]; if (Math.abs(f - 0.5) < 1.3 / r) c = GOLD; } else c = r > 6.6 ? INK : r > 3 ? GOLD : hx('#fff0a8');
      k = i * 4; p.d[k] = c[0]; p.d[k + 1] = c[1]; p.d[k + 2] = c[2]; p.d[k + 3] = 255;
    }
    var gap = N > 20 ? 1 : 1; for (i = 0; i < N; i += gap) { a = ((i + 0.5) / N + turn) * TAU; tiny(p, R + Math.sin(a) * 38, R - Math.cos(a) * 38, order[i] === 37 ? '00' : order[i], [255, 246, 226]); }
    if (ball) { a = ball.a * TAU; var bx = R + Math.sin(a) * ball.r, by = R - Math.cos(a) * ball.r; for (r = -2; r <= 2; r++) for (k = -2; k <= 2; k++) if (r * r + k * k < 6) put(p, bx + k, by + r, r * r + k * k > 3.9 ? INK : r + k < 0 ? [255, 255, 255] : [206, 214, 226]); } return p;
  }
  // 倍率轉盤：54 格，每一種一個顏色；正上方一根指針（畫在 pit.js）
  var KINDC = ['#e8dcc0', '#4fa3d8', '#3aa86a', '#a05ae0', '#f0a02e', '#dfe8ff', '#ffd34d'];
  function rim(R54, turn, out, R) {
    R = R || 55; var M = polar(R), n = M.n, p = out || P(n, n), i, r, a, f, k, c, N = R54.length; p.d.fill(0);
    for (i = 0; i < n * n; i++) { r = M.r[i]; if (r > R) continue; a = (M.a[i] - turn + 100) % 1; if (r > R - 1.2) c = INK; else if (r > R - 5) { c = Math.abs((a * N) % 1 - 0.5) > 0.36 ? [255, 246, 207] : hx('#8a2a3a'); } else if (r > R - 6.2) c = GOLD; else if (r > R * 0.36) { f = a * N; k = Math.floor(f); f -= k; c = hx(KINDC[R54[k]]); if (f < 0.6 / r * N / TAU) c = INK; else if (r < R * 0.5) c = [c[0] * 0.7 | 0, c[1] * 0.7 | 0, c[2] * 0.7 | 0]; } else if (r > R * 0.33) c = GOLD; else { f = (a * 6) % 1; c = hx(f < 0.5 ? '#6d2238' : '#8a2a48'); if (r < 6) c = r > 4.6 ? INK : GOLD; } k = i * 4; p.d[k] = c[0]; p.d[k + 1] = c[1]; p.d[k + 2] = c[2]; p.d[k + 3] = 255; }
    if (R > 40) for (i = 0; i < N; i++) { a = ((i + 0.5) / N + turn) * TAU; k = R54[i]; var X = R + Math.sin(a) * (R - 11), Y = R - Math.cos(a) * (R - 11); if (k < 3) tiny(p, X, Y, [1, 2, 5][k], INK); else if (k === 3 || k === 4) { tiny(p, X, Y, k === 3 ? 10 : 20, INK); } else { put(p, X, Y - 1, INK); put(p, X - 1, Y, INK); put(p, X, Y, k === 5 ? INK : RED); put(p, X + 1, Y, INK); put(p, X, Y + 1, INK); } } return p;
  }

  // ---------------------------------------------------------------- 老虎機的符號 22×22：7、BAR、鈴鐺、葡萄、檸檬、櫻桃
  var SYM = [
    ['......................', '......................', '...################...', '...#rrrrrrrrrrrrrr#...', '...#rhhhhhhhhhhhrr#...', '...#rrrrrrrrrrrrrr#...', '...#rr#######rrrr#....', '...#rr#.....#rrr#.....', '...####....#rrrr#.....', '..........#rrrr#......', '..........#rrr#.......', '.........#rrrr#.......', '.........#rrr#........', '........#rrrr#........', '........#rhrr#........', '.......#rrhr#.........', '.......#rrrr#.........', '.......#rrrr#.........', '.......######.........', '......................', '......................', '......................'],
    ['......................', '......................', '......................', '.####################.', '.#yyyyyyyyyyyyyyyyyy#.', '.#kkkkkkkkkkkkkkkkkk#.', '.#kwwwkkkwwwkkwwwkkk#.', '.#kwkkwkwkkkwkwkkwkk#.', '.#kwkkwkwkkkwkwkkwkk#.', '.#kwwwkkwwwwwkwwwkkk#.', '.#kwkkwkwkkkwkwkwkkk#.', '.#kwkkwkwkkkwkwkkwkk#.', '.#kwwwkkwkkkwkwkkwkk#.', '.#kkkkkkkkkkkkkkkkkk#.', '.#yyyyyyyyyyyyyyyyyy#.', '.#oooooooooooooooooo#.', '.####################.', '......................', '......................', '......................', '......................', '......................'],
    ['......................', '..........##..........', '.........#yy#.........', '.........####.........', '.......##yyyy##.......', '......#yhyyyyyo#......', '.....#yhhyyyyyoo#.....', '.....#yhyyyyyyoo#.....', '.....#yhyyyyyyoo#.....', '.....#yhyyyyyyoo#.....', '.....#yhyyyyyyoo#.....', '.....#yyyyyyyyoo#.....', '....#yhyyyyyyyyoo#....', '....#yyyyyyyyyooo#....', '...#yhyyyyyyyyyooo#...', '...#yyyyyyyyyyyooo#...', '..#oooooooooooooooo#..', '..##################..', '.........#oo#.........', '.........####.........', '......................', '......................'],
    ['............##........', '...........#gg#.......', '..........#gg#........', '.....####.#g#.........', '....#gggg##g###.......', '....#ggggg##pp#.......', '.....#####vp#hp#......', '....#hp#vv#pp##p#.....', '....#pp##hp#v##hp#....', '...#hp##ppp##pp#v#....', '...#pp#hp#v#hp#pp#....', '...#v##pp#hp#pp##.....', '....#hp#v#pp#v#p#.....', '....#pp#hp#v#hp#......', '.....#v#pp#hp#p#......', '......#hp#vpp#........', '......#pp#hp#.........', '.......#v#pp#.........', '........#hp#..........', '........#pp#..........', '.........##...........', '......................'],
    ['......................', '......................', '..............####....', '...........###gggg#...', '........###yy#ggg#....', '......##yyyyyy###.....', '.....#yyhhyyyyyy#.....', '....#yyhhyyyyyyyy#....', '...#yyhhyyyyyyyyo#....', '...#yhhyyyyyyyyyo#....', '..#yyhyyyyyyyyyyo#....', '..#yyyyyyyyyyyyoo#....', '..#yyyyyyyyyyyyo#.....', '..#oyyyyyyyyyyoo#.....', '..#ooyyyyyyyyoo#......', '...#oooyyyyooo#.......', '....#oooooooo#........', '...#oo######..........', '...###................', '......................', '......................', '......................'],
    ['......................', '............####......', '...........#gggg##....', '..........#ggggggg#...', '.........##ggggg##....', '........#g#####.......', '.......#g#.#g#........', '......#g#...#g#.......', '......#g#....#g#......', '.....#g#.....#g#......', '...###g##....#g#......', '..#rrrrrr#..##g###....', '.#rhhrrrrr##rrrrrr#...', '.#rhrrrrrr#rhhrrrrr#..', '.#rrrrrrrd#rhrrrrrr#..', '.#rrrrrrdd#rrrrrrrd#..', '..#rrrrdd##rrrrrrdd#..', '...######..#rrrrdd#...', '............######....', '......................', '......................', '......................']];
  var SC = { '#': INK, r: hx('#e0303c'), h: hx('#ffd8c8'), y: hx('#ffd34d'), o: hx('#d88a1e'), k: hx('#2a2438'), w: hx('#fff6e6'), g: hx('#3aa85a'), p: hx('#a35ae0'), v: hx('#6a3cb0'), d: hx('#9a1c2a') };
  function symbol(k) { return once('y' + k, function () { var p = P(22, 22); rows(p, 0, 0, SYM[k], SC); return p; }); }
  // 糊掉的符號（轉很快的時候）：同一種顏色拉成直的條紋
  function blur(k) { return once('b' + k, function () { var p = P(22, 22), s = symbol(k), x, y, j, c, n; for (x = 0; x < 22; x++) for (y = 0; y < 22; y++) { c = [0, 0, 0]; n = 0; for (j = -5; j <= 5; j += 2) { var o = (((y + j + 22) % 22) * 22 + x) * 4; if (s.d[o + 3]) { c[0] += s.d[o]; c[1] += s.d[o + 1]; c[2] += s.d[o + 2]; n++; } } if (n > 1) put(p, x, y, [c[0] / n, c[1] / n, c[2] / n]); } return p; }); }
  return { cardFace: cardFace, cardBack: cardBack, mini: mini, die: die, dieRoll: dieRoll, cup: cup, chip: chip, stackSide: stackSide, kindOf: kindOf, WORTH: WORTH, CHIP: CHIP, wheel: wheel, rim: rim, KINDC: KINDC, symbol: symbol, blur: blur, text: text, P: P, hx: hx };
});
