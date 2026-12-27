/*
 * PIXEL ARENA - 出千與抓千的畫面和操作（V0.57，PA.Cheat）
 *
 * 規則和協定在 server/cheat.js 開頭，招式和數字在 shared/cheat.js，動作的圖和聲音在 cheatart.js，專屬千術的畫面在 knack.js。
 * 瀏覽器只知道自己的出千狀態（快照的 ch）和「看得到的動作」（事件 GT）。畫面上只畫出動作，不會寫「他在出千」：要自己看出哪裡不對。
 *
 *   net.js      快照的 ch → sync()      pit.js  G 開頭的事件先問 event()；面板蓋好 → mount()；座位列重畫 → seat()；每一幀 → update()
 *   casino.js   遊戲畫面最上層 → over()
 *
 * 操作：
 *   按住 B 打開選單 → 按數字（或滑鼠移上去）選一招，手感條開始跑 → 放開 B 就是出手。
 *   點一下 B：選單留著，選好之後按住「出手」鈕（或空白鍵）、放開。手指：按住「出千」滑到一招上、放開；或點開之後按住「出手」。
 *   點同桌的人（座位列、或畫面上剛剛有動作的人）：盯著他、指認、私下找他…
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, X = PA.CHEAT, A = PA.CheatArt, G = PA.GAMBLE, R = X.RULES, SEEN = 'pa_cheat_seen', INK = '#0e0b12', el = null, api;
  var S = { ch: null, tells: [], open: false, held: false, pick: -1, game: null, args: {}, who: 0, person: null, step: '', beat: null, look: null, scraps: [], junk: [], down: null, asked: '', hint: null, intro: false, at: 0, soundOn: false };
  function N() { return PA.Net; }
  function now() { return performance.now() / 1000; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function pit() { return PA.Pit; }
  function send() { N().casino(['h'].concat(Array.prototype.slice.call(arguments).filter(function (q) { return q !== undefined; }))); }
  function cue(n, x, y, v, a) { if (PA.CasinoSound && PA.CasinoSound.cue) PA.CasinoSound.cue(n, x, y, v, a); }
  function toast(s, c) { if (PA.HUD) PA.HUD.toast(s, c || '#ffe9b0'); }
  function who(id) { return pit().who(id); }
  function num(n) { return pit().num(n); }
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }
  function btn(parent, label, f, cls) { var b = mk('button', cls || '', parent, label); b.type = 'button'; ['mousedown', 'touchstart', 'pointerdown'].forEach(function (n) { b.addEventListener(n, function (e) { e.stopPropagation(); }); }); b.addEventListener('click', function (e) { e.stopPropagation(); if (!b.disabled) f(b); }); return b; }
  function pic(o) { return pit().pic(o); }
  function cv(o, k, parent) { var c = mk('canvas', '', parent); c.width = o.w; c.height = o.h; c.getContext('2d').drawImage(pic(o), 0, 0); if (k) { c.style.width = o.w * k + 'px'; c.style.height = o.h * k + 'px'; } return c; }
  function table() { return pit().state.gt; }
  function pos(id) { var l = PA.Game && PA.Game.state && PA.Game.state.ents, i; for (i = 0; l && i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function playing() { return !!(PA.Casino && PA.Casino.playing()); }

  // ================================================================== 快照、事件
  function sync(q) { S.ch = q; S.at = now(); S.sig = ''; if (PA.Knack) PA.Knack.sync(q.n || null, q); }
  function left(n) { return Math.max(0, Math.ceil(n - (now() - S.at))); }
  var LACK = {
    1: '缺：發牌權（自己開桌、德州輪到你當莊，或買通荷官）', 2: '缺：假骰子（後巷有賣）', 3: '缺：袖子裡的牌、備用牌，或夠多的棄牌', 4: '缺：磁鐵（後巷有賣）', 5: '缺：加速球（後巷有賣）', 6: '缺：買通荷官，或從員工通道動手', 7: '缺：手上要有牌（或這一局正在打）', 8: '要等：兩局之間、還沒開始的時候', 9: '還在冷卻', 10: '這副牌的記號已經滿了', 11: '要走到馬廄旁邊（賽馬場左邊）', 12: '缺：先到衣帽間換裝', 13: '缺：假身分（後巷有賣）', 14: '缺：先在那匹馬押一筆大注（獨贏）', 15: '已經關盤了', 16: '正在進行中', 17: '缺：同桌要有同伴', 18: '已經藏著東西了', 19: '骰子還沒調好', 20: '今晚沒有人相信你的話了', 21: '缺：上一局的牌或點數', 22: '這裡用不到', 23: '這一招被盯上了，暫時不能用', 24: '缺：要選一個人', 25: '馬伕還在，等他走開'
  };
  var LOOK = ['荷官停了一下手，看了你一眼。先收手吧。', '#ffb84d'];
  function card(c) { var r = '23456789TJQKA'[c % 13]; return ['♣', '♦', '♥', '♠'][Math.floor(c / 13)] + (r === 'T' ? '10' : r); }
  function gc(e) {
    var k = e[2], q = X.TRICKS[e[3]], t = now(), p;
    if (k === 1) { if (e[3] < 0) toast('籌碼不夠', '#ff9a9e'); else toast((q ? q.name + '：' : '') + (LACK[e[4]] || '現在不行'), '#ff9a9e'); cue('deny'); S.down = null; return; }
    if (k === 2) { S.game = { k: e[3], dur: e[4], at: e[5], p: e[6], g: e[7], t0: t, name: q ? q.name : '' }; S.beatN = -1; if (S.let) { S.let = false; S.tap = true; } return; }
    if (k === 3) { S.game = null; toast((q ? q.name + '：' : '') + '情況變了，先收手（' + (LACK[e[4]] || '') + '）', '#ff9a9e'); return; }
    if (k === 4) { S.game = null; S.res = { t: t, k: e[4] }; if (!q || !q.grade) return; toast(q.name + '：' + ['完美', '成功，動作有點明顯', '失手了！'][e[4]] + (e[6] ? '　熟練度升到 ' + e[5] + ' 級' : ''), ['#8fffb0', '#ffe9b0', '#ff9a9e'][e[4]]); cue(['chPerfect', 'chGood', 'chMiss'][e[4]]); return; }
    if (k === 5) { toast(LOOK[0], LOOK[1]); S.look = t; cue('chAlarm', undefined, undefined, 0.2); return; }
    if (k === 6) { toast('警衛要過來搜身了！身上的東西快丟掉或塞給別人', '#ff6b70'); cue('chAlarm'); return; }
    if (k === 7) { if (!e[3]) toast('搜過了，身上沒有東西。警衛請你換張桌子', '#ffe9b0'); return; }
    if (k === 8) { S.game = null; close(); toast('出千被抓到了（' + X.CAT_NAME[X.CATS[e[3]]] + '）：' + (e[7] ? '賭注 ' + num(e[7]) + ' 沒收，' : '') + (e[5] ? '罰 ' + num(e[5]) + '，' : '') + '信用 −' + num(e[6]), '#ff6b70'); cue('chCaught'); if (PA.FX) PA.FX.shake(4, 0.3); return; }
    if (k === 9) { toast('抓到了！拿走' + who(e[3]) + '的賭注 ' + num(e[4]) + '，信用 ＋' + e[5], '#8fffb0'); cue('coins', undefined, undefined, 0.3); return; }
    if (k === 10) { toast('指認錯了，賠' + who(e[3]) + ' ' + num(e[4]) + ' 籌碼，信用 −' + e[5], '#ff9a9e'); cue('clunk'); return; }
    if (k === 11) { toast(who(e[3]) + '誣賴你，賠了你 ' + num(e[4]) + ' 籌碼', '#8fffb0'); cue('cash'); return; }
    if (k === 12) { toast('警衛：「他的等級比您高很多。您有證據嗎？」', '#ff9a9e'); cue('deny'); return; }
    if (k === 13) { toast('要再等 ' + e[3] + ' 秒', '#ff9a9e'); return; }
    if (k === 14) { toast(e[3] ? '真的有問題！' + (e[4] ? '是' + who(e[4]) + '動的手腳' : '東西換新的了') : '驗過了，沒有問題', e[3] ? '#8fffb0' : '#ffe9b0'); return; }
    if (k === 15) { toast(e[3] ? '這張桌子還有 ' + e[3] + ' 秒不讓你坐' : '這張桌子今晚都不讓你坐了', '#ff9a9e'); return; }
    if (k === 16) { S.mate = { id: e[3], s: X.SIGNS[e[4]], until: t + 6 }; toast(who(e[3]) + '的暗號：' + X.SIGNS[e[4]], '#b6ffe8'); return; }
    if (k === 17) { S.beat = { until: t + e[4], id: e[3], loud: 1 }; toast(who(e[3]) + '一直盯著你……', '#ffb8bb'); return; }
    if (k === 19) { p = who(e[3]); toast(e[4] === 0 ? p + '：「你在說什麼？」' : e[4] === 1 ? p + '給了你 ' + num(e[5]) + ' 籌碼' : e[4] === 2 ? p + '答應以後聽你的' : p + '不肯。10 秒內還可以公開指認他', e[4] === 1 || e[4] === 2 ? '#8fffb0' : '#ff9a9e'); if (e[4] === 1) cue('cash'); return; }
    if (k === 20) { p = e[4] >= 0 && X.TOOLS[e[4]] ? X.TOOLS[e[4]].name : ''; toast(['買了' + p, '把' + p + '丟掉了', p + '塞過去了', '口袋好像重了一點……多了' + p, '守門人搜到' + p + '，沒收了（信用 −' + R.fine[1].credit + '）', '口袋滿了', '袖子裡的東西丟掉了'][e[3]], e[3] === 4 || e[3] === 5 ? '#ff9a9e' : '#ffe9b0'); cue(e[3] === 0 ? 'cash' : 'cloth'); return; }
    if (k === 21) { toast(e[3] ? '荷官把籌碼推了回來，多看了你兩眼' : '荷官收下了。' + Math.round(e[4] / 60) + ' 分鐘內他聽你的', e[3] ? '#ff9a9e' : '#8fffb0'); cue(e[3] ? 'deny' : 'chips'); return; }
    if (k === 22) { S.hint = { l: e.slice(3), until: t + R.late, sent: false }; cue('chShrill', undefined, undefined, 0.2); return; }
    if (k === 23) { toast('剛才那張牌……是我自己選的嗎？', '#ffb8bb'); return; }
    if (k === 24) { toast((e[3] + 1) + ' 號今天的狀態：' + G.FORM[e[4]], '#8fffb0'); return; }
    if (k === 25) { toast(['消息傳開了：' + (e[4] + 1) + ' 號的賠率在變', '有人當場拆穿了你的話，今晚沒有人會再信你', '沒有人當一回事'][e[3]], e[3] ? '#ff9a9e' : '#8fffb0'); return; }
    if (k === 26) { toast(who(e[3]) + '手上有你的把柄', '#ff9a9e'); return; }
    if (k === 27) { toast('這顆骰子拿起來怪怪的，比較重……', '#ffd34d'); return; }
    if (k === 28) { toast('撤注，手續費 ' + num(e[3]), '#ffe9b0'); return; }
    if (k === 29) { toast('在 ' + e[3] + ' 張牌上做了記號', '#8fffb0'); return; }
    if (k === 30) { toast('袖子裡多了一張 ' + card(e[3]), '#8fffb0'); return; }
    if (k === 31) { toast(e[3] < 0 ? '沒有更好的換法，先不動' : '把 ' + card(e[3]) + ' 換成 ' + card(e[4]) + (S.ch && S.ch.sl !== undefined ? '，換下來的還在袖子裡' : ''), e[3] < 0 ? '#ffe9b0' : '#8fffb0'); return; }
    if (k === 32) { toast('下一次發牌：' + card(e[3]) + ' 給你' + (e[4] !== undefined ? '，' + card(e[4]) + (table() && table().g === 'jack' ? ' 給莊家' : table() && table().g === 'holdem' ? ' 是最後一張公共牌' : ' 也給你') : ''), '#8fffb0'); return; }
    if (k === 33) { toast(e[3] ? '他會自己選到那張牌' : '他選了別張，沒有上鉤', e[3] ? '#8fffb0' : '#ff9a9e'); return; }
    if (PA.Knack) PA.Knack.gc(e);
  }
  function event(e) {
    var k = e[0], t = now(), d;
    if (k === 'GT') { if (S.dazed && t < S.dazed) return true; S.tells = S.tells.filter(function (q) { return q.id !== e[2] || t - q.t > 0.4; }); S.tells.push({ id: e[2], x: e[3], y: e[4], c: e[5], z: e[6], t: t }); if (S.tells.length > 14) S.tells.shift(); cue(A.soundOf(e[5]), e[3], e[4], [0.12, 0.22, 0.36][e[6]] || 0.2); return true; }
    if (k === 'GC') { gc(e); return true; }
    if (k !== 'GH') return false; d = e[3];
    if (d === 1) { if (e[4] >= 0) pit().state.calls[e[4]] = { s: '……', until: t + 1.6, quiet: true }; return true; }
    if (d === 2) { S.scraps.push({ x: e[1], y: e[2], t: t }); if (S.scraps.length > 6) S.scraps.shift(); cue('chCaught', e[1], e[2], 0.5); cue('gasp', e[1], e[2]); if (PA.CasinoCrowd && PA.CasinoCrowd.gather) PA.CasinoCrowd.gather(e[1], e[2], e[7] >= 3 ? 2 : 1); if (e[4] !== N().myId && e[5] !== N().myId) toast(who(e[4]) + '出千被' + (e[5] ? who(e[5]) : '當場') + '抓到了（' + X.CAT_NAME[X.CATS[e[6]]] + '）', '#ffb84d'); return true; }
    if (d === 3) { pit().state.calls[e[4]] = { s: e[5] ? '這裡有問題！' : '驗過了，沒有問題。', until: t + 3 }; cue(e[5] ? 'whistle' : 'card', e[1], e[2], 0.3); return true; }
    if (d === 4) { if (e[4] !== N().myId && e[5] !== N().myId) toast(who(e[4]) + '指認' + who(e[5]) + '出千，但是認錯了', '#ffe9b0'); cue('boo', e[1], e[2], 0.18); return true; }
    if (d === 5) { S.scraps.push({ x: e[1], y: e[2], t: t, no: !e[5] }); if (e[4] !== N().myId) toast('警衛搜了' + who(e[4]) + '的身' + (e[5] ? '' : '，什麼都沒有'), '#ffe9b0'); return true; }
    if (d === 6) { S.junk.push({ x: e[1], y: e[2] + 8, k: e[5], t: t }); if (S.junk.length > 10) S.junk.shift(); cue('chClick', e[1], e[2], 0.2); return true; }
    if (d === 7) { toast('「' + (e[4] + 1) + ' 號根本沒事，是有人亂說的！」', '#ffe9b0'); return true; }
    return !!(PA.Knack && PA.Knack.gh(e));
  }

  // ================================================================== 選單
  function lists() { var c = S.ch; return c && c.m || []; }
  function seen() { try { return !!localStorage.getItem(SEEN); } catch (e) { return false; } }
  function others() { var v = table(), l = []; if (v && v.s) v.s.forEach(function (q) { if (q[1] && q[1] !== N().myId) l.push(q[1]); }); return l; }
  // 這一招還要選什麼：預設值會記住上一次的
  function argsOf(k) {
    var q = X.TRICKS[k], a = S.args[k] || (S.args[k] = {}), o = others(), v = table(), u = pit().state; if (!q) return []; if (q.arg === 'who' || q.arg === 'say') { if (o.indexOf(a.a) < 0 && !(a.a === -1 && v && v.g === 'jack' && q.arg === 'who') && !(a.a === N().myId && q.id === 'under')) a.a = q.id === 'force' && v && v.g === 'jack' ? -1 : q.id === 'under' ? N().myId : o[0]; if (q.arg === 'say' && a.b === undefined) a.b = 0; }
    else if (q.arg === 'face') { if (!a.a) a.a = 6; } else if (q.arg === 'spot') { if (a.a === undefined || (v && G.GAMES[v.g].wheel.indexOf(a.a) < 0)) a.a = u.lastSpot !== undefined && v && G.GAMES[v.g].wheel.indexOf(u.lastSpot) >= 0 ? u.lastSpot : 7; } else if (q.arg === 'color') { if (a.a === undefined) a.a = 0; if (!v) { o = wheels(); if (o.indexOf(a.b) < 0) a.b = o[0]; } else a.b = undefined; }
    else if (q.arg === 'horse') { if (a.a === undefined) a.a = 0; } else if (q.arg === 'rumor' || q.arg === 'order') { if (a.a === undefined) a.a = 0; if (a.b === undefined) a.b = q.arg === 'order' ? 1 : 0; } return [a.a, a.b];
  }
  function wheels() { var f = PA.Casino.state.floor; return C.tables.filter(function (t) { return X.WHEELS.indexOf(t.game) >= 0 && t.f === f; }).map(function (t) { return t.i; }); }
  function build() {
    if (el) return el; var stage = document.getElementById('stage'), hud = document.getElementById('hud'); if (!stage || !hud) return null; el = {}; if (!S.soundOn && PA.CasinoSound && PA.CasinoSound.add) { S.soundOn = true; A.sounds(PA.CasinoSound.add); }
    el.root = mk('div', 'panel hidden', stage); el.root.id = 'cheat'; el.top = mk('div', 'ch-top', el.root); el.title = mk('b', '', el.top, '出千'); el.tip = mk('span', '', el.top, ''); btn(el.top, '✕', close, 'ch-x'); el.intro = mk('div', 'ch-intro hidden', el.root); el.list = mk('div', 'ch-list', el.root); el.arg = mk('div', 'ch-arg', el.root); el.go = mk('button', 'ch-go', el.root, ''); el.go.type = 'button'; el.bag = mk('div', 'ch-bag', el.root);
    el.gameB = mk('div', 'hidden', stage); el.gameB.id = 'cheat-game'; el.gameT = mk('b', '', el.gameB, ''); el.bar = mk('div', 'ch-bar', el.gameB); el.good = mk('i', 'good', el.bar); el.perf = mk('i', 'perf', el.bar); el.mark = mk('u', '', el.bar);
    el.susp = mk('div', 'panel hidden', hud); el.susp.id = 'cheat-susp'; el.sT = mk('span', '', el.susp, '疑心'); el.sB = mk('div', 'ch-meter', el.susp); el.sF = mk('i', '', el.sB); mk('u', '', el.sB); el.sE = mk('em', '', el.susp, ''); el.sI = mk('span', 'ch-items', el.susp);
    el.open = btn(hud, '', function () { /* 按住和點一下都在 press／lift 處理 */ }, 'panel hidden'); el.open.id = 'cheat-open'; hold(el.open, false);
    el.who = mk('div', 'panel hidden', stage); el.who.id = 'cheat-who'; el.ask = mk('div', 'panel hidden', stage); el.ask.id = 'cheat-ask'; el.beat = mk('div', 'hidden', stage); el.beat.id = 'cheat-beat';
    ['mousedown', 'mouseup', 'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'click'].forEach(function (n) { [el.root, el.who, el.ask, el.susp].forEach(function (q) { q.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'contextmenu') e.preventDefault(); }, { passive: n !== 'contextmenu' }); }); });
    ['mousedown', 'touchstart'].forEach(function (n) { el.go.addEventListener(n, function (e) { e.preventDefault(); e.stopPropagation(); start(true); }, { passive: false }); }); ['mouseup', 'touchend'].forEach(function (n) { window.addEventListener(n, function () { if (S.press) { S.press = false; release(); } }, true); });
    window.addEventListener('keydown', key, true); window.addEventListener('keyup', keyup, true); window.addEventListener('mousedown', click, true); return el;
  }
  // 「出千」鈕：按住打開、滑到一招上就開始、放開出手；只點一下就讓選單留著
  function hold(b, inPit) {
    var id = null, t0 = 0; b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); if (S.game && S.tap) { release(); return; } id = e.pointerId; t0 = now(); S.held = true; if (S.open && !S.game) { S.closing = true; } else show(); void inPit; });
    window.addEventListener('pointermove', function (e) { if (id === null || e.pointerId !== id || S.game || S.down !== null) return; var n = document.elementFromPoint(e.clientX, e.clientY); while (n && n !== document.body && !n.chK) n = n.parentNode; if (n && n.chK) { choose(n.chK - 1); start(false); } }, true);
    window.addEventListener('pointerup', function (e) { if (id === null || e.pointerId !== id) return; id = null; S.held = false; if (S.game || S.down !== null) release(); else if (S.closing) close(); S.closing = false; }, true);
  }
  function show() { if (!build() || !playing() || !S.ch) return; if (!lists().length && !(PA.Knack && PA.Knack.list().length)) { toast('這裡沒有可以動手腳的地方', '#ffe9b0'); return; } S.open = true; S.person = null; el.who.classList.add('hidden'); S.intro = !seen(); if (S.pick < 0 || !entry(S.pick)) { var l = rows(); S.pick = l.length ? l[0].k : -1; } S.sig = ''; el.root.classList.remove('hidden'); draw(); }
  function close() { S.open = false; S.held = false; S.down = null; if (el) { el.root.classList.add('hidden'); el.who.classList.add('hidden'); } S.person = null; }
  // 選單的每一列：專屬千術排在後面（編號從 100 起）
  function rows() { var l = lists().map(function (q) { return { k: q[0], no: q[1], q: X.TRICKS[q[0]] }; }); if (PA.Knack) l = l.concat(PA.Knack.list()); return l; }
  function entry(k) { return rows().filter(function (q) { return q.k === k; })[0]; }
  function choose(k) { if (S.pick !== k) { S.pick = k; S.sig = ''; draw(); } }
  // 開始一招。press = 用「出手」鈕或空白鍵按住的
  function start(press) {
    var e = entry(S.pick), a; if (!e || S.game || S.down !== null) return; if (S.intro) { gotIt(); return; } if (e.no) { toast(e.q.name + '：' + (LACK[e.no] || '現在不行'), '#ff9a9e'); cue('deny'); return; } S.press = !!press; S.tap = false; S.let = false; S.down = now(); if (e.k >= 100) { PA.Knack.start(e.k - 100); return; } a = argsOf(e.k); send('on', e.k, a[0], a[1]); if (!e.q.grade) S.down = null;
  }
  // 放開 = 出手。按得太短（點一下）就改成「再點一下出手」
  function release() { var g = S.game, t = now(); if (S.down !== null && !g) { if (t - S.down < 0.3) S.let = true; else { S.let = true; } return; } if (!g) return; if (!S.tap && t - g.t0 < 0.25) { S.tap = true; return; } S.game = null; S.down = null; S.tap = false; send('off', Math.max(0, Math.round((t - g.t0) * 1000))); }
  function gotIt() { S.intro = false; try { localStorage.setItem(SEEN, '1'); } catch (e) { /* 無痕模式：不存 */ } S.sig = ''; draw(); }
  function argRow(label, l, get, set) { var r = mk('div', 'ch-opt', el.arg); mk('span', '', r, label); l.forEach(function (q) { var b = btn(r, q[1], function () { set(q[0]); S.sig = ''; draw(); }); b.classList.toggle('on', get() === q[0]); if (q[2]) b.insertBefore(q[2], b.firstChild); }); return r; }
  function draw() {
    if (!S.open || !el) return; var l = rows(), c = S.ch, e = entry(S.pick), a, q, h, v = table(), sig = JSON.stringify([l.map(function (x) { return [x.k, x.no, x.cd]; }), S.pick, c.k, c.b, c.sl, c.d, c.r, c.fk, S.intro, S.args[S.pick], others()]); if (sig === S.sig) return; S.sig = sig; h = PA.Pit.state.hr;
    text(el.tip, touchy() ? '選一招，按住「出手」，放開的時機要準' : '按住 B、按數字選招、放開 B 出手；或按住空白鍵'); el.intro.classList.toggle('hidden', !S.intro); el.list.classList.toggle('hidden', S.intro); el.arg.classList.toggle('hidden', S.intro);
    if (S.intro) { el.intro.textContent = ''; ['每一招都有一個看得見的小動作，旁邊的人注意看就會發現。時機越準，動作越小。', '出千會讓疑心上升：到七成荷官會看你一眼，滿了警衛就過來搜身。安分地玩會慢慢降下來。', '被抓到：輕微的沒收賭注、扣 50 信用；一般的罰身上兩成、扣 200 信用、通緝；重罪罰四成、扣 1,000 信用、三星通緝。', '你也可以抓別人：看到奇怪的動作，5 秒內點那個人，選一類指認。認錯要賠錢。'].forEach(function (s) { mk('p', '', el.intro, s); }); btn(el.intro, '知道了', gotIt, 'ch-ok'); }
    el.list.textContent = ''; l.forEach(function (x, i) { var b = btn(el.list, '', function () { choose(x.k); }, 'ch-row' + (x.no ? ' no' : '') + (x.k === S.pick ? ' on' : '') + (x.k >= 100 ? ' own' : '')); b.chK = x.k + 1; mk('span', !touchy() && i < 9 ? 'key' : '', b, !touchy() && i < 9 ? String(i + 1) : ''); mk('b', '', b, x.q.name); mk('em', 'g' + x.q.grade, b, x.k >= 100 ? '專屬' : ['沒風險', '輕微', '一般', '重罪'][x.q.grade]); if (x.k < 100 && x.q.grade) mk('i', '', b, '★★★'.slice(0, c.k ? c.k[x.k] : 0) + '☆☆☆'.slice(0, 3 - (c.k ? c.k[x.k] : 0))); mk('p', '', b, x.no ? (x.why || LACK[x.no] || '') : x.q.note); });
    el.arg.textContent = ''; if (e && e.k >= 100) PA.Knack.args(e, el.arg, argRow, function () { S.sig = ''; draw(); });
    else if (e) {
      a = S.args[e.k] || {}; argsOf(e.k); a = S.args[e.k]; q = e.q; var folk = others().map(function (id) { return [id, who(id)]; });
      if (q.arg === 'who') { if (v && v.g === 'jack' && q.id !== 'gaze') folk.push([-1, '莊家']); if (q.id === 'under') folk.unshift([N().myId, '自己']); argRow('給誰', folk, function () { return a.a; }, function (x) { a.a = x; }); } if (q.arg === 'say') { argRow('同伴', folk, function () { return a.a; }, function (x) { a.a = x; }); argRow('暗號', X.SIGNS.map(function (s, i) { return [i, s]; }), function () { return a.b; }, function (x) { a.b = x; }); }
      if (q.arg === 'face') argRow('哪一面', [1, 2, 3, 4, 5, 6].map(function (n) { return [n, '', cv(PA.PitArt.die(n), 0)]; }), function () { return a.a; }, function (x) { a.a = x; }); if (q.arg === 'spot' && v) argRow('中間那一格', G.GAMES[v.g].wheel.slice().sort(function (x, y) { return x - y; }).map(function (n) { return [n, G.numName(n)]; }), function () { return a.a; }, function (x) { a.a = x; }).classList.add('many');
      if (q.arg === 'color') { argRow('顏色', [[0, '紅'], [1, '黑']], function () { return a.a; }, function (x) { a.a = x; }); if (!v) argRow('哪一座', wheels().map(function (i) { var t = C.tables[i]; return [i, G.GAMES[t.game].name + (t.f ? '（二樓）' : t.x > 1700 ? (t.y < 870 ? '（北）' : '（南）') : '')]; }), function () { return a.b; }, function (x) { a.b = x; }); }
      if (q.arg === 'horse' || q.arg === 'rumor' || q.arg === 'order') { argRow('哪一匹', [0, 1, 2, 3, 4, 5].map(function (i) { return [i, (i + 1) + ' ' + (h ? G.HORSES[h.h[i][0]] : '')]; }), function () { return a.a; }, function (x) { a.a = x; }); if (q.arg === 'rumor') argRow('說牠', [[0, '受傷了'], [1, '狀態極好']], function () { return a.b; }, function (x) { a.b = x; }); if (q.arg === 'order') argRow('叫牠', [[1, '全力跑'], [0, '故意放慢']], function () { return a.b; }, function (x) { a.b = x; }); }
    }
    text(el.go, !e ? '' : e.no ? (e.why || LACK[e.no] || '現在不行') : e.k < 100 && !e.q.grade ? '開始' : '按住，放開就是出手' + (touchy() ? '' : '（空白鍵）')); el.go.disabled = !e || !!e.no || S.intro; el.go.classList.toggle('hidden', S.intro);
    el.bag.textContent = ''; (c.b || []).forEach(function (x, i) { var b = mk('span', 'ch-tool', el.bag); cv(A.icon(x[0]), 0, b); mk('em', '', b, X.TOOLS[x[0]].name + (x[1] ? '（剩 ' + x[1] + '）' : '')); btn(b, '丟掉', function () { send('drop', i); }); }); if (c.sl !== undefined) { q = mk('span', 'ch-tool', el.bag); cv(PA.PitArt.mini(c.sl), 0, q); mk('em', '', q, '袖子裡'); btn(q, '丟掉', function () { send('drop', -1); }); } if (c.d) { q = mk('span', 'ch-tool', el.bag); cv(PA.PitArt.die(1), 0, q); mk('em', '', q, '手心藏著一顆'); btn(q, '丟掉', function () { send('drop', -2); }); }
    if (c.r !== undefined) { if (c.r > 0) mk('span', 'ch-note', el.bag, '荷官聽你的，還有 ' + Math.floor(left(c.r) / 60) + ':' + ('0' + left(c.r) % 60).slice(-2)); else btn(el.bag, '買通荷官（' + num(-c.r) + ' 籌碼，5 分鐘）', function () { send('bribe'); }, 'ch-bribe'); }
  }

  // ================================================================== 按鍵、滑鼠
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'); }
  function eat(e) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  function key(e) {
    if (!playing() || typing(e) || PA.Casino.mapOpen || PA.CasinoLaw.state.held) return; var c = e.code, m = /^(?:Digit|Numpad)([1-9])$/.exec(c), l; if (PA.Knack && PA.Knack.key(e)) { eat(e); return; }
    if (S.ch && S.ch.q && m && ask(+m[1] - 1)) { eat(e); return; }
    if (S.person && m) { l = el.who.querySelectorAll('button.ch-do'); if (l[+m[1] - 1]) l[+m[1] - 1].click(); eat(e); return; } if (S.person && (c === 'Escape' || c === 'KeyF')) { person(0); eat(e); return; }
    if (c === 'KeyB') { if (!e.repeat) { if (S.game && S.tap) release(); else if (S.open && !S.held) close(); else { S.bAt = now(); S.held = true; show(); } } eat(e); return; }
    if (!S.open) return; if (c === 'Escape') { if (S.game) return eat(e); close(); eat(e); return; } if (m && !e.repeat) { l = rows()[+m[1] - 1]; if (l) { choose(l.k); if (S.held) start(false); } eat(e); return; } if (m) { eat(e); return; }
    if (c === 'Space') { if (!e.repeat) { if (S.game && S.tap) release(); else start(true); } eat(e); return; } if (c === 'ArrowDown' || c === 'ArrowUp') { l = rows(); m = l.map(function (q) { return q.k; }).indexOf(S.pick) + (c === 'ArrowDown' ? 1 : -1); if (l[m]) choose(l[m].k); eat(e); }
  }
  function keyup(e) { if (!playing() || typing(e)) return; if (e.code === 'KeyB' && S.held) { S.held = false; if (S.game || S.down !== null) release(); else if (now() - S.bAt > 0.45) close(); eat(e); } if (e.code === 'Space' && S.press) { S.press = false; release(); eat(e); } }
  // 點畫面上剛剛有動作的人：打開那個人的選單（這一下不會變成攻擊）
  function click(e) {
    if (e.button || !playing() || !S.tells.length || PA.Casino.mapOpen || pit().open) return; var cv0 = document.getElementById('game') || document.querySelector('#stage canvas'), n = e.target; if (!cv0 || !(n === cv0 || n.tagName === 'CANVAS' && n.parentNode === cv0.parentNode)) return; var id = hit(e.clientX, e.clientY); if (!id) return; eat(e); person(id);
  }
  function hit(x, y) { var V = S.view, t = now(), b = 0, bd = 22; if (!V) return 0; x = (x - V.left) / V.k + V.x; y = (y - V.top) / V.k + V.y; S.tells.forEach(function (q) { if (t - q.t > R.blame.window) return; var e = pos(q.id), d; if (!e) return; d = Math.min(Math.hypot(e.x - x, e.y - y), Math.hypot(e.x + 26 - x, e.y - 26 - y)); if (d < bd) { bd = d; b = q.id; } }); return b; }

  // ================================================================== 一個人的選單：盯著、指認、私下談、塞東西
  function near(id) { var a = pos(id), b = pos(N().myId); return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) < 270; }
  function person(id) { if (!build()) return; S.personIn = pit().state.open; S.person = id && id !== N().myId ? id : null; S.step = ''; if (S.open) close(); S.person = id && id !== N().myId ? id : null; if (!S.person) { el.who.classList.add('hidden'); return; } drawPerson(); }
  function act(label, note, f, off) { var b = btn(el.who, '', f, 'ch-do'); mk('b', '', b, (touchy() ? '' : (el.who.querySelectorAll('button.ch-do').length) + '　') + label); if (note) mk('i', '', b, note); b.disabled = !!off; return b; }
  function drawPerson() {
    var id = S.person, c = S.ch || {}, lvl = pit().state.rank[id], g = X.byId.gaze.i, ok = lists().filter(function (q) { return q[0] === g && !q[1]; }).length > 0; el.who.textContent = ''; el.who.classList.remove('hidden'); var h = mk('div', 'ch-top', el.who); mk('b', '', h, who(id)); mk('span', '', h, lvl ? G.tierName(lvl) + '會員' : '遊客'); btn(h, '✕', function () { person(0); }, 'ch-x');
    if (S.step === 'blame') { mk('p', '', el.who, '他動了什麼手腳？認錯要賠他一樣多的籌碼。'); X.CATS.forEach(function (k, i) { act(X.CAT_NAME[k], '', function () { send('blame', id, i); person(0); }); }); act('算了', '', function () { S.step = ''; drawPerson(); }); return; }
    if (S.step === 'deal') { mk('p', '', el.who, '不聲張，私下跟他談。他要是什麼都沒做，就只是白跑一趟。'); act('要一半好處', '', function () { send('deal', id, 0); person(0); }); act('要他以後聽你的', '', function () { send('deal', id, 1); person(0); }); act('算了', '', function () { S.step = ''; drawPerson(); }); return; }
    if (S.step === 'pass') { mk('p', '', el.who, '塞什麼給他？'); (c.b || []).forEach(function (q, i) { act(X.TOOLS[q[0]].name, '', function () { send('pass', id, i); person(0); }); }); act('算了', '', function () { S.step = ''; drawPerson(); }); return; }
    act(c.v === id ? '不盯了' : '盯著他', c.v === id ? '' : '他出手的時候，比較容易看到破綻', function () { send('eye', c.v === id ? 0 : id); person(0); }); act('指認他出千', c.l ? '還要等 ' + left(c.l) + ' 秒' : c.u === id ? '他手上有你的把柄' : '看到動作之後 5 秒內', function () { S.step = 'blame'; drawPerson(); }, c.l && left(c.l) > 0 || c.u === id); act('私下找他', '要好處，或讓他以後聽你的', function () { S.step = 'deal'; drawPerson(); }, c.l && left(c.l) > 0);
    if (ok) act('心理施壓', '不算出千，沒有風險', function () { send('on', g, id); person(0); }); if (c.b && c.b.length) act('塞東西給他', '要靠近一點', function () { S.step = 'pass'; drawPerson(); }); if (PA.Knack) PA.Knack.person(id, act, function () { person(0); });
  }

  // ================================================================== 要你回答的事
  function ask(i) { var q = S.ch && S.ch.q; if (!q) return false; if (q[0] !== 1) return !!(PA.Knack && PA.Knack.pick(q, i)); if (i > 1) return false; send('ans', i ? 0 : 1); return true; }
  function drawAsk() {
    var q = S.ch && S.ch.q, k = q ? q[0] + '.' + q[1] : ''; if (q && q[0] !== 1) { if (PA.Knack) PA.Knack.ask(el.ask, q, left(q[2]), mk, btn); return; } if (k === S.asked) { if (q) text(el.askN, '（' + left(q[2]) + '）'); return; } S.asked = k; el.ask.classList.toggle('hidden', !q); el.ask.className = 'panel' + (q ? '' : ' hidden'); if (!q) return; el.ask.textContent = ''; mk('b', '', el.ask, who(q[1]) + '在你耳邊小聲說：'); mk('p', '', el.ask, q[3] ? '「我看到了。以後聽我的，我就當作沒看見。」' : '「我看到了。分我一半，' + num(q[4]) + ' 籌碼，這件事就算了。」'); el.askN = mk('em', '', el.ask, ''); var r = mk('div', 'cz-pick', el.ask); btn(r, (touchy() ? '' : '1　') + (q[3] ? '答應' : '給他 ' + num(q[4])), function () { ask(0); }); btn(r, (touchy() ? '' : '2　') + '不理他', function () { ask(1); }); cue('chWhisper');
  }

  // ================================================================== 賭桌的面板（pit.js）
  function mount(P) { if (!build() || el.pit) return; el.pit = P; el.info = mk('div', 'ch-info hidden', null); P.win.insertBefore(el.info, P.body); el.pB = btn(P.title.parentNode, '出千', function () { /* hold() */ }, 'ch-open'); P.title.parentNode.insertBefore(el.pB, P.signB); hold(el.pB, true); el.pC = btn(P.title.parentNode, '驗', function () { send('check'); }, 'ch-check'); P.title.parentNode.insertBefore(el.pC, P.signB); }
  function seat(n, id, no) { n.chWho = id; n.chSeat = no; if (id !== N().myId) { n.classList.add('ch-seat'); n.addEventListener('click', function (e) { e.stopPropagation(); person(id); }); } }
  function chip(parent, label, cards, cls) { var s = mk('span', cls || '', parent); if (label) mk('em', '', s, label); (cards || []).forEach(function (c) { if (typeof c === 'number') cv(PA.PitArt.mini(c), 0, s); else if (c.die) cv(PA.PitArt.die(c.die), 0, s); else mk('b', '', s, c); }); return s; }
  // 只有自己知道的事：蓋著的牌、最上面那張、磁鐵…
  function info(v) {
    var x = v && v.x, sig = JSON.stringify([x, v && v.ph, S.hint && !S.hint.sent && S.hint.l]); if (sig === S.infoSig) return; S.infoSig = sig; el.info.textContent = ''; if (!x && !S.hint) { el.info.classList.add('hidden'); return; } x = x || {}; var n = 0, add = function (a, b, c) { n++; return chip(el.info, a, b, c); };
    if (x.hole !== undefined) add('莊家蓋著', [x.hole]); if (x.next) add('接下來', x.next); else if (x.top !== undefined) add(v.g === 'jack' ? '下一張' : '最上面', [x.top]); if (x.bot !== undefined) add('最底下', [x.bot]); if (x.river !== undefined) add('最後一張公共牌', [x.river]); (x.c || []).forEach(function (q) { var r = v.s.filter(function (s) { return s[0] === q[0]; })[0]; add(r ? who(r[1]) : '', q[1].map(function (c) { return Array.isArray(c) ? c[1] : c; })); }); if (x.plan) add('安排好了', x.plan.map(function (k) { return X.TRICKS[k].name; }));
    if (x.fake) add('桌上有你的骰子', x.fake[0] ? [cvDie(x.fake[1])] : ['普通']); else if (x.tune) add('口袋裡調好的骰子', [cvDie(x.tune[1])]); if (x.hold) add('下一次照舊', x.hold.map(cvDie)); if (x.die) add('手心藏著一顆骰子'); if (x.mag) add('磁鐵', x.mag.map(function (q) { return G.numName(q); }), 'num'); if (x.rig) add('輪盤會多開' + (x.rig[0] ? '黑' : '紅'), []); if (x.ball === 1) add('換上加速球了，球轉起來就看得到');
    if (S.hint) { add('球大概在', S.hint.l.map(function (q) { return G.numName(q); }), 'num hot'); if (!S.hint.sent) { var lo = v ? v.min : 5, hi = Math.max(lo, Math.min(Math.floor(G.cap(PA.Casino.state.lv) / 12), Math.floor(PA.CasinoLaw.state.chips / 12))); [lo, Math.max(lo, Math.floor(hi / 4)), hi].filter(function (m, i, l) { return l.indexOf(m) === i; }).forEach(function (m, i) { var b = btn(el.info, (i ? '' : '補注　') + '每格 ' + num(m) + '（共 ' + num(m * 12) + '）', function () { if (S.hint && !S.hint.sent) { send('late', m); S.hint.sent = true; } }, 'hot'); b.addEventListener('mousedown', function () { b.click(); }); });      // 不預設押多少，三種都寫出總共多少
    } } el.info.classList.toggle('hidden', !n);
  }
  function cvDie(n) { return { die: n }; }
  // 座位上的小動作
  function bubbles(t) { if (!el.pit || pit().state.open !== 'table') return; var l = el.pit.seats.childNodes, i, q, n; for (i = 0; i < l.length; i++) { n = l[i]; q = tellOf(n.chWho, t); if (!n.chB && q) { n.chB = mk('canvas', 'ch-tell', n); n.chB.width = A.W; n.chB.height = A.H; } if (n.chB) { n.chB.classList.toggle('hidden', !q); if (q) { var f = frameOf(q, t); if (n.chF !== q.c + '.' + f + '.' + q.t) { n.chF = q.c + '.' + f + '.' + q.t; n.chB.getContext('2d').drawImage(pic(A.tell(q.c, f)), 0, 0); } n.chB.classList.toggle('big', q.z > 1); n.chB.classList.toggle('tiny', !q.z); } } if (PA.Knack) PA.Knack.face(n, table(), n.chSeat); n.classList.toggle('eyed', !!(S.ch && S.ch.v === n.chWho)); n.classList.toggle('fresh', recent(n.chWho, t)); } }
  function lasts(q) { return [0.9, 1.6, 2.4][q.z] || 1.5; }
  function tellOf(id, t) { for (var i = S.tells.length - 1; i >= 0; i--) if (S.tells[i].id === id && t - S.tells[i].t < lasts(S.tells[i])) return S.tells[i]; return null; }
  function recent(id, t) { return S.tells.some(function (q) { return q.id === id && t - q.t < R.blame.window; }); }
  function frameOf(q, t) { return Math.min(A.FRAMES - 1, Math.floor((t - q.t) / lasts(q) * A.FRAMES)); }

  // ================================================================== 每一幀
  function update() {
    if (!build()) return; var t = now(), c = S.ch, g = S.game, on = playing() && !!c, k, u, i; if (!on) { if (S.on) { S.on = false; reset(); } return; } S.on = true; while (S.tells.length && t - S.tells[0].t > 6) S.tells.shift(); while (S.scraps.length && t - S.scraps[0].t > 3) S.scraps.shift(); while (S.junk.length && t - S.junk[0].t > 40) S.junk.shift(); if (S.hint && t > S.hint.until + 1.2) S.hint = null;
    // 疑心條：有東西才出現
    k = c.s > 0 || c.w > 0 || c.b || c.sl !== undefined || c.d || c.f; el.susp.classList.toggle('hidden', !k); if (k) { el.sF.style.width = Math.min(100, c.s) + '%'; el.susp.className = 'panel' + (c.s >= R.susp.warn ? ' hot' : c.s >= 45 ? ' warm' : '') + (S.look && t - S.look < 2 ? ' look' : ''); text(el.sE, c.f ? '警衛過來了' : c.w ? '有 ' + c.w + ' 個人盯著你' : ''); k = JSON.stringify([c.b, c.sl, c.d]); if (k !== S.itemSig) { S.itemSig = k; el.sI.textContent = ''; (c.b || []).forEach(function (q) { cv(A.icon(q[0]), 0, el.sI); }); if (c.sl !== undefined) cv(PA.PitArt.mini(c.sl), 0, el.sI); if (c.d) cv(PA.PitArt.die(1), 0, el.sI); } }
    k = pit().state.open; u = (lists().length || (PA.Knack && PA.Knack.list().length)) && !k && !S.open && !PA.Casino.mapOpen && !PA.CasinoLaw.state.held; el.open.classList.toggle('hidden', !u); if (u) text(el.open, (touchy() ? '' : 'B　') + (lists().length ? '出千' : '專屬千術')); if (el.pB) { el.pB.classList.toggle('hidden', !(k === 'table' && (lists().length || PA.Knack && PA.Knack.list().length))); text(el.pB, touchy() ? '出千' : '出千（B）'); el.pC.classList.toggle('hidden', !(k === 'table' && table() && G.GAMES[table().g].kind !== 'race' && table().g !== 'wheel54')); u = c.t ? left(c.t) : 0; text(el.pC, (table() ? (X.CARDS.indexOf(table().g) >= 0 ? '驗牌' : X.WHEELS.indexOf(table().g) >= 0 ? '驗輪盤' : '驗骰') : '驗') + (u ? ' ' + u : '（' + R.check.cost + '）')); el.pC.disabled = u > 0; }
    if (S.open && !rows().length) close(); if (S.open) draw(); if (el.pit && k === 'table') info(table()); else if (el.info) { el.info.classList.add('hidden'); S.infoSig = ''; } bubbles(t); drawAsk(); if (S.person && (S.personIn !== k || !near(S.person))) person(0);      // 離開桌子、打開別的面板、那個人走遠了：選單跟著收掉
    // 手感條
    el.gameB.classList.toggle('hidden', !g); el.root.classList.toggle('play', !!g); if (g) { u = (t - g.t0) / g.dur; if (u > 1 + R.play.slack / g.dur) { S.game = null; S.down = null; } else { text(el.gameT, g.name + '　' + (S.tap ? '再點一下出手！' : '放開！')); el.good.style.left = (g.at - g.g) * 100 + '%'; el.good.style.width = g.g * 200 + '%'; el.perf.style.left = (g.at - g.p) * 100 + '%'; el.perf.style.width = Math.max(1.2, g.p * 200) + '%'; el.mark.style.left = Math.min(100, u * 100) + '%'; i = Math.floor(u * 8); if (i !== S.beatN) { S.beatN = i; cue('chTick', undefined, undefined, 0.16); } } } else if (S.down !== null && t - S.down > 1.2) { S.down = null; S.let = false; }
    // 心跳、被威懾：畫面四周一階一階收緊
    k = S.beat && t < S.beat.until; el.beat.classList.toggle('hidden', !k); if (k) { u = (t * 1.35) % 1; i = u < 0.12 ? 3 : u < 0.22 ? 1 : u < 0.34 ? 2 : u < 0.44 ? 1 : 0; el.beat.className = 'b' + i + (S.beat.loud > 1 ? ' loud' : ''); if (i === 3 && S.beatI !== 3) cue('chHeart', undefined, undefined, 0.3 * S.beat.loud); S.beatI = i; }
    if (PA.Knack) PA.Knack.update(t, el);
  }
  // 遊戲畫面最上層：頭旁邊的小動作、地上的東西、散落的牌
  function over(g, cam, vw, vh) {
    var t = now(), i, q, e, f, x, y; S.view = view(cam); for (i = 0; i < S.junk.length; i++) { q = S.junk[i]; if (q.k >= 0) { g.fillStyle = 'rgba(8,6,12,0.4)'; g.fillRect(Math.round(q.x) - 6, Math.round(q.y) + 5, 13, 3); g.drawImage(pic(A.icon(q.k)), Math.round(q.x) - 8, Math.round(q.y) - 9); } else g.drawImage(pic(PA.PitArt.mini(-1)), Math.round(q.x) - 6, Math.round(q.y) - 9); }
    for (i = 0; i < S.scraps.length; i++) { q = S.scraps[i]; f = Math.floor((t - q.t) / 0.09); if (q.no) { if (f < 14 && f & 2) { g.fillStyle = '#ffe9b0'; PA.FX.pring(g, Math.round(q.x), Math.round(q.y), 12 + (f >> 1)); } continue; } g.drawImage(pic(A.scrap(Math.min(5, f))), Math.round(q.x) - 22, Math.round(q.y) - 14); if (f < 8) { g.fillStyle = f & 1 ? '#ff3b46' : '#ffd34d'; PA.FX.pring(g, Math.round(q.x), Math.round(q.y), 8 + f * 5); } }
    for (i = 0; i < S.tells.length; i++) { q = S.tells[i]; e = pos(q.id); if (!e || !e.alive || t - q.t > R.blame.window) continue; x = Math.round(e.x); y = Math.round(e.y); if (t - q.t < lasts(q)) { f = frameOf(q, t); if (q.z > 1) x += Math.floor(t * 20) & 1; g.fillStyle = INK; g.fillRect(x + 9, y - 15, 3, 2); g.fillRect(x + 7, y - 13, 3, 2); g.drawImage(pic(A.tell(q.c, f)), x + 11, y - 35); } if (!pit().open && Math.floor(t * 4) & 1) { g.fillStyle = '#8a7446'; PA.FX.pring(g, x, y + 6, 11); } }
    if (S.ch && S.ch.v && (e = pos(S.ch.v))) { x = Math.round(e.x); y = Math.round(e.y) - 32; g.fillStyle = INK; g.fillRect(x - 5, y - 2, 11, 6); g.fillStyle = '#fdf8ec'; g.fillRect(x - 4, y - 1, 9, 4); g.fillStyle = INK; g.fillRect(x - 1 + (Math.floor(t * 1.5) % 3 - 1), y - 1, 3, 4); }
    if (S.mate && t < S.mate.until && (e = pos(S.mate.id))) { g.fillStyle = '#b6ffe8'; PA.FX.pring(g, Math.round(e.x), Math.round(e.y) + 6, 12 + (Math.floor(t * 4) & 1)); } if (PA.Knack) PA.Knack.over(g, cam, vw, vh, t);
  }
  function view(cam) { var c = document.getElementById('game') || document.querySelector('#stage canvas'), r = c && c.getBoundingClientRect ? c.getBoundingClientRect() : null; return r ? { left: r.left, top: r.top, k: r.width / ((PA.View && PA.View.w) || PA.CFG.VIEW_W), x: cam.x, y: cam.y } : null; }
  function reset() { S.ch = null; S.tells = []; S.game = null; S.down = null; S.scraps = []; S.junk = []; S.beat = null; S.hint = null; S.asked = ''; S.mate = null; S.dazed = 0; close(); if (el) { ['susp', 'open', 'ask', 'beat', 'gameB', 'who'].forEach(function (k) { el[k].classList.add('hidden'); }); } if (PA.Knack) PA.Knack.reset(); }

  api = PA.Cheat = { state: S, sync: sync, event: event, mount: mount, seat: seat, update: update, over: over, reset: reset, show: show, close: close, choose: choose, start: start, release: release, person: person, rows: rows, send: send, cue: cue, toast: toast, who: who, pos: pos, mk: mk, btn: btn, text: text, cv: cv, now: now, touchy: touchy, left: left, LACK: LACK, card: card, el: function () { return el; } };
})();
