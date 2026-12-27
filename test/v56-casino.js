'use strict';
/*
 * PIXEL ARENA - 賭場模式（V0.56）的測試。第 2 批：不耗體力、門禁（每個等級）、混進去、只傳附近的人、進出房間；
 *   第 3 批：四層樓、樓梯、電梯、通風口、從迴廊跳下去、包廂上鎖、員工門沒關好、迴廊和大廳互相看得到、單向玻璃
 *
 * 直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:casino        CZ_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const C = require('../shared/casino.js'), MAPS = require('../shared/maps.js'), MODES = require('../shared/modes.js'), CH = require('../shared/characters.js'), { Loadout } = require('../shared/weapons.js');
const { Room } = require('../server/room.js'), { LocalServer } = require('../server/local.js');
const test = (n, f) => (process.env.CZ_ONLY && n.indexOf(process.env.CZ_ONLY) < 0 ? null : H.test(n, f));
const T = 16, M = MODES.get('casino'), G = C.floors[0], sec = (s) => Math.round(s * CFG.TICK_RATE), on = (fi, x, y) => ({ x: (C.floors[fi].at[0] + x) * T, y: (C.floors[fi].at[1] + y) * T }), at = (x, y) => on(0, x, y), door = (id) => C.doors.find((d) => d.id === id);

function mkRoom(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }, o || {})); r.casino.law.frozen = true; r.casino.pit.patrons.frozen = true; return r; }      // 警衛停住、夢魘賭客不進場（警衛和通緝在 test/v56-law.js）
function join(room, name, c, e, lv) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.cz) { p.czGot = true; p.czSeen = m.cz.d ? m.cz : Object.assign({}, p.czSeen, m.cz, { d: (p.czSeen || {}).d }); } if (m.e) for (const q of m.e) p.evs.push(q); } };
  const p = room.addPlayer(sock, name, { loadout: Loadout.normalize({ c: c || 'vampire', t: 'frag', e: e || {} }, { testChars: true }), rk: 'k' + name });
  if (!p) return null;
  p.evs = []; p.in = { bits: 0, aim: 0, seq: 0 }; room.casino.enter(p, { test: true }); if (lv !== undefined) room.casino.setLevel(p, lv); return p;
}
function run(room, n, each) { for (let i = 0; i < n; i++) { for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, 0]); room.step(); room.broadcast(); if (each && each(i)) return i; } return n; }
const put = (p, q) => { p.x = q.x; p.y = q.y; p.kvx = p.kvy = 0; p.invulnUntil = 0; p.queue.length = 0; };
// 門的兩邊各退 d px 的位置：out = 外面（a）、in = 裡面（b）
function sides(d, k) { const b = d.leafBox, c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, o = (s) => (d.axis === 'y' ? { x: c.x, y: c.y + s * k * d.side } : { x: c.x + s * k * d.side, y: c.y }); return { out: o(-1), in: o(1) }; }
const toward = (d, s) => (d.axis === 'y' ? (d.side * s > 0 ? IN.DOWN : IN.UP) : (d.side * s > 0 ? IN.RIGHT : IN.LEFT));
const crossed = (p, d) => (d.axis === 'y' ? p.y - (d.leafBox.y + 4) : p.x - (d.leafBox.x + 4)) * d.side > 8;

(async () => {
  console.log('PIXEL ARENA 賭場模式測試');
  group('模式與地圖');
  await test('模式：沒有時間限制、沒有勝負、最多 30 人、倒下 10 秒；還在製作中，不在一般的清單裡', () => {
    assert(M.timeLimit === 0 && M.scoreLimit === 0 && M.maxPlayers === 30 && M.respawn === 10 && M.trial === true, '設定'); assert(MODES.order.indexOf('casino') < 0 && MODES.trials.join() === 'casino', '清單');
    const r = mkRoom(); assert(r.maxPlayers === 30 && r.map.id === 'casino' && r.casino, '房間'); for (let i = 0; i < 30; i++) assert(join(r, 'p' + i), '第 ' + (i + 1) + ' 人進不來'); assert(r.full && !join(r, 'x'), '第 31 人進得來');
    run(r, sec(2)); assert(r.match.state === 1 && r.snapEnd === undefined, '沒有開始');
  });
  await test('地圖：四層樓都打開、彼此隔開 20 格以上；每個房間的門各自一份；不會被當成對戰地圖選到', () => {
    const a = mkRoom(), b = mkRoom(); assert(C.floors.every((F) => C.isOpen(F.i)) && a.map !== b.map, '沒有全開'); for (const A of C.floors) for (const B of C.floors) if (A !== B) { const p = A.box, q = B.box, dx = Math.max(q.x - p.x - p.w, p.x - q.x - q.w), dy = Math.max(q.y - p.y - p.h, p.y - q.y - q.h); assert(Math.max(dx, dy) >= 20 * T, A.name + ' 和 ' + B.name + ' 只隔 ' + Math.max(dx, dy) / T + ' 格'); } a.map.setDoor('coinE', true); assert(a.map.door('coinE').open && !b.map.door('coinE').open, '門共用了'); assert(MAPS.order.indexOf('casino') < 0 && !MAPS.byId.casino && MAPS.only.indexOf('casino') < 0, '選得到');
  });
  await test('出生在紅毯前面；倒下 10 秒後在外場的長椅醒來；都在外場', () => {
    const r = mkRoom(), p = join(r, 'a'); run(r, 2); assert(p.alive && C.areaAt(p.x, p.y).id === 'yard' && Math.abs(p.x - at(75, 0).x) < 80, '出生點'); put(p, at(75, 80)); r.kill(p, null, { w: 0, dir: 0 }); let t = 0; run(r, sec(12), () => { t++; return p.alive; });
    near(t / 30, 10, 0.1); assert(C.wakes.some((q) => q.x === p.x && q.y === p.y) && C.areaAt(p.x, p.y).id === 'yard', '沒有在長椅');
  });

  group('不耗體力');
  await test('一直衝刺 20 秒，體力一點都沒少，速度沒掉', () => {
    const r = mkRoom(), p = join(r, 'a'); run(r, 2); put(p, at(100, 100)); let far = 0; p.in.bits = IN.LEFT | IN.SPRINT; run(r, sec(20), (i) => { if (i === 29) far = at(100, 100).x - p.x; if (p.x < at(8, 0).x) put(p, at(140, 100)); assert(p.st === 100 && !p.ex, '體力 ' + p.st); });
    near(far, 80 * CFG.SPRINT_MULT, 6);
  });
  await test('移動輔助裝備改成移速 +5%；沒帶就沒有', () => {
    const go = (e) => { const r = mkRoom(), p = join(r, 'a', 'vampire', e); run(r, 2); put(p, at(140, 100)); p.in.bits = IN.LEFT | IN.SPRINT; run(r, sec(3)); return at(140, 100).x - p.x; }, a = go({}), b = go({ x: 'mobility' }); near(b / a, 1.05, 0.005);
  });
  await test('歌利亞揮大劍不用體力；魅影滑步不用體力，冷卻照樣有', () => {
    const r = mkRoom(), p = join(r, 'g', 'goliath'), q = join(r, 'f', 'phantom'); run(r, 2); put(p, at(100, 100)); put(q, at(60, 100)); p.in.bits = IN.FIRE; let sw = false; run(r, sec(4), () => { if (p.gs) sw = true; assert(p.st === p.eq.stMax, '歌利亞的體力 ' + p.st); }); assert(sw, '沒有揮劍');
    p.in.bits = 0; q.in.bits = IN.RIGHT | IN.FLY; const x0 = q.x; run(r, 6); assert(q.x - x0 > 20, '沒有滑出去 ' + (q.x - x0)); assert(q.st === q.eq.stMax && !q.ex, '魅影的體力 ' + q.st);
  });

  group('門禁');
  const gates = C.doors.filter((d) => d.shut && !{ brick: 1, mirror: 1, grate: 1, cage: 1, boards: 1, lift: 1 }[d.kind]);      // 鏡子、鐵柵、擂台、釘木板的門另外開（test/v58-nook.js）
  await test('每個等級、每一道門：等級夠就自動打開走得過去，不夠就擋住、說明要哪一級（' + gates.length + ' 道門 × 13 種等級）', () => {
    const r = mkRoom(), p = join(r, 'a'); run(r, 2);
    for (const d of gates) for (const lv of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, C.NO]) {
      const s = sides(d, 40); r.casino.setLevel(p, lv); r.casino.nextAjar = 1e9; r.casino.ajar = null; p.cz.tellAt = 0; put(p, s.out); run(r, 1); p.evs.length = 0; p.cz.tellAt = 0; for (const e of C.doors) if (e.shut && e !== d) { r.casino.hold[e.i] = -1; r.map.setDoor(e.id, false); }
      p.in.bits = toward(d, 1); run(r, sec(1.4), () => crossed(p, d)); p.in.bits = 0; const ok = crossed(p, d), told = p.evs.some((e) => e[0] === 'cg' && e[2] === d.i);
      assert(ok === lv >= d.gate, d.id + ' 等級 ' + lv + (ok ? ' 走進去了' : ' 走不進去')); if (!ok) assert(told, d.id + ' 沒有說明'); else assert(!told, d.id + ' 開了還說不行'); r.casino.hold[d.i] = -1; r.map.setDoor(d.id, false);
    }
  });
  await test('裡面的人誰都出得來', () => { const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 0); run(r, 2); for (const d of gates) { put(p, sides(d, 40).in); p.in.bits = toward(d, -1); run(r, sec(1.6), () => { const c = d.axis === 'y' ? p.y - (d.leafBox.y + 4) : p.x - (d.leafBox.x + 4); return c * d.side < -10; }); const c = (d.axis === 'y' ? p.y - (d.leafBox.y + 4) : p.x - (d.leafBox.x + 4)) * d.side; assert(c < -8, d.id + ' 出不來 ' + c); } });
  await test('鬆動的磚還推不開（第 5 批）', () => { const r = mkRoom(), p = join(r, 'a', 'vampire', {}, C.NO); run(r, 2); for (const id of ['brick1', 'brick2']) for (const s of [1, -1]) { const d = door(id); put(p, sides(d, 20)[s > 0 ? 'out' : 'in']); p.in.bits = toward(d, s); run(r, 40); assert(!r.casino.isOpen(d.i), id); } });
  await test('每個等級實際走得到的區域（四層樓，加上樓梯和電梯），和設計圖的清單一致', () => {
    const map = MAPS.fresh('casino'), S = 8, W = Math.floor(map.PW / S), HH = Math.floor(map.PH / S), start = at(75, 100);
    for (let lv = 0; lv < C.RANKS.length; lv++) {
      for (const d of C.doors) if (d.shut) map.setDoor(d.id, lv >= d.gate); const seen = new Uint8Array(W * HH), q = [Math.round(start.y / S) * W + Math.round(start.x / S)], got = new Set(); seen[q[0]] = 1;
      while (q.length) { const k = q.pop(), x = k % W, y = (k - x) / W, A = C.areaAt(x * S, y * S); if (A) got.add(A.id); const l = C.linkAt(x * S, y * S); if (l && (l.walk || l.lift)) for (const t of C.links) if (t !== l && t.id === l.id && (l.walk || lv >= t.need)) { const F = C.floors[t.f], q2 = l.walk ? { x: (F.at[0] + t.land[0]) * T, y: (F.at[1] + t.land[1]) * T } : { x: t.box.x + t.box.w / 2, y: t.box.y + t.box.h / 2 }, n = Math.round(q2.y / S) * W + Math.round(q2.x / S); if (!seen[n]) { seen[n] = 1; q.push(n); } } for (const m of [1, -1, W, -W]) { const n = k + m; if (n > 0 && n < seen.length && !seen[n]) { seen[n] = 1; if (!map.circleBlocked((n % W) * S, Math.floor(n / W) * S, 5.5)) q.push(n); } } }
      const want = C.areas.filter((A) => !A.part && A.gate <= lv).map((A) => A.id).sort().join(); assert([...got].sort().join() === want, C.RANKS[lv] + '：' + [...got].sort().join() + ' ≠ ' + want);
    }
  });
  await test('跟在高等級的人後面混得進去；沒有人需要之後門會關上，關著就擠不過去', () => {
    const r = mkRoom(), d = door('coinE'), hi = join(r, 'hi', 'vampire', {}, 1), lo = join(r, 'lo', 'vampire', {}, 0); run(r, 2); const s = sides(d, 30), b = sides(d, 52); put(hi, s.out); put(lo, b.out); hi.in.bits = lo.in.bits = toward(d, 1); run(r, sec(1.2)); assert(crossed(hi, d) && crossed(lo, d), '沒有混進去');
    hi.in.bits = lo.in.bits = 0; put(hi, at(30, 57)); put(lo, at(75, 80)); run(r, sec(1.5)); assert(!r.casino.isOpen(d.i) && !r.map.door('coinE').open, '門沒有關'); put(lo, s.out); lo.in.bits = toward(d, 1) | IN.SPRINT; run(r, sec(4)); assert(!crossed(lo, d), '擠過去了');
  });
  await test('等級不夠又賴在門口：門關不上，過一下被推回外面', () => {
    const r = mkRoom(), d = door('coinE'), hi = join(r, 'hi', 'vampire', {}, 1), lo = join(r, 'lo', 'vampire', {}, 0); run(r, 2); put(hi, sides(d, 20).out); run(r, 4); assert(r.casino.isOpen(d.i), '沒開'); put(lo, sides(d, 0).in); put(hi, at(75, 80)); run(r, sec(1)); assert(r.casino.isOpen(d.i), '壓在人身上關了'); run(r, sec(1.4)); assert(!r.casino.isOpen(d.i) && !crossed(lo, d) && C.areaAt(lo.x, lo.y).id === 'hall', '沒有推出去'); assert(!r.map.circleBlocked(lo.x, lo.y, 5), '卡在門裡');
  });
  await test('等級只有能試走的人改得動；亂送的訊息不收', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 0); assert(r.casino.onMessage(p, ['lv', 5]) === true && p.cz.lv === 5, '試走改不動'); r.casino.enter(p, { test: false }); r.casino.onMessage(p, ['lv', 11]); assert(p.cz.lv === 5, '一般人改得動'); for (const bad of [null, 5, [], ['lv'], ['lv', 12], ['lv', -1], ['lv', 1.5], ['lv', '3'], ['lv', 1, 2], ['zz', 1]]) assert(r.casino.onMessage(p, bad) === false, JSON.stringify(bad));
  });

  group('樓層之間（第 3 批）');
  const go = (r, p, q) => { put(p, q); p.in.bits = 0; run(r, 4); }, where = (p) => C.floorAt(p.x, p.y).id;
  await test('大樓梯：紅寶石以下被絨繩擋住；拉開之後走上去到二樓，走下來回到大廳，不會來回彈', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 5); run(r, 2); put(p, at(75, 56)); p.in.bits = IN.UP; run(r, sec(2)); assert(where(p) === 'G' && p.y > door('stairs').leafBox.y && p.evs.some((e) => e[0] === 'cg' && e[2] === door('stairs').i), '沒有擋住');
    r.casino.setLevel(p, 6); run(r, sec(1.6), () => where(p) === '2'); assert(where(p) === '2' && C.areaAt(p.x, p.y).id === 'landing' && p.evs.some((e) => e[0] === 'cf' && e[2] === 1), '沒有上樓'); p.in.bits = 0; run(r, 30); assert(where(p) === '2', '彈回去了'); p.in.bits = IN.UP; run(r, sec(1), () => where(p) === 'G'); assert(where(p) === 'G' && C.areaAt(p.x, p.y).id === 'hall', '沒有下樓'); p.in.bits = IN.DOWN; run(r, sec(1.5)); assert(where(p) === 'G' && p.y > door('stairs').leafBox.y + 10, '走不出絨繩');
  });
  await test('專用電梯：等級夠的樓層才去得了，回地面層誰都可以；1 秒後出發，站在裡面的人一起走（混得進去）', () => {
    const r = mkRoom(), a = join(r, 'a', 'vampire', {}, 7), b = join(r, 'b', 'vampire', {}, 2), c = join(r, 'c', 'vampire', {}, 11), L = (f) => C.links.find((l) => l.id === 'lift' && C.floors[l.f].id === f), mid = (f) => ({ x: L(f).box.x + L(f).box.w / 2, y: L(f).box.y + L(f).box.h / 2 }); run(r, 2); const fi = { G: 0, 2: 1, R: 2, B: 3 };
    for (const [lv, ok] of [[2, []], [7, ['2']], [9, ['2', 'B']], [10, ['2', 'B', 'R']]]) for (const f of ['2', 'R', 'B']) { r.casino.setLevel(c, lv); go(r, c, mid('G')); r.casino.onMessage(c, ['go', fi[f]]); run(r, sec(1.2)); assert(where(c) === (ok.includes(f) ? f : 'G'), C.RANKS[lv] + ' 去 ' + f + ' → ' + where(c)); }
    r.casino.setLevel(c, 0); go(r, c, mid('R')); r.casino.onMessage(c, ['go', 0]); run(r, 20); assert(where(c) === 'R', '太早出發'); run(r, 20); assert(where(c) === 'G', '回不了地面層');
    go(r, a, mid('G')); go(r, b, { x: mid('G').x + 12, y: mid('G').y + 10 }); go(r, c, at(130, 32)); r.casino.onMessage(b, ['go', 1]); run(r, sec(1.3)); assert(where(b) === 'G', '等級不夠按得動'); r.casino.onMessage(a, ['go', 1]); assert(r.casino.ride(a, 2) === false, '出發前又改樓層'); run(r, 1); assert(b.evs.some((e) => e[0] === 'cl' && e[2] === 1), '沒有通知'); run(r, sec(1.2)); assert(where(a) === '2' && where(b) === '2' && where(c) === 'G' && Math.hypot(a.x - b.x, a.y - b.y) > 4, [where(a), where(b), where(c)].join()); for (const bad of [['go', -1], ['go', 7], ['go', 1.5], ['go']]) assert(r.casino.onMessage(a, bad) === false, JSON.stringify(bad)); assert(!r.casino.ride(c, 1), '不在電梯裡也按得動');
  });
  await test('員工樓梯和員工電梯：進得了員工通道的人都能用', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 0), L = (id, f) => C.links.find((l) => l.id === id && C.floors[l.f].id === f); run(r, 2); go(r, p, at(9.5, 71)); p.in.bits = IN.DOWN; run(r, sec(1.5), () => where(p) === 'B'); assert(where(p) === 'B', '員工樓梯'); p.in.bits = 0; run(r, 10); p.in.bits = IN.LEFT; run(r, sec(1), () => where(p) === 'G'); assert(where(p) === 'G' && C.areaAt(p.x, p.y).id === 'staffW', '上不來'); const b = L('stafflift', 'G').box; go(r, p, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); for (const [f, i] of [['2', 1], ['B', 3], ['G', 0]]) { r.casino.onMessage(p, ['go', i]); run(r, sec(1.2)); assert(where(p) === f, '員工電梯去 ' + f); } r.casino.onMessage(p, ['go', 2]); run(r, sec(1.2)); assert(where(p) === 'G', '員工電梯不到頂樓');
  });
  await test('屋頂的通風口：按 F 滑到後巷，不會受傷；後巷那一頭按 F 沒反應', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 0); run(r, 2); go(r, p, on(2, 24.5, 30.5)); const hp = p.hp; r.onUse(p); run(r, 2); assert(where(p) === 'G' && C.areaAt(p.x, p.y).id === 'alley' && p.hp === hp && p.evs.some((e) => e[0] === 'cf' && e[2] === 3), where(p)); put(p, at(2.5, 12)); run(r, 2); r.onUse(p); run(r, 2); assert(where(p) === 'G' && p.y < at(0, 14).y, '爬得回去');
  });
  await test('從迴廊跳下去：四邊都落在大廳正下方、不卡在女神像裡，受 8 點傷，最少留 1 點；不在欄杆旁邊就沒反應', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 0); run(r, 2); for (const [x, y] of [[35, 27.4], [35, 46.6], [20.4, 36], [49.6, 36], [20.5, 27.5], [49.5, 46.5]]) { p.hp = 100; go(r, p, on(1, x, y)); const m = C.mirror(p.x, p.y); r.onUse(p); run(r, 2); assert(where(p) === 'G' && C.areaAt(p.x, p.y).id === 'hall' && p.hp === 92 && Math.hypot(p.x - m.x, p.y - m.y) < 60 && !r.map.circleBlocked(p.x, p.y, 5), [x, y, where(p), p.hp].join()); } p.hp = 3; go(r, p, on(1, 35, 27.4)); r.onUse(p); run(r, 1); assert(p.alive && p.hp === 1, '摔死了'); go(r, p, on(1, 35, 24.8)); r.onUse(p); run(r, 2); assert(where(p) === '2', '離欄杆很遠也跳');
  });
  await test('包廂：裡面的人按 F 上鎖，鑽石會員也進不來、他自己也開不了；再按一次開鎖；人都走了自動開鎖', () => {
    const r = mkRoom(), a = join(r, 'a', 'vampire', {}, 7), b = join(r, 'b', 'vampire', {}, 11), d = door('box1d'); run(r, 2); go(r, a, sides(d, 30).in); r.onUse(a); run(r, sec(1)); assert(r.casino.locked.has(d.i) && !r.casino.isOpen(d.i) && a.czSeen.k && a.czSeen.k[0] === d.i, '沒有上鎖'); put(b, sides(d, 30).out); b.in.bits = toward(d, 1); run(r, sec(1)); assert(!crossed(b, d) && b.evs.some((e) => e[0] === 'cg' && e[2] === d.i), '進得來'); r.onUse(b); assert(r.casino.locked.has(d.i), '外面的人開得了鎖');
    b.in.bits = 0; r.onUse(a); run(r, 6); assert(!r.casino.locked.has(d.i) && r.casino.isOpen(d.i), '開不了鎖'); go(r, a, sides(d, 30).in); r.onUse(a); run(r, 4); assert(r.casino.locked.has(d.i)); put(a, on(1, 30, 26)); put(b, on(1, 30, 26)); run(r, 4); assert(!r.casino.locked.has(d.i), '人走了還鎖著');
  });
  await test('員工門偶爾沒關好：45 ~ 75 秒一次、開 7 秒，沒有卡的人溜得進去；溜進去的人出得來', () => {
    const r = mkRoom(), p = join(r, 'a', 'vampire', {}, 0); run(r, 2); let opens = 0, was = null, openT = 0; for (let i = 0; i < sec(300) || r.casino.ajar; i++) { r.step(); r.events.length = 0; const q = r.casino.ajar; if (q && q !== was) { opens++; assert(C.doors[q.i].kind === 'staff' && C.byId[C.doors[q.i].a].gate < C.NO, C.doors[q.i].id); } if (q) openT++; was = q; } assert(opens >= 3 && opens <= 7, opens + ' 次'); near(openT / opens / 30, 7, 0.3);
    const d = door('staffAlley'); r.casino.ajar = { i: d.i, until: r.time + 3 }; put(p, sides(d, 30).out); p.in.bits = toward(d, 1); run(r, sec(1.2)); assert(crossed(p, d), '溜不進去'); r.casino.ajar = null; r.casino.nextAjar = 1e9; p.in.bits = 0; run(r, sec(2)); p.in.bits = toward(d, -1); run(r, sec(1.5)); assert(!crossed(p, d), '出不來');
  });

  group('傳給玩家的資料');
  await test('迴廊和大廳互相看得到（挑空的範圍）；紅廳裡的人、大廳角落的人看不到', () => {
    const r = mkRoom(), up = join(r, 'up'), dn = join(r, 'dn'), no = join(r, 'no'); run(r, 2); const sees = (a, b) => a.snap.p.some((q) => q[0] === b.id); go(r, up, on(1, 30, 26)); go(r, dn, at(70, 68)); go(r, no, at(56, 82)); run(r, 2); assert(sees(up, dn) && sees(dn, up), '互相看不到'); assert(!sees(up, no) && sees(dn, no), '角落的人'); put(up, on(1, 12, 18)); run(r, 2); assert(!sees(dn, up), '紅廳也看得到'); put(up, on(3, 30, 18)); run(r, 2); assert(!sees(dn, up), '地下室也看得到');
  });
  await test('經理室是單向玻璃：外面看不到裡面的人，裡面看得到外面', () => { const r = mkRoom(), a = join(r, 'a'), b = join(r, 'b'); run(r, 2); go(r, a, on(1, 60, 33)); go(r, b, on(1, 51.5, 30)); run(r, 2); assert(a.snap.p.some((q) => q[0] === b.id) && !b.snap.p.some((q) => q[0] === a.id), '看得到裡面'); });
  await test('不同樓層打不到：兩層最靠近的地方放大範圍的招式也傷不到', () => { const r = mkRoom(), a = join(r, 'a', 'vampire', {}, 11), b = join(r, 'b', 'wolf'); run(r, 2); go(r, a, on(1, 20, 51.5)); go(r, b, on(2, 20, 2)); const hp = b.hp; r.debug(a, { cmd: 'blood', n: 100 }); a.in.bits = IN.SKILL3; run(r, 4); a.in.bits = 0; run(r, sec(6)); assert(b.hp === hp, '打到了 ' + b.hp); });
  await test('只送附近的人；遠的人、別的樓層的人不送；門的狀態有變才送，也看得到自己的等級', () => {
    const r = mkRoom(), a = join(r, 'a', 'vampire', {}, 3), b = join(r, 'b'), c = join(r, 'c'); run(r, 2); put(a, at(75, 100)); put(b, at(90, 100)); put(c, at(140, 100)); a.czSeen = null; run(r, 2); const ids = a.snap.p.map((q) => q[0]).filter((i) => i <= 30).sort().join(); assert(ids === [a.id, b.id].sort().join(), ids);
    r.casino.setLevel(a, 4); run(r, 1); assert(a.czSeen && a.czSeen.l === 4 && Array.isArray(a.czSeen.d) && a.czSeen.t === 1, '沒有送'); a.czGot = false; run(r, 10); assert(!a.czGot, '沒變還一直送'); assert(r.casino.apart(at(75, 100).x, at(75, 100).y, C.floors[1].box.x + 50, C.floors[1].box.y + 50), '樓層');
    const F2 = C.floors[1].box; b.x = F2.x + 20; b.y = F2.y + 400; a.x = at(149, 0).x; a.y = F2.y + 400; const rows = r.casino.rows(a, [[a.id, a.x, a.y], [b.id, b.x, b.y]]); assert(rows.length === 1, '隔一層樓還看得到');
  });
  await test('被擋在門外只告訴本人；遠處有人倒下不通知全場', () => {
    const r = mkRoom(), a = join(r, 'a', 'vampire', {}, 0), b = join(r, 'b'), c = join(r, 'c'), d = door('coinE'); run(r, 2); put(a, sides(d, 20).out); put(b, at(60, 78)); put(c, at(140, 100)); a.in.bits = toward(d, 1); run(r, 20); assert(a.evs.some((e) => e[0] === 'cg') && !b.evs.some((e) => e[0] === 'cg'), 'cg'); r.kill(b, a, { w: 0, dir: 0 }); run(r, 1); assert(a.evs.some((e) => e[0] === 'die') && !c.evs.some((e) => e[0] === 'die'), 'die');
  });
  await test('30 個人在同一個大廳走動：平均每人每一包不到 3 KB，一刻花不到 12 毫秒', () => {
    const r = mkRoom(), l = []; let bytes = 0, n = 0; for (let i = 0; i < 30; i++) { const p = join(r, 'p' + i, ['vampire', 'lich', 'wendigo', 'goliath'][i % 4], {}, i % 12); const e = p.socket.emit; p.socket.emit = (k, m) => { bytes += JSON.stringify(m).length; n++; e(k, m); }; l.push(p); } run(r, 2); l.forEach((p, i) => put(p, at(62 + (i % 10) * 2.6, 66 + Math.floor(i / 10) * 6))); bytes = n = 0;
    const t0 = process.hrtime.bigint(), N = 300; run(r, N, (i) => { if (i % 15 === 0) l.forEach((p, j) => { p.in.bits = [IN.LEFT, IN.UP, IN.RIGHT, IN.DOWN, 0][(i / 15 + j) % 5] | IN.SPRINT; }); }); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N; console.log('      每包 ' + (bytes / n / 1024).toFixed(2) + ' KB，一刻 ' + ms.toFixed(2) + ' ms（含測試自己轉 JSON）'); assert(bytes / n < 3072 && ms < 12, '太大或太慢');
  });

  group('進出房間');
  await test('斷線接回來站在原本的地方，等級也還在；不記戰績', () => {
    const out = [], r = mkRoom({ hooks: { onStats: (d) => out.push(d) } }), p = join(r, 'a', 'vampire', {}, 2); p.pid = 7; run(r, 2); put(p, at(110, 75)); run(r, 2); const x = p.x, y = p.y; r.detachPlayer(p.sid); run(r, 10); const s2 = { id: 'new', emit(k, m) { if (m && m.cz) p.czSeen = JSON.parse(JSON.stringify(m.cz)); } }; p.czSeen = null; const q = r.resumePlayer('ka', s2); assert(q === p && p.alive && Math.hypot(p.x - x, p.y - y) < 1 && p.cz.lv === 2, '沒有接回原本的地方 ' + [p.x, p.y]); r.step(); r.broadcast(); assert(p.czSeen && p.czSeen.l === 2, '沒有重送門的狀態'); r.removePlayer('new'); assert(!out.length, '記了戰績');
  });
  await test('單機：網址要有 test 才進得來；沒有電腦對手', () => {
    const go = (tk) => { const L = new LocalServer({ bots: 5, defer: (f) => f(), onError: (e) => { throw e; } }), s = L.socket(); let res = null; L.attach(s); L.handle(s, 'join', [{ name: 'a', mode: 'casino', tk, solo: { bots: 5 } }], (q) => { res = q; }); return { L, res }; }, a = go(undefined), b = go('solo'); assert(a.res && !a.res.ok && /製作中/.test(a.res.error), '沒有擋'); assert(b.res.ok && b.res.map === 'casino' && b.res.max === 30 && b.L.room.players.size === 1, '進不去或有電腦 ' + JSON.stringify(b.res)); for (let i = 0; i < 60; i++) b.L.step(); assert(!b.L.errors, '有錯誤');
  });
  await test('每個角色在賭場裡站著逛 90 秒，都活得好好的（吸血鬼不會餓死）', () => {
    for (const c of CH.visible(true).filter((q) => !q.npc)) { const r = mkRoom(), p = join(r, 'a', c.id), q = join(r, 'b', 'wolf'); run(r, 2); put(p, at(100, 100)); put(q, at(60, 100)); for (let i = 0; i < sec(90); i++) r.step(); assert(p.alive && p.deaths === 0 && p.hp >= p.maxHp, c.name + '：生命 ' + p.hp + '/' + p.maxHp + '、倒下 ' + p.deaths + ' 次'); }
  });
  await test('每個角色都能進場、按過一輪所有按鍵不出錯', () => {
    for (const c of CH.visible(true).filter((q) => !q.npc)) { const r = mkRoom(), p = join(r, 'a', c.id, { x: 'mobility' }, 11), q = join(r, 'b', 'vampire'); run(r, 2); put(p, at(100, 100)); put(q, at(103, 100)); for (const b of [IN.FIRE, IN.ALT, IN.SKILL, IN.SKILL2, IN.SKILL3, IN.THROW, IN.CSKILL, IN.FLY, IN.SWAP, IN.ULT]) { p.in.bits = b | IN.RIGHT | IN.SPRINT; run(r, 12); p.in.bits = 0; run(r, 12); assert(p.eq.free && p.eq.drainMult === 0 && (!p.alive || p.st >= p.eq.stMax - 1e-6), c.name + ' 按鍵 ' + b + ' 用掉體力 ' + p.st); } }
  });
  finish();
})();
