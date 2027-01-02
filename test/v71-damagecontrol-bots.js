'use strict';
/*
 * PIXEL ARENA - 「傷害控制」（V0.71）的電腦與夢魘（使用者指定：簡單測試）
 *
 *   執行： npm run test:damagecontrol2        DB_ONLY=文字 只跑名字符合的幾項
 * 場景用 test/squad.js（照種子擺場面）。
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js');
const { squad, OX: SX, OY: SY } = require('./squad.js'), { BOOK } = require('../server/playbook.js');
const test = (n, f) => (process.env.DB_ONLY && n.indexOf(process.env.DB_ONLY) < 0 ? null : H.test(n, f));
const sec = (s) => Math.round(s * CFG.TICK_RATE), J = JSON.stringify, WI = W.weaponConfig.index, DC = CH.get('damagecontrol');
CH.define({ id: 't_tank71', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const ok = (b) => assert(!b.lastError, b.p.name + '：' + (b.lastError && b.lastError.stack));
function count(w, a) { const o = { sw: 0, shot: 0, cs: {} }; w.on = (v) => { if (v[0] === 'sw' && v[1] === a.p.id) o.sw++; if (v[0] === 'shot' && v[1] === a.p.id) o.shot++; if (v[0] === 'cs' && v[1] === a.p.id) { const k = CH.skillByUid(a.p.chr, v[5]), n = k.kind + v[2]; o.cs[n] = (o.cs[n] || 0) + 1; } }; return o; }

(async () => {
  console.log('PIXEL ARENA 「傷害控制」的電腦與夢魘測試');
  group('自己用');
  for (const lv of ['normal', 'hard', 'nightmare']) await test(`${lv}：遠處丟匕首、近了揮斧；會糾正、處決`, () => {
    const w = squad(7101, { plain: true }), a = w.bot('特', 'damagecontrol', SX - 170, SY, 0, lv), e = w.man('敵', 'lich', SX, SY, 1, (t, m) => [IN.FIRE, Math.atan2(a.p.y - m.p.y, a.p.x - m.p.x), 100]);
    w.start(); w.tough(e); const o = count(w, a); w.run(sec(35), () => { a.p.hp = Math.max(a.p.hp, a.p.maxHp * 0.6); }); ok(a); assert(o.shot > 2 && o.sw > 2 && o.cs.rectify1 > 0 && o.cs.purge1 > 0, J(o));
  });
  await test('夢魘：糾正之後接得上處決', () => {
    const w = squad(7102, { plain: true }), a = w.bot('特', 'damagecontrol', SX - 95, SY, 0, 'nightmare'), e = w.man('敵', 't_tank71', SX, SY, 1, () => 0); w.start(); w.tough(e); let z = -1, g = -1; w.on = (v) => { if (v[0] !== 'cs' || v[1] !== a.p.id || v[2] !== 1) return; const k = CH.skillByUid(a.p.chr, v[5]).kind; if (k === 'rectify' && z < 0) z = w.room.time; if (k === 'purge' && g < 0) g = w.room.time; };
    w.run(sec(8), () => g > 0); ok(a); assert(z > 0 && g >= z && g - z < 1.2, '糾正 ' + z + ' 處決 ' + g);
  });
  for (const lv of ['hard', 'nightmare']) await test(`${lv}：隊友殘血就用緊急醫療`, () => {
    const w = squad(7103, { plain: true }), a = w.bot('特', 'damagecontrol', SX - 150, SY, 0, lv), m = w.man('友', 't_tank71', SX - 130, SY + 40, 0, () => 0), e = w.man('敵', 't_tank71', SX + 60, SY, 1, () => 0); w.start(); w.tough(e); m.hp = Math.round(m.maxHp * 0.3); const h = m.hp, o = count(w, a); w.run(sec(6), () => o.cs.medkit1 > 0); ok(a); assert(o.cs.medkit1 > 0 && m.hp >= h + 30, J(o) + ' 生命 ' + (m.hp - h));
  });

  group('對手、隊友');
  await test('夢魘：她的電擊和處決好了就拉開；不拿控制、爆炸去打她', () => {
    const run = (used) => { let far = 0, n = 0; for (let s = 0; s < 6; s++) { const w = squad(7110 + s, { plain: true }), b = w.bot('槍', 'vampire', SX, SY, 1, 'nightmare'), k = w.man('特', 'damagecontrol', SX - 100, SY, 0, () => 0); w.start(); w.tough(k); w.tough(b.p); w.run(sec(3), (i) => { if (used && i === 2) for (const u of [0, 1]) w.room.events.push(['cs', k.id, 1, b.p.id, u, u, k.x, k.y, k.x, k.y, 0]); if (i > 20) { n++; far += Math.hypot(b.p.x - k.x, b.p.y - k.y); } }); ok(b); } return far / n; };
    const a = run(0), b = run(1); assert(a > b + 15 && a > 90, '好了的時候離 ' + a.toFixed(0) + '、交掉了離 ' + b.toFixed(0));
    const u = squad(7120, { plain: true }), c = u.bot('妖', 'lich', SX, SY, 1, 'nightmare'), d = u.man('特', 'damagecontrol', SX - 70, SY, 0, () => 0); u.start(); u.tough(c.p); u.tough(d); const o = count(u, c); u.run(sec(8)); ok(c); assert(!(o.cs.dread1 > 0), '對她放恐懼 ' + J(o));
  });
  await test('夢魘：自己殘血就往她那邊靠', () => {
    const w = squad(7130, { plain: true }), a = w.bot('傷', 'vampire', SX + 30, SY, 0, 'nightmare'), m = w.man('特', 'damagecontrol', SX - 190, SY, 0, () => 0), e = w.man('敵', 't_tank71', SX + 180, SY, 1, () => 0); w.start(); w.tough(e); w.run(sec(0.5)); const d0 = Math.hypot(a.p.x - m.x, a.p.y - m.y); let best = 1e9; w.run(sec(4), () => { a.p.hp = Math.round(a.p.maxHp * 0.3); best = Math.min(best, Math.hypot(a.p.x - m.x, a.p.y - m.y)); }); ok(a); assert(best < d0 - 60, '從 ' + d0.toFixed(0) + ' 到 ' + best.toFixed(0));
  });
  await test('打法資料寫齊了；三對三實戰 20 秒沒有錯誤', () => {
    const real = CH.visible(false).filter((c) => !/^t_/.test(c.id)).map((c) => c.id); for (const id of real) assert(BOOK.damagecontrol.vs[id] && BOOK[id].vs.damagecontrol, '缺 ' + id);
    const w = squad(7140, { plain: true }); [['damagecontrol', 0], ['banshee', 0], ['wendigo', 0], ['damagecontrol', 1], ['lich', 1], ['imperial', 1]].forEach(([c, t], i) => w.bot('B' + i, c, SX + (t ? 90 : -90), SY + (i % 3) * 30, t)); w.start(); w.run(sec(20)); for (const b of w.bots) ok(b);
  });
  finish();
})();
