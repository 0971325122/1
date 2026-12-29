'use strict';
/*
 * PIXEL ARENA - 東京（V0.60）的量測：夢魘在塔上、月台上的行為。
 *   node tools/bots-tokyo.js tower [場數 40]     塔上一對一：掉下去幾人、被推的／自己掉的、貼著邊緣的時間、守在裡面不追出去幾次、主動推幾次
 *   node tools/bots-tokyo.js train [場數 40]     月台上一對一，車快進站：被撞死幾人（其中算對手擊殺的）、上車逃走幾次
 *   node tools/bots-tokyo.js match [分鐘 4] [等級 nightmare] [模式 clash]     一般對戰：各層待多久、掉下去、被撞、坐車幾次
 */
const { Room } = require('../server/room.js'), Lv = require('../server/botlevels.js'), W = require('../shared/weapons.js'), CH = require('../shared/characters.js'), MAPS = require('../shared/maps.js'), { LocalServer } = require('../server/local.js');
const K = MAPS.byId.tokyo.tokyo, T = 16, CX = K.fall.tx, CY = K.fall.ty, MY = K.station[1], kind = process.argv[2] || 'tower', N = +process.argv[3] || 40;
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const list = CH.list.filter((c) => !c.npc && !c.test && !c.retired && !c.boss && !c.ties);
if (kind === 'match') {
  const s = new LocalServer({ bots: 7, level: process.argv[4] || 'nightmare', defer: (f) => f() }), k = s.socket(), F = [0, 0, 0, 0]; k.connect(); k.emit('join', { mode: process.argv[5] || 'clash', map: 'tokyo', name: 'x' }, () => {}); const r = s.room, why = {};
  for (let i = 0; i < 1800 * N; i++) { s.step(); for (const p of r.players.values()) if (p.alive && (p.bot || p.fill)) F[Math.max(0, K.floorAt(p.x, p.y))]++; }
  const all = F.reduce((a, b) => a + b, 0); console.log('街道 ' + (F[0] / all * 100).toFixed(1) + '%、地鐵站 ' + (F[1] / all * 100).toFixed(1) + '%、塔上 ' + (F[2] / all * 100).toFixed(1) + '%、車上 ' + (F[3] / all * 100).toFixed(1) + '%；掉下去 ' + r.tk.falls + '、被撞 ' + r.tk.crushed + '、坐車 ' + r.tk.rides); process.exit();
}
const S = { n: 0, dead: 0, fell: 0, pushed: 0, self: 0, rim: 0, ticks: 0, shoves: 0, waits: 0, rides: 0, crushed: 0, cred: 0, err: 0 }, who = {};
for (let g = 0; g < N; g++) {
  const rnd = seeded(500 + g), old = Math.random; Math.random = rnd; const room = new Room('t', { testHooks: true, map: 'tokyo', mode: 'ffa', maxPlayers: 4 });
  const ps = [list[g % list.length], list[(g * 5 + 3) % list.length]].map((c, i) => { const p = room.addPlayer({ id: 's' + g + i, emit() {} }, 'n' + i, { loadout: W.Loadout.normalize({ c: c.id, t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } }) }); p.bot = true; return p; }), bs = ps.map((p) => Lv.make(room, p, 'nightmare', rnd));
  const step = () => { for (const b of bs) b.tick(); room.step(); const E = room.events; for (const e of E) if (e[0] === 'die') { S.dead++; if (e[3] === W.weaponConfig.index.towerfall) { S.fell++; if (e[2]) S.pushed++; else { S.self++; who[ps.find((p) => p.id === e[1]).chr.name] = 1; } } if (e[3] === W.weaponConfig.index.lasttrain) { S.crushed++; if (e[2]) S.cred++; } } room.broadcast(); };
  for (let i = 0; i < 4; i++) step(); const a = rnd() * 6.28, spots = kind === 'tower' ? [[CX + Math.cos(a) * 108, CY + Math.sin(a) * 108], [CX - Math.cos(a) * 108, CY - Math.sin(a) * 108]] : [[(8 + rnd() * 12) * T, (MY + 3) * T], [(12 + rnd() * 12) * T, (MY + 4.4) * T]];
  ps.forEach((p, i) => { p.x = spots[i][0]; p.y = spots[i][1]; p.hFrom = room.tick; p.invulnUntil = 0; p.respawnAt = 1e9; }); if (kind === 'train') { room.debug(ps[0], { cmd: 'tokyo', next: 4 + rnd() * 5 }); ps[g % 2].hp *= 0.45; }
  for (let i = 0; i < 30 * 18 && ps.every((p) => p.alive); i++) { step(); for (const p of ps) if (p.alive && K.floorAt(p.x, p.y) === 2) { S.ticks++; if (room.map.sunk(p.x, p.y) > -4) S.rim++; } }
  for (const b of bs) { S.shoves += b.stats.shoves || 0; S.waits += b.stats.towerWaits ? 1 : 0; S.rides += b.stats.rides || 0; S.err += b.stats.errors || 0; if (b.lastError) console.log(b.lastError.stack.slice(0, 300)); } S.n++; Math.random = old;
}
console.log(kind === 'tower' ? S.n + ' 場：死 ' + S.dead + '，掉下去 ' + S.fell + '（被推 ' + S.pushed + '、自己 ' + S.self + ' ' + Object.keys(who) + '）；貼著邊緣 ' + (S.rim / Math.max(1, S.ticks) * 100).toFixed(1) + '%；主動推 ' + S.shoves + ' 次；守在裡面不追 ' + S.waits + ' 人；出錯 ' + S.err : S.n + ' 場：死 ' + S.dead + '，被電車撞死 ' + S.crushed + '（算擊殺 ' + S.cred + '）；想上車逃走 ' + S.rides + ' 次；出錯 ' + S.err);
