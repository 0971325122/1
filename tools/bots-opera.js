'use strict';
/*
 * PIXEL ARENA - 量歌劇院（V0.54）：水晶燈多久掉一次、砸死幾人，面具有沒有人撿，幾個角色在這張地圖上是不是特別吃香或不能玩。
 *
 *   node tools/bots-opera.js lamp <難度> <幾人> <模式 ffa|clash|timed…> <幾場> [種子 1]
 *   node tools/bots-opera.js chars <角色,角色…> <難度> <每個角色幾場> [種子 1] [模式 timed]
 *       一場 6 人自由混戰 5 分鐘：這個角色加另外五個隨機的正式角色。同一批對手、同一批種子在歌劇院和原本五張地圖上各打一次，
 *       比「他拿到全場幾成的擊倒」（6 人平均是 16.7%）和「擊倒 ÷ 死亡」。
 * 亂數有種子，同一份程式、同一條指令每次結果都一樣。
 */
const ctx = require('./bots.js').context(), { G, Lv, seeded, gearOf, everyone } = ctx, TICK = G.CFG.TICK_RATE, LAMP_W = G.W.weaponConfig.index.chandelier;

function match(map, mode, list, level, secs, seed) {
  const R = seeded(seed); Math.random = R;
  const room = new G.Room('opera', { maxPlayers: 16, mode, map, hooks: {}, level, team: list.length }), B = [], o = { secs, falls: 0, dead: 0, hurt: 0, near: 0, masks: 0, gaps: [], up: 0, errs: 0, kd: list.map(() => [0, 0, 0]), kills: 0, bots: {} };
  list.forEach((c, i) => { const p = room.addPlayer({ id: 'o' + i, emit() {} }, 'P' + i, { loadout: gearOf(G, c, i + seed) }); B.push({ p, b: Lv.make(room, p, level, R) }); });
  let on = -1, ready = 0;
  for (let n = 0; n < (secs + 5) * TICK; n++) {
    for (const q of B) q.b.tick();
    room.step(); const t = room.time; if (room.match.state === 2) break; if (on < 0 && room.match.state === 1) on = ready = t;
    for (const e of room.events) {
      if (e[0] === 'hit') { const q = B.find((x) => x.p.id === e[1]); if (q) q.b.hurt(e[2]); if (e[7] === LAMP_W && e[3] > 0) o.hurt++; }
      if (e[0] === 'die') { const v = B.findIndex((x) => x.p.id === e[1]), a = B.findIndex((x) => x.p.id === e[2]); if (v >= 0) { o.kills++; o.kd[v][1]++; } if (a >= 0 && a !== v) o.kd[a][0]++; if (e[3] === LAMP_W) { o.dead++; if (v >= 0) o.kd[v][2]++; } }
      if (e[0] === 'lmf') { o.falls++; o.gaps.push(t - ready); } if (e[0] === 'lmc') o.near += e[4].length;
      if (e[0] === 'hfg') o.masks++;
    }
    if (room.lamp) { if (room.lamp.ph === 0) o.up++; else ready = t; }
    room.broadcast();
  }
  o.up /= TICK; for (const q of B) { o.errs += q.b.stats.errors || 0; if (q.b.lastError) o.err = q.b.lastError.stack; for (const k of ['lampShots', 'lampLures', 'lampFalls']) o.bots[k] = (o.bots[k] || 0) + (q.b.stats[k] || 0); }
  return o;
}
const pickSix = (S, first, n) => { const pool = everyone.filter((c) => c !== first), l = first ? [first] : []; while (l.length < n) l.push(pool.splice(Math.floor(S() * pool.length), 1)[0]); return l; };

const [what, ...a] = process.argv.slice(2);
if (what === 'lamp') {
  const [level, K, mode, N, seed] = [a[0] || 'nightmare', +a[1] || 6, a[2] || 'ffa', +a[3] || 4, +a[4] || 1]; let s = 0, f = 0, d = 0, hurt = 0, near = 0, masks = 0, errs = 0, kills = 0, gaps = [], err = null; const bots = {};
  for (let g = 0; g < N; g++) { const S = seeded(seed * 31 + g * 977), o = match('opera', mode, pickSix(S, null, K), level, 300, seed * 7919 + g); s += o.secs; f += o.falls; d += o.dead; hurt += o.hurt; near += o.near; masks += o.masks; errs += o.errs; kills += o.kills; gaps = gaps.concat(o.gaps); err = err || o.err; for (const k in o.bots) bots[k] = (bots[k] || 0) + o.bots[k]; }
  gaps.sort((x, y) => x - y); const avg = gaps.reduce((x, y) => x + y, 0) / (gaps.length || 1);
  console.log(`${level} ${K} 人 ${mode} ${N} 場（各 5 分鐘）：掉 ${f} 次 = 平均 ${(s / Math.max(1, f)).toFixed(0)} 秒一次；掛好之後平均撐 ${avg.toFixed(0)} 秒（中位數 ${(gaps[gaps.length >> 1] || 0).toFixed(0)}）；直接砸中 ${near} 人、受傷 ${hurt} 人次、砸死 ${d} 人（每次 ${(d / Math.max(1, f)).toFixed(2)}，全部 ${kills} 次擊倒的 ${(100 * d / Math.max(1, kills)).toFixed(1)}%）；撿面具 ${masks} 次；`
    + `夢魘主動打燈 ${bots.lampShots || 0}、引人 ${bots.lampLures || 0}；出錯 ${errs}`); if (err) console.log(err);
} else if (what === 'raw') {      // 給平行跑的時候合併用：每一場一行
  const [level, K, mode, N, seed] = [a[0], +a[1], a[2], +a[3], +a[4]]; for (let g = 0; g < N; g++) { const S = seeded(seed * 31 + g * 977); console.log(JSON.stringify(match('opera', mode, pickSix(S, null, K), level, 300, seed * 7919 + g))); }
} else if (what === 'chars') {
  const [chars, level, N, seed] = [a[0].split(','), a[1] || 'nightmare', +a[2] || 10, +a[3] || 1], mode = a[4] || 'timed', old = G.MAPS.order.filter((m) => m !== 'opera');
  for (const c of chars) {
    const T = { opera: [0, 0, 0, 0], other: [0, 0, 0, 0] }; let errs = 0;
    for (let g = 0; g < N; g++) for (const k of ['opera', 'other']) { const S = seeded(seed * 131 + g * 977), o = match(k === 'opera' ? k : old[g % old.length], mode, pickSix(S, c, 6), level, 300, seed * 7919 + g * 13), t = T[k]; t[0] += o.kd[0][0]; t[1] += o.kd[0][1]; t[2] += o.kd.reduce((x, y) => x + y[0], 0); t[3] += o.kd[0][2]; errs += o.errs; }
    const f = (t) => `擊倒 ${t[0]}、死亡 ${t[1]}（${(t[0] / Math.max(1, t[1])).toFixed(2)}），佔全場 ${(100 * t[0] / Math.max(1, t[2])).toFixed(1)}%`;
    console.log(`${c.padEnd(10)} 歌劇院 ${f(T.opera)}，被燈砸死 ${T.opera[3]}　|　其他五張 ${f(T.other)}　${errs ? '出錯 ' + errs : ''}`);
  }
} else console.log(require('fs').readFileSync(__filename, 'utf8').split('*/')[0]);
