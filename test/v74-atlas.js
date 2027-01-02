'use strict';
/*
 * PIXEL ARENA - 角色圖集在背景執行緒算、存在瀏覽器（V0.74）的測試
 *   執行： npm run test:atlas
 * 這裡驗得到：每個角色都有人算、背景執行緒算的和直接算的逐像素一樣、第二次從存的那一份拿也一樣、版本換了會重算、伺服器的檔案版本與「沒變就不用重傳」、進場前問房間裡有誰。
 * 真的瀏覽器裡逐像素比對（改前改後）用 tools/perf/atlashash.js；會不會卡用 tools/perf/frames.js join。
 */
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http'), H = require('./harness.js');
const { group, assert, finish, test } = H, JS = path.join(__dirname, '..', 'public', 'js'), CH = require('../shared/characters.js'), A = require('../public/js/atlas.js');
const BIG = CH.list.filter((c) => c.look && A.kind(c.look));
const same = (a, b) => a && b && a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

// 假的背景執行緒：db = 假的 IndexedDB（一個 Map）；不給就是沒有地方存
function worker(db) {
  const out = [], made = [], ctx = { console, performance, setTimeout, Promise, Uint8Array, Uint8ClampedArray, Blob, Response, CompressionStream, DecompressionStream, importScripts: (...f) => f.forEach((n) => vm.runInContext(fs.readFileSync(path.join(JS, n), 'utf8'), ctx)), postMessage: (m) => { out.push(m); if (ctx.wake) ctx.wake(); } };
  const req = (v) => { const r = { result: v }; setTimeout(() => (r.onupgradeneeded && v && v.fresh && (v.fresh = false, r.onupgradeneeded()), r.onsuccess && r.onsuccess()), 0); return r; };
  if (db) ctx.indexedDB = { open: () => req({ fresh: true, createObjectStore() {}, transaction: () => ({ objectStore: () => ({ get: (k) => req(db.get(k)), put: (v, k) => { db.set(k, structuredClone(v)); return req(k); } }) }) }) };
  ctx.self = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(JS, 'quartworker.js'), 'utf8'), ctx);
  const build = () => { const b = ctx.PA.Atlas.build; ctx.PA.Atlas.build = (l, v) => { made.push(l.head); return b(l, v); }; }; build();
  return { ctx, made, ask: (q) => new Promise((ok) => { const n = out.length; ctx.wake = () => { if (out.length > n) ok(out[n]); }; ctx.onmessage({ data: q }); ctx.wake(); }) };
}
const get = (port, p, head) => new Promise((ok, bad) => http.get({ host: '127.0.0.1', port, path: p, headers: head || {} }, (r) => { let n = 0; const b = []; r.on('data', (d) => { n += d.length; b.push(d); }); r.on('end', () => ok({ s: r.statusCode, h: r.headers, n, t: Buffer.concat(b).toString() })); }).on('error', bad));

(async () => {
  group('誰來算');
  await test('每個 48×48 以上的角色都有人算，檔案都在；清單就是這些檔案', () => {
    assert(BIG.length >= 25, '只有 ' + BIG.length); const miss = CH.list.filter((c) => c.look && (c.look.tall || c.look.knight) && c.look.head !== 'veil' && !A.kind(c.look)); assert(!miss.length, miss.map((c) => c.id).join());
    for (const c of BIG) { const k = A.kind(c.look); for (const f of k.f) assert(fs.existsSync(path.join(JS, f)) && A.FILES.includes(f), c.id + ' ' + f); if (k.flag && k.flag !== 'maestro') assert(A.FLAGS.includes(k.flag), k.flag); }
    const plain = BIG.filter((c) => A.kind(c.look).m === 'Tall').map((c) => c.id).filter((i) => !/^(st|cz)_/.test(i)); assert(plain.join() === 'wolf', '有角色沒有自己的圖，會畫成狼之時刻的樣子：' + plain); return BIG.length + ' 個角色、' + A.FILES.length + ' 個檔案';
  });
  await test('背景執行緒算的和直接算的逐像素一樣；剪影也一樣', async () => {
    const w = worker(), base = worker();
    for (const id of ['ruyi', 'lindworm', 'brandmgr', 'vampire']) {
      const c = CH.get(id), k = A.kind(c.look); base.ctx.need(k.f); const T = base.ctx.PA.Atlas.build(c.look, 0), P = base.ctx.PA.Atlas.paint(c.look, T), m = await w.ask({ key: 't:' + c.idx, head: c.look.head, look: c.look, lv: 0 });
      assert(same(m.T.data, T.data) && same(m.T.solid, T.solid), id + ' 的圖'); for (const n of ['white', 'dark', 'halo']) assert(P[n] ? same(m[n], P[n]) : !m[n], id + ' 的 ' + n); assert(JSON.stringify(m.T.info) === JSON.stringify(T.info), id + ' 的位置');
      let bad = 0; if (m.ix) for (let i = 0; i < T.w * T.h; i += 53) { const j = m.ix[i] * 4; for (let q = 0; q < 3; q++) if (T.data[i * 4 + 3] && m.pal[j + q] !== T.data[i * 4 + q]) bad++; } assert(!bad, id + ' 的顏色索引');
    }
  });

  group('存在瀏覽器');
  await test('第二次開不用重算、拿到的一模一樣；版本換了就重算並蓋掉舊的', async () => {
    const db = new Map(), c = CH.get('fortuna'), q = (ver) => ({ key: 't:' + c.idx, head: c.look.head, look: c.look, lv: 0, ver }), w1 = worker(db), a = await w1.ask(q('v1')); assert(a.from === 'made' && w1.made.length === 1, '第一次 ' + a.from);
    for (let i = 0; i < 200 && !db.size; i++) await new Promise((r) => setTimeout(r, 20)); assert(db.size === 1, '沒有存');
    const w2 = worker(db), b = await w2.ask(q('v1')); assert(b.from === 'kept' && !w2.made.length, '第二次 ' + b.from); assert(same(a.T.data, b.T.data) && same(a.T.solid, b.T.solid) && same(a.dark, b.dark) && same(a.white, b.white) && JSON.stringify(a.T.info) === JSON.stringify(b.T.info), '拿回來的不一樣');
    const w3 = worker(db), d = await w3.ask(q('v2')); assert(d.from === 'made', '換版本 ' + d.from); for (let i = 0; i < 200 && db.get('t:' + c.idx).ver !== 'v2'; i++) await new Promise((r) => setTimeout(r, 20)); assert(db.size === 1 && db.get('t:' + c.idx).ver === 'v2', '舊的還在');
    const raw = a.T.data.length, kept = db.get('t:' + c.idx).data.byteLength; return Math.round(raw / 1024) + ' KB 存成 ' + Math.round(kept / 1024) + ' KB';
  });
  await test('存的那一份壞掉：當作沒有，重算', async () => {
    const c = CH.get('fortuna'), db = new Map([['t:' + c.idx, { ver: 'v1', zip: true, T: { w: 9, h: 9 }, data: new ArrayBuffer(5), solid: new ArrayBuffer(5) }]]), m = await worker(db).ask({ key: 't:' + c.idx, head: c.look.head, look: c.look, lv: 0, ver: 'v1' }); assert(m.from === 'made' && m.T.data.length, m.from || m.error);
  });

  group('伺服器');
  const srv = await H.startServer(4700 + Math.floor(Math.random() * 200), { PA_TEST_HOOKS: '1' }), port = srv.port;
  await test('沒變的檔案不用重傳（304），代理改過的 ETag 也認得；每個檔案的版本都問得到', async () => {
    const a = await get(port, '/js/atlas.js'), tag = a.h.etag; assert(a.s === 200 && tag && a.n > 1000, '第一次 ' + a.s);
    for (const t of [tag, 'W/' + tag, '"x", W/' + tag]) { const b = await get(port, '/js/atlas.js', { 'If-None-Match': t }); assert(b.s === 304 && b.n === 0 && b.h.etag === tag, t + ' ' + b.s); }
    const c = await get(port, '/js/atlas.js', { 'If-None-Match': '"別的"'.replace(/[^"\x20-\x7e]/g, 'z') }); assert(c.s === 200 && c.n === a.n, '版本不同要重傳'); assert((await get(port, '/js/none.js')).s === 404 && (await get(port, '/../server/index.js')).s !== 200, '路徑');
    const v = JSON.parse((await get(port, '/api/art')).t).files; assert(A.FILES.every((f) => v[f] && v[f].length > 8) && '"' + v['atlas.js'] + '"' === tag, '版本');
  });
  await test('進場前問房間裡有哪些角色：不會因此開房；皮行者一律算在裡面；要開新房又有電腦補位就回答「不知道」', async () => {
    const b = new H.Bot('甲', port); await b.connect(); const ask = (o) => new Promise((ok) => b.socket.emit('cast', o, ok)), rooms = async () => JSON.parse((await get(port, '/healthz')).t).rooms.length;
    const e = await ask({ mode: 'ffa' }); assert(e.ok && !e.cast.length && !e.all && await rooms() === 0, JSON.stringify(e)); const k = await ask({ mode: 'clash' }); assert(k.all === true && await rooms() === 0, JSON.stringify(k));
    const c = new H.Bot('乙', port); await c.connect(); await new Promise((ok) => c.socket.emit('join', { name: '乙', mode: 'ffa', map: 'city', loadout: { c: 'banshee', t: 'frag', e: {} } }, ok));
    const r = await ask({ mode: 'ffa', map: 'city' }); assert(r.cast.sort((x, y) => x - y).join() === [CH.get('banshee').idx, CH.get('skinwalker').idx].sort((x, y) => x - y).join() && !r.all, JSON.stringify(r)); assert((await ask({ mode: 'ffa', map: 'base' })).cast.length === 0 && await rooms() === 1, '別張圖');
    assert((await ask({ mode: '亂寫', map: 7, boss: {} })).ok, '亂送的'); b.socket.disconnect(); c.socket.disconnect();
  });
  await srv.stop(); finish();
})();
