'use strict';
/*
 * PIXEL ARENA - 正式角色「快樂玫瑰」（V0.62）的測試
 *
 * 和 test/v51-banshee.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:rose        RS_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js');
const { Room } = require('../server/room.js');
const test = (n, f) => (process.env.RS_ONLY && n.indexOf(process.env.RS_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index;
const RS = CH.get('happyrose'), TAIL = WEAPONS[WI.bloomtail], [THR, GIG, POP] = RS.skills, B = RS.thrill, CLX = RS.ult;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, R = IN.ULT;

CH.define({ id: 't_tank62', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_gun62', name: '測試槍手', stats: { hp: 900 }, weapons: ['pistol'] });
const OPEN = require('../shared/map.js').create({ id: 't_open62', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); h.fill(36, 6, 37, 12, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open62 = OPEN;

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
const rs = (room, p, d) => room.debug(p, Object.assign({ cmd: 'rose' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 400, OY = 420;

(async () => {
  console.log('PIXEL ARENA 正式角色「快樂玫瑰」測試');
  const room = mkRoom(), A = join(room, '玫瑰', 'happyrose'), X = join(room, '甲', 't_tank62'), Y = join(room, '乙', 't_tank62'), Z = join(room, '丙', 't_tank62');
  const ALL = [A, X, Y, Z];
  function set(pos, o) {
    room.bullets.length = 0; room.corpses.length = 0;
    const far = [[OX + 60, OY], [OX, OY - 300], [OX - 300, OY]]; [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; place(room, p, q[0], q[1], Math.PI); rs(room, p, { clear: 1 }); });
    place(room, A, OX, OY, 0); A.in.d = 60; rs(room, A, Object.assign({ clear: 1, luck: -1 }, o || {})); run(room, 1);
    for (const p of ALL) p.evs.length = 0;
  }
  const bliss = (p) => S(room, p).bliss;
  const give = (p, n, t) => rs(room, p, { bliss: n, by: A.id, t: t || 8 });
  run(room, 2);

  group('設定檔');
  await test('數值照需求：生命 120、移速 +5%、花尾、兩個被動、三個技能、R', () => {
    assert(!RS.test && !RS.npc && CH.allowed('happyrose', false) && CH.visible(false).some((c) => c.id === 'happyrose'), '不是正式角色');
    assert(RS.stats.hp === 120 && RS.stats.speed === 84 && RS.look.tall && RS.look.float && RS.look.head === 'rose', '生命、移速、外觀');
    assert(TAIL.type === 'melee' && TAIL.damage === 28 && TAIL.range === 64 && TAIL.cooldown === 1.1 && TAIL.thrill === 0.3 && TAIL.charOnly === 'happyrose', '花尾');
    assert(RS.supple && B.time === 8 && B.max === 5 && B.need === 3 && B.heal === 0.05 && B.lock === 8 && B.confuse === 10 && B.extra === 3, '被動');
    assert(THR.kind === 'thrust' && THR.cooldown === 9 && THR.range === 130 && THR.damage === 30 && THR.root === 0.6 && THR.stacks === 1 && THR.stacksMore === 2, 'Q');
    assert(GIG.kind === 'giggle' && GIG.cooldown === 14 && GIG.radius === 110 && GIG.damage === 15 && GIG.slow === 0.4 && GIG.slowTime === 2 && GIG.stacks === 1 && GIG.speed === 0.3 && GIG.speedTime === 2, 'E');
    assert(POP.kind === 'pop' && POP.cooldown === 60 && POP.range === 200 && POP.charge === 1.5 && POP.leash === 260 && POP.failCooldown === 10, 'C');
    assert(CLX.kind === 'climax' && CLX.radius === 200 && CLX.damage === 30 && CLX.key === 'R' && CH.ultUnlocked(RS, 0), 'R');
    assert(RS.idx === CH.get('cz_guard').idx + 1 && CH.at(RS.idx) === RS, '新角色要接在清單最後 ' + RS.idx);
  });
  await test('分類表有補：快感、狂喜與戒斷、定身清得掉；法術的分類', () => {
    for (const k of ['bls', 'rapt', 'rroot']) assert(ST.BAD.some((d) => d.key === k), k); assert(ST.BUFF.some((d) => d.key === 'glee'), '移速');
    assert(ROLES.of(RS, 0).main === 'control', '定位');
    assert(ST.MAGIC.weapon.bloomtail === 0 && ST.MAGIC.weapon.bliss_burst === 1 && ST.MAGIC.skill.thrust === 0 && ST.MAGIC.skill.giggle === 1 && ST.MAGIC.skill.pop === 1 && ST.MAGIC.skill.climax === 1, '法術');
  });

  group('柔體');
  await test('遠程普攻打不到：不扣血、不扣護甲、不擊退，送出「彈開」的事件', () => {
    set(); as(room, X, 't_gun62'); place(room, X, OX + 80, OY, Math.PI); A.armor = 40; A.evs.length = 0; const x0 = A.x;
    X.in.bits = IN.FIRE; run(room, 3); X.in.bits = 0; run(room, sec(0.6));
    assert(A.hp === A.maxHp && A.armor === 40, '受傷了 ' + A.hp + ' / ' + A.armor); near(A.x, x0, 0.5, '被擊退'); assert(ev(A, 'jrf').length >= 1, '沒有事件'); as(room, X, 't_tank62');
  });
  await test('遠程普攻的附加效果也沒有：女妖的蝴蝶、巫妖的咒印、食腐者之王的凋零', () => {
    for (const [id, key] of [['banshee', 'mth'], ['lich', 'mk'], ['carrion', 'wt']]) {
      set(); as(room, X, id); place(room, X, OX + 90, OY, Math.PI); X.in.bits = IN.FIRE; run(room, sec(1.6)); X.in.bits = 0; run(room, sec(0.5));
      assert(A.hp === A.maxHp, id + ' 打得到 ' + A.hp); assert(!A[key], id + ' 附上了 ' + key);
    }
    as(room, X, 't_tank62');
  });
  await test('近戰、技能、爆炸照常受傷', () => {
    set([[OX + 16, OY]]); X.in.bits = IN.FIRE; run(room, sec(0.5)); X.in.bits = 0; assert(A.hp < A.maxHp, '近戰打不到');
    set(); room.damage(A, X, 20, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y }); assert(A.hp === A.maxHp - 20, '技能'); room.damage(A, X, 20, { kind: 'explosion', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y }); assert(A.hp === A.maxHp - 40, '爆炸');
    room.damage(A, X, 20, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y }); assert(A.hp === A.maxHp - 40, '子彈');
  });

  group('花尾與快感');
  await test('花尾 28 傷害、64 px；三成機率附上 1 層，不回血', () => {
    set([[OX + 60, OY]], { luck: 1 }); A.hp = 60; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.6));
    assert(X.hp === X.maxHp - 28, '傷害 ' + (X.maxHp - X.hp)); assert(bliss(X) === 1, '快感 ' + bliss(X)); assert(A.hp === 60, '回血了');
    set([[OX + 60, OY]], { luck: 0 }); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.6)); assert(X.hp === X.maxHp - 28 && bliss(X) === 0, '不該附上');
    set([[OX + 90, OY]], { luck: 1 }); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.6)); assert(X.hp === X.maxHp, '90 px 打到了');
    rs(room, A, { luck: -1 }); let n = 0; for (let i = 0; i < 400; i++) { rs(room, X, { clear: 1 }); room.roseWhip(A, X, TAIL, room.time); if (bliss(X)) n++; } assert(n > 85 && n < 160, '機率 ' + n + ' / 400'); return n + ' / 400';
  });
  await test('Q 鑽心之愉：30 傷害、定身 0.6 秒、1 層；已經有快感改成 2 層；回復 5%', () => {
    set([[OX + 100, OY]]); A.hp = 60; tap(room, A, Q); assert(X.hp === X.maxHp - 30, '傷害 ' + (X.maxHp - X.hp)); assert(bliss(X) === 1, '層數'); assert(A.hp === 66, '回復 ' + A.hp);
    near(S(room, X).root, 0.6 - 3 / 30, 0.05, '定身'); const x0 = X.x; X.in.bits = IN.RIGHT; run(room, sec(0.3)); near(X.x, x0, 0.01, '走得動'); run(room, sec(0.5)); assert(X.x > x0 + 4, '定身沒結束'); X.in.bits = 0;
    near(A.ccd[THR.cdUid] - room.time, 9 - 0.9, 0.1, '冷卻'); room.debug(A, { cmd: 'cd0' }); tap(room, A, Q); assert(bliss(X) === 3, '第二下 ' + bliss(X));
    const c = ev(A, 'cs', (e) => e[2] === 1 && e[5] === THR.uid); assert(c.length === 2 && c[0][3] === X.id, '事件');
  });
  await test('Q 只打路徑上第一個人；130 px 外、隔著牆打不到', () => {
    set([[OX + 60, OY], [OX + 100, OY]]); tap(room, A, Q); assert(X.hp === X.maxHp - 30 && Y.hp === Y.maxHp, '打到後面的人');
    set([[OX + 150, OY]]); A.hp = 60; tap(room, A, Q); assert(X.hp === X.maxHp && A.hp === 60 && !bliss(X), '150 px 打到了');
    set([[37.8 * 16 + 20, 9 * 16]]); place(room, A, 34 * 16, 9 * 16, 0); tap(room, A, Q); assert(X.hp === X.maxHp, '穿牆了');
  });
  await test('E 嬉皮笑臉：110 px 內 15 傷害、緩速 40% 兩秒、1 層，穿牆；自己移速 +30%；打中兩個人也只回一次', () => {
    set([[OX + 100, OY], [OX, OY - 100], [OX - 130, OY]]); A.hp = 60; tap(room, A, E);
    assert(X.hp === X.maxHp - 15 && Y.hp === Y.maxHp - 15 && Z.hp === Z.maxHp, '範圍'); assert(bliss(X) === 1 && bliss(Y) === 1 && !bliss(Z), '層數'); assert(A.hp === 66, '回復 ' + A.hp);
    near(S(room, X).vex.slow, 0.4, 0.001, '緩速'); near(X.vex.until - room.time, 2 - 0.1, 0.1, '緩速時間'); near(room.lureMove(A), 1.3, 0.001, '移速'); near(S(room, A).glee, 2 - 0.1, 0.1, '移速時間');
    near(A.snap.me.cm, 1.3, 0.001, '快照的移速'); run(room, sec(2)); near(room.lureMove(A), 1, 0.001, '移速沒結束');
    set([[37.8 * 16 + 20, 9 * 16]]); place(room, A, 35 * 16 - 20, 9 * 16, 0); tap(room, A, E); assert(X.hp === X.maxHp - 15, '隔著牆沒打到');
  });
  await test('快感留 8 秒，再疊重新計時；最多 5 層；頭上的層數在快照裡', () => {
    set(); give(X, 1); run(room, sec(7)); assert(bliss(X) === 1, '太早消失'); room.addBliss(X, A, 1, room.time); run(room, sec(7)); assert(bliss(X) === 2, '沒有重新計時'); run(room, sec(1.2)); assert(!bliss(X), '沒有消失');
    for (let i = 0; i < 8; i++) room.addBliss(X, A, 1, room.time); assert(bliss(X) === 5, '上限 ' + bliss(X)); run(room, 1);
    const row = A.snap.bl.find((r) => r[0] === X.id); assert(row && row[1] === 5 && row[2] > 7 && row[3] === 0, JSON.stringify(A.snap.bl)); assert(ev(A, 'jba').length >= 5, '事件');
  });
  await test('被盾擋下、重生無敵的人不會附上', () => {
    set([[OX + 100, OY]]); X.invulnUntil = room.time + 3; A.hp = 60; tap(room, A, Q); assert(!bliss(X) && X.hp === X.maxHp && A.hp === 60, '無敵的人被附上');
  });

  group('R：狂喜與戒斷');
  await test('附近沒有滿 3 層的人：放不出來，不進冷卻', () => {
    set(); give(X, 2); tap(room, A, R); assert(X.hp === X.maxHp && bliss(X) === 2 && !X.fear, '引爆了'); assert(!(A.ccd[CLX.cdUid] > room.time), '進冷卻了'); assert(ev(A, 'cs', (e) => e[2] === 0 && e[5] === CLX.uid).length === 1, '事件');
  });
  await test('引爆：30 傷害、混亂 10 秒、清空層數；每多一層 +3 秒；不回血、不疊層；穿牆；200 px 外和不滿 3 層的人沒事', () => {
    set([[OX + 100, OY], [OX, OY - 150], [OX - 260, OY]]); give(X, 3); give(Y, 5); give(Z, 5); A.hp = 60; tap(room, A, R, 1);
    assert(X.hp === X.maxHp - 30 && Y.hp === Y.maxHp - 30 && Z.hp === Z.maxHp, '傷害'); assert(!bliss(X) && !bliss(Y) && bliss(Z) === 5, '層數'); assert(A.hp === 60, '回血了');
    near(X.fear.until - room.time, 10 - 2 / 30, 0.05, '3 層的混亂'); near(Y.fear.until - room.time, 16 - 2 / 30, 0.05, '5 層的混亂'); assert(!Z.fear, '太遠的人');
    near(A.ccd[CLX.cdUid] - room.time, CLX.cooldown - 2 / 30, 0.05, '冷卻'); const e = ev(A, 'jbx'); assert(e.length === 2 && e.find((v) => v[1] === Y.id)[5] === 5 && e.find((v) => v[1] === Y.id)[6] === 16, JSON.stringify(e));
    set([[37.8 * 16 + 20, 9 * 16], [OX, OY]]); place(room, A, 35 * 16 - 20, 9 * 16, 0); give(X, 3); give(Y, 2); tap(room, A, R, 1); assert(X.fear && X.hp === X.maxHp - 30, '隔著牆'); assert(!Y.fear && bliss(Y) === 2, '2 層的人');
  });
  await test('被引爆的人 8 秒內不再累積快感，之後可以', () => {
    set([[OX + 100, OY]]); give(X, 3); tap(room, A, R, 1); const t0 = room.time; assert(!room.addBliss(X, A, 1, room.time) && !bliss(X), '鎖住期間疊上了'); room.debug(A, { cmd: 'cd0' }); tap(room, A, Q); assert(!bliss(X) && X.hp < X.maxHp - 30, 'Q 疊上了');
    while (room.time - t0 < 7.8) run(room, 1); assert(!room.addBliss(X, A, 1, room.time), '太早'); run(room, sec(0.4)); assert(room.addBliss(X, A, 1, room.time) && bliss(X) === 1, '8 秒後疊不上');
  });
  await test('狂喜與戒斷：不能放技能、受到的傷害 ×1.3；快照分前半和後半；時間到自己結束', () => {
    set([[OX + 100, OY]]); as(room, X, 'vampire'); place(room, X, OX + 100, OY, Math.PI); give(X, 3); tap(room, A, R, 1); assert(X.fear && S(room, X).rapt > 9.8, '沒有狂喜');
    room.damage(X, A, 20, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: X.x, y: X.y }); assert(X.hp === X.maxHp - 30 - 26, '受傷倍率 ' + (X.maxHp - X.hp));
    const row = () => A.snap.bl.find((r) => r[0] === X.id); run(room, 1); assert(row()[3] === 1, '前半'); assert(X.snap.me.rz[0] > 9 && X.snap.me.rz[1] === 10 && X.snap.me.fe > 9, JSON.stringify(X.snap.me.rz));
    run(room, sec(5.2)); assert(row()[3] === 2, '後半'); run(room, sec(5)); assert(!X.fear && !S(room, X).rapt && !(A.snap.bl || []).some((r) => r[0] === X.id), '沒有結束'); as(room, X, 't_tank62');
  });
  await test('淨化清得掉：快感、狂喜與戒斷（混亂一起）、定身；Boss 只有三成的時間', () => {
    set([[OX + 100, OY]]); give(X, 4); rs(room, X, { root: 5 }); room.calmBad(X, room.time); assert(!bliss(X) && !S(room, X).root, '快感、定身');
    give(X, 3); tap(room, A, R, 1); assert(X.fear && X.rapt, '沒有狂喜'); room.calmBad(X, room.time); run(room, 1); assert(!X.fear && !X.rapt, '清不掉');
    rs(room, X, { rapt: 6 }); room.wipeBad(X, ST.BAD.find((d) => d.key === 'rapt'), room.time); assert(!X.fear && !X.rapt, '只清狂喜的時候混亂還在');
    X.bo = 1; const t = room.rapture(X, A, 3, room.time); X.bo = 0; near(t, 3, 0.001, 'Boss'); room.calmBad(X, room.time);
  });

  group('C：小腦袋瓜要爆炸嘍');
  await test('準心要指著 200 px 內、滿 3 層的敵人才放得出來；放不出來不進冷卻', () => {
    set([[OX + 100, OY], [OX + 230, OY]]); A.in.d = 100; give(X, 2); give(Y, 5); tap(room, A, C); assert(!A.swl && !(A.ccd[POP.cdUid] > room.time), '放出來了'); assert(ev(A, 'cs', (e) => e[2] === 0 && e[5] === POP.uid).length === 1, '事件');
    give(X, 3); A.in.aim = Math.PI / 2; tap(room, A, C); assert(!A.swl, '準心沒指著也放出來了');
  });
  await test('蓄力 1.5 秒：可以慢慢走、不能攻擊；時間到目標直接死亡，擊殺算她的；冷卻 60 秒；回復 5%', () => {
    set([[OX + 100, OY]]); A.in.d = 100; give(X, 3); A.hp = 60; A.in.bits = C; run(room, 2); A.in.bits = 0; assert(A.swl && A.swl.q === X.id, '沒有開始');
    run(room, 1); assert(A.snap.p.find((r) => r[0] === A.id)[7] === ACT.SWELL || S(room, A).act === ACT.SWELL, '動作'); const sw = A.snap.sw && A.snap.sw[0]; assert(sw && sw[0] === A.id && sw[1] === X.id && sw[3] === 1.5, JSON.stringify(A.snap.sw)); assert(X.snap.sw && X.snap.sw[0][1] === X.id, '目標自己也看得到');
    const x0 = A.x; A.in.bits = IN.LEFT | IN.FIRE; run(room, sec(0.5)); const v = (x0 - A.x) / 0.5; near(v, 84 * 0.5, 4, '移速'); assert(X.hp === X.maxHp, '蓄力中打得到人'); A.in.bits = 0;
    const k0 = A.kills; run(room, sec(1.1)); assert(!X.alive, '沒死'); assert(A.kills === k0 + 1, '擊殺'); near(A.ccd[POP.cdUid] - room.time, 60 - 1.7, 0.2, '冷卻'); assert(A.hp === 66, '回復 ' + A.hp);
    const e = ev(A, 'jpp'); assert(e.length === 1 && e[0][1] === X.id && e[0][5] === 1 && e[0][6] === 0, JSON.stringify(e)); assert(ev(Y, 'jpp').length === 1, '遠處的人也收得到');
  });
  await test('中斷：自己被暈眩、被抓住、被擊殺；冷卻改成 10 秒', () => {
    for (const how of ['stun', 'grab', 'kill']) {
      set([[OX + 100, OY]]); A.in.d = 100; give(X, 3); tap(room, A, C); assert(A.swl, how + '：沒有開始');
      if (how === 'stun') A.stunUntil = room.time + 1; else if (how === 'grab') room.interrupt(A, room.time); else room.damage(A, X, 999, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y });
      run(room, 2); assert(!A.swl, how + '：沒有中斷'); near(A.ccd[POP.cdUid] - room.time, 10, 0.2, how + ' 的冷卻'); run(room, sec(1.6)); assert(X.alive, how + '：目標還是死了');
      assert(ev(Y, 'cs', (e) => e[2] === 4 && e[5] === POP.uid).length + ev(A, 'cs', (e) => e[2] === 4 && e[5] === POP.uid).length >= 1, how + ' 的事件');
    }
  });
  await test('中斷：目標的快感被清掉、掉到 3 層以下，或跑出 260 px；混亂不會中斷', () => {
    set([[OX + 100, OY]]); A.in.d = 100; give(X, 3); tap(room, A, C); room.calmBad(X, room.time); run(room, 2); assert(!A.swl && X.alive, '淨化'); near(A.ccd[POP.cdUid] - room.time, 10, 0.2, '冷卻');
    set([[OX + 100, OY]]); A.in.d = 100; give(X, 3, 1); tap(room, A, C); run(room, sec(1.2)); assert(!A.swl && X.alive, '快感過期'); assert(ev(A, 'cs', (e) => e[2] === 4 && e[3] === 3).length === 1, '原因');
    set([[OX + 190, OY]]); A.in.d = 190; give(X, 3); tap(room, A, C); assert(A.swl, '190 px 放不出來'); room.debug(X, { cmd: 'tp', x: OX + 280, y: OY }); run(room, 2); assert(!A.swl && X.alive, '太遠'); assert(ev(A, 'cs', (e) => e[2] === 4 && e[3] === 4).length === 1, '原因');
    set([[OX + 100, OY]]); A.in.d = 100; give(X, 3); tap(room, A, C); rs(room, A, { rapt: 3 }); run(room, sec(1.6)); assert(!X.alive, '混亂中斷了');
  });
  await test('保命被動照常生效：狼之時刻的「熱身完畢」擋下來；杜拉罕沒有頭', () => {
    set([[OX + 100, OY]]); as(room, X, 'wolf'); place(room, X, OX + 100, OY, Math.PI); A.in.d = 100; give(X, 3); tap(room, A, C); run(room, sec(1.6));
    assert(X.alive && X.hp === Math.round(X.maxHp * 0.1) && !bliss(X), '熱身完畢 ' + X.hp); assert(ev(A, 'jpp')[0][5] === 0, '事件'); near(A.ccd[POP.cdUid] - room.time, 60 - 1.7, 0.2, '成功施放照樣是 60 秒');
    set([[OX + 100, OY]]); as(room, X, 'dullahan'); place(room, X, OX + 100, OY, Math.PI); A.in.d = 100; give(X, 3); tap(room, A, C); run(room, sec(1.6)); assert(!X.alive && ev(A, 'jpp')[0][6] === 1, '杜拉罕'); as(room, X, 't_tank62');
  });

  group('電腦與夢魘');
  const { squad, OX: SX, OY: SY } = require('./squad.js'), Bots = require('../server/bots.js'), Book = require('../server/playbook.js'), Rivals = require('../server/playbook-rivals.js'), LINES = require('../shared/lines.js');
  const says = (w, id) => w.posts.filter((p) => LINES.KINDS[p.m.k].id === id);
  await test('一般電腦：會選到快樂玫瑰（Boss 模式不會）；會甩尾、放 Q、E，滿層了會放 C 或 R', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'happyrose'); assert(l.length >= 1 && l.every((a) => a.boss === false), '清單'); let swings = 0; const cast = {};
    for (let g = 0; g < 3; g++) { const w = squad(1600 + g, { plain: true }), a = w.bot('A', 'happyrose', SX - 70, SY, 0, 'hard'), e = w.man('甲', 'wendigo', SX + 20, SY, 1), f = w.man('乙', 'lich', SX + 40, SY + 40, 1); w.start(); w.tough(e); w.tough(f); w.tough(a.p); w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'sw') swings++; if (v[0] === 'cs') cast[v[4] + ':' + v[2]] = 1; }; w.run(sec(24), () => { if (w.room.tick % 150 === 0) for (const q of [e, f]) if (q.alive) w.room.debug(q, { cmd: 'rose', bliss: 3, by: a.p.id, t: 6 }); }); }
    assert(swings > 8 && cast['0:1'] && cast['1:1'] && (cast['2:5'] || cast['4:1']), JSON.stringify({ swings, cast })); return swings + ' 下';
  });
  await test('夢魘：打法資料寫齊（自己對每個正式角色、每個正式角色對她、測試用角色、四種技能）', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.happyrose; assert(B && B.style && B.combos.length, '沒有打法');
    for (const id of all) { assert(B.vs[id] && B.vs[id].note && Math.abs(B.vs[id].edge) <= 1, '少了對 ' + id); assert(Book.BOOK[id].vs.happyrose && Book.BOOK[id].vs.happyrose.note, id + ' 少了對快樂玫瑰'); }
    for (const k in Rivals.RIVALS) assert(Array.isArray(Rivals.RIVALS[k].vs.happyrose), k + ' 少了對快樂玫瑰');
    for (const k of [THR, GIG, POP, CLX]) { const s = Book.about(k); assert(s && s.shape && s.max > 0 && Number.isFinite(s.dmg), k.kind + ' ' + JSON.stringify(s)); }
  });
  await test('夢魘自己用：先把快感疊上去；只有一個人滿了用 C，兩個人滿了按 R', () => {
    let stacked = 0, pops = 0, bursts = 0, early = 0;
    for (let g = 0; g < 4; g++) {
      const w = squad(1620 + g, { plain: true }), a = w.bot('A', 'happyrose', SX - 80, SY, 0), e = w.man('甲', 't_tank62', SX + 30, SY, 1), f = w.man('乙', 't_tank62', SX + 50, SY + 50, 1); w.start(); w.tough(a.p);
      w.on = (v) => { if (v[1] !== a.p.id && v[2] !== a.p.id) return; if (v[0] === 'jba') stacked++; if (v[0] === 'cs' && v[1] === a.p.id && v[4] === 2 && v[2] === 5) pops++; if (v[0] === 'cs' && v[1] === a.p.id && v[4] === 4 && v[2] === 1) bursts++; if (v[0] === 'cs' && v[1] === a.p.id && v[4] === 4 && v[2] === 0) early++; };
      w.run(sec(6)); if (g < 2) { w.room.debug(e, { cmd: 'rose', bliss: 4, by: a.p.id, t: 9 }); w.room.debug(f, { cmd: 'rose', clear: 1 }); } else { for (const q of [e, f]) { w.room.debug(q, { cmd: 'tp', x: a.p.x + 60, y: a.p.y + (q === e ? -30 : 30) }); w.room.debug(q, { cmd: 'rose', bliss: 4, by: a.p.id, t: 9 }); } }
      w.room.debug(a.p, { cmd: 'cd0' }); w.run(sec(5));
    }
    assert(stacked >= 6, '沒有疊快感 ' + stacked); assert(pops >= 1, '一個人滿了沒有用 C'); assert(bursts >= 1, '兩個人滿了沒有按 R'); assert(early <= 2, '沒有人滿層就一直按 R：' + early); return '疊 ' + stacked + ' 次、C ' + pops + '、R ' + bursts;
  });
  await test('夢魘對手：身上兩層就拉開距離；頭在脹的時候往外跑；她蓄力的時候喊「打斷她」', () => {
    const gap = (n) => { let sum = 0; for (let g = 0; g < 4; g++) { const w = squad(1640 + g, { plain: true }), a = w.bot('A', 'wendigo', SX - 60, SY, 0), e = w.man('敵', 'happyrose', SX + 30, SY, 1); w.start(); w.tough(a.p); w.tough(e); let s = 0, c = 0; w.run(sec(4), () => { if (n) w.room.debug(a.p, { cmd: 'rose', bliss: n, by: e.id, t: 9 }); if (w.room.tick % 3 === 0 && c++ >= 0 && w.room.time > 0) { s += Math.hypot(a.p.x - e.x, a.p.y - e.y); } }); sum += s / c; } return sum / 4; };
    const y = gap(2), z = gap(0); assert(y > z + 25, '兩層 ' + Math.round(y) + '、沒有 ' + Math.round(z));
    let tg = null; const w = squad(1650, { plain: true }), a = w.bot('A', 'lich', SX - 110, SY, 0), b = w.bot('B', 'lich', SX - 130, SY + 40, 0), e = w.man('敵', 'happyrose', SX + 20, SY, 1, (t, m) => (tg ? [t % 8 < 3 ? IN.SKILL3 : 0, Math.atan2(tg.y - m.p.y, tg.x - m.p.x), Math.hypot(tg.x - m.p.x, tg.y - m.p.y)] : 0)); tg = a.p; w.start(); w.tough(a.p); w.tough(b.p); w.tough(e);
    let run = 0; w.run(sec(6), () => { w.room.debug(a.p, { cmd: 'rose', bliss: 3, by: e.id, t: 9 }); w.room.debug(e, { cmd: 'cd0' }); a.p.hp = a.p.maxHp; run = Math.max(run, a.mind.stats.popRun || 0); });
    assert(run > 0, '頭在脹沒有跑'); assert(says(w, 'hush').length >= 1, '沒有喊'); return '隔開 ' + Math.round(z) + ' → ' + Math.round(y) + ' px';
  });
  await test('夢魘對手：拿槍的角色不對她開槍，改用技能打她', () => {
    let shots = 0, skills = 0, hurt = 0;
    for (let g = 0; g < 3; g++) { const w = squad(1660 + g, { plain: true }), a = w.bot('A', 'lich', SX - 120, SY, 0), e = w.man('敵', 'happyrose', SX + 40, SY, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 20) % 2]); w.start(); w.tough(a.p); const h0 = 5000; e.maxHp = e.hp = h0; w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'shot') shots++; if (v[0] === 'cs' && v[2] === 1) skills++; }; w.run(sec(14)); hurt += h0 - e.hp; }
    assert(shots <= 6, '還在對她開槍：' + shots + ' 發'); assert(skills >= 3 && hurt > 0, '沒有改用技能 ' + skills + '／' + hurt); return '技能 ' + skills + ' 次、開槍 ' + shots + ' 發';
  });

  group('角色圖');
  await test('48×48、八個方向、每一格都不一樣；每一格都看得到兩顆眼睛、花心、藤尾和軟刺，不會碰到格子邊', () => {
    const MD = require('../public/js/rose.js'), T0 = MD.build(RS.look), n = T0.cell; assert(n === 48 && T0.dirs === 8 && T0.poses === 33 && T0.w === MD.POSES * 48 && T0.ax === 24 && T0.ay === 24, '尺寸'); const seen = new Set(); let edge = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < T0.poses; p++) {
      let h = 0, area = 0; const tag = [0, 0, 0, 0, 0, 0]; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (d * n + y) * T0.w + p * n + x; if (!T0.solid[o]) continue; area++; if (x === 0 || y === 0 || x === n - 1 || y === n - 1) edge++; tag[T0.tag[o]]++; h = (h * 31 + T0.data[o * 4] * 7 + T0.data[o * 4 + 1] * 3 + x * 131 + y * 17) >>> 0; }
      assert(tag[1] >= 3, '第 ' + d + ' 個方向第 ' + p + ' 格看不到眼睛（' + tag[1] + '）'); assert(tag[3] >= 4 && tag[4] > 120 && tag[5] > 30 && tag[2] >= 4, '第 ' + d + ' 個方向第 ' + p + ' 格少了東西 ' + tag.join()); assert(area > 350, '太小'); seen.add(h); }
    assert(seen.size === 8 * T0.poses, '有 ' + (8 * T0.poses - seen.size) + ' 格重複'); assert(edge === 0, '碰到邊 ' + edge); return 8 * T0.poses + ' 格';
  });

  finish();
})();
