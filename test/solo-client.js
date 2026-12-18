'use strict';
/*
 * PIXEL ARENA V0.2.2 - 單機模式的前端模擬實測
 *
 * ※ V0.3 註記：這一套是照 V0.2.x 的規則寫的（技能欄固定、有碎顱猛擊），還沒有改成 V0.3「技能跟著武器走」，
 *   現在直接跑會有不少項目對不上。V0.3 的前端檢查改用不需要另外裝套件的 test/client-smoke.js（npm run test:smoke）。
 *
 * 用 jsdom + @napi-rs/canvas 把 public/ 的整套前端程式跑起來，測兩種打開單機模式的方式：
 *   A. 伺服器上的 /?solo：前端自己去拿 /solo/sim.js，對戰在瀏覽器裡跑；用鍵盤滑鼠操作。
 *   B. 單獨的單機版（window.PA_SOLO = true，程式事先放好）：不連任何伺服器；用觸控操作。
 *   C. tools/build-solo.js 做出來的兩種單機版（資料夾版、單一 HTML 檔）真的能打開、開始對戰。
 * 檢查：大廳的電腦對手選項、開始對戰、HUD、移動、開槍、裝填、換武器、技能、投擲物、
 *       電腦對手互打、設定打開時暫停、斷線重接、離開回大廳、觸控搖桿與按鈕。
 * 畫面存成 test-output/solo-*.png。
 *
 * 注意：這不是真的瀏覽器。CSS 版面、音效、實際手感、手機上的觸控和效能都驗不到。
 *
 *   先裝兩個只有這支程式會用到的套件（不在 package.json 裡）：
 *     npm install --no-save jsdom @napi-rs/canvas
 *   執行： npm run test:solo-client
 */
const { JSDOM, VirtualConsole } = require('jsdom');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs'), path = require('path');
const H = require('./harness.js');
const { ROOT, OUT, CFG, sleep } = H;
const { bundle } = require('../tools/solo-bundle.js');

const PORT = parseInt(process.env.TEST_PORT, 10) || 3994;
fs.mkdirSync(OUT, { recursive: true });
try { GlobalFonts.registerFromPath('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 'Noto Sans TC'); } catch (e) { /* 沒有這個字型就用預設的 */ }

const errors = [];
const checks = [];
function check(name, ok, info) { checks.push({ name, ok: !!ok, info }); console.log((ok ? '  ✓ ' : '  ✗ ') + name + (info !== undefined && info !== '' ? '　→ ' + info : '')); }
const J = (o) => JSON.stringify(o);

// ---------------------------------------------------------------- 建立一個瀏覽器頁面
// opts.html：用這份 HTML（預設 public/index.html）；opts.base：<script src> 相對於這個資料夾；
// opts.inline：HTML 裡的程式全部內嵌（單一檔案版），讓 jsdom 邊解析邊執行
function makePage(url, before, opts) {
  opts = opts || {};
  const html = opts.html || fs.readFileSync(ROOT + '/public/index.html', 'utf8');
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push('jsdom: ' + (e.stack || e.message)); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map((x) => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => errors.push('console.warn: ' + a.join(' ')));
  const VW = 1280, VH = 720;
  // 畫布：用 napi canvas 當後端
  const store = new WeakMap();
  function setup(win) {
  const unwrap = (x) => (x && store.has(x)) ? store.get(x) : x;
  function backing(el) {
    let c = store.get(el);
    if (!c) { c = createCanvas(parseInt(el.getAttribute('width'), 10) || 300, parseInt(el.getAttribute('height'), 10) || 150); store.set(el, c); }
    return c;
  }
  const proto = win.HTMLCanvasElement.prototype;
  Object.defineProperty(proto, 'width', { get() { return backing(this).width; }, set(v) { backing(this).width = v; }, configurable: true });
  Object.defineProperty(proto, 'height', { get() { return backing(this).height; }, set(v) { backing(this).height = v; }, configurable: true });
  proto.getContext = function (type) {
    if (type !== '2d') return null;
    const c = backing(this);
    if (!c.__ctx) {
      const g = c.getContext('2d');
      const di = g.drawImage.bind(g), cp = g.createPattern.bind(g);
      g.drawImage = (img, ...a) => di(unwrap(img), ...a);
      g.createPattern = (img, rep) => cp(unwrap(img), rep);
      c.__ctx = g;
    }
    return c.__ctx;
  };
  Object.defineProperty(win, 'innerWidth', { value: VW, configurable: true });
  Object.defineProperty(win, 'innerHeight', { value: VH, configurable: true });
  Object.defineProperty(win, 'devicePixelRatio', { value: 1, configurable: true });
  win.addEventListener('error', (e) => errors.push('window.onerror: ' + (e.error && e.error.stack || e.message)));
  if (before) before(win);
  }
  const dom = new JSDOM(html, opts.inline
    ? { url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse: setup }
    : { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const win = dom.window, doc = win.document;

  // 載入遊戲程式（照 HTML 裡的順序；內嵌的小段程式也照樣執行）
  const scripts = Array.from(doc.querySelectorAll('script[src]')).map((s) => s.getAttribute('src'));
  if (!opts.inline) {
    setup(win);
    for (const el of Array.from(doc.querySelectorAll('script'))) {
      const src = el.getAttribute('src');
      let code, name;
      try {
        if (src) {
          const file = opts.base ? path.join(opts.base, src) : (src.startsWith('/shared/') ? ROOT + src : ROOT + '/public/' + src.replace(/^\//, ''));
          code = fs.readFileSync(file, 'utf8'); name = src;
        } else { code = el.textContent; name = '(內嵌)'; }
        win.eval(code + '\n//# sourceURL=' + name);
      } catch (e) { errors.push('載入 ' + (src || '內嵌程式') + ' 失敗：' + (e.stack || e.message)); }
    }
  }

  const $ = (id) => doc.getElementById(id);
  const P = {
    dom, win, doc, scripts, $,
    PA: win.PA,
    text: (id) => { const el = $(id); return el ? el.textContent.replace(/\s+/g, ' ').trim() : '(沒有 #' + id + ')'; },
    visible: (id) => { const el = $(id); if (!el) return false; return !el.classList.contains('hidden') && el.style.display !== 'none' && !el.hidden; },
    click: (el) => { if (!el) throw new Error('找不到要按的元件'); el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); },
    key: (type, code) => win.dispatchEvent(new win.KeyboardEvent(type, { code, bubbles: true, cancelable: true })),
    mouseMove: (x, y) => win.dispatchEvent(new win.MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true })),
    mouseDown: (b) => $('stage').dispatchEvent(new win.MouseEvent('mousedown', { button: b || 0, bubbles: true, cancelable: true })),
    mouseUp: (b) => win.dispatchEvent(new win.MouseEvent('mouseup', { button: b || 0, bubbles: true })),
    pointer: (el, type, id, x, y) => el.dispatchEvent(new win.PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true })),
    waitFor: async (pred, ms, what) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred()) return true; await sleep(25); } if (what) errors.push('等不到：' + what); return false; },
    shot(name) {
      const game = store.get($('game')), over = store.get($('overlay'));
      const out = createCanvas(VW, VH), g = out.getContext('2d');
      g.imageSmoothingEnabled = false; g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
      if (game) g.drawImage(game, 0, 0, VW, VH);
      if (over) g.drawImage(over, 0, 0, VW, VH);
      fs.writeFileSync(path.join(OUT, name + '.png'), out.toBuffer('image/png'));
    }
  };
  // 對戰事件（從快照來的）：開槍、技能、命中……
  P.evlog = [];
  if (P.PA && P.PA.Net) P.PA.Net.on('event', (e) => { P.evlog.push(e); });
  P.evs = (type, f) => P.evlog.filter((e) => e[0] === type && (!f || f(e)));
  // 我的角色（在瀏覽器裡跑的本機伺服器上）
  P.srv = () => P.PA.SOLO && P.PA.SOLO.server;
  P.me = () => { const s = P.srv(); return s && s.human; };
  P.tick = () => { const s = P.srv(); return s && s.room ? s.room.tick : -1; };
  // 測操作時讓自己不會被電腦對手打死（每個 tick 補滿血），免得操作到一半在等重生
  P.protect = () => {
    const s = P.srv();
    if (!s || s.__guard) return;
    const step = s.step;
    s.step = function () { step.call(this); const h = this.human; if (h && h.alive) h.hp = CFG.MAX_HP; };
    s.__guard = true;
  };
  P.waitAlive = () => P.waitFor(() => { const m = P.me(); return !!m && m.alive; }, 8000, '角色重生');
  return P;
}

// 送一段鍵盤輸入，回傳角色移動了多遠
async function holdKey(P, code, ms) {
  await P.waitAlive();
  const m = P.me(), x0 = m.x, y0 = m.y;
  P.key('keydown', code); await sleep(ms); P.key('keyup', code);
  await sleep(120);
  const m2 = P.me();
  return { dx: m2.x - x0, dy: m2.y - y0, d: Math.hypot(m2.x - x0, m2.y - y0) };
}

// 加入對戰：選模式（和地圖），按「開始對戰」
async function startMatch(P, mode, map) {
  const { doc, click, PA } = P;
  click(doc.querySelector('#lobby-modes [data-mode="' + mode + '"]')); await sleep(150);
  if (map) { click(doc.querySelector('#lobby-maps [data-map="' + map + '"]')); await sleep(150); }
  P.$('join-form').dispatchEvent(new P.win.Event('submit', { bubbles: true, cancelable: true }));
  await P.waitFor(() => PA.Net.joined, 4000, '加入單機對戰');
  await P.waitFor(() => PA.Net.match.state === 1, 4000, '回合開始');
  await sleep(300);
}

(async function main() {
  let server = null;
  const pages = [];
  try {
    // ================================================================ A. 伺服器上的 /?solo，鍵盤滑鼠
    console.log('\n■ A. 伺服器上的單機模式（網址加 ?solo，鍵盤滑鼠）');
    server = await H.startServer(PORT, {});
    const A = makePage('http://127.0.0.1:' + PORT + '/?solo', (win) => {
      win.localStorage.setItem('pixel-arena-settings-v1', JSON.stringify({ name: '單機測試員', controls: 'mouse' }));
    });
    pages.push(A);
    const { PA, doc, $, text, visible, click } = A;
    check('載入的程式包含 solo.js，而且排在 net.js 前面', A.scripts.indexOf('js/solo.js') >= 0 && A.scripts.indexOf('js/solo.js') < A.scripts.indexOf('js/net.js'), A.scripts.join(' '));
    check('網址有 ?solo：進入單機模式', !!PA.SOLO && PA.SOLO.active === true && PA.SOLO.standalone === false, J(PA.SOLO && { active: PA.SOLO.active, standalone: PA.SOLO.standalone }));
    await sleep(400);
    const simEl = doc.querySelector('script[src="/solo/sim.js"]');
    check('單機的對戰程式從伺服器的 /solo/sim.js 載入', !!simEl, simEl ? simEl.getAttribute('src') : '沒有 script 元素');
    check('對戰程式載入前：還不能開始對戰', $('join').disabled === true && !PA.SOLO.server, text('conn') + '；按鈕 disabled=' + $('join').disabled);
    // jsdom 不會自己下載外部 script：照瀏覽器的做法拿回來、執行、觸發 load
    const res = await H.getRaw(PORT, '/solo/sim.js');
    check('/solo/sim.js 回應正常', res.status === 200 && /javascript/.test(res.type) && res.body.length > 50000, res.status + ' ' + res.type + ' ' + Math.round(res.body.length / 1024) + ' KB');
    A.win.eval(res.body + '\n//# sourceURL=/solo/sim.js');
    simEl.dispatchEvent(new A.win.Event('load'));
    await A.waitFor(() => !$('join').disabled, 3000, '單機程式就緒');
    await sleep(200);
    A.shot('solo-01-menu');
    check('連線狀態顯示「單機模式 · 不需要網路」', /單機模式 · 不需要網路/.test(text('conn')), text('conn'));
    check('按鈕寫「開始對戰」、可以按', /開始對戰/.test(text('join')) && !$('join').disabled, text('join'));
    check('標題寫單機模式和版本 V0.2.2', /單機模式/.test(text('menu').slice(0, 200)) && /V0\.2\.2/.test($('menu').textContent) && /單機/.test(doc.title), doc.title);
    const tabStyle = (t) => A.win.getComputedStyle(doc.querySelector('#lobby-tabs [data-tab="' + t + '"]')).display;
    check('單機用不到的排行榜、玩家資料分頁收起來', tabStyle('board') === 'none' && tabStyle('profile') === 'none' && tabStyle('play') !== 'none' && tabStyle('loadout') !== 'none',
      ['play', 'loadout', 'codex', 'board', 'profile'].map((t) => t + ':' + tabStyle(t)).join(' '));
    check('有「回到線上對戰」的連結', !!$('solo-link') && /回到線上對戰/.test(text('solo-link')) && !/solo/.test($('solo-link').querySelector('a').getAttribute('href')), $('solo-link') && $('solo-link').querySelector('a').getAttribute('href'));
    const botBtns = doc.querySelectorAll('#solo-bots [data-bots]'), lvBtns = doc.querySelectorAll('#solo-levels [data-level]');
    check('大廳有電腦對手數量（6 個選項）和難度（3 個選項）', botBtns.length === 6 && lvBtns.length === 3,
      Array.from(botBtns).map((b) => b.textContent).join(' ') + '｜' + Array.from(lvBtns).map((b) => b.textContent).join(' '));
    check('預設 5 名、普通', PA.SOLO.bots === 5 && PA.SOLO.level === 'normal' && doc.querySelector('#solo-bots .on').getAttribute('data-bots') === '5' && doc.querySelector('#solo-levels .on').getAttribute('data-level') === 'normal',
      PA.SOLO.bots + ' / ' + PA.SOLO.level);
    click(doc.querySelector('#solo-bots [data-bots="3"]')); await sleep(80);
    click(doc.querySelector('#solo-levels [data-level="hard"]')); await sleep(80);
    const saved = JSON.parse(A.win.localStorage.getItem('pixel-arena-solo-v1') || 'null');
    check('選 3 名、困難：按鈕亮起、設定存在瀏覽器', PA.SOLO.bots === 3 && PA.SOLO.level === 'hard' && saved && saved.bots === 3 && saved.level === 'hard' &&
      doc.querySelector('#solo-bots .on').getAttribute('data-bots') === '3' && doc.querySelector('#solo-levels .on').getAttribute('data-level') === 'hard', J(saved));
    click(doc.querySelector('#lobby-tabs [data-tab="loadout"]')); await sleep(300);
    check('配置分頁可以開，說明寫配置存在這個瀏覽器', /單機模式：配置存在這個瀏覽器/.test($('pane-loadout').textContent), ($('pane-loadout').textContent.match(/單機模式[^。]*。/) || ['（沒有）'])[0]);
    click(doc.querySelector('#lobby-tabs [data-tab="play"]')); await sleep(300);

    // ---- 開始對戰
    await startMatch(A, 'ffa', 'warehouse');
    const srv = A.srv();
    const names = Object.values(PA.Net.roster).map((r) => r.name);
    check('按「開始對戰」：進入遊戲，自己＋3 名電腦對手', PA.Net.joined && !visible('menu') && names.length === 4 && names.filter((n) => /^電腦·/.test(n)).length === 3, names.join('、'));
    check('模式和地圖是選好的（自由混戰、工業倉庫），房間在瀏覽器裡', PA.Net.modeId === 'ffa' && PA.Net.mapId === 'warehouse' && srv && srv.room && /^solo\d+$/.test(srv.room.id), PA.Net.modeId + ' / ' + PA.Net.mapId + ' / ' + (srv && srv.room && srv.room.id));
    await sleep(600);
    check('右上角顯示「單機 · 電腦 3 名（困難）」', /單機 · 電腦 3 名（困難）/.test(text('hud-info')), text('hud-info'));
    check('HUD：生命、武器、技能欄都有', /100/.test(text('hud-hp-num')) && /手槍/.test(text('hud-weapon-name')) && /超速/.test(text('hud-skill-name-2')), text('hud-hp-num') + ' ' + text('hud-weapon-name') + ' ' + text('hud-skill-name-2'));
    check('畫面上看得到 4 個角色', PA.Game.debug().ents === 4, 'ents=' + PA.Game.debug().ents);
    A.shot('solo-02-game');

    // ---- 電腦對手會打起來
    const isBot = (id) => { const p = srv.room && srv.room.byId.get(id); return !!p && !!p.bot; };
    const botHit = () => A.evs('hit', (e) => isBot(e[2]));
    await A.waitFor(() => botHit().length > 0, 30000);
    const bh = botHit();
    check('電腦對手會開火打人（30 秒內）', bh.length > 0, bh.length + ' 次命中；電腦開火 ' + A.evs('shot', (e) => isBot(e[1])).length + ' 次');

    // ---- 鍵盤滑鼠
    A.protect();
    await A.waitAlive();
    const me = PA.Net.myId;
    let mv = null;
    for (const k of ['KeyD', 'KeyA', 'KeyS', 'KeyW']) {      // 撞牆的話換個方向再試
      const r = await holdKey(A, k, 900);
      if (!mv || r.d > mv.d) mv = r;
      if (mv.d > 30) break;
    }
    check('按住方向鍵：角色移動', mv.d > 30, '移動 ' + Math.round(mv.d) + ' px（dx ' + Math.round(mv.dx) + '，dy ' + Math.round(mv.dy) + '）');
    const pred = PA.Game.debug().net;
    const gap = pred ? Math.hypot(pred.predX - A.me().x, pred.predY - A.me().y) : 999;
    check('前端的預測位置跟瀏覽器裡的伺服器一致（差距小於 8 px）', gap < 8, Math.round(gap * 10) / 10 + ' px，修正 ' + (pred && pred.corrections) + ' 次');
    const shots0 = A.evs('shot', (e) => e[1] === me).length;
    A.mouseMove(900, 360); A.mouseDown(0); await sleep(700); A.mouseUp(0); await sleep(250);
    const shots1 = A.evs('shot', (e) => e[1] === me).length;
    check('滑鼠瞄準、按住左鍵：開槍', shots1 - shots0 > 0, (shots1 - shots0) + ' 發；彈匣 ' + text('hud-mag'));
    A.key('keydown', 'KeyR'); await sleep(40); A.key('keyup', 'KeyR');
    await A.waitFor(() => /12/.test(text('hud-mag')), 4000);
    check('按 R 裝填：彈匣回到 12 發', /12/.test(text('hud-mag')), text('hud-mag') + '/' + text('hud-res'));
    A.key('keydown', 'Digit2'); await sleep(40); A.key('keyup', 'Digit2');
    await A.waitFor(() => /拳頭/.test(text('hud-weapon-name')), 2000);
    check('按 2 換成拳頭', /拳頭/.test(text('hud-weapon-name')) && A.evs('w', (e) => e[1] === me).length > 0, text('hud-weapon-name'));
    A.key('keydown', 'Digit1'); await sleep(40); A.key('keyup', 'Digit1');
    await A.waitFor(() => /手槍/.test(text('hud-weapon-name')), 2000);
    // 超速發動時伺服器送出 ['fs', id, 3, ...]（3 = 超速）
    const rush = (P, id) => P.evs('fs', (e) => e[1] === id && e[2] === 3).length;
    const sk0 = rush(A, me), x0 = A.me().x, y0 = A.me().y;
    A.key('keydown', 'KeyC'); await sleep(80); A.key('keyup', 'KeyC');
    await A.waitFor(() => rush(A, me) > sk0, 1500);
    await sleep(500);
    check('按 C 放技能（超速）：往前衝', rush(A, me) > sk0, '衝了 ' + Math.round(Math.hypot(A.me().x - x0, A.me().y - y0)) + ' px');
    const th0 = A.evs('th', (e) => e[1] === me).length;
    for (let i = 0; i < 3 && A.evs('th', (e) => e[1] === me).length === th0; i++) {   // 剛衝刺完可能還在收招：沒丟出去就再按一次
      await A.waitAlive();
      A.key('keydown', 'KeyG'); await sleep(80); A.key('keyup', 'KeyG');
      await A.waitFor(() => A.evs('th', (e) => e[1] === me).length > th0, 900);
    }
    check('按 G 丟手榴彈', A.evs('th', (e) => e[1] === me).length > th0, '剩 ' + text('hud-throw-num') + ' 顆');

    // ---- 設定打開時暫停
    A.key('keydown', 'Escape'); A.key('keyup', 'Escape'); await sleep(200);
    const t0 = A.tick(); await sleep(700); const t1 = A.tick();
    check('按 Esc 打開設定：對戰暫停，畫面上有說明', PA.HUD.settingsOpen && PA.SOLO.paused && t1 === t0 && /打開設定時對戰會暫停/.test(text('settings')), 'tick ' + t0 + ' → ' + t1);
    A.key('keydown', 'Escape'); A.key('keyup', 'Escape'); await sleep(700);
    const t2 = A.tick();
    check('再按 Esc 關掉設定：對戰繼續', !PA.HUD.settingsOpen && !PA.SOLO.paused && t2 - t1 >= 10, 'tick ' + t1 + ' → ' + t2);

    // ---- 斷線重接（net.js 的自動重連）
    const roomId = srv.room.id, size0 = srv.room.players.size;
    PA.Net.debugDrop();
    await A.waitFor(() => !PA.Net.joined || PA.Net.reconnecting, 1500);
    await A.waitFor(() => PA.Net.joined && !PA.Net.reconnecting && PA.Net.myId === me, 6000, '斷線後接回');
    await sleep(400);
    check('模擬斷線：自動接回同一場、同一個角色', PA.Net.joined && srv.room && srv.room.id === roomId && PA.Net.myId === me && srv.room.players.size === size0, roomId + ' id ' + PA.Net.myId);

    // ---- 離開
    A.key('keydown', 'Escape'); A.key('keyup', 'Escape'); await sleep(200);
    click($('leave')); await A.waitFor(() => visible('menu'), 3000, '離開回大廳');
    await sleep(300);
    check('「離開戰場」：回到大廳，瀏覽器裡的房間收掉', visible('menu') && !PA.Net.joined && !srv.room, 'room=' + (srv.room && srv.room.id));
    click(doc.querySelector('#solo-bots [data-bots="5"]')); await sleep(80);
    await startMatch(A, 'melee');
    const names2 = Object.values(PA.Net.roster).map((r) => r.name);
    check('離開後再開一場（近戰模式、5 名）：新房間', PA.Net.joined && names2.length === 6 && srv.room && srv.room.id !== roomId && PA.Net.modeId === 'melee', srv.room && srv.room.id + '：' + names2.join('、'));
    check('瀏覽器裡的伺服器沒有出錯', srv.errors === 0, 'errors=' + srv.errors);
    A.key('keydown', 'Escape'); A.key('keyup', 'Escape'); await sleep(100); click($('leave')); await sleep(300);

    A.dom.window.close();

    // ---- 線上模式（網址沒有 ?solo）照舊連伺服器，主畫面多一個單機入口
    const ioClient = require('socket.io-client').io;
    let onlineSock = null;
    const C = makePage('http://127.0.0.1:' + PORT + '/', (win) => {
      win.io = function () { onlineSock = ioClient('http://127.0.0.1:' + PORT, { transports: ['websocket'], forceNew: true }); return onlineSock; };
    });
    pages.push(C);
    await C.waitFor(() => /已連線/.test(C.text('conn')), 4000, '線上模式連線');
    const link = C.$('solo-link') && C.$('solo-link').querySelector('a');
    check('線上模式照常：連上真的伺服器、按鈕還是「快速加入」，主畫面多一個「單機模式」連結', C.PA.SOLO === null && /已連線/.test(C.text('conn')) && /快速加入/.test(C.text('join')) && !!link && /\?solo$/.test(link.getAttribute('href')) && /單機模式/.test(link.textContent),
      C.text('conn') + '；連結 ' + (link && link.getAttribute('href')));
    if (onlineSock) onlineSock.disconnect();
    C.dom.window.close();
    await server.stop(); server = null;

    // ================================================================ B. 單獨的單機版，觸控
    console.log('\n■ B. 單獨的單機版（不連任何伺服器，觸控操作）');
    const SIM = bundle(ROOT);
    const B = makePage('http://solo.invalid/pixel-arena/index.html', (win) => {
      win.PA_SOLO = true;
      win.eval(SIM);
      win.localStorage.setItem('pixel-arena-settings-v1', JSON.stringify({ name: '觸控測試員', controls: 'touch' }));
      win.localStorage.setItem('pixel-arena-solo-v1', JSON.stringify({ bots: 1, level: 'easy' }));
    });
    pages.push(B);
    await sleep(500);
    const PB = B.PA;
    check('PA_SOLO = true：單機模式（單獨版），一打開就能開始', PB.SOLO && PB.SOLO.standalone === true && !!PB.SOLO.server && !B.$('join').disabled, B.text('conn'));
    check('單獨版不去伺服器拿程式、也沒有「回到線上對戰」', !B.doc.querySelector('script[src="/solo/sim.js"]') && !B.$('solo-link'), '');
    check('記得上次的選擇（1 名、簡單）', PB.SOLO.bots === 1 && PB.SOLO.level === 'easy', PB.SOLO.bots + ' / ' + PB.SOLO.level);
    await startMatch(B, 'ffa', 'ruins');
    const rB = Object.values(PB.Net.roster).map((r) => r.name);
    check('開始對戰：自己＋1 名電腦對手，用觸控介面', PB.Net.joined && rB.length === 2 && PB.Touch.active && PB.Touch.ingame && B.doc.body.classList.contains('touch'), rB.join('、') + '；' + J({ active: PB.Touch.active, ingame: PB.Touch.ingame }));
    check('右上角顯示「單機 · 電腦 1 名（簡單）」', /單機 · 電腦 1 名（簡單）/.test(B.text('hud-info')), B.text('hud-info'));
    B.protect();
    await B.waitAlive();
    const meB = PB.Net.myId;
    const zone = B.$('touch-zone'), fire = B.$('touch-fire');
    // 左邊拇指：按下、往右拖
    async function drag(dx, dy, ms) {
      await B.waitAlive();
      const m = B.me(), x0 = m.x, y0 = m.y;
      B.pointer(zone, 'pointerdown', 2, 220, 480); await sleep(30);
      B.pointer(zone, 'pointermove', 2, 220 + dx, 480 + dy);
      await sleep(ms);
      const t = PB.Touch.debug();
      B.pointer(zone, 'pointerup', 2, 220 + dx, 480 + dy); await sleep(150);
      const m2 = B.me();
      return { d: Math.hypot(m2.x - x0, m2.y - y0), dx: m2.x - x0, dy: m2.y - y0, mag: t.move.mag };
    }
    // 撞牆的話換個方向再試
    let tm = null;
    for (const [dx, dy] of [[80, 0], [-80, 0], [0, 80], [0, -80]]) {
      const r = await drag(dx, dy, 900);
      if (!tm || r.d > tm.d) tm = r;
      if (tm.d > 30) break;
    }
    check('左邊移動搖桿：角色移動', tm.d > 30 && tm.mag > 0.5, '移動 ' + Math.round(tm.d) + ' px（dx ' + Math.round(tm.dx) + '，dy ' + Math.round(tm.dy) + '），搖桿 ' + Math.round(tm.mag * 100) + '%');
    const fs0 = B.evs('shot', (e) => e[1] === meB).length;
    const fd = PB.Touch.debug().size;
    B.pointer(fire, 'pointerdown', 3, fd.fx, fd.fy); await sleep(30);
    B.pointer(fire, 'pointermove', 3, fd.fx + 70, fd.fy);       // 拖曳＝手動瞄準往右
    await sleep(700);
    B.pointer(fire, 'pointerup', 3, fd.fx + 70, fd.fy); await sleep(250);
    const fs1 = B.evs('shot', (e) => e[1] === meB).length;
    check('右邊攻擊搖桿：按住拖曳就開槍', fs1 - fs0 > 0, (fs1 - fs0) + ' 發');
    const k2 = B.$('touch-k2'), sb0 = rush(B, meB);
    const kr = k2.getBoundingClientRect();
    B.pointer(k2, 'pointerdown', 4, kr.left + 5, kr.top + 5); await sleep(120); B.pointer(k2, 'pointerup', 4, kr.left + 5, kr.top + 5);
    await B.waitFor(() => rush(B, meB) > sb0, 1500);
    check('技能按鈕（第三格，超速）', rush(B, meB) > sb0, '');
    const menuBtn = B.$('touch-menu');
    if (menuBtn) {
      B.pointer(menuBtn, 'pointerdown', 5, 10, 10); await sleep(60); B.pointer(menuBtn, 'pointerup', 5, 10, 10); await sleep(300);
      const u0 = B.tick(); await sleep(500); const u1 = B.tick();
      check('觸控的選單按鈕打開設定：對戰暫停', PB.HUD.settingsOpen && u1 === u0, 'tick ' + u0 + ' → ' + u1);
    } else check('觸控的選單按鈕打開設定：對戰暫停', false, '找不到 #touch-menu');
    B.shot('solo-03-touch');
    check('瀏覽器裡的伺服器沒有出錯', B.srv().errors === 0, 'errors=' + B.srv().errors);
    B.dom.window.close();

    // ================================================================ C. tools/build-solo.js 做出來的單機版
    console.log('\n■ C. 打包好的單機版檔案（tools/build-solo.js）');
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pa-solo-'));
    try {
      const built = require('../tools/build-solo.js').build(ROOT, tmp);
      const dirHtml = fs.readFileSync(path.join(tmp, 'solo', 'index.html'), 'utf8');
      const oneHtml = fs.readFileSync(built.single.file, 'utf8');
      check('做出資料夾版（index.html＋程式）和單一檔案版', fs.existsSync(path.join(tmp, 'solo', 'solo', 'sim.js')) && /window\.PA_SOLO = true/.test(dirHtml) && built.single.bytes > 300000,
        built.folder.files + ' 個檔案；單一檔案 ' + Math.round(built.single.bytes / 1024) + ' KB');
      check('單一檔案版沒有引用任何外部檔案', !/<script[^>]*\ssrc=/.test(oneHtml) && !/<link[^>]*stylesheet/.test(oneHtml) && /<title>PIXEL ARENA 單機模式<\/title>/.test(oneHtml), '');

      const D = makePage('http://solo.invalid/game/index.html', null, { html: dirHtml, base: path.join(tmp, 'solo') });
      pages.push(D);
      await sleep(400);
      check('資料夾版：程式都用相對路徑載入，一打開就是單機模式', D.scripts.every((x) => !/^\/|^https?:/.test(x)) && D.PA.SOLO && D.PA.SOLO.standalone && !!D.PA.SOLO.server && !D.$('join').disabled, D.text('conn'));
      await startMatch(D, 'ffa', 'city');
      const s0 = D.PA.SOLO.steps; await sleep(3000);
      check('資料夾版：開始對戰、持續進行（預設 5 名普通）', D.PA.Net.joined && Object.keys(D.PA.Net.roster).length === 6 && D.PA.SOLO.steps - s0 > 60 && D.srv().errors === 0,
        '3 秒推進 ' + (D.PA.SOLO.steps - s0) + ' tick；' + D.text('hud-info'));
      D.dom.window.close();

      const S = makePage('http://solo.invalid/pixel-arena-solo.html', (win) => {
        win.localStorage.setItem('pixel-arena-solo-v1', JSON.stringify({ bots: 7, level: 'hard' }));
      }, { html: oneHtml, inline: true });
      pages.push(S);
      await sleep(400);
      check('單一檔案版：一打開就是單機模式', S.PA && S.PA.SOLO && S.PA.SOLO.standalone && !!S.PA.SOLO.server && !S.$('join').disabled && /單機模式/.test(S.doc.title), S.text('conn'));
      await startMatch(S, 'timed', 'base');
      const s1 = S.PA.SOLO.steps; await sleep(4000);
      const botShots = S.evs('shot').length + S.evs('fs').length;
      check('單一檔案版：開始對戰（7 名困難），電腦對手會攻擊', S.PA.Net.joined && Object.keys(S.PA.Net.roster).length === 8 && S.PA.SOLO.steps - s1 > 80 && botShots > 0 && S.srv().errors === 0,
        '4 秒推進 ' + (S.PA.SOLO.steps - s1) + ' tick，攻擊 ' + botShots + ' 次；' + S.text('hud-info'));
      S.shot('solo-04-single-file');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) {
    errors.push('測試中斷：' + (e.stack || e.message));
  }

  for (const p of pages) { try { p.dom.window.close(); } catch (e) { /* 已經關了 */ } }
  if (server) { try { await server.stop(); } catch (e) { /* 已經關了 */ } }
  const bad = checks.filter((c) => !c.ok);
  console.log('\n結果：' + (checks.length - bad.length) + ' 項通過，' + bad.length + ' 項失敗' + (errors.length ? '，' + errors.length + ' 個程式錯誤' : ''));
  if (errors.length) console.log('程式錯誤（' + errors.length + '）：\n' + Array.from(new Set(errors)).slice(0, 12).join('\n---\n'));
  setTimeout(() => process.exit(bad.length || errors.length ? 1 : 0), 200);
})();
