/*
 * PIXEL ARENA - 賭局的畫面與操作（V0.56 第 6 批，PA.Pit）
 *
 * 規則和賠率在 shared/gamble.js，協定在 server/gamble.js、casinoperk.js、patrons.js 開頭；像素圖在 pitart.js，每一種玩法的場景在 pitscene.js。
 * 瀏覽器只送「我要做什麼」，籌碼、信用、結果全部以伺服器送來的為準；這裡算的「押中會拿回多少」只是給人看的。
 *
 *   casino.js   快照的 cz → sync()；腳邊按 F 能做什麼 → prompt()；每一幀 → update()、ground()、over()、overlay()
 *   net.js      快照的 gt（桌子）、gm（老虎機）、hr（賽馬）→ net()；坐著、騎馬的時候不能動 → frozen()
 *   game.js     G 開頭的事件 → event()；N 鍵 → card()
 * 面板一次只開一個：table 賭桌／slot 老虎機／race 投注單／menu 選單／card 會員卡。Esc 或 F 離開。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, G = PA.GAMBLE, GM = G.GAMES, R = G.RULES, SEEN = 'pa_pit_seen', el = null, ui = null, api;
  var S = { z: {}, rank: {}, gt: null, at: 0, prev: null, gm: null, gmAt: 0, reel: null, hr: null, start: 0, amt: {}, open: null, menu: null, how: loadSeen(), pick: -1, calls: {}, says: {}, fly: [], spin: {}, toastAt: 0, invite: null, kind: '', from: null, big: 0, lastNet: 0, raise: 0 };
  function N() { return PA.Net; }
  function now() { return performance.now() / 1000; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function chips() { return PA.CasinoLaw ? PA.CasinoLaw.state.chips : 0; }
  function lv() { return PA.Casino.state.lv; }
  function rank(i) { return G.tierName(i); }
  function cap() { return G.cap(lv()); }
  function say(s, c) { if (PA.HUD) PA.HUD.toast(s, c || '#ffe9b0'); }
  function bad(s) { say(s, '#ff9a9e'); cue('deny'); }
  function cue(n, x, y, v, a) { if (PA.CasinoSound && PA.CasinoSound.cue) PA.CasinoSound.cue(n, x, y, v, a); }
  function send() { var a = ['g'].concat(Array.prototype.slice.call(arguments)); N().casino(a); }
  function num(n) { return n === Infinity ? '沒有上限' : String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ','); }
  function loadSeen() { try { return JSON.parse(localStorage.getItem(SEEN) || '{}') || {}; } catch (e) { return {}; } }
  function saveSeen() { try { localStorage.setItem(SEEN, JSON.stringify(S.how)); } catch (e) { /* 無痕模式：不存 */ } }
  function who(id) { var r = N().roster[id]; if (id === N().myId) return '你'; return !r ? '客人' : r.npc ? '夢魘 ' + PA.CHARACTERS.at(r.ch).name : r.name; }
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }
  function btn(parent, label, f, cls) { var b = mk('button', cls || '', parent, label); b.type = 'button'; b.addEventListener('mousedown', function (e) { e.stopPropagation(); }); b.addEventListener('touchstart', function (e) { e.stopPropagation(); }); b.addEventListener('click', function (e) { e.stopPropagation(); if (!b.disabled) f(b); }); return b; }
  function pic(o) { if (o.cv) return o.cv; var c = document.createElement('canvas'), g, im; c.width = o.w; c.height = o.h; g = c.getContext('2d'); im = g.createImageData(o.w, o.h); im.data.set(o.d); g.putImageData(im, 0, 0); return (o.cv = c); }

  // ================================================================== 快照
  // cz：自己的信用、卡片…；w 的第三欄 = 每個人胸前的卡是第幾級
  function sync(q) { var i, z = S.z, was = z.cr; S.z = q; if (was !== undefined && q.cr > was) S.gain = { n: q.cr - was, t: now() }; if (q.d) { S.rank = {}; for (i = 0; q.w && i < q.w.length; i++) if (q.w[i][2]) S.rank[q.w[i][0]] = q.w[i][2]; } PA.Casino.state.mood = q.at || 0; }
  function net(s) {
    var t = now(), tick = s.t / PA.CFG.TICK_RATE;
    if (s.hr) { S.hr = s.hr; S.start = tick + s.hr.u; if (PA.CasinoCrowd && PA.CasinoCrowd.feed) PA.CasinoCrowd.feed({ n: s.hr.n, start: S.start, hs: s.hr.h, look: s.hr.l, seed: s.hr.r ? s.hr.r[0] : 0, order: s.hr.r && s.hr.r[1] || null, seed2: s.hr.r && s.hr.r[2] || 0, run: !!s.hr.r }); }
    if (s.gt === 0) { S.gt = null; S.gm = null; S.reel = null; if (S.open === 'table' || S.open === 'slot') hide(); }
    else if (s.gt) { S.prev = S.gt; S.gt = s.gt; S.at = t; S.gm = null; if (S.open !== 'table' || S.kind !== s.gt.g + s.gt.i) show('table'); fresh(S.prev, S.gt); }
    if (s.gm) { S.gt = null; if (s.gm.r) S.reel = { r: s.gm.r, k: s.gm.k, at: t, u: s.gm.u, late: s.gm.late }; S.gm = s.gm; S.gmAt = t; if (S.open !== 'slot') show('slot'); if (s.gm.r) { S.reel.old = S.shown || [0, 0, 0]; S.shown = s.gm.r; cue('reel'); } }
  }
  function left(v) { return Math.max(0, (v || S.gt).u - (now() - S.at)); }
  // 桌子的樣子變了：該發出的聲音、贏了的籌碼
  function fresh(a, b) {
    if (!a || a.i !== b.i) return; if (b.ph !== a.ph) { S.phAt = now(); if (b.ph === 'spin') cue(GM[b.g].dice ? 'shake' : 'spinw'); if (b.ph === 'cards' || b.ph === 'cmp') cue('card'); S.pick = -1; }
    if (b.w > 0 && a.w === undefined) { S.pile = { n: b.w, t: now() }; cue('chips'); }
    if (b.ph === 'show' && a.ph !== 'show' && b.s) b.s.forEach(function (q) { if (q[1] === N().myId && q[4] > 0) { S.pile = { n: q[4], t: now() }; cue('chips'); } });
    if (b.r && !a.r && (b.g === 'chain' || b.g === 'last')) cue('dice'); if (b.t !== a.t && b.t === b.me && b.me >= 0) cue('tick'); var n = function (v) { var k = 0; (v.d || []).forEach(function () { k++; }); (v.s || []).forEach(function (q) { if (q[3] && q[3].forEach) q[3].forEach(function (h) { k += h[0].length; }); }); return k + (v.bo ? v.bo.length : 0); }; if (n(b) > n(a)) cue('card');
  }

  // ================================================================== 事件
  var WHY = { 1: function (n) { return '籌碼不夠' + (n ? '，要 ' + num(n) : ''); }, 2: function (n) { return '超過你的等級上限（每局最多 ' + num(n) + '）'; }, 3: function (n) { return '這一格最少要押 ' + num(n); }, 4: function () { return '沒有空位了'; }, 5: function (n) { return '要「' + rank(n) + '」以上的會員才能坐這一桌'; }, 6: function () { return '已經停止下注了'; }, 7: function () { return '這一桌只讓受邀的人坐'; }, 8: function () { return '不能這樣'; }, 9: function () { return '遊客不能下注，先到大廳的櫃檯註冊'; }, 10: function () { return '現在不行'; }, 12: function (n) { return '這一桌最多可能輸 ' + num(n) + '，身上的籌碼不夠'; }, 13: function (n) { return n ? '已經邀請了附近的 ' + n + ' 個人' : '附近沒有可以邀請的人'; }, 15: function (n) { return n === 2 ? '時機剛好！' : n ? '還可以' : '太早或太晚了'; } };
  var SAY = {
    1: function () { return '這個服務還在準備'; }, 2: function () { return '武器寄放好了，不會不小心拔出來'; }, 3: function () { return '武器拿回來了'; }, 4: function (n) { return '喝了熱紅酒，生命 +' + n; }, 5: function (n) { return '冰咖啡：' + n + ' 秒內走得比較快'; }, 6: function () { return '你請大家喝了一杯，工作人員都記得你'; }, 7: function (n) { return '要「' + rank(n) + '」以上的會員'; }, 8: function (n) { return '籌碼不夠，要 ' + num(n); },
    9: function (n) { return '「今天是 ' + (n + 1) + ' 號最有精神。」'; }, 10: function () { return '「現在沒有哪一台在針對誰。」'; }, 11: function (n) { if (n < 0) return '「有一位客人，坐到哪一台都會被盯上。」'; var m = C.machines[n]; if (m) PA.Casino.setDest(m.x, m.y); return '「有一台不太對勁。」地上的箭頭會帶你過去'; }, 12: function (n) { var d = C.doors[n]; if (d) PA.Casino.setDest(d.leafBox.x + d.leafBox.w / 2, d.leafBox.y + d.leafBox.h / 2 + 24); return '「等一下，' + (C.byId[d.a] || {}).name + '那扇員工門會沒關好。」'; },
    13: function (n) { return '「' + (Math.floor(n / 10) + 1) + ' 號今天的狀態' + G.FORM[n % 10] + '。」'; }, 14: function (n) { return (n + 1) + ' 號剛才已經問過了'; }, 15: function (n) { return num(n) + ' 籌碼放進保管箱'; }, 16: function (n) { return '從保管箱拿出 ' + num(n) + ' 籌碼'; }, 17: function (n) { return '一位警衛會跟著你 ' + Math.round(n / 60) + ' 分鐘'; }, 18: function () { return '現在調不出人手'; }, 19: function () { return '拿到證據了！可以私下找經理，或當眾公開（按 N）'; }, 20: function () { return '動手拆開機器，別被看到……'; }, 21: function () { return '這台很正常，什麼都沒找到'; }, 22: function (n) { return '經理給了你 ' + n + ' 籌碼，請你別說出去'; }, 23: function () { return '「我認得你。出去。」'; }, 24: function () { return '要在有客人的地方公開'; }, 25: function (n) { return '坐下來休息，每秒回復 ' + n + ' 生命'; }, 26: function () { return '站起來了'; }, 27: function (n) { return n ? '會員卡別回胸前了' : '會員卡收起來了，別人當你是遊客'; }, 28: function () { return '你還沒有會員卡'; },
    29: function () { return '騎上去了！開跑後看節奏按 F 催馬'; }, 30: function () { return '現在不能下場'; }, 32: function () { return '太遠了'; }, 33: function () { return '警衛去請他離開了'; }, 34: function () { return '警衛相信你，已經過去處理'; }, 35: function (n) { return '警衛不相信你' + (n ? '，信用 −' + num(n) : ''); }, 36: function (n) { return '監視器的紀錄出來了，你誣賴了人：信用 −' + num(n); }, 37: function () { return '紀錄還你清白，罰金退還'; }, 38: function () { return '警衛口頭警告你一次'; }, 39: function () { return '紅寶石會員：這一次抵銷了'; }, 40: function () { return '警衛當作沒看到'; }, 41: function (n) { return '搶走別人的籌碼：信用 −' + num(n); }, 43: function () { return '現在不行，等一下再說'; }, 45: function () { return '紀錄都很乾淨，沒看到做局'; }, 49: function () { return '馬伕走開了，等一下才會回來'; }, 50: function () { return '「這一場我不收錢。」'; }, 51: function (n) { return '幫忙刷馬……站著別動，' + n + ' 秒'; }, 52: function (n) { return '「' + (Math.floor(n / 10) + 1) + ' 號今天的狀態' + G.FORM[n % 10] + '。謝了。」'; }, 46: function (n) { return '出千被抓到了：信用 −' + num(n); }, 47: function () { return '翻找監視紀錄……'; }
  };
  var GOOD = { 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 9: 1, 11: 1, 12: 1, 13: 1, 15: 1, 16: 1, 17: 1, 19: 1, 22: 1, 25: 1, 26: 1, 27: 1, 29: 1, 33: 1, 34: 1, 37: 1, 39: 1, 40: 1, 20: 1, 47: 1, 10: 1, 51: 1, 52: 1 };
  function event(e) {
    var k = e[0], me = e[1] === N().myId, t = now(), x, q; if (PA.Cheat && PA.Cheat.event(e)) return true;      // V0.57：出千、抓千
    if (k === 'GX') { if (WHY[e[2]]) { x = WHY[e[2]](e[3]); if (e[2] === 13 || (e[2] === 15 && e[3])) say(x); else bad(x); } return true; }
    if (k === 'GN') { if (e[2] === 42) { broke(e[3]); return true; } if (SAY[e[2]]) { x = SAY[e[2]](e[3]); if (GOOD[e[2]]) say(x, e[2] === 19 ? '#8fffb0' : '#ffe9b0'); else bad(x); } if (e[2] === 15 || e[2] === 16 || e[2] === 22) cue('cash'); if (e[2] === 4 || e[2] === 5 || e[2] === 6) cue('drink'); if (S.open === 'card') card(true); return true; }
    if (k === 'GQ') { if (e[2] === 80) show('race'); else { S.menu = { kind: ['coat', 'bar', 'intel', 'groom', 'vault', 'guard', 'boss', 'loan', 'fence'][e[2]], data: e[3] }; show('menu'); } return true; }
    if (k === 'GU') { level(e[1], e[2], e[3], me); return true; }
    if (k === 'GI') { S.invite = { by: e[2], t: e[3], n: e[4], until: t + 12 }; cue('tick'); return true; }
    if (k === 'GK') { S.menu = { kind: 'pink' }; show('menu'); cue('fan', undefined, undefined, 0.3, 9); return true; }
    if (k === 'GW') { fly(e, me); return true; }
    if (k === 'GR') { q = C.tables[e[1]]; if (e[2] === -1) { S.spin[e[1]] = { t: t, out: null }; return true; } S.spin[e[1]] = { t: t, out: e[2] }; x = GM[q.game]; if (x.call) S.calls[e[1]] = { s: x.call(e[2]), until: t + 3.4, quiet: x.quiet }; else if (q.game === 'jack') S.calls[e[1]] = { s: e[2][1] ? '莊家黑傑克' : e[2][0] > 21 ? '莊家爆了' : '莊家 ' + e[2][0] + ' 點', until: t + 3 }; else if (q.game === 'race') S.calls[e[1]] = { s: '第一名 ' + (e[2][0] + 1) + ' 號，第二名 ' + (e[2][1] + 1) + ' 號！', until: t + 6 }; else if (e[2][0]) S.calls[e[1]] = { s: who(e[2][0]) + '贏了 ' + num(e[2][1]), until: t + 3 }; return true; }
    if (k === 'GS') { q = N().roster[e[1]]; S.says[e[1]] = { s: PA.CasinoTalk.patron(q ? PA.CHARACTERS.at(q.ch).id : '', e[4], Math.random()), until: t + 3.2 }; return true; }
    if (k === 'GJ') { if (e[2] >= 0) cue('chips'); return true; }
    if (k === 'GZ') { if (!me) { q = C.machines[e[2]]; if (q && e[4]) cue('reel', q.x, q.y, 0.16); } return true; }
    if (k === 'GE') { if (PA.CasinoCrowd.gather) PA.CasinoCrowd.gather(e[2], e[3], 2); cue('bell', e[2], e[3], 0.5); cue('coins', e[2], e[3], 0.5); if (PA.Nook) PA.Nook.jackpot(t); say(who(e[1]) + '開出了頭獎！', '#ffd34d'); return true; }
    if (k === 'GF') { if (me) say('服務生送來一杯免費飲料，生命 +10', '#ffe9b0'); cue('glass', e[2], e[3], 0.3); S.tray = { x: e[2], y: e[3], t: t }; return true; }
    if (k === 'GP') { if (PA.CasinoCrowd.uproar) PA.CasinoCrowd.uproar(e[2], e[3]); cue('boo', e[2], e[3], 0.6); say((me ? '你' : who(e[1])) + '公開了做局的證據！賭場等級升到 ' + e[4], '#ffb84d'); return true; }
    if (k === 'GB') { cue('bell', undefined, undefined, 0.12); if (S.open === 'race') hide(); if (S.hr && S.hr.b) say('開跑了！', '#ffd34d'); return true; }
    if (k === 'GA') { if (e[2] === N().myId) say(e[3] === 2 ? who(e[1]) + '誣賴你的事被揭穿了' : who(e[1]) + '向警衛指控了你', e[3] === 2 ? '#8fffb0' : '#ff9a9e'); return true; }
    return false;
  }
  // 升級：全場響鈴，等級越高越隆重
  function level(id, n, up, me) {
    var nm = me ? '你' : who(id), row = N().roster[id]; if (!up) { if (me) { bad('信用不夠了，降到「' + rank(n) + '」，原本的卡片被收回'); cue('clunk'); } return; }
    cue('fan', undefined, undefined, me ? 0.4 : row && row.npc && n < 6 ? 0.07 : 0.16 + n * 0.02, n); if (me) { S.party = { t: now(), n: n }; if (PA.CasinoLaw.card) PA.CasinoLaw.card(n, '每局最多可以下注 ' + num(G.cap(n)) + '。新開放：' + G.TIERS[n].open + '。'); if (PA.FX && n >= 4) PA.FX.shake(2 + n * 0.3, 0.3); }
    else if (!(row && row.npc) || n >= 5) { if (PA.HUD) PA.HUD.toast(nm + ' 升上「' + rank(n) + '」會員', n >= 7 ? '#ffd34d' : '#ffe9b0'); } var q = pos(id); if (q && n >= 3) { S.rise = S.rise || []; S.rise.push({ x: q.x, y: q.y, id: id, n: n, t: now() }); if (PA.CasinoCrowd.gather && n >= 5) PA.CasinoCrowd.gather(q.x, q.y, n >= 8 ? 2 : 1); }
  }
  function pos(id) { var l = PA.Game && PA.Game.state && PA.Game.state.ents, i; for (i = 0; l && i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  // 贏了：籌碼從桌子飛到面前堆起來；大獎時附近的客人圍過來
  function fly(e, me) { var t = now(), n = Math.min(14, 3 + Math.floor(Math.log(e[4] + 1) * 1.4)); S.fly.push({ x: e[2], y: e[3], n: n, v: e[4], big: e[5], t: t, id: e[1] }); if (S.fly.length > 12) S.fly.shift(); if (me) { cue(e[5] ? 'coins' : 'cash'); if (e[5]) say((e[5] === 2 ? '頭獎！' : '大贏！') + '＋' + num(e[4]), '#ffd34d'); } else cue('chips', e[2], e[3], 0.3); if (e[5] && PA.CasinoCrowd.gather) PA.CasinoCrowd.gather(e[2], e[3], e[5]); }
  function broke(n) { S.menu = { kind: 'broke', data: n }; show('menu'); }

  // ================================================================== 面板的外框
  function build() {
    if (el) return el; var stage = document.getElementById('stage'), hud = document.getElementById('hud'); if (!stage || !hud) return null; el = {}; el.root = mk('div', 'hidden', stage); el.root.id = 'pit'; el.win = mk('div', 'pt-win panel', el.root); var h = mk('div', 'pt-top', el.win); el.title = mk('b', '', h, ''); el.sub = mk('span', 'pt-sub', h, ''); el.clock = mk('div', 'pt-clock', h); el.bar = mk('i', '', el.clock); el.sec = mk('em', '', el.clock, ''); el.signB = btn(h, '說明牌', function () { sign(); }); el.x = btn(h, '離開', leave, 'pt-x');
    el.view = mk('div', 'pt-view', el.win); el.scene = mk('canvas', '', el.view); el.scene.width = 320; el.scene.height = 112; el.call = mk('div', 'pt-call', el.view, ''); el.how = mk('div', 'pt-how hidden', el.view); el.seats = mk('div', 'pt-seats', el.win); el.body = mk('div', 'pt-body', el.win); el.foot = mk('div', 'pt-foot', el.win);
    ['mousedown', 'mouseup', 'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'click'].forEach(function (n) { el.root.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'contextmenu') e.preventDefault(); }, { passive: n !== 'contextmenu' }); });
    el.scene.addEventListener('click', function (e) { e.stopPropagation(); var r = el.scene.getBoundingClientRect(); if (ui && ui.tap) ui.tap((e.clientX - r.left) / r.width * 320, (e.clientY - r.top) / r.height * 112); });
    el.race = mk('div', 'panel hidden', hud); el.race.id = 'pit-race'; el.ask = mk('div', 'panel hidden', hud); el.ask.id = 'pit-ask'; el.askT = mk('span', '', el.ask, ''); el.askB = btn(el.ask, '過去看看', function () { var q = S.invite; S.invite = null; if (q) { var d = C.tables[q.t]; PA.Casino.setDest(d.seats[0].x, d.seats[0].y); say('地上的箭頭會帶你過去'); } });
    if (PA.Cheat) PA.Cheat.mount(el); window.addEventListener('keydown', key, true); return el;      // 出千的選單先收按鍵：它疊在賭桌上面，不然空白鍵、數字鍵會先被賭桌拿走
  }
  // 面板開著的時候按鍵歸它；按過的不會再傳給遊戲
  function key(e) {
    if (!S.open || PA.Casino.mapOpen || now() - S.openAt < 0.02) return; var t = e.target, c = e.code; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return; var used = true, m;
    if (c === 'Escape' || c === 'KeyF' || (c === 'KeyN' && S.open === 'card')) leave(); else if (c === 'Space' || c === 'Enter' || c === 'NumpadEnter') { if (e.repeat && S.open !== 'slot') used = true; else if (!el.how.classList.contains('hidden')) closeHow(); else if (ui && ui.main) ui.main(); } else if ((m = /^(?:Digit|Numpad)([1-9])$/.exec(c)) && ui && ui.digit) ui.digit(+m[1] - 1); else used = S.open === 'table' || S.open === 'slot' ? /^(Key[QECRGVX]|Arrow|Key[WASD])/.test(c) : false;
    if (used) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  }
  function leave() { if (!S.open) return; if (S.open === 'table' || S.open === 'slot') send('up'); hide(); }
  function hide() { S.open = null; S.kind = ''; ui = null; if (el) el.root.classList.add('hidden'); }
  function show(what) {
    if (!build() || (PA.CasinoLaw && PA.CasinoLaw.state.held)) return; S.open = what; S.openAt = now(); S.kind = what === 'table' ? S.gt.g + S.gt.i : what; ['seats', 'body', 'foot'].forEach(function (k) { el[k].textContent = ''; el[k].className = 'pt-' + k; }); el.call.textContent = ''; el.how.classList.add('hidden'); el.root.className = 'k-' + (what === 'table' ? GM[S.gt.g].kind + ' g-' + S.gt.g : what); el.view.classList.toggle('hidden', what === 'race' || what === 'menu' || what === 'card'); el.clock.classList.toggle('hidden', what === 'slot' || what === 'menu' || what === 'card'); el.signB.classList.toggle('hidden', what === 'menu' || what === 'card');
    var me = PA.Casino.state.me; S.from = me ? { x: me.x, y: me.y } : null; S.pick = -1; S.phAt = now(); S.pile = null; if (PA.Casino.mapOpen) PA.Casino.close(); ui = what === 'table' ? table(S.gt) : what === 'slot' ? slot() : what === 'race' ? race() : what === 'menu' ? menu() : card(); if (!ui) { hide(); return; } el.root.classList.remove('hidden');
    var g = what === 'table' ? S.gt.g : what === 'slot' ? 'slots' : what === 'race' ? 'race' : ''; if (g && !S.how[g]) sign(true);
  }
  // 說明牌：第一次坐下先看三句話以內的說明，可以跳過；之後按「說明牌」看賠率
  function sign(first) { var id = S.open === 'table' ? S.gt.g : S.open === 'slot' ? 'slots' : 'race', g = GM[id], h = el.how, l; if (!first && !h.classList.contains('hidden')) { closeHow(); return; } h.textContent = ''; mk('b', '', h, g.name + '怎麼玩'); g.how.forEach(function (s) { mk('p', '', h, s); }); if (g.odds) { l = mk('div', 'pt-odds', h); g.odds.forEach(function (q) { var r = mk('span', '', l); mk('em', '', r, q[0]); mk('i', '', r, q[1]); }); } btn(h, first ? '知道了，開始' : '關起來', closeHow, 'pt-go'); el.view.classList.remove('hidden'); h.classList.remove('hidden'); S.how[id] = 1; saveSeen(); }
  function closeHow() { el.how.classList.add('hidden'); el.view.classList.toggle('hidden', S.open === 'race'); }
  // 整張面板是不是變了（只有真的變了才重畫 DOM）
  function sig(box, s) { if (box.sig === s) return false; box.sig = s; return true; }

  // ================================================================== 下注鈕：最低、一半、全押、重複上一局，和每次押多少
  function room(used) { return Math.max(0, Math.min(cap() - used, chips())); }
  function steps(n, up) { var k = Math.pow(10, Math.floor(Math.log(Math.max(1, n)) / Math.LN10 + 1e-9)), m = n / k, l = [1, 2, 5, 10], i; if (up) { for (i = 0; i < 4; i++) if (l[i] > m + 1e-9) return l[i] * k; return 20 * k; } for (i = 3; i >= 0; i--) if (l[i] < m - 1e-9) return l[i] * k; return Math.max(1, k / 2); }
  function betBar(parent, min, used, o) {
    var B = { min: min }, r = mk('div', 'pt-bet', parent), id = o.id; function get() { var n = S.amt[id] || min; return Math.max(min, n); } function set(n) { S.amt[id] = Math.max(min, Math.round(n)); draw(); }
    btn(r, '最低', function () { set(min); }); btn(r, '一半', function () { set(Math.floor(Math.min(cap(), chips()) / 2)); }); btn(r, '全押', function () { set(room(used())); }, 'hot'); if (o.again) btn(r, '重複上一局', o.again); var q = mk('span', 'pt-amt', r); btn(q, '−', function () { set(steps(get(), false)); }); B.n = mk('b', '', q, ''); btn(q, '+', function () { set(steps(get(), true)); }); if (o.clear) btn(r, '收回', o.clear); if (o.ready) B.ok = btn(r, '不用等了', o.ready, 'pt-go'); B.info = mk('span', 'pt-info', r, '');
    function draw() { var n = Math.min(get(), Math.max(min, room(used()))); text(B.n, num(n)); text(B.info, '這一局押了 ' + num(used()) + '／' + num(cap()) + '，身上 ' + num(chips())); } B.get = function () { return Math.min(get(), Math.max(min, room(used()))); }; B.draw = draw; draw(); return B;
  }

  // ================================================================== 賭桌
  function table(v) { var g = GM[v.g]; text(el.title, g.name); return (g.kind === 'spots' ? spots : g.kind === 'jack' ? jack : versus)(v, g); }
  function subOf(v, g) { var d = C.tables[v.i]; return rank(d.lv) + '桌　最低 ' + num(v.st || v.min) + '　你每局最多 ' + num(cap()) + (v.dl ? '　荷官：' + DEALER[v.dl] : ''); }
  var DEALER = ['照班表', '艾琳', '老何', '茉莉', '啞巴湯姆', '薇拉'];
  function seatRow(v, f) { var s = JSON.stringify(v.s) + v.t + v.ph + (v.q ? JSON.stringify(v.q) : '') + (v.c ? v.c.join() : '') + (v.ok && v.ok.join ? v.ok.join() : ''); if (!sig(el.seats, s)) return; el.seats.textContent = ''; v.s.forEach(function (q) { var n = mk('span', (q[1] === N().myId ? 'me ' : '') + (v.t === q[0] ? 'turn ' : '') + (f.cls ? f.cls(q) : ''), el.seats), lvl = S.rank[q[1]]; if (lvl) { var c = mk('canvas', '', n); c.width = 13; c.height = 9; c.getContext('2d').drawImage(PA.Casino.cardImg(lvl), 0, 0); } mk('b', '', n, who(q[1])); mk('em', '', n, f.text(q)); if (PA.Cheat) PA.Cheat.seat(n, q[1], q[0]); });      // V0.57：點座位列上的人 = 盯著他、指認
    }
  // 對莊家的桌子共用：荷官（鑽石以上可以指定）
  function dealerBox(parent) { if (lv() < R.dealer.lv) return; var b = btn(parent, '指定荷官', function () { send('who', ((S.gt.dl || 0) + 1) % 6); }, 'pt-small'); b.title = '鑽石以上會員'; }

  function spots(v, g) {
    var U = {}, grid = mk('div', 'pt-grid', el.body), cells = [], used = function () { var n = 0; (S.gt && S.gt.b || []).forEach(function (q) { n += q[1]; }); return n; }, bar;
    function cell(s) { var b = btn(grid, '', function () { if (S.gt.ph !== 'bet') { bad('等下一局再押'); return; } var n = bar.get(); if (room(used()) < v.min) { bad(chips() < v.min ? '籌碼不夠了' : '這一局已經押到上限了'); return; } send('b', s.i, n); if (s.num !== undefined) S.lastSpot = s.num; }, 'pt-spot s-' + s.id + (s.num !== undefined ? ' ' + (s.num === 0 || s.num === 37 ? 'zero' : G.isRed(s.num, g.top) ? 'red' : 'black') : '')); if (s.pip) { var c = mk('canvas', '', b); c.width = 15 * s.k + s.k - 1; c.height = 15; for (var i = 0; i < s.k; i++) c.getContext('2d').drawImage(pic(PA.PitArt.die(s.pip)), i * 16, 0); } else mk('b', '', b, s.name); if (s.num === undefined || g.id === 'mini' && !s.num) mk('i', '', b, (s.note ? s.note + '　' : '') + s.pay + ':1'); b.mine = mk('u', 'hidden', b, ''); b.other = mk('s', 'hidden', b, ''); if (s.num !== undefined && g.top === 36) { b.style.gridColumn = s.num === 0 || s.num === 37 ? '1' : String(1 + Math.ceil(s.num / 3)); b.style.gridRow = s.num === 37 ? '1' : s.num === 0 ? (g.wheel.length > 37 ? '2 / span 2' : '1 / span 3') : String(3 - (s.num - 1) % 3); } cells[s.i] = b; return b; }      // 桌布的排法：三個一直排
    g.spots.forEach(cell); bar = betBar(el.foot, v.min, used, { id: v.g, again: function () { send('r'); }, clear: function () { send('x'); }, ready: function () { send('k'); } }); dealerBox(el.foot);
    U.main = function () { send('k'); }; U.digit = function (i) { if (cells[i] && g.spots.length <= 9) cells[i].click(); };
    U.draw = function (w) {
      var b = {}, o = {}, back, hit = w.ph === 'pay' || (w.ph === 'spin' && left(w) < 0.35), wait; (w.b || []).forEach(function (q) { b[q[0]] = q[1]; }); (w.o || []).forEach(function (q) { o[q[0]] = q[1]; }); bar.draw(); bar.ok.classList.toggle('on', !!w.ok); bar.ok.disabled = !w.b || w.ph !== 'bet' || !!w.ok; wait = w.ph !== 'bet'; el.body.classList.toggle('shut', wait);
      cells.forEach(function (c, i) { c.mine.classList.toggle('hidden', !b[i]); if (b[i]) text(c.mine, num(b[i])); c.other.classList.toggle('hidden', !o[i]); if (o[i]) text(c.other, num(o[i])); back = hit && w.r !== undefined ? g.back(i, w.r) : 0; c.classList.toggle('hit', back >= 1); c.classList.toggle('half', back > 0 && back < 1); });
      seatRow(w, { text: function (q) { return q[2] ? '押 ' + num(q[2]) : w.ph === 'bet' ? '還沒押' : '這局沒押'; } });
      text(el.call, w.ph === 'bet' ? (w.b ? '' : '請下注') : hit && w.r !== undefined ? g.call(w.r) + (w.ph === 'pay' && w.w !== undefined ? (w.w > 0 ? '　你拿回 ' + num(w.w) : '　你沒有押中') : '') : '停止下注');
    }; return U;
  }

  function jack(v) {
    var U = {}, used = function () { var m = mine(S.gt); return m ? m[2] : 0; }, bar = betBar(el.foot, v.min, function () { return S.gt && S.gt.ph === 'bet' ? used() : 0; }, { id: 'jack', again: function () { send('r'); }, clear: function () { send('x'); }, ready: function () { send('k'); } }), acts = mk('div', 'pt-acts', el.body), B = {}; dealerBox(el.foot);
    function mine(w) { return w && w.s.filter(function (q) { return q[0] === w.me; })[0]; } B.bet = btn(acts, '下注', function () { send('b', 0, bar.get()); }, 'pt-go'); [['h', '要牌'], ['s', '停牌'], ['d', '加倍'], ['p', '分牌']].forEach(function (q) { B[q[0]] = btn(acts, q[1], function () { send(q[0]); }); });
    U.main = function () { if (S.gt.ph === 'bet') { if (used()) send('k'); else B.bet.click(); } else B.h.click(); }; U.digit = function (i) { var b = B['hsdp'[i]]; if (b) b.click(); };
    U.draw = function (w) { var m = mine(w), my = w.ph === 'play' && w.t === w.me, h = my && m && m[3][w.k], s = ''; bar.draw(); el.foot.classList.toggle('dim', w.ph !== 'bet'); bar.ok.disabled = w.ph !== 'bet' || !used() || !!w.ok; B.bet.classList.toggle('hidden', w.ph !== 'bet'); text(B.bet, used() ? '再加 ' + num(bar.get()) : '下注 ' + num(bar.get())); ['h', 's', 'd', 'p'].forEach(function (k) { B[k].classList.toggle('hidden', w.ph === 'bet'); B[k].disabled = !my || (k === 'd' && !(w.can & 1)) || (k === 'p' && !(w.can & 2)); });
      if (w.ph === 'bet') s = used() ? '' : '請下注'; else if (my) s = '輪到你：' + (h ? pts(h[0]) : '') + ' 點'; else if (w.ph === 'play') s = '輪到' + who((w.s.filter(function (q) { return q[0] === w.t; })[0] || [])[1]); else if (w.ph === 'house') s = '莊家補牌'; else if (w.ph === 'pay') s = '莊家 ' + (G.points(w.d).n > 21 ? '爆了' : G.points(w.d).n + ' 點') + (w.w !== undefined ? (w.w > 0 ? '　你拿回 ' + num(w.w) : '　你輸了') : ''); text(el.call, s); seatRow(w, { text: function (q) { return q[3].length ? q[3].map(function (a) { return pts(a[0]) + (a[3] >= 0 ? (a[3] > 1 ? '贏' : a[3] === 1 ? '平' : '輸') : ''); }).join('、') + '（' + num(q[2]) + '）' : q[2] ? '押 ' + num(q[2]) : '還沒押'; } }); }; return U;
  }
  function pts(c) { var p = G.points(c); return G.isJack(c) ? 'BJ' : p.n > 21 ? '爆' : String(p.n); }

  // 玩家對賭：加入、開桌、輪到你的動作
  function versus(v, g) {
    var U = {}, B = {}, acts = mk('div', 'pt-acts', el.body), extra = mk('div', 'pt-extra', el.body), host = mk('div', 'pt-bet', el.foot), k = g.kind, bidN = 1, bidF = 6;
    function meRow(w) { return w.s.filter(function (q) { return q[0] === w.me; })[0]; } B.join = btn(acts, '加入', function () { send('join', meRow(S.gt)[2] & 1 ? 0 : 1); }, 'pt-go');
    if (k === 'chain' || k === 'last') B.roll = btn(acts, '擲骰子', function () { send('roll'); }, 'pt-go');
    if (k === 'bluff') { var q = mk('span', 'pt-amt', acts); btn(q, '−', function () { bidN = Math.max(1, bidN - 1); }); B.n = mk('b', '', q, ''); btn(q, '+', function () { bidN++; }); B.f = mk('span', 'pt-faces', acts); [2, 3, 4, 5, 6].forEach(function (f) { var b = btn(B.f, '', function () { bidF = f; }); mk('canvas', '', b).width = 15; b.lastChild.height = 15; b.lastChild.getContext('2d').drawImage(pic(PA.PitArt.die(f)), 0, 0); b.f = f; }); B.bid = btn(acts, '喊', function () { send('bid', bidN, bidF); }, 'pt-go'); B.open = btn(acts, '不信，開！', function () { send('open'); }, 'hot'); }
    if (k === 'thirteen') { B.auto = btn(acts, '自動排牌', function () { S.pick = -1; send('auto'); }); B.ok = btn(acts, '排好了', function () { send('ok'); }, 'pt-go'); B.kinds = mk('span', 'pt-info', acts, ''); U.tap = function (x, y) { tap13(x, y); }; }
    if (k === 'holdem') { B.fold = btn(acts, '棄牌', function () { send('fold'); }); B.call = btn(acts, '跟注', function () { send('call'); }, 'pt-go'); B.amt = mk('span', 'pt-amt', acts); btn(B.amt, '−', function () { S.raise = Math.max(S.gt.more, S.raise - S.gt.st); }); B.to = mk('b', '', B.amt, ''); btn(B.amt, '+', function () { S.raise = Math.min(S.gt.max, S.raise + S.gt.st); }); B.half = btn(acts, '半池', function () { S.raise = Math.min(S.gt.max, Math.max(S.gt.more, S.gt.hi + Math.floor(S.gt.pot / 2))); }); B.raise = btn(acts, '加注', function () { send('raise', S.raise); }); B.all = btn(acts, '全押', function () { send('all'); }, 'hot'); var tl = mk('span', 'pt-tell', extra, '裝個小動作：'); ['摸籌碼', '停頓一下', '多看一眼牌'].forEach(function (s, i) { btn(tl, s, function () { send('tell', i); }, 'pt-small'); }); }
    // 自己開桌（青金以上）
    if (lv() >= R.host.lv) { mk('span', 'pt-info', host, '自己開桌：'); btn(host, '一份少一點', function () { stake(false); }); btn(host, '一份多一點', function () { stake(true); }); btn(host, '邀請附近的人', function () { send('ask'); }); B.lock = btn(host, '只讓邀請的人坐', function () { send('lock', S.gt.lk ? 0 : 1); }); } else mk('span', 'pt-info', host, '「' + rank(R.host.lv) + '」以上的會員可以自己開桌、決定一份多少、邀請朋友');
    function stake(up) { var n = S.gt.st, m = C.tables[S.gt.i].min || g.min, top = Math.floor(cap() / g.worst); n = up ? Math.min(top, steps(n, true)) : Math.max(m, steps(n, false)); if (n !== S.gt.st) send('stake', n); }
    U.main = function () { var w = S.gt, m = meRow(w); if (w.ph === 'wait' || w.ph === 'ready' || w.ph === 'show') { if (!(m[2] & 1)) send('join', 1); return; } if (B.roll) send('roll'); else if (k === 'bluff') B.bid.click(); else if (k === 'thirteen') B.ok.click(); else if (k === 'holdem') B.call.click(); };
    U.draw = function (w) {
      var m = meRow(w) || [], inn = m[2] & 2, out = m[2] & 4, wait = w.ph === 'wait' || w.ph === 'ready' || w.ph === 'show', my = w.t === w.me && inn, s = '', q; B.join.classList.toggle('hidden', !wait); B.join.classList.toggle('on', !!(m[2] & 1)); text(B.join, m[2] & 1 ? '下一局會加入（再按一次取消）' : '加入，一份 ' + num(w.st) + (w.worst > w.st ? '（最多輸 ' + num(w.worst) + '）' : '')); extra.classList.toggle('hidden', wait || !inn || !!out); host.classList.toggle('hidden', !wait); if (B.lock) { B.lock.classList.toggle('on', !!w.lk); }
      if (B.roll) { q = w.ph === 'roll' && inn && !out && (k === 'chain' ? my : w.pl.indexOf(w.me) >= 0 && w.ok.indexOf(w.me) < 0); B.roll.classList.toggle('hidden', wait || !inn); B.roll.disabled = !q; }
      if (k === 'bluff') { ['n', 'f', 'bid', 'open'].forEach(function (a) { (a === 'n' ? B.n.parentNode : B[a]).classList.toggle('hidden', wait || !inn || !!out); }); if (!wait) { if (w.bid && !G.higher([bidN, bidF], w.bid)) bidN = bidF > w.bid[1] ? w.bid[0] : w.bid[0] + 1; bidN = Math.min(w.all, bidN); text(B.n, bidN + ' 個'); B.f.childNodes.forEach(function (b) { b.classList.toggle('on', b.f === bidF); }); B.bid.disabled = !my || (w.bid && !G.higher([bidN, bidF], w.bid)); B.open.disabled = !my || !w.bid; } }
      if (k === 'thirteen') { q = w.ph === 'set' && inn && w.ok.indexOf(w.me) < 0; B.auto.classList.toggle('hidden', w.ph !== 'set' || !inn); B.ok.classList.toggle('hidden', w.ph !== 'set' || !inn); B.auto.disabled = !q; B.ok.disabled = !q || !!w.bad; text(B.kinds, w.my && w.ph === 'set' ? '前 ' + G.kindOf(G.three(w.my[0])) + '／中 ' + G.kindOf(G.five(w.my[1])) + '／後 ' + G.kindOf(G.five(w.my[2])) + (w.bad ? '　後面要比前面大' : '') + (q ? '　點兩張牌交換' : '') : ''); }
      if (k === 'holdem') { var a = w.q && w.q.filter(function (x) { return x[0] === w.me; })[0], need = a ? w.hi - a[2] : 0; ['fold', 'call', 'amt', 'half', 'raise', 'all'].forEach(function (x) { B[x].classList.toggle('hidden', wait || !inn || !a || a[3] === 1); B[x].disabled = !my; }); if (a) { if (S.raise < w.more || S.raise > w.max || S.rk !== w.n + '.' + w.str) { S.raise = w.more; S.rk = w.n + '.' + w.str; } text(B.call, need > 0 ? '跟 ' + num(Math.min(need, a[1])) : '過牌'); text(B.to, num(S.raise)); text(B.raise, S.raise >= w.max ? '加到全押' : '加到 ' + num(S.raise)); B.raise.disabled = !my || w.max <= w.hi; } }
      if (w.ph === 'wait') s = m[2] & 1 ? '等人加入……夢魘會過來補位' : '按「加入」開始'; else if (w.ph === 'ready') s = '快開始了'; else if (w.ph === 'show') { q = w.s.filter(function (x) { return x[4] > 0; }).sort(function (x, y) { return y[4] - x[4]; })[0]; s = q ? who(q[1]) + '拿走 ' + num(q[4]) : ''; if (m[4] > 0 && q[1] !== N().myId) s += '　你拿回 ' + num(m[4]); if (k === 'thirteen' && inn === 0 && w.r) { q = w.r.filter(function (x) { return x[0] === w.me; })[0]; if (q) s = q[2] > 0 ? '你贏了 ' + q[2] + ' 份' : q[2] < 0 ? '你輸了 ' + -q[2] + ' 份' : '不輸不贏'; } }
      else if (k === 'chain') s = w.ph === 'seen' ? w.r[0] + w.r[1] + ' 點' + (w.r[0] + w.r[1] >= w.bar ? '，過關' : '，出局！') : (my ? '輪到你' : '輪到' + who(rowOf(w, w.t)[1])) + (w.bar ? '，要 ' + w.bar + ' 點以上' : '，隨便幾點都行'); else if (k === 'last') { if (w.ph === 'seen') { q = Math.min.apply(null, w.r.map(function (x) { return x[1] + x[2]; })); a = w.r.filter(function (x) { return x[1] + x[2] === q; }); s = a.length > 1 ? '最低 ' + q + ' 點平手，重擲' : who(rowOf(w, a[0][0])[1]) + ' ' + q + ' 點，出局'; } else s = w.pl.indexOf(w.me) >= 0 ? '擲吧！' : '他們重擲'; }
      else if (k === 'bluff') s = w.ph === 'open' ? '開：全場有 ' + w.r[0] + ' 個，' + who(rowOf(w, w.r[1])[1]) + '少一顆' : (w.bid ? who(rowOf(w, w.by)[1]) + '喊 ' + w.bid[0] + ' 個 ' + w.bid[1] + '。' : '') + (my ? '輪到你' : '輪到' + who(rowOf(w, w.t)[1])); else if (k === 'thirteen') s = w.ph === 'set' ? (w.ok.indexOf(w.me) >= 0 ? '等其他人排好' : '') : '比牌'; else if (k === 'holdem') s = w.ph === 'cards' ? '攤牌' + (w.win ? '：' + w.win.map(function (x) { return who(rowOf(w, x)[1]); }).join('、') + '贏' + (w.my && w.win.indexOf(w.me) >= 0 ? '，' + G.kindOf(G.best(w.my.concat(w.bo))) : '') : '') : my ? '輪到你' + (w.my && w.bo.length ? '（' + G.kindOf(G.best(w.my.concat(w.bo))) + '）' : '') : w.t >= 0 ? '輪到' + who(rowOf(w, w.t)[1]) : ''; text(el.call, s);
      seatRow(w, { cls: function (x) { return x[2] & 4 || foldOf(w, x[0]) ? 'out' : ''; }, text: function (x) { if (wait) return x[4] ? '拿回 ' + num(x[4]) : x[2] & 1 ? '準備好了' : '看看而已'; if (!(x[2] & 2)) return '下一局'; if (x[2] & 4) return '出局'; if (k === 'bluff') { q = (w.c.filter(function (y) { return y[0] === x[0]; })[0] || [0, 0])[1]; return q + ' 顆'; } if (k === 'holdem') { q = w.q.filter(function (y) { return y[0] === x[0]; })[0]; return q ? (q[4] || '') + (q[3] === 1 ? '' : '　剩 ' + num(q[1])) + (q[5] ? '　' + ['摸了摸籌碼', '停頓了一下', '看牌看了很久'][q[5] - 1] : '') : ''; } if (k === 'thirteen') return w.ok && w.ok.indexOf(x[0]) >= 0 ? '排好了' : '排牌中'; return '放了 ' + num(x[3]); } });
    }; return U;
  }
  function rowOf(w, i) { return w.s.filter(function (q) { return q[0] === i; })[0] || [i, 0]; }
  function foldOf(w, i) { var q = w.q && w.q.filter(function (x) { return x[0] === i; })[0]; return q && q[3] === 1; }
  // 十三張：點一張、再點一張，兩張交換
  function tap13(x, y) { var w = S.gt, i = PA.PitScene.hit13(x, y), l, a; if (i < 0 || !w.my || w.ph !== 'set' || w.ok.indexOf(w.me) >= 0) return; cue('card'); if (S.pick < 0) { S.pick = i; return; } if (S.pick !== i) { l = w.my[0].concat(w.my[1], w.my[2]); a = l[i]; l[i] = l[S.pick]; l[S.pick] = a; send('set', l); w.my = [l.slice(0, 3), l.slice(3, 8), l.slice(8, 13)]; } S.pick = -1; }

  // ================================================================== 老虎機
  function slot() {
    text(el.title, '老虎機'); var U = {}, r = mk('div', 'pt-acts', el.body), B = [], o = mk('div', 'pt-odds flat', el.body), q; S.stake = S.stake || 5; GM.slots.odds.forEach(function (a) { var n = mk('span', '', o); mk('em', '', n, a[0]); mk('i', '', n, a[1]); }); GM.slots.stakes.forEach(function (n) { var b = btn(r, '投 ' + n, function () { S.stake = n; }); b.n = n; B.push(b); }); U.go = btn(r, '拉！', function () { U.main(); }, 'pt-go big'); q = btn(el.foot, '拆開機器看看', function () { N().casino(['m', 91, 1]); }, 'pt-small'); q.title = '要花 4 秒，被警衛看到算犯規'; U.info = mk('span', 'pt-info', el.foot, '');
    U.busy = function () { return S.reel && now() - S.reel.at < S.reel.u; }; U.main = function () { if (U.busy()) return; if (chips() < S.stake) { bad('籌碼不夠了'); return; } if (S.stake > cap()) { bad('超過你的等級上限'); return; } send('spin', S.stake); }; U.digit = function (i) { if (B[i]) B[i].click(); };
    U.draw = function () { var busy = U.busy(), z = S.reel; B.forEach(function (b) { b.classList.toggle('on', b.n === S.stake); b.disabled = b.n > cap(); }); U.go.disabled = busy || chips() < S.stake; text(U.go, busy ? '轉動中' : '拉！投 ' + S.stake + (touchy() ? '' : '（空白鍵）')); text(U.info, '身上 ' + num(chips()) + ' 籌碼'); text(el.sub, '最低 5'); text(el.call, busy || !z ? '' : z.k >= 200 ? '頭獎！拿回 ' + z.k + ' 倍' : z.k ? '中了，拿回 ' + z.k + ' 倍' : z.r[0] === z.r[1] ? '差一點……' : ''); if (!busy && z && !z.done) { z.done = true; if (z.k) S.pile = { n: z.k * S.stake, t: now() }; } }; return U;
  }

  // ================================================================== 賽馬的投注單
  var SILK = ['#e8404a', '#3d7fe0', '#f2c94c', '#38b06a', '#a35ae0', '#ff8a3a'];
  function stars(n) { return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function race() {
    text(el.title, '賽馬'); var U = {}, T = mk('div', 'pt-horses', el.body), P = mk('div', 'pt-pairs', el.body), cells = [], names = [], used = function () { var n = 0; (S.hr && S.hr.b || []).forEach(function (q) { n += q[1]; }); return n; }, min = GM.race.min, bar, n = -1; if (!S.hr) return null;
    function cell(p, i, cls) { var b = btn(p, '', function () { if (room(used()) < min) { bad(chips() < min ? '籌碼不夠了' : '這一場已經押到上限了'); return; } send('race', i, bar.get()); }, 'pt-spot ' + (cls || '')); b.l = mk('b', '', b, ''); b.o = mk('i', '', b, ''); b.mine = mk('u', 'hidden', b, ''); cells[i] = b; return b; }
    ['馬', '腳力', '耐力', '脾氣', '獨贏', '位置'].forEach(function (s) { mk('span', 'hd', T, s); }); for (var k = 0; k < 6; k++) { var m = mk('span', 'nm', T), c = mk('i', '', m); c.style.background = SILK[k]; names[k] = { n: mk('b', '', m, ''), t: mk('em', '', m, '') }; names[k].a = mk('span', '', T, ''); names[k].b = mk('span', '', T, ''); names[k].c = mk('span', '', T, ''); cell(T, k); cell(T, 6 + k); }
    mk('span', 'hd', P, '連贏：押中前兩名是哪兩匹'); G.PAIRS.forEach(function (q, i) { cell(P, 12 + i, 'pair'); text(cells[12 + i].l, (q[0] + 1) + '-' + (q[1] + 1)); }); bar = betBar(el.foot, min, used, { id: 'race', clear: function () { send('race', -1); } });
    U.draw = function () { var w = S.hr, b = {}, t = S.start - PA.Casino.state.ct, i; if (w.r) { text(el.call, ''); } (w.b || []).forEach(function (q) { b[q[0]] = q; }); bar.draw(); text(el.sub, '第 ' + w.n + ' 場　最低 ' + min + '　你每場最多 ' + num(cap())); el.body.classList.toggle('shut', t < G.RACE.shut || !!w.r); for (i = 0; i < cells.length; i++) { text(cells[i].o, w.o[i].toFixed(1) + ' 倍'); cells[i].mine.classList.toggle('hidden', !b[i]); if (b[i]) text(cells[i].mine, num(b[i][1])); } var tip = {}; (w.t || []).forEach(function (q) { tip[q[0]] = q[1]; }); for (i = 0; i < 6; i++) { text(names[i].n, (i + 1) + ' ' + G.HORSES[w.h[i][0]]); text(names[i].t, (w.j && w.j[0] === i ? '杜拉罕騎' : '') + (tip[i] !== undefined ? '　狀態' + G.FORM[tip[i] + 2] : '')); text(names[i].a, stars(w.h[i][1])); text(names[i].b, stars(w.h[i][2])); text(names[i].c, stars(w.h[i][3])); } void n; };
    return U;
  }
  // 賽馬場的小看板：倒數、目前名次、自己押了什麼
  function board() {
    var w = S.hr, A0 = PA.Casino.state.area, me = PA.Casino.state.me, on = w && me && !S.open && (A0 && A0.id === 'track' || (w.b && w.r)), t, l, s, i; el.race.classList.toggle('hidden', !on); if (!on) return; t = S.start - PA.Casino.state.ct; if (!w.r) s = ['第 ' + w.n + ' 場 ' + (t > 0 ? Math.floor(t / 60) + ':' + ('0' + Math.floor(t % 60)).slice(-2) + ' 後開跑' : '準備開跑')]; else { l = [0, 1, 2, 3, 4, 5].map(function (k) { return [PA.CasinoCrowd.laps(k, PA.Casino.state.ct), k]; }).sort(function (a, b) { return b[0] - a[0]; }); if (w.r[1] && -t > G.RACE.run) l = w.r[1].map(function (k) { return [0, k]; }); s = [-t > G.RACE.run ? '結果' : '第 ' + Math.min(3, Math.floor(l[0][0]) + 1) + ' 圈', l.map(function (q) { return (q[1] + 1) + ' ' + G.HORSES[w.h[q[1]][0]]; }).join('　')]; i = PA.CasinoCrowd.trouble && PA.CasinoCrowd.trouble(PA.Casino.state.ct); if (i) s.push((i.a + 1) + ' 號' + (i.kind === 0 ? '失蹄！' : i.kind === 1 ? '和 ' + (i.b + 1) + ' 號撞在一起！' : '突然加速！')); }
    if (w.b) s.push('你押了 ' + w.b.map(function (q) { var o = G.raceSpot(q[0]); return (o.t === 'win' ? (o.a + 1) + ' 號獨贏' : o.t === 'place' ? (o.a + 1) + ' 號位置' : (o.a + 1) + '-' + (o.b + 1) + ' 連贏') + ' ' + num(q[1]); }).join('、')); if (w.w) s.push(w.w[2] > 0 ? '你拿回 ' + num(w.w[2]) : '沒有押中'); s = s.join('\n'); if (sig(el.race, s)) { el.race.textContent = ''; s.split('\n').forEach(function (q, k) { mk(k ? 'p' : 'b', '', el.race, q); }); }
  }

  // ================================================================== 服務的選單
  // 最上面是那個人說的話：第一次是照會員等級的那一句，之後每打開一次換一句；升了一階又從招呼開始（台詞在 casinotalk.js）
  var TALKER = { coat: '衣帽間', bar: '酒保', intel: '情報販子', groom: '馬伕', vault: '警衛長', boss: '經理', loan: '放貸人', fence: '舊貨商', pawn: '放貸人', tailor: '裁縫', doctor: '醫生', ring: '場主' }, told = {};
  function voice(kind, node) {
    var W = PA.CasinoCrowd, st = PA.Casino.state, q = W && W.talker && (kind === 'guard' || TALKER[kind]) ? W.talker(TALKER[kind], st.me) : null, s, key; if (!q || !PA.CasinoTalk) return null; key = q.key + '.' + PA.CasinoTalk.tier(lv());
    s = PA.CasinoTalk.say(q.role, lv() + (PA.Knack ? PA.Knack.airs() : 0), told[key] || 0, q, st.mood || 0); told[key] = (told[key] || 0) + 1; if (!node) { node = mk('p', 'pt-say', el.body); mk('b', '', node); mk('span', '', node); } text(node.children[0], q.name); text(node.children[1], s.charAt(0) === '（' ? s : '「' + s + '」'); return node;
  }
  function menu() {
    var M = S.menu, L = PA.CasinoLaw.state, z = S.z, U = { opts: [] }, law = N().mode.casino.law, d = M.data, k = { coat: 0, bar: 1, intel: 2, groom: 3, vault: 4, guard: 5, boss: 6, loan: 7, fence: 8 }[M.kind]; el.sub.textContent = '';
    function opt(label, note, f, off) { var b = btn(el.body, '', function () { f(); }, 'pt-opt'); mk('b', '', b, (touchy() ? '' : (U.opts.length + 1) + '　') + label); if (note) mk('i', '', b, note); b.disabled = !!off; U.opts.push(b); } function pickI(i, a) { return function () { N().casino(a === undefined ? ['m', k, i] : ['m', k, i, a]); hide(); }; } function p(s) { mk('p', '', el.body, s); } function title(s, c) { text(el.title, s); if (c) text(el.sub, c); }
    var said = M.kind === 'boss' && d[0] ? null : voice(M.kind); if (M.nook || M.lounge) { if (!(M.lounge ? PA.Lounge : PA.Nook).menu(M, { opt: opt, p: p, title: title, hide: hide })) return null; opt('離開', '', hide); U.digit = function (i) { if (U.opts[i]) U.opts[i].click(); }; U.main = function () {}; U.draw = function () {}; return U; }      // V0.58
    if (M.kind === 'coat') { title('衣帽間'); opt('換裝（' + law.dress + ' 籌碼）', law.dressed + ' 秒內警衛認不出你', pickI(0), d[1] || L.chips < law.dress); opt(d[0] ? '領回武器' : '寄放武器', d[0] ? '' : '寄放之後按攻擊鍵不會把武器拔出來', pickI(1), lv() < R.coat.lv); }
    else if (M.kind === 'bar') { title('吧台', '身上 ' + num(L.chips)); R.drinks.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 籌碼）', q.note, pickI(i), L.chips < q.cost); }); if (PA.Nook) PA.Nook.treats({ opt: opt, hide: hide }); }
    else if (M.kind === 'intel') { title('情報販子', '身上 ' + num(L.chips)); R.intel.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 籌碼）', '', pickI(i), L.chips < q.cost); }); }
    else if (M.kind === 'groom') { title('馬廄'); p(d[1] ? '「這一場我不收錢。真想知道的話，幫我刷馬 ' + PA.CHEAT.RULES.groom.brush + ' 秒。」一場最多問兩匹。' : '想知道哪一匹今天的狀態？一匹 ' + R.tip + ' 籌碼，一場最多問兩匹。'); (S.hr ? S.hr.h : []).forEach(function (h, i) { opt((d[1] ? '刷 ' : '') + (i + 1) + ' 號 ' + G.HORSES[h[0]], '', pickI(d[1] ? 2 : 0, i), !d[1] && L.chips < R.tip || !!S.hr.r); }); if (!d[1]) p('打聽消息也算內幕下注，別讓人看到你塞錢。'); if (d[0]) opt('下場騎馬', '杜拉罕限定。騎最不被看好的那一匹；這一場不能下注', pickI(1)); }
    else if (M.kind === 'vault') { title('保管箱', '箱子裡 ' + num(d[0])); opt('全部存進去（' + num(L.chips) + '）', '倒下的時候不會掉，離場時照樣算進淨賺', pickI(0), !d[1] || !L.chips); opt('全部拿出來', '', pickI(1), !d[0]); opt('雇用警衛（' + num(R.hire.cost) + ' 籌碼）', '跟著你 ' + Math.round(R.hire.last / 60) + ' 分鐘，有人打你他會出手', pickI(2), lv() < R.hire.lv || L.chips < R.hire.cost); if (!d[1]) p('要「' + rank(R.box.lv) + '」以上的會員才能用。'); }
    else if (M.kind === 'guard') { title('警衛'); if (d[0].length) p('要指控誰？警衛會先相信等級高的人；誣賴別人被揭穿會扣信用。'); else p('有人出千、搶劫，可以找警衛指控。現在附近沒有別人。'); d[0].forEach(function (id) { opt('指控 ' + who(id), S.rank[id] ? rank(S.rank[id]) : '遊客', pickI(0, id)); }); (d[1] || []).forEach(function (id) { opt('請 ' + who(id) + ' 出去', '黃金以上會員', pickI(1, id)); }); if (said) opt('再聊幾句', '', function () { voice('guard', said); }); }
    else if (M.kind === 'boss') { title('經理'); p(d[0] ? '「您手上那份東西，我們可以談談。」' : '拿得出做局的證據，他才肯談。'); opt('交出證據，拿 ' + R.rig.settle + ' 籌碼', '答應他不說出去，之後就不能公開了', pickI(0), !d[0]); }
    else if (M.kind === 'loan') { title('放貸人'); opt('借錢', '還在準備', pickI(0), true); opt('打工還債', '還在準備', pickI(1), true); opt('抵押東西', '還在準備', pickI(2), true); }
    else if (M.kind === 'fence') { title('舊貨商', '身上 ' + num(L.chips) + '　口袋 ' + (PA.Cheat && PA.Cheat.state.ch && PA.Cheat.state.ch.b || []).length + '／' + PA.CHEAT.RULES.bag); p('走大門進去的時候，守門人有時候會搜口袋。'); PA.CHEAT.TOOLS.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 籌碼）', q.note, function () { N().casino(['h', 'buy', i]); hide(); }, L.chips < q.cost); }); }      // V0.57
    else if (M.kind === 'broke') { title('籌碼用完了'); p('不會出局，隨時可以繼續逛。'); p('走回大門離場、再進一次場，會重新拿到 ' + d + ' 籌碼；會員等級和信用都還在。'); opt('帶我去大門', '地上會出現箭頭', function () { PA.Casino.setDest(C.front[1].x, C.front[1].y - 60); hide(); }); opt('把技能押給放貸人', '後巷口的典當行，馬上拿到籌碼', function () { var n = C.npcs.filter(function (q) { return q.name === '放貸人'; })[0]; PA.Casino.setDest(n.x + 20, n.y + 24); hide(); }); }
    else if (M.kind === 'pink') { title('老闆的邀請'); p('一只粉色耳釘放在絲絨墊上，沒有署名。'); p('戴上它，今晚你就是粉鑽：下注沒有上限，女神之間的門會為你打開。全場只有一位，離場就要還回去。'); opt('戴上耳釘', '', function () { N().casino(['m', 90, 1]); hide(); }); opt('不用了，謝謝', '', function () { N().casino(['m', 90, 0]); hide(); }); }
    else return null; opt('離開', '', hide); U.digit = function (i) { if (U.opts[i]) U.opts[i].click(); }; U.main = function () {}; U.draw = function () {}; void z; return U;
  }

  // ================================================================== 會員卡（N）：信用、下一級、待遇；收起來；證據；試走
  function card(redraw) {
    if (redraw && S.open !== 'card') return null; if (redraw) { el.body.textContent = ''; el.foot.textContent = ''; } var U = { digit: null, main: function () {} }, z = S.z, b = z.ba || 0, L = PA.CasinoLaw.state, T = G.TIERS, h = mk('div', 'pt-card', el.body), c = mk('canvas', '', h), i = mk('div', '', h), n = lv() === 11 ? 11 : b, nx; c.width = 13; c.height = 9; c.getContext('2d').drawImage(PA.Casino.cardImg(n), 0, 0); text(el.title, '會員卡'); text(el.sub, z.hd ? '收起來了' : '別在胸前，大家都看得到'); mk('b', '', i, n ? rank(n) + '會員' : '遊客（還沒註冊）'); mk('p', '', i, T[n].card + '。每局最多下注 ' + num(n ? G.cap(n) : 0) + '。');
    if (b > 0 && b < G.TOP) { nx = T[b + 1]; var q = mk('div', 'pt-prog', i), f = mk('i', '', q); f.style.width = Math.min(100, (z.cr - T[b].credit) / (nx.credit - T[b].credit) * 100) + '%'; mk('p', '', i, '信用 ' + num(z.cr) + '，離「' + nx.name + '」還差 ' + num(Math.max(0, nx.credit - z.cr))); } else if (b) mk('p', '', i, '信用 ' + num(z.cr) + '。再上去只有老闆能邀請。'); else mk('p', '', i, '到大廳左下角的櫃檯付 50 籌碼註冊。');
    var l = mk('div', 'pt-tiers', el.body); for (var k = 1; k <= 11; k++) { var r = mk('div', k <= n ? 'got' : k === n + 1 ? 'next' : '', l), d = mk('canvas', '', r); d.width = 13; d.height = 9; d.getContext('2d').drawImage(PA.Casino.cardImg(k), 0, 0); mk('b', '', r, T[k].name); mk('em', '', r, k === 1 ? '註冊' : k === 11 ? '老闆邀請' : num(T[k].credit)); mk('i', '', r, k === 11 ? '無上限' : num(T[k].max)); mk('span', '', r, T[k].open); }
    var s = []; if (L.best) s.push('最高淨賺 ' + num(L.best[0]) + '，一共淨賺 ' + num(L.best[1])); if (z.bx) s.push('保管箱 ' + num(z.bx)); if (z.dt) s.push('欠債 ' + num(z.dt)); if (z.nd) s.push('這台伺服器沒有資料庫：等級只在這次連線有效，離開就沒了'); if (z.gd) s.push('經理記恨你'); s.forEach(function (x) { mk('p', 'pt-info', el.body, x); }); if (PA.Nook) PA.Nook.card(el.body, { mk: mk, btn: btn, hide: hide }); if (PA.Lounge) PA.Lounge.card(el.body, { mk: mk });
    if (b) btn(el.foot, z.hd ? '把卡片別回胸前' : '把卡片收起來', function () { N().casino(['card', z.hd ? 1 : 0]); }); if (z.pf) { btn(el.foot, '當眾公開做局的證據', function () { N().casino(['m', 91, 0]); hide(); }, 'hot'); mk('span', 'pt-info', el.foot, '或拿去經理室私下談'); }
    if (PA.Casino.state.test) { var x = mk('span', 'pt-test', el.foot, '試走用（正式版不會有）：'); [1000, 100000, 5000000].forEach(function (v) { btn(x, '+' + num(v), function () { N().casino(['cash', v]); }, 'pt-small'); }); } U.at = z.cr + '.' + b + (z.hd || '') + (z.pf || '') + (z.bx || 0); U.draw = function () { var y = S.z; if (y.cr + '.' + y.ba + (y.hd || '') + (y.pf || '') + (y.bx || 0) !== U.at) ui = card(true); }; return U;
  }
  function toggleCard() { if (S.open === 'card') hide(); else if (!S.open && playing()) show('card'); }
  function playing() { return PA.Casino && PA.Casino.playing(); }

  // ================================================================== 腳邊的提示、每一幀
  function prompt(u, k) {
    var t = u.table, m; if (frozen() || S.open) return null;
    if (u.kind === 'table') { m = GM[t.game]; return lv() < 1 ? m.name + '：遊客不能下注，先去櫃檯註冊' : lv() < t.lv ? m.name + '（要「' + rank(t.lv) + '」以上的會員）' : k + '坐下玩' + m.name + '（最低 ' + num(t.min || m.min) + '）'; }
    if (u.kind === 'slot') return lv() < 1 ? '老虎機：遊客不能下注，先去櫃檯註冊' : k + '玩老虎機（最低 5）'; if (u.kind === 'race') return lv() < t.lv ? '賽馬（要「' + rank(t.lv) + '」以上的會員）' : k + '看投注單'; if (u.kind === 'rest') return lv() >= R.rest.lv ? k + '坐下休息，每秒回復 ' + R.rest.heal + ' 生命' : null; if (u.kind === 'watch') return k + '翻監視紀錄';
    return { bar: k + '點酒', intel: k + '打聽消息', groom: k + '問馬的狀態', vault: k + '保管箱、雇用警衛', boss: k + '和經理談談', loan: k + '借錢、打工、抵押', fence: k + '看看舊貨' }[u.kind] || null;
  }
  function guardPrompt(me, k) { var L = PA.CasinoLaw && PA.CasinoLaw.state, i, e, l = PA.Game.state.ents; if (!L || L.jail || L.held || frozen() || S.open || !PA.Casino.state.area || PA.Casino.state.area.gate === undefined || PA.Casino.state.area.id === 'yard') return null; for (i = 0; l && i < l.length; i++) { e = l[i]; if (e.alive && L.guards[e.id] && L.guards[e.id].mood !== 1 && Math.hypot(e.x - me.x, e.y - me.y) < 44) return k + '和警衛說話'; } return null; }
  function frozen() { return !!(S.gt || S.gm || S.riding || PA.Lounge && PA.Lounge.frozen()); }
  function update(dt, t, me) {
    if (!build()) return; var v = S.gt, tm = now(), q, w, id; if (PA.CasinoLaw.state.held && S.open) hide(); S.riding = !!(me && PA.CasinoLaw.state.flags[me.id] & 64);
    if (S.open === 'table' && v) { q = left(v); w = v.ph === 'bet' ? (GM[v.g].bet || R.bet) : v.ph === 'set' ? 60 : v.ph === 'ready' ? 6 : v.ph === 'roll' ? 8 : R.think; el.clock.classList.toggle('hidden', !v.u || ['bet', 'play', 'turn', 'set', 'roll', 'ready'].indexOf(v.ph) < 0); el.bar.style.width = Math.max(0, Math.min(100, q / w * 100)) + '%'; text(el.sec, String(Math.ceil(q))); el.clock.classList.toggle('low', q < 4); text(el.sub, subOf(v, GM[v.g])); }
    else if (S.open === 'race' && S.hr) { q = Math.max(0, S.start - G.RACE.shut - PA.Casino.state.ct); el.bar.style.width = Math.min(100, q / (G.RACE.every - G.RACE.run) * 100) + '%'; text(el.sec, S.hr.r ? '開跑了' : Math.ceil(q) + ''); }
    if (S.open && ui && ui.draw) { ui.draw(v); if ((S.open === 'table' || S.open === 'slot') && PA.PitScene) PA.PitScene.draw(el.scene, S, tm); }
    if ((S.open === 'menu' || S.open === 'race') && S.from && me && Math.hypot(me.x - S.from.x, me.y - S.from.y) > 70 && !(S.menu && (S.menu.kind === 'pink' || S.menu.kind === 'broke'))) hide(); if (!me && S.open) hide(); board();
    q = S.invite && tm < S.invite.until && !S.open; el.ask.classList.toggle('hidden', !q); if (q) text(el.askT, who(S.invite.by) + '邀你玩' + GM[C.tables[S.invite.t].game].name + '，一份 ' + num(S.invite.n)); for (id in S.calls) if (tm > S.calls[id].until) delete S.calls[id]; for (id in S.says) if (tm > S.says[id].until) delete S.says[id]; while (S.fly.length && tm - S.fly[0].t > 4) S.fly.shift(); while (S.rise && S.rise.length && tm - S.rise[0].t > 3) S.rise.shift(); hudLine(); if (PA.Cheat) PA.Cheat.update();
  }
  // 右上角：離下一級還差多少信用
  function hud(box) { if (el && !el.cred) { el.cred = mk('div', 'cz-cred', null); box.insertBefore(el.cred, box.children[2] || null); el.credB = mk('i', '', mk('u', '', el.cred)); el.credT = mk('span', '', el.cred, ''); el.credN = btn(el.cred, touchy() ? '會員' : 'N 會員', function () { toggleCard(); }); el.credN.addEventListener('touchstart', function (e) { e.preventDefault(); toggleCard(); }); } }
  function hudLine() { if (!el.cred || S.z.ba === undefined) return; var z = S.z, b = z.ba, T = G.TIERS, nx = T[b + 1]; el.credB.style.width = (b > 0 && b < G.TOP ? Math.min(100, (z.cr - T[b].credit) / (nx.credit - T[b].credit) * 100) : b >= G.TOP ? 100 : 0) + '%'; text(el.credT, z.hd ? '卡片收起來了' : !b ? '註冊後開始累積信用' : b < G.TOP ? '離' + nx.name + '還差 ' + num(Math.max(0, nx.credit - z.cr)) : '信用 ' + num(z.cr)); }

  // ================================================================== 遊戲畫面上：說明牌、轉盤、籌碼、胸前的卡
  function vis(x, y, cam, vw, vh, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + vw + m && y < cam.y + vh + m; }
  function ground(g, cam, vw, vh) { if (PA.PitScene) PA.PitScene.world(g, cam, vw, vh, S, now()); }
  function over(g, cam, vw, vh, t, ents) {
    var i, j, e, q, u, x, y, A = PA.PitArt, tm = now(), c, k; if (PA.Cheat) PA.Cheat.over(g, cam, vw, vh);
    // 會員卡別在胸前：看人面向哪裡，畫在身體前面的左胸
    for (i = 0; ents && i < ents.length; i++) { e = ents[i]; q = S.rank[e.id]; if (!q || !e.alive || !vis(e.x, e.y, cam, vw, vh, 10)) continue; c = PA.CasinoArt.CARD[q]; x = Math.round(e.x + Math.cos(e.aim) * 5 + Math.sin(e.aim) * 3.4); y = Math.round(e.y + Math.sin(e.aim) * 5 - Math.cos(e.aim) * 3.4); g.fillStyle = '#0e0b12'; g.fillRect(x - 2, y - 2, 5, 4); g.fillStyle = c[0]; g.fillRect(x - 1, y - 1, 3, 2); g.fillStyle = q >= 7 && Math.floor(tm * 2 + e.id) % 5 === 0 ? '#ffffff' : c[1]; g.fillRect(x - 1, y - 1, q === 11 ? 1 : 2, 1); }
    for (i = 0; i < S.fly.length; i++) { q = S.fly[i]; u = tm - q.t; if (!vis(q.x, q.y, cam, vw, vh, 60)) continue; k = A.kindOf(Math.max(1, q.v / 3)); for (j = 0; j < q.n; j++) { var v = u - j * 0.05; if (v < 0) continue; if (v < 0.4) { v /= 0.4; x = q.x + Math.cos(j * 2.4) * 30 * (1 - v); y = q.y - 26 * (1 - v) - Math.sin(v * Math.PI) * 14 + Math.sin(j * 1.7) * 6 * (1 - v); g.drawImage(pic(A.chip(Math.max(0, k - (j & 1)))), Math.round(x) - 5, Math.round(y) - 5); } else if (u < 3.2) g.drawImage(pic(A.stackSide(Math.max(0, k - ((j >> 2) & 1)))), Math.round(q.x) - 18 + (j % 3) * 12, Math.round(q.y) + 12 - Math.floor(j / 3) * 3); } if (q.big && u < 2.4) for (j = 0; j < 18; j++) { v = ((u * 1.3 + j * 0.13) % 1); g.fillStyle = j & 1 ? '#ffe98a' : '#f0b429'; g.fillRect(Math.round(q.x + Math.cos(j * 2.1) * (8 + v * 34)), Math.round(q.y - 6 + Math.sin(j * 2.1) * (6 + v * 22) - Math.sin(v * Math.PI) * 16), 3, j & 2 ? 2 : 3); } }
    // 升級：腳下一圈圈往外的光、往上的光點，等級越高越多
    for (i = 0; S.rise && i < S.rise.length; i++) { q = S.rise[i]; u = tm - q.t; e = pos(q.id); if (e) { q.x = e.x; q.y = e.y; } if (!vis(q.x, q.y, cam, vw, vh, 120)) continue; c = PA.CasinoArt.CARD[q.n]; for (j = 0; j < 1 + (q.n >> 1); j++) { v = u - j * 0.22; if (v < 0 || v > 0.9) continue; g.fillStyle = j & 1 ? '#ffe98a' : c[1]; PA.FX.pring(g, Math.round(q.x), Math.round(q.y + 8), Math.round(8 + v * (30 + q.n * 7))); } for (j = 0; j < q.n * 4; j++) { v = (u * 0.7 + (j * 0.37) % 1) % 1; if (u > 2.4 && v < u - 2.4) continue; g.fillStyle = j % 3 ? c[0] : '#fff6cf'; g.fillRect(Math.round(q.x + Math.sin(j * 5.3) * (6 + q.n * 2.4)), Math.round(q.y + 10 - v * (26 + q.n * 5)), 2, j & 1 ? 3 : 2); } }
    if (S.tray && tm - S.tray.t < 3) { u = tm - S.tray.t; q = S.tray; x = q.x + 26 - Math.min(1, u) * 8 + Math.max(0, u - 2) * 26; PA.CasinoCrowd.man(g, S.trayWho || (S.trayWho = {}), 'waitress', PA.CasinoFolk.at(u < 1 || u > 2 ? 'tray' : 'traystand', Math.floor(u * 6)), u > 2 ? 0 : 4, 'coin', x, q.y + 4); }
  }
  // 荷官報結果、夢魘說話（高解析度那一層）
  function overlay(og, k, cam, w, h) {
    var i, q, d, e, px = Math.max(11, Math.round(k * 3.7)), B = PA.CasinoCrowd.bubble, vw = w / k, vh = h / k; if (S.open === 'table' || S.open === 'slot') return; for (i in S.calls) { q = S.calls[i]; d = C.tables[i]; if (vis(d.x, d.y, cam, vw, vh, 40)) B(og, (d.x - cam.x) * k, ((d.game === 'race' ? d.y - 90 : d.y - d.h / 2 - 28) - cam.y) * k, q.quiet ? Math.round(px * 0.82) : px, '', q.s, 0, w, false); }
    // 夢魘賭客的名字（電腦控制的角色原本不標名字）
    q = PA.Game.state.ents; og.font = '700 ' + Math.max(10, Math.round(k * 2.9)) + 'px "Microsoft JhengHei","Noto Sans TC","PingFang TC",sans-serif'; og.textAlign = 'center'; og.textBaseline = 'alphabetic'; og.lineJoin = 'round'; for (i = 0; q && i < q.length; i++) { e = q[i]; d = N().roster[e.id]; if (!d || !d.npc || !e.alive || PA.CasinoLaw.state.guards[e.id] || !vis(e.x, e.y, cam, vw, vh, 10)) continue; og.lineWidth = Math.max(2, k * 0.8); og.strokeStyle = '#0e0b12'; og.fillStyle = '#c9b8f0'; d = '夢魘 ' + PA.CHARACTERS.at(d.ch).name; og.strokeText(d, (e.x - cam.x) * k, (e.y - 23 - cam.y) * k); og.fillText(d, (e.x - cam.x) * k, (e.y - 23 - cam.y) * k); }
    for (i in S.says) { q = S.says[i]; e = pos(+i); if (e && e.alive && vis(e.x, e.y, cam, vw, vh, 20)) B(og, (e.x - cam.x) * k, (e.y - 24 - cam.y) * k, px, '', q.s, 0, w, false); }
  }
  // 這個位置的荷官正在報結果：平常的台詞先不說
  function calling(x, y) { for (var i in S.calls) if (Math.abs(C.tables[i].x - x) < 60 && Math.abs(C.tables[i].y - y) < 60) return true; return false; }
  function reset() { S.gt = S.gm = S.reel = S.hr = S.invite = S.menu = S.pile = null; S.z = {}; S.rank = {}; S.calls = {}; S.says = {}; S.fly = []; S.rise = []; S.spin = {}; S.riding = false; hide(); if (PA.Cheat) PA.Cheat.reset(); if (el) { el.race.classList.add('hidden'); el.ask.classList.add('hidden'); } }

  api = PA.Pit = { state: S, sync: sync, net: net, event: event, prompt: prompt, guardPrompt: guardPrompt, frozen: frozen, update: update, hud: hud, ground: ground, over: over, overlay: overlay, reset: reset, card: toggleCard, leave: leave, show: show, calling: calling, pic: pic, left: left, num: num, who: who, get open() { return S.open; }, get ui() { return ui; }, el: function () { return el; } };
})();
