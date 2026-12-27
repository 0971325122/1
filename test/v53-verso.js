'use strict';
/*
 * PIXEL ARENA - 女妖更新（V0.53）的驗收測試
 *
 * 使用者指定只測這四件事：6、10 層的變化、同一格共用冷卻、「扭曲現實的曲調」三種結果的機率、死亡後切回第一組。
 * 做法和 test/v51-banshee.js 一樣：直接在這個行程裡開房間，不開網路連線。
 *
 *   執行： npm run test:verso        VS_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const test = (n, f) => (process.env.VS_ONLY && n.indexOf(process.env.VS_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index;
const BS = CH.get('banshee'), DIRGE = WEAPONS[WI.dirge], [CON, LAM, KEE] = BS.sets.list[0].skills, [ECHO, TUNE, SONG] = BS.sets.list[1].skills;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3;

CH.define({ id: 't_tank53', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const OPEN = require('../shared/map.js').create({ id: 't_open53', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); h.fill(36, 6, 37, 12, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open53 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'ffa' }, opts || {})); r.map = OPEN; r.setupMap(); return r; }
function join(room, name, id) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (id) as(room, p, id);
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
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const bs = (room, p, d) => room.debug(p, Object.assign({ cmd: 'banshee' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 400, OY = 420;

(async () => {
  console.log('PIXEL ARENA 女妖更新（V0.53）驗收');
  const room = mkRoom(), A = join(room, '女妖', 'banshee'), X = join(room, '甲', 't_tank53'), Y = join(room, '乙', 't_tank53'), Z = join(room, '丙', 't_tank53');
  function set(pos, o) {
    room.bullets.length = 0; room.corpses.length = 0; room.mothSweep();
    const far = [[OX + 60, OY], [OX, OY - 300], [OX - 300, OY]]; [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; place(room, p, q[0], q[1], Math.PI); });
    place(room, A, OX, OY, 0); A.in.d = 60; bs(room, A, Object.assign({ clear: 1 }, o || {})); run(room, 1);
    for (const p of [A, X, Y, Z]) p.evs.length = 0;
  }
  const moth = (p) => S(room, p).moth || { l: 0, d: 0 }, cd = (k) => Math.max(0, A.ccd[k.cdUid] - room.time), X1 = IN.SWAP;
  const shoot = (n) => { for (let i = 0; i < (n || 1); i++) { A.in.bits |= IN.FIRE; run(room, 1); A.in.bits = 0; run(room, sec(0.8)); } };
  const flip = () => { room.debug(A, { cmd: 'cd0' }); run(room, sec(0.4)); tap(room, A, X1); };
  run(room, 2);

  group('6 層「無人聽聞的悲歌」');
  await test('技能範圍 +20%、技能附一種負面效果照舊；攻速還沒變、按 X 換不過去，提示還差幾層', () => {
    set([[OX + 60, OY]], { tears: 6 }); A.in.d = 60; tap(room, A, Q); run(room, 10); assert(ev(A, 'vcd')[0][4] === 72 && ev(X, 'vmi').length === 1 && ev(X, 'vmi')[0].length === 5 && ev(X, 'vmi')[0][4] === 2, 'Q ' + JSON.stringify(ev(X, 'vmi')));
    near(room.attackCd(A, DIRGE), 0.5, 1e-9, '攻速'); tap(room, A, X1); assert(A.gi === 0 && ev(A, 'stl').length === 1 && ev(A, 'stl')[0][3] === 4, '提示 ' + JSON.stringify(ev(A, 'stl')));
  });
  await test('直接命中：完整傷害；35 px 內其他人 60%；每個人各 2 種不同的負面效果、1 秒；蝴蝶只在直接命中的人身上；5 層沒有', () => {
    set([[OX + 60, OY], [OX + 60, OY + 30], [OX + 60, OY + 62]], { tears: 5 }); shoot(1); assert(Y.hp === Y.maxHp && !ev(X, 'vmi').length && !ev(A, 'vsp').length, '5 層就炸了');
    for (let i = 0; i < 30; i++) {
      set([[OX + 60, OY], [OX + 60, OY + 30], [OX + 60, OY + 62]], { tears: 6 }); A.in.bits = IN.FIRE; run(room, 1); A.in.bits = 0; run(room, 14); const hit = (p) => ev(A, 'hit', (e) => e[1] === p.id && e[7] === WI.dirge).map((e) => e[3]).join();
      assert(hit(X) === '10' && hit(Y) === '6' && hit(Z) === '', [hit(X), hit(Y), hit(Z)].join('|')); assert(moth(X).l === 1 && !S(room, Y).moth, '蝴蝶');
      for (const p of [X, Y]) { const v = ev(p, 'vmi', (e) => e[1] === p.id); assert(v.length === 1 && v[0][4] === 1 && v[0].length === 6 && v[0][3] !== v[0][5], '負面效果 ' + JSON.stringify(v)); }
    }
  });
  await test('撞牆、飛到最遠也會炸；隔著牆炸不到', () => {
    const wx = 36 * 16; set([[wx - 6, 9 * 16 + 24], [wx + 48, 9 * 16]], { tears: 6 }); place(room, A, 30 * 16, 9 * 16, 0); bs(room, A, { tears: 6 }); shoot(1); assert(X.hp < X.maxHp && ev(A, 'vsp').length === 1, '撞牆沒炸到 ' + JSON.stringify(ev(A, 'vsp'))); assert(Y.hp === Y.maxHp, '穿牆');
    set([[OX + 310, OY + 32]], { tears: 6 }); shoot(1); run(room, sec(0.6)); const v = ev(A, 'vsp'); assert(v.length === 1 && Math.abs(v[0][2] - (OX + 310)) <= 6, '最遠 ' + JSON.stringify(v)); assert(X.maxHp - X.hp >= 6, '最遠沒炸到');
  });

  group('10 層「輓歌」');
  await test('攻速 +25%：0.4 秒一發；濺射照 6 層的；第一組的 C 變成無盡悲嘆', () => {
    set([[OX, OY - 200]], { tears: 10 }); A.in.bits = IN.FIRE; run(room, sec(4) + 1); A.in.bits = 0; const n = ev(A, 'shot').length; assert(n === 11 || n === 10, '4 秒 ' + n + ' 發'); near(room.attackCd(A, DIRGE), 0.4, 1e-9, '間隔');
    set(null, { tears: 10 }); shoot(1); assert(ev(X, 'vmi').length === 1 && ev(X, 'vmi')[0].length === 6, '負面效果 ' + JSON.stringify(ev(X, 'vmi')));
    set(null, { tears: 10 }); assert(A.gi === 0, '第一組'); tap(room, A, C); assert(S(room, A).keen && S(room, A).keen.ph === 1 && S(room, A).keen.kind === 'keening', '無盡悲嘆');
  });
  await test('按 X 換第二組：異界的迴響（180 px、穿牆、混亂 2 秒、暈眩 0.8 秒、不看減半、沒有傷害、神父免疫）', () => {
    set([[OX + 170, OY], [OX + 215, OY]], { tears: 10 }); flip(); assert(A.gi === 1 && ev(A, 'st').length === 1, '沒換'); as(room, X, 'wendigo'); place(room, X, OX + 170, OY, 0); A.in.bits = Q; run(room, 1); A.in.bits = 0;
    near(X.fear.until - room.time, 2, 0.05, '混亂'); near(X.stunUntil - room.time, 0.8, 0.05, '暈眩'); assert(X.hp === X.maxHp, '有傷害'); assert(!Y.fear, '範圍外'); as(room, X, 't_tank53');
    set([[38.8 * 16, 9 * 16]], { tears: 10 }); place(room, A, 34 * 16, 9 * 16, 0); bs(room, A, { tears: 10 }); flip(); tap(room, A, Q); assert(X.fear, '沒有穿牆');
    set([[OX + 60, OY]], { tears: 10 }); as(room, X, 'priest'); place(room, X, OX + 60, OY, 0); flip(); tap(room, A, Q); assert(!X.fear && !(X.stunUntil > room.time) && !S(room, X).grief, '神父'); as(room, X, 't_tank53');
  });
  await test('沉默的旋律：0.6 秒後 200 px、穿牆、最大生命 30% 的固定傷害（Boss 最多 120）、耳鳴 3 秒；吟唱中被控制會中斷', () => {
    set([[OX + 190, OY], [OX + 230, OY]], { tears: 10 }); flip(); X.armor = 50; tap(room, A, C); assert(S(room, A).keen.kind === 'stillsong' && X.snap.me.bx && X.snap.me.bx[4] > 0 && !(Y.snap.me.bx && Y.snap.me.bx[4]), '沉默的範圍'); assert(X.hp === X.maxHp, '太早'); run(room, sec(0.6));
    assert(X.maxHp - X.hp === 270 && X.armor === 50, '傷害 ' + (X.maxHp - X.hp) + '、護甲 ' + X.armor); assert(Y.hp === Y.maxHp, '範圍外'); near(S(room, X).ring, 3, 0.2, '耳鳴'); near(cd(SONG), 40, 0.3, '冷卻');
    set([[OX + 100, OY]], { tears: 10 }); flip(); X.bo = { fake: 1 }; const boss = room.boss; tap(room, A, C); run(room, sec(0.6)); const d = X.maxHp - X.hp; X.bo = null; room.boss = boss; assert(d === 120, 'Boss ' + d);
    set([[OX + 100, OY]], { tears: 10 }); flip(); tap(room, A, C); A.stunUntil = room.time + 0.3; run(room, sec(0.8)); assert(X.hp === X.maxHp && cd(SONG) < 3.1 && ev(A, 'cs', (e) => e[2] === 4).length === 1, '沒中斷');
  });

  group('同一格共用冷卻');
  await test('用了哪一招就照哪一招的時間：Q 8／18、E 12／14、C 35／40 秒，換組不會重置', () => {
    assert([CON, LAM, KEE].every((k, i) => k.cdUid === [ECHO, TUNE, SONG][i].cdUid) && BS.sets.shared, '不是同一格');
    [[Q, CON, ECHO, 8, 18], [E, LAM, TUNE, 12, 14], [C, KEE, SONG, 35, 40]].forEach(([bit, a, b, ta, tb], i) => {
      set(null, { tears: 10 }); bs(room, A, { truth: 1 }); tap(room, A, bit); near(cd(a), ta, 0.3, a.name); if (i === 2) { A.stunUntil = room.time + 0.1; run(room, 5); } const left = cd(a); tap(room, A, X1); assert(A.gi === 1, '換組'); assert(cd(b) > left - 0.5 && A.snap.me.cds[i] > 1, '換組之後重置了'); const n = ev(A, 'cs').length; tap(room, A, bit); assert(ev(A, 'cs').length === n, b.name + ' 還在冷卻就放出來了');
      set(null, { tears: 10 }); flip(); bs(room, A, { truth: 1 }); tap(room, A, bit); if (i === 2) run(room, sec(0.65)); near(cd(b), tb, 0.8, b.name); run(room, sec(0.4)); tap(room, A, X1); assert(A.gi === 0, '換回來'); const m = ev(A, 'cs').length; tap(room, A, bit); assert(ev(A, 'cs').length === m, a.name + ' 還在冷卻就放出來了');
    });
  });

  group('扭曲現實的曲調');
  await test('三種結果機率相同（9000 次）；正面效果 2 或 3 種、六種都抽得到', () => {
    set(null, { tears: 10 }); flip(); const n = [0, 0, 0], size = {}, kind = [0, 0, 0, 0, 0, 0], N = 9000;
    for (let i = 0; i < N; i++) { A.ccd.fill(0); A.hym = null; A.absn = 0; A.wuUntil = 0; room.events.length = 0; room.startCharSkill(A, 1, TUNE, room.time); const e = room.events.find((v) => v[0] === 'cs'); n[e[3]]++; if (e[3] === 2) { let c = 0; for (let b = 0; b < 6; b++) if (A.hym.m & (1 << b)) { c++; kind[b]++; } size[c] = (size[c] || 0) + 1; } }
    room.events.length = 0; const sd = Math.sqrt(N * (1 / 3) * (2 / 3)); for (const v of n) assert(Math.abs(v - N / 3) < 4.5 * sd, n.join('／')); assert(Object.keys(size).join() === '2,3' && kind.every((v) => v > 900), JSON.stringify([size, kind])); return n.map((v) => (v / N * 100).toFixed(1) + '%').join('／');
  });
  await test('「從未唱過」：冷卻中的隨機一個歸零（包括這一招）', () => {
    set(null, { tears: 10 }); flip(); const got = [0, 0, 0]; for (let i = 0; i < 600; i++) { for (const k of [ECHO, SONG]) A.ccd[k.cdUid] = room.time + 10; A.ccd[TUNE.cdUid] = 0; A.truth = 0; room.startCharSkill(A, 1, TUNE, room.time); const z = [ECHO, TUNE, SONG].map((k) => A.ccd[k.cdUid] <= room.time); assert(z.filter(Boolean).length === 1, '歸零了 ' + z); got[z.indexOf(true)]++; }
    assert(got.every((v) => v > 140), got.join()); A.ccd.fill(0); A.truth = 0; room.startCharSkill(A, 1, TUNE, room.time); assert(A.ccd[TUNE.cdUid] === 0, '其他都好了：歸零的是自己'); room.events.length = 0; return got.join('／');
  });
  await test('「我不在此處」：3 秒打不到、不受控制，照樣能攻擊；「你們會活著」：加成的數字', () => {
    set([[OX + 60, OY]], { tears: 10 }); flip(); bs(room, A, { truth: 1 }); tap(room, A, E); const h = A.hp; room.damage(A, X, 50, { kind: 'skill', w: 0, dir: 0, x: A.x, y: A.y }); room.applyFear(A, X, { duration: 2, taken: 1.3 }, 1, room.time); room.applyVex(A, 0.5, 2, room.time); assert(A.hp === h && !A.fear && !A.vex, '擋不住'); shoot(1); assert(X.hp < X.maxHp, '不能攻擊'); run(room, sec(2.3)); assert(S(room, A).absent === 0, '太久'); room.damage(A, X, 5, { kind: 'skill', w: 0, dir: 0, x: A.x, y: A.y, nocrit: true }); assert(A.hp < h, '結束後打得到');
    set(null, { tears: 10 }); const c0 = room.attackCd(A, DIRGE), m0 = room.lureMove(A); bs(room, A, { hymn: 31 }); near(c0 / room.attackCd(A, DIRGE), 1.2, 1e-9, '攻速'); near(room.lureMove(A) / m0, 1.2, 1e-9, '移速'); A.hp = 40; room.damage(X, A, 100, { kind: 'skill', w: 0, dir: 0, x: 0, y: 0, nocrit: true }); assert(X.maxHp - X.hp === 115, '傷害 ' + (X.maxHp - X.hp)); room.damage(A, X, 10, { kind: 'skill', w: 0, dir: 0, x: 0, y: 0, nocrit: true }); assert(A.hp === 32, '減傷 ' + A.hp); run(room, sec(2)); assert(A.hp === 42, '每秒 5：' + A.hp); run(room, sec(3.2)); assert(!S(room, A).hymn, '沒結束');
  });

  group('死亡之後');
  await test('淚水掉到 10 層以下，自動切回第一組；重生後按 X 換不過去', () => {
    set(null, { tears: 10 }); flip(); assert(A.gi === 1 && A.cs[0] === ECHO, '換過去'); A.evs.length = 0; room.kill(A, null, { w: 0 }); assert(A.tr === 5 && A.gi === 0 && A.cs[0] === CON && A.cs[1] === LAM && A.cs[2] === KEE, '死亡後 ' + A.tr + ' 層、第 ' + A.gi + ' 組'); A.respawnAt = 0; run(room, 2); assert(A.alive && A.gi === 0, '重生'); assert(CH.setOfBits(BS, A.snap.p.find((r) => r[0] === A.id)[8]) === 0, '快照'); tap(room, A, X1); assert(A.gi === 0 && ev(A, 'stl').slice(-1)[0][3] === 5, '提示還要 5 層');
  });

  finish();
})();
