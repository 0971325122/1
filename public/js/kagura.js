/*
 * PIXEL ARENA - 角色「巫女」的畫面（V0.27）：姿勢、紙垂、供奉的鳥居、神樂、結界、淨化、烈焰、無我、三千大世界、森羅的光點、倒下
 *
 * 伺服器的事件、快照格式寫在 server/miko.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖是 public/js/miko.js（PA.Miko），其他的像素影格是 public/js/mikoart.js（PA.MikoArt）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Kagura：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → under()、over()；draw()：地面 drawGround()、最上層 drawTop()、最後 drawScreen()；屍體 → corpse()
 *   game.js     cs 事件 → onSkill()；m 開頭的事件 → onEvent()；st 事件 → onSwap()；shot 事件 → fan()；onHit() → onHit()；swingFx() → swing()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *   effects.js  紙垂的子彈 → bullet()
 *
 * 效能：每一格第一次用到才算、貼到小畫布上存起來（img()）；大的影格用半解析度，貼的時候放大兩倍；一幀花在算影格的時間超過 SPEND 就先沿用上一格（big()）。
 * 拔刀的白光整招只有一次（一條線），沒有整個畫面的閃爍；設定關掉「畫面震動」時，空間錯開的距離縮到最小。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, MK = PA.Miko, A = PA.MikoArt, LB = C.lure, View = PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H };
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, WHITE = A.WHITE, RED = A.RED, GOLD = A.GOLD, HELL = A.HELL, hash = A.hash;
  var KINDS = { kagura: 1, kekkai: 1, harae: 1, homura: 1, muga: 1, sanzen: 1 }, MINE = LB.BOUND | LB.KNEEL | LB.SCORCH | LB.TORII;

  var errSeen = {}, calls = {}, store = {}, lru = [], made = 0, spent = 0, SPEND = 3, KEEP = 260, bits = [], shots = [], cuts = [], born = {}, hurtAt = {}, broken = {}, red = 0, ducked = 1;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isMiko(c) { return !!c && !!c.look && c.look.head === 'miko'; }
  function q24(a) { return ((Math.round(a / TAU * 24) % 24) + 24) % 24; }
  function shaking() { return !PA.Settings || PA.Settings.data.shake !== false; }

  function img(key, make) {
    var s = store[key], P, c, g, im;
    if (s) return s;
    var t0 = window.performance ? performance.now() : 0;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); c.zz = P.z || 1;
    made++; spent += (window.performance ? performance.now() : 0) - t0; return (store[key] = c);
  }
  // 比較大、或方向很多種的影格：這一幀已經算太久就沿用這個特效的上一格；只留最近用到的 KEEP 張
  function big(o, key, make) {
    if (!store[key]) {
      if (spent > SPEND && o.im) return o.im;
      lru.push(key); if (lru.length > KEEP) delete store[lru.shift()];
    }
    return (o.im = img(key, make));
  }
  function mid(g, I, x, y) { var z = I.zz || 1; if (z === 1) g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); else g.drawImage(I, Math.round(x) - (I.width >> 1) * z, Math.round(y) - (I.height >> 1) * z, I.width * z, I.height * z); }
  function wardImg(o, r, f, hurt, foe) { return big(o, 'wd' + r + ',' + f + hurt + (foe ? 'e' : 'a'), function () { return A.ward(r, f, hurt, foe); }); }
  function toriiImg(f, faint) { return img('to' + f + (faint ? 'f' : ''), function () { return A.torii(f, faint); }); }
  function flameImg(v, f) { return img('fl' + v + f, function () { return A.flame(v, f); }); }
  function shrineImg(o, r, f, glow) { return big(o, 'sh' + r + ',' + f + glow, function () { return A.shrine(r, f, glow); }); }
  function pressImg(o, r, f) { return big(o, 'pr' + r + ',' + f, function () { return A.press(r, f); }); }
  // 場上有巫女：每隔幾幀先算好一張大的（結界、神龕、淨化、第二斬），第一次放的時候就不用當場算
  var warm = null, warmN = 0;
  function warmUp(c) {
    if (warm === null) {
      warm = []; var i, kk = C.skillOfKind(c, 'kekkai'), sk = C.skillOfKind(c, 'sanzen'), hk = C.skillOfKind(c, 'harae'), O = {};
      for (i = 0; i < A.TORII; i++) warm.push(toriiImg.bind(null, i, false));
      for (i = 0; i < A.WARD && kk; i++) { warm.push(wardImg.bind(null, O, kk.radius, i, 0, true)); }
      for (i = 0; i < A.SHRINE && sk; i++) warm.push(shrineImg.bind(null, O, sk.radius, i, 0));
      for (i = 0; i < 4 && sk; i++) warm.push(shrineImg.bind(null, O, sk.radius, 6, i));
      for (i = 0; i <= A.PRESS && sk; i++) warm.push(pressImg.bind(null, O, sk.radius, i));
      for (i = 0; i < A.HARAE && hk; i++) warm.push(haraeImg.bind(null, O, hk.radius, i, 0));
    }
    if (warm.length && ++warmN % 6 === 0) warm.shift()();
  }
  function haraeImg(o, r, f, ans) { return big(o, 'hr' + r + ',' + f + (ans ? 'a' : ''), function () { return A.harae(r, f, ans); }); }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, col, size, gv) { if (bits.length < 170 && seen(x, y)) bits.push({ x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: col, s: size || 1, g: gv || 0 }); }
  function spray(x, y, n, speed, pal, dir, spread, gv) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.22, 0.55), pal[(Math.random() * pal.length) | 0], Math.random() < 0.4 ? 2 : 1, gv === undefined ? 40 : gv); } }
  function shot(k, x, y, dur, o) { if (!seen(x, y, 200)) return null; if (shots.length > 60) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {}, PSW = { step: 0, k: 0 }, PSM = { n: 0, k: 0 };
  function times(cdef) { return C.skillOfKind(cdef, 'sanzen'); }
  function pose(e, v, now, fl, cdef) {
    if (!MK) return -1;
    var s = PS, sw = W[v.swingW], st = now - v.swingT, tot, ct = v.mkCastT === undefined ? -1 : now - v.mkCastT, hk;
    if (v.moving) v.mkMv = now;
    s.set = C.setOfBits(cdef, e.ps || 0) ? 1 : 0; s.t = now + (v.idle || 0); s.moving = v.mkMv !== undefined && now - v.mkMv >= 0 && now - v.mkMv < 0.09; s.phase = v.walk || 0;
    s.swing = s.muga = null; s.dance = s.harae = s.swept = s.cast = s.homura = s.world = s.turn = s.fall = undefined;
    if (e.act === ACT.SANZEN) { s.set = 1; s.times = times(cdef); s.world = v.mkWorldT ? now - v.mkWorldT : 0; return MK.pick(s); }
    if (e.act === ACT.TURN) { if (!v.mkTurn) v.mkTurn = now; s.turn = clamp01((now - v.mkTurn) / ((cdef.sets && cdef.sets.swap) || 0.4)); return MK.pick(s); } v.mkTurn = 0;
    if (e.act === ACT.KAGURA) { if (!v.mkDance) v.mkDance = now; s.dance = now - v.mkDance; return MK.pick(s); } v.mkDance = 0;
    if (e.act === ACT.HARAE) { if (!v.mkHarae) v.mkHarae = now; hk = C.skillOfKind(cdef, 'harae'); s.harae = clamp01((now - v.mkHarae) / ((hk && hk.charge) || 1)); return MK.pick(s); } v.mkHarae = 0;
    if (ct >= 0) { if (v.mkCast === 'harae') s.swept = ct; else if (v.mkCast === 'cast') s.cast = ct; else if (v.mkCast === 'homura' && ct < 0.5) { s.homura = ct / 0.22; s.set = 1; return MK.pick(s); } }
    if (v.mkMugaT !== undefined && now - v.mkMugaT >= 0 && now - v.mkMugaT < 0.3 && s.set) { PSM.n = v.mkMugaN || 0; PSM.k = (now - v.mkMugaT) / 0.27; s.muga = PSM; }
    if (sw && sw.body && st >= 0 && !s.muga) { tot = sw.windup + sw.active + 0.16; if (st < tot) { PSW.step = (v.swingStep || 0) % 3; PSW.k = st / tot; s.swing = PSW; } }
    return MK.pick(s);
  }
  function lift() { return MK ? MK.LIFT : 8; }
  function marked(e, ch) { return !!(ch && ch.miko) || !!((e.lx || 0) & MINE); }

  // 人的底下：滿層時身後的鳥居、神樂的一圈、詠唱時聚過來的字、無我的影子
  function under(g, e, v, now, x, y, ch) {
    var lx = e.lx || 0, f = Math.floor(now * 9), t;
    if (lx & LB.TORII) mid(g, toriiImg(Math.floor(now * 5) & 3, true), x - Math.round(Math.cos(e.aim) * 4), y - 17 - Math.round(Math.sin(e.aim) * 3));
    if (!ch || !ch.miko) return;
    if (e.act === ACT.KAGURA) { f = Math.floor(now * 12) % A.DANCE; mid(g, img('da' + f + (v.mkAns ? 'a' : ''), function () { return A.dance(f, v.mkAns); }), x, y); }
    else if (e.act === ACT.HARAE || e.act === ACT.SANZEN) { t = e.act === ACT.SANZEN; f = Math.floor(now * 8) % 6; mid(g, img('ch' + f + (t ? 'e' : ''), function () { return A.chant(f, t); }), x, y); }
  }
  // 人的上面：身上的火、纏住的絲線、跪倒（任何角色）；荒魂發紅的雙眼
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var I = ch && ch.miko && ch.info && ch.info[dir] ? ch.info[dir][p] : null, lx = e.lx || 0, f = Math.floor(now * 9), i, k;
    if (I && e.act === ACT.SANZEN && I.eyes) for (i = 0; i < 2; i++) { k = I.eyes[i]; if (k) { g.fillStyle = HELL[4]; g.fillRect(Math.round(x - ch.ax + k[0]) - 1, Math.round(y - ch.ay + k[1]), 3, 1); } }
    if (lx & LB.SCORCH) mid(g, img('sc' + f % 6, function () { return A.scorch(f % 6); }), x, y + 1);
    if (lx & LB.BOUND) mid(g, img('bd' + (f >> 1 & 3), function () { return A.bound(f >> 1 & 3); }), x, y);
    if (lx & LB.KNEEL) mid(g, img('we' + (f & 3), function () { return A.weight(f & 3); }), x, y - 13 - (liftH || 0));
  }

  // ---------------------------------------------------------------- 地上：神龕、燒焦的扇形和火、白痕、塌陷
  function flameSpots(o) {
    if (o.spots) return o.spots;
    var l = [], i, half = o.arc * Math.PI / 360, n = PA.Touch && PA.Touch.active ? 15 : 22;
    for (i = 0; i < n; i++) { var r = 14 + Math.sqrt((i + 0.5) / n) * (o.range - 20), a = o.ang + (((i * 0.618 + hash(o.id, 5)) % 1) * 2 - 1) * half * 0.94; l.push([Math.round(o.x + Math.cos(a) * r), Math.round(o.y + Math.sin(a) * r), i % 3, (hash(o.id, i) * 6) | 0]); }
    l.sort(function (p, q) { return p[1] - q[1]; });
    return (o.spots = l);
  }
  var fireOf = {}, worldOf = {}, RS = PA.Residue;      // 停留與殘留（V0.31）：和魂 'paper' 紙屑、荒魂 'ember' 火星
  function drawGround(g, cam, now) {
    var N = Net(), l, i, k, o, s, f, r;
    if (!N.joined) return;
    for (i = 0, l = N.kz || []; i < l.length; i++) {       // 三千大世界：[編號, x, y, 半徑, 過了幾秒, 角度, 自己人的, 神明回應]
      o = l[i]; r = o[3]; if (!seen(o[1], o[2], r + 40)) continue;
      s = worldOf[o[0]] || (worldOf[o[0]] = { t0: now - o[4] }); var T = C.skillOfKind(C.get('miko'), 'sanzen'), u = now - s.t0;
      f = u < T.warn * 0.7 ? Math.min(A.SHRINE - 1, Math.floor(u / (T.warn * 0.7) * A.SHRINE)) : A.SHRINE;
      mid(g, shrineImg(s, r, f, u < T.warn ? 0 : Math.min(3, Math.floor((u - T.warn) / T.charge * 3.99))), o[1], o[2]);
      if (u > T.t2) { s.p = s.p || {}; k = Math.floor((u - T.t2) / 0.07); mid(g, pressImg(s.p, r, Math.min(A.PRESS, k)), o[1], o[2]); }
      for (k = 0; k < 8; k++) { var a = k / 8 * TAU + TAU / 16; if (Math.sin(a) > 0) continue; gate(g, o, a, u, T); }      // 後面那幾座鳥居（前面的蓋在人身上，見 drawTop）
    }
    for (i = 0; i < shots.length; i++) if (shots[i].k === 'dent') { o = shots[i]; if (o.dur - o.t > 0.5 || (Math.floor(o.t * 12) & 1)) mid(g, pressImg(o, o.r, A.PRESS), o.x, o.y); }
    for (i = 0, l = N.kf || []; i < l.length; i++) {       // 地上的火：[編號, x, y, 角度, 距離, 角度範圍, 還剩幾秒, 自己人的]
      o = fireOf[l[i][0]] || (fireOf[l[i][0]] = { id: l[i][0], x: l[i][1], y: l[i][2], ang: l[i][3], range: l[i][4], arc: l[i][5], t0: now });
      o.left = l[i][6]; o.seen = now; RS.zone('kf' + o.id, now + o.left, now, [['fan', { x: o.x, y: o.y, r: o.range * 0.94, a: o.ang, half: o.arc * Math.PI / 360 * 0.94, m: 'ember', dim: 2.3, al: 0.6, t: 1.2 }]]); if (!seen(o.x, o.y, o.range)) continue;
      k = q24(o.ang); mid(g, big(o, 'bn' + k + ',' + o.range + ',' + o.arc, function () { return A.burnt(k, o.range, o.arc); }), o.x, o.y);
      s = flameSpots(o); f = Math.floor(now * 11);
      for (r = 0; r < s.length; r++) { var age = now - o.t0 - r * 0.012, v = s[r][2]; if (age < 0) continue; if (age < 0.09 || o.left < 0.35 + (r % 4) * 0.12) v = 2; if (o.left < (r % 5) * 0.07) continue; g.drawImage(flameImg(v, (f + s[r][3]) % A.FIRE), s[r][0] - 8, s[r][1] - 20); }
    }
  }
  // 圍著神龕的八座鳥居：一座接一座升起來
  function gate(g, o, a, u, T) {
    var k = Math.round(a / TAU * 8), f = Math.floor((u - (k % 8) * 0.025) / (T.warn * 0.13)); if (f < 0) return;
    if (u > T.t3 + 0.1) return;
    var I = toriiImg(Math.min(A.TORII - 1, f), false); g.drawImage(I, Math.round(o[1] + Math.cos(a) * (o[3] + 4)) - (I.width >> 1), Math.round(o[2] + Math.sin(a) * (o[3] + 4)) - I.height + 6);
  }

  // ---------------------------------------------------------------- 蓋在人身上的：結界、鳥居、絲線、斬擊、白痕、光點
  function drawTop(g, cam, now, ents) {
    var N = Net(), l, i, k, o, s, f, r;
    if (!N.joined) return;
    if (PA.Touch && PA.Touch.active && (s = PA.Touch.skillDrag()) && s.k.kind === 'kekkai' && (o = entIn(ents, N.myId))) {      // 觸控拖曳中：結界會落在哪裡
      r = Math.min(s.L, s.k.range); g.fillStyle = GOLD[2];
      for (i = 0; i < 40; i++) if ((i + Math.floor(now * 8)) % 4 < 2) { k = i / 40 * TAU; g.fillRect(Math.round(o.x + Math.cos(s.a) * r + Math.cos(k) * s.k.radius) - 1, Math.round(o.y + Math.sin(s.a) * r + Math.sin(k) * s.k.radius) - 1, 2, 2); }
    }
    for (i = 0, l = N.kw || []; i < l.length; i++) {       // 結界：[編號, x, y, 半徑, 立著, 還剩幾秒, 剩幾成, 自己人的]
      o = l[i]; if (!seen(o[1], o[2], o[3] + 20)) continue; s = born[o[0]] || (born[o[0]] = { t: now, im: null }); s.at = now;
      if (!o[4]) { talismans(g, o, s, now); continue; }
      f = Math.floor(now * 7) % A.WARD; if (o[5] < 0.6 && (Math.floor(now * 10) & 1)) g.globalAlpha = 0.55;
      k = hurtAt[o[0]] && now - hurtAt[o[0]] < 0.09 ? 1 : 0;
      mid(g, wardImg(s, o[3], f, o[6] > 0.67 ? 0 : (o[6] > 0.34 ? 1 : 2), !o[7]), o[1] + k, o[2]); g.globalAlpha = 1;
    }
    for (i = 0, l = N.kz || []; i < l.length; i++) {
      o = l[i]; if (!seen(o[1], o[2], o[3] + 40)) continue; s = worldOf[o[0]]; if (!s) continue; var T = C.skillOfKind(C.get('miko'), 'sanzen'), u = now - s.t0;
      for (k = 0; k < 8; k++) { r = k / 8 * TAU + TAU / 16; if (Math.sin(r) > 0) gate(g, o, r, u, T); }
      if (ents && u > T.warn) for (k = 0; k < ents.length; k++) { var e = ents[k]; if (!e.alive || !((e.lx || 0) & LB.BOUND)) continue; f = u < T.warn + 0.24 ? Math.min(2, Math.floor((u - T.warn) / 0.08)) : (u > T.t3 ? 7 + Math.min(1, Math.floor((u - T.t3) / 0.1)) : 3 + Math.floor(now * 9 + k) % 4); r = img('th' + f, A.threads.bind(null, f)); g.drawImage(r, Math.round(e.x) - 13, Math.round(e.y) - 130); }
    }
    for (i = 0; i < shots.length; i++) {
      o = shots[i]; if (o.t < 0) continue; f = o.t / o.dur;
      switch (o.k) {
        case 'whip': f = Math.min(A.WHIP - 1, Math.floor(f * A.WHIP)); mid(g, big(o, 'wh' + o.q + ',' + f + o.sd + (o.fin ? 'f' : '') + o.r + (o.evil ? 'e' : ''), function () { return A.whip(o.q, f, o.sd, o.fin, o.r, o.evil); }), o.x, o.y); break;
        case 'cut': f = Math.min(A.CUT - 1, Math.floor(f * A.CUT)); mid(g, big(o, 'cu' + o.q + ',' + f + o.sd + o.r, function () { return A.cut(o.q, f, o.sd, o.r); }), o.x, o.y); break;
        case 'scar': f = o.t < 0.06 ? 0 : (o.dur - o.t < 0.07 ? 4 : (o.dur - o.t < 0.15 ? 3 : 1 + (Math.floor(o.t * 6) & 1))); mid(g, big(o, 'sr' + o.q + ',' + f + ',' + o.L, function () { return A.scar(o.q, f, o.L); }), o.x, o.y); break;
        case 'homura': f = Math.min(A.SLASH - 1, Math.floor(f * A.SLASH)); mid(g, big(o, 'ho' + o.q + ',' + f + ',' + o.r + ',' + o.arc, function () { return A.homura(o.q, f, o.r, o.arc); }), o.x, o.y); break;
        case 'harae': f = Math.min(A.HARAE - 1, Math.floor(f * A.HARAE)); mid(g, haraeImg(o, o.r, f, o.ans), o.x, o.y); break;
        case 'break': f = Math.min(A.BREAK - 1, Math.floor(f * A.BREAK)); mid(g, big(o, 'bk' + o.r + ',' + f, function () { return A.wardBreak(o.r, f); }), o.x, o.y); break;
        case 'tap': f = Math.min(A.TAP - 1, Math.floor(f * A.TAP)); mid(g, img('tp' + o.q + ',' + f + (o.foe ? 'e' : ''), function () { return A.tap(o.q, f, o.foe); }), o.x, o.y); break;
        case 'clean': f = Math.min(A.CLEAN - 1, Math.floor(f * A.CLEAN)); r = o.id && entIn(ents, o.id); if (r) { o.x = r.x; o.y = r.y; } mid(g, img('cl' + f, function () { return A.clean(f); }), o.x, o.y - 12); break;
        case 'sweep': f = Math.min(A.SWEEP - 1, Math.floor(f * A.SWEEP)); mid(g, big(o, 'sw' + o.r + ',' + f + ',' + o.q, function () { return A.sweep(o.r, f, o.q); }), o.x, o.y); break;
      }
    }
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.fillStyle = o.c; f = o.t < o.dur * 0.5 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y), f, f); }
    if (N.me && N.me.sn) for (i = 0, l = N.me.sn, f = Math.floor(now * 5); i + 1 < l.length; i += 2) mid(g, img('mo' + (f + i & 3), A.mote.bind(null, f + i & 3)), l[i], l[i + 1]);      // 森羅：牆後面的敵人
    if (N.me && N.me.sg && N.yb) for (i = 0; i < N.yb.length; i++) if (N.me.sg.indexOf(N.yb[i][0]) >= 0) { f = Math.floor(now * 6) & 3; mid(g, img('se' + f, A.seal.bind(null, f)), N.yb[i][1], N.yb[i][2] - 1); }      // 看穿的陷阱、壞禮物
  }
  // 八張符從巫女手上甩出去、飛到各自的位置立好
  function talismans(g, o, s, now) {
    var K = C.skillOfKind(C.get('miko'), 'kekkai'), u = clamp01(1 - o[5] / K.fly), i, j, a, x0 = s.x === undefined ? o[1] : s.x, y0 = s.y === undefined ? o[2] : s.y, kk = u * (2 - u);
    for (i = 0; i < 32; i++) if ((i + Math.floor(now * 14)) % 4 < 2) { a = i / 32 * TAU; g.fillStyle = o[7] ? GOLD[2] : RED[3]; g.fillRect(Math.round(o[1] + Math.cos(a) * o[3]) - 1, Math.round(o[2] + Math.sin(a) * o[3]) - 1, 2, 2); }
    for (i = 0; i < 8; i++) {
      a = i / 8 * TAU - Math.PI / 2; var x = x0 + (o[1] + Math.cos(a) * o[3] - x0) * kk, y = y0 + (o[2] + Math.sin(a) * o[3] - y0) * kk - Math.sin(kk * Math.PI) * 26, q = Math.floor(now * 22 + i) & 7, d = ((Math.round((a + u * 7) / TAU * 16) % 16) + 16) % 16;
      j = img('of' + d + ',' + q, function () { var P = A.Pix(17, 17); A.paper(P, 8, 8, d / 16 * TAU, q, false, true); return P.ink(); }); g.drawImage(j, Math.round(x) - 8, Math.round(y) - 8);
    }
  }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }

  // ---------------------------------------------------------------- 整個畫面：慢慢染紅、拔刀的一條白線、空間沿著線錯開（在攝影機座標之外畫）
  function drawScreen(g, cam, w, h, now) {
    var i, c, k, res = View.res || 1;
    if (red > 0.02) { k = Math.round(red * 10) / 10; g.globalAlpha = 0.34 * k; g.fillStyle = '#5c0612'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.5 * k; g.fillStyle = '#1c0208'; g.fillRect(0, 0, w, Math.round(20 * k)); g.fillRect(0, h - Math.round(20 * k), w, Math.round(20 * k)); g.globalAlpha = 1; }
    for (i = 0; i < cuts.length; i++) {
      c = cuts[i]; var x = c.x - cam.x, y = c.y - cam.y, ca = Math.cos(c.a), sa = Math.sin(c.a), R = c.r + 10;
      if (x < -R || y < -R || x > w + R || y > h + R) continue;
      if (c.t >= c.off) {                                  // 錯開：線的兩邊各往反方向滑開，再一格一格合回去
        var st = Math.floor((c.t - c.off) / 0.055), D = [8, 18, 22, 22, 21, 17, 10, 5, 2][st]; if (D === undefined) continue; if (!shaking()) D = Math.min(D, 2);
        var x0 = Math.max(0, Math.round(x - R)), y0 = Math.max(0, Math.round(y - R)), x1 = Math.min(w, Math.round(x + R)), y1 = Math.min(h, Math.round(y + R)), sd;
        if (x1 - x0 < 4 || y1 - y0 < 4) continue;
        var S = scratch((x1 - x0) * res, (y1 - y0) * res); S.g.clearRect(0, 0, S.c.width, S.c.height); S.g.drawImage(g.canvas, x0 * res, y0 * res, (x1 - x0) * res, (y1 - y0) * res, 0, 0, (x1 - x0) * res, (y1 - y0) * res);
        for (sd = -1; sd <= 1; sd += 2) {
          g.save(); g.beginPath(); g.arc(x, y, c.r, c.a + (sd > 0 ? 0 : Math.PI), c.a + (sd > 0 ? Math.PI : TAU)); g.closePath(); g.clip();
          g.drawImage(S.c, 0, 0, (x1 - x0) * res, (y1 - y0) * res, x0 + Math.round(ca * D * sd), y0 + Math.round(sa * D * sd), x1 - x0, y1 - y0); g.restore();
        }
        g.fillStyle = HELL[0]; seam(g, x, y, ca, sa, c.r, st < 5 ? 2 : 1); if (st < 7) { g.fillStyle = HELL[4]; seam(g, x - sa, y + ca, ca, sa, c.r, 1); }
      } else {                                             // 一條白線劃過整個範圍；之後的安靜裡只留一條細線
        k = Math.min(1, c.t / 0.07); g.fillStyle = '#ffffff'; seam(g, x, y, ca, sa, c.r * 1.06, c.t < 0.16 ? 2 : 1, k);
      }
    }
    if (mono) drawMono(g, cam, w, h);
  }
  /*
   * 黑白一閃：不是同一張圖淡入淡出，是三段不同的畫面——全黑底上只剩一道白縫 → 對比拉到最高的黑白 → 一般的黑白，然後顏色直接回來。只閃一次，總共不到 0.4 秒。
   * 每一段都是整張畫布蓋兩三個色塊（合成模式），不用一格一格讀像素。
   */
  var mono = null, flashes = 0, at = { x: 0, y: 0 }, MONO = [0.07, 0.2, 0.36];
  function drawMono(g, cam, w, h) {
    var t = mono.t, x = mono.x - cam.x, y = mono.y - cam.y, ca = Math.cos(mono.a), sa = Math.sin(mono.a);
    g.save(); g.globalAlpha = 1;
    if (t < MONO[0]) { g.fillStyle = '#000000'; g.globalAlpha = 0.86; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
    g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    if (t >= MONO[0] && t < MONO[1]) { g.globalCompositeOperation = 'color-dodge'; g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'color-burn'; g.fillStyle = '#6e6e6e'; g.fillRect(0, 0, w, h); }
    g.restore();
    g.fillStyle = '#ffffff'; if (t < MONO[1]) seam(g, x, y, ca, sa, t < MONO[0] ? w : mono.r * 1.1, t < MONO[0] ? 4 : 2);
  }
  // 介面、傷害數字、受傷的紅邊是另外的圖層：跟著變黑白
  function monoHud(on) { ['hud', 'overlay', 'hurt'].forEach(function (id) { var el = document.getElementById(id); if (el && el.classList) { if (on) el.classList.add('mono'); else el.classList.remove('mono'); } }); }
  function seam(g, x, y, ca, sa, r, w, k) { var n = Math.round(r * 2 * (k === undefined ? 1 : k) / 2), i; for (i = 0; i < n; i++) { var u = -r + i * 2; g.fillRect(Math.round(x + ca * u), Math.round(y + sa * u), Math.abs(ca) > Math.abs(sa) ? 2 : w, Math.abs(ca) > Math.abs(sa) ? w : 2); } }
  var sc = null;
  function scratch(w, h) { w = Math.ceil(w); h = Math.ceil(h); if (!sc) { sc = { c: document.createElement('canvas'), g: null }; sc.g = sc.c.getContext('2d'); } if (sc.c.width < w || sc.c.height < h) { sc.c.width = Math.max(w, sc.c.width); sc.c.height = Math.max(h, sc.c.height); sc.g.imageSmoothingEnabled = false; } return sc; }

  function update(dt, t, me) {
    var i, b, k, N = Net(), want = 0, vol = 1, l = N.joined && N.kz ? N.kz : [], T; spent = 0;
    for (i = 0; i < bits.length; i++) { b = bits[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; b.vx *= Math.exp(-2.6 * dt); }
    keep(bits, dt); keep(cuts, dt); if (me) { at.x = me.x; at.y = me.y; }
    if (mono) { if (!mono.t) monoHud(true); mono.t += dt || 0.001; if (mono.t >= MONO[2]) { mono = null; monoHud(false); } }
    for (i = shots.length - 1; i >= 0; i--) { b = shots[i]; b.t += dt; if (b.t >= b.dur) shots.splice(i, 1); }
    for (k in fireOf) if (t - (fireOf[k].seen || 0) > 1) delete fireOf[k];
    for (k in born) if (t - (born[k].at || t) > 2) delete born[k];
    for (i = 0; i < l.length; i++) {                       // 三千大世界：在裡面、或自己放的，畫面慢慢染紅、聲音變小；離得遠的只有一點
      T = C.skillOfKind(C.get('miko'), 'sanzen'); if (!me || !T) continue; k = Math.hypot(me.x - l[i][1], me.y - l[i][2]); b = worldOf[l[i][0]] ? t - worldOf[l[i][0]].t0 : l[i][4];
      k = k < l[i][3] + 20 ? 1 : (k < 330 ? 0.4 : 0); if (!k) continue;
      want = Math.max(want, k * (b < T.warn ? b / T.warn * 0.15 : (b < T.t3 ? 0.15 + 0.85 * Math.min(1, (b - T.warn) / T.charge) : 0)));
      if (b > T.warn && b < T.t3) vol = Math.min(vol, 1 - k * (b > T.draw ? 0.9 : 0.6 * Math.min(1, (b - T.warn) / T.charge)));
    }
    red += (want - red) * Math.min(1, dt * (want > red ? 3 : 5)); if (!want && red < 0.03) red = 0;
    vol = Math.round(vol * 10) / 10; if (vol !== ducked && Audio() && Audio().duck) { ducked = vol; Audio().duck(vol); }
    if (!l.length) worldOf = {};
  }
  function keep(list, dt) { for (var i = list.length - 1; i >= 0; i--) { list[i].t += dt; if (list[i].t >= list[i].dur) list.splice(i, 1); } }

  // ---------------------------------------------------------------- 每一幀跟著人的小東西
  function ambient(e, v, t, cdef) {
    var lx = e.lx || 0, evil;
    if ((lx & LB.SCORCH) && t - (v.mkE || 0) > 0.1) { v.mkE = t; bit(e.x + rnd(-7, 7), e.y + rnd(-6, 5), rnd(-8, 8), rnd(-34, -16), rnd(0.3, 0.5), HELL[4 + ((Math.random() * 2) | 0)], 1, 0); }
    if (!isMiko(cdef)) return;
    warmUp(cdef); evil = C.setOfBits(cdef, e.ps || 0) === 1;
    if (e.act === ACT.KAGURA) {
      if (t - (v.mkB || 0) > 0.24) { v.mkB = t; v.mkBn = (v.mkBn || 0) + 1; if (Audio()) Audio().play('suzu', e.x, e.y, v.mkBn % 4, 0.55); }
      if (t - (v.mkF || 0) > 0.06) { v.mkF = t; var a = Math.random() * TAU; bit(e.x + Math.cos(a) * 20, e.y + Math.sin(a) * 20, -Math.sin(a) * 40, Math.cos(a) * 40 - 14, 0.5, [WHITE[3], RED[4], GOLD[2]][(Math.random() * 3) | 0], 2, 10); }
    } else if (e.act === ACT.HARAE) { if (t - (v.mkF || 0) > 0.04) { v.mkF = t; var b = Math.random() * TAU; bit(e.x + Math.cos(b) * 34, e.y + Math.sin(b) * 34, -Math.cos(b) * 70, -Math.sin(b) * 70, 0.4, Math.random() < 0.5 ? GOLD[2] : WHITE[3], 1, 0); } }
    else if (e.act === ACT.SANZEN) { if (t - (v.mkF || 0) > 0.05) { v.mkF = t; bit(e.x + rnd(-100, 100), e.y + rnd(-100, 100), rnd(-4, 4), rnd(-46, -20), rnd(0.4, 0.8), Math.random() < 0.6 ? HELL[3] : HELL[4], Math.random() < 0.3 ? 2 : 1, -10); } }
    else if (t - (v.mkF || 0) > (evil ? 0.16 : 0.9)) { v.mkF = t; if (evil) bit(e.x + Math.cos(e.aim) * 14 + rnd(-4, 4), e.y + Math.sin(e.aim) * 14 + rnd(-4, 4), rnd(-6, 6), rnd(-30, -14), rnd(0.3, 0.5), HELL[4 + ((Math.random() * 2) | 0)], 1, 0); else bit(e.x + rnd(-12, 12), e.y + rnd(-10, 10), rnd(-6, 6), rnd(4, 12), 0.7, Math.random() < 0.5 ? RED[4] : WHITE[3], 1, 6); }
  }

  // ---------------------------------------------------------------- 御幣
  function evilOf(e, cdef) { return C.setOfBits(cdef, e.ps || 0) === 1; }
  function swing(e, v, r, cdef) {
    var evil = evilOf(e, cdef), st = (v.swingStep || 0) % 3;
    RS.add('arc', { x: e.x, y: e.y, r: r + 4, a: e.aim, half: (W[v.swingW] ? W[v.swingW].arc : 110) * Math.PI / 360, th: st === 2 ? 6.5 : 4.5, m: evil ? 'ember' : 'paper', at: 0.18, t: st === 2 ? 0.5 : 0.4 });
    shot('whip', e.x, e.y, 0.24, { q: q24(e.aim), sd: st & 1 ? -1 : 1, fin: st === 2, r: Math.round(r + 5), evil: evil });
    if (evil) spray(e.x + Math.cos(e.aim) * r * 0.7, e.y + Math.sin(e.aim) * r * 0.7, 4, 60, [HELL[4], HELL[5]], e.aim, 0.9, -30);
  }
  // 第三下散出去的五張紙垂
  function fan(id, x, y, ang, ctx) { var S = Audio(); if (S) S.play('shidefan', x, y, undefined, id === ctx.me ? 0.8 : 0.5); spray(x + Math.cos(ang) * 14, y + Math.sin(ang) * 14, 5, 90, [WHITE[3], WHITE[1], RED[3]], ang, 0.6); }
  function bullet(g, b) { var q = ((Math.round(b.ang / TAU * 16) % 16) + 16) % 16, f = Math.floor((b.dist || 0) / 14) & 3, ev = b.evil ? 1 : 0; mid(g, img('sd' + q + f + (ev ? 'e' : ''), A.shide.bind(null, q, f, ev)), b.x, b.y); }
  function onHit(kind, x, y, dir, dmg, fin, mine, toMe) {
    var S = Audio(), F = FX();
    if (kind === 'gohei' || kind === 'shide') { spray(x, y, fin ? 8 : 5, 90, [WHITE[3], RED[3], GOLD[2]], dir, 0.9); if (S) S.play('goheihit', x, y, fin ? 1 : 0, mine ? 0.9 : 0.5); if (kind === 'shide') { F.strike(0, x, y, dir, mine, { onMe: toMe, every: 0.15 }); RS.add('cone', { x: x, y: y, r: 18, a: dir, half: 0.5, m: 'paper', at: 0.06, t: 0.4 }); } if (fin && mine) F.shake(2.4, 0.14); return; }
    if (kind === 'muga') { spray(x, y, 9, 170, ['#ffffff', '#ffffff', RED[3]], dir, 0.55, 0); F.strike(1, x, y, dir, mine, { onMe: toMe, col: '#ffffff' }); RS.add('thrust', { x: x - Math.cos(dir) * 10, y: y - Math.sin(dir) * 10, r: 40, a: dir, th: 6, m: 'white', at: 0.1, t: 0.5 }); if (mine) F.shake(2.6, 0.12); if (S) S.play('mugahit', x, y, undefined, mine ? 0.7 : 0.45); return; }
    if (kind === 'homura') { spray(x, y, 9, 120, [HELL[5], HELL[6], HELL[4], HELL[1]], dir, 0.9, -40); if (S && dmg > 10) S.play('flamehit', x, y, undefined, mine || toMe ? 1 : 0.6); if (dmg > 10) { F.strike(1, x, y, dir, mine, { onMe: toMe, col: HELL[5] }); RS.add('cone', { x: x, y: y, r: 30, a: dir, half: 0.6, m: 'ember', at: 0.14, t: 1 }); } if (toMe && dmg > 10) F.shake(4, 0.2); return; }
    if (kind === 'fire') { spray(x, y, 3, 50, [HELL[4], HELL[5]], undefined, 0, -40); return; }
    if (kind === 'harae') { spray(x, y, 10, 100, [WHITE[3], GOLD[2], RED[3]], dir, 1.3); F.strike(1, x, y, dir, mine, { onMe: toMe, col: GOLD[2] }); RS.add('runes', { x: x, y: y, r: 18, m: 'paper', at: 0.2, t: 1.1 }); return; }
    if (kind === 'kekkai') { F.strike(0, x, y, dir, mine, { onMe: toMe, col: RED[3] }); if (S && toMe) S.play('hit', x, y, dmg, 0.5); return; }
    spray(x, y, 12, 130, [HELL[4], '#ffffff', HELL[1]], dir, 1.2); F.strike(dmg >= 50 ? 4 : 3, x, y, dir, mine, { onMe: toMe, col: dmg >= 50 ? '#ffffff' : HELL[5] }); RS.add('burst', { x: x, y: y, r: 26, n: 11, m: dmg >= 50 ? 'white' : 'ember', at: 0.24, t: 1.4 }); if (toMe) F.shake(7, 0.34);
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function setCast(v, k, t) { v.mkCast = k; v.mkCastT = t; }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), S = Audio(), H = ctx.HUD, q = ctx.quiet, p = ctx.entOf(id), ans = e[3] === 1;
    if (ph === 5) { v.mkHarae = t; if (!q && p && S) S.play('norito', p.x, p.y, undefined, me ? 1 : 0.8); if (me) H.toast(ck.name + '　詠唱中（右鍵取消）', ck.color); return true; }
    if (ph === 4) { v.mkHarae = 0; if (me) H.toast('詠唱被中斷了', '#aab4c4'); return true; }
    if (ph === 2) { if (!q && p && (ck.kind === 'muga' || ck.kind === 'kagura')) { if (ck.kind === 'muga') RS.add('ring', { x: p.x, y: p.y + 2, r: 20, th: 6, m: 'white', dim: 0.8, at: 0.1, t: 1.2 }); else RS.add('runes', { x: p.x, y: p.y + 2, r: 34, m: 'paper', at: 0.1, t: 1.2 }); } if (ck.kind === 'muga' && !q && p && S) S.play('mugaend', p.x, p.y, undefined, me ? 0.8 : 0.5); if (me && e[3] === 1) H.toast(ck.name + '被中斷了', '#aab4c4'); v.mkAns = false; return true; }
    if (ph !== 1) return true;
    v.mkAns = ans;
    if (me) H.toast(ck.name + (ans ? '　神明回應！' : ''), ans ? GOLD[2] : ck.color);
    if (!q && ans && p) { shot('clean', p.x, p.y, 0.5, { id: id }); spray(p.x, p.y - 8, 14, 100, [GOLD[2], GOLD[3], WHITE[3]], undefined, 0, -20); if (S) S.play('answer', p.x, p.y, undefined, me ? 1 : 0.7); }
    if (ck.kind === 'kagura') { v.mkDance = t; if (!q && p && S) S.play('kagurain', p.x, p.y, undefined, me ? 0.9 : 0.6); }
    else if (ck.kind === 'kekkai') { setCast(v, 'cast', t); v.mkFrom = p ? { x: p.x, y: p.y, t: t } : null; froms.push({ x: p ? p.x : e[6], y: p ? p.y : e[7], tx: e[6], ty: e[7], t: t }); if (froms.length > 6) froms.shift(); if (!q && S && p) S.play('ofuda', p.x, p.y, undefined, me ? 0.9 : 0.7); }
    else if (ck.kind === 'homura') { setCast(v, 'homura', t); if (!q && p && S) S.play('homurain', p.x, p.y, undefined, me ? 0.8 : 0.6); }
    else if (ck.kind === 'muga') { if (!q && p) { RS.add('burst', { x: p.x, y: p.y, r: 30, n: 13, m: 'white', at: 0.3, t: 1.1 }); spray(p.x, p.y, 18, 170, ['#ffffff', '#ffffff', RED[3], HELL[1]], undefined, 0, 0); if (S) S.play('mugain', p.x, p.y, undefined, me ? 1 : 0.7); } if (H.banner && (me || p)) H.banner(ck.name, ck.en || '', ctx.charOfId(id), false, me); }
    else if (ck.kind === 'sanzen') { v.mkWorldT = t; if (H.banner && (me || p)) H.banner(ck.name, ck.en || '', ctx.charOfId(id), true, me); }
    return true;
  }
  var froms = [];
  function fromOf(x, y) { for (var i = froms.length - 1; i >= 0; i--) if (Math.hypot(froms[i].tx - x, froms[i].ty - y) < 3) return froms[i]; return null; }
  function onEvent(e, t, ctx) {
    var S = Audio(), F = FX(), q = ctx.quiet, me = ctx.me, H = ctx.HUD, id = e[1], v, p, x, y, o;
    switch (e[0]) {
      case 'mcl': p = ctx.entOf(id); if (p && !q) { shot('clean', p.x, p.y, 0.45, { id: id }); if (S) S.play('cleanse', p.x, p.y, undefined, id === me ? 0.9 : 0.5); } if (id === me) H.toast('清除了 ' + e[2] + ' 種負面狀態', '#f6efe2'); return;
      case 'mth': H.toast('被赤紅絲線束縛：不能移動、攻擊、放技能', '#ff6b70'); if (S) S.play('dry'); return;
      case 'mwd':
        x = e[2]; y = e[3];
        if (id === 1) { if (!q) { if (S) S.play('wardup', x, y, undefined, 0.9); if (seen(x, y, e[4])) F.shake(1.6, 0.16); } return; }
        if (id === 2 || id === 3) { delete born[e[5]]; if (!q) { RS.add('ring', { x: x, y: y, r: e[4] * 0.97, th: 6, m: 'paper', dim: 1.2, at: id === 3 ? 0.4 : 0.28, t: 1.2 }); RS.add('runes', { x: x, y: y, r: e[4] * 0.95, m: 'paper', dim: 0.5, at: 0.3, t: 1.2 }); shot('break', x, y, id === 3 ? 0.5 : 0.34, { r: e[4] }); if (S) S.play(id === 3 ? 'wardbreak' : 'warddown', x, y, undefined, id === 3 ? 1 : 0.6); if (id === 3 && seen(x, y, e[4])) F.shake(3, 0.2); } return; }
        if (q) return; hurtAt[e[5]] = t; o = null; for (var i = 0, l = Net().kw || []; i < l.length; i++) if (l[i][0] === e[5]) o = l[i];
        v = o ? Math.atan2(y - o[2], x - o[1]) : 0; shot('tap', x, y, 0.28, { q: ((Math.round(v / TAU * 16) % 16) + 16) % 16, foe: o ? !o[7] : true });
        if (S) S.play(id === 4 ? 'wardbump' : 'wardhit', x, y, undefined, 0.7); return;
      case 'mhr': v = ctx.V(id); setCast(v, 'harae', t); v.mkHarae = 0; if (!q) { RS.add('ring', { x: e[2], y: e[3], r: e[4] * 0.95, th: 7, m: 'paper', dim: 1, at: 0.56, t: 2.2 }); RS.add('runes', { x: e[2], y: e[3], r: e[4] * 0.9, m: 'paper', at: 0.5, t: 2.6 }); RS.add('pool', { x: e[2], y: e[3], r: 28, m: e[5] ? 'gold' : 'paper', dim: 1, at: 0.4, t: 2.4 }); shot('harae', e[2], e[3], 0.62, { r: e[4], ans: !!e[5] }); if (S) S.play('harai', e[2], e[3], undefined, id === me ? 1 : 0.85); F.shake(id === me ? 3 : 1.6, 0.2); } if (id === me) H.toast(e[6] ? '淨化了 ' + e[6] + ' 個目標' : '四下清淨', '#ffe9b0'); return;
      case 'mhm': v = ctx.V(id); if (!q) { RS.add('arc', { x: e[2], y: e[3], r: e[5] * 0.96, a: e[4], half: e[6] * Math.PI / 360, th: 9, m: 'ember', at: 0.36, t: 1 }); shot('homura', e[2], e[3], 0.42, { q: q24(e[4]), r: e[5], arc: e[6] }); spray(e[2] + Math.cos(e[4]) * 50, e[3] + Math.sin(e[4]) * 50, 16, 170, [HELL[4], HELL[5], HELL[6], HELL[1]], e[4], 0.8, -50); if (S) S.play('homura', e[2], e[3], undefined, id === me ? 1 : 0.8); F.shake(id === me ? 4 : 2, 0.2); } return;
      case 'mms':
        v = ctx.V(id); v.mkMugaT = t; v.mkMugaN = e[3]; p = ctx.entOf(id); if (q) return; var K = C.skillOfKind(ctx.charOfId(id), 'muga'), L = Math.hypot(e[6] - e[4], e[7] - e[5]);
        RS.add('thrust', { x: e[4], y: e[5], r: L, a: Math.atan2(e[7] - e[5], e[6] - e[4]), th: 5, m: 'white', dim: 1.6, al: 0.7, at: (K && K.scarTime) || 1, t: 0.9 });      // 白痕傷不到人之後才轉殘留
        if (p) shot('cut', p.x, p.y, 0.2, { q: q24(e[2]), sd: e[3] & 1 ? -1 : 1, r: 56 });
        shot('scar', (e[4] + e[6]) / 2, (e[5] + e[7]) / 2, (K && K.scarTime) || 1, { q: ((Math.round(Math.atan2(e[7] - e[5], e[6] - e[4]) / Math.PI * 48) % 48) + 48) % 48, L: Math.round(L) });
        if (S && p) S.play('mugacut', p.x, p.y, e[3] & 1, id === me ? 0.8 : 0.55); return;
      case 'msz': world(e, t, ctx); return;
    }
  }
  // 三千大世界：1 展開、2 絲線降下、3 第一斬、4 第二斬、5 拔刀、6 空間錯開、7 提早中止
  function world(e, t, ctx) {
    var S = Audio(), F = FX(), id = e[1], st = e[2], x = e[3], y = e[4], r = e[5], me = id === ctx.me, v = ctx.V(id), i, a;
    if (st === 1) v.mkWorldT = t;
    if (st === 7) { v.mkWorldT = 0; if (!ctx.quiet) { RS.add('ring', { x: x, y: y, r: r * 0.95, th: 8, m: 'ember', dim: 1, at: 0.3, t: 1.2 }); shot('break', x, y, 0.4, { r: r }); if (S) S.play('warddown', x, y); } cuts.length = 0; return; }
    if (ctx.quiet) return;
    if (st === 1) { if (S) S.play('shrine', x, y, undefined, 1, 520); if (seen(x, y, r)) F.shake(2.4, 0.6); return; }
    if (st === 2) { if (S) S.play('threads', x, y, undefined, 1, 480); return; }
    if (st === 3) { RS.add('burst', { x: x, y: y, r: r * 0.95, n: 19, m: 'ember', dim: 0.8, at: 0.45, t: 2.4 }); RS.mark('scorch', { x: x, y: y, r: r * 0.35, m: 'ember', t: 8 }); shot('sweep', x, y, 0.5, { r: r, q: q24(e[6]) }); for (i = 0; i < 22; i++) { a = i / 22 * TAU; bit(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, Math.cos(a) * 70, Math.sin(a) * 70 - 20, rnd(0.3, 0.6), HELL[4 + (i % 3)], 2, -30); } if (S) S.play('homura', x, y, undefined, 1.6, 520); if (seen(x, y, r)) F.shake(6, 0.36); return; }
    if (st === 4) { if (S) S.play('gravity', x, y, undefined, 1.8, 520); if (seen(x, y, r)) { F.shake(17, 0.6); F.hitstop(F.STOP.big); }
      RS.mark('crack', { x: x, y: y, r: r * 0.8, n: 11, th: 3.5, m: 'ember', t: 8 }); RS.add('pool', { x: x, y: y, r: r * 0.7, m: 'dust', dim: 0.8, at: 0.3, t: 2.4 });
      F.ring(x, y, r * 1.15, 6, 0.16, '#ffffff'); F.ring(x, y, 10, r * 1.25, 0.34, HELL[4]);      // 先往下一收、再往外震開
      for (i = 0; i < 24; i++) bit(x + rnd(-r, r) * 0.8, y + rnd(-r, r) * 0.8, rnd(-14, 14), rnd(-90, -30), rnd(0.35, 0.7), i & 1 ? '#5a4a48' : HELL[0], 2, 190);
      for (i = 0; i < 20; i++) { a = i / 20 * TAU; bit(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, Math.cos(a) * rnd(90, 170), Math.sin(a) * rnd(90, 170) - 20, rnd(0.3, 0.55), i & 1 ? '#8a7670' : '#4a3a3c', 2, 60); }
      return; }
    if (st === 5) { var K = C.skillOfKind(C.get('miko'), 'sanzen'); cuts.length = 0; cuts.push({ x: x, y: y, r: r, a: e[6], t: 0, off: K ? K.t3 - K.draw : 0.5, dur: 1.1 }); if (S) S.play('iai', x, y, undefined, 3, 560); return; }
    if (st === 6) { v.mkWorldT = v.mkWorldT || t; if (cuts[0]) cuts[0].t = Math.max(cuts[0].t, cuts[0].off); shot('dent', x, y, 1.6, { r: r }); if (S) { if (S.duck) { S.duck(1); ducked = 1; } S.play('rend', x, y, undefined, 1.2, 620); } if (seen(x, y, r)) { F.shake(18, 0.55); F.hitstop(F.STOP.ult); }
      RS.mark('gash', { x: x - Math.cos(e[6]) * r, y: y - Math.sin(e[6]) * r, a: e[6], r: r * 2, th: 6, m: 'white', al: 0.8, t: 8 }); RS.add('burst', { x: x, y: y, r: r * 0.9, n: 21, m: 'ember', dim: 0.8, at: 0.5, t: 3 });
      if (me || Math.hypot(at.x - x, at.y - y) < 330) { flashes++; mono = { t: 0, x: x, y: y, r: r, a: e[6] }; }      // 整個畫面黑白一閃（只有一次；V0.28.1 起巫女自己也看得到）
      for (i = 0; i < 40; i++) { a = (i / 40 * 2 - 1) * r; var sp = (i & 1 ? 1 : -1) * rnd(60, 230); bit(x + Math.cos(e[6]) * a, y + Math.sin(e[6]) * a, -Math.sin(e[6]) * sp, Math.cos(e[6]) * sp, rnd(0.3, 0.6), i % 3 ? '#ffffff' : HELL[4], 2, 0); } }
  }
  // 換技能組：和魂 → 荒魂燒起來一圈黑紅，荒魂 → 和魂灑開白紙；鈴聲也變調
  function onSwap(id, p, second, t, ctx) {
    var S = Audio(); ctx.V(id).mkTurn = t;
    RS.add('ring', { x: p.x, y: p.y + 2, r: 21, th: 6, m: second ? 'ember' : 'paper', dim: 0.6, at: 0.26, t: 1 }); if (!second) RS.add('runes', { x: p.x, y: p.y + 2, r: 26, m: 'paper', at: 0.26, t: 1.1 });
    if (second) { spray(p.x, p.y, 20, 130, [HELL[3], HELL[4], HELL[1], HELL[5]], undefined, 0, -60); FX().ring(p.x, p.y, 24, 6, 0.3, HELL[4]); } else { spray(p.x, p.y, 18, 110, [WHITE[3], WHITE[2], RED[3], GOLD[2]], undefined, 0, 30); FX().ring(p.x, p.y, 6, 26, 0.3, GOLD[2]); }
    if (S) S.play('tamagaeshi', p.x, p.y, second ? 1 : 0, id === ctx.me ? 1 : 0.6);
  }
  function update2() { var l = Net().kw || [], i, o, f; for (i = 0; i < l.length; i++) { o = l[i]; if (o[4]) continue; f = born[o[0]] || (born[o[0]] = { t: 0, im: null }); if (f.x === undefined) { var s = fromOf(o[1], o[2]); if (s) { f.x = s.x; f.y = s.y; } } } }

  // ---------------------------------------------------------------- 倒下：四格逐格播完，最後一張一張化成符紙飛走
  function corpse(g, c, now, ch) {
    if (!ch || !ch.miko) return false;
    g.globalAlpha = 1;
    var age = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p, x, y, f, i;
    if (c.mkSet === undefined) c.mkSet = c.set === 1 ? 1 : 0;
    p = MK.pick({ fall: age, set: c.mkSet }); x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax; y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay;
    if (age < 6.2) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.2) / 0.15); if (f > 9) return true;
    g.drawImage(goneImg(ch, dir, p, f), x, y);
    for (i = 0; i < 7; i++) { if (f < i || f > i + 5) continue; var a = hash(i, dir) * TAU, r = hash(i, 4) * 13, u = f - i, d = (i * 3 + u) & 15, q = (u * 2 + i) & 7; g.drawImage(img('of' + d + ',' + q, function () { var P = A.Pix(17, 17); A.paper(P, 8, 8, d / 16 * TAU, q, false, true); return P.ink(); }), x + ch.ax + Math.round(Math.cos(a) * r + Math.sin(u + i) * 4) - 8, y + ch.ay + Math.round(Math.sin(a) * r - u * u * 2) - 8); }
    return true;
  }
  function goneImg(ch, dir, p, f) {
    var n = ch.cell;
    return img('go' + dir + ',' + p + ',' + f, function () {
      var P = A.Pix(n, n), src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), x, y, i, v, th = (f + 1) / 10;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) { i = (y * n + x) * 4; if (!src[i + 3]) continue; v = hash(x >> 2, (y >> 1) + 60) * 0.7 + hash(x, y) * 0.3; if (v < th) continue; if (v < th + 0.09) P.set(x, y, (x + y) & 1 ? WHITE[3] : WHITE[1]); else { P.d[i] = src[i]; P.d[i + 1] = src[i + 1]; P.d[i + 2] = src[i + 2]; P.d[i + 3] = 255; } }
      return P;
    });
  }

  function reset() { if (mono) { mono = null; monoHud(false); } bits.length = shots.length = cuts.length = froms.length = 0; born = {}; hurtAt = {}; fireOf = {}; worldOf = {}; red = 0; if (ducked !== 1 && Audio() && Audio().duck) Audio().duck(1); ducked = 1; }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Kagura.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }

  PA.Kagura = {
    isMine: isMine, isMiko: isMiko, marked: marked, lift: lift,
    pose: guard('pose', pose, false, -1), under: guard('under', under, true), over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true), drawScreen: guard('drawScreen', drawScreen, true),
    update: guard('update', function (dt, t, me) { update(dt, t, me); update2(); }), ambient: guard('ambient', ambient), swing: guard('swing', swing), fan: guard('fan', fan), bullet: guard('bullet', bullet, true), onHit: guard('onHit', onHit),
    onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), onSwap: guard('onSwap', onSwap), corpse: guard('corpse', corpse, false, false), reset: reset,
    sure: function (e) { return e.act === ACT.SANZEN; },      // 三千大世界施放中的無敵（V0.28.1）：不閃爍，改成穩定的一圈
    get red() { return red; },
    debug: { calls: calls, errs: errSeen, get made() { return made; }, get flashes() { return flashes; }, lists: { bits: bits, shots: shots, cuts: cuts }, store: store, get warm() { return warm ? warm.length : -1; } }
  };
})();
