'use strict';
/*
 * PIXEL ARENA - 溫迪戈「無止境的飢餓」第 4 級加強（V0.61）的測試：食人巫術的判定、毀滅之戟的數字、前三級不變、夢魘
 *   執行： npm run test:wendigo4        W4_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), MAPS = require('../shared/maps.js'), { Room } = require('../server/room.js'), Lv = require('../server/botlevels.js');
const test = (n, f) => (process.env.W4_ONLY && n.indexOf(process.env.W4_ONLY) < 0 ? null : H.test(n, f));
const WE = CH.get('wendigo'), HU = WE.skills[0], GN = WE.skills[1], T = WE.hunger.tiers, WI = W.weaponConfig.index, J = JSON.stringify, D2R = Math.PI / 180, SEC = 30;
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
CH.define({ id: 't_big61', name: '靶', stats: { hp: 1000 }, weapons: ['dagger'] });
// 一大片空地，中間可以加一道牆
MAPS.byId.t_open61 = MAPS.byId.ruins.create({ id: 't_open61', name: '空地', W: 70, H: 50, base: '.', build(h) { h.fill(0, 0, 69, 0, 'X'); h.fill(0, 49, 69, 49, 'X'); h.fill(0, 0, 0, 49, 'X'); h.fill(69, 0, 69, 49, 'X'); h.fill(40, 30, 40, 40, '#'); h.spawn(3, 3); h.spawn(66, 46); } });
const mk = () => new Room('t', { testHooks: true, critMode: 'off', maxPlayers: 12, map: 't_open61', mode: 'ffa' });
function join(r, n, id) { const s = { id: 's' + n + Math.random(), emit(k, m) { if (k === 's') { p.snap = JSON.parse(J(m)); if (m.e) p.evs.push(...JSON.parse(J(m.e))); } } }; const p = r.addPlayer(s, n, { loadout: null, rk: n }); p.evs = []; p.in = { b: 0, a: 0, d: 0, s: 0 }; p.testW = null; r.debug(p, { cmd: 'char', id }); r.debug(p, { cmd: 'kit', w: null }); return p; }
const run = (r, n, f) => { for (let i = 0; i < n; i++) { for (const p of r.players.values()) if (p.in) r.onInput(p, [++p.in.s, p.in.b, Math.round(p.in.a * 1000) / 1000, Math.round(p.in.d)]); r.step(); r.broadcast(); if (f && f(i)) return i; } return n; };
const put = (r, p, x, y, a) => { r.debug(p, { cmd: 'tp', x, y, aim: a || 0 }); r.debug(p, { cmd: 'noinvuln' }); r.debug(p, { cmd: 'cd0' }); p.in.a = a || 0; p.in.b = 0; p.in.d = 0; p.hp = p.maxHp; p.armor = 0; p.kvx = p.kvy = 0; p.stunUntil = 0; p.grabImmuneUntil = 0; p.evs.length = 0; p.respawnAt = 1e9; };
const level = (r, p, lv) => r.debug(p, { cmd: 'hunger', n: lv ? T[lv - 1].at : 0, full: true });
const X = 200, Y = 200, set = (lv, n) => { const r = mk(), A = join(r, '甲', 'wendigo'), L = []; for (let i = 0; i < n; i++) L.push(join(r, '乙' + i, 't_big61')); run(r, 3); put(r, A, X, Y, 0); level(r, A, lv); L.forEach((q, i) => put(r, q, 900, 60 + i * 60, 0)); return { r, A, L }; };
const bite = (r, A, a, d) => { A.in.a = a || 0; A.in.d = d || 0; run(r, 2); A.in.b = IN.SKILL2; run(r, 2); A.in.b = 0; };
const throwIt = (r, A, d, a) => { A.in.a = a || 0; A.in.d = d; run(r, 2); A.in.b = IN.SKILL; run(r, 2); A.in.b = 0; run(r, 70, () => A.evs.some((e) => e[0] === 'hl' && e[2] === 2)); };

(async () => {
  console.log('PIXEL ARENA 溫迪戈第 4 級加強（V0.61）測試');
  group('食人巫術');
  await test('距離 40 px、正面 160°：邊界裡面抓得到、外面抓不到；傷害、回復、冷卻照舊', () => {
    assert(GN.range === 40 && GN.arc === 160 && GN.hpFrac === 0.8 && GN.damageAdd === 15 && GN.heal === 0.3 && GN.cooldown === 15 && GN.whiffCooldown === 2 && GN.bites === 3, J(GN));
    const at = (d, deg) => { const { r, A, L: [B] } = set(4, 1); put(r, B, X + Math.cos(deg * D2R) * d, Y + Math.sin(deg * D2R) * d, 0); bite(r, A); return !!A.fs; };
    assert(at(44, 0) && at(40, 70) && at(40, -70) && at(30, 78), '應該抓得到'); assert(!at(50, 0) && !at(36, 100) && !at(30, 180), '不該抓得到');
  });
  await test('好幾個人在範圍內：抓離準心最近的，不是離自己最近的', () => {
    const { r, A, L: [B, C, D] } = set(4, 3); put(r, B, X + 16, Y, 0); put(r, C, X + 20, Y + 32, 0); put(r, D, X + 34, Y - 14, 0); bite(r, A, Math.atan2(32, 20), 40); assert(A.fs && A.fs.target === C.id, '抓錯人'); const q = set(4, 3); put(q.r, q.L[0], X + 16, Y, 0); put(q.r, q.L[1], X + 20, Y + 32, 0); put(q.r, q.L[2], X + 34, Y - 14, 0); bite(q.r, q.A, Math.atan2(-14, 34), 36); assert(q.A.fs && q.A.fs.target === q.L[2].id, '另一邊');
  });
  await test('抓到之後拉到面前 ' + GN.holdDist + ' px 才咬第一口；咬完的數字不變', () => {
    const { r, A, L: [B] } = set(4, 1); put(r, B, X + 14, Y + 38, 0); A.hp = 60; bite(r, A, 0, 30); assert(A.fs, '沒抓到'); let first = 0; const d = []; run(r, 40, () => { d.push(Math.hypot(B.x - A.x, B.y - A.y)); if (B.hp < 1000 && !first) first = [Math.abs(B.y - A.y), B.x - A.x]; return !A.fs; }); assert(first && first[0] < 1.5 && Math.abs(first[1] - GN.holdDist) < 1.5, '第一口的時候還沒拉到面前 ' + J(first)); assert(1000 - B.hp === 815, '傷害 ' + (1000 - B.hp)); assert(GN.holdDist >= 20, '太近');
  });
  await test('隔著牆抓不到；被盾擋下的規則不變（盾只擋子彈和近戰普攻，抓得到舉盾的人）', () => {
    const { r, A, L: [B] } = set(4, 1); put(r, A, 40 * 16 - 8, 35 * 16, 0); put(r, B, 41 * 16 + 8, 35 * 16, 0); bite(r, A); assert(!A.fs, '隔牆'); const q = set(4, 1); r.debug(q.L[0], { cmd: 'char', id: 'wendigo' }); q.r.debug(q.L[0], { cmd: 'char', id: 'wendigo' }); q.r.debug(q.L[0], { cmd: 'kit', w: null }); put(q.r, q.L[0], X + 30, Y, Math.PI); q.L[0].in.b = IN.ALT; run(q.r, 3); bite(q.r, q.A); assert(q.A.fs, '舉盾');
  });

  group('毀滅之戟');
  await test('第 4 級直接命中每人 250（不加 +25）、衝擊 95、飛回 85、射程 450、半徑 140', () => {
    const m = CH.hungerMods(WE.hunger, 4), h = CH.hurlStats(HU, m); assert(h.hit === 250 && h.blastRadius === 140 && h.frostRadius === 140 && Math.abs(h.range - 450) < 1e-6 && h.blastDamage + m.damageAdd === 95 && h.returnDamage + m.damageAdd === 85, J(h));
    const { r, A, L: [B, C, D] } = set(4, 3); put(r, B, X + 80, Y, 0); put(r, C, X + 140, Y + 6, 0); put(r, D, X + 420, Y + 120, 0); throwIt(r, A, 420); const hits = (q) => A.evs.filter((e) => e[0] === 'hit' && e[1] === q.id).map((e) => e[3]); assert(hits(B)[0] === 250 && hits(C)[0] === 250, J([hits(B), hits(C)])); assert(J(hits(D)) === '[95]' && D.stunUntil > r.time + 0.8, '衝擊 ' + J(hits(D))); put(r, B, X + 200, Y, 0); A.evs.length = 0; run(r, SEC * 5, () => A.evs.some((e) => e[0] === 'hl' && e[2] === 4)); assert(J(hits(B)) === '[85]', '飛回 ' + J(hits(B)));
  });
  await test('半徑 140：139 px 打得到、152 px 打不到；牆擋得住；霧一樣大、減速 40%、4 秒', () => {
    const { r, A, L: [B, C] } = set(4, 2); put(r, B, X + 300, Y + 139, 0); put(r, C, X + 300, Y - 152, 0); throwIt(r, A, 300); assert(B.hp === 905 && C.hp === 1000, B.hp + ' ' + C.hp); const f = r.frosts[0]; assert(f.r === 140 && f.ruin && f.slow === 0.4 && Math.abs(f.until - r.time - 4) < 0.1, J(f)); run(r, 2); assert(A.snap.fz === undefined || A.snap.fz[0].length === 8, '快照');
    const q = set(4, 1); put(q.r, q.A, 32 * 16, 35 * 16, 0); put(q.r, q.L[0], 41 * 16 + 14, 35 * 16, 0); throwIt(q.r, q.A, 400); assert(q.L[0].hp === 1000, '牆後面');
  });
  await test('前三級都不變：120／130 傷害、半徑 60／72、照舊是冰藍色（事件和霧沒有記號）', () => {
    for (const [lv, dmg, rad] of [[0, 120, 60], [1, 120, 60], [2, 130, 60], [3, 130, 72]]) { const { r, A, L: [B] } = set(lv, 1); put(r, B, X + 80, Y, 0); throwIt(r, A, 280); const e = A.evs.find((q) => q[0] === 'hit' && q[1] === B.id); assert(e && e[3] === dmg, lv + ' 級 ' + J(e)); assert(r.frosts[0].r === rad && !r.frosts[0].ruin, lv + ' 級半徑 ' + r.frosts[0].r); assert(A.evs.filter((q) => q[0] === 'hl').every((q) => q[2] === 1 ? !q[8] : !q[7]), '記號'); }
    assert(T.slice(0, 3).every((t) => !t.hurlFinal && !t.hurlRadius && !t.hurlRuin), '前三級的設定');
  });

  group('夢魘');
  function sim(list, seed, o) { const r = mk(), rnd = seeded(seed), old = Math.random; Math.random = rnd; const ps = list.map((q, i) => { const p = r.addPlayer({ id: 'n' + seed + i, emit() {} }, 'n' + i, { loadout: W.Loadout.normalize({ c: q[0], t: 'frag', e: {} }) }); p.bot = true; return p; }), bs = ps.map((p, i) => (list[i][3] ? null : Lv.make(r, p, 'nightmare', rnd))); try { for (let i = 0; i < 4; i++) { bs.forEach((b) => b && b.tick()); r.step(); r.broadcast(); } ps.forEach((p, i) => { p.x = list[i][1]; p.y = list[i][2]; p.invulnUntil = 0; p.hFrom = r.tick; p.respawnAt = 1e9; }); return o(r, ps, bs, () => { bs.forEach((b) => b && b.tick()); r.step(); r.broadcast(); }); } finally { Math.random = old; } }
  await test('自己：三個站著的人，兩個排成一線——戟丟過去一次打到兩個以上', () => {
    let many = 0, n = 0; for (let g = 0; g < 10; g++) sim([['wendigo', 300, 380], ['vampire', 470, 300 + g * 9, 1], ['lich', 560, 255 + g * 13, 1], ['miko', 430, 520, 1]], 60 + g, (r, ps, bs, step) => { r.debug(ps[0], { cmd: 'hunger', n: 15, full: true }); ps.slice(1).forEach((p) => { p.hp = p.maxHp = 900; }); const got = new Set(); let thrown = 0; for (let i = 0; i < SEC * 8 && thrown < 2; i++) { step(); for (const s of r.spears) if (s.ph === 1) thrown = 1; if (thrown) for (const p of ps.slice(1)) if (p.hp < 800) got.add(p.id); if (thrown && !r.spears.some((s) => s.ph === 1)) { for (const p of ps.slice(1)) if (p.hp < 890) got.add(p.id); thrown = 2; } } assert(!bs[0].stats.errors, bs[0].lastError && bs[0].lastError.stack); if (thrown) { n++; if (got.size > 1) many++; } }); console.log('    丟了 ' + n + ' 次，一次打到兩個人以上 ' + many + ' 次'); assert(n >= 8 && many >= n * 0.7, many + '/' + n);
  });
  await test('對手：看到黑紅色蓄力會橫著跑開——比站著不動、比直直後退離那條線遠', () => {
    let side = 0, back = 0, hurt = 0, n = 0; for (let g = 0; g < 16; g++) sim([['wendigo', 300, 380, 1], [['vampire', 'miko', 'succubus', 'phantom'][g % 4], 480 + g * 5, 380]], 90 + g, (r, ps, bs, step) => { const [A, B] = ps; r.debug(A, { cmd: 'hunger', n: 15, full: true }); let s = 0; const aim = () => r.onInput(A, [++s, 0, 0, Math.round(B.x - A.x)]); for (let i = 0; i < 12; i++) { aim(); step(); } A.x = 300; A.y = 380; B.x = 480 + g * 5; B.y = 380; B.hFrom = r.tick; B.hp = B.maxHp = 600; const x0 = B.x; r.onInput(A, [++s, IN.SKILL, 0, 200]); step(); for (let i = 0; i < 31; i++) { r.onInput(A, [++s, 0, 0, 200]); step(); } side += Math.abs(B.y - 380); back += Math.max(0, B.x - x0); for (let i = 0; i < 30; i++) { r.onInput(A, [++s, 0, 0, 200]); step(); } n++; if (B.hp <= 600 - 200) hurt++; assert(!bs[1].stats.errors, bs[1].lastError && bs[1].lastError.stack); }); console.log('    平均橫移 ' + (side / n).toFixed(0) + ' px、後退 ' + (back / n).toFixed(0) + ' px；被直接命中 ' + hurt + '/' + n); assert(side / n > 35 && side > back, '沒有橫著跑'); assert(hurt <= n * 0.25, '被打中太多');
  });
  finish();
})();
