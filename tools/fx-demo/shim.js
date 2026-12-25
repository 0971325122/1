/*
 * 展示頁塞進遊戲頁面最前面的一段（只有展示頁用）：把時鐘、畫面更新、亂數換成外層控制的，然後照 moves.js 的劇本操作遊戲。
 * 對戰程式和畫面各用一組亂數：新版的特效多抽幾次亂數，也不會讓兩邊的暴擊、散布變得不一樣。
 */
(function () {
  'use strict';
  var T = 1000, cbs = [], nextId = 1, seedA = 1, seedB = 2, inSim = false;
  function rnd(s) { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  var real = performance.now.bind(performance), t0r = 0, live = /[?&]perf/.test(location.search);      // perf：量效能時讓「這一幀花了多久」看得到真的時間
  performance.now = function () { return live ? T + Math.min(16, real() - t0r) : T; };
  window.__real = real;
  window.__raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (f) { cbs.push(f); return nextId++; };
  Math.random = function () { if (inSim) { seedA = (seedA + 1) | 0; return rnd(seedA * 7919); } seedB = (seedB + 1) | 0; return rnd(seedB * 104729); };
  Object.defineProperty(document, 'hidden', { get: function () { return false; } });

  var X = window.__fx = { ready: false, me: null, foes: [], log: [] };
  var plan = null, planT = 0, at = null, aim = null, held = {}, wide = 0;

  function drain() { var p = Promise.resolve(), i; for (i = 0; i < 12; i++) p = p.then(function () {}); return p; }
  X.step = function (ms) {
    if (window.PA && PA.SOLO && !PA.SOLO.__w) {            // 對戰程式推進的時候用另一組亂數
      var tick = PA.SOLO.tick; PA.SOLO.__w = true;
      PA.SOLO.tick = function (d) { inSim = true; try { return tick(d); } finally { inSim = false; } };
    }
    if (plan) act(ms);
    T += ms; t0r = real(); var list = cbs; cbs = []; for (var i = 0; i < list.length; i++) list[i](T);
    return drain();
  };

  function key(code, down) { if (!!held[code] === down) return; held[code] = down; window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: code, bubbles: true })); }
  function look() {
    if (!aim || !PA.Game.debug().view) return;
    var D = PA.Game.debug(), c = document.getElementById('game').getBoundingClientRect();
    PA.Input.mouse.x = c.left + (aim[0] - D.cam.x) / D.view.w * c.width; PA.Input.mouse.y = c.top + (aim[1] - D.cam.y) / D.view.h * c.height; PA.Input.mouse.inside = true;
  }
  function world(o) { return [at[0] + (o[0] || 0), at[1] + (o[1] || 0)]; }
  function act(ms) {
    var t0 = planT, i, s; planT += ms / 1000;
    for (i = 0; i < plan.steps.length; i++) {
      s = plan.steps[i]; if (s.t < t0 || s.t >= planT) continue;
      if (s.key) { key(s.key, true); s.up = planT + (s.hold || 0.09); }
      if (s.fire !== undefined) { held.fire = s.fire; if (s.fire) PA.Input.mouse.left = true; else PA.Input.mouse.left = false; }
      if (s.alt !== undefined) PA.Input.mouse.right = !!s.alt;
      if (s.aim) aim = world(s.aim);
      if (s.foe) X.foes[s.foe[0]].__bits = s.foe[1];
      if (s.dbg) X.dbg(s.who === undefined ? X.me : X.foes[s.who], s.dbg);
    }
    for (i = 0; i < plan.steps.length; i++) { s = plan.steps[i]; if (s.up && planT >= s.up) { key(s.key, false); s.up = 0; } }
    look();
    X.foes.forEach(function (p, k) { if (p.alive && p.hp < 400 && !plan.mortal) p.hp = 900; p.hpHold = k; });
    if (!plan.mortal && X.me.hp < 60) X.me.hp = Math.max(60, X.me.maxHp * 0.7);
  }
  X.dbg = function (p, d) { inSim = true; try { return PA.SOLO.server.room.debug(p, d); } finally { inSim = false; } };

  // 開一場：3 個不會動的靶
  X.boot = function () {
    PA.Settings.data.volume = 0; if (PA.Residue && !live) PA.Residue.noWorker();
    PA.SOLO.set({ bots: 3, level: 'normal' }); document.getElementById('name').value = 'DEMO';
    document.getElementById('join-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };
  X.setup = function () {
    var R = PA.SOLO.server && PA.SOLO.server.room; if (!R || !PA.Net.joined) return false;
    R.testHooks = true; X.me = Array.from(R.byId.values()).filter(function (p) { return !p.bot; })[0];
    PA.SOLO.server.brains.forEach(function (b, i) { X.foes[i] = b.p; b.tick = function () { this.send(b.p.__bits || 0, b.p.__aim || 0); }; b.hurt = function () {}; });
    if (R.spawnSupply) R.spawnSupply = function () {};
    var M = PA.MAP, bd = 1e9, x, y, a, bad;
    for (y = 200; y < M.PH - 200; y += 16) for (x = 300; x < M.PW - 300; x += 16) {
      bad = M.circleBlocked(x, y, 6) ? 90 : 0;
      for (a = 0; a < 6.28; a += 0.3) [20, 35, 50, 65, 80, 100, 120, 150].forEach(function (r) { if (M.circleBlocked(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, 5)) bad++; });
      if (bad < bd) { bd = bad; at = [x, y]; }
    }
    X.at = at; X.ready = true; return true;
  };
  X.seed = function (n) { seedA = n * 1000; seedB = n * 2000; };
  X.set = function (o) { for (var k in o) PA.Settings.data[k] = o[k]; };
  // 換成某一招的開場：人物歸位、靶擺好；先空跑一小段讓鏡頭和狀態穩定（外層負責推進）
  X.load = function (m) {
    var R = PA.SOLO.server.room, me = X.me, i, k;
    for (k in held) if (k !== 'fire') key(k, false);
    held = {}; PA.Input.mouse.left = PA.Input.mouse.right = false; plan = null; seedA = 11; seedB = 22;
    if (R.match) R.match.left = 9999; if (R.timeLeft !== undefined) R.timeLeft = 9999;
    [me].concat(X.foes).forEach(function (p, j) {
      if (!p.alive) { p.respawnAt = 0; R.spawn(p); }
      X.dbg(p, { cmd: 'reset' }); X.dbg(p, { cmd: 'char', id: j ? (m.foes && m.foes[j - 1]) || ['miko', 'vampire', 'lich'][j - 1] : m.c }); X.dbg(p, { cmd: 'kit', w: null });
      if (j === 0 && m.w !== undefined) p.w = p.slots[m.w]; else if (p.slots) p.w = p.slots[0];
      R.syncSkills(p);
      X.dbg(p, { cmd: 'cd0' }); X.dbg(p, { cmd: 'noinvuln' }); p.hp = j ? 900 : p.maxHp; p.ar = 0; p.kvx = p.kvy = 0; p.__bits = 0;
    });
    (m.pre || []).forEach(function (d) { X.dbg(d.who === undefined ? me : X.foes[d.who], d); });
    X.dbg(me, { cmd: 'tp', x: at[0] + (m.me ? m.me[0] : 0), y: at[1] + (m.me ? m.me[1] : 0), aim: 0 });
    var spot = m.at || [[30, 0], [150, 70], [160, -70]];
    X.foes.forEach(function (p, j) { var s = spot[j] || [150 + 20 * j, 80 * (j % 2 ? 1 : -1)]; X.dbg(p, { cmd: 'tp', x: at[0] + s[0], y: at[1] + s[1], aim: Math.PI }); p.__aim = Math.PI; });
    if (m.w !== undefined) { X.want = m.w; key('Digit' + (m.w + 1), true); setTimeout(function () { key('Digit' + (m.w + 1), false); }, 60); }
    aim = world(m.aim || [30, 0]); look();
  };
  X.play = function (m) { PA.FX.reset(); planT = 0; plan = { mortal: !!m.mortal, steps: m.steps.map(function (s) { return Object.assign({}, s); }) }; (m.go || []).forEach(function (d) { X.dbg(d.who === undefined ? X.me : X.foes[d.who], d); }); };
  X.idle = function () { look(); };
  window.addEventListener('error', function (e) { X.log.push(String(e.message)); });
})();
