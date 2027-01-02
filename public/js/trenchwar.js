/*
 * PIXEL ARENA - 戰壕（V0.73）的畫面和聲音（PA.Trench）：地圖、彈坑、炮擊的紅圈和爆炸、重機槍、陰天和照明彈
 *
 * 規則、事件和快照的格式在 server/trench.js 開頭；像素圖在 trenchart.js。只有 PA.MAP.trench 有東西的時候有作用。
 *   sprites.js  mapLayer() → layer()
 *   render.js   draw()：地圖之後 ground()（新的彈坑、紅圈、腳架）；人和子彈之後 over()（機槍、槍口火光、炮彈、爆炸、陰天、照明彈）；覆蓋層 hud()；上槍的人手上不畫武器 → mans()
 *   game.js     tw* 事件 → onEvent()；每一幀 → update()；準心夾在射界裡 → aim()；腳邊按 F → prompt()；機槍開火 → onShot()；被打到 → onHit()；resetWorld → reset()
 *   net.js      快照的 tw、tc → sync()（彈坑、自己在不在槍上，移動預測要用）；上槍之後按鍵只剩開火 → gate()
 *   comms.js    小地圖的底圖 → tint()；機槍、坦克、紅圈 → drawMap()
 * 手機（body.touch）粒子和煙減半。每一格圖第一次用到才算；進到這張地圖之後每幾幀先算好一張（warm），第一次炮擊不會頓。
 */
(function () {
  'use strict';
  var PA = window.PA, A = PA.TrenchArt, View = PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H }, TAU = Math.PI * 2, T = 16, IN = PA.CFG.IN;
  var store = {}, cache = null, errSeen = {}, bits = [], rings = [], blasts = [], S = null, jobs = null, jobN = 0, dug = null, pr = { x: 0, y: 0, text: '', color: '' };
  function Net() { return PA.Net; }
  function K() { return PA.MAP && PA.MAP.trench ? PA.MAP.trench : null; }
  function fresh() { return { next: -1, at: 0, seat: -1, guns: [{ by: 0, heat: 0, hot: 0, aim: 0, flash: -9, steam: 0 }, { by: 0, heat: 0, hot: 0, aim: Math.PI, flash: -9, steam: 0 }], alarm: -9, flare: null, flareAt: 3, far: 6, amb: 0, num: {}, wire: {}, tick: 0 }; }
  S = fresh();
  function canvas(P) { var c = document.createElement('canvas'), g, im; c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); c.ax = P.ax || 0; c.ay = P.ay || 0; return c; }
  function img(k, f) { return store[k] || (store[k] = canvas(f())); }
  function put(g, I, x, y) { g.drawImage(I, Math.round(x) - I.ax, Math.round(y) - I.ay); }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function snd(n, x, y, a, v, r) { if (PA.Audio) PA.Audio.play(n, x, y, a, v, r); }
  function dist(x, y) { var p = Net().myPos ? Net().myPos() : { x: x, y: y }; return Math.hypot(p.x - x, p.y - y); }

  function pitImg(r, n) { return img('p' + r + '.' + n, function () { return A.crater(r, n + 20); }); }
  function gunImg(a, hot, cover) { var d = ((Math.round(a / TAU * 72) % 72) + 72) % 72; return img('g' + d + '.' + hot + (cover ? 'c' : ''), function () { return A.gun(d, hot, 0, cover); }); }
  function markImg(f, b) { return img('m' + f + (b ? 'b' : ''), function () { return A.mark(f, K() ? K().mortar.r : 40, b); }); }
  function blastImg(f) { return img('b' + f, function () { return A.blast(f); }); }
  function shellImg(k) { return img('s' + k, function () { return A.shell(k); }); }
  function muzzleImg(k) { return img('z' + k, function () { return A.muzzle(k); }); }
  function flareImg(k) { return img('f' + k, function () { return A.flare(k); }); }
  // 一圈柔和的光（照明彈）
  function glowImg() { return store.glow || (store.glow = (function () { var c = document.createElement('canvas'), g, i; c.width = c.height = 240; g = c.getContext('2d'); for (i = 0; i < 12; i++) { g.fillStyle = 'rgba(255,238,200,0.05)'; PA.FX.pdisc(g, 120, 120, 118 - i * 9.5); } return c; })()); }

  // ------------------------------------------------------------------ 地圖
  function layer(map) { if (!cache || cache.src !== map) cache = { src: map, canvas: canvas(A.paint(map)) }; return cache.canvas; }
  function warm() {
    if (!jobs) { jobs = []; var i; for (i = 0; i < 10; i++) { jobs.push(markImg.bind(null, i, false), blastImg.bind(null, i)); } jobs.push(markImg.bind(null, 9, true)); for (i = 0; i < 4; i++) jobs.push(shellImg.bind(null, i), muzzleImg.bind(null, i), flareImg.bind(null, i)); for (i = -12; i <= 12; i += 2) jobs.push(gunImg.bind(null, i * TAU / 72, 0, false)); }
    if (jobs.length && ++jobN % 3 === 0) jobs.shift()();
  }

  // ------------------------------------------------------------------ 快照
  function sync(tw, tc) {
    var k = K(); if (!k || !tw) { S.seat = -1; return; } var t = performance.now() / 1000, W = PA.MAP.war, me = Net().myId, i, g, r, was = S.seat;
    S.next = tw[0]; S.at = t; S.seat = -1;
    for (i = 0; i < S.guns.length; i++) { g = S.guns[i]; r = tw[i + 1]; if (!r) continue; g.by = r[0]; g.heat = r[1] / 100; g.hot = r[2]; g.aim = r[3]; if (me && g.by === me) S.seat = i; }
    if (was !== S.seat) S.seatT = t;
    if (tc) { W.cut(Math.max(W.base, tc[0])); for (i = 1; i + 2 < tc.length; i += 3) W.add(tc[i], tc[i + 1], tc[i + 2]); }
  }
  function gate(bits) { return S.seat >= 0 && K() ? 0 | (bits & IN.FIRE) : bits; }
  function aim(a) { var k = K(), g, h, d; if (!k || S.seat < 0) return a; g = k.guns[S.seat]; h = k.gun.arc * Math.PI / 360; d = a - g.face; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return g.face + Math.max(-h, Math.min(h, d)); }
  function mans(id) { if (!K()) return false; for (var i = 0; i < S.guns.length; i++) if (S.guns[i].by === id) return true; return false; }
  function closed() { var m = Net().mode; return !!m && m.guns === false; }

  // 腳邊按 F
  function prompt(me, key) {
    var k = K(), i, g, d; if (!k) return null;
    if (S.seat >= 0) { g = k.guns[S.seat]; pr.x = g.sx; pr.y = g.y + 50; pr.text = key + '離開機槍'; pr.color = '#d9c48a'; return pr; }
    for (i = 0; i < k.guns.length; i++) {
      g = k.guns[i]; d = Math.hypot(g.sx - me.x, g.sy - me.y); if (d > k.gun.reach) continue; pr.x = g.sx; pr.y = g.y + 38; pr.color = '#d9c48a';
      if (closed()) { pr.text = '近戰競技：機槍封起來了'; pr.color = '#9a958a'; } else if (S.guns[i].by) { pr.text = '有人在用這挺機槍'; pr.color = '#9a958a'; } else pr.text = key + '操作重機槍';
      return pr;
    }
    return null;
  }

  // ------------------------------------------------------------------ 地面
  function inV(cam, x, y, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + View.w + m && y < cam.y + View.h + m; }
  function ground(g, cam, vw, vh, now) {
    var k = K(), W = PA.MAP.war, i, o, q, f; if (!k) return;
    // 這一局炸出來的彈坑；剛炸開的那幾個上面還有焦痕
    for (i = W.base; i < W.list.length; i++) { o = W.list[i]; if (!inV(cam, o[0], o[1], o[2] + 14)) continue; if (dug && dug[i] && now < dug[i]) continue; put(g, pitImg(o[2], i % 4), o[0], o[1]); }
    k.guns.forEach(function (o, n) { if (inV(cam, o.x, o.y, 30)) put(g, img('t' + n, function () { return A.tripod(o.face); }), o.x, o.y); });
    // 積水上的漣漪
    for (i = 0; i < (touchy() ? 8 : 20); i++) { q = now * 0.8 + A.hash(i, 2); f = q % 1; if (f > 0.6) continue; var id = Math.floor(q), x = cam.x + Math.floor(A.hash(id * 31 + i, 5) * vw), y = cam.y + Math.floor(A.hash(id * 17 + i, 6) * vh), c = PA.MAP.tiles[Math.floor(y / T)]; if (!c || c[Math.floor(x / T)] !== 'p') continue; g.globalAlpha = 0.5 * (1 - f / 0.6); g.fillStyle = '#7d8b8b'; PA.FX.pring(g, x, y, 1 + Math.round(f * 7)); g.globalAlpha = 1; }
    // 落點的紅圈：越接近落地越亮
    for (i = 0; i < rings.length; i++) { o = rings[i]; if (!inV(cam, o.x, o.y, 50)) continue; q = 1 - (o.at - now) / o.warn; if (q < 0 || q >= 1) continue; put(g, markImg(Math.min(9, Math.floor(q * 10)), o.at - now < 0.5 && (Math.floor(now * 16) & 1) === 1), o.x, o.y); }
  }

  // ------------------------------------------------------------------ 最上層
  function over(g, cam, vw, vh, now) {
    var k = K(), i, o, a, q, x, y, low = touchy(); if (!k) return;
    // 重機槍
    k.guns.forEach(function (G, n) {
      if (!inV(cam, G.x, G.y, 60)) return; var s = S.guns[n], own = n === S.seat, an = own && PA.Trench.myAim !== null ? PA.Trench.myAim : s.aim, kick = now - s.flash < 0.05 ? 1.5 : 0, hot = s.hot > 0 ? 3 + (Math.floor(now * 5) & 1) : s.heat > 0.8 ? 2 : s.heat > 0.5 ? 1 : 0;
      if (!s.by) an = G.face;
      put(g, gunImg(an, closed() ? 0 : hot, closed()), G.x - Math.cos(an) * kick, G.y - Math.sin(an) * kick);
      if (s.hot > 0) { g.globalAlpha = 0.16 + 0.08 * Math.sin(now * 9); g.fillStyle = '#ff5a2a'; PA.FX.pdisc(g, G.x + Math.cos(an) * 14, G.y + Math.sin(an) * 14, 10); g.globalAlpha = 1; }
      if (now - s.flash < 0.045) { x = G.x + Math.cos(an) * 24; y = G.y + Math.sin(an) * 24; g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(an); g.drawImage(muzzleImg(Math.floor(now * 47) & 3), -2, -9); g.restore(); g.globalAlpha = 0.2; g.fillStyle = '#ffd98a'; PA.FX.pdisc(g, x, y, 17); g.globalAlpha = 1; }
    });
    // 快落地的炮彈：從正上方掉下來，拖著一條白煙
    for (i = 0; i < rings.length; i++) { o = rings[i]; q = o.at - now; if (q > 0.34 || q < 0 || !inV(cam, o.x, o.y, 220)) continue; a = q / 0.34; y = o.y - a * 210; g.fillStyle = 'rgba(210,206,196,0.4)'; g.fillRect(Math.round(o.x + a * 34), Math.round(y - 52), 1, 40); g.fillStyle = 'rgba(210,206,196,0.2)'; g.fillRect(Math.round(o.x + a * 34) - 1, Math.round(y - 70), 3, 44); put(g, shellImg(Math.min(3, Math.floor((1 - a) * 4))), o.x + a * 34, y); }
    // 爆炸、土塊、煙
    for (i = 0; i < blasts.length; i++) { o = blasts[i]; q = (now - o.t) / 0.95; if (q < 0 || q >= 1 || !inV(cam, o.x, o.y, 70)) continue; put(g, blastImg(Math.min(9, Math.floor(Math.pow(q, 0.8) * 10))), o.x, o.y); if (now - o.t < 0.07) { g.globalAlpha = 0.34; g.fillStyle = '#ffe6b0'; PA.FX.pdisc(g, o.x, o.y, 54); g.globalAlpha = 1; } }
    for (i = 0; i < bits.length; i++) {
      o = bits[i]; if (!inV(cam, o.x, o.y - o.z, 20)) continue; q = o.t / o.dur;
      if (o.k === 0) { g.fillStyle = o.c; g.fillRect(Math.round(o.x), Math.round(o.y - o.z), o.s, o.s); }               // 土塊
      else { g.globalAlpha = o.a * (1 - q); g.fillStyle = o.c; PA.FX.pdisc(g, Math.round(o.x), Math.round(o.y - o.z), Math.round(o.s + q * o.g)); g.globalAlpha = 1; }      // 煙
    }
    sky(g, cam, vw, vh, now, low);
  }
  // 陰天：整個畫面壓一層冷灰、低低的霧慢慢飄；遠處偶爾升起一發照明彈，慢慢往下掉，地上跟著亮一下
  function sky(g, cam, vw, vh, now, low) {
    var i, x, y, w, L = S.flare, a = 0, n = low ? 4 : 8;
    if (L) { a = Math.min(1, (now - L.t) * 2.2, (L.t + L.dur - now) * 0.7); a = Math.max(0, a) * (0.86 + 0.14 * Math.sin(now * 31) * Math.sin(now * 17)); }
    g.fillStyle = 'rgba(34,42,54,' + (0.17 - a * 0.08) + ')'; g.fillRect(cam.x, cam.y, vw, vh);
    for (i = 0; i < n; i++) {
      w = 90 + A.hash(i, 1) * 130; x = ((A.hash(i, 2) * (vw + 400) + now * (5 + i % 3 * 3) - cam.x * 0.25) % (vw + 400) + vw + 400) % (vw + 400) - 200; y = ((A.hash(i, 3) * (vh + 60) - cam.y * 0.25) % (vh + 60) + vh + 60) % (vh + 60) - 30;
      for (var j = 0; j < 4; j++) { g.fillStyle = 'rgba(176,182,184,' + (0.022 + 0.008 * Math.sin(now * 0.5 + i)) + ')'; g.fillRect(Math.round(cam.x + x - w / 2 + j * 13), Math.round(cam.y + y + j * 3), Math.round(w - j * 26), 12 - j * 2); }
    }
    if (!L || a <= 0) return;
    x = cam.x + L.x * vw + Math.sin(now * 0.7 + L.x * 9) * 9; y = cam.y + 7 + (now - L.t) * 4.5; g.fillStyle = 'rgba(255,236,196,' + a * 0.06 + ')'; g.fillRect(cam.x, cam.y, vw, vh);
    g.globalAlpha = a * 0.75; g.drawImage(glowImg(), Math.round(x - 120), Math.round(y - 120)); g.globalAlpha = a; for (i = 1; i < 9; i++) { g.fillStyle = 'rgba(226,220,206,' + (0.3 - i * 0.03) + ')'; g.fillRect(Math.round(x + Math.sin(now * 0.7 - i * 0.35 + L.x * 9) * 3 - 1), Math.round(y - 4 - i * 4), 2, 3); } put(g, flareImg(Math.floor(now * 13) & 3), x, y); g.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ 覆蓋層：炮擊還有幾秒、槍的熱度
  function text(og, s, x, y, px, c) { og.font = '700 ' + px + 'px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; og.textAlign = 'center'; og.lineJoin = 'round'; og.lineWidth = Math.max(2, px / 4); og.strokeStyle = 'rgba(14,13,14,0.92)'; og.strokeText(s, x, y); og.fillStyle = c; og.fillText(s, x, y); }
  function hud(og, k2, w, h, cam, now) {
    var k = K(), px = Math.max(11, Math.round(k2 * 3.4)), left, y, u = Math.max(1, Math.round(k2)), i; if (!k || !Net().joined) return;
    if (Net().match && Net().match.state === 1 && S.next >= 0) {
      left = Math.max(0, S.next - (now - S.at)); y = (PA.OperaPlace ? PA.OperaPlace(k2) : h * 0.1) + px;
      var on = rings.length > 0; text(og, on ? '炮擊中——離開紅圈' : left <= 5 ? '炮擊要來了　' + Math.ceil(left) : '下一次炮擊　' + Math.ceil(left) + ' 秒', w / 2, y, on || left <= 5 ? Math.round(px * 1.25) : px, on || left <= 5 ? ((Math.floor(now * 6) & 1) ? '#ff6a4a' : '#ffc08a') : '#b9b4a4');
    }
    // 熱度：自己在槍上、或附近的槍正在過熱才畫
    k.guns.forEach(function (G, n) {
      var s = S.guns[n], x = (G.x - cam.x) * k2, yy = (G.y + 19 - cam.y) * k2, W = 30 * u, H = 3 * u, q = s.hot > 0 ? s.hot / k.gun.cool : s.heat; if (n !== S.seat && !(s.hot > 0)) return; if (x < -60 || yy < -20 || x > w + 60 || yy > h + 20) return;
      og.fillStyle = 'rgba(14,13,14,0.85)'; og.fillRect(Math.round(x - W / 2 - u), Math.round(yy - u), W + 2 * u, H + 2 * u); og.fillStyle = '#3a3430'; og.fillRect(Math.round(x - W / 2), Math.round(yy), W, H);
      og.fillStyle = s.hot > 0 ? ((Math.floor(now * 7) & 1) ? '#ff4a2c' : '#a82a18') : q > 0.8 ? '#ff6a3a' : q > 0.5 ? '#ffb04a' : '#d9c48a'; og.fillRect(Math.round(x - W / 2), Math.round(yy), Math.round(W * Math.min(1, q)), H);
      if (s.hot > 0) text(og, '過熱 ' + s.hot.toFixed(1), x, yy + 8 * u, Math.max(10, Math.round(k2 * 3)), '#ff8a5a');
    });
    for (i in S.num) if (now - S.num[i].t > 0.5) delete S.num[i];
  }

  // ------------------------------------------------------------------ 每一幀
  function bit(o) { if (bits.length < (touchy() ? 90 : 220)) bits.push(o); }
  function smoke(x, y, n, s, g, c, a) { for (var i = 0; i < n; i++) bit({ k: 1, x: x + (Math.random() - 0.5) * 8, y: y + (Math.random() - 0.5) * 6, z: 0, vx: (Math.random() - 0.3) * 14, vy: (Math.random() - 0.5) * 6, vz: 12 + Math.random() * 16, t: 0, dur: 0.8 + Math.random() * 0.9, s: s, g: g, c: c, a: a }); }
  function update(dt, t) {
    var k = K(), i, o, n, au = PA.Audio, hall = !Net().joined; PA.Trench.myAim = PA.Trench.myAim === undefined ? null : PA.Trench.myAim;
    if (!k) { if (S.amb && au) { au.ambient(null); S.amb = 0; } if (bits.length || rings.length || blasts.length) { bits.length = rings.length = blasts.length = 0; } return; }
    if (!hall) warm();
    for (i = rings.length - 1; i >= 0; i--) { o = rings[i]; if (!o.cry && o.at - t < 1.45) { o.cry = true; snd('twwhistle', o.x, o.y, undefined, 0.9, 620); } if (t > o.at + 0.5) rings.splice(i, 1); }
    for (i = blasts.length - 1; i >= 0; i--) if (t - blasts[i].t > 1) blasts.splice(i, 1);
    for (i = n = 0; i < bits.length; i++) { o = bits[i]; o.t += dt; if (o.t >= o.dur) continue; o.x += o.vx * dt; o.y += o.vy * dt; if (o.k === 0) { o.vz -= 420 * dt; o.z += o.vz * dt; if (o.z < 0) { o.z = 0; o.vz = 0; o.vx *= 0.2; o.vy *= 0.2; } } else { o.z += o.vz * dt; o.vz *= 1 - dt; } bits[n++] = o; } bits.length = n;
    // 過熱的槍一直冒白煙，打久了槍管也冒一點
    S.guns.forEach(function (g, j) { var G = k.guns[j], a = g.by ? g.aim : G.face; if (g.hot > 0) g.hot = Math.max(0, g.hot - dt); if (t > g.steam && (g.hot > 0 || g.heat > 0.6)) { g.steam = t + (g.hot > 0 ? 0.07 : 0.2) * (touchy() ? 2 : 1); smoke(G.x + Math.cos(a) * (8 + Math.random() * 14), G.y + Math.sin(a) * (8 + Math.random() * 14), 1, 1, g.hot > 0 ? 6 : 3, '#d6d3ca', g.hot > 0 ? 0.5 : 0.3); } });
    if (S.flare && t > S.flare.t + S.flare.dur) S.flare = null;
    if (t > S.flareAt) { S.flareAt = t + 11 + Math.random() * 9; S.flare = { t: t, dur: 7, x: 0.12 + Math.random() * 0.76 }; if (au && !hall) au.play('twflare', undefined, undefined, undefined, 0.35); }
    if (!au || hall) return;
    if (t > S.amb) { S.amb = t + 0.4; au.ambient({ wind: 0.75, fire: 0, crowd: 0, rain: 0, room: 0.35 }); }
    if (t > S.far) { S.far = t + 4 + Math.random() * 7; au.play('twfar', undefined, undefined, undefined, 0.5); }      // 地平線那一頭的炮聲
  }

  // ------------------------------------------------------------------ 事件
  function onEvent(e, t, ctx) {
    var k = K(), q = ctx.quiet, me = Net().myId, d, i, n, low = touchy(); if (!k) return;
    switch (e[0]) {
      case 'twb': S.alarm = t; if (!q) { snd('twalarm', undefined, undefined, undefined, 0.9); PA.HUD.toast('炮擊要來了——躲進戰壕，或躲到坦克後面', '#ffb06a', 'kill'); } return;
      case 'tww': rings.push({ x: e[1], y: e[2], at: t + e[3], warn: Math.max(0.1, k.mortar.warn), cry: false }); return;
      case 'twx':
        for (i = rings.length - 1; i >= 0; i--) if (rings[i].x === e[1] && rings[i].y === e[2]) rings.splice(i, 1);
        if (q) return; blasts.push({ x: e[1], y: e[2], t: t }); d = dist(e[1], e[2]); snd('twboom', e[1], e[2], d > 380 ? 1 : 0, 1.3, 1100);
        PA.FX.shake(Math.max(0, 9 * (1 - d / 430)), 0.4); PA.FX.ring(e[1], e[2], 6, k.mortar.r, 0.28, '#e8d4b0');
        n = low ? 11 : 24; for (i = 0; i < n; i++) { var a = Math.random() * TAU, v = 30 + Math.random() * 95; bit({ k: 0, x: e[1], y: e[2], z: 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, vz: 90 + Math.random() * 130, t: 0, dur: 0.9 + Math.random() * 0.9, s: 1 + (Math.random() * 2.6 | 0), c: ['#2c2824', '#403831', '#574c3f', '#1d1a18'][i & 3] }); }
        smoke(e[1], e[2], low ? 5 : 10, 4, 15, '#55504b', 0.42); return;
      case 'twg':
        if (q) return; i = k.guns[e[2]]; snd('twmount', i.x, i.y, e[3], 0.8);
        if (e[1] === me) PA.HUD.toast(e[3] ? '重機槍：按住攻擊開火，' + (low ? '點「離開機槍」' : '按 F ') + '離開' : '離開機槍', '#d9c48a'); return;
      case 'twh': if (q) return; i = k.guns[e[1]]; snd(e[2] ? 'twhiss' : 'twcool', i.x, i.y, undefined, 0.9, 520); if (e[2]) smoke(i.x + Math.cos(S.guns[e[1]].aim) * 15, i.y + Math.sin(S.guns[e[1]].aim) * 15, low ? 5 : 11, 2, 9, '#e4e1d8', 0.55); if (S.seat === e[1]) PA.HUD.toast(e[2] ? '槍管過熱！停火 ' + k.gun.cool + ' 秒' : '槍管冷卻好了', e[2] ? '#ff7a4a' : '#d9c48a'); return;
    }
  }
  // 重機槍開火（['shot', …] 的那一發）：火光、彈殼、後座。子彈本身照一般的子彈飛
  function onShot(id, x, y, a, t) {
    var k = K(), i, g; if (!k) return; for (i = 0; i < k.guns.length; i++) if (Math.abs(k.guns[i].mx - x) < 4) g = S.guns[i]; if (!g) return; g.flash = t; if (id !== Net().myId) g.aim = a;
    snd('twgun', x, y, undefined, id === Net().myId ? 0.85 : 0.7, 640); if (((S.tick = S.tick + 1) & (touchy() ? 3 : 1)) === 0) PA.FX.casing(x - Math.cos(a) * 20, y - Math.sin(a) * 20, a); if (id === Net().myId) PA.FX.shake(0.9, 0.07);
  }
  // 被機槍、炮彈、鐵絲網傷到：一秒二十下，數字合併、血和聲音都少一點。處理了回傳 true
  function onHit(e, t, kind, mine, toMe) {
    var id = e[1], dmg = e[3], x = e[4], y = e[5], dir = e[6], res = e[8], n, c = toMe ? '#ff5a5f' : '#ffd98a';
    if (!K() || (kind !== 'heavymg' && kind !== 'mortar' && kind !== 'barbwire')) return false;
    if (kind === 'mortar') {
      if (dmg > 0) { PA.FX.blood(x, y, dir, Math.min(2.4, dmg / 22), true); PA.FX.impact(x, y, dir, Math.min(1.8, 0.7 + dmg / 50)); if (toMe || mine) PA.FX.dmg(x, y - 4, dmg + '!', toMe ? '#ff5a5f' : '#ffae4a', 1.7); } if (e[12] > 0) PA.FX.armor(x, y, dir);
      if (toMe) { PA.FX.shake(Math.min(14, 5 + dmg / 7), 0.3); snd('hurt'); PA.HUD.hurt(dmg); } return true;
    }
    if (res === 2) { if (Math.random() < 0.5) PA.FX.sparks(x, y, dir + Math.PI, 2, '#ffe0a0'); if (Math.random() < 0.3) snd('wall', x, y, undefined, 0.5); return true; }
    if (Math.random() < (touchy() ? 0.25 : 0.5)) PA.FX.blood(x, y, dir, kind === 'barbwire' ? 0.25 : 0.4, false);
    if (toMe) { if (t - (S.hurtT || -9) > 0.16) { S.hurtT = t; if (kind === 'heavymg') PA.FX.shake(1.8, 0.1); snd(kind === 'barbwire' ? 'twsnag' : 'hit', x, y, 10, 0.5); } PA.HUD.hurt(dmg); } else if (mine && Math.random() < 0.4) snd('hit', x, y, 10, 0.35);
    if (!(toMe || mine)) return true; n = S.num[id + kind];
    if (n && n.o && t - n.t < 0.35 && t - n.t0 < 1.2) { n.sum += dmg; n.t = t; n.o.text = String(n.sum); n.o.age = Math.min(n.o.age, 0.12); n.o.x = x; } else S.num[id + kind] = { sum: dmg, t: t, t0: t, o: PA.FX.dmg(x, y - 2, String(dmg), c, 1) };
    return true;
  }

  // ------------------------------------------------------------------ 小地圖：戰壕亮一點、鐵絲網和無人區分得出來
  function tint(x, y) { var c = PA.MAP.tiles[Math.floor(y / T)]; c = c && c[Math.floor(x / T)]; return c === 'k' ? '#4a3d30' : c === 'l' ? '#8a7350' : c === 'w' ? ((((x >> 3) + (y >> 3)) & 1) ? '#767b80' : '#2c2824') : c === 'n' || c === 'p' ? '#26221f' : '#332d27'; }
  function drawMap(g, X, Y, s, t) {
    var k = K(); if (!k) return; g.fillStyle = '#696d58'; g.fillRect(Math.round(X(k.tank.x - k.tank.w / 2)), Math.round(Y(k.tank.y - k.tank.h / 2)), Math.max(3, Math.round(X(k.tank.w) - X(0))), Math.max(2, Math.round(Y(k.tank.h) - Y(0))));
    k.guns.forEach(function (G, i) { var q = S.guns[i], f = i ? -1 : 1, x = Math.round(X(G.x)), y = Math.round(Y(G.y)); g.fillStyle = q.hot > 0 ? '#ff4a2c' : q.by ? '#ffae4a' : '#d9c48a'; g.fillRect(x - s, y - s, 2 * s, 2 * s); g.fillRect(f > 0 ? x : x - 3 * s, y - Math.ceil(s / 2), 3 * s, s); });
    rings.forEach(function (o) { var r = Math.max(2 * s, Math.round(X(20) - X(0))); g.fillStyle = (Math.floor(t * 8) & 1) ? '#ff5a3a' : '#a82a20'; g.fillRect(Math.round(X(o.x)) - r, Math.round(Y(o.y)) - r, 2 * r, s); g.fillRect(Math.round(X(o.x)) - r, Math.round(Y(o.y)) + r - s, 2 * r, s); g.fillRect(Math.round(X(o.x)) - r, Math.round(Y(o.y)) - r, s, 2 * r); g.fillRect(Math.round(X(o.x)) + r - s, Math.round(Y(o.y)) - r, s, 2 * r); });
  }

  function reset() { S = fresh(); bits.length = rings.length = blasts.length = 0; if (K()) PA.MAP.war.cut(PA.MAP.war.base); else if (cache && PA.Audio && PA.Audio.ambient) PA.Audio.ambient(null); }
  function guard(name, f, d) { return function () { try { return f.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('Trench.' + name, err); } return d; } }; }
  PA.Trench = {
    get on() { return !!K(); }, myAim: null, layer: layer, ground: guard('ground', ground), over: guard('over', over), hud: guard('hud', hud), update: guard('update', update), onEvent: guard('onEvent', onEvent), onShot: guard('onShot', onShot), onHit: guard('onHit', onHit, false),
    sync: guard('sync', sync), gate: gate, aim: aim, mans: mans, prompt: guard('prompt', prompt, null), tint: tint, drawMap: guard('drawMap', drawMap), reset: guard('reset', reset),
    state: function () { return S; }, rings: rings, blasts: blasts, bits: bits, calls: { get errors() { return Object.keys(errSeen); } }
  };
})();
