/*
 * PIXEL ARENA - 劇本模式的畫面（V0.13）
 *
 * 伺服器替每個人各送一份 sy（格式寫在 server/story.js 開頭），這個檔案把它變成畫面：
 *   角色面板、任務紙條、台詞、文件、黑幕與標題、選一個的按鈕、可以按 F 的提示、指路的小箭頭、頭上的話、演員（圖在 public/js/garrison.js）、環境音、收尾的整片畫面（public/js/vista.js）、特寫（public/js/closeup.js）。
 * 其他檔案只有接點（找「V0.13」）：net.js 收 sy、把按鍵過濾成伺服器也會收的那幾個；game.js 的 F、鏡頭、每一幀；render.js 的演員和上下兩層；touch.js 的按鈕。
 * 地圖、光線、飄雪在 public/js/frontier.js。
 *
 * 進度（到過哪幾場、找到的文件）和大廳選的人數、暗號存在這個瀏覽器：localStorage 的 pa-story。
 *
 *   PA.Story.on                      正在演
 *   enter() / leave()                進場、離場（game.js）
 *   sync(sy)                         收到新的一份（net.js）
 *   event(e)                         事件 'sy'（game.js 的 onEvent）
 *   gate(bits) / frozen() / speed()  按鍵過濾、現在能不能動、移動速度倍率（net.js 的移動預測，規則和 server/story.js 的 gate、moveMult 一樣）
 *   next() / click()                 空白鍵或 Enter、滑鼠左鍵：台詞往下、翻頁、放下文件
 *   use() / back() / board()         F（只用來和人、東西互動）、Esc、Tab；number(第幾個) 數字鍵 = 選一個
 *   crouched(id)                     大的那一種角色在劇本裡趴著、跪著：[姿勢, 第幾格]（render.js；V0.23）
 *   posed(id)                        這個人現在的姿勢（render.js 畫玩家自己的角色時用：坐著、蹲著的時候武器不拿在手上）
 *   update(dt, now, 自己, 所有人, 鏡頭)、camera(自己)、look()、prompt()
 *   actor(g, e, v, now, 畫武器)、legs(…)、hands(…)、ground(…)、over(…)、overlay(…)；ear() 耳朵在哪裡（鏡頭跟著別人的時候跟著他）
 *   setup                            大廳的選項 { seats, code, at }；join(id) 給加入用的 story 欄位；progress(id) 玩到哪
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, IN = CFG.IN, DATA = PA.STORY, POSE = DATA.POSE, CH = PA.CHARACTERS;
  var MOVE = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT, KEY = 'pa-story', NONE = [];
  // 現在這張地圖的畫面：北境關隘（frontier.js）或山上的神社（shrine.js，V0.70）；Kz = 《神無月》自己的介面（kanna.js）
  function St() { return PA.MAP && PA.MAP.theme === 'shrine' && PA.Shrine ? PA.Shrine : PA.Frontier; }
  function Kz() { return PA.Kanna && PA.MAP && PA.MAP.theme === 'shrine' ? PA.Kanna : null; }
  function artOf(look) { return PA.ShrineFolk && PA.ShrineFolk.has(look.cast) ? PA.ShrineFolk : PA.Garrison; }
  var SANS = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
  var STICKY = '，。、！？；：」』）…—';                 // 手寫字一個一個擺的時候，這些要黏在前一個字後面，不會跑到行首

  var on = false, sy = null, el = null, first = true;
  var EN = NONE, ME = null, nowT = 0;                    // 這一幀的人、自己、時間（秒）
  var freeT = -99, wasLk = false;                         // 什麼時候開始可以自己走（身邊很多人的時候，把自己圈起來一下）
  var poses = {}, called = {}, items = {}, light = {};   // 編號 → 姿勢、名牌上的稱呼、手上的東西、走過去不留腳印
  var acts = {}, falls = [];                             // 做一下就過去的動作 編號 → { kind, t0, sec }；倒下、過一會兒就不見的人
  var panel = null, panelSig = '', hpSig = '', taskSig = '', bagSig = '', cardSig = '';
  var line = null;                                       // 正在演的這句 { seq, text, k 打了幾個字, sent 按過了, pitch }
  var doc = null, page = 0, own = false;                 // 打開的文件；own = 自己翻出來看的（伺服器不知道）
  var work = null, dark = 1, darkTo = 1, darkV = 0, blackSig = '';      // 正在做的事 { t0, sec }；黑幕現在多黑（音量、屋頂用）
  var pick = null;                                       // 要選一個 { n 第幾次問, q, t0, sentT, btns [{ t, node, grey }] }
  var kills = null, killN = 0;                           // 面板上「擊殺」底下的名單、已經列了幾行
  var pic = null, told = '', last = false, stageNow = 0, ready = 0;      // 收尾的整片畫面 { kind, t0, shot, n }；送出去的結尾過場設定；是不是最後一場；地圖的階段；先畫好了幾層
  var bubs = [], breaths = [], gait = {}, relT = -9, camKey = '', snapN = 0, lit = '', hush = false, muT = 0, breathT = 0, pool = null;

  function touch() { return !!(PA.Touch && PA.Touch.active); }
  function play(n, x, y, a, v) { if (PA.Audio) PA.Audio.play(n, x, y, a, v); }
  function cls(n, c, yes) { if (n) n.classList.toggle(c, !!yes); }
  function show(n, yes) { cls(n, 'hidden', !yes); }
  function mk(tag, c, parent, text) { var n = document.createElement(tag); if (c) n.className = c; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function hash(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
  function rnd(k) { var h = Math.imul((k | 0) ^ 0x5bd1e995, 1540483477); h ^= h >>> 13; h = Math.imul(h, 1540483477); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  function entOf(id) { for (var i = 0; i < EN.length; i++) if (EN[i].id === id) return EN[i]; return null; }

  // ================================================================ 記在瀏覽器裡的進度
  var saved = { seats: 1, code: '', at: '', got: {} };
  (function () { try { var o = JSON.parse(window.localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') { saved.seats = o.seats === 2 ? 2 : 1; saved.code = String(o.code || '').slice(0, 12); saved.at = String(o.at || ''); saved.got = o.got && typeof o.got === 'object' ? o.got : {}; } } catch (e) { /* 讀不到就從頭開始 */ } })();
  function store() { try { window.localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* 存不了就算了 */ } }
  function progress(id) { var g = saved.got[id]; var rev = (DATA.get(id) || {}).rev || 1; if (!g || !Array.isArray(g.sc) || !Array.isArray(g.dc) || (g.rev || 1) !== rev) g = saved.got[id] = { rev: rev, sc: [], dc: [] }; return g; }
  // 到了哪一場、手上有哪些文件（只記先進來的那一位的：另一位是跟著他的進度走）
  function remember(s) {
    var st = PA.Net.story, id = st ? st.script : DATA.ORDER[0], S = DATA.get(id), g = progress(id), ch = false;
    if (s.nd && s.nd[0] === 'done' && s.nd[3] !== 1 && !g.whole) { g.whole = 1; store(); }      // 演完了：兩個人都記，怎麼演完的都一樣
    if (s.ro !== 'lead') return;
    if (S && S.scenes.some(function (q) { return q.id === s.sc; }) && g.sc.indexOf(s.sc) < 0) { g.sc.push(s.sc); ch = true; }
    var ids = (s.dl || NONE).map(function (d) { return d[0]; });
    if (s.sc !== 'wait' && ids.join() !== g.dc.join()) { g.dc = ids; ch = true; }
    if (ch) store();
  }

  // ================================================================ 畫面上的東西（都疊在 #stage 上）
  function build() {
    var stage = document.getElementById('stage'), root;
    el = {}; root = el.root = mk('div', 'hidden'); root.id = 'story';
    stage.insertBefore(root, document.getElementById('menu'));
    // 筆畫的邊緣抖一下，看起來才像寫的（不支援的瀏覽器就只有字歪歪的）
    try {
      var NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg'), f = document.createElementNS(NS, 'filter'), a = document.createElementNS(NS, 'feTurbulence'), b = document.createElementNS(NS, 'feDisplacementMap');
      sv.setAttribute('width', '0'); sv.setAttribute('height', '0'); sv.setAttribute('aria-hidden', 'true'); sv.setAttribute('class', 'st-svg');
      f.setAttribute('id', 'st-ink'); f.setAttribute('x', '-5%'); f.setAttribute('y', '-20%'); f.setAttribute('width', '110%'); f.setAttribute('height', '140%');
      a.setAttribute('type', 'fractalNoise'); a.setAttribute('baseFrequency', '0.055'); a.setAttribute('numOctaves', '2'); a.setAttribute('seed', '7'); a.setAttribute('result', 'n');
      b.setAttribute('in', 'SourceGraphic'); b.setAttribute('in2', 'n'); b.setAttribute('scale', '2.6');
      f.appendChild(a); f.appendChild(b); sv.appendChild(f); root.appendChild(sv);
    } catch (e) { /* 沒有濾鏡也能玩 */ }

    el.tap = mk('div', 'hidden', root); el.tap.id = 'st-tap';                    // 不能動的時候：點畫面任何地方 = 往下
    var left = mk('div', '', root), slot = mk('div', '', left); left.id = 'st-left'; slot.id = 'st-slot';
    el.panel = mk('div', 'st-panel hidden', slot); el.panel.id = 'st-panel';
    el.shards = mk('div', 'hidden', slot); el.shards.id = 'st-shards';
    el.hide = mk('div', 'hidden', left); el.hide.id = 'st-hide'; mk('span', '', el.hide, '皮'); el.hidePx = mk('canvas', '', el.hide); el.hidePx.width = 88; el.hidePx.height = 14; el.hideTx = mk('b', '', el.hide);
    el.wax = mk('canvas', 'hidden', left); el.wax.id = 'st-wax'; el.wax.width = 18; el.wax.height = 46; el.wax.setAttribute('role', 'img'); el.wax.setAttribute('aria-label', '離天亮還有多久');
    el.bag = mk('button', 'hidden', left); el.bag.id = 'st-bag'; el.bag.type = 'button';
    el.task = mk('div', 'hidden', root); el.task.id = 'st-task';
    el.menu = mk('button', '', root, 'Ⅱ'); el.menu.id = 'st-menu'; el.menu.type = 'button'; el.menu.title = '設定';
    el.shot = mk('div', 'hidden', root); el.shot.id = 'st-shot'; el.shot.setAttribute('aria-hidden', 'true');      // 特寫（V0.23）：在黑幕底下、台詞和選項的下面
    var fr = mk('div', 'fr', el.shot); el.shotPx = mk('canvas', '', fr); el.shotPx.width = 480; el.shotPx.height = 270; el.shotTx = mk('div', 'tx', fr);
    el.black = mk('div', '', root); el.black.id = 'st-black';
    el.ttl = mk('div', 'ttl', el.black); el.sub = mk('div', 'sub', el.black);
    el.vista = mk('canvas', 'hidden', root); el.vista.id = 'st-vista'; el.vista.width = 480; el.vista.height = 270; el.vista.setAttribute('aria-hidden', 'true');
    el.sr = mk('div', 'sr', root); el.sr.setAttribute('aria-live', 'polite');       // 報讀器唸這裡：一次給整句，不跟著一個字一個字打
    el.line = mk('div', 'hidden', root); el.line.id = 'st-line'; el.line.setAttribute('aria-hidden', 'true');
    el.face = mk('canvas', '', el.line); el.face.width = el.face.height = 26;
    var tx = mk('div', 'tx', el.line);
    el.who = mk('b', '', tx); var p = mk('p', '', tx); el.said = mk('span', '', p); el.rest = mk('span', 'rest', p); el.more = mk('span', 'more', el.line);
    el.note = mk('div', 'hidden', root); el.note.id = 'st-note';                 // 「找到了什麼」「另一位玩家斷線了」
    el.learn = mk('div', 'hidden', root); el.learn.id = 'st-learn';              // 記住了一件事
    el.doc = mk('div', 'hidden', root); el.doc.id = 'st-doc';
    el.list = mk('div', 'hidden', root); el.list.id = 'st-list';
    el.keys = mk('div', 'hidden', root); el.keys.id = 'st-keys';
    el.pick = mk('div', 'hidden', root); el.pick.id = 'st-pick'; el.pick.setAttribute('role', 'group');
    el.card = mk('div', 'hidden', root); el.card.id = 'st-card';

    if (PA.Kanna) PA.Kanna.build({ black: el.black, vista: el.vista });
    var stop = function (f) { return function (e) { e.preventDefault(); e.stopPropagation(); if (PA.Audio) PA.Audio.init(); f(e); }; };
    el.tap.addEventListener('pointerdown', stop(function () { next(); }));
    el.line.addEventListener('pointerdown', stop(function () { nextLine(); }));
    el.doc.addEventListener('pointerdown', stop(function () { nextPage(); }));
    el.bag.addEventListener('click', stop(function () { board(true); }));
    el.menu.addEventListener('click', stop(function () { back(); }));
    el.list.addEventListener('pointerdown', stop(function (e) { if (e.target === el.list) openList(false); }));
  }
  function handle() { return on && !!el; }

  // ---------------------------------------------------------------- 手寫：一個字一格，各自歪一點、高低差一點
  // cut = 被劃掉的那幾個字
  function ink(node, text, k, cut) {
    var seed = hash(text), i, s = null, c0 = cut && cut.length < text.length ? text.indexOf(cut) : -1;
    node.textContent = ''; node.setAttribute('aria-label', text);
    for (i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === '\n') { mk('br', '', node); s = null; continue; }
      if (s && STICKY.indexOf(c) >= 0) { s.textContent += c; continue; }
      s = mk('i', c0 >= 0 && i >= c0 && i < c0 + cut.length ? 'ch cut' : 'ch', node, c); s.setAttribute('aria-hidden', 'true');
      s.style.transform = 'rotate(' + ((rnd(seed + i * 7) - 0.5) * 8 * k).toFixed(1) + 'deg) translateY(' + ((rnd(seed + i * 13 + 5) - 0.5) * 0.16 * k).toFixed(3) + 'em) scale(' + (1 + (rnd(seed + i * 5 + 9) - 0.5) * 0.12 * k).toFixed(3) + ')';
    }
  }

  // ================================================================ 角色面板：印刷的字、方正的格子
  function fillPanel(node, pn) {
    node.textContent = '';
    var top = mk('div', 'top', node); mk('b', '', top, pn[0] || '\u00a0'); mk('span', '', top, typeof pn[1] === 'string' ? pn[1] : '第 ' + pn[1] + ' 天');
    var hp = mk('div', 'hp', node); mk('span', '', hp, '生命'); var bar = mk('i', '', hp), fill = mk('u', '', bar), num = mk('b', '', hp);
    var a = null; if (pn[2] !== null) { a = mk('div', 'row', node); mk('span', '', a, '擊殺'); mk('b', '', a, pn[2]); }
    if (pn[3] !== null) { var b = mk('div', 'row', node); var own2 = Array.isArray(pn[3]); mk('span', '', b, own2 ? pn[3][0] : '食用人數'); mk('b', '', b, String(own2 ? pn[3][1] : pn[3])); }
    if (pn[5]) mk('b', '', mk('div', 'row state', node), pn[5]);
    return { fill: fill, num: num, kill: a };
  }
  function myHp() {
    var N = PA.Net, max = (N.me && N.me.mh) || (N.eq && N.eq.maxHp) || 100, hp = sy && sy.hz ? 0 : (N.mine ? Math.max(0, Math.ceil(N.mine[4])) : max);
    return [Math.min(hp, max), max];
  }
  function drawHp(o, h) { if (!o) return; o.fill.style.width = Math.round(h[0] / h[1] * 1000) / 10 + '%'; o.num.textContent = h[0] + '／' + h[1]; }
  var hpNode = null;
  function setPanel(pn) {
    var sig = pn ? JSON.stringify(pn) : '';
    if (sig === panelSig) return;
    var old = panel, broke = old && pn && old[4] !== pn[4];
    if (broke) shatter(old);
    if (old && pn && !broke && old[0] && pn[0] && old[0] !== pn[0]) { panelSig = sig; panel = pn; swap = nowT + FADE_OUT; el.panel.className = 'st-panel going'; return; }      // 舊的字淡掉，再換上新的（V0.28）
    swap = 0; panelSig = sig; panel = pn; hpSig = ''; kills = null; killN = 0;
    if (!pn) { show(el.panel, false); hpNode = null; return; }
    hpNode = fillPanel(el.panel, pn); drawHp(hpNode, myHp());
    el.panel.className = 'st-panel' + (broke ? ' born' : '');
  }
  var swap = 0, FADE_OUT = 2.1;
  function swapPanel() { if (!swap || nowT < swap || !panel) return; swap = 0; hpSig = ''; hpNode = fillPanel(el.panel, panel); drawHp(hpNode, myHp()); el.panel.className = 'st-panel coming'; }
  // 「擊殺」底下的名單：多一個名字就多一行，已經有的不動
  function setKills(kl) {
    if (!hpNode || !hpNode.kill) return;
    if (!kl) { if (kills) { el.panel.removeChild(kills); kills = null; } killN = 0; return; }
    if (!kills) { kills = mk('div', 'list'); el.panel.insertBefore(kills, hpNode.kill.nextSibling); killN = 0; }
    for (var one = kl.length - killN === 1; killN < kl.length; killN++) mk('b', one ? 'new' : '', kills, kl[killN]);
  }
  // 舊的面板裂開、一片一片掉下去（影格在 public/js/molt.js）：裂痕長出來的時候底下還是原本的面板，碎開之後整塊換成像素
  var smash = null;
  function shatter(pn) {
    var M = PA.Molt; if (!M) return;
    el.shards.textContent = ''; el.shards.className = '';
    var old = mk('div', 'st-panel', el.shards), h = myHp(); drawHp(fillPanel(old, pn), h); old.setAttribute('aria-hidden', 'true');
    var P = Math.max(1, Math.min((window.innerWidth || 480) / 480, (window.innerHeight || 270) / 270)), box = old.getBoundingClientRect ? old.getBoundingClientRect() : null, w = Math.max(40, Math.round((box && box.width || 150 * P / 2) / P)), hh = Math.max(20, Math.round((box && box.height || 64 * P / 2) / P));
    var OW = w + 70, OH = hh + 120, ox = 16, oy = 10, c = mk('canvas', 'px', el.shards); c.width = OW; c.height = OH;
    c.style.left = Math.round(-ox * P) + 'px'; c.style.top = Math.round(-oy * P) + 'px'; c.style.width = Math.round(OW * P) + 'px'; c.style.height = Math.round(OH * P) + 'px';
    var g = c.getContext('2d'), im = g.createImageData(OW, OH);
    smash = { t0: nowT, f: -1, old: old, g: g, im: im, px: new Uint32Array(im.data.buffer), w: w, h: hh, OW: OW, OH: OH, ox: ox, oy: oy, src: pixels(old, box, w, hh, P, h) };
  }
  // 一塊面板照遊戲的像素大小重畫一次：底、框、字（字只留有和沒有）
  function pixels(node, box, w, h, P, hp) {
    var c = document.createElement('canvas'), out = new Uint32Array(w * h), i, x, y; c.width = w; c.height = h;
    var g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    var words = box && node.querySelectorAll ? node.querySelectorAll('b, span') : NONE;
    for (i = 0; i < words.length; i++) { var q = words[i], r = q.getBoundingClientRect(), z = parseFloat(window.getComputedStyle(q).fontSize) / P; if (!(z > 0) || !q.textContent.trim()) continue; g.font = '700 ' + z.toFixed(1) + 'px ' + SANS; var tw = g.measureText(q.textContent).width; g.fillText(q.textContent, q.tagName === 'B' && r.width / P > tw + 1 ? (r.right - box.left) / P - tw : (r.left - box.left) / P, (r.top + r.height / 2 - box.top) / P); }
    var bar = box && node.querySelector ? node.querySelector('.hp u') : null; if (bar) { r = bar.getBoundingClientRect(); g.fillRect(Math.round((r.left - box.left) / P), Math.round((r.top - box.top) / P), Math.round(r.width / P), Math.max(2, Math.round(r.height / P))); }
    var d = g.getImageData(0, 0, w, h).data;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; var a = Math.min(x, y, w - 1 - x, h - 1 - y); out[i] = (a === 0 ? 0xff120c0a : (a === 2 ? 0xffa8948a : (d[i * 4] > 105 ? 0xfffbf6f3 : 0xff261b17))) >>> 0; }
    return out;
  }
  function drawSmash() {
    var q = smash; if (!q) return; var f = Math.floor((nowT - q.t0) * PA.Molt.FPS + 1e-4); if (f === q.f) return; q.f = f;
    if (f >= PA.Molt.CRACK && q.old) { el.shards.removeChild(q.old); q.old = null; }
    if (!PA.Molt.pane(q.src, q.w, q.h, f, q.px, q.OW, q.OH, q.ox, q.oy)) { smash = null; el.shards.textContent = ''; show(el.shards, false); return; }
    q.g.putImageData(q.im, 0, 0);
  }

  // ---------------------------------------------------------------- V0.23：那一層的樣子（sy.sk）：一條皮，裂開的地方是黑的、縫好的地方有線
  var hide = null;                                         // { v: [裂幾道, 縫幾道, 練過], t0, f }
  function setHide(k) { show(el.hide, !!k); if (!k) { hide = null; return; } if (!hide || hide.v.join() !== k.join()) { hide = { v: k, was: hide ? hide.v : k, t0: nowT, f: -1 }; el.hideTx.textContent = k[2] ? '練過表情' : ''; el.hide.setAttribute('aria-label', '裂了 ' + k[0] + ' 道，縫了 ' + k[1] + ' 道'); } }
  function drawHide() {
    var f = Math.min(6, Math.floor((nowT - hide.t0) * 14)); if (f === hide.f || f < 0) return; hide.f = f;
    var g = el.hidePx.getContext('2d'), raw = hide.v[0], sewn = hide.v[1], x, y, i, X, n, p = function (c, a, b, w, h) { g.fillStyle = c; g.fillRect(a, b, w, h); };
    p('#0c0a12', 0, 0, 88, 14); p('#d8ae8d', 1, 1, 86, 12); p('#ecc7a6', 1, 1, 86, 2); p('#a97d62', 1, 11, 86, 2); for (i = 0; i < 26; i++) p('#c79b7c', 2 + (i * 37) % 84, 3 + (i * 5) % 8, 2, 1);
    for (i = 0; i < Math.min(8, sewn); i++) { X = 6 + i * 10; for (y = 1; y < 13; y++) p('#8f6650', X + [0, 1, 1, 0, 0, 1][y % 6], y, 1, 1); for (y = 2; y < 12; y += 3) p('#241c24', X - 2, y, 6, 1); }      // 縫好的
    for (i = 0; i < raw; i++) {                              // 裂開的：從上面往下裂
      X = raw > 4 ? 9 + i * 16 : 12 + i * 20; n = i >= hide.was[0] ? f * 2 + 1 : 13; for (y = 1; y < Math.min(13, n); y++) { x = X + [0, 1, 2, 1, 0, -1, 0, 1, 2, 2, 1, 0, 0][y]; p('#f3d6bb', x - 1, y, 5, 1); p('#1c0f14', x, y, y > 3 && y < 10 ? 3 : 2, 1); }
    }
  }
  // ---------------------------------------------------------------- 這一段還有多久（sy.cd）：一根燒短的蠟燭
  var wax = null;                                          // { n 第幾次, all, left, sig }
  function setWax(c) { show(el.wax, !!c); if (!c) { wax = null; return; } if (!wax || wax.n !== c[2]) wax = { n: c[2], all: c[0], left: c[1], sig: '' }; }
  function drawWax(dt, now) {
    if (!sy.ps) wax.left = Math.max(0, wax.left - dt);
    var h = Math.round(26 * wax.left / wax.all), fl = Math.floor(now * 7) % 4, low = wax.left < 15, sig = h + '/' + fl; if (sig === wax.sig) return; wax.sig = sig;
    var g = el.wax.getContext('2d'), p = function (c, a, b, w, q) { g.fillStyle = c; g.fillRect(a, b, w, q); }, y = 42 - h; g.clearRect(0, 0, 18, 46);
    p('#14161f', 1, 41, 16, 5); p('#7a5a24', 2, 42, 14, 3); p('#e0b95e', 2, 42, 14, 1); p('#14161f', 4, y - 1, 10, h + 1); p('#e6dcc0', 5, y, 8, h); p('#b9ab88', 11, y, 2, h); p('#fbf4dd', 5, y, 8, 1); if (h > 6) { p('#fbf4dd', 6, y, 1, Math.min(h, 7 + (fl & 1))); }
    p('#14161f', 8, y - 3, 2, 3); if (wax.left > 0) { var w = [0, 1, 0, -1][fl], t = low ? 5 : 8; p('#c9562a', 7, y - 3 - t + 3, 4, t - 1); p('#ffb648', 7 + (w > 0 ? 1 : 0), y - 3 - t + 1, 3, t - 1); p('#fff3c4', 8, y - 7, 2, 4); p('#ffb648', 8 + w, y - 4 - t, 1, 2); }
  }

  // ================================================================ 任務：別在右上角的一張紙條
  function hintOf(c) {
    if (c === '{alt}') return touch() ? '點右邊的「舉盾」' : '按住滑鼠右鍵';
    if (c === '{fire}') return touch() ? '按右下的大圓' : '';
    if (c === '{q}') return touch() ? '點大圓旁邊的長戟，擲出去' : '按 Q 把長戟擲出去';
    if (c === '{c}') return touch() ? '點「舉盾」下面的盾牌，往前衝' : '按 C 舉著盾往前衝';
    return c;
  }
  function setTask(tk) {
    var sig = tk ? JSON.stringify(tk) + touch() : '', i;
    if (sig === taskSig) return;
    var had = !!taskSig; taskSig = sig;
    if (!tk) { show(el.task, false); return; }
    el.task.textContent = '';
    for (i = 0; i < tk.length; i++) {
      var r = mk('div', 'it' + (tk[i][1] ? ' done' : ''), el.task), t = mk('span', 'tx', r);
      ink(t, touch() && tk[i][0] === '左鍵攻擊' ? '攻擊' : tk[i][0], 1);
      if (tk[i][2]) ink(mk('span', 'sm', r), hintOf(tk[i][2]), 0.7);
    }
    show(el.task, true);
    if (!had) { cls(el.task, 'in', false); void el.task.offsetWidth; cls(el.task, 'in', true); play('paper', undefined, undefined, 0, 0.5); }
  }

  // ================================================================ 台詞
  function setLine(L) {
    if (!L) { if (line) { line = null; show(el.line, false); } return; }
    if (line && line.seq === L[0]) return;
    var c = CH.at(L[2]);
    line = { seq: L[0], text: L[4], k: 0, sent: false, narr: L[5] === 1 || L[5] === 2, stay: L[5] === 2, pitch: 0.75 + rnd(hash(L[1] || '')) * 0.6 };
    var bare = L[5] === 3, said = L[5] && !bare;
    el.line.className = bare ? 'void' : said ? 'narr' : '';
    el.who.textContent = said ? '' : L[1];
    if (!L[5]) face(el.face, c);
    el.said.textContent = ''; el.rest.textContent = L[4]; el.sr.textContent = (said ? '' : L[1] + '：') + L[4];
    el.more.textContent = L[5] === 2 ? '' : (touch() ? '▼' : '空白鍵 ▼');
  }
  // 說話的人：俯視的小圖，臉朝下
  function face(cv, c) {
    var g = cv.getContext('2d'), n = cv.width; g.clearRect(0, 0, n, n); g.imageSmoothingEnabled = false;
    if (c.look.cast && PA.Garrison) { var G2 = artOf(c.look), sh = G2.sheet(c.look), f = sh.at(2, G2.ANIM.idle.at); g.drawImage(sh.img, f.x + sh.half - (n >> 1), f.y + sh.half + 1 - (n >> 1), n, n, 0, 0, n, n); }
    else PA.Sprites.drawChar(cv, c.id, 0, 0, 2);
  }
  function typed() { return !line || line.k >= line.text.length; }
  function finish() { line.k = line.text.length; el.said.textContent = line.text; el.rest.textContent = ''; cls(el.line, 'full', true); }
  function nextLine() {
    if (!line) return;
    if (!typed()) { finish(); return; }
    if (!line.sent && !line.stay) { line.sent = true; PA.Net.sendStory(['next', line.seq]); cls(el.line, 'sent', true); }
  }
  function type(dt) {
    if (!line || typed()) return;
    var was = Math.floor(line.k), c = line.text.charAt(was), n;
    line.k = Math.min(line.text.length, line.k + dt * (STICKY.indexOf(c) >= 0 ? 9 : 26)); n = Math.floor(line.k);
    if (n === was) return;
    el.said.textContent = line.text.slice(0, n); el.rest.textContent = line.text.slice(n);
    if (!line.narr && (n & 1) && STICKY.indexOf(line.text.charAt(n - 1)) < 0) play('talk', undefined, undefined, line.pitch, 0.5);
    if (typed()) cls(el.line, 'full', true);
  }

  // ================================================================ 選一個：點按鈕，或按 1、2（很多個的時候排成一張名單，只能用點的）。灰的也點得到（點了怎樣由演出決定）；沒有時限，F 不會幫忙選
  function setPick(op) {
    if (!op) { if (pick) { pick = null; show(el.pick, false); } return; }
    if (pick && pick.n === op[0]) return;
    var i, same = !!pick && pick.btns.length === op[2].length && op[2].every(function (o, j) { return pick.btns[j].t === o[0]; }), again = !same || pick.q !== op[1];
    if (!same) {
      el.pick.textContent = ''; pick = { btns: [], ask: mk('p', '', el.pick) };
      var row = mk('div', 'row', el.pick);
      op[2].forEach(function (o, j) {
        var b = mk('button', '', row); b.type = 'button'; if (!touch() && op[3] !== 'list') mk('i', '', b, String(j + 1)); mk('span', '', b, o[0]);
        b.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); if (PA.Audio) PA.Audio.init(); choose(j); });
        pick.btns.push({ t: o[0], node: b, grey: false });
      });
    }
    pick.list = op[3] === 'list'; ['list', 'talk', 'lot'].forEach(function (c) { cls(el.pick, c, op[3] === c); });      // talk 一行一句、lot 一支一支直的（V0.70）
    pick.n = op[0]; pick.q = op[1]; pick.sentT = -9; if (again) pick.t0 = nowT;
    pick.ask.textContent = op[1]; show(pick.ask, !!op[1]);
    for (i = 0; i < op[2].length; i++) { var b = pick.btns[i]; b.grey = !!op[2][i][1]; cls(b.node, 'grey', b.grey); cls(b.node, 'on', false); b.node.setAttribute('aria-disabled', b.grey ? 'true' : 'false'); }
    show(el.pick, true);
    if (again) { el.sr.textContent = op[1] || op[2].map(function (o) { return o[0]; }).join('／'); cls(el.pick, 'in', false); void el.pick.offsetWidth; cls(el.pick, 'in', true); }
  }
  function choose(i) {
    var b = pick && pick.btns[i];
    if (!b || nowT - pick.t0 < 0.4 || nowT - pick.sentT < 1) return;      // 剛出現的那一下不算（可能本來是要點別的）；送出去了就等一下
    if (!b.grey) { pick.sentT = nowT; cls(b.node, 'on', true); }
    PA.Net.sendStory(['pick', pick.n, i]);
  }
  function number(i) { if (pick && !pick.list && !listOpen() && !doc) choose(i); }

  // ================================================================ 文件：每一種紙長得不一樣，字都是手寫的
  function openDoc(d, mine) { doc = d; own = !!mine; page = 0; drawDoc(); show(el.doc, true); play('paper', undefined, undefined, 1); }
  function closeDoc() { doc = null; own = false; show(el.doc, false); }
  // 潦草的本子：有幾個字寫壞了、整團塗掉
  function blots(node, text) {
    var seed = hash(text), kids = node.childNodes, n = 1 + Math.floor(rnd(seed) * 2.4);
    for (var i = 0; i < n; i++) { var b = document.createElement('i'), at = kids[Math.floor(rnd(seed + i * 31 + 3) * (kids.length - 2)) + 1]; b.className = 'blot'; b.setAttribute('aria-hidden', 'true'); b.style.width = (1 + rnd(seed + i * 17) * 1.4).toFixed(2) + 'em'; node.insertBefore(b, at || null); }
  }
  function drawDoc() {
    var pg = doc[3][page], n = doc[3].length, st = typeof pg === 'string' ? doc[2] : pg[0], tx = typeof pg === 'string' ? pg : pg[1];
    el.doc.textContent = '';
    var p = mk('div', 'pp ' + st, el.doc), b;
    if (typeof pg !== 'string' && pg[2]) { mk('div', 'print', p, tx); tx = pg[2]; }      // 上面是印的，下面是有人用手寫的
    if (typeof pg !== 'string' && pg[5]) ink(mk('div', 'date', p), pg[5], 0.12);
    b = mk('div', 'w', p);
    if (st === 'meds') { var r = pg[3].split('-'); for (var d = +r[0]; d <= +r[1]; d++) { var row = mk('div', 'row' + (d === 1 ? ' first' : ''), b); mk('span', 'no', row, String(d)); ink(mk('span', '', row), tx, d === 1 ? 1.6 : 0.12); } }      // 一天一格
    else if (st === 'habit') tx.split('\n').forEach(function (l) { var cut2 = l.indexOf('：'), r3 = mk('div', 'hb', b); ink(mk('b', '', r3), l.slice(0, cut2), 1.2); ink(mk('span', '', r3), l.slice(cut2 + 1), 1.2); });      // 記下來的事：一行一件
    else ink(b, tx, typeof pg !== 'string' && pg[6] ? pg[6] : st === 'carving' ? 0.8 : (st === 'report' ? 0.12 : (st === 'journal' ? 1.5 : 1)), typeof pg === 'string' ? '' : pg[4]);
    if (st === 'journal') blots(b, tx);
    if (typeof pg !== 'string' && pg[3] && st !== 'meds') mk('div', 'corner', p, pg[3]);
    if (st === 'back') { var prev = doc[3][page - 1]; if (Array.isArray(prev)) prev = prev[1]; if (typeof prev === 'string') { var gh = mk('div', 'ghost', p, prev); gh.setAttribute('aria-hidden', 'true'); } }      // 紙背透過來的字
    var c = mk('div', 'cap', el.doc); mk('b', '', c, doc[1]);
    if (n > 1) mk('span', '', c, (page + 1) + '／' + n);
    mk('em', '', c, (touch() ? '點一下' : '空白鍵') + '　' + (page < n - 1 ? '翻頁' : (doc[2] === 'carving' ? '走開' : '放下')));
  }
  function nextPage() {
    if (!doc) return;
    if (page < doc[3].length - 1) { page++; drawDoc(); play('paper', undefined, undefined, 1); return; }
    if (own) { closeDoc(); return; }
    if (!doc.sent) { doc.sent = true; PA.Net.sendStory(['close']); }
  }
  function setDoc(d) {
    if (own && !d && sy.bg && sy.bg[0] >= 1) closeDoc();      // 換場了：自己翻出來看的那一份收起來
    if (d) { if (own || !doc || doc[0] !== d[0] || (doc !== d && JSON.stringify(doc[3]) !== JSON.stringify(d[3]))) openDoc(d, false); } else if (doc && !own) closeDoc();
  }
  // 找到的文件：Tab（觸控點左邊的小紙疊）翻出來再看
  function setBag(dl) {
    var sig = JSON.stringify(dl) + touch();
    if (sig === bagSig) return;
    bagSig = sig; show(el.bag, dl.length > 0); if (!dl.length) openList(false);
    el.bag.textContent = '文件 ' + dl.length + (touch() ? '' : '　Tab');
  }
  function openList(yes) {
    el.list.textContent = ''; show(el.list, yes);
    if (!yes) return;
    var b = mk('div', 'box', el.list); mk('h3', '', b, '找到的文件');
    (sy.dl || NONE).forEach(function (d) { var n = mk('button', '', b, d[1]); n.type = 'button'; n.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); openList(false); openDoc(d, true); }); });
  }
  function listOpen() { return !el.list.classList.contains('hidden'); }

  // ================================================================ 黑幕、標題、結尾、等人
  function setBlack(b) {
    var look = b[4] || 0, sig = [b[0], b[2] || '', b[3] || '', look].join('|'), sec = first ? 0 : b[1], was = darkTo, white = look === 1, st = el.black.style;
    if (sig === blackSig && !first) return;
    blackSig = sig; darkTo = b[0]; darkV = b[1] > 0 ? 1 / b[1] : 1e6;
    if (b[0] > 0) {
      el.ttl.textContent = b[2] || ''; el.sub.textContent = b[3] || ''; cls(el.black, 'st-named', !!b[2]); cls(el.black, 'said', look === 2);
      if (!was && white !== el.black.classList.contains('white')) { st.transition = 'none'; cls(el.black, 'white', white); void el.black.offsetWidth; }      // 從看得到畫面的時候蓋上去：先換好顏色
    }
    st.transition = sec > 0 ? 'opacity ' + sec + 's linear, background-color ' + sec + 's linear' : 'none';
    if (b[0] > 0) cls(el.black, 'white', white);
    st.opacity = String(b[0]);
  }
  function setCard(s) {
    var k = s.nd ? s.nd[0] : (s.wt ? 'wait' : ''), sig = k ? k + JSON.stringify(s.nd || s.wt) : '';
    if (sig === cardSig) return;
    cardSig = sig; el.card.textContent = ''; show(el.card, !!k);
    if (!k) return;
    var b = mk('div', 'box ' + k, el.card), btn = function (t, f, ghost) { var n = mk('button', ghost ? 'ghost' : '', b, t); n.type = 'button'; n.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); f(); }); return n; };
    if (k === 'wait') {
      mk('h3', '', b, '等另一位玩家'); mk('p', '', b, s.wt[0] ? '暗號「' + s.wt[0] + '」。請對方選一樣的劇本、選兩個人、填一樣的暗號。' : '沒有填暗號：會和下一位也選兩個人的玩家一起。');
      btn('不等了，一個人開始', function () { PA.Net.sendStory(['alone']); }); btn('回到大廳', leaveNow, true);
    } else {
      var told2 = k === 'done';
      mk('h3', '', b, told2 ? s.nd[1] : (k === 'left' ? '另一位玩家離開了' : '演到一半出了問題')); if (!told2 || s.nd[2]) mk('p', '', b, told2 ? s.nd[2] : '先回到大廳吧，可以從剛才那一場接著玩。');
      btn('回到大廳', leaveNow);
    }
  }
  function leaveNow() { PA.HUD.leave(); }

  var noteT = 0;
  function note(text, sec) { el.note.textContent = text; show(el.note, true); noteT = sec === 0 ? 0 : nowT + (sec || 3.4); }
  // 一直留著的那一行：有人斷線、演出要他等一下；沒有就收起來
  function standing() { var t = sy.ps ? '另一位玩家斷線了，等他回來…' : sy.nt; if (t) note(t, 0); else if (noteT === 0) show(el.note, false); }

  // 記住了一件事：一張小紙條，過一下就收起來
  var learnT = 0;
  function learn(t, x) { el.learn.textContent = ''; mk('em', '', el.learn, '記住了'); ink(mk('b', '', el.learn), t, 1); ink(mk('p', '', el.learn), x, 1); show(el.learn, true); cls(el.learn, 'in', false); void el.learn.offsetWidth; cls(el.learn, 'in', true); learnT = nowT + 5.2; el.sr.textContent = '記住了：' + t + '。' + x; }

  // ---------------------------------------------------------------- 特寫（sy.cu）：什麼時候是哪一格由 PA.Closeup.at 決定；交給背景執行緒算（沒有就在這裡算），還沒好就先留著上一格
  var snap2 = null, thread = null, frames = {}, order2 = [], asked2 = {}, KEEP = 26;
  function setShot(c) {
    if (!c || !PA.Closeup) { if (snap2) { snap2 = null; show(el.shot, false); el.shotTx.textContent = ''; } return; }
    var n = c[c.length - 1]; if (snap2 && snap2.n === n) return;
    snap2 = { n: n, cu: c, t0: nowT, shown: '', ink: null }; el.shot.setAttribute('data-k', c[0]); captions(c);
  }
  // 疊在圖上的手寫字：正在寫的那一行、書上每一格底下的字
  function captions(c) {
    var X = DATA.SHOT, i, t = c[2]; el.shotTx.textContent = '';
    if (c[0] === X.WRITE) { var k = [4.2, 3.2, 2.4, 2.2, 1.6, 1.3][c[1]] || 2, seed = hash(t + c[1]); snap2.ink = []; for (i = 0; i < t.length; i++) { var s = mk('i', 'off', el.shotTx, t.charAt(i)); s.style.left = ((84 + (i % 11) * 30 + 15) / 4.8).toFixed(2) + '%'; s.style.top = ((100 + Math.floor(i / 11) * 46 - 4) / 2.7).toFixed(2) + '%'; s.style.transform = 'translate(-50%, -50%) rotate(' + ((rnd(seed + i * 7) - 0.5) * 9 * k).toFixed(1) + 'deg) scale(' + (1 + (rnd(seed + i * 5) - 0.5) * 0.2 * k).toFixed(2) + ')'; snap2.ink.push(s); } }
    else if (c[0] === X.SLIP && !c[1]) { snap2.ink = []; for (i = 0; i < t.length; i++) { var q2 = PA.Closeup.spot(c, i), s2 = mk('i', 'off', el.shotTx, t.charAt(i)), sd = hash(t); s2.style.left = (q2[0] / 4.8).toFixed(2) + '%'; s2.style.top = ((q2[1] - 6) / 2.7).toFixed(2) + '%'; s2.style.transform = 'translate(-50%, -50%) rotate(' + ((rnd(sd + i * 7) - 0.5) * 13).toFixed(1) + 'deg) scale(' + (0.9 + (rnd(sd + i * 5) - 0.5) * 0.24).toFixed(2) + ')'; snap2.ink.push(s2); } }      // 字條（V0.24）
    else if (c[0] === X.PAGE && typeof t === 'string') { var rows = []; (t.match(/[^。]*。/g) || [t]).forEach(function (l) { for (var q = 0; q < l.length; q += 7) rows.push(l.slice(q, q + 7)); }); rows.forEach(function (l, j) { var b2 = mk('b', 'line', el.shotTx); ink(b2, l, 0.6); b2.style.left = (264 / 4.8).toFixed(2) + '%'; b2.style.top = ((66 + j * 31) / 2.7).toFixed(2) + '%'; }); }      // 那一頁上寫的：右邊，一行七個字
    else if (c[0] === X.LEDGER) {                            // 自己翻頁的本子（V0.28）：翻過去的時候舊的字一欄一欄不見、新的一欄一欄露出來
      snap2.leaf = []; [[c[3], c[1] - 1, 0], [c[2], c[1], 1]].forEach(function (q) { if (!q[0]) return; var k2 = [3.4, 2.5, 1.7, 1, 0.35][q[1]] || 0.35, sd2 = hash(q[0] + q[1]), row = 0; (q[0].match(/[^。]*。/g) || [q[0]]).forEach(function (l) { for (var j = 0; j < l.length; j++) { if (j && j % 7 === 0) row++; var z = mk('i', q[2] ? 'off' : '', el.shotTx, l.charAt(j)), X2 = 276 + (j % 7) * 24, n2 = row * 9 + j; z.style.left = (X2 / 4.8).toFixed(2) + '%'; z.style.top = ((74 + row * 36 + (rnd(sd2 + n2 * 3) - 0.5) * 4.4 * k2) / 2.7).toFixed(2) + '%'; z.style.fontSize = '88%'; z.style.transform = 'translate(-50%, -50%) rotate(' + ((rnd(sd2 + n2 * 7) - 0.5) * 9 * k2).toFixed(1) + 'deg) scale(' + (1 + (rnd(sd2 + n2 * 5) - 0.5) * 0.2 * k2).toFixed(2) + ')'; snap2.leaf.push([z, X2, q[2]]); } row++; }); });
    }
    else if (c[0] === X.BOOK) for (i = 0; i < c[1].length; i++) { var b = mk('b', '', el.shotTx); ink(b, c[1][i], 0.25); b.style.left = ((98 + (i % 3) * 142) / 4.8).toFixed(2) + '%'; b.style.top = ((60 + Math.floor(i / 3) * 112 + 53) / 2.7).toFixed(2) + '%'; }
  }
  function got2(id, px) { delete asked2[id]; if (!frames[id]) { frames[id] = px; order2.push(id); if (order2.length > KEEP) delete frames[order2.shift()]; } }
  function want(cu, f, sk) {
    var id = JSON.stringify([cu.slice(0, -1), f, sk]); if (frames[id] || asked2[id]) return id;
    if (thread === null) { try { thread = new window.Worker(PA.asset ? PA.asset('js/closeup.js') : 'js/closeup.js'); thread.onmessage = function (m) { got2(m.data.id, m.data.px); }; thread.onerror = function () { thread = false; asked2 = {}; }; } catch (e) { thread = false; } }
    if (thread) { var n = 0; for (var q in asked2) n++; if (n < 2) { asked2[id] = nowT; thread.postMessage({ id: id, cu: cu, f: f, sk: sk }); } }
    else { var px = new Uint32Array(480 * 270); PA.Closeup.draw(cu, f, sk, px); got2(id, px); }
    return id;
  }
  function closeup(now) {
    var C = PA.Closeup, o = C.at(snap2.cu, now - snap2.t0), sk = sy.sk ? [sy.sk[0], sy.sk[1]] : [0, 0], id = want(snap2.cu, o.f, sk), n;
    if (thread) { want(snap2.cu, C.at(snap2.cu, now - snap2.t0 + 1.02 / C.FPS).f, sk); for (var q in asked2) if (now - asked2[q] > 4) { thread = false; asked2 = {}; break; } }      // 太久沒回來：改在這裡算
    if (!frames[id]) { var pre = JSON.stringify(snap2.cu.slice(0, -1)), best = -1; for (n = 0; n < order2.length; n++) if (order2[n].indexOf('[' + pre + ',') === 0) { var bf = parseInt(order2[n].slice(pre.length + 2), 10); if (bf > best && bf <= o.f) { best = bf; id = order2[n]; } } if (o.f >= (snap2.f || 0) && best < (snap2.f || 0)) id = ''; }      // 裝置慢、剛好那一格還沒算好：先用同一個特寫裡最近的一格（V0.24）
    if (frames[id] && snap2.shown !== id) { var c = el.shotPx; if (!c.g) { c.g = c.getContext('2d'); c.im = c.g.createImageData(480, 270); c.px = new Uint32Array(c.im.data.buffer); } c.px.set(frames[id]); c.g.putImageData(c.im, 0, 0); snap2.shown = id; snap2.f = o.f < (snap2.f || 0) ? 0 : parseInt(id.slice(JSON.stringify(snap2.cu.slice(0, -1)).length + 2), 10); show(el.shot, true); }
    if (snap2.leaf) { var eg = C.edge(o.f), all = !snap2.cu[3]; snap2.leaf.forEach(function (z) { z[0].className = (z[2] ? (all || z[1] > eg + 26) : z[1] < eg - 8) ? '' : 'off'; }); }
    if (snap2.ink) { n = Math.floor(C.pen(snap2.cu, o.f) * snap2.ink.length + 1e-3); for (var i = 0; i < n; i++) if (snap2.ink[i].className) snap2.ink[i].className = ''; }
  }

  // ---------------------------------------------------------------- 收尾的整片畫面（sy.vs）：什麼時候是哪個鏡頭由 PA.Vista.at 決定，這裡只管照著畫、放聲音
  var JIG = 1.41;      // 一小節幾秒（和 public/js/audio.js 的 jig 一樣）
  function setPicture(kind) {
    if (!kind) { if (pic) { pic = null; show(el.vista, false); } return; }
    if (!pic || pic.kind !== kind) pic = { kind: kind, t0: nowT, shot: '', n: -1, cue: 0, bar: 0 };
    cls(el.vista, 'whole', kind > 2);
  }
  function picture(now) {
    var t = now - pic.t0, V = PA.Vista, o = V.at(pic.kind, t), n = Math.floor(o.since * V.fps(pic.kind) + 1e-4), cut = o.shot !== pic.shot;
    if (o.shot !== 'dark' && (cut || n !== pic.n)) {
      var c = el.vista; if (!c.px) { c.g = c.getContext('2d'); c.im = c.g.createImageData(V.W, V.H); c.px = new Uint32Array(c.im.data.buffer); }
      pic.n = n; V.draw(pic.kind, t, c.px); c.g.putImageData(c.im, 0, 0);
    }
    var Q = V.CUES[pic.kind]; if (Q && !hush) {
      for (; pic.cue < Q.length && t >= Q[pic.cue][0]; pic.cue++) if (t - Q[pic.cue][0] < 0.5) play(Q[pic.cue][1], undefined, undefined, undefined, Q[pic.cue][2]);
      if (t + 0.12 >= pic.bar * JIG && t < V.LENGTH[pic.kind] - 2.4) { if (t < pic.bar * JIG + 0.4) play('jig', undefined, undefined, pic.bar, 0.8 * (o.shot === 'photo' ? Math.max(0.15, 1 - o.since / 3) : 1)); pic.bar++; }      // 一小節一小節放
    }
    if (!cut) return;
    pic.shot = o.shot; show(el.vista, o.shot !== 'dark'); if (o.shot === 'near') play('breath');
  }
  // 最後一場：趁著畫面是黑的，把等一下會直接切過去的地圖、收尾的圖先一點一點畫好
  function prepare() {
    if (!last) return;
    if (ready < 2 && dark > 0.98 && St()) { St().layer(PA.MAP, ready ? 1 : 6); ready++; } else if (PA.Vista) PA.Vista.warm(3);
  }
  // 結尾過場的設定：改了就告訴伺服器（斷線的時候改的，連回來再送）
  function tell() { var v = PA.Settings.data.ending; if (sy && v !== told) { told = v; PA.Net.sendStory(['ending', v]); } }

  // ================================================================ 收到新的一份
  function sync(s) {
    if (!on) return;
    if (!el) build();
    sy = s;
    poses = {}; called = {};
    (s.hd || NONE).forEach(function (q) { poses[q[0]] = q[1]; });
    (s.nm || NONE).forEach(function (q) { called[q[0]] = q[1]; });
    items = {}; light = {}; (s.it || NONE).forEach(function (q) { items[q[0]] = q[1]; }); (s.nf || NONE).forEach(function (n) { light[n] = 1; });
    var F = St();
    if (s.lt === 'hearth' && lit !== 'hearth' && PA.FX) PA.FX.reset();      // 這一刻地上什麼都沒有
    if (F) { F.setStage(s.sg); F.setFaces(s.fc); F.setOut(s.lo); F.setFeet(s.ft); if (s.lt !== lit) { F.setLight(s.lt, first || s.sg !== stageNow || (dark > 0.98 && darkTo === 1) ? 0 : 2.6); lit = s.lt; } stageNow = s.sg; }      // 連地圖的階段一起換：直接切過去
    setBlack(s.bg || [0, 0, '', '']);
    setPanel(s.pn || null); setKills(s.kl); setTask(s.tk || null); setLine(s.ln || null); setPick(s.op); setDoc(s.dc || null); setBag(s.dl || NONE); setCard(s); setPicture(s.vs); setHide(s.sk); setWax(s.cd); setShot(s.cu);
    if (Kz()) { Kz().sync(s.kz, s); cls(document.body, 'kz-play', !!s.kz); }
    mute = {}; (s.qt || NONE).forEach(function (n) { mute[n] = 1; });
    if (!s.wk) work = null; else if (!work || work.key !== s.wk[1]) work = { key: s.wk[1], t0: nowT, sec: s.wk[0] };
    var ck = s.cm ? s.cm.join() : ''; if (ck !== camKey) { if (!ck) relT = nowT; if (dark > 0.98) snapN = 3; camKey = ck; }
    if (!!s.hu !== hush) { hush = !!s.hu; if (PA.Audio && PA.Audio.hush) PA.Audio.hush(hush); }
    standing();
    var b = document.body;
    cls(b, 'story-lock', still()); cls(b, 'story-fire', (s.al || 0) & IN.FIRE); cls(b, 'story-alt', (s.al || 0) & IN.ALT); cls(b, 'story-q', (s.al || 0) & IN.SKILL); cls(b, 'story-c', (s.al || 0) & IN.SKILL3); cls(b, 'story-arms', s.ar);
    setKeys(s);
    show(el.tap, still() && !s.nd && !s.wt);
    if (first) { snapN = 3; first = false; }
    var S = DATA.get(PA.Net.story ? PA.Net.story.script : DATA.ORDER[0]), last = !!S && S.finale === s.sc;
    remember(s); tell();
  }
  function still() { return !!sy && !!(sy.lk || sy.wk || sy.dc || sy.nd || sy.wt); }
  function frozen() { return !sy || still() || own || (el && listOpen()); }
  function gate(bits) { var K = Kz(); if (K) bits = K.gate(frozen() ? 0 : bits | K.pad()); return frozen() ? 0 : bits & ((sy.bk === undefined ? MOVE : sy.bk) | (sy.mv ? 0 : IN.SPRINT) | (sy.al || 0)); }
  function steered() { return frozen() || sy.bk !== undefined; }      // 只能往後退的時候，面向哪裡由伺服器決定（V0.28）
  function speed() { return sy && sy.mv ? sy.mv : 1; }

  function event(e) {
    var k = e[2];
    if (!on || !el) return;
    if (k === 'kz') { if (Kz()) Kz().event(e); return; }
    if (k === 'sfx' && String(e[3]).indexOf('kz:') === 0) { PA.KannaSound.play(e[3], e[4] === null ? undefined : e[4], e[5] === null ? undefined : e[5]); return; }
    if (k === 'sfx') play(e[3], e[4] === null ? undefined : e[4], e[5] === null ? undefined : e[5]);
    else if (k === 'bub' || k === 'glyph') { bubs = bubs.filter(function (b) { return b.id !== e[3]; }); bubs.push({ id: e[3], text: k === 'bub' ? e[4] : null, g: k === 'glyph' ? e[4] : null, t0: nowT, t1: nowT + (e[5] || 2.6), seed: (Math.random() * 1e6) | 0 }); }
    else if (k === 'shake') { if (PA.FX) PA.FX.shake(e[3] || 3, 0.25); }
    else if (k === 'got') note('找到：' + e[4] + (touch() ? '' : '（按 Tab 可以再看）'));
    else if (k === 'card') learn(e[3], e[4]);
    else if (k === 'puff' && St()) St().puff(e[3], e[4]);
    else if (k === 'flare' && St()) St().flare(e[3], e[4]);
    else if (k === 'splinter' && St()) St().splinter(e[3], e[4], e[5]);
    else if (k === 'trail' && St()) St().trail(e[3], e[4], e[5]);
    else if (k === 'act') acts[e[3]] = { kind: e[4], t0: nowT, sec: e[5] || 0.4, cut: 0 };
    else if (k === 'fall') falls.push({ c: e[3], x: e[4], y: e[5], a: e[6], t0: nowT });
    else if (k === 'grow') { var q = entOf(e[3]); if (q && PA.FX) { PA.FX.hungerUp(q.x, q.y, e[4]); play('growl', q.x, q.y, e[4], 0.8); } }
  }

  // ================================================================ 技能鍵：左下角兩顆鍵帽，寫名字、還要多久（觸控的按鈕上本來就有）
  var KEYS = [['Q', IN.SKILL, 0], ['E', IN.SKILL2, 1], ['C', IN.SKILL3, 2]], keySig = '', caps = [];
  function setKeys(s) {
    var on2 = s.ar && !still() && !touch() ? KEYS.filter(function (q) { return (s.al || 0) & q[1]; }) : NONE, sk = on2.length ? PA.Net.skillsNow() : NONE;
    var sig = on2.map(function (q) { var d = sk[q[2]]; return d ? q[0] + d.name : ''; }).join('|');
    if (sig === keySig) return;
    keySig = sig; caps = []; el.keys.textContent = '';
    on2.forEach(function (q) {
      var d = sk[q[2]]; if (!d) return;
      var r = mk('div', 'k', el.keys), c = mk('b', '', r, q[0]), f = mk('i', '', c);
      caps.push({ i: q[2], fill: f, num: mk('em', '', r), node: r, cd: d.cooldown || 0, sig: '' }); mk('span', '', r, d.name);
    });
    show(el.keys, caps.length > 0);
  }
  function drawKeys() {
    if (!caps.length) return;
    var cds = PA.Net.cdsNow(), i, o, t, pct, sig;
    for (i = 0; i < caps.length; i++) { o = caps[i]; t = Math.max(0, cds[o.i] || 0); pct = o.cd ? Math.ceil(Math.min(1, t / o.cd) * 20) * 5 : 0; sig = pct + '/' + Math.ceil(t); if (sig === o.sig) continue; o.sig = sig; o.fill.style.height = pct + '%'; o.num.textContent = t > 0.05 ? String(Math.ceil(t)) : ''; cls(o.node, 'wait', t > 0.05); }
  }

  // ================================================================ F、Esc、Tab
  // 現在按 F 會碰到哪一個：在範圍內的裡面先挑優先的、再挑最近的（和 server/story.js 的 use 同一套規則）
  function near() {
    var pr = sy && sy.pr, best = null, bd = 1e9, i;
    if (!pr || !ME || frozen()) return null;
    for (i = 0; i < pr.length; i++) {
      var q = pr[i], x = q[1], y = q[2], e = null;
      if (y === null) { e = entOf(q[1]); if (!e || !e.alive || St().covered(e.x, e.y)) continue; x = e.x; y = e.y; }
      var d = Math.hypot(x - ME.x, y - ME.y);
      if (d > q[3] || (best && (q[5] < best.pri || (q[5] === best.pri && d >= bd)))) continue;
      bd = d; best = { id: q[0], x: x, y: y, text: q[4], pri: q[5], who: e };
    }
    return best;
  }
  function use() {
    if (!handle() || !sy) return;
    if (listOpen() || doc || sy.nd || sy.wt || sy.wk) return;
    PA.Net.use();
  }
  // 空白鍵、Enter、點畫面：手上有文件就翻頁，沒有就讓台詞往下
  function next() {
    if (!handle() || !sy) return;
    if (Kz() && Kz().film) { Kz().skip(); return; }
    if (listOpen()) { openList(false); return; }
    if (doc) { nextPage(); return; }
    if (sy.nd || sy.wt || sy.wk) return;
    if (line) nextLine();
  }
  // 滑鼠左鍵點在場上：要用左鍵出手的時候不算
  function click() { if (sy && !((sy.al || 0) & IN.FIRE)) next(); }
  // Esc：先關掉自己翻出來的東西，沒有就開設定
  function back() {
    if (handle() && listOpen()) openList(false); else if (own) closeDoc(); else PA.HUD.toggleSettings();
  }
  function board(down) {
    if (!down || !handle() || !sy) return;
    if (own) closeDoc(); else if (listOpen()) openList(false); else if (!doc && !still() && sy.dl && sy.dl.length) openList(true);
  }

  // ================================================================ 進場、離場
  function enter() {
    if (!el) build();
    on = true; sy = null; first = true; EN = NONE; ME = null; worn = molt = smash = null; el.shards.textContent = '';
    poses = {}; called = {}; items = {}; light = {}; acts = {}; falls = []; caps = []; panel = null; panelSig = taskSig = bagSig = cardSig = hpSig = keySig = ''; line = null; doc = null; own = false; work = null; bubs = []; breaths = []; gait = {}; camKey = ''; relT = -9; lit = ''; dark = darkTo = 1; noteT = learnT = 0; hide = wax = snap2 = null; mute = {}; necks = {}; frames = {}; order2 = []; el.shotTx.textContent = ''; blackSig = ''; pick = pic = kills = hpNode = null; killN = stageNow = ready = 0; last = false; gulps = {};
    ['panel', 'shards', 'hide', 'wax', 'shot', 'learn', 'task', 'bag', 'line', 'note', 'doc', 'list', 'keys', 'pick', 'vista', 'card'].forEach(function (k) { show(el[k], false); });
    el.black.style.transition = 'none'; el.black.style.opacity = '1'; cls(el.black, 'white', false); el.ttl.textContent = el.sub.textContent = '';
    cls(document.body, 'story', true); show(el.root, true);
    if (PA.Audio && PA.Audio.hush) PA.Audio.hush(false); hush = false;
    if (St()) St().reset(); if (PA.Kanna) PA.Kanna.leave();
    var lv = document.getElementById('leave'); if (lv) lv.textContent = '回到大廳';
    if (PA.Net.sy) sync(PA.Net.sy);
  }
  function leave() {
    if (!on) return;
    on = false; sy = null; line = null; doc = null; own = false; bubs = []; EN = NONE; ME = null; hush = false; pick = pic = null; last = false; snap2 = hide = wax = null; frames = {}; order2 = []; if (thread) { thread.terminate(); thread = null; asked2 = {}; }
    var b = document.body; ['story', 'story-lock', 'story-fire', 'story-alt', 'story-q', 'story-c', 'story-arms'].forEach(function (c) { cls(b, c, false); });
    if (el) show(el.root, false);
    if (PA.Audio) { if (PA.Audio.hush) PA.Audio.hush(false); if (PA.Audio.ambient) PA.Audio.ambient(null); }
    if (St()) St().reset(); if (PA.Kanna) PA.Kanna.leave(); cls(document.body, 'kz-play', false);
    lit = '';
    var lv = document.getElementById('leave'); if (lv) lv.textContent = '離開戰場';
  }

  // ================================================================ 每一幀
  var eyeO = { x: 0, y: 0 }, upO = { eye: null, self: null, ents: NONE, light: null, snap: false };
  function update(dt, now, me, ents, cam) {
    nowT = now; EN = ents || NONE; ME = me || null;
    var F = St();
    if (!on) {                                             // 大廳選了劇本：背景是黃昏的關隘
      if (F && PA.MAP.theme === 'shrine') { if (lit !== 'lobby') { lit = 'lobby'; F.setLight('dusk', 0); } upO.eye = upO.self = null; upO.snap = false; F.update(dt, now, upO); return; }
      if (F && PA.MAP.theme === 'pass') { if (lit !== 'lobby') { lit = 'lobby'; F.setStage(1); F.setLight('evening', 0); } upO.eye = upO.self = null; upO.ents = NONE; upO.snap = false; F.update(dt, now, upO); }
      return;
    }
    if (!el) return;
    drawSmash(); swapPanel();
    if (dark < darkTo) dark = Math.min(darkTo, dark + dt * darkV); else if (dark > darkTo) dark = Math.max(darkTo, dark - dt * darkV);
    if (F) {
      upO.self = me || null;
      var cm = sy && sy.cm, at = cm ? entOf(cm[0]) : me;      // 看著一個地方、跟著一個人、看著自己
      if (cm && cm.length > 1) { eyeO.x = cm[0]; eyeO.y = cm[1]; } else if (at) { eyeO.x = at.x; eyeO.y = at.y; } upO.eye = at || cm ? eyeO : null;
      upO.ents = EN; upO.light = light; upO.snap = snapN > 0 || dark > 0.98; F.update(dt, now, upO);
    }
    if (Kz()) Kz().update(dt, now, me);
    if (!sy) return;
    if (wasLk && !sy.lk) freeT = now; wasLk = !!sy.lk;
    type(dt); prepare(); if (pic) picture(now);
    var h = myHp(), hs = h.join(); if (hs !== hpSig) { hpSig = hs; drawHp(hpNode, h); }
    if (noteT && now > noteT) { noteT = 0; standing(); }
    drawKeys(); if (hide) drawHide(); if (wax) drawWax(dt, now); if (snap2) closeup(now); if (learnT && now > learnT) { learnT = 0; show(el.learn, false); }
    for (var i = bubs.length - 1; i >= 0; i--) if (now > bubs[i].t1) bubs.splice(i, 1);
    for (i = falls.length - 1; i >= 0; i--) if (now > falls[i].t0 + LAST) falls.splice(i, 1);
    for (i in acts) swish(acts[i], +i, now);
    sounds(dt, now, me, cam);
    breathing(dt, now);
  }
  // 出手的那一下：打下去的時候有風聲，做完了就收掉
  function swish(o, id, now) {
    var t = now - o.t0;
    if (!o.cut && t > o.sec) { o.cut = 1; var e = entOf(id); if (e && o.kind === DATA.ACT.STRIKE) play('swish', e.x, e.y, undefined, 0.5); }
    if (t > o.sec * 1.9) delete acts[id];
  }
  // 環境音：風（屋裡小一點）、最近的火、人多的地方嗡嗡的說話聲、腳步
  var mute = {};                                           // 走路沒有聲音的人（V0.23）
  var GUST = { storm: 1.6, bleak: 1.1, hollow: 0.55, sunny: 0.12 };
  var ST = 16;
  function tileAt(x, y) { var r = PA.MAP.tiles && PA.MAP.tiles[y >> 4]; return r ? r[x >> 4] || 'X' : 'X'; }
  // 會閒聊的人：站著或坐著、不是對面那一邊的、手上沒有武器要打
  function talks(e) { var p = poses[e.id]; return e.alive && !e.me && p !== POSE.LIE && p !== POSE.SNOWED && p !== POSE.COWER && !CH.at(e.ch || 0).look.foe && !(sy.ar && items[e.id]); }
  function sounds(dt, now, me, cam) {
    var A = PA.Audio, i, e, k = 1 - dark * 0.75;
    if (!A || !A.ambient || document.hidden) return;
    if (pic) { var pv = PA.Vista.at(pic.kind, now - pic.t0); A.ambient({ wind: 0.7 * pv.wind, fire: 0, crowd: pv.crowd || 0 }); return; }
    if (Kz()) { Kz().ambient(A, eyeO.x, eyeO.y, dark, /[_m]/.test(tileAt(eyeO.x, eyeO.y))); if (dark < 0.5) paces(); return; }
    var ex = eyeO.x, ey = eyeO.y, t = tileAt(ex, ey), indoor = t === '_' || t === 'c' || t === 'h', fire = 0, lamps = PA.MAP.lamps || NONE;
    for (i = 0; i < lamps.length; i++) { var l = lamps[i]; if (!(l.r > 60) || St().isOut(i)) continue; fire = Math.max(fire, 1 - Math.hypot(l.x - ex, l.y - ey) / 130); }
    var crowd = 0; for (i = 0; i < EN.length; i++) { e = EN[i]; if (talks(e)) crowd += Math.max(0, 1 - Math.hypot(e.x - ex, e.y - ey) / 170); }
    crowd *= CROWD[stageNow] === undefined ? 1 : CROWD[stageNow];
    A.ambient({ wind: (indoor ? 0.1 : 0.34) * k * (sy.lt === 'wake' || sy.lt === 'night' ? 1.3 : (GUST[sy.lt] || 1)), fire: Math.max(0, fire) * 0.3 * k, crowd: Math.min(1, crowd / 7) * 0.5 * k });
    gasp(now);
    if (dark > 0.5) return;
    chore(now, ex, ey);
    if (crowd > 1.4 && now > muT) {                          // 聽不清楚的閒話
      muT = now + 0.5 + Math.random() * 2.4 / Math.min(2, crowd / 3);
      var c = EN.filter(talks), w = c[(Math.random() * c.length) | 0]; if (w) play('mutter', w.x, w.y, 0.8 + rnd(w.id * 7) * 0.5, 0.5);
    }
    paces();
  }
  function paces() {
    var i, e, t;
    for (i = 0; i < EN.length; i++) {
      e = EN[i]; if (!e.alive || CH.at(e.ch || 0).silent) continue;
      var g = gait[e.id] || (gait[e.id] = { x: e.x, y: e.y, d: 0 }), d = Math.hypot(e.x - g.x, e.y - g.y); g.x = e.x; g.y = e.y;
      if (d > 30) { g.d = 0; continue; }
      g.d += d; if (g.d < ST) continue; g.d = 0; if (mute[e.id]) continue;
      t = tileAt(e.x, e.y); play('step', e.me ? undefined : e.x, e.me ? undefined : e.y, t === 's' && !Kz() || t === 'h' || t === 'g' || t === 'd' || t === 'b' || t === '.' ? 0 : (t === '_' || t === 'm' ? 1 : 2), e.me ? 0.5 : 0.4);
    }
  }
  // 有人在做事的聲音（鏟雪、劈柴、鍋子）：一個階段比一個階段少；聽得到的人聲也是
  var CROWD = [1, 1, 0.55, 0.3, 0, 0, 1], CHORES = [[POSE.SHOVEL, 'shovel', 1, 2.6], [POSE.HIT, 'wood', 2, 2.2], [POSE.STIR, 'clink', 2, 1.7]], choreT = [0, 0, 0];
  function chore(now, ex, ey) {
    for (var n = 0; n < CHORES.length; n++) {
      var c = CHORES[n], b = null, bd = 260; if (stageNow > c[2] || now < choreT[n]) continue;
      for (var i = 0; i < EN.length; i++) { var e = EN[i], d = Math.hypot(e.x - ex, e.y - ey); if (e.alive && !e.me && poses[e.id] === c[0] && d < bd) { b = e; bd = d; } }
      if (b) { choreT[n] = now + c[3] * (0.8 + Math.random() * 0.9); play(c[1], b.x, b.y, undefined, 0.5); }
    }
  }
  // 自己的呼吸：伺服器說多重（sy.br）；偶爾在後面多一聲
  var gaspT = 0, lagT = 0;
  function gasp(now) {
    var q = sy.br; if (!q || dark > 0.98 && sy.nd) return;
    if (lagT && now > lagT) { lagT = 0; play('gasp', undefined, undefined, q[0], 0.55); }
    if (now < gaspT) return;
    if (gaspT && now - gaspT < 2) { play('gasp', undefined, undefined, q[0]); if (q[1] && Math.random() < 0.14) lagT = now + 0.75 + Math.random() * 0.2; }
    gaspT = now + 3.9 - q[0] * 0.28 + Math.random() * 0.3;
  }
  // 天冷：在外面的人嘴邊不時一口白氣
  function breathing(dt, now) {
    var i, b; if (Kz()) return;
    for (i = breaths.length - 1; i >= 0; i--) { b = breaths[i]; b.t += dt; if (b.t > 1.1) { breaths.splice(i, 1); continue; } b.x += b.vx * dt; b.y += b.vy * dt; }
    if (now < breathT || dark > 0.5) return; breathT = now + 0.16;
    for (i = 0; i < EN.length && breaths.length < 26; i++) {
      var e = EN[i], t = e.alive ? tileAt(e.x, e.y) : 'X';
      if (!e.alive || t === '_' || t === 'c' || Math.floor(now / 0.16 + e.id * 5) % 17 || poses[e.id] === POSE.LIE) continue;
      breaths.push({ x: e.x + Math.cos(e.aim) * 7, y: e.y + Math.sin(e.aim) * 7 - 2, vx: Math.cos(e.aim) * 5 - 3, vy: Math.sin(e.aim) * 4 - 5, t: 0 });
    }
  }
  // 鏡頭看哪裡：演出指定的地方慢慢移過去；放開之後再慢慢移回自己身上
  function camera(me) {
    if (!on || !sy) return null;
    var snap = snapN > 0; if (snapN > 0) snapN--;
    if (sy.cm) return { x: eyeO.x, y: eyeO.y, k: sy.cm.length > 1 ? 2.6 : 4.5, snap: snap };
    return me ? { x: me.x, y: me.y, k: nowT - relT < 1.2 ? 3.4 : 10, snap: snap, mine: true } : null;
  }
  function look() { return !sy || still() ? 0 : (sy.ar ? 0.2 : 0.1); }
  // 觸控的情境按鈕要寫什麼（沒有就 null）
  function prompt() {
    if (!on || !sy) return null;
    if (sy.as) return line ? null : { text: sy.as[0] };
    var n = near(); return n ? { text: n.text || 'F' } : null;
  }

  // ================================================================ 演員
  function actor(g, e, v, now, weapon) {
    var c = CH.at(e.ch || 0); if (c.look.cast === 'kaze') { if (PA.Shrine) PA.Shrine.kaze(g, e, v, now); return; }
    var G = artOf(c.look), pose = poses[e.id] || 0, x = Math.round(e.x), y = Math.round(e.y), dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8;
    var armed = c.look.cast === 'shield' && !!(sy && (sy.ar || sy.ah)) && pose !== POSE.LIE && pose !== POSE.KNEEL, item = items[e.id] || 0, sh = G.sheet(c.look, armed, item), ht = now - v.hurtT, ox = 0, oy = 0, k, a = acts[e.id];
    var act = a ? [a.kind, (now - a.t0) / a.sec] : null;
    var stiff = sy && sy.sf && sy.sf[0] === e.id ? sy.sf[1] : 0, yaw = stiff && pose !== POSE.LIE ? neck(e, dir, stiff, now) : 0;
    var col = G.pick({ pose: pose, moving: v.moving, walk: v.walk, now: now, id: e.id, act: act, stiff: stiff > 1 }), white = ht >= 0 && ht < 0.08, f = sh.at(dir, col, white, yaw);
    if (e.me) worn = { at: now, look: c.look, col: G.ANIM ? G.ANIM.idle.at : 0, dir: dir, armed: armed, item: item };
    if (ht >= 0 && ht < 0.14) { k = (1 - ht / 0.14) * (1.6 + (v.hurtPow || 1) * 0.9); ox = Math.round(Math.cos(v.hurtDir) * k); oy = Math.round(Math.sin(v.hurtDir) * k); }
    if (G !== PA.Garrison && pose !== POSE.LIE) { var sw = G.SHADOW[c.look.cast] || 7; g.fillStyle = 'rgba(10,8,18,0.32)'; g.fillRect(x - sw, y + 3, sw * 2 + 1, Math.round(sw * 0.7)); g.fillRect(x - sw + 2, y + 3 + Math.round(sw * 0.7), sw * 2 - 3, 2); }
    else if (pose !== POSE.LIE && !(sy && sy.ns && light[e.id])) { g.fillStyle = 'rgba(10,8,16,0.36)'; g.fillRect(x - 6, y + 4, 13, 4); g.fillRect(x - 5, y + 8, 11, 1); }
    var behind = Math.sin(e.aim) < -0.35;
    if (armed && behind) weapon(x + ox, y + oy);
    g.drawImage(sh.img, f.x, f.y, sh.cell, sh.cell, x - sh.half + ox, y - sh.half + oy, sh.cell, sh.cell);
    if (armed && !behind) weapon(x + ox, y + oy);
    if (sy && sy.kz && sy.kz.fo) for (k = 0; k < sy.kz.fo.length; k++) if (sy.kz.fo[k][0] === e.id && sy.kz.fo[k][1] < 10) { var bw = c.look.cast === 'brute' ? 26 : 14; g.fillStyle = '#0c0910'; g.fillRect(x - (bw >> 1) - 1, y - sh.half + 4, bw + 2, 4); g.fillStyle = '#3a303c'; g.fillRect(x - (bw >> 1), y - sh.half + 5, bw, 2); g.fillStyle = '#d8343c'; g.fillRect(x - (bw >> 1), y - sh.half + 5, Math.max(1, Math.round(bw * sy.kz.fo[k][1] / 10)), 2); }
  }
  // 頭轉得比身體慢的人（V0.23）：身體已經轉過去了，頭還在後面慢慢跟。回傳頭歪幾階（-2～2）
  var necks = {}, TURN = [0, 6, 3, 1.7];
  function neck(e, dir, stiff, now) {
    var a = dir * Math.PI / 4, q = necks[e.id]; if (!q || now - q.t > 0.5) q = necks[e.id] = { a: a, t: now };
    var d = Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a)), m = TURN[stiff] * Math.max(0, now - q.t); q.t = now;
    if (Math.abs(d) > 1.2) q.a = a - (d > 0 ? 1.2 : -1.2); q.a += Math.max(-m, Math.min(m, Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a))));
    d = Math.atan2(Math.sin(q.a - a), Math.cos(q.a - a)); return Math.max(-2, Math.min(2, Math.round(d / 0.454)));
  }
  // 往前伸的兩條手臂：手肘往外撐，手掌、三根指尖（先畫黑邊再畫裡面）
  function paws(g, x, y, c, s, H) {
    for (var q = 0; q < 2; q++) for (var side = -1; side <= 1; side += 2) {      // 前臂、手掌、三根指尖；q = 先畫黑邊
      var dot = function (fw, sd, z, col) { g.fillStyle = q ? col : '#0d0c12'; z += q ? 0 : 2; g.fillRect(Math.round(x + c * fw - s * sd - z / 2), Math.round(y + s * fw + c * sd - z / 2), z, z); };
      var ef = H.d * 0.35, es = 9.5, t;                     // 手肘往外撐，手掌收到臉前面
      for (t = 0; t <= 6; t++) dot(ef * t / 6, side * (7 + (es - 7) * t / 6), 3, t % 3 ? '#363641' : '#4a4a58');
      for (t = 0; t <= 7; t++) dot(ef + (H.d - ef) * t / 7, side * (es + (H.w - es) * t / 7), 3, t % 3 ? '#4a4a58' : '#5b5b6b');
      dot(H.d + 0.5, side * H.w, 3, '#6b6a78');
      for (t = -1; t <= 1; t++) for (var n = 0; n < 4 - H.c; n++) dot(H.d + 2.5 + n, side * (H.w + t * (1.8 + n * 0.25 - H.c * 0.3)), 1, n < 2 ? '#a89b80' : '#efe6cd');
    }
  }
  // 自己從劇本裡的扮相換成平常的圖的那一刻：外層一片一片剝落，然後低頭看自己的手（影格在 public/js/molt.js）。畫了就回傳 true
  var worn = null, molt = null;
  function shed(g, e, x, y, now, ch, dir, pose) {
    if (!e.me || !PA.Molt) return false;
    if (worn && now - worn.at < 0.3 && dark < 0.5) {
      var cell = ch.cell || 16, S = 64, a = new Uint32Array(S * S), b = new Uint32Array(S * S), f = PA.Garrison.frame(worn.look, worn.col, worn.dir, worn.armed, worn.item).data, n = Math.round(Math.sqrt(f.length / 4)), i, j, d;
      var put = function (to, data, n) { var p = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + n * n * 4)), o = (S - n) >> 1; for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (p[i * n + j] >>> 24 > 127) to[(i + o) * S + j + o] = p[i * n + j]; };
      put(a, f, n); d = ch.sheet.getContext('2d').getImageData(ch.quartet ? PA.Wendigo.POSE.BARE * cell : 0, worn.dir * cell, cell, cell).data; put(b, d, cell);
      molt = { t0: now, a: a, b: b, S: S, f: -1, dir: worn.dir, cv: null };
    }
    worn = null; if (!molt) return false;
    var M = PA.Molt, k = Math.floor((now - molt.t0) * M.FPS + 1e-4), H = M.reach(k - M.SHELL - 2);
    if (k >= M.SHELL + 2 + M.REACH || k < 0) { molt = null; return false; }
    if (!molt.cv) { molt.cv = document.createElement('canvas'); molt.cv.width = molt.cv.height = molt.S; }
    if (k !== molt.f) { molt.f = k; var mg = molt.cv.getContext('2d'), im = mg.createImageData(molt.S, molt.S); new Uint32Array(im.data.buffer).set(k < M.SHELL ? M.shell(molt.a, molt.b, molt.S, k) : molt.b); mg.putImageData(im, 0, 0); }
    g.fillStyle = 'rgba(10,8,16,0.42)'; g.fillRect(x - 7, y + 5, 15, 5); g.fillRect(x - 6, y + 10, 13, 1);
    var c = Math.cos(molt.dir * Math.PI / 4), s = Math.sin(molt.dir * Math.PI / 4), bow = H && H.d > 10 ? 1 : 0; x += Math.round(c * bow); y += Math.round(s * bow);
    g.drawImage(molt.cv, x - 32, y - 32);
    if (H) paws(g, x, y, c, s, H);
    return true;
  }
  // 大的那一種角色撞門：收、頂、壓著、鬆開（每一格手和身體在哪裡：{ d 手多前面, w 多開, c 指尖, b 身體往前幾點 }）
  var RAM = [{ d: 8, w: 7, c: 0, b: 0 }, { d: 5, w: 9, c: 1, b: -2 }, { d: 10, w: 5, c: 1, b: 5 }, { d: 9, w: 5, c: 2, b: 4 }, { d: 8, w: 7, c: 0, b: 1 }];
  function ram(id, now) { var a = acts[id], t = a ? (now - a.t0) / a.sec : 1; return on && t >= 0 && t < 1 ? RAM[Math.floor(t * RAM.length)] : null; }
  function posed(id) { return on ? poses[id] || 0 : 0; }
  // 開場的那幾個姿勢（[public/js/skinwalker.js 的哪一種, 第幾格]）：趴著 → 撐起來 → 蹲著
  var crT = {};
  function crouched(id) {
    var p = posed(id), q = crT[id]; if (p !== POSE.PRONE && p !== POSE.KNEEL) { if (q) delete crT[id]; return null; }
    if (!q) q = crT[id] = { p: 0, t0: nowT }; if (q.p !== p) { q.p = p; q.t0 = nowT; } var f = Math.floor((nowT - q.t0) * 4);
    return p === POSE.PRONE ? ['FALL', 4 - (Math.floor(nowT * 0.8) & 1)] : (f < 3 ? ['FALL', 2 - f] : ['DON', Math.floor(nowT * 1.4) & 1]);
  }
  // 玩家自己的角色（大的那一種，圖不在 garrison.js）：做事的時候身體往前頓多少、坐在地上的時候伸在前面的腿
  function nudge(id, now) { var q = ram(id, now); return q ? q.b : 0; }
  function shoving(g, e, x, y, now) { var q = ram(e.id, now); if (q) paws(g, x, y, Math.cos(e.aim), Math.sin(e.aim), q); }
  function legs(g, e, x, y, len) {
    var c = Math.cos(e.aim), s = Math.sin(e.aim), i, k, w, n, it = items[e.id];
    if (poses[e.id] !== POSE.GROUND && it !== DATA.ITEM.JERKY) return;      // 坐在椅子上的：腿在桌子底下
    for (n = 0; n < 2; n++) for (i = -1; i <= 1; i += 2) for (k = 4; k <= len; k++) {      // 先畫黑邊、再畫裡面
      w = (k > len - 4 ? 5 : 4) + (n ? 0 : 2); g.fillStyle = n ? (k > len - 4 ? '#24222c' : (k % 4 === 0 ? '#4a4a58' : '#363641')) : '#0d0c12';
      g.fillRect(Math.round(x + c * k - s * i * (3.4 + k * 0.1) - w / 2), Math.round(y + 2 + s * k * 0.94 + c * i * (3.4 + k * 0.1) - w / 2), w, w);
    }
    if (it === DATA.ITEM.JERKY) { k = len - 5 + (poses[e.id] === POSE.EAT ? Math.round(Math.sin(nowT * 5) * 1.5) : 0); i = Math.round(x + c * k); n = Math.round(y + s * k); g.fillStyle = '#0d0c12'; g.fillRect(i - 3, n - 2, 7, 5); g.fillStyle = '#7a3e2c'; g.fillRect(i - 2, n - 1, 5, 3); g.fillStyle = '#a35c42'; g.fillRect(i - 2, n - 1, 3, 1); }
  }

  // 兩隻手捧著的碗：從桌上端到面前，往上一翻
  var gulps = {};
  function hands(g, e, x, y, half) {
    var q = gulps[e.id]; if (!q || nowT - q.at > 0.5) q = gulps[e.id] = { t0: nowT, at: 0 }; q.at = nowT;
    var t = Math.floor((nowT - q.t0) * 10 + 1e-4) / 10, up = Math.min(1, t / 0.6), c = Math.cos(e.aim), s = Math.sin(e.aim), d = half - 5 + (1 - up) * 6 + (up === 1 && Math.floor(t * 2.6) & 1 ? 0.6 : 0), i, j, w;
    var put = function (f, k, sz, col) { g.fillStyle = col; g.fillRect(Math.round(x + c * f - s * k - sz / 2), Math.round(y + s * f + c * k - sz / 2), sz, sz); };
    for (i = -1; i <= 1; i += 2) for (j = 0; j < 4; j++) { w = d - 1 - j * 2.6; put(w, i * (5.6 + j * 1.1), 5, '#0d0c12'); put(w, i * (5.6 + j * 1.1), 3, j ? '#363641' : '#4a4a58'); }      // 兩邊的手
    var X = Math.round(x + c * d), Y = Math.round(y + s * d), r = up < 0.6 ? 4 : 5, B = PA.FX.pdisc;
    g.fillStyle = '#0d0c12'; B(g, X, Y, r + 1); g.fillStyle = '#7c6850'; B(g, X, Y, r); g.fillStyle = '#a88f70'; B(g, X, Y, r - 1);
    if (up < 0.6) { g.fillStyle = '#6b4427'; B(g, X, Y, r - 2); }                                                                                     // 還看得到湯
    else if (up < 0.9) { g.fillStyle = '#6b4427'; g.fillRect(Math.round(X - c * 2) - 2, Math.round(Y - s * 2) - 1, 4, 3); g.fillStyle = '#cdb696'; g.fillRect(Math.round(X + c * 2) - 1, Math.round(Y + s * 2) - 1, 3, 3); }      // 翻到一半：剩一點湯，碗底露出來
    else { g.fillStyle = '#cdb696'; B(g, X - 1, Y - 1, r - 3); g.fillStyle = '#7c6850'; g.fillRect(X - 1, Y, 3, 1); g.fillRect(X, Y - 1, 1, 3); }      // 翻過來了：碗底
    for (i = -1; i <= 1; i += 2) for (j = -1; j <= 1; j++) put(d + j * 2.4, i * (r + 0.4), 2, '#1b1a22');                                              // 扣著碗邊的指甲
  }

  // 地上的人：底下一灘慢慢擴大的血
  var bodyT = {}, LAST = 5.2;
  function poolArt(n) {                                    // n：第 0 ~ 5 種大小
    pool = pool || []; if (pool[n]) return pool[n];
    var c = pool[n] = document.createElement('canvas'), g = c.getContext('2d'), k = 0.3 + n * 0.14, x, y; c.width = 34; c.height = 26;
    for (y = 0; y < 26; y++) for (x = 0; x < 34; x++) {
      var a = Math.atan2(y - 13, x - 17), r = Math.hypot((x - 17) / 16, (y - 13) / 12), lim = (0.72 + 0.13 * Math.sin(a * 3 + 1) + 0.09 * Math.sin(a * 5 + 2.2) + 0.05 * Math.sin(a * 9 + n)) * k;
      if (r < lim) { g.fillStyle = r < lim - 0.16 * k ? '#4d0b14' : '#6d111c'; g.fillRect(x, y, 1, 1); }
    }
    return c;
  }
  var sieve = [], small = null, GRID = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function holes(n) {                                      // 挖掉 16 分之 n 的點
    if (sieve[n]) return sieve[n]; var c = sieve[n] = document.createElement('canvas'), g = c.getContext('2d'), x, y; c.width = c.height = 40; g.fillStyle = '#000';
    for (y = 0; y < 40; y++) for (x = 0; x < 40; x++) if (GRID[(y & 3) * 4 + (x & 3)] < n) g.fillRect(x, y, 1, 1);
    return c;
  }
  // 躺在地上的一個人；t = 躺了多久、a = 還剩幾成（1 = 完整，越小散掉的點越多）
  function lying(g, idx, x, y, ang, t, a, dry) {
    var c = CH.at(idx), gone = Math.floor((1 - a) * 8) * 2; if (!c.look.cast || gone > 15) return;
    var sh = PA.Garrison.sheet(c.look), f = sh.at(((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8, PA.Garrison.ANIM.dead.at), q = g, X = Math.round(x) - 20, Y = Math.round(y) - 20, ox = X, oy = Y;
    if (gone) { if (!small) { small = document.createElement('canvas'); small.width = small.height = 40; } q = small.getContext('2d'); q.clearRect(0, 0, 40, 40); ox = oy = 0; }
    if (PA.Settings.data.blood && !dry) q.drawImage(poolArt(Math.min(5, Math.floor(t * 1.5))), ox + 3, oy + 9);
    q.drawImage(sh.img, f.x, f.y, sh.cell, sh.cell, ox + 20 - sh.half, oy + 20 - sh.half, sh.cell, sh.cell);
    if (gone) { q.globalCompositeOperation = 'destination-out'; q.drawImage(holes(gone), 0, 0); q.globalCompositeOperation = 'source-over'; g.drawImage(small, X, Y); }
  }
  function ground(g, cam, vw, vh, now) {
    if (St()) St().ground(g, cam, vw, vh, now);
    var i, b, l;
    if (!on || !sy) { bodyT = {}; return; }
    l = sy.mk || NONE; for (i = 0; i < l.length; i++) { b = l[i]; if (St() && !St().covered(b[1], b[2])) St().mark(g, b[0], b[1], b[2], b[3], now); }
    if (!sy.bd) bodyT = {};
    l = sy.bd || NONE;
    for (i = 0; i < l.length; i++) { b = l[i]; var id = b[0] + ':' + b[1]; if (bodyT[id] === undefined) bodyT[id] = now; lying(g, b[2], b[0], b[1], b[3], now - bodyT[id], 1, b[4]); }
    for (i = 0; i < falls.length; i++) { b = falls[i]; var t = now - b.t0; lying(g, b.c, b.x, b.y, b.a, t, Math.max(0, Math.min(1, (LAST - t) / 1.6))); }
  }
  function over(g, cam, vw, vh, now) {
    for (var i = 0; i < breaths.length; i++) { var b = breaths[i], q = b.t / 1.1, r = q < 0.35 ? 1 : 2; g.globalAlpha = 0.34 * (1 - Math.floor(q * 4) / 4); g.fillStyle = '#eef4fb'; g.fillRect(Math.round(b.x) - (r >> 1), Math.round(b.y) - (r >> 1), r + 1, r + 1); }
    g.globalAlpha = 1;
    if (St()) St().over(g, cam, vw, vh, now);
    var l = on && sy && sy.mk || NONE; for (i = 0; i < l.length; i++) if (l[i][0] === DATA.MARK.LIT && St() && St().covered(l[i][1], l[i][2])) St().gleam(g, l[i][1], l[i][2], now);      // 屋頂蓋著的時候：從外面看得到窗戶透出來的光（V0.23）
  }

  // ================================================================ 高解析度那一層：提示、泡泡、小箭頭、名牌
  function words(og, text, x, y, px, fill, align) {
    og.font = '700 ' + px + 'px ' + SANS; og.textAlign = align || 'center'; og.textBaseline = 'alphabetic'; og.lineJoin = 'round';
    og.lineWidth = Math.max(2, px / 4); og.strokeStyle = 'rgba(18,20,30,0.92)'; og.strokeText(text, x, y); og.fillStyle = fill; og.fillText(text, x, y);
  }
  // 「F 做什麼」：一顆鍵帽加上字（觸控沒有鍵帽，按鈕在右下）
  function ask(og, k, x, y, text, more) {
    var px = Math.max(12, Math.round(k * 4.4)), key = !touch(), kw = key ? Math.round(px * 1.35) : 0;
    og.font = '700 ' + px + 'px ' + SANS;
    var w1 = text ? og.measureText(text).width : 0, w2 = more ? og.measureText('　' + more).width : 0, gap = key && text ? px * 0.4 : 0, x0 = Math.round(x - (kw + gap + w1 + w2) / 2), h = Math.round(px * 1.3), top = Math.round(y - px * 1.02);
    if (key) {
      og.fillStyle = '#12141e'; og.fillRect(x0 - 2, top - 2, kw + 4, h + 5); og.fillStyle = '#8f98ab'; og.fillRect(x0, top + 2, kw, h); og.fillStyle = '#eef2f8'; og.fillRect(x0, top, kw, h - 1);
      og.fillStyle = '#1b1f2b'; og.textAlign = 'center'; og.fillText('F', x0 + kw / 2, y);
    }
    if (text) words(og, text, x0 + kw + gap, y, px, '#f4f1e6', 'left');
    if (more) words(og, '　' + more, x0 + kw + gap + w1, y, px, '#b9c4d6', 'left');
  }
  function bubble(og, k, b, sx, topY, vw) {
    var px = Math.max(12, Math.round(k * 4.1)), a = Math.min(1, (nowT - b.t0) * 7, (b.t1 - nowT) * 4), h = Math.round(px * 1.75), w, i, j;
    if (a <= 0) return;
    og.globalAlpha = a; og.font = '700 ' + px + 'px ' + SANS;
    if (b.text) w = og.measureText(b.text).width + px * 1.1;
    else { w = px * 1.1; for (i = 0; i < b.g.length; i++) w += b.g[i] * px * 1.12 + (i ? px * 0.8 : 0); }
    var x0 = Math.round(Math.max(4, Math.min(vw - 4 - w, sx - w / 2))), y0 = Math.round(topY - h - px * 0.5), dk = !b.text;      // 靠近畫面邊緣：整句往裡面挪，尖角還是指著說話的人
    sx = Math.max(x0 + px * 0.7, Math.min(x0 + w - px * 0.7, sx));
    og.fillStyle = dk ? 'rgba(20,22,32,0.86)' : 'rgba(238,241,247,0.94)';
    og.beginPath(); og.moveTo(x0 + 5, y0); og.lineTo(x0 + w - 5, y0); og.lineTo(x0 + w, y0 + 5); og.lineTo(x0 + w, y0 + h - 5); og.lineTo(x0 + w - 5, y0 + h); og.lineTo(sx + px * 0.35, y0 + h); og.lineTo(sx, y0 + h + px * 0.45); og.lineTo(sx - px * 0.35, y0 + h); og.lineTo(x0 + 5, y0 + h); og.lineTo(x0, y0 + h - 5); og.lineTo(x0, y0 + 5); og.closePath(); og.fill();
    if (b.text) { og.fillStyle = '#232838'; og.textAlign = 'center'; og.textBaseline = 'alphabetic'; og.fillText(b.text, x0 + w / 2, y0 + h * 0.67); }
    else {
      var x = x0 + px * 0.55, n = 0;
      og.strokeStyle = '#cfd8e8'; og.lineWidth = Math.max(1.2, px * 0.09); og.lineCap = 'round';
      for (i = 0; i < b.g.length; i++) { if (i) x += px * 0.8; for (j = 0; j < b.g[i]; j++) { scrawl(og, x, y0 + h * 0.2, px * 0.98, b.seed + n * 91 + (Math.floor(nowT * 5) % 3 === n % 3 ? 7 : 0)); x += px * 1.12; n++; } }
    }
    og.globalAlpha = 1;
  }
  // 看不懂的字：幾道橫、幾道直、一兩點，擠在一個方格裡
  function scrawl(og, x, y, s, seed) {
    var i, a, b, c, n = 5 + ((rnd(seed) * 3) | 0);
    og.beginPath();
    for (i = 0; i < n; i++) {
      a = rnd(seed + i * 5 + 1); b = Math.round(rnd(seed + i * 5 + 2) * 4) / 4; c = 0.3 + rnd(seed + i * 5 + 3) * 0.7;
      var o = rnd(seed + i * 5 + 4) * (1 - c);
      if (a < 0.45) { og.moveTo(x + s * o, y + s * b); og.lineTo(x + s * (o + c), y + s * (b + 0.03)); }
      else if (a < 0.82) { og.moveTo(x + s * b, y + s * o); og.lineTo(x + s * (b - 0.02), y + s * (o + c)); }
      else { og.moveTo(x + s * b, y + s * o); og.lineTo(x + s * (b + 0.24), y + s * (o + 0.26)); }
    }
    og.stroke();
  }
  // 手畫的小箭頭（往右），轉到要指的方向
  function arrow(og, x, y, ang, s) {
    var P = [[-1.02, -0.3], [0.1, -0.24], [0.02, -0.78], [1.08, 0.04], [-0.04, 0.72], [0.08, 0.26], [-0.98, 0.34]], i;
    og.save(); og.translate(x, y); og.rotate(ang); og.beginPath();
    for (i = 0; i < P.length; i++) og[i ? 'lineTo' : 'moveTo'](P[i][0] * s, P[i][1] * s);
    og.closePath(); og.lineJoin = 'round'; og.lineWidth = Math.max(2, s * 0.34); og.strokeStyle = 'rgba(24,20,18,0.92)'; og.stroke(); og.fillStyle = '#efe3c2'; og.fill(); og.restore();
  }
  // 手畫的圈：把一個人圈起來
  function circle(og, x, y, r, lw) {
    for (var pass = 0; pass < 2; pass++) {
      og.beginPath();
      for (var i = 0; i < 30; i++) { var a = i * 0.2417 - 2.2, q = r * (0.97 + 0.045 * Math.sin(a * 2 + 0.7) + i * 0.0025); og[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); }
      og.lineCap = og.lineJoin = 'round'; og.lineWidth = pass ? lw : lw * 2.2; og.strokeStyle = pass ? '#efe3c2' : 'rgba(24,20,18,0.8)'; og.stroke();
    }
  }
  function overlay(og, k, cam, w, h) {
    if (!on || !sy) return;
    var i, e, b, n, sx = function (x) { return (x - cam.x) * k; }, syy = function (y) { return (y - cam.y) * k; };
    if (dark > 0.6) return;
    // 另一位玩家的名牌；st_foe 這個角色頭上寫自己的名字
    for (i = 0; i < EN.length; i++) {
      e = EN[i]; if (!e.alive || e.me) continue;
      var r = PA.Net.roster[e.id], c = CH.at(e.ch || 0), foe = sy.ar && c.id === 'st_foe' && !St().covered(e.x, e.y);
      if (foe) words(og, c.name, sx(e.x), syy(e.y - 19), Math.max(11, Math.round(k * 3.8)), '#ffd9d6');
      else if (r && !r.npc && !c.look.foe && PA.Settings.data.showNames && !St().covered(e.x, e.y)) words(og, (called[e.id] || c.name) + '　' + r.name, sx(e.x), syy(e.y - 21), Math.max(10, Math.round(k * 3.4)), '#c9d6ea');
    }
    // 要去的地方
    if (sy.go && !still() && !own) for (i = 0; i < sy.go.length; i++) {
      var q = sy.go[i], gx = q[0], gy = q[1], up = 0; if (q.length === 1) { e = entOf(q[0]); if (!e) continue; gx = e.x; gy = e.y; up = sy.ar && CH.at(e.ch || 0).id === 'st_foe' ? 19 : 10; }      // 頭上有字的：箭頭畫在字的上面
      var px = sx(gx), py = syy(gy - 12 - up), m = 13 * k, bob = Math.sin(nowT * 4 + i) * k * 1.6;
      if (ME && Math.hypot(gx - ME.x, gy - ME.y) < 40) continue;
      if (px > m && py > m && px < w - m && py < h - m) arrow(og, px, py - k * 5 + bob, Math.PI / 2, k * 4.2);
      else { var cx = w / 2, cy = h / 2, a = Math.atan2(syy(gy) - cy, px - cx), f = Math.min((cx - m) / Math.max(1e-6, Math.abs(Math.cos(a))), (cy - m) / Math.max(1e-6, Math.abs(Math.sin(a)))); arrow(og, cx + Math.cos(a) * (f + bob), cy + Math.sin(a) * (f + bob), a, k * 5); }
    }
    // 剛輪到自己走、旁邊又擠著很多人：把自己圈起來一下
    if (ME && nowT - freeT < 2.6 && !still()) {
      for (i = 0, b = 0; i < EN.length; i++) if (!EN[i].me && EN[i].alive && Math.abs(EN[i].x - ME.x) < 96 && Math.abs(EN[i].y - ME.y) < 70) b++;
      if (b > 3) { og.globalAlpha = Math.min(1, (2.6 - (nowT - freeT)) / 0.5); circle(og, sx(ME.x), syy(ME.y), k * (sy.ar ? 15 : 11.5) * (1 + 0.5 * Math.pow(Math.max(0, 1 - (nowT - freeT) / 0.3), 2)), k * 0.8); og.globalAlpha = 1; }
    }
    for (i = 0; i < bubs.length; i++) { b = bubs[i]; e = entOf(b.id); if (e && e.alive && !St().covered(e.x, e.y) && sx(e.x) > -k * 14 && sx(e.x) < w + k * 14 && syy(e.y) > -k * 8 && syy(e.y) < h + k * 14) bubble(og, k, b, sx(e.x), Math.max(k * 16, syy(e.y - (sy.ar && CH.at(e.ch || 0).look.foe ? 24 : 13))), w); }
    // 按 F 做什麼
    if (ME) {
      if (sy.as && !line) ask(og, k, sx(ME.x), syy(ME.y - 20), touch() ? '點一下　' + sy.as[0] : sy.as[0]);
      else if ((n = near()) && (n.text || !touch())) ask(og, k, sx(n.x), syy(n.y - (n.who ? 20 : 13)), n.text, n.who ? CH.at(n.who.ch || 0).name : '');
      if (work && work.sec > 0.6) {                          // 手上的事做到哪了
        var wk = Math.min(1, (nowT - work.t0) / work.sec), bw = 20 * k, bx = Math.round(sx(ME.x) - bw / 2), by = Math.round(syy(ME.y - 19));
        og.fillStyle = 'rgba(18,20,30,0.9)'; og.fillRect(bx - 2, by - 2, bw + 4, k * 1.6 + 4); og.fillStyle = '#efe3c2'; og.fillRect(bx, by, bw * wk, k * 1.6);
      }
    }
    // 沒拿武器的時候，準心只是一個小點
    if (!PA.Story.armed() && !still() && !touch() && PA.Input.enabled) { var M = PA.Game.mouse ? PA.Game.mouse() : null; if (M) { og.fillStyle = 'rgba(18,20,30,0.85)'; og.beginPath(); og.arc(M.x, M.y, k * 1.25, 0, 6.2832); og.fill(); og.fillStyle = '#efe3c2'; og.beginPath(); og.arc(M.x, M.y, k * 0.7, 0, 6.2832); og.fill(); } }
  }

  // ================================================================ 對外
  PA.Story = {
    get on() { return on; }, get sy() { return sy; }, get line() { return line; }, get doc() { return doc; }, get dark() { return dark; },
    enter: enter, leave: leave, sync: sync, event: event, gate: gate, frozen: frozen, steered: steered, speed: speed,
    ear: function () { return on && sy && sy.cm && sy.cm.length === 1 ? eyeO : ME; }, get pick() { return pick; }, get picture() { return pic; },
    use: use, next: next, click: click, back: back, board: board, number: number, update: update, camera: camera, look: look, prompt: prompt,
    armed: function () { return !!(sy && sy.ar && (sy.al || 0) & (IN.FIRE | IN.ALT)) && !still(); }, allows: function (bit) { return !!(sy && (sy.al || 0) & bit); },
    themed: function (m) { return !!m && (m.theme === 'pass' || m.theme === 'shrine'); }, covered: function (x, y) { return St().covered(x, y); },
    target: function (e) { return !!CH.at(e.ch || 0).look.foe && !St().covered(e.x, e.y); },      // 觸控的自動瞄準可以對準誰
    actor: actor, shed: shed, posed: posed, crouched: crouched, get closeup() { return snap2; }, nudge: nudge, legs: legs, hands: hands, shoving: shoving, ground: ground, over: over, overlay: overlay,
    // 大廳
    setup: saved, store: store, progress: progress,
    join: function (id, seats) {
      var S = DATA.get(id) || DATA.get(DATA.ORDER[0]); if (S.solo) seats = 1; var g = progress(S.id), at = saved.at && S.scenes.some(function (q) { return q.id === saved.at; }) ? saved.at : S.scenes[0].id;
      if (at === S.scenes[0].id) { g.dc = []; store(); }      // 從頭開始：文件重新找
      told = PA.Settings.data.ending;
      return { script: S.id, seats: seats || saved.seats, code: saved.code, at: at, docs: g.dc.slice(), ending: told };
    }
  };
  PA.Settings.on(function (k) { if (k === 'ending' && on && PA.Net.status === 'online') tell(); });
})();
