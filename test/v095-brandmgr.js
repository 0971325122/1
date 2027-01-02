'use strict';
/*
 * PIXEL ARENA - 測試用角色「品牌經理」（V0.9.5）的測試
 *
 * 和 test/v092-wolf.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 brandmgr、shared/weapons.js 的 maul），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:brandmgr
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const Knight = require('../public/js/knight.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout, ACT } = W;
const WC = W.weaponConfig, WI = WC.index;
const TICK = CFG.TICK_RATE, FL = CFG.FL, PR = CFG.PLAYER_R, DT = CFG.DT;
const BM = CH.get('brandmgr');
const MAUL = WEAPONS[WI.maul], SLAM = MAUL.slam;
const DM = BM.domain, OA = BM.oath;
const SK1 = CH.skillsFor(BM, null, 0);                 // V0.10.1：原本的三招變成第一套技能組（按 X 換第二套，見 test/v101-brandmgr.js）
const QK = SK1[0], EK = SK1[1], CK = SK1[2], XK = CK.evolve;
const mult = (n) => 1 + 0.2 * n;                       // 神域 n 層的倍率（每一層 +20%）

CH.define({ id: 't_tank94', name: '測試厚血', stats: { hp: 2000 }, weapons: ['bat'] });
CH.define({ id: 't_thin94', name: '測試薄血', stats: { hp: 20 }, weapons: ['bat'] });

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
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0;
  p.bits = 0;                                          // 伺服器那邊也當作按鍵都放開了（不然接著按同一個鍵不算「剛按下」）
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === (id || p.id)) : null);
const st = (room, p) => room.debug(p, { cmd: 'state' });
// a 現在打不打得到 q（照近戰判定的那一套找：滯空中、隊友都找不到）
function targetable(room, a, q) { let found = false; room.meleeArc(a, Math.atan2(q.y - a.y, q.x - a.x), 5000, 360, new Set(), 0, (t) => { if (t === q) found = true; }); return found; }
const cs = (p, ph, uid) => ev(p, 'cs', (e) => e[1] === p.id && e[2] === ph && (uid === undefined || e[5] === uid));

(async () => {
  console.log('PIXEL ARENA 測試用角色「品牌經理」測試');

  const room = mkRoom({ map: 'base' });           // 基地：有一塊 320 × 100 的空地，也有薄掩體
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
  const farAway = (...ps) => ps.forEach((p, i) => place(room, p, far.x, far.y, 0));
  const as = (p, id) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); };
  const tank = (...ps) => ps.forEach((p) => as(p, 't_tank94'));
  as(A, 'brandmgr');
  tank(B, C, D);
  run(room, 2);
  // 把經理放好：預設 1 層神域、25 層加護（reset 會回到剛出生的層數）；n、ob 可以另外指定
  const setA = (x, y, aim, n, ob) => {
    place(room, A, x, y, aim);
    if (n !== undefined) room.debug(A, { cmd: 'domain', n, full: true });
    if (ob !== undefined) room.debug(A, { cmd: 'oath', n: ob });
    clearAll(room);
  };
  const nailHits = (vid) => hitsOn(A, vid, (e) => e[7] === WC.nailW);

  // ================================================================== 設定檔與開關
  group('設定檔與開關');
  await test('品牌經理是測試用角色：加在清單最後（編號 11，排在血宴君王後面），預設不出現、不能放進配置；打開開關才選得到', () => {
    assert(BM.idx === 11 && CH.list.slice(12).every((c) => c.npc || c.id === 'dullahan' || c.id === 'succubus' || c.id === 'marksman' || c.id === 'skinwalker' || c.id === 'serpent' || c.id === 'yulefiend' || c.id === 'miko' || c.id === 'fortuna' || c.id === 'priest' || c.id === 'phantom' || c.id === 'goliath' || c.id === 'conductor' || c.id === 'paragon' || c.id === 'banshee' || c.id === 'happyrose' || c.id === 'lindworm' || c.id === 'hound' || c.id === 'lunarknight' || c.id === 'imperial' || c.id === 'ruyi' || c.id === 'damagecontrol' || c.id.indexOf('t_') === 0 || c.id.indexOf('st_') === 0 || c.idx >= CH.list.length - 2) && CH.at(BM.idx) === BM && CH.at(10).id === 'sovereign', '編號：' + BM.idx + '（清單 ' + CH.list.length + '；後面是 V0.10 的 Boss 和小怪、V0.11 的杜拉罕、V0.12 的魅魔、V0.16 的魔彈射手、V0.17 的皮行者、V0.19 的環繞世界之蛇、最後兩個是這個測試自己加的）');
    assert(['default', 'blade', 'vampire', 'wendigo', 'lich', 'zombie', 'infected', 'carrion', 'scavenger', 'wolf', 'sovereign', 'brandmgr'].every((id, i) => CH.at(i).id === id), '清單的順序不能動');
    assert(WI.maul === 56 && WC.nailW === 57 && WC.severW === 58, "武器代號：" + [WI.maul, WC.nailW, WC.severW]);
    assert(BM.test === true && BM.name === '品牌經理' && !BM.npc && !BM.retired, '測試用：' + JSON.stringify([BM.test, BM.name]));
    assert(CH.testEnabled === false && !CH.visible().some((c) => c.id === 'brandmgr') && !CH.allowed('brandmgr'), '開關預設關閉');
    assert(Loadout.normalize({ c: 'brandmgr' }).c !== 'brandmgr', '沒開開關：配置裡的品牌經理被換掉');
    assert(Loadout.normalize({ c: 'brandmgr' }, { testChars: true }).c === 'brandmgr', '開了開關：可以放進配置');
    assert(CH.visible(true).some((c) => c.id === 'brandmgr'), '開了開關：選單裡有');
    return '清單第 ' + BM.idx + ' 個，預設關閉';
  });
  await test('數值照需求：生命 300、移速 +30%；專屬武器巨錘（沒打中就砸地）；施放技能會打出名字', () => {
    assert(BM.stats.hp === 300, '生命：' + BM.stats.hp);
    near(BM.stats.speed / CH.base.speed, 1.3, 1e-9, '移速倍率');
    assert(BM.weapons.length === 1 && BM.weapons[0] === 'maul' && MAUL.type === 'melee' && MAUL.charOnly === 'brandmgr', '武器：' + JSON.stringify(BM.weapons));
    assert(SLAM && SLAM.range > 0 && SLAM.width > 0 && SLAM.speed > 0 && SLAM.damage > 0, '巨錘的 slam：' + JSON.stringify(SLAM));
    assert(BM.announce === true, 'announce');
    assert(BM.look.knight === true && BM.look.glow && BM.look.accent, '外觀：' + JSON.stringify(BM.look));
    let threw = false;
    try { CH.define({ id: 't_thief94', name: '偷錘的', weapons: ['maul'] }, W.weaponConfig.checkChar); } catch (e) { threw = true; }
    return '生命 300、移速 ×1.3、巨錘（砸地衝擊波 ' + SLAM.range + ' px）';
  });
  await test('兩個被動照需求：保存的使命（出生 1 層、擊殺 +1、最多 3、五項各 +20%）；黑之誓約（出生 25 層、每 10 層追擊一次、最多 100）', () => {
    assert(DM && DM.name === '保存的使命' && DM.stack === '保存神域', '名稱：' + JSON.stringify(DM && [DM.name, DM.stack]));
    assert(DM.start === 1 && DM.kill === 1 && DM.max === 3, '層數：' + JSON.stringify([DM.start, DM.kill, DM.max]));
    for (const f of ['damage', 'attackSpeed', 'move', 'hp', 'range']) near(DM[f], 0.2, 1e-9, '每層的 ' + f);
    assert(OA && OA.name === '黑之誓約' && OA.stack === '漆黑之神的加護', '名稱：' + JSON.stringify(OA && [OA.name, OA.stack]));
    assert(OA.start === 25 && OA.max === 100 && OA.per === 10, '層數：' + JSON.stringify([OA.start, OA.max, OA.per]));
    assert(CH.pursuits(OA, 25) === 2 && CH.pursuits(OA, 50) === 5 && CH.pursuits(OA, 99) === 9 && CH.pursuits(OA, 100) === 10 && CH.pursuits(OA, 9) === 0, '追擊次數');
    const m3 = CH.domainMods(DM, 3);
    near(m3.damage, 1.6, 1e-9, '3 層的傷害倍率'); near(CH.domainMods(DM, 0).hp, 1, 1e-9, '0 層');
    return '兩個被動的數字都對';
  });
  await test('技能照需求：Q 審判！、E 釘啊，伸長吧、C 神之旨意及價值與吾等同在；C 的強化版在 3 層時取代、共用冷卻、每次 +25 層', () => {
    assert(QK.kind === 'verdict' && QK.name === '審判！' && QK.key === 'Q', 'Q：' + QK.name);
    assert(EK.kind === 'impale' && EK.name === '釘啊，伸長吧' && EK.key === 'E', 'E：' + EK.name);
    assert(CK.kind === 'crusade' && CK.name === '神之旨意及價值與吾等同在' && CK.key === 'C', 'C：' + CK.name);
    assert(XK && XK.kind === 'sever' && XK.name === '幾度揮落，吾將斷絕汝之誕生' && CK.evolveAt === 3, '強化 C：' + (XK && XK.name) + ' at ' + CK.evolveAt);
    assert(XK.cdUid === CK.uid && XK.uid !== CK.uid && BM.allSkills[XK.uid] === XK && XK.slot === 2, '強化版的 uid ' + XK.uid + '、冷卻記在 ' + XK.cdUid);
    assert(XK.oathGain === 25 && XK.hasPin && XK.hasLeap && !CK.hasPin && !CK.hasLeap, '強化版多的兩段');
    assert(CH.evolveOf(BM, CK, 2) === CK && CH.evolveOf(BM, CK, 3) === XK, 'evolveOf');
    assert(W.slotSkills(BM, null, null, 0, 3)[2].k === XK && W.slotSkills(BM, null, null, 0, 1)[2].k === CK, 'slotSkills 照層數換');
    assert(XK.slamRadius > EK.slamRadius && XK.slamDamage > EK.slamDamage, '強化版的落地比 E 的大');
    return 'Q / E / C 加一個強化版（uid ' + XK.uid + '）';
  });
  await test('用掉的代號都是自己的：武器 ' + WI.maul + '／' + WC.nailW + '／' + WC.severW + '、動作 ' + ACT.DECREE + '／' + ACT.CRUSADE + '／' + ACT.VAULT + '；角色狀態的位元不和別人撞', () => {
    assert(WEAPONS[WC.nailW].id === 'nail_pursuit' && WEAPONS[WC.severW].ofKind === 'sever' && WEAPONS[WC.severW].slot === 2, '事件代號');
    const acts = Object.keys(ACT).map((k) => ACT[k]);
    assert(new Set(acts).size === acts.length, '動作代號重複：' + JSON.stringify(ACT));
    const bits = CH.brandBits(true, 3, 10);
    assert((bits & 0xFFFFF) === 0 && bits > 0, '位元從第 20 位起：' + bits.toString(2));
    assert(CH.nailedOfBits(bits) && CH.domainOfBits(BM, bits) === 3 && CH.oathOfBits(BM, bits) === 10, '讀回來');
    assert(CH.domainOfBits(CH.get('wendigo'), bits) === 0 && CH.oathOfBits(CH.get('wendigo'), bits) === 0 && CH.nailedOfBits(bits), '沒有這兩個被動的角色只看得到「被釘住」');
    assert(CH.hungerOfBits(CH.get('wendigo'), bits | (2 << CH.hungerShift)) === 2 && CH.setOfBits(CH.get('lich'), bits) === 0, '不影響別的角色原本的位元');
    return '沒有撞到';
  });

  // ================================================================== 被動「保存的使命」
  group('被動「保存的使命」');
  await test('每次出生有 1 層保存神域：生命上限 300 → 360、滿血；快照送層數；死亡後重置、重生又是 1 層', () => {
    setA(OX, OY, 0, 3, 100);
    assert(A.gd === 3 && A.maxHp === Math.round(300 * mult(3)), '先疊到 3 層：' + A.gd + '／' + A.maxHp);
    room.kill(A, null, { w: 0, dir: 0 });
    assert(A.gd === 0 && A.ob === 0, '死亡後重置：' + A.gd + '／' + A.ob);
    A.respawnAt = 0; run(room, 2);
    assert(A.alive && A.gd === 1 && A.ob === 25, '重生：' + A.gd + ' 層神域、' + A.ob + ' 層加護');
    assert(A.maxHp === 360 && A.hp === 360, '生命：' + A.hp + '／' + A.maxHp);
    assert(A.snap.me.gd === 1 && A.snap.me.ob === 25 && A.snap.me.mh === 360, '快照：' + JSON.stringify([A.snap.me.gd, A.snap.me.ob, A.snap.me.mh]));
    const bits = rowOf(B, A.id) ? rowOf(B, A.id)[8] : rowOf(A)[8];
    assert(CH.domainOfBits(BM, rowOf(A)[8]) === 1 && CH.oathOfBits(BM, rowOf(A)[8]) === 2, '角色狀態：' + rowOf(A)[8]);
    return '出生 1 層、360 生命；死亡歸零';
  });
  await test('每擊殺一名敵人 +1 層（最多 3 層）：生命上限提高的那一刻現有生命也加上同樣的量', () => {
    setA(OX, OY, 0);
    A.hp = 200;
    const kills = [];
    for (let i = 0; i < 3; i++) {
      as(B, 't_thin94'); place(room, B, OX + 26, OY, Math.PI);
      tap(room, A, IN.FIRE); run(room, sec(MAUL.windup + MAUL.active) + 3);
      kills.push([A.gd, A.maxHp, A.hp]);
      run(room, sec(1));
    }
    tank(B);
    assert(kills[0][0] === 2 && kills[1][0] === 3 && kills[2][0] === 3, '層數：' + JSON.stringify(kills));
    assert(kills[0][1] === 420 && kills[1][1] === 480 && kills[2][1] === 480, '生命上限：' + JSON.stringify(kills));
    assert(kills[0][2] === 260 && kills[1][2] === 320 && kills[2][2] === 320, '現有生命跟著加：' + JSON.stringify(kills));
    const g = ev(A, 'gd', (e) => e[1] === A.id);
    assert(g.length === 2 && g[0][2] === 2 && g[0][3] === 1 && g[0][4] === 2 && g[1][2] === 3, 'gd 事件：' + JSON.stringify(g));
    return '1 → 2 → 3 層，第三次擊殺不再加';
  });
  await test('每一層：傷害 +20%（普攻 ' + MAUL.damage + ' → ' + [1, 2, 3].map((n) => Math.round(MAUL.damage * mult(n))).join('／') + '）', () => {
    const got = [];
    for (let n = 0; n <= 3; n++) {
      setA(OX, OY, 0, n, 0); place(room, B, OX + 24, OY, Math.PI); clearAll(room);
      tap(room, A, IN.FIRE); run(room, sec(0.6));
      const h = hitsOn(A, B.id, (e) => e[7] === WI.maul);
      assert(h.length === 1, n + ' 層：打中 ' + h.length + ' 下');
      got.push(h[0][3]);
    }
    for (let n = 0; n <= 3; n++) assert(got[n] === Math.round(MAUL.damage * mult(n)), '傷害：' + JSON.stringify(got));
    return got.join('／');
  });
  await test('每一層：攻擊速度 +20%（兩次揮擊的間隔 ÷ 1.2／1.4／1.6）', () => {
    const gaps = [];
    for (const n of [0, 1, 3]) {
      setA(OX, OY, 0, n, 0); farAway(B, C, D); clearAll(room);
      A.in.bits = IN.FIRE;
      const at = [];
      run(room, sec(MAUL.cooldown * 3.2), () => { const s = ev(A, 'sw'); if (s.length > at.length) at.push(room.time); });
      A.in.bits = 0;
      assert(at.length >= 3, n + ' 層：揮了 ' + at.length + ' 下');
      gaps.push((at[at.length - 1] - at[0]) / (at.length - 1));
    }
    near(gaps[0], MAUL.cooldown, DT + 0.01, '0 層的間隔');
    near(gaps[1], MAUL.cooldown / 1.2, DT + 0.01, '1 層的間隔');
    near(gaps[2], MAUL.cooldown / 1.6, DT + 0.01, '3 層的間隔');
    return gaps.map((g) => g.toFixed(2)).join('／') + ' 秒';
  });
  await test('每一層：移動速度 +20%', () => {
    const dist = [];
    for (const n of [0, 1, 3]) {
      setA(OX, OY, 0, n, 0); farAway(B, C, D);
      const x0 = A.x;
      A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
      dist.push(A.x - x0);
    }
    near(dist[0], BM.stats.speed, 4, '0 層 1 秒走的距離');
    near(dist[1] / dist[0], 1.2, 0.03, '1 層的倍率'); near(dist[2] / dist[0], 1.6, 0.03, '3 層的倍率');
    return dist.map((d) => Math.round(d)).join('／') + ' px/秒';
  });
  await test('每一層：攻擊範圍 +20%（巨錘打得到的距離、砸地衝擊波的長度）', () => {
    const reach0 = MAUL.range + PR, mid = MAUL.range * 1.3 + PR;       // 0 層打不到、3 層打得到的距離
    setA(OX, OY, 0, 0, 0); place(room, B, OX + mid, OY, Math.PI); farAway(C, D); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(MAUL.windup + MAUL.active) + 1);
    assert(hitsOn(A, B.id, (e) => e[7] === WI.maul && e[3] === MAUL.damage).length === 0, '0 層：' + Math.round(mid) + ' px 揮不到（> ' + reach0 + '）');
    const sq0 = ev(A, 'sq');
    assert(sq0.length === 1 && sq0[0][5] === SLAM.range, '0 層的衝擊波長度：' + JSON.stringify(sq0));
    run(room, sec(1));
    setA(OX, OY, 0, 3, 0); place(room, B, OX + mid, OY, Math.PI); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(MAUL.windup + MAUL.active) + 1);
    assert(hitsOn(A, B.id, (e) => e[7] === WI.maul).length === 1 && ev(A, 'sq').length === 0, '3 層：揮得到，不砸地');
    setA(OX, OY, 0, 3, 0); farAway(B); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(MAUL.windup + MAUL.active) + 1);
    const sq3 = ev(A, 'sq');
    assert(sq3.length === 1 && sq3[0][5] === Math.round(SLAM.range * 1.6), '3 層的衝擊波長度：' + JSON.stringify(sq3));
    return '揮擊 ' + MAUL.range + ' → ' + Math.round(MAUL.range * 1.6) + ' px；衝擊波 ' + SLAM.range + ' → ' + Math.round(SLAM.range * 1.6) + ' px';
  });
  await test('3 層時 C 換成強化版（2 層還是原本的）；死亡後換回來', () => {
    setA(OX, OY, 0, 2);
    assert(st(room, A).csn[2] === CK.name, '2 層：' + st(room, A).csn[2]);
    room.debug(A, { cmd: 'domain', n: 3 });
    assert(st(room, A).csn[2] === XK.name && room.cOf(A)[2] === XK, '3 層：' + st(room, A).csn[2]);
    room.kill(A, null, { w: 0, dir: 0 }); A.respawnAt = 0; run(room, 2);
    assert(st(room, A).csn[2] === CK.name, '重生後：' + st(room, A).csn[2]);
    return CK.name + ' ⇄ ' + XK.name;
  });

  // ================================================================== 被動「黑之誓約」
  group('被動「黑之誓約」');
  await test('25 層 → 每一次普攻追加 2 次釘子追擊：命中後 ' + OA.delay + ' 秒第一根、每 ' + OA.interval + ' 秒一根，每根 ' + OA.damage + ' × 神域倍率', () => {
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 24, OY, Math.PI); farAway(C, D); clearAll(room);
    let hitAt = -1; const nailAt = [];
    tap(room, A, IN.FIRE);
    run(room, sec(1.2), () => {
      if (hitAt < 0 && hitsOn(A, B.id, (e) => e[7] === WI.maul).length) hitAt = room.time;
      const n = nailHits(B.id).length; while (nailAt.length < n) nailAt.push(room.time);
    });
    const nl = ev(A, 'nl');
    assert(nl.length === 1 && nl[0][1] === A.id && nl[0][2] === B.id && nl[0][3] === 2, 'nl 事件：' + JSON.stringify(nl));
    const nh = nailHits(B.id);
    assert(nh.length === 2 && nh.every((e) => e[3] === Math.round(OA.damage * mult(1)) && e[8] === 1), '釘子的傷害：' + JSON.stringify(nh.map((e) => e[3])));
    near(nailAt[0] - hitAt, OA.delay, DT * 1.5, '第一根的時間'); near(nailAt[1] - nailAt[0], OA.interval, DT * 1.5, '兩根的間隔');
    return '2 根，各 ' + nh[0][3] + ' 傷害';
  });
  await test('普攻每一次都觸發；一次揮擊打到兩個人只追一個', () => {
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 24, OY - 6, Math.PI); place(room, C, OX + 24, OY + 6, Math.PI); farAway(D); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(MAUL.cooldown / 1.2 * 2.6 + 0.8)); A.in.bits = 0; run(room, sec(1));
    const swings = ev(A, 'sw').length, nl = ev(A, 'nl');
    assert(swings >= 3 && nl.length === swings, '揮 ' + swings + ' 下、追擊 ' + nl.length + ' 次');
    assert(hitsOn(A, B.id, (e) => e[7] === WI.maul).length === swings && hitsOn(A, C.id, (e) => e[7] === WI.maul).length === swings, '每一下兩個人都打到');
    assert(nailHits(B.id).length + nailHits(C.id).length === swings * 2, '釘子一共 ' + (nailHits(B.id).length + nailHits(C.id).length) + ' 根');
    return swings + ' 次揮擊 → ' + swings + ' 次追擊';
  });
  await test('層數越高追擊越多（50 層 5 次、100 層 10 次，最多 100 層）；背後浮著幾根釘子在角色狀態裡', () => {
    const got = [];
    for (const n of [0, 9, 50, 100, 140]) {
      setA(OX, OY, 0, 1, n); place(room, B, OX + 24, OY, Math.PI); farAway(C, D); clearAll(room);
      tap(room, A, IN.FIRE); run(room, sec(1.6));
      got.push([A.ob, nailHits(B.id).length, CH.oathOfBits(BM, rowOf(A)[8])]);
    }
    assert(JSON.stringify(got) === JSON.stringify([[0, 0, 0], [9, 0, 0], [50, 5, 5], [100, 10, 10], [100, 10, 10]]), '層數／釘子／位元：' + JSON.stringify(got));
    return '0／0／5／10／10 根';
  });
  await test('釘子從空中釘下去：正面舉盾擋不住、不擊退；目標跑到 ' + OA.leash + ' px 外就落空；主人死了剩下的釘子就散了', () => {
    as(B, 'wendigo');
    setA(OX, OY, 0, 1, 50); place(room, B, OX + 24, OY, Math.PI); farAway(C, D);
    B.in.bits = IN.ALT; run(room, 3); clearAll(room);
    assert(B.blocking, '溫迪戈舉著盾');
    room.oathChase(A, B, { chased: false }, room.time);
    const x0 = B.x; run(room, sec(1));
    assert(nailHits(B.id).length === 5 && nailHits(B.id).every((e) => e[8] === 1), '舉盾：' + JSON.stringify(nailHits(B.id).map((e) => [e[3], e[8]])));
    near(B.x, x0, 0.5, '不擊退');
    B.in.bits = 0; tank(B);
    setA(OX, OY, 0, 1, 50); place(room, B, OX + 24, OY, Math.PI); clearAll(room);
    room.oathChase(A, B, { chased: false }, room.time);
    room.debug(B, { cmd: 'tp', x: far.x, y: far.y }); run(room, sec(1));
    assert(nailHits(B.id).length === 0, '跑太遠：' + nailHits(B.id).length + ' 根');
    setA(OX, OY, 0, 1, 100); place(room, B, OX + 24, OY, Math.PI); clearAll(room);
    room.oathChase(A, B, { chased: false }, room.time);
    run(room, sec(OA.delay + OA.interval * 2.5));
    const before = nailHits(B.id).length;
    room.kill(A, null, { w: 0, dir: 0 }); run(room, sec(1));
    assert(before >= 2 && before < 10 && nailHits(B.id).length === before, '主人死了：' + before + ' → ' + nailHits(B.id).length);
    A.respawnAt = 0; run(room, 2);
    return '盾擋不住；太遠、主人死了就沒了';
  });

  // ================================================================== 巨錘
  group('巨錘');
  await test('揮擊打中人：不砸地', () => {
    setA(OX, OY, 0, 1, 0); place(room, B, OX + 24, OY, Math.PI); farAway(C, D); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(0.8));
    assert(hitsOn(A, B.id).length === 1 && ev(A, 'sq').length === 0 && st(room, A).rifts.length === 0, '打中了還砸地：' + ev(A, 'sq').length);
    return '沒有衝擊波';
  });
  await test('揮擊沒打中人：砸在地上，衝擊波沿著揮擊方向往前延伸，路徑上的敵人各受一次 ' + SLAM.damage + ' × 神域倍率，路徑外的沒事', () => {
    const reach = MAUL.range * mult(1), len = SLAM.range * mult(1);
    setA(OX, OY, 0, 1, 0);
    place(room, B, OX + reach + len * 0.4, OY, Math.PI);                 // 路徑上
    place(room, C, OX + reach + len * 0.8, OY + 4, Math.PI);             // 路徑上、遠一點
    place(room, D, OX + reach + len * 0.5, OY + SLAM.width / 2 + PR + 8, Math.PI);      // 路徑旁邊
    clearAll(room);
    let tb = -1, tc = -1;
    tap(room, A, IN.FIRE);
    run(room, sec(1), () => { if (tb < 0 && hitsOn(A, B.id).length) tb = room.time; if (tc < 0 && hitsOn(A, C.id).length) tc = room.time; });
    const sq = ev(A, 'sq');
    assert(sq.length === 1 && sq[0][1] === A.id, 'sq 事件：' + JSON.stringify(sq));
    near(sq[0][2], OX + reach, 1.5, '起點 x'); near(sq[0][3], OY, 1, '起點 y'); near(sq[0][4], 0, 0.01, '方向');
    assert(sq[0][5] === Math.round(len) && sq[0][6] === SLAM.speed && sq[0][7] === SLAM.width, '長度、速度、寬度：' + JSON.stringify(sq[0]));
    const want = Math.round(SLAM.damage * mult(1));
    assert(hitsOn(A, B.id).length === 1 && hitsOn(A, B.id)[0][3] === want && hitsOn(A, B.id)[0][7] === WI.maul, '路徑上的乙：' + JSON.stringify(hitsOn(A, B.id)));
    assert(hitsOn(A, C.id).length === 1 && hitsOn(A, C.id)[0][3] === want, '路徑上的丙：' + JSON.stringify(hitsOn(A, C.id)));
    assert(hitsOn(A, D.id).length === 0, '路徑旁邊的丁不該受傷');
    assert(tc > tb, '衝擊波是跑過去的：近的先中（' + tb.toFixed(2) + ' < ' + tc.toFixed(2) + '）');
    return '乙、丙各 ' + want + '，丁沒事';
  });
  await test('牆擋得住衝擊波；衝擊波打到人也觸發釘子追擊（同一次揮擊只一次）', () => {
    const tw = Fd.thinWall(70), wx = tw.r.x, cy = tw.cy;
    setA(wx - 50, cy, 0, 1, 25); place(room, B, wx + tw.r.w + 16, cy, Math.PI); farAway(C, D); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1));
    const sq = ev(A, 'sq');
    assert(sq.length === 1 && sq[0][5] < SLAM.range * mult(1) - 10, '衝擊波被牆截短：' + JSON.stringify(sq));
    assert(hitsOn(A, B.id).length === 0, '牆後的人不該受傷');
    const reach = MAUL.range * mult(1);
    setA(OX, OY, 0, 1, 25); place(room, B, OX + reach + 30, OY, Math.PI); place(room, C, OX + reach + 70, OY, Math.PI); clearAll(room);
    tap(room, A, IN.FIRE); run(room, sec(1.2));
    assert(hitsOn(A, B.id, (e) => e[7] === WI.maul).length === 1 && hitsOn(A, C.id, (e) => e[7] === WI.maul).length === 1, '衝擊波打到兩個人');
    assert(ev(A, 'nl').length === 1 && ev(A, 'nl')[0][2] === B.id && nailHits(B.id).length === 2 && nailHits(C.id).length === 0, '追擊：' + JSON.stringify(ev(A, 'nl')));
    return '牆擋住；衝擊波先打到的那個人被追擊';
  });

  // ================================================================== Q 審判！
  group('Q「審判！」');
  await test('準心的位置先出現金色預警（圓、' + QK.radius + ' px、' + QK.warn + ' 秒），預警結束前不扣血；之後 ' + QK.nails + ' 波、每波 ' + QK.damage + ' × 神域倍率；圈外沒事', () => {
    setA(OX, OY, 0, 1, 0); place(room, B, OX + 150, OY, Math.PI); place(room, C, OX + 150 + QK.radius + PR + 6, OY, Math.PI); farAway(D); clearAll(room);
    A.in.d = 150;
    tap(room, A, IN.SKILL, 1);
    const castAt = room.time;
    const tg = ev(A, 'tg'), c1 = cs(A, 1, QK.uid);
    assert(tg.length === 1 && tg[0][1] === A.id && tg[0][2] === 1 && tg[0][5] === QK.radius && tg[0][8] === QK.warn && tg[0][9] === 0, '預警：' + JSON.stringify(tg));
    near(tg[0][3], OX + 150, 1, '預警 x'); near(tg[0][4], OY, 1, '預警 y');
    assert(c1.length === 1 && c1[0][8] === QK.radius && c1[0][9] === QK.warn && c1[0][10] === QK.nails, 'cs 事件：' + JSON.stringify(c1));
    assert(ev(B, 'tg').length === 1, '對手也收得到預警');
    run(room, sec(QK.warn) - 3);
    assert(hitsOn(A, B.id).length === 0, '預警還沒結束就扣血了');
    run(room, sec(QK.total - QK.warn + 0.4));
    const hb = hitsOn(A, B.id, (e) => e[7] === WC.charSkillWs[0]);
    assert(hb.length === QK.nails && hb.every((e) => e[3] === Math.round(QK.damage * mult(1))), '乙：' + hb.length + ' 波 ' + JSON.stringify(hb.map((e) => e[3])));
    assert(hitsOn(A, C.id).length === 0, '圈外的丙不該受傷');
    near(st(room, A).ccd[QK.uid], QK.cooldown - (room.time - castAt), 0.05, '冷卻');
    return hb.length + ' 波一共 ' + sum(hb);
  });
  await test('伸手的 ' + QK.cast + ' 秒不能動（動作代號 DECREE）；之後人可以走，釘雨照下；一次施放只觸發一次釘子追擊；可以放在牆後', () => {
    setA(OX, OY, 0, 1, 25); place(room, B, OX + 150, OY, Math.PI); farAway(C, D); clearAll(room);
    A.in.d = 150;
    tap(room, A, IN.SKILL, 1);
    assert(st(room, A).act === ACT.DECREE && st(room, A).seq.kind === 'verdict', '動作：' + st(room, A).act);
    const x0 = A.x;
    A.in.bits = IN.LEFT; run(room, sec(QK.cast) - 2);
    near(A.x, x0, 0.01, '伸手的時候不能走');
    run(room, sec(1.6)); A.in.bits = 0;
    assert(A.x < x0 - 60 && !st(room, A).seq, '伸完手可以走：' + Math.round(x0 - A.x) + ' px');
    assert(hitsOn(A, B.id, (e) => e[7] === WC.charSkillWs[0]).length === QK.nails, '人走了釘雨照下');
    assert(ev(A, 'nl').length === 1 && nailHits(B.id).length === 2, '釘子追擊只觸發一次：' + ev(A, 'nl').length);
    const tw = Fd.thinWall(70), wx = tw.r.x, cy = tw.cy;
    setA(wx - 40, cy, 0, 1, 0); place(room, B, wx + tw.r.w + 30, cy, Math.PI); clearAll(room);
    A.in.d = Math.round(B.x - A.x);
    tap(room, A, IN.SKILL, 1); run(room, sec(QK.total + 0.3));
    assert(hitsOn(A, B.id).length === QK.nails, '牆後：' + hitsOn(A, B.id).length + ' 波');
    return '伸手不能動；牆後也下得到';
  });

  // ================================================================== E 釘啊，伸長吧
  group('E「釘啊，伸長吧」');
  await test('準心附近沒有敵人：不發動、不進冷卻；牆後的人不能指定', () => {
    setA(OX, OY, 0, 1, 0); place(room, B, OX + 150, OY + EK.pick + PR + 20, Math.PI); farAway(C, D); clearAll(room);
    A.in.d = 150;
    tap(room, A, IN.SKILL2);
    assert(cs(A, 6, EK.uid).length === 1 && !st(room, A).seq && st(room, A).ccd[EK.uid] === 0, '沒目標：' + JSON.stringify(cs(A, 6)));
    const tw = Fd.thinWall(70), wx = tw.r.x, cy = tw.cy;
    setA(wx - 40, cy, 0, 1, 0); place(room, B, wx + tw.r.w + 30, cy, Math.PI); clearAll(room);
    A.in.d = Math.round(B.x - A.x);
    tap(room, A, IN.SKILL2);
    assert(cs(A, 6, EK.uid).length === 1 && !st(room, A).seq, '牆後：不發動');
    return '不發動、不進冷卻';
  });
  await test('指定一名敵人：預警跟著他 ' + EK.warn + ' 秒 → 釘子刺穿（' + EK.nailDamage + ' × 倍率）並釘住 ' + EK.pin + ' 秒：位置固定、不能放技能、可以普攻', () => {
    as(B, 'wolf');
    setA(OX, OY, 0, 1, 0); place(room, B, OX + 150, OY, Math.PI); farAway(C, D); clearAll(room);
    A.in.d = 150;
    tap(room, A, IN.SKILL2, 1);
    const tg = ev(A, 'tg'), c1 = cs(A, 1, EK.uid);
    assert(tg.length === 1 && tg[0][2] === 1 && tg[0][5] === EK.nailRadius && tg[0][8] === EK.warn && tg[0][9] === B.id, '預警跟著目標：' + JSON.stringify(tg));
    assert(c1.length === 1 && c1[0][3] === B.id && st(room, A).act === ACT.DECREE, 'cs：' + JSON.stringify(c1));
    B.in.bits = IN.DOWN; run(room, sec(EK.warn) - 2);                  // 預警期間往旁邊走
    assert(!B.nl && hitsOn(A, B.id).length === 0 && B.y > OY + 15, '預警期間還沒被釘：走了 ' + Math.round(B.y - OY));
    run(room, 4);
    const c10 = cs(A, 10, EK.uid), np = ev(B, 'np');
    assert(c10.length === 1 && c10[0][3] === B.id, '釘子刺出來：' + JSON.stringify(c10));
    const nh = hitsOn(A, B.id, (e) => e[7] === WC.charSkillWs[1]);
    assert(nh.length === 1 && nh[0][3] === Math.round(EK.nailDamage * mult(1)), '釘子的傷害：' + JSON.stringify(nh));
    assert(B.nl && np.length === 1 && np[0][1] === B.id && np[0][2] === EK.pin && np[0][3] === A.id, '被釘住：' + JSON.stringify(np));
    assert(CH.nailedOfBits(rowOf(A, B.id)[8]) && B.snap.me.nd > EK.pin - 0.3, '狀態位元與 me.nd：' + rowOf(A, B.id)[8] + '／' + B.snap.me.nd);
    // 被釘住：走不動、放不出技能（狼的超速）、可以普攻
    const bx = B.x, by = B.y;
    room.debug(A, { cmd: 'tp', x: far.x, y: far.y });                  // 把經理移走，只看被釘住的人
    room.brandEnd(A, 2); A.air = null;
    B.in.bits = IN.DOWN | IN.SKILL; run(room, 4); B.in.bits = IN.DOWN;
    run(room, sec(0.5));
    near(B.x, bx, 0.01, '被釘住的 x'); near(B.y, by, 0.01, '被釘住的 y');
    assert(!B.dash && ev(B, 'cs', (e) => e[1] === B.id && e[2] === 1).length === 0, '被釘住還放得出技能');
    B.evs.length = 0; B.in.bits = IN.FIRE; run(room, 4); B.in.bits = 0;
    assert(ev(B, 'sw').length === 1, '被釘住可以普攻');
    run(room, sec(EK.pin));
    assert(!B.nl && !CH.nailedOfBits((rowOf(B) || [])[8] || 0), '時間到就鬆開');
    B.in.bits = IN.DOWN; run(room, sec(0.3)); B.in.bits = 0;
    assert(B.y > by + 10, '鬆開後走得動');
    tank(B);
    return '釘住 ' + EK.pin + ' 秒';
  });
  await test('隨後騰空躍起（' + EK.leapTime + ' 秒，打不到）朝他砸下：落地半徑 ' + EK.slamRadius + ' px，圓心 ' + EK.slamDamage + '、邊緣 ' + EK.slamDamageMin + '（× 倍率），擊飛、暈眩；釘子被砸碎', () => {
    setA(OX, OY, 0, 1, 0);
    place(room, B, OX + 150, OY, Math.PI);                              // 目標
    place(room, C, OX + 150 - EK.landDist, OY + EK.slamRadius - 4, Math.PI);      // 落點旁邊（靠近邊緣）
    place(room, D, OX + 150 - EK.landDist, OY - EK.slamRadius - PR - 10, Math.PI);  // 落點外面
    clearAll(room);
    A.in.d = 150;
    tap(room, A, IN.SKILL2, 1);
    run(room, sec(EK.warn) + 2);
    const c11 = cs(A, 11, EK.uid), tg = ev(A, 'tg');
    assert(c11.length === 1 && c11[0][10] === EK.leapTime && c11[0][11] === EK.slamRadius, '躍起：' + JSON.stringify(c11));
    near(c11[0][8], OX + 150 - EK.landDist, 1.5, '落點 x'); near(c11[0][9], OY, 1.5, '落點 y');
    assert(tg.length === 2 && tg[1][2] === 1 && tg[1][5] === EK.slamRadius && tg[1][8] === EK.leapTime, '落點的預警：' + JSON.stringify(tg[1]));
    assert(st(room, A).act === ACT.VAULT && st(room, A).vault && st(room, A).air, '滯空：' + JSON.stringify([st(room, A).act, st(room, A).vault]));
    assert(!targetable(room, B, A), '滯空中打不到、選不到');
    const castAt = room.time - (sec(EK.warn) + 3) * DT;
    run(room, sec(EK.leapTime) + 2);
    const c12 = cs(A, 12, EK.uid);
    assert(c12.length === 1 && c12[0][3] === 2 && c12[0][8] === EK.slamRadius, '落地：' + JSON.stringify(c12));
    near(A.x, OX + 150 - EK.landDist, 1.5, '落地的位置');
    const hb = hitsOn(A, B.id, (e) => e[13] === 1), hc = hitsOn(A, C.id), hd = hitsOn(A, D.id);
    assert(hb.length === 1 && hb[0][3] === Math.round(EK.slamDamage * mult(1)), '圓心的乙：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hc.length === 1 && hc[0][3] < hb[0][3] && hc[0][3] >= Math.round(EK.slamDamageMin * mult(1)) - 1, '邊緣的丙：' + JSON.stringify(hc.map((e) => e[3])));
    assert(hd.length === 0, '圈外的丁不該受傷');
    assert(!B.nl && B.stunUntil > room.time && (B.kvx !== 0 || B.x > OX + 151), '釘子被砸碎、暈眩、擊飛：' + JSON.stringify([!!B.nl, B.kvx]));
    run(room, sec(EK.recover) + 3);
    assert(!st(room, A).seq && cs(A, 2, EK.uid).length === 1 && cs(A, 2, EK.uid)[0][3] === 0, '結束');
    near(st(room, A).ccd[EK.uid], EK.cooldown - (room.time - castAt), 0.1, '冷卻');
    assert(targetable(room, B, A), '落地之後打得到');
    return '乙 ' + hb[0][3] + '、丙 ' + hc[0][3] + '，丁沒事';
  });
  await test('目標在預警期間無敵了：釘子落空，但照樣躍起砸在那裡；「不屈」的角色釘得比較短；被抓取技能抓走釘子就碎了', () => {
    setA(OX, OY, 0, 1, 0); place(room, B, OX + 150, OY, Math.PI); farAway(C, D); clearAll(room);
    A.in.d = 150;
    tap(room, A, IN.SKILL2, 1);
    B.invulnUntil = room.time + 0.8;
    run(room, sec(EK.warn) + 2);
    assert(cs(A, 10, EK.uid).length === 1 && cs(A, 10, EK.uid)[0][3] === 0 && !B.nl, '落空：' + JSON.stringify(cs(A, 10)));
    assert(cs(A, 11, EK.uid).length === 1 && st(room, A).vault, '照樣躍起');
    run(room, sec(EK.leapTime + EK.recover) + 4);
    assert(cs(A, 12, EK.uid).length === 1 && !st(room, A).seq, '照樣落地');
    // 不屈
    as(B, 'wendigo'); place(room, B, OX + 150, OY, Math.PI); clearAll(room);
    room.nailDown(B, A, 2, room.time);
    near(st(room, B).nl, 2 * CH.get('wendigo').resist.stun, 0.01, '溫迪戈被釘住的時間');
    // 被抓走
    room.debug(A, { cmd: 'tp', x: OX, y: OY });                        // 經理剛剛砸在目標旁邊：移開，不然被抓的會是他
    tank(B); place(room, B, OX + 150, OY, Math.PI); as(C, 'default'); room.debug(C, { cmd: 'kit', w: ['fists'], k: ['barrage'] });
    place(room, C, OX + 150 - 14, OY, 0); room.debug(C, { cmd: 'cd0' });
    room.nailDown(B, A, 5, room.time);
    assert(B.nl, '先釘住');
    tap(room, C, IN.SKILL);
    assert(B.grabbedBy === C.id && !B.nl, '被抓走：grabbedBy ' + B.grabbedBy + '、釘子 ' + !!B.nl);
    run(room, sec(2)); tank(C);
    return '落空照樣砸；不屈 ×' + CH.get('wendigo').resist.stun + '；被抓走就碎';
  });

  // ================================================================== C 神之旨意及價值與吾等同在
  group('C「神之旨意及價值與吾等同在」');
  await test('舉錘 ' + CK.windup + ' 秒（路徑的預警先出現）→ 朝準心方向衝鋒，沿路每 ' + CK.strikeEvery + ' 秒一錘（一共 ' + CK.strikes + ' 錘）；沒人擋著就衝完 ' + CK.distance + ' px', () => {
    setA(OX, OY, 0, 1, 0); farAway(B, C, D); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    const castAt = room.time;
    const tg = ev(A, 'tg'), c1 = cs(A, 1, CK.uid);
    assert(c1.length === 1 && st(room, A).act === ACT.CRUSADE && st(room, A).seq.ph === 'windup', '舉錘：' + JSON.stringify([c1.length, st(room, A).act]));
    assert(tg.length === 1 && tg[0][2] === 3 && tg[0][5] === Math.round(CK.distance + CK.strikeRange * mult(1)), '長條的預警：' + JSON.stringify(tg));
    near(tg[0][7], 0, 0.01, '預警的方向');
    const x0 = A.x;
    A.in.bits = IN.UP; A.in.aim = 1.2;                                  // 施放中不能自己走、方向鎖住
    run(room, sec(CK.windup) - 2);
    near(A.x, x0, 0.01, '舉錘的時候不動');
    run(room, sec(CK.distance / CK.speed) + 6); A.in.bits = 0;
    near(A.x - x0, CK.distance, 2, '衝的距離'); near(A.y, OY, 0.5, '不會偏掉');
    const c15 = cs(A, 15, CK.uid);
    assert(c15.length === CK.strikes && cs(A, 14, CK.uid).length === 1 && cs(A, 16, CK.uid).length === 1, '揮了 ' + c15.length + ' 錘');
    run(room, sec(CK.recover) + 2);
    assert(!st(room, A).seq && cs(A, 2, CK.uid)[0][3] === 0, '結束');
    near(st(room, A).ccd[CK.uid], CK.cooldown - (room.time - castAt), 0.05, '冷卻');
    return '衝 ' + Math.round(A.x - x0) + ' px、' + c15.length + ' 錘';
  });
  await test('每一錘打身前 ' + CK.strikeRange + ' px、' + CK.strikeArc + '° 扇形內的敵人（' + CK.strikeDamage + ' × 倍率）並往前推；背後的人沒事；不會穿過敵人', () => {
    setA(OX, OY, 0, 1, 0); place(room, B, OX + 40, OY, Math.PI); place(room, C, OX - 30, OY, 0); farAway(D); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    let passed = false;
    run(room, sec(CK.windup + CK.distance / CK.speed + CK.recover) + 6, () => { if (A.x > B.x) passed = true; });
    const hb = hitsOn(A, B.id, (e) => e[7] === WC.charSkillWs[2]);
    assert(hb.length >= 3 && hb.every((e) => e[3] === Math.round(CK.strikeDamage * mult(1))), '乙挨了 ' + hb.length + ' 錘：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hitsOn(A, C.id).length === 0, '背後的丙不該受傷');
    assert(!passed && B.x > OX + 60, '沒有穿過去、把人往前推：乙在 +' + Math.round(B.x - OX) + '、經理在 +' + Math.round(A.x - OX));
    return '乙挨 ' + hb.length + ' 錘、被推了 ' + Math.round(B.x - OX - 40) + ' px';
  });
  await test('撞牆就停；施放中不會被擊退；被暈眩就中斷', () => {
    const tw = Fd.thinWall(70), wx = tw.r.x, cy = tw.cy;
    setA(wx - 50, cy, 0, 1, 0); farAway(B, C, D); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, sec(CK.windup + CK.distance / CK.speed + CK.recover) + 6);
    assert(A.x < wx - PR + 0.5 && cs(A, 16, CK.uid).length === 1 && cs(A, 15, CK.uid).length < CK.strikes, '撞牆：x ' + Math.round(A.x) + '（牆 ' + wx + '）、' + cs(A, 15, CK.uid).length + ' 錘');
    setA(OX, OY, 0, 1, 0); place(room, B, OX - 40, OY + 40, 0); clearAll(room);
    tap(room, A, IN.SKILL3, 1); run(room, 3);
    const y0 = A.y;
    room.damage(A, B, 5, { kind: 'skill', w: 0, dir: Math.PI / 2, kb: 400, stun: 0, x: A.x, y: A.y, nocrit: true });
    run(room, 4);
    near(A.y, y0, 0.01, '不會被擊退'); assert(st(room, A).seq, '沒暈眩就不會中斷');
    room.damage(A, B, 5, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0.5, x: A.x, y: A.y, nocrit: true });
    run(room, 2);
    assert(!st(room, A).seq && cs(A, 2, CK.uid).length === 1 && cs(A, 2, CK.uid)[0][3] === 2, '被暈眩中斷：' + JSON.stringify(cs(A, 2)));
    run(room, sec(0.6));
    return '撞牆停、不被擊退、暈眩中斷';
  });

  // ================================================================== 強化 C 幾度揮落，吾將斷絕汝之誕生
  group('強化 C「幾度揮落，吾將斷絕汝之誕生」');
  await test('先降下一排金釘（扇形預警 ' + XK.pinWarn + ' 秒）：前方 ' + XK.pinRange + ' px、' + XK.pinArc + '° 內的敵人各 ' + XK.pinDamage + ' × 倍率並被釘住 ' + XK.pinTime + ' 秒；扇形外的沒事', () => {
    setA(OX, OY, 0, 3, 0);
    place(room, B, OX + 60, OY, Math.PI); place(room, C, OX + 110, OY + 20, Math.PI); place(room, D, OX + 40, OY + 46, Math.PI);      // 丁在扇形外（角度太大）
    clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    const tg = ev(A, 'tg'), c1 = cs(A, 1, XK.uid);
    assert(c1.length === 1 && cs(A, 1, CK.uid).length === 0 && st(room, A).act === ACT.DECREE, '發動的是強化版：' + JSON.stringify(c1));
    assert(tg.length === 1 && tg[0][2] === 2 && tg[0][5] === XK.pinRange && tg[0][6] === XK.pinArc && tg[0][8] === XK.pinWarn, '扇形預警：' + JSON.stringify(tg));
    run(room, sec(XK.pinWarn) - 3);
    assert(!B.nl && hitsOn(A, B.id).length === 0, '預警還沒結束');
    run(room, 5);
    const c13 = cs(A, 13, XK.uid);
    assert(c13.length === 1 && c13[0][3] === 2 && c13[0][9].length === 6, '一排釘子：' + JSON.stringify(c13));
    assert(B.nl && C.nl && !D.nl, '釘住：乙 ' + !!B.nl + '、丙 ' + !!C.nl + '、丁 ' + !!D.nl);
    const pb = hitsOn(A, B.id, (e) => e[7] === WC.severW);
    assert(pb.length === 1 && pb[0][3] === Math.round(XK.pinDamage * mult(3)) && hitsOn(A, D.id).length === 0, '釘子的傷害：' + JSON.stringify(pb.map((e) => e[3])));
    near(st(room, B).nl, XK.pinTime, 0.15, '釘住的時間');
    room.brandEnd(A, 2);
    run(room, sec(XK.pinTime) + 4);
    return '乙、丙被釘住，丁沒事';
  });
  await test('接著衝鋒連續揮錘（被釘住的人一路挨打），最後高高躍起（' + XK.leapTime + ' 秒，打不到）全力砸下：半徑 ' + XK.slamRadius + ' px、圓心 ' + XK.slamDamage + ' × 倍率', () => {
    setA(OX, OY, 0, 3, 0); place(room, B, OX + 60, OY, Math.PI); place(room, C, OX + 60 + XK.slamRadius - 30, OY, Math.PI); farAway(D); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    const order = [];
    let airOk = null, sawVault = false;
    run(room, sec(XK.pinWarn + XK.windup + XK.distance / XK.speed + XK.leapWait + XK.leapTime + XK.recover) + 10, () => {
      for (const e of A.evs) if (e[0] === 'cs' && e[1] === A.id && !e.seen) { e.seen = true; if (order[order.length - 1] !== e[2]) order.push(e[2]); }
      if (st(room, A).vault && !sawVault) {
        sawVault = true;
        assert(st(room, A).act === ACT.VAULT, '躍起的動作：' + st(room, A).act);
        airOk = !targetable(room, B, A);
      }
    });
    assert(JSON.stringify(order) === JSON.stringify([1, 13, 14, 15, 16, 11, 12, 2]), '事件順序：' + JSON.stringify(order));
    const strikes = hitsOn(A, B.id, (e) => e[7] === WC.severW && e[13] !== 1 && e[3] === Math.round(XK.strikeDamage * mult(3)));
    assert(cs(A, 15, XK.uid).length === XK.strikes && strikes.length === XK.strikes, '揮 ' + cs(A, 15, XK.uid).length + ' 錘、乙挨 ' + strikes.length + ' 錘');
    const c11 = cs(A, 11, XK.uid), c12 = cs(A, 12, XK.uid), tgs = ev(A, 'tg');
    assert(c11.length === 1 && c11[0][10] === XK.leapTime && c11[0][11] === XK.slamRadius, '躍起：' + JSON.stringify(c11));
    assert(tgs.length === 3 && tgs[0][2] === 2 && tgs[1][2] === 3 && tgs[2][2] === 1 && tgs[2][5] === XK.slamRadius, '三段預警（扇形、長條、圓）：' + JSON.stringify(tgs.map((e) => [e[2], e[5]])));
    assert(sawVault && airOk === true, '滯空中打不到：' + airOk);
    const sb = hitsOn(A, B.id, (e) => e[13] === 1), sc = hitsOn(A, C.id, (e) => e[13] === 1);
    assert(c12.length === 1 && c12[0][3] === 2 && sb.length === 1 && sc.length === 1, '落地打中 ' + (c12[0] && c12[0][3]) + ' 人');
    assert(sb[0][3] === Math.round(XK.slamDamage * mult(3)), '圓心的乙：' + sb[0][3]);
    assert(sc[0][3] < sb[0][3] && sc[0][3] >= Math.round(XK.slamDamageMin * mult(3)) - 1, '邊緣的丙：' + sc[0][3]);
    assert(B.stunUntil > room.time && !B.nl, '暈眩、釘子被砸碎');
    assert(!st(room, A).seq, '結束');
    return XK.strikes + ' 錘 ×' + strikes[0][3] + '，落地 ' + sb[0][3] + '／' + sc[0][3];
  });
  await test('每釋放一次獲得 ' + XK.oathGain + ' 層加護（25 → 50 → 75 → 100，最多 100）；冷卻 ' + XK.cooldown + ' 秒，和原本的 C 記在同一格', () => {
    setA(OX, OY, 0, 3, 25); farAway(B, C, D);
    const got = [];
    for (let i = 0; i < 4; i++) {
      room.debug(A, { cmd: 'cd0' }); A.evs.length = 0;
      tap(room, A, IN.SKILL3, 1);
      got.push(A.ob);
      if (i === 0) {
        assert(ev(A, 'ob').length === 1 && ev(A, 'ob')[0][2] === 50 && ev(A, 'ob')[0][3] === 25, 'ob 事件：' + JSON.stringify(ev(A, 'ob')));
        near(st(room, A).ccd[CK.uid], XK.cooldown, 0.1, '冷卻記在 C 那一格'); assert(st(room, A).ccd[XK.uid] === 0, '強化版自己那一格不用');
      }
      room.brandEnd(A, 2); A.air = null; run(room, sec(0.3));
    }
    assert(JSON.stringify(got) === JSON.stringify([50, 75, 100, 100]), '層數：' + JSON.stringify(got));
    // 冷卻中：掉回 2 層，原本的 C 也按不出來（共用冷卻）
    room.debug(A, { cmd: 'domain', n: 2 }); A.evs.length = 0;
    tap(room, A, IN.SKILL3);
    assert(cs(A, 1).length === 0 && A.snap.me.cds[2] > XK.cooldown - 2, '共用冷卻：' + A.snap.me.cds[2]);
    return got.join(' → ');
  });

  // ================================================================== 喪屍模式、電腦對手、前端的圖
  group('喪屍模式、電腦對手、角色圖');
  await test('喪屍模式：釘雨、衝擊波、釘住都不會打到隊友，喪屍照樣中；擊殺喪屍也加一層保存神域', () => {
    const zr = new Room('z', { mode: 'zombie', map: 'base', testHooks: true, critMode: 'off', maxPlayers: 8 });
    const P = join(zr, '經理'), Q = join(zr, '隊友');
    zr.debug(P, { cmd: 'char', id: 'brandmgr' }); zr.debug(P, { cmd: 'kit', w: null });
    run(zr, 2); zr.debug(P, { cmd: 'zfreeze', on: true });
    zr.debug(P, { cmd: 'reset' }); zr.debug(P, { cmd: 'domain', n: 3, full: true });
    zr.debug(P, { cmd: 'tp', x: OX, y: OY, aim: 0 }); zr.debug(Q, { cmd: 'tp', x: OX + 70, y: OY + 8, aim: 0 });
    const zz = zr.debug(P, { cmd: 'zspawn', x: OX + 90, y: OY - 6, kind: 'zombie' }), zm = zr.byId.get(zz.id);
    zr.debug(P, { cmd: 'noinvuln' }); zr.debug(Q, { cmd: 'noinvuln' });
    P.in.aim = 0; P.in.d = 80; run(zr, 2);
    zm.hp = 9999; zm.maxHp = 9999;
    const q0 = Q.hp, z0 = zm.hp;
    tap(zr, P, IN.SKILL, 1); run(zr, sec(QK.total + 0.3));              // 釘雨罩著兩個人
    assert(Q.hp === q0 && zm.hp < z0, '釘雨：隊友 ' + Q.hp + '／' + q0 + '、喪屍 ' + zm.hp + '／' + z0);
    P.bits = 0;
    tap(zr, P, IN.SKILL3, 1); run(zr, sec(XK.pinWarn) + 3);              // 一排釘子
    assert(!Q.nl && zm.nl, '釘住：隊友 ' + !!Q.nl + '、喪屍 ' + !!zm.nl);
    zr.brandEnd(P, 2); run(zr, sec(0.4));
    // 擊殺喪屍 +1 層
    zr.debug(P, { cmd: 'domain', n: 1 }); zm.hp = 1; zm.nl = null;
    zr.debug(P, { cmd: 'tp', x: zm.x - 24, y: zm.y, aim: 0 }); P.in.aim = 0;
    tap(zr, P, IN.FIRE); run(zr, sec(0.6));
    assert(!zm.alive && P.gd === 2, '擊殺喪屍：' + zm.alive + '、' + P.gd + ' 層');
    return '隊友沒事；擊殺喪屍 +1 層';
  });
  await test('電腦對手拿品牌經理：三個技能和強化版都會用', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'brandmgr' }, { testChars: true }) });
    bp.socket = null; bp.bot = true;
    assert(bp.chr.id === 'brandmgr', '電腦的角色：' + bp.chr.id);
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const ln = H.finder(r.map).lane(330);
    const step = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); r.onInput(t, [++t.in.seq, 0, 0, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); if (each) each(i); } };
    r.debug(bp, { cmd: 'reset' }); r.debug(t, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 40, y: ln.y }); r.debug(t, { cmd: 'tp', x: ln.x + 160, y: ln.y });
    const keep = (i) => {
      t.hp = t.maxHp; bp.hp = bp.maxHp; t.invulnUntil = 0;
      if (i === sec(14)) r.debug(bp, { cmd: 'domain', n: 3 });           // 後半段：3 層，C 換成強化版
      if (!t.nl && !t.grabbedBy && (t.x < ln.x + 20 || t.x > ln.x + 310 || Math.abs(t.y - ln.y) > 10)) { t.x = ln.x + 160; t.y = ln.y; t.kvx = 0; t.kvy = 0; }
    };
    step(sec(34), keep);
    const used = new Set(evs.filter((e) => e[0] === 'cs' && e[2] === 1).map((e) => e[5]));
    assert(used.has(QK.uid) && used.has(EK.uid) && used.has(CK.uid) && used.has(XK.uid), '用過的技能：' + JSON.stringify(Array.from(used)));
    return '審判！、釘啊，伸長吧、衝鋒連錘、強化版都用了';
  });
  await test('圖集：俯視、48×48 的格子、8 個方向 × ' + Knight.POSES + ' 個姿勢，每一格都有畫、沒有被格子切到；玩家的位置在格子正中間', () => {
    const T = Knight.build(BM.look), n = T.cell;
    assert(n === 48 && Knight.CELL === 48 && T.w === Knight.POSES * n && T.h === 8 * n && T.data.length === T.w * T.h * 4, '大小：' + T.w + '×' + T.h + '（格子 ' + n + '）');
    assert(T.ax === n / 2 && T.ay === n / 2, '玩家的位置：' + T.ax + ',' + T.ay);
    let cut = 0, empty = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < Knight.POSES; p++) {
      let cnt = 0, edge = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (!T.solid[(d * n + y) * T.w + p * n + x]) continue;
        cnt++;
        if (x === 0 || y === 0 || x === n - 1 || y === n - 1) edge++;
      }
      if (cnt < 150) empty++;
      if (edge > 0) cut++;
    }
    assert(empty === 0, empty + ' 格幾乎是空的');
    assert(cut === 0, cut + ' 格畫到格子邊上（被切到了）');
    return (8 * Knight.POSES) + ' 格都有畫、都在格子裡';
  });
  await test('外觀的細節畫得出來：黑甲、金線、發光的眼睛；半人馬的四足（前後各一對腳、後半身拖在後面）；巨錘比身體還長；每個方向、姿勢都不一樣', () => {
    const T = Knight.build(BM.look), n = T.cell;
    const cellOf = (d, p) => { const out = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = ((d * n + y) * T.w + p * n + x) * 4; out.push(T.data[o], T.data[o + 1], T.data[o + 2], T.data[o + 3]); } return out; };
    const count = (c, f) => { let k = 0; for (let i = 0; i < c.length; i += 4) if (c[i + 3] && f(c[i], c[i + 1], c[i + 2])) k++; return k; };
    const front = cellOf(2, Knight.POSE.IDLE);
    const gold = count(front, (r, g, b) => r > 190 && g > 140 && b < 120), dark = count(front, (r, g, b) => r < 60 && g < 60 && b < 70);
    assert(gold > 40, '金色的像素：' + gold);
    assert(dark > 120, '黑甲的像素：' + dark);
    assert(count(front, (r, g, b) => r > 240 && g > 230 && b > 150) >= 2, '發光的眼睛');
    // 朝右站著的那一格（方向 0）：前面一對蹄在胸口兩側、後面一對在後半身兩側；後半身的尾端在胸口後面
    const info = T.info[0][Knight.POSE.IDLE], hv = info.hooves;
    assert(hv && hv.length === 4, '四隻蹄：' + JSON.stringify(hv));
    assert(Math.min(hv[0][0], hv[1][0]) - Math.max(hv[2][0], hv[3][0]) >= 12, '前腳在前、後腳在後：' + JSON.stringify(hv));
    assert(Math.abs(hv[0][1] - hv[1][1]) >= 8 && Math.abs(hv[2][1] - hv[3][1]) >= 8, '左右兩邊各一隻：' + JSON.stringify(hv));
    for (const q of hv) assert(T.solid[q[1] * T.w + Knight.POSE.IDLE * n + q[0]] === 1, '蹄的位置有畫東西：' + JSON.stringify(q));
    assert(info.chest[0] - info.rump[0] >= 14, '後半身拖在後面：胸口 x ' + info.chest[0] + '、尾端 x ' + info.rump[0]);
    assert(info.head && info.hammer && Knight.SHAFT > Knight.BODY * 0.85 + 3, '巨錘（柄 ' + Knight.SHAFT + '）比身體（' + Knight.BODY + '）還長');
    const sig = new Set();
    for (let d = 0; d < 8; d++) for (let p = 0; p < Knight.POSES; p++) { const c = cellOf(d, p); let h = 0; for (let i = 0; i < c.length; i += 7) h = (h * 31 + c[i]) >>> 0; sig.add(h); }
    assert(sig.size >= 8 * Knight.POSES - 8, '不一樣的格子只有 ' + sig.size + ' 種');
    return '金 ' + gold + '、黑 ' + dark + ' 個像素';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
