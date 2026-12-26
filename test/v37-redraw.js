'use strict';
/*
 * PIXEL ARENA - 最早的四個角色重畫成 48×48（V0.37）的測試：吸血鬼、溫迪戈、巫妖、利刃
 * 只看圖和姿勢，直接載入 public/js 的檔案，不開伺服器、不用瀏覽器。接在遊戲裡的部分在 test/client-smoke.js 的「四個角色重畫」那一段。
 *
 *   執行： npm run test:redraw
 */
const { test, group, assert, finish } = require('./harness.js');
const G = require('../public/js/figure.js'), CH = require('../shared/characters.js'), W = require('../shared/weapons.js');
const MOD = { vampire: require('../public/js/vampire.js'), wendigo: require('../public/js/wendigo.js'), lich: require('../public/js/lich.js'), blade: require('../public/js/blademan.js') };
const look = (id) => CH.get(id).look, memo = {}, sheet = (id, lv) => memo[id + (lv || 0)] || (memo[id + (lv || 0)] = MOD[id].maker(look(id), lv || 0).done());
const ALL = [['vampire', 0], ['wendigo', 0], ['wendigo', 1], ['wendigo', 2], ['wendigo', 3], ['wendigo', 4], ['lich', 0], ['blade', 0]];
const cell = (T, d, p, fn) => { const n = T.cell; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (d * n + y) * T.w + p * n + x; if (T.solid[i]) fn(x, y, i * 4); } };
const box = (T, d, p) => { let a = 99, b = 0, c = 99, e = 0, n = 0; cell(T, d, p, (x, y) => { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); e = Math.max(e, y); n++; }); return { w: b - a + 1, h: e - c + 1, n }; };
const near = (T, d, p, q, ok) => { let c = 0; const n = T.cell; for (let y = q[1] - 2; y <= q[1] + 2; y++) for (let x = q[0] - 2; x <= q[0] + 2; x++) { if (x < 0 || y < 0 || x >= n || y >= n) continue; const i = ((d * n + y) * T.w + p * n + x) * 4; if (T.data[i + 3] && ok(T.data[i], T.data[i + 1], T.data[i + 2])) c++; } return c; };

(async () => {
  console.log('PIXEL ARENA 最早的四個角色（48×48）測試');
  group('角色資料');
  await test('四個角色都用大的角色圖；其他角色、劇本裡的人、喪屍、召喚物的外觀欄位沒有動', () => {
    for (const id in MOD) assert(look(id).tall, id + ' 要有 tall');
    for (const id of ['st_shield', 'zombie', 'infected', 'scavenger', 'bloodling', 'nailsworn', CH.baseId]) { const c = CH.get(id); if (id !== 'scavenger') assert(!c.look.tall, id + ' 不應該有 tall'); }
    for (const c of CH.list) if (/^st_/.test(c.id)) assert(!c.look.tall && c.look.cast, c.id + '：圖在 garrison.js');
    const wd = CH.get('wendigo'); assert(wd.look.size === 1.25 && wd.stats.hitR === CH.get('vampire').stats.hitR && !wd.stats.body, '只改畫面：受擊大小不變');
  });

  group('圖');
  await test('每個方向 × 每個姿勢都有畫、都不一樣，沒有碰到格子的邊；圖集不超過手機的上限（寬 4800）', () => {
    const out = [];
    for (const [id, lv] of ALL) {
      const T = sheet(id, lv), n = T.cell, seen = new Set(); let min = 1e9, edge = 0;
      for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) { let k = 0, h = 0; cell(T, d, p, (x, y, i) => { k++; h = (Math.imul(h ^ (x * 97 + y * 8191 + T.data[i] * 7 + T.data[i + 1] * 131 + T.data[i + 2] * 1009), 16777619)) >>> 0; if (!x || !y || x === n - 1 || y === n - 1) edge++; }); min = Math.min(min, k); seen.add(h); }
      assert(min > 260, id + lv + ' 最少只有 ' + min + ' 像素'); assert(seen.size === 8 * T.poses, id + lv + ' 有重複的格子：' + seen.size + '／' + 8 * T.poses); assert(edge <= 40, id + lv + ' 碰到邊 ' + edge + ' 個像素'); assert(T.w <= 4800 && T.h <= 576, id + lv + ' 圖集 ' + T.w + '×' + T.h);
      out.push(id + (lv || '') + ' ' + T.poses + ' 個姿勢');
    }
    return out.join('、');
  });
  await test('第 0 級是 48×48；真的是從正上方看：朝右和朝下是同一個輪廓轉 90 度', () => {
    for (const id in MOD) { const T = sheet(id), P = MOD[id].POSE; assert(T.cell === 48, id); for (const p of [P.IDLE, P.WALK]) { const a = box(T, 0, p), b = box(T, 2, p); assert(Math.abs(a.w - b.h) <= 2 && Math.abs(a.h - b.w) <= 2, id + '：朝右 ' + a.w + '×' + a.h + '、朝下 ' + b.w + '×' + b.h); } }
  });
  await test('認得出是原本那個人：吸血鬼的紅眼和紅內襯、溫迪戈的鹿角和冰藍的眼睛、巫妖的靈火和金冠、利刃的紅鏡片和刀鞘', () => {
    const has = (id, ok, min, what) => { const T = sheet(id); for (let d = 0; d < 8; d++) { let c = 0; cell(T, d, MOD[id].POSE.IDLE, (x, y, i) => { if (ok(T.data[i], T.data[i + 1], T.data[i + 2])) c++; }); assert(c >= min, id + ' 方向 ' + d + '：' + what + ' 只有 ' + c + ' 個像素'); } };
    has('vampire', (r, g, b) => r > 90 && g < 45 && b < 60, 24, '暗紅內襯'); has('vampire', (r, g, b) => r > 195 && g > 185 && b > 170, 8, '蒼白的皮膚和指爪');
    has('wendigo', (r, g, b) => r > 170 && g > 165 && b > 140 && r > b + 12, 24, '骨白的鹿角'); has('lich', (r, g, b) => g > 200 && b > 150 && r < 180, 6, '靈火'); has('lich', (r, g, b) => r > 170 && g > 120 && b < 110, 8, '舊金'); has('blade', (r, g, b) => r > 100 && g < 50 && b < 70, 10, '暗紅的刀鞘');
    for (const id of ['vampire', 'blade']) for (let d = 0; d < 8; d++) for (const q of sheet(id).info[d][0].eyes) assert(near(sheet(id), d, 0, q, (r, g) => r > 180 && g < 120) >= 1, id + ' 方向 ' + d + ' 的眼睛');
    for (let d = 0; d < 8; d++) for (const q of sheet('wendigo').info[d][0].eyes) assert(near(sheet('wendigo'), d, 0, q, (r, g, b) => b > 220 && b > r + 20) >= 1, '溫迪戈第 0 級的眼睛是冰藍的');
  });
  await test('溫迪戈吃越多越大、越猙獰：一級比一級大；第 1 級起眼睛變紅、沾血，第 4 級露出尖牙', () => {
    const n = [0, 1, 2, 3, 4].map((l) => { let s = 0; for (let d = 0; d < 8; d++) s += box(sheet('wendigo', l), d, 0).n; return Math.round(s / 8); });
    assert(n[2] > n[1] * 1.3 && n[3] > n[2] * 1.08 && n[4] > n[3] * 1.08, '大小 ' + n.join(' → '));
    const red = (l) => { let c = 0; const T = sheet('wendigo', l); cell(T, 2, 0, (x, y, i) => { if (T.data[i] > 115 && T.data[i + 1] < 60 && T.data[i + 2] < 60) c++; }); return c; }; const r = [0, 1, 2, 3, 4].map(red); assert(r[1] > r[0] && r[2] > r[1] + 10, '紅色 ' + r.join(' → '));
    for (let l = 1; l < 5; l++) for (let d = 0; d < 8; d++) for (const q of sheet('wendigo', l).info[d][0].eyes) assert(near(sheet('wendigo', l), d, 0, q, (a, b, c) => a > 200 && c < a) >= 1, '第 ' + l + ' 級方向 ' + d + ' 的眼睛要是紅的');
    const ratio = CH.hungerMods(CH.get('wendigo').hunger, 4).sizeMult; assert(Math.abs(MOD.wendigo.SCALE[4] - ratio) < 1e-9 && Math.abs(MOD.wendigo.SCALE[2] - CH.hungerMods(CH.get('wendigo').hunger, 2).sizeMult) < 1e-9, '畫出來的倍率要和角色資料一樣'); return n.join(' → ') + ' 像素';
  });
  await test('背景執行緒算的和自己算的一樣；單獨算一格也一樣；每張圖集不超過 255 種顏色', () => {
    const vm = require('vm'), fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'public', 'js'), out = [], ctx = { importScripts: (...f) => f.forEach((n) => vm.runInContext(fs.readFileSync(path.join(dir, n), 'utf8'), ctx)), postMessage: (m) => out.push(m) };
    ctx.self = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(dir, 'quartworker.js'), 'utf8'), ctx); ctx.onmessage({ data: { key: 'q:4:0', head: 'crown', look: look('lich'), lv: 0 } });
    const a = sheet('lich'), b = out[0].T; assert(out[0].key === 'q:4:0' && a.data.length === b.data.length && Buffer.compare(Buffer.from(a.data.buffer), Buffer.from(b.data.buffer)) === 0 && JSON.stringify(a.info) === JSON.stringify(b.info), '圖集不一樣');
    for (let i = 0; i < a.w * a.h; i += 97) { const c = out[0].ix[i] * 4; for (let q = 0; q < 4; q++) assert(out[0].pal[c + q] === a.data[i * 4 + q], '第 ' + i + ' 個像素的顏色'); }
    for (const [id, lv] of ALL) assert(G.index(sheet(id, lv).data).ix, id + lv + ' 超過 255 種顏色');
    for (const [id, p, d] of [['vampire', 13, 3], ['wendigo', 24, 6], ['blade', 22, 1]]) { const T = sheet(id), o = MOD[id].maker(look(id)).one(p, d); for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) for (let q = 0; q < 4; q++) assert(o.d[(y * 48 + x) * 4 + q] === T.data[((d * 48 + y) * T.w + p * 48 + x) * 4 + q], id + ' 的 (' + x + ', ' + y + ')'); }
  });

  group('長兵器');
  await test('長度照武器的攻擊距離：刺到底的時候，尖端離自己和打得到的距離差不多', () => {
    const reach = (id, pose, fn, lv) => { const M = MOD[id], T = sheet(id, lv), s = M[fn](look(id), 0, 0, lv || 0), h = T.info[0][pose].hands[1]; return h[0] - T.cell / 2 + s.w - s.x; };
    const at = (id) => W.WEAPONS.find((w) => w && w.id === id).range;
    const l = reach('vampire', MOD.vampire.POSE.STAB + 1, 'spear'), h = reach('wendigo', MOD.wendigo.POSE.STAB + 1, 'halberd'), k = reach('blade', MOD.blade.POSE.CUT_A + 1, 'katana');
    assert(Math.abs(l - at('lance')) <= 8, '長矛 ' + l + '／' + at('lance')); assert(Math.abs(h - at('halberd')) <= 8, '長戟 ' + h + '／' + at('halberd')); assert(Math.abs(k - at('blade')) <= 9, '長刀 ' + k + '／' + at('blade'));
    return '長矛 ' + l + '、長戟 ' + h + '、長刀 ' + k + ' px';
  });
  await test('插在地裡的長戟只少掉前端；翹起來的比較短；跟著溫迪戈變大', () => {
    const f = (p, lv, cut) => MOD.wendigo.halberd(look('wendigo'), 0, p, lv, cut).w; assert(f(0, 0) - f(0, 0, 8) >= 7 && f(0, 0) - f(0, 0, 8) <= 9, '插進去 8 px'); assert(f(0.6, 0) < f(0, 0) - 4 && f(0, 4) > f(0, 0) * 1.35, [f(0, 0), f(0.6, 0), f(0, 4)].join());
  });

  group('姿勢');
  await test('動作逐格換圖：走路、每一段攻擊、每一招、倒下都是不同的格子，而且都在範圍裡', () => {
    const run = (id, list) => list.forEach(([name, n, fn]) => { const M = MOD[id], s = new Set(); for (let i = 0; i < 200; i++) { const p = M.pick(fn(i / 200)); assert(Number.isInteger(p) && p >= 0 && p < M.POSES, id + '：' + name + ' 得到 ' + p); s.add(p); } assert(s.size >= n, id + '：' + name + ' 只有 ' + s.size + ' 格'); });
    const sw = (step, o) => (k) => Object.assign({ t: 1, swing: { step, k } }, o);
    run('vampire', [['站著', 5, (k) => ({ hold: 'claws', t: k * 3 })], ['走路', 6, (k) => ({ hold: 'claws', moving: true, phase: k * 12 })], ['右爪', 3, sw(0, { hold: 'claws' })], ['左爪', 3, sw(1, { hold: 'claws' })], ['撲擊', 3, sw(3, { hold: 'claws' })], ['猩紅之爪', 3, sw(0, { hold: 'claws', red: true })], ['夜宴', 2, (k) => ({ hold: 'cup', pour: 0.05, t: k })], ['血團', 3, (k) => ({ hold: 'cup', glob: k * 0.33 })], ['刺', 4, sw(0, { hold: 'spear' })], ['橫掃', 4, sw(2, { hold: 'spear' })], ['血夜', 4, (k) => ({ night: true, t: k })], ['倒下', 5, (k) => ({ fall: k })]]);
    run('wendigo', [['站著', 4, (k) => ({ t: k * 2 })], ['走路', 6, (k) => ({ moving: true, phase: k * 12 })], ['舉盾走', 6, (k) => ({ block: true, moving: true, phase: k * 12 })], ['刺', 4, sw(0)], ['橫掃', 4, sw(2)], ['盾擊', 3, (k) => ({ block: true, bash: k })], ['蓄力', 3, (k) => ({ wind: k })], ['擲出', 2, (k) => ({ thrown: k * 0.29 })], ['進食', 4, (k) => ({ eat: true, t: k })], ['啃食', 4, (k) => ({ gnaw: { bite: k * 0.4 } })], ['吼', 3, (k) => ({ roar: k * 0.49 })], ['空手走', 6, (k) => ({ bare: true, moving: true, phase: k * 12 })], ['倒下', 5, (k) => ({ fall: k })]]);
    run('lich', [['站著', 6, (k) => ({ t: k * 2 })], ['移動', 6, (k) => ({ moving: true, t: k * 2 })], ['咒言', 3, (k) => ({ word: k * 0.25 })], ['施法', 4, (k) => ({ cast: k * 0.59 })], ['空手', 3, sw(0, { empty: true })], ['倒下', 5, (k) => ({ fall: k })]]);
    run('blade', [['站著', 6, (k) => ({ t: k * 2 })], ['走路', 6, (k) => ({ moving: true, phase: k * 12 })], ['第一刀', 4, sw(0)], ['第二刀', 4, sw(1)], ['大迴旋', 6, sw(2)], ['瞄準', 4, (k) => ({ aim: true, t: k })], ['放出去', 3, (k) => ({ crush: k * 0.39 })], ['倒下', 5, (k) => ({ fall: k })]]);
  });
  await test('判定的那一刻手已經伸出去：近戰武器在前搖結束時換到出手的格子', () => {
    const w = (id) => W.WEAPONS.find((q) => q && q.id === id), at = (id, wid, step, tail, o) => { const q = w(wid), k = (q.windup + 0.012) / (q.windup + q.active + tail); return MOD[id].pick(Object.assign({ t: 1, swing: { step, k } }, o)); }, V = MOD.vampire.POSE, D = MOD.wendigo.POSE, B = MOD.blade.POSE;
    assert(at('vampire', 'claws', 0, 0.1, { hold: 'claws' }) === V.RIGHT + 1, '利爪'); assert(at('vampire', 'lance', 0, 0.1, { hold: 'spear' }) === V.STAB + 1, '長矛'); assert(at('wendigo', 'halberd', 0, 0.1) === D.STAB + 1, '長戟'); assert(at('wendigo', 'halberd', 2, 0.1) >= D.SWEEP + 1, '長戟橫掃'); assert(at('blade', 'blade', 0, 0.16) >= B.CUT_A + 1, '長刀');
  });
  finish();
})();
