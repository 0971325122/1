'use strict';
/*
 * PIXEL ARENA - 正式角色「樂團指揮」（V0.47）的測試
 *
 * 和 test/v43-phantom.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 角色圖直接載入 public/js/maestro.js 檢查；樂曲只檢查樂譜（public/js/score.js 在 Node 也能載入）。
 *
 *   執行： npm run test:conductor        CON_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js');
const Maestro = require('../server/maestro.js'), { Room } = require('../server/room.js');
const test = (n, f) => (process.env.CON_ONLY && n.indexOf(process.env.CON_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index;
const CO = CH.get('conductor'), BAT = WEAPONS[WI.baton], [ADA, MOD, PRE] = CO.skills, POD = CO.aux, DC = CO.ult;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, V = IN.CSKILL, R = IN.ULT, DT = 1 / CFG.TICK_RATE;

CH.define({ id: 't_tank45', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'], skills: [{ kind: 'buff', name: '測試', cooldown: 10, duration: 1 }] });
CH.define({ id: 't_gun45', name: '測試槍', stats: { hp: 900 }, weapons: ['rifle'] });
const OPEN = require('../shared/map.js').create({ id: 't_open45', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open45 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 8, map: 'base', mode: 'ffa' }, opts || {})); r.map = OPEN; r.setupMap(); return r; }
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
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.past = null;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const mae = (room, p, d) => room.debug(p, Object.assign({ cmd: 'maestro' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 400, OY = 320;
const hurt = (room, v, a, n, o) => { const hp = v.hp; room.damage(v, a, n, Object.assign({ kind: 'bullet', w: WI.baton, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {})); return hp - v.hp; };

(async () => {
  console.log('PIXEL ARENA 正式角色「樂團指揮」測試');
  // 兩隊：A 指揮、B 隊友；X、Y 敵人
  const room = mkRoom({ mode: 'clash' }); const A = join(room, '指揮', 'conductor'); room.debug(A, { cmd: 'clash', bots: 0 });
  const B = join(room, '隊友', 't_tank45'), X = join(room, '甲', 't_tank45'), Y = join(room, '乙', 'conductor');
  for (const [p, t] of [[A, 0], [B, 0], [X, 1], [Y, 1]]) room.debug(p, { cmd: 'clash', team: t });
  function set() {
    room.bullets.length = 0; room.grenades.length = 0;
    place(room, A, OX, OY, 0); place(room, B, OX - 60, OY, 0); place(room, X, OX + 80, OY, Math.PI); place(room, Y, OX, OY + 200, 0);
    for (const p of [A, B, X, Y]) { mae(room, p, { clear: 1 }); p.bits = 0; } run(room, 1); for (const p of [A, B, X, Y]) p.evs.length = 0;
  }
  const up = () => { mae(room, A, { up: 1 }); run(room, 1); };
  const song = (n, p) => { mae(room, p || A, { song: n }); run(room, 1); };
  run(room, 2);

  group('設定檔');
  await test('數值照需求：生命 110、指揮棒、指揮台、三個樂章、從頭再奏', () => {
    assert(!CO.test && !CO.npc && CH.allowed('conductor', false) && CH.visible(false).some((c) => c.id === 'conductor'), '不是正式角色');
    assert(CO.stats.hp === 110 && CO.stats.speed === 80 && CO.weapons.join() === 'baton', '生命、移速、武器');
    assert(BAT.damage === 8 && BAT.cooldown === 0.7 && BAT.range === 180 && BAT.wave.lag === 0.1 && BAT.wave.time === 1.5, '指揮棒');
    assert(POD.kind === 'podium' && POD.rise === 5 && POD.hp === 500 && POD.cooldown === 12 && POD.stun === 1.5 && POD.broken === 30 && POD.solo === 0.5, '指揮台');
    assert(ADA.duration === 10 && ADA.cooldown === 20 && ADA.heal === 4 && ADA.taken === 0.15 && ADA.slow === 0.1 && ADA.lag === 0.1, 'Q');
    assert(MOD.duration === 10 && MOD.cooldown === 20 && MOD.beat === 0.8 && MOD.window === 0.12 && MOD.bonus === 0.3 && MOD.cut === 0.3 && MOD.ping === 2, 'E');
    assert(PRE.duration === 8 && PRE.fullDuration === 12 && PRE.cooldown === 35 && PRE.move === 0.2 && PRE.haste === 0.2 && PRE.dealt === 0.1 && PRE.delay === 0.3 && PRE.drag === 0.3 && PRE.low === 0.3 && PRE.weary === 0.1 && PRE.wearyTime === 3, 'C');
    assert(DC.cooldown === 120 && DC.cast === 1.5 && DC.back === 8 && DC.revive === 0.3, 'R');
    assert(ST.BAD.some((b) => b.key === 'lag') && ST.BAD.some((b) => b.key === 'wry'), '分類表');
  });
  await test('指揮棒：8 傷害、0.7 秒一下、180 px 到底、打中的人攻速 −10% 一秒半', () => {
    set(); const hp = X.hp; A.in.bits = IN.FIRE; let shots = 0; run(room, sec(2.15)); A.in.bits = 0; run(room, 12); shots = ev(A, 'shot').length;
    assert(shots === 4 && hp - X.hp === 32, shots + ' 發、' + (hp - X.hp)); near(room.attackCd(X, WEAPONS[X.w]), WEAPONS[X.w].cooldown / 0.9, 1e-6, '攻擊間隔');
    assert(X.snap.me.lg > 0, 'HUD'); run(room, sec(1.6)); near(room.attackCd(X, WEAPONS[X.w]), WEAPONS[X.w].cooldown, 1e-6, '過了還在');
    set(); room.debug(X, { cmd: 'tp', x: OX + 200, y: OY }); tap(room, A, IN.FIRE, 1); run(room, 30); assert(X.hp === X.maxHp, '超過射程還打得到');
  });

  group('指揮台');
  await test('V：升起 5 秒，不能走；升到最高才能演奏；再按一次下台，冷卻 12 秒', () => {
    set(); tap(room, A, V); assert(A.pod && A.pod.ph === 0, '沒有升起'); const x = A.x; A.in.bits = IN.RIGHT; run(room, 20); assert(A.x === x, '升起中走得動'); A.in.bits = 0;
    tap(room, A, Q); assert(!A.play && ev(A, 'cs', (e) => e[2] === 0).length === 1 && A.ccd[0] === 0, '還沒升好就能演奏');
    while (room.time < A.pod.t0 + 4.9) run(room, 1); assert(A.pod.ph === 0, '太早升好'); run(room, 5); assert(A.pod.ph === 1 && A.pod.hp === 500, '沒有升好 ' + A.pod.hp);
    A.in.bits = IN.LEFT; run(room, 10); assert(A.x === x, '台上走得動'); A.in.bits = 0; tap(room, A, Q); assert(A.play && A.play.kind === 'adagio', '不能演奏');
    tap(room, A, V); assert(!A.pod && !A.play, '沒有下台'); near(A.ccd[POD.cdUid] - room.time, 12, 0.2, '冷卻'); A.in.bits = IN.RIGHT; run(room, 10); assert(A.x > x, '下台後走不動'); A.in.bits = 0; run(room, 5);
    tap(room, A, V); assert(!A.pod, '冷卻中升得起來');
  });
  await test('台子替他承受所有傷害；處決也只打碎台子；碎掉：演奏中斷、暈眩 1.5 秒、30 秒後才能再升', () => {
    set(); up(); song(1); const hp = A.hp; hurt(room, A, X, 200); assert(A.hp === hp && Math.round(A.pod.hp) === 330, '台子 ' + (A.pod && A.pod.hp));      // 慢板：−15%
    hurt(room, A, X, 100, { pure: true }); assert(A.hp === hp && Math.round(A.pod.hp) === 230, '固定傷害');
    hurt(room, A, X, 9999); assert(!A.pod && A.hp === hp && !A.play, '打穿的那一下傷到他'); near(A.stunUntil - room.time, 1.5, 0.05, '暈眩'); near(A.ccd[POD.cdUid] - room.time, 30, 0.05, '冷卻');
    run(room, 1); assert(ev(X, 'opd', (e) => e[2] === 4).length === 1 && ev(B, 'ome').length === 1, '事件');
    set(); up(); room.eraseKill(A, X, WI.baton); assert(A.alive && !A.pod, '永久刪除'); set(); up(); room.kill(A, X, { w: 0, dir: 0 }); assert(A.alive && !A.pod, '處決');
  });
  await test('在台上不受任何負面狀態影響、推不動、抓不到', () => {
    set(); up(); hurt(room, A, X, 5, { kb: 800, stun: 2 }); room.applyFear(A, X, { duration: 3, taken: 1.3 }, 1, room.time); room.applyDim(A, X, { duration: 3, slow: 0.4, sight: 80 }, 1, room.time); room.applyMute(A, X, 3, room.time); room.applyVex(A, 0.5, 3, room.time); A.flashUntil = room.time + 3; A.kvx = 500;
    run(room, 2); assert(A.x === OX && A.y === OY, '被推走'); assert(!A.fear && !A.dim && !A.mute && !A.vex && A.stunUntil <= room.time && A.flashUntil <= room.time, '負面狀態還在'); tap(room, A, Q); assert(A.play, '放不出樂章');
    assert(room.steadfast(A)); X.aim = Math.PI; assert(room.findGrabTarget(X, { range: 200, arc: 40 }, 0).target !== A, '抓得到'); room.endPod(A, room.time, 3); A.invulnUntil = 0; assert(room.findGrabTarget(X, { range: 200, arc: 40 }, 0).target === A, '下台之後應該抓得到');
  });
  await test('升好的台子全場都收得到位置；升起中只有自己人和附近的敵人', () => {
    set(); room.debug(Y, { cmd: 'tp', x: OX + 500, y: OY }); room.debug(X, { cmd: 'tp', x: OX + 540, y: OY + 200 }); const R0 = CFG.EVENT_RANGE; CFG.EVENT_RANGE = 300; tap(room, A, V);
    assert(B.snap.pd && B.snap.pd[0][0] === A.id && !X.snap.pd, '升起中洩漏'); mae(room, A, { up: 1 }); run(room, 1); CFG.EVENT_RANGE = R0; assert(X.snap.pd && X.snap.pd[0][1] === A.x && X.snap.pd[0][3] === 1, '敵人不知道');
    assert(B.snap.me.mp === undefined && A.snap.me.mp[0] === 1, '自己的 HUD');
  });

  group('樂章');
  await test('慢板：我方每秒回 4、受傷 −15%；敵方移速、攻速 −10%；看得到全場的生命', () => {
    set(); up(); B.hp = 500; A.hp = 50; X.hp = 500; tap(room, A, Q); const b = B.hp, a = A.hp; run(room, sec(5)); near(B.hp - b, 20, 1, '隊友回復'); near(A.hp - a, 20, 1, '自己回復'); assert(X.hp === 500, '敵人也回復');
    assert(hurt(room, B, X, 100) === 85, '減傷'); near(room.slowOf(X), 0.9, 1e-9, '移速'); near(room.attackCd(X, WEAPONS[X.w]), WEAPONS[X.w].cooldown / 0.9, 1e-6, '攻速'); assert(room.slowOf(B) === 1 && room.slowOf(Y) === 0.9, '對象');
    run(room, 1); assert(B.snap.vi.length === 4 && B.snap.vi.find((r) => r[0] === X.id)[1] === X.hp && B.snap.vi.find((r) => r[0] === X.id)[3] === 1 && !X.snap.vi, '情報'); assert(X.snap.me.cm === 0.9 && X.snap.me.se[0] === 1 && B.snap.me.sg[0] === 1, 'HUD');
    run(room, sec(5)); assert(!A.play && room.slowOf(X) === 1 && !B.snap.vi, '10 秒後沒有結束');
  });
  await test('中板：拍子前後 0.12 秒命中傷害 +30%、冷卻 −0.3（一拍一次）；不在拍子上沒有', () => {
    set(); up(); song(2); const t0 = A.play.t0, to = (t) => { while (room.time < t - 1e-6) run(room, 1); };
    to(t0 + 1.6); B.ccd[0] = room.time + 9; let c = B.ccd[0]; assert(hurt(room, X, B, 100) === 130, '拍子上'); near(c - B.ccd[0], 0.3, 1e-6, '冷卻'); hurt(room, X, B, 100); near(c - B.ccd[0], 0.3, 1e-6, '同一拍減兩次');
    to(t0 + 1.6 + 0.1); assert(hurt(room, X, B, 100) === 130, '0.1 秒'); to(t0 + 1.6 + 0.1667); assert(hurt(room, X, B, 100) === 100, '0.17 秒'); to(t0 + 2.4 - 0.1); assert(hurt(room, X, B, 100) === 130, '提早 0.1 秒');
    c = B.ccd[0]; assert(hurt(room, X, B, 10, { nocombo: true }) === 10 && B.ccd[0] === c, '持續傷害也算'); assert(hurt(room, B, X, 100) === 100, '敵人也有'); run(room, 1); assert(ev(B, 'obt').length === 4, '事件 ' + ev(B, 'obt').length);
  });
  await test('中板的情報：每 2 秒報一次全部敵人的位置和大招；只送給我方', () => {
    set(); up(); Y.ccd[DC.cdUid] = room.time + 50; song(2); run(room, sec(6.1)); const l = ev(B, 'opg'); assert(l.length === 4 && !ev(X, 'opg').length, l.length + ' 次');
    assert(l[0][2].length === 2 && l[0][2].find((r) => r[0] === Y.id)[3] === 0, '大招'); Y.ccd[DC.cdUid] = 0; run(room, sec(2)); assert(ev(B, 'opg').pop()[2].find((r) => r[0] === Y.id)[3] === 1, '大招好了'); assert(X.snap.me.se[0] === 2, '敵人知道自己被干擾');
  });
  await test('急板：我方移速、攻速 +20%、傷害 +10%；敵方技能多 0.3 秒前搖、冷卻慢 30%；殘血的敵人看得到；結束後我方變慢 3 秒', () => {
    set(); up(); X.ccd[0] = 0; X.hp = 200; song(3); near(room.lureMove(B), 1.2, 1e-9, '移速'); near(room.attackCd(B, WEAPONS[B.w]), WEAPONS[B.w].cooldown / 1.2, 1e-6, '攻速'); assert(hurt(room, Y, B, 50) === 55, '傷害');
    run(room, 1); assert(B.snap.lo.length === 1 && B.snap.lo[0][0] === X.id && !X.snap.lo, '殘血的情報');
    X.in.bits = Q; const n = run(room, 40, () => !!X.buff); X.in.bits = 0; assert(n >= sec(0.3) && n <= sec(0.3) + 2, '前搖 ' + n); assert(ev(X, 'ohs').length === 1, '提示');
    X.ccd[0] = room.time + 6; const t = room.time; run(room, sec(1)); near(X.ccd[0] - t, 6.3, 0.02, '冷卻'); B.ccd[0] = room.time + 6; const c = B.ccd[0]; run(room, 10); assert(B.ccd[0] === c, '我方也變慢');
    mae(room, A, { left: 0 }); run(room, 2); assert(!A.play && Math.abs(room.lureMove(B) - 0.9) < 1e-9 && room.lureMove(X) === 1 && B.snap.me.wy[1] === 10, '疲倦 ' + room.lureMove(B)); run(room, sec(3)); assert(room.lureMove(B) === 1, '3 秒後');
  });
  await test('一次一首：新的取代舊的；完整演出 Q → E → C：急板 12 秒、結束沒有變慢；順序不對、中斷就沒有', () => {
    set(); up(); tap(room, A, Q); run(room, sec(2)); tap(room, A, E); assert(A.play.kind === 'moderato' && ev(B, 'ome', (e) => e[3] === 1).length === 1 && S(room, A).mvStep === 2, '取代');
    run(room, sec(2)); tap(room, A, C); assert(A.play.full, '不是完整演出'); near(A.play.until - A.play.t0, 12, 1e-6, '12 秒'); assert(B.snap.pd[0][10] === 1); mae(room, A, { left: 0 }); run(room, 2); assert(room.lureMove(B) === 1 && !B.wry, '結束變慢');
    set(); up(); song(1); mae(room, A, { left: 0 }); run(room, sec(0.8)); tap(room, A, E); assert(S(room, A).mvStep === 2, '結束後一秒內接上不算');
    set(); up(); song(1); mae(room, A, { left: 0 }); run(room, sec(1.2)); song(2); song(3); assert(!A.play.full, '隔太久也算'); set(); up(); song(1); song(3); assert(!A.play.full, '跳過中板也算'); set(); up(); song(2); song(1); song(3); assert(!A.play.full, '順序不對也算');
  });
  await test('敵我可以同時演奏；同隊兩名指揮：後面的取代前面的，效果不疊加', () => {
    set(); up(); mae(room, Y, { up: 1 }); song(1); song(3, Y); assert(A.play && Y.play && B.sgF.k.kind === 'adagio' && B.sgE.k.kind === 'presto' && X.sgF.k.kind === 'presto' && X.sgE.k.kind === 'adagio', '同時'); assert(!A.sgE, '台上的人受影響');
    room.debug(Y, { cmd: 'clash', team: 0 }); song(1, Y); assert(!A.play && Y.play && ev(A, 'ome', (e) => e[3] === 3).length === 1, '同隊取代'); B.hp = 500; const h = B.hp; run(room, sec(3)); near(B.hp - h, 12, 1, '疊加了'); room.debug(Y, { cmd: 'clash', team: 1 });
  });

  group('從頭再奏');
  await test('舉棒 1.5 秒，隊友回到 8 秒前的位置和生命；敵人不受影響；指揮台降下', () => {
    set(); up(); run(room, sec(1)); const bx = B.x, by = B.y, bh = B.hp; run(room, sec(7)); B.hp = 300; X.hp = 300; room.debug(B, { cmd: 'tp', x: OX - 200, y: OY + 100 }); room.debug(X, { cmd: 'tp', x: OX + 150, y: OY }); const xx = X.x;
    tap(room, A, R); assert(A.dc && B.snap.pd[0][11] > 1, '沒有舉棒'); A.in.bits = IN.FIRE; run(room, 20); A.in.bits = 0; assert(!ev(A, 'shot').length, '舉棒的時候還能普攻'); run(room, sec(1.5) - 22); assert(Math.abs(B.x - bx) < 1 && Math.abs(B.y - by) < 1 && B.hp === bh, '隊友 ' + [B.x, B.y, B.hp]);
    assert(X.hp === 300 && X.x === xx, '敵人也回去了'); assert(!A.pod, '沒有降下'); near(A.ccd[DC.cdUid] - room.time, 120, 0.2, '冷卻'); near(A.ccd[POD.cdUid] - room.time, 12, 0.2, '指揮台冷卻');
  });
  await test('8 秒內倒下的隊友復活，生命三成；更早倒下的、被永久刪除的救不回來', () => {
    const go = (wait, o) => { set(); up(); run(room, sec(3)); room.kill(B, X, Object.assign({ w: 0, dir: 0 }, o || {})); B.respawnAt = Infinity; run(room, sec(wait)); mae(room, A, { cast: 1 }); run(room, 2); const r = [B.alive, B.hp, Math.round(B.x)]; B.respawnAt = 0; run(room, 1); return r; };
    const a = go(3); assert(a[0] && a[1] === 270 && Math.abs(a[2] - (OX - 60)) < 2, '復活 ' + a); assert(!go(8.5)[0], '太久的也救回來'); assert(!go(2, { erase: true })[0], '永久刪除');
  });
  await test('舉棒中台子被打碎就中斷，不進 120 秒冷卻；Boss 模式救起來的人把復活次數還回來', () => {
    set(); up(); tap(room, A, R); hurt(room, A, X, 9999); run(room, sec(2)); assert(!A.dc && A.ccd[DC.cdUid] <= room.time && ev(B, 'odc', (e) => e[2] === 3).length === 1, '中斷');
    const rb = mkRoom({ mode: 'boss', boss: 'boss_sovereign' }), a = join(rb, '指揮', 'conductor'), b = join(rb, '隊友', 't_tank45'); run(rb, 5); mae(rb, a, { up: 1 }); run(rb, 10); const n = rb.boss.revives; rb.kill(b, null, { w: 0, dir: 0 }); assert(rb.boss.revives === n - 1, '沒有扣'); mae(rb, a, { cast: 1 }); run(rb, 2); assert(b.alive && rb.boss.revives === n, '沒有還 ' + rb.boss.revives);
  });

  group('沒有隊友的模式');
  await test('我方效果給自己、減半；從頭再奏改成自己回到 8 秒前', () => {
    const r = mkRoom(), a = join(r, '指揮', 'conductor'), x = join(r, '甲', 't_tank45'); run(r, 2); place(r, a, OX, OY); place(r, x, OX + 80, OY, Math.PI); mae(r, a, { up: 1, song: 1 }); a.hp = 50; run(r, sec(5)); near(a.hp, 60, 1, '回復'); near(r.slowOf(x), 0.9, 1e-9, '敵方效果不減半');
    mae(r, a, { song: 3 }); run(r, 1); near(r.songHaste(a), 1.1, 1e-9, '攻速'); near(r.songDealt(a), 1.05, 1e-9, '傷害'); mae(r, a, { song: 2 }); run(r, 1); assert(hurt(r, x, a, 100) === 115, '拍子 +15%');
    place(r, a, OX, OY); run(r, 5); r.debug(a, { cmd: 'tp', x: OX + 100, y: OY }); a.hp = 30; mae(r, a, { up: 1 }); run(r, 2); mae(r, a, { cast: 1 }); run(r, 2); assert(Math.abs(a.x - OX) < 1 && a.hp === 70 && !a.pod, '回去 ' + [a.x, a.hp]);
  });
  await test('近戰競技照樣帶指揮棒', () => { const r = mkRoom({ mode: 'melee' }), a = join(r, '指揮', 'conductor'); run(r, 1); assert(a.w === WI.baton); });

  group('選曲');
  await test('優勢急板、均勢中板、劣勢慢板；接得起來就接成完整演出；從頭再奏不為一個人用掉', () => {
    const c = Maestro.choose, all = [true, true, true]; assert(c({ adv: 0.7, ready: all, cur: 0, step: 0 }) === 'presto' && c({ adv: 0.5, ready: all, cur: 0, step: 0 }) === 'moderato' && c({ adv: 0.3, ready: all, cur: 0, step: 0 }) === 'adagio');
    assert(c({ adv: 0.5, ready: all, cur: 0, step: 1 }) === 'moderato' && c({ adv: 0.5, ready: all, cur: 0, step: 2 }) === 'presto' && c({ adv: 0.7, ready: all, cur: 1, left: 5, step: 1 }) === '' && c({ adv: 0.5, ready: all, cur: 0, step: 0, calm: true }) === 'adagio');
    const w = Maestro.worthIt, b = { mates: 3, dead: 0, regain: 0, soon: false, window: 5 }; assert(!w(Object.assign({}, b, { dead: 1, regain: 0.3 })) && w(Object.assign({}, b, { dead: 2 })) && !w(Object.assign({}, b, { dead: 2, soon: true })) && w(Object.assign({}, b, { dead: 2, soon: true, window: 1 })) && w(Object.assign({}, b, { dead: 1, turn: true })) && w(Object.assign({}, b, { mates: 1, dead: 1 })));
  });
  await test('真人選他時有建議：先登台 → 照情況選曲 → 快碎了先下台', () => {
    set(); room.debug(X, { cmd: 'tp', x: OX + 500, y: OY }); room.debug(Y, { cmd: 'tp', x: OX + 500, y: OY + 60 }); run(room, 20); const tip = () => A.snap.me.mp[6]; assert(tip() === Maestro.TIP.UP, '登台 ' + tip()); up(); B.hp = 100; run(room, 20); assert(tip() === Maestro.TIP.ADAGIO, '劣勢 ' + tip()); song(1); run(room, 15); assert(tip() === 0, '演奏中 ' + tip());
    mae(room, A, { hp: 50 }); room.debug(X, { cmd: 'tp', x: OX + 60, y: OY }); run(room, 20); assert(tip() === Maestro.TIP.DOWN, '下台 ' + tip());
  });
  group('電腦與夢魘');
  const { squad, OX: SX, OY: SY } = require('./squad.js'), LINES = require('../shared/lines.js'), Bots = require('../server/bots.js'), Book = require('../server/playbook.js'), kindOf = (q) => LINES.KINDS[q.m.k].id;
  await test('一般電腦：沒有隊友的模式不會選他（Boss 模式也不會），有兩隊、合作的模式會；登台、選曲都會', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'conductor'), rnd = require('./squad.js').seeded(3), pick = (m) => { let n = 0; for (let i = 0; i < 400; i++) if (Bots.pickLoadout(rnd, i, m).c === 'conductor') n++; return n; };
    assert(l.length >= 1 && l.every((a) => a.boss === false && a.team), '清單'); for (const m of ['ffa', 'timed', 'melee', 'highdmg', 'boss']) assert(!pick(m), m + ' 也選了他'); assert(pick('clash') > 5 && pick('zombie') > 5 && pick('heist') > 5, '兩隊的模式沒有選他');
    let up = 0, songs = 0; for (let g = 0; g < 3; g++) { const w = squad(700 + g, { plain: true }), a = w.bot('A', 'conductor', SX - 150, SY, 0, 'normal'), b = w.bot('B', 'vampire', SX - 60, SY, 0, 'normal'), e = w.bot('C', 'wendigo', SX + 60, SY, 1, 'normal'); w.start(); w.tough(b.p); w.tough(e.p); w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'opd' && v[2] === 2) up++; if (v[0] === 'oms') songs++; }; w.run(sec(30)); assert(!a.lastError, String(a.lastError)); }
    assert(up >= 2 && songs >= 3, `登台 ${up}、演奏 ${songs}`); return `登台 ${up} 次、演奏 ${songs} 首`;
  });
  await test('打法資料寫齊：自己對每個正式角色、每個正式角色對他、測試用角色、每一種技能', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.conductor; for (const id of all) { assert(B.vs[id] && B.vs[id].note, '少了對 ' + id); assert(Book.BOOK[id].vs.conductor && Book.BOOK[id].vs.conductor.note, id + ' 少了對他'); }
    const RV = require('../server/playbook-rivals.js').RIVALS; for (const k in RV) assert(RV[k].vs.conductor, k); for (const k of CO.skills.concat([POD, DC])) assert(Book.KINDS[k.kind], k.kind);
  });
  await test('夢魘的指揮：在隊伍後面登台、喊「各就各位」並有人守；選曲；快碎了自己先下台', () => {
    let n = 0, called = 0, kept = 0, songs = 0, down = 0, broke = 0;
    for (let g = 0; g < 4; g++) {
      const w = squad(720 + g, { plain: true }), a = w.bot('A', 'conductor', SX - 130, SY, 0), b = w.bot('B', 'wendigo', SX - 60, SY - 20, 0), c = w.bot('C', 'vampire', SX - 60, SY + 30, 0), e = w.man('敵', 'wendigo', SX + 120, SY, 1); w.calm = true; w.start(); w.calm = false; w.tough(e); w.tough(b.p); w.tough(c.p); let on = 0;
      w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'opd') { if (v[2] === 2) { n++; on = 1; } if (v[2] === 3) down++; if (v[2] === 4) broke++; } if (v[0] === 'oms') songs++; }; w.run(sec(22), () => { if (on && [b, c].some((q) => q.mind.tm && q.mind.tm.gard)) kept = kept | (1 << g); });
      called += w.said1(a, 'places').length ? 1 : 0; if (a.p.pod && a.p.pod.ph) { for (let i = 0; i < 90 && a.p.pod; i++) { w.room.damage(a.p, e, 14, { kind: 'bullet', w: WI.baton, dir: 0, kb: 0, stun: 0, x: a.p.x, y: a.p.y, nocrit: true }); w.run(1); } } assert(!a.lastError && !b.lastError, String(a.lastError || b.lastError));
    }
    assert(n >= 3 && called >= 3 && songs >= 4 && kept, JSON.stringify({ n, called, songs, kept })); assert(down >= 2 && down > broke, `先下台 ${down}、被打碎 ${broke}`); return `登台 ${n}、先下台 ${down}、被打碎 ${broke}`;
  });
  await test('真人當指揮：夢魘隊友自己挑一個人守台，不會每個人都去', () => {
    let ok = 0; for (let g = 0; g < 3; g++) { const w = squad(740 + g, { plain: true }), a = w.man('指揮', 'conductor', SX - 90, SY, 0), b = w.bot('B', 'wendigo', SX - 40, SY - 30, 0), c = w.bot('C', 'vampire', SX - 40, SY + 30, 0); w.man('敵', 'wendigo', SX + 260, SY, 1); w.start(); mae(w.room, a, { up: 1 }); w.run(sec(5)); const G = [b, c].filter((q) => q.mind.tm.gard); if (G.length === 1 && w.posts.some((q) => kindOf(q) === 'stagehand')) ok++; }
    assert(ok >= 2, '三場只有 ' + ok + ' 場有一個人守');
  });
  await test('夢魘隊友對準中板的拍子出手；沒有中板就照平常的節奏', () => {
    const share = (song) => { let hit = 0, all = 0; for (let g = 0; g < 4; g++) { const w = squad(760 + g, { plain: true }), a = w.man('指揮', 'conductor', SX - 90, SY - 20, 0), b = w.bot('B', 'wendigo', SX - 40, SY, 0), e = w.man('敵', 'wendigo', SX + 10, SY, 1); w.calm = true; w.start(); w.calm = false; w.tough(e, 0.3); w.tough(b.p); for (let i = 0; i < 12; i++) b.p.ccd[i] = 1e9; mae(w.room, a, { up: 1 }); const play = () => mae(w.room, a, { song: song ? 2 : 1 }); play(); const t0 = a.play.t0;
      w.on = (v) => { if (v[0] !== 'hit' || v[2] !== b.p.id) return; const f = (w.room.time - t0) % MOD.beat; all++; if (Math.min(f, MOD.beat - f) <= MOD.window + 0.001) hit++; }; w.run(sec(9.5)); } return all ? hit / all : 0; };
    const y = share(true), z = share(false); assert(y > 0.55 && y > z + 0.15, `有中板 ${y.toFixed(2)}、沒有 ${z.toFixed(2)}`); return `落在拍子上：有中板 ${Math.round(y * 100)}%、沒有 ${Math.round(z * 100)}%`;
  });
  await test('看到敵方的指揮台：喊「先拆台」，有人繞過去打台子', () => {
    let said = 0, hurtPod = 0; for (let g = 0; g < 3; g++) { const w = squad(780 + g, { plain: true }), a = w.bot('A', 'dullahan', SX - 100, SY - 30, 0), b = w.bot('B', 'vampire', SX - 100, SY + 30, 0), e = w.man('敵指揮', 'conductor', SX + 60, SY, 1); w.start(); w.tough(a.p); w.tough(b.p); mae(w.room, e, { up: 1 }); w.run(sec(8)); said += w.posts.filter((q) => kindOf(q) === 'smash').length ? 1 : 0; if (!e.pod || e.pod.hp < 450) hurtPod++; }
    assert(said === 3 && hurtPod >= 2, JSON.stringify({ said, hurtPod }));
  });
  await test('從頭再奏：電腦不為一個人用掉；一次倒下兩個就會放', () => {
    const go = (k) => { let cast = 0; for (let g = 0; g < 3; g++) { const w = squad(800 + g, { plain: true }), a = w.bot('A', 'conductor', SX - 150, SY, 0), ps = [0, 1, 2].map((i) => w.man('隊' + i, 't_tank45', SX - 60, SY - 40 + i * 40, 0)); w.man('敵', 'wendigo', SX + 300, SY, 1); w.start(); mae(w.room, a.p, { up: 1 }); w.run(sec(2)); for (let i = 0; i < k; i++) w.room.kill(ps[i], null, { w: 0, dir: 0 }); w.on = (v) => { if (v[0] === 'odc' && v[2] === 1) cast++; }; w.run(sec(3)); } return cast; };
    const one = go(1), two = go(2); assert(one === 0 && two === 3, `一個人 ${one}、兩個人 ${two}`);
  });
  await test('他說的話用自己的語氣，每一句最多 10 個字', () => {
    const V = LINES.VOICE.conductor, want = { places: '各就各位', forte: '現在，強奏', offbeat: '漏拍了', capo: '從頭來過', curtain: '演出結束' }; for (const k in want) assert(V[k].saw === want[k], k); assert(Object.keys(V).some((k) => /^太慢了/.test(V[k].saw)), '太慢了'); for (const k in V) assert([...V[k].saw].length <= 10, k); assert(LINES.KINDS[LINES.CODE.smash].saw === '先拆台', '先拆台');
  });

  group('不洩漏、其他模式、角色圖、樂譜');
  await test('穿著皮的敵人：慢板、中板、急板的情報、拍子命中都只看得到化名', () => {
    const r = mkRoom({ mode: 'clash' }), a = join(r, '指揮', 'conductor'); r.debug(a, { cmd: 'clash', bots: 0 }); const b = join(r, '皮', 'skinwalker'), c = join(r, '丙', 'vampire'); for (const [p, t] of [[a, 0], [b, 1], [c, 1]]) r.debug(p, { cmd: 'clash', team: t }); run(r, 2); place(r, a, OX, OY); place(r, b, OX + 60, OY); place(r, c, OX + 200, OY); r.debug(b, { cmd: 'skin', of: c.id, wear: 1, left: 20 }); run(r, 2); assert(b.wr, '沒穿上');
    for (const s of [1, 2, 3]) { mae(r, a, { up: 1, song: s }); b.hp = 20; a.evs.length = 0; let vi = null, lo = null; run(r, 75, () => { b.hp = 20; vi = a.snap.vi || vi; lo = a.snap.lo || lo; }); if (!b.wr) throw new Error('露餡了'); const list = (s === 1 ? vi : s === 3 ? lo : (ev(a, 'opg')[0] || [0, 0, []])[2]) || []; assert(list.length, '沒有情報 ' + s); assert(!list.some((q) => q[0] === b.id), '第 ' + s + ' 首洩漏了真的編號'); }
  });
  await test('遇到歌利亞：慢板、急板之後的變慢拖不慢他（攻速照樣變慢）；大劍五刀拆台、推不動台子；台上的指揮不能被抓去擲；從頭再奏不會讓他的勇士提早結束', () => {
    const r = mkRoom({ mode: 'clash' }), a = join(r, '指揮', 'conductor'); r.debug(a, { cmd: 'clash', bots: 0 }); const g = join(r, '歌', 'goliath'), h = join(r, '敵歌', 'goliath'), t = join(r, '敵', 't_tank45');
    for (const [p, k] of [[a, 0], [g, 0], [h, 1], [t, 1]]) r.debug(p, { cmd: 'clash', team: k }); run(r, 1); const back = () => { place(r, a, OX, OY, 0); place(r, g, OX - 30, OY, 0); place(r, h, OX + 40, OY, Math.PI); place(r, t, OX, OY + 220, 0); for (const p of [a, g, h, t]) mae(r, p, { clear: 1 }); r.debug(g, { cmd: 'goliath', clear: 1 }); r.debug(h, { cmd: 'goliath', clear: 1 }); mae(r, a, { up: 1 }); run(r, 1); };
    back(); mae(r, a, { song: 1 }); run(r, 1); const sword = WEAPONS[WI.colossusblade]; near(r.slowOf(h), 1, 0.001, '慢板拖慢了歌利亞'); near(r.slowOf(t), 0.9, 0.001, '一般人'); near(r.attackCd(h, sword), sword.cooldown / 0.9, 0.01, '攻速');
    back(); mae(r, a, { song: 3 }); run(r, 1); mae(r, a, { left: 0 }); run(r, 2); assert(!a.play && !g.wry, '急板之後歌利亞也變慢了');
    back(); let n = 0; const seen = a.evs.length; h.in.aim = Math.PI; h.in.bits = IN.FIRE; run(r, sec(14), () => { a.hp = a.maxHp; h.hp = h.maxHp; if (a.pod) assert(a.x === OX && a.y === OY && !a.skid, '台子被推動了'); return !a.pod; }); h.in.bits = 0; n = a.evs.slice(seen).filter((e) => e[0] === 'hit' && e[2] === h.id && e[1] === a.id).length; assert(!a.pod && n === 5, '砍了 ' + n + ' 刀');
    back(); assert(!r.tossable(g, a, 60), '台上的人可以被抓'); tap(r, g, Q); run(r, 3); assert(!g.ask, '還是發出請求了'); mae(r, a, { clear: 1 }); run(r, 1); assert(r.tossable(g, a, 60), '下台之後可以');
    back(); run(r, sec(1)); r.debug(g, { cmd: 'goliath', champ: 6 }); run(r, 2); mae(r, a, { cast: 1 }); run(r, 2); assert(g.gol && g.gol.until > r.time + 4, '勇士提早結束了');
    r.debug(g, { cmd: 'cd0' }); r.debug(h, { cmd: 'cd0' }); assert(r.bigReady(h, r.time), '大招 = 勇士'); tap(r, h, E); assert(!r.bigReady(h, r.time), '放掉了還說好了');
  });
  await test('每一個模式都跑得動：亂按 8 秒，數字都正常', () => {
    for (const mode of require('../shared/modes.js').order) { const r = mkRoom({ mode, eventOpen: () => true }), p = join(r, 'A', 'conductor'); if (r.story) continue; const q = join(r, 'B', 'conductor'); for (let i = 0; i < 480; i++) { if (i === 60) mae(r, p, { up: 1 }); if (i === 90) mae(r, q, { up: 1 }); for (const [z, x] of [[p, 0], [q, 7]]) { z.in.aim = i * 0.11; z.in.d = 60; z.in.bits = (i % 9 < 5 ? IN.FIRE : 0) | (i % 40 === x ? Q : 0) | (i % 40 === 12 + x ? E : 0) | (i % 40 === 24 + x ? C : 0) | (i % 300 === 200 ? R : 0) | (i % 170 === 160 ? V : 0); } run(r, 1); } assert([p, q].every((z) => [z.x, z.y, z.hp].every(Number.isFinite)), mode); }
  });
  await test('角色圖 48×48、俯視：八個方向、每一格都不一樣，沒有碰到邊，看得到頭髮、手套、指揮棒', () => {
    const P = require('../public/js/maestro.js'), s = P.build(CO.look), N = P.CELL, all = new Set(); assert(N === 48 && s.dirs === 8 && s.poses === P.POSES, '大小'); let edge = 0; const miss = [], tags = {};
    for (let d = 0; d < 8; d++) for (let p = 0; p < s.poses; p++) { let h = '', n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (d * N + y) * s.w + p * N + x; if (!s.data[k * 4 + 3]) continue; n++; if ((!x || !y || x === N - 1 || y === N - 1) && s.solid && s.solid[k]) edge++; const t = s.tag[k]; tags[t] = (tags[t] || 0) + 1; h += x + ',' + y + s.data[k * 4] + s.data[k * 4 + 1]; } all.add(h); if (n < 150) miss.push(p + '/' + d); }
    assert(!edge, '碰到邊 ' + edge); assert(!miss.length, miss.join()); assert(all.size >= s.poses * 8 * 0.95, '重複 ' + (s.poses * 8 - all.size)); assert(Object.keys(tags).length >= 4, JSON.stringify(tags)); return `${all.size}／${s.poses * 8} 格都不一樣`;
  });
  await test('樂譜：三首都是整圈接得起來；中板的重拍剛好是遊戲的 0.8 秒', () => {
    const T = require('../public/js/score.js').TUNES; assert(T.length === 4); for (const t of T.slice(1)) for (const v of t.voices) { let end = 0; for (const n of v.n) { assert(Number.isFinite(n[1]) && n[2] > 0, '音符'); end = Math.max(end, n[1] + n[2]); } near(end, t.len, 1e-6, '長度'); }
    near(T[2].grid * T[2].pulse, MOD.beat, 1e-9, '拍子'); near(T[1].grid, 1, 1e-9, '慢板'); near(T[3].grid, 1 / 3, 1e-9, '急板');
  });
  finish();
})();
