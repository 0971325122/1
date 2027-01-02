'use strict';
/*
 * PIXEL ARENA - 量一個角色在自由混戰裡的表現（V0.63 量林德蠕龍的時候加的；單挑、組隊用 tools/bots.js）。不開伺服器，在 Node 裡讓電腦互打。
 *
 *   node tools/bots-ffa.js <難度> <角色> [場數 40] [秒 120] [幾名 6] [種子 1]
 *
 * 自由混戰：<角色> 加上隨機的其他正式角色（不重複、不含樂團指揮），全部同一個難度，打固定的秒數，倒下 3 秒復活。
 * 記每一場：他的擊倒、倒下、名次（照擊倒數，同分算平均名次）、是不是第一（並列第一照人數分）。對照：隨機抽到的其他角色同樣的數字。
 * 亂數有種子，同一份程式、同一條指令每次結果都一樣。
 */
const path = require('path'); const root = path.join(__dirname, '..');
const G = { CFG: require(path.join(root, 'shared/config.js')), MAPS: require(path.join(root, 'shared/maps.js')), CH: require(path.join(root, 'shared/characters.js')), W: require(path.join(root, 'shared/weapons.js')), Bots: require(path.join(root, 'server/bots.js')), Room: require(path.join(root, 'server/room.js')).Room };
const Lv = require(path.join(root, 'server/botlevels.js'));
const seeded = (seed) => { let s = seed >>> 0; const f = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return f; };
const level = process.argv[2], hero = process.argv[3], N = +process.argv[4] || 40, SECS = +process.argv[5] || 120, K = +process.argv[6] || 6, seed = +process.argv[7] || 1;
if (!level || !G.CH.get(hero)) { console.log('用法： node tools/bots-ffa.js <難度> <角色> [場數 40] [秒 120] [幾名 6] [種子 1]'); process.exit(1); }
const pool = G.CH.list.filter((c) => !c.test && !c.npc && !c.retired && c.id !== 'conductor' && c.id !== hero).map((c) => c.id);
const gear = (c, i) => { const l = G.Bots.ARCHETYPES.filter((a) => a.c === c), a = l.length ? l[i % l.length] : { t: 'frag', e: {} }; return G.W.Loadout.normalize({ c, t: a.t, e: Object.assign({}, a.e) }, { testChars: true }); };
const H = { k: 0, d: 0, rank: 0, first: 0, n: 0 }, O = { k: 0, d: 0, rank: 0, first: 0, n: 0 }, by = {}; let errs = 0;
for (let g = 0; g < N; g++) {
  const R = seeded(seed * 7919 + g * 104729), S = seeded(seed * 31 + g * 977); Math.random = R;
  const maps = G.MAPS.order.filter((id) => id !== 'tokyo' && id !== 'trench'), room = new G.Room('ffa', { maxPlayers: 8, mode: 'ffa', map: maps[Math.floor(S() * maps.length)], hooks: {}, testHooks: true });
  const cast = [hero], rest = pool.slice(); while (cast.length < K) cast.push(rest.splice(Math.floor(S() * rest.length), 1)[0]);
  const order = cast.map((c, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(S() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }      // 進房間的先後、出生點都洗過
  const P = [], B = [], kills = new Map(), deaths = new Map();
  for (const i of order) { const p = room.addPlayer({ id: 'f' + i, emit() {} }, '電腦·' + i, { loadout: gear(cast[i], g) }); P[i] = p; B[i] = Lv.make(room, p, level, R); kills.set(p.id, 0); deaths.set(p.id, 0); }
  for (let n = 0; n < SECS * G.CFG.TICK_RATE; n++) {
    for (const i of order) B[i].tick(); room.step();
    for (const e of room.events) { if (e[0] === 'hit') { const b = B[P.findIndex((p) => p.id === e[1])]; if (b) b.hurt(e[2]); } if (e[0] === 'die') { deaths.set(e[1], (deaths.get(e[1]) || 0) + 1); if (e[2] && e[2] !== e[1] && kills.has(e[2])) kills.set(e[2], kills.get(e[2]) + 1); } }
    room.broadcast();
  }
  const ks = P.map((p) => kills.get(p.id)), top = Math.max(...ks), tops = ks.filter((v) => v === top).length;
  P.forEach((p, i) => { const k = ks[i], better = ks.filter((v) => v > k).length, same = ks.filter((v) => v === k).length, o = i ? O : H; o.k += k; o.d += deaths.get(p.id); o.rank += better + (same + 1) / 2; o.first += k === top ? 1 / tops : 0; o.n++; const q = by[cast[i]] || (by[cast[i]] = { k: 0, d: 0, n: 0 }); q.k += k; q.d += deaths.get(p.id); q.n++; });
  for (const b of B) errs += (b.stats.errors || 0) + (b.mind ? b.mind.stats.errors || 0 : 0);
}
const f = (v) => v.toFixed(2);
console.log(`自由混戰 ${K} 人　${level}　${hero}　${N} 場 × ${SECS} 秒　種子 ${seed}`);
console.log(`  ${hero}：平均擊倒 ${f(H.k / H.n)}、倒下 ${f(H.d / H.n)}、名次 ${f(H.rank / H.n)}（${K} 人平均 ${f((K + 1) / 2)}）、第一名 ${(100 * H.first / H.n).toFixed(1)}%（平均 ${(100 / K).toFixed(1)}%）`);
console.log(`  其他人：平均擊倒 ${f(O.k / O.n)}、倒下 ${f(O.d / O.n)}、名次 ${f(O.rank / O.n)}、第一名 ${(100 * O.first / O.n).toFixed(1)}%`);
console.log('  各角色（擊倒／倒下／場數）：' + Object.keys(by).sort((a, b) => by[b].k / by[b].n - by[a].k / by[a].n).map((c) => `${c} ${f(by[c].k / by[c].n)}/${f(by[c].d / by[c].n)}/${by[c].n}`).join('、'));
if (errs) console.log('  出錯 ' + errs + ' 次');
