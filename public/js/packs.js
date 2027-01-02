/*
 * PIXEL ARENA - 用到才載的程式（V0.74）。分成哪幾包寫在 tools/packs.js；伺服器送打包好的版本時，網頁開頭有一份 window.PA_PACKS：
 *   { packs: { 包名: [網址…] }, modes: { 模式: [包名…] }, chars: { 角色編號: [包名…] }, px: { 'rider.js': 網址… }, urls: { '/art/…': 帶版本號的網址 } }
 * 沒有這一份（直接用原始檔開、單機版）= 每個檔案一開始就都載好了，這裡的每一個問題都回答「有」。
 *   PA.Packs.ready(['c-miko'…], 好了(全部成功), 進度)   PA.Packs.ofMode(模式)、ofChar(角色編號)   PA.Packs.has([…])
 *   PA.Packs.on(函式)   每載好一包就叫一次：先前抓著 PA.某某 不放的地方，在這裡重新拿
 *   PA.asset('/art/…')  換成帶版本號的網址（瀏覽器可以一直留著，改版網址就不一樣）
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {}, M = window.PA_PACKS || null, state = {}, subs = [], TRIES = 3;
  function list(p) { return (M && M.packs[p]) || []; }
  function has(names) { return [].concat(names).every(function (p) { return !list(p).length || state[p] === 2; }); }
  function script(url, done) {
    var s = document.createElement('script'); s.src = url; s.async = false; s.onload = function () { done(true); }; s.onerror = function () { s.remove(); done(false); };
    document.head.appendChild(s);
  }
  var loaded = {}, waiting = {}, asked = {};
  // 一個網址只載一次；失敗隔一下再試
  function get(url, done, n) {
    if (loaded[url]) { done(true); return; }
    if (!n) { if (waiting[url]) { waiting[url].push(done); return; } waiting[url] = [done]; }
    script(url, function (ok) {
      if (!ok && (n || 0) + 1 < TRIES) { setTimeout(function () { get(url, null, (n || 0) + 1); }, 400 * ((n || 0) + 1)); return; }
      loaded[url] = ok; var l = waiting[url]; delete waiting[url]; l.forEach(function (f) { f(ok); });
    });
  }
  // 一包裡的檔案照順序：後面的會用到前面的
  function load(p, done) {
    var l = list(p), i = 0; if (has(p)) { done(true); return; }
    (function next() {
      if (i >= l.length) { if (state[p] !== 2) { state[p] = 2; subs.forEach(function (f) { try { f(p); } catch (e) { if (window.console) console.error('[Packs]', p, e); } }); } done(true); return; }
      get(l[i], function (ok) { if (!ok) { done(false); return; } i++; next(); });
    })();
  }
  // 先抓回來放著、不執行。rel = preload 馬上要用的、prefetch 等一下可能會用的
  function ahead(names, rel) {
    names.forEach(function (p) { if (!has(p)) list(p).forEach(function (u) { if (loaded[u] || asked[u] === rel || asked[u] === 'preload') return; asked[u] = rel; var l = document.createElement('link'); l.rel = rel; l.as = 'script'; l.href = u; document.head.appendChild(l); }); });
  }
  function ready(names, done, step) {
    var l = names.filter(function (p, i) { return !has(p) && names.indexOf(p) === i; }), n = 0, good = true; if (!l.length) { done(true); return; }
    if (step) step(0, l.length);
    if (l.length > 1 || list(l[0]).length > 1) ahead(l, 'preload');      // 全部同時去抓，下面再照順序執行：手機網路上一個一個等會很久
    // 一包一包來：有的包要用前一包的東西（tools/packs.js 的 with）
    (function next() { if (n >= l.length) { done(good); return; } load(l[n], function (ok) { good = good && ok; n++; if (step) step(n, l.length); next(); }); })();
  }
  PA.Packs = {
    split: !!M, has: has, ready: ready,
    ofMode: function (id) { return (M && M.modes[id]) || []; },
    ofChar: function (idx) { return (M && M.chars[idx]) || []; },
    hasChar: function (idx) { return !M || has(M.chars[idx] || []); },
    all: function () { var o = []; if (M) for (var k in M.chars) M.chars[k].forEach(function (p) { if (o.indexOf(p) < 0) o.push(p); }); return o; },
    on: function (f) { subs.push(f); },
    fetch: function (names) { ahead(names, 'prefetch'); },      // 等一下可能會用到：到時候就不用等網路
    px: M ? M.px : null, worker: M ? M.worker : '/js/quartworker.js'
  };
  PA.asset = function (url) { return (M && M.urls[url.charAt(0) === '/' ? url : '/' + url]) || url; };      // 沒有打包就原樣回傳（單機版放在子資料夾裡也找得到）
})();
