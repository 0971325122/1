/*
 * PIXEL ARENA V0.42 - 真人說話的介面（PA.Orders）：短按標記、長按輪盤、隊長、回覆、建議
 *
 * 只管「按了什麼 → 送什麼」和自己這一邊的面板；能不能說由伺服器決定（server/orders.js，訊息 'c' 的格式也在那裡），別人說的話怎麼畫在 public/js/comms.js。
 *
 *   短按標記鍵（預設滑鼠中鍵或 Z）   指著誰就標記誰：敵人 = 注意他、隊友 = 照顧他、陷阱 = 小心、地面 = 想去這裡；自由混戰指著敵人 = 先打他，不能標記地面
 *   長按                            HOLD 秒後在手指／滑鼠的位置打開輪盤，滑到選項放開送出、滑回中間放開取消；滾輪（手機點輪盤中間）換頁
 *   回覆鍵（預設 T）                 有夢魘的建議就接受，沒有就對最新的指令回「收到」。手機點那一行字
 *   手機                            「標記」按鈕點一下再點目標；按住按鈕 = 輪盤，手指往外滑選
 *
 * 輪盤開著的時候角色照常移動；普攻停住、準心停在打開的那一刻（不會跟著選項亂轉）——input.js 看 open、frozen。
 * 三個按鍵都能改（設定 → 隊友交流；'Mouse1' = 滑鼠中鍵，其他是鍵盤的 code）。
 *
 * 快照的 cm（PA.Net.cm；格式在 server/orders.js 開頭）：隊長是誰、現在用得出來的戰術、建議、自己下的指令和大家的回覆、對我還有效的指令。
 * 輪盤一格一格打開：小點 → 空框 → 完整（每一格分開畫，不是放大淡入）。
 */
(function () {
  'use strict';
  var PA = window.PA, doc = document, L = PA.LINES, CODE = L.CODE;
  var HOLD = 0.2, TOUCH_HOLD = 0.24, PICK = 15, SLIP = 14, PICK_FOR = 5;      // 按多久算長按；點在離人多近算指著他（世界像素）；手指滑多遠算開始選；手機「點目標」等幾秒
  var KEYS = [['markKey', '標記／輪盤'], ['markKey2', '標記／輪盤（另一個鍵）'], ['replyKey', '回覆（接受建議、收到）']];
  var TAKEN = { KeyW: '移動', KeyA: '移動', KeyS: '移動', KeyD: '移動', ArrowUp: '移動', ArrowDown: '移動', ArrowLeft: '移動', ArrowRight: '移動', ShiftLeft: '衝刺', ShiftRight: '衝刺', KeyQ: '技能', KeyE: '技能', KeyC: '技能', KeyV: '附屬技能', KeyX: '換技能組', KeyR: '裝填、終結技', KeyF: '補給箱', KeyG: '投擲', Space: '飛行', Tab: '排行榜', Escape: '設定', Enter: '台詞', NumpadEnter: '台詞', Mouse0: '攻擊', Mouse2: '舉盾', Backquote: '控制台', KeyP: '參考書' };

  var press = null, wheel = null, out = null, pick = 0, note = null, quiet = 0, askAt = 0, el = {}, last = {}, cv = null, nowT = 0, bind = null, lastPage = {};
  var api = {};

  function Net() { return PA.Net; }
  function T() { return performance.now() / 1000; }
  function team() { var m = Net().mode; return !!(m && (m.coop || m.teams)); }
  function usable() { var N = Net(); return !!(N.joined && N.mode && !N.mode.story && N.match.state === 1 && PA.Input.enabled && !(PA.Console && PA.Console.busy)); }
  function me() { var N = Net(), es = PA.Game.state.ents, i; for (i = 0; i < es.length; i++) if (es[i].id === N.myId) return es[i]; return null; }
  function nameOf(id) { var r = Net().roster[id]; return ((r && r.name) || '隊友').replace(/^電腦·/, ''); }
  function captain() { var c = Net().cm; return c ? c[0] : 0; }
  function leader() { var c = Net().cm; return c && !c[0] && c[5] ? c[5] : 0; }      // 沒有真人隊長的時候替隊伍下指令的指揮（夢魘；cm 第 6 欄，有才有）
  function acting() { var c = Net().cm; return !!c && c[6] === 1; }                    // 第 7 欄：1 = 指揮倒下了，現在是別人暫代；2 = 有真人隊長，第 6 欄那一位在當參謀
  function adviser() { var c = Net().cm; return c && c[0] && c[6] === 2 && c[5] ? c[5] : 0; }
  function mates() { var N = Net(), a = N.roster[N.myId], o = [], k, r; for (k in N.roster) { r = N.roster[k]; if (r.id !== N.myId && !r.npc && !r.gone && !r.mo && !r.alias && (N.mode.coop || (N.mode.teams && a && r.team === a.team))) o.push(r); } return o; }
  function isHuman(r) { return !/^電腦·/.test(r.name || ''); }
  function cls(n, c, on) { if (n && n.classList.contains(c) !== !!on) n.classList.toggle(c, !!on); }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }

  // ------------------------------------------------------------------ 送出去
  function send(d) {
    PA.Net.say(d, function (r) {
      if (!r || r.ok) return; if (r.why === 'quiet') { quiet = T() + (r.left || 3); note = null; } else say(L.DENY[r.why] || '說不出去');
      if (PA.Audio) PA.Audio.play('dry');
    });
  }
  function say(s) { note = { s: s, until: T() + 1.6 }; }
  function phrase(id, who, p) { send([1, CODE[id], who || 0, Math.round(p ? p.x : 0), Math.round(p ? p.y : 0)]); }

  // ------------------------------------------------------------------ 指著什麼
  // 地上會害到人的東西（不是自己人放的）：禮物盒、深淵、霧、火、寒氣、煙囪…
  function trapAt(p) {
    var N = Net(), l = [], i, q; function put(x, y, r, o) { if (o && (o === N.myId || own(o))) return; l.push([x, y, r]); }
    for (i = 0; i < N.yb.length; i++) if (!N.ytl[N.yb[i][0]]) put(N.yb[i][1], N.yb[i][2], 14, 0);
    for (i = 0; i < N.hg.length; i++) put(N.hg[i][1], N.hg[i][2], 14, 0); for (i = 0; i < N.yx.length; i++) put(N.yx[i][1], N.yx[i][2], 16, N.yx[i][3]); for (i = 0; i < N.yc.length; i++) put(N.yc[i][1], N.yc[i][2], 14, N.yc[i][3]);
    for (i = 0; i < N.rg.length; i++) if (!N.rg[i][5]) put(N.rg[i][1], N.rg[i][2], N.rg[i][3] + 8, 0);      // 凝固的血（V0.43）
    for (i = 0; i < N.pits.length; i++) put(N.pits[i].x, N.pits[i].y, N.pits[i].r, N.pits[i].o); for (i = 0; i < N.fogs.length; i++) put(N.fogs[i].x, N.fogs[i].y, N.fogs[i].r, 0); for (i = 0; i < N.zones.length; i++) put(N.zones[i].x, N.zones[i].y, N.zones[i].r, N.zones[i].o); for (i = 0; i < N.frosts.length; i++) put(N.frosts[i].x, N.frosts[i].y, N.frosts[i].r, N.frosts[i].o); for (i = 0; i < N.mists.length; i++) put(N.mists[i].x, N.mists[i].y, N.mists[i].r, N.mists[i].o);
    for (i = 0; i < l.length; i++) { q = l[i]; if (Math.hypot(q[0] - p.x, q[1] - p.y) <= q[2]) return { x: q[0], y: q[1] }; } return null;
  }
  function own(id) { var N = Net(), a = N.roster[N.myId], r = N.roster[id]; return !!r && !r.npc && (N.mode.coop || (N.mode.teams && !!a && r.team === a.team)); }
  // 離那一點最近的人：{ e, mate }
  function whoAt(p, r) {
    var es = PA.Game.state.ents, i, e, d, b = null, bd = 1e9, C = PA.CHARACTERS; for (i = 0; i < es.length; i++) { e = es[i]; if (e.me || !e.alive) continue; d = Math.hypot(e.x - p.x, e.y - p.y) - (((C.at(e.ch || 0).stats.body || 0).r || C.at(e.ch || 0).stats.hitR || 6) - 6); if (d < (r || PICK) && d < bd) { bd = d; b = e; } }
    return b ? { e: b, mate: PA.Touch.mateOf(b) } : null;
  }
  function markAt(p) {
    if (!p) return; var q = whoAt(p, PA.Touch.active ? PICK * 1.7 : PICK), t; if (!team()) { if (!q) { say('自由混戰不能標記地面'); return; } if (q.mate) { say(L.DENY.foe); return; } phrase('gang', q.e.id, q.e); return; }
    if (q) { phrase(q.mate ? 'care' : 'look', q.e.id, q.e); return; }
    t = trapAt(p); if (t) phrase('trap', 0, t); else phrase('going', 0, p);
  }

  // ------------------------------------------------------------------ 輪盤
  function pages() { return !team() ? ['pub'] : captain() === Net().myId ? ['cmd', 'info', 'cap'] : ['info', 'cap']; }
  var TITLE = { cmd: '指令', info: '情報', cap: '隊長', pub: '喊話' };
  function items(pg) {
    var N = Net(), c = N.cm, o, cap = captain();
    if (pg === 'cap') {
      if (cap === N.myId) return [{ s: '不當隊長了', act: [2, 0, 0, 0, 0], mark: 'back' }].concat(mates().filter(isHuman).slice(0, 7).map(function (r) { return { s: '交給 ' + nameOf(r.id), act: [2, 2, r.id, 0, 0], mark: 'care' }; }));
      return cap ? [] : [{ s: '我當隊長', act: [2, 1, 0, 0, 0], mark: 'flag' }];
    }
    o = L.WHEEL[pg === 'info' && N.mode.boss ? 'boss' : pg].map(function (id) { var K = L.KINDS[CODE[id]]; return { s: L.text(CODE[id], 1), id: id, mark: K.mark || '' }; });
    if (pg === 'cmd' && c && c[1]) c[1].forEach(function (t) { o.push({ s: '戰術：' + L.PLAYS[t[0]].name, play: t, mark: 'play' }); });
    return o;
  }
  function open(x, y, touch) {
    var ps = pages(), k = PA.Game.rect(), r = 9.4 * unit().px, i = Math.max(0, ps.indexOf(lastPage.p === 'cmd' ? '' : lastPage.p)); if (captain() === Net().myId) i = 0;      // 隊長一律先開指令頁
    if (touch) { x = k.x + k.w * 0.44; y = k.y + k.h * 0.46; }
    x = Math.max(k.x + r, Math.min(k.x + k.w - r, x)); y = Math.max(k.y + r * 0.74, Math.min(k.y + k.h - r * 0.74, y));
    wheel = { x: x, y: y, sx: press ? press.x : x, sy: press ? press.y : y, vx: 0, vy: 0, ps: ps, i: i, t: T(), sel: -1, touch: !!touch, p: press ? press.p : null, list: items(ps[i]) }; if (PA.Audio) PA.Audio.play('ui');
  }
  function flip(d) { if (!wheel || wheel.ps.length < 2) return; wheel.i = (wheel.i + d + wheel.ps.length) % wheel.ps.length; lastPage.p = wheel.ps[wheel.i]; wheel.list = items(wheel.ps[wheel.i]); wheel.sel = -1; wheel.vx = wheel.vy = 0; wheel.sx = wheel.cx || wheel.sx; wheel.sy = wheel.cy || wheel.sy; wheel.t = T() - 0.05; if (PA.Audio) PA.Audio.play('swap'); }
  function spot(i, n, px) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [Math.cos(a) * px * 6.9, Math.sin(a) * px * 4.7]; }
  // 手指／滑鼠從按下的地方滑到 (x, y)
  function slide(x, y) {
    if (!wheel) return; wheel.cx = x; wheel.cy = y; var dx = x - wheel.sx, dy = y - wheel.sy, d = Math.hypot(dx, dy), n = wheel.list.length, i, s, b = -1, bs = -2, px = unit().px; wheel.vx = dx; wheel.vy = dy; if (d < px * 1.5) { wheel.sel = -1; return; }
    for (i = 0; i < n; i++) { s = spot(i, n, px); var c = (s[0] * dx + s[1] * dy) / Math.hypot(s[0], s[1]) / d; if (c > bs) { bs = c; b = i; } } wheel.sel = bs > 0.35 ? b : -1;
  }
  function choose() {
    var w = wheel, it = w && w.sel >= 0 ? w.list[w.sel] : null, p, q, K; wheel = null; if (!w) return; if (!it) { out = null; return; } out = { w: w, t: T() }; if (it.act) { send(it.act); return; } if (it.play) { send([4, it.play[0], it.play[1] || 0, 0, 0]); return; }
    p = w.p || { x: 0, y: 0 }; K = L.KINDS[CODE[it.id]]; if (!K.aim) { phrase(it.id, 0, p); return; }
    q = whoAt(p, PICK * 3); if (q && !q.mate) { phrase(it.id, q.e.id, q.e); return; }      // 集火他、先打他：打開輪盤時指著的人 → 最近標記過的敵人 → 離準心最近的敵人
    if (last.foe && T() - last.foe.t < L.STAY && seen(last.foe.id)) { phrase(it.id, last.foe.id, last.foe); return; } q = nearestFoe(p); if (q) phrase(it.id, q.id, q); else say(L.DENY.target);
  }
  function seen(id) { var es = PA.Game.state.ents, i; for (i = 0; i < es.length; i++) if (es[i].id === id && es[i].alive) return es[i]; return null; }
  function nearestFoe(p) { var es = PA.Game.state.ents, i, e, d, b = null, bd = 1e9, c = PA.Game.debug().cam, V = PA.View; for (i = 0; i < es.length; i++) { e = es[i]; if (e.me || !e.alive || PA.Touch.mateOf(e) || e.x < c.x || e.y < c.y || e.x > c.x + V.w || e.y > c.y + V.h) continue; d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; b = e; } } return b; }

  // ------------------------------------------------------------------ 按下、放開（input.js、touch.js 叫）
  function down(x, y) { if (!usable() || press) return; press = { t: T(), x: x, y: y, p: copy(PA.Game.toWorld(x, y)) }; }
  function up(x, y) { if (wheel) { if (x !== undefined) slide(x, y); choose(); } else if (press && usable()) markAt(press.p); press = null; }
  function copy(p) { return { x: p.x, y: p.y }; }
  function cancel() { press = null; wheel = null; pick = 0; }
  function isMark(code) { var D = PA.Settings.data; return code === D.markKey || code === D.markKey2; }

  // ------------------------------------------------------------------ 畫輪盤（自己一張畫布，蓋在介面上面）
  function unit() { var r = PA.Game.rect(), px = Math.max(12, Math.min(20, Math.round(r.h / 40))); return { px: px, u: Math.max(1, Math.round(px / 7)) }; }
  function plate(g, x, y, w, h, u, fill, edge, ink) { function r(c, a, b, d, e) { g.fillStyle = c; g.fillRect(Math.round(a), Math.round(b), Math.round(d), Math.round(e)); } r(ink, x + u, y, w - u * 2, h); r(ink, x, y + u, w, h - u * 2); if (edge) { r(edge, x + u * 2, y + u, w - u * 4, h - u * 2); r(edge, x + u, y + u * 2, w - u * 2, h - u * 4); } r(fill, x + u * 2, y + u * 2, w - u * 4, h - u * 4); }
  function draw(t) {
    var w = wheel || (out && t - out.t < 0.15 ? out.w : null); if (!cv) { cv = doc.getElementById('wheel'); if (!cv) return; }
    if (!w) { if (!cv.classList.contains('hidden')) cv.classList.add('hidden'); out = null; return; }
    var U = unit(), dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(U.px * dpr), u = Math.max(1, Math.round(U.u * dpr)), W = Math.round(px * 25), H = Math.round(px * 14), g, i, s, it, age = t - w.t, n = w.list.length, fin = !wheel, CM = PA.Comms;
    cls(cv, 'hidden', false); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = W / dpr + 'px'; cv.style.height = H / dpr + 'px'; } cv.style.left = Math.round(w.x - W / dpr / 2) + 'px'; cv.style.top = Math.round(w.y - H / dpr / 2) + 'px';
    g = cv.getContext('2d'); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; var cx = W / 2, cy = H / 2, col, tw, ww, hh = Math.round(px * 1.9), font = '700 ' + px + 'px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    for (i = 0; i < n; i++) {
      s = spot(i, n, px); it = w.list[i]; col = CM.colorOf(it.mark || 'mate')[0]; if (fin && i !== w.sel) continue;
      if (age < 0.04) { g.fillStyle = '#14121c'; g.fillRect(cx + s[0] * 0.45 - 2 * u, cy + s[1] * 0.45 - 2 * u, 4 * u, 4 * u); g.fillStyle = col; g.fillRect(cx + s[0] * 0.45 - u, cy + s[1] * 0.45 - u, 2 * u, 2 * u); continue; }
      g.font = font; tw = g.measureText(it.s).width; ww = Math.round(tw + px * 1.3 + (it.mark ? 11 * u : 0)); var x = Math.max(0, Math.min(W - ww, Math.round(cx + s[0] - ww / 2))), y = Math.round(cy + s[1] - hh / 2), on = i === w.sel;
      if (age < 0.08) { x = Math.round(cx + s[0] * 0.75 - ww / 2); y = Math.round(cy + s[1] * 0.75 - hh / 2); g.fillStyle = col; g.fillRect(x + u * 2, y, ww * 0.3, u); g.fillRect(x + ww * 0.7, y + hh - u, ww * 0.3 - u * 2, u); g.fillRect(x, y + u * 2, u, hh * 0.4); g.fillRect(x + ww - u, y + hh * 0.5, u, hh * 0.4); continue; }
      if (on) plate(g, x - u * 2, y - u * 2, ww + u * 4, hh + u * 4, u, fin && Math.floor((t - out.t) / 0.05) % 2 ? '#fffdf2' : col, '#fffdf2', '#14121c'); else plate(g, x, y, ww, hh, u, 'rgba(24,22,34,0.94)', col, '#14121c');
      if (it.mark) CM.stamp(g, it.mark, ['loop', 0], x + px * 0.65 + 4.5 * u, y + hh / 2, u);
      g.fillStyle = on ? '#14121c' : '#f4f1e2'; g.fillText(it.s, x + (it.mark ? 11 * u : 0) + (ww - (it.mark ? 11 * u : 0)) / 2, y + hh / 2 + u * 0.4);
    }
    if (fin || age < 0.04) return;
    // 中間：現在是哪一頁、怎麼換頁、這道指令只對誰
    var pg = w.ps[w.i], one = pg === 'cmd' && last.mate && T() - last.mate.t < L.STAY ? '只對 ' + nameOf(last.mate.id) : '', cap = pg === 'cap' ? (captain() ? '隊長：' + nameOf(captain()) : '還沒有隊長') : '', sub = one || cap || (w.ps.length > 1 ? (w.touch ? '點這裡換頁' : '滾輪換頁') : '滑過去放開'), a = px * 6.2, b = px * 2.9; plate(g, cx - a / 2, cy - b / 2, a, b, u, w.sel < 0 ? '#3a3350' : 'rgba(24,22,34,0.9)', w.sel < 0 ? '#f2c037' : '#5a5668', '#14121c');
    g.font = font; g.fillStyle = '#f2c037'; g.fillText(TITLE[pg] + (w.ps.length > 1 ? ' ' + (w.i + 1) + '/' + w.ps.length : ''), cx, cy - px * 0.55); g.font = font.replace(px + 'px', Math.round(px * 0.72) + 'px'); g.fillStyle = one ? '#ff9be0' : '#c9c4d6'; g.fillText(sub, cx, cy + px * 0.62);
  }

  // ------------------------------------------------------------------ 面板：自己的指令和大家的回覆、要不要按 T、被停住的提示
  function label(o) { var K = L.KINDS[o[1]], s = o[4] ? '戰術：' + L.PLAYS[o[4]].name : K ? L.text(o[1], 1) : ''; if (o[2] && (K.aim === 'foe' || o[4])) s += '（' + foeName(o[2]) + '）'; return s; }
  function foeName(id) { var r = Net().roster[id]; return r ? (r.npc ? PA.CHARACTERS.at(r.ch).name : nameOf(id)) : '他'; }
  var MARKS = ['…', '✓', '', '✕', '倒下'];
  function panel(t) {
    var N = Net(), c = usable() || (N.joined && N.match.state === 1) ? N.cm : null, own = c ? c[3] : [], i, j, r, key = JSON.stringify(own); if (last.own === key) return; last.own = key; var box = el.orders; cls(box, 'hidden', !own.length); while (box.firstChild) box.removeChild(box.firstChild);
    for (i = 0; i < own.length; i++) {
      r = doc.createElement('div'); r.className = 'row'; var b = doc.createElement('b'); b.textContent = label(own[i]); r.appendChild(b); if (own[i][3]) { var w = doc.createElement('i'); w.textContent = '只對 ' + nameOf(own[i][3]); r.appendChild(w); }
      for (j = 0; j < own[i][5].length; j++) { var a = own[i][5][j], s = doc.createElement('span'); s.className = 's' + a[1]; s.textContent = nameOf(a[0]) + ' ' + (a[1] === 2 ? a[2] + '秒' : a[1] === 3 ? '✕ ' + (L.WHY[a[2]] || '') : MARKS[a[1]]); r.appendChild(s); } box.appendChild(r);
    }
  }
  function ask(t) {
    var c = Net().cm, touch = PA.Touch.active, key = keyName(PA.Settings.data.replyKey), s = '', k = '', g = c && c[2], o = c && c[4], off = PA.Settings.data.comms === 'off' || (PA.Liturgy && PA.Liturgy.mapClosed()), how = touch ? '點這裡' : '按 ' + key;
    if (g) { var job = g[2] && L.JOB[L.PLAYS[g[0]].id], j = job && job['abc'.charAt(g[2] - 1)]; s = '建議：' + L.PLAYS[g[0]].name + (j ? '（你' + j + '）' : '') + ' → ' + how; k = 'sug'; }
    else if (o && !off) { if (last.oid !== o[0]) { last.oid = o[0]; askAt = t; } if (t - askAt < L.STAY && !PA.Comms.muted[c[0]]) { s = '隊長' + (o[5] ? '對你' : '') + '說：' + label([o[0], o[1], o[2], 0, o[6]]) + (o[7] ? '　✓' : ' → ' + how + (touch ? '' : ' ') + '回「收到」'); k = 'ord' + (o[5] ? ' me' : '') + (o[7] ? ' done' : ''); } }
    if (last.ask !== s + k) { last.ask = s + k; text(el.ask, s); el.ask.className = s ? 'show ' + k : ''; }
    var left = quiet - t, d = left > 0 ? '說太多了，' + left.toFixed(1) + ' 秒後才能再說' : note && t < note.until ? note.s : pick ? '點一下要標記的地方或人' : ''; if (last.deny !== d) { last.deny = d; text(el.deny, d); cls(el.deny, 'show', !!d); cls(el.deny, 'quiet', left > 0); }
    var cap = team() && Net().rd ? (captain() ? '隊長：' + (captain() === Net().myId ? '你' : nameOf(captain())) + (adviser() ? '　參謀：' + nameOf(adviser()) : '') : leader() ? (acting() ? '暫代指揮：' : '指揮：') + nameOf(leader()) + '（輪盤換頁可以接手）' : '沒有隊長（輪盤換頁可以當）') : ''; if (last.cap !== cap) { last.cap = cap; text(el.cap, cap); cls(el.cap, 'hidden', !cap); cls(el.cap, 'me', captain() === Net().myId); }
  }

  // ------------------------------------------------------------------ 設定：三個按鍵、靜音哪個隊友
  function keyName(c) { return { Mouse1: '滑鼠中鍵', Mouse3: '滑鼠側鍵 1', Mouse4: '滑鼠側鍵 2' }[c] || String(c).replace(/^Key|^Digit/, '').replace(/^Numpad/, '數字鍵盤 '); }
  function tryBind(code) {
    var k = bind, D = PA.Settings.data, i, other = ''; if (!k) return false; if (code === 'Escape') { bind = null; keys(); return true; } for (i = 0; i < KEYS.length; i++) if (KEYS[i][0] !== k && D[KEYS[i][0]] === code) other = KEYS[i][1];
    if (TAKEN[code] || /^Digit[1-9]$|^Numpad[1-9]$|^F\d+$/.test(code) || other) { text(el.keyMsg, keyName(code) + ' 已經是「' + (TAKEN[code] || other || (/^F/.test(code) ? '瀏覽器用的鍵' : '換武器')) + '」，換一個'); return true; }
    bind = null; PA.Settings.set(k, code); keys(); return true;
  }
  function keys() { KEYS.forEach(function (k) { var b = doc.getElementById('key-' + k[0]); if (b) { text(b, bind === k[0] ? '按下新的鍵…（Esc 取消）' : keyName(PA.Settings.data[k[0]])); cls(b, 'on', bind === k[0]); } }); if (!bind) text(el.keyMsg, ''); }
  function muteList() {
    var box = el.mutes, l = Net().joined && team() ? mates() : []; cls(el.muteBox, 'hidden', !l.length); while (box.firstChild) box.removeChild(box.firstChild);
    l.forEach(function (r) { var d = doc.createElement('label'), s = doc.createElement('span'), i = doc.createElement('input'); d.className = 'set'; s.textContent = '靜音 ' + r.name; i.type = 'checkbox'; i.checked = !!PA.Comms.muted[r.id]; i.addEventListener('change', function () { PA.Comms.mute(r.id, i.checked); }); d.appendChild(s); d.appendChild(i); box.appendChild(d); });
  }

  api = PA.Orders = {
    get open() { return !!wheel; }, get frozen() { return !!wheel && !wheel.touch; }, get picking() { return pick > T(); }, get quiet() { return Math.max(0, quiet - T()); },
    init: function () {
      ['orders', 'ask', 'deny', 'cap'].forEach(function (k) { el[k] = doc.getElementById('hud-' + k); }); el.keyMsg = doc.getElementById('key-msg'); el.mutes = doc.getElementById('mute-list'); el.muteBox = doc.getElementById('mute-box');
      KEYS.forEach(function (k) { var b = doc.getElementById('key-' + k[0]); if (b) b.addEventListener('click', function (e) { e.preventDefault(); bind = bind === k[0] ? null : k[0]; keys(); }); }); keys();
      if (el.ask) el.ask.addEventListener('pointerdown', function (e) { if (!PA.Touch.active) return; e.preventDefault(); api.reply(); });
      window.addEventListener('pointerdown', function (e) {      // 手機：輪盤開著的時候，另一根手指點中間 = 換頁
        if (!wheel || !wheel.touch || e.pointerId === wheel.id) return; if (Math.hypot(e.clientX - wheel.x, (e.clientY - wheel.y) * 1.6) < unit().px * 4) { e.preventDefault(); e.stopPropagation(); flip(1); }
      }, true);
    },
    // input.js：這個鍵是不是我的。回傳 true = 處理掉了
    key: function (code, on, enabled) {
      if (bind) { if (on) tryBind(code); return true; } if (isMark(code)) { if (on) { if (!enabled) return false; var m = PA.Input.raw; down(m.x, m.y); } else if (press) up(PA.Input.raw.x, PA.Input.raw.y); return true; }
      if (code === PA.Settings.data.replyKey) { if (on && enabled) api.reply(); return on && enabled; } return false;
    },
    move: function (x, y) { if (wheel && !wheel.touch) slide(x, y); },
    scroll: function (n) { if (!wheel) return false; flip(n > 0 ? 1 : -1); return true; },
    reply: function () { if (!usable()) return; send([3, 0, 0, 0, 0]); },
    // 觸控的「標記」按鈕：點一下 = 等著點目標（再點一下取消）；按住 = 輪盤
    touchDown: function (x, y, id) { if (!usable()) return false; press = { t: T(), x: x, y: y, touch: true, id: id, p: copy(PA.Game.aimPoint()) }; return true; },
    touchMove: function (x, y) { if (wheel) slide(x, y); else if (press && Math.hypot(x - press.x, y - press.y) > SLIP) { open(0, 0, true); wheel.id = press.id; slide(x, y); } },
    touchUp: function (x, y, ok) { if (wheel) { if (ok) { slide(x, y); choose(); } else wheel = null; } else if (press && ok) pick = pick > T() ? 0 : T() + PICK_FOR; press = null; },
    pickAt: function (x, y) { if (!(pick > T())) return; pick = 0; if (usable()) markAt(PA.Game.toWorld(x, y)); },
    // comms.js：聽到隊長的指令（提示音；只對我下的再高一點、長一點）
    told: function (r, K, mine, t) { if (PA.Audio) PA.Audio.play(mine ? 'orderme' : 'order'); },
    // 自己標記過誰（集火他、只對誰下指令用）：看自己說出口的話回來了才算
    said: function (r) { var id = L.KINDS[r[1]] && L.KINDS[r[1]].id; if (r[0] !== Net().myId) return; if (id === 'look' || id === 'sweep') last.foe = { id: r[3], x: r[4], y: r[5], t: T() }; else if (id === 'care') last.mate = { id: r[3], t: T() }; else if (L.KINDS[r[1]].cmd) last.mate = null; },
    update: function (dt, t) {
      nowT = t; var N = Net(); if (!N.joined) { if (last.on) { last = {}; cancel(); cls(el.orders, 'hidden', true); el.ask.className = ''; text(el.deny, ''); cls(el.cap, 'hidden', true); } draw(t); return; } last.on = true;
      if (!usable()) { if (press || wheel) cancel(); } else if (press && !wheel && t - press.t > (press.touch ? TOUCH_HOLD : HOLD)) { open(press.x, press.y, press.touch); wheel.id = press.id; if (!press.touch) slide(PA.Input.raw.x, PA.Input.raw.y); }
      if (pick && pick < t) pick = 0; draw(t); panel(t); ask(t);
    },
    settings: function (on) { bind = null; keys(); if (on) muteList(); },
    reset: function () { cancel(); out = null; note = null; quiet = 0; last = { on: last.on }; },
    keyName: keyName, tryBind: function (k, code) { bind = k; return tryBind(code) && bind === null; },
    debug: function () { return { press: press, wheel: wheel, pick: pick, note: note, quiet: quiet, last: last }; }
  };
})();
