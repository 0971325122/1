'use strict';
/*
 * PIXEL ARENA - V0.8 角色「巫妖」的測試
 *
 *   數值：生命 70、移速正常；武器「卷軸」：遠程、射速慢、傷害低、不耗彈藥
 *   被動「古老巫術」：咒言命中刻下咒印（最多三層），技能命中時引爆——額外傷害、照層數縮短那個技能的冷卻
 *   被動「陰影」：身後的陰影分身延遲半秒重複普攻和技能，威力四成；可以被打散，15 秒後重新凝聚
 *   兩套技能組：按 X 換，Q／E／C 跟著換，同一個鍵位的兩招共用冷卻
 *     第一套：燎原烈火、古老的窸窣、安息之臂　　第二套：扭曲之火、響徹雲霄的恐懼、融合之線
 *   附屬技能 V「空間巫術」：瞬移
 *
 * 和 test/v072-wendigo.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 lich、shared/weapons.js 的 scroll），改了數字這裡不用跟著改；
 * 只有「使用者指定的數字」那一項是寫死的，用來確認設定檔沒有被改錯。
 *
 *   執行： npm run test:lich
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN, FL } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const Bots = require('../server/bots.js');
const { WEAPONS, Loadout } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, DT = CFG.DT, PR = CFG.PLAYER_R;
const CWS = W.weaponConfig.charSkillWs, CWS2 = W.weaponConfig.charSkillWs2, CURSE_W = W.weaponConfig.curseW;
const LI = CH.get('lich'), CU = LI.curse, SH = LI.shade, SETS = LI.sets, AUX = LI.aux;
const S1 = SETS.list[0].own, S2 = SETS.list[1].own;
const FW = S1[0], WH = S1[1], GA = S1[2], VX = S2[0], DR = S2[1], TE = S2[2];
const SC = WEAPONS[WI.scroll];

CH.define({ id: 't_tank3', name: '測試厚血', stats: { hp: 400 } });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); if (m.zn) p.zn = m.zn; if (m.lk) p.lk = m.lk; } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.zn = []; p.lk = []; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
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

(async () => {
  console.log('PIXEL ARENA V0.8 角色「巫妖」測試');

  const room = mkRoom();
  const A = join(room, '巫妖'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  const fars = [];
  for (let y = 40; y < room.map.PH - 40 && fars.length < 2; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 230 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14) && fars.every((f) => Math.hypot(f.x - x, f.y - y) > 60)) { fars.push({ x, y }); if (fars.length >= 2) break; }
  }
  assert(fars.length === 2, '找不到另外兩個人的位置');
  setChar(A, 'lich');
  const ALL = [A, B, C, D];
  function revive() { for (let i = 0; i < sec(CFG.RESPAWN_TIME) + 5 && ALL.some((p) => !p.alive); i++) run(room, 1); }
  const noShade = () => room.debug(A, { cmd: 'shade', down: true, t: 99999 });
  /*
   * 甲（巫妖）在 LX 面向右，乙在右邊 d 像素面向左；丙、丁放到很遠的地方（o.c / o.dd 給距離就放在同一條線上）。
   * o.shade = true 才留著陰影（預設先把陰影打散，傷害才好算）；o.set = 第幾套技能組
   */
  function duel(d, o) {
    o = o || {};
    revive();
    room.zones.length = 0; for (const g of room.links.slice()) room.endLink(g);
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY + (o.dy || 0), Math.PI);
    place(room, C, o.c === undefined ? fars[0].x : LX + o.c, o.c === undefined ? fars[0].y : LY, Math.PI);
    place(room, D, o.dd === undefined ? fars[1].x : LX + o.dd, o.dd === undefined ? fars[1].y : LY, Math.PI);
    if (o.set) room.debug(A, { cmd: 'set', i: o.set });
    if (!o.shade) noShade();
    run(room, 3); clearAll(room);
  }
  const hit = (v, a, dmg, o) => room.damage(v, a, dmg, Object.assign({ kind: 'melee', w: WI.katana, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
  const tap = (bit, p) => { p = p || A; p.in.bits |= bit; run(room, 2); p.in.bits &= ~bit; };
  function walk1s(p) { const x0 = p.x; p.in.bits = IN.RIGHT; run(room, sec(1)); p.in.bits = 0; return p.x - x0; }
  const csA = (ph, f) => ev(A, 'cs', (e) => e[1] === A.id && e[2] === ph && (!f || f(e)));
  const hitsOn = (v, f) => ev(A, 'hit', (e) => e[1] === v.id && e[3] > 0 && (!f || f(e)));
  // 測試用的厚血靶子（400 血、沒有技能），手上拿手槍
  const tank = (...ps) => ps.forEach((p) => { setChar(p, 't_tank3'); room.debug(p, { cmd: 'weapon', id: 'pistol' }); });
  tank(B, C, D);

  // ================================================================== 設定檔
  group('設定檔');
  await test('使用者指定的數字都在設定檔（shared/characters.js 的 lich、shared/weapons.js 的 scroll）', () => {
    assert(LI.name === '巫妖' && LI.stats.hp === 70 && LI.stats.speed === CH.base.speed, '生命 70、移速正常：' + JSON.stringify(LI.stats));
    assert(LI.weapons.join() === 'scroll' && SC.name === '卷軸' && SC.type === 'gun' && SC.noAmmo && SC.rune && SC.charOnly === 'lich', '武器：卷軸（遠程）');
    assert(SC.cooldown > WEAPONS[WI.pistol].cooldown && SC.damage < WEAPONS[WI.pistol].damage, '射速較慢、傷害偏低：' + JSON.stringify([SC.cooldown, SC.damage]));
    assert(CU && CU.name === '古老巫術' && CU.max === 3, '古老巫術：最多三層');
    assert(SH && SH.name === '陰影' && SH.delay === 0.5 && SH.power === 0.4 && SH.reform === 15, '陰影：延遲半秒、威力四成、15 秒重新凝聚：' + JSON.stringify(SH));
    assert(SETS && SETS.shared && SETS.list.length === 2 && CH.setKey === 'X', '兩套技能組，按 X 換，共用冷卻');
    assert(S1.map((k) => k.name).join() === '燎原烈火,古老的窸窣,安息之臂' && S2.map((k) => k.name).join() === '扭曲之火,響徹雲霄的恐懼,融合之線', '兩套的技能：' + S1.concat(S2).map((k) => k.name));
    assert(S1.concat(S2).map((k) => k.key).join('') === 'QECQEC' && S1.concat(S2).map((k) => k.kind).join() === 'firewave,whisper,gravearms,vortex,dread,tether', '鍵位與種類');
    assert(AUX && AUX.name === '空間巫術' && AUX.key === 'V' && AUX.kind === 'blink' && CH.auxKey === 'V', '附屬技能：V 空間巫術');
    assert(LI.look.head === 'crown' && LI.look.robe && LI.look.float, '外觀：王冠、長袍、漂浮');
    return '生命 ' + LI.stats.hp + '；卷軸 ' + SC.damage + ' 傷害／' + SC.cooldown + ' 秒；' + SETS.list.map((g) => g.name + '（' + g.own.map((k) => k.name).join('、') + '）').join('；') + '；V ' + AUX.name;
  });
  await test('正式角色：不用開關就選得到；清單的順序沒變（巫妖加在最後）', () => {
    assert(!LI.test && !LI.retired && CH.allowed('lich') && CH.visible().some((c) => c.id === 'lich'), '選單要有巫妖');
    assert(CH.list.slice(0, 5).map((c) => c.id).join() === 'default,blade,vampire,wendigo,lich', '清單順序：' + CH.list.slice(0, 5).map((c) => c.id));
    assert(Loadout.normalize({ c: 'lich' }).c === 'lich', '配置可以選巫妖');
    assert(WI.scroll === 37 && CURSE_W === 38 && CWS2.join() === '39,40,41', '武器代號：' + JSON.stringify([WI.scroll, CURSE_W, CWS2]));
    return '選單：' + CH.visible().map((c) => c.name).join('、');
  });
  await test('同一格的兩招共用冷卻（記在同一格）；附屬技能的冷卻自己一格；技能長、範圍大', () => {
    for (let i = 0; i < 3; i++) assert(S2[i].cdUid === S1[i].uid && S1[i].cdUid === S1[i].uid && S1[i].set === 0 && S2[i].set === 1, '第 ' + (i + 1) + ' 格共用冷卻：' + JSON.stringify([S1[i].uid, S1[i].cdUid, S2[i].uid, S2[i].cdUid]));
    assert(AUX.cdUid === AUX.uid && AUX.uid === LI.allSkills.length - 1, '附屬技能的 uid 在最後');
    const va = CH.get('vampire'), we = CH.get('wendigo'), others = CH.activeSkills(va).concat(CH.activeSkills(we)).map((k) => k.cooldown);
    const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length, mine = S1.concat(S2).map((k) => k.cooldown);
    assert(avg(mine) > avg(others), '冷卻偏長：巫妖平均 ' + avg(mine).toFixed(1) + '，其他角色 ' + avg(others).toFixed(1));
    assert(CH.skillsFor(LI, null, 0)[0] === FW && CH.skillsFor(LI, null, 1)[0] === VX && CH.skillAt(LI, 2, null, 1) === TE, 'skillsFor 照第幾套給');
    const sl = W.slotSkills(LI, null, null, 1);
    assert(sl.map((s) => s.name).join() === S2.map((k) => k.name).join() && sl[0].sig !== W.slotSkills(LI, null, null, 0)[0].sig, 'HUD 的技能列跟著換');
    return '冷卻（秒）：' + S1.map((k, i) => k.key + ' ' + k.cooldown + '／' + S2[i].cooldown).join('、') + '，V ' + AUX.cooldown + '；其他角色平均 ' + avg(others).toFixed(1);
  });
  await test('寫錯的設定會報錯：技能組不是兩套、和跟著武器的技能一起用、寫技能代號字串、和固定技能搶同一格、不認得的附屬技能', () => {
    const bad = (o) => { try { CH.define(Object.assign({ id: 't_bad' + Math.random().toString(36).slice(2, 7), name: '壞' }, o)); return false; } catch (e) { return true; } };
    const one = { kind: 'dread' }, two = { list: [{ skills: [one] }, { skills: [{ kind: 'whisper' }] }] };
    assert(bad({ sets: { list: [{ skills: [one] }] } }), '只有一套要擋');
    assert(bad({ weapons: ['pistol'], weaponSkills: { pistol: [null, { kind: 'heal' }] }, sets: two }), 'sets 不能和 weaponSkills 一起用');
    assert(bad({ sets: { list: [{ skills: ['rush'] }, { skills: [one] }] } }), 'sets 不能寫技能代號字串');
    assert(bad({ skills: [{ kind: 'heal' }], sets: two }), '不能和固定技能搶同一格');
    assert(bad({ aux: { kind: 'nope' } }), '不認得的附屬技能');
    assert(!bad({ skills: [null, null, { kind: 'heal' }], sets: two, aux: { kind: 'blink' } }), '寫對的要過');
    return '五種寫錯都擋下來';
  });

  // ================================================================== 卷軸與咒印
  group('武器「卷軸」與被動「古老巫術」');
  await test('卷軸：不耗彈藥，每 ' + SC.cooldown + ' 秒一發、每發 ' + SC.damage + ' 傷害', () => {
    duel(100);
    assert(WEAPONS[A.w].id === 'scroll' && A.maxHp === 70 && A.hp === 70 && A.ammo[A.w] === null && A.snap.me.m === -1, '拿著卷軸、生命 70、沒有彈藥：' + JSON.stringify([WEAPONS[A.w].id, A.maxHp, A.snap.me.m]));
    A.in.bits = IN.FIRE; const t0 = room.time, times = [];
    run(room, sec(2.2), () => { const n = ev(A, 'shot', (e) => e[1] === A.id).length; while (times.length < n) times.push(room.time - t0); });
    A.in.bits = 0; run(room, sec(0.6));
    assert(times.length === 5, '2.2 秒內 5 發：' + times.length);
    near((times[4] - times[0]) / 4, SC.cooldown, 0.02, '兩發的間隔');
    assert(400 - B.hp === 5 * SC.damage, '5 發都打中：' + (400 - B.hp));
    return '5 發、間隔 ' + ((times[4] - times[0]) / 4).toFixed(2) + ' 秒、共 ' + (400 - B.hp) + ' 傷害';
  });
  await test('咒言命中刻下咒印：一發一層，最多 ' + CU.max + ' 層；快照的旗標帶著層數；' + CU.time + ' 秒沒再刻上就消失', () => {
    duel(100);
    const seen = [];
    for (let i = 0; i < CU.max + 1; i++) {
      tap(IN.FIRE); run(room, sec(SC.cooldown));
      const f = rowOf(C, B.id)[6];
      seen.push(((f & FL.CURSE1) ? 1 : 0) + ((f & FL.CURSE2) ? 2 : 0));
      assert(B.mk && B.mk.n === Math.min(CU.max, i + 1) && seen[i] === B.mk.n, '第 ' + (i + 1) + ' 發後：' + JSON.stringify([B.mk, seen[i]]));
    }
    const me = ev(A, 'mk', (e) => e[1] === B.id && e[2] === A.id);
    assert(me.length === CU.max + 1 && me.map((e) => e[3]).join() === '1,2,3,3', '刻印事件：' + JSON.stringify(me));
    run(room, sec(CU.time) - sec(SC.cooldown) - 4);
    assert(B.mk && B.mk.n === CU.max, '還沒到時間');
    run(room, sec(SC.cooldown) + 8);
    assert(!B.mk && !(rowOf(C, B.id)[6] & (FL.CURSE1 | FL.CURSE2)), '時間到咒印消失');
    return '層數 ' + seen.join(' → ') + '，' + CU.time + ' 秒後消失';
  });
  await test('技能命中帶咒印的敵人：引爆咒印（每層 ' + CU.damage + ' 傷害）、照層數縮短那個技能的冷卻（每層 ' + CU.cdCut * 100 + '%）', () => {
    const out = [];
    for (const n of [1, 3]) {
      duel(80); room.debug(B, { cmd: 'mark', n });
      tap(IN.SKILL); run(room, sec(0.38));                 // 火浪掃過之後、第一跳燃燒之前
      const hs = hitsOn(B), boom = ev(A, 'mkx', (e) => e[1] === B.id)[0];
      assert(hs.length === 2 && hs[0][3] === FW.damage && hs[0][7] === CWS[0] && hs[1][3] === CU.damage * n && hs[1][7] === CURSE_W, n + ' 層：技能一下、引爆一下：' + JSON.stringify(hs.map((e) => [e[3], e[7]])));
      assert(boom && boom[2] === A.id && boom[3] === n && boom[4] === 0 && boom[5] === FW.uid, '引爆事件：' + JSON.stringify(boom));
      near(boom[6], FW.cooldown * CU.cdCut * n, 0.06, n + ' 層縮短的秒數');
      near(A.ccd[FW.cdUid] - room.time, FW.cooldown * (1 - CU.cdCut * n) - (sec(0.38) + 2) * DT, 0.1, '剩下的冷卻');
      assert(!B.mk, '引爆後咒印清掉');
      out.push(n + ' 層：+' + hs[1][3] + ' 傷害、冷卻 −' + boom[6] + ' 秒');
    }
    return out.join('；');
  });
  await test('同一次施放最多一共縮短 ' + CU.cdCutMax * 100 + '%；被盾完全擋下的技能不引爆', () => {
    duel(60, { c: 80, dd: 100 });
    for (const p of [B, C, D]) room.debug(p, { cmd: 'mark', n: 3 });
    tap(IN.SKILL); run(room, sec(0.45));
    const cuts = ev(A, 'mkx').map((e) => e[6]), total = cuts.reduce((s, v) => s + v, 0);
    assert(cuts.length === 3, '三個人都引爆：' + JSON.stringify(cuts));
    near(total, FW.cooldown * CU.cdCutMax, 0.1, '一共縮短（三個人 × 三層本來是 ' + CU.cdCut * 9 * 100 + '%）');
    near(A.ccd[FW.cdUid] - room.time, FW.cooldown * (1 - CU.cdCutMax) - (sec(0.45) + 2) * DT, 0.12, '剩下的冷卻');
    // V0.8.1 起溫迪戈的盾只擋子彈和近戰普攻：正面舉盾照樣被火浪燒到、咒印照樣引爆
    const HBW = WEAPONS[WI.halberd];
    setChar(B, 'wendigo'); duel(60); room.debug(B, { cmd: 'mark', n: 3 }); room.debug(A, { cmd: 'cd0' });
    B.in.bits = IN.ALT; run(room, 3); clearAll(room);
    let h0 = B.hp; tap(IN.SKILL); run(room, sec(0.45));
    assert(h0 - B.hp > 0 && ev(A, 'mkx', (e) => e[1] === B.id).length === 1, '溫迪戈舉盾擋不住火浪（V0.8.1）：' + JSON.stringify([h0 - B.hp, B.mk]));
    // 規則本身：被盾完全擋下的技能不引爆（把戟與盾暫時改回什麼都擋來測）
    const g0 = HBW.guards; HBW.guards = null;
    try {
      duel(60); room.debug(B, { cmd: 'mark', n: 3 }); room.debug(A, { cmd: 'cd0' });
      B.in.bits = IN.ALT; run(room, 3); clearAll(room);
      h0 = B.hp; tap(IN.SKILL); run(room, sec(0.45));
      assert(B.hp === h0 && B.mk && B.mk.n === 3 && !ev(A, 'mkx').length, '被盾完全擋下：沒受傷、咒印還在：' + JSON.stringify([h0 - B.hp, B.mk]));
    } finally { HBW.guards = g0; }
    B.in.bits = 0; tank(B);
    return '三個人各三層：一共 −' + total.toFixed(2) + ' 秒（上限 ' + (FW.cooldown * CU.cdCutMax).toFixed(2) + '）；溫迪戈的盾擋不住火浪；完全擋下的不引爆';
  });

  // ================================================================== 陰影
  group('被動「陰影」');
  await test('身後跟著一道陰影（快照帶著位置）；延遲 ' + SH.delay + ' 秒重複普攻，威力 ' + SH.power * 100 + '%', () => {
    duel(100, { shade: true }); run(room, sec(1)); clearAll(room);
    assert(A.sh && A.sh.up && A.sh.hp === SH.hp, '陰影在：' + JSON.stringify(A.sh));
    near(A.sh.x, LX - SH.follow, 1.5, '陰影在身後'); near(A.sh.y, LY, 1.5, '陰影的 y');
    const row = rowOf(B, A.id);
    assert(row.length === 11 && CH.shadeOfBits(LI, row[8]) && Math.abs(row[9] - A.sh.x) < 0.2 && Math.abs(row[10] - A.sh.y) < 0.2, '快照帶著陰影的位置：' + JSON.stringify(row));
    assert(A.snap.me.sh === SH.hp && A.snap.me.sr === 0, '自己看得到陰影的生命：' + JSON.stringify([A.snap.me.sh, A.snap.me.sr]));
    const t0 = room.time; let t1 = 0, t2 = 0;
    A.in.bits = IN.FIRE;
    run(room, sec(1.3), (i) => { if (i === 1) A.in.bits = 0; const s = ev(A, 'shot', (e) => e[1] === A.id); if (!t1 && s.length >= 1) t1 = room.time; if (!t2 && s.length >= 2) t2 = room.time; });
    const shots = ev(A, 'shot', (e) => e[1] === A.id);
    assert(shots.length === 2 && !shots[0][6] && shots[1][6] === 2, '本體一發、陰影一發：' + JSON.stringify(shots.map((e) => e[6] || 0)));
    near(shots[1][3], LX - SH.follow, 2, '陰影那一發從陰影的位置出發');
    near(t2 - t1, SH.delay, 0.05, '延遲');
    const hs = hitsOn(B);
    assert(hs.length === 2 && hs[0][3] === SC.damage && hs[1][3] === Math.round(SC.damage * SH.power), '傷害：' + JSON.stringify(hs.map((e) => e[3])));
    assert(B.mk && B.mk.n === 2, '陰影的咒言也刻咒印：' + JSON.stringify(B.mk));
    return '本體 ' + hs[0][3] + '、' + (t2 - t1).toFixed(2) + ' 秒後陰影 ' + hs[1][3] + '；t0 ' + t0.toFixed(1);
  });
  await test('陰影延遲重複技能：燎原烈火再放一次，傷害四成', () => {
    duel(80, { shade: true }); run(room, sec(0.6)); clearAll(room);
    tap(IN.SKILL); run(room, sec(0.3));
    assert(room.zones.length === 1 && !room.zones[0].ctx.shade, '先是本體的火浪');
    run(room, sec(0.8));
    assert(room.zones.length === 2 && room.zones[1].ctx.shade && Math.abs(room.zones[1].x - (LX - SH.follow)) < 2, '半秒後陰影的火浪，從陰影的位置出發：' + JSON.stringify(room.zones.map((z) => [z.x, z.ctx.shade])));
    const sc = ev(A, 'sc', (e) => e[1] === A.id)[0], fins = hitsOn(B, (e) => e[13] === 1 && e[7] === CWS[0]);
    assert(sc && sc[2] === FW.uid, '陰影施放事件：' + JSON.stringify(sc));
    assert(fins.length === 2 && fins[0][3] === FW.damage && fins[1][3] === Math.round(FW.damage * SH.power), '火浪掃過的傷害：' + JSON.stringify(fins.map((e) => e[3])));
    assert(A.zn.length === 2 && A.zn[0][7] === 0 && A.zn[1][7] === 1, '快照的清單標出是陰影放的：' + JSON.stringify(A.zn));
    return '本體 ' + fins[0][3] + '、陰影 ' + fins[1][3];
  });
  await test('陰影可以被打散：子彈打在陰影上（本體沒事），挨 ' + SH.hp + ' 傷害就散掉；' + SH.reform + ' 秒後重新凝聚', () => {
    duel(100, { shade: true });
    place(room, B, LX - 60, LY, 0); run(room, sec(0.8)); clearAll(room);        // 乙在巫妖背後：子彈先碰到陰影
    const P = WEAPONS[WI.pistol];
    assert(WEAPONS[B.w].id === 'pistol', '乙拿手槍');
    tap(IN.FIRE, B); run(room, sec(0.5));
    assert(A.sh.up && A.sh.hp === SH.hp - P.damage && A.hp === A.maxHp, '第一發打在陰影上：' + JSON.stringify([A.sh.hp, A.hp]));
    assert(ev(A, 'sd', (e) => e[1] === A.id && e[2] === 2 && e[5] === B.id).length === 1 && ev(A, 'be', (e) => e[4] === 4).length === 1, '陰影挨打的事件');
    const need = Math.ceil(SH.hp / P.damage) - 1;
    let tGone = 0;
    for (let i = 0; i < need; i++) { tap(IN.FIRE, B); run(room, sec(0.5), () => { if (!tGone && !A.sh.up) tGone = room.time; }); }
    const gone = ev(A, 'sd', (e) => e[1] === A.id && e[2] === 0)[0];
    assert(!A.sh.up && gone && gone[5] === B.id && A.hp === A.maxHp, '陰影被打散：' + JSON.stringify([A.sh.up, gone, A.hp]));
    assert(rowOf(B, A.id).length < 10 && !CH.shadeOfBits(LI, rowOf(B, A.id)[8]), '快照不再帶陰影');
    near(A.snap.me.sr, SH.reform - sec(0.5) * DT, 0.3, '自己看得到還要幾秒');
    // 打散期間：普攻不會被重複；下一發子彈直接打到本體
    clearAll(room); A.in.aim = Math.PI; tap(IN.FIRE); run(room, sec(1));
    assert(ev(A, 'shot', (e) => e[1] === A.id).length === 1, '陰影不在：普攻只有一發');
    tap(IN.FIRE, B); run(room, sec(0.5));
    assert(A.hp === A.maxHp - P.damage, '陰影不在：子彈打到本體');
    let n = 0; while (!A.sh.up && n < sec(SH.reform) + 30) { run(room, 1); n++; }
    assert(A.sh.up && A.sh.hp === SH.hp && ev(A, 'sd', (e) => e[1] === A.id && e[2] === 1).length === 1, '重新凝聚');
    near(room.time - tGone, SH.reform, 0.1, '重新凝聚的時間（從被打散算起）');
    place(room, B, LX + 100, LY, Math.PI);
    return need + 1 + ' 發手槍打散，' + SH.reform + ' 秒後重新凝聚';
  });
  await test('近戰和範圍攻擊也打得到陰影；自己的攻擊不會打到自己的陰影', () => {
    setChar(B, 'vampire'); duel(100, { shade: true });
    const CL = WEAPONS[WI.claws];
    place(room, B, LX - SH.follow - 14, LY, 0); run(room, sec(0.8)); clearAll(room);
    const need = Math.ceil(SH.hp / CL.damage);
    for (let i = 0; i < need; i++) { tap(IN.FIRE, B); run(room, sec(CL.cooldown) + 2); }
    assert(!A.sh.up && A.hp === A.maxHp, '利爪 ' + need + ' 下打散陰影、本體沒事：' + JSON.stringify([A.sh, A.hp]));
    tank(B);
    // 範圍技能（手榴彈的爆炸）
    duel(100, { shade: true }); run(room, sec(0.6));
    room.explode({ id: 9, tid: 'frag', code: 1, o: B.id, osid: B.sid, x: A.sh.x, y: A.sh.y + 2 }, W.THROWABLES.frag, room.time);
    assert(!A.sh.up, '爆炸打散陰影');
    // 自己的火浪燒不到自己的陰影
    duel(100, { shade: true }); run(room, sec(0.6)); A.in.aim = Math.PI; run(room, 2);
    tap(IN.SKILL); run(room, sec(1.5));
    assert(A.sh.up && A.sh.hp === SH.hp, '自己的火浪不傷自己的陰影：' + JSON.stringify(A.sh));
    A.in.aim = 0;
    return '利爪、爆炸都打得散；自己的技能不會';
  });

  // ================================================================== 技能組
  group('兩套技能組（X）');
  await test('按 X 換另一套：Q／E／C 跟著換，快照帶著現在是哪一套；換太快的那一下不算', () => {
    duel(100);
    assert(A.gi === 0 && A.cs.map((k) => k.name).join() === S1.map((k) => k.name).join(), '一開始是第一套');
    tap(IN.SWAP);
    assert(A.gi === 1 && A.cs.map((k) => k.name).join() === S2.map((k) => k.name).join(), '換到第二套：' + A.cs.map((k) => k.name));
    assert(ev(A, 'st', (e) => e[1] === A.id && e[2] === 1).length === 1 && CH.setOfBits(LI, rowOf(B, A.id)[8]) === 1, '事件與快照');
    run(room, sec(SETS.swap) + 2); tap(IN.SWAP);
    assert(A.gi === 0 && CH.setOfBits(LI, rowOf(B, A.id)[8]) === 0, '再按一次換回第一套');
    run(room, sec(SETS.swap) + 2); clearAll(room);
    A.in.bits = IN.SWAP; run(room, 1); A.in.bits = 0; run(room, 1); A.in.bits = IN.SWAP; run(room, 1); A.in.bits = 0; run(room, sec(0.5));
    assert(A.gi === 1 && ev(A, 'st').length === 1, SETS.swap + ' 秒內連按兩下只換一次：' + A.gi);
    return S1.map((k) => k.name).join('／') + ' ⇄ ' + S2.map((k) => k.name).join('／');
  });
  await test('同一個鍵位的兩招共用冷卻：放了第一套的 Q，第二套的 Q 一起冷卻；附屬技能不受影響', () => {
    duel(200);
    tap(IN.SKILL); run(room, 2);
    near(A.snap.me.cds[0], FW.cooldown - 4 * DT, 0.1, '第一套 Q 的冷卻');
    assert(A.snap.me.cds[1] === 0 && A.snap.me.cds[2] === 0 && A.snap.me.vc === 0, '其他格沒有進冷卻：' + JSON.stringify([A.snap.me.cds, A.snap.me.vc]));
    tap(IN.SWAP); run(room, 2);
    near(A.snap.me.cds[0], FW.cooldown - 8 * DT, 0.1, '換到第二套：Q 一樣在冷卻');
    clearAll(room); tap(IN.SKILL); run(room, 3);
    assert(!csA(1).length && room.zones.length === 1, '冷卻中按第二套的 Q 沒有反應');
    // 反過來：放第二套的 Q（冷卻比較長），第一套的 Q 照那一招的秒數冷卻
    room.debug(A, { cmd: 'cd0' }); A.in.d = 100; tap(IN.SKILL); run(room, 2);
    assert(csA(1, (e) => e[5] === VX.uid).length === 1, '放出第二套的 Q');
    tap(IN.SWAP); run(room, 2);
    near(A.snap.me.cds[0], VX.cooldown - 8 * DT, 0.1, '換回第一套：Q 照第二套那一招的秒數冷卻');
    return 'Q：' + FW.name + ' ' + FW.cooldown + ' 秒／' + VX.name + ' ' + VX.cooldown + ' 秒，共用一格';
  });
  await test('沒有兩套技能、沒有附屬技能的角色：按 X、按 V 都沒有反應', () => {
    setChar(B, 'vampire'); duel(100); clearAll(room);
    tap(IN.SWAP, B); tap(IN.CSKILL, B); run(room, sec(0.3));
    assert(B.gi === 0 && !ev(B, 'st').length && !ev(B, 'bk').length && Math.abs(B.x - (LX + 100)) < 1, '吸血鬼按 X、V：' + JSON.stringify([B.gi, B.x]));
    tank(B);
    return '吸血鬼按了沒事';
  });

  // ================================================================== 第一套
  group('第一套：燎原烈火、古老的窸窣、安息之臂');
  await test('Q 燎原烈火：扇形向前蔓延（近的先燒到）、掃到的每人 ' + FW.damage + '；背後和扇形外的人燒不到', () => {
    duel(120, { c: -40 });
    place(room, D, LX + Math.cos(70 * Math.PI / 180) * 16, LY + Math.sin(70 * Math.PI / 180) * 16, Math.PI); run(room, 2); clearAll(room);
    assert(FW.arc / 2 < 70, '測的角度要在扇形外');
    tap(IN.SKILL);
    run(room, sec(0.2) - 2);
    assert(B.hp === 400, '0.2 秒時火浪還沒燒到 120 px 外：' + B.hp);
    run(room, sec(0.28));
    assert(400 - B.hp === FW.damage, '0.5 秒內燒到：' + (400 - B.hp));
    assert(C.hp === 400 && D.hp === 400, '背後的人、扇形外的人沒事：' + JSON.stringify([C.hp, D.hp]));
    const z = room.zones[0], cast = csA(1)[0];
    assert(z && z.kind === 1 && z.r === FW.range && z.arc === FW.arc && cast && cast[5] === FW.uid, '場上的火浪：' + JSON.stringify(z && [z.kind, z.r, z.arc]));
    assert(A.zn.length === 1 && A.zn[0][0] === 1 && A.zn[0][3] === FW.range && A.zn[0][9] === FW.arc && A.zn[0][10] === FW.speed, '快照的清單：' + JSON.stringify(A.zn));
    return (FW.range / FW.speed).toFixed(2) + ' 秒燒到底；120 px 外的人 0.2 ~ 0.5 秒之間被燒到';
  });
  await test('燒過的地面繼續燃燒 ' + FW.burnTime + ' 秒：站在上面每秒 ' + FW.burnDps + '；時間到就熄', () => {
    duel(80);
    tap(IN.SKILL);
    const total = FW.range / FW.speed + FW.burnTime;
    run(room, sec(total) + 6);
    const ticks = Math.floor(total / FW.burnTick + 1e-6), want = FW.damage + ticks * FW.burnDps * FW.burnTick;
    near(400 - B.hp, want, FW.burnDps * FW.burnTick + 0.1, '一共的傷害（火浪 ' + FW.damage + ' + ' + ticks + ' 跳）');
    assert(!room.zones.length && A.zn.length === 0, '時間到火熄了：' + room.zones.length);
    const h = B.hp; run(room, sec(1));
    assert(B.hp === h, '熄了之後不再扣血');
    const dots = hitsOn(B, (e) => e[13] === 0);
    assert(dots.every((e) => e[3] === FW.burnDps * FW.burnTick && e[7] === CWS[0]), '每一跳 ' + FW.burnDps * FW.burnTick + '：' + JSON.stringify(dots.map((e) => e[3])));
    return '火浪 ' + FW.damage + ' + 燃燒 ' + dots.length + ' 跳 × ' + FW.burnDps * FW.burnTick + ' = ' + (400 - B.hp);
  });
  await test('燎原烈火牆擋得住；古老的窸窣穿牆', () => {
    const tw = Fd.thinWall(60), wx0 = tw.r.x - 30, wx1 = tw.r.x + tw.r.w + 30;
    revive(); room.zones.length = 0;
    place(room, A, wx0, tw.cy, 0); place(room, B, wx1, tw.cy, Math.PI); place(room, C, fars[0].x, fars[0].y, 0); place(room, D, fars[1].x, fars[1].y, 0);
    noShade(); run(room, 3); clearAll(room);
    assert(!room.map.lineOfSight(A.x, A.y, B.x, B.y) && Math.hypot(B.x - A.x, B.y - A.y) < Math.min(FW.range, WH.radius), '兩人隔著牆、都在範圍內');
    tap(IN.SKILL); run(room, sec(1.5));
    assert(B.hp === 400, '火浪被牆擋住：' + B.hp);
    tap(IN.SKILL2); run(room, sec(WH.spread) + 4);
    assert(400 - B.hp === WH.damage && B.dim, '黑影穿牆：' + JSON.stringify([400 - B.hp, !!B.dim]));
    return '隔著牆：火浪 0、窸窣 ' + WH.damage;
  });
  await test('E 古老的窸窣：向四周擴散到 ' + WH.radius + ' px；碰到的人 ' + WH.damage + ' 傷害、移速 −' + WH.slow * 100 + '%、視野變暗（只看得到身邊 ' + WH.sight + ' px），' + WH.duration + ' 秒', () => {
    duel(60, { c: 60 + WH.sight + 60 }); run(room, 2);
    const v0 = walk1s(B); place(room, B, LX + 60, LY, Math.PI); run(room, 2); clearAll(room);
    assert(rowOf(B, C.id) && rowOf(B, A.id), '平常乙看得到甲和丙');
    assert(Math.hypot(C.x - A.x, C.y - A.y) > WH.radius + PR, '丙在擴散範圍外');
    tap(IN.SKILL2); run(room, sec(WH.spread) + 3);
    assert(400 - B.hp === WH.damage && C.hp === 400, '乙被掃到、丙沒有：' + JSON.stringify([400 - B.hp, 400 - C.hp]));
    assert(B.dim && (rowOf(C, B.id)[6] & FL.WHISPER) && !C.dim, '乙被罩住（旗標）');
    assert(B.snap.me.dm && B.snap.me.dm[1] === WH.sight && Math.abs(B.snap.me.cm - (1 - WH.slow)) < 0.011, '乙自己收到的：' + JSON.stringify([B.snap.me.dm, B.snap.me.cm]));
    assert(rowOf(B, A.id) && !rowOf(B, C.id), '乙看得到身邊的甲、看不到 ' + (WH.sight + 60) + ' px 外的丙');
    assert(ev(B, 'dm', (e) => e[1] === B.id).length === 1 && !ev(A, 'dm').length, '變暗的通知只給本人');
    const v1 = walk1s(B);
    near(v1 / v0, 1 - WH.slow, 0.03, '移動速度的比例');
    run(room, sec(WH.duration - 1 - WH.spread) + 12);
    assert(!B.dim && rowOf(B, C.id) && !(rowOf(C, B.id)[6] & FL.WHISPER) && B.snap.me.dm === undefined, WH.duration + ' 秒後恢復');
    return '1 秒走 ' + v0.toFixed(0) + ' → ' + v1.toFixed(0) + ' px；' + WH.duration + ' 秒後恢復';
  });
  await test('C 安息之臂：指定地點召喚法陣，' + GA.hands + ' 隻手一隻一隻捶下來（每下 ' + GA.damage + '、暈眩 ' + GA.stun + ' 秒）；小法陣亮起 ' + GA.warn + ' 秒後才捶', () => {
    const seek0 = GA.seek;
    try {
      GA.seek = 1;                                         // 每隻手都對準範圍內的人（只有乙在裡面）
      duel(120); A.in.d = 120;
      const t0 = room.time + 2 * DT; let first = 0, stunned = false;
      tap(IN.SKILL3);
      const z = room.zones[0];
      assert(z && z.kind === 3 && Math.abs(z.x - (LX + 120)) < 1 && Math.abs(z.y - LY) < 1 && z.r === GA.radius, '法陣在準星的位置：' + JSON.stringify(z && [z.kind, z.x, z.y, z.r]));
      const total = GA.delay + GA.hands * GA.interval + GA.warn;
      run(room, sec(total) + 8, () => { if (!first && B.hp < 400) first = room.time - t0; if (room.time < B.stunUntil) stunned = true; });
      const zh = ev(A, 'zh'), hs = hitsOn(B);
      assert(zh.length === GA.hands && zh.every((e) => e[3] === GA.handRadius && e[4] === GA.warn && e[5] === A.id && !e[6]), '手的事件 ' + zh.length + ' 個');
      assert(zh.every((e) => Math.hypot(e[1] - z.x, e[2] - z.y) <= GA.radius + PR + 5), '每隻手都在法陣範圍內');
      near(first, GA.delay + GA.warn, 0.08, '第一下的時間（施放後 ' + GA.delay + ' 秒亮起、再 ' + GA.warn + ' 秒捶下來）');
      assert(hs.length === GA.hands && hs.every((e) => e[3] === GA.damage && e[7] === CWS[2]) && stunned, '每一下都打中：' + JSON.stringify(hs.map((e) => e[3])));
      run(room, sec(0.6));
      assert(!room.zones.length, '打完法陣消失');
      // 範圍外的人不會被打
      GA.seek = 0; duel(120, { c: 120 + GA.radius + GA.handRadius + 20 }); A.in.d = 120; room.debug(A, { cmd: 'cd0' });
      tap(IN.SKILL3); run(room, sec(total) + 8);
      assert(C.hp === 400, '法陣外的人沒事：' + C.hp);
      assert(ev(A, 'zh').every((e) => Math.hypot(e[1] - (LX + 120), e[2] - LY) <= GA.radius), '隨機落點都在法陣裡');
      return GA.hands + ' 隻手、第一下在 ' + first.toFixed(2) + ' 秒、站著不動吃 ' + hs.length * GA.damage;
    } finally { GA.seek = seek0; }
  });

  // ================================================================== 第二套
  group('第二套：扭曲之火、響徹雲霄的恐懼、融合之線');
  await test('Q 扭曲之火：把周圍的敵人往中心吸、每秒灼燒 ' + VX.dps + '，持續 ' + VX.duration + ' 秒；不會被擊退的角色吸不動', () => {
    setChar(C, 'wendigo');
    duel(60, { set: 1, c: 100 + 45 }); A.in.d = 100;
    const cx = LX + 100, b0 = Math.abs(B.x - cx), c0 = Math.abs(C.x - cx), ch0 = C.hp;
    tap(IN.SKILL);
    const z = room.zones[0];
    assert(z && z.kind === 2 && Math.abs(z.x - cx) < 1 && z.r === VX.radius, '漩渦在準星的位置');
    run(room, sec(VX.delay) - 3);
    assert(Math.abs(B.x - cx) === b0 && B.hp === 400, '還沒開始吸：' + JSON.stringify([B.x, B.hp]));
    run(room, sec(1) + 3);
    near(b0 - Math.abs(B.x - cx), Math.min(b0 - 2, VX.pull * 1), 6, '1 秒被吸了多遠');
    run(room, sec(VX.duration) + 6);
    assert(Math.abs(B.x - cx) <= 3, '吸到中心：離中心 ' + Math.abs(B.x - cx).toFixed(1));
    const ticks = Math.round(VX.duration / VX.tick);
    near(400 - B.hp, ticks * VX.dps * VX.tick, VX.dps * VX.tick + 0.1, '灼燒的傷害');
    assert(Math.abs(Math.abs(C.x - cx) - c0) < 0.5 && C.hp < ch0, '溫迪戈吸不動，但照樣被燒：' + JSON.stringify([C.x - cx, ch0 - C.hp]));
    assert(!room.zones.length, '時間到漩渦消失');
    tank(C);
    return '離中心 ' + b0 + ' → ' + Math.abs(B.x - cx).toFixed(0) + ' px；灼燒 ' + (400 - B.hp);
  });
  await test('E 響徹雲霄的恐懼：範圍內的人 ' + DR.damage + ' 傷害並陷入混亂 ' + DR.duration + ' 秒——受到的傷害 ×' + DR.taken + '、無法施放技能', () => {
    setChar(B, 'vampire'); setChar(C, 'wendigo');
    duel(80, { set: 1, c: DR.radius + 60 });
    // 溫迪戈在範圍外開始蓄力毀滅之戟、吸血鬼在範圍內
    place(room, C, LX - 60, LY, Math.PI); tap(IN.SKILL, C); run(room, 2);
    assert(C.hw, '溫迪戈正在蓄力');
    clearAll(room);
    const h0 = B.hp, c0 = C.hp; tap(IN.SKILL2);
    assert(h0 - B.hp === DR.damage && c0 - C.hp === DR.damage && B.fear && C.fear, '兩人都被打中、陷入混亂：' + JSON.stringify([h0 - B.hp, c0 - C.hp]));
    assert((rowOf(D, B.id) || rowOf(A, B.id))[6] & FL.FEAR, '快照的旗標');
    const dr = ev(A, 'dr')[0];
    assert(dr && dr[3] === DR.radius && dr[4] === A.id && !dr[5] && dr[6] === 2, '事件：' + JSON.stringify(dr));
    assert(!C.hw && ev(C, 'cs', (e) => e[1] === C.id && e[2] === 4).length === 1, '蓄力中的技能被打斷');
    assert(ev(B, 'fr', (e) => e[1] === B.id).length === 1 && B.snap.me.fe > 0, '混亂的通知給本人');
    // 受到的傷害增加（固定傷害不變）
    let h = B.hp; hit(B, C, 20); const d1 = h - B.hp; h = B.hp; hit(B, C, 20, { pure: true }); const d2 = h - B.hp;
    assert(d1 === Math.round(20 * DR.taken) && d2 === 20, '混亂中挨 20：' + JSON.stringify([d1, d2]));
    // 不能施放技能
    clearAll(room); room.debug(B, { cmd: 'cd0' });
    tap(IN.SKILL, B); tap(IN.SKILL2, B); run(room, sec(0.3));
    assert(!B.emp && !ev(B, 'cs', (e) => e[1] === B.id && e[2] === 1).length, '混亂中按 Q、E 放不出技能');
    tap(IN.FIRE, B); run(room, 3);
    assert(ev(B, 'sw', (e) => e[1] === B.id).length === 1, '普通攻擊照樣可以');
    run(room, sec(DR.duration));
    assert(!B.fear && !(rowOf(A, B.id)[6] & FL.FEAR), DR.duration + ' 秒後恢復');
    h = B.hp; hit(B, C, 20);
    assert(h - B.hp === 20, '恢復後挨 20 就是 20：' + (h - B.hp));
    tap(IN.SKILL, B); run(room, 3);
    assert(B.emp, '恢復後技能放得出來');
    tank(B, C);
    return '挨 20 → ' + d1 + '（固定傷害 ' + d2 + '）；' + DR.duration + ' 秒內放不出技能';
  });
  await test('C 融合之線：把範圍內的人串在一起，其中一人受到的傷害 ' + TE.share * 100 + '% 傳給其他人（固定傷害、不會再往下傳），持續 ' + TE.duration + ' 秒', () => {
    duel(80, { set: 1, c: 110 }); A.in.d = 95;
    tap(IN.SKILL3);
    assert(400 - B.hp === TE.damage && 400 - C.hp === TE.damage, '串上的那一下：' + JSON.stringify([400 - B.hp, 400 - C.hp]));
    assert(B.link && B.link === C.link && !D.link && room.links.length === 1 && room.links[0].ids.length === 2, '乙、丙串在一起、丁在範圍外');
    assert((rowOf(A, B.id)[6] & FL.LINK) && (rowOf(A, C.id)[6] & FL.LINK), '快照的旗標');
    assert(A.lk.length === 1 && A.lk[0][1] === A.id && A.lk[0][2] === TE.share * 100 && A.lk[0].slice(3).sort().join() === [B.id, C.id].sort().join(), '快照的清單：' + JSON.stringify(A.lk));
    const lk = ev(A, 'lk')[0];
    assert(lk && lk[4] === A.id && lk[5] === 2 && !lk[6], '事件：' + JSON.stringify(lk));
    clearAll(room);
    let b = B.hp, c = C.hp;
    hit(B, D, 40);
    assert(b - B.hp === 40 && c - C.hp === 40 * TE.share, '乙挨 40、丙跟著挨 ' + 40 * TE.share + '：' + JSON.stringify([b - B.hp, c - C.hp]));
    b = B.hp; c = C.hp; room.debug(C, { cmd: 'armor', v: 50 });
    hit(C, D, 30, { pure: true });
    assert(c - C.hp === 30 && b - B.hp === 30 * TE.share, '反過來也一樣：' + JSON.stringify([c - C.hp, b - B.hp]));
    room.debug(C, { cmd: 'armor', v: 0 });
    // 傳過去的傷害算巫妖的；被串著的人死了就從線上脫開
    room.debug(C, { cmd: 'hp', hp: 5 }); run(room, 1); clearAll(room);
    const k0 = A.kills; hit(B, D, 40); run(room, 1);
    const die = ev(A, 'die', (e) => e[1] === C.id)[0];
    assert(!C.alive && die && die[2] === A.id && die[3] === CWS2[2] && A.kills === k0 + 1, '傳過去的傷害打死人算巫妖的擊殺：' + JSON.stringify(die));
    assert(room.links[0].ids.join() === String(B.id) && !C.link, '死掉的人從線上脫開');
    run(room, sec(TE.duration));
    assert(!B.link && !room.links.length && !(rowOf(A, B.id)[6] & FL.LINK) && A.lk.length === 0, TE.duration + ' 秒後靈線消失');
    b = B.hp; hit(B, D, 40);
    assert(b - B.hp === 40, '之後不再傳');
    return '40 → 另一人 ' + 40 * TE.share + '；擊殺算巫妖的（代號 ' + CWS2[2] + '）';
  });
  await test('融合之線：陰影的那一次把傳遞比例提高到 ' + Math.round((TE.share + TE.share * SH.power) * 100) + '%；只串到一個人不會傳', () => {
    duel(80, { set: 1, c: 110, shade: true }); run(room, sec(0.6)); A.in.d = 95;
    tap(IN.SKILL3); run(room, sec(SH.delay) + 4);
    near(room.links[0].share, TE.share * (1 + SH.power), 1e-6, '陰影加強後的比例');
    assert(room.links.length === 1 && room.links[0].ids.length === 2, '還是同一組');
    let c = C.hp; hit(B, D, 40);
    assert(c - C.hp === Math.floor(40 * TE.share * (1 + SH.power)), '乙挨 40、丙挨 ' + 40 * TE.share * (1 + SH.power) + '：' + (c - C.hp));
    duel(80, { set: 1 }); A.in.d = 80; room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3);
    assert(room.links.length === 1 && room.links[0].ids.length === 1 && B.link, '只串到乙');
    const b = B.hp; hit(B, D, 40);
    assert(b - B.hp === 40, '只有一個人：不會傳給誰');
    return '50% → ' + Math.round(TE.share * (1 + SH.power) * 100) + '%';
  });

  // ================================================================== 空間巫術
  group('附屬技能「空間巫術」（V）');
  await test('瞬移到準星的位置（最遠 ' + AUX.range + ' px）、無視牆；冷卻 ' + AUX.cooldown + ' 秒；陰影半秒後跟過來', () => {
    duel(300, { shade: true }); run(room, sec(0.6)); clearAll(room);
    A.in.d = 150; tap(IN.CSKILL);
    near(A.x, LX + 150, 1.5, '瞬移 150 px'); near(A.y, LY, 1, 'y 不變');
    const bk = ev(A, 'bk', (e) => e[1] === A.id)[0];
    assert(bk && Math.abs(bk[2] - LX) < 1 && Math.abs(bk[4] - (LX + 150)) < 1.5, '事件帶著出發點和落點：' + JSON.stringify(bk));
    near(A.ccd[AUX.uid] - room.time, AUX.cooldown - 2 * DT, 0.1, '冷卻'); near(A.snap.me.vc, AUX.cooldown - 2 * DT, 0.1, 'HUD 的冷卻');
    assert(Math.abs(A.sh.x - (LX - SH.follow)) < 3, '陰影還留在原地：' + A.sh.x);
    run(room, sec(SH.delay) + 3);
    near(A.sh.x, LX + 150 - SH.follow, 3, '陰影跟過來'); assert(ev(A, 'sd', (e) => e[1] === A.id && e[2] === 3).length === 1, '陰影瞬移的事件');
    clearAll(room); tap(IN.CSKILL); run(room, 3);
    assert(!ev(A, 'bk').length, '冷卻中按 V 沒有反應');
    // 最遠
    duel(300); room.debug(A, { cmd: 'cd0' }); A.in.d = 1000; tap(IN.CSKILL);
    near(A.x, LX + AUX.range, 2, '準星再遠也只到最遠');
    // 穿牆
    const tw = Fd.thinWall(60);
    place(room, A, tw.r.x - 20, tw.cy, 0); noShade(); room.debug(A, { cmd: 'cd0' }); A.in.d = 20 + tw.r.w + 20; run(room, 2);
    tap(IN.CSKILL);
    assert(A.x > tw.r.x + tw.r.w && !room.map.circleBlocked(A.x, A.y, PR), '瞬移到牆的另一邊：' + JSON.stringify([A.x, tw.r.x + tw.r.w]));
    // 準星指在牆裡：退到站得下人的地方
    place(room, A, tw.r.x - 30, tw.cy, 0); noShade(); room.debug(A, { cmd: 'cd0' }); A.in.d = 30 + tw.r.w / 2; run(room, 2);
    tap(IN.CSKILL);
    assert(!room.map.circleBlocked(A.x, A.y, PR) && A.x < tw.r.x, '指在牆裡：落在牆前面：' + A.x);
    return '150 px、最遠 ' + AUX.range + ' px、穿牆、指在牆裡會退回來';
  });
  await test('混亂中不能換位、也放不出技能；暈眩中也不行', () => {
    duel(100); clearAll(room);
    A.fear = { until: room.time + 1, taken: 1.3 };
    A.in.d = 100; tap(IN.CSKILL); tap(IN.SKILL); run(room, 3);
    assert(Math.abs(A.x - LX) < 1 && !room.zones.length, '混亂中：' + JSON.stringify([A.x, room.zones.length]));
    A.fear = null; A.stunUntil = room.time + 0.5; tap(IN.CSKILL); run(room, 2);
    assert(Math.abs(A.x - LX) < 1, '暈眩中不能瞬移');
    return '混亂、暈眩都擋下來';
  });

  // ================================================================== 死亡、模式、擊殺
  group('死亡與模式');
  await test('死亡：陰影消失、身上的狀態清掉；已經放出去的火繼續燒、擊殺照算；重生後陰影回來', () => {
    setChar(B, 'default'); duel(80, { shade: true }); run(room, sec(0.6));
    room.debug(A, { cmd: 'mark', n: 2 }); A.dim = { until: room.time + 9, slow: 0.3, sight: 80 };
    tap(IN.SKILL); run(room, sec(0.35));
    assert(B.alive && B.hp < 100, '乙被火浪掃到：' + B.hp);
    hit(A, C, 9999); run(room, 1);
    assert(!A.alive && !A.sh.up && !A.mk && !A.dim && rowOf(B, A.id).length < 10, '死亡：陰影消失、狀態清掉');
    assert(room.zones.length >= 1, '火還在');
    const k0 = A.kills; clearAll(room);
    let n = 0; while (B.alive && n < sec(FW.burnTime + 1)) { if (B.hp > 12) room.debug(B, { cmd: 'hp', hp: 12 }); run(room, 1); n++; }
    const die = ev(A, 'die', (e) => e[1] === B.id)[0];
    assert(!B.alive && die && die[2] === A.id && die[3] === CWS[0] && A.kills === k0 + 1, '燒死的算巫妖的擊殺：' + JSON.stringify(die));
    assert(room.statKey(CWS[0]) === 'charskill' && room.statKey(CWS2[1]) === 'charskill' && room.statKey(CURSE_W) === 'curse', '戰績的代號');
    revive(); run(room, 2);
    assert(A.alive && A.hp === 70 && A.sh && A.sh.up && A.sh.hp === SH.hp && CH.shadeOfBits(LI, rowOf(B, A.id)[8]), '重生後陰影回來');
    tank(B);
    return '陰影跟著本體死、跟著本體重生；地上的火照樣算擊殺';
  });
  await test('正式房間：用配置選巫妖進場；近戰競技不帶卷軸（改拿拳頭），技能照樣能用', () => {
    const r = mkRoom({ legacy: false });
    const X = join(r, '甲', { loadout: Loadout.normalize({ c: 'lich' }) }), Y = join(r, '乙', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    run(r, 3);
    assert(X.chr.id === 'lich' && X.maxHp === 70 && X.slots.join() === String(WI.scroll) && X.sh && X.sh.up && r.info(X).ch === 'lich', '進場：' + JSON.stringify([X.chr.id, X.maxHp, X.slots]));
    assert(X.snap.me.vc === 0 && X.snap.me.cds.join() === '0,0,0' && X.snap.me.sh === SH.hp && Y.snap.me.vc === undefined && Y.snap.me.sh === undefined, '快照：' + JSON.stringify([X.snap.me.vc, X.snap.me.cds, Y.snap.me.vc]));
    const m = mkRoom({ legacy: false, mode: 'melee' });
    const Z = join(m, '甲', { loadout: Loadout.normalize({ c: 'lich' }) }), Q = join(m, '乙', { loadout: Loadout.normalize({ c: 'vampire' }) });
    run(m, 3);
    assert(Z.slots.join() === String(W.weaponConfig.fists) && WEAPONS[Z.w].fists && Z.cs[0] === FW, '近戰競技：拳頭、技能還在：' + JSON.stringify(Z.slots));
    m.debug(Z, { cmd: 'reset' }); m.debug(Q, { cmd: 'reset' });
    const ln = H.finder(m.map).lane(200);
    m.debug(Z, { cmd: 'tp', x: ln.x + 30, y: ln.y, aim: 0 }); m.debug(Q, { cmd: 'tp', x: ln.x + 90, y: ln.y, aim: Math.PI }); Z.in.aim = 0; Q.in.aim = Math.PI;
    run(m, sec(0.6)); Z.evs.length = 0;
    const h0 = Q.hp + Q.armor; Z.in.bits = IN.SKILL; run(m, 2); Z.in.bits = 0; run(m, sec(0.4));
    assert(h0 - Q.hp - Q.armor >= FW.damage, '近戰競技裡燎原烈火照樣打得到：' + (h0 - Q.hp - Q.armor));
    return '一般模式拿卷軸；近戰競技拿拳頭、技能照用';
  });

  // ================================================================== 電腦對手
  group('電腦對手');
  await test('電腦巫妖：會用卷軸、兩套技能都會放、會換技能組；血少被貼身時會用空間巫術', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) }), t2 = join(r, '靶二', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'lich' }) });
    bp.socket = null; bp.bot = true;
    let seed = 23; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const ln = H.finder(r.map).lane(330);
    const step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); brain.tick(); r.onInput(t, [++t.in.seq, 0, Math.PI, 0]); r.onInput(t2, [++t2.in.seq, 0, Math.PI, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id || e[0] === 'dr' || e[0] === 'lk' || e[0] === 'zh') evs.push(e); r.broadcast(); } };
    const pin = (p, x, y) => { p.x = x; p.y = y; p.kvx = 0; p.kvy = 0; p.hp = p.maxHp; p.invulnUntil = 0; p.stunUntil = 0; };
    for (const p of [bp, t, t2]) r.debug(p, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 50, y: ln.y });
    // 1. 兩個靶先站在 130 px 外、再靠近到 90 px：普攻、兩套技能、換技能組都要出現
    const hold = (d) => () => { pin(t, bp.x + d, ln.y - 8); pin(t2, bp.x + d + 15, ln.y + 8); bp.hp = bp.maxHp; if (Math.abs(bp.x - (ln.x + 50)) > 40 || Math.abs(bp.y - ln.y) > 10) { bp.x = ln.x + 50; bp.y = ln.y; } };
    step(sec(16), hold(120)); step(sec(20), hold(88));
    const cast = new Set(evs.filter((e) => e[0] === 'cs' && e[2] === 1).map((e) => e[5]));
    const shots = evs.filter((e) => e[0] === 'shot' && e[6] !== 2).length, swaps = evs.filter((e) => e[0] === 'st').length;
    assert(shots >= 5, '要用卷軸普攻：' + shots);
    assert(swaps >= 1, '要換技能組：' + swaps);
    assert(S1.some((k) => cast.has(k.uid)) && S2.some((k) => cast.has(k.uid)), '兩套都要放過：' + JSON.stringify(Array.from(cast)));
    assert(cast.size >= 4, '至少放過四種技能：' + JSON.stringify(Array.from(cast)));
    // 2. 血少、被貼身：用空間巫術拉開
    evs.length = 0; r.debug(bp, { cmd: 'cd0' });
    let blinked = false;
    step(sec(6), () => { if (blinked) return; bp.hp = Math.min(bp.hp, 25); pin(t, bp.x + 30, bp.y); pin(t2, ln.x + 300, ln.y); if (evs.some((e) => e[0] === 'bk')) blinked = true; });
    assert(evs.some((e) => e[0] === 'bk'), '血少被貼身要用空間巫術');
    return '普攻 ' + shots + ' 發、放了 ' + cast.size + ' 種技能、換了 ' + swaps + ' 次技能組、會瞬移';
  });

  finish();
})();
