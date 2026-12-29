/*
 * PIXEL ARENA - 溫迪戈「無止境的飢餓」第 4 級的特效（V0.61，PA.Ruin）：黑紅色的毀滅之戟、食人巫術的爪痕
 *
 * 前三級照舊是冰藍色（effects.js 的 frost*、spear*）。是不是第 4 級看 shared/characters.js 的 hurlRuin，不看角色名字。
 *   quartet.js  舉著長戟蓄力 → wind()      render.js  drawFrosts → fog()、planted()；drawSpears → sway()、coil()；地面 ground()；最上層 top()
 *   game.js     cs 事件 → launch()、claw()；hl 事件 → land()、pull()、caught()；飛行中每一幀 trail()；打中人 pierce()；每一幀 update()；換地圖 reset()
 * 全部是一個像素一個像素畫的；同時存在的東西都有上限，手機減半。
 */
(function () {
  'use strict';
  var PA = window.PA, TAU = Math.PI * 2, K = ['#ffc2b8', '#ff4a4a', '#c8102e', '#7d0f1f', '#3d0a14', '#120509'], parts = [], ribbons = [], waves = [], cracks = [], claws = [], errSeen = {}, clock = 0;
  function FX() { return PA.FX; }
  function low() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')) || (PA.Settings && PA.Settings.data && PA.Settings.data.quality === 'low'); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function hash(a, b) { var s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }
  function seen(x, y) { return !FX().seen || FX().seen(x, y, 40); }
  function dot(g, x, y, c, w) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w || 1, w || 1); }
  function part(x, y, vx, vy, dur, c, w, k) { if (parts.length < (low() ? 110 : 260)) parts.push({ x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: c, w: w || 1, k: k || 0 }); }
  function of(c, lv) { return !!(c && c.hunger && PA.CHARACTERS.hungerMods(c.hunger, lv).hurlRuin); }

  // ------------------------------------------------------------------ 蓄力：能量從手臂爬上戟桿，光被吸過去
  // w = 握把 { x, y, a }、tip = 戟尖、(x, y) = 身體中心、k = 蓄了幾成
  function wind(g, e, w, tip, x, y, k, now) {
    var i, s, q, px, py, n, dx = tip[0] - w.x, dy = tip[1] - w.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    for (s = 0; s < 3; s++) {                                // 手臂上的三條：從肩膀爬到手
      n = 12; for (i = 0; i <= n * Math.min(1, k * 3); i++) { q = i / n; px = x + (w.x - x) * q + Math.sin(now * 11 + i * 0.9 + s * 2.1) * 2.4; py = y - 3 + (w.y - y + 3) * q + Math.cos(now * 9 + i * 0.8 + s * 1.7) * 2; dot(g, px, py, (i + s + Math.floor(now * 14)) % 5 ? K[3 + (s & 1)] : K[1], 2); }
    }
    var up = Math.max(0, Math.min(1, (k - 0.2) / 0.65)); n = Math.round(L);
    for (s = 0; s < 2; s++) for (i = 0; i < n * up; i++) { q = Math.sin(i * 0.34 - now * 13 + s * Math.PI) * (2.5 + 1.5 * k); px = w.x + dx * i / n + nx * q; py = w.y + dy * i / n + ny * q; dot(g, px, py, i % 7 === Math.floor(now * 20) % 7 ? K[1] : (s ? K[5] : K[2]), i % 3 ? 1 : 2); }
    var R = 2 + Math.round(3 * k + Math.sin(now * 18)); g.fillStyle = K[5]; FX().pdisc(g, tip[0], tip[1], R + 1); g.fillStyle = K[2]; FX().pring(g, tip[0], tip[1], R + 1); dot(g, tip[0], tip[1], K[0]);
    if (Math.random() < (low() ? 0.4 : 0.9)) { var a = rnd(0, TAU), d = rnd(26, 52), t = rnd(0.25, 0.4); part(tip[0] + Math.cos(a) * d, tip[1] + Math.sin(a) * d, -Math.cos(a) * d / t, -Math.sin(a) * d / t, t, Math.random() < 0.5 ? K[1] : '#d8cfc4', 1); }      // 周圍的光被吸過去
  }
  // ------------------------------------------------------------------ 飛行：扭動、螺旋、尾跡
  function sway(now, id) { return Math.sin(now * 23 + id) * 0.09 + Math.sin(now * 37 + id * 2) * 0.05; }
  function coil(g, x, y, a, now, front) {
    var L = 27, i, q, c = Math.cos(a), s = Math.sin(a), k; for (k = 0; k < 3; k++) for (i = -L; i <= L; i++) { q = i * 0.3 - now * 26 + k * TAU / 3; if ((Math.cos(q) > 0) !== !!front) continue; var r = Math.sin(q) * (6 + 2 * Math.sin(now * 9 + i * 0.12)); dot(g, x + c * i - s * r, y + s * i + c * r, k === 0 ? K[5] : (i + k) % 6 ? K[2] : K[1], (i + k) % 4 ? 1 : 2); }
  }
  function trail(x, y, dir, from) {
    if (!from) return; if (from.ruX === undefined || Math.hypot(x - from.ruX, y - from.ruY) > 7) { if (ribbons.length > (low() ? 70 : 150)) ribbons.shift(); ribbons.push({ x: x, y: y, a: dir, t: 0, dur: 1.5, n: ribbons.length + Math.random() * 9, x0: from.ruX === undefined ? x : from.ruX, y0: from.ruY === undefined ? y : from.ruY }); from.ruX = x; from.ruY = y; }
    if (seen(x, y)) part(x + rnd(-6, 6), y + rnd(-6, 6), -Math.cos(dir) * rnd(10, 50) + rnd(-20, 20), -Math.sin(dir) * rnd(10, 50) + rnd(-20, 20), rnd(0.3, 0.7), K[1 + (Math.random() * 4 | 0)], Math.random() < 0.4 ? 2 : 1);
  }
  function launch(x, y, dir) { var i, a; waves.push({ x: x, y: y, r: 26, t: 0, dur: 0.25, thin: 1 }); if (seen(x, y)) for (i = 0; i < 22; i++) { a = dir + Math.PI + rnd(-0.9, 0.9); part(x, y, Math.cos(a) * rnd(50, 190), Math.sin(a) * rnd(50, 190), rnd(0.2, 0.5), K[1 + i % 4], i & 1 ? 2 : 1); } }
  // 貫穿身體：從背後噴出來
  function pierce(x, y, dir, big, close) {
    var i, a, s; if (!seen(x, y)) return; ribbons.push({ x: x + Math.cos(dir) * 34, y: y + Math.sin(dir) * 34, x0: x - Math.cos(dir) * 14, y0: y - Math.sin(dir) * 14, a: dir, t: 0, dur: 0.5, n: Math.random() * 9 });
    for (i = 0; i < (big ? 38 : 16); i++) { a = dir + rnd(-0.38, 0.38); s = rnd(90, big ? 330 : 190); part(x + Math.cos(dir) * 5, y + Math.sin(dir) * 5, Math.cos(a) * s, Math.sin(a) * s, rnd(0.18, 0.5), K[i % 5], i % 3 ? 1 : 2); }
    if (big) { waves.push({ x: x, y: y, r: 24, t: 0, dur: 0.2, thin: 1 }); if (close || FX().seen(x, y)) FX().hitstop(close ? 0.1 : 0.05); }
  }
  // ------------------------------------------------------------------ 落地：衝擊波、放射狀的裂縫（約 3 秒熄滅）
  function land(x, y, r) {
    var i, j, a, d, L = [], seed = Math.floor(x * 7 + y * 13), n = 11;
    for (i = 0; i < n; i++) { a = i / n * TAU + (hash(seed, i) - 0.5) * 0.4; var P = [[x, y]], len = r * (0.62 + hash(seed, i + 40) * 0.36), b = a; for (d = 9; d < len; d += 9) { b = a + (hash(seed + i, d) - 0.5) * 0.9; var q = P[P.length - 1]; P.push([q[0] + Math.cos(b) * 9, q[1] + Math.sin(b) * 9]); if (hash(seed + i * 3, d) > 0.8 && d < len * 0.7) { var c = [P[P.length - 1]], e = b + (hash(i, d) > 0.5 ? 0.8 : -0.8); for (j = 0; j < 3; j++) c.push([c[j][0] + Math.cos(e) * 7, c[j][1] + Math.sin(e) * 7]); L.push(c); } } L.push(P); }
    cracks.push({ x: x, y: y, r: r, t: 0, dur: 3, L: L }); if (cracks.length > 4) cracks.shift(); waves.push({ x: x, y: y, r: r, t: 0, dur: 0.42 }); waves.push({ x: x, y: y, r: r * 0.7, t: -0.07, dur: 0.4 });
    if (PA.Residue) PA.Residue.add('burst', { x: x, y: y, r: r * 0.8, n: 17, m: 'mist', at: 0.3, t: 1.2 }); if (!seen(x, y)) return;
    for (i = 0; i < (low() ? 40 : 90); i++) { a = rnd(0, TAU); d = rnd(60, r * 2.6); part(x, y, Math.cos(a) * d, Math.sin(a) * d - (i & 1 ? 40 : 0), rnd(0.25, 0.65), K[i % 6], i % 3 ? 1 : 2, i & 1); }
  }
  function pull(x, y, dir) { for (var i = 0; i < 26; i++) { var a = i / 26 * TAU, d = rnd(16, 40), t = rnd(0.2, 0.34); part(x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d / t, -Math.sin(a) * d / t - 20, t, K[1 + i % 4], i & 1 ? 2 : 1); } waves.push({ x: x, y: y, r: 22, t: 0, dur: 0.24, thin: 1 }); FX().dust(x, y + 2, 8, 46); }
  function caught(x, y) { waves.push({ x: x, y: y, r: 16, t: 0, dur: 0.2, thin: 1 }); for (var i = 0; i < 12; i++) { var a = rnd(0, TAU); part(x, y, Math.cos(a) * rnd(20, 80), Math.sin(a) * rnd(20, 80), rnd(0.2, 0.4), K[1 + i % 4], 1); } }
  // 插在地上的時候：能量像血管一樣一脈一脈地搏動；快飛回去之前纏得更緊
  function planted(g, f, now) { var i, k, q, a = f.ang + Math.PI, beat = 0.5 + 0.5 * Math.sin(now * 5); for (k = 0; k < 2; k++) for (i = 0; i < 40; i++) { q = Math.sin(i * 0.33 - now * 7 + k * Math.PI) * (3 + beat); dot(g, f.x + Math.cos(a) * i - Math.sin(a) * q, f.y - 2 + Math.sin(a) * i + Math.cos(a) * q, i % 6 === Math.floor(now * 10) % 6 ? K[1] : K[k ? 5 : 3], i % 3 ? 1 : 2); } g.fillStyle = K[5]; FX().pdisc(g, f.x, f.y, 3); g.fillStyle = beat > 0.5 ? K[1] : K[2]; FX().pring(g, f.x, f.y, 4); }
  // ------------------------------------------------------------------ 寒氣 → 黑紅色的霧（效果不變）
  function fog(g, cam, fs, now) {
    var V = PA.View || PA.CFG, vw = V.w || 480, vh = V.h || 270, i, j, f, a, d, n;
    for (i = 0; i < fs.length; i++) {
      f = fs[i]; if (!f.ruin || f.until <= now || f.x + f.r < cam.x || f.y + f.r < cam.y || f.x - f.r > cam.x + vw || f.y - f.r > cam.y + vh) continue;
      var R = f.r * Math.min(1, 0.35 + (now - (f.born || now)) / 0.25), sd = Math.floor(f.x + f.y * 3);
      if (PA.Residue && PA.Residue.zone) PA.Residue.zone('ruin' + f.x + ',' + f.y, f.until, now, [['pool', { x: f.x, y: f.y, r: f.r * 0.9, m: 'mist', dim: 1.6, al: 0.6, t: 1.2 }]]);
      g.globalAlpha = 0.24; g.fillStyle = K[5]; FX().pdisc(g, f.x, f.y, R); g.globalAlpha = 0.15; g.fillStyle = K[3]; FX().pdisc(g, f.x, f.y, R * 0.75);
      for (j = 0; j < (low() ? 12 : 24); j++) { a = hash(sd, j) * TAU + now * (0.12 + hash(j, 3) * 0.2) * (j & 1 ? 1 : -1); d = R * (0.15 + 0.78 * hash(sd, j + 60)); g.globalAlpha = 0.15 + 0.09 * Math.sin(now * 1.7 + j); g.fillStyle = K[j % 3 ? 4 : 3]; FX().pdisc(g, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 7 + hash(j, sd) * 12); }
      n = Math.round(R * TAU / 3); g.globalAlpha = 0.9; for (j = 0; j < n; j++) { if ((j + Math.floor(now * 7)) % 4 > 1) continue; a = j / n * TAU; d = R + Math.round(Math.sin(j * 0.7 + now * 3)); dot(g, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, j % 3 ? K[2] : K[1]); } g.globalAlpha = 1;
    }
  }
  function fogAt(x, y) { var l = PA.Net && PA.Net.frosts || [], i; for (i = 0; i < l.length; i++) if (l[i].ruin && Math.hypot(l[i].x - x, l[i].y - y) < l[i].r + 6) return true; return false; }
  function mote(x, y) { if (seen(x, y)) part(x + rnd(-7, 7), y + rnd(-4, 7), rnd(-6, 6), -rnd(12, 30), rnd(0.4, 0.8), Math.random() < 0.5 ? K[2] : K[4], Math.random() < 0.3 ? 2 : 1); }
  // ------------------------------------------------------------------ 食人巫術：爪痕，大小就是判定的範圍
  function claw(x, y, aim, r, arc) { claws.push({ x: x, y: y, a: aim, r: r, h: arc * Math.PI / 360, t: 0 }); if (claws.length > 6) claws.shift(); }

  function update(dt, t) {
    clock = t; var i, o, w; [ribbons, waves, cracks, claws].forEach(function (l) { for (i = l.length - 1; i >= 0; i--) { l[i].t += dt; if (l[i].t >= (l[i].dur || 0.3)) l.splice(i, 1); } });
    for (i = w = 0; i < parts.length; i++) { o = parts[i]; o.t += dt; if (o.t >= o.dur) continue; o.x += o.vx * dt; o.y += o.vy * dt; if (o.k) { o.vy += 180 * dt; } parts[w++] = o; } parts.length = w;
  }
  function ground(g, cam, now, ents) {
    var i, j, k, c, q, p, e, C = PA.CHARACTERS, ACT = PA.ACT || (PA.weaponConfig && PA.weaponConfig.ACT) || {};
    cracks.forEach(function (o) {
      q = o.t / o.dur; k = Math.min(1, o.t / 0.16); for (j = 0; j < o.L.length; j++) { p = o.L[j]; var n = Math.ceil((p.length - 1) * k); for (i = 0; i < n; i++) { var A = p[i], B = p[i + 1]; if (!B) break; c = q < 0.25 ? K[1] : q < 0.6 ? K[2] : q < 0.85 ? K[3] : K[4]; g.fillStyle = K[5]; FX().pline(g, A[0], A[1] + 1, B[0], B[1] + 1); FX().pline(g, A[0] + 1, A[1], B[0] + 1, B[1]); if (q < 0.95) { g.fillStyle = (i + j + Math.floor(now * 9)) % 7 ? c : (q < 0.6 ? K[0] : c); FX().pline(g, A[0], A[1], B[0], B[1]); } } }
      if (q < 0.7) { g.globalAlpha = 0.12 * (1 - q / 0.7); g.fillStyle = K[2]; FX().pdisc(g, o.x, o.y, o.r * 0.5); g.globalAlpha = 1; }
    });
    // 蓄力的人腳下：光被吸走（一圈一圈變暗）、碎石微微浮起
    if (ents) for (i = 0; i < ents.length; i++) {
      e = ents[i]; if (!e.alive || e.act !== ACT.CHAR_WIND) continue; c = C.at(e.ch || 0); if (!of(c, C.hungerOfBits(c, e.ps || 0))) continue; if (e.ruT === undefined && !W[e.id]) W[e.id] = now; q = Math.min(1, (now - (W[e.id] || now)) / 1);
      for (j = 4; j > 0; j--) { g.globalAlpha = 0.09 + 0.05 * q; g.fillStyle = K[5]; FX().pdisc(g, e.x, e.y, 16 + j * 13 * (1.25 - 0.45 * q)); } g.globalAlpha = 1;
      for (j = 0; j < 14; j++) { var a = hash(e.id, j) * TAU, d = 20 + hash(j, e.id) * 34, h = Math.max(0, q * (5 + hash(j, 7) * 9) + Math.sin(now * 6 + j) * 1.5 * q), x = e.x + Math.cos(a) * d, y = e.y + 6 + Math.sin(a) * d * 0.8; g.fillStyle = 'rgba(8,6,10,0.45)'; g.fillRect(Math.round(x) - 1, Math.round(y), 3, 1); dot(g, x, y - h, j % 3 ? '#6b6670' : '#8d8790', j % 2 ? 2 : 1); if (j % 4 === 0) dot(g, x, y - h + 2, K[2]); }
    }
    for (k in W) { e = null; if (ents) for (i = 0; i < ents.length; i++) if (String(ents[i].id) === k) e = ents[i]; if (!e || e.act !== ACT.CHAR_WIND) delete W[k]; }
  }
  var W = {};
  function top(g, cam, now) {
    var i, j, o, q, r, a, n;
    for (i = 0; i < ribbons.length; i++) {                   // 尾跡：留在空中慢慢散開
      o = ribbons[i]; q = o.t / o.dur; r = 2 + q * 11; n = 5; var L = Math.max(4, Math.hypot(o.x - o.x0, o.y - o.y0)); g.globalAlpha = Math.max(0, 0.85 * (1 - q)); for (j = 0; j < n; j++) { a = Math.sin(o.n * 1.7 + j * 2.4 + o.t * 3) * r; for (var s = 0; s < L; s += 2) { if (q > 0.35 && hash(Math.floor(o.n * 9) + s, j) < q * 0.9) continue; var x = o.x0 + (o.x - o.x0) * s / L - Math.sin(o.a) * a, y = o.y0 + (o.y - o.y0) * s / L + Math.cos(o.a) * a; dot(g, x, y - q * 5, j === 0 ? K[q < 0.3 ? 1 : 3] : j < 3 ? K[3] : K[5], q < 0.4 ? 2 : 1); } }
    }
    g.globalAlpha = 1;
    for (i = 0; i < waves.length; i++) { o = waves[i]; if (o.t < 0) continue; q = o.t / o.dur; r = o.r * (1 - Math.pow(1 - q, 2.4)); n = Math.max(20, Math.round(r * 5)); for (j = 0; j < n; j++) { a = j / n * TAU; var tear = o.thin ? 0 : (hash(j >> 2, 5) * 14 * q), w = o.thin ? 1 : 3; if (q > 0.5 && hash(j, 9) < (q - 0.5) * 1.8) continue; dot(g, o.x + Math.cos(a) * (r - tear), o.y + Math.sin(a) * (r - tear), j % 5 ? K[q < 0.4 ? 2 : 3] : K[1], w > 1 && j % 2 ? 2 : 1); if (!o.thin) { dot(g, o.x + Math.cos(a) * (r - tear - 4), o.y + Math.sin(a) * (r - tear - 4), K[5], 2); } } }
    for (i = 0; i < parts.length; i++) { o = parts[i]; if (o.dur - o.t < 0.1 && (Math.floor(now * 30 + i) & 1)) continue; dot(g, o.x, o.y, o.c, o.w); }
    for (i = 0; i < claws.length; i++) {                     // 五道往外撕開的爪痕；底色和最外面那條細線就是抓得到的範圍
      o = claws[i]; q = Math.min(1, o.t / 0.1); var fade = o.t < 0.16 ? 1 : 1 - (o.t - 0.16) / 0.14; g.globalAlpha = 0.16 * fade; for (r = 8; r < o.r; r += 3) for (a = -o.h; a < -o.h + 2 * o.h * q; a += 3 / r) dot(g, o.x + Math.cos(o.a + a) * r, o.y + Math.sin(o.a + a) * r, K[3], 2);
g.globalAlpha = 0.8 * Math.max(0, fade); for (a = -o.h; a < -o.h + 2 * o.h * q; a += 3 / o.r) dot(g, o.x + Math.cos(o.a + a) * o.r, o.y + Math.sin(o.a + a) * o.r, K[2]);
      g.globalAlpha = Math.max(0, fade); for (var ps = 0; ps < 2; ps++) for (j = 0; j < 5; j++) { var base = -o.h + 2 * o.h * (j + 0.5) / 5; for (r = 11; r < o.r * Math.min(1, 0.4 + q); r += 0.7) { var m = Math.sin(Math.PI * Math.min(1, (r - 9) / (o.r - 9))), b = o.a + base * 0.72 + (r / o.r) * base * 0.28 + Math.sin(r / o.r * 2.6) * 0.16, wd = m > 0.75 ? 3 : m > 0.35 ? 2 : 1; dot(g, o.x + Math.cos(b) * r - (ps ? 0 : 1), o.y + Math.sin(b) * r - (ps ? 0 : 1), ps ? (m > 0.8 ? K[1] : K[2]) : K[5], ps ? wd : wd + 2); } } g.globalAlpha = 1;
    }
  }
  function reset() { parts.length = ribbons.length = waves.length = cracks.length = claws.length = 0; W = {}; }
  function guard(n, f, d) { return function () { try { return f.apply(null, arguments); } catch (err) { if (arguments[0] && arguments[0].globalAlpha !== undefined) arguments[0].globalAlpha = 1; if (!errSeen[n]) { errSeen[n] = 1; if (window.console) console.error('Ruin.' + n, err); } return d; } }; }
  PA.Ruin = { of: of, wind: guard('wind', wind), sway: sway, coil: guard('coil', coil), trail: guard('trail', trail), launch: guard('launch', launch), pierce: guard('pierce', pierce), land: guard('land', land), pull: guard('pull', pull), caught: guard('caught', caught), planted: guard('planted', planted), fog: guard('fog', fog), fogAt: fogAt, mote: guard('mote', mote), claw: guard('claw', claw),
    update: guard('update', update), ground: guard('ground', ground), top: guard('top', top), reset: reset, calls: { get errors() { return Object.keys(errSeen); } }, live: function () { return { parts: parts.length, ribbons: ribbons.length, waves: waves.length, cracks: cracks.length, claws: claws.length }; } };
})();
