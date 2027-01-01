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
const BEATS = require('../shared/beats.js'), fs = require('fs'), path = require('path');
const { WEAPONS } = W, WI = W.weaponConfig.index;
const CO = CH.get('conductor'), BAT = WEAPONS[WI.baton], [ADA, MOD, PRE] = CO.skills, POD = CO.aux, DC = CO.ult, ARI = POD.aria;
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

const CR = (v) => Math.round(100 * (1 + (CFG.CRIT_MULT - 1) * v.eq.critTaken));      // 100 傷害暴擊之後是多少（頭盔會減少多出來的那一段）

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
    assert(POD.kind === 'podium' && POD.rise === 5 && POD.hp === 500 && POD.cooldown === 12 && POD.stun === 1.5 && POD.broken === 30 && POD.solo === 0.5 && POD.minPlay === 15, '指揮台');
    assert(ARI.duration === 45, '返始詠嘆調');
    assert(ADA.duration === 45 && ADA.cooldown === 0 && ADA.refund === 0.25 && ADA.slow === 0.2 && !ADA.lag, 'Q');
    assert(MOD.duration === 60 && MOD.cooldown === 0 && MOD.window === 0.12 && MOD.crit === 0.5 && MOD.move === 0.15 && MOD.haste === 0.15 && MOD.leech === 0.05 && MOD.steady && !MOD.jam && MOD.ping === 2, 'E');
    assert(PRE.duration === 40 && PRE.cooldown === 0 && PRE.frenzy && !PRE.delay && !PRE.drag && PRE.low === 0.3, 'C');
    assert(DC.cooldown === 120 && DC.cast === 1.5 && DC.back === 8 && DC.revive === 0.3, 'R');
    assert(ST.BAD.some((b) => b.key === 'lag'), '分類表');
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
    tap(room, A, Q); assert(!A.play && ev(A, 'cs', (e) => e[2] === 0).length === 1, '還沒升好就能演奏');
    while (room.time < A.pod.t0 + 4.9) run(room, 1); assert(A.pod.ph === 0, '太早升好'); run(room, 5); assert(A.pod.ph === 1 && A.pod.hp === 500, '沒有升好 ' + A.pod.hp);
    A.in.bits = IN.LEFT; run(room, 10); assert(A.x === x, '台上走得動'); A.in.bits = 0; tap(room, A, Q); assert(A.play && A.play.kind === 'adagio', '不能演奏');
    tap(room, A, V); assert(!A.pod && !A.play, '沒有下台'); near(A.ccd[POD.cdUid] - room.time, 12, 0.2, '冷卻'); A.in.bits = IN.RIGHT; run(room, 10); assert(A.x > x, '下台後走不動'); A.in.bits = 0; run(room, 5);
    tap(room, A, V); assert(!A.pod, '冷卻中升得起來');
  });
  await test('台子替他承受所有傷害；處決也只打碎台子；碎掉：演奏中斷、暈眩 1.5 秒、30 秒後才能再升', () => {
    set(); up(); const hp = A.hp; hurt(room, A, X, 200); assert(A.hp === hp && Math.round(A.pod.hp) === 300, '台子 ' + (A.pod && A.pod.hp)); song(1); hurt(room, A, X, 100, { pure: true }); assert(A.hp === hp && Math.round(A.pod.hp) === 225, '慢板：台子受的傷害也還四分之一 ' + A.pod.hp);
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
  await test('慢板：我方受到的傷害 25% 轉成治療；敵方移速 −20%；看得到全場的生命', () => {
    set(); up(); B.hp = 500; X.hp = 500; tap(room, A, Q); const b = B.hp; run(room, sec(3)); assert(B.hp === b, '沒受傷也回復'); assert(hurt(room, B, X, 100) === 75 && hurt(room, X, B, 100) === 100, '四分之一還給自己，敵人沒有');
    let n = 0; for (let i = 0; i < 8; i++) n += hurt(room, B, X, 5); assert(n === 30, '零頭要留著湊 ' + n); B.armor = 100; const h0 = B.hp, r0 = B.armor; hurt(room, B, X, 100); const net = h0 - B.hp, ab = r0 - B.armor; assert(ab > 0 && Math.abs(net - (100 - ab) * 0.75) <= 1, '護甲擋掉的不算 ' + [net, ab]); B.armor = 0; B.hp = 40; hurt(room, B, X, 40); assert(!B.alive, '打死的那一下不會還'); B.respawnAt = 0; run(room, 1); B.invulnUntil = 0;
    near(room.slowOf(X), 0.8, 1e-9, '移速'); near(room.attackCd(X, WEAPONS[X.w]), WEAPONS[X.w].cooldown, 1e-6, '攻速不變'); assert(room.slowOf(B) === 1 && room.slowOf(Y) === 0.8, '對象');
    run(room, 1); assert(B.snap.vi.length === 4 && B.snap.vi.find((r) => r[0] === X.id)[1] === X.hp && B.snap.vi.find((r) => r[0] === X.id)[3] === 1 && !X.snap.vi, '情報'); assert(X.snap.me.cm === 0.8 && X.snap.me.se[0] === 1 && B.snap.me.sog[0] === 1, 'HUD');
    mae(room, A, { left: 0.1 }); run(room, sec(0.2)); assert(!A.play && room.slowOf(X) === 1 && !B.snap.vi, '45 秒後沒有結束');
  });
  await test('中板：錄音的重拍前後 0.12 秒命中暴擊率 +50%；不在拍子上、不會暴擊的攻擊沒有', () => {
    set(); up(); song(2); const t0 = A.play.t0, to = (t) => { while (room.time < t0 + t - 1e-6) run(room, 1); }, T = BEATS.T, near1 = (t) => Math.abs(BEATS.off(room.time - t0)) <= 0.12 + 1e-6;
    const mr = Math.random, base = BAT.crit !== undefined ? BAT.crit : CFG.CRIT_CHANCE, go = (r, v, a, o) => { Math.random = () => r; try { return hurt(room, v || X, a || B, 100, Object.assign({ nocrit: false }, o || {})); } finally { Math.random = mr; } }; room.critMode = 'normal';      // r = 擲出來的骰子
    try {
      to(T[2]); assert(go(base + 0.49) === CR(X) && go(base + 0.51) === 100, '拍子上'); to(T[2] + 0.17); assert(go(base + 0.01) === 100, '0.17 秒'); to(T[3] - 0.1); assert(go(base + 0.49) === CR(X), '提早 0.1 秒');
      assert(go(0, X, B, { nocrit: true }) === 100 && go(base + 0.01, X, B, { nocombo: true }) === 100, '不會暴擊的、持續傷害也算'); assert(go(base + 0.01, B, X) === 100, '敵人也有'); run(room, 1); assert(ev(B, 'obt').length === 3, '事件 ' + ev(B, 'obt').length);
      let ok = 0, n = 0; for (let i = 0; i < 300; i++) { run(room, 1); X.hp = X.maxHp; n++; if ((go(base + 0.2) === CR(X)) === near1()) ok++; } assert(ok === n, '和拍點表對不上 ' + ok + '／' + n);      // 十秒裡的每一刻都和同一張表對
    } finally { room.critMode = 'off'; }
  });
  await test('中板：我方移速、攻速 +15%、不受緩速（定身照樣有效），造成傷害的 5% 回到自己身上；敵方沒有被干擾', () => {
    set(); up(); song(2); near(room.lureMove(B), 1.15, 1e-9, '移速'); near(room.attackCd(B, WEAPONS[B.w]), WEAPONS[B.w].cooldown / 1.15, 1e-6, '攻速'); near(room.slowOf(X) * room.lureMove(X), 1, 1e-9, '敵人');
    for (const p of [B, X]) { room.applyVex(p, 0.5, 3, room.time); room.applyDim(p, Y, { duration: 3, slow: 0.4, sight: 80 }, 1, room.time); p.pan = { until: room.time + 3, by: 0, bysid: '', slow: 0.1, taken: 0, dealt: 0 }; } const mv = (p) => room.slowOf(p) * room.lureMove(p); near(mv(B), 1.15, 1e-9, '隊友被拖慢了'); assert(mv(X) < 0.5, '敵人應該會被拖慢 ' + mv(X)); B.tangle = room.time + 2; assert(mv(B) === 0, '定身'); B.tangle = 0; B.pan = X.pan = null;
    B.hp = 500; hurt(room, X, B, 100); assert(B.hp === 505, '吸血 ' + B.hp); for (let i = 0; i < 10; i++) hurt(room, X, B, 6); assert(B.hp === 508, '零頭 ' + B.hp); const x = X.hp; hurt(room, B, X, 100); assert(X.hp === x, '敵人也吸血'); near(A.play.until - A.play.t0, 60, 1e-6, '60 秒');
  });
  await test('拍點表：65 個重拍、間隔 0.88 ~ 1.03 秒、蓋滿整首；伺服器、畫面、合成版、試聽頁用同一份；查表的函式對', () => {
    const T = BEATS.T; assert(T.length === 65 && T[0] < 0.2 && T[T.length - 1] > MOD.duration, '範圍 ' + [T.length, T[0], T[T.length - 1]]); for (let i = 1; i < T.length; i++) assert(T[i] - T[i - 1] > 0.87 && T[i] - T[i - 1] < 1.03, '第 ' + i + ' 拍 ' + (T[i] - T[i - 1]));
    assert(BEATS.nearest(T[5] + 0.2) === 5 && BEATS.nearest(T[6] - 0.2) === 6 && Math.abs(BEATS.off(T[7] - 0.05) + 0.05) < 1e-9 && BEATS.next(T[3] + 0.01) === T[4] && BEATS.next(999) === Infinity && Math.abs(BEATS.at(4.5) - (T[4] + T[5]) / 2) < 1e-9, '查表');
    const src = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8'); assert(/BEATS/.test(src('public/js/ensemble.js')) && /BEATS/.test(src('server/mind-band.js')) && /shared\/beats\.js/.test(src('public/index.html')), '沒有用同一份');
    const SC = require('../public/js/score.js'); for (let i = 0; i < 40; i++) assert(Math.abs(SC.when(SC.TUNES[2], i * 3) - T[i]) < 1e-9, '合成版的重拍');
  });  await test('中板的情報：每 2 秒報一次全部敵人的位置和大招；只送給我方', () => {
    set(); up(); Y.ccd[DC.cdUid] = room.time + 50; song(2); run(room, sec(6.1)); const l = ev(B, 'opg'); assert(l.length === 4 && !ev(X, 'opg').length, l.length + ' 次');
    assert(l[0][2].length === 2 && l[0][2].find((r) => r[0] === Y.id)[3] === 0, '大招'); Y.ccd[DC.cdUid] = 0; run(room, sec(2)); assert(ev(B, 'opg').pop()[2].find((r) => r[0] === Y.id)[3] === 1, '大招好了'); assert(X.snap.me.se[0] === 2, '敵人知道對方在演奏');
  });
  await test('急板：我方全體「狂亂」——推不動、打不暈、抓不走、負面狀態都不會中，傷害照受；殘血的敵人看得到；結束就恢復', () => {
    const nasty = (p) => { p.kvx = p.kvy = 0; const x = p.x; hurt(room, p, X, 5, { kind: 'melee', kb: 600, stun: 2, stagger: 1 }); room.applyFear(p, X, { duration: 3, taken: 1.3 }, 1, room.time); room.applyDim(p, X, { duration: 3, slow: 0.4, sight: 80 }, 1, room.time); room.applyMute(p, X, 3, room.time); room.applyVex(p, 0.5, 3, room.time); room.applyBleed(p, X, { bleedDps: 5, bleedTime: 3, bleedTick: 0.5 }, room.time); p.flashUntil = room.time + 3; run(room, 3); return { moved: Math.abs(p.x - x) > 0.5, stun: p.stunUntil > room.time, flinch: p.flinchUntil > room.time, bad: !!(p.fear || p.dim || p.mute || p.vex || p.bleeds || p.flashUntil > room.time) }; };
    set(); up(); X.hp = 200; const r0 = nasty(B); assert(r0.moved && r0.stun && r0.bad, '平常應該會中 ' + JSON.stringify(r0)); set(); up(); X.hp = 200; B.stunUntil = room.time + 5; song(3); assert(B.stunUntil <= room.time, '本來就有的沒有清掉'); const h = B.hp, r1 = nasty(B); assert(!r1.moved && !r1.stun && !r1.flinch && !r1.bad, '狂亂 ' + JSON.stringify(r1)); assert(h - B.hp === 5, '傷害照受 ' + (h - B.hp));
    room.debug(X, { cmd: 'tp', x: B.x + 20, y: B.y, aim: Math.PI }); const G = () => room.findGrabTarget(X, { range: 40, arc: 120 }, Math.PI).target === B; assert(!G(), '抓得走'); room.debug(X, { cmd: 'tp', x: OX + 80, y: OY, aim: Math.PI }); near(room.lureMove(B), 1, 1e-9, '移速不變');
    run(room, 1); assert(B.snap.lo.length === 1 && B.snap.lo[0][0] === X.id && !X.snap.lo, '殘血的情報');
    X.ccd[0] = 0; X.in.bits = Q; const n = run(room, 40, () => !!X.buff); X.in.bits = 0; assert(n <= 3 && !ev(X, 'ohs').length, '敵人的技能不該再有前搖 ' + n); assert(nasty(X).bad, '敵人不該有狂亂');
    mae(room, A, { left: 0 }); run(room, 2); assert(!A.play && room.lureMove(B) === 1 && nasty(B).bad, '結束之後還在');
  });
  await test('順序：只能 Q → E → C → R；沒輪到、用過的按不下去；每首至少 15 秒才能換；返始詠嘆調開放時直接按 Q = 放棄它', () => {
    const why = (n) => ev(A, 'cs', (e) => e[2] === 0 && e[3] === n).length, el = (t) => { mae(room, A, { el: t }); run(room, 1); };
    set(); up(); tap(room, A, E); tap(room, A, C); assert(!A.play && why(1) === 2, '跳過慢板也能演'); tap(room, A, R); assert(!A.dc && why(3) === 1, '一開始就能從頭再奏');
    tap(room, A, Q); assert(A.play.kind === 'adagio' && S(room, A).nx === 2 && B.snap.pd[0][11] === 2 && X.snap.pd[0][11] === 0, '慢板'); tap(room, A, E); assert(A.play.kind === 'adagio' && why(2) === 1, '不到 15 秒就換了'); el(14.8); tap(room, A, E, 1); assert(A.play.kind === 'adagio', '14.8 秒'); el(15); tap(room, A, E); assert(A.play.kind === 'moderato', '15 秒換不了');
    tap(room, A, Q); assert(A.play.kind === 'moderato' && why(1) === 3, '用過的又能演'); mae(room, A, { left: 0 }); run(room, 2); assert(!A.play, '沒有演完'); tap(room, A, E); assert(!A.play, '中板演第二次'); tap(room, A, C); assert(A.play.kind === 'presto', '急板');
    tap(room, A, R); assert(!A.dc && why(4) === 1, '急板開始不到 15 秒'); el(15); tap(room, A, R); assert(A.dc && A.play, '15 秒後放不出來'); run(room, sec(1.6)); assert(!A.play && A.pod && S(room, A).nx === 5, '從頭再奏之後'); near(A.ccd[DC.cdUid] - room.time, 120, 0.3, '冷卻');
    tap(room, A, Q); assert(A.play.kind === 'adagio' && S(room, A).nx === 2, '重新開放'); tap(room, A, V); assert(!A.pod, '放棄之後 V 應該直接下台');
  });
  await test('台子被打碎、倒下、下台：正在演奏的那首算用掉，重新升台後從下一首接著演', () => {
    set(); up(); tap(room, A, Q); mae(room, A, { left: 0 }); run(room, 2); tap(room, A, E); hurt(room, A, X, 9999); assert(!A.pod && !A.play && S(room, A).nx === 3, '打碎 ' + JSON.stringify(S(room, A).nx));
    A.stunUntil = 0; A.ccd[POD.cdUid] = 0; up(); tap(room, A, Q); tap(room, A, E); assert(!A.play, '用過的又能演'); tap(room, A, C); assert(A.play.kind === 'presto', '沒有從急板接著');
    room.endPod(A, room.time, 3); A.hp = 1; room.kill(A, X, { w: 0, dir: 0 }); assert(!A.alive && S(room, A).nx === 4, '倒下 ' + S(room, A).nx); A.respawnAt = 0; run(room, 2); assert(A.alive && S(room, A).nx === 4, '重生之後進度不見了');
    room.maeSweep(); assert(S(room, A).nx === 0, '新的一場要重來');
  });
  await test('返始詠嘆調：從頭再奏之後短按 V 演奏、只能用一次；長按 V 下台；開始的那一刻全隊的冷卻歸零、生命全滿', () => {
    set(); up(); mae(room, A, { nx: 5 }); B.hp = 300; X.hp = 300; A.hp = 40; A.pod.hp = 120; for (const p of [B, X]) p.ccd[0] = room.time + 30; A.ccd[DC.cdUid] = room.time + 90; const rc = A.ccd[DC.cdUid]; tap(room, A, V); run(room, 1); assert(A.pod && A.play && A.play.kind === 'aria' && S(room, A).nx === 1, '短按'); assert(!ev(A, 'opd').length, '也下台了');
    assert(B.hp === B.maxHp && B.ccd[0] <= room.time && A.hp === A.maxHp && A.pod.hp === 500, '重置 ' + [B.hp, A.hp, A.pod.hp]); assert(A.ccd[DC.cdUid] === rc, '從頭再奏自己的冷卻也歸零了'); assert(X.hp === 300 && X.ccd[0] > room.time + 20, '敵人也重置了'); assert(ev(B, 'ocl').length === 2 && ev(B, 'ocl').some((e) => e[1] === B.id), '事件');
    B.hp = 300; B.ccd[0] = room.time + 30; run(room, sec(6)); assert(B.hp === 300 && B.ccd[0] > room.time + 20, '只有開始的那一刻'); assert(hurt(room, X, B, 100) === 100 && room.lureMove(B) === 1, '沒有別的加成'); assert(B.snap.me.sog[0] === 4 && B.snap.me.sog.length === 4, 'HUD'); near(A.play.until - A.play.t0, 45, 1e-6, '45 秒');
    tap(room, A, Q); assert(A.play.kind === 'aria', '不到 15 秒'); mae(room, A, { el: 16 }); tap(room, A, Q); assert(A.play.kind === 'adagio', '回到慢板'); tap(room, A, V); assert(!A.pod, '用過了，V 是下台');
    set(); up(); mae(room, A, { nx: 5 }); A.in.bits = V; run(room, sec(0.4)); assert(A.pod && !A.play, '還沒按滿就有動作'); run(room, sec(0.2)); assert(!A.pod && !A.play && S(room, A).nx === 5, '長按沒有下台'); A.in.bits = 0; run(room, 2); assert(!A.play, '放開又演奏了');
    A.ccd[POD.cdUid] = 0; up(); tap(room, A, V); run(room, 1); assert(A.play && A.play.kind === 'aria', '下台再上來，返始詠嘆調還在');
  });
  await test('敵我可以同時演奏；同隊兩名指揮：後面的取代前面的，效果不疊加', () => {
    set(); up(); mae(room, Y, { up: 1 }); song(1); song(3, Y); assert(A.play && Y.play && B.sgF.k.kind === 'adagio' && B.sgE.k.kind === 'presto' && X.sgF.k.kind === 'presto' && !X.sgE && room.slowOf(X) === 1, '同時（狂亂中的敵人不受慢板影響）'); assert(!A.sgE, '台上的人受影響');
    room.debug(Y, { cmd: 'clash', team: 0 }); song(1, Y); assert(!A.play && Y.play && ev(A, 'ome', (e) => e[3] === 3).length === 1, '同隊取代'); assert(S(room, A).nx === 2, '被取代的那首算用掉'); assert(hurt(room, B, X, 100) === 75, '疊加了'); room.debug(Y, { cmd: 'clash', team: 1 });
  });

  group('從頭再奏');
  await test('舉棒 1.5 秒，隊友回到 8 秒前的位置和生命；敵人不受影響；指揮台留著、三首重新開放', () => {
    set(); up(); mae(room, A, { nx: 4 }); run(room, sec(1)); const bx = B.x, by = B.y, bh = B.hp; run(room, sec(7)); B.hp = 300; X.hp = 300; room.debug(B, { cmd: 'tp', x: OX - 200, y: OY + 100 }); room.debug(X, { cmd: 'tp', x: OX + 150, y: OY }); const xx = X.x;
    tap(room, A, R); assert(A.dc && B.snap.pd[0][10] > 1, '沒有舉棒'); A.in.bits = IN.FIRE; run(room, 20); A.in.bits = 0; assert(!ev(A, 'shot').length, '舉棒的時候還能普攻'); run(room, sec(1.5) - 22); assert(Math.abs(B.x - bx) < 1 && Math.abs(B.y - by) < 1 && B.hp === bh, '隊友 ' + [B.x, B.y, B.hp]);
    assert(X.hp === 300 && X.x === xx, '敵人也回去了'); assert(A.pod && A.pod.hp === 500 && S(room, A).nx === 5, '指揮台不見了'); near(A.ccd[DC.cdUid] - room.time, 120, 0.2, '冷卻');
  });
  await test('8 秒內倒下的隊友復活，生命三成；更早倒下的、被永久刪除的救不回來', () => {
    const go = (wait, o) => { set(); up(); run(room, sec(3)); room.kill(B, X, Object.assign({ w: 0, dir: 0 }, o || {})); B.respawnAt = Infinity; run(room, sec(wait)); mae(room, A, { cast: 1 }); run(room, 2); const r = [B.alive, B.hp, Math.round(B.x)]; B.respawnAt = 0; run(room, 1); return r; };
    const a = go(3); assert(a[0] && a[1] === 270 && Math.abs(a[2] - (OX - 60)) < 2, '復活 ' + a); assert(!go(8.5)[0], '太久的也救回來'); assert(!go(2, { erase: true })[0], '永久刪除');
  });
  await test('舉棒中台子被打碎就中斷，不進 120 秒冷卻；Boss 模式救起來的人把復活次數還回來', () => {
    set(); up(); mae(room, A, { nx: 4 }); tap(room, A, R); assert(A.dc, '沒有舉棒'); hurt(room, A, X, 9999); run(room, sec(2)); assert(!A.dc && A.ccd[DC.cdUid] <= room.time && ev(B, 'odc', (e) => e[2] === 3).length === 1 && S(room, A).nx === 4, '中斷');
    const rb = mkRoom({ mode: 'boss', boss: 'boss_sovereign' }), a = join(rb, '指揮', 'conductor'), b = join(rb, '隊友', 't_tank45'); run(rb, 5); mae(rb, a, { up: 1 }); run(rb, 10); const n = rb.boss.revives; rb.kill(b, null, { w: 0, dir: 0 }); assert(rb.boss.revives === n - 1, '沒有扣'); mae(rb, a, { cast: 1 }); run(rb, 2); assert(b.alive && rb.boss.revives === n, '沒有還 ' + rb.boss.revives);
  });

  group('沒有隊友的模式');
  await test('我方效果給自己、減半；從頭再奏改成自己和指揮台的生命各補回一半', () => {
    const r = mkRoom(), a = join(r, '指揮', 'conductor'), x = join(r, '甲', 't_tank45'); run(r, 2); place(r, a, OX, OY); place(r, x, OX + 80, OY, Math.PI); mae(r, a, { up: 1, song: 1 }); run(r, 1); const p0 = a.pod.hp; hurt(r, a, x, 80); assert(p0 - a.pod.hp === 70, '回復 ' + (p0 - a.pod.hp)); near(r.slowOf(x), 0.8, 1e-9, '敵方效果不減半');
    mae(r, a, { song: 2, el: BEATS.T[3] - DT }); run(r, 1); near(r.songHaste(a), 1.075, 1e-9, '攻速'); const mr = Math.random, hit = (v) => { Math.random = () => v; try { return hurt(r, x, a, 100, { nocrit: false }); } finally { Math.random = mr; } }; r.critMode = 'normal'; const cb = BAT.crit !== undefined ? BAT.crit : CFG.CRIT_CHANCE; assert(hit(cb + 0.24) === CR(x) && hit(cb + 0.26) === 100, '拍子 +25%'); r.critMode = 'off';
    mae(r, a, { nx: 5 }); a.hp = 30; a.pod.hp = 100; a.ccd[0] = r.time + 20; tap(r, a, V); run(r, 1); assert(a.hp === 70 && Math.abs(a.pod.hp - 300) < 1 && Math.abs(a.ccd[0] - r.time - 10) < 0.2, '返始詠嘆調減半 ' + [a.hp, a.pod.hp, a.ccd[0] - r.time]);
    place(r, a, OX, OY); mae(r, a, { clear: 1 }); mae(r, a, { up: 1 }); run(r, 20); a.hp = 30; a.pod.hp = 200; mae(r, a, { cast: 1 }); run(r, 2); assert(a.hp === 70 && Math.abs(a.pod.hp - 350) < 1 && a.opus.nx === 5, '補回一半 ' + [a.hp, a.pod && a.pod.hp]);
  });
  await test('近戰競技照樣帶指揮棒', () => { const r = mkRoom({ mode: 'melee' }), a = join(r, '指揮', 'conductor'); run(r, 1); assert(a.w === WI.baton); });

  group('什麼時候換下一首');
  await test('沒有理由就演完；大家健康又在打、佔上風、快輸了才提早換；從頭再奏不為一個人用掉，也不會一直不放', () => {
    const d = Maestro.decide, b = { nx: 2, cur: 1, sw: true, adv: 0.5, calm: false, hurt: 0.3, rIn: 60, lose: 0, idle: 0, mates: 3, up: 3, dead: 0, regain: 0, soon: false, window: 5 }, g = (o) => d(Object.assign({}, b, o));
    assert(g({}) === '' && g({ adv: 0.7, hurt: 0.05 }) === 'moderato' && g({ adv: 0.7, hurt: 0.05, sw: false }) === '' && g({ adv: 0.2, rIn: 10 }) === 'moderato' && g({ adv: 0.2, rIn: 60 }) === '', '慢板'); assert(g({ nx: 3, cur: 2 }) === '' && g({ nx: 3, cur: 2, adv: 0.75 }) === 'presto', '中板');
    assert(g({ cur: 0, nx: 1 }) === 'adagio' && g({ cur: 0, nx: 2 }) === 'moderato' && g({ cur: 0, nx: 3 }) === 'presto' && g({ cur: 0, nx: 5 }) === 'aria' && g({ cur: 0, nx: 5, hurt: 0.05 }) === '' && g({ cur: 0, nx: 5, hurt: 0.05, idle: 6 }) === 'aria' && g({ cur: 0, nx: 5, hurt: 0, mates: 0 }) === 'aria' && g({ cur: 4, nx: 1 }) === 'adagio' && g({ cur: 4, nx: 1, sw: false }) === '', '沒有音樂');
    assert(g({ nx: 4, cur: 3, rIn: 5 }) === '' && g({ nx: 4, cur: 3, rIn: 0 }) === 'hold' && g({ nx: 4, cur: 3, rIn: 0, dead: 2 }) === 'dacapo' && g({ nx: 4, cur: 3, rIn: 0, dead: 1, regain: 0.3 }) === 'hold', '急板的時候'); assert(g({ nx: 4, cur: 0, rIn: 0, idle: 3 }) === 'hold' && g({ nx: 4, cur: 0, rIn: 0, idle: 3, calm: true }) === 'dacapo' && g({ nx: 4, cur: 0, rIn: 0, idle: 10 }) === 'dacapo' && g({ nx: 4, cur: 0, rIn: 0, mates: 0 }) === 'dacapo', '音樂停了');
    const w = Maestro.worthIt, c = { mates: 3, dead: 0, regain: 0, soon: false, window: 5 }; assert(!w(Object.assign({}, c, { dead: 1, regain: 0.3 })) && w(Object.assign({}, c, { dead: 2 })) && !w(Object.assign({}, c, { dead: 2, soon: true })) && w(Object.assign({}, c, { dead: 2, soon: true, window: 1 })) && w(Object.assign({}, c, { dead: 1, turn: true })) && w(Object.assign({}, c, { mates: 1, dead: 1 })));
  });  await test('真人選他時有建議：先登台 → 輪到哪一首 → 快碎了先下台', () => {
    set(); room.debug(X, { cmd: 'tp', x: OX + 500, y: OY }); room.debug(Y, { cmd: 'tp', x: OX + 500, y: OY + 60 }); run(room, 20); const tip = () => A.snap.me.mp[6]; assert(tip() === Maestro.TIP.UP, '登台 ' + tip()); up(); run(room, 20); assert(tip() === Maestro.TIP.ADAGIO, '慢板 ' + tip()); mae(room, A, { nx: 5 }); B.hp = 300; run(room, 20); assert(tip() === Maestro.TIP.ARIA, '返始詠嘆調 ' + tip()); song(1); run(room, 15); assert(tip() === 0, '演奏中 ' + tip());
    mae(room, A, { hp: 50 }); room.debug(X, { cmd: 'tp', x: OX + 60, y: OY }); run(room, 20); assert(tip() === Maestro.TIP.DOWN, '下台 ' + tip());
  });
  group('電腦與夢魘');
  const { squad, OX: SX, OY: SY } = require('./squad.js'), LINES = require('../shared/lines.js'), Bots = require('../server/bots.js'), Book = require('../server/playbook.js'), kindOf = (q) => LINES.KINDS[q.m.k].id;
  await test('一般電腦：沒有隊友的模式不會選他（Boss 模式也不會），有兩隊、合作的模式會；登台、照順序演奏都會', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'conductor'), rnd = require('./squad.js').seeded(3), pick = (m) => { let n = 0; for (let i = 0; i < 400; i++) if (Bots.pickLoadout(rnd, i, m).c === 'conductor') n++; return n; };
    assert(l.length >= 1 && l.every((a) => a.boss === false && a.team), '清單'); for (const m of ['ffa', 'timed', 'melee', 'highdmg', 'boss']) assert(!pick(m), m + ' 也選了他'); assert(pick('clash') > 5 && pick('zombie') > 5 && pick('heist') > 5, '兩隊的模式沒有選他');
    let up = 0, songs = 0; for (let g = 0; g < 3; g++) { const w = squad(700 + g, { plain: true }), a = w.bot('A', 'conductor', SX - 150, SY, 0, 'normal'), b = w.bot('B', 'vampire', SX - 60, SY, 0, 'normal'), e = w.bot('C', 'wendigo', SX + 60, SY, 1, 'normal'); w.start(); w.tough(b.p); w.tough(e.p); w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'opd' && v[2] === 2) up++; if (v[0] === 'oms') songs++; }; w.run(sec(70)); assert(!a.lastError, String(a.lastError)); }
    assert(up >= 2 && songs >= 3, `登台 ${up}、演奏 ${songs}`); return `登台 ${up} 次、演奏 ${songs} 首`;
  });
  await test('隊上已經有人在演奏：一般電腦和夢魘的指揮都等他演完，不會蓋掉；演完才接著演自己的', () => {
    for (const lv of ['normal', 'hard', 'nightmare']) {
      const w = squad(900, { plain: true }), a = w.man('真人', 'conductor', SX - 150, SY, 0), b = w.bot('電腦', 'conductor', SX - 120, SY + 60, 0, lv), c = w.bot('C', 'vampire', SX - 60, SY, 0, lv), e = w.man('敵', 'wendigo', SX + 300, SY, 1); w.start(); w.tough(c.p); w.tough(e); mae(w.room, a, { up: 1 }); mae(w.room, b.p, { up: 1 }); w.run(sec(2)); assert(b.p.play, lv + ' 自己一個人的時候要會演奏');
      let cut = 0, own = 0; w.on = (v) => { if (v[0] === 'ome' && v[1] === a.id && v[3] === 3) cut++; if (v[0] === 'oms' && v[1] === b.p.id) own++; }; mae(w.room, a, { song: 1 }); w.run(sec(6)); assert(a.play && !cut && !own, lv + ' 蓋掉了真人的 ' + [cut, own]); mae(w.room, a, { left: 0 }); w.run(sec(3)); assert(own >= 1, lv + ' 之後沒有接著演'); assert(!b.lastError, String(b.lastError));
    }
  });
  await test('打法資料寫齊：自己對每個正式角色、每個正式角色對他、測試用角色、每一種技能', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.conductor; for (const id of all) { assert(B.vs[id] && B.vs[id].note, '少了對 ' + id); assert(Book.BOOK[id].vs.conductor && Book.BOOK[id].vs.conductor.note, id + ' 少了對他'); }
    const RV = require('../server/playbook-rivals.js').RIVALS; for (const k in RV) assert(RV[k].vs.conductor, k); for (const k of CO.skills.concat([POD, DC])) assert(Book.KINDS[k.kind], k.kind);
  });
  await test('夢魘的指揮：在隊伍後面登台、喊「各就各位」並有人守；演奏；快碎了自己先下台', () => {
    let n = 0, called = 0, kept = 0, songs = 0, down = 0, broke = 0;
    for (let g = 0; g < 4; g++) {
      const w = squad(720 + g, { plain: true }), a = w.bot('A', 'conductor', SX - 130, SY, 0), b = w.bot('B', 'wendigo', SX - 60, SY - 20, 0), c = w.bot('C', 'vampire', SX - 60, SY + 30, 0), e = w.man('敵', 'wendigo', SX + 120, SY, 1); w.calm = true; w.start(); w.calm = false; w.tough(e); w.tough(b.p); w.tough(c.p); let on = 0;
      w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'opd') { if (v[2] === 2) { n++; on = 1; } if (v[2] === 3) down++; if (v[2] === 4) broke++; } if (v[0] === 'oms') songs++; }; w.run(sec(22), () => { if (on && [b, c].some((q) => q.mind.tm && q.mind.tm.gard)) kept = kept | (1 << g); });
      called += w.said1(a, 'places').length ? 1 : 0; if (a.p.pod && a.p.pod.ph) { for (let i = 0; i < 90 && a.p.pod; i++) { w.room.damage(a.p, e, 14, { kind: 'bullet', w: WI.baton, dir: 0, kb: 0, stun: 0, x: a.p.x, y: a.p.y, nocrit: true }); w.run(1); } } assert(!a.lastError && !b.lastError, String(a.lastError || b.lastError));
    }
    assert(n >= 3 && called >= 3 && songs >= 3 && kept, JSON.stringify({ n, called, songs, kept })); assert(down >= 2 && down > broke, `先下台 ${down}、被打碎 ${broke}`); return `登台 ${n}、先下台 ${down}、被打碎 ${broke}`;
  });
  await test('真人當指揮：夢魘隊友自己挑一個人守台，不會每個人都去', () => {
    let ok = 0; for (let g = 0; g < 3; g++) { const w = squad(740 + g, { plain: true }), a = w.man('指揮', 'conductor', SX - 90, SY, 0), b = w.bot('B', 'wendigo', SX - 40, SY - 30, 0), c = w.bot('C', 'vampire', SX - 40, SY + 30, 0); w.man('敵', 'wendigo', SX + 260, SY, 1); w.start(); mae(w.room, a, { up: 1 }); w.run(sec(5)); const G = [b, c].filter((q) => q.mind.tm.gard); if (G.length === 1 && w.posts.some((q) => kindOf(q) === 'stagehand')) ok++; }
    assert(ok >= 2, '三場只有 ' + ok + ' 場有一個人守');
  });
  await test('夢魘隊友對準中板的拍子出手；沒有中板就照平常的節奏', () => {
    const share = (song) => { let hit = 0, all = 0; for (let g = 0; g < 4; g++) { const w = squad(760 + g, { plain: true }), a = w.man('指揮', 'conductor', SX - 90, SY - 20, 0), b = w.bot('B', 'wendigo', SX - 40, SY, 0), e = w.man('敵', 'wendigo', SX + 10, SY, 1); w.calm = true; w.start(); w.calm = false; w.tough(e, 0.3); w.tough(b.p); for (let i = 0; i < 12; i++) b.p.ccd[i] = 1e9; mae(w.room, a, { up: 1 }); const play = () => mae(w.room, a, { song: song ? 2 : 1 }); play(); const t0 = a.play.t0;
      w.on = (v) => { if (v[0] !== 'hit' || v[2] !== b.p.id) return; all++; if (Math.abs(BEATS.off(w.room.time - t0)) <= MOD.window + 0.001) hit++; }; w.run(sec(20)); } return all ? hit / all : 0; };
    const y = share(true), z = share(false); assert(y > 0.55 && y > z + 0.15, `有中板 ${y.toFixed(2)}、沒有 ${z.toFixed(2)}`); return `落在拍子上：有中板 ${Math.round(y * 100)}%、沒有 ${Math.round(z * 100)}%`;
  });
  await test('看到敵方的指揮台：喊「先拆台」，有人繞過去打台子', () => {
    let said = 0, hurtPod = 0; for (let g = 0; g < 3; g++) { const w = squad(780 + g, { plain: true }), a = w.bot('A', 'dullahan', SX - 100, SY - 30, 0), b = w.bot('B', 'vampire', SX - 100, SY + 30, 0), e = w.man('敵指揮', 'conductor', SX + 60, SY, 1); w.start(); w.tough(a.p); w.tough(b.p); mae(w.room, e, { up: 1 }); w.run(sec(8)); said += w.posts.filter((q) => kindOf(q) === 'smash').length ? 1 : 0; if (!e.pod || e.pod.hp < 450) hurtPod++; }
    assert(said === 3 && hurtPod >= 2, JSON.stringify({ said, hurtPod }));
  });
  await test('從頭再奏：電腦不為一個人用掉；一次倒下兩個就會放', () => {
    const go = (k) => { let cast = 0; for (let g = 0; g < 3; g++) { const w = squad(800 + g, { plain: true }), a = w.bot('A', 'conductor', SX - 150, SY, 0), ps = [0, 1, 2].map((i) => w.man('隊' + i, 't_tank45', SX - 60, SY - 40 + i * 40, 0)); w.man('敵', 'wendigo', SX + 300, SY, 1); w.start(); mae(w.room, a.p, { up: 1, song: 3, el: 16 }); w.run(sec(2)); for (let i = 0; i < k; i++) w.room.kill(ps[i], null, { w: 0, dir: 0 }); w.on = (v) => { if (v[0] === 'odc' && v[2] === 1) cast++; }; w.run(sec(3)); } return cast; };
    const one = go(1), two = go(2); assert(one === 0 && two === 3, `一個人 ${one}、兩個人 ${two}`);
  });
  await test('夢魘的指揮走完一輪：Q → E → C → 從頭再奏 → 返始詠嘆調 → Q；快到從頭再奏的時候隊友打得大膽一點；返始詠嘆調開放時要下台會按住 V', () => {
    const w = squad(820, { plain: true }), a = w.bot('A', 'conductor', SX - 150, SY, 0), b = w.bot('B', 'wendigo', SX - 60, SY - 20, 0), e = w.man('敵', 'wendigo', SX + 30, SY, 1); w.start(); w.tough(b.p); w.tough(e, 0.2); mae(w.room, a.p, { up: 1 }); const l = []; w.on = (v) => { if (v[1] === a.p.id && (v[0] === 'oms' || (v[0] === 'odc' && v[2] === 2))) l.push(v[0] === 'oms' ? v[2] : 'R'); };
    w.run(sec(235), () => { if (a.p.pod) a.p.pod.hp = 500; }); assert(!a.lastError && !b.lastError, String(a.lastError || b.lastError)); assert(/^1,2,3,R,4,1/.test(l.join()), '順序 ' + l); assert((b.mind.stats.bold || 0) > 0, '隊友沒有大膽一點');
    mae(w.room, a.p, { nx: 5 }); if (a.p.play) w.room.endPlay(a.p, w.room.time, 2); let down = 0; w.on = (v) => { if (v[0] === 'opd' && v[1] === a.p.id && v[2] === 3) down++; }; for (let i = 0; i < 60 && a.p.pod; i++) { a.p.opus.nx = 5; if (a.p.play) a.p.play.t0 -= 0; w.room.damage(a.p, e, 22, { kind: 'bullet', w: WI.baton, dir: 0, kb: 0, stun: 0, x: a.p.x, y: a.p.y, nocrit: true }); w.run(1); } return '一輪 ' + l.join(' ') + '；快碎的時候' + (down ? '先下台了' : '被打碎');
  });
  await test('他說的話用自己的語氣，每一句最多 10 個字', () => {
    const V = LINES.VOICE.conductor, want = { places: '各就各位', forte: '現在，強奏', offbeat: '漏拍了', capo: '從頭來過', curtain: '演出結束' }; for (const k in want) assert(V[k].saw === want[k], k); assert(Object.keys(V).some((k) => /^太慢了/.test(V[k].saw)), '太慢了'); for (const k in V) assert([...V[k].saw].length <= 10, k); assert(LINES.KINDS[LINES.CODE.smash].saw === '先拆台', '先拆台');
  });

  group('不洩漏、其他模式、角色圖、樂譜');
  await test('穿著皮的敵人：慢板、中板、急板的情報、拍子命中都只看得到化名', () => {
    const r = mkRoom({ mode: 'clash' }), a = join(r, '指揮', 'conductor'); r.debug(a, { cmd: 'clash', bots: 0 }); const b = join(r, '皮', 'skinwalker'), c = join(r, '丙', 'vampire'); for (const [p, t] of [[a, 0], [b, 1], [c, 1]]) r.debug(p, { cmd: 'clash', team: t }); run(r, 2); place(r, a, OX, OY); place(r, b, OX + 60, OY); place(r, c, OX + 200, OY); r.debug(b, { cmd: 'skin', of: c.id, wear: 1, left: 20 }); run(r, 2); assert(b.wr, '沒穿上'); const still = () => { for (const q of r.players.values()) if (q.bot) { q.stunUntil = r.time + 1; q.swing = null; q.jug = null; } };      // 補位的電腦不要剛好打到他（V0.67：加了角色之後抽到的電腦不一樣）
    for (const s of [1, 2, 3]) { mae(r, a, { up: 1, song: s }); b.hp = 20; a.evs.length = 0; let vi = null, lo = null; run(r, 75, () => { still(); b.hp = 20; vi = a.snap.vi || vi; lo = a.snap.lo || lo; }); if (!b.wr) throw new Error('露餡了'); const list = (s === 1 ? vi : s === 3 ? lo : (ev(a, 'opg')[0] || [0, 0, []])[2]) || []; assert(list.length, '沒有情報 ' + s); assert(!list.some((q) => q[0] === b.id), '第 ' + s + ' 首洩漏了真的編號'); }
  });
  await test('遇到歌利亞：慢板拖不慢他；大劍四刀拆台、推不動台子；台上的指揮不能被抓去擲；從頭再奏不會讓他的勇士提早結束', () => {
    const r = mkRoom({ mode: 'clash' }), a = join(r, '指揮', 'conductor'); r.debug(a, { cmd: 'clash', bots: 0 }); const g = join(r, '歌', 'goliath'), h = join(r, '敵歌', 'goliath'), t = join(r, '敵', 't_tank45');
    for (const [p, k] of [[a, 0], [g, 0], [h, 1], [t, 1]]) r.debug(p, { cmd: 'clash', team: k }); run(r, 1); const back = () => { place(r, a, OX, OY, 0); place(r, g, OX - 30, OY, 0); place(r, h, OX + 40, OY, Math.PI); place(r, t, OX, OY + 220, 0); for (const p of [a, g, h, t]) mae(r, p, { clear: 1 }); r.debug(g, { cmd: 'goliath', clear: 1 }); r.debug(h, { cmd: 'goliath', clear: 1 }); mae(r, a, { up: 1 }); run(r, 1); };
    back(); mae(r, a, { song: 1 }); run(r, 1); const sword = WEAPONS[WI.colossusblade]; near(r.slowOf(h), 1, 0.001, '慢板拖慢了歌利亞'); near(r.slowOf(t), 0.8, 0.001, '一般人'); near(r.attackCd(h, sword), sword.cooldown, 0.01, '攻速');
    back(); let n = 0; const seen = a.evs.length; h.in.aim = Math.PI; h.in.bits = IN.FIRE; run(r, sec(14), () => { a.hp = a.maxHp; h.hp = h.maxHp; if (a.pod) assert(a.x === OX && a.y === OY && !a.skid, '台子被推動了'); return !a.pod; }); h.in.bits = 0; n = a.evs.slice(seen).filter((e) => e[0] === 'hit' && e[2] === h.id && e[1] === a.id).length; assert(!a.pod && n === 4, '砍了 ' + n + ' 刀');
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
  await test('返始詠嘆調、從頭再奏的資料：巨響之前的主題剛好 1.5 秒、蜂鳴器有上限；錄音檔、出處齊全', () => {
    const SC = require('../public/js/score.js'), root = path.join(__dirname, '..'), cr = fs.readFileSync(path.join(root, 'public/audio/CREDITS.txt'), 'utf8'), html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8'), rd = fs.readFileSync(path.join(root, 'README.md'), 'utf8'); assert(Math.abs((SC.CAPO.length + 1) * SC.STEP8 - DC.cast) < 1e-9 && SC.CAPO.join() === 'C4,C4,E4,E4,G4,G4,E4' && SC.BUZZ <= 0.35, '從頭再奏');
    let n = 0; for (const F of SC.FILES.slice(1)) { const p = path.join(root, 'public', F.src), has = fs.existsSync(p); assert(has === F.len > 0, F.src + ' 的長度沒有寫對'); if (!has) continue; n++; assert(cr.includes(path.basename(F.src)), 'CREDITS.txt 沒有 ' + F.src); assert(fs.statSync(p).size < 800 * 1024, '太大'); }
    for (const q of [/Paul Pitman/, /Damrosch/, /Martin Grütter/, /Cantores Carmeli Linz/, /by-sa\/4\.0/, /by\/3\.0/]) assert(q.test(cr) && q.test(html) && q.test(rd), '出處不齊 ' + q); assert(n === 4, '只有 ' + n + ' 首'); return n + ' 首有錄音';
  });
  await test('樂譜：四首合成版都是整圈接得起來', () => {
    const T = require('../public/js/score.js').TUNES; assert(T.length === 5); for (const t of T.slice(1)) for (const v of t.voices) { let end = 0; for (const n of v.n) { assert(Number.isFinite(n[1]) && n[2] > 0, '音符'); end = Math.max(end, n[1] + n[2]); } near(end, t.len, 1e-6, '長度'); }
    assert(T[2].beats, '拍子'); near(T[1].grid, 1, 1e-9, '慢板'); near(T[3].grid, 1 / 3, 1e-9, '急板');
  });
  finish();
})();
