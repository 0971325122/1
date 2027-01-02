/*
 * PIXEL ARENA - 單機模式（V0.2.2）
 *
 * 一個人在瀏覽器裡跟電腦對手打，不用伺服器、不用網路。
 *   - 怎麼開：網址加上 ?solo（例如 http://localhost:3000/?solo），或用 tools/build-solo.js 做出來的單機版（window.PA_SOLO = true）。
 *   - 怎麼跑：伺服器那一份對戰程式（server/room.js + 電腦對手 server/bots.js + server/local.js）打包成 solo/sim.js，
 *     在這個網頁裡每 1/30 秒推進一次；這裡提供一個「假的 window.io」，net.js 以為自己連上了伺服器，其他前端程式完全照舊。
 *   - 大廳多一列電腦的數量和難度；排行榜、玩家資料兩個分頁收起來（單機不保存戰績）。
 *     V0.32 起難度有五級，「對手難度」「隊友難度」分開選（沒有隊友的模式，隊友那一列照樣列出來但寫明用不到）；以前存的設定只有一個難度，兩邊都用它。
 *   - 打開設定或切到別的分頁時，整個對戰暫停。
 * 不是單機模式時，這個檔案只在大廳加一行「單機模式」的連結，其他什麼都不做。
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var CFG = PA.CFG || {};
  var KEY = 'pixel-arena-solo-v1';
  var COUNTS = [1, 3, 5, 7, 11, 15];
  // 五級難度，由弱到強（和 server/botlevels.js 的 LIST 一樣）
  var LEVELS = [['maggot', '！？蛆蛆？！'], ['easy', '簡單'], ['normal', '普通'], ['hard', '困難'], ['nightmare', '夢魘']];
  var LEVEL_NAME = {};
  LEVELS.forEach(function (l) { LEVEL_NAME[l[0]] = l[1]; });
  var LEVEL_DESC = {
    maggot: '反應慢好幾拍、準頭亂飄，不擋也不躲，技能亂放，走到一半還會忘記要去哪。',
    easy: '反應慢、槍法散，很少用技能和投擲物。適合熟悉操作。',
    normal: '會找掩護、撿補給、用技能和投擲物，槍法中等。',
    hard: '反應快、預判走位、技能和投擲物用得積極，血少會撤退。',
    nightmare: '記得你放過什麼招，會騙招、繞背、算好時機才動手。它只看得到你也看得到的東西，冷卻和傷害都和你一樣。'
  };
  var PLAYBOOK_NOTE = '每個正式角色都有自己的一套打法。';

  function isSoloUrl() {
    var q = (window.location && (window.location.search + window.location.hash)) || '';
    return /(^|[?&#])solo(=1|=true|=on)?($|[&#])/i.test(q);
  }
  var active = window.PA_SOLO === true || isSoloUrl();
  var standalone = window.PA_SOLO === true;        // 單獨的單機版（沒有線上伺服器可以回去）

  function ready(f) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f); else f(); }
  function $(id) { return document.getElementById(id); }
  function make(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function urlWith(solo, test) {
    var L = window.location, path = L.pathname || '/';
    return path + (solo ? '?solo' + (test ? '&test' : '') : '');
  }

  // ------------------------------------------------------------------ 樣式（線上和單機都用得到：入口連結、單機選項、暫停說明）
  var CSS = [
    'html.solo #lobby-tabs [data-tab="board"], html.solo #lobby-tabs [data-tab="profile"] { display: none; }',
    '#solo-opts { margin: 0 0 .2em; }',
    '#solo-opts .solo-off .lb-row { opacity: .5; }',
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
      var note = make('span', 'solo-link-note');
      row.appendChild(a);
      row.appendChild(note);
      conn.parentNode.insertBefore(row, conn.nextSibling);
      // V0.41.1：伺服器說這個瀏覽器能用測試用角色（擁有者模式），連結就自己帶上 &test（單機的測試用角色、神父的控制台）。
      // 只決定連結長什麼樣子：單機照舊只看網址有沒有 &test。
      function sync() {
        var on = !!(PA.Net && PA.Net.testChars);
        a.href = urlWith(true, on);
        note.textContent = '　跟電腦對手打，不用連線' + (on ? '（可以用測試用角色和神父的控制台）' : '');
      }
      sync();
      PA.soloLink = sync;      // net.js 問完伺服器之後叫（這個檔案比 net.js 早載入，不能先掛監聽）
    });
    return;
  }

  // ------------------------------------------------------------------ 單機設定（存在這個瀏覽器）
  // level = 對手難度、mate = 隊友難度（V0.32）
  var opts = { bots: 5, level: 'normal', mate: 'normal' }, modeId = 'ffa';
  try {
    var saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (saved && COUNTS.indexOf(saved.bots) >= 0) opts.bots = saved.bots;
    if (saved && LEVEL_NAME[saved.level]) opts.level = opts.mate = saved.level;      // 舊的設定沒有分開：兩邊都用原本那一級
    if (saved && LEVEL_NAME[saved.mate]) opts.mate = saved.mate;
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
      bots: opts.bots, level: opts.level, mate: opts.mate,
      onError: function (e) { if (window.console) console.error('[單機模式]', e); }
    });
    Solo.server = server;
    for (var i = 0; i < sockets.length; i++) if (!sockets[i].real) sockets[i].attach(server.socket());
    lastT = 0;
    window.requestAnimationFrame(loop);
  }

  function loadSim() {
    if (window.PA_SOLO_SIM) { start(window.PA_SOLO_SIM); return; }
    if (window.PA_PACKS && !window.PA_EVENT) { var ev = document.createElement('script'); ev.src = '/solo/event.js'; ev.onload = ev.onerror = function () { window.PA_EVENT = window.PA_EVENT || {}; loadSim(); }; document.head.appendChild(ev); return; }      // 活動開不開先問伺服器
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
    if (document.hidden || Solo.hold) return true;      // hold：思維顯示的「暫停」（V0.35，public/js/thoughts.js）
    var N = PA.Net, H = PA.HUD;
    return !!(N && N.joined && H && H.settingsOpen);
  }
  function loop(t) {
    window.requestAnimationFrame(loop);
    var dt = lastT ? t - lastT : 0;
    lastT = t;
    Solo.tick(dt);
    if (!asked && (server.room ? server.undecided : cold())) askSpare();
  }

  // ------------------------------------------------------------------ 夢魘想得比較多：把工作塞進空檔，不要讓畫面掉格（V0.32）
  //   對戰中：畫完一幀、下一幀還沒開始之前常常空著幾毫秒，先把下一刻想好（沒有空檔的話 server.advance 會自己安排）。
  //   大廳裡：剛開始跑的程式瀏覽器還沒最佳化，會慢好幾倍。選了夢魘，就先在背後跑一場看不到的，跑熱了再進場。
  var WARM = 300, warmed = 0, hidden = null, asked = false, cost = 1;      // 跑熱要幾刻、跑了幾刻、看不到的那一場、排了空檔沒有、想一次大概幾毫秒
  function clock() { return window.performance && performance.now ? performance.now() : Date.now(); }
  function cold() { if (warmed < WARM && (opts.level === 'nightmare' || opts.mate === 'nightmare')) return true; hidden = null; return false; }
  function askSpare() {
    // 剩下的時間夠想一次才動手（最多要求 5 毫秒，免得某一次特別慢之後就再也不敢用空檔）；在大廳掉個一兩格沒關係，有空就跑
    if (window.requestIdleCallback) { asked = true; window.requestIdleCallback(function (d) { asked = false; spare(function () { return d.timeRemaining() > (server.room ? Math.min(cost * 1.2, 5) : 1); }); }); }
    else if (!server.room) { var n = 0, end = clock() + 3; spare(function () { return n++ < 4 && clock() < end; }); }      // 沒有這個功能的瀏覽器（Safari）：大廳裡每一幀做一點點
  }
  function spare(more) {
    if (!server || server.paused) return;
    for (var t0; more();) {
      t0 = clock();
      if (server.room) { hidden = null; if (!server.think()) return; }
      else if (!cold()) return;
      else if (!hidden) {
        hidden = new window.PA_SOLO_SIM.LocalServer({ bots: 5, level: 'nightmare', defer: function (f) { f(); }, onError: function () { warmed = WARM; } });
        var s = hidden.socket(); s.connect(); s.emit('join', { mode: 'ffa', map: 'city' }, function () {});
      } else if (!hidden.think()) { hidden.step(); warmed++; }
      cost += (Math.min(8, clock() - t0) - cost) * 0.1;
    }
  }

  var Solo = PA.SOLO = {
    active: true,
    standalone: standalone,
    server: null,
    hold: false,
    counts: COUNTS.slice(),
    levels: LEVELS.slice(),
    get bots() { return opts.bots; },
    get level() { return opts.level; },
    get mate() { return opts.mate; },
    get levelName() { return LEVEL_NAME[opts.level]; },
    get paused() { return !!(server && server.paused); },
    get steps() { return steps; },
    get warm() { return warmed / WARM; },                   // 大廳裡先在背後跑熱了幾成（V0.32；測試、除錯用）
    // 給下一場用的設定（對戰中改的話，下一次加入才生效）
    set: function (o) {
      o = o || {};
      if (o.bots !== undefined && COUNTS.indexOf(Number(o.bots)) >= 0) opts.bots = Number(o.bots);
      if (o.level !== undefined && LEVEL_NAME[o.level]) opts.level = o.level;
      if (o.mate !== undefined && LEVEL_NAME[o.mate]) opts.mate = o.mate;
      saveOpts();
      if (server) server.configure({ bots: opts.bots, level: opts.level, mate: opts.mate });
      render();
      return { bots: opts.bots, level: opts.level, mate: opts.mate };
    },
    // 大廳選了哪個模式（lobby.js 畫「對戰」頁的時候叫）：有沒有隊友、有沒有對手看模式
    setMode: function (id) { if (id !== modeId) { modeId = id; render(); } },
    // 推進 ms 毫秒（一般由畫面更新呼叫；測試可以直接呼叫）
    tick: function (ms) {
      if (!server) return 0;
      server.paused = shouldPause();
      var n = server.advance(Math.max(0, Math.min(ms || 0, 250)), !!window.requestIdleCallback);
      steps += n;
      return n;
    },
    // 對戰中右上角那一行的文字
    hudText: function (s) {
      var room = server && server.room, set = (room && room.solo) || opts, side = sides(room ? room.mode.id : modeId);
      var bots = server ? (server.bots === undefined ? server.brains.length : server.bots) : opts.bots, fps = ' · ' + s.fps + ' FPS';
      if (side.mate && side.foe) return '單機 · 隊友（' + LEVEL_NAME[set.mate] + '）對手（' + LEVEL_NAME[set.level] + '）' + fps;
      if (side.mate) return '單機 · 電腦隊友 ' + bots + ' 名（' + LEVEL_NAME[set.mate] + '）' + fps;
      return '單機 · 電腦 ' + bots + ' 名（' + LEVEL_NAME[set.level] + '）' + fps;
    }
  };

  // 這個模式裡，電腦有哪幾種身分：合作（喪屍、Boss）只有隊友、兩隊對抗（偷禮物）都有、其他只有對手
  function sides(id) {
    var m = PA.MODES && PA.MODES.get ? PA.MODES.get(id) : null;
    return { foe: !(m && m.coop), mate: !!(m && (m.coop || m.teams)) };
  }

  // 選幾名電腦會變成幾對幾（和 server/teams.js 的 sizeFor 同一套算法）
  function teamNote(id) {
    var m = PA.MODES.get(id), T = m.heist || m.clash || m.ctf, n = Math.max(T.soloMin || T.teamMin, Math.min(T.teamMax, Math.round((opts.bots + 1) / 2)));
    return '分成兩隊：' + n + ' 對 ' + n + '（連你在內）。' + (m.clash ? '先到 ' + n * m.clash.each + ' 分獲勝。' : m.ctf ? '先到 ' + m.ctf.goal + ' 分獲勝。' : '');
  }

  // ------------------------------------------------------------------ 大廳：電腦的數量和難度
  var box = null;
  // 樣式沿用大廳的選項按鈕（lb-field、lb-opt），看起來跟模式、地圖那兩列一樣
  function chip(label, on, fn, data) {
    var b = make('button', 'lb-opt' + (on ? ' on' : ''), label);
    b.type = 'button';
    if (data) for (var k in data) b.setAttribute('data-' + k, data[k]);
    b.addEventListener('click', function (e) { e.preventDefault(); fn(); });
    return b;
  }
  // 一列難度。用不到的那一列照樣可以先選好（換模式就用得到），只是變暗並寫明
  function levelRow(id, label, key, used, why) {
    var f = make('div', 'lb-field' + (used ? '' : ' solo-off')), r = make('div', 'lb-row'); r.id = id;
    f.appendChild(make('div', 'lb-label', label + (used ? '' : '（' + why + '）')));
    LEVELS.forEach(function (l) { r.appendChild(chip(l[1], l[0] === opts[key], function () { var o = {}; o[key] = l[0]; Solo.set(o); }, { level: l[0] })); });
    f.appendChild(r);
    if (used) f.appendChild(make('div', 'lb-info', LEVEL_DESC[opts[key]] + (opts[key] === 'nightmare' ? PLAYBOOK_NOTE : '')));
    box.appendChild(f);
  }
  function render() {
    if (!box) return;
    box.textContent = '';
    var side = sides(modeId);
    var f1 = make('div', 'lb-field');
    f1.appendChild(make('div', 'lb-label', side.foe ? (side.mate ? '電腦' : '電腦對手') : '電腦隊友'));
    var r1 = make('div', 'lb-row'); r1.id = 'solo-bots';
    COUNTS.forEach(function (n) { r1.appendChild(chip(n + ' 名', n === opts.bots, function () { Solo.set({ bots: n }); }, { bots: n })); });
    f1.appendChild(r1);
    if (side.mate) f1.appendChild(make('div', 'lb-info', side.foe ? teamNote(modeId) : modeId === 'boss' ? '電腦和你同一隊。Boss 的生命會跟著人數變多。' : '電腦和你同一隊。喪屍的數量會跟著人數變多。'));
    box.appendChild(f1);
    levelRow('solo-levels', '對手難度', 'level', side.foe, '這個模式的敵人有自己的強度，不看這裡');
    levelRow('solo-mates', '隊友難度', 'mate', side.mate, '這個模式沒有隊友');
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
      form.insertBefore(box, join.parentNode === form ? join : join.parentNode);      // V0.55：「選擇角色」和「開始對戰」排在同一列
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
