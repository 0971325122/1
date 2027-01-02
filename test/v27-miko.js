'use strict';
/*
 * PIXEL ARENA - 正式角色「巫女」（V0.27）的測試
 *
 * 和 test/v21-yulefiend.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 「有沒有洩漏」是看伺服器真的送給每一位玩家的封包。
 *
 *   執行： npm run test:miko
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const ST = require('../shared/status.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const { WEAPONS, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE;
const MK = CH.get('miko'), GO = WEAPONS[WI.gohei], SH = WEAPONS[WI.shide];
const [KAG, KEK, HAR] = MK.sets.list[0].skills, [HOM, MUG, SAN] = MK.sets.list[1].skills;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, X = IN.SWAP;

CH.define({ id: 't_tank27', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_gun27', name: '測試槍', stats: { hp: 900 }, weapons: ['rifle'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (p.log) p.log(m); if (m.e) for (const e of m.e) p.evs.push(e); }, disconnect() {} };
  const p = room.addPlayer(sock, name, Object.assign({ loadout: null }, o || {}));
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
const sockEmit = (p) => (n, m) => { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (m.e) for (const e of m.e) p.evs.push(e); };
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === id) : null);
const sxOf = (p, id) => { const r = p.snap && p.snap.sx ? p.snap.sx.find((x) => x[0] === id) : null; return CH.lureOf(r ? r[1] : 0); };
const as = (room, p, id) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); };

(async () => {
  console.log('PIXEL ARENA 正式角色「巫女」測試');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '巫女'), B = join(room, '乙', { rk: 'kb' }), D = join(room, '丙', { rk: 'kd' });
  // 空曠的測試地圖（960 × 640，中間什麼都沒有）：結界和三千大世界的半徑大，對戰地圖上找不到這麼大的空地
  const BASE = room.map, OPEN = require('../shared/map.js').create({ id: 't_open27', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
  const useMap = (m) => { room.map = m; room.setupMap(); };
  useMap(OPEN);
  const OX = 400, OY = 320;
  as(room, A, 'miko'); as(room, B, 't_tank27'); as(room, D, 't_tank27');
  const miko = (p, d) => room.debug(p, Object.assign({ cmd: 'miko' }, d));
  const M = (p) => room.debug(p, { cmd: 'state' }).miko;
  const clearEv = () => { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; };
  // A 朝右；B、D 離 A 幾 px。set = 第幾套技能組
  function setup(b, d, set, ofr) {
    place(room, A, OX, OY, 0); place(room, B, OX + (b === undefined ? 190 : b), OY, Math.PI); place(room, D, OX + (d === undefined ? 190 : d), OY + 60, Math.PI);
    B.armor = 0; D.armor = 0; A.armor = 0;
    room.boxes = []; room.stacks = []; room.nights = []; room.zones = []; room.smokes = []; room.grenades = []; room.bullets = [];
    room.wards = []; room.flames = []; room.scars = []; room.worlds = [];
    if (set) { A.gi = 1; room.syncSkills(A); }
    A.ofr = ofr || 0;
    run(room, 1); clearEv();
  }
  const back = (ids) => { for (const [p, id] of ids) as(room, p, id); };

  group('設定檔');
  await test('正式角色、數值照需求：生命 100、移速 +5%、御幣、三個被動、兩套技能共用冷卻', async () => {
    assert(!MK.test && !MK.npc && CH.allowed('miko', false), '不是正式角色');
    assert(MK.stats.hp === 100 && MK.stats.speed === 84, '生命或移速不對');
    assert(GO.damage === 18 && GO.cooldown === 0.5 && GO.range === 44 && GO.arc === 110 && GO.shide.count === 5 && SH.range === 160 && SH.damage === 8, '御幣');
    assert(MK.offering.max === 10 && MK.sense.range === 160 && MK.sense.summon === 1.3 && MK.hell.burnDamage === 9 && MK.hell.burnTime === 3, '被動');
    assert(MK.sets.shared && MK.sets.swap === 0.4 && [HOM, MUG, SAN].every((k, i) => k.cdUid === [KAG, KEK, HAR][i].uid), '共用冷卻');
  });
  await test('六個技能的數字照需求', async () => {
    assert(KAG.cooldown === 14 && KAG.duration === 3 && KAG.moveMult === 0.7 && KAG.ansHeal === 30, '神樂');
    assert(KEK.cooldown === 20 && KEK.range === 200 && KEK.talismans === 8 && KEK.fly === 0.6 && KEK.radius === 95 && KEK.duration === 4 && KEK.ansDuration === 6 && KEK.hp === 120 && KEK.damage === 12 && KEK.smash === 40, '尊神之名');
    assert(HAR.cooldown === 40 && HAR.charge === 1 && HAR.radius === 130 && HAR.ansRadius === 180 && HAR.damage === 40 && HAR.per === 10 && HAR.damageMax === 90 && HAR.big === 100, '清淨事祓');
    assert(HOM.cooldown === 10 && HOM.range === 110 && HOM.arc === 100 && HOM.damage === 35 && HOM.burnTime === 4 && HOM.ansBurnTime === 6 && HOM.burnDps === 10, '森羅炎象');
    assert(MUG.cooldown === 22 && MUG.duration === 5 && MUG.ansDuration === 7 && MUG.every === 0.5 && MUG.damage === 25 && MUG.rangeAdd === 16 && MUG.moveMult === 1.15 && MUG.scarTime === 1 && MUG.scarDamage === 6 && MUG.scarEvery === 0.5, '天殺殺無我');
    assert(SAN.cooldown === 60 && SAN.radius === 120 && SAN.warn === 0.8 && SAN.charge === 3 && SAN.slash1 === 30 && SAN.slash2 === 30 && SAN.slash3 === 60 && SAN.ansSlash3 === 80 && SAN.heavySlow === 0.5, '三千大世界');
  });
  await test('分類表：每一筆的欄位在玩家身上都存在、清單在房間裡都存在', async () => {
    for (const d of ST.BAD.concat(ST.BUFF, ST.STACK)) assert(d.key in A, '玩家身上沒有欄位 ' + d.key);
    for (const g of ST.GROUND) assert(Array.isArray(room[g.list]), '房間沒有清單 ' + g.list);
    for (const id of Object.keys(ST.SUMMON)) assert(CH.has(id) || CH.list.some((c) => c.id === id), '沒有這個角色 ' + id);
  });

  group('御幣與供奉');
  await test('打中 18、距離 44；第三下散出五張紙垂，每張 8，飛 160 px', async () => {
    setup(40, 150); D.y = OY + 0; D.x = OX + 150; B.x = OX + 40;
    A.in.bits = IN.FIRE;
    let hits = 0;
    run(room, sec(1.7), () => { B.x = OX + 40; B.y = OY; B.kvx = B.kvy = 0; D.x = OX + 150; D.y = OY; D.kvx = 0; });
    A.in.bits = 0; run(room, sec(0.6));
    hits = ev(A, 'hit', (e) => e[1] === B.id && e[7] === WI.gohei);
    assert(hits.length >= 3 && hits.every((e) => e[3] === 18), '御幣 ' + JSON.stringify(hits.map((e) => e[3])));
    const shots = ev(A, 'shot', (e) => e[2] === WI.shide);
    assert(shots.length === 1 && shots[0][5].length === 10 && shots[0][6] === 3, '紙垂 ' + JSON.stringify(shots));
    const sh = ev(A, 'hit', (e) => e[7] === WI.shide);
    assert(sh.length >= 1 && sh.every((e) => e[3] === 8), '紙垂的傷害 ' + JSON.stringify(sh.map((e) => e[3])));
  });
  await test('一次揮擊最多 1 層供奉（打中兩個人、紙垂也命中還是 1 層），最多 10 層，死亡後歸零', async () => {
    setup(30, 30); D.y = OY + 10;
    const hold = () => { B.x = OX + 30; B.y = OY; D.x = OX + 30; D.y = OY + 12; B.hp = D.hp = 900; B.kvx = B.kvy = D.kvx = D.kvy = 0; };
    A.in.bits = IN.FIRE;
    run(room, 5, hold); assert(M(A).ofr === 1, '第一下 ' + M(A).ofr);
    run(room, sec(1.1), hold); assert(M(A).ofr === 3, '三下 ' + M(A).ofr);
    run(room, sec(5), hold);
    A.in.bits = 0; run(room, 3);
    assert(M(A).ofr === 10 && A.snap.me.of === 10 && sxOf(B, A.id).torii, '滿層 ' + M(A).ofr);
    room.damage(A, B, 999, { kind: 'melee', w: 0, dir: 0, x: A.x, y: A.y, pure: true }); run(room, 1);
    assert(!A.alive && A.ofr === 0, '死亡後沒有歸零');
  });
  await test('和魂的普攻不會燃燒；荒魂 3 秒共 9、不疊加', async () => {
    setup(30); tap(room, A, IN.FIRE, 2); run(room, 10); assert(!B.scorch, '和魂也燃燒了');
    setup(30, undefined, 1); tap(room, A, IN.FIRE, 2); run(room, 6);
    assert(B.scorch && sxOf(A, B.id).scorch, '沒有燃燒');
    run(room, sec(3.3));
    const b = ev(A, 'hit', (e) => e[7] === WI.hellfire);
    assert(b.reduce((s, e) => s + e[3], 0) === 9 && !B.scorch, '燃燒 ' + JSON.stringify(b.map((e) => e[3])));
  });
  await test('切換 0.4 秒：X 按下就換組，這段時間不能攻擊、不能放技能；供奉不變', async () => {
    setup(30, undefined, 0, 6);
    A.in.bits = X; run(room, 1); A.in.bits = IN.FIRE; run(room, sec(0.3));
    assert(A.gi === 1 && !ev(A, 'sw').length && M(A).ofr === 6, '切換中還是揮得出去');
    assert((rowOf(B, A.id)[7] || 0) === ACT.TURN, '沒有切換的動作');
    run(room, sec(0.3)); assert(ev(A, 'sw').length >= 1, '切換完還是不能攻擊');
  });

  group('神樂');
  await test('立刻清掉負面狀態，3 秒內新中的也清掉；速度 70%；不能攻擊', async () => {
    setup();
    room.debug(A, { cmd: 'mute', t: 5 }); room.debug(A, { cmd: 'flee', t: 3, by: B.id }); A.abj = { until: room.time + 3, slow: 0.25, next: 1e9, by: B.id, bysid: B.sid, tick: 1, acc: 0, dps: 1 }; A.flashUntil = room.time + 3;
    tap(room, A, Q, 2);
    assert(M(A).dn > 0 && !A.mute && !A.charm && !A.abj && !A.flashUntil, '沒有清掉');
    assert(ev(A, 'mcl')[0][2] >= 4, '清掉幾種 ' + JSON.stringify(ev(A, 'mcl')));
    room.debug(A, { cmd: 'mute', t: 5 }); A.stunUntil = room.time + 2; miko(A, { scorch: 1, by: B.id }); run(room, 1);
    assert(!A.mute && !A.stunUntil && !A.scorch, '新中的沒有清掉');
    near(A.snap.me.cm, 0.7, 0.001, '速度');
    A.in.bits = IN.FIRE | IN.RIGHT; const x0 = A.x; run(room, sec(1)); near(A.x - x0, 84 * 0.7, 4, '一秒走多遠'); assert(!ev(A, 'sw').length, '跳舞時還能攻擊');
    A.in.bits = 0; run(room, sec(2.2)); assert(!M(A).dn && ev(A, 'cs', (e) => e[2] === 2).length === 1, '沒有結束');
    near(A.ccd[KAG.cdUid] - room.time, 14 - 3.3, 0.3, '冷卻');
  });
  await test('暈眩時不能放；混亂、被釘住時可以；被抓住會中斷；神明回應共回復 30 並用掉供奉', async () => {
    setup(); room.debug(A, { cmd: 'stun', t: 0.6 }); A.stunUntil = room.time + 0.6; tap(room, A, Q, 2); assert(!M(A).dn, '暈眩時放出來了');
    setup(); A.fear = { until: room.time + 5, taken: 1.3, by: B.id }; tap(room, A, Q, 2); assert(M(A).dn && !A.fear, '混亂時放不出來');
    setup(); room.debug(A, { cmd: 'nail', t: 3, by: B.id }); run(room, 1); assert(A.nl, '沒釘住'); tap(room, A, Q, 2); assert(M(A).dn && !A.nl, '被釘住時放不出來');
    setup(undefined, undefined, 0, 10); A.hp = 40; tap(room, A, Q, 2); assert(M(A).ofr === 0, '供奉沒用掉'); run(room, sec(1.5)); assert(A.hp > 48 && A.hp < 62, '途中 ' + A.hp); run(room, sec(2)); assert(A.hp === 70, '回復 ' + A.hp);
    setup(); tap(room, A, Q, 2); A.air = { gulp: 9999 }; run(room, 2); assert(!M(A).dn, '被吞進盒子沒有中斷');
  });

  group('尊神之名');
  const ward = (x, t) => { miko(A, { ward: { x: OX + x, y: OY, t: t || 4 } }); run(room, 1); };
  await test('0.6 秒後落成、立 4 秒；最遠 200 px；神明回應 6 秒', async () => {
    setup(); A.in.d = 400; tap(room, A, E, 2);
    assert(room.wards.length === 1 && !room.wards[0].up, '還沒落下就立著');
    near(Math.hypot(room.wards[0].x - OX, room.wards[0].y - OY), 200, 2, '距離');
    run(room, sec(0.6)); assert(room.wards[0].up && A.snap.kw[0][4] === 1 && A.snap.kw[0][7] === 1 && B.snap.kw[0][7] === 0, '沒有落成');
    run(room, sec(3.8)); assert(room.wards.length === 1, '太早消失'); run(room, sec(0.4)); assert(!room.wards.length, '沒有消失');
    setup(undefined, undefined, 0, 10); A.in.d = 50; tap(room, A, E, 2); run(room, sec(6.3)); assert(room.wards.length === 1, '神明回應沒有 6 秒'); run(room, sec(0.5)); assert(!room.wards.length, '沒消失');
  });
  await test('裡面的人走不出去、外面的走不進來，碰到受 12 並被彈回；巫女自由進出', async () => {
    setup(0, 150); B.x = OX + 60; B.y = OY; D.x = OX + 150; D.y = OY; ward(0);
    B.in.bits = IN.RIGHT; D.in.bits = IN.LEFT;
    let out = 0, inn = 0;
    run(room, sec(3), () => { if (Math.hypot(B.x - OX, B.y - OY) >= 95) out++; if (Math.hypot(D.x - OX, D.y - OY) < 95) inn++; });
    assert(!out && !inn, `越過了 ${out}/${inn}`);
    const h = ev(A, 'hit', (e) => e[1] === B.id); assert(h.length >= 2 && h.length <= 6 && h.every((e) => e[3] === 12), '邊界的傷害 ' + JSON.stringify(h.map((e) => e[3])));
    B.in.bits = D.in.bits = 0;
    setup(190, 190); ward(0); A.in.bits = IN.RIGHT; run(room, sec(1.6)); assert(A.x - OX > 100, '巫女自己出不去');
  });
  await test('衝刺、瞬移、飛行都過不去，也不會卡在牆裡', async () => {
    const chars = [['dullahan', Q, 0], ['lich', IN.CSKILL, 200], ['wolf', Q, 0], ['vampire', IN.FLY, 80], ['sovereign', IN.FLY, 160], ['skinwalker', E, 0], ['succubus', E, 90], ['brandmgr', C, 0]];
    for (const [id, bit, d] of chars) {
      as(room, B, id); setup(0); B.x = OX + 60; B.y = OY; B.in.aim = 0; B.in.d = d; ward(0);
      if (B.bf) { B.bf.n = 50; room.syncFeast(B); }
      if (id === 'succubus') { room.debug(B, { cmd: 'lure', kills: 4 }); B.gi = 1; room.syncSkills(B); }
      let out = 0, act = 0;
      B.in.bits = bit; run(room, 3, () => { if (B.dash || B.air || B.seq) act++; }); B.in.bits = 0;
      run(room, sec(2.2), () => { if (B.dash || B.air || B.seq) act++; if (!B.air && Math.hypot(B.x - OX, B.y - OY) >= 95) out++; });
      assert(!out, id + ' 穿出去了 ' + out); assert(act || id === 'lich', id + ' 沒有放出來'); if (id === 'lich') assert(ev(B, 'bk').length === 1, '沒有瞬移');
      assert(!room.map.circleBlocked(B.x, B.y, 4.5), id + ' 卡在牆裡');
    }
    as(room, B, 't_tank27');
  });
  await test('結界壓在牆上、硬把人放在邊界上：每一種位置都不會卡進牆裡，結界消失後走得動', async () => {
    useMap(BASE);
    let n = 0;
    const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (let i = 0; i < 60; i++) {
      const wx = 40 + rnd() * (room.map.PW - 80), wy = 40 + rnd() * (room.map.PH - 80), an = rnd() * 6.28, x = wx + Math.cos(an) * 95, y = wy + Math.sin(an) * 95;
      if (x < 8 || y < 8 || x > room.map.PW - 8 || y > room.map.PH - 8 || room.map.circleBlocked(x, y, 5)) continue;
      place(room, A, OX, OY, 0); place(room, B, x, y, 0); room.wards = []; miko(A, { ward: { x: wx, y: wy, t: 1 } }); run(room, 1);
      const s0 = Math.hypot(B.x - room.wards[0].x, B.y - room.wards[0].y) < 95;
      B.in.bits = [IN.LEFT, IN.RIGHT, IN.UP, IN.DOWN][i % 4]; B.kvx = Math.cos(rnd() * 6.28) * 500; B.kvy = Math.sin(rnd() * 6.28) * 500;
      run(room, sec(0.9), () => { assert(!room.map.circleBlocked(B.x, B.y, 4.5), '卡在牆裡'); if (room.wards.length) assert((Math.hypot(B.x - room.wards[0].x, B.y - room.wards[0].y) < 95) === s0 || !B.alive, '換邊了'); });
      B.in.bits = 0; run(room, sec(0.3)); assert(!room.wards.length, '結界沒有消失'); n++;
    }
    useMap(OPEN);
    assert(n >= 25, '試到的位置太少 ' + n);
  });
  await test('敵人的子彈裡外都過不去、扣結界的耐久，120 就碎；巫女的紙垂穿得過', async () => {
    as(room, B, 't_gun27'); setup(150); B.x = OX + 150; B.y = OY; ward(0);
    A.x = OX; A.y = OY; A.hp = 100; B.in.aim = Math.PI; B.in.bits = IN.FIRE;
    run(room, sec(0.6)); assert(A.hp === 100, '子彈穿進去了'); const hp = room.wards[0].hp; assert(hp < 120, '沒有扣耐久');
    run(room, sec(4), () => !room.wards.length); B.in.bits = 0; assert(ev(A, 'mwd', (e) => e[1] === 3).length === 1, '沒有碎');
    as(room, B, 't_tank27'); setup(130); B.x = OX + 130; ward(0); A.chainStep = 1; A.chainW = A.w; A.chainAt = room.time; tap(room, A, IN.FIRE, 2); run(room, sec(0.7));
    assert(ev(A, 'hit', (e) => e[7] === WI.shide).length >= 1, '自己的紙垂也被擋住');
  });
  await test('第 2 級溫迪戈撞碎它、受 40；第 0 級被擋下', async () => {
    as(room, B, 'wendigo'); setup(); B.x = OX + 60; B.y = OY; ward(0); B.in.bits = IN.RIGHT; run(room, sec(1)); assert(room.wards.length === 1 && Math.hypot(B.x - OX, B.y - OY) < 95, '第 0 級闖出去了');
    setup(); room.debug(B, { cmd: 'hunger', n: 6, full: true }); B.x = OX + 80; B.y = OY; B.armor = 0; ward(0); clearEv(); B.in.bits = IN.RIGHT; run(room, sec(0.8)); B.in.bits = 0;
    const h = ev(A, 'hit', (e) => e[1] === B.id); assert(!room.wards.length && h.length === 1 && h[0][3] === 40, '硬闖 ' + JSON.stringify(h)); as(room, B, 't_tank27');
  });
  await test('巫女離開房間結界就收掉；被困的人斷線再回來不會出錯；手榴彈彈回去', async () => {
    setup(); ward(0);
    const Z = join(room, '丁'); as(room, Z, 'miko'); place(room, Z, OX, OY, 0); room.debug(Z, { cmd: 'miko', ward: { x: OX, y: OY, t: 5 } }); run(room, 1); assert(room.wards.length === 2, '兩個結界');
    room.removePlayer(Z.sid); run(room, 1); assert(room.wards.length === 1, '主人走了還在');
    B.x = OX + 50; run(room, 2); room.detachPlayer(D.sid); run(room, 5); const d2 = room.resumePlayer('kd', D.sock0 = Object.assign({}, D.sock0 || {}, { id: D.sid + 'r', emit: sockEmit(D), disconnect() {} })); assert(d2, '接不回來'); run(room, 5);
    room.grenades.push({ id: 999, tid: 'frag', code: 1, o: B.id, osid: B.sid, x: OX + 50, y: OY - 30, vx: 400, vy: 0, at: room.time + 0.5 });
    let far = 0; run(room, sec(0.45), () => { const g = room.grenades[0]; if (g) far = Math.max(far, Math.hypot(g.x - OX, g.y - OY)); }); assert(far <= 96, '手榴彈飛出去了 ' + far); room.grenades = [];
  });

  group('清淨事祓');
  await test('詠唱 1 秒；沒有增益 40、每清掉一種 +10、最多 90；暈眩會打斷而且供奉還在', async () => {
    setup(80); tap(room, A, C, 2); assert(M(A).rt === 'harae' && !A.ccd[HAR.cdUid], '沒有開始詠唱'); run(room, sec(1.1));
    assert(ev(A, 'hit', (e) => e[1] === B.id)[0][3] === 40 && !ev(A, 'hit', (e) => e[1] === D.id).length, '基本傷害或範圍');
    near(A.ccd[HAR.cdUid] - room.time, 40, 0.3, '冷卻');
    setup(80); B.regen = { until: room.time + 9, acc: 0, rate: 1, slot: 0, uid: 0 }; B.toy = 2; B.ov = 50; B.hv = 11; tap(room, A, C, 2); run(room, sec(1.1));
    assert(ev(A, 'hit', (e) => e[1] === B.id)[0][3] === 80 && !B.toy && !B.ov && B.hv === 6, '傷害 ' + JSON.stringify(ev(A, 'hit')) + B.hv);
    setup(80, undefined, 0, 10); tap(room, A, C, 2); A.stunUntil = room.time + 0.2; run(room, 3); assert(!M(A).rt && M(A).ofr === 10 && ev(A, 'cs', (e) => e[2] === 4).length === 1, '沒有被打斷'); near(A.ccd[HAR.cdUid] - room.time, 3, 0.2, '短冷卻');
    setup(170, undefined, 0, 10); tap(room, A, C, 2); run(room, sec(1.1)); assert(ev(A, 'hit', (e) => e[1] === B.id).length === 1 && !M(A).ofr, '神明回應的半徑');
  });
  await test('血宴、保存神域、加護、保存、脈搏減半；杯中滿溢、溫迪戈的等級、魅魔的階段不變', async () => {
    const harae = () => { tap(room, A, C, 2); run(room, sec(1.1)); };
    as(room, B, 'vampire'); setup(80); B.bf.n = 95; room.syncFeast(B); B.maxHp = 900; B.hp = 900; harae(); assert(B.bf.n <= 48 && B.bf.n > 40 && (B.bf.mask & 8), `血宴 ${B.bf.n} 增益 ${B.bf.mask}`);
    as(room, B, 'brandmgr'); setup(80); room.debug(B, { cmd: 'domain', n: 3 }); room.debug(B, { cmd: 'oath', n: 100 }); room.debug(B, { cmd: 'relic', n: 30 }); harae(); assert(B.gdb === 2 && B.ob === 50 && B.pv >= 15 && B.pv <= 25, `${B.gdb} ${B.ob} ${B.pv}`);
    as(room, B, 'wendigo'); setup(80); room.debug(B, { cmd: 'hunger', n: 10, full: true }); harae(); assert(B.hl === 3 && B.dk === 10, '溫迪戈的等級被清掉了');
    as(room, B, 'succubus'); setup(80); room.debug(B, { cmd: 'lure', kills: 4 }); B.hp = B.maxHp = 500; harae(); assert(B.cvS === 3, '魅魔的階段被清掉了 ' + B.cvS);
    as(room, B, 't_tank27');
  });
  await test('召喚物：食腐者、巫妖的陰影直接消失，煙囪受 100；地上的陷阱、火焰、祭壇清掉，好禮物留著', async () => {
    as(room, B, 'carrion'); setup(150); const s = room.debug(B, { cmd: 'summon', x: OX + 60, y: OY + 20, n: 2 }); room.debug(B, { cmd: 'bfreeze', on: true });
    as(room, D, 'lich'); place(room, D, OX + 60, OY + 40, 0); run(room, 5); assert(D.sh && D.sh.up, '沒有陰影');
    as(room, D, 'lich');
    room.boxes.push({ id: 900, o: B.id, osid: B.sid, x: OX + 40, y: OY - 40, trap: true, armAt: 1e9, until: 1e9, k: CH.get('yulefiend').skills[1], w: 0, victim: 0, G: CH.get('yulefiend').gifts }, { id: 901, o: B.id, osid: B.sid, x: OX - 40, y: OY - 40, trap: false, gift: { bad: false, code: 1 }, until: 1e9, armAt: 0, victim: 0, G: CH.get('yulefiend').gifts }, { id: 902, o: B.id, osid: B.sid, x: OX - 40, y: OY + 40, trap: false, gift: { bad: true, code: 5 }, until: 1e9, armAt: 0, victim: 0, G: CH.get('yulefiend').gifts });
    room.stacks.push({ id: 903, o: B.id, osid: B.sid, x: OX + 20, y: OY - 60, hp: 150, max: 150, clawAt: 1e9 });
    room.fogs.push({ x: OX, y: OY - 90, r: 52, until: room.time + 9, next: 1e9, tick: 0.5, dps: 1, acc: 0, o: B.id, osid: B.sid, ch: 1 });
    B.ccd.fill(0); B.in.d = 100; B.in.aim = Math.PI; tap(room, B, E, 2); assert(room.zones.length === 1, '風暴沒有出來');
    tap(room, A, C, 2); run(room, sec(1.1));
    assert(s.ids.every((id) => !room.byId.get(id).alive), '食腐者還在'); assert(!D.sh.up, '陰影還在');
    assert(room.stacks[0] && room.stacks[0].hp === 50, '煙囪 ' + JSON.stringify(room.stacks.map((x) => x.hp)));
    assert(room.boxes.length === 1 && room.boxes[0].id === 901, '盒子 ' + room.boxes.map((b) => b.id)); assert(!room.fogs.length && !room.zones.length, '地面沒清乾淨');
    room.debug(B, { cmd: 'bclear' }); back([[B, 't_tank27'], [D, 't_tank27']]);
  });

  group('荒魂');
  await test('森羅炎象：扇形 35，火焰 4 秒每秒 10；神明回應多 2 秒', async () => {
    setup(100, 100, 1); D.y = OY - 100; D.x = OX - 20; tap(room, A, Q, 2); run(room, 8);
    const h = ev(A, 'hit', (e) => e[1] === B.id); assert(h.length >= 1 && h[0][3] === 35 && !ev(A, 'hit', (e) => e[1] === D.id).length, '斬擊 ' + JSON.stringify(h));
    clearEv(); run(room, sec(4.3), () => { B.x = OX + 60; B.y = OY; }); const f = ev(A, 'hit', (e) => e[1] === B.id); near(f.reduce((s, e) => s + e[3], 0), 40, 5.1, '火焰'); assert(!room.flames.length, '火沒有熄');
    setup(100, 100, 1, 10); tap(room, A, Q, 2); run(room, sec(5.8)); assert(room.flames.length === 1, '神明回應沒有多 2 秒'); run(room, sec(0.8)); assert(!room.flames.length, '沒有熄');
  });
  await test('天殺殺無我：每 0.5 秒一下 25、移速 +15%、白痕 6；不能放別的技能也不能切換', async () => {
    setup(50, undefined, 1); tap(room, A, E, 2); assert(M(A).muga > 4.8, '沒有開始'); near(A.snap.me.cm, 1.15, 0.001, '移速');
    clearEv(); A.in.bits = IN.FIRE; run(room, sec(2), () => { B.x = OX + 50; B.y = OY; B.kvx = B.kvy = 0; }); 
    const h = ev(A, 'hit', (e) => e[1] === B.id && e[7] === WI.gohei), s = ev(A, 'hit', (e) => e[1] === B.id && e[3] === 6);
    near(h.length, 4, 1, '兩秒幾下'); assert(h.every((e) => e[3] === 25) && s.length >= 3 && s.length <= 5, `一下 ${h[0][3]}、白痕 ${s.length} 次`);
    A.in.bits = Q | X; run(room, 3); assert(A.gi === 1 && M(A).muga && !M(A).rt, '還能放技能或切換'); A.in.bits = 0;
    run(room, sec(3)); assert(!M(A).muga, '沒有結束'); run(room, sec(1.1)); assert(!room.scars.length, '白痕還在');
  });
  await test('地獄變相：無我期間不會被暈眩、擊退、抓走，照常受傷；結束後就會', async () => {
    as(room, B, 'wolf'); setup(40, undefined, 1); tap(room, A, E, 2); room.damage(A, D, 10, { kind: 'melee', w: 0, dir: 0, kb: 300, stun: 1, x: A.x, y: A.y });
    assert(A.hp === 90 && !A.kvx && !(A.stunUntil > room.time), '被擊退或暈眩'); B.in.d = 40; B.in.aim = Math.PI; tap(room, B, C, 2); assert(!A.grabbedBy, '被抓走了');
    miko(A, { muga: 0 }); room.damage(A, D, 10, { kind: 'melee', w: 0, dir: 0, kb: 300, stun: 1, x: A.x, y: A.y }); assert(A.kvx > 100 && A.stunUntil > room.time, '結束後還是免疫'); as(room, B, 't_tank27');
  });
  await test('三千大世界：0.8 秒後束縛，30 → 30（跪倒）→ 60，合計 120；束縛中不能走、不能攻擊；壓下之後剛好 1 秒是空間斬', async () => {
    as(room, B, 'dullahan'); setup(60, 60, 1); B.maxHp = B.hp = 900; D.y = OY + 118; D.x = OX + 60; D.in.bits = 0;
    tap(room, A, C, 2); run(room, sec(0.5)); assert(!B.bind, '太早束縛'); run(room, sec(0.4)); assert(B.bind && !D.bind && sxOf(A, B.id).bound && B.snap.me.cm === 0, '沒有束縛 ' + JSON.stringify(B.snap.me.cm));
    clearEv(); const x0 = B.x; B.in.bits = IN.RIGHT | Q; B.in.aim = 0; run(room, 5); assert(ev(B, 'mth').length === 1 && !B.dash && !B.ccd[CH.get('dullahan').skills[0].uid], '衝得出去'); B.in.bits = IN.RIGHT | IN.FIRE; run(room, sec(1)); assert(!ev(B, 'sw').length && !B.swing && Math.abs(B.x - x0) < 0.1, '走動了或還能攻擊'); B.in.bits = IN.RIGHT;
    run(room, sec(3.1)); assert(B.kneel > room.time && B.stunUntil > room.time && sxOf(A, B.id).kneel, '沒有跪倒');
    const tp = room.time, n0 = () => ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id && e[3] === 60).length; let gap = 0; run(room, sec(1.8), () => { if (!gap && n0()) gap = room.time - tp; }); B.in.bits = 0;
    const p4 = ev(A, 'msz', (e) => e[2] === 4).length, SK = CH.skillOfKind(CH.get('miko'), 'sanzen'); assert(p4 === 1 && gap > 0, '沒有空間斬'); near(SK.t3 - SK.t2, 1, 0.001, '壓下到空間斬'); near(SK.t3 - SK.draw, 0.5, 0.001, '白線到錯開');
    const h = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id).map((e) => e[3]); assert(JSON.stringify(h) === '[30,30,60]', '傷害 ' + JSON.stringify(h));
    assert(!B.bind && !room.worlds.length, '絲線還在'); run(room, sec(0.6)); assert(!M(A).rt, '還沒結束'); as(room, B, 't_tank27');
  });
  await test('被絲線束縛：每一個角色的普攻、投擲物、技能、終結技、飛行都放不出來；正在施放的停下來；解開之後就能用', async () => {
    const IDS = CH.list.filter((c) => !c.npc && !c.retired && !c.unshaken && !c.dragonkin && !c.serene && !c.doctrine && !/^t_/.test(c.id)).map((c) => c.id), bad = [];      // V0.36：有「不受動搖」的角色（神父）綁不住，在 test/v36-priest.js 另外測；V0.63：類龍種（林德蠕龍）也綁不住，在 test/v63-lindworm.js 測
    for (const id of IDS) {
      as(room, B, id); setup(40, undefined, 0); B.maxHp = B.hp = 900; for (const w of B.chr.weapons) { room.debug(B, { cmd: 'miko', bind: 0 }); }
      B.in.aim = Math.PI; B.in.d = 40; B.in.bits = IN.FIRE; run(room, 4); miko(B, { bind: 1.6 }); const heft = !!B.gs;      // V0.45：大劍舉起來就打不斷，這一刀照樣揮完；不能再舉下一刀
      room.disarm(B, room.time); clearEv(); const n = B.thr.n, sn = B.gi;
      for (const k of [IN.FIRE, Q, E, C, IN.CSKILL, IN.ULT, IN.THROW, IN.FLY]) { B.in.bits = k; run(room, 3); B.in.bits = 0; run(room, 2); }
      const did = [...ev(A, 'sw', (e) => e[1] === B.id), ...ev(A, 'shot', (e) => e[1] === B.id), ...ev(A, 'fs', (e) => e[1] === B.id && e[3] === 1), ...ev(A, 'gsw', (e) => e[1] === B.id), ...ev(A, 'hit', (e) => e[2] === B.id && e[1] !== B.id && e[3] > 0 && !heft && e[7] !== require('../shared/weapons.js').weaponConfig.shellW), ...ev(A, 'cs', (e) => e[1] === B.id && (e[2] === 1 || e[2] === 5))];
      const kagura = id === 'miko';                        // 巫女的神樂本來就解得掉絲線
      if (!kagura && (did.length || B.thr.n !== n || B.swing || !ev(B, 'mth').length)) bad.push(id + ':' + JSON.stringify(did.slice(0, 3)) + (B.thr.n !== n ? ' 丟了東西' : ''));
      miko(B, { bind: 0 }); run(room, sec(heft ? 2.2 : 1.2)); clearEv(); B.in.bits = IN.FIRE; run(room, sec(1.2)); B.in.bits = 0;
      if (!kagura && !B.mz && !B.air && !ev(A, 'sw', (e) => e[1] === B.id).length && !ev(A, 'gsw', (e) => e[1] === B.id).length && !ev(A, 'shot', (e) => e[1] === B.id).length && !ev(A, 'wt', () => true).length) bad.push(id + ' 解開後打不出來');
    }
    as(room, B, 't_tank27'); assert(IDS.length >= 9 && !bad.length, bad.join('；')); return IDS.length + ' 個角色';
  });
  await test('神明回應最後一刀 80；第 2 級溫迪戈只減速 50%；施放期間巫女無敵、結束就收回；巫女不在了就中止、絲線消失', async () => {
    as(room, B, 'wendigo'); setup(60, 60, 1, 10); D.x = OX + 40; room.debug(B, { cmd: 'hunger', n: 6, full: true }); B.maxHp = B.hp = 900; B.armor = 0; tap(room, A, C, 2); run(room, sec(1)); assert(B.bind && B.bind.slow === 0.5 && D.bind && !D.bind.slow, '束縛'); near(B.snap.me.cm, 0.5, 0.01, '溫迪戈的移速');
    run(room, sec(5.6)); assert(ev(A, 'hit', (e) => e[1] === D.id).map((e) => e[3]).join() === '30,30,80', '傷害 ' + ev(A, 'hit', (e) => e[1] === D.id).map((e) => e[3]).join());
    as(room, B, 't_tank27'); setup(60, 60, 1); tap(room, A, C, 2); run(room, sec(1.2)); assert(B.bind, '沒束縛');
    const hurt = () => { A.invulnUntil = 0; return room.damage(A, D, 7, { kind: 'melee', w: 0, dir: 0, x: A.x, y: A.y, pure: true }); };
    assert(hurt() === 3 && A.hp === A.maxHp && (rowOf(D, A.id)[6] & CFG.FL.INVULN), '施放中會受傷');
    let last = 0; run(room, sec(5.5), () => { if (M(A).rt) { last = room.time; if (hurt() !== 3) last = -1e9; } }); assert(last > 0 && !M(A).rt && !(A.wuUntil > room.time) && hurt() !== 3 && A.hp < A.maxHp, '中途會受傷，或結束了還無敵');
    setup(60, 60, 1); tap(room, A, C, 1); assert(hurt() === 3, '一放下去就要無敵'); run(room, sec(1.2)); assert(B.bind, '沒束縛'); clearEv(); room.kill(A, null, { w: 0, dir: 0 }); run(room, 1); assert(!B.bind && !room.worlds.length && ev(B, 'msz', (e) => e[2] === 7).length === 1, '沒有中止');
  });
  await test('被束縛的巫女跳神樂掙脫', async () => {
    as(room, B, 'miko'); setup(60, undefined, 1); tap(room, A, C, 2); run(room, sec(1)); assert(B.bind, '沒束縛'); tap(room, B, Q, 2); assert(!B.bind && B.dn, '掙不脫'); as(room, B, 't_tank27');
  });

  group('森羅：看穿與光點');
  await test('範圍內的皮行者：巫女看到真的編號，別人照樣被騙，而且皮行者收不到線索；走遠了又被騙', async () => {
    as(room, B, 'skinwalker'); setup(100, 150); room.debug(B, { cmd: 'skin', c: 'vampire', name: '假的', wear: 1 }); run(room, 2);
    assert(B.wr, '沒有穿上'); const al = B.wr.alias;
    assert(rowOf(A, B.id) && !rowOf(A, al), '巫女還是被騙'); assert(rowOf(D, al) && !rowOf(D, B.id), '別人也看穿了'); assert(!(A.snap.wr || []).length, '巫女的畫面還會畫成皮的樣子');
    assert(!JSON.stringify(B.snap.me).includes('"sn"') && !B.snap.me.sg, '皮行者收到線索');
    B.x = OX + 230; run(room, 2); assert(rowOf(A, al) && !rowOf(A, B.id), '走遠了還看得穿'); run(room, 2); assert(A.ro.some((r) => r[0] === al), '名單沒有化名'); as(room, B, 't_tank27');
  });
  await test('範圍內的陷阱與壞禮物只告訴巫女；被煙擋住的敵人只給她光點', async () => {
    setup(100, 100); const G = CH.get('yulefiend').gifts;
    room.boxes.push({ id: 910, o: B.id, osid: B.sid, x: OX + 40, y: OY - 40, trap: true, armAt: 1e9, until: 1e9, k: CH.get('yulefiend').skills[1], w: 0, victim: 0, G }, { id: 911, o: B.id, osid: B.sid, x: OX - 40, y: OY - 40, trap: false, gift: { bad: false, code: 1 }, until: 1e9, armAt: 0, victim: 0, G }, { id: 912, o: B.id, osid: B.sid, x: OX + 190, y: OY - 40, trap: true, armAt: 1e9, until: 1e9, k: CH.get('yulefiend').skills[1], w: 0, victim: 0, G });
    run(room, 1); assert(JSON.stringify(A.snap.me.sg) === '[910]' && !D.snap.me.sg, '陷阱 ' + JSON.stringify(A.snap.me.sg)); room.boxes = [];
    room.smokes.push({ x: OX + 60, y: OY, r: 45, until: room.time + 5, reveal: 20 }); D.x = OX + 20; D.y = OY + 80; run(room, 2);
    assert(!rowOf(A, B.id) && A.snap.me.sn && Math.abs(A.snap.me.sn[0] - B.x) <= 1, '沒有光點'); assert(!B.snap.me.sn && !D.snap.me.sn, '別人也有光點'); room.smokes = [];
  });
  await test('對召喚物傷害 +30%', async () => {
    as(room, B, 'carrion'); setup(190); const s = room.debug(B, { cmd: 'summon', x: OX + 30, y: OY, n: 1 }); room.debug(B, { cmd: 'bfreeze', on: true }); const z = room.byId.get(s.ids[0]); z.x = OX + 30; z.y = OY; z.hp = z.maxHp = 300;
    tap(room, A, IN.FIRE, 2); run(room, 6); assert(ev(A, 'hit', (e) => e[1] === z.id)[0][3] === 23, '傷害 ' + JSON.stringify(ev(A, 'hit'))); room.debug(B, { cmd: 'bclear' }); as(room, B, 't_tank27');
  });

  group('各種模式與電腦對手');
  await test('五種模式各跑一場有巫女的（電腦對手），沒有例外、數字都正常', async () => {
    const CFGM = require('../shared/modes.js');
    let seed = 12345;
    for (const mode of ['ffa', 'melee', 'zombie', 'boss', 'heist'].filter((m) => (CFGM.MODES || CFGM).has ? (CFGM.MODES || CFGM).has(m) : true)) {
      const r = new Room('b', { mode, maxPlayers: 12, hooks: {} }), bots = [];
      for (let i = 0; i < 6; i++) {
        const sock = { id: 'b' + i, emit(n, m) { if (n === 's') JSON.stringify(m); }, disconnect() {} };
        const p = r.addPlayer(sock, 'b' + i, { loadout: { c: i % 2 ? CH.list[2 + (i * 3) % 3].id : 'miko', t: 'frag', e: {} } }); p.bot = true; p.socket = sock; bots.push(new Bots.Bot(r, p, 'hard', () => (seed = (seed * 16807) % 2147483647) / 2147483647));
      }
      let used = {};
      for (let t = 0; t < sec(60); t++) { for (const b of bots) b.tick(); r.step(); for (const e of r.events) if (e[0] === 'cs' && (e[2] === 1) && r.byId.get(e[1]) && r.byId.get(e[1]).chr.id === 'miko') used[e[5]] = (used[e[5]] || 0) + 1; r.broadcast(); for (const p of r.players.values()) assert(Number.isFinite(p.x) && Number.isFinite(p.hp) && Number.isFinite(p.y), mode + ' 數字壞掉'); }
      assert(Object.keys(used).length >= 2, mode + ' 電腦沒有放技能 ' + JSON.stringify(used));
    }
  });

  finish();
})();
