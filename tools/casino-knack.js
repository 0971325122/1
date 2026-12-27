'use strict';
/*
 * PIXEL ARENA - 專屬千術划不划算（V0.57）：node tools/casino-knack.js [哪一招，不給 = 全部] [幾個晚上，預設 60]
 *
 * 手感、疑心、露餡、夢魘的指認、被抓的懲罰都是伺服器真正的那一份；好處照每一招真正的算法抽一次。一晚 60 分鐘，紫水晶會員、身上 1,000 籌碼，同桌兩位夢魘。
 *   挑時機 = 沒有人盯著、疑心 20 以下才用；好了就用 = 冷卻一到就用。手感 40% 完美、50% 普通、10% 失手。
 * 好處：優雅紳士 = 對方身上（2,000 籌碼）的 5%；歌劇魅影 = 一次不留破綻的磁力控制（押 100）；夢魘馬走真正的賽馬：站在馬廄後門把馬帶進去、開跑的時候回看台（旁邊站著兩位夢魘），押 250 獨贏在算起來最划算的那一匹；挑時機 = 馬伕走開、20 分鐘內沒有換過才用。被抓到的那一場賭注、身上六成、罰金、贖馬都算進損失。
 */
const G = require('../shared/gamble.js'), C = require('../shared/casino.js'), K = require('../shared/knack.js'), { Room } = require('../server/room.js'), { Loadout } = require('../shared/weapons.js');
const ONLY = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : '', NIGHTS = +process.argv[3] || 60, rnd = Math.random;
const magnet = () => { const n = 6, L = 38; return rnd() < 2 * n / L ? 100 / n * 36 - 100 : -100; };
const STAKE = 250;
const PLAN = { gent: ['phantom', () => 100], opera: ['phantom', magnet], steed: ['dullahan', null] };
function night(id, always) {
  const [char, gain] = PLAN[id], r = new Room('sim', { testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }), pit = r.casino.pit, S = pit.cheat, N = S.knack, d = C.tables.find((t) => t.game === 'amer'), t = pit.tables[d.i]; r.casino.law.frozen = true; r.casino.law.ready = true; pit.patrons.max = 0; for (const q of pit.tables) if (q !== t) q.tick = () => {}; N.beaten = () => {};
  const p = r.addPlayer({ id: 's', emit() {} }, 'p', { loadout: Loadout.normalize({ c: char, t: 'frag', e: {} }), rk: 'k' }), z = r.casino.enter(p, { test: false }); r.spawn(p); z.base = z.lv = 2; z.in = true; z.chips = 1000; const foes = ['vampire', 'conductor'].map((who) => pit.patrons.add({ who, lv: 3 })), o = { n: 0, gain: 0, caught: 0, lost: 0, hit: 0 }; let ban = 0;
  const seat = () => [p, ...foes.map((g) => g.z)].forEach((q, i) => { if (q.cz.seat) return; q.cz.chips = q === p ? q.cz.chips : 2000; q.x = d.seats[i].x; q.y = d.seats[i].y; pit.sit(q, d); }); const real = N.caught; N.caught = function (q, rec, by) { if (q !== p) return real.call(this, q, rec, by); const c = z.chips; real.call(this, q, rec, by); o.caught++; o.lost += c - z.chips + 80; z.chips = 1000; z.stars = 0; z.base = z.lv = 2; ban = r.time + 60; if (N.st(p).n >= 2) ban = 1e9; N.locked.clear(); N.banned.clear(); return true; };      // 四星的罰金 80；第二次被抓，這一晚結束
  for (let now = 1; now < 3600; now += 0.25) { r.time = now; pit.tick(now); r.events.length = 0; if (now < ban) continue; if (Math.floor(now * 4) % 8 === 0) { for (const g of foes) { g.state = 'sit'; g.left = 99; } seat(); } const k = N.st(p), c = S.st(p); if (!z.seat || c.mg || now < (k.cd.fake || 0)) continue; if (!always && (S.watchers(p).length || c.susp > 20)) continue;
    const q = K.byId[id], u = rnd(), T = u < 0.4 ? 0 : u < 0.9 ? 1 : 2; k.cd.fake = now + K.RULES.cool; const f = N['do_' + id]; N['do_' + id] = () => ({}); N.perform(p, q.i, foes[0].z.id, 2, T); N['do_' + id] = f; o.n++; if (T < 2) { const v = gain(); o.gain += v; o.hit++; } }
  return o;
}
// 夢魘馬：真正的賽馬一場一場跑
function races(always) {
  const r = new Room('sim', { testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }), pit = r.casino.pit, S = pit.cheat, N = S.knack, B = pit.race, Q = K.byId.steed; r.casino.law.frozen = true; r.casino.law.ready = true; pit.patrons.max = 0; for (const q of pit.tables) if (q !== B) q.tick = () => {}; N.beaten = () => {};
  const p = r.addPlayer({ id: 's', emit() {} }, 'p', { loadout: Loadout.normalize({ c: 'dullahan', t: 'frag', e: {} }), rk: 'k' }), z = r.casino.enter(p, { test: false }); r.spawn(p); const reset = () => { z.base = z.lv = 3; z.credit = G.TIERS[3].credit; z.chips = 1000; z.stars = 0; }; reset(); z.in = true;
  const door = C.doors.find((q) => q.id === 'stable').leafBox, D = { x: door.x + 34, y: door.y + door.h / 2 }, V = { x: C.TRACK.x, y: C.TRACK.y + 200 }, foes = ['vampire', 'conductor'].map((who) => pit.patrons.add({ who, lv: 3 })), o = { n: 0, in: 0, win: 0, gain: 0, caught: 0, lost: 0 }; let ban = 0, bet = null;
  const real = N.caught; N.caught = function (q, rec, by) { if (q !== p) return real.call(this, q, rec, by); const c = z.chips; real.call(this, q, rec, by); o.caught++; o.lost += c - z.chips + 80 + K.RULES.steed.ransom + (bet ? STAKE : 0); bet = null; N.st(p).horse = false; reset(); if (N.st(p).n >= 2) ban = 1e9; N.banned.clear(); return true; };
  for (let now = 1; now < 3600; now += 0.25) {
    r.time = now; const at = N.horse && !N.horse.in ? D : V; p.x = at.x; p.y = at.y; foes.forEach((g, i) => { g.z.x = V.x + 40 + i * 30; g.z.y = V.y; g.at = 1e9; g.state = 'sit'; g.left = 99; }); pit.tick(now); r.events.length = 0; if (ban) continue;
    if (B.phase === 'run' && B.R.order && bet && bet.n === B.n) { if (B.R.order[0] === bet.k) { o.win++; o.gain += STAKE * (bet.odds - 1); } else o.gain -= STAKE; bet = null; }      // 名次抽出來就算；之後才被抓的另外算損失
    if (N.horse && N.horse.in && B.phase === 'open' && !bet) { bet = { n: B.n, k: N.horse.k, odds: B.odds[N.horse.k] }; o.in++; }
    if (B.phase !== 'open' || N.horse || bet || S.st(p).mg) continue; if (!always && (N.steeds(p) || now % 70 < 48 || now % 70 > 58)) continue;
    let k = 0, b = -1; for (let i = 0; i < 6; i++) { const w = B.hs.map((h, j) => G.power(h, 0) * (j === i ? K.RULES.steed.power : 1)), e = w[i] / w.reduce((x, y) => x + y) * B.odds[i]; if (e > b) { b = e; k = i; } }
    p.x = D.x; p.y = D.y; if (N.lack(p, Q.i, k, 1)) continue; const u = rnd(); N.perform(p, Q.i, k, 1, u < 0.4 ? 0 : u < 0.9 ? 1 : 2); o.n++;
  }
  return o;
}
module.exports = { night, races, PLAN };
if (require.main === module) {
  console.log(NIGHTS + ' 個晚上。一般千術對照：磁力控制每次平均 +85（押 100，成功的時候）');
  if (!ONLY || ONLY === 'steed') { console.log('\n夢魘馬（一次押 ' + STAKE + '）'); for (const always of [false, true]) { const l = Array.from({ length: NIGHTS }, () => races(always)), s = (k) => l.reduce((a, q) => a + q[k], 0), n = s('n'); console.log('  ' + (always ? '好了就用' : '挑時機　') + '：一晚 ' + (n / NIGHTS).toFixed(1) + ' 次、帶得進去 ' + (s('in') / n * 100).toFixed(0) + '%、進去之後贏 ' + (s('win') / s('in') * 100).toFixed(0) + '%、被抓 ' + (s('caught') / n * 100).toFixed(0) + '%；算上損失，平均每次 ' + ((s('gain') - s('lost')) / n).toFixed(0) + '、一晚 ' + ((s('gain') - s('lost')) / NIGHTS).toFixed(0)); } }
  for (const id of Object.keys(PLAN)) { if (id === 'steed' || (ONLY && ONLY !== id)) continue; let g = 0; for (let i = 0; i < 2e5; i++) g += PLAN[id][1](); console.log('\n' + K.byId[id].name + '　成功一次平均 +' + (g / 2e5).toFixed(0)); for (const always of [false, true]) { const l = Array.from({ length: NIGHTS }, () => night(id, always)), s = (k) => l.reduce((a, q) => a + q[k], 0), n = s('n'); console.log('  ' + (always ? '好了就用' : '挑時機　') + '：一晚 ' + (n / NIGHTS).toFixed(1) + ' 次、被抓 ' + (s('caught') / n * 100).toFixed(0) + '%、被抓一次平均損失 ' + (s('caught') ? (s('lost') / s('caught')).toFixed(0) : 0) + '；算上損失，平均每次 ' + (g / 2e5 * s('hit') / n - s('lost') / n).toFixed(0)); } }
  setTimeout(() => process.exit(0), 50);
}
