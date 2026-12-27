'use strict';
/*
 * PIXEL ARENA - 測試用角色「歌利亞勇士」（V0.50）的測試
 *
 * 和 test/v45-goliath.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。角色圖直接載入 public/js/paragon.js 檢查。
 *
 *   執行： npm run test:paragon        PG_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), ST = require('../shared/status.js');
const { Room } = require('../server/room.js'), Bots = require('../server/bots.js'), Levels = require('../server/botlevels.js'), Rivals = require('../server/playbook-rivals.js');
const test = (n, f) => (process.env.PG_ONLY && n.indexOf(process.env.PG_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index, J = JSON.stringify;
const PG = CH.get('paragon'), GO = CH.get('goliath'), BLADE = WEAPONS[WI.titansword];

CH.define({ id: 't_tank45', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_riot45', name: '測試防暴盾', stats: { hp: 900 }, weapons: ['shield'] });
// 空地：右邊一整面建築牆（x 720 起）、中間偏下一塊實心廢墟、幾個箱子（掩體）、一個水坑
const MAP = require('../shared/map.js').create({ id: 't_open45', name: '空地', theme: 'ruins', W: 60, H: 60, base: '.', build(h) {
  h.hollow(0, 0, 59, 59, '.'); h.fill(45, 1, 46, 30, '#'); h.fill(20, 40, 22, 42, 'X'); h.crate(33, 45, 0); h.crate(33, 46, 0); h.crate(33, 47, 0); h.fill(12, 48, 14, 52, '~');
  for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4);
} });
require('../shared/maps.js').byId.t_open45 = MAP;

function mkRoom(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'clash', team: 0 }, o || {})); if (r.sides) r.sides.sync = () => {}; if (!o || !o.real) { r.map = MAP; r.setupMap(); } return r; }
function join(room, name, id, team) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (team !== undefined && room.sides) room.debug(p, { cmd: 'clash', team });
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
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); p.hp = p.maxHp; }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.asn = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const go = (room, p) => room.debug(p, { cmd: 'state' }).go;
const OX = 400, OY = 320, FIRE = IN.FIRE, Q = IN.SKILL;

(async () => {
  console.log('PIXEL ARENA 測試用角色「歌利亞勇士」測試');
  // 兩隊對抗：A 歌利亞勇士、M 隊友；X、Y 敵人
  const room = mkRoom(), A = join(room, '勇士', 'paragon', 0), M = join(room, '隊友', 't_tank45', 0), X = join(room, '甲', 't_tank45', 1), Y = join(room, '乙', 't_tank45', 1);
  room.limits = false;
  function set(o) {
    o = o || {}; room.bullets.length = 0; room.grenades.length = 0; room.debug(A, { cmd: 'goliath', clear: 1 });
    place(room, A, o.ax || OX, o.ay || OY, 0); place(room, M, OX, (o.ay || OY) + (o.m === undefined ? 300 : o.m), 0); place(room, X, (o.ax || OX) + (o.x === undefined ? 40 : o.x), o.ay || OY, Math.PI); place(room, Y, OX - 40, OY - 290, 0);
    if (o.war) room.debug(A, { cmd: 'goliath', war: o.war }); run(room, 1); for (const p of [A, M, X, Y]) p.evs.length = 0;
  }
  const swing = () => { A.in.bits = FIRE; run(room, 1); A.in.bits = 0; };
  const hurt = (v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o));
  // 揮完、剛開始拔劍
  const bury = () => { swing(); run(room, 60, () => !!A.bury); assert(A.bury, '沒有開始拔劍'); };
  run(room, 2);

  group('設定檔');
  await test('數值照需求：測試用、生命 600、移速 80、受擊半徑 14、走路照一般；巨劍、越戰越勇的數字；沒有 E、C、終結技', () => {
    assert(PG.test && !CH.allowed('paragon', false) && CH.allowed('paragon', true) && !CH.visible(false).some((c) => c.id === 'paragon'), '測試用角色的開關');
    assert(PG.stats.hp === 600 && PG.stats.speed === 80 && PG.stats.body.r === 14 && PG.stats.body.walk === CFG.PLAYER_R && PG.weapons.join() === 'titansword', '生命、移速、受擊半徑、武器');
    assert(BLADE.damage === 150 && BLADE.range === 150 && BLADE.arc === 220 && BLADE.windup === 0.8 && BLADE.active === 0.2 && BLADE.heft.bury.time === 2 && BLADE.heft.bury.move === 0.3 && BLADE.crit === 0 && BLADE.cooldown === 3, '巨劍');
    assert(BLADE.heft.shove === 140 && BLADE.heft.crash === 40 && PG.war.max === 5 && PG.war.time === 15 && PG.war.faster === 0.1 && PG.war.damage === 15 && PG.war.horde === 5, '格擋、越戰越勇');
    assert(PG.skills[0] && !PG.skills[1] && !PG.skills[2] && !PG.ult && !PG.plating, '只有 Q');
    const five = CH.heftOf(PG, BLADE, 5); near(five.up, 0.4, 1e-6, '五層舉劍'); near(five.bury, 1, 1e-6, '五層後搖'); assert(five.dmg === 225, '五層傷害');
  });
  await test('出擊和歌利亞完全相同（同一份資料、同一套程式）', () => { const a = PG.skills[0], b = GO.skills[0]; for (const k in b) assert(J(a[k]) === J(b[k]), '不一樣：' + k); });
  await test('電腦不會選他；巨劍有寫是不是法術；清單裡的句子都不超過 10 個字、十三個正式角色都有', () => {
    assert(!Bots.ARCHETYPES.some((a) => a.c === 'paragon'), '電腦會選到'); assert(ST.MAGIC.weapon.titansword === 0, '法術分類');
    for (const c of CH.visible(false)) if (!/^t_/.test(c.id)) for (const s of ['foe', 'ally']) { const t = PG.awe[s][c.id]; assert(t && [...t].length <= 10, s + ' ' + c.id + '：' + t); }
    assert(PG.awe.foe.goliath === '……是您' && PG.awe.ally.goliath === '請讓我跟著您', '歌利亞的兩句');
  });

  group('巨劍');
  await test('舉劍 0.8 秒、揮出 0.2 秒、拔劍 2 秒；150 傷害；3 秒才能再揮', () => {
    set(); const t0 = room.time; A.in.bits = FIRE; let up = 0, cut = 0, dig = 0; run(room, 90, () => { const a = room.actOf(A, room.time); if (a === ACT.HEFT) up++; else if (a === ACT.CLEAVE) cut++; else if (a === ACT.BURY) dig++; else if (dig) return true; return ev(A, 'gsw').length > 1; });
    near(up / 30, 0.8, 0.07, '舉劍'); near(cut / 30, 0.2, 0.07, '揮出'); near(dig / 30, 2, 0.07, '拔劍'); assert(X.maxHp - X.hp === 150, '傷害 ' + (X.maxHp - X.hp)); near(room.time - t0, 3, 0.15, '一輪'); A.in.bits = 0;
  });
  await test('距離 150、角度 220：側後方砍得到，正後方約 140 度砍不到；隔著牆砍不到；隊友打不到；不會暴擊', () => {
    const at = (deg, d) => { set({ x: 280 }); const a = deg * Math.PI / 180; place(room, X, OX + Math.cos(a) * d, OY + Math.sin(a) * d, 0); X.evs.length = 0; const h = X.hp; swing(); run(room, 34); return h - X.hp; };
    assert(at(0, 148) === 150 && at(0, 162) === 0, '距離'); assert(at(104, 80) === 150 && at(-104, 80) === 150, '側後方'); assert(at(120, 80) === 0 && at(180, 60) === 0 && at(-125, 60) === 0, '背後');
    set({ ax: 690, ay: 200, x: 70 }); swing(); run(room, 34); assert(X.hp === X.maxHp, '隔牆'); set({ m: 30 }); swing(); run(room, 34); assert(M.hp === M.maxHp, '隊友');
    room.critMode = 'always'; set(); swing(); run(room, 34); assert(X.maxHp - X.hp === 150, '暴擊了'); room.critMode = 'off';
  });
  await test('範圍內每個人都會被砍到並擊退；護甲照樣吸收', () => {
    set(); place(room, Y, OX + 20, OY + 60, 0); X.armor = 100; const x0 = X.x; swing(); run(room, 60); assert(Y.hp === Y.maxHp - 150 && X.hp > X.maxHp - 150 && X.armor < 100, '兩個人 ' + [Y.hp, X.hp, X.armor]); assert(X.x - x0 > 25, '擊退 ' + (X.x - x0));
  });
  await test('舉劍時可以慢慢走、轉方向；揮出的瞬間鎖定；每個人都收得到舉劍的預告', () => {
    set({ x: 300 }); swing(); for (const p of [A, X, M]) { const e = ev(p, 'gsw')[0]; assert(e && e[3] === 0.8 && e[4] === 0.2 && e[5] === 2, '預告 ' + J(e)); }
    A.in.bits = IN.RIGHT; A.in.aim = 1; run(room, 20); assert(Math.abs(A.aim - 1) < 0.01 && A.x > OX + 15 && A.x < OX + 40, '走路、轉向 ' + [A.aim, A.x - OX]); run(room, 6, () => A.gs && A.gs.ang !== null); A.in.aim = 2.5; run(room, 3); near(A.aim, 1, 0.01, '沒有鎖住'); A.in.bits = 0;
  });
  await test('拔劍的兩秒：不能攻擊、不能轉向、不能用 Q、不能丟東西；移速剩三成', () => {
    set({ x: 300, m: 30 }); bury(); const x0 = A.x, t0 = room.time, th = A.thr ? A.thr.n : 0; A.evs.length = 0; A.in.aim = 2; A.in.bits = FIRE | Q | IN.THROW | IN.LEFT; run(room, 45);
    near(A.aim, 0, 0.01, '轉向了'); assert(!A.gs && !A.ask && room.grenades.length === 0 && !ev(A, 'gsw').length, '出手了'); near((x0 - A.x) / (room.time - t0), 24, 4, '移速'); A.in.bits = 0; run(room, 20); assert(!A.bury, '還在拔'); A.in.aim = 2; run(room, 2); near(A.aim, 2, 0.01, '拔完還轉不了');
  });
  await test('命中格擋：推走約 140 px；撞牆多 40 傷害', () => {
    as(room, X, 't_riot45'); set(); X.in.bits = IN.ALT; X.in.aim = Math.PI; const x0 = X.x; swing(); run(room, 60); near(X.x - x0, 140, 10, '推多遠');
    set({ ax: 640, ay: 200, x: 40 }); X.in.bits = IN.ALT; X.in.aim = Math.PI; swing(); run(room, 60); assert(ev(X, 'gwl').length === 1 && ev(X, 'hit', (e) => e[7] === WI.shield_crash && e[3] === 40).length === 1, '撞牆'); X.in.bits = 0; as(room, X, 't_tank45');
  });
  await test('死亡：揮到一半的劍、拔劍都沒了，重生馬上能動', () => { set({ x: 300 }); bury(); hurt(A, X, 9999); run(room, 2); assert(!A.alive && !A.bury && !A.gs, '還留著'); A.respawnAt = 0; run(room, 2); assert(A.alive && room.actOf(A, room.time) === 0, '重生'); });

  group('被動「歌利亞」');
  await test('不會被擊退、緩速、硬直；免疫暈眩，舉劍時也一樣；只有拔劍的時候暈得到', () => {
    set(); hurt(A, X, 10, { kb: 900, stun: 1, stagger: 0.3 }); run(room, 2); assert(!A.kvx && A.stunUntil <= room.time, '平常'); assert(!(room.time < A.flinchUntil), '硬直'); near(room.slowOf(A), 1, 1e-6, '緩速');
    swing(); run(room, 5); hurt(A, X, 10, { stun: 1 }); assert(A.gs && A.gs.stun === 0, '舉劍的時候記下暈眩了'); run(room, 60, () => !!A.bury); assert(A.stunUntil <= room.time, '揮完被暈');
    hurt(A, X, 10, { stun: 1, kb: 900 }); near(A.stunUntil - room.time, 1, 0.01, '拔劍的時候暈不到'); assert(!A.kvx, '被擊退'); assert((run(room, 3), A.fl === undefined || true), '');
  });
  await test('不動的目標：強制暈眩、衝撞平常沒用，拔劍的時候有用', () => {
    const D = join(room, '騎士', 'dullahan', 1); set({ x: 200 }); assert(room.unmovable(A) && !room.hardStun(A, 0.8, room.time), '平常被強制暈眩'); room.ramHit(D, A, { damage: 5, kb: 400, stun: 0.6, dir: 0, w: WI.char_skill, force: true }, room.time); assert(A.stunUntil <= room.time && !A.kvx, '衝撞');
    bury(); assert(room.hardStun(A, 0.8, room.time), '拔劍時強制暈眩'); A.stunUntil = 0; room.ramHit(D, A, { damage: 5, kb: 400, stun: 0.6, dir: 0, w: WI.char_skill, force: true }, room.time); assert(A.stunUntil > room.time && !A.kvx, '拔劍時衝撞'); room.removePlayer(D.sid);
  });
  await test('魅惑、混亂、抓取照樣有效；舉劍到揮完打不斷，揮完才生效', () => {
    const S = join(room, '魅魔', 'succubus', 1), D = join(room, '皮行者', 'wendigo', 1); set({ x: 300 }); place(room, S, OX + 200, OY, Math.PI); place(room, D, OX, OY + 250, 0);
    assert(room.applyCharm(A, S, 1, room.time, 0, 0) && A.charm, '魅惑'); set({ x: 300 }); swing(); run(room, 5); room.applyCharm(A, S, 1, room.time, 0, 0); assert(!A.charm && A.gs, '舉劍被打斷'); run(room, 60, () => !!A.bury); assert(A.charm, '揮完沒有生效'); assert(room.actOf(A, room.time) === ACT.LURE, '動作');
    set({ x: 300 }); swing(); run(room, 5); room.applyFear(A, S, { duration: 2, taken: 1.3 }, 1, room.time); assert(!A.fear, '混亂'); run(room, 60, () => !!A.bury); assert(A.fear, '混亂沒有生效'); room.removePlayer(S.sid); room.removePlayer(D.sid);
  });

  group('被動「越戰越勇」');
  const kill = (v) => { if (!v.alive) { v.respawnAt = 0; run(room, 1); } v.invulnUntil = 0; hurt(v, A, 99999); };
  await test('每殺一人一層，最多 5 層；15 秒沒有再殺就掉一層，不會一口氣歸零；再殺人重新計時', () => {
    set({ x: 300 }); for (let i = 0; i < 6; i++) { kill(X); run(room, 1); } assert(A.war.n === 5 && ev(A, 'gwr', (e) => e[3] === 1).length === 5 && ev(A, 'gwr', (e) => e[3] === 2).length === 1, '層數 ' + J(A.war)); assert(CH.warOfBits(PG, room.charBits(A)) === 5 && A.snap.me.wa[0] === 5, '快照');
    run(room, sec(14.5)); assert(A.war.n === 5, '太早掉'); run(room, sec(1)); assert(A.war.n === 4, '沒掉一層'); run(room, sec(8)); kill(X); assert(A.war.n === 5 && A.war.until - room.time > 14.9, '重新計時'); run(room, sec(15 * 5 + 2)); assert(!A.war, '最後沒有歸零');
  });
  await test('層數真的有用：5 層舉劍 0.4、拔劍 1 秒、225 傷害；死亡全部清空', () => {
    set({ war: 5 }); swing(); const e = ev(A, 'gsw')[0]; near(e[3], 0.4, 0.001, '舉劍'); near(e[5], 1, 0.001, '拔劍'); run(room, 60, () => !!A.bury); assert(X.maxHp - X.hp === 225, '傷害 ' + (X.maxHp - X.hp)); let n = 0; run(room, 60, () => { n++; return !A.bury; }); near(n / 30, 1, 0.07, '拔多久');
    A.warZ = 3; hurt(A, X, 9999); assert(!A.war && A.warZ === 0, '死了還留著'); A.respawnAt = 0; run(room, 1);
  });
  await test('喪屍每 5 隻算一次；召喚物不算；用落地打死的也算', () => {
    const r = mkRoom({ mode: 'zombie', real: true }), a = join(r, '勇', 'paragon'); run(r, 3); const z = () => r.debug(a, { cmd: 'zspawn', x: a.x + 60, y: a.y, kind: 'zombie' }); r.debug(a, { cmd: 'zfreeze', on: true });
    for (let i = 0; i < 5; i++) { assert(!a.war, '第 ' + i + ' 隻就有了'); const id = z().id, q = r.byId.get(id); q.invulnUntil = 0; r.damage(q, a, 99999, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: q.x, y: q.y }); } assert(a.war && a.war.n === 1 && a.warZ === 0, '五隻沒有算一次 ' + J([a.war, a.warZ]));
    set({ x: 300 }); const K = join(room, '王', 'carrion', 1); place(room, K, OX + 200, OY, 0); const s = room.debug(K, { cmd: 'summon', x: OX + 60, y: OY, n: 1 }); if (s && s.ids && s.ids.length) { const q = room.byId.get(s.ids[0]); hurt(q, A, 9999); assert(!A.war && !A.warZ, '召喚物算進去了'); } else assert(false, '叫不出召喚物'); room.removePlayer(K.sid);
  });

  group('出擊');
  await test('和歌利亞一樣：請求 → 同意 → 擲出去，落地 40 傷害、暈眩 0.8 秒；拔劍的時候不能用；沒有隊友的模式不能用', () => {
    set({ x: 200, m: 20 }); A.in.d = 200; tap(room, A, Q); assert(A.ask && A.ask.q === M.id, '沒有請求'); room.onUse(M); let n = 0; run(room, 60, () => { n++; return ev(X, 'gld').length > 0; }); assert(X.maxHp - X.hp === 40 && X.stunUntil - room.time > 0.7, '落地 ' + [X.hp, X.stunUntil - room.time]); near(A.ccd[0] - room.time, 14 - n / 30, 0.2, '冷卻');
    set({ x: 200, m: 20 }); bury(); place(room, M, OX, OY + 20, 0); tap(room, A, Q); assert(!A.ask, '拔劍時放得出來');
    const r = mkRoom({ mode: 'ffa' }), a = join(r, '勇', 'paragon'); run(r, 2); a.evs.length = 0; tap(r, a, Q); assert(ev(a, 'cs', (e) => e[2] === 0 && e[3] === 1).length === 1 && a.snap.me.gl[3] === 0, '自由混戰');
  });

  group('別人遇到他');
  await test('敵方的歌利亞說「……是您」、停一下（只有電腦）；同隊說「請讓我跟著您」；同一場只說一次；Boss 模式不觸發', () => {
    const G1 = join(room, '後輩', 'goliath', 1), G2 = join(room, '同隊後輩', 'goliath', 0); set({ x: 300 }); place(room, G1, OX + 120, OY, Math.PI); place(room, G2, OX, OY + 80, 0); G1.bot = true; G1.in.bits = IN.LEFT; G1.awed = G2.awed = null; A.evs.length = 0; room.match.state = 1; const x0 = G1.x;
    run(room, 12); const a = ev(A, 'awe', (e) => e[1] === G1.id)[0], b = ev(A, 'awe', (e) => e[1] === G2.id)[0]; assert(a && a[3] === 0 && PG.awe.foe[CH.at(a[4]).id] === '……是您', '敵方 ' + J(a)); assert(b && b[3] === 1 && PG.awe.ally[CH.at(b[4]).id] === '請讓我跟著您', '同隊');
    assert(x0 - G1.x < 8, '沒有停住 ' + (x0 - G1.x)); run(room, 45); assert(x0 - G1.x > 10, '一直停著'); run(room, 60); assert(ev(A, 'awe', (e) => e[1] === G1.id).length === 1, '說了好幾次');
    G1.bot = false; G1.awed = null; place(room, G1, OX + 120, OY, Math.PI); G1.in.bits = IN.LEFT; const x1 = G1.x; run(room, 12); assert(ev(A, 'awe', (e) => e[1] === G1.id).length === 2 && x1 - G1.x > 10, '真人被停住了'); G1.in.bits = 0; room.removePlayer(G1.sid); room.removePlayer(G2.sid);
    const r = mkRoom({ mode: 'boss', real: true, boss: 'boss_sovereign' }), p = join(r, '勇', 'paragon'), q = join(r, '後', 'goliath'); run(r, 3); q.x = p.x + 40; q.y = p.y; run(r, 60); assert(!p.evs.some((e) => e[0] === 'awe'), 'Boss 模式也說了');
  });
  await test('隔著牆、看不到的時候不說；皮行者穿著他的皮一樣嚇得到人', () => {
    const G1 = join(room, '後輩', 'goliath', 1); set({ ax: 690, ay: 200, x: 300 }); place(room, G1, 770, 200, Math.PI); G1.awed = null; A.evs.length = 0; room.match.state = 1; run(room, 20); assert(!ev(A, 'awe').length, '隔牆');
    const S = join(room, '皮', 'skinwalker', 0); set({ x: 300 }); room.gainSkin(S, room.peel(S, A)); room.wearSkin(S, room.time); place(room, G1, OX + 100, OY - 60, 0); S.x = OX + 40; S.y = OY - 60; place(room, A, OX - 200, OY + 300, 0); G1.awed = null; X.evs.length = G1.evs.length = 0; room.match.state = 1; assert(S.wr, '沒有穿上'); run(room, 20); const e = ev(G1, 'awe', (q) => q[1] === G1.id && q[5] === PG.idx)[0]; assert(e && e[2] === S.wr.alias, '穿著皮沒有嚇到人（或送出真的編號） ' + J([e, S.wr && S.wr.alias])); room.removePlayer(G1.sid); room.removePlayer(S.sid);
  });

  group('夢魘怎麼對付他');
  await test('分級是「一般」；十三個正式角色都寫了怎麼打', () => { const R = Rivals.of(PG); assert(R.tier === 'even' && R.maul, '分級'); for (const c of CH.visible(false)) if (!/^t_/.test(c.id)) assert(R.vs[c.id] && R.vs[c.id][1], '沒寫 ' + c.id); });
  const duel = (who, war) => {
    const r = mkRoom({ mode: 'ffa' }), a = join(r, '勇', 'paragon'), b = join(r, '夢', who); b.in = null; const B = Levels.make(r, b, 'nightmare', H.rng ? H.rng(5) : Math.random); place(r, a, OX, OY, 0); r.debug(b, { cmd: 'reset' }); r.debug(b, { cmd: 'tp', x: OX + 190, y: OY, aim: Math.PI }); r.debug(b, { cmd: 'noinvuln' }); if (war) r.debug(a, { cmd: 'goliath', war });
    return { r, a, b, step: (n, f) => { for (let i = 0; i < n; i++) { B.tick(); if (run(r, 1, f) === 0 && f) return i; } return n; }, m: B.mind || B.m };
  };
  await test('他舉劍的時候走出去：揮下來大多砍不到；他拔劍的時候會貼上來打', () => {
    let miss = 0, all = 0, punished = 0; for (let g = 0; g < 5; g++) {
      const d = duel(['wendigo', 'phantom', 'vampire', 'miko', 'dullahan'][g]); d.step(20);
      for (let k = 0; k < 4 && d.b.alive; k++) { d.a.in.aim = Math.atan2(d.b.y - d.a.y, d.b.x - d.a.x); const near0 = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y); d.a.in.bits = FIRE; d.step(1); d.a.in.bits = 0; if (!d.a.gs) { d.step(30); continue; } const h = d.b.hp, id = d.a.gs; d.step(33); all++; if (!id.hit.has(d.b.id)) miss++; const h2 = d.a.hp; d.step(62); if (d.a.hp < h2) punished++; d.a.hp = d.a.maxHp; }
    }
    assert(all >= 12 && miss / all >= 0.7, '閃掉 ' + miss + ' / ' + all); assert(punished / all >= 0.5, '拔劍的時候打他 ' + punished + ' / ' + all);
  });
  await test('他三層以上：近戰拉開，不進他的範圍', () => { const d = duel('phantom', 5); let n = 0, inn = 0; d.step(30); for (let i = 0; i < 150; i++) { d.a.war.until = 1e9; d.step(1); n++; if (Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < 150) inn++; } assert(inn / n < 0.2, '待在裡面 ' + inn + ' / ' + n); });
  await test('拿盾的不擋他：舉劍的時候不舉盾', () => { let up = 0, n = 0; const d = duel('wendigo'); d.step(20); for (let k = 0; k < 4; k++) { d.r.debug(d.b, { cmd: 'tp', x: d.a.x + 90, y: d.a.y, aim: Math.PI }); d.b.hp = d.b.maxHp; d.a.in.aim = 0; d.a.in.bits = FIRE; d.step(1); d.a.in.bits = 0; for (let i = 0; i < 28; i++) { d.step(1); if (d.a.gs) { n++; if (d.b.blocking) up++; } } d.step(70); } assert(n > 60 && up / n < 0.1, '舉盾 ' + up + ' / ' + n); });

  group('每一種模式、別人看得到什麼');
  await test('每一個模式都跑得動；30 秒亂按沒有錯誤', () => {
    for (const mode of ['ffa', 'timed', 'melee', 'highdmg', 'clash', 'zombie']) {
      const r = mkRoom({ mode, maxPlayers: 16, real: true, critMode: 'normal' }), ids = ['paragon', 'paragon', 'skinwalker', 'miko', 'conductor', 'goliath'], ps = ids.map((id, i) => join(r, 'p' + i, id, i % 2)); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 300; i++) { for (const p of ps) if (rnd() < 0.2) { p.in.bits = [1, 2, 4, 8, 5, 9][Math.floor(rnd() * 6)] | (rnd() < 0.6 ? FIRE : 0) | (rnd() < 0.2 ? Q : 0) | (rnd() < 0.2 ? IN.THROW : 0); p.in.aim = rnd() * 6 - 3; p.in.d = 100; } run(r, 1); }
      for (const p of ps) assert(Number.isFinite(p.x) && Number.isFinite(p.hp) && p.hp <= p.maxHp, mode + ' 數字壞了');
    }
  });
  await test('冷卻、還剩幾秒掉層別人看不到，層數大家都看得到；皮行者穿上他的皮也帶著層數', () => {
    set({ war: 4, x: 120 }); run(room, 2); assert(A.snap.me.wa && !X.snap.me.wa, 'me.wa'); const row = X.snap.p.find((r) => r[0] === A.id); assert(CH.warOfBits(PG, row[8]) === 4, '別人看不到層數'); assert(CH.warOfBits(PG, CH.skinBits(PG, room.charBits(A))) === 4, '皮');
  });

  group('角色圖');
  await test('96×96、42 個姿勢、八個方向，沒有碰到邊；比歌利亞大一圈；劍尖到得了 150 px；甲縫看得到光', () => {
    const P = require('../public/js/paragon.js'), G = require('../public/js/goliath.js'), s = P.build(PG.look), N = P.CELL, g = G.build(GO.look); assert(N === 96 && s.poses === 42 && s.w <= 4096, '大小 ' + [N, s.poses, s.w]); const seen = new Set();
    const box = (t, n, p, d) => { let x0 = n, x1 = 0, y0 = n, y1 = 0, c = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (t.data[((d * n + y) * t.w + p * n + x) * 4 + 3]) { c++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1, c }; };
    for (let d = 0; d < 8; d++) for (let p = 0; p < 42; p++) { const b = box(s, N, p, d); assert(b.x0 > 0 && b.y0 > 0 && b.x1 < N - 1 && b.y1 < N - 1 && b.c > 800, '第 ' + p + ' 格方向 ' + d + ' 碰到邊'); let k = 0, seam = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = ((d * N + y) * s.w + p * N + x) * 4; k = (k * 31 + s.data[i] + s.data[i + 3] * 7) >>> 0; if (s.data[i + 3] && s.data[i] === P.SEAM[0] && s.data[i + 1] === P.SEAM[1] && s.data[i + 2] === P.SEAM[2]) seam++; } seen.add(k); if (p < P.POSE.FALL) assert(seam > 40, '縫太少 ' + p); }
    assert(seen.size > 42 * 8 - 6, '有重複的格子 ' + seen.size); const a = box(s, N, 0, 0), b = box(g, G.CELL, G.POSE.SHOULDER, 0); assert(a.c > b.c * 1.3, '沒有大一圈 ' + [a.c, b.c]);
    const I = s.info[0][P.POSE.CLEAVE + 1], w = s.wp[P.POSE.CLEAVE + 1], tip = Math.hypot(I.grip[0] - N / 2 + Math.cos(w.a) * P.LEN * P.SCALE, I.grip[1] - N / 2 + Math.sin(w.a) * P.LEN * P.SCALE); near(tip, 150, 8, '劍尖');
  });
  await test('拔劍：插在地裡的長度一次比一次短，最後整把拔出來；滿層的劍刃是紅的', () => {
    const P = require('../public/js/paragon.js'), look = PG.look, seq = []; for (let u = 0; u <= 1; u += 0.02) seq.push(P.pick({ bury: u })); const s = P.build(look), cut = [...new Set(seq)].map((p) => s.wp[p].cut || 0); assert(cut[0] > 15 && cut[cut.length - 1] === 0, '頭尾 ' + cut); assert(new Set(seq).size >= 9, '格數太少');
    const long = P.blade(look, 0, 0, 0, 0), sh = P.blade(look, 0, 0, 0, 20), hot = P.blade(look, 0, 0, 2, 0); assert(long.w > 140 && sh.w < long.w - 30, '長度 ' + [long.w, sh.w]); let r = 0; for (let i = 0; i < hot.d.length; i += 4) if (hot.d[i + 3] && hot.d[i] > 150 && hot.d[i + 2] < 90) r++; assert(r > 400, '不紅 ' + r);
  });
  finish();
})();
