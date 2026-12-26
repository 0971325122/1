/*
 * PIXEL ARENA - 角色「魅影」的畫面（V0.43）：姿勢、短杖展開成九種武器、刀光、滑步、面具碎裂、加護的標記、斬斷思維、環繞、凝固的血、Furioso、聚光燈、倒下
 *
 * 伺服器的事件、快照格式寫在 server/phantom.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖是 public/js/phantom.js（PA.Phantom），其他的像素影格是 public/js/phantomart.js（PA.PhantomArt）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Masque（找「V0.43」）：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → hidden()、under()、over()；draw()：drawGround()（人的底下）、drawTop()（最上層）、drawScreen()；屍體 → corpse()
 *   game.js     sw 事件 → onSwing()；shot 事件 → onShot()；cs 事件 → onSkill()；其餘事件 → onEvent()；onHit() → onHit()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *
 * 只有他自己看得到的（下一把武器、九格、加護的目標）全部從 Net.me.vf 來，伺服器只送給本人；別人的瀏覽器裡沒有這個資料。
 * 效能：每一格第一次用到才算、貼到小畫布上存起來（img()）；聚光燈只有一塊亮圈加一次填色，不會閃。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Phantom, A = PA.PhantomArt, RS = PA.Residue, IX = PA.weaponConfig.index;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, S = A.S, R = A.R, K = A.K, G = A.G, W = A.W, hash = A.hash;
  var KINDS = { unbind: 1, orbit: 1, furioso: 1 };
  var HEAVY = { 4: 1, 5: 1, 8: 1 };                       // 錘子、大劍、鐮刀：打中的時候停頓重一點
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], stage = null, dark = 0, clotAt = {};

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isPhantom(c) { return !!c && !!c.look && c.look.head === 'phantom'; }
  function noOf(w) { return WP[w] && WP[w].form ? WP[w].form.no : -1; }
  function formAt(no) { var l = WP[IX.cane].fickle; return WP[IX[l[no]]]; }
  function q16(a) { return ((Math.round(a / TAU * 16) % 16) + 16) % 16; }
  function q32(a) { return ((Math.round(a / TAU * 32) % 32) + 32) % 32; }
  function img(key, make) {
    var s = store[key], P, c, g, im; if (s) return s;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); if (P.ax !== undefined) c.ph = [P.ax, P.ay]; made++; return (store[key] = c);
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function weaponImg(no, st, q) { return img('w' + no + ',' + st + ',' + q, function () { return A.weapon(no, st, q); }); }
  function clotImg(r, f) { return img('cl' + r + ',' + f, function () { return A.clot(r, f); }); }
  function streakImg(q, r, k) { return img('sk' + q + ',' + r + ',' + k, function () { return A.streak(q, r, k); }); }
  // 場上有他：每隔幾幀先算好一張比較大的，第一次放招的時候就不用當場算
  var warm = null, warmN = 0;
  function warmUp() {
    if (!warm) { warm = []; var i, r = 30; for (i = 0; i < A.CLOT; i++) warm.push(clotImg.bind(null, r, i)); for (i = 0; i < 16; i++) warm.push(streakImg.bind(null, i, r, i & 1)); for (i = 0; i < A.WING; i++) warm.push(img.bind(null, 'wg' + i, A.wing.bind(null, i))); warm.push(spotImg.bind(null, 60)); }
    if (warm.length && ++warmN % 6 === 0) warm.shift()();
  }
  function spotImg(r) { return img('sp' + r, function () { return A.spot(r); }); }

  // ---------------------------------------------------------------- 一次性的東西
  // 小點、布片（k 0）、面具碎片（k 1）。布片和碎片一邊翻一邊往下飄，落地停一下才不見
  function bit(x, y, vx, vy, dur, o) { if (bits.length < 170 && seen(x, y)) { var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: null, s: 1, g: 60, k: -1, i: 0, f0: (Math.random() * 8) | 0, drag: 2.6 }, i; for (i in o) b[i] = o[i]; bits.push(b); } }
  function spray(x, y, n, speed, pal, dir, spread, gv) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.2, 0.5), { c: pal[(Math.random() * pal.length) | 0], s: Math.random() < 0.3 ? 2 : 1, g: gv === undefined ? 50 : gv }); } }
  function scraps(x, y, n, speed, dir, spread) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.4, 1); bit(x + rnd(-4, 4), y + rnd(-6, 2), Math.cos(a) * s, Math.sin(a) * s - 14, rnd(0.8, 1.6), { k: 0, i: (Math.random() * 4) | 0, g: 26, drag: 3.4 }); } }
  function shards(x, y, n, speed) { for (var i = 0; i < n; i++) { var a = i / n * TAU + rnd(-0.3, 0.3), s = speed * rnd(0.5, 1); bit(x, y - 6, Math.cos(a) * s, Math.sin(a) * s - 34, rnd(0.9, 1.5), { k: 1, i: i % 6, g: 120, drag: 2 }); } }
  function shot(k, x, y, dur, o) { if (!seen(x, y, 220)) return null; if (shots.length > 70) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  // 聚光燈：罩住一個人（id）或一個位置；一次只有一盞，新的蓋掉舊的。dim = 圈外面暗下來多少（只有相關的人的畫面）
  function light(id, x, y, r, dur, t, dim) { stage = { id: id, x: x, y: y, r: r, t0: t, until: t + dur, dim: dim || 0 }; }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {};
  function rate(e) { var l = C.lureOf(e.lx || 0), c = C.get('phantom'); return (l.scar ? 1 + c.mask.haste : 1) * (l.unbind ? 1.3 : 1); }
  // 這一次出手到第幾格：0 後拉、1 打出去、2 揮過去、3 收。done = 已經收回短杖
  function phase(v, now, spd) {
    var o = v.phS; if (!o) return null; var w = formAt(o.no), t = (now - o.t) * (o.spd || spd || 1); if (t < 0 || t > 1.2) return null;
    var up = o.no === 3 ? 0 : w.windup || 0.05, on = o.no === 3 ? 0.06 : w.active, rest = o.no === 7 ? 0.2 : 0.17; if (t > up + on + rest) return null;
    return { no: o.no, t: t, up: up, on: on, w: w, step: t < up ? 0 : (t < up + on * 0.55 ? 1 : (t < up + on + 0.07 ? 2 : 3)), k: clamp01((t - up) / on), fold: t < up * 0.35 ? 1 : (t > up + on + rest - 0.06 ? 1 : 2) };
  }
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1;
    var s = PS, p = phase(v, now, rate(e)); if (v.moving) v.phMv = now;
    s.t = now + (v.idle || 0); s.moving = v.phMv !== undefined && now - v.phMv >= 0 && now - v.phMv < 0.09; s.phase = v.walk || 0; s.scar = C.lureOf(e.lx || 0).scar; s.no = p ? p.no : -1; s.step = p ? p.step : 0;
    s.slide = v.phSl !== undefined && now - v.phSl >= 0 ? now - v.phSl : undefined; s.free = v.phFr !== undefined && now - v.phFr >= 0 ? now - v.phFr : undefined; s.fall = undefined;
    if (e.act === ACT.SLIDE || (e.act === ACT.FURIOSO && !p)) s.slide = 0.06;
    return MD.pick(s);
  }
  function lift() { return MD ? MD.LIFT : 8; }
  // 環繞中看不到人（只有殘影）；畫面上的位置就是目標的位置
  function hidden(e) { return e.act === ACT.ORBIT; }
  function preyOf(id) { var m = Net().me; return !!(m && m.vf && m.vf[4] === id && m.vf[4] > 0); }
  function marked(e, ch) { return !!(ch && ch.phantom) || preyOf(e.id) || !!((e.lx || 0) & C.lure.VEX); }

  // 人的底下：斬斷思維的時候腳下一圈扯斷的紅線
  function under(g, e, v, now, x, y, ch, p, dir) {
    var lx = e.lx || 0, i, a, f;
    if (preyOf(e.id)) { f = Math.floor(now * 6); for (i = 0; i < 28; i++) { if ((i + f) % 7 > 3) continue; a = i / 28 * TAU; g.fillStyle = (i + f) % 7 ? G[2] : G[4]; g.fillRect(Math.round(x + Math.cos(a) * 13), Math.round(y + 5 + Math.sin(a) * 9), 1, 1); } }
    if (lx & C.lure.UNBIND) { f = Math.floor(now * 10); for (i = 0; i < 10; i++) { a = i / 10 * TAU + (f % 20) * 0.157; var r0 = 10 + hash(i, f >> 1) * 3, r1 = r0 + 3 + hash(i, 7) * 5; g.fillStyle = R[(i + f) & 1 ? 3 : 2]; line(g, x + Math.cos(a) * r0, y + 3 + Math.sin(a) * r0 * 0.8, x + Math.cos(a + 0.3) * r1, y + 3 + Math.sin(a + 0.3) * r1 * 0.8); } }
    if (lx & C.lure.VEX) { f = Math.floor(now * 7); g.fillStyle = R[2]; for (i = 0; i < 16; i++) { if ((i + f) & 3) { a = i / 16 * TAU; g.fillRect(Math.round(x + Math.cos(a) * 9), Math.round(y + 6 + Math.sin(a) * 5), 2, 1); } } g.fillStyle = R[3]; g.fillRect(x - 6 + (f % 3), y + 7, 2, 2); g.fillRect(x + 4 - (f % 2), y + 9, 2, 1); }
  }
  function line(g, x0, y0, x1, y1) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), i; for (i = 0; i <= n; i++) g.fillRect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), 1, 1); }
  // 人的上面：手上展開的武器、加護的標記、手機上的下一把
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var I = ch && ch.phantom && ch.info && ch.info[dir] ? ch.info[dir][p] : null, s = I ? phase(v, now, rate(e)) : null, f;
    if (s && I.hand && !(e.fl & PA.CFG.FL.DOWN)) {
      var ang = e.aim, half = s.w.arc ? s.w.arc * Math.PI / 360 : 0, no = s.no;
      if (no === 0 || no === 2 || no === 5 || no === 8) ang += s.step === 0 ? half : half - Math.floor(s.k * 4 + 0.001) / 4 * half * 2;      // 揮：一格一格從右邊轉到左邊
      else if (no === 4 && s.step === 0) ang += Math.PI;      // 錘子：高舉過頭，錘頭在背後
      else if (no === 7) ang += s.step === 0 ? 0.9 : -0.3;
      var W0 = weaponImg(no, s.fold, q32(ang)); g.drawImage(W0, x - ch.ax + I.hand[0] - W0.ph[0], y - ch.ay + I.hand[1] - W0.ph[1]);
    }
    if (preyOf(e.id)) { f = Math.floor(now * 9) % A.OMEN; mid(g, img('om' + f, function () { return A.omen(f); }), x, y - 33 - (liftH || 0)); }
    if (e.me && I && PA.Touch && PA.Touch.active) nextIcon(g, x + 17, y - 17, now);      // 觸控沒有準心：畫在自己旁邊
  }
  // 下一把：準心右下角的小圖；斬斷思維的時候是一個碎掉的問號
  function nextIcon(g, x, y, now) {
    var m = Net().me, n = m && m.vf ? m.vf[0] : null, I; if (n === null || n === undefined) return;
    if (n < 0) { var f = Math.floor(now * 4) & 1; I = img('bl' + f, function () { return A.blind(f); }); } else I = iconOf(n);
    x = Math.round(x); y = Math.round(y); g.fillStyle = 'rgba(11,10,16,0.62)'; g.fillRect(x - 8, y - 8, 16, 16); g.fillStyle = n < 0 ? R[2] : S[1]; g.fillRect(x - 8, y - 8, 16, 1); g.fillRect(x - 8, y + 7, 16, 1); g.fillRect(x - 8, y - 8, 1, 16); g.fillRect(x + 7, y - 8, 1, 16);
    mid(g, I, x, y);
  }
  // 九種武器的小圖（12×12，HUD、準心、大廳都用 sprites.js 的圖示）
  function iconOf(no) { var id = WP[IX.cane].fickle[no], c = store['ic' + id]; if (!c) { c = store['ic' + id] = document.createElement('canvas'); c.width = c.height = 12; PA.Sprites.drawIcon(c, 'weapon', id); } return c; }

  // ---------------------------------------------------------------- 地上的
  function drawGround(g, cam, now, ents) {
    var l = Net().rg || [], i, o, r, f, u;
    if (stage && now >= stage.t0 && now < stage.until) {
      var sp = spotAt(ents); u = now - stage.t0; r = stage.r - (u < 0.05 ? 24 : (u < 0.1 ? 12 : 0)) - (stage.until - now < 0.06 ? 16 : 0); g.globalAlpha = 1; if (seen(sp.x, sp.y, 160)) mid(g, spotImg(Math.max(12, Math.round(r / 6) * 6)), sp.x, sp.y + 3);
    }
    for (i = 0; i < l.length; i++) {
      o = l[i]; if (!seen(o[1], o[2], 60)) continue; r = Math.round(o[3]); if (!clotAt[o[0]]) clotAt[o[0]] = now; u = now - clotAt[o[0]]; f = u < 0.24 ? Math.min(3, Math.floor(u / 0.06)) : 4 + Math.floor(now * 5) % 4;
      if (o[4] < 0.5 && Math.floor(o[4] * 10) % 2) g.globalAlpha = 0.75; mid(g, clotImg(r, f), o[1], o[2]); g.globalAlpha = 1;
      if (o[5]) { g.fillStyle = S[3]; for (var j = 0; j < 8; j++) { var a = j / 8 * TAU + Math.floor(now * 8) * 0.1; g.fillRect(Math.round(o[1] + Math.cos(a) * (r + 5)), Math.round(o[2] + Math.sin(a) * (r + 5)), 1, 1); } }      // 自己人的圈：外面一圈銀點
      RS.zone('phclot' + o[0], now + o[4], now, [['ring', { x: o[1], y: o[2], r: r, th: 6, m: 'blood', dim: 1.5, t: 1.2 }]]);
    }
  }
  function spotAt(ents) { var e = stage.id ? entIn(ents, stage.id) : null; if (e && e.alive) { stage.x = e.x; stage.y = e.y; } return stage; }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }

  // ---------------------------------------------------------------- 蓋在人身上的
  function drawTop(g, cam, now, ents, aimPt, me) {
    var i, o, f, e, q, r;
    if (ents) for (i = 0; i < ents.length; i++) if (ents[i].alive && ents[i].act === ACT.ORBIT) drawOrbit(g, ents[i], now);
    for (i = 0; i < shots.length; i++) {
      o = shots[i]; if (o.t < 0) continue; e = o.id ? entIn(ents, o.id) : null; if (e && e.alive) { o.x = e.x; o.y = e.y; if (o.a === undefined) o.a = e.aim; } if (o.a === undefined) o.a = 0; q = q16(o.a); f = o.t / o.dur;
      switch (o.k) {
        case 'arc': r = Math.round(o.r / 4) * 4; f = Math.min(A.ARC - 1, Math.floor(f * A.ARC)); mid(g, arcImg(q, f, r, o.half, o.th, o.red), o.x, o.y); break;
        case 'stab': r = Math.round(o.r / 4) * 4; f = Math.min(A.STAB - 1, Math.floor(f * A.STAB)); mid(g, stabImg(q, f, r, o.th), o.x, o.y); break;
        case 'lash': r = Math.round(o.r / 4) * 4; f = Math.min(A.LASH - 1, Math.floor(f * A.LASH)); mid(g, lashImg(q, f, r), o.x, o.y); break;
        case 'flash': f = Math.min(A.FLASH - 1, Math.floor(f * A.FLASH)); mid(g, flashImg(q, f), o.x, o.y); break;
        case 'quake': f = Math.min(A.QUAKE - 1, Math.floor(f * A.QUAKE)); mid(g, quakeImg(f), o.x, o.y); break;
        case 'wing': f = Math.min(A.WING - 1, Math.floor(f * A.WING)); mid(g, wingImg(f), o.x, o.y - 10); break;
        case 'ghost': g.globalAlpha = f < 0.4 ? 0.46 : (f < 0.75 ? 0.28 : 0.14); g.drawImage(o.im, o.sx, o.sy, o.n, o.n, Math.round(o.x) - o.ax, Math.round(o.y) - o.ay, o.n, o.n); g.globalAlpha = 1; break;
      }
    }
    for (i = 0; i < bits.length; i++) {
      o = bits[i]; if (o.k < 0) { g.fillStyle = o.c; f = o.t < o.dur * 0.5 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y), f, f); continue; }
      f = o.land ? 2 : (o.f0 + Math.floor(o.t * 11)) % 8; mid(g, o.k ? shardImg(o.i, f) : scrapImg(o.i, f), o.x, o.y);
    }
    if (me && me.alive && aimPt && !(PA.Touch && PA.Touch.active) && Net().me && Net().me.vf) nextIcon(g, aimPt.x + 15, aimPt.y + 14, now);
  }
  function arcImg(q, f, r, h, th, red) { return img('ar' + q + ',' + f + ',' + r + ',' + Math.round(h * 10) + ',' + th + (red ? 'r' : ''), function () { return A.arc(q, f, r, h, th, red); }); }
  function stabImg(q, f, r, th) { return img('st' + q + ',' + f + ',' + r + ',' + th, function () { return A.stab(q, f, r, th); }); }
  function lashImg(q, f, r) { return img('la' + q + ',' + f + ',' + r, function () { return A.lash(q, f, r); }); }
  function flashImg(q, f) { return img('fl' + q + ',' + f, function () { return A.flash(q, f); }); }
  function quakeImg(f) { return img('qk' + f, function () { return A.quake(f); }); }
  function wingImg(f) { return img('wg' + f, function () { return A.wing(f); }); }
  function shardImg(k, f) { return img('sh' + k + f, function () { return A.shard(k, f); }); }
  function scrapImg(k, f) { return img('sc' + k + f, function () { return A.scrap(k, f); }); }
  // 環繞：五道黑紅的殘影繞著目標轉，每一道拖著一條血弧
  function drawOrbit(g, e, now) {
    var ch = PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch), n = ch.cell, r = 30, i, a, st = Math.floor(now * 30), p = MD.POSE.SLIDE + (C.lureOf(e.lx || 0).scar ? MD.SCARRED : 0);
    for (i = 0; i < 5; i++) {
      a = st * 0.72 + i * TAU / 5; var q = q16(a), x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r, d = ((Math.round((a + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;
      if (i < 3) mid(g, streakImg(q, r, i & 1), e.x, e.y); g.globalAlpha = [0.95, 0.7, 0.7, 0.45, 0.45][i]; g.drawImage(ch.dark, (p + (i + st) % 3) * n, d * n, n, n, Math.round(x) - ch.ax, Math.round(y) - ch.ay, n, n); g.globalAlpha = 1;
    }
  }
  // 整個畫面：聚光燈外面暗下來（只有正在演的人和被指到的人看得到；三階，不閃）
  function drawScreen(g, cam, w, h, now) {
    var on = stage && stage.dim && now >= stage.t0 && now < stage.until, k; dark = on ? Math.min(stage.dim, Math.floor((now - stage.t0) / 0.05 + 1) * 0.12) : Math.max(0, dark - 0.05); if (dark < 0.02 || !stage) return;
    var x = stage.x - cam.x, y = stage.y - cam.y + 3; g.fillStyle = 'rgba(6,5,10,' + (Math.round(dark * 20) / 20) + ')';
    for (k = 0; k < 2; k++) { g.beginPath(); g.rect(0, 0, w, h); g.ellipse(x, y, stage.r + k * 26, (stage.r + k * 26) * 0.75, 0, 0, TAU, true); g.fill('evenodd'); }
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t) {
    var i, b;
    for (i = bits.length - 1; i >= 0; i--) {
      b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; }
      if (b.k >= 0 && b.t > b.dur * 0.62) { b.land = 1; continue; }                       // 落到地上：躺著不動
      b.x += (b.vx + (b.k === 0 ? Math.sin(b.t * 7 + b.f0) * 16 : 0)) * dt; b.y += b.vy * dt; b.vy += b.g * dt; b.vx *= Math.exp(-b.drag * dt); if (b.k === 0) b.vy = Math.min(b.vy, 26);
    }
    for (i = shots.length - 1; i >= 0; i--) { b = shots[i]; b.t += dt; if (b.t >= b.dur) shots.splice(i, 1); }
    if (stage && t > stage.until + 0.6) stage = null;
  }
  function ghost(e, dur) {
    var ch = PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch); if (!ch.phantom) return; var p = MD.POSE.SLIDE + 1 + (C.lureOf(e.lx || 0).scar ? MD.SCARRED : 0), d = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8;
    shot('ghost', e.x, e.y, dur || 0.26, { im: ch.dark, sx: p * ch.cell, sy: d * ch.cell, n: ch.cell, ax: ch.ax, ay: ch.ay });
  }
  function ambient(e, v, t, cdef) {
    if (preyOf(e.id) && t - (v.phB || 0) > 0.4) { v.phB = t; bit(e.x + rnd(-9, 9), e.y - 30 + rnd(-4, 4), 0, 10, 0.5, { c: G[3], g: 10 }); }
    if (!isPhantom(cdef)) return;
    warmUp(); var lx = e.lx || 0;
    if (e.act === ACT.SLIDE || (e.act === ACT.FURIOSO && !v.phFu)) { if (t - (v.phG || 0) > 0.045) { v.phG = t; ghost(e, 0.2); } }      // 連擊中不留：每一下換位置時 qfs 留一道就好，不然會把他自己蓋掉
    else if (lx & C.lure.UNBIND) { if (v.moving && t - (v.phG || 0) > 0.09) { v.phG = t; ghost(e, 0.2); } if (t - (v.phB2 || 0) > 0.14) { v.phB2 = t; bit(e.x + rnd(-10, 10), e.y + rnd(-10, 6), rnd(-8, 8), -22, rnd(0.3, 0.5), { c: R[Math.random() < 0.5 ? 3 : 4], g: 0 }); } }
    if ((lx & C.lure.SCAR) && v.moving && t - (v.phB3 || 0) > 0.5) { v.phB3 = t; scraps(e.x - Math.cos(e.aim) * 12, e.y - Math.sin(e.aim) * 12, 1, 14); }      // 破掉的披風一路掉碎布
    if (e.act === ACT.ORBIT && t - (v.phB4 || 0) > 0.05) { v.phB4 = t; var a = Math.random() * TAU; bit(e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 30, -Math.sin(a) * 90, Math.cos(a) * 90, 0.3, { c: R[(Math.random() * 3 | 0) + 1], s: 2, g: 0 }); if (Math.random() < 0.2) scraps(e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 30, 1, 40, a, 0.5); }
  }

  // ---------------------------------------------------------------- 出手。一般攻擊和 Furioso 的每一下都走這裡
  function reachOf(id, w) { var m = Net().me; return w.range * (id === Net().myId && m && m.vf ? 1 + m.vf[3] * C.get('phantom').grace.range : 1); }
  function swingFx(id, no, spd, a, big, x, y) {
    var w = formAt(no), r = reachOf(id, w), half = (w.arc || 0) * Math.PI / 360, up = -(w.windup || 0) / spd, o = { id: id, t: up }, s; if (a !== undefined) o.a = a;
    switch (no) {
      case 1: case 6: o.r = r + 8; o.th = no === 1 ? 2.2 : 3.4; s = shot('stab', x, y, no === 1 ? 0.14 : 0.2, o); break;
      case 4: o.r = r + 5; o.half = half; o.th = 9; s = shot('arc', x, y, 0.2, o); break;
      case 7: o.r = r; s = shot('lash', x, y, 0.3, o); break;
      default: o.r = r + 5; o.half = half; o.th = no === 5 ? 13 : (no === 8 ? 10 : 8); o.red = no === 5 || no === 8 || big; s = shot('arc', x, y, no === 5 ? 0.3 : 0.22, o);
    }
    if (s) s.t = up;
  }
  function onSwing(id, w, t, ctx) {
    var no = noOf(w), v = ctx.V(id), p = ctx.entOf(id); v.phS = { no: no, t: t, spd: p ? rate(p) : 1 }; v.arcDone = true; if (ctx.quiet || !p) return;
    if (!seen(p.x, p.y, 120)) return; swingFx(id, no, v.phS.spd, undefined, false, p.x, p.y); fold(p, no);
    if (Audio()) Audio().play('swing', p.x, p.y, w, id === ctx.me ? 1 : 0.8);
  }
  // 短杖展開的那一下：幾片金屬、一聲喀
  function fold(p, no) { var a = p.aim, x = p.x + Math.cos(a) * 11, y = p.y + Math.sin(a) * 11; spray(x, y, HEAVY[no] ? 6 : 3, 60, [S[2], S[3], S[4]], a, 1.4, 60); }
  function onShot(id, w, x, y, ang, t, ctx) {
    var v = ctx.V(id), p = ctx.entOf(id); v.phS = { no: 3, t: t, spd: p ? rate(p) : 1 }; if (ctx.quiet) return;
    var mx = x + Math.cos(ang) * 24, my = y + Math.sin(ang) * 24; shot('flash', mx, my, 0.34, { a: ang }); spray(mx, my, 6, 130, [S[4], R[4], S[3]], ang, 0.4, 0); scraps(mx, my, 1, 30, ang, 1);
    if (Audio()) Audio().play('shot', x, y, w, id === ctx.me ? 1 : 0.8); if (id === ctx.me) FX().shake(1.6, 0.1);
  }
  // 打中：每一種武器自己的樣子和聲音。no = 哪一種（E 的旋轉是 -1）
  function hitFx(no, x, y, dir, dmg, mine, onMe, fin) {
    var X = FX(), S0 = Audio(), w = no >= 0 ? formAt(no) : null, back = no === 1 && fin; if (S0) { if (w && no !== 3) S0.play('melee', x, y, w.idx, mine ? 1 : 0.6); else if (no === 3) S0.play('hit', x, y, dmg, mine ? 1 : 0.6); }
    X.blood(x, y, dir, Math.min(2, dmg / 26), no !== 3); scraps(x, y, no === 5 ? 4 : 1, 46, dir, 0.7); spray(x, y, 5, 120, [S[4], S[3], R[3]], dir, 0.6, 30);
    if (no === 4) { shot('quake', x, y + 5, 0.4, {}); X.impact(x, y, dir, 1.3); } else if (no === 5) X.impact(x, y, dir, 1.6);
    else if (no === 8) { for (var i = -1; i <= 1; i++) shot('stab', x + Math.cos(dir + Math.PI) * 2, y + i * 5, 0.2, { a: dir + Math.PI, r: 28, th: 1.4 }); }      // 往回拉的三道
    else if (no === 7) spray(x, y, 7, 150, [S[4], R[4]], undefined, 0, 0);
    if (back) { X.ring(x, y, 3, 20, 0.22, S[4]); X.ring(x, y, 2, 12, 0.18, R[4]); }
    X.strike(back || no === 5 ? 2 : (HEAVY[no] || dmg >= 28 ? 1 : 0), x, y, dir, mine, { onMe: onMe, every: w ? w.cooldown : 0.3, col: no === 5 || back ? S[4] : S[2] });
    if (mine) X.shake(1.4 + dmg / 16, HEAVY[no] ? 0.18 : 0.11);
    RS.add('cone', { x: x, y: y, r: Math.min(36, 16 + dmg * 0.5), a: dir, half: 0.55, m: 'cloth', at: 0.06, t: 0.6 });
  }
  function onHit(kind, w, x, y, dir, dmg, fin, mine, onMe, v) {
    if (kind === 'orbit') { FX().blood(x, y, dir, 0.5, false); shot('stab', x, y, 0.14, { a: dir + 1.57, r: 20, th: 1.8 }); spray(x, y, 3, 90, [R[3], R[4], K[2]], dir, 0.8, 0); if (Audio()) Audio().play('phslice', x, y, undefined, mine ? 0.7 : 0.4); FX().strike(0, x, y, dir, mine, { onMe: onMe, every: 0.1, soft: 1, mute: 1 }); return; }
    if (kind === 'furioso') { hitFx(v && v.phFo !== undefined ? v.phFo : 5, x, y, dir, dmg, mine, onMe, fin); if (fin) grand(x, y, dir, mine); return; }
    hitFx(noOf(w), x, y, dir, dmg, mine, onMe, fin);
  }
  // Furioso 的最後一下
  function grand(x, y, dir, mine) {
    var X = FX(), S0 = Audio(); X.ring(x, y, 6, 58, 0.34, S[4]); X.ring(x, y, 4, 40, 0.28, R[3]); X.impact(x, y, dir, 2.2); scraps(x, y, 18, 130); shards(x, y, 5, 110); spray(x, y, 18, 220, [S[4], R[4], R[3]], dir, 0.8, 0);
    if (S0) S0.play('phfinale', x, y, undefined, 1); if (mine) { X.hitstop(X.STOP.ult); X.shake(9, 0.4); } else if (seen(x, y)) X.shake(4, 0.25);
    RS.add('burst', { x: x, y: y, r: 46, m: 'cloth', at: 0.3, t: 2.4 }); RS.mark('crack', { x: x, y: y + 4, r: 26, m: 'stone', t: 5 });
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio(), q = ctx.quiet;
    if (ph === 6) { if (me) { H.toast(ck.name + '：準心要指在看得到的敵人附近', '#c9c6d2'); if (S0) S0.play('dry'); } return true; }
    if (ck.kind === 'unbind') {
      if (ph === 1) { v.phFr = t; if (me) H.toast(ck.name + '　看不到下一把了', ck.color); if (q || !p) return true; light(id, p.x, p.y, 54, 0.7, t); spray(p.x, p.y, 20, 170, [R[3], R[4], S[4]], undefined, 0, 0); FX().ring(p.x, p.y, 5, 34, 0.3, R[3]); scraps(p.x, p.y, 7, 90); if (S0) S0.play('phsever', p.x, p.y, undefined, me ? 1 : 0.7); if (me) FX().shake(2.4, 0.18); RS.add('burst', { x: p.x, y: p.y + 3, r: 26, m: 'cloth', at: 0.25, t: 1 }); }
      else if (ph === 2 && me) H.toast(ck.name + ' 結束', '#aab4c4');
    } else if (ck.kind === 'orbit') {
      if (ph === 1) {
        if (e[3] === ctx.me) H.toast(ctx.nameOf(id) + ' 正繞著你旋轉', R[4]); else if (me) H.toast(ck.name, ck.color);
        if (!q) { if (p) { ghost(p, 0.4); scraps(p.x, p.y, 6, 70); } light(0, e[6], e[7], 60, ck.duration + 0.1, t); if (S0) S0.play('phorbit', e[6], e[7], undefined, me || e[3] === ctx.me ? 1 : 0.7); }
      } else if (ph === 2 && !q) { spray(e[6], e[7], 12, 120, [R[3], K[2], S[4]], undefined, 0, 0); scraps(e[6], e[7], 6, 70); if (S0) S0.play('phclot', e[6], e[7], undefined, me ? 1 : 0.7); if (p) RS.add('ring', { x: e[6], y: e[7], r: 12, th: 4, m: 'cloth', at: 0.1, t: 0.7 }); }
    } else {
      if (ph === 0) { if (me) { H.toast('Furioso：還有 ' + e[3] + ' 種武器沒有命中過', '#c9c6d2'); if (S0) S0.play('dry'); } return true; }
      if (ph === 1) { if (!q && p) { scraps(p.x, p.y, 5, 80, p.aim + Math.PI, 0.7); if (S0) S0.play('phrush', p.x, p.y, undefined, me ? 1 : 0.7); } if (e[3] === ctx.me) H.toast(ctx.nameOf(id) + '：Furioso', S[4]); }
      if (ph === 5) { v.phFu = 0; if (me) H.toast('Furioso：沒有打中', '#c9c6d2'); if (!q && p && S0) S0.play('phmiss', p.x, p.y, undefined, me ? 1 : 0.5); }
      if (ph === 8) { v.phFu = e[3]; if (H.banner && (me || p)) H.banner('Furioso', '', ctx.charOfId(id), true, me); if (!q) light(e[3], e[6], e[7], 66, ck.duration, t, me || e[3] === ctx.me ? 0.36 : 0); }
      if (ph === 2) { v.phFu = 0; if (stage && stage.dim) stage.until = Math.min(stage.until, t + 0.25); if (!q && p) scraps(p.x, p.y, 8, 60); }
    }
    return true;
  }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, id = e[1], me = id === ctx.me, H = ctx.HUD, v = ctx.V(id), no, p;
    switch (e[0]) {
      case 'qsl': v.phSl = t; if (e[5]) v.phS = null; if (q) return; scraps(e[3] - Math.cos(e[2]) * 8, e[4] - Math.sin(e[2]) * 8, 3, 50, e[2] + Math.PI, 0.6); X.dust(e[3], e[4] + 5, 4, 34); if (S0) S0.play('phglide', e[3], e[4], undefined, me ? 0.9 : 0.6); RS.add('thrust', { x: e[3], y: e[4] + 3, r: 46, a: e[2], th: 5, m: 'cloth', dim: 1, at: 0.08, t: 0.4 }); return;
      case 'qmb': v.phFr = t - 0.1; if (me) H.toast('面具碎了　苦痛的傷痕：移速、攻速 +10%', W[2]); if (q) return; light(id, e[2], e[3], 46, 0.6, t); shards(e[2], e[3], 11, 130); scraps(e[2], e[3], 8, 80); spray(e[2], e[3] - 6, 14, 170, [W[3], W[2], R[3]], undefined, 0, 60); X.ring(e[2], e[3], 4, 26, 0.24, W[3]); if (S0) S0.play('phmaskbreak', e[2], e[3], undefined, 1); if (me) { X.shake(4, 0.22); X.hitstop(X.STOP.heavy); } RS.add('burst', { x: e[2], y: e[3] + 4, r: 24, m: 'porcelain', at: 0.4, t: 2.6 }); return;
      case 'qbl': H.toast('加護-赫爾墨斯　' + e[2] + ' 層', G[3]); if (q) return; p = ctx.entOf(id); shot('wing', p ? p.x : e[3], p ? p.y : e[4], 0.75, { id: id }); spray(e[3], e[4], 16, 120, [G[3], G[4], S[4]], undefined, 0, -20); if (S0) S0.play('phbless', undefined, undefined, undefined, 1); return;
      case 'qfs':
        no = noOf(e[4]); v.phFo = no; v.phS = { no: no, t: t - (formAt(no).windup || 0), spd: 1 }; v.phFu = e[2]; if (q) return; p = ctx.entOf(id); if (p) ghost(p, 0.32);
        if (no === 3) { shot('flash', e[5] + Math.cos(e[7]) * 20, e[6] + Math.sin(e[7]) * 20, 0.3, { a: e[7] }); if (S0) S0.play('shot', e[5], e[6], e[4], me ? 1 : 0.8); }
        else { swingFx(0, no, 1e9, e[7], true, e[5], e[6]); if (S0) S0.play('swing', e[5], e[6], e[4], 0.9); }
        if (S0) S0.play('phbeat', e[5], e[6], e[3], me || e[2] === ctx.me ? 1 : 0.6); return;
    }
  }

  // ---------------------------------------------------------------- 倒下：四格逐格播完，最後散成黑色的碎布
  function corpse(g, c, now, ch) {
    if (!ch || !ch.phantom) return false;
    g.globalAlpha = 1;
    var age = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p = MD.pick({ fall: age, scar: c.scar }), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f;
    if (age < 6.2) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.2) / 0.14); if (f > 10) return true;
    g.drawImage(goneImg(ch, dir, p, f), x, y); return true;
  }
  function goneImg(ch, dir, p, f) {
    var n = ch.cell;
    return img('go' + dir + ',' + p + ',' + f, function () {
      var P = A.Pix(n, n), src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), x, y, i, v, th = (f + 1) / 11;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) { i = (y * n + x) * 4; if (!src[i + 3]) continue; v = hash(x >> 2, y >> 1) * 0.7 + hash(x, y) * 0.3; if (v < th) continue; if (v < th + 0.12) P.set(x + Math.round((th + 0.12 - v) * 30), y - Math.round((th + 0.12 - v) * 60), (x + y) & 1 ? K[2] : R[1]); else { P.d[i] = src[i]; P.d[i + 1] = src[i + 1]; P.d[i + 2] = src[i + 2]; P.d[i + 3] = 255; } }
      return P;
    });
  }
  function reset() { bits.length = shots.length = 0; stage = null; dark = 0; clotAt = {}; }

  // 給 HUD 的（格式見 server/phantom.js 的 me.vf）
  var HO = {};
  function hudOf(mm) {
    var f = mm.vf; HO.on = !!f; if (!f) { HO.vx = mm.vx || null; return HO; }
    HO.next = f[0]; HO.got = f[1]; HO.mask = f[2]; HO.bless = f[3]; HO.prey = f[4]; HO.slide = f[5]; HO.unb = f[6]; HO.scar = !!f[7]; HO.vx = mm.vx || null; return HO;
  }
  function iconTo(cv, no) { var g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); if (no >= 0) g.drawImage(iconOf(no), 0, 0); else if (no === -1) g.drawImage(img('bl0', function () { return A.blind(0); }), 0, 0); }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Masque.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Masque = {
    isMine: isMine, isPhantom: isPhantom, noOf: noOf, formAt: formAt, marked: marked, lift: lift, hidden: hidden, hudOf: hudOf, iconTo: iconTo, preyOf: preyOf,
    pose: guard('pose', pose, false, -1), under: guard('under', under, true), over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true), drawScreen: guard('drawScreen', drawScreen, true),
    update: guard('update', update), ambient: guard('ambient', ambient), onSwing: guard('onSwing', onSwing), onShot: guard('onShot', onShot), onHit: guard('onHit', onHit), onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), corpse: guard('corpse', corpse, false, false), reset: reset,
    debug: { calls: calls, errs: errSeen, get made() { return made; }, lists: { bits: bits, shots: shots }, store: store, get stage() { return stage; }, get warm() { return warm ? warm.length : -1; } }
  };
})();
