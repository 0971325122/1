'use strict';
/*
 * PIXEL ARENA - 正式角色「禁軍」（V0.67）的測試（使用者指定：簡單測試）
 *
 * 和 test/v66-lunar.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:imperial        IG_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js');
const { Room } = require('../server/room.js');
const test = (n, f) => (process.env.IG_ONLY && n.indexOf(process.env.IG_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index;
const IG = CH.get('imperial'), MC = WEAPONS[WI.dragonmace], [BAS, RUS, RAG] = IG.skills, WP = IG.warplate;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, ALT = IN.ALT, FIRE = IN.FIRE;

CH.define({ id: 't_tank67', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const OPEN = require('../shared/map.js').create({ id: 't_open67', name: '空地', theme: 'ruins', W: 90, H: 40, base: '.', build(h) { h.hollow(0, 0, 89, 39, '.'); h.fill(36, 20, 37, 32, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });      // 牆在 x 576 ~ 608、y 320 ~ 528
require('../shared/maps.js').byId.t_open67 = OPEN;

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
const ig = (room, p, d) => room.debug(p, Object.assign({ cmd: 'imperial' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 300, OY = 200;
const hurt = (room, v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'skill', w: W.weaponConfig.charSkillW, dir: Math.PI, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
const lost = (p) => p.maxHp - p.hp;

(async () => {
  console.log('PIXEL ARENA 正式角色「禁軍」測試');
  const room = mkRoom(), A = join(room, '禁軍', 'imperial'), X = join(room, '甲', 't_tank67'), Y = join(room, '乙', 't_tank67'), Z = join(room, '丙', 't_tank67');
  function set(pos) {
    room.bullets.length = 0; room.spears.length = 0; room.globs.length = 0; room.missiles.length = 0;
    const far = [[OX + 30, OY], [OX, OY - 170], [OX - 250, OY]]; [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; place(room, p, q[0], q[1], Math.PI); });
    place(room, A, OX, OY, 0); A.in.d = 60; ig(room, A, { clear: 1 }); run(room, 1);
    for (const p of [A, X, Y, Z]) p.evs.length = 0;
  }
  run(room, 2);

  group('設定檔');
  await test('數值照需求', () => {
    assert(!IG.test && !IG.npc && CH.allowed('imperial', false) && CH.visible(false).some((c) => c.id === 'imperial'), '不是正式角色');
    assert(IG.idx === CH.get('lunarknight').idx + 1, '新角色要接在清單最後');
    assert(IG.stats.hp === 110 && IG.stats.speed === 68 && IG.look.tall && WP.cap === 15 && WP.pull === 80, '生命、移速、被動');
    assert(MC.damage === 42 && MC.range === 38 && MC.arc === 90 && MC.cooldown === 1 && MC.sunder > 0 && MC.shield && MC.braceArc === 180 && MC.braceMoveMult === 0.6, '武器');
    assert(BAS.cooldown === 16 && BAS.duration === 5 && BAS.arc === 240 && BAS.moveMult === 1 && BAS.bashDamage === 25 && BAS.bashRange === 30 && BAS.bashArc === 180 && BAS.bashCooldown === 0.6 && BAS.bashStun === 0.2 && BAS.range === 200 && BAS.dashTime === 0.25, 'Q');
    assert(RUS.cooldown === 18 && RUS.charge === 1.5 && RUS.cancelCooldown === 1 && RUS.breakCooldown === 5 && RUS.range === 240 && RUS.damage === 60 && RUS.stun === 1.2 && RUS.wallDamage === 25 && RUS.wallStun === 0.8 && RUS.blastRadius === 50 && RUS.blastDamage === 25 && RUS.maxHold === undefined, 'E');
    assert(RAG.cooldown === 45 && RAG.duration === 7 && RAG.speed === 104 && RAG.taken === 0.7 && RAG.damageAdd === 6 && RAG.attackSpeed === 1.3 && RAG.force === 1.5 && RAG.hitStun === 0.3, 'C');
    const r = ROLES.of(IG, 0, 0); assert(r.main === 'tank' && ['重甲', '盾衛', '破陣者'].every((t) => r.tags.indexOf(t) >= 0), '定位');
    assert(ST.BUFF.some((d) => d.key === 'blw') && ST.BUFF.some((d) => d.key === 'rag') && ST.MOVES.onrush === 1 && ST.MAGIC.weapon.dragonmace === 0, '登記');
  });

  group('禁軍重甲');
  await test('一下最多 15；低於 15 照算；真實傷害、直接擊殺照原本', () => {
    set(); hurt(room, A, X, 120); assert(lost(A) === 15, '120 → ' + lost(A)); run(room, 1); assert(ev(A, 'Icp').length === 1, '沒有送火花');
    A.hp = A.maxHp; hurt(room, A, X, 9); assert(lost(A) === 9, '9 → ' + lost(A));
    A.hp = A.maxHp; hurt(room, A, X, 80, { pure: true }); assert(lost(A) === 15, '固定傷害：' + lost(A));
    A.hp = A.maxHp; hurt(room, A, X, 80, { raw: true, pure: true, pierce: true }); assert(lost(A) === 80, '真實傷害：' + lost(A));
    A.hp = A.maxHp; room.slay(A, X, { w: W.weaponConfig.charSkillW, dir: 0 }); assert(!A.alive, '直接擊殺沒有用');
  });
  await test('流血每一跳分開算', () => {
    set(); room.applyBleed(A, X, { bleedDps: 40, bleedTime: 2, bleedTick: 0.5 }, room.time); const s = []; let h = A.hp;
    run(room, sec(2.2), () => { if (A.hp < h) { s.push(h - A.hp); h = A.hp; } }); assert(s.length === 4 && s.every((n) => n === 15), '每一跳：' + s.join());
  });
  await test('先壓到 15，護甲再吸收', () => { set(); A.armor = 50; hurt(room, A, X, 100); assert(lost(A) + (50 - A.armor) === 15 && A.armor < 50, lost(A) + '／' + A.armor); });

  group('盾');
  const shoot = (from, w, ang, n) => { const id = room.nextBulletId++, g = WEAPONS[w]; room.bullets.push({ id, o: from.id, osid: from.sid, w, x: from.x, y: from.y, vx: Math.cos(ang) * g.bulletSpeed, vy: Math.sin(ang) * g.bulletSpeed, ang, dist: 0, max: g.range, shot: id, rw: 0, crit: false, nocrit: true }); run(room, n || 30); };
  await test('正面擋下子彈和近戰普攻；技能、爆炸擋不住（壓到 15）', () => {
    set([[OX + 120, OY]]); A.in.bits = ALT; run(room, 2); assert(A.blocking, '沒有舉盾'); shoot(X, WI.rifle, Math.PI); assert(lost(A) === 0 && ev(A, 'Ibk').length === 1, '子彈：' + lost(A));
    hurt(room, A, X, 60, { kind: 'melee', w: WI.katana, dir: Math.PI }); assert(lost(A) === 0, '近戰');
    hurt(room, A, X, 60, { kind: 'melee', w: WI.katana, dir: 0 }); assert(lost(A) === 15, '背後的近戰'); A.hp = A.maxHp;
    hurt(room, A, X, 60); assert(lost(A) === 15, '技能'); A.hp = A.maxHp; hurt(room, A, X, 60, { kind: 'explosion' }); assert(lost(A) === 15, '爆炸');
  });
  await test('牽引：背後來的、從旁邊飛過的都轉彎打在盾上；超過 80 px、沒舉盾、隔著牆不會', () => {
    set([[OX - 120, OY], [OX + 200, OY + 60]]); A.in.bits = ALT; run(room, 2); shoot(X, WI.rifle, 0); assert(lost(A) === 0 && ev(A, 'Ibd').length === 1 && ev(A, 'Ibk').length === 1, '背後：' + lost(A) + ' ' + ev(A, 'Ibd').length);
    set([[OX - 150, OY + 60], [OX + 150, OY + 60]]); A.in.bits = ALT; run(room, 2); shoot(X, WI.rifle, 0); assert(lost(Y) === 0 && lost(A) === 0 && ev(A, 'Ibd').length === 1, '射向別人的：' + lost(Y));
    set([[OX - 150, OY + 90], [OX + 150, OY + 90]]); A.in.bits = ALT; run(room, 2); shoot(X, WI.rifle, 0); assert(lost(Y) > 0 && ev(A, 'Ibd').length === 0, '太遠的不該拉');
    set([[OX - 150, OY + 60], [OX + 150, OY + 60]]); shoot(X, WI.rifle, 0); assert(lost(Y) > 0, '沒舉盾不該拉');
  });
  await test('貫穿的血矛停在盾上；長戟被擋下、落在盾前；長槍（真實傷害）不受牽引', () => {
    set([[OX - 150, OY + 50], [OX + 150, OY + 50]]); A.in.bits = ALT; run(room, 2); shoot(X, WI.clotspear, 0); assert(lost(Y) === 0 && lost(A) === 0 && !room.bullets.length, '血矛：' + lost(Y) + '／' + lost(A));
    as(room, X, 'wendigo'); set([[OX - 130, OY + 50], [OX + 190, OY + 50]]); A.in.bits = ALT; X.in.aim = 0; X.in.d = 300; run(room, 2); tap(room, X, Q); let y0 = 0; run(room, sec(2), () => { const s = room.spears[0]; if (s && s.ph === 2) { y0 = Math.hypot(s.x - A.x, s.y - A.y); return true; } });
    assert(lost(Y) === 0 && y0 > 0 && y0 < 16 && lost(A) <= 15, '長戟：' + [lost(Y), y0, lost(A)].join());
    as(room, X, 't_tank67'); as(room, X, 'lunarknight'); set([[OX - 150, OY + 50], [OX + 150, OY + 50]]); X.in.aim = 0; A.in.bits = ALT; X.in.bits = C; run(room, sec(0.6)); X.in.bits = 0; run(room, sec(0.5)); assert(lost(Y) === 150 && lost(A) === 0, '長槍：' + lost(Y)); as(room, X, 't_tank67');
  });
  await test('舉盾移速 ×0.6、不能揮鐧', () => { set(); A.in.bits = ALT | FIRE; run(room, 5); assert(!A.swing && A.blocking, '舉盾時揮出去了'); near(room.modsOf(A, room.time).mult, 0.6 * 0.85, 0.01, '移速'); });

  group('鐧');
  await test('42 傷害、無視格檔並破防、擊退', () => {
    as(room, X, 'wendigo'); set([[OX + 30, OY]]); X.in.aim = Math.PI; X.in.bits = ALT; run(room, 2); assert(X.blocking, '對手沒有舉盾'); tap(room, A, FIRE, 1); run(room, sec(0.5));
    assert(lost(X) === 42, '傷害：' + lost(X)); assert(!X.blocking && ev(A, 'gk').length === 1, '沒有破防'); as(room, X, 't_tank67');
    set([[OX + 30, OY]]); tap(room, A, FIRE, 1); run(room, sec(0.8)); assert(X.x > OX + 60, '擊退：' + (X.x - OX - 30));
  });

  group('Q 牢不可破');
  await test('混亂、沉默、恐懼時放得出來並清掉；暈眩時不行', () => {
    set(); room.applyMute(A, X, 5, room.time); room.applyFear(A, X, { duration: 5, taken: 1.3 }, 1, room.time); A.bleeds = null; tap(room, A, Q); assert(S(room, A).ward > 4 && !A.mute && !A.fear, '沒放出來或沒清掉');
    set(); A.stunUntil = room.time + 1; tap(room, A, Q); assert(S(room, A).ward === 0, '暈眩時放出來了');
  });
  await test('盾自動舉著、240°、不減速；5 秒後結束', () => {
    set([[OX + 300, OY]]); tap(room, A, Q); run(room, 3); assert(A.blocking, '沒有自動舉盾'); near(room.modsOf(A, room.time).mult, 0.85, 0.01, '移速');
    hurt(room, A, X, 60, { kind: 'melee', w: WI.katana, dir: Math.PI + 110 * Math.PI / 180 }); assert(lost(A) === 0, '110° 擋不住'); hurt(room, A, X, 60, { kind: 'melee', w: WI.katana, dir: Math.PI + 130 * Math.PI / 180 }); assert(lost(A) === 15, '130° 不該擋住');
    run(room, sec(5)); assert(!A.blocking && S(room, A).ward === 0, '沒有結束');
  });
  await test('左鍵改成盾擊：25 傷害、0.6 秒一下、暈眩 0.2 秒', () => {
    set([[OX + 24, OY]]); tap(room, A, Q); let st = 0; A.in.bits = FIRE; run(room, sec(0.45), () => { st = Math.max(st, X.stunUntil - room.time); }); assert(lost(X) === 25 && st > 0.1 && st <= 0.21, '盾擊：' + lost(X) + '、' + st);
    room.debug(X, { cmd: 'tp', x: OX + 24, y: OY, aim: Math.PI }); X.kvx = 0; run(room, sec(0.45)); assert(lost(X) === 50, '第二下：' + lost(X));
  });

  group('E 長驅直入');
  await test('沒蓄滿放開 = 取消，冷卻 1 秒；右鍵也是', () => {
    set(); A.in.bits = E; run(room, sec(1)); A.in.bits = 0; run(room, 2); assert(S(room, A).rush === -1 && A.snap.me.cds[1] > 0.8 && A.snap.me.cds[1] <= 1, '冷卻：' + A.snap.me.cds[1]);
    set(); A.in.bits = E; run(room, sec(2)); A.in.bits = E | ALT; run(room, 2); assert(S(room, A).rush === -1 && A.snap.me.cds[1] <= 1, '右鍵取消'); A.in.bits = 0; run(room, 2);
  });
  await test('蓄力的 1.5 秒打不斷；蓄滿之後可以一直按著，被暈眩就中斷（冷卻 5 秒）', () => {
    set([[OX, OY + 200]]); A.in.bits = E; run(room, sec(0.5)); hurt(room, A, X, 5, { stun: 1, kb: 300 }); room.applyMute(A, X, 1, room.time); run(room, sec(0.5)); assert(S(room, A).rush === 0 && Math.abs(A.x - OX) < 1, '蓄力被打斷');
    run(room, sec(5)); assert(S(room, A).rush === 1 && A.snap.p.find((r) => r[0] === A.id)[7] === ACT.RHOLD, '沒有一直瞄準'); hurt(room, A, X, 5, { stun: 1 }); run(room, 2); assert(S(room, A).rush === -1 && A.snap.me.cds[1] > 4.5, '沒有中斷'); A.in.bits = 0; run(room, 2);
  });
  await test('衝 240 px：掃到的每個人 60 傷害、無視格檔、暈眩；到底砸地 25；途中打不斷', () => {
    as(room, Y, 'wendigo'); set([[OX + 90, OY + 10], [OX + 150, OY - 12], [OX + 262, OY + 42]]); Y.in.bits = ALT; A.in.bits = E; run(room, sec(1.6)); A.in.bits = 0; let st = 0; run(room, sec(0.45)); hurt(room, A, Z, 5, { stun: 1, kb: 400 });
    run(room, sec(1.4), () => { st = Math.max(st, X.stunUntil - room.time); }); near(A.x, OX + 240, 3, '衝多遠'); assert(lost(X) >= 60 && lost(Y) >= 60 && lost(Z) >= 25, [lost(X), lost(Y), lost(Z)].join()); assert(st > 0.5, '暈眩：' + st); assert(ev(A, 'cs', (e) => e[2] === 8).length === 1 && A.snap.me.cds[1] > 15, '砸地、冷卻'); as(room, Y, 't_tank67');
  });
  await test('貼著人衝出去：掃中時停一下，不會往回走、座標不會壞掉', () => {
    set([[OX + 14, OY]]); A.in.bits = E; run(room, sec(1.6)); A.in.bits = 0; let last = A.x, back = 0; run(room, sec(1.6), () => { if (!(A.x === A.x)) back = 99; if (A.x < last - 0.01) back++; last = A.x; }); assert(!back, '往回走：' + back); near(A.x, OX + 240, 3, '衝多遠'); assert(lost(X) >= 60, '傷害');
  });
  await test('被擊飛的人撞到牆：再受 25、再暈 0.8 秒；前面有牆就提早砸下', () => {
    set([[545, 420]]); room.debug(A, { cmd: 'tp', x: 430, y: 420, aim: 0 }); A.in.bits = E; run(room, sec(1.6)); A.in.bits = 0; let st = 0; run(room, sec(1.5), () => { st = Math.max(st, X.stunUntil - room.time); });
    assert(A.x < 576 && A.x > 540, '停在牆前：' + A.x); assert(ev(A, 'wk').length === 1 && lost(X) >= 85, '撞牆：' + lost(X)); assert(st > 1.5, '暈眩：' + st);
  });

  group('C 熱血沸騰');
  await test('移速 104、受傷先壓再 −30%、傷害 +6、攻速 +30%、附加暈眩', () => {
    set([[OX + 30, OY]]); tap(room, A, C); assert(S(room, A).rage > 6.5, '沒有發動'); run(room, sec(0.3)); near(room.modsOf(A, room.time).mult * CFG.BASE_SPEED, 104, 0.5, '移速');
    hurt(room, A, X, 200); assert(lost(A) === 11, '受傷：' + lost(A)); let st = 0; tap(room, A, FIRE, 1); run(room, sec(0.5), () => { st = Math.max(st, X.stunUntil - room.time); }); assert(lost(X) === 48 && st > 0.2 && st <= 0.31, '鐧：' + lost(X) + '、' + st);
    near(room.attackCd(A, MC), 1 / 1.3, 0.001, '攻速'); run(room, sec(7)); assert(S(room, A).rage === 0, '沒有結束'); near(room.modsOf(A, room.time).mult * CFG.BASE_SPEED, 68, 0.5, '結束後的移速');
  });

  group('隊友');
  await test('Q 指著隊友：0.25 秒衝到他面前；中間有牆就原地；射向隊友的子彈被拉走', () => {
    const r2 = mkRoom({ mode: 'clash' }); const a = join(r2, '紅一', 'imperial'), b = join(r2, '紅二', 't_tank67'), c = join(r2, '藍一', 't_tank67'); a.team = b.team = 1; c.team = 2; run(r2, 2); r2.setupMap && 0;
    const put = (bx, by, cx, cy) => { place(r2, b, bx, by, 0); place(r2, c, cx, cy, Math.PI); place(r2, a, OX, OY, Math.atan2(by - OY, bx - OX)); a.in.d = Math.hypot(bx - OX, by - OY); a.team = b.team = 1; c.team = 2; run(r2, 1); a.evs.length = 0; };
    put(OX + 150, OY, OX + 400, OY); a.in.bits = Q; run(r2, 2); a.in.bits = 0; assert(S(r2, a).wardRun, '沒有衝過去'); run(r2, sec(0.3)); near(a.x, OX + 172, 4, '站的位置'); assert(a.blocking, '盾沒舉著');
    const g = WEAPONS[WI.rifle], id = r2.nextBulletId++; r2.bullets.push({ id, o: c.id, osid: c.sid, w: WI.rifle, x: c.x, y: c.y, vx: -g.bulletSpeed, vy: 0, ang: Math.PI, dist: 0, max: g.range, shot: id, rw: 0, nocrit: true }); run(r2, 20); assert(lost(b) === 0 && lost(a) === 0, '隊友受傷');
    put(OX + 390, OY + 200, 900, 100); r2.debug(a, { cmd: 'tp', x: 540, y: 400, aim: 0 }); r2.debug(b, { cmd: 'tp', x: 640, y: 400, aim: 0 }); a.in.aim = 0; a.in.d = 100; run(r2, 1); a.in.bits = Q; run(r2, 2); a.in.bits = 0; run(r2, sec(0.3)); near(a.x, 540, 3, '隔著牆衝過去了'); assert(S(r2, a).ward > 0, '原地也要開');
  });
  finish();
})();
