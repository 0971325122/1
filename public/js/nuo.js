/*
 * PIXEL ARENA - nuo 的牌桌畫面（V0.59，PA.NuoTable）
 *
 * 規則在 shared/nuo.js、協定在 server/nuo.js 開頭。瀏覽器只送「我要出第幾張」，合不合規則由伺服器決定；這裡用同一個 choices() 把出得了的牌標亮。
 *   net(ln)       快照：自己那一桌（0 = 離開）        event(e)   ['Ln', 第幾桌, 第幾局, [事件…]]
 *   update()      每一幀      open()  牌桌開著的時候人不能動
 * 每種顏色配一個圖形（血紅＝血滴、靈綠＝靈火、月藍＝月亮、燭金＝蠟燭），畫在牌的角落和中間，分不清顏色的人也能玩。
 * 熄燈的時候伺服器只送牌背；手牌的順序照著最後看到的樣子留在原位，要靠自己記。
 */
(function () {
  'use strict';
  var PA = window.PA, N = PA.NUO, INK = '#0e0b12', CW = 34, CH = 48, el = null, art = {}, S = fresh(), api;
  var OPT = [['stack', '疊加', '加二、加四可以接著疊給下一個人'], ['jump', '搶出', '有一模一樣的牌，不用等輪到自己'], ['seven', '換手', '出 7 和一個人交換手牌，出 0 全部往下傳'], ['chars', '角色牌', '四張特別的牌，場面更亂'], ['last', '打到底', '一直打到只剩一個輸家']];
  var DARK = ['#6b1420', '#145a38', '#1f3f86', '#7a5a14'], LIGHT = ['#ff8a92', '#8ff0bc', '#a8c8ff', '#ffe08a'];
  function fresh() { return { v: null, at: 0, perm: [], face: [], pick: null, log: [], n: -1, played: -1, flash: 0, big: null, sig: '', dark: 0 }; }
  function now() { return performance.now() / 1000; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function send() { PA.Net.casino(['Ln'].concat(Array.prototype.slice.call(arguments))); }
  function cue(n, v, a) { if (PA.CasinoSound && PA.CasinoSound.cue) PA.CasinoSound.cue(n, undefined, undefined, v || 0.35, a); }
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }
  function btn(p, s, f, cls) { var b = mk('button', cls || '', p, s); b.type = 'button'; ['mousedown', 'touchstart'].forEach(function (k) { b.addEventListener(k, function (e) { e.stopPropagation(); }); }); b.addEventListener('click', function (e) { e.stopPropagation(); if (!b.disabled) f(); }); return b; }
  function who(id) { return PA.Pit.who(id).replace('夢魘 ', ''); }
  function name(i) { var v = S.v && S.v.v; return v && v.p[i] ? (i === v.me ? '你' : who(v.p[i].id)) : '有人'; }

  // ================================================================== 牌面（34×48 的像素圖）
  var SHAPE = [['..#..', '..#..', '.###.', '#####', '#####', '.###.'], ['..#..', '.##..', '.##.#', '####.', '#####', '.###.'], ['.###.', '##...', '#....', '#....', '##...', '.###.'], ['..#..', '.###.', '..#..', '.###.', '.###.', '.###.']];
  var NUM = ['.###.#...##..###.#.###..##...#.###.', '..#...##....#....#....#....#...###.', '.###.#...#....#...#...#...#...#####', '####.....#....#.###.....#....#####.', '...#...##..#.#.#..#.#####...#....#.', '######....####.....#....##...#.###.', '.###.#....#....####.#...##...#.###.', '#####....#...#...#...#....#....#...', '.###.#...##...#.###.#...##...#.###.', '.###.#...##...#.####....#....#.###.'];
  function px(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function bits(g, rows, x, y, k, c) { rows.forEach(function (r, j) { for (var i = 0; i < r.length; i++) if (r[i] === '#') px(g, x + i * k, y + j * k, k, k, c); }); }
  function numeral(g, n, x, y, k, c) { var s = NUM[n]; for (var i = 0; i < 35; i++) if (s[i] === '#') px(g, x + (i % 5) * k, y + Math.floor(i / 5) * k, k, k, c); }
  function skipIcon(g, x, y, r, c) { for (var a = 0; a < 40; a++) { var t = a / 40 * Math.PI * 2; px(g, x + Math.cos(t) * r - 1, y + Math.sin(t) * r - 1, 3, 3, c); } for (a = -r + 2; a < r - 1; a++) px(g, x + a - 1, y - a - 1, 3, 3, c); }
  function revIcon(g, x, y, c) { for (var i = 0; i < 9; i++) { px(g, x - 7 + i, y + 5 - i, 3, 3, c); px(g, x - 2 + i, y + 8 - i, 3, 3, c); } px(g, x - 1, y - 6, 6, 2, c); px(g, x + 3, y - 6, 2, 6, c); px(g, x - 5, y + 9, 2, -6, c); px(g, x - 5, y + 9, 6, 2, c); }
  function draw(f, col) {
    var k = f + '.' + (col === undefined ? '' : col), c, g, i, v, q; if (art[k]) return art[k]; c = document.createElement('canvas'); c.width = CW; c.height = CH; g = c.getContext('2d'); px(g, 1, 0, CW - 2, CH, INK); px(g, 0, 1, CW, CH - 2, INK); px(g, 1, 1, CW - 2, CH - 2, '#fff6ea'); px(g, 1, CH - 2, CW - 2, 1, '#cfc2ae');
    if (f < 0) { px(g, 3, 3, CW - 6, CH - 6, '#2a1638'); for (i = 0; i < 40; i++) if ((i * 7) % 3 === 0) px(g, 4 + (i * 11) % 25, 4 + (i * 17) % 39, 2, 2, '#4a2a5e'); px(g, 9, 14, 16, 20, '#7a3b8a'); px(g, 11, 16, 12, 16, '#2a1638'); bits(g, ['#...#', '##..#', '#.#.#', '#..##', '#...#'], 12, 19, 2, '#ff8fd2'); return (art[k] = c); }
    if (f >= N.WILD) {
      px(g, 3, 3, CW - 6, CH - 6, '#17131f');
      if (f === N.WILD || f === N.FOUR) { [[6, 11], [18, 11], [6, 25], [18, 25]].forEach(function (p, j) { px(g, p[0], p[1], 11, 13, col === undefined || col === j ? N.COLORS[j].c : DARK[j]); bits(g, SHAPE[j], p[0] + 3, p[1] + 4, 1, '#ffffff'); }); if (f === N.FOUR) { px(g, 9, 19, 16, 11, INK); px(g, 11, 24, 5, 1, '#ffffff'); px(g, 13, 22, 1, 5, '#ffffff'); numeral(g, 4, 18, 21, 1, '#ffffff'); } }
      else if (f === N.DARK) { px(g, 5, 8, 24, 28, '#3a0f18'); for (i = 0; i < 6; i++) px(g, 5 + i * 4, 8, 2, 28, '#5a1824'); px(g, 10, 15, 14, 13, '#f4f0e4'); px(g, 12, 18, 3, 3, INK); px(g, 19, 18, 3, 3, INK); px(g, 14, 24, 6, 1, INK); px(g, 17, 15, 7, 13, INK); }
      else if (f === N.SWAP) { [[7, 10, '#8fb0c8'], [16, 21, '#e8c4a0']].forEach(function (p) { px(g, p[0], p[1], 11, 13, INK); px(g, p[0] + 1, p[1] + 1, 9, 11, p[2]); px(g, p[0] + 3, p[1] + 4, 2, 2, INK); px(g, p[0] + 7, p[1] + 4, 2, 2, INK); px(g, p[0] + 3, p[1] + 9, 5, 1, INK); }); }
      else if (f === N.NAME) { px(g, 7, 8, 20, 30, '#d9c9a4'); px(g, 6, 7, 22, 3, '#8a6a42'); px(g, 6, 36, 22, 3, '#8a6a42'); for (i = 0; i < 4; i++) px(g, 10, 14 + i * 5, 14 - (i * 5) % 7, 2, i === 2 ? '#c8242f' : '#4a4036'); }
      else { px(g, 5, 20, 24, 3, '#d8323f'); for (i = 0; i < 4; i++) { px(g, 5 + i * 2, 13 + i, 5, 4, '#e8c4a0'); px(g, 24 - i * 2, 13 + i, 5, 4, '#e8c4a0'); px(g, 5 + i * 2, 29 - i, 5, 4, '#e8c4a0'); px(g, 24 - i * 2, 29 - i, 5, 4, '#e8c4a0'); } px(g, 14, 17, 6, 9, '#ffd34d'); }
      SUITS(g); return (art[k] = c);
    }
    q = N.colorOf(f); v = N.valueOf(f); px(g, 3, 3, CW - 6, CH - 6, N.COLORS[q].c); px(g, 3, 3, CW - 6, 1, LIGHT[q]); px(g, 3, CH - 4, CW - 6, 1, DARK[q]); for (i = 0; i < CH - 14; i++) { var w = Math.round(Math.sqrt(1 - Math.pow((i - (CH - 15) / 2) / ((CH - 14) / 2), 2)) * 11); px(g, CW / 2 - w, 7 + i, w * 2, 1, '#fff6ea'); }
    if (v < 10) numeral(g, v, 10, 14, 3, DARK[q]); else if (v === N.SKIP) skipIcon(g, 17, 24, 8, DARK[q]); else if (v === N.REV) revIcon(g, 17, 22, DARK[q]); else { px(g, 8, 23, 7, 3, DARK[q]); px(g, 10, 21, 3, 7, DARK[q]); numeral(g, 2, 16, 18, 2, DARK[q]); }
    bits(g, SHAPE[q], 4, 4, 1, '#ffffff'); bits(g, SHAPE[q], CW - 9, CH - 10, 1, '#ffffff'); return (art[k] = c);
  }
  function SUITS(g) { [0, 1, 2, 3].forEach(function (i) { px(g, 4 + i * 2, 4, 2, 2, N.COLORS[i].c); px(g, CW - 6 - i * 2, CH - 6, 2, 2, N.COLORS[i].c); }); }
  function shapeIcon(i) { var k = 's' + i, c = art[k]; if (c) return c; c = art[k] = document.createElement('canvas'); c.width = 14; c.height = 16; var g = c.getContext('2d'); px(g, 0, 0, 14, 16, N.COLORS[i].c); bits(g, SHAPE[i], 2, 2, 2, '#ffffff'); return c; }
  function put(cv, f, col) { var k = f + '.' + col; if (cv.k === k) return; cv.k = k; cv.width = CW; cv.height = CH; cv.getContext('2d').drawImage(draw(f, col), 0, 0); }

  // ================================================================== 視窗
  function build() {
    if (el) return el; var stage = document.getElementById('stage'); if (!stage) return null; el = {}; el.root = mk('div', 'hidden', stage); el.root.id = 'nuo'; el.win = mk('div', 'panel', el.root); var h = mk('div', 'nu-top', el.win); mk('b', '', h, 'nuo'); el.sub = mk('span', '', h, ''); el.how = btn(h, '規則', function () { el.rules.classList.toggle('hidden'); }); (el.bye = btn(h, '離開', bye));
    el.rules = mk('div', 'nu-rules hidden', el.win); ['出一張同顏色或同數字的牌，出不了就抽一張。先出完的人贏。', '跳過：下一個人停一次。反轉：順序倒過來。加二：下一個人抽兩張、停一次。換色：指定顏色。換色加四：指定顏色，下一個人抽四張、停一次。', '剩一張的時候要喊「uno！」。忘了喊，被別人先抓到就罰抽兩張（點那個人的名字）。', '角色牌——歌劇熄燈：一輪之內大家的牌面朝下。借來的身分：和一個人交換手牌。成讖之言：說一個人的名字，他下一次一定要抽牌。放手打，我拉你們：和一個人一起回到上一輪的手牌。'].forEach(function (s) { mk('p', '', el.rules, s); });
    el.lobby = mk('div', 'nu-lobby', el.win); el.list = mk('p', '', el.lobby, ''); el.opts = mk('div', 'nu-opts', el.lobby); el.optB = OPT.map(function (o, i) { var b = btn(el.opts, '', function () { S.v.o ^= 1 << i; send(2, S.v.o); draws(); }); mk('b', '', b, o[1]); mk('i', '', b, o[2]); return b; }); var r = mk('div', 'nu-row', el.lobby); mk('span', '', r, '幾個人打（不夠的由夢魘補）'); btn(r, '−', function () { S.v.w = Math.max(2, S.v.w - 1); send(3, S.v.w); draws(); }); el.want = mk('b', '', r, '4'); btn(r, '+', function () { S.v.w = Math.min(8, S.v.w + 1); send(3, S.v.w); draws(); }); el.start = btn(r, '開局', function () { send(1); }, 'go');
    el.play = mk('div', 'nu-play', el.win); el.seats = mk('div', 'nu-seats', el.play); var m = mk('div', 'nu-mid', el.play); el.deck = btn(m, '', function () { send(5); }, 'nu-deck'); el.deckC = mk('canvas', '', el.deck); el.deckT = mk('i', '', el.deck, ''); el.top = mk('canvas', 'nu-pile', m); var inf = mk('div', 'nu-info', m); el.col = mk('div', 'nu-col', inf); el.colC = mk('canvas', '', el.col); el.colT = mk('b', '', el.col, ''); el.say = mk('p', '', inf, ''); el.bar = mk('i', '', mk('div', 'nu-time', inf)); el.log = mk('div', 'nu-log', inf);
    el.hand = mk('div', 'nu-hand', el.play); var a = mk('div', 'nu-row', el.play); el.draw = btn(a, '抽一張', function () { send(5); }); el.pass = btn(a, '不出，換下一個', function () { send(6); }); el.uno = btn(a, 'uno！', function () { send(7); }, 'uno'); el.ask = mk('div', 'nu-ask hidden', el.play); return el;
  }
  // 打到一半走掉算輸（server/nuo.js），所以要按兩次
  function bye() { var g = S.v && S.v.ph === 'play' && S.v.v, live = g && g.me >= 0 && !g.over && !g.p[g.me].out; if (live && now() > (S.sure || 0)) { S.sure = now() + 3; text(el.bye, '再按一次就算輸'); return; } send(0); hide(); }
  function hide() { S = api.state = fresh(); if (el) el.root.classList.add('hidden'); }
  window.addEventListener('keydown', function (e) {
    if (!S.v || PA.Casino.mapOpen || e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return; var c = e.code, used = true, m = /^(?:Digit|Numpad)([1-9])$/.exec(c); if (c === 'Escape') { if (S.pick) { S.pick = null; ask(); } else bye(); } else if (c === 'Space') { if (S.v.ph === 'wait') send(1); else if (S.v.v && S.v.v.drawn >= 0) send(6); else send(5); } else if (c === 'KeyU') send(7); else if (m && S.v.v) { var i = +m[1] - 1; if (S.pick) { var b = el.ask.querySelectorAll('button')[i]; if (b) b.click(); } else choose(i); } else used = /^(Key[WASDQECRFGVXHN]|Arrow)/.test(c); if (used) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  }, true);

  // ================================================================== 快照
  function net(v) {
    if (!v) { hide(); return; } if (!build()) return; if (PA.Pit && PA.Pit.open) PA.Pit.leave(); if (PA.Nook) PA.Nook.close(); el.root.classList.remove('hidden'); var old = S.v, g = v.v, o = old && old.v; if (v.n !== S.n) { S.n = v.n; S.log = []; S.perm = []; S.pick = null; } S.v = v; S.at = now(); if (g && g.me >= 0) order(g, o); if (g && o && g.turn === g.me && o.turn !== o.me) { cue('key', 0.4, [76, 0, 0.6, 0.3]); } if (S.pick && (!g || g.turn !== g.me && !S.pick.jump)) S.pick = null; draws();
  }
  // 手牌怎麼排：看得到的時候照顏色排；熄燈的時候留在原來的位置，新抽的放最後面
  function order(g, o) {
    var n = g.hand.length, i; if (g.dark && !g.over) { if (S.played >= 0 && S.perm.length === n + 1) { S.perm = S.perm.filter(function (k) { return k !== S.played; }).map(function (k) { return k > S.played ? k - 1 : k; }); } else if (S.perm.length > n) { S.perm = []; for (i = 0; i < n; i++) S.perm.push(i); } for (i = S.perm.length; i < n; i++) S.perm.push(i); S.dark = 1; }
    else { S.perm = g.hand.map(function (f, k) { return k; }).sort(function (a, b) { return g.hand[a] - g.hand[b] || a - b; }); S.dark = 0; } S.played = -1; void o;
  }
  function left() { return Math.max(0, (S.v.u || 0) - (now() - S.at)); }
  function rules() { var o = {}; OPT.forEach(function (q, i) { if ((S.v.v ? S.v.go : S.v.o) >> i & 1) o[q[0]] = true; }); return o; }

  function draws() {
    var v = S.v, g = v.v, me = PA.Net.myId, host = v.h === me, i, on, l, k; el.lobby.classList.toggle('hidden', v.ph !== 'wait'); el.play.classList.toggle('hidden', v.ph === 'wait'); if (v.ph === 'wait') {
      text(el.list, '坐著的：' + v.s.map(function (id) { return PA.Pit.who(id); }).join('、')); el.optB.forEach(function (b, n) { b.classList.toggle('on', !!(v.o >> n & 1)); b.disabled = !host; }); text(el.want, String(Math.max(v.w, v.s.length))); el.start.disabled = !host; text(el.start, host ? '開局' : '等' + PA.Pit.who(v.h) + '開局'); text(el.sub, '不賭籌碼。輸的人戴小丑帽 5 分鐘'); return; }
    if (!g) return; var O = rules(); l = g.me >= 0 ? N.choices(g, O) : []; on = {}; l.forEach(function (n) { on[n] = 1; }); el.win.classList.toggle('dark', !!g.dark && !g.over); el.win.classList.toggle('mine', g.turn === g.me);
    // 別人
    k = JSON.stringify(g.p) + g.turn + g.dir + (S.pick && S.pick.who ? 'w' : ''); if (el.seats.k !== k) { el.seats.k = k; el.seats.textContent = ''; var seq = []; for (i = 0; i < g.p.length; i++) seq.push(((g.me >= 0 ? g.me : 0) + i * (g.dir || 1) + g.p.length * 8) % g.p.length); seq.forEach(function (n) { var q = g.p[n], b = btn(el.seats, '', function () { tapSeat(n); }, (n === g.turn ? 'turn ' : '') + (q.out ? 'out ' : '') + (n === g.me ? 'me ' : '') + (q.open && n !== g.me ? 'open ' : '') + (S.pick && S.pick.who && n !== g.me && !q.out ? 'aim ' : '')); mk('b', '', b, n === g.me ? '你' : who(q.id)); mk('em', '', b, q.out ? '第 ' + q.out + ' 名' : q.n + ' 張'); if (q.open && n !== g.me) mk('i', '', b, '沒喊！抓'); else if (q.said) mk('i', 'said', b, 'uno！'); else if (q.owe) mk('i', '', b, '被點名'); }); }
    put(el.top, g.top, g.top >= 52 ? g.color : undefined); put(el.deckC, -1); text(el.deckT, g.deck + ' 張'); if (el.colC.k !== g.color) { el.colC.k = g.color; el.colC.width = 14; el.colC.height = 16; el.colC.getContext('2d').drawImage(shapeIcon(g.color), 0, 0); } text(el.colT, N.COLORS[g.color].name + (g.dir > 0 ? '　順著走 →' : '　← 倒著走') + (g.debt ? '　疊了 ' + g.debt + ' 張' : ''));
    // 手牌
    k = g.hand.join() + '|' + S.perm.join() + '|' + l.join() + '|' + (S.pick ? S.pick.k : ''); if (el.hand.k !== k) { el.hand.k = k; el.hand.textContent = ''; el.hand.style.setProperty('--n', Math.max(7, S.perm.length)); S.perm.forEach(function (n, j) { var f = g.hand[n], b = btn(el.hand, '', function () { choose(j); }, (on[n] ? 'ok ' : '') + (S.pick && S.pick.k === n ? 'up ' : '') + (g.drawn === n ? 'new ' : '')), c = mk('canvas', '', b); put(c, f); b.title = N.nameOf(f); b.setAttribute('aria-label', N.nameOf(f)); }); }
    var my = g.turn === g.me && g.me >= 0, mine = g.p[g.me], debt = my && g.debt; el.draw.classList.toggle('hidden', !my || g.drawn >= 0); el.draw.disabled = !my; text(el.draw, debt ? '抽 ' + g.debt + ' 張' : mine && mine.owe ? '被點名，抽牌' : '抽一張'); el.pass.classList.toggle('hidden', !(my && g.drawn >= 0)); el.uno.disabled = !mine || mine.out || mine.said || !(mine.n === 1 || (mine.n === 2 && my)); el.uno.classList.toggle('hot', !el.uno.disabled); el.deck.disabled = !my || g.drawn >= 0;
    if (g.over) text(el.say, g.loser === g.me ? '你輸了，小丑帽是你的' : name(g.loser) + '輸了，戴上小丑帽'); else if (mine && mine.out) text(el.say, '你出完了，第 ' + mine.out + ' 名。看他們打完'); else if (my) text(el.say, g.drawn >= 0 ? '抽到一張能出的' : mine.owe ? '被點名了，這次一定要抽' : debt ? (l.length ? '可以接著疊，或全部抽起來' : '疊到你了，全部抽起來') : g.dark ? '燈熄了，憑記憶出' : l.length ? '輪到你' : '沒有能出的，抽一張'); else text(el.say, '輪到' + name(g.turn) + (l.length ? '　你可以搶出！' : ''));
    var on2 = OPT.filter(function (q, n) { return v.go >> n & 1; }).map(function (q) { return q[1]; }); text(el.sub, '第 ' + v.n + ' 局' + (on2.length ? '　加規則：' + on2.join('、') : '')); ask();
  }
  // 出一張：要選顏色、選人的先問
  function choose(j) {
    var g = S.v && S.v.v, n = S.perm[j], f, O; if (!g || n === undefined || g.over) return; f = g.hand[n]; O = rules(); if (!g.dark && N.choices(g, O).indexOf(n) < 0) { cue('deny', 0.3); return; } if (g.dark && g.turn !== g.me) return; S.pick = { k: n, f: f, color: -1, aim: -1, col: !g.dark && N.asksColor(f), who: !g.dark && g.hand.length > 1 && N.asksWho(f, O), jump: g.turn !== g.me }; go();
  }
  function go() { var p = S.pick; if (!p) return; if (p.col && p.color < 0 || p.who && p.aim < 0) { draws(); return; } S.played = p.k; S.pick = null; send(4, p.k, p.color, p.aim); cue('card', 0.5); draws(); }
  function tapSeat(n) { var g = S.v.v; if (S.pick && S.pick.who && n !== g.me && !g.p[n].out) { S.pick.aim = n; go(); return; } if (g.p[n].open && n !== g.me) { send(8, n); cue('tick', 0.5); } }
  function ask() {
    var p = S.pick, g = S.v && S.v.v, k = p ? p.k + '.' + p.color + '.' + p.who : ''; if (!el || el.ask.k === k) return; el.ask.k = k; el.ask.textContent = ''; el.ask.classList.toggle('hidden', !p); if (!p) return;
    if (p.col && p.color < 0) { mk('b', '', el.ask, '換成哪一種顏色？'); N.COLORS.forEach(function (c, i) { var b = btn(el.ask, '', function () { p.color = i; go(); }, 'nu-c'); b.style.background = c.c; var q = mk('canvas', '', b); q.width = 14; q.height = 16; q.getContext('2d').drawImage(shapeIcon(i), 0, 0); mk('em', '', b, c.name); }); }
    else if (p.who) { mk('b', '', el.ask, { 55: '和誰交換手牌？', 56: '說誰的名字？', 57: '拉誰一起回到上一輪？' }[p.f] || '和誰交換手牌？'); g.p.forEach(function (q, i) { if (i !== g.me && !q.out) btn(el.ask, who(q.id) + '（' + q.n + ' 張）', function () { p.aim = i; go(); }); }); } btn(el.ask, '算了', function () { S.pick = null; ask(); draws(); });
  }

  // ================================================================== 發生了什麼事：一行字和聲音
  function line(e) {
    var a = e[1], f = e[2]; switch (e[0]) {
      case 'play': cue('card', 0.5); if (f === N.FOUR || N.valueOf(f) === N.TWO && f < 52) cue('clunk', 0.35); return name(a) + (e[4] ? '搶出' : '出了') + '「' + N.nameOf(f) + '」' + (f === N.WILD || f === N.FOUR ? '，換成' + N.COLORS[e[3]].name : ''); case 'draw': if (!e[2]) return ''; return name(a) + ['抽了一張', '抽 ' + f + ' 張', '抽 ' + f + ' 張！', '沒喊，罰 ' + f + ' 張', '被點名，抽了一張', '出錯，抽 ' + f + ' 張'][e[3]]; case 'swap': return name(a) + '和' + name(f) + '交換了手牌'; case 'turn7': return '大家的手牌往下傳了一位'; case 'dark': cue('clunk', 0.5); return '燈熄了'; case 'name': return name(a) + '說了' + name(f) + '的名字'; case 'back': return name(a) + '和' + name(f) + '回到上一輪的手牌';
      case 'wrong': return name(a) + '亮出「' + N.nameOf(f) + '」，出錯了'; case 'uno': cue('bell', 0.25); return name(a) + '：「uno！」'; case 'grab': return name(a) + '抓到' + name(f) + '沒喊'; case 'out': cue('fan', 0.3, 2); return name(a) + '出完了，第 ' + f + ' 名'; case 'shuffle': return '棄牌洗回牌堆'; case 'rev': return '順序倒過來'; } return '';
  }
  function event(e) { if (!S.v || S.v.i !== e[1] || !S.v.v) return true; e[3].forEach(function (q) { var s = line(q); if (s) S.log.push(s); }); S.log = S.log.slice(-4); if (el) { el.log.textContent = ''; S.log.forEach(function (s, i) { mk('p', i === S.log.length - 1 ? 'last' : '', el.log, s); }); } return true; }
  function update() { if (el && S.v && now() > (S.sure || 0)) text(el.bye, '離開'); if (!S.v || !el || S.v.ph === 'wait') return; var g = S.v.v, m = S.v.ph === 'show' ? 9 : g && g.drawn >= 0 ? 6 : 15, u = left(); el.bar.style.width = Math.min(100, u / m * 100) + '%'; el.bar.className = u < 4 ? 'low' : ''; if (g && g.turn === g.me && u < 4 && Math.floor(u) !== S.tick) { S.tick = Math.floor(u); cue('tick', 0.3); } }
  api = PA.NuoTable = { state: S, net: net, event: event, update: update, open: function () { return !!S.v; }, card: draw, reset: hide, choose: choose };
})();
