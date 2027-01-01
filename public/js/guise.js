/*
 * PIXEL ARENA - 角色「皮行者」的畫面（V0.17）：姿勢、骨爪、剝皮、穿上與露餡、學舌的提示、四足奔行、撕皮、恐懼、倒下
 *
 * 伺服器的事件、快照格式寫在 server/skinwalker.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/skinwalker.js（PA.Skinwalker）。
 * 偽裝中的人畫成誰不在這裡決定：敵人收到的位置本來就是「另一個人」（伺服器換掉了），自己和隊友的由 net.js 的 dress() 換成皮的樣子——
 * 所以這個檔案不能對「偽裝中的敵人」多畫任何東西（也沒有資料可以畫）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Guise：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() 畫人之後 over()；draw() 的地面層 drawGround()、最上層 drawTop()；屍體 → corpse()；被撲倒 → toppled()
 *   game.js     cs 事件 → onSkill()；wr / mi / fle 事件 → onEvent()；onHit() → onHit()；swingFx() → swing()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *
 * 動畫：爪痕、飛散和收攏的皮、撕皮的一圈，全部是一格一格算出來的像素影格，不是移動、縮放、淡入淡出同一張圖；
 * 每一格第一次用到才算、貼到自己的小畫布上存起來（img()）。每個進入點都包了 guard()：出錯只記一次、不往外丟。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, SW = PA.Skinwalker, LB = C.lure, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  var TAU = Math.PI * 2;
  var SKIN = ['#5a4034', '#8a6b55', '#b08d72', '#c9a88c', '#e8cdb0'], FLESH = ['#2a1012', '#4f1c1c', '#7a2f2c', '#a8443a', '#d9695a'], BONE = ['#6b5f4c', '#a89a80', '#e8dcc0', '#fffbe8'], SEAM = '#4a3a34', GLOW = '#ffd9a0';
  var KIND_COL = { mimic: '#e3c4a4', shed: '#d9695a', dash: '#e8dcc0' };

  var errSeen = {}, calls = {}, bits = [], slashes = [], bursts = [], scars = [], rags = [], trails = [], lastMi = null;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y) { var f = FX(); return f && f.seen ? f.seen(x, y) : true; }
  function isMine(ck) { return !!ck && (ck.kind === 'mimic' || ck.kind === 'shed' || (ck.kind === 'dash' && !!ck.quad)); }
  function isWalker(cdef) { return !!cdef && !!cdef.look && cdef.look.head === 'skinwalker' && !!cdef.look.tall; }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  // ---------------------------------------------------------------- 影格的庫存
  var store = {}, made = 0;
  function rgb(c) { return parseInt(c.substr(1), 16); }
  function Pix(w, h) {
    var d = new Uint8ClampedArray(w * h * 4);
    return {
      w: w, h: h, d: d,
      set: function (x, y, c) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var i = (y * w + x) * 4, v = rgb(c); d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255; d[i + 3] = 255; },
      dot: function (x, y, r, c) { for (var j = -r; j <= r; j++) for (var i = -r; i <= r; i++) if (i * i + j * j <= r * r + 0.3) this.set(x + i, y + j, c); },
      line: function (x0, y0, x1, y1, r, c) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) this.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r, c); }
    };
  }
  function img(key, w, h, draw) {
    var s = store[key], P, c, g, im;
    if (s) return s;
    P = Pix(w, h); draw(P);
    c = document.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d'); im = g.createImageData(w, h); im.data.set(P.d); g.putImageData(im, 0, 0);
    made++; return (store[key] = c);
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }

  // 一片破皮：四個角的不規則小塊，邊緣縫線的顏色，裡面翻出一點肉。turn = 轉到第幾步（每一格重算，不是轉同一張圖）
  function shred(P, x, y, size, turn, s) {
    var pts = [], i, j, k, n = 5, a, r, ca, x0 = 99, x1 = -99, y0 = 99, y1 = -99;
    for (i = 0; i < n; i++) { a = turn + i / n * TAU; r = size * (0.6 + hash(s, i) * 0.6); pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.75]); }
    for (i = 0; i < n; i++) { x0 = Math.min(x0, pts[i][0]); x1 = Math.max(x1, pts[i][0]); y0 = Math.min(y0, pts[i][1]); y1 = Math.max(y1, pts[i][1]); }
    for (j = Math.floor(y0); j <= y1; j++) for (i = Math.floor(x0); i <= x1; i++) {
      ca = 9;
      for (k = 0; k < n; k++) { var p = pts[k], q = pts[(k + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey) || 1; ca = Math.min(ca, (ex * (j - p[1]) - ey * (i - p[0])) / l); }
      if (ca < -0.2) continue;
      P.set(x + i, y + j, ca < 0.7 ? SKIN[j > 0 ? 0 : 1] : (hash(s + i, j) > 0.86 ? FLESH[3] : (j < 0 ? SKIN[4] : SKIN[3])));
    }
  }

  // ---- 骨爪：三道平行的爪痕。24 個方向 × 5 格（先細、再整道亮、最後斷成一截一截）；fin = 第三下，往前撕開
  var SL = 5;
  function slashImg(q, f, side, fin, r) {
    var n = (r + 8) * 2;
    return img('sl' + q + ',' + f + ',' + side + ',' + (fin ? 1 : 0) + ',' + r, n, n, function (P) {
      var c = n / 2, a0 = q * TAU / 24, half = fin ? 0.5 : 0.95, i, k, u, a, rr, t0 = [0, 0.1, 0.35, 0.6, 0.8][f], t1 = [0.45, 1, 1, 1, 1][f], m;
      for (k = 0; k < 3; k++) {
        for (i = 0; i <= 60; i++) {
          u = i / 60; if (u < t0 || u > t1) continue;
          if (f >= 3 && ((i + k * 3) % 9) > (f === 3 ? 5 : 2)) continue;
          if (fin) { rr = r * (0.35 + 0.72 * u); a = a0 + (k - 1) * 0.3 * (1 - u * 0.35) + side * 0.1 * Math.sin(u * 3); }
          else { a = a0 + side * (-half + 2 * half * u); rr = r - k * 4.5 - 3 * Math.abs(u - 0.5); }
          m = Math.sin(Math.min(1, (u - t0) / Math.max(0.1, t1 - t0)) * Math.PI);
          var x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr;
          if (f < 4) P.dot(x, y, m > 0.55 && f < 3 ? 1 : 0, f === 0 ? BONE[1] : (f === 3 ? FLESH[3] : FLESH[2]));
          P.set(x, y, f < 3 ? BONE[m > 0.4 ? 3 : 2] : (f === 3 ? BONE[1] : FLESH[1]));
        }
      }
    });
  }

  // ---- 皮：flip = 收攏（穿上，倒著播）；r = 飛多遠；七格
  var SK = 7;
  function tornImg(f, seed, r, n) {
    var w = (r + 9) * 2;
    return img('tn' + f + ',' + seed + ',' + r, w, w, function (P) {
      var c = w / 2, i, a, d, k = (f + 0.6) / SK, s;
      for (i = 0; i < n; i++) {
        s = seed * 31 + i * 7; a = i / n * TAU + hash(s, 1) * 0.7; d = r * Math.sqrt(k) * (0.55 + hash(s, 2) * 0.45);
        if (f === SK - 1 && i % 2) continue;
        if (f < 3) P.line(c + Math.cos(a) * d * 0.45, c + Math.sin(a) * d * 0.45, c + Math.cos(a) * d * 0.8, c + Math.sin(a) * d * 0.8, 0, FLESH[f < 1 ? 4 : 3]);      // 還連著的肉絲
        shred(P, c + Math.cos(a) * d, c + Math.sin(a) * d + k * k * 4, (2.6 + hash(s, 3) * 2.2) * (f > 4 ? 0.7 : 1), hash(s, 4) * 6 + f * (0.5 + hash(s, 5)), s);
      }
    });
  }

  // ---- 撕皮的一圈：往外衝的尖叫（鋸齒形的聲波，三層）加上外圍甩出去的皮。八格，R = 技能半徑
  var SC = 8;
  function screamImg(f, R) {
    var w = R * 2 + 14;
    return img('sc' + f + ',' + R, w, w, function (P) {
      var c = w / 2, n = Math.round(R * 7), i, a, k, r, j, jag, r0 = R * Math.min(1, 0.22 + 0.13 * f);
      for (k = 0; k < 3; k++) {
        r = r0 - k * (5 + f); if (r < 5) continue;
        for (i = 0; i < n; i++) {
          a = i / n * TAU; j = Math.floor(i / n * 40); if (f > 4 && hash(j, k + 5) < (f - 4) * 0.27) continue;
          jag = Math.abs(((i / n * 40) % 1) - 0.5) * (6 - k * 1.5);
          P.dot(c + Math.cos(a) * (r + jag - 2), c + Math.sin(a) * (r + jag - 2), k === 0 && f < 5 ? 1 : 0, k === 0 ? (f < 3 ? BONE[3] : BONE[2]) : (k === 1 ? FLESH[4] : FLESH[2]));
        }
      }
      for (i = 0; i < 16; i++) {
        a = (i + hash(i, 9) * 0.8) / 16 * TAU; r = R * Math.min(0.96, (0.12 + 0.125 * f) * (0.75 + hash(i, 8) * 0.4)); if (f === SC - 1 && i % 2) continue;
        shred(P, c + Math.cos(a) * r, c + Math.sin(a) * r, 3.4 + hash(i, 7) * 2.6, i + f * 0.8, 400 + i);
      }
    });
  }

  // ---- 丟在地上的那張皮：攤平的人形，最後一塊一塊爛掉（四格）
  function ragImg(f, s) {
    return img('rg' + f + ',' + s, 34, 30, function (P) {
      var i, j, parts = [[17, 14, 6, 7], [17, 5, 3.4, 3.4], [8, 9, 5, 2.2], [26, 11, 5, 2.2], [12, 23, 2.4, 5.4], [22, 24, 2.4, 5]];
      for (j = 0; j < 30; j++) for (i = 0; i < 34; i++) {
        var m = -9, k, p, v;
        for (k = 0; k < parts.length; k++) { p = parts[k]; v = 1 - Math.hypot((i - p[0]) / (p[2] + hash(s, k)), (j - p[1]) / (p[3] + hash(s, k + 9))); if (v > m) m = v; }
        if (m < 0 || hash((i >> 1) + s * 3, j >> 1) < f * 0.3 - m * 0.2) continue;
        P.set(i, j, m < 0.12 ? SKIN[0] : (hash(i >> 1, (j >> 2) + s) > 0.8 ? SKIN[1] : (j % 5 === 0 ? SKIN[1] : SKIN[2])));
      }
      if (f < 2) { P.dot(15, 5, 0, '#14121c'); P.dot(19, 5, 0, '#14121c'); P.line(16, 8, 18, 8, 0, '#14121c'); for (i = 9; i < 20; i += 2) P.set(17 + (i & 2 ? 1 : 0), i, FLESH[2]); }
    });
  }
  // ---- 四足奔行抓過的地面：三道抓痕（12 個方向 × 3 格：完整、斷開、剩幾點）
  function scarImg(q, f) {
    return img('gr' + q + ',' + f, 22, 22, function (P) {
      var a = q * TAU / 24, ux = Math.cos(a), uy = Math.sin(a), i, k;
      for (k = -1; k <= 1; k++) for (i = -7; i <= 7; i++) {
        if ((f === 1 && (i + 9 + k) % 4 === 0) || (f === 2 && (i + 9 + k * 2) % 4 !== 0)) continue;
        P.set(11 + ux * i - uy * k * 3, 11 + uy * i + ux * k * 3, Math.abs(i) < 5 && f === 0 ? '#1c1418' : '#2c2228');
      }
    });
  }
  // ---- 學舌：只有放的人自己看得到的提示——假的人留下的腳印、停下來之後一圈一圈的聲波
  function footImg(q, side) { return img('ft' + q + ',' + side, 9, 9, function (P) { var a = q * TAU / 24, ux = Math.cos(a), uy = Math.sin(a), i; for (i = -2; i <= 2; i++) { P.set(4 + ux * i, 4 + uy * i, SKIN[4]); if (i !== 0) P.set(4 + ux * i - uy, 4 + uy * i + ux, SKIN[3]); } }); }
  function waveImg(f, col) {
    return img('wv' + f + col, 58, 58, function (P) {
      var i, a, r = 5 + f * 4.4; for (i = 0; i < 170; i++) { a = i / 170 * TAU; if (((i / 170 * 12) % 1) > 0.62 - f * 0.07) continue; P.set(29 + Math.cos(a) * r, 29 + Math.sin(a) * r, col); if (f < 3) P.set(29 + Math.cos(a) * (r - 1), 29 + Math.sin(a) * (r - 1), col); }
    });
  }
  // ---- 恐懼：頭上的一張扭曲的臉（兩格輪流）、縫合的針腳
  function dreadImg(f) {
    return img('dr' + f, 13, 12, function (P) {
      var R = f ? ['..bbbbbbbbb..', '.bbbbbbbbbbb.', 'bbkkbbbbbkkbb', 'bkkkkbbbkkkkb', 'bbkkbbbbbkkbb', 'bbbbbkbkbbbbb', '.bbbkkkkkbbb.', '..bbkkkkkbb..', '..bbkkkkkbb..', '...bbkkkbb...', '....bbbbb....', '.............'] :
        ['.............', '..bbbbbbbbb..', '.bbbbbbbbbbb.', 'bbkkbbbbbkkbb', 'bbkkkbbbkkkbb', 'bbkkbbbbbkkbb', 'bbbbbbbbbbbbb', '.bbbbkkkbbbb.', '..bbkkkkkbb..', '...bbkkkbb...', '....bbbbb....', '.............'];
      for (var j = 0; j < 12; j++) for (var i = 0; i < 13; i++) { var c = R[j].charAt(i); if (c !== '.') P.set(i, j, c === 'k' ? '#14121c' : (i === 0 || i === 12 || j < 2 ? BONE[1] : BONE[2])); }
    });
  }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, col, size, gv) { if (bits.length < 150 && seen(x, y)) bits.push({ x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: col, s: size || 1, g: gv || 0 }); }
  function spray(x, y, n, speed, pal, dir, spread) {
    for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.2, 0.48), pal[1 + ((Math.random() * (pal.length - 1)) | 0)], Math.random() < 0.4 ? 2 : 1, 60); }
  }
  // kind：'torn' 飛散、'gather' 收攏（倒著播）、'scream' 撕皮
  function burst(kind, x, y, R, dur, follow) { if (seen(x, y) || kind === 'scream') { if (bursts.length > 14) bursts.shift(); bursts.push({ k: kind, x: x, y: y, r: R, t: 0, dur: dur, s: (Math.random() * 3) | 0, id: follow || 0 }); } }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = { t: 0, moving: false, phase: 0, run: false, swing: null, don: undefined, shed: undefined, mimic: undefined, fall: undefined }, PSW = { step: 0, k: 0 };
  function pose(e, v, now, fl, cdef) {
    if (!SW) return -1;
    var s = PS, sw = W[v.swingW], st = now - v.swingT, tot, ct = v.gzCastT === undefined ? -1 : now - v.gzCastT, d;
    if (v.moving) v.gzMv = now;
    s.t = now + (v.idle || 0); s.moving = v.gzMv !== undefined && now - v.gzMv >= 0 && now - v.gzMv < 0.09; s.phase = v.walk || 0;
    s.run = !!(fl & FL.DASH); s.swing = null; s.don = undefined; s.shed = undefined; s.mimic = undefined; s.fall = undefined;
    if (sw && sw.body && st >= 0) { tot = sw.windup + sw.active + 0.14; if (st < tot) { PSW.step = (v.swingStep || 0) % 3; PSW.k = st / tot; s.swing = PSW; } }
    if (e.act === ACT.DON) { d = (cdef.guise && cdef.guise.don) || 0.5; s.don = clamp01((now - (v.donT === undefined ? now : v.donT)) / d); }
    if (ct >= 0 && v.gzCast === 'shed' && ct < 0.5) s.shed = ct;
    if (ct >= 0 && v.gzCast === 'mimic' && ct < 0.55) s.mimic = ct;
    return SW.pick(s);
  }
  function lift() { return SW ? SW.LIFT : 9; }
  function toppled(e) { return !!((e.lx || 0) & LB.TOPPLE); }
  function marked(e, ch) { return !!(ch && ch.skinwalker) || !!((e.lx || 0) & LB.FLEE); }

  // 畫在人身上的：正在穿——收攏的皮；恐懼中的人（任何角色）——頭上一張扭曲的臉；奔行——眼洞拖出兩道光
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var I = ch && ch.skinwalker && ch.info && ch.info[dir] ? ch.info[dir][p] : null, x0 = x - (ch.ax || 0), y0 = y - (ch.ay || 0), i, k;
    if (I && (e.fl & FL.DASH)) {
      for (i = 0; i < 2; i++) { k = I.eyes[i]; if (!k) continue; g.fillStyle = GLOW; g.fillRect(Math.round(x0 + k[0]), Math.round(y0 + k[1]), 1, 1); g.fillStyle = FLESH[4]; g.fillRect(Math.round(x0 + k[0] - Math.cos(e.aim) * 3), Math.round(y0 + k[1] - Math.sin(e.aim) * 3), 2, 1); }
    }
    if ((e.lx || 0) & LB.FLEE) {
      mid(g, dreadImg(Math.floor(now * 7) & 1), x + ((Math.floor(now * 14) & 1) ? 1 : 0), y - 24 - (liftH || 0));
    }
  }

  // ---------------------------------------------------------------- 地面、最上層
  function drawGround(g, cam, now) {
    var i, o, f;
    for (i = 0; i < scars.length; i++) { o = scars[i]; f = Math.min(2, Math.floor(o.t / o.dur * 3)); mid(g, scarImg(o.q, f), o.x, o.y); }
    for (i = 0; i < rags.length; i++) { o = rags[i]; f = o.t < 3 ? 0 : Math.min(3, 1 + Math.floor((o.t - 3) / 0.35)); mid(g, ragImg(f, o.s), o.x, o.y); }
    for (i = 0; i < trails.length; i++) {                  // 學舌：腳印一步一步出現，停下來之後聲波往外
      o = trails[i]; var n = Math.floor(Math.min(o.t, o.dur) / o.dur * o.n), j;
      if (o.t < o.dur + 1.2) for (j = Math.max(0, n - 7); j < n; j++) mid(g, footImg(o.q, j & 1), o.x0 + (o.x1 - o.x0) * (j + 0.5) / o.n - Math.sin(o.a) * (j & 1 ? 2.5 : -2.5), o.y0 + (o.y1 - o.y0) * (j + 0.5) / o.n + Math.cos(o.a) * (j & 1 ? 2.5 : -2.5));
      f = o.t < o.dur ? Math.floor((o.t % 0.4) / 0.08) : Math.floor(((o.t - o.dur) % 0.3) / 0.06);
      if (o.t < o.dur + o.shoot) mid(g, waveImg(Math.min(4, f), o.t < o.dur ? SKIN[4] : GLOW), o.x0 + (o.x1 - o.x0) * Math.min(1, o.t / o.dur), o.y0 + (o.y1 - o.y0) * Math.min(1, o.t / o.dur));
    }
  }
  function drawTop(g, cam, now, ents) {
    var i, o, f, e;
    for (i = 0; i < slashes.length; i++) { o = slashes[i]; f = Math.min(SL - 1, Math.floor(o.t / o.dur * SL)); mid(g, slashImg(o.q, f, o.side, o.fin, o.r), o.x, o.y); }
    for (i = 0; i < bursts.length; i++) {
      o = bursts[i];
      if (o.id) { e = entIn(ents, o.id); if (e) { o.x = e.x; o.y = e.y; } }
      if (o.k === 'scream') { mid(g, screamImg(Math.min(SC - 1, Math.floor(o.t / o.dur * SC)), o.r), o.x, o.y); continue; }
      f = Math.min(SK - 1, Math.floor(o.t / o.dur * SK)); if (o.k === 'gather') f = SK - 1 - f;
      mid(g, tornImg(f, o.s, o.r, o.k === 'gather' ? 9 : 11), o.x, o.y - 2);
    }
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.fillStyle = o.c; f = o.t < o.dur * 0.5 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y), f, f); }
  }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }
  function keep(list, dt) { for (var i = list.length - 1; i >= 0; i--) { list[i].t += dt; if (list[i].t >= list[i].dur) list.splice(i, 1); } }
  function update(dt) {
    var i, b;
    for (i = 0; i < bits.length; i++) { b = bits[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; b.vx *= Math.exp(-3 * dt); }
    keep(bits, dt); keep(slashes, dt); keep(bursts, dt); keep(scars, dt);
    for (i = rags.length - 1; i >= 0; i--) { rags[i].t += dt; if (rags[i].t > 4.4) rags.splice(i, 1); }
    for (i = trails.length - 1; i >= 0; i--) { trails[i].t += dt; if (trails[i].t > trails[i].dur + trails[i].shoot + 0.3) trails.splice(i, 1); }
  }

  // ---------------------------------------------------------------- 每一幀跟著人的小東西
  function ambient(e, v, t, cdef) {
    if ((e.lx || 0) & LB.FLEE) { if (t - (v.gzF || 0) > 0.13) { v.gzF = t; bit(e.x + rnd(-6, 6), e.y - 8, rnd(-16, 16), rnd(-26, -8), rnd(0.25, 0.45), Math.random() < 0.6 ? '#bfe0ff' : BONE[2], 1, 90); } }      // 冷汗
    if (!isWalker(cdef)) return;
    if (e.fl & FL.DASH) {                                  // 四足奔行：沿路的抓痕、刨起來的碎屑
      if (t - (v.gzS || 0) > 0.035) {
        v.gzS = t; var q = ((Math.round(e.aim / (TAU / 24)) % 24) + 24) % 24, s = v.gzSide = -(v.gzSide || 1);
        if (scars.length < 40) scars.push({ x: e.x - Math.sin(e.aim) * 6 * s, y: e.y + Math.cos(e.aim) * 6 * s, q: q, t: 0, dur: 4.5 });
        spray(e.x, e.y + 4, 3, 70, ['', '#5a5e70', '#7d8496', SKIN[1]], e.aim + Math.PI, 0.6);
      }
    } else if (e.act === ACT.DON) { if (Math.random() < 0.5) bit(e.x + rnd(-12, 12), e.y + rnd(-12, 8), rnd(-8, 8), rnd(-20, -4), 0.35, Math.random() < 0.5 ? SKIN[3] : FLESH[3], 1, 0); }
    else if (t - (v.gzD || 0) > 1.1 + v.idle) { v.gzD = t; bit(e.x + rnd(-6, 6), e.y + rnd(-2, 6), 0, rnd(6, 14), 0.5, FLESH[2], 1, 20); }      // 皮底下偶爾滴一滴
  }

  // ---------------------------------------------------------------- 骨爪
  var RS = PA.Residue;                                  // 停留與殘留（V0.31）：材質 'flesh' 撕碎的皮。偽裝中、學舌都不留（不能透露）
  function swing(e, v, r) {
    var q = ((Math.round(e.aim / (TAU / 24)) % 24) + 24) % 24, fin = (v.swingStep || 0) % 3 === 2;
    if (slashes.length > 20) slashes.shift();
    slashes.push({ x: e.x, y: e.y - 2, q: q, side: (v.swingStep & 1) ? -1 : 1, fin: fin, r: Math.round(r), t: 0, dur: fin ? 0.24 : 0.2 });
    if (fin) for (var i = -1; i <= 1; i++) RS.add('thrust', { x: e.x + Math.cos(e.aim) * r * 0.35, y: e.y - 2 + Math.sin(e.aim) * r * 0.35, r: r * 0.72, a: e.aim + i * 0.34, th: 3.5, m: 'flesh', at: 0.18, t: 0.5 });      // 第三下往前撕開三道
    else RS.add('claw', { x: e.x, y: e.y - 2, r: r, a: e.aim, half: 0.95, th: 2.5, gap: 5, m: 'flesh', at: 0.15, t: 0.4 });
  }
  function onHit(kind, x, y, dir, dmg, fin, mine, toMe) {
    var A = Audio(), F = FX();
    if (kind === 'claw') { spray(x, y, fin ? 9 : 5, 90, FLESH, dir, 0.7); if (fin) spray(x, y, 3, 70, BONE, dir, 0.9); if (A) A.play('clawrip', x, y, fin ? 1 : 0, mine ? 0.8 : 0.45); return; }
    spray(x, y, 14, 120, FLESH, dir, 0.9); spray(x, y, 6, 90, BONE, dir, 1.2);                                    // 四足奔行：撲倒
    if (A) { A.play('pounce', x, y, undefined, mine ? 1 : 0.6); }
    F.strike(2, x, y, dir, mine, { onMe: toMe, col: '#ffd2b8' }); RS.add('burst', { x: x, y: y, r: 26, n: 11, m: 'flesh', at: 0.2, t: 1.1 }); RS.add('cone', { x: x, y: y, r: 34, a: dir, half: 0.5, m: 'dust', dim: 1, at: 0.16, t: 1 }); RS.mark('crack', { x: x, y: y + 3, r: 14, m: 'stone', t: 6 });
    if (mine) F.shake(5, 0.26);
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, nameOf, charOfId, HUD }
  function setCast(v, k, t) { v.gzCast = k; v.gzCastT = t; }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, p = ctx.entOf(id), v = ctx.V(id), q = ctx.quiet, A = Audio(), F = FX();
    if (ck.kind === 'dash') {
      if (ph === 1) { v.castT = t; v.gzCast = ''; if (p && !q) { RS.add('cone', { x: p.x, y: p.y + 4, r: 30, a: p.aim + Math.PI, half: 0.6, m: 'dust', dim: 1, at: 0.12, t: 0.9 }); spray(p.x, p.y + 5, 10, 90, ['', '#5a5e70', '#7d8496', SKIN[1]], p.aim + Math.PI, 0.9); if (A) A.play('beastrun', p.x, p.y, undefined, me ? 1 : 0.7); } }
      return true;
    }
    if (ck.kind === 'shed') {
      if (ph === 0) { if (me) { ctx.HUD.toast('身上沒有皮可以撕', '#aab4c4'); if (A) A.play('dry'); } return true; }
      if (ph !== 1) return true;
      setCast(v, 'shed', t);
      var x = e[6] === undefined ? (p ? p.x : 0) : e[6], y = e[7] === undefined ? (p ? p.y : 0) : e[7], R = e[8] || ck.radius;
      if (q) return true;
      RS.add('burst', { x: x, y: y, r: R * 0.8, n: 17, m: 'flesh', dim: 1.6, at: 0.44, t: 2.2 }); RS.add('ring', { x: x, y: y, r: R * 0.95, th: 6, m: 'dust', dim: 1.6, at: 0.48, t: 1.6 }); RS.add('pool', { x: x, y: y, r: 26, m: 'flesh', at: 0.4, t: 2.6 }); RS.mark('scorch', { x: x, y: y + 3, r: 13, m: 'blood', t: 7 });
      burst('scream', x, y, R, 0.5); burst('torn', x, y, 34, 0.45); spray(x, y, 22, 150, FLESH); spray(x, y, 12, 130, SKIN);
      if (rags.length > 6) rags.shift(); rags.push({ x: x + (Math.random() < 0.5 ? -1 : 1) * rnd(15, 21), y: y + rnd(6, 14), t: 0, s: 1 + ((Math.random() * 3) | 0) });
      if (A) A.play('shedscream', x, y, undefined, me ? 1 : 0.9);
      if (me) { F.shake(7, 0.4); ctx.HUD.toast(ck.name + (e[3] ? '：嚇退 ' + e[3] + ' 人' : ''), KIND_COL.shed); } else if (seen(x, y)) F.shake(3.5, 0.3);
      return true;
    }
    return ck.kind === 'mimic';                            // 學舌：自己的提示在 wr 階段 7
  }
  var LOST = ['時間到了', '一動手就露餡了', '受傷露餡了', '被控制露餡了', '', '', ''];
  function skinName(ch, name) { return name || C.at(ch).name; }
  function onEvent(e, t, ctx) {
    var id = e[1], me = id === ctx.me, p = ctx.entOf(id), v, q = ctx.quiet, A = Audio(), F = FX(), ph = e[2], x = e[3], y = e[4];
    if (e[0] === 'mi') { lastMi = { x0: e[2], y0: e[3], x1: e[4], y1: e[5], dur: Math.max(0.05, e[6]), shoot: (e[10] || 0) + (e[8] || 0) * (e[9] || 0) }; return; }
    v = ctx.V(id);
    if (e[0] === 'fle') {                                  // ['fle', 被嚇到的人, 幾秒, 誰]
      v.fled = true;
      if (me) { ctx.HUD.toast('恐懼：' + (Math.round(e[2] * 10) / 10) + ' 秒內不能操作', KIND_COL.shed); if (!q) { if (A) A.play('warn'); F.shake(4, 0.25); } }
      if (p && !q) { spray(p.x, p.y - 8, 6, 60, BONE); if (!me && seen(p.x, p.y)) F.number(p.x, p.y - 22, '恐懼', '#d9695a', 1.1); }
      return;
    }
    switch (ph) {
      case 0: if (me) { ctx.HUD.toast(e[5] === 1 ? '沒有皮：先擊殺一名玩家' : e[5] === 3 ? '扛著旗裝不了別人' : '現在穿不上去', '#aab4c4'); if (A) A.play('dry'); } return;
      case 1: v.donT = t; if (!q) { burst('gather', x, y, 24, e[5] || 0.5, id); if (A) A.play('skinwear', x, y, undefined, me ? 0.9 : 0.6); } return;
      case 2:                                              // 穿好了（只有自己和隊友收得到）
        if (!q) burst('gather', x, y, 14, 0.18, id);
        if (me) { var sk = PA.Net && PA.Net.me && PA.Net.me.wr; ctx.HUD.toast('現在你是「' + skinName(e[5], sk ? sk[3] : '') + '」', KIND_COL.mimic); if (A) A.play('skindone'); }
        return;
      case 3: case 4:
        if (!q) { RS.add('pool', { x: x, y: y + 2, r: ph === 3 ? 14 : 20, m: 'flesh', at: 0.3, t: 1 }); burst('torn', x, y, ph === 3 ? 22 : 30, ph === 3 ? 0.32 : 0.42); spray(x, y, ph === 3 ? 6 : 16, ph === 3 ? 60 : 110, ph === 3 ? SKIN : FLESH); if (A) A.play('skintear', x, y, ph === 4 ? 1 : 0, me ? 1 : 0.7); }
        if (ph === 4 && !q && e[6] !== 4 && e[6] !== 5) { if (seen(x, y)) F.number(x, y - 22, '露餡', '#d9695a', 1.2); if (me) F.shake(3, 0.2); }
        if (me && ph === 3) ctx.HUD.toast('脫下了，皮還留著', '#c9a88c'); else if (me && LOST[e[6]]) ctx.HUD.toast(LOST[e[6]], '#d9695a');
        return;
      case 5: if (me) { ctx.HUD.toast('剝下「' + skinName(e[5], e[6]) + '」的皮：按 X 穿上', KIND_COL.mimic); if (A) A.play('skingain'); if (!q && p) burst('gather', p.x, p.y, 30, 0.45, id); } return;
      case 6: if (me) ctx.HUD.toast('穿到一半被打斷了' + (e[5] ? '，皮還在' : ''), '#aab4c4'); return;
      case 7:
        setCast(v, 'mimic', t);
        if (me && A) A.play('mimiccast');
        if (me && lastMi && Math.abs(lastMi.x0 - x) < 0.2 && Math.abs(lastMi.y0 - y) < 0.2) {
          var m = lastMi, a = Math.atan2(m.y1 - m.y0, m.x1 - m.x0), len = Math.hypot(m.x1 - m.x0, m.y1 - m.y0);
          if (trails.length > 3) trails.shift();
          trails.push({ x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, a: a, q: ((Math.round(a / (TAU / 24)) % 24) + 24) % 24, n: Math.max(1, Math.round(len / 13)), dur: m.dur, shoot: m.shoot, t: 0 });
        }
        return;
    }
  }

  // ---------------------------------------------------------------- 倒下：五格逐格播完，最後一格留在地上；最後一塊一塊爛掉（不是淡出）
  function corpse(g, c, now, ch) {
    if (!ch || !ch.skinwalker) return false;
    g.globalAlpha = 1;
    var age = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, p = SW.pick({ fall: age }), k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k);
    var x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f;
    if (age < 6.6) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.6) / 0.17); if (f > 7) return true;
    g.drawImage(rotImg(ch, dir, p, f), x, y);
    return true;
  }
  function rotImg(ch, dir, p, f) {
    var n = ch.cell;
    return img('rot' + dir + ',' + f, n, n, function (P) {
      var src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), x, y, i, v, th = (f + 1) / 8;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        i = (y * n + x) * 4; if (!src[i + 3]) continue;
        v = hash(x >> 1, (y >> 1) + 60) * 0.55 + hash(x >> 3, (y >> 3) + 90) * 0.45; if (v < th * 0.95 - 0.05) continue;
        if (v < th * 0.95 + 0.05) P.set(x, y, FLESH[1]); else { P.d[i] = src[i]; P.d[i + 1] = src[i + 1]; P.d[i + 2] = src[i + 2]; P.d[i + 3] = 255; }
      }
    });
  }

  function reset() { bits.length = slashes.length = bursts.length = scars.length = rags.length = trails.length = 0; lastMi = null; }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Guise.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }

  PA.Guise = {
    isMine: isMine, isWalker: isWalker, toppled: toppled, marked: marked, colorOf: function (k) { return KIND_COL[k] || KIND_COL.dash; },
    pose: guard('pose', pose, false, -1), lift: lift,
    over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true),
    update: guard('update', update), ambient: guard('ambient', ambient), swing: guard('swing', swing), onHit: guard('onHit', onHit),
    onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), corpse: guard('corpse', corpse, false, false), reset: reset,
    debug: { calls: calls, errs: errSeen, get made() { return made; }, lists: { bits: bits, slashes: slashes, bursts: bursts, scars: scars, rags: rags, trails: trails }, imgs: { slash: slashImg, torn: tornImg, scream: screamImg, rag: ragImg, scar: scarImg, dread: dreadImg, wave: waveImg } }
  };
})();
