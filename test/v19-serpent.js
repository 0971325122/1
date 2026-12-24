'use strict';
/*
 * PIXEL ARENA V0.19 - 測試用角色「環繞世界之蛇」的測試
 *
 * 和 test/v17-skinwalker.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 最後一組直接載入 public/js/serpent.js、leviathan.js 檢查角色圖和巨尾的影格。
 *
 *   執行： npm run test:serpent
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE;
const SP = CH.get('serpent'), KICK = WEAPONS[WI.stomp], TAIL = WEAPONS[WI.worldtail], K = TAIL.tail, S = SP.scales;
const LAND = K.delay + K.rise + K.fall;

CH.define({ id: 't_tank19', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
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
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const point = (p, x, y) => { p.in.aim = Math.atan2(y - p.y, x - p.x); p.in.d = Math.hypot(x - p.x, y - p.y); };
const as = (room, p, id, e) => { room.debug(p, { cmd: 'loadout', loadout: { c: id, t: 'frag', e: e || { h: null, b: null, x: null } } }); };
const hold = (room, p, id) => { room.onSwitch(p, WI[id]); p.swapUntil = 0; };

(async () => {
  console.log('PIXEL ARENA V0.19 測試用角色「環繞世界之蛇」測試');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '少女'), B = join(room, '乙'), C = join(room, '丙');
  const map = room.map, Fd = H.finder(map), open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  as(room, A, 'serpent'); room.debug(B, { cmd: 'char', id: 't_tank19' }); room.debug(C, { cmd: 'char', id: 't_tank19' });
  room.debug(B, { cmd: 'kit', w: ['dagger'] }); room.debug(C, { cmd: 'kit', w: ['dagger'] });
  // 一面牆：左邊有 60 px 空地
  let wall = null;
  for (const r of map.rects) if (!wall && r.h >= 30 && Fd.boxFree(r.x - 90, r.y + 4, r.x - 1, r.y + r.h - 4)) wall = r;
  assert(wall, '找不到牆');
  function setup(bx, cx) {
    place(room, A, OX + 40, OY, 0); place(room, B, OX + 40 + (bx || 24), OY, Math.PI); place(room, C, OX + 40 + (cx || 235), OY, Math.PI);
    hold(room, A, 'stomp'); run(room, 1); clearAll(room);
  }
  // 對 (x, y) 揮一次巨尾，跑到砸下去為止
  function slam(x, y, each) { hold(room, A, 'worldtail'); point(A, x, y); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; return run(room, sec(LAND) + 1, each); }

  group('設定檔');
  await test('測試用角色：編號 36、武器代號 67、68、動作代號 47；預設選不到、打開開關才帶得進場', () => {
    assert(SP.idx === 36 && CH.at(35).id === 'skinwalker' && WI.stomp === 67 && WI.worldtail === 68 && ACT.POINT === 47, '編號：' + [SP.idx, WI.stomp, WI.worldtail]);
    assert(SP.test && !SP.npc && !CH.visible(false).some((c) => c.id === 'serpent') && !CH.allowed('serpent', false) && CH.allowed('serpent', true), '開關');
    assert(Loadout.normalize({ c: 'serpent' }, { testChars: false }).c === CH.defaultId && Loadout.normalize({ c: 'serpent' }, { testChars: true }).c === 'serpent', '配置');
  });
  await test('數值照需求', () => {
    assert(SP.stats.hp === 250 && SP.stats.speed === 80 && !SP.allSkills.some(Boolean) && !SP.flight && !SP.sets && !SP.ult && !SP.aux, '生命、移速、沒有主動技能');
    assert(SP.weapons.join() === 'stomp,worldtail', '武器順序');
    assert(KICK.damage === 40 && KICK.cooldown === 0.5 && KICK.range === 30 && KICK.wallSlam.damage === 20 && KICK.wallSlam.stun === 0.5, '踹');
    assert(TAIL.cooldown === 1.6 && K.delay === 0.5 && K.radius === 100 && K.inner === 0.5 && K.damage === 200 && K.stun === 1 && K.outer === 100 && K.crack === 4 && K.min === 40 && K.max === 320, '巨尾');
    assert(S.mult === 3 && S.base === 90 && S.delay === 5 && S.regen === 15, '鱗片');
  });

  group('踹');
  await test('40 傷害、0.5 秒一下、30 px 以外打不到；空地上被踹飛超過 90 px，不多受傷', () => {
    setup(24); const x0 = B.x; B.hp = 900;
    A.in.bits = IN.FIRE; run(room, sec(0.3)); A.in.bits = 0; run(room, sec(1));
    assert(900 - B.hp === 40, '傷害 ' + (900 - B.hp)); assert(B.x - x0 > 90, '踹飛 ' + (B.x - x0)); assert(!ev(B, 'wk').length, '沒有撞牆');
    setup(24); A.in.bits = IN.FIRE; const at = [];
    run(room, 60, (i) => { if (ev(A, 'sw').length > at.length) at.push(i); }); A.in.bits = 0;
    near((at[at.length - 1] - at[0]) / (at.length - 1) / TICK, 0.5, 0.02, '間隔');
    setup(40); B.hp = 900; A.in.bits = IN.FIRE; run(room, 10); A.in.bits = 0; run(room, 5); assert(B.hp === 900, '40 px 打不到');
    return '踹飛約 129 px（算出來的）';
  });
  await test('踹到牆上：再加 20 傷害、暈眩 0.5 秒，一次踹擊只算一次；已經貼著牆也算', () => {
    for (const gap of [40, 6]) {
      const wy = wall.y + wall.h / 2; setup();
      place(room, B, wall.x - gap, wy); place(room, A, wall.x - gap - 22, wy); hold(room, A, 'stomp'); run(room, 1); clearAll(room); B.hp = 900;
      A.in.bits = IN.FIRE; run(room, 3); A.in.bits = 0;
      let stun = 0; run(room, sec(0.45), () => { if (B.stunUntil > room.time) stun = Math.max(stun, B.stunUntil - room.time); });
      assert(900 - B.hp === 60, gap + ' px：傷害 ' + (900 - B.hp)); near(stun, 0.5, 0.05, '暈眩'); assert(ev(B, 'wk').length === 1, '事件 ' + ev(B, 'wk').length);
    }
  });

  group('巨尾');
  await test('按下去 0.5 秒後破土、' + LAND.toFixed(1) + ' 秒砸下；中心 200 傷害加暈眩 1 秒，外圈 100 傷害並擊飛，100 px 以外沒事', () => {
    setup(140, 215);                                     // 落點在 B 身上；C 離落點 75 px
    const t0 = room.time; B.hp = C.hp = 900; let hitAt = 0;
    slam(B.x, B.y, () => { if (!hitAt && B.hp < 900) hitAt = room.time - t0; });
    near(hitAt, LAND, 0.1, '砸下的時間');
    assert(900 - B.hp === 200 && 900 - C.hp === 100, '傷害 ' + [900 - B.hp, 900 - C.hp]);
    near(B.stunUntil - room.time, 1, 0.1, '暈眩'); assert(ev(C, 'la', (e) => e[1] === C.id).length === 1 && !ev(C, 'la', (e) => e[1] === B.id).length, '外圈擊飛');
    const x1 = C.x; run(room, sec(0.8)); assert(C.x - x1 > 25, '往外飛 ' + (C.x - x1));
    assert(ev(C, 'wt', (e) => e[2] === 1).length === 1 && ev(C, 'wt', (e) => e[2] === 2 && e[7] === 2).length === 1, '事件');
    setup(140, 250); C.hp = 900; slam(B.x, B.y); assert(C.hp === 900, '110 px 沒事');
  });
  await test('落點由準心決定：太近算 40 px、太遠算 320 px；1.6 秒一下；自己站在裡面不受傷', () => {
    setup(); hold(room, A, 'worldtail');
    A.in.aim = 0; A.in.d = 5; tap(room, A, IN.FIRE); near(room.tails[0].x - A.x, 40, 0.5, '最近'); const hp = A.hp; run(room, sec(LAND) + 2); assert(A.hp === hp, '自己沒事');
    setup(); hold(room, A, 'worldtail'); place(room, A, 60, map.PH / 2); hold(room, A, 'worldtail'); A.in.aim = 0; A.in.d = 900; tap(room, A, IN.FIRE); near(room.tails[0].x - A.x, 320, 0.5, '最遠');
    A.in.d = 200; clearAll(room); A.in.bits = IN.FIRE; const at = []; run(room, 200, (i) => { if (ev(A, 'wt', (e) => e[2] === 1).length > at.length) at.push(i); }); A.in.bits = 0;
    near((at[at.length - 1] - at[0]) / (at.length - 1) / TICK, 1.6, 0.02, '間隔'); run(room, sec(LAND) + 2);
  });
  await test('無視牆：隔著牆照樣砸得到；揮尾時本人照走、動作代號是抬手；換武器或死掉，出現的尾巴照樣砸下來', () => {
    setup(); const wy = wall.y + wall.h / 2;
    place(room, B, wall.x + wall.w + 12, wy); if (map.circleBlocked(B.x, B.y, 5)) { const f = room.freeSpot(B.x, B.y); place(room, B, f.x, f.y); }
    place(room, A, wall.x - 60, wy); hold(room, A, 'worldtail'); B.hp = 900;
    assert(!map.lineOfSight(A.x, A.y, B.x, B.y), '中間要有牆');
    slam(B.x, B.y); assert(900 - B.hp === 200, '傷害 ' + (900 - B.hp));
    setup(140, 260); hold(room, A, 'worldtail'); B.hp = 900; point(A, B.x, B.y); const y0 = A.y; A.in.bits = IN.FIRE | IN.DOWN; run(room, 10);
    assert(A.y - y0 > 20, '邊走邊揮 ' + (A.y - y0)); assert(C.snap.p.find((r) => r[0] === A.id)[7] === ACT.POINT, '抬手');
    A.in.bits = 0; hold(room, A, 'stomp'); run(room, 2); room.damage(A, null, 9999, { kind: 'skill', w: 0, dir: 0, pure: true, x: A.x, y: A.y });
    assert(!A.alive, '死了'); run(room, sec(LAND)); assert(900 - B.hp === 200, '照樣砸下 ' + (900 - B.hp));
  });
  await test('打不到的人：隊友、飛在空中的人、無敵的人；Boss 和站穩的溫迪戈不會被擊飛或暈眩', () => {
    const z = mkRoom({ map: 'base', mode: 'zombie', legacy: false }), a = join(z, 'a', { loadout: Loadout.normalize({ c: 'serpent' }, { testChars: true }) }), b = join(z, 'b');
    run(z, 2); z.debug(a, { cmd: 'tp', x: OX + 40, y: OY }); z.debug(b, { cmd: 'tp', x: OX + 120, y: OY }); b.invulnUntil = 0; const hp = b.hp;
    z.debug(a, { cmd: 'tail', x: b.x, y: b.y, in: 0.1 }); run(z, 8); assert(b.hp === hp, '隊友');
    setup(140, 215); B.invulnUntil = room.time + 99; B.hp = 900; room.debug(A, { cmd: 'tail', x: B.x, y: B.y, in: 0.1 }); run(room, 8); assert(B.hp === 900, '無敵');
    setup(140, 215); B.hp = 900; B.air = { ghost: true }; B.fs = null; room.debug(A, { cmd: 'tail', x: B.x, y: B.y, in: 0 }); room.updateTails(room.time); assert(B.hp === 900, '空中'); B.air = null;
    room.debug(C, { cmd: 'char', id: 'wendigo' }); setup(140, 215); room.debug(C, { cmd: 'hunger', n: 5 }); C.hp = C.maxHp; const h1 = C.hp + C.armor; clearAll(room);
    room.debug(A, { cmd: 'tail', x: B.x, y: B.y, in: 0.1 }); run(room, 5); assert(h1 - C.hp - C.armor === 100 && !ev(C, 'la').length && C.kvx === 0 && C.stunUntil <= room.time, '溫迪戈'); room.debug(C, { cmd: 'char', id: 't_tank19' }); room.debug(C, { cmd: 'kit', w: ['dagger'] });
  });

  group('巨獸鱗片');
  await test('沒穿背心 90、輕背心 90、重背心 180；吸收一半；撿護甲片 +90，最多撿到 180', () => {
    const cap = () => A.snap.me.arm.join();
    setup(); assert(A.armor === 90 && cap() === '90,180', '沒穿：' + A.armor + '／' + cap());
    as(room, A, 'serpent', { h: null, b: 'light_vest', x: null }); setup(); assert(A.armor === 90, '輕 ' + A.armor);
    as(room, A, 'serpent', { h: null, b: 'heavy_vest', x: null }); setup(); assert(A.armor === 180 && cap() === '180,180', '重 ' + A.armor);
    as(room, A, 'serpent'); setup(); const h = A.hp; room.damage(A, B, 60, { kind: 'skill', w: 0, dir: 0, x: A.x, y: A.y, nocrit: true }); assert(h - A.hp === 30 && A.armor === 60, '吸收 ' + [h - A.hp, A.armor]);
    const it = () => { const i = { id: 9999, kind: 3, sub: 0, x: A.x, y: A.y }; return i; };
    const kind = require('../server/room.js').KIND.armor; const give = () => { const i = it(); i.kind = kind; room.items.set(i.id, i); return room.takeItem(A, i); };
    assert(give() && A.armor === 150, '撿一片 ' + A.armor); assert(give() && A.armor === 180, '到上限 ' + A.armor); assert(!give(), '滿了不撿'); room.items.delete(9999);
  });
  await test('5 秒沒受傷才開始長，每秒 15，長到自己的上限；受傷就重新計時；別的角色不會長', () => {
    setup(); room.damage(A, B, 100, { kind: 'skill', w: 0, dir: 0, x: A.x, y: A.y, nocrit: true }); assert(A.armor === 40, '剩 ' + A.armor);
    run(room, sec(4.9)); assert(A.armor === 40, '還沒 ' + A.armor); run(room, sec(2.1)); near(A.armor, 70, 2, '兩秒');
    room.damage(A, B, 10, { kind: 'skill', w: 0, dir: 0, x: A.x, y: A.y, nocrit: true }); const a1 = A.armor; run(room, sec(4.8)); assert(A.armor === a1, '重新計時');
    run(room, sec(4)); assert(A.armor === 90, '長滿 ' + A.armor); assert(B.snap.me.arm === undefined, '別的角色沒有');
  });

  group('電腦對手（使用者：「電腦對手目前不需要會用」）');
  await test('開了測試開關，電腦也選不到她（一般的和 Boss 模式的清單都一樣）', () => {
    const was = CH.testEnabled; CH.enableTest(true);
    try {
      assert(!Bots.ARCHETYPES.some((a) => a.c === 'serpent'), '配置清單裡有她');
      for (const mode of [undefined, 'boss']) { for (let i = 0; i < 64; i++) assert(Bots.pickLoadout(Math.random, i, mode).c !== 'serpent', '照順序選到'); for (let i = 0; i < 500; i++) assert(Bots.pickLoadout(Math.random, undefined, mode).c !== 'serpent', '隨機選到'); }
    } finally { CH.enableTest(was); }
  });
  await test('電腦操作的對手照樣會被打中：巨尾中心暈眩、外圈擊飛，踹會被踢飛', () => {
    const r = mkRoom({ map: 'base' }), a = join(r, 'a'), mk = (n) => { const q = r.addPlayer({ id: 's-' + n, emit() {} }, n, { loadout: Bots.ARCHETYPES[0] }); r.debug(q, { cmd: 'char', id: 't_tank19' }); r.debug(q, { cmd: 'kit', w: ['dagger'] }); return q; };
    r.debug(a, { cmd: 'char', id: 'serpent' }); r.debug(a, { cmd: 'kit', w: null });
    const q1 = mk('中心'), q2 = mk('外圈'), brains = [q1, q2].map((q) => new Bots.Bot(r, q, 'normal', () => 0.4));
    r.debug(a, { cmd: 'tp', x: OX, y: OY }); r.debug(q1, { cmd: 'tp', x: OX + 150, y: OY }); r.debug(q2, { cmd: 'tp', x: OX + 225, y: OY }); run(r, 1); q1.hp = q2.hp = 900; q1.invulnUntil = q2.invulnUntil = 0; a.invulnUntil = 1e9;
    r.debug(a, { cmd: 'tail', x: OX + 150, y: OY, in: 0.1 }); a.evs.length = 0; const h1 = q1.hp + q1.armor, h2 = q2.hp + q2.armor;
    run(r, 6, () => brains.forEach((b) => b.tick()));
    assert(h1 - q1.hp - q1.armor === 200 && h2 - q2.hp - q2.armor === 100, '傷害 ' + [h1 - q1.hp - q1.armor, h2 - q2.hp - q2.armor]);
    assert(q1.stunUntil - r.time > 0.8 && a.evs.some((e) => e[0] === 'la' && e[1] === q2.id), '暈眩 ' + (q1.stunUntil - r.time));
    run(r, sec(1.5)); r.debug(a, { cmd: 'tp', x: OX, y: OY, aim: 0 }); r.debug(q1, { cmd: 'tp', x: OX + 24, y: OY }); r.debug(q2, { cmd: 'tp', x: OX, y: OY + 160 }); q1.hp = 900; q1.armor = 0; q1.invulnUntil = 0; a.in.aim = 0;
    a.in.bits = IN.FIRE; run(r, 8, () => brains.forEach((b) => b.tick())); a.in.bits = 0; const far = q1.x - OX;
    assert(900 - q1.hp === 40 && far > 50, '踹 ' + (900 - q1.hp) + '、' + far);
  });

  group('角色圖與巨尾的影格（直接載入前端的檔）');
  const same = (a, b) => a.length === b.length && Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
  await test('48×48、從正上方看：8 個方向每一格都有東西、不碰到格子的邊、都不一樣；朝右和朝下是同一個人轉 90 度', () => {
    const SA = require('../public/js/serpent.js'), T = SA.build(SP.look), n = T.cell, seen = {}; let dup = 0;
    assert(n === 48 && T.ax === 24 && T.ay === 24 && T.w === n * SA.POSES && T.h === n * 8, '大小');
    const cell = (d, p) => { const o = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o.push(T.solid[(d * n + y) * T.w + p * n + x] ? 1 : 0); return o; };
    for (let d = 0; d < 8; d++) for (let p = 0; p < SA.POSES; p++) {
      const c = cell(d, p), area = c.reduce((a, b) => a + b, 0); assert(area > 250 && area < 1500, d + '/' + p + ' 面積 ' + area);
      for (let i = 0; i < n; i++) assert(!c[i] && !c[(n - 1) * n + i] && !c[i * n] && !c[i * n + n - 1], d + '/' + p + ' 碰到邊');
      let h = ''; for (let y = 0; y < n; y++) h += Buffer.from(T.data.buffer, T.data.byteOffset + ((d * n + y) * T.w + p * n) * 4, n * 4).toString('latin1'); if (seen[h]) dup++; seen[h] = 1;
    }
    const a = cell(0, 0), b = cell(2, 0); let diff = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (a[y * n + x] !== b[x * n + (n - 1 - y)]) diff++;
    assert(dup === 0 && diff < 120, '重複 ' + dup + '、轉 90 度差 ' + diff); return SA.POSES + ' 個姿勢 × 8 個方向';
  });
  await test('站立圖（試做）：256×256、8 個方向 × 36 個姿勢都有東西、不碰到格子的邊、同一面每一格都不一樣；正面兩隻豎瞳、側面一隻、背面看不到臉；腳踩在地上；和俯視圖共用同一套姿勢編號', () => {
    const TA = require('../public/js/serpent.js'), SA = require('../public/js/serpentstand.js'), n = SA.CELL, cv = (d) => Buffer.from(d.buffer, d.byteOffset, d.length).toString('latin1');
    for (const k in TA.POSE) assert(SA.POSE[k] === TA.POSE[k], '姿勢編號 ' + k); assert(n === 256 && SA.SCALE === 4 && SA.POSES === 36 && SA.DIRS === 8, '大小');
    const front = [];
    for (let r = 0; r < 8; r++) { const seen = {};
      for (let p = 0; p < SA.POSES; p++) {
        const T0 = SA.frame(SP.look, r, p), T = { data: new Uint8Array(n * n * 4), solid: new Uint8Array(n * n), info: T0.info };      // 圖是裁過的：放回 256×256 再檢查
        for (let y = 0; y < T0.h; y++) for (let x = 0; x < T0.w; x++) { const o = ((y + T0.y) * n + x + T0.x), i = (y * T0.w + x) * 4; for (let c = 0; c < 4; c++) T.data[o * 4 + c] = T0.data[i + c]; T.solid[o] = T0.data[i + 3] ? 1 : 0; }
        let area = 0; for (let i = 0; i < n * n; i++) area += T.solid[i] ? 1 : 0; assert(T.data.length === n * n * 4 && area > 4500 && area < 26000, r + '/' + p + ' 面積 ' + area);
        for (let i = 0; i < n; i++) assert(!T.solid[i] && !T.solid[(n - 1) * n + i] && !T.solid[i * n] && !T.solid[i * n + n - 1], r + '/' + p + ' 碰到邊');
        const h = cv(T.data); assert(seen[h] === undefined, r + '/' + p + ' 和 ' + seen[h] + ' 一樣'); seen[h] = p; if (r === 2) front[p] = h; if (r === 6 && !(p > SA.POSE.FALL + 1 && p < SA.POSE.HURT)) assert(h !== front[p], '背面和正面一樣 ' + p);
        if (p >= SA.POSE.FALL || p >= SA.POSE.POINT && p < SA.POSE.POINT + 2 || p === 5) continue;      // 倒下、受傷、眨眼是閉著眼的；抬手的那兩格手在臉前面
        const E = T.info.eyes; assert(E.length === (r === 6 ? 0 : r === 2 ? 2 : 1), r + '/' + p + ' 眼睛 ' + E.length);
        for (const e of E) { let glow = 0, slit = 0;
          for (let y = e[1] - 9; y <= e[1] + 9; y++) for (let x = e[0] - 9; x <= e[0] + 9; x++) { const o = (y * n + x) * 4, a = T.data[o], b = T.data[o + 1], c = T.data[o + 2]; if (a > 110 && b > a + 12 && b > c + 40) glow++; if (a < 24 && b < 34 && c < 44) slit++; }
          assert(glow >= 24 && slit >= 14, r + '/' + p + ' 看不到豎瞳：' + glow + '、' + slit); if (SA.SIDE[r]) assert((e[0] - T.info.head[0]) * SA.SIDE[r] > 0, r + '/' + p + ' 臉朝錯邊'); }
        let foot = 0; for (let y = SA.AY + SA.FOOT * 4 - 8; y <= SA.AY + SA.FOOT * 4 + 6; y++) for (let x = 0; x < n; x++) foot += T.solid[y * n + x] ? 1 : 0; assert(foot >= 40, r + '/' + p + ' 腳沒踩在地上 ' + foot);
      } }
    const q = Math.PI / 4; let d; for (let i = -8; i < 16; i++) assert(SA.turn(i * q) === ((i % 8) + 8) % 8, '方向 ' + i);
    d = SA.turn(0.55 * q, 0); assert(d === 0 && SA.turn(0.7 * q, 0) === 1 && SA.turn(0.45 * q, 1) === 1 && SA.turn(-0.55 * q, 0) === 0 && SA.turn(-0.7 * q, 0) === 7, '在交界附近不會一直換面');
    assert(SA.pick({ t: 0, moving: true, phase: 3 }) === SA.POSE.WALK + 3 && SA.pick({ t: 0, moving: true, phase: 3, back: true }) === SA.POSE.WALK + 5, '倒退走要倒著播');
    assert(SA.pick({ t: 0, hurt: 0.05 }) === SA.POSE.HURT && SA.pick({ t: 0, hurt: 0.05, kick: { left: false, k: 0.5 } }) === SA.POSE.KICKR + 2 && SA.pick({ t: 0, hurt: 0.05, fall: 1 }) === SA.POSE.FALL + 5, '優先順序');
    return SA.POSES + ' 個姿勢 × 8 個方向';
  });
  await test('受擊形狀和站立圖對得上：站著的臉和鞋子都在形狀裡，寬度不超過披風；躺著也包得住頭和腿', () => {
    const SA = require('../public/js/serpentstand.js'), k = SP.stats.body, W4 = (v, a) => v / 4 - a / 4;
    for (let r = 0; r < 8; r++) for (const p of [0, SA.POSE.WALK, SA.POSE.WALK + 4]) {
      const T = SA.frame(SP.look, r, p), hx = W4(T.info.head[0], SA.AX), hy = W4(T.info.head[1], SA.AY), top = W4(T.y, SA.AY), bot = W4(T.y + T.h, SA.AY);
      assert(Math.abs(hx) <= k.r && hy < -k.from && hy > -k.to - k.r, r + '/' + p + ' 頭在形狀外面 ' + [hx, hy]);
      assert(Math.abs(top - (-k.to - k.r)) < 5 && Math.abs(bot - (k.r - k.from)) < 3, r + '/' + p + ' 上下對不上 ' + [top, bot]); assert(T.w / 4 >= k.r * 2, r + '/' + p + ' 形狀比人還寬');
    }
    const T = SA.frame(SP.look, 0, SA.POSE.FALL + 5), top = W4(T.y, SA.AY), bot = W4(T.y + T.h, SA.AY); assert(T.w / 4 >= (k.half + k.flatR) * 2 - 2 && top > -2 - k.flatR - 3 && bot < -2 + k.flatR + 3, '躺著 ' + [T.w / 4, top, bot]);
  });
  await test('腳下的影子是一條盤起來的蛇：12 格都不一樣、有兩隻眼睛、圈與圈之間有空隙', () => {
    const SA = require('../public/js/serpent.js');
    for (let d = 0; d < 8; d++) for (let f = 0; f < 12; f++) {
      const k = SA.coil(d, f), g = SA.coil(d, (f + 1) % 12); assert(!same(k.a, g.a), d + '/' + f + ' 跟下一格一樣');
      const eyes = k.a.filter((v) => v === 3).length; assert(eyes >= 2, '眼睛 ' + eyes);
      let turns = 0; for (let x = 1; x < k.n; x++) if (k.a[(k.n >> 1) * k.n + x] && !k.a[(k.n >> 1) * k.n + x - 1]) turns++; assert(turns >= 3, d + '/' + f + ' 只看到 ' + turns + ' 段');
    }
  });
  await test('巨尾：破土、舉到落點上方、從上面砸在自己的影子上、沉回去，每一格都是重畫的；粗度約是落點範圍的一半；影格不會被畫布切掉', () => {
    const TA = require('../public/js/tailart.js'); let widest = 0;
    assert(TA.R === K.radius && TA.FAT * 2 >= K.radius * 0.85 && TA.FAT * 2 <= K.radius * 1.15, '直徑 ' + TA.FAT * 2);
    for (const d of [0, 3, 4, 7, 8, 12, 13]) {
      let prev = null;
      for (let f = 0; f < TA.F.N; f++) {
        const t = TA.tail(d, f); assert(t.data.length === t.w * t.h * 4 && t.ground.length === t.gw * t.gh * 4, '格式');
        assert(t.x > TA.BOX[0] + 1 && t.y > TA.BOX[1] + 1 && t.x + t.w < TA.BOX[2] - 1 && t.y + t.h < TA.BOX[3] - 1, d + '/' + f + ' 碰到畫布的邊：' + [t.x, t.y, t.x + t.w, t.y + t.h]);
        if (prev) assert(prev.w !== t.w || prev.h !== t.h || !same(prev.data, t.data), d + '/' + f + ' 跟上一格一樣'); prev = t;
      }
    }
    const flat = TA.tail(0, TA.F.HOLD - 1), c0 = -flat.x; let top = 1e9, bot = -1e9;      // 躺平時在落點靠洞口那一邊量寬度
    for (let y = 0; y < flat.h; y++) if (flat.data[(y * flat.w + c0 + 40) * 4 + 3]) { top = Math.min(top, y); bot = Math.max(bot, y); } widest = bot - top;
    assert(widest > K.radius * 0.7 && widest < K.radius * 1.35, '寬 ' + widest); assert(flat.x < -80 && flat.x + flat.w > 240, '尾巴要蓋過整個落點、一直到洞口：' + flat.x);
    // 從上面落下：舉到最高時整條懸在落點上方（畫面上比躺平時高很多），接著一格比一格低
    const topAt = (f) => { const t = TA.tail(0, f), cx = Math.round(-t.x + 60); for (let y = 0; y < t.h; y++) if (t.data[(y * t.w + cx) * 4 + 3]) return t.y + y; return 999; }; let lastTop = -1e9;
    assert(topAt(TA.F.FALL - 1) < topAt(TA.F.HOLD - 1) - 50, '舉起來不夠高：' + [topAt(TA.F.FALL - 1), topAt(TA.F.HOLD - 1)]);
    for (let f = TA.F.FALL + 1; f < TA.F.HOLD; f++) { const y = topAt(f); assert(y >= lastTop, '第 ' + f + ' 格沒有往下'); lastTop = y; }
    // 落點的影子：尾巴的形狀，越來越大越來越黑；砸下的那一格尾巴正好壓在影子上
    const shade = (d, f) => { const o = TA.omen(d, f), a = []; for (let p = 0; p < o.w * o.h; p++) a.push(o.data[p * 4 + 3] > 115 && Math.hypot(p % o.w + o.x, Math.floor(p / o.w) + o.y) < 95 ? o.data[p * 4 + 3] : 0); return { o, n: a.filter(Boolean).length, max: a.reduce((m, v) => Math.max(m, v), 0), a }; };
    for (const d of [0, 3, 8]) { let pv = null; for (let f = 0; f < TA.OMEN; f++) { const q = shade(d, f); if (pv) assert(q.n > pv.n && q.max > pv.max, '影子第 ' + f + ' 格'); pv = q; }
      const t = TA.tail(d, TA.F.HOLD - 1); let on = 0; for (let p = 0; p < pv.a.length; p++) if (pv.a[p]) { const x = p % pv.o.w + pv.o.x - t.x, y = Math.floor(p / pv.o.w) + pv.o.y - t.y - 8; if (x >= 0 && y >= 0 && x < t.w && y < t.h && t.data[(y * t.w + x) * 4 + 3]) on++; } assert(on / pv.n > 0.85, '壓在影子上 ' + (on / pv.n).toFixed(2)); }
    let i, last = null; for (i = 0; i < 10; i++) { const c = TA.cracks(0, 0, i); if (last) assert(!same(last, c.data), '地裂 ' + i); last = c.data; }
    for (const [fn, n] of [['erupt', TA.ERUPT]]) for (i = 1; i < n; i++) assert(!same(TA[fn](i).data, TA[fn](i - 1).data), fn + ' ' + i);
    for (i = 1; i < TA.SPLASH; i++) assert(!same(TA.splash(0, i).data, TA.splash(0, i - 1).data), 'splash ' + i);
    return '直徑 ' + TA.FAT * 2 + ' px、躺平時寬 ' + widest;
  });

  finish();
})();
