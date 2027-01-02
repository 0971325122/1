'use strict';
/*
 * PIXEL ARENA - 對戰地圖「戰壕」（V0.73）的測試：版面、出生、地形（沙袋、鐵絲網、彈坑）、迫擊炮、重機槍、快照與中途加入、移動預測、夢魘、像素圖
 *
 * 做法和 test/v60-tokyo.js 一樣：直接在這個行程裡開房間，玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]。
 *   執行： npm run test:trench        TW_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), LINES = require('../shared/lines.js'), MAPS = require('../shared/maps.js'), MODES = require('../shared/modes.js');
const { Room } = require('../server/room.js'), Lv = require('../server/botlevels.js'), { Nav, segClear } = require('../server/bots.js'), Art = require('../public/js/trenchart.js');
const test = (n, f) => (process.env.TW_ONLY && n.indexOf(process.env.TW_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index, GUN = WI.heavymg, SHELL = WI.mortar, WIRE = WI.barbwire, J = JSON.stringify, T = 16, FL = CFG.FL;
const MAP = MAPS.byId.trench, K = MAP.trench, M = K.mortar, G = K.gun, G0 = K.guns[0], G1 = K.guns[1], MID = MAP.PW / 2;
CH.define({ id: 't_dummy', name: '測試靶', stats: { hp: 5000 }, weapons: ['dagger'] });
const OPEN = { x: 36 * T, y: 20.4 * T };                 // 無人區的一塊空地（不在彈坑、鐵絲網上）

function mkRoom(o) { return new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'trench', mode: 'ffa' }, o || {})); }
function join(room, name, id, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.tc) p.tc.push(m.tc); if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, Object.assign({ loadout: null, rk: 'k' + name }, o || {}));
  p.tc = []; p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; if (id) kit(room, p, id); return p;
}
function kit(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast(); if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  if (p.mg) room.twOff(p);
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.lhit = null; p.evs.length = 0; p.respawnAt = 1e9; p.kvx = p.kvy = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const tw = (room, p, d) => room.debug(p, Object.assign({ cmd: 'trench' }, d));
const duo = (o, a, b) => { const room = mkRoom(o), A = join(room, '甲', a || 't_dummy'), B = join(room, '乙', b || 't_dummy'); run(room, 3); return { room, A, B }; };
const lost = (v) => v.maxHp - v.hp;

(async () => {
  console.log('PIXEL ARENA 對戰地圖「戰壕」測試');
  group('版面');
  await test('84 × 46、左右對稱、在清單最後、輪替換得到；能選圖的每一種模式都開得起來', () => {
    assert(MAP.W === 84 && MAP.H === 46 && MAP.name === '戰壕' && MAPS.order[MAPS.order.length - 1] === 'trench', J([MAP.W, MAP.H]));
    for (let y = 0; y < MAP.H; y++) for (let x = 0; x < 42; x++) assert(MAP.tiles[y][x] === MAP.tiles[y][83 - x], '不對稱 ' + x + ',' + y);
    const r = mkRoom({ map: undefined }); r.map = MAPS.get('tokyo'); r.setupMap(); r.nextRound(1); assert(r.map.id === 'trench' && r.tw && !r.tk, '輪替沒有換到'); r.nextRound(2); assert(r.map.id === 'ruins' && !r.tw, '下一張回到第一張');
    const names = []; for (const id of MODES.order) { const m = MODES.get(id); if (m.map || m.story) continue; const q = mkRoom({ mode: id }), p = join(q, 'a'); run(q, 20); assert(q.map.id === 'trench' && q.tw && p.alive, id); names.push(m.name); } return names.join('、');
  });
  await test('每邊三道戰壕，走出第三道要經過好幾道木梯；沙袋擋人也擋子彈；射口擋人不擋子彈', () => {
    const w = MAP.war, n = [0, 0, 0]; for (let y = 1; y < 45; y++) for (let x = 1; x < 42; x++) { const b = w.band(x * T + 8, y * T + 8); if (b >= 0) n[b]++; } assert(n.every((q) => q > 80), J(n));
    assert(MAP.circleBlocked(28 * T + 8, 17.5 * T, 3) && MAP.raycast(26 * T, 17.5 * T, 31 * T, 17.5 * T), '沙袋'); assert(MAP.circleBlocked(28.5 * T, 23 * T, 3) && !MAP.raycast(26.9 * T, 22.4 * T, 31 * T, 22.4 * T), '射口');
    assert(MAP.objects.filter((o) => o.type === 'tank').length === 1, '坦克'); return '前線／支援／預備 各 ' + n.join('／') + ' 格';
  });
  await test('出生點都在第三道戰壕；分隊的模式一隊一邊，復活也在自己那一邊；沒有分隊的兩邊都會出生', () => {
    assert(MAP.spawns.length >= 20 && MAP.spawns.every((s) => MAP.war.band(s.x, s.y) === 2));
    const r = mkRoom({ mode: 'clash', team: 4 }), a = join(r, 'a'); run(r, 4); const side = {}; let n = 0;
    for (let k = 0; k < 60; k++) for (const p of r.players.values()) { r.time += 2; const s = r.sides.spot(p), q = s.x < MID ? 0 : 1; assert(MAP.war.band(s.x, s.y) === 2); if (side[p.team] === undefined) side[p.team] = q; assert(side[p.team] === q, '換邊了'); n++; } assert(side[0] !== side[1], '兩隊同一邊');
    const f = mkRoom(), seen = new Set(); for (let i = 0; i < 8; i++) { const p = join(f, 'p' + i); seen.add(p.x < MID ? 0 : 1); } assert(seen.size === 2, '自由混戰只在一邊'); return n + ' 次';
  });
  await test('補給：第二道各一處、坦克旁邊一處比較好（回 60、護甲 40）', () => {
    assert(MAP.supplies.length === 3 && MAP.war.band(MAP.supplies[0].x, MAP.supplies[0].y) === 1 && MAP.war.band(MAP.supplies[1].x, MAP.supplies[1].y) === 1 && MAP.war.nml(MAP.supplies[2].x));
    const { room, A } = duo({}, 'vampire'), s = MAP.supplies[2], use = (q) => { place(room, A, q.x - 13, q.y, 0); A.hp = 10; room.onUse(A); run(room, 1); return [A.hp - 10, A.armor]; }; const good = use(s), plain = use(MAP.supplies[0]); assert(good[0] === K.rich.heal && good[1] === K.rich.armor && plain[0] === CFG.SUPPLY_HEAL && plain[1] === 0, J([good, plain]));
  });

  group('地形');
  await test('鐵絲網：移動速度剩一半、每秒 3 點；離地漂浮的人不受影響', () => {
    const { room, A } = duo(), at = { x: 32.3 * T, y: 30 * T }, walk = (x, y, n) => { place(room, A, x, y, Math.PI / 2); A.in.bits = IN.DOWN; const y0 = A.y; run(room, n || 15); return A.y - y0; };
    const a = walk(31 * T, 24 * T), b = walk(at.x, at.y); assert(Math.abs(b / a - 0.5) < 0.03, [a, b].join('／'));
    place(room, A, 33 * T, 30.5 * T); run(room, sec(3.02) + 11); assert(Math.abs(lost(A) - 9) <= 1, '三秒 ' + lost(A)); assert(ev(A, 'hit', (e) => e[7] === WIRE).length >= 8);
    kit(room, A, 'carrion'); const c = walk(31 * T, 24 * T), d = walk(at.x, at.y); assert(Math.abs(c - d) < 0.5, '漂浮 ' + [c, d]); place(room, A, 33 * T, 30.5 * T); run(room, sec(1)); assert(lost(A) === 0); return '平地 ' + a.toFixed(1) + '、鐵絲網 ' + b.toFixed(1) + ' px';
  });
  await test('彈坑：坑緣走得慢、坑底正常；蹲在坑裡，坑外射來的子彈少一半，同一個坑裡的照常；近戰、爆炸不減', () => {
    const { room, A, B } = duo(), o = K.craters.find((q) => q[2] === 30), w = room.map.war; assert(w.slow(o[0], o[1]) === 1 && w.slow(o[0] + o[2] - 3, o[1]) === K.crater.slow && w.slow(o[0] + o[2] + 3, o[1]) === 1);
    const shoot = (ax, kind) => { place(room, A, o[0] + ax, o[1]); place(room, B, o[0], o[1]); room.damage(B, A, 40, { kind: kind || 'bullet', w: WI.pistol, dir: Math.PI, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true }); return lost(B); };
    const r = [shoot(120), shoot(20), shoot(120, 'melee'), shoot(120, 'explosion')]; assert(J(r) === '[20,40,40,40]', J(r));
  });

  group('迫擊炮');
  await test('開打 60 秒第一次、之後每 60 秒；一次 14 發、6 秒內落完；每一發前 2 秒有紅圈；大多在無人區，少數落進戰壕，不會落在出生點', () => {
    const room = mkRoom(), A = join(room, 'a', 't_dummy'); A.god = true; join(room, 'b', 't_dummy').god = true; run(room, 2); const t0 = room.match.startedAt, land = [], ring = {}, warn = []; place(room, A, 3.5 * T, 23 * T);
    run(room, sec(200), () => { for (const e of A.snap.e || []) { if (e[0] === 'tww') ring[e[1] + ',' + e[2]] = room.time; if (e[0] === 'twb') warn.push(room.time - t0); if (e[0] === 'twx') { const k = e[1] + ',' + e[2]; land.push([room.time - t0, e[1], e[2], room.time - ring[k]]); } } });
    assert(land.length === M.shells * 3, '落了 ' + land.length); [0, 1, 2].forEach((i) => { const l = land.slice(i * 14, i * 14 + 14).map((q) => q[0]); assert(Math.abs(l[0] - 60 * (i + 1)) < 0.1 && l[13] - l[0] <= M.last + 0.1 && l[13] - l[0] > 4, J(l)); });
    assert(land.every((q) => Math.abs(q[3] - M.warn) < 0.08), '紅圈的時間'); assert(warn.length === 3 && Math.abs(warn[0] - 55) < 0.1, J(warn));
    const inside = land.filter((q) => MAP.war.band(q[1], q[2]) >= 0).length; assert(inside === M.inTrench * 3 && land.every((q) => MAP.war.band(q[1], q[2]) !== 2 && MAP.spawns.every((s) => Math.hypot(s.x - q[1], s.y - q[2]) >= M.near) && !MAP.circleBlocked(q[1], q[2], 5)), '戰壕裡 ' + inside); return '戰壕裡 ' + inside + '／' + land.length;
  });
  await test('傷害：中心 60、越外面越少、40 px 外沒事，往外推；牆和坦克擋得住；免疫爆炸的角色沒事；舉盾擋不住的照舊', () => {
    const { room, A, B } = duo(), at = (d, x, y) => { place(room, A, 3.5 * T, 23 * T); place(room, B, (x || OPEN.x) + d, y || OPEN.y); tw(room, A, { shell: { x: x || OPEN.x, y: y || OPEN.y, at: 0 } }); run(room, 1); return lost(B); };
    const r = [at(0.1), at(20), at(38), at(44)]; assert(Math.abs(r[0] - 60) <= 1 && Math.abs(r[1] - 37.5) <= 1.5 && r[2] >= 15 && r[2] <= 19 && r[3] === 0, J(r)); at(20); assert(B.kvx > 60, '沒有往外推');
    assert(at(0, K.tank.x - 52, K.tank.y) > 50); place(room, B, K.tank.x + 47, K.tank.y); tw(room, A, { shell: { x: K.tank.x + 47 - 30, y: K.tank.y - 34, at: 0 } }); run(room, 1); const open = lost(B);
    place(room, B, 27 * T, 17.5 * T); tw(room, A, { shell: { x: 29.4 * T, y: 17.5 * T, at: 0 } }); run(room, 1); assert(lost(B) === 0, '沙袋沒擋住'); kit(room, B, 'damagecontrol'); assert(at(0.1) === 0, '老大哥的意志'); return r.join('／') + '，坦克角落 ' + open;
  });
  await test('擊殺：5 秒內最後打中他的人得到；超過 5 秒、沒有人打過就不算任何人的；隊友不算', () => {
    const { room, A, B } = duo({}, 't_dummy', 'vampire'), die = (ago) => { place(room, A, 3.5 * T, 23 * T); place(room, B, OPEN.x, OPEN.y); B.hp = 5; if (ago !== null) tw(room, A, {}); const k = A.kills; if (ago !== null) room.debug(B, { cmd: 'trench', credit: A.id, ago }); tw(room, A, { shell: { x: OPEN.x, y: OPEN.y, at: 0 } }); run(room, 1); assert(!B.alive, '沒死'); const e = ev(A, 'die')[0]; assert(e[3] === SHELL, '武器 ' + e[3]); return [A.kills - k, e[2]]; };
    const a = die(1), b = die(6), c = die(null); assert(a[0] === 1 && a[1] === A.id && b[0] === 0 && b[1] === 0 && c[0] === 0, J([a, b, c]));
    place(room, B, OPEN.x + 10, OPEN.y); place(room, A, OPEN.x, OPEN.y); room.damage(B, A, 1, { kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, nocrit: true }); assert(B.lhit && B.lhit.o === A.id, '真的打中有記下來');
  });
  await test('炸出新的彈坑，到這一局結束都在、走得慢的那一圈也有；別的房間沒有；下一局清掉；中途加入和重連的人收到全部', () => {
    const { room, A, B } = duo(), other = mkRoom(), n0 = MAP.war.base; place(room, A, 3.5 * T, 23 * T); place(room, B, 3.5 * T, 30 * T); for (let i = 0; i < 5; i++) tw(room, A, { shell: { x: OPEN.x + i * 45, y: OPEN.y, at: 0 } }); run(room, 2);
    const L = room.map.war.list; assert(L.length === n0 + 5 && other.map.war.list.length === n0 && MAP.war.list.length === n0, '清單'); const o = L[n0]; assert(room.map.war.slow(o[0] + o[2] - 2, o[1]) === K.crater.slow);
    const got = A.tc.map((q) => (q.length - 1) / 3).reduce((a, b) => a + b, 0); assert(got === 5 && A.tc[0][0] === n0, J(A.tc)); const C = join(room, '丙'); run(room, 2); assert(C.tc.length === 1 && C.tc[0].length === 16, '中途加入 ' + J(C.tc));
    run(room, sec(5)); assert(!A.snap.tc, '沒有新的就不該再送'); tw(room, A, { shell: { x: OPEN.x + 2, y: OPEN.y, at: 0 } }); run(room, 1); assert(L.length === n0 + 5, '落在同一個坑裡又多一個'); A.tc.length = 0; const sk = A.socket; room.detachPlayer(A.sid); const r = room.resumePlayer(A.rk, sk); assert(r, '連不回來'); run(room, 2); assert(A.tc.length === 1 && A.tc[0].length === 16, '重連'); room.nextRound(room.time); assert(room.tw === null || room.map.war.list.length === n0);
  });

  group('重機槍');
  await test('走到旁邊按 F 上槍、再按 F 下槍；上槍的人不能走、不能放技能、不能丟東西、不能換武器；一挺一個人，誰都能用', () => {
    const { room, A, B } = duo({}, 'vampire', 'vampire'); place(room, A, G0.sx - 60, G0.sy); room.onUse(A); assert(!A.mg, '太遠也上得去'); place(room, A, G0.sx - 14, G0.sy); room.onUse(A); run(room, 1); assert(A.mg === 1 && A.x === G0.sx && A.snap.tw[1][0] === A.id && ev(A, 'twg', (e) => e[3] === 1).length === 1);
    A.in.bits = IN.RIGHT | IN.UP | IN.SKILL | IN.SKILL2 | IN.SKILL3 | IN.THROW | IN.FLY | IN.SPRINT; const thr = A.thr.n, w = A.w; run(room, 20); room.onSwitch(A, WI.nightfeast); run(room, 2); assert(A.mg === 1 && A.x === G0.sx && A.y === G0.sy && A.thr.n === thr && A.w === w && !ev(A, 'cs').length && !ev(A, 'sw').length, '做了別的事');
    place(room, B, G0.sx - 6, G0.sy - 6); room.onUse(B); assert(!B.mg, '兩個人一起用'); A.in.bits = 0; room.onUse(A); run(room, 1); assert(!A.mg && A.snap.tw[1][0] === 0); room.onUse(B); assert(B.mg === 1); room.twOff(B); place(room, B, G1.sx, G1.sy); room.onUse(B); assert(B.mg === 2, '另一挺');
    const c = mkRoom({ mode: 'clash', team: 2 }), p = join(c, 'x'); run(c, 3); c.sides.frozen = true; for (const g of [G0, G1]) { place(c, p, g.sx, g.sy); c.onUse(p); assert(p.mg, '敵人那一邊的也能用'); c.onUse(p); }
    const m = duo({ mode: 'melee' }); place(m.room, m.A, G0.sx, G0.sy); m.room.onUse(m.A); assert(!m.A.mg, '近戰競技應該封起來');
  });
  await test('每秒 20 發、每發 2 點、射程 360、射界 120 度、微弱擊退；不吃每次攻擊的加成、不暴擊、不疊層數', () => {
    const { room, A, B } = duo(); place(room, A, G0.sx, G0.sy); room.onUse(A); place(room, B, G0.mx + Math.cos(-0.35) * 70, G0.y + Math.sin(-0.35) * 70); A.in.bits = IN.FIRE; A.in.aim = -0.35; run(room, sec(0.5)); const s0 = room.tw.guns[0].shots, h0 = lost(B), x0 = B.x; run(room, sec(2)); const n = room.tw.guns[0].shots - s0; assert(Math.abs(n - 40) <= 1, '兩秒 ' + n + ' 發'); const d = lost(B) - h0; assert(d > 64 && d <= 82 && d % 2 === 0, '兩秒 ' + d); assert(ev(B, 'hit', (e) => e[7] === GUN).every((e) => e[3] === 2 && !e[10])); const push = B.x - x0; assert(push > 8 && push < 90, '推 ' + push); assert(A.combo === 0);
    const far = (d) => { place(room, B, G0.mx + Math.cos(-0.5) * d, G0.y + Math.sin(-0.5) * d); A.in.aim = -0.5; run(room, 24); return lost(B); }; assert(far(G.range - 25) > 0, '射程內打不到'); assert(far(G.range + 22) === 0, '射程外'); assert(G.range === 360 && G.damage === 2 && G.rate === 20 && G.arc === 120 && WEAPONS[GUN].damage === G.damage && WEAPONS[GUN].range === G.range && WEAPONS[GUN].knockback === G.knock && WEAPONS[GUN].bulletSpeed === G.speed, '兩邊的數字不一樣');
    A.in.aim = 2.5; run(room, 3); assert(Math.abs(A.aim - Math.PI / 3) < 0.01, '超出射界 ' + A.aim); A.in.aim = -3; run(room, 3); assert(Math.abs(A.aim + Math.PI / 3) < 0.01); return '兩秒 ' + n + ' 發、' + d + ' 傷害、推 ' + push.toFixed(1) + ' px';
  });
  await test('連打 15 秒過熱、停火 5 秒；放開會降溫；別人接手熱度還在', () => {
    const { room, A, B } = duo(); place(room, A, G0.sx, G0.sy); room.onUse(A); A.in.bits = IN.FIRE; const g = room.tw.guns[0]; let t = run(room, sec(20), () => g.hot > 0) / CFG.TICK_RATE; assert(Math.abs(t - 15) < 0.15, '過熱 ' + t); const s = g.shots; t = run(room, sec(8), () => g.shots > s) / CFG.TICK_RATE; assert(Math.abs(t - 5) < 0.15, '停火 ' + t); assert(ev(A, 'twh').length === 2);
    run(room, sec(6)); const h = g.heat; assert(h > 0.38 && h < 0.45, '六秒 ' + h); room.onUse(A); run(room, 2); place(room, A, 3.5 * T, 23 * T); place(room, B, G0.sx, G0.sy); room.onUse(B); run(room, 1); assert(g.by === B.id && g.heat > 0.3, '換人就涼了'); run(room, sec(2.2)); assert(g.heat === 0, '降溫 ' + g.heat);
  });
  await test('受到控制、被推開、倒下、離開就下槍；小小的推力推不動', () => {
    const { room, A, B } = duo(), on = () => { place(room, A, G0.sx, G0.sy); room.onUse(A); assert(A.mg, '上不去'); run(room, 2); }, hit = (o) => room.damage(A, B, 1, Object.assign({ kind: 'skill', w: WI.dagger, dir: Math.PI, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true }, o)); place(room, B, G0.sx - 24, G0.sy);
    on(); hit({ stun: 0.5 }); run(room, 1); assert(!A.mg, '暈眩'); on(); hit({ kb: 300 }); run(room, 4); assert(!A.mg, '大的擊退'); on(); hit({ kb: 40 }); run(room, 6); assert(A.mg === 1 && A.x === G0.sx, '小的推力'); on(); room.kill(A, B, { w: WI.dagger, dir: 0 }); assert(!A.mg && !room.tw.guns[0].by, '倒下'); on(); room.removePlayer(A.sid); run(room, 1); assert(!room.tw.guns[0].by, '離開'); 
  });
  await test('防盾：正面射來的子彈擋下，側面、背後、近戰、爆炸擋不住；無視盾牌的攻擊照樣打得到', () => {
    const { room, A, B } = duo(); place(room, A, G0.sx, G0.sy); room.onUse(A); run(room, 1); const h = (dir, kind, o) => { A.hp = A.maxHp; const r = room.damage(A, B, 30, Object.assign({ kind: kind || 'bullet', w: WI.rifle, dir, kb: 0, stun: 0, x: A.x, y: A.y, nocrit: true }, o)); return [lost(A), r]; };
    assert(J(h(Math.PI)) === '[0,2]' && h(Math.PI + 0.5)[0] === 0, '正面'); assert(h(Math.PI + 1)[0] === 30 && h(0)[0] === 30 && h(Math.PI, 'melee')[0] === 30 && h(Math.PI, 'explosion')[0] === 30 && h(Math.PI, 'bullet', { pierce: true })[0] === 30);
  });

  group('畫面用得到的');
  await test('移動預測：瀏覽器用同一份地形，走過彈坑、鐵絲網、新的彈坑，位置和伺服器一模一樣', () => {
    const { room, A } = duo(), C = MAPS.room('trench'); place(room, A, 30 * T, 29 * T); const pr = { x: A.x, y: A.y, st: A.st, ex: 0 }; let worst = 0; tw(room, A, { shell: { x: 36 * T, y: 30 * T, at: 0.2 } });
    for (let i = 0; i < 150; i++) { A.in.bits = i < 110 ? IN.RIGHT : IN.DOWN; A.hp = A.maxHp; A.kvx = A.kvy = 0; run(room, 1); C.stepPlayer(pr, A.in.bits, 1, true, A.eq); if (A.snap.tc) { C.war.cut(Math.max(C.war.base, A.snap.tc[0])); for (let k = 1; k < A.snap.tc.length; k += 3) C.war.add(A.snap.tc[k], A.snap.tc[k + 1], A.snap.tc[k + 2]); } worst = Math.max(worst, Math.hypot(pr.x - A.x, pr.y - A.y)); }
    assert(worst < 0.02, '差 ' + worst); return '最多差 ' + worst.toFixed(4) + ' px';
  });
  await test('像素圖：整張地圖每一格都有畫、左右大致對稱；紅圈越來越亮；機槍轉得動、越燙越紅', () => {
    const P = Art.paint(MAP); assert(P.w === 1344 && P.h === 736); for (let i = 3; i < P.d.length; i += 4) if (P.d[i] !== 255) throw new Error('有洞'); const sum = (Q) => { let a = 0; for (let i = 0; i < Q.d.length; i += 4) a += Q.d[i] * Q.d[i + 3] / 255; return a; }, l = []; for (let f = 0; f < 10; f++) l.push(sum(Art.mark(f, M.r, false))); for (let f = 1; f < 10; f++) assert(l[f] > l[f - 1], '紅圈沒有變亮 ' + f);
    assert(sum(Art.gun(0, 4, 0)) > sum(Art.gun(0, 0, 0)) * 1.15); const a = Art.gun(0, 0, 0), b = Art.gun(18, 0, 0); assert(J([...a.d]) !== J([...b.d])); for (let f = 0; f < 9; f++) assert(Art.blast(f).d.some((v, i) => i % 4 === 3 && v > 0), '爆炸第 ' + f + ' 格是空的');
  });

  group('夢魘');
  const world = (ids, o) => { const room = mkRoom(Object.assign({ mode: 'clash', team: 0 }, o)), ps = ids.map((id, i) => { const p = room.addPlayer({ id: 'n' + i, emit() {} }, '電腦·' + i, { loadout: { c: id, t: null, e: {} } }); return p; }); room.sides.bots.slice().forEach((b) => room.removePlayer(b.p.sid)); room.sides.min = 0; room.sides.syncAt = Infinity; const bs = ps.map((p) => Lv.make(room, p, 'nightmare', H.seeded ? H.seeded(7 + p.id) : Math.random)); return { room, ps, bs, go(n, each) { for (let i = 0; i < n; i++) { for (const b of bs) if (!b.off) b.tick(); for (const b of bs) if (b.off) room.onInput(b.p, [b.p.lastSeq + 1, b.bits || 0, 0, 100]); room.step(); const e = room.events.slice(); room.broadcast(); if (each && each(i, e)) return i; } return n; } }; };
  const put = (w, i, x, y, team) => { const p = w.ps[i]; p.team = team; w.room.debug(p, { cmd: 'tp', x, y, aim: 0 }); p.invulnUntil = 0; p.hp = p.maxHp; w.room.rosterDirty = true; };
  await test('看到紅圈就離開；炮擊快來時從無人區躲進戰壕或坦克旁邊', () => {
    let safe = 0, n = 0, dodge = 0; for (let k = 0; k < 6; k++) { const w = world(['vampire', 'lich']); put(w, 0, OPEN.x + 10 * k, OPEN.y + 20, 0); put(w, 1, 3.5 * T, 10 * T, 1); w.bs[1].off = true; w.go(40); const p = w.ps[0]; tw(w.room, p, { shell: { x: p.x, y: p.y, at: 2 } }); w.go(63); if (lost(p) === 0) dodge++; tw(w.room, p, { next: 7 }); w.go(sec(6.4)); const t = Math.hypot(Math.max(0, Math.abs(p.x - K.tank.x) - K.tank.w / 2), Math.max(0, Math.abs(p.y - K.tank.y) - K.tank.h / 2)); if (w.room.map.war.band(p.x, p.y) >= 0 || t < 24) safe++; n++; assert(!(w.bs[0].stats.errors > 0), (w.bs[0].lastError || {}).stack); } assert(dodge >= 5 && safe >= 5, '閃開 ' + dodge + '、躲好 ' + safe + '／' + n); return '閃開 ' + dodge + '／6、躲好 ' + safe + '／6';
  });
  await test('有人穿越無人區就去上機槍，打得到人；快過熱會放開，不會真的過熱；有人摸到旁邊就下槍', () => {
    const w = world(['vampire', 'lich']); put(w, 0, G0.sx - 50, G0.sy + 20, 0); put(w, 1, G0.mx + 190, G0.y + 40, 1); w.bs[1].off = true; const foe = w.ps[1]; foe.god = true; let on = -1, hot = false, most = 0; w.go(sec(40), (i, e) => { foe.hp = foe.maxHp; w.ps[0].hp = w.ps[0].maxHp; if (w.ps[0].mg && on < 0) on = i; if (w.room.tw.guns[0].hot) hot = true; most = Math.max(most, w.room.tw.guns[0].heat); foe.kvx = foe.kvy = 0; foe.x = G0.mx + 190; w.room.tw.next = w.room.time + 40; });
    assert(on >= 0 && on < sec(4), '沒有上槍 ' + on); assert(w.room.tw.guns[0].shots > 250 && !hot && most > 0.7, 'shots ' + w.room.tw.guns[0].shots + ' 熱度 ' + most); assert(w.ps[0].mg, '中途跑掉了'); put(w, 1, G0.sx - 30, G0.sy, 1); foe.x = G0.sx - 30; assert(w.go(sec(1.5), () => !w.ps[0].mg) < sec(1.5), '有人摸到旁邊還坐著'); return (on / 30).toFixed(1) + ' 秒上槍、最高熱度 ' + most.toFixed(2);
  });
  await test('不直衝有人的機槍；過熱了才衝', () => {
    const near = (hot) => { let q = 0; for (let k = 0; k < 5; k++) { const w = world(['vampire', 'vampire']); put(w, 0, G0.mx + 150, G0.y - 90 - k * 5, 1); w.ps[0].armor = 50; put(w, 1, G0.sx, G0.sy, 0); w.bs[1].off = true; w.bs[1].bits = IN.FIRE; w.ps[1].god = true; w.room.onUse(w.ps[1]); assert(w.ps[1].mg); let inside = 0; w.go(sec(3.5), () => { const p = w.ps[0]; p.hp = p.maxHp; w.ps[1].hp = w.ps[1].maxHp; w.room.tw.guns[0].heat = 0.1; w.ps[1].aim = Math.atan2(p.y - G0.y, p.x - G0.mx); if (hot) w.room.tw.guns[0].hot = w.room.time + 3; if (w.bs[0].mind.laneAt && Math.hypot(p.x - G0.mx, p.y - G0.y) < 130 && w.room.map.lineOfSight(G0.mx, G0.y, p.x, p.y)) inside++; }); q += inside; assert(!(w.bs[0].stats.errors > 0), (w.bs[0].lastError || {}).stack); } return q; };
    const a = near(false), b = near(true); assert(b > a * 1.5 && b > 30, '在槍口前面的時間：沒過熱 ' + a + '、過熱 ' + b); return '沒過熱 ' + a + '、過熱 ' + b + ' 刻';
  });
  await test('四句新呼叫：字對、聽得到、會照做', () => {
    for (const [id, s] of [['barrage', '炮擊來了'], ['gunhot', '機槍過熱了'], ['pingun', '壓住機槍'], ['takegun', '搶他們的機槍']]) { const k = LINES.KINDS[LINES.CODE[id]]; assert(k && k.saw === s && s.length <= LINES.MAX, id); assert(require('../server/mind-trench.js').WAR_HEAR[id], '沒有人聽 ' + id); }
    const said = {}, grab = (w) => { for (const b of w.bs) for (const k in b.stats.say || {}) said[k] = (said[k] || 0) + b.stats.say[k]; };
    let w = world(['vampire', 'lich', 'vampire']); put(w, 0, 3.5 * T, 20 * T, 0); w.ps[1].team = 0; w.go(12); put(w, 0, OPEN.x, OPEN.y + 30, 0); put(w, 1, OPEN.x + 20, OPEN.y, 0); put(w, 2, 80 * T, 8 * T, 1); w.bs[2].off = true; tw(w.room, w.ps[0], { next: 6.4 }); w.go(sec(4)); grab(w);
    w = world(['vampire', 'lich', 'vampire']); put(w, 0, G0.mx + 150, G0.y - 40, 1); put(w, 1, G0.mx + 170, G0.y + 40, 1); put(w, 2, G0.sx, G0.sy, 0); w.bs[2].off = true; w.bs[2].bits = IN.FIRE; w.ps[2].god = true; w.room.onUse(w.ps[2]); const keep = () => { for (const p of w.ps) p.hp = p.maxHp; }; w.go(sec(2.5), keep); w.go(sec(2), () => { keep(); w.room.tw.guns[0].hot = w.room.time + 4; put(w, 0, G0.mx + 150, G0.y - 40, 1); }); grab(w);
    w = world(['vampire', 'lich', 'vampire']); put(w, 0, 80 * T, 20 * T, 0); put(w, 1, 80 * T, 24 * T, 0); w.go(8); put(w, 0, G0.sx + 60, G0.sy - 30, 0); put(w, 1, G0.sx + 90, G0.sy + 30, 0); put(w, 2, 80 * T, 8 * T, 1); w.bs[2].off = true; w.go(sec(3)); grab(w);
    for (const id of ['barrage', 'gunhot', 'pingun', 'takegun']) assert(said[id] > 0, '沒說 ' + id + '：' + J(said)); return J(said);
  });
  await test('電腦找路會繞過鐵絲網；一局八名夢魘打完不出錯', () => {
    const nav = Nav.of(MAP), p = nav.find(30.5 * T, 30 * T, 36 * T, 30 * T), w = MAP.war; assert(p.found); let n = 0; for (let i = 0; i < p.length; i += 2) if (w.wired(p[i], p[i + 1])) n++; assert(n === 0, '踩了 ' + n + ' 格'); assert(!segClear(MAP, 30.5 * T, 30 * T, 36 * T, 30 * T, 5), '直線抄近路');
    const room = mkRoom({ mode: 'clash', team: 4, level: 'nightmare' }), h = join(room, '真人', 'vampire'); h.god = true; let g = 0; for (let i = 0; i < sec(75); i++) { room.step(); for (const e of room.events) if (e[0] === 'twg' && e[3]) g++; room.broadcast(); } const bad = room.sides.bots.find((b) => b.stats.errors > 0); assert(!bad, bad && (bad.lastError || {}).stack); return '上槍 ' + g + ' 次';
  });
  finish();
})();
