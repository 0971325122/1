/*
 * PIXEL ARENA - 奪旗（V0.69）的畫面（PA.Ctf）：旗台、自家區的圈、旗子（插著、掉在地上、扛在頭上）、上方的兩面旗狀態、指路的箭頭、提示和聲音、小地圖
 *
 * 只有這個模式（Net.mode.ctf）的時候有作用。規則、快照 flg、事件 cfp／cfd／cfr／cfc／cfo／cfn 的格式在 server/ctf.js 開頭。
 * 比分、時間、腳下的隊伍圈、名字的記號、兩欄的表和團隊擊倒賽共用（PA.Clash）；這個模式背上不插隊旗，只有扛著旗的人有旗。
 *   render.js   draw()：drawGround()（旗台、地上的旗）、drawTop()（頭上的旗）；drawOverlay()：overlay()（箭頭、倒數）
 *   game.js     事件 → onEvent()；每一幀 → update()；resetWorld → reset()
 *   comms.js    小地圖 → drawMap()；這個模式小地圖一定會出現
 * 紅隊 = 三角旗、冰藍隊 = 燕尾旗，不靠顏色也分得出來。每一格圖第一次用到才算、存成小畫布；每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H }, TAU = Math.PI * 2;
  var COL = ['#ff6a5e', '#7fd4ff'], RING = ['#e8483f', '#6cc6f0'], DARK = ['#6e141c', '#1f5877'], LIGHT = ['#ffb0a0', '#d8f4ff'], INK = '#14121c', FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif';
  var store = {}, errSeen = {}, calls = {}, el = null, last = {}, pops = [], told = -1, spot = null;      // spot：自己在哪裡

  function Net() { return PA.Net; }
  function on() { var n = Net(); return !!(n && n.joined && n.mode && n.mode.ctf); }
  function myTeam() { var n = Net(), r = n.roster[n.myId]; return r && r.team === 1 ? 1 : 0; }
  function nameOf(id) { var r = Net().roster[id]; return r ? String(r.name).replace(/^電腦·/, '') : '有人'; }
  function flags() { return on() && Net().flg || null; }

  // ------------------------------------------------------------------ 像素圖
  function img(key, w, h, cx, cy, draw) {
    var c = store[key], g, im, d; if (c) return c; c = document.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d'); im = g.createImageData(w, h); d = im.data;
    draw(function (x, y, col, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; var n = parseInt(col.slice(1), 16), i = (y * w + x) * 4; d[i] = n >> 16; d[i + 1] = n >> 8 & 255; d[i + 2] = n & 255; d[i + 3] = a === undefined ? 255 : a; });
    g.putImageData(im, 0, 0); c.px = cx; c.py = cy; return (store[key] = c);
  }
  function put(g, I, x, y) { g.drawImage(I, Math.round(x) - I.px, Math.round(y) - I.py); }
  /*
   * 一面旗：旗桿加飄動的布。f = 飄動的第幾格（0 ~ 5）、lie = 斜插在地上（掉下來的）。位置 = 旗桿的底。
   * 布一欄一欄算：每一欄照波浪上下移、明暗跟著波浪的斜率；紅隊越後面越窄，冰藍隊尾端剪一個缺口。
   */
  function flag(t, f, lie) {
    return img('f' + [t, f, lie ? 1 : 0], 30, 34, 8, 31, function (set) {
      var H = lie ? 20 : 25, L = 15, W = 11, s, v, q, k, cells = {}, pole = {}, lean = lie ? 0.5 : 0;
      function at(x, y) { return [8 + x + (-y) * lean, 31 + y * (lie ? 0.86 : 1) + (lie ? x * 0.28 : 0)]; }      // 斜插：整支往右倒
      for (v = 0; v <= H; v += 0.5) { q = at(0, -v); pole[Math.round(q[0]) + ',' + Math.round(q[1])] = v > H - 2 ? '#ffe9a0' : v % 6 < 1 ? '#8a6a44' : '#c9a873'; }
      for (s = 1; s <= L; s += 0.5) {
        var ph = s * 0.55 - f * TAU / 6, sway = Math.sin(ph) * Math.min(1, s / 5) * 1.7, half = t ? W / 2 : W / 2 * (1 - (s - 1) / (L + 1)), sh = Math.cos(ph);
        for (v = -half; v <= half; v += 0.5) {
          if (t && s > L - 5 && Math.abs(v) < (s - (L - 5)) * 0.72) continue;
          q = at(s, -H + 2 + W / 2 + v + sway); cells[Math.round(q[0]) + ',' + Math.round(q[1])] = sh > 0.5 ? LIGHT[t] : sh < -0.55 ? DARK[t] : RING[t];
        }
      }
      [cells, pole].forEach(function (M) { for (k in M) { q = k.split(','); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) { var n = (+q[0] + o[0]) + ',' + (+q[1] + o[1]); if (!cells[n] && !pole[n]) set(+q[0] + o[0], +q[1] + o[1], INK); }); } });
      for (k in cells) { q = k.split(','); set(+q[0], +q[1], cells[k]); } for (k in pole) { q = k.split(','); set(+q[0], +q[1], pole[k]); }
    });
  }
  // 旗台：八角的石座，一圈隊色（紅隊整圈、冰藍隊四段），中間一個插旗的洞
  function stand(t, lit) {
    return img('s' + [t, lit ? 1 : 0], 41, 41, 20, 20, function (set) {
      var x, y, d, a; for (y = -19; y <= 19; y++) for (x = -19; x <= 19; x++) {
        d = Math.max(Math.abs(x), Math.abs(y), (Math.abs(x) + Math.abs(y)) * 0.72); if (d > 18) continue; a = (Math.atan2(y, x) / TAU + 1.125) % 1;
        var c = d > 17 ? INK : d > 15 ? (y < 0 ? '#8b8796' : '#55525f') : d > 14 ? '#3a3844' : ((x + 40) % 8 < 1 || (y + 40) % 8 < 1) ? '#4a4754' : (x - y) & 8 ? '#5f5c6a' : '#656270';
        var r = Math.sqrt(x * x + y * y); if (r > 9 && r <= 12 && (!t || (a * 4) % 1 > 0.18)) c = r > 11 ? DARK[t] : lit ? LIGHT[t] : RING[t]; if (r < 3) c = r < 2 ? INK : '#8b8796'; set(20 + x, 20 + y, c);
      }
    });
  }
  // 自家區：一圈虛線（紅隊短線、冰藍隊點），很淡
  function zone(t, r) { return img('z' + [t, r], r * 2 + 3, r * 2 + 3, r + 1, r + 1, function (set) { var i, n = Math.round(r * TAU), m = t ? 6 : 12; for (i = 0; i < n; i++) if (i % m < (t ? 2 : 7)) { var a = i / n * TAU; set(r + 1 + Math.cos(a) * r, r + 1 + Math.sin(a) * r, RING[t], 120); } }); }
  // 掉在地上的倒數：一圈 20 段，剩幾段畫幾段
  function dial(t, k) { return img('d' + [t, k], 33, 33, 16, 16, function (set) { var i, j, a; for (i = 0; i < 20; i++) for (j = 0; j < 4; j++) { a = (i + 0.15 + j * 0.2) / 20 * TAU - Math.PI / 2; set(16 + Math.cos(a) * 15, 16 + Math.sin(a) * 15, i < k ? LIGHT[t] : '#3a3844'); set(16 + Math.cos(a) * 14, 16 + Math.sin(a) * 14, i < k ? RING[t] : INK); } }); }
  // 小圖示（HUD、小地圖）
  function mark(t) { return img('m' + t, 13, 13, 6, 6, function (set) { var x, y, h; for (y = 0; y < 13; y++) set(1, y, '#e6d4a8'); for (x = 2; x < 13; x++) for (y = 0; y < 9; y++) { h = Math.abs(y - 4); if (t ? (x > 8 && h < (x - 8) * 0.9) : h > 4.4 * (1 - (x - 2) / 11)) continue; set(x, y, y < 3 ? LIGHT[t] : RING[t]); } }); }

  // ------------------------------------------------------------------ 畫在場上
  function inCam(cam, x, y, r) { return x > cam.x - r && y > cam.y - r && x < cam.x + View.w + r && y < cam.y + View.h + r; }
  function drawGround(g, cam, now) {
    var F = flags(), t, q, Z = Net().mode && Net().mode.ctf && Net().mode.ctf.zone; if (!F) return;
    for (t = 0; t < 2; t++) { q = F[t]; if (inCam(cam, q[5], q[6], Z + 4)) { put(g, zone(t, Z), q[5], q[6]); put(g, stand(t, q[0] === 0 || Math.floor(now * 3) & 1), q[5], q[6]); } }
    for (t = 0; t < 2; t++) { q = F[t]; if (q[0] === 1 || !inCam(cam, q[1], q[2], 40)) continue; var f = Math.floor(now * 7 + t * 3) % 6; if (q[0] === 2) { put(g, dial(t, Math.ceil(q[4] / Net().mode.ctf.back * 20)), q[1], q[2]); put(g, flag(t, Math.floor(now * 3) % 6, true), q[1] - 3, q[2] + 3); } else put(g, flag(t, f), q[1], q[2] + 1); }
  }
  // 扛在頭上：畫在所有人上面。看得到那個人就跟著他，看不到（暗掉、坐在車裡）就照旗子的位置
  function drawTop(g, cam, now, ents, lift) {
    var F = flags(), t, i, e, q, x, y, p; if (!F) return; for (i = 0; i < ents.length; i++) if (ents[i].me) spot = ents[i];
    for (t = 0; t < 2; t++) {
      q = F[t]; if (q[0] !== 1) continue; x = q[1]; y = q[2] - 24; for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.id === q[3]) { x = e.x; y = e.y - 23 - (lift ? lift(e) : 0); } }
      if (inCam(cam, x, y, 40)) put(g, flag(t, Math.floor(now * 11) % 6), x, y);
    }
    for (i = pops.length - 1; i >= 0; i--) {                // 得分、送回：一圈一圈往外的方塊
      p = pops[i]; var a = (now - p.t) / 0.7; if (a >= 1 || a < 0) { pops.splice(i, 1); continue; } var f = Math.floor(a * 7), n = 14, r = 8 + f * 7; g.fillStyle = f < 2 ? '#fff6cf' : f < 5 ? LIGHT[p.c] : RING[p.c]; for (var j = 0; j < n; j++) { var b = (j + (f & 1) * 0.5) / n * TAU; g.fillRect(Math.round(p.x + Math.cos(b) * r) - 1, Math.round(p.y + Math.sin(b) * r * 0.8) - 1, f < 4 ? 3 : 2, f < 4 ? 3 : 2); }
    }
  }
  // 地圖有好幾層的（東京）：不在同一層就不指路，只在上方寫他在哪一層
  function floorName(x, y) { var M = PA.MAP, me = spot, k; if (!M || !M.floorOf || !M.tokyo) return ''; k = M.floorOf(x, y); return me && k !== M.floorOf(me.x, me.y) && M.tokyo.floors[k] ? M.tokyo.floors[k].name : ''; }
  function overlay(og, k, cam, w, h, self) {
    var F = flags(), my = myTeam(), t, q; if (!F || !self || !self.alive || Net().match.state !== 1) return; var fs = Math.max(11, Math.round(k * 4.4)), mine = F[1 - my][0] === 1 && F[1 - my][3] === Net().myId;
    function arrow(x, y, text, color, side) {
      if (floorName(x, y)) return; var sx = (x - cam.x) * k, sy = (y - cam.y) * k, m = fs * 3.4; if (sx > 20 && sy > 20 && sx < w - 20 && sy < h - 20) return;
      var cx = (self.x - cam.x) * k, cy = (self.y - cam.y) * k, a = Math.atan2(sy - cy, sx - cx), ux = Math.cos(a), uy = Math.sin(a), r = fs * 0.62, px = Math.max(m, Math.min(w - m, cx + ux * w * (0.19 + side * 0.05))), py = Math.max(m, Math.min(h - m, cy + uy * h * (0.22 + side * 0.07)));
      og.beginPath(); og.moveTo(px + ux * r * 1.5, py + uy * r * 1.5); og.lineTo(px - ux * r - uy * r, py - uy * r + ux * r); og.lineTo(px - ux * r * 0.4, py - uy * r * 0.4); og.lineTo(px - ux * r + uy * r, py - uy * r - ux * r); og.closePath();
      og.lineWidth = Math.max(3, fs / 4); og.strokeStyle = INK; og.stroke(); og.fillStyle = color; og.fill(); og.font = '700 ' + fs + 'px ' + FONT; og.textAlign = 'center'; og.strokeText(text, px - ux * fs * 2.1, py - uy * fs * 1.7 + fs * 0.35); og.fillText(text, px - ux * fs * 2.1, py - uy * fs * 1.7 + fs * 0.35);
    }
    if (mine) arrow(F[my][5], F[my][6], '回家', '#ffd24a', 0); else arrow(F[1 - my][1], F[1 - my][2], F[1 - my][0] === 1 ? '護送' : '奪旗', COL[1 - my], 0);
    if (F[my][0]) arrow(F[my][1], F[my][2], F[my][0] === 1 ? '搶回來' : '撿旗', COL[my], 1);
    for (t = 0; t < 2; t++) { q = F[t]; if (q[0] !== 2 || !inCam(cam, q[1], q[2], 0)) continue; og.font = '700 ' + fs + 'px ' + FONT; og.textAlign = 'center'; og.lineWidth = Math.max(3, fs / 4); og.strokeStyle = INK; og.fillStyle = LIGHT[t]; og.strokeText(String(Math.ceil(q[4])), (q[1] - cam.x) * k, (q[2] + 25 - cam.y) * k); og.fillText(String(Math.ceil(q[4])), (q[1] - cam.x) * k, (q[2] + 25 - cam.y) * k); }
  }

  // ------------------------------------------------------------------ 上方：兩面旗現在怎麼樣
  function $(id) { return document.getElementById(id); }
  function stateOf(q, my, t) {
    if (Net().match.state !== 1) return ['', 0]; var f = floorName(q[1], q[2]), w = f ? '（' + f + '）' : '';
    if (q[0] === 0) return ['在旗台', 0]; if (q[0] === 2) return ['掉在地上 ' + Math.ceil(q[4]) + w, 2]; return [q[3] === Net().myId ? '你扛著' : nameOf(q[3]) + ' 扛著' + w, t === my ? 3 : 1];
  }
  function update() {
    var F = flags(), my, t, s, sig; if (!on()) { if (el) { el.box.classList.add('hidden'); el = null; last = {}; told = -1; } return; }
    if (!el) { el = { box: $('hud-ctf'), c: [$('hud-ctf-0'), $('hud-ctf-1')], s: [$('hud-ctf-s0'), $('hud-ctf-s1')] }; el.box.classList.remove('hidden'); last = {}; for (t = 0; t < 2; t++) { var cv = $('hud-ctf-i' + t), g = cv.getContext('2d'); cv.width = 13; cv.height = 13; g.drawImage(mark(t), 0, 0); } }
    if (!F) return; my = myTeam(); told = my;
    for (t = 0; t < 2; t++) { s = stateOf(F[t], my, t); sig = s[0] + s[1] + my; if (last[t] === sig) continue; last[t] = sig; el.s[t].textContent = (t === my ? '我們的旗　' : '他們的旗　') + s[0]; el.c[t].className = 't' + t + ' st' + s[1] + (t === my ? ' mine' : ''); }
  }
  // 小地圖：旗台（小方框）、旗子；扛著旗的人閃爍、外面一圈
  function drawMap(g, X, Y, s, t) {
    var F = flags(), i, q, M = PA.MAP, here; if (!F) return; here = function (x, y) { return !floorName(x, y); };
    for (i = 0; i < 2; i++) { q = F[i]; if (here(q[5], q[6])) { var x = Math.round(X(q[5])), y = Math.round(Y(q[6])), r = 3 * s; g.fillStyle = INK; g.fillRect(x - r - s, y - r - s, 2 * (r + s), 2 * (r + s)); g.fillStyle = RING[i]; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.fillStyle = INK; g.fillRect(x - r + s, y - r + s, 2 * (r - s), 2 * (r - s)); } }
    for (i = 0; i < 2; i++) { q = F[i]; if (!here(q[1], q[2])) continue; var I = mark(i), z = Math.max(1, Math.round(s * 0.9)), a = Math.round(X(q[1])), b = Math.round(Y(q[2])); if (q[0] && Math.floor(t * 4) & 1) { g.fillStyle = q[0] === 1 ? '#fff6cf' : '#8a879a'; g.fillRect(a - 7 * z, b - 7 * z, 14 * z, z); g.fillRect(a - 7 * z, b + 6 * z, 14 * z, z); g.fillRect(a - 7 * z, b - 7 * z, z, 14 * z); g.fillRect(a + 6 * z, b - 7 * z, z, 14 * z); } g.drawImage(I, a - 6 * z, b - 6 * z, 13 * z, 13 * z); }
    void M;
  }

  // ------------------------------------------------------------------ 事件
  function onEvent(e, t, ctx) {
    var S = PA.Audio, H = ctx.HUD, me = Net().myId, my = myTeam(), mine = e[1] === me, q = ctx.quiet, k = e[2], ours = k === my, nm = nameOf(e[1]);
    function say(text, col, big) { if (H) H.toast(text, col, big ? 'kill' : undefined); } function play(n, a, v) { if (S) S.play(n, undefined, undefined, a, v || 1); }
    switch (e[0]) {
      case 'cfp': if (mine) say('拿到旗了！帶回自己的旗台', '#ffd24a', true); else if (ours) say('我們的旗被 ' + nm + ' 拿走了', COL[1 - my], true); else say(nm + ' 拿到旗了，護送他', COL[my]); play('flagtake', ours ? 0 : 1, mine || ours ? 1 : 0.8); return;
      case 'cfd': if (mine && e[3] === 1) say('旗子留在原地了', '#ffb13b'); else if (ours) say('我們的旗掉在地上，碰到就送回去', COL[my]); else say('旗掉了，快去撿', COL[1 - my]); play('flagdrop', ours ? 1 : 0, 0.9); if (!q) pops.push({ x: e[4], y: e[5], t: t, c: k }); return;
      case 'cfr': if (mine) say('你把旗送回去了', '#ffd24a'); else if (ours) say(e[1] ? nm + ' 把我們的旗送回去了' : '我們的旗自己回去了', COL[my]); else say('他們的旗回到旗台了', '#c9c6d2'); play('flagback', ours ? 1 : 0, 0.9); if (!q) pops.push({ x: e[3], y: e[4], t: t, c: k }); return;
      case 'cfc': say(k === my ? (mine ? '你得分了！　' : nm + ' 得分！　') + e[3] + '／' + Net().mode.ctf.goal : '對方得分　' + e[3] + '／' + Net().mode.ctf.goal, COL[k], true); play('flagcap', k === my ? 1 : 0, 1); if (!q) for (var i = 0; i < 3; i++) pops.push({ x: e[4], y: e[5], t: t + i * 0.16, c: k }); return;
      case 'cfo': say('平手！下一次得分決定勝負', '#ffd24a', true); if (S) S.play('start'); return;
      case 'cfn': say('自己的旗不在旗台，還不能得分：先搶回來', '#ffb13b'); play('dry', undefined, 0.7); return;
    }
  }

  function guard(name, fn, draws) {
    return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Ctf.' + name + ']', err); } } finally { if (draws && g && g.restore) g.restore(); } };
  }
  PA.Ctf = {
    get on() { return on(); }, drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true), overlay: guard('overlay', overlay, true), update: guard('update', update), drawMap: guard('drawMap', drawMap, true), onEvent: guard('onEvent', onEvent),
    reset: function () { pops = []; spot = null; }, debug: { errs: errSeen, calls: calls, flag: flag, stand: stand, mark: mark, pops: function () { return pops.length; } }
  };
})();
