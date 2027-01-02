/*
 * PIXEL ARENA V0.72 - 選角畫面的隊伍那一半：我方隊伍欄、缺哪些定位、點隊友說預設詞、進場前的評估
 *
 * 誰選了什麼、說了什麼都由伺服器送來（server/draft.js 開頭的 'pk'），這裡只畫和把點選送出去。看不到對方選了什麼，因為伺服器根本沒有送。
 * 選角本身（角色格、裝備、確認、出戰動作）在 pick.js，它建畫面的時候叫 build()，收到新的狀態叫 sync()。
 *
 *   build(root, api)   api = { send, pop 小視窗的元素, open(種類, 從哪裡), close(), say(提示), select(角色 id) 回傳換成了沒有, id() 我現在的角色, icon }
 *   sync(v)            v = 伺服器的狀態，null = 收起來
 *   review(ev, skip)   進場前的評估；skip = 點一下跳過的時候叫誰。hide() 收起來
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var el = {}, api = null, rows = {}, V = null, SHOW = 5200;      // SHOW：一句話停幾毫秒
  var KIND = [['玩家', 'man'], ['夢魘', 'mare'], ['電腦', 'bot']];
  // 定位圖示，9×9
  var ICON = {
    tank: ['.1111111.', '111.1.111', '11..1..11', '11..1..11', '11.111.11', '.11.1.11.', '.11.1.11.', '..11111..', '...111...'],
    raid: ['.........', '11..11...', '.11..11..', '..11..11.', '...11..11', '..11..11.', '.11..11..', '11..11...', '.........'],
    carry: ['....1....', '..11111..', '.1..1..1.', '.1.....1.', '111.1.111', '.1.....1.', '.1..1..1.', '..11111..', '....1....'],
    control: ['..11111..', '.1.....1.', '1..111..1', '1.1...1.1', '1.1.1.1.1', '1.1..11.1', '1..1....1', '.1..1111.', '..1......'],
    support: ['...111...', '...111...', '...111...', '111111111', '111111111', '111111111', '...111...', '...111...', '...111...'],
    scout: ['.........', '..11111..', '.1.....1.', '1..111..1', '1..1.1..1', '1..111..1', '.1.....1.', '..11111..', '.........'],
    chief: ['11.......', '11111....', '11111111.', '111111111', '11111111.', '11111....', '11.......', '11.......', '11.......'],
    special: ['.........', '1...1...1', '11.111.11', '111111111', '.........', '111111111', '11.111.11', '1...1...1', '.........']
  };
  var TINT = { tank: '#8fb7e8', raid: '#ff9a5c', carry: '#ff7480', control: '#6fd8b4', support: '#f0d27a', scout: '#c9a2ff', chief: '#f4f0e2', special: '#b9d86a' };

  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = String(text); return n; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function btn(c, text, fn) { var b = h('button', c, text); b.type = 'button'; b.addEventListener('click', function (e) { e.stopPropagation(); if (!b.disabled) fn(b); }); return b; }
  function now() { return window.performance.now(); }
  function roleOf(id) { return PA.ROLES.of(PA.CHARACTERS.get(id)).main; }
  function roleName(m) { return PA.ROLES.MAIN[m].name; }
  function roleIcon(m) {
    var c = h('canvas', 'pk-ri'), g, y, x; c.width = c.height = 9; c.setAttribute('aria-hidden', 'true'); g = c.getContext('2d'); if (!g || !ICON[m]) return c; g.fillStyle = TINT[m];
    for (y = 0; y < 9; y++) for (x = 0; x < 9; x++) if (ICON[m][y].charAt(x) === '1') g.fillRect(x, y, 1, 1);
    return c;
  }
  function face(c, id) { c.getContext('2d').clearRect(0, 0, c.width, c.height); if (id) try { PA.PickStage.face(c, id); } catch (e) { /* 留空 */ } }
  function mate(id) { return V ? V.mates.filter(function (m) { return m[0] === id; })[0] : null; }
  function charOf(m) { return m[0] === V.me ? api.id() : m[3]; }

  // ------------------------------------------------------------------ 隊伍欄
  function row(m) {
    var r = rows[m[0]]; if (r) return r;
    r = rows[m[0]] = { box: h('div', 'pk-mate-box'), face: h('canvas', 'pk-mface'), name: h('b', 'nm'), who: h('span', 'ch'), role: h('span', 'rl'), tag: h('em', 'kd ' + KIND[m[2]][1], KIND[m[2]][0]), lock: h('i', 'lk'), cap: h('em', 'cap', '隊長'), say: h('div', 'pk-say'), c: null, sn: m[6], until: 0 };
    r.face.width = r.face.height = 26;
    r.b = btn('pk-mate', null, function () { tap(m[0], r.b); }); r.b.setAttribute('data-seat', String(m[0]));
    add(r.b, add(h('span', 'fc'), r.face, r.tag), add(h('span', 'tx'), add(h('span', 'l1'), r.name, r.cap), add(h('span', 'l2'), r.role, r.who)), r.lock);
    add(r.box, r.say, r.b); return r;
  }
  function draw() {
    var on = !!V && V.team >= 0, seen = {}, list, i, m, r, c, k, last = null; el.team.classList.toggle('hidden', !on); el.root.classList.toggle('team', on); if (!on) return;
    list = V.mates.slice().sort(function (a, b) { return (b[0] === V.me) - (a[0] === V.me); });
    el.team.classList.toggle('many', list.length > 5); el.team.style.setProperty('--n', String(list.length));
    for (i = 0; i < list.length; i++) {
      m = list[i]; r = row(m); seen[m[0]] = 1; c = charOf(m); k = c ? PA.CHARACTERS.get(c) : null;
      if (r.c !== c) { r.c = c; face(r.face, c); clear(r.role); if (c) add(r.role, roleIcon(roleOf(c))); r.who.textContent = k ? k.name : '還在想…'; }
      r.name.textContent = m[0] === V.me ? '你' : m[1]; r.b.classList.toggle('me', m[0] === V.me); r.b.classList.toggle('ok', !!m[4]); r.cap.classList.toggle('hidden', !m[7]);
      r.lock.textContent = m[8] ? '在場上' : m[4] ? '✓' : '…'; r.b.setAttribute('aria-label', (m[0] === V.me ? '你' : KIND[m[2]][0] + ' ' + m[1]) + '，' + (k ? k.name + '，' + roleName(roleOf(c)) : '還在想') + '，' + (m[4] ? '已確認' : '還沒確認'));
      if (r.sn !== m[6] || (m[5] && !r.say.textContent && !r.told)) { r.sn = m[6]; if (m[5]) { r.told = true; r.say.textContent = m[5]; r.until = now() + SHOW; r.say.classList.add('on'); } }
      if (r.box.parentNode !== el.list || r.box.previousSibling !== last) el.list.insertBefore(r.box, last ? last.nextSibling : el.list.firstChild); last = r.box;
    }
    for (k in rows) if (!seen[k]) { if (rows[k].box.parentNode) rows[k].box.parentNode.removeChild(rows[k].box); delete rows[k]; }
    need();
  }
  function quiet() { var t = now(), k; for (k in rows) if (rows[k].until && t > rows[k].until) { rows[k].until = 0; rows[k].say.classList.remove('on'); } }
  // 上面那一排：每一種定位幾個人，缺的標出來
  function count() { var n = {}, l = []; V.mates.forEach(function (m) { var c = charOf(m), r; if (c) { r = roleOf(c); n[r] = (n[r] || 0) + 1; l.push(r); } }); return { n: n, miss: PA.ROLES.need(l, V.mates.length) }; }
  function need() {
    var q = count(), sig = JSON.stringify(q); if (sig === el.sig) return; el.sig = sig; clear(el.need);
    PA.ROLES.LIST.forEach(function (r) {
      if (r === 'man') return; var miss = q.miss.indexOf(r) >= 0; if (!q.n[r] && !miss) return;
      var c = h('span', 'pk-chip r-' + r + (miss ? ' miss' : '')); c.style.color = miss ? '' : TINT[r]; add(c, roleIcon(r), h('span', null, miss ? '缺' + roleName(r) : roleName(r) + ' ' + q.n[r])); add(el.need, c);
    });
  }

  // ------------------------------------------------------------------ 點隊友：選一句話
  function tap(id, from) {
    var m = mate(id); if (!m) return; beep(); if (from.classList.contains('open')) { api.close(); return; }
    if (m[8]) { api.say(m[1] + '已經在場上了'); return; }
    if (V.st !== 'pick') return;
    if (id === V.me) { mine(from); return; }
    api.open('ask', from); head(m[1], '要對他說什麼？');
    var box = h('div', 'pk-asks'); PA.PICKLINES.ASK.forEach(function (a) { if (!a || (a.man && m[2])) return; add(box, btn('pk-ask', a.menu, function () { beep(); if (a.arg) choose(a, m, from); else tell(a, id, ''); })); }); add(api.pop, box);
  }
  function head(t, note, back) { clear(api.pop); var d = add(h('div', 'pk-pop-head'), h('b', null, t), h('span', 'pk-note', note)); if (back) add(d, btn('pk-askback', '‹ 返回', back)); add(api.pop, d); }
  function mine(from) {
    var cap = V.mates.filter(function (m) { return m[7]; })[0], me = mate(V.me); if (V.late) return; api.open('ask', from); head('你', cap && cap !== me ? '隊長是' + cap[1] : '隊長進場後可以對隊友下指令');
    if (!cap || cap === me) add(api.pop, add(h('div', 'pk-asks'), btn('pk-ask', cap ? '不當隊長了' : '我當隊長', function () { beep(); api.send(['cap', cap ? 0 : 1]); api.close(); })));
  }
  function choose(a, m, from) {
    head(a.menu.replace('…', ''), '對' + m[1], function () { from.classList.remove('open'); tap(m[0], from); });
    var box, miss = count().miss, me = api.id();
    if (a.arg === 'role') {
      box = h('div', 'pk-roles'); PA.ROLES.LIST.filter(function (r) { return r !== 'man'; }).map(function (r, i) { return [miss.indexOf(r) >= 0 ? miss.indexOf(r) - 99 : i, r]; }).sort(function (x, y) { return x[0] - y[0]; }).forEach(function (q) {
        var r = q[1], b = btn('pk-rolepick' + (q[0] < 0 ? ' miss' : ''), null, function () { beep(); tell(a, m[0], r); }); b.setAttribute('data-v', r); add(b, roleIcon(r), h('span', null, roleName(r)), q[0] < 0 ? h('em', null, '缺') : null); add(box, b);
      });
    } else {
      box = h('div', 'pk-chars'); var mode = PA.Lobby.mode(); PA.CHARACTERS.visible(false).filter(function (c) { return !PA.CHARACTERS.unfit(c, mode); }).sort(function (x, y) { return (a.id === 'mine' ? (y.id === me) - (x.id === me) : 0) || PA.ROLES.LIST.indexOf(roleOf(x.id)) - PA.ROLES.LIST.indexOf(roleOf(y.id)) || x.idx - y.idx; }).forEach(function (c) {
        var f = h('canvas', 'pk-mface'), b = btn('pk-charpick' + (c.id === m[3] ? ' on' : ''), null, function () { beep(); if (a.id === 'mine' && !api.select(c.id)) return; tell(a, m[0], c.id); }); f.width = f.height = 26; face(f, c.id); b.setAttribute('data-v', c.id); b.style.borderBottomColor = TINT[roleOf(c.id)]; add(b, f, h('span', null, c.name)); add(box, b);
      });
    }
    add(api.pop, box);
  }
  function tell(a, seat, arg) { api.send(['a', seat, a.code, arg]); api.close(); }
  function beep() { try { PA.Audio.play('ui'); } catch (e) { /* 沒有聲音不影響操作 */ } }

  PA.PickTeam = {
    build: function (root, a) {
      api = a; el.root = root; el.team = h('div', 'pk-team hidden'); el.team.setAttribute('role', 'group'); el.team.setAttribute('aria-label', '我方隊伍'); el.need = h('div', 'pk-need'); el.list = h('div', 'pk-mates'); add(el.team, el.need, el.list); add(root, el.team);
      el.ev = h('div', 'pk-eval hidden'); el.ev.setAttribute('role', 'status'); add(root, el.ev);
    },
    sync: function (v) { V = v; if (!v) { for (var k in rows) if (rows[k].box.parentNode) rows[k].box.parentNode.removeChild(rows[k].box); rows = {}; el.sig = ''; this.hide(); } draw(); },
    redraw: function () { if (V) draw(); },
    faces: function () { for (var k in rows) { rows[k].c = null; } if (V) draw(); },      // 角色圖的檔案載好了：重畫頭像
    tick: quiet,
    review: function (ev, skip) {
      clear(el.ev); var f = h('canvas', 'pk-evface'), tx = h('div', 'tx'), m = ev[1] ? roleOf(ev[1]) : ''; f.width = f.height = 26; if (ev[1]) face(f, ev[1]);
      add(tx, add(h('div', 'who'), h('b', null, ev[2] + (ev[1] ? '（' + PA.CHARACTERS.get(ev[1]).name + '）' : '')), m ? roleIcon(m) : null, h('span', 'pk-note', '隊伍評估')));
      ev[3].forEach(function (s, i) { add(tx, add(h('p'), h('em', 'k' + i, ['優點', '缺點', '打法'][i]), h('span', null, ev[1] ? s : s.replace(/^(優點：|缺點：|建議打法)/, '')))); });
      add(el.ev, ev[1] ? f : null, tx, btn('pk-skip', '跳過 ›', skip)); el.ev.classList.remove('hidden');
    },
    hide: function () { if (el.ev) el.ev.classList.add('hidden'); },
    roleIcon: roleIcon
  };
})();
