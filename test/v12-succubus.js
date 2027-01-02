'use strict';
/*
 * PIXEL ARENA - 正式角色「魅魔」（V0.12）的測試
 *
 * 和 test/v11-dullahan.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 succubus、shared/weapons.js 的 tailwhip / gluttony），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:succubus
 */
const path = require('path');
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const Lilim = require('../public/js/lilim.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout, ACT } = W;
const WC = W.weaponConfig, WI = WC.index;
const TICK = CFG.TICK_RATE, PR = CFG.PLAYER_R;
const SU = CH.get('succubus');
const WHIP = WEAPONS[WI.tailwhip], MAW = WEAPONS[WI.gluttony];
const S1 = CH.skillsFor(SU, null, 0), S2 = CH.skillsFor(SU, null, 1);
const KISS = S1[0], ABYSS = S1[1], HAZE = S1[2], PRIDE = S2[0], WRATH = S2[1], ENVY = S2[2];
const CR = SU.craving, NB = SU.noble, AB = SU.abject, CM = SU.charm;
const RM = NB.skillRange;                              // 第二階段起技能範圍的倍率
const W1 = WC.charSkillWs, W2 = WC.charSkillWs2;       // 第一套、第二套 Q / E / C 的傷害代號

CH.define({ id: 't_tank12', name: '測試厚血', stats: { hp: 300 }, weapons: ['bat'] });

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
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === (id || p.id)) : null);
const sxOf = (p, id) => { const r = p.snap && p.snap.sx ? p.snap.sx.find((x) => x[0] === (id || p.id)) : null; return CH.lureOf(r ? r[1] : 0); };
const st = (room, p) => room.debug(p, {});
const poke = (room, v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));

(async () => {
  console.log('PIXEL ARENA 正式角色「魅魔」測試');

  const room = mkRoom({ map: 'base' });           // 基地：有一塊 320 × 100 的空地
  const A = join(room, '魅'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  let far = null;
  for (let y = 40; y < map.PH - 40 && !far; y += 8) for (let x = 40; x < map.PW - 40; x += 8) {
    if ((Math.abs(y - OY) > 300 || Math.abs(x - OX) > 600) && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到放旁觀者的位置');
  const farAway = (...ps) => ps.forEach((p, i) => place(room, p, far.x + i * 3, far.y, 0));
  const as = (p, id, w) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: w || null }); };
  const tank = (...ps) => ps.forEach((p) => as(p, 't_tank12'));
  // 把魅魔放好，設成第 n 階、第 gi 套技能組（place 會把階段清回第一階）
  const setA = (x, y, aim, stage, gi) => {
    place(room, A, x, y, aim);
    if (stage > 1) room.debug(A, { cmd: 'lure', kills: (stage - 1) * CR.per });
    if (gi) room.debug(A, { cmd: 'set', i: 1 });
    A.hp = A.maxHp;
  };
  as(A, 'succubus');
  tank(B, C, D);
  room.debug(A, { cmd: 'lure', roll: 'off' });      // 卑賤之物的機率先關掉（要測的那幾項自己打開）
  run(room, 2);

  // ================================================================== 設定檔
  group('設定檔');
  await test('魅魔是正式角色：加在清單最後（編號 17，排在杜拉罕後面），不用開關就選得到；前面的編號都沒動', () => {
    assert(SU.idx === 17 && CH.at(17) === SU && CH.at(16).id === 'dullahan', '編號：' + SU.idx);
    assert(!SU.test && !SU.npc && !SU.retired && SU.name === '魅魔', '正式角色');
    assert(CH.allowed('succubus') && CH.visible().map((c) => c.id).filter((id) => !/^t_/.test(id)).join() === 'vampire,wendigo,lich,dullahan,succubus,marksman,skinwalker,yulefiend,miko,fortuna,phantom,goliath,conductor,banshee,happyrose,lindworm,hound,lunarknight,imperial,ruyi,damagecontrol', '選單：' + CH.visible().map((c) => c.id));
    assert(Loadout.normalize({ c: 'succubus' }, { testChars: false }).c === 'succubus', '配置');
    const order = CH.list.slice(0, 17).map((c) => c.id).join();
    assert(order === 'default,blade,vampire,wendigo,lich,zombie,infected,carrion,scavenger,wolf,sovereign,brandmgr,boss_sovereign,boss_brandmgr,bloodling,nailsworn,dullahan', '前面的編號不能動：' + order);
    assert(WI.tailwhip === 61 && WI.gluttony === 62 && WI.thornblade === 59 && WI.char_skill_mount === 60, '武器代號：' + [WI.tailwhip, WI.gluttony]);
    assert(W.LOADOUT.examples.some((x) => x.loadout.c === 'succubus'), '範例配置');
    assert(ACT.WRATH === 40 && ACT.LURE === 41 && Object.keys(ACT).filter((k) => ACT[k] === 40 || ACT[k] === 41).length === 2, '動作代號');
    return '編號 17；武器代號 61、62';
  });
  await test('數值：生命 100、移速 +10%；惡魔尾鞭 18／40 px／0.5 秒；暴食的渴望 22／200 px／0.9 秒、命中回復 4、不耗彈藥', () => {
    assert(SU.stats.hp === 100, '生命：' + SU.stats.hp);
    near(SU.stats.speed / CH.get(CH.baseId).stats.speed, 1.1, 0.001, '移速倍率');
    assert(SU.weapons.join() === 'tailwhip,gluttony' && SU.stageLocks.gluttony === 2, '武器：' + SU.weapons + JSON.stringify(SU.stageLocks));
    assert(WHIP.type === 'melee' && WHIP.charOnly === 'succubus' && WHIP.damage === 18 && WHIP.range === 40 && WHIP.cooldown === 0.5 && WHIP.body, '尾鞭：' + JSON.stringify([WHIP.damage, WHIP.range, WHIP.cooldown]));
    assert(MAW.type === 'gun' && MAW.charOnly === 'succubus' && MAW.damage === 22 && MAW.range === 200 && MAW.cooldown === 0.9 && MAW.hitHeal === 4 && MAW.noAmmo && MAW.maw, '巨口：' + JSON.stringify([MAW.damage, MAW.range, MAW.cooldown, MAW.hitHeal]));
    assert(SU.look.tall && SU.look.head === 'succubus', '外觀');
    return '尾鞭每秒 ' + (WHIP.damage / WHIP.cooldown) + '、巨口每秒 ' + (MAW.damage / MAW.cooldown).toFixed(1);
  });
  await test('兩套技能組（同一格共用冷卻、第二套第二階段解鎖）和六個技能的數字照需求', () => {
    assert(SU.sets && SU.sets.shared && SU.sets.lockStage === 2 && SU.sets.list[0].name === '誘惑' && SU.sets.list[1].name === '七宗罪', '技能組：' + JSON.stringify([SU.sets.shared, SU.sets.lockStage]));
    assert([KISS, ABYSS, HAZE].every((k, i) => k.cdUid === k.uid && [PRIDE, WRATH, ENVY][i].cdUid === k.uid), '同一格的兩招共用冷卻（V0.73.1）');
    assert(KISS.kind === 'kiss' && KISS.name === '誘惑' && KISS.damage === 25 && KISS.charm === 1.2 && KISS.leech === 0.2 && KISS.cooldown === 10 && KISS.key === 'Q', 'Q1');
    assert(ABYSS.kind === 'abyss' && ABYSS.name === '魅惑的深淵' && ABYSS.radius === 60 && ABYSS.duration === 4 && ABYSS.dps === 10 && ABYSS.slow === 0.4 && ABYSS.stay === 2 && ABYSS.charm === 1 && ABYSS.cooldown === 14 && ABYSS.key === 'E', 'E1');
    assert(HAZE.kind === 'haze' && HAZE.name === '粉紅慾望' && HAZE.charge === 1 && HAZE.radius === 100 && HAZE.duration === 6 && HAZE.every === 1 && HAZE.stacks === 3 && HAZE.charm === 2 && HAZE.drain === 40 && HAZE.heal === 0.5 && HAZE.cooldown === 26 && HAZE.key === 'C', 'C1');
    assert(PRIDE.kind === 'pride' && PRIDE.name === '傲慢的指引' && PRIDE.range === 180 && PRIDE.damage === 15 && PRIDE.mark === 5 && PRIDE.bonus === 0.2 && PRIDE.cooldown === 9, 'Q2');
    assert(WRATH.kind === 'wrath' && WRATH.name === '暴怒的粉碎' && WRATH.range === 90 && WRATH.markRange === 180 && WRATH.radius === 50 && WRATH.damage === 40 && WRATH.stun === 0.5 && WRATH.lowHp === 0.5 && WRATH.cooldown === 9, 'E2');
    assert(ENVY.kind === 'envy' && ENVY.name === '嫉妒的奪取' && ENVY.range === 120 && ENVY.damage === 20 && ENVY.duration === 6 && ENVY.weaken === 0.2 && ENVY.boost === 0.2 && ENVY.mute === 3 && ENVY.cooldown === 24, 'C2');
    return '第一套 ' + S1.map((k) => k.name).join('／') + '；第二套 ' + S2.map((k) => k.name).join('／');
  });
  await test('被動的資料：貪求三個階段、高貴的品格（技能範圍 +20%）與名稱的註解、自我卑賤化、魅惑；狀態位元來回換算', () => {
    assert(CR.name === '貪求' && CR.stack === '無止境的渴望' && CR.per === 2 && CR.tiers.length === 3, '貪求');
    const m1 = CH.cravingMods(CR, 1), m2 = CH.cravingMods(CR, 2), m3 = CH.cravingMods(CR, 3);
    assert(m1.hpAdd === 25 && m1.attackSpeed === 1.2 && Math.abs(m1.moveMult - 1.05) < 1e-9 && !m1.form && m1.cooldown === 1, '第一階段：' + JSON.stringify(m1));
    assert(m2.form && Math.abs(m2.cooldown - 0.85) < 1e-9 && m2.hpAdd === 25 && CR.tiers[1].weapon === 'gluttony' && CR.tiers[1].set, '第二階段：' + JSON.stringify(m2));
    assert(Math.abs(m3.range - 1.3) < 1e-9 && Math.abs(m3.damage - 1.15) < 1e-9 && m3.abject === 2 && Math.abs(m3.cooldown - 0.85) < 1e-9, '第三階段：' + JSON.stringify(m3));
    assert(CH.cravingStage(CR, 0) === 1 && CH.cravingStage(CR, 1) === 1 && CH.cravingStage(CR, 2) === 2 && CH.cravingStage(CR, 3) === 2 && CH.cravingStage(CR, 4) === 3 && CH.cravingStage(CR, 99) === 3, '幾人升階');
    assert(CH.cravingNext(CR, 0) === 2 && CH.cravingNext(CR, 1) === 1 && CH.cravingNext(CR, 2) === 2 && CH.cravingNext(CR, 4) === 0, '還差幾人');
    assert(NB.name === '陽具享樂' && NB.state === '高貴的品格' && NB.at === 2 && NB.skillRange === 1.2, '高貴的品格');
    assert(NB.note === '※ 精神分析術語（拉岡）。『陽具』在此是象徵欲望與權力的符號，不是指性器官；『享樂』指永遠無法真正滿足的追求。', '註解：' + NB.note);
    assert(!CH.nobleOn(SU, 1) && CH.nobleOn(SU, 2) && CH.skillRangeMult(SU, 1) === 1 && CH.skillRangeMult(SU, 3) === 1.2, '什麼時候生效');
    assert(AB.name === '自我卑賤化' && AB.state === '卑賤之物' && AB.chance === 0.25 && AB.time === 3 && AB.damage === 15 && AB.slow === 0.25 && AB.lock === 4, '自我卑賤化');
    assert(CM.name === '魅惑' && CM.immune === 3 && CM.speed > 0 && CM.speed < 1, '魅惑');
    assert(!CH.setOpen(SU, 1) && CH.setOpen(SU, 2) && !CH.stageWeaponOpen(SU, 'gluttony', 1) && CH.stageWeaponOpen(SU, 'gluttony', 2) && CH.stageWeaponOpen(SU, 'tailwhip', 1), '解鎖');
    const o = { charm: true, abject: false, bow: true, envied: false, desire: 2, stage: 3, noble: true, envy: false, haze: true, hexfire: false, topple: false, flee: false, panic: false, ember: true, tangle: false, sled: false, toy: true, empty: false, bound: true, kneel: false, scorch: true, torii: false, huh: true, scar: true, unbind: false, vex: true, champ: true }, back = CH.lureOf(CH.lureBits(o));
    assert(JSON.stringify(back) === JSON.stringify(o) && CH.lureBits({}) === 0, '位元：' + JSON.stringify(back));
    return '每 ' + CR.per + ' 人升一階';
  });

  // ================================================================== 貪求
  group('被動「貪求」：無止境的渴望');
  await test('出生就是第一階段：生命上限 125、普攻間隔 ÷1.2、移速再 +5%；快照送得到階段', () => {
    farAway(B, C, D);
    place(room, A, OX, OY, 0);
    run(room, 2);
    assert(A.cvS === 1 && A.cvK === 0 && A.maxHp === 125 && A.hp === 125, '第一階段：' + JSON.stringify([A.cvS, A.maxHp, A.hp]));
    near(room.attackCd(A, WHIP), WHIP.cooldown / 1.2, 0.001, '普攻間隔');
    assert(JSON.stringify(A.snap.me.cv) === '[1,0,2]' && A.snap.me.mh === 125, '快照：' + JSON.stringify(A.snap.me.cv));
    const b = sxOf(A);
    assert(b.stage === 1 && !b.noble && !b.charm, 'sx：' + JSON.stringify(b));
    const ln = Fd.lane(200);
    place(room, A, ln.x + 10, ln.y, 0);
    A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - (ln.x + 10), SU.stats.speed * 1.05, 4, '一秒走的距離');
    near(A.snap.me.cm, 1.05, 0.002, '移動速度倍率（給移動預測）');
    return '生命 ' + A.maxHp + '、每 ' + room.attackCd(A, WHIP).toFixed(3) + ' 秒一下、一秒走 ' + Math.round(A.x - ln.x - 10) + ' px';
  });
  await test('第一階段：第二把武器換不過去、按 X 換不到第二套（只通知自己還鎖著）', () => {
    place(room, A, OX, OY, 0); run(room, 2); clearAll(room);
    assert(A.slots.join() === [WI.tailwhip, WI.gluttony].join() && !room.canCarry(A, WI.gluttony), '鎖著：' + A.slots);
    room.onSwitch(A, WI.gluttony); run(room, 2);
    assert(A.w === WI.tailwhip, '不該換過去');
    tap(room, A, IN.SWAP); run(room, 3);
    assert(A.gi === 0 && ev(A, 'stl').length === 1 && ev(A, 'stl')[0][2] === 2 && ev(A, 'st').length === 0, 'X：' + JSON.stringify([A.gi, ev(A, 'stl')]));
    return '都鎖著';
  });
  await test('用主動技能擊殺才算：尾鞭打死的不算、喪屍不算；滿 2 人升到第二階段——獲得「高貴的品格」、解鎖第二把武器和第二套技能', () => {
    place(room, A, OX, OY, 0); farAway(C, D);
    const kissKill = (v) => {
      place(room, v, OX + 80, OY, Math.PI); v.hp = 10; room.debug(A, { cmd: 'cd0' }); A.in.aim = 0;
      run(room, 2); tap(room, A, IN.SKILL); run(room, sec(0.6));
      assert(!v.alive, '飛吻應該打死他');
    };
    kissKill(B);
    assert(A.cvK === 1 && A.cvS === 1 && JSON.stringify(A.snap.me.cv) === '[1,1,1]', '一人：' + JSON.stringify(A.snap.me.cv));
    // 尾鞭打死的不算
    place(room, B, OX + 30, OY, Math.PI); B.hp = 5; run(room, 2);
    A.in.bits = IN.FIRE; run(room, sec(0.5)); A.in.bits = 0;
    assert(!B.alive && A.cvK === 1, '尾鞭打死的不該算：' + A.cvK);
    // 喪屍（小怪）不算
    place(room, B, OX + 80, OY, Math.PI); B.zb = 1; B.hp = 10; room.debug(A, { cmd: 'cd0' }); run(room, 2);
    tap(room, A, IN.SKILL); run(room, sec(0.6));
    assert(!B.alive && A.cvK === 1, '喪屍不該算：' + A.cvK);
    B.zb = 0; B.respawnAt = 0; run(room, 2);
    clearAll(room);
    kissKill(B);
    const up = ev(A, 'crv');
    assert(A.cvK === 2 && A.cvS === 2 && up.length === 1 && up[0][2] === 2 && up[0][3] === 2 && up[0][4] === 1 && up[0][5] === 1, '升階：' + JSON.stringify(up));
    assert(A.maxHp === 125 && JSON.stringify(A.snap.me.cv) === '[2,2,2]', '第二階段：' + JSON.stringify(A.snap.me.cv));
    const b = sxOf(A);
    assert(b.stage === 2 && b.noble, 'sx：' + JSON.stringify(b));
    assert(room.canCarry(A, WI.gluttony), '第二把武器解鎖了');
    clearAll(room); tap(room, A, IN.SWAP); run(room, 3);
    assert(A.gi === 1 && ev(A, 'st').length === 1 && room.cOf(A)[0] === PRIDE && room.cOf(A)[2] === ENVY && CH.setOfBits(SU, rowOf(A)[8]) === 1, 'X 換到第二套：' + A.gi);
    return '2 人 → 第二階段';
  });
  await test('第二階段：技能冷卻 −15%、技能範圍 +20%（飛吻飛得更遠、深淵更大）', () => {
    farAway(B, C, D);
    setA(OX, OY, 0, 2); run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL);
    const e = ev(A, 'cs', (x) => x[2] === 1 && x[5] === KISS.uid)[0];
    assert(e && e[9] === Math.round(KISS.range * RM), '飛吻最遠：' + JSON.stringify(e));
    near(st(room, A).ccd[KISS.cdUid], KISS.cooldown * 0.85, 0.2, '誘惑的冷卻');
    A.in.d = 100; run(room, sec(0.3)); tap(room, A, IN.SKILL2); run(room, 2);
    const e2 = ev(A, 'cs', (x) => x[2] === 1 && x[5] === ABYSS.uid)[0];
    assert(e2 && e2[8] === Math.round(ABYSS.radius * RM), '深淵半徑：' + JSON.stringify(e2));
    return '冷卻 ' + (KISS.cooldown * 0.85) + ' 秒、飛吻 ' + e[9] + ' px、深淵半徑 ' + e2[8];
  });
  await test('第三階段：攻擊範圍 +30%（尾鞭打得到 52 px 外、巨口的射程 260）、傷害 +15%', () => {
    farAway(C, D);
    setA(OX, OY, 0, 3); place(room, B, OX + WHIP.range * 1.3 + PR - 2, OY, Math.PI);
    run(room, 2); clearAll(room);
    assert(A.cvS === 3 && JSON.stringify(A.snap.me.cv) === '[3,4,0]', '第三階段：' + JSON.stringify(A.snap.me.cv));
    A.in.bits = IN.FIRE; run(room, sec(0.3)); A.in.bits = 0;
    const h = hitsOn(A, B.id, (e) => e[7] === WI.tailwhip);
    assert(h.length === 1 && h[0][3] === Math.round(WHIP.damage * 1.15), '尾鞭：' + JSON.stringify(h.map((e) => e[3])));
    place(room, B, OX + 240, OY, Math.PI); room.debug(A, { cmd: 'tp', x: OX, y: OY, aim: 0 });
    room.onSwitch(A, WI.gluttony); run(room, sec(0.4)); clearAll(room);
    assert(A.w === WI.gluttony, '換到巨口');
    A.in.bits = IN.FIRE; run(room, sec(1.2)); A.in.bits = 0;
    const shot = ev(A, 'shot', (e) => e[1] === A.id)[0], hb = hitsOn(A, B.id, (e) => e[7] === WI.gluttony);
    assert(shot && shot[7] === Math.round(MAW.range * 1.3), '射程：' + JSON.stringify(shot));
    assert(hb.length >= 1 && hb[0][3] === Math.round(MAW.damage * 1.15), '240 px 外打得到：' + JSON.stringify(hb.map((e) => e[3])));
    return '尾鞭 ' + h[0][3] + '、巨口 ' + hb[0][3] + '（射程 ' + shot[7] + '）';
  });
  await test('死亡後重置：重生回到第一階段、第一套技能、手上是尾鞭', () => {
    farAway(C, D);
    setA(OX, OY, 0, 2, 1); room.onSwitch(A, WI.gluttony); run(room, sec(0.4));
    assert(A.cvS === 2 && A.gi === 1 && A.w === WI.gluttony, '先到第二階段');
    place(room, B, OX + 60, OY, Math.PI);
    poke(room, A, B, 999);
    assert(!A.alive && A.cvK === 0, '死了：擊殺數歸零');
    A.respawnAt = 0; run(room, 3);
    assert(A.alive && A.cvS === 1 && A.cvK === 0 && A.gi === 0 && A.w === WI.tailwhip && A.maxHp === 125 && !room.canCarry(A, WI.gluttony), '重生：' + JSON.stringify([A.cvS, A.gi, A.w, A.maxHp]));
    return '回到第一階段';
  });

  // ================================================================== 魅惑
  group('共通狀態「魅惑」');
  await test('被魅惑：不能操作（按著往反方向走、按攻擊都沒用），照自己基礎速度的 60% 走向魅魔，走到 16 px 停下；結束後 3 秒內不會再被魅惑', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, 0);
    run(room, 2); clearAll(room);
    room.debug(B, { cmd: 'lure', charm: 2, by: A.id });
    assert(B.charm && ev(B, 'chm').length === 0, '魅惑了');
    B.in.bits = IN.RIGHT | IN.FIRE; B.in.aim = 0;
    const x0 = B.x;
    run(room, sec(1));
    near(x0 - B.x, CH.get('t_tank12').stats.speed * CM.speed, 3, '一秒走向魅魔的距離');
    assert(rowOf(A, B.id)[7] === ACT.LURE && sxOf(A, B.id).charm && B.snap.me.cz && B.snap.me.cz[1] === A.id, '快照：動作 ' + rowOf(A, B.id)[7]);
    assert(Math.abs(Math.abs(B.aim) - Math.PI) < 0.05, '臉朝魅魔：' + B.aim);
    assert(ev(A, 'sw', (e) => e[1] === B.id).length === 0 && !B.swing, '不能攻擊');
    assert(ev(A, 'chm', (e) => e[1] === B.id && e[3] === A.id).length === 1, '事件');
    run(room, sec(1.1));
    assert(!B.charm && ev(A, 'chx', (e) => e[1] === B.id).length === 1, '結束');
    near(st(room, B).charmFree, CM.immune - 0.1, 0.15, '免疫時間');
    B.in.bits = 0;
    room.debug(B, { cmd: 'lure', charm: 2, by: A.id });
    assert(!B.charm, '免疫中不該再被魅惑');
    run(room, sec(CM.immune));
    room.debug(B, { cmd: 'lure', charm: 2, by: A.id });
    assert(!!B.charm, '免疫過了又可以');
    // 走到 16 px 就停
    place(room, B, OX + 30, OY, 0); room.debug(B, { cmd: 'lure', charm: 2, by: A.id });
    run(room, sec(1.5));
    near(Math.hypot(B.x - A.x, B.y - A.y), CM.stop, 1.5, '停下來的距離');
    return '一秒走 ' + Math.round(CH.get('t_tank12').stats.speed * CM.speed) + ' px';
  });
  await test('「不屈」讓魅惑的時間減半；無敵中、Boss 魅惑不了；魅惑他的人死了就解除', () => {
    farAway(D);
    place(room, A, OX, OY, 0);
    as(C, 'wendigo'); place(room, C, OX + 100, OY, Math.PI);
    room.debug(C, { cmd: 'lure', charm: 2, by: A.id });
    near(st(room, C).charm.left, 2 * CH.get('wendigo').resist.stun, 0.05, '溫迪戈被魅惑的秒數');
    tank(C);
    place(room, B, OX + 100, OY + 20, Math.PI); B.invulnUntil = room.time + 5;
    room.debug(B, { cmd: 'lure', charm: 2, by: A.id });
    assert(!B.charm, '無敵中不該被魅惑');
    B.invulnUntil = 0; B.bo = true;
    room.debug(B, { cmd: 'lure', charm: 2, by: A.id });
    assert(!B.charm, 'Boss 不該被魅惑');
    B.bo = false;
    room.debug(B, { cmd: 'lure', charm: 3, by: A.id });
    assert(!!B.charm, '這次魅惑到了');
    poke(room, A, C, 999); run(room, 2);
    assert(!B.charm, '魅魔死了：解除');
    A.respawnAt = 0; run(room, 2);
    return '溫迪戈 1 秒';
  });

  // ================================================================== 自我卑賤化
  group('被動「自我卑賤化」');
  await test('命中時施加「卑賤之物」：3 秒內流血共 15、移速 −25%；同一人 4 秒內最多一次', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 30, OY, Math.PI);
    room.debug(A, { cmd: 'lure', roll: 'always' });
    run(room, 2); clearAll(room);
    const hp0 = B.hp, t0 = room.time;
    tap(room, A, IN.FIRE, 3); run(room, sec(0.5));
    assert(ev(A, 'abj', (e) => e[1] === B.id && e[3] === A.id).length === 1 && sxOf(A, B.id).abject, '卑賤之物：' + JSON.stringify(ev(A, 'abj')));
    near(B.snap.me.cm, 1 - AB.slow, 0.01, '移速倍率'); assert(B.snap.me.aj > 0, 'me.aj');
    // 1 秒後再打一下：不會再觸發
    run(room, sec(0.5)); room.debug(B, { cmd: 'tp', x: OX + 30, y: OY });
    tap(room, A, IN.FIRE, 3); run(room, sec(0.4));
    assert(ev(A, 'abj').length === 1, '4 秒內不該再觸發：' + ev(A, 'abj').length);
    run(room, sec(2.4));
    const bleed = hitsOn(A, B.id, (e) => e[7] === WC.bleedW), whips = hitsOn(A, B.id, (e) => e[7] === WI.tailwhip);
    assert(sum(bleed) === AB.damage && whips.length === 2 && hp0 - B.hp === AB.damage + whips.length * WHIP.damage, '流血一共：' + sum(bleed) + '（' + bleed.length + ' 跳）');
    assert(!B.abj && !sxOf(A, B.id).abject, '3 秒後結束');
    // 4 秒過了可以再觸發
    run(room, sec(Math.max(0, AB.lock - (room.time - t0)) + 0.2)); room.debug(B, { cmd: 'tp', x: OX + 30, y: OY });
    tap(room, A, IN.FIRE, 3); run(room, sec(0.4));
    assert(ev(A, 'abj').length === 2, '過了 4 秒：' + ev(A, 'abj').length);
    room.debug(A, { cmd: 'lure', roll: 'off' });
    return '流血 ' + bleed.length + ' 跳共 ' + sum(bleed);
  });
  await test('機率 25%，第三階段加倍成 50%', () => {
    farAway(C, D);
    const rnd0 = Math.random;
    room.debug(A, { cmd: 'lure', roll: 'normal' });
    const tryAt = (stage, roll) => {
      setA(OX, OY, 0, stage); place(room, B, OX + 30, OY, Math.PI); run(room, 2); clearAll(room);
      Math.random = () => roll;
      try { tap(room, A, IN.FIRE, 3); run(room, sec(0.4)); } finally { Math.random = rnd0; }
      return ev(A, 'abj').length;
    };
    const r = [tryAt(1, 0.2), tryAt(1, 0.3), tryAt(3, 0.45), tryAt(3, 0.55)];
    room.debug(A, { cmd: 'lure', roll: 'off' });
    assert(r.join() === '1,0,1,0', '擲骰 0.2／0.3（第一階段）、0.45／0.55（第三階段）：' + r);
    return '25% → 50%';
  });

  // ================================================================== 第一套
  group('第一套技能：誘惑、魅惑的深淵、粉紅慾望');
  await test('Q 誘惑：飛吻打中路上第一個敵人——25 傷害、魅惑 1.2 秒；魅惑期間他受到的傷害有 20% 轉成魅魔的生命', () => {
    farAway(D);
    place(room, A, OX, OY, 0); place(room, B, OX + 100, OY, Math.PI); place(room, C, OX + 140, OY, Math.PI);
    A.hp = 50; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL); run(room, sec(0.5));
    const hb = hitsOn(A, B.id), hc = hitsOn(A, C.id);
    assert(hb.length === 1 && hb[0][3] === KISS.damage && hb[0][7] === W1[0] && hc.length === 0, '只打第一個：' + JSON.stringify([hb.map((e) => e[3]), hc.length]));
    assert(B.charm && ev(A, 'chm', (e) => e[1] === B.id && e[4] === 1).length === 1 && ev(A, 'kis', (e) => e[2] === 2 && e[6] === B.id).length === 1, '魅惑與事件');
    near(ev(A, 'chm')[0][2], KISS.charm, 0.01, '魅惑秒數');
    const h0 = A.hp;
    poke(room, B, C, 50); run(room, 1);
    assert(A.hp === h0 + 50 * KISS.leech && ev(A, 'lch', (e) => e[1] === A.id && e[3] === B.id && e[4] === 0)[0][2] === 10, '轉成生命：' + (A.hp - h0));
    run(room, sec(KISS.charm));
    const h1 = A.hp; poke(room, B, C, 50); run(room, 1);
    assert(!B.charm && A.hp === h1, '魅惑結束後不再轉');
    near(st(room, A).ccd[KISS.cdUid], KISS.cooldown - KISS.charm - 0.6, 0.3, '冷卻');
    return '回復 ' + (50 * KISS.leech);
  });
  await test('Q 誘惑：飛到最遠就消失；牆擋得住', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + KISS.range + 30, OY, Math.PI);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL); run(room, sec(1));
    assert(hitsOn(A, B.id).length === 0 && ev(A, 'kis', (e) => e[2] === 0).length === 1, '超出射程：' + JSON.stringify(ev(A, 'kis')));
    const k0 = ev(A, 'kis')[0];
    near(k0[3] - OX, KISS.range, 5, '飛了多遠');
    // 隔著牆
    const wl = Fd.thinWall(40);
    place(room, A, wl.r.x - 30, wl.cy, 0); place(room, B, wl.r.x + wl.r.w + 30, wl.cy, Math.PI);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL); run(room, sec(0.8));
    assert(hitsOn(A, B.id).length === 0 && !B.charm, '牆後面的人不該被打到');
    return '飛 ' + Math.round(k0[3] - OX) + ' px';
  });
  await test('E 魅惑的深淵：準心的位置、0.35 秒後成形；裡面的人每秒 10 傷害、移速 −40%、被拉向中心，待滿 2 秒被魅惑 1 秒；外面的人沒事', () => {
    farAway(D);
    place(room, A, OX, OY, 0); place(room, B, OX + 140, OY, Math.PI); place(room, C, OX + 100, OY + ABYSS.radius + 25, Math.PI);
    A.in.d = 100; run(room, 2); clearAll(room);
    const hb0 = B.hp, hc0 = C.hp;
    tap(room, A, IN.SKILL2);
    const e = ev(A, 'cs', (x) => x[2] === 1 && x[5] === ABYSS.uid)[0];
    assert(e && Math.abs(e[6] - (OX + 100)) < 1 && Math.abs(e[7] - OY) < 1 && e[8] === ABYSS.radius, '位置：' + JSON.stringify(e));
    run(room, sec(ABYSS.delay) - 3);
    assert(B.hp === hb0 && A.snap.ab && A.snap.ab.length === 1 && A.snap.ab[0][6] > 0, '成形前不該受傷；快照有深淵');
    run(room, sec(1));
    near(B.snap.me.cm, 1 - ABYSS.slow, 0.01, '移速倍率');
    const d1 = Math.hypot(B.x - (OX + 100), B.y - OY);
    assert(d1 < 40 - ABYSS.pull * 0.7, '被拉向中心：' + d1.toFixed(1));
    run(room, sec(1.3));
    const cm = ev(A, 'chm', (x) => x[1] === B.id && x[4] === 2);
    assert(cm.length === 1, '待滿 2 秒被魅惑：' + JSON.stringify(ev(A, 'chm'))); near(cm[0][2], ABYSS.charm, 0.01, '魅惑秒數');
    run(room, sec(ABYSS.duration - 2.2 + 0.4));
    const dmg = sum(hitsOn(A, B.id, (x) => x[7] === W1[1]));
    assert(dmg === ABYSS.dps * ABYSS.duration && hb0 - B.hp === dmg && C.hp === hc0, '一共 ' + dmg);
    assert(ev(A, 'pit').length === 1 && !A.snap.ab && st(room, A).pits.length === 0, '結束');
    return '一共 ' + dmg + ' 傷害';
  });
  await test('C 粉紅慾望：蓄力 1 秒（右鍵取消）；香霧跟著走 6 秒，霧裡的人每秒 1 層慾望，滿 3 層被魅惑 2 秒並抽走 40 生命（不看護甲）、魅魔回復一半；每人每次只觸發一次', () => {
    farAway(D);
    place(room, A, OX, OY, 0); place(room, B, OX + 60, OY, Math.PI); place(room, C, OX + HAZE.radius + 40, OY, Math.PI);
    run(room, 2); clearAll(room);
    // 取消
    tap(room, A, IN.SKILL3);
    assert(A.hw && room.actOf(A, room.time) === ACT.CHAR_WIND && ev(A, 'cs', (x) => x[2] === 5 && x[5] === HAZE.uid).length === 1, '開始蓄力');
    tap(room, A, IN.ALT);
    assert(!A.hw && ev(A, 'cs', (x) => x[2] === 4).length === 1, '取消');
    near(st(room, A).ccd[HAZE.cdUid], HAZE.cancelCooldown, 0.2, '取消的冷卻');
    room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'armor', v: 50 }); A.hp = 50; clearAll(room);
    const hb0 = B.hp;
    tap(room, A, IN.SKILL3); run(room, sec(HAZE.charge) + 1);
    const rel = ev(A, 'cs', (x) => x[2] === 32)[0];
    assert(rel && A.hz && rel[6] === HAZE.radius && sxOf(A).haze, '香霧散出來：' + JSON.stringify(rel));
    near(st(room, A).ccd[HAZE.cdUid], HAZE.cooldown, 0.2, '冷卻從散出來開始算');
    run(room, sec(2.5));
    assert(JSON.stringify(ev(A, 'dsr', (x) => x[1] === B.id).map((x) => x[2])) === '[1,2]' && sxOf(A, B.id).desire === 2 && B.snap.me.ds === 2, '兩層：' + JSON.stringify(ev(A, 'dsr')));
    run(room, sec(0.8));
    const dx = ev(A, 'dsx', (x) => x[1] === B.id)[0];
    assert(dx && dx[3] === HAZE.drain && dx[4] === HAZE.drain * HAZE.heal, '抽走：' + JSON.stringify(dx));
    assert(hb0 - B.hp === HAZE.drain && B.armor === 50 && A.hp === 50 + HAZE.drain * HAZE.heal, '固定傷害、回復一半：' + JSON.stringify([hb0 - B.hp, B.armor, A.hp]));
    const cm = ev(A, 'chm', (x) => x[1] === B.id && x[4] === 3)[0];
    assert(cm && Math.abs(cm[2] - HAZE.charm) < 0.01 && sxOf(A, B.id).desire === 0, '魅惑 2 秒');
    assert(ev(A, 'dsr', (x) => x[1] === C.id).length === 0 && C.hp === C.maxHp, '霧外的人沒事');
    // 跟著魅魔走：走到丙旁邊，丙開始累積
    room.debug(A, { cmd: 'tp', x: C.x - 40, y: OY });
    run(room, sec(1.2));
    assert(ev(A, 'dsr', (x) => x[1] === C.id).length === 1, '香霧跟著走');
    run(room, sec(1.5));
    assert(ev(A, 'dsr', (x) => x[1] === B.id && x[2] > 0).length === 2 && ev(A, 'dsx', (x) => x[1] === B.id).length === 1, '同一個人只觸發一次');
    assert(!A.hz && ev(A, 'cs', (x) => x[2] === 33).length === 1 && sxOf(A, C.id).desire === 0, '6 秒後結束、沒滿的層數清掉');
    return '抽走 ' + HAZE.drain + '、回復 ' + HAZE.drain * HAZE.heal;
  });

  // ================================================================== 第二套
  group('第二套技能：傲慢的指引、暴怒的粉碎、嫉妒的奪取');
  await test('Q 傲慢的指引：指向準心附近的敵人——15 傷害、烙上「俯首」5 秒，魅魔對他的傷害 +20%；沒有目標不發動、不進冷卻', () => {
    farAway(D);
    setA(OX, OY, 0, 2, 1); place(room, B, OX + 120, OY, Math.PI); place(room, C, OX + 30, OY - 26, Math.PI);
    A.in.d = 120; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL);
    const h = hitsOn(A, B.id);
    assert(h.length === 1 && h[0][3] === PRIDE.damage && h[0][7] === W2[0], '15 傷害：' + JSON.stringify(h.map((e) => e[3])));
    assert(B.bow && ev(A, 'bow', (e) => e[1] === B.id && e[3] === A.id).length === 1 && sxOf(A, B.id).bow && B.snap.me.bw > 0, '俯首');
    near(st(room, B).bow.left, PRIDE.mark, 0.15, '俯首秒數');
    // 對他的傷害 +20%，對別人照舊
    place(room, B, OX + 30, OY, Math.PI); room.debug(B, { cmd: 'lure', bow: PRIDE.mark, by: A.id, bonus: PRIDE.bonus });
    A.in.aim = 0; run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(0.3)); A.in.bits = 0;
    const hb = hitsOn(A, B.id, (e) => e[7] === WI.tailwhip);
    assert(hb.length === 1 && hb[0][3] === Math.round(WHIP.damage * (1 + PRIDE.bonus)), '對俯首的人：' + JSON.stringify(hb.map((e) => e[3])));
    const hc0 = C.hp; poke(room, C, A, 20, { nocombo: true });
    assert(hc0 - C.hp === 20, '對別人照舊：' + (hc0 - C.hp));
    const hb0 = B.hp; poke(room, B, C, 20);
    assert(hb0 - B.hp === 20, '別人打他也照舊');
    // 沒有目標
    farAway(B, C); room.debug(A, { cmd: 'cd0' }); A.in.d = 120; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL);
    assert(ev(A, 'cs', (e) => e[2] === 6 && e[5] === PRIDE.uid).length === 1 && st(room, A).ccd[PRIDE.cdUid] === 0, '沒有目標：不進冷卻');
    return '尾鞭 ' + hb[0][3];
  });
  await test('E 暴怒的粉碎：躍起（滯空打不到）、砸在準心的位置（最遠 90 px × 1.2）——半徑內 40 傷害並擊飛 0.5 秒；生命越低越痛（最多 +50%）', () => {
    farAway(C, D);
    const r = Math.round(WRATH.radius * RM);
    setA(OX, OY, 0, 2, 1); place(room, B, OX + 80 + 30, OY, Math.PI);
    A.in.d = 80; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL2, 1);
    assert(A.air && A.air.wrath && room.actOf(A, room.time) === ACT.WRATH, '躍起');
    const up = ev(A, 'cs', (e) => e[2] === 30)[0];
    assert(up && Math.abs(up[8] - (OX + 80)) < 1 && up[11] === r, '落點：' + JSON.stringify(up));
    run(room, sec(WRATH.leapTime) + 2);
    near(A.x, OX + 80, 1.5, '落地的位置');
    const h = hitsOn(A, B.id, (e) => e[7] === W2[1]);
    assert(h.length === 1 && h[0][3] === WRATH.damage, '40 傷害：' + JSON.stringify(h.map((e) => e[3])));
    assert(B.stunUntil > room.time, '被擊飛（暈眩）');
    assert(B.x > OX + 112 && ev(A, 'la', (e) => e[1] === B.id).length === 1 && ev(A, 'cs', (e) => e[2] === 31 && e[3] === 1).length === 1, '被往外推：' + B.x.toFixed(1));
    // 最遠
    setA(OX, OY, 0, 2, 1); farAway(B); A.in.d = 400; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL2, 1); run(room, sec(WRATH.leapTime) + 2);
    near(A.x - OX, WRATH.range * RM, 2, '最遠跳多遠');
    // 生命越低越痛
    setA(OX, OY, 0, 2, 1); place(room, B, OX + 80, OY + 20, Math.PI);
    A.hp = Math.round(A.maxHp * 0.25); A.in.d = 80; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL2, 1); run(room, sec(WRATH.leapTime) + 2);
    const h2 = hitsOn(A, B.id, (e) => e[7] === W2[1]), want = Math.round(WRATH.damage * (1 + WRATH.lowHp * (1 - Math.round(125 * 0.25) / 125)));
    assert(h2.length === 1 && h2[0][3] === want, '剩 25% 生命：' + JSON.stringify(h2.map((e) => e[3])) + '（應該 ' + want + '）');
    return '滿血 ' + h[0][3] + '、剩 25% 生命 ' + h2[0][3];
  });
  await test('E 暴怒的粉碎：有自己烙的「俯首」目標時距離延長到 180 px（× 1.2），直接砸向他', () => {
    farAway(C, D);
    setA(OX, OY, 0, 2, 1); place(room, B, OX + 190, OY, Math.PI);
    room.debug(B, { cmd: 'lure', bow: 5, by: A.id });
    A.in.aim = -1.2; A.in.d = 30; run(room, 2); clearAll(room);      // 準心指在別的地方也一樣砸向他
    tap(room, A, IN.SKILL2, 1);
    const up = ev(A, 'cs', (e) => e[2] === 30)[0];
    assert(up && up[3] === B.id, '砸向俯首的人：' + JSON.stringify(up));
    run(room, sec(WRATH.leapTime) + 2);
    near(A.x - OX, 190 - WRATH.landDist, 2, '落在他身邊');
    assert(hitsOn(A, B.id, (e) => e[7] === W2[1]).length === 1, '打中');
    // 超過 180 × 1.2 就照準心跳
    setA(OX, OY, 0, 2, 1); place(room, B, OX + WRATH.markRange * RM + 30, OY, Math.PI);
    room.debug(B, { cmd: 'lure', bow: 5, by: A.id });
    A.in.d = 50; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL2, 1);
    assert(ev(A, 'cs', (e) => e[2] === 30)[0][3] === 0, '太遠：照準心');
    run(room, sec(WRATH.leapTime) + 2);
    return '砸向 190 px 外的人';
  });
  await test('C 嫉妒的奪取：20 傷害；6 秒內對方傷害與移速 −20%、魅魔 +20%；封鎖對方技能 3 秒；搶走限時增益（每個再 +10%）', () => {
    farAway(D);
    setA(OX, OY, 0, 2, 1); place(room, B, OX + 100, OY, Math.PI); place(room, C, OX + 30, OY + 30, Math.PI);
    B.buff = { until: room.time + 20, moveMult: 1, taken: 1, dealt: 1, slot: 0, uid: 0 };
    A.in.d = 100; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    const h = hitsOn(A, B.id);
    assert(h.length === 1 && h[0][3] === ENVY.damage && h[0][7] === W2[2], '20 傷害：' + JSON.stringify(h.map((e) => e[3])));
    const en = ev(A, 'env')[0];
    assert(en && en[1] === A.id && en[2] === B.id && en[4] === 1 && en[5] === Math.round((ENVY.boost + ENVY.stealBonus) * 100), '事件：' + JSON.stringify(en));
    run(room, 2);
    assert(!B.buff, '限時增益被搶走了');
    assert(B.envd && sxOf(A, B.id).envied && sxOf(A).envy && B.snap.me.ed > 0 && A.snap.me.eb[1] === 30, '兩邊的狀態');
    near(st(room, B).mute, ENVY.mute, 0.2, '封鎖技能的秒數');
    near(B.snap.me.cm, 1 - ENVY.weaken, 0.01, '對方的移速'); near(A.snap.me.cm, 1.05 * (1 + ENVY.boost + ENVY.stealBonus), 0.01, '魅魔的移速');
    const a0 = A.hp; poke(room, A, B, 50);
    assert(a0 - A.hp === 50 * (1 - ENVY.weaken), '對方的傷害 −20%：' + (a0 - A.hp));
    const c0 = C.hp; poke(room, C, A, 50);
    assert(c0 - C.hp === Math.round(50 * (1 + ENVY.boost + ENVY.stealBonus)), '魅魔的傷害：' + (c0 - C.hp));
    run(room, sec(ENVY.duration) + 2);
    assert(!B.envd && !A.envy && !sxOf(A).envy, '6 秒後結束');
    // 沒有目標
    farAway(B, C); room.debug(A, { cmd: 'cd0' }); A.in.d = 100; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    assert(ev(A, 'cs', (e) => e[2] === 6 && e[5] === ENVY.uid).length === 1 && st(room, A).ccd[ENVY.cdUid] === 0 && !A.envy, '沒有目標：不進冷卻');
    return '搶到 1 個：加成 ' + en[5] + '%';
  });
  await test('同一格共用冷卻（V0.73.1）：第一套放過的招在冷卻，換到第二套那一格也在冷卻、放不出來；換回來冷卻還在', () => {
    farAway(C, D);
    setA(OX, OY, 0, 2); place(room, B, OX + 100, OY, Math.PI);
    A.in.d = 100; run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL); run(room, 3);
    assert(st(room, A).ccd[KISS.cdUid] > 5, '誘惑在冷卻');
    tap(room, A, IN.SWAP); run(room, sec(0.4));
    assert(A.gi === 1 && A.snap.me.cds[0] > 5, '第二套的 Q 也在冷卻：' + JSON.stringify(A.snap.me.cds));
    tap(room, A, IN.SKILL);
    assert(!ev(A, 'cs', (e) => e[2] === 1 && e[5] === PRIDE.uid).length, '冷卻中傲慢的指引放不出去');
    tap(room, A, IN.SWAP); run(room, sec(0.4));
    assert(A.gi === 0 && A.snap.me.cds[0] > 5, '換回來：誘惑還在冷卻');
    return '共用';
  });

  // ================================================================== 武器
  group('武器');
  await test('惡魔尾鞭：一下 18；40 px 內打得到、超過打不到；第三下是橫掃', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + WHIP.range + PR - 2, OY, Math.PI);
    run(room, 2); clearAll(room);
    const hits = [], bx = B.x;
    A.in.bits = IN.FIRE;
    run(room, sec(1.6), () => { for (const e of hitsOn(A, B.id)) if (hits.indexOf(e) < 0) { hits.push(e); e.at = room.time; } room.debug(B, { cmd: 'tp', x: bx, y: OY }); return hits.length >= 3; });
    A.in.bits = 0;
    assert(hits.length >= 3 && hits[0][3] === WHIP.damage && hits[0][7] === WI.tailwhip, '打到：' + JSON.stringify(hits.map((h) => h[3])));
    near(hits[1].at - hits[0].at, WHIP.cooldown / 1.2, 0.07, '兩下的間隔（第一階段攻速 +20%）');
    const sw = ev(A, 'sw', (e) => e[1] === A.id);
    assert(sw.length >= 3 && sw[2][3] === 2 && sw[2][4] === 1, '第三下：' + JSON.stringify(sw.slice(0, 3)));
    place(room, A, OX, OY, 0); place(room, B, OX + WHIP.range + PR + 12, OY, Math.PI);
    run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(0.5)); A.in.bits = 0;
    assert(hitsOn(A, B.id).length === 0, '超出距離不該打到');
    return '一下 ' + WHIP.damage;
  });
  await test('暴食的渴望（第二階段）：22 傷害、0.9 秒一發（第一階段的攻速 +20% 之後是 0.75 秒）、不耗彈藥、每咬到一口回復 4 生命', () => {
    farAway(C, D);
    setA(OX, OY, 0, 2); place(room, B, OX + 150, OY, Math.PI);
    room.onSwitch(A, WI.gluttony); run(room, sec(0.4));
    assert(A.w === WI.gluttony && A.ammo[WI.gluttony] === null, '換到巨口、沒有彈藥資料');
    A.hp = 50; clearAll(room);
    const hits = [];
    A.in.bits = IN.FIRE;
    run(room, sec(2.6), () => { for (const e of hitsOn(A, B.id, (x) => x[7] === WI.gluttony)) if (hits.indexOf(e) < 0) { hits.push(e); e.at = room.time; } return hits.length >= 3; });
    A.in.bits = 0;
    assert(hits.length === 3 && hits.every((h) => h[3] === MAW.damage), '打到：' + JSON.stringify(hits.map((h) => h[3])));
    near(hits[1].at - hits[0].at, MAW.cooldown / 1.2, 0.07, '兩發的間隔（第一階段的普攻速度 +20% 兩把武器都算）');
    assert(A.hp === 50 + 3 * MAW.hitHeal && ev(A, 'lch', (e) => e[1] === A.id && e[4] === 1).length === 3, '回復：' + A.hp);
    assert(ev(A, 'shot', (e) => e[1] === A.id).every((e) => e.length === 6), '射程沒變就不送第 8 欄');
    return '回復 ' + 3 * MAW.hitHeal;
  });

  // ================================================================== 模式、電腦對手、打包
  group('模式、電腦對手、單機打包');
  await test('用配置進場：一般房兩把武器（第二把鎖著）、生命 125；近戰競技只有尾鞭', () => {
    const r1 = mkRoom({ legacy: false, mode: 'ffa' });
    const X = join(r1, '甲', { loadout: Loadout.normalize({ c: 'succubus' }) });
    assert(X.chr.id === 'succubus' && X.maxHp === 125 && X.hp === 125 && X.cvS === 1 && X.slots.join() === [WI.tailwhip, WI.gluttony].join() && X.w === WI.tailwhip && r1.info(X).ch === 'succubus', 'ffa：' + JSON.stringify([X.chr.id, X.maxHp, X.slots]));
    const r2 = mkRoom({ legacy: false, mode: 'melee' });
    const Y = join(r2, '乙', { loadout: Loadout.normalize({ c: 'succubus' }) });
    assert(Y.slots.join() === String(WI.tailwhip) && Y.maxHp === 125, 'melee：' + JSON.stringify(Y.slots));
    return 'ffa、melee';
  });
  await test('電腦對手會選魅魔，也會用：第一套的技能、升階後換武器和技能組、第二套的技能，並造成傷害', () => {
    assert(Bots.ARCHETYPES.filter((a) => a.c === 'succubus').length >= 1, '電腦對手的角色清單有魅魔');
    let seed = 2468; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const r = mkRoom({ legacy: false, map: 'base' });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'succubus' }) });
    const t1 = join(r, '靶一', { loadout: Loadout.normalize({ c: 'wendigo' }) }), t2 = join(r, '靶二', { loadout: Loadout.normalize({ c: 'vampire' }) });
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const used = { kiss: 0, abyss: 0, haze: 0, pride: 0, wrath: 0, envy: 0 }; let dealt = 0, swaps = 0, maw = 0;
    const o2 = H.finder(r.map).area(320, 100);
    r.debug(bp, { cmd: 'tp', x: o2.x + 20, y: o2.y + 50 }); r.debug(t1, { cmd: 'tp', x: o2.x + 200, y: o2.y + 40 }); r.debug(t2, { cmd: 'tp', x: o2.x + 240, y: o2.y + 70 });
    for (let i = 0; i < sec(90); i++) {
      if (i === sec(30)) r.debug(bp, { cmd: 'lure', kills: CR.per });      // 30 秒後直接升到第二階段（靶不會死，靠擊殺升不了）
      brain.tick();
      for (const p of [t1, t2]) { r.onInput(p, [++p.in.seq, 0, Math.PI, 0]); if (p.alive && p.hp < p.maxHp * 0.4) p.hp = p.maxHp; if (!p.alive) p.respawnAt = 0; }
      if (bp.alive && bp.hp < 60) bp.hp = bp.maxHp;
      if (i === sec(50) || i === sec(70)) bp.hp = Math.round(bp.maxHp * 0.55);      // 血少了：應該換成巨口拉開距離打
      r.step();
      for (const e of r.events) {
        if (e[0] === 'cs' && e[1] === bp.id && (e[2] === 1 || e[2] === 30 || e[2] === 32)) { const k = CH.skillByUid(SU, e[5]); if (k) used[k.kind]++; }
        if (e[0] === 'st' && e[1] === bp.id) swaps++;
        if (e[0] === 'hit' && e[2] === bp.id) { dealt += e[3]; if (e[7] === WI.gluttony) maw++; }
      }
      r.broadcast();
    }
    const first = used.kiss + used.abyss + used.haze, second = used.pride + used.wrath + used.envy, kinds = Object.keys(used).filter((k) => used[k] > 0).length;
    assert(first >= 3 && second >= 2 && kinds >= 4 && swaps >= 1 && maw >= 1 && dealt > 200, '用過的技能：' + JSON.stringify(used) + '，換技能組 ' + swaps + ' 次、巨口打中 ' + maw + ' 次、傷害 ' + dealt);
    return JSON.stringify(used) + '；換技能組 ' + swaps + ' 次、巨口打中 ' + maw + ' 次、造成 ' + dealt + ' 傷害';
  });
  await test('單機模式的對戰程式有打包 server/succubus.js', () => {
    const src = require('../tools/solo-bundle.js').bundle(path.join(__dirname, '..'));
    assert(/server\/succubus\.js/.test(src) && /lureStageUp/.test(src) && /tailwhip/.test(src), '打包內容');
    return (src.length / 1024).toFixed(0) + ' KB';
  });

  // ================================================================== 角色圖
  group('角色圖（public/js/lilim.js）');
  await test('48×48、俯視：位置在格子正中間；兩個型態 59 個姿勢 × 8 個方向都有畫、沒有碰到格子的邊、每一格都不一樣', () => {
    const T = Lilim.build(SU.look), n = T.cell, P = Lilim.POSE;
    assert(n === 48 && T.ax === 24 && T.ay === 24 && T.poses === Lilim.POSES && T.poses === 59 && T.dirs === 8 && T.w === 59 * 48 && T.h === 8 * 48, '格式：' + JSON.stringify([n, T.ax, T.ay, T.poses]));
    assert(Lilim.UP === 0 && Lilim.LIFT > 0 && Lilim.RING > 0 && Lilim.FLOAT > 0, '給畫面用的數字');
    const count = (d, p) => { let c = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (T.solid[(d * n + y) * T.w + p * n + x]) c++; return c; };
    const sig = (d, p) => { let s = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = ((d * n + y) * T.w + p * n + x) * 4; s += T.data[i] + ',' + T.data[i + 1] + ',' + T.data[i + 3] + ';'; } return s; };
    const seen = new Set(); let edge = 0, least = 1e9;
    for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) {
      const c = count(d, p); least = Math.min(least, c);
      for (let k = 0; k < n; k++) for (const [x, y] of [[k, 0], [k, n - 1], [0, k], [n - 1, k]]) if (T.solid[(d * n + y) * T.w + p * n + x]) edge++;
      seen.add(sig(d, p));
    }
    assert(least > 120 && edge === 0 && seen.size === 8 * T.poses, '最少 ' + least + ' 像素、碰到邊 ' + edge + ' 個、不一樣的格子 ' + seen.size);
    // 身體的重心在格子正中間附近（俯視：玩家的位置 = 肩膀的中心）
    let sx = 0, sy = 0, c = 0;
    for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) if (T.solid[y * T.w + P.IDLE * n + x]) { sx += x; sy += y; c++; }
    assert(c > 100 && Math.abs(sx / c - 24) < 3 && Math.abs(sy / c - 24) < 3, '中心：' + (sx / c).toFixed(1) + ',' + (sy / c).toFixed(1));
    // 第二型態雙翼完全展開：比第一型態寬得多
    const span = (p) => { let lo = n, hi = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (T.solid[y * T.w + p * n + x]) { lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo + 1; };
    assert(span(P.F2 + P.IDLE) >= span(P.IDLE) + 8 && count(0, P.F2 + P.IDLE) > count(0, P.IDLE) * 1.2, '翼展：' + span(P.IDLE) + ' → ' + span(P.F2 + P.IDLE));
    return '第一型態 ' + count(0, P.IDLE) + ' 像素（翼展 ' + span(P.IDLE) + '）、第二型態 ' + count(0, P.F2 + P.IDLE) + ' 像素（翼展 ' + span(P.F2 + P.IDLE) + '）';
  });
  await test('姿勢怎麼挑（pick）：兩個型態、兩種站姿、三段尾鞭、施放、蓄力、滯空各有自己的格子；每一格都有頭、手、尾巴尖的位置', () => {
    const T = Lilim.build(SU.look), P = Lilim.POSE, pk = Lilim.pick;
    assert(pk({}) === P.IDLE && pk({ form: 2 }) === P.F2 + P.IDLE && pk({ form: 2, set: 1 }) === P.COLD, '站姿：' + [pk({}), pk({ form: 2 }), pk({ form: 2, set: 1 })]);
    assert(pk({ moving: true, t: 0 }) >= P.WALK && pk({ moving: true, t: 0 }) < P.WALK + 4 && pk({ form: 2, set: 1, moving: true, t: 0 }) >= P.COLD_FLOAT, '走路');
    const sw = [0, 1, 2].map((st) => [pk({ swing: { step: st, k: 0.1 } }), pk({ swing: { step: st, k: 0.9 } })]);
    assert(sw[0][0] === P.WHIP_A_WIND && sw[0][1] === P.WHIP_A && sw[1][0] === P.WHIP_B_WIND && sw[1][1] === P.WHIP_B && sw[2][0] === P.SWEEP_WIND && sw[2][1] === P.SWEEP, '尾鞭：' + JSON.stringify(sw));
    assert(pk({ cast: { kind: 'kiss', k: 0.1 } }) === P.KISS && pk({ cast: { kind: 'kiss', k: 0.9 } }) === P.KISS_SEND && pk({ cast: { kind: 'abyss', k: 0.5 } }) === P.ABYSS, '第一套的施放');
    assert(pk({ form: 2, cast: { kind: 'pride', k: 0.5 } }) === P.PRIDE && pk({ form: 2, cast: { kind: 'envy', k: 0.5 } }) === P.ENVY && pk({ form: 2, cast: { kind: 'maw', k: 0.5 } }) === P.MAW, '第二套的施放');
    assert(pk({ charge: 0.5 }) >= P.CHARGE && pk({ charge: 0.5 }) < P.CHARGE + 3 && pk({ form: 2, air: 0.5 }) >= P.AIR && pk({ form: 2, air: 0.5 }) < P.AIR + 3, '蓄力、滯空');
    assert(pk({ form: 1, cast: { kind: 'stage', k: 0.1 } }) === P.GATHER && pk({ form: 2, cast: { kind: 'stage', k: 0.9 } }) === P.BURST, '變身');
    for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) {
      const I = T.info[d][p];
      assert(I && I.head && I.hand && I.tail && I.wingL && I.wingR, '位置資料：方向 ' + d + ' 姿勢 ' + p);
      for (const pt of [I.head, I.hand, I.tail]) assert(pt[0] >= 0 && pt[0] < 48 && pt[1] >= 0 && pt[1] < 48, '位置在格子裡');
    }
    assert(T.info[0][P.IDLE].eyes && T.info[0][P.IDLE].eyes.length === 2, '朝右站著看得到兩隻眼睛');
    return '59 個姿勢';
  });

  finish();
})();
