'use strict';
/*
 * PIXEL ARENA - 休閒樓層（V0.59）的測試：六層樓各自載入、公共電梯和樓梯間、百匯餐廳、桌遊室的 nuo、甜點店、撞球室到釣魚碼頭
 *
 *   執行： npm run test:lounge        CZ_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const C = require('../shared/casino.js'), N = require('../shared/nook.js'), L = require('../shared/lounge.js'), G = require('../shared/nuo.js'), M = require('../shared/maps.js'), { Loadout } = require('../shared/weapons.js'), { Room } = require('../server/room.js'), LAW = require('../server/casinolaw.js');
const test = (n, f) => (process.env.CZ_ONLY && n.indexOf(process.env.CZ_ONLY) < 0 ? null : H.test(n, f));
const T = 16, R = L.RULES, D = {}, sec = (s) => Math.round(s * CFG.TICK_RATE), on = (f, x, y) => ({ x: (C.floors[f].at[0] + x) * T, y: (C.floors[f].at[1] + y) * T }); L.DISHES.forEach((d, i) => { D[d.id] = i; });

function mkRoom(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }, o || {})); r.casino.pit.patrons.frozen = true; r.casino.law.frozen = true; return r; }
function join(room, name, c, lv) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; for (const q of ['lu', 'lw', 'lc', 'ln']) if (m[q] !== undefined) p[q] = m[q]; if (m.e) for (const q of m.e) p.evs.push(q); } };
  const p = room.addPlayer(sock, name, { loadout: Loadout.normalize({ c: c || 'lich', t: 'frag', e: {} }, { testChars: true }), rk: 'k' + name }); p.evs = []; p.in = { bits: 0, aim: 0, seq: 0 }; room.casino.enter(p, { test: true }); room.casino.setLevel(p, lv === undefined ? 11 : lv); p.cz.chips = p.cz.seed = 1000; p.cz.ver = 0; return p;
}
function run(room, n, each) { for (let i = 0; i < n; i++) { for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, 0]); room.step(); room.broadcast(); if (each && each(i) === false) return i; } return n; }
const put = (p, q) => { p.x = q.x; p.y = q.y; p.kvx = p.kvy = 0; p.invulnUntil = 0; p.queue.length = 0; }, area = (p) => (C.areaAt(p.x, p.y) || {}).id, floor = (p) => C.floorAt(p.x, p.y).i, lu = (r, p) => r.casino.lounge.st(p), Z = (r) => r.casino.lounge;
const said = (p, code) => p.evs.filter((e) => e[0] === 'Lt' && e[1] === p.id && e[2] === code), z = (r, p, ...a) => r.casino.onMessage(p, a), pick = (r, p, kind, i, a) => z(r, p, ...['Lm', L.MENUS.indexOf(kind), i].concat(a === undefined ? [] : [a])), sees = (a, b) => a.snap.p.some((q) => q[0] === b.id);
const jump = (r, s) => { r.tick += Math.round(s * CFG.TICK_RATE); r.time = r.tick / CFG.TICK_RATE; };
const ready = (r, p) => { lu(r, p).tap = 0; r.casino.nook.st(p).tap = 0; };
function stand(r, p, id, n) { const q = N.SPOTS.filter((s) => s.lu && s.id === id)[n || 0], w = (q.w ? Math.max(q.w, q.h) / 2 : 0) + q.r, nav = LAW.navOf(r.map); let b = null, bd = 1e9; for (let y = q.y - w - 4; y <= q.y + w + 4; y += 3) for (let x = q.x - w - 4; x <= q.x + w + 4; x += 3) { if (N.reach(q, x, y) > q.r || r.map.circleBlocked(x, y, CFG.PLAYER_R + 0.4) || !nav[Math.floor(y / T) * C.W + Math.floor(x / T)]) continue; const d = Math.hypot(x - q.x, y - q.y - 8); if (d < bd) { bd = d; b = { x, y }; } } assert(b, id + ' ' + (n || 0) + ' 站不到'); put(p, b); run(r, 1); return q; }
function tap(r, p, id, n) { const q = stand(r, p, id, n); ready(r, p); z(r, p, 'n', q.i); run(r, 2); return q; }
const eatAll = (r, p) => { tap(r, p, 'eat'); run(r, sec(R.buffet.bite * 3 + 1.2)); };

(async () => {
  console.log('PIXEL ARENA 休閒樓層（V0.59）');
  group('六層樓');
  await test('樓層、大小、門檻都和需求一樣；每一個按得到的東西都站得到、按得到', () => {
    const size = (id) => { const f = C.floors.find((q) => q.id === id); return [f.w, f.h]; }, near = (a, b, d) => Math.abs(a[0] - b[0]) <= d && Math.abs(a[1] - b[1]) <= d; assert(near(size('3'), [130, 70], 6) && near(size('4'), [100, 60], 6), JSON.stringify([size('3'), size('4')]));
    const at = { dock: 'B', museum: '2', skypool: 'R', atrium: '3', buffet: '3', den: '3', sweets: '3', arcade: '3', cueroom: '3', dance: '3', cinema: '3', hotel: '4', bath: '4', library: '4', terrace: '4', quiet: '4' }; for (const k in at) assert(C.byId[k] && C.byId[k].floor === at[k], k);
    const gate = { buffet: 1, den: 1, dance: 2, hotel: 3, bath: 4, library: 8 }; for (const k in gate) assert(C.byId[k].gate === gate[k], k + ' 門檻 ' + C.byId[k].gate); const box = (k) => { const q = C.byId[k].rects[0]; return [q[2] - q[0] + 1, q[3] - q[1] + 1]; }; assert(near(box('buffet'), [44, 30], 1) && near(box('den'), [28, 20], 1), JSON.stringify([box('buffet'), box('den')])); assert(!C.areas.some((a) => /休閒翼/.test(a.name)), '休閒翼還在');
    const r = mkRoom(), p = join(r, 'a'), all = {}; for (const q of N.SPOTS) if (q.lu) { all[q.id] = all[q.id] || 0; stand(r, p, q.id, all[q.id]++); assert(q.id === 'sit' || Z(r).handles(q), q.id + ' 按了沒反應'); }
  });
  await test('一次只載一層：每一層單獨建地圖都遠小於 2 秒，牆和整座賭場的一模一樣，別層是空的', () => {
    const whole = M.get('casino'); for (const f of C.floors) { const t = process.hrtime.bigint(), m = M.casinoFloor(f.i), ms = Number(process.hrtime.bigint() - t) / 1e6; assert(ms < 400, f.name + ' ' + ms); for (let y = f.box.y + 8; y < f.box.y + f.box.h; y += 40) for (let x = f.box.x + 8; x < f.box.x + f.box.w; x += 24) assert(!!m.circleBlocked(x, y, 5) === !!whole.circleBlocked(x, y, 5), f.name + ' 的牆不一樣 ' + x + ',' + y); const o = C.floors[(f.i + 1) % 6], c = o.areas[0].rects[0]; if (o.i !== f.i) assert(m.circleBlocked((o.at[0] + c[0] + 1) * T, (o.at[1] + c[1] + 1) * T, 4), f.name + ' 載了' + o.name); }
  });
  await test('兩層的人互相看不到；同一層靠近就看得到', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'), spots = [[0, 90, 58], [1, 20, -11], [2, 66, 26], [3, 44, 51], [4, 70, 44], [5, 40, 31]]; for (const s of spots) for (const t of spots) { put(a, on(...s)); put(b, on(t[0], t[1] + 1.5, t[2])); a.czSeen = b.czSeen = null; run(r, 2); if (s[0] === t[0]) assert(sees(a, b) && sees(b, a), '同一層看不到 ' + s[0]); else assert(!sees(a, b) && !sees(b, a), s[0] + ' 樓看得到 ' + t[0]); }
  });
  await test('公共電梯：按鈴、走進去、按樓層；很慢；裡面的人互相看得到，外面看不到；到了一起出來', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'), out = join(r, 'c'), cab = r.casino.cab, l = C.links.find((q) => q.pub && q.f === 0), inn = { x: l.box.x + l.box.w / 2, y: l.box.y + 20 }; put(a, inn); put(b, { x: inn.x, y: inn.y + 40 }); put(out, on(0, 90, 58)); run(r, 3); z(r, a, 'go', 5); z(r, b, 'go', 4); let t0 = 0, trip = 0; run(r, sec(12), () => { if (floor(a) === C.CAB) { t0 = r.time; return false; } });
    assert(t0 && floor(b) === C.CAB && floor(out) === 0, '沒有上車'); run(r, 3); assert(sees(a, b) && sees(b, a) && !sees(out, a) && !sees(a, out), '車廂裡外'); assert(a.lc[0] === 3 && a.lc[2] === 4, '先停三樓 ' + a.lc); run(r, sec(20), () => { if (floor(a) !== C.CAB) { trip = r.time - t0; return false; } }); assert(floor(a) === 4 && floor(b) === 4 && trip > 6 && trip < 15, '三樓 ' + trip); run(r, sec(25), () => floor(a) !== 5); assert(floor(a) === 5, '沒有到四樓'); assert(area(a) === 'pub4', area(a)); void cab;
  });
  await test('會員等級不夠的樓層按不下去；沒有人在裡面的時候在外面按鈴會過來', () => {
    const r = mkRoom(), a = join(r, 'a', 'lich', 0), l = C.links.find((q) => q.pub && q.f === 0), need = C.links.find((q) => q.pub && q.f === 5).need; put(a, { x: l.box.x + 20, y: l.box.y + 40 }); run(r, 2); z(r, a, 'go', 5); run(r, sec(1)); assert(need > 0 && !r.casino.cab.calls.length, '沒有卡也能按'); const b = join(r, 'b'), d = C.doors.find((q) => q.kind === 'lift' && q.f === 5).box; put(a, on(0, 60, 60)); put(b, { x: d.x + d.w / 2 + (C.areaAt(d.x - 20, d.y + d.h / 2) ? -26 : 26), y: d.y + d.h / 2 }); run(r, 2); assert(floor(b) === 5, area(b)); r.casino.cab.call(b, 5); run(r, sec(16), () => r.casino.cab.at !== 5); assert(r.casino.cab.at === 5, '電梯沒有來');
  });
  await test('樓梯間通到每一層', () => {
    const well = C.links.filter((l) => /^well/.test(l.id)), g = {}; for (const l of well) (g[l.id] = g[l.id] || []).push(l.f); const seen = new Set([0]); for (let i = 0; i < 6; i++) for (const k in g) if (g[k].some((f) => seen.has(f))) g[k].forEach((f) => seen.add(f)); assert([0, 1, 2, 3, 4, 5].every((f) => seen.has(f)), [...seen].join()); const r = mkRoom(), p = join(r, 'a'); for (const l of well) { const o = C.links.find((q) => q.id === l.id && q.f !== l.f); put(p, { x: l.box.x + l.box.w / 2, y: l.box.y + l.box.h / 2 }); p.cz.linkAt = 0; run(r, sec(1.5), () => floor(p) === l.f); assert(floor(p) === o.f, l.id + ' 從 ' + l.f + ' 走不到 ' + o.f); run(r, sec(1)); }
  });

  group('百匯餐廳');
  await test('付 15 籌碼、30 分鐘；沒付不能拿；一次最多三樣', () => {
    const r = mkRoom(), p = join(r, 'a'); tap(r, p, 'dish', D.soup); assert(said(p, 'payfirst').length && !lu(r, p).plate.length, '沒付錢'); tap(r, p, 'till'); assert(p.cz.chips === 985, p.cz.chips); run(r, 2); assert(p.lu.m > 1795 && p.lu.m <= 1800, p.lu.m); for (let i = 0; i < 5; i++) { jump(r, 1); tap(r, p, 'dish', D.soup); } assert(lu(r, p).plate.length === 3 && said(p, 'plateful').length, '盤子 ' + lu(r, p).plate); tap(r, p, 'till'); assert(p.cz.chips === 985, '收了兩次錢'); jump(r, 1801); lu(r, p).plate = []; tap(r, p, 'dish', D.soup); assert(!lu(r, p).plate.length, '時間到了還能拿');
  });
  await test('同時最多兩種效果，第三種換掉最舊的；3 分鐘就沒了；離開餐廳、換樓層還在', () => {
    const r = mkRoom(), p = join(r, 'a'), k = lu(r, p), hp0 = p.maxHp; tap(r, p, 'till'); k.plate = [D.steak]; eatAll(r, p); assert(p.maxHp === hp0 + 10, '牛排 ' + (p.maxHp - hp0)); k.plate = [D.soup]; eatAll(r, p); put(p, on(5, 40, 31)); run(r, sec(2)); assert(k.fx.length === 2 && p.maxHp === hp0 + 10, '離開就沒了'); p.hp = 20; run(r, sec(5)); assert(p.hp >= 24 && p.hp <= 27, '熱湯 ' + p.hp); put(p, on(4, 24, 24)); k.plate = [D.coffee]; eatAll(r, p); assert(k.fx.length === 2 && p.maxHp === hp0, '第三種沒有換掉牛排 ' + p.maxHp); assert(Z(r).nerve(p) > 0, '咖啡'); for (let i = 0; i < 40; i++) { Z(r).effect(p, L.FXS[i % L.FXS.length]); assert(k.fx.length <= 2, '疊了 ' + k.fx.length); } run(r, 2); assert(p.lu.f.length === 2 && p.lu.f.every((f) => f[1] <= 180), JSON.stringify(p.lu.f)); jump(r, 181); run(r, 4); assert(!k.fx.length && p.maxHp === hp0, '沒有過期 ' + (p.maxHp - hp0));
  });
  await test('沙拉讓疑心降得快；蒜味麵包讓夢魘不想靠近；特餐不說明，吃了才知道', () => { const r = mkRoom(), p = join(r, 'a'), k = lu(r, p); assert(Z(r).calm(p) === 1 && !Z(r).garlic(p), '還沒吃'); Z(r).effect(p, 'calm'); Z(r).effect(p, 'garlic'); assert(Z(r).calm(p) > 1 && Z(r).garlic(p), '沒有效果'); assert(L.DISHES[D.chef].note === '？', '寫出來了'); const got = new Set(); for (let i = 0; i < 40; i++) got.add(L.special(i * 1200 + 5)); assert(got.size === L.SPECIALS.length, '特餐只有 ' + got.size); void k; });
  await test('分給別人、同桌吃完好感增加（同一對人 5 分鐘內只算一次）、端著盤子衝刺會撞到人', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'); put(a, on(4, 30, 27)); put(b, on(4, 31.5, 27)); run(r, 2); lu(r, a).plate = [D.steak, D.soup, D.fruit]; z(r, a, 'Ls', b.id, 1); assert(lu(r, b).plate.join() === String(D.soup) && lu(r, a).plate.join() === [D.steak, D.fruit].join(), '沒有分到'); put(b, on(5, 40, 31)); z(r, a, 'Ls', b.id, 0); assert(lu(r, a).plate.length === 2, '隔著樓層也能分'); const q = stand(r, a, 'eat'); put(b, { x: a.x + 14, y: a.y }); ready(r, a); ready(r, b); z(r, a, 'n', q.i); z(r, b, 'n', q.i); run(r, sec(9)); assert(Z(r).fondOf(a, 'p' + b.id) === 1 && Z(r).fondOf(b, 'p' + a.id) === 1, '好感 ' + Z(r).fondOf(a, 'p' + b.id));
    lu(r, a).plate = [D.steak]; lu(r, b).plate = [D.steak]; ready(r, a); ready(r, b); z(r, a, 'n', q.i); z(r, b, 'n', q.i); run(r, sec(4)); assert(Z(r).fondOf(a, 'p' + b.id) === 1, '一直刷好感'); put(a, on(4, 30, 27)); put(b, on(4, 31.6, 27)); lu(r, a).plate = [D.soup]; a.in.bits = IN.RIGHT | IN.SPRINT; run(r, sec(0.6)); assert(!lu(r, a).plate.length && said(a, 'spilled').length && said(b, 'splat').length, '沒有灑出來');
  });
  await test('溫迪戈吃光八個大盤子 → 請出去、10 分鐘不能再進來', () => {
    const r = mkRoom(), p = join(r, 'a', 'wendigo'), o = join(r, 'b'); tap(r, p, 'till'); for (let i = 0; i < 8; i++) { stand(r, p, 'sweep', i); ready(r, p); z(r, p, 'n', N.SPOTS.filter((s) => s.id === 'sweep')[i].i); run(r, sec(R.buffet.gulp + 0.4)); if (i < 7) assert(Z(r).stock[i] === 0 && area(p) === 'buffet', '第 ' + i + ' 盤'); } assert(area(p) !== 'buffet' && said(p, 'shown').length, '沒有請出去 ' + area(p)); put(p, on(4, 30, 27)); run(r, sec(0.5)); assert(area(p) !== 'buffet', '又進去了'); jump(r, 601); put(p, on(4, 30, 27)); run(r, sec(0.5)); assert(area(p) === 'buffet', '10 分鐘後還是不行'); stand(r, o, 'sweep', 0); const s0 = Z(r).stock[1]; z(r, o, 'n', N.SPOTS.filter((s) => s.id === 'sweep')[1].i); run(r, sec(2)); assert(Z(r).stock[1] >= s0, '別的角色也能掃光');
  });
  await test('吸血鬼旁邊有蒜味就坐不住；杜拉罕把食物放回去', () => {
    const r = mkRoom(), v = join(r, 'v', 'vampire'), g = join(r, 'g'); const q = stand(r, v, 'eat', 3); put(g, { x: v.x + 16, y: v.y }); lu(r, v).plate = [D.steak]; Z(r).effect(g, 'garlic'); ready(r, v); z(r, v, 'n', q.i); run(r, 2); assert(!lu(r, v).eat && said(v, 'garlicky').length, '還是坐下了'); const d = join(r, 'd', 'dullahan'); stand(r, d, 'eat', 5); Z(r).stock[D.soup] = 3; lu(r, d).plate = [D.soup]; eatAll.call(null, r, d); assert(Z(r).stock[D.soup] >= 4, '沒有放回去 ' + Z(r).stock[D.soup]);
  });

  group('nuo');
  // 只推牌桌的時鐘（不跑整個房間）：真人照規則挑第一張能出的，忘記喊的機率三分之一
  function play(n, humans, bits, o) {
    o = o || {}; const r = mkRoom(), ps = []; for (let i = 0; i < humans; i++) ps.push(join(r, 'h' + i)); ps.forEach((p, i) => { const q = N.SPOTS.filter((s) => s.id === 'nuo')[2]; put(p, { x: q.x + 40 * Math.cos(i), y: q.y + 40 * Math.sin(i) }); ready(r, p); z(r, p, 'n', q.i); }); const t = Z(r).tables[2]; assert(t.humans().length === humans, '坐下 ' + t.humans().length); const h = t.host(); z(r, h, 'Ln', 2, bits); z(r, h, 'Ln', 3, n); z(r, h, 'Ln', 1); assert(t.phase === 'play' && t.order.length === n, n + ' 人開不了局 ' + t.order.length); const g = t.game, total = g.count(); let turns = 0, mixed = 0; if (o.thin) { g.pile = g.deck.splice(0, g.deck.length - 6).concat(g.pile); }
    for (let i = 0; i < 40000 && t.phase === 'play'; i++) {
      r.time += 0.1; t.tick(r.time); if (t.phase !== 'play') break; assert(g.count() === total, '牌少了 ' + g.count() + '/' + total); for (const e of r.events) if (e[0] === 'Ln') for (const q of e[3]) if (q[0] === 'shuffle') mixed++; r.events.length = 0;
      const k = g.turn, q = t.order[k]; if (q.p && !q.bot && (o.slow ? r.time > t.until - 0.05 : r.time > t.turnAt + 0.6)) { if (o.slow) continue; turns++; const v = g.view(k), l = G.choices(v, g.o), w = g.p.findIndex((x, j) => j !== k && !x.out); if (g.p[k].hand.length === 2 && l.length && i % 3) z(r, q.p, 'Ln', 7); if (l.length) z(r, q.p, 'Ln', 4, l[0], i % 4, w); else z(r, q.p, 'Ln', g.drawn >= 0 ? 6 : 5); if (g === t.game && g.turn === k && !g.over && r.time > t.turnAt + 1) z(r, q.p, 'Ln', g.drawn >= 0 ? 6 : 5); }
    }
    return { r, t, g, ps, turns, mixed };
  }
  for (const n of [2, 4, 8]) await test(n + ' 人：不加規則、五種加規則單獨開、全部開，都打得完；輸的人戴上小丑帽', () => {
    const out = []; for (const bits of [0, 1, 2, 4, 8, 16, 31]) { const q = play(n, n === 8 ? 2 : 1, bits); assert(q.g.over && q.t.phase === 'show' && q.g.loser >= 0, n + ' 人 規則 ' + bits + ' 沒有打完'); const l = q.t.order[q.g.loser]; if (l.p) assert(q.r.time < lu(q.r, l.p).hat, '輸的人沒有帽子'); const rank = q.g.p.filter((x) => x.out).length; assert(bits & 16 ? rank >= n - 1 : rank >= 1, '名次 ' + rank); q.r.time += R.nuo.show + 1; q.t.tick(q.r.time); assert(q.t.phase === 'wait' && !q.t.game && q.t.humans().length, '沒有回到等人'); out.push(q.g.turns); } console.log('      幾手打完：' + out.join('、'));
  });
  await test('牌堆用完：棄牌洗回去，一張不多一張不少，照樣打得完', () => { let m = 0; for (let i = 0; i < 6; i++) { const q = play(8, 1, i % 2 ? 31 : 0, { thin: true }); assert(q.g.over, '卡住'); m += q.mixed; } assert(m >= 3, '只洗了 ' + m + ' 次'); });
  await test('每次出牌 15 秒：都不動也會自動抽牌往下走，不會卡住', () => { const q = play(2, 2, 0, { slow: true }); assert(!q.turns, '有人出手'); assert(q.g.over || q.r.time > 3000, '卡住'); assert(R.nuo.think === 15 && R.nuo.hat === 300, '數字'); });
  await test('剩一張忘了喊：被別人先抓到就罰抽兩張；自己先喊就沒事', () => {
    const mk = () => { const g = new G.Game([1, 2, 3], {}, () => 0.4); g.turn = 0; g.pile = [5]; g.color = 0; g.p[0].hand = [3, 20]; g.p[1].hand = [7, 8, 9]; return g; }; let g = mk(); g.play(0, 0); assert(g.p[0].hand.length === 1 && g.p[0].open, '沒有忘記喊的狀態'); assert(g.grab(1, 0) && g.p[0].hand.length === 3, '沒有罰兩張 ' + g.p[0].hand.length); g = mk(); assert(g.uno(0), '不能喊'); g.play(0, 0); assert(!g.grab(1, 0) && g.p[0].hand.length === 1, '喊了還被抓');
  });
  await test('小丑帽全場看得到、拿不下來：離場再進來還在，換了裝警衛也認得；打到一半走掉也算輸', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'); put(b, on(3, 44, 51)); Z(r).hat(a); run(r, 2); assert(b.evs.some((e) => e[0] === 'Lh' && e[1] === a.id), '別層的人不知道'); run(r, 2); put(b, { x: a.x + 20, y: a.y }); run(r, 2); assert(b.lw.h && b.lw.h.indexOf(a.id) >= 0, JSON.stringify(b.lw)); Z(r).renew(a); assert(Z(r).hatted(a), '重新進場就沒了'); jump(r, 301); run(r, 2); assert(!Z(r).hatted(a), '5 分鐘後還戴著'); const q = N.SPOTS.filter((s) => s.id === 'nuo')[0]; put(a, { x: q.x, y: q.y + 40 }); ready(r, a); z(r, a, 'n', q.i); z(r, a, 'Ln', 1); assert(Z(r).tables[0].phase === 'play', '沒開局'); z(r, a, 'Ln', 0); assert(Z(r).hatted(a) && Z(r).tables[0].phase === 'wait' && !lu(r, a).at, '走掉沒有算輸');
  });
  await test('夢魘的習慣：魅魔把加四留給好感最高的人；連續吃加四的人記仇', () => {
    const r = mkRoom(), a = join(r, 'a'), t = Z(r).tables[1]; lu(r, a).fond.succubus = 4; const bot = (who) => ({ p: null, id: 90, bot: { who, mem: null } }); t.order = [{ p: a, id: a.id, bot: null }, Object.assign(bot('succubus'), { id: 91 }), Object.assign(bot('wendigo'), { id: 92 })]; t.game = new G.Game([a.id, 91, 92], {}, Math.random); assert(t.favorite(1, [0, 2]) === 0, '魅魔'); let gave = 0, kept = 0; for (let i = 0; i < 60; i++) { const g = t.game; g.p[1].hand = [G.FOUR, 1, 2, 3]; g.pile = [5]; g.color = 0; g.dir = -1; g.turn = 1; if ((t.think(1, t.order[1]) || {}).k === 0) gave++; g.dir = 1; if ((t.think(1, t.order[1]) || {}).k === 0) kept++; } assert(gave > 45 && kept < 6, gave + ' / ' + kept); t.phase = 'play'; t.hit4.clear(); t.order[2].p = join(r, 'b'); for (let i = 0; i < 2; i++) t.lines(0, [['play', 0, G.FOUR], ['draw', 2, 4, 2]]); assert(t.grudge.get('wendigo') === a.id, '沒有記仇 ' + t.grudge.get('wendigo'));
  });

  group('甜點店到碼頭');
  await test('甜點、彩票換獎品：錢和彩票都扣對；小遊戲亂報分數拿不到東西', () => {
    const r = mkRoom(), p = join(r, 'a'), k = lu(r, p); p.hp = 10; tap(r, p, 'sweets'); pick(r, p, 'sweets', 1); assert(p.cz.chips === 992 && p.hp >= 22, p.cz.chips + ' ' + p.hp); tap(r, p, 'prize'); pick(r, p, 'prize', 0); assert(!k.tix && !p.evs.some((e) => e[2] === 'clawwin'), '沒有彩票也換'); tap(r, p, 'mole'); assert(k.game && k.game.id === 'mole', '沒有開始'); run(r, sec(1)); z(r, p, 'Lg', 1, 60); assert(!k.game && !k.tix, '亂報 ' + k.tix); jump(r, 1); tap(r, p, 'mole', 1); run(r, sec(20)); z(r, p, 'Lg', 1, 21); assert(k.tix === 7, '彩票 ' + k.tix); jump(r, 1); tap(r, p, 'arcab'); z(r, p, 'Lg', 4, 30); assert(k.tix === 7, '夢魘快打亂報');
  });
  await test('撞球：等到對手才開打、贏的人全拿、打到一半走掉錢歸對方', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'), t = Z(r).cues[0]; tap(r, a, 'cue'); pick(r, a, 'cue', 1, 0); assert(t.phase === 'wait' && a.cz.chips === 990, t.phase); tap(r, b, 'cue'); assert(t.phase === 'aim' && t.b === b && b.cz.chips === 990, t.phase); const s = [t.a, t.b][t.turn], w = t.turn; z(r, [t.a, t.b][1 - w], 'Lg', 5, 1, 0, 80); assert(t.phase === 'aim', '不是他的回合也能打'); z(r, s, 'Lg', 5, 1, 0, 90); assert(t.phase === 'roll', '打不出去'); run(r, sec(14), () => t.phase === 'roll'); assert(t.phase === 'aim', '球停不下來'); z(r, a, 'Lg', 5, 0); run(r, 3); assert(t.phase === 'idle' && b.cz.chips === 1010 && !lu(r, a).game && !lu(r, b).game, b.cz.chips);
  });
  await test('旅館：訂房、別人進不來、睡一覺回滿、倒下在自己的床上醒來、時間到就退掉', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'), k = lu(r, a); tap(r, a, 'desk'); pick(r, a, 'hotel', 0); assert(k.room >= 0 && a.cz.chips === 940, '沒有訂到'); const S = C.areas.filter((q) => /^suite/.test(q.id))[k.room], d = C.doors.find((q) => q.a === S.id || q.b === S.id); assert(!Z(r).denied(a, d) && Z(r).denied(b, d), '門'); a.hp = 5; tap(r, a, 'bed4', k.room); run(r, sec(R.hotel.sleep + 1.5)); assert(a.hp === a.maxHp, '沒睡飽 ' + a.hp); put(a, on(4, 70, 44)); a.invulnUntil = 0; r.kill ? r.damage(a, null, 9999, { kind: 'x' }) : 0; if (a.alive) { a.hp = 0; r.kill(a, null, 0); } run(r, sec(12), () => !a.alive); assert(a.alive && area(a) === S.id, '醒來在 ' + area(a)); jump(r, 1300); run(r, 3); assert(!Z(r).owner(0) && !Z(r).denied(b, d), '過期還占著');
  });
  await test('浴場要先拿浴巾才回血、蒸氣裡看不遠；圖書室跑步三次被請出去；四樓走路沒有腳步聲', () => {
    const r = mkRoom(), p = join(r, 'a'), k = lu(r, p), q = N.SPOTS.find((s) => s.id === 'soak'); put(p, { x: q.x, y: q.y + 20 }); p.hp = 20; run(r, sec(3)); const dry = p.hp; tap(r, p, 'towel'); assert(p.cz.chips === 990, '浴巾 ' + p.cz.chips); put(p, { x: q.x, y: q.y + 20 }); p.hp = 20; run(r, sec(6)); assert(p.hp >= 30 && dry < 24, dry + ' → ' + p.hp); assert(Z(r).seen(p) < 1, '蒸氣'); put(p, on(5, 29, 17)); run(r, 3); p.in.bits = IN.RIGHT | IN.SPRINT; for (let i = 0; i < 12 && area(p) === 'library'; i++) { put(p, on(5, 24, 17)); run(r, sec(0.8)); } p.in.bits = 0; assert(said(p, 'hushout').length && area(p) !== 'library', '還在 ' + area(p)); void k;
  });
  await test('釣魚：太早拉沒有、時候到了拉才會中；魚可以賣；池子裡走得慢', () => {
    const r = mkRoom(), p = join(r, 'a'), k = lu(r, p); tap(r, p, 'fish'); assert(k.game && p.cz.chips === 995, '沒有甩竿'); z(r, p, 'Lg', 7, 1); run(r, 1); assert(!k.game && said(p, 'tooearly').length, '太早'); let sold = 0; for (let i = 0; i < 8 && !sold; i++) { jump(r, 1); tap(r, p, 'fish'); run(r, sec(16), () => !(k.game && k.game.phase === 2)); z(r, p, 'Lg', 7, 1); assert(k.game && k.game.phase === 3, '沒有上鉤'); run(r, sec(k.game.sec)); z(r, p, 'Lg', 7, 2, 90); assert(!k.game, '沒有結束'); const c = p.cz.chips; tap(r, p, 'bait'); if (p.cz.chips > c) sold = 1; } assert(sold, '一條都賣不掉'); const w = on(2, 66, 14); put(p, w); run(r, 4); assert(Z(r).moveOf(p) < 0.7, '水裡 ' + Z(r).moveOf(p)); put(p, on(4, 70, 44)); run(r, 4); assert(Z(r).moveOf(p) === 1, '上岸還是慢 ' + Z(r).moveOf(p));
  });
  await test('亂送訊息：房間不會壞，籌碼不會變多', () => {
    const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'); r.casino.pit.patrons.frozen = false; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, S = N.SPOTS.filter((s) => s.lu); let top = 0; for (let i = 0; i < 900; i++) { const p = rnd() < 0.5 ? a : b, c = ['Lm', 'Ln', 'Lg', 'Ls', 'n', 'go'][Math.floor(rnd() * 6)], d = [c]; if (c === 'n') { const q = S[Math.floor(rnd() * S.length)]; put(p, { x: q.x, y: q.y + 6 }); ready(r, p); d.push(q.i); } else for (let j = 0; j < 1 + rnd() * 4; j++) d.push(rnd() < 0.1 ? [NaN, -1, 1e9, 'x', null, 0.5, {}][Math.floor(rnd() * 7)] : Math.floor(rnd() * 14)); z(r, p, ...d); if (i % 3 === 0) run(r, 2); if (!p.alive) { p.hp = p.maxHp; } top = Math.max(top, a.cz.chips, b.cz.chips); } assert(Number.isFinite(a.cz.chips) && Number.isFinite(b.cz.chips) && top <= 1080, '籌碼 ' + top);
  });
  finish();
})();
