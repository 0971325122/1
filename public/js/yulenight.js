/*
 * PIXEL ARENA - 角色「聖誕魔人」的畫面（V0.21）：姿勢、樺樹枝、鈴鐺、驚惶、禮物、煙囪、鑽煙囪、禮物盒陷阱、聖誕驚魂夜、倒下
 *
 * 伺服器的事件、快照格式寫在 server/yulefiend.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖是 public/js/yulefiend.js（PA.Yulefiend），其他的像素影格是 public/js/yuleart.js（PA.YuleArt）。
 * 地上的盒子是禮物還是陷阱、禮物是好是壞，瀏覽器都不知道（伺服器沒有送）；只有自己和隊友的陷阱，伺服器另外在 me.yt 告訴你是哪幾個，才多畫一圈。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Yule：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → hidden()（被吞進去的人不畫）、over()；draw()：物品之後 drawItems()、最上層 drawTop()、煙霧之後 drawNight()；屍體 → corpse()
 *   game.js     cs 事件 → onSkill()；y 開頭的事件 → onEvent()；onHit() → onHit()；swingFx() → swing()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *   鑽煙囪的選單：openMenu()／closeMenu()／menuKey()／updateMenu()（HTML 的 #flue-menu；電腦和手機共用）
 *
 * 效能：每一格第一次用到才算、貼到小畫布上存起來（img()）；驚魂夜的黑暗是一張挖了洞的圖加四個長方形，不是每一幀重畫整個畫面。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, YF = PA.Yulefiend, A = PA.YuleArt, LB = C.lure, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  var RS = PA.Residue;                                  // 停留與殘留（V0.31）：材質 'soot' 煤灰與黑雪。放禮物、放陷阱都不留（兩種要看不出差別）
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, RED = A.RED, GREEN = A.GREEN, COAL = A.COAL, GOLD = A.GOLD, SNOW = A.SNOW, BONE = A.BONE;
  var KINDS = { chimney: 1, maw: 1, yulenight: 1, flue: 1 }, KIND_COL = { chimney: '#d07a52', maw: '#ff6b70', yulenight: '#57a273', flue: '#aaa6b4' };
  var hash = A.hash;

  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], born = {}, hurtAt = {}, pops = [];
  var night = null, dark = 0, flick = 0, flakes = [], menuOn = false, menuSig = '', sel = { t: 0 };

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y) { var f = FX(); return f && f.seen ? f.seen(x, y) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isFiend(cdef) { return !!cdef && !!cdef.look && cdef.look.head === 'yulefiend' && !!cdef.look.tall; }
  function q24(a) { return ((Math.round(a / (TAU / 24)) % 24) + 24) % 24; }

  // ---------------------------------------------------------------- 影格的庫存
  function img(key, make) {
    var s = store[key], P, c, g, im;
    if (s) return s;
    var t0 = window.performance ? performance.now() : 0;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0);
    made++; spent += (window.performance ? performance.now() : 0) - t0; return (store[key] = c);
  }
  // 比較大的影格（長爪、煤灰、爆炸）：這一幀已經花太久在算影格，就先沿用這個特效的上一格，下一幀再算——慢的手機才不會頓一下。
  // 長爪的方向和長度很多種，只留最近用到的
  var spent = 0, SPEND = 3, clawKeys = [], CLAW_KEEP = 160;
  function big(o, key, make) {
    if (!store[key]) {
      if (spent > SPEND && o.im) return o.im;
      if (key.charAt(0) === 'c') { clawKeys.push(key); if (clawKeys.length > CLAW_KEEP) delete store[clawKeys.shift()]; }
    }
    return (o.im = img(key, make));
  }
  // 場上有聖誕魔人：開打後每隔幾幀先算好一張（驚魂夜的黑暗、燈串、鑽出來的煤灰），第一次放的時候就不用當場算
  var warm = null, warmN = 0;
  function warmUp() {
    if (warm === null) { warm = [function () { holeImg(110, true); }, function () { holeImg(190, false); }]; [0, 1, 2, 3].forEach(function (i) { warm.push(function () { garland(i); }); }); for (var i = 0; i < A.SOOT; i++) warm.push(sootImg.bind(null, i, auxRadius(null))); for (i = 0; i < 8; i++) warm.push(smokeImg.bind(null, i, true)); }
    if (warm.length && ++warmN % 6 === 0) warm.shift()();
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function boxImg(f) { return img('bx' + f, function () { return A.box(f); }); }
  function mawImg(f) { return img('mw' + f, function () { return A.maw(f); }); }
  function stackImg(grow, hurt, lit) { return img('st' + grow + hurt + lit, function () { return A.chimney(grow, hurt, lit); }); }
  function giftImg(i) { return img('gi' + i, function () { return A.gift(i); }); }
  function smokeImg(f, thick) { return img('sm' + f + (thick ? 't' : ''), function () { return A.smoke(f, thick); }); }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, col, size, gv) { if (bits.length < 170 && seen(x, y)) bits.push({ x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: col, s: size || 1, g: gv || 0 }); }
  function spray(x, y, n, speed, pal, dir, spread) {
    for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.22, 0.55), pal[(Math.random() * pal.length) | 0], Math.random() < 0.4 ? 2 : 1, 80); }
  }
  function shot(k, x, y, dur, o) { if (!seen(x, y)) return null; if (shots.length > 40) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {}, PSW = { step: 0, k: 0 };
  function pose(e, v, now, fl, cdef) {
    if (!YF) return -1;
    var s = PS, sw = W[v.swingW], st = now - v.swingT, tot, ct = v.ynCastT === undefined ? -1 : now - v.ynCastT, G = cdef.gifts;
    if (v.moving) v.ynMv = now;
    s.t = now + (v.idle || 0); s.moving = v.ynMv !== undefined && now - v.ynMv >= 0 && now - v.ynMv < 0.09; s.phase = v.walk || 0;
    s.swing = null; s.put = s.open = s.night = s.smoke = s.out = s.fall = undefined;
    if (sw && sw.body && st >= 0) { tot = sw.windup + sw.active + 0.14; if (st < tot) { PSW.step = (v.swingStep || 0) % 3; PSW.k = st / tot; s.swing = PSW; } }
    if (e.act === ACT.UNWRAP) { if (!v.ynUnw) v.ynUnw = now; s.open = clamp01((now - v.ynUnw) / ((G && G.open) || 0.6)); } else v.ynUnw = 0;
    if (e.act === ACT.FLUE) { if (!v.ynFlue) v.ynFlue = now; s.smoke = clamp01((now - v.ynFlue) / 0.34); } else v.ynFlue = 0;
    if (ct >= 0) { if (v.ynCast === 'put') s.put = ct; else if (v.ynCast === 'night') s.night = ct; else if (v.ynCast === 'out') s.out = ct; }
    return YF.pick(s);
  }
  function lift() { return YF ? YF.LIFT : 10; }
  function hidden(e) { return e.act === ACT.GULP; }        // 被盒子吞進去了：只看得到盒子
  function marked(e, ch) { return !!(ch && ch.yulefiend) || !!((e.lx || 0) & (LB.PANIC | LB.EMBER | LB.TANGLE | LB.SLED | LB.TOY | LB.EMPTY)); }

  // 畫在人身上的：魔人角上的燈泡、眼睛；驚惶、彩燈、火、玩具劍（任何角色）
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var I = ch && ch.yulefiend && ch.info && ch.info[dir] ? ch.info[dir][p] : null, x0 = x - (ch.ax || 0), y0 = y - (ch.ay || 0), i, k, lx = e.lx || 0, f = Math.floor(now * 9);
    if (I && e.act !== ACT.FLUE) {
      for (i = 0; I.bulbs && i < I.bulbs.length; i++) { k = I.bulbs[i]; if (!k || (f + i * 2) % 7 > 2) continue; g.fillStyle = A.BULB[i % 4]; g.fillRect(Math.round(x0 + k[0]), Math.round(y0 + k[1]), 1, 1); }
      if (dark > 0.2) for (i = 0; I.eyes && i < 2; i++) { k = I.eyes[i]; if (k) { g.fillStyle = f % 11 ? '#ffd24a' : '#fff2b8'; g.fillRect(Math.round(x0 + k[0]) - 1, Math.round(y0 + k[1]), 3, 1); g.fillRect(Math.round(x0 + k[0]), Math.round(y0 + k[1]) - 1, 1, 3); } }
    }
    if (lx & LB.EMBER) mid(g, img('em' + (f & 3), function () { return A.ember(f & 3); }), x, y + 2);
    if (lx & LB.TANGLE) mid(g, img('li' + (f >> 1 & 3), function () { return A.lights(f >> 1 & 3); }), x, y);
    if (lx & LB.PANIC) mid(g, img('dr' + f % 3, function () { return A.dread(f % 3); }), x - 15, y - 10 - (liftH || 0));
    k = x + 15;
    if (lx & LB.TOY) { mid(g, giftImg(3), k, y - 8 - (liftH || 0)); k += 14; }
    if (lx & LB.EMPTY) mid(g, giftImg(6), k, y - 8 - (liftH || 0));
  }

  // ---------------------------------------------------------------- 地上的東西：煙囪、盒子、咬著人的盒子（和補給品同一層）
  function drawItems(g, cam, now) {
    var N = Net(), l, i, o, f, me = N.me, x, y, I, lit = night && dark > 0.2, k, mine;
    if (!N.joined) return;
    for (i = 0, l = N.yc; i < l.length; i++) {             // 煙囪：[編號, x, y, 主人, 剩幾成]
      o = l[i]; x = Math.round(o[1]); y = Math.round(o[2]);
      if (x < cam.x - 20 || y < cam.y - 24 || x > cam.x + View.w + 20 || y > cam.y + View.h + 30) continue;
      k = born[o[0]] === undefined ? 9 : now - born[o[0]]; f = k < 0.28 ? Math.floor(k / 0.07) : 4;
      I = stackImg(f, o[4] > 0.67 ? 0 : (o[4] > 0.34 ? 1 : 2), lit && night.o === o[3] ? 1 + (Math.floor(now * 6 + o[0]) & 1) : 0);
      g.globalAlpha = 0.35; g.fillStyle = '#0a0810'; g.fillRect(x - 11, y + 21, 24, 4); g.globalAlpha = 1;
      g.drawImage(I, x - 14 + (hurtAt[o[0]] && now - hurtAt[o[0]] < 0.1 ? 1 : 0), y - 14);
      if (f === 4) mid(g, smokeImg(Math.floor(now * 8 + o[0]) & 7, false), x, y - 17);
      mine = o[3] === N.myId; if (mine) tag(g, x, y + 17, mineNo(o[0]));
      if (o[4] < 0.999) bar(g, x, y + 26, o[4]);
    }
    for (i = 0, l = N.yb; i < l.length; i++) {             // 盒子：[編號, x, y]。跟補給品一樣上下浮動
      o = l[i]; x = Math.round(o[1]); y = Math.round(o[2]);
      if (x < cam.x - 34 || y < cam.y - 34 || x > cam.x + View.w + 34 || y > cam.y + View.h + 34) continue;
      if (me && me.yt) for (k = 0; k < me.yt.length; k++) if (me.yt[k][0] === o[0]) trapRing(g, o[1], o[2], me.yt[k][1], now);
      g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 5, y + 6, 11, 2);
      f = Math.floor(now * 7 + o[0] * 3) % 22;
      mid(g, boxImg(f < 8 ? f : 0), x, y + Math.round(Math.sin(now * 3 + o[0]) * 1.2));
    }
    for (i = 0, l = N.yx; i < l.length; i++) {             // 咬著人的盒子：[編號, x, y, 咬了幾秒, 剩幾成]
      o = l[i]; if (!seen(o[1], o[2])) continue;
      k = born['m' + o[0]] === undefined ? o[3] : now - born['m' + o[0]]; f = k < 0.2 ? Math.floor(k / 0.05) : 4 + Math.floor((k - 0.2) / 0.083) % 6;
      mid(g, mawImg(f), o[1] + (hurtAt[o[0]] && now - hurtAt[o[0]] < 0.1 ? 1 : 0), o[2]);
      if (o[4] < 0.999) bar(g, Math.round(o[1]), Math.round(o[2]) + 28, o[4]);
    }
  }
  function bar(g, x, y, k) { g.fillStyle = '#14121c'; g.fillRect(x - 9, y, 19, 4); g.fillStyle = k > 0.4 ? '#e6b34a' : '#e5484d'; g.fillRect(x - 8, y + 1, Math.max(1, Math.round(17 * k)), 2); }
  // 自己的煙囪編號 1 ~ 3（跟選單一樣，照放下的先後）
  function myStacks() { var N = Net(); return (N.yc || []).filter(function (s) { return s[3] === N.myId; }); }
  function mineNo(id) { var l = myStacks(); for (var i = 0; i < l.length; i++) if (l[i][0] === id) return i + 1; return 0; }
  var DIG = { 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'], 3: ['##.', '..#', '.#.', '..#', '##.'] };
  function tag(g, x, y, n) {
    if (!DIG[n]) return;
    mid(g, img('tg' + n, function () { var P = A.Pix(9, 9); P.rect(1, 0, 7, 9, GREEN[1]); P.rect(0, 1, 9, 7, GREEN[1]); P.rows(3, 2, DIG[n], { '#': SNOW[2] }); return P; }), x, y);
  }
  // 自己和隊友的陷阱：看得到抓得到人的範圍（生效前是一節一節亮起來的）
  function trapRing(g, x, y, on, now) {
    var f = on ? Math.floor(now * 5) % 4 : 4 + Math.floor(now * 8) % 4;
    mid(g, img('tr' + f, function () {
      var P = A.Pix(62, 62), i, a; for (i = 0; i < 64; i++) { a = i / 64 * TAU; if (f < 4 ? (i + f) % 4 > 1 : (i >> 3) > (f - 4) * 2 + 1) continue; P.set(31 + Math.cos(a) * 28, 31 + Math.sin(a) * 28, f < 4 ? (i % 8 < 4 ? RED[3] : GREEN[3]) : '#8a8794'); } return P;
    }), x, y);
  }

  // ---------------------------------------------------------------- 蓋在人身上的
  function drawTop(g, cam, now, ents) {
    var i, o, f;
    for (i = 0; i < shots.length; i++) {
      o = shots[i]; if (o.t < 0) continue; f = o.t / o.dur;
      switch (o.k) {
        case 'lash': f = Math.min(A.LASH - 1, Math.floor(f * A.LASH)); mid(g, lashImg(o.q, f, o.side, o.fin, o.r), o.x, o.y); break;
        case 'claw': f = Math.min(A.CLAW - 1, [0, 0.09, 0.18, 0.27, 0.34, 0.56, 0.72, 0.86, 9].findIndex(function (u) { return f < u; }) - 1); f = Math.max(0, f); mid(g, big(o, 'cl' + o.q + ',' + o.len + ',' + f, function () { return A.claw(o.q, o.len, f); }), o.x, o.y); break;
        case 'soot': f = Math.min(A.SOOT - 1, Math.floor(f * A.SOOT)); mid(g, big(o, 'so' + f + ',' + o.r, function () { return A.soot(f, o.r); }), o.x, o.y); break;
        case 'smoke': mid(g, smokeImg(Math.floor(o.t * 14) & 7, true), o.x, o.y - 17); break;
        case 'ruin': f = Math.min(A.RUIN - 1, Math.floor(f * A.RUIN)); mid(g, ruinImg(f), o.x, o.y); break;
        case 'jack': f = f < 0.08 ? 0 : (f < 0.16 ? 1 : (f < 0.3 ? 2 : (f > 0.85 ? 5 : 3 + (Math.floor(o.t * 9) & 1)))); g.drawImage(jackImg(f), Math.round(o.x) - 18, Math.round(o.y) - 36); break;
        case 'blast': f = Math.min(A.BLAST - 1, Math.floor(f * A.BLAST)); mid(g, big(o, 'bl' + f + ',' + o.r, function () { return A.blast(f, o.r); }), o.x, o.y); break;
        case 'spit': f = f < 0.5 ? 10 + Math.min(2, Math.floor(f * 6)) : 13 + Math.min(2, Math.floor((f - 0.5) * 6)); mid(g, mawImg(f), o.x, o.y); break;
        case 'chime': f = Math.min(4, Math.floor(f * 5)); mid(g, chimeImg(f), o.x, o.y); break;
      }
    }
    for (i = 0; i < pops.length; i++) {                    // 打開的是什麼：頭上一個小圖，外面一圈光芒一格一格轉
      o = pops[i]; f = Math.floor(o.t * 10) % 3;
      if (o.id) { var e = entIn(ents, o.id); if (e) { o.x = e.x; o.y = e.y; } }
      mid(g, img('hl' + (o.bad ? 'b' : 'g') + f, function () { return halo(o.bad, f); }), o.x, o.y - 40); mid(g, giftImg(o.i), o.x, o.y - 40);
    }
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.fillStyle = o.c; f = o.t < o.dur * 0.5 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y), f, f); }
  }
  function halo(bad, f) { var P = A.Pix(27, 27), i, a, r; P.dot(13, 13, 9, bad ? '#3d0a10' : '#12352a'); for (i = 0; i < 12; i++) { a = (i + f / 3) / 12 * TAU; for (r = 10; r < (i & 1 ? 12 : 13); r++) P.set(13 + Math.cos(a) * r, 13 + Math.sin(a) * r, bad ? RED[3] : GOLD[2]); } return P; }
  function lashImg(q, f, sd, fin, r) { return img('la' + q + ',' + f + ',' + sd + (fin ? 'f' : '') + r, function () { return A.lash(q, f, sd, fin, r); }); }
  function sootImg(f, r) { return img('so' + f + ',' + r, function () { return A.soot(f, r); }); }
  function ruinImg(f) { return img('ru' + f, function () { return A.ruin(f); }); }
  function jackImg(f) { return img('jk' + f, function () { return A.jack(f); }); }
  function chimeImg(f) { return img('ch' + f, function () { return A.chime(f); }); }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }

  // ---------------------------------------------------------------- 聖誕驚魂夜：燈一閃一閃地滅掉、黑雪、壞掉的燈串
  // 黑暗 = 一張正中間挖了洞的圖（畫一次存起來）＋洞外面四個長方形，所以一幀只有五次繪圖。敵人的洞就是伺服器給的視野，自己和隊友的洞大、也沒那麼暗
  function holeImg(R, deep) {
    return img('ho' + R + (deep ? 'd' : ''), function () {
      var n = R * 2 + 28, P = A.Pix(n, n), x, y, d, i, c = n / 2, al;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        d = Math.hypot(x + 0.5 - c, y + 0.5 - c); al = d > R + 6 ? 255 : (d > R ? ((x + y) & 1 ? 255 : 205) : (d > R - 7 ? ((x + y) & 1 ? 190 : 120) : (d > R - 18 ? ((x + y) & 1 ? 95 : 60) : (d > R * 0.55 ? 48 : 26))));
        i = (y * n + x) * 4; P.d[i] = 6; P.d[i + 1] = 5; P.d[i + 2] = 11; P.d[i + 3] = al;
      }
      return P;
    });
  }
  function drawNight(g, cam, now, me) {
    if (!(dark > 0.01)) return;
    var deep = night ? night.deep : false, R = deep ? night.sight : 190, H = holeImg(R, deep), n = H.width, cx = Math.round(me ? me.x : cam.x + View.w / 2), cy = Math.round(me ? me.y : cam.y + View.h / 2), x0 = Math.round(cam.x) - 1, y0 = Math.round(cam.y) - 1, w = View.w + 3, h = View.h + 3, l = cx - (n >> 1), t = cy - (n >> 1), i, f, a = dark * (deep ? 0.97 : 0.62), gy;
    g.globalAlpha = a; g.fillStyle = '#06050b';
    var T = Math.max(y0, Math.min(y0 + h, t)), B = Math.max(y0, Math.min(y0 + h, t + n));
    if (T > y0) g.fillRect(x0, y0, w, T - y0); if (B < y0 + h) g.fillRect(x0, B, w, y0 + h - B);
    if (l > x0 && B > T) g.fillRect(x0, T, l - x0, B - T); if (l + n < x0 + w && B > T) g.fillRect(l + n, T, x0 + w - l - n, B - T);
    g.drawImage(H, l, t);
    // 黑雪：大片的煤灰，邊上有一點灰白才看得見
    g.globalAlpha = Math.min(1, dark * 1.4);
    snow(g, x0, y0, COAL[0], 0); snow(g, x0, y0, COAL[2], 1);
    for (i = 0; i < EDGE.length; i++) snow(g, x0, y0, EDGE[i], 2);
    // 畫面最上面一條壞掉的燈串
    gy = Math.floor(now * 3) % 4; g.globalAlpha = Math.min(1, dark * 1.2); g.drawImage(garland(gy), x0 + 1, y0 + 1); g.globalAlpha = 1;
  }
  var EDGE = [RED[3], COAL[4], COAL[3]];
  // 同一種顏色的一起畫（換顏色比畫一格還貴）。how：0 大片的、1 一格的、2 大片邊上的那一點
  function snow(g, x0, y0, c, how) {
    g.fillStyle = c;
    for (var i = 0, f; i < flakes.length; i++) {
      f = flakes[i]; if (f.on > dark || (how === 1) !== (f.s === 1) || (how === 2 && f.c !== c)) continue;
      if (how === 2) g.fillRect(x0 + (f.x | 0) + f.s - 1, y0 + (f.y | 0), 1, 1); else g.fillRect(x0 + (f.x | 0), y0 + (f.y | 0), f.s, f.s);
    }
  }
  function garland(f) {
    return img('ga' + f + ',' + View.w, function () {
      var w = View.w + 2, P = A.Pix(w, 20), x, y, n = 0, u; for (x = 0; x < w; x++) { u = (x % 58) / 58; y = 1 + Math.sin(u * Math.PI) * 9; P.set(x, y, GREEN[1]); P.set(x, y + 1, GREEN[0]); if (x % 12 === 6) { var on = hash(n, f) > 0.62 && n % 5 !== 3; P.rect(x - 1, Math.round(y) + 2, 3, 2, on ? A.BULB[n % 4] : COAL[2]); P.set(x, y + 4, on ? A.BULB[n % 4] : COAL[1]); if (on) P.set(x, y + 2, '#ffffff'); n++; } } return P;
    });
  }
  var FLICK = [[0.09, 0.75], [0.16, 0.15], [0.27, 0.95], [0.33, 0.35], [0.45, 1], [0.5, 0.6]];      // 關燈：接觸不良地閃幾下
  function updateNight(dt, t, me) {
    var N = Net(), l = N.joined ? N.yn : [], yd = N.me && N.me.yd, i, f, o;
    if (l && l.length) {
      o = null; for (i = 0; i < l.length; i++) if (l[i][0] === N.myId) o = l[i]; o = o || l[0];
      if (!night) { night = { o: o[0], t0: t, deep: false, sight: 110 }; flick = 0; flakes.length = 0; }
      night.o = o[0]; night.deep = !!yd && !!me && me.alive; if (yd) night.sight = Math.round(yd[1]); night.on = true;
      flick += dt; f = 1; for (i = 0; i < FLICK.length; i++) if (flick < FLICK[i][0]) { f = FLICK[i][1]; break; }
      dark = f;
    } else if (night) {                                    // 燈回來：反過來閃
      if (night.on) { night.on = false; flick = 0; }
      flick += dt; f = 0; for (i = 0; i < FLICK.length; i++) if (flick < FLICK[i][0]) { f = 1 - FLICK[i][1] * 0.8; break; }
      dark = f; if (flick > 0.55) { night = null; dark = 0; flakes.length = 0; }
    } else dark = 0;
    if (!night) return;
    var max = PA.Touch && PA.Touch.active ? 42 : 72;
    while (flakes.length < max) flakes.push({ x: Math.random() * View.w, y: Math.random() * View.h, v: rnd(26, 60), w: rnd(0, 6), s: Math.random() < 0.55 ? 2 : (Math.random() < 0.3 ? 3 : 1), on: Math.random() * 0.8, c: EDGE[Math.random() < 0.12 ? 0 : (Math.random() < 0.5 ? 1 : 2)] });
    for (i = 0; i < flakes.length; i++) { f = flakes[i]; f.y += f.v * dt; f.x += Math.sin(t * 1.4 + f.w) * 14 * dt - 6 * dt; if (f.y > View.h + 3) { f.y = -3; f.x = Math.random() * View.w; } if (f.x < -3) f.x += View.w + 5; else if (f.x > View.w + 3) f.x -= View.w + 5; }
  }

  function update(dt, t, me) {
    var i, b; spent = 0;
    for (i = 0; i < bits.length; i++) { b = bits[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; b.vx *= Math.exp(-2.6 * dt); }
    keep(bits, dt); keep(pops, dt);
    for (i = shots.length - 1; i >= 0; i--) { b = shots[i]; if (b.t < 0 && b.t + dt >= 0 && b.go) b.go(); b.t += dt; if (b.t >= b.dur) shots.splice(i, 1); }
    updateNight(dt, t, me); updateMenu(me);
  }
  function keep(list, dt) { for (var i = list.length - 1; i >= 0; i--) { list[i].t += dt; if (list[i].t >= list[i].dur) list.splice(i, 1); } }

  // ---------------------------------------------------------------- 每一幀跟著人的小東西
  function ambient(e, v, t, cdef) {
    var lx = e.lx || 0;
    if ((lx & LB.EMBER) && t - (v.ynE || 0) > 0.09) { v.ynE = t; bit(e.x + rnd(-7, 7), e.y + rnd(-4, 6), rnd(-8, 8), rnd(-34, -16), rnd(0.3, 0.55), Math.random() < 0.5 ? '#ff7a3c' : GOLD[2], 1, 0); }
    if ((lx & LB.SLED) && v.moving && t - (v.ynS || 0) > 0.035) { v.ynS = t; bit(e.x + rnd(-6, 6), e.y + 9, rnd(-22, 22), rnd(-20, 2), rnd(0.25, 0.45), SNOW[(Math.random() * 3) | 0], Math.random() < 0.5 ? 2 : 1, 60); }
    if ((lx & LB.TANGLE) && t - (v.ynT || 0) > 0.12) { v.ynT = t; bit(e.x + rnd(-11, 11), e.y + rnd(-8, 9), rnd(-30, 30), rnd(-40, 0), 0.22, A.BULB[(Math.random() * 4) | 0], 1, 90); }
    if (!isFiend(cdef)) return;
    warmUp();
    if (e.act === ACT.FLUE) { if (t - (v.ynF || 0) > 0.02) { v.ynF = t; bit(e.x + rnd(-10, 10), e.y + rnd(-10, 12), rnd(-14, 14), rnd(-50, -18), rnd(0.3, 0.6), COAL[1 + ((Math.random() * 3) | 0)], 2, -30); } }
    else if (e.act === ACT.UNWRAP) { if (t - (v.ynP || 0) > 0.05) { v.ynP = t; bit(e.x + Math.cos(e.aim) * 12 + rnd(-5, 5), e.y + Math.sin(e.aim) * 12 + rnd(-5, 5), rnd(-34, 34), rnd(-44, -8), rnd(0.25, 0.5), Math.random() < 0.5 ? RED[3] : GREEN[3], Math.random() < 0.5 ? 2 : 1, 130); } }
    else if (t - (v.ynD || 0) > 0.7 + (v.idle || 0)) { v.ynD = t; bit(e.x - Math.cos(e.aim) * 10 + rnd(-5, 5), e.y - Math.sin(e.aim) * 10 + rnd(-5, 5), rnd(-6, 6), rnd(4, 16), 0.6, Math.random() < 0.5 ? COAL[1] : RED[1], 1, 16); }      // 麻袋漏出來的煤渣
  }

  // ---------------------------------------------------------------- 樺樹枝
  function swing(e, v, r) {
    var fin = (v.swingStep || 0) % 3 === 2;
    RS.add('claw', { x: e.x, y: e.y - 2, r: r, a: e.aim, half: fin ? 1.2 : 0.95, th: 2, gap: 6, m: 'soot', at: fin ? 0.18 : 0.15, t: fin ? 0.5 : 0.4 });
    shot('lash', e.x, e.y - 2, fin ? 0.24 : 0.2, { q: q24(e.aim), side: (v.swingStep & 1) ? -1 : 1, fin: fin, r: Math.round(r) });
  }
  function onHit(kind, x, y, dir, dmg, fin, mine, toMe) {
    var S = Audio(), F = FX();
    if (kind === 'birch') { spray(x, y, fin ? 9 : 5, 90, ['#8a6a4c', '#c9bd9c', '#5e3b28', RED[3]], dir, 0.8); if (S) S.play('birchhit', x, y, fin ? 1 : 0, mine ? 0.9 : 0.5); if (fin && mine) F.shake(3, 0.16); return; }
    if (kind === 'claw') { spray(x, y, 10, 110, [RED[3], RED[2], COAL[1]], dir, 0.9); if (S) S.play('clawgrab', x, y, undefined, mine || toMe ? 1 : 0.6); F.strike(1, x, y, dir, mine, { onMe: toMe, col: RED[3] }); RS.add('cone', { x: x, y: y, r: 26, a: dir, half: 0.6, m: 'soot', at: 0.14, t: 0.9 }); if (toMe) F.shake(5, 0.26); return; }
    if (kind === 'bite') { spray(x, y, 9, 90, A.MEAT); if (S) S.play('mawbite', x, y, undefined, mine || toMe ? 1 : 0.6); F.strike(1, x, y, dir, mine, { onMe: toMe, col: RED[3] }); RS.add('burst', { x: x, y: y, r: 20, n: 9, m: 'blood', at: 0.14, t: 0.9 }); if (toMe) F.shake(4, 0.18); return; }
    if (kind === 'coal') { spray(x, y, 7, 80, ['#ff7a3c', COAL[2], GOLD[2]], dir, 1.4); if (dmg > 10) { F.strike(1, x, y, dir, mine, { onMe: toMe, col: '#ff7a3c' }); RS.add('pool', { x: x, y: y, r: 13, m: 'ember', at: 0.2, t: 1 }); } if (toMe && S) S.play('hit', x, y, dmg, 0.5); return; }
    spray(x, y, 10, 130, [RED[3], GREEN[3], GOLD[2], SNOW[2]], dir, 1); F.strike(3, x, y, dir, mine, { onMe: toMe, col: GOLD[2] }); RS.add('cone', { x: x, y: y, r: 32, a: dir, half: 0.7, m: 'soot', at: 0.14, t: 1 }); if (toMe) F.shake(6, 0.3);                 // 整人玩具
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, nameOf, charOfId, HUD }
  function setCast(v, k, t) { v.ynCast = k; v.ynCastT = t; }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id);
    if (ph !== 1) return true;
    if (ck.kind === 'chimney') { setCast(v, 'put', t); if (me) ctx.HUD.toast(ck.name, KIND_COL.chimney); }
    if (ck.kind === 'yulenight') setCast(v, 'night', t);
    return true;
  }
  var NOFLUE = ['', '鑽煙囪還在冷卻', '那座煙囪已經不在了', '現在鑽不了'];
  function onEvent(e, t, ctx) {
    var S = Audio(), F = FX(), q = ctx.quiet, me = ctx.me, H = ctx.HUD, id, v, p, i, g, x, y;
    switch (e[0]) {
      case 'ybl':                                          // 鈴鐺：聽得出方向，越近越響
        if (!q && S) S.play('bell', e[2], e[3], e[4], e[1] === me ? 0.3 : 1.15, hearOf(ctx.charOfId(e[1])));
        if (!q && (p = ctx.entOf(e[1])) && e[4]) shot('chime', p.x, p.y + 2, 0.3, {});
        return;
      case 'ygs':
        id = e[1]; p = ctx.entOf(id); v = ctx.V(id);
        if (e[2] === 1) { v.ynUnw = t; if (p && !q && S) S.play('unwrap', p.x, p.y, undefined, id === me ? 0.9 : 0.6); }
        else if (e[2] === 0) { v.ynUnw = 0; if (id === me) H.toast('拆到一半被打斷，禮物還在', '#aab4c4'); }
        else if (e[2] === 2) { H.toast('得到一個禮物（' + e[3] + '）：X 打開，R 放在地上', '#ff9a8a'); if (S) S.play('giftget'); if (p && !q) spray(p.x, p.y - 6, 8, 70, [RED[3], GREEN[3], GOLD[2]]); }
        else if (e[2] === 3) { H.toast('沒有禮物：擊殺就能得到一個', '#aab4c4'); if (S) S.play('dry'); }
        else if (e[2] === 4) H.toast('禮物滿了（最多 ' + e[3] + ' 個）', '#aab4c4');
        return;
      case 'ygf':                                          // 打開了：是什麼、好的還是壞的
        id = e[1]; i = e[2] - 1; g = C.gifts[i]; x = e[3]; y = e[4]; if (!g) return;
        if (!q) {
          pops.push({ i: i, bad: !!g.bad, x: x, y: y, id: id, t: 0, dur: 1.1 }); if (pops.length > 8) pops.shift();
          spray(x, y - 4, 14, 110, [RED[3], RED[2], GREEN[3], SNOW[1]]); RS.add('burst', { x: x, y: y + 2, r: 20, n: 11, m: g.bad ? 'soot' : 'paper', at: 0.24, t: 1 });
          if (S) S.play(g.bad ? 'giftbad' : 'giftgood', x, y, undefined, id === me ? 1 : 0.7);
          if (g.id === 'cocoa') { for (var c = 0; c < 8; c++) bit(x + rnd(-8, 8), y + rnd(-6, 8), rnd(-5, 5), rnd(-34, -16), rnd(0.5, 0.8), c & 1 ? '#8fe0a8' : SNOW[2], 2, 0); }
          else if (g.id === 'coal') { spray(x, y, 14, 120, ['#ff7a3c', GOLD[2], COAL[1], COAL[2]]); if (S) S.play('explode', x, y, undefined, 0.3); }
          else if (g.id === 'lights') { if (S) S.play('zapwrap', x, y, undefined, id === me ? 1 : 0.7); }
          else if (g.id === 'prank') { var br = radius(ctx, 'prank'); RS.mark('scorch', { x: x, y: y, r: br * 0.35, m: 'soot', t: 7 }); RS.mark('crack', { x: x, y: y, r: br * 0.45, n: 7, m: 'ember', t: 6 }); RS.add('pool', { x: x, y: y, r: br * 0.6, m: 'soot', at: 0.4, t: 1.2 }); RS.add('burst', { x: x, y: y, r: br * 0.95, n: 14, m: 'soot', at: 0.4, t: 1.1 }); shot('blast', x, y, 0.5, { r: br }); shot('jack', x, y - 2, 0.9, {}); if (S) { S.play('jack', x, y); S.play('explode', x, y, undefined, 0.8); } if (id === me) F.shake(7, 0.34); else if (seen(x, y)) F.shake(3, 0.24); }
        }
        if (id === me) H.toast((g.bad ? '壞孩子禮物：' : '好孩子禮物：') + g.name + '　' + noteOf(ctx, g), g.bad ? '#ff8a8a' : '#a8e6b8');
        return;
      case 'yts': p = ctx.entOf(e[1]); if (p && !q) { spray(p.x + Math.cos(p.aim) * 16, p.y + Math.sin(p.aim) * 16, 10, 110, [BONE[2], BONE[1], GOLD[2]]); if (S) S.play('birchhit', p.x, p.y, 1, e[1] === me ? 0.9 : 0.5); } if (e[1] === me) H.toast('玩具劍斷了：這一下傷害加倍', '#ffe9a0'); return;
      case 'ybx': setCast(ctx.V(e[1]), 'put', t); if (!q) { spray(e[2], e[3] + 4, 5, 40, ['#5a5e70', '#7d8496']); if (S) S.play('boxput', e[2], e[3], undefined, e[1] === me ? 0.8 : 0.5); } return;
      case 'ych':
        setCast(ctx.V(e[1]), 'put', t); born[e[2]] = t;
        if (!q) { RS.add('pool', { x: e[3], y: e[4] + 12, r: 18, m: 'soot', at: 0.25, t: 1 }); spray(e[3], e[4] + 18, 12, 80, [COAL[3], '#7d8496', A.BRICK[2]]); if (S) S.play('stackup', e[3], e[4], undefined, e[1] === me ? 0.9 : 0.6); if (e[1] === me) F.shake(2, 0.2); }
        return;
      case 'ycx': delete born[e[1]]; if (!q) { RS.add('pool', { x: e[2], y: e[3] + 6, r: 20, m: 'soot', at: 0.4, t: 1.2 }); RS.mark('scorch', { x: e[2], y: e[3] + 8, r: 13, m: 'soot', t: 6 }); shot('ruin', e[2], e[3] + 4, 0.5, {}); if (S) S.play('stackdown', e[2], e[3], undefined, e[4] === 1 ? 0.9 : 0.5); } return;
      case 'yp': hurtAt[e[2]] = t; if (!q) { if (e[1] === 1) { spray(e[3], e[4], 6, 80, [A.BRICK[2], A.BRICK[3], '#c9bd9c']); if (S) S.play('brickhit', e[3], e[4], undefined, 0.7); } else { spray(e[3], e[4], 6, 80, [RED[3], BONE[2], GREEN[3]]); if (S) S.play('melee', e[3], e[4], 0, 0.6); } } return;
      case 'ymw':
        id = e[2]; x = e[3]; y = e[4]; p = ctx.nameOf(id);
        if (e[1] === 1) { born['m' + e[5]] = t; if (id === me) H.toast('被禮物盒吞進去了！等隊友把盒子打開', '#ff6b70'); else if (trapMine(e[5])) H.toast('驚喜禮物吞下了 ' + p, KIND_COL.maw); if (!q) { spray(x, y, 16, 120, [RED[3], GREEN[3], SNOW[2]]); if (S) S.play('mawopen', x, y, undefined, id === me ? 1 : 0.85); if (id === me) F.shake(8, 0.4); } return; }
        if (e[1] === 2) return;                            // 咬下去的血和聲音在 hit 事件
        delete born['m' + e[5]]; delete hurtAt[e[5]];
        if (!q) { RS.add('burst', { x: x, y: y, r: 26, n: 12, m: 'blood', at: 0.4, t: 1.1 }); RS.add('pool', { x: x, y: y, r: 16, m: 'soot', at: 0.45, t: 1.2 }); shot('spit', x, y, 0.55, {}); spray(x, y, 14, 130, A.MEAT); spray(x, y, 10, 120, [RED[3], GREEN[3]]); if (S) S.play('mawspit', x, y, undefined, id === me ? 1 : 0.8); if (e[1] === 5) spray(x, y, 14, 150, BONE); }
        if (id === me && e[1] === 4) H.toast('被救出來了', '#a8e6b8');
        return;
      case 'yfr': if (!q) { shot('smoke', e[1], e[2], 0.45, {}); if (S) S.play('fluehum', e[1], e[2], undefined, 0.7); } return;
      case 'yfl':
        id = e[1]; v = ctx.V(id); x = e[3]; y = e[4];
        if (e[2] === 1) { v.ynFlue = t; if (!q) RS.add('pool', { x: x, y: y, r: 16, m: 'soot', at: 0.35, t: 1.1 }); if (!q && S) S.play('fluein', x, y, undefined, id === me ? 0.9 : 0.7); return; }
        setCast(v, 'out', t);
        if (!q) { var sr = auxRadius(ctx.charOfId(id)); RS.add('burst', { x: x, y: y, r: sr * 0.95, n: 15, m: 'soot', at: 0.4, t: 1.2 }); RS.add('pool', { x: x, y: y, r: sr * 0.6, m: 'soot', at: 0.44, t: 1.2 }); RS.mark('scorch', { x: x, y: y + 3, r: 14, m: 'soot', t: 7 }); shot('soot', x, y, 0.5, { r: sr }); spray(x, y, 16, 140, [COAL[1], COAL[2], COAL[3], '#ff7a3c']); if (S) S.play('flueout', x, y, undefined, id === me ? 1 : 0.85); if (id === me) F.shake(5, 0.26); else if (seen(x, y)) F.shake(2.5, 0.2); }
        return;
      case 'yfn': H.toast(NOFLUE[e[2]] || NOFLUE[3], '#aab4c4'); if (S) S.play('dry'); return;
      case 'ynt':
        id = e[2]; x = e[3]; y = e[4];
        if (e[1] === 1) {
          setCast(ctx.V(id), 'night', t); if (!q && ctx.entOf(id)) { RS.add('burst', { x: x, y: y, r: 56, n: 19, m: 'soot', dim: 1, at: 0.4, t: 2.6 }); RS.add('pool', { x: x, y: y, r: 34, m: 'soot', at: 0.45, t: 3 }); RS.mark('scorch', { x: x, y: y + 3, r: 18, m: 'soot', t: 8 }); }
          if (S) S.play('nightfall', x, y, undefined, 0.9, 4000);
          var K = C.skillOfKind(ctx.charOfId(id), 'yulenight');
          if (H.banner && K) H.banner(K.name, K.en || '', ctx.charOfId(id), true, id === me);
          F.shake(id === me ? 5 : 3, 0.4);
        } else if (e[1] === 2 && S) S.play('yulelaugh', x, y, undefined, 1, 4200);      // 長長的笑聲：全場都聽得到，聽得出從哪一邊來的
        return;
      case 'ycl':                                          // 長爪：從煙囪伸到每一個被抓的人
        if (q) return;
        for (i = 0; i + 1 < e[3].length; i += 2) { var dx = e[3][i] - e[1], dy = e[3][i + 1] - e[2]; RS.add('claw', { x: e[1], y: e[2], r: Math.max(20, Math.hypot(dx, dy)), a: Math.atan2(dy, dx), half: 0.5, th: 3, gap: 6, m: 'soot', at: 0.5, t: 1 }); shot('claw', e[1], e[2], 0.62, { q: q24(Math.atan2(dy, dx)), len: Math.max(16, Math.min(80, Math.round(Math.hypot(dx, dy) / 8) * 8)) }); }
        if (S) S.play('clawreach', e[1], e[2]);
        return;
    }
  }
  function hearOf(c) { return c && c.terror ? c.terror.hear : 380; }
  function radius(ctx, k) { var c = C.get('yulefiend'); return Math.round(c.gifts.bad[k].radius); }
  function auxRadius(c) { return Math.round((c && c.aux && c.aux.radius) || 60); }
  function noteOf(ctx, g) { return C.giftNote ? C.giftNote(C.get('yulefiend'), g) : ''; }
  function trapMine(id) { var m = Net().ytl; return !!m && !!m[id]; }

  // ---------------------------------------------------------------- 鑽煙囪的選單：小地圖上標出煙囪，點煙囪、點按鈕或按 1、2、3
  var el = null;
  function $(id) { return document.getElementById(id); }
  function menuInit() {
    if (el || !$('flue-menu')) return el;
    el = { root: $('flue-menu'), map: $('flue-map'), note: $('flue-note'), btn: [$('flue-1'), $('flue-2'), $('flue-3')], x: $('flue-x') };
    el.btn.forEach(function (b, i) { if (b) b.addEventListener('pointerdown', function (ev) { stop(ev); choose(i); }); });
    if (el.x) el.x.addEventListener('pointerdown', function (ev) { stop(ev); closeMenu(); });
    if (el.map) el.map.addEventListener('pointerdown', function (ev) {
      stop(ev); var r = el.map.getBoundingClientRect(), l = myStacks(), M = PA.MAP, best = -1, bd = 34, i, d;
      for (i = 0; i < l.length; i++) { d = Math.hypot(ev.clientX - r.left - l[i][1] / M.PW * r.width, ev.clientY - r.top - l[i][2] / M.PH * r.height); if (d < bd) { bd = d; best = i; } }
      if (best >= 0) choose(best);
    });
    ['mousedown', 'click', 'touchstart', 'contextmenu'].forEach(function (k) { el.root.addEventListener(k, stop, { passive: false }); });
    return el;
  }
  function stop(ev) { ev.stopPropagation(); if (ev.cancelable !== false && ev.preventDefault) ev.preventDefault(); }
  function canMenu(me) { var N = Net(); return N.joined && me && me.alive && N.char && N.char.aux && N.char.aux.kind === 'flue' && me.act !== ACT.GULP && me.act !== ACT.FLUE; }
  // V：叫出選單（再按一次關掉）
  function openMenu(me, HUD) {
    if (menuOn) { closeMenu(); return; }
    if (!menuInit() || !canMenu(me)) return;
    var N = Net(), cd = N.me && N.me.vc;
    if (!myStacks().length) { HUD.toast('還沒有煙囪：按 Q 先放一座', '#aab4c4'); if (Audio()) Audio().play('dry'); return; }
    if (cd > 0.05) { HUD.toast('鑽煙囪冷卻中（' + Math.ceil(cd) + ' 秒）', '#aab4c4'); if (Audio()) Audio().play('dry'); return; }
    menuOn = true; menuSig = ''; el.root.classList.remove('hidden'); updateMenu(me); if (Audio()) Audio().play('fluehum', undefined, undefined, undefined, 0.4);
  }
  function closeMenu() { if (!menuOn) return; menuOn = false; if (el) el.root.classList.add('hidden'); }
  function choose(i) { var s = myStacks()[i]; if (!s || !menuOn) return false; Net().pickFlue(s[0]); closeMenu(); return true; }
  // 數字鍵（0 = 按了 1）：選單開著的時候是選煙囪，不換武器。回傳 true = 用掉了
  function menuKey(i) { if (!menuOn) return false; if (i < 3) choose(i); return true; }
  function mapBase() {
    var M = PA.MAP, key = 'fm' + (M.id || M.name);
    return img(key, function () {
      var w = 176, h = Math.max(20, Math.round(w * M.PH / M.PW)), P = A.Pix(w, h), x, y; for (y = 0; y < h; y++) for (x = 0; x < w; x++) P.set(x, y, M.circleBlocked && M.circleBlocked((x + 0.5) / w * M.PW, (y + 0.5) / h * M.PH, 2) ? '#4a4656' : ((x + y) & 7 ? '#17151c' : '#1c1922')); return P;
    });
  }
  function updateMenu(me) {
    if (!menuOn) return;
    var l = myStacks(), M = PA.MAP, i, s, sig, d, a, N = Net(); if (!canMenu(me) || !l.length) { closeMenu(); return; }
    sig = Math.round(me.x / 6) + ',' + Math.round(me.y / 6) + '|' + l.map(function (q) { return q[0] + ':' + q[4]; }).join() + (Math.floor(PA.Net.stats.snaps / 8) & 1);
    if (sig === menuSig) return; menuSig = sig;
    var B = mapBase(), g;
    if (el.map.width !== B.width || el.map.height !== B.height) { el.map.width = B.width; el.map.height = B.height; }
    g = el.map.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, B.width, B.height); g.drawImage(B, 0, 0);
    for (i = 0; i < l.length; i++) {
      s = l[i]; var x = Math.round(s[1] / M.PW * B.width), y = Math.round(s[2] / M.PH * B.height);
      g.fillStyle = '#ffd24a'; g.fillRect(x - 6, y - 6, 13, 13); tag(g, x, y, i + 1);
    }
    g.fillStyle = (Math.floor(N.stats.snaps / 8) & 1) ? '#ffffff' : '#7ec8ff'; g.fillRect(Math.round(me.x / M.PW * B.width) - 1, Math.round(me.y / M.PH * B.height) - 1, 3, 3);
    for (i = 0; i < 3; i++) {
      s = l[i]; if (!el.btn[i]) continue; el.btn[i].classList.toggle('none', !s);
      if (s) { d = Math.hypot(s[1] - me.x, s[2] - me.y); a = Math.atan2(s[2] - me.y, s[1] - me.x); }
      el.btn[i].querySelector('.go').textContent = s ? (d < 24 ? '腳邊' : ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8] + ' ' + Math.round(d / 16) + ' 格') : '—';
      el.btn[i].querySelector('.hp').textContent = s ? (s[4] < 0.999 ? '剩 ' + Math.round(s[4] * 100) + '%' : '完好') : '';
    }
  }

  // ---------------------------------------------------------------- 倒下：五格逐格播完，最後化成一堆煤灰（一塊一塊變黑、散掉，不是淡出）
  function corpse(g, c, now, ch) {
    if (!ch || !ch.yulefiend) return false;
    g.globalAlpha = 1;
    var age = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, p = YF.pick({ fall: age }), k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k);
    var x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f;
    if (age < 6.4) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.4) / 0.18); if (f > 8) return true;
    g.drawImage(ashImg(ch, dir, p, f), x, y); return true;
  }
  function ashImg(ch, dir, p, f) {
    var n = ch.cell;
    return img('as' + dir + ',' + f, function () {
      var P = A.Pix(n, n), src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), x, y, i, v, th = (f + 1) / 9;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        i = (y * n + x) * 4; if (!src[i + 3]) continue;
        v = hash(x >> 1, (y >> 1) + 60) * 0.5 + hash(x >> 3, (y >> 3) + 90) * 0.5; if (v < th * 1.05 - 0.28) continue;
        if (v < th * 1.05 + 0.1) P.set(x, y, v < th * 1.05 - 0.2 && (x + y) % 3 === 0 ? '#ff7a3c' : COAL[1 + ((x + y) & 1)]); else { P.d[i] = src[i]; P.d[i + 1] = src[i + 1]; P.d[i + 2] = src[i + 2]; P.d[i + 3] = 255; }
      }
      return P;
    });
  }

  function reset() { bits.length = shots.length = pops.length = flakes.length = 0; born = {}; hurtAt = {}; night = null; dark = 0; closeMenu(); }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Yule.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }

  PA.Yule = {
    isMine: isMine, isFiend: isFiend, hidden: hidden, marked: marked, colorOf: function (k) { return KIND_COL[k] || KIND_COL.maw; },
    pose: guard('pose', pose, false, -1), lift: lift,
    over: guard('over', over, true), drawItems: guard('drawItems', drawItems, true), drawTop: guard('drawTop', drawTop, true), drawNight: guard('drawNight', drawNight, true),
    update: guard('update', update), ambient: guard('ambient', ambient), swing: guard('swing', swing), onHit: guard('onHit', onHit),
    onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), corpse: guard('corpse', corpse, false, false), reset: reset, trapRing: trapRing,
    openMenu: guard('openMenu', openMenu), closeMenu: closeMenu, menuKey: guard('menuKey', menuKey, false, false), get menu() { return menuOn; }, get dark() { return dark; }, myStacks: myStacks,
    debug: { calls: calls, errs: errSeen, get made() { return made; }, lists: { bits: bits, shots: shots, pops: pops, flakes: flakes }, store: store }
  };
})();
