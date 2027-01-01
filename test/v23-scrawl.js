'use strict';
/*
 * PIXEL ARENA - 劇本模式的第二部（V0.23 起）的測試
 *
 * 做法和 test/v13-story.js 一樣：在這個行程裡開房間，用會照著任務走的假玩家（test/story-player.js）從頭玩到這一版的最後。
 * 需求原文和對照的資料只留在本機的 docs/private/，這個檔案不寫演了什麼；這台電腦沒有那些資料的話，要拿來比對的幾項會略過。
 *
 *   執行： npm run test:scrawl
 */
const fs = require('fs');
const path = require('path');
const H = require('./harness.js');
const { test, skip, group, assert, finish, CFG, ROOT } = H;
const DATA = require('../shared/story.js');
const CH = require('../shared/characters.js');
const TEXT = require('../tools/story-text.js');
const TX = require('../server/story-scrawl-text.js');
const PLAY = require('../server/story-scrawl.js');
const { SCRIPTS, cleanOptions } = require('../server/story.js');
const P = require('./story-player.js');
const { tick, until, wait } = P;

const T = CFG.TILE, IN = CFG.IN, MILD = DATA.CLOSING.list[1][0], J = JSON.stringify, TICK = CFG.TICK_RATE, X = DATA.SHOT;
const DEF = SCRIPTS.scrawl, INFO = DATA.get('scrawl'), srcFile = TEXT.local('劇本-字很醜-需求原文.md');
const testIf = (has, name, fn) => (has ? test(name, fn) : skip(name, '這台電腦沒有 docs/private/ 的資料'));
const start = (seats, at, o) => P.start(seats, at, Object.assign({ story: { script: 'scrawl' } }, o));
const ended = v => !!(v.sy && v.sy.nd);
const texts = Object.keys(TX).map(k => (typeof TX[k] === 'string' ? TX[k] : TX[k].text));
const known = s => { const d = (s.dl || []).find(x => x[0].indexOf('habits:') === 0); return d ? d[0].slice(7).split('.') : []; };

// 會看題目回答的假玩家：聽過的答得出來，沒聽過的亂選。o.wrong = 故意都選錯；o.deaf = 晚上哪裡也不去聽；o.want = 遇到某個選項就選它
function brain(v, o) {
  o = o || {}; v.o = o; v.asks = []; v.saw = { cu: [], cards: [] };
  const spots = v.spots.bind(v), act = v.act.bind(v);
  v.spots = () => {
    const s = v.sy, all = spots(), sew = s.sk && s.sk[0] > 0 && ((s.tk || []).some(t => /縫/.test(t[0])) || (s.sk[0] > 1 && s.cd && !o.deaf));
    if (o.deaf) return all.filter(q => q[0].indexOf('ear:') && (q[0] !== 'glass' || sew));
    return all.filter(q => q[0] !== 'dawn' && q[0] !== 'dice' && (q[0] !== 'glass' || sew) && (q[0] !== 'bed' || !all.some(z => z[0] !== 'bed' && z[0] !== 'dice')));
  };
  v.act = () => {
    const s = v.sy; if (s && s.cu && J(s.cu) !== J(v.saw.last)) { v.saw.last = s.cu; v.saw.cu.push(s.cu); }
    if (s && s.op) {
      const l = s.op[2].map(q => q[0]); let w = Math.max(0, s.op[2].findIndex(q => !q[1]));
      if (l[0] === '縫一道') w = s.op[2][0][1] ? 2 : 0; else if (l.includes('走開')) w = l.indexOf('走開'); else if (l.includes('推給旁邊的人')) w = s.op[2][0][1] ? 1 : 0;
      else if (l.includes(TX.tear)) w = s.op[2][0][1] ? 1 : 0;
      else {
        for (const k of Object.keys(PLAY.Q)) { const a = PLAY.Q[k].opts.map(t => t.replace(/。$/, '')); if (!a.every(t => l.includes(t))) continue; const know = known(s).includes(PLAY.Q[k].habit); w = l.indexOf(a[o.wrong || !know ? 1 : 0]); if (v.lastQ !== s.op[0]) { v.lastQ = s.op[0]; v.asks.push({ id: k, know, sc: s.sc, first: l[0], right: a[0] }); } }
        for (const q of PLAY.STEPS) if (l.includes(q[1]) && l.includes(q[2]) && l.includes(q[3])) w = o.wrong && v.lastStep !== q[1] + s.op[0] && !v['tried' + q[1]] ? (v['tried' + q[1]] = 1, l.indexOf(q[2])) : l.indexOf(q[1]);
      }
      if (l.some(t => /口$/.test(t))) w = Math.max(0, l.findIndex(t => (o.wrong ? !/小/.test(t) : /小/.test(t))));
      if (o.want && l.includes(o.want)) w = l.indexOf(o.want);
      v.want = w;
    }
    if (s && s.bk !== undefined && !v.idle && !s.lk) { v.input((v.room.tick % 60 < 4 && !o.still ? IN.FIRE : 0) | (o.push ? 15 : s.bk), 0); return; }      // 只能往後退的那一段
    act();
  };
  return v;
}
const play = (seats, at, o, opt) => { const g = start(seats, at, opt); g.v.forEach((v, i) => brain(v, o && o[i] || o)); return g; };
const finale = (g, sec) => until(g, () => g.v.every(ended), sec || 1600, '走到最後');
const fails = g => g.st.cos.filter(h => h.failed).length;

(async () => {
  console.log('PIXEL ARENA 劇本模式：第二部');

  group('設定檔與保密');
  await test('劇本清單多了一部，排在後面；每一場都有名字、都對得到演出；選角色的地方照舊選不到劇本的角色', () => {
    assert(DATA.ORDER.slice(0, 2).join() === 'winter,scrawl' && INFO.id === 'scrawl' && INFO.name && INFO.blurb && INFO.note && INFO.map === 'pass', J(INFO));
    assert(DEF.scenes.join() === INFO.scenes.map(x => x.id).join() && INFO.scenes.every(x => x.name) && new Set(DEF.scenes).size === DEF.scenes.length, DEF.scenes.join());
    assert(!DATA.get('winter').scenes.some(x => DEF.scenes.includes(x.id)), '場次代號和第一部重複');
    const c = cleanOptions({ script: 'scrawl', seats: 2, at: 'zzz' }); assert(c.script === 'scrawl' && c.at === DEF.scenes[0], J(c));
    assert(!Object.keys(DEF.cast).some(k => { const q = CH.get(DEF.cast[k].char); return !q || !q.npc; }), '演員');
    for (const T2 of ['POSE', 'ITEM', 'MARK', 'SHOT']) { const l = Object.values(DATA[T2]); assert(new Set(l).size === l.length, T2 + ' 有重複的代號'); }
    return INFO.scenes.map(x => x.name).join('、');
  });
  await testIf(srcFile, '要照用的句子都和原文一字不差，也沒有在別的檔案重打', () => {
    const src = fs.readFileSync(srcFile, 'utf8') + fs.readFileSync(TEXT.SRC, 'utf8'), f = TEXT.FILES.find(q => /story-scrawl-text/.test(q.out));
    assert(J(TEXT.make(f)) === J(TX), '和原文產生的不一樣'); for (const t of texts) assert(src.indexOf(t) >= 0, t);
    for (const n of ['story-scrawl.js', 'story-scrawl-two.js']) { const code = fs.readFileSync(path.join(ROOT, 'server', n), 'utf8'); for (const t of texts) if (t.length > 5) assert(code.indexOf(t) < 0, n + ' 重打了：' + t); }
    return texts.length + ' 句';
  });
  await testIf(srcFile, '保密：還沒做的部分、只給製作端看的段落，沒有出現在任何公開的檔案和打包檔', () => {
    const sec = {}; let cur = null;
    for (const l of fs.readFileSync(srcFile, 'utf8').replace(/\r\n/g, '\n').split('\n')) { const m = /^【([^】]+)】/.exec(l); if (m) { cur = m[1]; sec[cur] = l.slice(m[0].length) + '\n'; } else if (cur) sec[cur] += l + '\n'; }
    const done = k => (/^[一二三四五六七]、/.test(k) || k === '結尾過場'), old = TEXT.FILES.map(f => J(require(f.out))).join('\n');      // 第一部已經公開的句子不算
    const last = fs.readFileSync(srcFile, 'utf8').trim().split('\n').slice(-2).join('\n');              // 最後是交代怎麼交件的，不是劇情
    const fine = old + last + '\n' + Object.keys(sec).filter(done).map(k => sec[k]).join('\n'), bits = new Set();
    for (const k of Object.keys(sec)) if (!done(k)) for (const s of sec[k].split(/[\s，。：；、｜「」『』（）()[\]…？！,.:=＝~～—\-／/→]+/)) if (s.length >= 6 && fine.indexOf(s) < 0) bits.add(s);
    assert(bits.size > 8, '抓到的片段太少：' + bits.size);
    // 這幾個是一般的字、或本來就寫在別的地方的檔案路徑，不算
    for (const w of ['docs', 'private', 'shared', 'public', 'server']) bits.delete(w);
    const files = [], bad = [];
    (function walk(d) { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d ? d + '/' + f.name : f.name; if (f.isDirectory()) { if (p !== 'docs/private' && !/^(node_modules|dist|test-output|data|\..*)$/.test(f.name)) walk(p); } else if (/\.(js|json|css|html|md|yaml|sql|txt|svg)$/.test(f.name)) files.push(p); } })('');
    const b = require('../tools/solo-bundle.js').bundle(ROOT), sim = typeof b === 'string' ? b : b.code || b.source || b.js, look = (n, t) => { for (const s of bits) if (t.indexOf(s) >= 0) bad.push(n + '：' + s); };
    for (const f of files) look(f, fs.readFileSync(path.join(ROOT, f), 'utf8')); look('/solo/sim.js', sim);
    assert(sim.indexOf('server/story-scrawl.js') > 0 && !/story-scrawl-two\.js['"]\] = /.test(sim), '兩個人玩才用得到的那一段不要打包進單機版');
    assert(!bad.length, bad.slice(0, 12).join('；')); return bits.size + ' 個片段、' + files.length + ' 個檔案';
  });

  group('一個人玩');
  const one = play(1, DEF.scenes[0]), LATE = DEF.scenes.slice(DEF.scenes.indexOf('ward')); let cost = 0, held = 0;      // 前一天起不管答什麼都會裂，要另外算
  await test('從頭玩到最後：每一場照順序都演到，最後有收尾的字卡、不會自己往下', () => {
    cost = until(one, () => { if (!LATE.includes(one.a.sy.sc)) held = one.st.mem.cracks; return ended(one.a); }, 1600, '走到最後'); assert(one.a.scenes.join() === DEF.scenes.join(), one.a.scenes.join()); assert(one.a.sy.nd[0] === 'done' && one.a.sy.nd[1] && one.a.sy.nd[3] !== 1, J(one.a.sy.nd));
    wait(one, 20); assert(ended(one.a) && !fails(one), '收尾之後'); return Math.round(cost) + ' 秒（遊戲時間，中間都不停）';
  });
  await testIf(srcFile, '原文裡的對白全部演到了，說話的人和順序也一樣', () => {
    const said = one.a.lines.map(l => l[4]), order = ['door0', 'door1', 'step0', 'ugly0', 'ugly1', 'bowl0', 'bowl1', 'cut0', 'cut1', 'cut2', 'cut3', 'late0', 'late1', 'late2', 'sent0', 'sent1', 'hush0', 'hush1', 'still0', 'still1', 'still2']; let at = -1;
    for (const k of order) { const i = said.indexOf(TX[k].text, at + 1); assert(i > at, k + ' 沒有照順序說'); assert(one.a.lines[i][1] === DEF.cast[TX[k].who].name, k + ' 說話的人'); at = i; } return order.length + ' 句';
  });
  await test('晚上聽到的都記成一條一條、不重複；聽過的題目照著答都對，不會被扣', () => {
    const l = known(one.a.sy); assert(new Set(l).size === l.length && l.length >= 9, l.join()); const q = one.a.asks, miss = q.filter(x => !x.know).length; assert(q.length >= 8 && q.length - miss >= 6, J(q)); assert(held <= miss, '答對也裂了：' + J([held, miss]));
    const more = q.slice(); for (let i = 0; i < 6; i++) { const g = play(1, 'clinic'); until(g, () => g.a.sy.sc === 'book', 900, '兩天'); more.push(...g.a.asks); }      // 只看一場的話，剛好都沒排在第一個的機率有 4%
    assert(more.length > 40 && new Set(more.map(x => x.first === x.right)).size === 2, '選項的順序沒有打散（正確的都在同一個位置）'); return l.length + ' 件、' + q.length + ' 題';
  });
  await test('文件的那幾頁：每一頁都是到了那一天才出現，早的時候翻不到晚的', () => {
    const c = k => PLAY.doc ? PLAY.doc(k) : DEF.doc(k), t = k => c(k)[3].map(p => p[1]);
    const a = t('chart'), b = t('chart:1'), d = t('chart:2'), z = t('chart:3'), y = t('chart:4'); assert(y.length === z.length + 0 && !z.includes(TX.over) && y.includes(TX.over), y.length + '');
    assert(a.length + 1 === b.length && b.length + 1 === d.length && d.length + 1 === z.length, [a.length, b.length, d.length, z.length].join()); assert(!d.includes(TX.gone) && z.indexOf(TX.gone) === z.indexOf(TX.chart) - 1 && d.every(x => z.includes(x)), z[z.length - 1]); assert(!one.a.sy.dl.some(x => x[0] === 'chart:3') && one.a.sy.dl.some(x => x[0] === 'chart:4'), J(one.a.sy.dl)); assert(a.every(x => b.includes(x)) && b.every(x => d.includes(x)), '前面的頁不見了');
    const add = b.find(x => !a.includes(x)), add2 = d.find(x => !b.includes(x)); assert(add === TX.chart, add);
    const g = play(1, 'clinic'); until(g, () => g.a.sy.sc === 'rounds' && !!g.a.sy.dl, 500, '隔天'); assert(!J(g.a.sy.dl).includes('chart:'), '太早寫'); until(g, () => g.a.sy.sc === 'book', 500, '再下一場'); assert(J(g.a.sy.dl).includes('chart:1') && !J(g.a.sy.dl).includes('chart:2'), J(g.a.sy.dl));
    assert(add2 && add2 !== add, ''); return '4 → 5 → 6 → 7 頁，最後補上一頁的字';
  });
  await test('全部答錯：對方說完會補記那一件；錯太多就回到當天早上，記下來的留著；重來有上限，照樣走得到最後', () => {
    const g = play(1, 'clinic', { wrong: true }); let back = 0, max = 0, prev = null, kept = true, had = [];
    until(g, () => ended(g.a), 2400, '全部答錯也走得完', () => { const s = g.a.sy, k = s.bg && /撐不住/.test(s.bg[2] || ''); if (k && !prev) { back++; } prev = k; if (s.sk && !LATE.includes(s.sc)) max = Math.max(max, s.sk[0]); if (s.dl) { const n = known(s); if (had.some(x => !n.includes(x)) && n.length) kept = false; if (n.length) had = n; } });
    assert(back >= 1 && back <= 4, '回到早上 ' + back + ' 次'); assert(max <= 4, '最多裂 ' + max); assert(kept, '記下來的不見了'); return '回到早上 ' + back + ' 次';
  });
  await test('晚上哪裡都不去聽也過得去：天自己會亮，隔天的題目答不出來也不會卡住', () => {
    const g = play(1, 'eaves', { deaf: true }); until(g, () => g.a.sy.sc === 'clinic', 260, '天亮'); until(g, () => g.a.sy.sc === 'copy', 900, '過完一天'); assert(g.a.asks.length && g.a.asks.some(q => !q.know), J(g.a.asks)); return '';
  });
  await test('蠟燭燒完就天亮：站著不動也會到隔天；晚上有時間限制，做不完全部的事', () => {
    const g = play(1, 'eaves'); until(g, () => !!g.a.sy.cd, 60, '蠟燭'); const c = g.a.sy.cd; g.a.idle = true; const t = until(g, () => g.a.sy.sc === 'clinic', 200, '天亮'); assert(Math.abs(t - c[1]) < 12, '等了 ' + t + '，蠟燭 ' + J(c)); return Math.round(t) + ' 秒';
  });
  await test('前一晚練過的話，隔天第一次答錯不算，第二次才算', () => {
    const g = play(1, 'clinic', { wrong: true }); g.st.mem.face = true; let first = null, n = 0; until(g, () => { const q = g.a.asks.length; if (q > n) n = q; if (n === 2 && first === null) first = g.st.mem.cracks; return n === 3; }, 400, '三題'); assert(first === 0 && g.st.mem.cracks === 1, J([first, g.st.mem.cracks])); return '';
  });
  await test('步驟選錯：提醒之後可以再選，也可以隨時再看一次書；全部做完才往下', () => {
    const g = play(1, 'book', { wrong: true }); until(g, () => g.a.sy.sc === 'door', 400, '六步'); const cut = g.a.saw.cu.filter(c => c[0] === X.CUT); assert([0, 1, 2, 3, 4, 5].every(i => cut.some(c => c[1] === i && c[2] === 2)), J(cut)); assert(cut.some(c => c[2] === 1), '選錯的樣子'); assert(g.a.saw.cu.some(c => c[0] === X.BOOK && c[1].length === 6), '書'); return '';
  });
  await test('從大廳接著玩：每一場都能直接開始，演到最後', () => { for (const at of DEF.scenes) { const g = play(1, at); finale(g); assert(!fails(g) && g.a.scenes[0] === at, at); } return DEF.scenes.length + ' 場'; });
  await test('最後兩場：站著不動、選錯都不會卡住；選錯的那個下一次就不在選項裡，之後照樣走到最後', () => {
    const g = play(1, 'fever', { wrong: true }), seen = []; let last = 0; until(g, () => ended(g.a), 900, '選錯', () => { const op = g.a.sy.op; if (op && op[0] !== last && op[2].some(q => /口$/.test(q[0]))) { last = op[0]; seen.push(op[2].length); } }); assert(seen.join() === '3,2,1' && !fails(g), seen.join());
    for (const at of ['fever', 'slip']) for (const want of ['我是軍醫', '……']) { const k = play(1, at, { want }); finale(k); assert(!fails(k), at); } return seen.join(' → ') + ' 個選項';
  });
  await test('前一天：三個回答選哪一個都走得下去，每答一次只裂一道、不會回到早上；站著不動的時候不會自己做完', () => {
    const last = ['ward', 'eve']; for (let w = 0; w < 3; w++) { const g = play(1, last[1]); let ups = 0, prev = null, back = 0, n = 0, id = 0, top = 0; until(g, () => g.a.sy.sc === 'roll', 900, '第 ' + w + ' 種', () => { const s = g.a.sy, l = s.op && s.op[2].length === 3 && !/縫/.test(s.op[2][0][0]); if (s.bg && /撐不住/.test(s.bg[2] || '')) back++; if (l) { g.a.want = w; g.a.o.want = s.op[2][w][0]; if (s.op[0] !== id) { id = s.op[0]; n++; } } else g.a.o.want = null; const c = g.st.mem.cracks; if (prev !== null && c > prev) ups += c - prev; prev = c; if (g.a.sy.sc === 'eve') top = Math.max(top, c); }); assert(n === 3 && !back && !fails(g) && top >= 4, J([n, back, top, ups])); }
    const k = play(1, last[0]); wait(k, 30); const sc = k.a.sy.sc; k.a.idle = true; wait(k, 200); assert(k.a.sy.sc === sc && !fails(k), k.a.sy.sc); k.a.idle = false; finale(k); assert(!fails(k), ''); return '';
  });
  await test('當天的那三場：每一句照規定的字、照規定的順序，說的時候每個人都站在規定的位置', () => {
    const W = require('../server/story-winter-text.js'), A = { morning0: 'roll', morning1: 'roll', supper0: 'broth', supper1: 'broth', supper2: 'broth', supper3: 'broth', night0: 'deep', night1: 'deep' }, keys = Object.keys(A), old = SCRIPTS.winter; let far = 0, n = 0;
    const walk = (g, D, scenes) => { const out = {}; for (const sc of scenes) { const h = g(sc); until(h, () => { const l = h.a.sy.ln; if (l) { const k = keys.find(q => W[q].text === l[4]); if (k && !out[k]) { out[k] = {}; for (const w of Object.keys(D.cast)) { const b = h.st.body(w); if (b && b.alive && h.st.visible(h.a.p, b)) out[k][w] = [b.x / T, b.y / T]; } } } return ended(h.a) || h.a.sy.sc !== sc && keys.filter(q => scenes === 0 || out[q]).length && h.a.scenes.length > 1 && !scenes.includes(h.a.sy.sc); }, 1200, sc); if (keys.every(q => out[q])) break; } return out; };
    const a = walk(sc => P.start(1, sc), old, ['morning', 'supper', 'night']), b = walk(sc => play(1, sc), DEF, ['roll', 'broth', 'deep']);
    assert(Object.keys(a).join() === keys.join() && Object.keys(b).join() === keys.join(), Object.keys(a).join() + ' ／ ' + Object.keys(b).join());
    for (const k of keys) if (k.indexOf('night')) assert(Object.keys(a[k]).filter(w => old.cast[w]).sort().join() === Object.keys(b[k]).sort().join(), k + ' 在場的人：' + Object.keys(a[k]) + ' ／ ' + Object.keys(b[k]));
    for (const k of keys) for (const w of (k.indexOf('night') ? Object.keys(b[k]) : ['medic', 'shield'])) { if (!a[k][w]) { assert(0, k + ' 不該有 ' + w); } const d = Math.hypot(a[k][w][0] - b[k][w][0], a[k][w][1] - b[k][w][1]); n++; if (k !== 'night1') { far = Math.max(far, d); assert(d < 0.3, k + ' ' + w + ' 差 ' + d.toFixed(2) + ' 格'); } }
    const src = fs.readFileSync(path.join(ROOT, 'server', 'story-winter.js'), 'utf8'); assert(PLAY.DOOR.length === 3 && src.includes(PLAY.DOOR.map(t => "'" + t + "'").join(', ')), '門口的話'); return keys.length + ' 句、' + n + ' 個位置，最多差 ' + far.toFixed(2) + ' 格';
  });
  await test('最後一場：站的位置、睡在哪裡、說的那一句都和規定的一樣', () => {
    const W = require('../server/story-winter-text.js'), old = P.start(2, 'wake'), g = play(2, 'hush'), pos = (h, k) => { const b = h.st.body(k); return b ? [b.x / T, b.y / T] : null; }; let a = null, b = null, far = 0, n = 0;
    until(old, () => old.st.mem.act === 'sleep' && !!old.st.body('foe'), 60, '睡著'); const beds = {}; for (const q of PLAY.ABED) beds[q[0]] = pos(old, q[0]);
    until(old, () => old.a.ev.some(e => e[2] === 'glyph'), 60, '開口'); a = { me: pos(old, 'foe'), sh: pos(old, 'shield') }; const gl = old.a.ev.find(e => e[2] === 'glyph')[4];
    until(g, () => g.st.world.scene === 'hush' && !!g.st.body('g8'), 30, '開始'); for (const q of PLAY.ABED) { const c = pos(g, q[0]); if (g.st.mem.act !== 'sleep') break; const d = Math.hypot(c[0] - beds[q[0]][0], c[1] - beds[q[0]][1]); far = Math.max(far, d); assert(d < 0.05, q[0] + ' 差 ' + d.toFixed(2)); n++; }
    until(g, () => !!g.a.sy.ln && g.a.sy.ln[4] === TX.still0.text, 200, '開口'); b = { me: pos(g, 'medic'), sh: pos(g, 'shield') }; for (const k of ['me', 'sh']) { const d = Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1]); far = Math.max(far, d); assert(d < 0.1, k + ' ' + J([a[k], b[k]])); n++; }
    assert(W.firstWords === TX.still1.text && J(gl) === J(TX.still1.text.split('。').filter(Boolean).map(t => t.length)), J(gl)); assert(n === PLAY.ABED.length + 2, '比了 ' + n); return n + ' 個位置，最多差 ' + far.toFixed(2) + ' 格';
  });
  await test('最後一場：只走得動往後的方向；按攻擊不會真的打出去，手有抬起來；不按、站著不動也走得到最後', () => {
    for (const o of [{}, { still: true }, { push: true }]) {
      const g = play(1, 'hush', o); let min = Infinity, bk = 0, sw = 0, hp0 = 0, zero = false; until(g, () => ended(g.a), 300, J(o), () => { const s = g.a.sy, q = g.st.body('shield'); if (s.bk !== undefined && q) { bk++; hp0 = Math.max(hp0, q.maxHp - q.hp); const d = Math.hypot(q.x - g.a.p.x, q.y - g.a.p.y); min = Math.min(min, d); } if (s.pn && s.pn[5] && !g.a.p.alive) zero = g.a.p.hp === 0; });
      const act = g.a.ev.filter(e => e[2] === 'act' && e[4] === DATA.ACT.FALTER).length, pn = g.a.panels.map(q => q.pn); assert(bk > TICK * 4 && !hp0 && zero && !fails(g), J([o, bk, hp0, zero])); assert(o.still ? act === 0 : act >= 1, J([o, act])); assert(min > 22, '撞進去了 ' + min);
      const l = pn[pn.length - 1]; assert(l[0] !== pn[0][0] && l[0] === DEF.cast.medic.name && l[5] && l[4] === pn[0][4], J(l)); assert(g.a.saw.cu.some(c => c[0] === X.HAND) === !o.still, '特寫'); sw += act;
    }
    const k = play(1, 'hush'); until(k, () => k.a.sy.bk !== undefined, 200, '往後退'); k.a.idle = true; finale(k, 200); assert(!fails(k), ''); return '';
  });
  await test('收尾：兩種設定各演各的，玩到一半改了也算；誰先演完都不影響另一位', () => {
    const kinds = v => [...new Set(v.saw.cu.filter(c => c[0] >= X.ROOM).map(c => c[0]))].join(); for (const m of ['full', MILD]) { const g = play(1, 'hush', {}, { ending: [m] }); finale(g, 300); assert(kinds(g.a) === (m === MILD ? [X.LEDGER] : [X.ROOM, X.FADE]).join() && !fails(g), m + ' ' + kinds(g.a)); if (m === MILD) { const l = g.a.saw.cu.filter(c => c[0] === X.LEDGER); assert(l.length >= 5 && l.every((c, i) => c[1] === i && c[3] === (i ? l[i - 1][2] : '')), J(l)); } }
    for (const a of ['full', MILD]) for (const b of ['full', MILD]) { const g = play(2, 'hush', {}, { ending: [a, b] }); finale(g, 300); assert(kinds(g.a) === (a === MILD ? [X.LEDGER] : [X.ROOM, X.FADE]).join() && kinds(g.b) === (b === MILD ? [X.LEDGER] : [X.ROOM]).join() && !fails(g), a + ' ' + b + '：' + kinds(g.a) + ' ／ ' + kinds(g.b)); assert(!g.b.saw.cu.some(c => c[0] === X.ROOM && c[1]), '鏡子'); assert(g.a.sy.nd[1] === g.b.sy.nd[1], ''); }
    const g = play(2, 'hush'); until(g, () => !g.a.p.alive, 200, '倒下'); g.st.onMessage(g.a.p, ['ending', MILD]); wait(g, 4); g.room.removePlayer(g.a.sock.id); g.v.shift(); until(g, () => ended(g.v[0]), 200, '後來的那位自己演完'); assert(g.v[0].sy.nd[0] === 'done' && !fails(g), J(g.v[0].sy.nd)); return '6 種';
  });
  await test('當天晚上：選項裡沒有把碗推過去；拿錯分量會提醒、可以再選；站著不動也會往下', () => {
    const g = play(1, 'broth', { wrong: true }); const seen = new Set(); until(g, () => ended(g.a), 900, '走完', () => { const s = g.a.sy; if (s.op) for (const q of s.op[2]) seen.add(q[0]); if (s.op && s.op[2].some(q => /匙/.test(q[0]))) g.a.o.want = ['整瓶', '一匙', '半匙'].find(t => s.op[2].some(q => q[0] === t)); });
    assert(![...seen].some(t => /推/.test(t)) && seen.has('握著') && seen.has('整瓶') && seen.has('半匙'), [...seen].join()); assert(g.a.lines.some(l => /整瓶|不會醒/.test(l[4])), '沒有提醒');
    const k = play(1, 'broth'); until(k, () => !!k.a.sy.op, 60, '選項'); k.a.idle = true; until(k, () => k.a.lines.some(l => /見底/.test(l[4])), 120, '不選也會往下'); assert(!fails(k), ''); return [...seen].join('、');
  });
  await test('走路的聲音和動作：第一場前後不一樣，之後照場次慢慢變', () => {
    const g = play(1, 'dawn'); until(g, () => !!g.a.sy.qt, 20, '沒有聲音'); assert(J(g.a.sy.qt).includes(String(g.a.p.id)), J(g.a.sy.qt)); const s0 = g.a.sy.sf[1]; until(g, () => !g.a.sy.qt, 400, '有聲音了'); assert(g.a.sy.sc === 'dawn', '那一場裡就該有聲音'); assert(g.a.sy.sf[1] < s0, J(g.a.sy.sf));
    const b = play(1, 'book'); wait(b, 4); assert(!b.a.sy.sf && !b.a.sy.qt, J([b.a.sy.sf, b.a.sy.qt])); return '';
  });

  group('兩個人玩');
  const raw = []; let two = null;
  await test('先來的和後來的各演一個角色；兩個人一起從頭玩到最後，每一段兩邊都有事做', () => {
    two = play(2, DEF.scenes[0]); const e = two.b.sock.emit; two.b.sock.emit = (k, m) => { if (k === 's') raw.push({ t: two.st.clock, sc: two.st.world.scene, m: JSON.parse(J(m)) }); e(k, m); };
    const busy = {}; until(two, () => two.v.every(ended), 2000, '兩個人都到最後', () => { const s = two.b.sy; if (s && s.tk) busy[s.sc] = (busy[s.sc] || 0) + 1; if (s && (s.op || s.as)) busy[s.sc] = (busy[s.sc] || 0) + 1; });
    assert(two.a.sy.ro === 'lead' && two.b.sy.ro === 'mate' && two.a.p.chr.id === 'st_medic' && two.b.p.chr.id === 'st_recruit', J([two.a.p.chr.id, two.b.p.chr.id]));
    for (const k of DEF.scenes) assert(busy[k] > TICK * 4, k + ' 後來的那位沒事做（' + (busy[k] || 0) + '）'); assert(!fails(two), ''); return Math.round(two.st.clock) + ' 秒';
  });
  await test('後來的那一位收到的所有封包：沒有只給先來那一位的東西（面板、記事、特寫、倒數、題目的選項、只有他聽得到的話）', () => {
    const own = PLAY.HABITS, secret = Object.keys(own).reduce((l, k) => l.concat(own[k][0] + '：' + own[k][1]), []), lead = two.a.panels[0].pn[0], bad = [];
    const mateLines = new Set(two.b.lines.map(l => l[4])), only = two.a.lines.map(l => l[4]).filter(t => t.length > 3 && !mateLines.has(t));
    assert(two.a.panels.length && lead !== two.b.panels[0].pn[0] && only.length > 40, '要比的東西太少：' + only.length);
    for (const q of raw) {
      const s = q.m.sy || {}, all = J(q.m); for (const k of ['sk', 'cd']) if (s[k]) bad.push(q.sc + ' ' + k); if (s.cu && s.cu[0] !== X.CUT && !(s.cu[0] === X.ROOM && !s.cu[1]) && s.cu[0] !== X.LEDGER) bad.push(q.sc + ' 特寫 ' + J(s.cu)); if (all.includes('habits:') || all.includes('chart') && !(q.sc === 'deep' && (!s.dc || s.dc[0] === 'chart:4') && !s.dl) || all.includes(lead) || /皮/.test(all)) bad.push(q.sc + ' ' + all.slice(0, 200));
      for (const t of secret) if (all.includes(t)) bad.push(q.sc + ' ' + t); for (const e of q.m.e || []) if (e[0] === 'sy' && e.some(z => z === 'skin' || z === 'rip' || z === 'thread')) bad.push(q.sc + ' 聲音 ' + J(e));
    }
    // 他偷聽宿舍的時候，後來的那一位就在同一間屋裡，本來就看得到那幾個人頭上的字；其他地方說的都不該收到
    const near = [].concat(...PLAY.SPOTS.filter(q => ['hand', 'glove'].includes(q.id)).map(q => q.say.map(l => l[1])));
    const mAll = raw.map(q => J((q.m.sy || {}).ln || '') + J((q.m.e || []).filter(e => e[0] === 'sy' && !(e.some(z => near.includes(z)))))).join('\n'); for (const t of only) if (mAll.includes('"' + t + '"')) bad.push('只給先來那位的話：' + t);
    assert(!bad.length, bad.slice(0, 6).join('；')); return raw.length + ' 個封包、' + only.length + ' 句';
  });
  await test('前一天：後來的那一位離開那間屋子之後，屋裡的人、東西、說的話都不會送給他；他也不知道後來怎麼了', () => {
    const d = 'ward', bad = [], hide = [TX.hush0.text, TX.hush1.text, TX.over]; let n = 0;
    const g = play(2, d), rec = [], em = g.b.sock.emit; g.b.sock.emit = (k, m) => { if (k === 's') rec.push({ sc: g.st.world.scene, off: !!g.st.mem.off, late: !!g.st.mem.apart, m: JSON.parse(J(m)), who: ['sentry', 'commander'].map(q => (g.st.body(q) || {}).id), cook: (g.st.body('cook') || {}).id }); em(k, m); }; until(g, () => g.a.sy.sc === 'roll', 1600, '過完那兩天');
    for (const q of rec) { const all = J(q.m); for (const t of hide) if (all.includes(t)) bad.push(q.sc + '：' + t); if (/歿|柴堆|額頭|蓋好/.test(all)) bad.push(q.sc + ' ' + all.slice(0, 160)); if (q.sc !== d || !q.late || q.m.p === undefined) continue; n++; for (const r of q.m.p || []) if (q.who.includes(r[0])) bad.push(q.sc + ' 還看得到屋裡的人 ' + r[0]); }
    assert(n > TICK * 5, '要比的封包太少：' + n); assert(!bad.length, bad.slice(0, 5).join('；')); return n + ' 個封包';
  });
  await test('一開始各在各的地方：後來的那一位在見到他以前，名單和畫面上都看不到他在做什麼', () => {
    const g = play(2, DEF.scenes[0]); let met = false, n = 0; until(g, () => g.a.sy.sc === DEF.scenes[1], 700, '第一場', () => { if (g.a.sy.sc !== DEF.scenes[0]) return; if (!g.st.mem.apart) met = true; else if (g.b.rows.some(r => r[0] === g.a.p.id) && g.st.clock > 1) n++; }); assert(met && !n, '太早看到（' + n + '）'); return '';
  });
  await test('後來的那一位問的事變成先來的那一位要答的題目；選項只有先來的看得到；沒說完不能再問', () => {
    const q = two.a.asks.filter(x => x.id.indexOf('r:') === 0); assert(q.length >= 2, J(two.a.asks.map(x => x.id))); const opts = [].concat(...q.map(x => PLAY.Q[x.id].opts.map(t => t.replace(/。$/, '')))); for (const o of two.b.offers) for (const t of o.op[2]) assert(!opts.includes(t[0]), '看到了：' + t[0]);
    const topics = q.map(x => PLAY.Q[x.id].topic); assert(topics.every(t => two.b.offers.some(o => o.op[2].some(z => z[0] === t))), '不是他選的'); return topics.length + ' 件';
  });
  await test('後來的那一位自己的每一段都做得完：紙條上的事一件一件劃掉，不是等到時間到才被帶走', () => {
    const out = [];
    for (const at of DEF.scenes.slice(1)) {      // 第一場的開頭在上面已經走過
      const g = play(2, at); let same = 0, max = 0, last = '', stuck = ''; until(g, () => g.a.sy.sc !== at || ended(g.a), 700, at, () => { const s = g.b.sy, k = J([s.tk || 0, s.pr || 0, s.ln || 0, s.lk || 0, s.op || 0, s.wk || 0]); const own = s.tk && !s.lk && !g.st.mem.seeing; if (own && k === last) { if (++same > max) { max = same; stuck = k; } } else same = 0; last = k; });
      assert(max < TICK * 25, at + ' 停了 ' + Math.round(max / TICK) + ' 秒：' + stuck.slice(0, 200)); out.push(at + ' ' + Math.round(max / TICK));
    }
    return '同一件事最久停幾秒：' + out.join('、');
  });
  await test('後來的那一位什麼都不做：先來的照樣走得到最後，不會一直等', () => { const g = play(2, DEF.scenes[0]); g.b.idle = true; finale(g, 2400); assert(!fails(g), ''); return Math.round(g.st.clock) + ' 秒'; });
  await test('後來的那一位中途離開（每一場、好幾個時間點）：由演員接手，先來的走得到最後；先來的離開就結束', () => {
    let n = 0; for (const at of DEF.scenes) for (const sec of [3.5, 14, 33]) { const g = play(2, at); wait(g, sec); g.room.removePlayer(g.b.sock.id); g.v.pop(); wait(g, 0.2); assert(g.st.actors.has('recruit') && !g.st.mate, at); finale(g); assert(!fails(g) && g.a.sy.nd[0] === 'done', at); n++; }
    const g = play(2, 'clinic'); wait(g, 6); g.room.removePlayer(g.a.sock.id); g.v.shift(); wait(g, 0.2); assert(g.b.sy.nd && g.b.sy.nd[0] === 'left', J(g.b.sy.nd)); return n + ' 種';
  });
  await test('斷線：演出停住，接回來整份重送（包括特寫、選項），從同一刻繼續；兩邊都試過', () => {
    for (const [at, who, sec] of [['eaves', 'a', 12], ['clinic', 'a', 12], ['clinic', 'b', 16], ['book', 'a', 9], ['door', 'b', 9], ['fever', 'a', 22], ['fever', 'b', 12], ['slip', 'a', 12], ['slip', 'b', 24], ['ward', 'a', 12], ['ward', 'b', 40], ['eve', 'a', 40], ['eve', 'b', 34], ['roll', 'a', 30], ['roll', 'b', 24], ['broth', 'a', 14], ['broth', 'b', 40], ['deep', 'a', 26], ['deep', 'b', 30], ['hush', 'a', 21], ['hush', 'a', 26], ['hush', 'b', 12]]) {
      const g = play(2, at); wait(g, sec); const v = g[who], old = v.sy, c0 = g.st.clock; g.room.detachPlayer(v.sock.id); wait(g, 3); assert(Math.abs(g.st.clock - c0) < 0.1, at + ' 沒有停住'); v.sy = null; const s = { id: 'again-' + at, emit: v.sock.emit }; v.sock = s;
      assert(g.room.resumePlayer('rk-' + v.name, s) === v.p, at + ' 接不回來'); v.seq = 0; g.room.step(); g.room.broadcast(); for (const k of ['sc', 'sk', 'cu', 'op', 'pn', 'tk', 'dl', 'mk']) assert(J(v.sy[k]) === J(old[k]), at + ' ' + who + ' 的 ' + k + '：' + J(old[k]) + ' → ' + J(v.sy[k])); finale(g); assert(!fails(g), at);
    }
    return '';
  });

  group('畫面');
  await test('特寫：每一種、每一格都算得出來，同一格每次一樣，動作是不同的影格；狀態不同樣子就不同', () => {
    const C = require('../public/js/closeup.js'), px = (cu, f, sk) => { const o = new Uint32Array(C.W * C.H); C.draw(cu, f, sk || [0, 0], o); return Buffer.from(o.buffer).toString('base64'); };
    // 等著的時候只有呼吸的兩格；在做事的（span 第二個數字不是 0）才要求影格夠多
    const all = [[X.HAND, 1], [X.ROOM, 1, 3, 4, 1], [X.ROOM, 0, 1], [X.FADE, 3, 4, 1], [X.LEDGER, 2, '一二', '三四', 1], [X.BOWL, 0, 1], [X.BOWL, 1, 1], [X.BOWL, 2, 1], [X.PAGE, 2, '字', 1], [X.VIGIL, 0, 1], [X.VIGIL, 1, 1], [X.PANE, 1], [X.MIRROR, 5, 0, 4, 1, 1], [X.MIRROR, 6, 0, 4, 1, 1], [X.WRITE, 5, '字字字字字字', 1], [X.HANDS, 1], [X.MIRROR, 0, 0, 1, 0, 1], [X.MIRROR, 1, 0, 1, 0, 1], [X.MIRROR, 2, 0, 1, 0, 1], [X.MIRROR, 2, 7, 1, 0, 1], [X.MIRROR, 3, 0, 1, 0, 1], [X.MIRROR, 4, 0, 4, 0, 1], [X.WRITE, 1, '字', 1], [X.PAGE, 0, '字', 1], [X.PAGE, 1, '字', 1], [X.BOOK, PLAY.STEPS.map(q => q[0]), 1]]; for (let i = 0; i < 6; i++) all.push([X.CUT, i, 0, 1], [X.CUT, i, 1, 1], [X.CUT, i, 2, 1]); all.push([X.CUT, 6, 0, 1], [X.CUT, 6, 1, 1], [X.FEVER, 0, 1], [X.FEVER, 1, 1], [X.FEVER, 2, 1], [X.SLIP, 0, '一二三。四五。', 1], [X.SLIP, 1, '', 1]);
    let n = 0; for (const cu of all) { const q = C.span(cu)[0], seen = new Set(); for (let f = 0; f < q; f += Math.max(1, Math.floor(q / 8))) { const a = px(cu, f, [cu[3] || 0, 0]); seen.add(a); n++; } if (C.span(cu)[1]) assert(seen.size >= 3, J(cu) + ' 只有 ' + seen.size + ' 種影格'); }
    assert(px([X.MIRROR, 0, 0, 1, 0, 1], 3) === px([X.MIRROR, 0, 0, 1, 0, 1], 3), '同一格不一樣'); const l = [0, 1, 2, 3].map(k => px([X.MIRROR, 0, 0, k, 0, 1], 2, [k, 0])); assert(new Set(l).size === 4, '裂痕'); return n + ' 格';
  });
  await test('角色圖：新的動作每個方向都是逐格的，兩種走路不一樣', () => {
    const G = require('../public/js/garrison.js'), look = CH.get('st_medic').look, s = (f, d) => Buffer.from(G.frame(look, f, d, false).data).toString('base64'); let n = 0;      // 走路的四格裡，兩隻腳交會的那兩格本來就是同一格
    for (const k of ['prone', 'listen', 'sew', 'pull', 'falter', 'stiffwalk']) for (let d = 0; d < 8; d++) { const a = G.ANIM[k], seen = new Set(); for (let i = 0; i < a.n; i++) { seen.add(s(a.at + i, d)); n++; } assert(seen.size >= (k === 'stiffwalk' ? 3 : a.n), k + ' 方向 ' + d + ' 只有 ' + seen.size + '／' + a.n + ' 種'); }
    const c2 = CH.get('st_courier').look, s2 = (f, d, it) => Buffer.from(G.frame(c2, f, d, false, it).data).toString('base64');
    for (const [k, min] of [['fever', 3], ['wobble', 2], ['wobblewalk', 3]]) for (let d = 0; d < 8; d++) { const a = G.ANIM[k], seen = new Set(); for (let i = 0; i < a.n; i++) { seen.add(s2(a.at + i, d, 0)); n++; } assert(seen.size >= min, k + ' 方向 ' + d + ' 只有 ' + seen.size + ' 種'); }
    assert(s2(G.ANIM.fever.at, 2, 0) !== s2(G.ANIM.fever.at, 2, DATA.ITEM.WRAP), '手上的東西沒有畫出來');
    const c3 = CH.get('st_cook').look, s3 = (f, d) => Buffer.from(G.frame(c3, f, d, false, DATA.ITEM.CART).data).toString('base64'); for (let d = 0; d < 8; d++) { const a = G.ANIM.pushwalk, seen = new Set(); for (let i = 0; i < a.n; i++) { seen.add(s3(a.at + i, d)); n++; } assert(seen.size >= 3, 'pushwalk 方向 ' + d + ' 只有 ' + seen.size + ' 種'); }
    assert(G.ANIM.cover && s(G.ANIM.cover.at, 2) !== s(G.ANIM.fever.at, 2) && s(G.ANIM.idle.at, 2) !== Buffer.from(G.frame(look, G.ANIM.idle.at, 2, false, DATA.ITEM.BOOTS).data).toString('base64'), '蓋起來的樣子、手上的東西');
    for (const k of ['walk', 'idle']) assert(s(G.ANIM[k].at, 2) !== s(G.ANIM['stiff' + k].at, 2), k);
    return n + ' 格';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
