/*
 * PIXEL ARENA - 單機模式（V0.2.2）
 *
 * 一個人在瀏覽器裡跟電腦對手打，不用伺服器、不用網路。
 *   - 怎麼開：網址加上 ?solo（例如 http://localhost:3000/?solo），或用 tools/build-solo.js 做出來的單機版（window.PA_SOLO = true）。
 *   - 怎麼跑：伺服器那一份對戰程式（server/room.js + 電腦對手 server/bots.js + server/local.js）打包成 solo/sim.js，
 *     在這個網頁裡每 1/30 秒推進一次；這裡提供一個「假的 window.io」，net.js 以為自己連上了伺服器，其他前端程式完全照舊。
 *   - 大廳多一列「電腦對手」的數量和難度；排行榜、玩家資料兩個分頁收起來（單機不保存戰績）。
 *   - 打開設定或切到別的分頁時，整個對戰暫停。
 * 不是單機模式時，這個檔案只在大廳加一行「單機模式」的連結，其他什麼都不做。
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var CFG = PA.CFG || {};
  var KEY = 'pixel-arena-solo-v1';
  var COUNTS = [1, 3, 5, 7, 11, 15];
  var LEVELS = [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']];
  var LEVEL_NAME = { easy: '簡單', normal: '普通', hard: '困難' };
  var LEVEL_DESC = {
    easy: '反應慢、槍法散，很少用技能和投擲物。適合熟悉操作。',
    normal: '會找掩護、撿補給、用技能和投擲物，槍法中等。',
    hard: '反應快、預判走位、技能和投擲物用得積極，血少會撤退。'
  };

  function isSoloUrl() {
    var q = (window.location && (window.location.search + window.location.hash)) || '';
    return /(^|[?&#])solo(=1|=true|=on)?($|[&#])/i.test(q);
  }
  var active = window.PA_SOLO === true || isSoloUrl();
  var standalone = window.PA_SOLO === true;        // 單獨的單機版（沒有線上伺服器可以回去）

  function ready(f) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f); else f(); }
  function $(id) { return document.getElementById(id); }
  function make(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function urlWith(solo) {
    var L = window.location, path = L.pathname || '/';
    return path + (solo ? '?solo' : '');
  }

  // ------------------------------------------------------------------ 樣式（線上和單機都用得到：入口連結、單機選項、暫停說明）
  var CSS = [
    'html.solo #lobby-tabs [data-tab="board"], html.solo #lobby-tabs [data-tab="profile"] { display: none; }',
    '#solo-opts { margin: 0 0 .2em; }',
    '.solo-link-row { margin: .5em 0 0; font-size: .85em; color: var(--dim, #9a9cab); text-align: center; }',
    '.solo-link { color: var(--gold, #f2c037); }',
    '#solo-pause-note { margin: .2em 0 .7em; font-size: .85em; color: var(--gold, #f2c037); }'
  ].join('\n');
  (function addStyle() {
    if (document.getElementById('solo-style')) return;
    var st = document.createElement('style');
    st.id = 'solo-style';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  })();

  // ------------------------------------------------------------------ 不是單機模式：大廳加一個入口
  if (!active) {
    PA.SOLO = null;
    ready(function () {
      var conn = $('conn');
      if (!conn || $('solo-link')) return;
      var row = make('div', 'solo-link-row');
      row.id = 'solo-link';
      var a = make('a', 'solo-link', '單機模式');
      a.href = urlWith(true);
      row.appendChild(a);
      row.appendChild(make('span', 'solo-link-note', '　跟電腦對手打，不用連線'));
      conn.parentNode.insertBefore(row, conn.nextSibling);
    });
    return;
  }

  // ------------------------------------------------------------------ 單機設定（存在這個瀏覽器）
  var opts = { bots: 5, level: 'normal' };
  try {
    var saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (saved && COUNTS.indexOf(saved.bots) >= 0) opts.bots = saved.bots;
    if (saved && LEVEL_NAME[saved.level]) opts.level = saved.level;
  } catch (e) { /* 讀不到就用預設 */ }
  function saveOpts() { try { window.localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) { /* 無痕模式之類：不保存 */ } }

  var server = null, loadFailed = false, sockets = [], lastT = 0, steps = 0;

  // ------------------------------------------------------------------ 假的 Socket.IO 用戶端
  // 對戰程式（solo/sim.js）可能比 net.js 晚載入完成，所以先給一個「等一下」的 socket，載好了再接上真的。
  function PendingSocket() {
    var self = this;
    this.real = null; this.want = true; this.queue = [];
    this.io = { engine: { close: function () { if (self.real) self.real.io.engine.close(); } } };
  }
  Object.defineProperty(PendingSocket.prototype, 'connected', { get: function () { return !!(this.real && this.real.connected); } });
  Object.defineProperty(PendingSocket.prototype, 'id', { get: function () { return this.real ? this.real.id : ''; } });
  PendingSocket.prototype.on = function (n, f) { if (this.real) this.real.on(n, f); else this.queue.push([n, f]); return this; };
  PendingSocket.prototype.off = function (n, f) {
    if (this.real) this.real.off(n, f);
    else this.queue = this.queue.filter(function (q) { return !(q[0] === n && q[1] === f); });
    return this;
  };
  PendingSocket.prototype.emit = function () { if (this.real) this.real.emit.apply(this.real, arguments); return this; };
  PendingSocket.prototype.timeout = function () { return this; };
  PendingSocket.prototype.connect = function () { this.want = true; if (this.real) this.real.connect(); return this; };
  PendingSocket.prototype.open = PendingSocket.prototype.connect;
  PendingSocket.prototype.disconnect = function () { this.want = false; if (this.real) this.real.disconnect(); return this; };
  PendingSocket.prototype.close = PendingSocket.prototype.disconnect;
  PendingSocket.prototype.attach = function (real) {
    this.real = real;
    for (var i = 0; i < this.queue.length; i++) real.on(this.queue[i][0], this.queue[i][1]);
    this.queue = [];
    if (this.want) real.connect();
  };
  PendingSocket.prototype.fail = function () {
    for (var i = 0; i < this.queue.length; i++) if (this.queue[i][0] === 'connect_error') { try { this.queue[i][1](new Error('solo')); } catch (e) { /* ignore */ } }
  };

  window.io = function () {
    var s = new PendingSocket();
    sockets.push(s);
    if (server) s.attach(server.socket());
    else if (loadFailed) setTimeout(function () { s.fail(); showLoadError(); }, 0);
    return s;
  };

  function showLoadError() {
    var N = PA.Net;
    if (!N) return;
    N.status = 'error';
    N.statusText = standalone ? '單機模式的程式沒有載入成功，請重新整理' : '找不到單機模式的程式（solo/sim.js），請確認伺服器是 V0.2.2 以上';
    if (PA.HUD && PA.HUD.connection) PA.HUD.connection();
  }

  function start(SIM) {
    if (server) return;
    server = new SIM.LocalServer({
      bots: opts.bots, level: opts.level,
      onError: function (e) { if (window.console) console.error('[單機模式]', e); }
    });
    Solo.server = server;
    for (var i = 0; i < sockets.length; i++) if (!sockets[i].real) sockets[i].attach(server.socket());
    lastT = 0;
    window.requestAnimationFrame(loop);
  }

  function loadSim() {
    if (window.PA_SOLO_SIM) { start(window.PA_SOLO_SIM); return; }
    var s = document.createElement('script');
    s.src = window.PA_SOLO_SIM_URL || '/solo/sim.js';
    s.onload = function () {
      if (window.PA_SOLO_SIM) start(window.PA_SOLO_SIM);
      else { loadFailed = true; for (var i = 0; i < sockets.length; i++) sockets[i].fail(); showLoadError(); }
    };
    s.onerror = function () { loadFailed = true; for (var i = 0; i < sockets.length; i++) sockets[i].fail(); showLoadError(); };
    (document.head || document.documentElement).appendChild(s);
  }

  // ------------------------------------------------------------------ 推進對戰：每一幀依經過的時間跑 0～幾個 tick
  function shouldPause() {
    if (document.hidden) return true;
    var N = PA.Net, H = PA.HUD;
    return !!(N && N.joined && H && H.settingsOpen);
  }
  function loop(t) {
    window.requestAnimationFrame(loop);
    var dt = lastT ? t - lastT : 0;
    lastT = t;
    Solo.tick(dt);
  }

  var Solo = PA.SOLO = {
    active: true,
    standalone: standalone,
    server: null,
    counts: COUNTS.slice(),
    levels: LEVELS.slice(),
    get bots() { return opts.bots; },
    get level() { return opts.level; },
    get levelName() { return LEVEL_NAME[opts.level]; },
    get paused() { return !!(server && server.paused); },
    get steps() { return steps; },
    // 給下一場用的設定（對戰中改的話，下一次加入才生效）
    set: function (o) {
      o = o || {};
      if (o.bots !== undefined && COUNTS.indexOf(Number(o.bots)) >= 0) opts.bots = Number(o.bots);
      if (o.level !== undefined && LEVEL_NAME[o.level]) opts.level = o.level;
      saveOpts();
      if (server) server.configure({ bots: opts.bots, level: opts.level });
      render();
      return { bots: opts.bots, level: opts.level };
    },
    // 推進 ms 毫秒（一般由畫面更新呼叫；測試可以直接呼叫）
    tick: function (ms) {
      if (!server) return 0;
      server.paused = shouldPause();
      var n = server.advance(Math.max(0, Math.min(ms || 0, 250)));
      steps += n;
      return n;
    },
    // 對戰中右上角那一行的文字
    hudText: function (s) {
      var room = server && server.room;
      var bots = server ? (server.bots === undefined ? server.brains.length : server.bots) : opts.bots;
      return '單機 · 電腦 ' + bots + ' 名（' + (room && room.solo ? LEVEL_NAME[room.solo.level] : LEVEL_NAME[opts.level]) + '） · ' + s.fps + ' FPS';
    }
  };

  // ------------------------------------------------------------------ 大廳：電腦對手的數量和難度
  var box = null;
  // 樣式沿用大廳的選項按鈕（lb-field、lb-opt），看起來跟模式、地圖那兩列一樣
  function chip(label, on, fn, data) {
    var b = make('button', 'lb-opt' + (on ? ' on' : ''), label);
    b.type = 'button';
    if (data) for (var k in data) b.setAttribute('data-' + k, data[k]);
    b.addEventListener('click', function (e) { e.preventDefault(); fn(); });
    return b;
  }
  function render() {
    if (!box) return;
    box.textContent = '';
    var f1 = make('div', 'lb-field');
    f1.appendChild(make('div', 'lb-label', '電腦對手'));
    var r1 = make('div', 'lb-row'); r1.id = 'solo-bots';
    COUNTS.forEach(function (n) { r1.appendChild(chip(n + ' 名', n === opts.bots, function () { Solo.set({ bots: n }); }, { bots: n })); });
    f1.appendChild(r1);
    f1.appendChild(make('div', 'lb-info', '喪屍模式和 Boss 模式裡，電腦對手是你的隊友。Boss 的生命會跟著人數變多。偷禮物模式會分成兩隊，每隊 3 到 6 人。'));   // V0.9
    var f2 = make('div', 'lb-field');
    f2.appendChild(make('div', 'lb-label', '難度'));
    var r2 = make('div', 'lb-row'); r2.id = 'solo-levels';
    LEVELS.forEach(function (l) { r2.appendChild(chip(l[1], l[0] === opts.level, function () { Solo.set({ level: l[0] }); }, { level: l[0] })); });
    f2.appendChild(r2);
    f2.appendChild(make('div', 'lb-info', LEVEL_DESC[opts.level]));
    box.appendChild(f1); box.appendChild(f2);
  }

  // 讓單機版一打開就套用：標題、分頁
  document.documentElement.classList.add('solo');

  ready(function () {
    var sub = document.querySelector('#menu .subtitle');
    if (sub) sub.textContent = '單機模式 · 你和電腦對手 · V' + (CFG.VERSION || '');
    document.title = 'PIXEL ARENA 單機模式';
    var form = $('join-form'), join = $('join');
    if (form && join && !$('solo-opts')) {
      box = make('div');
      box.id = 'solo-opts';
      form.insertBefore(box, join);
      render();
    }
    var conn = $('conn');
    if (conn && !standalone && !$('solo-link')) {
      var row = make('div', 'solo-link-row');
      row.id = 'solo-link';
      var a = make('a', 'solo-link', '回到線上對戰');
      a.href = urlWith(false);
      row.appendChild(a);
      conn.parentNode.insertBefore(row, conn.nextSibling);
    }
    var setBox = document.querySelector('#settings .menu-box h2');
    if (setBox && !$('solo-pause-note')) {
      var note = make('div', '', '單機模式：打開設定時對戰會暫停');
      note.id = 'solo-pause-note';
      setBox.parentNode.insertBefore(note, setBox.nextSibling);
    }
    // 收起來的分頁（排行榜、玩家資料）也從無障礙樹拿掉
    var hidden = document.querySelectorAll('#lobby-tabs [data-tab="board"], #lobby-tabs [data-tab="profile"]');
    for (var i = 0; i < hidden.length; i++) hidden[i].setAttribute('aria-hidden', 'true');
  });

  document.addEventListener('visibilitychange', function () { lastT = 0; if (server) server.paused = shouldPause(); });

  loadSim();
})();
