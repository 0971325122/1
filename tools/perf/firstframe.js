'use strict';
// 進場後第一幀在忙什麼、每張地圖第一次畫和之後每幀各多久：node tools/perf/firstframe.js [pc|phone]
const PORT = 3700 + (process.pid % 90); Object.assign(process.env, { PORT: String(PORT), PA_DB: 'off', LOG_LEVEL: 'silent', HOST: '127.0.0.1' });
const C = require('./chrome.js'), dev = process.argv[2] || 'pc', maps = (process.argv[3] || 'ruins,warehouse,city,base,opera,tokyo').split(','), S = require('../../server/index.js'); if (dev === 'phone') C.slowWorker(S.server);
(async () => {
  const b = await C.open(); for (const map of maps) {
    const t = await b.tab('m'); if (dev === 'phone') { await C.phone(t); await C.throttle(t, 'none', 4); }
    await t.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__F = []; const __r = requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => __r((t) => { const a = performance.now(); f(t); if (window.__on && PA.Net.joined) __F.push(performance.now() - a); });` });
    await t.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }); await t.until('window.PA && PA.Net && PA.Net.status === "online" && !document.getElementById("join").disabled', 60000); await C.sleep(map === maps[0] ? (dev === 'phone' ? 25000 : 5000) : 2500);
    await t.send('Profiler.enable'); await t.send('Profiler.start');
    await t.eval(`PA.Lobby.selection = () => ({ mode: 'ffa', map: '${map}', loadout: { c: 'vampire', t: 'frag', e: {} } }); window.__on = true; document.getElementById('join').click()`); await t.until('__F.length > 60', 60000);
    const p = (await t.send('Profiler.stop')).profile, F = await t.eval('__F'), by = new Map(p.nodes.map((n) => [n.id, n])), par = new Map(), inc = {}; for (const n of p.nodes) for (const c of n.children || []) par.set(c, n.id);
    p.samples.forEach((id, i) => { const seen = new Set(); for (let k = id; k !== undefined; k = par.get(k)) { const g = by.get(k).callFrame, s = (g.functionName || '(匿名)') + ' ' + g.url.split('/').pop() + ':' + g.lineNumber; if (!seen.has(s)) { seen.add(s); inc[s] = (inc[s] || 0) + p.timeDeltas[i]; } } });
    const top = Math.max(...F.slice(0, 20)); console.log(`${dev} ${map}：最慢的一幀 ${top.toFixed(0)} ms，之後每幀 ${C.med(F.slice(30)).toFixed(1)} ms`);
    if (process.env.TOP) console.log(Object.entries(inc).filter((e) => /\.js:/.test(e[0])).sort((x, y) => y[1] - x[1]).slice(0, +process.env.TOP).map((e) => '   ' + (e[1] / 1000).toFixed(0) + ' ms ' + e[0]).join('\n'));
    await t.close(); await C.sleep(200);
  }
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
