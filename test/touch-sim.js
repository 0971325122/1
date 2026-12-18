'use strict';
/*
 * PIXEL ARENA V0.2.1 - 手機觸控操作的實測（真的 Chromium，模擬手機）
 *
 * ※ V0.3 註記：這一套是照 V0.2.x 的規則寫的（技能欄固定、有碎顱猛擊），還沒有改成 V0.3「技能跟著武器走」，
 *   現在直接跑會有不少項目對不上。V0.3 的前端檢查改用不需要另外裝套件的 test/client-smoke.js（npm run test:smoke）。
 *
 * 用 Playwright 開一個真的 Chromium，把視窗設成手機（橫向 800×360、可觸控、devicePixelRatio 2），
 * 接上真正的伺服器（開測試後門），旁邊放一個真的 Socket.IO 連線當對手，然後用 Chrome DevTools 的觸控事件
 * （可以同時好幾根手指）實際按畫面上的按鈕：
 *   大廳版面、用手指點「快速加入」、按鈕互不重疊、左搖桿走路與衝刺、攻擊搖桿自動瞄準與手動瞄準、
 *   一手走路一手開火（多點觸控）、超速、手榴彈（點一下自動丟、拖曳輕拋）、換武器、裝填、撿武器、
 *   排行榜、設定按鈕、直向提示、設定改成鍵盤滑鼠；
 * 最後再開一個「電腦」視窗（沒有觸控），確認觸控介面不會出現、鍵盤滑鼠照舊能走能打。
 *
 * 命中、傷害一律看伺服器的狀態（測試後門），不看畫面。
 * 注意：這是模擬手機的瀏覽器，不是真的手機。真實手感、手指遮擋、各家手機瀏覽器的差異驗不到。
 *
 *   需要 Playwright（npm install --no-save playwright）和一個 Chromium：
 *     PA_CHROMIUM=/path/to/chrome   用指定的 Chromium（沒有設就用 Playwright 自己下載的那個）
 *     PA_PLAYWRIGHT=/path/to/playwright   Playwright 不在這個專案的 node_modules 時，指定它的位置
 *   執行： npm run test:touch
 */
const fs = require('fs'), path = require('path');
const H = require('./harness.js');
const { ROOT, OUT, CFG, sleep, Bot } = H;
const MAPS = require('../shared/maps.js');
const W = require('../shared/weapons.js');
const { WEAPONS, SKILLS } = W;

const PORT = parseInt(process.env.TEST_PORT, 10) || 3993;
const URL = 'http://127.0.0.1:' + PORT + '/';
const MAP_ID = 'warehouse';
const MAP = MAPS.get(MAP_ID);
const F = H.finder(MAP);
const PISTOL = WEAPONS.findIndex((w) => w.id === 'pistol');
const FISTS = WEAPONS.findIndex((w) => w.id === 'fists');
fs.mkdirSync(OUT, { recursive: true });

function loadPlaywright() {
  const tries = [process.env.PA_PLAYWRIGHT, 'playwright', 'playwright-core'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch (e) { /* 試下一個 */ } }
  return null;
}

const checks = [];
function check(name, ok, info) { checks.push({ name, ok: !!ok, info }); console.log((ok ? '  ✓ ' : '  ✗ ') + name + (info !== undefined && info !== '' ? '　→ ' + info : '')); }
const J = (o) => JSON.stringify(o);
const r1 = (v) => Math.round(v * 10) / 10;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); }

(async function main() {
  const pw = loadPlaywright();
  if (!pw) { console.log('找不到 Playwright：先 npm install --no-save playwright，或用 PA_PLAYWRIGHT 指定位置。這次沒有執行任何測試。'); process.exit(1); }
  const launchOpts = { headless: true, args: ['--no-sandbox', '--no-zygote', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  if (process.env.PA_CHROMIUM) launchOpts.executablePath = process.env.PA_CHROMIUM;
  let browser;
  try { browser = await pw.chromium.launch(launchOpts); } catch (e) {
    console.log('開不了 Chromium（' + e.message.split('\n')[0] + '）。用 PA_CHROMIUM 指定瀏覽器的位置。這次沒有執行任何測試。'); process.exit(1);
  }

  const server = await H.startServer(PORT, { PA_TEST_HOOKS: '1', PA_TEST_CRIT: 'off' });
  const bots = [];
  const errors = [];
  let page, ctx;

  // 抓住頁面自己的 Socket.IO 連線，測試才能用測試後門（瞬移、補血、查伺服器狀態）
  const HOOK = `(() => { let real; Object.defineProperty(window, 'io', { configurable: true,
      get() { return real && function () { const s = real.apply(this, arguments); window.__paSock = s; return s; }; },
      set(v) { real = v; } }); })();`;
  async function openPage(opts) {
    const c = await browser.newContext(opts);
    await c.addInitScript(HOOK);
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push('頁面錯誤：' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console.error：' + m.text()); });
    await p.goto(URL, { waitUntil: 'load' });
    await p.waitForFunction(() => window.PA && PA.Net && PA.Net.status === 'online', null, { timeout: 8000 });
    return { c, p };
  }

  try {
    // ================================================================ 手機（橫向）
    console.log('\n■ 手機橫向 800×360：大廳');
    ({ c: ctx, p: page } = await openPage({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }));
    const cdp = await ctx.newCDPSession(page);
    const sdbg = (d) => page.evaluate((d) => new Promise((r) => window.__paSock.emit('dbg', d, r)), d);
    const ev = (f) => page.evaluate(f);

    // ---- 觸控：用 DevTools 的觸控事件，可以同時好幾根手指
    const fingers = new Map();
    let nextId = 1;
    const pts = () => Array.from(fingers.entries()).map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 6, radiusY: 6, force: 1 }));
    async function down(x, y) { const id = nextId++; fingers.set(id, { x, y }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts() }); return id; }
    async function move(id, x, y, steps) {
      const f = fingers.get(id); const n = steps || 6; const x0 = f.x, y0 = f.y;
      for (let i = 1; i <= n; i++) { f.x = x0 + (x - x0) * i / n; f.y = y0 + (y - y0) * i / n; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts() }); await sleep(16); }
    }
    async function up(id) {
      fingers.delete(id);
      if (fingers.size) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts() });   // 其他手指還按著：只放開這一根
      else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    async function tapAt(x, y, ms) { const id = await down(x, y); await sleep(ms || 60); await up(id); }
    const rect = (sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
      return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2, shown: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && !n.classList.contains('hidden') }; }, sel);
    async function tapEl(sel, ms) { const r = await rect(sel); if (!r || !r.shown) throw new Error('畫面上找不到 ' + sel); await tapAt(r.cx, r.cy, ms); return r; }
    const shot = (name) => page.screenshot({ path: path.join(OUT, 'touch-' + name + '.png') }).catch(() => {});

    const lobby = await ev(() => ({
      touch: document.body.classList.contains('touch'),
      touchHelp: !!document.querySelector('.touch-help') && getComputedStyle(document.querySelector('.touch-help')).display !== 'none',
      keyHelp: !!document.querySelector('.key-help') && getComputedStyle(document.querySelector('.key-help')).display !== 'none',
      dbg: PA.Touch.debug()
    }));
    check('偵測到觸控螢幕，自動換成觸控介面', lobby.touch && lobby.dbg.active, J({ active: lobby.dbg.active, auto: lobby.dbg.auto }));
    check('大廳顯示觸控操作說明、不顯示鍵盤說明', lobby.touchHelp && !lobby.keyHelp, '');
    const jr = await rect('#join');
    check('不用捲動就看得到「快速加入」按鈕', jr && jr.shown && jr.y >= 0 && jr.y + jr.h <= 360 + 0.5, jr ? '按鈕在 y ' + r1(jr.y) + '～' + r1(jr.y + jr.h) + '（螢幕高 360）' : '找不到');
    await shot('01-lobby');

    // 對手先進場，再用手指選地圖、點「快速加入」
    const b1 = new Bot('觸控對手', PORT); bots.push(b1);
    const j1 = await b1.join({ mode: 'ffa', map: MAP_ID });
    await page.fill('#name', '手機玩家');
    await tapEl('#lobby-maps [data-map="' + MAP_ID + '"]'); await sleep(200);
    await tapEl('#join');
    await page.waitForFunction(() => PA.Net.joined, null, { timeout: 5000 });
    await sleep(600);
    const g0 = await ev(() => ({ room: PA.Net.room, map: PA.Net.mapId, ingame: document.body.classList.contains('ingame'), t: PA.Touch.debug(), fs: !!document.fullscreenElement, hist: !!(history.state && history.state.paGame) }));
    check('用手指點「快速加入」進入戰場，和對手同房', g0.room === j1.room && g0.map === MAP_ID && g0.ingame && g0.t.ingame, g0.room + ' / ' + g0.map);
    check('加入時切成全螢幕，並擋住「返回」鍵（按返回會打開設定，不會直接離開網頁）', g0.fs && g0.hist, J({ 全螢幕: g0.fs, 返回鍵: g0.hist }));
    await sdbg({ cmd: 'match', start: true, time: 600, score: 99 });

    // ---- 版面：按鈕都在畫面內、互不重疊、也不壓到 HUD
    console.log('\n■ 戰鬥畫面版面');
    const ctrl = ['#touch-fire', '#touch-k0', '#touch-k1', '#touch-k2', '#touch-throw', '#touch-swap', '#touch-reload', '#touch-menu', '#touch-move'];
    const R = {};
    for (const s of ctrl) R[s] = await rect(s);
    const shownCtrl = ctrl.filter((s) => R[s] && R[s].shown);
    check('觸控按鈕都有出現', ['#touch-fire', '#touch-k0', '#touch-k1', '#touch-k2', '#touch-throw', '#touch-swap', '#touch-menu', '#touch-move'].every((s) => R[s] && R[s].shown),
      shownCtrl.map((s) => s.replace('#touch-', '')).join(' '));
    const inside = shownCtrl.filter((s) => R[s].x >= -0.5 && R[s].y >= -0.5 && R[s].x + R[s].w <= 800.5 && R[s].y + R[s].h <= 360.5);
    check('按鈕全部在螢幕內', inside.length === shownCtrl.length, shownCtrl.filter((s) => !inside.includes(s)).join(' ') || '全部在內');
    // 圓形的攻擊搖桿用圓形算，其他用方框（2 px 容許）
    function hitRR(a, b) { return a.x < b.x + b.w - 2 && a.x + a.w > b.x + 2 && a.y < b.y + b.h - 2 && a.y + a.h > b.y + 2; }
    function hitCirc(c, b) { const rad = c.w / 2.3 - 2; const nx = Math.max(b.x, Math.min(c.cx, b.x + b.w)), ny = Math.max(b.y, Math.min(c.cy, b.y + b.h)); return Math.hypot(nx - c.cx, ny - c.cy) < rad; }
    const overlaps = [];
    for (let i = 0; i < shownCtrl.length; i++) for (let k = i + 1; k < shownCtrl.length; k++) {
      const a = shownCtrl[i], b = shownCtrl[k];
      const hit = a === '#touch-fire' ? hitCirc(R[a], R[b]) : (b === '#touch-fire' ? hitCirc(R[b], R[a]) : hitRR(R[a], R[b]));
      if (hit) overlaps.push(a + '×' + b);
    }
    check('觸控按鈕彼此不重疊', overlaps.length === 0, overlaps.join('、') || '大圓直徑 ' + r1(R['#touch-fire'].w) + ' px、技能鈕 ' + r1(R['#touch-k0'].w) + ' px');
    const hudSel = ['#hud-hp', '#hud-weapon', '#hud-score', '#hud-info', '#hud-feed'];
    const hudOver = [];
    for (const hs of hudSel) { const hr = await rect(hs); if (!hr || !hr.shown) continue; for (const s of shownCtrl) if (s !== '#touch-move' && hitRR(hr, R[s])) hudOver.push(hs + '×' + s); }
    check('HUD 面板（生命、武器、比分、連線資訊）不壓到觸控按鈕', hudOver.length === 0, hudOver.join('、') || '');
    const small = shownCtrl.filter((s) => s !== '#touch-menu' && s !== '#touch-move' && Math.min(R[s].w, R[s].h) < 40);
    check('按鈕夠大（至少 40 px 寬，約 7 mm 以上）', small.length === 0, small.join(' ') || '最小 ' + r1(Math.min(...shownCtrl.filter((s) => s !== '#touch-menu' && s !== '#touch-move').map((s) => Math.min(R[s].w, R[s].h)))) + ' px');
    await shot('02-game');

    // ---- 場景
    // 一條橫向空地（上下各 16 px 都沒有障礙物）：所有動作都在這條線上做
    const lane = F.lane(300, true);
    const AX = lane.x, AY = lane.y;
    console.log('    場景：' + J({ x: AX, y: AY }));
    const me = async (x, y, aim) => { await sdbg({ cmd: 'reset' }); await sdbg({ cmd: 'tp', x, y, aim: aim || 0 }); };
    const put = async (b, x, y, hp) => { b.bits = 0; await b.ready(); await b.dbg({ cmd: 'armor', v: 0 }); if (hp) await b.dbg({ cmd: 'hp', hp }); await b.tp(x, y, Math.PI); };
    const hpOf = async (b) => (await b.state()).hp;
    const away = async (b) => { await b.ready(); await b.tp(30, 30, 0); };
    const zone = { x: 140, y: 250 };      // 左半邊、遠離 HUD 的地方

    // ================================================================ 移動搖桿
    console.log('\n■ 左邊移動搖桿');
    await away(b1); await me(AX + 30, AY); await sleep(400);
    const mr = R['#touch-move'].w / 2;
    let s0 = await sdbg({ cmd: 'state' });
    let f1 = await down(zone.x, zone.y); await move(f1, zone.x + mr * 0.55, zone.y, 4);
    const mvd = await ev(() => PA.Touch.debug().move);
    await sleep(700); await up(f1); await sleep(250);
    let s1 = await sdbg({ cmd: 'state' });
    const walk = s1.x - s0.x;
    check('手指放在左半邊往右推：角色往右走', walk > 25 && Math.abs(s1.y - s0.y) < 6, '0.7 秒走了 ' + r1(walk) + ' px，上下偏 ' + r1(s1.y - s0.y) + '；搖桿推到 ' + Math.round(mvd.mag * 100) + '%');
    const mvAfter = await ev(() => PA.Touch.debug().move);
    const s1b = await sdbg({ cmd: 'state' }); await sleep(300); const s1c = await sdbg({ cmd: 'state' });
    check('放開手指就停下來', !mvAfter.on && Math.hypot(s1c.x - s1b.x, s1c.y - s1b.y) < 1, '放開後 0.3 秒又動了 ' + r1(Math.hypot(s1c.x - s1b.x, s1c.y - s1b.y)) + ' px');
    await me(AX + 30, AY); await sleep(300);
    s0 = await sdbg({ cmd: 'state' });
    f1 = await down(zone.x, zone.y); await move(f1, zone.x + mr * 1.3, zone.y, 4);
    const spr = await ev(() => document.getElementById('touch-move').classList.contains('sprint'));
    await sleep(700); await up(f1); await sleep(250);
    s1 = await sdbg({ cmd: 'state' });
    const run = s1.x - s0.x;
    check('推到底 = 衝刺：比輕推走得快，體力有消耗', run > walk * 1.2 && s1.st < CFG.STAMINA_MAX && spr, '0.7 秒 ' + r1(run) + ' px（輕推 ' + r1(walk) + '）；體力 ' + r1(s1.st) + '/' + CFG.STAMINA_MAX);
    await me(AX + 150, AY); await sleep(300);
    s0 = await sdbg({ cmd: 'state' });
    f1 = await down(zone.x, zone.y); await move(f1, zone.x - mr * 0.42, zone.y - mr * 0.42, 4);
    await sleep(600); await up(f1); await sleep(250);
    s1 = await sdbg({ cmd: 'state' });
    check('往左上推：斜著走（8 方向）', s1.x < s0.x - 10 && s1.y < s0.y - 10, 'dx ' + r1(s1.x - s0.x) + '、dy ' + r1(s1.y - s0.y));

    // ================================================================ 攻擊搖桿
    console.log('\n■ 右邊攻擊搖桿');
    const FC = { x: R['#touch-fire'].cx, y: R['#touch-fire'].cy }, FR = R['#touch-fire'].w / 2;
    await me(AX + 40, AY, Math.PI); await put(b1, AX + 140, AY + 10); await sleep(400);
    let h0 = await hpOf(b1);
    const ammo0 = (await sdbg({ cmd: 'state' })).ammo.mag;
    let f2 = await down(FC.x, FC.y); await sleep(450);
    const tgt = await ev(() => PA.Touch.debug().target);
    await up(f2); await sleep(300);
    let st = await sdbg({ cmd: 'state' });
    const want = Math.atan2(10, 100);
    check('按住攻擊鈕不拖：自動瞄準畫面上最近的敵人並開火', (await hpOf(b1)) < h0 && angDiff(st.aim, want) < 0.15 && tgt === j1.id,
      '對手 ' + h0 + ' → ' + (await hpOf(b1)) + '；伺服器瞄準 ' + r1(st.aim) + '（對手方向 ' + r1(want) + '）；彈匣 ' + ammo0 + ' → ' + st.ammo.mag);
    await shot('03-fire-auto');
    await away(b1); await me(AX + 150, AY, 0); await sleep(300);
    const m0 = (await sdbg({ cmd: 'state' })).ammo.mag;
    f2 = await down(FC.x, FC.y); await move(f2, FC.x, FC.y - FR * 0.7, 4); await sleep(350);
    st = await sdbg({ cmd: 'state' });
    await up(f2); await sleep(200);
    check('拖曳攻擊鈕：手動瞄準拖的方向（往上拖 = 朝上打）', angDiff(st.aim, -Math.PI / 2) < 0.12 && st.ammo.mag < m0, '伺服器瞄準 ' + r1(st.aim) + '（朝上 ' + r1(-Math.PI / 2) + '）；彈匣 ' + m0 + ' → ' + st.ammo.mag);
    await sleep(500);
    st = await sdbg({ cmd: 'state' });
    check('放開後保持剛才瞄的方向', angDiff(st.aim, -Math.PI / 2) < 0.12, '瞄準 ' + r1(st.aim));

    // 一手走路、一手開火
    await me(AX + 30, AY, 0); await put(b1, AX + 220, AY - 8); await sleep(400);
    h0 = await hpOf(b1); s0 = await sdbg({ cmd: 'state' });
    f1 = await down(zone.x, zone.y); await move(f1, zone.x + mr * 0.6, zone.y, 3);
    f2 = await down(FC.x, FC.y);
    await sleep(700);
    const both = await ev(() => PA.Touch.debug());
    await up(f2); await up(f1); await sleep(300);
    s1 = await sdbg({ cmd: 'state' });
    check('兩根手指同時按：一邊走一邊開火（多點觸控）', s1.x - s0.x > 20 && (await hpOf(b1)) < h0 && both.move.on && both.fire.on,
      '走了 ' + r1(s1.x - s0.x) + ' px；對手 ' + h0 + ' → ' + (await hpOf(b1)));
    const after2 = await ev(() => PA.Touch.debug());
    check('兩根手指都放開後，移動和攻擊都停止', !after2.move.on && !after2.fire.on, '');

    // ================================================================ 技能
    console.log('\n■ 技能按鈕');
    const sk2 = await ev(() => document.getElementById('touch-k2').title || '');
    await sdbg({ cmd: 'cd0' }); await me(AX + 60, AY, Math.PI); await put(b1, AX + 150, AY); await sleep(400);
    await tapEl('#touch-k2', 80); await sleep(900);
    st = await sdbg({ cmd: 'state' });
    check('點第三個技能鈕（超速）：自動朝敵人衝刺並命中，伺服器開始冷卻', (await hpOf(b1)) === 100 - SKILLS.rush.damageMult * 20 || ((await hpOf(b1)) < 100 && st.cds.rush > 1),
      '對手 hp ' + (await hpOf(b1)) + '；超速冷卻 ' + r1(st.cds.rush) + ' 秒' + (sk2 ? '；' + sk2 : ''));
    await sleep(300);
    const cdShown = await ev(() => { const b = document.getElementById('touch-k2'); return { cd: b.classList.contains('cool') || /\d/.test(b.querySelector('b').textContent), txt: b.querySelector('b').textContent }; });
    check('技能鈕上顯示冷卻倒數', cdShown.cd, '「' + cdShown.txt + '」');
    await sdbg({ cmd: 'cd0' }); await away(b1); await me(AX + 250, AY); await sleep(300);
    f1 = await down(zone.x, zone.y); await move(f1, zone.x - mr * 0.5, zone.y, 3); await sleep(200); await up(f1); await sleep(300);   // 先往左走一小步：面向左邊
    s0 = await sdbg({ cmd: 'state' });
    await tapEl('#touch-k2', 80); await sleep(900);
    s1 = await sdbg({ cmd: 'state' });
    check('附近沒有敵人時：朝剛才移動的方向（左）衝刺', Math.abs((s0.x - s1.x) - SKILLS.rush.distance) < 16, '往左衝了 ' + r1(s0.x - s1.x) + ' px（規格 ' + SKILLS.rush.distance + '）');

    // 碎顱猛擊要按住蓄力
    await sdbg({ cmd: 'cd0' }); await me(AX + 60, AY, 0); await put(b1, AX + 80, AY); await sleep(400);
    const k0 = await rect('#touch-k0');
    const f3 = await down(k0.cx, k0.cy); await sleep(1100);        // 規格：至少蓄力 0.8 秒
    const charge = await ev(() => PA.Net.me.ch || 0);
    await up(f3); await sleep(700);
    check('按住第一個技能鈕（碎顱猛擊）會蓄力，放開才出手', charge >= 1 && (await hpOf(b1)) === 100 - SKILLS.skull.damage, '蓄力 ' + Math.round(charge * 100) + '%；對手 hp ' + (await hpOf(b1)));

    // ================================================================ 投擲
    console.log('\n■ 投擲按鈕');
    await sdbg({ cmd: 'cd0' }); await sdbg({ cmd: 'thr', id: 'frag', n: 2 });
    await me(AX + 40, AY, Math.PI); await put(b1, AX + 140, AY); await sleep(400);
    b1.clear();
    await tapEl('#touch-throw', 80); await sleep(300);
    st = await sdbg({ cmd: 'state' });
    const flying = st.grenades;
    await sleep(1800);
    const gh = 100 - (await hpOf(b1));
    check('點一下投擲鈕：自動丟向最近的敵人，爆炸傷到對手', flying === 1 && gh > 0 && st.thr.n === 1, '飛行中 ' + flying + ' 顆、剩 ' + st.thr.n + ' 顆；對手受到 ' + gh + ' 傷害');
    await sdbg({ cmd: 'cd0' }); await away(b1); await me(AX + 150, AY, 0); await sleep(300);
    const tr = await rect('#touch-throw');
    const f4 = await down(tr.cx, tr.cy); await move(f4, tr.cx, tr.cy - FR * 0.7, 5);
    const preview = await ev(() => PA.Touch.debug());
    await shot('04-throw-aim');
    await up(f4); await sleep(200);
    st = await sdbg({ cmd: 'state' });
    check('拖曳投擲鈕：朝拖的方向丟（往上），拖得短是輕拋', st.grenades === 1 && angDiff(st.aim, -Math.PI / 2) < 0.15, '瞄準 ' + r1(st.aim) + '；飛行中 ' + st.grenades + ' 顆');
    await sleep(1800);

    // ================================================================ 換武器、裝填、撿武器
    console.log('\n■ 換武器、裝填、撿東西');
    await me(AX + 150, AY, 0); await sleep(300);
    st = await sdbg({ cmd: 'state' });
    const w0 = st.w;
    await tapEl('#touch-swap'); await sleep(400);
    const w1 = (await sdbg({ cmd: 'state' })).w;
    await tapEl('#touch-swap'); await sleep(400);
    const w2 = (await sdbg({ cmd: 'state' })).w;
    check('換武器鈕：在兩把武器之間切換（按一下換、再按換回來）', st.slots.length === 2 && w1 !== w0 && st.slots.includes(w1) && w2 === w0, [w0, w1, w2].map((i) => WEAPONS[i] ? WEAPONS[i].name : i).join(' → '));
    if ((await sdbg({ cmd: 'state' })).w !== PISTOL) { await tapEl('#touch-swap'); await sleep(400); }
    const fistHide = w0 === FISTS || w1 === FISTS;
    await sdbg({ cmd: 'ammo', mag: 3, res: 48 }); await sleep(300);
    await tapEl('#touch-reload'); await sleep(250);
    const rl = await ev(() => PA.Net.me.rl || 0);
    await sleep(1500);
    st = await sdbg({ cmd: 'state' });
    check('裝填鈕：彈匣不滿時可以按，按了開始裝填', rl > 0 && st.ammo.mag > 3, '裝填進度 ' + Math.round(rl * 100) + '%；之後彈匣 ' + st.ammo.mag + (fistHide ? '（拿拳頭時這顆鈕會收起來）' : ''));
    await sdbg({ cmd: 'item', kind: 'weapon', sub: 'smg', x: AX + 160, y: AY, life: 30 }); await sleep(500);
    const use = await rect('#touch-use');
    const useText = await ev(() => document.getElementById('touch-use').textContent);
    check('走到地上的武器旁：出現「撿起」按鈕', use && use.shown && /撿起/.test(useText), useText);
    if (use && use.shown) { await tapAt(use.cx, use.cy, 60); await sleep(500); }
    st = await sdbg({ cmd: 'state' });
    const smg = WEAPONS.findIndex((w) => w.id === 'smg');
    check('點「撿起」：拿到那把武器', st.slots.includes(smg), '武器欄 ' + st.slots.map((i) => WEAPONS[i] ? WEAPONS[i].name : i).join('、'));
    // 點 HUD 武器欄直接換
    const slotR = await page.evaluate(() => Array.from(document.querySelectorAll('#hud-slots .slot')).map((s) => { const r = s.getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width }; }));
    if (slotR.length > 1) { await tapAt(slotR[1].cx, slotR[1].cy, 60); await sleep(400); }
    const ws = (await sdbg({ cmd: 'state' }));
    check('點右上角武器欄的第二格：換成那一把', slotR.length > 1 && ws.w === ws.slots[1], '格子 ' + slotR.length + ' 個、寬 ' + (slotR[0] ? r1(slotR[0].w) : '-') + ' px；現在 ' + (WEAPONS[ws.w] ? WEAPONS[ws.w].name : ws.w));

    // ================================================================ 排行榜、設定、直向
    console.log('\n■ 排行榜、設定、直向');
    await tapEl('#hud-score'); await sleep(300);
    const bigOn = (await rect('#hud-big-board')).shown;
    await tapEl('#hud-big-board'); await sleep(300);
    const bigOff = !(await rect('#hud-big-board')).shown;
    check('點上方比分：打開完整排行榜；再點一下關閉', bigOn && bigOff, '');
    await tapEl('#touch-menu'); await sleep(400);
    const setOn = (await rect('#settings')).shown;
    const inputOff = await ev(() => !PA.Touch.debug().enabled);
    await shot('05-settings');
    await tapEl('#close-settings'); await sleep(400);
    const setOff = !(await rect('#settings')).shown;
    const enBack = await ev(() => PA.Touch.debug().enabled);
    check('左上角「Ⅱ」打開設定（遊戲輸入暫停），關掉回到戰場', setOn && inputOff && setOff && enBack, J({ 打開: setOn, 暫停: inputOff, 關掉: setOff, 恢復: enBack }));
    // 加入時（手指點的那一下）已經切成全螢幕；先退出全螢幕，才能模擬把手機轉成直向
    const fsWas = await ev(() => !!document.fullscreenElement);
    if (fsWas) { await ev(() => document.exitFullscreen()); await sleep(500); }
    await page.setViewportSize({ width: 360, height: 800 }); await sleep(500);
    const rot = await rect('#touch-rotate');
    await shot('06-portrait');
    await page.setViewportSize({ width: 800, height: 360 }); await sleep(500);
    const rot2 = await rect('#touch-rotate');
    const fireBack = await rect('#touch-fire');
    check('手機轉成直向：提示轉回橫向；轉回來按鈕重新排好', rot.shown && !rot2.shown && fireBack.shown && fireBack.x + fireBack.w <= 800.5, '');
    // 設定改成「鍵盤滑鼠」：觸控按鈕消失；改回「自動判斷」又出現
    await page.evaluate(() => { PA.Settings.set ? PA.Settings.set('controls', 'mouse') : null; });
    await sleep(300);
    const mouseMode = await ev(() => ({ body: document.body.classList.contains('touch'), fire: getComputedStyle(document.getElementById('touch')).display }));
    await page.evaluate(() => { PA.Settings.set ? PA.Settings.set('controls', 'auto') : null; });
    await sleep(300);
    const autoMode = await ev(() => document.body.classList.contains('touch'));
    check('設定「操作方式」改成鍵盤滑鼠：觸控按鈕收起來；改回自動又出現', !mouseMode.body && mouseMode.fire === 'none' && autoMode, J(mouseMode));

    const leaveR = await rect('#touch-menu');
    if (leaveR) { await tapEl('#touch-menu'); await sleep(300); await tapEl('#leave'); await sleep(600); }
    const back = await ev(() => ({ joined: PA.Net.joined, ingame: document.body.classList.contains('ingame'), menu: !document.getElementById('menu').classList.contains('hidden') }));
    check('從設定按「離開戰場」回到大廳，觸控按鈕收起', !back.joined && !back.ingame && back.menu, J(back));
    await ctx.close();

    // ================================================================ 電腦（沒有觸控）
    console.log('\n■ 電腦瀏覽器（1280×720，滑鼠鍵盤）');
    ({ c: ctx, p: page } = await openPage({ viewport: { width: 1280, height: 720 }, hasTouch: false, isMobile: false }));
    const sdbg2 = (d) => page.evaluate((d) => new Promise((r) => window.__paSock.emit('dbg', d, r)), d);
    const pc = await page.evaluate(() => ({
      touch: document.body.classList.contains('touch'),
      keyHelp: getComputedStyle(document.querySelector('.key-help')).display !== 'none',
      touchHelp: getComputedStyle(document.querySelector('.touch-help')).display !== 'none'
    }));
    check('電腦上不會換成觸控介面，大廳顯示鍵盤說明', !pc.touch && pc.keyHelp && !pc.touchHelp, J(pc));
    await page.fill('#name', '電腦玩家');
    await page.click('#lobby-maps [data-map="' + MAP_ID + '"]'); await sleep(200);
    await page.click('#join');
    await page.waitForFunction(() => PA.Net.joined, null, { timeout: 5000 });
    await sleep(500);
    const layer = await page.evaluate(() => getComputedStyle(document.getElementById('touch')).display);
    check('進戰場後也沒有觸控按鈕', layer === 'none', 'display ' + layer);
    await sdbg2({ cmd: 'reset' }); await sdbg2({ cmd: 'tp', x: AX + 40, y: AY, aim: 0 }); await away(b1); await sleep(400);
    s0 = await sdbg2({ cmd: 'state' });
    await page.keyboard.down('KeyD'); await sleep(600); await page.keyboard.up('KeyD'); await sleep(250);
    s1 = await sdbg2({ cmd: 'state' });
    check('按 D 往右走（鍵盤照舊）', s1.x - s0.x > 25, '走了 ' + r1(s1.x - s0.x) + ' px');
    await sdbg2({ cmd: 'tp', x: AX + 40, y: AY, aim: 0 }); await put(b1, AX + 160, AY); await sleep(400);
    const meScreen = () => page.evaluate(() => { const d = PA.Game.debug(), p = PA.Net.myPos(), r = document.getElementById('game').getBoundingClientRect();
      return { x: r.x + (p.x - d.cam.x) * d.scale, y: r.y + (p.y - d.cam.y) * d.scale }; });
    let ms = await meScreen();
    await page.mouse.move(ms.x + 300, ms.y, { steps: 5 }); await sleep(400);
    ms = await meScreen();                                   // 鏡頭會往滑鼠那邊偏一點，再對準一次
    await page.mouse.move(ms.x + 300, ms.y, { steps: 3 }); await sleep(300);
    h0 = await hpOf(b1);
    await page.mouse.down(); await sleep(400); await page.mouse.up(); await sleep(300);
    st = await sdbg2({ cmd: 'state' });
    check('滑鼠瞄準右邊、按左鍵開火：打中對手（滑鼠照舊）', angDiff(st.aim, 0) < 0.15 && (await hpOf(b1)) < h0, '瞄準 ' + r1(st.aim) + '；對手 ' + h0 + ' → ' + (await hpOf(b1)));
    const pcAfter = await page.evaluate(() => document.body.classList.contains('touch'));
    check('滑鼠操作不會被誤判成觸控', !pcAfter, '');
    await ctx.close();
  } catch (e) {
    check('測試流程跑完沒有中斷', false, e.stack || e.message);
  } finally {
    for (const b of bots) b.leave();
    try { await browser.close(); } catch (e) { /* 已經關了 */ }
    await server.stop();
  }

  check('頁面沒有出現程式錯誤', errors.length === 0, errors.slice(0, 5).join('\n      ') || '');
  const failed = checks.filter((c) => !c.ok);
  console.log(`\n結果：${checks.length - failed.length} 項通過，${failed.length} 項失敗`);
  if (failed.length) { console.log('失敗項目：'); failed.forEach((f) => console.log('  - ' + f.name)); }
  console.log('截圖存在 test-output/touch-*.png');
  setTimeout(() => process.exit(failed.length ? 1 : 0), 200);
})();
