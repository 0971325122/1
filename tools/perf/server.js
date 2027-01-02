'use strict';
/*
 * 伺服器和快照：node tools/perf/server.js [秒數 60] [重跑 3]
 * 每個場景一個行程。腦袋和亂數有種子，同一份程式每次打的都一樣；「真人」用困難的電腦代打（他們想的時間不算伺服器的）。
 * 每一刻 = 夢魘想 → 房間推進 → 快照組好並轉成要送出去的文字（socket.io 也是每個人各轉一次）。
 * 平均、99% = 每一刻取幾次裡最快的（濾掉別的程式搶 CPU）；最慢(原始) = 沒有濾過、含記憶體回收。
 * 快照的大小 = WebSocket 一筆訊息的內容（UTF-8），不含每筆約 4 ~ 50 位元組的封包標頭。
 */
const path = require('path'), zlib = require('zlib'), { spawn } = require('child_process');
const HERE = path.join(__dirname, '../..');
const SCENES = {
  ffa16: { name: '自由混戰 16 真人（城市）', mode: 'ffa', map: 'city', humans: 16 },
  tokyo16: { name: '自由混戰 16 真人（東京）', mode: 'ffa', map: 'tokyo', humans: 16 },
  night8: { name: '自由混戰 8 真人 + 8 夢魘（城市）', mode: 'ffa', map: 'city', humans: 8, bots: 8, level: 'nightmare' },
  clash8: { name: '團隊擊倒賽 8 真人 + 8 夢魘（城市）', mode: 'clash', map: 'city', humans: 8, team: 8, level: 'nightmare' },
  clashN: { name: '團隊擊倒賽 2 真人 + 4 普通（線上實際的補位）', mode: 'clash', map: 'city', humans: 2, level: 'normal' },
  ffa4: { name: '自由混戰 4 真人（城市）', mode: 'ffa', map: 'city', humans: 4 }
};
const seeded = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function play(id, secs, runs) {
  const r = (f) => require(path.join(HERE, f)), { Room } = r('server/room.js'), Bots = r('server/bots.js'), Lv = r('server/botlevels.js'), { Loadout } = r('shared/weapons.js'), CH = r('shared/characters.js'), S = SCENES[id], N = secs * 30;
  const T = { think: [], step: [], send: [] }, best = {}; for (const k in T) best[k] = new Float64Array(N).fill(1e9); let rawMax = 0, bytes = 0, msgs = 0, big = 0, defl = 0, deflMs = 0, hash = 0; const keys = {}, over = [0, 0];
  const cast = CH.visible(false).map((c) => c.id), key = (o, pre) => { for (const k in o) { if (o[k] === undefined) continue; const n = Buffer.byteLength(JSON.stringify(o[k])) + k.length + 4; keys[pre + k] = (keys[pre + k] || 0) + n; } };
  for (let run = 0; run < runs; run++) {
    const R = seeded(11); Math.random = R;
    const first = run === 0, room = new Room('perf', { maxPlayers: 16, mode: S.mode, map: S.map, hooks: {}, level: S.level, team: S.team, eventOpen: () => true }), out = [], H = [], B = [];
    for (let i = 0; i < S.humans; i++) {
      const sock = { id: 'h' + i, emit: (n, d) => out.push([n, d]) }, p = room.addPlayer(sock, '玩家' + i, { loadout: Loadout.normalize({ c: cast[i % cast.length], t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } }) });
      H.push(Lv.make(room, p, 'hard', R)); p.socket = sock; p.bot = false;      // make() 會把連線拿掉
    }
    if (room.sides) room.sides.sync(); else for (let i = 0; i < (S.bots || 0); i++) { const p = room.addPlayer({ id: 'b' + i, emit() {} }, 'b' + i, { loadout: Bots.pickLoadout(R, i + 5, S.mode) }); B.push(Lv.make(room, p, S.level, R)); }
    const crew = () => (room.sides ? room.sides.bots : B);
    for (let n = 0; n < N; n++) {
      for (const b of H) b.tick();
      const t0 = performance.now(); for (const b of crew()) if (b.early) b.early(); for (const b of B) b.tick();
      const t1 = performance.now(); room.step();
      for (const e of room.events) if (e[0] === 'hit') { const b = H.concat(crew()).find((x) => x.p.id === e[1]); if (b && e[2]) b.hurt(e[2]); }
      const t2 = performance.now(); out.length = 0; room.broadcast(); const txt = out.map((o) => '42' + JSON.stringify(o)); const t3 = performance.now();
      best.think[n] = Math.min(best.think[n], t1 - t0); best.step[n] = Math.min(best.step[n], t2 - t1); best.send[n] = Math.min(best.send[n], t3 - t2); if (run || n > 90) { rawMax = Math.max(rawMax, t3 - t0); if (t3 - t0 > 16.7) over[0]++; if (t3 - t0 > 33.3) over[1]++; }
      if (first) for (let i = 0; i < txt.length; i++) {
        const b = Buffer.byteLength(txt[i]); bytes += b; msgs++; big = Math.max(big, b); if (out[i][0] === 's') { key(out[i][1], ''); key(out[i][1].me || {}, 'me.'); }
        const t = performance.now(); defl += zlib.deflateRawSync(txt[i], { level: 1 }).length; deflMs += performance.now() - t;
      }
      if (first && n % 30 === 0) for (const p of room.players.values()) hash = (hash * 31 + Math.round(p.x * 10) + Math.round(p.y * 10) * 7 + Math.round(p.hp)) | 0;
    }
  }
  const all = Array.from(best.think).map((v, i) => v + best.step[i] + best.send[i]), q = (a, p) => { a = Array.from(a).sort((x, y) => x - y); return +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2); }, av = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3);
  const per = S.humans * secs * 1024, top = Object.keys(keys).sort((a, b) => keys[b] - keys[a]).slice(0, 14).map((k) => k + ' ' + (keys[k] / per).toFixed(2)).join('、');
  return { id, name: S.name, think: av(best.think), step: av(best.step), send: av(best.send), avg: av(all), p99: q(all, 0.99), max: q(all, 1), rawMax: +rawMax.toFixed(1), over16: over[0], over33: over[1], kb: +(bytes / per).toFixed(1), kbDeflate: +(defl / per).toFixed(1), deflateMsPerTick: +(deflMs / N).toFixed(2), biggest: big, hash, top };
}
if (process.argv[2] === '--one') { console.log(JSON.stringify(play(process.argv[3], +process.argv[4], +process.argv[5]))); process.exit(0); }
const secs = process.argv[2] || '60', runs = process.argv[3] || '3', ids = (process.env.ONLY || Object.keys(SCENES).join(',')).split(','), out = {};
let run = 0; const next = () => { const id = ids[run++]; if (!id) return; const c = spawn(process.execPath, [__filename, '--one', id, secs, runs], { stdio: ['ignore', 'pipe', 'inherit'] }); let s = ''; c.stdout.on('data', (d) => { s += d; }); c.on('close', () => { const o = JSON.parse(s.trim().split('\n').pop()); out[id] = o; console.log(JSON.stringify(o, null, 1)); next(); }); };
for (let i = 0; i < 3; i++) next();
