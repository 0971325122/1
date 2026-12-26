'use strict';
/*
 * PIXEL ARENA - V0.10 Boss 模式的測試
 *
 *   合作打一隻 Boss（血宴君王／品牌經理）：倒數 → 降臨 → 三個階段 → 打倒（全隊獲勝）或失敗（復活次數用完而且沒有人站著、時間到）
 *   Boss 的生命和傷害跟著人數、全隊共用復活次數、救被抓住的隊友、小怪、Boss 專屬的抗性、大廳指定或隨機、結算
 *   原本的測試用角色「血宴君王」「品牌經理」不受影響
 *
 * 和 test/v09-zombie.js 同一套做法：直接在這個行程裡開房間（server/room.js），最後幾項才開真的伺服器連線。
 * 數值一律讀設定檔（shared/modes.js 的 boss.boss、shared/characters.js 的 boss_*）。
 *
 *   執行： npm run test:boss
 */
const H = require('./harness.js');
const { test, group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const MODES = require('../shared/modes.js');
const { Room } = require('../server/room.js');
const { LocalServer } = require('../server/local.js');
const WI = W.weaponConfig.index, TICK = CFG.TICK_RATE;
const BMODE = MODES.get('boss'), B = BMODE.boss;
const SV = CH.get('boss_sovereign'), BM = CH.get('boss_brandmgr');

function mkRoom(boss, opts) { return new Room('b', Object.assign({ mode: 'boss', map: 'ruins', boss, testHooks: true, critMode: 'off', maxPlayers: 16 }, opts || {})); }
function join(room, name, c) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.bd) p.lastBd = m.bd; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: { c: c || 'vampire', t: null, e: {} } });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each && each(i)) return i + 1;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const bo = (p, ph) => ev(p, 'bo', (e) => e[1] === ph);
const J = JSON.stringify;
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function safe(room) { for (const p of room.players.values()) if (p.in) p.invulnUntil = Infinity; }
function hit(room, v, a, n, o) { return room.damage(v, a, n, Object.assign({ kind: 'melee', w: WI.claws, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {})); }
// 開打、跳過倒數和降臨，Boss 停住
function fight(boss, n, chars) {
  const room = mkRoom(boss), ps = [];
  for (let i = 0; i < n; i++) ps.push(join(room, '玩家' + i, chars ? chars[i % chars.length] : 'vampire'));
  run(room, 3);
  room.debug(ps[0], { cmd: 'boss', now: true, freeze: true });
  run(room, 3);
  assert(room.boss.state === 3, '應該在戰鬥中：' + room.boss.state);
  return { room, ps, b: room.boss.p, F: room.boss, dbg: (d) => room.debug(ps[0], Object.assign({ cmd: 'boss' }, d || {})) };
}
function place(room, p, x, y) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: 0 }); p.in.aim = 0; p.in.bits = 0; p.invulnUntil = 0; }
// 把 Boss 打到倒下
function finishOff(room, A) {
  const b = room.boss.p;
  for (let i = 0; i < 400 && room.boss.state !== 5; i++) { b.udAt = Infinity; b.ud = null; if (room.boss.state === 3) { b.invulnUntil = 0; b.hp = Math.min(b.hp, 60); hit(room, b, A, 150); } run(room, 1); }
}

(async () => {
  console.log('PIXEL ARENA V0.10 Boss 模式測試');

  // ================================================================== 設定檔
  group('設定檔');
  await test('模式：Boss 模式在清單裡（合作、一個人就能開打、有時限），規則的數字都在 shared/modes.js', () => {
    assert(BMODE && BMODE.name === 'Boss 模式' && MODES.order.includes('boss'), '清單：' + MODES.order);
    assert(BMODE.coop && BMODE.minPlayers === 1 && BMODE.timeLimit > 0 && BMODE.respawn > 0, '規則');
    assert(J(B.list) === J(['boss_sovereign', 'boss_brandmgr']), 'Boss 清單：' + B.list);
    for (const k of ['first', 'arrive', 'minDist', 'perPlayer', 'damagePer', 'revives', 'revivesPer', 'shift', 'shiftRadius', 'hitCap', 'slowMax', 'rescue', 'minionMax', 'slain']) assert(Number.isFinite(B[k]), '少了 boss.' + k);
    return '時限 ' + BMODE.timeLimit + ' 秒、復活 ' + BMODE.respawn + ' 秒、共用 ' + B.revives + '＋每人 ' + B.revivesPer + ' 次';
  });
  await test('兩隻 Boss 是從測試用角色衍生的：武器和招式同一套、生命另外算、三個階段；玩家選不到', () => {
    for (const [c, base] of [[SV, 'sovereign'], [BM, 'brandmgr']]) {
      const o = CH.get(base);
      assert(c.npc && c.base === base && J(c.weapons) === J(o.weapons), c.id + ' 的來源：' + c.base);
      assert(c.stats.hp > o.stats.hp * 5 && c.boss.phases.length === 3 && c.boss.phases[0].at === 1, c.id + ' 的生命和階段');
      assert(!CH.allowed(c.id) && W.Loadout.normalize({ c: c.id }, { testChars: true }).c === CH.defaultId, c.id + ' 不能放進配置');
    }
    assert(CH.get('sovereign').stats.hp === 450 && CH.get('brandmgr').stats.hp === 300 && !CH.get('sovereign').boss, '原本的測試用角色沒有變');
    assert(CH.at(12) === SV && CH.at(13) === BM && CH.at(11).id === 'brandmgr', '編號加在清單最後');
    return SV.name + ' ' + SV.stats.hp + '、' + BM.name + ' ' + BM.stats.hp;
  });

  // ================================================================== 流程
  group('一場的流程');
  for (const id of B.list) {
    await test(CH.get(id).name + '：倒數 → 離玩家夠遠的地方降臨（無敵）→ 開打 → 兩次換階段 → 打倒，全隊獲勝，15 秒後下一場', () => {
      const room = mkRoom(id), A = join(room, '甲'), C = join(room, '乙', 'wendigo'), c = CH.get(id);
      run(room, 3); safe(room);
      assert(room.match.state === 1 && J(bo(A, 1)[0]) === J(['bo', 1, c.idx, Math.round(B.first)]), '倒數：' + J(bo(A, 1)));
      assert(A.snap.bo[0] === 1 && A.snap.bo[2] === 0 && A.snap.bo[3] === c.idx, '倒數中的快照：' + J(A.snap.bo));
      run(room, sec(B.first) + 2);
      const a = bo(A, 2)[0], b = room.boss.p;
      assert(a && b && b.alive && b.chr.id === id, '降臨：' + J(a));
      for (const q of [A, C]) assert(Math.hypot(b.x - q.x, b.y - q.y) >= B.minDist * 0.95, '離玩家太近：' + Math.hypot(b.x - q.x, b.y - q.y));
      const h0 = b.hp; hit(room, b, A, 100); assert(b.hp === h0, '降臨中打不動');
      run(room, sec(B.arrive) + 2);
      assert(room.boss.state === 3 && A.snap.bo[4] === b.maxHp && A.snap.bo[2] === b.id, '開打：' + J(A.snap.bo));
      room.debug(A, { cmd: 'boss', freeze: true });
      for (let ph = 1; ph <= 2; ph++) {
        b.udAt = Infinity; b.ud = null; b.invulnUntil = 0; b.hp = Math.round(b.maxHp * c.boss.phases[ph].at) + 5; hit(room, b, A, 60); run(room, 2);
        const s = bo(A, 3).pop();
        assert(s && s[3] === ph && room.boss.state === 4, '第 ' + (ph + 1) + ' 階段：' + J(s) + ' state ' + room.boss.state);
        const h = b.hp; hit(room, b, A, 60); assert(b.hp === h, '換階段時打不動');
        run(room, sec(B.shift) + 3);
        assert(room.boss.state === 3 && A.snap.bo[6] === ph, '換完階段繼續打');
      }
      finishOff(room, A);
      const k = bo(A, 4)[0];
      assert(k && k[5] === A.id && room.boss.pool.every((z) => !z.alive), '倒下、小怪清掉：' + J(k));
      run(room, sec(B.slain) + 3);
      const e = ev(A, 'end')[0];
      assert(e && e[2] === 'slain' && e[5][0] === c.idx && e[5][1] === 1, '結算：' + J(e));
      assert(e[3].length === 2 && e[3][0][0] === A.id && e[3][0][4] > 0, '表格只有玩家、照傷害排：' + J(e[3]));
      run(room, sec(BMODE.intermission) + 5);
      assert(room.match.state === 1 && bo(A, 1).length === 2 && A.bd === 0, '下一場重新倒數');
      return '傷害 ' + J(e[3].map((r) => r[4]));
    });
  }
  await test('不指定 Boss：每一場隨機，不會連續兩場都一樣；指定了就固定', () => {
    const room = mkRoom(undefined), A = join(room, '甲'), got = [];
    run(room, 3);
    for (let i = 0; i < 6; i++) { got.push(room.boss.id); room.boss.start(room.time); }
    for (let i = 1; i < got.length; i++) assert(got[i] !== got[i - 1], '連續兩場一樣：' + got);
    const r2 = mkRoom('boss_brandmgr'); join(r2, '甲'); run(r2, 3);
    for (let i = 0; i < 4; i++) { assert(r2.boss.id === 'boss_brandmgr', '指定的 Boss'); r2.boss.start(r2.time); }
    assert(mkRoom('sovereign').boss.pick === null && mkRoom('zombie').boss.pick === null && mkRoom({}).boss.pick === null, '亂給的當作隨機');
    assert(A.id && room.info(A).boss === 'random' && r2.info(r2.byId.get(1)).boss === 'boss_brandmgr', '加入時告訴前端');
    return got.join(' → ');
  });
  await test('時間到：挑戰失敗', () => {
    const { room, ps: [A] } = fight('boss_brandmgr', 1); safe(room);
    room.match.endsAt = room.time + 0.1; run(room, 10);
    const e = ev(A, 'end')[0];
    assert(e && e[2] === 'time' && e[5][1] === 0 && e[5][3] > 0, '結算：' + J(e));
  });

  // ================================================================== 人數與復活
  group('人數與復活');
  await test('Boss 的生命和傷害跟著人數；中途有人加入會變多、打掉的比例不變', () => {
    const one = fight('boss_sovereign', 1), three = fight('boss_sovereign', 3);
    assert(one.b.maxHp === SV.stats.hp, '一個人：' + one.b.maxHp);
    assert(Math.abs(three.b.maxHp - SV.stats.hp * (1 + B.perPlayer * 2)) <= 1, '三個人：' + three.b.maxHp);
    assert(Math.abs(three.b.zdm / one.b.zdm - (1 + B.damagePer * 2)) < 1e-6, '傷害倍率：' + [one.b.zdm, three.b.zdm]);
    one.dbg({ frac: 0.8 }); join(one.room, '後來的'); run(one.room, 3);
    assert(one.b.maxHp > SV.stats.hp && Math.abs(one.b.hp / one.b.maxHp - 0.8) < 0.01, '加入之後：' + one.b.hp + '/' + one.b.maxHp);
    return '1 人 ' + SV.stats.hp + '、3 人 ' + three.b.maxHp;
  });
  await test('玩家同一隊、互相打不到；倒下用掉一次共用的復活，' + BMODE.respawn + ' 秒後復活', () => {
    const { room, ps: [A, C], F } = fight('boss_sovereign', 2);
    C.invulnUntil = A.invulnUntil = 0;
    const h = C.hp; hit(room, C, A, 30); assert(C.hp === h, '隊友打不到');
    const r0 = F.revives; assert(r0 === B.revives + B.revivesPer * 2, '復活次數：' + r0);
    hit(room, C, F.p, 9999); run(room, 2);
    assert(!C.alive && F.revives === r0 - 1 && J(bo(A, 7)[0].slice(2)) === J([C.id, r0 - 1, 1]), '倒下：' + J(bo(A, 7)));
    run(room, sec(BMODE.respawn) - 6); assert(!C.alive, '還不到時間');
    run(room, 12); assert(C.alive, '復活了');
  });
  await test('復活次數用完：還有人站著就繼續打（倒下的人等到結束），全部倒下 → 挑戰失敗；下一場全員回來', () => {
    const { room, ps: [A, C], F, dbg } = fight('boss_brandmgr', 2);
    dbg({ revives: 0 }); C.invulnUntil = A.invulnUntil = 0;
    hit(room, C, F.p, 9999); run(room, sec(BMODE.respawn) + 10);
    assert(!C.alive && room.match.state === 1 && C.snap.me.ra >= 90, '不會復活、比賽繼續：' + C.snap.me.ra);
    A.invulnUntil = 0; hit(room, A, F.p, 9999); run(room, 5);
    const e = ev(A, 'end')[0];
    assert(e && e[2] === 'wiped' && e[5][1] === 0, '全滅：' + J(e));
    run(room, sec(BMODE.intermission) + 5);
    assert(A.alive && C.alive && F.revives === B.revives + B.revivesPer * 2, '下一場');
  });
  await test('還有人在等復活的時候，全部倒下不算輸', () => {
    const { room, ps: [A], F } = fight('boss_brandmgr', 1);
    A.invulnUntil = 0; hit(room, A, F.p, 9999); run(room, 10);
    assert(!A.alive && room.match.state === 1, '比賽還在打');
    run(room, sec(BMODE.respawn) + 3); assert(A.alive && room.match.state === 1, '復活繼續');
  });

  // ================================================================== Boss 的規則
  group('Boss 專屬的規則');
  await test('一次最多扣 ' + B.hitCap + '；擊退、暈眩推不動牠；減速有上限', () => {
    const { room, ps: [A], b } = fight('boss_brandmgr', 1); safe(room);
    const h = b.hp, x = b.x, y = b.y; hit(room, b, A, 99999, { kb: 900, stun: 2, dir: 0 }); run(room, 5);
    assert(h - b.hp === B.hitCap, '扣了 ' + (h - b.hp));
    assert(Math.hypot(b.x - x, b.y - y) < 1 && !(b.stunUntil > room.time), '被推動或暈眩');
    b.chill = 0.1; assert(Math.abs(room.slowOf(b) - (1 - B.slowMax)) < 1e-9, '減速：' + room.slowOf(b)); b.chill = 1;
    return '一下 ' + (h - b.hp) + '、最多減速 ' + B.slowMax * 100 + '%';
  });
  await test('溫迪戈的食人巫術、吸血鬼的開幕：打得到 Boss，但不會把牠控制住也殺不死', () => {
    const { room, ps: [A], b } = fight('boss_sovereign', 1, ['wendigo']);
    A.invulnUntil = Infinity; const h = b.hp;
    room.debug(A, { cmd: 'boss', tp: { x: 560, y: 400 } });
    room.debug(A, { cmd: 'hunger', n: 15, full: true }); room.debug(A, { cmd: 'tp', x: b.x - 16, y: b.y, aim: 0 });
    A.in.aim = 0; A.in.bits = 0; run(room, 2); A.in.bits = IN.SKILL2; run(room, 3); A.in.bits = 0; run(room, sec(2));
    assert(b.alive && b.hp < h && !b.grabbedBy, '生命 ' + h + ' → ' + b.hp + '，被抓住：' + b.grabbedBy);
    const { room: r2, ps: [C], b: b2 } = fight('boss_brandmgr', 1);
    C.invulnUntil = Infinity; const h2 = b2.hp;
    r2.debug(C, { cmd: 'boss', tp: { x: 560, y: 400 } });
    r2.debug(C, { cmd: 'blood', n: 95, idle: 0 }); r2.debug(C, { cmd: 'tp', x: b2.x - 40, y: b2.y, aim: 0 });
    C.in.aim = 0; C.in.d = 40; C.in.bits = 0; run(r2, 3); C.in.bits = IN.ULT; run(r2, 3); C.in.bits = 0; run(r2, sec(3));
    assert(b2.alive && b2.hp < h2 && !b2.grabbedBy && r2.boss.state === 3, '開幕：' + h2 + ' → ' + b2.hp);
    return '食人巫術扣了 ' + (h - b.hp) + '、開幕扣了 ' + (h2 - b2.hp);
  });
  await test('血繭抓住人：全隊在時間內打夠傷害就救得回來；只剩一個人站著時不會用', () => {
    const { room, ps: [A, C], b, F, dbg } = fight('boss_sovereign', 2);
    dbg({ freeze: false, rest: 99, phase: 1 });
    let got = false;
    for (let t = 0; t < 8 && !got; t++) {
      dbg({ tp: { x: 560, y: 400 }, rest: 99 }); b.ccd = room.zeroCcd(b); b.ivAt = Infinity;
      place(room, A, 620, 400); place(room, C, 560, 470); C.invulnUntil = Infinity;
      dbg({ use: 'cocoon', on: A.id });
      run(room, sec(2.4), () => { A.hp = A.maxHp; return (got = !!F.held); });
    }
    assert(got && F.held.id === A.id, '沒有抓到人：' + J(dbg()));
    const s = bo(C, 5).pop(); assert(s && s[2] === A.id && s[4] > 0 && s[4] < b.maxHp * 0.05, '通知：' + J(s));
    for (let i = 0; i < 8 && F.held; i++) { b.invulnUntil = 0; hit(room, b, C, Math.ceil(s[4] / 4)); run(room, 1); }
    assert(!F.held && bo(C, 6).length && A.alive && !A.grabbedBy, '沒有救回來：' + J(F.held));
    room.debug(A, { cmd: 'boss', revives: 0 }); C.invulnUntil = 0; hit(room, C, b, 9999); run(room, 2);
    assert(!F.brain.allowed({ kind: 'cocoon' }, 'cocoon', room.time + 100), '一個人的時候不會用血繭');
    return '要打 ' + s[4];
  });
  await test('血之冊封處決的玩家在 Boss 模式不會倒戈，照樣用復活次數回來', () => {
    const { room, ps: [A, C], b, dbg } = fight('boss_sovereign', 2);
    dbg({ freeze: false, rest: 99, phase: 1, tp: { x: 560, y: 400 } }); place(room, A, 600, 400); C.invulnUntil = Infinity; place(room, C, 900, 640); C.invulnUntil = Infinity;
    b.hv = 20; b.ivAt = 0;
    run(room, sec(6), () => { if (A.alive) A.invulnUntil = 0; return !A.alive; });
    run(room, sec(BMODE.respawn) + 5);
    assert(A.alive && !A.thrall && !A.thrallNext && A.chr.id === 'vampire', '倒戈了：' + J([A.alive, A.thrall]));
  });
  await test('品牌經理：保存神域跟著階段變多；後面的階段「審判！」多落在別的隊友身上，都有預警', () => {
    const { room, ps, b, dbg } = fight('boss_brandmgr', 3);
    dbg({ freeze: false, rest: 99, phase: 2, tp: { x: 560, y: 400 } });
    assert(b.gd === BM.boss.phases[2].domain, '層數：' + b.gd);
    ps.forEach((p, i) => { place(room, p, 620 + i * 70, 400 + i * 60); }); clearAll(room);
    let extra = [];
    for (let t = 0; t < 6 && !extra.length; t++) { b.ccd = room.zeroCcd(b); dbg({ use: 'verdict', on: ps[0].id }); run(room, sec(2), () => { for (const p of ps) p.hp = p.maxHp; }); extra = ev(ps[0], 'cs', (e) => e[1] === b.id && e[2] === 17); }
    assert(extra.length >= 1 && extra.length <= 2 && extra[0][9] > 0, '多出來的釘雨：' + J(extra));
    return extra.length + ' 片';
  });
  await test('小怪：後面的階段會出現，追得到人、打得倒；數量有上限', () => {
    const { room, ps: [A], F, dbg } = fight('boss_sovereign', 1); safe(room);
    dbg({ freeze: false, rest: 99, phase: 2 });
    let most = 0; run(room, sec(20), () => { most = Math.max(most, F.pool.filter((z) => z.alive).length); });
    const cap = Math.min(B.minionMax, SV.boss.phases[2].minions.max + 4);
    assert(most > 0 && most <= cap, '同時最多 ' + most);
    const z = F.pool.find((q) => q.alive); assert(z.chr.id === 'bloodling' && z.zb === 1, '小怪');
    z.invulnUntil = 0; const k = A.kills; hit(room, z, A, 9999); assert(!z.alive && A.kills === k + 1, '打倒算擊殺');
    return '最多 ' + most + ' 隻';
  });
  await test('不站在 Boss 面前也會被追；Boss 自己會走路、出招、換招（20 秒）', () => {
    for (const id of B.list) {
      const { room, ps, b, F, dbg } = fight(id, 2); dbg({ freeze: false });
      const x = b.x, y = b.y; let moved = 0, hits = 0;
      run(room, sec(20), () => { for (const p of ps) if (p.alive) { p.hp = p.maxHp; } moved = Math.max(moved, Math.hypot(b.x - x, b.y - y)); });
      for (const p of ps) hits += ev(p, 'hit', (e) => ps.some((q) => q.id === e[1])).length;
      assert(moved > 60 && F.brain.stats.skills >= 2 && hits > 3, id + '：走了 ' + Math.round(moved) + '、出招 ' + F.brain.stats.skills + '、打中 ' + hits);
    }
  });
  await test('每人打了多少傷害：一秒送一次；最後一下打小怪不算', () => {
    const { room, ps: [A, C], b } = fight('boss_brandmgr', 2); safe(room);
    hit(room, b, C, 120); hit(room, b, A, 50); run(room, sec(1.2));
    const m = Object.fromEntries(A.lastBd); assert(m[C.id] === 120 && m[A.id] === 50, '傷害：' + J(A.lastBd));
    assert(room.ranking()[0] === C, '名次照傷害');
  });

  // ================================================================== 單機、連線
  group('單機與連線');
  await test('單機：指定 Boss、電腦是隊友；電腦隊友自己把整場打完（贏或輸都要有結算），不會互相打', () => {
    const srv = new LocalServer({ bots: 3, level: 'normal', defer: (f) => f(), rnd: Math.random }), sock = srv.socket(), evs = [];
    let res = null;
    sock.on('s', (m) => { if (m.e) for (const e of m.e) evs.push(e); });
    sock.on('connect', () => sock.emit('join', { name: '我', mode: 'boss', map: 'city', boss: 'boss_brandmgr' }, (r) => { res = r; }));
    sock.connect();
    assert(res && res.ok && res.mode === 'boss' && res.boss === 'boss_brandmgr', '開不起來：' + J(res));
    const room = srv.room, me = srv.human, max = sec(BMODE.timeLimit + 10); let i = 0;
    for (; i < max && !evs.some((e) => e[0] === 'end'); i++) srv.step();
    const e = evs.find((x) => x[0] === 'end'), team = new Set([me.id].concat(srv.brains.map((x) => x.p.id)));
    assert(e && e[5][0] === BM.idx && ['slain', 'wiped', 'time'].includes(e[2]), '沒有結算：' + J(e));
    const friendly = evs.filter((x) => x[0] === 'hit' && team.has(x[1]) && team.has(x[2]) && x[1] !== x[2] && x[3] > 0);
    assert(friendly.length === 0, '隊友互打：' + J(friendly.slice(0, 3)));
    assert(e[3].slice(0, 2).every((r) => r[4] > 300), '電腦隊友有打 Boss：' + J(e[3]));
    assert(e[3].length === 4 && room.size === 4, 'Boss 和小怪不上表');
    return ({ slain: '打倒了', wiped: '全滅', time: '時間到' })[e[2]] + '，' + Math.round(i / TICK) + ' 秒，剩 ' + e[5][3] + '%';
  });
  await test('連線：同一個模式指定不同 Boss 分在不同房間；亂給的 boss 欄位當作隨機；收得到倒數和快照', async () => {
    const srv = await H.startServer(+process.env.TEST_PORT || 3979), cs = [];
    try {
      const go = async (boss) => { const c = new H.Bot('p' + (cs.length + 1), srv.port); cs.push(c); const r = await c.join({ mode: 'boss', boss }); assert(r && r.ok, '加入失敗：' + J(r)); return r; };
      const a = await go('boss_sovereign'), b = await go('boss_sovereign'), c = await go('boss_brandmgr'), d = await go({ x: 1 }), e = await go(undefined);
      assert(a.room === b.room && a.room !== c.room && d.room === e.room && d.room !== a.room && d.room !== c.room, '房間：' + [a, b, c, d, e].map((r) => r.room));
      assert(a.boss === 'boss_sovereign' && c.boss === 'boss_brandmgr' && d.boss === 'random', '回傳的 Boss：' + [a.boss, c.boss, d.boss]);
      await H.sleep((B.first + B.arrive + 0.8) * 1000);
      const s = cs[2].snap.bo; assert(s && s[0] === 3 && s[3] === BM.idx && s[4] > 0, '快照：' + J(s));
      assert(srv.stderr() === '', '伺服器的錯誤輸出：' + srv.stderr());
      return [a, b, c, d, e].map((r) => r.room).join('、');
    } finally { for (const c of cs) { if (c.timer) clearInterval(c.timer); if (c.socket) c.socket.disconnect(); } await srv.stop(); }
  });
  finish();
})();
