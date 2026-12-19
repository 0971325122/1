'use strict';
/*
 * PIXEL ARENA V0.2 - 戰鬥系統測試（第 2、4 階段）
 *
 * 真的啟動伺服器、用真正的 Socket.IO 連線當玩家。機器人只送按鍵與瞄準方向。
 * 需要「把人擺到指定位置」「把血量設成多少」的地方用 PA_TEST_HOOKS=1 才有的測試指令（正式環境沒有）。
 * 這個檔案用的是自由軍火的測試房（可以拿任何武器），專心驗證戰鬥規則本身；
 * Loadout 限制、模式、地圖、資料庫在 v02-systems.js。
 */
const H = require('./harness.js');
const { Bot, sleep, assert, near, test, group, IN, FL, STEP } = H;
const W = require('../shared/weapons.js');
const CFG = H.CFG;
const MAP = require('../shared/map.js');
const { WEAPONS, SKILLS, THROWABLES } = W;
const FIST = WEAPONS[10].damage, FIST_SKILL = W.FIST_SKILL_BASE;      // V0.3：拳頭普通攻擊調弱成 10，拳頭技能仍以 20 為基準
const PORT = 4310 + Math.floor(Math.random() * 40);
const F = H.finder(MAP);
const R_P = CFG.PLAYER_R;

const hitsOn = (bot, vid, w) => bot.ev('hit', (e) => e[1] === vid && e[8] !== 3 && (w === undefined || e[7] === w));
const sum = (l) => l.reduce((n, e) => n + e[3], 0);

(async () => {
  console.log('PIXEL ARENA V0.2 戰鬥測試（真實連線，port ' + PORT + '）');
  const srv = await H.startServer(PORT, { PA_TEST_HOOKS: '1', PA_TEST_CRIT: 'off' });
  const A = new Bot('甲', PORT), B = new Bot('乙', PORT), C = new Bot('丙', PORT);
  for (const b of [A, B, C]) { const r = await b.join(); assert(r.ok && r.legacy, '加入測試房失敗'); }
  const lane = F.lane(330), LX = lane.x + 60, LY = lane.y;
  // 第三人平常待的地方：離測試走道遠一點
  let far = null;
  for (let y = 40; y < MAP.PH - 40 && !far; y += 8) for (let x = 40; x < MAP.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 110 && Math.hypot(x - LX, y - LY) < 420 && F.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  const wall = F.thinWall(60);

  async function duel(d, o) {
    o = o || {};
    for (const b of [A, B, C]) await b.ready();
    await A.tp(LX, LY, o.aAim === undefined ? 0 : o.aAim);
    await B.tp(LX + d, LY, o.bAim === undefined ? Math.PI : o.bAim);
    if (o.bHp) await B.dbg({ cmd: 'hp', hp: o.bHp });
    await C.tp(far.x, far.y, 0);
    await sleep(90);
    for (const b of [A, B, C]) b.clear();
  }
  // 乙貼著路障站（被打不會退），甲在他西邊 d px
  async function pinned(d, o) {
    o = o || {};
    for (const b of [A, B, C]) await b.ready();
    const bx = wall.r.x - R_P - 0.2;
    await A.tp(bx - d, wall.cy, 0); await B.tp(bx, wall.cy, Math.PI);
    await B.dbg({ cmd: 'hp', hp: o.bHp || 100000 });
    await C.tp(far.x, far.y, 0);
    await sleep(90);
    for (const b of [A, B, C]) b.clear();
    return bx;
  }
  const fsEv = (bot, id, phase) => bot.ev('fs', (e) => e[1] === id && (phase === undefined || e[3] === phase));

  // ================================================================== 拳頭
  group('第二階段：拳頭（獨立武器）');
  await test('拳頭一拳 10（V0.3 調弱）、短距離、有擊退與受擊硬直', async () => {
    await duel(13); await A.weapon(10); A.clear();
    await A.tap(IN.FIRE);
    await A.waitFor(() => A.flags(B.id) & FL.FLINCH, 600, '乙出現受擊硬直');
    await sleep(500);
    const h = hitsOn(A, B.id, 10); assert(FIST === 10 && h.length === 1 && h[0][3] === 10, '應該剛好一次 10 傷害：' + JSON.stringify(h.map((e) => e[3])));
    const sb = await B.state(); assert(sb.hp === 90, '乙應剩 90，實際 ' + sb.hp);
    const push = sb.x - (LX + 13); assert(push > 2 && push < 10, '拳頭擊退應該很小（約 5 px），實際 ' + push.toFixed(1));
    assert(!(A.flags(B.id) & FL.FLINCH), '硬直沒有結束');
    await duel(30); A.clear(); await A.tap(IN.FIRE); await sleep(400);
    assert(hitsOn(A, B.id).length === 0, '30 px 外不應該打得到（拳頭射程 ' + WEAPONS[10].range + '）');
    return `乙 100 → 90，被推開 ${push.toFixed(1)} px；30 px 外打不到`;
  });
  await test('只打得到面前的人（有方向性）', async () => {
    for (const b of [A, B, C]) await b.reset();
    await A.tp(LX, LY, 0); await B.tp(LX, LY - 13, 0); await sleep(90); A.clear();
    await A.tap(IN.FIRE); await sleep(400);
    assert(hitsOn(A, B.id).length === 0, '乙在側面 90 度，不該被打到');
    A.aim = -Math.PI / 2; await sleep(120); await A.tap(IN.FIRE); await sleep(400);
    assert(hitsOn(A, B.id, 10).length === 1, '轉向乙之後應該打得到');
  });
  await test('按住連續出拳：左右手交替、第 4 拳是收尾重拳、連擊數 1→5', async () => {
    await pinned(11); A.clear();
    await A.hold(IN.FIRE, 1000); await sleep(350);
    const sw = A.ev('sw', (e) => e[1] === A.id);
    assert(sw.length === 5, '1 秒應出 5 拳（每 0.22 秒一拳），實際 ' + sw.length);
    assert(sw.map((e) => e[3]).join() === '0,1,2,3,0', '連段順序不對：' + sw.map((e) => e[3]).join());
    assert(sw.map((e) => e[4]).join() === '0,0,0,1,0', '只有第 4 拳是收尾：' + sw.map((e) => e[4]).join());
    const h = hitsOn(A, B.id, 10);
    assert(h.length === 5 && h.every((e) => e[3] === 10), '應該 5 拳各 10：' + JSON.stringify(h.map((e) => e[3])));
    assert(h.map((e) => e[11]).join() === '1,2,3,4,5', '連擊數應為 1 到 5：' + h.map((e) => e[11]).join());
    assert(h[3][13] === 1 && h[0][13] === 0, '命中事件沒有標出收尾');
    assert(A.me.cb === 5, 'HUD 連擊數應為 5，實際 ' + A.me.cb);
    return '5 拳共 50 傷害，連擊數 5';
  });
  await test('連擊中斷：2.5 秒沒有新的命中就歸零並通知收尾', async () => {
    A.clear(); await sleep(CFG.COMBO_WINDOW * 1000 + 250);
    const c = A.ev('combo', (e) => e[1] === A.id);
    assert(c.length === 1 && c[0][2] === 5, '應收到「5 連擊結束」：' + JSON.stringify(c));
    assert(A.me.cb === 0, '連擊數沒有歸零');
    A.clear(); await A.tap(IN.FIRE); await sleep(300);
    assert(A.ev('sw')[0][3] === 0, '停太久後連段應該從第一拳重來');
    assert(hitsOn(A, B.id)[0][11] === 1, '新的連擊應該從 1 開始');
  });
  await test('連擊中斷：被打暈也會中斷', async () => {
    await pinned(11); await C.tp(wall.r.x - R_P - 11.2, wall.cy - 14, Math.PI / 2); await C.weapon(0); A.clear();
    await A.hold(IN.FIRE, 300); await sleep(200);
    const n = hitsOn(A, B.id).length; assert(n >= 2, '甲應該先打出 2 連擊');
    await C.tap(IN.FIRE);
    try { await A.waitFor(() => A.ev('combo', (e) => e[1] === A.id).length === 1, 800, '甲的連擊被中斷'); }
    catch (e) { const sa = await A.state(), sc = await C.state(); throw new Error(e.message + ' 甲 ' + JSON.stringify([sa.x, sa.y, sa.combo, sa.hp]) + ' 丙 ' + JSON.stringify([sc.x, sc.y, sc.w, sc.aim]) + ' 事件 ' + JSON.stringify(A.events.map((x) => x.slice(0, 5)))); }
    assert(A.ev('combo')[0][2] === n, '中斷時回報的連擊數不對'); await sleep(60); assert(A.me.cb === 0, '連擊數沒有歸零');
    await C.weapon(5);
  });

  // ================================================================== 拳環暴揍
  group('第二階段：拳環暴揍（Knuckle Barrage）');
  // V0.7：技能跟著角色的 Q / E / C，不跟著武器。這幾組用測試指令把保留下來的拳頭技能放進三格 [炎龍貫拳, 暴揍或痛扁, 超速]，拿著拳頭測
  await A.dbg({ cmd: 'skills', k: ['dragon', 'barrage', 'rush'] });
  for (const b of [B, C]) await b.dbg({ cmd: 'skills', k: ['dragon', 'barrage', 'rush'] });
  await A.weapon(10);
  let barrageNote = '';
  await test('完整流程：抓住正面的人、壓制 3 秒、每秒一拳共 3 × 20 = 60', async () => {
    await duel(14); A.clear(); B.clear();
    await A.tap(IN.SKILL2);
    await A.waitFor(() => fsEv(A, A.id, 1).length === 1, 500, '拳環暴揍發動');
    const st = fsEv(A, A.id, 1)[0]; assert(st[2] === 1 && st[4] === B.id, '事件內容不對：' + JSON.stringify(st));
    const t0 = st.t;
    // 被壓制的人拼命按：移動、開火、換武器、放技能
    B.bits = IN.RIGHT | IN.FIRE | IN.SKILL3; B.socket.emit('w', 0); A.bits = IN.LEFT;
    await sleep(1500);
    assert(A.flags(A.id) & FL.GRAB, '甲沒有顯示施放中'); assert(A.flags(B.id) & FL.DOWN, '乙沒有顯示被壓制');
    const mid = await B.state(), amid = await A.state();
    near(mid.x, LX + SKILLS.barrage.holdDist, 0.6, '乙被固定的位置'); near(amid.x, LX, 0.6, '甲施放中的位置');
    assert(mid.w === 5, '被壓制時換了武器');
    await A.waitFor(() => fsEv(A, A.id, 2).length === 1, 2200, '拳環暴揍結束');
    const en = fsEv(A, A.id, 2)[0]; assert(en[5] === 0, '應該是正常結束：' + JSON.stringify(en));
    const dur = en.t - t0; near(dur, 3000, 160, '壓制時間（毫秒）');
    const h = hitsOn(A, B.id, 17);
    assert(h.length === 3 && h.every((e) => e[3] === 20), '應該剛好 3 拳各 20：' + JSON.stringify(h.map((e) => e[3])));
    h.forEach((e, i) => near(e.t - t0, (i + 1) * 1000, 160, '第 ' + (i + 1) + ' 拳的時間（毫秒）'));
    assert(B.ev('sw', (e) => e[1] === B.id).length === 0 && B.ev('shot', (e) => e[1] === B.id).length === 0 && fsEv(B, B.id).length === 0, '乙在被壓制時還能攻擊或放技能');
    assert((await B.state()).hp === 40, '乙應剩 40');
    near(A.me.cds[1], SKILLS.barrage.cooldown - 3, 0.5, '冷卻剩餘秒數');
    await sleep(700); B.bits = 0; A.bits = 0;
    assert(!(A.flags(B.id) & FL.DOWN) && !(A.flags(A.id) & FL.GRAB), '結束後沒有放開');
    assert((await B.state()).x > mid.x + 15, '放開後乙應該可以移動');
    barrageNote = `壓制 ${(dur / 1000).toFixed(2)} 秒，3 拳在 ${h.map((e) => ((e.t - t0) / 1000).toFixed(2)).join(' / ')} 秒，乙 100 → 40`;
    return barrageNote;
  });
  await test('面前沒有合法目標：揮空，只進 2 秒短冷卻', async () => {
    await duel(14, { aAim: Math.PI }); A.clear();
    await A.tap(IN.SKILL2); await sleep(250);
    assert(fsEv(A, A.id, 0).length === 1 && fsEv(A, A.id, 1).length === 0, '背對目標不該抓得到');
    assert(A.me.cds[1] > 1.2 && A.me.cds[1] <= SKILLS.barrage.whiffCooldown, '揮空冷卻應約 2 秒，實際 ' + A.me.cds[1]);
    assert((await B.state()).hp === 100, '乙不該受傷');
  });
  await test('目標中途死亡：立刻結束，之後不再有傷害', async () => {
    await duel(14, { bHp: 30 }); A.clear();
    await A.tap(IN.SKILL2);
    await A.waitFor(() => A.ev('die', (e) => e[1] === B.id).length === 1, 2600, '乙被打倒');
    await sleep(120);
    const en = fsEv(A, A.id, 2); assert(en.length === 1 && en[0][5] === 1, '應該因為目標死亡而結束：' + JSON.stringify(en));
    near(en[0].t - fsEv(A, A.id, 1)[0].t, 2000, 160, '結束時間（毫秒）');
    assert(!(A.flags(A.id) & FL.GRAB), '甲沒有恢復自由');
    await sleep(1400);
    assert(hitsOn(A, B.id).length === 2, '目標死後還有傷害：' + hitsOn(A, B.id).length + ' 次');
    return '第 2 拳打倒後立刻結束，沒有第 3 拳';
  });
  await test('施放者中途死亡：立刻放開，目標不再受傷', async () => {
    await duel(14); await A.dbg({ cmd: 'hp', hp: 20 });
    await C.tp(LX - 50, LY, 0); await C.weapon(5); await sleep(60); A.clear(); C.clear();
    await A.tap(IN.SKILL2); await A.waitFor(() => fsEv(A, A.id, 1).length === 1, 500, '發動');
    await sleep(450); await C.tap(IN.FIRE);
    await C.waitFor(() => C.ev('die', (e) => e[1] === A.id).length === 1, 800, '甲被丙打倒');
    await sleep(150);
    const en = fsEv(C, A.id, 2); assert(en.length === 1 && en[0][5] === 2, '應該因為施放者死亡而中斷：' + JSON.stringify(en));
    assert(!(C.flags(B.id) & FL.DOWN), '乙沒有被放開');
    await sleep(1500);
    assert(hitsOn(C, B.id).length === 0 && (await B.state()).hp === 100, '施放者死後乙還在受傷');
  });
  await test('同一個人不會被兩個人同時抓住（兩人同時發動只成立一個）', async () => {
    await duel(14); await C.tp(LX + 28, LY, Math.PI); await C.weapon(10); await sleep(90); A.clear(); C.clear();
    A.once |= IN.SKILL2; C.once |= IN.SKILL2;
    await sleep(3400);
    const starts = fsEv(A, A.id, 1).concat(fsEv(A, C.id, 1)), whiffs = fsEv(A, A.id, 0).concat(fsEv(A, C.id, 0));
    assert(starts.length === 1, '應該只有一個人抓到，實際 ' + starts.length); assert(whiffs.length === 1, '另一個人應該揮空');
    const h = hitsOn(A, B.id, 17); assert(h.length === 3 && sum(h) === 60, '乙應該只吃 3 拳共 60，實際 ' + h.length + ' 拳 ' + sum(h));
    assert(h.every((e) => e[2] === starts[0][1]), '傷害來自不只一個人');
    await C.weapon(5);
    return `${starts[0][1] === A.id ? '甲' : '丙'}抓到，另一人揮空；乙只受 60`;
  });
  await test('兩人面對面同時發動：只有一方成立，沒有互抓', async () => {
    await duel(14); await B.weapon(10); A.clear(); B.clear();
    A.once |= IN.SKILL2; B.once |= IN.SKILL2;
    await sleep(3500);
    const starts = fsEv(A, A.id, 1).concat(fsEv(A, B.id, 1)); assert(starts.length === 1, '成立的抓取應該只有一個，實際 ' + starts.length);
    const sa = await A.state(), sb = await B.state();
    assert(sa.hp + sb.hp === 140, '兩人合計應該只損失 60，實際 ' + (200 - sa.hp - sb.hp));
    await B.weapon(5);
  });
  await test('控制時間不能靠封包延長；剛被放開的人 2 秒內不能再被抓', async () => {
    await duel(14); await C.tp(LX + 28, LY, Math.PI); await C.weapon(10); await sleep(90); A.clear(); C.clear();
    await A.tap(IN.SKILL2); await A.waitFor(() => fsEv(A, A.id, 1).length === 1, 500, '發動');
    const t0 = fsEv(A, A.id, 1)[0].t;
    // 施放者一直重按技能、亂送自製封包，想把控制拖長
    const spam = setInterval(() => { A.once |= IN.SKILL2; A.socket.emit('fs', [A.id, 1, 1, B.id]); A.socket.emit('grab', { target: B.id, time: 99 }); }, 150);
    await A.waitFor(() => !(A.flags(B.id) & FL.DOWN) && Date.now() - t0 > 500, 4000, '乙被放開');
    const held = Date.now() - t0; clearInterval(spam);
    near(held, 3000, 200, '乙被壓制的時間（毫秒）');
    await C.tap(IN.SKILL2); await sleep(300);          // 丙立刻想接著抓
    assert(fsEv(C, C.id, 1).length === 0 && fsEv(C, C.id, 0).length === 1, '剛被放開的人不該馬上又被抓');
    await sleep(2600);
    assert(fsEv(A, A.id, 1).length === 1, '冷卻中還能再發動');
    assert(hitsOn(A, B.id).length === 3, '乙受到的拳數不是 3');
    await C.weapon(5);
    return `重按與自製封包都沒用，壓制 ${(held / 1000).toFixed(2)} 秒`;
  });

  // ================================================================== 痛扁在地
  group('第二階段：痛扁在地（Ground Pound Combo）');
  await A.dbg({ cmd: 'skills', k: ['dragon', 'pound', 'rush'] });
  let poundNote = '';
  await test('完整流程：自動四連擊（三拳＋重拳收尾）各 20 共 80，不用連按', async () => {
    await duel(14); A.clear();
    await A.tap(IN.SKILL2);
    await A.waitFor(() => fsEv(A, A.id, 1).length === 1, 500, '痛扁在地發動');
    const st = fsEv(A, A.id, 1)[0]; assert(st[2] === 2 && st[4] === B.id, '事件內容不對'); const t0 = st.t;
    await A.waitFor(() => fsEv(A, A.id, 2).length === 1, 2600, '痛扁在地結束');
    const en = fsEv(A, A.id, 2)[0]; assert(en[5] === 0, '應該正常收尾');
    near(en.t - t0, SKILLS.pound.duration * 1000, 160, '總時間（毫秒）');
    const h = hitsOn(A, B.id, 18);
    assert(h.length === 4 && h.every((e) => e[3] === 20), '應該剛好 4 下各 20：' + JSON.stringify(h.map((e) => e[3])));
    h.forEach((e, i) => near(e.t - t0, SKILLS.pound.hitTimes[i] * 1000, 160, '第 ' + (i + 1) + ' 下的時間（毫秒）'));
    assert(h.map((e) => e[13]).join() === '0,0,0,1', '只有第 4 下是重拳收尾：' + h.map((e) => e[13]).join());
    await sleep(700);
    const sb = await B.state(); assert(sb.hp === 20, '乙應剩 20，實際 ' + sb.hp);
    assert(sb.x > LX + SKILLS.pound.holdDist + 12, '收尾重拳應該把乙打退，實際位置 ' + (sb.x - LX).toFixed(1));
    assert(!(A.flags(B.id) & FL.DOWN) && !(A.flags(A.id) & FL.GRAB), '雙方沒有恢復');
    near(A.me.cds[1], SKILLS.pound.cooldown - SKILLS.pound.duration - 0.7, 0.5, '冷卻剩餘秒數');
    poundNote = `4 下在 ${h.map((e) => ((e.t - t0) / 1000).toFixed(2)).join(' / ')} 秒，乙 100 → 20，收尾後退 ${(sb.x - LX - SKILLS.pound.holdDist).toFixed(0)} px`;
    return poundNote;
  });
  await test('目標提前死亡：立刻結束，不會打屍體；3 秒後正常重生', async () => {
    await duel(14, { bHp: 30 }); A.clear();
    await A.tap(IN.SKILL2);
    await A.waitFor(() => A.ev('die', (e) => e[1] === B.id).length === 1, 1500, '乙被打倒'); const died = Date.now();
    await sleep(150);
    const en = fsEv(A, A.id, 2); assert(en.length === 1 && en[0][5] === 1, '應該因目標死亡而結束');
    assert(!(A.flags(A.id) & FL.GRAB), '甲沒有恢復自由');
    await sleep(1300); assert(hitsOn(A, B.id).length === 2, '目標死後還有傷害');
    await A.waitFor(() => A.flags(B.id) & FL.ALIVE, 2500, '乙重生');
    near(Date.now() - died, CFG.RESPAWN_TIME * 1000, 250, '重生時間（毫秒）');
    const sb = await B.state(); assert(sb.hp === 100 && sb.invuln, '重生後應該滿血而且有短暫保護');
    return '第 2 下打倒後就停，乙 3 秒後滿血重生';
  });
  await test('施放者中途死亡：技能中止，目標只吃到已經發生的那幾下', async () => {
    await duel(14); await A.dbg({ cmd: 'hp', hp: 20 });
    await C.tp(LX - 50, LY, 0); await C.weapon(5); await sleep(60); A.clear(); C.clear();
    await A.tap(IN.SKILL2); await A.waitFor(() => fsEv(A, A.id, 1).length === 1, 500, '發動');
    await sleep(520); await C.tap(IN.FIRE);
    await C.waitFor(() => C.ev('die', (e) => e[1] === A.id).length === 1, 800, '甲被丙打倒');
    await sleep(1500);
    const en = fsEv(C, A.id, 2); assert(en.length === 1 && en[0][5] === 2, '應該因施放者死亡而中止');
    assert(hitsOn(C, B.id, 18).length === 1 && (await B.state()).hp === 80, '乙應該只吃到第 1 下');
  });
  await A.dbg({ cmd: 'skills', k: ['dragon', 'barrage', 'rush'] });

  // ================================================================== 超速
  group('第二階段：超速（Overdrive Rush）');
  let rushNote = '';
  await test('命中：沿瞄準方向衝刺，撞到的第一個人受到拳頭 300%（60）並被撞飛', async () => {
    await duel(80); A.clear();
    await A.tap(IN.SKILL3);
    await A.waitFor(() => fsEv(A, A.id, 2).length === 1, 900, '衝刺結束');
    await sleep(600);
    const st = fsEv(A, A.id, 1)[0], en = fsEv(A, A.id, 2)[0]; assert(st[2] === 3 && en[4] === B.id, '事件內容不對');
    const h = hitsOn(A, B.id); assert(h.length === 1 && h[0][3] === 60 && h[0][7] === 19, '應該剛好一次 60 傷害：' + JSON.stringify(h.map((e) => [e[3], e[7]])));
    assert(h[0][3] === FIST_SKILL * SKILLS.rush.damageMult, '不是拳頭技能基準傷害的 300%');
    const sa = await A.state(), sb = await B.state();
    assert(sb.hp === 40, '乙應剩 40'); assert(sa.x > LX + 55 && sa.x < LX + 80, '甲應該停在撞到人的地方，實際 ' + (sa.x - LX).toFixed(1));
    assert(sb.x > LX + 80 + 25, '乙應該被撞飛，實際只退 ' + (sb.x - LX - 80).toFixed(1));
    near(A.me.cds[2], SKILLS.rush.cooldown - 0.8, 0.5, '冷卻剩餘秒數');
    rushNote = `甲衝 ${(sa.x - LX).toFixed(0)} px 撞上乙：60 傷害，乙被撞飛 ${(sb.x - LX - 80).toFixed(0)} px`;
    return rushNote;
  });
  await test('未命中：衝完設定的距離，不造成任何傷害，一樣進冷卻', async () => {
    await duel(210); A.clear();
    await A.tap(IN.SKILL3);
    await A.waitFor(() => fsEv(A, A.id, 2).length === 1, 900, '衝刺結束'); await sleep(300);
    assert(fsEv(A, A.id, 2)[0][4] === 0, '不該有命中目標');
    assert(A.ev('hit').length === 0 && (await B.state()).hp === 100, '未命中卻造成傷害');
    near((await A.state()).x - LX, SKILLS.rush.distance, 2.5, '衝刺距離');
    assert(A.me.cds[2] > 6.5, '未命中也要進冷卻，實際 ' + A.me.cds[2]);
    return `衝了 ${((await A.state()).x - LX).toFixed(1)} px，沒有傷害`;
  });
  await test('不能穿牆：撞到路障就停，牆後的人不受傷', async () => {
    for (const b of [A, B, C]) await b.reset();
    const r = wall.r;
    await A.tp(r.x - 50, wall.cy, 0); await B.tp(r.x + r.w + R_P + 0.3, wall.cy, Math.PI); await sleep(90); A.clear();
    await A.tap(IN.SKILL3);
    await A.waitFor(() => fsEv(A, A.id, 2).length === 1, 900, '衝刺結束'); await sleep(200);
    const sa = await A.state();
    assert(sa.x <= r.x - R_P + 0.05, '甲穿過路障了：x=' + sa.x.toFixed(1) + '，路障在 ' + r.x);
    assert(sa.x > r.x - R_P - 3, '甲沒有衝到路障前');
    assert(A.ev('hit').length === 0 && (await B.state()).hp === 100, '牆後的乙受傷了');
    return `停在路障前 ${(r.x - R_P - sa.x).toFixed(1)} px`;
  });
  await test('一次衝刺只造成一次傷害（路上有兩個人也只撞第一個）', async () => {
    await duel(60); await C.tp(LX + 67, LY, Math.PI); await sleep(90); A.clear();
    await A.tap(IN.SKILL3); await sleep(900);
    const h = A.ev('hit', (e) => e[2] === A.id && e[7] === 19);
    assert(h.length === 1 && h[0][1] === B.id && h[0][3] === 60, '應該只有乙吃一次 60：' + JSON.stringify(h.map((e) => [e[1], e[3]])));
    assert((await C.state()).hp === 100, '第二個人也受傷了');
  });
  await test('連按兩次只會發動一次；兩人對衝也只結算一次傷害', async () => {
    await duel(210); A.clear();
    A.once |= IN.SKILL3; await sleep(70); A.once |= IN.SKILL3; await sleep(70); A.once |= IN.SKILL3; await sleep(900);
    assert(fsEv(A, A.id, 1).length === 1, '連按發動了 ' + fsEv(A, A.id, 1).length + ' 次');
    await duel(100); A.clear();
    A.once |= IN.SKILL3; B.once |= IN.SKILL3; await sleep(1000);
    const h = A.ev('hit', (e) => e[7] === 19);
    assert(h.length === 1 && h[0][3] === 60, '對衝應該只結算一次 60：' + JSON.stringify(h.map((e) => [e[1], e[2], e[3]])));
    const sa = await A.state(), sb = await B.state(); assert(sa.hp + sb.hp === 140, '兩人合計損失不是 60');
    return '對衝時先撞到的一方得分，另一方的衝刺被打斷';
  });
  await test('三個技能各自獨立冷卻（暴揍 10 秒、痛扁 12 秒、超速 8 秒、炎龍貫拳 9 秒）', async () => {
    assert(SKILLS.barrage.cooldown === 10 && SKILLS.pound.cooldown === 12 && SKILLS.rush.cooldown === 8 && SKILLS.dragon.cooldown === 9, '設定值不符規格');
    await duel(14); A.clear();
    await A.tap(IN.SKILL2); await sleep(3300);          // 暴揍用掉了
    await A.tap(IN.SKILL3); await sleep(500);            // 超速不受影響
    assert(fsEv(A, A.id, 1).length === 2, '暴揍冷卻中，超速應該還能用');
    A.bits = IN.SKILL; await sleep(600); A.bits = 0; await sleep(700);    // 炎龍貫拳也不受影響（按住蓄力、放開出拳）
    assert(A.ev('sk', (e) => e[1] === A.id && e[2] === 2 && e[3] === 5).length === 1, '炎龍貫拳應該還能用：' + JSON.stringify(A.ev('sk')));
    const c = A.me.cds; assert(c[0] > 5 && c[1] > 3.5 && c[2] > 4.5, '三個冷卻應該各自倒數：' + JSON.stringify(c));
    assert(Math.abs(c[0] - c[1]) > 0.3 && Math.abs(c[1] - c[2]) > 0.3, '冷卻沒有各自獨立：' + JSON.stringify(c));
    return 'HUD 冷卻 [炎龍貫拳, 暴揍, 超速] = ' + JSON.stringify(c);
  });

  // ================================================================== V0.3 新技能走真連線
  group('V0.3：全員——處刑！和抽筋剝皮（真連線，和瀏覽器同一套協定）');
  await test('全員——處刑！：輸入帶第 4 個數字（準心距離）→ 蓄滿 5 秒放開 → 跳到圓圈處 → 範圍傷害，三個客戶端都收到', async () => {
    await A.dbg({ cmd: 'skills', k: ['execute', 'barrage', 'rush'] });
    await duel(150, { bHp: 200 }); A.clear(); B.clear(); C.clear();
    A.aimD = 150; A.bits = IN.SKILL;
    await sleep(2500);
    const mid = B.row(A.id);
    assert(mid && (mid[6] & FL.CHARGE), '乙應該看得到甲在蓄力：' + JSON.stringify(mid));
    assert(!(mid[6] & FL.CHARGED), '2.5 秒不該蓄滿');
    await sleep(2800);
    assert(B.row(A.id)[6] & FL.CHARGED, '5 秒後蓄滿旗標要亮');
    assert(A.me.ch === 1, '自己的蓄力條應該滿了：' + A.me.ch);
    A.bits = 0; await sleep(1500);
    const up = B.ev('xl', (e) => e[1] === A.id && e[2] === 1)[0], down = B.ev('xl', (e) => e[1] === A.id && e[2] === 2)[0];
    assert(up && down, '乙應該收到起跳和落地：' + JSON.stringify(B.ev('xl')));
    assert(Math.abs(up[3] - (LX + 150)) <= 3 && Math.abs(up[4] - LY) <= 3, '落點應該在準心距離 150 的地方：' + JSON.stringify(up));
    assert(C.ev('xl', (e) => e[1] === A.id).length === 2, '第三人也應該收到起跳和落地');
    const h = hitsOn(A, B.id);
    assert(h.length === 1 && h[0][3] === SKILLS.execute.damageMax, '乙在落點正中間，應該吃滿 ' + SKILLS.execute.damageMax + '：' + JSON.stringify(h));
    const st = await A.state();
    assert(Math.hypot(st.x - (LX + 150), st.y - LY) < 14, '甲應該落在圓圈附近：' + st.x + ',' + st.y);
    assert(A.me.cds[0] > 17, '應該進 20 秒冷卻：' + JSON.stringify(A.me.cds));
    A.aimD = null;
    return '落點 (' + Math.round(up[3] - LX) + ', ' + Math.round(up[4] - LY) + ')、滯空 ' + up[5] + ' 秒、乙受到 ' + h[0][3] + '、冷卻剩 ' + A.me.cds[0];
  });
  await test('抽筋剝皮：拿匕首貼身蓄力 2 秒 → 抓住處刑三刀共 80，被抓的人動不了', async () => {
    await A.dbg({ cmd: 'skills', k: ['flay', 'barrage', 'rush'] });           // V0.7：把保留下來的抽筋剝皮放進 Q
    await duel(16, { bHp: 200 }); await A.weapon(2); A.clear(); B.clear();     // 2 = 匕首
    assert(A.me.ks.join() === 'flay,barrage,rush', 'Q 應該是抽筋剝皮：' + JSON.stringify(A.me.ks));
    A.bits = IN.SKILL; await sleep(2250);
    const g = fsEv(B, A.id, 1);
    assert(g.length === 1 && g[0][2] === 6 && g[0][4] === B.id, '蓄滿 2 秒應該抓住乙：' + JSON.stringify(B.ev('fs')));
    const bx = (await B.state()).x; B.bits = IN.RIGHT; await sleep(700); B.bits = 0;
    assert(Math.abs((await B.state()).x - bx) < 3, '被抓的人不該走得動');
    A.bits = 0; await sleep(1100);
    const h = hitsOn(A, B.id), sum = h.reduce((n, e) => n + e[3], 0);
    assert(h.length === 3 && sum === 80, '應該三刀共 80：' + JSON.stringify(h.map((e) => e[3])));
    assert((await B.state()).hp === 120, '乙應該剩 120：' + (await B.state()).hp);
    assert(fsEv(B, A.id, 2).length === 1, '處刑結束要通知');
    assert(A.me.cds[0] > 11, '抽筋剝皮應該進 14 秒冷卻：' + JSON.stringify(A.me.cds));
    await A.weapon(10);
    assert(A.me.ks.join() === 'flay,barrage,rush' && A.me.cds[0] > 10, '換成拳頭，技能列和冷卻都不變（V0.7 起技能跟著角色）：' + JSON.stringify([A.me.ks, A.me.cds]));
    const left = A.me.cds[0];
    await A.dbg({ cmd: 'skills', k: ['dragon', 'barrage', 'rush'] });
    return '三刀 ' + h.map((e) => e[3]).join(' + ') + ' = ' + sum + '；換成拳頭，抽筋剝皮還在 Q、冷卻還剩 ' + left;
  });

  // ================================================================== 碎顱猛擊（V0.3 拿掉）
  group('V0.3：碎顱猛擊已經拿掉');
  await test('沒有碎顱猛擊：設定裡只剩一個不能用的佔位；技能格是空的時按技能鍵沒有反應', async () => {
    assert(W.SKILL === null && WEAPONS[9].type === 'retired', '碎顱猛擊的設定還在');
    assert(!SKILLS.skull && Object.keys(SKILLS).join() === 'barrage,pound,rush,execute,dragon,flay,headshot', '技能表不對：' + Object.keys(SKILLS).join());
    await A.dbg({ cmd: 'skills', k: null });                                 // 測試相容房的基礎體格：三格都是空的
    await duel(20); await A.weapon(5); A.clear();
    A.bits = IN.SKILL; await sleep(950); A.bits = 0; await sleep(900);
    assert(A.ev('sk', (e) => e[1] === A.id).length === 0 && fsEv(A, A.id).length === 0, '空的技能格不該有技能');
    assert(hitsOn(A, B.id).length === 0 && (await B.state()).hp === 100, '乙不該受傷');
    assert(A.me.ks.every((k) => !k), '技能列應該是空的：' + JSON.stringify(A.me.ks));
    await A.dbg({ cmd: 'skills', k: ['dragon', 'barrage', 'rush'] });
    await A.weapon(10);
    return '技能格是空的：按 Q 沒有反應';
  });

  // ================================================================== 街機式戰鬥
  group('第二階段：連段、暴擊、擊退、受擊反應');
  await test('各近戰武器有自己的連段（最後一段是收尾）', async () => {
    const out = [];
    for (const idx of [0, 1, 2, 3]) {
      const w = WEAPONS[idx], L = w.chain.length;
      await pinned(11); await A.weapon(idx); A.clear();
      await A.hold(IN.FIRE, (L + 0.5) * w.cooldown * 1000); await sleep(w.windup * 1000 + 350);
      const sw = A.ev('sw', (e) => e[1] === A.id && e[2] === idx);
      assert(sw.length === L + 1, w.name + ' 應出 ' + (L + 1) + ' 下，實際 ' + sw.length);
      const want = []; for (let i = 0; i <= L; i++) want.push(i % L);
      assert(sw.map((e) => e[3]).join() === want.join(), w.name + ' 連段順序不對：' + sw.map((e) => e[3]).join());
      assert(sw[L - 1][4] === 1 && sw[0][4] === 0, w.name + ' 的收尾沒有標出來');
      const h = hitsOn(A, B.id, idx); assert(h.length === L + 1 && h.every((e) => e[3] === w.damage), w.name + ' 每下應 ' + w.damage + '：' + JSON.stringify(h.map((e) => e[3])));
      assert(h[h.length - 1][11] === L + 1, w.name + ' 連擊數不對');
      out.push(w.name + ' ' + L + ' 段');
    }
    await A.weapon(10);
    return out.join('、');
  });
  await test('霰彈槍一發多顆彈丸只算 1 次連擊', async () => {
    await duel(28, { bHp: 100000 }); await A.weapon(8); A.clear();
    await A.tap(IN.FIRE); await sleep(500);
    const h = hitsOn(A, B.id, 8); assert(h.length >= 6, '彈丸命中太少'); assert(h.every((e) => e[11] === 1), '同一發的彈丸重複累加連擊：' + h.map((e) => e[11]).join());
    assert(A.me.cb === 1, 'HUD 連擊數應為 1');
  });
  await test('暴擊由伺服器決定：傷害 ×1.5；技能、抓取不會暴擊', async () => {
    assert(CFG.CRIT_CHANCE === 0.05 && CFG.CRIT_MULT === 1.5, '設定值不符規格');
    await A.dbg({ cmd: 'crit', mode: 'always' });
    await duel(40, { bHp: 100000 }); await A.weapon(5); A.clear();
    await A.tap(IN.FIRE); await sleep(400);
    let h = hitsOn(A, B.id, 5); assert(h.length === 1 && h[0][3] === 30 && h[0][10] === 1, '手槍暴擊應為 30：' + JSON.stringify(h.map((e) => [e[3], e[10]])));
    await duel(13, { bHp: 100000 }); await A.weapon(10); A.clear(); await A.tap(IN.FIRE); await sleep(400);
    h = hitsOn(A, B.id, 10); assert(h.length === 1 && h[0][3] === 15 && h[0][10] === 1, '拳頭暴擊應為 15');
    await duel(14, { bHp: 100000 }); A.clear(); await A.tap(IN.SKILL3); await sleep(700);
    h = hitsOn(A, B.id, 19); assert(h.length === 1 && h[0][3] === 60 && h[0][10] === 0, '超速不應該暴擊');
    await A.dbg({ cmd: 'crit', mode: 'off' });
    return '手槍 20 → 30、拳頭 10 → 15；超速維持 60';
  });
  await test('暴擊機率約 5%（衝鋒槍連打 200 發統計）', async () => {
    await A.dbg({ cmd: 'crit', mode: 'normal' });
    await pinned(30, { bHp: 1000000 }); await A.weapon(14); await A.dbg({ cmd: 'ammo', mag: 260, res: 0 }); A.clear();   // 乙貼牆站，不會被子彈越推越遠
    await A.hold(IN.FIRE, 200 * WEAPONS[14].cooldown * 1000 + 300); await sleep(400);
    await A.dbg({ cmd: 'crit', mode: 'off' });
    const h = hitsOn(A, B.id, 14), crits = h.filter((e) => e[10] === 1);
    assert(h.length >= 150, '命中數太少：' + h.length);
    assert(h.every((e) => (e[10] === 1 ? e[3] === 18 : e[3] === 12)), '出現 12、18 以外的傷害');
    assert(crits.length >= 1 && crits.length <= 32, '暴擊次數不像 5%：' + crits.length + ' / ' + h.length);
    return `${h.length} 發命中，其中 ${crits.length} 發暴擊（${(crits.length / h.length * 100).toFixed(1)}%）`;
  });
  await test('擊退各有不同：匕首 < 拳頭 < 球棍 < 鐵鎚；牆擋得住擊退', async () => {
    const d = {};
    for (const idx of [2, 10, 0, 12]) {
      await duel(12, { bHp: 100000 }); await A.weapon(idx); A.clear();
      await A.tap(IN.FIRE); await A.waitFor(() => hitsOn(A, B.id, idx).length === 1, 1500, WEAPONS[idx].name + ' 命中'); await sleep(800);
      d[idx] = (await B.state()).x - (LX + 12);
    }
    assert(d[2] < d[10] && d[10] < d[0] && d[0] < d[12], '擊退大小順序不對：' + JSON.stringify(d));
    assert(d[2] < 5, '匕首擊退應該極低：' + d[2].toFixed(1)); assert(d[12] > 25, '鐵鎚擊退應該很高：' + d[12].toFixed(1));
    const bx = await pinned(11); A.clear(); await A.tap(IN.FIRE); await sleep(1600);       // 鐵鎚把貼牆的人往牆裡打
    assert(hitsOn(A, B.id, 12).length === 1, '鐵鎚沒有命中'); assert((await B.state()).x <= bx + 0.3, '乙被打進牆裡了');
    await A.weapon(10);
    return `匕首 ${d[2].toFixed(1)}、拳頭 ${d[10].toFixed(1)}、球棍 ${d[0].toFixed(1)}、鐵鎚 ${d[12].toFixed(1)} px`;
  });
  await test('受擊反應：重擊會短暫打暈（期間不能出手），但不會長時間鎖住', async () => {
    const maxStun = Math.max.apply(null, WEAPONS.filter((w) => w.type === 'melee').map((w) => (w.stun || 0) + Math.max.apply(null, (w.chain || [{}]).map((s) => s.stun || 0))));
    assert(maxStun <= 0.35, '普通武器的暈眩不該超過 0.35 秒，目前最長 ' + maxStun);
    await duel(12, { bHp: 100000 }); await A.weapon(12); await B.weapon(5); A.clear(); B.clear();
    const t = setInterval(() => { B.once |= IN.FIRE; }, 70);   // 乙一直連點開火（手槍是半自動，每點一下才打一發）
    await A.tap(IN.FIRE); await A.waitFor(() => hitsOn(A, B.id, 12).length === 1, 1500, '鐵鎚命中');
    const hitT = hitsOn(A, B.id, 12)[0].t;
    assert(A.flags(B.id) & FL.STUN, '乙沒有被打暈');
    await sleep(900); clearInterval(t); B.bits = 0;
    const after = B.ev('shot', (e) => e[1] === B.id && e.t > hitT);
    assert(after.length >= 1, '暈眩結束後乙應該能繼續開火');
    assert(after[0].t - hitT >= WEAPONS[12].stun * 1000 - 70, '乙在暈眩中還能開火（' + (after[0].t - hitT) + ' ms 後）');
    assert(after[0].t - hitT < 700, '乙被鎖太久：' + (after[0].t - hitT) + ' ms');
    await A.weapon(10);
    return `鐵鎚暈 ${WEAPONS[12].stun} 秒，乙 ${after[0].t - hitT} ms 後恢復開火`;
  });

  // ================================================================== 武器
  group('武器：16 把武器的實際傷害與差異');
  await test('每把武器打一下的傷害都符合規格表', async () => {
    const spec = { fists: 10, bat: 30, katana: 35, dagger: 20, machete: 45, shield: 15, fireaxe: 45, hammer: 50, polearm: 30,
      pistol: 20, rifle: 15, sniper: 85, shotgun: 12, smg: 12, lmg: 18, revolver: 40 };
    const out = [];
    for (const id of Object.keys(spec)) {
      const idx = WEAPONS.findIndex((w) => w.id === id), w = WEAPONS[idx];
      assert(w && w.damage === spec[id], id + ' 的設定傷害應為 ' + spec[id]);
      await duel(w.type === 'gun' ? 28 : 12, { bHp: 100000 }); await A.weapon(idx); A.clear();
      await A.tap(IN.FIRE); await A.waitFor(() => hitsOn(A, B.id, idx).length >= 1, 1800, w.name + ' 命中'); await sleep(250);
      const h = hitsOn(A, B.id, idx);
      if (id === 'shotgun') { assert(w.pellets === 8 && h.length >= 6 && h.every((e) => e[3] === 12), '霰彈槍應為 8 顆各 12：' + JSON.stringify(h.map((e) => e[3]))); out.push('霰彈槍 12×' + h.length); }
      else { assert(h.length === 1 && h[0][3] === spec[id], w.name + ' 應為 ' + spec[id] + '，實際 ' + JSON.stringify(h.map((e) => e[3]))); out.push(w.name + ' ' + h[0][3]); }
    }
    return out.join('、');
  });
  await test('16 把武器都能切換；技能和投擲物不能當武器拿', async () => {
    const ok = [];
    for (let i = 0; i < WEAPONS.length; i++) {
      const w = WEAPONS[i]; if ((w.type !== 'gun' && w.type !== 'melee') || w.charOnly) continue;      // 角色專屬武器（利刃）不在一般人能拿的 16 把裡，下面另外確認拿不到
      A.socket.emit('w', i); await sleep(70);
      assert((await A.state()).w === i, w.name + ' 切換失敗'); ok.push(i);
    }
    assert(ok.length === 16, '可用武器應該有 16 把，實際 ' + ok.length);
    for (let i = 0; i < WEAPONS.length; i++) {
      const w = WEAPONS[i]; if ((w.type === 'gun' || w.type === 'melee') && !w.charOnly) continue;
      A.socket.emit('w', i); await sleep(50);
      assert((await A.state()).w === ok[ok.length - 1], '不該能拿 ' + w.id);
    }
    return '近戰 9 把、遠程 7 把';
  });
  await test('攻擊速度與距離各不相同：匕首最快、鐵鎚最慢；長柄武器打得最遠', async () => {
    const n = {};
    for (const idx of [2, 10, 1, 11, 12]) {
      await duel(200); await A.weapon(idx); A.clear();
      await A.hold(IN.FIRE, 2300); await sleep(200);
      n[idx] = A.ev('sw', (e) => e[1] === A.id).length;
    }
    assert(n[2] > n[10] && n[10] > n[1] && n[1] > n[11] && n[11] >= n[12], '攻速順序不對：' + JSON.stringify(n));
    await duel(40, { bHp: 100000 }); await A.weapon(1); A.clear(); await A.tap(IN.FIRE); await sleep(600);
    assert(hitsOn(A, B.id).length === 0, '武士刀不該打到 40 px 外');
    await A.weapon(13); A.clear(); await A.tap(IN.FIRE); await sleep(700);
    assert(hitsOn(A, B.id, 13).length === 1, '長柄武器應該打得到 40 px 外');
    await A.weapon(10);
    return `2.3 秒內：匕首 ${n[2]} 下、拳頭 ${n[10]}、武士刀 ${n[1]}、消防斧 ${n[11]}、鐵鎚 ${n[12]}；長柄武器 40 px 命中`;
  });
  await test('新槍械：衝鋒槍高射速、輕機槍持續火力但拿著走得慢、左輪半自動高傷害', async () => {
    const rate = {};
    for (const idx of [14, 15, 6]) {
      await duel(200); await A.weapon(idx); A.clear();
      await A.hold(IN.FIRE, 1000); await sleep(150);
      rate[idx] = A.ev('shot', (e) => e[1] === A.id).length;
      assert(A.me.m === WEAPONS[idx].mag - rate[idx], WEAPONS[idx].name + ' 彈匣數不對：' + A.me.m);
    }
    assert(rate[14] > rate[6] && rate[6] > rate[15], '射速順序應為 衝鋒槍 > 步槍 > 輕機槍：' + JSON.stringify(rate));
    near(rate[14], 1 / WEAPONS[14].cooldown, 2, '衝鋒槍每秒發數');
    assert(WEAPONS[15].mag === 60 && WEAPONS[14].mag === 32 && WEAPONS[16].mag === 6, '彈匣容量設定不對');
    // 輕機槍：走得比較慢
    await duel(200); await A.weapon(15); const s0 = await A.state(); await A.hold(IN.RIGHT, 1000); const s1 = await A.state();
    near(s1.x - s0.x, CFG.BASE_SPEED * WEAPONS[15].moveMult, 6, '拿輕機槍走 1 秒的位移');
    // 左輪：按住只會打一發
    await duel(200); await A.weapon(16); A.clear(); await A.hold(IN.FIRE, 900); await sleep(100);
    assert(A.ev('shot', (e) => e[1] === A.id).length === 1, '左輪按住不放應該只打一發');
    return `每秒：衝鋒槍 ${rate[14]} 發、步槍 ${rate[6]}、輕機槍 ${rate[15]}；輕機槍移動 ${(s1.x - s0.x).toFixed(0)} px/秒`;
  });
  await test('彈藥與裝填：左輪打完 6 發自動裝填 2 秒；衝鋒槍、輕機槍手動裝填', async () => {
    await duel(200); await A.weapon(16); A.clear();
    const t = setInterval(() => { A.once |= IN.FIRE; }, 80);
    await A.waitFor(() => A.ev('rl', (e) => e[1] === A.id).length === 1, 6000, '左輪自動裝填'); clearInterval(t);
    const rl = A.ev('rl')[0].t;
    assert(A.ev('shot', (e) => e[1] === A.id).length === 6, '應該剛好打 6 發'); assert(A.ev('dry').length >= 1, '沒有空槍提示');
    await A.waitFor(() => A.me.m === 6, 2600, '裝填完成'); near(Date.now() - rl, WEAPONS[16].reload * 1000, 200, '左輪裝填時間（毫秒）');
    assert(A.me.r === WEAPONS[16].reserve - 6, '備彈應該少 6 發，實際 ' + A.me.r);
    await A.weapon(14); await A.dbg({ cmd: 'ammo', mag: 5, res: 128 }); await A.waitFor(() => A.me.m === 5 && A.me.r === 128, 500, '彈藥設定生效'); A.socket.emit('r'); const t1 = Date.now();
    await A.waitFor(() => A.me.m === 32, 2200, '衝鋒槍裝填'); near(Date.now() - t1, WEAPONS[14].reload * 1000, 200, '衝鋒槍裝填時間（毫秒）'); assert(A.me.r === 128 - 27, '衝鋒槍備彈不對');
    await A.weapon(15); await A.dbg({ cmd: 'ammo', mag: 0, res: 40 }); await A.waitFor(() => A.me.m === 0 && A.me.r === 40, 500, '彈藥設定生效'); A.socket.emit('r'); const t2 = Date.now();
    await sleep(1500); assert(A.me.m === 0 && A.me.rl > 0, '輕機槍裝填中不該有子彈');
    await A.waitFor(() => A.me.m === 40, 2600, '輕機槍裝填'); near(Date.now() - t2, WEAPONS[15].reload * 1000, 200, '輕機槍裝填時間（毫秒）'); assert(A.me.r === 0, '備彈不夠時應該全部裝進去');
    await A.weapon(5);
    return '左輪 2.0 秒、衝鋒槍 1.5 秒、輕機槍 3.4 秒';
  });

  // ================================================================== 投擲物
  group('第四階段：投擲物');
  let fragP = null;
  await test('破片手榴彈：延遲爆炸，三個客戶端看到同一顆、同一個落點', async () => {
    await duel(300); await B.tp(LX - 30, LY, 0); await C.tp(LX - 45, LY, 0); await sleep(90);
    for (const b of [A, B, C]) { b.clear(); b.seenG = 0; b.onSnap = (s) => { if (s.g && s.g.length) b.seenG++; }; }
    assert(A.me.th[0] === 1 && A.me.th[1] === 2, '預設應帶 2 顆破片手榴彈：' + JSON.stringify(A.me.th));
    await A.tap(IN.THROW); const t0 = Date.now();
    await A.waitFor(() => A.ev('ex').length === 1, 2500, '爆炸'); const fuse = Date.now() - t0; await sleep(150);
    near(fuse, THROWABLES.frag.fuse * 1000, 220, '引信時間（毫秒）');
    const th = A.ev('th')[0], ex = A.ev('ex')[0]; assert(th[1] === A.id && th[2] === 1 && ex[1] === 1 && ex[4] === th[3], '事件內容不對');
    for (const b of [B, C]) {
      const t2 = b.ev('th')[0], e2 = b.ev('ex')[0];
      assert(t2 && e2 && t2[3] === th[3] && e2[2] === ex[2] && e2[3] === ex[3], '其他玩家看到的手榴彈不一樣');
      assert(b.seenG >= 20, '其他玩家沒有收到飛行中的位置（' + b.seenG + ' 筆）');
    }
    for (const b of [A, B, C]) b.onSnap = null;
    assert(A.me.th[1] === 1, '丟完應該剩 1 顆'); assert(A.ev('hit').length === 0, '沒有人在範圍內卻有人受傷');
    fragP = { dx: ex[2] - LX, dy: ex[3] - LY };
    assert(fragP.dx > 70 && fragP.dx < 170, '落點距離不合理：' + fragP.dx);
    return `引信 ${(fuse / 1000).toFixed(2)} 秒，落在 ${fragP.dx} px 外`;
  });
  await test('破片手榴彈：範圍傷害隨距離衰減，範圍外不受傷', async () => {
    assert(fragP, '前一項沒有量到落點');
    const T = THROWABLES.frag;
    await duel(fragP.dx); await C.tp(LX + fragP.dx + 35, LY, Math.PI); await A.dbg({ cmd: 'thr', id: 'frag', n: 2 }); await sleep(90); A.clear();
    await A.tap(IN.THROW); await A.waitFor(() => A.ev('ex').length === 1, 2500, '爆炸'); await sleep(200);
    const ex = A.ev('ex')[0], hb = hitsOn(A, B.id, 20), hc = hitsOn(A, C.id, 20);
    assert(hb.length === 1 && hc.length === 1, '乙、丙應該各受一次爆炸傷害');
    const want = (d) => Math.round(d <= T.fullRadius ? T.damageMax : T.damageMax + (T.damageMin - T.damageMax) * ((d - T.fullRadius) / (T.radius - T.fullRadius)));
    const db = Math.hypot(LX + fragP.dx - ex[2], LY - ex[3]), dc = Math.hypot(LX + fragP.dx + 35 - ex[2], LY - ex[3]);
    near(hb[0][3], want(db), 3, '乙（距爆心 ' + db.toFixed(0) + ' px）的傷害'); near(hc[0][3], want(dc), 3, '丙（距爆心 ' + dc.toFixed(0) + ' px）的傷害');
    assert(hb[0][3] > hc[0][3] + 15, '離得遠的人傷害應該明顯比較低'); assert(hb[0][10] === 0, '爆炸不該暴擊');
    await duel(fragP.dx + T.radius + 12); await A.dbg({ cmd: 'cd0' }); await sleep(60); A.clear();
    await A.tap(IN.THROW); await A.waitFor(() => A.ev('ex').length === 1, 2500, '第二顆爆炸'); await sleep(200);
    assert(A.ev('hit').length === 0 && (await B.state()).hp === 100, '範圍外的人受傷了');
    return `爆心 ${hb[0][3]}、35 px 外 ${hc[0][3]}、${T.radius + 12} px 外 0`;
  });
  await test('破片手榴彈：有數量上限（2 顆）和 1 秒冷卻', async () => {
    await duel(300); A.clear(); assert(A.me.th[1] === 0, '應該已經丟完');
    await A.tap(IN.THROW); await sleep(300); assert(A.ev('th').length === 0, '沒有手榴彈還丟得出去');
    await A.dbg({ cmd: 'thr', id: 'frag', n: 2 }); A.clear();
    await A.tap(IN.THROW); await sleep(300); await A.tap(IN.THROW); await sleep(300);
    assert(A.ev('th').length === 1, '冷卻中丟出第二顆了'); await sleep(600);
    await A.tap(IN.THROW); await sleep(200); assert(A.ev('th').length === 2 && A.me.th[1] === 0, '冷卻結束後應該能丟第二顆');
    await sleep(1800);
  });
  await test('破片手榴彈：牆與掩體擋得住爆炸', async () => {
    assert(fragP, '沒有量到落點');
    const r = wall.r; let light = false, need = fragP.dx + 14;
    if (!F.boxFree(r.x - need, wall.cy - 7, r.x, wall.cy + 7)) { light = true; need = 80; }
    assert(F.boxFree(r.x - need, wall.cy - 7, r.x, wall.cy + 7), '這張地圖找不到適合測試的路障');
    for (const b of [A, B, C]) await b.reset();
    await A.dbg({ cmd: 'thr', id: 'frag', n: 1 });
    await A.tp(r.x - need + 2, wall.cy, 0); await B.tp(r.x + r.w + R_P + 1, wall.cy, Math.PI); await C.tp(far.x, far.y, 0); await sleep(90); A.clear();
    if (light) A.bits = IN.ALT;
    await A.tap(IN.THROW); await sleep(200); A.bits = 0;
    await A.waitFor(() => A.ev('ex').length === 1, 2500, '爆炸'); await sleep(200);
    const ex = A.ev('ex')[0], dB = Math.hypot(r.x + r.w + R_P + 1 - ex[2], wall.cy - ex[3]);
    assert(ex[2] < r.x, '手榴彈應該落在路障西側，實際 x=' + ex[2] + '（路障 ' + r.x + '）');
    assert(dB < THROWABLES.frag.radius, '乙沒有站在爆炸半徑內，這次測試無效（' + dB.toFixed(0) + ' px）');
    assert(hitsOn(A, B.id).length === 0 && (await B.state()).hp === 100, '隔著路障的乙受傷了');
    // 對照組：同樣距離、沒有掩體 → 會受傷
    await A.dbg({ cmd: 'thr', id: 'frag', n: 1 }); await B.tp(ex[2] - dB, ex[3], 0); await sleep(90); A.clear();
    if (light) A.bits = IN.ALT;
    await A.tap(IN.THROW); await sleep(200); A.bits = 0;
    await A.waitFor(() => A.ev('ex').length === 1, 2500, '第二顆爆炸'); await sleep(200);
    const h = hitsOn(A, B.id, 20); assert(h.length === 1 && h[0][3] >= 15, '沒有掩體時應該受傷');
    return `乙離爆心 ${dB.toFixed(0)} px：隔著路障 0 傷害，沒有掩體 ${h[0][3]}`;
  });
  await test('閃光彈：只有被閃到的人收到通知；看不到遠處的人，但還是可以操作；時間由伺服器倒數', async () => {
    const T = THROWABLES.flash;
    await duel(300); await A.dbg({ cmd: 'thr', id: 'flash', n: 2 }); A.clear();
    await A.tap(IN.THROW); await A.waitFor(() => A.ev('ex').length === 1, 2500, '閃光彈引爆'); await sleep(200);
    const P = { x: A.ev('ex')[0][2], y: A.ev('ex')[0][3] }; assert(A.ev('ex')[0][1] === 2, '應該是閃光彈');
    await sleep(Math.max(0, 2700));                                           // 等甲自己的致盲結束
    // 乙面向閃光、丙在乙旁邊 30 px 背對閃光
    for (const b of [A, B, C]) await b.reset();
    await A.dbg({ cmd: 'cd0' });
    await A.tp(LX, LY, 0); await B.tp(P.x + 10, LY, Math.PI); await C.tp(P.x + 40, LY, 0); await sleep(90);
    for (const b of [A, B, C]) b.clear();
    await A.tap(IN.THROW); await A.waitFor(() => A.ev('ex').length === 1, 2500, '第二顆引爆'); const tEx = Date.now(); await sleep(120);
    const ex = A.ev('ex')[0];
    const fb = B.ev('fl'), fc = C.ev('fl');
    assert(fb.length === 1 && fb[0][1] === B.id && fc.length === 1 && fc[0][1] === C.id, '乙、丙應該各收到自己的致盲通知');
    assert(A.ev('fl').every((e) => e[1] === A.id) && B.ev('fl').every((e) => e[1] === B.id), '收到了別人的致盲通知');
    const dB = Math.hypot(P.x + 10 - ex[2], LY - ex[3]), dC = Math.hypot(P.x + 40 - ex[2], LY - ex[3]);
    near(fb[0][2], T.blindMax + (T.blindMin - T.blindMax) * dB / T.radius, 0.12, '乙（面向）的致盲秒數');
    near(fc[0][2], (T.blindMax + (T.blindMin - T.blindMax) * dC / T.radius) * T.backFactor, 0.12, '丙（背對）的致盲秒數');
    assert(B.me.fb > 1.8, '乙的 HUD 應該顯示致盲中');
    assert(!B.row(A.id), '致盲中的乙不該收到遠處甲的位置'); assert(B.row(C.id), '30 px 內的丙應該還看得到'); assert(B.row(B.id), '看不到自己');
    assert(hitsOn(A, B.id).length === 0 && (await B.state()).hp === 100, '閃光彈不該造成傷害');
    // 致盲中仍然可以移動和開火
    const x0 = (await B.state()).x; B.clear(); B.bits = IN.RIGHT; await sleep(500); B.bits = 0; await B.tap(IN.FIRE); await sleep(150);
    assert((await B.state()).x > x0 + 25, '致盲中應該還能移動'); assert(B.ev('shot', (e) => e[1] === B.id).length === 1, '致盲中應該還能開火');
    const left = (await B.state()).flashed; near(left, fb[0][2] - (Date.now() - tEx) / 1000, 0.25, '伺服器上的剩餘致盲秒數');
    await B.waitFor(() => B.me.fb === 0, 3000, '乙的致盲結束'); near((Date.now() - tEx) / 1000, fb[0][2], 0.3, '實際致盲秒數');
    await sleep(80); assert(B.row(A.id), '致盲結束後應該恢復看到所有人');
    return `面向 ${fb[0][2]} 秒、背對 ${fc[0][2]} 秒；致盲中仍可移動開火`;
  });
  await test('煙霧彈：產生煙霧區、擋住視線、不造成傷害、9 秒後散去', async () => {
    const T = THROWABLES.smoke;
    await duel(300); await A.dbg({ cmd: 'thr', id: 'smoke', n: 1 }); await C.tp(LX - 45, LY, 0); await sleep(90);
    for (const b of [A, B, C]) b.clear();
    await A.tap(IN.THROW); await A.waitFor(() => A.ev('ex').length === 1, 2500, '煙霧彈引爆'); const tEx = Date.now(); await sleep(150);
    const ex = A.ev('ex')[0]; assert(ex[1] === 3, '應該是煙霧彈');
    for (const b of [A, B, C]) assert(b.smokes.length === 1 && b.smokes[0][0] === ex[2] && b.smokes[0][2] === T.radius, '每個客戶端都應該收到同一團煙霧');
    near(A.smokes[0][3], T.duration, 0.3, '煙霧剩餘秒數');
    assert(A.ev('hit').length === 0, '煙霧彈不該造成傷害');
    // 乙走到煙霧另一邊
    await B.tp(ex[2] + 70, LY, Math.PI); await sleep(120);
    assert(!A.row(B.id) && !B.row(A.id), '隔著煙霧應該互相看不到'); assert(A.row(C.id) && C.row(A.id), '同一邊的人應該看得到');
    await B.tp(ex[2], LY, Math.PI); await sleep(120); assert(!A.row(B.id), '躲在煙霧裡的人應該看不到');
    await B.tp(LX + 20, LY, Math.PI); await sleep(120); assert(A.row(B.id) && B.row(A.id), '貼身距離應該看得到');
    // 煙霧只擋視線，不擋子彈
    await B.tp(ex[2] + 70, LY, Math.PI); await A.weapon(5); await sleep(100); A.clear(); await A.tap(IN.FIRE); await sleep(500);
    assert(hitsOn(A, B.id, 5).length === 1, '子彈應該能穿過煙霧');
    await A.waitFor(() => A.smokes.length === 0, 10000, '煙霧散去'); near((Date.now() - tEx) / 1000, T.duration, 0.4, '煙霧持續秒數');
    await sleep(100); assert(A.row(B.id) && B.row(A.id), '煙霧散去後應該恢復視線');
    return `煙霧半徑 ${T.radius} px，持續 ${((Date.now() - tEx) / 1000).toFixed(1)} 秒`;
  });

  for (const b of [A, B, C]) b.leave();
  await srv.stop();
  H.finish();
})().catch((e) => { console.error('測試程式本身出錯：', e); process.exit(2); });
