'use strict';
/*
 * 載入和開場：node tools/perf/load.js <網址> [次數 3] [none,fast4g,slow4g] [pc,phone] [路徑，例如 /?solo]
 * 第一次開 = 全新的快取；第二次開 = 同一份快取、另外開一個分頁。能操作 = 大廳的「開始對戰」按得下去（連上伺服器）。
 * 手機 = 844×390、CPU 慢 4 倍。不會按「開始對戰」，所以對線上網址也不會留下玩家資料。
 */
const C = require('./chrome.js');
const PROBE = `(() => { const P = window.__p = { long: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  const h = setInterval(() => { const j = document.getElementById('join'); if (j && window.PA && PA.Net && PA.Net.status === 'online' && !j.disabled) { P.ready = performance.now(); clearInterval(h); } }, 10); })()`;
async function visit(b, ctx, url, net, cpu, mobile) {
  const t = await b.tab(ctx), req = new Map(); let bytes = 0, n = 0, cached = 0, s304 = 0, body = 0; const big = [];
  t.on((m, p) => {
    if (m === 'Network.requestWillBeSent') req.set(p.requestId, p.request.url);
    if (m === 'Network.requestServedFromCache') cached++;
    if (m === 'Network.responseReceived' && p.response.status === 304) s304++;
    if (m === 'Network.loadingFinished' && req.has(p.requestId) && !/^data:/.test(req.get(p.requestId))) { n++; bytes += p.encodedDataLength; big.push([p.encodedDataLength, req.get(p.requestId)]); }
  });
  await C.throttle(t, net, cpu); if (mobile) await C.phone(t);
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  await t.send('Page.navigate', { url });
  await t.until('window.__p && window.__p.ready', 180000);
  const at = { bytes, n };                                   // 到能操作為止
  await C.sleep(net === 'none' ? 4000 : 8000);               // 之後背景還抓了什麼
  const r = await t.eval(`(() => { const nav = performance.getEntriesByType('navigation')[0], fcp = performance.getEntriesByName('first-contentful-paint')[0], res = performance.getEntriesByType('resource');
    return { ready: __p.ready, fcp: fcp ? fcp.startTime : 0, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, long: __p.long, raw: res.reduce((a, e) => a + e.decodedBodySize, nav.decodedBodySize) }; })()`);
  await t.close();
  const before = r.long.filter((l) => l[0] < r.ready), after = r.long.filter((l) => l[0] >= r.ready);
  return { bytes: at.bytes, n: at.n, all: bytes, allN: n, cached, s304, ready: r.ready, fcp: r.fcp, dcl: r.dcl, load: r.load, raw: r.raw, longest: Math.max(0, ...before.map((l) => l[1])), longestAfter: Math.max(0, ...after.map((l) => l[1])), blockAfter: after.reduce((a, l) => a + l[1], 0), big: big.sort((a, b2) => b2[0] - a[0]).slice(0, 8) };
}
(async () => {
  const [url, times = '3', nets = 'none,fast4g,slow4g', devs = 'pc,phone', sub = '/'] = process.argv.slice(2), out = [];
  const b = await C.open();
  try {
    for (const dev of devs.split(',')) for (const net of nets.split(',')) {
      const F = [], S = [];
      for (let i = 0; i < +times; i++) { const ctx = dev + net + i, go = () => visit(b, ctx, url + sub, net, dev === 'phone' ? 4 : 1, dev === 'phone'); F.push(await go()); S.push(await go()); }
      for (const [k, L] of [['第一次', F], ['第二次', S]]) {
        const m = (f) => C.med(L.map((x) => x[f])), row = { dev, net, k, KB: Math.round(m('bytes') / 1024), files: m('n'), allKB: Math.round(m('all') / 1024), allFiles: m('allN'), s304: m('s304'), cached: m('cached'), rawKB: Math.round(m('raw') / 1024), fcp: Math.round(m('fcp')), ready: Math.round(m('ready')), longest: m('longest'), longestAfter: m('longestAfter'), blockAfter: m('blockAfter') };
        out.push(row); console.log(JSON.stringify(row));
      }
      if (process.env.BIG) console.log(F[0].big.map((x) => Math.round(x[0] / 1024) + ' KB ' + x[1]).join('\n'));
    }
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
