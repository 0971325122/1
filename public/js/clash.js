/*
 * PIXEL ARENA - 團隊擊倒賽（V0.41）的畫面（PA.Clash）：背上的隊旗、腳下的圈、名字的記號、上方的比分、分成兩欄的排行榜和結算
 *
 * 只有這個模式（Net.mode.clash）的時候有作用。規則和快照的格式在 server/clash.js 開頭：Net.hs = [紅, 冰藍, 延長中, 目標分數]，名單的 team。
 *   紅隊 = ▲、三角旗、整圈；冰藍隊 = ◆、燕尾旗、四段的圈——形狀都不一樣，不靠顏色也分得出來。
 *   render.js   draw()：drawGround()；drawPlayer()：under()、over()；drawOverlay()：label()
 *   game.js     每一幀 → update()；resetWorld → reset()
 *   hud.js      PA.HUD.sides() 拿到這裡或 PA.Heist；board()、end() → tables()；擊倒訊息的顏色 → color()
 *
 * 沒有自己的事件：得分、延長、快到目標都從比分的變化看出來。每一格圖第一次用到才算、存成小畫布；每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, C = PA.CHARACTERS, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  var COL = ['#ff6a5e', '#7fd4ff'], RING = ['#e8483f', '#8fdcff'], DARK = ['#6e141c', '#1f5877'], LIGHT = ['#ffb0a0', '#c4ecff'], SIGN = ['▲', '◆'], INK = '#14121c';
  var store = {}, errSeen = {}, calls = {}, el = null, last = {}, bump = [0, 0], was = null, told = null, warned = [0, 0], live = [], warm = 0;

  function Net() { return PA.Net; }
  function on() { var n = Net(); return !!(n && n.joined && n.mode && (n.mode.clash || n.mode.ctf)); }      // V0.69：奪旗也用這裡的比分、圈、名字和表
  function ctf() { var n = Net(); return !!(n && n.mode && n.mode.ctf); }
  function teamDef(t) { return Net().mode.teams[t]; }
  function teamOf(id) { var r = Net().roster[id]; return r && r.team === 1 ? 1 : 0; }
  function known(id) { var r = Net().roster[id]; return !!r && r.team !== undefined; }

  // ------------------------------------------------------------------ 像素圖
  function img(key, w, h, cx, cy, draw) {
    var c = store[key], g, im, d; if (c) return c;
    c = document.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d'); im = g.createImageData(w, h); d = im.data;
    draw(function (x, y, col) {
      x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return;
      var n = parseInt(col.slice(1), 16), i = (y * w + x) * 4; d[i] = n >> 16; d[i + 1] = n >> 8 & 255; d[i + 2] = n & 255; d[i + 3] = 255;
    });
    g.putImageData(im, 0, 0); c.px = cx; c.py = cy;
    return (store[key] = c);
  }
  function put(g, I, x, y) { g.drawImage(I, Math.round(x) - I.px, Math.round(y) - I.py); }

  /*
   * 隊旗：插在背上、往身後飄。a = 旗子飄的方向、big = 大的角色圖用大一號、f = 飄動的第幾格（0 ~ 3）、t = 隊伍。
   * 紅隊的三角旗越後面越窄，冰藍隊的燕尾旗一樣寬、尾端剪一個缺口。
   */
  function flag(t, dir, big, f) {
    return img('f' + [t, dir, big, f], 39, 39, 19, 19, function (set) {
      var a = dir * Math.PI / 4, ux = Math.cos(a), uy = Math.sin(a), L = big ? 13 : 10, W = big ? 4.2 : 3.3, s, v, half, sway, cells = {}, k, q;
      function at(s, v) { return [19 + ux * s - uy * v, 19 + uy * s + ux * v]; }
      for (s = 0; s <= L; s += 0.4) {
        sway = Math.sin(s * 0.62 - f * Math.PI / 2) * Math.min(1, s / 4) * 1.5; half = t ? W * 0.8 : W * (1 - s / (L + 0.8));
        for (v = -half; v <= half; v += 0.4) {
          if (t && s > L - 3.6 && Math.abs(v) < (s - (L - 3.6)) * 0.62) continue;      // 燕尾的缺口
          q = at(s, v + sway); k = Math.round(q[0]) + ',' + Math.round(q[1]);
          cells[k] = Math.cos(s * 0.62 - f * Math.PI / 2) > 0.45 ? LIGHT[t] : (Math.cos(s * 0.62 - f * Math.PI / 2) < -0.6 ? DARK[t] : RING[t]);
        }
      }
      for (k in cells) { q = k.split(','); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) { if (!cells[(+q[0] + o[0]) + ',' + (+q[1] + o[1])]) set(+q[0] + o[0], +q[1] + o[1], INK); }); }
      for (k in cells) { q = k.split(','); set(+q[0], +q[1], cells[k]); }
      q = at(-0.6, 0); set(q[0], q[1], '#f2d9a0');       // 旗桿的頂端（從正上方看就是一個點）
    });
  }
  // 腳下的圈：紅隊一整圈、冰藍隊四段；自己的多一圈亮的。倒在地上、被抓住的時候旗子看不到，圈還在
  function ring(t, r, me) {
    return img('r' + [t, r, me], r * 2 + 5, r * 2 + 5, r + 2, r + 2, function (set) {
      var c = r + 2, i, n = r * 8, a;
      for (i = 0; i < n; i++) {
        if (t && (i / n * 4 + 0.32) % 1 > 0.64) continue;
        a = i / n * Math.PI * 2; set(c + Math.cos(a) * (r + 1), c + Math.sin(a) * (r + 1), me ? '#fff6cf' : DARK[t]); set(c + Math.cos(a) * r, c + Math.sin(a) * r, RING[t]);
      }
    });
  }
  // 比分旁邊的旗子圖示
  function mark(t) {
    return img('m' + t, 15, 13, 0, 0, function (set) {
      var x, y, h; for (y = 0; y < 13; y++) set(2, y, '#d8c9a0');
      for (x = 3; x < 14; x++) for (y = 1; y < 9; y++) { h = Math.abs(y - 4.5); if (t ? (x > 9 && h < (x - 9) * 0.8) : h > 4 * (1 - (x - 3) / 11)) continue; set(x, y, y < 4 ? LIGHT[t] : RING[t]); }
    });
  }

  // ------------------------------------------------------------------ 每個人身上
  function skip(e) { return !on() || !known(e.id) || C.at(e.ch || 0).summon; }
  function flagAt(g, e, ch, x, y, dir, v, now) {
    var look = C.at(e.ch || 0).look, big = !!ch.tall || (ch.cell || 16) > 40, a = dir * Math.PI / 4, f = Math.floor(now * (v.moving ? 11 : 5) + e.id * 1.7) & 3, back;
    if (ch.stand) { put(g, flag(teamOf(e.id), dir === 6 ? 2 : dir === 2 ? 6 : dir < 2 || dir === 7 ? 4 : 0, 1, f), x + (dir === 2 || dir === 6 ? 6 : dir < 2 || dir === 7 ? -5 : 5), y - 25); return; }
    back = look.knight || (C.mountedOfBits(e.ps || 0) && ch.rider) ? 11 : big ? 5 : look.size > 1 ? 4 : 2;
    put(g, flag(teamOf(e.id), (dir + 4) % 8, big ? 1 : 0, f), x - Math.cos(a) * back, y - Math.sin(a) * back);
  }
  function bare(e) { return ctf() || C.at(e.ch || 0).look.head === 'ruyi'; }      // 奪旗（V0.69）：背上插旗會跟真的旗子搞混，只有扛著旗的人有旗；如意（V0.68，使用者指定）：隊伍顏色只用腳下的圈，身上不插旗
  function under(g, e, v, now, x, y, ch, pose, dir) { if (!skip(e) && !bare(e) && ch.stand && dir === 2) flagAt(g, e, ch, x, y, dir, v, now); }      // 站著的大圖正面朝我們：旗子在身體後面
  function over(g, e, v, now, x, y, ch, pose, dir) { if (!skip(e) && !bare(e) && !(ch.stand && dir === 2)) flagAt(g, e, ch, x, y, dir, v, now); }
  function drawGround(g, cam, now, ents) {
    if (!on()) return;
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i], c = C.at(e.ch || 0), L = c.look; if (!e.alive || !known(e.id) || e.x < cam.x - 30 || e.y < cam.y - 30 || e.x > cam.x + View.w + 30 || e.y > cam.y + View.h + 30) continue;
      put(g, ring(teamOf(e.id), c.summon ? 7 : L.knight ? 17 : L.tall ? (L.size > 1 ? 17 : 13) : L.head === 'regal' ? 13 : L.size > 1 ? 11 : 9, !!e.me), e.x, e.y + (L.tall || L.knight ? 1 : 3));
    }
  }
  function label(e, name) { return !on() || !known(e.id) ? null : { name: SIGN[teamOf(e.id)] + ' ' + name, color: e.me ? '#ffd24a' : COL[teamOf(e.id)] }; }

  // ------------------------------------------------------------------ 上方的比分
  function $(id) { return document.getElementById(id); }
  function set(k, node, v) { if (last[k] !== v) { last[k] = v; node.textContent = v; } }
  function clock(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60; }
  function icon(cv, t) { var g = cv.getContext('2d'); cv.width = 15; cv.height = 13; g.imageSmoothingEnabled = false; g.clearRect(0, 0, 15, 13); g.drawImage(mark(t), 0, 0); }
  function update(dt) {
    var N = Net(), i, my, s, goal, ot, st, left, sig, H = PA.HUD;
    if (!on()) { if (el) { el.box.classList.add('hidden'); el.me.classList.add('hidden'); el.hud.classList.remove('clash'); el = null; last = {}; was = told = null; } return; }
    if (warm < 128) { flag(warm >> 6, warm >> 3 & 7, warm >> 2 & 1, warm & 3); warm++; }      // 旗子一幀先算好一張（一共 128 張），不要等人走進畫面才一次算很多張
    if (!known(N.myId)) return;
    my = teamOf(N.myId); s = N.hs || [0, 0, 0, 0]; goal = s[3] || 1; ot = !!s[2]; st = N.match.state; left = N.match.left;
    if (!el) {
      el = { hud: $('hud'), box: $('hud-clash'), me: $('hud-clash-me'), time: $('hud-clash-time'), note: $('hud-clash-note'), n: [$('hud-clash-0'), $('hud-clash-1')], s: [$('hud-clash-s0'), $('hud-clash-s1')], b: [$('hud-clash-b0'), $('hud-clash-b1')] };
      el.box.classList.remove('hidden'); el.hud.classList.add('clash'); last = {};
      for (i = 0; i < 2; i++) { $('hud-clash-n' + i).textContent = teamDef(i).name; icon($('hud-clash-i' + i), i); }
    }
    if (told !== my) { told = my; if (H) H.toast('你是' + teamDef(my).name + (ctf() ? '　把' + teamDef(1 - my).name + '的旗帶回來' : '　打倒' + teamDef(1 - my).name), COL[my], 'kill'); }
    for (i = 0; i < 2; i++) {
      if (was && st === 1) {
        if (s[i] > was[i]) bump[i] = 0.35; else if (s[i] < was[i]) warned = [0, 0];
        var need = goal - s[i], step = need <= 1 ? 2 : need <= 5 && goal > 10 ? 1 : 0;
        if (!ctf() && s[i] > was[i] && need > 0 && step > warned[i]) { warned[i] = step; if (H) H.toastNext(teamDef(i).name + '再 ' + need + ' 個就贏了', COL[i]); }
      }
      set('s' + i, el.s[i], String(s[i])); if (live[i]) set('l' + i, live[i], String(s[i])); bump[i] = Math.max(0, bump[i] - dt);
      sig = 'team t' + i + (i === my ? ' mine' : '') + (bump[i] > 0 ? ' bump' : ''); if (last['c' + i] !== sig) { last['c' + i] = sig; el.n[i].className = sig; }
      sig = Math.min(100, Math.round(s[i] / goal * 100)) + '%'; if (last['b' + i] !== sig) { last['b' + i] = sig; el.b[i].style.width = sig; }
    }
    if (ot && was && !was[2] && st === 1 && !ctf()) { if (H) H.toast('平手！下一次擊倒決定勝負', '#ffd24a', 'kill'); if (PA.Audio) PA.Audio.play('start'); }
    was = [s[0], s[1], ot];
    set('t', el.time, st === 1 ? (ot ? '延長' : clock(left)) : st === 0 ? '等待中' : '結束');
    set('o', el.note, ot && st === 1 ? (ctf() ? '下一次得分獲勝' : '下一次擊倒獲勝') : '先到 ' + goal);
    sig = ot || (st === 1 && left <= 30); if (last.h !== sig) { last.h = sig; el.time.classList.toggle('hot', sig); }
    sig = st !== 1 || ctf(); if (last.g !== sig) { last.g = sig; el.me.classList.toggle('hidden', sig); }
    var r = N.roster[N.myId]; set('me', el.me, '你　擊倒 ' + r.kills + '　倒下 ' + r.deaths);
  }

  // ------------------------------------------------------------------ 分成兩欄的表（Tab 的排行榜、結算共用）
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  /*
   * rows = [{ id, name, kills, deaths, team, gone, ast }]；o = { my 自己的編號, score: [紅, 冰藍], win: 獲勝的隊伍（-1 = 沒有）, ast: 要不要助攻那一欄 }。
   * 自己那一隊放左邊的話每一局會換邊，反而要重新找，所以紅隊永遠在左邊，和上方的比分一樣。
   */
  function tables(box, rows, o) {
    box.textContent = '';
    for (var t = 0; t < 2; t++) (function (t) {
      var col = h('div', 'ct t' + t + (o.win === t ? ' win' : '')), head = h('div', 'ct-head'), cv = h('canvas'), list = rows.filter(function (r) { return (r.team ? 1 : 0) === t; }), tb = h('table'), tr = h('tr');
      icon(cv, t); head.appendChild(cv); head.appendChild(h('span', 'nm', teamDef(t).name)); if (list.some(function (r) { return r.id === o.my; })) head.appendChild(h('span', 'you', '你'));
      if (o.win === t) head.appendChild(h('span', 'won', '獲勝')); var num = h('b', '', String(o.score[t])); head.appendChild(num); if (o.live) { live[t] = num; delete last['l' + t]; } col.appendChild(head);
      ['玩家'].concat(ctf() ? ['得分'] : [], ['擊殺', '死亡'],o.ast ? ['助攻'] : []).forEach(function (x) { tr.appendChild(h('th', '', x)); }); tb.appendChild(tr);
      list.sort(function (a, b) { return (ctf() ? (b.caps || 0) - (a.caps || 0) : 0) || b.kills - a.kills || a.deaths - b.deaths || a.id - b.id; }).forEach(function (r) {
        var q = h('tr', (r.id === o.my ? 'me' : '') + (r.gone ? ' gone' : '')); q.appendChild(h('td', 'nm', r.name + (r.gone ? '（斷線）' : ''))); if (ctf()) q.appendChild(h('td', '', String(r.caps || 0))); q.appendChild(h('td', '', String(r.kills))); q.appendChild(h('td', '', String(r.deaths))); if (o.ast) q.appendChild(h('td', '', String(r.ast || 0))); tb.appendChild(q);
      });
      col.appendChild(tb); box.appendChild(col);
    })(t);
  }
  function board(box, arr, my, asn, ast) { var s = Net().hs || [0, 0]; tables(box, arr.map(function (p) { return { id: p.id, name: p.name, kills: p.kills, deaths: p.deaths, team: p.team, gone: p.gone, ast: asn[p.id], caps: p.ht }; }), { my: my, score: s, win: -1, ast: ast, live: true }); }
  // 結算（hud.js）：hs = [獲勝的隊伍, 紅, 冰藍, 擊倒最多的人, 擊倒幾個, 倒下幾次, 延長]；rows = 結算表 [[編號, 名字, 擊殺, 死亡, 隊伍], …]
  function result(hs, names, box, rows, my, asn, ast) {
    var mine = teamOf(my), T = Net().mode.teams;
    if (box) tables(box, rows.map(function (r) { return { id: r[0], name: String(r[1]), kills: r[2], deaths: r[3], team: r[4], ast: asn[r[0]], caps: r[5] }; }), { my: my, score: [hs[1], hs[2]], win: hs[0], ast: ast });
    return { win: hs[0] === mine, title: hs[0] < 0 ? '平手' : hs[0] === mine ? '你們贏了！' : T[hs[0]].name + '獲勝', score: T[0].name + ' ' + hs[1] + ' ： ' + hs[2] + ' ' + T[1].name, note: ctf() ? (hs[3] ? '得分最多：' + SIGN[teamIn(rows, hs[3])] + ' ' + (names[hs[3]] || '玩家' + hs[3]) + '　' + hs[4] + ' 分' + (hs[5] ? '，送回旗子 ' + hs[5] + ' 次' : '') : '這一局沒有人得分') : hs[3] ? '擊倒最多：' + SIGN[teamIn(rows, hs[3])] + ' ' + (names[hs[3]] || '玩家' + hs[3]) + '　' + hs[4] + ' 次' : '這一局沒有人被擊倒' };
  }
  function teamIn(rows, id) { for (var i = 0; i < rows.length; i++) if (rows[i][0] === id) return rows[i][4] ? 1 : 0; return 0; }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Clash.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Clash = {
    get on() { return on(); }, teamOf: teamOf, sign: function (t) { return SIGN[t]; }, color: function (t) { return COL[t]; },
    under: guard('under', under, true), over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), label: guard('label', label, false, null),
    update: guard('update', update), board: guard('board', board), result: guard('result', result, false, { win: false, title: '回合結束', score: '', note: '' }),
    reset: function () { bump = [0, 0]; was = null; warned = [0, 0]; },
    debug: { calls: calls, errs: errSeen, store: store, flag: flag }
  };
})();
