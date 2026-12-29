'use strict';
/*
 * PIXEL ARENA - 對戰地圖「東京」（V0.60）的測試：三層版面、樓層連接、從東京塔掉下去（擊退、拉扯、衝刺、撲擊、瞬移…）、擊殺歸屬、末班電車、延遲與斷線、夢魘
 *
 * 做法和 test/v54-opera.js 一樣：直接在這個行程裡開房間，玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]。
 *   執行： npm run test:tokyo        TK_ONLY=文字 只跑名字符合的幾項        TK_TABLE=1 印出每一招在塔邊的結果
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), LINES = require('../shared/lines.js'), MAPS = require('../shared/maps.js');
const { Room } = require('../server/room.js'), Lv = require('../server/botlevels.js'), { Nav } = require('../server/bots.js'), Book = require('../server/playbook.js'), Edge = require('../server/edge.js');
const test = (n, f) => (process.env.TK_ONLY && n.indexOf(process.env.TK_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index, FALL = WI.towerfall, BODY = WI.fallenbody, TRAIN = WI.lasttrain, J = JSON.stringify, T = 16;
const MAP = MAPS.byId.tokyo, K = MAP.tokyo, TX = K.tower[0], TY = K.tower[1], MY = K.station[1];
const WEST = { x: (TX + 0.55) * T, y: (TY + 14) * T }, CX = (TX + 14) * T, CY = (TY + 14) * T;      // 西邊鋼梁的外緣、接著一條往東的橋
CH.define({ id: 't_light', name: '測試靶', stats: { hp: 5000 }, weapons: ['dagger'] });
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function mkRoom(o) { return new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'tokyo', mode: 'ffa' }, o || {})); }
function join(room, name, id, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, Object.assign({ loadout: null, rk: 'k' + name }, o || {}));
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; if (id) kit(room, p, id); return p;
}
function kit(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone && !p.mutedNet) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast(); if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0; p.lhit = null; p.tkh = null; p.evs.length = 0; p.respawnAt = 1e9;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const tk = (room, p, d) => room.debug(p, Object.assign({ cmd: 'tokyo' }, d));
const hit = (room, v, a, kb, dir, dmg) => room.damage(v, a, dmg === undefined ? 1 : dmg, { kind: 'skill', w: WI.dagger, dir, kb, stun: 0, x: v.x, y: v.y, nocrit: true });
const over = (p) => MAP.sunk(p.x, p.y);
const duo = (o) => { const room = mkRoom(o), A = join(room, '甲', 't_light'), B = join(room, '乙', 't_light'); run(room, 3); return { room, A, B }; };

(async () => {
  console.log('PIXEL ARENA 對戰地圖「東京」測試');
  group('版面與樓層');
  await test('在清單最後、輪替換得到；能選圖的每一種模式都開得起來；三層大小照需求', () => {
    assert(MAPS.order[MAPS.order.length - 1] === 'tokyo' && MAP.name === '東京', MAPS.order.join());
    for (const id of ['ffa', 'timed', 'clash', 'melee', 'highdmg', 'zombie', 'boss']) { const r = new Room('m', { mode: id, map: 'tokyo', maxPlayers: 8 }); assert(r.map.id === 'tokyo' && r.tk, id); }
    const r = mkRoom({ map: undefined }); r.map = MAPS.get('opera'); r.setupMap(); r.nextRound(1); assert(r.map.id === 'tokyo' && r.tk, '輪替'); r.nextRound(2); assert(r.map.id === 'ruins' && !r.tk && !r.map.loose, '接回第一張');
    const [S, M, F] = K.floors, size = (b) => (b.x1 - b.x0 + 1) + 'x' + (b.y1 - b.y0 + 1); assert(size(S) === '72x48' && size(M) === '60x16' && size(F) === '48x48', [S, M, F].map(size).join());
    for (let i = 0; i < 28; i++) assert(MAP.tiles[TY][TX + i] === 'w' && MAP.tiles[TY + 1][TX + i] === 'w' && MAP.tiles[TY - 1][TX + i] === 'V', '北邊鋼梁兩格寬、外面是半空');
  });
  await test('重生點全部在街道上；每個房間各有一份地圖（電車）；樓層之間隔 20 格以上', () => {
    assert(MAP.spawns.length >= 20 && MAP.spawns.every((s) => K.floorAt(s.x, s.y) === 0), '重生點'); assert(mkRoom().map !== mkRoom().map, '共用了');
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const a = K.floors[i], b = K.floors[j], gx = Math.max(b.x0 - a.x1, a.x0 - b.x1), gy = Math.max(b.y0 - a.y1, a.y0 - b.y1); assert(Math.max(gx, gy) >= 20, a.name + ' ' + b.name + ' ' + gx + ',' + gy); }
  });
  await test('每一個出入口來回都通：走進去到另一頭；電梯要站一秒；一直按著方向不會彈回來', () => {
    const { room, A } = duo(); for (const l of K.links) {
      place(room, A, l.cx, l.cy, 0); A.in.bits = IN.LEFT; run(room, 2); const quick = Math.hypot(A.x - l.cx, A.y - l.cy) > 100; A.in.bits = 0; if (l.wait) { assert(!quick, l.name + ' 電梯沒有等'); place(room, A, l.cx, l.cy, 0); run(room, sec(1) + 3); }
      const o = K.links[l.to]; assert(K.floorAt(A.x, A.y) === o.f && Math.hypot(A.x - o.land.x, A.y - o.land.y) < 24, l.name + ' → ' + Math.round(A.x) + ',' + Math.round(A.y));
    }
    const l = K.links[0], o = K.links[l.to]; place(room, A, l.land.x, l.land.y, 0); A.in.bits = IN.LEFT; run(room, sec(1.6)); assert(K.floorAt(A.x, A.y) === 1 && A.hopN > 0, '彈回來了'); assert(A.x < o.land.x, '應該還往左走');
    A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = IN.LEFT; run(room, sec(1.6)); assert(K.floorAt(A.x, A.y) === 0, '轉身再走回去就上得來');
  });
  await test('穿牆的角色、第七發魔彈、瞬移都到不了別的樓層', () => {
    const { room, A } = duo(); kit(room, A, 'carrion'); place(room, A, 60 * T, 20 * T, 0); A.in.bits = IN.RIGHT; run(room, sec(4)); assert(K.floorAt(A.x, A.y) === 0, '穿到隔壁'); A.x = 60 * T; A.in.bits = IN.DOWN; run(room, sec(8)); assert(K.floorAt(A.x, A.y) === 0, '穿到樓下');
    kit(room, A, 'lich'); place(room, A, 68 * T, 25 * T, 0); room.map.loose = true; const s = room.landSpot(A, 0, 900); room.map.loose = false; assert(K.floorAt(s.x, s.y) === 0, '瞬移 ' + J(s));
  });

  group('塔邊：走路不會掉');
  await test('八個方向、走路和衝刺、各種體型，在每一段邊緣推五秒都不會掉下去；沿著邊走不會卡住', () => {
    const rnd = seeded(5), D = [IN.UP, IN.UP | IN.RIGHT, IN.RIGHT, IN.RIGHT | IN.DOWN, IN.DOWN, IN.DOWN | IN.LEFT, IN.LEFT, IN.LEFT | IN.UP]; let n = 0;
    for (const r of [5, 9, 14]) for (let k = 0; k < 260; k++) { const p = { x: (TX + rnd() * 28) * T, y: (TY + rnd() * 28) * T, st: 100, ex: 0 }; if (MAP.circleBlocked(p.x, p.y, r)) continue; n++; for (let i = 0; i < 150; i++) { if (i % 20 === 0) p.b = D[Math.floor(rnd() * 8)] | (rnd() < 0.6 ? IN.SPRINT : 0); MAP.stepPlayer(p, p.b, 1.3, true, { drainMult: 0.2, regenMult: 2, r }); if (MAP.sunk(p.x, p.y) > 0) throw new Error('走出去了 ' + p.x + ',' + p.y + ' r' + r); } }
    assert(n > 200, '樣本太少 ' + n); const p = { x: WEST.x, y: (TY + 18) * T, st: 100, ex: 0 }, y0 = p.y; for (let i = 0; i < 30; i++) MAP.stepPlayer(p, IN.LEFT | IN.DOWN, 1, false); assert(p.y - y0 > 40, '沿著邊走卡住了 ' + (p.y - y0));
  });
  await test('手機搖桿（方向一直抖）、漂浮穿牆的角色走路也會停住', () => {
    const { room, A } = duo(), rnd = seeded(9); for (const id of ['carrion', 'lich', 'phantom', 't_light']) { kit(room, A, id); place(room, A, WEST.x, WEST.y - 40, 0); run(room, sec(6), () => { A.in.bits = IN.LEFT | (rnd() < 0.3 ? IN.UP : 0) | (rnd() < 0.3 ? IN.DOWN : 0) | IN.SPRINT; }); assert(A.alive && over(A) <= 0, id + ' ' + over(A)); }
  });
  await test('地圖引擎：半空不擋子彈、平常擋人（放東西、找路不會出去）', () => {
    assert(MAP.lineOfSight(WEST.x, WEST.y, WEST.x - 60, WEST.y) && MAP.circleBlocked(WEST.x - 30, WEST.y, 5) && !MAP.loose, '');
    const o = MAP.moveCircle(WEST.x, WEST.y, -60, 0, 5); assert(o.x >= TX * T + 4.9, '平常出得去'); const nav = Nav.of(MAP); for (let j = 0; j < nav.rows; j++) for (let i = 0; i < nav.cols; i++) if (nav.walk[j * nav.cols + i]) assert(MAP.sunk(i * 8, j * 8) <= -4, '找路走到邊緣外');
  });

  group('塔邊：掉下去');
  await test('被擊退出去：直接死亡，無視生命、護甲、重生無敵；算最後打中他的人；武器是「從東京塔墜落」', () => {
    const { room, A, B } = duo(); place(room, B, WEST.x, WEST.y, 0); place(room, A, WEST.x + 30, WEST.y, Math.PI); B.armor = 60; const k0 = A.kills; hit(room, B, A, 300, Math.PI); B.invulnUntil = room.time + 9; run(room, sec(1));
    assert(!B.alive && A.kills === k0 + 1, '沒死或沒算'); const d = ev(A, 'die')[0]; assert(d[1] === B.id && d[2] === A.id && d[3] === FALL, J(d)); assert(ev(A, 'tkd').length === 1, 'tkd');
  });
  await test('5 秒內最後一個打中他的人；超過 5 秒、或沒有人打他 = 自己摔死，誰都不得分', () => {
    const { room, A, B } = duo(), C = join(room, '丙', 't_light'); run(room, 2); const off = () => { B.kvx = -400; run(room, sec(0.5)); };
    place(room, A, CX - 100, CY, 0); place(room, C, CX - 80, CY, 0); place(room, B, WEST.x, WEST.y, 0); hit(room, B, A, 0, 0); hit(room, B, C, 0, 0); run(room, sec(4.5)); let a = A.kills, c = C.kills; off(); assert(!B.alive && C.kills === c + 1 && A.kills === a, '最後打中的是丙');
    place(room, B, WEST.x, WEST.y, 0); hit(room, B, A, 0, 0); run(room, sec(5.4)); a = A.kills; c = C.kills; A.evs.length = 0; off(); assert(!B.alive && A.kills === a && C.kills === c && ev(A, 'die')[0][2] === 0, '超過 5 秒');
    place(room, B, WEST.x, WEST.y, 0); const b = B.kills; off(); assert(!B.alive && B.kills === b && A.kills === a, '自己摔死');
  });
  await test('推一點點不會掉（留幾 px 餘地）；邊推邊往裡面走，推力夠大照樣掉；推力停了走得回來', () => {
    const { room, A, B } = duo(); place(room, A, WEST.x + 40, WEST.y, Math.PI); place(room, B, WEST.x, WEST.y, 0); hit(room, B, A, 60, Math.PI); run(room, sec(1)); assert(B.alive && over(B) <= 3, '小推就掉');
    place(room, B, WEST.x, WEST.y, 0); B.in.bits = IN.RIGHT; hit(room, B, A, 420, Math.PI); run(room, sec(1)); assert(!B.alive, '往裡面走就推不掉'); place(room, B, WEST.x, WEST.y, 0); B.x = TX * T - 2; run(room, 2); assert(B.alive, '餘地'); B.in.bits = IN.RIGHT; run(room, 10); assert(B.alive && over(B) <= 0, '走不回來');
  });
  // 每一個角色的每一招：對手站在西邊鋼梁的外緣，我在橋上往外打
  const table = [], chars = CH.list.filter((c) => !c.npc && !c.boss && !/^t_/.test(c.id) && c.id !== 'default');
  await test('每一個角色的每一招（擊退、拉扯、撲擊、抓取）打塔邊的人：掉下去就算我的擊殺，沒掉的人一定還站在塔上', () => {
    let falls = 0, n = 0;
    for (const c of chars) for (const set of c.sets ? [0, 1] : [0]) for (const slot of [0, 1, 2]) for (const wp of c.weapons) {
      const k0 = CH.skillsFor(c, wp, set)[slot]; if (!k0 || typeof k0 === 'string') continue; const s = Book.about(k0), kb = k0.knockback || k0.finisherKnockback || 0;
      for (const d of [14, Math.max(16, Math.min(70, (s.max || 30) * 0.6))]) {
        const room = mkRoom(), A = join(room, '甲', c.id), B = join(room, '乙', 't_light'); run(room, 3); place(room, A, WEST.x + d, WEST.y, Math.PI); place(room, B, WEST.x, WEST.y, 0); A.gi = set; if (A.slots && A.slots.indexOf(WI[wp]) >= 0) A.w = WI[wp]; room.syncSkills(A); if (A.bf) room.debug(A, { cmd: 'blood', n: 100 }); A.hl = 4;
        A.in.d = d; A.in.aim = Math.PI; const a0 = A.kills; run(room, 2); A.in.bits = [IN.SKILL, IN.SKILL2, IN.SKILL3][slot]; run(room, 4); A.in.bits = 0;
        run(room, sec(6), () => !B.alive || !A.alive); n++;
        for (const p of [A, B]) if (p.alive && !p.air && !p.fs && !p.dash) { run(room, sec(1.2)); assert(!p.alive || p.air || over(p) <= 3, c.name + ' ' + k0.name + '：' + p.name + ' 站在半空 ' + over(p)); }
        const fell = !B.alive && ev(A, 'die', (e) => e[1] === B.id && e[3] === FALL).length > 0; if (fell) { falls++; assert(A.kills === a0 + 1 || !A.alive, c.name + ' ' + k0.name + ' 沒算擊殺'); }
        const self = !A.alive && ev(B, 'die', (e) => e[1] === A.id && e[3] === FALL).length > 0;
        table.push([c.name, set, k0.name, k0.kind, Math.round(d), kb, fell ? '對手掉下去' : B.alive ? '沒掉' : '打死', self ? '自己也掉下去' : '']);
      }
    }
    if (process.env.TK_TABLE) table.forEach((r) => console.log('    ' + r.join('\t'))); console.log('    試了 ' + n + ' 次，把人弄下去 ' + falls + ' 次'); assert(falls >= 12, '太少 ' + falls);
  });
  await test('每一種近戰普攻的擊退：武器寫的擊退推得出去的就掉下去、算擊殺', () => {
    let f = 0; for (const c of chars) for (const wp of c.weapons) {
      const w = WEAPONS[WI[wp]]; if (w.type !== 'melee' || !(w.knockback > 0)) continue; const room = mkRoom(), A = join(room, '甲', c.id), B = join(room, '乙', 't_light'); run(room, 3); place(room, A, WEST.x + 14, WEST.y, Math.PI); place(room, B, WEST.x, WEST.y, 0); A.w = WI[wp]; A.in.aim = Math.PI; A.in.d = 14; run(room, 2); A.in.bits = IN.FIRE; const k0 = A.kills; run(room, sec(5), () => !B.alive || !A.alive); A.in.bits = 0;
      if (!B.alive) { f++; assert(A.kills === k0 + 1, c.name + ' ' + w.name); } else assert(over(B) <= 3, w.name); if (w.knockback >= 200 && !w.tail) assert(!B.alive, c.name + ' ' + w.name + ' 擊退 ' + w.knockback + ' 推不下去');
    } assert(f >= 5, '太少 ' + f);
  });
  await test('自己衝出去：每一招會帶著自己跑的技能朝外面放，掉下去的都是自己摔死、不算任何人的', () => {
    let self = 0; const dash = []; for (const c of chars) for (const set of c.sets ? [0, 1] : [0]) for (const slot of [0, 1, 2]) {
      const k0 = CH.skillsFor(c, c.weapons[0], set)[slot]; if (!k0 || typeof k0 === 'string' || !Book.about(k0).rush) continue; const room = mkRoom(), A = join(room, '甲', c.id), B = join(room, '乙', 't_light'); run(room, 3); place(room, B, CX, CY + 120, 0); place(room, A, WEST.x + 20, WEST.y, Math.PI); A.gi = set; room.syncSkills(A); A.hl = 4; if (A.bf) room.debug(A, { cmd: 'blood', n: 100 }); A.in.d = 120; A.in.aim = Math.PI; run(room, 2); A.in.bits = [IN.SKILL, IN.SKILL2, IN.SKILL3][slot]; run(room, 4); A.in.bits = 0; run(room, sec(4), () => !A.alive);
      if (!A.alive) { self++; const d = ev(B, 'die')[0]; assert(d && d[1] === A.id && d[2] === 0 && d[3] === FALL && B.kills === 0, c.name + ' ' + k0.name + ' ' + J(d)); } else assert(over(A) <= 3 || A.air, c.name + ' ' + k0.name); if (k0.kind === 'dash') { dash.push(c.name); assert(!A.alive, c.name + ' ' + k0.name + ' 衝出去沒掉'); }
    } assert(self >= 3 && dash.length >= 2, self + ' ' + dash);
  });
  await test('飛行、瞬移：落點在塔上沒事（中間飛過半空也沒事），落點在半空就掉下去', () => {
    const { room, A } = duo(); kit(room, A, 'vampire'); const fly = (x, y, aim, d) => { place(room, A, x, y, aim); room.debug(A, { cmd: 'blood', n: 50 }); A.in.d = d; run(room, 2); A.in.bits = IN.FLY; run(room, 3); A.in.bits = 0; assert(A.air || !A.alive, '沒飛起來'); run(room, sec(1.5)); return A.alive; };
    assert(fly((TX + 1.6) * T, (TY + 11.5) * T, 0, 80) === true && over(A) <= 0, '從鋼梁飛過半空到展望台'); assert(fly(WEST.x + 4, WEST.y, Math.PI, 70) === false, '飛出去沒掉');
    kit(room, A, 'lich'); const blink = (aim, d) => { place(room, A, WEST.x + 6, WEST.y, aim); A.in.d = d; run(room, 2); A.in.bits = IN.CSKILL; run(room, 3); A.in.bits = 0; run(room, sec(0.5)); return A.alive; }; assert(blink(Math.PI, 90) === false, '瞬移出去沒掉'); assert(blink(0, 120) === true, '瞬移回裡面');
  });
  await test('漂浮的角色一樣會掉；不受擊退的角色推不下去、自己衝得下去', () => {
    const { room, A, B } = duo(); for (const id of ['lich', 'carrion', 'phantom', 'banshee']) { kit(room, B, id); place(room, A, WEST.x + 40, WEST.y, Math.PI); place(room, B, WEST.x, WEST.y, 0); hit(room, B, A, 400, Math.PI); run(room, sec(1)); assert(!B.alive, id + ' 沒掉'); }
    for (const id of ['wendigo', 'goliath']) { kit(room, B, id); place(room, A, WEST.x + 40, WEST.y, Math.PI); place(room, B, WEST.x, WEST.y, 0); for (let i = 0; i < 4; i++) { hit(room, B, A, 600, Math.PI); run(room, 8); } assert(B.alive && over(B) <= 0, id + ' 被推下去了'); }
  });
  await test('福爾圖娜的金線：拉回邊緣、剩 1 點生命、金線用掉；第二次就掉下去', () => {
    const room = mkRoom({ mode: 'clash' }), F = join(room, '福', 'fortuna'), Q = join(room, '友', 't_light'), E = join(room, '敵', 't_light'); run(room, 3); F.team = Q.team = 0; E.team = 1; const T0 = F.chr.ties;
    place(room, F, WEST.x + 70, WEST.y, Math.PI); place(room, Q, WEST.x, WEST.y, 0); place(room, E, WEST.x + 40, WEST.y, Math.PI); room.debug(F, { cmd: 'fate', line: 1, tie: Q.id }); run(room, 2); Q.goldAt = 0;
    if (!(Q.tied && Q.tied.save)) { F.w = F.slots[0]; F.in.aim = Math.PI; F.in.d = 70; F.in.bits = IN.FIRE; run(room, sec(2.5), () => Q.tied && Q.tied.save); F.in.bits = 0; } assert(Q.tied && Q.tied.save, '線沒連上 ' + J(T0 && T0.saveHp));
    hit(room, Q, E, 400, Math.PI); run(room, sec(0.6)); assert(Q.alive && Q.hp <= 3 && over(Q) <= -4, '沒救到 ' + Q.alive + ' ' + Q.hp + ' ' + over(Q)); assert(Q.goldAt > room.time && ev(E, 'fsv').length === 1 && ev(E, 'tkb').length === 1, '金線沒用掉');
    Q.wuUntil = 0; Q.kvx = -500; run(room, sec(0.6)); assert(!Q.alive, '第二次還救');
  });
  await test('歌利亞丟隊友：朝外面丟，隊友還是落在塔上', () => {
    const room = mkRoom({ mode: 'clash' }), G = join(room, '歌', 'goliath'), Q = join(room, '友', 't_light'); run(room, 3); G.team = Q.team = 0; for (const a of [Math.PI, Math.PI * 0.75, -Math.PI * 0.75, 2.6]) { place(room, G, WEST.x + 24, WEST.y, a); place(room, Q, WEST.x + 34, WEST.y, 0); room.map.loose = true; const s = room.firm(() => room.tossSpot(G, a, 200, 5)); room.map.loose = false; assert(MAP.sunk(s.x, s.y) <= 0, '落在半空 ' + a); }
  });
  await test('塔底：落地前地上有影子（事件帶落點）、被砸到的人受 40、砸死算推的人；屍體和彈藥包在塔底，不在半空', () => {
    const { room, A, B } = duo(), C = join(room, '丙', 't_light'); run(room, 2); place(room, A, WEST.x + 40, WEST.y, Math.PI); place(room, B, WEST.x, WEST.y, 0); place(room, C, 5 * T, 46 * T, 0); room.corpses = []; hit(room, B, A, 300, Math.PI); run(room, sec(1), () => !B.alive); const d = ev(A, 'tkd')[0]; assert(d && K.floorAt(d[4], d[5]) === 0 && !MAP.circleBlocked(d[4], d[5], 5), J(d)); assert(d[4] < 36 * T, '從西邊掉就落在西邊'); assert(!room.corpses.length, '半空的屍體');
    place(room, C, d[4] + 6, d[5], 0); C.hp = 30; const k = A.kills; run(room, sec(2)); assert(ev(C, 'tkl').length === 1 && ev(C, 'tkl')[0][4] === 1, '沒砸到'); assert(!C.alive && A.kills === k + 1 && ev(A, 'die', (e) => e[1] === C.id)[0][3] === BODY, '算推的人'); assert(room.corpses.some((c) => c.id === B.id && K.floorAt(c.x, c.y) === 0), '屍體');
    place(room, B, WEST.x, WEST.y, 0); hit(room, B, A, 300, Math.PI); run(room, sec(1), () => !B.alive); const e = ev(A, 'tkd').pop(); place(room, C, e[4], e[5], 0); const hp = C.hp; run(room, sec(2)); assert(hp - C.hp === 40, '傷害 ' + (hp - C.hp));
  });
  await test('夢魘開場、喪屍、召喚物、Boss：喪屍推得下去、算擊殺；Boss 會被拉回邊緣', () => {
    const room = mkRoom({ mode: 'zombie' }), A = join(room, '甲', 't_light'); run(room, 3); room.debug(A, { cmd: 'zfreeze', on: true }); const id = room.debug(A, { cmd: 'zspawn', x: WEST.x, y: WEST.y, kind: 'zombie' }), z = [...room.players.values()].find((q) => q.zb === 1 && q.alive); assert(z, J(id)); place(room, A, WEST.x + 30, WEST.y, Math.PI); z.x = WEST.x; z.y = WEST.y; const k = A.kills; hit(room, z, A, 400, Math.PI, 1); run(room, sec(1)); assert(!z.alive && A.kills === k + 1, '喪屍'); z.alive = true; z.bo = true; z.x = TX * T - 12; z.y = WEST.y; z.hp = 50; room.map.loose = true; room.tkFall(z, room.time); room.map.loose = false; assert(z.alive && MAP.sunk(z.x, z.y) <= -4, 'Boss 掉下去了');
  });

  group('延遲與斷線');
  await test('封包停住、延遲、補送：站在邊緣的人不會平白掉下去；斷線中的人也不會', () => {
    const { room, A, B } = duo(); place(room, A, CX, CY + 120, 0); for (let r = 0; r < 12; r++) { place(room, B, WEST.x - 3 + r % 4, WEST.y + r * 3, Math.PI); B.in.bits = IN.LEFT | IN.SPRINT; run(room, 10); B.mutedNet = true; run(room, 5 + r * 4); B.mutedNet = false; for (let i = 0; i < 12; i++) room.onInput(B, [++B.in.seq, IN.LEFT | IN.SPRINT, Math.PI, 90]); run(room, 20); assert(B.alive && over(B) <= 0, '第 ' + r + ' 次 ' + over(B)); }
    B.lagOverride = 200; place(room, B, WEST.x, WEST.y, 0); hit(room, B, A, 70, Math.PI); run(room, sec(1)); assert(B.alive, '小推'); room.detachPlayer(B.sid); run(room, sec(2)); assert(room.tk.falls === 0, '斷線的人掉下去了');
  });
  await test('瀏覽器的預測和伺服器一模一樣：同一串按鍵，在塔邊、被推的時候算出來的位置相同', () => {
    const { room, B } = duo(), rnd = seeded(3); place(room, B, WEST.x, WEST.y, 0); const c = { x: B.x, y: B.y, st: B.st, ex: B.ex }; let worst = 0; run(room, 240, (i) => { const b = i % 12 ? B.in.bits : [IN.LEFT, IN.LEFT | IN.UP, IN.LEFT | IN.DOWN, IN.DOWN, IN.UP][Math.floor(rnd() * 5)]; const m = room.modsOf(B, room.time); MAP.stepPlayer(c, B.in.bits, m.mult, m.canSprint, room.stepEq(B)); worst = Math.max(worst, Math.hypot(c.x - B.x, c.y - B.y)); B.in.bits = b; }); assert(worst < 0.01, '差 ' + worst); assert(B.alive);
  });

  group('末班電車');
  await test('開打後 60 秒第一班、之後每 60 秒；進站前 5 秒響鈴；停好、開門 5 秒、關門、開走', () => {
    const { room, A } = duo(); place(room, A, 36 * T, 25 * T, 0); const t0 = room.match.startedAt, at = []; let ph = 0; run(room, sec(125), () => { if (room.tk.ph !== ph) { ph = room.tk.ph; at.push([ph, +(room.time - t0).toFixed(1)]); } }); assert(J(at.slice(0, 6).map((q) => q[0])) === '[1,2,3,4,5,0]', J(at)); const g = (p, n) => at.filter((q) => q[0] === p)[n][1]; assert(Math.abs(g(1, 0) - 55) < 0.2 && Math.abs(g(2, 0) - 60) < 0.2 && Math.abs(g(2, 1) - 120) < 0.2 && Math.abs(g(4, 0) - g(3, 0) - 5) < 0.1, J(at));
  });
  const X0 = 10 * T, TRK = (MY + 8) * T, PLAT = (MY + 5) * T;
  await test('進站的瞬間還在軌道上：直接死，無視生命護甲無敵；5 秒內打中他的人得分；月台上、天橋上的人沒事', () => {
    const { room, A, B } = duo(), C = join(room, '丙', 't_light'); run(room, 2); place(room, B, X0, TRK, 0); place(room, A, X0, PLAT, 0); place(room, C, 30 * T, TRK, 0); B.armor = 60; tk(room, A, { next: 3 }); run(room, sec(2)); B.x = X0; B.y = TRK; hit(room, B, A, 0, 0); B.invulnUntil = 1e9; const k = A.kills; run(room, sec(1.2)); assert(!B.alive && A.kills === k + 1 && ev(A, 'die')[0][3] === TRAIN, '沒撞死'); assert(A.alive && C.alive, '月台、天橋的人'); assert(A.y <= (MY + 6) * T, 'A 被推到車裡');
  });
  await test('被鉤下、推下月台再被撞：擊殺算推他的人；軌道上走不快，但是爬得上來', () => {
    const { room, A, B } = duo(); place(room, A, X0, PLAT - 40, Math.PI / 2); place(room, B, X0, PLAT + 10, 0); tk(room, A, { next: 1.4 }); hit(room, B, A, 350, Math.PI / 2); run(room, 20); assert(K.onTrack(B.x, B.y), '沒推下去'); const k = A.kills; run(room, sec(1.2)); assert(!B.alive && A.kills === k + 1, '沒算');
    place(room, B, X0, TRK, 0); tk(room, A, { next: 30 }); B.in.bits = IN.UP; run(room, sec(1.6)); assert(!K.onTrack(B.x, B.y), '爬不上來'); assert(Math.abs(room.modsOf(B, room.time).mult - 1) < 0.35);
  });
  await test('上車：不能攻擊、不會受傷；開走後坐 3 秒，到隨機一個街道出口；沒上車的門關了進不去', () => {
    const seen = new Set(); for (let r = 0; r < 14; r++) {
      const { room, A, B } = duo(); place(room, B, 6 * T, PLAT, 0); place(room, A, 14 * T, PLAT, 0); tk(room, A, { next: 0.5 }); run(room, sec(0.5) + 4); assert(room.tk.ph === 2, '停好'); B.in.bits = IN.DOWN; run(room, 10); assert(!K.onTrack(B.x, B.y), '門還沒開就進去了'); run(room, sec(1.6), () => K.onTrack(B.x, B.y)); assert(room.tk.ph === 3 && K.onTrack(B.x, B.y), '走不進去 ' + B.y); B.in.bits = 0;
      const hp = B.hp; hit(room, B, A, 300, 0, 50); assert(B.hp === hp, '車上受傷'); const ah = A.hp; hit(room, A, B, 0, 0, 50); assert(A.hp === ah, '車上打得到外面'); B.in.bits = IN.FIRE | IN.SKILL; run(room, 10); assert(!B.swing && !B.dash, '車上能攻擊'); B.in.bits = 0;
      run(room, sec(6), () => B.tkr); assert(B.tkr && K.floorAt(B.x, B.y) === 3, '沒開走'); const t0 = room.time; run(room, sec(5), () => !B.tkr); assert(Math.abs(room.time - t0 - 3) < 0.15 && K.floorAt(B.x, B.y) === 0, '下車 ' + (room.time - t0)); const l = K.links.filter((q) => q.f === 0).sort((a, b) => Math.hypot(a.cx - B.x, a.cy - B.y) - Math.hypot(b.cx - B.x, b.cy - B.y))[0]; assert(K.links[l.to].f === 1, l.name); seen.add(l.id);
    } assert(seen.size >= 3, '出口不隨機 ' + [...seen]);
  });

  group('補給與夢魘');
  await test('塔上的補給比較好：回復 100、護甲 50；街上的照舊 40', () => {
    const { room, A } = duo(); const S = MAP.supplies, i = S.findIndex((s) => K.floorAt(s.x, s.y) === 2); place(room, A, S[i].x - 14, S[i].y, 0); A.hp = 100; A.armor = 0; room.onUse(A); assert(A.hp === 200 && A.armor === 50, A.hp + ' ' + A.armor); place(room, A, S[0].x, S[0].y + 14, 0); A.hp = 100; room.onUse(A); assert(A.hp === 140, '街上 ' + A.hp);
  });
  await test('電腦找得到路：從街道走到塔上、走到地鐵站；喪屍也追得到塔上的人', () => {
    const nav = Nav.of(MAP), a = nav.find(36 * T, 25 * T, WEST.x, WEST.y); assert(a && a.found && K.linkAt(a[a.length - 2], a[a.length - 1]).id !== undefined, '沒有路'); const b = nav.find(30 * T, PLAT, WEST.x, WEST.y); assert(b && b.found && K.linkAt(b[b.length - 2], b[b.length - 1]).f === 1, '地鐵站到塔上');
    const room = mkRoom({ mode: 'zombie' }), A = join(room, '甲', 't_light'); run(room, 3); place(room, A, CX - 100, CY, 0); A.hp = A.maxHp = 1e6; room.debug(A, { cmd: 'wave', n: 1 }); let ok = false; run(room, sec(60), () => { for (const z of room.players.values()) if (z.zb && z.alive && K.floorAt(z.x, z.y) === 2) ok = true; return ok; }); assert(ok, '喪屍上不來');
  });
  await test('三句新呼叫：別靠邊、推他下去、車要來了；夢魘聽得懂', () => {
    const say = (id) => LINES.KINDS.find((q) => q && q.id === id); assert(say('offedge').saw === '別靠邊' && say('shoveoff').saw === '推他下去' && say('trainin').saw === '車要來了'); const h = require('../server/mind-tokyo.js').TOKYO_HEAR; assert(h.offedge && h.shoveoff && h.trainin);
  });
  function fight(ids, spots, secs, seed, opts) {
    const room = mkRoom(Object.assign({ mode: 'ffa' }, opts || {})), ps = ids.map((id, i) => { const p = join(room, 'n' + i, null, { loadout: W.Loadout.normalize({ c: id, t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } }) }); p.bot = true; p.in = null; return p; }), rnd = seeded(seed), old = Math.random; Math.random = rnd;
    try { const bs = ps.map((p) => Lv.make(room, p, 'nightmare', rnd)); const step = () => { for (const b of bs) b.tick(); room.step(); room.broadcast(); }; for (let i = 0; i < 4; i++) step(); ps.forEach((p, i) => { p.x = spots[i][0]; p.y = spots[i][1]; p.invulnUntil = 0; p.hFrom = room.tick; p.respawnAt = 1e9; }); let rim = 0, n = 0; for (let i = 0; i < sec(secs); i++) { step(); for (const p of ps) if (p.alive && K.floorAt(p.x, p.y) === 2) { n++; if (MAP.sunk(p.x, p.y) > -4) rim++; } } return { room, ps, bs, rim: rim / Math.max(1, n), errs: bs.reduce((a, b) => a + (b.stats.errors || 0), 0), why: bs.map((b) => b.lastError && b.lastError.stack).filter(Boolean)[0] }; } finally { Math.random = old; }
  }
  await test('夢魘在塔上打：不會自己走下去、衝下去（每一個角色對打，掉下去的都有人推）；很少貼著邊緣站', () => {
    let self = 0, falls = 0, rim = 0, n = 0; const who = [], list = CH.list.filter((c) => !c.npc && !c.test && !c.retired && !c.boss && !/^t_/.test(c.id));
    list.forEach((c, i) => { const o = list[(i + 3) % list.length], r = fight([c.id, o.id], [[CX - 100, CY], [CX - 160, CY]], 14, 40 + i); assert(!r.errs, c.name + ' ' + r.why); n++; rim += r.rim; falls += r.room.tk.falls; const d = r.ps.filter((p) => !p.alive && p.lhit === null && MAP.sunk(p.x, p.y) > 0); if (d.length) { self += d.length; who.push(...d.map((p) => p.chr.name)); } });
    console.log('    ' + n + ' 場：掉下去 ' + falls + ' 人，自己掉的 ' + self + ' 人 ' + who.join() + '，貼著邊緣的時間 ' + (rim / n * 100).toFixed(1) + '%'); assert(self <= 1, '自己掉的太多 ' + who.join()); assert(rim / n < 0.2, '太常貼邊');
  });
  await test('夢魘在地鐵站：響鈴之後不留在軌道上', () => {
    let dead = 0; for (let s = 0; s < 6; s++) { const list = ['vampire', 'wendigo', 'miko', 'dullahan', 'banshee', 'phantom'], r = fight([list[s], list[(s + 1) % 6]], [[8 * T, PLAT - 20], [16 * T, TRK + 50]], 0.2, 70 + s); r.ps[0].x = 12 * T; r.ps[0].y = TRK - 10; tk(r.room, r.ps[0], { next: 2.2 }); r.ps[1].stunUntil = 1e9; for (let i = 0; i < sec(3); i++) { for (const b of r.bs) b.tick(); r.room.step(); r.room.broadcast(); } if (!r.ps[0].alive && r.room.tk.crushed) dead++; assert(!r.errs, r.why); } assert(dead <= 1, '被撞死 ' + dead + ' 次');
  });
  finish();
})();
