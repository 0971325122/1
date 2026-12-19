'use strict';
/*
 * PIXEL ARENA - V0.8.1 吸血鬼與溫迪戈平衡調整的測試
 *
 *   溫迪戈：舉盾的角度縮小、只擋普攻（近戰）和子彈；毀滅之戟射程和落地範圍加大、冷卻變長
 *   吸血鬼：利爪削弱；夜宴的 E「血液擴散」（血團、炸開、流血、血霧）；掉階 7 → 10 秒、減益 11 → 14 秒；
 *           第四階段增益「杯中滿溢」（90 層，保留到死亡）：硬血甲冑（特殊護甲條、護甲效果 +50%）、
 *           硬血長矛（第三把武器）、開幕（R，終結技）
 *
 * 和 test/v071-vampire.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js、shared/weapons.js），改了數字這裡不用跟著改；
 * 只有使用者指定的方向（縮小、加大、變長、削弱）和數字（10 秒、14 秒、90 層）是寫死的。
 *
 *   執行： npm run test:balance
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const Bots = require('../server/bots.js');
const { WEAPONS, SKILLS, Loadout } = W;
const WI = W.weaponConfig.index, FL = CFG.FL;
const TICK = CFG.TICK_RATE, DT = CFG.DT, PR = CFG.PLAYER_R;
const BLEED_W = W.weaponConfig.bleedW, ULT_W = W.weaponConfig.ultW, DIFFUSE_W = W.weaponConfig.diffuseW;
const VA = CH.get('vampire'), P = VA.passive, B3 = P.buffs[2], B4 = P.buffs[3];
const CW = WEAPONS[WI.claws], NF = WEAPONS[WI.nightfeast], LN = WEAPONS[WI.lance];
const DF = VA.weaponSkills.nightfeast[1], OP = VA.ult;
const WE = CH.get('wendigo'), HU = WE.skills[0], HB = WEAPONS[WI.halberd], RIOT = WEAPONS[WI.shield];
const D2R = Math.PI / 180;

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.ms) p.ms = m.ms; if (m.e) for (const e of m.e) p.evs.push(e); } };     // 血霧清單有變才送：留著最後一次的
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each) each(i);
  }
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; }
function setChar(p, id) { p.room.debug(p, { cmd: 'char', id }); p.room.debug(p, { cmd: 'kit', w: null }); }
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const rowOf = (viewer, id) => (viewer.snap.p || []).find((r) => r[0] === id);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
const names = (p) => p.cs.map((k) => (k ? k.name : ''));

(async () => {
  console.log('PIXEL ARENA V0.8.1 吸血鬼與溫迪戈平衡調整測試');

  const room = mkRoom();
  const A = join(room, '吸血鬼'), B = join(room, '乙'), C = join(room, '丙');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(520), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 220 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  setChar(A, 'vampire');
  const ALL = [A, B, C];
  function revive() { for (let i = 0; i < sec(CFG.RESPAWN_TIME) + 5 && ALL.some((p) => !p.alive); i++) run(room, 1); }
  // 甲在 LX 面向右，乙在右邊 d 像素面向左（o.dy 上下錯開），丙放到很遠的地方（o.cx／o.cy 指定位置）
  function duel(d, o) {
    o = o || {};
    revive();
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY + (o.dy || 0), Math.PI);
    place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    run(room, 3); clearAll(room);
  }
  const blood = (n, o) => room.debug(A, Object.assign({ cmd: 'blood' }, n === undefined ? {} : { n }, o || {}));
  const tap = (bit, p) => { p = p || A; p.in.bits |= bit; run(room, 2); p.in.bits &= ~bit; };
  const hold = (w) => { if (A.w !== w) { room.onSwitch(A, w); run(room, sec(0.5)); } assert(A.w === w, '換不到 ' + WEAPONS[w].name + '：' + WEAPONS[A.w].name); };
  const hit = (v, a, dmg, o) => room.damage(v, a, dmg, Object.assign({ kind: 'melee', w: WI.katana, dir: Math.PI, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
  const until = (p, type, f, max) => { let n = 0; while (!ev(p, type, f).length && n < max) { run(room, 1); n++; } return ev(p, type, f)[0]; };
  const kill = (v) => { room.debug(v, { cmd: 'hp', hp: 1 }); v.invulnUntil = 0; hit(v, C, 50); run(room, 2); };

  // ================================================================== 設定檔
  group('設定檔');
  await test('溫迪戈：舉盾的角度縮小、只擋子彈和近戰普攻；毀滅之戟射程和落地範圍加大、冷卻變長', () => {
    assert(HB.braceArc < 220 && HB.braceArc > RIOT.braceArc, '舉盾的角度比 V0.7.2 的 220° 小、比防暴盾寬：' + HB.braceArc);
    assert(JSON.stringify(HB.guards) === '["bullet","melee"]' && !RIOT.guards, '只擋子彈和近戰；防暴盾不變（什麼都擋）：' + JSON.stringify([HB.guards, RIOT.guards]));
    assert(HU.range > 240 && HU.blastRadius > 46 && HU.frostRadius > 46 && HU.cooldown > 12, '毀滅之戟：' + JSON.stringify([HU.range, HU.blastRadius, HU.frostRadius, HU.cooldown]));
    return '舉盾 220° → ' + HB.braceArc + '°（只擋子彈和近戰）；毀滅之戟最遠 240 → ' + HU.range + ' px、落地範圍 46 → ' + HU.blastRadius + ' px、冷卻 12 → ' + HU.cooldown + ' 秒';
  });
  await test('吸血鬼：利爪削弱；掉階 10 秒、減益 14 秒；第四階段「杯中滿溢」（90 層）；E 血液擴散、R 開幕、3 硬血長矛', () => {
    assert(CW.damage < 22 && CW.damage / CW.cooldown < 110, '利爪：' + JSON.stringify([CW.damage, CW.cooldown]));
    assert(P.stepDown === 10 && P.starve === 14, '掉階 7 → 10 秒、減益 11 → 14 秒：' + JSON.stringify([P.stepDown, P.starve]));
    assert(P.buffs.length === 4 && B4.at === 90 && B4.name === '杯中滿溢' && B4.keep === true, '第四階段：' + JSON.stringify(B4));
    assert(B4.guard > 0 && B4.guardGain > 0 && B4.absorbMult === 1.5 && B4.weapon === 'lance' && B4.ult === true, '杯中滿溢的三樣：' + JSON.stringify(B4));
    assert(DF && DF.name === '血液擴散' && DF.kind === 'diffuse' && DF.key === 'E' && DF.weapon === 'nightfeast', 'E 血液擴散在夜宴：' + JSON.stringify(DF && [DF.name, DF.key, DF.weapon]));
    assert(DF.mistTime === 3 && DF.mistSlow > 0 && DF.bleedDps > 0 && DF.damage > 0 && DF.radius > 0, '血液擴散的數字：' + JSON.stringify(DF));
    assert(OP && OP.name === '開幕' && OP.kind === 'opening' && OP.key === 'R' && OP.slot === 4 && OP.tier === 3, 'R 開幕：' + JSON.stringify(OP && [OP.name, OP.key, OP.slot, OP.tier]));
    assert(VA.weapons[2] === 'lance' && VA.locks && VA.locks.lance === 3, '硬血長矛是第三把（按 3），要杯中滿溢：' + JSON.stringify([VA.weapons, VA.locks]));
    assert(LN.type === 'melee' && LN.charOnly === 'vampire' && LN.cooldown > CW.cooldown && LN.range > CW.range && LN.damage > CW.damage && LN.leech > 0, '硬血長矛：攻速較慢、射程和傷害較高、命中回血：' + JSON.stringify([LN.damage, LN.cooldown, LN.range, LN.leech]));
    assert(CFG.IN.ULT === 16384 && CFG.IN_MAX === 32767 && CH.ultKey === 'R', 'R 的輸入位元：' + JSON.stringify([CFG.IN.ULT, CFG.IN_MAX]));
    return '利爪 22 → ' + CW.damage + '（每秒約 ' + Math.round(CW.damage / CW.cooldown) + '）；長矛 ' + LN.damage + '／' + LN.cooldown + ' 秒／' + LN.range + ' px／吸血 ' + LN.leech * 100 + '%';
  });

  // ================================================================== 溫迪戈
  group('溫迪戈');
  await test('舉盾：正面 ±' + HB.braceArc / 2 + '° 擋子彈和近戰普攻；技能、爆炸、抓取擋不住', () => {
    setChar(B, 'wendigo'); duel(60);
    assert(B.w === WI.halberd, '乙拿著戟與盾：' + B.w);
    B.in.bits = IN.ALT; run(room, 3);
    const from = (kind, deg, extra) => { const h0 = B.hp; const r = hit(B, A, 20, Object.assign({ kind, dir: deg * D2R }, extra || {})); const d = h0 - B.hp; room.debug(B, { cmd: 'hp', hp: B.maxHp }); return [d, r]; };
    const bul = from('bullet', 0, { w: WI.pistol }), mel = from('melee', 0), mel80 = from('melee', 80), mel100 = from('melee', 100);
    assert(bul[0] === 0 && bul[1] === 2 && mel[0] === 0 && mel[1] === 2 && mel80[0] === 0, '正面的子彈、近戰（80° 也算）擋下：' + JSON.stringify([bul, mel, mel80]));
    assert(mel100[0] === 20, '100° 擋不住（V0.7.2 的 220° 擋得住）：' + JSON.stringify(mel100));
    const sk = from('skill', 0, { w: W.weaponConfig.charSkillWs[0] }), ex = from('explosion', 0, { w: 20 });
    assert(sk[0] === 20 && sk[1] !== 2 && ex[0] === 20 && ex[1] !== 2, '正面的技能、爆炸擋不住：' + JSON.stringify([sk, ex]));
    duel(16); B.in.bits = IN.ALT; run(room, 3);
    const f = room.findGrabTarget(A, SKILLS.barrage, 0);
    assert(f.target === B && !f.blocked, '抓取也擋不住：' + JSON.stringify([f.target && f.target.id, f.blocked && f.blocked.id]));
    B.in.bits = 0; run(room, 2); setChar(B, 'default');
    return '子彈、近戰 0；100° 吃 20；技能、爆炸吃 20；抓得到';
  });
  await test('毀滅之戟：最遠 ' + HU.range + ' px、落地衝擊半徑 ' + HU.blastRadius + ' px（' + HU.blastDamage + ' 傷害）、冷卻 ' + HU.cooldown + ' 秒', () => {
    setChar(A, 'wendigo');
    try {
    duel(400, { cx: LX + HU.range + HU.blastRadius - 4, cy: LY });     // 丙在落點再過去 56 px（不在長戟飛的路上）：V0.7.2 的 46 px 打不到
    place(room, B, far.x, far.y, 0); run(room, 2); clearAll(room);
    room.debug(A, { cmd: 'cd0' });
    const c0 = C.hp;
    A.in.d = 500; tap(IN.SKILL); let n = 0; while (A.hw && n < sec(HU.charge) + 10) { run(room, 1); n++; }
    near(A.ccd[HU.uid] - room.time, HU.cooldown, 0.1, '擲出去之後的冷卻');
    const th = ev(A, 'hl', (e) => e[2] === 1)[0];
    assert(th, '擲出去的事件');
    near(Math.hypot(th[5] - LX, th[6] - LY), HU.range, 1.5, '落點（準心再遠也只到最遠距離）');
    const land = until(A, 'hl', (e) => e[2] === 2, sec(2));
    assert(land && land[5] === 1 && land[6] === HU.blastRadius && c0 - C.hp === HU.blastDamage, '落地衝擊打到旁邊 ' + (HU.blastRadius - 4) + ' px 的丙：' + JSON.stringify([land, c0 - C.hp]));
    assert(room.frosts.length === 1 && room.frosts[0].r === HU.frostRadius, '寒氣的半徑：' + JSON.stringify(room.frosts.map((f) => f.r)));
    run(room, sec(HU.stay + 1.5));
    return '落在 ' + Math.round(Math.hypot(th[5] - LX, th[6] - LY)) + ' px 外，丙 −' + (c0 - C.hp) + '；冷卻 ' + HU.cooldown + ' 秒';
    } finally { revive(); room.debug(A, { cmd: 'reset' }); setChar(A, 'vampire'); }
  });

  // ================================================================== 吸血鬼：利爪、飢餓
  group('吸血鬼：利爪、飢餓的計時');
  await test('利爪每下 ' + CW.damage + '（每秒約 ' + Math.round(CW.damage / CW.cooldown) + '，V0.7 約 110）', () => {
    duel(20); blood(0, { idle: 0 }); hold(WI.claws);
    const b0 = B.hp;
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(CW.windup + CW.active) + 2);
    assert(b0 - B.hp === CW.damage, '一下：' + (b0 - B.hp));
    return '一下 ' + (b0 - B.hp);
  });
  await test('有增益時 ' + P.stepDown + ' 秒沒造成傷害才掉一階；增益掉光後 ' + P.starve + ' 秒才有第一項減益', () => {
    duel(250); blood(70, { idle: 0 }); run(room, sec(P.stepDown - 0.4));
    assert(A.bf.n === 70, P.stepDown + ' 秒內不掉：' + A.bf.n);
    run(room, sec(0.8));
    assert(A.bf.n === B3.at - 1, '滿 ' + P.stepDown + ' 秒掉一階：' + A.bf.n);
    blood(10, { idle: P.starve - 0.4 });
    assert(A.bf.stage === 0, P.starve + ' 秒內沒有減益：' + A.bf.stage);
    run(room, sec(0.8));
    assert(A.bf.stage === 1, '滿 ' + P.starve + ' 秒進入血渴：' + A.bf.stage);
    return '70 → ' + (B3.at - 1) + '（' + P.stepDown + ' 秒）；血渴在 ' + P.starve + ' 秒';
  });

  // ================================================================== 血液擴散
  group('夜宴 E「血液擴散」');
  await test('射出一團濃血，撞到敵人炸開：範圍內每人 ' + DF.damage + ' 傷害並流血，留下血霧；傷害照樣累積血宴', () => {
    duel(120); hold(WI.nightfeast); blood(0, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    assert(names(A).join() === '飢餓狂暴,血液擴散,永恆血夜', '拿夜宴的技能列：' + names(A));
    const b0 = B.hp;
    tap(IN.SKILL2);
    const cs = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0], g1 = ev(A, 'gb', (e) => e[2] === 1)[0];
    assert(cs && cs[4] === 1 && cs[5] === DF.uid, '施放事件：' + JSON.stringify(cs));
    assert(g1 && g1[1] === A.id && g1[8] === DF.speed, '血團事件：' + JSON.stringify(g1));
    near(Math.hypot(g1[6] - g1[4], g1[7] - g1[5]), DF.range, 1, '沒有牆：一路飛到最遠（碰到人就提早炸）');
    near(A.ccd[DF.cdUid] - room.time, DF.cooldown, 0.1, '冷卻');
    const g2 = until(A, 'gb', (e) => e[2] === 2, sec(1.5));
    assert(g2 && g2[3] === g1[3] && g2[7] === 1, '炸開的事件：' + JSON.stringify(g2));
    near(g2[4], LX + 120 - DF.hitRadius - PR, 4, '碰到乙的地方炸開');
    const h = ev(A, 'hit', (e) => e[1] === B.id && e[7] === DIFFUSE_W && e[13] === 1)[0];
    assert(h && h[3] === DF.damage && b0 - B.hp === DF.damage, '炸開的傷害：' + JSON.stringify([h && h[3], b0 - B.hp]));
    assert(B.bleeds && B.bleeds.length === 1 && B.bleeds[0].dps === DF.bleedDps, '流血：' + JSON.stringify(B.bleeds));
    assert(room.mists.length === 1 && room.mists[0].r === DF.mistRadius && A.bf.n === Math.floor(DF.damage / P.per), '血霧、血宴：' + JSON.stringify([room.mists.length, A.bf.n]));
    return '飛 ' + Math.round(g2[4] - LX) + ' px 炸開，乙 −' + DF.damage + '、流血、血霧；血宴 +' + A.bf.n;
  });
  await test('血霧殘留 ' + DF.mistTime + ' 秒：每秒 ' + DF.mistDps + ' 生命、移速 −' + DF.mistSlow * 100 + '%；自己不受影響；時間到就消失', () => {
    duel(60); hold(WI.nightfeast); blood(0, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    tap(IN.SKILL2); until(A, 'gb', (e) => e[2] === 2, sec(1));
    const m = room.mists[0];
    assert(m, '血霧');
    room.debug(A, { cmd: 'tp', x: m.x, y: m.y + 4 }); run(room, 2);
    assert(B.chill === 1 - DF.mistSlow && A.chill === 1, '乙減速、自己不減速：' + JSON.stringify([B.chill, A.chill]));
    assert((rowOf(A, B.id)[6] & FL.CHILL) && A.ms && A.ms.length === 1 && A.ms[0][2] === DF.mistRadius && A.ms[0][4] === A.id, '快照：乙有減速旗標、血霧清單：' + JSON.stringify(A.ms));
    const a0 = A.hp;
    run(room, sec(DF.mistTime + 0.3), () => { B.kvx = 0; B.kvy = 0; });
    const ticks = ev(A, 'hit', (e) => e[1] === B.id && e[7] === DIFFUSE_W && e[13] === 0).map((e) => e[3]);
    const total = ticks.reduce((s, v) => s + v, 0);
    near(total, DF.mistDps * DF.mistTime, DF.mistDps * DF.mistTick + 0.1, '血霧的傷害（每 ' + DF.mistTick + ' 秒一跳）');
    assert(A.hp === a0 && !ev(A, 'hit', (e) => e[1] === A.id).length, '自己站在血霧裡不受傷');
    assert(room.mists.length === 0 && B.chill === 1 && A.ms && A.ms.length === 0, '時間到消失、不再減速、清單送空的：' + JSON.stringify([room.mists.length, B.chill, A.ms]));
    return '血霧 ' + ticks.length + ' 跳共 −' + total + '；乙移速 ×' + (1 - DF.mistSlow);
  });
  await test('撞到牆就在牆前炸開，牆擋得住炸開和血霧；沒碰到東西就飛到最遠才炸', () => {
    const wl = Fd.thinWall(60);
    duel(60); place(room, A, wl.r.x - 40, wl.cy, 0); place(room, B, wl.r.x + wl.r.w + 8, wl.cy, Math.PI); run(room, 2);
    hold(WI.nightfeast); blood(0, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    const b0 = B.hp;
    tap(IN.SKILL2);
    const g1 = ev(A, 'gb', (e) => e[2] === 1)[0];
    near(g1[6], wl.r.x - 1, 1.5, '血團的終點在牆面');
    const g2 = until(A, 'gb', (e) => e[2] === 2, sec(1));
    run(room, sec(DF.mistTime + 0.3));
    assert(g2 && g2[7] === 0 && B.hp === b0, '牆後的乙（離炸開的地方 ' + Math.round(Math.hypot(B.x - g2[4], B.y - g2[5])) + ' px）沒受傷：' + JSON.stringify([g2, b0 - B.hp]));
    duel(60); place(room, B, far.x, far.y, 0); hold(WI.nightfeast); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    tap(IN.SKILL2);
    const g3 = until(A, 'gb', (e) => e[2] === 2, sec(1.5));
    assert(g3 && g3[7] === 0, '沒打到人：' + JSON.stringify(g3));
    near(g3[4] - LX, DF.range, 2, '飛到最遠才炸');
    run(room, sec(DF.mistTime + 0.3));
    return '撞牆在牆前炸開、牆後沒事；沒碰到東西飛 ' + Math.round(g3[4] - LX) + ' px 才炸';
  });

  // ================================================================== 杯中滿溢
  group('第四階段增益「杯中滿溢」');
  await test('90 層拿到「杯中滿溢」：保留到死亡（層數掉下去、掉階都不會失去），死亡後清掉', () => {
    duel(250); blood(B4.at - 1, { idle: 0 });
    assert(!(A.bf.mask & 8) && !room.canCarry(A, WI.lance) && A.hb === 0, B4.at - 1 + ' 層還沒有：' + JSON.stringify([A.bf.mask, A.hb]));
    clearAll(room); blood(B4.at, { idle: 0 }); run(room, 2);
    const bf = ev(A, 'bf', (e) => e[1] === A.id && (e[2] & 8) && !(e[3] & 8))[0];
    assert(bf && (A.bf.mask & 8) && (A.bf.keep & 8), '拿到（bf 事件第 4 位元）：' + JSON.stringify([bf, A.bf.mask, A.bf.keep]));
    assert(A.hb === B4.guard && A.pm.absorbMult === B4.absorbMult && room.canCarry(A, WI.lance), '硬血甲冑填滿、護甲效果 ×' + B4.absorbMult + '、長矛解鎖：' + JSON.stringify([A.hb, A.pm.absorbMult]));
    assert(A.snap.me.hb === B4.guard && A.snap.me.hbm === B4.guard && (rowOf(B, A.id)[6] & FL.HBLOOD), '快照：me.hb／hbm、別人看得到硬血甲冑的旗標');
    blood(40, { idle: 0 });
    assert(A.bf.mask === (1 | 2 | 8) && A.hb === B4.guard && room.canCarry(A, WI.lance), '層數掉到 40：杯中滿溢還在：' + JSON.stringify([A.bf.mask, A.hb]));
    blood(5, { idle: 0 }); run(room, sec(P.stepDown + 0.5));
    assert(A.bf.mask === 8 && A.bf.stage === 0, '只剩杯中滿溢（不算「還有增益」：掉光後照樣開始算飢餓）：' + JSON.stringify([A.bf.mask, A.bf.stage]));
    blood(5, { idle: P.starve + 0.2 });
    assert(A.bf.stage === 1 && A.bf.mask === (8 | 16), '杯中滿溢和減益可以同時有：' + JSON.stringify([A.bf.mask, A.bf.stage]));
    hold(WI.lance);
    kill(A);
    assert(!A.alive && A.bf.mask === 0 && A.bf.keep === 0 && A.hb === 0, '死亡後清掉：' + JSON.stringify([A.bf.mask, A.bf.keep, A.hb]));
    revive();
    assert(A.alive && A.w === WI.claws && !room.canCarry(A, WI.lance), '重生拿利爪、長矛又鎖住：' + WEAPONS[A.w].name);
    return '90 層拿到；40 層、5 層都還在；和血渴同時有；死亡清掉';
  });
  await test('硬血甲冑：多一條 ' + B4.guard + ' 點的護甲條、比一般護甲先吸收；護甲的效果 ×' + B4.absorbMult + '；造成傷害回補；飢餓剝不掉', () => {
    duel(60); blood(B4.at, { idle: 0 }); room.debug(A, { cmd: 'armor', v: 30 }); run(room, 1); clearAll(room);
    const ratio = Math.min(0.9, (A.eq.absorb || CFG.ARMOR_ABSORB) * B4.absorbMult), want = Math.round(40 * ratio), ar0 = A.armor;
    assert(ar0 > 0 && A.hb === B4.guard, '一般護甲和硬血甲冑都有：' + JSON.stringify([ar0, A.hb]));
    let h0 = A.hp;
    hit(A, B, 40); run(room, 1);
    const e1 = ev(A, 'hit', (e) => e[1] === A.id).pop();
    assert(A.hb === B4.guard - want && A.armor === ar0 && h0 - A.hp === 40 - want, '先吸收硬血甲冑（' + want + '），一般護甲沒動：' + JSON.stringify([A.hb, A.armor, h0 - A.hp]));
    assert(e1 && e1[12] === want && e1[14] === want, '傷害事件：吸收量、第 15 欄是硬血甲冑吸收的：' + JSON.stringify(e1));
    h0 = A.hp; const hb1 = A.hb;
    hit(A, B, 40); run(room, 1);
    assert(A.hb === 0 && A.armor === ar0 - (want - hb1) && h0 - A.hp === 40 - want, '甲冑吸完再換一般護甲（兩條加起來照樣吸 ' + want + '）：' + JSON.stringify([A.hb, A.armor, h0 - A.hp]));
    assert(!(rowOf(B, A.id)[6] & FL.HBLOOD) && A.snap.me.hb === 0, '甲冑打光：旗標沒了、快照是 0');
    clearAll(room);
    const b0 = B.hp; hit(B, A, 50, { dir: 0 });
    const dealt = b0 - B.hp;
    assert(A.hb === Math.floor(dealt * B4.guardGain + 1e-6), '造成 ' + dealt + ' 傷害回補 ' + B4.guardGain * 100 + '%：' + A.hb);
    blood(10, { idle: P.starve * 2 + 0.2 }); run(room, 1);
    assert(A.bf.stage === 2 && A.armor === 0 && A.hb > 0, '迫切的飢餓剝掉一般護甲，硬血甲冑還在：' + JSON.stringify([A.bf.stage, A.armor, A.hb]));
    return '40 傷害吸收 ' + want + '（一般護甲 ×1 時是 ' + Math.round(40 * (A.eq.absorb || CFG.ARMOR_ABSORB)) + '）；造成 ' + dealt + ' 回補 ' + Math.floor(dealt * B4.guardGain);
  });
  await test('硬血長矛（按 3）：杯中滿溢之前換不過去；每下 ' + LN.damage + '、距離 ' + LN.range + ' px、命中回復生命；拿長矛時 Q／E 空著', () => {
    duel(LN.range - 4); blood(0, { idle: 0 });
    room.onSwitch(A, WI.lance); run(room, sec(0.5));
    assert(A.w === WI.claws, '還沒有杯中滿溢：換不過去：' + WEAPONS[A.w].name);
    blood(B4.at, { idle: 0 }); hold(WI.lance);
    assert(names(A).join() === ',,永恆血夜', '拿長矛的技能列：' + names(A));
    room.debug(A, { cmd: 'hp', hp: 40 }); run(room, 1); clearAll(room);
    const b0 = B.hp, add = A.pm.damageAdd;
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(LN.windup + LN.active) + 2);
    const dealt = b0 - B.hp;
    assert(dealt === LN.damage + add, '一下（加上血宴的 +' + add + '）：' + dealt);
    assert(A.hp - 40 >= Math.floor(dealt * LN.leech), '吸血 ' + LN.leech * 100 + '%：' + (A.hp - 40));
    blood(20, { idle: 0 });
    assert(A.w === WI.lance, '層數掉下去照樣拿著');
    return '一下 ' + dealt + '、回 ' + (A.hp - 40) + '（長矛 ' + LN.leech * 100 + '% 加上晚宴的 ' + B3.leech * 100 + '%、自動恢復）';
  });

  // ================================================================== 開幕
  group('終結技 R「開幕」');
  await test('還沒有杯中滿溢：不發動（告訴自己還差幾層）、不進冷卻；準心方向沒有目標：不發動、不進冷卻', () => {
    duel(60); blood(30, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    A.in.d = 60; tap(IN.ULT); run(room, 2);
    const c0 = ev(A, 'cs', (e) => e[1] === A.id && e[4] === 4)[0];
    assert(c0 && c0[2] === 0 && c0[3] === B4.at - 30 && c0[5] === OP.uid && !A.fs && A.ccd[OP.cdUid] <= room.time, '還差 ' + (B4.at - 30) + ' 層：' + JSON.stringify(c0));
    assert(A.snap.me.uc === 0, '快照的 R 冷卻：' + A.snap.me.uc);
    duel(OP.pick + PR + 24); blood(B4.at, { idle: 0 }); clearAll(room);
    A.in.aim = Math.PI; A.in.d = 60; run(room, 2); tap(IN.ULT); run(room, 2);
    const c6 = ev(A, 'cs', (e) => e[1] === A.id && e[4] === 4)[0];
    assert(c6 && c6[2] === 6 && !A.fs && A.ccd[OP.cdUid] <= room.time && !A.buff, '背對乙：沒有目標：' + JSON.stringify(c6));
    return '還差層數、沒有目標都不進冷卻';
  });
  await test('閃到目標面前壓制在地：' + OP.slashes + ' 刀、' + OP.finishAt + ' 秒最後一擊（加上已失去生命的 ' + OP.finishMissing * 100 + '%）把人打飛；強化 ' + OP.buffTime + ' 秒、冷卻 ' + OP.cooldown + ' 秒', () => {
    duel(100); blood(B4.at, { idle: 0, hb: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    const x0 = A.x, t0 = room.time;
    A.in.aim = 0; A.in.d = 100; tap(IN.ULT);
    const c1 = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1 && e[4] === 4)[0];
    assert(c1 && c1[3] === B.id && c1.length === 10 && Math.abs(c1[6] - x0) < 1, '發動事件（目標、出發點、落點）：' + JSON.stringify(c1));
    near(Math.hypot(B.x - A.x, B.y - A.y), OP.holdDist, 1.5, '閃到面前');
    assert(A.x - x0 > 60 && A.fs && A.fs.id === 'opening' && B.grabbedBy === A.id, '壓制：' + JSON.stringify([A.x - x0, A.fs && A.fs.id, B.grabbedBy]));
    assert(A.buff && A.buff.dealt === OP.dealt && A.buff.taken === OP.taken && A.buff.moveMult === OP.moveMult && (rowOf(B, A.id)[6] & FL.BUFF), '強化：' + JSON.stringify(A.buff));
    near(A.ccd[OP.cdUid] - t0, OP.cooldown, 0.1, '冷卻');
    // 被壓制的人不能動、不能攻擊
    B.in.bits = IN.FIRE | IN.RIGHT; run(room, sec(OP.interval * 2));
    near(Math.hypot(B.x - A.x, B.y - A.y), OP.holdDist, 1.5, '被壓制時走不動');
    assert(!ev(A, 'sw', (e) => e[1] === B.id).length && !ev(A, 'shot', (e) => e[1] === B.id).length, '被壓制時打不出去');
    B.in.bits = 0;
    const end = until(A, 'cs', (e) => e[1] === A.id && e[2] === 2 && e.length > 6, sec(OP.finishAt + 0.6));
    assert(end && end[3] === OP.slashes + 1 && end[6] === B.id && end[7] === 0, '砍完放開：' + JSON.stringify(end));
    const hits = ev(A, 'hit', (e) => e[1] === B.id && e[7] === ULT_W).map((e) => [e[3], e[13]]);
    const slash = Math.round(OP.slashDamage * OP.dealt), left = B.maxHp - slash * OP.slashes;
    const fin = Math.round((OP.finishDamage + OP.finishMissing * (B.maxHp - left)) * OP.dealt);
    assert(hits.length === OP.slashes + 1 && hits.slice(0, OP.slashes).every((h) => h[0] === slash && h[1] === 0) && hits[OP.slashes][0] === fin && hits[OP.slashes][1] === 1,
      '每一刀 ' + slash + '、最後一擊 ' + fin + '：' + JSON.stringify(hits));
    assert(B.hp === left - fin && !B.grabbedBy && B.kvx > 100, '乙剩 ' + (left - fin) + '、被打飛：' + JSON.stringify([B.hp, B.kvx]));
    // 強化期間受到的傷害 ×taken（砍人時硬血甲冑回補了一點：先清掉）
    blood(undefined, { hb: 0 });
    const a0 = A.hp; hit(A, C, 20);
    assert(a0 - A.hp === Math.round(20 * OP.taken), '強化期間受到的傷害 ×' + OP.taken + '：' + (a0 - A.hp));
    run(room, sec(OP.buffTime));
    const be = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2 && e.length === 6 && e[4] === 4)[0];
    assert(!A.buff && be, '強化時間到：' + JSON.stringify(be));
    return '每刀 ' + slash + ' × ' + OP.slashes + '、最後一擊 ' + fin + '：滿血 ' + B.maxHp + ' → ' + (left - fin) + '；強化中受到 20 → ' + Math.round(20 * OP.taken);
  });
  await test('殘血的直接處決：最後一擊吃對方已失去的生命；處決算擊殺', () => {
    duel(80); blood(B4.at, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'hp', hp: 60 }); run(room, 1); clearAll(room);
    A.in.aim = 0; A.in.d = 80; tap(IN.ULT);
    const die = until(A, 'die', (e) => e[1] === B.id, sec(OP.finishAt + 0.6));
    assert(die && !B.alive && die[2] === A.id && die[3] === ULT_W, '60 生命的乙被處決：' + JSON.stringify(die));
    revive();
    return '擊殺武器代號 ' + ULT_W;
  });
  await test('牆後的人、太遠的人選不到；準心指著誰就是誰', () => {
    const wl = Fd.thinWall(60);
    duel(60); place(room, A, wl.r.x - 30, wl.cy, 0); place(room, B, wl.r.x + wl.r.w + 20, wl.cy, Math.PI); run(room, 2);
    blood(B4.at, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 1); clearAll(room);
    A.in.d = 60; tap(IN.ULT);
    assert(ev(A, 'cs', (e) => e[2] === 6).length === 1 && !A.fs, '牆後的乙選不到');
    duel(OP.range + PR + 20); blood(B4.at, { idle: 0 }); clearAll(room);
    A.in.d = OP.range; tap(IN.ULT);
    assert(ev(A, 'cs', (e) => e[2] === 6).length === 1 && !A.fs, '太遠（' + (OP.range + PR + 20) + ' px）選不到');
    duel(70, { dy: -10, cx: LX + 70, cy: LY + 10 }); blood(B4.at, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); clearAll(room);
    A.in.aim = Math.atan2(10, 70); A.in.d = Math.round(Math.hypot(70, 10)); run(room, 1); tap(IN.ULT);     // 準心距離要是整數（伺服器只收整數）
    const c1 = ev(A, 'cs', (e) => e[2] === 1 && e[4] === 4)[0];
    assert(c1 && c1[3] === C.id, '準心指著丙（乙一樣近，在瞄準線旁邊 20 px）：' + JSON.stringify(c1));
    until(A, 'cs', (e) => e[1] === A.id && e[2] === 2 && e.length > 6, sec(OP.finishAt + 0.6));
    return '牆後、太遠選不到；準心指著的丙被選中';
  });

  // ================================================================== 電腦對手
  group('電腦對手');
  await test('電腦吸血鬼：夜宴會放血液擴散；到了杯中滿溢會用開幕、換硬血長矛', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'vampire' }) });
    bp.socket = null; bp.bot = true;
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const step = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); r.onInput(t, [++t.in.seq, 0, 0, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); if (each) each(); } };
    const ln = H.finder(r.map).lane(330);
    const keep = (d) => () => { t.hp = Math.max(t.hp, 120); t.invulnUntil = 0; t.x = ln.x + 50 + d; t.y = ln.y; t.kvx = 0; t.kvy = 0; };
    r.debug(bp, { cmd: 'reset' }); r.debug(t, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 50, y: ln.y }); r.debug(t, { cmd: 'tp', x: ln.x + 190, y: ln.y });
    step(sec(10), () => { keep(140)(); if (bp.bf.n > 80) r.debug(bp, { cmd: 'blood', n: 40, keep: 0 }); });
    const globs = evs.filter((e) => e[0] === 'gb' && e[2] === 1).length;
    assert(globs >= 1, '遠距離要放血液擴散：' + globs);
    evs.length = 0; r.debug(bp, { cmd: 'cd0' }); r.debug(bp, { cmd: 'blood', n: B4.at, idle: 0 });
    step(sec(8), () => { keep(60)(); if (bp.bf.n < 30) r.debug(bp, { cmd: 'blood', n: 60 }); });
    const ult = evs.filter((e) => e[0] === 'cs' && e[2] === 1 && e[4] === 4).length, lance = evs.filter((e) => e[0] === 'sw' && e[2] === WI.lance).length;
    assert(ult >= 1, '杯中滿溢之後要用開幕：' + ult);
    assert(lance >= 1 && bp.w === WI.lance, '換硬血長矛：' + JSON.stringify([lance, WEAPONS[bp.w].name]));
    return '血液擴散 ' + globs + ' 次；開幕 ' + ult + ' 次、長矛揮 ' + lance + ' 下';
  });

  // ================================================================== 送給瀏覽器的資料
  group('送給瀏覽器的資料');
  await test('溫迪戈的快照沒有 R 冷卻、沒有硬血甲冑；吸血鬼還沒有杯中滿溢時也不送 hb', () => {
    setChar(B, 'wendigo'); duel(250); blood(0, { idle: 0 }); room.debug(A, { cmd: 'cd0' }); run(room, 2);
    assert(B.snap.me.uc === undefined && B.snap.me.hb === undefined, '溫迪戈：' + JSON.stringify([B.snap.me.uc, B.snap.me.hb]));
    assert(A.snap.me.uc === 0 && A.snap.me.hb === undefined, '吸血鬼（0 層）：' + JSON.stringify([A.snap.me.uc, A.snap.me.hb]));
    setChar(B, 'default');
    return 'uc 只有有終結技的角色才送；hb 只有杯中滿溢期間才送';
  });

  finish();
})();
