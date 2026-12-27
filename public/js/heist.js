/*
 * PIXEL ARENA - 偷禮物模式（V0.22）的畫面（PA.Heist）：頭飾、背上的袋子、地上的禮物、送進煙囪、上方的比分、指路的箭頭
 *
 * 只有 Net.mode.heist 的時候有作用。規則、事件和快照的格式在 server/heist.js 開頭；像素圖在 heistart.js；地圖在 yuletown.js。
 *   net.js      快照的 hs / hg / hk 存成 Net.hs（[紅, 藍, 延長中]）/ Net.hg（地上的禮物）/ Net.hk（{ 玩家: [幾個, 幾個大的] }）；名單多 team、ht
 *   render.js   draw()：drawGround()（腳下的隊伍圈）、drawItems()（禮物）、drawTop()；drawPlayer()：under()、over()；drawOverlay()：label()、overlay()
 *   game.js     hs 開頭的事件 → onEvent()；每一幀 → update()；resetWorld → reset()；結算在 hud.js 的 HUD.end
 *
 * 地上的盒子只照伺服器給的清單畫：清單裡沒有寫哪一個是聖誕魔人放的，這裡也不知道；只有自己和隊友的陷阱另外有 me.yt，才多畫一圈範圍。
 * 每一格圖第一次用到才算、存成小畫布；每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, A = PA.HeistArt, YA = PA.YuleArt, C = PA.CHARACTERS, FL = CFG.FL, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  var COL = ['#ff6a5e', '#7fd4ff'], RING = ['#e8483f', '#8fdcff'], DARK = ['#6e141c', '#1f5877'], SIGN = ['▲', '◆'], HIDE = {};
  var store = {}, errSeen = {}, calls = {}, born = {}, gulps = [], bits = [], pops = [], known = null, lastHud = {}, el = null, bump = [0, 0], clockT = 0;

  function Net() { return PA.Net; }
  function on() { var n = Net(); return !!(n && n.joined && n.mode && n.mode.heist); }
  function teamDef(t) { return Net().mode.teams[t]; }
  function teamOf(id) { var r = Net().roster[id]; return r && r.team === 1 ? 1 : 0; }
  function known2(id) { var r = Net().roster[id]; return !!r && r.team !== undefined; }
  function img(key, make) {
    var c = store[key], P, g, im; if (c) return c;
    P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0);
    c.px = P.cx === undefined ? P.w >> 1 : Math.floor(P.cx); c.py = P.cy === undefined ? P.h >> 1 : Math.floor(P.cy);
    return (store[key] = c);
  }
  function put(g, I, x, y) { g.drawImage(I, Math.round(x) - I.px, Math.round(y) - I.py); }
  function seen(x, y, m) { var f = PA.FX; return f && f.seen ? f.seen(x, y) : true; }

  // ------------------------------------------------------------------ 頭飾與袋子
  // 頭在哪裡（畫面座標）、倍率：大的角色圖照每一格自己記的位置，16×16 的照身體的朝向
  function headAt(e, ch, x, y, dir, pose) {
    var look = C.at(e.ch || 0).look, a = dir * Math.PI / 4, p = null, kf, I;
    if (ch.lazy) { kf = ch.frame(dir, pose); p = kf.head; }
    else if (ch.info) { I = ch.info[dir] && ch.info[dir][pose]; p = I && (I.hat || I.head || I.neck); }
    else if (ch.head) p = ch.head[dir] && ch.head[dir][pose];
    if (p && p[0] !== undefined) return [x - ch.ax + p[0], y - ch.ay + p[1], look.knight ? 1.35 : 1.25];
    var s = (ch.cell || 16) > 40 ? 1.35 : (look.size > 1 ? 1.25 : 1);
    return [x + Math.cos(a) * 0.7 * s, y + Math.sin(a) * 0.7 * s, s];
  }
  function standRow(dir) { return dir === 2 ? 0 : (dir === 6 ? 1 : (dir < 2 || dir === 7 ? 2 : 3)); }
  function sackAt(g, e, ch, x, y, dir, v, now) {
    var q = Net().hk[e.id]; if (!q) return;
    var t = teamOf(e.id), n = q[0], b = q[1], look = C.at(e.ch || 0).look, big = !!ch.tall || (ch.cell || 16) > 40, k = big ? 1.35 : (look.size > 1 ? 1.2 : 1), f = v.moving ? Math.floor(v.walk || 0) & 1 : 0, a = dir * Math.PI / 4, back;
    if (ch.stand) { put(g, img('k' + [dir, 1.9, n, b, t, f], function () { return A.sack(dir === 6 ? 6 : (standRow(dir) === 2 ? 0 : (standRow(dir) === 3 ? 4 : 2)), 1.9, n, b, t, f); }), x + (standRow(dir) === 2 ? -11 : (standRow(dir) === 3 ? 11 : 0)), y - (dir === 2 ? 30 : 24)); return; }
    back = (look.knight || (C.mountedOfBits(e.ps || 0) && ch.rider) ? 13 : (big ? 6 : 3)) + [0, 4.1, 5.6, 7.2][n] * k * 0.72;
    put(g, img('k' + [dir, k, n, b, t, f], function () { return A.sack(dir, k, n, b, t, f); }), x - Math.cos(a) * back, y - Math.sin(a) * back);
  }
  function skip(e) { return !on() || !known2(e.id) || C.at(e.ch || 0).summon; }
  function under(g, e, v, now, x, y, ch, pose, dir) { if (!skip(e) && ch.stand && dir === 2) sackAt(g, e, ch, x, y, dir, v, now); }      // 站著的大圖正面朝我們：袋子在身體後面
  function over(g, e, v, now, x, y, ch, pose, dir) {
    if (skip(e)) return;
    var t = teamOf(e.id), h = headAt(e, ch, x, y, dir, pose), f = v.moving ? Math.floor(v.walk || 0) & 1 : (Math.floor(now * 1.3 + e.id) & 1), I, r;
    if (!(ch.stand && dir === 2)) sackAt(g, e, ch, x, y, dir, v, now);
    if (ch.stand) {
      r = standRow(dir); I = img('S' + t + r, function () { return t ? A.standAntlers(r) : A.standHat(r); });
      g.drawImage(I, h[0] - I.px / 4, h[1] - I.py / 4 + 1, I.width / 4, I.height / 4); return;
    }
    put(g, t ? img('a' + [dir, h[2]], function () { return A.antlers(dir, h[2], 0); }) : img('h' + [dir, h[2], f], function () { return A.hat(dir, h[2], f); }), h[0], h[1]);
  }

  // 腳下的隊伍圈：紅隊是一整圈，冰藍隊是四段——倒在地上、被抓住的時候頭飾看不到，圈還在
  function ringImg(t, r, me) {
    return img('r' + [t, r, me], function () {
      var P = YA.Pix(r * 2 + 5, r * 2 + 5), c = r + 2, i, n = r * 8; P.cx = P.cy = c;
      for (i = 0; i < n; i++) { var a = i / n * Math.PI * 2; if (t && (i / n * 4 + 0.32) % 1 > 0.64) continue; P.set(c + Math.cos(a) * r, c + Math.sin(a) * r, RING[t]); if (me) P.set(c + Math.cos(a) * (r + 1), c + Math.sin(a) * (r + 1), '#fff6cf'); else P.set(c + Math.cos(a) * (r + 1), c + Math.sin(a) * (r + 1), DARK[t]); }
      return P;
    });
  }
  function drawGround(g, cam, now, ents) {
    if (!on()) return;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i], c = C.at(e.ch || 0), L = c.look; if (!e.alive || !known2(e.id) || e.x < cam.x - 30 || e.y < cam.y - 30 || e.x > cam.x + View.w + 30 || e.y > cam.y + View.h + 30) continue;
      put(g, ringImg(teamOf(e.id), c.summon ? 7 : (L.knight ? 17 : (L.tall ? (L.size > 1 ? 17 : 13) : (L.head === 'regal' ? 13 : (L.size > 1 ? 11 : 9)))), !!e.me), e.x, e.y + (L.tall || L.knight ? 1 : 3));
    }
  }

  // ------------------------------------------------------------------ 地上的禮物
  function drawItems(g, cam, now) {
    if (!on()) return;
    var N = Net(), me = N.me, l = N.hg, i, k, o, x, y, f, big;
    for (i = 0; i < l.length; i++) {
      o = l[i]; x = Math.round(o[1]); y = Math.round(o[2]); big = o[3] > 0;
      if (x < cam.x - 34 || y < cam.y - 34 || x > cam.x + View.w + 34 || y > cam.y + View.h + 34) continue;
      if (me && me.yt && PA.Yule && PA.Yule.trapRing) for (k = 0; k < me.yt.length; k++) if (me.yt[k][0] === o[0]) PA.Yule.trapRing(g, o[1], o[2], me.yt[k][1], now);
      g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - (big ? 8 : 5), y + (big ? 9 : 6), big ? 17 : 11, big ? 3 : 2);
      f = Math.floor(now * 7 + o[0] * 3) % 22; f = f < 8 ? f : 0;
      put(g, big ? img('B' + f, function () { return A.bigBox(f); }) : img('b' + f, function () { return YA.box(f); }), x, y + Math.round(Math.sin(now * 3 + o[0]) * 1.2));
      k = now - (born[o[0]] || -9); if (k < 0.4) put(g, img('p' + Math.floor(k * 15), function () { return puff(Math.floor(k * 15)); }), x, y);
    }
  }
  function puff(f) { var P = YA.Pix(41, 41), i, r = 7 + f * 2; for (i = 0; i < 12; i++) { if (f > 3 && i % 3 === f % 3) continue; var a = i / 12 * Math.PI * 2 + 0.26; P.dot(20 + Math.cos(a) * r, 20 + Math.sin(a) * r, f < 3 && i & 1 ? 1 : 0, i & 1 ? '#fff6cf' : '#ffd24a'); } return P; }
  function spray(x, y, n, sp, cols) { for (var i = 0; i < n && bits.length < 160; i++) { var a = Math.random() * 6.283, s = sp * (0.4 + Math.random() * 0.8); bits.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, t: 0.3 + Math.random() * 0.35, c: cols[i % cols.length] }); } }
  function drawTop(g, cam, now) {
    if (!on()) return;
    var i, o, f;
    for (i = 0; i < gulps.length; i++) { o = gulps[i]; f = Math.floor((now - o.t) / 0.07); if (f >= 0 && f < A.GULP) put(g, img('G' + f + (o.big ? 1 : 0), (function (q, b) { return function () { return A.gulp(q, b); }; })(f, o.big)), o.x, o.y); }
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.fillStyle = o.c; g.fillRect(Math.round(o.x), Math.round(o.y), 1, 1); }
    // 正在送禮物：煙囪上面一條進度
    var me = Net().me, s;
    if (me && me.hd !== undefined && PA.MAP.heist) { s = PA.MAP.heist.stacks[teamOf(Net().myId)]; f = Math.max(0, Math.min(1, 1 - me.hd / Net().mode.heist.deposit)); g.fillStyle = '#14121c'; g.fillRect(s.x - 15, s.y - 25, 31, 5); g.fillStyle = '#ffd24a'; g.fillRect(s.x - 14, s.y - 24, Math.round(29 * f), 3); }
  }

  // ------------------------------------------------------------------ 名字、指路
  function label(e, name) { return !on() || !known2(e.id) ? null : { name: SIGN[teamOf(e.id)] + ' ' + name, color: e.me ? '#ffd24a' : COL[teamOf(e.id)] }; }
  // 背著禮物：指向自己的煙囪；手上空著：指向最近的禮物。目標在畫面裡就不畫
  function overlay(og, k, cam, w, h, self) {
    if (!on() || !self || !self.alive || Net().match.state !== 1 || !PA.MAP.heist) return;
    var N = Net(), n = N.me && N.me.hq ? N.me.hq.length : 0, l = N.hg, i, d, best = 1e9, to = null, txt, col, fs = Math.max(11, Math.round(k * 4.4)), H = N.mode.heist;
    // 箭頭繞在自己身邊的一圈，不放在畫面邊緣：邊緣有面板，手機還有按鈕
    function arrow(p, text, color) {
      var sx = (p.x - cam.x) * k, sy = (p.y - cam.y) * k, m = fs * 3.4;
      if (sx > 20 && sy > 20 && sx < w - 20 && sy < h - 20) return;
      var cx = (self.x - cam.x) * k, cy = (self.y - cam.y) * k, a = Math.atan2(sy - cy, sx - cx), ux = Math.cos(a), uy = Math.sin(a), r = fs * 0.62;
      var x = Math.max(m, Math.min(w - m, cx + ux * w * 0.19)), y = Math.max(m, Math.min(h - m, cy + uy * h * 0.22));
      og.beginPath(); og.moveTo(x + ux * r * 1.5, y + uy * r * 1.5); og.lineTo(x - ux * r - uy * r, y - uy * r + ux * r); og.lineTo(x - ux * r * 0.4, y - uy * r * 0.4); og.lineTo(x - ux * r + uy * r, y - uy * r - ux * r); og.closePath();
      og.lineWidth = Math.max(3, fs / 4); og.strokeStyle = '#14121c'; og.stroke(); og.fillStyle = color; og.fill();
      og.font = '700 ' + fs + 'px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; og.textAlign = 'center'; og.strokeText(text, x - ux * fs * 2.1, y - uy * fs * 1.7 + fs * 0.35); og.fillText(text, x - ux * fs * 2.1, y - uy * fs * 1.7 + fs * 0.35);
    }
    if (n) arrow(PA.MAP.heist.stacks[teamOf(N.myId)], '煙囪', COL[teamOf(N.myId)]);
    if (n < H.carry && !(n && n >= H.carry - 1)) {
      for (i = 0; i < l.length; i++) { d = Math.hypot(l[i][1] - self.x, l[i][2] - self.y); if (d < best) { best = d; to = l[i]; } }
      if (to && best > 60) arrow({ x: to[1], y: to[2] }, '禮物', '#ffd24a');
    }
  }

  // ------------------------------------------------------------------ 事件
  function onEvent(e, t, ctx) {
    var S = PA.Audio, HUD = ctx.HUD, me = Net().myId, mine = e[1] === me, q = ctx.quiet, tm, s, p;
    switch (e[0]) {
      case 'hsp': if (!q) { spray(e[2], e[3], 9, 50, ['#ffd24a', '#fff2b8', '#d8404a']); if (S) S.play('giftup', e[2], e[3], e[5], mine ? 1 : 0.4); } if (mine) HUD.toast((e[4] > 1 ? '大禮物' : '小禮物') + '　' + e[4] + ' 分　背袋 ' + e[5] + '／' + Net().mode.heist.carry, '#ffd24a'); return;
      case 'hsf': if (mine) HUD.toast('背袋滿了，先送回自己的煙囪', '#ffb13b'); return;
      case 'hsl':
        if (!q) { spray(e[4], e[5], 14, 90, ['#8f6840', '#ffd24a', '#d8404a']); if (S) S.play('giftdrop', e[4], e[5], undefined, mine ? 1 : 0.6); }
        if (mine && e[3] === 1) HUD.toast('禮物留在原地了', '#ffb13b'); return;
      case 'hsd':
        tm = e[2]; bump[tm] = 0.35; s = PA.MAP.heist ? PA.MAP.heist.stacks[tm] : { x: e[5], y: e[6] };
        if (!q) { gulps.push({ x: s.x, y: s.y, t: t, big: e[3] > 1 }); if (gulps.length > 8) gulps.shift(); if (seen(s.x, s.y)) { spray(s.x, s.y - 4, 12, 70, ['#ffd24a', '#fff2b8', RING[tm]]); PA.FX.number(s.x, s.y - 20, '+' + e[3], COL[tm], 1); } }
        if (S) { if (tm === teamOf(me)) S.play('giftin', s.x, s.y, undefined, mine ? 1 : 0.55); else S.play('giftfoe', s.x, s.y, undefined, 0.5); }
        if (mine) HUD.toast('送進煙囪　+' + e[3] + ' 分', '#8fffb0'); return;
      case 'hso': HUD.toast('平手！延長到下一次得分', '#ffd24a', 'kill'); if (S) S.play('start'); return;
    }
  }

  function update(dt, t) {
    var i, o, N = Net(), l;
    for (i = gulps.length - 1; i >= 0; i--) if (t - gulps[i].t > 0.7) gulps.splice(i, 1);
    for (i = bits.length - 1; i >= 0; i--) { o = bits[i]; o.t -= dt; if (o.t <= 0) { bits.splice(i, 1); continue; } o.x += o.vx * dt; o.y += o.vy * dt; o.vy += 160 * dt; }
    if (!on()) { if (el) { el.box.classList.add('hidden'); el.bag.classList.add('hidden'); el.hud.classList.remove('heist'); el = null; lastHud = {}; } return; }
    l = N.hg; if (known !== l) {                           // 清單換了：新出現的盒子冒一圈金色的光（剛進場、剛看到的不算）
      var ids = {}; for (i = 0; i < l.length; i++) { ids[l[i][0]] = 1; if (known && !HIDE[l[i][0]]) born[l[i][0]] = t; }
      HIDE = ids; for (i in born) if (!ids[i]) delete born[i]; known = l;
    }
    hud(dt);
  }

  // ------------------------------------------------------------------ 上方的比分、背袋
  function $(id) { return document.getElementById(id); }
  function set(k, node, v) { if (lastHud[k] !== v) { lastHud[k] = v; node.textContent = v; return true; } return false; }
  function pic(cv, list, w, h) { var g, i; if (cv.width !== w) { cv.width = w; cv.height = h; } g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, w, h); for (i = 0; i < list.length; i++) g.drawImage(list[i][0], list[i][1], list[i][2]); }
  function markImg(t) { return img('m' + t, function () { return A.mark(t); }); }
  function clock(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60; }
  function hud(dt) {
    var N = Net(), i, sig, my = teamOf(N.myId), q = (N.me && N.me.hq) || [], H = N.mode.heist, st = N.match.state, list = [], x = 0, sum = 0;
    if (!el) {
      el = { hud: $('hud'), box: $('hud-heist'), bag: $('hud-bag'), time: $('hud-heist-time'), note: $('hud-heist-note'), n: [$('hud-heist-0'), $('hud-heist-1')], s: [$('hud-heist-s0'), $('hud-heist-s1')], pips: $('hud-bag-pips'), bn: $('hud-bag-note') };
      el.box.classList.remove('hidden'); el.bag.classList.remove('hidden'); el.hud.classList.add('heist');
      for (i = 0; i < 2; i++) { $('hud-heist-n' + i).textContent = teamDef(i).name; pic($('hud-heist-i' + i), [[markImg(i), 0, 0]], 15, 13); }
      lastHud = {};
    }
    for (i = 0; i < 2; i++) {
      set('s' + i, el.s[i], String(N.hs ? N.hs[i] : 0)); bump[i] = Math.max(0, bump[i] - dt);
      sig = 'team t' + i + (i === my ? ' mine' : '') + (bump[i] > 0 ? ' bump' : ''); if (lastHud['c' + i] !== sig) { lastHud['c' + i] = sig; el.n[i].className = sig; }
    }
    var ot = !!(N.hs && N.hs[2]), left = N.match.left;
    set('t', el.time, st === 1 ? (ot ? '延長' : clock(left)) : (st === 0 ? '等待中' : '結束'));
    set('o', el.note, st === 1 ? (ot ? '下一次得分就結束' : '') : '');
    sig = ot || (st === 1 && left <= 30); if (lastHud.h !== sig) { lastHud.h = sig; el.time.classList.toggle('hot', sig); }
    sig = st !== 1; if (lastHud.g !== sig) { lastHud.g = sig; el.bag.classList.toggle('hidden', sig); }
    sig = q.join() + '|' + (N.me && N.me.hd !== undefined ? 1 : 0);
    if (lastHud.b !== sig) {
      lastHud.b = sig;
      for (i = 0; i < H.carry; i++) { if (i < q.length) { sum += q[i]; list.push(q[i] > 1 ? [img('B0', function () { return A.bigBox(0); }), x, 0] : [img('b0', function () { return YA.box(0); }), x + 3, 5]); } else list.push([img('e', empty), x, 0]); x += 23; }
      pic(el.pips, list, 23 * H.carry, 21);
      set('bn', el.bn, !q.length ? '' : (N.me.hd !== undefined ? '正在送進煙囪…' : sum + ' 分　走慢 ' + Math.round(H.slow * q.length * 100) + '%'));
    }
  }
  function empty() { var P = YA.Pix(21, 21), i; for (i = 0; i < 15; i++) if (i % 4 < 2) { P.set(3 + i, 5, '#5a5670'); P.set(3 + i, 19, '#5a5670'); P.set(3, 5 + i, '#5a5670'); P.set(17, 5 + i, '#5a5670'); } return P; }

  // 結算（hud.js）：hs = [獲勝的隊伍, 紅, 藍, 送最多的人, 幾分, 幾個, 延長]
  function result(hs, names) {
    var my = teamOf(Net().myId), T = Net().mode.teams;
    return { win: hs[0] === my, title: hs[0] < 0 ? '平手' : hs[0] === my ? '你們贏了！' : T[hs[0]].name + '獲勝', score: T[0].name + ' ' + hs[1] + ' ： ' + hs[2] + ' ' + T[1].name, top: hs[3] ? { name: names[hs[3]] || ('玩家' + hs[3]), pts: hs[4], n: hs[5] } : null, ot: !!hs[6] };
  }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Heist.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  function reset() { gulps.length = bits.length = 0; born = {}; HIDE = {}; known = null; bump[0] = bump[1] = 0; }
  PA.Heist = {
    get on() { return on(); }, teamOf: teamOf, sign: function (t) { return SIGN[t]; }, color: function (t) { return COL[t]; }, markImg: markImg,
    under: guard('under', under, true), over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), drawItems: guard('drawItems', drawItems, true), drawTop: guard('drawTop', drawTop, true),
    headAt: headAt,                                       // V0.54：半邊面具也照這個位置戴
    label: guard('label', label, false, null), overlay: guard('overlay', overlay, true), onEvent: guard('onEvent', onEvent), update: guard('update', update), result: result, reset: reset,
    debug: { calls: calls, errs: errSeen, store: store, bits: bits, gulps: gulps }
  };
})();
