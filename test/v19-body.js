'use strict';
/*
 * 環繞世界之蛇的受擊形狀與走路半徑（站立圖試做；server/body.js）：
 *   頭、身體、腳都打得到，旁邊打不到；子彈、近戰、範圍、直線、瞄準、巨尾、抓取都照同一個形狀；
 *   其他角色的判定一點都沒變；走路半徑伺服器和瀏覽器一致；五張對戰地圖都走得過去；皮行者穿上她的皮跟著變。
 */
const H = require('./harness.js');
const CFG = require('../shared/config.js'), CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), MAPS = require('../shared/maps.js');
const { Room } = require('../server/room.js');
const { test, group, assert } = H, TICK = CFG.TICK, WI = W.weaponConfig.index, IN = CFG.IN, SP = CH.get('serpent'), K = SP.stats.body;
CH.define({ id: 't_body', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name) {
  const p = room.addPlayer({ id: 's-' + name + Math.random(), emit(n, m) { if (n === 's') { m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } } }, name);
  p.evs = []; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; return p;
}
function run(room, n) { for (let i = 0; i < n; i++) { for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]); room.step(); room.broadcast(); } }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  for (const c of [{ cmd: 'reset' }, { cmd: 'cd0' }, { cmd: 'tp', x, y, aim: aim || 0 }, { cmd: 'noinvuln' }]) room.debug(p, c);
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0;
}

(async () => {
  console.log('PIXEL ARENA 環繞世界之蛇的受擊形狀與走路半徑測試');
  const room = mkRoom({ map: 'base' }), S = join(room, '少女'), O = join(room, '一般人'), A = join(room, '出手的人'), F = H.finder(room.map), open = F.area(320, 100);
  assert(open, '找不到空地'); const X = open.x + 160, Y = open.y + 82;
  room.debug(S, { cmd: 'char', id: 'serpent' }); room.debug(O, { cmd: 'char', id: 't_body' }); room.debug(A, { cmd: 'char', id: 't_body' });
  const kit = (w) => { room.debug(A, { cmd: 'char', id: 't_body' }); room.debug(A, { cmd: 'kit', w: [w] }); };
  // q 站在 (X, Y)，A 在旁邊 (dx, dy) 朝 aim 出手：有沒有扣血
  function strike(q, w, dx, dy, aim, ticks) {
    const other = q === S ? O : S; place(room, other, open.x + 4, open.y + 4); place(room, q, X, Y, 0); place(room, A, X + dx, Y + dy, aim);
    kit(w); A.swapUntil = 0; A.lockUntil = 0; run(room, 2); q.x = X; q.y = Y; A.x = X + dx; A.y = Y + dy; q.regenAt = 1e9; q.hp = q.maxHp; q.armor = 0; q.hurtT = room.time;
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, ticks || 12); return q.hp < q.maxHp || q.armor < 0;
  }

  group('打得到哪裡');
  await test('子彈：頭、胸口、腳都打得到，頭頂上方和身體旁邊打不到；一般角色照舊只有腳邊的小圓', () => {
    const got = {}, line = (q, dy) => strike(q, 'sniper', -70, dy, 0, 14);
    for (const dy of [-50, -40, -34, -20, -8, 0, 4, 14]) got[dy] = [line(S, dy), line(O, dy)].map(Number).join('');
    assert(got[-40] === '10' && got[-34] === '10' && got[-20] === '10' && got[-8] === '10' && got[0] === '11' && got[4] === '11', JSON.stringify(got));
    assert(got[-50] === '00' && got[14] === '00', '外面不該打到 ' + JSON.stringify(got));
    // 從上往下、偏左右：半徑 9（旁邊的頭髮和披風不算）
    const v = [-16, -8, 0, 8, 16].map((dx) => +strike(S, 'sniper', dx, -75, Math.PI / 2, 14)).join(''); assert(v === '01110', '左右 ' + v);
  });
  await test('近戰：站在頭旁邊揮得到頭；朝反方向揮打不到；一般角色在同一個位置打不到', () => {
    const r = W.WEAPONS[WI.dagger].range;
    assert(strike(S, 'dagger', -(r + 6), -30, 0), '頭旁邊'); assert(!strike(O, 'dagger', -(r + 6), -30, 0), '一般角色不該中');
    assert(!strike(S, 'dagger', -(r + 6), -30, Math.PI), '反方向'); assert(!strike(S, 'dagger', -(r + 14), -30, 0), '太遠'); assert(strike(S, 'dagger', -(r + 6), 0, 0) && strike(O, 'dagger', -(r + 4), 0, 0), '腳邊照舊');
  });
  await test('範圍：手榴彈、巨尾、安息之臂這一類照形狀算，形狀外一點就不算；躺著的時候改成橫的', () => {
    place(room, S, X, Y); place(room, O, X, Y); const near = (q, x, y) => room.distTo(q, X + x, Y + y) <= CFG.PLAYER_R + 1e-6;
    assert(near(S, 0, -42) && !near(S, 0, -45) && near(S, 8.5, -20) && !near(S, 10, -20) && near(S, 0, 5) && !near(S, 0, 8), '站著');
    S.topUntil = room.time + 5; assert(near(S, 20, -2) && near(S, -20, -2) && !near(S, 0, -20) && !near(S, 26, -2), '躺著'); S.topUntil = 0;
    for (const [x, y] of [[0, 0], [5, 0], [0, -5], [6, 0], [30, 9]]) assert(room.closest(O, X + x, Y + y) === O && Math.abs(room.distTo(O, X + x, Y + y) - Math.hypot(x, y)) < 1e-9, '一般角色 ' + x);
  });
  await test('巨尾：落點邊緣剛好壓到頭，也算打到', () => {
    const T = W.WEAPONS[WI.worldtail].tail, a = join(room, '另一條蛇'); room.debug(a, { cmd: 'char', id: 'serpent' });
    const hit = (dy) => { place(room, S, X, Y); place(room, O, open.x, open.y); place(room, A, open.x + 4, open.y); place(room, a, X + 60, Y); S.hurtT = room.time; room.tailLand({ x: X, y: Y + dy, o: a.id, osid: a.sid, k: T, w: WI.worldtail, ang: 0, id: 1 }, room.time); return S.hp < S.maxHp; };
    assert(hit(-34 - T.radius - 2), '壓到頭'); assert(!hit(-34 - T.radius - 8), '沒壓到'); room.removePlayer ? room.removePlayer(a.sock ? a.sock.id : a.id) : 0; place(room, a, open.x + 8, open.y + 8);
  });
  await test('牆：頭露在矮牆上面打得到頭，整個人躲在牆後面打不到', () => {
    const r = room.map.rects.find((q) => q.h >= 14 && q.h <= 20 && q.w >= 30 && F.boxFree(q.x + 4, q.y - 80, q.x + q.w - 4, q.y - 1) && F.boxFree(q.x + 4, q.y + q.h + 1, q.x + q.w - 4, q.y + q.h + 20));
    const big = room.map.rects.find((q) => q.h >= 60 && q.w >= 30 && q.y > 60 && q.y + q.h < room.map.PH - 40);
    const see = (q) => { S.x = q.x + q.w / 2; S.y = q.y + q.h + 8; return room.losTo(S.x, q.y - 30, S); };
    if (r) { assert(see(r), '矮牆'); O.x = S.x; O.y = S.y; assert(!room.losTo(S.x, r.y - 30, O), '一般角色照舊被擋住'); }
    assert(big && !see(big), '高牆'); return r ? '' : '這張地圖沒有單格的矮牆，只驗高牆';
  });

  group('走路');
  await test('半徑：她 7、其他人 5；伺服器和瀏覽器算出來一樣；躲不進牆裡、出生點都站得下', () => {
    place(room, S, X, Y); place(room, O, X, Y); assert(room.walkR(S) === 7 && room.walkR(O) === 5 && W.Loadout.equipMods({ c: 'serpent' }).r === 7 && !W.Loadout.equipMods({ c: 'vampire' }).r, '半徑');
    const wall = room.map.rects.find((q) => q.h >= 30 && F.boxFree(q.x - 60, q.y + 4, q.x - 1, q.y + q.h - 4)); assert(wall, '找不到牆');
    const p = { x: wall.x - 40, y: wall.y + wall.h / 2, st: 100 }, y = p.y; place(room, S, p.x, y); S.in.bits = IN.RIGHT; run(room, 60); S.in.bits = 0;
    for (let i = 0; i < 60; i++) room.map.stepPlayer(p, IN.RIGHT, 1, false, W.Loadout.equipMods({ c: 'serpent' })); assert(Math.abs(wall.x - S.x - 7) < 0.1 && Math.abs(p.x - S.x) < 0.01, '貼牆 ' + [wall.x - S.x, wall.x - p.x]);
    for (const id of MAPS.order) for (const s of MAPS.byId[id].spawns) assert(!MAPS.byId[id].circleBlocked(s.x, s.y, 7), id + ' 出生點');
  });
  await test('五張對戰地圖：半徑 5 走得到的房間，半徑 7 都走得到', () => {
    const G = 2, out = [];
    for (const id of MAPS.order) { const m = MAPS.byId[id], w = Math.floor(m.PW / G), h = Math.floor(m.PH / G);
      const reach = (r) => { const seen = new Uint8Array(w * h), ok = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) ok[i] = m.circleBlocked(i % w * G, Math.floor(i / w) * G, r) ? 0 : 1;
        let best = null; for (let i = 0; i < w * h; i++) { if (!ok[i] || seen[i]) continue; const q = [i]; seen[i] = 1; for (let k = 0; k < q.length; k++) for (const d of [1, -1, w, -w]) if (ok[q[k] + d] && !seen[q[k] + d]) { seen[q[k] + d] = 1; q.push(q[k] + d); } if (!best || q.length > best.length) best = q; }
        const t = new Set(); for (const c of best) t.add(Math.floor(c % w / 16) + ',' + Math.floor(Math.floor(c / w) / 16)); return t; };      // 32 px 一塊
      const a = reach(5), b = reach(7), lost = [...a].filter((c) => !b.has(c)); assert(lost.length <= a.size * 0.01, id + ' 走不到 ' + lost.slice(0, 5).join(' ')); out.push(id + ' ' + lost.length + '/' + a.size); }
    return out.join('、');
  });

  group('皮行者');
  await test('穿上她的皮：形狀和走路半徑都照她，貼著牆穿上會被推出來一點；脫下就變回來', () => {
    room.debug(A, { cmd: 'char', id: 'skinwalker' }); const wall = room.map.rects.find((q) => q.h >= 30 && F.boxFree(q.x - 60, q.y + 4, q.x - 1, q.y + q.h - 4));
    place(room, S, X, Y); place(room, A, wall.x - 5.2, wall.y + wall.h / 2); const x0 = A.x; assert(!room.bodyOf(A) && room.walkR(A) === 5, '穿之前');
    room.debug(A, { cmd: 'skin', of: S.id, wear: 1 }); run(room, 2);
    assert(A.wr && room.bodyOf(A) === K && room.walkR(A) === 7 && room.stepEq(A).r === 7, '穿著'); assert(!room.map.circleBlocked(A.x, A.y, 6.9) && A.x < x0, '卡在牆裡 ' + [x0, A.x]);
    room.skinOff(A, -1); assert(!room.bodyOf(A) && room.walkR(A) === 5 && room.stepEq(A) === A.eq, '脫下');
  });
  H.finish();
})().catch((e) => { console.error(e); process.exit(1); });
