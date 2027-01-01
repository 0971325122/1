/*
 * PIXEL ARENA V0.36.2 - 神父的擁有者專屬被動：控制台（～）和管理員參考書（P）
 *
 * 只有「這條連線通過了管理員驗證」而且「自己正在使用神父」的人看得到、打得開；其他玩家的畫面上什麼都沒有。
 * 這裡只是畫面：真正的把關在伺服器（server/admin.js 每一條指令都重新檢查）。就算有人改了這個檔案把介面打開，送出去的指令一樣會被拒絕。
 *
 *   ～（鍵盤左上角那一顆）  從上方滑下黑色的控制台。Enter 送出、Tab 補完、上下鍵翻歷史，再按一次 ～ 或 Esc 關閉。
 *                           打開的時候角色停住（不送任何按鍵），遊戲不暫停。
 *   P                       黑底金字的管理員參考書：中文、英文、關鍵字都能搜尋；每一條有說明、參數、範例。點一下帶進控制台，不直接執行。
 *   輸入文字的時候（任何輸入框）P 和 ～ 不觸發；控制台自己的輸入框裡，～ 是「關閉」。
 *   觸控：設定頁有「開啟控制台」「開啟參考書」兩個按鈕。
 *
 * 管理員代碼在「設定 → 擁有者模式」輸入，只放在記憶體（public/js/net.js），不存進瀏覽器；勾「記住這台裝置」存的是伺服器發的 30 天通行證，不是代碼（V0.40.1）；單機版沒有代碼，網址有 &test 就開放。
 * 伺服器回來的字一律當成純文字顯示（textContent）。指令的清單、說明、Tab 補完用 shared/admin.js（PA.ADMIN），跟伺服器是同一份。
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var A = PA.ADMIN;
  var built = false, open = false, bookOpen = false, sending = false;
  var E = {}, hist = [], hi = -1, draft = '', tab = null, lastAllowed = false, tmShown = false, tmTop = -1;
  var LOG_MAX = 80, HIST_MAX = 50;

  function N() { return PA.Net; }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function myChar() { var n = N(); return n && n.char ? n.char : null; }
  // 看得到介面的條件：是管理員、在場上、自己用的角色有這個被動（神父；Boss 版沒有）
  function allowed() { var n = N(), c = myChar(); return !!(A && n && n.admin && n.joined && c && c.admin && !c.npc && !c.base); }
  function solo() { var n = N(); return !!PA.SOLO || !!(n && n.caps && n.caps.solo); }

  // 補完和本機先檢查用的名單：角色、地圖
  function ctx() {
    var chars = {}, maps = {}, i, L = PA.CHARACTERS && PA.CHARACTERS.list, M = PA.MAPS && PA.MAPS.order;
    if (L) for (i = 0; i < L.length; i++) if (!L[i].npc) chars[L[i].id] = true;
    if (M) for (i = 0; i < M.length; i++) maps[M[i]] = true;
    return { chars: chars, maps: maps };
  }
  // 場上有誰（控制台上面那一行）：編號就是指令裡的「目標」
  function roster() {
    var n = N(), r = n && n.roster, out = [], k;
    if (!r) return out;
    for (k in r) if (r.hasOwnProperty(k) && !r[k].npc && r[k].name) out.push(r[k]);
    out.sort(function (a, b) { return a.id - b.id; });
    return out;
  }

  // ------------------------------------------------------------------ 控制台
  function print(text, cls) {
    if (!built) return;
    var row = h('div', 'adm-line' + (cls ? ' ' + cls : ''), text);
    E.log.appendChild(row);
    while (E.log.childNodes.length > LOG_MAX) E.log.removeChild(E.log.firstChild);
    E.log.scrollTop = E.log.scrollHeight;
  }
  function hint() {
    if (!built) return;
    var v = E.input.value.replace(/^\s+/, ''), first = v.split(/\s+/)[0], c = null, i;
    for (i = 0; i < A.COMMANDS.length; i++) if (A.COMMANDS[i].id === first.toLowerCase() || A.COMMANDS[i].zh.replace(/\s+/g, '') === first) c = A.COMMANDS[i];
    if (c) E.hint.textContent = A.usage(c) + '　' + c.zh + (c.others !== 'no' ? '　※ 會影響其他真人的時候要再按一次 Enter' : '');
    else E.hint.textContent = v ? 'Tab 補完　↑↓ 歷史　打 help 看全部指令' : 'Enter 送出　Tab 補完　↑↓ 歷史　P 參考書　～ 或 Esc 關閉';
  }
  function who() {
    if (!built) return;
    var r = roster(), n = N(), parts = [], i;
    for (i = 0; i < r.length && i < 24; i++) parts.push('#' + r[i].id + ' ' + r[i].name + (n && r[i].id === n.myId ? '（你）' : ''));
    E.who.textContent = parts.length ? '場上：' + parts.join('　') : '';
  }
  function show(on) {
    if (!built) return;
    on = !!on && allowed();
    if (on === open) { if (on) E.input.focus(); return; }
    open = on;
    E.con.classList.toggle('open', on);
    E.con.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) { who(); hint(); if (!E.log.childNodes.length) print('管理員控制台。打 help 看全部指令，按 P 打開管理員參考書。', 'dim'); setTimeout(function () { if (open) E.input.focus(); }, 0); }
    else { E.input.blur(); tab = null; }
  }
  function send() {
    var line = E.input.value.replace(/\s+/g, ' ').trim(), n = N();
    if (!line || sending) return;
    var local = A.parse(line, ctx());
    if (!local.ok) { print('✗ ' + local.error, 'bad'); return; }      // 寫錯的不送出去，也不放進歷史
    print('> ' + line, 'me');
    if (hist[hist.length - 1] !== line) { hist.push(line); if (hist.length > HIST_MAX) hist.shift(); }
    hi = -1; draft = ''; tab = null;
    sending = true;
    n.adminRun(line, function (r) {
      sending = false;
      r = r || {};
      var msg = typeof r.msg === 'string' ? r.msg : (typeof r.error === 'string' ? r.error : (r.ok ? '好了' : '伺服器沒有回應')), i;
      if (r.confirm) { print('？ ' + msg, 'warn'); return; }            // 輸入框裡的字留著：再按一次 Enter 就是確認
      print((r.ok ? '✓ ' : '✗ ') + msg, r.ok ? 'ok' : 'bad');
      if (r.lines && r.lines.length) for (i = 0; i < r.lines.length && i < 40; i++) print('　' + String(r.lines[i]), 'dim');
      if (r.ok || r.denied) { if (E.input.value.replace(/\s+/g, ' ').trim() === line) E.input.value = ''; hint(); }
      who();
    });
  }
  function complete() {
    var v = E.input.value, list, i;
    if (!tab || tab.value !== v) {
      list = A.complete(v, ctx());
      var m = /^(.*\s)?(\S*)$/.exec(v), a = v.replace(/^\s+/, '').split(/\s+/);
      // 目標：補上場上的人的編號
      if (a.length > 1) {
        var c = null; for (i = 0; i < A.COMMANDS.length; i++) if (A.COMMANDS[i].id === a[0].toLowerCase() || A.COMMANDS[i].zh.replace(/\s+/g, '') === a[0]) c = A.COMMANDS[i];
        var arg = c && c.args[a.length - 2];
        if (arg && (arg.t === 'player' || arg.t === 'target')) { var r = roster(); for (i = 0; i < r.length; i++) if (String(r[i].id).indexOf(m[2]) === 0) list.push(String(r[i].id)); }
      }
      if (!list.length) { E.hint.textContent = '沒有可以補的'; return; }
      tab = { head: m[1] || '', list: list, i: -1, value: v };
    }
    tab.i = (tab.i + 1) % tab.list.length;
    E.input.value = tab.head + tab.list[tab.i] + (tab.list.length === 1 ? ' ' : '');
    tab.value = E.input.value;
    E.hint.textContent = tab.list.length > 1 ? tab.list.slice(0, 14).join('　') + (tab.list.length > 14 ? '　…' : '') : E.hint.textContent;
    if (tab.list.length === 1) { tab = null; hint(); }
  }
  function history(d) {
    if (!hist.length) return;
    if (hi < 0) { if (d > 0) return; draft = E.input.value; hi = hist.length; }
    hi += d;
    if (hi >= hist.length) { hi = -1; E.input.value = draft; }
    else { if (hi < 0) hi = 0; E.input.value = hist[hi]; }
    tab = null; hint();
    setTimeout(function () { try { E.input.setSelectionRange(E.input.value.length, E.input.value.length); } catch (e) { /* 不支援就算了 */ } }, 0);
  }
  // 控制台輸入框裡的按鍵。一律回傳 true（遊戲不要再處理）
  function inputKey(e) {
    var c = e.code;
    if (e.isComposing) return true;                      // 輸入法選字中
    if (c === 'Enter' || c === 'NumpadEnter') { e.preventDefault(); send(); }
    else if (c === 'Tab') { e.preventDefault(); complete(); }
    else if (c === 'ArrowUp') { e.preventDefault(); history(-1); }
    else if (c === 'ArrowDown') { e.preventDefault(); history(1); }
    else if (c === 'Escape' || c === 'Backquote') { e.preventDefault(); show(false); }
    return true;
  }

  // ------------------------------------------------------------------ 管理員參考書
  var TYPE = {
    player: function () { return '玩家編號（控制台上面那一行的 # 號碼）'; },
    target: function () { return '玩家編號、bots（所有電腦）或 all（自己以外的所有人）'; },
    char: function () { return '角色的英文 id（按 Tab 可以補完）'; },
    botchar: function () { return '角色的英文 id，或 random'; },
    map: function () { return '地圖的英文 id（按 Tab 可以補完）'; },
    cmd: function () { return '指令的名字'; },
    level: function () { var o = [], i; for (i = 0; i < A.LEVELS.length; i++) o.push(A.LEVELS[i] + '（' + A.LEVEL_NAMES[A.LEVELS[i]] + '）'); return o.join('、'); },
    'enum': function (a) { return a.v.join('、'); },
    'int': function (a) { return a.min + ' ~ ' + a.max + ' 的整數'; }
  };
  function fill(text) {                                   // 帶進控制台，不執行
    book(false);
    show(true);
    if (!open) return;
    E.input.value = text; tab = null; hi = -1; hint();
    setTimeout(function () { if (open) { E.input.focus(); try { E.input.setSelectionRange(text.length, text.length); } catch (e) { /* 不支援就算了 */ } } }, 0);
  }
  function entry(c) {
    var box = h('div', 'adm-entry'), head = h('button', 'adm-entry-head'), i, a;
    head.type = 'button';
    add(head, h('b', null, c.id), h('span', null, c.zh), c.affects ? h('i', null, c.others === 'no' ? '測試場' : '測試場 · 影響其他人要確認') : h('i', 'free', '不影響對戰'));
    head.addEventListener('click', function () { fill(c.args.length ? c.id + ' ' : c.id); });
    add(box, head, h('div', 'adm-desc', c.desc), h('div', 'adm-use', '用法　' + A.usage(c)));
    if (c.args.length) {
      var ul = h('div', 'adm-args');
      for (i = 0; i < c.args.length; i++) { a = c.args[i]; add(ul, add(h('div', null), h('b', null, a.n), h('span', null, (a.opt ? '可以不寫' + (a.def !== undefined ? '（不寫 = ' + a.def + '）' : '') : '必填') + '：' + (TYPE[a.t] ? TYPE[a.t](a) : a.t)))); }
      add(box, ul);
    }
    var ex = h('div', 'adm-ex');
    add(ex, h('span', null, '範例'));
    c.ex.forEach(function (x) { var b = h('button', null, x); b.type = 'button'; b.addEventListener('click', function () { fill(x); }); add(ex, b); });
    return add(box, ex);
  }
  function renderBook() {
    var list = A.search(E.search.value), i;
    while (E.list.firstChild) E.list.removeChild(E.list.firstChild);
    for (i = 0; i < list.length; i++) add(E.list, entry(list[i]));
    if (!list.length) add(E.list, h('div', 'adm-none', '找不到「' + E.search.value.trim() + '」。試試中文（傳送）、英文（teleport）或指令的名字（tp）。'));
    E.count.textContent = list.length + ' / ' + A.COMMANDS.length;
  }
  function book(on) {
    if (!built) return;
    on = !!on && allowed();
    if (on === bookOpen) return;
    bookOpen = on;
    E.book.classList.toggle('open', on);
    E.book.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) { renderBook(); if (!coarse()) setTimeout(function () { if (bookOpen) E.search.focus(); }, 0); }
    else { E.search.blur(); if (open) E.input.focus(); }
  }
  function coarse() { try { return window.matchMedia && window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } }

  // ------------------------------------------------------------------ 設定頁：管理員代碼、觸控用的按鈕
  function say(text, cls) { E.msg.textContent = text; E.msg.className = 'owner-msg' + (cls ? ' ' + cls : ''); }
  function minutes(s) { return Math.max(1, Math.ceil((s || 0) / 60)); }
  function syncSettings(res) {
    if (!built) return;
    var n = N(), c = n && n.caps, isSolo = solo(), canCode = !!(c && c.adminSet && !isSolo);
    E.row.classList.toggle('hidden', !canCode);
    E.msg.classList.toggle('hidden', !(canCode || (isSolo && n && n.urlTest && n.testChars)));
    E.open.classList.toggle('hidden', !allowed());
    if (n && n.adminKept && !isSolo) E.keep.checked = true;
    if (n && n.admin) say(isSolo ? '單機版（網址有 &test）：使用神父進場後，按 ～ 開控制台、按 P 開管理員參考書。' : '管理員模式已開啟：使用神父進場後，按 ～ 開控制台、按 P 開管理員參考書。用過影響對戰的指令，那一場會標記為測試場、不計戰績。' + (n.adminKept ? '這台裝置已經記住，30 天內不用再輸入；按「登出」就會忘掉。' : ''), 'on');
    else if (res && res.reason === 'wrong') say('代碼不正確' + (res.left ? '，還可以再試 ' + res.left + ' 次。' : '。'), 'bad');
    else if (res && res.reason === 'pass') say('這台裝置記住的已經失效（超過 30 天，或代碼換過了），請再輸入一次代碼。', 'bad');
    else if (res && res.reason === 'locked') say('輸入錯誤太多次，請 ' + minutes(res.wait) + ' 分鐘後再試。', 'bad');
    else if (res && res.reason === 'owner') say('要先在上面輸入擁有者代碼。', 'bad');
    else if (res && res.reason === 'off') say('這台伺服器沒有設定管理員代碼（主機的環境變數 PA_ADMIN_CODE）。', 'bad');
    else if (res && res.error) say(res.error, 'bad');
    else say(canCode ? '管理員代碼跟擁有者代碼是分開的兩組；沒有勾「記住這台裝置」的話，重新整理就要再輸入一次。共用的電腦不要勾。' : '', '');
  }
  function applyCode() {
    var v = E.code.value.trim();
    if (!v) { say('請先輸入代碼。', 'bad'); return; }
    say('檢查中…', '');
    E.code.value = '';
    N().adminAuth(v, function (res) { syncSettings(res); }, E.keep.checked);
  }
  function closeSettings() { if (PA.HUD && PA.HUD.toggleSettings) PA.HUD.toggleSettings(false); }

  // ------------------------------------------------------------------ 畫面
  function build() {
    if (built || !A || !document.body) return;
    var game = document.body;
    // 測試場的標示（所有人都看得到：這一場不計戰績）
    E.tm = h('div', 'adm-tm hidden', '測試場 · 這一場不計戰績和排行榜');
    // 控制台
    E.con = h('div', 'adm-console'); E.con.id = 'adm-console'; E.con.setAttribute('aria-hidden', 'true');
    E.who = h('div', 'adm-who'); E.log = h('div', 'adm-log'); E.hint = h('div', 'adm-hint');
    E.input = h('input', 'adm-input'); E.input.type = 'text'; E.input.maxLength = A.MAX_LINE; E.input.autocomplete = 'off'; E.input.spellcheck = false;
    E.input.setAttribute('autocapitalize', 'off'); E.input.setAttribute('autocorrect', 'off'); E.input.setAttribute('aria-label', '管理員指令');
    var go = h('button', 'adm-go', '送出'), bk = h('button', 'adm-go', '參考書'), cl = h('button', 'adm-go', '關閉');
    go.type = bk.type = cl.type = 'button';
    go.addEventListener('click', function () { send(); E.input.focus(); });
    bk.addEventListener('click', function () { book(!bookOpen); });
    cl.addEventListener('click', function () { show(false); });
    add(E.con, E.who, E.log, add(h('div', 'adm-bar'), h('span', 'adm-prompt', '>'), E.input, go, bk, cl), E.hint);
    E.input.addEventListener('input', function () { tab = null; hint(); });
    // 參考書
    E.book = h('div', 'adm-book'); E.book.id = 'adm-book'; E.book.setAttribute('aria-hidden', 'true');
    var bkName = '管理員參考書', bkEn = "Administrator's Reference";
    E.search = h('input', 'adm-search'); E.search.type = 'search'; E.search.placeholder = '搜尋：中文、英文、關鍵字（例如 無敵、teleport、電腦）'; E.search.autocomplete = 'off'; E.search.spellcheck = false;
    E.search.setAttribute('aria-label', '搜尋指令');
    E.count = h('span', 'adm-count'); E.list = h('div', 'adm-list');
    var x = h('button', 'adm-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', '關閉參考書'); x.addEventListener('click', function () { book(false); });
    add(E.book, add(h('div', 'adm-book-page'),
      add(h('div', 'adm-book-head'), add(h('div', 'adm-book-title'), h('b', null, bkName), h('span', null, bkEn)), x),
      add(h('div', 'adm-book-find'), E.search, E.count),
      h('div', 'adm-book-note', '點指令或範例會帶進控制台，不會直接執行。'), E.list));
    E.search.addEventListener('input', renderBook);
    add(game, E.tm, E.book, E.con);
    // 設定頁
    var anchor = document.getElementById('owner-msg');
    if (anchor && anchor.parentNode) {
      E.row = h('div', 'set hidden'); E.row.id = 'admin-row';
      E.code = h('input'); E.code.type = 'password'; E.code.id = 'admin-code'; E.code.maxLength = 200; E.code.autocomplete = 'off'; E.code.spellcheck = false; E.code.placeholder = '輸入代碼';
      var ok = h('button', 'ghost', '套用'), out = h('button', 'ghost', '登出'); ok.type = out.type = 'button';
      E.keep = h('input'); E.keep.type = 'checkbox'; E.keep.id = 'admin-keep';
      add(E.row, h('span', null, '管理員代碼'), add(h('span', 'owner-in adm-login'), E.code, ok, out, add(h('label', 'adm-keep'), E.keep, h('span', null, '記住這台裝置 30 天'))));
      E.msg = h('div', 'owner-msg hidden'); E.msg.id = 'admin-msg';
      E.open = h('div', 'set hidden'); E.open.id = 'admin-open';
      var b1 = h('button', 'ghost', '開啟控制台'), b2 = h('button', 'ghost', '開啟參考書'); b1.type = b2.type = 'button';
      add(E.open, h('span', null, '神父的控制台'), add(h('span', 'owner-in'), b1, b2));
      anchor.parentNode.insertBefore(E.open, anchor.nextSibling);
      anchor.parentNode.insertBefore(E.msg, anchor.nextSibling);
      anchor.parentNode.insertBefore(E.row, anchor.nextSibling);
      ok.addEventListener('click', applyCode);
      E.code.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); applyCode(); } });
      E.code.addEventListener('keyup', function (e) { e.stopPropagation(); });
      out.addEventListener('click', function () { E.code.value = ''; E.keep.checked = false; N().adminOut(function () { syncSettings(null); }); });
      b1.addEventListener('click', function () { closeSettings(); show(true); });
      b2.addEventListener('click', function () { closeSettings(); book(true); });
    } else { E.row = h('div'); E.msg = h('div'); E.open = h('div'); E.code = h('input'); E.keep = h('input'); }
    built = true;
    var n = N();
    if (n && n.on) {
      n.on('admin', function (on, res) { syncSettings(res); });
      n.on('owner', function () { syncSettings(null); });
      n.on('leave', function () { show(false); book(false); });
    }
    syncSettings(null);
    tick();
  }
  // 測試場的標示放在上方比分面板的正下方（面板的高度看模式和螢幕），不要蓋住裡面的字
  function under() {
    var b = 0, y;
    ['hud-score', 'hud-heist', 'hud-clash', 'hud-clash-me', 'hud-ctf', 'hud-boss', 'hud-bag'].forEach(function (id) { var e = document.getElementById(id), r; if (!e || !e.offsetWidth || !e.getBoundingClientRect) return; r = e.getBoundingClientRect(); if (r.bottom > b && r.bottom < window.innerHeight * 0.45) b = r.bottom; });
    y = Math.round(b + 4); if (b > 0 && y !== tmTop) { tmTop = y; E.tm.style.top = y + 'px'; }
  }
  // 每 0.25 秒看一次：資格沒了（換掉神父、離開戰場、斷線）就收起來；測試場的標示跟著伺服器
  function tick() {
    var ok = allowed(), n = N();
    if (!ok && (open || bookOpen)) { book(false); show(false); }
    if (ok !== lastAllowed) { lastAllowed = ok; E.open.classList.toggle('hidden', !ok); }
    var tm = !!(n && n.joined && n.tm);
    if (tm !== tmShown) { tmShown = tm; tmTop = -1; E.tm.classList.toggle('hidden', !tm); }
    if (tm) under();
    setTimeout(tick, 250);
  }

  PA.Console = {
    /*
     * public/js/input.js 的 keydown 最前面呼叫。回傳 true = 這個按鍵我處理了（遊戲不要再動）。
     * typing：焦點在輸入框（任何輸入框）；enabled：遊戲現在收不收按鍵（選單、設定開著的時候是 false）
     */
    key: function (e, typing, enabled) {
      if (!built) return false;
      if (e.target === E.input) return inputKey(e);
      if (e.target === E.search) { if (e.code === 'Escape') { e.preventDefault(); book(false); } return true; }
      if (e.code === 'Escape') { if (bookOpen) { book(false); return true; } if (open) { show(false); return true; } return false; }
      if (typing || e.isComposing) return false;         // 輸入文字時 P 和 ～ 不觸發
      if (e.code === 'Backquote' || e.code === 'KeyP') {
        if (e.repeat) return open || bookOpen;
        if (!(open || bookOpen) && (!enabled || !allowed())) return false;
        e.preventDefault();
        if (e.code === 'Backquote') show(!open); else book(!bookOpen);
        return true;
      }
      if (open) { E.input.focus(); return true; }        // 控制台開著但焦點跑掉了：拿回來，遊戲不收這個按鍵
      return bookOpen;
    },
    // 打開時角色停住：public/js/input.js 的 sample() 看這個
    get busy() { return open || bookOpen; },
    get isOpen() { return open; },
    get isBook() { return bookOpen; },
    allowed: allowed,
    open: function () { show(true); }, close: function () { show(false); book(false); },
    book: function (on) { book(on === undefined ? !bookOpen : on); },
    // 伺服器的通知：['adm', 1 = 這一場標記為測試場 / 0 = 恢復正常計分, 誰下的指令]
    onEvent: function (e, quiet) {
      if (quiet || !PA.HUD || !PA.HUD.toast) return;
      if (e[1]) PA.HUD.toast('這一場已標記為測試場：所有人不計戰績和排行榜', '#e8c66a');
      else PA.HUD.toast('恢復正常計分', '#aab4c4');
    },
    // 測試用
    debug: { els: E, send: send, complete: complete, history: history, print: print, state: function () { return { open: open, book: bookOpen, hist: hist.slice(), allowed: allowed() }; } }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
