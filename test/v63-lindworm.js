'use strict';
/*
 * PIXEL ARENA - 正式角色「林德蠕龍」（V0.63）的測試：身體（跟著頭、不穿牆、每一節都打得到、一次攻擊只算一次、擋路、翻過去）、
 * 類龍種（每一種負面狀態都免疫、擊退和抓取照舊、減傷）、龍鱗（先扣、減傷、移速、長回來）、兩把武器、和別的角色的互動。
 *
 * 和 test/v62-rose.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:lindworm        LW_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js');
const { Room } = require('../server/room.js');
const test = (n, f) => (process.env.LW_ONLY && n.indexOf(process.env.LW_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index;
const LW = CH.get('lindworm'), CLAW = WEAPONS[WI.wyrmclaw], BREATH = WEAPONS[WI.venombreath], BODY = LW.wyrm, KIN = LW.dragonkin, SC = LW.dragonscale;
const PR = CFG.PLAYER_R;

CH.define({ id: 't_tank63', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_gun63', name: '測試槍手', stats: { hp: 900 }, weapons: ['pistol'] });
// 空地，中間偏右有一道直的牆（x 576 ~ 608、y 96 ~ 208），左下有一條兩格寬的走道（y 480 ~ 512、x 96 ~ 400）
const OPEN = require('../shared/map.js').create({
  id: 't_open63', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.',
  build(h) { h.hollow(0, 0, 59, 39, '.'); h.fill(36, 6, 37, 12, '#'); h.fill(6, 28, 24, 29, '#'); h.fill(6, 32, 24, 33, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); }
});
require('../shared/maps.js').byId.t_open63 = OPEN;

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
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.kvx = 0; p.kvy = 0;
  if (p.swing) p.swing = null; p.chainStep = -1; p.nextFire.fill(0);
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const wy = (room, p, d) => room.debug(p, Object.assign({ cmd: 'wyrm' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const segs = (p) => { const o = []; for (let i = 0; i < p.lw.seg.length; i += 2) o.push({ x: p.lw.seg[i], y: p.lw.seg[i + 1] }); return o; };
const hit = (room, v, a, n, o) => room.damage(v, a, n, Object.assign({ kind: 'skill', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
const OX = 400, OY = 300;

(async () => {
  console.log('PIXEL ARENA 正式角色「林德蠕龍」測試');
  const room = mkRoom(), A = join(room, '龍', 'lindworm'), X = join(room, '甲', 't_tank63'), Y = join(room, '乙', 't_tank63'), Z = join(room, '丙', 't_tank63');
  const ALL = [A, X, Y, Z];
  // 林德蠕龍在 (OX, OY) 面向右，身體往左鋪開；其他人放遠
  function set(pos, o) {
    room.bullets.length = 0; room.corpses.length = 0; room.pools.length = 0; room.ally = Room.prototype.ally;
    const far = [[OX + 300, OY - 200], [OX + 300, OY + 200], [OX - 300, OY + 250]];
    [X, Y, Z].forEach((p, i) => { if (p.chr.id !== 't_tank63') as(room, p, 't_tank63'); const q = (pos && pos[i]) || far[i]; place(room, p, q[0], q[1], Math.PI); wy(room, p, { clear: 1 }); });
    if (A.chr.id !== 'lindworm') as(room, A, 'lindworm');
    place(room, A, OX, OY, 0); A.in.d = 60; wy(room, A, Object.assign({ clear: 1, lay: 1 }, o || {})); run(room, 1);
    for (const p of ALL) p.evs.length = 0;
  }
  run(room, 2);

  group('設定檔');
  await test('數值（V0.74.1）：生命 350、移速 64、身體 7 節共 84 px、頭 10／身體 8、兩把武器、類龍種、龍鱗；沒有技能', () => {
    assert(!LW.test && !LW.npc && CH.allowed('lindworm', false) && CH.visible(false).some((c) => c.id === 'lindworm'), '不是正式角色');
    assert(LW.stats.hp === 350 && LW.stats.speed === 64 && LW.stats.hitR === 10 && LW.look.tall && LW.look.head === 'lindworm', '生命、移速、受擊半徑、外觀');
    assert(BODY.segs === 7 && BODY.gap === 12 && BODY.len === 84 && BODY.r === 8 && BODY.squeeze === 1.5, '身體');
    assert(LW.weapons.join() === 'wyrmclaw,venombreath' && LW.skills.every((k) => !k) && !LW.ult && !LW.aux && !LW.sets && !LW.flight, '武器與技能');
    assert(CLAW.type === 'melee' && CLAW.damage === 28 && CLAW.range === 80 && CLAW.arc === 90 && CLAW.cooldown === 1.1 && CLAW.chain.length === 3 && CLAW.charOnly === 'lindworm', '前爪');
    const T3 = CLAW.chain[2]; assert(T3.back && Math.round(CLAW.damage * T3.dmg) === 38 && CLAW.range + T3.range === 120 && CLAW.arc + T3.arc === 270 && T3.kb > 1, '尾掃');
    assert(BREATH.type === 'melee' && BREATH.damage === 24 && BREATH.range === 160 && BREATH.arc === 45 && BREATH.cooldown === 1.8 && BREATH.breath.poison === 15 && BREATH.breath.poisonTime === 3 && BREATH.breath.pool === 3 && BREATH.breath.slow === 0.2, '吐息');
    assert(KIN.taken === 0.3 && SC.max === 30 && SC.taken === 0.6 && SC.slow === 0.15 && SC.regen === 10, '類龍種、龍鱗');
    assert(LW.idx === CH.get('happyrose').idx + 1 && CH.at(LW.idx) === LW, '新角色要接在清單最後 ' + LW.idx);
  });
  await test('分類表有補：中毒清得掉、地上的毒液淨化得掉、定位、法術的分類、歌利亞勇士的那兩句', () => {
    assert(ST.BAD.some((d) => d.key === 'vnm'), '中毒'); assert(ST.GROUND.some((g) => g.list === 'pools'), '毒液');
    assert(['tank', 'control'].indexOf(ROLES.of(LW, 0).main) >= 0, '定位');
    assert(ST.MAGIC.weapon.wyrmclaw === 0 && ST.MAGIC.weapon.venombreath === 0 && ST.MAGIC.weapon.venom === 0, '法術');
    const pg = CH.get('paragon'); if (pg && pg.awe) assert(JSON.stringify(pg).indexOf('lindworm') >= 0, '勇士的台詞');
  });

  group('身體');
  await test('7 節、每節隔 12 px，一節一節照著頭走過的路：先往右再往下，身體是一個直角', () => {
    set(); let s = segs(A);
    for (let i = 0; i < 7; i++) { near(s[i].x, OX - 12 * (i + 1), 0.6, '第 ' + (i + 1) + ' 節 x'); near(s[i].y, OY, 0.6, 'y'); }
    A.in.bits = IN.RIGHT; run(room, sec(1.5)); A.in.bits = IN.DOWN; run(room, sec(0.9)); A.in.bits = 0; run(room, 1);
    s = segs(A); const cx = A.x, down = A.y - (OY);
    assert(down > 36 && down < 60, '往下走了 ' + down);
    let onV = 0, onH = 0; for (const q of s) { if (Math.abs(q.x - cx) < 1 && q.y < A.y && q.y >= OY - 1) onV++; else if (Math.abs(q.y - OY) < 1 && q.x < cx) onH++; }
    assert(onV >= 2 && onH >= 2 && onV + onH === 7, '直的 ' + onV + ' 橫的 ' + onH);
    let px = A.x, py = A.y; for (const q of s) { const d = Math.hypot(q.x - px, q.y - py); assert(d <= 12.01 && d > 8, '節距 ' + d.toFixed(2)); px = q.x; py = q.y; }
    return '直 ' + onV + ' 節、橫 ' + onH + ' 節';
  });
  await test('移速：有龍鱗 52 px/s，龍鱗掉光 64 px/s', () => {
    set(); const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); near(A.x - x0, 52, 1.2, '有龍鱗');
    set(null, { sc: 0, hurt: 0 }); const x1 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); near(A.x - x1, 64, 1.2, '沒有龍鱗'); A.in.bits = 0;
  });
  await test('繞過牆角、走進兩格寬的走道：每一節都不在牆裡，也沒有斷開', () => {
    const map = room.map, ok = () => { let px = A.x, py = A.y; for (const q of segs(A)) { assert(!map.circleBlocked(q.x, q.y, 2), '在牆裡 ' + q.x.toFixed(0) + ',' + q.y.toFixed(0)); assert(Math.hypot(q.x - px, q.y - py) <= 12.01, '斷開了'); px = q.x; py = q.y; } };
    // 繞牆：從牆的左邊貼著往上走、過了牆頂往右、再往下
    set(); place(room, A, 560, 230, -Math.PI / 2); wy(room, A, { lay: 1, sc: 0, hurt: 0 }); run(room, 1); ok();
    A.in.bits = IN.UP; run(room, sec(2.6), ok); A.in.bits = IN.RIGHT; run(room, sec(1.4), ok); A.in.bits = IN.DOWN; run(room, sec(2), ok);
    assert(A.x > 612 && A.y > 150, '沒繞過去 ' + A.x.toFixed(0) + ',' + A.y.toFixed(0));
    // 走道（y 480 ~ 512）：從右邊鑽進去
    place(room, A, 440, 496, Math.PI); wy(room, A, { lay: 1 }); run(room, 1); A.in.bits = IN.LEFT; run(room, sec(4), ok); A.in.bits = 0;
    assert(A.x < 250, '沒走進去 ' + A.x.toFixed(0)); for (const q of segs(A)) assert(q.y > 480 && q.y < 512, '身體跑出走道 ' + q.y);
  });
  await test('瞬移、貼著牆重生：身體在新的地方重新鋪開，碰到牆會轉彎，不留在原地', () => {
    set(); room.debug(A, { cmd: 'tp', x: 150, y: 150, aim: 0 }); run(room, 1);
    for (const q of segs(A)) assert(Math.hypot(q.x - A.x, q.y - A.y) <= 85 && q.x < 200, '還在原地 ' + q.x);
    // 背後 20 px 就是地圖的左牆：鋪不直，會沿著牆轉
    room.debug(A, { cmd: 'tp', x: 40, y: 300, aim: 0 }); run(room, 1);
    let px = A.x, py = A.y, far = 0; for (const q of segs(A)) { assert(!room.map.circleBlocked(q.x, q.y, 2), '鋪進牆裡'); assert(Math.hypot(q.x - px, q.y - py) <= 12.01, '斷開'); far = Math.max(far, Math.hypot(q.x - A.x, q.y - A.y)); px = q.x; py = q.y; }
    assert(far > 40, '全部疊在一起 ' + far.toFixed(0));
  });
  await test('被擊退：頭被打退，身體照樣連著', () => {
    set(null, { sc: 0, hurt: 0 }); const x0 = A.x; hit(room, A, X, 10, { kb: 400, dir: Math.PI / 2 });
    run(room, sec(0.8), () => { let px = A.x, py = A.y; for (const q of segs(A)) { assert(Math.hypot(q.x - px, q.y - py) <= 12.01, '斷開'); px = q.x; py = q.y; } });
    assert(A.y > OY + 25, '沒有被擊退 ' + (A.y - OY)); near(A.x, x0, 1, 'x');
  });
  await test('每一節都打得到：子彈打在第 7 節、匕首砍在第 4 節，都算打中牠', () => {
    set(null, { sc: 0, hurt: 0 }); const tail = segs(A)[6]; as(room, X, 't_gun63'); place(room, X, tail.x, tail.y - 100, Math.PI / 2); X.in.d = 100;
    X.in.bits = IN.FIRE; run(room, 3); X.in.bits = 0; run(room, sec(0.5));
    assert(ev(A, 'hit').length === 1 && A.hp < A.maxHp, '子彈沒打中尾巴'); const hp1 = A.hp;
    as(room, X, 't_tank63'); const mid = segs(A)[3]; place(room, X, mid.x, mid.y - 20, Math.PI / 2); X.in.d = 20; A.evs.length = 0;
    X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, sec(0.5));
    assert(A.hp < hp1, '匕首砍不到身體');
  });
  await test('同一次攻擊只算一次：蓋住整條身體的爆炸、沿著身體貫穿的血矛、掃過好幾節的一刀', () => {
    set(null, { sc: 0, hurt: 0 }); const T = W.THROWABLES.frag;
    room.explode({ id: 9001, x: OX - 42, y: OY + 10, o: X.id, osid: X.sid }, T, room.time); run(room, 1);
    assert(ev(A, 'hit').length === 1, '爆炸打了 ' + ev(A, 'hit').length + ' 次');
    set(null, { sc: 0, hurt: 0 }); as(room, X, 'sovereign'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, OX - 180, OY, 0); X.in.d = 100;
    X.in.bits = IN.W2 || 0; run(room, 2); X.w = X.slots ? X.slots.find((i) => WEAPONS[i].id === 'clotspear') : X.w; X.in.bits = IN.FIRE; run(room, 3); X.in.bits = 0; run(room, sec(1));
    const n = ev(A, 'hit', (e) => e[2] === X.id).length; assert(n === 1, '血矛打了 ' + n + ' 次');
    set(null, { sc: 0, hurt: 0 }); as(room, X, 'sovereign'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, OX - 42, OY - 26, Math.PI / 2); X.in.d = 30;
    X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, sec(0.5));
    const m = ev(A, 'hit', (e) => e[2] === X.id).length; assert(m === 1, '一刀打了 ' + m + ' 次');
  });
  await test('敵人走不過身體；隊友直接穿過', () => {
    set(); const mid = segs(A)[3]; place(room, X, mid.x, mid.y - 40, Math.PI / 2);
    X.in.bits = IN.DOWN; run(room, sec(1.2)); X.in.bits = 0;
    assert(X.y < mid.y - (BODY.r + PR) + 1.5, '穿過去了 ' + (X.y - mid.y)); assert(S(room, X).squeeze > 0.6, '沒有算在擠 ' + S(room, X).squeeze);
    set(); room.ally = function (a, b) { return (a === A && b === Y) || (a === Y && b === A) || Room.prototype.ally.call(this, a, b); };
    place(room, Y, mid.x, mid.y - 40, Math.PI / 2); Y.in.bits = IN.DOWN; run(room, sec(1.2)); Y.in.bits = 0;
    assert(Y.y > mid.y + 20, '隊友被擋住 ' + (Y.y - mid.y));
  });
  await test('持續往身體上擠 1.5 秒就翻過去；中途停下來要重算；翻過去之後又會被擋', () => {
    set(); const mid = segs(A)[3]; place(room, X, mid.x, mid.y - 24, Math.PI / 2);
    X.in.bits = IN.DOWN; run(room, sec(1)); X.in.bits = 0; run(room, sec(0.6)); X.in.bits = IN.DOWN; run(room, sec(1.2));
    assert(X.y < mid.y - 10 && !ev(X, 'lwo').length, '停過還是翻過去了');
    const n = run(room, sec(1.5), () => X.y > mid.y + BODY.r + PR + 2); X.in.bits = 0;
    assert(ev(X, 'lwo').length === 1 && X.y > mid.y + 10, '沒有翻過去 ' + (X.y - mid.y));
    run(room, sec(1.6)); X.in.bits = IN.UP; run(room, sec(1)); X.in.bits = 0;
    assert(X.y > mid.y + (BODY.r + PR) - 1.5, '回頭的時候沒被擋 ' + (X.y - mid.y));
  });
  await test('位移技能越得過去：空間巫術瞬移到身體的另一邊，不會被推回來', () => {
    set(); const mid = segs(A)[3]; as(room, X, 'lich'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, mid.x, mid.y - 45, Math.PI / 2); X.in.d = 100; room.debug(X, { cmd: 'cd0' });
    X.in.bits = IN.CSKILL; run(room, 2); X.in.bits = 0; run(room, sec(0.7));
    assert(X.y > mid.y + 30, '瞬移過不去 ' + (X.y - mid.y)); as(room, X, 't_tank63');
  });
  await test('敵人的子彈被身體擋下、算打中牠；隊友的子彈穿過身體打到後面的敵人', () => {
    set(null, { sc: 0, hurt: 0 }); const mid = segs(A)[3];
    as(room, X, 't_gun63'); place(room, X, mid.x, mid.y - 90, Math.PI / 2); X.in.d = 100; place(room, Y, mid.x, mid.y + 50, 0);
    X.in.bits = IN.FIRE; run(room, 3); X.in.bits = 0; run(room, sec(0.6));
    assert(A.hp < A.maxHp && Y.hp === Y.maxHp, '沒擋住 ' + A.hp + ' / ' + Y.hp);
    set(null, { sc: 0, hurt: 0 }); room.ally = function (a, b) { return (a === A && b === X) || (a === X && b === A) || Room.prototype.ally.call(this, a, b); };
    as(room, X, 't_gun63'); place(room, X, mid.x, mid.y - 90, Math.PI / 2); X.in.d = 100; place(room, Y, mid.x, mid.y + 50, 0);
    X.in.bits = IN.FIRE; run(room, 3); X.in.bits = 0; run(room, sec(0.6));
    assert(A.hp === A.maxHp && Y.hp < Y.maxHp, '隊友的子彈沒穿過 ' + A.hp + ' / ' + Y.hp);
  });
  await test('倒下之後身體不擋路、也打不到', () => {
    set(); const mid = segs(A)[3]; hit(room, A, X, 9999, { slay: true, pure: true }); run(room, 1); assert(!A.alive, '沒死');
    place(room, X, mid.x, mid.y - 30, Math.PI / 2); X.in.bits = IN.DOWN; run(room, sec(1)); X.in.bits = 0; assert(X.y > mid.y + 10, '屍體擋路');
    A.respawnAt = 0; run(room, 2);
  });

  group('類龍種');
  await test('每一種負面狀態都免疫：分類表裡的每一項都留不住（層數類的除外）', () => {
    set(); const now = () => room.time, bad = [], KEEP = { mth: 1, mk: 1, bls: 1, nmk: 1, xn: 1 };
    for (const d of ST.BAD) {
      if (KEEP[d.key]) continue;
      set();
      const v = d.time ? now() + 5 : d.off === 'one' ? 0.5 : d.off === 'zero' ? now() + 5 : d.key === 'bleeds' ? [{ a: X.id, sid: X.sid, until: now() + 5, next: now() + 0.5, dps: 6, tick: 0.5, acc: 0 }]
        : d.key === 'xc' ? [{ fn: 0, until: now() + 5 }] : { until: now() + 5, t0: now(), by: X.id, a: X.id, sid: X.sid, o: X.id, osid: X.sid, n: 1, slow: 0.5, sight: 60, taken: 1.5, dealt: 0.2, add: 0.3, no: now() + 5, half: now() + 5, hp: A.hp, x: A.x, y: A.y, k: {}, ids: [], leech: 0 };
      A[d.key] = v;
      try { room.wyrmCalm(A, now()); } catch (e) { bad.push(d.key + ' 清的時候出錯：' + e.message); continue; }
      const left = A[d.key], gone = d.off === 'one' ? left === 1 : d.off === 'now' ? left.until <= now() + 1e-6 : !left || (d.time && left <= now());
      if (!gone) bad.push(d.key + '（' + d.name + '）');
    }
    assert(!bad.length, '留得住：' + bad.join('、'));
    return (ST.BAD.length - Object.keys(KEEP).length) + ' 種';
  });
  await test('真的打在身上：暈眩、硬直、混亂、變暗、凋零、震懾、流血、魅惑、中毒、閃光都沒有效果，傷害照算', () => {
    set(null, { sc: 0, hurt: 0 }); const now = room.time; A.lwNote = -1e9;
    hit(room, A, X, 20, { stun: 2, stagger: 1 }); assert(A.stunUntil <= now && A.flinchUntil <= now, '暈了'); assert(A.hp === A.maxHp - 14, '傷害 ' + (A.maxHp - A.hp));
    room.applyFear(A, X, { duration: 5, taken: 1.5 }, 1, now); assert(!A.fear, '混亂');
    room.applyDim(A, X, { duration: 5, slow: 0.4, sight: 80 }, 1, now); assert(!A.dim, '變暗');
    room.applyWither(A, X, 2, now); assert(!A.wt, '凋零');
    room.applyMute(A, X, 3, now); assert(!A.mute, '震懾');
    room.applyBleed(A, X, { bleedTime: 3, bleedDps: 8, bleedTick: 0.5 }, now); assert(!A.bleeds, '流血');
    assert(room.applyCharm(A, X, 2, now) === false && !A.charm, '魅惑');
    assert(room.applyVenom(A, X, BREATH.breath, now) === false && !A.vnm, '中毒');
    room.explode({ id: 9002, x: A.x + 20, y: A.y, o: X.id, osid: X.sid }, W.THROWABLES.flash, now); run(room, 2); assert(A.flashUntil <= room.time && A.stunUntil <= room.time, '閃光');
    A.chill = 0.5; A.ebb = { no: room.time + 5, half: room.time + 5, hp: A.hp }; run(room, 2);
    near(room.slowOf(A), 1, 1e-6, '緩速'); assert(room.canHeal(A) || A.hp >= A.maxHp, '無法回復'); assert(room.sightOf(A) === 0, '視野');
    assert(ev(A, 'lwi').length >= 1, '沒有「免疫」的提示');
  });
  await test('擊退、抓取照樣有效：被打退；溫迪戈的食人巫術抓得住牠（附帶的暈眩不算）', () => {
    set(null, { sc: 0, hurt: 0 }); const x0 = A.x; hit(room, A, X, 10, { kb: 400, dir: 0, stun: 1 }); run(room, sec(0.6));
    assert(A.x > x0 + 25, '沒有被擊退 ' + (A.x - x0)); assert(A.stunUntil <= room.time, '暈了');
    set(null, { sc: 0, hurt: 0 }); as(room, X, 'wendigo'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, OX + 24, OY, Math.PI); X.in.d = 20; room.debug(X, { cmd: 'hunger', n: 20, full: true }); room.debug(X, { cmd: 'cd0' });
    let held = false; X.in.bits = IN.SKILL2; run(room, sec(1), () => { if (A.grabbedBy === X.id) held = true; return held; }); X.in.bits = 0; run(room, sec(1.6));
    assert(held, '抓不住'); assert(A.hp < A.maxHp, '沒受傷');
  });
  await test('層數疊得上去：咒印留在身上、引爆照樣受傷，但不會被暈眩或混亂；蝴蝶和快感也留著', () => {
    set(null, { sc: 0, hurt: 0 }); room.debug(A, { cmd: 'mark', n: 3 }); run(room, sec(0.5)); assert(A.mk && A.mk.n === 3, '咒印被清掉了');
    as(room, X, 'lich'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, OX + 70, OY, Math.PI); X.in.d = 70; room.debug(X, { cmd: 'cd0' }); A.evs.length = 0;
    X.in.bits = IN.SKILL; run(room, 3); X.in.bits = 0; run(room, sec(1.2));
    assert(ev(A, 'mkx').length >= 1 || !A.mk, '沒有引爆'); assert(A.hp < A.maxHp, '引爆沒受傷'); assert(!A.fear && A.stunUntil <= room.time, '被控制了');
    set(null, { sc: 0, hurt: 0 }); room.debug(A, { cmd: 'rose', bliss: 4, by: X.id, t: 8 }); room.debug(A, { cmd: 'banshee', moth: 2, by: X.id }); run(room, sec(0.5));
    assert(A.bls && A.bls.n === 4, '快感被清掉了');
  });
  await test('受到的所有傷害 −30%：一般、固定傷害都算；直接處決不算', () => {
    set(null, { sc: 0, hurt: 0 }); hit(room, A, X, 100); assert(A.hp === A.maxHp - 70, '一般 ' + (A.maxHp - A.hp));
    set(null, { sc: 0, hurt: 0 }); hit(room, A, X, 100, { pure: true, pierce: true }); assert(A.hp === A.maxHp - 70, '固定 ' + (A.maxHp - A.hp));
    set(null, { sc: 0, hurt: 0 }); hit(room, A, X, 100, { slay: true, pure: true }); assert(A.hp === A.maxHp - 100, '處決 ' + (A.maxHp - A.hp));
  });

  group('龍鱗');
  await test('30 點、最先扣：龍鱗還在時減傷 60%，護甲和生命都不動', () => {
    set(); A.armor = 50; hit(room, A, X, 50);
    assert(A.dsc === 10 && A.hp === A.maxHp && A.armor === 50, '龍鱗 ' + A.dsc + ' 生命 ' + A.hp + ' 護甲 ' + A.armor);
    const e = ev(A, 'lws')[0] || (run(room, 1), ev(A, 'lws')[0]); assert(e && e[2] === 20 && e[3] === 10, '事件 ' + JSON.stringify(e));
    const h = ev(A, 'hit')[0]; assert(h && h[3] === 20 && h[12] === 20, 'hit ' + JSON.stringify(h));
  });
  await test('扣完的那一下：多出來的部分改照 −30% 算，鱗片剝落；固定傷害也先扣龍鱗', () => {
    set(); hit(room, A, X, 100); run(room, 1);            // 100 × 0.4 = 40：30 給龍鱗，剩下 10 改回 ×0.7 ÷ 0.4 = 17.5 → 18
    assert(A.dsc === 0 && A.hp === A.maxHp - 18, '生命 ' + (A.maxHp - A.hp)); assert(ev(A, 'lwb').length === 1, '沒有剝落的事件');
    set(); hit(room, A, X, 50, { pure: true, pierce: true }); assert(A.dsc === 10 && A.hp === A.maxHp, '固定傷害 ' + A.dsc);
    set(); hit(room, A, X, 300, { slay: true, pure: true }); assert(A.dsc === SC.max && A.hp === 0 || !A.alive, '處決不該扣龍鱗'); A.respawnAt = 0; run(room, 2);
  });
  await test('連續 10 秒沒受傷全部長回來；中途受傷就重算；重生是滿的', () => {
    set(); hit(room, A, X, 200); assert(A.dsc === 0, '沒扣完'); A.evs.length = 0;
    run(room, sec(9)); assert(A.dsc === 0, '太早長回來'); hit(room, A, X, 5); run(room, sec(9)); assert(A.dsc === 0, '受傷之後沒有重算');
    run(room, sec(1.3)); assert(A.dsc === SC.max && ev(A, 'lwg').length === 1, '沒長回來 ' + A.dsc);
    hit(room, A, X, 9999, { slay: true, pure: true }); run(room, 1); A.respawnAt = 0; run(room, 2); assert(A.alive && A.dsc === SC.max, '重生 ' + A.dsc);
  });
  await test('快照：每一隻的龍鱗和 7 節身體，敵人也看得到', () => {
    set(); hit(room, A, X, 25); place(room, X, OX + 60, OY - 60, 0); run(room, 2);
    for (const p of [A, X]) { const r = (p.snap.wm || []).find((q) => q[0] === A.id); assert(r && r[1] === 20 && r[2] === 30 && r.length === 3 + 14, p.name + ' 的快照 ' + JSON.stringify(r)); near(r[3], OX - 12, 1, '第一節'); }
  });

  group('武器');
  await test('前爪：28 傷害、80 px、90°，1.1 秒一下', () => {
    set([[OX + 76, OY], [OX + 60, OY - 62]]); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.8));
    assert(X.hp === X.maxHp - 28, '正前方 76 px ' + (X.maxHp - X.hp)); assert(Y.hp === Y.maxHp, '46° 外也打到了');
    set([[OX + 96, OY]]); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.8)); assert(X.hp === X.maxHp, '96 px 打到了');
    set([[OX + 60, OY]]); A.in.bits = IN.FIRE; run(room, sec(2.3)); A.in.bits = 0; const sw = ev(A, 'sw'); assert(sw.length === 3, '2.3 秒揮了 ' + sw.length + ' 下');
  });
  await test('三段循環：第三下尾掃 38 傷害、半徑 120 px，掃到兩側和背後、把人打退，正前方掃不到', () => {
    set([[OX + 100, OY], [OX - 20, OY - 100], [OX - 110, OY + 10]]); A.in.bits = IN.FIRE; run(room, sec(3.2)); A.in.bits = 0; run(room, sec(0.4));
    const sw = ev(A, 'sw'); assert(sw.length === 3 && sw[2][3] === 2 && sw[2][4] === 1, '連段 ' + JSON.stringify(sw.map((e) => e[3])));
    assert(X.hp === X.maxHp, '正前方 100 px 被尾掃打到'); assert(Y.hp === Y.maxHp - 38, '側面 ' + (Y.maxHp - Y.hp)); assert(Z.hp === Z.maxHp - 38, '背後 ' + (Z.maxHp - Z.hp));
    assert(Math.hypot(Y.x - A.x, Y.y - A.y) > 130, '沒有打退 ' + Math.hypot(Y.x - A.x, Y.y - A.y).toFixed(0));
    set([[OX + 60, OY]]); A.in.bits = IN.FIRE; run(room, sec(3.5)); A.in.bits = 0;
    const s2 = ev(A, 'sw').map((e) => e[3]); assert(s2.join() === '0,1,2,0', '第四下沒有回到第一段 ' + s2.join());
  });
  await test('毒液吐息：160 px、45° 的扇形 24 傷害，中毒 3 秒共 15；牆擋得住；不耗彈藥', () => {
    set([[OX + 150, OY], [OX + 100, OY - 60]]); A.w = WI.venombreath; assert(!A.ammo[A.w], '有彈藥'); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.7));
    assert(X.hp === X.maxHp - 24, '150 px ' + (X.maxHp - X.hp)); assert(Y.hp === Y.maxHp, '31° 外也噴到'); assert(S(room, X).venom > 2, '沒中毒');
    run(room, sec(3.2)); assert(X.hp === X.maxHp - 24 - 15, '中毒一共 ' + (X.maxHp - 24 - X.hp)); assert(!X.vnm, '毒沒有結束');
    assert(ev(X, 'hit', (e) => e[7] === WI.venom).length >= 5, '中毒的傷害代號');
    // 牆：x 576 ~ 608
    set(); place(room, A, 540, 150, 0); wy(room, A, { lay: 1 }); place(room, X, 640, 150, Math.PI); A.w = WI.venombreath; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.8));
    assert(X.hp === X.maxHp && !X.vnm, '隔著牆噴到了');
  });
  await test('地上的毒液留 3 秒：踩到的敵人緩速 20%，隊友和自己不會；時間到就乾掉', () => {
    set(); A.w = WI.venombreath; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.6)); assert(room.pools.length === 1, '沒有毒液');
    place(room, X, OX + 90, OY, Math.PI); run(room, 2); near(room.slowOf(X), 0.8, 1e-6, '敵人'); assert(X.snap.vp && X.snap.vp.length === 1 && X.snap.me.vn && X.snap.me.vn[1] === 20, '快照');
    place(room, Y, OX + 90, OY - 80, Math.PI); run(room, 2); near(room.slowOf(Y), 1, 1e-6, '扇形外面');
    room.ally = function (a, b) { return (a === A && b === Z) || (a === Z && b === A) || Room.prototype.ally.call(this, a, b); };
    place(room, Z, OX + 70, OY + 4, Math.PI); run(room, 2); near(room.slowOf(Z), 1, 1e-6, '隊友');
    run(room, sec(3)); assert(!room.pools.length, '沒有乾掉'); near(room.slowOf(X), 1, 1e-6, '乾了之後');
  });

  group('互動');
  await test('歌利亞丟不動牠：不會選牠，身邊只有牠的時候提示「太長了」', () => {
    set(); room.ally = function (a, b) { return (a === A && b === X) || (a === X && b === A) || Room.prototype.ally.call(this, a, b); };
    as(room, X, 'goliath'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, OX + 20, OY, Math.PI); room.debug(X, { cmd: 'cd0' });
    assert(!room.tossable(X, A, 1e9), '丟得動'); room.hasMates = () => true;
    X.in.bits = IN.SKILL; run(room, 3); X.in.bits = 0; run(room, 2); delete room.hasMates;
    assert(!X.ask && !X.lf, '舉起來了'); assert(ev(X, 'lwx').length === 1, '沒有提示');
  });
  await test('皮行者：龍鱗掉在地上會多看一眼；殺了牠也拿不到皮', () => {
    set(); as(room, X, 'skinwalker'); room.debug(X, { cmd: 'kit', w: null }); place(room, X, OX + 60, OY, Math.PI);
    hit(room, A, X, 200); run(room, 1); assert(ev(X, 'lwk', (e) => !e[4]).length === 1, '沒有多看一眼');
    hit(room, A, X, 9999, { slay: true, pure: true }); run(room, 1); assert(!A.alive && !X.skin, '拿到皮了'); assert(ev(X, 'lwk', (e) => e[4] === 1).length === 1, '沒有「穿不起來」');
    A.respawnAt = 0; run(room, 2);
  });
  await test('東京：身體還在軌道上也算被電車撞；離塔邊很近就滑下去', () => {
    set(); const K = { onTrack: (x, y) => x < OX - 60 };
    assert(!K.onTrack(A.x, A.y) && room.wyrmOnTrack(A, K), '身體在軌道上沒算到'); assert(!room.wyrmOnTrack(X, K), '別人不該算');
    assert(room.wyrmLip(A, 2) === 2 - BODY.edge && BODY.edge > 0, '邊緣');
    const src = require('fs').readFileSync(require('path').join(__dirname, '../server/tokyo.js'), 'utf8'); assert(/wyrmOnTrack/.test(src) && /wyrmLip/.test(src), 'tokyo.js 沒有接上');
  });
  await test('同場兩隻加八個人：伺服器一個 tick 花的時間', () => {
    const r2 = mkRoom(), ps = []; for (let i = 0; i < 10; i++) ps.push(join(r2, 'p' + i, i < 2 ? 'lindworm' : 't_gun63'));
    run(r2, 3); ps.forEach((p, i) => { place(r2, p, 200 + (i % 5) * 60, 200 + Math.floor(i / 5) * 80, 0); p.in.bits = IN.FIRE | (i % 2 ? IN.LEFT : IN.RIGHT); p.in.d = 80; });
    const t0 = process.hrtime.bigint(); run(r2, 600); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 600;
    assert(ms < 4, '一個 tick ' + ms.toFixed(2) + ' ms'); return ms.toFixed(3) + ' ms／tick（含組封包）';
  });

  try { require('fs').unlinkSync(require('path').join(__dirname, '_lw_smoke.js')); } catch (e) { /* 沒有就算了 */ }
  finish();
})();
