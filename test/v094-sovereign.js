'use strict';
/*
 * PIXEL ARENA - 測試用角色「血宴君王」（V0.9.4）的測試
 *
 * 和 test/v091-carrion.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 sovereign，shared/weapons.js 的 kingsblade、clotspear），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:sovereign
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const Bots = require('../server/bots.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, FL = CFG.FL, PR = CFG.PLAYER_R;
const SV = CH.get('sovereign');
const BLADE = WEAPONS[WI.kingsblade], SPEAR = WEAPONS[WI.clotspear];
const OVF = SV.overflow, UD = SV.undying, HV = SV.harvest, FU = SV.fury, IV = SV.investiture, FLY = SV.flight;
const S0 = SV.sets.list[0].skills, S1 = SV.sets.list[1].skills;
const FEED = S0[0], COCOON = S0[1], TORRENT = S0[2], LASH = S1[0], PIKES = S1[1], TYRANNY = S1[2];
const dealt = (n, hv) => Math.round(n * FU.dealt * (1 + HV.per * (hv || 0)));      // 君王造成的傷害：暴君的脈搏 × 血稅

CH.define({ id: 't_tank92', name: '測試厚血', stats: { hp: 900 }, weapons: ['bat'] });
CH.define({ id: 't_gun92', name: '測試槍手', stats: { hp: 300 }, weapons: ['pistol'] });
CH.define({ id: 't_rock92', name: '測試木樁', stats: { hp: 900 }, weapons: ['bat'], resist: { name: '不動', knockback: 0, stun: 1, flinch: 1 } });      // 打不退：連續挨打用

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); if (m.bs) p.bs = m.bs; if (m.ro) p.ro = m.ro; } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.bs = null; p.ro = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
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
function revive(room, p) { if (!p.alive) { p.respawnAt = 0; run(room, 1); } }
function place(room, p, x, y, aim) {
  revive(room, p);
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const st = (room, p) => room.debug(p, {});
// 換到第幾套技能組（測試指令）、換武器（走正常的 onSwitch，等換武器的延遲過去）
function setOf(room, p, i) { room.debug(p, { cmd: 'set', i }); }
function wield(room, p, idx) { room.onSwitch(p, idx); run(room, sec(0.4)); }
function strike(room, v, a, n, o) { v.invulnUntil = 0; return room.damage(v, a, n, Object.assign({ kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {})); }
// 換成別的測試角色（照那個角色拿武器）
function become(room, p, id) { room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }

(async () => {
  console.log('PIXEL ARENA 測試用角色「血宴君王」測試');

  const room = mkRoom({ map: 'base' });           // 基地：有一塊 320 × 100 的空地，也有薄掩體
  const A = join(room, '王'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁'), E = join(room, '戊');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 10, OY = open.y + 50;
  let far = null;
  for (let y = 40; y < map.PH - 40 && !far; y += 8) for (let x = 40; x < map.PW - 40; x += 8) {
    if ((Math.abs(y - OY) > 320 || Math.abs(x - OX) > 700) && Fd.boxFree(x - 60, y - 14, x + 60, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到放旁觀者的位置');
  const farAway = (...ps) => ps.forEach((p, i) => place(room, p, far.x + (i - 2) * 22, far.y, 0));
  room.debug(A, { cmd: 'char', id: 'sovereign' });
  for (const p of [B, C, D, E]) room.debug(p, { cmd: 'char', id: 't_tank92' });
  for (const p of [B, C, D, E]) room.debug(p, { cmd: 'kit', w: null });
  room.debug(A, { cmd: 'kit', w: null });
  run(room, 2);

  // ================================================================== 設定檔與開關
  group('設定檔與開關');
  await test('血宴君王是測試用角色：編號固定（10，排在狼之時刻後面）、預設不出現、不能放進配置；打開開關才選得到', () => {
    // V0.9.5：後面多了品牌經理（11）；再後面只有這支測試自己加的角色
    assert(SV.idx === 10 && CH.at(10) === SV && CH.at(9).id === 'wolf' && CH.at(11).id === 'brandmgr' && CH.list.slice(12).every((c) => c.npc || c.id === 'dullahan' || c.id === 'succubus' || c.id === 'marksman' || c.id === 'skinwalker' || c.id === 'serpent' || c.id === 'yulefiend' || c.id === 'miko' || c.id === 'fortuna' || c.id === 'priest' || c.id === 'phantom' || c.id === 'goliath' || c.id === 'conductor' || c.id === 'paragon' || c.id === 'banshee' || c.id === 'happyrose' || c.id === 'lindworm' || c.id === 'hound' || c.id === 'lunarknight' || c.id === 'imperial' || c.id === 'ruyi' || c.id === 'damagecontrol' || c.id.indexOf("t_") === 0 || c.id.indexOf("st_") === 0), "編號：" + SV.idx + "（後面是品牌經理、V0.10 的 Boss 和小怪、V0.11 的杜拉罕、V0.12 的魅魔、V0.16 的魔彈射手、V0.17 的皮行者、V0.19 的環繞世界之蛇、這支測試自己加的角色）");
    assert(SV.test === true && SV.name === '血宴君王' && SV.title, '測試用、名字、稱號：' + JSON.stringify([SV.test, SV.name, SV.title]));
    assert(['default', 'blade', 'vampire', 'wendigo', 'lich', 'zombie', 'infected', 'carrion', 'scavenger', 'wolf', 'sovereign'].every((id, i) => CH.at(i).id === id), '清單的順序不能動');
    assert(CH.testEnabled === false && !CH.visible().some((c) => c.id === 'sovereign') && !CH.allowed('sovereign'), '開關預設關閉');
    assert(Loadout.normalize({ c: 'sovereign' }).c === CH.defaultId && Loadout.normalize({ c: 'sovereign' }, { testChars: true }).c === 'sovereign', '配置');
    CH.enableTest(true);
    const on = CH.visible().some((c) => c.id === 'sovereign');
    CH.enableTest(false);
    assert(on, '打開開關後選單有血宴君王');
    return '編號 10（排在狼之時刻後面）；開關打開才選得到';
  });
  await test('數值：生命 450、移速正常、受擊半徑放大；兩把武器（君主之刃、凝血矛）；五個被動分兩組、強化版的飛行、兩套技能', () => {
    assert(A.chr.id === 'sovereign' && A.maxHp === 450 && SV.stats.hp === 450, '生命：' + A.maxHp);
    assert(SV.stats.speed === CH.get(CH.baseId).stats.speed, '移速正常：' + SV.stats.speed);
    assert(SV.stats.hitR > CFG.HIT_R && CH.get('vampire').stats.hitR === CFG.HIT_R, '受擊半徑：' + SV.stats.hitR);
    assert(A.slots.join() === [WI.kingsblade, WI.clotspear].join() && A.w === WI.kingsblade, '武器：' + A.slots);
    assert(BLADE.type === 'melee' && BLADE.charOnly === 'sovereign' && BLADE.arc >= 140, '君主之刃：' + BLADE.arc + '°');
    assert(SPEAR.type === 'gun' && SPEAR.charOnly === 'sovereign' && SPEAR.pierce && SPEAR.noAmmo, '凝血矛');
    assert(OVF.group === 1 && UD.group === 1 && HV.group === 1 && FLY.group === 2 && FU.group === 2 && IV.group === 2, '被動的分組');
    assert(OVF.max === 150 && UD.at === 0.3 && UD.time === 3 && UD.cooldown === 40 && HV.per === 0.03 && HV.max === 20 && HV.kill === 5, '第一組的數字');
    assert(FLY.cooldown === 2 && FLY.range === 160 && FLY.need === 0 && FLY.burstRadius > 0 && FU.dealt === 1.3 && FU.speed === 0.05 && FU.max === 5 && FU.time === 3, '第二組的數字');
    assert(IV.char === 'vampire', '倒戈之後是吸血鬼');
    assert(S0.map((k) => k.kind).join() === 'feed,cocoon,torrent' && S1.map((k) => k.kind).join() === 'lash,pikes,lash', '技能：' + S0.map((k) => k.kind) + ' / ' + S1.map((k) => k.kind));
    assert(SV.sets.shared && S0.every((k, i) => k.cdUid === k.uid && S1[i].cdUid === k.uid), '兩套技能同一格的兩招共用冷卻（V0.73.1）');
    assert(FEED.duration === 1.5 && FEED.harvest === 5 && COCOON.duration === 4 && TORRENT.charge === 3 && TORRENT.duration === 5 && LASH.charge === 3 && PIKES.charge === 3 && TYRANNY.charge === 3, '技能的數字');
    assert(TYRANNY.grand && TYRANNY.whips > LASH.whips && TYRANNY.radius > LASH.radius && TYRANNY.damage > LASH.damage, '暴政是苛政的強化版');
    return '君主之刃 ' + BLADE.damage + '／' + BLADE.cooldown + ' 秒／' + BLADE.arc + '°；凝血矛 ' + SPEAR.damage + '／' + SPEAR.cooldown + ' 秒';
  });

  // ================================================================== 武器
  group('武器：君主之刃、凝血矛；身體比較大');
  await test('君主之刃：揮砍範圍寬——偏 60° 的人也砍得到，傷害吃「暴君的脈搏」的 +30%', () => {
    place(room, A, OX + 100, OY, 0);
    place(room, B, OX + 100 + Math.cos(1.05) * 26, OY + Math.sin(1.05) * 26, 0);      // 偏 60°
    place(room, C, OX + 100 + Math.cos(-1.9) * 26, OY + Math.sin(-1.9) * 26, 0);      // 偏 109°：在扇形外
    farAway(D, E); run(room, 2); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.4));
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id), hc = hitsOn(A, C.id);
    assert(hb.length === 1 && hb[0][3] === dealt(BLADE.damage) && hb[0][7] === WI.kingsblade, '乙：' + JSON.stringify(hb));
    assert(hc.length === 0, '扇形外的丙不該被砍到');
    return '偏 60° 砍中 ' + hb[0][3]+ '（' + BLADE.damage + ' × ' + FU.dealt + '）';
  });
  await test('凝血矛：一支矛貫穿一直線上的三個人，各打一次；牆擋得住', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 80, OY, 0); place(room, C, OX + 150, OY, 0); place(room, D, OX + 220, OY, 0); farAway(E);
    wield(room, A, WI.clotspear); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(1));
    const hs = [B, C, D].map((q) => hitsOn(A, q.id, (e) => e[2] === A.id && e[7] === WI.clotspear));
    assert(hs.every((h) => h.length === 1 && h[0][3] === dealt(SPEAR.damage)), '三個人各一次：' + JSON.stringify(hs.map((h) => h.map((e) => e[3]))));
    assert(ev(A, 'shot', (e) => e[1] === A.id).length === 1, '只擲了一支');
    const tw = Fd.thinWall(60);
    place(room, A, tw.r.x - 40, tw.cy, 0); place(room, B, tw.r.x + tw.r.w + 30, tw.cy, 0); farAway(C, D);
    wield(room, A, WI.clotspear); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.6));
    assert(hitsOn(A, B.id).length === 0 && ev(A, 'be', (e) => e[4] === 0).length === 1, '牆擋下來');
    return '三個人各 ' + dealt(SPEAR.damage) + '；牆後的人沒事';
  });
  await test('身體比較大：偏離中心 9 px 的子彈打得到君王、打不到一般人', () => {
    room.debug(B, { cmd: 'char', id: 't_gun92' }); room.debug(B, { cmd: 'kit', w: null });
    place(room, B, OX, OY, 0); place(room, A, OX + 90, OY + 9, 0); farAway(C, D, E); run(room, 2); clearAll(room);
    for (let i = 0; i < 4; i++) { tap(room, B, IN.FIRE, 1); run(room, sec(0.3)); }
    const onKing = hitsOn(B, A.id).length;
    place(room, C, OX + 90, OY + 9, 0); farAway(A); run(room, 2); clearAll(room);
    for (let i = 0; i < 4; i++) { tap(room, B, IN.FIRE, 1); run(room, sec(0.3)); }
    const onMan = hitsOn(B, C.id).length;
    room.debug(B, { cmd: 'char', id: 't_tank92' }); room.debug(B, { cmd: 'kit', w: null });
    assert(onKing === 4 && onMan === 0, '君王 ' + onKing + '／4、一般人 ' + onMan + '／4');
    return '君王 4／4、一般人 0／4（受擊半徑 ' + SV.stats.hitR + ' 對 ' + CFG.HIT_R + '）';
  });

  // ================================================================== 第一組被動
  group('被動「' + OVF.name + '」：' + OVF.shield);
  await test('回復的生命超過上限的部分變成溢血護盾，最多 ' + OVF.max + '；護盾比生命先扣', () => {
    place(room, A, OX, OY, 0); farAway(B, C, D, E); run(room, 1); clearAll(room);
    A.hp = A.maxHp - 10;
    const g = room.heal(A, 50);
    assert(g.hp === 10 && g.ov === 40 && A.hp === A.maxHp && A.ov === 40, '第一次：' + JSON.stringify(g));
    room.debug(A, { cmd: 'item', kind: 'med', x: A.x, y: A.y }); run(room, 2);          // 滿血也撿得起急救包
    assert(A.ov === 40 + CFG.ITEMS.med.heal, '急救包：' + A.ov);
    room.heal(A, 999);
    assert(A.ov === OVF.max, '上限：' + A.ov);
    assert(ev(A, 'ov').length >= 2 && A.snap.me.ov !== undefined, 'ov 事件與快照');
    run(room, 1);
    assert(A.snap.me.ov === OVF.max && CH.overflowOfBits(SV, A.snap.p.find((r) => r[0] === A.id)[8]), '快照：' + A.snap.me.ov);
    clearAll(room);
    strike(room, A, B, 60, { pure: true }); room.broadcast();
    const h = ev(A, 'hit', (e) => e[1] === A.id)[0];
    assert(A.ov === OVF.max - 60 && A.hp === A.maxHp && h[15] === 60, '護盾先扣（固定傷害也擋）：護盾 ' + A.ov + '、生命 ' + A.hp + '、事件 ' + JSON.stringify(h));
    strike(room, A, B, OVF.max);
    assert(A.ov === 0 && A.hp === A.maxHp - 60, '打穿護盾才扣生命：' + A.hp);
    return '回復溢出 → 護盾，上限 ' + OVF.max + '；先扣護盾再扣生命';
  });
  await test('身上有護盾時，君主之刃命中讓敵人流血（' + OVF.bleedTime + ' 秒共 ' + OVF.bleedDps * OVF.bleedTime + '）；沒有護盾不流血', () => {
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 128, OY, 0); farAway(C, D, E); run(room, 1); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.7));
    const none = !B.bleeds;
    room.debug(A, { cmd: 'monarch', ov: 30 }); room.debug(B, { cmd: 'tp', x: OX + 128, y: OY }); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.4));
    const has = !!B.bleeds && !!(room.flagsOf(B, room.time) & FL.BLEED);
    run(room, sec(OVF.bleedTime) + 6);
    const bl = hitsOn(A, B.id, (e) => e[7] === W.weaponConfig.bleedW && e[2] === A.id);
    assert(none, '沒有護盾時不該流血');
    assert(has && sum(bl) === OVF.bleedDps * OVF.bleedTime && !B.bleeds, '流血：' + sum(bl) + '（' + bl.length + ' 跳）');
    return '流血 ' + bl.length + ' 跳共 ' + sum(bl);
  });

  group('被動「' + UD.name + '」');
  await test('生命掉到 ' + UD.at * 100 + '% 以下進入 ' + UD.time + ' 秒「' + UD.state + '」：期間不會死，抽半徑內所有敵人的血回復自己；冷卻 ' + UD.cooldown + ' 秒', () => {
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 150, OY, 0); place(room, C, OX + 100, OY + 60, 0);
    place(room, D, OX + 100 + UD.radius + PR + 12, OY, 0); farAway(E); run(room, 1); clearAll(room);
    A.hp = Math.floor(A.maxHp * UD.at) + 20;
    strike(room, A, E, 30);
    const s0 = st(room, A);
    assert(s0.ud > UD.time - 0.1, '進入狀態：' + JSON.stringify([s0.ud, A.hp]));
    strike(room, A, E, 9999);
    assert(A.alive && A.hp >= 1, '這段時間不會死：' + A.hp);
    run(room, 1);
    assert(CH.undyingOfBits(SV, A.snap.p.find((r) => r[0] === A.id)[8]) && A.snap.me.ud[0] > 0 && ev(A, 'ud', (e) => e[2] === 1).length === 1, '快照與事件看得到狀態');
    const hp0 = A.hp - sum(hitsOn(A, B.id, (e) => e[2] === A.id)) - sum(hitsOn(A, C.id, (e) => e[2] === A.id));      // 上面那一個 tick 可能已經抽了第一口
    run(room, sec(UD.time) + 3);
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id && e[7] === W.weaponConfig.undyingW), hc = hitsOn(A, C.id, (e) => e[2] === A.id), hd = hitsOn(A, D.id);
    const total = UD.dps * UD.time;
    assert(sum(hb) === total && sum(hc) === total && hd.length === 0, '抽血：乙 ' + sum(hb) + '、丙 ' + sum(hc) + '、圈外的丁 ' + hd.length);
    assert(A.hp === Math.min(A.maxHp, hp0 + total * 2) && !st(room, A).ud, '抽到多少回多少：' + hp0 + ' → ' + A.hp);
    const end = ev(A, 'ud', (e) => e[2] === 2);
    assert(end.length === 1 && end[0][3] === total * 2, '結束事件：' + JSON.stringify(end));
    near(st(room, A).udcd, UD.cooldown - UD.time, 0.3, '冷卻');
    // 冷卻中：不會再觸發，會死
    A.hp = 20; strike(room, A, E, 50);
    assert(!A.alive, '冷卻中應該會死');
    return '抽了兩個人各 ' + total + '，回復 ' + total * 2 + '；冷卻中再被打就死';
  });
  await test('本來會打死的那一下也救得回來（生命剩 1）', () => {
    place(room, A, OX + 100, OY, 0); farAway(B, C, D, E); run(room, 1);
    strike(room, A, E, 9999);
    assert(A.alive && A.hp === 1 && st(room, A).ud > 0, '剩 ' + A.hp);
    return '生命 450 → 1，進入' + UD.state;
  });

  group('被動「' + HV.name + '」');
  await test('敵人每受到 ' + HV.stainEvery + ' 傷害在地上留下一灘血跡；走近就收割成一層，每層傷害 +' + HV.per * 100 + '%', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, 0); farAway(C, D, E);
    wield(room, A, WI.clotspear); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.8));
    const s1 = st(room, A).stains;
    const want = Math.floor(dealt(SPEAR.damage) / HV.stainEvery);
    assert(s1.length === want && s1.every((s) => s.o === A.id && Math.hypot(s.x - B.x, s.y - B.y) < 20), '血跡：' + JSON.stringify(s1));
    assert(A.bs && A.bs.length === want && A.hv === 0, '快照的血跡清單：' + JSON.stringify(A.bs));
    room.debug(A, { cmd: 'tp', x: s1[0].x - 10, y: s1[0].y }); run(room, 2);
    assert(A.hv === want && st(room, A).stains.length === 0, '收割：' + A.hv);
    assert(ev(A, 'hv', (e) => e[1] === A.id && e[2] === 1).length === want && A.snap.me.hv === want, '事件與快照');
    assert(CH.harvestOfBits(SV, A.snap.p.find((r) => r[0] === A.id)[8]) === want, '角色狀態裡的層數');
    // 每層 +3%
    room.debug(A, { cmd: 'monarch', hv: 10 });
    place(room, B, A.x + 28, A.y, 0); wield(room, A, WI.kingsblade); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.4));
    const hb = hitsOn(A, B.id, (e) => e[7] === WI.kingsblade);
    assert(hb.length === 1 && hb[0][3] === dealt(BLADE.damage, 10), '10 層的傷害：' + JSON.stringify(hb.map((e) => e[3])) + '，應該是 ' + dealt(BLADE.damage, 10));
    return '收割 ' + want + ' 層；10 層時一刀 ' + hb[0][3] + '（0 層 ' + dealt(BLADE.damage) + '）';
  });
  await test('擊殺 +' + HV.kill + ' 層；最多 ' + HV.max + ' 層（滿了血跡留在地上）；死亡後歸零', () => {
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 128, OY, 0); farAway(C, D, E); run(room, 1);
    room.debug(A, { cmd: 'monarch', hv: 3 }); B.hp = 5; clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.4));
    assert(!B.alive && A.hv >= 3 + HV.kill, '擊殺：' + A.hv);
    assert(ev(A, 'hv', (e) => e[2] === 2 && e[6] === HV.kill).length === 1, '擊殺的事件');
    farAway(B);
    room.debug(A, { cmd: 'monarch', hv: HV.max }); room.debug(A, { cmd: 'stain', x: A.x + 5, y: A.y }); run(room, 3);
    assert(A.hv === HV.max && st(room, A).stains.some((s) => Math.abs(s.x - (A.x + 5)) < 2), '滿了不收割');
    A.udAt = room.time + 99; strike(room, A, E, 9999);
    assert(!A.alive && A.hv === 0 && A.ov === 0 && !A.fu, '死亡後歸零');
    return '擊殺 +' + HV.kill + '；上限 ' + HV.max + '；死亡歸零';
  });

  // ================================================================== 第二組被動
  group('被動「' + FLY.name + '」「' + FU.name + '」');
  await test('飛行：不需要任何層數、冷卻 ' + FLY.cooldown + ' 秒、最遠 ' + FLY.range + ' px，飛的時候打不到，落地炸開血爆', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + FLY.range + 24, OY, 0); place(room, C, OX + 60, OY, 0); farAway(D, E); run(room, 1); clearAll(room);
    A.in.d = 400; tap(room, A, IN.FLY, 1);
    assert(A.air && A.air.fly && room.actOf(A, room.time) === ACT.BAT, '起飛（和吸血鬼的飛行同一個狀態：飛的時候打不到）');
    run(room, sec(FLY.range / FLY.speed) + 3);
    const land = ev(A, 'fy', (e) => e[2] === 2);
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id && e[7] === W.weaponConfig.flightBurstW);
    near(A.x, OX + FLY.range, 2, '落點');
    assert(land.length === 1 && land[0][5] === FLY.burstRadius && land[0][6] === 1, '落地事件：' + JSON.stringify(land));
    assert(hb.length === 1 && hb[0][3] === dealt(FLY.burstDamage), '血爆：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hitsOn(A, C.id).length === 0, '起飛點旁邊的丙沒事');
    near(st(room, A).fcd, FLY.cooldown - FLY.range / FLY.speed, 0.25, '冷卻');
    return '飛 ' + FLY.range + ' px，血爆 ' + hb[0][3];
  });
  await test('每次命中攻擊速度 +' + FU.speed * 100 + '%，最多 ' + FU.max + ' 層；' + FU.time + ' 秒沒命中就消失', () => {
    become(room, B, 't_rock92');
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 128, OY, 0); farAway(C, D, E); run(room, 1);
    near(room.attackCd(A, BLADE), BLADE.cooldown, 0.001, '沒有層數時');
    tap(room, A, IN.FIRE, 1); run(room, sec(0.3));
    assert(st(room, A).fu && st(room, A).fu.n === 1, '打中一下 1 層');
    A.in.bits = IN.FIRE; run(room, sec(4)); A.in.bits = 0;
    assert(st(room, A).fu.n === FU.max, '疊滿：' + st(room, A).fu.n);
    near(room.attackCd(A, BLADE), BLADE.cooldown / (1 + FU.speed * FU.max), 0.001, '疊滿的攻擊間隔');
    run(room, 1);
    assert(A.snap.me.fu[0] === FU.max && CH.furyOfBits(SV, A.snap.p.find((r) => r[0] === A.id)[8]) === FU.max, '快照');
    farAway(B); run(room, sec(FU.time) + 3);
    become(room, B, 't_tank92');
    assert(!st(room, A).fu, FU.time + ' 秒沒命中應該消失');
    return '攻擊間隔 ' + BLADE.cooldown + ' → ' + (Math.round(BLADE.cooldown / (1 + FU.speed * FU.max) * 1000) / 1000) + ' 秒';
  });

  group('被動「' + IV.name + '」');
  await test('血稅疊滿自動觸發：最近的敵方玩家被釘住 ' + IV.time + ' 秒後處決，層數歸零', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 120, OY, 0); place(room, C, OX + 180, OY, 0); farAway(D, E); run(room, 1); clearAll(room);
    room.debug(A, { cmd: 'monarch', hv: HV.max }); run(room, sec(0.3));
    const iv1 = ev(A, 'iv', (e) => e[2] === 1);
    assert(iv1.length === 1 && iv1[0][3] === B.id && A.hv === 0, '釘住最近的乙：' + JSON.stringify(iv1) + ' 層數 ' + A.hv);
    assert(room.charBits(B) & CH.pinBit, '快照的角色狀態：被釘住');
    const x0 = B.x;
    B.in.bits = IN.RIGHT | IN.FIRE; run(room, sec(0.5)); B.in.bits = 0;
    assert(Math.abs(B.x - x0) < 0.5 && B.alive && !B.swing, '被釘住不能動、不能攻擊');
    assert(B.snap.me.pn > 0, '快照告訴本人還剩幾秒');
    run(room, sec(IV.time));
    const die = ev(A, 'die', (e) => e[1] === B.id), iv2 = ev(A, 'iv', (e) => e[2] === 2);
    assert(!B.alive && die.length === 1 && die[0][2] === A.id && die[0][3] === W.weaponConfig.investitureW, '處決：' + JSON.stringify(die));
    assert(iv2.length === 1 && iv2[0][6] === 1 && C.alive && C.hp === C.maxHp, '處決事件（會倒戈）；丙沒事');
    assert(A.hv === HV.kill, '處決也算擊殺：' + A.hv);
    return '乙被釘住 ' + IV.time + ' 秒後處決';
  });
  await test('被處決的人復活後強制變成吸血鬼、倒戈到君王這邊（互相打不到）；再死一次就變回原本的角色', () => {
    revive(room, B);
    assert(B.chr.id === IV.char && B.thrall && B.thrall.lord === A.id && B.maxHp === CH.get(IV.char).stats.hp, '變成 ' + B.chr.id);
    assert(room.ally(A, B) && room.ally(B, A) && !room.ally(B, C) && !room.ally(A, C), '隊伍');
    assert(ev(B, 'tl', (e) => e[1] === B.id && e[2] === 1 && e[3] === A.id).length === 1, 'tl 事件');
    run(room, 1);
    const row = B.ro.find((r) => r[0] === B.id);
    assert(row[6] === CH.get(IV.char).idx && row[9] === A.id && B.snap.me.tl === A.id, '名單：' + JSON.stringify(row));
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 128, OY, Math.PI); farAway(C, D, E); run(room, 1); clearAll(room);
    tap(room, A, IN.FIRE, 1); B.in.bits = IN.FIRE; run(room, sec(1)); B.in.bits = 0;
    assert(hitsOn(A, B.id).length === 0 && hitsOn(A, A.id).length === 0 && A.hp === A.maxHp && B.hp === B.maxHp, '互相打不到');
    // 眷屬照樣打得到別人
    place(room, C, B.x + 14, B.y, 0); B.in.aim = 0; run(room, 1); clearAll(room);
    B.in.bits = IN.FIRE; run(room, sec(0.5)); B.in.bits = 0;
    assert(hitsOn(B, C.id, (e) => e[2] === B.id).length > 0, '眷屬打得到丙');
    // 再死一次
    strike(room, B, C, 9999); room.broadcast();
    assert(!B.alive && !B.thrall && ev(B, 'tl', (e) => e[1] === B.id && e[2] === 0).length === 1, '解除');
    revive(room, B);
    assert(B.chr.id === 't_tank92' && !room.ally(A, B), '變回原本的角色：' + B.chr.id);
    return '吸血鬼眷屬 → 再死一次 → ' + B.chr.id;
  });
  await test('範圍（' + IV.radius + ' px）內沒有人：層數留著，有人走進來才觸發；君王的眷屬不會被選中', () => {
    place(room, A, OX, OY, 0); farAway(B, C, D, E); run(room, 1); clearAll(room);
    room.debug(A, { cmd: 'monarch', hv: HV.max }); run(room, sec(1));
    assert(A.hv === HV.max && ev(A, 'iv').length === 0, '沒有人：留著');
    room.debug(C, { cmd: 'thrall', lord: A.id }); strike(room, C, E, 9999); revive(room, C);
    assert(C.thrall && room.ally(A, C), '丙是眷屬');
    place(room, C, OX + 60, OY, 0); run(room, sec(0.5));
    assert(A.hv === HV.max && !C.pin, '眷屬不會被選中');
    place(room, D, OX + 100, OY, 0); run(room, sec(0.4));
    assert(D.pin && A.hv === 0, '丁走進來就觸發');
    strike(room, C, E, 9999); run(room, sec(IV.time) + 2); revive(room, C); revive(room, D);
    assert(D.thrall && !C.thrall, '丁成了眷屬、丙解除');
    strike(room, D, E, 9999); revive(room, D);
    return '沒人 → 留著 ' + HV.max + ' 層；有人走進來才處決';
  });
  await test('君王離開房間：眷屬立刻解除', () => {
    const r2 = mkRoom({ map: 'base' });
    const K = join(r2, '王'), V = join(r2, '眷');
    r2.debug(K, { cmd: 'char', id: 'sovereign' }); r2.debug(V, { cmd: 'char', id: 't_tank92' });
    r2.debug(V, { cmd: 'thrall', lord: K.id }); strike(r2, V, K, 9999); revive(r2, V);
    assert(V.thrall && r2.ally(K, V), '先成為眷屬');
    r2.removePlayer(K.sid);
    assert(!V.thrall, '解除');
    return '解除';
  });

  // ================================================================== 第一套技能
  group('第一套「' + SV.sets.list[0].name + '」：Q ' + FEED.name + '、E ' + COCOON.name + '、C ' + TORRENT.name);
  await test('X 換技能組；同一格的兩招共用冷卻（V0.73.1）', () => {
    place(room, A, OX, OY, 0); farAway(B, C, D, E); run(room, 1);
    assert(room.cOf(A).map((k) => k.name).join() === S0.map((k) => k.name).join(), '第一套');
    tap(room, A, IN.SWAP, 1); run(room, 1);
    assert(A.gi === 1 && room.cOf(A).map((k) => k.name).join() === S1.map((k) => k.name).join(), '第二套');
    assert(CH.setOfBits(SV, A.snap.p.find((r) => r[0] === A.id)[8]) === 1, '快照的角色狀態');
    A.ccd[FEED.cdUid] = room.time + 50; run(room, 1);
    assert(A.snap.me.cds[0] > 40, '第一套的 Q 在冷卻，第二套的 Q 一起冷卻：' + A.snap.me.cds);
    run(room, sec(SV.sets.swap) + 1); tap(room, A, IN.SWAP, 1); run(room, 1);
    assert(A.gi === 0 && A.snap.me.cds[0] > 40, '換回來：' + A.snap.me.cds);
    return SV.sets.list[0].name + ' ⇄ ' + SV.sets.list[1].name;
  });
  await test('Q ' + FEED.name + '：撲向最近的敵人（不看準心），咬 ' + FEED.duration + ' 秒；傷害全數變成回復，溢出的變護盾；咬完 +' + FEED.harvest + ' 層血稅', () => {
    place(room, A, OX + 150, OY, Math.PI); place(room, B, OX + 250, OY, 0); place(room, C, OX + 10, OY, 0); farAway(D, E); run(room, 1);
    A.hp = A.maxHp - 60; clearAll(room);
    tap(room, A, IN.SKILL, 1);
    const c1 = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1);
    assert(c1.length === 1 && c1[0][3] === B.id && room.actOf(A, room.time) === ACT.POUNCE, '撲向比較近的乙（準心朝另一邊）：' + JSON.stringify(c1));
    run(room, sec(0.4));
    assert(ev(A, 'cs', (e) => e[2] === 8 && e[3] === B.id).length === 1 && B.grabbedBy === A.id && room.actOf(A, room.time) === ACT.FEED, '咬住');
    assert(Math.hypot(A.x - B.x, A.y - B.y) < FEED.holdDist + 3, '貼在一起');
    run(room, sec(FEED.duration) + 3);
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id), total = sum(hb);
    assert(hb.length === FEED.bites && Math.abs(total - dealt(FEED.damage)) <= FEED.bites, '咬了 ' + hb.length + ' 口共 ' + total + '（應該約 ' + dealt(FEED.damage) + '）');
    assert(A.hp === A.maxHp && A.ov === total - 60, '回復 = 傷害：生命 ' + A.hp + '、護盾 ' + A.ov + '（傷害 ' + total + '）');
    // 咬的時候對方在腳邊流的血跡也會順便收割，所以層數可能比 5 多
    assert(ev(A, 'hv', (e) => e[1] === A.id && e[2] === 3 && e[6] === FEED.harvest).length === 1 && A.hv >= FEED.harvest && !B.grabbedBy && !A.fs, '咬完 +' + FEED.harvest + '：' + A.hv);
    near(Math.max(0, A.ccd[FEED.cdUid] - room.time), FEED.cooldown - FEED.duration - 0.4, 0.5, '冷卻');
    return FEED.bites + ' 口共 ' + total + '，全部變成回復（生命 +60、護盾 +' + (total - 60) + '）';
  });
  await test('Q ' + FEED.name + '：範圍內沒有人就不發動、不進冷卻', () => {
    place(room, A, OX, OY, 0); farAway(B, C, D, E); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL, 2);
    assert(ev(A, 'cs', (e) => e[2] === 6 && e[3] === 0).length === 1 && A.ccd[FEED.cdUid] <= room.time && !A.pn, '沒有發動');
    return '沒有進冷卻';
  });
  await test('撲出去的途中血稅疊滿：等撲完才冊封，不會把正要咬的人釘住', () => {
    [A, B, C, D, E].forEach((q) => revive(room, q)); place(room, A, OX + 150, OY, 0); place(room, B, OX + 250, OY, 0); farAway(C, D, E); run(room, 1);
    A.ccd[FEED.cdUid] = 0; A.ivAt = 0; clearAll(room);
    tap(room, A, IN.SKILL, 1);
    assert(room.actOf(A, room.time) === ACT.POUNCE && !!A.pn, '撲出去了');
    room.debug(A, { cmd: 'monarch', hv: HV.max });
    run(room, 3);
    assert(!B.pin && A.hv === HV.max, '途中沒有冊封：' + JSON.stringify(B.pin) + '、' + A.hv);
    run(room, sec(0.4));
    assert(B.grabbedBy === A.id && room.actOf(A, room.time) === ACT.FEED, '照樣咬住');
    run(room, sec(FEED.duration) + sec(0.5));
    assert(ev(A, 'iv', (e) => e[1] === A.id && e[2] === 1).length === 1, '咬完之後才冊封');
    run(room, sec(IV.time) + 5);
    assert(!B.alive, '被處決');
    room.debug(A, { cmd: 'monarch', hv: 0 });                // 收拾：不讓乙變成眷屬，全部復活、冷卻清掉，後面的測試照常
    [B, C, D, E].forEach((q) => { room.debug(q, { cmd: 'thrall', lord: 0 }); revive(room, q); });
    for (let i = 0; i < A.ccd.length; i++) A.ccd[i] = 0;
    return '御膳沒有落空';
  });
  await test('E ' + COCOON.name + '：選中準心路徑上第一名敵人，' + COCOON.duration + ' 秒處刑；期間自己無敵、目標不能動，結束時目標死亡', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 110, OY + 4, 0); place(room, C, OX + 190, OY, 0); place(room, D, OX + 50, OY + 45, 0); farAway(E); run(room, 1); clearAll(room);
    A.in.d = 200; tap(room, A, IN.SKILL2, 1);
    const c1 = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1);
    assert(c1.length === 1 && c1[0][3] === B.id && Math.abs(c1[0][6] - (OX + 110)) < 2, '選中路上的第一個（乙），不是旁邊比較近的丁：' + JSON.stringify(c1));
    assert(B.grabbedBy === A.id && room.actOf(A, room.time) === ACT.COCOON && Math.hypot(A.x - B.x, A.y - B.y) < COCOON.holdDist + 3, '把乙拉到面前纏住');
    run(room, sec(1));
    const hpA = A.hp, hpB = B.hp;
    const r1 = strike(room, A, D, 80), r2 = strike(room, B, D, 80);
    assert(r1 === 3 && r2 === 3 && A.hp === hpA && B.hp === hpB, '繭裡的兩個人別人打不到');
    const bx = B.x; B.in.bits = IN.LEFT; run(room, sec(1)); B.in.bits = 0;
    assert(Math.abs(B.x - bx) < 0.5 && B.alive, '目標不能動，演出結束前還活著');
    run(room, sec(COCOON.duration - 2) + 3);
    const die = ev(A, 'die', (e) => e[1] === B.id);
    assert(!B.alive && die.length === 1 && die[0][2] === A.id && die[0][3] === W.weaponConfig.charSkillWs[1], '結束時乙死亡：' + JSON.stringify(die));
    assert(!A.fs && C.hp === C.maxHp, '放開；後面的丙沒事');
    near(Math.max(0, A.ccd[COCOON.cdUid] - room.time), COCOON.cooldown - COCOON.duration, 0.4, '冷卻');
    return '選中乙 → ' + COCOON.duration + ' 秒後死亡';
  });
  await test('E ' + COCOON.name + '：路上沒有人只進短冷卻（' + COCOON.whiffCooldown + ' 秒）；牆後的人選不到', () => {
    place(room, A, OX, OY, 0); farAway(B, C, D, E); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL2, 2);
    assert(ev(A, 'cs', (e) => e[2] === 6).length === 1 && !A.fs, '落空');
    near(Math.max(0, A.ccd[COCOON.cdUid] - room.time), COCOON.whiffCooldown, 0.2, '短冷卻');
    const tw = Fd.thinWall(60);
    place(room, A, tw.r.x - 40, tw.cy, 0); place(room, B, tw.r.x + tw.r.w + 30, tw.cy, 0); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL2, 2);
    assert(!A.fs && !B.grabbedBy, '牆後的人選不到');
    return '落空 ' + COCOON.whiffCooldown + ' 秒冷卻';
  });
  await test('C ' + TORRENT.name + '：蓄力 ' + TORRENT.charge + ' 秒 → 噴 ' + TORRENT.duration + ' 秒；路徑上的敵人持續受傷並被推開，路徑外沒事', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 70, OY, 0); place(room, C, OX + 70, OY + TORRENT.width / 2 + PR + 14, 0); farAway(D, E); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    assert(A.hw && room.actOf(A, room.time) === ACT.CHAR_WIND && ev(A, 'cs', (e) => e[2] === 5).length === 1, '開始蓄力');
    run(room, sec(TORRENT.charge) - 4);
    assert(A.hw && !A.chan && B.hp === B.maxHp, '蓄力中還沒噴');
    run(room, 6);
    assert(A.chan && A.chan.kind === 'torrent' && room.actOf(A, room.time) === ACT.SPRAY, '開始噴');
    const x0 = B.x;
    run(room, sec(1));
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id), hc = hitsOn(A, C.id);
    const per = dealt(TORRENT.dps * TORRENT.tick);
    assert(hb.length >= 4 && hb.every((e) => e[3] === per), '每 ' + TORRENT.tick + ' 秒一跳 ' + per + '：' + JSON.stringify(hb.map((e) => e[3])));
    assert(B.x > x0 + TORRENT.push * 0.7, '被推開：' + Math.round(B.x - x0) + ' px');
    assert(hc.length === 0 && C.x === OX + 70, '路徑外的丙沒事');
    assert(A.snap.me.cf > 0 && A.snap.me.cfu === TORRENT.uid, '快照：' + JSON.stringify([A.snap.me.cf, A.snap.me.cfu]));
    // 噴射時不能攻擊；移動變慢
    const ax = A.x; A.in.bits = IN.DOWN | IN.FIRE; run(room, sec(1)); A.in.bits = 0;
    near(A.y - OY, CFG.BASE_SPEED * TORRENT.moveMult, 3, '噴射時的移速');
    assert(!A.swing && Math.abs(A.x - ax) < 1, '不能攻擊');
    run(room, sec(TORRENT.duration - 2) + 3);
    assert(!A.chan && ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2 && e[5] === TORRENT.uid).length === 1, '結束');
    near(Math.max(0, A.ccd[TORRENT.cdUid] - room.time), TORRENT.cooldown - TORRENT.duration, 0.4, '冷卻');
    return '每跳 ' + per + '，一秒推開 ' + Math.round(B.x - x0) + ' px';
  });
  await test('C ' + TORRENT.name + '：噴射時只能慢慢轉向（每秒 ' + TORRENT.turn + '°）；牆擋得住；蓄力中按右鍵取消', () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX + 150, OY, 0); farAway(B, C, D, E); run(room, 1);
    tap(room, A, IN.SKILL3, 1); run(room, sec(TORRENT.charge) + 2);
    A.in.aim = Math.PI / 2; run(room, sec(1));
    near(A.chan.ang, TORRENT.turn * Math.PI / 180, 0.08, '一秒轉了多少');
    near(A.aim, A.chan.ang, 0.001, '快照裡的方向就是血流的方向');
    run(room, sec(TORRENT.duration));
    const tw = Fd.thinWall(60);
    room.debug(A, { cmd: 'cd0' });
    place(room, A, tw.r.x - 40, tw.cy, 0); place(room, B, tw.r.x + tw.r.w + 30, tw.cy, 0); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, sec(TORRENT.charge) + sec(1.5));
    assert(A.chan && A.chan.len < 45 && hitsOn(A, B.id).length === 0, '牆擋下來：長度 ' + (A.chan && Math.round(A.chan.len)));
    run(room, sec(TORRENT.duration));
    room.debug(A, { cmd: 'cd0' }); place(room, A, OX, OY, 0); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, sec(1)); tap(room, A, IN.ALT, 1); run(room, 1);
    assert(!A.hw && !A.chan && ev(A, 'cs', (e) => e[2] === 4 && e[3] === 1).length === 1, '取消');
    near(Math.max(0, A.ccd[TORRENT.cdUid] - room.time), TORRENT.cancelCooldown, 0.2, '取消的冷卻');
    return '一秒轉 ' + TORRENT.turn + '°；牆擋住；右鍵取消';
  });

  // ================================================================== 第二套技能
  group('第二套「' + SV.sets.list[1].name + '」：Q ' + LASH.name + '、E ' + PIKES.name + '、C ' + TYRANNY.name);
  await test('Q ' + LASH.name + '：蓄力 ' + LASH.charge + ' 秒後升空 ' + LASH.duration + ' 秒，長鞭不斷抽打 ' + LASH.radius + ' px 內的敵人；升空時傷害減半、不會被擊退和暈眩', () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 160, OY, 0); place(room, C, OX + 100 + LASH.radius + PR + 12, OY, 0); farAway(D, E); setOf(room, A, 1); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL, 1);
    assert(A.hw && A.hw.k === LASH, '開始蓄力');
    run(room, sec(LASH.charge) + 2);
    assert(A.chan && A.chan.kind === 'lash' && room.actOf(A, room.time) === ACT.ALOFT && B.hp === B.maxHp, '升空');
    const hp0 = A.hp;
    strike(room, A, C, 100, { kind: 'melee', kb: 300, stun: 1 });
    assert(A.hp === hp0 - 100 * LASH.taken && A.kvx === 0 && A.stunUntil <= room.time, '傷害 ×' + LASH.taken + '、不擊退、不暈眩：' + JSON.stringify([hp0 - A.hp, A.kvx]));
    run(room, sec(LASH.duration) + 3);
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id && e[7] === W.weaponConfig.charSkillWs2[0]), hc = hitsOn(A, C.id, (e) => e[2] === A.id);
    const ws = ev(A, 'ws', (e) => e[1] === A.id);
    const vol = Math.floor((LASH.duration - 0.3) / LASH.interval + 1e-6) + 1;
    assert(Math.abs(ws.length - vol) <= 1 && ws.every((e) => e[3].length === LASH.whips * 3), '長鞭 ' + ws.length + ' 輪（應該約 ' + vol + '），每輪 ' + LASH.whips + ' 條');
    assert(hb.length === ws.length && hb.every((e) => e[3] === dealt(LASH.damage)), '乙每一輪挨一鞭 ' + dealt(LASH.damage) + '：' + hb.length + ' 下');
    assert(hc.length === 0, '範圍外的丙沒事');
    assert(!A.chan && ev(A, 'cs', (e) => e[2] === 2 && e[5] === LASH.uid).length === 1, '結束');
    near(Math.max(0, A.ccd[LASH.cdUid] - room.time), LASH.cooldown - LASH.duration, 0.4, '冷卻');
    return ws.length + ' 輪，乙挨了 ' + hb.length + ' 鞭共 ' + sum(hb);
  });
  await test('E ' + PIKES.name + '：升空後每 ' + PIKES.interval + ' 秒往外射一圈 ' + PIKES.count + ' 支長槍，貫穿敵人', () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX + 60, OY, 0); place(room, B, OX + 140, OY, 0); place(room, C, OX + 200, OY, 0); farAway(D, E); setOf(room, A, 1); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL2, 1); run(room, sec(PIKES.charge) + 2);
    assert(A.chan && A.chan.kind === 'pikes', '升空');
    run(room, sec(PIKES.duration) + sec(1));
    const shots = ev(A, 'shot', (e) => e[1] === A.id && e[2] === W.weaponConfig.pikesW);
    const vol = Math.floor((PIKES.duration - 0.3) / PIKES.interval + 1e-6) + 1;
    assert(Math.abs(shots.length - vol) <= 1 && shots.every((e) => e[5].length === PIKES.count * 2 && e[6] === 3 && e[7] === PIKES.uid), '射了 ' + shots.length + ' 輪（應該約 ' + vol + '）');
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id && e[7] === W.weaponConfig.pikesW), hc = hitsOn(A, C.id, (e) => e[2] === A.id && e[7] === W.weaponConfig.pikesW);
    assert(hb.length >= 2 && hb.every((e) => e[3] === dealt(PIKES.damage)), '乙：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hc.length === hb.length, '貫穿：後面的丙也被同一支打到（' + hc.length + ' 對 ' + hb.length + '）');
    return shots.length + ' 輪 × ' + PIKES.count + ' 支；乙、丙各中 ' + hb.length + ' 支，每支 ' + dealt(PIKES.damage);
  });
  await test('C ' + TYRANNY.name + '：' + LASH.name + '的強化版——每輪 ' + TYRANNY.whips + ' 條鞭、' + TYRANNY.radius + ' px、每鞭 ' + TYRANNY.damage, () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX + 150, OY, 0); place(room, B, OX + 150 + TYRANNY.radius - 10, OY, 0); place(room, C, OX + 20, OY + 20, 0); place(room, D, OX + 150, OY + 40, 0); place(room, E, OX + 150, OY - 40, 0);
    setOf(room, A, 1); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, sec(TYRANNY.charge) + sec(1));
    assert(A.chan && A.chan.k === TYRANNY, '升空');
    const ws = ev(A, 'ws');
    const each = [B, C, D, E].map((q) => hitsOn(A, q.id, (e) => e[2] === A.id && e[7] === W.weaponConfig.charSkillWs2[2]));
    assert(ws.length >= 2 && ws[0][3].length === TYRANNY.whips * 3, '每輪 ' + TYRANNY.whips + ' 條');
    assert(each.every((h) => h.length === ws.length && h.every((e) => e[3] === dealt(TYRANNY.damage))), '四個人每一輪都被抽到：' + each.map((h) => h.length) + '（' + ws.length + ' 輪）');
    run(room, sec(TYRANNY.duration));
    return ws.length + ' 輪，四個人每輪各一鞭 ' + dealt(TYRANNY.damage);
  });
  await test('蓄力和升空的時候不能飛、不能換技能組、不能攻擊；死掉就結束', () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX + 100, OY, 0); farAway(B, C, D, E); setOf(room, A, 1); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL, 1); run(room, sec(LASH.charge) + 2);
    tap(room, A, IN.FLY, 1); tap(room, A, IN.SWAP, 1); tap(room, A, IN.FIRE, 2);
    assert(A.chan && !A.air && A.gi === 1 && !A.swing, '升空中');
    A.udAt = room.time + 99; strike(room, A, E, 9999); room.broadcast();
    assert(!A.alive && !A.chan && ev(A, 'cs', (e) => e[2] === 2 && e[5] === LASH.uid && e[6] === 1).length === 1, '死掉就結束');
    revive(room, A);
    return '升空中都不行';
  });

  // ================================================================== 遇到狼之時刻（V0.9.2）：接在狼之時刻後面時定的幾條
  group('遇到狼之時刻（V0.9.2）');
  const WF = CH.get('wolf'), RL = WF.rally, MUTE = WF.skills[1], ASSAULT = WF.skills[2];
  await test('處決遇到「' + RL.name + '」：算一次致命傷害，這一條命還沒用掉就不會死（無敵期間釘不住）；用掉了照樣處決', () => {
    [A, B, C, D, E].forEach((q) => revive(room, q));
    become(room, B, 'wolf');
    place(room, A, OX, OY, 0); place(room, B, OX + 120, OY, 0); farAway(C, D, E); run(room, 1);
    A.ivAt = 0; clearAll(room);
    room.debug(A, { cmd: 'monarch', hv: HV.max }); run(room, sec(0.3));
    assert(B.pin, '釘住了狼之時刻');
    run(room, sec(IV.time));
    assert(B.alive && B.ry === 1 && B.hp === Math.max(1, Math.round(B.maxHp * RL.heal)) && room.time < B.wuUntil, '沒死：生命 ' + B.hp + '、用掉 ' + B.ry + ' 次');
    assert(ev(A, 'iv', (e) => e[2] === 3 && e[3] === B.id).length === 1 && ev(A, 'ry', (e) => e[1] === B.id).length === 1 && !B.thrallNext, '事件：沒死成、熱身完畢發動；不會倒戈');
    room.debug(A, { cmd: 'monarch', hv: HV.max }); A.ivAt = 0; run(room, sec(RL.invuln) - 6);
    assert(!B.pin && A.hv === HV.max, '無敵的那 ' + RL.invuln + ' 秒釘不住，層數留著');
    run(room, sec(0.6) + sec(IV.time) + 4);
    assert(!B.alive && ev(A, 'iv', (e) => e[2] === 2 && e[3] === B.id).length === 1, '用掉之後照樣處決');
    room.debug(A, { cmd: 'monarch', hv: 0 });                // 收拾：不讓乙變成眷屬，換回測試用的厚血角色
    room.debug(B, { cmd: 'thrall', lord: 0 }); revive(room, B); become(room, B, 't_tank92');
    return '第一次回到 ' + Math.round(WF.stats.hp * RL.heal) + ' 生命；第二次被處決';
  });
  await test('狼之時刻的無視防禦不穿過溢血護盾（護甲照樣無視）；' + ASSAULT.name + '選不到升空中的君王；' + MUTE.name + '打斷蓄力、飛不起來', () => {
    [A, B, C, D, E].forEach((q) => revive(room, q));
    become(room, B, 'wolf');
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 160, OY, Math.PI); farAway(C, D, E); run(room, 1);
    room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'cd0' });
    A.hp = A.maxHp; A.armor = 50; room.debug(A, { cmd: 'monarch', ov: 100 });
    strike(room, A, B, 30, { kind: 'melee' });
    assert(A.armor === 50 && A.ov === 70 && A.hp === A.maxHp, '護甲 ' + A.armor + '（沒被扣）、護盾 ' + A.ov + '（擋下 30）、生命 ' + A.hp);
    A.armor = 0;
    setOf(room, A, 1); clearAll(room);
    tap(room, A, IN.SKILL, 1); run(room, sec(LASH.charge) + 2);
    assert(A.chan, '升空了');
    B.in.aim = Math.PI; B.in.d = 60; tap(room, B, IN.SKILL3, 1);
    assert(!B.fs && !B.air && ev(B, 'cs', (e) => e[1] === B.id && e[2] === 6).length === 1, ASSAULT.name + '選不到升空中的人');
    farAway(B); run(room, sec(LASH.duration) + 5);
    assert(!A.chan, '降落');
    room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'cd0' });
    place(room, A, OX + 100, OY, 0); place(room, B, OX + 160, OY, Math.PI); setOf(room, A, 1); run(room, 1); clearAll(room);
    tap(room, A, IN.SKILL, 1); run(room, sec(1));
    assert(A.hw, '蓄力中');
    tap(room, B, IN.SKILL2, 1); run(room, 2);
    assert(!A.hw && A.mute && !A.chan, '蓄力被打斷');
    near(Math.max(0, A.ccd[LASH.cdUid] - room.time), LASH.cancelCooldown, 0.3, '取消的冷卻');
    tap(room, A, IN.FLY, 2);
    assert(!A.air, '被震懾：飛不起來');
    A.mute = null; become(room, B, 't_tank92'); setOf(room, A, 0); room.debug(A, { cmd: 'cd0' });
    return '護盾擋下 30；' + ASSAULT.name + '沒有目標；蓄力被' + MUTE.name + '打斷';
  });

  // ================================================================== 喪屍模式與其他角色
  group('喪屍模式、其他角色不受影響');
  await test('喪屍模式（沒有敵方玩家）：血之冊封改成處決最近的一隻喪屍，不會倒戈；隊友不會被選中', () => {
    const zr = new Room('z', { mode: 'zombie', map: 'base', testHooks: true, critMode: 'off', maxPlayers: 8 });
    const P = join(zr, '王'), Q = join(zr, '乙');
    zr.debug(P, { cmd: 'char', id: 'sovereign' });
    run(zr, 2); zr.debug(P, { cmd: 'zfreeze', on: true });
    zr.debug(Q, { cmd: 'tp', x: P.x + 30, y: P.y });
    const zz = zr.debug(P, { cmd: 'zspawn', x: P.x + 80, y: P.y, kind: 'zombie' });
    const zm = zr.byId.get(zz.id);
    zr.debug(P, { cmd: 'monarch', hv: HV.max }); run(zr, sec(0.3));
    assert(zm.pin && !Q.pin, '釘住喪屍、不是隊友');
    run(zr, sec(IV.time) + 2);
    assert(!zm.alive && !zm.thrallNext && ev(P, 'iv', (e) => e[2] === 2 && e[6] === 0).length === 1, '處決、不倒戈');
    return '處決喪屍';
  });
  await test('沒有這些被動的角色完全照舊：沒有護盾、血跡、層數；吸血鬼的飛行落地事件沒有多出血爆；一般人互為敵人', () => {
    const r3 = mkRoom({ map: 'base' });
    const P = join(r3, '甲'), Q = join(r3, '乙');
    r3.debug(P, { cmd: 'char', id: 'vampire' }); r3.debug(Q, { cmd: 'char', id: 't_tank92' });
    r3.debug(P, { cmd: 'kit', w: null }); r3.debug(Q, { cmd: 'kit', w: null });
    place(r3, P, OX, OY, 0); place(r3, Q, OX + 16, OY, 0); run(r3, 1);
    r3.debug(P, { cmd: 'blood', n: 10 });
    P.in.bits = IN.FIRE; run(r3, sec(1)); P.in.bits = 0;
    assert(hitsOn(P, Q.id).length > 0 && r3.stains.length === 0 && !r3.anyHarvest, '沒有血跡');
    assert(P.ov === 0 && P.hv === 0 && !P.fu && P.snap.me.ov === undefined && P.snap.me.hv === undefined && P.snap.me.ud === undefined, '沒有護盾和層數');
    P.hp = P.maxHp; const g = r3.heal(P, 50);
    assert(g.ov === 0 && P.ov === 0, '滿血回復不會變成護盾');
    P.evs.length = 0; P.in.d = 80; tap(r3, P, IN.FLY, 1); run(r3, sec(0.6));
    const land = ev(P, 'fy', (e) => e[2] === 2);
    assert(land.length === 1 && land[0].length === 5, '吸血鬼的落地事件照舊：' + JSON.stringify(land));
    assert(!r3.ally(P, Q), '互為敵人');
    return '照舊';
  });

  // ================================================================== 電腦操作（之後 Boss 會用到）
  group('電腦操作');
  await test('電腦操作的血宴君王：兩把武器都會用、會飛過去、兩套技能都會放、會換技能組', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) }), t2 = join(r, '靶二', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'sovereign' }, { testChars: true }) });
    bp.socket = null; bp.bot = true;
    assert(bp.chr.id === 'sovereign', '電腦拿到血宴君王：' + bp.chr.id);
    let seed = 31; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const ln = H.finder(r.map).lane(330);
    const step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); brain.tick(); r.onInput(t, [++t.in.seq, 0, Math.PI, 0]); r.onInput(t2, [++t2.in.seq, 0, Math.PI, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); } };
    const pin = (p, x, y) => { if (p.grabbedBy || p.pin) return; p.x = x; p.y = y; p.kvx = 0; p.kvy = 0; p.hp = p.maxHp; p.invulnUntil = 0; p.stunUntil = 0; p.grabImmuneUntil = 0; };
    for (const p of [bp, t, t2]) r.debug(p, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 50, y: ln.y });
    const hold = (d) => () => {
      if (!t.alive) { t.respawnAt = 0; } if (!t2.alive) { t2.respawnAt = 0; }
      pin(t, ln.x + 50 + d, ln.y - 8); pin(t2, ln.x + 50 + d + 15, ln.y + 8); bp.hp = bp.maxHp; bp.hv = Math.min(bp.hv, 10); bp.ivAt = r.time + 999;      // 這一項不測血之冊封（前面測過）：靶被冊封成眷屬就變成隊友，電腦會沒有對手
      if (!bp.fs && !bp.pn && !bp.air && (Math.abs(bp.x - (ln.x + 50)) > 60 || Math.abs(bp.y - ln.y) > 12)) { bp.x = ln.x + 50; bp.y = ln.y; }
    };
    step(sec(25), hold(150)); step(sec(45), hold(70)); step(sec(20), hold(26));
    const cast = new Set(evs.filter((e) => e[0] === 'cs' && (e[2] === 1 || e[2] === 5)).map((e) => e[5]));
    const shots = evs.filter((e) => e[0] === 'shot' && e[2] === WI.clotspear).length, swings = evs.filter((e) => e[0] === 'sw' && e[2] === WI.kingsblade).length;
    const swaps = evs.filter((e) => e[0] === 'st').length, flies = evs.filter((e) => e[0] === 'fy' && e[2] === 1).length;
    assert(shots >= 3 && swings >= 3, '兩把武器都要用：矛 ' + shots + '、劍 ' + swings);
    assert(flies >= 1, '要飛：' + flies);
    assert(swaps >= 1, '要換技能組：' + swaps);
    assert(S0.some((k) => cast.has(k.uid)) && S1.some((k) => cast.has(k.uid)) && cast.size >= 4, '兩套都要放過、至少四種：' + JSON.stringify(Array.from(cast)));
    return '擲矛 ' + shots + '、揮劍 ' + swings + '、飛 ' + flies + ' 次、換技能組 ' + swaps + ' 次、放過 ' + cast.size + ' 種技能';
  });

  finish();
})();
