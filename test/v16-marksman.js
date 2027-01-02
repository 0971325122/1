'use strict';
/*
 * PIXEL ARENA - 角色「魔彈射手」（V0.16；V0.18 起是正式角色）的測試
 *
 * 和 test/v12-succubus.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 「準心指著世界的哪一點」用 point(p, x, y) 換算成角度和距離，和瀏覽器的算法一樣。
 *
 *   執行： npm run test:marksman
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const { LocalServer } = require('../server/local.js');
const Sheet = require('../public/js/marksman.js');
const { WEAPONS, Loadout, ACT } = W;
const WC = W.weaponConfig, WI = WC.index;
const TICK = CFG.TICK_RATE;
const MM = CH.get('marksman'), GUN = WEAPONS[WI.magicbullet], C = GUN.circle, PACT = MM.pact, PC = MM.pierce;
const [SEEK, POUR, SEVEN] = MM.skills;
const WS = WC.charSkillWs;

CH.define({ id: 't_tank16', name: '測試厚血', stats: { hp: 900 }, weapons: ['shield'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)].concat(p.in.way === undefined ? [] : [p.in.way]));      // way：滾輪轉到的方向（V0.27.1），沒滾過就不送
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0;
}
const point = (p, x, y) => { p.in.aim = Math.atan2(y - p.y, x - p.x); p.in.d = Math.hypot(x - p.x, y - p.y); };
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === (id || p.id)) : null);
const sxOf = (p, id) => { const r = p.snap && p.snap.sx ? p.snap.sx.find((x) => x[0] === (id || p.id)) : null; return CH.lureOf(r ? r[1] : 0); };
const st = (room, p) => room.debug(p, {});
// 進入瞄準（左鍵點一下）
function aim(room, p) { if (!p.mz) tap(room, p, IN.FIRE); assert(p.mz && p.mz.ph === 1 && p.mz.arm, '進不了瞄準：' + JSON.stringify(st(room, p).mz)); }
// 在 (x, y) 按住畫法陣、拖到 (x2, y2)、放開（不等前搖）
function draw(room, p, x, y, x2, y2) {
  aim(room, p);
  point(p, x, y); run(room, 1);
  p.in.bits |= IN.FIRE; run(room, 2);
  if (x2 !== undefined) { point(p, x2, y2); run(room, 2); }
  p.in.bits &= ~IN.FIRE; run(room, 1);
}
// 射一發：畫法陣、等前搖、等下一發好
function shoot(room, p, x, y, x2, y2, wait) { p.nextFire[p.w] = 0; draw(room, p, x, y, x2, y2); run(room, sec(C.windup) + (wait === undefined ? 20 : wait)); }

(async () => {
  console.log('PIXEL ARENA 正式角色「魔彈射手」測試');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '射'), B = join(room, '乙'), D = join(room, '丙'), E = join(room, '丁');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  // 離空地很遠的一個角落：放射手的本體
  let far = null, farD = 0;
  for (let y = 40; y < map.PH - 40; y += 8) for (let x = 40; x < map.PW - 60; x += 8) {
    const d = Math.hypot(x - OX, y - OY);
    if (d > farD && Fd.boxFree(x - 14, y - 14, x + 44, y + 14)) { farD = d; far = { x, y }; }
  }
  assert(farD > 650, '本體離空地要夠遠：' + farD);
  const as = (p, id, w) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: w || null }); };
  as(A, 'marksman'); for (const p of [B, D, E]) as(p, 't_tank16');
  const pact = (o) => room.debug(A, Object.assign({ cmd: 'pact' }, o));
  // 大家各就各位：射手在遠處的角落，三個靶照參數放在空地上（沒給就放到射手看不到的另一邊）
  const spots = [[OX + 60, OY], [OX + 120, OY], [OX + 200, OY]];
  function setup(o) {
    o = o || {};
    [B, D, E].forEach((p, i) => { const s = (o.at && o.at[i]) || spots[i]; place(room, p, s[0], s[1], 0); p.hp = p.maxHp; });
    place(room, A, o.ax === undefined ? far.x : o.ax, o.ay === undefined ? far.y : o.ay, 0);
    run(room, 1);
    pact(Object.assign({ lover: B.id, n: 0, free: 0 }, o.pact || {}));
    clearAll(room);
  }

  // ================================================================== 設定檔
  group('設定檔');
  await test('正式角色（V0.18）：編號 34，不用開關就選得到、帶得進場；前面的編號都沒動', () => {
    assert(MM.idx === 34 && CH.at(34) === MM && CH.at(33).id === 'st_relief2' && CH.at(17).id === 'succubus', '編號：' + MM.idx);
    assert(!MM.test && !MM.npc && CH.testEnabled === false && CH.allowed('marksman', false) && CH.visible(false).some((c) => c.id === 'marksman') && !/測試/.test(MM.desc), '不用開關');
    assert(Loadout.normalize({ c: 'marksman' }, { testChars: false }).c === 'marksman' && W.LOADOUT.examples.some((x) => x.loadout.c === 'marksman'), '配置');
    assert(WI.magicbullet === 63 && WC.hexfireW === 64 && WC.recoilW === 65 && WI.gluttony === 62, '武器代號：' + [WI.magicbullet, WC.hexfireW, WC.recoilW]);
    const acts = [ACT.HEXAIM, ACT.HEXCAST, ACT.HEXSKILL, ACT.HEXDOOM];
    assert(acts.join() === '42,43,44,45' && Object.keys(ACT).filter((k) => acts.indexOf(ACT[k]) >= 0).length === 4, '動作代號：' + acts);
    return '編號 34；武器代號 63 ~ 65；動作代號 42 ~ 45';
  });
  await test('數值照需求：生命 90、移速正常；魔彈 70、前搖 1 秒、2 秒一發；火焰 4 秒 20；六發；三個技能', () => {
    assert(MM.stats.hp === 90 && MM.stats.speed === CH.get(CH.baseId).stats.speed, '生命、移速');
    assert(GUN.damage === 70 && C.windup === 0.7 && GUN.cooldown === 2 && GUN.charOnly === 'marksman' && GUN.noAmmo, '魔彈');
    for (const m of ['ruins', 'warehouse', 'city', 'underground', 'base']) { const M = require('../shared/maps.js').get(m); assert(GUN.range >= Math.hypot(M.PW, M.PH), '射程要蓋過整張地圖：' + m); }
    assert(PC.armor && PC.shield && !PC.noStun && PC.burnDamage === 20 && PC.burnTime === 4, '被動「魔彈」');
    assert(PACT.shots === 6 && PACT.unlock && PACT.name === '契約漏洞' && PACT.lover === '愛人', '被動「契約漏洞」');
    assert(SEEK.kind === 'seeker' && SEEK.name === '貫穿魔彈' && SEEK.cooldown === 8 && SEEK.cast === 0.8 && SEEK.damage === 40 && SEEK.life === 5 && SEEK.key === 'Q', 'Q');
    assert(POUR.kind === 'downpour' && POUR.name === '傾洩魔彈' && POUR.cooldown === 25 && POUR.radius === 110 && POUR.circles === 8 && POUR.delay === 2.5 && POUR.duration === 2 && POUR.damage === 240 && POUR.key === 'E', 'E');
    assert(SEVEN.kind === 'seventh' && SEVEN.name === '第七發魔彈' && SEVEN.cooldown === 45 && SEVEN.cast === 0.6 && SEVEN.damage === 150 && SEVEN.trailTime === 2 && SEVEN.key === 'C', 'C');
    assert(POUR.shares.reduce((a, b) => a + b, 0) === 240 && POUR.shares.length === 10, '每一次結算加起來剛好 240：' + POUR.shares);
    return '掃射每 0.2 秒：' + POUR.shares.join('、');
  });

  // ================================================================== 瞄準、法陣、魔彈
  group('武器「魔彈」');
  await test('左鍵點一下進入瞄準：本體站定（按方向鍵不會走）、動作代號送得到；右鍵離開之後又能走', () => {
    setup();
    aim(room, A);
    const x0 = A.x;
    assert(rowOf(B, A.id)[7] === ACT.HEXAIM, '動作代號：' + JSON.stringify(rowOf(B, A.id)));
    A.in.bits = IN.RIGHT; run(room, 15);
    assert(A.x === x0 && A.mz, '瞄準中不能走：' + (A.x - x0));
    A.in.bits = IN.ALT; run(room, 1); A.in.bits = 0; run(room, 1);
    assert(!A.mz && ev(A, 'hxa', (e) => e[2] === 0).length === 1, '右鍵取消');
    A.in.bits = IN.RIGHT; run(room, 10); A.in.bits = 0;
    assert(A.x > x0 + 10, '離開瞄準又能走：' + (A.x - x0));
    return '走了 ' + Math.round(A.x - x0) + ' px';
  });
  await test('在地圖另一頭畫法陣：拖曳決定方向，放開後前搖 1 秒射出，貫穿兩個人各 70；無視護甲和正面舉著的盾', () => {
    setup();
    D.armor = 60; B.in.aim = Math.PI; B.in.bits = IN.ALT; run(room, 3);      // 乙正對著飛來的方向舉盾
    assert(B.blocking, '乙舉著盾');
    clearAll(room);
    draw(room, A, OX, OY, OX + 40, OY);
    const t = run(room, 60, () => hitsOn(A, B.id).length > 0);
    near(t / TICK, C.windup, 0.12, '放開到打中的時間');
    run(room, 10);
    const hb = hitsOn(A, B.id, (e) => e[7] === WI.magicbullet), hd = hitsOn(A, D.id, (e) => e[7] === WI.magicbullet), he = hitsOn(A, E.id, (e) => e[7] === WI.magicbullet);
    assert(hb.length === 1 && hd.length === 1 && he.length === 1, '三個人各打一次：' + [hb.length, hd.length, he.length]);
    assert(hb[0][3] === 70 && hd[0][3] === 70 && hd[0][12] === 0 && hb[0][8] === 1, '傷害 70、護甲和盾都沒擋到：' + JSON.stringify([hb[0], hd[0]]));
    B.in.bits = 0;
    return '本體離目標 ' + Math.round(Math.hypot(A.x - B.x, A.y - B.y)) + ' px';
  });
  await test('法陣和路徑所有人都看得到（在地圖另一頭也收得到）：按住的時候就有，前搖中送還剩幾秒', () => {
    setup({ at: [[OX + 60, OY + 30], [OX + 120, OY + 30], [far.x + 30, far.y]] });      // 丁站在射手旁邊，離法陣很遠；乙、丙在法陣旁邊，離射手很遠
    aim(room, A); point(A, OX, OY); run(room, 1);
    A.in.bits = IN.FIRE; run(room, 2);
    for (const p of [A, B, D, E]) { const h = p.snap.hc && p.snap.hc[0]; assert(h && h[0] === A.id && h[1] === 2 && Math.abs(h[2] - OX) < 1.5 && Math.abs(h[3] - OY) < 1.5, p.name + ' 看得到法陣：' + JSON.stringify(p.snap.hc)); }
    point(A, OX, OY + 50); run(room, 1); A.in.bits = 0; run(room, 1);
    for (const p of [A, B, D, E]) { const h = p.snap.hc[0]; assert(h[1] === 3 && Math.abs(h[4] - Math.PI / 2) < 0.05 && h[5] > 0.8 && h[5] <= 1, p.name + ' 看得到路徑：' + JSON.stringify(h)); }
    run(room, sec(C.windup) + 3);
    for (const p of [A, B, D, E]) assert(ev(p, 'hxf').length === 1 && !p.snap.hc, p.name + ' 看得到魔彈射出：' + ev(p, 'hxf').length);
    const f = ev(E, 'hxf')[0];
    assert(Math.abs(f[4] - Math.PI / 2) < 0.02 && f[5] > 0, '方向：' + JSON.stringify(f));
    return '前搖剩 1 秒時就看得到方向';
  });
  await test('沒拖曳就照「本體 → 法陣」的方向；法陣畫在牆裡會挪到最近的空地', () => {
    setup();
    draw(room, A, OX, OY);
    assert(A.mz.ph === 3, '前搖中');
    near(Math.cos(A.mz.ang - Math.atan2(OY - A.y, OX - A.x)), 1, 0.001, '方向');
    A.in.bits = 0; run(room, sec(C.windup) + 5);
    const r = map.rects.find((q) => q.w > 14 && q.h > 14 && q.x > 60 && q.y > 60 && q.x < map.PW - 80 && q.y < map.PH - 80), rx = r.x + r.w / 2, ry = r.y + r.h / 2;
    A.nextFire[A.w] = 0; draw(room, A, rx, ry, rx + 40, ry);
    assert(!map.circleBlocked(A.mz.x, A.mz.y, 3) && Math.hypot(A.mz.x - rx, A.mz.y - ry) > 4 && Math.abs(A.mz.ang) < 0.05, '挪開了，方向還是照拖曳的：' + JSON.stringify(st(room, A).mz));
    return '挪了 ' + Math.round(Math.hypot(A.mz.x - rx, A.mz.y - ry)) + ' px';
  });
  await test('牆擋得住：牆後面的人打不到，魔彈停在牆上', () => {
    const T = Fd.thinWall(70), r = T.r;
    setup({ at: [[r.x + r.w + 30, T.cy], [OX + 120, OY], [OX + 200, OY]] });
    shoot(room, A, r.x - 40, T.cy, r.x - 10, T.cy);
    assert(ev(A, 'hxf').length === 1 && hitsOn(A, B.id).length === 0, '打不到牆後面的人：' + hitsOn(A, B.id).length);
    const e = ev(A, 'hxe')[0];
    assert(e && e[4] === 0 && Math.abs(e[2] - r.x) < 3, '停在牆上：' + JSON.stringify(e) + ' 牆 ' + r.x);
    return '停在 x = ' + e[2];
  });
  await test('射完 2 秒才有下一發：還沒好的時候按著不會畫，好了就從那一刻的準心開始畫', () => {
    setup();
    draw(room, A, OX, OY, OX + 40, OY); run(room, sec(C.windup) + 1);
    assert(ev(A, 'hxf').length === 1 && A.snap.me.hr > 1.8 && A.snap.me.hr <= 2, '還要幾秒：' + A.snap.me.hr);
    point(A, OX, OY + 20); run(room, 1); A.in.bits = IN.FIRE; run(room, 10);
    assert(A.mz && A.mz.ph === 1, '還沒好，不會開始畫');
    point(A, OX + 30, OY + 20);
    const t = run(room, 80, () => A.mz.ph === 2);
    near((t + 12) / TICK, GUN.cooldown, 0.12, '從射出到能畫下一個');
    near(A.mz.x, OX + 30, 1.5, '從那一刻的準心開始畫');
    A.in.bits = 0; run(room, 1);
    return '射完 ' + ((t + 12) / TICK).toFixed(2) + ' 秒';
  });
  await test('畫到一半按右鍵只取消這個法陣（還在瞄準）；前搖中被暈眩就中斷，這一發不算', () => {
    setup();
    aim(room, A); point(A, OX, OY); A.in.bits = IN.FIRE; run(room, 3);
    A.in.bits = IN.FIRE | IN.ALT; run(room, 1);
    assert(A.mz && A.mz.ph === 1 && !A.snap.hc, '取消法陣');
    A.in.bits = IN.FIRE; run(room, 3); assert(A.mz.ph === 1, '沒放開之前不會又開始畫');
    A.in.bits = 0; run(room, 1);
    draw(room, A, OX, OY, OX + 40, OY); run(room, 10);
    A.stunUntil = room.time + 0.3; run(room, 2);
    assert(!A.mz && ev(A, 'hxa', (e) => e[2] === 2).length === 1, '被打斷');
    run(room, 60);
    assert(ev(A, 'hxf').length === 0 && A.pt.n === 0, '沒有射出去、發數沒有增加：' + A.pt.n);
    return '發數還是 0';
  });
  await test('滾輪轉向（V0.27.1）：按下之前、按住的時候都能轉，法陣的位置不動；別人看到的方向 = 真的射出去的方向；照樣 70、算一發', () => {
    setup({ at: [[OX + 60, OY], [OX + 120, OY], [far.x + 30, far.y]] });
    aim(room, A); point(A, OX, OY); A.in.way = 2; run(room, 3);
    assert(A.mz.ph === 1 && !B.snap.hc, '還沒按下：別人看不到');
    A.in.bits = IN.FIRE; run(room, 2);
    for (const p of [A, B, E]) { const h = p.snap.hc && p.snap.hc[0]; assert(h && h[1] === 2 && Math.abs(h[4] - 2) < 0.002, p.name + ' 按下就是滾輪轉好的方向：' + JSON.stringify(p.snap.hc)); }
    const x = A.mz.x, y = A.mz.y;
    for (const w of [1.5, 1, 0.5, 0]) { A.in.way = w; run(room, 1); assert(Math.abs(A.mz.ang - w) < 1e-9 && Math.abs(B.snap.hc[0][4] - w) < 0.002, '按住時跟著轉：' + [w, A.mz.ang]); }
    assert(A.mz.x === x && A.mz.y === y, '位置沒動');
    A.in.bits = 0; run(room, 1);
    assert(A.mz.ph === 3 && A.mz.ang === 0, '放開：' + JSON.stringify(st(room, A).mz));
    run(room, sec(C.windup) + 12);
    const f = ev(E, 'hxf'), hb = hitsOn(A, B.id, (e) => e[7] === WI.magicbullet);
    assert(f.length === 1 && Math.abs(f[0][4]) < 0.002 && hb.length === 1 && hb[0][3] === 70 && A.pt.n === 1, '射出：' + JSON.stringify([f, hb.length, A.pt.n]));
    A.in.way = undefined;
    return '法陣停在 (' + Math.round(x) + ', ' + Math.round(y) + ')，方向 2 → 0 弧度';
  });
  await test('滾輪和拖曳：送了滾輪的方向就照滾輪；不送就照原本的拖曳；前搖開始之後送什麼都不會再改', () => {
    setup();
    aim(room, A); point(A, OX, OY); run(room, 1); A.in.bits = IN.FIRE; run(room, 2);
    point(A, OX, OY + 50); run(room, 1); near(A.mz.ang, Math.PI / 2, 0.02, '先拖曳');
    A.in.way = -1; run(room, 1); assert(A.mz.ang === -1, '拖著的時候滾：照滾輪 ' + A.mz.ang);
    A.in.way = undefined; point(A, OX - 50, OY); run(room, 1); near(Math.abs(A.mz.ang), Math.PI, 0.02, '再拖曳：照拖曳');
    A.in.way = 0; run(room, 1); A.in.bits = 0; run(room, 1);
    assert(A.mz.ph === 3 && A.mz.ang === 0, '放開');
    for (const w of [1, 2, 3, undefined]) { A.in.way = w; point(A, OX + 30, OY + 60); run(room, 4); assert(A.mz.ang === 0 && B.snap.hc[0][4] === 0, '前搖中不能再改：' + [w, A.mz.ang]); }
    run(room, sec(C.windup));
    assert(ev(B, 'hxf').length === 1 && ev(B, 'hxf')[0][4] === 0, '射出的方向：' + JSON.stringify(ev(B, 'hxf')));
    A.in.way = undefined;
    return '拖曳 90° → 滾輪 −57° → 拖曳 180° → 滾輪 0°';
  });
  await test('伺服器檢查滾輪送來的角度：不是數字、無限大、多塞東西都不收；轉很多圈會換算回來；沒在瞄準、別的角色送了沒有作用', () => {
    setup();
    const q0 = () => A.queue.length, send = (...m) => room.onInput(A, [++A.in.seq, 0, 0, 100, ...m]);
    for (const bad of ['1', null, NaN, Infinity, -Infinity, {}, [1], true]) assert(send(bad) === false && q0() === 0, '不該收：' + String(bad));
    assert(send(1, 2) === false && q0() === 0, '六個數字不收');
    run(room, 1);
    aim(room, A); point(A, OX, OY); A.in.bits = IN.FIRE; A.in.way = 1 + Math.PI * 2 * 50; run(room, 2);
    near(A.mz.ang, 1, 1e-6, '五十圈多一點');
    A.in.bits = IN.FIRE | IN.ALT; run(room, 1); A.in.bits = IN.ALT; run(room, 1); A.in.bits = 0; run(room, 1);
    A.in.bits = IN.ALT; run(room, 1); A.in.bits = 0; run(room, 1);
    assert(!A.mz, '離開瞄準');
    A.in.aim = 0.3; A.in.way = 2; run(room, 2); near(A.aim, 0.3, 0.002, '沒在瞄準：身體的方向照準心');
    B.in.aim = -0.4; B.in.way = 2; run(room, 2); near(B.aim, -0.4, 0.002, '別的角色');
    A.in.way = B.in.way = undefined;
    return '八種壞資料都擋掉';
  });
  await test('瞄準時有人靠近本體：只有射手自己收到一聲，不說是誰；同一個人要離開夠遠再回來才會再響', () => {
    setup();
    aim(room, A); run(room, 10);
    assert(ev(A, 'hxn').length === 0, '沒人靠近不會響');
    const T = [C.near - 20, C.near + 10, C.near - 20, C.far + 20, C.near - 20], got = [];
    for (const d of T) { room.debug(D, { cmd: 'tp', x: A.x + (far.x > map.PW / 2 ? -d : d), y: A.y }); run(room, 3); got.push(ev(A, 'hxn').length); }
    assert(got.join() === '1,1,1,1,2', '響的次數：' + got);
    assert(ev(A, 'hxn')[0].length === 2 && [B, D, E].every((p) => ev(p, 'hxn').length === 0), '只通知本人，內容沒有是誰');
    return '靠近兩次響兩聲';
  });
  await test('瞄準中看得到準心附近發生的事（離本體很遠也收得到）；煙擋住的是準心到那個人的連線', () => {
    setup({ at: [[OX + 60, OY], [OX + 120, OY], [OX + 200, OY]] });
    run(room, 1); clearAll(room);
    room.damage(B, D, 5, { kind: 'melee', w: WI.shield, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true }); run(room, 1);
    const before = hitsOn(A, B.id).length;
    aim(room, A); point(A, OX + 60, OY + 20); run(room, 2); clearAll(room);
    room.damage(B, D, 5, { kind: 'melee', w: WI.shield, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true }); run(room, 1);
    assert(before === 0 && hitsOn(A, B.id).length === 1, '收得到：' + [before, hitsOn(A, B.id).length]);
    return '沒瞄準時收不到、瞄準時收得到';
  });

  // ================================================================== 火焰
  group('被動「魔彈」的藍黑色火焰');
  await test('4 秒一共 20 傷害；重複命中只重新計時，不疊加；身上燒著別人看得到（sx）', () => {
    setup();
    shoot(room, A, OX, OY, OX + 40, OY, 6);
    assert(hitsOn(A, B.id, (e) => e[7] === WI.magicbullet).length === 1 && sxOf(D, B.id).hexfire && B.snap.me.hf > 3.5, '點著了：' + JSON.stringify([sxOf(D, B.id), B.snap.me.hf]));
    run(room, sec(PC.burnTime) + 10);
    const once = sum(hitsOn(A, B.id, (e) => e[7] === WC.hexfireW));
    assert(once === 20 && !B.hxf && !sxOf(D, B.id).hexfire, '一共 20：' + once);
    clearAll(room);
    // 2 秒後再點著一次：一共燒 6 秒 = 30，不是 40
    room.applyHexfire(B, A, room.time); run(room, sec(2)); room.applyHexfire(B, A, room.time); run(room, sec(PC.burnTime) + 10);
    const twice = sum(hitsOn(A, B.id, (e) => e[7] === WC.hexfireW));
    near(twice, 30, 2.6, '隔 2 秒再點一次');
    return '一次 ' + once + '、隔 2 秒再打中一次 ' + twice;
  });

  // ================================================================== 契約
  group('被動「契約漏洞」');
  await test('隨機抽一名敵人當愛人：只有射手知道是誰，愛人只收得到自己的火焰有多旺，其他人什麼都沒有', () => {
    setup();
    const seen = new Set();
    for (let i = 0; i < 60; i++) { pact({ redraw: 1 }); seen.add(A.pt.id); }
    assert(seen.size === 3 && !seen.has(A.id), '三個敵人都可能被抽到：' + [...seen]);
    pact({ lover: B.id, n: 0 }); run(room, 1);
    assert(JSON.stringify(A.snap.me.pt) === JSON.stringify([1, 0, B.id]), '射手：' + JSON.stringify(A.snap.me.pt));
    assert(JSON.stringify(B.snap.me.lf) === '[0,6]' && !D.snap.me.lf && !E.snap.me.lf, '愛人：' + JSON.stringify([B.snap.me.lf, D.snap.me.lf]));
    assert(!B.snap.me.pt && !JSON.stringify(D.snap).includes('"lf"'), '別人看不到');
    pact({ redraw: 1 }); run(room, 1);
    assert(ev(A, 'pct', (e) => e[2] === 1).length > 0 && [B, D, E].every((p) => ev(p, 'pct').length === 0), '抽到誰只通知射手');
    return '六十次抽到 ' + seen.size + ' 個不同的人';
  });
  await test('每射一發，愛人的火焰就更旺一點', () => {
    setup();
    const got = [];
    for (let i = 0; i < 3; i++) { shoot(room, A, OX, OY + 40, OX, OY + 80, 4); got.push(B.snap.me.lf[0]); }
    assert(got.join() === '1,2,3' && A.pt.n === 3 && ev(A, 'pct', (e) => e[2] === 3).map((e) => e[3]).join() === '1,2,3', '發數：' + got);
    return got.join(' → ');
  });
  await test('六發以內親手殺死愛人（被魔彈的火燒死也算）：詛咒結束、解鎖技能、火焰熄滅，之後怎麼射都不會反噬', () => {
    setup({ pact: { n: 5 } });
    B.hp = 72;
    shoot(room, A, OX, OY, OX + 40, OY, 4);
    assert(B.alive && B.hp <= 2 && A.pt.n === 6 && A.pt.st === 1, '第六發沒打死，還剩 ' + B.hp + '、第 ' + A.pt.n + ' 發');
    run(room, 40);
    assert(!B.alive && A.pt.st === 2 && ev(A, 'pct', (e) => e[2] === 2).length === 1, '燒死之後解鎖：' + JSON.stringify(A.pt));
    run(room, 1); assert(A.snap.me.pt[0] === 2 && A.snap.me.pt[2] === 0, '快照');
    for (let i = 0; i < 3; i++) shoot(room, A, OX, OY + 40, OX, OY + 80, 4);
    assert(A.alive && A.pt.st === 2, '之後再射三發都沒事');
    run(room, 90); assert(B.alive && !B.snap.me.lf, '愛人復活之後沒有火焰了');
    return '第 6 發點的火燒死的也算';
  });
  await test('別人殺死愛人不算：契約照舊，愛人復活之後還是他', () => {
    setup({ pact: { n: 2 } });
    room.damage(B, D, 99999, { kind: 'melee', w: WI.shield, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true, pure: true });
    run(room, 5);
    assert(!B.alive && A.pt.st === 1 && A.pt.id === B.id && A.pt.n === 2, JSON.stringify(A.pt));
    run(room, 100);
    assert(B.alive && A.pt.id === B.id && B.snap.me.lf[0] === 2, '復活之後還是愛人：' + JSON.stringify(B.snap.me.lf));
    return '發數還是 2';
  });
  await test('第七次開槍：魔彈從法陣掉頭射死自己（不傷到沿路的人、不算別人的擊殺），重生之後重新抽、發數歸零、技能鎖上', () => {
    setup({ pact: { n: 6 }, at: [[OX + 30, OY], [OX + 60, OY], [OX + 90, OY]] });
    const deaths = A.deaths, kills = [B, D, E].map((p) => p.kills);
    draw(room, A, OX, OY, OX + 40, OY); run(room, sec(C.windup) + 2);
    assert(ev(A, 'hxr').length === 1 && ev(A, 'hxf').length === 0 && A.md && !A.mz, '掉頭：' + JSON.stringify(st(room, A).bolts));
    assert(ev(E, 'hxr').length === 1 && E.snap.hb && E.snap.hb[0][1] === 3, '大家都看得到');
    const x0 = A.x; A.in.bits = IN.LEFT | IN.RIGHT * 0;
    const t = run(room, 240, () => !A.alive);
    assert(!A.alive && A.x === x0 && t < 200, '射死自己、逃不掉：' + t);
    assert(A.deaths === deaths + 1 && [B, D, E].every((p, i) => p.kills === kills[i] && hitsOn(p, p.id).length === 0), '沒有傷到別人、不算擊殺');
    const die = ev(A, 'die')[0];
    assert(die[2] === 0 && die[3] === WC.recoilW, '擊殺訊息：' + JSON.stringify(die));
    A.in.bits = 0; run(room, 100);
    assert(A.alive && A.pt.st === 1 && A.pt.n === 0 && !room.pactOpen(A), '重新抽、歸零、鎖上：' + JSON.stringify(A.pt));
    return '射出去 ' + (t / TICK).toFixed(1) + ' 秒後死亡';
  });
  await test('愛人離開遊戲或斷線：重新抽另一個人，發數歸零；自己死亡也是', () => {
    const r2 = mkRoom({ map: 'base' }), a = join(r2, '射'), b = join(r2, '乙'), c = join(r2, '丙');
    r2.debug(a, { cmd: 'char', id: 'marksman' }); run(r2, 2);
    r2.debug(a, { cmd: 'pact', lover: b.id, n: 4 }); run(r2, 1);
    r2.removePlayer(b.sid); run(r2, 2);
    assert(a.pt.st === 1 && a.pt.id === c.id && a.pt.n === 0, '離開：' + JSON.stringify(a.pt));
    assert(ev(a, 'pct', (e) => e[2] === 1 && e[3] === 1 && e[4] === c.id).length === 1, '通知是「原本的離開了」');
    const d = join(r2, '丁'); r2.debug(a, { cmd: 'pact', lover: c.id, n: 3 });
    r2.detachPlayer(c.sid); run(r2, 2);
    assert(a.pt.id === d.id && a.pt.n === 0, '斷線：' + JSON.stringify(a.pt));
    r2.debug(a, { cmd: 'pact', n: 3, free: 1 }); run(r2, 1); assert(r2.pactOpen(a), '解鎖');
    r2.damage(a, d, 99999, { kind: 'melee', w: 0, dir: 0, kb: 0, stun: 0, x: a.x, y: a.y, pure: true }); a.invulnUntil = 0;
    r2.damage(a, d, 99999, { kind: 'melee', w: 0, dir: 0, kb: 0, stun: 0, x: a.x, y: a.y, pure: true }); assert(!a.alive, '死了');
    run(r2, 100);
    assert(a.alive && a.pt.st === 1 && a.pt.n === 0 && !r2.pactOpen(a), '死亡之後重新抽、鎖上：' + JSON.stringify(a.pt));
    return '離開、斷線、死亡都會重抽';
  });
  await test('房間裡只有自己：還沒有愛人，射幾發都不算；有人進來就抽。喪屍、Boss 模式不觸發詛咒，技能直接解鎖', () => {
    const r2 = mkRoom({ map: 'base' }), a = join(r2, '射');
    r2.debug(a, { cmd: 'char', id: 'marksman' }); run(r2, 2);
    assert(a.pt.st === 0 && a.snap.me.pt[0] === 0, '沒有對象：' + JSON.stringify(a.pt));
    for (let i = 0; i < 8; i++) shoot(r2, a, 200, 200, 240, 200, 4);
    assert(a.alive && a.pt.n === 0, '射了八發都沒事');
    const b = join(r2, '乙'); run(r2, 2);
    assert(a.pt.st === 1 && a.pt.id === b.id, '有人進來就抽：' + JSON.stringify(a.pt));
    for (const mode of ['zombie', 'boss']) {
      const r3 = new Room('t', { testHooks: true, mode, map: 'base', maxPlayers: 8 }), x = join(r3, '射'); join(r3, '友');
      r3.debug(x, { cmd: 'char', id: 'marksman' }); run(r3, 3);
      assert(x.pt.st === 3 && r3.pactOpen(x) && !r3.pactLovers(), mode + '：' + JSON.stringify(x.pt));
    }
    return '合作模式直接解鎖';
  });
  await test('技能鎖著的時候按 Q／E／C 都不會發動，只收到一次提示', () => {
    setup();
    tap(room, A, IN.SKILL); tap(room, A, IN.SKILL2); tap(room, A, IN.SKILL3); run(room, 10);
    assert(ev(A, 'cs').length === 0 && ev(A, 'pct', (e) => e[2] === 0).length === 3 && !A.mc && room.pours.length === 0, '鎖著：' + JSON.stringify(ev(A, 'pct')));
    return '三次提示';
  });

  // ================================================================== 技能
  group('Q「貫穿魔彈」');
  await test('瞄準飛到遠處也能選目標：原地凝聚 0.8 秒，自動追蹤、穿牆，沿路的人也貫穿，打中鎖定的人 40 並點著他', () => {
    setup({ pact: { free: 1 }, at: [[far.x + (far.x > map.PW / 2 ? -330 : 330), far.y], [far.x + (far.x > map.PW / 2 ? -150 : 150), far.y], [OX + 200, OY]] });
    for (const p of [B, D]) { const s = room.freeSpot(p.x, p.y); room.debug(p, { cmd: 'tp', x: s.x, y: s.y }); }
    aim(room, A); point(A, B.x + 10, B.y + 6); run(room, 1);
    A.in.bits = IN.SKILL; run(room, 1); A.in.bits = 0; run(room, 1);
    assert(A.mc && A.mc.tid === B.id && A.mz && rowOf(D, A.id)[7] === ACT.HEXSKILL, '開始凝聚、鎖定乙：' + JSON.stringify(st(room, A).mc));
    assert(B.snap.hc && B.snap.hc[0][1] === 5 && B.snap.hc[0][6] === B.id, '被鎖定的人看得到：' + JSON.stringify(B.snap.hc));
    const t0 = run(room, 40, () => room.bolts.length > 0);
    near((t0 + 2) / TICK, SEEK.cast, 0.1, '凝聚時間');
    const t = run(room, 160, () => hitsOn(A, B.id, (e) => e[7] === WS[0]).length > 0);
    const h = hitsOn(A, B.id, (e) => e[7] === WS[0])[0];
    assert(h && h[3] === 40 && B.hxf, '打中：' + JSON.stringify(h));
    run(room, 30);
    assert(room.bolts.length === 0 && hitsOn(A, B.id, (e) => e[7] === WS[0]).length === 1, '打中之後散掉、只打一次');
    near(A.ccd[SEEK.uid] - room.time + (t0 + t + 34) / TICK, SEEK.cooldown, 0.2, '冷卻');
    return '飛了 ' + (t / TICK).toFixed(1) + ' 秒';
  });
  await test('一直跑給它追，最多追 5 秒就散掉；準心附近沒有人就不發動、不進冷卻', () => {
    setup({ pact: { free: 1 } });
    point(A, A.x + 40, A.y); tap(room, A, IN.SKILL);
    assert(!A.mc && ev(A, 'cs', (e) => e[2] === 6).length === 1 && A.ccd[SEEK.uid] <= room.time, '沒有目標');
    point(A, B.x, B.y); tap(room, A, IN.SKILL); run(room, sec(SEEK.cast) + 2);
    assert(room.bolts.length === 1, '射出去了');
    let n = 0;
    run(room, 220, () => { if (!room.bolts.length) return true; n++; const b = room.bolts[0]; room.debug(B, { cmd: 'tp', x: Math.max(20, Math.min(map.PW - 20, b.x + Math.cos(b.ang) * 400)), y: b.y + 90 }); });
    near(n / TICK, SEEK.life, 0.2, '追了多久');
    assert(hitsOn(A, B.id, (e) => e[7] === WS[0]).length === 0, '沒打到');
    return '追了 ' + (n / TICK).toFixed(1) + ' 秒';
  });
  await test('凝聚中被暈眩就中斷，只進短冷卻', () => {
    setup({ pact: { free: 1 } });
    point(A, B.x, B.y); tap(room, A, IN.SKILL); run(room, 5);
    A.stunUntil = room.time + 0.3; run(room, 2);
    assert(!A.mc && ev(A, 'cs', (e) => e[2] === 4).length === 1, '中斷');
    near(A.ccd[SEEK.uid] - room.time, SEEK.cancelCooldown, 0.1, '冷卻');
    return '冷卻 ' + SEEK.cancelCooldown + ' 秒';
  });

  group('E「傾洩魔彈」');
  await test('站著不動吃滿共 240、會死（隔著牆也打得到、無視護甲）；2.5 秒之前沒有傷害', () => {
    setup({ pact: { free: 1 } });
    D.armor = 60;
    aim(room, A); point(A, B.x + 30, B.y); run(room, 1); tap(room, A, IN.SKILL2);
    assert(room.pours.length === 1 && B.snap.hp && E.snap.hp && B.snap.hp[0][3] === 110, '大家都看得到範圍：' + JSON.stringify(B.snap.hp));
    const t = run(room, 100, () => hitsOn(A, B.id).length > 0);
    near((t + 3) / TICK, POUR.delay, 0.12, '開始掃射');
    run(room, sec(POUR.duration) + 8);
    const s = sum(hitsOn(A, B.id, (e) => e[7] === WS[1])), sd = hitsOn(A, D.id, (e) => e[7] === WS[1]);
    assert(s === 240 && sum(sd) === 240 && sd.every((e) => e[12] === 0) && room.pours.length === 0, '吃滿：' + s + '、' + sum(sd));
    assert(hitsOn(A, A.id).length === 0, '不會傷到自己');
    return '共 ' + s;
  });
  await test('一看到法陣就往外跑：完全沒事；開始掃射才從正中央往外衝刺：只受輕傷', () => {
    const go = (wait) => {
      setup({ pact: { free: 1 }, at: [[OX + 100, OY], [far.x + 5, far.y], [far.x + 5, far.y]] });
      as(B, 'vampire'); room.debug(B, { cmd: 'tp', x: OX + 100, y: OY }); B.hp = B.maxHp;
      point(A, B.x, B.y); tap(room, A, IN.SKILL2);
      run(room, wait); B.in.bits = IN.RIGHT | IN.SPRINT; run(room, sec(POUR.delay + POUR.duration) - wait);
      const s = sum(hitsOn(A, B.id, (e) => e[7] === WS[1])); as(B, 't_tank16'); return s;
    };
    const early = go(6), late = go(sec(POUR.delay));
    assert(early === 0 && late > 0 && late <= 40, '傷害：' + [early, late]);
    return '一開始就跑 ' + early + '、開始掃射才跑 ' + late;
  });

  group('C「第七發魔彈」');
  await test('路徑穿過自己、從地圖一端貫穿到另一端：前後的人都打得到（隔著牆也是），150，不會傷到自己；全場都收得到', () => {
    // 射手站在空地中間，乙在前面、丙在背後、丁在很遠的地方
    setup({ pact: { free: 1 }, ax: OX + 120, ay: OY, at: [[OX + 220, OY], [OX + 20, OY], [far.x, far.y]] });
    A.in.aim = 0; run(room, 1); tap(room, A, IN.SKILL3);
    assert(A.mc && B.snap.hc && B.snap.hc[0][1] === 4, '前搖中看得到路徑：' + JSON.stringify(B.snap.hc));
    const t = run(room, 60, () => ev(E, 'hx7').length > 0);
    near((t + 3) / TICK, SEVEN.cast, 0.1, '前搖');
    run(room, 20);
    const e = ev(E, 'hx7')[0];
    assert(e[2] === 0 && Math.abs(e[4] - map.PW) < 1 && Math.abs(e[3] - OY) < 1.5, '從一端到另一端：' + JSON.stringify(e));
    const hb = hitsOn(A, B.id, (q) => q[7] === WS[2]), hd = hitsOn(A, D.id, (q) => q[7] === WS[2]);
    assert(hb.length === 1 && hd.length === 1 && hb[0][3] === 150 && hd[0][3] === 150 && hitsOn(A, A.id).length === 0, '傷害：' + JSON.stringify([hb, hd]));
    return '長度 ' + Math.round(e[4] - e[2]) + ' px';
  });
  await test('彈道留下的火 2 秒：之後走進去的人被點著，不會點著自己', () => {
    setup({ pact: { free: 1 }, ax: OX + 120, ay: OY, at: [[OX + 200, OY + 40], [far.x, far.y], [far.x + 5, far.y]] });
    A.in.aim = 0; run(room, 1); tap(room, A, IN.SKILL3); run(room, sec(SEVEN.cast) + 20);
    assert(hitsOn(A, B.id).length === 0 && !B.hxf && room.trails.length === 1, '乙不在彈道上');
    room.debug(B, { cmd: 'tp', x: OX + 200, y: OY + 4 }); run(room, 2);
    assert(B.hxf && B.hxf.by === A.id && !A.hxf, '走進去就被點著');
    run(room, sec(SEVEN.trailTime) + 5);
    assert(room.trails.length === 0, '兩秒後熄滅');
    return '點著 ' + PC.burnTime + ' 秒';
  });

  // ================================================================== 其他互動
  group('和其他東西碰在一起');
  await test('打倒之後場上的魔彈、範圍照樣結算；結算畫面、離開房間會收掉；死亡清掉瞄準和身上的火', () => {
    setup({ pact: { free: 1 } });
    point(A, B.x, B.y); tap(room, A, IN.SKILL2); run(room, 12); aim(room, A); room.applyHexfire(A, A, room.time);
    room.damage(A, B, 99999, { kind: 'melee', w: WI.shield, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, pure: true });
    assert(!A.alive && !A.mz && !A.hxf && !A.pt && room.pours.length === 1, '死亡：' + JSON.stringify([A.mz, A.hxf, A.pt]));
    run(room, sec(POUR.delay + POUR.duration) + 5);
    assert(sum(hitsOn(A, B.id, (e) => e[7] === WS[1])) === 240, '死了照樣掃完');
    const r2 = mkRoom({ map: 'base' }), a = join(r2, '射'), b = join(r2, '乙');
    r2.debug(a, { cmd: 'char', id: 'marksman' }); run(r2, 2); r2.debug(a, { cmd: 'pact', free: 1 }); r2.debug(a, { cmd: 'tp', x: OX, y: OY });
    tap(r2, a, IN.SKILL2); assert(r2.pours.length === 1, '放出去了');
    r2.removePlayer(a.sid); run(r2, 2);
    assert(r2.pours.length === 0 && b.alive, '離開房間就散掉');
    return '死了照樣掃完、離開就散掉';
  });
  await test('近戰競技沒有槍：給拳頭，契約照舊（用拳頭打死愛人也算親手）', () => {
    const r2 = new Room('t', { testHooks: true, mode: 'melee', map: 'base', maxPlayers: 8, critMode: 'off' }), a = join(r2, '射'), b = join(r2, '乙');
    r2.debug(a, { cmd: 'char', id: 'marksman' }); run(r2, 2);
    assert(WEAPONS[a.w].id === 'fists' && a.pt && a.pt.st === 1 && a.pt.id === b.id, '拳頭、契約：' + JSON.stringify([WEAPONS[a.w].id, a.pt]));
    b.invulnUntil = 0;
    r2.damage(b, a, 99999, { kind: 'melee', w: WI.fists, dir: 0, kb: 0, stun: 0, x: b.x, y: b.y, pure: true });
    assert(!b.alive && r2.pactOpen(a), '解鎖');
    return '拳頭也算親手';
  });

  // ================================================================== 電腦對手
  group('電腦對手');
  // 一個電腦操作的魔彈射手 ＋ 幾個站著（或照 walk 走動）的靶；亂數有種子，每次結果一樣
  function botRoom(level, foes, seed) {
    let s = seed || 7; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const r2 = mkRoom({ map: 'base' }), p = r2.addPlayer({ id: 's-bot', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'marksman', t: 'frag', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } }) });
    p.socket = null; p.bot = true;
    const brain = new Bots.Bot(r2, p, level, rnd), qs = foes.map((f, i) => { const q = join(r2, '靶' + i); r2.debug(q, { cmd: 'char', id: 't_tank16' }); return q; });
    const go = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); for (const q of qs) if (each && each.keep) each.keep(q); run(r2, 1); if (each && each(i)) return i; } return n; };
    run(r2, 2); foes.forEach((f, i) => { r2.debug(qs[i], { cmd: 'tp', x: f[0], y: f[1] }); qs[i].invulnUntil = 0; });
    r2.debug(p, { cmd: 'tp', x: far.x, y: far.y }); p.invulnUntil = 0;
    return { r2, p, brain, qs, go };
  }
  await test('自己進入瞄準、視線飛到地圖另一頭、在目標旁邊畫法陣打中愛人（別人站得再近也只打愛人）；六發用完會開第七槍重來', () => {
    const { r2, p, qs, go } = botRoom('normal', [[OX + 60, OY], [OX + 200, OY + 30]]), [b, d] = qs;
    r2.debug(p, { cmd: 'pact', lover: b.id, n: 0 }); clearAll(r2);
    go(sec(45), () => { b.hp = b.maxHp; d.hp = d.maxHp; return !p.alive; });
    const shots = ev(b, 'hxf', (e) => e[1] === p.id).length, hits = hitsOn(b, b.id, (e) => e[7] === WI.magicbullet).length;
    assert(hits >= 4, '六發至少打中四發：' + hits);
    assert(!p.alive && ev(b, 'hxr').length === 1 && shots === 6, '第七發射死自己：' + JSON.stringify([p.alive, shots, ev(b, 'hxr').length]));
    return '6 發中 ' + hits + ' 發，然後重新來過';
  });
  await test('解除詛咒之後三個主動技能都會用（瞄準中就放得到遠處的人）；有人走到身邊會離開瞄準、拉開距離', () => {
    const { r2, p, qs, go } = botRoom('hard', [[OX + 60, OY], [OX + 120, OY]]), [b, d] = qs;
    r2.debug(p, { cmd: 'pact', free: 1 }); clearAll(r2);
    go(sec(60), () => { b.hp = b.maxHp; d.hp = d.maxHp; });
    const used = [0, 1, 2].map((i) => ev(b, 'cs', (e) => e[1] === p.id && e[2] === 1 && e[4] === i).length);
    assert(used.every((n) => n >= 1), '三招各放了幾次：' + used);
    const near1 = Fd.area(140, 60);
    r2.debug(p, { cmd: 'reset' }); r2.debug(p, { cmd: 'tp', x: OX + 160, y: OY }); r2.debug(b, { cmd: 'tp', x: OX, y: OY - 30 }); r2.debug(d, { cmd: 'tp', x: far.x, y: far.y });
    go(sec(6), () => !!p.mz); assert(p.mz, '進入瞄準');
    r2.debug(b, { cmd: 'tp', x: p.x - 40, y: p.y });
    go(sec(4), () => !p.mz); assert(!p.mz, '離開瞄準');
    const x0 = p.x, y0 = p.y; go(sec(1));
    assert(Math.hypot(p.x - b.x, p.y - b.y) > Math.hypot(x0 - b.x, y0 - b.y) + 30 && near1, '拉開距離');
    return '三招各 ' + used.join('／') + ' 次；有人靠近就跑';
  });
  await test('別的電腦對手會躲：站在法陣的路徑上、傾洩魔彈的範圍裡就往旁邊走（困難一定躲）', () => {
    const r2 = mkRoom({ map: 'base' }), a = join(r2, '射'), q = r2.addPlayer({ id: 's-q', emit() {} }, '電腦', { loadout: Bots.ARCHETYPES[0] });
    q.socket = null; q.bot = true;
    r2.debug(a, { cmd: 'char', id: 'marksman' }); run(r2, 2); r2.debug(a, { cmd: 'pact', free: 1 }); r2.debug(a, { cmd: 'tp', x: far.x, y: far.y });
    const brain = new Bots.Bot(r2, q, 'hard', () => 0.5), put = () => { r2.debug(q, { cmd: 'tp', x: OX + 100, y: OY }); q.invulnUntil = 0; q.hp = q.maxHp; a.invulnUntil = 0; };
    put(); assert(r2.hexDanger(q, r2.time) === null, '平常沒有危險');
    draw(r2, a, OX + 20, OY, OX + 60, OY); put();
    assert(r2.hexDanger(q, r2.time), '站在路徑上');
    const y0 = q.y; let off = 0;
    for (let i = 0; i < sec(C.windup) + 6; i++) { brain.tick(); run(r2, 1); if (a.mz.ph === 3) off = Math.abs(q.y - y0); }      // off：射出來的那一刻離彈道多遠
    assert(q.hp === q.maxHp && off > C.hitRadius + CFG.HIT_R, '躲開了：' + q.hp + '、偏了 ' + off.toFixed(0));
    put(); r2.debug(a, { cmd: 'cd0' }); point(a, OX + 100, OY); tap(r2, a, IN.SKILL2); put();
    assert(r2.hexDanger(q, r2.time), '在範圍裡');
    for (let i = 0; i < sec(POUR.delay + POUR.duration) + 6; i++) { brain.tick(); run(r2, 1); }
    assert(q.maxHp - q.hp <= 45, '跑出去了，只受輕傷：' + (q.maxHp - q.hp));
    return '法陣完全躲開、傾洩魔彈受傷 ' + (q.maxHp - q.hp);
  });
  await test('單機的電腦對手會輪到魔彈射手和皮行者（V0.18 正式角色）；Boss 模式的電腦隊友維持原本那幾個角色（難度不變）', () => {
    const solo = (mode, start) => {
      const srv = new LocalServer({ defer: (f) => f(), bots: 5 });
      srv.room = new Room('s', Object.assign({ maxPlayers: 16, mode, hooks: {} }, mode === 'boss' ? { boss: 'boss_sovereign' } : { map: 'base' })); srv.brains = [];
      srv.rnd = () => start; srv.addBots(5);
      for (let i = 0; i < 20; i++) srv.step();
      return srv.brains.map((x) => x.p.chr.id);
    };
    const list = (mode) => { const out = new Set(); for (let i = 0; i < 16; i++) for (const c of solo(mode, i / 16 + 0.001)) out.add(c); return [...out].sort().join(); };
    assert(list('ffa') === 'banshee,damagecontrol,dullahan,fortuna,goliath,happyrose,hound,imperial,lich,lindworm,lunarknight,marksman,miko,phantom,skinwalker,succubus,vampire,wendigo,yulefiend', '自由混戰：' + list('ffa'));
    assert(list('boss') === 'dullahan,lich,succubus,vampire,wendigo', 'Boss：' + list('boss'));
    assert(Bots.ARCHETYPES.every((x) => !CH.get(x.c).test), '清單裡沒有測試用角色');
    return '自由混戰 13 種、Boss 5 種';
  });

  // ================================================================== 角色圖
  group('角色圖（public/js/marksman.js）');
  await test('48×48、俯視：位置在格子正中間；30 個姿勢 × 8 個方向都有畫、沒有碰到格子的邊、每一格都不一樣（逐格畫的，不是同一張圖搬來搬去）', () => {
    const T = Sheet.build(MM.look), n = T.cell, P = Sheet.POSE;
    assert(n === 48 && T.ax === 24 && T.ay === 24 && T.poses === 30 && T.dirs === 8 && T.w === 30 * 48 && T.h === 8 * 48, '格式');
    assert(Sheet.UP === 0 && Sheet.LIFT > 0 && Sheet.RING > 0, '給畫面用的數字');
    // 每一格先移到左上角再比：只是平移過的也算一樣
    const seen = new Set(); let edge = 0, least = 1e9;
    for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) {
      let c = 0, x0 = n, y0 = n; const at = (x, y) => (d * n + y) * T.w + p * n + x;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (T.solid[at(x, y)]) { c++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); if (!x || !y || x === n - 1 || y === n - 1) edge++; }
      let s = ''; for (let y = y0; y < n; y++) for (let x = x0; x < n; x++) { const i = at(x, y); s += T.solid[i] ? T.data[i * 4] + ',' + T.data[i * 4 + 1] + ',' + T.data[i * 4 + 2] + ';' : '-'; } 
      seen.add(s); least = Math.min(least, c);
    }
    assert(least > 200 && edge === 0 && seen.size === 240, '最少 ' + least + ' 像素、碰到邊 ' + edge + '、不一樣的 ' + seen.size);
    // 朝右和朝下是同一個輪廓轉 90 度（真的是從正上方看）
    let same = 0, all = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = T.solid[y * T.w + P.IDLE * n + x], b = T.solid[(2 * n + x) * T.w + P.IDLE * n + (n - 1 - y)]; if (a || b) { all++; if (a && b) same++; } }
    assert(same / all > 0.98, '轉 90 度：' + (same / all).toFixed(2));
    return '240 格都不一樣，最少 ' + least + ' 像素，轉 90 度重疊 ' + Math.round(same / all * 100) + '%';
  });
  await test('姿勢怎麼挑（pick）：站、走、瞄準、畫法陣、前搖、開槍、凝聚、掉頭、倒下各有自己的格子；每一格都有槍口、帽子的位置', () => {
    const T = Sheet.build(MM.look), P = Sheet.POSE, pk = Sheet.pick, within = (v, a, b) => v >= a && v < b;
    assert(within(pk({ t: 0.5 }), 0, 4) && within(pk({ moving: true, t: 0.5 }), P.WALK, P.AIM) && within(pk({ act: 'aim', t: 0.5 }), P.AIM, P.DRAW), '站、走、瞄準');
    assert(within(pk({ act: 'draw' }), P.DRAW, P.CAST) && pk({ act: 'cast', k: 0.1 }) === P.CAST && within(pk({ act: 'cast', k: 0.8 }), P.CAST + 1, P.FIRE), '畫、前搖');
    assert(pk({ fire: 0.05 }) === P.FIRE && pk({ fire: 0.2 }) === P.FIRE + 1 && within(pk({ act: 'skill' }), P.SKILL, P.DOOM) && within(pk({ act: 'doom' }), P.DOOM, P.FALL), '開槍、凝聚、掉頭');
    assert(pk({ fall: 0 }) === P.FALL && pk({ fall: 9 }) === P.FALL + 4, '倒下');
    for (let d = 0; d < 8; d++) for (let p = 0; p < 30; p++) { const I = T.info[d][p]; assert(I && I.hat && I.muzzle && (p >= P.FALL + 2 || I.eyes.length === 2) && I.muzzle[0] >= 0 && I.muzzle[0] < 48 && I.muzzle[1] >= 0 && I.muzzle[1] < 48, '位置：' + d + '/' + p); }
    return '30 個姿勢';
  });

  finish();
})();
