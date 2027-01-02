'use strict';
/*
 * 打包好的版本在真的瀏覽器裡走一遍：node tools/perf/packs-check.js（先 npm run build:web）
 * 大廳 → 每個模式進場 → 每個角色（含測試用）當對手一起打 → 對戰中才進來一個沒載過的角色。頁面上任何錯誤都列出來。ONLY=模式,… 只走幾個
 */
const PORT = 4600 + (process.pid % 90); Object.assign(process.env, { PORT: String(PORT), PA_DB: 'off', PA_TEST_HOOKS: '1', PA_TEST_CHARS: '1', PA_EVENT: 'on', LOG_LEVEL: 'silent', HOST: '127.0.0.1' });
const C = require('./chrome.js'), R = require('path').join(__dirname, '../..') + '/', S = require(R + 'server/index.js'), CH = require(R + 'shared/characters.js'), Lv = require(R + 'server/botlevels.js'), { Loadout } = require(R + 'shared/weapons.js'), fs = require('fs');
const only = (process.env.ONLY || '').split(',').filter(Boolean), out = process.env.SHOTS;
(async () => {
  const b = await C.open(); let bad = 0;
  async function page(name, fn) {
    if (only.length && !only.some((o) => name.startsWith(o))) return; const t = await b.tab(name), errs = [], urls = [], t0 = Date.now();
    t.on((m, p) => { if (m === 'Runtime.exceptionThrown') errs.push(((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text).slice(0, 300)); if (m === 'Runtime.consoleAPICalled' && p.type === 'error') errs.push(p.args.map((a) => a.value || a.description || '').join(' ').slice(0, 300)); if (m === 'Network.requestWillBeSent') urls.push(p.request.url.replace(/^http:\/\/[^/]+/, '').replace(/\?v=.*/, '')); });
    let note = ''; try { await t.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` }); await t.until("window.PA && PA.Net && PA.Net.status === 'online' && !document.getElementById('join').disabled", 120000); if (!await t.eval('PA.Packs.split')) throw new Error('送的不是打包好的版本'); note = (await fn(t, urls)) || ''; } catch (e) { errs.push('走不完：' + e.message); }
    if (out) fs.writeFileSync(out + '/pk-' + name + '.png', Buffer.from((await t.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); await t.close(); for (const r of S.rooms.slice()) for (const p of [...r.players.values()]) r.removePlayer(p.sid); S.rooms.length = 0;
    if (errs.length) bad++; console.log((errs.length ? '✗ ' : '✓ ') + name + ' ' + ((Date.now() - t0) / 1000).toFixed(0) + 's ' + note + (errs.length ? '\n    ' + [...new Set(errs)].slice(0, 6).join('\n    ') : ''));
  }
  const packs = "PA.Packs.all().concat('casino','story','xmas','boss').filter((p) => PA.Packs.has(p)).join()";
  const join = async (t, sel, ms) => { await t.eval(`PA.Lobby.selection = ((o) => () => Object.assign({ loadout: { c: 'vampire', t: 'frag', e: {} } }, ${JSON.stringify(sel)}${sel.mode === 'story' ? ", { story: PA.Story && PA.Story.join('" + (sel.script || 'winter') + "', 1) }" : ''}))(0); document.getElementById('join').click()`); await t.until("PA.Net.joined && document.getElementById('menu').classList.contains('hidden')", 120000); await C.sleep(ms || 4000); return t.eval(packs); };
  await page('lobby', async (t, urls) => { await C.sleep(1500); for (const tab of ['loadout', 'codex', 'play']) { await t.eval(`PA.Lobby.showTab('${tab}')`); await C.sleep(1500); if (tab === 'codex') { let blank = ''; for (let w = 0; w < 60; w++) { await C.sleep(1500); blank = await t.eval("[...document.querySelectorAll('.lb-codex-card')].filter((k) => k.querySelector('.lb-char-cv')).map((k) => [k.textContent.slice(0, 12), [...k.querySelectorAll('.lb-char-cv')].some((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n > 60; })]).filter((x) => !x[1]).map((x) => x[0]).join('、')"); if (!blank) break; } if (blank) throw new Error('圖鑑裡沒有畫出來：' + blank); } } const late = urls.filter((u) => /^\/p\/(casino|story|xmas|boss)\.js/.test(u)); if (late.length) throw new Error('大廳就載了 ' + late); return urls.filter((u) => /\.js$/.test(u)).length + ' 個程式檔'; });
  // 選角階段：開始 → 確認 → 進場（第一次開、什麼都還沒準備好）
  for (const solo of [false, true]) await page(solo ? 'pick-solo' : 'pick', async (t) => {
    if (solo) { await t.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?solo` }); await C.sleep(500); await t.until("window.PA && PA.Net && PA.Net.status === 'online' && !document.getElementById('choose').disabled", 60000); }
    await t.eval("window.__g = []; (function f(a) { requestAnimationFrame((b) => { if (a) __g.push(b - a); f(b); }); })(0); document.getElementById('choose').click()"); await t.until("document.getElementById('pick-go').textContent === '確認' && !document.getElementById('pick-go').disabled", 30000); await t.eval("document.getElementById('pick-go').click()");
    await t.until("PA.Net.joined && document.getElementById('menu').classList.contains('hidden') && document.getElementById('pick').classList.contains('hidden') && PA.Game.debug().ents > 0", 60000); await C.sleep(3000); const s = await t.eval('PA.Sprites.atlasStat()'); return '最長一幀 ' + Math.round(await t.eval('Math.max(...__g)')) + ' ms、當場算圖 ' + s.here + ' 次、畫面上 ' + await t.eval('PA.Game.debug().ents') + ' 人';
  });
  for (const map of ['opera', 'tokyo', 'trench']) await page('map-' + map, (t) => join(t, { mode: 'ffa', map }, 5000));
  for (const m of ['ffa', 'melee', 'zombie', 'clash', 'ctf', 'heist', 'boss', 'casino']) await page(m, (t) => join(t, { mode: m, map: '', boss: m === 'boss' ? 'boss_brandmgr' : '' }, 5000));
  for (const id of require(R + 'shared/story.js').ORDER) await page('story-' + id, async (t) => { await t.eval("document.querySelector('[data-mode=\"story\"]').click()"); await t.until('PA.Story', 60000); await C.sleep(300); const scripts = await t.eval("document.querySelectorAll('#lobby-scripts button').length"); if (!scripts) throw new Error('大廳沒有列出劇本'); return join(t, { mode: 'story', script: id }, 5000); });
  const all = CH.visible(true).map((c) => c.id);
  for (let i = 0; i < all.length; i += 10) await page('chars' + i / 10, async (t) => {
    await join(t, { mode: 'ffa', map: 'city', loadout: { c: all[i], t: 'frag', e: {} } }, 500); const room = S.rooms[0], me = [...room.players.values()].find((p) => !p.bot), B = all.slice(i, i + 10).map((id, k) => { const p = room.addPlayer({ id: 'x' + k, emit() {} }, '電腦' + k, { loadout: Loadout.normalize({ c: id, t: 'frag', e: {} }, { testChars: true }) }); p.x = me.x + (k % 5) * 25 - 50; p.y = me.y + (k < 5 ? -40 : 40); return Lv.make(room, p, 'hard', Math.random); });
    const step = room.step; let n = 0; room.step = function () { n++; me.hp = me.maxHp; for (const q of B) { if (n % 30 === 0) { q.p.hp = q.p.maxHp; room.debug(q.p, { cmd: 'cd0' }); } q.tick(); } return step.apply(room, arguments); };
    await C.sleep(12000); const miss = await t.eval(`PA.Net.roster && Object.values(PA.Net.roster).filter((r) => !PA.Packs.hasChar(r.ch)).length`); if (miss) throw new Error(miss + ' 個角色的程式沒載'); return all.slice(i, i + 10).join() + '；當場算圖 ' + await t.eval('PA.Sprites.atlasStat().here') + ' 次';
  });
  await b.close(); console.log(bad ? '有 ' + bad + ' 頁出錯' : '都沒有錯'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
