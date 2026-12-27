/*
 * PIXEL ARENA - 賭場小東西的操作（V0.58，PA.Nook）：腳邊的提示、H 鍵、選單、打開的紙、口袋、彈琴的小遊戲、拍賣和拳場的看板
 *
 * 規則和協定在 server/nook.js 開頭；位置和時間表在 shared/nook.js；文字在 nooklines.js、紙在 nookpaper.js、場景在 nookscene.js。瀏覽器只送「我要做什麼」。
 *   net.js     快照的 nk／nw／nd → net()
 *   casino.js  腳邊的提示 → scan()、prompt()；每一幀 → update()；ground／over／overlay 交給 nookscene.js
 *   pit.js     選單面板 → menu()；會員卡裡的口袋 → card()
 *   game.js    N 開頭的事件 → event()；input.js 的 H 鍵 → tinker()
 * 同一個地方有兩件事可以做的時候：F 是第一件，H 是第二件；觸控多一顆按鈕。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, N = PA.NOOK, G = PA.GAMBLE, L = PA.NookLines, R = N.RULES, el = null, api, pr = { x: 0, y: 0, text: '', color: '#ffe9b0', act: '' }, NP = null;
  var WORLD = { 1: ['clunk', 0.4], 2: ['munch', 0.4], 3: ['plink', 0.4], 4: ['clunk', 0.25], 5: ['tick', 0.4], 8: ['hushed', 0.3], 9: ['knock', 0.55], 10: ['match', 0.3], 11: ['gong', 0.6], 12: ['cloth', 0.25], 13: ['card', 0.3], 15: ['tick', 0.3], 16: ['creak', 0.45], 17: ['splash', 0.5], 18: ['glass', 0.35], 20: ['gong', 0.6], 21: ['glass', 0.4], 23: ['creak', 0.5], 26: ['gavel', 0.5], 27: ['steps', 0.35], 28: ['cloth', 0.2] };
  function fresh() { return { ct: 0, k: null, w: { a: [0], v: [0] }, d: null, until: {}, busy: {}, words: [], looks: {}, marks: null, near: [], alt: null, paper: null, game: null, jackAt: 0, has: has, wAt: 0 }; }
  var S = fresh();
  function Net() { return PA.Net; }
  function now() { return performance.now() / 1000; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function send() { Net().casino(Array.prototype.slice.call(arguments)); }
  function who(id) { return id > 0 ? (id === (S.w.v || [0])[8] ? '擂台冠軍' : PA.Pit.who(id)) : '別的客人'; }
  function num(n) { return PA.Pit.num(n); }
  function has(id) { return !!S.k && S.k.b.some(function (q) { return q[0] === N.itemAt[id]; }); }
  function H() { return NP || (NP = { who: who, num: num, C: C, G: G, L: L, get ring() { return S.w.v; } }); }
  function cue(n, x, y, v, a) { if (PA.CasinoSound && PA.CasinoSound.cue) PA.CasinoSound.cue(n, x, y, v, a); }
  function toast(q) { if (q && PA.HUD) PA.HUD.toast(q.s, q.c); }
  function ent(id) { var l = PA.Game && PA.Game.state && PA.Game.state.ents, i; for (i = 0; l && i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }

  // ================================================================== 快照
  function net(s) {
    var t = now(), i; if (s.nk) { S.k = s.nk; S.until.m = t + (s.nk.m || 0); S.until.u = t + (s.nk.u || 0); S.kAt = t; }
    if (s.nw) { S.w = s.nw; S.wAt = t; S.looks = {}; for (i = 0; s.nw.l && i < s.nw.l.length; i++) S.looks[s.nw.l[i][0]] = s.nw.l[i][1]; if (!S.w.a) S.w.a = [0]; if (!S.w.v) S.w.v = [0]; }
    if (s.nd !== undefined) S.d = s.nd || null;
  }
  function left(v) { return Math.max(0, v - (now() - S.wAt)); }

  // ================================================================== 腳邊的提示
  function ctx() { return { lv: PA.Casino.state.lv, hatch: S.w.h > 0 && left(S.w.h) > 0, lot: S.w.a[0] === 2, show: S.w.a[0] > 0 }; }
  // 這一幀旁邊按得到的東西；taken = F 已經有別的用途
  function scan(me, taken) { var L0 = PA.CasinoLaw.state; S.near = me && !L0.held && !S.paper && !S.game && !(PA.Pit && (PA.Pit.open || PA.Pit.frozen())) ? N.pick(me.x, me.y, ctx()).filter(function (q) { return !q.lu || !PA.Lounge || (!PA.Lounge.frozen() && PA.Lounge.can(q)); }) : []; S.alt = S.near[taken ? 0 : 1] || null; return S.near; }
  function prompt(me, key) { var q = S.near[0]; if (!q) return null; pr.x = me.x; pr.y = me.y + 32; pr.act = q.act.length > 4 ? '使用' : q.act; pr.text = key + (S.k && S.k.s && /^(sit|pool|wind|nap)$/.test(q.id) ? '站起來' : S.k && S.k.h && q.id === 'hide' ? '出來' : (q.lu && PA.Lounge && PA.Lounge.label(q)) || q.act); return pr; }
  function tinker() { var q = S.alt || S.near[0]; if (S.paper) { close(); return; } if (!S.alt && PA.Lounge && PA.Lounge.share()) return; if (q && PA.Casino.playing()) send('n', q.i); }
  var KIND = { tailor: '找裁縫', doctor: '找醫生', ring: '找場主', oldbar: '走到櫃檯前', loan: '跟放貸人說話', grate: '拉開鐵柵' }, WAY = { vent: '從通風口滑到後巷（回不來）', gvent: '鑽進通風口', sewer: '往上爬', crypt: '推開地窖的門', crypt2: '推開地窖的門', dumb: '鑽進送餐梯', dumb2: '鑽進送餐梯' };
  function useText(u, key) { return u.kind === 'desk' && has('ticket') ? key + '兌現撿到的賭票' : KIND[u.kind] ? key + KIND[u.kind] : null; }

  // ================================================================== 事件
  function event(e, t) {
    var k = e[0], me = e[1] === Net().myId, q; if (k === 'Nw') { PA.NookScene.add(e, t); q = WORLD[e[1]]; if (e[1] === 6) cue(e[5] ? 'claps' : 'boo', e[2], e[3], 0.4); else if (e[1] === 3 && e[5]) cue('coins', e[2], e[3], 0.3); else if (q) cue(q[0], e[2], e[3], q[1], e[1] === 9 ? e[5] : undefined); if (e[1] === 20 || e[1] === 11) { if (PA.CasinoCrowd.gather && e[1] === 20) PA.CasinoCrowd.gather(e[2], e[3], 2); } return true; }
    if (k === 'Nb') { if (e[2]) S.busy[e[1]] = { from: t, until: t + e[2] }; else delete S.busy[e[1]]; return true; } if (!me) return true;
    if (k === 'Nt') { toast(L.say(e[2], e[3], e[4], H())); if (e[2] === 'chill' || e[2] === 'nabbed') cue('hushed', undefined, undefined, 0.5); if (e[2] === 'dream') S.dreamAt = now(); if (e[2] === 'service') cue('knock', undefined, undefined, 0.4); return true; }
    if (k === 'Np') { open(e[2], e[3]); return true; } if (k === 'Ns') { cue('clue', undefined, undefined, 0.3); return true; }
    if (k === 'Nm') { PA.Pit.state.menu = { nook: 1, kind: N.MENUS[e[2]], data: e[3] }; PA.Pit.show('menu'); return true; }
    if (k === 'Nl') { S.marks = { until: now() + e[2], l: e[3] }; return true; } if (k === 'Nq') { piano(e[2], e[3], e[4]); return true; } return true;
  }

  // ================================================================== 一張紙
  function build() {
    if (el) return el; var stage = document.getElementById('stage'), hud = document.getElementById('hud'); if (!stage || !hud) return null; el = {};
    el.paper = mk('div', 'hidden', stage); el.paper.id = 'nook-paper'; el.win = mk('div', 'nk-win', el.paper); el.title = mk('b', '', el.win, ''); el.cv = mk('canvas', '', el.win); el.cv.width = 240; el.cv.height = 140; el.lines = mk('div', 'nk-lines', el.win); el.paper.addEventListener('mousedown', function (e) { e.stopPropagation(); e.preventDefault(); close(); }); el.paper.addEventListener('touchstart', function (e) { e.stopPropagation(); e.preventDefault(); close(); });
    el.alt = mk('button', 'hidden', hud); el.alt.id = 'nook-alt'; el.alt.type = 'button'; ['mousedown', 'touchstart'].forEach(function (n) { el.alt.addEventListener(n, function (e) { e.stopPropagation(); e.preventDefault(); tinker(); }); }); el.altK = mk('span', 'key', el.alt, 'H'); el.altT = mk('em', '', el.alt, '');
    el.board = mk('div', 'panel hidden', hud); el.board.id = 'nook-board'; el.boardT = mk('b', '', el.board, ''); el.boardP = mk('p', '', el.board, ''); el.nap = mk('div', '', stage); el.nap.id = 'nook-nap';
    el.game = mk('div', 'panel hidden', stage); el.game.id = 'nook-piano'; mk('b', '', el.game, '跟著光點按'); el.gcv = mk('canvas', '', el.game); el.gcv.width = 220; el.gcv.height = 54; el.gT = mk('p', '', el.game, ''); el.game.addEventListener('mousedown', function (e) { e.stopPropagation(); e.preventDefault(); hitNote(); }); el.game.addEventListener('touchstart', function (e) { e.stopPropagation(); e.preventDefault(); hitNote(); });
    window.addEventListener('keydown', key, true); return el;
  }
  function open(id, d) { if (!build() || !PA.NookPaper.has(id)) return; var q = PA.NookPaper.text(id, d, H()), me = PA.Casino.state.me; if (PA.Casino.mapOpen) PA.Casino.close(); S.paper = { id: id, d: d, t: now(), x: me ? me.x : 0, y: me ? me.y : 0 }; text(el.title, q.title); el.title.classList.toggle('hidden', !q.title); el.lines.textContent = ''; q.lines.forEach(function (l) { mk('p', l[1], el.lines, l[0]); }); el.paper.classList.remove('hidden'); el.paper.className = 'p-' + id; cue('card', undefined, undefined, 0.3); }
  function close() { S.paper = null; if (el) el.paper.classList.add('hidden'); }
  function key(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return; var c = e.code, used = false; if (S.game) { if (c === 'Space' || c === 'KeyF' || c === 'KeyH' || c === 'Enter') { if (!e.repeat) hitNote(); used = true; } else if (c === 'Escape') { endGame(); used = true; } } else if (S.paper && (c === 'Escape' || c === 'KeyF' || c === 'KeyH' || c === 'Space' || c === 'Enter')) { if (c === 'Escape' || !e.repeat && now() - S.paper.t > 0.05) close(); used = true; }
    if (used) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  }

  // ================================================================== 上台彈琴：光點走到線上的時候按
  var SCALE = [60, 62, 64, 67, 69, 72, 74, 76];
  function piano(seed, n, beat) { if (!build()) return; var l = [], i, t = 1.6; for (i = 0; i < n; i++) { l.push({ t: t, k: Math.floor(N.hash(seed, i) * 8), hit: 0 }); t += beat * (i % 4 === 2 ? 0.75 : i % 4 === 3 ? 1.25 : 1); } S.game = { at: now(), l: l, end: t + 0.5, good: 0 }; el.game.classList.remove('hidden'); if (PA.Pit.open) PA.Pit.leave(); }
  function hitNote() { var g = S.game, t = now() - g.at, i, b = null, bd = R.play.slack; for (i = 0; i < g.l.length; i++) { var q = g.l[i]; if (!q.hit && Math.abs(q.t - t) < bd) { bd = Math.abs(q.t - t); b = q; } } if (b) { b.hit = 1; g.good++; cue('key', undefined, undefined, 0.6, [SCALE[b.k], 0, 0.6, 0.9]); } else { cue('key', undefined, undefined, 0.4, [49, 0, 0.5, 0.5]); g.bad = now(); } }
  function endGame() { var g = S.game; if (!g) return; S.game = null; el.game.classList.add('hidden'); send('nq', g.good); }
  function drawGame() { var g = S.game, c = el.gcv.getContext('2d'), t = now() - g.at, i, q, x; c.fillStyle = now() - (g.bad || 0) < 0.12 ? '#3a1a24' : '#14111b'; c.fillRect(0, 0, 220, 54); for (i = 0; i < 14; i++) { c.fillStyle = i % 2 ? '#efe6cf' : '#fffaf0'; c.fillRect(i * 16, 40, 15, 14); if (i % 7 !== 2 && i % 7 !== 6) { c.fillStyle = '#0e0b12'; c.fillRect(i * 16 + 11, 40, 8, 8); } } c.fillStyle = '#ffd34d'; c.fillRect(40, 0, 2, 40); for (i = 0; i < g.l.length; i++) { q = g.l[i]; x = 41 + (q.t - t) * 92; if (x < -8 || x > 228) continue; c.fillStyle = q.hit ? '#8fffb0' : x < 28 ? '#7a3a44' : '#ff8fd2'; c.fillRect(Math.round(x) - 3, 32 - q.k * 4, 7, 5); c.fillStyle = '#ffffff'; c.fillRect(Math.round(x) - 2, 32 - q.k * 4, 2, 1); } text(el.gT, (touchy() ? '點一下' : '空白鍵') + '　' + g.good + '／' + g.l.length); if (t > g.end) endGame(); }

  // ================================================================== 選單（畫在 pit.js 的選單面板上）
  function near(r) { var me = PA.Casino.state.me, l = PA.Game.state.ents, o = [], i, e; for (i = 0; me && i < l.length; i++) { e = l[i]; if (!e.me && e.alive && e.id !== Net().myId && !PA.CasinoLaw.state.guards[e.id] && Math.hypot(e.x - me.x, e.y - me.y) < r) o.push(e.id); } return o.slice(0, 5); }
  function secs(v) { v = Math.round(v); return v > 90 ? Math.round(v / 60) + ' 分鐘' : v + ' 秒'; }
  function menu(M, K) {
    var d = M.data, chips = PA.CasinoLaw.state.chips, ki = N.MENUS.indexOf(M.kind), k = S.k || { b: [], o: 0 }, opt = K.opt, p = K.p, title = K.title; function go(i, a) { return function () { if (a === undefined) send('nm', ki, i); else send('nm', ki, i, a); K.hide(); }; } function stay(i, a) { return function () { send('nm', ki, i, a === undefined ? 0 : a); K.hide(); }; }
    if (M.kind === 'pawn') {
      title('典當行', '身上 ' + num(chips)); d[0].forEach(function (i) { opt('抵押「' + L.KEY[i] + '」', '拿 ' + R.pawn.sums[i] + ' 籌碼。贖回之前，這一格放不出來；' + secs(R.pawn.due) + '內贖回，多付兩成', go(0, i)); }); d[1].forEach(function (q, i) { opt('贖回「' + L.KEY[q[0]] + '」（' + num(q[1]) + ' 籌碼）', (q[4] ? '' : '另一個角色的　') + (q[3] ? '不在店裡了' : q[2] ? '過期了' : ''), go(1, i), q[3] || chips < q[1]); }); d[2].forEach(function (q) { opt('買下' + who(q[1]) + '的「' + L.KEY[q[2]] + '」（' + num(q[3]) + ' 籌碼）', '過期沒贖的', go(2, q[0]), chips < q[3]); }); d[3].forEach(function (q) { opt('賣掉' + N.ITEMS[k.b[q[0]] ? k.b[q[0]][0] : 0].name + '（' + num(q[1]) + ' 籌碼）', '', go(3, q[0])); });
    } else if (M.kind === 'tailor') { title('裁縫店', '身上 ' + num(chips)); R.outfits.forEach(function (q, i) { var own = d[0] & (1 << i); if (q.old && !own) return; opt(q.name + (own ? '' : '（' + num(q.cost) + ' 籌碼）'), d[1] === i ? '穿著' : '', go(i), d[1] === i || !own && chips < q.cost); }); if (d[1] >= 0) opt('換回自己的衣服', '', go(10)); opt('假身分的衣服（' + R.fake.cost + ' 籌碼）', secs(R.fake.last) + '，要貼到面前才認得出來', go(11), d[2] || chips < R.fake.cost); }
    else if (M.kind === 'doctor') { title('醫務室', '身上 ' + num(chips)); opt('治療（' + d[0] + ' 籌碼）', '', go(0), !d[0] || chips < d[0]); opt('解酒（' + R.doctor.sober + ' 籌碼）', '', go(1), !d[1] || chips < R.doctor.sober); opt('處理輪盤的傷口（' + R.doctor.shot + ' 籌碼）', '', go(2), !d[2]); opt('拿藥（40 籌碼）', '', go(3), chips < 40); }
    else if (M.kind === 'confess') { title('告解室'); p('格子窗後面有人在聽。'); (d[0].concat([20, 21, 22])).slice(0, 6).forEach(function (i) { if (L.SINS[i]) opt(L.SINS[i], '', go(i)); }); }
    else if (M.kind === 'song') { title('鋼琴', '身上 ' + num(chips)); ['慢圓舞曲', '下雨天', '最後一班馬車', '沒有名字的歌'].forEach(function (s, i) { opt('點「' + s + '」（' + R.song.cost + ' 籌碼）', d[0] === i + 1 ? '正在彈' : '', go(i), chips < R.song.cost); }); opt('上台自己彈', '', go(9)); }
    else if (M.kind === 'snack') { title('零食推車', '身上 ' + num(chips)); R.snacks.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 籌碼）', q.heal ? '生命 +' + q.heal : '馬很喜歡', go(i), chips < q.cost); }); }
    else if (M.kind === 'meal') { title('點餐', '身上 ' + num(chips)); R.meals.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 籌碼）', '生命 +' + q.heal + (q.speed ? '，之後走得比較快' : ''), go(i), chips < q.cost); }); }
    else if (M.kind === 'bell') { title('包廂的鈴'); opt('叫餐（' + R.room.cost + ' 籌碼）', '生命 +' + R.room.heal, go(0), chips < R.room.cost); opt('請荷官進來開局', '', go(1)); }
    else if (M.kind === 'rail') { title('迴廊的欄杆'); opt('看全場', '小地圖上標出大廳裡的人', stay(0)); L.PHRASE.forEach(function (s, i) { opt('丟一張紙條：' + s, '', stay(i + 1)); }); }
    else if (M.kind === 'knock') { title('敲牆'); L.KNOCK.forEach(function (s, i) { opt(s, '', go(i)); }); }
    else if (M.kind === 'file') { title('經理的抽屜'); (d || []).forEach(function (id) { opt(who(id), id === Net().myId ? '最上面那一份' : '', go(0, id)); }); }
    else if (M.kind === 'find') { title('監控室'); if (!d.length) p('畫面上沒有別人。'); d.forEach(function (id) { opt(who(id), '', go(0, id)); }); }
    else if (M.kind === 'keep') { title('保管箱'); k.b.forEach(function (q, i) { opt('放進' + N.ITEMS[q[0]].name, '', go(0, i), !N.ITEMS[q[0]].keep); }); (k.x || []).forEach(function (q, i) { opt('拿出' + N.ITEMS[q[0]].name, '', go(1, i)); }); if (!k.b.length && !(k.x || []).length) p('箱子是空的，口袋也是空的。'); }
    else if (M.kind === 'ring') {
      var v = S.w.v, busy = v[0] > 1; title('地下拳場', '身上 ' + num(chips)); if (v[0] === 2) { [0, 1].forEach(function (s) { [20, 100].concat(Math.min(chips, G.cap(PA.Casino.state.lv)) > 100 ? [Math.floor(Math.min(chips, G.cap(PA.Casino.state.lv)) / 2)] : []).forEach(function (n) { opt('押' + who(v[1 + s]) + ' ' + num(n), '', go(3 + s, n), d[0] || chips < n || (d[1] && d[1][0] !== s)); }); }); } else if (busy) p(who(v[1]) + ' 對 ' + who(v[2]) + '，正在打。');
      if (!busy) { opt(v[0] === 1 && !d[0] ? '跟' + who(v[1]) + '打' : '等人來打', '贏了 ' + R.ring.purse[0] + ' 籌碼加一成的賭注', go(0), d[0]); opt('打夢魘', d[2] ? '獎金還要 ' + secs(d[2]) : '贏了 ' + R.ring.purse[1] + ' 籌碼', go(1), d[0]); opt('挑戰冠軍', d[2] ? '獎金還要 ' + secs(d[2]) : '贏了 ' + R.ring.purse[2] + ' 籌碼', go(2), d[0]); if (v[0] === 1 && d[0]) opt('不等了', '', go(5)); } p('倒下只算輸，籌碼不會掉。' + (d[3] || d[4] ? '你的戰績 ' + d[3] + ' 勝 ' + d[4] + ' 敗。' : ''));
    } else if (M.kind === 'oldt') { title('舊館的賭桌', '舊硬幣 ' + (k.o || 0)); R.old.bet.forEach(function (n, a) { opt('押小 ' + n + ' 枚', '1～3', go(0, a), (k.o || 0) < n); opt('押大 ' + n + ' 枚', '4～6', go(1, a), (k.o || 0) < n); }); }
    else if (M.kind === 'oldbar') { title('舊館的櫃檯', '舊硬幣 ' + (k.o || 0)); R.shop.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 枚）', '', go(i), (k.o || 0) < q.cost || q.outfit !== undefined && !!(d[0] & (1 << q.outfit))); }); }
    else if (M.kind === 'sign') { title('紅廳'); p('「坐下之前，請在這裡簽名。旁觀的人不准說話。」'); opt('簽名', '', go(0, d)); }
    else return false; return true;
  }
  // 吧台：請旁邊的人喝一杯
  function treats(K) { near(150).slice(0, 4).forEach(function (id) { K.opt('請' + who(id) + '喝一杯（' + R.treat.cost + ' 籌碼）', '他的生命 +' + R.treat.heal, function () { send('m', 1, 9, id); K.hide(); }, PA.CasinoLaw.state.chips < R.treat.cost); }); }
  // 會員卡裡的口袋：用掉，或送給旁邊的人
  function card(parent, K) {
    var k = S.k, box, l; if (!k || !(k.b.length || k.o)) return; box = K.mk('div', 'nk-bag', parent); K.mk('b', '', box, '口袋' + (k.o ? '　舊硬幣 ' + k.o : '')); l = near(56); k.b.forEach(function (q, i) { var I = N.ITEMS[q[0]], r = K.mk('span', '', box), c = K.mk('canvas', '', r), j = I.id === 'jar' && (S.w.j || []).filter(function (e) { return e[0] === q[1]; })[0]; c.width = c.height = 20; PA.NookPaper.icon(c.getContext('2d'), q[0], 0, 0); K.mk('em', '', r, I.name + (I.id === 'ticket' ? ' ' + q[1] : '') + (j ? '（' + who(j[1]) + '的「' + L.KEY[j[2]] + '」）' : '')); if (I.use) K.btn(r, '用', function () { send('ni', i, 0); K.hide(); }, 'pt-small'); if (I.gift || j) l.forEach(function (id) { if (j && id !== j[1]) return; K.btn(r, (j ? '還給' : '送給') + who(id), function () { send('ni', i, id); K.hide(); }, 'pt-small'); }); });
    if (has('watch')) K.mk('p', '', box, '懷錶：換班 ' + secs(N.until('shift', S.ct)) + '後，經理 ' + secs(N.until('away', S.ct)) + '後離開');
  }

  // ================================================================== 每一幀
  function board(me) {
    var a = me && PA.Casino.state.area, A = S.w.a, v = S.w.v, t = '', p = '', n = left(A[1] || 0), id = a && a.id; if (id === 'auction' && A[0]) { if (A[0] === 1) { t = '預展'; p = Math.ceil(n) + ' 秒後開始喊價'; } else { t = '第 ' + (A[2] + 1) + ' 件　' + N.ITEMS[A[3]].name + (A[6] ? '（' + who(A[6]) + '的「' + L.KEY[A[7]] + '」）' : ''); p = num(A[4]) + '　' + (A[5] ? who(A[5]) : '別的客人') + (n < R.auction.slip ? '　……第三次！' : n < 4 ? '　第二次' : n < 6 ? '　第一次' : '　' + Math.ceil(n) + ' 秒'); } }
    else if ((id === 'ring' || id === 'under') && v[0]) { n = left(v[6]); t = v[0] === 1 ? who(v[1]) + '在等對手' : who(v[1]) + '　對　' + who(v[2]); p = v[0] === 2 ? '賭注 ' + num(v[4]) + '：' + num(v[5]) + '　' + Math.ceil(n) + ' 秒後開打' : v[0] === 3 ? Math.ceil(n) + ' 秒' : v[0] === 4 ? (v[7] < 0 ? '平手' : who(v[1 + v[7]]) + '贏了！') : ''; }
    el.board.classList.toggle('hidden', !t || !!(PA.Pit && PA.Pit.open)); text(el.boardT, t); text(el.boardP, p);
  }
  function update(dt, t, me, ct) {
    if (!build()) return; S.ct = ct; var q = S.paper, a = S.alt, show = a && me && !S.paper && !S.game && !PA.Casino.mapOpen && !(PA.Pit && PA.Pit.open); el.alt.classList.toggle('hidden', !show); if (show) { text(el.altT, (a.lu && PA.Lounge && PA.Lounge.label(a)) || a.act); el.altK.classList.toggle('hidden', touchy()); }
    if (q) { PA.NookPaper.draw(el.cv.getContext('2d'), q.id, q.d, now() - q.t, H()); if (!me || Math.hypot(me.x - q.x, me.y - q.y) > 34) close(); } if (S.game) { drawGame(); if (!me && S.game) endGame(); } if (S.marks && now() > S.marks.until) S.marks = null; board(me); q = S.k && S.k.s === 2; el.nap.className = q ? 'on' : ''; void dt; void t;
  }
  // 右上角那一行：臭、制服、躲著（casinolaw.js 的 info）
  function info(s) { var t = now(); if (!S.k) return; if (S.k.u && t < S.until.u) s.push('制服：' + Math.ceil(S.until.u - t) + ' 秒'); if (S.k.m && t < S.until.m) s.push('身上有味道'); if (S.k.h) s.push('躲著，別動'); var p = S.k.p, c = PA.Net.loadout && PA.Net.loadout.c, i, l = []; for (i = 0; p && i < p.length; i++) if (p[i][4] === c) l.push(L.KEY[p[i][0]]); if (l.length) s.push('抵押中：' + l.sort().join('、')); }
  // 小地圖上標出來的人
  function marks(g, F) { var i, q, x, y; if (!S.marks) return; for (i = 0; i < S.marks.l.length; i++) { q = S.marks.l[i]; if (C.floorAt(q[0], q[1]) !== F) continue; x = Math.round((q[0] - F.box.x) / 16); y = Math.round((q[1] - F.box.y) / 16); g.fillStyle = '#0e0b12'; g.fillRect(x - 2, y - 2, 5, 5); g.fillStyle = q[2] === 1 ? '#ff5a5a' : q[2] === 2 ? '#ffd34d' : '#8df1ff'; g.fillRect(x - 1, y - 1, 3, 3); } }
  function reset() { close(); S = api.state = fresh(); if (el) { el.alt.classList.add('hidden'); el.board.classList.add('hidden'); el.game.classList.add('hidden'); el.nap.className = ''; } if (PA.NookScene) PA.NookScene.reset(); }
  // 正在彈哪一首（casinosound.js）：0 平常、−1 停下來
  function song() { var t = now(); return S.w.i && left(S.w.i) > 0 ? -1 : S.w.s && left(S.w.s[1]) > 0 ? S.w.s[0] : 0; void t; }
  api = PA.Nook = { state: S, net: net, event: event, scan: scan, prompt: prompt, useText: useText, way: function (id) { return WAY[id]; }, tinker: tinker, menu: menu, treats: treats, card: card, update: update, info: info, marks: marks, reset: reset, song: song, ent: ent, open: open, close: close, hitNote: hitNote, knows: function () { return !!S.k && S.k.c === N.ALL; }, fit: function () { return (S.k && S.k.f) || 0; }, smelly: function () { return !!S.k && S.k.m > 0 && now() < S.until.m; }, jackpot: function (t) { S.jackAt = t; } };
})();
