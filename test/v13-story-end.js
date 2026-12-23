'use strict';
/*
 * PIXEL ARENA - 劇本模式（V0.13）的測試：最後一場到收尾
 *
 * 直接在這個行程裡開房間，用假玩家（test/story-player.js）去玩；送設定的那一項另外開真的伺服器。前面的部分在 test/v13-story.js、test/v13-story-days.js。
 * 演到某一刻誰該看到什麼，只寫在本機的 docs/private/ 的對照表（不進 git），這個檔案不寫劇情；沒有那份資料的電腦會略過要比對的項目。
 *
 *   執行： npm run test:story3
 */
const fs = require('fs');
const H = require('./harness.js');
const { test, skip, group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const { POSE, CLOSING, VISTA } = require('../shared/story.js');
const { SCRIPTS } = require('../server/story.js');
const TX = require('../server/story-winter-text.js');
const TEXT = require('../tools/story-text.js');
const { start, tick, until, wait } = require('./story-player.js');

const PORT = +(process.env.TEST_PORT || 3977);
const T = CFG.TILE, TICK = CFG.TICK_RATE, J = JSON.stringify;
const wantFile = TEXT.local('劇本-長冬-測試對照表.json'), ALL = wantFile && JSON.parse(fs.readFileSync(wantFile, 'utf8')), W = ALL && ALL.bowl;
const testIf = (name, fn) => (W ? test(name, fn) : skip(name, '這台電腦沒有 docs/private/ 的資料'));
const DEF = SCRIPTS.winter, SETS = CLOSING.list.map(q => q[0]), [FULL, MILD] = SETS;
const say = k => (typeof TX[k] === 'string' ? TX[k] : TX[k].text), same = (a, b) => J(a) === J(b);
const over = g => g.v.every(v => v.sy && v.sy.nd);
const pan = q => (q ? q.slice(0, 4).concat(q[5] ? [q[5]] : []) : null), last = v => pan(v.panels[v.panels.length - 1].pn);      // 面板（不管是第幾版）
const pick = (g, i, v) => g.st.onMessage((v || g.a).p, ['pick', g.a.sy.op ? g.a.sy.op[0] : 0, i]);
const seen = (g, v) => Array.from(g.room.players.values()).filter(q => q.sa && q.alive && g.st.visible(v.p, q)).map(q => q.sa.key).sort();
const turned = (p, x, y) => Math.abs(Math.atan2(Math.sin(p.aim - Math.atan2(y - p.y, x - p.x)), Math.cos(p.aim - Math.atan2(y - p.y, x - p.x))));
// 演到可以選了（先不選）
function ask(seats, ending, at) { const g = start(seats, at || 'bowl', { ending }); g.a.want = null; until(g, () => g.a.sy.op, 300, '可以選'); return g; }
const COMBOS = [];
for (const seats of [1, 2]) for (const end of [0, 1]) for (const a of SETS) for (const b of seats === 2 ? SETS : [null]) COMBOS.push({ seats, end, set: b ? [a, b] : [a], name: seats + ' 人、第 ' + (end + 1) + ' 個、' + [a, b].filter(Boolean).join('／') });

(async () => {
  console.log('PIXEL ARENA 劇本模式測試（最後一場到收尾）');

  // ================================================================== 設定
  group('結尾過場的設定');
  await test('兩種，第一種是預設；每個人各自一份，亂填的當作預設，換場、重新開始都不會變', () => {
    assert(CLOSING.list.length === 2 && CLOSING.list.every(q => q.length === 2 && q[0] && q[1]) && CLOSING.note, J(CLOSING));
    assert(J(CLOSING.tips) === J({ [MILD]: '在特殊橋段時請依據引導進行選擇' }), '選了溫和才多的那一句：' + J(CLOSING.tips));
    const g = start(2, 'patrol', { ending: [FULL, MILD] }), is = () => [g.a.p.ending, g.b.p.ending].join();
    assert(is() === FULL + ',' + MILD, is());
    for (const bad of ['x', '', null, undefined, 5, {}, ['mild'], '__proto__']) { g.st.onMessage(g.b.p, ['ending', bad]); assert(g.b.p.ending === undefined && g.a.p.ending === FULL, J(bad) + ' → ' + is()); }
    g.st.onMessage(g.b.p, ['ending', MILD]); wait(g, 1); g.st.jump('night'); wait(g, 1); assert(is() === FULL + ',' + MILD, '換場之後：' + is());
    return CLOSING.list.map(q => q[1]).join('／');
  });
  await (TEXT.SRC ? test : (n) => skip(n, '這台電腦沒有 docs/private/ 的資料'))('名稱、選項、說明的字和原文一樣', () => {
    const src = fs.readFileSync(TEXT.SRC, 'utf8'); assert(src.indexOf('「' + CLOSING.name + '：' + CLOSING.list.map(q => q[1]).join('／') + '」') >= 0, '名稱和選項'); assert(src.indexOf('只寫「' + CLOSING.note + '」') >= 0, '說明');
    return '';
  });
  await test('進場的時候就送、玩到一半改了再送一次：真的連線（兩個人各自一份）和單機都收得到', async () => {
    const srv = await H.startServer(PORT, { PA_TEST_HOOKS: '1' });
    try {
      const bot = async (name, ending) => { const b = new H.Bot(name, PORT); await b.connect(); const r = await b.join({ mode: 'story', story: { seats: 2, code: 'e1', at: 'bowl', ending } }); assert(r.ok, J(r)); return b; };
      const a = await bot('甲', MILD), b = await bot('乙', FULL), set = async x => (await x.dbg({ cmd: 'story' })).ending;
      assert(a.room === b.room && await set(a) === MILD && await set(b) === FULL, '進場：' + [await set(a), await set(b)]);
      b.socket.emit('y', ['ending', MILD]); a.socket.emit('y', ['ending', 'nope']); await H.sleep(150); assert(await set(b) === MILD && !(await set(a)), '改了之後：' + [await set(a), await set(b)]);
      a.leave(); b.leave(); await H.sleep(100); assert(!/出錯|Error/.test(srv.stderr()), srv.stderr().slice(0, 400));
    } finally { await srv.stop(); }
    const { LocalServer } = require('../server/local.js'), s = new LocalServer({ defer: f => f(), bots: 0 }), c = s.socket(); let res = null;
    c.on('connect', () => c.emit('join', { name: '我', mode: 'story', story: { seats: 1, at: 'bowl', ending: MILD } }, r => { res = r; })); c.connect(); for (let i = 0; i < 10; i++) s.step();
    const p = s.room && Array.from(s.room.players.values()).find(q => q.sy); assert(res && res.ok && p && p.ending === MILD, '單機：' + (p && p.ending));
    c.emit('y', ['ending', FULL]); assert(p.ending === FULL && !s.errors, '單機改了之後'); return '';
  });

  // ================================================================== 桌邊
  group('最後一場的開頭');
  await testIf('從選單直接開始：面板、升到第幾級、姿勢、身邊有誰，照對照表；後來的那位只看得到自己那一邊', () => {
    const out = [];
    for (const set of SETS) for (const seats of [1, 2]) {
      const g = ask(seats, [set, FULL]), v = g.a; assert(same(pan(v.sy.pn), W.start) && v.p.dk === W.start[3] && v.p.hl === W.level && v.p.hp === v.p.maxHp, set + ' 面板：' + J(v.sy.pn));
      assert(v.p.chr.id === ALL.turnedInto && v.p.sy.pose === W.pose && v.sy.mk.some(m => m[0] === W.soup), set + ' 姿勢'); assert(!g.st.map.door(W.shut).open, '門開著');
      const k = seen(g, v), all = W.near[set]; assert(set === FULL ? k.length >= 5 && k.every(q => all.indexOf(q) >= 0) : same(k, all.slice().sort()), set + ' 身邊：' + k); out.push(k.length);
      if (seats < 2) continue;
      const M = g.b; assert(!seen(g, M).length && M.sy.lt !== v.sy.lt && M.sy.nt && !v.sy.nt && !M.sy.op, '後來的那位：' + J([seen(g, M), M.sy.lt, M.sy.nt]));
      assert(same(pan(M.sy.pn), W.mate) && !M.p.alive && M.p.hp === 0, '後來的那位的面板：' + J([M.sy.pn, M.p.hp]));
      assert(!M.ev.some(e => e[2] === 'sfx' || e[2] === 'bub'), '後來的那位聽到了：' + J(M.ev[0]));
    }
    return out.join('、') + ' 個';
  });
  await testIf('從前一場接著演：人和數字都接得上，地上的東西還在', () => {
    const t = [];
    for (const set of SETS) { const g = ask(1, [set], 'gate'); assert(same(pan(g.a.sy.pn), W.start) && g.a.sy.sc === 'bowl' && g.a.p.hl === W.level, J(g.a.sy.pn)); const n = seen(g, g.a).length; assert(set === FULL ? n >= 4 : n === W.near.mild.length, set + '：' + n); assert(set === FULL ? g.a.sy.bd.length >= 6 : !g.a.sy.bd, set + ' 地上：' + J(g.a.sy.bd)); t.push(n); }
    return t.join('、') + ' 個';
  });

  // ================================================================== 選一個
  group('選一個');
  await test('平常的樣子：兩個都能直接選，沒有人催、沒有時限；按 F、走路、攻擊都不會選到；亂送的、另一位送的都不算', () => {
    const g = ask(2, [FULL, FULL]), v = g.a, op = v.sy.op, n = v.lines.length, e = v.ev.length;
    assert(!op[1] && same(op[2], [[TX.choice0, 0], [TX.choice1, 0]]), J(op)); v.idle = true;
    const pn = J(last(v)), still = () => same(v.sy.op, op) && !v.shows.length && J(last(v)) === pn;
    for (let i = 0; i < 40 * TICK; i++) { tick(g); if (i % 7 === 0) { g.room.onUse(v.p); v.input(IN.RIGHT | IN.FIRE | IN.ALT | IN.SKILL, 0); } }
    assert(still(), '自己選了：' + J(v.sy.op)); assert(v.lines.length === n && v.ev.length === e, '有人說話、有聲音：' + J([v.lines.slice(n), v.ev.slice(e)].map(q => q.slice(0, 2))));
    for (const m of [['pick'], ['pick', op[0]], ['pick', op[0], 2], ['pick', op[0], -1], ['pick', op[0], '1'], ['pick', op[0], 0.5], ['pick', op[0] + 1, 1], ['pick', op[0] - 1, 0], ['pick', null, 0], ['pick', op[0], {}], ['pick', op[0], 'length']]) g.st.onMessage(v.p, m);
    pick(g, 1, g.b); wait(g, 2); assert(still(), '亂送的算數了');
    pick(g, 1); pick(g, 0); wait(g, 0.2); assert(!v.sy.op, '選了之後還在'); until(g, () => over(g), 200, '演完'); assert(v.kills.length > 0, '第二次的算數了');
    return '';
  });
  await testIf('另一種：第二個先是灰的，四句照順序；點一次灰的就提前換下一句，不點也會自己說完；都說完才能選，選了再問一次', () => {
    const lines = W.urge.map(say), who = W.urge.map(k => DEF.cast[TX[k].who].name), run = (what, hasty) => {
      const g = ask(1, [MILD]), v = g.a, t0 = g.st.clock, n0 = v.lines.length; let bright = 0; assert(same(v.sy.op[2], [[TX.choice0, 0], [TX.choice1, 1]]), J(v.sy.op));
      v.want = 1; v.hasty = hasty; until(g, () => v.sy.op && v.sy.op[1], 60, what, () => { if (v.sy.op && !v.sy.op[2][1][1] && !bright) bright = g.st.clock; });
      const said = v.lines.slice(n0); assert(same(said.map(l => l[4]), lines) && same(said.map(l => l[1]), who), J(said)); assert(!v.kills.length && same(last(v), W.start), '已經選了');
      assert(v.sy.op[1] === TX.sure && same(v.sy.op[2], [[TX.choice0, 0], [TX.choice1, 0]]), J(v.sy.op)); assert(v.picks.filter(q => q.grey).length === (hasty ? 4 : 0) || hasty, J(v.picks));
      until(g, () => v.kills.length, 30, '確定之後'); return bright - t0;
    };
    const slow = run('不點', false), fast = run('一直點', true); assert(fast < slow * 0.6, '點了沒有比較快：' + [slow, fast]);
    // 一次只換一句
    const g = ask(1, [MILD]), v = g.a, n = v.lines.length; until(g, () => v.lines.length === n + 1, 10, '第一句'); wait(g, 0.4); pick(g, 1); wait(g, 0.3); assert(v.lines.length === n + 2, '點一次之後：' + (v.lines.length - n) + ' 句'); wait(g, 0.8); assert(v.lines.length === n + 2 && v.sy.op[2][1][1] === 1, '多換了一句');
    return '等 ' + slow.toFixed(1) + ' 秒、一直點 ' + fast.toFixed(1) + ' 秒';
  });
  await testIf('都說完之後：完全安靜，每個人手上都空著、看著同一個人，一直等到選為止', () => {
    const g = ask(1, [MILD]), v = g.a; let noise = 0; for (const e of v.ev) if (e[2] === 'sfx') noise++; assert(noise > 0, '一開始應該是熱鬧的');
    until(g, () => v.sy.op && !v.sy.op[2][1][1], 60, '說完'); wait(g, 1); const n = v.ev.length, l = v.lines.length; assert(v.sy.hu === 1, '聲音'); wait(g, 20);
    assert(v.ev.length === n && v.lines.length === l && !v.sy.ln, '還有：' + J(v.ev.slice(n, n + 3))); const who = seen(g, v); assert(who.length === W.near.mild.length, who.join());
    for (const k of who) { const a = g.st.actors.get(k); assert(!a.item && turned(a.p, v.p.x, v.p.y) < 0.12 && !a.path, k + '：' + [a.item, turned(a.p, v.p.x, v.p.y)]); }
    return who.length + ' 個';
  });
  await testIf('第一個隨時都能選：還沒有人說話、說到一半、都說完之後、再問一次的時候', () => {
    const out = [], go = (what, f) => { const g = ask(1, [MILD]), v = g.a; f(g, v); assert(v.sy.op, what + '：不能選'); pick(g, 0); wait(g, 0.2); assert(!v.sy.op && !v.kills.length, what); const s = until(g, () => over(g), 120, what); assert(same(last(v), W.end) && !v.kills.length && !v.sy.hu === false, what + J(last(v))); out.push(what + ' ' + s.toFixed(0)); };
    go('還沒有人說話', () => {});
    go('說到一半', (g, v) => { const n = v.lines.length; until(g, () => v.lines.length === n + 2, 20, '第二句'); });
    go('都說完', (g, v) => until(g, () => !v.sy.op[2][1][1], 60, '說完'));
    go('再問一次', (g, v) => { until(g, () => !v.sy.op[2][1][1], 60, '說完'); pick(g, 1); until(g, () => v.sy.op[1], 3, '再問'); wait(g, 3); });
    return out.join('、') + ' 秒';
  });

  // ================================================================== 走到最後
  group('走到最後');
  await testIf('每一種組合都走得到最後（一個人、兩個人 × 兩個選項 × 每個人的設定）：面板、名單、收尾的圖照對照表，兩個選項都一樣算演完', () => {
    const t = [];
    for (const c of COMBOS) {
      const g = start(c.seats, 'bowl', { ending: c.set }); g.a.want = c.end;
      const s = until(g, () => over(g), 120, c.name, () => assert(!g.st.map.door(W.shut).open, c.name + '：' + W.shut)); t.push(s);
      for (const v of g.v) assert(same(v.sy.nd, ['done', '長冬', '']) && !v.sy.pn && !v.sy.kl && !v.sy.vs && !v.sy.op && !v.sy.nt && v.sy.bg[0] === 1 && !v.sy.bg[2], c.name + '：' + J(v.sy));
      const a = g.a, uniq = a.panels.map(q => J(pan(q.pn))).filter((q, i, l) => !i || l[i - 1] !== q); assert(same(uniq, [J(W.start), J(W.end)]), c.name + ' 面板：' + uniq);
      if (c.end) {
        const k = a.kills.map(q => q.kl), f = k[k.length - 1], n = {}; f.forEach(q => { n[q] = (n[q] || 0) + 1; }); assert(k.every((q, i) => q.length === i + 1 && same(q, f.slice(0, i + 1))), c.name + ' 不是一行一行：' + J(k));
        assert(f[0] === W.names.first && f[f.length - 1] === W.names.last && Object.keys(W.names.count).every(q => n[q] === W.names.count[q]) && f.length === +W.end[2].slice(3), c.name + ' 名單：' + f);
      } else assert(!a.kills.length, c.name + ' 名單');
      const w = W.shows[c.end ? 'two' : 'one'], want = i => (c.set[i] === FULL ? w.full : (c.end ? (i ? w.mate : w.lead) : w.mild));
      g.v.forEach((v, i) => assert(same(v.shows.map(q => q.vs).filter(Boolean), want(i)), c.name + ' 第 ' + (i + 1) + ' 位的圖：' + J(v.shows)));
      if (g.b) { assert(g.b.panels.length && g.b.panels.every(q => same(pan(q.pn), W.mate)) && !g.b.kills.length && !g.b.offers.length, c.name + ' 後來的那位：' + J(g.b.panels.map(q => q.pn))); }
      for (const v of g.v) assert(v.p.kills === 0 && !v.other.some(e => e[0] === 'die' || e[0] === 'hit'), c.name + ' 戰績');
    }
    return COMBOS.length + ' 種，' + Math.min(...t).toFixed(0) + '～' + Math.max(...t).toFixed(0) + ' 秒';
  });
  await testIf('數字什麼時候變：只變一次，就在那個動作的時候；沒有任何提示，第二個選項連一點聲音都沒有', () => {
    for (const c of COMBOS.filter(q => q.set[0] === FULL && q.set[1] !== MILD)) {
      const g = start(c.seats, 'bowl', { ending: c.set }), v = g.a; v.want = c.end; let t = 0, pose = null, open = null;
      until(g, () => over(g), 120, c.name, () => { const s = v.sy; if (!t && s.pn && s.pn[3] === W.end[3]) { t = g.st.clock; pose = g.v.map(q => (q.sy.hd || []).filter(h => h[0] === v.p.id).map(h => h[1])[0]); open = g.v.map(q => q.sy.bg[0]); } });
      assert(t && pose.every(q => q === POSE.GULP) && open.every(q => q === 0), c.name + '：' + J([t, pose, open]));
      const near = [].concat(...g.v.map(q => q.ev.filter(e => e.t > t - 1.2 && e.t < t + 1.2))), odd = near.filter(e => c.end || e[2] !== 'sfx' || ['laugh', 'mutter', 'clink'].indexOf(e[3]) < 0); assert(!odd.length, c.name + ' 那一刻：' + J(odd[0]));
      assert(!v.lines.some(l => l.t > t - 1), ''); if (c.end) assert(!v.ev.some(e => e.t > t - 14 && e.t < t + 3), c.name + ' 有聲音');
    }
    return '';
  });
  await testIf('從前一場接著演到最後：名單照這一次真正的順序，最後的面板照對照表', () => {
    const w = ALL.days.scenes.gate, out = [];
    for (const [seats, set] of [[1, [FULL]], [2, [MILD, FULL]]]) {
      const g = start(seats, 'gate', { ending: set }), order = []; g.a.want = 1; g.a.skills = seats > 1;
      until(g, () => over(g), 500, '演完', () => { if (g.st.mem.night && g.st.mem.night.open && g.a.sy.sc === 'gate') for (const k of w.counted) { const q = g.st.body(k); if (order.indexOf(k) < 0 && (!q || !q.alive)) order.push(k); } });
      const f = g.a.kills[g.a.kills.length - 1].kl, want = [W.names.first].concat(ALL.days.scenes.watch.counted.concat(order).map(k => DEF.cast[k].name)); assert(same(f, want), J([f, want])); assert(same(last(g.a), W.end) && order[order.length - 1] === w.lastOne, J(last(g.a))); out.push(order.length);
    }
    return out.join('、') + ' 個';
  });
  await testIf('第一個選項：每個人都在，兩位玩家看到的一樣；先來的那位換回原來的樣子，面板不換；後來的那位站得起來，面板也不換', () => {
    const g = start(2, 'bowl', { ending: [FULL, FULL] }), a = g.a, b = g.b; let n = 0;
    until(g, () => a.sy.bg && a.sy.bg[4] === 1, 60, '走出門', () => {
      if (a.sy.op || a.sy.sg !== 1 || a.sy.bg[0] !== 0) return; n++;
      const p = seen(g, a), q = seen(g, b), r = p.filter(k => /^relief/.test(k)); assert(same(p, q), '兩個人看到的不一樣：' + p + '／' + q);
      assert(r.length === W.relief && W.with.every(k => (k === 'recruit' ? b.p.alive : p.indexOf(k) >= 0)) && p.length === W.with.length - 1 + r.length, p.join()); assert(a.sy.lt === b.sy.lt && !a.sy.bd && !a.sy.hu, a.sy.lt);
      for (const v of g.v) assert(CH.at(v.ro.find(z => z[0] === a.p.id)[6]).id === W.looks, '樣子'); assert(b.sy.hz === 1 && same(pan(b.sy.pn), W.mate), J(b.sy.pn)); assert(pan(a.sy.pn)[0] === W.end[0], J(a.sy.pn));
    });
    assert(n > 10 * TICK, '太短：' + n); wait(g, 2.4); const walked = g.v.map(v => v.p.x / T); assert(walked[0] < 46 && walked[1] < 46, '沒有走出門：' + walked);
    until(g, () => over(g), 60, '演完'); const w = a.blacks.findIndex(q => q.bg[4] === 1); assert(w > 0 && a.blacks[w + 1].bg[0] === 1 && !a.blacks[w + 1].bg[4], '白的之後要變黑：' + J(a.blacks.slice(w).map(q => q.bg)));
    return (n / TICK).toFixed(0) + ' 秒';
  });
  await testIf('第二個選項：沒有別人；先是名單和那一句話，最後一句照原文；自己走到門口，不走也會自己過去；後來的那位跟著看', () => {
    const run = (what, f) => {
      const g = start(2, 'bowl', { ending: [FULL, MILD] }), a = g.a, b = g.b, m = { out: 0, free: 0, follow: 0 }; a.want = 1;
      until(g, () => over(g), 160, what, () => {
        if (!a.picks.length || a.sy.op || g.st.closing) return; if (!a.sy.lk) { m.free++; f(g, a); }
        if (a.sy.sg === 4) { assert(!seen(g, a).length && !seen(g, b).length && !b.p.alive && !a.sy.bd, '還有人：' + seen(g, a)); m.out++; assert(!a.sy.al && a.sy.lt === b.sy.lt, '開放了 ' + a.sy.al); }
        if (b.sy.cm && b.sy.cm.length === 1) { assert(b.sy.cm[0] === a.p.id, J(b.sy.cm)); m.follow++; } if (g.st.map.door(W.gate).open) m.gate = (m.gate || 0) + 1;
      });
      const words = a.lines.filter(l => l[4].indexOf(say(W.words)) >= 0); assert(words.length === 1 && !b.lines.some(l => l[4].indexOf(say(W.words)) >= 0), '那一句話');
      const two = g.v.map(v => v.blacks.filter(q => q.bg[2]).map(q => q.bg)); assert(two.every(q => q.length === 1 && q[0][0] === 1 && q[0][2] === say(W.last) && q[0][4] === 2), J(two)); assert(m.free > 0 && m.follow > TICK && m.gate > 0, J(m)); return what + ' ' + (m.free / TICK).toFixed(0);
    };
    return [run('走過去', () => {}), run('不動', (g, v) => { v.idle = true; }), run('走別的地方', (g, v) => { v.idle = true; v.go(30 * T, 26 * T); })].join('、') + ' 秒';
  });
  await testIf('設定在最後才改：第二種圖只給從頭到尾都是那個設定的人；第一個選項照那時候的設定', () => {
    const go = (from, to, end) => { const g = start(1, 'bowl', { ending: [from] }); g.a.want = end; until(g, () => over(g), 160, from + '→' + to, () => { if (g.a.picks.some(p => !p.grey) && !g.a.sy.op && !g.a.shows.length) g.st.onMessage(g.a.p, ['ending', to]); }); return g.a.shows.map(q => q.vs).filter(Boolean); }, w = W.shows;
    assert(same(go(FULL, MILD, 1), w.two.mate) && same(go(MILD, FULL, 1), w.two.full), '第二個'); assert(same(go(FULL, MILD, 0), w.one.mild) && same(go(MILD, FULL, 0), w.one.full), '第一個'); return '';
  });

  // ================================================================== 有人離開、斷線
  group('有人離開、斷線');
  await testIf('後來的那位什麼時候離開，先來的那位都演得完；先來的那位在收尾之後離開，後來的那位也演得完，之前離開就收到結束', () => {
    let n = 0; const out = [];
    for (const end of [0, 1]) for (const set of [[FULL, FULL], [MILD, MILD]]) for (const at of [0.5, 5, 12, 20, 28, 36, 44, 58]) for (const who of [1, 0]) {
      const g = start(2, 'bowl', { ending: set }), what = ['先來的', '後來的'][who] + ' ' + at + ' 秒 第 ' + (end + 1) + ' 個 ' + set[0]; g.a.want = end; g.a.hasty = true; let gone = false;
      for (let i = 0; i < at * TICK && !over(g); i++) tick(g); if (over(g)) continue;
      const closing = g.st.closing, stay = g.v[1 - who], had = stay.sy.nd; g.room.removePlayer(g.v[who].sock.id); gone = true; g.v.splice(who, 1); const h = { room: g.room, st: g.st, v: g.v, a: stay };
      until(h, () => stay.sy.nd, 160, what); n++; assert(gone && (had || stay.sy.nd[0] === (who || closing ? 'done' : 'left')), what + '：' + J(stay.sy.nd)); if (who) assert(same(last(stay), W.end), what + J(last(stay))); if (!who && closing) out.push(at);
    }
    assert(out.length > 1, '沒有試到收尾的時候離開'); return n + ' 種時間';
  });
  await testIf('斷線：選的時候會停下來等，接回來還能選；收尾的時候不等，接回來從現在接著看', () => {
    const back = (g, v) => { const s = { id: 'sock-new' + v.name, emit: v.sock.emit }; v.sock = s; const p = g.room.resumePlayer('rk-' + v.name, s); assert(p === v.p, '接不回來'); v.seq = 0; g.room.step(); g.room.broadcast(); };
    let g = ask(2, [MILD, FULL]), c = g.st.clock; const n = g.a.fulls; g.room.detachPlayer(g.a.sock.id); wait(g, 3); assert(g.st.clock - c < 0.1 && g.b.sy.ps === 1, '沒有停下來'); back(g, g.a); assert(g.a.fulls === n + 1 && g.a.sy.op && g.a.sy.op[2][1][1] === 1, J(g.a.sy.op));
    g.a.want = 1; until(g, () => over(g), 160, '接著演完'); assert(same(g.a.shows.map(q => q.vs).filter(Boolean), W.shows.two.lead), J(g.a.shows));
    g = start(2, 'bowl', { ending: [FULL, FULL] }); until(g, () => g.b.sy.vs, 120, '收尾'); wait(g, 2); c = g.st.clock; g.room.detachPlayer(g.b.sock.id); wait(g, 2); assert(g.st.clock - c > 1.9 && !g.a.sy.ps, '停下來了'); back(g, g.b); assert(g.b.sy.vs && !g.b.sy.nd, J(g.b.sy)); until(g, () => over(g), 30, '演完');
    g = start(2, 'bowl', { ending: [FULL, FULL] }); until(g, () => g.b.sy.vs, 120, '收尾'); g.room.detachPlayer(g.b.sock.id); until(g, () => g.a.sy.nd, 30, '另一位演完'); back(g, g.b); assert(g.b.sy.nd && g.b.sy.nd[0] === 'done', '接回來的時候已經演完：' + J(g.b.sy.nd));
    return '';
  });

  // ================================================================== 收尾的圖
  group('收尾的圖');
  const V = require('../public/js/vista.js');
  await test('時間表：每一個鏡頭多長、照順序；推近的時候只會越來越近，風聲只會越來越小；伺服器等得夠久', () => {
    const cut = kind => { const out = []; let k = 0, wind = 1; for (let t = 0; t < V.LENGTH[kind] + 1.5; t += 1 / 120) { const o = V.at(kind, t), p = out[out.length - 1]; if (!p || p[0] !== o.shot) { out.push([o.shot, 0]); k = 0; } out[out.length - 1][1] += 1 / 120; if (o.shot !== 'dark') { assert(o.k >= k - 1e-9, kind + ' 往後退了：' + t); k = o.k; } assert(o.wind <= wind + 1e-9 && o.wind >= 0 && o.fade >= 0 && o.fade <= 1, kind + '：' + t); wind = o.wind; } return out; };
    const near = (a, b, d) => Math.abs(a - b) <= d, one = cut(1), two = cut(2);
    assert(same(one.map(q => q[0]), ['road', 'dark']) && near(one[0][1], 8, 0.5), J(one)); assert(same(two.map(q => q[0]), ['road', 'dark', 'empty', 'near', 'dark']) && near(two[0][1], 8, 0.5) && near(two[1][1], 0.45, 0.2) && near(two[2][1], 2, 0.1) && near(two[3][1], 1, 0.1), J(two));
    assert(V.at(1, 6.5).wind === 0 && V.at(1, 1).wind > 0.6, '風聲'); assert(V.at(1, -1).shot === 'dark' && V.at(2, 99).shot === 'dark', '前後都是黑的');
    const used = new Set(); for (const set of SETS) for (const end of [0, 1]) { const g = start(1, 'bowl', { ending: [set] }), at = []; g.a.want = end; until(g, () => over(g), 200, '演完', () => { const k = g.a.sy.vs || 0; if (k !== (at.length ? at[at.length - 1][0] : 0)) at.push([k, g.st.clock]); }); for (let i = 0; i < at.length; i++) if (at[i][0]) { const t = (at[i + 1] ? at[i + 1][1] : g.st.clock) - at[i][1], k = at[i][0]; used.add(k); assert(t > V.LENGTH[k] && t < V.LENGTH[k] + 3, k + ' 等了 ' + t); } }
    assert(used.size === V.LENGTH.length - 1, Array.from(used).join());
    return V.LENGTH.slice(1).join('、') + ' 秒';
  });
  await test('畫得出來；同一個鏡頭裡一格接一格不會忽亮忽暗，整段下來亮暗大變的次數很少、不會連著來', () => {
    const buf = new Uint32Array(V.W * V.H), mean = () => { let s = 0; for (let i = 0; i < buf.length; i += 3) { const c = buf[i]; s += 0.3 * (c & 255) + 0.59 * (c >> 8 & 255) + 0.11 * (c >> 16 & 255); } return s / (buf.length / 3) / 255; };
    while (!V.warm(50)); const jumps = [], used = {}; let was = 0, shot = 'dark', worst = 0, ms = 0, n = 0;
    for (let t = 0; t < V.LENGTH[2] + 0.4; t += 1 / 24) {
      const o = V.at(2, t); if (o.shot === 'dark') buf.fill(0xff000000); else { const t0 = process.hrtime.bigint(); V.draw(2, t, buf); ms += Number(process.hrtime.bigint() - t0) / 1e6; n++; }
      const m = mean(); if (o.shot !== 'dark') { const c = new Set(buf); assert(o.fade < 0.3 || c.size >= 4, o.shot + ' ' + t.toFixed(2) + ' 只有 ' + c.size + ' 種顏色'); used[o.shot] = Math.max(used[o.shot] || 0, m); }
      if (o.shot === shot) worst = Math.max(worst, Math.abs(m - was)); else jumps.push(t); was = m; shot = o.shot;
    }
    assert(worst < 0.03, '同一個鏡頭裡變了 ' + worst); assert(jumps.length === 5 && jumps.every((t, i) => !i || t - jumps[i - 1] > 0.35), J(jumps)); assert(Object.keys(used).length === 3 && Object.keys(used).every(k => used[k] < 0.5), '太亮：' + J(used)); assert(ms / n < 30, '一格 ' + (ms / n).toFixed(1) + ' 毫秒');
    return '一格 ' + (ms / n).toFixed(1) + ' 毫秒、最亮 ' + Math.max(...Object.keys(used).map(k => used[k])).toFixed(2);
  });

  await test('後面幾種圖：鏡頭照順序、每一格都畫得出來、不會太亮也不會一閃一閃；放聲音的時間都在圖的長度裡', () => {
    const buf = new Uint32Array(V.W * V.H), keep = new Uint32Array(V.W * V.H), mean = () => { let s = 0; for (let i = 0; i < buf.length; i += 7) { const c = buf[i]; s += 0.3 * (c & 255) + 0.59 * (c >> 8 & 255) + 0.11 * (c >> 16 & 255); } return s / (buf.length / 7) / 255; };
    const out = [], order = {};
    for (const kind of [VISTA.GLASS, VISTA.GLASS_EVEN, VISTA.COVER, VISTA.COVER_EVEN, VISTA.FEAST]) {
      let was = null, shot = '', ms = 0, n = 0, still = 0; order[kind] = [];
      for (let t = 0; t < V.LENGTH[kind]; t += 1 / 4) {
        const o = V.at(kind, t); assert(o.fade >= 0 && o.fade <= 1 && o.wind >= 0, kind + '：' + t); if (o.shot === 'dark') { was = null; shot = 'dark'; continue; } if (o.shot !== shot) { order[kind].push(o.shot); was = null; }
        const t0 = process.hrtime.bigint(); V.draw(kind, t, buf); ms += Number(process.hrtime.bigint() - t0) / 1e6; n++; const m = mean(); assert(m < 0.62, kind + ' 太亮：' + t + ' ' + m); assert(was === null || Math.abs(m - was) < 0.14, kind + ' 忽亮忽暗：' + t + ' ' + [was, m]);
        if (o.shot === 'photo' && buf.every((c, i) => c === keep[i])) still++; keep.set(buf); was = m; shot = o.shot;
      }
      assert(V.at(kind, -1).shot === 'dark' && V.at(kind, V.LENGTH[kind] + 1).shot === 'dark', kind + ' 前後'); assert(ms / n < 40, kind + ' 一格 ' + (ms / n).toFixed(1) + ' 毫秒'); out.push((ms / n).toFixed(0)); if (kind === VISTA.FEAST) assert(still > 2, '最後要停住：' + still);
    }
    assert(order[VISTA.FEAST].length === 7 && order[VISTA.FEAST][6] === 'photo', J(order)); assert([VISTA.GLASS, VISTA.GLASS_EVEN, VISTA.COVER, VISTA.COVER_EVEN].every(k => same(order[k], ['glass'])), J(order));
    for (const q of V.CUES[VISTA.FEAST]) assert(q[0] >= 0 && q[0] < V.LENGTH[VISTA.FEAST], J(q)); return '一格 ' + out.join('、') + ' 毫秒';
  });

  await test('逐格的像素圖：同一格裡畫面不動、換格才動；沒有半透明的點；裂開的那幾種從頭到尾每一格都不一樣，最後收得乾淨', () => {
    const a = new Uint32Array(V.W * V.H), b = new Uint32Array(V.W * V.H), M = require('../public/js/molt.js'), solid = u => u.every(c => c === 0 || c >>> 24 === 255), out = [];
    for (const kind of [VISTA.GLASS, VISTA.GLASS_EVEN, VISTA.COVER, VISTA.COVER_EVEN, VISTA.FEAST]) {
      const f = V.fps(kind); let same2 = 0, moved = 0, n = 0;
      for (let t = 0.5; t < V.LENGTH[kind] - 1; t += 0.9) {
        const o = V.at(kind, t); if (o.shot === 'dark' || o.fade < 1) continue; const at = t - o.since + (Math.floor(o.since * f) + 0.15) / f, z = V.at(kind, at + 0.7 / f); if (z.shot !== o.shot || V.at(kind, at).shot !== o.shot) continue;
        V.draw(kind, at, a); assert(solid(a), kind + '：有半透明的點'); V.draw(kind, at + 0.7 / f, b); n++; if (a.every((c, i) => c === b[i])) same2++; V.draw(kind, at + 2 / f, b); if (!a.every((c, i) => c === b[i])) moved++;
      }
      assert(same2 === n && n > 5, kind + '：同一格裡會動 ' + same2 + '／' + n); if (kind === VISTA.FEAST) assert(moved > n * 0.6, '人都不動：' + moved + '／' + n); out.push(n);
    }
    const w = 90, h = 44, src = new Uint32Array(w * h).fill(0xff302018), px = new Uint32Array(160 * 170), seen = new Set(); let f = 0;
    while (M.pane(src, w, h, f, px, 160, 170, 16, 10)) { assert(solid(px), '板子 ' + f); seen.add(px.join().length + ':' + px.reduce((q, c, i) => (q * 31 + (c ? i : 0)) >>> 0, 7)); assert(++f < 60, '不會停'); }
    assert(f === M.LAST && seen.size >= f - 1 && px.every(c => !c), '板子 ' + f + ' ' + seen.size);
    const S = 64, one = new Uint32Array(S * S), two = new Uint32Array(S * S); for (let y = 20; y < 44; y++) for (let x = 22; x < 42; x++) { one[y * S + x] = 0xff808080; two[y * S + x + 2] = 0xff203040; }
    const g0 = []; for (let i = 0; i < M.SHELL; i++) { const q = M.shell(one, two, S, i); assert(solid(q), '外層 ' + i); g0.push(q.join()); }
    assert(g0[0] === one.join() && new Set(g0).size >= M.SHELL - 5, '外層 ' + new Set(g0).size); assert(M.reach(0) && M.reach(M.REACH - 1) && !M.reach(M.REACH) && !M.reach(-1), '手');
    return '裂開 ' + f + ' 格、剝落 ' + M.SHELL + ' 格、手 ' + M.REACH + ' 格';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
