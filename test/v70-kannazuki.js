'use strict';
/*
 * PIXEL ARENA - 劇本模式的第三部（V0.70）的測試
 *
 * 在這個行程裡開房間，用假玩家（test/kannazuki-player.js）從頭玩到最後；規則一條一條另外測。
 * 這個檔案不寫演了什麼；要拿來掃的詞只在本機的 docs/private/，沒有那份資料的電腦會略過那一項。
 *
 *   執行： npm run test:kannazuki
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { test, skip, group, assert, finish, ROOT } = require('./harness.js');
const CFG = require('../shared/config.js');
const DATA = require('../shared/story.js');
const MAPS = require('../shared/maps.js');
const SH = require('../shared/shrine.js');
const CH = require('../shared/characters.js');
const TX = require('../server/story-kannazuki-text.js');
const DEF = require('../server/story-kannazuki.js');
const { SCRIPTS, cleanOptions } = require('../server/story.js');
const { Nav } = require('../server/bots.js');
const K = require('./kannazuki-player.js');

const T = CFG.TILE, IN = CFG.IN, R = DEF.RULE, S = SH.SPOT, J = JSON.stringify, INFO = DATA.get('kannazuki'), SEC = CFG.TICK_RATE;
const M = g => g.st.mem, sus = g => M(g).sus, say = (g, o) => g.st.debug(g.a.p, { kz: o });
const put = (g, q) => { g.a.p.x = q[0] * T; g.a.p.y = q[1] * T; g.a.p.hFrom = g.room.tick; };
const wait = (g, sec, each) => { for (let i = 0; i < sec * SEC; i++) { if (each) each(); K.tick(g); } };
const until = (g, f, sec, what) => K.until(g, f, sec, what);
const ended = g => !!(g.a.sy && g.a.sy.nd), found = g => !!(g.a.sy && g.a.sy.bg && g.a.sy.bg[4] === 2 && g.a.sy.bg[2]);
// 跳到某一場、什麼都不做；等到可以自己走
const still = (at, o) => { const g = K.play(at, Object.assign({ idle: true }, o)); until(g, () => { if (g.a.sy && g.a.sy.kz && g.a.sy.kz.film) g.st.onMessage(g.a.p, ['skip']); return g.a.sy && g.a.sy.kz && g.a.sy.kz.k; }, 30, '可以走'); return g; };

(async () => {
  group('設定與資料');
  await test('劇本登記好了：場次一樣、只有日期、只能一個人玩、沒有結尾過場的選項', () => {
    assert(DATA.ORDER.indexOf('kannazuki') >= 0 && SCRIPTS.kannazuki === DEF && J(INFO.scenes.map(q => q.id)) === J(DEF.scenes), '場次');
    for (const q of INFO.scenes) assert(/^十月[一二三四五六七八九十]+日(，(傍晚|入夜|夜裡|深夜))?$/.test(q.name), q.name);
    const o = cleanOptions({ script: 'kannazuki', seats: 2, at: 'kz5', docs: ['engi', 'diary:2', 'cal:0.0.0-12.1.0', 'cal:9', 'desk', 'x'] });
    assert(o.seats === 1 && o.at === 'kz5' && J(o.docs) === J(['engi', 'diary:2', 'cal:0.0.0-12.1.0']) && INFO.solo && INFO.plain, J(o));
  });
  await test('地圖：有名字的地方都走得到，兩道門關起來就出不去，燈的編號對得上', () => {
    const m = MAPS.fresh('shrine'), a = S.seat; m.setDoor('sealS', true); m.setDoor('sealN', true); let nav = new Nav(m);
    for (const k in S) { const p = nav.find(a[0] * T, a[1] * T, S[k][0] * T, S[k][1] * T, 20000); assert(p && p.found, k); }
    m.setDoor('sealS', false); m.setDoor('sealN', false); nav = new Nav(m); for (const k of ['town', 'cup']) { const p = nav.find(a[0] * T, a[1] * T, S[k][0] * T, S[k][1] * T, 20000); assert(!p || !p.found, k + ' 還走得到'); }
    const n = Object.values(SH.LAMPS).reduce((l, q) => l.concat(q), []); assert(n.length === m.lamps.length && n.every(i => m.lamps[i]), '燈');
    assert(SH.shaded(m, S.seat[0] * T, S.seat[1] * T) && !SH.shaded(m, 33 * T, 56 * T), '遮不遮得到');
  });
  await test('對話：每一段都有三種姿態，要讀過才有的選項都找得到出處，每個選項都有回答', () => {
    const keys = Object.values(TX.KNOW).reduce((l, q) => l.concat(q), []); let n = 0, own = 0;
    for (const k in TX.D) for (const q of TX.D[k]) { const st = q.a.map(a => a[0]); n++; assert(st.includes('high') && (st.includes('low') || st.includes('miss')) && (st.includes('even') || st.includes('sway')), k); for (const a of q.a) { assert(a[0] === 'high' || (a[2] && a[2].length), k + '：' + a[1]); if (a[0] === 'own') { own++; assert(keys.includes(a[3]) && a[4], k + '：' + a[3]); } } }
    for (const q of TX.DEER) assert(q.a.some(a => a[0] === 'ok') && q.a.some(a => a[0] === 'no'), q.say[0]);
    const all = Object.keys(TX.D).reduce((l, k) => l.concat(TX.D[k]), []).concat(TX.DEER).reduce((l, q) => l.concat(q.a.map(a => a[1])), []); const st = {}; for (const k in TX.D) for (const q of TX.D[k]) for (const a of q.a) { assert(!st[a[1]] || st[a[1]] === a[0], '同一句話有兩種姿態：' + a[1]); st[a[1]] = a[0]; } assert(all.length > 120, '選項太少'); return n + ' 段，' + own + ' 個要讀過才有';
  });
  await test('文件：每一份都打得開，記錄那一份的代號只收對的', () => { for (const id of DEF.docIds.concat(['new:diary:1', 'new:diary:5c', 'ema:1:0', 'ema:3:15', 'cal:0.0.0-30.3.1'])) { const d = DEF.doc(id); assert(d && d[3].length && d[3].every(p => p[1]), id); } for (const id of ['cal:', 'cal:5', 'cal:1.1.2', 'ema:4:0', 'new:diary:6', '__proto__']) assert(!DEF.doc(id) || id === '__proto__' && !Array.isArray(DEF.doc(id)), id); });

  group('從頭到尾');
  let full = null;
  await test('照提示玩得完：十四場照順序、疑心低、最後有收尾', () => {
    for (let i = 0; i < 4 && !full; i++) { const g = K.play('kz1', {}); try { until(g, () => ended(g), 5200, '演完'); } catch (e) { if (i === 3) throw e; continue; } full = g; if (g.a.sy.nd[2].indexOf(TX.CARD.home) < 0 && i < 3) full = null; }
    const seen = full.a.scenes.filter((q, i, l) => DEF.scenes.includes(q) && l.indexOf(q) === i); assert(J(seen) === J(DEF.scenes), J(seen)); assert(full.a.sy.nd[0] === 'done' && full.a.sy.nd[2].indexOf(TX.CARD.home) >= 0, J(full.a.sy.nd)); return Math.round(full.st.clock / 60) + ' 分鐘（一路用等的）';
  });
  await test('收尾照最後的數字分三種；選單接著玩的時候用存下來的那一份', () => {
    const end = (cal, o) => { for (let i = 0; i < 3; i++) { const g = K.play('kz7b', Object.assign({ docs: [cal] }, o)); until(g, () => ended(g) || M(g).tries > 0, 420, '收尾'); if (ended(g)) return g.a.sy.nd[2]; } return ''; }, c = (s, h, m) => 'cal:' + Array(6).fill('0.0.0').concat([s + '.' + h + '.' + m]).join('-');
    assert(end(c(0, 3, 0)).includes(TX.CARD.home), '低'); assert(end(c(0, 1, 0)).includes(TX.CARD.seat), '只有一個記號'); assert(end(c(0, 15, 1)).includes(TX.CARD.seat), '另一個記號'); assert(end(c(0, 3, 0), { leave: false }).includes(TX.CARD.white), '沒有走');
  });
  await test('中途離開、斷線重連：不會壞掉', () => { const g = still('kz2b'); wait(g, 3); const was = g.st.clock; g.room.detachPlayer(g.a.sock.id); wait(g, 2); assert(g.st.clock === was, '斷線時要停住'); const s2 = { id: 'again', emit: g.a.sock.emit }; g.a.sock = s2; assert(g.room.resumePlayer('rk-甲', s2) === g.a.p, '接不回來'); g.a.seq = 0; wait(g, 2); assert(g.st.clock > was && g.a.sy.kz && g.a.sy.kz.d === 1, '接不回來'); g.room.removePlayer(g.a.sock.id); for (let i = 0; i < 60; i++) g.room.step(); });

  group('疑心');
  await test('姿態：太客氣 +15、平常 0、讀過的 −5；居高臨下直接從當天重來', () => {
    const run = (pick, docs) => { const g = K.play('kz2b', { pick, docs: (docs || []).concat(['cal:0.0.0-40.0.0']) }); until(g, () => g.a.chosen.length >= 1 && !g.a.sy.op || found(g), 200, '選一個'); wait(g, 1); return g; };
    const at = g => g.a.sus.filter(q => q[1] !== TX.WHY.left && q[1] !== TX.WHY.away && q[1] !== TX.WHY.early && q[1] !== TX.WHY.none).map(q => q[0]);
    assert(J(at(run(['low']))) === J([R.low]), 'low ' + J(at(run(['low'])))); assert(!at(run(['even'])).length, 'even'); assert(J(at(run(['own'], ['engi']))) === J([R.own]), 'own'); assert(run(['own']).a.chosen[0] !== 'own', '沒讀過不該有那個選項');
    const g = run(['high']); until(g, () => found(g), 12, '黑屏上的一行'); assert(g.a.sy.bg[2] === TX.FOUND.high, g.a.sy.bg[2]); until(g, () => g.a.sy.sc === 'kz2' && g.a.sy.kz && g.a.sy.kz.k, 20, '回到當天早上'); assert(sus(g) === 40 && M(g).tries === 1, '疑心 ' + sus(g));
  });
  await test('感應：不在本殿 +10，連續加倍，在的時候歸零；滿了就重來；重來最多從 60 開始', () => {
    const g = still('kz5', { docs: ['cal:0.0.0-0.0.0-0.0.0-0.0.0-0.0.0'] }); put(g, [20, 56]); M(g).senseOn = false; const one = () => { const n = g.a.sus.length; say(g, { sense: 1 }); wait(g, 4); return g.a.sus.slice(n).map(q => q[0]); };
    assert(J(one()) === '[10]' && J(one()) === '[20]' && M(g).streak === 2, '加倍'); put(g, [31, 33.6]); assert(!one().length && M(g).streak === 0, '在的時候'); put(g, [20, 56]); assert(J(one()) === '[10]', '歸零之後');
    say(g, { add: 80 }); until(g, () => found(g), 12, '滿了'); assert(g.a.sy.bg[2] === TX.FOUND.full, g.a.sy.bg[2]); const h = still('kz5', { docs: ['cal:0.0.0-0.0.0-0.0.0-0.0.0-95.0.0'] }); assert(sus(h) === 95, '接著玩用存的'); say(h, { caught: 'high' }); until(h, () => M(h).tries === 1 && h.a.sy.kz && h.a.sy.kz.k, 30, '重來'); assert(sus(h) === R.redo, '重來 ' + sus(h));
  });
  await test('平常的感應：離開越久越容易遇到，在本殿裡不會加', () => {
    let sum = [0, 0]; for (const [i, q] of [[31, 33.6], [20, 57]].entries()) for (let n = 0; n < 4; n++) { const g = still('kz1'); wait(g, 12); wait(g, 110, () => { put(g, q); M(g).sus = 0; M(g).mud = []; const a = g.st.actors.get('miko'); if (a && !M(g).busy) { a.p.x = 50 * T; a.p.y = 40 * T; } }); sum[i] += g.a.sus.filter(z => z[1] === TX.WHY.away).length; }
    assert(sum[0] === 0 && sum[1] >= 1, J(sum)); return '四次各 110 秒：殿裡 ' + sum[0] + '、外面 ' + sum[1];
  });
  await test('外面被看到、看穿掃到：直接重來；柱子和牆擋得住', () => {
    const g = still('kz3'); const a = g.st.actors.get('miko'); g.st.stop(M(g).rt); a.path = null; a.p.x = 33 * T; a.p.y = 78 * T; put(g, [33, 84]); wait(g, 1); assert(M(g).caught === 'away', '外面 ' + M(g).caught);
    const b = (x, y) => { const h = still('kz5'); M(h).senseOn = false; h.st.stop(M(h).rt); const q = h.st.actors.get('miko'); q.path = null; q.p.x = 33 * T; q.p.y = 38.4 * T; put(h, [x, y]); say(h, { scan: 1 }); wait(h, 8, () => { if (!M(h).caught) put(h, [x, y]); }); return M(h).caught; };
    assert(b(36, 41) === 'scan', '掃到'); assert(!b(33 - 4.5 * 1.18, 38.4 + 2.8 * 1.18), '柱子後面'); assert(!b(20, 57), '外面');
  });
  await test('鏡子、影子、黑泥、地上的痕跡、供品：各加各的', () => {
    let g = still('kz5'); const m = M(g), her = () => g.st.actors.get('miko'); m.senseOn = false; g.st.stop(m.rt); her().path = null; her().p.x = 26 * T; her().p.y = 56 * T; put(g, [28.2, 56]); m.mirror = { x: 24 * T, y: 56 * T, a: 0, len: 128, half: 0.42, t: 0, held: 0 }; wait(g, 0.4); assert(J(g.a.sus.pop().slice(0, 2)) === J([R.mirror, TX.WHY.mirror]), '鏡子'); m.mirror = null;
    m.moon = true; m.expo = 0; put(g, [30, 56]); wait(g, 1.6); assert(g.a.sus.some(q => q[1] === TX.WHY.moon), '影子'); m.moon = false; g.a.sus.length = 0;
    say(g, { mud: [27, 57] }); wait(g, 0.6); assert(J(g.a.sus[0].slice(0, 2)) === J([R.stain, TX.WHY.stain]) && !m.mud.length, '痕跡 ' + J(g.a.sus)); g.a.sus.length = 0;
    g.a.input(IN.FIRE, 0); g.a.act = () => g.a.input(IN.FIRE, 0); wait(g, 0.3); assert(g.a.sus.some(q => q[0] === R.mud), '黑泥 ' + J(g.a.sus));
    g = still('kz4b'); M(g).offer = [{ id: 'z', kind: 'meat', x: 33 * T, y: 40 * T, good: false }]; put(g, [33, 40.6]); M(g).busy = false; g.a.act = () => g.a.input(0); wait(g, 0.2); g.room.onUse(g.a.p); wait(g, 2.4); assert(g.a.sus.some(q => q[0] === R.meat) && M(g).meat, '供品');
  });

  group('顯靈');
  await test('風：推得動東西、搖得響鈴；燈：點得亮、吹得熄；收：地上的收得掉', () => {
    const g = still('kz5'), m = M(g), press = (bit, aim) => { g.a.act = () => g.a.input(0, aim); wait(g, 0.1); g.a.act = () => g.a.input(bit, aim); wait(g, 0.1); g.a.act = () => g.a.input(0, aim); wait(g, 0.7); }; m.senseOn = false; g.st.stop(m.rt); g.st.hide('miko');
    m.push = [{ id: 'q', kind: 'charm', x: 27 * T, y: 56 * T, vx: 0, vy: 0 }]; put(g, [25, 56]); press(IN.SKILL, 0); assert(m.push[0].x > 29 * T && Math.abs(m.push[0].y - 56 * T) < 6, '推 ' + m.push[0].x / T); put(g, [33, 41]); m.rings = []; press(IN.SKILL, Math.PI / 2); assert(m.rings.length === 1, '鈴');
    put(g, [30.4, 53.8]); const was = g.st.world.out.includes(2); press(IN.SKILL2, Math.PI); assert(g.st.world.out.includes(2) !== was, '燈'); press(IN.SKILL2, Math.PI); assert(g.st.world.out.includes(2) === was, '再按一次'); say(g, { mud: [30, 54.6] }); say(g, { mud: [32, 53] }); press(IN.SKILL3, 0); assert(!m.mud.length, '收');
  });
  await test('搖鈴回應：兩下最好，一下、三下以上她有話說，不搖和太早搖各加一點', () => {
    const at = (n, early) => { const g = K.play('kz1', { deaf: true }); until(g, () => g.st.world.scene === 'kz1' && g.a.p.sy.line && g.a.p.sy.line[4] === TX.NORITO.morning[0], 200, '祝詞'); g.a.sus.length = 0; const b = g.st; const ring = () => { M(g).rings.push([b.clock, 'suzu']); if (M(g).onRing) M(g).onRing({ id: 'suzu' }); }; if (early) ring(); until(g, () => M(g).ringT > 0, 20, '等鈴'); for (let i = 0; i < n; i++) { ring(); wait(g, 0.4); } until(g, () => M(g).ringT === 0, 12, '等完'); wait(g, 0.5); return J(g.a.sus.map(q => q[1])); };
    assert(at(2) === '[]' && at(1) === '[]' && at(3) === '[]', '有回應'); assert(at(0) === J([TX.WHY.none]), '沒有'); assert(at(2, true) === J([TX.WHY.early]), '太早');
  });
  await test('節拍：準的不加，差太多、沒搖的加，加到上限為止；站在中央會加', () => {
    const go = (o, each) => { const g = K.play('kz4', Object.assign({ lot: 'right' }, o)); until(g, () => !!M(g).dance, 300, '開始'); g.a.sus.length = 0; while (M(g).dance || M(g).beat) { if (each) each(g); K.tick(g); } return g; }, n = (g, w) => g.a.sus.filter(q => q[1] === w).length;
    const a = go({}); assert(n(a, TX.WHY.beat) === 0 && M(a).hits === 12, '準的 ' + M(a).hits); const b = go({ deaf: true }); assert(n(b, TX.WHY.beat) === R.beatMax && M(b).bad === 12, '沒搖 ' + n(b, TX.WHY.beat)); const c = go({}, g => { if (M(g).dance) put(g, [M(g).dance.x / T, M(g).dance.y / T]); M(g).sus = 0; }); assert(n(c, TX.WHY.center) > 8, '中央 ' + n(c, TX.WHY.center));
  });

  group('後半');
  await test('一問一答那一段：對三題就過，不到三題加一大筆', () => { const run = pick => { const g = K.play('kz5', { pick, docs: ['cal:0.0.0-0.0.0-0.0.0-0.0.0-0.0.0'] }); g.a.help = null; until(g, () => M(g).pass !== undefined && M(g).day === 4, 600, '問完'); wait(g, 6); return g; }; const a = run(['even', 'ok']), b = run(['even', 'no']); assert(M(a).pass && !a.a.sus.some(q => q[0] === R.deer), '過'); assert(!M(b).pass && b.a.sus.some(q => q[0] === R.deer), '沒過'); });
  await test('對手：打得倒、推得開；撐不住就從那一段重來；收拾得乾淨就不加', () => {
    let won = null; for (let i = 0; i < 12 && !won; i++) { const g = K.play('kz6b', {}); until(g, () => M(g).tries > 0 || g.a.sy.sc === 'kz7', 700, '打完'); if (g.a.sy.sc === 'kz7') won = g; } assert(won, '十二次都沒過'); assert(!won.a.sus.some(q => q[1] === TX.WHY.stain || q[1] === TX.WHY.broken), J(won.a.sus));
    const g = K.play('kz6b', { idle: true }); until(g, () => M(g).tries === 1 && g.a.sy.kz && g.a.sy.kz.k, 200, '撐不住'); assert(g.a.sy.sc === 'kz6b', g.a.sy.sc);
  });
  await test('第二階以上：門口多掛的鈴用跑的會響，用走的不會', () => { const g = still('kz5b', { docs: ['cal:0.0.0-0.0.0-0.0.0-0.0.0-80.0.0'] }), m = M(g); m.senseOn = false; m.bells = [{ id: 'b0', x: 33 * T, y: 52 * T, t: 0 }]; const pass = bits => { m.rings = []; put(g, [33, 50.4]); g.a.act = () => g.a.input(IN.DOWN | bits, Math.PI / 2); wait(g, 1); return m.rings.length; }; assert(pass(IN.SPRINT) === 1, '跑'); assert(pass(0) === 0, '走'); });

  group('圖');
  await test('過場：長度兩邊一樣，每一段都畫得出來，相鄰的格子不一樣（不是同一張圖）', () => {
    const A = require('../public/js/kannaart.js'); assert(J(A.REEL) === J(DATA.REEL), '長度'); let n = 0; const a = new Uint32Array(480 * 270), b = new Uint32Array(480 * 270), arg = { days: [4, 5], scenes: ['sweep', 'hang', 'rope'] }, still2 = { pages: 1, dark: 1, blank: 1, town: 1, empty: 1, rope: 1 };
    for (let k = 1; k < A.REEL.length; k++) { let t = 0; for (; t < A.REEL[k]; t += k === 1 ? 1.7 : 0.9) { const o = A.draw(k, t, arg, a); A.draw(k, t + 0.3, arg, b); let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; n++; if (!still2[o.shot] && !(o.shot === 'ring' && t > 5.6)) assert(d > 12, k + ' 第 ' + t.toFixed(1) + ' 秒（' + o.shot + '）沒有動'); assert(a.every(v => v >>> 24 === 255), '有透明的點'); } A.draw(k, A.REEL[k] + 1, arg, a); } return n + ' 個時間點';
  });
  await test('人物：八個方向、每個姿勢都畫得出來，沒有碰到格子邊；場上的東西都有圖', () => {
    const F = require('../public/js/shrinefolk.js'), A = require('../public/js/shrineart.js'), L = CH.list.filter(c => F.has(c.look.cast)); assert(L.length === 10, L.length + ' 種'); let n = 0;
    for (const c of L) { const bad = [], use = c.look.cast === 'miko' ? null : /^(idle|walk|bow|clap|weep|startle|cower|munch|lunge|float)$/; for (let col = 0; col < F.COLS; col++) if (!use || use.test(F.FRAMES[col][0])) for (let d = 0; d < 8; d += col % 3 === 0 ? 1 : 3) { const q = F.frame(c.look, col, d), w = q.w; let on = 0, edge = 0; for (let i = 0; i < w * w; i++) if (q.data[i * 4 + 3]) { on++; const x = i % w, y = i / w | 0; if (!x || !y || x === w - 1 || y === w - 1) edge++; } n++; if (on < 60 || edge > 0) bad.push(F.FRAMES[col].join('') + '/' + d + ':' + edge); } assert(!bad.length, c.id + ' ' + bad.slice(0, 6).join(' ')); }
    for (const k of ['lant', 'jar', 'screen', 'broom', 'tub', 'flag', 'plaque', 'charm', 'easel', 'seal']) assert(J(Array.from(A.item(k, 0, 0).d.slice(0, 1900))) !== J(Array.from(new Uint8ClampedArray(1900))), k); return n + ' 格';
  });

  group('保密');
  await test('機密資料夾不進 git；打包檔裡有這一部', () => {
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }); assert(!git('ls-files', 'docs/private').trim(), 'docs/private 進了 git'); assert(/docs\/private/.test(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')), '.gitignore');
    const B = require('../tools/solo-bundle.js'), code = B.bundle(); const t = typeof code === 'string' ? code : J(code); assert(t.includes('server/story-kannazuki.js') && t.includes('shared/shrine.js') && !t.includes('docs/private/劇本-神無月'), '打包檔');
  });
  const words = path.join(ROOT, 'docs', 'private', '劇本-神無月-保密詞.json');
  const name = '大廳說明、程式註解、測試、文件都沒有寫出後面的事';
  if (!fs.existsSync(words)) skip(name, '這台電腦沒有 docs/private/ 的資料');
  else await test(name, () => {
    const W = JSON.parse(fs.readFileSync(words, 'utf8')), bad = [], look = (f, t) => { for (const w of W) if (t.includes(w)) bad.push(f + '：' + w); }, L = ['server/story.js', 'shared/story.js', 'shared/shrine.js', 'shared/maps.js', 'public/js/story.js', 'public/js/shrine.js', 'public/js/shrineart.js', 'public/js/shrinefolk.js', 'public/js/kannaart.js', 'public/js/kanna.js', 'public/css/kanna.css'].concat(fs.readdirSync(path.join(ROOT, 'server')).filter(f => /^story-kannazuki/.test(f)).map(f => 'server/' + f));
    for (const f of L) look(f, comments(fs.readFileSync(path.join(ROOT, f), 'utf8'), /\.css$/.test(f)));
    for (const f of ['test/v70-kannazuki.js', 'test/kannazuki-player.js', 'test/run-all.js', 'package.json']) look(f, fs.readFileSync(path.join(ROOT, f), 'utf8')); look('大廳', J([INFO.name, INFO.blurb, INFO.note, INFO.scenes]));
    for (const f of ['README.md', 'CHANGELOG.md', 'CLAUDE.md', 'test/client-smoke.js']) { const t = fs.readFileSync(path.join(ROOT, f), 'utf8'); for (const q of t.split('\n')) if (/神無月|V0\.70|kannazuki|第三部劇本/.test(q)) look(f, q); for (const q of t.split(/\n(?=## )/)) if (/^## V0\.70/.test(q)) look(f, q); } assert(!bad.length, bad.slice(0, 12).join('、')); return W.length + ' 個詞';
  });
  finish();
})();

// 把註解抽出來（字串裡的不算）
function comments(s, css) {
  const o = []; let i = 0, q = null; while (i < s.length) {
    const c = s[i], d = s[i + 1]; if (q) { if (c === '\\') { i += 2; continue; } if (c === q || (c === '\n' && q !== '`')) q = null; i++; continue; } if (!css && (c === '\'' || c === '"' || c === '`')) { q = c; i++; continue; }
    if (!css && c === '/' && d === '/') { let j = s.indexOf('\n', i); if (j < 0) j = s.length; o.push(s.slice(i, j)); i = j; continue; } if (c === '/' && d === '*') { let j = s.indexOf('*/', i); if (j < 0) j = s.length; o.push(s.slice(i, j)); i = j + 2; continue; } i++;
  } return o.join('\n');
}
