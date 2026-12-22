'use strict';
/*
 * PIXEL ARENA - 測試用角色「食腐者之王」（V0.9.1）的測試
 *
 * 和 test/v041-blade.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 carrion、scavenger，shared/weapons.js 的 plague、scavclaw），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:carrion
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const Carrion = require('../public/js/carrion.js');      // 64×64 的角色圖，只算像素，Node 也能載入
const { WEAPONS, Loadout } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, FL = CFG.FL, PR = CFG.PLAYER_R;
const KC = CH.get('carrion'), SC = CH.get('scavenger');
const PLAGUE = WEAPONS[WI.plague], CLAW = WEAPONS[WI.scavclaw];
const RITE = KC.skills[0], BLIGHT = KC.skills[1], DOOM = KC.skills[2], WT = KC.wither, RC = KC.reclaim;

CH.define({ id: 't_tank91', name: '測試厚血', stats: { hp: 300 }, weapons: ['bat'] });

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
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' }); room.debug(p, { cmd: 'wither', n: 0 });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
// 按一下某個鍵（n 個 tick 後放開）
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const cdLeft = (room, p) => Math.max(0, ...Object.values(p.ccd).filter(Number.isFinite).map((t) => t - room.time));

(async () => {
  console.log('PIXEL ARENA 測試用角色「食腐者之王」測試');

  const room = mkRoom({ map: 'base' });           // 基地：有一塊 320 × 100 的空地，也有薄掩體
  const A = join(room, '王'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁'), E = join(room, '戊');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 10, OY = open.y + 50;
  // 放到很遠、不會被波及的地方
  let far = null;
  for (let y = 40; y < map.PH - 40 && !far; y += 8) for (let x = 40; x < map.PW - 40; x += 8) {
    if ((Math.abs(y - OY) > 300 || Math.abs(x - OX) > 600) && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到放旁觀者的位置');
  const farAway = (...ps) => ps.forEach((p, i) => place(room, p, far.x + i * 30 > map.PW - 40 ? far.x : far.x + i * 0, far.y, 0));
  room.debug(A, { cmd: 'char', id: 'carrion' });
  for (const p of [B, C, D, E]) room.debug(p, { cmd: 'char', id: 't_tank91' });
  run(room, 2);

  // ================================================================== 設定檔與開關
  group('設定檔與開關');
  await test('食腐者之王是測試用角色：在清單最後（編號固定）、稱號「戰爭之神」，預設不出現、不能放進配置；食腐者是召喚物，選不到', () => {
    assert(KC.idx === 7 && SC.idx === 8 && CH.at(7) === KC && CH.at(8) === SC, '編號：' + KC.idx + '、' + SC.idx);
    assert(KC.test === true && KC.title === '戰爭之神' && KC.name === '食腐者之王', '測試用、稱號：' + JSON.stringify([KC.test, KC.title, KC.name]));
    assert(SC.npc && SC.summon && !CH.visible().some((c) => c.id === 'scavenger'), '食腐者是 npc + summon');
    assert(CH.testEnabled === false && !CH.visible().some((c) => c.id === 'carrion') && !CH.allowed('carrion'), '開關預設關閉');
    assert(Loadout.normalize({ c: 'carrion' }).c === CH.defaultId && Loadout.normalize({ c: 'carrion' }, { testChars: true }).c === 'carrion', '配置');
    CH.enableTest(true);
    const on = CH.visible().some((c) => c.id === 'carrion') && !CH.visible().some((c) => c.id === 'scavenger');
    CH.enableTest(false);
    assert(on, '打開開關後選單有食腐者之王、沒有食腐者');
    return '編號 7、8；開關打開才選得到';
  });
  await test('數值：生命 500、移速正常、漂浮穿牆；武器只有法術（遠程、不耗彈藥、會跳）', () => {
    assert(A.chr.id === 'carrion' && A.maxHp === 500 && KC.stats.hp === 500, '生命：' + A.maxHp);
    assert(KC.stats.speed === CH.get(CH.baseId).stats.speed, '移速正常：' + KC.stats.speed);
    assert(A.eq.phase === true && KC.phase === true && KC.look.float, '漂浮穿牆');
    assert(A.slots.length === 1 && A.slots[0] === WI.plague && A.w === WI.plague, '武器：' + A.slots);
    assert(PLAGUE.type === 'gun' && PLAGUE.charOnly === 'carrion' && PLAGUE.noAmmo && PLAGUE.jump && PLAGUE.jump.n >= 1, '法術的設定');
    assert(KC.skills.map((k) => k.kind).join() === 'rite,blight,doom', '技能：' + KC.skills.map((k) => k.kind));
    return PLAGUE.damage + ' 傷害／' + PLAGUE.cooldown + ' 秒，跳 ' + PLAGUE.jump.n + ' 人';
  });

  // ================================================================== 漂浮穿牆
  group('漂浮移動：可以穿過牆和掩體');
  const tw = Fd.thinWall(60);
  await test('食腐者之王走得過牆和掩體；一般角色被擋住；最外圈的牆出不去', () => {
    farAway(B, C, D, E);
    place(room, A, tw.r.x - 14, tw.cy, 0);
    A.in.bits = IN.RIGHT; run(room, sec(0.6)); A.in.bits = 0;
    const through = A.x > tw.r.x + tw.r.w + PR;
    room.debug(B, { cmd: 'char', id: 'vampire' });
    place(room, B, tw.r.x - 14, tw.cy, 0);
    B.in.bits = IN.RIGHT; run(room, sec(0.6)); B.in.bits = 0;
    const blocked = B.x < tw.r.x;
    room.debug(B, { cmd: 'char', id: 't_tank91' });
    place(room, A, CFG.TILE + 20, tw.cy, Math.PI);
    A.in.bits = IN.LEFT; run(room, sec(1)); A.in.bits = 0;
    assert(through, '食腐者之王應該穿過去：' + A.x + ' 牆 ' + tw.r.x);
    assert(blocked, '吸血鬼應該被擋住：' + B.x);
    assert(A.x >= CFG.TILE + PR - 0.5, '最外圈：' + A.x);
    return '穿過 ' + tw.r.w + ' px 的掩體；外圈停在 x = ' + Math.round(A.x);
  });
  await test('牆照樣擋子彈：隔著牆打不到人', () => {
    place(room, A, tw.r.x - 30, tw.cy, 0); place(room, B, tw.r.x + tw.r.w + 30, tw.cy, Math.PI);
    run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(1)); A.in.bits = 0; run(room, sec(0.5));
    assert(hitsOn(A, B.id).length === 0 && B.hp === B.maxHp, '不該打中：' + B.hp);
    assert(ev(A, 'be', (e) => e[4] === 0).length > 0, '應該打在牆上');
    return '打在牆上 ' + ev(A, 'be', (e) => e[4] === 0).length + ' 發';
  });
  await test('人在牆裡換成不能穿牆的角色：推到最近站得下的地方', () => {
    place(room, A, tw.r.x + tw.r.w / 2, tw.cy, 0);
    const inWall = map.circleBlocked(A.x, A.y, PR);
    room.debug(A, { cmd: 'char', id: 'vampire' });
    const ok = !map.circleBlocked(A.x, A.y, PR);
    const moved = Math.hypot(A.x - (tw.r.x + tw.r.w / 2), A.y - tw.cy);
    room.debug(A, { cmd: 'char', id: 'carrion' }); run(room, 1);
    assert(inWall && ok && moved < 30, '推出去：' + JSON.stringify([inWall, ok, Math.round(moved)]));
    assert(A.w === WI.plague, '換回來拿法術');
    return '推了 ' + Math.round(moved) + ' px';
  });

  // ================================================================== 法術與凋零
  group('法術（群攻）與被動「枯朽法術」');
  await test('雷球打中人之後跳到附近的敵人（最多 ' + PLAGUE.jump.n + ' 人、每跳打折、要看得到、太遠不跳）', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 100, OY, Math.PI);
    place(room, C, OX + 150, OY + 20, 0); place(room, D, OX + 210, OY - 10, 0); place(room, E, OX + 300, OY + 30, 0);
    run(room, 2); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.6));
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id), hc = hitsOn(A, C.id, (e) => e[2] === A.id), hd = hitsOn(A, D.id, (e) => e[2] === A.id), he = hitsOn(A, E.id);
    const zc = ev(A, 'zc');
    assert(hb.length === 1 && hc.length === 1 && hd.length === 1 && he.length === 0, '命中：' + [hb.length, hc.length, hd.length, he.length]);
    const f = PLAGUE.jump.falloff;
    near(hb[0][3], PLAGUE.damage, 1, '第一個人'); near(hc[0][3], PLAGUE.damage * f, 1, '第一跳'); near(hd[0][3], PLAGUE.damage * f * f, 1, '第二跳');
    assert(zc.length === 1 && zc[0][2].length === 6, 'zc 事件（打中的位置 + 跳到的兩人）：' + JSON.stringify(zc));
    return '乙 ' + hb[0][3] + '、丙 ' + hc[0][3] + '、丁 ' + hd[0][3] + '；戊（離丁 ' + Math.round(Math.hypot(E.x - D.x, E.y - D.y)) + ' px）沒跳到';
  });
  await test('凋零：每次命中 +1 層、最多 ' + WT.max + ' 層、每疊一層重新計時，' + WT.time + ' 秒後消失；快照有旗標、自己看得到層數', () => {
    const d0 = room.debug(B, {}).wt;
    A.in.bits = IN.FIRE; run(room, sec(PLAGUE.cooldown * 7)); A.in.bits = 0; run(room, 3);
    const d1 = room.debug(B, {}).wt;
    const row = (A.snap.p || []).find((r) => r[0] === B.id), lv = row ? ((row[6] & FL.WITHER1) ? 1 : 0) + ((row[6] & FL.WITHER2) ? 2 : 0) : -1;
    const me = B.snap.me && B.snap.me.wt;
    run(room, sec(WT.time + 0.2));
    const d2 = room.debug(B, {}).wt;
    assert(d0 && d0.n === 1, '打一下 1 層：' + JSON.stringify(d0));
    assert(d1 && d1.n === WT.max && d1.left > WT.time - 0.3, '打滿：' + JSON.stringify(d1));
    assert(lv === 3, '快照的旗標（第 3 級）：' + lv);
    assert(me && me[0] === WT.max && me[2] === Math.round(WT.dealt * WT.max * 100) && me[3] === Math.round(WT.slow * WT.max * 100), '自己的 wt：' + JSON.stringify(me));
    assert(d2 === null, '時間到消失：' + JSON.stringify(d2));
    return '滿 ' + WT.max + ' 層：傷害 −' + me[2] + '%、移速 −' + me[3] + '%';
  });
  await test('凋零的效果：造成的傷害、移動速度照層數降低', () => {
    place(room, B, OX, OY, 0); place(room, C, OX + 14, OY, 0);
    farAway(A, D, E); run(room, 2); clearAll(room);
    tap(room, B, IN.FIRE, 1); run(room, sec(0.6));
    const plain = hitsOn(B, C.id, (e) => e[2] === B.id);
    run(room, sec(1)); place(room, C, OX + 14, OY, 0); clearAll(room);
    room.debug(B, { cmd: 'wither', n: WT.max, t: 20, by: A.id });
    tap(room, B, IN.FIRE, 1); run(room, sec(0.6));
    const weak = hitsOn(B, C.id, (e) => e[2] === B.id);
    assert(plain.length === 1 && weak.length === 1, '命中：' + plain.length + '、' + weak.length);
    near(weak[0][3], plain[0][3] * (1 - WT.dealt * WT.max), 1, '凋零 ' + WT.max + ' 層的傷害');
    // 移速：同一段路走 0.5 秒
    farAway(C);
    place(room, B, OX, OY, 0); room.debug(B, { cmd: 'wither', n: 0 });
    B.in.bits = IN.RIGHT; run(room, sec(0.5)); B.in.bits = 0; const d0 = B.x - OX;
    place(room, B, OX, OY, 0); room.debug(B, { cmd: 'wither', n: WT.max, t: 20, by: A.id });
    B.in.bits = IN.RIGHT; run(room, sec(0.5)); B.in.bits = 0; const d1 = B.x - OX;
    room.debug(B, { cmd: 'wither', n: 0 });
    near(d1 / d0, 1 - WT.slow * WT.max, 0.05, '移速倍率');
    return '傷害 ' + plain[0][3] + ' → ' + weak[0][3] + '；0.5 秒走 ' + Math.round(d0) + ' → ' + Math.round(d1) + ' px';
  });

  // ================================================================== 血肉回收
  group('被動「血肉回收」');
  await test('有人死掉的位置留下屍體；生命沒滿時自動吸收 ' + RC.radius + ' px 內最近的一具（穿牆），回復 ' + RC.heal, () => {
    room.corpses.length = 0;
    place(room, A, OX, OY, 0); place(room, B, OX + 60, OY, 0); farAway(C, D, E); run(room, 1);
    room.debug(B, { cmd: 'hp', hp: 1 }); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.4));
    const dead = !B.alive, cps = room.debug(A, {}).corpses;
    const hasB = cps.some((c) => c.id === B.id);
    // 滿血：不吸
    run(room, 3); const keep = room.debug(A, {}).corpses.length;
    room.debug(A, { cmd: 'hp', hp: 300 }); clearAll(room); run(room, 2);
    const rc = ev(A, 'rc');
    assert(dead && hasB, '乙死了、留下屍體：' + JSON.stringify(cps));
    assert(keep === 1, '滿血時不吸收：' + keep);
    assert(rc.length === 1 && rc[0][4] === RC.heal && A.hp === 300 + RC.heal && rc[0][5] === B.id, '吸收：' + JSON.stringify(rc) + ' 生命 ' + A.hp);
    assert(room.corpses.length === 0, '屍體被吸走');
    // 隔著牆、超過距離、太舊
    place(room, A, tw.r.x - 30, tw.cy, 0); room.debug(A, { cmd: 'hp', hp: 200 });
    room.debug(A, { cmd: 'corpse', x: tw.r.x + tw.r.w + 30, y: tw.cy, id: 91 });
    room.debug(A, { cmd: 'corpse', x: tw.r.x - 30 - RC.radius - 20, y: tw.cy, id: 92 });
    room.debug(A, { cmd: 'corpse', x: tw.r.x - 10, y: tw.cy + 10, age: RC.life + 1, id: 93 });
    clearAll(room); run(room, 2);
    const r2 = ev(A, 'rc');
    assert(r2.length === 1 && r2[0][5] === 91, '隔著牆吸收、太遠和太舊的不吸：' + JSON.stringify(r2));
    return '乙的屍體 +' + RC.heal + '；隔牆吸得到';
  });
  await test('兩次吸收至少隔 ' + RC.interval + ' 秒；生命只補到上限', () => {
    room.corpses.length = 0;
    place(room, A, OX, OY, 0); room.debug(A, { cmd: 'hp', hp: A.maxHp - 100 });
    for (let i = 0; i < 3; i++) room.debug(A, { cmd: 'corpse', x: OX + 20 + i * 10, y: OY, id: 80 + i });
    clearAll(room);
    run(room, 1); const n1 = ev(A, 'rc').length;
    run(room, sec(RC.interval) - 2); const n2 = ev(A, 'rc').length;
    run(room, 3); const n3 = ev(A, 'rc').length;
    run(room, sec(RC.interval * 2)); const left = room.corpses.length;
    assert(n1 === 1 && n2 === 1 && n3 === 2, '間隔：' + [n1, n2, n3]);
    assert(A.hp === A.maxHp && left === 1, '補滿就停：' + A.hp + '，剩 ' + left + ' 具');
    const rcs = ev(A, 'rc').map((e) => e[4]);
    return '回復 ' + rcs.join('、') + '（補到 ' + A.maxHp + '）';
  });

  // ================================================================== 莊嚴儀式
  group('Q 莊嚴儀式：祭壇與食腐者');
  await test('蓄力 ' + RITE.charge + ' 秒後在準心的位置立起祭壇，先召喚 ' + RITE.first + ' 隻，之後每 ' + RITE.every + ' 秒 1 隻；冷卻從立起來開始算', () => {
    room.corpses.length = 0;
    place(room, A, OX, OY, 0); farAway(B, C, D, E); room.debug(A, { cmd: 'bfreeze', on: true }); run(room, 1); clearAll(room);
    A.in.d = 150; tap(room, A, IN.SKILL, 2);
    const c5 = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 5);
    const alt0 = room.debug(A, {}).altar;
    run(room, sec(RITE.charge) - 4);
    const early = room.debug(A, {}).brood.length;
    run(room, 6);
    const al = ev(A, 'al', (e) => e[2] === 1), up = room.debug(A, {});
    const cd = cdLeft(room, A);
    run(room, sec(RITE.every * 2));
    const later = room.debug(A, {}).brood.length;
    assert(c5.length === 1 && near2(c5[0][6], OX + 150) && near2(c5[0][7], OY), '開始蓄力的事件帶祭壇的位置：' + JSON.stringify(c5));
    assert(alt0.length === 1 && !alt0[0].up, '蓄力中地上先有一座還沒立起來的祭壇');
    assert(early === 0, '蓄力中沒有召喚');
    assert(al.length === 1 && up.altar[0].up && up.brood.length === RITE.first, '立起來：' + JSON.stringify(up.altar) + ' 隻數 ' + up.brood.length);
    near(cd, RITE.cooldown, 0.3, '冷卻');
    near(up.altar[0].left, RITE.duration, 0.3, '祭壇留的時間');
    assert(later === RITE.first + 2, '每秒一隻：' + later);
    assert(up.brood.every((b) => Math.hypot(b.x - up.altar[0].x, b.y - up.altar[0].y) <= RITE.radius), '召喚在祭壇那一片裡');
    return '祭壇在 (' + Math.round(up.altar[0].x) + ', ' + Math.round(up.altar[0].y) + ')；2 秒後 ' + later + ' 隻';
    function near2(a, b) { return Math.abs(a - b) < 2; }
  });
  await test('祭壇時間到消失；同時最多 ' + RITE.max + ' 隻；每隻最多活 ' + RITE.life + ' 秒', () => {
    room.debug(A, { cmd: 'summon', x: OX + 150, y: OY, n: RITE.max });
    run(room, sec(RITE.every * 2));
    const n = room.debug(A, {}).brood.length;
    clearAll(room);
    run(room, sec(RITE.duration));
    const gone = ev(A, 'al', (e) => e[2] === 4).length, alt = room.debug(A, {}).altar.length;
    run(room, sec(RITE.life - RITE.duration + 1));
    const left = room.debug(A, {}).brood.length, sv = ev(A, 'sv').length;
    assert(n === RITE.max + RITE.first + 2 && n >= RITE.max, '測試指令硬塞的不算，祭壇自己最多補到 max：' + n);
    assert(gone === 1 && alt === 0, '時間到消失');
    assert(left === 0 && sv >= RITE.max, '活滿就崩散：剩 ' + left + '，崩散事件 ' + sv);
    return '最多 ' + n + ' 隻（含測試指令放的）；全部在 ' + RITE.life + ' 秒內崩散';
  });
  await test('蓄力中右鍵取消：祭壇消失、不召喚、冷卻 ' + RITE.cancelCooldown + ' 秒；蓄力中走得慢', () => {
    room.debug(A, { cmd: 'cd0' }); place(room, A, OX, OY, 0); run(room, 1); clearAll(room);
    A.in.d = 120; tap(room, A, IN.SKILL, 2);
    A.in.bits = IN.RIGHT; run(room, sec(0.5)); A.in.bits = 0; const slow = A.x - OX;
    tap(room, A, IN.ALT, 2); run(room, 3);
    const al3 = ev(A, 'al', (e) => e[2] === 3), d = room.debug(A, {});
    const cd = cdLeft(room, A);
    run(room, sec(RITE.charge));
    assert(al3.length === 1 && d.altar.length === 0 && !d.hw, '取消：' + JSON.stringify(al3));
    assert(room.debug(A, {}).brood.length === 0, '沒有召喚');
    near(cd, RITE.cancelCooldown, 0.3, '取消的冷卻');
    place(room, A, OX, OY, 0); A.in.bits = IN.RIGHT; run(room, sec(0.5)); A.in.bits = 0; const norm = A.x - OX;
    near(slow / norm, RITE.chargeMoveMult, 0.1, '蓄力中的移速倍率');
    return '蓄力中 0.5 秒走 ' + Math.round(slow) + ' px（平常 ' + Math.round(norm) + '）';
  });
  await test('食腐者追著敵人打（不打主人）；打死人算主人的；食腐者被打倒不算擊殺、不留屍體', () => {
    room.corpses.length = 0; room.debug(A, { cmd: 'bclear' }); room.debug(A, { cmd: 'bfreeze', on: false });
    place(room, A, OX, OY, 0); place(room, B, OX + 160, OY, Math.PI); farAway(C, D, E);
    const ids = room.debug(A, { cmd: 'summon', x: OX + 20, y: OY, n: 2 }).ids;
    run(room, 1); clearAll(room);
    const k0 = A.kills;
    run(room, sec(4));
    const bites = hitsOn(A, B.id, (e) => ids.indexOf(e[2]) >= 0 && e[7] === WI.scavclaw), onA = hitsOn(A, A.id, (e) => ids.indexOf(e[2]) >= 0);
    near(bites.length ? bites[0][3] : 0, CLAW.damage, 1, '一爪的傷害');
    assert(onA.length === 0, '不打主人');
    room.debug(B, { cmd: 'hp', hp: 2 }); run(room, sec(2));
    const die = ev(A, 'die', (e) => e[1] === B.id);
    assert(die.length === 1 && die[0][2] === A.id && A.kills === k0 + 1, '擊殺算主人的：' + JSON.stringify(die));
    // B 復活後把一隻食腐者打倒
    B.respawnAt = 0; run(room, 2); room.debug(A, { cmd: 'bfreeze', on: true });
    const z = room.byId.get(ids[0]); place(room, B, z.x - 14, z.y, 0); room.debug(B, { cmd: 'noinvuln' });
    room.debug(z, { cmd: 'hp', hp: 1 }); room.corpses.length = 0; clearAll(room);
    const bk = B.kills; tap(room, B, IN.FIRE, 1); run(room, sec(0.6));
    const sv = ev(A, 'sv', (e) => e[1] === z.id);
    assert(!z.alive && sv.length === 1 && sv[0][4] === 1, '食腐者崩散：' + JSON.stringify(sv));
    assert(B.kills === bk && room.corpses.length === 0 && ev(A, 'die', (e) => e[1] === z.id).length === 0, '不算擊殺、不留屍體');
    room.debug(A, { cmd: 'bfreeze', on: false });
    return '咬了乙 ' + bites.length + ' 下（每下 ' + CLAW.damage + '）；乙死了算王的';
  });
  await test('主人的雷球不打自己的食腐者、也不會跳到牠們身上；名單第 9 欄是主人', () => {
    room.debug(A, { cmd: 'bclear' }); room.debug(A, { cmd: 'bfreeze', on: true });
    place(room, A, OX, OY, 0); place(room, B, OX + 120, OY, Math.PI); farAway(C, D, E);
    const ids = room.debug(A, { cmd: 'summon', x: OX + 60, y: OY, n: 1 }).ids.concat(room.debug(A, { cmd: 'summon', x: OX + 140, y: OY + 20, n: 1 }).ids);
    run(room, 1); clearAll(room);
    tap(room, A, IN.FIRE, 1); run(room, sec(0.8));
    const onZ = ev(A, 'hit', (e) => ids.indexOf(e[1]) >= 0), onB = hitsOn(A, B.id, (e) => e[2] === A.id);
    const ros = room.roster().filter((r) => ids.indexOf(r[0]) >= 0);
    room.debug(A, { cmd: 'bclear' }); room.debug(A, { cmd: 'bfreeze', on: false });
    assert(onZ.length === 0 && onB.length === 1, '穿過自己的食腐者打到乙：' + onZ.length + '、' + onB.length);
    assert(ros.length === 2 && ros.every((r) => r[7] === 1 && r[8] === A.id && r[6] === SC.idx), '名單：' + JSON.stringify(ros));
    return '名單 ' + JSON.stringify(ros[0]);
  });
  await test('主人死掉：祭壇崩塌、食腐者全部崩散', () => {
    room.debug(A, { cmd: 'cd0' }); place(room, A, OX, OY, 0); farAway(B, C, D, E); room.debug(A, { cmd: 'bfreeze', on: true }); run(room, 1);
    A.in.d = 150; tap(room, A, IN.SKILL, 2); run(room, sec(RITE.charge) + 4);
    const n = room.debug(A, {}).brood.length; clearAll(room);
    room.debug(A, { cmd: 'hp', hp: 1 }); room.damage(A, B, 10, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true });
    run(room, 2);
    const al2 = ev(A, 'al', (e) => e[2] === 2), sv = ev(A, 'sv'), left = room.debug(A, {}).brood.length;
    A.respawnAt = 0; run(room, 2); room.debug(A, { cmd: 'bfreeze', on: false });
    assert(n === RITE.first && al2.length === 1 && sv.length === n && left === 0, '崩塌：' + JSON.stringify([n, al2.length, sv.length, left]));
    return n + ' 隻一起崩散';
  });

  // ================================================================== 侵蝕風暴
  group('E 枯朽腐敗：侵蝕風暴');
  await test('準心的位置掀起風暴（半徑 ' + BLIGHT.radius + '、' + BLIGHT.duration + ' 秒）：每 ' + BLIGHT.tick + ' 秒 ' + BLIGHT.damage + ' 傷害、疊凋零；範圍外沒事', () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX, OY, 0); place(room, B, OX + 160, OY, 0); place(room, C, OX + 160 + BLIGHT.radius + PR + 10, OY, 0); farAway(D, E);
    run(room, 1); clearAll(room);
    A.in.d = 160; tap(room, A, IN.SKILL2, 2);
    const cs = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1);
    const z = room.debug(A, {}).zones.find((q) => q.kind === 6);
    run(room, sec(BLIGHT.duration) + 3);
    const hb = hitsOn(A, B.id, (e) => e[2] === A.id), hc = hitsOn(A, C.id);
    const n = Math.round(BLIGHT.duration / BLIGHT.tick);
    assert(cs.length === 1 && Math.abs(cs[0][6] - (OX + 160)) < 2, '施放事件帶位置：' + JSON.stringify(cs));
    assert(z && Math.abs(z.r - BLIGHT.radius) < 0.5, '風暴：' + JSON.stringify(z));
    assert(hb.length === n && sum(hb) === n * BLIGHT.damage, '乙每一跳：' + hb.length + ' 跳共 ' + sum(hb));
    assert(hc.length === 0, '範圍外的丙沒事');
    assert(room.debug(B, {}).wt && room.debug(B, {}).wt.n === Math.min(WT.max, n * BLIGHT.stacks), '凋零疊滿');
    near(cdLeft(room, A), BLIGHT.cooldown - BLIGHT.duration, 0.3, '冷卻');
    return n + ' 跳共 ' + sum(hb) + ' 傷害';
  });

  // ================================================================== 即死年
  group('C 即死年');
  await test('倒數 ' + DOOM.delay + ' 秒：區域內生命低於 ' + DOOM.execute * 100 + '% 的直接死亡，其餘受到生命上限 ' + DOOM.damage * 100 + '% 的固定傷害；範圍外沒事', () => {
    room.debug(A, { cmd: 'cd0' });
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, 0); place(room, C, OX + 150, OY + 40, 0); place(room, D, OX + 150 + DOOM.radius + PR + 10, OY, 0); farAway(E);
    room.debug(B, { cmd: 'hp', hp: Math.floor(B.maxHp * DOOM.execute) - 1 }); room.debug(C, { cmd: 'armor', v: 50 });
    run(room, 1); clearAll(room);
    const t0 = room.time;
    A.in.d = 150; tap(room, A, IN.SKILL3, 2);
    run(room, sec(DOOM.delay) - 4);
    const early = ev(A, 'dy').length, bAlive = B.alive;
    run(room, 6);
    const dy = ev(A, 'dy');
    const hc = hitsOn(A, C.id, (e) => e[2] === A.id), die = ev(A, 'die', (e) => e[1] === B.id);
    assert(early === 0 && bAlive, '倒數完之前沒事');
    assert(dy.length === 1 && dy[0][5].join() === String(B.id) && dy[0][6].join() === String(C.id), '結算：' + JSON.stringify(dy));
    assert(die.length === 1 && die[0][2] === A.id, '乙直接死亡');
    assert(hc.length === 1 && hc[0][3] === Math.round(C.maxHp * DOOM.damage) && C.hp === C.maxHp - Math.round(C.maxHp * DOOM.damage), '丙受到重創（不看護甲）：' + JSON.stringify(hc[0]) + ' 生命 ' + C.hp);
    assert(D.hp === D.maxHp, '範圍外的丁沒事');
    room.debug(C, { cmd: 'armor', v: 0 });
    return (Math.round((room.time - t0) * 10) / 10) + ' 秒結算：乙（' + (Math.floor(B.maxHp * DOOM.execute) - 1) + '/' + B.maxHp + '）即死、丙 −' + hc[0][3];
  });
  await test('倒數期間自己打中區域內的敵人：每次縮短 ' + DOOM.cut + ' 秒（最少 ' + DOOM.minDelay + ' 秒）', () => {
    room.debug(A, { cmd: 'cd0' });
    if (!B.alive) { B.respawnAt = 0; run(room, 2); }
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, 0); farAway(C, D, E);
    run(room, 1); clearAll(room);
    const t0 = room.time;
    A.in.d = 150; tap(room, A, IN.SKILL3, 2);
    A.in.bits = IN.FIRE; let tDy = 0; run(room, sec(DOOM.delay), () => { if (!tDy && ev(A, 'dy').length) tDy = room.time - t0; }); A.in.bits = 0;
    const dk = ev(A, 'dk');
    assert(dk.length >= 3 && tDy > 0, '縮短事件：' + dk.length + '，結算 ' + tDy);
    // 最後一次縮短可能把結束時間縮到這一刻之前（那就在這一刻結算），所以結算落在「少算一次」和「全算」之間
    assert(tDy >= DOOM.delay - dk.length * DOOM.cut - 0.05 && tDy <= DOOM.delay - (dk.length - 1) * DOOM.cut + 0.1, '結算時間 ' + tDy + '，縮短 ' + dk.length + ' 次');
    // 下限
    room.debug(A, { cmd: 'cd0' }); place(room, B, OX + 150, OY, 0); run(room, 1);
    const t1 = room.time; tap(room, A, IN.SKILL3, 2);
    const z = room.zones.find((q) => q.kind === 7);
    for (let i = 0; i < 40; i++) room.doomCut(A, B, room.time);
    near(z.until - t1, DOOM.minDelay, 0.08, '最少');
    run(room, sec(DOOM.minDelay) + 2);
    return '打中 ' + dk.length + ' 次 → ' + (Math.round(tDy * 100) / 100) + ' 秒結算';
  });
  await test('施放的人中途死了照樣結算，擊殺算他的', () => {
    room.debug(A, { cmd: 'cd0' });
    if (!B.alive) { B.respawnAt = 0; run(room, 2); }
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, 0); farAway(C, D, E);
    room.debug(B, { cmd: 'hp', hp: 10 }); run(room, 1); clearAll(room);
    A.in.d = 150; tap(room, A, IN.SKILL3, 2);
    room.debug(A, { cmd: 'hp', hp: 1 }); room.damage(A, C, 10, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true });
    const aDead = !A.alive;
    run(room, sec(DOOM.delay) + 2);
    const die = ev(B, 'die', (e) => e[1] === B.id);
    A.respawnAt = 0; run(room, 2);
    assert(aDead && die.length === 1 && die[0][2] === A.id, '照樣結算：' + JSON.stringify(die));
    return '王死了，乙照樣被帶走';
  });

  // ================================================================== 64×64 的角色圖
  group('64×64 的角色圖（public/js/carrion.js）');
  const PO = Carrion.POSE, ACTS = Carrion.ACTS, SZ = Carrion.CELL, FR = [];      // FR[方向 * 格數 + 第幾格]
  for (let d = 0; d < 8; d++) for (let p = 0; p < Carrion.POSES; p++) FR.push(Carrion.frame(KC.look, d, p));
  const fr = (d, p) => FR[d * Carrion.POSES + p], keyOf = (f) => Buffer.from(f.data).toString('latin1');
  const solidNear = (f, q, r) => { let n = 0; const cx = Math.round(q[0]), cy = Math.round(q[1]); for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (x >= 0 && y >= 0 && x < SZ && y < SZ && f.solid[y * SZ + x]) n++; return n; };
  await test('64×64 的格子、8 個方向 × ' + Carrion.POSES + ' 格，玩家的位置在格子正中間（俯視）；每一格都有畫、同一個動作裡每一格都不一樣、身體沒有被格子切到', () => {
    assert(SZ === 64 && Carrion.DIRS === 8 && Carrion.AX === 32 && Carrion.AY === 32 && Carrion.UP === 0, '大小與位置：' + [SZ, Carrion.DIRS, Carrion.AX, Carrion.AY, Carrion.UP]);
    let least = 1e9, cut = 0; const all = new Set();
    for (let d = 0; d < 8; d++) for (const a in ACTS) {
      const seen = new Set();
      for (let i = 0; i < ACTS[a].n; i++) {
        const f = fr(d, ACTS[a].at + i), k = keyOf(f); let n = 0;
        assert(f.data.length === SZ * SZ * 4 && f.solid.length === SZ * SZ, '一格的大小');
        for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) if (f.solid[y * SZ + x]) { n++; if (x === 0 || y === 0 || x === SZ - 1 || y === SZ - 1) cut++; }
        least = Math.min(least, n); seen.add(k); all.add(d + k);
      }
      assert(seen.size === ACTS[a].n, '方向 ' + d + ' 的 ' + a + ' 有重複的格子：' + seen.size + ' / ' + ACTS[a].n);
    }
    assert(least > 700, '每一格的身體至少有幾個像素：' + least);
    assert(cut === 0, '身體碰到格子邊的像素：' + cut);
    return FR.length + ' 格（' + all.size + ' 格不重複，重複的是幾個動作收回來的同一個站姿），身體最少 ' + least + ' 個像素';
  });
  await test('不是舊圖放大：最小的像素單位是 1（放大 2 倍或 4/3 倍的圖，相鄰兩行會大量重複）', () => {
    const f = fr(2, PO.IDLE); let same = 0, rows = 0;
    for (let y = 1; y < SZ; y++) { let ink = 0, eq = true; for (let x = 0; x < SZ; x++) { const i = (y * SZ + x) * 4, j = i - SZ * 4; if (f.data[i + 3]) ink++; if (f.data[i] !== f.data[j] || f.data[i + 1] !== f.data[j + 1] || f.data[i + 3] !== f.data[j + 3]) eq = false; } if (ink > 6) { rows++; if (eq) same++; } }
    assert(rows > 40 && same === 0, '和上一行一模一樣的有 ' + same + ' / ' + rows + ' 行');
    return rows + ' 行都不一樣';
  });
  await test('配色只有灰綠、骨白、近黑的墨綠：沒有紅色、青色，也不鮮豔', () => {
    let red = 0, cyan = 0, vivid = 0, dark = 0, bone = 0, n = 0;
    for (const f of FR) for (let i = 0; i < SZ * SZ; i++) {
      if (f.data[i * 4 + 3] < 40) continue;
      const r = f.data[i * 4], g = f.data[i * 4 + 1], b = f.data[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); n++;
      if (r > g + 30) red++; if (b > r + 26 && b >= g - 4) cyan++; if (mx > 60 && (mx - mn) / mx > 0.42) vivid++;
      if (mx < 60) dark++; if (r > 190 && g > 180 && r >= b) bone++;
    }
    assert(red === 0 && cyan === 0 && vivid === 0, '紅 ' + red + '、青 ' + cyan + '、鮮豔 ' + vivid);
    assert(dark / n > 0.3 && bone / n > 0.003, '近黑 ' + (dark / n).toFixed(2) + '、骨白 ' + (bone / n).toFixed(3));
    return '近黑 ' + Math.round(dark / n * 100) + '%、骨白 ' + (bone / n * 100).toFixed(1) + '%';
  });
  await test('特效的起點對得上圖：每一格的杖頂、兩點目光、兩隻手都在格子裡；手的位置真的有手；杖頂在身體前面，中間空著給魂火', () => {
    let hands = 0, tips = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < Carrion.POSES; p++) {
      const an = Carrion.anchors(d, p), f = fr(d, p);
      for (const q of [an.tip, an.eyes[0], an.eyes[1], an.lh, an.rh, an.head]) assert(q[0] >= 0 && q[1] >= 0 && q[0] < SZ && q[1] < SZ, '方向 ' + d + ' 第 ' + p + ' 格有位置跑出格子：' + JSON.stringify(q));
      if (p >= PO.FALL) continue;
      assert(solidNear(f, an.lh, 3) > 8 && solidNear(f, an.rh, 3) > 8, '方向 ' + d + ' 第 ' + p + ' 格的手沒有對到：' + JSON.stringify([an.lh, an.rh])); hands++;
      assert(solidNear(f, an.tip, 6) >= 20, '方向 ' + d + ' 第 ' + p + ' 格的杖頂旁邊沒有杖：' + JSON.stringify(an.tip)); tips++;
    }
    for (let d = 0; d < 8; d++) {
      const t = Carrion.anchors(d, PO.IDLE).tip, fw = (t[0] - 32) * Math.cos(d * Math.PI / 4) + (t[1] - 32) * Math.sin(d * Math.PI / 4);
      assert(fw > 14 && !fr(d, PO.IDLE).solid[Math.round(t[1]) * SZ + Math.round(t[0])], '方向 ' + d + ' 的杖頂：' + JSON.stringify([t, Math.round(fw)]));
    }
    return hands + ' 格的手、' + tips + ' 格的杖頂都對得上';
  });
  await test('動作：閒置、移動、普攻、蓄力、三個技能、死亡都有自己的影格（比 48×48 那一版多），任何時間都查得到格子，做完回傳 -1', () => {
    const OLD = { IDLE: 8, MOVE: 8, BOLT: 1, WIND: 4, RITE: 1, BLIGHT: 1, DOOM: 1, FALL: 6 };      // 48×48 那一版一共 28 格
    for (const a in OLD) assert(ACTS[a] && ACTS[a].n > OLD[a], a + ' 的格數：' + (ACTS[a] && ACTS[a].n));
    assert(Carrion.POSES > 28 * 4, '一共 ' + Carrion.POSES + ' 格');
    for (const a in ACTS) {
      const A = ACTS[a]; let last = -1;
      assert(Carrion.poseAt(a, -0.01) === -1, a + ' 還沒開始');
      for (let t = 0; t < A.dur - 0.001; t += 0.003) { const p = Carrion.poseAt(a, t); assert(p >= A.at && p < A.at + A.n && p >= last, a + ' 在 ' + t.toFixed(3) + ' 秒是第 ' + p + ' 格'); last = p; }
      assert(last === A.at + A.n - 1, a + ' 沒有走到最後一格');
      const after = Carrion.poseAt(a, A.dur + 0.01); assert(A.loop ? after === A.at : after === -1, a + ' 做完之後：' + after);
    }
    assert(ACTS.IDLE.dur >= 4 && ACTS.MOVE.dur >= 1.5 && ACTS.BOLT.dur <= PLAGUE.cooldown + 0.25 && ACTS.RISE.dur <= RITE.charge, '節奏：站著和走路要慢，舉杖要在蓄力 ' + RITE.charge + ' 秒之內做完');
    return Object.keys(ACTS).map((a) => a + ' ' + ACTS[a].n).join('、');
  });
  await test('長髮、長袍、枯枝各走各的節奏：站著一圈裡擺的次數不一樣、不會同時擺到底；會重複的動作接回第一格不會跳', () => {
    const tops = { hp: [], rp: [], tp: [] }, N = ACTS.IDLE.n;
    for (const k in tops) for (let i = 0; i < N; i++) { const v = (j) => Math.sin(Carrion.poseOf(PO.IDLE + (j + N) % N)[k]); if (v(i) > v(i - 1) && v(i) >= v(i + 1)) tops[k].push(i); }
    assert(tops.hp.length === 3 && tops.rp.length === 2 && tops.tp.length === 1, '一圈擺幾次：' + JSON.stringify(tops));
    for (const i of tops.tp) assert(!(tops.hp.indexOf(i) >= 0 && tops.rp.indexOf(i) >= 0), '同時擺到底：' + JSON.stringify(tops));
    const diff = (a, b) => { let n = 0; for (let i = 0; i < SZ * SZ; i++) if (a.data[i * 4 + 3] !== b.data[i * 4 + 3] || a.data[i * 4 + 1] !== b.data[i * 4 + 1]) n++; return n; }, out = [];
    for (const a of ['IDLE', 'MOVE', 'WIND']) {
      const A = ACTS[a]; let big = 0; for (let i = 0; i + 1 < A.n; i++) big = Math.max(big, diff(fr(2, A.at + i), fr(2, A.at + i + 1)));
      const wrap = diff(fr(2, A.at + A.n - 1), fr(2, A.at)); assert(wrap <= big * 1.15, a + ' 接回第一格變了 ' + wrap + ' 個像素，平常最多 ' + big); out.push(a + ' ' + wrap + '/' + big);
    }
    return '長髮 ' + tops.hp.length + '、長袍 ' + tops.rp.length + '、枯枝 ' + tops.tp.length + ' 次；接回去／平常：' + out.join('、');
  });
  await test('圖變大，判定不變：受擊半徑、身體大小和一般角色一樣', () => {
    const room = mkRoom(), A = join(room, '甲'), B = join(room, '乙'); room.debug(A, { cmd: 'char', id: 'carrion' }); room.debug(B, { cmd: 'char', id: 'vampire' });
    assert(KC.stats.hitR === CFG.HIT_R && room.hitROf(A) === room.hitROf(B) && room.bodyR(A) === room.bodyR(B) && room.hitROf(A) === CFG.HIT_R, '半徑：' + [room.hitROf(A), room.hitROf(B), room.bodyR(A), room.bodyR(B)]);
    return '受擊半徑 ' + room.hitROf(A) + ' px';
  });

  // ================================================================== 喪屍模式
  group('喪屍模式');
  await test('喪屍模式裡食腐者和玩家同一隊，會去打喪屍；名額和喪屍共用編號，不佔真人的人數', () => {
    const zr = new Room('z', { mode: 'zombie', map: 'base', testHooks: true, critMode: 'off', maxPlayers: 8 });
    assert(zr.horde, '喪屍模式的房間');
    const P = join(zr, '王'), Q = join(zr, '乙');
    zr.debug(P, { cmd: 'char', id: 'carrion' });
    run(zr, 2); zr.debug(P, { cmd: 'zfreeze', on: true });
    zr.debug(P, { cmd: 'tp', x: OX, y: OY, aim: 0 });      // 固定在空地上：隨機的出生點旁邊有牆時，食腐者要繞路，3 秒內不一定咬得到
    const zz = zr.debug(P, { cmd: 'zspawn', x: P.x + 60, y: P.y, kind: 'zombie' });
    const ids = zr.debug(P, { cmd: 'summon', x: P.x + 20, y: P.y, n: 2 }).ids;
    const size = zr.size;
    run(zr, sec(3));
    const zm = zr.byId.get(zz.id), sb = zr.byId.get(ids[0]);
    assert(zr.ally(sb, P) && zr.ally(sb, Q) && !zr.ally(sb, zm), '隊伍');
    assert(size === 2 && ids.every((id) => id > zr.maxPlayers && id !== zz.id), '編號與人數：' + JSON.stringify([size, ids, zz.id]));
    const bit = ev(P, 'hit', (e) => e[1] === zz.id && ids.indexOf(e[2]) >= 0);
    assert(bit.length > 0, '食腐者去打喪屍：' + bit.length);
    return '咬了喪屍 ' + bit.length + ' 下';
  });

  finish();
})();
