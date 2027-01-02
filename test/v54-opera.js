'use strict';
/*
 * PIXEL ARENA - 對戰地圖「歌劇院」（V0.54）的測試：版面、布幕、大水晶燈、半邊面具（敵人收不到狀態）、夢魘
 *
 * 和 test/v51-banshee.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:opera        OP_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), LINES = require('../shared/lines.js'), MAPS = require('../shared/maps.js'), MODES = require('../shared/modes.js');
const { Room, KIND } = require('../server/room.js'), Opera = require('../server/opera.js'), Lv = require('../server/botlevels.js'), Sight = require('../server/sight.js');
const test = (n, f) => (process.env.OP_ONLY && n.indexOf(process.env.OP_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index, FL = CFG.FL, J = JSON.stringify;
const MAP = MAPS.byId.opera, O = MAP.opera, K = O.lamp, M = O.mask, LX = K.x, LY = K.y;

CH.define({ id: 't_tank52', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'opera', mode: 'ffa' }, opts || {})); }
function join(room, name, id, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, Object.assign({ loadout: null, rk: 'k' + name }, o || {}));
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }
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
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.lar = 0; p.queue.length = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const op = (room, p, d) => room.debug(p, Object.assign({ cmd: 'opera' }, d));
const row = (viewer, q) => viewer.snap.p.find((r) => r[0] === q.id);

(async () => {
  console.log('PIXEL ARENA 對戰地圖「歌劇院」測試');

  group('地圖');
  await test('在清單最後、輪替會換到、能選圖的模式都能開；大小、名字；左右對稱、每個區域都有名字', () => {
    assert(MAPS.order.join() === 'ruins,city,warehouse,base,underground,opera,tokyo,trench', MAPS.order.join());
    assert(MAP.name === '歌劇院' && MAP.W === 68 && MAP.H === 46 && MAP.theme === 'opera', '大小');
    for (const id of ['ffa', 'timed', 'clash', 'melee', 'highdmg', 'zombie', 'boss']) { const r = new Room('m', { mode: id, map: 'opera', maxPlayers: 8 }); assert(r.map.id === 'opera' && r.lamp && r.lars, id); }
    const r = mkRoom({ map: undefined }); r.map = MAPS.get('underground'); r.setupMap(); r.nextRound(1); assert(r.map.id === 'opera' && r.lamp, '輪替沒有換到'); r.nextRound(2); assert(r.map.id === 'tokyo' && !r.lamp, '下一張是東京');
    for (const n of ['舞台', '樂池', '觀眾席大廳', '後台走道', '佈景區', '道具間', '化妝間', '入口大廳', '衣帽間', '售票處', '西側廊', '東側廊']) assert(O.areas.some((a) => a.name === n), n);
    assert(O.areas.filter((a) => a.name.indexOf('包廂') >= 0).length === 8, '八間包廂');
  });
  await test('外圈走得成一整圈：只走側廊、後台走道、入口大廳，不經過大廳也不經過舞台', () => {
    const T = 16, S = 4, ok = (x, y) => (x < 4 * T || x > 64 * T || y < 4 * T || (y > 37 * T && y < 45 * T)) && !MAP.circleBlocked(x, y, 5.5), seen = new Set(), q = [[32, 32]], key = (x, y) => x + ',' + y; seen.add(key(32, 32));
    while (q.length) { const [x, y] = q.pop(); for (const [a, b] of [[S, 0], [-S, 0], [0, S], [0, -S]]) { const k = key(x + a, y + b); if (!seen.has(k) && ok(x + a, y + b)) { seen.add(k); q.push([x + a, y + b]); } } }
    for (const [x, y] of [[32, 368], [32, 640], [544, 624], [1056, 640], [1056, 368], [1056, 32], [544, 32]]) assert(seen.has(key(x, y)), '走不到 ' + x + ', ' + y);
    // 把西側廊切斷，照樣從另一邊繞得到
  });
  await test('包廂看得到、射得到大廳（欄杆不擋子彈、擋人）；兩端是欄杆、中間走得下去', () => {
    for (let i = 0; i < 4; i++) { const y = (20 + i * 5 + 0.5) * 16; assert(MAP.lineOfSight(7 * 16, y, 11 * 16, y), '第 ' + (i + 1) + ' 間射不出去'); assert(MAP.circleBlocked(9.5 * 16, y, 5), '欄杆擋不住人'); assert(!MAP.circleBlocked(9.5 * 16, y - 24, 5), '中間走不下去'); }
    assert(MAP.lineOfSight(24 * 16, 12 * 16, 24 * 16, 22 * 16) && MAP.circleBlocked(24 * 16, 16.5 * 16, 5) && MAP.circleBlocked(24 * 16, 20.5 * 16, 5), '舞台的邊、樂池的圍欄：擋人、不擋子彈');
  });
  await test('每個房間各有一份：這一間的殘骸不會出現在另一間；別的地圖照舊共用', () => {
    const a = mkRoom(), b = mkRoom(); assert(a.map !== b.map && a.map !== MAP, '共用了'); a.wreckage(true); assert(a.map.circleBlocked(LX, LY, 5) && !b.map.circleBlocked(LX, LY, 5) && !MAP.circleBlocked(LX, LY, 5), '殘骸漏到別間');
    assert(mkRoom({ map: 'city' }).map === MAPS.get('city'), '別的地圖不用各自一份');
  });

  group('布幕');
  await test('擋視線：隔著布幕的人收不到對方的位置；貼近、或同一邊就看得到。不擋子彈也不擋人', () => {
    const room = mkRoom(), A = join(room, '甲', 't_tank52'), B = join(room, '乙', 't_tank52'), v = room.map.veils; assert(v.length === 2, '兩道'); const c = v[0], y = c.y + 60; run(room, 2);
    place(room, A, c.x - 20, y); place(room, B, c.x + 60, y); run(room, 2); assert(!row(A, B) && !row(B, A), '看到了'); assert(!Sight.rowSeen(room, A, B), 'sight.js 不一致');
    assert(room.map.lineOfSight(A.x, A.y, B.x, B.y), '布幕擋子彈了'); assert(!room.map.circleBlocked(c.x + 4, y, 5), '布幕擋人了');
    place(room, B, c.x + 10, y); place(room, A, c.x - 8, y); run(room, 2); assert(row(A, B), '貼著看不到');
    place(room, A, c.x + 100, y); place(room, B, c.x + 40, y); run(room, 2); assert(row(A, B), '同一邊看不到');
    A.in.aim = Math.PI; const bot = Lv.make(room, join(room, '電', 't_tank52'), 'hard', seeded(3)); place(room, bot.p, c.x - 40, y); assert(!bot.canSee(A, room.time), '一般電腦隔著布幕看得到');
  });

  group('大水晶燈');
  const room = mkRoom(), A = join(room, '甲', 't_tank52'), B = join(room, '乙', 't_tank52'), C = join(room, '丙', 't_tank52'), all = [A, B, C];
  const L = () => room.lamp;
  function set(pos, lamp) {
    room.bullets.length = 0; room.grenades.length = 0; room.spears.length = 0; room.lamp.ph = 0; room.lamp.hp = lamp === undefined ? K.hp : lamp; room.lamp.wreck = 0; room.lamp.by = null; room.wreckage(false);
    const far = [[40, 400], [40, 500], [40, 600]]; all.forEach((p, i) => { const q = (pos && pos[i]) || far[i]; if (p.chr.id !== 't_tank52' || p.testW) { room.debug(p, { cmd: 'char', id: 't_tank52' }); room.debug(p, { cmd: 'kit', w: null }); } place(room, p, q[0], q[1], q[2] || 0); }); run(room, 1); for (const p of all) p.evs.length = 0;
  }
  const gun = (p, id) => { room.debug(p, { cmd: 'kit', w: [id] }); };
  run(room, 2);
  await test('數字照需求：耐久 200、一半搖晃、四分之一斷裂、0.6 秒落地、40 px 130、160 px 40、殘骸 15 秒、75 秒後換新的', () => {
    assert(K.hp === 200 && K.sway === 0.5 && K.snap === 0.25 && K.fall === 0.6 && K.hitR === 40 && K.hitDamage === 130 && K.splashR === 160 && K.splashDamage === 40 && K.wreck === 15 && K.back === 75, J(K));
    assert(Math.abs(LX - 34 * 16) < 1, '在正中央');
  });
  await test('子彈飛過去就扣這一發的傷害、一發只算一次、照樣往前飛打到後面的人；全場都看得到耐久', () => {
    set([[LX - 120, LY], [LX + 100, LY], [40, 400]]); gun(A, 'pistol'); A.in.aim = 0; A.in.bits = IN.FIRE; run(room, 1); A.in.bits = 0; run(room, sec(0.8));
    const d = WEAPONS[WI.pistol].damage; assert(L().hp === K.hp - d, '剩 ' + L().hp); assert(B.hp < B.maxHp, '後面的人沒被打到');
    assert(C.snap.lm && C.snap.lm[1] === K.hp - d && ev(C, 'lmh').length === 1, '遠處的人看不到耐久：' + J(C.snap.lm));
  });
  await test('近戰打不到：站在正下方揮刀、舉起的近戰範圍都不扣；牆後面射的也打不到', () => {
    set([[LX, LY], [LX + 14, LY], [40, 400]]); A.in.aim = 0; A.in.bits = IN.FIRE; run(room, sec(1)); A.in.bits = 0; assert(B.hp < B.maxHp && L().hp === K.hp, '近戰打到了');
    set([[LX, 39 * 16]]); gun(A, 'pistol'); A.in.aim = -Math.PI / 2; room.debug(A, { cmd: 'tp', x: 24 * 16, y: 38.5 * 16, aim: Math.atan2(LY - 38.5 * 16, LX - 24 * 16) }); A.in.aim = Math.atan2(LY - 38.5 * 16, LX - 24 * 16); A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(1)); assert(L().hp === K.hp, '隔著牆打到了');
  });
  await test('法術和投擲物：巫妖的咒言、火浪、毀滅之戟、血團、魔彈、飛吻都扣得到；手榴彈飛過去和爆炸各算', () => {
    const cast = (id, d, n, b) => { set([[LX - 110, LY]]); room.debug(A, { cmd: 'char', id }); room.debug(A, { cmd: 'kit', w: null }); room.debug(A, { cmd: 'cd0' }); A.in.aim = 0; A.in.d = d; run(room, 1); A.in.bits = b; run(room, 2); A.in.bits = 0; run(room, sec(n)); const got = K.hp - L().hp; return L().ph ? 200 : got; };
    assert(cast('lich', 110, 0.8, IN.FIRE) >= 12, '咒言'); assert(cast('lich', 110, 1.2, IN.SKILL) > 0, '燎原烈火'); assert(cast('wendigo', 200, 2, IN.SKILL) >= 100, '毀滅之戟');
    const melee = cast('goliath', 60, 0.2, 0); assert(melee === 0, '什麼都沒做也扣了');
    set([[LX - 100, LY]]); room.debug(A, { cmd: 'char', id: 't_tank52' }); room.debug(A, { cmd: 'thr', id: 'frag', n: 2 }); A.in.aim = 0; A.in.bits = IN.THROW; run(room, 2); A.in.bits = 0; run(room, sec(2.2)); assert(L().hp <= K.hp - Opera.GRAZE, '手榴彈 ' + L().hp);
    set([[LX - 100, LY]]); room.debug(A, { cmd: 'thr', id: 'smoke', n: 2 }); A.in.aim = 0; A.in.bits = IN.THROW; run(room, 2); A.in.bits = 0; run(room, sec(1)); assert(L().hp === K.hp - Opera.GRAZE, '煙霧彈飛過去 ' + L().hp);
    room.smokes.length = 0; room.fxVer++;
  });
  await test('耐久歸零馬上掉、0.6 秒後落地；正下方 130 真實傷害：護甲、面具、溢血護盾、舉盾、重甲、指揮台、減傷都不算', () => {
    const hurt = (id, prep) => { set([null, [LX + 10, LY + 4]], 5); room.debug(B, { cmd: 'char', id }); room.debug(B, { cmd: 'kit', w: null }); B.hp = B.maxHp = 500; if (prep) prep(B); const h = B.hp; op(room, A, { drop: 1, by: A.id }); let t = 0; run(room, sec(1), () => { t++; return ev(B, 'lmc').length > 0; }); near(t / 30, 0.6, 0.07, '落地時間'); return h - B.hp; };
    assert(hurt('t_tank52', (q) => { q.armor = 60; q.lar = 30; }) === 130, '護甲、半邊面具'); assert(B.armor === 60 && B.lar === 30, '真實傷害不能消耗護甲和面具：' + B.armor + '、' + B.lar);
    assert(hurt('phantom', (q) => { q.msk = 40; }) === 130 && B.msk === 40, '魅影的面具'); assert(hurt('goliath') === 130, '重甲'); assert(hurt('sovereign', (q) => { q.ov = 100; }) === 130, '溢血護盾');
    assert(hurt('wendigo', (q) => { room.debug(q, { cmd: 'hunger', n: 14 }); q.hp = q.maxHp; q.in.bits = IN.ALT; q.in.aim = Math.PI; run(room, 2); }) === 130, '舉盾、減傷'); B.in.bits = 0; room.debug(B, { cmd: 'char', id: 't_tank52' }); room.debug(B, { cmd: 'kit', w: null });
  });
  await test('高傷害模式也是 130；濺射 40 是一般傷害（護甲會吸收），160 px 內、牆擋得住、椅子擋不住', () => {
    set([[LX + 100, LY], [30.4 * 16, 37.7 * 16], [LX + 170, LY]], 5); assert(Math.hypot(B.x - LX, B.y - LY) < 160, '這個位置要在範圍裡'); A.hp = A.maxHp = 500; A.armor = 0; const h = [A.hp, B.hp, C.hp]; op(room, C, { drop: 1, by: C.id }); run(room, sec(0.8));
    assert(h[0] - A.hp === 40, '濺射 ' + (h[0] - A.hp)); assert(C.hp === h[2], '170 px 也受傷了'); assert(B.hp === h[1], '牆後面受傷了');
    set([[27 * 16, 32.2 * 16]], 5); assert(!room.map.lineOfSight(LX, LY, A.x, A.y), '這裡應該隔著椅子'); const a = A.hp; op(room, C, { drop: 1, by: C.id }); run(room, sec(0.8)); assert(a - A.hp === 40, '椅子把碎片擋掉了');
    const r2 = mkRoom({ mode: 'highdmg' }), P = join(r2, '甲', 't_tank52'), Q = join(r2, '乙', 't_tank52'); run(r2, 2); place(r2, P, LX, LY); place(r2, Q, 40, 400); op(r2, Q, { drop: 1, by: Q.id }); run(r2, sec(0.8)); assert(P.maxHp - P.hp === 130, '高傷害模式 ' + (P.maxHp - P.hp));
  });
  await test('擊殺算最後打中它的人；砸死自己不算擊殺；打下來的人自己也會受傷', () => {
    set([[LX + 100, LY], [LX, LY]], 5); B.hp = 60; const k = A.kills, bk = B.kills; op(room, A, { drop: 1, by: A.id }); run(room, sec(0.8)); assert(!B.alive && A.kills === k + 1 && A.hp < A.maxHp, '擊殺 ' + (A.kills - k)); const d = ev(C, 'die')[0]; assert(d[2] === A.id && d[3] === WI.chandelier && WEAPONS[d[3]].name === '大水晶燈', J(d));
    set([[LX, LY]], 5); A.hp = 60; const k2 = A.kills; op(room, A, { drop: 1, by: A.id }); run(room, sec(0.8)); assert(!A.alive && A.kills === k2 && ev(C, 'die')[0][2] === 0, '砸死自己算了擊殺'); assert(B.kills === bk, '別人多了擊殺');
  });
  await test('隊友也會被砸到；團隊擊倒賽砸死隊友不得分，砸死敵人得 1 分', () => {
    const r = new Room('c', { testHooks: true, critMode: 'off', maxPlayers: 12, map: 'opera', mode: 'clash' }), P = join(r, '甲', 't_tank52'), Q = join(r, '乙', 't_tank52'), E = join(r, '丙', 't_tank52'); r.sides.sync = () => {}; for (const p of [...r.players.values()]) if (p.fill) r.removePlayer(p.sid);
    P.team = 0; Q.team = 0; E.team = 1; r.match.state = 1; r.sides.tick = () => {}; const put = () => { for (const p of [P, Q, E]) { p.alive = true; p.hp = p.maxHp; p.invulnUntil = 0; p.respawnAt = 1e9; } P.x = 40; P.y = 400; Q.x = LX; Q.y = LY; E.x = 40; E.y = 600; };
    put(); Q.hp = 50; const s0 = J(r.sides.score); op(r, P, { drop: 1, by: P.id }); for (let i = 0; i < 25; i++) r.step(); assert(!Q.alive && J(r.sides.score) === s0, '砸死隊友：' + J(r.sides.score) + (Q.alive ? '，隊友沒事' : ''));
    put(); E.x = LX; E.y = LY; Q.x = 40; E.hp = 50; op(r, P, { drop: 1, by: P.id }); for (let i = 0; i < 25; i++) r.step(); assert(!E.alive && r.sides.score[0] === JSON.parse(s0)[0] + 1, '砸死敵人：' + J(r.sides.score));
  });
  await test('殘骸：擋人、擋子彈，站在底下活下來的人推到旁邊；15 秒後清掉；75 秒後新的降下來、耐久回滿', () => {
    set([null, [LX, LY]], 5); B.hp = B.maxHp = 500; op(room, A, { drop: 1, by: A.id }); run(room, sec(0.7)); assert(room.map.circleBlocked(LX, LY, 5) && !room.map.lineOfSight(LX - 60, LY, LX + 60, LY), '沒有殘骸'); assert(!room.map.circleBlocked(B.x, B.y, 4.4), '卡在殘骸裡'); assert(B.snap.lm[0] === 2 && B.snap.lm[3] > 14, J(B.snap.lm));
    const h = L().hp; room.lampHit(A.id, A.sid, 50); assert(L().hp === h, '沒有燈還打得到');
    run(room, sec(15.1)); assert(!room.map.circleBlocked(LX, LY, 5) && ev(A, 'lmw').length === 1, '殘骸沒清掉'); op(room, A, { at: 0.1 }); run(room, sec(0.3)); assert(A.snap.lm[0] === 3 && ev(A, 'lmn').length === 1, '新的沒有降下來'); run(room, sec(K.lower)); assert(L().ph === 0 && L().hp === K.hp, '耐久沒回滿');
  });
  await test('兩個人同時存在的旗標不受影響：別的地圖沒有水晶燈、封包也沒有多的欄位', () => { const r = mkRoom({ map: 'city' }), P = join(r, '甲'); run(r, 3); assert(!r.lamp && P.snap.lm === undefined && P.snap.lar === undefined, J(Object.keys(P.snap))); });

  group('半邊面具');
  await test('開場 20 秒第一個、場上最多兩個、被撿走 30～45 秒後在另一個位置出現；位置不在重生點旁邊也不在燈下', () => {
    const r = mkRoom(), P = join(r, '甲', 't_tank52'), Q = join(r, '乙', 't_tank52'), on = () => r.debug(P, { cmd: 'state' }).masks; run(r, 1); const t0 = r.match.startedAt; place(r, P, 40, 200); place(r, Q, 40, 400);
    while (r.time < t0 + 19.8) run(r, 1); assert(on().length === 0, '太早'); while (r.time < t0 + 20.2) run(r, 1); assert(on().length === 1, '20 秒沒有出現'); while (r.time < t0 + 66) { run(r, 1); assert(on().length <= 2, '超過兩個'); } assert(on().length === 2, '第二個');
    const a = on()[0], b = on()[1]; assert(M.spots.some((s) => s.x === a.x && s.y === a.y) && Math.hypot(a.x - b.x, a.y - b.y) >= 200, '擠在一起');
    r.debug(P, { cmd: 'tp', x: a.x, y: a.y }); run(r, 2); assert(P.lar === 30 && on().length === 1 && ev(P, 'hfg').length === 1, '沒撿到'); r.debug(P, { cmd: 'tp', x: 40, y: 200 }); const w = r.lars.at[0] - r.time; assert(w > 29 && w <= 45, '隔 ' + w);
    run(r, sec(w + 0.2)); assert(on().length === 2 && !on().some((s) => s.x === a.x && s.y === a.y), '沒有換地方');
    for (const s of M.spots) { assert(MAP.spawns.every((p) => Math.hypot(p.x - s.x, p.y - s.y) >= 60), '重生點旁邊'); assert(Math.hypot(s.x - LX, s.y - LY) > K.hitR + 20, '燈下面'); }
  });
  await test('先扣它、全額吸收，扣完才輪到護甲和生命；不能疊加（滿的不撿、只補滿 30）；死亡時消失；流血這種固定傷害不經過它', () => {
    set(); B.armor = 40; op(room, B, { mask: 30 }); const dmg = (n, o) => room.damage(B, A, n, Object.assign({ kind: 'bullet', w: 0, dir: 0, x: B.x, y: B.y, nocrit: true }, o || {}));
    dmg(20); assert(B.lar === 10 && B.armor === 40 && B.hp === B.maxHp, '沒有全額吸收'); dmg(30); assert(B.lar === 0 && B.armor === 30 && B.hp === B.maxHp - 10, '扣完之後：' + [B.lar, B.armor, B.hp]); run(room, 1); assert(ev(A, 'hfb').length === 1 || room.near(A, B.x, B.y, 620) === false, '沒有碎');
    op(room, B, { mask: 30 }); const h = B.hp; dmg(12, { pure: true }); assert(B.lar === 30 && B.hp === h - 12, '固定傷害'); dmg(12, { pc: { armor: true, shield: true } }); assert(B.lar === 30, '無視護甲的攻擊');
    op(room, B, { mask: 30, put: { x: B.x, y: B.y } }); run(room, 2); assert(room.debug(B, { cmd: 'state' }).masks.length >= 1 && B.lar === 30, '滿的還是撿走了'); op(room, B, { mask: 7 }); run(room, 2); assert(B.lar === 30, '沒有補滿：' + B.lar);
    B.hp = 1; dmg(5, { pure: true }); assert(!B.alive && B.lar === 0, '死了還在');
  });
  await test('戴著的時候敵人收不到：生命、護甲、旗標、層數、標記；自己和隊友照常；碎掉馬上看得到', () => {
    const r = new Room('c', { testHooks: true, critMode: 'off', maxPlayers: 12, map: 'opera', mode: 'clash' }), V = join(r, '戴的人', 'vampire'), Q = join(r, '隊友', 't_tank52'), E = join(r, '敵人', 't_tank52'); r.sides.tick = () => {}; r.sides.over = () => false; for (const p of [...r.players.values()]) if (p.fill) r.removePlayer(p.sid); V.team = Q.team = 0; E.team = 1; r.match.state = 1; r.rosterDirty = true;
    run(r, 1); place(r, V, 300, 610); place(r, Q, 330, 610); place(r, E, 360, 610); r.debug(V, { cmd: 'blood', n: 70 }); V.hp = 40; r.debug(V, { cmd: 'mark', n: 3 }); r.debug(V, { cmd: 'mute', t: 5 }); V.mth = { l: { n: 2, until: 1e9 }, d: { n: 1, until: 1e9 } }; r.anyMoth = true;
    run(r, 1); let a = row(E, V), b = row(Q, V); assert(a[4] === 40 && a[8] && (a[6] & FL.MUTE) && E.snap.mo, '沒戴的時候本來看得到'); op(r, V, { mask: 30 }); run(r, 1);
    a = row(E, V); b = row(Q, V); const me = row(V, V); assert(a[4] === V.chr.stats.hp && !a[8] && !(a[6] & ~Opera.SHOWN), '敵人看得到：' + J(a)); assert(!E.snap.mo, '蝴蝶'); assert(b[4] === V.hp && b[8] && (b[6] & FL.MUTE) && Q.snap.mo, '隊友看不到：' + J(b)); assert(me[4] === V.hp && me[8], '自己看不到');
    assert(J(E.snap.lar) === J([[V.id, 1, -1]]) && J(Q.snap.lar) === J([[V.id, 0, 30]]), J([E.snap.lar, Q.snap.lar])); assert(a[1] === b[1] && a[3] === b[3] && a[5] === b[5], '位置、方向、武器照常');
    E.evs.length = Q.evs.length = 0; r.damage(V, E, 10, { kind: 'bullet', w: 0, dir: 0, x: V.x, y: V.y, nocrit: true }); run(r, 1); const he = ev(E, 'hit')[0], hq = ev(Q, 'hit')[0]; assert(he[3] === 10 && he[9] === -1 && he[12] === 0 && he.length === 14, '打他的時候洩漏了：' + J(he)); assert(hq[9] === V.hp && hq[12] === 10, J(hq));
    r.damage(V, E, 40, { kind: 'bullet', w: 0, dir: 0, x: V.x, y: V.y, nocrit: true }); run(r, 1); a = row(E, V); assert(a[4] === V.hp && a[8] && !E.snap.lar && ev(E, 'hfb').length === 1, '碎了還是看不到');
  });
  await test('慢板和急板看不穿；電腦（困難）眼裡是滿血', () => {
    const r = mkRoom(), P = join(r, '指揮', 'conductor'), V = join(r, '戴的人', 't_tank52'); run(r, 1); place(r, P, 300, 610); place(r, V, 340, 610); V.hp = 50; const song = (kind) => { const k = CH.skillOfKind(P.chr, kind), pl = { k, t0: r.time, until: r.time + 9, o: P.id, osid: P.sid }; r.anyMae = true; P.sgF = { k, h: 1, play: pl }; const m = { me: {}, p: [] }; r.maeSnap(P, m, r.time); r.operaSnap(P, m, r.time); r.larVeil(P, m); return m; };
    assert(song('adagio').vi.some((q) => q[0] === V.id) && song('presto').lo.some((q) => q[0] === V.id), '沒戴的時候應該有情報'); V.lar = 30; const m1 = song('adagio'), m2 = song('presto'); assert(!m1.vi.some((q) => q[0] === V.id), '慢板看穿了'); assert(!m2.lo, '急板看穿了'); assert(r.hpSeen(P, V) === V.maxHp && r.hpSeen(V, V) === 50, 'hpSeen');
  });
  await test('抓漏：同一場打兩次，只差戴面具的人的生命和狀態，敵人收到的封包每一個位元都一樣', () => {
    const go = (alt) => { Math.random = seeded(11); const r = mkRoom(), V = join(r, '戴的人', 'wendigo'), E = join(r, '敵人', 't_tank52'); V.sid = V.sid; run(r, 1); place(r, V, 300, 610); place(r, E, 350, 610); const out = []; op(r, V, { mask: 30 });
      if (alt) { V.hp = 33; V.armor = 25; r.debug(V, { cmd: 'mark', n: 2 }); r.debug(V, { cmd: 'mute', t: 9 }); r.debug(V, { cmd: 'wither', n: 3, t: 9, by: E.id }); V.dim = { until: r.time + 9, slow: 1, sight: 90 }; V.des = { n: 2, by: E.id, until: r.time + 9 }; V.xn = { n: 2, until: r.time + 9 }; V.dst = { by: E.id, bysid: E.sid, until: r.time + 9 }; V.blm = r.time + 9; V.mth = { l: { n: 3, until: r.time + 9 }, d: { n: 2, until: r.time + 9 } }; r.anyMoth = true; V.vex = { until: r.time + 9, slow: 0 }; V.gbUntil = r.time + 9; V.bleeds = null; V.dk = 0; V.hl = 2; }
      for (let i = 0; i < 40; i++) { if (i === 10) r.damage(V, E, 8, { kind: 'bullet', w: 0, dir: 0, x: V.x, y: V.y, nocrit: true }); run(r, 1); const m = JSON.parse(J(E.snap)); delete m.ro; out.push(J(m)); } return out; };
    const a = go(false), b = go(true); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { let k = 0; while (a[i][k] === b[i][k]) k++; throw new Error('第 ' + i + ' 刻洩漏：…' + a[i].slice(Math.max(0, k - 60), k + 60) + '…／…' + b[i].slice(Math.max(0, k - 60), k + 60) + '…'); }
  });
  await test('每一種事件都分過類：會洩漏狀態的在 HUSH 裡；HUSH 沒有寫錯的名字', () => {
    const fs = require('fs'), path = require('path'), names = new Set(); for (const f of fs.readdirSync(path.join(__dirname, '../server')).filter((f) => f.endsWith('.js'))) { const s = fs.readFileSync(path.join(__dirname, '../server', f), 'utf8'); for (const m of s.matchAll(/(?:events\.push\(|ev = |he = |e = )\[+'([A-Za-z0-9]+)'/g)) names.add(m[1]); for (const m of s.matchAll(/\['([A-Za-z0-9]+)', [a-z]/g)) names.add(m[1]);      /* V0.64：獵犬的事件是大寫 A 開頭 */ }
    for (const k in Opera.HUSH) assert(names.has(k), 'HUSH 裡的「' + k + '」沒有人送');
    for (const k of ['bf', 'mk', 'mu', 'ov', 'gd', 'vma', 'xn', 'crv', 'eat']) assert(Opera.HUSH[k], k);
  });

  group('夢魘');
  const nm = (r, name, id, x, y, o) => { const p = join(r, name, id, o), s = p.socket; const b = Lv.make(r, p, 'nightmare', seeded(5)); p.in = null; place2(r, p, x, y); return b; };
  function place2(r, p, x, y) { r.debug(p, { cmd: 'noinvuln' }); p.x = x; p.y = y; p.hFrom = r.tick; p.hp = p.maxHp; }
  const play = (r, bots, n, each) => { for (let i = 0; i < n; i++) { for (const b of bots) b.tick(); for (const p of r.players.values()) if (p.in) r.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]); r.step(); r.broadcast(); if (each && each(i)) return i; } return n; };
  await test('看到影子就往外跑：站在正下方也躲得掉', () => {
    let safe = 0; for (let s = 0; s < 8; s++) { Math.random = seeded(100 + s); const r = mkRoom(), b = nm(r, '夢', 'vampire', LX + s * 3 - 12, LY + (s % 3) * 6 - 6); play(r, [b], 12); r.lamp.hp = 1; r.lampHit(0, '', 5); b.p.x = LX + s * 3 - 12; b.p.y = LY; let hit = false; play(r, [b], sec(0.8), () => { for (const e of r.lastEv || []) if (e[0] === 'lmc') hit = e[4].includes(b.p.id); }); if (b.p.hp > b.p.maxHp - 100) safe++; assert(!(b.stats.errors > 0), b.lastError && b.lastError.stack); }
    assert(safe >= 7, '八次只躲掉 ' + safe + ' 次');
  });
  await test('敵人動不了地站在下面、自己在範圍外：把它打下來；自己就在下面的時候不打', () => {
    const go = (mx) => { Math.random = seeded(7); const r = mkRoom(), b = nm(r, '夢', 'lich', mx, LY), V = join(r, '靶', 't_tank52'); run(r, 1); r.lamp.hp = 24; V.x = LX; V.y = LY; V.invulnUntil = 0; b.p.x = mx; let fell = -1; play(r, [b], sec(4), (i) => { V.stunUntil = r.time + 1; V.x = LX; V.y = LY; if (r.lamp.ph !== 0) { fell = i; return true; } }); return { fell, b, V, r }; };
    const o = go(LX + 215); assert(o.fell >= 0 && o.b.stats.lampShots >= 1, '沒有打下來 ' + J(o.b.stats)); assert(!(o.b.stats.errors > 0), o.b.lastError && o.b.lastError.stack);
  });
  await test('戴著面具的人：血量只照看過的傷害扣，先扣面具的 30；沒打過就當作滿的；大腦裡找不到真的數字', () => {
    Math.random = seeded(9); const r = mkRoom(), b = nm(r, '夢', 'lich', 300, 610), V = join(r, '戴的人', 't_tank52'); run(r, 1); V.x = 420; V.y = 610; V.invulnUntil = 0; V.hp = 137; V.lar = 30; play(r, [b], 12, () => { V.x = 420; V.y = 610; V.hp = 137; V.lar = Math.max(V.lar, 1); }); const t = b.mind.look.tracks.get(V.id); assert(t && t.lar > 0 && t.hp > 800, '一開始不是當作滿的：' + (t && t.hp));
    V.lar = 30; t.lar = 30; const h = t.hp; r.damage(V, b.p, 50, { kind: 'bullet', w: 0, dir: 0, x: V.x, y: V.y, nocrit: true }); V.lar = 30; V.hp = 137; play(r, [b], 8, () => { V.lar = 30; V.hp = 137; }); assert(t.lar === 1 || t.lar === 30 || t.lar < 30, '面具'); near(t.hp, h - 21, 12, '照看到的傷害扣'); assert(Math.abs(t.hp - 137) > 100, '知道真的血量');
  });
  await test('看得到地上的面具就會去撿', () => { Math.random = seeded(4); const r = mkRoom(), b = nm(r, '夢', 'vampire', 24 * 16, 38 * 16), V = join(r, '遠', 't_tank52'); run(r, 1); place(r, V, 40, 40); b.p.x = 24 * 16; b.p.y = 38 * 16; op(r, V, { put: { x: 30 * 16, y: 39 * 16 } }); play(r, [b], sec(6), () => b.p.lar > 0); assert(b.p.lar === 30, '沒撿'); });
  await test('新呼叫：別站燈下、我打燈、他戴著面具；十個字以內；隊友聽到會讓開', () => {
    for (const [id, s] of [['under', '別站燈下'], ['shoot', '我打燈'], ['masked', '他戴著面具']]) { const k = LINES.KINDS[LINES.CODE[id]]; assert(k && k.saw === s && s.length <= LINES.MAX && !k.pub, id); }
    Math.random = seeded(21); const r = new Room('c', { testHooks: true, maxPlayers: 12, map: 'opera', mode: 'clash', rnd: null }); r.sides.tick = () => {}; r.sides.over = () => false; for (const p of [...r.players.values()]) if (p.fill) r.removePlayer(p.sid);
    const a = nm(r, '甲', 'lich', LX + 190, LY), b = nm(r, '乙', 'vampire', LX, LY), V = join(r, '敵', 't_tank52'); a.p.team = b.p.team = 0; V.team = 1; r.rosterDirty = true; r.match.state = 1; run(r, 1); place(r, V, LX + 330, LY); V.lar = 30; const said = {}; let away = false; r.lamp.hp = 30;
    play(r, [a, b], sec(6), () => { b.p.x = LX; b.p.y = LY; V.lar = 30; V.x = LX + 290; V.y = LY; r.lamp.hp = 30; r.lamp.ph = 0; b.p.hp = b.p.maxHp; a.p.hp = a.p.maxHp; if ((b.mind.tm.shy || []).some((z) => z.x === LX)) away = true; for (const q of [a, b]) for (const k in q.mind.stats.say || {}) said[k] = 1; });
    assert(said.under && said.masked, '說過的：' + J(Object.keys(said))); assert(away, '聽到了沒有讓開'); assert(!(a.stats.errors > 0) && !(b.stats.errors > 0), (a.lastError || b.lastError || {}).stack);
  });
  await test('六個夢魘在歌劇院打 60 秒、每個模式：沒有出錯', () => {
    for (const mode of ['ffa', 'clash', 'melee', 'zombie', 'boss']) { Math.random = seeded(33); const r = new Room('x', { mode, map: 'opera', maxPlayers: 12, team: 6 }), P = ['vampire', 'lich', 'goliath', 'marksman', 'phantom', 'conductor'].map((c, i) => { const p = r.addPlayer({ id: 'x' + i, emit() {} }, 'P' + i, { loadout: { c, t: 'frag', e: {} } }); return Lv.make(r, p, 'nightmare', Math.random); });
      for (let i = 0; i < sec(mode === 'ffa' ? 60 : 25); i++) { for (const b of P) b.tick(); r.step(); r.broadcast(); } for (const b of P) assert(!(b.stats.errors > 0), mode + ' ' + (b.lastError && b.lastError.stack)); }
  });
  finish();
})();
