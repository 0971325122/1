'use strict';
// 每個角色的圖集第一次算要多久（在主執行緒上）：node tools/perf/atlas.js [pc|phone]。圖集 = 走路、攻擊、受傷…全部的影格；屍體、倒地的圖另外列
const PORT = 3900 + (process.pid % 90); Object.assign(process.env, { PORT: String(PORT), PA_DB: 'off', LOG_LEVEL: 'silent', HOST: '127.0.0.1' });
const C = require('./chrome.js'), dev = process.argv[2] || 'pc'; require('../../server/index.js');
(async () => {
  const b = await C.open(), t = await b.tab('a'); if (dev === 'phone') { await C.phone(t); await C.throttle(t, 'none', 4); }
  // 不讓遊戲自己在背後先算
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.Worker = undefined; window.__st = window.setTimeout; document.addEventListener("DOMContentLoaded", () => { window.setTimeout = () => 0; }, true); window.requestAnimationFrame = () => 0;' });
  await t.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }); await t.until('window.PA && PA.Sprites && PA.Game && document.readyState === "complete"', 60000); await C.sleep(1500);
  const r = await t.eval(`(async () => { const out = []; for (const c of PA.CHARACTERS.list) { if (/^st_|^cz_/.test(c.id)) continue; const a = performance.now(); let e = ''; try { PA.Sprites.char(0, c.idx); } catch (x) { e = String(x); } const m = performance.now(); try { PA.Sprites.corpse(0, c.idx); PA.Sprites.downed(0, c.idx); } catch (x) {} const s = PA.Sprites.char(0, c.idx), w = s && s.sheet ? s.sheet.width * s.sheet.height : 0; out.push([c.id, Math.round(m - a), Math.round(performance.now() - m), Math.round(w * 4 / 1024), c.test ? 1 : 0, c.npc ? 1 : 0, e]); await new Promise((k) => __st(k, 20)); } 
    for (const id of ['ruins', 'warehouse', 'city', 'base', 'opera', 'tokyo']) { const M = PA.MAPS.byId[id]; if (!M) continue; const a = performance.now(); try { PA.Sprites.mapLayer(M.build ? M : M); } catch (x) {} out.push(['map:' + id, Math.round(performance.now() - a), 0, 0]); } return out; })()`);
  r.sort((a, b2) => b2[1] - a[1]); const off = r.filter((x) => !x[4] && !x[5] && x[3]); console.log(dev, '正式角色', off.length, '個合計', off.reduce((a, x) => a + x[1], 0), 'ms；', '圖集', Math.round(off.reduce((a, x) => a + x[3], 0) / 1024), 'MB'); console.log(r.map((x) => `${x[0]} ${x[1]}+${x[2]} ms ${x[3]} KB${x[4] ? ' 測試' : ''}${x[6] ? ' ' + x[6] : ''}`).join('\n'));
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
