'use strict';
/*
 * PIXEL ARENA - 特效的停留與殘留（V0.30，public/js/residue.js）的測試：只算像素的部分，不用瀏覽器
 * 停頓、受擊、數量上限、設定這些要跑起來才看得到的，在 test/client-smoke.js 的「打擊感」那一段。
 *
 *   執行： npm run test:residue
 */
const H = require('./harness.js');
const { test, group, assert, finish } = H;
const R = require('../public/js/residue.js');
const CH = require('../shared/characters.js');

const SAMPLE = {
  arc: { r: 40, a: 0.4, half: 0.9, th: 5 }, claw: { r: 24, a: 0, half: 0.9, th: 3, gap: 4 }, thrust: { r: 46, a: 1, th: 6 }, ring: { r: 30, th: 6 }, pool: { r: 20 }, cone: { r: 30, a: 0, half: 0.6 },
  fan: { r: 34, a: 0, half: 0.8 }, burst: { r: 40, n: 13 }, scorch: { r: 14 }, crack: { r: 30, n: 7, th: 2.5 }, shaft: { r: 46, a: 0.4, half: 0.5, th: 20 }, gash: { r: 46, a: 0, th: 5, thorn: 1 }, runes: { r: 40 }, strands: { r: 34, n: 24 }
};
const lum = (c) => parseInt(c.substr(1, 2), 16) * 0.3 + parseInt(c.substr(3, 2), 16) * 0.59 + parseInt(c.substr(5, 2), 16) * 0.11;
// 算一格：有幾個像素、平均是六階裡的第幾階、佔到哪裡
function shot(shape, mat, seed, mark, hold, fade, cool, dim) {
  const o = R.norm(Object.assign({ x: 0, y: 0 }, SAMPLE[shape]), shape), P = R.pixels(shape, o, mat, seed, mark), px = new Map();
  R.frame(P, mat, hold, fade, cool, (x, y, c) => px.set(x + ',' + y, c), dim);
  let sum = 0; for (const c of px.values()) sum += c;
  return { n: px.size, tone: px.size ? sum / px.size : 0, px };
}

(async () => {
  console.log('PIXEL ARENA 特效的停留與殘留測試');
  group('材質');
  await test('八個角色各有自己的材質，而且材質真的存在；六階顏色由亮到暗', () => {
    const want = ['vampire', 'wendigo', 'lich', 'dullahan', 'succubus', 'marksman', 'yulefiend', 'miko', 'fortuna', 'phantom', 'goliath', 'conductor', 'banshee'], mains = new Set();
    for (const id of want) { assert(CH.has(id), '沒有這個角色：' + id); const m = R.of({ id }); assert(m, id + ' 沒有材質'); for (const k of ['main', 'soft', 'mark']) assert(R.MATS[m[k]], id + ' 的 ' + k); mains.add(m.main); }
    assert(mains.size === want.length, '有兩個角色共用同一種材質');
    for (const k in R.MATS) { const r = R.MATS[k].ramp; assert(r.length === 6, k); for (let i = 1; i < 6; i++) assert(lum(r[i]) < lum(r[i - 1]), k + ' 第 ' + i + ' 階沒有比較暗'); }
    return want.length + ' 個角色';
  });
  await test('V0.31：每一個能上場的角色都有自己的材質（劇本的演員除外）；巫女的荒魂換成火星', () => {
    let n = 0;
    for (const c of CH.list) { if (c.retired || /^st_/.test(c.id)) continue; const m = R.of(c); assert(m, c.id + ' 沒有材質'); for (const k of ['main', 'soft', 'mark']) assert(R.MATS[m[k]], c.id + ' 的 ' + k); n++; }
    assert(R.of({ id: 'miko' }, 0).main === 'paper' && R.of({ id: 'miko' }, 1).main === 'ember', '巫女的兩組沒有分開');
    return n + ' 個角色';
  });
  await test('V0.31：符文字（巫妖）和小紙片（巫女）一個字一起飄走，不會散成一點一點；兩種長得不一樣', () => {
    const o = R.norm({ x: 0, y: 0, r: 40 }, 'runes'), P = R.pixels('runes', o, 'rune', 1, false), Q = R.pixels('runes', o, 'paper', 1, false), go = new Map();
    for (let i = 0; i < P.length; i += 7) { const k = P[i + 4] + ',' + P[i + 5]; go.set(k, (go.get(k) || 0) + 1); }
    assert(go.size >= 4 && [...go.values()].every((x) => x >= 6), '有字被拆開了'); assert(P.length !== Q.length, '紙片和符文一樣');
    return go.size + ' 個字';
  });
  await test('沒有列在表裡的角色：照那一招自己的顏色，不會借到別人的材質', () => {
    assert(R.of({ id: 'nobody' }) === null, '沒有列的角色不該有材質');
    const m = R.byColor('#40c080'), c = R.MATS[m].ramp[1]; assert(parseInt(c.substr(3, 2), 16) > parseInt(c.substr(1, 2), 16), '綠色的招式殘留不是綠的：' + c);
    assert(R.byColor(undefined) === 'dust', '沒有顏色要用塵土');
  });
  group('三段');
  await test('停留：形狀幾乎不變（不縮小），只有邊緣在變', () => {
    for (const s of Object.keys(SAMPLE)) for (const m of ['blood', 'ice', 'blue', 'dust']) {
      if (R.SHAPES[s].list && s !== 'burst') continue;
      const a = shot(s, m, 1, false, 0, 0, -1), b = shot(s, m, 1, false, 2 / 3, 0, -1);
      assert(a.n > 20, s + '/' + m + ' 沒有像素'); assert(b.n > a.n * 0.8 && b.n < a.n * 1.25, s + '/' + m + ' 停留時大小變了：' + a.n + ' → ' + b.n);
    }
  });
  await test('消散：一階一階變暗、像素一塊一塊變少，剝下來的碎屑離開原本的形狀；最後幾乎沒有東西', () => {
    let checked = 0;
    for (const s of Object.keys(SAMPLE)) for (const m of Object.keys(R.MATS)) {
      if (/^c#/.test(m)) continue;
      const a = shot(s, m, 1, false, 0, 0, -1), mid = shot(s, m, 1, false, -1, 0.5, -1), end = shot(s, m, 1, false, -1, 0.96, -1);
      assert(mid.tone > a.tone, s + '/' + m + ' 沒有變暗'); assert(mid.n < a.n, s + '/' + m + ' 沒有剝落'); assert(end.n < a.n * 0.25, s + '/' + m + ' 最後還剩太多：' + end.n + ' / ' + a.n);
      if ([...mid.px.keys()].some((k) => !a.px.has(k))) checked++;
    }
    assert(checked > 100, '碎屑沒有離開原本的形狀');
    return checked + ' 種組合都有碎屑飄開';
  });
  await test('會傷人的區域留下的（dim）一開始就比較暗，不會看起來像還在傷人', () => {
    for (const s of ['pool', 'burst', 'fan']) { const a = shot(s, 'blood', 1, false, 0, 0, -1), d = shot(s, 'blood', 1, false, 0, 0, -1, 1); assert(d.tone >= a.tone + 0.3, s + '：' + a.tone.toFixed(2) + ' → ' + d.tone.toFixed(2)); }
  });
  group('聲音');
  await test('V0.31：音效沒有同名的（同名的後面那個會把前面的蓋掉，V0.30 的命中聲就這樣不見了）；命中聲和尾音都在', () => {
    const all = require('fs').readFileSync(require('path').join(__dirname, '../public/js/audio.js'), 'utf8'), src = all.slice(all.indexOf('  var S = {')), known = ['step', 'mawbite', 'bell', 'tread'], seen = {}, dup = [];
    for (const m of src.matchAll(/^    (\w+): function/gm)) { if (seen[m[1]] && known.indexOf(m[1]) < 0) dup.push(m[1]);      // known = V0.30 以前就撞名的，還沒處理
      seen[m[1]] = 1; }
    assert(dup.length === 0, '同名：' + dup.join('、')); assert(seen.hitsnap && seen.hittail && seen.snap && seen.thud, '少了音效');
    return Object.keys(seen).length + ' 種';
  });
  group('影格與效能');
  await test('整條影格（背景執行緒算的那一份）和一格一格算的一樣，每一格都在自己的格子裡', () => {
    for (const [s, mark] of [['arc', false], ['burst', false], ['crack', true], ['cone', false]]) {
      const o = R.norm(Object.assign({ x: 0, y: 0 }, SAMPLE[s]), s), n = 7, J = R.job({ shape: s, o, mat: 'ice', seed: 1, n, mark }), N = (mark ? R.COOL_N : R.HOLD_N) + n, P = R.pixels(s, o, 'ice', 1, mark);
      assert(J.w === J.fw * J.cols && J.h === J.fh * Math.ceil(N / J.cols) && J.data.length === J.w * J.h * 4, s + ' 的大小不對');
      for (let i = 0; i < N; i++) {
        const want = new Set(), a = mark ? [-1, i < R.COOL_N ? 0 : (i - R.COOL_N + 1) / (n + 1), i < R.COOL_N ? i / (R.COOL_N - 1) : 1] : (i < R.HOLD_N ? [i / R.HOLD_N, 0, -1] : [-1, (i - R.HOLD_N + 1) / (n + 1), -1]);
        R.frame(P, 'ice', a[0], a[1], a[2], (x, y) => want.add(x + ',' + y));
        const bx = (i % J.cols) * J.fw, by = Math.floor(i / J.cols) * J.fh; let got = 0;
        for (let y = 0; y < J.fh; y++) for (let x = 0; x < J.fw; x++) if (J.data[((by + y) * J.w + bx + x) * 4 + 3]) { got++; assert(want.has((x + J.x0) + ',' + (y + J.y0)), s + ' 第 ' + i + ' 格多了像素'); }
        assert(got >= want.size * 0.98, s + ' 第 ' + i + ' 格少了像素：' + got + ' / ' + want.size);
      }
    }
  });
  await test('裝置跟不上時自動改用短的殘留，順了就恢復；偶爾慢一幀不算', () => {
    R.feel(0.09); assert(!R.slow, '慢一幀就降級了'); for (let i = 0; i < 90; i++) R.feel(1 / 60); assert(!R.slow);
    for (let i = 0; i < 90; i++) R.feel(1 / 25); assert(R.slow, '一直很慢卻沒有降級');
    for (let i = 0; i < 40; i++) R.feel(1 / 50); assert(R.slow, '在邊緣來回跳'); for (let i = 0; i < 200; i++) R.feel(1 / 60); assert(!R.slow, '順了沒有恢復');
  });
  finish();
})();
