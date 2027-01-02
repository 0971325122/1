'use strict';
/*
 * 每幀時間（可以重複比較的那一種）：node tools/perf/replay.js <brawl|burst> [pc|phone] [次數 2]
 *   先在 Node 裡用固定種子打一場、把送給「你」的每一筆快照錄下來，再讓真的網頁重播：每次畫的東西都一樣，改前改後才能比。
 *   網頁裡的亂數也固定。你站著不動、不會死；其他 15 人離開畫面就拉回來，所以一直是 16 人擠在畫面裡。
 *   brawl 16 個不同角色照正常冷卻打；burst 特效最多的五個正式角色、冷卻一直歸零。
 *   PROF=1 另外列出時間花在哪些檔案、哪些函式；SHOT=檔名 截圖。
 */
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '../..') + '/', PORT = 4900 + process.pid % 90;
Object.assign(process.env, { PORT: String(PORT), PA_DB: 'off', LOG_LEVEL: 'silent', HOST: '127.0.0.1' });
const C = require('./chrome.js'), [what = 'brawl', dev = 'pc', times = '2'] = process.argv.slice(2), WARM = 4, LEN = 12;
const seeded = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const BURST = (process.env.BURST || 'lich,vampire,goliath,imperial,ruyi').split(',');

function record() {
  const { Room } = require(R + 'server/room.js'), Lv = require(R + 'server/botlevels.js'), { Loadout } = require(R + 'shared/weapons.js'), CH = require(R + 'shared/characters.js'), keep = Math.random, rnd = seeded(21); Math.random = rnd;
  const room = new Room('perf', { maxPlayers: 16, mode: 'ffa', map: 'city', hooks: {}, testHooks: true }), out = [], all = CH.visible(false).map((c) => c.id), gear = { h: 'helmet', b: 'light_vest', x: 'mobility' };
  const me = room.addPlayer({ id: 'me', emit: (n, d) => { if (n === 's') out.push(JSON.stringify(d)); } }, '測試員', { loadout: Loadout.normalize({ c: 'vampire', t: 'frag', e: gear }) }), info = room.info(me), M = room.map;
  let best = -1, S; for (let y = 140; y < M.PH - 140; y += 16) for (let x = 250; x < M.PW - 250; x += 16) { let n = 0; for (let k = 0; k < 32; k++) for (let d = 20, a = k * Math.PI / 16; d <= 180; d += 20) { if (M.raycast(x, y, x + Math.cos(a) * d, y + Math.sin(a) * d)) break; n++; } if (n > best) { best = n; S = { x, y }; } }
  const near = (p) => { for (let t = 0; t < 99; t++) { const x = S.x + (rnd() * 2 - 1) * 190, y = S.y + (rnd() * 2 - 1) * 105; if (Math.hypot(x - S.x, y - S.y) > 30 && !M.raycast(S.x, S.y, x, y)) { p.x = x; p.y = y; p.kvx = p.kvy = 0; return; } } };
  const B = []; for (let i = 0; i < 15; i++) { const p = room.addPlayer({ id: 'b' + i, emit() {} }, '電腦' + i, { loadout: Loadout.normalize({ c: what === 'burst' ? BURST[i % BURST.length] : all[(i + 1) % all.length], t: 'frag', e: gear }) }); B.push(Lv.make(room, p, 'hard', rnd)); near(p); }
  let seen = 0; const N = (WARM + LEN) * 30;
  for (let n = 0; n < N; n++) {
    me.hp = me.maxHp; me.x = S.x; me.y = S.y; if (!me.alive) me.respawnAt = 0;
    for (const b of B) { const p = b.p; if (p.alive && (Math.abs(p.x - S.x) > 225 || Math.abs(p.y - S.y) > 125)) near(p); if (!p.alive) p.respawnAt = Math.min(p.respawnAt, room.time + 0.5); if (what === 'burst' && n % 20 === 0) { p.hp = p.maxHp; room.debug(p, { cmd: 'cd0' }); } b.tick(); }
    room.step(); for (const e of room.events) if (e[0] === 'hit' && e[2]) { const b = B.find((x) => x.p.id === e[1]); if (b) b.hurt(e[2]); } room.broadcast();
    if (n >= WARM * 30) seen += B.filter((b) => b.p.alive && Math.abs(b.p.x - S.x) < 240 && Math.abs(b.p.y - S.y) < 135).length;
  }
  Math.random = keep; return { out, join: Object.assign({ ok: true, id: me.id, room: 'perf', name: '測試員', max: 16, tick: 0, tickRate: 30, version: require(R + 'shared/config.js').VERSION, rk: 'x' }, info), seen: seen / (LEN * 30) + 1 };
}
// 假的 socket.io：加入之後照時間把錄好的快照一筆一筆送進去
const FAKE = `(() => { const F = window.__feed = { log: [], i: 0, t0: 0, seq: 0, on: {} }; let io; const s = { connected: true, id: 'x', io: { engine: { close() {} } }, on(n, f) { (F.on[n] = F.on[n] || []).push(f); return s; }, off() { return s; }, timeout() { return s; }, connect() { return s; }, disconnect() { return s; }, close() { return s; },
    emit(n, d, cb) { if (typeof d === 'function') { cb = d; d = null; } if (n === 'i') { F.seq = d[0]; return s; } const a = n === 'join' ? F.join : n === 'caps' ? { ok: true, testChars: false, events: {} } : { ok: true, db: false, name: '測試員' }; if (cb) setTimeout(() => { cb(a); if (n === 'join') { F.t0 = performance.now(); F.i = 0; } }, 1); return s; } };
  Object.defineProperty(window, 'io', { get: () => () => { setTimeout(() => (F.on.connect || []).forEach((f) => f()), 1); return s; }, set() {} });
  setInterval(() => { if (!F.t0) return; const due = Math.min(F.log.length, Math.floor((performance.now() - F.t0) * 0.03)); while (F.i < due) { const m = JSON.parse(F.log[F.i++]); if (m.me) m.me.a = Math.max(0, F.seq - 2); (F.on.s || []).forEach((f) => f(m)); } }, 4);
  let q = 7; Math.random = () => { q = (q + 0x6d2b79f5) >>> 0; let t = q; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()`;
const HOOK = (count) => `(() => { const P = window.__f = { on: false, js: [], gap: [], calls: [], kinds: {}, last: 0, cur: -1, t: 0, n: 0 }, raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((ts) => { if (ts !== P.cur) { if (P.on && P.last) { P.js.push(P.t); P.calls.push(P.n); P.gap.push(ts - P.last); } P.t = 0; P.n = 0; P.last = ts; P.cur = ts; } const a = performance.now(); try { f(ts); } finally { P.t += performance.now() - a; } });
  ${count ? `for (const k of ['drawImage', 'fillRect', 'strokeRect', 'clearRect', 'fill', 'stroke', 'fillText', 'strokeText', 'putImageData']) { const o = CanvasRenderingContext2D.prototype[k]; CanvasRenderingContext2D.prototype[k] = function () { P.n++; if (P.on) P.kinds[k] = (P.kinds[k] || 0) + 1; return o.apply(this, arguments); }; }` : ''} })()`;
const sum = (a) => ({ avg: +C.avg(a).toFixed(2), p99: +C.pct(a, 0.99).toFixed(1), max: +Math.max(0, ...a).toFixed(1) });
function profile(p) {
  const by = new Map(p.nodes.map((n) => [n.id, n])), self = new Map(), dt = p.timeDeltas; let all = 0; p.samples.forEach((id, i) => { self.set(id, (self.get(id) || 0) + dt[i]); all += dt[i]; });
  const par = new Map(); for (const n of p.nodes) for (const c of n.children || []) par.set(c, n.id); const files = {}, fn = {}, inc = {};
  for (const [id, t] of self) { const n = by.get(id), f = n.callFrame, file = f.url ? f.url.split('/').pop() : f.functionName, name = f.functionName + ' ' + file; files[file] = (files[file] || 0) + t; fn[name] = (fn[name] || 0) + t; const seen = new Set(); for (let k = id; k !== undefined; k = par.get(k)) { const g = by.get(k).callFrame, s = g.functionName + ' ' + (g.url || '').split('/').pop() + ':' + g.lineNumber; if (!seen.has(s)) { seen.add(s); inc[s] = (inc[s] || 0) + t; } } }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => '  ' + (v / all * 100).toFixed(1) + '%  ' + k).join('\n'); return '檔案\n' + top(files, 22) + '\n函式（自己）\n' + top(fn, 25) + '\n函式（含叫到的）\n' + top(inc, 45);
}
(async () => {
  const rec = record(); if (process.env.HASH) { let h = 0; for (const s of rec.out) for (let i = 0; i < s.length; i += 7) h = (h * 31 + s.charCodeAt(i)) | 0; console.log('錄影', rec.out.length, h); }
  require(R + 'server/index.js'); const b = await C.open(), L = []; let calls = null;
  try {
    for (let i = 0; i <= +times; i++) {
      const count = i === +times, t = await b.tab('r' + i); if (dev === 'phone') { await C.phone(t); await C.throttle(t, 'none', 4); }
      await t.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE + ';' + HOOK(count && !process.env.PROF) }); await t.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
      await t.until(`window.PA && PA.Net && PA.Net.status === 'online' && PA.Lobby && !document.getElementById('join').disabled`, 60000);
      await t.eval(`__feed.log = ${JSON.stringify(rec.out)}; __feed.join = ${JSON.stringify(rec.join)}; PA.Lobby.selection = () => ({ mode: 'ffa', map: 'city', loadout: { c: 'vampire', t: 'frag', e: {} } }); document.getElementById('join').click(); 1`);
      await t.until('__feed.t0', 60000); await t.until(`__feed.i >= ${WARM * 30}`, 60000); if (process.env.PROF && count) { await t.send('Profiler.enable'); await t.send('Profiler.setSamplingInterval', { interval: 250 }); await t.send('Profiler.start'); }
      await t.eval('__f.on = true'); await t.until(`__feed.i >= ${(WARM + LEN) * 30 - 5}`, 60000); const r = await t.eval('({ js: __f.js, gap: __f.gap, calls: __f.calls, kinds: __f.kinds })');
      if (process.env.PROF && count) console.log(profile((await t.send('Profiler.stop')).profile)); if (count) calls = r; else L.push(r);
      if (process.env.SHOT && count) fs.writeFileSync(process.env.SHOT, Buffer.from((await t.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); await t.close();
    }
    const js = L.flatMap((x) => x.js), gap = L.flatMap((x) => x.gap), n = calls.calls.length;
    console.log(JSON.stringify({ what, dev, inView: +rec.seen.toFixed(1), js: sum(js), gap: sum(gap), fps: +(1000 / C.avg(gap)).toFixed(1), slow20: +(gap.filter((g) => g > 20.5).length / gap.length * 100).toFixed(1), slow33: +(gap.filter((g) => g > 34).length / gap.length * 100).toFixed(1), runs: L.map((x) => +C.avg(x.js).toFixed(2)), calls: sum(calls.calls), kinds: Object.fromEntries(Object.entries(calls.kinds).map(([k, v]) => [k, Math.round(v / n)])) }));
  } finally { await b.close(); } process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
