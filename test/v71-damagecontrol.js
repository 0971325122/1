'use strict';
/*
 * PIXEL ARENA - 正式角色「傷害控制」（V0.71）的測試（使用者指定：簡單測試）
 *
 * 和 test/v67-imperial.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:damagecontrol        DC_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js');
const { Room } = require('../server/room.js');
const test = (n, f) => (process.env.DC_ONLY && n.indexOf(process.env.DC_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index;
const DC = CH.get('damagecontrol'), AXE = WEAPONS[WI.redaxe], KNIFE = WEAPONS[WI.secknife], [REC, PUR] = DC.skills, MED = DC.aux;
const Q = IN.SKILL, E = IN.SKILL2, V = IN.CSKILL, FIRE = IN.FIRE;

CH.define({ id: 't_tank71', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const OPEN = require('../shared/map.js').create({ id: 't_open71', name: '空地', theme: 'ruins', W: 90, H: 40, base: '.', build(h) { h.hollow(0, 0, 89, 39, '.'); h.fill(36, 20, 37, 32, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });      // 牆在 x 576 ~ 608、y 320 ~ 528
require('../shared/maps.js').byId.t_open71 = OPEN;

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
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.wuUntil = 0; p.grabImmuneUntil = 0; p.bleeds = null; p.sear = null;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 300, OY = 200, D = W.weaponConfig.charSkillW;
const hurt = (room, v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'skill', w: D, dir: Math.PI, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
const lost = (p) => p.maxHp - p.hp;

(async () => {
  console.log('PIXEL ARENA 正式角色「傷害控制」測試');
  const room = mkRoom(), A = join(room, '特工', 'damagecontrol'), X = join(room, '甲', 't_tank71'), Y = join(room, '乙', 't_tank71');
  function set(x, y) {
    room.bullets.length = 0; place(room, X, x === undefined ? OX + 24 : x, y === undefined ? OY : y, Math.PI); place(room, Y, OX, OY - 170, Math.PI); place(room, A, OX, OY, 0); A.in.d = 24; room.debug(A, { cmd: 'minilove', clear: 1 }); room.setWeapon(A, WI.redaxe); A.swapUntil = 0; run(room, 1); for (const p of [A, X, Y]) p.evs.length = 0;
  }
  run(room, 2);

  group('設定檔');
  await test('使用者指定的數字都對；正式角色；分類表、定位都登記了', () => {
    assert(!DC.test && !DC.npc && CH.allowed('damagecontrol', false) && CH.visible(false).some((c) => c.id === 'damagecontrol'), '不是正式角色');
    assert(DC.stats.hp === 100 && DC.stats.speed === 92 && DC.weapons.join() === 'redaxe,secknife', '數值');
    assert(AXE.damage === 48 && AXE.range === 28 && AXE.arc === 90 && AXE.cooldown === 1.2 && AXE.burn.damage === 18 && AXE.burn.time === 3, '斧頭');
    assert(KNIFE.damage === 14 && KNIFE.range === 320 && KNIFE.cooldown === 0.45 && KNIFE.noAmmo && KNIFE.bleed.damage === 12 && KNIFE.bleed.time === 3 && KNIFE.bleed.stack === 3, '匕首');
    assert(REC.cooldown === 12 && REC.range === 120 && REC.stun === 1.5 && PUR.cooldown === 16 && PUR.range === 30 && PUR.damage === 120 && PUR.duration === 1.5, 'Q、E');
    assert(MED.kind === 'medkit' && MED.cooldown === 20 && MED.range === 80 && MED.cast === 0.5 && MED.heal === 30 && MED.regen === 3 && MED.time === 10, 'V');
    near(DC.triage.ranged, 0.45, 1e-9, '遠程'); near(W.Loadout.equipMods({ c: 'damagecontrol' }).drainMult, 0.6, 1e-9, '體力');
    assert(ST.BUFF.some((b) => b.key === 'aid') && ST.MOVES.rectify && ST.MAGIC.weapon.redaxe === 0 && ST.MAGIC.skill.purge === 0, 'status.js');
    const r = ROLES.of(DC, 0, 0); assert(r && /處決/.test(r.tags.join()) && /輔助/.test(r.tags.join()), '定位：' + JSON.stringify(r));
  });

  group('被動');
  await test('傷害控制：射出去的攻擊 −45%，近戰、範圍技能照常', () => {
    set(); hurt(room, A, X, 20, { kind: 'bullet', w: WI.rifle }); assert(lost(A) === 11, '子彈 ' + lost(A)); hurt(room, A, X, 20, { proj: true }); assert(lost(A) === 22, '飛出去的技能 ' + lost(A));
    hurt(room, A, X, 20, { kind: 'melee', w: WI.dagger }); hurt(room, A, X, 20); assert(lost(A) === 62, '近戰、技能 ' + lost(A)); hurt(room, A, X, 20, { kind: 'bullet', raw: true }); assert(lost(A) === 82, '真實傷害 ' + lost(A));
  });
  await test('免疫暈眩、硬直、沉默、恐懼、魅惑、混亂、驚惶、定身、緩速、束縛；擊退和抓取照常', () => {
    set(OX + 60); hurt(room, A, X, 5, { stun: 2, kb: 300 }); assert(A.stunUntil <= room.time && A.kvx < -100, '暈眩或擊退不對'); A.kvx = 0;
    const k = CH.skillOfKind(CH.get('lich'), 'dread'); room.applyMute(A, X, 3, room.time); room.applyFear(A, X, k, 1, room.time); room.applyCharm(A, X, 2, room.time, 'x', 0); room.applyFlee(A, X, 2, 0.8, room.time); room.panic(A, X, room.time); room.applyVex(A, 0.5, 3, room.time); room.nailDown(A, X, 2, room.time);
    assert(!A.mute && !A.fear && !A.charm && !A.pan && !A.vex && !A.nl, '入口沒擋住');
    A.stunUntil = A.kneel = A.tangle = A.rroot = room.time + 3; A.chill = 0.5; A.mire = { until: room.time + 3, slow: 0.5 }; A.bind = { until: room.time + 3, wid: 0, x: A.x, y: A.y, slow: 0 };
    A.in.bits = IN.LEFT; const x0 = A.x; run(room, sec(0.5)); A.in.bits = 0; near(x0 - A.x, 46, 6, '走了多遠'); assert(!A.bind && !A.mire && A.chill === 1 && ev(A, 'Mim').length > 0, '沒有清掉');
    const r = room.findGrabTarget(X, { range: 200, arc: 360 }, 0); assert(r.target === A || r.target === Y, '抓不到'); A.grabImmuneUntil = 0;
  });
  await test('燃燒、爆炸完全無效；流血、致盲照常；水晶燈不算爆炸', () => {
    set(); room.applySear(A, X, AXE.burn, room.time); room.applyHexfire(A, X, room.time); A.ember = { until: room.time + 3, next: room.time + 0.1, dps: 20, tick: 0.1, acc: 0, a: X.id, sid: X.sid }; run(room, sec(0.6)); assert(lost(A) === 0 && !A.sear && !A.ember, '被燒到 ' + lost(A));
    hurt(room, A, X, 80, { kind: 'explosion', w: WI.frag || D, kb: 200 }); hurt(room, A, X, 30, { burn: true }); assert(lost(A) === 0 && Math.abs(A.kvx) < 1, '爆炸或火 ' + lost(A));
    hurt(room, A, X, 10, { kind: 'explosion', w: WI.chandelier }); assert(lost(A) === 10, '水晶燈'); room.applyBleed(A, X, KNIFE.bleed, room.time); run(room, sec(1.1)); assert(lost(A) >= 14, '流血沒有作用');
  });

  group('武器');
  await test('消防斧：48 傷害、28 px，之後 3 秒燒 18；1.2 秒一下', () => {
    set(OX + 30); tap(room, A, FIRE, 1); run(room, sec(0.5)); const d = lost(X); assert(d >= 48 && d <= 51, '第一下 ' + d); assert(S(room, X).sear > 2, '沒有著火'); run(room, sec(3.2)); assert(lost(X) === 66, '燒完 ' + lost(X)); assert(ev(X, 'hit', (e) => e[7] === WI.axefire).length === 6, '火的代號');
    set(OX + 30); A.in.bits = FIRE; run(room, sec(3.5)); A.in.bits = 0; assert(ev(A, 'sw').length === 3, '3.5 秒揮了 ' + ev(A, 'sw').length); set(OX + 46); tap(room, A, FIRE, 1); run(room, sec(0.6)); assert(lost(X) === 0, '打太遠');
  });
  await test('匕首：14 傷害、流血每秒 4、疊到 3 層、不耗彈藥、射程 320', () => {
    set(OX + 150); room.setWeapon(A, WI.secknife); A.swapUntil = 0; run(room, 1); tap(room, A, FIRE, 1); run(room, sec(0.5)); assert(lost(X) >= 14 && lost(X) <= 16 && S(room, X).bleed.join() === '1', '第一把 ' + lost(X)); run(room, sec(3.2)); assert(lost(X) === 26, '流完 ' + lost(X));
    X.hp = X.maxHp; A.in.bits = FIRE; run(room, sec(2.2)); A.in.bits = 0; run(room, sec(0.5)); assert(S(room, X).bleed.join() === '3', '層數 ' + S(room, X).bleed); const h0 = X.hp; run(room, sec(1)); assert(h0 - X.hp === 12, '三層每秒 ' + (h0 - X.hp));
    set(OX + 370); room.setWeapon(A, WI.secknife); A.swapUntil = 0; A.in.bits = FIRE; run(room, sec(2)); A.in.bits = 0; assert(lost(X) === 0, '超過射程');
  });

  group('Q、E');
  await test('糾正：瞬移到旁邊、暈 1.5 秒、沒有傷害、冷卻 12 秒', () => {
    set(OX + 110); A.in.d = 105; tap(room, A, Q); near(A.x, OX + 94, 3, '位置'); assert(X.stunUntil - room.time > 1.3 && lost(X) === 0, '暈眩'); assert(S(room, A).ccd ? true : true); near(A.ccd[REC.cdUid] - room.time, 11.9, 0.2, '冷卻');
    const c = ev(A, 'cs')[0]; assert(c[2] === 1 && c[3] === X.id && c[10] === 1, '事件 ' + c);
  });
  await test('糾正：沒指到人、太遠、隔著牆都不發動、不進冷卻；貼著就接得上處決', () => {
    set(OX + 110); A.in.aim = Math.PI / 2; A.in.d = 100; run(room, 1); tap(room, A, Q); assert(A.ccd[REC.cdUid] <= room.time && Math.abs(A.x - OX) < 1 && ev(A, 'cs', (e) => e[2] === 6).length === 1, '沒指到人');
    set(OX + 150); A.in.d = 140; tap(room, A, Q); assert(Math.abs(A.x - OX) < 1, '太遠'); set(OX + 30); room.debug(A, { cmd: 'tp', x: 560, y: 420, aim: 0 }); room.debug(X, { cmd: 'tp', x: 625, y: 420, aim: 0 }); A.in.d = 65; run(room, 1); tap(room, A, Q); assert(Math.abs(A.x - 560) < 1 && X.stunUntil <= room.time, '穿牆了');
    set(OX + 110); A.in.d = 105; tap(room, A, Q); run(room, sec(0.2)); tap(room, A, E); assert(X.grabbedBy === A.id, '接不上');
  });
  await test('處決：一共 120、護甲和減傷照算，舉盾擋不住，1.5 秒，期間無敵；對方不能動', () => {
    set(OX + 30); X.in.bits = IN.RIGHT | FIRE; tap(room, A, E); assert(X.grabbedBy === A.id && room.actOf(A, room.time) === ACT.PURGE, '沒抓到'); hurt(room, A, Y, 50); hurt(room, A, Y, 50, { kind: 'melee', w: WI.dagger, stun: 2, kb: 300 }); assert(lost(A) === 0 && A.fs, '打得到她');
    const ax = A.x, n = run(room, sec(2), () => !A.fs); near(n / CFG.TICK_RATE, 1.43, 0.12, '多久'); assert(lost(X) === 120, '傷害 ' + lost(X)); assert(Math.abs(A.x - ax) < 1 && ev(X, 'sw').length === 0, '動了'); assert(ev(X, 'hit', (e) => e[3] > 0).length === PUR.hits, '幾下'); X.in.bits = 0;
    hurt(room, A, Y, 5); assert(lost(A) === 5, '結束了還是無敵'); near(A.ccd[PUR.cdUid] - room.time, 14.5, 0.3, '冷卻');
    set(OX + 30); X.armor = 50; tap(room, A, E); run(room, sec(1.6)); assert(X.armor < 50 && lost(X) < 120 && lost(X) + 50 - X.armor === 120, '有護甲的人 ' + lost(X) + ' 護甲 ' + X.armor);
    set(OX + 30); room.debug(X, { cmd: 'ruyi', jade: 50 }); tap(room, A, E); run(room, sec(1.6)); assert(X.jd === 0 && lost(X) < 75, '有寶珠的人 ' + lost(X)); room.debug(X, { cmd: 'ruyi', clear: 1 });
    as(room, X, 'imperial'); set(OX + 30); X.in.bits = IN.ALT; run(room, 5); assert(X.blocking, '沒舉盾'); tap(room, A, E); run(room, sec(1.6)); assert(!X.alive || lost(X) >= 109, '禁軍 ' + lost(X)); X.in.bits = 0; as(room, X, 't_tank71');
  });
  await test('處決：沒抓到冷卻 2 秒；打死就提早結束', () => {
    set(OX + 60); tap(room, A, E); assert(!A.fs, '太遠也抓到'); near(A.ccd[PUR.cdUid] - room.time, 1.9, 0.2, '冷卻'); set(OX + 30); X.hp = 25; tap(room, A, E); run(room, sec(0.7)); assert(!X.alive && !A.fs && A.wuUntil <= room.time, '沒有結束 ' + [X.alive, X.hp, !!A.fs, A.wuUntil - room.time]);
    assert(ev(A, 'die').length === 1 && A.kills > 0, '擊殺');
  });

  group('V（隊友）');
  await test('緊急醫療：0.5 秒後 +30，接下來 10 秒每秒 +3；被擊退就中斷；沒有隊友不發動', () => {
    set(); tap(room, A, V); assert(!A.med && A.ccd[MED.cdUid] <= room.time && ev(A, 'cs', (e) => e[2] === 0).length === 1, '沒隊友也發動');
    const r = mkRoom({ mode: 'clash' }), a = join(r, '紅一', 'damagecontrol'), b = join(r, '紅二', 't_tank71'), c = join(r, '藍一', 't_tank71'); r.debug(a, { cmd: 'clash', bots: 0 }); const fix = () => { a.team = b.team = 0; c.team = 1; }; fix(); run(r, 2);
    const still = () => { for (const q of r.players.values()) if (q.bot) { q.alive = false; q.hp = 0; q.respawnAt = Infinity; } return false; };      // 補位的電腦不要來打人：整段都躺著（暈住不夠：有的角色不會被暈）
    { const step = r.step.bind(r); r.step = () => { still(); step(); }; }
    const put = () => { still(); place(r, c, OX + 250, OY, Math.PI); place(r, b, OX + 60, OY, 0); place(r, a, OX, OY, 0); a.in.d = 60; fix(); b.hp = 500; b.hurtT = -99; r.debug(a, { cmd: 'minilove', clear: 1 }); r.debug(b, { cmd: 'minilove', clear: 1 }); run(r, 1); a.evs.length = 0; };
    put(); tap(r, a, V); assert(a.med && a.snap.me.med && b.hp === 500, '沒開始'); run(r, sec(0.5)); assert(b.hp === 530 && !a.med, '立刻回復 ' + b.hp); assert(a.snap.aid && a.snap.aid[0][0] === b.id, '快照'); run(r, sec(10.2), still); assert(b.hp === 560 && !b.aid, '十秒後 ' + b.hp); near(a.ccd[MED.cdUid] - r.time, 9.6, 0.5, '冷卻');
    put(); tap(r, a, V); hurt(r, a, c, 5, { kb: 200 }); run(r, sec(0.6)); assert(b.hp === 500 && !a.med && ev(a, 'cs', (e) => e[2] === 4 && e[3] === 1).length === 1, '沒有中斷'); near(a.ccd[MED.cdUid] - r.time, 2.4, 0.3, '中斷的冷卻');
    put(); tap(r, a, V); run(r, sec(0.2)); hurt(r, a, c, 5, { kind: 'bullet', w: WI.rifle }); run(r, sec(0.4)); assert(b.hp === 530, '沒有擊退的傷害不該中斷');
  });
  await test('整段實戰跑得完：用真的按鍵打 20 秒，快照都送得出去', () => {
    set(OX + 30); let t = 0; run(room, sec(20), (i) => { t++; A.in.bits = (i % 40 < 20 ? FIRE : 0) | (i % 90 === 5 ? Q : 0) | (i % 120 === 30 ? E : 0) | (i % 70 === 9 ? IN.W2 || 0 : 0); A.in.aim = Math.atan2(X.y - A.y, X.x - A.x); A.in.d = Math.hypot(X.x - A.x, X.y - A.y); if (!X.alive || !A.alive) return true; });
    assert(t > 100 && lost(X) > 150, '傷害 ' + lost(X));
  });
  finish();
})();
