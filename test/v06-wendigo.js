'use strict';
/*
 * PIXEL ARENA - V0.6 角色「溫迪戈」的測試
 *
 * 和 test/v05-vampire.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 wendigo、shared/weapons.js 的 halberd），改了數字這裡不用跟著改；
 * 只有「使用者指定的數字」那一項是寫死的，用來確認設定檔沒有被改錯。
 *
 *   執行： npm run test:wendigo
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN, FL } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const { LocalServer } = require('../server/local.js');
const { WEAPONS, SKILLS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, V = IN.SKILL;          // V0.7 起毀滅之戟在 Q（變數名稱沿用 V）
const CHAR_W = W.weaponConfig.charSkillW;
const WE = CH.get('wendigo'), K = WE.skills[0], RS = WE.resist, DV = WE.devour;
const HB = WEAPONS[WI.halberd], POLE = WEAPONS[WI.polearm], RIOT = WEAPONS[WI.shield];
const D2R = Math.PI / 180;

CH.define({ id: 't_tank', name: '測試厚血', stats: { hp: 400 } });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.fz) p.fz = m.fz; if (m.e) for (const e of m.e) p.evs.push(e); } };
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
  console.log('PIXEL ARENA V0.6 角色「溫迪戈」測試');

  const room = mkRoom();
  const A = join(room, '溫迪戈'), B = join(room, '乙'), C = join(room, '丙');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 220 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  setChar(A, 'wendigo');
  // 等所有人都活著（被打死的人 3 秒後重生）
  function revive() { for (let i = 0; i < sec(CFG.RESPAWN_TIME) + 5 && [A, B, C].some((p) => !p.alive); i++) run(room, 1); }
  // 甲（溫迪戈）在 LX 面向右，乙在右邊 d 像素面向左，丙放到很遠的地方
  function duel(d, o) {
    o = o || {};
    revive();
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY + (o.dy || 0), Math.PI); place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    run(room, 3); clearAll(room);
  }
  // 直接對某人造成一次傷害（走伺服器唯一的扣血函式）。dir = 攻擊行進的方向
  const hit = (v, a, dmg, o) => room.damage(v, a, dmg, Object.assign({ kind: 'melee', w: WI.katana, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
  // 甲殺掉某人（算甲的擊殺）
  const slay = (v) => { room.debug(v, { cmd: 'hp', hp: 1 }); hit(v, A, 50); };
  const tapV = () => { A.in.bits |= V; run(room, 2); A.in.bits &= ~V; };
  function walk1s(p) { p = p || A; const x0 = p.x; p.in.bits = (p.in.bits & IN.ALT) | IN.RIGHT; run(room, sec(1)); p.in.bits &= IN.ALT; return p.x - x0; }
  // 按 V 並等到長戟擲出去；回傳從按下到擲出花了幾個 tick
  function hurl(d) {
    A.in.d = d === undefined ? 200 : d;
    tapV();
    let n = 2;
    while (A.hw && n < sec(K.charge) + 10) { run(room, 1); n++; }
    return n;
  }
  const untilEv = (type, f, max) => { let n = 0; while (!ev(A, type, f).length && n < max) { run(room, 1); n++; } return n; };

  // ================================================================== 設定檔
  group('設定檔');
  await test('溫迪戈是正式角色：加在清單最後面（前面的編號不變），不用任何開關就出現在角色選單、可以帶進場', () => {
    assert(CH.list[0].id === 'default' && CH.list[1].id === 'blade' && CH.list[2].id === 'vampire' && CH.list[3].id === 'wendigo' && CH.at(WE.idx) === WE, '清單順序：' + CH.list.map((c) => c.id));
    assert(WE.test === false && CH.testEnabled === false && CH.allowed('wendigo') && CH.visible().some((c) => c.id === 'wendigo'), '沒開測試開關也要看得到溫迪戈');
    assert(Loadout.normalize({ c: 'wendigo' }, { testChars: false }).c === 'wendigo' && Loadout.valid(Loadout.normalize({ c: 'wendigo' })), '配置裡的溫迪戈要合法');
    let other = null; try { CH.define({ id: 't_halb', weapons: ['halberd'] }); } catch (e) { other = e; }
    assert(other && !CH.has('t_halb'), '戟與盾只屬於溫迪戈：別的角色帶不了');
    return '選單（預設）：' + CH.visible().map((c) => c.name).join('、');
  });
  await test('使用者指定的數字都在設定檔（shared/characters.js 的 wendigo、shared/weapons.js 的 halberd）', () => {
    assert(WE.stats.hp === 150 && Math.abs(WE.stats.speed - CH.base.speed * 0.9) < 1e-9, '生命 150、移速 −10%：' + JSON.stringify(WE.stats));
    assert(WE.weapons.join() === 'halberd' && HB && HB.charOnly === 'wendigo' && HB.type === 'melee', '專屬武器：戟與盾，只有這一把');
    // V0.7.2：E 是主動的食人巫術、C 是超速進擊（這兩個的細節在 test/v072-wendigo.js）
    assert(K && K.kind === 'hurl' && K.key === 'Q' && WE.skills[1] && WE.skills[1].kind === 'gnaw' && WE.skills[2] && WE.skills[2].kind === 'onslaught', '毀滅之戟在 Q（V0.7 從 V 搬過來），E 食人巫術、C 超速進擊（V0.7.2）');
    assert(HB.range > POLE.range, '長戟的攻擊距離要比長柄武器遠：' + HB.range + ' vs ' + POLE.range);
    assert(HB.shield === true && HB.braceArc < 220 && HB.braceArc > RIOT.braceArc, '舉盾的角度比 220° 小（V0.8.1 縮小，現在 ' + HB.braceArc + '°），比防暴盾（' + RIOT.braceArc + '°）寬');
    assert(JSON.stringify(HB.guards) === '["bullet","melee"]', '舉盾只擋子彈和近戰普攻（V0.8.1）：' + JSON.stringify(HB.guards));
    assert(HB.braceBullet === 0 && HB.braceSniper === 0 && HB.braceMelee === 0 && HB.braceSkill === 0 && HB.braceKnockback === 0, '舉盾：正面免疫（各種傷害倍率都是 0）');
    assert(RS && RS.name === '不屈' && RS.knockback === 0 && RS.stun < 1 && RS.flinch < 1, '不屈：' + JSON.stringify(RS));
    // V0.7.2：殺夠多人生命上限 +50 搬到「無止境的飢餓」第 1 級（吃掉 3 人）
    assert(DV && DV.name === '溫迪戈的食人巫術' && DV.heal === 0.5 && DV.after === undefined && DV.hpBonus === undefined, '食人巫術：' + JSON.stringify(DV));
    assert(WE.hunger && WE.hunger.tiers[0].at === 3 && WE.hunger.tiers[0].hpAdd === 50, '生命上限 +50 在無止境的飢餓第 1 級：' + JSON.stringify(WE.hunger && WE.hunger.tiers[0]));
    assert(K && K.kind === 'hurl' && K.name === '毀滅之戟' && K.charge === 1 && K.damage === 120 && K.blastDamage === 60 && K.blastStun === 1, '毀滅之戟：' + JSON.stringify(K));
    assert(K.frostTime === 4 && K.frostSlow === 0.4 && K.stay === 3, '寒氣 4 秒、−40%、3 秒後飛回');
    assert(K.cooldown > 12 && K.range > 240 && K.blastRadius > 46 && K.frostRadius > 46, 'V0.8.1：冷卻變長、射程和落地範圍加大：' + JSON.stringify([K.cooldown, K.range, K.blastRadius, K.frostRadius]));
    return '生命 ' + WE.stats.hp + '、移速 ' + WE.stats.speed + '；長戟 ' + HB.damage + ' 傷害／' + HB.range + ' px；舉盾 ' + HB.braceArc + '°';
  });
  await test('單機模式：不用加任何網址參數就能選溫迪戈', async () => {
    const srv = new LocalServer({ bots: 1, defer: (f) => f() }), sock = srv.socket();
    let res = null;
    sock.connect();
    sock.emit('join', { mode: 'ffa', loadout: { c: 'wendigo' } }, (r) => { res = r; });
    assert(res && res.ok && res.ch === 'wendigo', JSON.stringify(res && [res.ok, res.ch]));
    assert(Array.isArray(res.slots) && res.slots.length === 1 && res.slots[0] === WI.halberd, '進場只帶戟與盾：' + JSON.stringify(res.slots));
    return '進場角色：' + res.ch + '，武器欄 ' + JSON.stringify(res.slots);
  });

  // ================================================================== 數值與武器
  group('生命、移速、專屬武器');
  await test('生命 150、每秒走 ' + WE.stats.speed + ' px（預設角色的 90%）', () => {
    duel(250);
    assert(A.chr.id === 'wendigo' && A.maxHp === 150 && A.hp === 150, '生命：' + JSON.stringify([A.chr.id, A.maxHp, A.hp]));
    const d = walk1s();
    near(d, WE.stats.speed, 3, '1 秒走的距離');
    return '1 秒走 ' + d.toFixed(1) + ' px';
  });
  await test('只能用戟與盾：舊配置的槍和副武器不會帶進場，不能切換；地上沒有武器', () => {
    const r = mkRoom({ legacy: false }), p = join(r, '重裝', { loadout: Loadout.normalize({ c: 'wendigo', p: 'rifle', s: 'katana' }) });
    assert(p.slots.length === 1 && p.slots[0] === WI.halberd && p.w === WI.halberd, '武器欄：' + JSON.stringify(p.slots));
    r.onSwitch(p, WI.rifle); r.onSwitch(p, WI.katana);
    assert(p.w === WI.halberd, '切不到別的武器');
    r.debug(p, { cmd: 'item', kind: 'weapon', sub: 'smg', x: p.x + 4, y: p.y });
    const n0 = r.items.size; r.onUse(p);
    assert(p.w === WI.halberd && r.items.size === n0 && Array.from(r.items.values()).every((it) => it.kind !== 1), '地上放不了武器、也撿不到');
    assert(p.thr.id && p.armor >= 0, '投擲物和裝備照帶');
    return '武器欄只有「' + HB.name + '」，投擲物 ' + p.thr.id + ' ×' + p.thr.n;
  });
  await test('左鍵長戟：打得到 ' + (HB.range + 2) + ' px 外的人（長柄武器最遠 ' + (POLE.range + CFG.PLAYER_R) + ' px），一下 ' + HB.damage + ' 傷害', () => {
    setChar(B, 't_tank'); duel(HB.range + 2);
    assert(HB.range + 2 > POLE.range + CFG.PLAYER_R, '這個距離長柄武器打不到');
    const hp0 = B.hp;
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(HB.windup + HB.active) + 3);
    assert(hp0 - B.hp === HB.damage, '傷害：' + (hp0 - B.hp));
    assert(ev(A, 'sw', (e) => e[1] === A.id && e[2] === WI.halberd).length === 1, '揮擊事件');
    return '乙 −' + (hp0 - B.hp);
  });

  // ================================================================== 舉盾
  group('右鍵舉盾：正面 ' + HB.braceArc + '° 內免疫普攻和子彈');
  await test('舉盾時正面來的子彈、近戰普攻免疫，也不會被擊退或打暈；技能和爆炸擋不住（V0.8.1）', () => {
    duel(60);
    A.in.bits = IN.ALT; run(room, 3);
    assert(A.blocking && (rowOf(B, A.id)[6] & FL.BLOCK), '舉盾狀態');
    let hp0 = A.hp;
    const res = [];
    res.push(hit(A, B, 40, { kind: 'bullet', w: WI.pistol, dir: Math.PI }));
    res.push(hit(A, B, 85, { kind: 'bullet', w: WI.sniper, dir: Math.PI, sniper: true }));
    res.push(hit(A, B, 50, { kind: 'melee', w: WI.hammer, dir: Math.PI, kb: 300, stun: 0.3 }));
    assert(A.hp === hp0 && res.every((r) => r === 2), '子彈和近戰應該擋下：' + JSON.stringify([hp0 - A.hp, res]));
    assert(A.kvx === 0 && A.kvy === 0 && room.time >= A.stunUntil, '不會被擊退、不會被打暈');
    hp0 = A.hp;
    const rx = hit(A, B, 20, { kind: 'explosion', w: 20, dir: Math.PI, kb: 260, stun: 0 }), dx = hp0 - A.hp;
    hp0 = A.hp;
    const rk = hit(A, B, 30, { kind: 'skill', w: SKILLS.execute.w, dir: Math.PI, kb: 400, stun: 0.7, guardBreak: true }), dk = hp0 - A.hp;
    assert(rx !== 2 && rk !== 2 && dx === 20 && dk === 30, '爆炸和技能擋不住，傷害吃滿：' + JSON.stringify([dx, dk, rx, rk]));
    near(A.stunUntil - room.time, 0.7 * RS.stun, 0.05, '技能的暈眩照樣有（照「不屈」打折）');
    assert(A.kvx === 0 && A.kvy === 0, '「不屈」照樣不會被擊退');
    room.debug(A, { cmd: 'hp', hp: A.maxHp }); A.in.bits = 0; run(room, sec(0.6));
    return '子彈、近戰 0 傷害；爆炸 −' + dx + '、技能 −' + dk;
  });
  await test('角度：正面左右各 ' + HB.braceArc / 2 + '° 以內擋得住（比防暴盾寬），超過就擋不住；背後完全擋不住', () => {
    duel(60); A.in.bits = IN.ALT; run(room, 3);
    const from = (deg) => { const hp0 = A.hp; hit(A, B, 30, { dir: Math.PI + deg * D2R }); const d = hp0 - A.hp; room.debug(A, { cmd: 'hp', hp: A.maxHp }); return d; };
    const d80 = from(80), dm80 = from(-80), d75 = from(75), d100 = from(100), dm100 = from(-100), d120 = from(120), dm120 = from(-120), d180 = from(180);
    assert(d80 === 0 && dm80 === 0, '80° 要擋得住：' + JSON.stringify([d80, dm80]));
    assert(RIOT.braceArc / 2 < 75 && d75 === 0, '75° 防暴盾擋不到（一半是 ' + RIOT.braceArc / 2 + '°），溫迪戈擋得住');
    assert(d100 === 30 && dm100 === 30, '100° 擋不住（V0.8.1 從 220° 縮小到 ' + HB.braceArc + '°）：' + JSON.stringify([d100, dm100]));
    assert(d120 === 30 && dm120 === 30 && d180 === 30, '120° 和背後擋不住：' + JSON.stringify([d120, dm120, d180]));
    A.in.bits = 0; run(room, 2);
    return '±80° 擋下，±100°、±120° 吃 30、背後吃 30';
  });
  await test('真的開槍打：舉盾面對槍口 0 傷害；轉身背對就會中彈', () => {
    duel(80);
    A.in.bits = IN.ALT; run(room, 3);
    const hp0 = A.hp;
    B.in.bits = IN.FIRE; run(room, 2); B.in.bits = 0; run(room, 12);
    assert(A.hp === hp0 && ev(B, 'be', (e) => e[4] === 2).length >= 1, '正面：' + (hp0 - A.hp));
    A.in.aim = Math.PI; run(room, 3);
    B.in.bits = IN.FIRE; run(room, 2); B.in.bits = 0; run(room, 12);
    assert(hp0 - A.hp === WEAPONS[WI.pistol].damage, '背後：' + (hp0 - A.hp));
    A.in.bits = 0; A.in.aim = 0; run(room, 2);
    return '正面 0、背後 −' + (hp0 - A.hp);
  });
  await test('沒舉起來就沒有減傷（盾平常只是掛在手上）；舉盾時走得很慢', () => {
    duel(60);
    const hp0 = A.hp; hit(A, B, 30, { dir: Math.PI });
    assert(hp0 - A.hp === 30, '沒舉盾：' + (hp0 - A.hp));
    duel(250); A.in.bits = IN.ALT; run(room, 2);
    const d = walk1s();
    near(d, WE.stats.speed * HB.braceMoveMult, 3, '舉盾走 1 秒');
    A.in.bits = 0; run(room, 2);
    return '沒舉盾吃滿 30；舉盾 1 秒走 ' + d.toFixed(1) + ' px';
  });
  await test('舉盾擋不住抓取技能（V0.8.1：盾只擋子彈和近戰普攻）', () => {
    duel(16); A.in.bits = IN.ALT; run(room, 3);
    const f = room.findGrabTarget(B, SKILLS.barrage, 0);
    assert(f.target === A && !f.blocked, '舉盾也抓得到：' + JSON.stringify([f.target && f.target.id, f.blocked && f.blocked.id]));
    A.in.bits = 0; run(room, 2);
    const f2 = room.findGrabTarget(B, SKILLS.barrage, 0);
    assert(f2.target === A, '放下盾也抓得到');
    return '舉盾、放下都抓得到';
  });

  // ================================================================== 不屈
  group('被動「不屈」');
  await test('不會被擊退：同樣一下，預設角色被打飛，溫迪戈原地不動', () => {
    duel(60);
    hit(A, B, 10, { dir: Math.PI, kb: 300 }); hit(B, A, 10, { dir: 0, kb: 300 });
    assert(A.kvx === 0 && A.kvy === 0, '溫迪戈的擊退速度：' + A.kvx);
    assert(B.kvx > 250, '預設角色的擊退速度：' + B.kvx);
    const ax = A.x; run(room, 10);
    assert(Math.abs(A.x - ax) < 0.01 && B.x > LX + 60 + 10, '位置：' + JSON.stringify([A.x - ax, B.x - LX - 60]));
    return '溫迪戈 0 px，乙被推 ' + (B.x - LX - 60).toFixed(0) + ' px';
  });
  await test('暈眩和受擊硬直時間 ×' + RS.stun + '／×' + RS.flinch, () => {
    duel(60);
    hit(A, B, 10, { dir: Math.PI, stun: 1 }); hit(B, A, 10, { dir: 0, stun: 1 });
    near(A.stunUntil - room.time, 1 * RS.stun, 0.001, '溫迪戈的暈眩'); near(B.stunUntil - room.time, 1, 0.001, '預設角色的暈眩');
    near(A.flinchUntil - room.time, CFG.FLINCH_TIME * RS.flinch, 0.001, '溫迪戈的硬直'); near(B.flinchUntil - room.time, CFG.FLINCH_TIME, 0.001, '預設角色的硬直');
    run(room, sec(1) + 2);
    return '1 秒的暈眩 → ' + (1 * RS.stun) + ' 秒；硬直 ' + CFG.FLINCH_TIME + ' → ' + (CFG.FLINCH_TIME * RS.flinch).toFixed(2) + ' 秒';
  });

  // ================================================================== 食人巫術
  group('被動「溫迪戈的食人巫術」');
  await test('殺死敵人時食用對方：' + DV.time + ' 秒內回復生命上限的 ' + DV.heal * 100 + '%（150 → 75）', () => {
    setChar(B, 'default'); duel(40);
    room.debug(A, { cmd: 'hp', hp: 20 });
    slay(B); run(room, 1);
    const e = ev(A, 'eat', (x) => x[1] === A.id)[0];
    assert(e && e[2] === B.id && e[3] === 75 && e[6] === 0 && e[7] === 1, '進食事件：' + JSON.stringify(e));
    assert(A.eat && A.hp < 95 && (rowOf(B, A.id)[8] & 4), '不是一口氣補滿，別人看得到正在進食：' + JSON.stringify([A.hp, rowOf(B, A.id)]));
    run(room, sec(DV.time) + 2);
    assert(A.hp === 95 && !A.eat && !(rowOf(C, A.id)[8] & 4), '吃完：' + A.hp);
    return '20 → ' + A.hp + '（+75）';
  });
  await test('回復不會超過生命上限；吃到一半被打死就沒了', () => {
    duel(40);
    room.debug(A, { cmd: 'hp', hp: 140 });
    slay(B); run(room, sec(DV.time) + 2);
    assert(A.hp === 150, '不超過上限：' + A.hp);
    duel(40);
    room.debug(A, { cmd: 'hp', hp: 10 });
    slay(B); run(room, 3);
    hit(A, C, 999, { dir: 0 });
    assert(!A.alive && !A.eat, '進食中被打死');
    return '140 → 150；進食中死亡不會繼續回血';
  });
  // V0.7.2：「殺死超過三名敵人後最大生命 +50」改成「無止境的飢餓」第 1 級（吃掉 3 人），同時食人巫術的回復提高到 70%
  const T1 = WE.hunger.tiers[0], lvOf = (viewer) => CH.hungerOfBits(WE, rowOf(viewer, A.id)[8] || 0);
  await test('同一條命吃掉 ' + T1.at + ' 人（無止境的飢餓第 1 級）後，生命上限 +' + T1.hpAdd + '、食人巫術回復 ' + T1.heal * 100 + '%；別人的血條也知道', () => {
    revive(); place(room, A, LX, LY, 0); run(room, 2); clearAll(room);
    assert(A.dk === 0 && A.maxHp === 150 && A.hl === 0, '一開始：' + JSON.stringify([A.dk, A.maxHp, A.hl]));
    for (let i = 1; i <= T1.at; i++) {
      revive(); room.debug(B, { cmd: 'tp', x: LX + 40, y: LY }); room.debug(B, { cmd: 'noinvuln' }); run(room, 1);
      slay(B); run(room, sec(DV.time) + 2);
      if (i < T1.at) assert(A.dk === i && A.maxHp === 150 && A.hl === 0, '吃掉第 ' + i + ' 人還沒有升級：' + JSON.stringify([A.dk, A.maxHp, A.hl]));
    }
    assert(A.dk === T1.at && A.hl === 1 && A.maxHp === 150 + T1.hpAdd, '吃掉第 ' + T1.at + ' 人：' + JSON.stringify([A.dk, A.maxHp, A.hl]));
    const es = ev(A, 'eat', (x) => x[1] === A.id), up = es[T1.at - 1];
    assert(es.length === T1.at && es.slice(0, -1).every((x) => x[6] === 0 && x[3] === 150 * DV.heal), '升級前每次回復 ' + 150 * DV.heal + '：' + JSON.stringify(es.map((x) => x[3])));
    assert(up[6] === 1 && up[7] === T1.at && up[3] === Math.round((150 + T1.hpAdd) * T1.heal), '升級的那一次：先套上第 1 級，回復照新的上限與比例算：' + JSON.stringify(up));
    assert(A.snap.me.mh === 150 + T1.hpAdd && A.snap.me.dk === T1.at && lvOf(C) === 1, '送給瀏覽器的上限、吃了幾人、等級：' + JSON.stringify([A.snap.me.mh, A.snap.me.dk, rowOf(C, A.id)]));
    // 再吃一個：上限不會再加
    revive(); room.debug(B, { cmd: 'tp', x: LX + 40, y: LY }); room.debug(B, { cmd: 'noinvuln' }); run(room, 1); slay(B); run(room, sec(DV.time) + 2);
    assert(A.maxHp === 150 + T1.hpAdd && A.hp === A.maxHp && A.hl === 1, '上限只加一次，而且可以回到新的上限：' + JSON.stringify([A.maxHp, A.hp, A.hl]));
    return '吃掉第 ' + T1.at + ' 人：上限 ' + A.maxHp + '，這一次回復 ' + up[3];
  });
  await test('死亡後等級和吃掉的人數歸零', () => {
    revive();
    hit(A, C, 9999, { dir: 0 });
    assert(!A.alive, '甲應該死了');
    revive(); run(room, 2);
    assert(A.alive && A.maxHp === 150 && A.hp === 150 && A.dk === 0 && A.hl === 0 && lvOf(C) === 0, '重生後：' + JSON.stringify([A.maxHp, A.hp, A.dk, A.hl, rowOf(C, A.id)]));
    return '重生：上限 ' + A.maxHp + '、吃掉 ' + A.dk + ' 人';
  });

  // ================================================================== 毀滅之戟
  group('主動「毀滅之戟」（Q）');
  await test('按 Q 蓄力 ' + K.charge + ' 秒後自動擲出；蓄力中走得慢、不能攻擊、不能舉盾，別人看得到蓄力的動作', () => {
    setChar(B, 't_tank'); duel(250); room.debug(A, { cmd: 'cd0' });
    A.in.d = 200; tapV();
    assert(A.hw && !A.thrown && ev(A, 'cs', (e) => e[1] === A.id && e[2] === 5).length === 1, '開始蓄力');
    assert(rowOf(B, A.id)[7] === ACT.CHAR_WIND, '別人看到的動作代號：' + JSON.stringify(rowOf(B, A.id)));
    const x0 = A.x; A.in.bits = IN.RIGHT | IN.FIRE; run(room, sec(0.5));
    near((A.x - x0) / 0.5, WE.stats.speed * K.chargeMoveMult, 4, '蓄力時的速度');
    assert(A.hw && !A.swing && !ev(A, 'sw').length, '蓄力中不能攻擊');
    A.in.bits = IN.ALT; run(room, 2);
    assert(ev(A, 'cs', (e) => e[2] === 4).length === 1 && !A.hw, '蓄力中按右鍵 = 取消（所以蓄力中也不能舉盾）');
    A.in.bits = 0; run(room, sec(K.cancelCooldown) + 2); clearAll(room);
    // 這次不按右鍵，等它自己擲出去
    A.in.d = 200; tapV();
    let n = 2; while (A.hw && n < 60) { run(room, 1); n++; }
    near(n / TICK, K.charge, 0.11, '從按下到擲出');
    assert(A.thrown && ev(A, 'cs', (e) => e[2] === 1).length === 1 && ev(A, 'hl', (e) => e[2] === 1).length === 1, '擲出事件');
    near(A.ccd[0] - room.time, K.cooldown, 0.1, '冷卻');
    return '蓄力 ' + (n / TICK).toFixed(2) + ' 秒後擲出，冷卻 ' + (A.ccd[0] - room.time).toFixed(1) + ' 秒';
  });
  await test('蓄力中按右鍵取消、被打暈會中斷：都只進 ' + K.cancelCooldown + ' 秒的短冷卻，長戟還在手上', () => {
    duel(250); room.debug(A, { cmd: 'cd0' });
    tapV(); run(room, 5); A.in.bits = IN.ALT; run(room, 2); A.in.bits = 0;
    const c1 = ev(A, 'cs', (e) => e[2] === 4)[0];
    assert(c1 && c1[3] === 1 && !A.hw && !A.thrown, '右鍵取消：' + JSON.stringify(c1));
    near(A.ccd[0] - room.time, K.cancelCooldown, 0.15, '取消後的冷卻');
    room.debug(A, { cmd: 'cd0' }); clearAll(room);
    tapV(); run(room, 5); hit(A, B, 5, { dir: Math.PI, stun: 0.6 }); run(room, 2);
    const c2 = ev(A, 'cs', (e) => e[2] === 4)[0];
    assert(c2 && c2[3] === 0 && !A.hw && !A.thrown, '被打暈中斷：' + JSON.stringify(c2));
    run(room, sec(1));
    return '取消後冷卻 ' + K.cancelCooldown + ' 秒';
  });
  await test('直線飛行並穿透路上所有敵人，每人 ' + K.damage + ' 傷害；落點是準心的位置', () => {
    setChar(B, 't_tank'); setChar(C, 't_tank'); duel(60, { cx: LX + 100, cy: LY + 3 }); room.debug(A, { cmd: 'cd0' });     // 丙被貫穿的擊退推向落點，要離衝擊範圍（V0.8.1 加大）遠一點
    const b0 = B.hp, c0 = C.hp;
    hurl(200);
    const th = ev(A, 'hl', (e) => e[2] === 1)[0];
    near(th[5], LX + 200, 1, '落點 x'); near(th[6], LY, 1, '落點 y'); near(th[7], 200 / K.speed, 0.02, '飛行秒數');
    untilEv('hl', (e) => e[2] === 2, 40);
    assert(b0 - B.hp === K.damage && c0 - C.hp === K.damage, '兩個人各吃一次：' + JSON.stringify([b0 - B.hp, c0 - C.hp]));
    const land = ev(A, 'hl', (e) => e[2] === 2)[0];
    near(land[3], LX + 200, 2, '落地 x'); assert(land[5] === 0, '衝擊範圍裡沒有人');
    return '乙 −' + (b0 - B.hp) + '、丙 −' + (c0 - C.hp) + '，落在 ' + (land[3] - LX) + ' px 外';
  });
  await test('落地爆開一圈衝擊：範圍內 ' + K.blastDamage + ' 傷害並暈眩 ' + K.blastStun + ' 秒；原地留下寒氣，裡面的敵人移速 −' + K.frostSlow * 100 + '%，自己不受影響', () => {
    setChar(C, 'default'); duel(60, { cx: LX + 222, cy: LY + 12 }); room.debug(A, { cmd: 'cd0' });
    const b0 = B.hp, c0 = C.hp;
    hurl(200); untilEv('hl', (e) => e[2] === 2, 40);
    assert(b0 - B.hp === K.damage, '乙在路上被穿過去：' + (b0 - B.hp));
    assert(c0 - C.hp === K.blastDamage, '丙不在路上，只吃衝擊：' + (c0 - C.hp));
    near(C.stunUntil - room.time, K.blastStun, 0.05, '丙的暈眩');
    assert(ev(A, 'hl', (e) => e[2] === 2)[0][5] === 1, '衝擊打中 1 人');
    run(room, 2);
    assert(room.frosts.length === 1 && A.fz && A.fz.length === 1 && A.fz[0][4] === 1, '寒氣（長戟還插著）：' + JSON.stringify(A.fz));
    assert(C.chill === 1 - K.frostSlow && (rowOf(A, C.id)[6] & FL.CHILL) && C.snap.me.cm === 1 - K.frostSlow, '丙在寒氣裡：' + JSON.stringify([C.chill, C.snap.me.cm]));
    run(room, sec(K.blastStun));
    room.debug(C, { cmd: 'tp', x: LX + 200 - K.frostRadius + 10, y: LY }); run(room, 2);       // 丙被衝擊推開了：放回寒氣的左半邊，往右走 1 秒都還在寒氣裡
    const dc = walk1s(C);
    near(dc, CFG.BASE_SPEED * (1 - K.frostSlow), 3, '丙在寒氣裡走 1 秒');
    // 自己走進自己的寒氣：不受影響
    room.debug(A, { cmd: 'tp', x: LX + 200, y: LY }); run(room, 2);
    assert(A.chill === 1 && !(rowOf(B, A.id)[6] & FL.CHILL), '自己不受影響');
    return '丙 −' + (c0 - C.hp) + '、暈 ' + K.blastStun + ' 秒、寒氣裡 1 秒只走 ' + dc.toFixed(0) + ' px';
  });
  await test('長戟不在手上時不能攻擊，但盾照樣可以舉；別人看得到他手上沒有長戟', () => {
    setChar(B, 't_tank'); duel(40, { cx: far.x, cy: far.y }); room.debug(A, { cmd: 'cd0' });
    hurl(200); untilEv('hl', (e) => e[2] === 2, 40); clearAll(room);
    assert(A.thrown && (rowOf(B, A.id)[8] & 2), '擲出去的狀態：' + JSON.stringify(rowOf(B, A.id)));
    const b0 = B.hp;
    A.in.bits = IN.FIRE; run(room, sec(0.6)); A.in.bits = 0;
    assert(b0 === B.hp && !ev(A, 'sw').length, '沒有長戟：左鍵沒有作用');
    A.in.bits = IN.ALT; run(room, 3);
    const hp0 = A.hp; hit(A, B, 40, { dir: Math.PI });
    assert(A.blocking && A.hp === hp0, '盾照樣擋得住');
    A.in.bits = V; run(room, 3); A.in.bits = 0;
    assert(!A.hw, '長戟還沒回來：不能再擲');
    return '左鍵沒反應、舉盾擋下 40';
  });
  await test('落地 ' + K.stay + ' 秒後自動飛回手上，飛回途中再次傷害路上的敵人（每人 ' + K.returnDamage + '，一次）；寒氣一共留 ' + K.frostTime + ' 秒', () => {
    setChar(B, 't_tank'); duel(250, { cx: far.x, cy: far.y }); room.debug(A, { cmd: 'cd0' });
    hurl(200); untilEv('hl', (e) => e[2] === 2, 40);
    const tLand = room.time;
    room.debug(B, { cmd: 'tp', x: LX + 90, y: LY }); run(room, 2);          // 乙站到長戟和溫迪戈中間（寒氣外面）
    const b0 = B.hp;
    untilEv('hl', (e) => e[2] === 3, sec(K.stay) + 10);
    near(room.time - tLand, K.stay, 0.1, '插在地上的時間');
    assert(A.thrown && A.fz[0][4] === 0, '飛回去了：寒氣還在，長戟不在那裡');
    untilEv('hl', (e) => e[2] === 4, sec(1.5));
    assert(!A.thrown && !room.spears.length && !(rowOf(B, A.id)[8] & 2), '回到手上');
    const rd = b0 - B.hp;
    assert(rd === K.returnDamage, '回程的傷害：' + rd);
    const tBack = room.time - tLand;
    assert(room.frosts.length === 1, '長戟飛走後寒氣還在');
    run(room, sec(K.frostTime - tBack) + 3);
    assert(room.frosts.length === 0 && A.fz && A.fz.length === 0, '寒氣 ' + K.frostTime + ' 秒後消失');
    // 回到手上就可以攻擊了
    room.debug(B, { cmd: 'tp', x: LX + 40, y: LY }); run(room, 1);
    const b1 = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(HB.windup + HB.active) + 3);
    assert(b1 - B.hp === HB.damage, '拿回長戟後可以攻擊：' + (b1 - B.hp));
    return '落地 ' + K.stay + ' 秒後飛回，' + tBack.toFixed(2) + ' 秒回到手上，回程乙 −' + rd;
  });
  await test('牆擋得住：朝牆擲出去會插在牆前面', () => {
    duel(250, { cx: far.x, cy: far.y }); room.debug(A, { cmd: 'cd0' });
    let ang = null, hd = 0;
    for (let i = 0; i < 32 && ang === null; i++) {
      const a = i * Math.PI / 16, h = room.map.raycast(A.x, A.y, A.x + Math.cos(a) * K.range, A.y + Math.sin(a) * K.range);
      if (h) { const d = Math.hypot(h.x - A.x, h.y - A.y); if (d > K.minRange && d < K.range - 20) { ang = a; hd = d; } }
    }
    assert(ang !== null, '找不到附近的牆');
    A.in.aim = ang; run(room, 2);
    hurl(K.range); untilEv('hl', (e) => e[2] === 2, 40);
    const land = ev(A, 'hl', (e) => e[2] === 2)[0], d = Math.hypot(land[3] - LX, land[4] - LY);
    assert(d < hd && d > hd - 8, '應該停在牆前面：飛了 ' + d.toFixed(1) + '，牆在 ' + hd.toFixed(1));
    return '牆在 ' + hd.toFixed(0) + ' px，長戟插在 ' + d.toFixed(0) + ' px';
  });
  await test('用毀滅之戟殺人：擊殺訊息的武器是角色技能，而且照樣會進食', () => {
    setChar(B, 'default'); duel(80, { cx: far.x, cy: far.y }); room.debug(A, { cmd: 'cd0' });
    room.debug(A, { cmd: 'hp', hp: 30 });
    hurl(200); untilEv('die', (e) => e[1] === B.id, 40);
    const die = ev(A, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[2] === A.id && die[3] === CHAR_W, '擊殺事件：' + JSON.stringify(die));
    assert(ev(A, 'eat', (e) => e[1] === A.id).length === 1, '遠距離擊殺也會進食');
    run(room, sec(DV.time) + 2);
    assert(A.hp === 105, '回復：' + A.hp);
    return '擊殺武器代號 ' + die[3] + '，生命 30 → ' + A.hp;
  });
  await test('長戟在外面時溫迪戈被打死：長戟消失，重生後長戟在手上', () => {
    duel(250, { cx: far.x, cy: far.y }); room.debug(A, { cmd: 'cd0' });
    hurl(200); untilEv('hl', (e) => e[2] === 2, 40);
    hit(A, B, 9999, { dir: Math.PI }); run(room, 2);
    assert(!A.alive && !room.spears.length && ev(A, 'hl', (e) => e[2] === 5).length === 1, '長戟消失');
    assert(room.frosts.length === 1 && A.fz[0][4] === 0, '寒氣留到時間到');
    revive(); run(room, 2);
    assert(A.alive && !A.thrown && !A.hw, '重生後長戟在手上');
    run(room, sec(K.frostTime));
    return '長戟消失、寒氣照常留著';
  });
  await test('把技能關掉的房間（mode.skills = false）：Q 沒有作用，被動和舉盾照常', () => {
    const r = mkRoom(); r.mode = Object.assign({}, r.mode, { skills: false });
    const p = join(r, '重'), q = join(r, '對');
    r.debug(p, { cmd: 'char', id: 'wendigo' }); r.debug(p, { cmd: 'reset' }); r.debug(q, { cmd: 'reset' });
    r.debug(p, { cmd: 'tp', x: LX, y: LY }); r.debug(q, { cmd: 'tp', x: LX + 40, y: LY }); run(r, 2);
    p.in.bits = V; run(r, 3); p.in.bits = 0; run(r, sec(K.charge) + 3);
    assert(!p.hw && !p.thrown && p.snap.me.cds.every((c) => c === -1), JSON.stringify([!!p.hw, p.thrown, p.snap.me.cds]));
    p.in.bits = IN.ALT; run(r, 3);
    const hp0 = p.hp; r.damage(p, q, 40, { kind: 'melee', w: WI.katana, dir: Math.PI, kb: 200, stun: 0, x: p.x, y: p.y, nocrit: true });
    assert(p.hp === hp0 && p.kvx === 0, '舉盾和不屈照常');
    return '沒有擲出，舉盾照常擋下';
  });

  finish();
})();
