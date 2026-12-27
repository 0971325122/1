'use strict';
/*
 * PIXEL ARENA - 模擬老實玩、偶爾出千、一直出千，比較平均收入（V0.57）：node tools/casino-cheat.js [哪一種玩法，不給 = 全部] [幾個晚上，預設 24] [一晚幾分鐘，預設 60]
 *
 * 用伺服器真正的賭桌、疑心、破綻、懲罰和夢魘的抓千，只是不走路：直接把時間往前推（每 0.2 秒一次；沒有人的桌子不跑）。同桌坐著兩位夢魘，會盯人、會指認、會驗牌。
 * 一般玩家的假設：紫水晶、身上 1,000 籌碼，每次押一成（不超過上限）；手感 35% 完美、50% 普通、15% 失手。
 *   老實 = 押賭場優勢最小的；換完牌會把換下來的那張丟掉、灌鉛的骰子擲兩三局、偏心的擲十局就換回來、疑心太高就把袖子裡的牌丟掉；偶爾 = 疑心 30 以下、沒有人盯著、離上一次至少四局才出手；一直 = 每一局都出手，不管有沒有人看。
 *   被抓到：罰款照規則；通緝就付罰金（一顆星 20 籌碼）、等 30 秒再坐下。那張桌子不讓坐就換一張。工具照價錢買，被沒收了要再買。
 * 印出來的是每小時平均賺多少籌碼（工具、罰款都算進去）。
 */
const C = require('../shared/casino.js'), G = require('../shared/gamble.js'), X = require('../shared/cheat.js'), { Room } = require('../server/room.js'), { Loadout } = require('../shared/weapons.js');
const { byId: ID, toolAt, TOOLS } = X, ONLY = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : '', NIGHTS = +process.argv[3] || 24, MIN = +process.argv[4] || 60;
const PLAN = {
  jack: { name: '黑傑克：藏牌、換牌', table: 'jack' }, dice: { name: '骰寶：灌鉛骰＋換骰', table: 'sicbo', tool: 'dice' }, bias: { name: '骰寶：偏心＋換骰', table: 'sicbo', tool: 'dice' }, wheel: { name: '美式輪盤：磁力', table: 'amer', tool: 'magnet' }, ball: { name: '美式輪盤：加速球', table: 'amer', tool: 'ball' }
};
function night(kind, style) {
  const Q = PLAN[kind], r = new Room('sim', { testHooks: true, critMode: 'off', maxPlayers: 16, mode: 'casino' }), pit = r.casino.pit, S = pit.cheat, rnd = Math.random; r.casino.law.frozen = true; r.casino.law.ready = true; pit.patrons.max = 0; S.quiet = false; r.map.lineOfSight = () => true;
  const p = r.addPlayer({ id: 's', emit() {} }, 'p', { loadout: Loadout.normalize({ c: 'vampire', t: 'frag', e: {} }), rk: 'k' }), z = r.casino.enter(p, { test: false }); r.spawn(p); z.base = 2; z.credit = 1e6; r.casino.rerank(p); z.base = z.lv = 2; z.in = true; z.chips = 1000;
  const L = C.tables.filter((t) => t.game === Q.table && t.lv <= 2).map((d) => pit.tables[d.i]), out = { net: 0, tricks: 0, caught: 0, rounds: 0 }; for (const q of pit.tables) if (L.indexOf(q) < 0) q.tick = () => {}; const tidy = S.tidy.bind(S); S.tidy = (q, u) => { if (L.indexOf(q) >= 0) tidy(q, u); }; let t = L[0], since = 9, wait = 0, betN = -1, did = -1, spent = 0; const foes = [];
  const foe = () => { const g = pit.patrons.add({ who: ['vampire', 'conductor', 'lich', 'banshee', 'marksman', 'dullahan'][Math.floor(rnd() * 6)], lv: 3 }); g.z.cz.chips = 1e5; return g; }; for (let i = 0; i < 2; i++) foes.push(foe());
  const seatAll = () => { [p, ...foes.map((g) => g.z)].forEach((q, i) => { if (q.cz.seat && q.cz.seat.t === t) return; if (q.cz.seat) pit.up(q); q.x = t.d.seats[i].x; q.y = t.d.seats[i].y; pit.sit(q, t.d); }); };
  const go = (id, a) => { const m = S.begin(p, ID[id].i, a); if (!m || m === true) return; const u = rnd(), off = u < 0.35 ? 0 : u < 0.85 ? (m.p + m.g) / 2 : m.g + 0.04; S.after((m.at - off) * m.dur, () => { if (S.st(p).mg) S.release(p, Math.round((m.at - off) * m.dur * 1000)); if (id === 'swap' && S.st(p).sleeve) S.drop(p, -1); }); out.tricks++; did = t.round; };
  z.chips = 1000; const end = MIN * 60; let now = 1; r.time = 1;
  while (now < end) {
    now = Math.round((now + 0.2) * 10) / 10; r.time = now; pit.tick(now); r.events.length = 0; const c = S.st(p); if (z.chips < 200) { spent += 1000 - z.chips; z.chips = 1000; }      // 補到 1,000：只算淨賺，不算破產
    for (const g of foes) { g.left = 99; if (!g.z.cz.seat) { g.z.cz.chips = 1e5; g.state = 'sit'; } }      // 同桌的兩位夢魘不會走
    if (z.stars) { out.caught++; z.chips -= 20 * z.stars; z.stars = 0; wait = now + 30; } if (now < wait) continue; if (c.search && now > c.search.at + 5) { S.frisk(p); continue; }
    if (!z.seat) { if (S.barred(p, t.d)) { const q = L.find((x) => !S.barred(p, x.d)); if (q) t = q; else { out.shut = now; break; } } /* 每一張都不讓坐了：這一晚到此為止 */ seatAll(); if (!z.seat) { wait = now + 2; } continue; } if (foes.some((g) => !g.z.cz.seat)) seatAll();
    if (style && Q.tool && !S.has(p, Q.tool)) { z.chips -= TOOLS[toolAt[Q.tool]].cost; S.give(p, toolAt[Q.tool]); wait = now + 60; continue; }
    if (t.round !== betN && t.phase === 'bet' && t.until - now < 12) {
      betN = t.round; since++; out.rounds++; const eyes = S.watchers(p).length, want = style === 2 || (style === 1 && since >= 5 && c.susp < 30 && !eyes); let n = Math.max(t.min, Math.min(G.cap(2), Math.floor(z.chips * 0.1))), x = t.cx;
      if (kind === 'jack') { t.act(p, ['b', 0, n]); if (style === 1 && since >= 5 && c.susp < 30 && !eyes) t.want = true; } else {
        if (want && kind === 'wheel') { go('magnet', t.g.wheel[Math.floor(rnd() * 38)]); since = 0; } if (want && kind === 'ball') { go('fastball'); since = 0; }
        if (kind === 'dice' || kind === 'bias') { if (want && !x.fake) { if (!c.tune) go(kind === 'dice' ? 'load' : 'bias', 6); else go('dswap'); since = 0; } else if (style === 1 && x.fake && x.fake.by === p && (x.fake.n || 0) >= (kind === 'dice' ? (eyes ? 3 : 2) : 10 + eyes)) go('dswap'); }
        S.after(2.6, () => { if (t.phase !== 'bet' || !z.seat || t.bets.has(p)) return; const y = t.cx; n = Math.min(n, G.cap(2), z.chips); if (y.mag && y.mag.by === p) { const k = Math.floor(n / 6); if (k >= t.min) for (const q of y.mag.l) t.put(p, t.g.at['n' + q], k); else t.put(p, t.g.at['n' + y.mag.l[2]], n); } else if (y.fake && y.fake.by === p && y.fake.kind !== 'plain') t.put(p, t.g.at.p6, n); else if (t.g.at.big !== undefined) t.put(p, t.g.at.big, n); else if (y.ball && y.ball.by === p) t.put(p, t.g.at.red, t.min); else t.put(p, t.g.at.red, n); });
      }
    }
    if (kind === 'ball' && t.phase === 'spin' && t.cx.ball && t.cx.ball.by === p && t.cx.ball.hint && !t.cx.ball.done) S.late(p, Math.max(t.min, Math.min(Math.floor((G.cap(2) - t.min) / 12), Math.floor(z.chips * 0.6 / 12))));
    if (kind === 'jack' && t.phase === 'play' && !c.mg) { const s = t.seatOf(p); if (s && t.turn === s.i && s.hands[t.hand]) { const h = s.hands[t.hand], up = t.house[0], can = t.can(s), eyes = S.watchers(p).length, ok = style === 2 || (style === 1 && !eyes && (c.sleeve ? c.susp < 64 : c.susp < 24 && since >= 5)); if (style === 1 && c.sleeve && c.susp >= 64) S.drop(p, -1); if (ok && did !== t.round) { if (c.sleeve && !S.lack(p, ID.swap.i) && S.bestSwap(p, t, [c.sleeve.c]) && G.points(h.c).n < 20) { go('swap'); since = 0; continue; } if (!c.sleeve) { go('palm'); since = style === 1 ? 3 : 0; continue; } } t.move(s, G.basic(h.c, up, can.d, can.p)); } }
  }
  out.net = z.chips - 1000 - spent; out.caughtN = S.st(p).caught; return out;
}
module.exports = { night, PLAN };
if (require.main === module) {
  console.log(NIGHTS + ' 個晚上、每晚 ' + MIN + ' 分鐘；數字是每小時平均淨賺的籌碼（±95% 誤差）');
  for (const k of Object.keys(PLAN)) { if (ONLY && ONLY !== k) continue; console.log('\n' + PLAN[k].name); ['老實玩', '偶爾出千', '一直出千'].forEach((n, style) => { const l = Array.from({ length: NIGHTS }, () => night(k, style)), m = (f) => l.reduce((a, q) => a + f(q), 0) / l.length, h = 60 / MIN, net = m((q) => q.net) * h, sd = Math.sqrt(m((q) => Math.pow(q.net * h - net, 2)) / l.length) * 1.96; console.log('  ' + n + '：' + (net >= 0 ? '+' : '') + net.toFixed(0) + ' ±' + sd.toFixed(0) + '　每小時 ' + (m((q) => q.rounds) * h).toFixed(0) + ' 局、出手 ' + (m((q) => q.tricks) * h).toFixed(1) + ' 次、被抓 ' + (m((q) => q.caught) * h).toFixed(1) + ' 次'); }); }
  setTimeout(() => process.exit(0), 50);
}
