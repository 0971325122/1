'use strict';
/*
 * PIXEL ARENA - 「禁軍」（V0.67）的電腦與夢魘（使用者指定：簡單測試）
 *
 *   執行： npm run test:imperial2        IB_ONLY=文字 只跑名字符合的幾項
 * 場景用 test/squad.js（照種子擺場面）。
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js');
const { squad, OX: SX, OY: SY } = require('./squad.js'), { BOOK } = require('../server/playbook.js');
const test = (n, f) => (process.env.IB_ONLY && n.indexOf(process.env.IB_ONLY) < 0 ? null : H.test(n, f));
const sec = (s) => Math.round(s * CFG.TICK_RATE), J = JSON.stringify, { ACT } = W;
CH.define({ id: 't_tank67', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const ok = (b) => assert(!b.lastError, b.p.name + '：' + (b.lastError && b.lastError.stack));
function count(w, a) { const o = { sw: 0, hit: 0, cs: {} }; w.on = (v) => { if (v[0] === 'hit' && v[2] === a.p.id) o.hit++; if (v[0] === 'sw' && v[1] === a.p.id) o.sw++; if (v[0] === 'cs' && v[1] === a.p.id) { const k = CH.skillByUid(a.p.chr, v[5]), n = k.kind + v[2]; o.cs[n] = (o.cs[n] || 0) + 1; } }; return o; }

(async () => {
  console.log('PIXEL ARENA 「禁軍」的電腦與夢魘測試');
  group('自己用');
  for (const lv of ['normal', 'hard']) await test(`${lv}：會揮鐧、蓄力衝鋒、暴怒`, () => {
    const w = squad(6701, { plain: true }), a = w.bot('禁', 'imperial', SX - 150, SY, 0, lv), e = w.man('敵', 'wendigo', SX, SY, 1, (t, m) => [IN.FIRE, Math.atan2(a.p.y - m.p.y, a.p.x - m.p.x), 30]);
    w.start(); w.tough(e); const o = count(w, a); w.run(sec(40), () => { a.p.hp = Math.max(a.p.hp, a.p.maxHp * 0.6); });
    ok(a); assert(o.sw > 5 && o.cs.onrush3 > 0 && o.cs.onrush1 > 0 && o.cs.rage1 > 0, J(o));
  });
  await test('夢魘：會揮鐧、暴怒；兩個人站成一排就蓄力衝過去，掃得到人', () => {
    const w = squad(6705, { plain: true }), a = w.bot('禁', 'imperial', SX - 130, SY, 0, 'nightmare'), e = w.man('甲', 'vampire', SX, SY, 1, () => 0), f = w.man('乙', 'vampire', SX + 40, SY + 6, 1, () => 0);
    w.start(); w.tough(e); w.tough(f); w.tough(a.p); const o = count(w, a); w.run(sec(25)); ok(a); assert(o.sw > 5 && (o.cs.rage1 || o.cs.rage2) > 0 && o.cs.onrush1 > 0 && o.cs.onrush7 > 0, J(o));
  });
  await test('夢魘：對手開槍就舉盾', () => {
    const w = squad(6702, { plain: true }), a = w.bot('禁', 'imperial', SX - 170, SY, 0, 'nightmare'), e = w.man('敵', 'lich', SX, SY, 1, (t, m) => [IN.FIRE, Math.atan2(a.p.y - m.p.y, a.p.x - m.p.x), 200]);
    w.start(); w.tough(e); let blk = 0, pull = 0; w.on = (v) => { if (v[0] === 'Ibk') pull++; }; w.run(sec(4), () => { if (a.p.blocking) blk++; }); ok(a); assert(blk > 20 && pull > 0, '舉盾 ' + blk + ' 刻、擋下 ' + pull);
  });
  await test('夢魘：被沉默就用牢不可破解掉；隊友被圍攻就衝到他面前', () => {
    const w = squad(6703, { plain: true }), a = w.bot('禁', 'imperial', SX - 100, SY, 0, 'nightmare'), e = w.man('敵', 't_tank67', SX, SY, 1, () => 0);
    w.start(); w.tough(e); w.tough(a.p); w.run(sec(0.5)); w.room.debug(a.p, { cmd: 'mute', t: 6, by: e.id }); w.run(sec(1.2)); ok(a); assert(!a.p.mute, '還被沉默著');
    const u = squad(6704, { plain: true }), g = u.bot('禁', 'imperial', SX - 150, SY, 0, 'nightmare'), m = u.man('友', 'lich', SX, SY, 0, () => 0), x = u.man('甲', 't_tank67', SX + 24, SY - 10, 1, () => [IN.FIRE, Math.PI, 30]), y = u.man('乙', 't_tank67', SX + 24, SY + 12, 1, () => [IN.FIRE, Math.PI, 30]);
    u.start(); for (const p of [g.p, m, x, y]) u.tough(p); let to = 0; u.on = (v) => { if (v[0] === 'cs' && v[1] === g.p.id && CH.skillByUid(g.p.chr, v[5]).kind === 'bastion' && v[2] === 1) to = v[6]; }; u.run(sec(6), () => to > 0); ok(g); assert(to === m.id, '衝去擋的是 ' + to);
  });

  for (const lv of ['normal', 'hard']) await test(`${lv}：第二套的三招都會用`, () => {
    const w = squad(6761, { plain: true }), a = w.bot('禁', 'imperial', SX - 150, SY, 0, lv), e = w.man('敵', 't_tank67', SX + 40, SY, 1, () => 0), f = w.man('乙', 't_tank67', SX + 60, SY + 30, 1, () => 0); w.start(); w.tough(e); w.tough(f); const o = count(w, a), at = { x: SX - 150, y: SY };
    w.run(sec(70), () => { a.p.hp = a.p.maxHp; if (a.p.gi !== 1) w.room.debug(a.p, { cmd: 'set', i: 1 }); if (w.room.tick % 180 === 0) { w.room.debug(a.p, { cmd: 'cd0' }); w.room.debug(a.p, { cmd: 'tp', x: at.x, y: at.y }); } }); ok(a); assert(o.cs.javelin1 > 0 && (o.cs.lean1 > 0 || o.cs.dragonroar1 > 0), J(o));
  });
  await test('夢魘：離得遠換第二套擲鐧；貼身把人靠向牆；被圍就龍吼', () => {
    const w = squad(6762, { plain: true }), a = w.bot('禁', 'imperial', SX - 190, SY, 0, 'nightmare'), e = w.man('敵', 't_tank67', SX + 60, SY, 1, () => 0); w.start(); w.tough(e); const o = count(w, a); w.run(sec(6)); ok(a); assert(o.cs.javelin1 > 0 && o.hit > 0, '擲鐧 ' + J(o));
    const u = squad(6763, { plain: true }), b = u.bot('禁', 'imperial', SX - 30, SY, 0, 'nightmare'), g = [0, 1, 2].map((i) => u.man('敵' + i, 't_tank67', SX + 30, SY + (i - 1) * 34, 1, () => [IN.FIRE, Math.PI, 30])); u.start(); for (const p of g) u.tough(p); u.tough(b.p); const q = count(u, b); u.run(sec(12)); ok(b); assert(q.cs.dragonroar1 > 0, '龍吼 ' + J(q));
  });
  await test('夢魘：熱血沸騰還在，殘血照樣打', () => {
    const hit = (used) => { let n = 0; for (let s = 0; s < 8; s++) { const w = squad(6764 + s, { plain: true }), a = w.bot('禁', 'imperial', SX - 60, SY, 0, 'nightmare'), e = w.man('敵', 'wendigo', SX, SY, 1, (t, m) => [IN.FIRE, Math.atan2(a.p.y - m.p.y, a.p.x - m.p.x), 30]); w.start(); w.tough(e); w.room.debug(a.p, { cmd: 'imperial', seethe: used }); w.run(sec(6), () => { a.p.hp = 22; if (!used) a.p.sth = null; if (a.mind.plan.id === 'retreat') n++; }); ok(a); } return n; };
    const y = hit(0), n = hit(1); assert(n > 20 && y < n * 0.3, '撤退：還在 ' + y + ' 刻、用掉 ' + n + ' 刻');
  });

  group('對手');
  await test('夢魘：他鎖血就拉開；站定要吼就走出扇形', () => {
    const w = squad(6770, { plain: true }), b = w.bot('爪', 'skinwalker', SX - 20, SY, 1, 'nightmare'), k = w.man('禁', 'imperial', SX - 60, SY, 0, () => 0); w.start(); w.tough(b.p); let d = 0; w.run(sec(1)); k.hp = 2; w.run(sec(6), () => { if (k.sth && !k.sth.done) d = Math.max(d, Math.hypot(b.p.x - k.x, b.p.y - k.y)); return !!(k.sth && k.sth.done); }); ok(b); assert(k.sth && d > 75, '最遠 ' + d + J(k.sth));
    let out = 0; const N = 8; for (let s = 0; s < N; s++) { const u = squad(6780 + s, { plain: true }), c = u.bot('爪', 'vampire', SX, SY, 1, 'nightmare'); let hold = 0; const g = u.man('禁', 'imperial', SX - 160, SY, 0, () => [hold, 0, 200]); u.start(); u.tough(c.p); u.room.debug(g, { cmd: 'set', i: 1 }); u.run(sec(0.7)); let roar = 0; u.on = (v) => { if (v[0] === 'cs' && v[1] === g.id && v[2] === 5) roar++; }; hold = IN.SKILL3; u.run(3); hold = 0; u.run(sec(0.7)); ok(c); assert(roar === 1, '沒有吼'); if (!c.p.lft) out++; }
    assert(out >= N / 2, N + ' 場裡只有 ' + out + ' 場沒被掀起來');
  });
  await test('夢魘拿槍：他舉盾的時候不射；看到衝鋒的路徑就離開；暴怒時拉開', () => {
    let free = 0, held = 0; for (const up of [0, 1]) { const w = squad(6710, { plain: true }), b = w.bot('槍', 'vampire', SX, SY, 1, 'nightmare'), k = w.man('禁', 'imperial', SX - 150, SY, 0, () => [up ? IN.ALT : 0, 0, 100]); w.start(); w.tough(b.p); w.tough(k); let n = 0; w.on = (v) => { if (v[0] === 'shot' && v[1] === b.p.id) n++; }; w.run(sec(4)); ok(b); if (up) held = n; else free = n; }
    assert(held < free * 0.5, '沒舉盾射 ' + free + ' 發、舉盾射 ' + held + ' 發');
    let out = 0; const N = 6; for (let s = 0; s < N; s++) { const w = squad(6720 + s, { plain: true }), b = w.bot('魅', 'phantom', SX, SY, 1, 'nightmare'); let hold = 0; const k = w.man('禁', 'imperial', SX - 130, SY, 0, () => [hold, 0, 200]); w.start(); w.tough(b.p); w.tough(k); hold = IN.SKILL2; let on = 0, n = 0; w.run(sec(2.4), (i) => { if (i > sec(1.1) && k.jug) { n++; if (Math.abs(b.p.y - k.y) < 40 && b.p.x > k.x && b.p.x < k.x + 250) on++; } }); ok(b); assert(n > 0, '沒有蓄力'); if (on / n < 0.5) out++; }
    assert(out >= N - 1, `${N} 場裡只有 ${out} 場離開了路徑`);
    const w = squad(6730, { plain: true }), b = w.bot('爪', 'skinwalker', SX - 20, SY, 1, 'nightmare'), k = w.man('禁', 'imperial', SX - 60, SY, 0, () => 0); w.start(); w.tough(b.p); w.tough(k); w.room.debug(k, { cmd: 'imperial', rage: 7 }); let d = 0, n = 0; w.run(sec(4), (i) => { if (i > sec(1.5)) { d += Math.hypot(b.p.x - k.x, b.p.y - k.y); n++; } }); ok(b); assert(d / n > 60, '暴怒時平均只離 ' + Math.round(d / n) + ' px');
  });
  await test('打法資料寫齊', () => {
    for (const id of CH.visible(false).map((c) => c.id).filter((i) => !/^t_/.test(i))) { assert(BOOK.imperial.vs[id] && BOOK.imperial.vs[id].note, '他對 ' + id); assert(BOOK[id].vs.imperial && BOOK[id].vs.imperial.note, id + ' 對他'); }
  });
  await test('三對三整場不出錯（禁軍在兩邊）', () => {
    const w = squad(6750, { plain: true }); [['imperial', 0], ['banshee', 0], ['vampire', 0], ['imperial', 1], ['lich', 1], ['marksman', 1]].forEach(([c, t], i) => w.bot('B' + i, c, SX + (t ? 90 : -90), SY + (i % 3) * 30, t));
    w.start(); w.run(sec(40)); for (const b of w.bots) ok(b);
  });
  finish();
})();
