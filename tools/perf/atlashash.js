'use strict';
// 每個角色圖集的逐像素雜湊（圖、全白、黑影、金光、顏色索引、位置資料）：node tools/perf/atlashash.js > 檔案，改前改後各跑一次再 diff
//   第一次 = 新的瀏覽器；again = 同一個瀏覽器再開一次（從瀏覽器存的那一份拿）；sync = 沒有背景執行緒，在畫面執行緒上算
const PORT = 3900 + (process.pid % 90); Object.assign(process.env, { PORT: String(PORT), PA_DB: 'off', LOG_LEVEL: 'silent', HOST: '127.0.0.1' });
const C = require('./chrome.js'), mode = process.argv[2] || 'first'; require('../../server/index.js');
const CODE = `(async () => { const S = PA.Sprites, out = [], h = (a) => { let x = 2166136261 >>> 0; const d = a instanceof Uint8ClampedArray || a instanceof Uint8Array ? a : new TextEncoder().encode(a); for (let i = 0; i < d.length; i++) x = Math.imul(x ^ d[i], 16777619) >>> 0; return x.toString(36); };
  const px = (c) => { if (!c) return '-'; const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); return c.width + 'x' + c.height + ':' + h(g.getImageData(0, 0, c.width, c.height).data); };
  for (const c of PA.CHARACTERS.list) { if (!c.look) continue; const lvs = c.hunger ? [0, 1, 2, 3, 4] : [0]; if (PA.Packs) await new Promise((k) => PA.Packs.ready(PA.Packs.ofChar(c.idx), k)); for (const lv of lvs) { if (S.ready) await new Promise((k) => S.ready([c.idx + ':' + lv], k)); let s = S.char(0, c.idx, lv); for (let i = 0; i < 3000 && s.lv !== undefined && s.lv !== lv; i++) { S.warm([]); S.tick(); await new Promise((k) => setTimeout(k, 5)); s = S.char(0, c.idx, lv); } /* 溫迪戈：等那一級真的算好 */ if (s.lazy) { out.push(c.id + ' 逐格'); continue; }
    const meta = {}; for (const k of Object.keys(s).sort()) { if (['sheet', 'white', 'dark', 'halo', 'hurtC', 'hurtN'].includes(k)) continue; const v = s[k]; meta[k] = v && v.length > 999 && typeof v[0] === 'number' ? h(Uint8Array.from(v)) : v; }
    out.push([c.id, lv, px(s.sheet), px(s.white), px(s.dark), px(s.halo), 'ix', s.sheet.ix ? h(s.sheet.ix) + h(s.sheet.pal) : '-', 'meta', h(JSON.stringify(meta))].join(' ')); } } return { out, stat: S.atlasStat ? S.atlasStat() : null }; })()`;
(async () => {
  const b = await C.open();
  for (let i = 0; i < (mode === 'again' ? 2 : 1); i++) {
    const t = await b.tab('same'); if (mode === 'sync') await t.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.Worker = undefined;' });
    await t.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }); await t.until('window.PA && PA.Sprites && PA.Net && PA.Net.status === "online"', 60000);
    const r = await t.eval(CODE); if (i === (mode === 'again' ? 1 : 0)) { console.log(r.out.join('\n')); console.error(JSON.stringify(r.stat)); } await C.sleep(1500); await t.close();
  }
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
