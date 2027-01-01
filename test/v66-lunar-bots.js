'use strict';
/*
 * PIXEL ARENA - 「月面騎士」（V0.66）的電腦與夢魘（使用者指定：只做簡單測試）
 *
 *   執行： npm run test:lunar2        LB_ONLY=文字 只跑名字符合的幾項
 * 場景用 test/squad.js（照種子擺場面）：電腦月面騎士對打不死的靶子，看他會不會用每一招；被強光致盲的電腦；看到舉槍的對手。
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js');
const { squad, OX: SX, OY: SY } = require('./squad.js'), { BOOK } = require('../server/playbook.js');
const test = (n, f) => (process.env.LB_ONLY && n.indexOf(process.env.LB_ONLY) < 0 ? null : H.test(n, f));
const sec = (s) => Math.round(s * CFG.TICK_RATE), J = JSON.stringify;
CH.define({ id: 't_tank66', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });

// 電腦月面騎士對一個打不死、一直揮拳的靶子，打 secs 秒
function duel(seed, level, far, secs, foe, still) {
  const w = squad(seed, { plain: true }), a = w.bot('騎士', 'lunarknight', SX - far, SY, 0, level);
  const e = w.man('敵', foe || 't_tank66', SX, SY, 1, (t, m) => (still ? [0, 0, 30] : [IN.FIRE, Math.atan2(a.p.y - m.p.y, a.p.x - m.p.x), 30]));
  w.start(); w.tough(e); w.tough(a.p);
  const o = { sw: 0, blk: 0, lan: 0, thrown: 0, cs: {} };
  w.on = (v) => { if (v[0] === 'sw' && v[1] === a.p.id) o.sw++; if (v[0] === 'Klt') o.thrown++; if (v[0] === 'cs' && v[1] === a.p.id) { const k = CH.skillByUid(a.p.chr, v[5]), n = k.kind + v[2]; o.cs[n] = (o.cs[n] || 0) + 1; } };
  w.run(sec(secs), () => { if (a.p.blocking) o.blk++; if (a.p.lan) o.lan++; });
  assert(!a.lastError, '電腦出錯：' + (a.lastError && a.lastError.stack)); return o;
}

(async () => {
  console.log('PIXEL ARENA 「月面騎士」的電腦與夢魘測試');
  group('自己用');
  for (const lv of ['normal', 'hard']) await test(`${lv}：會揮劍、舉盾、放強光、躍進連擊`, () => {
    const o = duel(6601, lv, 40, 30);
    assert(o.sw > 5 && o.blk > 10 && o.cs.decon1 > 0 && o.cs.escalate30 > 0 && o.cs.escalate7 > 0, J(o));
  });
  await test('普通電腦：長槍是按住瞄準、放開擲出，不會一直舉著', () => {
    const o = duel(6601, 'hard', 250, 30); assert(o.cs.transfix3 > 0 && o.thrown > 0 && o.lan >= sec(0.35) && o.lan < sec(12), J(o));
  });
  await test('夢魘：會用每一招；對站著不動的法師擲得出長槍', () => {
    const o = duel(6851, 'nightmare', 250, 30, 'lich', true); assert(o.sw > 5 && o.cs.decon1 > 0 && o.cs.escalate7 > 5 && o.thrown > 0, J(o));
  });

  group('被致盲');
  await test('被強光照到的電腦看不到遠處的人：不朝真實位置打，恢復之後才找得到', () => {
    for (const lv of ['hard', 'nightmare']) {
      const w = squad(6620, { plain: true }), b = w.bot('槍', 'marksman', SX - 150, SY, 0, lv), e = w.man('敵', 't_tank66', SX, SY, 1, () => 0);
      w.start(); w.tough(e); w.tough(b.p); w.run(sec(1));
      w.room.debug(b.p, { cmd: 'flash', t: 6 }); w.run(3); w.put(e, SX - 150, SY + 140); w.run(3);      // 看不到之後人換了地方：他不會知道
      b.p.tape = []; w.run(sec(2.5)); const row = b.p.tape.some((m) => m.p.some((r) => r[0] === e.id));
      const d = Math.hypot(b.p.x - e.x, b.p.y - e.y);
      assert(!row || d < 90, `${lv}：快照裡還有看不到的人（距離 ${Math.round(d)}）`);
      if (lv === 'hard') assert(b.lastX !== e.x || b.lastY !== e.y || d < 90, '知道他換到哪裡了');
      assert(!b.lastError, String(b.lastError && b.lastError.stack));
    }
  });

  group('對手');
  await test('夢魘看到他舉槍：離開他瞄準的那條線', () => {
    let out = 0; const N = 6;
    for (let s = 0; s < N; s++) {
      const w = squad(6700 + s, { plain: true }), b = w.bot('魅', 'phantom', SX, SY, 1, 'nightmare');
      let hold = 0; const k = w.man('騎士', 'lunarknight', SX - 190, SY, 0, () => [hold, 0, 200]);      // 一直瞄著正前方，不追
      w.start(); w.tough(b.p); w.tough(k); hold = IN.SKILL3; let on = 0, n = 0;
      w.run(sec(2.5), (i) => { if (i > sec(0.7) && k.lan) { n++; if (Math.abs(b.p.y - k.y) < 13 && b.p.x > k.x) on++; } });
      assert(n > 0, '騎士沒有舉槍'); if (on / n < 0.5) out++;
    }
    assert(out >= N - 1, `${N} 場裡只有 ${out} 場離開了那條線`);
  });
  await test('打法資料寫齊；快樂玫瑰不對他留 C', () => {
    const ids = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id));
    for (const id of ids) { assert(BOOK.lunarknight.vs[id] && BOOK.lunarknight.vs[id].note, '他對 ' + id); assert(BOOK[id].vs.lunarknight && BOOK[id].vs.lunarknight.note, id + ' 對他'); }
    for (const kind of ['decon', 'escalate', 'transfix']) assert(typeof BOOK.lunarknight.use[kind] === 'function' || BOOK.lunarknight.use[kind] === undefined, kind);
    const w = squad(6800, { plain: true }), r = w.bot('玫', 'happyrose', SX - 60, SY, 0, 'nightmare'), k = w.man('騎士', 'lunarknight', SX, SY, 1, () => 0);
    w.start(); w.tough(k); w.tough(r.p); let pop = 0;
    w.on = (v) => { if (v[0] === 'cs' && v[1] === r.p.id && CH.skillByUid(r.p.chr, v[5]).kind === 'pop') pop++; };
    w.run(sec(12), () => { if (k.bls === null || k.bls.n < 3) w.room.debug(k, { cmd: 'rose', bliss: 3, by: r.p.id, t: 8 }); w.room.debug(k, { cmd: 'lunar', lus: 100 }); });
    assert(pop === 0, '對月長石亮著的人按了 C：' + pop);
  });
  await test('三對三整場不出錯（月面騎士在兩邊）', () => {
    const w = squad(6900, { plain: true }); [['lunarknight', 0], ['lich', 0], ['lunarknight', 1], ['banshee', 1]].forEach(([c, t], i) => w.bot('B' + i, c, SX + (t ? 90 : -90), SY + (i % 2) * 40, t));
    w.start(); w.run(sec(40)); for (const b of w.bots) assert(!b.lastError, b.p.name + '：' + (b.lastError && b.lastError.stack));
  });
  finish();
})();
