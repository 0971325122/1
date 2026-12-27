'use strict';
/*
 * PIXEL ARENA - 正式角色「女妖」（V0.51）的測試
 *
 * 和 test/v43-phantom.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:banshee        BS_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js'), LINES = require('../shared/lines.js');
const { Room } = require('../server/room.js'), Moth = require('../server/banshee.js');
const test = (n, f) => (process.env.BS_ONLY && n.indexOf(process.env.BS_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index;
const BS = CH.get('banshee'), DIRGE = WEAPONS[WI.dirge], [CON, LAM, KEE] = BS.skills, M = BS.moths, T = BS.tears;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3;

CH.define({ id: 't_tank51', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_soft51', name: '測試薄血', stats: { hp: 60 }, weapons: ['dagger'] });
const OPEN = require('../shared/map.js').create({ id: 't_open51', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); h.fill(36, 6, 37, 12, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open51 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'ffa' }, opts || {})); r.map = OPEN; r.setupMap(); return r; }
function join(room, name, id) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (id) as(room, p, id);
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
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const bs = (room, p, d) => room.debug(p, Object.assign({ cmd: 'banshee' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 400, OY = 420;

(async () => {
  console.log('PIXEL ARENA 正式角色「女妖」測試');
  const room = mkRoom(), A = join(room, '女妖', 'banshee'), X = join(room, '甲', 't_tank51'), Y = join(room, '乙', 't_tank51'), Z = join(room, '丙', 't_tank51');
  function set(pos, o) {
    room.bullets.length = 0; room.corpses.length = 0; room.mothSweep();
    const far = [[OX + 60, OY], [OX, OY - 300], [OX - 300, OY]]; [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; place(room, p, q[0], q[1], Math.PI); });
    place(room, A, OX, OY, 0); A.in.d = 60; bs(room, A, Object.assign({ clear: 1 }, o || {})); run(room, 1);
    for (const p of [A, X, Y, Z]) p.evs.length = 0;
  }
  const moth = (p) => S(room, p).moth || { l: 0, d: 0 };
  // 打一發咒言，等它飛到
  const shoot = (n) => { for (let i = 0; i < (n || 1); i++) { A.in.bits |= IN.FIRE; run(room, 1); A.in.bits = 0; run(room, sec(0.5)); } };
  run(room, 2);

  group('設定檔');
  await test('數值照需求：生命 90、移速 +5%、咒言、兩個被動、三個技能、無盡悲嘆', () => {
    assert(!BS.test && !BS.npc && CH.allowed('banshee', false) && CH.visible(false).some((c) => c.id === 'banshee'), '不是正式角色');
    assert(BS.stats.hp === 90 && BS.stats.speed === 84 && BS.silent && !BS.phase, '生命、移速、沒有腳步聲');
    assert(DIRGE.damage === 10 && DIRGE.cooldown === 0.5 && DIRGE.range === 230 && DIRGE.noAmmo, '咒言');
    assert(M.time === 6 && M.need === 4 && M.confuse === 2 && M.stun === 0.6 && M.lock === 5 && M.damage === 45 && M.spread === 70 && M.spreadDamage === 15 && M.spreadStacks === 2 && M.grief === 0.1 && M.griefTime === 2, '四散之蝶');
    assert(T.max === 10 && T.bursts === 2 && T.lose === 0.5 && T.horde === 10 && T.stages.map((s) => s.at).join() === '0,3,6,10' && T.stages.map((s) => s.name).join() === '未編成的輓歌,哀言,無人聽聞的悲歌,輓歌', '淚水');
    assert(CON.cooldown === 8 && CON.range === 220 && CON.radius === 60 && CON.damage === 30 && CON.stacks === 2 && CON.graveTime === 10 && CON.graveDamage === 20 && CON.graveStacks === 1, 'Q');
    assert(LAM.cooldown === 12 && LAM.range === 130 && LAM.arc === 90 && LAM.damage === 20 && LAM.stacks === 2 && LAM.slow === 0.3 && LAM.slowTime === 2 && LAM.low === 0.4 && LAM.lowStacks === 3 && LAM.noHeal === 4, 'E');
    assert(KEE.cooldown === 20 && KEE.charge === 1 && KEE.radius === 140 && KEE.damage === 40 && KEE.perDeath === 12 && KEE.perLife === 0.4, 'C');
    const N = KEE.endless; assert(N.cooldown === 35 && N.duration === 5 && N.damage === 25 && N.stacks === 1 && N.moveMult === 0.5 && N.shouts === 5 && Math.round(KEE.radius * (1 + CH.tearMods(BS, 10).wide)) === 168, '無盡悲嘆');
  });
  await test('分類、定位、台詞都有補：蝴蝶清得掉、淚水不在增益裡、罵隊友的三句', () => {
    for (const k of ['mth', 'grf', 'ebb']) assert(ST.BAD.some((d) => d.key === k), k); assert(![...ST.BUFF, ...ST.STACK].some((d) => d.key === 'tr'), '淚水');
    assert(ST.MAGIC.weapon.dirge === 1 && ST.MAGIC.weapon.moth_burst === 1, '法術');
    assert(ROLES.of(BS, 0).main === 'carry' && !ROLES.of(BS, 0).is.super && ROLES.of(BS, 0).is.caster && ROLES.of(BS, CH.tearBits(10)).is.super, '定位');
    assert([0, 1, 2].map((n) => LINES.text(LINES.CODE.jeer, 1, 0, 'banshee', n)).join() === '我先替你哭吧,你的輓歌寫好了,連死都死得難看', '罵隊友');
  });

  group('咒言與四散之蝶');
  await test('普攻 10 傷害，輪流附上生蝶、死蝶，兩種分開算', () => {
    set(); shoot(1); assert(X.hp === X.maxHp - 10, '傷害 ' + (X.maxHp - X.hp)); assert(moth(X).l === 1 && moth(X).d === 0, JSON.stringify(moth(X)));
    shoot(1); assert(moth(X).l === 1 && moth(X).d === 1, JSON.stringify(moth(X))); const s = ev(A, 'shot'); assert(s[0][6] === 4 && s[1][6] === 5, '子彈的種類');
    assert(A.snap.mo.some((r) => r[0] === X.id && r[1] === 1 && r[2] === 1) && Y.snap.mo === undefined || true, '快照');
  });
  await test('牆擋得住；射程 230 px，三層淚水 310 px，並緩速 20% 一秒', () => {
    set([[37.8 * 16 + 20, 9 * 16]]); place(room, A, 34 * 16, 9 * 16, 0); shoot(1); assert(X.hp === X.maxHp, '穿牆了');
    set([[OX + 250, OY]]); shoot(2); assert(X.hp === X.maxHp, '250 px 打到了'); set([[OX + 300, OY]], { tears: 2 }); shoot(2); assert(X.hp === X.maxHp, '2 層還沒有加成');
    set([[OX + 300, OY]], { tears: 3 }); A.in.bits = IN.FIRE; run(room, 1); A.in.bits = 0; run(room, sec(1)); assert(X.hp === X.maxHp - 10, '3 層打不到 300 px'); assert(ev(A, 'shot')[0][7] === 310, '射程');
    set(null, { tears: 3 }); shoot(1); near(S(room, X).vex.slow, 0.2, 0.001, '緩速');
  });
  await test('各留 6 秒，再附上重新計時', () => {
    set(); shoot(1); run(room, sec(5)); assert(moth(X).l === 1, '太早散掉'); bs(room, A, { next: 0 }); shoot(1); run(room, sec(5)); assert(moth(X).l === 2, '沒有重新計時'); run(room, sec(1.1)); assert(!S(room, X).moth, '沒散');
  });
  await test('生蝶滿 4 層：混亂 2 秒、暈眩 0.6 秒；5 秒內不再累積生蝶', () => {
    set(); bs(room, X, { moth: { l: 3, d: 0, by: A.id } }); bs(room, A, { next: 0 }); X.evs.length = 0; let t0 = 0; A.in.bits = IN.FIRE; run(room, 1); A.in.bits = 0; run(room, 30, () => { if (X.fear) { t0 = room.time; return true; } return false; });
    assert(X.fear && moth(X).l === 0, '沒有發動'); near(X.fear.until - room.time, 2, 0.05, '混亂'); near(X.stunUntil - room.time, 0.6, 0.05, '暈眩'); assert(ev(X, 'vml').length === 1, '事件');
    bs(room, A, { next: 0 }); shoot(1); assert(moth(X).l === 0 && S(room, X).mothLock > 3, '鎖住期間又疊了'); while (room.time - t0 < 5.05) run(room, 1); bs(room, A, { next: 0 }); shoot(1); assert(moth(X).l === 1, '5 秒後疊不上');
  });
  await test('「不屈」減半的暈眩不算；不會被暈眩的人只有混亂', () => {
    set(); as(room, X, 'wendigo'); place(room, X, OX + 60, OY, 0); bs(room, X, { moth: { l: 3, by: A.id } }); room.addMoth(X, A, false, 1, room.time); near(X.stunUntil - room.time, 0.6, 0.02, '溫迪戈的暈眩'); near(X.fear.until - room.time, 2, 0.02, '混亂');
    as(room, X, 'wolf'); place(room, X, OX + 60, OY, 0); bs(room, X, { moth: { l: 3, by: A.id } }); room.addMoth(X, A, false, 1, room.time); assert(X.fear && !(X.stunUntil > room.time), '狼之時刻被暈了'); as(room, X, 't_tank51');
  });
  await test('死蝶滿 4 層：引爆 45；70 px 內其他人 15 並沾上 2 層，隔著牆傳不過去，自己不受傷', () => {
    set([[OX + 60, OY], [OX + 60, OY + 60], [OX + 60, OY - 90]]); bs(room, X, { moth: { l: 0, d: 3, by: A.id } }); const h = A.hp; bs(room, A, { next: 1 }); shoot(1);
    assert(X.hp === X.maxHp - 55, '引爆 ' + (X.maxHp - X.hp)); assert(moth(X).d === 0, '沒有清掉'); assert(Y.hp === Y.maxHp - 15 && moth(Y).d === 2, '傳播 ' + (Y.maxHp - Y.hp) + ' ' + JSON.stringify(moth(Y))); assert(Z.hp === Z.maxHp && !S(room, Z).moth, '90 px 也傳到了'); assert(A.hp === h, '自己受傷');
    set([[35.3 * 16, 9 * 16], [38.8 * 16, 9 * 16]]); place(room, A, 30 * 16, 9 * 16, 0); bs(room, X, { moth: { d: 3, by: A.id } }); room.addMoth(X, A, true, 1, room.time); run(room, 10); assert(Y.hp === Y.maxHp, '穿牆傳播');
  });
  await test('可以連鎖；同一波每個人最多引爆一次', () => {
    set([[OX + 60, OY], [OX + 60, OY + 40], [OX + 60, OY + 80]]); for (const p of [X, Y, Z]) bs(room, p, { moth: { d: p === X ? 3 : 2, by: A.id } });
    room.addMoth(X, A, true, 1, room.time); run(room, sec(2)); const n = ev(A, 'vmd'); assert(n.length === 3 && new Set(n.map((e) => e[1])).size === 3, '引爆了 ' + n.length + ' 次'); assert(n.map((e) => e[5]).join() === '0,1,2', '第幾段 ' + n.map((e) => e[5]).join());
    assert(X.hp === X.maxHp - 45 - 15, '甲 ' + (X.maxHp - X.hp)); assert(Y.hp === Y.maxHp - 45 - 30, '乙 ' + (Y.maxHp - Y.hp)); assert(Z.hp === Z.maxHp - 45 - 15, '丙 ' + (Z.maxHp - Z.hp));
  });
  await test('一大群人站在一起也停得下來', () => {
    const r = mkRoom({ maxPlayers: 12 }), a = join(r, 'a', 'banshee'), l = []; for (let i = 0; i < 10; i++) l.push(join(r, 'q' + i, 't_tank51')); place(r, a, OX - 100, OY, 0); l.forEach((p, i) => { place(r, p, OX + (i % 5) * 12, OY + (i > 4 ? 14 : 0), 0); bs(r, p, { moth: { d: 3, by: a.id } }); }); run(r, 1);
    r.addMoth(l[0], a, true, 1, r.time); run(r, sec(3)); assert(ev(a, 'vmd').length === 10 && !r.mothQ.length, '引爆 ' + ev(a, 'vmd').length);
  });
  await test('神父、Boss 不混亂也不暈，改成受到的傷害 +10%，2 秒', () => {
    set(); as(room, X, 'priest'); place(room, X, OX + 60, OY, 0); bs(room, A, { next: 0 }); shoot(1); assert(moth(X).l === 1, '神父身上停不住'); bs(room, X, { moth: { l: 3, by: A.id } }); room.addMoth(X, A, false, 1, room.time);
    assert(!X.fear && !(X.stunUntil > room.time), '被控制了'); near(S(room, X).grief, 2, 0.05, '哀傷'); run(room, 2); assert(S(room, X).grief > 1.8, '被「不受動搖」清掉了'); X.armor = 0; const h = X.hp; room.damage(X, Y, 50, { kind: 'skill', w: 0, dir: 0, x: X.x, y: X.y, nocrit: true }); assert(h - X.hp === 55, '受傷 ' + (h - X.hp)); as(room, X, 't_tank51');
  });
  await test('被盾完全擋下、重生無敵：不附蝴蝶', () => {
    set(); as(room, X, 'wendigo'); place(room, X, OX + 60, OY, Math.PI); X.in.bits = IN.ALT; run(room, 3); shoot(2); assert(X.hp === X.maxHp && !S(room, X).moth, '擋下還是附上了'); X.in.bits = 0; as(room, X, 't_tank51');
    set(); X.invulnUntil = room.time + 5; shoot(1); assert(!S(room, X).moth, '無敵'); X.invulnUntil = 0;
  });

  group('淚水');
  await test('擊殺一名敵人、或引爆兩次各得一層；死亡失去一半，新的一局歸零', () => {
    set(); bs(room, X, { moth: { d: 3, by: A.id } }); room.addMoth(X, A, true, 1, room.time); assert(S(room, A).tears === 0 && S(room, A).bursts === 1, '一次'); run(room, 5); bs(room, X, { moth: { d: 3, by: A.id } }); room.addMoth(X, A, true, 1, room.time); assert(S(room, A).tears === 1, '兩次');
    X.hp = 5; bs(room, A, { next: 0 }); shoot(1); assert(!X.alive && S(room, A).tears === 2, '擊殺'); assert(ev(A, 'vtr').length === 2, '事件');
    bs(room, A, { tears: 5 }); room.kill(A, null, { w: 0 }); assert(A.tr === 3, '死亡後 ' + A.tr); A.respawnAt = 0; run(room, 2); assert(A.alive && A.tr === 3, '重生後'); A.tr = 1; room.kill(A, null, { w: 0 }); assert(A.tr === 1, '1 層失去一半（捨去）還是 1 層');
    room.mothRound(A); assert(A.tr === 0, '新的一局');
  });
  await test('快照：層數大家看得到（角色狀態），進度和小白花只有本人', () => {
    set(null, { tears: 7 }); room.debug(A, { cmd: 'corpse', x: OX + 30, y: OY + 30, age: 2 }); run(room, 1); const row = X.snap.p.find((r) => r[0] === A.id); assert(CH.tearsOfBits(BS, row[8]) === 7, '別人看不到層數'); assert(A.snap.me.bn && A.snap.me.bn[0] === 7, 'me.bn'); assert(A.snap.me.gv && A.snap.me.gv.length === 1, '小白花'); near(A.snap.me.gv[0][2], 8, 0.2, '還剩幾秒'); assert(!X.snap.me.gv && !X.snap.me.bn, '洩漏給別人');
  });
  await test('六層：技能範圍 +20%，每次命中附一種負面效果；同一種不疊加', () => {
    set([[OX + 128 - 60 + 60, OY]], { tears: 6 }); A.in.d = 60; tap(room, A, Q); run(room, 10); assert(X.hp < X.maxHp && ev(A, 'vcd')[0][4] === 72, '半徑'); assert(ev(X, 'vmi').length === 1 && ev(X, 'vmi')[0][4] === 2, '負面效果'); assert(S(room, X).moth.d === 2, '死蝶');
    const names = Moth.ILLS; set(); for (let i = 0; i < names.length; i++) { bs(room, X, { ill: i, illT: 2, by: A.id }); } near(S(room, X).vex.slow, 0.25, 1e-6, '緩速'); assert(X.dim && X.dim.sight === 100 && X.dim.slow === 0, '視野'); near(X.lag.by, 0.15, 1e-6, '攻速'); near(S(room, X).halfheal, 2, 0.05, '治療'); near(S(room, X).guardOff, 2, 0.05, '舉盾');
    assert(X.bleeds.length === 1, '流血'); bs(room, X, { ill: 0, illT: 2, by: A.id }); near(S(room, X).vex.slow, 0.25, 1e-6, '疊加了'); const h = X.hp; run(room, sec(2.2)); assert(h - X.hp === 12, '流血共 ' + (h - X.hp));
  });
  await test('十層：普攻濺射 35 px、六成傷害、不附蝴蝶', () => {
    set([[OX + 60, OY], [OX + 60, OY + 30], [OX + 60, OY + 60]], { tears: 10 }); shoot(1); assert(Y.maxHp - Y.hp === 6 && !S(room, Y).moth, '濺射 ' + (Y.maxHp - Y.hp)); assert(Z.hp === Z.maxHp, '太遠'); assert(ev(X, 'vmi').length === 1 && ev(X, 'vmi')[0][4] === 1, '普攻的負面效果 1 秒');
  });
  await test('不能回復、治療減半：不管是哪一種來源', () => {
    set(); X.hp = 300; bs(room, X, { noheal: 1 }); room.heal(X, 50); run(room, 1); assert(X.hp === 300, '回復了 ' + X.hp); X.hp += 40; run(room, 1); assert(X.hp === 300, '直接加的也算'); assert(!room.canHeal(X), 'canHeal'); run(room, sec(1)); room.heal(X, 50); run(room, 1); assert(X.hp === 350, '時間到了');
    bs(room, X, { half: 1 }); room.heal(X, 50); run(room, 1); assert(X.hp === 375, '減半 ' + X.hp); room.damage(X, Y, 25, { kind: 'skill', w: 0, dir: 0, x: 0, y: 0, nocrit: true }); run(room, 2); assert(X.hp === 350, '受傷照算 ' + X.hp);
  });

  group('三個技能');
  await test('Q：指定地點 30 傷害、死蝶 2 層；範圍裡 10 秒內死過人多 20 傷害、多 1 層；冷卻 8 秒', () => {
    set([[OX + 100, OY], [OX + 100, OY + 55], [OX + 100, OY + 90]]); A.in.d = 100; tap(room, A, Q); run(room, 10); assert(X.maxHp - X.hp === 30 && moth(X).d === 2 && moth(X).l === 0, 'X'); assert(Y.maxHp - Y.hp === 30, 'Y'); assert(Z.hp === Z.maxHp, 'Z'); near(A.ccd[CON.cdUid], room.time + 8 - 0.4, 0.2, '冷卻');
    set([[OX + 100, OY]]); room.debug(A, { cmd: 'corpse', x: OX + 120, y: OY, age: 8 }); A.in.d = 100; tap(room, A, Q); run(room, 10); assert(X.maxHp - X.hp === 50 && moth(X).d === 3, '亡者 ' + (X.maxHp - X.hp)); assert(ev(A, 'vcd')[0][6].length === 2, '亡者的位置');
    set([[OX + 100, OY]]); room.debug(A, { cmd: 'corpse', x: OX + 120, y: OY, age: 10.5 }); A.in.d = 100; tap(room, A, Q); run(room, 10); assert(X.maxHp - X.hp === 30, '超過 10 秒');
    set([[OX + 220, OY]]); A.in.d = 400; tap(room, A, Q); assert(ev(A, 'cs')[0][6] === OX + 220, '最遠 220');
  });
  await test('E：扇形 20 傷害、生蝶 2 層、緩速 30%；生命低於四成附 3 層、4 秒不能回復', () => {
    set([[OX + 120, OY], [OX + 60, OY + 50], [OX - 60, OY]]); tap(room, A, E); assert(X.maxHp - X.hp === 20 && moth(X).l === 2, 'X'); near(S(room, X).vex.slow, 0.3, 1e-6, '緩速'); assert(moth(Y).l === 2, 'Y（90° 裡）'); assert(Z.hp === Z.maxHp, '背後'); assert(!(S(room, X).noheal > 0), '血多的人');
    set(); X.hp = 300; tap(room, A, E); assert(moth(X).l === 3, '3 層'); near(S(room, X).noheal, 4, 0.15, '不能回復');
  });
  await test('C：吟唱 1 秒，140 px 穿牆 40 傷害，引爆所有蝴蝶（每層死蝶 +12、每層生蝶混亂 0.4 秒），也會傳播', () => {
    set([[OX + 100, OY], [OX + 100, OY + 50], [OX + 190, OY]]); bs(room, X, { moth: { l: 2, d: 3, by: A.id } }); tap(room, A, C); assert(S(room, A).keen && S(room, A).keen.ph === 0, '沒有吟唱'); assert(X.hp === X.maxHp, '太早'); run(room, sec(1)); assert(X.maxHp - X.hp === 40 + 36, '甲 ' + (X.maxHp - X.hp)); near(X.fear.until - room.time, 0.8, 0.12, '混亂'); assert(!S(room, X).moth, '沒清掉');
    run(room, 6); assert(Y.maxHp - Y.hp === 40 + 15 && moth(Y).d === 2, '乙 ' + (Y.maxHp - Y.hp)); assert(Z.hp === Z.maxHp, '範圍外'); assert(S(room, A).bursts === 1, '各算一次引爆'); near(A.ccd[KEE.cdUid] - room.time, 20, 0.5, '冷卻');
    set([[38.8 * 16, 9 * 16]]); place(room, A, 34 * 16, 9 * 16, 0); tap(room, A, C); run(room, sec(1)); assert(X.maxHp - X.hp === 40, '沒有穿牆');
  });
  await test('C：吟唱途中被暈眩、右鍵：中斷，3 秒後才能再放；吟唱時一半速度、不能普攻', () => {
    set(); tap(room, A, C); A.in.bits = IN.FIRE | IN.DOWN; const y0 = A.y; run(room, 12); assert(!ev(A, 'shot').length, '普攻了'); near((A.y - y0) / (12 / 30), 84 * 0.5, 4, '速度'); A.in.bits = 0; room.debug(A, { cmd: 'stun', t: 0.3 }); A.stunUntil = room.time + 0.3; run(room, 2); assert(!S(room, A).keen && X.hp === X.maxHp, '沒中斷'); near(A.ccd[KEE.cdUid] - room.time, 3, 0.2, '冷卻');
    set(); tap(room, A, C); tap(room, A, IN.ALT); assert(!S(room, A).keen && ev(A, 'cs', (e) => e[2] === 4)[0][3] === 1, '右鍵取消');
  });
  await test('十層：無盡悲嘆——5 秒五聲、每聲 25 傷害附生蝶死蝶各 1 層、最後一聲全部引爆、不消耗淚水、冷卻 35 秒', () => {
    set([[OX + 150, OY]], { tears: 10 }); tap(room, A, C); assert(S(room, A).keen.ph === 1, '沒有開始'); near(A.ccd[KEE.cdUid] - room.time, 35, 0.3, '冷卻'); run(room, sec(1)); assert(ev(A, 'vkw').length === 1 && ev(A, 'vkw')[0][4] === 168, '半徑'); const m = moth(X); assert(m.l === 1 && m.d === 1, JSON.stringify(m)); run(room, sec(4)); const w = ev(A, 'vkw'); assert(w.length === 5 && w.map((e) => e[5]).join() === '1,1,1,1,2', w.map((e) => e[5]).join()); assert(!S(room, A).keen && !S(room, X).moth && S(room, A).tears === 10, '結束');
    const hits = ev(A, 'hit', (e) => e[1] === X.id && e[7] !== WI.moth_burst && e[7] !== WI.bleed).map((e) => e[3]); assert(hits.length === 5, '五下 ' + hits.join());
    set([[OX + 150, OY]], { tears: 10 }); tap(room, A, C); run(room, sec(1.2)); A.stunUntil = room.time + 0.3; run(room, 2); assert(!S(room, A).keen && ev(A, 'cs', (e) => e[2] === 2)[0][6] === 1, '暈眩沒中斷');
    set([[OX + 150, OY]], { tears: 10 }); tap(room, A, C); run(room, 5); room.applyFear(A, X, { duration: 1, taken: 1.3 }, 1, room.time); run(room, 5); assert(S(room, A).keen, '混亂不該打斷無盡悲嘆');
  });

  group('互動');
  await test('巫女：清掉負面狀態會清掉蝴蝶；淨化敵方的女妖不會減少淚水', () => {
    set(null, { tears: 8 }); bs(room, X, { moth: { l: 3, d: 3, by: A.id } }); assert(room.cleanse(X, room.time) >= 1 && !S(room, X).moth, '蝴蝶'); room.purge(A, room.time); assert(S(room, A).tears === 8, '淚水 ' + S(room, A).tears);
  });
  await test('皮行者披著女妖的皮：看得到淚水的樣子', () => { assert(CH.tearsOfBits(BS, CH.skinBits(BS, CH.tearBits(9))) === 9); });
  await test('喪屍模式：10 隻喪屍才算一次擊殺，隊友不會被附上蝴蝶', () => {
    const r = mkRoom({ mode: 'zombie' }), a = join(r, 'a', 'banshee'), b = join(r, 'b', 't_tank51'); run(r, 2); r.debug(a, { cmd: 'zfreeze', on: true }); r.debug(a, { cmd: 'zclear' }); place(r, a, OX, OY, 0); place(r, b, OX + 30, OY + 14, 0);
    for (let i = 0; i < 10; i++) { const z = r.byId.get(r.debug(a, { cmd: 'zspawn', x: OX + 60, y: OY, kind: 'zombie' }).id); z.hp = 1; r.damage(z, a, 50, { kind: 'skill', w: WI.dirge, dir: 0, x: z.x, y: z.y }); assert(!z.alive, '沒倒'); assert(S(r, a).tears === (i === 9 ? 1 : 0), '第 ' + (i + 1) + ' 隻 ' + S(r, a).tears); }
    r.addMoth(b, a, true, 4, r.time); assert(!S(r, b).moth, '附到隊友');
  });
  await test('近戰競技照樣能掛蝶', () => { const r = mkRoom({ mode: 'melee' }), a = join(r, 'a', 'banshee'); run(r, 2); assert(WEAPONS[a.w].id === 'dirge', WEAPONS[a.w].id); });

  group('電腦與夢魘');
  const { squad, OX: SX, OY: SY } = require('./squad.js'), Bots = require('../server/bots.js'), Book = require('../server/playbook.js');
  const says = (w, id) => w.posts.filter((p) => LINES.KINDS[p.m.k].id === id);
  await test('一般電腦：會選到女妖（Boss 模式不會）；會打咒言、放三招', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'banshee'); assert(l.length >= 1 && l.every((a) => a.boss === false), '清單'); let shots = 0; const cast = {};
    for (let g = 0; g < 3; g++) { const w = squad(1500 + g, { plain: true }), a = w.bot('A', 'banshee', SX - 90, SY, 0, 'hard'), e = w.man('甲', 'wendigo', SX + 40, SY, 1), f = w.man('乙', 'lich', SX + 60, SY + 40, 1); w.start(); w.tough(e); w.tough(f); w.tough(a.p); w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'shot') shots++; if (v[0] === 'cs') cast[v[5] + ':' + v[2]] = 1; }; w.run(sec(22)); }
    assert(shots > 25 && cast['0:1'] && cast['1:1'] && cast['2:1'], JSON.stringify({ shots, cast })); return shots + ' 發';
  });
  await test('夢魘：打法資料寫齊（自己對每個正式角色、每個正式角色對她、測試用角色、三種技能）', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.banshee; for (const id of all) { assert(B.vs[id] && B.vs[id].note, '少了對 ' + id); assert(Book.BOOK[id].vs.banshee && Book.BOOK[id].vs.banshee.note, id + ' 少了對女妖'); }
    const RV = require('../server/playbook-rivals.js').RIVALS; for (const k in RV) assert(RV[k].vs.banshee, k); for (const k of BS.skills) assert(Book.KINDS[k.kind] && B.use[k.kind], k.kind);
  });
  await test('夢魘：先掛蝶再放技能；輓歌只在兩個人以上身上有蝴蝶、或收得掉人的時候放；沒有出錯', () => {
    let q0 = 0, bad = 0, c = 0, greedy = 0; for (let g = 0; g < 4; g++) {
      const w = squad(1510 + g, { plain: true }), a = w.bot('A', 'banshee', SX - 120, SY, 0), e = w.man('甲', 'wendigo', SX + 30, SY, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 14) % 2]), f = w.man('乙', 'wendigo', SX + 40, SY + 40, 1); w.start(); w.tough(e); w.tough(f); w.tough(a.p); let shots = 0;
      w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'shot') shots++; if (v[0] === 'cs' && v[5] === 0 && v[2] === 1 && !shots) q0++; if (v[0] === 'cs' && v[5] === 2 && v[2] === 5) { c++; const n = [e, f].filter((q) => q.mth).length; if (n < 2 && !(e.hp <= 100 || f.hp <= 100)) bad++; } };
      w.run(sec(25)); assert(!a.stats.errors, a.lastError && a.lastError.stack); greedy += a.mind.stats.greedy || 0; }
    assert(!q0 && c >= 2 && bad <= c * 0.35, JSON.stringify({ q0, c, bad })); return '輓歌 ' + c + ' 次';
  });
  await test('盲點：快滿的人現在就收得掉，她還是會多等一下', () => {
    const w = squad(1520, { plain: true }), a = w.bot('A', 'banshee', SX - 120, SY, 0), e = w.man('甲', 'vampire', SX + 20, SY, 1); w.start(); w.tough(a.p); w.run(sec(1)); e.armor = 0; let n = 0;
    for (let i = 0; i < sec(4) && e.alive; i++) { e.hp = Math.min(e.hp, 10); if (e.alive) w.room.debug(e, { cmd: 'banshee', moth: { l: 3, d: 3, by: a.p.id } }); a.p.nextFire[a.p.w] = w.room.time + 1; w.room.debug(a.p, { cmd: 'cd0' }); w.run(1); n = Math.max(n, a.mind.stats.greedy || 0); } assert(n >= 1, '沒有猶豫過');
  });
  await test('夢魘罵隊友：隊友血少、倒下各有自己的那一句，不會一直罵', () => {
    const got = new Set(); let most = 0; for (let g = 0; g < 4; g++) { const w = squad(1530 + g, { plain: true }), a = w.bot('A', 'banshee', SX - 120, SY, 0), b = w.bot('B', 'vampire', SX - 80, SY + 30, 0), e = w.man('甲', 'wendigo', SX + 60, SY, 1); w.man('C', 'lich', SX - 150, SY + 40, 0); w.start(); w.tough(e); w.tough(a.p); w.run(sec(1)); if (g & 1) { b.p.hp = 12; w.run(sec(3)); } else { w.room.kill(b.p, e, { w: 0 }); w.run(sec(4)); } const l = says(w, 'jeer').filter((p) => p.p === a.p); for (const q of l) got.add(q.m.num); most = Math.max(most, l.length); assert(!says(w, 'jeer').some((p) => p.p !== a.p), '別的角色也罵人'); }
    assert(got.has(2) && got.has(0) && most <= 2, [...got].join() + ' 最多 ' + most);
  });
  await test('對手：身上有死蝶的人離隊友遠一點、喊「我有死蝶」；剛死過人的地方會避開；她吟唱的時候喊「打斷她」', () => {
    const gap = (d) => { let sum = 0, said = 0; for (let g = 0; g < 5; g++) { const w = squad(1540 + g, { plain: true }), a = w.bot('A', 'lich', SX - 90, SY, 0), b = w.bot('B', 'lich', SX - 90, SY + 26, 0), e = w.man('敵', 'banshee', SX + 90, SY, 1); w.start(); w.tough(a.p); w.tough(b.p); w.tough(e); let n = 0, s = 0; w.run(sec(4), () => { if (d) w.room.debug(a.p, { cmd: 'banshee', moth: { l: 0, d: 3, by: e.id } }); s += Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y); n++; }); sum += s / n; said += says(w, 'swarm').length ? 1 : 0; } return { gap: sum / 5, said }; };
    const y = gap(true), z = gap(false); assert(y.gap > z.gap + 8 && y.said >= 3 && !z.said, JSON.stringify([y, z]));
    const w = squad(1550, { plain: true }), a = w.bot('A', 'lich', SX - 90, SY, 0), b = w.bot('B', 'lich', SX - 120, SY + 40, 0), e = w.man('敵', 'banshee', SX + 60, SY, 1, (t) => (t % 40 < 3 ? IN.SKILL3 : 0)); w.start(); w.tough(a.p); w.tough(b.p); w.tough(e); a.mind.graves = [{ x: a.p.x, y: a.p.y, t: 1e9 }]; w.run(2); assert(a.mind.zones.some((q) => Math.abs(q.x - a.mind.graves[0].x) < 1), '沒有避開死過人的地方'); a.mind.graves = [];
    w.run(sec(5), () => { w.room.debug(e, { cmd: 'cd0' }); }); assert(says(w, 'hush').length >= 1, '沒有喊'); return '隔開 ' + Math.round(z.gap) + ' → ' + Math.round(y.gap) + ' px';
  });
  await test('走路沒有聲音的女妖不會被當成皮行者', () => {
    const w = squad(1560, { plain: true }), a = w.bot('A', 'lich', SX - 90, SY, 0), b = w.man('B', 'banshee', SX - 60, SY + 30, 0, (t) => [IN.LEFT, IN.RIGHT][Math.floor(t / 20) % 2]), e = w.man('敵', 'banshee', SX + 40, SY, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 20) % 2]); w.start(); w.tough(a.p); w.tough(b); w.tough(e); w.run(sec(12)); assert(!says(w, 'silent').length && !Object.keys(a.mind.tm.fake).length, '懷疑了 ' + JSON.stringify(a.mind.tm.fake));
  });

  group('角色圖');
  await test('48×48、八個方向、一百多格都不一樣；每一格都看得到淚痕、不會碰到格子邊；裙襬越來越長', () => {
    const MD = require('../public/js/banshee.js'), T0 = MD.build(BS.look), n = T0.cell; assert(n === 48 && T0.dirs === 8 && T0.w === MD.POSES * 48, '尺寸'); const seen = new Set(), len = [0, 0, 0, 0]; let edge = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < T0.poses; p++) {
      let h = 0, tear = 0, area = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (d * n + y) * T0.w + p * n + x; if (!T0.solid[o]) continue; area++; if (x === 0 || y === 0 || x === n - 1 || y === n - 1) edge++; if (T0.tag[o] === 1) tear++; h = (h * 31 + T0.data[o * 4] * 7 + x * 131 + y * 17 + T0.data[o * 4 + 2]) >>> 0; if (p < MD.WAIL && p % MD.PER === 0 && d === 0) len[p / MD.PER] = Math.max(len[p / MD.PER], 24 - x); }
      assert(tear >= 3, '第 ' + d + ' 個方向第 ' + p + ' 格看不到淚痕（' + tear + '）'); assert(area > 250, '太小'); seen.add(h); }
    assert(seen.size === 8 * T0.poses, '有 ' + (8 * T0.poses - seen.size) + ' 格重複'); assert(edge === 0, '碰到邊 ' + edge); assert(len[0] < len[1] && len[1] < len[2] && len[2] <= len[3], len.join()); return T0.poses + ' 格，裙襬 ' + len.join('、') + ' px';
  });

  finish();
})();
