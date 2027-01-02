'use strict';
/*
 * 每幀時間和繪圖呼叫：node tools/perf/frames.js <brawl|burst|solo|sweep|join> [pc|phone] [秒數 15] [次數 2]
 *   brawl  16 人混戰：15 名困難的電腦（不同角色）圍著你打，連線版（對戰在伺服器那邊算，這裡只量畫面）
 *   burst  特效最多的幾個角色（BURST 環境變數，逗號分開）擠在你身邊一直放招，冷卻一直歸零
 *   solo   單機：15 名夢魘（模擬、電腦思考、畫面都在同一個網頁裡）
 *   sweep  每個角色各 6 名放招，挑出特效最多的；也記第一次出現時最長的一幀。PART=0/4 = 分四份跑第一份
 *   join   按「開始對戰」到畫面恢復順暢（一連上就按；等 20 秒再按）
 * 手機 = 844×390、3 倍像素、CPU 慢 4 倍。時間和次數分兩趟量（數次數會拖慢）。
 * 幀 = 一次 requestAnimationFrame；JS = 那一幀裡所有回呼花的時間；間隔 = 兩幀實際隔多久（含瀏覽器畫上去）。
 */
const PORT = 3500 + (process.pid % 400);
Object.assign(process.env, { PORT: String(PORT), PA_DB: 'off', PA_TEST_HOOKS: '1', PA_TEST_CHARS: '1', LOG_LEVEL: 'silent', HOST: '127.0.0.1' });
const C = require('./chrome.js');
const [what = 'brawl', dev = 'pc', secs = '15', times = '2'] = process.argv.slice(2), R = require('path').join(__dirname, '../..') + '/';
const CH = require(R + 'shared/characters.js'), { Loadout } = require(R + 'shared/weapons.js'), Lv = require(R + 'server/botlevels.js');
let S = null; if (what !== 'solo') S = require(R + 'server/index.js'); if (S && dev === 'phone') C.slowWorker(S.server);

const HOOK = (count) => `(() => { const P = window.__f = { on: false, js: [], gap: [], calls: [], kinds: {}, last: 0, cur: -1, t: 0, n: 0, long: [] };
  const raf = window.requestAnimationFrame.bind(window);
  const flush = () => { if (P.on && P.cur >= 0) { P.js.push(P.t); P.calls.push(P.n); } P.t = 0; P.n = 0; };
  window.requestAnimationFrame = (f) => raf((ts) => { if (ts !== P.cur) { flush(); if (P.on && P.last) P.gap.push(ts - P.last); P.last = ts; P.cur = ts; } const a = performance.now(); try { f(ts); } finally { P.t += performance.now() - a; } });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask' }); } catch (e) {}
  P.reset = (on) => { P.js = []; P.gap = []; P.calls = []; P.long = []; P.kinds = {}; P.last = 0; P.cur = -1; P.on = on; };
  ${count ? `for (const k of ['drawImage', 'fillRect', 'strokeRect', 'clearRect', 'fill', 'stroke', 'fillText', 'strokeText', 'putImageData']) { const o = CanvasRenderingContext2D.prototype[k]; CanvasRenderingContext2D.prototype[k] = function () { P.n++; if (P.on) P.kinds[k] = (P.kinds[k] || 0) + 1; return o.apply(this, arguments); }; }` : ''} })()`;
const sum = (a) => ({ avg: +C.avg(a).toFixed(2), p99: +C.pct(a, 0.99).toFixed(1), max: +Math.max(0, ...a).toFixed(1) });

// 房間裡的電腦：接在 room.step 前面想；god = 真人不會死
function crew(room, me, cast, o) {
  let sd = 5; Math.random = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = sd; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };      // 每一輪一樣的亂數
  if (!SPOT) { let best = -1; for (let y = 80; y < room.map.PH - 80; y += 16) for (let x = 80; x < room.map.PW - 80; x += 16) { let n = 0; for (let k = 0; k < 32; k++) { const a = k * Math.PI / 16; for (let d = 20; d <= 180; d += 20) { if (room.map.raycast(x, y, x + Math.cos(a) * d, y + Math.sin(a) * d)) break; n++; } } if (n > best) { best = n; SPOT = [x, y]; } } }
  me.x = SPOT[0]; me.y = SPOT[1];      // 四周最空曠的地方
  const B = cast.map((id, i) => { const p = room.addPlayer({ id: 'pf' + Math.random(), emit() {} }, '電腦' + i, { loadout: Loadout.normalize({ c: id, t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } }, { testChars: true }) }); return p && Lv.make(room, p, 'hard', Math.random); }).filter(Boolean);
  const near = (p, r) => { for (let t = 0; t < 60; t++) { const a = Math.random() * 7, d = 40 + Math.random() * (r - 40), x = me.x + Math.cos(a) * d, y = me.y + Math.sin(a) * d; if (!room.map.raycast(me.x, me.y, x, y)) { p.x = x; p.y = y; return; } } };
  const step = room.step; let n = 0; B.forEach((b) => near(b.p, o.r));
  room.step = function () {
    n++; me.hp = me.maxHp; me.invulnUntil = 0;
    for (const b of B) { const p = b.p; if (p.alive && n % 45 === 0 && Math.hypot(p.x - me.x, p.y - me.y) > o.r * 1.3) near(p, o.r); if (o.free && n % 20 === 0) { p.hp = p.maxHp; try { room.debug(p, { cmd: 'cd0' }); } catch (e) { /* 沒有就算了 */ } } b.tick(); }
    const r = step.apply(room, arguments); for (const e of room.events) if (e[0] === 'hit' && e[2]) { const b = B.find((x) => x.p.id === e[1]); if (b) b.hurt(e[2]); } return r;
  };
  return () => { room.step = step; for (const b of B) room.removePlayer(b.p.sid); };
}
async function enter(b, count, o) {
  o = o || {}; const t = await b.tab(o.ctx || 'x' + Math.random()); if (dev === 'phone') { await C.phone(t); await C.throttle(t, 'none', 4); }
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK(count) });
  if (what === 'solo') await t.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pixel-arena-solo-v1', JSON.stringify({ bots: 15, level: 'nightmare', mate: 'nightmare' }))` });
  await t.send('Page.navigate', { url: (S ? `http://127.0.0.1:${PORT}/` : soloUrl) + (what === 'solo' ? '?solo' : '') });
  await t.until(`window.PA && PA.Net && PA.Net.status === 'online' && !document.getElementById('join').disabled`, 60000);
  if (o.wait) await C.sleep(o.wait);
  await t.eval(`PA.Lobby.selection = () => ({ mode: 'ffa', map: 'city', loadout: { c: 'vampire', t: 'frag', e: {} } }); __f.reset(true); __f.click = performance.now(); document.getElementById('join').click()`);
  await t.until('PA.Net.joined', 60000); return t;
}
let SPOT = null, soloUrl = '', soloProc = null;
const roomNow = () => S.rooms[S.rooms.length - 1], meIn = (room) => [...room.players.values()].find((p) => !p.bot);
async function sample(t, ms) { await t.eval('__f.reset(true)'); await C.sleep(ms); return t.eval('(() => { const o = { js: __f.js, gap: __f.gap, calls: __f.calls, kinds: __f.kinds, long: __f.long.map((l) => l[1]) }; __f.on = false; return o; })()'); }
const near0 = (room, me) => [...room.players.values()].filter((p) => p !== me && p.alive && Math.abs(p.x - me.x) < 240 && Math.abs(p.y - me.y) < 135).length;
const report = (r) => ({ js: sum(r.js), gap: sum(r.gap), fps: +(1000 / C.avg(r.gap)).toFixed(1), slow: +(r.gap.filter((g) => g > 20).length / r.gap.length * 100).toFixed(1) });

(async () => {
  const b = await C.open(), ms = +secs * 1000, cast = CH.visible(false).map((c) => c.id);
  try {
    if (process.env.GPU) { const t = await b.tab(); console.log(await t.eval(`(() => { const g = document.createElement('canvas').getContext('webgl'), x = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(x.UNMASKED_RENDERER_WEBGL); })()`)); await t.close(); }
    if (what === 'solo') {
      const P2 = PORT; soloProc = require('child_process').spawn(process.execPath, [R + 'server/index.js'], { env: Object.assign({}, process.env, { PORT: String(P2) }), stdio: 'ignore' }); soloUrl = `http://127.0.0.1:${P2}/`; await C.sleep(1500);
    }
    if (what === 'brawl' || what === 'burst' || what === 'solo') {
      const team = what === 'burst' ? process.env.BURST.split(',') : cast, L = []; let calls = null;
      for (let i = 0; i < +times + 1; i++) {
        const count = i === +times, t = await enter(b, count, { wait: what === 'solo' ? 2500 : 300 });
        let off = null; if (S) off = crew(roomNow(), meIn(roomNow()), Array.from({ length: 15 }, (_, k) => team[k % team.length]), { r: what === 'burst' ? 130 : 190, free: what === 'burst' });
        await C.sleep(5000);                                // 前幾秒有進場和第一次出現的卡頓，另外量（join、sweep）
        const r = await sample(t, count ? Math.min(ms, 8000) : ms); if (count) calls = r; else L.push(r);
        if (process.env.SHOT && count) { const s = await t.send('Page.captureScreenshot', { format: 'png' }); require('fs').writeFileSync(process.env.SHOT, Buffer.from(s.data, 'base64')); }
        if (off) { console.error('畫面裡平均 ' + near0(roomNow(), meIn(roomNow())) + ' 人'); off(); } await t.close(); await C.sleep(300); if (S) for (const r of S.rooms.slice()) for (const p of [...r.players.values()]) r.removePlayer(p.sid);
      }
      const all = { js: L.flatMap((x) => x.js), gap: L.flatMap((x) => x.gap) }, n = calls.calls.length;
      console.log(JSON.stringify(Object.assign({ what, dev }, report(all), { calls: sum(calls.calls), kinds: Object.fromEntries(Object.entries(calls.kinds).map(([k, v]) => [k, Math.round(v / n)])), long50: L.flatMap((x) => x.long).length })));
    } else if (what === 'join') {
      // 第一次開馬上按、第一次開等 20 秒再按、同一個瀏覽器第二次開馬上按
      for (const [k, wait] of (process.env.CASES ? process.env.CASES.split(',').map((x) => [x, x === '等20秒' ? 20000 : 0]) : [['馬上按', 0], ['等20秒', 20000], ['第二次開', 0]])) for (let i = 0; i < +times; i++) {
        const ctx = 'j' + k + i; if (k === '第二次開') { const t0 = await enter(b, false, { wait: 0, ctx }); await C.sleep(dev === 'phone' ? 40000 : 12000); await t0.close(); await C.sleep(500); }
        const t = await enter(b, false, { wait, ctx }), inMs = await t.eval('performance.now() - __f.click'); await C.sleep(3500);
        const r = await t.eval('({ gap: Math.max(...__f.gap), js: Math.max(...__f.js), long: __f.long.map((l) => [Math.round(l[0] - __f.click), Math.round(l[1])]) })');
        console.log(JSON.stringify({ what, dev, k, inMs: Math.round(inMs), longestGap: Math.round(r.gap), long: r.long.slice(0, 8), stat: await t.eval('PA.Sprites.atlasStat ? PA.Sprites.atlasStat() : null') })); await t.close();
      }
    } else if (what === 'sweep') {
      const [p, q] = (process.env.PART || '0/1').split('/').map(Number), t = await enter(b, true, { wait: 300 }); await C.sleep(2500);
      for (const id of CH.visible(true).map((c) => c.id).filter((_, i) => i % q === p)) {
        const room = roomNow(), me = meIn(room); await t.eval('__f.reset(true)'); const off = crew(room, me, Array(6).fill(id), { r: 130, free: true });
        await C.sleep(2000); const first = await t.eval('({ gap: Math.max(...__f.gap), js: Math.max(...__f.js) })');
        const r = await sample(t, 5000); off(); await C.sleep(600);
        console.log(JSON.stringify({ id, firstGap: Math.round(first.gap), firstJs: Math.round(first.js), js: sum(r.js), calls: sum(r.calls), fps: report(r).fps, slow: report(r).slow }));
      }
      await t.close();
    }
  } finally { await b.close(); if (soloProc) soloProc.kill(); }
  process.exit(0);
})().catch((e) => { console.error(e); if (soloProc) soloProc.kill(); process.exit(1); });
