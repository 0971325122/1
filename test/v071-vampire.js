'use strict';
/*
 * PIXEL ARENA - V0.7.1 吸血鬼更新的測試
 *
 *   兩把武器（1 利爪、2 夜宴），技能跟著手上的武器變（Q、E），永恆血夜固定在 C：
 *     利爪　Q 猩紅之爪（強化利爪、流血、多得血宴）、E 體液循環（消耗血宴回血、重置飢餓計時）
 *     夜宴　Q 飢餓狂暴（射速大增、血宴加倍，結束後立刻進入血渴）；普通攻擊是血流，不耗彈藥
 *
 * 和 test/v05-vampire.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 vampire、shared/weapons.js 的 nightfeast），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:vampire2
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const MODES = require('../shared/modes.js');
const { Room } = require('../server/room.js');
const Bots = require('../server/bots.js');
const { WEAPONS, Loadout } = W;
const WI = W.weaponConfig.index, FL = CFG.FL;
const TICK = CFG.TICK_RATE;
const BLEED_W = W.weaponConfig.bleedW;
const VA = CH.get('vampire'), P = VA.passive;
const CW = WEAPONS[WI.claws], NF = WEAPONS[WI.nightfeast];
const BN = VA.skills[2];                                             // 永恆血夜（C，拿哪一把都能用）
const EMP = VA.weaponSkills.claws[0], TRF = VA.weaponSkills.claws[1], FRZ = VA.weaponSkills.nightfeast[0];

CH.define({ id: 't_tank2', name: '測試厚血', stats: { hp: 400 }, weapons: ['pistol'] });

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
    if (each) each(i);
  }
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; }
function setChar(p, id) { p.room.debug(p, { cmd: 'char', id }); }
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const rowOf = (viewer, id) => (viewer.snap.p || []).find((r) => r[0] === id);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
const names = (p) => p.cs.map((k) => (k ? k.name : null));

(async () => {
  console.log('PIXEL ARENA V0.7.1 吸血鬼更新測試');

  const room = mkRoom();
  const A = join(room, '吸血鬼'), B = join(room, '乙'), C = join(room, '丙');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 220 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  setChar(A, 'vampire');
  function duel(d, o) {
    o = o || {};
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY + (o.dy || 0), Math.PI); place(room, C, far.x, far.y, 0);
    run(room, 3); clearAll(room);
  }
  const blood = (n, idle, force) => room.debug(A, Object.assign({ cmd: 'blood' }, n === undefined ? {} : { n }, idle === undefined ? {} : { idle }, force === undefined ? {} : { force }));
  const tap = (bit) => { A.in.bits |= bit; run(room, 2); A.in.bits &= ~bit; };
  const hold = (w) => { if (A.w !== w) { room.onSwitch(A, w); run(room, sec(0.5)); } assert(A.w === w, '換不到 ' + WEAPONS[w].name + '：' + A.w); };
  const swingOnce = () => { A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(CW.windup + CW.active) + 2); };
  const tank = () => { setChar(B, 't_tank2'); room.debug(B, { cmd: 'reset' }); };
  const untank = () => setChar(B, 'default');
  const pin = () => { B.kvx = 0; B.kvy = 0; };

  // ================================================================== 設定檔
  group('設定檔');
  await test('吸血鬼帶兩把武器：1 利爪（近戰）、2 夜宴（遠程）；技能跟著武器，永恆血夜固定在 C', () => {
    assert(VA.weapons.join() === 'claws,nightfeast,lance', '武器（V0.8.1 多第三把硬血長矛）：' + VA.weapons);
    assert(CW.type === 'melee' && NF && NF.name === '夜宴' && NF.type === 'gun' && NF.charOnly === 'vampire' && NF.noAmmo === true && NF.stream === true, '夜宴：' + JSON.stringify(NF));
    assert(VA.skills[0] === null && VA.skills[1] === null && BN && BN.kind === 'bloodnight' && BN.key === 'C' && BN.uid === 2, '固定技能只有 C 的永恆血夜：' + JSON.stringify(VA.skills.map((k) => k && k.name)));
    assert(EMP.name === '猩紅之爪' && EMP.kind === 'empower' && EMP.key === 'Q' && EMP.weapon === 'claws', '利爪 Q：' + JSON.stringify([EMP.name, EMP.key, EMP.weapon]));
    assert(TRF.name === '體液循環' && TRF.kind === 'transfuse' && TRF.key === 'E' && TRF.weapon === 'claws', '利爪 E：' + JSON.stringify([TRF.name, TRF.key]));
    assert(FRZ.name === '飢餓狂暴' && FRZ.kind === 'frenzy' && FRZ.key === 'Q' && FRZ.weapon === 'nightfeast', '夜宴 Q：' + JSON.stringify([FRZ.name, FRZ.key]));
    assert(VA.weaponSkills.nightfeast[1] && VA.weaponSkills.nightfeast[1].kind === 'diffuse' && VA.weaponSkills.nightfeast[1].key === 'E', '夜宴 E：血液擴散（V0.8.1）');
    const ids = VA.allSkills.filter(Boolean).map((k) => k.uid);
    assert(new Set(ids).size === ids.length && ids.every((u) => VA.allSkills[u] && VA.allSkills[u].uid === u), '每個技能有自己的編號（冷卻各自算）：' + ids);
    assert(CH.skillsFor(VA, 'claws').map((k) => k && k.name).join() === '猩紅之爪,體液循環,永恆血夜' && CH.skillsFor(VA, 'nightfeast').map((k) => k && k.name).join() === '飢餓狂暴,血液擴散,永恆血夜', '兩把武器的技能組');
    return '利爪：Q 猩紅之爪、E 體液循環；夜宴：Q 飢餓狂暴、E 血液擴散；C 永恆血夜（技能編號 ' + ids.join('、') + '）';
  });
  await test('數字都在設定檔：猩紅之爪、體液循環、飢餓狂暴、夜宴', () => {
    assert(EMP.duration > 0 && EMP.damageAdd > 0 && EMP.rangeAdd > 0 && EMP.arcAdd >= 0 && EMP.bleedDps > 0 && EMP.bleedTime > 0 && EMP.bleedTick > 0 && EMP.feastBonus > 0 && EMP.cooldown > 0, '猩紅之爪：' + JSON.stringify(EMP));
    assert(TRF.costFrac > 0 && TRF.costFrac < 1 && TRF.minCost >= 1 && TRF.heal >= 0 && TRF.healPer > 0 && TRF.cooldown > 0, '體液循環：' + JSON.stringify(TRF));
    assert(FRZ.duration > 0 && FRZ.fireRate > 1 && FRZ.feastMult === 2 && FRZ.after === 1 && P.debuffs[0].name === '血渴' && FRZ.cooldown > 0, '飢餓狂暴：' + JSON.stringify(FRZ));
    assert(NF.damage > 0 && NF.cooldown > 0 && NF.range > 0 && NF.mag === 0 && NF.reserve === 0, '夜宴：' + JSON.stringify([NF.damage, NF.cooldown, NF.range]));
    assert(BN.cost === 80 && BN.cooldown === 20 && BN.duration === 5 && P.kind === 'bloodfeast' && P.per === 10 && P.starve === 14, '永恆血夜照先前的設計不變；減益間隔 V0.8.1 改成 14 秒：' + P.starve);
    return '猩紅之爪 +' + EMP.damageAdd + ' 傷害／+' + EMP.rangeAdd + ' px／流血每秒 ' + EMP.bleedDps + '×' + EMP.bleedTime + ' 秒；體液循環 ' + TRF.costFrac * 100 + '% 層數；飢餓狂暴 射速 ×' + FRZ.fireRate + '、血宴 ×' + FRZ.feastMult;
  });
  await test('設定檔寫錯會直接報錯：技能和固定技能撞格、強化技能放在槍上、沒有血宴卻用飢餓狂暴、別的角色帶夜宴', () => {
    const bad = [
      { id: 't_bad1', passive: VA.passive, weapons: ['claws'], skills: [{ kind: 'heal', amount: 10 }, null, null], weaponSkills: { claws: [{ kind: 'transfuse' }] } },
      { id: 't_bad2', passive: VA.passive, weapons: ['claws', 'nightfeast'], weaponSkills: { nightfeast: [{ kind: 'empower' }] } },
      { id: 't_bad3', weapons: ['claws'], weaponSkills: { claws: [{ kind: 'frenzy' }] } },
      { id: 't_bad4', weapons: ['nightfeast'] },
      { id: 't_bad5', weapons: ['claws'], weaponSkills: { pistol: [{ kind: 'dash' }] } }
    ];
    const errs = bad.map((d) => { try { CH.define(d); return null; } catch (e) { return e.message; } });
    assert(errs.every(Boolean) && bad.every((d) => !CH.has(d.id)), '應該全部報錯：' + JSON.stringify(errs));
    return errs.length + ' 種寫法都擋下來了';
  });

  // ================================================================== 按 1、2 切換，技能跟著武器
  group('按 1、2 切換武器：Q、E 跟著手上的武器變');
  await test('進場拿利爪（Q 猩紅之爪、E 體液循環、C 永恆血夜）；換夜宴（Q 飢餓狂暴、E 血液擴散、C 永恆血夜）；換回來又是利爪的', () => {
    const r = mkRoom({ legacy: false });
    const p = join(r, '吸', { loadout: Loadout.normalize({ c: 'vampire' }) }); run(r, 3);
    assert(p.slots.join() === [WI.claws, WI.nightfeast, WI.lance].join() && p.w === WI.claws, '武器欄：' + JSON.stringify([p.slots, p.w]));
    assert(names(p).join() === '猩紅之爪,體液循環,永恆血夜', '拿利爪：' + names(p));
    assert(p.snap.me.cds.join() === '0,0,0' && p.snap.me.cdu.length === VA.allSkills.length, '冷卻：' + JSON.stringify([p.snap.me.cds, p.snap.me.cdu]));
    r.onSwitch(p, WI.nightfeast); run(r, sec(0.5));
    assert(p.w === WI.nightfeast && names(p).join() === '飢餓狂暴,血液擴散,永恆血夜' && p.snap.me.cds.join() === '0,0,0', '拿夜宴：' + JSON.stringify([names(p), p.snap.me.cds]));
    assert(p.snap.me.m === -1 && p.snap.me.r === -1, '夜宴沒有彈匣：' + JSON.stringify([p.snap.me.m, p.snap.me.r]));
    r.onSwitch(p, WI.claws); run(r, sec(0.5));
    assert(p.w === WI.claws && names(p).join() === '猩紅之爪,體液循環,永恆血夜', '換回利爪：' + names(p));
    return '利爪 ' + names(p).join('／') + '；夜宴 飢餓狂暴／血液擴散／永恆血夜';
  });
  await test('冷卻跟著技能走：猩紅之爪冷卻中換夜宴，飢餓狂暴照樣能放；換回利爪，猩紅之爪還在冷卻', () => {
    duel(200); blood(50, 0); hold(WI.claws);
    tap(IN.SKILL); run(room, 2);
    assert(A.emp && A.snap.me.cds[0] > EMP.cooldown - 0.5, '猩紅之爪應該發動：' + JSON.stringify(A.snap.me.cds));
    hold(WI.nightfeast);
    assert(A.snap.me.cds[0] === 0, '飢餓狂暴不該跟著冷卻：' + JSON.stringify(A.snap.me.cds));
    tap(IN.SKILL); run(room, 2);
    assert(A.frz && A.snap.me.cds[0] > FRZ.cooldown - 0.5, '飢餓狂暴應該發動：' + JSON.stringify(A.snap.me.cds));
    hold(WI.claws);
    const left = A.snap.me.cds[0];
    assert(left > EMP.cooldown - 2 && left < EMP.cooldown, '猩紅之爪還在冷卻：' + left);
    const cu = A.snap.me.cdu;
    assert(cu[EMP.uid] === left && cu[FRZ.uid] > FRZ.cooldown - 2 && cu[TRF.uid] === 0 && cu[BN.uid] === 0, '每個技能各自的冷卻（cdu）：' + JSON.stringify(cu));
    room.debug(A, { cmd: 'reset' });
    return '猩紅之爪剩 ' + left + ' 秒；飢餓狂暴剩 ' + cu[FRZ.uid] + ' 秒';
  });
  await test('永恆血夜在 C：拿利爪、拿夜宴都能放', () => {
    const out = [];
    for (const w of [WI.claws, WI.nightfeast]) {
      duel(50); hold(w); blood(BN.cost); run(room, 1); clearAll(room);
      tap(IN.SKILL3); run(room, 3);
      const st = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
      assert(A.bn && st && st[4] === 2 && st[5] === BN.uid, WEAPONS[w].name + '：' + JSON.stringify(st));
      out.push(WEAPONS[w].name);
      room.debug(A, { cmd: 'reset' });
    }
    return out.join('、') + '都放得出來';
  });

  // ================================================================== 夜宴
  group('夜宴：普通攻擊發射血流，不耗彈藥');
  await test('按住左鍵一直射：不消耗彈藥、不用裝填、不會「沒子彈」；按 R 也沒有反應', () => {
    duel(260, { dy: 80 }); hold(WI.nightfeast);
    assert(A.ammo[WI.nightfeast] === null, '夜宴沒有彈藥表：' + JSON.stringify(A.ammo[WI.nightfeast]));
    A.in.bits = IN.FIRE; run(room, sec(4)); A.in.bits = 0; room.onReload(A); run(room, 3);
    const shots = ev(A, 'shot', (e) => e[1] === A.id).length;
    near(shots, 4 / NF.cooldown, 2, '4 秒射幾發');
    assert(ev(A, 'dry').length === 0 && ev(A, 'rl').length === 0 && !A.reloadEnd, '不該沒子彈或裝填：' + JSON.stringify([ev(A, 'dry').length, ev(A, 'rl').length]));
    assert(A.snap.me.m === -1, '快照的彈匣：' + A.snap.me.m);
    return '4 秒 ' + shots + ' 發，0 次沒子彈、0 次裝填';
  });
  await test('血流打中人：每發 ' + NF.damage + ' 傷害、射程 ' + NF.range + ' px；造成的傷害照樣累積血宴', () => {
    duel(120); tank(); place(room, B, LX + 120, LY, Math.PI); hold(WI.nightfeast); blood(0, 0); A.bf.acc = 0; run(room, 1); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(1), pin); A.in.bits = 0; run(room, sec(0.8));
    const hits = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id);
    assert(hits.length >= 5 && hits.every((e) => e[3] === NF.damage && e[7] === WI.nightfeast), '每發傷害：' + JSON.stringify(hits.map((e) => [e[3], e[7]])));
    const dealt = 400 - B.hp;
    assert(A.bf.n === Math.floor(dealt / P.per), '血宴層數：' + JSON.stringify([A.bf.n, dealt]));
    place(room, B, LX + NF.range + 40, LY, Math.PI); run(room, 2); const h0 = B.hp; clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(1), pin); A.in.bits = 0; run(room, sec(1));
    assert(B.hp === h0, '射程外打不到：' + JSON.stringify([h0, B.hp]));
    untank();
    return hits.length + ' 發命中、共 ' + dealt + ' 傷害 → ' + A.bf.n + ' 層；' + (NF.range + 40) + ' px 外打不到';
  });
  await test('近戰競技（不帶槍）：吸血鬼只有利爪；技能照樣跟著利爪', () => {
    const r = mkRoom({ legacy: false, mode: 'melee' });
    const p = join(r, '吸', { loadout: Loadout.normalize({ c: 'vampire' }) }); run(r, 3);
    assert(MODES.get('melee').guns === false && p.slots.join() === [WI.claws, WI.lance].join() && names(p).join() === '猩紅之爪,體液循環,永恆血夜', '利爪和（鎖住的）硬血長矛：' + JSON.stringify([p.slots, names(p)]));
    r.onSwitch(p, WI.nightfeast); run(r, sec(0.5));
    assert(p.w === WI.claws, '換不到夜宴：' + p.w);
    return '武器欄 ' + p.slots.map((i) => WEAPONS[i].name).join();
  });

  // ================================================================== 猩紅之爪
  group('利爪 Q「猩紅之爪」');
  await test('發動：' + EMP.duration + ' 秒、冷卻 ' + EMP.cooldown + ' 秒；拿著利爪時身上有猩紅的旗標，換夜宴就沒有', () => {
    duel(200); hold(WI.claws); clearAll(room);
    tap(IN.SKILL); run(room, 2);
    const st = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(A.emp && st && st[3] === EMP.duration && st[4] === 0 && st[5] === EMP.uid, '開始事件：' + JSON.stringify(st));
    near(A.ccd[EMP.uid] - room.time, EMP.cooldown, 0.2, '冷卻');
    assert((rowOf(B, A.id)[6] & FL.EMPOWER) !== 0, '別人看得到猩紅旗標');
    assert(A.snap.me.em > EMP.duration - 0.3 && A.snap.me.emu === EMP.uid, '自己的剩餘時間：' + JSON.stringify([A.snap.me.em, A.snap.me.emu]));
    hold(WI.nightfeast);
    assert((rowOf(B, A.id)[6] & FL.EMPOWER) === 0 && A.emp, '拿夜宴時不亮（效果還在）');
    hold(WI.claws);
    run(room, sec(EMP.duration));
    const en = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2 && e[5] === EMP.uid)[0];
    assert(!A.emp && en && (rowOf(B, A.id)[6] & FL.EMPOWER) === 0, '時間到結束：' + JSON.stringify(en));
    room.debug(A, { cmd: 'reset' });
    return '開始 ' + JSON.stringify(st) + '，結束 ' + JSON.stringify(en);
  });
  await test('強化期間：利爪每下 +' + EMP.damageAdd + ' 傷害、距離 +' + EMP.rangeAdd + ' px', () => {
    const far1 = CW.range + CFG.PLAYER_R + EMP.rangeAdd - 2;           // 只有強化過的利爪構得到
    duel(far1); tank(); place(room, B, LX + far1, LY, Math.PI); hold(WI.claws); blood(0, 0); run(room, sec(0.4)); clearAll(room);
    swingOnce();
    assert(B.hp === 400, '沒強化時 ' + far1 + ' px 打不到：' + B.hp);
    tap(IN.SKILL); run(room, 2); place(room, B, LX + far1, LY, Math.PI); room.debug(A, { cmd: 'tp', x: LX, y: LY, aim: 0 }); A.in.aim = 0; blood(0, 0); run(room, sec(0.4)); clearAll(room);
    swingOnce();
    const hit = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id && e[7] === WI.claws)[0];
    assert(hit && hit[3] === CW.damage + EMP.damageAdd, '強化的一下：' + JSON.stringify(hit));
    untank(); room.debug(A, { cmd: 'reset' });
    return far1 + ' px：沒強化打不到，強化後 ' + hit[3] + ' 傷害（' + CW.damage + ' + ' + EMP.damageAdd + '）';
  });
  await test('每次命中：多 ' + EMP.feastBonus + ' 層血宴、讓對方流血（每秒 ' + EMP.bleedDps + '，' + EMP.bleedTime + ' 秒，不看護甲）', () => {
    duel(CW.range); tank(); place(room, B, LX + CW.range, LY, Math.PI); room.debug(B, { cmd: 'armor', v: 30 }); hold(WI.claws); blood(0, 0);
    tap(IN.SKILL); run(room, 2); place(room, B, LX + CW.range, LY, Math.PI); room.debug(B, { cmd: 'armor', v: 30 }); room.debug(A, { cmd: 'tp', x: LX, y: LY, aim: 0 }); A.in.aim = 0; blood(0, 0); run(room, sec(0.4)); clearAll(room);
    swingOnce();
    const hit = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id && e[7] === WI.claws)[0];
    assert(hit, '要打中');
    const want = Math.floor((CW.damage + EMP.damageAdd) / P.per) + EMP.feastBonus;
    assert(A.bf.n === want, '血宴：' + JSON.stringify([A.bf.n, want]));
    assert(B.bleeds && B.bleeds.length === 1 && (rowOf(A, B.id)[6] & FL.BLEED) !== 0, '乙要流血：' + JSON.stringify(B.bleeds));
    const hp0 = B.hp, ar0 = B.armor, cb0 = A.combo; clearAll(room);
    run(room, sec(EMP.bleedTime) + 3, pin);
    const bl = ev(B, 'hit', (e) => e[1] === B.id && e[2] === A.id && e[7] === BLEED_W);
    const tot = bl.reduce((s, e) => s + e[3], 0);
    assert(tot === EMP.bleedDps * EMP.bleedTime && bl.length === Math.round(EMP.bleedTime / EMP.bleedTick), '流血總傷害：' + JSON.stringify(bl.map((e) => e[3])));
    assert(B.hp === hp0 - tot && B.armor === ar0 && !B.bleeds && (rowOf(A, B.id)[6] & FL.BLEED) === 0, '不看護甲、流完就停：' + JSON.stringify([hp0, B.hp, ar0, B.armor]));
    assert(bl.every((e) => e[11] <= cb0), '流血不算連擊：' + JSON.stringify([cb0, bl.map((e) => e[11])]));
    untank(); room.debug(A, { cmd: 'reset' });
    return '命中得 ' + want + ' 層；流血 ' + bl.length + ' 跳共 ' + tot + '，護甲 ' + ar0 + ' 沒動';
  });
  await test('流血再打中只會重新計時，不會疊加；猩紅之爪沒開時打中不會流血', () => {
    duel(CW.range); tank(); place(room, B, LX + CW.range, LY, Math.PI); hold(WI.claws); blood(0, 0); run(room, sec(0.4)); clearAll(room);
    swingOnce();
    assert(!B.bleeds, '沒強化不流血');
    tap(IN.SKILL); run(room, 2);
    for (let i = 0; i < 3; i++) { place(room, B, LX + CW.range, LY, Math.PI); room.debug(A, { cmd: 'tp', x: LX, y: LY, aim: 0 }); A.in.aim = 0; run(room, sec(0.3)); swingOnce(); }
    assert(B.bleeds && B.bleeds.length === 1 && Math.abs(B.bleeds[0].until - room.time - EMP.bleedTime) < 0.6, '只有一筆、時間重新算：' + JSON.stringify(B.bleeds && B.bleeds.map((b) => b.until - room.time)));
    run(room, sec(EMP.bleedTime) + 3);
    untank(); room.debug(A, { cmd: 'reset' });
    return '打中 3 下：流血只有 1 筆';
  });
  await test('被流血扣到死：算吸血鬼的擊殺，擊殺訊息用流血的代號；吸血鬼自己先死了，流血照樣流完', () => {
    duel(CW.range); hold(WI.claws); room.debug(B, { cmd: 'hp', hp: 3 });
    tap(IN.SKILL); run(room, 2); place(room, B, LX + CW.range, LY, Math.PI); room.debug(B, { cmd: 'hp', hp: CW.damage + EMP.damageAdd + 3 }); room.debug(A, { cmd: 'tp', x: LX, y: LY, aim: 0 }); A.in.aim = 0; run(room, sec(0.3)); clearAll(room);
    const k0 = A.kills;
    swingOnce();
    assert(B.alive && B.hp === 3 && B.bleeds, '還剩 3 生命、在流血：' + JSON.stringify([B.alive, B.hp]));
    A.invulnUntil = 0; room.damage(A, C, 999, { kind: 'melee', w: WI.katana, dir: 0, x: A.x, y: A.y, nocrit: true });
    assert(!A.alive, '吸血鬼先死');
    run(room, sec(EMP.bleedTime));
    const die = ev(B, 'die', (e) => e[1] === B.id)[0];
    assert(!B.alive && die && die[2] === A.id && die[3] === BLEED_W && A.kills === k0 + 1, '死亡事件：' + JSON.stringify(die));
    run(room, sec(CFG.RESPAWN_TIME || 3) + 10);
    return '擊殺 ' + JSON.stringify(die);
  });

  // ================================================================== 體液循環
  group('利爪 E「體液循環」');
  await test('不到 ' + TRF.minCost + ' 層：不發動、不進冷卻，告訴自己還差幾層', () => {
    duel(200); hold(WI.claws); blood(TRF.minCost - 1); run(room, 1); clearAll(room);
    tap(IN.SKILL2); run(room, 3);
    const no = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 0)[0];
    assert(no && no[3] === 1 && no[4] === 1 && no[5] === TRF.uid && A.ccd[TRF.uid] <= room.time && A.bf.n === TRF.minCost - 1, JSON.stringify([no, A.bf.n]));
    assert(ev(B, 'cs').length === 0, '只有自己收到');
    return '還差 ' + no[3] + ' 層';
  });
  await test('消耗 ' + TRF.costFrac * 100 + '% 層數（至少 ' + TRF.minCost + '）回復 ' + TRF.heal + ' + 每層 ' + TRF.healPer + ' 生命；冷卻 ' + TRF.cooldown + ' 秒', () => {
    const out = [];
    for (const n of [TRF.minCost, 34, 100]) {
      duel(200); hold(WI.claws); room.debug(A, { cmd: 'cd0' }); blood(n, 0); run(room, 1);
      room.debug(A, { cmd: 'hp', hp: 20 }); A.lz = 0; run(room, 1); clearAll(room);
      const n0 = A.bf.n, h0 = A.hp;
      tap(IN.SKILL2); run(room, 1);
      const cost = Math.min(n0, Math.max(TRF.minCost, Math.ceil(n0 * TRF.costFrac - 1e-9)));
      const st = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
      const heal = Math.min(A.maxHp - h0, Math.round(TRF.heal + TRF.healPer * cost));
      assert(st && st[5] === TRF.uid && st[6] === cost && A.bf.n === n0 - cost, n0 + ' 層：' + JSON.stringify([st, A.bf.n]));
      assert(st[3] === heal && Math.abs(A.hp - (h0 + heal)) <= 2, n0 + ' 層回復：' + JSON.stringify([st[3], heal, h0, A.hp]));
      near(A.ccd[TRF.uid] - room.time, TRF.cooldown, 0.2, '冷卻');
      out.push(n0 + ' 層 −' + cost + ' → +' + heal);
    }
    room.debug(A, { cmd: 'reset' });
    return out.join('；');
  });
  await test('重置「沒造成傷害」的計時：減益全部清除，之後重新從 0 秒算', () => {
    duel(200); hold(WI.claws); room.debug(A, { cmd: 'cd0' });
    blood(10, P.starve * 2 + 0.5); run(room, 2);                     // 10 層：沒有增益（有增益會先掉階，不會進減益）
    assert(A.bf.stage === 2, '先進入第 2 項減益：' + A.bf.stage);
    tap(IN.SKILL2); run(room, 2);
    assert(A.bf.stage === 0 && A.bf.mask < 16 && A.snap.me.bh < 0.5, '減益清除、計時歸零：' + JSON.stringify([A.bf.stage, A.bf.mask, A.snap.me.bh]));
    run(room, sec(P.starve - 1));
    assert(A.bf.stage === 0, '還沒到時間：' + A.bf.stage);
    run(room, sec(1.5));
    assert(A.bf.stage === 1, P.starve + ' 秒後才又進血渴：' + A.bf.stage);
    room.debug(A, { cmd: 'reset' });
    return '第 2 項減益 → 清除；' + P.starve + ' 秒後才又飢餓';
  });

  // ================================================================== 飢餓狂暴
  group('夜宴 Q「飢餓狂暴」');
  await test('發動：' + FRZ.duration + ' 秒內血流射速 ×' + FRZ.fireRate + '；冷卻 ' + FRZ.cooldown + ' 秒', () => {
    duel(260, { dy: 80 }); hold(WI.nightfeast); blood(0, 0); run(room, 1); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(2)); A.in.bits = 0; run(room, 3);
    const base = ev(A, 'shot', (e) => e[1] === A.id).length;
    run(room, sec(0.5)); clearAll(room);
    tap(IN.SKILL); run(room, 1);
    const st = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(A.frz && st && st[3] === FRZ.duration && st[5] === FRZ.uid && (rowOf(B, A.id)[6] & FL.FRENZY) !== 0, '開始：' + JSON.stringify(st));
    near(A.ccd[FRZ.uid] - room.time, FRZ.cooldown, 0.2, '冷卻');
    clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(2)); A.in.bits = 0; run(room, 3);
    const fast = ev(A, 'shot', (e) => e[1] === A.id).length;
    near(fast / base, FRZ.fireRate, 0.25, '射速倍率');
    run(room, sec(FRZ.duration));
    room.debug(A, { cmd: 'reset' });
    return '2 秒 ' + base + ' 發 → ' + fast + ' 發';
  });
  await test('期間獲得的血宴加倍（血流、利爪、永恆血夜都一樣）；只加快槍的射速，利爪的出手速度不變', () => {
    duel(120); tank(); place(room, B, LX + 120, LY, Math.PI); hold(WI.nightfeast); blood(0, 0); run(room, 1);
    tap(IN.SKILL); run(room, 1); clearAll(room); blood(0, 0);
    room.damage(B, A, 30, { kind: 'melee', w: WI.claws, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true });
    assert(A.bf.n === Math.floor(30 * FRZ.feastMult / P.per), '30 傷害得到的層數：' + A.bf.n);
    hold(WI.claws); place(room, B, LX + CW.range, LY, Math.PI); room.debug(A, { cmd: 'tp', x: LX, y: LY, aim: 0 }); A.in.aim = 0; run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(2), () => { pin(); B.x = LX + CW.range; B.y = LY; A.kvx = 0; A.kvy = 0; A.x = LX; A.y = LY; }); A.in.bits = 0;
    const sw = ev(A, 'sw', (e) => e[1] === A.id).length;
    near(sw, 2 / CW.cooldown, 1.01, '利爪 2 秒揮幾下');
    untank(); room.debug(A, { cmd: 'reset' });
    return '30 傷害 → ' + Math.floor(30 * FRZ.feastMult / P.per) + ' 層；利爪 2 秒 ' + sw + ' 下';
  });
  await test('結束後立刻進入「血渴」（就算有增益也一樣），再造成傷害就清除', () => {
    duel(260, { dy: 80 }); hold(WI.nightfeast); blood(70, 0); run(room, 1); clearAll(room);
    tap(IN.SKILL); run(room, sec(FRZ.duration) + 3);
    const en = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2 && e[5] === FRZ.uid)[0];
    assert(!A.frz && en && en[3] === 1, '結束事件：' + JSON.stringify(en));
    assert(A.bf.stage >= 1 && (A.bf.mask & 16) && (A.bf.mask & 7) === 7 && (rowOf(B, A.id)[6] & FL.FRENZY) === 0, '血渴＋三項增益：' + JSON.stringify([A.bf.stage, A.bf.mask]));
    const bfe = ev(A, 'bf', (e) => e[1] === A.id);
    assert(bfe.length > 0, '血宴狀態有更新（畫面顯示血渴）');
    const n0 = A.bf.n;
    run(room, sec(1));
    assert(A.bf.n < n0, '有減益時層數照樣流失：' + JSON.stringify([n0, A.bf.n]));
    room.damage(B, A, 10, { kind: 'melee', w: WI.claws, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true }); run(room, 1);
    assert(A.bf.stage === 0 && !(A.bf.mask & 16), '造成傷害就清除：' + JSON.stringify([A.bf.stage, A.bf.mask]));
    room.debug(A, { cmd: 'reset' });
    return '結束 → 血渴（mask ' + bfe.length + ' 次更新）；打中人 → 清除';
  });
  await test('死亡：猩紅之爪、飢餓狂暴、強制的血渴、身上的流血都清掉', () => {
    duel(200); hold(WI.nightfeast); blood(30, 0); run(room, 1);
    tap(IN.SKILL); run(room, 2); hold(WI.claws); tap(IN.SKILL); run(room, 2);
    A.bleeds = [{ a: B.id, sid: B.sid, until: room.time + 5, next: room.time + 0.5, dps: 1, tick: 0.5, acc: 0 }];
    blood(30, 0, 1);
    assert(A.emp && A.frz && A.bf.force === 1, '先有狀態');
    A.invulnUntil = 0; room.damage(A, B, 999, { kind: 'melee', w: WI.katana, dir: 0, x: A.x, y: A.y, nocrit: true });
    assert(!A.alive && !A.emp && !A.frz && !A.bleeds, '死亡時清掉：' + JSON.stringify([!!A.emp, !!A.frz, !!A.bleeds]));
    run(room, sec(CFG.RESPAWN_TIME || 3) + 10);
    assert(A.alive && A.bf.force === 0 && A.bf.stage === 0, '重生後：' + JSON.stringify([A.alive, A.bf.force, A.bf.stage]));
    room.debug(A, { cmd: 'reset' });
    return '全部清掉';
  });

  // ================================================================== 電腦對手
  group('電腦對手');
  await test('電腦吸血鬼：遠用夜宴（會開飢餓狂暴）、近用利爪（會開猩紅之爪）、血少時用體液循環、層數夠就放永恆血夜', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'vampire' }) });
    bp.socket = null; bp.bot = true;
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const step = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); r.onInput(t, [++t.in.seq, 0, 0, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); if (each) each(); } };
    const ln = H.finder(r.map).lane(330);
    const keep = (d) => () => { t.hp = Math.max(t.hp, 120); t.invulnUntil = 0; t.x = d === null ? bp.x + 16 : ln.x + 50 + d; t.y = d === null ? bp.y : ln.y; t.kvx = 0; t.kvy = 0; };
    const used = () => new Set(evs.filter((e) => e[0] === 'cs' && e[2] === 1).map((e) => e[5]));
    const nm = (s) => Array.from(s).map((u) => VA.allSkills[u].name).join('、') || '（沒有）';
    r.debug(bp, { cmd: 'reset' }); r.debug(t, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 50, y: ln.y }); r.debug(t, { cmd: 'tp', x: ln.x + 190, y: ln.y });
    // 1. 遠距離（140 px）：用夜宴射，會開飢餓狂暴
    step(sec(6), keep(140));
    const farShots = evs.filter((e) => e[0] === 'shot' && e[2] === WI.nightfeast).length, farUsed = used();
    assert(farShots > 5, '遠距離要用夜宴射：' + farShots);
    assert(farUsed.has(FRZ.uid), '遠距離要開飢餓狂暴：' + nm(farUsed));
    // 2. 貼身、層數不夠放永恆血夜：用利爪，會開猩紅之爪
    // （遠距離那一段可能已經打到 90 層、拿到保留到死亡的「杯中滿溢」：清掉，不然會改拿硬血長矛）
    evs.length = 0; r.debug(bp, { cmd: 'cd0' }); r.debug(bp, { cmd: 'blood', n: 20, idle: 0, keep: 0 });
    step(sec(6), () => { keep(null)(); if (bp.bf.n > 60) r.debug(bp, { cmd: 'blood', n: 20, keep: 0 }); });
    const nearSw = evs.filter((e) => e[0] === 'sw' && e[2] === WI.claws).length, nearUsed = used();
    assert(nearSw > 5, '貼身要用利爪：' + nearSw);
    assert(nearUsed.has(EMP.uid), '貼身要開猩紅之爪：' + nm(nearUsed));
    // 3. 血少：用體液循環
    evs.length = 0; r.debug(bp, { cmd: 'cd0' }); r.debug(bp, { cmd: 'blood', n: 40, idle: 0 });
    step(sec(6), () => { keep(null)(); if (bp.alive) bp.hp = Math.min(bp.hp, 40); if (bp.bf.n > 60) r.debug(bp, { cmd: 'blood', n: 40 }); });
    const lowUsed = used();
    assert(lowUsed.has(TRF.uid), '血少要用體液循環：' + nm(lowUsed));
    // 4. 層數夠、貼著人：放永恆血夜
    evs.length = 0; r.debug(bp, { cmd: 'cd0' }); r.debug(bp, { cmd: 'blood', n: 90, idle: 0 });
    step(sec(4), keep(null));
    const bnUsed = used();
    assert(bnUsed.has(BN.uid), '層數夠要放永恆血夜：' + nm(bnUsed));
    return '遠距離 ' + farShots + ' 發血流（' + nm(farUsed) + '）；貼身 ' + nearSw + ' 下利爪（' + nm(nearUsed) + '）；血少（' + nm(lowUsed) + '）；90 層（' + nm(bnUsed) + '）';
  });

  // ================================================================== 送給瀏覽器的資料
  group('送給瀏覽器的資料');
  await test('角色技能事件多一欄技能編號；體液循環多一欄消耗的層數；換武器後 ks／cds 跟著換', () => {
    duel(200); hold(WI.claws); room.debug(A, { cmd: 'cd0' }); blood(40, 0); run(room, 1); clearAll(room);
    tap(IN.SKILL2); run(room, 2);
    const e1 = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(e1 && e1.length === 7 && e1[4] === 1 && e1[5] === TRF.uid && e1[6] > 0, '體液循環：' + JSON.stringify(e1));
    assert(A.snap.me.cfu === -1 && A.snap.me.cdu[TRF.uid] > 0, 'cfu／cdu：' + JSON.stringify([A.snap.me.cfu, A.snap.me.cdu]));
    hold(WI.nightfeast);
    assert(A.snap.me.cds[1] === 0 && A.snap.me.ks.every((x) => !x), '夜宴的 E 是血液擴散（V0.8.1）：' + JSON.stringify(A.snap.me.cds));
    room.debug(A, { cmd: 'reset' });
    return JSON.stringify(e1);
  });
  await test('沒有武器技能的角色（溫迪戈）：快照不送 cdu', () => {
    const r = mkRoom({ legacy: false });
    const p = join(r, '溫', { loadout: Loadout.normalize({ c: 'wendigo' }) }); run(r, 3);
    assert(p.snap.me.cdu === undefined && !CH.hasWeaponSkills(CH.get('wendigo')) && CH.hasWeaponSkills(VA), JSON.stringify(Object.keys(p.snap.me)));
    return 'cdu 只有吸血鬼才送';
  });

  finish();
})();
