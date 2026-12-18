'use strict';
/*
 * PIXEL ARENA V0.3 - 武器綁定技能的測試
 *
 * 直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，
 * 跟瀏覽器、電腦對手走同一個 room.onInput()。不開網路連線，所以跑得快、結果每次一樣。
 * 「把人擺到指定位置」用的是測試房才有的測試指令（正式環境沒有）。
 *
 *   執行： npm run test:skills
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN, FL } = H;
const W = require('../shared/weapons.js');
const MODES = require('../shared/modes.js');
const { Room } = require('../server/room.js');
const { LocalServer } = require('../server/local.js');
const { WEAPONS, SKILLS, ACT, Loadout } = W;
const WI = {}; WEAPONS.forEach((w, i) => { WI[w.id] = i; });
const TICK = CFG.TICK_RATE;
const Q = IN.SKILL, F2 = IN.SKILL2, C3 = IN.SKILL3;

// ---------------------------------------------------------------- 小工具
function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  return p;
}
// 跑 n 個 tick：每個人每個 tick 送一筆輸入
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each) each(i);
  }
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; }
function hold(p, w) { p.room.debug(p, { cmd: 'weapon', id: w }); }
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, w) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (w === undefined || e[7] === w));
const sum = (l) => l.reduce((n, e) => n + e[3], 0);
const rowOf = (viewer, id) => (viewer.snap.p || []).find((r) => r[0] === id);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }

(async () => {
  console.log('PIXEL ARENA V0.3 武器綁定技能測試');

  // 一間自由軍火的測試房：甲、乙、丙
  const room = mkRoom();
  const A = join(room, '甲'), B = join(room, '乙'), C = join(room, '丙');
  for (const p of [A, B, C]) p.room = room;
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 140 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  function duel(d, o) {
    o = o || {};
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY, Math.PI); place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    room.debug(B, { cmd: 'hp', hp: o.bHp || 100 });
    run(room, 3); clearAll(room);
  }

  // ================================================================== 設定
  group('設定：哪把武器有哪些技能');
  await test('碎顱猛擊已經拿掉；只有拳頭、匕首、狙擊步槍有技能', () => {
    assert(!SKILLS.skull, 'SKILLS 裡還有碎顱猛擊');
    assert(W.SKILL === null || W.SKILL === undefined, '舊的 SKILL 匯出應該是空的');
    const withSkills = [];
    WEAPONS.forEach((w, i) => { if ((w.type === 'gun' || w.type === 'melee') && W.skillsFor(i).some(Boolean)) withSkills.push(w.id); });
    assert(withSkills.sort().join() === 'dagger,fists,sniper', '有技能的武器應該只有拳頭、匕首、狙擊步槍：' + withSkills.join());
    assert(WEAPONS[WI.fists].skillPool.join() === 'barrage,pound,rush,execute,dragon' && WEAPONS[WI.fists].skillPick === 3, '拳頭應該是五選三');
    assert(W.skillsFor(WI.dagger).join() === 'flay,,' && W.skillsFor(WI.sniper).join() === 'headshot,,', '匕首 Q = 抽筋剝皮、狙擊步槍 Q = 瞄準眉心');
    return '拳頭 5 選 3；匕首 1 個；狙擊步槍 1 個；其餘 ' + (WEAPONS.filter((w) => w.type === 'gun' || w.type === 'melee').length - 3) + ' 把沒有';
  });
  await test('規格數值：處刑蓄力 5 秒、抽筋剝皮蓄力 2 秒共 80 傷害、拳頭普通攻擊調弱', () => {
    assert(SKILLS.execute.chargeTime === 5 && SKILLS.execute.minCharge < 5, '全員——處刑！蓄滿應為 5 秒，而且不用蓄滿就能放開（V0.4）');
    assert(SKILLS.flay.chargeTime === 2 && sum(SKILLS.flay.damages.map((d) => [0, 0, 0, d])) === 80, '抽筋剝皮：蓄力 2 秒、總傷害 80');
    assert(WEAPONS[WI.fists].damage < 20, '拳頭普通攻擊應該比 V0.2 的 20 弱');
    assert(SKILLS.execute.viewZoom > 1 && SKILLS.headshot.viewZoom > 1, '處刑與瞄準眉心都要擴大視野');
    return '拳頭普通攻擊 ' + WEAPONS[WI.fists].damage + '（原本 20）';
  });
  await test('舊配置自動轉換：自由技能欄 → 為拳頭選的三個技能', () => {
    const a = Loadout.normalize({ p: 'rifle', s: 'katana', k: ['skull', null, null], t: 'frag' });
    assert(a.k.length === 3 && a.k.every((id) => WEAPONS[WI.fists].skillPool.indexOf(id) >= 0) && new Set(a.k).size === 3, '應該補成三個不重複的拳頭技能：' + a.k);
    const b = Loadout.normalize({ p: 'pistol', s: 'fists', k: ['skull', 'barrage', 'rush'] });
    assert(b.k.indexOf('skull') < 0 && b.k[1] === 'barrage' && b.k[2] === 'rush', '原本選的拳環暴揍、超速要留在原位：' + b.k);
    const c = Loadout.normalize({ p: 'smg', s: 'fists', k: ['pound', 'pound', 'nope'] });
    assert(new Set(c.k).size === 3 && c.k[0] === 'pound', '重複和不存在的要換掉：' + c.k);
    const d = Loadout.normalize({ p: 'lmg', s: 'fists', k: ['execute', 'dragon', 'pound'] });
    assert(d.k.join() === 'execute,dragon,pound', '新配置原樣保留');
    assert(Loadout.valid(a) && Loadout.valid(b) && Loadout.valid(c), '轉換後的配置應該都合法');
    return "['skull',null,null] → " + a.k.join('/') + "；['skull','barrage','rush'] → " + b.k.join('/');
  });

  // ================================================================== 技能跟著武器走
  group('技能跟著武器走');
  await test('手上拿哪把就是哪把的技能；沒有技能的武器按 Q/F/C 沒反應', () => {
    duel(200);
    room.debug(A, { cmd: 'skills', k: ['barrage', 'rush', 'dragon'] });
    hold(A, 'fists'); run(room, 2);
    assert(A.snap.me.ks.join() === 'barrage,rush,dragon', '拳頭的技能列不對：' + A.snap.me.ks);
    hold(A, 'dagger'); run(room, 2);
    assert(A.snap.me.ks.join() === 'flay,,', '匕首的技能列不對：' + A.snap.me.ks);
    hold(A, 'sniper'); run(room, 2);
    assert(A.snap.me.ks.join() === 'headshot,,', '狙擊步槍的技能列不對：' + A.snap.me.ks);
    hold(A, 'rifle'); run(room, 2); clearAll(room);
    assert(A.snap.me.ks.join() === ',,' && A.snap.me.cds.join() === '-1,-1,-1', '步槍不該有技能');
    for (const b of [Q, F2, C3]) { A.in.bits = b; run(room, 4); A.in.bits = 0; run(room, 10); }
    assert(ev(A, 'sk').length === 0 && ev(A, 'fs').length === 0 && A.w === WI.rifle, '拿步槍按技能鍵不該有任何技能，也不該自動換成拳頭');
    return '拳頭 → 三選；匕首 → 抽筋剝皮；狙擊步槍 → 瞄準眉心；步槍 → 無';
  });
  await test('撿來的武器帶著自己的技能', () => {
    const r2 = mkRoom({ legacy: false, mode: 'ffa' });
    const P = join(r2, '撿'); P.room = r2;
    r2.debug(P, { cmd: 'loadout', loadout: { p: 'rifle', s: 'katana', t: 'frag' } });
    run(r2, 3);
    assert(P.snap.me.ks.join() === ',,', '步槍加武士刀不該有技能');
    r2.onSwitch(P, WI.katana); run(r2, 12);
    r2.debug(P, { cmd: 'item', kind: 'weapon', sub: 'dagger', x: P.x, y: P.y });
    run(r2, 2); r2.onUse(P); run(r2, 3);
    assert(P.w === WI.dagger, '應該把匕首撿到手上，實際 ' + WEAPONS[P.w].id);
    assert(P.snap.me.ks.join() === 'flay,,', '撿來的匕首應該帶抽筋剝皮：' + P.snap.me.ks);
    r2.onSwitch(P, WI.rifle); run(r2, 12);
    r2.debug(P, { cmd: 'item', kind: 'weapon', sub: 'sniper', x: P.x, y: P.y });
    run(r2, 2); r2.onUse(P); run(r2, 3);
    assert(P.w === WI.sniper && P.snap.me.ks.join() === 'headshot,,', '撿來的狙擊步槍應該帶瞄準眉心：' + WEAPONS[P.w].id + ' / ' + P.snap.me.ks);
    return '撿匕首 → 抽筋剝皮；撿狙擊步槍 → 瞄準眉心';
  });
  await test('冷卻跟著玩家走：換武器再換回來不會重置', () => {
    duel(200);
    room.debug(A, { cmd: 'skills', k: ['barrage', 'rush', 'dragon'] });
    hold(A, 'fists'); run(room, 2);
    A.in.bits = F2; run(room, 3); A.in.bits = 0; run(room, sec(1));          // 超速（F），冷卻 8 秒
    assert(ev(A, 'fs', (e) => e[1] === A.id && e[2] === SKILLS.rush.code && e[3] === 1).length === 1, '超速沒有發動');
    const cd1 = A.snap.me.cds[1];
    assert(cd1 > 6 && cd1 <= 8, '超速應該在冷卻中，實際 ' + cd1);
    room.onSwitch(A, WI.rifle); run(room, sec(0.5));
    assert(A.w === WI.rifle && A.snap.me.cds.join() === '-1,-1,-1', '換成步槍後技能列應該是空的');
    room.onSwitch(A, WI.dagger); run(room, sec(0.5));
    room.onSwitch(A, WI.fists); run(room, sec(0.5)); clearAll(room);
    const cd2 = A.snap.me.cds[1];
    assert(cd2 > 4 && cd2 < cd1, '換回拳頭後冷卻應該接著算（約 ' + (cd1 - 1.5).toFixed(1) + '），實際 ' + cd2);
    A.in.bits = F2; run(room, 3); A.in.bits = 0; run(room, 10);
    assert(ev(A, 'fs').length === 0, '冷卻中不該再放得出超速');
    return '放完超速冷卻 ' + cd1.toFixed(1) + ' 秒 → 換步槍、匕首再換回拳頭後剩 ' + cd2.toFixed(1) + ' 秒';
  });
  await test('技能按鍵送什麼都由伺服器判斷：輸入第 4 個數字要是合法的距離', () => {
    assert(room.onInput(A, [++A.in.seq, 0, 0]) !== false, '三個數字的舊格式要能用');
    assert(room.onInput(A, [++A.in.seq, 0, 0, 120]) !== false, '四個數字的新格式要能用');
    assert(room.onInput(A, [A.in.seq + 1, 0, 0, -5]) === false, '負的距離要擋掉');
    assert(room.onInput(A, [A.in.seq + 1, 0, 0, 99999]) === false, '太大的距離要擋掉');
    assert(room.onInput(A, [A.in.seq + 1, 0, 0, 1.5]) === false, '不是整數要擋掉');
    assert(room.onInput(A, [A.in.seq + 1, 0, 0, 1, 2]) === false, '五個數字要擋掉');
    return '舊格式相容，亂填的擋掉';
  });

  // ================================================================== 拳頭
  group('拳頭：普通攻擊調弱、五個技能');
  await test('普通攻擊一拳 ' + WEAPONS[WI.fists].damage + '；拳環暴揍、痛扁在地、超速的傷害沿用 V0.2', () => {
    duel(13); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.6));
    const h = hitsOn(A, B.id, WI.fists);
    assert(h.length === 1 && h[0][3] === WEAPONS[WI.fists].damage, '一拳應該是 ' + WEAPONS[WI.fists].damage + '：' + JSON.stringify(h.map((e) => e[3])));
    // 拳環暴揍
    duel(13); room.debug(A, { cmd: 'skills', k: ['barrage', 'pound', 'rush'] }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, 3); A.in.bits = 0; run(room, sec(SKILLS.barrage.duration + 0.5));
    const hb = hitsOn(A, B.id, SKILLS.barrage.w);
    assert(hb.length === 3 && sum(hb) === 60, '拳環暴揍應該 3 下共 60：' + JSON.stringify(hb.map((e) => e[3])));
    // 痛扁在地
    duel(13, { bHp: 200 }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = F2; run(room, 3); A.in.bits = 0; run(room, sec(SKILLS.pound.duration + 0.5));
    const hp = hitsOn(A, B.id, SKILLS.pound.w);
    assert(hp.length === 4 && sum(hp) === 80, '痛扁在地應該 4 下共 80：' + JSON.stringify(hp.map((e) => e[3])));
    // 超速
    duel(70, { bHp: 200 }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = C3; run(room, 3); A.in.bits = 0; run(room, sec(1));
    const hr = hitsOn(A, B.id, SKILLS.rush.w);
    assert(hr.length === 1 && hr[0][3] === 60, '超速應該一次 60：' + JSON.stringify(hr.map((e) => e[3])));
    return '一拳 ' + h[0][3] + '；暴揍 60、痛扁 80、超速 60';
  });
  await test('全員——處刑！（V0.4）：不用蓄滿就能放開，威力照蓄力比例；太早放開或按右鍵會取消', () => {
    const X = W.execAt(0.6), cfg = SKILLS.execute;
    // 蓄 3 秒（60%）放開：照樣跳，但跳不到 150 px 那麼遠的話會落在這時候的最遠距離
    duel(150, { bHp: 200 }); room.debug(A, { cmd: 'skills', k: ['execute', 'dragon', 'rush'] }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.d = 150; A.in.bits = Q; run(room, sec(3));
    assert(A.snap.me.sk === 1 && A.snap.me.ss === 0 && A.snap.me.ch > 0.55 && A.snap.me.ch < 0.65, '蓄力 3 秒應該約 60%：' + A.snap.me.ch);
    assert((rowOf(B, A.id) || [])[7] === ACT.CHARGE_EXECUTE, '別人看得到他在蓄處刑：' + JSON.stringify(rowOf(B, A.id)));
    assert(rowOf(B, A.id)[6] & FL.CHARGE, '蓄力旗標要亮');
    A.in.bits = 0; run(room, 2);
    assert(A.air, '沒蓄滿放開也應該起跳');
    const up = ev(B, 'xl', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(up && up[8] >= 58 && up[8] <= 63 && Math.abs(up[9] - Math.round(X.radius)) <= 2, '起跳事件要帶蓄力比例和這一跳的傷害半徑：' + JSON.stringify(up));
    assert(X.range >= 150 && Math.abs(up[3] - (LX + 150)) <= 2, '60% 時最遠 ' + Math.round(X.range) + ' px，150 px 的落點應該到得了：' + JSON.stringify(up));
    run(room, sec(1.5));
    const hb = hitsOn(A, B.id, cfg.w);
    assert(hb.length === 1 && Math.abs(hb[0][3] - Math.round(X.damageMax)) <= 2 && hb[0][3] < cfg.damageMax, '60% 的圓心傷害應該約 ' + Math.round(X.damageMax) + '（蓄滿是 ' + cfg.damageMax + '）：' + JSON.stringify(hb.map((e) => e[3])));
    const cdPartial = A.cd.execute - room.time + 1.5;
    near(cdPartial, X.cooldown, 0.4, '60% 的冷卻');
    assert(X.cooldown < cfg.cooldown, '沒蓄滿的冷卻應該比蓄滿短');
    // 蓄很短（1 秒）想跳 200 px：只跳得到這時候的最遠距離
    const X1 = W.execAt(0.2);
    duel(200, { bHp: 200 }); room.debug(A, { cmd: 'cd0' }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.d = 200; A.in.bits = Q; run(room, sec(1)); A.in.bits = 0; run(room, sec(1.5));
    const up1 = ev(A, 'xl', (e) => e[2] === 1)[0];
    assert(up1 && Math.abs((up1[3] - LX) - X1.range) <= 6, '蓄 1 秒最遠只能跳約 ' + Math.round(X1.range) + ' px：' + JSON.stringify(up1));
    assert(hitsOn(A, B.id, cfg.w).length === 0, '落點離乙還很遠，不該打到他');
    // 太早放開（不到 minCharge）：取消
    duel(150); room.debug(A, { cmd: 'cd0' }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, sec(cfg.minCharge * 0.5)); A.in.bits = 0; run(room, sec(0.5));
    assert(!A.air && ev(A, 'xl').length === 0 && ev(A, 'sk', (e) => e[2] === 0 && !e[4]).length === 1, '太早放開應該取消');
    near(A.snap.me.cds[0], cfg.cancelCooldown - 0.5, 0.3, '取消後的短冷卻');
    // 蓄力中按右鍵：取消（就算已經蓄滿）
    duel(150); room.debug(A, { cmd: 'cd0' }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, sec(5.2));
    assert(rowOf(B, A.id)[6] & FL.CHARGED, '應該蓄滿了');
    A.in.bits = Q | IN.ALT; run(room, 2); A.in.bits = 0; run(room, sec(0.5));
    assert(!A.air && ev(A, 'xl').length === 0, '按右鍵取消後不該起跳');
    const cancel = ev(B, 'sk', (e) => e[1] === A.id && e[2] === 0)[0];
    assert(cancel && cancel[4] === 1, '取消事件要標明是自己按的：' + JSON.stringify(cancel));
    near(A.snap.me.cds[0], cfg.cancelCooldown - 0.5, 0.3, '右鍵取消後的短冷卻');
    // 蓄滿才會破防：沒蓄滿的處刑對舉盾的人不暈
    assert(W.execAt(1).full && !W.execAt(0.99).full, '只有蓄滿算完整威力');
    return `蓄 60% → 跳出去，圓心 ${hb[0][3]}（蓄滿 ${cfg.damageMax}）、冷卻 ${X.cooldown.toFixed(1)} 秒；蓄 1 秒最遠 ${Math.round(X1.range)} px；太早放開、按右鍵都會取消（冷卻 ${cfg.cancelCooldown} 秒）`;
  });
  await test('全員——處刑！：蓄滿 5 秒放開 → 超級跳躍到圓圈處 → 大範圍傷害', () => {
    // 乙站在落點正中間、丙在圓圈邊緣附近、準心放在乙身上
    duel(150, { cx: LX + 150 + 50, cy: LY, bHp: 200 });
    room.debug(C, { cmd: 'hp', hp: 200 });
    room.debug(A, { cmd: 'skills', k: ['execute', 'dragon', 'rush'] }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.d = 150; A.in.bits = Q;
    const x0 = A.x;
    run(room, sec(2));
    const slow = A.x - x0;                                        // 沒按方向鍵，不該動
    assert(Math.abs(slow) < 1, '沒按方向鍵蓄力時不該移動');
    run(room, sec(3.1));
    assert(rowOf(B, A.id)[6] & FL.CHARGED, '蓄滿旗標要亮');
    assert(A.snap.me.ch === 1, '蓄力條應該滿了');
    A.in.bits = 0; run(room, 2);
    assert(A.air, '放開後應該起跳');
    const up = ev(B, 'xl', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(up && Math.abs(up[3] - (LX + 150)) <= 2 && Math.abs(up[4] - LY) <= 2, '落點應該在準心的圓圈處：' + JSON.stringify(up));
    assert(rowOf(B, A.id)[7] === ACT.AIR, '別人看得到他在空中');
    // 滯空中打不到
    hold(B, 'rifle'); B.in.aim = Math.atan2(A.y - B.y, A.x - B.x); B.in.bits = IN.FIRE;
    let airTicks = 0;
    run(room, sec(1.2), () => { if (A.air) airTicks++; });
    B.in.bits = 0;
    assert(airTicks >= sec(SKILLS.execute.airMin) - 3, '滯空時間太短：' + airTicks + ' tick');
    const land = ev(B, 'xl', (e) => e[1] === A.id && e[2] === 2)[0];
    assert(land && land[5] === 2, '落地應該打中乙和丙兩個人：' + JSON.stringify(land));
    near(A.x, LX + 150, 2, '落地位置 x'); near(A.y, LY, 2, '落地位置 y');
    const hb = hitsOn(A, B.id, SKILLS.execute.w), hc = hitsOn(A, C.id, SKILLS.execute.w);
    assert(hb.length === 1 && hb[0][3] === SKILLS.execute.damageMax, '正中間應該吃滿 ' + SKILLS.execute.damageMax + '：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hc.length === 1 && hc[0][3] < SKILLS.execute.damageMax && hc[0][3] >= SKILLS.execute.damageMin, '邊緣的傷害應該比較低：' + JSON.stringify(hc.map((e) => e[3])));
    near(A.snap.me.cds[0], SKILLS.execute.cooldown - 1.2, 0.8, '處刑冷卻');
    return `起跳 → 滯空 ${(airTicks / TICK).toFixed(2)} 秒 → 落地；正中 ${hb[0][3]}、50 px 外 ${hc[0][3]}`;
  });
  await test('全員——處刑！：滯空中不會被子彈打到；圈外的人不受傷', () => {
    duel(150, { bHp: 200 });
    room.debug(A, { cmd: 'skills', k: ['execute', 'dragon', 'rush'] }); hold(A, 'fists'); run(room, 2);
    // 乙拿步槍一直對著甲的飛行路線開槍
    hold(B, 'rifle');
    A.in.d = 60; A.in.bits = Q; run(room, sec(5.1));
    room.debug(A, { cmd: 'hp', hp: 100 }); clearAll(room);
    A.in.bits = 0; B.in.aim = Math.PI; B.in.bits = IN.FIRE;
    let hitInAir = 0;
    run(room, sec(1), () => { if (A.air && hitsOn(B, A.id).length) hitInAir++; });
    B.in.bits = 0;
    assert(hitInAir === 0, '滯空中不該被打到');
    assert(hitsOn(A, B.id, SKILLS.execute.w).length === 0, '乙在 90 px 外（圓圈半徑 ' + SKILLS.execute.radius + '），不該受傷');
    return '空中 0 次命中；圈外不受傷';
  });
  await test('炎龍貫拳：蓄力直拳，蓄越久衝越遠越痛，而且會貫穿', () => {
    // 蓄滿：乙、丙排成一直線，兩個都要中
    duel(40, { cx: LX + 85, cy: LY, bHp: 300 }); room.debug(C, { cmd: 'hp', hp: 300 });
    room.debug(A, { cmd: 'skills', k: ['execute', 'dragon', 'rush'] }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = F2; run(room, sec(SKILLS.dragon.chargeTime + 0.2));
    assert((rowOf(B, A.id) || [])[7] === ACT.CHARGE_DRAGON, '別人看得到他在蓄炎龍貫拳');
    A.in.bits = 0; run(room, 2);
    assert((rowOf(B, A.id) || [])[7] === ACT.DRAGON, '衝刺中的動作代號');
    run(room, sec(1));
    const hb = hitsOn(A, B.id, SKILLS.dragon.w), hc = hitsOn(A, C.id, SKILLS.dragon.w);
    assert(hb.length === 1 && hb[0][3] === SKILLS.dragon.damageMax, '蓄滿應該 ' + SKILLS.dragon.damageMax + '：' + JSON.stringify(hb.map((e) => e[3])));
    assert(hc.length === 1 && hc[0][3] === SKILLS.dragon.damageMax, '後面的人也要中（貫穿）');
    const end = ev(A, 'fs', (e) => e[1] === A.id && e[2] === SKILLS.dragon.code && e[3] === 2)[0];
    assert(end && end[6] === 2, '結束事件應該記錄打中 2 人：' + JSON.stringify(end));
    // 沒蓄滿：傷害比較低
    duel(40, { bHp: 300 }); hold(A, 'fists'); room.debug(A, { cmd: 'cd0' }); run(room, 2); clearAll(room);
    A.in.bits = F2; run(room, sec(0.45)); A.in.bits = 0; run(room, sec(1));
    const hs = hitsOn(A, B.id, SKILLS.dragon.w);
    assert(hs.length === 1 && hs[0][3] > SKILLS.dragon.damageMin && hs[0][3] < SKILLS.dragon.damageMax, '半蓄的傷害應該介於中間：' + JSON.stringify(hs.map((e) => e[3])));
    return `蓄滿 ${hb[0][3]}（貫穿 2 人）；蓄 0.45 秒 ${hs[0][3]}`;
  });

  // ================================================================== 匕首
  group('匕首：抽筋剝皮');
  await test('靠近目標蓄力 2 秒，抓住處刑，共 80 傷害', () => {
    duel(16); hold(A, 'dagger'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, sec(1.5));
    assert(!A.fs && A.sk === 1, '蓄不到 2 秒不該抓');
    assert((rowOf(B, A.id) || [])[7] === ACT.CHARGE_FLAY, '別人看得到他在蓄抽筋剝皮');
    run(room, sec(0.6));
    assert(A.fs && A.fs.id === 'flay' && B.grabbedBy === A.id, '蓄滿 2 秒應該抓住乙');
    assert((rowOf(C, A.id) || [])[7] === ACT.FLAY, '處刑中的動作代號');
    A.in.bits = 0; run(room, sec(SKILLS.flay.duration + 0.5));
    const h = hitsOn(A, B.id, SKILLS.flay.w);
    assert(h.length === 3 && sum(h) === 80, '應該 3 下共 80：' + JSON.stringify(h.map((e) => e[3])));
    assert(B.hp === 20 && !B.grabbedBy, '乙應該剩 20 並且被放開，實際 ' + B.hp);
    near(A.snap.me.cds[0], SKILLS.flay.cooldown - SKILLS.flay.duration - 0.5, 0.5, '抽筋剝皮冷卻');
    return '乙 100 → 20；傷害 ' + h.map((e) => e[3]).join(' + ');
  });
  await test('離太遠抓不到（揮空）；沒蓄滿就放開會取消；滿血的人直接處刑致死', () => {
    duel(60); hold(A, 'dagger'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, sec(2.2)); A.in.bits = 0; run(room, sec(0.3));
    assert(hitsOn(A, B.id).length === 0 && !B.grabbedBy, '60 px 外不該抓得到');
    near(A.snap.me.cds[0], SKILLS.flay.whiffCooldown - 0.3, 0.4, '揮空冷卻');
    duel(16); hold(A, 'dagger'); room.debug(A, { cmd: 'cd0' }); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, sec(1)); A.in.bits = 0; run(room, sec(0.3));
    assert(!B.grabbedBy && hitsOn(A, B.id).length === 0, '蓄 1 秒就放開不該抓');
    near(A.snap.me.cds[0], SKILLS.flay.cancelCooldown - 0.3, 0.3, '取消冷卻');
    duel(16, { bHp: 70 }); hold(A, 'dagger'); room.debug(A, { cmd: 'cd0' }); run(room, 2); clearAll(room);
    const k0 = A.kills;
    A.in.bits = Q; run(room, sec(2.2)); A.in.bits = 0; run(room, sec(SKILLS.flay.duration + 0.4));
    assert(!B.alive && A.kills === k0 + 1, '70 血的人應該被處刑致死');
    return '60 px 外揮空；蓄 1 秒取消；70 血被處刑擊殺';
  });

  // ================================================================== 狙擊步槍
  group('狙擊步槍：瞄準眉心');
  await test('開技能後對手也看得到；射中必定暴擊（房間關掉暴擊也一樣）', () => {
    run(room, sec(CFG.RESPAWN_TIME + 1));
    duel(200, { bHp: 300 }); hold(A, 'sniper'); run(room, 2); clearAll(room);
    // 沒開技能：不暴擊（這間房暴擊是關的）
    A.in.bits = IN.FIRE | IN.ALT; run(room, 2); A.in.bits = IN.ALT; run(room, sec(0.5));
    const h0 = hitsOn(A, B.id, WI.sniper);
    assert(h0.length === 1 && h0[0][10] === 0 && h0[0][3] === WEAPONS[WI.sniper].damage, '沒開技能應該是普通傷害：' + JSON.stringify(h0));
    A.in.bits = 0; run(room, sec(WEAPONS[WI.sniper].cooldown)); clearAll(room);
    // 開技能
    A.in.bits = Q; run(room, 3); A.in.bits = 0; run(room, 3);
    assert(A.focus && A.snap.me.fo > 0, '瞄準眉心應該開著');
    assert(ev(B, 'sk', (e) => e[1] === A.id && e[2] === 3 && e[3] === SKILLS.headshot.code).length === 1, '對手應該收到開啟事件');
    assert((rowOf(B, A.id) || [])[7] === ACT.FOCUS && (rowOf(C, A.id) || [])[7] === ACT.FOCUS, '所有人的畫面資料都標示他在瞄準（雷射就是照這個畫）');
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.5));
    const h1 = hitsOn(A, B.id, WI.sniper);
    assert(h1.length === 1 && h1[0][10] === 1, '開技能射中應該暴擊：' + JSON.stringify(h1));
    assert(h1[0][3] === Math.round(WEAPONS[WI.sniper].damage * CFG.CRIT_MULT), '暴擊傷害應該是 ' + Math.round(WEAPONS[WI.sniper].damage * CFG.CRIT_MULT) + '，實際 ' + h1[0][3]);
    const shot = ev(B, 'shot', (e) => e[1] === A.id).pop();
    assert(shot && shot[6] === 1, '射擊事件要標示這是必定暴擊彈');
    return `普通 ${h0[0][3]} → 開技能 ${h1[0][3]}（暴擊）`;
  });
  await test('持續時間到會自己關、冷卻從結束開始算；換武器會關掉；再按一次也會關', () => {
    duel(200, { bHp: 300 }); hold(A, 'sniper'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, 3); A.in.bits = 0;
    run(room, sec(SKILLS.headshot.duration - 0.5));
    assert(A.focus && A.snap.me.cds[0] === 0, '還在持續時間內，冷卻還沒開始');
    run(room, sec(0.8));
    assert(!A.focus && ev(B, 'sk', (e) => e[1] === A.id && e[2] === 4 && e[4] === 1).length === 1, '時間到應該自己關掉');
    near(A.snap.me.cds[0], SKILLS.headshot.cooldown - 0.3, 0.4, '結束後的冷卻');
    assert(!rowOf(B, A.id)[7], '關掉後不再標示瞄準');
    // 換武器會關掉
    room.debug(A, { cmd: 'cd0' }); clearAll(room);
    A.in.bits = Q; run(room, 3); A.in.bits = 0; run(room, 5);
    assert(A.focus, '應該再開得起來');
    room.onSwitch(A, WI.fists); run(room, 3);
    assert(!A.focus && A.w === WI.fists, '換武器應該關掉瞄準眉心');
    assert(A.cd.headshot > room.time + SKILLS.headshot.cooldown - 1, '換掉之後一樣進冷卻');
    // 再按一次關掉
    hold(A, 'sniper'); room.debug(A, { cmd: 'cd0' }); run(room, 2);
    A.in.bits = Q; run(room, 3); A.in.bits = 0; run(room, 8);
    assert(A.focus, '第三次應該開得起來');
    A.in.bits = Q; run(room, 3); A.in.bits = 0; run(room, 3);
    assert(!A.focus, '再按一次 Q 應該關掉');
    return '持續 ' + SKILLS.headshot.duration + ' 秒、冷卻 ' + SKILLS.headshot.cooldown + ' 秒';
  });

  // ================================================================== 模式
  group('模式與配置');
  await test('一般房：副手是拳頭才用得到拳頭技能；配置裡選的三個會照順序放到 Q/F/C', () => {
    const r2 = mkRoom({ legacy: false, mode: 'ffa' });
    const P = join(r2, '配'); P.room = r2;
    r2.debug(P, { cmd: 'loadout', loadout: { p: 'rifle', s: 'fists', k: ['dragon', 'execute', 'pound'], t: 'frag' } });
    run(r2, 3);
    assert(P.snap.me.ks.join() === ',,', '手上是步槍，技能列應該是空的');
    r2.onSwitch(P, WI.fists); run(r2, 12);
    assert(P.snap.me.ks.join() === 'dragon,execute,pound', '拳頭的技能列應該照配置：' + P.snap.me.ks);
    const info = r2.info(P);
    assert(info.fk.join() === 'dragon,execute,pound', '加入資訊要帶著拳頭的三個技能');
    return 'Q 炎龍貫拳、F 全員——處刑！、C 痛扁在地';
  });
  await test('近戰競技：每個人都有拳頭，拳頭技能照配置；武器輪替：沒有技能', () => {
    const r2 = mkRoom({ legacy: false, mode: 'melee' });
    const P = join(r2, '近'); P.room = r2;
    r2.debug(P, { cmd: 'loadout', loadout: { p: 'rifle', s: 'dagger', k: ['rush', 'execute', 'dragon'], t: 'frag' } });
    run(r2, 3);
    assert(P.slots.indexOf(WI.fists) >= 0 && P.slots.indexOf(WI.dagger) >= 0, '近戰競技應該有匕首和拳頭');
    r2.onSwitch(P, WI.dagger); run(r2, 12);
    assert(P.snap.me.ks.join() === 'flay,,', '匕首：' + P.snap.me.ks);
    r2.onSwitch(P, WI.fists); run(r2, 12);
    assert(P.snap.me.ks.join() === 'rush,execute,dragon', '拳頭：' + P.snap.me.ks);
    const r3 = mkRoom({ legacy: false, mode: 'rotation' });
    const R = join(r3, '輪'); R.room = r3;
    run(r3, 3);
    assert(MODES.get('rotation').skills === false && R.snap.me.ks.join() === ',,', '武器輪替不該有技能');
    R.in.bits = Q; run(r3, 5); R.in.bits = 0; run(r3, 5);
    assert(R.sk === 0 && !R.focus, '武器輪替按 Q 不該有反應');
    return '近戰競技：匕首 + 拳頭都有技能；武器輪替：無';
  });

  // ================================================================== 電腦對手
  group('單機模式：電腦對手會用新技能');
  await test('跑 4 場單機對戰：電腦對手用得出武器綁定的技能，全程沒有出錯', () => {
    const realRandom = Math.random;
    let s = 12345;
    Math.random = function () { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const used = {};
    try {
      for (const cfg of [{ mode: 'ffa', map: 'city' }, { mode: 'melee', map: 'warehouse' }, { mode: 'timed', map: 'yard' }, { mode: 'highdmg', map: 'city' }]) {
        const srv = new LocalServer({ defer: (f) => f(), rnd: Math.random, bots: 9, level: 'hard' });
        const sock = srv.socket();
        let res = null;
        sock.on('s', (m) => { if (m.e) for (const e of m.e) if (e[0] === 'sk' || e[0] === 'fs' || e[0] === 'xl') { /* 玩家視野內的事件 */ } });
        sock.on('connect', () => sock.emit('join', { name: '測試員', mode: cfg.mode, map: MAPSAFE(cfg.map) }, (r) => { res = r; }));
        sock.connect();
        assert(res && res.ok, '加入單機失敗：' + JSON.stringify(res));
        for (let i = 0; i < 150 * TICK; i++) srv.step();
        for (const p of srv.room.players.values()) for (const id of W.weaponConfig.skillIds) if (p.acc.wu[id]) used[id] = (used[id] || 0) + p.acc.wu[id];
        for (const b of srv.brains) { const st = b.p; assert(Number.isFinite(st.x) && Number.isFinite(st.y), '電腦對手的位置壞掉了'); }
      }
    } finally { Math.random = realRandom; }
    const ids = Object.keys(used);
    assert(ids.length >= 5, '電腦對手至少要用過 5 種技能，實際：' + JSON.stringify(used));
    for (const id of ['dragon', 'flay', 'headshot']) assert(used[id] > 0, '電腦對手沒用過 ' + SKILLS[id].name + '：' + JSON.stringify(used));
    return ids.map((id) => SKILLS[id].name + ' ' + used[id]).join('、');
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });

function MAPSAFE(id) { const MAPS = require('../shared/maps.js'); return MAPS.get(id) ? id : MAPS.order[0]; }
