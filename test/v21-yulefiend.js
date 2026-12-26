'use strict';
/*
 * PIXEL ARENA - 正式角色「聖誕魔人」（V0.21）的測試
 *
 * 和 test/v17-skinwalker.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 「有沒有洩漏」是看伺服器真的送給每一位玩家的封包。
 *
 *   執行： npm run test:yulefiend
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const { WEAPONS, ACT } = W;
const WI = W.weaponConfig.index, FL = CFG.FL;
const TICK = CFG.TICK_RATE;
const YF = CH.get('yulefiend'), BIRCH = WEAPONS[WI.birch], T = YF.terror, GF = YF.gifts;
const [CHIM, MAW, NIGHT] = YF.skills, FLUE = YF.aux;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3;

CH.define({ id: 't_tank21', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (p.log) p.log(m); if (m.e) for (const e of m.e) p.evs.push(e); }, disconnect() {} };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === id) : null);
const sxOf = (p, id) => { const r = p.snap && p.snap.sx ? p.snap.sx.find((x) => x[0] === id) : null; return CH.lureOf(r ? r[1] : 0); };
const as = (room, p, id) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); };

(async () => {
  console.log('PIXEL ARENA 正式角色「聖誕魔人」測試');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '魔人'), B = join(room, '乙'), D = join(room, '丙');
  const open = H.finder(room.map).area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  as(room, A, 'yulefiend'); as(room, B, 't_tank21'); as(room, D, 't_tank21');
  const yule = (p, d) => room.debug(p, Object.assign({ cmd: 'yule' }, d));
  const Y = (p) => room.debug(p, { cmd: 'state' }).yule;
  const clearEv = () => { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; };
  // A 在左邊朝右；B、D 離 A 幾 px
  function setup(b, d) {
    place(room, A, OX, OY, 0); place(room, B, OX + (b === undefined ? 200 : b), OY, Math.PI); place(room, D, OX + (d === undefined ? 280 : d), OY, Math.PI);
    B.armor = 0; D.armor = 0; A.armor = 0;
    room.boxes = []; room.stacks = []; room.nights = [];
    run(room, 1); clearEv();
  }

  group('設定檔');
  await test('正式角色、數值照需求：生命 140、移速 -5%、三個主動技能、V 鑽煙囪、兩個被動', async () => {
    assert(CH.list.filter((c) => !/^t_/.test(c.id)).length === 43 && YF.idx === 37 && !YF.test && !YF.npc, `編號 ${YF.idx}、清單 ${CH.list.length}`);
    assert(YF.stats.hp === 140 && YF.stats.speed === 76, '生命或移速不對');
    assert(BIRCH.damage === 22 && BIRCH.cooldown === 0.6 && BIRCH.range === 46 && BIRCH.bleed.damage === 9 && BIRCH.bleed.time === 3, '樺樹枝的數字不對');
    assert(T.radius === 90 && T.slow === 0.1 && T.taken === 5 && T.dealt === 5 && T.linger === 1, '恐怖至極的數字不對');
    assert(GF.max === 4 && GF.open === 0.6 && CH.gifts.filter((g) => g.bad).length === 4 && CH.gifts.length === 8, '禮物的數字不對');
    assert(CHIM.cooldown === 6 && CHIM.max === 3 && CHIM.hp === 60 && FLUE.cooldown === 24 && FLUE.travel === 0.4, '煙囪的數字不對');
    assert(MAW.cooldown === 10 && MAW.max === 2 && MAW.arm === 1 && MAW.radius === 28 && MAW.duration === 2 && MAW.damage === 60 && MAW.hp === 40, '驚喜禮物的數字不對');
    assert(NIGHT.cooldown === 60 && NIGHT.duration === 8 && NIGHT.sight === 110 && NIGHT.speed === 0.2 && NIGHT.clawEvery === 2 && NIGHT.clawRadius === 60 && NIGHT.clawDamage === 25, '驚魂夜的數字不對');
  });

  group('樺樹枝與恐怖至極');
  await test('一下 22（驚惶 +5）、0.6 秒一下、46 px，流血 3 秒共 9', async () => {
    setup(46); B.pan = null;
    const hp = B.hp; run(room, 3);
    A.in.bits = IN.FIRE; run(room, sec(0.25)); A.in.bits = 0;
    const hit = ev(A, 'hit')[0]; assert(hit, '沒有打中 46 px 外的人');
    near(hp - B.hp, 27, 0.5, '第一下');
    assert(rowOf(A, B.id)[6] & FL.BLEED, '沒有流血的旗標');
    room.debug(A, { cmd: 'tp', x: OX, y: OY + 10 }); const h1 = B.hp;
    run(room, sec(3.3)); near(h1 - B.hp, 9, 0.5, '流血一共');
    setup(40); A.in.bits = IN.FIRE; const at = [];
    run(room, sec(2.2), () => { room.debug(B, { cmd: 'tp', x: OX + 40, y: OY }); for (const e of ev(A, 'hit').filter((x) => x.length)) if (!at.includes(e)) { at.push(e); e.t = room.time; } });
    A.in.bits = 0;
    const big = at.filter((e) => e.t !== undefined && e.some((v) => v === 27 || v === 28 || v === 26));
    assert(big.length >= 3, '兩秒打不到三下'); near(big[1].t - big[0].t, 0.6, 0.05, '間隔');
  });
  await test('90 px 內驚惶、90 px 外沒有；移速 -10%；離開 1 秒後消失', async () => {
    setup(88, 104); run(room, 3);
    assert(Y(B).pan > 0 && Y(D).pan === 0, '範圍不對');
    assert(sxOf(A, B.id).panic && !sxOf(A, D.id).panic, '畫面看不到驚惶的狀態');
    near(B.snap.me.cm, 0.9, 0.001, '移速倍率');
    room.debug(B, { cmd: 'tp', x: OX + 250, y: OY }); run(room, sec(0.9)); assert(Y(B).pan > 0, '不到 1 秒就消失了');
    run(room, sec(0.2)); assert(Y(B).pan === 0 && B.snap.me.cm === undefined, '1 秒後沒有消失');
  });
  await test('驚惶的人每次多受 5、少打 5（最低 1），持續傷害不變', async () => {
    setup(60); run(room, 2);
    const hit = (v, a, n, o) => { const h = v.hp; room.damage(v, a, n, Object.assign({ kind: 'skill', w: 36, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true }, o)); return h - v.hp; };
    near(hit(B, A, 20), 25, 0.01, '驚惶的人受到'); near(hit(A, B, 20), 15, 0.01, '驚惶的人打人'); near(hit(A, B, 3), 1, 0.01, '最低');
    near(hit(B, D, 20), 25, 0.01, '別人打驚惶的人'); near(hit(D, B, 20), 15, 0.01, '驚惶的人打別人');
    near(hit(B, A, 4, { nocombo: true }), 4, 0.01, '持續傷害');
  });
  await test('鈴鐺聲：380 px 內聽得到、更遠聽不到，走動比站著密', async () => {
    setup(200); D.x = OX; D.y = OY > 500 ? OY - 420 : OY + 420; run(room, sec(4));
    const s = ev(B, 'ybl').length; assert(s >= 2 && s <= 4, `站著 4 秒聽到 ${s} 聲`); assert(ev(D, 'ybl').length === 0, '420 px 外也聽到了');
    clearEv(); A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = IN.LEFT; run(room, sec(1)); A.in.bits = 0;
    assert(ev(B, 'ybl').length > 2, '走動沒有比較密');
  });

  group('禮物');
  function kill(v, killer) { v.hp = 1; v.invulnUntil = 0; room.damage(v, killer, 50, { kind: 'melee', w: WI.birch, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }); }
  await test('擊殺得到一個；對方擊殺數比自己多 = 壞、否則 = 好；最多 4 個；死亡清空', async () => {
    setup(120); A.kills = 2; B.kills = 3; kill(B, A); assert(Y(A).gifts.length === 1 && Y(A).gifts[0].bad === true, '擊殺數比較多的人沒有給壞的');
    place(room, B, OX + 120, OY); A.kills = 3; B.kills = 3; kill(B, A); assert(Y(A).gifts[1].bad === false, '一樣多應該是好的');
    for (let i = 0; i < 4; i++) { place(room, B, OX + 120, OY); kill(B, A); }
    run(room, 1); assert(Y(A).gifts.length === 4 && A.snap.me.yu[0] === 4, '沒有停在 4 個');
    kill(A, D); assert(Y(A).gifts.length === 0, '死亡沒有清空');
  });
  await test('持有者和別人的封包都看不出好壞、看不出哪一個是陷阱；兩種盒子的事件一模一樣', async () => {
    setup(200);
    const all = []; for (const p of [A, B, D]) p.log = (m) => all.push([p, JSON.stringify(m)]);
    yule(A, { gifts: ['coal'] }); run(room, 2); const s1 = JSON.stringify(A.snap.me.yu);
    yule(A, { gifts: ['cocoa'] }); run(room, 2); assert(JSON.stringify(A.snap.me.yu) === s1, '自己的封包看得出好壞');
    tap(room, A, IN.ULT); room.debug(A, { cmd: 'tp', x: OX, y: OY + 30 }); run(room, 5); tap(room, A, E); run(room, 3);
    for (const p of [A, B, D]) p.log = null;
    const bx = ev(B, 'ybx'); assert(bx.length === 2 && bx[0].length === bx[1].length, `別人收到的事件不一樣 ${JSON.stringify(bx)}`);
    assert(B.snap.yb.length === 2 && B.snap.yb.every((r) => r.length === 3), '盒子的清單多了東西');
    assert(!all.some(([p, t]) => p !== A && /"yt"/.test(t)), '敵人收到了陷阱的編號');
    assert(ev(B, 'cs', (e) => e[1] === A.id).length === 0, '放陷阱送了 cs 事件');
    assert(A.snap.me.yt.length === 1, '自己不知道哪個是陷阱');
  });
  await test('X 拆禮物 0.6 秒、可以慢慢走、被暈眩就中斷而禮物還在；沒有禮物只提示', async () => {
    setup(200); tap(room, A, IN.SWAP); assert(ev(A, 'ygs', (e) => e[2] === 3).length === 1, '沒有提示');
    yule(A, { gifts: ['cocoa'] }); A.hp = 50; clearEv(); tap(room, A, IN.SWAP);
    assert(rowOf(B, A.id)[7] === ACT.UNWRAP, '別人看不到拆禮物的動作');
    room.debug(A, { cmd: 'stun', t: 0.2 }); run(room, 2);
    if (Y(A).unw > 0) { A.stunUntil = room.time + 0.2; run(room, 2); }
    assert(Y(A).unw === 0 && Y(A).gifts.length === 1, '被暈眩沒有中斷，或禮物不見了');
    run(room, sec(0.4)); const t0 = room.time; tap(room, A, IN.SWAP); let t1 = 0; run(room, sec(1), () => { if (!t1 && ev(A, 'ygf').length) { t1 = room.time; return true; } return false; });
    near(t1 - t0, 0.6, 0.08, '拆了幾秒'); near(A.hp, 90, 0.5, '熱可可');
  });
  // 走到盒子上：B 打開 A 放的禮物
  function give(code, o) { setup(200, 280); yule(A, { box: Object.assign({ x: OX + 200, y: OY, code, left: true }, o) }); clearEv(); run(room, 2); assert(ev(B, 'ygf').length === 1, code + ' 沒有打開'); }
  await test('八種禮物的效果', async () => {
    give('cocoa'); setup(200); B.hp = 500; yule(A, { box: { x: OX + 200, y: OY, code: 'cocoa' } }); run(room, 1); near(B.hp, 540, 0.5, '熱可可');
    give('sled'); near(B.snap.me.cm, 1.4, 0.001, '新雪橇'); run(room, sec(6.1)); assert(B.snap.me.cm === undefined, '6 秒後還在加速');
    give('sweater'); near(B.armor, 40, 0.5, '毛衣');
    give('sword'); let h = D.hp; room.damage(D, B, 20, { kind: 'melee', w: 1, dir: 0, kb: 0, stun: 0, x: D.x, y: D.y, nocrit: true }); near(h - D.hp, 40, 0.5, '玩具劍第一下'); h = D.hp; room.damage(D, B, 20, { kind: 'melee', w: 1, dir: 0, kb: 0, stun: 0, x: D.x, y: D.y, nocrit: true }); near(h - D.hp, 20, 0.5, '第二下');
    give('coal'); near(900 - B.hp, 25, 0.5, '煤炭'); assert(sxOf(A, B.id).ember, '沒有燃燒'); run(room, sec(3.2)); near(900 - B.hp, 37, 1, '加上燃燒');
    give('lights'); near(B.snap.me.cm, 0, 0.0001, '彩燈'); const x = B.x; B.in.bits = IN.RIGHT; run(room, sec(0.8)); near(B.x, x, 0.5, '定身中移動了'); run(room, sec(0.6)); assert(B.x > x + 5, '一秒後還走不動'); B.in.bits = 0;
    give('empty'); near(B.snap.me.cm, 0.8, 0.001, '空盒子'); run(room, sec(4.1)); assert(B.snap.me.cm === undefined, '4 秒後還在減速');
    setup(200, 245); yule(A, { box: { x: OX + 200, y: OY, code: 'prank' } }); run(room, 2); near(900 - B.hp, 40, 0.5, '整人玩具（打開的人）'); near(900 - D.hp, 40, 0.5, '整人玩具（旁邊的人）');
  });
  await test('放在地上的人要先走開一次才會自己踩到；炸死人算放禮物的人的', async () => {
    setup(200); yule(A, { gifts: ['cocoa'] }); tap(room, A, IN.ULT); run(room, sec(1)); assert(room.boxes.length === 1, '剛放下就被自己打開');
    room.debug(A, { cmd: 'tp', x: OX, y: OY + 40 }); run(room, 2); room.debug(A, { cmd: 'tp', x: OX + 10, y: OY }); run(room, 2); assert(room.boxes.length === 0, '走開再回來沒有打開');
    setup(200); B.hp = 10; const k = A.kills; yule(A, { box: { x: OX + 200, y: OY, code: 'prank' } }); run(room, 2); assert(!B.alive && A.kills === k + 1, '擊殺沒有算給放禮物的人');
  });

  group('煙囪與鑽煙囪');
  await test('最多三座、第四座換掉最舊的；60 傷害拆得掉、自己打不到；子彈、近戰、爆炸都算', async () => {
    setup(200); const ids = [];
    for (let i = 0; i < 4; i++) { room.debug(A, { cmd: 'cd0' }); room.debug(A, { cmd: 'tp', x: OX + i * 30, y: OY }); tap(room, A, Q); run(room, 6); ids.push(room.stacks[room.stacks.length - 1].id); }
    assert(room.stacks.length === 3 && !room.stacks.some((s) => s.id === ids[0]), '第四座沒有換掉最舊的');
    assert(B.snap.yc.length === 3, '敵人看不到煙囪');
    setup(200); yule(A, { stack: { x: OX + 40, y: OY } }); A.in.bits = IN.FIRE; run(room, sec(0.4)); A.in.bits = 0; assert(room.stacks[0].hp === 60, '自己打得到自己的煙囪');
    room.aoeShades(B, OX + 40, OY, 30, 25, false); near(room.stacks[0].hp, 35, 0.01, '爆炸');
    as(room, D, CH.baseId); room.debug(D, { cmd: 'kit', w: ['pistol'] }); room.debug(D, { cmd: 'tp', x: OX + 90, y: OY, aim: Math.PI }); room.debug(A, { cmd: 'tp', x: OX, y: OY + 40 });
    D.in.aim = Math.PI; for (let i = 0; i < 6 && room.stacks.length; i++) { D.in.bits = IN.FIRE; run(room, 2); D.in.bits = 0; run(room, 8); }
    assert(!room.stacks.length && ev(B, 'ycx', (e) => e[4] === 1).length === 1, '手槍拆不掉煙囪'); as(room, D, 't_tank21');
  });
  await test('鑽煙囪：0.4 秒後從那座鑽出來、旁邊的人立刻驚惶；冷卻 24 秒；選不存在的不行', async () => {
    setup(280, 240); const s = yule(A, { stack: { x: OX + 230, y: OY } });
    assert(room.onPick(A, 'x') === false && room.onPick(A, 0) === false, '亂送的訊息沒有擋');
    room.onPick(A, 9999); run(room, 2); assert(ev(A, 'yfn', (e) => e[2] === 2).length === 1 && !A.air, '不存在的煙囪');
    clearEv(); const t0 = room.time; room.onPick(A, s.id); run(room, 2); assert(rowOf(B, A.id)[7] === ACT.FLUE, '沒有化成煙');
    const h = A.hp; room.damage(A, B, 50, { kind: 'explosion', w: 2, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y });
    run(room, sec(1), () => !A.air); near(room.time - t0, 0.4, 0.07, '幾秒鑽出來'); near(A.x, OX + 230, 6, '落點');
    assert(Y(D).pan > 0, '旁邊的人沒有驚惶'); near(A.ccd[FLUE.cdUid] - t0, 24, 0.1, '冷卻');
    assert(ev(B, 'yfl', (e) => e[2] === 1).every((e) => e.length === 5), '出發的事件洩漏了目的地');
    run(room, sec(0.4)); clearEv(); room.onPick(A, s.id); run(room, 3); assert(ev(A, 'yfn', (e) => e[2] === 1).length === 1 && !A.air, '冷卻中還是鑽了');
    return h === A.hp ? '化成煙的時候打不到' : '';
  });

  group('驚喜禮物');
  await test('1 秒後生效；踏進 28 px 被吞、2 秒共 60、期間不能動也打不到，吐出來', async () => {
    setup(200); room.debug(A, { cmd: 'tp', x: OX + 150, y: OY - 40 }); tap(room, A, E); const b = room.boxes[0]; assert(b && b.trap, '沒有放下');
    room.debug(B, { cmd: 'tp', x: b.x + 20, y: b.y }); run(room, sec(0.6)); assert(!b.victim, '還沒 1 秒就生效了');
    run(room, sec(0.5)); assert(b.victim === B.id && rowOf(D, B.id)[7] === ACT.GULP, '沒有吞進去');
    const h = B.hp; B.in.bits = IN.RIGHT | IN.FIRE; const x = B.x, t0 = b.t0;
    run(room, sec(1)); near(B.x, x, 0.5, '在盒子裡移動了');
    run(room, sec(2), () => !B.air); B.in.bits = 0; near(room.time - t0, 2, 0.12, '吞了幾秒'); near(h - B.hp, 60, 0.5, '一共');
    assert(ev(B, 'ymw', (e) => e[1] === 3).length === 1 && !room.boxes.length, '沒有吐出來');
  });
  await test('隊友打盒子 40 傷害提早救人；最多兩個；死在裡面不會卡住', async () => {
    setup(200); yule(A, { box: { trap: true, x: OX + 200, y: OY } }); run(room, 2); assert(B.air, '沒有吞'); const b = room.boxes[0];
    room.aoeShades(D, b.x, b.y, 20, 30, false); assert(B.air, '30 傷害就放出來了'); room.aoeShades(A, b.x, b.y, 20, 30, false); assert(B.air, '自己打得到自己的盒子');
    room.aoeShades(D, b.x, b.y, 20, 10, false); run(room, 1); assert(!B.air && ev(B, 'ymw', (e) => e[1] === 4).length === 1, '40 傷害沒有放出來');
    setup(280); for (let i = 0; i < 3; i++) { room.debug(A, { cmd: 'cd0' }); room.debug(A, { cmd: 'tp', x: OX, y: OY - 40 + i * 40 }); tap(room, A, E); run(room, 6); } assert(room.boxes.length === 2, '超過兩個');
    setup(200); yule(A, { box: { trap: true, x: OX + 200, y: OY } }); run(room, 2); B.hp = 5; const k = A.kills; run(room, sec(0.7)); assert(!B.alive && A.kills === k + 1 && !room.boxes.length, '死在盒子裡');
    B.respawnAt = 0; run(room, 3); assert(B.alive && !B.air, '重生之後還在盒子裡');
  });

  group('聖誕驚魂夜');
  await test('敵人只收得到 110 px 內的人、全部驚惶；自己看得遠、移速 +20%；8 秒後有笑聲', async () => {
    setup(200, 280); run(room, 1); assert(rowOf(B, A.id) && rowOf(D, A.id), '放之前就看不到');
    tap(room, A, C); run(room, 2);
    assert(!rowOf(B, A.id) && !rowOf(D, A.id) && rowOf(B, D.id) && rowOf(A, D.id), '視野沒有照規則'); assert(Y(B).pan > 0 && Y(D).pan > 0, '遠的人沒有驚惶');
    near(A.snap.me.cm, 1.2, 0.001, '自己的移速'); assert(B.snap.me.yd && B.snap.me.yd[1] === 110, '沒有告訴前端視野');
    yule(A, { stack: { x: OX, y: OY }, box: { x: OX, y: OY - 20, code: 'cocoa' } }); run(room, 1); yule(A, { box: { x: OX, y: OY - 30, code: 'cocoa' } }); clearEv(); run(room, 1); assert(!B.snap.yc && !B.snap.yb, '遠處的煙囪和盒子還是送了');
    run(room, sec(8)); assert(ev(B, 'ynt', (e) => e[1] === 2).length === 1 && rowOf(B, A.id), '8 秒後沒有結束');
  });
  await test('煙囪每 2 秒抓一次 60 px 內的人：25（驚惶 +5）、拖近；期間鑽煙囪沒有冷卻；自己倒下就提早結束', async () => {
    setup(200, 280); yule(A, { stack: { x: OX + 150, y: OY } }); tap(room, A, C); const h = B.hp;
    run(room, sec(1)); near(h - B.hp, 30, 0.5, '第一次'); assert(B.x < OX + 190 && ev(B, 'ycl').length === 1, '沒有拖近'); near(900 - D.hp, 0, 0.1, '範圍外的人');
    run(room, sec(6.9)); assert(ev(B, 'ycl').length === 4, `8 秒內抓了 ${ev(B, 'ycl').length} 次`);
    setup(200, 280); const s2 = yule(A, { stack: { x: OX + 60, y: OY } }); tap(room, A, C); run(room, sec(0.4));
    for (let i = 0; i < 2; i++) { room.onPick(A, s2.id); run(room, sec(0.8)); } assert(ev(A, 'yfl', (e) => e[2] === 2).length === 2, '沒有冷卻的時候鑽不了兩次'); assert(A.ccd[FLUE.cdUid] <= room.time, '記了冷卻');
    kill(A, B); run(room, 1); assert(!room.nights.length && ev(B, 'ynt', (e) => e[1] === 3).length === 1 && rowOf(B, D.id), '倒下之後還在'); return '';
  });
  await test('巫妖的視野變暗和驚魂夜取短的', async () => {
    setup(200, 280); tap(room, A, C); run(room, 1); B.dim = { until: room.time + 3, sight: 80, slow: 0.35, by: D.id, bysid: D.sid }; near(room.sightOf(B), 80, 0.1, '比較短的是窸窣'); B.dim = null; near(room.sightOf(B), 110, 0.1, '只有驚魂夜');
  });

  group('和別的角色、模式');
  await test('X、R、V 在別的角色上照舊；換成別的角色不會留下禮物', async () => {
    setup(200); yule(A, { n: 3 }); as(room, A, 'lich'); run(room, 1); assert(!A.gf.length && !A.snap.me.yu, '禮物還在'); place(room, A, OX, OY);
    tap(room, A, IN.SWAP); assert(A.gi === 1, '巫妖換不了技能組'); assert(!A.unw, '巫妖拆起禮物'); as(room, A, 'yulefiend');
  });
  await test('喪屍、Boss 模式：禮物好壞各一半；隊友不驚惶、不會踩到陷阱；Boss 吞不下去', async () => {
    const rb = mkRoom({ legacy: false, mode: 'boss', boss: 'boss_sovereign', map: 'base' }), a = join(rb, '甲'), b = join(rb, '乙'); as(rb, a, 'yulefiend'); run(rb, 5);
    let bad = 0; for (let i = 0; i < 400; i++) { a.gf = []; rb.giftKill(a, { kills: 99 }); if (a.gf[0].bad) bad++; } assert(bad > 150 && bad < 250, `400 個裡 ${bad} 個壞的`);
    rb.debug(b, { cmd: 'tp', x: a.x + 20, y: a.y }); run(rb, 3); assert(!b.pan, '隊友驚惶了');
    const boss = [...rb.players.values()].find((q) => q.bo); if (boss) { boss.alive = true; boss.invulnUntil = 0; rb.debug(a, { cmd: 'yule', box: { trap: true, x: b.x, y: b.y } }); run(rb, 2); assert(!b.air, '隊友被吞了'); const bx = rb.boxes[0]; if (bx) { boss.hp = 1000; const h = boss.hp; rb.swallow(bx, boss, rb.time); assert(!boss.air && boss.hp < h && !rb.boxes.length, 'Boss 被吞了'); } }
    const rz = mkRoom({ legacy: false, mode: 'zombie', map: 'base' }), z = join(rz, '甲'); as(rz, z, 'yulefiend'); run(rz, 5); let n = 0; for (let i = 0; i < 400; i++) { z.gf = []; rz.giftKill(z, { kills: 0 }); if (z.gf[0].bad) n++; } assert(n > 150 && n < 250, `喪屍模式 400 個裡 ${n} 個壞的`);
  });
  await test('偽裝中的皮行者被吞、被抓的事件用化名', async () => {
    const r = mkRoom({ map: 'base' }), a = join(r, '甲'), b = join(r, '乙'), c = join(r, '丙'); as(r, a, 'yulefiend'); as(r, b, 'skinwalker'); as(r, c, 'vampire');
    place(r, a, OX, OY); place(r, b, OX + 120, OY); place(r, c, OX + 60, OY + 30); r.debug(b, { cmd: 'skin', of: c.id, wear: 1 }); run(r, 2); a.evs.length = 0;
    r.debug(a, { cmd: 'yule', box: { x: b.x, y: b.y, code: 'sled' } }); run(r, 1); const e = ev(a, 'ygf')[0]; assert(e && b.wr && e[1] === b.wr.alias, `打開禮物洩漏了編號 ${JSON.stringify(e)}`);
  });
  await test('電腦對手會用：四個電腦聖誕魔人打三分鐘，樺樹枝、煙囪、陷阱、禮物、鑽煙囪、驚魂夜都出現過', async () => {
    const r = new Room('bots', { maxPlayers: 6, critMode: 'off', map: 'base', timeLimit: 0, killLimit: 0 }), seen = {}, bots = [];
    for (let i = 0; i < 4; i++) { const p = r.addPlayer({ id: 'b' + i, emit(n, m) { if (n === 's' && i === 0 && m.e) for (const e of m.e) seen[e[0]] = (seen[e[0]] || 0) + 1; }, disconnect() {} }, 'b' + i, { loadout: W.Loadout.normalize({ c: i === 3 ? 'vampire' : 'yulefiend', t: 'frag', e: {} }) }); p.bot = true; bots.push(new Bots.Bot(r, p, 'hard')); }
    const cnt = { chim: 0, trap: 0, gift: 0, night: 0, flue: 0, gulp: 0, open: 0 }, o = { ps: r.putStack, pb: r.putBox, sw: r.swallow, og: r.openGift, op: r.tryFlue };
    r.putStack = function () { cnt.chim++; return o.ps.apply(this, arguments); }; r.putBox = function (p, b) { cnt[b.trap ? 'trap' : 'gift']++; return o.pb.apply(this, arguments); }; r.swallow = function () { cnt.gulp++; return o.sw.apply(this, arguments); }; r.openGift = function () { cnt.open++; return o.og.apply(this, arguments); };
    for (let i = 0; i < sec(180); i++) { for (const b of bots) b.tick(); r.step(); r.broadcast(); for (const p of r.players.values()) if (p.air && p.air.flue) cnt.flue++; if (r.nights.length) cnt.night++; }
    const kills = [...r.players.values()].map((p) => p.kills);
    assert(cnt.chim && cnt.trap && cnt.night && cnt.open && cnt.flue && cnt.gulp && kills.some((k) => k > 0), JSON.stringify(cnt) + kills); return JSON.stringify(cnt) + ' 擊殺 ' + kills.join('/');
  });

  finish();
})();
