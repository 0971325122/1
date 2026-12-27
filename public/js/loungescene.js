/*
 * PIXEL ARENA - 休閒樓層會動的場景（V0.59，PA.LoungeScene）
 *
 * 不會動的在 loungeart.js（算在底圖裡）；這裡只畫看得到的，一格一格換，不做淡入淡出。casino.js 每一幀叫：
 *   ground(g, cam, vw, vh, t, ents, drawOne)  人的下面：噴水池、大盤子剩多少、舞池的燈、銀幕、牌桌上的牌、水面、機台
 *   over(g, cam, vw, vh, t, ents, drawOne)    人的上面：盤子、小丑帽、紙皇冠、蒜味、蒸氣、電梯裡的鏡子、一次性的特效
 *   overlay(og, k, cam, w, h, t)              高解析度那一層：頭上冒出來的話
 *   door(g, d, b, k, now)                     電梯門
 *   add(事件)                                 server/lounge.js 的 Lw、Lq、Lb
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, L = PA.LOUNGE, T = 16, INK = '#0e0b12', TAU = Math.PI * 2, H = L.hash, fx = [], says = [], P = null, who = {}, screen = null, ART = null;
  function R(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function pt(f, x, y) { var F = C.floors[f]; return [(F.at[0] + x) * T, (F.at[1] + y) * T]; }
  function few() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function on(x, y, cam, vw, vh, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + vw + m && y < cam.y + vh + m; }
  function ring(g, x, y, r) { PA.FX.pring(g, Math.round(x), Math.round(y), Math.max(1, Math.round(r))); }
  function disc(g, x, y, r, c) { g.fillStyle = c; PA.FX.pdisc(g, Math.round(x), Math.round(y), Math.round(r)); }
  function props() { if (P) return P; P = {}; C.props.forEach(function (o) { if (o.f === 4 || o.f === 5 || o.t === 'docklamp' || o.t === 'rowboat') (P[o.t] = P[o.t] || []).push(o); }); return P; }
  function art() { return ART || (ART = PA.CasinoArt.lounge()); }
  function LU() { return PA.Lounge.state; }
  function chr(id) { var r = PA.Net.roster[id]; return r ? PA.CHARACTERS.at(r.ch).id : ''; }
  var NEON = ['#ff5fd0', '#4fe0ff', '#ffd34d', '#7dff9a', '#a98aff'], SUIT = ['#d8323f', '#2fae72', '#3f78e0', '#e8b03a'];

  // ================================================================== 小張的牌（9×12），桌上和手上都用這個
  function mini(g, f, x, y, color) { x = Math.round(x); y = Math.round(y); var c = f < 0 ? '#3a2148' : f >= 54 ? '#2a1a38' : f >= 52 ? '#1a1822' : SUIT[Math.floor(f / 13)], v = f % 13; R(g, x, y, 9, 12, INK); R(g, x + 1, y + 1, 7, 10, '#fff6ea'); R(g, x + 2, y + 2, 5, 8, c); if (f < 0) { R(g, x + 4, y + 4, 1, 4, '#ff8fd2'); return; } if (f >= 52) { SUIT.forEach(function (s, i) { R(g, x + 2 + (i & 1) * 3, y + 3 + (i >> 1) * 3, 2, 2, s); }); if (color >= 0) R(g, x + 1, y + 10, 7, 1, SUIT[color]); return; } if (v < 10) R(g, x + 4, y + 4, 1 + (v & 1), 4, '#ffffff'); else if (v === 10) ring(g, x + 4, y + 6, 2); else if (v === 11) { R(g, x + 3, y + 4, 3, 1, '#ffffff'); R(g, x + 3, y + 7, 3, 1, '#ffffff'); } else { R(g, x + 3, y + 4, 2, 3, '#ffffff'); R(g, x + 4, y + 6, 2, 3, '#ffffff'); } }

  // ================================================================== 水面：一條一條慢慢移的亮線
  function ripples(g, f, x0, y0, x1, y1, cam, vw, vh, t, cols, n) { var a = pt(f, x0, y0), b = pt(f, x1, y1), i, x, y, w; if (a[0] > cam.x + vw || a[1] > cam.y + vh || b[0] < cam.x || b[1] < cam.y) return; for (i = 0; i < n; i++) { x = a[0] + H(i, 3) * (b[0] - a[0] - 26) + Math.round(Math.sin(t * 0.5 + i) * 5); y = a[1] + 3 + H(i, 4) * (b[1] - a[1] - 6); if (!on(x, y, cam, vw, vh, 20) || H(i, Math.floor(t * 0.8 + i * 0.37)) < 0.35) continue; w = 6 + Math.floor(H(i, 5) * 14); g.globalAlpha = 0.5; R(g, x, y, w, 1, cols[i & 1]); if (i % 3 === 0) R(g, x + 3, y + 2, w - 5, 1, cols[1]); } g.globalAlpha = 1; }

  function ground(g, cam, vw, vh, t, ents) {
    var S = LU(), w = S.w, Q = props(), f = Math.floor(t * 8), i, j, o, x, y, a, k, lite = few(), fl = PA.Casino.state.floor, l;
    if (fl === C.CAB) { cabin(g, t); return; }
    if (fl === 4) {
      // 噴水池：一圈一圈往外的水花
      o = Q.fount3[0]; if (on(o.x, o.y, cam, vw, vh, 90)) { for (i = 0; i < 14; i++) { a = i / 14 * TAU; k = (t * 0.9 + i * 0.29) % 1; x = o.x + Math.cos(a) * (8 + k * 44); y = o.y + Math.sin(a) * (8 + k * 44) - Math.sin(k * Math.PI) * 14; R(g, x, y, 2, 2, k < 0.6 ? '#ffffff' : '#bfe9f6'); } for (i = 0; i < 4; i++) { k = (t * 0.6 + i * 0.25) % 1; g.fillStyle = '#d8f2fa'; g.globalAlpha = 0.5; ring(g, o.x, o.y, 26 + k * 34); g.globalAlpha = 1; } }
      // 八個大盤子：剩多少就蓋掉多少；熱的會冒煙
      l = Q.dish; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 50)) continue; k = w.d ? w.d[o.n] / L.RULES.buffet.stock : 1; x = Math.round(o.x - o.w / 2) + 8; y = Math.round(o.y - o.h / 2) + 3; if (k < 1) { a = Math.round((o.w - 16) * (1 - k)); R(g, x + o.w - 16 - a, y, a, o.h - 10, '#a5afbb'); R(g, x + o.w - 16 - a, y, a, 2, '#7b8592'); for (j = 0; j < 3 && a > 14; j++) R(g, x + o.w - 20 - H(j, i) * (a - 6), y + 4 + j * 4, 2, 1, '#7b8592'); } if (o.n < 3 && k > 0 && !lite) for (j = 0; j < 3; j++) { a = (t * 0.5 + j * 0.33 + i * 0.2) % 1; if (a > 0.8) continue; g.globalAlpha = 0.34; R(g, o.x - 16 + j * 15 + Math.sin(t * 2 + j) * 3, y - a * 20, 3, 3, '#ffffff'); g.globalAlpha = 1; } }
      l = Q.range; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, o.w / 2)) continue; for (j = 0; j < 5; j++) { a = o.x - o.w / 2 + 12 + j * o.w / 5; if (H(j + i * 7, f >> 1) > 0.5) { R(g, a, o.y - 9 - (H(j, f) * 5), 3, 4, '#ffb648'); R(g, a + 1, o.y - 8, 1, 2, '#fff8e0'); } } }
      tables(g, cam, vw, vh, t, w, Q);
      arcade(g, cam, vw, vh, t, w, Q, f, lite); club(g, cam, vw, vh, t, w, Q, lite); film(g, cam, vw, vh, Q);
      // 撞球桌：沒人打的時候球擺好
      l = Q.billiard; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 70)) continue; if (w.q && w.q.indexOf(o.n) >= 0) for (j = 0; j < 5; j++) { a = Math.floor(t / 5) + j * 3 + i * 17; ballAt(g, o, 14 + H(a, 1) * 80, 10 + H(a, 2) * 36, j); } else { ballAt(g, o, 30, 30, 0); [[0, 0], [1, -1], [1, 1], [2, -2], [2, 0], [2, 2], [3, 0]].forEach(function (p, n) { ballAt(g, o, 74 + p[0] * 5, 30 + p[1] * 3, n + 1); }); } }
    } else if (fl === 5) {
      ripples(g, 5, 5, 44, 25, 55, cam, vw, vh, t, ['#d8f6ee', '#7cc4c4'], lite ? 20 : 46); terrace(g, cam, vw, vh, t); o = Q.fire4[0]; if (on(o.x, o.y, cam, vw, vh, 60)) for (j = 0; j < 8; j++) { k = 3 + Math.floor(H(j, f) * 7); R(g, o.x - 17 + j * 4, o.y - 2 - k, 3, k, j % 3 ? '#ffb648' : '#ff6a1c'); }
      o = Q.hotstone[0]; if (on(o.x, o.y, cam, vw, vh, 40)) for (j = 0; j < 4; j++) if (H(j, f >> 2) > 0.5) R(g, o.x - 8 + j * 5, o.y - 6 + (j & 1) * 6, 3, 2, '#ffb07a'); o = Q.floorclock[0]; if (on(o.x, o.y, cam, vw, vh, 30)) R(g, o.x - 2 + [-2, -1, 1, 2, 1, -1][Math.floor(t * 3) % 6], o.y + 1, 3, 4, '#f6d983');
    } else if (fl === 2) ripples(g, 2, 52, 7, 80, 18, cam, vw, vh, t, ['#e0f6ff', '#9adcf0'], lite ? 30 : 80);
    else if (fl === 3) { ripples(g, 3, 20, 52, 75, 67, cam, vw, vh, t, ['#2f5a70', '#1f3f52'], lite ? 26 : 70); a = pt(3, 0, 0); k = (t * 7) % 1400; x = a[0] + 20 * T + k; y = a[1] + 62 * T; if (k < 860 && on(x, y, cam, vw, vh, 60)) { g.globalAlpha = 0.55; for (j = 0; j < 14; j++) disc(g, x - j * 7, y + Math.sin(t * 1.3 + j * 0.5) * 5, 5 - j * 0.3, '#040810'); g.globalAlpha = 1; } }      // 很長的東西
    // 泡在水裡的人：身邊的水紋
    for (i = 0; w.z && i < w.z.length; i++) if (w.z[i][1] === 2 && (o = PA.Lounge.ent(w.z[i][0])) && on(o.x, o.y, cam, vw, vh, 30)) for (j = 0; j < 2; j++) { k = (t * 0.7 + j * 0.5) % 1; g.fillStyle = '#ffffff'; g.globalAlpha = 0.6; ring(g, o.x, o.y + 3, 9 + k * 12); g.globalAlpha = 1; } void ents;
  }
  function ballAt(g, o, x, y, n) { x = Math.round(o.x - o.w / 2 + 2 + x); y = Math.round(o.y - o.h / 2 + y); var c = ['#ffffff', '#f2c94c', '#3d6fb8', '#d64a4e', '#6a4aa0', '#e8853a', '#2f8a4c', '#7a2a30'][n % 8]; R(g, x - 1, y, 5, 4, INK); R(g, x, y, 3, 3, c); R(g, x, y, 1, 1, '#ffffff'); }

  // 桌遊室：桌上最上面那張牌、抽牌堆、每個人面前的牌背
  function tables(g, cam, vw, vh, t, w, Q) { var l = w.n || [], i, j, q, o, a; for (i = 0; i < l.length; i++) { q = l[i]; o = Q.nuot[q[0]]; if (!on(o.x, o.y, cam, vw, vh, 40)) continue; if (q[2] === 0) { for (j = 0; j < 4; j++) mini(g, j * 13 + 7, o.x - 16 + j * 8, o.y - 6 + (j & 1) * 2); continue; } for (j = 0; j < 3; j++) mini(g, -1, o.x - 14, o.y - 4 - j); mini(g, q[3], o.x + 2, o.y - 6, q[4]); if (q[2] === 1) { g.fillStyle = SUIT[q[4]]; ring(g, o.x, o.y, 23); } for (j = 0; j < q[1]; j++) { a = Math.PI / 2 + j * TAU / 8; mini(g, -1, o.x + Math.cos(a) * 17 - 4, o.y + Math.sin(a) * 17 - 6); } if (q[5]) { g.globalAlpha = 0.45; disc(g, o.x, o.y, 26, '#05030a'); g.globalAlpha = 1; } } }
  function arcade(g, cam, vw, vh, t, w, Q, f, lite) {
    var l = Q.claw, i, j, o, k; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 30)) continue; k = Math.round(Math.sin(t * 1.1 + i * 2) * 7); R(g, o.x - 11, o.y - 25, 22, 7, '#12203a'); R(g, o.x + k, o.y - 25, 1, 5, '#d3dae2'); R(g, o.x + k - 3, o.y - 20, 7, 1, '#d3dae2'); for (j = 0; j < 4; j++) if ((f + j) % 4 < 2) R(g, o.x - 13 + j * 8, o.y - 28, 3, 1, NEON[(i + j) % 5]); }
    l = Q.mole; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 30)) continue; for (j = 0; j < 6; j++) if (H(j + i * 9, Math.floor(t * 0.9 + j * 0.3)) > 0.78) { var a = o.x - o.w / 2 + 8 + (j % 3) * 13, b = o.y - o.h / 2 + 5 + (j > 2 ? 14 : 0); disc(g, a, b - 1, 4, '#8a5a3a'); R(g, a - 2, b - 2, 1, 1, INK); R(g, a + 2, b - 2, 1, 1, INK); R(g, a, b, 2, 1, '#ff9ac8'); } }
    l = Q.arcab; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 30)) continue; for (j = 0; j < 5; j++) R(g, o.x - 9 + H(j, Math.floor(t * 3) + i) * 16, o.y - 6 + H(j + 5, Math.floor(t * 2) + i) * 7, 2, 1, NEON[(i + j) % 5]); }
    l = Q.punch; for (i = 0; i < l.length; i++) { o = l[i]; if (!on(o.x, o.y, cam, vw, vh, 40)) continue; digits(g, String((w.b || [0, 0, 0])[i] || 0), o.x - 8, o.y - 18, '#ffd34d'); }
    if (!lite) { k = pt(4, 85, 1); for (i = 0; i < 5; i++) { var x = k[0] + 60 + H(i, 1) * 560 + Math.sin(t * 0.4 + i) * 40, y = k[1] + 40 + H(i, 2) * 240 + Math.cos(t * 0.5 + i * 2) * 30; if (!on(x, y, cam, vw, vh, 30)) continue; g.globalAlpha = 0.16; disc(g, x, y, 26, NEON[(i + (f >> 3)) % 5]); g.globalAlpha = 1; } }
  }
  var D5 = [[7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1], [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 2, 2], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7]];
  function digits(g, s, x, y, c) { for (var i = 0; i < s.length; i++) { var q = D5[+s[i]]; if (!q) continue; for (var r = 0; r < 5; r++) for (var b = 0; b < 3; b++) if (q[r] & (4 >> b)) R(g, x + i * 4 + b, y + r, 1, 1, c); } }

  // 舞廳：地板跟著拍子一塊一塊亮，燈球灑下來的光點
  function club(g, cam, vw, vh, t, w, Q, lite) {
    var o = Q.dancefloor[0], s, b, i, j, x, y, hot = 1 + (w.v || 0) * 0.25; if (!on(o.x, o.y, cam, vw, vh, 330)) return; s = L.song(PA.Casino.state.ct); b = Math.floor(s.u * 2.1); x = Math.round(o.x - o.w / 2); y = Math.round(o.y - o.h / 2);
    for (j = 0; j < 8; j++) for (i = 0; i < 12; i++) { if (H(i * 7 + j * 31, b) > 0.2 * hot) continue; g.globalAlpha = 0.62; R(g, x + i * 24 + 2, y + j * 22 + 2, 20, 18, NEON[(i + j + b) % 5]); g.globalAlpha = 1; }
    for (i = 0; i < (lite ? 16 : 44); i++) { var a = H(i, 2) * TAU + t * (0.3 + s.n * 0.08), r = 30 + H(i, 3) * 230, px = o.x + Math.cos(a) * r, py = o.y + Math.sin(a) * r * 0.62; if (on(px, py, cam, vw, vh, 4)) R(g, px, py, 3, 2, i % 3 ? '#ffffff' : NEON[i % 5]); }
    Q.speaker.forEach(function (q) { if (on(q.x, q.y, cam, vw, vh, 30) && b & 1) { g.fillStyle = '#a98aff'; ring(g, q.x, q.y + 6, 11); } });
  }
  // 放映室：銀幕上真的在演
  function film(g, cam, vw, vh, Q) { var o = Q.screen[0], x = Math.round(o.x - 120), y = Math.round(o.y - 56), q; if (!on(o.x, o.y, cam, vw, vh, 170)) return; q = L.film(PA.Casino.state.ct); if (!screen) { screen = document.createElement('canvas'); screen.width = 240; screen.height = 140; } var k = Math.floor(q.u * 9); if (screen.k !== k + q.k * 1000) { screen.k = k + q.k * 1000; PA.LoungePaper.reel(screen.getContext('2d'), q.n, q.u); } R(g, x - 26, y - 5, 292, 69, INK); R(g, x - 24, y - 3, 288, 65, '#3a0f18'); for (var i = 0; i < 22; i += 4) { R(g, x - 23 + i, y - 3, 2, 65, '#8f1c2b'); R(g, x + 241 + i, y - 3, 2, 65, '#8f1c2b'); } g.drawImage(screen, 0, 34, 240, 60, x, y, 240, 60); R(g, x - 26, y - 6, 292, 2, '#d8ad4b'); g.globalAlpha = 0.09 + H(3, k) * 0.05; R(g, x - 10, y + 66, 260, 190, '#cfe0ff'); g.globalAlpha = 1; }
  // 小露台外面：外場的招牌
  function terrace(g, cam, vw, vh, t) { var a = pt(5, 43.2, 46.6), N = PA.Casino.neon, i, x; if (!on(a[0] + 100, a[1] + 40, cam, vw, vh, 180) || !N) return; var c1 = N('CASINO', 5, '#ffb23e', '#fff3c8'), c2 = N('BAR', 4, '#4fd8ff', '#e8fbff'); g.globalAlpha = H(Math.floor(t * 9), 1) > 0.95 ? 0.35 : 1; g.drawImage(c1, a[0], a[1] + 8); g.globalAlpha = H(Math.floor(t * 9), 2) > 0.97 ? 0.35 : 1; g.drawImage(c2, a[0] + 166, a[1] + 54); g.globalAlpha = 1; for (i = 0; i < 6; i++) { x = (t * (14 + i * 5) + i * 71) % 250; R(g, a[0] - 12 + x, a[1] + 98 + (i & 1) * 6, 3, 2, i & 1 ? '#ff6a5a' : '#ffe9a0'); } }

  // ================================================================== 電梯
  // 站在裡面的陌生人：這一趟有誰，大家看到的一樣
  var FOLK = ['tux', 'red', 'tweed', 'pearl', 'coatB', 'midnight', 'bald', 'violet', 'waiter', 'tophat', 'smoke'], STAND = [[36, 22, 4], [12, 78, 6], [36, 62, 4]];
  function strangers(LC) { var n = LC ? LC.trip : 0, m = Math.floor(H(n, 11) * 3), o = [], i; for (i = 0; i < m; i++) o.push({ look: FOLK[Math.floor(H(n, i + 21) * FOLK.length)], at: STAND[i], none: H(n, i + 41) > 0.7 }); return o; }
  function man(g, id, look, act, dir, x, y, t) { if (PA.CasinoCrowd.man) PA.CasinoCrowd.man(g, who[id] || (who[id] = {}), look, PA.CasinoFolk.at(act, Math.floor(t / 1.1)), dir, 'cab', x, y); }
  function cabin(g, t) {
    var l = C.links.filter(function (q) { return q.pub && q.f === C.CAB; })[0].box, LC = PA.Lounge.cab(), go = LC && LC.mode === 3, i, y; if (go) { for (i = 0; i < 6; i++) { y = ((t * (LC.up ? 150 : -150) + i * 60) % 360 + 360) % 360 - 120; R(g, l.x - 22, l.y - 40 + y, 6, 14, '#3a2c18'); R(g, l.x - 21, l.y - 38 + y, 4, 10, '#ffd98a'); R(g, l.x + l.w + 17, l.y - 40 + y, 6, 14, '#3a2c18'); R(g, l.x + l.w + 18, l.y - 38 + y, 4, 10, '#ffd98a'); } }
    // 門（西邊，關著）、樓層的數字、按鈕
    R(g, l.x - 9, l.y + 15, 8, 66, INK); R(g, l.x - 8, l.y + 16, 6, 31, '#8d6a2c'); R(g, l.x - 8, l.y + 49, 6, 31, '#8d6a2c'); R(g, l.x - 8, l.y + 16, 1, 31, '#f6d983'); R(g, l.x - 8, l.y + 49, 1, 31, '#f6d983'); R(g, l.x + l.w + 1, l.y + 30, 9, 30, INK); R(g, l.x + l.w + 2, l.y + 31, 7, 28, '#ac7f31'); [5, 4, 0].forEach(function (f, n) { var lit = LC && (LC.to === f || LC.calls & (1 << f)); R(g, l.x + l.w + 4, l.y + 34 + n * 8, 4, 4, lit ? '#fff3c0' : '#5c4220'); });
  }
  function mirror(g, l, t, ents, drawOne, LC, area) {
    var x = Math.round(l.x), y = Math.round(l.y), h = 40, i, e, q; R(g, x - 1, y - h - 5, l.w + 2, h + 5, INK); R(g, x, y - h - 4, l.w, h + 3, '#d8ad4b'); R(g, x + 1, y - h - 3, l.w - 2, 1, '#f6d983'); R(g, x + 3, y - h - 1, l.w - 6, h - 2, '#4a5a68'); g.save(); g.beginPath(); g.rect(x + 3, y - h - 1, l.w - 6, h - 2); g.clip(); R(g, x + 3, y - h - 1, l.w - 6, 8, '#5f7080'); for (i = 0; i < 5; i++) R(g, x + 3 + i * 10, y - 14, 9, 11, i & 1 ? '#5f3a24' : '#6d4526');
    g.translate(0, y); g.scale(1, -0.42); g.translate(0, -y); q = strangers(LC); if (LC && riding(LC)) q.forEach(function (s, n) { if (!s.none) man(g, 'm' + n, s.look, 'stand', (8 - s.at[2]) % 8, l.x + s.at[0], l.y + s.at[1], t + n); }); for (i = 0; ents && i < ents.length; i++) { e = ents[i]; if (!e.alive || !C.linkAt(e.x, e.y) || C.linkAt(e.x, e.y).box !== l || L.NOMIRROR[chr(e.id)]) continue; drawOne(e); } g.restore();
    g.globalAlpha = 0.24; for (i = 0; i < 14; i++) { R(g, x + 8 + i, y - 8 - i * 2, 3, 2, '#ffffff'); R(g, x + 22 + i, y - 8 - i * 2, 1, 2, '#ffffff'); } g.globalAlpha = 1; R(g, x + 3, y - h - 1, l.w - 6, 1, '#cfe0ff'); void area;
    if (LC) { R(g, x + l.w / 2 - 8, y - h - 14, 16, 10, INK); digits(g, { 0: '1', 4: '3', 5: '4' }[LC.mode === 3 ? (LC.left < LC.span * 0.4 ? LC.to : LC.at) : LC.at] || '1', x + l.w / 2 - 5, y - h - 12, '#ff8a4a'); if (LC.mode === 3) { var u = Math.floor(t * 3) % 2; g.fillStyle = '#ff8a4a'; for (i = 0; i < 3; i++) g.fillRect(x + l.w / 2 + 3 - (LC.up ? i : 2 - i), y - h - 11 + i * 2 - (LC.up ? u : -u), 1 + (LC.up ? i : 2 - i) * 2, 1); } }
  }
  function riding(LC) { return LC.mode === 3 || (LC.mode === 1 && LC.span - LC.left < 1.6); }
  function door(g, d, b, k) {
    if (d.kind !== 'lift') return false; var LC = PA.Lounge.cab(), L2 = b.h, len = Math.max(3, Math.round(L2 / 2 * (1 - k * 0.9))), here = LC && LC.at === d.f && LC.mode !== 3, i; for (i = 0; i < 2; i++) { var y = b.y + (i ? L2 - len : 0); R(g, b.x - 3, y, 14, len, INK); R(g, b.x - 2, y + 1, 12, len - 2, '#8d6a2c'); R(g, b.x - 2, y + 1, 3, len - 2, '#d8ad4b'); R(g, b.x + 3, y + 4, 1, len - 8, '#5c4220'); R(g, b.x + 6, y + 4, 1, len - 8, '#5c4220'); }
    R(g, b.x - 5, b.y - 13, 18, 11, INK); if (LC) { digits(g, { 0: '1', 4: '3', 5: '4' }[LC.at], b.x - 2, b.y - 10, here ? '#7dff9a' : '#ff8a4a'); if (LC.mode === 3 || !here) R(g, b.x + 5, b.y - 9 + (Math.floor(performance.now() / 300) & 1) * 2, 3, 2, '#ff8a4a'); } else R(g, b.x - 1, b.y - 8, 10, 1, '#5c4220'); return true;
  }

  // ================================================================== 人的上面
  function over(g, cam, vw, vh, t, ents, drawOne) {
    var S = LU(), w = S.w, i, j, e, q, x, y, a, k, l, LC = PA.Lounge.cab(), fl = PA.Casino.state.floor, F = art().FOOD;
    if (fl === C.CAB || fl === 0 || fl === 4 || fl === 5) C.links.forEach(function (n) { if (!n.pub || n.f !== fl || !on(n.box.x, n.box.y, cam, vw, vh, 130)) return; if (LC && LC.at === fl || fl === C.CAB) { if (LC && riding(LC)) strangers(LC).forEach(function (s, m) { man(g, 's' + m, s.look, 'stand', s.at[2], n.box.x + s.at[0], n.box.y + s.at[1], t + m * 0.4); }); mirror(g, n.box, t, ents, drawOne, LC, n.area); } });
    // 端著的盤子：在手邊，一樣一樣疊起來；巫女的盤子疊得特別高
    for (i = 0; w.p && i < w.p.length; i++) { q = w.p[i]; e = PA.Lounge.ent(q[0]); if (!e || !e.alive || !on(e.x, e.y, cam, vw, vh, 30)) continue; k = chr(q[0]) === 'miko' ? 3 : 1; x = Math.round(e.x + Math.cos(e.aim) * 11 - Math.sin(e.aim) * 5); y = Math.round(e.y + Math.sin(e.aim) * 9 + Math.cos(e.aim) * 5); disc(g, x, y + 1, 7, INK); disc(g, x, y, 6, '#f4f0e6'); g.fillStyle = '#c8bfae'; ring(g, x, y, 5); for (j = 0; j < q[1].length * k; j++) { a = F[q[1][Math.floor(j / k)]]; var c = a[2]; g.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; R(g, x - 3 + (j % 3) * 2, y - 2 - j * (k > 1 ? 1.4 : 1), 4, 3, g.fillStyle); g.fillStyle = 'rgb(' + a[3][0] + ',' + a[3][1] + ',' + a[3][2] + ')'; g.fillRect(x - 3 + (j % 3) * 2, Math.round(y - 2 - j * (k > 1 ? 1.4 : 1)), 2, 1); } if (q[2] && Math.floor(t * 4 + i) & 1) R(g, x + 5, y - 4, 1, 6, '#d3dae2'); }
    // 蒜味：綠色的味道往上飄；發光的特餐
    for (i = 0; w.x && i < w.x.length; i++) { e = PA.Lounge.ent(w.x[i][0]); if (!e || !e.alive || !on(e.x, e.y, cam, vw, vh, 40)) continue; if (w.x[i][1]) { g.globalAlpha = 0.18; disc(g, e.x, e.y, 22 + (Math.floor(t * 5) % 3) * 2, '#fff3a0'); g.globalAlpha = 1; for (j = 0; j < 6; j++) { a = j / 6 * TAU + t; R(g, e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 15, 2, 2, '#fff3a0'); } } else for (j = 0; j < 5; j++) { k = (t * 0.6 + j * 0.2) % 1; g.globalAlpha = 0.7 - k * 0.5; R(g, e.x - 14 + j * 7 + Math.sin(t * 3 + j) * 3, e.y - 6 - k * 18, 3, 2, '#a8d05a'); g.globalAlpha = 1; } }
    for (i = 0; w.h && i < w.h.length; i++) { e = PA.Lounge.ent(w.h[i]); if (e && e.alive && on(e.x, e.y, cam, vw, vh, 30)) hat(g, Math.round(e.x), Math.round(e.y), t); } for (i = 0; w.c && i < w.c.length; i++) { e = PA.Lounge.ent(w.c[i]); if (e && e.alive && on(e.x, e.y, cam, vw, vh, 30)) crown(g, Math.round(e.x), Math.round(e.y)); }
    // 睡著的人
    for (i = 0; w.z && i < w.z.length; i++) if (w.z[i][1] === 1 && (e = PA.Lounge.ent(w.z[i][0])) && fl === 5 && on(e.x, e.y, cam, vw, vh, 30) && (C.areaAt(e.x, e.y) || { id: '' }).id.indexOf('suite') === 0) for (j = 0; j < 3; j++) { k = (t * 0.5 + j / 3) % 1; x = e.x + 6 + k * 10; y = e.y - 12 - k * 16; R(g, x, y, 4, 1, '#ffffff'); R(g, x + 2, y + 1, 1, 1, '#ffffff'); R(g, x + 1, y + 2, 1, 1, '#ffffff'); R(g, x, y + 3, 4, 1, '#ffffff'); }
    steam(g, cam, vw, vh, t, w, fl); PA.LoungePlay.world(g, cam, vw, vh, t);
    for (i = fx.length - 1; i >= 0; i--) if (t - fx[i].t > fx[i].d || t < fx[i].t - 1) fx.splice(i, 1); else if (on(fx[i].x, fx[i].y, cam, vw, vh, 60)) burst(g, fx[i], t - fx[i].t, F); void l;
  }
  // 小丑帽：三個角、三顆鈴鐺，走路會晃
  function hat(g, x, y, t) { var s = Math.round(Math.sin(t * 6)); y -= 6; R(g, x - 7, y - 1, 15, 4, INK); R(g, x - 6, y, 13, 2, '#ffffff'); [[-1, '#e84fb8', -9, -7], [0, '#ffd34d', 0, -12], [1, '#4fd8ff', 9, -7]].forEach(function (q) { var a = x + q[0] * 4, i, n = 9; for (i = 0; i < n; i++) { var u = i / n, px = a + (x + q[2] + s * q[0] - a) * u, py = y - 1 + q[3] * u, w = Math.round(6 * (1 - u)) + 2; R(g, px - w / 2 - 1, py, w + 2, 1, INK); R(g, px - w / 2, py, w, 1, q[1]); } R(g, x + q[2] + s * q[0] - 2, y + q[3] - 2, 4, 4, INK); R(g, x + q[2] + s * q[0] - 1, y + q[3] - 1, 2, 2, '#fff3a0'); }); }
  function crown(g, x, y) { y -= 7; R(g, x - 6, y - 4, 13, 7, INK); R(g, x - 5, y, 11, 2, '#ffd34d'); [-5, -1, 3].forEach(function (a) { R(g, x + a, y - 3, 3, 3, '#ffd34d'); R(g, x + a + 1, y - 4, 1, 1, '#fff3a0'); }); }
  function steam(g, cam, vw, vh, t, w, fl) { if (fl !== 5) return; var a = pt(5, 2, 42), b = pt(5, 29, 45), n = few() ? 12 : 30, i, x, y, k, hot = w.s > 0; for (i = 0; i < n; i++) { k = (t * 0.08 + H(i, 7)) % 1; x = a[0] + H(i, 8) * 400 + Math.sin(t * 0.3 + i) * 10; y = a[1] + 210 - k * 190; if (!on(x, y, cam, vw, vh, 30)) continue; g.globalAlpha = 0.12 * Math.sin(k * Math.PI); disc(g, x, y, 11 + (i % 3) * 5, '#ffffff'); } for (i = 0; i < (hot ? n * 2 : 5); i++) { k = (t * 0.12 + H(i, 17)) % 1; x = b[0] + H(i, 18) * 160; y = b[1] + 215 - k * 210; if (!on(x, y, cam, vw, vh, 30)) continue; g.globalAlpha = (hot ? 0.3 : 0.12) * Math.sin(k * Math.PI); disc(g, x, y, 12 + (i % 3) * 5, '#fff6ea'); } g.globalAlpha = 1; }

  // ================================================================== 一次性的特效（server/lounge.js 的 WORLD）
  var DUR = { 2: 2.4, 4: 1.6, 6: 1, 13: 1, 14: 1.6, 15: 1.4, 22: 1.6, 28: 1 };
  function add(e, t) { fx.push({ k: e[1], x: e[2], y: e[3], who: e[4], n: e[5], t: t, d: DUR[e[1]] || 0.8 }); if (fx.length > 40) fx.shift(); }
  function burst(g, q, u, F) {
    var i, a, k = u / q.d, x = q.x, y = q.y, c; function dots(n, col, r, up) { for (i = 0; i < n; i++) { a = H(i, 91) * TAU; var v = 0.4 + H(i, 92) * 0.6, s = Math.min(1, k * 1.6); R(g, x + Math.cos(a) * r * v * s, y + Math.sin(a) * r * v * s * 0.7 - (up || 0) * Math.sin(Math.min(1, k * 1.3) * Math.PI), 2, 2, typeof col === 'string' ? col : col[i % col.length]); } }
    function food(n) { var p = F[n] || F[0]; return [1, 2, 3].map(function (j) { return 'rgb(' + p[j][0] + ',' + p[j][1] + ',' + p[j][2] + ')'; }); }
    switch (q.k) {
      case 1: dots(5, food(q.n), 12, 6); break; case 2: c = food(q.n); for (i = 0; i < 12; i++) { a = H(i, 5) * TAU; R(g, x + Math.cos(a) * 14 * H(i, 6), y + 4 + Math.sin(a) * 8 * H(i, 7), 3, 2, c[i % 3]); } if (k < 0.3) dots(10, c, 22, 12); break;
      case 4: c = food(q.n); for (i = 0; i < 9; i++) { a = Math.min(1, Math.max(0, k * 1.8 - i * 0.07)); R(g, x - 6 + (i % 4) * 4, y - 2 + a * 14, 2, 2, c[i % 3]); } break;      // 巫妖：從肋骨間掉出來
      case 3: dots(3, '#ffffff', 7, 5); break; case 5: dots(7, ['#ff9ac8', '#ffffff'], 14, 9); break; case 6: dots(16, food(q.n), 20, 14); break; case 8: dots(q.n ? 14 : 5, ['#ffe98a', '#f0b429'], 16, 14); break; case 9: dots(8, ['#f6d0d6', '#ffffff', '#c8485a'], 13, 8); break;
      case 11: case 28: for (i = 0; i < 3; i++) { a = k - i * 0.15; if (a > 0) { g.fillStyle = '#ffffff'; ring(g, x, y, 4 + a * 20); } } dots(8, '#cfeaf6', 14, 10); break; case 13: for (i = 0; i < 8; i++) { a = i / 8 * TAU; mini(g, i % 2 ? -1 : i * 6, x + Math.cos(a) * 34 * Math.min(1, k * 2) - 4, y + Math.sin(a) * 30 * Math.min(1, k * 2) - 6); } break;
      case 14: dots(10 + q.n * 8, NEON, 34, 26); break; case 15: digits(g, String(q.n), x - 6, y - 26 - k * 12, q.n > 700 ? '#ffd34d' : '#ffffff'); if (k < 0.25) dots(12, ['#ffffff', '#ff6a5a'], 20, 0); break; case 16: dots(q.n ? 14 : 4, NEON, 16, 12); break; case 18: for (i = 0; i < 4; i++) R(g, x - 8 + i * 5, y - 6 - k * 16 - (i & 1) * 4, 2, 4, '#cfe0ff'); break; case 19: g.fillStyle = '#c8a0ff'; ring(g, x, y, 10 + k * 30); break;
      case 21: dots(4, '#cfeaf6', 8, 3); break; case 22: dots(10, ['#cfeaf6', '#a5b8c4'], 18, 20); break; case 25: dots(12, '#fff3a0', 20, 6); break; case 26: g.fillStyle = '#ffffff'; ring(g, x, y, 20 + k * 20); break; case 29: dots(9, ['#fff6da', '#ffb648'], 13, 10); break;
    }
  }
  function speak(e, t) { var s = PA.LoungeLines.speak(e[1] ? chr(e[1]) : '', e[4], e[5]); if (!s) return; says = says.filter(function (q) { return q.id !== e[1] || (!e[1] && Math.hypot(q.x - e[2], q.y - e[3]) > 8); }); says.push({ id: e[1], x: e[2], y: e[3], s: s, until: t + (s.length > 8 ? 3.2 : 2.2) }); if (says.length > 8) says.shift(); }
  function overlay(og, k, cam, w, h, t) { var i, q, e, B = PA.CasinoCrowd.bubble, px = Math.max(11, Math.round(k * 3.6)); if (PA.Pit && (PA.Pit.open === 'table' || PA.Pit.open === 'slot') || !B) return; for (i = says.length - 1; i >= 0; i--) { q = says[i]; if (t > q.until) { says.splice(i, 1); continue; } e = q.id ? PA.Lounge.ent(q.id) : null; if (e) { q.x = e.x; q.y = e.y; } if (!on(q.x, q.y, cam, w / k, h / k, 30)) continue; B(og, (q.x - cam.x) * k, (q.y - 24 - cam.y) * k, px, '', q.s, 0, w, false); } }
  function reset() { fx = []; says = []; }
  PA.LoungeScene = { ground: ground, over: over, overlay: overlay, door: door, add: add, speak: speak, mini: mini, digits: digits, reset: reset, says: function () { return says; }, NEON: NEON, SUIT: SUIT };
})();
