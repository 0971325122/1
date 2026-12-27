/*
 * PIXEL ARENA - 角色「歌利亞」的畫面（V0.45）：姿勢、舉劍的範圍、重斬、被推著滑的盾、撞牆、拖地的大劍、沉重的腳步、出擊（請求、抓起來、擲出、落地）、勇士歌利亞
 *
 * 伺服器的事件、快照格式寫在 server/goliath.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖是 public/js/goliath.js（PA.Goliath），圖集、長兵器和倒下由 public/js/quartet.js 處理（和溫迪戈同一套）；其他的像素影格是 public/js/goliathart.js（PA.GoliathArt）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Colossus（找「V0.45」）：
 *   quartet.js  pose() → pose()；over() → over()
 *   render.js   drawPlayer() → rise()、marked()、drawMark()；draw()：drawGround()（人的底下）、drawTop()（最上層）
 *   game.js     cs 事件 → onSkill()；gsw、gsl、gsh、gwl、gtx、gld → onEvent()；onHit() → onHit()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *   hud.js      hudOf() 的資料
 * 每一格第一次用到才算、貼到小畫布上存起來（img()）。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, FL = PA.CFG.FL, GO = PA.Goliath, A = PA.GoliathArt, RS = PA.Residue, WC = PA.weaponConfig, BL = WC.index.colossusblade;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, S = A.S, D = A.D, E = A.E, KINDS = { sortie: 1, champion: 1 }, KEEP = 420;
  var errSeen = {}, calls = {}, store = {}, lru = [], bits = [], shots = [], scars = [], asks = {}, glowOf = {}, NEAR = 130;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isTitan(c) { return !!PA.Titan && PA.Titan.is(c); }      // V0.50：歌利亞勇士
  function isGoliath(c) { return !!c && !!c.look && (c.look.head === 'goliath' || c.look.head === 'paragon'); }
  function champ(e) { return !!((e.lx || 0) & C.lure.CHAMP); }
  function qn(a, n) { return ((Math.round(a / TAU * n) % n) + n) % n; }
  function img(key, make) {
    var s = store[key], P, c, g, im; if (s) return s;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0);
    lru.push(key); if (lru.length > KEEP) delete store[lru.shift()]; return (store[key] = c);
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function foeOf(id) { var N = Net(); if (id === N.myId) return 0; if (N.mode && N.mode.coop) return 0; if (N.mode && N.mode.teams) { var a = N.roster[id], b = N.roster[N.myId]; return a && b && a.team === b.team ? 0 : 1; } return 1; }

  // ---------------------------------------------------------------- 一次性的東西
  // 小點（k < 0）和碎石（k 0 ~ 4）：往外彈、落地停一下才不見
  function bit(x, y, vx, vy, dur, o) { if (bits.length < 190 && seen(x, y)) { var b = { x: x, y: y, z: 0, vx: vx, vy: vy, vz: 0, t: 0, dur: dur, c: null, s: 1, k: -1, f: (Math.random() * 4) | 0, drag: 2.4 }, i; for (i in o) b[i] = o[i]; bits.push(b); } }
  function spray(x, y, n, speed, pal, dir, spread, dur) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.3, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, (dur || 0.4) * rnd(0.6, 1.2), { c: pal[(Math.random() * pal.length) | 0], s: Math.random() < 0.35 ? 2 : 1 }); } }
  function rubble(x, y, n, speed, dir, spread, up) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.3, 1); bit(x + rnd(-5, 5), y + rnd(-4, 4), Math.cos(a) * s, Math.sin(a) * s, rnd(0.9, 1.7), { k: (Math.random() * 5) | 0, z: rnd(2, 10), vz: (up || 60) * rnd(0.4, 1), drag: 1.6 }); } }
  function shot(k, x, y, dur, o) { if (!seen(x, y, 260)) return null; if (shots.length > 40) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  // ---------------------------------------------------------------- 角色圖的姿勢（quartet.js 叫它；s 已經放好 t、moving、phase）
  function pose(e, v, now, s) {
    var r = v.goRaise, t, cd; if (isTitan(C.at(e.ch || 0))) return PA.Titan.pose(e, v, now, s);
    s.champ = champ(e);
    if (e.act === ACT.CLEAVE || (v.goCut !== undefined && now - v.goCut >= 0 && now - v.goCut < 0.15)) { s.cleave = clamp01((now - (v.goCut === undefined ? now : v.goCut)) / 0.15); return GO.pick(s); }
    if (e.act === ACT.HEFT) { s.raise = r ? clamp01((now - r.t) / r.up) : 1; return GO.pick(s); }
    if (e.act === ACT.HOIST) { s.hoist = v.goLift === undefined ? 1 : now - v.goLift; return GO.pick(s); }
    if (v.goToss !== undefined && now - v.goToss >= 0) s.toss = now - v.goToss;
    if (v.goCut !== undefined) { t = now - v.goCut - 0.15; cd = r && r.up < 0.6 ? 0.36 : 1; if (t >= 0 && t < cd) { s.recover = t; s.slow = cd; } }
    if (v.goRoar !== undefined && now - v.goRoar >= 0) s.roar = now - v.goRoar;
    return GO.pick(s);
  }
  // 甲縫透出來的光：圖集裡用記號色畫的像素，每一格找一次，蓋上暗紅
  function glow(ch, p, dir, k) {
    var key = 'sg' + ch.quartet + dir + ',' + p + ',' + k; return img(key, function () {
      var n = ch.cell, src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), d = new Uint8ClampedArray(n * n * 4), i, M = GO.SEAM, col = E[k], r = parseInt(col.substr(1, 2), 16), g0 = parseInt(col.substr(3, 2), 16), b = parseInt(col.substr(5, 2), 16);
      for (i = 0; i < n * n * 4; i += 4) if (src[i + 3] && src[i] === M[0] && src[i + 1] === M[1] && src[i + 2] === M[2]) { d[i] = r; d[i + 1] = g0; d[i + 2] = b; d[i + 3] = 255; }
      return { w: n, h: n, d: d };
    });
  }
  // 人的上面：甲縫的光（作用中一明一暗，結束時一階一階暗掉）、細縫裡兩點紅
  function over(g, e, v, now, x, y, ch, p, dir) {
    var on = champ(e), t, k = -1, I = ch.info[dir][p], i, a, b, ti = ch.quartet === 'paragon' && PA.Titan;
    if (ti) k = ti.level(e, now); else if (on) { v.goHot = now; k = [1, 2, 2, 1][Math.floor(now * 4) & 3]; } else if (v.goHot !== undefined) { t = now - v.goHot; if (t >= 0 && t < 1.8) k = t < 0.5 ? 2 : (t < 1.1 ? 1 : 0); }
    if (k < 0) return;
    g.drawImage(glow(ch, p, dir, k), x - ch.ax, y - ch.ay);
    if (I && I.slit && (!ti || ti.stacks(e) > 2)) { a = I.slit[0]; b = I.slit[1]; g.fillStyle = E[Math.min(3, k + 1)]; for (i = 0; i < 2; i++) { t = i ? 0.72 : 0.28; g.fillRect(Math.round(x - ch.ax + a[0] + (b[0] - a[0]) * t), Math.round(y - ch.ay + a[1] + (b[1] - a[1]) * t), 1, 1); } }
  }
  // 被抓著、在空中飛的人離地多高
  function rise(e, v, now) {
    if (e.act !== ACT.TOSSED) return 0; var f = v && v.goFly, u;
    if (!f) return v && v.goHeld !== undefined ? Math.round(26 * clamp01((now - v.goHeld) / 0.16)) : 26;
    u = clamp01((now - f.t) / f.dur); return Math.max(0, Math.round(26 * (1 - u) + Math.sin(u * Math.PI) * (14 + f.len * 0.13)));
  }
  function marked(e) { return !!asks[e.id] || !!(Net().me && Net().me.gq && e.id === Net().myId); }
  // 頭上的請求（大家看得到是誰被問；剩下的時間照事件的時間算，本人用伺服器給的）
  function drawMark(g, e, now, x, y) {
    var o = asks[e.id], m = Net().me, left = m && m.gq && e.id === Net().myId ? m.gq[1] / 3 : (o ? 1 - (now - o.t) / o.dur : 0); if (left <= 0) return;
    var f = Math.floor(now * 7) % A.ASK, l = Math.max(1, Math.ceil(clamp01(left) * 8)); mid(g, img('ask' + f + ',' + l, function () { return A.ask(f, l); }), x, y - 11);
  }

  // ---------------------------------------------------------------- 地上的
  function sectorImg(q, k, R, foe) { return img('se' + q + ',' + k + ',' + R + ',' + foe, function () { return A.sector(q, k, R, WP[BL].arc * Math.PI / 360, foe); }); }
  function drawGround(g, cam, now, ents, vis) {
    var i, e, v, r, k, o, w = WP[BL], R = w.range + 4;
    for (i = 0; i < scars.length; i++) {                   // 劍尖拖過的刮痕：一段一段，舊的先變淡再斷掉
      o = scars[i]; if (!seen((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, 20)) continue; k = o.t / o.dur; g.globalAlpha = k < 0.5 ? 0.6 : (k < 0.8 ? 0.4 : 0.2); g.fillStyle = '#17161a'; FX().pline(g, o.x0, o.y0, o.x1, o.y1); if (k < 0.8) { g.globalAlpha *= 0.6; g.fillStyle = D[3]; FX().pline(g, o.x0, o.y0 + 1, o.x1, o.y1 + 1); }
    }
    g.globalAlpha = 1;
    if (PA.Titan) PA.Titan.ground(g, now, ents, vis);      // V0.50：巨劍的範圍、裂開的地面、拔劍
    if (ents) for (i = 0; i < ents.length; i++) {
      e = ents[i]; if (!e.alive || (PA.Titan && e.w === PA.Titan.W) || (e.act !== ACT.HEFT && e.act !== ACT.CLEAVE) || !seen(e.x, e.y, 80)) continue; v = vis[e.id]; r = v && v.goRaise;
      k = e.act === ACT.CLEAVE ? A.STEP : (r ? Math.min(A.STEP, Math.floor(clamp01((now - r.t) / Math.max(0.05, r.up - 0.08)) * A.STEP)) : 4);
      mid(g, sectorImg(qn(e.act === ACT.CLEAVE && v && v.goAng !== undefined ? v.goAng : e.aim, 64), k, R, foeOf(e.id)), e.x, e.y);
    }
    for (i = 0; i < shots.length; i++) { o = shots[i]; if (o.k !== 'land') continue; k = Math.min(A.LAND - 1, Math.floor(o.t / o.dur * A.LAND)); mid(g, landImg(k, o.r, o.foe), o.x, o.y); }
  }
  function landImg(f, r, foe) { return img('ld' + f + ',' + r + ',' + foe, function () { return A.land(f, r, foe); }); }

  // ---------------------------------------------------------------- 蓋在人身上的
  function drawTop(g, cam, now) {
    var i, o, f, q, R = WP[BL].range + 6;
    for (i = 0; i < shots.length; i++) {
      o = shots[i]; f = o.t / o.dur;
      if (o.big) PA.Titan.cut(g, o); else if (o.k === 'cut') { q = qn(o.a, 32); f = Math.min(A.CLEAVE - 1, Math.floor(f * A.CLEAVE)); mid(g, cutImg(q, f, R, o.red), o.x, o.y); }
      else if (o.k === 'crack') { q = qn(o.a, 16); f = Math.min(A.CRACK - 1, Math.floor(o.t / 0.05)); var old = o.t > o.dur * 0.88 ? 2 : (o.t > o.dur * 0.72 ? 1 : 0); mid(g, img('wc' + q + ',' + f + ',' + old, function () { return A.wallcrack(q, f, old); }), o.x, o.y); }
      else if (o.k === 'grit') { f = Math.min(2, Math.floor(f * 3)); mid(g, gritImg(f, o.i), o.x, o.y); }
    }
    for (i = 0; i < bits.length; i++) { o = bits[i]; if (o.k < 0) { g.fillStyle = o.c; f = o.t < o.dur * 0.5 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y - o.z), f, f); } else { f = o.land ? o.f : (o.f + Math.floor(o.t * 12)) & 3; mid(g, chunkImg(o.k, f), o.x, o.y - o.z); } }
  }
  function cutImg(q, f, R, red) { return img('cu' + q + ',' + f + ',' + R + (red ? 'r' : ''), function () { return A.cleave(q, f, R, WP[BL].arc * Math.PI / 360, red); }); }
  function gritImg(f, k) { return img('gr' + f + k, function () { return A.grit(f, k); }); }
  function chunkImg(k, f) { return img('ck' + k + f, function () { return A.chunk(k, f); }); }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t) {
    var i, b, k;
    for (i = bits.length - 1; i >= 0; i--) {
      b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; } if (b.land) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.exp(-b.drag * dt); b.vy *= Math.exp(-b.drag * dt);
      if (b.k === -2) { b.z = Math.max(0, b.z + b.vz * dt); b.vz -= 260 * dt; }      // V0.50：被腳步震得跳起來的灰塵
      if (b.k >= 0) { b.z += b.vz * dt; b.vz -= 320 * dt; if (b.z <= 0) { b.z = 0; if (b.vz < -50) { b.vz *= -0.3; b.vx *= 0.5; b.vy *= 0.5; } else b.land = 1; } }
    }
    for (i = shots.length - 1; i >= 0; i--) { b = shots[i]; b.t += dt; if (b.t >= b.dur) shots.splice(i, 1); }
    for (i = scars.length - 1; i >= 0; i--) { b = scars[i]; b.t += dt; if (b.t >= b.dur) scars.splice(i, 1); }
    if (PA.Titan) PA.Titan.update(dt);
    for (k in asks) if (t - asks[k].t > asks[k].dur) delete asks[k];
  }
  // 劍尖在地上的哪裡（拖著走的時候）
  function tipOf(e) { var a = e.aim + 2.66, r = (GO.LEN - 1) * GO.SCALE * 0.97, hx = -4 * GO.SCALE, hy = 13 * GO.SCALE, c = Math.cos(e.aim), s = Math.sin(e.aim); return [e.x + hx * c - hy * s + Math.cos(a) * r, e.y + hx * s + hy * c + Math.sin(a) * r]; }
  function ambient(e, v, t, cdef, me) {
    var p, d; if (FX().stopped && v.goCut !== undefined && v.goAt !== undefined && t - v.goCut < 1.2) v.goCut += Math.min(0.05, t - v.goAt); v.goAt = t;      // 命中停頓：揮到一半的身體跟著刀光一起停住
    if (e.act === ACT.TOSSED && v.goHeld === undefined) v.goHeld = t; else if (e.act !== ACT.TOSSED) { v.goHeld = undefined; if (v.goFly && t - v.goFly.t > v.goFly.dur + 0.3) v.goFly = null; }
    if (v.goBoost !== undefined && t < v.goBoost && v.moving && t - (v.goB || 0) > 0.07) { v.goB = t; d = Math.random() * 10 - 5; bit(e.x - Math.cos(e.aim) * 6 + d, e.y + 5 + rnd(-3, 3), rnd(-8, 8), rnd(-8, 2), 0.35, { c: Math.random() < 0.5 ? '#f2c25a' : D[4], s: 2 }); }
    if (e.act === ACT.SKID && t - (v.goS || 0) > 0.03) { v.goS = t; spray(e.x + rnd(-6, 6), e.y + 7, 3, 70, [E[4], E[3], D[4]], undefined, 0, 0.25); addScar(v, 'goK1', e.x - 5, e.y + 8, 2.6); addScar(v, 'goK2', e.x + 5, e.y + 8, 2.6); } else if (e.act !== ACT.SKID) v.goK1 = v.goK2 = null;
    if (!isGoliath(cdef) || e.skin) return;
    if (isTitan(cdef)) { PA.Titan.ambient(e, v, t); return; }
    if (!(e.fl & (FL.DOWN | FL.STUN)) && !champ(e) && e.act === 0 && !(v.goCut !== undefined && t - v.goCut < 1)) {      // 拖著大劍：刮痕和火花
      p = tipOf(e);
      if (v.moving) { addScar(v, 'goT', p[0], p[1], 3.4); if (t - (v.goG || 0) > 0.11 && Math.random() < 0.75) { v.goG = t; shot('grit', p[0], p[1], 0.16, { i: (Math.random() * 5) | 0 }); if (Math.random() < 0.3) spray(p[0], p[1], 2, 60, [E[4], E[3]], e.aim + Math.PI, 0.8, 0.22); } } else v.goT = null;
    } else v.goT = null;
    if (champ(e) && t - (v.goE || 0) > 0.09) { v.goE = t; bit(e.x + rnd(-16, 16), e.y + rnd(-12, 10), rnd(-6, 6), -26, rnd(0.35, 0.7), { c: E[1 + ((Math.random() * 3) | 0)], s: Math.random() < 0.3 ? 2 : 1, drag: 0.4 }); }
  }
  // 一條線接著上一個點畫下去；跳太遠（剛走進畫面、轉身）就重新開始
  function addScar(v, key, x, y, dur) {
    var o = v[key], d = o ? Math.sqrt((x - o[0]) * (x - o[0]) + (y - o[1]) * (y - o[1])) : 0; if (o && d < 3.5) return;
    if (o && d < 16) { if (scars.length > 220) scars.shift(); scars.push({ x0: Math.round(o[0]), y0: Math.round(o[1]), x1: Math.round(x), y1: Math.round(y), t: 0, dur: dur }); } v[key] = [x, y];
  }
  // 踏一步（game.js 的 footsteps）：近處的人畫面微微震一下，揚一點灰
  function step(e, d) { if (isTitan(C.at(e.ch || 0))) { PA.Titan.step(e, d); return; } if (d < NEAR) FX().shake(0.5 + 1.1 * (1 - d / NEAR), 0.1); if (seen(e.x, e.y)) spray(e.x, e.y + 9, 4, 34, [D[2], D[3]], undefined, 0, 0.35); }

  // ---------------------------------------------------------------- 打中
  function onHit(w, x, y, dir, dmg, res, mine, onMe) {
    var X = FX(), S0 = Audio(), i;
    if (w === WC.crashW) { X.blood(x, y, dir, 1, true); X.strike(2, x, y, dir, mine, { onMe: onMe, col: D[4], mute: 1 }); return; }
    if (res === 2) return;
    if (PA.Titan && w === PA.Titan.W) { PA.Titan.onHit(x, y, dir, mine, onMe); return; }
    X.blood(x, y, dir, 3, true); X.impact(x, y, dir, 2.6); spray(x, y, 16, 230, [S[4], S[3], E[3]], dir, 0.7, 0.4); spray(x, y, 10, 120, [D[3], D[2]], undefined, 0, 0.6); rubble(x, y + 4, 4, 120, dir, 0.8, 90);
    X.ring(x, y, 4, 30, 0.24, S[4]); X.strike(4, x, y, dir, mine, { onMe: onMe, col: '#ffffff', mute: 1 });
    if (S0) S0.play('gohit', x, y, undefined, mine ? 1 : 0.7);
    if (mine) { X.hitstop(X.STOP.heft); X.shake(onMe ? 13 : 11, 0.5); } else if (seen(x, y)) X.shake(4, 0.3);      // 全遊戲最重的一下：停頓比大招還久
    for (i = 0; i < 3; i++) RS.mark('gash', { x: x - Math.cos(dir) * 14 + (i - 1) * 7 * -Math.sin(dir), y: y + 5 - Math.sin(dir) * 14 + (i - 1) * 7 * Math.cos(dir), r: 40 - Math.abs(i - 1) * 12, a: dir + (i - 1) * 0.2, th: i === 1 ? 4 : 2.4, m: 'iron', t: 6 });
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function mateOf(id, ctx) { return ctx.nameOf(id) || '隊友'; }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio(), q = ctx.quiet, X = FX();
    if (ck.kind === 'champion') {
      if (ph === 1) { v.goRoar = t; if (H.banner && (me || (p && seen(p.x, p.y)))) H.banner(ck.name, ck.en, ctx.charOfId(id), true, me); if (q || !p) return true; if (S0) S0.play('gogrowl', p.x, p.y, undefined, me ? 1 : 0.9); X.ring(p.x, p.y, 8, 44, 0.5, E[2]); X.ring(p.x, p.y, 6, 30, 0.4, E[3]); spray(p.x, p.y, 26, 150, [E[2], E[3], E[1]], undefined, 0, 0.7); if (me) X.shake(5, 0.6); else if (seen(p.x, p.y)) X.shake(2.5, 0.4); RS.add('burst', { x: p.x, y: p.y + 4, r: 34, m: 'ember', at: 0.4, t: 1.6 }); }
      else if (ph === 2) { if (me) H.toast(ck.name + ' 結束', '#aab4c4'); if (!q && p && S0) S0.play('gocool', p.x, p.y, undefined, me ? 0.8 : 0.4); }
      return true;
    }
    var n = e[3];
    if (ph === 0) { if (me) { H.toast(ck.name + '：需要隊友', '#c9c6d2'); if (S0) S0.play('dry'); } }
    else if (ph === 6) { if (me) { H.toast(ck.name + '：身邊沒有隊友', '#c9c6d2'); if (S0) S0.play('dry'); } }
    else if (ph === 3) { asks[n] = { t: t, dur: ck.ask, by: id }; if (me) H.toast('等 ' + mateOf(n, ctx) + ' 按 F 同意', '#f2c25a'); if (n === ctx.me && S0) S0.play('goask', undefined, undefined, undefined, 1); }
    else if (ph === 4) { delete asks[n]; if (me) H.toast('沒有等到同意', '#aab4c4'); }
    else if (ph === 1) { delete asks[n]; v.goLift = t; if (n === ctx.me) H.toast('被 ' + mateOf(id, ctx) + ' 抓起來了', '#f2c25a'); if (!q && p) { spray(p.x, p.y + 8, 10, 70, [D[3], D[2]], undefined, 0, 0.5); if (S0) S0.play('golift', p.x, p.y, undefined, me || n === ctx.me ? 1 : 0.6); } }
    else if (ph === 2) { v.goLift = undefined; if (n) v.goToss = t; else if (me) H.toast('鬆手了', '#aab4c4'); }
    return true;
  }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, id = e[1], me = id === ctx.me, by = e[2], mine = me || by === ctx.me, v = ctx.V(id), p = ctx.entOf(id), a, x, y, f;
    switch (e[0]) {
      case 'gwr': if (PA.Titan) PA.Titan.onWar(e, t, ctx); return;      // V0.50
      case 'awe': if (PA.Titan) PA.Titan.onAwe(e, t, ctx); return;
      case 'gsw': v.goRaise = { t: t, up: e[3], on: e[4], bury: e[5] }; v.goCut = undefined; if (q || !p) return; if (S0) S0.play('goraise', p.x, p.y, e[3] < 0.6 ? 1 : 0, me ? 1 : 0.8); if (e[5]) return; f = tipOf(p); spray(f[0], f[1], 8, 90, [E[4], E[3], D[4]], undefined, 0, 0.3); return;
      case 'gsl':
        a = e[3]; x = e[4]; y = e[5]; v.goCut = t; v.goAng = a; if (q) return; if (PA.Titan && e[2] === PA.Titan.W) { PA.Titan.swing(a, x, y, me, p, t, v); return; } f = p && champ(p); shot('cut', x, y, 0.34, { a: a, red: f });
        if (S0) S0.play('gocleave', x, y, undefined, me ? 1 : 0.85); X.dust(x + Math.cos(a) * 30, y + Math.sin(a) * 30, 14, 90);
        RS.add('arc', { x: x, y: y, r: WP[BL].range, a: a, half: 1.2, th: 13, m: 'iron', dim: 0.6, at: 0.3, t: 1 }); RS.mark('arc', { x: x, y: y, r: WP[BL].range - 6, a: a, half: 1.18, th: 7, m: 'iron', t: 7 });      // 地上一道長長的劍痕
        if (me) X.shake(4.5, 0.25); else if (seen(x, y)) X.shake(2.4, 0.2); return;
      case 'gsh':
        a = e[3]; x = e[4]; y = e[5]; if (q) return; spray(x - Math.cos(a) * 8, y - Math.sin(a) * 8, 26, 240, [S[4], E[4], E[3]], a + Math.PI, 1.1, 0.4); X.ring(x, y, 5, 34, 0.26, S[4]); X.impact(x, y, a, 2.2);
        if (S0) S0.play('gobang', x, y, undefined, mine ? 1 : 0.8); if (mine) { X.hitstop(X.STOP.ult); X.shake(9, 0.45); } else if (seen(x, y)) X.shake(3, 0.25); RS.add('thrust', { x: x, y: y + 6, r: 60, a: a, th: 9, m: 'dust', at: 0.3, t: 1.2 }); return;
      case 'gwl':
        x = e[3]; y = e[4]; a = e[5]; if (q) return; shot('crack', x + Math.cos(a) * 9, y + Math.sin(a) * 9, 7, { a: a }); rubble(x + Math.cos(a) * 8, y + Math.sin(a) * 8, 13, 130, a + Math.PI, 1.3, 120); spray(x, y, 18, 130, [D[4], D[3], D[2]], a + Math.PI, 1.2, 0.8); X.dust(x, y, 14, 80);
        if (S0) S0.play('gocrash', x, y, undefined, mine ? 1 : 0.8); if (mine) { X.hitstop(X.STOP.big); X.shake(10, 0.5); } else if (seen(x, y)) X.shake(4, 0.3); RS.mark('scorch', { x: x, y: y + 3, r: 14, m: 'stone', t: 5 }); return;
      case 'gtx': if (!q && isTitan(C.get(ctx.charOfId(by).id))) { X.dust(e[6], e[7] + 8, 16, 110); rubble(e[6], e[7] + 8, 7, 110, undefined, 0, 120); X.ring(e[6], e[7] + 6, 8, 44, 0.3, D[4]); X.shake(mine ? 7 : seen(e[6], e[7]) ? 3 : 0, 0.3); }      // V0.50：擲出去的動作更大
        f = Math.sqrt((e[3] - e[6]) * (e[3] - e[6]) + (e[4] - e[7]) * (e[4] - e[7])); v.goFly = { t: t, dur: e[5], len: f }; if (q) return; if (S0) S0.play('gotoss', e[6], e[7], undefined, mine ? 1 : 0.7); X.dust(e[6], e[7] + 6, 8, 60); if (mine) X.shake(3, 0.2); return;
      case 'gld':
        x = e[3]; y = e[4]; v.goFly = null; v.goBoost = t + 3; if (q) return; shot('land', x, y, 0.62, { r: e[5], foe: foeOf(id) }); rubble(x, y, 9, 150, undefined, 0, 110); spray(x, y, 18, 190, [D[4], D[3], '#ffffff'], undefined, 0, 0.5); X.ring(x, y, 8, e[5], 0.3, '#ffffff');
        if (S0) S0.play('goland', x, y, undefined, mine ? 1 : 0.8); if (mine) { X.shake(8, 0.4); if (e[6]) X.hitstop(X.STOP.big); } else if (seen(x, y)) X.shake(3.5, 0.25); RS.mark('crack', { x: x, y: y + 3, r: 30, m: 'stone', t: 5 }); RS.add('ring', { x: x, y: y, r: e[5] - 4, th: 6, m: 'dust', dim: 1, at: 0.5, t: 0.9 });
        if (isTitan(C.get(ctx.charOfId(by).id))) {        // V0.50：震波更明顯（範圍、傷害一樣）
          rubble(x, y, 12, 210, undefined, 0, 170); spray(x, y, 30, 260, [D[4], D[3], E[3]], undefined, 0, 0.7); X.ring(x, y, 4, e[5], 0.42, E[3]); X.ring(x, y, 12, e[5] - 2, 0.55, '#ffffff'); X.dust(x, y, 20, 120); X.shake(mine ? 13 : seen(x, y) ? 6 : 0, 0.55); RS.mark('crack', { x: x, y: y + 3, r: 56, n: 9, th: 3, m: 'stone', t: 6 });
        }
        return;
    }
  }
  function reset() { bits.length = shots.length = scars.length = 0; asks = {}; glowOf = {}; if (PA.Titan) PA.Titan.reset(); }

  // 給 HUD 的（格式見 server/goliath.js 的 me.gl、me.gq、me.bs2）
  var HO = {};
  function hudOf(mm) { var l = mm.gl; HO.on = !!l; HO.ask = l ? l[0] : 0; HO.left = l ? l[1] : 0; HO.champ = l ? l[2] : 0; HO.mates = !!(l && l[3]); HO.gq = mm.gq || null; HO.boost = mm.bs2 || 0; HO.war = mm.wa || null; return HO; }

  // 體力不夠、舉不起來（V0.49.1；伺服器的 'dry'）
  function tired(e, H) { var w = e && WP[e.w]; if (w && w.heft && w.heft.stamina) H.toast('體力不足：揮一刀要 ' + Math.round(w.heft.stamina * 100) + '% 體力', '#c9c6d2'); }
  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Colossus.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Colossus = {
    kit: { img: img, mid: mid, seen: seen, foeOf: foeOf, bit: bit, spray: spray, rubble: rubble, shot: shot },      // titan.js（V0.50）共用
    isMine: isMine, isGoliath: isGoliath, marked: marked, hudOf: hudOf, rise: guard('rise', rise, false, 0), pose: guard('pose', pose, false, 0), over: guard('over', over, true), drawMark: guard('drawMark', drawMark, true), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true),
    update: guard('update', update), ambient: guard('ambient', ambient), step: guard('step', step), onHit: guard('onHit', onHit), onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), tired: guard('tired', tired), reset: reset,
    debug: { calls: calls, errs: errSeen, lists: { bits: bits, shots: shots, scars: scars }, get asks() { return asks; }, store: store }
  };
})();
