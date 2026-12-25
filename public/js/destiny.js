/*
 * PIXEL ARENA - 角色「福爾圖娜」的畫面（V0.33）：姿勢、金線與銀線、盟約、命運之輪、輪盤標記、道破的鎖、修正、金線救命、擊殺獎勵、腳邊的微光、倒下
 *
 * 伺服器的事件、快照格式寫在 server/fortuna.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖是 public/js/fortuna.js（PA.Fortuna），其他的像素影格是 public/js/fateart.js（PA.FateArt）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Destiny（找「V0.33」）：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → under()、over()；draw()：drawLines()（人的底下）、drawTop()（最上層）；屍體 → corpse()
 *   game.js     cs 事件 → onSkill()；其餘事件 → onEvent()；shot 事件 → onShot()；be 事件 → onEnd()；onHit() → onHit()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *   effects.js  絲線、盟約的子彈 → bullet()
 *
 * 只有她自己看得到的（下一條線是金是銀 → 腳邊的微光、HUD 的小輪盤）全部從 Net.me.fn 來，伺服器只送給本人；別人的瀏覽器裡沒有這個資料。
 * 飛出去的絲線一律畫成金色：打中之前，連外觀都不會透露這一條是金線還是銀線。
 *
 * 效能：每一格第一次用到才算、貼到小畫布上存起來（img()）；線是一段一段的橫條、直條畫出來的，一條三百像素的線大約一百多個小方塊。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, MD = PA.Fortuna, A = PA.FateArt, F = C.fate;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, W = A.W, K = A.K, G = A.G, S = A.S, R = A.R, hash = A.hash, RS = PA.Residue;
  var KINDS = { guide: 1, utter: 1, amend: 1 }, SPIN = 0.8;
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], lit = {};

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isFate(c) { return !!c && !!c.look && c.look.head === 'fortuna'; }
  function q16(a) { return ((Math.round(a / TAU * 16) % 16) + 16) % 16; }
  function img(key, make) {
    var s = store[key], P, c, g, im; if (s) return s;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); made++; return (store[key] = c);
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function wheelImg(r, s, grow, on) { s = ((s % A.STEPS) + A.STEPS) % A.STEPS; return img('wh' + r + ',' + s + ',' + grow + (on ? 'l' : ''), function () { return A.wheel(r, s, grow, on); }); }
  // 場上有她：每隔幾幀先算好一張比較大的，第一次放招的時候就不用當場算
  var warm = null, warmN = 0;
  function warmUp() {
    if (!warm) { warm = []; var i; for (i = 0; i < A.STEPS; i++) warm.push(wheelImg.bind(null, 19, i, A.GROW, true)); for (i = 0; i < A.GROW; i++) warm.push(wheelImg.bind(null, 19, 0, i, false), wheelImg.bind(null, 14, 0, i, false)); for (i = 0; i < A.SAVE; i++) warm.push(img.bind(null, 'sv' + i, A.save.bind(null, i))); }
    if (warm.length && ++warmN % 6 === 0) warm.shift()();
  }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, col, size, gv) { if (bits.length < 150 && seen(x, y)) bits.push({ x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: col, s: size || 1, g: gv || 0 }); }
  function spray(x, y, n, speed, pal, dir, spread, gv) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.22, 0.55), pal[(Math.random() * pal.length) | 0], Math.random() < 0.35 ? 2 : 1, gv === undefined ? 40 : gv); } }
  function shot(k, x, y, dur, o) { if (!seen(x, y, 200)) return null; if (shots.length > 60) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  // 跳出來的金幣：往上拋、翻面、落下
  function toss(x, y, r, vx) { shot('coin', x, y - 10, 0.62, { r: r, vx: vx === undefined ? rnd(-26, 26) : vx, vy: -rnd(78, 100), f0: (Math.random() * 8) | 0 }); }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {};
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1;
    var s = PS, k = v.ftK, t = v.ftT === undefined ? -1 : now - v.ftT;
    if (v.moving) v.ftMv = now;
    s.t = now + (v.idle || 0); s.moving = v.ftMv !== undefined && now - v.ftMv >= 0 && now - v.ftMv < 0.09; s.phase = v.walk || 0;
    s.shot = s.pact = s.cast = s.amend = s.fall = undefined;
    if (t >= 0) { if (k === 'amend') s.amend = t; else if (k === 'cast') s.cast = t; else if (k === 'pact') s.pact = t; else if (k === 'shot') s.shot = t; }
    return MD.pick(s);
  }
  function act(v, k, t) { v.ftK = k; v.ftT = t; }
  function lift() { return MD ? MD.LIFT : 8; }
  function marked(e, ch) { var N = Net(); return (e.me && !!N.ft && N.ft.length > 0) || !!(ch && ch.fortuna) || !!(N.fd && N.fd[e.id]) || !!(N.fb && N.fb[e.id]) || !!(lit[e.id]); }

  // 人的底下：命運之輪（只在用技能時浮現）、腳邊的微光（只有自己的畫面）、命運目標腳下的一圈、修正時每個人腳下倒轉的小輪子
  function under(g, e, v, now, x, y, ch, p, dir) {
    var N = Net(), I = ch && ch.fortuna && ch.info && ch.info[dir] ? ch.info[dir][p] : null, u, f, w, ft;
    if (N.fd && N.fd[e.id]) mid(g, img('tg' + (f = Math.floor(now * 10) % A.TARGET), function () { return A.target(f); }), x, y + 4);
    if (N.fb && N.fb[e.id] & 1) { f = Math.floor(now * 12) % 6; mid(g, img('b1' + f, function () { return A.boost(1, f); }), x, y - 2); }
    if (lit[e.id] && !(ch && ch.fortuna)) { u = now - lit[e.id]; if (u >= 0 && u < SPIN + 0.2) mid(g, wheelImg(14, -Math.floor(u / SPIN * A.STEPS), growOf(u, SPIN + 0.2), true), x, y + 2); }
    if (!I) return;
    w = v.ftWheel;
    if (w) {
      u = now - w.t; if (u < 0 || u > w.dur) v.ftWheel = null;
      else { var a = e.aim + Math.PI, d = w.big ? 11 : 9; mid(g, wheelImg(w.big ? 19 : 14, w.big ? -Math.floor(Math.max(0, u - 0.08) / SPIN * A.STEPS) : Math.floor(u * 14), growOf(u, w.dur), w.big), x + Math.cos(a) * d, y + Math.sin(a) * d); }
    }
    ft = e.me && N.me && N.me.fn && I.feet ? I.feet[N.me.fn[0] === F.SILVER ? 0 : 1] : null;
    if (ft && e.alive) { f = Math.floor(now * 8) % 6; w = N.me.fn[0]; mid(g, img('gl' + w + f, function () { return A.glow(w, f); }), x - ch.ax + ft[0] + Math.cos(e.aim) * 3 - Math.sin(e.aim) * (w === F.SILVER ? 3 : -3), y - ch.ay + ft[1] + Math.sin(e.aim) * 3 + Math.cos(e.aim) * (w === F.SILVER ? 3 : -3)); }      // 往前、往那隻腳的外側移一點，不然整片被披風蓋住
  }
  // 輪子一格一格拼起來、最後再一格一格收掉
  function growOf(u, dur) { return u < 0.16 ? Math.min(A.GROW, Math.floor(u / 0.04)) : (dur - u < 0.14 ? Math.max(0, Math.floor((dur - u) / 0.035)) : A.GROW); }
  // 人的上面：頭上的輪盤標記、傷害加成的小刃
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var N = Net(), f;
    if (N.fb && N.fb[e.id] & 2) { f = Math.floor(now * 12) % 6; mid(g, img('b2' + f, function () { return A.boost(2, f); }), x, y); }
    if (e.me && N.ft && N.ft.length) { f = covenant(); if (f && f[3] <= 3 && f[3] > 0) { var n = Math.min(3, Math.ceil(f[3])); mid(g, img('dg' + n, function () { return digit(n); }), x, y - 34 - (liftH || 0)); } }
    if (N.fd && N.fd[e.id]) { f = Math.floor(now * 12) % A.MARK; mid(g, img('mk' + f, function () { return A.mark(f); }), x, y - 31 - (liftH || 0)); }
  }

  // ---------------------------------------------------------------- 線
  // 一條垂著的線：同一列、同一行連在一起的像素併成一塊；col(i) 給第 i 點的顏色（null = 不畫）
  function string(g, x0, y0, x1, y1, sag, wave, now, col) {
    var d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d)), i, px, py, lx, ly, rx = 0, ry = 0, rw = 0, rh = 0, rc = null, c;
    for (i = 0; i <= n; i++) {
      var t = i / n, b = Math.sin(t * Math.PI);
      px = Math.round(x0 + (x1 - x0) * t); py = Math.round(y0 + (y1 - y0) * t + b * (sag + Math.sin(t * 9 - now * 5) * wave)); c = col(i, t);
      if (i && px === lx && py === ly) continue; lx = px; ly = py;
      if (rc === c && py === ry && rh === 1 && px === rx + rw) { rw++; continue; }
      if (rc === c && px === rx && rw === 1 && py === ry + rh) { rh++; continue; }
      if (rc) { g.fillStyle = rc; g.fillRect(rx, ry, rw, rh); }
      rx = px; ry = py; rw = rh = 1; rc = c;
    }
    if (rc) { g.fillStyle = rc; g.fillRect(rx, ry, rw, rh); }
  }
  var lineOf = {};
  function drawLines(g, cam, now, ents) {
    var N = Net(), l = N.ft || [], i, o, a, b, L, C4, d, on, u, hot;
    if (!N.joined) return;
    for (i = 0; i < l.length; i++) {
      o = l[i]; a = entIn(ents, o[0]); b = entIn(ents, o[1]); if (!a || !b || !a.alive || !b.alive) continue;
      if (o[4] === 2) { ringLine(g, a, o, now); continue; }
      if (!seen(a.x, a.y, 330) && !seen(b.x, b.y, 330)) continue;
      L = lineOf[o[0] + ':' + o[1]] || (lineOf[o[0] + ':' + o[1]] = { t0: now }); L.at = now;
      hot = o[4] === 1 && o[3] <= 3; C4 = A.lineCols(hot && (Math.floor(now * 8) & 1 || o[3] < 1) ? 3 : (hot ? 3 : o[2])); on = o[6]; d = Math.hypot(b.x - a.x, b.y - a.y); u = lit[o[0]] ? now - lit[o[0]] : 9;
      var sag = Math.max(2, 16 - d * 0.05), born = clamp01((now - L.t0) / 0.14), bx = a.x + (b.x - a.x) * born, by = a.y + (b.y - a.y) * born, flow = Math.floor(now * 46), fade = o[4] !== 1 && o[3] <= 2.5, bright = u >= 0 && u < SPIN;
      g.globalAlpha = 0.4; string(g, a.x, a.y + 3, bx, by + 3, sag, 1.2, now, function (n) { return (!on || fade) && (n + flow) % 8 < 4 ? null : K[0]; });      // 地上的影子
      g.globalAlpha = 1; string(g, a.x, a.y - 1, bx, by - 1, sag - 3, 1.6, now, function (n) {
        var m = ((n - flow) % 26 + 26) % 26; if (!on && (n + (flow >> 1)) % 7 < 3) return null; if (fade && (n + flow) % 9 < 3) return null;
        return bright ? (((n + Math.floor(now * 90)) % 14) < 7 ? W[3] : C4[3]) : (m < 3 ? C4[3] : (m < 14 ? C4[2] : C4[1]));
      });
      if (born === 1) { var f = Math.floor(now * 6) & 3, q = hot ? 3 : o[2]; mid(g, img('kn' + q + f, function () { return A.knot(q, f); }), b.x + (a.x < b.x ? -6 : 6), b.y + 1); }
    }
    for (i in lineOf) if (now - lineOf[i].at > 1) delete lineOf[i];
  }
  // 只剩自己一個人的合作房：線繞在自己身上轉
  function ringLine(g, e, o, now) { var C4 = A.lineCols(o[2]), i, a; for (i = 0; i < 44; i++) { a = i / 44 * TAU; if (o[3] <= 2.5 && (i + Math.floor(now * 12)) % 6 < 2) continue; g.fillStyle = (i - Math.floor(now * 26) + 4400) % 11 < 3 ? C4[3] : C4[2]; g.fillRect(Math.round(e.x + Math.cos(a) * 16), Math.round(e.y + 3 + Math.sin(a) * 9 + Math.sin(a * 3 + now * 4)), 1, 1); } }
  // 飛出去的線：一根金針拉著一截線，從她的指尖連過來；盟約是黑白金三股絞在一起
  function bullet(g, b) {
    var pact = WP[b.w].id === 'covenant', L = Math.min(b.dist || 0, pact ? 120 : 260), x0 = b.x - b.ux * L, y0 = b.y - b.uy * L, t = FX().time || 0;
    string(g, x0, y0, b.x, b.y, 0, pact ? 2.2 : 1.4, t * 5, function (n) { return pact ? [W[3], G[2], K[2], G[3]][(n >> 1) & 3] : ((n & 7) < 2 ? G[4] : (n & 1 ? G[2] : G[3])); });
    if (pact) string(g, x0, y0, b.x, b.y, 0, -2.2, t * 5, function (n) { return (n >> 1) & 1 ? G[3] : W[1]; });
    var q = q16(b.ang || 0), f = Math.floor(t * 16) & 1; mid(g, img('nd' + q + f, function () { return A.needle(q, f, 1); }), b.x, b.y);
  }

  // ---------------------------------------------------------------- 蓋在人身上的
  function drawTop(g, cam, now, ents) {
    var i, o, f, e;
    for (i = 0; i < shots.length; i++) {
      o = shots[i]; if (o.t < 0) continue; f = o.t / o.dur; e = o.id ? entIn(ents, o.id) : null; if (e && e.alive) { o.x = e.x; o.y = e.y; }
      switch (o.k) {
        case 'coin': f = (o.f0 + Math.floor(o.t * 20)) % A.COIN; mid(g, img('co' + o.r + f, function () { return A.coin(f, o.r); }), o.x + o.vx * o.t, o.y + o.vy * o.t + 150 * o.t * o.t); break;
        case 'reveal': f = Math.min(A.REVEAL - 1, f < 0.3 ? Math.floor(f / 0.3 * 4) : (f < 0.78 ? 5 : 6 + Math.floor((f - 0.78) / 0.22 * 4))); mid(g, img('rv' + o.n + f, function () { return A.reveal(o.n, f); }), o.x, o.y - 34 - (o.t < 0.12 ? 0 : 3)); break;
        case 'lock': f = Math.min(A.LOCK - 1, f < 0.22 ? Math.floor(f / 0.22 * 3) : (f < 0.36 ? 3 + Math.floor((f - 0.22) / 0.07) : (f < 0.8 ? 5 : 6 + Math.floor((f - 0.8) / 0.2 * 3)))); mid(g, img('lk' + f, function () { return A.lock(f); }), o.x, o.y - 4); break;
        case 'save': f = Math.min(A.SAVE - 1, Math.floor(f * A.SAVE)); mid(g, img('sv' + f, function () { return A.save(f); }), o.x, o.y); break;
        case 'snap': f = Math.min(A.SNAP - 1, Math.floor(f * A.SNAP)); mid(g, img('sn' + o.q + ',' + f + o.n, function () { return A.snap(o.q, f, o.n); }), o.x, o.y); break;
        case 'beam': if (f < 1) { var q = Math.floor(o.t * 200); string(g, o.x0, o.y0, o.x1, o.y1, 0, 0, 0, function (n, t) { return t > o.t / 0.1 || t < (o.t - 0.12) / 0.14 ? null : ((n + 400 - q) % 9 < 5 ? (o.dark ? (n & 1 ? K[2] : W[3]) : (n % 9 < 2 ? W[3] : G[3])) : null); }); } break;
      }
    }
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.fillStyle = o.c; f = o.t < o.dur * 0.5 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y), f, f); }
  }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }

  function update(dt, t) {
    var i, b, k;
    for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; } b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; b.vx *= Math.exp(-2.6 * dt); }
    for (i = shots.length - 1; i >= 0; i--) { b = shots[i]; b.t += dt; if (b.t >= b.dur) shots.splice(i, 1); }
    for (k in lit) if (t - lit[k] > 1.2) delete lit[k];
  }
  function ambient(e, v, t, cdef) {
    var N = Net(), I;
    if (N.fd && N.fd[e.id] && t - (v.ftB || 0) > 0.28) { v.ftB = t; bit(e.x + rnd(-13, 13), e.y + rnd(-4, 10), 0, rnd(-26, -12), rnd(0.35, 0.6), Math.random() < 0.5 ? G[3] : W[3], 1, 0); }
    if (N.fb && N.fb[e.id] && t - (v.ftB2 || 0) > 0.16) { v.ftB2 = t; bit(e.x + rnd(-10, 10), e.y + rnd(-2, 8), 0, rnd(-34, -16), rnd(0.3, 0.5), G[3], 1, 0); }
    if (!isFate(cdef)) return;
    warmUp(); I = v.ftWheel;
    if (I && t - (v.ftB3 || 0) > 0.05) { v.ftB3 = t; var a = Math.random() * TAU, r = I.big ? 22 : 16; bit(e.x - Math.cos(e.aim) * 10 + Math.cos(a) * r, e.y - Math.sin(e.aim) * 10 + Math.sin(a) * r, Math.sin(a) * 50, -Math.cos(a) * 50, 0.35, [G[3], W[3], G[2]][(Math.random() * 3) | 0], 1, 0); }
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function handOf(p, ang) { return { x: p.x + Math.cos(ang) * 14, y: p.y + Math.sin(ang) * 14 }; }
  function onShot(id, w, x, y, ang, t, ctx) {
    var pact = WP[w].id === 'covenant', S0 = Audio(); act(ctx.V(id), pact ? 'pact' : 'shot', t); if (ctx.quiet) return;
    if (S0) S0.play(pact ? 'covenantcast' : 'threadcast', x, y, undefined, id === ctx.me ? 0.9 : 0.6);
    spray(x + Math.cos(ang) * 15, y + Math.sin(ang) * 15, pact ? 8 : 4, 60, [G[3], G[4], W[3]], ang, 0.7, 0);
  }
  // 線飛到盡頭。how：0 牆、1 打到人、2 射程用完、5 碰到隊友、6 結盟、7 彈開
  function onEnd(x, y, how, t, ctx) {
    if (ctx.quiet) return; var S0 = Audio();
    if (how === 5 || how === 6) return;
    if (how === 0 || how === 7) { shot('snap', x, y, 0.3, { q: 0, n: 1 }); spray(x, y, 5, 70, [G[3], G[2], W[3]], undefined, 0); if (S0) S0.play(how === 7 ? 'covenantmiss' : 'wall', x, y, undefined, how === 7 ? 0.7 : 0.3); }
  }
  function onHit(x, y, dir, dmg, crit, mine, toMe) {
    var S0 = Audio(); spray(x, y, 6, 100, [G[3], G[4], W[3]], dir, 0.8); if (S0) S0.play('threadhit', x, y, undefined, mine ? 0.9 : 0.5);
    if (crit) { toss(x, y, 3); if (S0) S0.play('cointoss', x, y, undefined, mine ? 0.8 : 0.4); }
    FX().strike(0, x, y, dir, mine, { onMe: toMe, col: G[3], every: 0.6 }); RS.add('cone', { x: x, y: y, r: 22, a: dir, half: 0.5, m: 'silk', at: 0.06, t: 0.5 });
  }
  function wheelOn(v, t, big) { v.ftWheel = { t: t, dur: big ? 1.1 : 0.75, big: big }; }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio();
    if (ph === 0 && ck.kind === 'amend') { if (me) { H.toast('修正：還沒有連結任何人', '#c9c6d2'); if (S0) S0.play('dry'); } return true; }
    if (ph === 6) { if (me) { H.toast(ck.name + '：準心要指在看得到的敵人附近', '#c9c6d2'); if (S0) S0.play('dry'); } return true; }
    if (ph !== 1) return true;
    act(v, ck.kind === 'amend' ? 'amend' : 'cast', t); wheelOn(v, t, ck.kind === 'amend'); if (me && ck.kind !== 'amend') H.toast(ck.name, ck.color);      // 修正有大字，不用再寫一行
    if (ck.kind === 'amend') { lit[id] = t; if (H.banner && (me || p)) H.banner(ck.name, ck.en || '', ctx.charOfId(id), true, me); }
    else if (!ctx.quiet && p) RS.add('strands', { x: p.x, y: p.y + 2, r: 20, n: 9, m: 'silk', dim: 0.8, at: 0.5, t: 0.9 });
    return true;
  }
  function beam(a, b, dark) { shot('beam', b.x, b.y, 0.28, { x0: a.x, y0: a.y, x1: b.x, y1: b.y, dark: dark }); }
  function lineName(n) { return n === F.SILVER ? '銀線' : '金線'; }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, me = ctx.me, H = ctx.HUD, a = ctx.entOf(e[1]), b = ctx.entOf(e[2]), mine = e[1] === me || e[2] === me, vol = mine ? 1 : 0.5, i, r, n;
    switch (e[0]) {
      case 'tie':
        if (e[2] === me && e[1] !== me) H.toast(ctx.nameOf(e[1]) + ' 用' + lineName(e[3]) + '連結了你', A.lineCols(e[3])[2]);
        else if (e[1] === me) H.toast(e[5] === 2 ? lineName(e[3]) + '繞在自己身上' : lineName(e[3]) + '連結 ' + ctx.nameOf(e[2]) + (e[5] === 1 ? '（重新計時）' : ''), A.lineCols(e[3])[2]);
        if (!q && b) { spray(b.x, b.y, 10, 70, [A.lineCols(e[3])[2], A.lineCols(e[3])[3], W[3]], undefined, 0, -20); X.ring(b.x, b.y, 18, 7, 0.2, A.lineCols(e[3])[2]); if (S0) S0.play('threadtie', b.x, b.y, e[3], vol); } return;
      case 'tix':
        if (mine && e[1] !== e[2]) H.toast(['連結結束了', '離得太遠，線斷了', '連結斷了', '換成連結別人', '連結被淨化了'][e[3]] || '連結斷了', '#c9c6d2');
        if (!q && a && b && e[1] !== e[2]) cutFx(a, b, 1, e[3] === 3 ? 0.3 : vol * 0.7); return;
      case 'cvn':
        if (e[1] === me) H.toast('和 ' + ctx.nameOf(e[2]) + ' 結盟（' + lineName(e[3]) + '）：這段期間互相打不到', G[3]);
        else if (e[2] === me) H.toast(ctx.nameOf(e[1]) + ' 和你結盟：互相打不到，她的加護對你有效', G[3]);
        if (!q && b) { shot('save', b.x, b.y, 0.45, { id: e[2] }); if (a) spray(a.x, a.y, 10, 80, [G[3], W[3], K[2]], undefined, 0, 0); if (S0) S0.play('covenanton', b.x, b.y, undefined, vol); } return;
      case 'cve':
        if (mine) { n = e[1] === me ? e[2] : e[1]; H.toast(e[3] === 1 ? (e[2] === me ? '你剪斷了盟約' : ctx.nameOf(e[2]) + ' 剪斷了盟約') : (e[3] === 0 ? '盟約結束：' + ctx.nameOf(n) + ' 又是敵人了' : '盟約結束'), R[2]); }
        if (!q && a && b) cutFx(a, b, 3, vol); if (S0 && mine) S0.play(e[3] === 1 ? 'snipthread' : 'covenantoff', b ? b.x : undefined, b ? b.y : undefined, undefined, 1); return;
      case 'cvx': H.toast(['盟約沒有連到人', '這個人現在不能結盟', '這裡不能結盟', '已經有盟約了'][e[3]] || '', '#c9c6d2'); if (S0) S0.play('dry'); return;
      case 'fmk':
        if (e[2] === me) H.toast('你成了命運目標：她和被連結的人對你的傷害提高', R[2]);
        if (!q && b) { if (a) beam(handOf(a, Math.atan2(b.y - a.y, b.x - a.x)), b); X.ring(b.x, b.y, 26, 8, 0.24, G[3]); spray(b.x, b.y, 8, 80, [G[3], W[3]], undefined, 0, 0); if (S0) S0.play('fatemark', b.x, b.y, undefined, mine ? 1 : 0.6); } return;
      case 'utr': if (!q && b) { if (a) beam(handOf(a, Math.atan2(b.y - a.y, b.x - a.x)), b, true); shot('lock', b.x, b.y, 0.9, { id: e[2] }); if (S0) S0.play('sealword', b.x, b.y, undefined, mine ? 1 : 0.6); RS.add('strands', { x: b.x, y: b.y + 3, r: 17, n: 9, m: 'silk', dim: 0.8, at: 0.8, t: 1 }); } return;
      case 'utk': H.toast(e[3] < 0 ? '被道破了' : slotName(e[3]) + ' 被道破：封住 ' + Math.round(e[4]) + ' 秒', R[2]); return;
      case 'uts': if (e[3] >= 0) H.toast('道破：封住了對方的 ' + slotName(e[3]), W[2]); return;
      case 'amd': // 修正：所有連著的人腳下一起倒轉
        for (i = 0, n = Net().ft || []; i < n.length; i++) if (n[i][0] === e[1]) { lit[n[i][1]] = t; r = ctx.entOf(n[i][1]); if (n[i][1] === me && e[1] !== me) H.toast('修正：你的技能冷卻全部重置了', G[4]); if (r && !q) { spray(r.x, r.y, 12, 90, [G[3], W[3], G[4]], undefined, 0, -30); RS.add('strands', { x: r.x, y: r.y + 2, r: 21, n: 12, m: 'silk', dim: 0.6, at: SPIN, t: 1.1 }); } }
        lit[e[1]] = t; if (q) return; if (S0) S0.play('rewind', e[2], e[3], undefined, 1); if (seen(e[2], e[3])) X.shake(2.4, 0.3);
        RS.add('strands', { x: e[2], y: e[3] + 2, r: 34, n: 24, m: 'silk', at: 0.9, t: 2.2 }); return;
      case 'fbn':
        n = Net().roster[e[2]]; r = C.fateNote(ctx.charOfId(e[1]), e[3]); if (e[6] && e[6].indexOf(me) >= 0) H.toast('命運的獎勵：' + r, G[3]);
        if (q) return; for (i = 0; i < 9; i++) toss(e[4], e[5], i % 3 ? 3 : 5, rnd(-70, 70)); RS.add('strands', { x: e[4], y: e[5], r: 28, n: 16, m: 'silk', at: 0.3, t: 1.2 }); if (S0) S0.play('fateprize', e[4], e[5], undefined, 0.9);
        for (i = 0; e[6] && i < e[6].length; i++) { r = ctx.entOf(e[6][i]); if (r) shot('reveal', r.x, r.y, 1.1, { id: e[6][i], n: e[3] }); } return;
      case 'fsv':
        if (e[1] === me) H.toast('金線替你擋下了致命傷（60 秒內不會再發動）', G[4]); else if (e[2] === me) H.toast('金線救了 ' + ctx.nameOf(e[1]), G[4]);
        if (q) return; shot('save', e[3], e[4], 0.62, { id: e[1] }); spray(e[3], e[4], 16, 150, [G[4], G[3], W[3]], undefined, 0, 0); X.ring(e[3], e[4], 6, 34, 0.32, G[4]); if (S0) S0.play('goldsave', e[3], e[4], undefined, 1); if (seen(e[3], e[4])) X.shake(4, 0.24); if (e[1] === me) X.hitstop(X.STOP.heavy);
        RS.add('strands', { x: e[3], y: e[4], r: 30, n: 18, m: 'silk', at: 0.5, t: 1.6 }); return;
      case 'ast': H.toast('助攻：' + ctx.nameOf(e[3]) + ' 打倒了 ' + ctx.nameOf(e[2]), G[3]); return;
    }
  }
  function slotName(i) { return ['Q', 'E', 'C', 'V', 'R', 'X', '盟約', '飛行'][i] || '技能'; }
  function cutFx(a, b, n, vol) {
    var x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, d = Math.hypot(b.x - a.x, b.y - a.y), th = Math.atan2(b.y - a.y, b.x - a.x), q = ((Math.round(th / Math.PI * 8) % 8) + 8) % 8, i, u, P = A.lineCols(n);
    shot('snap', x, y, 0.36, { q: q, n: n }); for (i = 0; i < 12; i++) { u = i / 11; bit(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, rnd(-14, 14), rnd(-24, 4), rnd(0.35, 0.7), P[2 + (i & 1)], 1, 50); }
    RS.add('thrust', { x: a.x, y: a.y, r: Math.min(300, d), a: th, th: 3, m: 'silk', dim: 0.6, at: 0.1, t: 0.9 }); if (Audio()) Audio().play('threadcut', x, y, undefined, vol);
  }

  // ---------------------------------------------------------------- 倒下：四格逐格播完，最後一綹一綹散成金絲
  function corpse(g, c, now, ch) {
    if (!ch || !ch.fortuna) return false;
    g.globalAlpha = 1;
    var age = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p = MD.pick({ fall: age }), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f;
    if (age < 6.2) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.2) / 0.14); if (f > 10) return true;
    g.drawImage(goneImg(ch, dir, p, f), x, y); return true;
  }
  function goneImg(ch, dir, p, f) {
    var n = ch.cell;
    return img('go' + dir + ',' + p + ',' + f, function () {
      var P = A.Pix(n, n), src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), x, y, i, v, th = (f + 1) / 11;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) { i = (y * n + x) * 4; if (!src[i + 3]) continue; v = hash((x + (y >> 2)) >> 1, 60 + (y >> 3)) * 0.75 + hash(x, y) * 0.25; if (v < th) continue; if (v < th + 0.1) P.set(x, y - Math.round((th + 0.1 - v) * 40), (x + y) & 1 ? G[3] : G[2]); else { P.d[i] = src[i]; P.d[i + 1] = src[i + 1]; P.d[i + 2] = src[i + 2]; P.d[i + 3] = 255; } }
      return P;
    });
  }
  function reset() { bits.length = shots.length = 0; lit = {}; lineOf = {}; }

  // 和自己在同一個盟約裡的人（沒有 = 0）；畫面上判斷是不是自己人用
  function partner() { var N = Net(), l = N.ft || [], i; for (i = 0; i < l.length; i++) if (l[i][4] === 1) { if (l[i][0] === N.myId) return l[i][1]; if (l[i][1] === N.myId) return l[i][0]; } return 0; }
  function covenant() { var N = Net(), l = N.ft || [], i; for (i = 0; i < l.length; i++) if (l[i][4] === 1 && (l[i][0] === N.myId || l[i][1] === N.myId)) return l[i]; return null; }

  // 給 HUD 的：fn 見 server/fortuna.js 的 me.fn；cov 盟約 [對方, 還剩幾秒, 還要幾秒才能剪, 線, 我是不是她]；
  // ties 我連著的人、tied 連著我的線 [編號, 線, 還剩幾秒, 有沒有作用]；mark 我是命運目標還剩幾秒
  var HO = { ties: [] };
  function hudOf(mm) {
    var N = Net(), l = N.ft || [], i, o; HO.fn = mm.fn || null; HO.fv = mm.fv || null; HO.fg = mm.fg || 0; HO.cov = HO.tied = null; HO.ties.length = 0; HO.mark = (N.fd && N.fd[N.myId]) || 0;
    for (i = 0; i < l.length; i++) {
      o = l[i];
      if (o[4] === 1 && (o[0] === N.myId || o[1] === N.myId)) HO.cov = [o[0] === N.myId ? o[1] : o[0], o[3], o[5], o[2], o[0] === N.myId, o[6]];
      if (o[0] === N.myId && o[4] !== 1) HO.ties.push([o[1], o[2], o[3], o[6]]);
      if (o[1] === N.myId && (!HO.tied || o[3] > HO.tied[2])) HO.tied = [o[0], o[2], o[3], o[6]];
    }
    return HO;
  }
  // HUD 上的小圖：輪盤（s 轉到哪）、獎勵的圖案
  function dialTo(cv, s, line) { var P = A.dial(s, line); if (cv.width !== P.w) { cv.width = P.w; cv.height = P.h; } put(cv, P); }
  function boonTo(cv, n) { var P = A.Pix(13, 13); if (A.BOON[n]) A.glyph(P, 0, 0, A.BOON[n]); put(cv, P); }
  function put(cv, P) { var g = cv.getContext('2d'), im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); }
  // 盟約最後三秒，自己頭上的倒數（雙方各自看到自己頭上的）
  var DIG = [null, ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'], ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'], ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.']];
  function digit(n) { var P = A.Pix(14, 18), x, y; for (y = 0; y < 7; y++) for (x = 0; x < 5; x++) if (DIG[n][y][x] === '#') P.rect(2 + x * 2, 2 + y * 2, 2, 2, y < 3 ? R[3] : R[2]); return P.ink(K[0]); }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Destiny.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Destiny = {
    isMine: isMine, isFate: isFate, marked: marked, lift: lift, partner: partner, covenant: covenant, hudOf: hudOf, dialTo: dialTo, boonTo: boonTo, lineName: lineName, slotName: slotName,
    pose: guard('pose', pose, false, -1), under: guard('under', under, true), over: guard('over', over, true), drawLines: guard('drawLines', drawLines, true), drawTop: guard('drawTop', drawTop, true), bullet: guard('bullet', bullet, true),
    update: guard('update', update), ambient: guard('ambient', ambient), onShot: guard('onShot', onShot), onEnd: guard('onEnd', onEnd), onHit: guard('onHit', onHit), onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), corpse: guard('corpse', corpse, false, false), reset: reset,
    debug: { calls: calls, errs: errSeen, get made() { return made; }, lists: { bits: bits, shots: shots }, store: store, get warm() { return warm ? warm.length : -1; } }
  };
})();
