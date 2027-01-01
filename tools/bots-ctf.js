'use strict';
/*
 * PIXEL ARENA V0.69 - 量奪旗：真的打那個模式（自己的地圖、補給、復活），兩隊都是電腦。
 *
 *   node tools/bots-ctf.js [A 隊難度 nightmare] [B 隊難度 nightmare] [每隊幾人 3] [場數 40] [種子 1] [地圖，省略 = 輪流]
 *       兩隊的角色、投擲物、裝備一模一樣，每一種開場打兩場（第二場兩隊換邊、換進房間的先後）。五成 = 一樣強。
 *       另外印：平均幾分、多久結束、拿旗幾次、得分幾次、送回幾次、延長幾場、左邊那一隊贏幾成（兩邊公不公平）。
 *   環境變數 FK=duel=200/guard=0 … = 暫時換掉 server/mind-flag.js 的 KNOB（A、B 兩隊的夢魘都會換）。
 *   環境變數 PAR = 同時開幾個行程（預設 4）。誤差是 95% 信賴區間。
 */
const { spawn } = require('child_process');
function one(C, lv, n, seed, g, swap, only) {
  const { G, Lv, seeded, gearOf, everyone } = C, R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const maps = only ? [only] : G.MAPS.order, room = new G.Room('ctf', { maxPlayers: 16, mode: 'ctf', map: maps[g % maps.length], hooks: {}, team: 0, testHooks: true }), K = room.ctf; K.sync = () => {};
  const pool = everyone.slice(), cast = []; while (cast.length < n) cast.push(pool.splice(Math.floor(S() * pool.length), 1)[0]); const kit = Math.floor(S() * 6), P = [], flip = Math.floor(S() * 2);
  K.flip = flip; K.flags = [K.fresh(0), K.fresh(1)];
  for (let i = 0; i < n; i++) for (const s of (i + (swap ? 1 : 0)) % 2 ? [1, 0] : [0, 1]) { const side = swap ? 1 - s : s, p = room.addPlayer({ id: 'c' + side + i, emit() {} }, '電腦·' + 'AB'[side] + i, { loadout: gearOf(G, cast[i], kit + i), team: s, fill: true }); p.fill = false; room.nb--; P.push({ p, side, b: Lv.make(room, p, lv[side], R) }); }
  let t = 0, end = null, err = ''; const o = { take: [0, 0], cap: [0, 0], back: [0, 0], auto: 0, drop: 0, say: {} };
  for (const f of ['bots']) K[f] = P.map((q) => q.b);      // 簡單、普通、困難的分工看 sides.bots
  const tick = K.tick.bind(K); K.tick = () => {}; void tick;
  for (; t < 900 * G.CFG.TICK_RATE && !end; t++) {
    for (const q of P) q.b.tick(); room.step();
    for (const e of room.events) {
      if (e[0] === 'end') end = e[5]; if (e[0] === 'hit') { const q = P.find((x) => x.p.id === e[1]); if (q) q.b.hurt(e[2]); }
      const s = e[1] ? P.find((x) => x.p.id === e[1]) : null; if (e[0] === 'cfp') o.take[s.side]++; if (e[0] === 'cfc') o.cap[s.side]++; if (e[0] === 'cfd') o.drop++; if (e[0] === 'cfr') { if (s) o.back[s.side]++; else o.auto++; }
    }
    room.broadcast();
  }
  for (const q of P) if (q.b.lastError && !err) err = q.p.chr.id + ' ' + String(q.b.lastError.stack || q.b.lastError).split('\n').slice(0, 3).join(' | ');
  const sc = end ? [end[1], end[2]] : K.score.slice(); return Object.assign(o, { a: sc[swap ? 1 : 0], b: sc[swap ? 0 : 1], left: sc[flip ? 1 : 0] - sc[flip ? 0 : 1], t: t / G.CFG.TICK_RATE, ot: end ? end[6] : 1, done: !!end, map: room.map.id, err });
}
function child(a) { const C = require('./bots.js').context(), KN = require('../server/mind-flag.js').KNOB; for (const q of (process.env.FK || '').split('/')) { const [k, v] = q.split('='); if (KN[k] !== undefined) KN[k] = +v; } const o = []; for (let g = +a[4]; g < +a[4] + +a[5]; g++) for (const s of [0, 1]) o.push(one(C, [a[0], a[1]], +a[2], +a[3], g, s, a[6])); console.log('\n' + JSON.stringify(o)); }
async function main(a) {
  const lv = [a[0] || 'nightmare', a[1] || 'nightmare'], n = +a[2] || 3, total = +a[3] || 40, seed = +a[4] || 1, map = a[5] || '', jobs = [], out = [], t0 = Date.now(), per = n > 4 ? 1 : 2; for (let g = 0; g < total / 2; g += per) jobs.push([...lv, n, seed, g, Math.min(per, total / 2 - g), map]);
  const work = async () => { while (jobs.length) { const j = jobs.shift(); out.push(...await new Promise((ok) => { let s = ''; const c = spawn(process.execPath, [__filename, '--child', ...j.map(String)], { stdio: ['ignore', 'pipe', 'inherit'] }); c.stdout.on('data', (d) => { s += d; }); c.on('close', () => { try { ok(JSON.parse(s.trim().split('\n').pop())); } catch (e) { console.error('子行程出錯', s.slice(-300)); ok([]); } }); })); } };
  await Promise.all(Array.from({ length: +process.env.PAR || 4 }, work));
  const q = out.length || 1, sum = (f) => out.reduce((s, r) => s + f(r), 0), w = sum((r) => +(r.a > r.b)), l = sum((r) => +(r.a < r.b)), N = Math.max(1, w + l), p = w / N, L = sum((r) => +(r.left > 0)), av = (f) => (sum(f) / q).toFixed(1);
  console.log(`奪旗 ${n} 對 ${n}　${lv[0]} 對 ${lv[1]}　${out.length} 場　種子 ${seed}：贏 ${w}、輸 ${l}、平手 ${q - w - l} → ${(p * 100).toFixed(1)}% ±${(196 * Math.sqrt(p * (1 - p) / N)).toFixed(1)}　比分 ${av((r) => r.a)} 對 ${av((r) => r.b)}　平均 ${av((r) => r.t)} 秒　左邊贏 ${(L / N * 100).toFixed(0)}%（量了 ${((Date.now() - t0) / 1000).toFixed(0)} 秒）`);
  console.log(`  每場：拿旗 ${av((r) => r.take[0])}／${av((r) => r.take[1])}、得分 ${av((r) => r.cap[0])}／${av((r) => r.cap[1])}、送回 ${av((r) => r.back[0])}／${av((r) => r.back[1])}、自己回去 ${av((r) => r.auto)}、掉旗 ${av((r) => r.drop)}、延長 ${sum((r) => r.ot)} 場、15 分鐘還沒完 ${sum((r) => +!r.done)} 場`);
  const e = out.find((r) => r.err); if (e) console.log('  !! ' + e.err);
}
if (process.argv[2] === '--child') child(process.argv.slice(3)); else main(process.argv.slice(2));
module.exports = { one };
