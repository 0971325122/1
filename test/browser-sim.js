'use strict';
/*
 * PIXEL ARENA V0.2 - 瀏覽器端程式的模擬實測
 *
 * ※ V0.3 註記：這一套是照 V0.2.x 的規則寫的（技能欄固定、有碎顱猛擊），還沒有改成 V0.3「技能跟著武器走」，
 *   現在直接跑會有不少項目對不上。V0.3 的前端檢查改用不需要另外裝套件的 test/client-smoke.js（npm run test:smoke）。
 *
 * 用 jsdom + @napi-rs/canvas 把 public/ 裡整套前端程式真的跑起來，接上真正的伺服器（含資料庫），
 * 旁邊再放幾個真的 Socket.IO 連線當對手，然後模擬鍵盤滑鼠操作：
 *   大廳分頁、Loadout 編輯與儲存、選模式與地圖、加入、移動預測、開槍裝填、武器欄切換、拳頭連段、
 *   碎顱猛擊、拳環暴揍、超速、痛扁在地、三種投擲物、地面物品、死亡重生、補給、設定、
 *   斷線自動重連、回合結算、離開回大廳、玩家資料與排行榜、伺服器關閉。
 * 會檢查 HUD 文字和伺服器狀態，並把畫面存成 test-output/*.png。
 *
 * 注意：這不是真的瀏覽器。CSS 版面、音效、實際手感和顯示卡效能驗不到。
 *
 *   先裝兩個只有這支程式會用到的套件（不在 package.json 裡）：
 *     npm install --no-save jsdom @napi-rs/canvas
 *   執行： npm run test:client      （SHOWCASE=1 會改成拍一段多人混戰的截圖）
 */
const { JSDOM, VirtualConsole } = require('jsdom');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const ioClient = require('socket.io-client').io;
const fs = require('fs'), path = require('path');
const H = require('./harness.js');
const { ROOT, OUT, IN, FL, CFG, sleep, Bot } = H;
const MAPS = require('../shared/maps.js');
const W = require('../shared/weapons.js');
const { WEAPONS, SKILLS, THROWABLES } = W;

const PORT = parseInt(process.env.TEST_PORT, 10) || 3991;
const URL = 'http://127.0.0.1:' + PORT;
const MAP_ID = 'warehouse';                 // 第一場指定的地圖（V0.2 新地圖）
const MAP = MAPS.get(MAP_ID);
fs.mkdirSync(OUT, { recursive: true });
try { GlobalFonts.registerFromPath('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', 'Noto Sans TC'); } catch (e) { /* 沒有這個字型就用預設的 */ }

const errors = [];
const checks = [];
function check(name, ok, info) { checks.push({ name, ok: !!ok, info }); console.log((ok ? '  ✓ ' : '  ✗ ') + name + (info !== undefined && info !== '' ? '　→ ' + info : '')); }
const J = (o) => JSON.stringify(o);

(async function main() {
  const dbPath = H.dbFile('client-sim.db');
  const server = await H.startServer(PORT, { PA_TEST_HOOKS: '1', PA_TEST_CRIT: 'off', PA_DB: dbPath });
  const html = fs.readFileSync(ROOT + '/public/index.html', 'utf8');
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push('jsdom: ' + (e.stack || e.message)); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  vc.on('warn', (...a) => errors.push('console.warn: ' + a.join(' ')));
  const dom = new JSDOM(html, { url: URL + '/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const win = dom.window, doc = win.document;

  // ---- 畫布：用 napi canvas 當後端 ----
  const store = new WeakMap();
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
  const VW = 1440, VH = 810;
  Object.defineProperty(win, 'innerWidth', { value: VW, configurable: true });
  Object.defineProperty(win, 'innerHeight', { value: VH, configurable: true });
  Object.defineProperty(win, 'devicePixelRatio', { value: 1, configurable: true });
  let appSocket = null;
  win.io = function () { appSocket = ioClient(URL, { transports: ['websocket'], forceNew: true }); return appSocket; };
  win.addEventListener('error', (e) => errors.push('window.onerror: ' + (e.error && e.error.stack || e.message)));

  // ---- 載入遊戲程式（順序照 index.html）----
  const scripts = Array.from(doc.querySelectorAll('script[src]')).map((s) => s.getAttribute('src'));
  for (const src of scripts) {
    const file = src.startsWith('/shared/') ? ROOT + src : ROOT + '/public/' + src.replace(/^\//, '');
    try { win.eval(fs.readFileSync(file, 'utf8') + '\n//# sourceURL=' + src); }
    catch (e) { errors.push('載入 ' + src + ' 失敗：' + (e.stack || e.message)); }
  }
  const PA = win.PA;
  console.log('scripts: ' + scripts.join(', '));
  if (!PA || !PA.Game || !PA.Lobby) { console.log('ERRORS:\n' + errors.join('\n')); await server.stop(); process.exit(1); }

  function shot(name) {
    const game = store.get(doc.getElementById('game')), over = store.get(doc.getElementById('overlay'));
    const out = createCanvas(VW, VH), g = out.getContext('2d');
    g.imageSmoothingEnabled = false; g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
    if (game) g.drawImage(game, 0, 0, VW, VH);
    if (over) g.drawImage(over, 0, 0, VW, VH);
    fs.writeFileSync(path.join(OUT, name + '.png'), out.toBuffer('image/png'));
  }
  const $ = (id) => doc.getElementById(id);
  const key = (type, code) => win.dispatchEvent(new win.KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  const tapKey = async (code, ms) => { key('keydown', code); await sleep(ms || 50); key('keyup', code); };
  const stage = $('stage');
  const mouseMove = (x, y) => win.dispatchEvent(new win.MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
  const mouseDown = (b) => stage.dispatchEvent(new win.MouseEvent('mousedown', { button: b || 0, bubbles: true, cancelable: true }));
  const mouseUp = (b) => win.dispatchEvent(new win.MouseEvent('mouseup', { button: b || 0, bubbles: true }));
  const wheel = (dy) => stage.dispatchEvent(new win.WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true }));
  const click = (el) => { if (!el) throw new Error('找不到要按的元件'); el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const text = (id) => { const el = $(id); return el ? el.textContent.replace(/\s+/g, ' ').trim() : '(沒有 #' + id + ')'; };
  const visible = (id) => { const el = $(id); if (!el) return false; return !el.classList.contains('hidden') && el.style.display !== 'none' && !el.hidden; };
  const sdbg = (d) => new Promise((r) => appSocket.emit('dbg', d, r));
  // 把滑鼠移到世界座標 (wx, wy) 在畫面上的位置
  const aimAt = (wx, wy) => { const d = PA.Game.debug(), c = d.cam, k = d.scale || 3; mouseMove((wx - c.x) * k, (wy - c.y) * k); };
  const waitFor = async (pred, ms, what) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred()) return true; await sleep(20); } errors.push('等不到：' + what); return false; };
  const evlog = [];
  PA.Net.on('event', (e) => { evlog.push(e); });
  const evs = (type, f) => evlog.filter((e) => e[0] === type && (!f || f(e)));
  const F = H.finder(MAP);

  const bots = [];
  try {
    // ================================================================ 主畫面與大廳
    console.log('\n■ 主畫面與大廳');
    await sleep(900);
    shot('01-menu');
    const menuText = () => $('menu').textContent;
    check('主畫面出現、連線狀態顯示已連線', visible('menu') && /已連線/.test(menuText()), text('conn'));
    check('標題、版本與快速加入按鈕', /PIXEL/.test(menuText()) && /V0\.2/.test(menuText()) && /快速加入/.test(text('join')), text('join'));
    check('前端知道伺服器有開資料庫', PA.Net.db === true, 'db=' + PA.Net.db);
    const tabs = Array.from(doc.querySelectorAll('#lobby-tabs [data-tab]')).map((b) => b.getAttribute('data-tab'));
    check('大廳有五個分頁：對戰、配置、圖鑑、排行榜、玩家資料', J(tabs) === J(['play', 'loadout', 'codex', 'board', 'profile']), tabs.join('、'));
    const tab = async (t) => { click(doc.querySelector('#lobby-tabs [data-tab="' + t + '"]')); await sleep(350); };

    // 對戰分頁：五種模式、五張地圖
    const modeBtns = Array.from(doc.querySelectorAll('#lobby-modes [data-mode]')).map((b) => b.getAttribute('data-mode'));
    const mapBtns = Array.from(doc.querySelectorAll('#lobby-maps [data-map]')).map((b) => b.getAttribute('data-map'));
    check('可以選五種遊戲模式', J(modeBtns) === J(['ffa', 'timed', 'rotation', 'melee', 'highdmg']), modeBtns.join('、'));
    check('可以選五張地圖或不指定', mapBtns.length === 6 && mapBtns[0] === '' && ['ruins', 'city', 'warehouse', 'base', 'underground'].every((m) => mapBtns.includes(m)), mapBtns.join('、'));
    click(doc.querySelector('#lobby-maps [data-map="' + MAP_ID + '"]')); await sleep(400);
    check('選「工業倉庫」：設定記住、主畫面背景換成那張地圖', PA.Settings.data.map === MAP_ID && PA.MAP.id === MAP_ID, text('lobby-map-info').slice(0, 40));
    shot('02-lobby-map');

    // 配置分頁
    await tab('loadout');
    check('配置分頁：有武器、技能、投擲物、裝備的卡片', ['p', 's', 'k0', 'k1', 'k2', 't', 'h', 'b', 'x'].every((s) => doc.querySelector('#pane-loadout [data-slot="' + s + '"]')) || doc.querySelectorAll('#pane-loadout [data-slot]').length > 20,
      doc.querySelectorAll('#pane-loadout [data-slot]').length + ' 張卡片；欄位：' + Array.from(new Set(Array.from(doc.querySelectorAll('#pane-loadout [data-slot]')).map((b) => b.getAttribute('data-slot')))).join(' '));
    const lo0 = PA.Lobby.debug();
    check('預設配置：手槍＋拳頭＋碎顱猛擊/拳環暴揍/超速＋破片手榴彈', J(lo0.presets[0].data) === J(W.Loadout.normalize(null)), J(lo0.presets[0].data));
    // 新增第二組，套用範例「鐵拳」（手槍＋拳頭＋三個拳頭技能＋煙霧彈），改名
    click($('lo-add')); await sleep(150);
    const exIdx = (W.LOADOUT.examples || []).findIndex((e) => e.loadout.k.includes('pound') && e.loadout.s === 'fists');
    click(doc.querySelector('#pane-loadout [data-example="' + exIdx + '"]')); await sleep(150);
    const nameIn = $('lo-name');
    nameIn.value = '測試鐵拳'; nameIn.dispatchEvent(new win.Event('input', { bubbles: true })); nameIn.dispatchEvent(new win.Event('blur', { bubbles: true })); await sleep(100);
    click($('lo-save')); await sleep(300);
    const lo1 = PA.Lobby.debug();
    check('新增第二組配置、套用範例、改名、儲存（還沒有玩家資料時先存在瀏覽器）', lo1.presets.length === 2 && lo1.presets[1].name === '測試鐵拳' && lo1.presets[1].data.k.includes('pound') && lo1.source === 'local' && !!win.localStorage.getItem('pixel-arena-loadouts-v2'),
      J(lo1.presets[1]) + '；' + text('lo-msg'));
    shot('03-lobby-loadout');
    await tab('codex');
    check('武器圖鑑：16 把武器都列出來', WEAPONS.filter((w) => w.type && !/^(skull|barrage|pound|rush|frag|flash|smoke)$/.test(w.id)).every((w) => $('pane-codex').textContent.includes(w.name)), $('pane-codex').textContent.replace(/\s+/g, ' ').slice(0, 60));
    await tab('board');
    check('排行榜分頁可以開（還沒有人上榜）', visible('pane-board') || $('pane-board').textContent.length > 0, text('board-body').slice(0, 50));
    await tab('profile');
    check('玩家資料分頁可以開（還沒登入過）', $('pane-profile').textContent.length > 0, $('pane-profile').textContent.replace(/\s+/g, ' ').slice(0, 50));
    await tab('play');

    // ================================================================ 加入戰場
    console.log('\n■ 加入戰場');
    const b1 = new Bot('測試員甲', PORT), b2 = new Bot('測試員乙', PORT);
    bots.push(b1, b2);
    const j1 = await b1.join({ mode: 'ffa', map: MAP_ID }); await b2.join({ mode: 'ffa', map: MAP_ID });
    const nameInput = $('name');
    nameInput.value = '瀏覽器玩家';
    nameInput.dispatchEvent(new win.Event('input', { bubbles: true }));
    $('join-form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => PA.Net.joined, 3000, '加入');
    await sleep(500);
    check('按「快速加入」後進入遊戲，和兩個真連線玩家同房', PA.Net.joined && !visible('menu') && PA.Net.room === j1.room, 'room ' + PA.Net.room + '，id ' + PA.Net.myId);
    check('進的是選好的模式和地圖', PA.Net.modeId === 'ffa' && PA.Net.mapId === MAP_ID && PA.MAP.id === MAP_ID, PA.Net.modeId + ' / ' + PA.Net.mapId);
    check('第一次加入時建立了玩家身分（存在瀏覽器）', PA.Net.hasIdentity && /pid/.test(win.localStorage.getItem('pixel-arena-id-v2') || ''), '');
    check('名單有三個人、畫面上有三個角色', Object.keys(PA.Net.roster).length === 3 && PA.Game.debug().ents === 3, Object.values(PA.Net.roster).map((r) => r.name).join('、'));
    await waitFor(() => PA.Net.match.state === 1, 3000, '回合開始');
    await sdbg({ cmd: 'match', time: 500 });
    await sleep(300);
    check('HUD：模式名稱、倒數時間', /自由混戰/.test(text('hud-mode')) && /\d:\d\d/.test(text('hud-timer')), text('hud-mode') + ' ' + text('hud-timer') + ' ' + text('hud-goal'));
    check('HUD：生命 100、護甲 30（輕型防彈背心）', /100/.test(text('hud-hp-num')) && /30/.test(text('hud-ar-num')), text('hud-hp-num') + ' / ' + text('hud-ar-num'));
    check('HUD：手槍 12 發、備彈 48', /手槍/.test(text('hud-weapon-name')) && /12/.test(text('hud-mag')) && /48/.test(text('hud-res')), text('hud-weapon-name') + ' ' + text('hud-mag') + '/' + text('hud-res'));
    check('HUD：三個技能欄是碎顱猛擊、拳環暴揍、超速', /碎顱猛擊/.test(text('hud-skill-name-0')) && /拳環暴揍/.test(text('hud-skill-name-1')) && /超速/.test(text('hud-skill-name-2')), [0, 1, 2].map((i) => text('hud-skill-name-' + i)).join('、'));
    check('HUD：投擲物是破片手榴彈 2 顆', /破片/.test(text('hud-throw-name')) && /2/.test(text('hud-throw-num')), text('hud-throw-name') + ' ×' + text('hud-throw-num'));
    check('武器欄只有配置裡的兩把（手槍、拳頭）', J(PA.Game.debug().slots) === J([5, 10]), J(PA.Game.debug().slots));

    if (process.env.SHOWCASE) { await showcase(b1, b2); return; }

    // 場景：一條橫向空地
    const lane = F.lane(280, true);
    const LX = lane.x, LY = lane.y;
    console.log('    場景：' + J(lane));
    const me = async (x, y) => { await sdbg({ cmd: 'reset' }); await sdbg({ cmd: 'tp', x: x === undefined ? LX + 40 : x, y: y === undefined ? LY : y, aim: 0 }); };
    // 把對手放到指定位置：回滿、拿掉護甲（這樣扣的血就是武器傷害）
    const put = async (b, x, y, hp) => { b.bits = 0; await b.ready(); await b.dbg({ cmd: 'armor', v: 0 }); if (hp) await b.dbg({ cmd: 'hp', hp }); await b.tp(x, y, Math.PI); };
    const hpOf = async (b) => (await b.state()).hp;
    await me(); await put(b1, LX + 150, LY - 8, 100000); await put(b2, LX + 260, LY + 9);
    await sleep(500);
    mouseMove(VW / 2 + 200, VH / 2);
    await sleep(300);
    shot('04-joined');
    console.log('    board=' + text('hud-board-list').slice(0, 80));

    // ================================================================ 移動
    console.log('\n■ 移動（客戶端預測 vs 伺服器位置）');
    const s0 = await sdbg({ cmd: 'state' });
    key('keydown', 'KeyD'); await sleep(1000); key('keyup', 'KeyD'); await sleep(250);
    const s1 = await sdbg({ cmd: 'state' }), p1 = PA.Net.myPos();
    check('按住 D 一秒：伺服器位置前進約 80 px', Math.abs((s1.x - s0.x) - 80) < 9, (s1.x - s0.x).toFixed(1) + ' px');
    check('畫面上的預測位置和伺服器一致（誤差 < 1.5 px）', Math.hypot(p1.x - s1.x, p1.y - s1.y) < 1.5, '差 ' + Math.hypot(p1.x - s1.x, p1.y - s1.y).toFixed(2) + ' px；校正次數 ' + PA.Net.stats.corrections);
    key('keydown', 'KeyA'); key('keydown', 'ShiftLeft'); await sleep(650); key('keyup', 'KeyA'); key('keyup', 'ShiftLeft'); await sleep(250);
    const s2 = await sdbg({ cmd: 'state' }), p2 = PA.Net.myPos();
    check('衝刺往回跑：預測仍和伺服器一致', Math.hypot(p2.x - s2.x, p2.y - s2.y) < 1.5 && s2.x < s1.x - 60, '跑了 ' + (s1.x - s2.x).toFixed(1) + ' px，差 ' + Math.hypot(p2.x - s2.x, p2.y - s2.y).toFixed(2));
    // 找一個左邊有空地的掩體：往右走會撞上它
    let tw = null;
    for (let i = MAP.objStart; i < MAP.rects.length && !tw; i++) { const r = MAP.rects[i], cy = r.y + r.h / 2; if (r.h >= 14 && F.boxFree(r.x - 50, cy - 7, r.x, cy + 7, true)) tw = { r, cy }; }
    if (!tw) throw new Error('找不到可以撞的掩體');
    const wallR = tw.r;
    await sdbg({ cmd: 'tp', x: wallR.x - 24, y: tw.cy, aim: 0 }); await sleep(300);
    key('keydown', 'KeyD'); await sleep(900); key('keyup', 'KeyD'); await sleep(250);
    const s3 = await sdbg({ cmd: 'state' }), p3 = PA.Net.myPos();
    check('撞到掩體：畫面和伺服器都停在掩體前', s3.x <= wallR.x - CFG.PLAYER_R + 0.05 && Math.hypot(p3.x - s3.x, p3.y - s3.y) < 1, 'x=' + s3.x.toFixed(2) + '（掩體左緣 ' + wallR.x + '）');
    await me(); await sleep(400);

    // ================================================================ 射擊與武器欄
    console.log('\n■ 射擊、裝填、武器欄');
    aimAt(LX + 150, LY - 8); await sleep(150);
    const st = await sdbg({ cmd: 'state' });
    check('滑鼠瞄準的角度有傳到伺服器', Math.abs(st.aim - Math.atan2(-8, 110)) < 0.06, '伺服器 aim=' + st.aim.toFixed(3));
    let h0 = await hpOf(b1);
    mouseDown(0); await sleep(60); mouseUp(0); await sleep(120); shot('05-pistol-shot'); await sleep(350);
    check('手槍開一槍：HUD 彈匣 12 → 11', /11/.test(text('hud-mag')), text('hud-mag'));
    check('子彈打中目標（伺服器扣 ' + WEAPONS[5].damage + '）', h0 - await hpOf(b1) === WEAPONS[5].damage, '扣 ' + (h0 - await hpOf(b1)));
    check('畫面收到命中事件、跳出血液特效', evs('hit', (e) => e[1] === b1.id).length >= 1 && PA.Game.debug().fx.decals > 0, J(PA.Game.debug().fx));
    await tapKey('KeyR'); await sleep(400); shot('06-reload');
    check('按 R 裝填中', PA.Net.me.rl > 0, '剩餘比例 ' + PA.Net.me.rl);
    await sleep(1100);
    check('裝填完成回到 12 發、備彈少 1', /12/.test(text('hud-mag')) && /47/.test(text('hud-res')), text('hud-mag') + '/' + text('hud-res'));
    await tapKey('Digit2'); await sleep(450);
    check('按 2 換成拳頭', PA.Net.mine[5] === 10 && /拳頭/.test(text('hud-weapon-name')), text('hud-weapon-name'));
    await tapKey('Digit5'); await sleep(350);
    check('按 5（配置裡沒有第五把）不會換武器', PA.Net.mine[5] === 10, 'w=' + PA.Net.mine[5]);
    appSocket.emit('w', 7); await sleep(350);
    check('直接送封包要求拿狙擊步槍：伺服器不理', (await sdbg({ cmd: 'state' })).w === 10, 'w=' + (await sdbg({ cmd: 'state' })).w);
    wheel(100); await sleep(450);
    check('滾輪在武器欄裡切換：回到手槍', PA.Net.mine[5] === 5, 'w=' + PA.Net.mine[5]);

    // ================================================================ 拳頭
    console.log('\n■ 拳頭與連段');
    await tapKey('Digit2'); await sleep(450);
    await me(); await put(b1, LX + 54, LY, 100000); await sleep(300);
    aimAt(LX + 54, LY); await sleep(150);
    h0 = await hpOf(b1); evlog.length = 0;
    mouseDown(0); await sleep(450); shot('07-fists'); await sleep(550); mouseUp(0); await sleep(150);
    const comboText = text('hud-combo'), comboShown = $('hud-combo').className;
    await sleep(350);
    const fd = h0 - await hpOf(b1), sw = evs('sw', (e) => e[1] === PA.Net.myId);
    check('按住左鍵連續出拳：每拳 20，打中 ' + (fd / 20) + ' 拳', fd >= 60 && fd % 20 === 0, '共扣 ' + fd);
    check('左右拳交替（揮擊事件的步數會輪流）', new Set(sw.map((e) => e[3])).size >= 2, '步數 ' + sw.map((e) => e[3]).join(','));
    check('畫面顯示連段「N HIT」', /\d+ HIT/.test(comboText) && /show/.test(comboShown), comboText);

    // ================================================================ 碎顱猛擊
    console.log('\n■ 碎顱猛擊（Q）');
    await me(); await put(b1, LX + 60, LY); await sleep(300);
    aimAt(LX + 60, LY); await sleep(100);
    key('keydown', 'KeyQ'); await sleep(500); shot('08-skull-charging');
    check('按住 Q：蓄力中', PA.Net.me.sk === 1 && PA.Net.me.ch > 0.3, '蓄力 ' + Math.round(PA.Net.me.ch * 100) + '%');
    await sleep(500);
    key('keyup', 'KeyQ'); await sleep(230); shot('09-skull-strike'); await sleep(700);
    check('放開 Q：命中 90 傷害', await hpOf(b1) === 10, '目標 hp ' + await hpOf(b1));
    check('技能進入冷卻，HUD 第一格有倒數', PA.Net.me.cds[0] > 5 && /\d/.test(text('hud-skill-num-0')), '剩 ' + PA.Net.me.cds[0] + ' 秒；HUD「' + text('hud-skill-num-0') + '」');

    // ================================================================ 拳環暴揍
    console.log('\n■ 拳環暴揍（F）');
    await me(); await put(b1, LX + 58, LY); await sleep(300);
    aimAt(LX + 58, LY); await sleep(120); evlog.length = 0;
    await tapKey('KeyF', 80); await sleep(500);
    shot('10-barrage');
    check('按 F：抓住正面的對手並按倒（我是出招狀態、對方是倒地狀態）', !!(PA.Net.mine[6] & FL.GRAB) && !!(b1.flags() & FL.DOWN), 'flags 我 ' + PA.Net.mine[6] + ' / 對方 ' + b1.flags());
    b1.bits = IN.RIGHT | IN.FIRE; const bx0 = (await b1.state()).x;
    await sleep(1500); shot('11-barrage-mid');
    const bx1 = (await b1.state()).x; b1.bits = 0;
    check('被抓住的人不能移動', Math.abs(bx1 - bx0) < 3, '移動 ' + Math.abs(bx1 - bx0).toFixed(1) + ' px');
    await sleep(1500);
    const bh = evs('hit', (e) => e[1] === b1.id);
    check('3 秒內自動打 3 拳，共 60', await hpOf(b1) === 40 && bh.length === 3, 'hp ' + await hpOf(b1) + '；命中事件 ' + bh.length + ' 次');
    check('3 秒後放開對手', !(b1.flags() & FL.DOWN) && !(PA.Net.mine[6] & FL.GRAB), '');
    check('拳環暴揍進入冷卻', PA.Net.me.cds[1] > 5, '剩 ' + PA.Net.me.cds[1] + ' 秒');

    // ================================================================ 超速
    console.log('\n■ 超速（C）');
    await me(LX + 150); await put(b1, LX + 240, LY); await sleep(300);
    aimAt(LX + 240, LY); await sleep(120);
    await tapKey('KeyC', 80); await sleep(130); shot('12-rush'); await sleep(600);
    check('朝對手衝刺並命中：300% 拳頭傷害（60）', await hpOf(b1) === 40, '目標 hp ' + await hpOf(b1));
    await sdbg({ cmd: 'cd0' }); await me(LX + 150); await put(b1, LX + 240, LY); await put(b2, LX + 270, LY + 9); await sleep(300);
    aimAt(LX + 20, LY); await sleep(150);
    const r0 = await sdbg({ cmd: 'state' });
    await tapKey('KeyC', 80); await sleep(800);
    const r1 = await sdbg({ cmd: 'state' }), rp = PA.Net.myPos();
    check('朝沒人的方向衝刺：衝完全程約 ' + SKILLS.rush.distance + ' px、沒有人受傷', Math.abs((r0.x - r1.x) - SKILLS.rush.distance) < 14 && await hpOf(b1) === 100 && await hpOf(b2) === 100, '衝了 ' + (r0.x - r1.x).toFixed(1) + ' px');
    check('衝刺後畫面位置和伺服器一致', Math.hypot(rp.x - r1.x, rp.y - r1.y) < 2, '差 ' + Math.hypot(rp.x - r1.x, rp.y - r1.y).toFixed(2) + ' px');

    // ================================================================ 投擲物
    console.log('\n■ 破片手榴彈（G）');
    await me(); await put(b1, LX + 150, LY); await sleep(300);
    aimAt(LX + 150, LY); await sleep(120); evlog.length = 0;
    await tapKey('KeyG', 80); await sleep(350);
    check('按 G 丟出手榴彈：畫面上有一顆在飛', PA.Net.grenadeList().length === 1 && evs('th').length === 1, J(PA.Net.grenadeList()));
    shot('13-grenade-fly');
    check('HUD 投擲物剩 1 顆', /1/.test(text('hud-throw-num')), text('hud-throw-num'));
    await sleep(1500); shot('14-grenade-boom'); await sleep(300);
    const gh = 100 - await hpOf(b1);
    check('延遲後爆炸，範圍內的對手受傷', evs('ex').length === 1 && gh >= THROWABLES.frag.damageMin && gh <= THROWABLES.frag.damageMax, '傷害 ' + gh + '（規格 ' + THROWABLES.frag.damageMin + '～' + THROWABLES.frag.damageMax + '）');

    // ================================================================ 地面物品
    console.log('\n■ 地面物品');
    await me(); await sdbg({ cmd: 'hp', hp: 40 });
    await sdbg({ cmd: 'item', kind: 'med', x: LX + 70, y: LY, life: 20 }); await sleep(300);
    check('地上出現急救包（畫面物品清單有它）', (PA.Net.items || []).some((it) => Math.abs(it.x - (LX + 70)) < 1 && Math.abs(it.y - LY) < 1) || J(PA.Net.items).includes(String(LX + 70)), (PA.Net.items || []).length + ' 個物品');
    shot('15-item');
    key('keydown', 'KeyD'); await sleep(500); key('keyup', 'KeyD'); await sleep(250);
    check('走過去自動撿起急救包：生命 40 → 80', PA.Net.mine[4] === 80, 'hp ' + PA.Net.mine[4]);
    await tapKey('Digit1'); await sleep(400);
    const mp = await sdbg({ cmd: 'state' });
    await sdbg({ cmd: 'item', kind: 'weapon', sub: 'rifle', x: mp.x + 6, y: mp.y, life: 20 }); await sleep(350);
    shot('16-weapon-prompt');
    await tapKey('KeyE'); await sleep(450);
    check('按 E 撿起地上的步槍，換掉手上的手槍', J(PA.Game.debug().slots) === J([6, 10]) && /步槍/.test(text('hud-weapon-name')), J(PA.Game.debug().slots) + ' ' + text('hud-weapon-name') + ' ' + text('hud-mag'));

    // ================================================================ 死亡與重生
    console.log('\n■ 擊倒、死亡、重生');
    await put(b1, LX + 150, LY, 10); await sleep(200);
    aimAt(LX + 150, LY); await sleep(150);
    mouseDown(0); await sleep(250); mouseUp(0); await sleep(500);
    shot('17-kill');
    check('擊倒對手：擊殺數 +1，排行榜更新', /1/.test(text('hud-kills')) && PA.Net.roster[PA.Net.myId].kills === 1, '擊殺 ' + text('hud-kills') + ' | ' + text('hud-board-list').slice(0, 40));
    check('擊殺訊息出現', /瀏覽器玩家/.test(text('hud-feed')), text('hud-feed').slice(0, 60));
    await me(); await sdbg({ cmd: 'hp', hp: 15 }); await sdbg({ cmd: 'armor', v: 0 });      // 對手的手槍一發 20
    await put(b2, LX + 110, LY); await b2.weapon(5); b2.aim = Math.PI; b2.bits = IN.FIRE; await sleep(300); shot('18-being-hit');
    await waitFor(() => !(PA.Net.mine[6] & FL.ALIVE), 3000, '被打倒'); b2.bits = 0; await sleep(150);
    shot('19-dead');
    check('被擊倒：出現死亡畫面與重生倒數', visible('hud-death') && !(PA.Net.mine[6] & FL.ALIVE), text('hud-death'));
    await sleep(CFG.RESPAWN_TIME * 1000 + 300);
    shot('20-respawn');
    check('3 秒後重生：死亡畫面消失、滿血、有短暫保護', !visible('hud-death') && PA.Net.mine[4] === 100 && !!(PA.Net.mine[6] & FL.INVULN), 'hp ' + PA.Net.mine[4] + '，保護 ' + !!(PA.Net.mine[6] & FL.INVULN));
    check('重生後回到自己的配置（手槍＋拳頭、護甲 30、手榴彈 2 顆）', J(PA.Game.debug().slots) === J([5, 10]) && PA.Net.me.ar === 30 && J(PA.Net.me.th) === J([1, 2]), J(PA.Game.debug().slots) + ' 護甲 ' + PA.Net.me.ar + ' 投擲物 ' + J(PA.Net.me.th));
    check('死亡數 +1', PA.Net.roster[PA.Net.myId].deaths === 1 && /1/.test(text('hud-deaths')), text('hud-deaths'));

    // ================================================================ 補給、排行榜、設定
    console.log('\n■ 補給、排行榜、設定');
    const sp = MAP.supplies[0];
    let spot = null; for (const o of [[-13, 0], [13, 0], [0, -13], [0, 13]]) if (!MAP.circleBlocked(sp.x + o[0], sp.y + o[1], 5.5)) { spot = { x: sp.x + o[0], y: sp.y + o[1] }; break; }
    await sdbg({ cmd: 'reset' }); await sdbg({ cmd: 'supplies' }); await sdbg({ cmd: 'hp', hp: 40 }); await sdbg({ cmd: 'tp', x: spot.x, y: spot.y }); await sleep(500);
    shot('21-supply-prompt');
    await tapKey('KeyE'); await sleep(400);
    check('按 E 補給：生命回復', PA.Net.mine[4] > 40, 'hp 40 → ' + PA.Net.mine[4] + '；' + text('hud-toast'));
    key('keydown', 'Tab'); await sleep(200);
    check('按住 Tab 顯示完整排行榜', visible('hud-big-board') && /瀏覽器玩家/.test(text('hud-big-list')), text('hud-big-list').slice(0, 60));
    shot('22-board');
    key('keyup', 'Tab'); await sleep(100);
    key('keydown', 'Escape'); await sleep(200); key('keyup', 'Escape');
    check('Esc 開啟設定面板', visible('settings'));
    const setBox = (k, v) => { const b = doc.querySelector('#settings [data-key="' + k + '"]'); b.checked = v; b.dispatchEvent(new win.Event('change', { bubbles: true })); };
    setBox('blood', false); await sleep(120);
    check('關閉血液效果：設定生效、地上的血跡清掉', PA.Settings.data.blood === false && PA.Game.debug().fx.decals === 0, J(PA.Game.debug().fx));
    setBox('blood', true);
    setBox('dmgNumbers', false); await sleep(60);
    check('傷害數字可以關掉', PA.Settings.data.dmgNumbers === false, '');
    setBox('dmgNumbers', true);
    setBox('shake', false); await sleep(60); const shakeOff = PA.Settings.data.shake === false; setBox('shake', true);
    check('畫面震動可以關掉', shakeOff, '');
    key('keydown', 'Escape'); await sleep(200); key('keyup', 'Escape');
    check('再按 Esc 關閉設定', !visible('settings'));

    // ================================================================ 斷線重連
    console.log('\n■ 斷線自動重連');
    await me();
    const idBefore = PA.Net.myId, killsBefore = PA.Net.roster[PA.Net.myId].kills;
    PA.Net.debugDrop();
    await waitFor(() => PA.Net.reconnecting, 2000, '偵測到斷線');
    check('網路突然中斷：畫面出現重新連線的提示', PA.Net.reconnecting && visible('hud-net'), text('hud-net'));
    shot('23-reconnecting');
    const t0 = Date.now();
    await waitFor(() => !PA.Net.reconnecting && PA.Net.joined, 8000, '重新連線');
    await sleep(500);
    check('自動重新連線，回到原本的角色（編號、擊殺數都還在）', PA.Net.joined && PA.Net.myId === idBefore && PA.Net.roster[PA.Net.myId].kills === killsBefore && !visible('hud-net'), '花了約 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒；id ' + PA.Net.myId);
    await sdbg({ cmd: 'tp', x: LX + 40, y: LY, aim: 0 }); await sleep(200);
    const q0 = await sdbg({ cmd: 'state' });
    key('keydown', 'KeyD'); await sleep(600); key('keyup', 'KeyD'); await sleep(250);
    const q1 = await sdbg({ cmd: 'state' }), qp = PA.Net.myPos();
    check('重連後還能正常操作，預測位置和伺服器一致', q1.x - q0.x > 35 && Math.hypot(qp.x - q1.x, qp.y - q1.y) < 1.5, '走了 ' + (q1.x - q0.x).toFixed(1) + ' px，差 ' + Math.hypot(qp.x - q1.x, qp.y - q1.y).toFixed(2));

    // ================================================================ 回合結算
    console.log('\n■ 回合結算與下一回合');
    await put(b2, LX + 150, LY, 10); await sleep(200);            // 再拿一個擊殺，確定我是第一名（先前和乙同為 1 殺，但我多死一次）
    aimAt(LX + 150, LY); await sleep(150);
    mouseDown(0); await sleep(80); mouseUp(0); await sleep(500);
    check('再擊倒一人：擊殺數 2', PA.Net.roster[PA.Net.myId].kills === 2, '擊殺 ' + PA.Net.roster[PA.Net.myId].kills);
    await sdbg({ cmd: 'match', inter: 3 });
    await sdbg({ cmd: 'match', time: 0.4 });
    await waitFor(() => PA.Net.match.state === 2, 3000, '回合結束');
    await sdbg({ cmd: 'match', time: 500 });                       // 下一回合恢復正常的時限
    await sleep(400);
    shot('24-round-end');
    check('時間到：出現結算畫面，列出名次', visible('hud-end') && /瀏覽器玩家/.test(text('hud-end-list')) && /測試員/.test(text('hud-end-list')), text('hud-end-title') + ' / ' + text('hud-end-sub') + ' / ' + text('hud-end-next'));
    check('結算時我是擊殺最多的人，畫面說我贏了', /你贏了/.test(text('hud-end-title')), text('hud-end-title'));
    check('結算期間不接受操作', PA.Game.debug().input === false, '');
    await waitFor(() => PA.Net.match.state === 1, 6000, '下一回合開始');
    await sleep(500);
    check('下一回合自動開始：結算畫面收起、分數歸零、可以操作', !visible('hud-end') && PA.Net.roster[PA.Net.myId].kills === 0 && PA.Game.debug().input === true, '第 ' + PA.Net.match.round + ' 回合，地圖 ' + PA.MAP.name + '；結算畫面 ' + visible('hud-end') + '、擊殺 ' + PA.Net.roster[PA.Net.myId].kills + '、可操作 ' + PA.Game.debug().input);
    shot('25-next-round');

    // ================================================================ 離開、玩家資料、排行榜
    console.log('\n■ 離開回大廳、玩家資料、排行榜');
    key('keydown', 'Escape'); await sleep(200); key('keyup', 'Escape');
    click($('leave')); await sleep(900);
    check('按「離開戰場」回到大廳，連線還在', visible('menu') && !PA.Net.joined && /已連線/.test(menuText()), text('conn'));
    await tab('profile');
    const prof = PA.Net.profile || {};
    check('玩家資料分頁：有名字、擊殺、死亡、遊玩時間', /瀏覽器玩家/.test($('pane-profile').textContent) && prof.kills >= 2 && prof.deaths >= 1, '擊殺 ' + prof.kills + '、死亡 ' + prof.deaths + '、等級 ' + prof.level + '、經驗 ' + prof.xp);
    shot('26-profile');
    await tab('board');
    await waitFor(() => /瀏覽器玩家/.test($('pane-board').textContent), 3000, '排行榜載入');
    check('排行榜分頁列出我（真的資料庫資料）', /瀏覽器玩家/.test($('pane-board').textContent), text('board-body').slice(0, 70));
    shot('27-board');
    await tab('loadout');
    const lo2 = PA.Lobby.debug();
    check('先前存在瀏覽器的兩組配置已自動存進玩家資料', lo2.source === 'server' && lo2.presets.length === 2 && lo2.presets[1].name === '測試鐵拳' && !lo2.dirty, 'source ' + lo2.source + '；' + lo2.presets.map((p) => p.name).join('、'));
    // 另開一條全新的連線，用同一個身分登入，確認配置真的在伺服器上
    const ident = JSON.parse(win.localStorage.getItem('pixel-arena-id-v2'));
    const probe = new Bot('瀏覽器玩家', PORT); bots.push(probe);
    const pr = await probe.hello({ pid: ident.pid, token: ident.token });
    const srvList = pr && pr.profile && pr.profile.loadouts;
    check('換一條連線用同一個身分登入：伺服器回傳同樣的兩組配置', pr.ok && Array.isArray(srvList) && srvList.length === 2 && srvList[1].name === '測試鐵拳', pr.ok ? (srvList || []).map((l) => l.name).join('、') : J(pr));
    probe.leave();
    // 把第二組設成使用中並儲存
    click(doc.querySelector('#lo-presets [data-preset="1"]')); await sleep(150);
    click($('lo-use')); await sleep(150);
    if (!$('lo-save').disabled) click($('lo-save'));
    await sleep(500);
    const lo3 = PA.Lobby.debug();
    check('把「測試鐵拳」設為使用中並存到伺服器', lo3.active === 1 && !lo3.dirty && PA.Net.profile.active === 1, 'active ' + lo3.active + '；' + text('lo-msg'));

    // ================================================================ 第二場：限時死鬥 + 另一組配置
    console.log('\n■ 第二場：限時死鬥，用第二組配置');
    await tab('play');
    click(doc.querySelector('#lobby-modes [data-mode="timed"]')); await sleep(200);
    click(doc.querySelector('#lobby-maps [data-map=""]')); await sleep(200);
    const b3 = new Bot('測試員丙', PORT); bots.push(b3);
    const j3 = await b3.join({ mode: 'timed', map: 'underground' });
    $('join-form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => PA.Net.joined, 3000, '第二次加入');
    await waitFor(() => PA.Net.match.state === 1, 3000, '第二場開始');
    await sleep(500);
    check('不指定地圖、選限時死鬥：排進已經有人的那一房，地圖跟著換', PA.Net.room === j3.room && PA.Net.modeId === 'timed' && PA.MAP.id === 'underground', PA.Net.modeId + ' / ' + PA.MAP.name + ' / room ' + PA.Net.room);
    check('HUD 技能欄換成第二組配置（拳環暴揍、痛扁在地、超速）', ['barrage', 'pound', 'rush'].every((k) => [0, 1, 2].some((i) => text('hud-skill-name-' + i) === SKILLS[k].name)), [0, 1, 2].map((i) => text('hud-skill-name-' + i)).join('、'));
    check('HUD 投擲物是煙霧彈', /煙霧/.test(text('hud-throw-name')), text('hud-throw-name') + ' ×' + text('hud-throw-num'));
    const M2 = MAPS.get('underground'), F2 = H.finder(M2);
    let lane2 = null;
    for (const [len, avoid] of [[170, true], [150, true], [170, false], [150, false], [130, false]]) { try { lane2 = F2.lane(len, avoid); break; } catch (e) { /* 換短一點的再找 */ } }
    if (!lane2) throw new Error('地下設施找不到測試用的空地');
    const X2 = lane2.x - 10, Y2 = lane2.y;
    console.log('    場景：' + J(lane2));
    await sdbg({ cmd: 'match', time: 500 });
    await sdbg({ cmd: 'reset' }); await sdbg({ cmd: 'tp', x: X2 + 40, y: Y2, aim: 0 });
    b3.bits = 0; await b3.ready(); await b3.dbg({ cmd: 'armor', v: 0 }); await b3.tp(X2 + 58, Y2, Math.PI);
    await sleep(400);
    shot('28-second-map');
    const pi = PA.Net.skills.indexOf('pound'), pKey = ['KeyQ', 'KeyF', 'KeyC'][pi];
    aimAt(X2 + 58, Y2); await sleep(150); evlog.length = 0;
    await tapKey(pKey, 80); await sleep(600); shot('29-pound');
    await sleep(600); shot('30-pound-mid');
    await sleep(1100);
    const ph = evs('hit', (e) => e[1] === b3.id);
    check('痛扁在地：自動打 4 下，每下 20，共 80', await hpOf(b3) === 20 && ph.length === 4 && ph.every((e) => e[3] === 20), 'hp ' + await hpOf(b3) + '；傷害 ' + ph.map((e) => e[3]).join(','));
    check('第四下是重拳收尾（事件帶收尾記號）', ph.length === 4 && !!ph[3][13] && !ph[0][13], '收尾記號 ' + ph.map((e) => e[13] ? 1 : 0).join(','));
    await sleep(400);
    check('打完後雙方都恢復行動', !(PA.Net.mine[6] & FL.GRAB) && !(b3.flags() & FL.DOWN), '');
    // 煙霧彈
    await sdbg({ cmd: 'reset' }); await sdbg({ cmd: 'tp', x: X2 + 40, y: Y2, aim: 0 }); await b3.ready(); await b3.tp(X2 + 135, Y2, Math.PI); await sleep(300);
    aimAt(X2 + 135, Y2); await sleep(120);
    await tapKey('KeyG', 80); await sleep(1500);
    check('丟出煙霧彈：產生一團煙霧，不造成傷害', (PA.Net.smokes || []).length === 1 && await hpOf(b3) === 100, J(PA.Net.smokes));
    shot('31-smoke');
    // 閃光
    await sdbg({ cmd: 'flash', t: 1.5 }); await sleep(250);
    const fo = parseFloat($('flash').style.opacity || '0');
    shot('32-flash');
    check('被閃光彈影響：畫面蓋上白光（伺服器計時）', PA.Net.me.fb > 0.5 && fo > 0.5, '剩 ' + PA.Net.me.fb + ' 秒；白光不透明度 ' + fo);
    key('keydown', 'KeyD'); await sleep(400); key('keyup', 'KeyD');
    const fs0 = await sdbg({ cmd: 'state' });
    check('閃光期間仍然可以移動（沒有鎖死操作）', fs0.x - (X2 + 40) > 20, '走了 ' + (fs0.x - (X2 + 40)).toFixed(1) + ' px');
    await sleep(1400);
    check('時間到白光消失', parseFloat($('flash').style.opacity || '0') < 0.05, '不透明度 ' + ($('flash').style.opacity || '0'));

    // ================================================================ 其他人離開、伺服器關閉
    console.log('\n■ 其他玩家離開、伺服器關閉');
    console.log('    ' + J(PA.Game.debug()));
    b3.leave(); await sleep(500);
    check('其他玩家離開：名單剩 1 人、訊息列有提示', Object.keys(PA.Net.roster).length === 1 && /離開/.test(text('hud-feed')), text('hud-feed').slice(-40));
    await server.stop(); await sleep(900);
    shot('33-disconnected');
    check('伺服器關閉：回到大廳並顯示伺服器的通知，連線狀態顯示重試中', visible('menu') && !PA.Net.joined && /伺服器/.test(text('menu-msg')) && /重試|連線/.test(PA.Net.statusText), text('menu-msg') + ' | ' + PA.Net.statusText);
  } catch (e) {
    errors.push('測試流程例外：' + (e.stack || e.message));
  }

  // 展示用截圖：十個真的連線玩家帶著不同配置在倉庫裡混戰
  async function showcase(b1, b2) {
    const names = ['夜貓', '鐵罐頭', 'K', '阿修羅', '小辣椒', '老皮', 'Mika', '七號'];
    const kits = [['rifle', 'fireaxe'], ['shotgun', 'hammer'], ['smg', 'katana'], ['lmg', 'shield'], ['revolver', 'polearm'], ['pistol', 'fists'], ['sniper', 'dagger'], ['rifle', 'bat'], ['smg', 'machete'], ['pistol', 'fists']];
    const all = [b1, b2];
    for (const n of names) { const b = new Bot(n, PORT); bots.push(b); await b.join({ mode: 'ffa', map: MAP_ID }); all.push(b); }
    await sdbg({ cmd: 'match', limits: false });
    const ar = F.area(220, 130, false) || { x: MAP.PW / 2 - 110, y: MAP.PH / 2 - 65 };
    const cx = ar.x + 110, cy = ar.y + 65;
    await sdbg({ cmd: 'reset' }); await sdbg({ cmd: 'tp', x: cx, y: cy, aim: 0 });
    await tapKey('Digit2');
    for (let i = 0; i < all.length; i++) {
      let a = i / all.length * Math.PI * 2, x, y, n = 0;
      do { const r = 40 + (i % 3) * 26; x = cx + Math.cos(a) * r * 1.5; y = cy + Math.sin(a) * r * 0.8; a += 0.3; } while (MAP.circleBlocked(x, y, 7) && ++n < 20);
      await all[i].dbg({ cmd: 'loadout', loadout: { p: kits[i][0], s: kits[i][1], k: ['skull', 'barrage', 'rush'], t: ['frag', 'smoke', 'flash'][i % 3], e: { h: 'helmet', b: 'light_vest', x: 'mobility' } } });
      await all[i].dbg({ cmd: 'reset' }); await all[i].tp(x, y, a + Math.PI);
      if (i % 2) all[i].socket.emit('w', WEAPONS.findIndex((w) => w.id === kits[i][1]));
    }
    await sleep(500);
    const t = setInterval(() => {
      const rows = b1.snap.p;
      for (const b of all) {
        const m = rows.find((r) => r[0] === b.id); if (!m) continue;
        let best = null, bd = 1e9;
        for (const r of rows) { if (r[0] === b.id || !(r[6] & 1)) continue; const d = Math.hypot(r[1] - m[1], r[2] - m[2]); if (d < bd) { bd = d; best = r; } }
        if (!best) continue;
        b.aim = Math.atan2(best[2] - m[2], best[1] - m[1]) + (Math.random() - 0.5) * 0.12;
        const melee = WEAPONS[m[5]] && WEAPONS[m[5]].type === 'melee';
        b.bits = (Math.random() < 0.75 ? IN.FIRE : 0) | (melee && bd > 16 ? ((Math.cos(b.aim) > 0.3 ? IN.RIGHT : 0) | (Math.cos(b.aim) < -0.3 ? IN.LEFT : 0) | (Math.sin(b.aim) > 0.3 ? IN.DOWN : 0) | (Math.sin(b.aim) < -0.3 ? IN.UP : 0)) : [0, IN.UP, IN.DOWN, IN.LEFT, IN.RIGHT][Math.random() * 5 | 0]);
        if (Math.random() < 0.03) b.once |= IN.THROW;
      }
    }, 160);
    const pos = () => PA.Net.myPos();
    const nearest = () => { let best = null, bd = 1e9; for (const r of b1.snap.p) { if (r[0] === PA.Net.myId || !(r[6] & 1)) continue; const d = Math.hypot(r[1] - pos().x, r[2] - pos().y); if (d < bd) { bd = d; best = r; } } return best; };
    const aimLoop = setInterval(() => { const n = nearest(); if (n) aimAt(n[1], n[2]); }, 50);
    mouseDown(0);
    for (let i = 0; i < 16; i++) {
      await sleep(280); shot('show-' + String(i).padStart(2, '0'));
      if (i === 3) { mouseUp(0); await tapKey('KeyF', 80); }
      if (i === 9) await tapKey('KeyC', 80);
      if (i === 10) { await tapKey('KeyG', 80); mouseDown(0); }
    }
    clearInterval(t); clearInterval(aimLoop); mouseUp(0);
    console.log('showcase done; errors: ' + errors.length + ' ' + errors.slice(0, 3).join(' | '));
    bots.forEach((b) => b.leave()); await server.stop(); if (appSocket) appSocket.disconnect();
    setTimeout(() => process.exit(errors.length ? 1 : 0), 300);
  }
  if (process.env.SHOWCASE) return;

  bots.forEach((b) => { try { b.leave(); } catch (e) { /* 已經離開 */ } });
  try { await server.stop(); } catch (e) { /* 已經關了 */ }
  if (appSocket) appSocket.disconnect();
  const bad = checks.filter((c) => !c.ok);
  console.log('\n結果：' + (checks.length - bad.length) + ' 項通過，' + bad.length + ' 項失敗');
  if (bad.length) { console.log('失敗項目：'); bad.forEach((c) => console.log('  - ' + c.name + (c.info ? '　→ ' + c.info : ''))); }
  if (errors.length) console.log('程式錯誤（' + errors.length + '）：\n' + Array.from(new Set(errors)).slice(0, 12).join('\n---\n'));
  else console.log('瀏覽器端沒有任何 JS 例外或警告');
  setTimeout(() => process.exit(bad.length || errors.length ? 1 : 0), 200);
})();
