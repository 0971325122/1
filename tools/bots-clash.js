'use strict';
/*
 * PIXEL ARENA V0.68 - 量一個角色在「團隊擊倒賽」裡值多少：真的打那個模式（自己的地圖、補給、復活、目標分數），兩隊都是夢魘。
 *
 *   node tools/bots-clash.js <角色> [每隊幾人 3] [場數 200] [種子 1] [難度 nightmare]
 *       A 隊有這個角色，B 隊同一個位子換成另一個隨機的正式角色；其餘的人兩隊一模一樣（角色、投擲物、裝備）。五成 = 和一般角色差不多。
 *       每一種開場打兩場，第二場兩隊互換邊和進房間的先後。地圖輪流用（東京、歌劇院除外：規則不一樣）。
 *   誤差是 95% 信賴區間。最多同時開 4 個行程（環境變數 PAR）。MUST=角色,角色 = 兩隊固定都有這幾個。
 *   node tools/bots-clash.js --plain … 只印一行（給調數字用）
 */
const path = require('path'), { spawn } = require('child_process');
function one(C, who, n, lv, seed, g, swap) {
  const { G, Lv, seeded, gearOf, everyone } = C, R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const maps = G.MAPS.order.filter((m) => m !== 'tokyo' && m !== 'opera' && m !== 'trench'), room = new G.Room('clash', { maxPlayers: 16, mode: 'clash', map: maps[g % maps.length], hooks: {}, team: 0, testHooks: true }), K = room.sides; K.sync = () => {};
  const must = process.env.MUST ? process.env.MUST.split(',') : [], pool = everyone.filter((c) => c !== who && !must.includes(c)), take = () => pool.splice(Math.floor(S() * pool.length), 1)[0], rest = must.slice(0, n - 1); while (rest.length < n - 1) rest.push(take());
  const foil = take(), kit = Math.floor(S() * 6), P = [];
  for (let i = 0; i < n; i++) for (const s of i % 2 ? [1, 0] : [0, 1]) {
    const side = swap ? 1 - s : s, c = i ? rest[i - 1] : side ? foil : who, p = room.addPlayer({ id: 'c' + side + i, emit() {} }, '電腦·' + 'AB'[side] + i, { loadout: gearOf(G, c, kit + i), team: s, fill: true }); p.fill = false; room.nb--; P.push({ p, side, b: Lv.make(room, p, lv, R) });
  }
  let t = 0, end = null, errs = 0; const stat = {}; for (; t < 420 * G.CFG.TICK_RATE && !end; t++) {
    for (const o of P) o.b.tick(); room.step();
    for (const e of room.events) { if (e[0] === 'end') end = K.score.slice(); if (e[0] === 'hit') { const o = P.find((x) => x.p.id === e[1]); if (o) o.b.hurt(e[2]); } }
    room.broadcast();
  }
  const sc = end || K.score.slice(); for (const o of P) { errs += o.b.stats ? o.b.stats.errors || 0 : 0; if (o.b.lastError && !stat.err) stat.err = String(o.b.lastError.stack || o.b.lastError).split('\n').slice(0, 3).join(' | '); if (!o.side && o.p.chr.id === who && o.b.stats) for (const k in o.b.stats) if (/^ru/.test(k)) stat[k] = (stat[k] || 0) + o.b.stats[k]; }
  const me = P.find((o) => !o.side && o.p.chr.id === who); return { a: sc[swap ? 1 : 0], b: sc[swap ? 0 : 1], t: t / G.CFG.TICK_RATE, foil, errs, stat, d: me ? me.p.deaths : 0 };
}
function child(a) {
  const C = require('./bots.js').context(), K = require('../server/mind-ruyi.js').KNOB; if (process.env.RY_KNOB) for (const q of process.env.RY_KNOB.split('/')) { const [k, v] = q.split('='); if (K[k] !== undefined) K[k] = +v; }
  const [who, n, from, cnt, seed, lv] = a, o = []; for (let g = +from; g < +from + +cnt; g++) for (const s of [0, 1]) o.push(one(C, who, +n, lv, +seed, g, s)); console.log('\n' + JSON.stringify(o));
}
async function main(a) {
  const plain = a[0] === '--plain'; if (plain) a.shift(); const who = a[0], n = +a[1] || 3, total = +a[2] || 200, seed = +a[3] || 1, lv = a[4] || 'nightmare', per = n > 4 ? 2 : 4, jobs = [], out = []; for (let g = 0; g < total / 2; g += per) jobs.push([who, n, g, Math.min(per, total / 2 - g), seed, lv]);
  const t0 = Date.now(), work = async () => { while (jobs.length) { const j = jobs.shift(); out.push(...await new Promise((ok) => { let s = ''; const c = spawn(process.execPath, [__filename, '--child', ...j.map(String)], { stdio: ['ignore', 'pipe', 'inherit'] }); c.stdout.on('data', (d) => { s += d; }); c.on('close', () => { try { ok(JSON.parse(s.trim().split('\n').pop())); } catch (e) { console.error('子行程出錯', s.slice(-300)); ok([]); } }); })); } };
  await Promise.all(Array.from({ length: +process.env.PAR || 4 }, work));
  let w = 0, l = 0, d = 0, sa = 0, sb = 0, T = 0, er = 0, de = 0; const st = {}; for (const r of out) { if (r.a > r.b) w++; else if (r.a < r.b) l++; else d++; sa += r.a; sb += r.b; T += r.t; er += r.errs; de += r.d; for (const k in r.stat) if (k === 'err') st.err = r.stat.err; else st[k] = (st[k] || 0) + r.stat[k]; }
  const N = w + l, p = w / Math.max(1, N), ci = 196 * Math.sqrt(p * (1 - p) / Math.max(1, N)), q = out.length || 1;
  console.log(`團隊擊倒賽 ${n} 對 ${n}　有「${who}」對 沒有　${out.length} 場　種子 ${seed}：贏 ${w}、輸 ${l}、平手 ${d} → ${(p * 100).toFixed(1)}% ±${ci.toFixed(1)}　平均比分 ${(sa / q).toFixed(1)} 對 ${(sb / q).toFixed(1)}　平均 ${(T / q).toFixed(0)} 秒　他每場倒下 ${(de / q).toFixed(1)} 次${er ? '　!! 程式出錯 ' + er : ''}（量了 ${((Date.now() - t0) / 1000).toFixed(0)} 秒）`);
  const ks = Object.keys(st).filter((k) => k !== 'err' && k !== 'ruStay'); if (ks.length) console.log('  每場：' + ks.map((k) => k + ' ' + (st[k] / q).toFixed(1)).join('、')); if (st.err) console.log('  !! ' + st.err);
}
if (process.argv[2] === '--child') child(process.argv.slice(3)); else if (process.argv[2]) main(process.argv.slice(2)); else console.log(require('fs').readFileSync(__filename, 'utf8').split('*/')[0]);
module.exports = { one };
