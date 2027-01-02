'use strict';
/* V0.75 每幀繪製：FPS 上限、自動降畫質、設定的舊資料、長兵器的圖和原本一樣。npm run test:frame */
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm'), R = path.join(__dirname, '..') + '/';
const Pace = require(R + 'public/js/pace.js'), G = require(R + 'public/js/figure.js'), CH = require(R + 'shared/characters.js');
let ok = 0, bad = 0; const t = (n, f) => { try { f(); ok++; console.log('  ✓ ' + n); } catch (e) { bad++; console.log('  ✗ ' + n + '\n    ' + (e.stack || e).split('\n').slice(0, 4).join('\n    ')); } };
const drawn = (hz, cap, sec) => { const g = Pace.Gate(); let n = 0, last = 0, gap = 0; for (let i = 0; i < hz * sec; i++) { const ms = 1000 + i * 1000 / hz; if (g(ms, cap)) { if (last) gap = Math.max(gap, ms - last); last = ms; n++; } } return { fps: n / sec, gap }; };

console.log('FPS 上限');
t('不限：每次螢幕更新都畫', () => { for (const hz of [60, 100, 144]) assert.strictEqual(drawn(hz, 0, 5).fps, hz); });
t('各種螢幕選 60：不超過 61、不低於 54；選 30：29 ~ 31', () => { for (const hz of [60, 75, 90, 100, 120, 144, 165, 240]) { const a = drawn(hz, 60, 10).fps, b = drawn(hz, 30, 10).fps; assert(a >= 54 && a <= 61, hz + ' Hz 選 60 變成 ' + a); assert(b >= 28.5 && b <= 31, hz + ' Hz 選 30 變成 ' + b); } });
t('60 Hz（快一點、慢一點都算）的螢幕選 60 不會漏幀', () => { for (const hz of [59.9, 60, 60.1]) assert(drawn(hz, 60, 60).gap < 18, hz + ' ' + drawn(hz, 60, 60).gap); });
t('切到別的分頁再回來：馬上就畫', () => { const g = Pace.Gate(); g(0, 30); assert(g(60000, 30)); assert(!g(60005, 30)); assert(g(60034, 30)); });

console.log('自動畫質');
const run = (A, gap, js, sec, cap) => { let q; for (let s = 0; s < sec * 1000; s += gap) q = A.note(gap, js, cap || 0); return q; };
t('順的時候一直是高', () => { assert.strictEqual(run(Pace.Auto(true), 16.7, 8, 60), 2); assert.strictEqual(run(Pace.Auto(false), 10, 6, 60), 2); });
t('手機撐不住：約 1.5 秒降到中、約 3 秒降到低；電腦要 4 秒', () => { let A = Pace.Auto(true); assert.strictEqual(run(A, 50, 45, 1), 2); assert.strictEqual(run(A, 50, 45, 1), 1); assert.strictEqual(run(A, 50, 45, 2), 0); A = Pace.Auto(false); assert.strictEqual(run(A, 50, 45, 3), 2); assert.strictEqual(run(A, 50, 45, 2), 1); });
t('偶爾卡一下、切分頁都不算', () => { const A = Pace.Auto(true); for (let i = 0; i < 20; i++) { run(A, 16.7, 8, 2); A.note(120, 110, 0); A.note(5000, 5, 0); } assert.strictEqual(A.level, 2); });
t('順了 15 秒升一級；升上去又撐不住，下一次要等兩倍久', () => { const A = Pace.Auto(true); run(A, 50, 45, 2.1); assert.strictEqual(A.level, 1); assert.strictEqual(run(A, 16.7, 6, 13), 1); assert.strictEqual(run(A, 16.7, 6, 3), 2); assert.strictEqual(run(A, 50, 45, 2.1), 1); assert.strictEqual(run(A, 16.7, 6, 25), 1); assert.strictEqual(run(A, 16.7, 6, 7), 2); });
t('選了 30 FPS 上限、或手機省電壓在 30：不會因為這樣降', () => { assert.strictEqual(run(Pace.Auto(true), 33.3, 20, 30, 30), 2); assert.strictEqual(run(Pace.Auto(true), 33.3, 6, 30, 0), 2); });

console.log('設定');
const load = (saved) => { const s = {}; if (saved) s['pixel-arena-settings-v1'] = JSON.stringify(saved); const w = { localStorage: { getItem: (k) => s[k] || null, setItem: (k, v) => { s[k] = v; } } }; vm.runInNewContext(fs.readFileSync(R + 'public/js/settings.js', 'utf8'), { window: w }); return w.PA.Settings; };
t('新玩家：自動、從高開始、不限 FPS', () => { const d = load().data; assert.deepStrictEqual([d.gfx, d.quality, d.fpsCap], ['auto', 2, 0]); });
t('以前自己選過低、中的照舊；以前是高（預設）的變成自動', () => { assert.deepStrictEqual([0, 1, 2].map((q) => { const d = load({ quality: q }).data; return d.gfx + d.quality; }), ['00', '11', 'auto2']); });
t('手動選畫質馬上生效、重開還在；自動降下來的不會被存成下次的起點', () => { let S = load(); S.set('gfx', '1'); assert.strictEqual(S.data.quality, 1); S = load(JSON.parse(JSON.stringify(S.data))); assert.deepStrictEqual([S.data.gfx, S.data.quality], ['1', 1]); S = load({ gfx: 'auto', quality: 0 }); assert.strictEqual(S.data.quality, 2); });
t('壞掉的值回到預設', () => { const d = load({ gfx: 'x', fpsCap: 7 }).data; assert.deepStrictEqual([d.gfx, d.fpsCap], ['auto', 0]); });

console.log('長兵器的圖');
t('記住形狀再轉角度，和整把重算一模一樣（四種兵器、48 個角度）', () => {
  const draw = G.single, L = [['vampire', 'spear', 'vampire', []], ['goliath', 'blade', 'goliath', []], ['blademan', 'katana', 'blade', []], ['wendigo', 'halberd', 'wendigo', [0, 0]], ['wendigo', 'halberd', 'wendigo', [4, 8]], ['paragon', 'blade', 'paragon', [2, 6]]];
  for (const [f, fn, id, more] of L) for (let q = 0; q < 48; q += f === 'paragon' ? 6 : 2) for (const p of [0, 0.3]) {
    const M = require(R + 'public/js/' + f + '.js'), look = CH.get(id).look, a = q / 48 * Math.PI * 2, x = M[fn](look, a, p, ...more); let y;
    G.single = (c, s, an, l, d) => draw(c, s, an, l, d); try { y = M[fn](look, a, p, ...more); } finally { G.single = draw; }
    assert.deepStrictEqual([x.w, x.h, x.x, x.y], [y.w, y.h, y.x, y.y], f + q); assert(Buffer.from(x.d.buffer).equals(Buffer.from(y.d.buffer)), f + ' 第 ' + q + ' 個角度不一樣');
  }
});
console.log('\n' + ok + ' 項通過，' + bad + ' 項失敗'); process.exit(bad ? 1 : 0);
