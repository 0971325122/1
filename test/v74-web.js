'use strict';
/*
 * PIXEL ARENA - 前端打包、長期快取、用到才載（V0.74）的測試
 *   執行： npm run test:web        要 esbuild（npm install）；沒有的話打包的那幾項略過
 * 這裡驗得到：每個檔案剛好在一包裡、只打包 public／shared、送出去的內容和標頭、原始檔改過就不用舊的、單機的對戰程式、保密的東西不在裡面、載入器的先後與重試。
 * 真的瀏覽器裡每個模式、每個角色載不載得起來用 tools/perf/packs-check.js。
 */
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http'), zlib = require('zlib'), H = require('./harness.js');
const { group, assert, finish, test } = H, ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'test-output', 'web-' + process.pid);
process.env.PA_WEB_DIR = DIR; process.env.WEB_Q = '1';
const B = require('../tools/build-web.js'), P = require('../tools/packs.js'), CH = require('../shared/characters.js');
let has = true; try { require.resolve('esbuild'); } catch (e) { has = false; }
const built = (n, f) => (has ? test(n, f) : H.skip ? H.skip(n, '沒有裝 esbuild') : null);
const get = (port, p, head) => new Promise((ok, bad) => http.get({ host: '127.0.0.1', port, path: p, headers: head || {} }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => ok({ s: r.statusCode, h: r.headers, b: Buffer.concat(b) })); }).on('error', bad));

(async () => {
  group('分成哪幾包');
  await test('index.html 的每個程式剛好在一包裡；一開始載的兩包裡沒有賭場、劇本、聖誕、Boss、各角色的畫面', () => {
    const pl = B.plan(), html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8'), tags = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => (m[1][0] === '/' ? m[1] : '/' + m[1])), all = Object.values(pl.packs).concat(Object.values(pl.px)).flat();
    assert(all.length === tags.length && new Set(all).size === all.length && tags.every((t) => all.includes(t)), all.length + '／' + tags.length);
    const first = pl.packs.core.concat(pl.packs.battle).join(); assert(!/casino|kanna|story\.js,?.*js\/story|heist|bossview|devilshot|kagura/.test(first.replace('/shared/story.js', '')), '一開始就載了不該載的'); return 'core ' + pl.packs.core.length + '、battle ' + pl.packs.battle.length + ' 個檔案';
  });
  await test('每個有自己一包的角色都對得到；會出現在 Boss 模式的也算', () => { for (const k in P.CHARS) assert(CH.has(k), '沒有這個角色：' + k); });

  group('載入器（public/js/packs.js）');
  await test('照先後載、一個網址只載一次、失敗會再試、載好了通知；沒有打包的時候一律回答有', async () => {
    const mk = (packs, fail) => { const urls = [], w = { PA_PACKS: packs, setTimeout: (f) => setTimeout(f, 1), console }, doc = { createElement: () => ({ remove() {} }), head: { appendChild(s) { if (s.rel) return; urls.push(s.src); setTimeout(() => (fail && fail[s.src]-- > 0 ? s.onerror() : s.onload()), 2); } } }; w.window = w; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/js/packs.js'), 'utf8'), { window: w, document: doc, setTimeout: w.setTimeout, console }); return { K: w.PA.Packs, urls, PA: w.PA }; };
    const o = { packs: { a: ['1', '2'], b: ['2', '3'] }, modes: { m: ['a'] }, chars: { 7: ['a', 'b'] }, px: {}, urls: { '/x': '/x?v=1' } }, t = mk(o, { 2: 1 }), seen = []; t.K.on((p) => seen.push(p));
    assert(!t.K.hasChar(7) && t.K.hasChar(8)); const ok = await Promise.all([new Promise((r) => t.K.ready(['a', 'b'], r)), new Promise((r) => t.K.ready(['b'], r))]); assert(ok.every(Boolean) && t.K.hasChar(7), '沒載好'); assert(t.urls.join('') .startsWith('12') || t.urls.length === 4, t.urls.join()); assert(t.urls.filter((u) => u === '1').length === 1 && t.urls.filter((u) => u === '3').length === 1 && seen.sort().join() === 'a,b', t.urls + ' ' + seen);
    assert(t.PA.asset('/x') === '/x?v=1' && t.PA.asset('/y') === '/y'); const z = mk(o, { 1: 99 }); assert(await new Promise((r) => z.K.ready(['a'], r)) === false && !z.K.has('a'), '一直失敗要回報'); const n = mk(undefined); assert(n.K.hasChar(7) && n.K.has('a') && !n.K.split, '沒打包');
  });

  group('打包好的版本');
  let M = null; await built('打包；載入的程式都是合法的；沒有碰到 public、shared 以外的東西', () => {
    M = B.build().M; for (const f of fs.readdirSync(DIR)) if (/^\d+$/.test(f)) { const s = fs.readFileSync(path.join(DIR, f), 'utf8'); if (!/^<!|^[:@.*#a-z]/i.test(s.slice(0, 1)) || /^(!|\(|"use|window|var|function)/.test(s)) { if (!/^<!/.test(s) && !/^:root|^@|^\*|^html/.test(s)) new vm.Script(s); } }
    for (const c of CH.list) if (P.CHARS[c.id]) assert(M.chars[c.idx] && M.chars[c.idx].includes('c-' + c.id), c.id); assert(M.chars[CH.get('paragon').idx].join() === 'c-goliath,c-paragon' && M.modes.boss.includes('c-brandmgr'), '一起要載的'); let bad = 0; try { require('../tools/build-web.js').plan(); } catch (e) { bad++; } assert(!bad);
  });
  const run = async (env, fn) => { const s = await H.startServer(4950 + Math.floor(Math.random() * 40), Object.assign({ PA_WEB_DIR: DIR, PA_WEB: '' }, env)); try { await fn(s.port); } finally { await s.stop(); } };
  await built('送出去的：網頁只有兩個程式一個樣式；帶版本號的一直留著、改過版本號就不會；照瀏覽器收得下的壓縮；沒變回 304', () => run({}, async (port) => {
    const a = await get(port, '/'), html = a.b.toString(), js = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); assert(js.length === 2 && js.every((u) => /\?v=/.test(u)) && (html.match(/rel="stylesheet"/g) || []).length === 1 && a.h['cache-control'] === 'no-cache', js.join());
    const plain = await get(port, js[0]), br = await get(port, js[0], { 'Accept-Encoding': 'gzip, br' }), gz = await get(port, js[0], { 'Accept-Encoding': 'gzip' }), no = await get(port, js[0], { 'Accept-Encoding': 'br;q=0, gzip;q=0' });
    assert(/immutable/.test(plain.h['cache-control']) && !plain.h['content-encoding'] && br.h['content-encoding'] === 'br' && gz.h['content-encoding'] === 'gzip' && !no.h['content-encoding'] && br.h.vary === 'Accept-Encoding', '標頭'); assert(zlib.brotliDecompressSync(br.b).equals(plain.b) && zlib.gunzipSync(gz.b).equals(plain.b), '內容'); assert(br.b.length < plain.b.length / 2.5, '沒壓到');
    const old = await get(port, js[0].replace(/v=.*/, 'v=old')); assert(old.h['cache-control'] === 'no-cache', '舊的版本號不能留著'); assert((await get(port, js[0], { 'If-None-Match': 'W/' + plain.h.etag })).s === 304, '304');
    const art = M.urls['/art/stage/vampire.bin'], g = await get(port, art); assert(/immutable/.test(g.h['cache-control']) && g.b.equals(fs.readFileSync(path.join(ROOT, 'public/art/stage/vampire.bin'))), '動畫檔'); for (const f in M.px) assert((await get(port, M.px[f])).s === 200, f);
    for (const p of ['/docs/private/x.md', '/../docs/private/x.md', '/p/../../docs/compatibility-plan.md', '/manifest.json', '/dist/web/manifest.json', '/tools/packs.js']) assert((await get(port, p)).s !== 200, p); return 'core br ' + Math.round(br.b.length / 1024) + ' KB（快速壓縮）';
  }));
  await built('單機的對戰程式縮過以後照樣打得起來；活動開不開另外問', () => run({ PA_EVENT: 'on' }, async (port) => {
    const html = (await get(port, '/')).b.toString(), u = /PA_SOLO_SIM_URL="([^"]+)"/.exec(html)[1], ev = await get(port, '/solo/event.js'), s = (await get(port, u)).b.toString(), ctx = { console, setTimeout, clearTimeout, queueMicrotask, performance, Math, localStorage: { getItem: () => null, setItem() {} } }; ctx.self = ctx.window = ctx; vm.createContext(ctx); vm.runInContext(ev.b.toString(), ctx); assert(ctx.PA_EVENT.force === 'on' && ev.h['cache-control'] === 'no-store'); vm.runInContext(s, ctx);
    const srv = new ctx.PA_SOLO_SIM.LocalServer({ bots: 5, level: 'hard', defer: (f) => f() }), k = srv.socket(); let n = 0; k.on('s', () => n++); k.connect(); k.emit('join', { mode: 'ffa', map: 'city' }, () => {}); for (let i = 0; i < 150; i++) srv.step(); assert(n >= 150 && srv.errors === 0, n + ' ' + srv.errors);
  }));
  await built('原始檔改過一個字就不用打包好的，改送原始檔', async () => {
    const f = path.join(DIR, 'manifest.json'), keep = fs.readFileSync(f, 'utf8'), m = JSON.parse(keep); m.src['/js/hud.js'] = 'x'; m.stat['/js/hud.js'] = '1:1'; fs.writeFileSync(f, JSON.stringify(m)); assert(B.open().stale === '/js/hud.js'); await run({}, async (port) => { const h = (await get(port, '/')).b.toString(); assert(/src="js\/hud\.js"/.test(h) && !/PA_PACKS=/.test(h), '還在送舊的'); }); fs.writeFileSync(f, keep); assert(!B.open().stale);
    await run({ PA_WEB: 'raw' }, async (port) => assert(/src="js\/hud\.js"/.test((await get(port, '/')).b.toString()), 'PA_WEB=raw'));
  });
  // 保密詞裡有很多是普通的詞，別的地方本來就會用到；要確定的是打包沒有把別的東西帶進去：每一包裡有的詞，都是它自己的原始檔裡就有的
  await built('保密：打包沒有帶進製作端的筆記；每一包裡的保密詞都不比自己的原始檔多（這台電腦沒有 docs/private/ 就只檢查路徑）', () => {
    const roots = [ROOT, path.join(ROOT, '../../..')].map((r) => path.join(r, 'docs/private')).filter((d) => fs.existsSync(d)), txt = fs.readdirSync(DIR).filter((f) => /^\d+$/.test(f)).map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n'); assert(!/docs\/private|製作筆記|需求原文/.test(txt), '提到了本機的檔案');
    const man = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8')).files, pl = B.plan(), src = (u) => fs.readFileSync(u.startsWith('/shared/') ? path.join(ROOT, u) : path.join(ROOT, 'public', u), 'utf8'), packs = Object.keys(pl.packs).filter((k) => man['/p/' + k + '.js']).map((k) => [k, fs.readFileSync(path.join(DIR, man['/p/' + k + '.js'].f), 'utf8'), pl.packs[k].map(src).join('\n')]).concat([['sim', fs.readFileSync(path.join(DIR, man['/p/sim.js'].f), 'utf8'), require('../tools/solo-bundle.js').bundle(ROOT)]]);
    let n = 0; for (const d of roots) for (const f of fs.readdirSync(d)) if (/保密詞.*\.json$/.test(f)) { const w = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')), l = (Array.isArray(w) ? w : Object.values(w).flat(9)).filter((x) => typeof x === 'string' && x.length > 1); for (const x of l) { n++; for (const [k, b, a] of packs) assert(!b.includes(x) || a.includes(x), k + ' 多了第 ' + n + ' 個保密詞'); } } return n ? n + ' 個保密詞' : '沒有保密詞可以比';
  });
  fs.rmSync(DIR, { recursive: true, force: true }); finish();
})();
