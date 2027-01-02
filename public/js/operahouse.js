/*
 * PIXEL ARENA - 歌劇院（V0.54）的畫面和聲音（PA.OperaHouse）：地圖、水晶燈、布幕、半邊面具
 *
 * 規則、事件和快照的格式在 server/opera.js 開頭；像素圖在 operaart.js。只有 PA.MAP.opera 有東西的時候有作用。
 *   sprites.js  mapLayer() → layer()；itemIcon(6) → itemIcon()
 *   render.js   draw()：地圖之後 ground()（燭火、變暗、影子、殘骸）、最上層 over()（布幕、水晶燈、碎片、耐久條）；drawPlayer() → face()；drawBars() → bars()；名字 → hides()
 *   game.js     lm*／hf* 事件 → onEvent()；每一幀 → update()；resetWorld → reset()
 *   net.js      快照的 lm、lar → Net.lm、Net.lar；殘骸擋不擋人（移動預測要用）→ wreckage()
 * 每一格圖第一次用到才算、存成小畫布；進到這張地圖之後每幾幀先算好一張（warm），掉下來的那一刻不用當場算——手機也不會頓。
 */
(function () {
  'use strict';
  var PA = window.PA, A = PA.OperaArt, View = PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H }, TAU = Math.PI * 2;
  var store = {}, errSeen = {}, cache = null, warmL = null, warmN = 0, bits = [], S = null;
  function Net() { return PA.Net; }
  function K() { return PA.MAP && PA.MAP.opera ? PA.MAP.opera.lamp : null; }
  function fresh() { return { ph: -1, hp: 200, at: 0, wreck: 0, wk: false, fall: -9, land: -9, dark: 0, hit: -9, creak: 0, snap: -9, blink: 0, down: -9, tink: 0 }; }
  S = fresh();
  function canvas(P) { var c = document.createElement('canvas'), g, im; c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); c.ax = P.ax || 0; c.ay = P.ay || 0; return c; }
  function img(k, f) { return store[k] || (store[k] = canvas(f())); }
  function put(g, I, x, y) { g.drawImage(I, Math.round(x) - I.ax, Math.round(y) - I.ay); }
  function seen(x, y, m) { var f = PA.FX; return f && f.seen ? f.seen(x, y, m) : true; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }

  function lampImg(f, lit, lack) { return img('l' + [f, lit, lack], function () { return A.lamp(f, { lit: lit, lack: lack }); }); }
  function dropImg(f) { return img('d' + f, function () { return A.drop(f); }); }
  function downImg(f) { return img('w' + f, function () { return A.lamp(f & 3, { grow: 1.16 - f * 0.027, lit: f / 6 }); }); }
  function shadowImg(f) { return img('s' + f, function () { return A.shadow(f); }); }
  function burstImg(f) { return img('b' + f, function () { return A.burst(f); }); }
  function floorImg(k) { return img('f' + k, function () { return A.floor(k, 168); }); }
  function wreckImg() { return img('k', A.wreck); }
  function glintImg(f) { return img('g' + f, function () { return A.glint(f); }); }
  function shardImg(n, f) { return img('h' + n + f, function () { return A.shard(n, f); }); }
  function curtainImg(v, f) { return img('c' + v.h + f, function () { return A.curtain(v.w, v.h, f * 3); }); }
  function faceImg(dir, k, full) { return img('m' + [dir, k, full ? 1 : 0], function () { return A.maskFace(dir, k, full); }); }
  function bitImg(n, f) { return img('p' + n + f, function () { return A.maskBit(n, f); }); }

  // 進到這張地圖：每兩幀先算好一張（一共 60 幾張，大約兩三秒）
  function warmUp() {
    if (!warmL) {
      warmL = []; var i, j;
      warmL.push(function () { darkImg(); }, wreckImg); for (i = 0; i < 8; i++) { warmL.push(burstImg.bind(null, i), dropImg.bind(null, i), shadowImg.bind(null, i)); } for (i = 0; i < 4; i++) { warmL.push(floorImg.bind(null, i), glintImg.bind(null, i)); for (j = 0; j < 6; j++) warmL.push(shardImg.bind(null, i, j)); }
      for (i = 0; i < 7; i++) warmL.push(downImg.bind(null, i)); for (i = 0; i < 4; i++) warmL.push(lampImg.bind(null, i, 1, 0), lampImg.bind(null, i, 1, 0.2), lampImg.bind(null, i, 0.5, 0.35), lampImg.bind(null, i, 0, 0.35)); for (i = 0; i < 6; i++) for (j = 0; j < 4; j++) warmL.push(bitImg.bind(null, i, j));
    }
    if (warmL.length && ++warmN % 2 === 0) warmL.shift()();
  }

  // ------------------------------------------------------------------ 地圖
  function layer(map) { if (!cache || cache.src !== map) { var P = A.paint(map); cache = { src: map, canvas: canvas(P), candles: P.candles, dark: null }; } return cache.canvas; }
  function darkImg() { if (!cache) layer(PA.MAP); if (!cache.dark) { var P = A.dark(cache.src); cache.dark = canvas(P); cache.dark.x = P.x; cache.dark.y = P.y; } return cache.dark; }
  function itemIcon() { return img('it' + (Math.floor(performance.now() / 130) % 14 < 6 ? Math.floor(performance.now() / 130) % 14 : 0), function () { return A.maskItem(Math.floor(performance.now() / 130) % 14 < 6 ? Math.floor(performance.now() / 130) % 14 : 0); }); }

  // 殘骸擋不擋人：移動預測要和伺服器一樣（net.js 收到快照就叫）
  function wreckage() {
    var L = Net().lm, m = PA.MAP, on = !!(L && L[3] > 0); if (!m || !m.opera || S.wk === on) return; S.wk = on;
    m.doors.forEach(function (d) { if (d.type === 'wreck') m.setDoor(d.id, !on); });
  }

  // ------------------------------------------------------------------ 碎片
  // k 0 玻璃（落地會彈一下、停住、閃一下）、1 面具的碎片、2 火星
  function bit(x, y, z, vx, vy, vz, dur, k, n) { if (bits.length < (touchy() ? 90 : 190)) bits.push({ x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, t: 0, dur: dur, k: k, n: n, f: Math.random() * 6, s: 6 + Math.random() * 9 }); }
  function tinkle(n, r) { var L = K(), i, a; for (i = 0; i < n; i++) { a = Math.random() * TAU; bit(L.x + Math.cos(a) * r * (0.4 + Math.random() * 0.6), L.y + Math.sin(a) * r * (0.4 + Math.random() * 0.6), 34, Math.cos(a) * 10, Math.sin(a) * 10, 6, 0.8 + Math.random() * 0.5, 0, 2 + (Math.random() * 2 | 0)); } }

  // ------------------------------------------------------------------ 每一幀
  function update(dt, t) {
    var L = K(), N = Net().lm, i, b, w = 0, au = PA.Audio; if (!L) { if (bits.length) bits.length = 0; return; }
    warmUp();
    if (N && N !== S.src) {
      S.src = N; S.ph = N[0]; S.hp = N[1]; S.at = t + N[2]; S.wreck = N[3] > 0 ? t + N[3] : 0;
      if (S.ph === 1 && t - S.fall > 2) S.fall = t; if (S.ph === 3 && t - S.down > L.lower + 1) S.down = t - (L.lower - N[2]);
    }
    var off = S.ph === 2 || S.ph === 1 && t - S.fall > 0.2 || S.ph === 3 && t - S.down < L.lower * 0.6, flick = S.ph === 0 && S.hp <= L.hp * L.snap && Math.sin(t * 23) + Math.sin(t * 41.3) > 1.1;
    S.dark += Math.max(-dt * 0.7, Math.min(dt * 5, (off ? 1 : flick ? 0.45 : 0) - S.dark));
    if (S.ph === 0 && S.hp <= L.hp * L.sway) {             // 搖晃：吱嘎聲、零星的碎玻璃
      if (t > S.creak) { S.creak = t + (S.hp <= L.hp * L.snap ? 0.8 : 1.5) + Math.random() * 0.6; if (au) au.play('lampcreak', L.x, L.y, S.hp <= L.hp * L.snap ? 1 : 0, 0.9, 640); }
      if (t > S.tink) { S.tink = t + (S.hp <= L.hp * L.snap ? 0.25 : 0.7) + Math.random() * 0.4; if (seen(L.x, L.y, 40)) tinkle(1, 40); }
    }
    for (i = 0; i < bits.length; i++) {
      b = bits[i]; b.t += dt; if (b.t >= b.dur) continue; b.x += b.vx * dt; b.y += b.vy * dt; b.vz -= 260 * dt; b.z += b.vz * dt; b.f += b.s * dt;
      if (b.z < 0) { b.z = 0; if (b.vz < -60) { b.vz *= -0.35; b.vx *= 0.5; b.vy *= 0.5; } else { b.vz = 0; b.vx *= Math.max(0, 1 - 9 * dt); b.vy *= Math.max(0, 1 - 9 * dt); b.s *= Math.max(0, 1 - 9 * dt); } }
      bits[w++] = b;
    }
    bits.length = w;
  }

  function ground(g, cam, vw, vh, now) {
    var L = K(); if (!L || !cache) return; var i, c = cache.candles, f = Math.floor(now * 7), q, D, sx, sy, x1, y1, age;
    for (i = 0; i < c.length; i++) { q = c[i]; if (q[0] < cam.x || q[1] < cam.y || q[0] > cam.x + vw || q[1] > cam.y + vh) continue; if ((i * 5 + f) % 7 < 2) { g.fillStyle = '#ffb648'; g.fillRect(q[0], q[1] - 2, 1, 1); } if ((i * 3 + f) % 5 === 0) { g.fillStyle = '#ffe09a'; g.fillRect(q[0] - 1, q[1], 3, 1); } }
    if (S.dark > 0.02) { D = darkImg(); sx = Math.max(0, cam.x - D.x); sy = Math.max(0, cam.y - D.y); x1 = Math.min(D.width, cam.x + vw - D.x); y1 = Math.min(D.height, cam.y + vh - D.y); if (x1 > sx && y1 > sy) { g.globalAlpha = Math.min(1, S.dark); g.drawImage(D, sx, sy, x1 - sx, y1 - sy, D.x + sx, D.y + sy, x1 - sx, y1 - sy); g.globalAlpha = 1; } }
    if (Math.abs(L.x - cam.x - vw / 2) > vw / 2 + 175 || Math.abs(L.y - cam.y - vh / 2) > vh / 2 + 175) return;
    age = now - S.land; if (age >= 0.05 && age < 14) { put(g, floorImg(age < 6 ? 0 : age < 9 ? 1 : age < 12 ? 2 : 3), L.x, L.y); }
    if (S.wreck > now || S.ph === 2 && age < 0.3) put(g, wreckImg(), L.x, L.y);
    if (S.ph === 1) {                                      // 影子快速變大
      q = Math.max(0, Math.min(7, Math.floor((now - S.fall) / L.fall * 8))); put(g, shadowImg(q), L.x, L.y);
      if ((Math.floor(now * 16) & 1) === 0) { g.fillStyle = '#ff5a4a'; PA.FX.pring(g, L.x, L.y, L.hitR); }
    } else if (S.ph === 0) { g.globalAlpha = 0.5; put(g, shadowImg(1), L.x, L.y); g.globalAlpha = 1; }
    else if (S.ph === 3) { q = Math.max(0, Math.min(1, (now - S.down) / L.lower)); g.globalAlpha = 0.15 + q * 0.35; put(g, shadowImg(q < 0.5 ? 0 : 1), L.x, L.y); g.globalAlpha = 1; }
  }

  function over(g, cam, vw, vh, now, self) {
    var L = K(); if (!L) return; var i, v, b, q, ox, oy, near, lack, lit, f = Math.floor(now * 6) & 3, age;
    for (i = 0; i < PA.MAP.veils.length; i++) { v = PA.MAP.veils[i]; if (v.x > cam.x + vw || v.x + v.w < cam.x || v.y > cam.y + vh || v.y + v.h < cam.y) continue; put(g, curtainImg(v, Math.floor(now * 3 + i) & 3), v.x, v.y); }
    var inV = Math.abs(L.x - cam.x - vw / 2) < vw / 2 + 170 && Math.abs(L.y - cam.y - vh / 2) < vh / 2 + 170;
    if (inV) {
      near = self && self.alive && Math.hypot(self.x - L.x, self.y - L.y) < 64;
      if (S.ph === 0) {
        q = S.hp / L.hp; ox = oy = 0; if (q <= L.snap) { ox = Math.round(Math.sin(now * 5.2) * 4); oy = Math.round(Math.cos(now * 3.7) * 2); } else if (q <= L.sway) { ox = Math.round(Math.sin(now * 3.1) * 2); oy = Math.round(Math.cos(now * 2.3)); }
        if (now - S.hit < 0.12) { ox += (Math.floor(now * 40) & 1) * 2 - 1; }
        lack = q > L.sway ? 0 : q > L.snap ? 0.2 : 0.35; lit = q > L.snap ? 1 : (S.dark > 0.2 ? 0 : 0.5); if (lack === 0.2) lit = 1;
        g.globalAlpha = near ? 0.5 : 0.92; put(g, lampImg(f, lit, lack), L.x + ox, L.y + oy); g.globalAlpha = 1;
      } else if (S.ph === 1) { q = Math.max(0, Math.min(7, Math.floor((now - S.fall) / L.fall * 8))); g.globalAlpha = 0.95; put(g, dropImg(q), L.x, L.y); g.globalAlpha = 1; }
      else if (S.ph === 3) { q = Math.max(0, Math.min(1, (now - S.down) / L.lower)); g.globalAlpha = (near ? 0.5 : 1) * (0.25 + q * 0.65); put(g, downImg(Math.min(6, Math.floor(q * 7))), L.x, L.y); g.globalAlpha = 1; }
      age = now - S.land; if (age >= 0 && age < 0.48) put(g, burstImg(Math.min(7, Math.floor(age / 0.06))), L.x, L.y);
      if (age > 0.3 && age < 13) for (i = 0; i < (age < 5 ? 26 : age < 9 ? 14 : 6); i++) {      // 地上碎片的反光：東一點西一點，越來越少
        q = now * 2.2 + i * 0.37; b = q % 1; if (b > 0.42) continue; var s1 = Math.sin((Math.floor(q) * 57 + i * 131) * 12.9898) * 43758.5453, s2 = Math.sin((Math.floor(q) * 91 + i * 17) * 78.233) * 12578.1459; s1 -= Math.floor(s1); s2 -= Math.floor(s2);
        put(g, glintImg(Math.min(3, Math.floor(b / 0.105))), L.x + Math.cos(s1 * TAU) * (18 + s2 * 140), L.y + Math.sin(s1 * TAU) * (18 + s2 * 140));
      }
    }
    for (i = 0; i < bits.length; i++) {
      b = bits[i]; if (b.x < cam.x - 8 || b.x > cam.x + vw + 8 || b.y - b.z < cam.y - 8 || b.y - b.z > cam.y + vh + 8 || (b.dur - b.t < 0.4 && (Math.floor(now * 20 + b.n) & 1))) continue;
      if (b.k === 0) put(g, shardImg(b.n, ((b.f | 0) % 6 + 6) % 6), b.x, b.y - b.z); else if (b.k === 1) put(g, bitImg(b.n % 6, (b.f | 0) & 3), b.x, b.y - b.z); else { g.fillStyle = b.t < b.dur * 0.4 ? '#ffe09a' : '#ffb648'; g.fillRect(Math.round(b.x), Math.round(b.y - b.z), 1, 1); }
    }
    if (inV) bar(g, L, now);
  }
  // 耐久條：在燈的上面，大家都看得到。一半、四分之一的地方有刻度
  function bar(g, L, now) {
    var x = Math.round(L.x) - 24, y = Math.round(L.y) - A.LR - 13, k = S.ph === 0 ? S.hp / L.hp : 0; if (S.ph !== 0) return;
    g.fillStyle = '#14121c'; g.fillRect(x - 1, y - 1, 50, 6); g.fillStyle = '#3a2630'; g.fillRect(x, y, 48, 4);
    g.fillStyle = now - S.hit < 0.1 ? '#fffaf0' : k > L.sway ? '#f3d27c' : k > L.snap ? '#ff9a3c' : ((Math.floor(now * 7) & 1) ? '#ff4a3c' : '#a8202a'); g.fillRect(x, y, Math.max(k > 0 ? 1 : 0, Math.round(48 * k)), 4);
    g.fillStyle = '#14121c'; g.fillRect(x + 12, y, 1, 4); g.fillRect(x + 24, y, 1, 4); g.fillStyle = '#a5782f'; g.fillRect(x - 2, y - 2, 52, 1);
  }
  // 畫面上方的小條：燈不在畫面裡的時候也看得到耐久（和再幾秒換新的）。(cx, y) = 中間上緣
  function hudBar(og, k, w, now) {
    var L = K(), N = Net(); if (!L || S.ph < 0 || !N.match || N.match.state !== 1) return; var u = Math.max(1, Math.round(k)), cv = img('hi' + (S.ph === 0 ? 1 : 0), function () { return A.lampIcon(S.ph === 0); }), W = 44 * u, H = 4 * u, x = Math.round(w / 2 - (W + 16 * u) / 2), y = Math.round(place(k)), q = S.hp / L.hp, col;
    og.imageSmoothingEnabled = false; og.drawImage(cv, x, y, 13 * u, 11 * u); x += 16 * u; y += 4 * u;
    og.fillStyle = 'rgba(20,18,28,0.85)'; og.fillRect(x - u, y - u, W + 2 * u, H + 2 * u); og.fillStyle = '#3a2630'; og.fillRect(x, y, W, H);
    if (S.ph === 0) { col = q > L.sway ? '#f3d27c' : q > L.snap ? '#ff9a3c' : ((Math.floor(now * 7) & 1) ? '#ff4a3c' : '#a8202a'); og.fillStyle = col; og.fillRect(x, y, Math.round(W * q), H); og.fillStyle = '#14121c'; og.fillRect(x + W / 4, y, Math.max(1, u >> 1), H); og.fillRect(x + W / 2, y, Math.max(1, u >> 1), H); }
    else if (S.ph === 2) { og.fillStyle = '#6b5a78'; og.fillRect(x, y, Math.round(W * (1 - Math.max(0, S.at - now) / L.back)), H); } else if (S.ph === 1) { og.fillStyle = '#ff4a3c'; og.fillRect(x, y, W, H); }
  }
  // 上方中間的面板（分數、波數、Boss 血條…）底下。量版面很花時間，半秒量一次
  var topB = 0, topT = 0;
  function place(k) { var n0 = performance.now(); if (n0 - topT > 500) { topT = n0; topB = measure(); } return topB + Math.max(6, k * 3); }
  PA.OperaPlace = place;
  function measure() { var a = ['hud-score', 'hud-clash', 'hud-ctf', 'hud-boss', 'hud-wave', 'hud-toast'], i, e, b = 0, r, base = document.getElementById('overlay') || null, t0 = base && base.getBoundingClientRect ? base.getBoundingClientRect().top : 0; for (i = 0; i < a.length; i++) { e = document.getElementById(a[i]); if (e && e.getBoundingClientRect && !(e.classList && e.classList.contains('hidden'))) { r = e.getBoundingClientRect(); if (r.height > 0 && r.top < 90 && r.left < window.innerWidth / 2 + 60 && r.right > window.innerWidth / 2 - 60) b = Math.max(b, (r.bottom - t0) * (window.devicePixelRatio || 1)); } } return b; }

  // ------------------------------------------------------------------ 半邊面具
  function larOf(id) { var l = Net().lar, i; if (l) for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function hides(e) { var q = Net().lar && larOf(e.id); return !!q && q[1] === 1; }
  // 戴在臉上：頭在哪裡照頭飾的那一套（heist.js 的 headAt）
  function face(g, e, v, now, x, y, ch, pose, dir) {
    if (!Net().lar || !larOf(e.id)) return; var h = PA.Heist && PA.Heist.headAt ? PA.Heist.headAt(e, ch, x, y, dir, pose) : [x, y, 1], full = !!PA.CHARACTERS.at(e.ch || 0).mask, d = dir;
    if (ch.stand) { put(g, faceImg(2, 1.35, full), h[0], h[1]); return; }
    put(g, faceImg(d, Math.round(h[2] * ((ch.cell || 16) >= 80 ? 1.3 : 0.92) * 20) / 20, full), h[0], h[1]);
    if ((now * 0.7 + e.id * 0.37) % 1 < 0.12) put(g, glintImg(Math.floor((now * 0.7 + e.id * 0.37) % 1 / 0.03)), h[0] + Math.cos(d * Math.PI / 4 + 0.7) * 4, h[1] + Math.sin(d * Math.PI / 4 + 0.7) * 4);      // 偶爾反光一下
  }
  // 血條的位置：看不到狀態的人只有一個面具記號；自己和隊友在血條上面多一條白的（還擋得掉多少）
  function bars(g, e, x, y) {
    var q = Net().lar && larOf(e.id); if (!q) return false;
    if (q[1] === 1) { put(g, img('mk', A.maskMark), x, y - 12); return true; }
    var up = PA.CHARACTERS.at(e.ch || 0).overflow || (e.me && Net().me && Net().me.ar > 0) ? 19 : 16; g.fillStyle = '#14121c'; g.fillRect(x - 7, y - up - 1, 14, 3); g.fillStyle = '#fffaf0'; g.fillRect(x - 6, y - up, Math.max(1, Math.round(12 * q[2] / PA.MAP.opera.mask.armor)), 1); return false;
  }

  // ------------------------------------------------------------------ 事件
  function onEvent(e, t, ctx) {
    var L = K(), au = PA.Audio, FX = PA.FX, me = Net().myId, q = ctx.quiet, p, i, a, d, self, n; if (!L) return;
    switch (e[0]) {
      case 'lmh':
        d = S.hp; S.hp = e[2]; S.hit = t; if (q) return; if (au) au.play('lamphit', L.x, L.y, undefined, 0.8, 640); if (seen(L.x, L.y, 40)) tinkle(2, 42);
        if (d > L.hp * L.snap && e[2] <= L.hp * L.snap && e[2] > 0) { S.snap = t; if (au) au.play('lampsnap', L.x, L.y, undefined, 1, 900); if (seen(L.x, L.y, 60)) { tinkle(12, 42); FX.shake(2.5, 0.25); } }
        else if (d > L.hp * L.sway && e[2] <= L.hp * L.sway && seen(L.x, L.y, 40)) tinkle(6, 42);
        return;
      case 'lmf': S.ph = 1; S.fall = t; S.at = t + L.fall; if (!q && au) au.play('lampfall', L.x, L.y, undefined, 1, 1100); return;
      case 'lmc':
        S.ph = 2; S.land = t; S.wreck = t + L.wreck; S.at = t + L.back; S.dark = 1; if (q) return;
        self = ctx.entOf(me); d = self ? Math.hypot(self.x - L.x, self.y - L.y) : 400; if (au) au.play('lampcrash', L.x, L.y, touchy() ? 1 : 0, 1.3, 2200);
        FX.shake(Math.max(3, 15 * (1 - d / 800)), 1.05); if (d < 260 && FX.hitstop) FX.hitstop(0.07);
        n = touchy() ? 60 : 130; if (seen(L.x, L.y, 200)) { for (i = 0; i < n; i++) { a = Math.random() * TAU; var sp = 60 + Math.random() * 230; bit(L.x + Math.cos(a) * 12, L.y + Math.sin(a) * 12, 4 + Math.random() * 14, Math.cos(a) * sp, Math.sin(a) * sp, 40 + Math.random() * 130, 1.6 + Math.random() * 2.2, 0, Math.random() * 4 | 0); } for (i = 0; i < 26; i++) { a = Math.random() * TAU; bit(L.x, L.y, 10, Math.cos(a) * 140 * Math.random(), Math.sin(a) * 140 * Math.random(), 90 * Math.random(), 0.5 + Math.random() * 0.7, 2, 0); } if (FX.dust) FX.dust(L.x, L.y, touchy() ? 10 : 26, 170); }
        if (e[4].indexOf(me) >= 0) ctx.HUD.toast('你被水晶燈砸中了', '#ff6b70', 'kill'); else if (e[1] === me && e[4].length) ctx.HUD.toast('水晶燈砸中了 ' + e[4].length + ' 個人！', '#f3d27c', 'kill');
        return;
      case 'lmw': S.wreck = 0; return;
      case 'lmn': S.ph = 3; S.down = t; S.at = t + L.lower; if (!q && au) au.play('lampdown', L.x, L.y, undefined, 0.8, 900); return;
      case 'hfg':
        p = ctx.posOf(e[1]); if (!q && p) { FX.sparkle(p.x, p.y, '#fffaf0'); if (au) au.play('maskon', p.x, p.y, undefined, e[1] === me ? 1 : 0.7); }
        if (e[1] === me) ctx.HUD.toast((e[2] ? '兩張面具合成了一整張' : '半邊面具') + '　特殊護甲 30，敵人看不到你的狀態', '#fffaf0'); return;
      case 'hfh': if (!q && seen(e[2], e[3])) { for (i = 0; i < 3; i++) bit(e[2], e[3], 10, (Math.random() - 0.5) * 70, (Math.random() - 0.5) * 70, 40, 0.4, 1, i); if (au) au.play('maskhit', e[2], e[3]); } return;
      case 'hfb':
        if (!q && seen(e[2], e[3])) { for (i = 0; i < 12; i++) { a = i / 12 * TAU; bit(e[2] + Math.cos(a) * 3, e[3] + Math.sin(a) * 3, 10, Math.cos(a) * 62, Math.sin(a) * 62, 50 + Math.random() * 40, 1 + Math.random() * 0.6, 1, i); } FX.ring(e[2], e[3], 3, 16, 0.22, '#fffaf0'); if (au) au.play('maskoff', e[2], e[3]); }
        if (e[1] === me) ctx.HUD.toast('面具碎了，敵人看得到你的狀態了', '#ffb13b');
    }
  }
  function reset() { bits.length = 0; S = fresh(); S.wk = null; wreckage(); }

  function guard(name, f, d) { return function () { try { return f.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('OperaHouse.' + name, err); } return d; } }; }
  PA.OperaHouse = {
    get on() { return !!K(); }, layer: layer, itemIcon: itemIcon, ground: guard('ground', ground), over: guard('over', over), hudBar: guard('hudBar', hudBar), face: guard('face', face), bars: guard('bars', bars, false), hides: guard('hides', hides, false),
    onEvent: guard('onEvent', onEvent), update: guard('update', update), reset: guard('reset', reset), wreckage: guard('wreckage', wreckage), calls: { get errors() { return Object.keys(errSeen); } }, state: function () { return S; }, bits: bits
  };
})();
