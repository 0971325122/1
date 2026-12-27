/*
 * PIXEL ARENA - 賭桌近看的場景（V0.56 第 6 批，PA.PitScene）：320×112 的低解析度畫布，放大顯示
 *
 * draw(畫布, 狀態, 時間)   照 PA.Pit.state 畫現在這一桌：骰盅和骰子、輪盤、倍率轉盤、黑傑克、德州、十三張、吹牛、接龍、淘汰、老虎機
 * world(...)              遊戲畫面上的賭桌：大轉盤、輪盤、說明牌、老虎機現在停在哪
 * hit13(x, y)             十三張點到第幾張（0 ～ 12，沒點到是 −1）
 * 動作都是一格一格的：骰子滾八格、骰盅搖四格、輪盤和轉輪每一格重新算；中文字不畫在這裡（pit.js 疊在上面）。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, G = PA.GAMBLE, GM = G.GAMES, A = PA.PitArt, W = 320, H = 112, INK = '#0e0b12', bg = {}, buf = {}, dealt = {}, dealtKey = '';
  function pic(o) { return PA.Pit.pic(o); }
  function put(g, o, x, y, k) { var c = pic(o); k = k || 1; g.drawImage(c, Math.round(x), Math.round(y), c.width * k, c.height * k); }
  function label(g, s, col, x, y, k) { var o = A.text(s, col, k || 1); put(g, o, x - o.w / 2, y - o.h / 2); }
  function hash(a, b) { return PA.CasinoFolk.hash(a, b); }
  // 桌布：四種顏色，網點和一圈木框
  var FELT = { green: ['#1c5a40', '#1f6446', '#17503a', '#123f2e'], red: ['#7a2032', '#842639', '#6b1a2b', '#541422'], blue: ['#20304f', '#25385c', '#1b2944', '#141f35'], dark: ['#2a1f3a', '#312545', '#231a31', '#1a1326'] };
  function felt(k) { if (bg[k]) return bg[k]; var c = document.createElement('canvas'), g, x, y, F = FELT[k], n; c.width = W; c.height = H; g = c.getContext('2d'); g.fillStyle = F[0]; g.fillRect(0, 0, W, H); for (y = 0; y < H; y += 2) for (x = 0; x < W; x += 2) { n = hash(x * 3 + 7, y * 5 + 3); if (n > 0.8) { g.fillStyle = F[1]; g.fillRect(x, y, 2, 2); } else if (n < 0.16) { g.fillStyle = F[2]; g.fillRect(x, y, 2, 2); } } g.fillStyle = '#5d3822'; g.fillRect(0, 0, W, 3); g.fillRect(0, H - 3, W, 3); g.fillRect(0, 0, 3, H); g.fillRect(W - 3, 0, 3, H); g.fillStyle = '#a9713f'; g.fillRect(0, 0, W, 1); g.fillRect(0, 0, 1, H); g.fillStyle = '#d8ad4b'; g.fillRect(4, 4, W - 8, 1); g.fillRect(4, H - 5, W - 8, 1); g.fillRect(4, 4, 1, H - 8); g.fillRect(W - 5, 4, 1, H - 8); return (bg[k] = c); }
  function dynamic(k, f) { var b = buf[k], o, c; if (!b) { o = A.P(111, 111); c = document.createElement('canvas'); c.width = c.height = 111; b = buf[k] = { o: o, c: c, g: c.getContext('2d'), key: null }; b.im = b.g.createImageData(111, 111); } return function (key) { if (b.key !== key) { b.key = key; f(b.o); b.im.data.set(b.o.d); b.g.putImageData(b.im, 0, 0); } return b.c; }; }

  // ================================================================== 押格子的玩法
  function prog(v, sec) { return Math.max(0, Math.min(1, 1 - PA.Pit.left(v) / sec)); }
  function diceScene(g, v, t) {
    var gm = GM[v.g], n = gm.dice, p, i, f, x0 = 160 - (n * 36 - 6) / 2, r = v.r, h, x, s; g.drawImage(felt('red'), 0, 0);
    if (v.ph === 'bet' || !r) { put(g, A.cup(0), 128, 30); }
    else if (v.ph === 'spin') { p = prog(v, gm.spin); if (p < 0.62) { f = 1 + Math.floor(t * 14) % 4; put(g, A.cup(f), 128, 30); } else { f = (p - 0.62) / 0.38; for (i = 0; i < n; i++) { if (f < 0.35) put(g, A.dieRoll(Math.floor(t * 20) + i * 3), x0 + i * 36 - 4, 56, 2); else put(g, A.die(r[i]), x0 + i * 36, 60, 2); } if (f < 0.8) put(g, A.cup(5), 128, 26 - Math.floor(f * 6) * 8); } }
    else for (i = 0; i < n; i++) { put(g, A.die(r[i]), x0 + i * 36, 48, 2); }
    if (v.ph === 'pay' && r) label(g, r.reduce(function (a, b) { return a + b; }, 0), '#ffd34d', 160, 28, 2);
    h = v.h || []; for (i = 0; i < Math.min(12, h.length); i++) { s = h[i].reduce(function (a, b) { return a + b; }, 0); x = 14 + (i % 2) * 22; f = 12 + Math.floor(i / 2) * 16; g.globalAlpha = i ? 0.75 : 1; g.fillStyle = INK; g.fillRect(x, f, 20, 13); g.fillStyle = v.g === 'sum7' ? (s === 7 ? '#d8ad4b' : s > 7 ? '#c8242f' : '#3f6fe0') : h[i][0] === h[i][1] && h[i][1] === h[i][2] ? '#2f9f5c' : s > 10 ? '#c8242f' : '#3f6fe0'; g.fillRect(x + 1, f + 1, 18, 11); label(g, s, '#ffffff', x + 10, f + 6); g.globalAlpha = 1; }
  }
  function box(g, x, y, w, h, c) { g.fillStyle = INK; g.fillRect(x, y, w, h); g.fillStyle = c; g.fillRect(x + 1, y + 1, w - 2, h - 2); }
  function pocket(n, top) { return n === 0 || n === 37 ? '#1f8a52' : G.isRed(n, top) ? '#c8242f' : '#26202e'; }
  function wheelScene(g, v, t) {
    var gm = GM[v.g], N = gm.wheel.length, p, turn, ball = null, i, h, key, c, idx, a, x, y, fin = v.ph === 'pay' || v.ph === 'spin'; g.drawImage(felt(gm.quiet ? 'blue' : 'green'), 0, 0);
    turn = (t * 0.05) % 1; if (fin && v.r !== undefined) { p = v.ph === 'pay' ? 1 : prog(v, gm.spin); idx = gm.wheel.indexOf(v.r); turn = 0.13 * v.n + Math.pow(1 - p, 2) * -0.9 + (v.ph === 'pay' ? 0 : 0); a = (idx + 0.5) / N + turn; ball = { a: a + Math.pow(1 - p, 2.2) * 7, r: p > 0.7 ? 47 - Math.min(1, (p - 0.7) / 0.22) * 13 + (p < 0.92 ? Math.abs(Math.sin(p * 60)) * 3 * (1 - p) * 6 : 0) : 48 }; }
    key = v.g + Math.round(turn * N * 6) + (ball ? '.' + Math.round(ball.a * 240) + '.' + Math.round(ball.r) : ''); c = dynamic('wheel', function (o) { A.wheel(gm.wheel, gm.top, turn, ball, o); })(key); g.drawImage(c, 8, 1);
    if (v.ph === 'pay' && v.r !== undefined) { box(g, 150, 30, 60, 46, pocket(v.r, gm.top)); g.strokeStyle = '#ffd34d'; g.lineWidth = 1; label(g, G.numName(v.r), '#ffffff', 180, 53, 3); } else if (v.ph === 'spin') for (i = 0; i < 3; i++) { g.fillStyle = Math.floor(t * 6) % 3 === i ? '#ffd34d' : '#6b5520'; g.fillRect(168 + i * 10, 50, 5, 5); }
    h = v.h || []; for (i = 0; i < Math.min(9, h.length); i++) { x = 234 + (i % 3) * 25; y = 14 + Math.floor(i / 3) * 22; g.globalAlpha = i ? 0.8 : 1; box(g, x, y, 22, 18, pocket(h[i], gm.top)); label(g, G.numName(h[i]), '#ffffff', x + 11, y + 9); g.globalAlpha = 1; }
  }
  function rimScene(g, v, t) {
    var N = 54, p, turn = (t * 0.03) % 1, c, i, h, k, x, y, f, fin = v.r !== undefined; g.drawImage(felt('dark'), 0, 0); if (fin) { p = v.ph === 'pay' ? 1 : prog(v, GM.wheel54.spin); turn = -(v.r + 0.5) / N - Math.pow(1 - p, 2.6) * 6; }
    c = dynamic('rim', function (o) { A.rim(G.RIM, turn, o); })('r' + Math.round(turn * N * 8)); g.drawImage(c, 60, 4); f = fin && v.ph === 'spin' ? Math.abs(Math.floor(turn * N * 2)) & 1 : 0; g.fillStyle = INK; g.fillRect(109, 0, 13, 12); g.fillStyle = '#f0b429'; for (i = 0; i < 5; i++) g.fillRect(110 + i + (f ? 1 : 0), 1 + i * 2, 11 - i * 2, 2);
    for (i = 0; i < 12; i++) { k = i / 12 * Math.PI * 2 + t * 0.6; g.fillStyle = (i + Math.floor(t * 5)) % 3 ? '#6b5520' : '#ffe98a'; g.fillRect(Math.round(115 + Math.cos(k) * 58), Math.round(59 + Math.sin(k) * 54), 2, 2); }
    if (v.ph === 'pay' && fin) { k = G.RIM[v.r]; box(g, 192, 34, 50, 42, A.KINDC[k]); if (k < 5) label(g, 'X' + [1, 2, 5, 10, 20][k], '#ffffff', 217, 55, 2); else put(g, k === 5 ? A.text('40', '#dfe8ff', 2) : A.text('40', '#ffd34d', 2), 204, 45); }
    h = v.h || []; for (i = 0; i < Math.min(10, h.length); i++) { k = G.RIM[h[i]]; x = 252 + (i % 2) * 28; y = 12 + Math.floor(i / 2) * 15; g.globalAlpha = i ? 0.8 : 1; box(g, x, y, 26, 13, A.KINDC[k]); label(g, k < 5 ? [1, 2, 5, 10, 20][k] : 40, '#ffffff', x + 13, y + 6); g.globalAlpha = 1; }
  }

  // ================================================================== 發牌：每一張第一次出現的時候從牌靴飛過來
  function fresh(v) { var k = v.g + v.i + '.' + v.n; if (k !== dealtKey) { dealtKey = k; dealt = {}; } }
  function card(g, id, c, x, y, t, small, hold) { var q = dealt[id], u, o = c < 0 ? (small ? A.mini(-1) : A.cardBack()) : small ? A.mini(c) : A.cardFace(c); if (q === undefined) { q = dealt[id] = t + (hold || 0); } u = (t - q) / 0.24; if (u < 0) return; if (u < 1) { u = Math.floor(u * 6) / 6; put(g, small ? A.mini(-1) : A.cardBack(), 296 + (x - 296) * u, 6 + (y - 6) * u); return; } put(g, o, x, y); }
  // V0.57：牌背上的摺痕。誰都看得到，但是要仔細看
  function crimp(g, v, seat, i, x, y, small) { if (!v.cr || !v.cr.some(function (q) { return q[0] === seat && q[1] === i; })) return; x = Math.round(x) + (small ? 10 : 16); y = Math.round(y) + 1; g.fillStyle = '#f3e8d0'; g.fillRect(x, y, 2, 1); g.fillRect(x + 1, y + 1, 1, 1); g.fillStyle = '#4a1322'; g.fillRect(x - 1, y + 1, 2, 1); g.fillRect(x, y + 2, 1, 1); }
  function piles(g, n, x, y) { if (!n) return; var k = A.kindOf(Math.max(1, n / 2)), m = Math.min(5, 1 + Math.floor(Math.log(n) / 1.6)), i; for (i = 0; i < m; i++) put(g, A.stackSide(Math.max(0, k - (i > 2 ? 1 : 0))), x, y - i * 3); }
  function jackScene(g, v, t) {
    var i, j, k, me = null, others = [], h, x, y, w; fresh(v); g.drawImage(felt('green'), 0, 0); v.s.forEach(function (q) { if (q[0] === v.me) me = q; else if (q[3].length) others.push(q); }); g.fillStyle = '#8a7436'; for (i = 0; i < 60; i++) { k = Math.PI * (0.12 + 0.76 * i / 59); g.fillRect(Math.round(160 + Math.cos(k) * 118), Math.round(6 + Math.sin(k) * 46), 2, 1); }
    w = v.d.length; for (i = 0; i < w; i++) card(g, 'd' + i + (v.d[i] < 0 ? '' : ''), v.d[i], 160 - (w * 22 - 2) / 2 + i * 22, 9, t, false, v.new ? 0.3 + i * 0.4 : i > 1 ? (i - 1) * 0.7 : 0); if (w > 1 && v.d[1] < 0) crimp(g, v, -1, 1, 160 - (w * 22 - 2) / 2 + 22, 9); if (w > 1 && v.d[1] >= 0) label(g, G.points(v.d).n, '#ffffff', 160 + w * 11 + 14, 22);
    if (me) for (j = 0; j < me[3].length; j++) { h = me[3][j]; w = Math.min(20, 90 / me[3].length); k = me[3].length; x = 160 + (j - (k - 1) / 2) * Math.max(66, 0) - (h[0].length * Math.min(w, 14) + 6) / 2; for (i = 0; i < h[0].length; i++) card(g, 'm' + j + '.' + i, h[0][i], x + i * Math.min(w, 14), 74, t, false, v.new ? i * 0.4 : 0); if (h[0].length) { label(g, Math.min(99, G.points(h[0]).n), h[3] > 1 ? '#8fffb0' : h[3] === 0 ? '#ff9a9e' : '#ffd34d', x + h[0].length * Math.min(w, 14) + 16, 82); piles(g, h[1], x - 18, 96); if (v.t === v.me && v.k === j && Math.floor(t * 3) & 1) { g.fillStyle = '#ffd34d'; g.fillRect(x - 2, 70, h[0].length * Math.min(w, 14) + 10, 1); } } }
    if (me && !me[3].length && me[2]) piles(g, me[2], 154, 92);
    others.slice(0, 5).forEach(function (q, n) { x = n < 3 ? 10 + n * 0 : 252; y = n < 3 ? 10 + n * 33 : 40 + (n - 3) * 33; q[3].slice(0, 2).forEach(function (a, b) { for (i = 0; i < a[0].length; i++) card(g, 'o' + q[0] + '.' + b + '.' + i, a[0][i], x + i * 8 + b * 34, y, t, true, v.new ? 0.15 + i * 0.4 : 0); label(g, G.points(a[0]).n, a[3] > 1 ? '#8fffb0' : a[3] === 0 ? '#ff9a9e' : '#e8dcc0', x + a[0].length * 8 + b * 34 + 12, y + 24); }); });
  }
  function holdemScene(g, v, t) {
    var i, me = null, l = [], x, q, n; fresh(v); g.drawImage(felt('green'), 0, 0); if (!v.q) { put(g, A.cardBack(), 138, 42); put(g, A.cardBack(), 162, 42); return; } v.q.forEach(function (a) { if (a[0] === v.me) me = a; else l.push(a); }); n = l.length;
    l.forEach(function (a, j) { x = 160 + (j - (n - 1) / 2) * 42; g.globalAlpha = a[3] === 1 ? 0.35 : 1; for (i = 0; i < 2; i++) { q = a[6] ? a[6][i] : -1; card(g, 'h' + a[0] + '.' + i + (q >= 0 ? 'x' : ''), q, x - 14 + i * 14, 8, t, true, q >= 0 ? 0 : i * 0.3 + j * 0.06); if (q < 0) crimp(g, v, a[0], i, x - 14 + i * 14, 8, true); } if (v.win && v.win.indexOf(a[0]) >= 0) { g.fillStyle = '#ffd34d'; g.fillRect(x - 15, 27, 30, 1); g.fillRect(x - 15, 6, 30, 1); } g.globalAlpha = 1; if (a[2]) piles(g, a[2], x - 7, 36); if (v.t === a[0] && Math.floor(t * 3) & 1) { g.fillStyle = '#ffd34d'; g.fillRect(x - 1, 29, 3, 3); } if (v.btn === a[0]) { put(g, A.chip(0), x + 12, 18); }
      if (a[5]) { var bx = x + 14, by = 4 + (Math.floor(t * 4) & 1); g.fillStyle = INK; g.fillRect(bx, by, 9, 9); g.fillStyle = '#ffd34d'; g.fillRect(bx + 1, by + 1, 7, 7); g.fillStyle = INK; if (a[5] === 1) { g.fillRect(bx + 2, by + 4, 5, 2); g.fillRect(bx + 3, by + 2, 3, 1); } else if (a[5] === 2) { g.fillRect(bx + 2, by + 4, 1, 1); g.fillRect(bx + 4, by + 4, 1, 1); g.fillRect(bx + 6, by + 4, 1, 1); } else { g.fillRect(bx + 2, by + 3, 5, 3); g.fillStyle = '#ffffff'; g.fillRect(bx + 4, by + 4, 1, 1); } } });
    for (i = 0; i < 5; i++) { x = 105 + i * 22; if (i < v.bo.length) card(g, 'b' + i, v.bo[i], x, 43, t, false, i < 3 ? i * 0.12 : 0); else { g.fillStyle = '#17503a'; g.fillRect(x + 1, 44, 18, 26); } } if (v.pot) { label(g, v.pot, '#ffd34d', 256, 50); piles(g, v.pot, 250, 68); }
    if (v.my) { for (i = 0; i < 2; i++) card(g, 'my' + i, v.my[i], 139 + i * 22, 78, t, false, i * 0.3); if (me && me[2]) piles(g, me[2], 118, 96); if (v.win && v.win.indexOf(v.me) >= 0) { g.fillStyle = '#ffd34d'; g.fillRect(137, 76, 46, 1); } if (v.btn === v.me) put(g, A.chip(0), 186, 90); }
  }

  // ================================================================== 十三張：三道牌，點兩張交換；比牌的時候四家的牌都攤開
  var ROW = [3, 5, 5];
  function at13(i) { var r = i < 3 ? 0 : i < 8 ? 1 : 2, k = r === 0 ? i : r === 1 ? i - 3 : i - 8; return { x: 160 - (ROW[r] * 26 - 6) / 2 + k * 26, y: 9 + r * 33 }; }
  function hit13(x, y) { for (var i = 0; i < 13; i++) { var q = at13(i); if (x >= q.x - 2 && x <= q.x + 23 && y >= q.y - 2 && y <= q.y + 31) return i; } return -1; }
  function thirteenScene(g, v, t, S) {
    var i, l, q, w; fresh(v); g.drawImage(felt('green'), 0, 0); if (v.r && v.ph !== 'set') { v.r.forEach(function (a) { var me = a[0] === v.me, k = v.r.filter(function (b) { return b[0] !== v.me; }).indexOf(a), X = me ? 92 : [12, 122, 232][k] || 12, Y = me ? 62 : 8; l = a[1]; l.forEach(function (row, r) { row.forEach(function (c, j) { put(g, A.mini(c), X + r * (me ? 47 : 0) + j * (me ? 9 : 13) + (me ? 0 : r === 0 ? 13 : 0), Y + (me ? 6 : r * 14)); }); }); label(g, (a[2] > 0 ? '+' : a[2] < 0 ? '-' : '') + Math.abs(a[2]), a[2] > 0 ? '#8fffb0' : a[2] < 0 ? '#ff9a9e' : '#ffffff', me ? 260 : X + 78, me ? 77 : Y + 24, me ? 2 : 1); }); return; }
    if (!v.my || v.ph !== 'set') { for (i = 0; i < 4; i++) put(g, A.cardBack(), 118 + i * 22, 42); return; } l = v.my[0].concat(v.my[1], v.my[2]); for (i = 0; i < 13; i++) { q = at13(i); w = S.pick === i ? 3 : 0; if (w) { g.fillStyle = '#ffd34d'; g.fillRect(q.x - 2, q.y - w - 2, 24, 32); } card(g, 'c' + l[i], l[i], q.x, q.y - w, t, false, i * 0.03); } g.fillStyle = '#d8ad4b'; for (i = 0; i < 3; i++) g.fillRect(70, 22 + i * 33, 8, 1);
    if (v.bad) { g.fillStyle = Math.floor(t * 4) & 1 ? '#ff5a5a' : '#8f1c2b'; g.fillRect(60, 14, 3, 84); }
  }

  // ================================================================== 吹牛、接龍、淘汰
  function bluffScene(g, v, t) {
    var i, l, x, y; g.drawImage(felt('red'), 0, 0); if (!v.c) { put(g, A.cup(0), 128, 30); return; }
    if (v.ph === 'open' && v.dice) { l = v.dice; l.forEach(function (q, n) { x = 14 + (n % 3) * 100; y = 10 + Math.floor(n / 3) * 24; q[1].forEach(function (d, j) { var ok = v.bid && (d === v.bid[1] || d === 1); if (ok) { g.fillStyle = Math.floor(t * 5) & 1 ? '#ffe98a' : '#f0b429'; g.fillRect(x + j * 18 - 1, y - 1, 17, 17); } put(g, A.die(d), x + j * 18, y); }); }); label(g, v.r[0], '#ffffff', 112, 84, 3); label(g, 'x', '#e8dcc0', 144, 86, 2); put(g, A.die(v.bid[1]), 160, 70, 2); return; }
    l = v.c.filter(function (q) { return q[0] !== v.me && q[1]; }); l.forEach(function (q, n) { x = 160 + (n - (l.length - 1) / 2) * 56 - 16; g.drawImage(pic(A.cup(v.t === q[0] && Math.floor(t * 8) & 1 ? 2 : 0)), Math.round(x), 0, 32, 31); for (i = 0; i < q[1]; i++) { g.fillStyle = INK; g.fillRect(x + 1 + i * 6, 33, 5, 5); g.fillStyle = '#fdf8ec'; g.fillRect(x + 2 + i * 6, 34, 3, 3); } });
    if (v.bid) { label(g, v.bid[0], '#ffffff', 128, 56, 3); label(g, 'x', '#e8dcc0', 156, 58, 2); put(g, A.die(v.bid[1]), 170, 42, 2); } if (v.my) v.my.forEach(function (d, j) { put(g, A.die(d), 160 - (v.my.length * 32 - 2) / 2 + j * 32, 77, 2); });
  }
  function chainScene(g, v, t) { g.drawImage(felt('red'), 0, 0); if (v.r && v.ph === 'seen') { var u = t - S0.phAt; [0, 1].forEach(function (i) { if (u < 0.55) put(g, A.dieRoll(Math.floor(t * 20) + i * 3), 122 + i * 40, 40 - Math.abs(Math.sin(u * 9)) * 16 * (1 - u), 2); else put(g, A.die(v.r[i]), 126 + i * 40, 46, 2); }); if (u > 0.6) label(g, v.r[0] + v.r[1], v.r[0] + v.r[1] >= v.bar ? '#8fffb0' : '#ff9a9e', 226, 60, 3); } else { put(g, A.cup(v.ph === 'roll' && Math.floor(t * 8) % 5 === 0 ? 1 : 0), 128, 34); } if (v.bar) { box(g, 14, 40, 52, 36, '#2a1420'); label(g, v.bar + '+', '#ffd34d', 40, 58, 2); } if (v.pot) { label(g, v.pot, '#ffd34d', 290, 20); piles(g, v.pot, 284, 44); } }
  function lastScene(g, v, t) {
    var l = v.r || [], low, n = l.length, u = t - S0.phAt; g.drawImage(felt('red'), 0, 0); if (v.pot) { label(g, v.pot, '#ffd34d', 290, 16); piles(g, v.pot, 284, 36); } if (!n || v.ph !== 'seen') { put(g, A.cup(v.ph === 'roll' ? 1 + Math.floor(t * 10) % 4 : 0), 128, 34); return; } low = Math.min.apply(null, l.map(function (q) { return q[1] + q[2]; }));
    l.forEach(function (q, i) { var x = 150 + (i - (n - 1) / 2) * 36, me = q[0] === v.me; if (me) { g.fillStyle = '#d8ad4b'; g.fillRect(x - 11, 26, 39, 60); g.fillStyle = '#5a1626'; g.fillRect(x - 10, 27, 37, 58); } if (u < 0.6) { put(g, A.dieRoll(Math.floor(t * 20) + i), x - 2, 34); put(g, A.dieRoll(Math.floor(t * 20) + i * 2 + 3), x - 2, 54); return; } put(g, A.die(q[1]), x, 32); put(g, A.die(q[2]), x, 50); label(g, q[1] + q[2], q[1] + q[2] === low && u > 1 ? '#ff9a9e' : '#ffffff', x + 8, 76); });
  }

  // ================================================================== 老虎機：三個轉輪一個一個停；做局的時候最後一個會頓一下、燈也比較亮
  function slotScene(g, S, t) {
    var z = S.reel, u = z ? t - z.at : 99, stop = z && z.late ? [0.7, 1.25, 2.45] : [0.7, 1.2, 1.7], hot = S.gm && S.gm.hot, i, j, x, k, off, n, busy = z && u < z.u, y0 = 20; g.drawImage(felt('dark'), 0, 0); box(g, 76, 6, 168, 100, '#7a2338'); g.fillStyle = '#d8ad4b'; g.fillRect(80, 10, 160, 92); g.fillStyle = INK; g.fillRect(82, 12, 156, 88);
    for (i = 0; i < 3; i++) {
      x = 86 + i * 50; g.fillStyle = '#fbf5e6'; g.fillRect(x, y0 - 4, 48, 80); g.save(); g.beginPath(); g.rect(x, y0 - 4, 48, 80); g.clip(); var run = z && u < stop[i] && busy;
      if (run) { off = Math.floor((t * (z.late && i === 2 && u > 1.3 ? 5 : 15) + i * 0.3) * 4) / 4; for (j = -1; j < 3; j++) { k = Math.floor(off) + j; n = Math.floor(hash(k, i * 7 + 3) * 6); put(g, z.late && i === 2 && u > 1.3 ? A.symbol(n) : A.blur(n), x + 2, y0 + 14 + (j - (off % 1)) * 46 * -1 - 0, 2); } }
      else { n = z ? z.r[i] : [0, 0, 0][i]; k = z ? z.at : 0; off = z && u - stop[i] < 0.12 && busy ? 4 : 0; put(g, A.symbol(n), x + 2, y0 + 14 + off, 2); put(g, A.symbol(Math.floor(hash(Math.floor(k * 10), i) * 6)), x + 2, y0 - 32 + off, 2); put(g, A.symbol(Math.floor(hash(Math.floor(k * 10), i + 9) * 6)), x + 2, y0 + 60 + off, 2); }
      g.fillStyle = 'rgba(14,11,18,0.28)'; g.fillRect(x, y0 - 4, 48, 9); g.fillRect(x, y0 + 67, 48, 9); g.restore();
    }
    g.fillStyle = '#e8303c'; g.fillRect(82, y0 + 35, 4, 3); g.fillRect(234, y0 + 35, 4, 3); if (z && !busy && z.k) { g.fillStyle = Math.floor(t * 8) & 1 ? '#ffe98a' : '#f0b429'; g.fillRect(86, y0 + 12, 148, 1); g.fillRect(86, y0 + 60, 148, 1); }
    n = hot ? 26 : 26; for (i = 0; i < n; i++) { k = (i + Math.floor(t * (hot ? 14 : 6))) % 3 === 0; x = i < 13 ? 78 + i * 13 : 78 + (i - 13) * 13; g.fillStyle = k ? (hot ? '#ffffff' : '#ffe98a') : hot ? '#ffcf5a' : '#8a5a1e'; g.fillRect(x, i < 13 ? 7 : 103, 3, 2); if (hot && k) { g.globalAlpha = 0.4; g.fillStyle = '#fff6cf'; g.fillRect(x - 1, i < 13 ? 6 : 102, 5, 4); g.globalAlpha = 1; } }
    // 拉桿
    k = z && u < 0.36 ? [0, 14, 26, 26, 14, 0][Math.floor(u / 0.06)] || 0 : 0; box(g, 246, 50, 8, 16, '#7b8592'); g.fillStyle = INK; g.fillRect(254, 28 + k, 4, 32 - k); g.fillStyle = '#d3dae2'; g.fillRect(255, 29 + k, 2, 30 - k); g.fillStyle = INK; PA.FX.pdisc(g, 256, 26 + k, 6); g.fillStyle = '#e0303c'; PA.FX.pdisc(g, 256, 26 + k, 5); g.fillStyle = '#ffb0a8'; g.fillRect(253, 23 + k, 2, 2);
  }

  // 贏的籌碼：從中間飛到左下角，一枚一枚疊起來
  function winPile(g, S, t) { var q = S.pile, u, i, k, n, x, y, v; if (!q || t - q.t > 5) return; u = t - q.t; k = A.kindOf(Math.max(1, q.n / 4)); n = Math.min(24, 4 + Math.floor(Math.log(q.n + 1) * 2)); for (i = 0; i < n; i++) { v = u - i * 0.06; if (v < 0) continue; x = (S.open === 'slot' ? 14 : 250) + (i % 4) * 14; y = 100 - Math.floor(i / 4) * 3; if (v < 0.35) { v = Math.floor(v / 0.35 * 6) / 6; put(g, A.chip(Math.max(0, k - (i & 1))), 155 + (x - 155) * v, 50 + (y - 50) * v - Math.sin(v * Math.PI) * 18); } else put(g, A.stackSide(Math.max(0, k - ((i >> 2) & 1))), x, y); } }

  var S0 = null;
  function draw(cv, S, t) {
    var g = cv.getContext('2d'), v = S.gt, k; S0 = S; g.imageSmoothingEnabled = false; g.globalAlpha = 1; if (S.open === 'slot') slotScene(g, S, t); else { k = GM[v.g].kind; if (k === 'spots') (GM[v.g].dice ? diceScene : GM[v.g].rim ? rimScene : wheelScene)(g, v, t); else ({ jack: jackScene, holdem: holdemScene, thirteen: thirteenScene, bluff: bluffScene, chain: chainScene, last: lastScene })[k](g, v, t, S); } winPile(g, S, t);
  }

  // ================================================================== 遊戲畫面上的賭桌
  var small = {};
  function rimSmall(f) { return small['r' + f] || (small['r' + f] = pic(A.rim(G.RIM, -f / 54, null, 26))); }
  function world(g, cam, vw, vh, S, t) {
    var i, d, x, y, q, f, u, l = C.tables, p, me = PA.Casino.state.me, m;
    for (i = 0; i < l.length; i++) {
      d = l[i]; if (d.x + d.w < cam.x - 20 || d.x - d.w > cam.x + vw + 20 || d.y + d.h < cam.y - 20 || d.y - d.h > cam.y + vh + 20 || d.f !== PA.Casino.state.floor) continue; x = Math.round(d.x); y = Math.round(d.y); q = S.spin[i]; u = q ? t - q.t : 99;
      if (d.game === 'wheel54') { f = q && q.out === null ? Math.floor(t * 40) : q && u < 8 ? q.out + (u < 0.9 ? Math.floor((0.9 - u) * 30) : 0) : Math.floor(t * 1.6); f = ((f % 54) + 54) % 54; g.drawImage(rimSmall(f), x - 26, y - 26); g.fillStyle = INK; g.fillRect(x - 3, y - 31, 7, 7); g.fillStyle = '#f0b429'; g.fillRect(x - 2, y - 30, 5, 3); g.fillRect(x - 1, y - 27, 3, 2); }
      else if (d.t === 'roul') { f = q && q.out === null ? t * 5 : t * 0.5; p = Math.round(x - d.w / 2 + 15); for (var j = 0; j < 8; j++) { g.fillStyle = j & 1 ? '#c8242f' : '#26202e'; g.fillRect(Math.round(p + Math.cos(f + j * 0.785) * 7) - 1, Math.round(y + Math.sin(f + j * 0.785) * 7) - 1, 3, 3); } if (q && (q.out === null || u < 6)) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(p + Math.cos(-f * 1.7) * 10), Math.round(y + Math.sin(-f * 1.7) * 10), 2, 2); } }
      // 桌邊的說明牌：走近的時候亮起來
      if (d.game !== 'race') { p = Math.round(d.x - d.w / 2 - 7); f = me && Math.hypot(me.x - d.x, me.y - d.y) < 70; j = Math.round(d.y + d.h / 2 - 2); g.fillStyle = 'rgba(8,6,12,0.4)'; g.fillRect(p - 4, j + 5, 11, 2); g.fillStyle = INK; g.fillRect(p - 5, j - 5, 11, 10); g.fillStyle = f ? '#fff3cf' : '#d8c8a0'; g.fillRect(p - 4, j - 4, 9, 8); q = PA.CasinoArt.CARD[d.lv]; g.fillStyle = q[0]; g.fillRect(p - 4, j - 4, 9, 2); g.fillStyle = '#6a5a3a'; g.fillRect(p - 3, j - 1, 7, 1); g.fillRect(p - 3, j + 1, 5, 1); }
    }
    // 自己那一台老虎機：做局的時候燈特別亮
    if (S.gm && (m = C.machines[S.gm.i])) { x = Math.round(m.cx); y = Math.round(m.cy); f = Math.floor(t * (S.gm.hot ? 12 : 5)) & 1; g.fillStyle = S.gm.hot ? (f ? '#ffffff' : '#ffe98a') : f ? '#ffe98a' : '#c08a2e'; g.fillRect(x - 6, y - 6, 12, 1); g.fillRect(x - 6, y + 5, 12, 1); g.fillRect(x - 6, y - 6, 1, 12); g.fillRect(x + 5, y - 6, 1, 12); if (S.gm.hot) { g.globalAlpha = 0.25; g.fillStyle = '#fff6cf'; PA.FX.pdisc(g, x, y, 14); g.globalAlpha = 1; } }
  }
  PA.PitScene = { draw: draw, world: world, hit13: hit13, at13: at13, W: W, H: H };
})();
