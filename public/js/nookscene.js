/*
 * PIXEL ARENA - 賭場裡會動、會變的東西（V0.58，PA.NookScene）：畫在遊戲畫面上的部分
 *
 *   ground()  人的下面：深海廊的魚和光、燭火、假人、會長的植物、紙條、沙地的蹄印、紅廳的牆色、水窪裡的倒影、蓋著布的東西、台上的拍賣品
 *   over()    人的上面：搖晃的燈泡、深海廊的黑、守夜人的燈、被丟出來的客人、正在做事的進度條、一次性的效果（WORLD）
 *   overlay() 高解析度那一層：荷官的一個字、紙條上的字、被丟出來的人罵的話
 *   door()    木板、試衣鏡、鐵柵、擂台的門      actor() 穿制服、換衣服的人用哪一套圖      absent() 現在不在位子上的工作人員
 * 什麼時候發生什麼看 shared/nook.js 的時間表（共用的時鐘），和伺服器送來的 nw（PA.Nook.state.w）。動作都是一格一格換，不做淡入淡出。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, N = PA.NOOK, T = 16, TAU = Math.PI * 2, INK = '#0e0b12', H = N.hash, store = {}, P = {}, FXL = [], boxes = {}, api;
  function st() { return PA.Nook.state; }
  function few() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function props(t) { return P[t] || (P[t] = C.props.filter(function (o) { return o.t === t; })); }
  function area(id) { if (boxes[id]) return boxes[id]; var A = C.byId[id], F = C.floors[A.f], r = A.rects[0]; return (boxes[id] = { x: (F.at[0] + r[0]) * T, y: (F.at[1] + r[1]) * T, w: (r[2] - r[0] + 1) * T, h: (r[3] - r[1] + 1) * T }); }
  function pt(f, x, y) { var F = C.floors[f]; return [(F.at[0] + x) * T, (F.at[1] + y) * T]; }
  function hit(b, cam, vw, vh, m) { m = m || 0; return b.x + b.w + m > cam.x && b.x - m < cam.x + vw && b.y + b.h + m > cam.y && b.y - m < cam.y + vh; }
  function on(x, y, cam, vw, vh, m) { return x > cam.x - m && x < cam.x + vw + m && y > cam.y - m && y < cam.y + vh + m; }
  function R(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function dim(g, cam, vw, vh, b, c, a) { var x0 = Math.max(b.x, cam.x), y0 = Math.max(b.y, cam.y), x1 = Math.min(b.x + b.w, cam.x + vw), y1 = Math.min(b.y + b.h, cam.y + vh); if (x1 <= x0 || y1 <= y0) return; g.globalAlpha = a; g.fillStyle = c; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1; }
  // 網點畫的光（和 casinolight.js 一樣的做法）
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function spot(col, r0, a) { var k = col + r0 + '.' + a, c, g, im, x, y, r, o, v; if (store[k]) return store[k]; c = document.createElement('canvas'); c.width = c.height = r0 * 2; g = c.getContext('2d'); im = g.createImageData(r0 * 2, r0 * 2); v = parseInt(col.slice(1), 16); for (y = 0; y < r0 * 2; y++) for (x = 0; x < r0 * 2; x++) { r = ((x - r0 + 0.5) * (x - r0 + 0.5) + (y - r0 + 0.5) * (y - r0 + 0.5)) / (r0 * r0); if (r >= 1 || (1 - r) * 17 < BAYER[(y & 3) * 4 + (x & 3)] + 0.5) continue; o = (y * r0 * 2 + x) * 4; im.data[o] = v >> 16; im.data[o + 1] = (v >> 8) & 255; im.data[o + 2] = v & 255; im.data[o + 3] = a; } g.putImageData(im, 0, 0); return (store[k] = c); }
  function lay(g, col, r, a, x, y) { g.drawImage(spot(col, r, a), Math.round(x) - r, Math.round(y) - r); }
  function flame(g, x, y, f, i) { var n = 2 + Math.floor(H(i, f) * 3); R(g, x, y - n, 2, n, '#ffb648'); R(g, x, y - 1, 1, 1, '#fff8e0'); if (n > 3) R(g, x + (f & 1), y - n - 1, 1, 1, '#ff8a2c'); }

  // ================================================================== 人的下面
  function ground(g, cam, vw, vh, t) {
    var S = st(), w = S.w, f = Math.floor(t * 8), i, j, k, o, b, x, y, a, n, l, lite = few();
    // 整間賭場的氣氛：大廳的燈一階一階變暗
    if (w.g) dim(g, cam, vw, vh, { x: pt(0, 53, 54)[0], y: pt(0, 53, 54)[1], w: 44 * T, h: 36 * T }, '#08060e', [0, 0.14, 0.27, 0.42][w.g]);
    if (w.r) dim(g, cam, vw, vh, area('red'), '#3a0008', Math.min(0.5, w.r * 0.065));
    if (N.rain(S.ct) && hit(area('yard'), cam, vw, vh)) reflect(g, cam, vw, vh, t);
    // 沙地：跑過幾場就多幾排蹄印
    if (w.d > 0 && on(C.TRACK.x, C.TRACK.y, cam, vw, vh, 330)) { g.fillStyle = '#7d5630'; for (i = 0; i < w.d * (lite ? 90 : 220); i++) { a = H(i, 3) * TAU; k = 0.78 + H(i, 4) * 0.2; x = C.TRACK.x + Math.cos(a) * 304 * k; y = C.TRACK.y + Math.sin(a) * 184 * k; if (!on(x, y, cam, vw, vh, 6)) continue; g.fillRect(Math.round(x), Math.round(y), 3, 2); g.fillRect(Math.round(x) + 4, Math.round(y) + 1, 2, 2); } }
    // 燭火、煤油燈
    l = props('candles'); for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 20)) continue; flame(g, o.x - 3, o.y - 2, f + i, i); flame(g, o.x + 2, o.y - 3, f + i * 3, i + 9); flame(g, o.x, o.y + 2, f + i * 5, i + 18); }
    o = props('altar')[0]; if (o && on(o.x, o.y, cam, vw, vh, 60)) { for (i = 0; i < 6 + (w.e || 0); i++) { x = o.x - 34 + (i % 9) * 8 + (i % 9 > 4 ? 4 : 0); y = o.y + 14 + Math.floor(i / 9) * 5; if (i > 5) R(g, x, y, 2, 3, '#efe6cf'); flame(g, x, y, f + i, i + 40); } }
    l = props('kero'); for (i = 0; i < l.length; i++) { o = l[i]; if (on(o.x, o.y, cam, vw, vh, 40)) { lay(g, '#ff9a3c', 26 + Math.floor(H(f >> 1, i) * 3) * 4, 40, o.x, o.y); flame(g, o.x, o.y + 1, f, i + 70); } }
    // 假人：每次進來姿勢都不一樣的那一個在中間
    l = props('dummy'); for (i = 0; i < l.length; i++) { o = l[i]; if (on(o.x, o.y, cam, vw, vh, 24)) dummy(g, Math.round(o.x), Math.round(o.y), i, i === 1 ? N.pose((S.k && S.k.t) || 1, 1) : i ? 2 : 0); }
    o = props('covered')[0]; if (o && on(o.x, o.y, cam, vw, vh, 40)) covered(g, o, t);
    o = props('creeper')[0]; if (o && w.c && on(o.x, o.y, cam, vw, vh, 180)) vine(g, o, w.c, t);
    if (w.f && hit(area('green'), cam, vw, vh)) bloom(g, cam, vw, vh, t);
    // 名單上被劃掉的名字、拍賣品
    o = props('winners')[0]; if (o && w.n && on(o.x, o.y, cam, vw, vh, 40)) for (i = 0; i < Math.min(5, w.n.length); i++) { x = Math.round(o.x - 17); y = Math.round(o.y - 14 + i * 4); R(g, x, y, 20, 2, w.n[i][2] ? '#5a6472' : '#dfe6f0'); R(g, x + 25, y, 8, 2, w.n[i][2] ? '#5a6472' : '#f4c63a'); if (w.n[i][2]) R(g, x - 1, y, 36, 1, '#ff4f5a'); }
    a = w.a || [0]; if (a[0]) { l = props('pedestal'); for (i = 0; i < l.length && i < a[8].length; i++) if (a[0] === 1 || i > a[2]) if (on(l[i].x, l[i].y, cam, vw, vh, 20)) item(g, a[8][i], l[i].x - 10, l[i].y - 15 - (Math.floor(t * 2 + i) & 1)); if (a[0] === 2) { o = props('podium')[0]; if (on(o.x, o.y, cam, vw, vh, 40)) { lay(g, '#fff0c8', 24, 90, o.x, o.y - 6); item(g, a[3], o.x - 10, o.y - 18 - (Math.floor(t * 2) & 1)); } } }
    // 樓下撿得到的紙條
    for (i = 0; w.q && i < w.q.length; i++) { o = w.q[i]; if (!on(o[1], o[2], cam, vw, vh, 10)) continue; R(g, o[1] - 4, o[2] - 2, 9, 7, INK); R(g, o[1] - 3, o[2] - 3, 8, 6, '#fff6da'); R(g, o[1] - 1, o[2] - 1, 5, 1, '#8a7a64'); R(g, o[1] - 1, o[2] + 1, 3, 1, '#8a7a64'); }
    deepFloor(g, cam, vw, vh, t, S.ct); thrown(g, cam, vw, vh, S.ct); keeper(g, cam, vw, vh, t); if (S.jackAt && t - S.jackAt < 3 && t >= S.jackAt) flash(g, cam, vw, vh, t);
    void j; void b; void n;
  }
  function item(g, i, x, y) { if (PA.NookPaper) PA.NookPaper.icon(g, i, x, y); }
  function dummy(g, x, y, i, pose) {
    var c = [['#7a2338', '#c4566a'], ['#2f4a7a', '#6f8fc8'], ['#2f6a52', '#6fb090']][i], A = [[[-9, 3], [9, 3]], [[-9, 2], [7, -9]], [[-8, -6], [8, -6]], [[-9, 4], [12, 0]], [[-3, 8], [3, 8]]][pose] || [[-9, 3], [9, 3]], h = [[0, 0], [1, 1], [0, -1], [2, 0], [0, 2]][pose] || [0, 0]; g.fillStyle = INK; PA.FX.pline(g, x, y + 1, x + A[0][0], y + A[0][1] + 1); PA.FX.pline(g, x, y + 1, x + A[1][0], y + A[1][1] + 1); R(g, x - 9, y - 4, 19, 9, INK); R(g, x - 8, y - 3, 17, 7, c[0]); R(g, x - 8, y - 3, 17, 2, c[1]); g.fillStyle = '#c9a878'; PA.FX.pdisc(g, x + A[0][0], y + A[0][1], 2); PA.FX.pdisc(g, x + A[1][0], y + A[1][1], 2); g.fillStyle = INK; PA.FX.pdisc(g, x + h[0], y - 1 + h[1], 5); g.fillStyle = '#d8b88a'; PA.FX.pdisc(g, x + h[0], y - 1 + h[1], 4); R(g, x + h[0] - 2, y - 4 + h[1], 2, 2, '#f0dab0');
  }
  // 蓋著布的東西：四格，慢慢鼓起來又塌下去
  function covered(g, o, t) { var S = st(), held = t - (S.breathAt || -99) < 5, u = held ? 0 : [0, 0, 1, 2, 3, 3, 2, 1, 0, 0][Math.floor(t * 1.6) % 10], w = Math.round(o.w) + u, h = Math.round(o.h) + (u >> 1), x = Math.round(o.x - w / 2), y = Math.round(o.y - h / 2 - u), i; R(g, x, y, w, h, INK); R(g, x + 1, y + 1, w - 2, h - 2, '#938b78'); R(g, x + 2, y + 1, w - 5, 5 + u, '#b8b09a'); for (i = 4; i < w - 4; i += 7) R(g, x + i + (H(i, 3) * 3 | 0), y + 6, 1, h - 8, '#77705f'); R(g, x + 6, y + 3, w - 16, 2, '#d8d0b8'); for (i = 0; i < w; i += 5) R(g, x + i, y + h - 1 + (H(i, 9) > 0.5 ? 1 : 0), 4, 1, '#77705f'); }
  // 會長的植物：從花盆一節一節往外爬
  function vine(g, o, c, t) { var n = Math.floor(c[1] / 5), i, x = o.x, y = o.y - 3, a, px = x, py = y; for (i = 0; i <= n; i++) { a = c[0] + Math.sin(i * 0.9 + 1) * 0.34; if (i) { x = px + Math.cos(a) * 5; y = py + Math.sin(a) * 5; } g.fillStyle = INK; PA.FX.pline(g, px, py + 1, x, y + 1); g.fillStyle = '#3b8248'; PA.FX.pline(g, px, py, x, y); if (i % 3 === 1) { R(g, x + 1, y - 3, 4, 2, '#56a05a'); R(g, x + 2, y - 4, 2, 1, '#7dbf72'); } if (i % 3 === 2) R(g, x - 4, y + 1, 4, 2, '#2a663a'); px = x; py = y; } i = Math.floor(t * 2) % 4; R(g, x + [0, 1, 0, -1][i], y - 2, 3, 3, '#a8e08a'); R(g, x + [1, 2, 1, 0][i], y - 3, 1, 1, '#ff8fd2'); }
  function bloom(g, cam, vw, vh, t) { var l = props('bush'), i, k, o, a, x, y; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 50)) continue; for (k = 0; k < 7; k++) { a = H(i, k + 5) * TAU; x = Math.round(o.x + Math.cos(a) * o.w * 0.34); y = Math.round(o.y + Math.sin(a) * o.h * 0.34); g.fillStyle = '#ffffff'; R(g, x - 3, y, 7, 1, '#ffd3ee'); R(g, x, y - 3, 1, 7, '#ffd3ee'); g.fillStyle = '#ff8fd2'; PA.FX.pdisc(g, x, y, 2); R(g, x, y, 1, 1, Math.floor(t * 4 + k) & 1 ? '#fff6cf' : '#ffd34d'); } } }
  function flash(g, cam, vw, vh, t) { var l = props('slots'), i, o, c = Math.floor(t * 10) & 1; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 90)) continue; g.globalAlpha = 0.5; R(g, o.x - o.w / 2, o.y - o.h / 2, o.w, o.h, (i + c) & 1 ? '#fff0a8' : '#ff58b8'); g.globalAlpha = 1; } }

  // 下雨的時候，水窪裡霓虹招牌的倒影：左右相反，一次只看得到一部分
  var GLY = { O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#'], I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'] };
  function word(s, k, c) { var id = 'w' + s + k + c; if (store[id]) return store[id]; var w = 0, i, x = 0, cv = document.createElement('canvas'), g; for (i = 0; i < s.length; i++) w += (GLY[s[i]][0].length + 1) * k; cv.width = w; cv.height = 7 * k; g = cv.getContext('2d'); g.fillStyle = c; for (i = 0; i < s.length; i++) { GLY[s[i]].forEach(function (r, y) { for (var q = 0; q < r.length; q++) if (r[q] === '#') g.fillRect(x + q * k, (6 - y) * k, k, k); }); x += (GLY[s[i]][0].length + 1) * k; } return (store[id] = cv); }
  function reflect(g, cam, vw, vh, t) { var l = props('puddle'), i, o, c, y, s; for (i = 0; i < l.length; i++) { o = l[i]; if (o.w < 100 || !on(o.x, o.y, cam, vw, vh, 90)) continue; c = word('ONI', 4, i & 1 ? '#ff58b8' : '#ff7ac8'); for (y = 0; y < c.height; y += 4) { s = Math.floor(t * 6) % 9 === y / 4 ? 2 : 0; g.globalAlpha = 0.85 - y * 0.012; g.drawImage(c, 0, y, c.width, 4, Math.round(o.x - c.width / 2) + s, Math.round(o.y - c.height / 2) + y, c.width, 4); } g.globalAlpha = 1; } }

  // ---- 深海廊：玻璃外的魚；魚游過去，走廊才亮一下 ----
  function school(t, k) { var a = k ? ((t + 9) % 21) / 6 : ((t + 3) % 13) / 5; return a < 1 ? a : -1; }
  function deepFloor(g, cam, vw, vh, t, ct) {
    var b = area('deep'), i, u, x, y, n, f = Math.floor(t * 7), k; if (!hit(b, cam, vw, vh, 80)) return;
    for (k = 0; k < 2; k++) { u = school(ct, k); if (u < 0) continue; x = k ? b.x + b.w * (1.05 - u * 1.1) : b.x - 40 + (b.w + 80) * u; for (i = 0; i < 5; i++) lay(g, ['#2f8fb8', '#3fb0c8', '#2a7ab0'][i % 3], 34 + (i % 2) * 14, 70, x + (i - 2) * 46 * (k ? -1 : 1), b.y + 24 + (i % 3) * 26); for (i = 0; i < 26; i++) { y = b.y + H(i, 5) * b.h; n = x + (H(i, 6) - 0.5) * 260 + Math.sin(t * 2 + i) * 5; if (on(n, y, cam, vw, vh, 6) && n > b.x && n < b.x + b.w) R(g, n, y, 5 + (f + i) % 4, 1, '#7fd8ec'); } }
    // 魚群和一條很大的影子
    for (k = 0; k < 2; k++) { u = school(ct, k); if (u < 0) continue; n = k ? 1 : 14; for (i = 0; i < n; i++) { x = k ? b.x + b.w * (1.12 - u * 1.24) : b.x - 60 + (b.w + 120) * u - (i % 5) * 26 - H(i, 2) * 12; y = (k ? b.y - 26 : i % 3 ? b.y - 40 + H(i, 3) * 30 : b.y + b.h + 8); if (x < b.x + 2 || x > b.x + b.w - 8) continue; if (k) { R(g, x - 46, y - 7, 92, 15, '#0f2a40'); R(g, x - 60, y - 3, 120, 8, '#0f2a40'); R(g, x + 58, y - 9 + (f & 1) * 2, 6, 18, '#0f2a40'); R(g, x - 44, y - 3, 3, 3, '#cfeaf6'); } else { R(g, x, y, 7, 3, i & 1 ? '#8fd8ec' : '#f2b86a'); R(g, x - 3, y - 1 + (f + i) % 2, 3, 3, i & 1 ? '#5fa8c0' : '#c8863c'); R(g, x + 5, y, 1, 1, INK); } } }
  }
  function deepDark(g, cam, vw, vh, t, ct, self) { var b = area('deep'), a = 0.62 - N.fish(ct) * 0.5, x, y, r; if (!hit(b, cam, vw, vh)) return; a = Math.max(0.12, Math.round(a * 10) / 10); if (self && self.x > b.x - 20 && self.x < b.x + b.w + 20 && self.y > b.y - 20 && self.y < b.y + b.h + 20) { r = st().has('lamp') ? 92 : 40; x = Math.round(self.x - r); y = Math.round(self.y - r); dim(g, cam, vw, vh, { x: b.x, y: b.y - 48, w: Math.max(0, x - b.x), h: b.h + 80 }, '#02050c', a); dim(g, cam, vw, vh, { x: x + r * 2, y: b.y - 48, w: Math.max(0, b.x + b.w - x - r * 2), h: b.h + 80 }, '#02050c', a); dim(g, cam, vw, vh, { x: Math.max(b.x, x), y: b.y - 48, w: Math.min(r * 2, b.x + b.w - Math.max(b.x, x)), h: b.h + 80 }, '#02050c', a * 0.35); } else dim(g, cam, vw, vh, { x: b.x, y: b.y - 48, w: b.w, h: b.h + 80 }, '#02050c', a); }

  // ---- 每隔幾分鐘有人被警衛丟出來 ----
  var LOOKS = ['navy', 'tweed', 'red', 'mustard', 'smoke', 'goldie'], SHOUT = [['我認識老闆的！', '……其實不認識。'], ['放手！我自己會走！', '地上好濕。'], ['我差一點就贏了！', '真的差一點……'], ['你們等著！', '……有人看到我的鞋嗎？'], ['那台機器有問題！', '每次都是那一台。'], ['還我錢！', '算了。']];
  function thrown(g, cam, vw, vh, ct) {
    var u = N.thrown(ct), n = N.turn(ct).n, d, x, y, who = n % 6, K = PA.CasinoFolk, p; api.shout = null; if (!u) return; p = pt(0, 75, 91.6); if (!on(p[0], p[1] + 60, cam, vw, vh, 200)) return; d = n & 1 ? 1 : -1;
    if (u < 0.9) { x = p[0] + d * u * 74; y = p[1] + u * 78 - Math.sin(u / 0.9 * Math.PI) * 16; PA.CasinoCrowd.man(g, {}, LOOKS[who], K.at('panic', Math.floor(u * 12)), Math.floor(u * 10) % 8, 'yard', x, y); }
    else if (u < 10.5) { x = Math.round(p[0] + d * 67); y = Math.round(p[1] + 70); g.fillStyle = 'rgba(8,6,12,0.4)'; g.fillRect(x - 13, y + 4, 28, 5); lying(g, x, y, d, who, u); if (u < 9) api.shout = { x: x, y: y - 14, s: SHOUT[who][u < 4.6 ? 0 : 1] }; }
    else { x = p[0] + d * (67 + (u - 10.5) * 34); y = p[1] + 70 + (u - 10.5) * 5; PA.CasinoCrowd.man(g, {}, LOOKS[who], K.at('walk', Math.floor(u * 7)), d > 0 ? 0 : 4, 'yard', x, y); }
    if (u < 3) [-1, 1].forEach(function (s) { PA.CasinoCrowd.man(g, {}, 'guard', K.at(u < 1.2 ? 'seize' : 'stand', Math.floor(u * 5)), 2, 'yard', p[0] + s * 14, p[1] - 4); });
  }
  function lying(g, x, y, d, who, u) { var c = [['#2f4a7a', '#4a6aa8'], ['#8a6a42', '#b08a5a'], ['#c4243c', '#f06a78'], ['#c08a2c', '#e8b85a'], ['#5c5470', '#8478a0'], ['#d9a53a', '#fff0b8']][who], k = Math.floor(u * 3) & 1; R(g, x - 11, y - 5, 18, 11, INK); R(g, x - 10, y - 4, 16, 9, c[0]); R(g, x - 10, y - 4, 16, 3, c[1]); R(g, x - 19, y - 4, 10, 3, INK); R(g, x - 19, y + 2, 10, 3, INK); R(g, x - 18, y - 3, 9, 1, '#2a2430'); R(g, x + 1, y - 9 - k * 2, 3, 6, c[0]); R(g, x + 1, y - 10 - k * 2, 3, 2, '#e8c4a0'); R(g, x + 1, y + 5, 3, 5, c[0]); g.fillStyle = INK; PA.FX.pdisc(g, x + 11, y, 5); g.fillStyle = '#e8c4a0'; PA.FX.pdisc(g, x + 11, y, 4); R(g, x + 12, y - 3, 3, 7, '#3a2a28'); void d; }

  // ---- 倉庫的守夜人 ----
  function keeper(g, cam, vw, vh, t) { var q = st().d, m; if (!q) return; m = st().dp || (st().dp = { x: q[0], y: q[1], s: 0 }); if (Math.hypot(m.x - q[0], m.y - q[1]) > 90) { m.x = q[0]; m.y = q[1]; } var dx = q[0] - m.x, dy = q[1] - m.y; m.x += dx * 0.25; m.y += dy * 0.25; m.s += Math.hypot(dx, dy) * 0.25; if (!on(m.x, m.y, cam, vw, vh, 80)) return; lay(g, q[3] === 2 ? '#ffd27a' : '#ffb648', 62, 74, m.x + Math.cos(q[2]) * 16, m.y + Math.sin(q[2]) * 16); PA.CasinoCrowd.man(g, st().dw || (st().dw = {}), 'watchman', PA.CasinoFolk.at(q[3] === 1 ? 'stand' : q[3] === 2 ? 'run' : 'walk', q[3] === 1 ? Math.floor(t) : Math.floor(m.s / 7.5)), ((Math.round(q[2] / (Math.PI / 4)) % 8) + 8) % 8, 'depot', m.x, m.y); g.fillStyle = INK; PA.FX.pdisc(g, Math.round(m.x + Math.cos(q[2] + 0.5) * 9), Math.round(m.y + Math.sin(q[2] + 0.5) * 9), 3); g.fillStyle = Math.floor(t * 6) & 1 ? '#ffe09a' : '#ffb648'; PA.FX.pdisc(g, Math.round(m.x + Math.cos(q[2] + 0.5) * 9), Math.round(m.y + Math.sin(q[2] + 0.5) * 9), 2); }

  // ================================================================== 門
  function door(g, d, b, k, now) {
    var i, x, y, n; if (d.kind === 'boards') { if (k > 0.6) return true; R(g, b.x, b.y - 6, b.w, 20, INK); for (i = 0; i < 4; i++) R(g, b.x + 1 + i * 16, b.y - 5, 14, 18, i & 1 ? '#483322' : '#5a412c'); [[2, -3, 1], [0, 3, -1], [4, 9, 1]].forEach(function (q, j) { for (n = 0; n < b.w - q[0] * 2; n++) { y = b.y + q[1] + Math.round((n / b.w - 0.5) * 7 * q[2]); R(g, b.x + q[0] + n, y, 1, 5, j === 1 ? '#8a6640' : '#755433'); R(g, b.x + q[0] + n, y, 1, 1, '#b08a58'); R(g, b.x + q[0] + n, y + 4, 1, 1, INK); } [6, b.w - 9].forEach(function (e) { R(g, b.x + e, b.y + q[1] + 1 + Math.round((e / b.w - 0.5) * 7 * q[2]), 2, 2, '#c8d0d8'); }); }); return true; }
    if (d.kind === 'mirror') { n = Math.round(b.h * (1 - k * 0.9)); if (n < 3) return true; R(g, b.x - 6, b.y, 18, n, '#7a5520'); R(g, b.x - 5, b.y + 1, 16, n - 2, '#d8ad4b'); R(g, b.x - 3, b.y + 3, 12, n - 6, '#8fb4c4'); R(g, b.x - 3, b.y + 3, 12, Math.max(0, (n - 6) >> 1), '#b8d8e4'); i = Math.floor(now * 2) % 8; if (i < 5) R(g, b.x - 2 + i * 2, b.y + 4, 2, n - 9, '#e6f7fc'); return true; }
    if (d.kind === 'grate') { n = Math.round(b.w * (1 - k * 0.9)); for (i = 0; i < n; i += 6) { R(g, b.x + i, b.y - 8, 3, 20, INK); R(g, b.x + i, b.y - 8, 2, 19, '#7b8592'); R(g, b.x + i, b.y - 8, 1, 19, '#a5afbb'); } R(g, b.x, b.y - 4, n, 2, '#565e69'); R(g, b.x, b.y + 6, n, 2, '#565e69'); return true; }
    if (d.kind === 'cage') { if (k > 0.6) return true; for (i = 0; i < b.w; i++) for (y = 0; y < 9; y++) if ((i + y) % 5 === 0 || (i - y + 20) % 5 === 0) R(g, b.x + i, b.y - 1 + y, 1, 1, '#7b8592'); R(g, b.x, b.y - 2, b.w, 1, '#d3dae2'); R(g, b.x, b.y + 8, b.w, 1, '#565e69'); R(g, b.x + b.w / 2 - 2, b.y - 2, 4, 11, '#a5afbb'); x = b.x + b.w / 2; R(g, x - 1, b.y + 2, 2, 3, INK); return true; }
    return false;
  }

  // ================================================================== 人的上面
  function over(g, cam, vw, vh, t, ents, self) {
    var S = st(), i, l, o, a, x, y, f = Math.floor(t * 8), q, u, e, k, n; deepDark(g, cam, vw, vh, t, S.ct, self);
    // 一盞一盞搖晃的燈泡
    l = props('bulb'); for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 90)) continue; a = Math.round(Math.sin(t * 1.5 + i * 1.7) * 8); lay(g, o.y > area('cage').y ? '#ffe2a0' : '#ff8a6a', 40, 34, o.x + a * 2, o.y + 4); g.fillStyle = '#2a262c'; PA.FX.pline(g, o.x, o.y - 40, o.x + a, o.y - 14); g.fillStyle = INK; PA.FX.pdisc(g, Math.round(o.x + a), Math.round(o.y - 12), 4); g.fillStyle = H(f, i) > 0.95 ? '#8a7446' : '#fff3c0'; PA.FX.pdisc(g, Math.round(o.x + a), Math.round(o.y - 12), 3); }
    // 做一件要花時間的事：頭上一條
    for (i in S.busy) { q = S.busy[i]; e = PA.Nook.ent(+i); if (!e || t > q.until || t < q.from - 1) { delete S.busy[i]; continue; } u = (t - q.from) / (q.until - q.from); x = Math.round(e.x); y = Math.round(e.y) - 24; R(g, x - 13, y - 1, 27, 6, INK); R(g, x - 12, y, 25, 4, '#3a3448'); R(g, x - 12, y, Math.round(25 * u), 4, '#ffd34d'); }
    // 自己：臭、躲著
    if (self && S.k) { if (S.k.m > 0 && t < S.until.m) for (i = 0; i < 4; i++) { u = (t * 0.6 + i * 0.27) % 1; R(g, self.x + Math.sin(i * 2.1 + t * 2) * 8, self.y - 6 - u * 20, 2, 2, i & 1 ? '#8aa05a' : '#5f7a3a'); } if (S.k.h) for (i = 0; i < 9; i++) { a = i / 9 * TAU + Math.sin(t * 0.8) * 0.08; x = Math.round(self.x + Math.cos(a) * 11); y = Math.round(self.y + Math.sin(a) * 10); R(g, x - 3, y - 2, 7, 4, INK); R(g, x - 2, y - 1, 5, 2, i & 1 ? '#3b8248' : '#56a05a'); } }
    for (i = FXL.length - 1; i >= 0; i--) { q = FXL[i]; u = t - q.t; if (u > q.len || u < 0) { FXL.splice(i, 1); continue; } if (on(q.x, q.y, cam, vw, vh, 80)) once(g, q, u, t); } void k; void n;
  }
  // 一次性的效果（種類的編號在 server/nook.js 的 WORLD）
  function once(g, q, u, t) {
    var i, a, r, x = q.x, y = q.y, n = q.n; switch (q.k) {
      case 1: for (i = 0; i < 7; i++) { a = H(i, 2) * TAU; r = Math.floor(u * 12) * 3; R(g, x + Math.cos(a) * r, y + 14 + Math.sin(a) * r * 0.6, 2, 2, n ? '#ff7a6a' : '#8fd0ff'); } R(g, x - 15 + (Math.floor(u * 24) & 1) * 2, y - 16, 30, 2, '#ffffff'); break;
      case 2: for (i = 0; i < (n === 2 ? 5 : n ? 3 : 1); i++) { a = u * 18 + i * 5; if (a > 24) continue; heart(g, x - 6 + i * 6, y - 14 - a); } break;
      case 3: r = Math.min(1, u / 0.6); if (r < 1) R(g, x + (1 - r) * 60 * Math.cos(n + 1), y - Math.sin(r * Math.PI) * 26 + (1 - r) * 56, 3, 3, '#ffd34d'); else for (i = 0; i < 2; i++) { g.fillStyle = '#d8f4ff'; PA.FX.pring(g, Math.round(x), Math.round(y + 30), Math.floor((u - 0.6) * 20) + i * 4); } if (n && u > 0.8) for (i = 0; i < 12; i++) R(g, x + Math.cos(i) * (u - 0.8) * 60, y - 14 + Math.sin(i) * (u - 0.8) * 50, 3, 3, i & 1 ? '#ffd34d' : '#ffffff'); break;
      case 4: i = Math.floor(u * 20) & 1 ? 2 : -2; R(g, x - 8 + i, y - 10, 16, 2, '#ffffff'); R(g, x - 8 - i, y + 8, 16, 2, '#ffd34d'); break;
      case 5: lay(g, '#ffd27a', 20 + (Math.floor(u * 10) % 3) * 5, 80, x, y); for (i = 0; i < n; i++) R(g, x - 8 + i * 5, y + 6 - Math.sin(Math.min(1, u * 2 - i * 0.1) * Math.PI) * 14, 3, 3, '#a87e42'); break;
      case 6: for (i = 0; i < (n ? 10 : 7); i++) { a = H(i, 3) * TAU; r = n ? 26 + Math.floor(u * 8) * 4 : 34 - u * 6; if (n) R(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7 - u * 10, 3, 3, ['#ffd34d', '#ff8fd2', '#8df1ff'][i % 3]); else R(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, 4, 3, '#c8643a'); } break;
      case 10: for (i = 0; i < 6; i++) R(g, x - 6 + i * 2.4, y - u * 22 - (i % 3) * 4, 2, 2, '#ffe09a'); break;
      case 11: for (i = 0; i < 3; i++) { r = Math.floor(u * 46) - i * 9; if (r > 0) { g.fillStyle = i & 1 ? '#fff6cf' : '#ffd34d'; PA.FX.pring(g, Math.round(x), Math.round(y - 2), r); } } break;
      case 12: case 21: for (i = 0; i < 8; i++) { a = i / 8 * TAU + u; r = 6 + u * 22; R(g, x + Math.cos(a) * r, y - 6 + Math.sin(a) * r * 0.7, 3, 2, q.k === 12 ? (i & 1 ? '#ffd3ee' : '#ff8fd2') : ['#7dffd0', '#ffb46a', '#9fb0ff', '#ffffff'][(n + i) % 4]); } break;
      case 13: r = Math.min(1, u / 1.1); R(g, x + Math.sin(u * 9) * 8 * (1 - r), y - (1 - r) * 70, 8, 6, '#fff6da'); break;
      case 16: for (i = 0; i < 10; i++) R(g, x + (H(i, 5) - 0.5) * 50, y + (H(i, 6) - 0.5) * 16 - u * 6, 3, 2, i & 1 ? '#8a7a64' : '#5f5446'); break;
      case 17: for (i = 0; i < 9; i++) { a = i / 9 * TAU; R(g, x + Math.cos(a) * (6 + u * 26), y + Math.sin(a) * (4 + u * 16) - Math.sin(Math.min(1, u * 1.5) * Math.PI) * 10, 3, 3, i & 1 ? '#5f7a4a' : '#3f5f45'); } break;
      case 18: PA.CasinoCrowd.man(g, q.who || (q.who = {}), 'waiter', PA.CasinoFolk.at(u < 0.8 || u > 1.8 ? 'tray' : 'traystand', Math.floor(u * 6)), u > 1.8 ? 0 : 4, 'dining', x + 26 - Math.min(1, u) * 8 + Math.max(0, u - 1.8) * 30, y + 4); break;
      case 20: for (i = 0; i < 16; i++) { a = i / 16 * TAU; r = Math.floor(u * 14) * 7; R(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, 4, 4, i & 1 ? '#ffd34d' : '#ff5a5a'); } break;
      case 23: for (i = 0; i < 6; i++) R(g, x + (H(i, 8) - 0.5) * 40, y - 6 + u * 14, 1, 4, '#d3dae2'); break;
      case 26: if (n === 1) { R(g, x + 8, y - 8 + (u < 0.15 ? -6 : 0), 9, 5, '#5f3a24'); if (u > 0.15) for (i = 0; i < 6; i++) R(g, x + 12 + Math.cos(i) * u * 30, y - 2 + Math.sin(i) * u * 20, 2, 2, '#fff6cf'); } else { R(g, x - 1, y - 30 + (u < 0.1 ? 6 : 0), 3, 10, '#e8c4a0'); R(g, x - 5, y - 38 + (u < 0.1 ? 6 : 0), 11, 8, INK); R(g, x - 4, y - 37 + (u < 0.1 ? 6 : 0), 9, 6, n ? '#ff5a5a' : '#ffd34d'); } break;
      case 27: if (n) { R(g, x - 1, y - 34, 3, 6, '#ff5a5a'); R(g, x - 1, y - 26, 3, 2, '#ff5a5a'); } else for (i = 0; i < 3; i++) { g.fillStyle = '#c8b890'; PA.FX.pring(g, Math.round(x), Math.round(y), 6 + Math.floor(u * 26) + i * 7); } break;
      case 28: for (i = 0; i < 5; i++) R(g, x + Math.cos(i * 1.3 + u * 6) * 12, y + Math.sin(i * 1.3 + u * 6) * 9, 3, 2, '#7dbf72'); break;
    } void t;
  }
  function heart(g, x, y) { x = Math.round(x); y = Math.round(y); R(g, x - 2, y - 1, 2, 2, '#ff5a8a'); R(g, x + 1, y - 1, 2, 2, '#ff5a8a'); R(g, x - 2, y, 5, 2, '#ff5a8a'); R(g, x - 1, y + 2, 3, 1, '#ff5a8a'); R(g, x, y + 3, 1, 1, '#ff5a8a'); }
  var LEN = { 1: 0.7, 2: 1.4, 3: 1.6, 4: 0.6, 5: 1, 6: 1.8, 10: 1, 11: 1.3, 12: 1.2, 13: 1.2, 16: 0.8, 17: 0.9, 18: 2.8, 20: 1.2, 21: 1.2, 23: 0.6, 26: 0.9, 27: 0.8, 28: 1.2 };
  function add(e, t) { if (LEN[e[1]]) { FXL.push({ k: e[1], x: e[2], y: e[3], id: e[4], n: e[5], t: t, len: LEN[e[1]] }); if (FXL.length > 24) FXL.shift(); } if (e[1] === 8) st().breathAt = t; if (e[1] === 24) st().words.push({ x: e[2], y: e[3], s: ['嗯。', '請。', '押。', '等。', '不。', '看。', '收。'][e[5] % 7], until: t + 1.8 }); }

  // ================================================================== 高解析度那一層
  function overlay(og, k, cam, w, h, t) {
    var S = st(), B = PA.CasinoCrowd.bubble, px = Math.max(11, Math.round(k * (few() ? 3.5 : 3.8))), i, q, me = PA.Casino.state.me, vw = w / k, vh = h / k; for (i = S.words.length - 1; i >= 0; i--) { q = S.words[i]; if (t > q.until) { S.words.splice(i, 1); continue; } if (on(q.x, q.y, cam, vw, vh, 20)) B(og, (q.x - cam.x) * k, (q.y - 16 - cam.y) * k, px, '', q.s, 0, w, false); }
    q = api.shout; if (q && on(q.x, q.y, cam, vw, vh, 30)) B(og, (q.x - cam.x) * k, (q.y - cam.y) * k, px, '', q.s, 0, w, false); if (me && S.w.q) for (i = 0; i < S.w.q.length; i++) { q = S.w.q[i]; if (Math.hypot(q[1] - me.x, q[2] - me.y) < 18) { B(og, (q[1] - cam.x) * k, (q[2] - 12 - cam.y) * k, px, '', PA.NookLines.PHRASE[q[3]], 0, w, false); break; } }
  }

  // ---- 穿著制服、換了衣服的人：用客人那一套圖來畫 ----
  function look(id) { var n = st().looks[id], o; if (!n) return null; if (n === 1) return 'guard'; o = N.RULES.outfits[n - 2]; return o ? o.look : null; }
  // 不在位子上的人：經理走開了、冠軍上場了
  function absent(q, t) { var v = st().w.v; if (q.name === '經理') return N.away(t) > 0; if (q.name === '擂台冠軍') return !!(v && v[8]); if (q.name === '監控員') return false; return false; }
  function reset() { FXL.length = 0; api.shout = null; }
  api = PA.NookScene = { ground: ground, over: over, overlay: overlay, door: door, add: add, look: look, absent: absent, reset: reset, shout: null, debug: function () { return { fx: FXL.length }; } };
})();
