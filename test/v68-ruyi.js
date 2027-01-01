'use strict';
/*
 * PIXEL ARENA - 正式角色「如意」（V0.68）的測試（使用者指定：簡單測試）
 *
 * 和 test/v67-imperial.js 同一套做法：直接在這個行程裡開房間（server/room.js，團隊擊倒賽），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:ruyi        RY_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), MODES = require('../shared/modes.js');
const { Room } = require('../server/room.js'), { BOONS } = require('../server/ruyi.js');
const test = (n, f) => (process.env.RY_ONLY && n.indexOf(process.env.RY_ONLY) < 0 ? null : H.test(n, f));
const RY = CH.get('ruyi'), [PEARL, REND] = RY.skills, WC = W.weaponConfig, Q = IN.SKILL, E = IN.SKILL2;

CH.define({ id: 't_tank68', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_save68', name: '測試保命', stats: { hp: 100 }, weapons: ['dagger'], rally: { name: '保命', uses: 1, heal: 0.5, invuln: 1 } });
const OPEN = require('../shared/map.js').create({ id: 't_open68', name: '空地', theme: 'ruins', W: 120, H: 40, base: '.', build(h) { h.hollow(0, 0, 119, 39, '.'); for (let i = 0; i < 6; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open68 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'clash', team: 0 }, opts || {})); if (r.sides) r.sides.sync = () => {}; r.map = OPEN; r.setupMap(); return r; }      // 不補電腦
function join(room, name, id, team) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: W.Loadout ? undefined : null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; if (team !== undefined) p.team = team; p.side68 = team;
  room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) { if (p.side68 !== undefined) p.team = p.side68; if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]); }
    room.step(); room.broadcast(); if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 2); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' }); room.debug(p, { cmd: 'ruyi', clear: 1, luck: 1 });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 300, OY = 250, lost = (p) => Math.round(p.maxHp - p.hp);
const hurt = (room, v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'skill', w: WC.charSkillW, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));

(async () => {
  console.log('PIXEL ARENA 正式角色「如意」測試');
  const room = mkRoom(), A = join(room, '如意', 'ruyi', 0), M = join(room, '隊友', 't_tank68', 0), N = join(room, '隊友二', 't_tank68', 0), X = join(room, '敵', 't_tank68', 1);
  function set() { room.zones.length = 0; X.sh = null; place(room, A, OX, OY, 0); place(room, M, OX - 60, OY, 0); place(room, N, 1600, 500, 0); place(room, X, OX + 200, OY, Math.PI); run(room, 1); for (const p of [A, M, N, X]) p.evs.length = 0; }
  run(room, 3); if (process.env.RY_DBG) console.log([...room.players.values()].map((p) => p.name + ':' + p.chr.id + ':' + p.team).join(' '), room.match.state);

  group('設定檔與限制');
  await test('數值照需求；寶珠和高山流水登記成增益', () => {
    assert(!RY.test && CH.visible(false).some((c) => c.id === 'ruyi') && RY.idx === CH.get('imperial').idx + 1, '正式角色，接在禁軍後面');
    assert(RY.stats.hp === 90 && RY.stats.speed === 96 && RY.silent && RY.noArmor && RY.needMates && RY.serene, '數值、限制');
    assert(PEARL.cooldown === 20 && PEARL.armor === 50 && PEARL.taken === 0.85 && PEARL.reflect === 0.1 && PEARL.reflectDamage === 0.5, 'Q');
    assert(REND.cooldown === 60 && REND.need === 0.4 && REND.respawn === 20 && REND.duration === 20, 'E');
    const B = RY.strings; assert(B.time === 12 && B.move === 0.2 && B.guard === 0.2 && B.heal === 4 && B.haste === 2 && B.pearl === 25, '伯牙絕弦');
    for (const k of ['jd', 'srn', 'str']) assert(ST.BUFF.some((d) => d.key === k), k + ' 沒登記');
  });
  await test('沒有普攻；背心穿不上、護甲片撿不了；沒有隊友的模式選不了', () => {
    set(); place(room, X, OX + 12, OY, Math.PI); A.in.bits = IN.FIRE; run(room, sec(1.5)); A.in.bits = 0; assert(lost(X) === 0 && !ev(A, 'sw').length, '左鍵打得到人');
    const lo = W.Loadout.normalize({ c: 'ruyi', t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' } }); assert(lo.e.b === null && lo.e.h === 'helmet' && lo.t === 'frag', '配置：' + JSON.stringify(lo));
    A.armor = 30; run(room, 2); assert(A.armor === 0, '護甲留著');
    const ids = Object.keys(MODES.list).filter((m) => CH.unfit(RY, MODES.get(m))); for (const m of ['ffa', 'timed', 'melee', 'highdmg']) assert(ids.indexOf(m) >= 0, m); for (const m of ['clash', 'zombie', 'boss', 'heist']) assert(ids.indexOf(m) < 0, m);
    const r = mkRoom({ mode: 'ffa' }), sock = { id: 'q', emit() {} }, p = r.addPlayer(sock, '甲', { loadout: { c: 'ruyi', t: 'frag', e: {} }, rk: 'q' }); assert(p.chr.id === CH.defaultId, '自由混戰進得去：' + p.chr.id);
  });

  group('高山流水');
  await test('每一種負面狀態都留不住；擊退、暈眩無效；傷害照常', () => {
    set(); const T = room.time + 5, obj = { until: T, by: X.id, bysid: X.sid, o: X.id, osid: X.sid, n: 2, slow: 0.5, mult: 0.5, taken: 1.3, next: T, a: X.id, sid: X.sid, dps: 1, tick: 1, acc: 0, add: 0.2, sight: 80, weaken: 0.2, bonus: 0.2, x: A.x, y: A.y };
    for (const d of ST.BAD) {
      if (d.key === 'link' || d.key === 'charm') continue;
      A[d.key] = d.off === 'one' ? 0.5 : d.time ? T : d.key === 'bleeds' ? [{ a: X.id, sid: X.sid, until: T, next: T, dps: 1, tick: 1, acc: 0 }] : d.key === 'mth' ? { l: { n: 2, until: T }, d: { n: 2, until: T }, by: X.id, sid: X.sid } : d.key === 'xc' ? [{ f: 0, until: T }] : d.key === 'eqn' ? [] : Object.assign({}, obj);
      run(room, 1); const v = A[d.key]; assert(d.off === 'one' ? v === 1 : !v, d.name + ' 還在');
    }
    hurt(room, A, X, 20, { kb: 400, stun: 2 }); assert(lost(A) === 20 && A.kvx === 0 && A.stunUntil === 0 && A.flinchUntil === 0, '傷害 ' + lost(A) + '、擊退 ' + A.kvx);
    for (const f of ['applyFear', 'applyMute', 'applyBleed', 'applyCharm', 'panic']) { A.evs.length = 0; room[f](A, X, {}, 1, room.time); } assert(!A.fear && !A.mute && !A.bleeds && !A.charm && !A.pan, '入口沒擋住'); run(room, sec(0.6)); A.ynAt = 0; A.evs.length = 0; room.applyMute(A, X, 3, room.time); run(room, 1); assert(ev(A, 'Yim').length === 1, '沒有水紋');
  });
  await test('抓不住、拉不動；咒印、蝴蝶、快感疊不上去', () => {
    set(); assert(room.steadfast(A) && !room.steadfast(M), 'steadfast');
    room.applyMark(A, { id: X.id, chr: CH.get('lich') }, room.time); room.addMoth(A, { id: X.id, sid: X.sid, chr: CH.get('banshee') }, true, 3, room.time); room.addBliss(A, { id: X.id, sid: X.sid, chr: CH.get('happyrose') }, 3, room.time); assert(!A.mk && !A.mth && !A.bls, '層數');
    room.debug(X, { cmd: 'char', id: 'lich' }); place(room, X, OX + 120, OY, Math.PI); room.debug(X, { cmd: 'set', i: 1 }); X.in.d = 90; place(room, M, OX, OY + 30, 0); run(room, 1); const ax = A.x; const mx = M.x, my = M.y; tap(room, X, Q); run(room, sec(2)); assert(Math.hypot(A.x - ax, A.y - OY) < 0.5, '被吸走 ' + (A.x - ax)); assert(Math.hypot(M.x - mx, M.y - my) > 5, '隊友應該被吸得動'); room.zones.length = 0; room.debug(X, { cmd: 'char', id: 't_tank68' });
  });

  group('Q 如意寶珠');
  await test('自己和全場隊友各一顆、不限距離；敵人沒有；冷卻 20 秒；再放只補滿', () => {
    set(); tap(room, A, Q); for (const p of [A, M, N]) assert(p.jd === 50, p.name + ' ' + p.jd); assert(X.jd === 0, '敵人也有'); near(A.ccd[PEARL.cdUid] - room.time, 20, 0.3, '冷卻');
    const row = A.snap.ryu.find((r) => r[0] === N.id); assert(row && row[1] === 50 && row[2] === 50, '遠處隊友的寶珠沒送給畫面：' + JSON.stringify(A.snap.ryu)); const far = (X.snap.ryu || []).filter((r) => !X.snap.p.some((q) => q[0] === r[0])); assert(!far.length, '敵人知道看不到的人：' + JSON.stringify(far));
    M.jd = 12; run(room, 10); room.debug(A, { cmd: 'cd0' }); tap(room, A, Q); assert(M.jd === 50 && A.jd === 50, '補滿：' + M.jd + '、' + A.jd);
  });
  await test('傷害 −15% 後先扣寶珠；無視護甲、固定傷害也擋；真實傷害打折但不扣；歸零就碎', () => {
    set(); tap(room, A, Q); M.armor = 50; M.yrl = 1; hurt(room, M, X, 20); assert(M.jd === 33 && M.armor === 50 && lost(M) === 0, '一般：' + M.jd); hurt(room, M, X, 10, { pure: true, pierce: true }); assert(M.jd === 24 && lost(M) === 0, '固定傷害：' + M.jd);
    hurt(room, M, X, 20, { raw: true, pure: true }); assert(M.jd === 24 && lost(M) === 17, '真實傷害：' + M.jd + '、' + lost(M));
    M.armor = 0; hurt(room, M, X, 40); assert(M.jd === 0 && !M.jk && lost(M) === 27, '打碎：' + lost(M)); hurt(room, M, X, 20); assert(lost(M) === 47, '碎了之後還在減傷：' + lost(M));
  });
  await test('一成機率還一半；持續傷害不觸發；反彈不會再被反彈', () => {
    set(); tap(room, A, Q); M.yrl = 0; room.debug(X, { cmd: 'ruyi', jade: 50, luck: 0 }); hurt(room, M, X, 40); assert(M.jd === 16 && X.jd === 50 - 14 && lost(M) === 0, '反彈 17 × 0.85 = 14：' + X.jd + '、' + M.jd); X.jd = 0; X.jk = null;
    hurt(room, M, X, 10, { nocombo: true }); assert(lost(X) === 0, '持續傷害也反彈'); M.jd = 50; M.jk = PEARL; M.yrl = -1; const rnd = Math.random; let n = 0; const T = 4000; X.hp = X.maxHp; try { for (let i = 0; i < T; i++) { M.jd = 50; M.jk = PEARL; const h = X.hp; hurt(room, M, X, 10); if (X.hp < h) { n++; X.hp = X.maxHp; } } } finally { Math.random = rnd; } assert(n / T > 0.08 && n / T < 0.12, '機率 ' + n / T);
  });

  group('伯牙絕弦');
  await test('隊友倒下得到一種、12 秒；敵人倒下沒有；不同的並存、相同的重新計時', () => {
    set(); room.kill(X, null, { w: 0, dir: 0 }); run(room, 1); assert(!A.str, '敵人倒下也觸發'); room.kill(M, X, { w: 0, dir: 0 }); run(room, 1); const e = ev(A, 'Yst')[0]; assert(e && e[1] === A.id && S(room, A).boons[0] === BOONS[e[2]], '沒有觸發'); near(A.str[BOONS[e[2]]] - room.time, 12, 0.2, '秒數');
    for (const i of [0, 1]) room.debug(A, { cmd: 'ruyi', boon: i }); assert(S(room, A).boons.length >= 2, '不能並存'); const t = A.str.move; run(room, sec(1)); room.debug(A, { cmd: 'ruyi', boon: 0 }); near(A.str.move - t, 1, 0.1, '重新計時'); run(room, sec(12.2)); assert(!A.str, '沒有結束');
  });
  await test('五種各自的效果', () => {
    const only = (i) => { set(); room.debug(A, { cmd: 'ruyi', boon: i }); }; set(); const base = room.modsOf(A, room.time).mult;
    only(0); near(room.modsOf(A, room.time).mult / base, 1.2, 0.001, '移速'); only(1); hurt(room, A, X, 50); assert(lost(A) === 40, '減傷：' + lost(A));
    only(2); A.hp = 20; run(room, sec(5)); near(A.hp, 40, 1, '回復'); only(3); tap(room, A, Q); const c = A.ccd[PEARL.cdUid] - room.time; run(room, sec(5)); near(c - (A.ccd[PEARL.cdUid] - room.time), 10, 0.3, '冷卻加倍');
    only(4); tap(room, A, Q); assert(M.jd === 75 && A.jd === 75 && M.jdm === 75, '+25：' + M.jd); run(room, 10); room.debug(A, { cmd: 'cd0' }); M.jd = 10; tap(room, A, Q); assert(M.jd === 50 && A.jd === 75, '只有下一次：' + M.jd + '、' + A.jd);
  });

  group('E 肝腸寸斷');
  await test('自己倒下、20 秒後復活、對方不得分；隊友高山流水 20 秒並清掉負面狀態', () => {
    set(); const s0 = room.sides.score.slice(), k = X.kills; room.applyMute(M, X, 9, room.time); M.stunUntil = room.time + 9; room.grab68 = 1; tap(room, A, E); assert(!A.alive, '沒有倒下'); near(A.respawnAt - room.time, 20, 0.2, '復活'); assert(room.sides.score.join() === s0.join() && X.kills === k, '對方得分'); near(A.ccd[REND.cdUid] - room.time, 60, 0.3, '冷卻');
    for (const p of [M, N]) near(p.srn.until - room.time, 20, 0.2, p.name); assert(!M.mute && M.stunUntil <= room.time && !X.srn, '沒有清掉'); M.hp = M.maxHp; hurt(room, M, X, 30, { kb: 500, stun: 3 }); run(room, 1); assert(lost(M) === 30 && M.kvx === 0 && M.stunUntil <= room.time, '隊友沒有免疫');
    run(room, sec(19.3)); assert(!A.alive && room.serene(M), '太早'); run(room, sec(1.2)); assert(A.alive && !room.serene(M), '復活 ' + A.alive); assert(A.ccd[REND.cdUid] - room.time > 35, '冷卻被重置');
  });
  await test('生命不夠、沒有活著的隊友：不發動、不進冷卻；保命被動擋不下；正被抓住的隊友脫身', () => {
    set(); A.hp = Math.ceil(A.maxHp * 0.4) - 1; tap(room, A, E); assert(A.alive && A.ccd[REND.cdUid] <= room.time && ev(A, 'cs', (e) => e[2] === 0 && e[3] === 1).length, '生命不夠也發動'); A.hp = A.maxHp; room.kill(M, null, { w: 0, dir: 0 }); room.kill(N, null, { w: 0, dir: 0 }); tap(room, A, E); assert(A.alive && ev(A, 'cs', (e) => e[2] === 0 && e[3] === 2).length, '沒有隊友也發動');
    set(); A.chr = Object.assign({}, RY, { rally: CH.get('t_save68').rally }); M.grabbedBy = X.id; X.fs = { id: 'gnaw', cfg: { recover: 0, holdDist: 10, hitTimes: [], damages: [], duration: 9 }, code: 0, ck: null, slot: 0, uid: 0, target: M.id, t0: room.time, n: 0, aim: 0 }; A.in.bits = E; run(room, 1); A.in.bits = 0; assert(!A.alive, '保命被動擋下來了'); assert(!M.grabbedBy && !X.fs, '隊友還被抓著'); A.chr = RY;
  });
  finish();
})();
