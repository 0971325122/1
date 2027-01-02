/*
 * PIXEL ARENA V0.55 - 全螢幕選角畫面
 *
 * V0.72：大廳選好模式和地圖 → 「開始」→ 這裡（選角階段，最多 60 秒，伺服器計時：server/draft.js）→ 「確認」→ 全隊都確認或時間到 → 隊伍評估 → 進場。劇本模式跳過（角色是固定的）。
 *   隊伍欄、預設詞、評估在 pickteam.js。換角色、裝備、確認都送給伺服器；沒有分隊的模式一樣走這裡，只是沒有隊伍欄和評估。
 *   左：角色格（頭像、名字、定位顏色），一定一眼看完，不用捲動；右：重點資訊；下：投擲物、裝備、出戰。手機直拿時上面是畫面、中間重點、下面角色格左右滑。
 *   背景：做好平視動畫的角色由 pickanim.js 播（登場 → 停留 → 按出戰時的攻擊動作），其他的先用 pickstage.js 的放大角色圖；角色的一句話、難度、長條在 pickinfo.js；定位、技能、完整數值都直接用大廳圖鑑的那一份（lobby.js），這裡不另外寫。
 *   選了誰、帶什麼馬上記進 PA.Lobby.choose()（和「快速加入」同一份），每個角色各自記得自己上次的投擲物和裝備。
 *
 * 對外：init()、open()、close()、key(e, typing)（input.js 問，回傳 true = 這個鍵處理掉了）、
 *       status()（連線狀態變了）、failed(原因)、entered()（進場成功）、covers（蓋住整個畫面，後面不用畫）。
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var v = null, sendT = 0, tickT = 0, endAt = 0, acted = false, done = false;      // V0.72：伺服器的選角狀態（null = 還沒連上）；換角色隔一下才送；倒數；出戰動作播完了、已經告訴伺服器
  var broken = {};      // broken：動畫檔載不到的角色，這一次改用放大的角色圖
  var BLACK_MS = 360;                                   // 按下出戰：畫面收黑幾毫秒
  var el = {}, on = false, going = 0, leaving = false, touched = 0, id = '', list = [], cells = {}, pop = null, popFrom = null, more = false, want = 0, cols = 4, tall = false, warmT = 0, tick = 0;
  var SLOT = { t: '投擲物', h: '頭部', b: '身體', x: '特殊' };

  function now() { return window.performance.now(); }
  function $(q) { return document.getElementById(q); }
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = String(text); return n; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function cls(n, c, v) { n.classList.toggle(c, !!v); }
  function beep(name) { try { PA.Audio.init(); PA.Audio.play(name || 'ui'); } catch (e) { /* 沒有聲音不影響操作 */ } }
  function btn(c, text, fn) { var b = h('button', c, text); b.type = 'button'; b.addEventListener('click', function (e) { if (!b.disabled) fn(e, b); }); return b; }
  function icon(kind, ref, px) { var c = h('canvas', 'pk-ic'); c.width = c.height = px || 28; try { PA.Sprites.drawIcon(c, kind, ref); } catch (e) { /* 圖示畫不出來就留空 */ } return c; }
  function focus(n) { try { n.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  function char() { return PA.CHARACTERS.get(id); }

  // ------------------------------------------------------------------ 骨架（只建一次）
  function build() {
    var root = el.root = $('pick'); if (!root || el.stage) return;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '選擇角色');
    el.stage = h('canvas', 'pk-stage'); el.stage.width = PA.PickStage.W; el.stage.height = PA.PickStage.H; el.stage.setAttribute('aria-hidden', 'true');
    el.top = h('div', 'pk-top'); el.where = h('span', 'pk-where');
    el.back = btn('pk-back', '‹ 返回大廳', function () { beep(); PA.Pick.close(); });
    add(el.top, el.back, el.where, el.clock = h('span', 'pk-clock'), h('span', 'pk-tip', '方向鍵 換角色　Enter 確認　Esc 返回')); el.clock.setAttribute('role', 'timer');
    el.grid = h('div', 'pk-grid'); el.grid.setAttribute('role', 'group'); el.grid.setAttribute('aria-label', '角色');
    el.info = h('div', 'pk-info');
    el.foot = h('div', 'pk-foot'); el.gear = h('div', 'pk-gear'); el.msg = h('div', 'pk-msg'); el.msg.setAttribute('role', 'status');
    el.go = btn('pk-go', '確認', go); el.go.id = 'pick-go';
    add(el.foot, el.gear, el.msg, el.go);
    el.pop = h('div', 'pk-pop hidden'); el.more = h('div', 'pk-more hidden'); el.black = h('div', 'pk-black');
    add(root, el.stage, el.top, el.grid, el.info); PA.PickTeam.build(root, { pop: el.pop, send: send, open: openPop, close: closePop, say: say, id: function () { return id; }, select: function (c) { if (c === id) return true; if (locked()) { say(LOCKED); return false; } select(c); flush(); return id === c; } });
    add(root, el.foot, el.pop, el.more, el.black);
    // 點到小視窗以外的地方：收起來
    root.addEventListener('pointerdown', function (e) { if (leaving && now() - going > 250) { skip(); return; } if (pop && !inside(e.target, el.pop) && !inside(e.target, popFrom)) closePop(); });
    window.addEventListener('resize', fit);
  }
  function inside(n, box) { while (n) { if (n === box) return true; n = n.parentNode; } return false; }

  // ------------------------------------------------------------------ 角色格
  // 照定位排（同一種顏色排在一起），測試用角色放最後
  function sorted() {
    var R = PA.ROLES, rank = function (c) { return (c.test ? 100 : 0) + (R.has(c) ? R.LIST.indexOf(R.of(c).main) : 50); };
    return PA.Lobby.chars().slice().sort(function (a, b) { return rank(a) - rank(b) || a.idx - b.idx; });
  }
  function drawGrid() {
    clear(el.grid); cells = {}; list = sorted();
    list.forEach(function (c) {
      var R = PA.ROLES, role = R.has(c) ? R.of(c).main : '', b = btn('pk-cell', null, function () { if (c.id !== id) { beep(); select(c.id); } });
      var face = h('canvas', 'pk-face'); face.width = face.height = 26;
      b.setAttribute('data-id', c.id); b.setAttribute('aria-label', c.name + (role ? '，' + R.nameOf(R.of(c)) : '') + (c.test ? '，測試用' : ''));
      b.style.setProperty('--n', String(Math.max(4, c.name.length)));
      var shut = PA.CHARACTERS.unfit(c, PA.Lobby.mode()); cls(b, 'shut', !!shut); if (shut) b.setAttribute('aria-label', b.getAttribute('aria-label') + '，' + shut);      // V0.68：需要隊友的角色
      add(b, face, shut ? h('em', 'pk-shut', shut) : null, h('span', 'pk-name', c.name), h('i', 'pk-role' + (role ? ' lb-role-main r-' + role : '')), c.test ? h('em', 'pk-test', '測試') : null);
      cells[c.id] = { b: b, face: face, done: false }; add(el.grid, b);
    });
    cls(el.grid, 'many', list.length > 14);
    fit();
  }
  // 頭像、背景趁空檔一個一個算：先算好的不用等，也不會讓畫面停住
  function warm() {
    warmT = 0; if (!on) return;
    var i, c, q;
    for (i = 0; i < list.length; i++) { c = list[i]; q = cells[c.id]; if (!q.done) { q.done = true; try { PA.PickStage.face(q.face, c.id); } catch (e) { /* 留空 */ } later(); return; } }
    for (i = 0; i < list.length; i++) if (!PA.PickStage.ready(list[i].id)) { PA.PickStage.still(list[i].id); later(60); return; }      // 頭像都好了：背景也先算起來，換角色時直接貼
  }
  function later0() { later(); }
  function later(ms) { if (!warmT) warmT = window.setTimeout(warm, ms || 0); }
  // 算出每一格多大：在這塊地方裡放得下全部，而且越大越好
  function fit() {
    if (!on || !el.grid) return;
    var vw = window.innerWidth || 0, vh = window.innerHeight || 0, n = list.length || 1, box, W, H, c, r, w, best = 0, gap = 6;
    tall = vh > vw * 1.05; cls(el.root, 'tall', tall);
    if (tall) { el.grid.style.setProperty('--rows', vh >= 720 ? '2' : '1'); el.grid.style.removeProperty('--cw'); cols = Math.ceil(n / (vh >= 720 ? 2 : 1)); reveal(); return; }
    box = el.grid.getBoundingClientRect(); W = box.width - 14; H = box.height - 14;
    for (c = 2; c <= 8; c++) { r = Math.ceil(n / c); w = Math.floor(Math.min((W - gap * (c - 1)) / c, (H - gap * (r - 1)) / r / 1.2)); if (w > best) { best = w; cols = c; } }
    best = Math.max(30, Math.min(110, best));
    el.grid.style.setProperty('--cols', String(cols)); el.grid.style.setProperty('--cw', best + 'px');
  }
  function reveal() { var q = cells[id]; if (tall && q && q.b.scrollIntoView) try { q.b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* ignore */ } }

  // ------------------------------------------------------------------ 選一個
  function select(nid, first) {
    if (!cells[nid]) nid = list.length ? list[0].id : nid;
    if (!first && nid !== id && locked()) { say(LOCKED); return; }
    touched = now();
    if (cells[id]) { cls(cells[id].b, 'on', false); cells[id].b.setAttribute('aria-pressed', 'false'); }
    id = nid;
    var q = cells[id]; if (q) { cls(q.b, 'on', true); q.b.setAttribute('aria-pressed', 'true'); }
    closePop(); say('');
    if (!first) { PA.Lobby.choose(PA.Lobby.gearOf(id)); sendSoon(); }
    if (PA.Sprites.want && PA.CHARACTERS.has(id)) PA.Sprites.want(PA.CHARACTERS.get(id).idx, 0, true);      // V0.74：選到誰，誰的對戰圖集先算
    if (PA.Packs && !PA.Packs.hasChar(PA.CHARACTERS.get(id).idx)) PA.Packs.ready(PA.Packs.ofChar(PA.CHARACTERS.get(id).idx), function (w) { return function () { if (on && !going && id === w) paint(); }; }(id));      // V0.74：選到誰，誰的程式先載
    reveal(); drawInfo(); drawGear(); paint(); status(); PA.PickTeam.redraw();
  }
  // 背景：連續快速切換時一幀只畫最後選的那一個
  function paint() {
    var A = PA.PickAnim, anim = A && A.has(id) && !broken[id]; if (A && !anim) A.stop();
    if (anim) { var who = id; if (on && !going) A.show(el.stage, who, function () { broken[who] = true; if (on && id === who) paint(); }); return; }
    if (!want) want = window.requestAnimationFrame(function () { want = 0; if (on && !PA.PickStage.waiting) el.stage.getContext('2d').drawImage(PA.PickStage.still(id), 0, 0); });
  }

  // ------------------------------------------------------------------ 右邊的重點資訊
  // 一個角色全部的武器和技能，照按鍵排成一排
  function moves(c) {
    var out = [], CH = PA.CHARACTERS, KEYS = CH.slotKeys || ['Q', 'E', 'C'];
    function skill(k, key, note) { if (k) out.push({ key: key, name: k.name, desc: k.desc, note: note, kind: k.kind === 'weapon' ? 'skill' : 'cskill', ref: k.kind === 'weapon' ? k.ref : c.id + ':' + k.uid }); }
    PA.Lobby.weapons(c).forEach(function (w, i) { out.push({ key: String(i + 1), name: w.name, desc: w.trait || w.desc || '', note: w.type === 'gun' ? '遠程武器' : '近戰武器', kind: 'weapon', ref: w.id }); });
    PA.Lobby.weapons(c).forEach(function (w) { ((c.weaponSkills && c.weaponSkills[w.id]) || []).forEach(function (k, i) { skill(k, KEYS[i], '拿「' + w.name + '」的時候'); }); });
    (c.skills || []).forEach(function (k, i) { skill(k, KEYS[i]); });
    if (c.sets) c.sets.list.forEach(function (g) { g.own.forEach(function (k, i) { skill(k, KEYS[i], '技能組「' + g.name + '」（按 ' + (CH.setKey || 'X') + ' 切換）'); }); });
    if (c.covenant) out.push({ key: '右鍵', name: c.covenant.name, desc: c.covenant.desc, kind: 'weapon', ref: 'covenant' });
    skill(c.aux, CH.auxKey || 'V'); skill(c.ult, CH.ultKey || 'R'); skill(c.mount, CH.mountKey || 'X'); skill(c.guise, CH.mountKey || 'X');
    if (c.flight) out.push({ key: '空白', name: c.flight.name, desc: c.flight.desc, kind: 'cfly', ref: c.flight.burstRadius > 0 ? 'wing' : 'bat' });
    if (c.slide) out.push({ key: '空白', name: c.slide.name, desc: c.slide.desc, kind: 'cfly', ref: 'slide' });
    return out;
  }
  function drawInfo() {
    var c = char(), q = PA.PickInfo.get(id), box = el.info, i; clear(box);
    add(box, add(h('div', 'pk-title'), h('b', null, c.name), c.test ? h('span', 'pk-badge', '測試用') : null, btn('pk-detail', '詳細資料', function () { beep(); showMore(); })), PA.Lobby.roleTags(c));
    if (q.play) add(box, h('div', 'pk-play', q.play));
    if (q.hard) {
      var st = h('div', 'pk-hard'); st.setAttribute('aria-label', '難度 ' + q.hard + ' 顆星，最多 3 顆'); add(st, h('span', 'k', '難度'));
      for (i = 1; i <= 3; i++) add(st, h('i', i <= q.hard ? 'on' : '', '★')); add(box, st);
    }
    var bars = h('div', 'pk-bars');
    PA.PickInfo.bars(c).forEach(function (b) {
      if (!b.v) return; var v = h('i'); v.style.width = Math.round(b.v * 100) + '%';
      add(bars, add(h('div', 'pk-bar ' + b.id), h('span', 'k', b.name), add(h('span', 'pk-track'), v)));
    });
    add(box, bars);
    var lim = PA.Lobby.limits(c, PA.Lobby.mode()); if (lim.length) add(box, h('div', 'pk-limit', lim.join('；')));
    var row = h('div', 'pk-skills');
    moves(c).forEach(function (m) {
      var b = btn('pk-skill', null, function () { beep(); if (popFrom === b) closePop(); else showSkill(m, b); });
      b.setAttribute('aria-label', m.key + ' ' + m.name); add(b, icon(m.kind, m.ref), h('span', 'pk-key', m.key)); add(row, b);
    });
    add(box, row);
  }

  // ------------------------------------------------------------------ 小視窗：技能說明、換投擲物或裝備
  function closePop(back) {
    if (!pop) return; var f = popFrom; pop = null; popFrom = null; cls(el.pop, 'hidden', true); clear(el.pop); if (f) cls(f, 'open', false);
    if (back && f && f.parentNode) focus(f); else if (cells[id]) focus(cells[id].b);
  }
  function openPop(kind, from) { if (popFrom) cls(popFrom, 'open', false); pop = kind; popFrom = from; clear(el.pop); el.pop.className = 'pk-pop is-' + kind; cls(from, 'open', true); }
  function showSkill(m, from) {
    openPop('skill', from);
    add(el.pop, add(h('div', 'pk-pop-head'), h('span', 'pk-key', m.key), h('b', null, m.name)), m.note ? h('div', 'pk-note', m.note) : null, m.desc ? h('div', 'pk-desc', m.desc) : null);
  }
  function options(slot) {
    if (slot === 't') return [['', '不帶', '']].concat((PA.weaponConfig.throwIds || Object.keys(PA.THROWABLES)).map(function (i) { var t = PA.THROWABLES[i]; return [i, t.name + ' ×' + t.count, t.desc]; }));
    return [['', '不裝', '']].concat(Object.keys(PA.EQUIPMENT).filter(function (i) { return PA.EQUIPMENT[i].slot === slot; }).map(function (i) { return [i, PA.EQUIPMENT[i].name, PA.EQUIPMENT[i].desc]; }));
  }
  function worn(d, slot) { return (slot === 't' ? d.t : d.e[slot]) || ''; }
  function showGear(slot, from) {
    var now = worn(PA.Lobby.gearOf(id), slot);
    openPop('gear', from); add(el.pop, add(h('div', 'pk-pop-head'), h('b', null, SLOT[slot]), h('span', 'pk-note', '只換' + char().name + '的')));
    options(slot).forEach(function (o) {
      var b = btn('pk-opt' + (o[0] === now ? ' on' : ''), null, function () {
        var d = JSON.parse(JSON.stringify(PA.Lobby.gearOf(id))); beep(); if (slot === 't') d.t = o[0] || null; else d.e[slot] = o[0] || null;
        if (locked()) { closePop(); say(LOCKED); return; }
        PA.Lobby.choose(d); sendSoon(); closePop(); drawGear();
      });
      b.setAttribute('data-v', o[0]); b.setAttribute('aria-pressed', o[0] === now ? 'true' : 'false');
      add(b, o[0] ? icon(slot === 't' ? 'throw' : 'equip', o[0]) : h('span', 'pk-none', '—'), add(h('span', 'tx'), h('b', null, o[1]), o[2] ? h('span', null, o[2]) : null)); add(el.pop, b);
    });
  }
  function drawGear() {
    var d = PA.Lobby.gearOf(id), m = PA.Lobby.mode(); clear(el.gear);
    ['t', 'h', 'b', 'x'].forEach(function (slot) {
      var v = worn(d, slot), off = slot === 't' && m && !m.throwables, lock = slot === 'b' && char().noArmor, name = off ? '這個模式沒有' : lock ? '不能裝備護甲' : v ? (slot === 't' ? PA.THROWABLES[v].name : PA.EQUIPMENT[v].name) : (slot === 't' ? '不帶' : '不裝');
      var b = btn('pk-slot', null, function () { beep(); if (popFrom === b) closePop(); else showGear(slot, b); });
      b.disabled = !!off || !!lock; b.setAttribute('data-slot', slot); b.title = SLOT[slot] + '：' + name; b.setAttribute('aria-label', b.title);
      add(b, v && !off ? icon(slot === 't' ? 'throw' : 'equip', v) : h('span', 'pk-none', '—'), h('span', 'pk-slot-name', SLOT[slot])); add(el.gear, b);
    });
  }

  // ------------------------------------------------------------------ 詳細資料：直接用圖鑑的內容
  function showMore() {
    closePop(); more = true; clear(el.more); cls(el.more, 'hidden', false);
    var body = add(h('div', 'pane'), PA.Lobby.detail(char())), x = btn('pk-close', '關閉', function () { beep(); hideMore(); });
    add(el.more, add(h('div', 'pk-more-box'), add(h('div', 'pk-more-head'), h('b', null, char().name + '　詳細資料'), x), body)); focus(x);
  }
  function hideMore() { more = false; cls(el.more, 'hidden', true); clear(el.more); if (cells[id]) focus(cells[id].b); }

  // ------------------------------------------------------------------ 選角階段（V0.72）：和伺服器對狀態
  var LOCKED = '你已經確認了，按「改選」才能換';
  function locked() { return !!(v && v.lock); }
  function send(d) { if (PA.Net && PA.Net.pickSend) PA.Net.pickSend(d); }
  // 方向鍵一路按過去不要每一格都送
  function sendSoon() { if (sendT) window.clearTimeout(sendT); sendT = window.setTimeout(flush, 150); }
  function flush() { if (sendT) { window.clearTimeout(sendT); sendT = 0; } if (v && v.st === 'pick' && !v.lock) send(['c', PA.Lobby.gearOf(id)]); }
  function sync(s) {
    if (!on) return; var fresh = !v; v = s;
    if (!s) { PA.PickTeam.sync(null); clock(); status(); return; }      // 斷線了：連回來會再收到一份
    endAt = now() + s.left * 1000; PA.PickTeam.sync(s);
    if (fresh && s.st === 'pick') flush();                 // 等連線的時候已經換過角色
    clock(); status(); if (s.st === 'out' && !leaving && !going) leave();
  }
  function clock() {
    if (!on || !el.clock) return; var n = v ? Math.max(0, Math.ceil((endAt - now()) / 1000)) : -1, t = n < 0 || v.st !== 'pick' ? '' : String(n);
    if (el.clock.textContent !== t) { el.clock.textContent = t; el.clock.setAttribute('aria-label', t ? '剩 ' + t + ' 秒' : ''); cls(el.clock, 'hot', n >= 0 && n <= 10); if (t && n <= 5) beep('ui'); }
    PA.PickTeam.tick();
  }

  // ------------------------------------------------------------------ 確認、進場
  function say(t) { if (el.msg) el.msg.textContent = t || ''; }
  function go() {
    if (!on || going) return;
    var bad = PA.CHARACTERS.unfit(char(), PA.Lobby.mode()); if (bad) { say(char().name + bad + '：「' + PA.Lobby.mode().name + '」沒有隊友，選不了'); return; }      // V0.68
    PA.Lobby.choose(PA.Lobby.gearOf(id));
    if (!v || !PA.Net || PA.Net.status !== 'online') { say(PA.Net && PA.Net.status !== 'online' && PA.Net.statusText ? PA.Net.statusText : '還在連線，等一下'); return; }
    if (v.st !== 'pick') return;
    if (v.lock) { beep(); v.lock = 0; send(['l', 0]); say(''); status(); return; }
    if (PA.Touch && PA.Touch.enterGame) PA.Touch.enterGame();      // 手機切成全螢幕：要在按下去的當下呼叫
    closePop(); say(''); beep('swap'); flush(); v.lock = 1; send(['l', 1, slotOf()]); status();
  }
  function slotOf() { var s = PA.Lobby.selection().slot; return typeof s === 'number' ? s : -1; }
  // 全隊都確認了（或時間到）：介面收起來，做出戰的動作；有隊伍評估就疊在上面。做完、看完才告訴伺服器可以進場
  function leave() {
    closePop(); if (more) hideMore(); say(''); going = now() || 1; leaving = true; acted = false; done = false; status(); cls(el.root, 'leaving', true);
    if (v.ev) PA.PickTeam.review(v.ev, skip);
    var A = PA.PickAnim; if (A) A.exit(played); else played();
  }
  function played() { if (!on || !leaving || acted) return; acted = true; if (!v || !v.ev) ready(); }
  function skip() { if (!leaving) return; if (!acted && PA.PickAnim) PA.PickAnim.skip(); if (!acted) played(); ready(); }
  function ready() { if (done) return; done = true; black(); var l = [id]; if (v) v.mates.forEach(function (m) { if (m[3]) l.push(m[3]); }); PA.Game.prepare(l, function () { if (on) send(['s']); }); }      // V0.74：自己和隊友的圖先準備好再說可以進場（畫面是黑的，不會凍住；太久伺服器會自己開始，進場前會再等一次）
  function black() { leaving = false; going = now() || 1; PA.PickTeam.hide(); cls(el.root, 'going', true); }
  function status() {
    if (!on || !el.go) return;
    var N = PA.Net, ok = N && N.status === 'online', shut = PA.CHARACTERS.unfit(char(), PA.Lobby.mode()), lock = locked(), t = going ? '進場中…' : !ok || !v ? '連線中…' : lock ? '改選' : shut ? shut : '確認', w = v && v.wait;
    if (el.go.textContent !== t) el.go.textContent = t; cls(el.go, 'lock', lock); cls(el.root, 'locked', lock);
    el.go.disabled = !ok || !v || !!going || (!!shut && !lock);
    if (lock && !going) say(w[1] > 1 ? '已確認，等其他人（' + w[0] + '/' + w[1] + '）' : '已確認'); else if (v && v.late && !going && !el.msg.textContent) say('戰鬥已經開始，確認後直接進場');
  }

  // ------------------------------------------------------------------ 方向鍵：往那個方向最近的一格
  function move(dx, dy) {
    var i = list.map(function (c) { return c.id; }).indexOf(id), n = list.length, j, rows;
    if (i < 0) return;
    if (tall) { rows = Math.ceil(n / cols); j = i + dx * rows + dy; }      // 直拿：一欄一欄往右排
    else j = i + dx + dy * cols;
    if (dy && !tall && j >= n && Math.floor(i / cols) < Math.floor((n - 1) / cols)) j = n - 1;      // 最後一排沒有排滿：停在最後一格
    if (j < 0 || j >= n) return;
    if (tick !== i) { tick = i; beep(); }
    select(list[j].id); if (cells[id]) focus(cells[id].b);
  }
  var DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  PA.Pick = {
    get isOpen() { return on; },
    get covers() { return on && !going; },
    get id() { return id; },
    get busy() { return on && !going && now() - touched < 900; },      // 正在換來換去：別的事（在背後算角色圖）先讓開
    init: function () {
      build(); if (!el.stage) return;
      window.setTimeout(function () { PA.PickStage.load(); }, 300);      // 在大廳就先抓好
      if (PA.Net && PA.Net.on) PA.Net.on('caps', function () { if (on && !going) { drawGrid(); select(PA.Lobby.current().c, true); PA.PickStage.load(later0); } });      // 測試用角色的開關變了
      if (PA.Net && PA.Net.on) PA.Net.on('pick', sync);
      if (PA.Settings && PA.Settings.on) PA.Settings.on(function (k) { if (k === 'serpentView') PA.PickStage.drop(); });
    },
    open: function () {
      if (on || !el.stage) return;
      on = true; going = 0; leaving = false; v = null; PA.PickTeam.sync(null); el.clock.textContent = ''; tickT = window.setInterval(clock, 200); broken = {}; if (PA.PickAnim) { PA.PickAnim.forget(); PA.PickAnim.preload(); } cls(el.root, 'hidden', false); cls(el.root, 'going', false); cls(el.root, 'leaving', false); cls(document.body, 'picking', true);
      el.where.textContent = PA.Lobby.where(); say('');
      touched = now(); drawGrid(); select(PA.Lobby.current().c, true); status();
      PA.PickStage.load(function () { if (!on) return; later(); paint(); PA.PickTeam.faces(); });      // 頭像和角色圖是一張事先畫好的小圖，載好了才畫
      if (cells[id]) focus(cells[id].b);
    },
    close: function () {
      if (!on) return;
      closePop(); if (more) hideMore(); on = false; going = 0; leaving = false; v = null; PA.PickTeam.sync(null); if (tickT) { window.clearInterval(tickT); tickT = 0; } if (sendT) { window.clearTimeout(sendT); sendT = 0; }
      if (PA.Net && PA.Net.picking) PA.Net.leave();      // 返回大廳：位子讓出來
      if (PA.PickAnim) PA.PickAnim.stop(); if (warmT) { window.clearTimeout(warmT); warmT = 0; }
      cls(el.root, 'hidden', true); cls(el.root, 'going', false); cls(el.root, 'leaving', false); cls(document.body, 'picking', false);
      if (PA.Lobby.refresh) PA.Lobby.refresh();
      var b = $('choose'); if (b && !(PA.Net && PA.Net.joined)) focus(b);
    },
    status: status,
    note: function (msg) { if (on && going) el.black.textContent = msg; },      // V0.74：畫面全黑的時候寫現在在準備什麼
    failed: function (msg) { if (!on) return; el.black.textContent = ''; going = 0; leaving = false; cls(el.root, 'going', false); cls(el.root, 'leaving', false); status(); say(msg); paint(); },
    // 進場了：等畫面收黑收完再露出戰場
    entered: function () {
      if (!on) return; if (!going || leaving) black(); var left = BLACK_MS - (now() - going), self = this;
      if (left <= 0) self.close(); else window.setTimeout(function () { self.close(); }, left);
    },
    key: function (e, typing) {
      if (!on || (PA.HUD && PA.HUD.settingsOpen)) return false;
      if (leaving && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space' || e.code === 'Escape')) skip();
      if (going) return e.code !== 'F5' && e.code !== 'F12';
      if (e.code === 'Escape') { beep(); if (more) hideMore(); else if (pop) closePop(true); else this.close(); return true; }
      if (typing || more) return false;
      var d = DIR[e.code], a = document.activeElement;
      if (pop === 'gear' && d) {                       // 換裝備的清單開著：上下選
        var o = [].slice.call(el.pop.querySelectorAll('.pk-opt')), i = o.indexOf(a); if (d[1]) focus(o[Math.max(0, Math.min(o.length - 1, i < 0 ? 0 : i + d[1]))]); return true;
      }
      if (d) { move(d[0], d[1]); return true; }
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
        if (a && a !== document.body && inside(a, el.root) && !a.getAttribute('data-id')) return false;      // 焦點在別的按鈕上：照那個按鈕
        go(); return true;
      }
      return false;
    }
  };
})();
