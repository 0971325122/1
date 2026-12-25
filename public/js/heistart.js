/*
 * PIXEL ARENA - 偷禮物模式（V0.22）的像素影格：聖誕帽、鹿角、背上的袋子、大禮物、送進煙囪的禮物、隊伍圖示
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用），每個函式回傳 { w, h, d（RGBA）, cx, cy（對準的那一點）}。貼到畫面上的是 heist.js。
 *   hat(dir, k, f)      紅隊的聖誕帽，從正上方看。dir 0 ~ 7 朝哪裡（和角色圖一樣 0 = 右、順時針）、k 大小倍率、f 0 / 1 帽尖擺動的兩格
 *   antlers(dir, k, f)  冰藍隊的鹿角：往左右兩邊展開，和聖誕帽的輪廓完全不一樣，只看形狀就分得出來
 *   standHat / standAntlers(row)  給站立的大圖用（環繞世界之蛇）：row 0 正面、1 背面、2 右側、3 左側；4 個像素 = 1 個世界像素
 *   sack(dir, k, n, big, team, f)  背上的袋子：n 個禮物（1 ~ 3，越多越大），其中 big 個大的（袋口露出金色的角）
 *   bigBox(f)           大禮物（21×21，金色緞帶）；小的用 yuleart.js 的 box()
 *   gulp(f, big)        禮物掉進煙囪（f 0 ~ 7）
 *   mark(team)          隊伍的小圖示（13×13）：帽子 / 鹿角
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./yuleart.js'));
  else root.PA.HeistArt = factory(root.PA.YuleArt);
})(typeof self !== 'undefined' ? self : this, function (A) {
  'use strict';
  var INK = '#14121c', TAU = Math.PI * 2;
  var RED = ['#7a141c', '#b8222c', '#e8483f', '#ff9d8f'], FUR = ['#aab4c8', '#dfe6f2', '#ffffff'], HORN = ['#2f7fa8', '#6cc6f0', '#c9efff', '#ffffff'], SACK = ['#4a3323', '#6d4c30', '#8f6840', '#b48a58'], GOLD = A.GOLD, GREEN = A.GREEN;
  var TIE = [['#b8222c', '#ff7a6c'], ['#2f7fa8', '#9fe2ff']];

  function frame(n, dir) {                                 // 身體的座標（fx 前、fy 右）→ 圖上的位置
    var P = A.Pix(n, n), c = (n - 1) / 2, a = dir * Math.PI / 4, cs = Math.cos(a), sn = Math.sin(a);
    P.cx = c; P.cy = c;
    P.at = function (fx, fy) { return [c + fx * cs - fy * sn, c + fx * sn + fy * cs]; };
    P.ball = function (fx, fy, r, C, bias) {               // 一顆打了光的球（光從左上來）
      var q = P.at(fx, fy), x, y, R = Math.ceil(r + 1);
      for (y = -R; y <= R; y++) for (x = -R; x <= R; x++) { var px = Math.round(q[0]) + x, py = Math.round(q[1]) + y, dx = px - q[0], dy = py - q[1], d = Math.hypot(dx, dy); if (d > r + 0.2) continue; var l = 0.55 - (dx + dy) / (r * 2.8) + (bias || 0); P.set(px, py, C[Math.max(0, Math.min(C.length - 1, Math.floor(l * C.length)))]); }
    };
    P.seg = function (a0, b0, a1, b1, r0, r1, C, bias) { var i, m = Math.max(1, Math.ceil(Math.hypot(a1 - a0, b1 - b0) * 1.6)); for (i = 0; i <= m; i++) P.ball(a0 + (a1 - a0) * i / m, b0 + (b1 - b0) * i / m, r0 + (r1 - r0) * i / m, C, bias); };
    return P;
  }
  function size(r) { var n = Math.ceil(r) * 2 + 3; return n; }

  function hat(dir, k, f) {
    var P = frame(size(11 * k), dir), i, sw = f ? 1.6 : -0.4;
    P.ball(0, 0, 4.1 * k, FUR, 0.1);                       // 一圈白毛邊
    for (i = 0; i < 10; i++) { var a = i / 10 * TAU, q = P.at(Math.cos(a) * 3.9 * k, Math.sin(a) * 3.9 * k); P.set(q[0], q[1], FUR[i & 1 ? 1 : 2]); }
    P.ball(-0.2 * k, 0, 2.9 * k, RED.slice(1));
    P.seg(-1 * k, 0, -5.6 * k, sw * k, 2.6 * k, 1.1 * k, RED.slice(0, 3), 0.12);      // 帽尖往後垂
    P.ball(-7.4 * k, sw * 1.3 * k, 1.7 * k, FUR, 0.2);
    return P.ink(INK);
  }
  function antlers(dir, k) {
    var P = frame(size(12.5 * k), dir), s, t = Math.max(0.5, 0.62 * k);
    P.seg(-0.4 * k, -2.9 * k, -0.4 * k, 2.9 * k, 0.8 * k, 0.8 * k, HORN.slice(0, 2));   // 髮箍
    for (s = -1; s <= 1; s += 2) {
      P.seg(-0.4 * k, s * 2.6 * k, -1.8 * k, s * 6 * k, t * 1.25, t, HORN.slice(1));      // 主幹
      P.seg(-1.8 * k, s * 6 * k, 1.2 * k, s * 9.4 * k, t, t * 0.8, HORN.slice(1));
      P.seg(-1.2 * k, s * 4.8 * k, 2.4 * k, s * 5.8 * k, t * 0.9, t * 0.6, HORN.slice(1), 0.1);
      P.seg(-1.8 * k, s * 6 * k, -5 * k, s * 7.8 * k, t, t * 0.7, HORN.slice(1), 0.1);
      P.seg(-0.6 * k, s * 7.6 * k, -2.6 * k, s * 10.2 * k, t * 0.8, t * 0.5, HORN.slice(1), 0.1);
    }
    return P.ink(INK);
  }

  // 站立的大圖（4 倍細）：從正面、背面、側面看的帽子和鹿角。對準的點 = 頭的中心
  function standHat(row) {
    var P = A.Pix(76, 76), i, x, y, s = row === 3 ? -1 : 1, c = 38, side = row > 1; P.cx = c; P.cy = 52;
    for (y = 0; y < 26; y++) { var u = y / 26, w = 19 * (1 - u) + 5 * u, off = (side ? -s : 1) * u * u * 13; for (x = -w; x <= w; x++) { i = x / w; P.set(c + x + off, 38 - y, i < -0.45 ? RED[3] : (i > 0.5 ? RED[1] : (Math.abs(i - 0.15) < 0.06 && y > 5 ? RED[1] : RED[2]))); } }
    var tx = (side ? -s : 1);
    for (i = 0; i <= 12; i++) P.dot(c + tx * (13 + i * 0.9), 13 + i * 1.3, 5 - i * 0.12, i & 3 ? RED[2] : RED[1]);
    for (y = -8; y <= 8; y++) for (x = -8; x <= 8; x++) if (x * x + y * y < 58) P.set(c + tx * 25 + x, 33 + y, x + y > 5 ? FUR[0] : (x + y > -2 ? FUR[1] : FUR[2]));
    for (x = -21; x <= 21; x++) for (y = -5; y <= 5; y++) { var b = Math.round(Math.abs(x) * Math.abs(x) / 90); if (Math.abs(y) + (Math.abs(x) > 18 ? 2 : 0) + ((x * 7 + 21) % 5 === 0 ? 1 : 0) < 6) P.set(c + x, 41 + y - (row === 1 ? 0 : -b), y > 2 ? FUR[0] : (y > -2 ? FUR[1] : FUR[2])); }
    return P.ink(INK);
  }
  function standAntlers(row) {
    var P = A.Pix(112, 84), s, c = 56, side = row > 1; P.cx = c; P.cy = 66;
    function seg(x0, y0, x1, y1, r) { P.line(x0, y0, x1, y1, r, HORN[1]); P.line(x0 - 1, y0 - 1, x1 - 1, y1 - 1, Math.max(0.5, r - 1.4), HORN[2]); }
    for (s = -1; s <= 1; s += 2) {
      var k = side ? (s === (row === 3 ? 1 : -1) ? 0.86 : 0.7) : 1, o = side ? s * 5 : s * 13, g = side ? (row === 3 ? 1 : -1) * 0.9 : s;
      seg(c + o, 48, c + o + g * 9 * k, 32, 3); seg(c + o + g * 9 * k, 32, c + o + g * 22 * k, 22, 2.6); seg(c + o + g * 22 * k, 22, c + o + g * 24 * k, 6, 2);
      seg(c + o + g * 9 * k, 32, c + o + g * 7 * k, 14, 2); seg(c + o + g * 16 * k, 26, c + o + g * 34 * k, 24, 2); seg(c + o + g * 4 * k, 40, c + o + g * 19 * k, 40, 1.8);
    }
    for (s = -19; s <= 19; s++) P.rect(c + s, 47 + Math.round(s * s / 90), 1, 5, s % 6 === 0 ? HORN[3] : HORN[1]);      // 髮箍
    return P.ink(INK);
  }

  function sack(dir, k, n, big, team, f) {
    var r = [0, 4.1, 5.6, 7.2][n] * k, P = frame(size(r * 2 + 5 * k), dir), i, sq = f ? 0.35 : 0;
    P.cx0 = P.cx;
    for (i = 0; i < n; i++) {                              // 袋口露出來的盒子：小的紅、大的金
      var q = P.at((r + 0.9 * k), (i - (n - 1) / 2) * 3.6 * k), g = i < big, h = g ? 2 : 1.4, x, y;
      for (y = -Math.ceil(h * k); y <= h * k; y++) for (x = -Math.ceil(h * k); x <= h * k; x++) P.set(q[0] + x, q[1] + y, x === 0 || y === 0 ? (g ? GOLD[3] : GREEN[3]) : (g ? GOLD[2] : A.RED[3]));
    }
    P.ball(-0.6 * k + sq, 0, r, SACK, 0.02);
    P.ball(-r * 0.45 + sq, r * 0.42, r * 0.62, SACK, -0.02); P.ball(-r * 0.4 - sq, -r * 0.42, r * 0.62, SACK, 0.05);
    P.seg(r * 0.8, -r * 0.5, r * 0.8, r * 0.5, 0.9 * k, 0.9 * k, TIE[team]);      // 束口的繩子是隊伍的顏色
    for (i = 0; i < n; i++) { var z = P.at(-r * 0.55, (i - (n - 1) / 2) * 2.6 * k); P.rect(z[0], z[1], k > 1.2 ? 2 : 1, k > 1.2 ? 2 : 1, TIE[team][1]); }      // 背了幾個就縫幾塊補丁
    return P.ink(INK);
  }

  function bigBox(f) {
    var P = A.Pix(21, 21), i;
    P.rect(2, 7, 17, 12, GREEN[2]); P.rect(2, 16, 17, 3, GREEN[1]); P.rect(1, 6, 19, 3, GREEN[3]); P.rect(1, 8, 19, 1, GREEN[1]);
    P.rect(9, 6, 3, 13, GOLD[2]); P.rect(9, 6, 1, 13, GOLD[3]); P.rect(2, 12, 17, 2, GOLD[2]); P.rect(2, 13, 17, 1, GOLD[1]); P.rect(9, 18, 3, 1, GOLD[1]);
    P.rows(4, 1, ['.ggg...ggg..', 'gGGGg.gGGGg.', 'gGg.ggg.gGg.', '.gggggggggg.', '...gg.gg....'], { g: GOLD[2], G: GOLD[3] });
    P.ink(INK);
    i = f - 1; if (i >= 0 && i < 6) { P.set(3 + i * 3, 7, '#c9f0d2'); P.set(4 + i * 3, 10, '#c9f0d2'); P.set(3 + i * 3, 12, '#ffffff'); }
    P.cx = 10; P.cy = 10; return P;
  }

  function gulp(f, big) {                                  // 盒子一格一格沉進煙道，煙灰和金色的星星冒出來
    var P = A.Pix(45, 45), B = big ? bigBox(0) : A.box(0), x, y, i, c = 22, drop = [-9, -4, 1, 4, 7, 9, 12, 14][f], cut = [0, 0, 1, 4, 8, 12, 20, 24][f]; P.cx = c; P.cy = c;
    if (f < 6) for (y = 0; y < B.h - cut; y++) for (x = 0; x < B.w; x++) { i = (y * B.w + x) * 4; if (B.d[i + 3]) P.set(c - (B.w >> 1) + x, c - (B.h >> 1) + drop + y - 4, '#' + ((1 << 24) + (B.d[i] << 16) + (B.d[i + 1] << 8) + B.d[i + 2]).toString(16).slice(1)); }
    if (f > 2) for (i = 0; i < 12; i++) { var a = i / 12 * TAU + 0.2, r = 7 + (f - 2) * 2.8 + (i & 1) * 2; if (f > 5 && i % 3 === f - 6) continue; P.set(c + Math.cos(a) * r, c + Math.sin(a) * r, i & 1 ? GOLD[2] : GOLD[3]); if (f < 6 && !(i & 1)) { P.set(c + Math.cos(a) * r + 1, c + Math.sin(a) * r, GOLD[1]); P.set(c + Math.cos(a) * r - 1, c + Math.sin(a) * r, GOLD[1]); P.set(c + Math.cos(a) * r, c + Math.sin(a) * r + 1, GOLD[1]); P.set(c + Math.cos(a) * r, c + Math.sin(a) * r - 1, GOLD[1]); } }
    return P;
  }

  var MARK = [['......ww.....', '....rrrww....', '...rrRRrww...', '...rRRRrr....', '..rrRRRRrr...', '..rRRRRRRr...', '.rrRRRRRRrr..', '.rRRRRRRRRr..', 'wwwwwwwwwwww.', 'wWWWWWWWWWWw.', 'wwwwwwwwwwww.'],
    ['h..h.....h..h', 'h..h.....h..h', 'hh.h.....h.hh', '.hhh.h.h.hhh.', '..hh.h.h.hh..', '...hhh.hhh...', '....hh.hh....', '.....h.h.....', '...bbbbbbb...', '...bBBBBBb...', '...bbbbbbb...']];
  function mark(team) { var P = A.Pix(15, 13); P.rows(1, 1, MARK[team], { r: RED[1], R: RED[2], w: FUR[1], W: FUR[2], h: HORN[2], b: HORN[0], B: HORN[1] }); P.cx = 7; P.cy = 6; return P.ink(INK); }

  return { hat: hat, antlers: antlers, standHat: standHat, standAntlers: standAntlers, sack: sack, bigBox: bigBox, gulp: gulp, GULP: 8, mark: mark };
});
