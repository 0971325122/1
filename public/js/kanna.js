/*
 * PIXEL ARENA - 劇本《神無月》的介面、過場播放、音效（V0.70）
 *
 * 伺服器那一份在 sy.kz（格式寫在 server/story-kannazuki.js 開頭）。public/js/story.js 呼叫：
 *   build(el) 建立畫面上的東西；sync(kz, sy) 收到新的；event(e) 事件 'kz'；update(dt, now, 自己, 所有人)；ambient(…) 環境音；leave()
 *   pad()     觸控按著哪幾個鍵（位元，net.js 送出去之前 story.js 的 gate() 會加上去）
 *   film      正在放的過場（空白鍵、點畫面 = skip()）
 * 聲音全部即時合成（PA.KannaSound.play('kz:…')）。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, IN = CFG.IN, DATA = PA.STORY, NONE = [];
  var DATES = ['十月一日', '十月三日', '十月八日', '十月十三日', '十月二十日', '十月二十七日', '十月三十一日'];
  var POW = [['Q', IN.SKILL, '風', 'wind', 0.55], ['E', IN.SKILL2, '燈', 'lamp', 0.35], ['C', IN.SKILL3, '收', 'gather', 0.5], ['左鍵', IN.FIRE, '黑泥', 'mud', 0.36]];
  var el = null, kz = null, now = 0, film = null, held = 0, beat = null, sig = {}, toasts = [], cool = [0, 0, 0, 0], FL = {}, lastSus = null;
  function touch() { return !!(PA.Touch && PA.Touch.active); }
  function mk(tag, c, p, t) { var n = document.createElement(tag); if (c) n.className = c; if (t !== undefined) n.textContent = t; if (p) p.appendChild(n); return n; }
  function cls(n, c, yes) { n.classList.toggle(c, !!yes); }
  function show(n, yes) { cls(n, 'hidden', !yes); }
  function put(k, v, f) { if (sig[k] !== v) { sig[k] = v; f(); } }
  function snd(n, v, x, y) { PA.KannaSound.play(n, x, y, v); }
  function px(w, h, c, p) { var n = mk('canvas', c, p); n.width = w; n.height = h; return n; }

  // ================================================================ 小圖示（像素字串）
  var ICON = {
    wind: ['............', '...www......', '..w...w.....', '......w.....', '.wwwwww.....', '............', '.wwwwwwwww..', '..........w.', '..gggggg..w.', '........ww..', '.ggggg......', '............'],
    lamp: ['.....y......', '....yoy.....', '....yoy.....', '...yoooy....', '....ooo.....', '..rrrrrrr...', '..rwwwwwr...', '..rwwowwr...', '..rwoyowr...', '..rwwowwr...', '..rrrrrrr...', '............'],
    gather: ['k..........k', '.k...kk...k.', '..k.k..k.k..', '............', '.k..kkkk..k.', 'k..kkkkkk..k', 'k..kkpkkk..k', '.k..kkkk..k.', '............', '..k.k..k.k..', '.k...kk...k.', 'k..........k'],
    mud: ['............', '.........kk.', '.....k..kkk.', '....k..kkk..', '..k...kkk...', '.....kkkk...', '...kkkkkk...', '..kkpkkkk...', '..kpkkkkk...', '..kkkkkk....', '...kkkk.....', '............']
  }, PAL = { w: '#f4f8ff', g: '#9fb2c8', y: '#fff0b8', o: '#f0872e', r: '#b3242c', k: '#17131c', p: '#8f84a6' };
  function icon(c, id) { var g = c.getContext('2d'), r = ICON[id], x, y; g.clearRect(0, 0, 12, 12); for (y = 0; y < 12; y++) for (x = 0; x < 12; x++) if (PAL[r[y].charAt(x)]) { g.fillStyle = PAL[r[y].charAt(x)]; g.fillRect(x, y, 1, 1); } }

  // ================================================================ 建立
  function build(o) {
    el = { root: mk('div', 'hidden') }; el.root.id = 'kz'; o.black.parentNode.insertBefore(el.root, o.black);
    var L = mk('div', '', el.root); L.id = 'kz-card'; el.date = mk('div', 'date', L); var r = mk('div', 'sus', L); mk('span', '', r, '疑心'); el.bells = px(112, 13, '', r); el.num = mk('b', '', r); el.where = mk('div', 'where', L); el.eye = px(16, 10, '', el.where); el.loc = mk('span', '', el.where); el.pops = mk('div', 'pops', L); L.setAttribute('role', 'status');
    el.pow = mk('div', '', el.root); el.pow.id = 'kz-pow'; el.keys = POW.map(function (q, i) { var n = mk('button', 'k k' + i, el.pow), c; n.type = 'button'; n.tabIndex = -1; mk('b', '', n, q[0]); c = px(12, 12, '', n); icon(c, q[3]); mk('span', '', n, q[2]); var u = mk('i', '', n);
      var on = function (e) { e.preventDefault(); e.stopPropagation(); if (PA.Audio) PA.Audio.init(); held |= q[1]; cls(n, 'on', true); }, off = function () { held &= ~q[1]; cls(n, 'on', false); }; n.addEventListener('pointerdown', on); ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { n.addEventListener(k, off); }); return { node: n, fill: u, cd: q[4] }; });
    el.war = mk('div', 'hidden', el.root); el.war.id = 'kz-war'; el.hp = bar('泥'); el.st = bar('神座'); el.beat = px(120, 74, 'hidden', el.root); el.beat.id = 'kz-beat'; el.flash = mk('div', 'hidden', el.root); el.flash.id = 'kz-flash';
    el.film = mk('div', 'hidden'); el.film.id = 'kz-film'; el.film.setAttribute('aria-hidden', 'true'); o.vista.parentNode.insertBefore(el.film, o.vista); var fr = mk('div', 'fr', el.film); el.fpx = px(480, 270, '', fr); el.cap = mk('div', 'cap', fr); el.skip = mk('div', 'skip hidden', el.film);
  }
  function bar(t) { var r = mk('div', 'bar', el.war); mk('span', '', r, t); return mk('u', '', mk('i', '', r)); }

  // ================================================================ 疑心：十個鈴，一個代表 10；到 40、70 的地方有刻度
  function bells(v, hot) {
    var g = el.bells.getContext('2d'), i, x, k; g.clearRect(0, 0, 112, 13);
    for (i = 0; i < 10; i++) {
      x = i * 11 + 1; k = Math.max(0, Math.min(1, (v - i * 10) / 10)); g.fillStyle = '#1b151d'; g.fillRect(x + 1, 2, 7, 9); g.fillRect(x, 4, 9, 6); g.fillRect(x + 3, 0, 3, 2); g.fillStyle = '#4b4048'; g.fillRect(x + 2, 3, 5, 7); g.fillRect(x + 1, 5, 7, 4);
      if (k > 0) { var h = Math.max(1, Math.round(k * 7)), c = i < 4 ? ['#a87c2e', '#d9b04c'] : (i < 7 ? ['#c2571f', '#f0872e'] : ['#8c1a24', '#d8343c']); g.fillStyle = c[0]; g.fillRect(x + 1, 10 - h, 7, Math.min(h, 5)); g.fillRect(x + 2, 10 - h, 5, h); g.fillStyle = c[1]; g.fillRect(x + 2, 10 - h, 3, h); if (k === 1) { g.fillStyle = '#fff0b8'; g.fillRect(x + 3, 4, 1, 2); } }
      g.fillStyle = '#1b151d'; g.fillRect(x + 2, 8, 5, 1); if (i === 4 || i === 7) { g.fillStyle = hot ? '#ffd9a0' : '#b8a88c'; g.fillRect(x - 2, 0, 1, 13); }
    }
  }
  // 四種狀態的眼睛
  function eye(w) { var g = el.eye.getContext('2d'); g.clearRect(0, 0, 16, 10); g.fillStyle = '#1b151d'; if (w === 1) { g.fillRect(1, 4, 14, 2); g.fillRect(3, 6, 1, 2); g.fillRect(6, 6, 1, 3); g.fillRect(9, 6, 1, 3); g.fillRect(12, 6, 1, 2); return; } g.fillRect(3, 1, 10, 1); g.fillRect(1, 2, 14, 6); g.fillRect(3, 8, 10, 1); g.fillStyle = '#f4ecdc'; g.fillRect(3, 2, 10, 6); g.fillStyle = w === 3 ? '#d8343c' : (w === 2 ? '#d9b04c' : '#3a2f38'); g.fillRect(6, 2, 4, 6); g.fillStyle = '#ffffff'; g.fillRect(6, 3, 1, 1); }

  function sync(k, sy) {
    if (!el) return; var was = kz; kz = k || null; PA.Shrine.set(kz); show(el.root, !!kz); cls(document.body, 'kz-on', !!kz && !!kz.k); setFilm(kz && kz.film);
    if (!kz) { held = 0; return; }
    put('d', kz.d, function () { el.date.textContent = DATES[kz.d] || ''; }); put('s', kz.s, function () { bells(kz.s, kz.s >= 40); el.num.textContent = kz.s; cls(el.root, 'hot', kz.s >= 40); cls(el.root, 'grave', kz.s >= 70); });
    var w = kz.w ? kz.w[0] : 0, loc = w === 1 ? '她閉上眼了……' : (w === 2 ? '她感覺到了' : (w === 3 ? '她沒有感覺到' : (kz.kg ? '在神樂殿' : kz.h ? '在本殿裡' : (kz.a ? '離開本殿　' + kz.a + ' 秒' : '不在本殿')))); put('w', w, function () { eye(w); el.where.className = 'where w' + w; }); put('loc', loc, function () { el.loc.textContent = loc; });
    show(el.war, !!kz.hp); if (kz.hp) { el.hp.style.width = Math.round(kz.hp[0] / kz.hp[1] * 100) + '%'; el.st.style.width = Math.max(0, 100 - (kz.st || 0)) + '%'; cls(el.st.parentNode.parentNode, 'low', kz.st > 45); }
    put('pow', (kz.k ? 1 : 0) + (touch() ? 't' : ''), function () { show(el.pow, !!kz.k); cls(el.pow, 'pad', touch()); if (!kz.k) { held = 0; el.keys.forEach(function (q) { cls(q.node, 'on', false); }); } });
    if (kz.be && (!was || !was.be || was.be[0] !== kz.be[0])) { beat = { n: kz.be[0], at: now + kz.be[1], sent: false, res: beat && beat.res }; } if (!kz.be) beat = null; show(el.beat, !!kz.be); void sy;
  }

  // ================================================================ 搖鈴的節拍：外圈縮到和鈴一樣大的那一刻按 Q
  var got = [];
  function press() { cool[0] = now; if (beat && !beat.sent) { beat.sent = true; PA.Net.sendStory(['beat', beat.n, Math.round((now - beat.at) * 100) / 100]); } }
  function drawBeat() {
    var g = el.beat.getContext('2d'), t = beat.at - now, x = 60, y = 34, i, k = ((beat.n - 1) % 3); g.clearRect(0, 0, 120, 74); var ring = function (r, c, w) { for (i = 0; i < r * 7; i++) { var a = i / (r * 7) * 6.2832; g.fillStyle = c; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), w, w); } };
    ring(15, '#1b151d', 3); ring(15, Math.abs(t) < 0.2 ? '#fff6cf' : '#d9b04c', 2); if (t > -0.3) ring(15 + Math.max(-5, t * 21), t < 0.2 ? '#ffffff' : '#e7dcc4', 1);
    g.fillStyle = '#1b151d'; g.fillRect(x - 7, y - 7, 14, 13); g.fillRect(x - 2, y - 10, 4, 4); g.fillStyle = '#a87c2e'; g.fillRect(x - 6, y - 5, 12, 10); g.fillStyle = '#d9b04c'; g.fillRect(x - 5, y - 6, 8, 10); g.fillStyle = '#fff0b8'; g.fillRect(x - 4, y - 5, 2, 3); g.fillStyle = '#1b151d'; g.fillRect(x - 5, y + 1, 10, 2);
    for (i = 0; i < 3; i++) { var r = got[beat.n - 1 - k + i]; g.fillStyle = '#1b151d'; g.fillRect(x - 16 + i * 12, 60, 8, 8); g.fillStyle = r === undefined ? (i === k ? '#e7dcc4' : '#5b4f58') : (r === 0 ? '#fff0b8' : (r === 1 ? '#d9b04c' : '#8c1a24')); g.fillRect(x - 15 + i * 12, 61, 6, 6); }
  }

  // ================================================================ 事件
  function event(e) {
    var k = e[3], S = PA.Shrine, FX = PA.FX;
    if (k === 'sus') { if (e[5] || e[4] > 0) pop(e[4], e[5]); lastSus = e[6]; if (e[4] > 0) snd('kz:doubt', 0.8); return; }
    if (k === 'wind') { S.fx('gust', e[4], e[5], e[6]); cool[0] = now; } else if (k === 'lamp') { var l = PA.MAP.lamps[e[4]]; if (l && e[5]) S.fx('spark', l.x, l.y - 3); cool[1] = now; }
    else if (k === 'shot') { S.shot(e[4], e[5], e[6], e[7], e[8]); cool[3] = now; } else if (k === 'ember') S.shot(e[4], e[5], e[6], e[7], 170, 1); else if (k === 'splat') { S.endShot(e[4]); S.fx('splash', e[5], e[6], e[7]); snd('kz:splat', 0.7, e[5], e[6]); } else if (k === 'emberEnd') { S.endShot(e[4]); S.fx('pop', e[5], e[6], 'andon'); }
    else if (k === 'gather') { S.fx('suck', e[4], e[5]); cool[2] = now; } else if (k === 'ring') { if (e[6]) S.swingAt(e[4], e[5], now); else S.swing('suzu', now); S.fx('ring', e[4], e[5], e[6] ? 0 : 1); }
    else if (k === 'eat') { S.fx(e[4] === 'meat' ? 'claw' : 'spark', e[5], e[6]); if (e[4] === 'meat' && FX) FX.shake(3, 0.3); } else if (k === 'beat') { got[e[4]] = e[5]; if (e[5] < 2) S.fx('ring', 50.5 * 16, 48.6 * 16, 1); }
    else if (k === 'hurt') { FL.hurt = now; S.fx('claw', e[4], e[5]); if (FX) FX.shake(4, 0.22); flash('#7a1020', 0.18); } else if (k === 'boom') { S.fx('boom', e[4], e[5]); if (FX) FX.shake(9, 0.6); snd('kz:boom', 1); } else if (k === 'pop') S.fx('pop', e[4], e[5], e[6]); else if (k === 'break') { S.fx('shard', e[4], e[5]); } else if (k === 'mend' || k === 'seal') S.fx('spark', e[4], e[5]);
    else if (k === 'slam') { S.fx('slam', e[4], e[5]); if (FX) FX.shake(6, 0.3); } else if (k === 'flash') { flash('#eafaff', 0.3); } else if (k === 'seen') { S.fx('ring', e[4], e[5], 1); flash('#8c1a24', 0.25); } else if (k === 'miracle') S.fx('miracle', e[4], e[5]); else if (k === 'unseal') S.fx('ring', e[4], e[5], 1);
  }
  function flash(c, sec) { el.flash.style.background = c; el.flash.style.opacity = '0.55'; show(el.flash, true); FL.until = now + sec; FL.sec = sec; }
  function pop(n, why) { var d = mk('div', n > 0 ? 'up' : 'down', el.pops, (n > 0 ? '+' : '−') + Math.abs(n) + '　' + (why || '')); toasts.push({ n: d, t: now + 3.6 }); while (toasts.length > 4) el.pops.removeChild(toasts.shift().n); cls(el.root, 'bump', false); void el.root.offsetWidth; cls(el.root, 'bump', true); }

  // ================================================================ 過場：一秒 10 格，到了那一格才畫
  function setFilm(f) {
    if (!f) { if (film) { film = null; show(el.film, false); } return; } if (film && film.n === f[2]) return; film = { n: f[2], kind: f[0], arg: f[1] || {}, t0: now, f: -1, cue: 0 }; show(el.film, true); el.cap.textContent = ''; show(el.skip, false); cls(el.film, 'pages', f[0] === DATA.FILM.PAGES); if (film.kind === DATA.FILM.PAGES) film.turn = -1;
  }
  function playFilm() {
    var A = PA.KannaArt, t = now - film.t0, f = Math.floor(t * A.FPS + 1e-4), C = A.CUES[film.kind] || NONE, c = el.fpx, i; for (; film.cue < C.length && t >= C[film.cue][0]; film.cue++) if (t - C[film.cue][0] < 0.6) snd(C[film.cue][1], C[film.cue][2]);
    if (f !== film.f) { film.f = f; if (!c.px) { c.g = c.getContext('2d'); c.im = c.g.createImageData(480, 270); c.px = new Uint32Array(c.im.data.buffer); } var o = A.draw(film.kind, f / A.FPS + 1e-3, film.arg, c.px); c.g.putImageData(c.im, 0, 0); if (o.shot === 'pages' && film.arg.days) { var n = Math.floor(f / A.PAGE); if (n !== film.turn && n < film.arg.days.length) { film.turn = n; snd('kz:page', 0.9); } } else if (film.kind === DATA.FILM.PAGES && film.was !== o.shot) snd(o.shot === 'sweep' ? 'kz:broom' : (o.shot === 'hang' ? 'kz:cloth' : 'kz:rustle'), 0.6); film.was = o.shot; }
    var cap = '', L = film.arg.cap || NONE; for (i = 0; i < L.length; i++) if (t >= L[i][0] && t < L[i][1]) cap = L[i][2]; if (el.cap.textContent !== cap) el.cap.textContent = cap;
    if (DATA.SKIP[film.kind] && t > 1.6 && !film.hint) { film.hint = 1; el.skip.textContent = touch() ? '點一下　跳過' : '空白鍵　跳過'; show(el.skip, true); }
  }
  function skip() { if (film && DATA.SKIP[film.kind] && now - film.t0 > 0.5) { PA.Net.sendStory(['skip']); return true; } return !!film; }

  // ================================================================ 每一幀
  var keyWas = 0;
  function update(dt, t, me) {
    now = t; if (!el) return; if (film) playFilm(); if (!kz) return; var i, u;
    for (i = toasts.length - 1; i >= 0; i--) if (now > toasts[i].t) { el.pops.removeChild(toasts[i].n); toasts.splice(i, 1); } if (FL.until) { u = (FL.until - now) / FL.sec; if (u <= 0) { FL.until = 0; show(el.flash, false); } else el.flash.style.opacity = String(Math.ceil(u * 4) / 4 * 0.55); }
    for (i = 0; i < 4; i++) { u = Math.max(0, 1 - (now - cool[i]) / el.keys[i].cd); u = Math.ceil(u * 5) * 20; if (el.keys[i].v !== u) { el.keys[i].v = u; el.keys[i].fill.style.height = u + '%'; } } if (beat) drawBeat();
    if (me && FL.hurt && PA.Game && now - FL.hurt < 0.4) me.kzHurt = FL.hurt;
    void dt; if (got.length > 40) got = [];
  }
  function gate(bits) { var q = (bits & IN.SKILL) !== 0; if (q && !keyWas) press(); keyWas = q ? 1 : 0; return bits; }

  // ---------------------------------------------------------------- 環境音：風、秋蟲、遠處的狗、屋裡的炭火
  var bugT = 0, owlT = 0, NIGHT = { night: 1, moon: 1, predawn: 1 };
  function ambient(A, ex, ey, dark, indoor) {
    var id = PA.Shrine.lightId(), n = NIGHT[id], k = 1 - dark * 0.8, hearth = Math.max(0, 1 - Math.hypot(ex - 18.9 * 16, ey - 34.4 * 16) / 110); if (film) { A.ambient({ wind: film.kind === 7 ? 0 : 0.35, fire: 0, crowd: 0 }); return; }
    A.ambient({ wind: (indoor ? 0.07 : 0.26) * k * (ey < 26 * 16 ? 1.5 : 1), fire: hearth * 0.3 * k, crowd: 0, room: indoor ? 0.1 * k : 0 }); if (dark > 0.5) return;
    if (n && now > bugT) { bugT = now + 1.1 + Math.random() * 2.2; snd('kz:cricket', indoor ? 0.16 : 0.38); } if (now > owlT) { owlT = now + 14 + Math.random() * 22; if (owlT > 0 && now > 6) snd(n ? 'kz:owl' : 'kz:crow', indoor ? 0.18 : 0.34); }
  }
  function leave() { kz = null; film = null; beat = null; held = 0; toasts = []; sig = {}; got = []; FL = {}; if (el) { el.pops.textContent = ''; show(el.root, false); show(el.film, false); } cls(document.body, 'kz-on', false); PA.Shrine.reset(); }
  PA.Kanna = { build: build, sync: sync, event: event, update: update, gate: gate, ambient: ambient, leave: leave, skip: skip, pad: function () { return held; }, get film() { return film; }, get kz() { return kz; }, get beat() { return beat; } };

  // ================================================================ 音效
  var SND = (function () {
    function bellTone(K, d, f, v, len, at) { [[1, 1], [2.01, 0.5], [2.74, 0.36], [3.76, 0.22], [5.1, 0.12]].forEach(function (q) { K.tone(d, { dur: len / Math.sqrt(q[0]), f0: f * q[0], f1: f * q[0] * 0.998, wave: 'sine', vol: v * q[1], attack: 0.002 }, at || 0); }); }
    function shaku(K, d, at, v, f) { var i; for (i = 0; i < 5; i++) bellTone(K, d, (f || 2300) * (0.9 + Math.random() * 0.24), v * 0.14, 0.5, at + i * 0.018 + Math.random() * 0.02); K.noise(d, { dur: 0.16, f0: 5200, f1: 7600, type: 'highpass', q: 0.8, vol: v * 0.1, attack: 0.01 }, at); }      // 神樂鈴那種一串小鈴
    var R = Math.random, S = {
      suzu: function (K, d) { var i; for (i = 0; i < 4; i++) { bellTone(K, d, 720 * (1 + (i & 1) * 0.06), 0.2, 0.9, i * 0.1); K.noise(d, { dur: 0.05, f0: 2600, f1: 1800, type: 'bandpass', q: 3, vol: 0.2 }, i * 0.1); } }, bell: function (K, d) { shaku(K, d, 0, 1); shaku(K, d, 0.11, 0.6); }, kagura: function (K, d) { shaku(K, d, 0, 1); shaku(K, d, 0.24, 1); shaku(K, d, 0.48, 1.1); },
      sense: function (K, d) { K.tone(d, { dur: 2, f0: 392, f1: 396, wave: 'sine', vol: 0.2, attack: 0.5 }); K.tone(d, { dur: 2, f0: 587, f1: 590, wave: 'sine', vol: 0.1, attack: 0.8 }); shaku(K, d, 0.05, 0.5, 3000); }, charge: function (K, d) { K.tone(d, { dur: 1.3, f0: 180, f1: 920, wave: 'sine', vol: 0.3, attack: 0.3 }); K.noise(d, { dur: 1.3, f0: 600, f1: 4200, type: 'bandpass', q: 2, vol: 0.24, attack: 0.6 }); }, beam: function (K, d) { K.tone(d, { dur: 2.2, f0: 233, f1: 221, wave: 'sawtooth', vol: 0.1, attack: 0.1 }); K.noise(d, { dur: 2.4, f0: 2400, f1: 1500, type: 'bandpass', q: 1.2, vol: 0.2, attack: 0.1 }); },
      wind: function (K, d) { K.noise(d, { dur: 0.62, f0: 420, f1: 1900, type: 'bandpass', q: 0.9, vol: 0.55, attack: 0.1 }); K.noise(d, { dur: 0.5, f0: 2600, f1: 900, type: 'bandpass', q: 0.7, vol: 0.2, attack: 0.14 }, 0.1); }, lit: function (K, d) { K.noise(d, { dur: 0.34, f0: 900, f1: 2600, type: 'bandpass', q: 1, vol: 0.34, attack: 0.05 }); K.tone(d, { dur: 0.5, f0: 660, f1: 880, wave: 'sine', vol: 0.12, attack: 0.05 }); },
      spit: function (K, d) { K.noise(d, { dur: 0.16, f0: 700, f1: 260, vol: 0.5, attack: 0.01 }); K.tone(d, { dur: 0.14, f0: 210, f1: 90, wave: 'sine', vol: 0.5 }); }, splat: function (K, d) { K.noise(d, { dur: 0.2, f0: 1100, f1: 200, vol: 0.5 }); K.tone(d, { dur: 0.16, f0: 130, f1: 54, wave: 'sine', vol: 0.6 }); for (var i = 0; i < 3; i++) K.tone(d, { dur: 0.05, f0: 260 + R() * 200, f1: 480 + R() * 200, wave: 'sine', vol: 0.12 }, 0.05 + i * 0.05); }, gather: function (K, d) { for (var i = 0; i < 6; i++) K.tone(d, { dur: 0.08, f0: 160 + i * 34, f1: 260 + i * 60, wave: 'sine', vol: 0.24 }, i * 0.045); K.noise(d, { dur: 0.36, f0: 260, f1: 1100, type: 'bandpass', q: 1.5, vol: 0.34, attack: 0.1 }); }, mudcrawl: function (K, d) { for (var i = 0; i < 7; i++) { K.noise(d, { dur: 0.2, f0: 300 + R() * 260, f1: 140, vol: 0.4, attack: 0.05 }, i * 0.17); K.tone(d, { dur: 0.09, f0: 120 + R() * 90, f1: 220 + R() * 90, wave: 'sine', vol: 0.16 }, i * 0.17 + 0.08); } },
      geta: function (K, d) { for (var i = 0; i < 6; i++) { K.tone(d, { dur: 0.05, f0: i & 1 ? 780 : 900, f1: 500, wave: 'triangle', vol: 0.3 - i * 0.02 }, i * 0.36); K.noise(d, { dur: 0.03, f0: 2400, f1: 1200, type: 'bandpass', q: 3, vol: 0.24 }, i * 0.36); } }, clap: function (K, d) { K.noise(d, { dur: 0.09, f0: 2300, f1: 900, type: 'bandpass', q: 1.1, vol: 0.9, attack: 0.001 }); K.noise(d, { dur: 0.24, f0: 1300, f1: 600, type: 'bandpass', q: 0.8, vol: 0.16 }, 0.03); },
      norito: function (K, d) { chant(K, d, 9, 0.5); }, murmur: function (K, d) { chant(K, d, 12, 0.26); }, voice: function (K, d) { K.noise(d, { dur: 0.7, f0: 500, f1: 900, type: 'bandpass', q: 3.4, vol: 0.3, attack: 0.14 }); [311, 233].forEach(function (f, i) { K.tone(d, { dur: 0.6, f0: f, f1: f * 0.94, wave: 'triangle', vol: 0.1, attack: 0.1 }, i * 0.05); }); },
      tray: function (K, d) { K.tone(d, { dur: 0.1, f0: 190, f1: 110, wave: 'sine', vol: 0.5 }); K.tone(d, { dur: 0.07, f0: 1400, f1: 1300, wave: 'sine', vol: 0.1 }, 0.05); K.noise(d, { dur: 0.05, f0: 1500, f1: 500, vol: 0.3 }); }, sip: function (K, d) { K.noise(d, { dur: 0.3, f0: 800, f1: 2200, type: 'bandpass', q: 2.4, vol: 0.2, attack: 0.1 }); shaku(K, d, 0.24, 0.3, 1900); }, devour: function (K, d) { for (var i = 0; i < 5; i++) { K.noise(d, { dur: 0.16, f0: 900, f1: 220, vol: 0.6 }, i * 0.22); K.tone(d, { dur: 0.15, f0: 110 + R() * 30, f1: 60, wave: 'sawtooth', vol: 0.24 }, i * 0.22); } }, bite: function (K, d) { K.noise(d, { dur: 0.1, f0: 1800, f1: 400, vol: 0.6 }); K.tone(d, { dur: 0.12, f0: 240, f1: 90, wave: 'sawtooth', vol: 0.3 }); K.noise(d, { dur: 0.08, f0: 1500, f1: 400, vol: 0.5 }, 0.14); },
      wood: function (K, d) { [0, 0.55].forEach(function (a) { K.tone(d, { dur: 0.09, f0: 1180, f1: 980, wave: 'triangle', vol: 0.4 }, a); K.noise(d, { dur: 0.02, f0: 3600, f1: 1800, type: 'bandpass', q: 2, vol: 0.4 }, a); }); }, page: function (K, d) { K.noise(d, { dur: 0.22, f0: 1500, f1: 4200, type: 'bandpass', q: 0.9, vol: 0.34, attack: 0.05 }); K.noise(d, { dur: 0.06, f0: 2600, f1: 900, vol: 0.2 }, 0.22); }, coin: function (K, d) { [0, 0.1, 0.17, 0.3].forEach(function (a, i) { bellTone(K, d, 2500 + i * 190, 0.12, 0.16, a); }); K.tone(d, { dur: 0.1, f0: 180, f1: 90, wave: 'sine', vol: 0.4 }, 0.34); }, lots: function (K, d) { for (var i = 0; i < 13; i++) K.noise(d, { dur: 0.05, f0: 1700 + R() * 1400, f1: 900, type: 'bandpass', q: 3.4, vol: 0.34 }, i * 0.07 + R() * 0.02); }, stick: function (K, d) { K.tone(d, { dur: 0.06, f0: 1500, f1: 1100, wave: 'triangle', vol: 0.34 }); K.tone(d, { dur: 0.05, f0: 1300, f1: 1000, wave: 'triangle', vol: 0.2 }, 0.12); },
      cricket: function (K, d) { var f = 3900 + R() * 900, n = 5 + (R() * 7 | 0), i, j; for (i = 0; i < n; i++) for (j = 0; j < 3; j++) K.tone(d, { dur: 0.026, f0: f, f1: f * 1.01, wave: 'sine', vol: 0.09, attack: 0.006 }, i * 0.13 + j * 0.032); }, owl: function (K, d) { [0, 0.5, 0.76].forEach(function (a, i) { K.tone(d, { dur: i ? 0.2 : 0.34, f0: 410, f1: 370, wave: 'sine', vol: 0.3, attack: 0.05 }, a); }); }, crow: function (K, d) { [0, 0.42].forEach(function (a) { K.tone(d, { dur: 0.26, f0: 760, f1: 560, wave: 'sawtooth', vol: 0.12, attack: 0.02 }, a); K.noise(d, { dur: 0.26, f0: 1500, f1: 1100, type: 'bandpass', q: 2.4, vol: 0.26, attack: 0.02 }, a); }); }, bird: function (K, d) { for (var i = 0; i < 6; i++) K.tone(d, { dur: 0.09, f0: 3000 + R() * 900, f1: 3700 + R() * 500, wave: 'sine', vol: 0.1, attack: 0.01 }, i * 0.16 + R() * 0.05); },
      call: function (K, d) { K.tone(d, { dur: 0.5, f0: 330, f1: 290, wave: 'sawtooth', vol: 0.12, attack: 0.05 }); K.tone(d, { dur: 0.7, f0: 360, f1: 250, wave: 'sawtooth', vol: 0.14, attack: 0.05 }, 0.66); }, sob: function (K, d) { for (var i = 0; i < 4; i++) { K.tone(d, { dur: 0.16, f0: 620, f1: 520, wave: 'triangle', vol: 0.13, attack: 0.04 }, i * 0.3); K.noise(d, { dur: 0.14, f0: 1500, f1: 2300, type: 'bandpass', q: 2, vol: 0.1, attack: 0.05 }, i * 0.3 + 0.15); } }, doubt: function (K, d) { K.tone(d, { dur: 0.6, f0: 147, f1: 139, wave: 'sine', vol: 0.5, attack: 0.01 }); K.tone(d, { dur: 0.6, f0: 155, f1: 147, wave: 'sine', vol: 0.3, attack: 0.01 }); bellTone(K, d, 440, 0.06, 0.7, 0.02); },
      flute: function (K, d) { [[587, 0, 0.9], [659, 0.9, 0.3], [784, 1.2, 0.8], [880, 2, 1.2], [784, 3.2, 0.4], [659, 3.6, 0.4], [587, 4, 1.6]].forEach(function (q) { K.tone(d, { dur: q[2], f0: q[0] * 0.985, f1: q[0], wave: 'sine', vol: 0.18, attack: 0.08 }, q[1]); K.noise(d, { dur: q[2], f0: q[0] * 2, f1: q[0] * 2, type: 'bandpass', q: 9, vol: 0.12, attack: 0.05 }, q[1]); }); }, taiko: function (K, d) { K.tone(d, { dur: 0.5, f0: 118, f1: 62, wave: 'sine', vol: 1 }); K.noise(d, { dur: 0.05, f0: 900, f1: 260, vol: 0.5 }); }, cheer: function (K, d) { for (var i = 0; i < 26; i++) K.noise(d, { dur: 0.05, f0: 1500 + R() * 1300, f1: 900, type: 'bandpass', q: 1.4, vol: 0.2 + R() * 0.16 }, R() * 2.2); }, purge: function (K, d) { K.noise(d, { dur: 0.3, f0: 5200, f1: 2400, type: 'highpass', q: 0.8, vol: 0.34 }); K.tone(d, { dur: 0.3, f0: 1300, f1: 420, wave: 'square', vol: 0.06 }); }, glint: function (K, d) { bellTone(K, d, 1900, 0.16, 0.9); K.tone(d, { dur: 0.5, f0: 96, f1: 60, wave: 'sine', vol: 0.6 }); },
      hoof: function (K, d) { [0, 0.24, 0.62, 0.86].forEach(function (a) { K.tone(d, { dur: 0.06, f0: 420, f1: 260, wave: 'triangle', vol: 0.34 }, a); }); shaku(K, d, 0.3, 0.3, 2700); }, boom: function (K, d) { K.noise(d, { dur: 0.05, f0: 7000, f1: 900, type: 'highpass', q: 0.6, vol: 1, attack: 0.001 }); K.tone(d, { dur: 1.3, f0: 92, f1: 24, wave: 'sine', vol: 1.3, attack: 0.002 }); K.noise(d, { dur: 1.6, f0: 1500, f1: 70, vol: 0.9, attack: 0.004 }, 0.02); K.noise(d, { dur: 2, f0: 320, f1: 90, vol: 0.4, attack: 0.2 }, 0.3); }, slashfar: function (K, d) { K.noise(d, { dur: 0.3, f0: 1600, f1: 400, type: 'bandpass', q: 1, vol: 0.3, attack: 0.01 }); K.tone(d, { dur: 0.4, f0: 80, f1: 40, wave: 'sine', vol: 0.5 }, 0.05); }, snuff: function (K, d) { K.noise(d, { dur: 0.5, f0: 3600, f1: 240, vol: 0.6, attack: 0.01 }); bellTone(K, d, 180, 0.2, 1.6, 0.1); },
      growl: function (K, d) { for (var i = 0; i < 3; i++) K.tone(d, { dur: 0.7, f0: 72 + i * 7, f1: 50 + i * 5, wave: 'sawtooth', vol: 0.2, attack: 0.12 }, i * 0.1); K.noise(d, { dur: 1, f0: 300, f1: 140, vol: 0.4, attack: 0.2 }); }, roar: function (K, d) { for (var i = 0; i < 4; i++) K.tone(d, { dur: 1.3, f0: 128 + i * 13, f1: 52 + i * 6, wave: 'sawtooth', vol: 0.22, attack: 0.08 }, i * 0.03); K.noise(d, { dur: 1.4, f0: 1100, f1: 240, type: 'bandpass', q: 0.8, vol: 0.9, attack: 0.1 }); }, crush: function (K, d) { K.tone(d, { dur: 0.5, f0: 86, f1: 28, wave: 'sine', vol: 1.2 }); K.noise(d, { dur: 0.7, f0: 2400, f1: 160, vol: 0.9 }); for (var i = 0; i < 14; i++) K.tone(d, { dur: 0.05, f0: 300 + R() * 900, f1: 200, wave: 'triangle', vol: 0.2 }, 0.05 + R() * 0.8); }, crack: function (K, d) { K.noise(d, { dur: 0.06, f0: 4200, f1: 900, vol: 0.9 }); for (var i = 0; i < 6; i++) K.tone(d, { dur: 0.06, f0: 260 + R() * 500, f1: 140, wave: 'triangle', vol: 0.3 }, 0.03 + R() * 0.24); },
      slash: function (K, d) { K.noise(d, { dur: 0.3, f0: 1100, f1: 7200, type: 'bandpass', q: 1, vol: 1, attack: 0.01 }); K.tone(d, { dur: 0.7, f0: 1500, f1: 160, wave: 'sawtooth', vol: 0.14 }); K.tone(d, { dur: 0.9, f0: 70, f1: 30, wave: 'sine', vol: 1 }, 0.05); }, flame: function (K, d) { K.noise(d, { dur: 2.2, f0: 300, f1: 900, vol: 0.9, attack: 0.25 }); K.noise(d, { dur: 2, f0: 1800, f1: 700, type: 'bandpass', q: 0.7, vol: 0.4, attack: 0.2 }, 0.1); for (var i = 0; i < 12; i++) K.noise(d, { dur: 0.04, f0: 3000, f1: 1500, type: 'bandpass', q: 3, vol: 0.34 }, R() * 1.8); }, ember: function (K, d) { K.noise(d, { dur: 0.3, f0: 500, f1: 1500, vol: 0.4, attack: 0.03 }); }, hit: function (K, d) { K.noise(d, { dur: 0.1, f0: 900, f1: 200, vol: 0.6 }); K.tone(d, { dur: 0.1, f0: 200, f1: 80, wave: 'square', vol: 0.14 }); }, pop: function (K, d) { K.noise(d, { dur: 0.3, f0: 1400, f1: 200, vol: 0.5 }); K.tone(d, { dur: 0.3, f0: 330, f1: 70, wave: 'sine', vol: 0.5 }); }, hurt: function (K, d) { K.tone(d, { dur: 0.22, f0: 190, f1: 70, wave: 'sawtooth', vol: 0.3 }); K.noise(d, { dur: 0.16, f0: 700, f1: 200, vol: 0.5 }); }, slam: function (K, d) { K.tone(d, { dur: 0.4, f0: 96, f1: 32, wave: 'sine', vol: 1.1 }); K.noise(d, { dur: 0.3, f0: 900, f1: 120, vol: 0.7 }); },
      dawn: function (K, d) { [[294, 0], [370, 0.5], [440, 1], [587, 1.6], [740, 2.3]].forEach(function (q) { K.tone(d, { dur: 4 - q[1] * 0.6, f0: q[0], f1: q[0], wave: 'sine', vol: 0.13, attack: 0.5 }, q[1]); }); shaku(K, d, 1, 0.5); shaku(K, d, 2.4, 0.5); K.noise(d, { dur: 4, f0: 400, f1: 900, type: 'bandpass', q: 0.8, vol: 0.2, attack: 1.4 }); }, choir: function (K, d) { [110, 165, 220, 277].forEach(function (f, i) { K.tone(d, { dur: 4, f0: f, f1: f * 1.01, wave: 'sawtooth', vol: 0.06, attack: 1 }, i * 0.2); K.tone(d, { dur: 4, f0: f * 2.01, f1: f * 2, wave: 'sine', vol: 0.07, attack: 1.2 }, i * 0.2); }); }, gale: function (K, d) { K.noise(d, { dur: 3.6, f0: 300, f1: 2600, type: 'bandpass', q: 0.6, vol: 1.1, attack: 1.2 }); K.noise(d, { dur: 3.2, f0: 1200, f1: 6000, type: 'bandpass', q: 0.8, vol: 0.5, attack: 1.5 }, 0.3); }, hush: function (K, d) { bellTone(K, d, 196, 0.1, 4); }, cloth: function (K, d) { K.noise(d, { dur: 0.4, f0: 1400, f1: 600, type: 'bandpass', q: 0.8, vol: 0.3, attack: 0.1 }); K.noise(d, { dur: 0.3, f0: 1900, f1: 800, type: 'bandpass', q: 0.8, vol: 0.2, attack: 0.08 }, 0.5); }, rustle: function (K, d) { for (var i = 0; i < 5; i++) K.noise(d, { dur: 0.16, f0: 3400 + R() * 1500, f1: 1800, type: 'bandpass', q: 0.9, vol: 0.24, attack: 0.03 }, i * 0.14 + R() * 0.05); }, broom: function (K, d) { for (var i = 0; i < 3; i++) K.noise(d, { dur: 0.34, f0: 2400, f1: 1200, type: 'bandpass', q: 0.8, vol: 0.28, attack: 0.1 }, i * 0.8); }, unseal: function (K, d) { bellTone(K, d, 330, 0.24, 2.4); K.noise(d, { dur: 1, f0: 2800, f1: 300, vol: 0.5, attack: 0.02 }); }
    };
    function chant(K, d, n, v) { var i, at = 0, f = K.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 680; f.Q.value = 1.1; f.connect(d); for (i = 0; i < n; i++) { var b = 262 * [1, 1, 1.12, 1, 0.94][i % 5], l = 0.34 + Math.random() * 0.3; K.tone(f, { dur: l, f0: b, f1: b * 0.99, wave: 'sawtooth', vol: v * 0.5, attack: 0.05 }, at); K.tone(f, { dur: l, f0: b * 2, f1: b * 1.99, wave: 'triangle', vol: v * 0.3, attack: 0.05 }, at); at += l * 0.8; } }
    return S;
  })();
  PA.KannaSound = { names: Object.keys(SND).map(function (k) { return 'kz:' + k; }), play: function (n, x, y, v) { var id = String(n).replace('kz:', ''), K, d; if (!SND[id] || !PA.Audio || !PA.Audio.kit || !(K = PA.Audio.kit())) return; try { d = K.out(x, y, v === undefined ? 1 : v, 620); if (d) SND[id](K, d); } catch (e) { /* 聲音失敗不影響遊戲 */ } } };
})();
