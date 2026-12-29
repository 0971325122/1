/*
 * PIXEL ARENA - 東京（V0.60）的畫面和聲音（PA.Tokyo）：三層的底圖、雨、霓虹、螢幕看板、塔下的城市、掉下去、末班電車
 *
 * 規則、事件和快照的格式在 server/tokyo.js 開頭；像素圖在 tokyoart.js。只有 PA.MAP.tokyo 有東西的時候有作用。
 *   sprites.js  mapLayer() → 不畫（base 自己畫，一次只算一層）
 *   render.js   draw()：最底下 base()；地圖之後 ground()（倒影、水漣漪、影子、行人、電車）；最上層 over()（天橋、雨、城市燈光、掉下去的人）；覆蓋層 hud()
 *   game.js     tk* 事件 → onEvent()；每一幀 update()；鏡頭 → MAP.clampView；resetWorld → reset()；掉下去的人不留屍體 → fell()
 *   net.js      快照的 tk → sync()（電車擋不擋人，移動預測要用）；軌道上走得慢 → slow()；在車上 → aboard()
 *   comms.js    小地圖只畫 floor() 這一層
 * 每一層第一次到的時候才算底圖；進場先算街道，之後閒著的時候算另外兩層。
 */
(function () {
  'use strict';
  var PA = window.PA, A = PA.TokyoArt, View = PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H }, TAU = Math.PI * 2, T = 16, FL = PA.CFG.FL;
  var store = {}, layers = [], cityC = null, errSeen = {}, S = null, bits = [], rain = [], folk = [], fallers = [], lastFloor = -1, idle = 0, jobs = null;
  function Net() { return PA.Net; }
  function K() { return PA.MAP && PA.MAP.tokyo ? PA.MAP.tokyo : null; }
  function fresh() { return { ph: 0, at: 0, arrive: 99, src: null, come: -99, go: -99, fl: 0, hop: -9, gust: -9, amb: 0, jing: 3, bell: 0, bellY: 0, car: 0, puff: {}, wind: 0, rideX: 0, tr: 0, warned: 0, shine: 0 }; }
  S = fresh();
  function canvas(P) { var c = document.createElement('canvas'), g, im; c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); c.ax = P.ax || 0; c.ay = P.ay || 0; c.color = P.color; return c; }
  function img(k, f) { return store[k] || (store[k] = canvas(f())); }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function rgba(q, a) { return 'rgba(' + q[0] + ',' + q[1] + ',' + q[2] + ',' + a + ')'; }
  function floor() { return S.fl; }
  function layer(f) { if (f === 3) f = 1; if (!layers[f]) { var P = A.paint(PA.MAP, f); layers[f] = { c: canvas(P), glow: P.glow, red: P.red, pud: P.pud, screens: P.screens }; } return layers[f]; }
  function city() { return cityC || (cityC = canvas(A.city(900, 900))); }
  function carImg(n, open) { return img('car' + n + open, function () { return A.car(K().train.cars[n], open); }); }

  // ------------------------------------------------------------------ 快照：電車的階段（移動預測要和伺服器一樣）
  function sync(tk, me) {
    var k = K(); if (!k || !tk) return; var t = performance.now() / 1000, old = S.ph; S.src = tk; S.ph = tk[0]; S.at = t + tk[1]; S.arrive = t + tk[2]; S.tr = me && me.tr ? t + me.tr : 0;
    if (S.ph !== S.set) { S.set = S.ph; k.setTrain(PA.MAP, S.ph); }
    if (S.ph !== old) { if (S.ph === 5) S.go = t; if (S.ph === 2 && old === 1) S.come = t; phase(S.ph, t); }
  }
  function slow() { var k = K(), p = Net().myPos && Net().myPos(); return k && S.ph <= 1 && p && k.onTrack(p.x, p.y) ? k.train.slow : 1; }
  function aboard(x, y) { var k = K(); return !!k && (k.floorAt(x, y) === 3 || S.ph >= 2 && k.onTrack(x, y)); }
  function snd(n, x, y, a, v, r) { if (PA.Audio) PA.Audio.play(n, x, y, a, v, r); }
  function phase(ph, t) {
    var k = K(), C = k.train, f = S.fl; if (f !== 1) return; var y = (C.y0 + 2) * T, p = Net().myPos(), x = Math.max(6 * T, Math.min(54 * T, p.x));
    if (ph === 1) { snd('tkchime', x, y, undefined, 0.9, 900); PA.HUD.toast('末班電車要進站了——離開軌道', '#ffd34d', 'kill'); }
    if (ph === 2) { snd('tkarrive', x, y, undefined, 1.1, 900); PA.FX.shake(5, 0.5); }
    if (ph === 3 || ph === 4) snd('tkdoor', x, y, ph === 3 ? 0 : 1, 0.9, 700);
    if (ph === 5) { snd('tkdepart', x, y, undefined, 1, 900); S.gust = t; }
  }

  // ------------------------------------------------------------------ 底圖
  function base(g, cam, vw, vh, now) {
    var k = K(), F, L, sx, sy, sw, sh, o; if (!k) return; F = k.floors[S.fl]; if (S.fl === 3) { ride(g, cam, vw, vh, now); return; }
    if (S.fl === 2) {                                        // 塔下的城市：動得比較慢，看起來很遠
      o = city(); sx = Math.round((cam.x - F.x) * 0.26) + 40; sy = Math.round((cam.y - F.y) * 0.26) + 40; g.drawImage(o, sx, sy, vw, vh, cam.x, cam.y, vw, vh);
      for (var i = 0; i < 70; i++) { var u = A.hash(i, 1), a = [0.34, 1.95, -0.62][i % 3], q = [[0.08, 0.16], [0.9, 0.02], [0.02, 0.98]][i % 3], d = ((u * 1500 + now * (i & 1 ? 26 : -22)) % 1500 + 1500) % 1500, x = q[0] * 900 + Math.cos(a) * d - Math.sin(a) * (i & 1 ? 2 : -2) - sx, y = q[1] * 900 + Math.sin(a) * d + Math.cos(a) * (i & 1 ? 2 : -2) - sy; if (x > 0 && y > 0 && x < vw && y < vh) { g.fillStyle = i & 1 ? '#fff2cf' : '#ff5a48'; g.fillRect(cam.x + Math.round(x), cam.y + Math.round(y), 2, 1); } }
      for (i = 0; i < 40; i++) if ((A.hash(i, 9) * 7 + now * 0.7) % 1 < 0.16) { x = A.hash(i, 3) * 900 - sx; y = A.hash(i, 4) * 900 - sy; if (x > 0 && y > 0 && x < vw && y < vh) { g.fillStyle = '#fff6dc'; g.fillRect(cam.x + Math.round(x), cam.y + Math.round(y), 1, 1); } }
    }
    L = layer(S.fl); sx = Math.max(0, cam.x - F.x); sy = Math.max(0, cam.y - F.y); sw = Math.min(L.c.width - sx, cam.x + vw - F.x - sx); sh = Math.min(L.c.height - sy, cam.y + vh - F.y - sy); if (sw > 0 && sh > 0) g.drawImage(L.c, sx, sy, sw, sh, F.x + sx, F.y + sy, sw, sh);
  }
  // 坐在開走的電車裡：車廂不動，外面的隧道燈往後飛
  function ride(g, cam, vw, vh, now) {
    var k = K(), C = k.train, y0 = C.y0 * T, i, x; g.fillStyle = '#0a0912'; g.fillRect(cam.x, cam.y, vw, vh);
    for (i = 0; i < 26; i++) { x = cam.x + vw - ((now * 620 + i * 97) % (vw + 160)); g.fillStyle = i % 5 ? '#1c1a28' : '#241f30'; g.fillRect(Math.round(x), y0 - 12 - (i * 13) % 60, 34 + i % 3 * 20, 2); g.fillRect(Math.round(x + 40), y0 + 74 + (i * 17) % 60, 40, 2); }
    for (i = 0; i < 4; i++) { x = cam.x + vw + 60 - ((now * 620 + i * 170) % (vw + 200)); g.fillStyle = '#ffd98a'; g.fillRect(Math.round(x), y0 - 9, 26, 3); g.fillRect(Math.round(x), y0 + 70, 26, 3); g.fillStyle = 'rgba(255,217,138,0.12)'; g.fillRect(Math.round(x) - 20, y0 - 18, 66, 22); g.fillRect(Math.round(x) - 20, y0 + 60, 66, 22); }
    var sway = Math.round(Math.sin(now * 5)); C.cars.forEach(function (c, n) { g.drawImage(carImg(n, 0), c.x0 * T + C.dx, y0 + sway); }); g.fillStyle = '#23262f'; g.fillRect(27 * T + C.dx, y0 + 14 + sway, 6 * T, 36);
  }

  // ------------------------------------------------------------------ 地面上會動的
  function ground(g, cam, vw, vh, now) {
    var k = K(), F, L, i, q, a, x, y, c, low = touchy(); if (!k) return; F = k.floors[S.fl]; if (S.fl === 3) return; L = layer(S.fl);
    function inV(X, Y, m) { return X > cam.x - m && Y > cam.y - m && X < cam.x + vw + m && Y < cam.y + vh + m; }
    if (S.fl === 0) {
      // 大螢幕：每一格廣告都不一樣，倒映在濕的地上
      L.screens.forEach(function (s) { if (!inV(s[0] + s[2] / 2, s[1] + s[3], 90)) return; var f = Math.floor(now * 6) % 96, I = img('sc' + s[4] + '_' + f, function () { return A.screen(s[2], s[3], s[4], f); }); g.drawImage(I, s[0], s[1]); c = I.color; for (i = 0; i < 13; i++) { a = 0.2 * (1 - i / 13); g.fillStyle = rgba(c, a * (0.7 + 0.3 * Math.sin(now * 3 + i))); x = s[0] + 5 + Math.round(Math.sin(now * 1.6 + i * 1.3) * 3); g.fillRect(x, s[1] + s[3] + 4 + i * 5, s[2] - 10 - (i % 3) * 8, 2); } });
      // 招牌閃爍：大部分亮著，偶爾接觸不良
      L.glow.forEach(function (s, n) { if (!inV(s[0], s[1], 60)) return; var bad = n % 5 === 2, off = bad && Math.sin(now * 17 + n) + Math.sin(now * 31.7 + n * 3) > 0.9, p = 0.5 + 0.5 * Math.sin(now * 2 + n); if (off) { g.fillStyle = 'rgba(9,9,18,0.62)'; g.fillRect(s[0], s[1], s[2], s[3]); } else { g.fillStyle = rgba(s[4], 0.05 + p * 0.09); g.fillRect(s[0] - 2, s[1] - 2, s[2] + 4, s[3] + 4); } });
      crowd(g, inV, now);
    }
    L.red.forEach(function (s, n) { x = s[0] + F.x; y = s[1] + F.y; if (!inV(x, y, 20)) return; a = Math.max(0, Math.sin(now * 2.6 + (n % 3) * 0.7)); if (a > 0.35) { g.fillStyle = '#ff4030'; g.fillRect(x - 1, y - 1, 3, 3); g.fillStyle = 'rgba(255,64,48,' + (0.16 * a) + ')'; PA.FX.pdisc(g, x, y, 11); } });      // 一閃一閃的紅色航空燈
    if (S.fl !== 1) {                                        // 雨點打在地上的漣漪
      var n = low ? 16 : 44; for (i = 0; i < n; i++) { q = now * 1.7 + A.hash(i, 2); a = q % 1; if (a > 0.5) continue; var id = Math.floor(q); x = cam.x + Math.floor(A.hash(id * 31 + i, 5) * vw); y = cam.y + Math.floor(A.hash(id * 17 + i, 6) * vh); c = PA.MAP.tiles[y >> 4]; c = c && c[x >> 4]; if (!c || '.:+inw'.indexOf(c) < 0) continue; g.fillStyle = 'rgba(176,200,240,' + (0.5 - a) + ')'; var r = 1 + Math.floor(a * 9); g.fillRect(x - r, y, 1, 1); g.fillRect(x + r, y, 1, 1); g.fillRect(x, y - (r >> 1), 1, 1); g.fillRect(x, y + (r >> 1), 1, 1); if (r > 2) { g.fillRect(x - r + 1, y - 1, 1, 1); g.fillRect(x + r - 1, y - 1, 1, 1); g.fillRect(x - r + 1, y + 1, 1, 1); g.fillRect(x + r - 1, y + 1, 1, 1); } }
    }
    if (S.fl === 1) train(g, cam, vw, vh, now);
    // 塔底：落地前地上的影子
    fallers.forEach(function (o) { var left = o.at - now; if (left > k.fall.shadow || left < 0) return; q = 1 - left / k.fall.shadow; g.fillStyle = 'rgba(8,8,16,' + (0.25 + q * 0.4) + ')'; PA.FX.pdisc(g, Math.round(o.lx), Math.round(o.ly), 3 + Math.round(q * 9)); if ((Math.floor(now * 14) & 1) === 0) { g.fillStyle = '#ff5a4a'; PA.FX.pring(g, Math.round(o.lx), Math.round(o.ly), k.fall.bodyR); } });
  }
  // 撐傘的人影：沿著人行道慢慢走，碰不到、也不擋人；玩家靠近就淡掉
  function crowd(g, inV, now) {
    if (!folk.length) for (var i = 0; i < (touchy() ? 9 : 18); i++) folk.push({ y: [21.4, 21.9, 29.6, 30.2][i % 4] * T, s: (i & 1 ? 1 : -1) * (11 + A.hash(i, 1) * 9), o: A.hash(i, 2) * 1100, k: i, v: i % 6 === 5 });
    var me = Net().myPos ? Net().myPos() : { x: 0, y: 0 };
    folk.forEach(function (p, n) { var d = ((p.o + p.s * now) % 1090 + 1090) % 1090, x = p.v ? (n & 1 ? 31.6 : 39.4) * T : 24 + d, y = p.v ? 300 + d * 0.4 : p.y; if (!inV(x, y, 14)) return; var c = PA.MAP.tiles[Math.floor(y / T)][Math.floor(x / T)]; if (c !== ':' && c !== '.') return; var a = Math.min(0.62, Math.max(0.08, (Math.hypot(x - me.x, y - me.y) - 14) / 60)); g.globalAlpha = a * 0.6; g.fillStyle = '#080812'; g.fillRect(Math.round(x) - 7, Math.round(y) + 7, 16, 5); g.globalAlpha = a; var I = img('um' + p.k % 4 + (Math.floor(now * 4 + n) & 3), function () { return A.brolly(p.k, Math.floor(now * 4 + n) & 3); }); g.drawImage(I, Math.round(x) - 11, Math.round(y) - 12); g.globalAlpha = 1; });
  }
  // 電車：開進來、停著（門開著看得到裡面）、開走。x = 車身往右偏多少
  function train(g, cam, vw, vh, now) {
    var k = K(), C = k.train, y0 = C.y0 * T, x = null, open = 0, a, i, left = S.arrive - now;
    if (S.ph === 1) { a = Math.max(0, Math.min(1, 1 - left / C.warn)); for (i = 0; i < 2; i++) { g.fillStyle = 'rgba(255,240,196,' + (0.12 + a * 0.5) + ')'; g.fillRect(57 * T + 6, y0 + 10 + i * 34, 10, 9); g.fillStyle = 'rgba(255,236,180,' + a * 0.16 + ')'; for (var j = 1; j < 9; j++) g.fillRect(57 * T - Math.round(a * j * 40), y0 + 12 + i * 34 - j, Math.round(a * 44), 6 + j * 2); } if (left < 0.34) x = left / 0.34 * 1100; }
    else if (S.ph >= 2 && S.ph <= 4) { x = now - S.come < 0.5 ? Math.round(Math.sin(now * 60) * (0.5 - (now - S.come)) * 3) : 0; if (S.ph === 3) open = Math.min(2, Math.floor((now - (S.at - C.open)) * 9)); if (S.ph === 4) open = Math.max(0, 1 - Math.floor((now - (S.at - C.shut)) * 9)); if (open < 0) open = 0; }
    else if (S.ph === 5) { a = Math.max(0, now - S.go); x = -a * a * 1250; if (x < -1200) x = null; }
    if (S.ph === 1 || S.ph === 2 || S.ph === 4) for (i = 0; i < 28; i++) if (((i + Math.floor(now * 6)) & 1) === 0) { g.fillStyle = S.ph === 1 ? '#ffd34d' : '#ff5a48'; g.fillRect((2 + i * 2) * T + 6, y0 - 4, 5, 2); g.fillRect((2 + i * 2) * T + 6, y0 + 66, 5, 2); }      // 月台邊的燈閃爍
    if (x === null) return; g.save(); g.beginPath(); g.rect(2 * T, y0 - 4, 56 * T, 72); g.clip(); x = Math.round(x);
    C.cars.forEach(function (c, n) { var X = c.x0 * T + x; if (X > cam.x + vw || X + 420 < cam.x) return; g.fillStyle = 'rgba(8,8,16,0.5)'; g.fillRect(X, y0 + 64, (c.x1 - c.x0 + 1) * T, 3); g.drawImage(carImg(n, open), X, y0); }); g.fillStyle = '#23262f'; g.fillRect(27 * T + x, y0 + 14, 6 * T, 36);
    g.fillStyle = '#fff2c8'; g.fillRect(2 * T + x, y0 + 10, 3, 8); g.fillRect(2 * T + x, y0 + 46, 3, 8); g.fillStyle = '#ff4a3c'; g.fillRect(58 * T + x - 3, y0 + 10, 3, 8); g.fillRect(58 * T + x - 3, y0 + 46, 3, 8); g.restore();
    // 天橋蓋在車上面
    var L = layer(1), F = k.floors[1]; g.drawImage(L.c, 27 * T, y0 - F.y, 6 * T, 64, 27 * T, y0, 6 * T, 64);
  }

  // ------------------------------------------------------------------ 最上層：雨、紅光、掉下去的人、風捲起來的報紙
  function over(g, cam, vw, vh, now) {
    var k = K(), i, o, a, X, Y, low = touchy(), F; if (!k) return; F = k.floors[S.fl];
    fallers.forEach(function (o) {                           // 人影越變越小，消失在城市燈光裡
      if (S.fl === 2 && o.pic) { a = (now - o.t) / k.fall.sink; if (a < 0 || a >= 1) return; var s = Math.max(0.05, 1 - a * a * 0.96), w = o.pic.width, X = o.x + o.dx * a * 26, Y = o.y + o.dy * a * 26; g.globalAlpha = Math.min(1, 1.25 - a); var st = Math.max(1, Math.round(w * s)); g.drawImage(o.pic, 0, 0, w, w, Math.round(X - st / 2), Math.round(Y - st / 2), st, st); if (a > 0.3) { g.globalAlpha = (a - 0.3) * 0.9; g.fillStyle = '#0c0e1e'; PA.FX.pdisc(g, Math.round(X), Math.round(Y), Math.max(1, Math.round(st * 0.36))); } g.globalAlpha = 1; if (a > 0.92) { g.fillStyle = '#ffe9b0'; g.fillRect(Math.round(X), Math.round(Y), 1, 1); } }
      if (S.fl === 0) { a = o.at - now; if (a > 0 && a < 0.16 && o.pic) { Y = o.ly - a * 1500; g.drawImage(o.pic, Math.round(o.lx - o.pic.width / 2), Math.round(Y - o.pic.width / 2)); } }      // 從天上掉下來的那一瞬間
    });
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.globalAlpha = Math.min(1, (o.dur - o.t) * 3); if (o.k === 0) { g.fillStyle = '#d8d2c0'; var f = Math.floor(o.t * 9 + o.n) & 3; g.fillRect(Math.round(o.x), Math.round(o.y - o.z), [6, 4, 6, 2][f], [4, 5, 2, 5][f]); g.fillStyle = '#6a665c'; if (f < 2) g.fillRect(Math.round(o.x) + 1, Math.round(o.y - o.z) + 1, 3, 1); } else if (o.k === 1) { g.fillStyle = '#a9c4e6'; g.fillRect(Math.round(o.x), Math.round(o.y - o.z), 3, 1); } else if (o.k === 2) { g.globalAlpha = 0.2 * (1 - o.t / o.dur); g.fillStyle = '#e4ecfa'; PA.FX.pdisc(g, Math.round(o.x), Math.round(o.y), 2 + Math.floor(o.t * 5)); } else { g.fillStyle = o.n & 1 ? '#8a8790' : '#c4502e'; g.fillRect(Math.round(o.x), Math.round(o.y - o.z), 2, 2); } g.globalAlpha = 1; }
    if (S.fl === 0 || S.fl === 2) {
      // 東京塔的紅光照在雨裡：越靠近塔越紅；走到哪裡都看得到
      var tx = S.fl === 0 ? 36 * T : k.fall.tx, ty = S.fl === 0 ? 8 * T : k.fall.ty, d = Math.hypot(cam.x + vw / 2 - tx, cam.y + vh / 2 - ty), near = Math.max(0.34, 1 - d / 900), pulse = 0.82 + 0.18 * Math.sin(now * 1.4), wind = S.fl === 2 ? 5 : 2, n = low ? (S.fl === 2 ? 46 : 38) : 150;
      g.fillStyle = 'rgba(255,72,44,' + (0.055 * near * pulse) + ')'; g.fillRect(cam.x, cam.y, vw, vh);
      if (S.fl === 0) for (i = 0; i < 7; i++) { a = 1 - i / 7; g.fillStyle = 'rgba(255,84,48,' + (0.024 * near * pulse * a) + ')'; g.fillRect(cam.x, cam.y + i * Math.round(vh / 11), vw, Math.round(vh / 11)); }      // 北邊的天空最紅
      for (i = 0; i < n; i++) { var sp = 420 + A.hash(i, 1) * 260, h = vh + 30, y = ((A.hash(i, 2) * h + now * sp) % h) - 15, x = ((A.hash(i, 3) * (vw + 60) - (now * sp) * wind / 16) % (vw + 60) + vw + 60) % (vw + 60) - 30, len = 5 + (i % 4) * 2, r = A.hash(i, 4) < near * 0.62; g.fillStyle = r ? 'rgba(255,128,96,' + (0.34 + near * 0.16) + ')' : 'rgba(170,196,240,0.32)'; X = Math.round(cam.x + x); Y = Math.round(cam.y + y); g.fillRect(X, Y, 1, len >> 1); g.fillRect(X - (wind > 3 ? 2 : 1), Y + (len >> 1), 1, len >> 1); }
    }
    a = now - S.hop; if (a >= 0 && a < 0.4) { g.fillStyle = 'rgba(8,8,16,' + (1 - a / 0.4) + ')'; g.fillRect(cam.x, cam.y, vw, vh); }      // 換樓層：從黑的慢慢亮起來
    if (S.fl === 3 && S.tr - now < 0.25 && S.tr) { g.fillStyle = 'rgba(8,8,16,' + Math.max(0, 1 - (S.tr - now) / 0.25) + ')'; g.fillRect(cam.x, cam.y, vw, vh); }
  }

  // ------------------------------------------------------------------ 畫面上方：電車還有幾秒、出入口通往哪裡
  function hud(og, k2, w, h, cam, now) {
    var k = K(), px = Math.max(11, Math.round(k2 * 3.6)), i, l, x, y, s, me = Net().myPos(); if (!k || !Net().joined) return;
    og.font = '700 ' + px + 'px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; og.textAlign = 'center'; og.lineJoin = 'round'; og.lineWidth = Math.max(2, px / 4); og.strokeStyle = 'rgba(12,12,22,0.92)';
    for (i = 0; i < k.links.length; i++) { l = k.links[i]; if (l.f !== S.fl || Math.hypot(l.cx - me.x, l.cy - me.y) > 170) continue; x = (l.cx - cam.x) * k2; y = (l.y - 5 - cam.y) * k2; if (y < px * 2) y = (l.y + 46 - cam.y) * k2; s = (l.wait ? '電梯' : l.kind === 'escal' ? '手扶梯' : '樓梯') + '：' + l.tag; og.strokeText(s, x, y); og.fillStyle = l.f === 0 ? (l.id.length === 2 ? '#7ce8ff' : '#ff9a7a') : '#a8ff9a'; og.fillText(s, x, y); }
    if (S.fl === 1 && Net().match && Net().match.state === 1 || S.fl === 3) {
      s = S.fl === 3 ? '車上：不能攻擊，也不會受傷　' + Math.max(0, S.tr - now).toFixed(1) : S.ph === 0 ? '末班電車　' + Math.max(0, Math.ceil(S.arrive - now)) + ' 秒' : S.ph === 1 ? '電車進站　' + Math.max(0, S.arrive - now).toFixed(1) : S.ph === 3 ? '車門即將關閉　' + Math.max(0, S.at - now).toFixed(1) : S.ph === 2 ? '電車到站' : '電車開走了';
      y = Math.round(h * 0.2); og.strokeText(s, w / 2, y); og.fillStyle = S.ph === 1 && (Math.floor(now * 6) & 1) ? '#ff5a48' : '#ffd34d'; og.fillText(s, w / 2, y);
    }
  }

  // ------------------------------------------------------------------ 每一幀
  function bit(o) { if (bits.length < (touchy() ? 60 : 150)) bits.push(o); }
  function update(dt, t, me, ents) {
    var k = K(), i, w = 0, o, p, f, au = PA.Audio; if (!k) { if (S.amb && au) { au.ambient(null); S.amb = 0; } bits.length = fallers.length = 0; return; }
    var hall = !Net().joined; p = hall ? { x: 36 * T, y: 26 * T } : Net().myPos(); f = k.floorAt(p.x, p.y); if (f < 0) f = S.fl; if (f !== S.fl || lastFloor < 0) { S.fl = f; S.hop = lastFloor < 0 ? -9 : t; lastFloor = f; bits.length = 0; layer(f); }
    if (!jobs) jobs = [function () { city(); }, function () { carImg(0, 0); }, function () { carImg(1, 0); }, function () { carImg(0, 2); }, function () { carImg(1, 2); }, function () { layer(1); }, function () { layer(2); }]; if (!hall && jobs.length && (idle += dt) > 0.7) { idle = 0; jobs.shift()(); }      // 其他樓層先算好，走過去才不會頓一下
    for (i = fallers.length - 1; i >= 0; i--) if (t > fallers[i].at + 0.3) fallers.splice(i, 1);
    for (i = 0; i < bits.length; i++) { o = bits[i]; o.t += dt; if (o.t >= o.dur) continue; o.x += o.vx * dt; o.y += o.vy * dt; if (o.k !== 2) { o.vz -= (o.k === 0 ? 40 : 240) * dt; o.z = Math.max(0, o.z + o.vz * dt); if (o.k === 0) { o.vx *= 1 - dt * 0.8; } if (!o.z && o.k === 3) { o.vx *= 0.8; o.vy *= 0.8; } } bits[w++] = o; } bits.length = w;
    if (S.fl === 1 && t - S.gust < 1.5) for (i = 0; i < 2; i++) bit({ k: Math.random() < 0.3 ? 0 : 1, x: p.x + (Math.random() - 0.3) * 460, y: (Math.random() < 0.5 ? k.train.y0 * T - 8 - Math.random() * 60 : (k.train.y1 + 1) * T + 8 + Math.random() * 60), z: 0, vx: -150 - Math.random() * 190, vy: (Math.random() - 0.5) * 50, vz: 18 + Math.random() * 34, t: 0, dur: 1 + Math.random() * 1.2, n: i });      // 雨水和報紙被風捲起來
    // 呼出的白霧：站在外面的人每隔幾秒一口
    if (ents && S.fl !== 1 && S.fl !== 3) for (i = 0; i < ents.length; i++) { o = ents[i]; if (!o.alive || (S.puff[o.id] || 0) > t || Math.abs(o.x - p.x) > 260 || Math.abs(o.y - p.y) > 150) continue; S.puff[o.id] = t + 2.2 + Math.random() * 1.6; var c = PA.MAP.tiles[Math.floor(o.y / T)]; c = c && c[Math.floor(o.x / T)]; if ('_ve'.indexOf(c) >= 0) continue; for (w = 0; w < 3; w++) bit({ k: 2, x: o.x + Math.cos(o.aim) * (8 + w * 2), y: o.y + Math.sin(o.aim) * (8 + w * 2), z: 0, vx: Math.cos(o.aim) * (9 + w * 4) - 3, vy: Math.sin(o.aim) * 9 - 5, vz: 0, t: 0, dur: 0.8 + w * 0.15, n: 0 }); }
    if (!au || hall) return;
    // 聲音：街道是雨、車聲、廣告音樂；地鐵站是回音；塔上只剩風聲
    if (t > S.amb) { S.amb = t + 0.4; au.ambient(S.fl === 0 ? { wind: 0.08, fire: 0, crowd: 0.35, rain: 0.8, room: 0.1 } : S.fl === 2 ? { wind: 1.5, fire: 0, crowd: 0, rain: 0, room: 0 } : { wind: 0.05, fire: 0, crowd: 0.1, rain: 0, room: 1 }); }
    if (S.fl === 0 && t > S.car) { S.car = t + 3.5 + Math.random() * 5; au.play('tkcar', (12 + Math.random() * 48) * T, 26 * T, undefined, 0.5, 700); }
    if (S.fl === 0 && t > S.jing) { S.jing = t + 7 + Math.random() * 6; w = Math.floor(Math.random() * 4); o = layer(0).screens[w]; au.play('tkjingle', o[0] + 30, o[1] + 20, w, 0.55, 420); }
    if (S.fl === 1 && t > S.jing) { S.jing = t + 5 + Math.random() * 6; au.play('tkdrip', p.x + (Math.random() - 0.5) * 300, p.y, undefined, 0.5, 400); }
    if (S.fl === 0 && ents && t > S.bell) for (i = 0; i < ents.length; i++) { o = ents[i]; c = PA.CHARACTERS.at(o.ch || 0); if (!o.alive || !c || c.id !== 'miko') continue; w = Math.hypot(o.x - k.shrine.x, o.y - k.shrine.y) < k.shrine.r; if (w && !S.puff['m' + o.id]) { S.puff['m' + o.id] = 1; S.bell = t + 6; au.play('tkbell', k.shrine.x + 60, k.shrine.y - 50, undefined, 0.9, 520); if (o.me) PA.HUD.toast('神社的鈴鐺自己響了一下', '#ffd9a0'); } else if (!w) S.puff['m' + o.id] = 0; }      // 巫女走近神社
  }

  // ------------------------------------------------------------------ 事件
  function shot(id, ch, ctx) {                               // 那個人現在的樣子，拍成一張小圖
    try { var e = ctx && ctx.entOf ? ctx.entOf(id) : null, c = document.createElement('canvas'), n = 48, r = Net().roster[id]; c.width = c.height = n; var g = c.getContext('2d'); g.imageSmoothingEnabled = false; PA.Sprites.drawChar(c, PA.CHARACTERS.at(e ? e.ch : r ? r.ch : 0).id, (id - 1) % 16, 0, e ? ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8 : 2); return c; } catch (err) { return null; }
  }
  function onEvent(e, t, ctx) {
    var k = K(), i, a, q = ctx.quiet, me = Net().myId, n = ctx.nameOf ? ctx.nameOf(e[1]) : ''; if (!k) return;
    switch (e[0]) {
      case 'tkd':
        a = Math.atan2(e[3] - k.fall.ty, e[2] - k.fall.tx); fallers.push({ id: e[1], x: e[2], y: e[3], lx: e[4], ly: e[5], t: t, at: t + e[6], dx: Math.cos(a), dy: Math.sin(a), pic: shot(e[1], 0, ctx) });
        if (!q && S.fl === 2) snd('tkfall', e[2], e[3], undefined, 1, 520); if (e[1] === me) ctx.HUD.toast(e[7] && e[7] !== me ? '你被推下東京塔了' : '你從東京塔掉下去了', '#ff8a6a', 'kill'); return;
      case 'tkl':
        a = Math.hypot(Net().myPos().x - e[2], Net().myPos().y - e[3]); if (!q) snd('tkthud', e[2], e[3], S.fl === 2 ? 1 : 0, 1.3, S.fl === 2 ? 9000 : 900);      // 塔上也聽得到塔底傳來的巨響
        if (S.fl === 0 && !q) { PA.FX.shake(Math.max(0, 9 * (1 - a / 420)), 0.45); PA.FX.ring(e[2], e[3], 4, 30, 0.35, '#ffb49a'); PA.FX.dust(e[2], e[3], 12, 80); PA.FX.bloodPool(e[2], e[3], true); for (i = 0; i < 16; i++) { a = i / 16 * TAU; bit({ k: 3, x: e[2], y: e[3], z: 2, vx: Math.cos(a) * (50 + Math.random() * 60), vy: Math.sin(a) * (50 + Math.random() * 60), vz: 60 + Math.random() * 60, t: 0, dur: 0.8 + Math.random() * 0.5, n: i }); } } return;
      case 'tkb': if (!q) { PA.FX.ring(e[2], e[3], 14, 4, 0.3, '#ffe08a'); } if (e[1] === me) ctx.HUD.toast('被拉回邊緣！', '#ffe08a', 'kill'); return;
      case 'tkh': if (e[1] === me) { S.hop = t; if (e[6] >= 0) snd(k.links[e[6]].wait ? 'tkding' : 'tkstep', e[4], e[5], undefined, 0.8); else if (e[6] === -2) snd('tkding', e[4], e[5], undefined, 0.7); } return;
    }
  }
  // 這個人是掉下塔死的：不在半空留屍體、不噴血（game.js 的 die 事件問的）
  function fell(w) { return !!K() && w === PA.weaponConfig.index.towerfall; }
  function reset() { S = fresh(); bits.length = 0; fallers.length = 0; lastFloor = -1; if (K()) K().setTrain(PA.MAP, 0); else if (PA.Audio && PA.Audio.ambient && layers.length) PA.Audio.ambient(null); }
  // 小地圖用：這一層的範圍（格）。坐車的時候當作地鐵站，位置照車廂換算
  function view() { var k = K(); if (!k) return null; var f = S.fl === 3 ? 1 : S.fl, F = k.floors[f]; return f === 2 ? { f: 2, x: F.x + 4 * T, y: F.y + 9 * T, w: 40 * T, h: 30 * T, name: F.name, dx: 0 } : { f: f, x: F.x, y: F.y, w: F.w, h: F.h, name: F.name, dx: S.fl === 3 ? -k.train.dx : 0 }; }
  function drawMap(g, X, Y, s, t) { var k = K(), v = view(); if (!k) return; k.links.forEach(function (l) { if (l.f !== v.f) return; g.fillStyle = l.f === 0 && l.id.length === 2 ? '#46e2ff' : l.f === 0 ? '#ff7a50' : '#96ff78'; g.fillRect(Math.round(X(l.cx)) - 2 * s, Math.round(Y(l.cy)) - 2 * s, 4 * s, 4 * s); }); if (v.f === 1 && S.ph >= 1 && S.ph <= 4 && (S.ph > 1 || Math.floor(t * 5) & 1)) { g.fillStyle = S.ph === 1 ? '#ff5a48' : '#ffd34d'; g.fillRect(X(2 * T), Y(k.train.y0 * T), X(58 * T) - X(2 * T), Y((k.train.y1 + 1) * T) - Y(k.train.y0 * T)); } }

  function guard(name, f, d) { return function () { try { return f.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('Tokyo.' + name, err); } return d; } }; }
  PA.Tokyo = {
    get on() { return !!K(); }, base: guard('base', base), ground: guard('ground', ground), over: guard('over', over), hud: guard('hud', hud), update: guard('update', update), onEvent: guard('onEvent', onEvent), sync: guard('sync', sync), slow: guard('slow', slow, 1), aboard: guard('aboard', aboard, false),
    fell: fell, reset: guard('reset', reset), view: view, drawMap: guard('drawMap', drawMap), floor: floor, state: function () { return S; }, calls: { get errors() { return Object.keys(errSeen); } }, bits: bits, fallers: fallers
  };
})();
