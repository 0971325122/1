'use strict';
/*
 * PIXEL ARENA - V0.5 角色「吸血鬼」的測試
 *
 * 和 test/v041-blade.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 vampire），改了數字這裡不用跟著改；
 * 只有「使用者指定的數字」那一項是寫死的，用來確認設定檔沒有被改錯。
 *
 *   執行： npm run test:vampire
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const MODES = require('../shared/modes.js');
const { Room, STATE } = require('../server/room.js');
const { LocalServer } = require('../server/local.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, V = IN.SKILL3;         // 永恆血夜：V0.7 在 Q，V0.7.1 起固定在 C（變數名稱沿用 V）
const CHAR_W = W.weaponConfig.charSkillWs[2], STARVE_W = W.weaponConfig.starveW;
const VA = CH.get('vampire'), P = VA.passive, K = VA.skills[2];
const B1 = P.buffs[0], B2 = P.buffs[1], B3 = P.buffs[2], D1 = P.debuffs[0], D2 = P.debuffs[1], D3 = P.debuffs[2];

CH.define({ id: 't_tank', name: '測試厚血', stats: { hp: 400 }, weapons: ['pistol'] });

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

(async () => {
  console.log('PIXEL ARENA V0.5 角色「吸血鬼」測試');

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
  // 吸血鬼的武器只有利爪；這裡很多項要用手槍、拳頭、武士刀量傷害，用測試指令多帶幾把（第一把是手槍）
  room.debug(A, { cmd: 'kit', w: ['pistol', 'katana', 'fists', 'claws'] });
  // 甲（吸血鬼）在 LX，乙在右邊 d 像素，丙放到很遠的地方
  function duel(d, o) {
    o = o || {};
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY + (o.dy || 0), Math.PI); place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    run(room, 3); clearAll(room);
  }
  const blood = (n, idle) => room.debug(A, Object.assign({ cmd: 'blood' }, n === undefined ? {} : { n }, idle === undefined ? {} : { idle }));
  // 甲直接對乙造成一次傷害（走伺服器唯一的扣血函式）
  const hit = (dmg, v) => room.damage(v || B, A, dmg, { kind: 'melee', w: WI.katana, dir: 0, kb: 0, stun: 0, x: (v || B).x, y: (v || B).y, nocrit: true });
  const tapV = () => { A.in.bits |= V; run(room, 2); A.in.bits &= ~V; };
  // 走 1 秒走了多遠
  function walk1s() { const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0; return A.x - x0; }

  // ================================================================== 設定檔
  group('設定檔');
  await test('吸血鬼是正式角色：在清單最後面（前面的編號不變），不用任何開關就出現在角色選單、可以帶進場', () => {
    assert(CH.list[0].id === 'default' && CH.list[1].id === 'blade' && CH.list[2].id === 'vampire' && CH.at(VA.idx) === VA, '清單順序：' + CH.list.map((c) => c.id));
    assert(VA.test === false && CH.testEnabled === false && CH.allowed('vampire') && CH.visible().some((c) => c.id === 'vampire'), '沒開測試開關也要看得到吸血鬼');
    assert(CH.visible().every((c) => c.id !== 'blade'), '測試用角色「利刃」還是不該出現');
    assert(Loadout.normalize({ c: 'vampire' }, { testChars: false }).c === 'vampire' && Loadout.valid(Loadout.normalize({ c: 'vampire' })), '配置裡的吸血鬼要合法');
    return '選單（預設）：' + CH.visible().map((c) => c.name).join('、');
  });
  await test('使用者指定的數字都在設定檔（shared/characters.js 的 vampire）', () => {
    assert(VA.stats.hp === 100 && VA.stats.speed === CH.base.speed && VA.weapons.join() === 'claws,nightfeast,lance', '生命 100、移速正常、武器是利爪和夜宴（V0.7.1），第三把硬血長矛（V0.8.1）');
    assert(P && P.kind === 'bloodfeast' && P.name === '血之歡喜' && P.stack === '血宴' && P.per === 7 && P.max === 100 && P.starve === 14 && P.decay === 2, '被動（V0.8.1 減益 11 → 14 秒）：' + JSON.stringify([P.per, P.max, P.starve, P.decay]));
    assert(P.buffs.length === 4 && B1.at === 15 && B2.at === 35 && B3.at === 60 && P.buffs[3].at === 90, '增益門檻（V0.8.1 多第四階段 90 層）：' + P.buffs.map((b) => b.at));
    assert(P.buffs[3].name === '杯中滿溢' && P.buffs[3].keep === true && P.buffs[3].weapon === 'lance' && P.buffs[3].ult === true && P.buffs[3].guard > 0 && P.buffs[3].absorbMult === 1.5, '杯中滿溢：保留到死亡、硬血甲冑（護甲效果 +50%）、硬血長矛、開幕：' + JSON.stringify(P.buffs[3]));
    assert(B1.name === '硬血術' && B1.armorMult === 1.3, '硬血術：護甲 +30%');
    assert(B2.name === '飽腹感' && B2.hpMult === 1.15 && B2.moveAdd === 0.05 && B2.damageAdd === 2, '飽腹感：生命 +15%、移速 +5%、傷害 +2');
    assert(B3.name === '優雅的晚宴' && B3.meleeRange > 0 && B3.regen > 0 && B3.attackSpeed === 1.25, '優雅的晚宴：近戰範圍、自動恢復、攻速 +25%');
    assert(B3.damageAdd === 2 && B3.leech === 0.1, '優雅的晚宴（V0.5.3）：所有傷害再 +2、每造成 10 點傷害恢復 1 生命：' + JSON.stringify([B3.damageAdd, B3.leech]));
    assert(P.stepDown === 10, '有增益時 10 秒沒造成傷害掉回上一階段（V0.5.3 是 7 秒，V0.8.1 改 10 秒）：' + P.stepDown);
    assert(P.debuffs.length === 3 && D1.name === '血渴' && D1.moveAdd === -0.1 && D1.hpAdd === -10, '血渴：移速 −10%、生命上限 −10');
    assert(D2.name === '迫切的飢餓' && D2.drain === 2 && D2.noArmor === true, '迫切的飢餓：每秒 −2、移除護甲');
    assert(D3.name === '劇烈的渴望' && D3.hpAdd === -30 && D3.moveAdd === -0.2 && D3.drain === 5, '劇烈的渴望：生命上限 −30、移速 −20%、每秒 −5');
    assert(K && K.kind === 'bloodnight' && K.key === 'C' && K.uid === 2 && VA.skills[0] === null && VA.skills[1] === null && K.name === '永恆血夜' && K.cost === 80 && K.cooldown === 20 && K.duration === 5 && K.radius === 90 && K.dps === 40 && K.walls === true, '永恆血夜：' + JSON.stringify(K));
    return '門檻 ' + P.buffs.map((b) => b.at + ' ' + b.name).join(' / ') + '；永恆血夜 ' + K.cost + ' 層、' + K.duration + ' 秒、半徑 ' + K.radius + '、每秒 ' + K.dps;
  });
  await test('狀態換算（伺服器和瀏覽器共用同一個函式）：層數 → 增益，飢餓 → 減益，全部累加', () => {
    const m = (n, st) => CH.passiveMods(P, CH.passiveMask(P, n, st));
    assert(CH.passiveMask(P, 14, 0) === 0 && CH.passiveMask(P, 15, 0) === 1 && CH.passiveMask(P, 35, 0) === 3 && CH.passiveMask(P, 60, 0) === 7, '增益位元');
    assert(CH.passiveMask(P, 0, 1) === 16 && CH.passiveMask(P, 0, 2) === 48 && CH.passiveMask(P, 0, 3) === 112 && CH.passiveMask(P, 60, 3) === 119, '減益位元');
    near(m(0, 3).moveMult, 0.7, 0.001, '三項減益的移速'); assert(m(0, 3).hpAdd === -40 && m(0, 3).drain === 7 && m(0, 3).noArmor === true, '三項減益累加');
    assert(CH.passiveMaxHp(P, CH.passiveMask(P, 35, 0), 100) === 115 && CH.passiveMaxHp(P, CH.passiveMask(P, 0, 3), 100) === 60 && CH.passiveMaxHp(P, CH.passiveMask(P, 35, 1), 100) === 105, '生命上限');
    assert(CH.passiveMods(VA.passive, 0).moveMult === 1 && CH.passiveMods(null, 5).damageAdd === 0, '沒有狀態、沒有被動的角色：全部是原本的值');
    return '60 層：' + JSON.stringify(m(60, 0));
  });
  await test('單機模式：不用加任何網址參數就能選吸血鬼', async () => {
    const srv = new LocalServer({ bots: 1, defer: (f) => f() }), sock = srv.socket();
    let res = null;
    sock.connect();
    sock.emit('join', { mode: 'ffa', loadout: { c: 'vampire' } }, (r) => { res = r; });
    assert(res && res.ok && res.ch === 'vampire', JSON.stringify(res && [res.ok, res.ch]));
    return '進場角色：' + res.ch;
  });

  // ================================================================== 數值
  group('生命與移速');
  await test('生命 100、每秒走 ' + CFG.BASE_SPEED + ' px（和預設角色一樣）；一開始 0 層、沒有任何增益減益', () => {
    duel(250);
    assert(A.chr.id === 'vampire' && A.maxHp === 100 && A.hp === 100, '生命：' + JSON.stringify([A.chr.id, A.maxHp, A.hp]));
    assert(A.bf && A.bf.n === 0 && A.bf.mask === 0 && A.bf.stage === 0, '被動狀態：' + JSON.stringify(A.bf && [A.bf.n, A.bf.mask]));
    const d = walk1s();
    near(d, CFG.BASE_SPEED * WEAPONS[A.w].moveMult, 2, '1 秒走的距離');
    return '走 1 秒 ' + d.toFixed(1) + ' px';
  });

  // ================================================================== 被動：累積層數
  group('被動「血之歡喜」：累積血宴');
  await test('每造成 ' + P.per + ' 點傷害 1 層：手槍一發 20 → 2 層；零頭會留著湊下一層', () => {
    duel(60);
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, 12);
    assert(B.hp === 100 - WEAPONS[WI.pistol].damage && A.bf.n === 2, '手槍一發後：' + JSON.stringify([B.hp, A.bf.n]));
    hit(5); assert(A.bf.n === 2, '只多 5 點不該多一層：' + A.bf.n);
    hit(5); assert(A.bf.n === 3, '再 5 點湊滿 7 點應該多一層：' + A.bf.n);
    return '20 + 5 + 5 傷害 → ' + A.bf.n + ' 層';
  });
  await test('上限 ' + P.max + ' 層；沒打到人（對方無敵、沒扣到血）不會有層數', () => {
    duel(60); setChar(B, 't_tank'); place(room, B, LX + 60, LY, Math.PI);
    blood(P.max - 1); hit(50);
    assert(A.bf.n === P.max, '應該停在上限：' + A.bf.n);
    blood(0); B.invulnUntil = room.time + 5; hit(50);
    assert(A.bf.n === 0, '打在無敵的人身上不該有層數：' + A.bf.n);
    setChar(B, 'default');
    return '99 層再打 50 → ' + P.max + ' 層';
  });
  await test('死亡後血宴歸零，增益一起消失', () => {
    duel(60); blood(70); run(room, 2);
    assert(A.bf.n === 70 && A.bf.mask === 7 && A.maxHp === 115, '70 層時：' + JSON.stringify([A.bf.n, A.bf.mask, A.maxHp]));
    room.damage(A, B, 999, { kind: 'melee', w: WI.katana, dir: 0, x: A.x, y: A.y, nocrit: true }); run(room, 2);
    assert(!A.alive && A.bf.n === 0 && A.bf.mask === 0 && A.maxHp === 100, '死亡後：' + JSON.stringify([A.alive, A.bf.n, A.bf.mask, A.maxHp]));
    const cleared = ev(B, 'bf', (e) => e[1] === A.id && e[2] === 0)[0];
    assert(cleared && cleared[3] === 7 && cleared[4] === 1, '死亡時的清除事件要標記成「不播特效」：' + JSON.stringify(cleared));
    run(room, sec(CFG.RESPAWN_TIME) + 3);
    assert(A.alive && A.bf.n === 0 && A.hp === 100 && A.maxHp === 100, '重生後：' + JSON.stringify([A.alive, A.bf.n, A.hp]));
    return '70 層 → 死亡 → 0 層，重生後生命 ' + A.hp;
  });

  // ================================================================== 被動：增益
  group('被動：三段增益');
  await test(B1.at + ' 層「' + B1.name + '」：護甲 +30%（30 → 39）；掉回門檻以下就縮回來', () => {
    duel(60); room.debug(A, { cmd: 'armor', v: 30 }); blood(B1.at - 1); run(room, 1);
    assert(A.armor === 30 && A.bf.mask === 0, (B1.at - 1) + ' 層不該有增益：' + JSON.stringify([A.armor, A.bf.mask]));
    hit(10); run(room, 1);
    assert(A.bf.n === B1.at && (A.bf.mask & 1) && A.armor === Math.round(30 * B1.armorMult), '到門檻後護甲：' + JSON.stringify([A.bf.n, A.bf.mask, A.armor]));
    const up = A.armor;
    blood(B1.at - 5); run(room, 1);
    assert(A.armor === 30 && !(A.bf.mask & 1), '掉回門檻以下：' + A.armor);
    return '護甲 30 → ' + up + ' → 30';
  });
  await test('有配置的玩家（輕型防彈背心）：硬血術把背心的 30 護甲變成 39', () => {
    const r = mkRoom({ legacy: false });
    const p = join(r, '有配置', { loadout: Loadout.normalize({ p: 'pistol', s: 'katana', c: 'vampire', e: { b: 'light_vest' } }, { testChars: false }) });
    const q = join(r, '對手', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    run(r, 3);
    assert(p.chr.id === 'vampire' && p.armor === 30 && r.match.state === STATE.PLAYING, JSON.stringify([p.chr.id, p.armor, r.match.state]));
    r.debug(p, { cmd: 'blood', n: B1.at }); run(r, 1);
    assert(p.armor === 39, '護甲應為 39：' + p.armor);
    assert(q.bf === null && q.pm === null, '溫迪戈沒有血宴的被動');
    return '背心 30 → ' + p.armor;
  });
  await test(B2.at + ' 層「' + B2.name + '」：最大生命 +15%（115）、移速 +5%、所有攻擊傷害 +2', () => {
    duel(60); blood(B2.at); run(room, 1);
    assert(A.maxHp === 115 && A.hp === 100, '生命上限 115、現有生命不變：' + JSON.stringify([A.maxHp, A.hp]));
    const d = walk1s();
    near(d, CFG.BASE_SPEED * 1.05, 2, '1 秒走的距離');
    duel(60); blood(B2.at); run(room, 1);
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, 12);
    assert(B.hp === 100 - (WEAPONS[WI.pistol].damage + B2.damageAdd), '手槍應該是 20 + 2：乙剩 ' + B.hp);
    const hp0 = B.hp; hit(10);
    assert(hp0 - B.hp === 10 + B2.damageAdd, '近戰也 +2：' + (hp0 - B.hp));
    return '生命上限 ' + 115 + '、走 1 秒 ' + d.toFixed(1) + ' px、手槍 ' + (WEAPONS[WI.pistol].damage + B2.damageAdd);
  });
  await test(B3.at + ' 層「' + B3.name + '」：攻擊速度 +25%（拳頭 3 秒內揮的次數）', () => {
    const FW = WEAPONS[WI.fists];
    function swings(n) {
      duel(250); room.onSwitch(A, WI.fists); run(room, sec(0.4)); blood(n); run(room, 1); clearAll(room);
      A.in.bits = IN.FIRE; run(room, sec(3)); A.in.bits = 0; run(room, 3);
      return ev(A, 'sw', (e) => e[1] === A.id).length;
    }
    const base = swings(0), fast = swings(B3.at);
    room.onSwitch(A, WI.pistol); run(room, sec(0.4));
    near(base, 3 / FW.cooldown, 1.01, '原本 3 秒揮幾下'); near(fast, 3 / FW.cooldown * B3.attackSpeed, 1.01, '60 層 3 秒揮幾下');
    return '3 秒：' + base + ' 下 → ' + fast + ' 下';
  });
  await test(B3.at + ' 層：近戰攻擊範圍增加（原本打不到的距離打得到）、生命自動恢復每秒 ' + B3.regen, () => {
    const FW = WEAPONS[WI.fists], d = FW.range + CFG.PLAYER_R + B3.meleeRange - 2;       // 原本的範圍外、增加後的範圍內
    function punch(n) {
      duel(d); room.onSwitch(A, WI.fists); run(room, sec(0.4)); blood(n); run(room, 1); clearAll(room);
      A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(FW.windup + FW.active) + 3);
      return 100 - B.hp;
    }
    const miss = punch(0), got = punch(B3.at);
    room.onSwitch(A, WI.pistol); run(room, sec(0.4));
    assert(miss === 0 && got === FW.damage + B2.damageAdd + B3.damageAdd, '距離 ' + d + '：' + JSON.stringify([miss, got]));
    duel(250); blood(B3.at); room.debug(A, { cmd: 'hp', hp: 50 }); run(room, sec(3));
    near(A.hp - 50, B3.regen * 3, 1.01, '3 秒回復的生命');
    const r3 = A.hp - 50;
    blood(0); room.debug(A, { cmd: 'hp', hp: 50 }); run(room, sec(2));
    assert(A.hp === 50, '沒到 60 層不該自動回復：' + A.hp);
    return '距離 ' + d + ' px：0 層打不到、' + B3.at + ' 層打中 ' + got + '；3 秒回 ' + r3;
  });

  // ================================================================== 被動：減益
  group('被動：飢餓的三段減益');
  await test('還沒到 ' + P.starve + ' 秒沒有減益；' + P.starve + ' 秒「' + D1.name + '」：移速 −10%、最大生命 −10，血宴每秒流失 ' + P.decay + ' 層', () => {
    duel(250); blood(10, P.starve - 1); run(room, sec(0.5));
    assert(A.bf.stage === 0 && A.bf.mask === 0 && A.bf.n === 10 && A.maxHp === 100, '還沒到時間：' + JSON.stringify([A.bf.stage, A.bf.n]));
    run(room, sec(0.7));
    assert(A.bf.stage === 1 && A.bf.mask === 16 && A.maxHp === 90 && A.hp === 90, '血渴：' + JSON.stringify([A.bf.stage, A.bf.mask, A.maxHp, A.hp]));
    const n0 = A.bf.n, d = walk1s();
    near(d, CFG.BASE_SPEED * 0.9, 2, '1 秒走的距離');
    near(n0 - A.bf.n, P.decay, 1.01, '1 秒流失的層數');
    return '生命上限 ' + A.maxHp + '、走 1 秒 ' + d.toFixed(1) + ' px、1 秒流失 ' + (n0 - A.bf.n) + ' 層';
  });
  await test(P.starve * 2 + ' 秒「' + D2.name + '」：每秒 −' + D2.drain + ' 生命、移除護甲（生效期間也撿不了護甲片）', () => {
    duel(250); room.debug(A, { cmd: 'armor', v: 30 }); blood(0, P.starve * 2 - 0.2); run(room, sec(0.4));
    assert(A.bf.stage === 2 && A.bf.mask === 48 && A.armor === 0, '迫切的飢餓：' + JSON.stringify([A.bf.stage, A.bf.mask, A.armor]));
    const hp0 = A.hp; run(room, sec(3));
    near(hp0 - A.hp, D2.drain * 3, 1.01, '3 秒失去的生命');
    room.debug(A, { cmd: 'item', kind: 'armor', x: A.x, y: A.y }); run(room, 3);
    assert(A.armor === 0 && ev(A, 'got', (e) => e[1] === A.id).length === 0, '減益生效中不該撿得起護甲片：' + A.armor);
    for (const it of Array.from(room.items.values())) if (!it.pt) room.items.delete(it.id);
    return '護甲 30 → 0，3 秒失去 ' + (hp0 - A.hp) + ' 生命';
  });
  await test(P.starve * 3 + ' 秒「' + D3.name + '」：最大生命再 −30（共 60）、移速再 −20%（共 −30%）、每秒再 −5（共 −7）', () => {
    duel(250); blood(0, P.starve * 3 - 0.2); run(room, sec(0.4));
    assert(A.bf.stage === 3 && A.bf.mask === 112 && A.maxHp === 60 && A.hp <= 60, '劇烈的渴望：' + JSON.stringify([A.bf.stage, A.bf.mask, A.maxHp, A.hp]));
    const hp0 = A.hp, d = walk1s();
    near(d, CFG.BASE_SPEED * 0.7, 2, '1 秒走的距離');
    near(hp0 - A.hp, D2.drain + D3.drain, 1.01, '1 秒失去的生命');
    return '生命上限 ' + A.maxHp + '、走 1 秒 ' + d.toFixed(1) + ' px、1 秒失去 ' + (hp0 - A.hp) + ' 生命';
  });
  const SD = P.stepDown;
  await test('有增益時 ' + SD + ' 秒沒造成傷害：掉回上一階段，一次只掉一階（70 層 → ' + (B3.at - 1) + ' → ' + (B2.at - 1) + ' → ' + (B1.at - 1) + '），這段期間沒有減益', () => {
    duel(250); blood(70, 0); run(room, sec(SD - 0.5));
    assert(A.bf.n === 70 && A.bf.mask === 7, '還沒到 ' + SD + ' 秒：' + JSON.stringify([A.bf.n, A.bf.mask]));
    run(room, sec(1));
    assert(A.bf.n === B3.at - 1 && A.bf.mask === 3 && A.bf.stage === 0, '第一次掉階（優雅的晚宴 → 飽腹感）：' + JSON.stringify([A.bf.n, A.bf.mask, A.bf.stage]));
    run(room, sec(SD));
    assert(A.bf.n === B2.at - 1 && A.bf.mask === 1 && A.bf.stage === 0, '第二次掉階（飽腹感 → 硬血術）：' + JSON.stringify([A.bf.n, A.bf.mask, A.bf.stage]));
    run(room, sec(SD));
    assert(A.bf.n === B1.at - 1 && A.bf.mask === 0 && A.bf.stage === 0, '第三次掉階（硬血術 → 沒有增益）：' + JSON.stringify([A.bf.n, A.bf.mask, A.bf.stage]));
    run(room, sec(P.starve - 1));
    assert(A.bf.stage === 0 && A.bf.mask === 0 && A.bf.n === B1.at - 1, '增益掉光後 ' + P.starve + ' 秒內還沒有減益：' + JSON.stringify([A.bf.stage, A.bf.n]));
    run(room, sec(1.5));
    assert(A.bf.stage === 1 && A.bf.mask === 16, '增益掉光後滿 ' + P.starve + ' 秒才進血渴：' + JSON.stringify([A.bf.stage, A.bf.mask]));
    return '70 → ' + (B3.at - 1) + ' → ' + (B2.at - 1) + ' → ' + (B1.at - 1) + '（各隔 ' + SD + ' 秒），再過 ' + P.starve + ' 秒才有血渴';
  });
  await test('滿層（100）也是一次只掉一階；' + SD + ' 秒內有造成傷害就不會掉', () => {
    duel(60); setChar(B, 't_tank'); place(room, B, LX + 60, LY, Math.PI);
    const B4 = P.buffs[3];
    blood(P.max, 0); run(room, sec(SD + 0.3));
    assert(A.bf.n === B4.at - 1 && A.bf.mask === 15, '100 層掉一階（掉到 ' + (B4.at - 1) + '，「' + B4.name + '」保留）：' + JSON.stringify([A.bf.n, A.bf.mask]));
    run(room, sec(SD));
    assert(A.bf.n === B3.at - 1 && A.bf.mask === 11, '再掉一階：「' + B3.name + '」沒了、「' + B4.name + '」還在：' + JSON.stringify([A.bf.n, A.bf.mask]));
    room.debug(A, { cmd: 'blood', n: 70, idle: 0, keep: 0 }); run(room, sec(SD - 1)); hit(10); run(room, sec(SD - 1));
    assert(A.bf.n === 71 && A.bf.mask === 7, '中途打到人：重新計時，沒有掉階：' + JSON.stringify([A.bf.n, A.bf.mask]));
    run(room, sec(1.3));
    assert(A.bf.n === B3.at - 1, '從那一下起滿 ' + SD + ' 秒才掉：' + A.bf.n);
    setChar(B, 'default');
    return '100 → ' + (B4.at - 1) + ' → ' + (B3.at - 1) + '（' + B4.name + '保留）；中途打到人就重新算 ' + SD + ' 秒';
  });
  await test('優雅的晚宴（V0.5.3）：所有傷害再 +2（60 層時手槍 20 + 2 + 2）、每造成 10 點傷害恢復 1 生命', () => {
    duel(60); setChar(B, 't_tank'); place(room, B, LX + 60, LY, Math.PI);
    blood(B3.at, 0); run(room, 1);
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, 12);
    const shot = 400 - B.hp;
    assert(shot === WEAPONS[WI.pistol].damage + B2.damageAdd + B3.damageAdd, '60 層的手槍：' + shot);
    room.debug(A, { cmd: 'hp', hp: 50 }); blood(B3.at, 0); A.lz = 0;
    let hp0 = B.hp; hit(46);                                      // 46 + 4 = 50 點傷害 → 回 5
    assert(hp0 - B.hp === 50 && A.hp === 55, '造成 50 點傷害應該回 5：' + JSON.stringify([hp0 - B.hp, A.hp]));
    hit(1); assert(A.hp === 55, '只多 5 點不該回血：' + A.hp);     // 1 + 4 = 5
    hit(1); assert(A.hp === 56, '再 5 點湊滿 10 點應該回 1：' + A.hp);
    room.debug(A, { cmd: 'hp', hp: 50 }); blood(B2.at, 0); A.lz = 0; hit(48);
    assert(A.hp === 50, '沒到 60 層不該吸血：' + A.hp);
    blood(B3.at, 0); room.debug(A, { cmd: 'hp', hp: A.maxHp }); hit(96);
    assert(A.hp === A.maxHp, '滿血不會超過上限：' + JSON.stringify([A.hp, A.maxHp]));
    setChar(B, 'default');
    return '手槍 ' + shot + '；造成 50 回 5、再 10 回 1；35 層不吸血';
  });
  await test('再次造成傷害：所有減益立刻清除、飢餓重新計時（被扣掉的生命和護甲不會自己回來）', () => {
    duel(60); room.debug(A, { cmd: 'armor', v: 30 }); blood(0, P.starve * 3 + 0.5); run(room, 3);
    assert(A.bf.stage === 3 && A.maxHp === 60 && A.armor === 0, '先確認三項減益都在：' + JSON.stringify([A.bf.stage, A.maxHp, A.armor]));
    const hp0 = A.hp; hit(10); run(room, 1);
    assert(A.bf.stage === 0 && A.bf.mask === 0 && A.maxHp === 100 && A.bf.n === 1, '打到人之後：' + JSON.stringify([A.bf.stage, A.bf.mask, A.maxHp, A.bf.n]));
    assert(A.hp === hp0 && A.armor === 0, '生命和護甲不會自己回來：' + JSON.stringify([A.hp, hp0, A.armor]));
    near(walk1s(), CFG.BASE_SPEED, 2, '移速恢復');
    run(room, sec(P.starve - 1.5));
    assert(A.bf.stage === 0, '重新計時：' + P.starve + ' 秒內不該再有減益');
    run(room, sec(1)); assert(A.bf.stage === 1, '滿 ' + P.starve + ' 秒又進血渴：' + A.bf.stage);
    return '三項減益 → 打到人 → 全部清除，' + P.starve + ' 秒後才又開始';
  });
  await test('一直不見血會餓死：不算任何人的擊殺，擊殺訊息的原因是「' + WEAPONS[STARVE_W].name + '」', () => {
    duel(250); const d0 = A.deaths, k0 = [B.kills, C.kills];
    blood(0, P.starve * 3); run(room, sec(60 / (D2.drain + D3.drain)) + sec(1));
    const die = ev(B, 'die', (e) => e[1] === A.id)[0];
    assert(die && die[2] === 0 && die[3] === STARVE_W, '死亡事件：' + JSON.stringify(die));
    assert(A.deaths === d0 + 1 && B.kills === k0[0] && C.kills === k0[1], '死亡 +1、沒有人拿到擊殺：' + JSON.stringify([A.deaths, B.kills, C.kills]));
    run(room, sec(CFG.RESPAWN_TIME) + 3);
    assert(A.alive && A.bf.stage === 0 && A.bf.n === 0 && A.maxHp === 100 && A.hp === 100, '重生後從頭開始：' + JSON.stringify([A.alive, A.bf.stage, A.hp]));
    return '餓死（' + WEAPONS[STARVE_W].name + '），重生後 0 層、沒有減益';
  });
  await test('從滿血完全不打人：大約 ' + (P.starve * 3) + ' 秒三項減益到齊，之後才會餓死', () => {
    duel(250); let deadAt = -1;
    run(room, sec(P.starve * 3 + 15), (i) => { if (deadAt < 0 && !A.alive) deadAt = (i + 1) / TICK; });
    assert(deadAt > P.starve * 3 && deadAt < P.starve * 3 + 10, '倒下的時間：' + deadAt);
    run(room, sec(CFG.RESPAWN_TIME) + 3);
    return '滿血不打人，' + deadAt.toFixed(1) + ' 秒後餓死';
  });
  await test('房間還在等人（沒有對手可以打）時飢餓不計時；開打後才開始', () => {
    const r = mkRoom({ legacy: false });
    const p = join(r, '一個人', { loadout: Loadout.normalize({ c: 'vampire' }) });
    run(r, sec(P.starve * 2));
    assert(r.match.state === STATE.WAITING && p.bf.stage === 0 && p.hp === 100, '等待中：' + JSON.stringify([r.match.state, p.bf.stage, p.hp]));
    join(r, '對手', { loadout: Loadout.normalize(null) }); run(r, sec(P.starve - 1));
    assert(r.match.state === STATE.PLAYING && p.bf.stage === 0, '開打後還沒到時間：' + p.bf.stage);
    run(r, sec(1.3));
    assert(p.bf.stage === 1, '開打滿 ' + P.starve + ' 秒：' + p.bf.stage);
    return '等待 ' + P.starve * 2 + ' 秒沒事；開打 ' + P.starve + ' 秒後進血渴';
  });

  // ================================================================== 永恆血夜
  group('主動「永恆血夜」（C；V0.7 在 Q）');
  await test('不到 ' + K.cost + ' 層按 C：不發動、不進冷卻，告訴自己還差幾層', () => {
    duel(50); blood(K.cost - 1); run(room, 1); clearAll(room);
    tapV(); run(room, 5);
    const no = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 0)[0];
    assert(!A.bn && A.ccd[K.uid] <= room.time && A.bf.n === K.cost - 1 && B.hp === 100, '不該發動：' + JSON.stringify([!!A.bn, A.bf.n, B.hp]));
    assert(no && no[3] === 1 && ev(B, 'cs').length === 0, '只有自己收到「還差 1 層」：' + JSON.stringify(no));
    return '79 層：沒發動，還差 ' + no[3] + ' 層';
  });
  await test(K.cost + ' 層以上按 C：消耗 ' + K.cost + ' 層、冷卻 ' + K.cooldown + ' 秒、持續 ' + K.duration + ' 秒', () => {
    duel(250); blood(K.cost + 5); run(room, 1); clearAll(room);
    assert(A.bf.mask === 7, '85 層時三段增益都在');
    tapV();
    assert(A.bn && A.bf.n === 5 && A.bf.mask === 0 && A.maxHp === 100, '施放後：' + JSON.stringify([!!A.bn, A.bf.n, A.bf.mask, A.maxHp]));
    near(A.ccd[K.uid] - room.time, K.cooldown, 0.1, '冷卻');
    assert(room.actOf(A, room.time) === ACT.CHAR_CAST, '施放中的動作代號應該是 CHAR_CAST：' + room.actOf(A, room.time));
    let ticks = 0; run(room, sec(K.duration + 1), () => { if (A.bn) ticks++; });
    near((ticks + 2) / TICK, K.duration, 0.1, '持續時間');
    const st = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0], en = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2)[0];
    assert(st && st[3] === K.duration && en, '開始與結束事件：' + JSON.stringify([st, en]));
    blood(K.cost + 5); tapV(); run(room, 5);
    assert(!A.bn && A.bf.n === K.cost + 5, '冷卻中不能再放：' + JSON.stringify([!!A.bn, A.bf.n]));
    return '85 層 → 5 層，持續 ' + ((ticks + 2) / TICK).toFixed(2) + ' 秒，冷卻 ' + K.cooldown + ' 秒';
  });
  await test('碰到血河每秒失去 ' + K.dps + ' 生命（' + K.duration + ' 秒共 ' + K.dps * K.duration + '），不看護甲；失去的生命每 ' + P.per + ' 點轉成 1 層', () => {
    duel(50); setChar(B, 't_tank'); place(room, B, LX + 50, LY, Math.PI); room.debug(B, { cmd: 'armor', v: 30 });
    blood(K.cost); run(room, 1); clearAll(room);
    tapV(); run(room, sec(1) - 2);
    near(400 - B.hp, K.dps, K.dps * K.tick + 0.01, '第 1 秒失去的生命');
    run(room, sec(K.duration) + 6);
    assert(400 - B.hp === K.dps * K.duration && B.armor === 30, '乙失去的生命與護甲：' + JSON.stringify([400 - B.hp, B.armor]));
    assert(A.bf.n === Math.floor(K.dps * K.duration / P.per), '轉換的層數：' + A.bf.n);
    const hits = ev(B, 'hit', (e) => e[1] === B.id && e[2] === A.id && e[7] === CHAR_W);
    assert(hits.length === Math.round(K.duration / K.tick) && hits.every((e) => e[3] === K.dps * K.tick), '每 ' + K.tick + ' 秒一次、每次 ' + K.dps * K.tick + '：' + hits.length);
    assert(A.combo === 0 && hits.every((e) => e[11] === 0), '血河的每一跳不算進連擊數：' + A.combo);
    setChar(B, 'default');
    return '乙失去 ' + K.dps * K.duration + ' 生命（護甲沒動），吸血鬼 0 → ' + A.bf.n + ' 層';
  });
  await test('半徑 ' + K.radius + ' px：圈內的人受傷，圈外的人沒事；自己不受傷', () => {
    duel(K.radius - 2, { cx: LX - (K.radius + CFG.PLAYER_R + 6), cy: LY });
    blood(K.cost); run(room, 1); clearAll(room);
    tapV(); run(room, sec(1));
    assert(B.hp < 100 && C.hp === 100 && A.hp === 100, '乙在圈內、丙在圈外：' + JSON.stringify([B.hp, C.hp, A.hp]));
    return '距離 ' + (K.radius - 2) + ' 的乙剩 ' + B.hp + '；距離 ' + (K.radius + CFG.PLAYER_R + 6) + ' 的丙 ' + C.hp;
  });
  await test('牆擋得住：隔著掩體的人不受傷', () => {
    const wl = Fd.thinWall(60), ax = wl.r.x - 18, bx = wl.r.x + wl.r.w + 18;
    place(room, A, ax, wl.cy, 0); place(room, B, bx, wl.cy, Math.PI); place(room, C, far.x, far.y, 0); run(room, 3); clearAll(room);
    assert(Math.abs(bx - ax) < K.radius && !room.map.lineOfSight(A.x, A.y, B.x, B.y), '兩人要在半徑內而且中間有牆');
    blood(K.cost); run(room, 1); tapV(); run(room, sec(1.5));
    assert(A.bn && B.hp === 100, '隔著牆不該受傷：' + B.hp);
    room.debug(A, { cmd: 'reset' });
    return '相距 ' + Math.round(bx - ax) + ' px、中間有掩體：乙 ' + B.hp;
  });
  await test('施放期間可以移動，血河跟著自己走', () => {
    duel(K.radius + 70, { dy: 20 });
    blood(K.cost); run(room, 1); clearAll(room);
    tapV(); const x0 = A.x;
    run(room, 6); assert(B.hp === 100, '一開始乙在圈外：' + B.hp);
    A.in.bits = IN.RIGHT; run(room, sec(1.5)); A.in.bits = 0;
    near(A.x - x0, CFG.BASE_SPEED * K.moveMult * 1.5, 4, '1.5 秒走的距離');
    assert(B.hp < 100, '走近之後乙應該受傷：' + B.hp);
    room.debug(A, { cmd: 'reset' });
    return '走了 ' + (A.x - x0).toFixed(0) + ' px，乙剩 ' + B.hp;
  });
  await test('施放期間不能攻擊：開槍、武器技能、投擲物都沒反應；結束後恢復', () => {
    duel(250, { dy: 60 }); blood(K.cost); run(room, 1); tapV(); clearAll(room);
    A.in.bits = IN.FIRE | IN.THROW; run(room, sec(1)); A.in.bits = 0; run(room, 3);
    room.onSwitch(A, WI.fists); run(room, sec(0.4));
    A.in.bits = IN.FIRE | IN.SKILL | IN.SKILL2 | IN.SKILL3; run(room, sec(1)); A.in.bits = 0; run(room, 3);
    assert(A.bn, '還在施放中');
    const did = ev(A, 'shot').length + ev(A, 'sw').length + ev(A, 'th').length + ev(A, 'sk').length + ev(A, 'fs').length;
    assert(did === 0 && A.thr.n === 2 && A.ammo[WI.pistol].mag === WEAPONS[WI.pistol].mag, '施放中不該有任何攻擊：' + JSON.stringify([did, A.thr.n]));
    run(room, sec(K.duration - 2)); assert(!A.bn, '應該已經結束');
    A.in.bits = IN.FIRE; run(room, sec(0.5)); A.in.bits = 0;
    assert(ev(A, 'sw', (e) => e[1] === A.id).length > 0, '結束後應該可以攻擊');
    room.onSwitch(A, WI.pistol); run(room, sec(0.4));
    return '施放中 0 次攻擊；結束後正常';
  });
  await test('被血河扣到死：算吸血鬼的擊殺，擊殺訊息用角色技能的代號', () => {
    duel(40); blood(K.cost); run(room, 1); clearAll(room);
    const k0 = A.kills; tapV(); run(room, sec(3));
    const die = ev(A, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[2] === A.id && die[3] === CHAR_W && A.kills === k0 + 1, '死亡事件：' + JSON.stringify(die));
    run(room, sec(K.duration + CFG.RESPAWN_TIME));
    return '乙在 ' + (100 / K.dps).toFixed(1) + ' 秒左右倒下';
  });
  await test('自己在施放中死亡：血河立刻停止', () => {
    duel(50); setChar(B, 't_tank'); place(room, B, LX + 50, LY, Math.PI);
    blood(K.cost); run(room, 1); tapV(); run(room, sec(1));
    room.damage(A, B, 999, { kind: 'melee', w: WI.katana, dir: 0, x: A.x, y: A.y, nocrit: true });
    const hp0 = B.hp; run(room, sec(2));
    assert(!A.alive && !A.bn && B.hp === hp0, '死後不該再扣血：' + JSON.stringify([A.alive, !!A.bn, B.hp, hp0]));
    setChar(B, 'default'); run(room, sec(CFG.RESPAWN_TIME));
    return '吸血鬼倒下後乙不再失血';
  });

  // ================================================================== V0.5.2：擊殺回血、永恆血夜期間減傷
  group('V0.5.2：擊殺回復生命、永恆血夜期間減傷');
  const strike = (v, a, dmg, extra) => room.damage(v, a, dmg, Object.assign({ kind: 'melee', w: WI.katana, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, extra || {}));
  const revive = () => run(room, sec(CFG.RESPAWN_TIME) + 4);
  await test('數字在設定檔：擊殺回復的量是「少量」、施放期間受到的傷害倍率小於 1', () => {
    assert(P.killHeal > 0 && P.killHeal <= 30, '擊殺回復應該是少量：' + P.killHeal);
    assert(K.damageTaken > 0 && K.damageTaken <= 0.5, '施放期間應該大幅減傷：' + K.damageTaken);
    return '擊殺回復 ' + P.killHeal + ' 生命；施放期間受到的傷害 ×' + K.damageTaken;
  });
  await test('擊殺一名敵人回復 ' + P.killHeal + ' 生命，不會超過生命上限；滿血時不回', () => {
    duel(60); room.debug(A, { cmd: 'hp', hp: 50 }); clearAll(room);
    strike(B, A, 999); run(room, 2);
    let kh = ev(B, 'kh', (e) => e[1] === A.id);
    assert(!B.alive && A.hp === 50 + P.killHeal && kh.length === 1 && kh[0][2] === P.killHeal, '擊殺後：' + JSON.stringify([B.alive, A.hp, kh]));
    revive(); duel(60); room.debug(A, { cmd: 'hp', hp: A.maxHp - 5 }); clearAll(room);
    strike(B, A, 999); run(room, 2);
    kh = ev(A, 'kh', (e) => e[1] === A.id);
    assert(A.hp === A.maxHp && kh.length === 1 && kh[0][2] === 5, '只差 5 就滿：' + JSON.stringify([A.hp, A.maxHp, kh]));
    revive(); duel(60); clearAll(room);
    strike(B, A, 999); run(room, 2);
    assert(A.hp === A.maxHp && ev(A, 'kh').length === 0, '滿血時不該有回復事件');
    revive();
    return '50 → ' + (50 + P.killHeal) + '；差 5 滿血時只回 5；滿血不回';
  });
  await test('用永恆血夜擊殺也會回復；別人的擊殺、別的角色的擊殺不會讓吸血鬼回血', () => {
    duel(40); blood(K.cost); room.debug(A, { cmd: 'hp', hp: 40 }); run(room, 1); clearAll(room);
    tapV(); run(room, sec(3));
    assert(!B.alive && A.hp === 40 + P.killHeal && ev(A, 'kh', (e) => e[1] === A.id).length === 1, '血河擊殺後：' + JSON.stringify([B.alive, A.hp]));
    run(room, sec(K.duration)); revive();
    duel(60, { cx: LX + 80, cy: LY }); room.debug(A, { cmd: 'hp', hp: 40 }); room.debug(C, { cmd: 'hp', hp: 40 }); clearAll(room);
    strike(B, C, 999); run(room, 2);
    assert(!B.alive && A.hp === 40 && C.hp === 40 && ev(A, 'kh').length === 0, '丙（預設角色）擊殺乙：' + JSON.stringify([A.hp, C.hp]));
    revive();
    return '血河擊殺 40 → ' + (40 + P.killHeal) + '；丙擊殺時誰都沒回血';
  });
  await test('永恆血夜施放中受到的傷害 ×' + K.damageTaken + '；結束後恢復原樣；固定傷害不受影響', () => {
    duel(250); blood(K.cost); run(room, 1); tapV(); run(room, 3);
    assert(A.bn, '應該在施放中');
    let hp0 = A.hp; strike(A, B, 50);
    const cut = hp0 - A.hp;
    assert(cut === Math.round(50 * K.damageTaken), '施放中吃 50 的攻擊：' + cut);
    hp0 = A.hp; strike(A, B, 30, { pure: true });
    assert(hp0 - A.hp === 30, '固定傷害不減：' + (hp0 - A.hp));
    run(room, sec(K.duration)); assert(!A.bn, '應該已經結束');
    room.debug(A, { cmd: 'hp', hp: 100 }); hp0 = A.hp; strike(A, B, 50);
    assert(hp0 - A.hp === 50, '結束後吃 50 的攻擊：' + (hp0 - A.hp));
    room.debug(A, { cmd: 'reset' });
    return '施放中 50 → ' + cut + '；固定傷害 30 → 30；結束後 50 → 50';
  });
  await test('施放中被手槍打：傷害照比例減少', () => {
    place(room, A, LX + 60, LY, Math.PI); place(room, B, LX, LY, 0); place(room, C, far.x, far.y, 0); run(room, 3);
    setChar(B, 't_tank'); place(room, B, LX, LY, 0);              // 乙血厚一點，不會在測完之前被血河扣到死
    blood(K.cost); run(room, 1); tapV(); run(room, 2); clearAll(room);
    const hp0 = A.hp;
    B.in.bits = IN.FIRE; run(room, 2); B.in.bits = 0; run(room, 12);
    const got = hp0 - A.hp, want = Math.round(WEAPONS[WI.pistol].damage * K.damageTaken);
    assert(got === want, '手槍 ' + WEAPONS[WI.pistol].damage + ' 應該變成 ' + want + '：' + got);
    room.debug(A, { cmd: 'reset' }); setChar(B, 'default'); run(room, 2);
    return '手槍 ' + WEAPONS[WI.pistol].damage + ' → ' + got;
  });

  // ================================================================== V0.5.4：紅翼蝠王（飛行）、利爪（專屬近戰武器）
  group('V0.5.4：被動「紅翼蝠王」（空白鍵飛行）');
  const FL = VA.flight, CW = WEAPONS[WI.claws], FLY = IN.FLY;
  const tapFly = (d) => { A.in.d = d === undefined ? 400 : d; A.in.bits |= FLY; run(room, 2); A.in.bits &= ~FLY; };
  await test('設定檔：飛行「紅翼蝠王」要有血宴才能飛；專屬近戰武器「利爪」（傷害一般、出手快、會吸血）', () => {
    assert(FL && FL.name === '紅翼蝠王' && FL.need >= 1 && FL.range > 0 && FL.range <= 120 && FL.cooldown > 0, '飛行：' + JSON.stringify(FL));
    assert(VA.weapons[0] === 'claws' && CW && CW.name === '利爪' && CW.type === 'melee' && CW.charOnly === 'vampire', '利爪：' + JSON.stringify([VA.weapons, CW && CW.charOnly]));
    assert(CW.leech > 0 && CW.cooldown < WEAPONS[WI.katana].cooldown && CW.damage >= WEAPONS[WI.fists].damage && CW.damage <= WEAPONS[WI.katana].damage, '傷害一般、出手快、會吸血：' + JSON.stringify([CW.damage, CW.cooldown, CW.leech]));
    let other = null; try { CH.define({ id: 't_claw', weapons: ['claws'] }); } catch (e) { other = e; }
    assert(other && !CH.has('t_claw') && CFG.ITEMS.weapon === undefined, '利爪只屬於吸血鬼（別的角色帶不了），地上也沒有武器');
    return '飛行最遠 ' + FL.range + ' px、冷卻 ' + FL.cooldown + ' 秒；利爪 ' + CW.damage + ' 傷害、每 ' + CW.cooldown + ' 秒一下、吸血 ' + CW.leech * 100 + '%';
  });
  await test('沒有血宴按空白鍵：飛不起來、不進冷卻，只告訴自己', () => {
    duel(250); clearAll(room); const x0 = A.x;
    tapFly(); run(room, 6);
    const no = ev(A, 'fy', (e) => e[1] === A.id && e[2] === 0)[0];
    assert(!A.air && A.x === x0 && A.fcd <= room.time && no && no[3] === FL.need && ev(B, 'fy').length === 0, JSON.stringify([!!A.air, A.x - x0, no]));
    return '0 層：沒飛，還差 ' + no[3] + ' 層';
  });
  await test('有血宴按空白鍵：朝準心飛 ' + FL.range + ' px，' + (FL.cost ? '消耗 ' + FL.cost + ' 層' : '不消耗血宴') + '，冷卻 ' + FL.cooldown + ' 秒', () => {
    duel(250); blood(FL.need + FL.cost, 0); run(room, 1); clearAll(room); const x0 = A.x, y0 = A.y;
    tapFly();
    assert(A.air && A.air.fly && room.actOf(A, room.time) === ACT.BAT, '應該在飛：' + JSON.stringify([!!A.air, room.actOf(A, room.time)]));
    assert(rowOf(B, A.id)[7] === ACT.BAT, '別人看到的動作代號：' + JSON.stringify(rowOf(B, A.id)));
    run(room, sec(FL.range / FL.speed) + 4);
    near(A.x - x0, FL.range, 1, '飛的距離'); assert(!A.air && Math.abs(A.y - y0) < 1, '落地：' + JSON.stringify([!!A.air, A.y - y0]));
    assert(A.bf.n === FL.need, '層數：' + A.bf.n);
    near(A.fcd - room.time, FL.cooldown - FL.range / FL.speed, 0.3, '冷卻');
    const st = ev(B, 'fy', (e) => e[1] === A.id && e[2] === 1)[0], en = ev(B, 'fy', (e) => e[1] === A.id && e[2] === 2)[0];
    assert(st && en && Math.abs(st[3] - (x0 + FL.range)) <= 1 && Math.abs(en[3] - A.x) <= 1, '起飛與落地事件：' + JSON.stringify([st, en]));
    const x1 = A.x; tapFly(); run(room, 10);
    assert(A.x === x1 && !A.air, '冷卻中不能再飛');
    blood(FL.need + FL.cost, 0); run(room, sec(FL.cooldown)); const x2 = A.x; tapFly(30); run(room, 12);
    near(A.x - x2, 30, 1, '準心比較近就只飛到準心');
    return '飛了 ' + (x1 - x0).toFixed(0) + ' px；冷卻中不能再飛；準心在 30 px 就只飛 30';
  });
  await test('無視障礙：可以直接飛過牆與掩體', () => {
    const wl = Fd.thinWall(60), ax = wl.r.x - 16;
    place(room, A, ax, wl.cy, 0); place(room, B, far.x, far.y, 0); place(room, C, far.x + 20, far.y, 0); blood(5, 0); run(room, 3);
    const wx = A.x; A.in.bits = IN.RIGHT; run(room, sec(0.5)); A.in.bits = 0;
    assert(A.x < wl.r.x, '走路過不去：' + JSON.stringify([A.x, wl.r.x]));
    place(room, A, ax, wl.cy, 0); blood(5, 0); run(room, 2); tapFly(60); run(room, sec(0.4));
    assert(A.x > wl.r.x + wl.r.w && !A.air, '應該落在牆的另一邊：' + JSON.stringify([A.x, wl.r.x + wl.r.w]));
    assert(!room.map.circleBlocked(A.x, A.y, CFG.PLAYER_R), '落點要站得下人');
    return '從 x=' + Math.round(ax) + ' 飛到 x=' + Math.round(A.x) + '（牆在 ' + wl.r.x + '～' + (wl.r.x + wl.r.w) + '）';
  });
  await test('飛行途中不會被攻擊到：步槍連射打不中、血河和近戰也碰不到；落地後照常會中', () => {
    place(room, A, LX + 60, LY, 0); place(room, B, LX, LY, 0); place(room, C, far.x, far.y, 0);
    room.onSwitch(B, WI.rifle); room.debug(A, { cmd: 'hp', hp: 2000 }); blood(5, 0); run(room, sec(0.5)); clearAll(room);
    B.in.bits = IN.FIRE; run(room, sec(0.6));
    const before = ev(A, 'hit', (e) => e[1] === A.id && e[3] > 0).length;
    assert(before >= 3, '起飛前應該一直被打中：' + before);
    let inAir = 0, hitInAir = 0, seen = ev(A, 'hit', (e) => e[1] === A.id && e[3] > 0).length;
    A.in.d = 400; A.in.bits |= FLY;
    run(room, sec(0.6), (i) => {
      if (i === 1) A.in.bits &= ~FLY;
      const n = ev(A, 'hit', (e) => e[1] === A.id && e[3] > 0).length;
      if (A.air) { inAir++; hitInAir += n - seen; }
      seen = n;
    });
    const after = ev(A, 'hit', (e) => e[1] === A.id && e[3] > 0).length;
    B.in.bits = 0; run(room, 5); room.onSwitch(B, WI.pistol); run(room, sec(0.4));
    assert(inAir >= 5 && hitInAir === 0, '飛行的 ' + inAir + ' 個 tick 裡被打中 ' + hitInAir + ' 次');
    assert(after > before, '落地後應該又被打中：' + JSON.stringify([before, after]));
    room.debug(A, { cmd: 'reset' });
    return '飛行 ' + inAir + ' 個 tick：0 次命中；起飛前 ' + before + ' 次、落地後又中 ' + (after - before) + ' 次';
  });
  await test('自己：快照有飛行的冷卻（fc）；預設角色沒有、按空白鍵也沒反應', () => {
    duel(250); blood(5, 0); run(room, 2);
    assert(A.snap.me.fc === 0 && B.snap.me.fc === undefined, JSON.stringify([A.snap.me.fc, B.snap.me.fc]));
    const bx = B.x; B.in.d = 400; B.in.bits |= FLY; run(room, 3); B.in.bits &= ~FLY; run(room, 6);
    assert(!B.air && B.x === bx, '預設角色不該飛');
    tapFly(); run(room, 3);
    assert(A.snap.me.fc > FL.cooldown - 1, '起飛後的冷卻：' + A.snap.me.fc);
    run(room, sec(0.5)); room.debug(A, { cmd: 'reset' });
    return 'fc 有送；預設角色不會飛';
  });

  group('V0.5.4：專屬近戰武器「利爪」');
  await test('有配置的吸血鬼（V0.7.1）：武器欄是利爪和夜宴（近戰競技只有利爪），舊配置的主武器、副武器不帶；溫迪戈換不到利爪', () => {
    const out = [];
    for (const mode of MODES.order.filter((m) => !MODES.list[m].story)) {      // 劇本（V0.13）的角色由劇本決定，不看配置
      const r = mkRoom({ legacy: false, mode });
      const p = join(r, '吸', { loadout: Loadout.normalize({ p: 'pistol', s: 'katana', c: 'vampire' }) });
      const q = join(r, '溫', { loadout: Loadout.normalize({ c: 'wendigo' }) });
      run(r, 3);
      const want = r.mode.guns === false ? [WI.claws, WI.lance].join() : [WI.claws, WI.nightfeast, WI.lance].join();     // V0.8.1：第三格硬血長矛（杯中滿溢之前換不過去）
      assert(p.slots.join() === want && p.w === WI.claws, mode + '：' + JSON.stringify([p.slots, p.w]));
      assert(q.slots.indexOf(WI.claws) < 0, '溫迪戈不該有利爪：' + JSON.stringify(q.slots));
      r.onSwitch(q, WI.claws); r.onSwitch(p, WI.pistol); run(r, 2);
      assert(q.w !== WI.claws && p.w === WI.claws, mode + ' 換武器：' + JSON.stringify([q.w, p.w]));
      r.onSwitch(p, WI.lance); run(r, 2);
      assert(p.w === WI.claws, mode + ' 還沒到杯中滿溢就換不到硬血長矛：' + p.w);
      out.push(mode + (r.mode.guns === false ? '（只有利爪）' : ''));
    }
    return out.join('、') + '：利爪、夜宴、（鎖住的）硬血長矛';
  });
  await test('地上沒有武器（V0.7）：放不了、撿不到；吸血鬼死掉也不會掉利爪', () => {
    const r = mkRoom({ legacy: false });
    const p = join(r, '吸', { loadout: Loadout.normalize({ c: 'vampire' }) });
    const q = join(r, '溫', { loadout: Loadout.normalize({ c: 'wendigo' }) }); run(r, 3);
    r.debug(p, { cmd: 'item', kind: 'weapon', sub: 'bat', x: p.x + 4, y: p.y }); run(r, 1);
    r.onUse(p); run(r, 2);
    assert(p.slots.join() === [WI.claws, WI.nightfeast, WI.lance].join() && Array.from(r.items.values()).every((it) => it.kind !== 1), '武器欄：' + JSON.stringify(p.slots));
    p.invulnUntil = 0; r.damage(p, q, 999, { kind: 'melee', w: WI.halberd, dir: 0, x: p.x, y: p.y, nocrit: true }); run(r, 2);
    const dropped = Array.from(r.items.values()).filter((it) => !it.pt).map((it) => it.kind);
    assert(!p.alive && dropped.every((k) => k !== 1), '死亡掉落：' + JSON.stringify(dropped));
    return '武器欄是利爪和夜宴；死亡掉落 ' + JSON.stringify(dropped) + '（沒有武器）';
  });
  await test('利爪：每下 ' + CW.damage + ' 傷害、3 秒大約 ' + Math.round(3 / CW.cooldown) + ' 下；吸血 = 造成傷害的 ' + CW.leech * 100 + '%', () => {
    duel(CW.range - 2); setChar(B, 't_tank'); place(room, B, LX + CW.range - 2, LY, Math.PI);
    room.onSwitch(A, WI.claws); run(room, sec(0.4)); assert(A.w === WI.claws, '吸血鬼應該換得到利爪：' + A.w);
    room.debug(A, { cmd: 'hp', hp: 40 }); A.lz = 0; clearAll(room);
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(CW.windup + CW.active) + 2);
    const one = 400 - B.hp;
    assert(one === CW.damage && A.hp === 40 + Math.floor(CW.damage * CW.leech), '第一下：' + JSON.stringify([one, A.hp]));
    place(room, B, LX + CW.range - 2, LY, Math.PI); room.debug(A, { cmd: 'hp', hp: 40 }); A.lz = 0; blood(0, 0); run(room, sec(0.4)); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(3), () => { B.kvx = 0; B.kvy = 0; B.x = LX + CW.range - 2; B.y = LY; A.kvx = 0; A.kvy = 0; A.x = LX; A.y = LY; });      // 兩個人都固定在原地（不然乙會被推出範圍、甲第四下會撲過頭）
    A.in.bits = 0; run(room, 4);
    const n = ev(A, 'sw', (e) => e[1] === A.id).length, dealt = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id).reduce((s, e) => s + e[3], 0);
    near(n, 3 / CW.cooldown, 1.01, '3 秒揮幾下');
    assert(dealt >= CW.damage * (n - 2), '大部分都要打中：' + dealt);
    assert(A.hp >= Math.min(A.maxHp, 40 + Math.floor(dealt * CW.leech) - 1), '吸回來的生命：' + JSON.stringify([A.hp, dealt]));
    const hpEnd = A.hp;
    assert(hpEnd === 40 + Math.floor(dealt * CW.leech + 1e-6), '吸回來的生命要剛好是造成傷害的 ' + CW.leech * 100 + '%：' + JSON.stringify([hpEnd, dealt]));
    room.onSwitch(A, WI.pistol); run(room, sec(0.4)); setChar(B, 'default'); room.debug(A, { cmd: 'reset' });
    return '一下 ' + one + '、回 ' + Math.floor(CW.damage * CW.leech) + '；3 秒 ' + n + ' 下、造成 ' + dealt + '、生命 40 → ' + hpEnd;
  });
  await test('別的武器不會吸血（沒到 60 層時）；別的角色換不到利爪', () => {
    duel(20); setChar(B, 't_tank'); place(room, B, LX + 20, LY, Math.PI);
    room.debug(A, { cmd: 'hp', hp: 40 }); A.lz = 0; blood(0, 0); hit(50);
    assert(A.hp === 40, '武士刀的傷害不該吸血：' + A.hp);
    room.onSwitch(B, WI.claws); room.onSwitch(C, WI.claws); run(room, 2);
    assert(B.w !== WI.claws && C.w !== WI.claws, '別的角色不該換得到利爪：' + JSON.stringify([B.w, C.w]));
    setChar(B, 'default');
    return '武士刀打 50 不回血；乙、丙換不到利爪';
  });

  // ================================================================== 送給瀏覽器的資料
  group('送給瀏覽器的資料（HUD 與特效用）');
  await test('自己：血宴層數、幾秒沒造成傷害、現在的生命上限；技能冷卻與剩餘時間', () => {
    duel(250); blood(40, 3); run(room, 2);
    const me = A.snap.me;
    assert(me.bl === 40 && me.mh === 115 && Math.abs(me.bh - 3) < 0.2 && me.cds[0] === -1 && me.cds[1] === -1 && me.cds[2] === 0, JSON.stringify([me.bl, me.mh, me.bh, me.cds]));
    blood(K.cost); run(room, 1); tapV(); run(room, 2);
    assert(A.snap.me.cf > K.duration - 0.5 && A.snap.me.cfs === 2 && A.snap.me.cfu === K.uid && A.snap.me.cds[2] > K.cooldown - 0.5 && A.snap.me.bl === 0, '施放中：' + JSON.stringify([A.snap.me.cf, A.snap.me.cfs, A.snap.me.cds, A.snap.me.bl]));
    assert(B.snap.me.bl === undefined && B.snap.me.mh === undefined, '沒有被動的角色不會多送這些欄位');
    room.debug(A, { cmd: 'reset' });
    return 'bl / bh / mh 都有，預設角色沒有';
  });
  await test('別人看得到吸血鬼的狀態（第 9 欄）和「施放中」的動作；沒有狀態時那一列和以前一樣長', () => {
    duel(100); run(room, 2);
    assert(rowOf(B, A.id).length === 7 && rowOf(A, B.id).length === 7, '沒有狀態：' + JSON.stringify(rowOf(B, A.id)));
    blood(60, 1); run(room, 2);
    const r1 = rowOf(B, A.id);
    assert(r1.length === 9 && r1[7] === 0 && r1[8] === 7, '三段增益：' + JSON.stringify(r1));
    const bf = ev(B, 'bf', (e) => e[1] === A.id);
    assert(bf.length >= 1 && bf[bf.length - 1][2] === 7, '狀態變化的事件：' + JSON.stringify(bf));
    blood(5, P.starve + 0.2); run(room, 2);
    assert(rowOf(B, A.id)[8] === 16, '沒有增益 + 血渴：' + JSON.stringify(rowOf(B, A.id)));
    blood(K.cost, 0); run(room, 1); tapV(); run(room, 2);
    const r2 = rowOf(B, A.id);
    assert(r2[7] === ACT.CHAR_CAST, '施放中的動作代號：' + JSON.stringify(r2));
    room.debug(A, { cmd: 'reset' }); run(room, 2);
    return '增益狀態 ' + r1[8] + '、血渴狀態 16、施放中動作 ' + r2[7];
  });
  await test('把技能關掉的房間（mode.skills = false）：C 沒有作用，被動照常', () => {
    const r = mkRoom(); r.mode = Object.assign({}, r.mode, { skills: false });
    const p = join(r, '吸'), q = join(r, '對');
    r.debug(p, { cmd: 'char', id: 'vampire' }); r.debug(p, { cmd: 'reset' }); r.debug(q, { cmd: 'reset' });
    r.debug(p, { cmd: 'tp', x: LX, y: LY }); r.debug(q, { cmd: 'tp', x: LX + 40, y: LY });
    r.debug(p, { cmd: 'blood', n: K.cost }); run(r, 2);
    p.in.bits = V; run(r, 3); p.in.bits = 0; run(r, 3);
    assert(!p.bn && p.bf.n === K.cost && p.snap.me.cds.every((c) => c === -1) && p.bf.mask === 7, JSON.stringify([!!p.bn, p.bf.n, p.snap.me.cds, p.bf.mask]));
    return '沒有施放，80 層與增益都還在';
  });

  finish();
})();
