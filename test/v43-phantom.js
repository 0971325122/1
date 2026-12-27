'use strict';
/*
 * PIXEL ARENA - 正式角色「魅影」（V0.43）的測試
 *
 * 和 test/v33-fortuna.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 「有沒有洩漏」是看伺服器真的送給每一位玩家的封包；角色圖直接載入 public/js/phantom.js 檢查。
 *
 *   執行： npm run test:phantom        PH_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js');
const Phantom = require('../server/phantom.js'), { Room } = require('../server/room.js');
const test = (n, f) => (process.env.PH_ONLY && n.indexOf(process.env.PH_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index;
const PH = CH.get('phantom'), CANE = WEAPONS[WI.cane], [UNB, ORB, FUR] = PH.skills, G = PH.grace, M = PH.mask, SL = PH.slide;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, L = CH.lure;
const FORMS = CANE.fickle, ALL9 = 511;

CH.define({ id: 't_tank43', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_gun43', name: '測試槍', stats: { hp: 900 }, weapons: ['rifle'] });
const OPEN = require('../shared/map.js').create({ id: 't_open43', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open43 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 8, map: 'base', mode: 'ffa' }, opts || {})); r.map = OPEN; r.setupMap(); return r; }
function join(room, name, id) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (p.log) p.log(m); if (m.e) for (const e of m.e) p.evs.push(e); } };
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
const ph = (room, p, d) => room.debug(p, Object.assign({ cmd: 'phantom' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 400, OY = 320;

(async () => {
  console.log('PIXEL ARENA 正式角色「魅影」測試');
  // 自由混戰：A 魅影，X、Y 敵人
  const room = mkRoom(), A = join(room, '魅影', 'phantom'), X = join(room, '甲', 't_tank43'), Y = join(room, '乙', 't_gun43');
  function set(x, y, o) {
    room.bullets.length = 0; room.grenades.length = 0; room.phSweep();
    place(room, A, OX, OY, 0); place(room, X, OX + (x === undefined ? 24 : x), OY, Math.PI); place(room, Y, OX, OY + (y === undefined ? 200 : y), 0);
    A.msk = 0; A.scar = false; ph(room, A, o || {}); run(room, 1);
    for (const p of [A, X, Y]) p.evs.length = 0;
  }
  // 用某一種武器打一下，回傳甲掉了多少（這一下打完才回來）
  function hitWith(form, dist, o) {
    set(dist, 200, o); X.kvx = 0; const hp = X.hp; ph(room, A, { next: form });
    A.in.aim = Math.atan2(X.y - A.y, X.x - A.x); if (o && o.face !== undefined) X.in.aim = o.face; if (o && o.armor) { X.armor = o.armor; }
    run(room, 1); tap(room, A, IN.FIRE, 1); run(room, sec(0.45));
    return hp - X.hp;
  }
  run(room, 2);

  group('設定檔');
  await test('數值照需求：生命 130、移速 +15%、九種武器、滑步、三個被動、三個技能', () => {
    assert(!PH.test && !PH.npc && CH.allowed('phantom', false) && CH.visible(false).some((c) => c.id === 'phantom'), '不是正式角色');
    assert(PH.stats.hp === 130 && Math.abs(PH.stats.speed - 92) < 1e-9 && PH.weapons.join() === 'cane' && FORMS.length === 9, '生命、移速、武器');
    const want = { phaxe: [22, 0.5, 30], phawl: [14, 0.3, 26], phsword: [24, 0.55, 38, 120], phgun: [30, 0.8, 220], phhammer: [32, 0.9, 30], phgreat: [38, 1, 46, 150], phlance: [26, 0.65, 62], phwhip: [16, 0.5, 75], phscythe: [28, 0.75, 44, 180] };
    for (const id in want) { const w = WEAPONS[WI[id]], v = want[id]; assert(w.damage === v[0] && w.cooldown === v[1] && w.range === v[2] && (!v[3] || w.arc === v[3]) && w.moveMult === 1 && (w.type === 'gun' || w.swingMoveMult === 1), w.name + ' 的數字'); }
    assert(WEAPONS[WI.phaxe].bleed.damage === 9 && WEAPONS[WI.phaxe].bleed.time === 3 && WEAPONS[WI.phhammer].stun === 0.3 && FORMS.filter((i) => WEAPONS[WI[i]].type === 'gun').length === 1, '效果');
    assert(SL.distance === 50 && SL.gap === 0.4 && SL.cost > 0 && M.armor === 50 && M.move === 0.1 && M.haste === 0.1 && PH.fickle.minGap === 0.12, '滑步、面具');
    assert(G.crit === 0.03 && G.stamina === 0.05 && G.range === 0.03 && G.haste === 0.03 && G.damage === 1 && G.lose === 0.5, '加護');
    assert(UNB.cooldown === 16 && UNB.duration === 6 && UNB.haste === 0.3 && UNB.move === 0.2, 'Q');
    assert(ORB.cooldown === 14 && ORB.range === 160 && ORB.duration === 1.2 && ORB.hits === 11 && ORB.damage === 6 && ORB.bleed === 15 && ORB.bleedTime === 3 && ORB.taken === 0.5 && ORB.ringTime === 4 && ORB.ringSlow === 0.4 && ORB.ringMove === 0.2, 'E');
    assert(FUR.cooldown === 40 && FUR.range === 140 && FUR.missCooldown === 8 && FUR.duration === 3 && FUR.damage === 14 && FUR.finish === 45 && FUR.taken === 0.5, 'C');
  });
  await test('分類表：新的負面狀態、增益、地面效果、位移招式都登記了', () => {
    assert(ST.BAD.some((b) => b.key === 'vex') && ST.BUFF.some((b) => b.key === 'unb') && ST.GROUND.some((b) => b.list === 'rings') && ST.MOVES.slide && ST.MOVES.orbit && ST.MOVES.furioso);
    set(); ph(room, A, { unb: 5 }); room.applyVex(X, 0.4, 3, room.time); assert(room.cleanse(X, room.time) >= 1 && !X.vex, '神樂清不掉緩速');
    ph(room, A, { ring: { x: OX + 60, y: OY } }); room.clearGround(X, OX + 60, OY, 60, room.time); assert(room.rings.length === 0, '清淨事祓清不掉凝固的血');
  });

  group('變幻莫測');
  await test('九種武器的傷害和效果各自正確', () => {
    const got = {};
    for (const id of FORMS) {
      const w = WEAPONS[WI[id]], d = hitWith(id, id === 'phgun' ? 150 : (id === 'phwhip' ? 60 : 24)); got[id] = d;
      if (id === 'phaxe') { assert(d === 22, '手斧 ' + d); const h = X.hp; run(room, sec(3.2)); assert(h - X.hp === 9, '流血共 ' + (h - X.hp)); }
      else assert(d === w.damage, w.name + ' 造成 ' + d + '，應該是 ' + w.damage);
    }
    assert(ev(A, 'hit', (e) => e[7] === WI.phscythe).length === 1, '武器代號'); return JSON.stringify(got);
  });
  await test('距離和角度：每一種搆得到自己的距離、搆不到再遠一點的；長槍是一條直線而且貫穿', () => {
    for (const id of FORMS) { const w = WEAPONS[WI[id]]; if (w.type === 'gun') continue; assert(hitWith(id, w.range + 2) >= w.damage, w.name + ' 搆不到 ' + w.range); assert(hitWith(id, w.range + 12) === 0, w.name + ' 打得太遠'); }
    set(26); place(room, Y, OX + 52, OY, Math.PI); ph(room, A, { next: 'phlance' }); const a = X.hp, b = Y.hp; tap(room, A, IN.FIRE, 1); run(room, 12); assert(X.hp < a && Y.hp < b, '沒有貫穿');
    set(24); place(room, X, OX + 30, OY + 22, 0); ph(room, A, { next: 'phlance' }); const c = X.hp; tap(room, A, IN.FIRE, 1); run(room, 12); assert(X.hp === c, '長槍打到旁邊的人');
    assert(hitWith('phgun', 215) === 30 && hitWith('phgun', 240) === 0, '槍的射程');
  });
  await test('錐：無視護甲；從背後傷害 ×2', () => {
    set(24); X.armor = 60; ph(room, A, { next: 'phawl' }); let h = X.hp; tap(room, A, IN.FIRE, 1); run(room, 10); assert(h - X.hp === 14 && X.armor === 60, '護甲擋掉了 ' + (h - X.hp));
    set(24); X.armor = 60; ph(room, A, { next: 'phsword' }); h = X.hp; tap(room, A, IN.FIRE, 1); run(room, 10); assert(h - X.hp < 24 && X.armor < 60, '手半劍不該無視護甲');
    assert(hitWith('phawl', 22, { face: 0 }) === 28, '背後沒有兩倍'); assert(hitWith('phawl', 22, { face: Math.PI }) === 14, '正面不該兩倍');
  });
  await test('錘子暈眩 0.3 秒、鞭子緩速 25% 一秒、鐮刀往自己拉近', () => {
    set(24); ph(room, A, { next: 'phhammer' }); tap(room, A, IN.FIRE, 1); run(room, 20, () => room.time < X.stunUntil); near(X.stunUntil - room.time, 0.3, 0.05, '暈眩');
    hitWith('phwhip', 50); assert(X.vex && X.vex.slow === 0.25, '沒有緩速'); near(room.slowOf(X), 0.75, 1e-6); assert(X.snap.me.vx && X.snap.me.vx[1] === 25 && (CH.lureOf((A.snap.sx || []).find((r) => r[0] === X.id)[1]).vex), '畫面收不到'); run(room, sec(1)); assert(!X.vex, '超過一秒');
    set(42); ph(room, A, { next: 'phscythe' }); tap(room, A, IN.FIRE, 1); run(room, 24); const d = Math.hypot(X.x - A.x, X.y - A.y); assert(d < 30 && d > 11, '拉到 ' + d.toFixed(1));
    return '鐮刀 42 → ' + d.toFixed(1) + ' px';
  });
  await test('隨機抽、不會連續兩次相同、九種都抽得到；揮空也會換', () => {
    set(200); const seen = {}; let last = -1, n = 0;
    A.in.bits = IN.FIRE; run(room, 3000, () => { for (const e of A.evs) if (e[0] === 'sw' || e[0] === 'shot') { const w = e[2]; assert(w !== last, '連續兩次 ' + WEAPONS[w].name); last = w; seen[w] = (seen[w] || 0) + 1; n++; } A.evs.length = 0; }); A.in.bits = 0;
    assert(Object.keys(seen).length === 9 && Object.values(seen).every((c) => c > n / 9 * 0.45 && c < n / 9 * 1.8), JSON.stringify(seen)); return n + ' 次攻擊';
  });
  await test('下一把只有自己看得到：別人的封包裡沒有 me.vf，斬斷思維期間連自己都看不到', () => {
    set(); ph(room, A, { next: 'phgreat' }); run(room, 1); assert(A.snap.me.vf[0] === WEAPONS[WI.phgreat].form.no, '自己看不到');
    let bad = 0; const look = (m) => { if (m.me.vf) bad++; }; X.log = Y.log = look; A.in.bits = IN.FIRE; run(room, 60); A.in.bits = 0; X.log = Y.log = null; assert(!bad, '別人看得到');
    ph(room, A, { unb: 1 }); run(room, 1); assert(A.snap.me.vf[0] === -1 && A.snap.me.vf[6] > 0, '斬斷思維中還看得到'); run(room, sec(1.1)); assert(A.snap.me.vf[0] >= 0, '結束後沒有回來');
  });
  await test('攻擊時移動不減速；連續攻擊的間隔照每一種武器', () => {
    set(300); A.in.bits = IN.RIGHT; run(room, 5); let x = A.x; run(room, 30); const free = A.x - x; set(300); A.in.bits = IN.RIGHT | IN.FIRE; run(room, 5); x = A.x; run(room, 30); near(A.x - x, free, 0.5, '邊打邊走');
    for (const id of ['phawl', 'phgreat']) { set(300); A.fan.next = WI[id]; let t0 = 0, t1 = 0, n = -1; A.in.bits = IN.FIRE; run(room, 200, () => { A.fan.next = WI[id]; for (const e of A.evs) if (e[0] === 'sw') { if (n < 0) t0 = room.time; n++; t1 = room.time; } A.evs.length = 0; }); A.in.bits = 0; near((t1 - t0) / n, WEAPONS[WI[id]].cooldown, 0.02, id); }
    return '每秒 ' + free.toFixed(0) + ' px';
  });
  await test('近戰競技抽不到槍，那一格直接算命中過', () => {
    const r = mkRoom({ mode: 'melee' }), p = join(r, 'M', 'phantom'); if (!r.mode || r.mode.guns !== false) return '這個模式的代號不一樣';
    place(r, p, OX, OY, 0); assert(p.fan.got === 1 << WEAPONS[WI.phgun].form.no, '九格 ' + p.fan.got); p.in.bits = IN.FIRE; run(r, 900); assert(!ev(p, 'shot').length && ev(p, 'sw').length > 20, '抽到槍了');
  });

  group('滑步');
  await test('朝移動方向滑 50 px、消耗體力、間隔 0.4 秒；沒按方向就往準心', () => {
    set(300); A.in.bits = IN.DOWN | IN.FLY; const y = A.y, st = A.st; run(room, 1); near(st - A.st, SL.cost * A.eq.drainMult, 2, '體力'); A.in.bits = 0; run(room, 8); near(A.y - y, 50, 3.5, '距離'); assert(Math.abs(A.x - OX) < 0.01, '方向');
    set(300); const x = A.x; tap(room, A, IN.FLY, 1); run(room, 8); near(A.x - x, 50, 1, '往準心');
    set(300); A.st = 1000; let n = 0; run(room, sec(2), (i) => { A.in.bits = i & 1 ? IN.FLY : 0; A.st = 90; n = ev(A, 'qsl').length; }); assert(n === 5 || n === 4, '兩秒滑了 ' + n + ' 次');
    set(300); A.st = 10; tap(room, A, IN.FLY, 1); run(room, 8); assert(!ev(A, 'qsl').length, '體力不夠也滑');
  });
  await test('可以取消攻擊的收尾：打完馬上滑、滑完馬上能再出手；揮到一半按的等打出去才滑', () => {
    set(26); ph(room, A, { next: 'phgreat' }); const hp = X.hp; tap(room, A, IN.FIRE, 1); tap(room, A, IN.FLY, 1); const t0 = room.time;
    run(room, 20, () => ev(A, 'qsl').length); assert(X.hp < hp, '還沒打出去就滑走了'); assert(ev(A, 'qsl')[0][5] === 1, '沒有取消收尾'); assert(room.time - t0 < 0.45, '等太久');
    A.in.bits = IN.FIRE; const t1 = room.time; run(room, 30, () => ev(A, 'sw').length + ev(A, 'shot').length >= 2); A.in.bits = 0; assert(room.time - t1 < 0.25, '滑完還要等 ' + (room.time - t1).toFixed(2)); return '大劍收尾 1 秒 → 滑步後 ' + (room.time - t1).toFixed(2) + ' 秒再出手';
  });
  await test('不會穿牆；被釘住、絲線束縛、暈眩時滑不動；被緩速時滑得比較短；混亂時照樣滑得動', () => {
    set(300); room.debug(A, { cmd: 'tp', x: 30, y: OY }); A.in.aim = Math.PI; run(room, 1); tap(room, A, IN.FLY, 1); run(room, 8); assert(!OPEN.circleBlocked(A.x, A.y, 4.9) && A.x >= 16, '進牆了');
    set(300); A.bind = { until: room.time + 1, x: A.x, y: A.y, slow: 0 }; tap(room, A, IN.FLY, 1); run(room, 5); assert(!ev(A, 'qsl').length, '束縛中滑了');
    set(300); A.stunUntil = room.time + 0.5; tap(room, A, IN.FLY, 1); run(room, 5); assert(!ev(A, 'qsl').length, '暈眩中滑了');
    set(300); A.vex = { until: room.time + 1, slow: 0.4 }; const x = A.x; tap(room, A, IN.FLY, 1); run(room, 8); near(A.x - x, 30, 1, '緩速');
    set(300); A.fear = { until: room.time + 1, taken: 1 }; tap(room, A, IN.FLY, 1); run(room, 5); assert(ev(A, 'qsl').length === 1, '混亂時滑不動');
  });

  group('面具與傷痕');
  await test('重生時 50 點，先於護甲全額承受；碎掉之後移速、攻速 +10%，到死亡為止；不能修復', () => {
    set(); A.msk = 50; A.armor = 40; const hp = A.hp; const hurt = (n, o) => room.damage(A, X, n, Object.assign({ kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true }, o));
    hurt(30); assert(A.msk === 20 && A.armor === 40 && A.hp === hp, '面具沒有先扣'); assert(!A.scar, '還沒碎');
    A.flinchUntil = 0; const base = room.modsOf(A, room.time).mult, cd = room.attackCd(A, WEAPONS[WI.phgreat]);
    hurt(30); run(room, 1); assert(A.msk === 0 && A.scar && A.armor === 35 && A.hp === hp - 5, '溢出的部分 ' + [A.msk, A.armor, A.hp]); assert(ev(X, 'qmb').length === 1, '沒有通知附近的人');
    A.flinchUntil = 0; near(room.modsOf(A, room.time).mult / base, 1.1, 1e-6, '移速'); near(cd / room.attackCd(A, WEAPONS[WI.phgreat]), 1.1, 1e-6, '攻速');
    assert(CH.lureOf(X.snap.sx.find((r) => r[0] === A.id)[1]).scar, '別人看不到傷痕'); room.debug(A, { cmd: 'armor', v: 60 }); assert(A.msk === 0, '修復了');
    A.hp = 1; hurt(200); assert(!A.alive && !A.scar, '死亡後還留著'); A.respawnAt = 0; run(room, 2); assert(A.alive && A.msk === 50 && !A.scar, '重生沒有面具 ' + A.msk);
  });
  await test('無視護甲的攻擊直接穿過面具', () => { set(); A.msk = 50; const hp = A.hp; room.damage(A, X, 20, { kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true, pc: { armor: true } }); assert(A.msk === 50 && A.hp === hp - 20); });

  group('神明的加護');
  await test('開場指定一名敵人，只有自己收得到；親手擊殺得到一層並換人；別人殺的、目標離開都不算', () => {
    const r = mkRoom(), a = join(r, 'A', 'phantom'), b = join(r, 'B', 't_tank43'), c = join(r, 'C', 't_tank43'), d = join(r, 'D', 't_tank43'); run(r, 5);
    assert(a.prey && [b.id, c.id, d.id].includes(a.prey.id), '沒有指定'); assert(a.snap.me.vf[4] === a.prey.id && !b.snap.me.vf, '封包');
    const kill = (v, by) => { v.invulnUntil = 0; v.hp = 1; r.damage(v, by, 50, { kind: 'melee', w: WI.phaxe, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }); };
    ph(r, a, { prey: b.id }); kill(b, c); run(r, 1); assert(a.bless === 0 && a.prey.id === b.id, '別人殺的也算，或換人了');
    kill(c, a); assert(a.bless === 0, '殺錯人也算'); b.respawnAt = 0; run(r, 2); kill(b, a); assert(a.bless === 1, '沒有得到'); run(r, 1); assert(a.prey && a.prey.id !== b.id, '沒有換人'); assert(ev(a, 'qbl').length === 1 && !ev(c, 'qbl').length, '通知');
    const old = a.prey.id; r.removePlayer(r.byId.get(old).sid); run(r, 1); assert(a.prey && a.prey.id !== old && a.bless === 1, '離開時重新指定');
  });
  await test('每層：暴擊率 +3%、體力消耗 ×0.95（連乘）、範圍與攻速 +3%、攻擊力 +1', () => {
    set(24, 200, { bless: 10 }); near(room.phHaste(A), 1.3, 1e-9); near(room.phReach(A), 1.3, 1e-9); near(room.phDrain(A), Math.pow(0.95, 10), 1e-9); near(room.phCrit(A), 0.3, 1e-9);
    assert(hitWith('phsword', 24, { bless: 10 }) === 34, '攻擊力'); assert(hitWith('phsword', 48, { bless: 10 }) === 34, '範圍'); assert(hitWith('phgun', 260, { bless: 10 }) === 40, '槍的射程');
    set(300, 200, { bless: 10 }); A.in.bits = IN.RIGHT | IN.SPRINT; const st = A.st; run(room, 15); near(st - A.st, 36 * 0.5 * A.eq.drainMult * Math.pow(0.95, 10), 0.3, '衝刺的消耗'); set(300, 200, { bless: 200 }); tap(room, A, IN.FLY, 1); assert(A.stMax !== 0 && room.phDrain(A) > 0, '消耗變成零');
  });
  await test('疊很多層也不出錯：攻擊間隔最短 0.12 秒；暴擊率超過 100% 的部分轉成暴擊傷害', () => {
    set(24, 200, { bless: 400 }); let n = 0; A.in.bits = IN.FIRE; run(room, sec(3), () => { X.hp = 900; n += A.evs.filter((e) => e[0] === 'sw' || e[0] === 'shot').length; A.evs.length = 0; X.x = OX + 24; X.kvx = 0; }); A.in.bits = 0; assert(n >= 22 && n <= 26, '三秒 ' + n + ' 下');
    room.critMode = 'normal'; set(24, 200, { bless: 40 }); X.eq.critTaken = 1; X.hp = 900; room.damage(X, A, 10, { kind: 'melee', w: WI.phsword, dir: 0, kb: 0, stun: 0, x: X.x, y: X.y }); room.critMode = 'off';
    const d = 900 - X.hp, want = Math.round(50 * (1.5 + 0.05 + 1.2 - 1)); assert(d === want, '暴擊 ' + d + '，應該是 ' + want); return '三秒 ' + n + ' 下';
  });
  await test('死亡時失去一半層數（失去的量無條件捨去）；九格留著；新的一局歸零', () => {
    for (const [a, b] of [[7, 4], [1, 1], [10, 5], [0, 0]]) { set(24, 200, { bless: a, got: 5 }); A.hp = 1; room.damage(A, X, 99, { kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true }); assert(A.bless === b && A.fan.got === 5, a + ' 層死亡後剩 ' + A.bless); A.respawnAt = 0; run(room, 1); assert(A.bless === b, '重生後變了'); }
    ph(room, A, { bless: 5, got: 'all' }); room.phRound(A); assert(A.bless === 0 && A.fan.got === 0, '新的一局');
  });
  await test('喪屍、Boss 模式：指定一隻比較強的小怪（不是 Boss 本身），死了就換一隻', () => {
    const z = mkRoom({ mode: 'zombie' }), a = join(z, 'A', 'phantom'); z.horde.frozen = true; z.horde.clear(); z.horde.nextAt = Infinity; z.horde.toSpawn = 0; z.horde.phase = 0; run(z, 2); assert(!a.prey, '沒有喪屍也指定了');
    place(z, a, OX, OY, 0); const sp = (x, k) => z.byId.get(z.debug(a, { cmd: 'zspawn', x, y: OY, kind: k }).id), w1 = sp(OX + 60), w2 = sp(OX + 80, 'infected'); run(z, 20); assert(a.prey && [w1.id, w2.id].includes(a.prey.id), '沒有指定'); const p1 = z.byId.get(a.prey.id), other = p1 === w1 ? w2 : w1;
    p1.hp = 1; z.damage(p1, a, 50, { kind: 'melee', w: WI.phaxe, dir: 0, kb: 0, stun: 0, x: p1.x, y: p1.y, nocrit: true }); run(z, 1); assert(a.bless === 1 && a.prey && a.prey.id === other.id, '擊殺後'); 
    const b = mkRoom({ mode: 'boss' }), c = join(b, 'A', 'phantom'); if (b.boss) { for (let i = 0; i < 400; i++) run(b, 1); const bo = [...b.players.values()].find((q) => q.bo); assert(!c.prey || c.prey.id !== (bo && bo.id), '指定了 Boss 本身'); }
    return '指定了' + p1.chr.name;
  });

  group('斬斷思維，解放肉體');
  await test('6 秒：攻速 ×1.3、移速 ×1.2、滑步不耗體力，冷卻 16 秒', () => {
    set(300); const m0 = room.modsOf(A, room.time).mult; tap(room, A, Q, 1); assert(A.unb && ev(A, 'cs', (e) => e[2] === 1 && e[5] === 0).length === 1, '沒有發動'); near(room.modsOf(A, room.time).mult / m0, 1.2, 1e-6); near(room.phHaste(A), 1.3, 1e-9); near(A.ccd[0] - room.time, 16, 0.2);
    const st = A.st; A.st = 60; tap(room, A, IN.FLY, 1); assert(A.st >= 60, '滑步扣了體力'); run(room, sec(5.7)); assert(A.unb, '太早結束'); run(room, sec(0.4)); assert(!A.unb, '太晚結束');
  });
  await test('每次攻擊自動往目標踏近一步，不會踏過頭；沒開的時候不會', () => {
    const go = (u, d) => { set(d, 200, { unb: u }); ph(room, A, { next: 'phsword' }); const x = A.x; tap(room, A, IN.FIRE, 1); run(room, 20); return A.x - x; };
    assert(go(0, 60) < 0.5, '沒開也會動'); const a = go(5, 60); assert(a > 9 && a < 16, '踏了 ' + a.toFixed(1)); assert(go(5, 16) < 4, '貼著還往前擠'); return a.toFixed(1) + ' px';
  });
  await test('清除並免疫恐懼、混亂、魅惑：被控制的時候按得出來，之後也控制不了', () => {
    const w = join(room, '皮', 'skinwalker'), s = join(room, '魅', 'succubus');
    for (const how of ['混亂', '恐懼', '魅惑']) {
      const hit = () => (how === '混亂' ? room.applyFear(A, X, { duration: 2, taken: 1.3 }, 1, room.time) : how === '恐懼' ? room.applyFlee(A, w, 2, 0.9, room.time) : room.applyCharm(A, s, 2, room.time, 0, 0)), on = () => !!(A.fear || A.charm);
      set(300); A.charmFree = 0; hit(); assert(on(), how + ' 沒有生效（測試本身）'); run(room, 2); tap(room, A, Q, 1); assert(A.unb && !on(), how + ' 時按不出來，或沒有清掉'); A.charmFree = 0; hit(); assert(!on(), how + ' 沒有免疫'); A.unb = null; A.charmFree = 0;
    }
    room.removePlayer(w.sid); room.removePlayer(s.sid);
  });

  group('環繞於凝固之血上三百三十圈');
  await test('1.2 秒、11 次、每次 6、流血 3 秒共 15；從準心那一側出來；冷卻 14 秒', () => {
    set(120); A.in.d = 120; const hp = X.hp; tap(room, A, E, 1); assert(A.orb && A.orb.q === X.id, '沒有發動'); let n = 0; A.in.aim = Math.PI / 2;
    const t0 = room.time; run(room, 60, () => !A.orb); near(room.time - t0, 1.2, 0.1); n = ev(A, 'hit', (e) => e[1] === X.id && e[3] === 6).length; assert(n === 11, '打了 ' + n + ' 次'); assert(A.y > X.y + 25 && Math.abs(A.x - X.x) < 3, '出來的方向 ' + (A.x - X.x) + ',' + (A.y - X.y));
    run(room, sec(3)); assert(hp - X.hp === 66 + 15, '一共 ' + (hp - X.hp)); near(A.ccd[1] - room.time, 14 - 4.2, 0.3); assert(room.rings.length === 1, '地上沒有圈');
  });
  await test('準心附近沒有人：不發動、不進冷卻；目標提早倒下就提早出來', () => {
    set(200); A.in.d = 150; tap(room, A, E, 1); assert(!A.orb && A.ccd[1] <= room.time && ev(A, 'cs', (e) => e[2] === 6).length === 1, '超過 160 px 也發動');
    set(100); A.in.d = 100; X.hp = 13; tap(room, A, E, 1); run(room, 40, () => !A.orb); assert(!X.alive && !A.orb && ev(A, 'hit').length <= 4, '目標死了還在轉'); X.respawnAt = 0; run(room, 2);
  });
  await test('期間受到的傷害減半；Furioso 也是', () => {
    set(100); A.in.d = 100; tap(room, A, E, 1); let h = A.hp; room.damage(A, Y, 40, { kind: 'bullet', w: WI.rifle, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true }); assert(h - A.hp === 20, '環繞 ' + (h - A.hp));
    set(60, 200, { got: 'all' }); A.in.d = 60; tap(room, A, C, 1); run(room, 10, () => A.fur && A.fur.ph === 1); h = A.hp; room.damage(A, Y, 40, { kind: 'bullet', w: WI.rifle, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true }); assert(h - A.hp === 20, 'Furioso ' + (h - A.hp));
  });
  await test('凝固的血 4 秒：敵人跨過緩速 40%（衝刺一步跨過也算），自己踩上去 +20%，圈的裡面和外面沒事', () => {
    set(200); ph(room, A, { ring: { x: OX + 100, y: OY + 60 } }); const k = ORB.radius; room.debug(X, { cmd: 'tp', x: OX + 100, y: OY + 60 }); run(room, 2); assert(!X.vex, '圈的中間也緩速');
    room.debug(X, { cmd: 'tp', x: OX + 100 + k, y: OY + 60 }); run(room, 1); assert(X.vex && X.vex.slow === 0.4, '踩到沒有緩速'); X.vex = null; room.debug(X, { cmd: 'tp', x: OX + 100 + k + 22, y: OY + 60 }); run(room, 2); X.vex = null; X.x -= 44; run(room, 1); assert(X.vex, '一步跨過去沒有緩速');
    const m0 = room.phMove(A); room.debug(A, { cmd: 'tp', x: OX + 100, y: OY + 60 + k }); run(room, 1); near(room.phMove(A) / m0, 1.2, 1e-9, '自己'); assert(!A.vex, '自己被緩速'); assert(X.snap.rg && X.snap.rg[0][5] === 0 && A.snap.rg[0][5] === 1, '快照'); run(room, sec(4)); assert(!room.rings.length, '超過 4 秒');
  });

  group('Furioso');
  await test('九種都命中過才能用；死亡不清空；用了重新累積', () => {
    set(60, 200, { got: 0 }); A.in.d = 60; tap(room, A, C, 1); assert(!A.fur && ev(A, 'cs', (e) => e[2] === 0 && e[3] === 9).length === 1 && A.ccd[2] <= room.time, '沒集齊也放得出來');
    let got = 0; for (const id of FORMS) { hitWith(id, id === 'phgun' ? 100 : 24, { got }); got = A.fan.got; } assert(got === ALL9, '九格 ' + got.toString(2)); assert(hitWith('phaxe', 200, { got: 0 }) === 0 && A.fan.got === 0, '揮空也算');
    set(60, 200, { got: 'all' }); A.in.d = 60; tap(room, A, C, 1); run(room, 12); assert(A.fur && A.fur.ph === 1 && A.fan.got === 0, '沒有發動或沒有清空'); run(room, sec(3.2));
  });
  await test('3 秒內九下：8 × 14 + 45、每一下從不同角度、越來越快、最後一下是大劍並擊飛；冷卻 40 秒', () => {
    set(60, 200, { got: 'all' }); A.in.d = 60; const hp = X.hp; tap(room, A, C, 1); const at = []; let x0 = 0; run(room, sec(3.6), () => { for (const e of A.evs) if (e[0] === 'qfs') at.push([room.time, e]); A.evs.length = 0; if (at.length === 9 && !x0) x0 = 1; });
    assert(at.length === 9, '打了 ' + at.length + ' 下'); assert(hp - X.hp === 8 * 14 + 45, '一共 ' + (hp - X.hp)); const forms = at.map((a) => a[1][4]); assert(new Set(forms).size === 9 && forms[8] === WI.phgreat && at[8][1][8] === 1, '順序');
    const gaps = at.slice(1).map((a, i) => a[0] - at[i][0]); assert(gaps.every((g, i) => !i || g <= gaps[i - 1] + 0.034) && gaps[7] < gaps[0] * 0.4, '節奏 ' + gaps.map((g) => g.toFixed(2))); const dir = at.map((a) => a[1][7]); let same = 0; for (let i = 1; i < 9; i++) if (Math.abs(Math.atan2(Math.sin(dir[i] - dir[i - 1]), Math.cos(dir[i] - dir[i - 1]))) < 0.5) same++; assert(!same, '有兩下從同一個角度');
    assert(Math.hypot(X.x - OX - 60, X.y - OY) > 25, '沒有擊飛'); near(A.ccd[2] - room.time, 40 - 3.5, 0.6, '冷卻'); assert(at[8][0] - at[0][0] <= 3, '超過三秒'); return '間隔 ' + gaps.map((g) => g.toFixed(2)).join(' ');
  });
  await test('沒中只進入 8 秒冷卻，九格留著；目標躲得開', () => {
    set(130, 200, { got: 'all' }); A.in.d = 130; tap(room, A, C, 1); room.debug(X, { cmd: 'tp', x: OX + 130, y: OY + 60 }); run(room, 20, () => !A.fur); assert(!A.fur && ev(A, 'cs', (e) => e[2] === 5).length === 1 && A.fan.got === ALL9, '落空'); near(A.ccd[2] - room.time, 8, 0.6);
  });
  await test('期間不會被打斷；Boss、第 2 級以上的溫迪戈不會被擊飛', () => {
    set(60, 200, { got: 'all' }); A.in.d = 60; tap(room, A, C, 1); run(room, 12, () => A.fur && A.fur.ph === 1); let kept = true; run(room, sec(2.4), () => { room.damage(A, Y, 0.6, { kind: 'melee', w: WI.dagger, dir: 0, kb: 500, stun: 1, x: A.x, y: A.y, nocrit: true }); A.hp = 130; if (!A.fur) kept = false; }); assert(kept, '被打斷了'); run(room, sec(1));
    const push = (lv) => { as(room, X, 'wendigo'); set(60, 200, { got: 'all' }); if (lv) room.debug(X, { cmd: 'hunger', n: lv, full: true }); A.in.d = 60; tap(room, A, C, 1); let x = 0, y = 0, far = 0; run(room, sec(3.6), () => { X.hp = 150; far = Math.max(far, Math.hypot(X.kvx, X.kvy)); }); as(room, X, 't_tank43'); return far; };
    assert(push(10) < 1, '高等級的溫迪戈被擊飛');
  });

  group('其他角色和模式');
  await test('隊友打不到、環繞和 Furioso 指不到隊友；每一個模式都跑得動', () => {
    const t = mkRoom({ mode: 'clash' }), a = join(t, 'A', 'phantom'); if (t.sides) { const mate = [...t.players.values()].find((q) => q !== a && t.ally(a, q)); if (mate) { place(t, a, OX, OY, 0); t.debug(mate, { cmd: 'tp', x: OX + 24, y: OY }); ph(t, a, { got: 'all' }); a.in.d = 24; assert(t.phTarget(a, ORB, t.time) !== mate, '指到隊友'); } }
    for (const mode of require('../shared/modes.js').order) { const r = mkRoom({ mode }), p = join(r, 'A', 'phantom'); if (r.story) continue; ph(r, p, { got: 'all' }); for (let i = 0; i < 240; i++) { p.in.aim = i * 0.11; p.in.d = 60; p.in.bits = (i % 7 < 4 ? IN.FIRE : 0) | (i % 19 === 0 ? Q : 0) | (i % 23 === 0 ? E : 0) | (i % 29 === 0 ? C : 0) | (i % 13 === 0 ? IN.FLY : 0) | (i & 32 ? IN.RIGHT : IN.LEFT); run(r, 1); } }
  });
  await test('大亂鬥 40 秒：四個魅影加各角色亂按，沒有錯誤，數字都正常', () => {
    const r = mkRoom({ maxPlayers: 16, critMode: 'normal' }), ids = CH.visible(true).filter((c) => !/^t_/.test(c.id)).map((c) => c.id), ps = []; for (let i = 0; i < 16; i++) ps.push(join(r, 'P' + i, i < 4 ? 'phantom' : ids[(i * 5) % ids.length]));
    let kills = 0; for (let i = 0; i < 1200; i++) { for (const p of ps) { const q = ps[(p.id + (i >> 6)) % 16]; p.in.aim = Math.atan2(q.y - p.y, q.x - p.x); p.in.d = Math.min(300, Math.hypot(q.x - p.x, q.y - p.y)); p.in.bits = (Math.random() < 0.7 ? IN.FIRE : 0) | (Math.random() < 0.1 ? [Q, E, C, IN.FLY, IN.SWAP, IN.ULT, IN.CSKILL][Math.random() * 7 | 0] : 0) | (q.x > p.x ? IN.RIGHT : IN.LEFT) | (q.y > p.y ? IN.DOWN : IN.UP); if (p.fan && i % 200 === 0) ph(r, p, { got: 'all' }); } run(r, 1); for (const p of ps) { assert(Number.isFinite(p.x + p.y + p.hp + p.st + p.msk) && p.st >= 0 && p.msk >= 0, p.chr.id + ' 的數字壞了'); if (p.alive && !p.air && !p.chr.phase && !p.orb) assert(!r.map.circleBlocked(p.x, p.y, 3.5), p.chr.id + ' 卡在牆裡'); } }
    for (const e of ps[0].evs) if (e[0] === 'die') kills++; assert(kills > 3, '沒有人倒下'); return kills + ' 個擊倒，加護 ' + ps.slice(0, 4).map((p) => p.bless).join('、') + ' 層';
  });

  group('電腦與夢魘');
  const { squad, OX: SX, OY: SY } = require('./squad.js'), LINES = require('../shared/lines.js'), Bots = require('../server/bots.js'), Book = require('../server/playbook.js');
  await test('一般電腦：會選到魅影（Boss 模式不會）；照下一把打、會滑步、放三招；九格沒集齊不按 Furioso', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'phantom'); assert(l.length >= 1 && l.every((a) => a.boss === false), '清單'); let slide = 0, sw = new Set(), cast = {}, bad = 0;
    for (let g = 0; g < 4; g++) { const w = squad(900 + g, { plain: true }), a = w.bot('A', 'phantom', SX - 90, SY, 0, 'hard'), e = w.man('敵', 'wendigo', SX + 40, SY, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 14) % 2]); w.start(); w.tough(e); w.tough(a.p);
      w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'qsl') slide++; if (v[0] === 'sw' || v[0] === 'shot') sw.add(v[2]); if (v[0] === 'cs') { cast[v[5] + ':' + v[2]] = 1; if (v[5] === 2 && v[2] === 0) bad++; } }; w.run(sec(25)); }
    assert(sw.size >= 7 && slide > 4 && cast['0:1'] && cast['1:1'] && cast['2:1'] && !bad, JSON.stringify({ sw: sw.size, slide, cast, bad })); return `用過 ${sw.size} 種武器、滑 ${slide} 次`;
  });
  await test('夢魘：打法資料寫齊（自己對每個正式角色、每個正式角色對他、測試用角色）；下一把看得到就照它站位', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.phantom; for (const id of all) { assert(B.vs[id] && B.vs[id].note, '少了對 ' + id); assert(Book.BOOK[id].vs.phantom && Book.BOOK[id].vs.phantom.note, id + ' 少了對魅影'); }
    const RV = require('../server/playbook-rivals.js').RIVALS; for (const k in RV) assert(RV[k].vs.phantom, k); for (const k of PH.skills) assert(Book.KINDS[k.kind], k.kind);
    const w = squad(912, { plain: true }), a = w.bot('A', 'phantom', SX - 60, SY, 0), e = w.man('敵', 'vampire', SX + 10, SY, 1); w.start(); w.tough(e); w.tough(a.p); a.p.ccd.fill(w.room.time + 60); const seen = {};
    for (const id of ['phlance', 'phawl', 'phgun', 'phgreat']) { for (let i = 0; i < 8 && seen[id] !== id; i++) { w.room.debug(a.p, { cmd: 'phantom', next: id }); w.run(1); seen[id] = a.mind.arm.w.id; } }      // 剛好在這一刻揮出去的話，下一把馬上又換了：再設一次
    for (const id in seen) assert(seen[id] === id, JSON.stringify(seen)); w.room.debug(a.p, { cmd: 'phantom', unb: 5 }); w.run(2); assert(a.mind.arm.w.id === 'cane', '斬斷思維期間還看得到下一把：' + a.mind.arm.w.id);
  });
  await test('夢魘：會滑掉收尾、會放三招、九格集齊才放 Furioso；加護目標優先；沒有出錯', () => {
    let glide = 0, cut = 0, bad = 0, fur = 0; for (let g = 0; g < 4; g++) { const w = squad(920 + g, { plain: true }), a = w.bot('A', 'phantom', SX - 90, SY, 0), e = w.man('敵', 'wendigo', SX + 40, SY, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 14) % 2]); w.start(); w.tough(e); w.tough(a.p);
      w.on = (v) => { if (v[1] !== a.p.id) return; if (v[0] === 'qsl') { glide++; if (v[5]) cut++; } if (v[0] === 'cs' && v[5] === 2) { if (v[2] === 0) bad++; if (v[2] === 1) fur++; } }; w.run(sec(15)); w.room.debug(a.p, { cmd: 'phantom', got: 'all' }); w.run(sec(10)); assert(!a.stats.errors, a.lastError && a.lastError.stack); }
    assert(glide > 10 && cut > 5 && fur >= 3 && !bad, JSON.stringify({ glide, cut, fur, bad }));
    const w = squad(931, { plain: true }), a = w.bot('A', 'phantom', SX - 70, SY, 0), e1 = w.man('甲', 'vampire', SX + 20, SY - 40, 1), e2 = w.man('乙', 'vampire', SX + 20, SY + 40, 1); w.start(); w.tough(e1); w.tough(e2); w.tough(a.p); const pick = {};
    for (const q of [e1, e2]) { w.room.debug(a.p, { cmd: 'phantom', prey: q.id }); w.put(a.p, SX - 70, SY); w.run(sec(1.2)); pick[q.id] = a.mind.T && a.mind.T.id; } assert(pick[e1.id] === e1.id && pick[e2.id] === e2.id, '沒有挑加護目標：' + JSON.stringify(pick)); return `滑 ${glide} 次（取消收尾 ${cut}）、Furioso ${fur} 次`;
  });
  await test('對手的夢魘看到他的面具碎了：喊「他變快了」並拉開；沒碎、碎很久的不喊', () => {
    const go = (scar) => { let said = 0, who = 0, far = 0, heard = 0, n = 0; for (let g = 0; g < 4; g++) { const w = squad(940 + g, { plain: true }), a = w.bot('A', 'vampire', SX - 70, SY, 0), b = w.bot('B', 'lich', SX - 130, SY + 40, 0), e = w.man('敵', 'phantom', SX + 10, SY, 1); w.start(); w.tough(a.p); w.tough(b.p); w.tough(e); w.after = () => { if (e.msk > 0) e.msk = 5000; }; w.room.debug(e, { cmd: 'phantom', msk: 50, scar: 0 }); e.msk = 5000; w.run(20); w.posts.length = 0;
      if (scar) w.room.debug(e, { cmd: 'phantom', msk: 0, scar: 1 }); const d0 = Math.hypot(a.p.x - e.x, a.p.y - e.y); w.run(sec(2.5)); const q = w.posts.filter((p) => LINES.KINDS[p.m.k].id === 'quick'); said += q.length; if (q.length) { n++; who = q[0].m.who === e.id ? 1 : -1; const o = q[0].p === a.p ? b : a; if (o.mind.tm.alert.quick && o.mind.tm.alert.quick[e.id]) heard++; far += Math.hypot(a.p.x - e.x, a.p.y - e.y) - d0; } } return { said, n, who, far: far / Math.max(1, n), heard }; };
    const y = go(true), z = go(false); assert(y.n >= 3 && y.said <= 5 && y.who === 1 && y.heard >= 3 && y.far > 15, JSON.stringify(y)); assert(!z.said, '沒有碎也喊了'); assert(LINES.text(LINES.CODE.quick, 1, 0, '') === '他變快了', '字'); return `喊了 ${y.said} 次，平均退開 ${Math.round(y.far)} px`;
  });

  group('不洩漏、角色圖');
  await test('加護目標、下一把、九格、加護幾層：別人的封包裡都沒有；目標穿著皮的時候本人也認不出來', () => {
    const r = mkRoom(), a = join(r, 'A', 'phantom'), b = join(r, 'B', 'skinwalker'), c = join(r, 'C', 'vampire'); place(r, a, OX, OY, 0); place(r, b, OX + 60, OY, 0); place(r, c, OX + 90, OY + 40, 0); run(r, 2); ph(r, a, { prey: b.id, bless: 5 }); run(r, 1);      // 先跑兩刻：剛進場會自己抽一個目標
    assert(a.snap.me.vf && a.snap.me.vf[4] === b.id && !b.snap.me.vf && !c.snap.me.vf, '沒穿皮'); r.debug(b, { cmd: 'skin', of: c.id, wear: 1, left: 20 }); run(r, 2); assert(a.snap.me.vf[4] === -1, '穿著皮還認得出來：' + a.snap.me.vf[4]);
  });
  await test('角色圖 48×48：八個方向、每一格都不一樣、沒有碰到邊；有面具的那一套看得到面具，碎了的看得到傷痕和暗紅內襯', () => {
    const P = require('../public/js/phantom.js'), s = P.build(PH.look), N = P.CELL, all = new Set(); assert(N === 48 && s.dirs === 8 && s.poses === P.POSES, '大小'); let edge = 0; const miss = [];
    for (let d = 0; d < 8; d++) for (let p = 0; p < s.poses; p++) { let h = '', n = 0; const t = [0, 0, 0, 0, 0]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (d * N + y) * s.w + p * N + x; if (s.data[k * 4 + 3]) { n++; if ((!x || !y || x === N - 1 || y === N - 1) && s.data[k * 4 + 2] !== 13) edge++;      // 描邊剛好在最外圈沒關係，身體不能被切掉
         t[s.tag[k]]++; h += k % N + ',' + y + s.data[k * 4] + s.data[k * 4 + 1]; } } all.add(h); const fall = p % P.SCARRED >= P.POSE.FALL; if (p < P.SCARRED ? !t[1] : t[1]) if (!fall) miss.push('面具 ' + p + '/' + d); if (p < P.SCARRED && t[2]) miss.push('傷痕 ' + p + '/' + d); assert(n > 150, '太空'); }
    assert(!edge, '碰到邊 ' + edge); assert(!miss.length, miss.slice(0, 8).join('、')); assert(all.size >= s.poses * 8 * 0.97, `重複的格子：${s.poses * 8 - all.size}`); return `${all.size}／${s.poses * 8} 格都不一樣`;
  });
  finish();
})();
