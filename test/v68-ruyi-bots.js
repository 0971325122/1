'use strict';
/*
 * PIXEL ARENA - 「如意」（V0.68）的電腦與夢魘
 *
 *   執行： npm run test:ruyi2        RB_ONLY=文字 只跑名字符合的幾項
 * 場景用 test/squad.js（照種子擺場面）。
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), MODES = require('../shared/modes.js'), Roles = require('../shared/roles.js');
const { squad, seeded, OX: SX, OY: SY } = require('./squad.js'), { BOOK } = require('../server/playbook.js'), Bots = require('../server/bots.js'), { Room } = require('../server/room.js'), Lineup = require('../server/lineup.js');
const test = (n, f) => (process.env.RB_ONLY && n.indexOf(process.env.RB_ONLY) < 0 ? null : H.test(n, f));
const sec = (s) => Math.round(s * CFG.TICK_RATE), J = JSON.stringify, D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
CH.define({ id: 't_tank68', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const ok = (b) => assert(!b.lastError, b.p.name + '：' + (b.lastError && b.lastError.stack));
// 放了幾次：{ pearl, rend }（只算真的放出來的）
function casts(w, p) { const o = {}; w.on = (v) => { if (v[0] === 'cs' && v[1] === p.id && v[2] === 1) { const k = CH.skillByUid(p.chr, v[5]).kind; o[k] = (o[k] || 0) + 1; } }; return o; }

// 開場的那幾刻讓電腦先站著（不然寶珠在開始數之前就放掉了）
const go = (w) => { w.calm = true; w.start(); w.calm = false; return w; };

(async () => {
  console.log('PIXEL ARENA 「如意」的電腦與夢魘測試');
  group('自己用');
  for (const lv of ['easy', 'normal', 'hard', 'nightmare']) await test(`${lv}：站在隊友後面，遇到敵人就放如意寶珠；沒有活著的隊友也不出錯`, () => {
    const w = squad(6801, { plain: true }), r = w.bot('如', 'ruyi', SX - 40, SY - 20, 0, lv), m = w.man('友', 't_tank68', SX - 70, SY, 0, () => 0), e = w.man('敵', 't_tank68', SX + 50, SY, 1, () => 0);
    go(w); for (const p of [r.p, m, e]) w.tough(p); const o = casts(w, r.p); let back = 0, n = 0; w.run(sec(8), (i) => { if (i > sec(3)) { n++; if (D(r.p, e) > D(m, e) + 8) back++; } });
    ok(r); assert(o.pearl > 0, '沒有放寶珠 ' + J(o)); assert(back > n * 0.7, `只有 ${back}/${n} 刻在隊友後面`); assert(!o.rend, '一個隊友就用了肝腸寸斷');
    m.respawnAt = Infinity; m.alive = false; w.run(sec(3)); ok(r);
  });
  await test('夢魘：被追就往隊友身邊跑', () => {
    let good = 0; for (let s = 0; s < 6; s++) {
      const w = squad(6810 + s, { plain: true }), r = w.bot('如', 'ruyi', SX - 10, SY, 0), m = w.man('友', 'wendigo', SX - 150, SY + (s % 3) * 20 - 20, 0, () => 0), e = w.man('追', 'skinwalker', SX + 20, SY, 1, (t, q) => { const a = Math.atan2(r.p.y - q.p.y, r.p.x - q.p.x), c = Math.cos(a), d = Math.sin(a); return [(c > 0.4 ? IN.RIGHT : c < -0.4 ? IN.LEFT : 0) | (d > 0.4 ? IN.DOWN : d < -0.4 ? IN.UP : 0) | IN.FIRE, a, 30]; });
      go(w); for (const p of [r.p, m, e]) w.tough(p); w.run(sec(2.6)); ok(r); if (D(r.p, m) < 95) good++; }
    assert(good >= 5, `6 場裡只有 ${good} 場跑到隊友身邊`);
  });
  await test('夢魘：隊友被控制、敵人就在旁邊時用肝腸寸斷；自己一個人、隊友快死光的時候不用', () => {
    const run = (mates, hp, cc) => { const w = squad(6820, { plain: true }), r = w.bot('如', 'ruyi', SX - 90, SY, 0), M = []; for (let i = 0; i < mates; i++) M.push(w.man('友' + i, 't_tank68', SX - 30, SY - 20 + i * 40, 0, () => 0)); const e = w.man('甲', 't_tank68', SX, SY - 16, 1, () => 0), f = w.man('乙', 't_tank68', SX, SY + 16, 1, () => 0);
      go(w); for (const p of [e, f, r.p]) w.tough(p); for (const p of M) w.tough(p, hp); const o = casts(w, r.p); w.run(sec(1)); const before = o.rend || 0; for (let i = 0; i < 6; i++) { if (cc) for (const p of M) w.room.debug(p, { cmd: 'mute', t: 3, by: e.id }); w.run(sec(0.5)); } ok(r); return [before, o.rend || 0]; };
    const a = run(3, 1, true), b = run(1, 1, true), c = run(3, 0.2, true), d = run(3, 1, false);
    assert(a[1] > 0, '三個隊友都被控制卻沒有用'); assert(!b[1], '只剩一個隊友還用'); assert(!c[1], '隊友快死光還用'); assert(!d[1], '什麼事都沒有就用了');
  });

  group('對手與隊友');
  await test('夢魘：如意和別人站得一樣近就先打如意；不對他放純控制的招', () => {
    let hit = 0, all = 0; for (let s = 0; s < 6; s++) { const w = squad(6830 + s, { plain: true }), b = w.bot('槍', 'vampire', SX - 120, SY, 1), r = w.man('如', 'ruyi', SX + 20, SY + (s & 1 ? 46 : -46), 0, () => 0), m = w.man('友', 'wendigo', SX + 20, SY - (s & 1 ? 46 : -46), 0, () => 0); go(w); for (const p of [b.p, r, m]) w.tough(p); w.run(sec(4)); ok(b); for (const h of w.hits) if (h[3] === b.p.id) { all++; if (h[2] === r.id) hit++; } }
    assert(all > 10 && hit > all * 0.65, `打中 ${all} 下，打在如意身上 ${hit} 下`);
    const use = (me, who) => { const w = squad(6840, { plain: true }), b = w.bot('控', me, SX - 70, SY, 1), r = w.man('靶', who, SX, SY, 0, () => [IN.FIRE, Math.PI, 60]); go(w); w.tough(b.p); w.tough(r); const o = casts(w, b.p); w.run(sec(20)); ok(b); o.no = b.stats.ruNoCc || 0; return o; };
    const ids = ['lich', 'succubus', 'phantom', 'banshee', 'miko', 'happyrose', 'yulefiend'], out = {}; for (const id of ids) out[id] = [use(id, 'ruyi'), use(id, 'lich')];
    if (process.env.RB_ONLY) for (const id of ids) console.log(id, J(out[id]));
const cc = ['dread', 'vortex', 'kiss', 'pop', 'climax'], sum = (i) => ids.reduce((n, id) => n + cc.reduce((m, k) => m + (out[id][i][k] || 0), 0), 0); assert(sum(0) === 0 && sum(1) > 3 && ids.every((id) => !out[id][1].no), `對如意放了 ${sum(0)} 次控制招、對別人 ${sum(1)} 次`);
  });
  await test('夢魘：對手有高山流水就拉開拖時間；自己有就壓上去', () => {
    const far = (on) => { let d = 0, n = 0; for (let s = 0; s < 4; s++) { const w = squad(6850 + s, { plain: true }), b = w.bot('爪', 'skinwalker', SX - 30, SY, 1), e = w.man('敵', 't_tank68', SX, SY, 0, () => 0); go(w); w.tough(b.p); w.tough(e); if (on) w.room.debug(e, { cmd: 'ruyi', serene: 20 }); w.run(sec(4), (i) => { if (i > sec(1)) { n++; d += D(b.p, e); } }); ok(b); } return d / n; };
    const a = far(false), b = far(true); assert(b > a + 25, `沒有的時候離 ${a.toFixed(0)}、有的時候離 ${b.toFixed(0)}`);
    const w = squad(6860, { plain: true }), b2 = w.bot('爪', 'vampire', SX - 90, SY, 1), e = w.man('敵', 't_tank68', SX, SY, 0, () => 0); go(w); w.tough(b2.p); w.tough(e); w.room.debug(b2.p, { cmd: 'ruyi', serene: 20 }); w.run(sec(6)); ok(b2); assert(b2.stats.ruBold > 0 || b2.stats.press > 0 || D(b2.p, e) < 120, '拿到高山流水沒有趁機進攻');
  });
  await test('同一隊最多一個電腦選他；沒有隊友的模式、Boss 模式不選', () => {
    assert(Bots.ARCHETYPES.filter((a) => a.c === 'ruyi').length === 1, '配置不只一筆'); let seen = 0;
    for (let s = 0; s < 24; s++) { Math.random = seeded(900 + s); const r = new Room('t', { mode: 'clash', maxPlayers: 16, hooks: {}, critMode: 'off' }); r.sides.level = s & 1 ? 'nightmare' : 'normal'; for (let i = 0; i < 40; i++) r.step(); const n = [0, 0]; for (const p of r.players.values ? r.players.values() : r.players) if (p.chr.id === 'ruyi') { n[p.team]++; seen++; } assert(n[0] <= 1 && n[1] <= 1, '一隊有 ' + n); }
    const R = Bots.ARCHETYPES.findIndex((a) => a.c === 'ruyi'), order = [R].concat(Bots.ARCHETYPES.map((_, i) => i).filter((i) => i !== R)), have = []; for (let i = 0; i < 8; i++) { const k = Lineup.pick(order, have, 8); if (k >= 0) have.push({ c: Bots.ARCHETYPES[k].c }); } assert(have.filter((o) => o.c === 'ruyi').length === 1, J(have));
    for (const m of MODES.order.filter((k) => !MODES.get(k).story)) { const c = CH.get('ruyi'), M = MODES.get(m), solo = !M.teams && !M.coop; const got = new Set(); for (let i = 0; i < 200; i++) got.add(Bots.pickLoadout(seeded(i), i, m).c); if (solo || m === 'boss') assert(!got.has('ruyi'), M.name + ' 選到了'); if (solo) assert(CH.unfit(c, M), M.name); }
  });
  await test('打法資料、定位寫齊', () => {
    for (const id of CH.visible(false).map((c) => c.id).filter((i) => !/^t_/.test(i))) { assert(BOOK.ruyi.vs[id] && BOOK.ruyi.vs[id].note, '他對 ' + id); assert(BOOK[id].vs.ruyi && BOOK[id].vs.ruyi.note, id + ' 對他'); }
    assert(Roles.of(CH.get('ruyi'), 0, 0).main === 'support', '定位');
  });
  await test('三對三整場不出錯（如意在兩邊）', () => {
    const w = squad(6870, { plain: true }); [['ruyi', 0], ['banshee', 0], ['imperial', 0], ['ruyi', 1], ['lich', 1], ['lunarknight', 1]].forEach(([c, t], i) => w.bot('B' + i, c, SX + (t ? 90 : -90), SY + (i % 3) * 30, t));
    go(w); w.run(sec(40)); for (const b of w.bots) ok(b);
  });
  finish();
})();
