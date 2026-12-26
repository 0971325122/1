/*
 * PIXEL ARENA - 角色「樂團指揮」的畫面（V0.47；V0.48 改成照順序演奏、錄音）：姿勢、指揮台、沒有臉的樂手、音波、飄散的音符、畫面邊緣的五線譜、拍子的提示、小地圖上的標記、樂曲的同步、倒下
 *
 * 伺服器的事件、快照格式寫在 server/maestro.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖是 public/js/maestro.js（PA.Maestro），其他的像素影格是 public/js/ensembleart.js（PA.EnsembleArt），樂曲是 public/js/score.js（PA.Score）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Ensemble（找「V0.47」）：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → under()、over()；draw()：drawGround()（人的底下）、drawTop()（最上層）、drawScreen()；屍體 → corpse()
 *   effects.js  音波 → bullet()      comms.js  小地圖 → mapOff()、drawMap()
 *   game.js     shot 事件 → onShot()；其餘事件 → onEvent()；cs（還沒登台）→ onSkill()；onHit() → onHit()；foot() → astray()；frameBody() → update()；resetWorld → reset()；HUD → hudOf()
 *
 * 全圖的效果只畫在畫面邊緣（淡光＋飄過的五線譜），樂手和指揮台畫在人的底下，不會擋住視線。拍子的脈動大約一秒一次（照 shared/beats.js）、慢慢亮慢慢暗，不閃。
 * 效能：每一格第一次用到才算、貼到小畫布上存起來（img()）；音符最多 BITS 個。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Maestro, A = PA.EnsembleArt, RS = PA.Residue;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  function pdl() { return PA.Net.pd || NONE; }
  var NONE = [], TAU = Math.PI * 2, S = A.S, B = A.B, K = A.K, hash = A.hash, BITS = 90;
  var PIECE = ['', 'adagio', 'moderato', 'presto', 'aria'], KINDS = { adagio: 1, moderato: 1, presto: 1, podium: 1, dacapo: 1 };
  var TIPS = ['', 'V', 'Q', 'E', 'C', 'R', '長按 V', '短按 V', ''], TIPT = ['', '登台', '慢板', '中板', '急板', '從頭再奏', '下台', '返始詠嘆調', '先留著從頭再奏'];
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], pods = {}, pings = [], lowN = 0, edge = { f: 0, e: 0 }, scroll = 0, wasSong = [0, 0], deafAng = {}, shown = null;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isLead(c) { return !!c && !!c.look && c.look.head === 'maestro'; }
  function lead() { return C.get('conductor'); }
  function songOf(n) { return n === 4 ? lead().aux.aria : n > 0 ? C.skillOfKind(lead(), PIECE[n]) : null; }
  function q16(a) { return ((Math.round(a / TAU * 16) % 16) + 16) % 16; }
  function img(key, make) {
    var s = store[key], P, c, g, im; if (s) return s;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); made++; return (store[key] = c);
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function podImg(st, cr) { return img('pd' + st + ',' + cr, function () { return A.podium(st, cr); }); }
  function manImg(k, q, f, a) { return img('mu' + k + ',' + q + ',' + f + ',' + a, function () { return A.musician(k, q, f, a); }); }
  function noteImg(k, f, d) { return img('nt' + k + ',' + f + (d ? 'd' : ''), function () { return A.note(k, f, d); }); }

  // 樂團怎麼坐：指揮台的上半邊兩排，每個人都面向指揮。[離多遠, 角度, 樂器]
  var SEAT = []; (function () { var i, a, r1 = [0, 0, 2, 1, 1], r2 = [0, 0, 3, 4, 3, 5, 5]; for (i = 0; i < 5; i++) { a = -Math.PI / 2 + (i - 2) * 0.62; SEAT.push([36, a, r1[i]]); } for (i = 0; i < 7; i++) { a = -Math.PI / 2 + (i - 3) * 0.44; SEAT.push([56, a, r2[i]]); } })();
  // 場上有他：每隔幾幀先算好一張，第一次登台的時候就不用當場算
  var warm = null, warmN = 0;
  function warmUp() {
    if (!warm) { warm = []; var i, j; for (i = 0; i < A.STAGE; i++) warm.push(podImg.bind(null, i, 0)); SEAT.forEach(function (s) { for (j = 0; j < 5; j++) warm.push(manImg.bind(null, s[2], q16(s[1] + Math.PI), j, 5)); }); for (i = 0; i < 4; i++) for (j = 0; j < 5; j++) warm.push(noteImg.bind(null, i, j, false)); }
    if (warm.length && ++warmN % 5 === 0) warm.shift()();
  }

  // ---------------------------------------------------------------- 一次性的東西
  // 音符：往上飄、左右晃，最後從尾巴開始散掉（殘留 = 慢慢散開的音符）
  function noteAt(x, y, o) { if (bits.length >= BITS || !seen(x, y) || (low() && Math.random() < 0.5)) return; var b = { x: x, y: y, vx: rnd(-10, 10), vy: rnd(-16, -7), t: 0, dur: rnd(1.1, 2), k: (Math.random() * 3) | 0, s: Math.random() * TAU, d: 0 }, i; for (i in o) b[i] = o[i]; bits.push(b); }
  function notes(x, y, n, r, speed, o) { for (var i = 0; i < n; i++) { var a = Math.random() * TAU, q = {}, j; q.vx = Math.cos(a) * speed * rnd(0.4, 1); q.vy = Math.sin(a) * speed * rnd(0.4, 1) - 8; for (j in o) q[j] = o[j]; noteAt(x + Math.cos(a) * r, y + Math.sin(a) * r, q); } }
  function shot(k, x, y, dur, o) { if (shots.length > 40) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {};
  function pdOf(id) { var l = pdl(), i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1;
    var s = PS, d = e.act === ACT.RISE || e.act === ACT.PODIUM || e.act === ACT.DACAPO ? pdOf(e.id) : null, k; if (v.moving) v.mdMv = now;
    s.t = now + (v.idle || 0); s.moving = v.mdMv !== undefined && now - v.mdMv >= 0 && now - v.mdMv < 0.09; s.phase = v.walk || 0; s.wave = v.shotT !== undefined && now - v.shotT >= 0 ? now - v.shotT : undefined; s.rise = undefined; s.stage = false; s.beat = undefined; s.high = undefined; s.fall = undefined;
    if (e.act === ACT.RISE) { k = cdef.aux && cdef.aux.rise || 5; s.rise = d ? 1 - d[6] / k : 0.5; s.moving = false; }
    if (e.act === ACT.PODIUM) { s.stage = true; s.moving = false; if (d && d[7]) s.beat = beatsOf(d[7], d[9] + age(now)); }
    if (e.act === ACT.DACAPO) { k = cdef.ult && cdef.ult.cast || 1.5; s.high = d ? k - d[10] : 0.5; s.moving = false; }
    return MD.pick(s);
  }
  // 快照到現在過了多久：快照每 1/30 秒一次，中間照時間補，拍子才不會一格一格跳
  var snapAt = 0;
  function age(now) { return Math.max(0, Math.min(0.12, now - snapAt)); }
  // 這一首演奏到第幾拍（有小數；整數 = 剛好在拍子上）。中板照錄音的拍點，其他的只給樂手的動作用
  function beatsOf(n, t) { if (n !== 2) return t / (n === 1 ? 1 : n === 3 ? 1 / 3 : 2); var T = PA.BEATS, i = T.nearest(t); if (T.T[i] > t && i > 0) i--; return i + (i < T.T.length - 1 ? Math.max(0, t - T.T[i]) / (T.T[i + 1] - T.T[i]) : 0); }
  function lift() { return MD ? MD.LIFT : 8; }
  function marked(e, ch) { return !!(ch && ch.maestro) || !!(Net().me && e.me && (Net().me.lg || Net().me.sog)) || !!hes[e.id] || wild(e); }
  var hes = {};      // 樂章的前搖：誰、到什麼時候
  // 這個人是不是「狂亂」中（急板）：和演奏的人同一隊的都是。看的是名單上的隊伍，所以偽裝中的人照他裝的樣子算
  function wild(e) {
    var N = Net(), l = pdl(), i, a, b; if (!e.alive) return false; for (i = 0; i < l.length; i++) { if (l[i][7] !== 3) continue; if (l[i][0] === e.id) return true; a = N.roster[l[i][0]]; b = N.roster[e.id]; if (!a || !b) continue; if (N.mode && N.mode.coop ? !b.npc && !a.npc : a.team !== undefined && a.team >= 0 && a.team === b.team) return true; }
    return false;
  }
  // 腳下兩道斷開的銀弧，一格一格地轉；四格一輪
  function wildImg(f) { return img('wd' + f, function () { var P = A.Pix(55, 49), i, j, a, k; for (i = 0; i < 160; i++) { a = (i + f * 20) / 160 * TAU; k = i % 80; if (k > 56) continue; for (j = 0; j < (k > 34 ? 2 : 1); j++) P.set(Math.round(27 + Math.cos(a) * (25 - j)), Math.round(24 + Math.sin(a) * (22 - j)), k > 48 ? S[4] : k > 26 ? S[2] : B[4]); } return P; }); }

  // 自己腳下：中板的拍子——一圈銀點往內收，收到最小的那一刻就是重拍
  function under(g, e, v, now, x, y, ch, p, dir) {
    var m = Net().me, i, a, r, k, n; if (wild(e)) mid(g, wildImg(Math.floor(now * 10) % 4), x, y + 3); if (!e.me || !m || !m.sog || m.sog[0] !== 2 || !e.alive) return;
    k = beatsOf(2, m.sog[3] + age(now)) % 1; r = 12 + (1 - k) * 13; n = 18; g.fillStyle = k > 0.85 || k < 0.15 ? S[4] : B[4];
    for (i = 0; i < n; i++) { a = i / n * TAU; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + 3 + Math.sin(a) * r * 0.86), k > 0.85 || k < 0.15 ? 2 : 1, 1); }
    g.fillStyle = B[2]; for (i = 0; i < 12; i++) { a = i / 12 * TAU; g.fillRect(Math.round(x + Math.cos(a) * 12), Math.round(y + 3 + Math.sin(a) * 10.4), 1, 1); }
  }
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var h = hes[e.id], m = Net().me, f; if (h && now < h) { f = [0, 1, 2, 3, 2, 1][Math.floor(now * 14) % 6]; mid(g, img('mt' + f, function () { return A.metro(f); }), x, y - 24 - (liftH || 0)); } else if (h) delete hes[e.id];
    if (e.me && m && m.lg > 0 && Math.floor(now * 4) % 4 < 2) { g.fillStyle = B[3]; g.fillRect(x - 9, y - 9, 2, 1); g.fillRect(x + 8, y - 7, 2, 1); }
  }

  // ---------------------------------------------------------------- 地上：指揮台、樂團
  function drawGround(g, cam, now) {
    var l = pdl(), i, d, o, st, cr, j, a, f, s, k;
    for (i = 0; i < l.length; i++) {
      d = l[i]; if (!seen(d[1], d[2], 90)) continue; o = pods[d[0]] || (pods[d[0]] = { t0: now, up: d[3] ? now - 9 : 0 }); o.x = d[1]; o.y = d[2]; o.at = now; o.n = d[7]; if (d[3] && !o.up) o.up = now;
      st = d[3] ? 6 : Math.min(5, Math.floor((1 - d[6] / Math.max(0.1, lead().aux.rise)) * 5.99)); cr = !d[3] ? 0 : d[4] < d[5] * 0.2 ? 3 : d[4] < d[5] * 0.45 ? 2 : d[4] < d[5] * 0.7 ? 1 : 0;
      mid(g, podImg(st, cr), d[1], d[2] + 3);
      if (!o.up) continue; a = Math.floor((now - o.up) / 0.12); k = d[7] ? beatsOf(d[7], d[9] + age(now)) : 0;
      orchestra(g, d[1], d[2], now, function (j) { return Math.min(5, a - (j % 7)); }, d[7] ? function (j) { return 1 + (Math.floor(k * 2) + (j % 2)) % 4; } : null);
    }
    // 台子不在了：樂手一個一個沉回地上
    for (j in pods) { o = pods[j]; if (o.at === now || !o.up) { if (o.at < now - 1) delete pods[j]; continue; } s = now - o.at; if (s > 0.9) { delete pods[j]; continue; } f = Math.floor(s / 0.14); orchestra(g, o.x, o.y, now, function (q) { return 4 - Math.max(0, f - (q % 3)); }, null); }
  }
  function orchestra(g, x, y, now, grow, frame) {
    var i, s, a, n = low() ? 5 : SEAT.length; for (i = 0; i < n; i++) { s = SEAT[i]; a = grow(i); if (a < 0) continue; var X = x + Math.cos(s[1]) * s[0], Y = y + 3 + Math.sin(s[1]) * s[0] * 0.94; if (seen(X, Y, 14)) mid(g, manImg(s[2], q16(s[1] + Math.PI), frame && a > 4 ? frame(i) : 0, a), X, Y); }
  }

  // ---------------------------------------------------------------- 蓋在人身上的：台子的生命、音符、從頭再奏的線、情報
  function drawTop(g, cam, now, ents) {
    var l = pdl(), i, d, b, s, f, w, k, x, y;
    for (i = 0; i < l.length; i++) {
      d = l[i]; if (!seen(d[1], d[2], 40)) continue; x = Math.round(d[1]); y = Math.round(d[2]) + 27; w = 34; k = clamp01(d[4] / d[5]);
      g.fillStyle = K[0]; g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5); g.fillStyle = K[3]; g.fillRect(x - w / 2, y, w, 3); g.fillStyle = k < 0.3 ? S[1] : B[4]; g.fillRect(x - w / 2, y, Math.max(1, Math.round(w * k)), 3); g.fillStyle = S[3]; g.fillRect(x - w / 2, y, Math.max(1, Math.round(w * k)), 1);
      if (d[7] && !low()) stave(g, x, y + 7, w, now, d[8] / songOf(d[7]).duration);
    }
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.k === 'line') recall(g, s); else if (s.k === 'ring') ringOf(g, s); }
    for (i = 0; i < bits.length; i++) { b = bits[i]; f = b.t / b.dur; mid(g, noteImg(b.k, f < 0.55 ? 0 : 3 + (f > 0.8 ? 1 : 0), b.d), b.x + Math.sin(b.t * 3 + b.s) * 3, b.y); }
    marks(g, cam, now, ents);
  }
  // 這一首還剩多少：台子下面一小段五線譜，從右邊開始捲起來
  function stave(g, x, y, w, now, left) { var i, n = Math.round(w * clamp01(left)); g.fillStyle = 'rgba(5,7,13,0.5)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, 7); g.fillStyle = S[0]; for (i = 0; i < 3; i++) g.fillRect(x - w / 2, y + i * 2, n, 1); g.fillStyle = S[4]; if (n > 1) g.fillRect(x - w / 2 + n - 1, y, 1, 5); }
  // 從頭再奏：從現在的位置倒著拉一條五線譜回去
  function recall(g, s) {
    var k = clamp01(s.t / (s.dur * 0.55)), out = clamp01((s.t - s.dur * 0.55) / (s.dur * 0.45)), dx = s.x1 - s.x, dy = s.y1 - s.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, i, j, a = L * out, b = L * k, st = Math.max(3, L / 50);      // 很長的線點得疏一點：一條最多 250 點
    for (j = -2; j <= 2; j++) { g.fillStyle = j ? (j & 1 ? B[3] : B[4]) : S[3]; for (i = Math.ceil(a / st) * st; i < b; i += st) { if (hash(i | 0, j + 7) < out * 0.8) continue; g.fillRect(Math.round(s.x + ux * i - uy * j * 2), Math.round(s.y + uy * i + ux * j * 2 + Math.sin(i * 0.12) * 2), 1, 1); } }
    if (k < 1) mid(g, noteImg(3, 0, false), s.x + ux * b, s.y + uy * b);
  }
  function ringOf(g, s) { var k = s.t / s.dur, r = s.r0 + (s.r1 - s.r0) * k * (2 - k), n = Math.max(12, Math.round(r * 1.6)), i, a; g.fillStyle = s.c || S[3]; for (i = 0; i < n; i++) { if (hash(i, s.r1 | 0) < k * 0.75) continue; a = i / n * TAU; g.fillRect(Math.round(s.x + Math.cos(a) * r), Math.round(s.y + Math.sin(a) * r), s.w || 1, 1); } }

  /*
   * 情報：在畫面裡的畫在人上面，不在畫面裡的在邊緣指過去。
   *   中板：全部敵人的位置（2 秒報一次，亮 1.2 秒）、誰的大招好了；急板：殘血的敵人；沒有小地圖的模式：敵方的指揮台在哪裡
   */
  function marks(g, cam, now, ents) {
    var N = Net(), i, p, on = {}, W = PA.View ? PA.View.w : PA.CFG.VIEW_W, H = PA.View ? PA.View.h : PA.CFG.VIEW_H, e; for (i = 0; ents && i < ents.length; i++) on[ents[i].id] = ents[i];
    function at(x, y, id, draw) { e = id ? on[id] : null; if (e && !e.alive) return; if (e) { x = e.x; y = e.y; } var sx = x - cam.x, sy = y - cam.y; if (sx > 4 && sy > 4 && sx < W - 4 && sy < H - 4) draw(x, y, false); else { var dx = sx - W / 2, dy = sy - H / 2, k = Math.min((W / 2 - 16) / Math.max(1, Math.abs(dx)), (H / 2 - 20) / Math.max(1, Math.abs(dy))); arrow(g, cam.x + W / 2 + dx * k, cam.y + H / 2 + dy * k, Math.atan2(dy, dx)); draw(cam.x + W / 2 + dx * k - Math.sign(dx) * 9, cam.y + H / 2 + dy * k - Math.sign(dy) * 9, true); } }
    for (i = 0; i < pings.length; i++) { p = pings[i]; if (now - p.t > 2.05) continue; (function (p) { if (now - p.t < 1.2) at(p.x, p.y, 0, function (x, y, off) { g.fillStyle = S[4]; var r = 3 + Math.floor((now - p.t) * 5) % 3 * 2; corners(g, x, y, off ? 3 : r + 5); if (p.big) star(g, x, y - (off ? 6 : 26)); }); else if (p.big && on[p.id] && on[p.id].alive) star(g, on[p.id].x, on[p.id].y - 27); })(p); }
    var lo = N.lo || NONE; for (i = 0; i < lo.length; i++) (function (q) { at(q[1], q[2], q[0], function (x, y, off) { chevrons(g, x, y - (off ? 0 : 27), now); }); })(lo[i]);
    if (!N.rd) for (i = 0; i < pdl().length; i++) (function (d) { if (d[0] === N.myId || !d[3] || (Math.abs(d[1] - cam.x - W / 2) < W / 2 && Math.abs(d[2] - cam.y - H / 2) < H / 2)) return; at(d[1], d[2], 0, function (x, y) { mid(g, noteImg(2, 0, false), x, y); }); })(pdl()[i]);
  }
  function corners(g, x, y, r) { x = Math.round(x); y = Math.round(y); for (var i = 0; i < 4; i++) { var a = i & 1 ? 1 : -1, b = i & 2 ? 1 : -1; g.fillRect(x + a * r - (a > 0 ? 2 : 0), y + b * r, 3, 1); g.fillRect(x + a * r, y + b * r - (b > 0 ? 2 : 0), 1, 3); } }
  function star(g, x, y) { x = Math.round(x); y = Math.round(y); g.fillStyle = K[0]; g.fillRect(x - 4, y - 1, 9, 3); g.fillRect(x - 1, y - 4, 3, 9); g.fillStyle = S[4]; g.fillRect(x - 3, y, 7, 1); g.fillRect(x, y - 3, 1, 7); g.fillStyle = B[4]; g.fillRect(x - 1, y - 1, 3, 3); }
  function chevrons(g, x, y, now) { var f = Math.floor(now * 4) % 3, i, j; x = Math.round(x); y = Math.round(y); for (i = 0; i < 2; i++) { g.fillStyle = K[0]; g.fillRect(x - 5, y + i * 4 - 1, 11, 5); } for (i = 0; i < 2; i++) { g.fillStyle = (i + f) % 3 === 0 ? S[4] : S[1]; for (j = -3; j <= 3; j++) g.fillRect(x + j, y + i * 4 + 3 - Math.abs(j), 1, 1); } }
  function arrow(g, x, y, a) { var i, c = Math.cos(a), s = Math.sin(a); for (i = -3; i <= 3; i++) { g.fillStyle = Math.abs(i) < 2 ? S[4] : S[1]; var u = 4 - Math.abs(i) * 1.2; g.fillRect(Math.round(x + c * u - s * i), Math.round(y + s * u + c * i), 2, 2); } }

  // 音波（effects.js 畫子彈的時候叫）
  function bullet(g, b) { var q = q16(Math.atan2(b.uy, b.ux)), f = Math.floor(b.dist / 14) % 3; mid(g, img('wv' + q + ',' + f, function () { return A.wave(q, f); }), b.x, b.y); }

  // ---------------------------------------------------------------- 畫面邊緣：淡光、飄過的五線譜。我方在上緣和兩側、敵方在下緣（深色）
  function edgeImg(W, H, foe) {
    return img('ed' + W + ',' + H + (foe ? 'e' : 'f'), function () {
      var P = A.Pix(W, H), x, y, d, v, D = 26, c = foe ? [10, 14, 30] : [74, 104, 184]; for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        d = foe ? H - 1 - y : Math.min(x, W - 1 - x, y); if (foe) d = Math.min(d, 12 + Math.min(x, W - 1 - x)); if (d >= D) continue; v = 1 - d / D; v = v * v; if (hash(x >> 1, y >> 1) > v * 1.5 + 0.1) continue;
        var i = (y * W + x) * 4; P.d[i] = c[0]; P.d[i + 1] = c[1]; P.d[i + 2] = c[2]; P.d[i + 3] = Math.round(255 * v * (foe ? 0.9 : 0.75)); }
      return P;
    });
  }
  function drawScreen(g, cam, W, H, now) {
    var m = Net().me, f = edge.f, e = edge.e, k, i, y, x, n; if (f < 0.02 && e < 0.02) return; W = Math.round(W); H = Math.round(H);
    if (f > 0.02) {
      k = shown === 2 && m && m.sog ? beatsOf(2, m.sog[3] + age(now)) % 1 : 0.5; k = Math.min(k, 1 - k) * 2;      // 0 = 正在重拍上
      g.globalAlpha = f * (shown === 2 ? 0.34 + 0.4 * (1 - k) * (1 - k) : 0.42); g.drawImage(edgeImg(W, H, false), 0, 0);
      staff(g, W, 9, now, f * 0.5, false, shown || 1);
    }
    if (e > 0.02) { g.globalAlpha = e * 0.6; g.drawImage(edgeImg(W, H, true), 0, 0); staff(g, W, H - 19, now, e * 0.6, true, wasSong[1] || 1); }
    g.globalAlpha = 1;
  }
  // 五條線加幾個飄過去的音符，線本身微微起伏
  var WAVE = 288, WF = TAU / WAVE;      // 五條線一個波長的圖先畫好，每一幀只貼幾張
  function staffImg(foe) {
    return img('sf' + (foe ? 1 : 0), function () { var P = A.Pix(WAVE, 14), i, x, k, Y, h = (foe ? K[0] : S[1]).slice(1), c = [0, 2, 4].map(function (q) { return parseInt(h.substr(q, 2), 16); }); for (i = 0; i < 5; i++) for (x = 0; x < WAVE; x++) { Y = Math.round(2 + i * 2 + Math.sin((x >> 3 << 3) * WF + i * 0.12) * 2); k = (Y * WAVE + x) * 4; P.d[k] = c[0]; P.d[k + 1] = c[1]; P.d[k + 2] = c[2]; P.d[k + 3] = 255; } return P; });
  }
  function staff(g, W, y, now, al, foe, n) {
    var i, x, sp = [0, 16, 26, 58, 12][n] * (foe ? -1 : 1), off = scroll * sp, c = low() ? 4 : 7; g.globalAlpha = al * 0.62;
    for (x = -Math.round(((off % WAVE) + WAVE) % WAVE); x < W; x += WAVE) g.drawImage(staffImg(foe), x, y - 2);
    g.globalAlpha = al; for (i = 0; i < c; i++) { x = ((i / c * (W + 40) + off) % (W + 40) + W + 40) % (W + 40) - 20; mid(g, noteImg(i % 7 === 3 ? 3 : i % 3, 0, foe), x, y + 4 + Math.sin((x + off) * WF) * 2 + ((i * 5) % 7 - 3)); }
  }

  // ---------------------------------------------------------------- 敵方的中板（角色資料的 jam；V0.48.2 起是關的）：小地圖失效、腳步聲的方向不準
  function mapOff() { var m = Net().me; return !!(m && m.se && m.se[0] === 2 && songOf(2).jam); }
  // 這一步聽起來在哪裡：距離差不多，方向是錯的（同一個方向的聲音，一小段時間裡錯的方向一樣，不然會聽出左右來回跳就知道是假的）
  function astray(x, y) { var p = Net().mine, d, a, q; if (!p) return null; d = Math.hypot(x - p[1], y - p[2]); a = Math.atan2(y - p[2], x - p[1]); q = (Math.round(a * 2) + 9) + Math.floor(Date.now() / 1400) * 31; if (deafAng.q !== q) { deafAng.q = q; deafAng.a = rnd(0.9, 2.6) * (Math.random() < 0.5 ? -1 : 1); } a += deafAng.a; return { x: p[1] + Math.cos(a) * d, y: p[2] + Math.sin(a) * d }; }
  // 小地圖上：指揮台（大家都看得到）、中板報的位置、急板的殘血。X / Y 世界 → 小地圖，s 一格多大
  function drawMap(g, X, Y, s, t) {
    var N = Net(), i, d, p, own; function dia(x, y, r, c0, c1) { var j; for (j = -r; j <= r; j++) { var h = r - Math.abs(j); g.fillStyle = K[0]; g.fillRect(Math.round(X(x)) - (h + 1) * s, Math.round(Y(y)) + j * s, (2 * h + 3) * s, s); } for (j = -r + 1; j < r; j++) { h = r - 1 - Math.abs(j); g.fillStyle = h ? c0 : c1; g.fillRect(Math.round(X(x)) - h * s, Math.round(Y(y)) + j * s, (2 * h + 1) * s, s); } }
    for (i = 0; i < pdl().length; i++) { d = pdl()[i]; if (!d[3]) continue; own = d[0] === N.myId || mate(d[0]); dia(d[1], d[2], 5, own ? B[3] : S[1], S[4]); if (!own && Math.floor(t * 1.5) & 1) { g.fillStyle = S[4]; corners(g, X(d[1]), Y(d[2]), 6 * s); } }
    for (i = 0; i < pings.length; i++) { p = pings[i]; if (t - p.t < 1.6) { g.fillStyle = K[0]; g.fillRect(Math.round(X(p.x)) - 2 * s, Math.round(Y(p.y)) - 2 * s, 5 * s, 5 * s); g.fillStyle = p.big ? S[4] : S[2]; g.fillRect(Math.round(X(p.x)) - s, Math.round(Y(p.y)) - s, 3 * s, 3 * s); } }
    for (i = 0; i < (N.lo || NONE).length; i++) { p = N.lo[i]; g.fillStyle = K[0]; g.fillRect(Math.round(X(p[1])) - 2 * s, Math.round(Y(p[2])) - 2 * s, 5 * s, 5 * s); g.fillStyle = B[4]; g.fillRect(Math.round(X(p[1])) - s, Math.round(Y(p[2])) - s, 3 * s, 3 * s); }
  }
  function mate(id) { var N = Net(), a = N.roster[id], b = N.roster[N.myId]; return !!a && !!b && (!!(N.mode && N.mode.coop) || (a.team !== undefined && a.team >= 0 && a.team === b.team)); }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onSkill(e, ph, ck, t, ctx) { if (ph === 0 && e[1] === ctx.me) { var m = Net().me.mp, w = e[3], nx = m ? m[3] : 1, NXT = ['', '慢板（Q）', '中板（E）', '急板（C）', '從頭再奏（R）', '返始詠嘆調（短按 V）或慢板（Q）']; ctx.HUD.toast(w === 1 || w === 3 ? '還沒輪到，下一首是' + NXT[nx] : w === 2 ? '這一首再演奏 ' + Math.ceil(m ? m[5] : 1) + ' 秒才能換' : w === 4 ? '急板再演奏 ' + Math.ceil(m ? m[5] : 1) + ' 秒才能從頭再奏' : m && m[0] === 0 ? '指揮台還在升起' : m && m[0] === 1 ? '正在舉棒' : '先按 V 登上指揮台', S[2]); if (Audio()) Audio().play('dry'); } return true; }
  function onShot(id, wi, x, y, a, t, ctx) { var v = ctx.V(id), me = id === ctx.me; v.shotT = t; if (ctx.quiet) return; x += Math.cos(a) * 14; y += Math.sin(a) * 14; if (Math.random() < 0.6) noteAt(x, y, { vx: Math.cos(a) * 26, vy: Math.sin(a) * 26 - 6, dur: 0.9 }); if (Audio()) Audio().play('batonwave', x, y, undefined, me ? 0.8 : 0.5); }
  function onHit(x, y, dir, dmg, mine, onMe) {
    var X = FX(); shot('ring', x, y, 0.24, { r0: 3, r1: 14, c: S[3] }); notes(x, y, 2, 3, 24, { dur: 1.1 }); if (Audio()) Audio().play('batonhit', x, y, undefined, mine ? 1 : 0.5);
    X.strike(0, x, y, dir, mine, { onMe: onMe, every: 0.7, soft: 1, col: S[2] }); if (mine) X.shake(0.8, 0.08); RS.add('ring', { x: x, y: y, r: 9, th: 3, m: 'note', at: 0.05, t: 0.7 });
  }
  // 打在指揮台上：木屑和銀色的火星，數字是銀色的（他沒有受傷）
  function podHit(x, y, dir, dmg, show, onMe, by) {
    var X = FX(); X.sparks(x, y, dir + Math.PI, 5, S[3]); X.sparks(x, y, dir + Math.PI, 4, B[3]); if (show) X.dmg(x, y + 6, String(dmg), S[2], Math.min(1.5, 0.8 + dmg / 160)); if (Audio()) Audio().play('podhit', x, y, undefined, onMe || by ? 1 : 0.5);
    X.strike(dmg >= 40 ? 1 : 0, x, y, dir, by, { onMe: false, every: 0.3, soft: 1, mute: 1, col: S[2] }); if (onMe) X.shake(Math.min(3, 0.6 + dmg / 40), 0.1); if (dmg >= 20) RS.add('cone', { x: x, y: y, r: 16, a: dir + Math.PI, half: 0.8, m: 'stone', at: 0.05, t: 0.6 });
  }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), q = ctx.quiet, id = e[1], me = id === ctx.me, H = ctx.HUD, own = me || mate(id), k, i, r, p;
    switch (e[0]) {
      case 'opd':
        if (me) { if (e[2] === 1) H.toast('指揮台升起中', S[2]); else if (e[2] === 2) H.toast('各就各位', S[4]); else if (e[2] === 4) H.toast('指揮台被打碎了', S[3]); }
        else if (e[2] === 2) H.toast(ctx.nameOf(id) + (own ? ' 登上了指揮台' : ' 登上了敵方的指揮台'), own ? B[4] : S[2]); else if (e[2] === 4) H.toast((own ? '我方' : '敵方') + '的指揮台碎了', own ? S[2] : B[4]);
        if (q) return; if (S0) S0.play(['', 'podrise', 'podtop', 'poddown', 'podbreak', 'poddown', 'poddown'][e[2]], e[3], e[4], undefined, me ? 1 : 0.7);
        if (e[2] === 2) { shot('ring', e[3], e[4], 0.7, { r0: 20, r1: 64, c: B[4] }); notes(e[3], e[4], 8, 20, 30); } else if (e[2] === 4) { FX().impact(e[3], e[4], 0, 1.6); FX().shake(me ? 7 : 3, 0.3); for (i = 0; i < 3; i++) shot('ring', e[3], e[4], 0.3 + i * 0.12, { r0: 8, r1: 30 + i * 16, c: i ? S[1] : S[4], w: 2 }); notes(e[3], e[4], 16, 14, 90, { dur: 2.2 }); RS.add('burst', { x: e[3], y: e[4], r: 34, m: 'note', at: 0.1, t: 2.4 }); RS.mark('crack', { x: e[3], y: e[4], r: 24, m: 'stone', t: 5 }); }
        return;
      case 'oms':
        k = songOf(e[2]); if (own) { if (e[2] !== 4 || !H.banner) H.toast('♪ ' + k.en + '　' + SAY[e[2]][0] + (Net().mode && (Net().mode.coop || Net().mode.teams) ? '' : '（減半）'), S[3]); } else H.toast('♪ 敵方：' + k.en + (SAY[e[2]][1] ? '　' + SAY[e[2]][1] : ''), B[4]);
        if (e[2] === 4 && H.banner) H.banner(k.name, own ? '全隊的冷卻和生命重置' : k.en, ctx.charOfId(id), true, me); p = pdOf(id); if (!q && p) { shot('ring', p[1], p[2], 0.6, { r0: 22, r1: 90, c: S[3] }); notes(p[1], p[2], e[2] === 4 ? 18 : 9, 22, 60, { dur: 2 }); }
        return;
      case 'ome': if (e[3] === 0 && PA.Score && playing.id === id) playing.hold = t + Math.max(0.6, PA.Score.finale(e[2]) || 0); return;
      case 'opg': pings = e[2].map(function (r) { return { id: r[0], x: r[1], y: r[2], big: r[3] === 1, t: t }; }); return;
      case 'ocl': if (me && S0) S0.play('podtop', undefined, undefined, undefined, 0.8); if (q) return; shot('ring', e[2], e[3], 0.5, { r0: 28, r1: 6, c: S[4], w: 2 }); notes(e[2], e[3], 7, 8, 40, { dur: 1.6 }); return;
      case 'obt': if (q) return; shot('ring', e[3], e[4], 0.22, { r0: 5, r1: 20, c: S[4], w: 2 }); noteAt(e[3], e[4] - 8, { vy: -30, vx: 0, dur: 0.8, k: 2 }); if (me && S0) S0.play('beathit', e[3], e[4], undefined, 1); return;
      case 'ohs': hes[id] = t + e[2] + 0.05; if (me && S0) S0.play('hesitate', undefined, undefined, undefined, 0.8); return;
      case 'odc':
        if (e[2] === 1) { H.toast((me ? '從頭再奏：舉棒' : ctx.nameOf(id) + '：從頭再奏'), own ? S[4] : S[2]); if (PA.Score) PA.Score.capo(1); if (!q) notes(e[3], e[4], 8, 30, -30, { dur: 1.4 }); return; }
        if (e[2] === 3) { if (PA.Score) PA.Score.capo(3); if (me) H.toast('從頭再奏中斷', S[2]); return; }
        if (PA.Score) PA.Score.capo(2); FX().shake(own ? 7 : 5, 0.35);      // 巨響的那一下，畫面同時震一次（照「減少震動」的設定）
        if (H.banner && own) H.banner('Da Capo', '從頭再奏', ctx.charOfId(id), true, me); if (q) return; shot('ring', e[3], e[4], 0.8, { r0: 20, r1: 120, c: S[4], w: 2 });
        for (i = 0; i < e[5].length; i++) { r = e[5][i]; shot('line', r[1], r[2], 0.9, { x1: r[3], y1: r[4] }); notes(r[3], r[4], r[5] ? 12 : 6, 8, 46, { dur: 2 }); shot('ring', r[3], r[4], 0.5, { r0: 26, r1: 6, c: S[4] }); if (r[0] === ctx.me && !me) H.toast(r[5] ? '你回來了' : '回到 8 秒前', S[4]); }
        return;
    }
  }
  // [我方, 敵方]。敵方那一格沒有影響到自己的時候，寫的是對方得到什麼
  var SAY = [null, ['受到的傷害 25% 轉成治療', '移速 −20%'], ['移速、攻速 +15%、吸血 5%；對拍子容易暴擊', '對方更快、會吸血'], ['狂亂：控制和負面狀態都沒用', '對方控制不了'], ['冷卻和生命重置', '對方的冷卻和生命重置了']];

  // ---------------------------------------------------------------- 每一幀
  var playing = { id: 0, hold: 0 }, lastSnap = -1;
  function update(dt, t) {
    var N = Net(), i, b, m = N.me, l = pdl(), best = null, own, tick = N.latestTick; if (lastSnap !== tick) { lastSnap = tick; snapAt = t; }
    scroll += dt; for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; } b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.exp(-1.4 * dt); b.vy += (-8 - b.vy) * Math.min(1, dt * 1.6); }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    var f = m && m.sog ? m.sog[0] : 0, e = m && m.se ? m.se[0] : 0; if (f) shown = f; if (e) wasSong[1] = e; edge.f += ((f ? 1 : 0) - edge.f) * Math.min(1, dt * 3.5); edge.e += ((e ? 1 : 0) - edge.e) * Math.min(1, dt * 3.5);
    if (pings.length && t - pings[0].t > 2.1) pings = [];
    // 樂曲：自己那一隊的優先（拍子要聽得到），沒有就聽敵方的
    for (i = 0; i < l.length; i++) if (l[i][7]) { own = l[i][0] === N.myId || mate(l[i][0]); if (!best || (own && !best.own) || (own === best.own && l[i][9] < best.d[9])) best = { d: l[i], own: own }; }
    if (PA.Score) { if (best) { playing.id = best.d[0]; PA.Score.sync(best.d[7], best.d[9] + age(t), !!(PA.DiesIrae && PA.DiesIrae.debug.on)); } else if (t > playing.hold) { playing.id = 0; PA.Score.sync(0, 0, false); } }
    if (N.roster && Object.keys(N.roster).some(function (k) { return isLead(C.at(N.roster[k].ch)); })) { warmUp(); if (PA.Score && PA.Score.warm) PA.Score.warm(); }      // 錄音：場上有他才下載
  }
  // 演奏中：指揮棒和樂團身邊慢慢冒出音符
  function ambient(e, v, t, cd) { if (!isLead(cd) || !e.alive || e.act !== ACT.PODIUM) return; var d = pdOf(e.id); if (!d || !d[7]) return; if (t - (v.mdNt || 0) < [0, 0.7, 0.4, 0.22, 0.55][d[7]]) return; v.mdNt = t; var s = SEAT[(Math.random() * SEAT.length) | 0]; noteAt(e.x + Math.cos(s[1]) * s[0], e.y + Math.sin(s[1]) * s[0], { dur: rnd(1.4, 2.4) }); }

  // ---------------------------------------------------------------- 倒下：四格逐格播完，最後從邊緣開始散成音符
  function corpse(g, c, now, ch) {
    if (!ch || !ch.maestro) return false; g.globalAlpha = 1;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, a / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p = MD.pick({ fall: a }), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f;
    if (a < 6.2) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((a - 6.2) / 0.14); if (f > 10) return true; if (c.mdF !== f) { c.mdF = f; if (f % 2 === 0) noteAt(c.x + rnd(-12, 12), c.y + rnd(-10, 10), {}); }
    g.drawImage(img('go' + dir + ',' + p + ',' + f, function () { var P = A.Pix(n, n), src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), X, Y, i, th = (f + 1) / 11, h; for (Y = 0; Y < n; Y++) for (X = 0; X < n; X++) { i = (Y * n + X) * 4; if (!src[i + 3]) continue; h = hash(X >> 2, Y >> 2) * 0.7 + hash(X, Y) * 0.3; if (h < th) continue; if (h < th + 0.1) P.set(X, Y - 1, (X + Y) & 1 ? B[3] : S[1]); else { P.d[i] = src[i]; P.d[i + 1] = src[i + 1]; P.d[i + 2] = src[i + 2]; P.d[i + 3] = 255; } } return P; }), x, y); return true;
  }
  function reset() { bits.length = shots.length = 0; pings = []; pods = {}; hes = {}; edge.f = edge.e = 0; shown = null; playing.id = 0; playing.hold = 0; if (PA.Score) PA.Score.stop(); }

  // ---------------------------------------------------------------- 給 HUD 的
  // { on 自己是指揮, ph, hp, max, nx 輪到第幾首, wait 還要幾秒才能換下一首, cast, tip, play 正在演奏第幾首, playLeft, song 我方的 [第幾首, 剩幾秒, 幾折], foe 敵方的, lag, vi, mate 隊友的指揮 [輪到第幾首, 從頭再奏還要幾秒] }
  var HO = {};
  function hudOf(mm) {
    var p = mm.mp, d; HO.on = !!p; HO.song = mm.sog || null; HO.foe = mm.se || null; HO.lag = mm.lg || 0; HO.vi = Net().vi; HO.mate = null; for (var i = 0, l = pdl(); i < l.length; i++) if (l[i][11] && l[i][0] !== Net().myId && l[i][3]) HO.mate = [l[i][11], l[i][12]]; if (!p) return HO;
    HO.ph = p[0]; HO.hp = p[1]; HO.max = p[2]; HO.nx = p[3]; HO.wait = p[4]; HO.cast = p[5]; HO.tip = p[6]; d = p[0] >= 0 ? pdOf(Net().myId) : null; HO.left = d ? d[6] : 0; HO.play = d ? d[7] : 0; HO.playLeft = d ? d[8] : 0; return HO;
  }
  function tipText(n, nx) { return !n ? '' : '建議：' + TIPT[n] + (n === 8 ? '' : ' → ' + (n === 6 && nx !== 5 ? '按 V' : TIPS[n].charAt(1) ? TIPS[n] : '按 ' + TIPS[n])); }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Ensemble.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Ensemble = {
    isMine: isMine, isLead: isLead, marked: marked, lift: lift, hudOf: hudOf, tipText: tipText, songOf: songOf, say: SAY, mapOff: mapOff, wild: wild, pdOf: pdOf,
    pose: guard('pose', pose, false, -1), under: guard('under', under, true), over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true), drawScreen: guard('drawScreen', drawScreen, true), bullet: guard('bullet', bullet, true),
    drawMap: guard('drawMap', drawMap, true), astray: guard('astray', astray, false, null), update: guard('update', update), ambient: guard('ambient', ambient), onShot: guard('onShot', onShot), onHit: guard('onHit', onHit), podHit: guard('podHit', podHit), onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), corpse: guard('corpse', corpse, false, false), reset: reset,
    debug: { calls: calls, errs: errSeen, get made() { return made; }, bits: bits, shots: shots, get pings() { return pings; }, get edge() { return edge; }, get playing() { return playing; }, get warm() { return warm ? warm.length : -1; } }
  };
})();
