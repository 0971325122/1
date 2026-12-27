'use strict';
/*
 * PIXEL ARENA - 賭場第 4 批（V0.56）的測試：客人的位置和走路、工作人員、說的話、賽馬、人物的像素圖、聲音的設定
 *
 * 這些都只在瀏覽器裡跑，伺服器不管；這裡直接載入那幾個檔案來算，不開瀏覽器。
 *   執行： node test/v56-crowd.js
 */
const H = require('./harness.js'), { group, assert, test, finish } = H;
const C = require('../shared/casino.js'), MAPS = require('../shared/maps.js'), K = require('../public/js/casinofolk.js'), A = require('../public/js/casinoart.js'), X = require('../public/js/casinocrowd.js'), TK = require('../public/js/casinotalk.js'), Z = require('../public/js/casinosound.js');
const M = MAPS.fresh('casino'), wall = (x, y, r) => M.circleBlocked(x, y, r), T = 16;

(async () => {
  console.log('PIXEL ARENA 賭場的客人、工作人員、賽馬、聲音');
  X.build(A.hash);
  group('客人');
  await test('該熱鬧的地方有人：硬幣廳最多、樓上越高越少；每一個都有自己的扮相', () => {
    const n = (id) => X.guests.filter((g) => g.area === id).length, f = (i) => X.guests.filter((g) => C.byId[g.area].f === i && !{ ring: 1, under: 1, dock: 1, museum: 1, skypool: 1 }[g.area]).length, all = X.guests.filter((g) => !g.rush && C.byId[g.area].f < 4).length; assert(all > 250 && all < 450, all); assert(X.guests.some((g) => g.rush && g.area === 'coin'), 'V0.58：人多的時候多出來的客人'); assert(n('coin') >= 40 && n('hall') >= 25 && n('track') >= 40, [n('coin'), n('hall'), n('track')].join()); assert(f(0) > f(1) * 5 && f(1) > f(2) * 2 && f(3) <= 3, [f(0), f(1), f(2), f(3)].join()); assert(X.guests.every((g) => K.LOOKS[g.look]), '沒有這種扮相');
  });
  await test('每個人站的位置只有自己一個人用，不會兩個人疊在同一張椅子上', () => {
    const s = []; X.guests.forEach((g) => g.st.forEach((q) => s.push([q.x, q.y, g]))); for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) if (Math.abs(s[i][0] - s[j][0]) < 9 && Math.abs(s[i][1] - s[j][1]) < 9) assert(false, s[i][2].area + ' ' + s[i][2].i + ' 和 ' + s[j][2].i);
  });
  await test('每個人都走得到自己要去的地方；走 150 秒都在自己那一區、沒有穿過牆和家具、沒有突然跳走', () => {
    for (const g of X.guests) { X.prep(g, wall); assert(!g.off, g.area + ' 的 ' + g.kind + ' 沒路可走'); } const o = {}, last = new Map(); let walk = 0;
    for (let t = 0; t < 150; t += 0.25) for (const g of X.guests) { X.pose(g, t, o); const q = C.areaAt(o.x, o.y); assert(q && q.id === g.area, g.area + ' 的客人跑到 ' + (q && q.id)); assert(K.FRAMES[o.fr] && o.dir >= 0 && o.dir < 8, '第 ' + o.fr + ' 格'); if (o.walk) { walk++; assert(!wall(o.x, o.y, 2), g.area + ' 走進牆裡'); } const p = last.get(g); if (p) assert(Math.hypot(p[0] - o.x, p[1] - o.y) < 16, g.area + ' 的 ' + g.kind + ' 突然跳走'); last.set(g, [o.x, o.y]); }
    assert(walk > 1000, '沒有人在走');
  });
  await test('同一個時間算出來的位置一定一樣（每個玩家看到同一群客人）', () => {
    const a = {}, b = {}; for (const g of X.guests) for (const t of [3.3, 71.9, 640.2]) { X.pose(g, t, a); X.pose(g, t + 5, b); X.pose(g, t, b); assert(a.x === b.x && a.y === b.y && a.fr === b.fr && a.dir === b.dir, g.i); }
  });
  await test('手機只留大約四成，而且每個熱鬧的區域都還有人', () => { const few = X.guests.filter((g) => g.few); assert(few.length > X.guests.length * 0.3 && few.length < X.guests.length * 0.55, few.length + '／' + X.guests.length); for (const id of ['hall', 'coin', 'track', 'dining', 'jack', 'bar', 'yard', 'auction']) assert(few.some((g) => g.area === id), id); });

  group('工作人員');
  await test('需求寫的人都在自己的位置上：在對的那一區、沒有卡在牆裡', () => {
    const want = { 放貸人: 'pawn', 車伕: 'yard', 註冊櫃檯: 'hall', 衣帽間: 'hall', 投注員: 'track', 馬伕: 'track', 領班: 'dining', 拍賣師: 'auction', 情報販子: 'bar', 酒保: 'bar', 琴師: 'bar', 廚師: 'kitchen', 莊家: 'long', 女神: 'goddess', 警衛長: 'vault', 監控員: 'watch', 清潔工: 'hall', 經理: 'boss' }; for (const n in want) { const s = X.staff.filter((q) => q.name === n); assert(s.length === 1 && s[0].area === want[n], n + ' ' + (s[0] && s[0].area)); }
    assert(X.staff.filter((q) => q.name === '荷官').length === 19, '荷官'); for (const s of X.staff) assert(s.area && !wall(s.x, s.y, 3) && K.LOOKS[s.look] && K.ANIM[s.act], s.name + ' ' + s.area);
  });
  await test('第一句看會員等級（五種），之後看你做過的事（好、普通、壞）；酒保、清潔工、衣帽間老太太、荷官、警衛長不看等級；客人的閒聊每一區都有', () => {
    for (const s of X.staff) { const set = new Set(), later = new Set(); for (const lv of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 99]) for (const mood of [-1, 0, 1]) for (let n = 0; n < 5; n++) { const q = TK.say(s.role, lv, n, s, mood); assert(typeof q === 'string' && q.length > 2 && q.length < 40, s.role + ' ' + lv + ' ' + q); if (n === 0) set.add(q); else later.add(mood + q); } const same = ['barman', 'cleaner', 'coatroom', 'dealer', 'warden'].indexOf(s.role) >= 0; assert(set.size === (same ? 1 : 5), s.role + ' 第一句有 ' + set.size + ' 種'); assert(later.size >= 3, s.role + ' 態度沒有差別'); }
    for (const g of X.guests) assert(TK.murmur(g.area, 0.37).length > 0 && TK.MURMUR[g.area], g.area);
  });

  group('賽馬');
  await test('六匹馬照伺服器的賽程跑：一直在跑道上、不會撞到欄杆、不會突然跳走；衝線的先後和名次一樣；開跑前從馬廄走到起跑線', () => {
    const G = require('../shared/gamble.js'), h = {}, F = C.floors[0], rnd = G.mulberry(5); let R = null; assert(X.HERD === 6 && X.LAP === 180, '場次'); for (let n = 1; n <= 6; n++) { const hs = G.stable(rnd), order = G.finishOrder(hs.map((q) => G.power(q, 0)), rnd); R = { n, start: 100, hs, look: [2, 1, 0, -1, -2, 0], seed: n * 77, order: null, seed2: 0, run: true }; X.feed(null); X.feed(R, 0); X.race(100); X.feed(Object.assign({}, R, { order, seed2: n * 13 })); const cross = []; for (let k = 0; k < 6; k++) { let t = 100; while (X.laps(k, t) < 3 && t < 150) t += 0.02; cross.push([t, k]); } cross.sort((a, b) => a[0] - b[0]); assert(cross[0][1] === order[0] && cross[5][1] === order[5] && cross[5][0] < 100 + G.RACE.run + 1, '名次 ' + cross.map((q) => q[1]) + ' ' + order); } assert(X.race(120).run && !X.race(143).run && !X.race(99).run, '跑的時間');
    for (let k = 0; k < X.HERD; k++) { let p = null; for (let t = 96; t < 150; t += 1 / 30) { X.steed(k, t, h); assert(F.g[Math.floor(h.y / T) - F.at[1]][Math.floor(h.x / T) - F.at[0]] === 's', '第 ' + k + ' 匹在 ' + t.toFixed(1) + ' 秒離開跑道'); if (p) assert(Math.hypot(h.x - p[0], h.y - p[1]) < 9, '突然跳走'); assert(h.dir >= 0 && h.dir < 16 && h.fr >= 0 && h.fr < 4, '圖'); p = [h.x, h.y]; } }
    X.feed({ n: 9, start: 400, hs: R.hs, look: R.look, seed: 0, order: null, seed2: 0, run: false }, 200); X.steed(0, 200.2, h); const x0 = h.x; X.steed(0, 230, h); const q = C.steed(0, 0); assert(Math.abs(x0 - h.x) > 60 && Math.hypot(h.x - q.x, h.y - q.y) < 1, '沒有從馬廄走過來'); let far = 0, last = null; for (let t = 296; t < 399; t += 1 / 30) for (let k = 0; k < X.HERD; k++) { X.steed(k, t, h); const s = C.steed(k, 0), e = Math.hypot(h.x - s.x, h.y - s.y); far = Math.max(far, e); assert(F.g[Math.floor(h.y / T) - F.at[1]][Math.floor(h.x / T) - F.at[0]] === 's', '暖身跑出跑道'); if (k === 2) { if (last) assert(Math.hypot(h.x - last[0], h.y - last[1]) < 6, '暖身跳走'); last = [h.x, h.y]; } if (t > 386.5) assert(e < 1, '開跑前沒有回到起跑線'); } assert(far > 60 && far < 260, '暖身跑了 ' + far); X.feed(null); X.steed(3, 50, h); assert(Math.hypot(h.x - C.steed(3, 0).x) < 1, '沒有賽程的時候站在起跑線');
  });

  group('像素圖和聲音');
  await test('每一種扮相、每一個動作、八個方向都畫得出來，沒有碰到格子邊；同一個動作的每一格都不一樣', () => {
    const edge = (P) => { for (let i = 0; i < P.w; i++) for (const q of [i, (P.h - 1) * P.w + i, i * P.w, i * P.w + P.w - 1]) if (P.d[q * 4 + 3] === 255) return true; return false; }; for (const id in K.LOOKS) for (let d = 0; d < 8; d += 3) { const P = K.frame(id, K.at('stand', 0), d); let n = 0; for (let i = 3; i < P.d.length; i += 4) if (P.d[i] === 255) n++; assert(P.w === K.CELL && n > 180 && !edge(P), id + ' ' + d + ' ' + n); }
    for (const a in K.ANIM) { const A0 = K.ANIM[a], seen = new Set(); for (let i = 0; i < A0.n; i++) seen.add(Buffer.from(K.frame('waiter', A0.at + i, 2).d).toString('base64')); assert(seen.size === A0.n, a + ' 只有 ' + seen.size + ' 種'); }
  });
  await test('每一區都有自己的聲音；樓層越高越安靜，頂樓最大聲的是風', () => {
    for (const q of C.areas) if (!q.part) assert(Z.ROOM[q.id], q.id + ' 沒有設定'); const loud = (f) => Math.max(...C.areas.filter((q) => q.f === f && !q.part).map((q) => Z.ROOM[q.id][0])); assert(loud(0) > loud(1) && loud(1) > loud(2) * 5, [loud(0), loud(1), loud(2)].join()); assert(Z.ROOM.roof[2] > 0.6 && Z.ROOM.roof[0] === 0, '屋頂'); for (const s of Z.SPOTS) assert(C.props.some((o) => o.t === s[0]), s[0] + ' 不在地圖上');
  });
  await test('人群的低語：音量固定、不會爆音，每一區都比腳步聲小很多；有說有停，不是一直嗡嗡響', () => {
    const B = Z.babble(16000); Z.babbleRun(B, 1e9); const d = B.d.subarray(0, B.n - 2000), rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length), r = rms(d); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); assert(r > 0.07 && r < 0.13 && pk <= 0.61, '平均 ' + r.toFixed(3) + '、最大 ' + pk.toFixed(2));
    for (const id in Z.ROOM) { const v = r * Z.ROOM[id][0] * (Z.MIX.crowd + Z.MIX.wide); assert(v < 0.03, id + ' 太吵：' + v.toFixed(3)); } const e = []; for (let i = 0; i + 1600 < d.length; i += 1600) e.push(rms(d.subarray(i, i + 1600))); const m = e.reduce((a, b) => a + b) / e.length, sw = Math.sqrt(e.reduce((s, v) => s + (v - m) * (v - m), 0) / e.length) / m; assert(sw > 0.18, '起伏只有 ' + sw.toFixed(2));
  });
  await test('鋼琴每一拍都有音、都在鍵盤的範圍裡；不是一直重複同一段', () => { const a = [], b = []; for (let i = 0; i < 48 * 4; i++) { const n = Z.tune(i); assert(n.length > 0 && n.every((q) => q[0] >= 28 && q[0] <= 96 && q[1] >= 0 && q[1] < Z.BEAT && q[2] > 0), i); (i < 48 ? a : i < 96 ? b : []).push(JSON.stringify(n)); } assert(a.join() !== b.join(), '兩輪一模一樣'); });
  finish();
})();
