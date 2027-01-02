'use strict';
/*
 * PIXEL ARENA - 測試用角色「品牌經理」追加的部分（V0.10.1）的測試
 *
 * 被動「約定之錘」（保存 → 巨錘升階）、「釘的標記」、被動「保存神域的宣告」（致命傷害時不會死）、
 * 第二套技能組（X 換；Q 啟示、E 誓約、C 保存神域的宣告），以及 Boss 版維持原樣。
 * 做法和 test/v095-brandmgr.js 一樣：直接在這個行程裡開房間，玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]。
 * 數值一律讀設定檔（shared/characters.js 的 brandmgr）。原本的被動和第一套技能在 test/v095-brandmgr.js。
 *
 *   執行： npm run test:brandmgr2
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout, ACT } = W;
const WC = W.weaponConfig, WI = WC.index;
const TICK = CFG.TICK_RATE, PR = CFG.PLAYER_R;
const BM = CH.get('brandmgr'), BOSS = CH.get('boss_brandmgr');
const MAUL = WEAPONS[WI.maul], SLAM = MAUL.slam;
const DM = BM.domain, OA = BM.oath, RL = BM.relic, LS = BM.laststand;
const SK1 = CH.skillsFor(BM, null, 0), SK2 = CH.skillsFor(BM, null, 1);
const QK = SK1[0], CK = SK1[2], XK = CK.evolve, RK = SK2[0], VK = SK2[1], PK = SK2[2];
const mult = (n) => 1 + DM.damage * n;                 // 神域 n 層的倍率
const BAT = WI.bat;

CH.define({ id: 't_tank101', name: '測試厚血', stats: { hp: 3000 }, weapons: ['bat'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each && each(i) === true) return;      // 回傳 true = 等到了，提早停
  }
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0;
  p.bits = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const notNail = (e) => e[7] !== WC.nailW;               // 不算釘子追擊的那幾根
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === (id || p.id)) : null);
const st = (room, p) => room.debug(p, { cmd: 'state' });
const cs = (p, ph, uid) => ev(p, 'cs', (e) => e[1] === p.id && e[2] === ph && (uid === undefined || e[5] === uid));
const hurt2 = (room, v, a, n) => room.damage(v, a, n, { kind: 'melee', w: WI.bat, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true });

(async () => {
  console.log('PIXEL ARENA 測試用角色「品牌經理」追加的被動與第二套技能（V0.10.1）測試');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '經理'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  let far = null;
  for (let y = 40; y < map.PH - 40 && !far; y += 8) for (let x = 40; x < map.PW - 40; x += 8) {
    if (Math.hypot(x - OX, y - OY) > 700 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到放旁觀者的位置');
  const farAway = (...ps) => ps.forEach((p) => place(room, p, far.x, far.y, 0));
  const as = (p, id) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); };
  const tank = (...ps) => ps.forEach((p) => as(p, 't_tank101'));
  as(A, 'brandmgr');
  tank(B, C, D);
  run(room, 2);
  // 把經理放好：n 保存神域幾層、ob 加護幾層、pv「保存」幾層、gi 第幾套技能組；冷卻歸零
  const setA = (x, y, aim, n, ob, pv, gi) => {
    place(room, A, x, y, aim);
    room.debug(A, { cmd: 'cd0' });
    if (n !== undefined) room.debug(A, { cmd: 'domain', n, full: true });
    if (ob !== undefined) room.debug(A, { cmd: 'oath', n: ob });
    if (pv) room.debug(A, { cmd: 'relic', n: pv });
    if (gi) { room.debug(A, { cmd: 'set', i: 1 }); if (A.gi !== 1) { A.gi = 1; room.syncSkills(A); } }
    clearAll(room);
  };
  const nailHits = (vid) => hitsOn(A, vid, (e) => e[7] === WC.nailW);
  const bitsOf = (viewer, id) => { const r = rowOf(viewer, id); return r ? r[8] : 0; };
  const hurt = (v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'melee', w: BAT, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));

  // ================================================================== 設定檔
  group('設定檔');
  await test('兩套技能組（X 換、同一格共用冷卻）：第一套是原本的審判！／釘啊，伸長吧／衝鋒連錘（加強化版），第二套是啟示／誓約／保存神域的宣告', () => {
    assert(BM.sets && BM.sets.shared && BM.sets.list.length === 2, 'sets：' + JSON.stringify(BM.sets && [BM.sets.shared, BM.sets.list.length]));
    assert(SK1.map((k) => k.kind).join() === 'verdict,impale,crusade' && XK && XK.kind === 'sever' && XK.cdUid === CK.uid, '第一套：' + SK1.map((k) => k.kind));
    assert(SK2.map((k) => k.kind).join() === 'revelation,vow,proclaim', '第二套：' + SK2.map((k) => k.kind));
    assert(RK.name === '啟示' && VK.name === '誓約' && PK.name === '保存神域的宣告', '名稱：' + [RK.name, VK.name, PK.name]);
    const uids = BM.allSkills.filter(Boolean).map((k) => k.cdUid);
    assert(RK.cdUid === QK.cdUid && VK.cdUid === SK1[1].cdUid && PK.cdUid === CK.cdUid && new Set([QK.cdUid, SK1[1].cdUid, CK.cdUid]).size === 3, '同一格的兩招共用冷卻（V0.73.1）：' + uids);
    near(RK.slow, 0.9, 1e-9, '啟示的減速'); near(RK.slowTime, 3, 1e-9, '啟示減速幾秒'); assert(RK.mark === true, '啟示會刻標記');
    assert(VK.cost === 10 && VK.duration === 8, '誓約：' + [VK.cost, VK.duration]); near(VK.taken, 0.6, 1e-9, '誓約的傷害倍率');
    assert(PK.duration === 8 && PK.stacks === 3 && PK.radius >= 100, '宣告：' + [PK.duration, PK.stacks, PK.radius]);
    near(OA.markTime, 8, 1e-9, '釘的標記留幾秒'); assert(OA.markBonus > 0, '標記的傷害加成');
    return '第一套 ' + SK1.map((k) => k.name).join('／') + '；第二套 ' + SK2.map((k) => k.name).join('／');
  });
  await test('兩個新被動照需求：約定之錘（每 10 秒給「神域層數 × 5」、最多 30、每 10 層一階、三階）；保存神域的宣告（3 層時觸發、降回 1 層、每條命一次）', () => {
    assert(RL && RL.name === '約定之錘' && RL.stack === '保存', '名稱：' + JSON.stringify(RL && [RL.name, RL.stack]));
    assert(RL.every === 10 && RL.per === 5 && RL.max === 30 && RL.step === 10 && RL.tiers.length === 3, '數字：' + JSON.stringify([RL.every, RL.per, RL.max, RL.step, RL.tiers.length]));
    assert(RL.mods[1].slamWidth > 1 && RL.mods[1].slamRange > 1 && !RL.mods[1].mark, '第 1 階：衝擊波更寬、更遠');
    assert(RL.mods[2].mark && !RL.mods[2].always, '第 2 階：刻標記');
    assert(RL.mods[3].always && RL.mods[3].mark && RL.mods[3].slamWidth === RL.mods[1].slamWidth, '第 3 階：每次揮擊都放衝擊波（前兩階的效果留著）');
    assert([0, 9, 10, 19, 20, 29, 30, 99].map((n) => CH.relicTier(RL, n)).join() === '0,0,1,1,2,2,3,3', '第幾階');
    assert(LS && LS.name === '保存神域的宣告' && LS.at === 3 && LS.drop === 1 && LS.uses === 1 && LS.kind === 'proclaim' && LS.uid === PK.uid, '保存神域的宣告：' + JSON.stringify(LS));
    return '約定之錘 3 階；宣告 3 層觸發';
  });
  await test('Boss 版也有這兩個被動和第二套技能（使用者：「Boss 版也要加」）：原本那三招和 Boss 自己的數字都還在，傷害倍率、生命沒有動', () => {
    assert(BOSS && BOSS.npc && BOSS.sets && BOSS.sets.shared && BOSS.relic && BOSS.laststand, 'Boss：' + JSON.stringify([!!BOSS.sets, !!BOSS.relic, !!BOSS.laststand]));
    const b1 = CH.skillsFor(BOSS, null, 0), b2 = CH.skillsFor(BOSS, null, 1);
    assert(b1.map((k) => k.kind).join() === 'verdict,impale,crusade' && b1[2].evolve.kind === 'sever' && b2.map((k) => k.kind).join() === 'revelation,vow,proclaim', 'Boss 的技能：' + b1.map((k) => k.kind) + '／' + b2.map((k) => k.kind));
    assert(b1[0].cooldown === 7 && b1[0].warn === 0.95 && b1[1].track === false && b1[2].windup === 0.75 && b1[2].evolve.slamDamage === 200, 'Boss 原本那三招自己的數字');
    assert(b1[0].interval === QK.interval && b1[2].strikeArc === CK.strikeArc, '沒寫的欄位照測試用角色的');
    assert(BOSS.stats.hp === 4400 && BOSS.domain.hp === 0 && BOSS.oath.start === 10 && BOSS.boss.phases.map((p) => p.dealt).join() === '0.29,0.3,0.31', '生命、傷害倍率沒有動：' + BOSS.boss.phases.map((p) => p.dealt));
    // 比玩家版溫和：預警久、緩速輕、神域小而短、引爆前有預警
    assert(b2[0].cast > RK.cast && b2[0].slow < RK.slow && b2[1].taken > VK.taken && b2[2].cast > PK.cast && b2[2].radius <= PK.radius && b2[2].duration <= PK.duration && b2[2].nailWarn > PK.nailWarn && b2[2].burstWarn >= 1, 'Boss 的第二套比玩家版溫和');
    assert(BOSS.relic.per < RL.per && BOSS.relic.tiers.length === 3 && BOSS.relic.mods[3].always && BOSS.oath.markBonus < OA.markBonus, '約定之錘累積得比較慢：每次 ×' + BOSS.relic.per);
    const ph = BOSS.boss.phases;
    assert(ph[0].skills.revelation && !ph[0].skills.proclaim && !ph[0].skills.vow && ph[0].relic === 0, '第一階段：多啟示');
    assert(ph[1].skills.revelation && ph[1].skills.proclaim && !ph[1].skills.vow && ph[1].relic === BOSS.relic.step, '第二階段：多保存神域的宣告、巨錘至少第 1 階');
    assert(ph[2].skills.revelation && ph[2].skills.proclaim && ph[2].skills.vow && ph[2].skills.sever && ph[2].relic === BOSS.relic.step * 2, '第三階段：三招都有、巨錘至少第 2 階');
    assert(BOSS.laststand.at === ph[2].domain, '被動在第三階段（神域 ' + ph[2].domain + ' 層）才會觸發');
    return '三個階段：' + ph.map((p) => Object.keys(p.skills).length + ' 招').join('、');
  });

  // ================================================================== 約定之錘
  group('被動「約定之錘」');
  await test('帶有保存神域時每 ' + RL.every + ' 秒獲得「層數 × ' + RL.per + '」層的保存，最多 ' + RL.max + ' 層；沒有神域就不給；死亡後重置', () => {
    farAway(B, C, D); setA(OX, OY, 0, 1, 25);
    near(st(room, A).pvIn, RL.every, 0.1, '第一次在出生後幾秒');
    assert(A.pv === 0 && A.snap.me.pv[0] === 0, '出生：' + A.pv);
    run(room, sec(RL.every - 0.5)); assert(A.pv === 0, '還沒到：' + A.pv);
    run(room, sec(0.7));
    assert(A.pv === RL.per && A.snap.me.pv[0] === RL.per, '1 層神域：' + A.pv);
    const e1 = ev(A, 'pv');
    assert(e1.length === 1 && e1[0][1] === A.id && e1[0][2] === RL.per && e1[0][3] === 0 && e1[0][4] === 0 && e1[0][5] === 0, 'pv 事件：' + JSON.stringify(e1));
    near(st(room, A).pvIn, RL.every - 0.2, 0.15, '下一次');
    room.debug(A, { cmd: 'domain', n: 3 }); room.debug(A, { cmd: 'relic', t: 0.1 }); clearAll(room); run(room, sec(0.3));
    assert(A.pv === RL.per * 4, '3 層神域再給一次：' + A.pv);
    const e2 = ev(A, 'pv');
    assert(e2.length === 1 && e2[0][4] === 2 && e2[0][5] === 0, '一次升到第 2 階：' + JSON.stringify(e2));
    room.debug(A, { cmd: 'relic', t: 0.1 }); run(room, sec(0.3));
    assert(A.pv === RL.max, '上限：' + A.pv);
    room.debug(A, { cmd: 'relic', t: 0.1 }); clearAll(room); run(room, sec(0.3));
    assert(A.pv === RL.max && ev(A, 'pv').length === 0, '滿了不再給');
    assert(CH.relicOfBits(BM, bitsOf(A, A.id)) === 3, '第幾階在快照的角色狀態裡：' + CH.relicOfBits(BM, bitsOf(A, A.id)));
    room.debug(A, { cmd: 'relic', n: 0 }); room.debug(A, { cmd: 'domain', n: 0 }); room.debug(A, { cmd: 'relic', t: 0.1 }); run(room, sec(0.3));
    assert(A.pv === 0, '沒有神域：' + A.pv);
    room.debug(A, { cmd: 'domain', n: 2 }); room.debug(A, { cmd: 'relic', n: 17 });
    room.kill(A, null, { w: 0, dir: 0 }); run(room, 2);
    assert(A.pv === 0 && A.gd === 0 && A.gdb === 0, '死亡後重置：' + [A.pv, A.gd]);
    A.respawnAt = 0; run(room, 2);
    assert(A.alive && A.pv === 0 && A.gd === DM.start, '重生：' + [A.pv, A.gd]);
    return '1 層 +' + RL.per + '、3 層 +' + RL.per * 3 + '、上限 ' + RL.max;
  });
  await test('第 1 階（' + RL.tiers[0].at + ' 層）：砸地的衝擊波更寬（×' + RL.tiers[0].slamWidth + '）、更遠（×' + RL.tiers[0].slamRange + '）', () => {
    const reach = MAUL.range * mult(1), len = SLAM.range * mult(1), side = SLAM.width * (0.5 + RL.tiers[0].slamWidth / 2) / 2 + PR;      // 原本的寬度打不到、變寬之後打得到
    const go = (pv) => {
      setA(OX, OY, 0, 1, 0, pv);
      place(room, B, OX + reach + len * 0.5, OY + side, Math.PI);
      place(room, C, OX + reach + len * (1 + RL.tiers[0].slamRange) / 2, OY, Math.PI);     // 原本的長度到不了
      farAway(D); clearAll(room);
      tap(room, A, IN.FIRE); run(room, sec(1.2));
      return { b: hitsOn(A, B.id).length, c: hitsOn(A, C.id).length, sq: ev(A, 'sq') };
    };
    const t0 = go(0), t1 = go(RL.tiers[0].at);
    assert(t0.b === 0 && t0.c === 0 && t0.sq.length === 1 && t0.sq[0][7] === SLAM.width && t0.sq[0][8] === 0, '還沒升階：' + JSON.stringify(t0));
    assert(t1.b === 1 && t1.c === 1, '第 1 階：旁邊 ' + t1.b + '、遠處 ' + t1.c);
    assert(t1.sq[0][7] === Math.round(SLAM.width * RL.tiers[0].slamWidth) && t1.sq[0][5] === Math.round(len * RL.tiers[0].slamRange) && t1.sq[0][8] === 1, 'sq 事件：' + JSON.stringify(t1.sq));
    return '寬 ' + t0.sq[0][7] + ' → ' + t1.sq[0][7] + '、長 ' + t0.sq[0][5] + ' → ' + t1.sq[0][5];
  });
  await test('第 2 階（' + RL.tiers[1].at + ' 層）：巨錘打中的敵人被刻上「釘的標記」' + OA.markTime + ' 秒（普攻、衝擊波、技能裡的每一錘）；第 1 階不會', () => {
    setA(OX, OY, 0, 1, 0, RL.tiers[0].at); place(room, B, OX + 24, OY, Math.PI); farAway(C, D); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(0.6));
    assert(hitsOn(A, B.id).length === 1 && !B.nmk && ev(A, 'nm').length === 0, '第 1 階不刻標記');
    setA(OX, OY, 0, 1, 0, RL.tiers[1].at); place(room, B, OX + 24, OY, Math.PI); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(0.6));
    const nm = ev(A, 'nm');
    assert(B.nmk && B.nmk.o === A.id && nm.length === 1 && nm[0][1] === B.id && nm[0][3] === A.id && nm[0][4] === 1, '普攻刻標記：' + JSON.stringify(nm));
    near(nm[0][2], OA.markTime, 0.01, '標記幾秒');
    assert(CH.markOfBits(bitsOf(A, B.id)) && !CH.markOfBits(bitsOf(A, A.id)) && B.snap.me.nk > OA.markTime - 1, '快照：' + [CH.markOfBits(bitsOf(A, B.id)), B.snap.me.nk]);
    clearAll(room); tap(room, A, IN.FIRE); run(room, sec(0.6));
    assert(ev(A, 'nm').length === 1 && ev(A, 'nm')[0][4] === 0, '再打一下：重新計時、不算新的');
    run(room, sec(OA.markTime + 0.2));
    assert(!B.nmk && !CH.markOfBits(bitsOf(A, B.id)), '時間到標記消失');
    // 衝擊波
    const reach = MAUL.range * mult(1);
    setA(OX, OY, 0, 1, 0, RL.tiers[1].at); place(room, B, OX + reach + 30, OY, Math.PI); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1));
    assert(ev(A, 'sq').length === 1 && hitsOn(A, B.id).length === 1 && B.nmk, '衝擊波刻標記');
    // 技能裡的每一錘（第一套的 C）
    setA(OX, OY, 0, 1, 0, RL.tiers[1].at); place(room, B, OX + 40, OY, Math.PI); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, sec(CK.windup + 0.2));
    assert(hitsOn(A, B.id).length >= 1 && B.nmk, '衝鋒的一錘刻標記');
    run(room, sec(1.2));
    // Q「審判！」的釘雨不是錘打的：不刻
    setA(OX, OY, 0, 1, 0, RL.tiers[1].at); place(room, B, OX + 150, OY, Math.PI); clearAll(room);
    A.in.d = 150; tap(room, A, IN.SKILL, 1); run(room, sec(QK.total + 0.3));
    assert(hitsOn(A, B.id).length === QK.nails && !B.nmk, '釘雨不刻標記');
    return '普攻、衝擊波、衝鋒的每一錘都刻；釘雨不刻';
  });
  await test('第 3 階（' + RL.tiers[2].at + ' 層）：揮擊打中人也照樣放出衝擊波（傷害 ×' + RL.tiers[2].slamDamage + '）；被揮擊打中的人不會再被衝擊波打一次', () => {
    const reach = MAUL.range * mult(1);
    setA(OX, OY, 0, 1, 0, RL.tiers[1].at); place(room, B, OX + 24, OY, Math.PI); place(room, C, OX + reach + 50, OY, Math.PI); farAway(D); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    assert(hitsOn(A, B.id).length === 1 && ev(A, 'sq').length === 0 && hitsOn(A, C.id).length === 0, '第 2 階：打中人就不砸地');
    setA(OX, OY, 0, 1, 0, RL.tiers[2].at); place(room, B, OX + 24, OY, Math.PI); place(room, C, OX + reach + 50, OY, Math.PI); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    const sq = ev(A, 'sq'), hb = hitsOn(A, B.id), hc = hitsOn(A, C.id);
    assert(sq.length === 1 && sq[0][8] === 3, '打中人也放衝擊波：' + JSON.stringify(sq));
    assert(hb.length === 1 && hb[0][3] === Math.round(MAUL.damage * mult(1)), '被揮擊打中的乙只挨一下：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hc.length === 1 && hc[0][3] === Math.round(SLAM.damage * RL.tiers[2].slamDamage * mult(1)), '後面的丙被衝擊波打到：' + JSON.stringify(hc.map((e) => e[3])));
    assert(B.nmk && C.nmk, '兩個人都被刻上標記');
    return '乙 ' + hb[0][3] + '（揮擊）、丙 ' + hc[0][3] + '（衝擊波）';
  });

  // ================================================================== 釘的標記
  group('釘的標記');
  await test('釘子追擊優先飛向被標記的敵人，釘在他身上傷害 +' + Math.round(OA.markBonus * 100) + '%；別人刻的標記不算', () => {
    const n = CH.pursuits(OA, 25), base = Math.round(OA.damage * mult(1)), more = Math.round(OA.damage * (1 + OA.markBonus) * mult(1));
    // 打中乙，丙有標記：釘子飛向丙
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 24, OY, Math.PI); place(room, C, OX + 110, OY + 30, Math.PI); farAway(D);
    room.debug(C, { cmd: 'nmark', t: 8, by: A.id }); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    let nl = ev(A, 'nl');
    assert(nl.length === 1 && nl[0][2] === C.id && nl[0][3] === n, '飛向被標記的丙：' + JSON.stringify(nl));
    assert(nailHits(C.id).length === n && nailHits(B.id).length === 0 && nailHits(C.id).every((e) => e[3] === more), '丙挨的釘子：' + JSON.stringify(nailHits(C.id).map((e) => e[3])) + '（預期 ' + more + '）');
    // 兩個人都有標記：釘打中的那一個
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 24, OY, Math.PI); place(room, C, OX + 110, OY + 30, Math.PI);
    room.debug(C, { cmd: 'nmark', t: 8, by: A.id }); room.debug(B, { cmd: 'nmark', t: 8, by: A.id }); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    nl = ev(A, 'nl');
    assert(nl.length === 1 && nl[0][2] === B.id && nailHits(B.id).every((e) => e[3] === more) && nailHits(B.id).length === n, '釘打中的乙（加成）：' + JSON.stringify(nailHits(B.id).map((e) => e[3])));
    // 丙的標記是別人刻的：照舊釘打中的人、沒有加成
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 24, OY, Math.PI); place(room, C, OX + 110, OY + 30, Math.PI);
    room.debug(C, { cmd: 'nmark', t: 8, by: D.id }); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    nl = ev(A, 'nl');
    assert(nl[0][2] === B.id && nailHits(B.id).every((e) => e[3] === base) && nailHits(C.id).length === 0, '別人的標記不算：' + JSON.stringify(nailHits(B.id).map((e) => e[3])));
    // 被標記的人太遠（超過 leash）：不改
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 24, OY, Math.PI); place(room, C, far.x, far.y, 0);
    room.debug(C, { cmd: 'nmark', t: 8, by: A.id }); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    assert(ev(A, 'nl')[0][2] === B.id, '太遠的不算');
    return n + ' 根：沒標記 ' + base + '、有標記 ' + more;
  });

  // ================================================================== 換技能組
  group('換技能組（X）');
  await test('X 換另一套，Q / E / C 跟著換；同一格的兩招共用冷卻（V0.73.1）；層數共用；施放中不能換', () => {
    farAway(B, C, D); setA(OX, OY, 0, 1, 25);
    assert(A.gi === 0 && A.cs.map((k) => k.kind).join() === 'verdict,impale,crusade', '一開始是第一套');
    A.in.d = 100; tap(room, A, IN.SKILL, 1); run(room, sec(QK.cast + 0.3));
    assert(cs(A, 1, QK.uid).length === 1 && A.snap.me.cds[0] > QK.cooldown - 1.5, '第一套的 Q 進冷卻：' + A.snap.me.cds[0]);
    tap(room, A, IN.SWAP); run(room, 2);
    assert(A.gi === 1 && A.cs.map((k) => k.kind).join() === 'revelation,vow,proclaim' && ev(A, 'st').length === 1, '換成第二套：' + A.cs.map((k) => k.kind));
    assert(CH.setOfBits(BM, bitsOf(B, A.id)) === 1 && A.snap.me.cds[0] > QK.cooldown - 2, '快照：第二套、Q 一起在冷卻（' + A.snap.me.cds[0] + '）');
    assert(A.ob === 25 && A.gd === 1, '層數共用');
    tap(room, A, IN.SKILL, 1); run(room, 2);
    assert(!cs(A, 1, RK.uid).length, '冷卻中第二套的 Q 放不出來');
    room.debug(A, { cmd: 'cd0' }); A.kPressT[0] = -1; run(room, 1);
    tap(room, A, IN.SKILL, 1);
    assert(cs(A, 1, RK.uid).length === 1 && st(room, A).seq.kind === 'revelation', '冷卻好了第二套的 Q 放得出來');
    tap(room, A, IN.SWAP); run(room, 1);
    assert(A.gi === 1, '施放中不能換');
    run(room, sec(RK.cast + RK.recover + 0.4));
    tap(room, A, IN.SWAP); run(room, 2);
    assert(A.gi === 0 && A.snap.me.cds[0] > RK.cooldown - 4 && A.snap.me.cds[0] < RK.cooldown, '換回第一套：Q 照第二套那一招的秒數冷卻（' + A.snap.me.cds[0] + '）');
    return '同一格共用冷卻';
  });

  // ================================================================== 啟示
  group('第二套 Q「啟示」');
  await test('舉錘 ' + RK.cast + ' 秒（先出現金色預警）→ 一圈衝擊波擴散到 ' + RK.radius + ' px：' + RK.damage + ' × 神域倍率、減速 ' + Math.round(RK.slow * 100) + '%（' + RK.slowTime + ' 秒）、刻上釘的標記；圈外沒事', () => {
    const ax = OX + 20;
    setA(ax, OY, 0, 1, 25, 0, 1); place(room, B, ax + 50, OY, Math.PI); place(room, C, ax + RK.radius - 8, OY, Math.PI); place(room, D, ax + RK.radius + PR + 10, OY, Math.PI); clearAll(room);
    const castAt = room.time;
    tap(room, A, IN.SKILL, 1);
    const tg = ev(A, 'tg'), c1 = cs(A, 1, RK.uid);
    assert(c1.length === 1 && tg.length === 1 && tg[0][2] === 1 && tg[0][5] === RK.radius && Math.abs(tg[0][8] - RK.cast) < 0.01, '預警：' + JSON.stringify(tg));
    assert(st(room, A).act === ACT.CRUSADE && st(room, A).seq.ph === 'strike', '舉錘中：' + JSON.stringify(st(room, A).seq));
    run(room, sec(RK.cast) - 3);
    assert(hitsOn(A, B.id).length === 0 && !B.bsl, '敲下去以前不該有事');
    let tb = -1, tc = -1;
    run(room, sec(0.6), () => { if (tb < 0 && hitsOn(A, B.id).length) tb = room.time; if (tc < 0 && hitsOn(A, C.id).length) tc = room.time; });
    const want = Math.round(RK.damage * mult(1)), hb = hitsOn(A, B.id, notNail), hc = hitsOn(A, C.id, notNail);
    assert(cs(A, 19, RK.uid).length === 1, '敲下去的事件');
    assert(hb.length === 1 && hb[0][3] === want && hb[0][7] === WC.charSkillWs2[0] && hc.length === 1, '圈裡的兩個人各一次：' + JSON.stringify(hb.map((e) => e[3])));
    assert(tc > tb, '衝擊波是擴散出去的：近的先中');
    assert(hitsOn(A, D.id).length === 0 && !D.bsl && !D.nmk, '圈外的丁沒事');
    assert(B.nmk && C.nmk && B.nmk.o === A.id, '刻上釘的標記');
    near(room.slowOf(B), 1 - RK.slow, 1e-6, '減速'); near(B.snap.me.cm, 1 - RK.slow, 0.011, '快照的移動倍率');
    const slb = ev(B, 'sl', (e) => e[1] === B.id);
    assert(slb.length === 1 && slb[0][3] === Math.round(RK.slow * 100) && slb[0][4] === A.id, 'sl 事件：' + JSON.stringify(ev(B, 'sl')));
    assert(ev(A, 'nl').length === 1, '一次施放只觸發一次釘子追擊：' + ev(A, 'nl').length);
    near(st(room, A).ccd[RK.cdUid], RK.cooldown - (room.time - castAt), 0.05, '冷卻');
    // 走不快
    const x0 = B.x; B.in.bits = IN.RIGHT; run(room, sec(1)); B.in.bits = 0;
    const moved = B.x - x0;
    assert(moved > 0.5 && moved < CH.base.speed * (1 - RK.slow) * 1.3, '減速中 1 秒走了 ' + moved.toFixed(1) + ' px');
    run(room, sec(RK.slowTime));
    assert(!B.bsl && room.slowOf(B) === 1, '時間到減速解除');
    return '各 ' + want + '、移速 ×' + (1 - RK.slow).toFixed(1) + '、1 秒只走 ' + moved.toFixed(1) + ' px';
  });
  await test('牆擋得住啟示的衝擊波', () => {
    const tw = Fd.thinWall(70), wx = tw.r.x, cy = tw.cy;
    setA(wx - 30, cy, 0, 1, 0, 0, 1); place(room, B, wx + tw.r.w + 16, cy, Math.PI); farAway(C, D); clearAll(room);
    assert(Math.hypot(B.x - A.x, B.y - A.y) < RK.radius, '在範圍裡');
    tap(room, A, IN.SKILL, 1); run(room, sec(RK.cast + 0.6));
    assert(cs(A, 19).length === 1 && hitsOn(A, B.id).length === 0 && !B.bsl && !B.nmk, '牆後的人不該中');
    return '牆後沒事';
  });

  // ================================================================== 誓約
  group('第二套 E「誓約」');
  await test('消耗 ' + VK.cost + ' 層加護（不夠就不發動、不進冷卻）；' + VK.duration + ' 秒內受到的傷害 ×' + VK.taken + '，不會被擊退、暈眩、釘住、沉默', () => {
    setA(OX, OY, 0, 1, VK.cost - 3, 0, 1); place(room, B, OX + 40, OY, Math.PI); farAway(C, D); clearAll(room);
    tap(room, A, IN.SKILL2);
    assert(cs(A, 7, VK.uid).length === 1 && cs(A, 7)[0][3] === 3 && !A.vow && st(room, A).ccd[VK.cdUid] === 0 && A.ob === VK.cost - 3, '層數不夠：' + JSON.stringify(cs(A, 7)));
    setA(OX, OY, 0, 1, 25, 0, 1); place(room, B, OX + 40, OY, Math.PI); clearAll(room);
    const castAt = room.time;
    tap(room, A, IN.SKILL2, 1);
    assert(cs(A, 1, VK.uid).length === 1 && A.ob === 25 - VK.cost && A.vow, '發動：加護 ' + A.ob);
    assert(ev(A, 'vw').length === 1 && ev(A, 'vw')[0][2] === 1 && Math.abs(ev(A, 'vw')[0][3] - VK.duration) < 0.01, 'vw 事件：' + JSON.stringify(ev(A, 'vw')));
    assert(st(room, A).seq && st(room, A).seq.ph === 'swear', '立誓的動作');
    // 立誓的動作中就已經生效：打不斷
    hurt(A, B, 50, { kb: 400, stun: 1 });
    assert(A.seq && A.kvx === 0 && A.stunUntil <= room.time, '立誓打不斷');
    run(room, sec(VK.cast + 0.2));
    assert(!A.seq && CH.vowOfBits(bitsOf(B, A.id)) && A.snap.me.vw > VK.duration - 1.5, '快照：' + [CH.vowOfBits(bitsOf(B, A.id)), A.snap.me.vw]);
    near(st(room, A).ccd[VK.cdUid], VK.cooldown - (room.time - castAt), 0.05, '冷卻');
    const hp0 = A.hp;
    hurt(A, B, 100, { kb: 400, stun: 1 });
    assert(hp0 - A.hp === Math.round(100 * VK.taken), '受到的傷害：' + (hp0 - A.hp));
    assert(A.kvx === 0 && A.kvy === 0 && A.stunUntil <= room.time && A.flinchUntil <= room.time, '不會被擊退、暈眩、打出硬直');
    assert(room.nailDown(A, B, 2, room.time) === false && !A.nl, '釘不住');
    room.debug(A, { cmd: 'mute', t: 3, by: B.id }); clearAll(room);
    tap(room, A, IN.SKILL, 1);
    assert(cs(A, 1, RK.uid).length === 1, '被震懾也照樣放得出技能');
    run(room, sec(RK.cast + RK.recover + 0.3));
    run(room, sec(VK.duration));
    assert(!A.vow && !CH.vowOfBits(bitsOf(B, A.id)) && ev(A, 'vw', (e) => e[2] === 0).length === 1, '時間到結束');
    const hp1 = A.hp;
    hurt(A, B, 100, { kb: 400, stun: 0.5 });
    assert(hp1 - A.hp === 100 && A.stunUntil > room.time, '結束之後照常受傷、會被暈眩');
    return '傷害 ×' + VK.taken + '、打不斷';
  });
  await test('誓約期間釘子追擊每命中一根回復 ' + VK.heal + ' 生命', () => {
    setA(OX, OY, 0, 1, 40, 0, 1); place(room, B, OX + 24, OY, Math.PI); farAway(C, D);
    tap(room, A, IN.SKILL2, 1); run(room, sec(VK.cast + 0.2));
    const n = CH.pursuits(OA, A.ob);
    assert(A.ob === 40 - VK.cost && n === 3, '剩 ' + A.ob + ' 層、追擊 ' + n + ' 次');
    A.hp = 100; clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    assert(nailHits(B.id).length === n && A.hp === 100 + VK.heal * n, '回復：' + A.hp + '（' + nailHits(B.id).length + ' 根）');
    assert(ev(A, 'vw', (e) => e[2] === 2).length === n && ev(A, 'vw', (e) => e[2] === 2)[0][3] === VK.heal, 'vw 事件：' + JSON.stringify(ev(A, 'vw')));
    return n + ' 根 +' + VK.heal * n;
  });

  // ================================================================== 保存神域的宣告（技能）
  group('第二套 C「保存神域的宣告」');
  const FX0 = OX + 200;
  await test('插錘 ' + PK.cast + ' 秒（先出現金色預警）→ 展開半徑 ' + PK.radius + ' px 的神域 ' + PK.duration + ' 秒；自己在裡面視為保存神域 ' + PK.stacks + ' 層（走進走出不會補血），離開就變回來', () => {
    setA(FX0, OY, Math.PI, 1, 25, 0, 1); farAway(B, C, D); clearAll(room);
    const hp0 = A.hp, castAt = room.time;
    tap(room, A, IN.SKILL3, 1);
    const tg = ev(A, 'tg'), c1 = cs(A, 1, PK.uid);
    assert(c1.length === 1 && c1[0][10] === 0 && tg.length === 1 && tg[0][2] === 1 && tg[0][5] === PK.radius && Math.abs(tg[0][8] - PK.cast) < 0.01, '預警：' + JSON.stringify(tg));
    run(room, sec(PK.cast) - 3);
    assert(st(room, A).fields.length === 0 && A.gd === 1, '插下去以前還沒有神域');
    run(room, 6);
    const df = ev(A, 'df');
    assert(df.length === 1 && df[0][1] === A.id && df[0][2] === 1 && df[0][5] === PK.radius && Math.abs(df[0][6] - PK.duration) < 0.01 && df[0][7] === 0, 'df 事件：' + JSON.stringify(df));
    near(df[0][3], FX0, 0.5, '神域的 x'); near(df[0][4], OY, 0.5, '神域的 y');
    assert(st(room, A).fields.length === 1 && A.gd === PK.stacks && A.gdb === 1 && A.gdx === PK.stacks, '視為 3 層：' + [A.gd, A.gdb, A.gdx]);
    assert(A.maxHp === Math.round(BM.stats.hp * (1 + DM.hp * PK.stacks)) && A.hp === hp0, '生命上限 ' + A.maxHp + '、生命不變 ' + A.hp);
    assert(CH.domainOfBits(BM, bitsOf(A, A.id)) === PK.stacks && A.snap.me.gd === PK.stacks, '快照的層數');
    assert(A.snap.gf && A.snap.gf.length === 1 && A.snap.gf[0][0] === A.id && A.snap.gf[0][3] === PK.radius && A.snap.gf[0][4] > PK.duration - 1, '快照的神域清單：' + JSON.stringify(A.snap.gf));
    near(st(room, A).ccd[PK.cdUid], PK.cooldown - (room.time - castAt), 0.05, '冷卻');
    run(room, sec(PK.recover + 0.2));
    // 換回第一套：C 是強化版
    tap(room, A, IN.SWAP); run(room, 2);
    assert(A.gi === 0 && A.cs[2].kind === 'sever', '在神域裡第一套的 C 換成強化版：' + A.cs[2].kind);
    // 離開：變回 1 層
    clearAll(room);
    room.debug(A, { cmd: 'tp', x: FX0 - PK.radius - 30, y: OY }); run(room, 2);
    assert(A.gd === 1 && A.gdx === 0 && A.maxHp === Math.round(BM.stats.hp * (1 + DM.hp)) && A.hp <= A.maxHp && A.cs[2].kind === 'crusade', '離開：' + [A.gd, A.maxHp, A.hp, A.cs[2].kind]);
    assert(ev(A, 'gd').length === 1 && ev(A, 'gd')[0][2] === 1 && ev(A, 'gd')[0][4] === 5, 'gd 事件：' + JSON.stringify(ev(A, 'gd')));
    // 走進走出不會補血
    A.hp = 200;
    for (let i = 0; i < 3; i++) { room.debug(A, { cmd: 'tp', x: FX0, y: OY }); run(room, 2); room.debug(A, { cmd: 'tp', x: FX0 - PK.radius - 30, y: OY }); run(room, 2); }
    assert(A.hp === 200, '走進走出：' + A.hp);
    // 時間到：神域結束
    run(room, sec(PK.duration));
    assert(st(room, A).fields.length === 0 && ev(A, 'df', (e) => e[2] === 2).length === 1 && !A.snap.gf, '結束：' + JSON.stringify(ev(A, 'df')));
    return '在裡面 3 層（上限 ' + Math.round(BM.stats.hp * (1 + DM.hp * PK.stacks)) + '），離開 1 層';
  });
  await test('神域裡的敵人減速 ' + Math.round(PK.slow * 100) + '%、每 ' + PK.nailEvery + ' 秒一波金釘（每根 ' + PK.nailDamage + ' × 倍率，落下前 ' + PK.nailWarn + ' 秒預警）；圈外沒事', () => {
    setA(FX0, OY, Math.PI, 1, 25, 0, 1);
    place(room, B, FX0 - 60, OY, 0); place(room, C, FX0 - PK.radius + 12, OY, 0); place(room, D, FX0 - PK.radius - PR - 24, OY, 0); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, sec(PK.cast) + 3);
    assert(st(room, A).fields.length === 1, '展開了');
    near(room.slowOf(B), 1 - PK.slow, 1e-6, '乙減速'); near(room.slowOf(C), 1 - PK.slow, 1e-6, '丙減速'); assert(room.slowOf(D) === 1 && room.slowOf(A) === 1, '圈外的丁和自己不減速');
    near(B.snap.me.cm, 1 - PK.slow, 0.011, '快照的移動倍率');
    run(room, sec(PK.nailEvery + PK.nailWarn) - 4);
    assert(hitsOn(A, B.id).length === 0, '第一波落下以前不扣血');
    const dn1 = ev(A, 'dn');
    assert(dn1.length === 1 && dn1[0][1] === A.id && dn1[0][5] === PK.radius && Math.abs(dn1[0][6] - PK.nailWarn) < 0.01 && dn1[0][7] === PK.nailRadius, 'dn 事件：' + JSON.stringify(dn1[0].slice(0, 8)));
    assert(dn1[0][8].length === (2 + PK.nailExtra) * 2, '一波：對準兩個人、另外 ' + PK.nailExtra + ' 根：' + dn1[0][8].length / 2);
    near(dn1[0][8][0], B.x, 1, '對準乙的位置');
    run(room, sec(3));
    const want = Math.round(PK.nailDamage * mult(PK.stacks)), nb = hitsOn(A, B.id, notNail), nc = hitsOn(A, C.id, notNail);
    assert(nb.length >= 5 && nb.length <= 9 && nb.every((e) => e[3] === want && e[7] === WC.charSkillWs2[2]), '乙挨的釘子：' + JSON.stringify(nb.map((e) => e[3])) + '（預期每根 ' + want + '）');
    assert(nc.length >= 5 && hitsOn(A, D.id).length === 0, '丙 ' + nc.length + ' 根、丁 ' + hitsOn(A, D.id).length);
    assert(ev(A, 'nl').length === 1, '整片神域只觸發一次釘子追擊：' + ev(A, 'nl').length);
    // 走開的人：釘子落在原本的位置，打不到
    room.debug(B, { cmd: 'tp', x: FX0 + 80, y: OY }); clearAll(room);
    run(room, sec(PK.nailWarn) - 2);
    assert(hitsOn(A, B.id).length === 0, '走開就躲得掉那一根');
    room.debug(B, { cmd: 'tp', x: far.x, y: far.y }); run(room, 3);
    assert(room.slowOf(B) === 1 || B.fsl, '離開神域');
    run(room, sec(0.4));
    assert(room.slowOf(B) === 1, '離開之後減速解除');
    return '每根 ' + want + '、乙 ' + nb.length + ' 根';
  });
  await test('結束時引爆：神域裡的敵人各受 ' + PK.burstDamage + ' × 倍率，身上有釘的標記的敵人（不管在哪裡）再受 ' + PK.markDamage + '，標記消失；施放者死了神域直接消失、不引爆', () => {
    setA(FX0, OY, Math.PI, 1, 0, 0, 1);
    place(room, B, FX0 - 60, OY, 0); place(room, C, FX0 - 90, OY + 20, 0); place(room, D, FX0 - PK.radius - PR - 40, OY, 0);
    tap(room, A, IN.SKILL3, 1); run(room, sec(PK.cast + PK.duration - 0.6));
    room.debug(C, { cmd: 'nmark', t: 8, by: A.id }); room.debug(D, { cmd: 'nmark', t: 8, by: A.id });
    assert(st(room, A).fields.length === 1, '還沒結束');
    clearAll(room);
    run(room, sec(0.9));
    const m3 = mult(PK.stacks), last = (id) => hitsOn(A, id, (e) => e[13] === 1);
    const df = ev(A, 'df');
    assert(df.length === 1 && df[0][2] === 2 && df[0][6] === 3, '引爆的事件：' + JSON.stringify(df));
    assert(last(B.id).length === 1 && last(B.id)[0][3] === Math.round(PK.burstDamage * m3), '乙（在裡面）：' + JSON.stringify(last(B.id).map((e) => e[3])));
    assert(last(C.id).length === 1 && last(C.id)[0][3] === Math.round((PK.burstDamage + PK.markDamage) * m3), '丙（在裡面、有標記）：' + JSON.stringify(last(C.id).map((e) => e[3])));
    assert(last(D.id).length === 1 && last(D.id)[0][3] === Math.round(PK.markDamage * m3), '丁（在外面、有標記）：' + JSON.stringify(last(D.id).map((e) => e[3])));
    assert(!C.nmk && !D.nmk && ev(A, 'nmx').length === 2, '標記消失：' + JSON.stringify(ev(A, 'nmx')));
    assert(A.gd === 1 && A.gdx === 0, '結束之後變回 1 層');
    // 施放者死了：直接消失
    setA(FX0, OY, Math.PI, 1, 0, 0, 1); place(room, B, FX0 - 60, OY, 0); farAway(C, D);
    tap(room, A, IN.SKILL3, 1); run(room, sec(PK.cast + 1));
    clearAll(room);
    const b0 = B.hp;
    room.kill(A, null, { w: 0, dir: 0 }); run(room, sec(0.3));
    assert(st(room, A).fields.length === 0 && ev(B, 'df').length === 1 && ev(B, 'df')[0][2] === 0 && B.hp === b0, '消失、不引爆：' + JSON.stringify(ev(B, 'df')));
    A.respawnAt = 0; run(room, 2);
    return '裡面 ' + Math.round(PK.burstDamage * m3) + '、有標記再 +' + Math.round(PK.markDamage * m3);
  });

  // ================================================================== 被動「保存神域的宣告」
  group('被動「保存神域的宣告」');
  await test('保存神域 3 層時受到致命傷：不會死，立刻自動展開神域（不進冷卻），神域結束以前生命鎖在 1；觸發後降回 1 層；每條命一次', () => {
    setA(FX0, OY, Math.PI, 3, 25); place(room, B, FX0 - 30, OY, 0); farAway(C, D); clearAll(room);
    assert(A.gd === 3 && A.gdb === 3 && A.snap.me.ls[0] === LS.uses, '3 層：' + [A.gd, A.snap.me.ls]);
    hurt(A, B, 99999);
    assert(A.alive && A.hp === 1, '沒死：生命 ' + A.hp);
    run(room, 2);
    const ls = ev(A, 'ls'), df = ev(A, 'df'), c1 = cs(A, 1, PK.uid);
    assert(ls.length === 1 && ls[0][1] === A.id && Math.abs(ls[0][2] - PK.duration) < 0.01 && ls[0][3] === LS.drop, 'ls 事件：' + JSON.stringify(ls));
    assert(df.length === 1 && df[0][2] === 1 && df[0][7] === 1 && st(room, A).fields.length === 1 && st(room, A).fields[0].auto, '神域馬上展開（被動觸發的）：' + JSON.stringify(df));
    assert(c1.length === 1 && c1[0][10] === 1 && st(room, A).seq, '照樣做插錘的動作：' + JSON.stringify(c1));
    assert(st(room, A).ccd[PK.cdUid] === 0, '不進冷卻');
    assert(A.gdb === LS.drop && A.gd === PK.stacks, '降回 ' + A.gdb + ' 層（在神域裡視為 ' + A.gd + ' 層）');
    assert(A.snap.me.ls[0] === 0 && A.snap.me.ls[1] > PK.duration - 1, '快照：' + JSON.stringify(A.snap.me.ls));
    // 鎖住：怎麼打都剩 1
    hurt(A, B, 99999); hurt(A, B, 99999, { pure: true });
    assert(A.alive && A.hp === 1, '生命鎖在 1：' + A.hp);
    room.debug(A, { cmd: 'tp', x: FX0 + PK.radius + 40, y: OY }); run(room, 3);
    assert(A.gd === LS.drop, '走出神域：' + A.gd + ' 層');
    hurt(A, B, 99999);
    assert(A.alive && A.hp === 1, '走出神域也還鎖著');
    run(room, sec(PK.duration));
    assert(st(room, A).fields.length === 0 && st(room, A).lsLock === 0 && A.gd === LS.drop, '神域結束');
    A.hp = 50; hurt(A, B, 99999); run(room, 2);
    assert(!A.alive, '神域結束之後就會死（這條命用過了）');
    A.respawnAt = 0; run(room, 2);
    assert(A.alive && A.lsN === 0 && A.snap.me.ls[0] === LS.uses, '重生後補滿');
    return '撐過一次、之後照樣會死';
  });
  await test('層數不到 3 不觸發；站在自己手動展開的神域裡「視為 3 層」的不算；用過一次之後再疊回 3 層也不觸發', () => {
    setA(FX0, OY, Math.PI, 2, 25); place(room, B, FX0 - 30, OY, 0); farAway(C, D);
    hurt(A, B, 99999); run(room, 2);
    assert(!A.alive, '2 層：照樣死');
    setA(FX0, OY, Math.PI, 1, 25, 0, 1); place(room, B, FX0 - 30, OY, 0);
    tap(room, A, IN.SKILL3, 1); run(room, sec(PK.cast + PK.recover + 0.3));
    assert(A.gd === 3 && A.gdb === 1 && st(room, A).fields.length === 1, '在自己的神域裡');
    hurt(A, B, 99999); run(room, 2);
    assert(!A.alive && st(room, A).fields.length === 0, '視為 3 層的不算：照樣死');
    setA(FX0, OY, Math.PI, 3, 25); place(room, B, FX0 - 30, OY, 0);
    hurt(A, B, 99999); run(room, sec(PK.duration + 1));
    room.debug(A, { cmd: 'domain', n: 3 }); run(room, 2);
    assert(A.alive && A.gdb === 3 && A.lsN === 1, '再疊回 3 層');
    hurt(A, B, 99999); run(room, 2);
    assert(!A.alive, '這條命用過了：照樣死');
    A.respawnAt = 0; run(room, 2);
    return '只有真正的 3 層、而且每條命一次';
  });
  await test('處決（血之冊封那一類）算一次致命傷害：觸發、不會被處決；生命鎖住的期間也處決不了', () => {
    setA(FX0, OY, Math.PI, 3, 25); place(room, B, FX0 - 30, OY, 0); farAway(C, D); clearAll(room);
    const done = room.slay(A, B, { w: 0, dir: 0 });
    assert(done === false && A.alive && A.hp === 1 && ev(A, 'ls').length === 0, '處決被擋下來');
    run(room, 2);
    assert(ev(A, 'ls').length === 1 && st(room, A).fields.length === 1, '觸發了');
    assert(room.slay(A, B, { w: 0, dir: 0 }) === false && A.alive, '鎖住的期間處決不了');
    run(room, sec(PK.duration + 0.5));
    assert(room.slay(A, B, { w: 0, dir: 0 }) === true && !A.alive, '結束之後處決得了');
    A.respawnAt = 0; run(room, 2);
    return '處決也擋得下來';
  });

  // ================================================================== 喪屍模式、電腦對手
  group('合作模式、電腦對手');
  await test('喪屍模式：啟示、神域（減速、金釘、引爆）都不會影響隊友，喪屍照樣中', () => {
    const zr = new Room('z', { mode: 'zombie', map: 'base', testHooks: true, critMode: 'off', maxPlayers: 8 });
    const P = join(zr, '經理'), Q = join(zr, '隊友');
    zr.debug(P, { cmd: 'char', id: 'brandmgr' }); zr.debug(P, { cmd: 'kit', w: null });
    run(zr, 2); zr.debug(P, { cmd: 'zfreeze', on: true });
    zr.debug(P, { cmd: 'reset' }); zr.debug(P, { cmd: 'domain', n: 1, full: true }); zr.debug(P, { cmd: 'set', i: 1 }); if (P.gi !== 1) { P.gi = 1; zr.syncSkills(P); }
    zr.debug(P, { cmd: 'tp', x: FX0, y: OY, aim: 0 }); zr.debug(Q, { cmd: 'tp', x: FX0 - 50, y: OY + 8, aim: 0 });
    const zz = zr.debug(P, { cmd: 'zspawn', x: FX0 - 70, y: OY - 6, kind: 'zombie' }), zm = zr.byId.get(zz.id);
    zr.debug(P, { cmd: 'noinvuln' }); zr.debug(Q, { cmd: 'noinvuln' });
    run(zr, 2); zm.hp = 99999; zm.maxHp = 99999;
    const q0 = Q.hp, z0 = zm.hp;
    P.bits = 0; tap(zr, P, IN.SKILL, 1); run(zr, sec(RK.cast + 0.6));
    assert(Q.hp === q0 && !Q.bsl && !Q.nmk && zm.hp < z0 && zm.bsl && zm.nmk, '啟示：隊友 ' + [Q.hp, !!Q.bsl, !!Q.nmk] + '、喪屍 ' + [zm.hp < z0, !!zm.bsl, !!zm.nmk]);
    P.bits = 0; tap(zr, P, IN.SKILL3, 1); run(zr, sec(PK.cast + 2.5));
    assert(zr.slowOf(Q) === 1 && !Q.fsl && zm.fsl, '神域的減速：隊友 ' + zr.slowOf(Q) + '、喪屍 ' + !!zm.fsl);
    const z1 = zm.hp;
    run(zr, sec(PK.duration));
    assert(Q.hp === q0 && zm.hp < z1, '金釘和引爆：隊友 ' + Q.hp + '／' + q0 + '、喪屍 ' + zm.hp + '／' + z1);
    return '隊友沒事';
  });
  await test('電腦對手拿品牌經理：會換技能組，兩套的技能都會用', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'brandmgr' }, { testChars: true }) });
    bp.socket = null; bp.bot = true;
    assert(bp.chr.id === 'brandmgr', '電腦的角色：' + bp.chr.id);
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const ln = H.finder(r.map).lane(330);
    const step = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); r.onInput(t, [++t.in.seq, 0, 0, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); if (each) each(i); } };
    r.debug(bp, { cmd: 'reset' }); r.debug(t, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 40, y: ln.y }); r.debug(t, { cmd: 'tp', x: ln.x + 160, y: ln.y });
    const keep = () => {
      t.hp = t.maxHp; bp.hp = bp.maxHp; t.invulnUntil = 0;
      if (!t.nl && !t.grabbedBy && (t.x < ln.x + 20 || t.x > ln.x + 310 || Math.abs(t.y - ln.y) > 10)) { t.x = ln.x + 160; t.y = ln.y; t.kvx = 0; t.kvy = 0; }
    };
    step(sec(60), keep);
    const used = new Set(evs.filter((e) => e[0] === 'cs' && e[2] === 1).map((e) => e[5]));
    assert(evs.some((e) => e[0] === 'st'), '有換技能組');
    assert(used.has(QK.uid) && used.has(RK.uid) && used.has(VK.uid) && used.has(PK.uid), '用過的技能（uid）：' + JSON.stringify(Array.from(used)));
    return '兩套都用了（uid ' + Array.from(used).sort((a, b) => a - b).join('、') + '）';
  });

  // ================================================================== Boss 版（Boss 模式的品牌經理）
  group('Boss 版');
  const MODES = require('../shared/modes.js'), BCFG = MODES.get('boss').boss;
  const bossFight = (n) => {
    const r = new Room('b', { mode: 'boss', map: 'ruins', boss: 'boss_brandmgr', testHooks: true, critMode: 'off', maxPlayers: 16 }), ps = [];
    for (let i = 0; i < n; i++) { const p = join(r, '玩家' + i, { loadout: { c: 'vampire', t: null, e: {} } }); ps.push(p); }
    run(r, 3); r.debug(ps[0], { cmd: 'boss', now: true, freeze: true }); run(r, 3);
    assert(r.boss.state === 3, '應該在戰鬥中：' + r.boss.state);
    return { r, ps, b: r.boss.p, F: r.boss, dbg: (d) => r.debug(ps[0], Object.assign({ cmd: 'boss' }, d || {})) };
  };
  const put = (r, p, x, y) => { r.debug(p, { cmd: 'reset' }); r.debug(p, { cmd: 'tp', x, y, aim: 0 }); p.in.aim = 0; p.in.bits = 0; p.invulnUntil = 0; };
  const B1 = CH.skillsFor(BOSS, null, 0), B2 = CH.skillsFor(BOSS, null, 1), BR = B2[0], BV = B2[1], BP = B2[2];
  await test('Boss 的巨錘跟著階段升階：第二、三階段進場時「保存」至少 ' + BOSS.boss.phases[1].relic + '、' + BOSS.boss.phases[2].relic + ' 層；平常每 ' + BOSS.relic.every + ' 秒給「神域層數 × ' + BOSS.relic.per + '」', () => {
    const { r, ps: [A], b, dbg } = bossFight(1);
    assert(b.chr.id === 'boss_brandmgr' && b.pv === 0 && b.gd === 1 && b.gdb === 1, '第一階段：' + [b.pv, b.gd]);
    dbg({ phase: 1 });
    assert(b.gd === 2 && b.pv === BOSS.boss.phases[1].relic && CH.relicTier(BOSS.relic, b.pv) === 1, '第二階段：神域 ' + b.gd + '、保存 ' + b.pv);
    b.pvAt = r.time + 0.1; run(r, sec(0.3));
    assert(b.pv === BOSS.boss.phases[1].relic + 2 * BOSS.relic.per, '時間到再給：' + b.pv);
    dbg({ phase: 2 }); run(r, 1);
    assert(b.gd === 3 && b.pv === BOSS.boss.phases[2].relic && CH.relicTier(BOSS.relic, b.pv) === 2, '第三階段：神域 ' + b.gd + '、保存 ' + b.pv);
    assert(ev(A, 'pv', (e) => e[1] === b.id && e[4] > e[5]).length === 2 && ev(A, 'pv').length === 3, '升階的事件：' + JSON.stringify(ev(A, 'pv')));
    assert(r.cOf(b)[2].kind === 'sever', '第三階段第一套的 C 是強化版：' + r.cOf(b)[2].kind);
    return '保存 0 → ' + BOSS.boss.phases[1].relic + ' → ' + BOSS.boss.phases[2].relic;
  });
  await test('Boss 會放啟示（預警 ' + BR.cast + ' 秒，圈裡的人緩速 ' + Math.round(BR.slow * 100) + '% 並被刻上標記；走出圈外躲得掉）', () => {
    const { r, ps: [A, C], b, F, dbg } = bossFight(2);
    dbg({ freeze: false, rest: 99, tp: { x: 560, y: 400 } });
    let cast = null;
    for (let t = 0; t < 8 && !cast; t++) {
      dbg({ tp: { x: 560, y: 400 }, rest: 99 }); b.ccd = r.zeroCcd(b);
      put(r, A, 620, 400); put(r, C, 560 + BR.radius + 60, 400); clearAll(r);
      dbg({ use: 'revelation', on: A.id });
      run(r, sec(3), () => { A.hp = A.maxHp; C.hp = C.maxHp; if (!cast) cast = ev(A, 'cs', (e) => e[1] === b.id && e[2] === 1 && e[5] === BR.uid)[0] || null; return !!cast && ev(A, 'cs', (e) => e[1] === b.id && e[2] === 19).length > 0 && !!A.nmk; });
    }
    assert(cast, 'Boss 沒有放啟示：' + JSON.stringify(dbg()));
    const tg = ev(A, 'tg', (e) => e[1] === b.id && e[2] === 1 && e[5] === BR.radius);
    assert(tg.length === 1 && Math.abs(tg[0][8] - BR.cast) < 0.01 && b.gi === 1, '預警：' + JSON.stringify(tg));
    assert(A.nmk && A.nmk.o === b.id && A.bsl && Math.abs(A.bsl.mult - (1 - BR.slow)) < 1e-6, '圈裡的人：' + JSON.stringify([!!A.nmk, A.bsl]));
    assert(!C.nmk && !C.bsl, '圈外的人沒事');
    return '緩速 ×' + (1 - BR.slow).toFixed(1) + '、刻上標記';
  });
  await test('Boss 會展開神域（' + BP.duration + ' 秒）：金釘落下前有預警、電腦隊友看得到危險區；結束前 ' + BP.burstWarn + ' 秒整片亮出預警，走出去就不會被炸到', () => {
    const { r, ps: [A, C], b, F, dbg } = bossFight(2);
    dbg({ freeze: false, rest: 99, phase: 1, tp: { x: 560, y: 400 } });
    let open = null;
    for (let t = 0; t < 8 && !open; t++) {
      dbg({ tp: { x: 560, y: 400 }, rest: 99 }); b.ccd = r.zeroCcd(b);
      put(r, A, 610, 400); put(r, C, 560, 460); clearAll(r);
      dbg({ use: 'proclaim', on: A.id });
      run(r, sec(4), () => { A.hp = A.maxHp; C.hp = C.maxHp; open = ev(A, 'df', (e) => e[1] === b.id && e[2] === 1)[0] || null; return !!open; });
    }
    assert(open && open[5] === BP.radius && Math.abs(open[6] - BP.duration) < 0.01 && r.fields.length === 1, 'Boss 沒有展開神域：' + JSON.stringify(dbg()));
    assert(b.gd === BP.stacks && b.gdb === 2, 'Boss 在自己的神域裡視為 ' + b.gd + ' 層（真正 ' + b.gdb + '）');
    dbg({ freeze: true }); clearAll(r);                   // 神域開了之後 Boss 停住（不然牠會走動、揮錘把人打出去）
    // 甲留在裡面（固定在一個位置）、丙走出去
    const fx = r.fields[0].x, fy = r.fields[0].y, hold = () => { A.x = fx + 40; A.y = fy; A.kvx = 0; A.kvy = 0; };
    put(r, C, fx + BP.radius + 70, fy); hold();
    let warned = -1, tWarn = 0;
    run(r, sec(BP.duration - BP.burstWarn - 0.4) - 2, () => { A.hp = A.maxHp; C.hp = C.maxHp; hold(); });
    assert(ev(A, 'dn', (e) => e[1] === b.id).length >= 3 && F.warns.length > 0, '金釘和危險區：' + ev(A, 'dn').length + ' 波、' + F.warns.length + ' 個危險區');
    assert(Math.abs(r.slowOf(A) - (1 - BP.slow)) < 1e-6 && r.slowOf(C) === 1, '裡面的人減速：' + r.slowOf(A));
    assert(ev(A, 'tg', (e) => e[1] === b.id && e[5] === BP.radius).length === 0, '還沒亮引爆的預警');
    A.hp = A.maxHp; clearAll(r);
    run(r, sec(BP.burstWarn + 0.8), () => { hold(); if (warned < 0 && ev(A, 'tg', (e) => e[1] === b.id && e[2] === 1 && e[5] === BP.radius).length) { warned = r.time; } if (!tWarn && ev(A, 'df', (e) => e[1] === b.id && e[2] === 2).length) tWarn = r.time; });
    const tg = ev(A, 'tg', (e) => e[1] === b.id && e[2] === 1 && e[5] === BP.radius), end = ev(A, 'df', (e) => e[1] === b.id && e[2] === 2);
    assert(tg.length === 1 && end.length === 1 && tWarn - warned > BP.burstWarn - 0.15, '引爆前的預警：' + JSON.stringify(tg) + '（提早 ' + (tWarn - warned).toFixed(2) + ' 秒）');
    const burst = ev(A, 'hit', (e) => e[1] === A.id && e[2] === b.id && e[13] === 1 && e[7] === WC.charSkillWs2[2]);
    assert(burst.length === 1 && burst[0][3] > 0 && burst[0][3] < A.maxHp * 0.6, '留在裡面的人被炸到（但不會一下就死）：' + JSON.stringify(burst.map((e) => e[3])) + '／' + A.maxHp);
    assert(ev(C, 'hit', (e) => e[1] === C.id && e[13] === 1).length === 0, '走出去的人沒事');
    assert(b.gd === 2 && r.fields.length === 0, '結束之後變回第二階段的層數：' + b.gd);
    return '引爆 ' + burst[0][3] + '（生命 ' + A.maxHp + '）、預警提早 ' + (tWarn - warned).toFixed(1) + ' 秒';
  });
  await test('Boss 的被動：第三階段被打到沒血不會倒下——自動展開神域、生命鎖在 1；神域結束之後再打一下才倒下（一場一次）；前兩個階段不會觸發', () => {
    let { r, ps: [A], b, F, dbg } = bossFight(1);
    dbg({ phase: 2, tp: { x: 560, y: 400 } }); put(r, A, 560 + BP.radius + 80, 400); A.invulnUntil = Infinity; clearAll(r);
    assert(b.gdb === BOSS.laststand.at && r.lastStandReady(b), '第三階段：可以觸發');
    b.invulnUntil = 0; b.hp = 50;
    hurt2(r, b, A, 150);
    run(r, 2);
    assert(b.alive && b.hp === 1 && F.state === 3, '沒有倒下：生命 ' + b.hp + '、狀態 ' + F.state);
    const ls = ev(A, 'ls', (e) => e[1] === b.id), df = ev(A, 'df', (e) => e[1] === b.id && e[2] === 1);
    assert(ls.length === 1 && Math.abs(ls[0][2] - BP.duration) < 0.01 && df.length === 1 && df[0][7] === 1 && r.fields.length === 1, '自動展開神域：' + JSON.stringify([ls, df]));
    assert(b.gdb === BOSS.laststand.drop, '真正的層數降回 ' + b.gdb);
    for (let i = 0; i < 5; i++) { b.invulnUntil = 0; hurt2(r, b, A, 150); run(r, 3); }
    assert(b.alive && b.hp === 1 && F.state === 3, '鎖住的期間打不倒');
    run(r, sec(BP.duration + 0.3));
    assert(r.fields.length === 0 && b.alive && b.hp === 1 && b.gd === BOSS.laststand.drop, '神域結束：還站著、剩 1 點、神域 ' + b.gd + ' 層');
    b.invulnUntil = 0; hurt2(r, b, A, 20); run(r, 2);
    assert(!b.alive && F.state === 5, '再打一下就倒下：' + F.state);
    // 前兩個階段：照常倒下
    ({ r, ps: [A], b, F, dbg } = bossFight(1));
    dbg({ phase: 1 }); A.invulnUntil = Infinity; b.invulnUntil = 0; b.hp = 50;
    assert(!r.lastStandReady(b), '第二階段不會觸發');
    hurt2(r, b, A, 150); run(r, 2);
    assert(!b.alive && F.state === 5 && ev(A, 'ls').length === 0, '第二階段照常倒下');
    return '撐 ' + BP.duration + ' 秒、之後一下就倒';
  });
  await test('Boss 會立誓約（要有 ' + (BV.cost + BOSS.oath.per) + ' 層加護）：' + BV.duration + ' 秒內受到的傷害 ×' + BV.taken, () => {
    const { r, ps: [A, C], b, dbg } = bossFight(2);
    dbg({ freeze: false, rest: 99, phase: 2, tp: { x: 560, y: 400 } });
    r.oathGain(b, BV.cost + BOSS.oath.per - b.ob, 3);
    let got = false;
    for (let t = 0; t < 8 && !got; t++) {
      dbg({ tp: { x: 560, y: 400 }, rest: 99 }); b.ccd = r.zeroCcd(b);
      put(r, A, 620, 400); put(r, C, 560, 470);
      dbg({ use: 'vow', on: A.id });
      run(r, sec(2.5), () => { A.hp = A.maxHp; C.hp = C.maxHp; return (got = !!b.vow); });
    }
    assert(got && b.ob === BOSS.oath.per, 'Boss 沒有立誓：' + JSON.stringify(dbg()) + '、加護 ' + b.ob);
    dbg({ freeze: true }); run(r, 2);
    b.invulnUntil = 0; const h0 = b.hp; hurt2(r, b, A, 100);
    assert(h0 - b.hp === Math.round(100 * BV.taken), '受到的傷害：' + (h0 - b.hp));
    return '傷害 ×' + BV.taken;
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
