'use strict';
/*
 * PIXEL ARENA - 賭場第 5 批（V0.56）的測試：籌碼、註冊、離場兌現、飲料機、收武器、犯規、警衛追捕、罰金、小黑屋、換裝、會員資料保存
 *
 * 直接在這個行程裡開房間，不開網路連線。   執行： node test/v56-law.js        LAW_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const C = require('../shared/casino.js'), MODES = require('../shared/modes.js'), CH = require('../shared/characters.js'), { Loadout } = require('../shared/weapons.js');
const { Room } = require('../server/room.js'), { isHarmful, POSTS, navOf, spread } = require('../server/casinolaw.js'), { LocalServer } = require('../server/local.js'), { Store } = require('../server/store.js');
const test = (n, f) => (process.env.LAW_ONLY && n.indexOf(process.env.LAW_ONLY) < 0 ? null : H.test(n, f));
const T = 16, K = MODES.get('casino').casino, L = K.law, M = K.money, sec = (s) => Math.round(s * CFG.TICK_RATE), on = (f, x, y) => ({ x: (C.floors[f].at[0] + x) * T, y: (C.floors[f].at[1] + y) * T });

function mkRoom(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }, o || {})); r.casino.pit.patrons.frozen = true; return r; }      // 夢魘賭客不進場（在 test/v56-gamble.js）
function join(room, name, c, lv, test) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.cz) { const w = m.cz.d ? { d: m.cz.d, k: m.cz.k, w: m.cz.w, n: m.cz.n, q: m.cz.q } : p.cw || {}; p.cw = w; p.cv = Object.assign({}, m.cz, w); } if (m.e) for (const q of m.e) p.evs.push(q); } };
  const p = room.addPlayer(sock, name, { loadout: Loadout.normalize({ c: c || 'vampire', t: 'frag', e: {} }, { testChars: true }), rk: 'k' + name }); p.evs = []; p.in = { bits: 0, aim: 0, seq: 0 }; room.casino.enter(p, { test: test !== false }); if (lv !== undefined) room.casino.setLevel(p, lv); if (test !== false) { p.cz.chips = p.cz.seed = 100; p.cz.ver = 0; } return p;      // 一律從 100 籌碼算起；真正的進場籌碼在第一項量
}
function run(room, n, each) { for (let i = 0; i < n; i++) { for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, 0]); room.step(); room.broadcast(); if (each && each(i) === false) return i; } return n; }
const put = (r, p, q) => { p.x = q.x; p.y = q.y; p.kvx = p.kvy = 0; p.invulnUntil = 0; p.queue.length = 0; }, area = (p) => (C.areaAt(p.x, p.y) || {}).id;
const got = (p, t, f) => p.evs.filter((e) => e[0] === t && (!f || f(e)));
const quiet = (r) => { for (const g of r.casino.law.guards) { g.z.x = on(3, 2, 2).x; g.z.y = on(3, 2, 2).y; } r.casino.law.frozen = true; };      // 把警衛都挪到地下室停住
const nearest = (r, p) => r.casino.law.guards.filter((g) => g.z.alive).sort((a, b) => Math.hypot(a.z.x - p.x, a.z.y - p.y) - Math.hypot(b.z.x - p.x, b.z.y - p.y))[0];

(async () => {
  console.log('PIXEL ARENA 賭場的籌碼、警衛與通緝');
  group('籌碼與註冊');
  await test('進場 200 籌碼、還沒註冊；櫃檯付 50 變生鐵會員、硬幣廳的門就打得開；再按一次只說已經是會員', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', undefined, false); run(r, 3); quiet(r); assert(p.cz.chips === 200 && p.cz.lv === 0 && p.cv.c === 200, '進場'); put(r, p, on(0, 58.6, 81.5)); run(r, 2); r.onUse(p); run(r, 3); assert(p.cz.chips === 150 && p.cz.lv === 1 && got(p, 'cr').length === 1 && p.cv.c === 150 && p.cv.l === 1, JSON.stringify(p.cv)); run(r, sec(0.5)); r.onUse(p); run(r, 2); assert(p.cz.chips === 150 && got(p, 'cx', (e) => e[2] === 2).length === 1, '又扣錢');
    put(r, p, on(0, 54, 71.5)); run(r, 4); assert(r.map.door('coinE').open, '門沒開');
  });
  await test('籌碼不夠不能註冊；站太遠按 F 沒反應', () => { const r = mkRoom(), p = join(r, 'a'); run(r, 3); quiet(r); p.cz.chips = 49; put(r, p, on(0, 58.6, 81.5)); r.onUse(p); run(r, 2); assert(p.cz.lv === 0 && p.cz.chips === 49 && got(p, 'cx', (e) => e[2] === 1 && e[3] === 50).length === 1, '註冊了'); p.cz.chips = 100; put(r, p, on(0, 70, 78)); run(r, sec(0.5)); r.onUse(p); run(r, 2); assert(p.cz.lv === 0, '隔空註冊'); });
  await test('飲料機：5 籌碼回 10 生命；滿血不賣；吞錢的那台有時吞掉、有時掉兩罐', () => {
    const r = mkRoom(), p = join(r, 'a'); run(r, 3); quiet(r); const v = C.props.find((o) => o.t === 'vend'), b = C.props.find((o) => o.t === 'vendbad'); put(r, p, { x: v.x, y: v.y + 24 }); r.onUse(p); run(r, 2); assert(p.cz.chips === 100, '滿血還賣'); p.hp = 50; run(r, sec(1)); r.onUse(p); run(r, 2); assert(p.cz.chips === 95 && p.hp === 60, [p.cz.chips, p.hp].join());
    const n = { eat: 0, one: 0, two: 0 }; put(r, p, { x: b.x, y: b.y + 24 }); for (let i = 0; i < 400; i++) { p.cz.chips = 100; p.hp = 20; p.cz.busyAt = 0; r.casino.use(p); assert(p.cz.chips === 95, '沒收錢'); n[p.hp === 20 ? 'eat' : p.hp === 30 ? 'one' : 'two']++; } assert(n.eat > 80 && n.eat < 165 && n.two > 45 && n.two < 120, JSON.stringify(n));
  });
  await test('倒下掉三成籌碼在原地、10 秒後在外場長椅醒來；別人走過去就撿走', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b', 'wendigo'); run(r, 3); quiet(r); a.cz.chips = 105; put(r, a, on(0, 70, 80)); put(r, b, on(0, 90, 70)); r.kill(a, null, { w: 0, dir: 0 }); run(r, 2); assert(a.cz.chips === 74 && r.casino.piles.length === 1 && r.casino.piles[0].n === 31 && a.cv.q && a.cv.q[0][3] === 31, a.cz.chips); put(r, b, on(0, 70, 80)); run(r, 3); assert(b.cz.chips === 131 && !r.casino.piles.length && got(b, 'ci').length === 1, b.cz.chips); run(r, sec(10.2)); assert(a.alive && area(a) === 'yard', '沒醒');
    a.cz.chips = 100; r.kill(a, null, { w: 0, dir: 0 }); run(r, sec(M.pile) + 4); assert(!r.casino.piles.length, '籌碼沒消失');
  });
  await test('走回大門按兩次 F 兌現離場：記錄帶走多少；被通緝不能兌現；離場之後不能動也打不到；再進一次場又是 200 籌碼', () => {
    const saved = [], r = mkRoom({ hooks: { onCasino: (pid, d) => saved.push([pid, d]) } }), p = join(r, 'a'), b = join(r, 'b', 'wendigo'); p.pid = 9; run(r, 3); quiet(r); p.cz.chips = 230; put(r, p, on(0, 75, 92.4)); p.cz.stars = 1; p.cz.seenAt = r.time; r.onUse(p); run(r, 2); assert(got(p, 'cx', (e) => e[2] === 5).length === 1 && !p.cz.out, '通緝中還能走'); p.cz.stars = 0; run(r, sec(0.5)); r.onUse(p); run(r, sec(0.5)); assert(!p.cz.out && got(p, 'cx', (e) => e[2] === 6).length === 1, '按一次就走了'); r.onUse(p); run(r, 2);
    assert(p.cz.out && p.cz.chips === 0 && got(p, 'cq')[0][2] === 230 && got(p, 'cq')[0][3] === 130 && saved.length === 1 && saved[0][0] === 9 && saved[0][1].best === 130 && saved[0][1].total === 130, JSON.stringify(saved)); const x = p.x; p.in.bits = IN.RIGHT; run(r, 10); assert(p.x === x, '離場了還在走'); p.in.bits = 0; const hp = p.hp; r.damage(p, b, 30, { kind: 'melee', w: b.w, dir: 0, x: p.x, y: p.y }); assert(p.hp === hp, '離場了還打得到');
    assert(r.casino.onMessage(p, ['again', 1]) === true); run(r, 3); assert(!p.cz.out && p.cz.chips === 200 && area(p) === 'yard' && p.cz.best === 130, '沒有重新進場');
  });

  group('收武器與犯規');
  await test('走進大門武器自動收起；按攻擊第一下只是拔出來、算犯規一顆星；拔出來才打得到人；一陣子沒用又收起來；外場不管', () => {
    const r = mkRoom(), p = join(r, 'a', 'wendigo'), b = join(r, 'b'); run(r, 3); quiet(r); put(r, p, on(0, 60, 100)); run(r, 4); assert(p.cz.armed && !p.cz.in, '外場收著'); p.in.bits = IN.FIRE; run(r, 3); assert(p.swing && !p.cz.stars, '外場不能揮'); p.in.bits = 0; run(r, sec(1.5)); put(r, p, on(0, 70, 80)); put(r, b, on(0, 71.6, 80)); run(r, 2); assert(p.cz.in && !p.cz.armed && p.cv.w.some((q) => q[0] === p.id && q[1] & 8), '沒收起來'); const hp = b.hp; p.in.bits = IN.FIRE; run(r, 4); assert(!p.swing && b.hp === hp && p.cz.stars === 1 && got(p, 'cp').length === 1, '第一下就打出去'); p.in.bits = 0; run(r, sec(0.4)); assert(p.cz.armed, '沒拔出來'); p.in.bits = IN.FIRE; run(r, sec(0.6)); p.in.bits = 0; assert(b.hp < hp && p.cz.stars === 2, '沒打到 ' + b.hp + ' 星 ' + p.cz.stars); run(r, sec(L.sheath + 1)); assert(!p.cz.armed, '沒收回去');
  });
  await test('會傷人、控制人的技能算犯規，自己用的不算；每個角色都分得出來', () => {
    const f = (c, n) => isHarmful(CH.get(c).allSkills.find((k) => k && k.name === n)); assert(f('vampire', '永恆血夜') && f('wolf', '恐嚇') && f('sovereign', '繭中謁見') && f('lich', '古老的窸窣') && f('banshee', '沉默的旋律') && f('carrion', '莊嚴儀式'), '漏了'); assert(!f('vampire', '體液循環') && !f('lich', '空間巫術') && !f('skinwalker', '學舌') && !f('conductor', 'Adagio Cantabile'), '多算');
    const r = mkRoom(), p = join(r, 'a', 'lich', 2); run(r, 3); quiet(r); put(r, p, on(0, 70, 80)); run(r, 2); p.in.bits = IN.SKILL; run(r, 3); p.in.bits = 0; assert(p.cz.stars === 1, '技能沒算 ' + p.cz.stars);
  });
  await test('打傷人 2 顆星、打倒人 3 顆；一直打會往上加，最多 5 顆', () => { const r = mkRoom(), p = join(r, 'a', 'wendigo'), b = join(r, 'b'); run(r, 3); quiet(r); put(r, p, on(0, 70, 80)); put(r, b, on(0, 72, 80)); run(r, 2); r.damage(b, p, 5, { kind: 'melee', w: p.w, dir: 0, x: b.x, y: b.y }); assert(p.cz.stars === 2, p.cz.stars); r.damage(b, p, 999, { kind: 'melee', w: p.w, dir: 0, x: b.x, y: b.y }); assert(p.cz.stars === 3 && !b.alive && b.cz.stars === 0, p.cz.stars); for (let i = 0; i < 5; i++) { run(r, sec(L.again) + 2); r.casino.law.crime(p, 'hurt'); } assert(p.cz.stars === 5, p.cz.stars); });
  await test('沒有被看到，每 15 秒少一顆；二十一點區有監視器，躲在裡面不會降；換裝就認不出來', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', 2); run(r, 3); quiet(r); put(r, p, on(0, 70, 80)); run(r, 2); r.casino.law.crime(p, 'hurt'); run(r, sec(L.calm) - 5); assert(p.cz.stars === 2, '太早'); run(r, 10); assert(p.cz.stars === 1, '沒降'); run(r, sec(L.calm) + 2); assert(p.cz.stars === 0 && p.cv.s === undefined, '沒降完'); r.casino.law.crime(p, 'draw'); run(r, sec(L.calm) * 2, () => { const N = require('../shared/nook.js'), c = N.cams(r.time).find((q) => !q.dead); put(r, p, { x: c.x + Math.cos(c.a) * 60, y: c.y + Math.sin(c.a) * 60 }); }); assert(p.cz.stars === 1, '監視器沒用');      /* V0.58：監視器會轉，跟著鏡頭前面走 */ p.cz.dg = r.time + 90; run(r, sec(L.calm) + 2); assert(p.cz.stars === 0, '換裝還被監視器認出來');
  });

  group('警衛');
  await test('警衛在崗位上，名單裡算電腦、不佔人數；巡邏的會走動（不會卡在大樓梯的絨繩後面）、不離開自己那一區；沒有人的樓層不動腦', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', 5); run(r, 3); const G = r.casino.law.guards; assert(G.length === POSTS.length + 12 && r.size === 1, G.length + ' ' + r.size); put(r, p, on(0, 75, 80)); const walk = G.filter((g) => g.post < 0 && g.area === 'hall')[0], pts = new Set(), far = G.filter((g) => g.f === 3 && g.post < 0)[0], fx = far.z.x; run(r, sec(40), (i) => { if (i % 30 === 0) pts.add(Math.round(walk.z.x / 24) + ',' + Math.round(walk.z.y / 24)); assert([-6, 0, 6].some((k) => (C.areaAt(walk.z.x + k, walk.z.y) || {}).id === 'hall' || (C.areaAt(walk.z.x, walk.z.y + k) || {}).id === 'hall'), '走出大廳 ' + JSON.stringify([walk.z.x, walk.z.y])); }); assert(pts.size > 6, '沒有走動 ' + pts.size); assert(far.z.x === fx, '沒人的地方還在走'); for (const g of G) if (g.post >= 0) assert(Math.hypot(g.z.x - g.home.x, g.z.y - g.home.y) < 9, C.npcs[g.post].name + ' 離開崗位');
  });
  await test('看到通緝的人會追、抓到；付罰金就放走、星星清掉；放走之後幾秒內不再抓', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', 2); run(r, 3); put(r, p, on(0, 70, 78)); const g0 = r.casino.law.guards.find((q) => q.area === 'hall' && q.post < 0); g0.z.x = p.x + 110; g0.z.y = p.y; g0.z.aim = Math.PI; g0.wait = r.time + 2; run(r, 2); r.casino.law.crime(p, 'hurt'); const n = run(r, sec(12), () => !p.cz.held); assert(p.cz.held, '12 秒沒抓到'); assert(got(p, 'cb').length === 1 && p.cz.held.fine === 40 && p.cv.h[1] === 40, JSON.stringify(p.cv.h)); const x = p.x; p.in.bits = IN.LEFT | IN.FIRE; run(r, 10); assert(p.x === x && !p.swing, '被抓著還能動'); p.in.bits = 0; r.casino.onMessage(p, ['fine', 1]); run(r, 2); assert(!p.cz.held && p.cz.chips === 60 && p.cz.stars === 0 && got(p, 'cy', (e) => e[2] === 1 && e[3] === 40).length === 1, '罰金'); run(r, sec(3)); assert(!p.cz.held, '又被抓'); console.log('    ' + (n / 30).toFixed(1) + ' 秒抓到');
  });
  await test('找路：每一層樓都連在一起（只有金庫裡面隔開），賭桌的位子全部走得到；從酒吧追進二十一點區抓得到人', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', 2); run(r, 3); const w = navOf(r.map), seen = new Set(), cut = []; const at = (x, y) => Math.floor(y / T) * C.W + Math.floor(x / T);
    for (let i = 0; i < w.length; i++) { if (!w[i] || seen.has(i)) continue; const x = (i % C.W + 0.5) * T, y = (Math.floor(i / C.W) + 0.5) * T, d = spread(w, x, y, 60000); for (let j = 0; j < d.length; j++) if (d[j]) seen.add(j); cut.push(C.floorAt(x, y).i + ':' + (C.areaAt(x, y) || {}).id); } assert(cut.length === C.floors.length + 1 && cut.some((q) => q === '3:inner'), '隔開的地方 ' + cut.join(' '));
    const f0 = spread(w, C.front[0].x, C.front[0].y, 60000); for (const t of C.tables) if (t.f === 0 && t.game !== 'race') for (const s of t.seats) assert(f0[at(s.x, s.y)] || f0[at(s.x + 8, s.y)] || f0[at(s.x - 8, s.y)] || f0[at(s.x, s.y + 8)] || f0[at(s.x, s.y - 8)], t.game + ' 有位子走不到');
    const g0 = r.casino.law.guards.find((q) => q.post < 0 && q.f === 0); for (const g of r.casino.law.guards) if (g !== g0) { g.z.x = on(3, 2, 2).x; g.z.y = on(3, 2, 2).y; } put(r, p, on(0, 118.5, 57)); g0.z.x = on(0, 118.5, 67).x; g0.z.y = on(0, 118.5, 67).y; g0.z.aim = -Math.PI / 2; g0.wait = 0; run(r, 1); r.casino.law.crime(p, 'hurt'); r.casino.law.alert(g0, p); const n = run(r, sec(12), () => !p.cz.held); assert(p.cz.held, '12 秒追不進去：警衛在 ' + (C.areaAt(g0.z.x, g0.z.y) || {}).id + ' ' + g0.mode); console.log('    ' + (n / 30).toFixed(1) + ' 秒追進去抓到');
  });
  await test('一直衝刺跑得贏一個警衛；走路跑不掉', () => {
    const chase = (bits) => { const r = mkRoom(), p = join(r, 'a', 'vampire', 2); run(r, 3); quiet(r); r.casino.law.frozen = false; const g = r.casino.law.guards[0]; put(r, p, on(0, 60, 100)); g.z.x = on(0, 57, 100).x; g.z.y = on(0, 57, 100).y; g.home = { x: g.z.x, y: g.z.y, dir: 0 }; g.f = 0; r.casino.law.crime(p, 'hurt'); p.in.bits = bits; r.casino.law.alert(g, p); run(r, sec(9), () => !p.cz.held); return !!p.cz.held; }; assert(chase(IN.RIGHT) === true, '走路也跑得掉'); assert(chase(IN.RIGHT | IN.SPRINT) === false, '衝刺還是被抓');
  });
  await test('不選就自動決定：付得起付罰金，付不起進小黑屋；關一分鐘放回大廳；裡面不能用武器和技能，門打不開', () => {
    const r = mkRoom(), p = join(r, 'a', 'wendigo', 2), q = join(r, 'b', 'vampire', 2); run(r, 3); quiet(r); for (const [a, c] of [[p, 5], [q, 100]]) { put(r, a, on(0, a === p ? 66 : 84, 80)); a.cz.chips = c; r.casino.law.crime(a, 'hurt'); r.casino.law.arrest(a, r.casino.law.guards[0]); } run(r, sec(L.choose) + 2); assert(!q.cz.held && q.cz.chips === 60 && !q.cz.jail, '付得起沒付'); assert(p.cz.jail && /^cell/.test(area(p)) && p.cz.chips === 5 && p.cv.j, '沒進小黑屋 ' + area(p));
    p.in.bits = IN.FIRE | IN.SKILL | IN.UP; run(r, sec(2)); assert(!p.swing && p.cz.stars === 0 && /^cell/.test(area(p)), '在裡面動手或走出去了 ' + area(p)); p.in.bits = 0; run(r, sec(L.jail) - sec(2) - 20); assert(p.cz.jail, '太早放'); run(r, 30); assert(!p.cz.jail && area(p) === 'hall', '沒放出來 ' + area(p));
  });
  await test('挖開鬆動的磚鑽得出去：要挖 16 下、按太快不算，後面是上一個人挖到一半的洞（再 5 下，V0.58）；鑽出去變 2 顆星，走得回地面層', () => {
    const r = mkRoom(), p = join(r, 'a'); run(r, 3); quiet(r); r.casino.law.crime(p, 'draw'); put(r, p, on(0, 70, 80)); run(r, 2); r.casino.law.crime(p, 'hurt'); r.casino.law.arrest(p, r.casino.law.guards[0]); r.casino.onMessage(p, ['fine', 0]); run(r, 3); assert(p.cz.jail, '沒進去'); const d = C.doors.find((q) => q.kind === 'brick' && q.a === p.cz.jail.cell), b = d.leafBox; put(r, p, { x: b.x + b.w / 2, y: b.y - 12 }); run(r, 2); assert((C.useAt(p.x, p.y) || {}).kind === 'brick', '搆不到'); for (let i = 0; i < 10; i++) r.onUse(p); assert(p.cz.jail.dig === 1, '連點 ' + p.cz.jail.dig); run(r, sec(L.dig * (L.digEvery + 0.1)), (i) => { if (i % 15 === 0) r.onUse(p); }); assert(!r.map.door(d.id).open, '還有一半的洞'); run(r, sec(5 * (L.digEvery + 0.1)), (i) => { if (i % 15 === 0) r.onUse(p); }); assert(r.map.door(d.id).open, '磚沒開 ' + (p.cz.jail && p.cz.jail.dig)); p.in.bits = IN.DOWN; run(r, sec(1.2)); p.in.bits = 0; assert(area(p) === 'pipes' && !p.cz.jail && p.cz.stars === 2, area(p) + ' ' + p.cz.stars);
  });
  await test('等級不夠混進去被看到：警衛走過來請出去，不算通緝；員工區被看到算犯規', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', 0); run(r, 3); const g = r.casino.law.guards.find((q) => q.area === 'coin'); put(r, p, on(0, 30.6, 62.6)); g.z.x = on(0, 36.6, 62.6).x; g.z.y = on(0, 36.6, 62.6).y; g.z.aim = Math.PI; g.wait = r.time + 3; run(r, sec(12), () => area(p) === 'coin'); assert(area(p) === 'hall' || area(p) === 'yard', '沒請出去 ' + area(p) + ' ' + g.mode); assert(got(p, 'cu').length >= 1 && got(p, 'cf', (e) => e[2] === 7).length === 1 && p.cz.stars === 0, '算成通緝了');
    p.cz.grace = 0; const h = r.casino.law.guards.find((q) => q.area === 'hallB'); h.z.x = on(3, 20, 17.5).x; h.z.y = on(3, 20, 17.5).y; h.z.aim = 0; h.wait = r.time + 3; put(r, p, on(3, 23, 17.5)); run(r, sec(4), () => !p.cz.stars && !p.cz.held); assert(p.cz.stars >= 1 || p.cz.held, '員工區沒事');
  });
  await test('打倒看門的警衛：3 顆星、那道門一直開著，等級不夠也進得去；25 秒後有人接班、門恢復', () => {
    const r = mkRoom(), p = join(r, 'a', 'wendigo', 0); run(r, 3); const g = r.casino.law.guards.find((q) => q.door && q.door.id === 'coinE'); assert(g, '硬幣廳的門沒有人守'); quiet(r); g.z.x = g.home.x; g.z.y = g.home.y; put(r, p, { x: g.home.x + 20, y: g.home.y }); run(r, 2); r.damage(g.z, p, 999, { kind: 'melee', w: p.w, dir: 0, x: g.z.x, y: g.z.y }); run(r, 4); assert(!g.z.alive && p.cz.stars === 3 && r.map.door('coinE').open, '門沒開 ' + p.cz.stars); const b = g.door.leafBox; put(r, p, { x: b.x + b.w + 14, y: b.y + b.h / 2 }); p.in.bits = IN.LEFT; run(r, sec(1)); p.in.bits = 0; assert(area(p) === 'coin', '進不去 ' + area(p)); put(r, p, on(0, 75, 100)); run(r, sec(L.back) + 4); assert(g.z.alive && !r.map.door('coinE').open, '沒有恢復');
  });
  await test('換裝：15 籌碼、有警衛看著不能換；換了之後警衛走過身邊也不抓，拔武器就露餡', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', 2), pick = () => { r.onUse(p); run(r, 1); assert(got(p, 'GQ').length, '沒有打開選單'); r.casino.onMessage(p, ['m', 0, 0]); }; run(r, 3); quiet(r); put(r, p, on(0, 91.4, 81.5)); run(r, 2); r.casino.law.crime(p, 'hurt'); pick(); run(r, 2); assert(!p.cz.dg && got(p, 'cx', (e) => e[2] === 3).length === 1, '被看著還能換'); run(r, sec(1.5)); pick(); run(r, 2); assert(p.cz.dg && p.cz.chips === 85 && p.cv.g === L.dressed && p.cv.w.some((q) => q[0] === p.id && q[1] & 16), '沒換'); r.casino.law.frozen = false; put(r, p, on(0, 75, 60)); const g = r.casino.law.guards.find((q) => q.area === 'hall' && q.post < 0); g.z.x = p.x + 80; g.z.y = p.y; g.z.aim = Math.PI; g.wait = r.time + 5; run(r, sec(3)); assert(!p.cz.held && g.mode === 'calm', '認出來了 ' + g.mode); p.in.bits = IN.FIRE; run(r, 3); p.in.bits = 0; assert(!p.cz.dg, '拔武器沒有露餡');
  });

  group('保存');
  await test('會員等級存進資料庫：下一次進場還在；會升也會降，最高淨賺只會往上；寫入照先後，比較舊的蓋不掉新的', () => {
    const s = new Store({ file: ':memory:' }), u = s.hello(null, null, '甲'); assert(s.version === 12 && s.casinoOf(u.id).level === 0, '結構 ' + s.version); s.casinoSave(u.id, { level: 3, credit: 1600, best: 230, total: 230 }); s.casinoSave(u.id, { level: 2, credit: 900, debt: 40, best: 100, total: -30, grudge: 1 }); let d = s.casinoOf(u.id); assert(d.level === 2 && d.credit === 900 && d.debt === 40 && d.best === 230 && d.total === -30 && d.grudge === 1, JSON.stringify(d)); s.db.prepare('UPDATE casino_members SET rev = ? WHERE player_id = ?').run(Date.now() + 1e9, u.id); s.casinoSave(u.id, { level: 1, credit: 0, best: 1, total: 0 }); d = s.casinoOf(u.id); assert(d.level === 2 && d.credit === 900, '舊的蓋掉新的 ' + JSON.stringify(d)); s.close(); const r = mkRoom(), p = join(r, 'a', 'vampire', undefined, false); r.casino.member(p, d); run(r, 3); assert(p.cz.lv === 2 && p.cz.credit === 900 && p.cz.chips === 200 && p.cv.b[0] === 230, JSON.stringify(p.cv));
  });
  await test('單機：註冊過的等級存在瀏覽器，下一場還在', () => {
    const box = {}; global.localStorage = { getItem: (k) => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = String(v); } }; try { const go = () => { const S = new LocalServer({ bots: 0, defer: (f) => f(), onError: (e) => { throw e; } }), s = S.socket(); S.attach(s); S.handle(s, 'join', [{ name: 'a', mode: 'casino', tk: 'x', solo: { bots: 0 } }], () => {}); return [S, [...S.room.players.values()].find((p) => !p.zb)]; }; const [S, p] = go(); for (let i = 0; i < 3; i++) S.room.step(); const q = on(0, 58.6, 81.5); p.x = q.x; p.y = q.y; S.room.onUse(p); assert(p.cz.lv === 1, '沒註冊'); const [, p2] = go(); assert(p2.cz.lv === 1 && p2.cz.chips === 200, '沒存到 ' + JSON.stringify(box)); } finally { delete global.localStorage; }
  });
  await test('30 個人加全部警衛、一半的人被通緝：一刻花不到 14 毫秒', () => {
    const r = mkRoom(), l = []; for (let i = 0; i < 30; i++) l.push(join(r, 'p' + i, ['vampire', 'lich', 'wendigo', 'goliath'][i % 4], 11)); run(r, 3); l.forEach((p, i) => put(r, p, on(0, 60 + i % 10 * 3, 64 + Math.floor(i / 10) * 8))); run(r, 2); l.forEach((p, i) => { if (i & 1) r.casino.law.crime(p, 'hurt'); }); let bytes = 0; const t0 = process.hrtime.bigint(), N = 300; run(r, N, (i) => { if (i % 15 === 0) l.forEach((p, j) => { p.in.bits = [IN.LEFT, IN.UP, IN.RIGHT, IN.DOWN, 0][(i / 15 + j) % 5] | IN.SPRINT; }); bytes += JSON.stringify(l[0].snap).length; }); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N; console.log('    一刻 ' + ms.toFixed(2) + ' ms，每一包 ' + (bytes / N / 1024).toFixed(2) + ' KB'); assert(ms < 14, ms);
  });
  finish();
})();
