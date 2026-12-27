'use strict';
/*
 * PIXEL ARENA - 正式角色「歌利亞」（V0.45）的測試
 *
 * 和 test/v43-phantom.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 角色圖直接載入 public/js/goliath.js 檢查。
 *
 *   執行： npm run test:goliath        GO_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js');
const Roles = require('../shared/roles.js');
const Goliath = require('../server/goliath.js'), { Room } = require('../server/room.js');
const test = (n, f) => (process.env.GO_ONLY && n.indexOf(process.env.GO_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index;
const GO = CH.get('goliath'), BLADE = WEAPONS[WI.colossusblade], [SOR, CHA] = GO.skills;
const LV2 = CH.get('wendigo').hunger.tiers[1].at;      // 溫迪戈第 2 級要吃幾人
const Q = IN.SKILL, E = IN.SKILL2, J = JSON.stringify;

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
const OX = 400, OY = 320;

(async () => {
  console.log('PIXEL ARENA 正式角色「歌利亞」測試');
  // 兩隊對抗：A 歌利亞、M 隊友；X、Y 敵人
  const room = mkRoom(), A = join(room, '歌利亞', 'goliath', 0), M = join(room, '隊友', 't_tank45', 0), X = join(room, '甲', 't_tank45', 1), Y = join(room, '乙', 't_tank45', 1);
  room.limits = false;
  function set(o) {
    o = o || {}; room.bullets.length = 0; room.grenades.length = 0;
    place(room, A, o.ax || OX, o.ay || OY, 0); place(room, M, OX, (o.ay || OY) + (o.m === undefined ? 300 : o.m), 0); place(room, X, (o.ax || OX) + (o.x === undefined ? 40 : o.x), o.ay || OY, Math.PI); place(room, Y, OX, OY - 280, 0);
    run(room, 1); for (const p of [A, M, X, Y]) p.evs.length = 0;
  }
  const hurt = (v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o));
  run(room, 2);

  group('設定檔');
  await test('數值照需求：生命 300、移速 44、受擊半徑 16、走路半徑 7、大劍、被動、兩個技能；沒有 C、沒有終結技', () => {
    assert(!GO.test && !GO.npc && CH.allowed('goliath', false) && CH.visible(false).some((c) => c.id === 'goliath'), '不是正式角色');
    assert(GO.stats.hp === 300 && GO.stats.speed === 44 && GO.stats.body.r === 16 && GO.stats.body.walk === 7 && GO.weapons.join() === 'colossusblade', '生命、移速、受擊半徑、武器');
    assert(BLADE.damage === 130 && BLADE.cooldown === 4 && BLADE.windup === 0.9 && BLADE.active === 0.15 && BLADE.range === 80 && BLADE.arc === 170 && BLADE.crit === 0 && BLADE.knockback > 0, '大劍');
    assert(BLADE.heft.shove === 140 && BLADE.heft.crash === 40 && BLADE.heft.armor === true && BLADE.heft.stagger === 0.3 && BLADE.heft.recover === 1 && BLADE.heft.stamina === 0.3, '格擋、後搖、體力'); assert(GO.plating && GO.plating.name === '重甲' && GO.plating.taken === 0.4, '重甲'); assert(GO.resist.knockback === 0 && GO.resist.flinch === 0 && GO.resist.stun === 1 && GO.resist.noSlow && CH.anchored(GO, 0), '被動');
    assert(GO.skills[2] === null && !GO.ult && !GO.flight && !GO.slide && !GO.sets && !GO.aux, '多了別的技能');
    assert(SOR.cooldown === 14 && SOR.range === 40 && SOR.ask === 3 && SOR.denyCooldown === 1 && SOR.lift === 0.4 && SOR.throwRange === 240 && SOR.radius === 60 && SOR.damage === 40 && SOR.stun === 0.8 && SOR.boost === 0.25 && SOR.boostTime === 3, 'Q');
    assert(CHA.cooldown === 75 && CHA.duration === 5.5 && CHA.speed === 80 && CHA.swing === 1 && CHA.windup === 0.35, 'E');
  });
  await test('分類表：勇士歌利亞和落地後的移速算暫時的增益（清淨事祓清得掉，清掉照樣進冷卻）', () => {
    assert(ST.BUFF.some((b) => b.key === 'gol') && ST.BUFF.some((b) => b.key === 'bst')); set(); tap(room, A, E, 1); assert(A.gol); room.purge(A, room.time); run(room, 1); assert(!A.gol, '清不掉'); near(A.ccd[CHA.cdUid] - room.time, 75, 0.2, '冷卻');
  });

  group('大劍');
  await test('舉劍 0.9 秒才砍下去、130 傷害、4 秒一下；範圍內每個人都會被砍到並擊退', () => {
    set(); place(room, Y, OX + 30, OY + 40, 0); const y0 = Y.x; run(room, 1); A.in.bits = IN.FIRE; const t0 = room.time, hits = []; let up = 0;
    run(room, sec(6), () => { for (const e of A.evs) { if (e[0] === 'hit' && e[1] === X.id) hits.push(room.time); if (e[0] === 'hit' && e[1] === Y.id && !up) up = e[3]; } A.evs.length = 0; X.hp = 900; X.x = OX + 40; X.y = OY; X.kvx = X.kvy = 0; Y.hp = 900; }); A.in.bits = 0;
    near(hits[0] - t0, 0.93, 0.07, '第一刀'); near(hits[1] - hits[0], 4, 0.07, '間隔'); assert(up === 130, '第二個人 ' + up); assert(Math.hypot(Y.x - y0, Y.y - OY - 40) > 20, '沒有擊退');
    return `第一刀 ${(hits[0] - t0).toFixed(2)} 秒、間隔 ${(hits[1] - hits[0]).toFixed(2)} 秒`;
  });
  await test('距離 80、角度 170；隔著牆砍不到；不會暴擊（必定暴擊的房間也一樣）；打不到隊友', () => {
    const hit = (dx, dy, who, o) => { set(o); place(room, who || X, (o && o.ax || OX) + dx, (o && o.ay || OY) + dy, 0); const h = (who || X).hp; tap(room, A, IN.FIRE, 1); run(room, sec(1.2)); return h - (who || X).hp; };
    assert(hit(82, 0) === 130 && hit(92, 0) === 0, '距離'); const at = (deg, d) => hit(Math.cos(deg * Math.PI / 180) * d, Math.sin(deg * Math.PI / 180) * d); assert(at(81, 60) === 130 && at(-81, 60) === 130 && at(98, 60) === 0, '角度');
    assert(hit(70, 0, X, { ax: 690, ay: 200 }) === 0 && hit(20, 0, X, { ax: 690, ay: 200 }) === 130, '牆'); assert(hit(30, 0, M) === 0, '隊友'); room.critMode = 'always'; const c = hit(40, 0); room.critMode = 'off'; assert(c === 130, '暴擊了 ' + c);
  });
  await test('無視護甲：護甲、硬血甲冑、鱗片都不吸收，也不會被扣；溢血護盾照樣擋；出擊的落地照樣被護甲吸收', () => {
    const cut = (o, f) => { set(); Object.assign(X, o); const h = X.hp; if (f) f(); else { tap(room, A, IN.FIRE, 1); run(room, sec(1.2)); } return [h - X.hp, X.armor, X.hb || 0, X.ov || 0].join(); };
    assert(cut({ armor: 100 }) === '130,100,0,0', '護甲 ' + cut({ armor: 100 })); assert(cut({ hb: 40 }) === '130,0,40,0', '血甲 ' + cut({ hb: 40 })); X.hb = 0; assert(cut({ ov: 50 }) === '80,0,0,0', '護盾 ' + cut({ ov: 50 })); X.ov = 0;
    set(); X.armor = 100; hurt(X, A, 40, { w: W.weaponConfig.charSkillWs[0], kind: 'skill' }); assert(X.armor < 100, '技能也無視了護甲'); as(room, X, 'serpent'); place(room, X, OX + 40, OY, 0); X.armor = 90; const h = X.hp; tap(room, A, IN.FIRE, 1); run(room, sec(1.2)); assert(h - X.hp === 130 && X.armor >= 90, '鱗片 ' + (h - X.hp)); as(room, X, 't_tank45');
  });
  await test('硬直：打中後 0.3 秒不能動、不能出手，會打斷蓄力；溫迪戈減半，歌利亞、不會被暈眩的、舉盾擋下的沒有', () => {
    const stiff = (id, block) => { set(); as(room, X, id); place(room, X, OX + 40, OY, Math.PI); X.hp = X.maxHp; if (block) { X.in.bits = IN.ALT; } run(room, 1); X.evs.length = 0; tap(room, A, IN.FIRE, 1); run(room, 60, () => ev(X, 'hit').length); const t = Math.max(0, X.stunUntil - room.time); X.in.bits = 0; return Math.round(t * 100) / 100; };
    near(stiff('t_tank45'), 0.3, 0.04, '一般'); near(stiff('wendigo'), 0.15, 0.04, '溫迪戈'); for (const id of ['goliath', 'wolf', 'priest', 'boss_sovereign']) assert(stiff(id) === 0, id + ' ' + stiff(id)); assert(stiff('wendigo', 1) === 0, '舉盾');
    as(room, X, 't_tank45'); set(); tap(room, A, IN.FIRE, 1); run(room, 60, () => ev(X, 'hit').length); X.kvx = X.kvy = 0; X.evs.length = 0; const y = X.y; X.in.bits = IN.DOWN | IN.FIRE; run(room, 7); assert(Math.abs(X.y - y) < 0.01 && !ev(X, 'sw').length, '硬直中還能動'); run(room, 12); assert(X.y > y + 5, '硬直沒有結束'); X.in.bits = 0;
    set(); as(room, X, 'succubus'); place(room, X, OX + 40, OY, Math.PI); tap(room, A, IN.FIRE, 1); run(room, 18); X.hp = 900; tap(room, X, IN.SKILL3, 1); assert(X.hw, '沒有開始蓄力（測試本身）'); run(room, 60, () => ev(X, 'hit').length); run(room, 2); assert(!X.hw, '沒有打斷蓄力'); as(room, X, 't_tank45');
  });
  await test('重甲：不是法術的傷害少 40%（近戰、子彈、爆炸、技能、流血），法術全額；直接處決不打折；別的角色不受影響', () => {
    const lich = join(room, '巫', 'lich', 1), take = (v, a, n, o) => { v.hp = v.maxHp; v.armor = 0; const h = v.hp; hurt(v, a, n, o); return h - v.hp; };
    set(); assert(take(A, X, 100) === 60 && take(A, X, 100, { kind: 'bullet', w: WI.rifle }) === 60 && take(A, X, 100, { kind: 'explosion', w: WI.frag }) === 60, '武器');
    assert(take(A, X, 10, { kind: 'skill', w: WI.bleed, pure: true }) === 6, '流血'); assert(take(A, X, 100, { kind: 'bullet', w: WI.nightfeast }) === 60, '夜宴不算法術'); assert(take(A, lich, 100, { kind: 'bullet', w: WI.scroll }) === 100 && take(A, lich, 100, { kind: 'skill', w: W.weaponConfig.charSkillWs[0] }) === 100, '法術');
    as(room, X, 'wendigo'); assert(take(A, X, 100, { kind: 'skill', w: W.weaponConfig.charSkillWs[0] }) === 60, '毀滅之戟'); assert(take(A, X, 100, { kind: 'skill', w: W.weaponConfig.charSkillWs[0], magic: true }) === 100, '自己標的'); as(room, X, 't_tank45');
    assert(take(A, X, 100, { slay: true }) === 100, '處決'); assert(take(X, A, 40) === 40 && take(A, null, 100) === 60, '別人'); room.removePlayer(lich.sid);
  });
  await test('重甲的分類表：每一把武器、每一個角色會造成傷害的技能都寫了是不是法術；同一個代號不會兩種混在一起', () => {
    const T = ST.MAGIC, miss = W.WEAPONS.filter((w) => w.skill !== 'charskill' && T.weapon[w.id] === undefined).map((w) => w.id); assert(!miss.length, '武器沒寫：' + miss); for (const id in T.weapon) assert(WI[id] !== undefined, '沒有這把武器：' + id);
    const HURT = ['damage', 'dps', 'hpFrac', 'bossDamage', 'strikeDamage', 'nailDamage', 'pinDamage', 'burnDps', 'tickDamage', 'blastDamage', 'bashDamage', 'clawDamage', 'drain', 'slash1', 'burstDamage'], bad = [];
    for (const c of CH.list) for (const k of c.allSkills || []) if (k && k.kind !== 'weapon' && HURT.some((f) => k[f] > 0) && T.skill[k.kind] === undefined) bad.push(c.id + '/' + k.kind); assert(!bad.length, '技能沒寫：' + bad);
    const mix = []; for (const c of CH.list) { const m = {}; for (const k of c.allSkills || []) { if (!k || T.skill[k.kind] === undefined || k.kind === 'sever' || k.kind === 'crusade' || k.kind === 'impale') continue; const key = (k.set === 1 ? 'b' : 'a') + k.slot + (k.kind === 'diffuse' || k.kind === 'pikes' ? k.kind : ''); if (m[key] !== undefined && m[key] !== T.skill[k.kind]) mix.push(c.id + '/' + k.kind); m[key] = T.skill[k.kind]; } } assert(!mix.length, '混在一起：' + mix);
  });
  await test('後搖：揮完一秒不能走、不能轉、不能放技能、不能丟東西；攻擊間隔照樣在算；控制馬上生效；勇士歌利亞沒有', () => {
    const swing = () => { tap(room, A, IN.FIRE, 1); run(room, 60, () => !A.gs); };
    set({ x: 200 }); const t0 = room.time; swing(); near(room.time - t0, 1.1, 0.1, '揮完'); near(go(room, A).spent, 1, 0.04, '後搖'); A.in.bits = IN.RIGHT | E; A.in.aim = 1; const x = A.x, thr = J(A.thr || A.th || 0); run(room, 27);
    assert(Math.abs(A.x - x) < 0.01 && !A.gol && Math.abs(A.aim) < 0.01, '後搖中走得動、轉得動或放得出技能'); assert(A.snap.p.find((r) => r[0] === A.id)[7] === ACT.SPENT, '動作代號'); assert(J(A.thr || A.th || 0) === thr, '丟了東西');
    A.in.bits = IN.RIGHT; run(room, 6); assert(A.x > x + 1 && Math.abs(A.aim - 1) < 0.01, '一秒之後還動不了');
    set({ x: 200 }); A.in.bits = IN.FIRE; const at = []; run(room, 250, () => { const e = ev(A, 'gsw').length; if (e > at.length) at.push(room.time); }); A.in.bits = 0; assert(at.length >= 2, '只揮了 ' + at.length); near(at[1] - at[0], 4, 0.05, '間隔');
    set(); swing(); assert(room.time < A.spent, '沒有後搖'); hurt(A, X, 1, { stun: 0.5 }); assert(room.time < A.stunUntil, '後搖中的暈眩沒有馬上生效');
    set({ x: 200 }); room.debug(A, { cmd: 'goliath', champ: 5 }); swing(); assert(A.spent === 0 && room.time >= A.lockUntil, '勇士歌利亞也有後搖');
    set({ x: 200 }); swing(); A.hp = 1; hurt(A, X, 500, { nobonus: true }); assert(!A.alive); place(room, A, OX, OY, 0); assert(A.spent === 0, '重生還留著後搖');
  });
  await test('體力：開始舉的時候扣 30%，不夠就舉不起來（給提示），回復夠了按著就會舉；勇士歌利亞不扣；衝刺和揮劍用同一條', () => {
    set({ x: 200 }); assert(A.st === 100); tap(room, A, IN.FIRE, 1); assert(A.gs && A.st < 73 && A.st >= 70, '扣成 ' + A.st); run(room, 130);
    set({ x: 200 }); A.st = 20; A.in.bits = IN.FIRE; run(room, 5); assert(!A.gs && ev(A, 'dry').length === 1, '體力不夠也舉得起來、或沒有提示'); const t = room.time; run(room, 60, () => !!A.gs); near(room.time - t, 0.27, 0.12, '回復到 30 的時間'); assert(A.st < 3, '扣完剩 ' + A.st); A.in.bits = 0; run(room, 130);
    set({ x: 200 }); room.debug(A, { cmd: 'goliath', champ: 5 }); A.st = 5; A.ex = 1; tap(room, A, IN.FIRE, 1); assert(A.gs && A.st >= 5, '勇士歌利亞扣了體力'); run(room, 60);
    set({ x: 200 }); A.st = 10; tap(room, A, IN.FIRE, 1); run(room, 30); assert(!A.gs, '點一下不該記到體力夠了才舉');
  });
  await test('舉劍時可以慢慢走、可以轉方向；揮出的瞬間鎖定方向', () => {
    set({ x: 200 }); A.in.bits = IN.FIRE | IN.RIGHT; run(room, 3); A.in.bits = IN.RIGHT; const x = A.x; run(room, 15); const v = (A.x - x) / 0.5; assert(v > 10 && v < 40, '舉劍時每秒走 ' + v.toFixed(0)); assert(A.snap.p.find((r) => r[0] === A.id)[7] === ACT.HEFT, '動作代號'); A.in.bits = 0;
    set({ x: 0 }); place(room, X, OX, OY + 45, 0); tap(room, A, IN.FIRE, 1); run(room, 10); A.in.aim = Math.PI / 2; const h = X.hp; run(room, 60, () => A.gs && A.gs.ang !== null); near(A.gs.ang, Math.PI / 2, 0.01, '方向'); A.in.aim = -Math.PI / 2; run(room, 2); near(A.aim, Math.PI / 2, 0.01, '揮出去之後還轉得動'); assert(h - X.hp === 130, '轉過去沒有砍到');
    return '舉劍時每秒走 ' + v.toFixed(0) + ' px';
  });
  await test('地上的範圍敵我都看得到：開始舉劍時附近每個人都收到舉多久、揮多久', () => { set(); tap(room, A, IN.FIRE, 1); for (const p of [A, X, Y, M]) { const e = ev(p, 'gsw')[0]; assert(e && e[1] === A.id && e[3] === 0.9 && e[4] === 0.15, p.name + ' 沒收到'); } });
  await test('完全打不斷：舉劍途中暈眩、魅惑、恐懼、混亂、震懾都等揮完才生效，而且時間是完整的', () => {
    const w = join(room, '皮', 'skinwalker', 1), s = join(room, '魅', 'succubus', 1);
    const how = { 暈眩: () => hurt(A, X, 1, { stun: 1 }), 魅惑: () => room.applyCharm(A, s, 1, room.time, 0, 0), 恐懼: () => room.applyFlee(A, w, 1, 0.9, room.time), 混亂: () => room.applyFear(A, X, { duration: 1, taken: 1.3 }, 1, room.time), 震懾: () => room.applyMute(A, X, 1, room.time) };
    const on = { 暈眩: () => room.time < A.stunUntil, 魅惑: () => !!A.charm, 恐懼: () => !!A.charm, 混亂: () => !!A.fear, 震懾: () => !!A.mute };
    for (const k in how) {
      set(); A.charmFree = 0; const h = X.hp; tap(room, A, IN.FIRE, 1); run(room, 8); how[k](); run(room, 1); assert(!on[k]() && A.gs, k + '：舉劍時就生效了'); run(room, 60, () => !A.gs); assert(h - X.hp === 130, k + '：這一刀沒有砍下去'); assert(on[k](), k + '：揮完之後沒有生效');
      const t = room.time; run(room, 60, () => !on[k]()); near(room.time - t, 1, 0.1, k + ' 的時間');
    }
    room.removePlayer(w.sid); room.removePlayer(s.sid);
  });
  await test('舉劍途中被抓住：這一刀照樣揮出去，揮完才真的被壓制；死亡就沒有這一刀', () => {
    set({ x: 20 }); as(room, X, 'wendigo'); place(room, X, OX + 20, OY, Math.PI); room.debug(X, { cmd: 'hunger', n: 99, full: true }); X.hp = X.maxHp; tap(room, A, IN.FIRE, 1); run(room, 16); const h = X.hp; tap(room, X, E, 1); assert(A.grabbedBy === X.id && A.gs, '沒有抓到（測試本身）'); run(room, 60, () => !A.gs); assert(h - X.hp > 40, '這一刀沒有揮出去：' + (h - X.hp)); as(room, X, 't_tank45');
    set(); const g = X.hp; tap(room, A, IN.FIRE, 1); run(room, 8); A.hp = 1; hurt(A, X, 50); assert(!A.alive && !A.gs); run(room, 40); assert(X.hp === g, '死了還砍得到人');
  });

  group('大劍命中格擋');
  await test('溫迪戈舉盾：不受傷，但被推走約 140 px，盾仍舉著；吃滿級的也一樣。沒有舉盾的不會', () => {
    const out = [];
    for (const n of [0, LV2, 99]) { set({ x: 45 }); as(room, X, 'wendigo'); place(room, X, OX + 45, OY, Math.PI); if (n) room.debug(X, { cmd: 'hunger', n, full: true }); X.hp = X.maxHp; X.in.bits = IN.ALT; run(room, 3); assert(X.blocking, '沒有舉起來'); const h = X.hp, x = X.x; tap(room, A, IN.FIRE, 1); let up = true, act = false; run(room, sec(1.7), () => { if (X.skid) { if (!X.blocking) up = false; if (X.snap.p.find((r) => r[0] === X.id)[7] === ACT.SKID) act = true; } }); near(X.x - x, 140, 4, '推了'); assert(X.hp === h, '受傷了 ' + (h - X.hp)); assert(up && act, '滑行時盾放下來了'); out.push((X.x - x).toFixed(0)); X.in.bits = 0; }
    place(room, A, OX, OY, 0); place(room, X, OX + 45, OY, Math.PI); const x = X.x, h = X.hp; tap(room, A, IN.FIRE, 1); run(room, sec(1.7)); assert(X.x - x < 5 && h - X.hp === 130, '沒舉盾：推了 ' + (X.x - x)); as(room, X, 't_tank45'); return out.join('、') + ' px';
  });
  await test('防暴盾：傷害照原本的格擋規則（×0.3），一樣推走；從背後砍不算格擋', () => {
    set({ x: 45 }); as(room, X, 't_riot45'); place(room, X, OX + 45, OY, Math.PI); X.in.bits = IN.ALT; run(room, 3); let h = X.hp, x = X.x; tap(room, A, IN.FIRE, 1); run(room, sec(1.7)); assert(h - X.hp === Math.round(130 * 0.3), '傷害 ' + (h - X.hp)); near(X.x - x, 140, 4, '推了');
    place(room, X, OX + 45, OY, 0); place(room, A, OX, OY, 0); X.in.bits = IN.ALT; run(room, 3); h = X.hp; x = X.x; tap(room, A, IN.FIRE, 1); run(room, sec(1.7)); assert(h - X.hp === 130 && !ev(X, 'gsh', (e) => e[5] === Math.round(OX + 45) && 0).length && X.x - x < 80, '背後'); X.in.bits = 0; as(room, X, 't_tank45');
  });
  await test('滑到牆或掩體：立刻停下，多受 40 傷害、盾擋不掉；水坑只是停下來；背靠著牆馬上就撞', () => {
    const go1 = (ax, ay, aim, dist) => { set({ ax, ay, x: 0 }); as(room, X, 'wendigo'); place(room, A, ax, ay, aim); place(room, X, ax + Math.cos(aim) * dist, ay + Math.sin(aim) * dist, aim + Math.PI); X.hp = X.maxHp; X.in.bits = IN.ALT; run(room, 3); const h = X.hp, x = X.x, y = X.y; X.evs.length = 0; tap(room, A, IN.FIRE, 1); run(room, sec(1.7)); X.in.bits = 0; return { hp: h - X.hp, d: Math.hypot(X.x - x, X.y - y), wall: ev(X, 'gwl').length, die: ev(X, 'hit', (e) => e[7] === W.weaponConfig.crashW).length }; };
    const wall = go1(600, 200, 0, 45), crate = go1(430, 744, 0, 45), pit = go1(330, 800, Math.PI, 45), back = go1(672, 200, 0, 40);
    assert(wall.hp === 40 && wall.wall === 1 && wall.die === 1 && wall.d > 50 && wall.d < 90, '建築牆 ' + J(wall)); assert(crate.hp === 40 && crate.wall === 1 && crate.d < 60, '掩體 ' + J(crate)); assert(pit.hp === 0 && !pit.wall && pit.d < 70, '水坑 ' + J(pit)); assert(back.hp === 40 && back.d < 6, '背靠牆 ' + J(back)); as(room, X, 't_tank45');
    return `滑 ${wall.d.toFixed(0)} px 撞牆、${crate.d.toFixed(0)} px 撞箱子`;
  });
  await test('Boss、神父推不動；滑行途中不能攻擊、不能放技能；撞牆打死算歌利亞的', () => {
    set({ x: 45 }); as(room, X, 't_riot45'); X.in.bits = IN.ALT; X.bo = 1; assert(!room.shoveGuard(X, A, 0, BLADE.heft, room.time), 'Boss'); X.bo = 0; const c = X.chr; X.chr = Object.assign(Object.create(c), { unshaken: {} }); assert(!room.shoveGuard(X, A, 0, BLADE.heft, room.time), '神父'); X.chr = c;
    set({ ax: 640, ay: 200, x: 0 }); as(room, X, 'wendigo'); place(room, X, 685, 200, Math.PI); X.in.bits = IN.ALT; run(room, 3); X.hp = 30; const k = A.kills; tap(room, A, IN.FIRE, 1); X.in.bits = IN.ALT | IN.FIRE | Q; let busy = 0; run(room, sec(1.7), () => { if (X.skid && (X.swing || X.hw || X.sk)) busy++; }); assert(!X.alive && A.kills === k + 1, '撞牆沒死或沒算到'); assert(!busy, '滑行途中出手了'); X.in.bits = 0; as(room, X, 't_tank45');
  });

  group('被動');
  await test('不會被擊退、緩速、硬直；暈眩、抓取、魅惑、混亂照樣有效', () => {
    set(); hurt(A, X, 5, { kb: 900 }); assert(A.kvx === 0 && !(room.time < A.flinchUntil), '擊退或硬直'); const m = room.modsOf(A, room.time).mult;
    A.chill = 0.5; A.grip = { until: room.time + 2, slow: 0.5 }; A.dim = { until: room.time + 2, slow: 0.4, sight: 80 }; room.applyVex(A, 0.4, 2, room.time); A.pan = { until: room.time + 2, slow: 0.3, k: {} }; A.empt = { until: room.time + 2, slow: 0.5 }; near(room.slowOf(A), 1, 1e-9, '緩速'); near(room.lureMove(A), 1, 1e-9, '其他緩速'); near(m, A.eq.moveMult, 1e-6); A.chill = 1; A.grip = A.dim = A.pan = A.empt = null;
    hurt(A, X, 1, { stun: 0.5 }); near(A.stunUntil - room.time, 0.5, 0.01, '暈眩'); A.stunUntil = 0; room.applyFear(A, X, { duration: 1, taken: 1.3 }, 1, room.time); assert(A.fear, '混亂'); A.fear = null;
    const f = room.findGrabTarget(X, { range: 60, arc: 360 }, 0); assert(f.target === A, '抓不到');
  });
  await test('碰撞體積：子彈、近戰、爆炸都照半徑 16 的圓，圓外打不到；走路貼牆離 7 px；皮行者穿上他的皮也一樣', () => {
    const off = (dy, how) => { set({ x: -300 }); place(room, X, OX - 90, OY + dy, 0); place(room, Y, OX, OY - 280, 0); const h = A.hp; how(dy); return h > A.hp; };
    const gun = () => { room.debug(X, { cmd: 'kit', w: ['rifle'] }); X.in.aim = 0; run(room, 2); room.fire ? room.debug(X, { cmd: 'cd0' }) : 0; tap(room, X, IN.FIRE, 1); run(room, 15); room.debug(X, { cmd: 'kit', w: null }); };
    assert(off(13, gun) && off(-13, gun) && !off(26, gun), '子彈'); const d = (x, y) => room.distTo(A, x, y) - CFG.PLAYER_R; set(); near(d(OX + 100, OY), 84, 0.01, '範圍'); near(d(OX, OY - 50), 34, 0.01, '範圍'); assert(d(OX, OY) <= 0 && Number.isFinite(d(OX, OY)), '正中央'); near(room.distTo(X, X.x + 100, X.y), 100, 0.01, '一般人');
    const near1 = (gap) => { set({ x: gap }); const h = A.hp; X.in.aim = Math.PI; tap(room, X, IN.FIRE, 1); run(room, 12); return h > A.hp; }, R = WEAPONS[WI.dagger].range; assert(near1(R + 13) && !near1(R + 20), '近戰');
    set({ ax: 660, ay: 200 }); A.in.bits = IN.RIGHT; run(room, 60); near(720 - A.x, 7, 0.2, '貼牆'); set({ ax: 660, ay: 200, x: -30 }); X.in.bits = IN.RIGHT; run(room, 60); near(720 - X.x, 5, 0.2, '一般人貼牆'); X.in.bits = 0;
    as(room, Y, 'skinwalker'); room.debug(Y, { cmd: 'skin', of: A.id, wear: 1 }); run(room, 1); assert(Y.wr && room.bodyOf(Y).r === 16 && room.walkR(Y) === 7, '皮'); as(room, Y, 't_tank45');
  });
  await test('杜拉罕的衝撞撞到他會停下，他一步也不動', () => {
    set({ x: 80 }); as(room, X, 'dullahan'); place(room, X, OX + 80, OY, Math.PI); const h = A.hp; tap(room, X, Q, 1); run(room, 20); assert(ev(X, 'cs', (e) => e[2] === 21).length === 1, '沒有停下'); assert(A.x === OX && h > A.hp, '被撞動了 ' + (A.x - OX)); assert(X.x > A.x, '穿過去了'); as(room, X, 't_tank45');
  });
  await test('走路每秒 44 px，衝刺照一般倍率；被彩燈纏住還是走不動（定身不是緩速）', () => {
    set({ x: 300 }); A.eq = Object.assign({}, A.eq, { moveMult: 0.55 }); A.in.bits = IN.RIGHT; let x = A.x; run(room, 30); near(A.x - x, 44, 0.5, '走路'); A.in.bits = IN.RIGHT | IN.SPRINT; x = A.x; run(room, 15); near(A.x - x, 44 * CFG.SPRINT_MULT / 2, 1, '衝刺'); A.tangle = room.time + 2; x = A.x; run(room, 5); assert(A.x - x < 0.01, '定身'); A.tangle = 0; A.in.bits = 0; room.debug(A, { cmd: 'loadout', loadout: { c: 'goliath', t: null, e: {} } });
  });

  group('出擊');
  const throwIt = (o) => { set(Object.assign({ m: 30 }, o)); A.in.aim = o && o.aim || 0; A.in.d = o && o.d || 200; tap(room, A, Q, 1); };
  await test('發出請求 → 隊友按 F 同意 → 0.4 秒後擲出去；冷卻 14 秒', () => {
    throwIt(); assert(A.ask && A.ask.q === M.id && ev(M, 'cs', (e) => e[2] === 3 && e[3] === M.id).length === 1, '沒有請求'); assert(M.snap.me.gq && M.snap.me.gq[0] === A.id && !X.snap.me.gq, '提示'); assert(A.ccd[SOR.cdUid] <= room.time, '還沒同意就進冷卻'); run(room, 20); assert(!M.air, '沒同意就抓起來了');
    room.onUse(M); run(room, 1); const t0 = room.time; assert(M.air && M.air.held === A.id && A.lf, '沒有抓起來'); near(A.ccd[SOR.cdUid] - room.time, 14, 0.1, '冷卻'); run(room, 60, () => ev(A, 'gtx').length); near(room.time - t0, 0.4, 0.05, '擲出'); run(room, 60, () => !M.air); near(M.x - A.x, 200, 4, '距離'); return '落在 ' + (M.x - A.x).toFixed(0) + ' px';
  });
  await test('3 秒沒同意就取消，只冷卻 1 秒；走太遠、對方倒下也取消', () => {
    throwIt(); const t0 = room.time; run(room, sec(4), () => !A.ask); near(room.time - t0, 3, 0.1, '等了'); near(A.ccd[SOR.cdUid] - room.time, 1, 0.05, '冷卻'); assert(ev(A, 'cs', (e) => e[2] === 4).length === 1);
    throwIt(); room.debug(M, { cmd: 'tp', x: OX, y: OY + 120 }); run(room, 1); assert(!A.ask, '走遠了還在等'); room.onUse(M); run(room, 2); assert(!M.air, '取消了還按得到');
  });
  await test('飛得過掩體和水坑，飛不過牆：撞牆就落在牆前；最遠 240 px', () => {
    const fly = (ax, ay, aim, d) => { set({ ax, ay }); place(room, A, ax, ay, aim); place(room, M, ax, ay + 12, 0); A.in.aim = aim; A.in.d = d; tap(room, A, Q, 1); room.onUse(M); run(room, 90, () => ev(A, 'gld').length); assert(!MAP.circleBlocked(M.x, M.y, 4.9), '落在牆裡'); return Math.hypot(M.x - ax, M.y - ay); };
    near(fly(430, 744, 0, 200), 200, 4, '飛過箱子'); const w = fly(600, 200, 0, 240); assert(w < 118 && w > 105, '建築牆 ' + w); assert(fly(260, 656, 0, 240) < 60, '實心廢墟'); near(fly(130, 800, 0, 200), 200, 4, '飛過水坑'); near(fly(300, 320, 0, 700), 240, 3, '最遠'); return '牆前 ' + w.toFixed(0) + ' px';
  });
  await test('飛行中不會受傷、不能行動；落地後馬上能動、移速 +25% 三秒', () => {
    throwIt({ d: 240, x: 500 }); room.onUse(M); run(room, 60, () => ev(A, 'gtx').length); const h = M.hp; M.in.bits = IN.FIRE | IN.LEFT; M.evs.length = 0; hurt(M, X, 50); room.applyBleed && hurt(M, null, 9, { pure: true }); run(room, 60, () => { assert(!M.air || !ev(M, 'sw').length, '飛行中出手了'); return !M.air; }); assert(M.hp === h, '飛行中受傷'); const x = M.x; run(room, 5); assert(M.x < x - 5 && ev(M, 'sw').length, '落地後不能動'); M.in.bits = 0; near(room.lureMove(M), 1.25, 1e-9, '移速'); assert(M.snap.me.cm === 1.25 && M.snap.me.bs2 > 2, '沒有告訴本人'); run(room, sec(3)); near(room.lureMove(M), 1, 1e-9, '三秒後');
  });
  await test('落地：半徑 60 px 內 40 傷害、暈眩 0.8 秒，無視減半的抗性；不動的目標只受傷害；隊友和更遠的人沒事', () => {
    const land = (id, dx, lv) => { set({ m: 20, x: 200 }); as(room, X, id); place(room, X, OX + 200 + dx, OY, Math.PI); if (lv) room.debug(X, { cmd: 'hunger', n: lv, full: true }); X.hp = X.maxHp; A.in.d = 200; const h = X.hp; tap(room, A, Q, 1); room.onUse(M); run(room, 90, () => ev(A, 'gld').length); const r = [h - X.hp, Math.round(Math.max(0, X.stunUntil - room.time) * 10) / 10]; as(room, X, 't_tank45'); return r.join(); };
    assert(land('t_tank45', 40) === '40,0.8', '一般 ' + land('t_tank45', 40)); assert(land('wendigo', 40) === '40,0.8', '溫迪戈'); assert(land('wendigo', 40, LV2) === '40,0', '第 2 級的溫迪戈 ' + land('wendigo', 40, LV2)); assert(land('goliath', 40) === '24,0', '歌利亞'); assert(land('t_tank45', 72) === '0,0', '太遠');
  });
  await test('落地打死人：算歌利亞的擊殺，被擲出去的隊友算助攻', () => { throwIt({ x: 200 }); X.hp = 20; const k = A.kills; room.onUse(M); run(room, 90, () => ev(A, 'gld').length); run(room, 1); assert(!X.alive && A.kills === k + 1 && M.kills === 0, '擊殺'); assert(M.asn === 1 && ev(M, 'ast').length === 1, '助攻 ' + M.asn); });
  await test('歌利亞抓著人的時候被暈眩：鬆手，隊友好好站著；揮劍中同意的，揮完才抓', () => {
    throwIt(); room.onUse(M); run(room, 3); assert(A.lf); hurt(A, X, 1, { stun: 1 }); run(room, 2); assert(!A.lf && !M.air && M.alive, '沒有鬆手'); run(room, 5); assert(!ev(A, 'gtx').length);
    throwIt(); tap(room, A, IN.FIRE, 1); room.onUse(M); run(room, 5); assert(A.gs && !A.lf, '揮到一半就抓'); run(room, 60, () => A.lf); assert(A.lf && !A.gs, '揮完沒有抓');
  });
  await test('沒有隊友的模式：按了沒有作用，只告訴自己；身邊沒有人也不進冷卻；抓不到敵人', () => {
    const f = mkRoom({ mode: 'ffa' }), a = join(f, 'A', 'goliath'), b = join(f, 'B', 't_tank45'); place(f, a, OX, OY, 0); place(f, b, OX + 20, OY, 0); a.evs.length = 0; tap(f, a, Q, 1); assert(!a.ask && a.ccd[SOR.cdUid] <= f.time && ev(a, 'cs', (e) => e[2] === 0 && e[3] === 1).length === 1 && a.snap.me.gl[3] === 0, '自由混戰'); assert(!ev(b, 'cs', (e) => e[2] === 0).length, '別人也收到了');
    set({ m: 200, x: 20 }); tap(room, A, Q, 1); assert(!A.ask && ev(A, 'cs', (e) => e[2] === 6).length === 1 && A.ccd[SOR.cdUid] <= room.time && A.snap.me.gl[3] === 1, '身邊沒有隊友');
  });

  group('勇士歌利亞');
  await test('5.5 秒：移速 80、大劍 1 秒一下、舉劍 0.35 秒、傷害不變；冷卻 75 秒從結束開始算', () => {
    set({ x: 40 }); const t0 = room.time; tap(room, A, E, 1); assert(A.gol && CH.lureOf(X.snap.sx.find((r) => r[0] === A.id)[1]).champ, '別人看不到'); near(room.modsOf(A, room.time).mult, A.eq.moveMult / 0.55, 1e-6, '移速');
    A.in.bits = IN.FIRE; const hits = [], up = []; run(room, sec(5), () => { for (const e of A.evs) { if (e[0] === 'hit') { hits.push(room.time); assert(e[3] === 130, '傷害 ' + e[3]); } if (e[0] === 'gsw') up.push(e[3]); } A.evs.length = 0; X.hp = 900; X.x = OX + 40; X.y = OY; X.kvx = X.kvy = 0; }); A.in.bits = 0; near(hits[2] - hits[1], 1, 0.05, '間隔'); assert(up[0] === 0.35, '舉劍 ' + up[0]);
    run(room, sec(5), () => !A.gol); near(room.time - t0, 5.5, 0.07, '持續'); near(A.ccd[CHA.cdUid] - room.time, 75, 0.1, '冷卻'); return hits.length + ' 刀';
  });
  await test('死亡提早結束，冷卻照算、重生不重置；後搖結束、還在收劍的時候開也會照新的節奏', () => {
    set(); tap(room, A, E, 1); run(room, 10); A.hp = 1; hurt(A, X, 50); assert(!A.alive && !A.gol); near(A.ccd[CHA.cdUid] - room.time, 75, 0.1); A.respawnAt = room.time + 1; run(room, 40); assert(A.alive, '沒有重生'); assert(A.ccd[CHA.cdUid] - room.time > 70 && A.snap.me.cds[1] > 70, '重生後重置了');
    set({ x: 200 }); tap(room, A, IN.FIRE, 1); run(room, sec(2.1)); assert(!A.gs && A.nextFire[A.w] - room.time > 1.2); tap(room, A, E, 1); assert(A.nextFire[A.w] - room.time < 0.1, '還要等 ' + (A.nextFire[A.w] - room.time));
  });

  group('其他模式');
  await test('每一個模式都跑得動；有隊友的模式才送「有隊友」', () => {
    const out = []; for (const mode of require('../shared/modes.js').order) { const r = mkRoom({ mode, real: true }); if (r.story) continue; const p = join(r, 'A', 'goliath', 0), q = join(r, 'B', 'goliath', 0); for (let i = 0; i < 300; i++) { for (const z of [p, q]) { z.in.aim = i * 0.11; z.in.d = 160; z.in.bits = (i % 9 < 5 ? IN.FIRE : 0) | (i % 37 === 0 ? Q : 0) | (i % 101 === 0 ? E : 0) | (i & 32 ? IN.RIGHT : IN.LEFT); } if (i % 30 === 5) { r.debug(q, { cmd: 'tp', x: p.x, y: p.y }); r.onUse(q); r.onUse(p); } run(r, 1); } assert(Number.isFinite(p.x + p.y + p.hp)); out.push(mode + p.snap.me.gl[3]); }
    return out.join(' ');
  });
  await test('大亂鬥 40 秒：四個歌利亞加各角色亂按，沒有錯誤，數字都正常', () => {
    for (const mode of ['ffa', 'clash']) { const r = mkRoom({ mode, maxPlayers: 16, critMode: 'normal', real: true }), ids = CH.visible(true).filter((c) => !/^t_/.test(c.id)).map((c) => c.id), ps = []; for (let i = 0; i < 16; i++) ps.push(join(r, 'P' + i, i < 4 ? 'goliath' : ids[(i * 5) % ids.length], i & 1));
      for (let i = 0; i < 1200; i++) { for (const p of ps) { const q = ps[(p.id + (i >> 6)) % 16]; p.in.aim = Math.atan2(q.y - p.y, q.x - p.x); p.in.d = Math.min(300, Math.hypot(q.x - p.x, q.y - p.y)); p.in.bits = (Math.random() < 0.7 ? IN.FIRE : 0) | (Math.random() < 0.1 ? [Q, E, IN.SKILL3, IN.FLY, IN.SWAP, IN.ULT, IN.CSKILL, IN.ALT][Math.random() * 8 | 0] : 0) | (q.x > p.x ? IN.RIGHT : IN.LEFT) | (q.y > p.y ? IN.DOWN : IN.UP); if (Math.random() < 0.05) r.onUse(p); } run(r, 1); for (const p of ps) assert(Number.isFinite(p.x + p.y + p.hp + p.stunUntil + p.kvx) && p.x > 0 && p.y > 0, p.chr.id + ' 的數字壞了'); } }
  });

  group('電腦與夢魘');
  const { squad, OX: SX, OY: SY } = require('./squad.js'), LINES = require('../shared/lines.js'), Bots = require('../server/bots.js'), Book = require('../server/playbook.js'), KIND = (q) => LINES.KINDS[q.m.k].id;
  const pace = (n) => (t) => [IN.UP, IN.DOWN][Math.floor(t / (n || 14)) % 2], champ = (w, p, t) => w.room.debug(p, { cmd: 'goliath', champ: t });
  await test('一般電腦：會選到歌利亞（Boss 模式不會）；會揮大劍、開勇士、把隊友丟出去；被請求的電腦會同意，殘血不會', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'goliath'); assert(l.length >= 1 && l.every((a) => a.boss === false), '清單');
    const go = (hp) => { const w = squad(700, { plain: true }), a = w.bot('A', 'goliath', SX - 150, SY, 0, 'hard'), m = w.bot('M', 'vampire', SX - 165, SY + 16, 0, 'hard'), e = w.man('敵', 'wendigo', SX + 40, SY, 1, pace()); const c = {}; w.on = (v) => { if (v[1] === a.p.id || v[0] === 'gld') c[v[0] + (v[0] === 'cs' ? v[5] + ':' + v[2] : '')] = 1; }; w.start(); w.tough(e); w.tough(a.p); w.tough(m.p, hp); w.run(sec(2), () => { if (!c.gld) w.put(m.p, a.p.x - 15, a.p.y + 10); }); w.run(sec(8)); return c; };
    const y = go(1), n = go(0.25); assert(y.gsw && y.gsl && y['cs1:1'] && y['cs0:3'] && y['cs0:1'] && y.gld, J(y)); assert(!n['cs0:1'] && !n.gld, '殘血的也同意了 ' + J(n));
  });
  await test('夢魘：打法資料寫齊（自己對每個正式角色、每個正式角色對他、測試用角色）；主標籤平常是坦克、勇士歌利亞期間是主攻手', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.goliath; for (const id of all) { assert(B.vs[id] && B.vs[id].note, '少了對 ' + id); assert(Book.BOOK[id].vs.goliath && Book.BOOK[id].vs.goliath.note, id + ' 少了對歌利亞'); assert(Roles.has(CH.get(id)), id + ' 沒有主標籤'); }
    const RV = require('../server/playbook-rivals.js').RIVALS; for (const k in RV) assert(RV[k].vs.goliath, k); for (const k of GO.skills) if (k) assert(Book.KINDS[k.kind], k.kind);
    assert(Roles.of(GO, 0, 0).main === 'tank' && Roles.of(GO, 0, CH.lure.CHAMP).main === 'carry' && Roles.of(GO, 0, 0).tags.join() === '重甲,投擲者,威懾者' && Roles.of(GO, 0, CH.lure.CHAMP).tags.join() === '超級戰士,一擊必殺', '標籤');
  });
  await test('夢魘自己：動不了的人馬上砍、砍得中；跑得掉的不追、不對著空氣揮', () => {
    let stun = 0, hit = 0, air = 0; for (let g = 0; g < 4; g++) { const w = squad(710 + g, { plain: true }), a = w.bot('A', 'goliath', SX - 30, SY, 0), e = w.man('敵', 'wendigo', SX + 14, SY, 1); w.start(); w.tough(e); w.tough(a.p); a.p.ccd.fill(w.room.time + 90); w.on = (v) => { if (v[0] === 'gsw' && v[1] === a.p.id) stun++; if (v[0] === 'hit' && v[2] === a.p.id) hit++; }; w.run(sec(4.5), () => { e.stunUntil = w.room.time + 1; }); assert(!a.stats.errors, a.lastError && a.lastError.stack);
      const z = squad(720 + g, { plain: true }), b = z.bot('A', 'goliath', SX - 90, SY, 0), far = z.man('敵', 'dullahan', SX + 60, SY, 1, pace(9)); z.start(); z.tough(far); z.tough(b.p); b.p.ccd.fill(z.room.time + 90); z.on = (v) => { if (v[0] === 'gsw') air++; }; z.run(sec(4), () => { if (far.x < b.p.x + 110) z.put(far, b.p.x + 130, far.y); }); }
    assert(stun >= 4 && hit >= 4, J({ stun, hit })); assert(air <= 1, '對著打不到的人揮了 ' + air + ' 次'); return `${stun} 次舉劍 ${hit} 次砍中，跑得掉的揮了 ${air} 次`;
  });
  await test('夢魘自己：勇士歌利亞等有人被控住或團戰打起來才開，遠遠看到人不會開', () => {
    const go = (d, still, more) => { const w = squad(730, { plain: true }), a = w.bot('A', 'goliath', SX - 60, SY, 0), m = w.man('友', 'vampire', SX - 100, SY + 40, 0), e = w.man('敵', 'wendigo', SX - 60 + d, SY, 1, still ? null : pace()); if (more) w.man('敵二', 'lich', SX - 60 + d, SY + 40, 1, pace()); w.calm = true; w.start(); w.calm = false; w.tough(e); w.tough(a.p); w.tough(m); let at = -1; a.p.ccd[0] = w.room.time + 90; w.on = (v) => { if (v[0] === 'cs' && v[1] === a.p.id && v[5] === CHA.uid && v[2] === 1 && at < 0) at = w.room.tick; }; const t0 = w.room.tick; w.run(sec(3.5), () => { if (still) e.stunUntil = w.room.time + 1; w.put(m, SX - 100, SY + 40); }); return at < 0 ? -1 : (at - t0) / CFG.TICK_RATE; };
    const pin = go(90, true), war = go(90, false, true), far = go(200, false); assert(pin >= 0 && war >= 0, J([pin, war])); assert(far < 0, '離 200 px 就開了');
  });
  await test('出擊：先挑突擊和坦克；同意之後丟到敵人身上；殘血、那邊敵人太多會拒絕並講原因', () => {
    const go = (mates, hp, foes) => { const w = squad(740, { plain: true }), a = w.bot('A', 'goliath', SX - 160, SY, 0), M2 = mates.map((c, i) => w.bot('M' + i, c, SX - 172, SY + (i ? 18 : -18), 0)), E2 = []; for (let i = 0; i < foes; i++) E2.push(w.man('敵' + i, 'lich', SX + 10 + i * 14, SY + i * 18, 1)); w.start(); for (const q of [...E2, a.p]) w.tough(q); M2.forEach((q) => w.tough(q.p, hp)); let ask = 0, land = 0; w.on = (v) => { if (v[0] === 'cs' && v[1] === a.p.id && v[5] === SOR.uid && v[2] === 3 && !ask) ask = v[3]; if (v[0] === 'gld') land = Math.max(land, v[6] + 1); };
      if (foes > 3) { a.p.ask = null; w.run(6); w.room.debug(a.p, { cmd: 'goliath', ask: M2[0].p.id }); } w.run(sec(2.5), () => { if (!land) M2.forEach((q, i) => { if (!q.p.air) w.put(q.p, a.p.x - 12, a.p.y + (i ? 18 : -18)); }); }); const no = w.posts.find((q) => KIND(q) === 'no' && q.m.re === LINES.CODE.toss); for (const q of [a, ...M2]) assert(!q.stats.errors, q.lastError && q.lastError.stack); return { who: M2.findIndex((q) => q.p.id === ask), land, no: no ? LINES.WHY_ID[no.m.why] : '', said: w.posts.some((q) => KIND(q) === 'toss') }; };
    const y = go(['fortuna', 'dullahan'], 1, 1); assert(y.who === 1 && y.land >= 2 && y.said, '挑人、落地：' + J(y)); const t = go(['marksman', 'wendigo'], 1, 1); assert(t.who === 1, '坦克：' + J(t)); const many = go(['dullahan'], 1, 5); assert(!many.land && many.no === 'many', '敵人太多：' + J(many));
    const w = squad(745, { plain: true }), a = w.man('歌', 'goliath', SX - 160, SY, 0), m = w.bot('M', 'dullahan', SX - 172, SY, 0); w.man('敵', 'lich', SX + 10, SY, 1); w.start(); w.tough(m.p, 0.25); w.room.debug(a, { cmd: 'goliath', ask: m.p.id }); w.run(30, () => w.put(m.p, a.x - 12, a.y)); const q = w.posts.find((v) => KIND(v) === 'no' && v.m.re === LINES.CODE.toss); assert(!m.p.air && q && LINES.WHY_ID[q.m.why] === 'hp', '殘血：' + J(q && q.m)); return `丟出去打到 ${y.land - 1} 人`;
  });
  await test('隊友：把人控在他的劍下會說「幫你按住了」；歌利亞聽到就先砍那個人。離他的劍很遠就不說', () => {
    const go = (gx, seed) => { const w = squad(seed, { plain: true }), g = w.bot('G', 'goliath', SX + gx, SY, 0), b = w.bot('B', 'succubus', SX - 70, SY - 10, 0), e = w.man('敵', 'wendigo', SX + 30, SY, 1), e2 = w.man('敵二', 'vampire', SX + 60, SY + 60, 1); w.calm = true; w.start(); w.calm = false; for (const q of [e, e2, g.p, b.p]) w.tough(q); g.p.ccd.fill(w.room.time + 90); let pin = 0; w.run(sec(11), () => { w.put(e, SX + 30, SY); w.put(b.p, SX - 70, SY - 10); w.put(g.p, SX + gx, SY); if (g.mind.tm.pin && g.mind.tm.pin.who === e.id) pin = 1; }); return { n: w.posts.filter((q) => q.p === b.p && KIND(q) === 'pinned' && q.m.who === e.id).length, pin }; };
    let said = 0, far = 0; for (let g = 0; g < 6; g++) { const y = go(-20, 752 + g); if (y.n && y.pin) said++; } for (let g = 0; g < 3; g++) far += go(-300, 752 + g).n; assert(said >= 3, '六場只有 ' + said + ' 場回報'); assert(!far, '很遠也說了'); assert(LINES.text(LINES.CODE.pinned, 1, 0, '') === '幫你按住了', '字'); return `六場裡 ${said} 場按住了、說了，歌利亞也聽到了`;
  });
  await test('對手：看到舉劍就走出去，揮空的比打中的多；他開勇士歌利亞時喊散開、大家都拉開', () => {
    let up = 0, hit = 0; for (let g = 0; g < 6; g++) { const c = ['wendigo', 'dullahan', 'phantom', 'yulefiend', 'succubus', 'miko'][g], w = squad(760 + g, { plain: true }), e = w.man('歌', 'goliath', SX + 20, SY, 1), a = w.bot('A', c, SX - 60, SY, 0); w.men[0].script = () => [IN.FIRE, Math.atan2(a.p.y - e.y, a.p.x - e.x), 60]; w.start(); w.tough(a.p); w.tough(e); w.on = (v) => { if (v[0] === 'gsl') up++; if (v[0] === 'hit' && v[1] === a.p.id && v[2] === e.id && v[3] > 0) hit++; }; w.run(sec(14)); assert(!a.stats.errors, a.lastError && a.lastError.stack); }
    assert(up >= 24 && hit < up * 0.35, `揮 ${up} 次打中 ${hit} 次`);
    const w = squad(770, { plain: true }), e = w.man('歌', 'goliath', SX + 20, SY, 1), a = w.bot('A', 'dullahan', SX - 40, SY - 20, 0), b = w.bot('B', 'succubus', SX - 40, SY + 30, 0); w.start(); for (const q of [e, a.p, b.p]) w.tough(q); const d = (q) => Math.hypot(q.p.x - e.x, q.p.y - e.y), d0 = [d(a), d(b)]; w.room.debug(e, { cmd: 'goliath', champ: 8 }); w.run(sec(2.2)); const s = w.posts.filter((q) => KIND(q) === 'champ'); assert(s.length >= 1 && s.length <= 3 && s[0].m.who === e.id, '喊了 ' + s.length); assert(d(a) > d0[0] + 25 && d(b) > d0[1] + 25, J([d0, [d(a), d(b)]])); return `看到舉劍：${up} 次裡被砍中 ${hit} 次`;
  });
  await test('對手拿盾：背後有牆就不舉盾擋大劍，空曠的地方會擋', () => {
    const go = (x) => { const r = mkRoom(), Lv = require('../server/botlevels.js'), g = join(r, '歌', 'goliath', 1), p = join(r, '盾', 'wendigo', 0), b = Lv.make(r, p, 'nightmare', () => 0.5); p.in = null; run(r, 4); place(r, g, x - 40, 300, 0); r.debug(p, { cmd: 'reset' }); let up = 0, n = 0; g.in.bits = IN.FIRE; run(r, sec(9), () => { b.tick(); p.ccd.fill(r.time + 90); g.hp = g.maxHp; p.hp = p.maxHp; if (!p.skid) r.debug(p, { cmd: 'tp', x, y: 300 }); r.debug(g, { cmd: 'tp', x: x - 40, y: 300 }); g.in.aim = 0; if (g.gs && !g.gs.ang) { n++; if (p.blocking) up++; } }); return up / Math.max(1, n); };
    const open = go(400), wall = go(690); assert(open > 0.15 && wall < open * 0.4, J([open, wall])); return `舉盾的比例：空地 ${(open * 100).toFixed(0)}%、背對牆 ${(wall * 100).toFixed(0)}%`;
  });

  group('不洩漏、角色圖');
  await test('請求只有被問的隊友和歌利亞自己看得到；冷卻、剩幾秒別人看不到，勇士歌利亞大家都看得到', () => {
    const r = mkRoom(), a = join(r, 'A', 'goliath', 0), b = join(r, 'B', 'vampire', 0), c = join(r, 'C', 'vampire', 0), x = join(r, 'X', 'vampire', 1); place(r, a, OX, OY, 0); place(r, b, OX + 20, OY, 0); place(r, c, OX - 90, OY, 0); place(r, x, OX + 90, OY, 0); for (const p of [a, b, c, x]) p.evs.length = 0; tap(r, a, Q, 2);
    assert(a.ask && b.snap.me.gq && !c.snap.me.gq && !x.snap.me.gq && a.snap.me.gl && !x.snap.me.gl && !b.snap.me.gl, '請求'); r.debug(a, { cmd: 'goliath', champ: 5 }); run(r, 2); for (const p of [b, x]) assert(CH.lureOf(p.snap.sx.find((q) => q[0] === a.id)[1]).champ, '看不到');
  });
  await test('角色圖：八個方向、每一格都不一樣、沒有碰到邊；比吃滿級的溫迪戈大；大劍搆得到 80 px；看得到一整塊黑鐵、甲縫的記號色', () => {
    const G = require('../public/js/goliath.js'), WD = require('../public/js/wendigo.js'), s = G.build(GO.look), N = G.CELL, all = new Set(); assert(s.dirs === 8 && s.poses === G.POSES, '大小 ' + J([N, s.dirs, s.poses])); let edge = 0, seam = 0, area = 0, lum = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < s.poses; p++) { let h = '', n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = ((d * N + y) * s.w + p * N + x) * 4; if (s.data[k + 3]) { n++; if (!x || !y || x === N - 1 || y === N - 1) edge++; if (s.data[k] === G.SEAM[0] && s.data[k + 1] === G.SEAM[1] && s.data[k + 2] === G.SEAM[2]) seam++; if (!p) { area++; lum += s.data[k] + s.data[k + 1] + s.data[k + 2]; } h += (y * N + x) + ':' + s.data[k] + ','; } } all.add(h); assert(n > 500, '太空 ' + d + '/' + p); }
    assert(!edge, '碰到邊 ' + edge); assert(seam > 200, '沒有甲縫 ' + seam); assert(all.size >= s.poses * 8 * 0.97, `重複 ${s.poses * 8 - all.size}`); assert(lum / area / 3 < 80, '不夠黑 ' + lum / area / 3); assert(G.SCALE > Math.max(...WD.SCALE), '沒有比溫迪戈大'); { const w = WD.build(CH.get('wendigo').look, 4), wide = (t, n) => { let a = 1e9, b = -1; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (t.data[((2 * n + y) * t.w + x) * 4 + 3]) { a = Math.min(a, x); b = Math.max(b, x); } return b - a + 1; }; assert(wide(s, N) > wide(w, WD.CELLS[4]), '站著沒有比吃滿級的溫迪戈寬：' + wide(s, N) + '、' + wide(w, WD.CELLS[4])); }; assert(G.LEN * G.SCALE > 30, '劍太短'); return `${all.size}／${s.poses * 8} 格都不一樣，站著一格平均 ${Math.round(area / 8)} px`;
  });

  finish();
})();
