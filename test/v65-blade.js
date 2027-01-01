'use strict';
/*
 * PIXEL ARENA - 測試用角色「利刃」重做（V0.65）的測試：國度、非線性移動、坍縮範式、趨同性消耗
 *
 * 和 test/v64-hound.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 沒有變的部分（生命、移速、長刀、坍縮恐懼）在 test/v041-blade.js。
 *
 *   執行： npm run test:blade2        BL_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const J = JSON.stringify;
const test = (n, f) => (process.env.BL_ONLY && n.indexOf(process.env.BL_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WC = W.weaponConfig, WI = WC.index;
const BL = CH.get('blade'), D = BL.death, N = BL.nonlinear, K = BL.paradigm, V = BL.converge, SW = WEAPONS[WI.blade];

for (const [id, hp, w] of [['t_tank65', 1000, 'dagger'], ['t_gun65', 1000, 'pistol'], ['t_thin65', 100, 'dagger']]) CH.define({ id, name: id, stats: { hp }, weapons: [w] });
// 空地：中間一道三格厚的牆（x = 40 ~ 42 格）
const T = 16;
const OPEN = require('../shared/map.js').create({ id: 't_open65', name: '空地', theme: 'ruins', W: 90, H: 60, base: '.', build(h) { h.hollow(0, 0, 89, 59, '.'); h.fill(40, 20, 42, 40, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open65 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'ffa' }, opts || {})); if (r.sides) r.sides.sync = () => {}; r.map = OPEN; r.setupMap(); return r; }
function join(room, name, id, team) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (team !== undefined && room.sides) room.debug(p, { cmd: 'clash', team });
  as(room, p, id);
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); p.hp = p.maxHp; }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.nextFire.fill(0); p.chainStep = -1;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const slay = (room, v, a) => room.damage(v, a || null, 99999, { kind: 'bullet', w: WI.pistol, dir: 0, x: v.x, y: v.y, pure: true });
const hit = (room, v, a, n, o) => { const h0 = v.hp; room.damage(v, a, n, Object.assign({ kind: 'skill', w: WI.pistol, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {})); return h0 - v.hp; };
const OX = 300, OY = 480, R0 = D.radius;

(async () => {
  console.log('PIXEL ARENA 測試用角色「利刃」重做（V0.65）測試');
  const room = mkRoom(), A = join(room, '利刃', 'blade'), X = join(room, '甲', 't_tank65'), Y = join(room, '乙', 't_tank65'), Z = join(room, '丙', 't_tank65');
  const ALL = [A, X, Y, Z], far = [[1380, 60], [1380, 120], [1380, 180]];
  // 甲乙丙放到指定的位置（沒給就放到很遠的角落），利刃放在 (OX, OY)
  function set(pos, ids, ax, ay) {
    room.bullets.length = 0; room.realms.length = 0; room.voids.length = 0; for (const it of Array.from(room.items.values())) room.items.delete(it.id);
    [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; as(room, p, (ids && ids[i]) || 't_tank65'); place(room, p, q[0], q[1], Math.PI); });
    as(room, A, 'blade'); place(room, A, ax || OX, ay || OY, 0); A.in.d = 100; run(room, 1); for (const p of ALL) p.evs.length = 0;
  }
  // 利刃死在 (OX, OY)，國度已經擴散到最大；之後利刃不重生（stay = false）
  function open(pos, ids, age) { set(pos, ids); slay(room, A); A.respawnAt = Infinity; run(room, sec(age === undefined ? D.grow + 0.1 : age)); return room.realms[0]; }
  // 只看一種效果：其他的每一刻都拿掉
  const KEYS = ['fear', 'wt', 'cin', 'bleeds', 'charm', 'ruin', 'rot', 'mire'];
  const only = (p, keep) => { for (const k of KEYS) if (keep.indexOf(k) < 0) p[k] = null; };
  const state = (p) => KEYS.filter((k) => p[k] && !(p[k].until <= room.time));

  // ================================================================== 設定檔
  group('設定檔');
  await test('數值照需求；生命、移速、長刀、外觀、坍縮恐懼沒有變；死亡不再留下黑霧', () => {
    assert(BL.test && BL.stats.hp === 200 && BL.stats.speed === 104 && BL.look.head === 'mask' && BL.look.longCoat && BL.look.hoses && SW.damage === 60 && SW.range === 32, '沒有變的部分');
    const Q = BL.skills[0]; assert(Q.kind === 'collapse' && Q.hpFrac === 1 && Q.radius === 56 && Q.range === 200 && Q.cooldown === 6 && !BL.skills[1] && !BL.skills[2], '坍縮恐懼');
    assert(D.kind === 'realm' && D.radius === 260 && D.grow === 0.8 && D.duration === 12 && D.linger === 2 && D.taken === 1.3 && D.burn === 10 && D.bleed === 10 && D.ruin === 20 && D.slow === 0.8, '國度 ' + J(D));
    assert(N.range === 260 && N.charges === 2 && N.regen === 3 && N.echo === 0.3 && N.sure === 0.5, '非線性移動'); assert(K.need === 4 && K.time === 5 && K.radius === 40 && K.hpFrac === 0.25 && K.holeTime === 2, '坍縮範式');
    assert(V.radius === 120 && V.drain === 0.08 && V.heal === 0.3, '趨同性消耗'); for (const k of ['cin', 'ruin', 'rot', 'mire', 'eqn']) assert(ST.BAD.some((b) => b.key === k), '狀態表少了 ' + k);
    set(); slay(room, A); assert(room.fogs.length === 0 && room.realms.length === 1, '還有黑霧');
  });

  // ================================================================== 國度
  group('國度：範圍與時間');
  await test('0.8 秒內擴散到 260 px；12 秒時刀倒下，再從邊緣往內消退；快照帶得到', () => {
    set([[OX + 150, OY], [OX + 255, OY], [OX + 275, OY]]); slay(room, A); A.respawnAt = Infinity; const z = room.realms[0], R = () => room.realmR(z, room.time);
    assert(R() < 20, '一開始 ' + R()); run(room, 1); assert(!Y.cin, '還沒淹到 255 px'); run(room, sec(0.4)); assert(R() > 130 && R() < 260, '0.4 秒 ' + R()); run(room, sec(0.45)); assert(R() === 260, '0.8 秒 ' + R());
    run(room, 2); assert(state(X).length === 8 && state(Y).length === 8 && state(Z).length === 0, '範圍 ' + J([X, Y, Z].map(state)));
    const q = X.snap.rq[0]; assert(q[1] === OX && q[2] === OY && q[3] === 260 && q[8] === A.id && Math.abs(q[4] - (room.time - z.t0)) < 0.05, '快照 ' + J(q));
    run(room, sec(12) - sec(0.95)); assert(ev(X, 'Zf').length <= 1 && room.realms.length === 1, '提早收掉'); run(room, sec(0.5)); assert(ev(X, 'Zf').length === 1 && R() < 200 && R() > 60, '沒有從邊緣往內退 ' + R()); run(room, sec(1)); assert(!room.realms.length && !X.snap.rq, '沒有消失');
  });
  await test('漫過牆壁：牆的另一邊一樣有效；隊友不受影響', () => {
    set([[43.5 * T, OY]], null, 36 * T, OY); assert(!room.map.lineOfSight(A.x, A.y, X.x, X.y), '中間要有牆'); slay(room, A); A.respawnAt = Infinity; run(room, sec(1)); assert(state(X).length === 8, J(state(X)));
    const r = mkRoom({ mode: 'clash' }), a = join(r, 'a', 'blade', 0), b = join(r, 'b', 't_tank65', 0), c = join(r, 'c', 't_tank65', 1); place(r, a, OX, OY); place(r, b, OX + 60, OY); place(r, c, OX - 60, OY); run(r, 1); slay(r, a, c); a.respawnAt = Infinity; run(r, sec(1)); assert(!b.cin && !b.fear && c.cin && c.fear, '隊友 ' + J([!!b.cin, !!c.cin]));
  });

  group('國度：每一種效果分別有作用，離開 2 秒後結束');
  // 先站在裡面、只留一種，量它的作用；搬出去之後 1.8 秒還在、2.2 秒不在
  function leaves(key, p) { place0(p, OX + 600, OY); run(room, sec(1.8)); assert(p[key] && p[key].until > room.time, key + '：離開 1.8 秒就沒了'); run(room, sec(0.4)); assert(!p[key] || p[key].until <= room.time, key + '：離開 2.2 秒還在'); }
  const place0 = (p, x, y) => { p.x = x; p.y = y; p.kvx = p.kvy = 0; p.hFrom = room.tick; };
  await test('混亂：受到的傷害 +30%、不能放技能；離開後結束', () => {
    open([[OX + 100, OY]]); only(X, ['fear']); assert(X.fear, '沒有混亂'); assert(hit(room, X, null, 100) === 130, '+30%');
    as(room, Y, 'vampire'); place(room, Y, OX - 100, OY, 0); run(room, 2); only(Y, ['fear']); const c0 = J(Y.ccd); for (let i = 0; i < 20; i++) { Y.in.bits = i % 4 < 2 ? IN.SKILL2 | IN.FLY : 0; run(room, 1); only(Y, ['fear']); } Y.in.bits = 0; assert(J(Y.ccd) === c0 && !Y.air, '混亂中放得出技能'); leaves('fear', X); assert(hit(room, X, null, 100) === 100, '離開後還是 +30%');
  });
  await test('凋零：造成的傷害和移速降低；離開後結束', () => {
    open([[OX + 100, OY]]); only(X, ['wt']); assert(X.wt.n === D.wither, '層數 ' + X.wt.n); const h = hit(room, Y, X, 100); assert(h === Math.round(100 * (1 - D.wither * D.witherDealt)), '打別人的傷害 ' + h); near(room.slowOf(X), 1 - D.wither * D.witherSlow, 1e-6, '移速'); leaves('wt', X); assert(hit(room, Y, X, 100) === 100 && room.slowOf(X) === 1, '離開後沒有恢復');
  });
  await test('燃燒每秒 10、流血每秒 10（固定傷害，護甲擋不住）；離開後各自結束', () => {
    for (const k of ['cin', 'bleeds']) {
      open([[OX + 100, OY]]); const only1 = () => only(X, [k]); only1(); X.armor = 50; X.hp = 1000; run(room, sec(3), only1); near(1000 - X.hp, 30, 5.1, k + ' 3 秒'); assert(X.armor === 50, k + ' 扣到護甲');
      place0(X, OX + 600, OY); const h1 = X.hp; run(room, sec(1.9)); assert(X[k], k + ' 離開就沒了'); near(h1 - X.hp, 20, 5.1, k + ' 離開後 2 秒'); run(room, sec(0.3)); const h2 = X.hp; run(room, sec(1.5)); assert(!X[k] && X.hp === h2, k + ' 沒有結束');
    }
    open([[OX + 100, OY]]); X.hp = X.rot.hp = 1000; run(room, sec(3)); near(1000 - X.hp, 60, 10.1, '兩種一起');
  });
  await test('恐懼：不受控制地往中心跑，不是往外逃；自己按方向沒有用；離開後結束', () => {
    open([[OX + 120, OY], [OX, OY - 150]]); const f = () => { only(X, ['charm']); only(Y, ['charm']); }; f(); const x0 = X.x, y0 = Y.y; X.in.bits = IN.RIGHT | IN.FIRE; run(room, sec(1), f); X.in.bits = 0;
    near(x0 - X.x, CFG.BASE_SPEED * D.flee, 4, '往中心走的距離'); assert(Y.y > y0 + 50 && Math.abs(Y.x - OX) < 3, '乙沒有往中心'); assert(ev(X, 'sw').length === 0, '恐懼中揮得出刀'); assert(X.snap.me.fl > 0, '快照沒有恐懼');
    run(room, sec(2), f); assert(dist(X, { x: OX, y: OY }) < 12, '沒有跑到中心 ' + dist(X, { x: OX, y: OY })); leaves('charm', X); const x1 = X.x; X.in.bits = IN.RIGHT; run(room, sec(0.5)); X.in.bits = 0; assert(X.x > x1 + 30, '離開後還是不能自己走');
  });
  await test('破滅：護甲每秒 −20、護盾每秒 −20；離開後結束', () => {
    open([[OX + 100, OY]]); const f = () => only(X, ['ruin']); f(); X.armor = 80; X.ov = 80; run(room, sec(2), f); near(80 - X.armor, 40, 1.1, '護甲'); near(80 - X.ov, 40, 1.1, '護盾'); assert(X.hp === X.maxHp || X.hp > X.maxHp - 30, '扣到生命'); leaves('ruin', X); const a = X.armor; run(room, sec(1)); assert(X.armor === a, '離開後還在崩解');
  });
  await test('腐敗：治療全部變成傷害（角色的回復、急救包、滿血時也算）；離開後結束', () => {
    open([[OX + 100, OY]]); const f = () => only(X, ['rot']); f(); X.hp = 500; run(room, 1, f); room.heal(X, 60); run(room, 1, f); assert(X.hp === 440, '回 60 → ' + X.hp); X.hp += 30; run(room, 1, f); assert(X.hp === 410, '直接加生命的也算 → ' + X.hp);
    room.debug(X, { cmd: 'item', kind: 'med', x: X.x, y: X.y }); run(room, 2, f); assert(X.hp < 410, '急救包 → ' + X.hp); X.rot.hp = X.hp = X.maxHp; room.heal(X, 25); run(room, 1, f); assert(X.hp === X.maxHp - 25, '滿血的治療 → ' + X.hp);
    const k0 = A.kills; X.rot.hp = X.hp = 20; room.heal(X, 30); run(room, 1); assert(!X.alive && A.kills === k0 + 1, '治療治死，擊殺算利刃的'); open([[OX + 100, OY]]); only(X, ['rot']); leaves('rot', X); X.hp = 500; room.heal(X, 60); run(room, 2); assert(X.hp === 560, '離開後治療沒有恢復正常 ' + X.hp);
  });
  await test('強力緩速：移速 −80%；離開後結束', () => {
    open([[OX + 100, OY]]); const f = () => only(X, ['mire']); f(); const x0 = X.x; X.in.bits = IN.RIGHT; run(room, sec(1), f); X.in.bits = 0; near(X.x - x0, CFG.BASE_SPEED * 0.2, 2.5, '1 秒走的距離'); near(X.snap.me.cm, 0.2 * (1 - D.wither * D.witherSlow), 0.002, '快照的移速（加上凋零）'); leaves('mire', X); assert(room.slowOf(X) === 1, '沒有恢復');
  });
  await test('擊殺算他的；他復活後國度還有效，自己走進去不受影響；兩片疊在一起效果只算一份；離開房間、新的一局收掉', () => {
    open([[OX + 50, OY]], ['t_thin65']); const k0 = A.kills; X.hp = 9; run(room, sec(1)); const d = ev(Y, 'die', (e) => e[1] === X.id)[0]; assert(!X.alive && A.kills === k0 + 1 && d[2] === A.id, '擊殺 ' + J(d));
    A.respawnAt = 0; run(room, 1); assert(A.alive && room.realms.length === 1, '沒有復活'); room.debug(A, { cmd: 'noinvuln' }); place0(A, OX, OY); place0(Y, OX + 180, OY); run(room, 3); assert(!state(A).length && state(Y).length === 8, '自己 ' + J(state(A)) + '、乙 ' + J(state(Y)));
    slay(room, A); A.respawnAt = Infinity; run(room, sec(1)); assert(room.realms.length === 2, '第二片'); Y.hp = Y.rot.hp = 1000; const h = Y.hp; run(room, sec(2)); near(h - Y.hp, 40, 10.1, '兩片疊在一起的傷害');
    room.nextRound(room.time); assert(!room.realms.length, '新的一局沒有收掉'); run(room, 1); const r = mkRoom(), a = join(r, 'a', 'blade'); run(r, 1); r.debug(a, { cmd: 'noinvuln' }); slay(r, a); assert(r.realms.length === 1, '沒有國度'); r.removePlayer(Array.from(r.players.keys())[0]); assert(!r.realms.length, '離開房間沒有收掉');
  });
  await test('清淨事祓只清掉範圍內的部分；整片都在範圍裡才整個收掉', () => {
    const z = open([[OX + 100, OY], [OX - 200, OY]]); as(room, Z, 'miko'); place(room, Z, OX + 100, OY + 20, 0); Z.invulnUntil = 1e9; const n = room.clearGround(Z, OX + 100, OY, 90, room.time); assert(n === 1 && room.realms.length === 1 && z.holes.length === 1, '洞 ' + J(z.holes));
    for (const k of KEYS) X[k] = null; run(room, 3); assert(!state(X).length && state(Y).length === 8, '洞裡 ' + J(state(X)) + '、外面 ' + J(state(Y))); assert(X.snap.rq[0].slice(9).join() === [OX + 100, OY, 90].join() && ev(X, 'Zc').length === 1, '快照的洞'); place0(X, OX + 100, OY + 130); run(room, 2); assert(state(X).length === 8, '走出洞'); room.clearGround(Z, OX, OY, 300, room.time); assert(!room.realms.length, '整片');
    const c = room.cleanse(X, room.time); assert(c >= 8 && !state(X).length, '神樂、清淨事祓清得掉身上的每一種 ' + c);
  });
  await test('免疫負面效果的角色照樣免疫：林德蠕龍、神父全部無效；獵犬的正子腦擋掉混亂、恐懼、流血；無敵、滯空中不受影響', () => {
    open([[OX + 100, OY], [OX - 100, OY], [OX, OY - 120]], ['lindworm', 'priest', 'hound']); run(room, sec(1)); assert(!state(X).length && X.hp === X.maxHp, '林德蠕龍 ' + J(state(X))); assert(!state(Y).length && Y.hp === Y.maxHp, '神父 ' + J(state(Y))); assert(state(Z).join() === 'wt,cin,ruin,rot,mire', '獵犬 ' + J(state(Z))); assert(ev(X, 'lwi').length >= 1, '沒有免疫的提示');
    open([[OX + 100, OY], [OX - 100, OY]], null, 0); X.invulnUntil = 1e9; Y.air = { ghost: true }; Y.fs = null; run(room, sec(1), () => { Y.air = { ghost: true }; }); assert(!state(X).length, '無敵'); X.invulnUntil = 0;
  });

  // ================================================================== 非線性移動
  group('非線性移動');
  const hop = (d, aim) => { A.in.aim = aim || 0; A.in.d = d; A.in.bits = IN.FLY; run(room, 1); A.in.bits = 0; };
  await test('直接出現在準心、最遠 260 px、穿牆、準心在牆裡就退到最近站得下的地方；沒有經過中間', () => {
    set(); const xs = []; hop(150); xs.push(A.x); assert(Math.abs(A.x - OX - 150) < 0.6 && Math.abs(A.y - OY) < 0.6, '150 px ' + A.x); assert(ev(X, 'Zh').length + ev(A, 'Zh').length >= 1, '事件'); set(); hop(900); near(A.x - OX, 260, 0.6, '最遠');
    set(null, null, 36 * T, OY); hop(8 * T); assert(Math.abs(A.x - 44 * T) < 0.6, '穿牆 ' + A.x / T); set(null, null, 36 * T, OY); hop(41.8 * T - 36 * T); assert(!room.map.circleBlocked(A.x, A.y, CFG.PLAYER_R) && A.x > 42 * T && Math.abs(A.x - 43 * T) < 10, '準心在牆裡（靠右側）：最近的是右邊 ' + A.x / T); set(null, null, 36 * T, OY); hop(40.6 * T - 36 * T); assert(A.x < 40 * T && A.x > 39 * T, '靠左側：退到左邊 ' + A.x / T);
  });
  await test('最多存 2 次，每 3 秒回復 1 次；混亂、暈眩、被絲線束縛時不能用', () => {
    set(); hop(20); run(room, 2); hop(20); run(room, 2); assert(A.hop.n === 0 && A.snap.me.hop[0] === 0 && A.snap.me.hop[1] === 2, '用掉兩次'); const x = A.x; hop(20); run(room, 6); assert(A.x === x, '沒有次數還能用'); run(room, sec(3) - 13); assert(A.hop.n === 0, '太早補'); run(room, 8); assert(A.hop.n === 1, '3 秒補一次 ' + A.hop.n); run(room, sec(3)); assert(A.hop.n === 2, '6 秒補滿'); run(room, sec(4)); assert(A.hop.n === 2, '超過上限');
    for (const f of [() => { A.fear = { until: room.time + 9, taken: 1 }; }, () => { A.fear = null; A.stunUntil = room.time + 0.3; }, () => { A.stunUntil = 0; A.bind = { until: room.time + 9, slow: 0, x: A.x, y: A.y }; }]) { f(); const q = A.x; hop(50); assert(Math.abs(A.x - q) < 1, '不該能用 ' + [A.x - q, !!A.fear, A.stunUntil > room.time, !!A.bind]); run(room, sec(0.5)); }
    A.bind = null;
  });
  await test('原地的那一個留 0.3 秒：打得到、共用同一條生命；之後就打不到', () => {
    set([[OX - 100, OY]], ['t_gun65']); hop(200); assert(A.echo && Math.abs(A.echo.x - OX) < 0.6, '沒有留下'); run(room, 1); assert(X.snap.ec && X.snap.ec[0][0] === A.id && X.snap.ec[0][1] === OX, '快照'); X.in.aim = 0; X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, 5); assert(A.hp < 200, '子彈沒打到原地的那一個'); run(room, sec(0.3)); assert(!A.echo && !X.snap.ec, '沒有消失'); const h = A.hp; X.nextFire.fill(0); X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, 6); assert(A.hp === h, '消失之後還打得到');
  });
  await test('兩個自己同時在範圍攻擊裡：傷害只算一次（爆炸、坍縮、範圍近戰、直線都是）', () => {
    const both = (f) => { set([[OX, OY - 60]]); hop(40); const h = A.hp; A.evs.length = 0; f(); return [h - A.hp, ev(A, 'hit', (e) => e[1] === A.id).length]; };
    let r = both(() => { X.chr && room.collapses.push({ x: OX + 20, y: OY, r: 80, at: room.time, o: X.id, osid: X.sid, k: { hpFrac: 0.1, pull: 0, pure: true }, w: WI.char_skill }); run(room, 2); }); assert(r[0] === 20 && r[1] === 1, '坍縮 ' + r);
    r = both(() => { room.meleeArc(X, Math.PI / 2, 120, 200, new Set(), 0, (q) => room.damage(q, X, 15, { kind: 'melee', w: WI.dagger, dir: 0, x: q.x, y: q.y, nocrit: true })); run(room, 1); }); assert(r[0] === 15 && r[1] === 1, '範圍近戰 ' + r);
    r = both(() => { room.explode({ id: 9, x: OX + 20, y: OY, o: X.id, osid: X.sid }, W.THROWABLES.frag, room.time); run(room, 1); }); assert(r[0] > 20 && r[1] === 1, '手榴彈 ' + r);
    set([[OX - 60, OY]], ['t_gun65']); hop(40); const before = A.hp; room.bullets.length = 0; X.in.aim = 0; X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, 4); assert(before - A.hp === WEAPONS[WI.pistol].damage, '一顆子彈 ' + (before - A.hp));
  });
  await test('兩個都能揮刀：同一刀各打各的，同一個人只受一次；出現後 0.5 秒內的第一刀必定暴擊', () => {
    const swing = () => { A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(SW.windup + SW.active) + 2); }, crit = Math.round(60 * (1 + (CFG.CRIT_MULT - 1) * X.eq.critTaken));
    set([[OX + 20, OY], [OX + 220, OY]]); hop(200); swing(); assert(1000 - X.hp === crit && 1000 - Y.hp === crit, '兩邊 ' + [1000 - X.hp, 1000 - Y.hp]); run(room, sec(0.3)); const y0 = Y.hp; swing(); assert(y0 - Y.hp === 60, '第二刀不該暴擊 ' + (y0 - Y.hp));
    set([[OX + 20, OY]]); hop(8); swing(); assert(1000 - X.hp === crit, '兩個都砍到同一個人 ' + (1000 - X.hp)); set([[OX + 220, OY]]); hop(200); run(room, sec(0.55)); swing(); assert(1000 - X.hp === 60, '超過 0.5 秒還暴擊');
  });

  // ================================================================== 坍縮範式
  group('坍縮範式');
  const cut = () => { A.nextFire.fill(0); A.swing = null; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(SW.windup + SW.active) + 3); };
  await test('每命中一次多一行，5 秒沒再命中就消失；每個人的快照都看得到', () => {
    set([[OX + 20, OY]]); A.hp = A.maxHp; cut(); assert(X.eqn.n === 1 && Z.snap.eq && Z.snap.eq[0][0] === X.id && Z.snap.eq[0][1] === 1, '第一行 ' + J(Z.snap.eq)); run(room, sec(4)); place0(X, A.x + 20, OY); cut(); assert(X.eqn.n === 2, '第二行'); run(room, sec(4.7)); assert(X.eqn && X.eqn.n === 2, '太早消失'); run(room, sec(0.5)); assert(!X.eqn && !Z.snap.eq, '5 秒後沒有消失');
  });
  await test('寫滿 4 行：40 px 內的敵人被拉向中心、受到自己生命上限 25% 的固定傷害；原地留下 2 秒的空洞', () => {
    set([[OX + 20, OY], [OX + 20, OY + 36], [OX + 20, OY - 60]]); room.debug(X, { cmd: 'blade', rows: 3, by: A.id }); X.armor = Y.armor = 50; const px = WEAPONS[WI.blade]; cut(); const h = ev(Y, 'hit', (e) => e[1] === Y.id && e[7] === WC.paradigmW); assert(h.length === 1 && h[0][3] === 250 && Y.hp === 750 - ev(Y, 'hit', (e) => e[1] === Y.id && e[7] === WI.blade).reduce((s, e) => s + e[3] - e[12], 0) && Z.hp === 1000, '傷害 ' + J([h, Y.hp, Z.hp]) + px.id);
    assert(ev(X, 'hit', (e) => e[1] === X.id && e[7] === WC.paradigmW)[0][3] === 250 && !X.eqn, '對方自己也算'); run(room, sec(0.5)); assert(dist(Y, X) < 20, '沒有拉向中心 ' + dist(Y, X)); assert(room.voids.length === 1 && Z.snap.vq[0][3] === K.hole, '空洞'); run(room, sec(1.7)); assert(!room.voids.length, '2 秒後沒有消失');
  });
  await test('空洞：飛進去的子彈消失、沒飛進去的照舊；第 4 刀把人打死也照樣坍縮', () => {
    set([[OX - 100, OY], [OX + 100, OY]], ['t_gun65']); place0(A, OX, OY + 300); room.debug(A, { cmd: 'blade', void: { x: OX, y: OY, r: 20, t: 2 } }); X.in.aim = 0; X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, 12); assert(Y.hp === 1000 && !room.bullets.length && ev(X, 'Zv').length === 1, '沒有消失 ' + [Y.hp, room.bullets.length]); room.voids.length = 0; X.nextFire.fill(0); X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, 12); assert(Y.hp < 1000, '沒有空洞的時候打得到');
    set([[OX + 20, OY], [OX + 40, OY + 25]]); X.hp = 10; room.debug(X, { cmd: 'blade', rows: 3, by: A.id }); cut(); assert(!X.alive && ev(Y, 'Zp').length === 1 && ev(Y, 'hit', (e) => e[1] === Y.id && e[7] === WC.paradigmW).length === 1, '打死的那一刀');
  });

  // ================================================================== 趨同性消耗
  group('趨同性消耗');
  await test('比他高的人每秒流失 8%，直到比例相同；流失的 30% 回復給他；快照看得出是誰造成的', () => {
    set([[OX + 100, OY], [OX + 130, OY]]); A.hp = 100; run(room, sec(1)); near(1000 - X.hp, 80, 21, '1 秒流失'); assert(Y.hp === 1000, '130 px 外的人'); near(A.hp - 100, 24, 7, '回復'); assert(X.snap.cq && X.snap.cq[0].join() === [A.id, X.id].join(), '快照 ' + J(X.snap.cq)); run(room, sec(12)); const d = X.hp / 1000 - A.hp / 200; assert(Math.abs(d) < 0.02, '沒有停在一樣的比例 ' + [X.hp, A.hp]); const h = X.hp; run(room, sec(1)); assert(h - X.hp <= 2, '相同之後還在流失');
  });
  await test('他滿血時沒有作用；比他低的人不受影響；不會直接殺死人（他只剩 1 滴血也一樣）', () => {
    set([[OX + 60, OY]]); run(room, sec(1)); assert(X.hp === 1000 && !X.snap.cq, '滿血時'); A.hp = 100; X.hp = 300; run(room, sec(1)); assert(X.hp === 300, '比他低的人'); set([[OX + 60, OY]], ['t_thin65']); run(room, sec(25), () => { A.hp = 0.01; }); A.hp = 1; assert(X.alive && X.hp >= 1, '殺死了'); assert(A.kills >= 0 && ev(X, 'die', (e) => e[1] === X.id).length === 0, 'die');
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
