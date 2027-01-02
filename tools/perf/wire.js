'use strict';
/*
 * 真的開伺服器、真的用 socket.io 連 16 個人：node tools/perf/wire.js [秒數 20] [房間數 1]
 * 伺服器行程每秒用掉多少 CPU（全部的執行緒加起來；電腦代打的那一份扣掉）、每個人每秒真的收到多少位元組（含 WebSocket 的標頭）。
 * 角色由困難的電腦代打，在伺服器那個行程裡想；真人送輸入的那一份成本另外由每人每秒 30 筆輸入補上。
 */
const path = require('path'), R = path.join(__dirname, '../..') + '/';
if (process.argv[2] === '--srv') {
  const S = require(R + 'server/index.js'), Lv = require(R + 'server/botlevels.js'), made = new Set(); let think = 0;
  setInterval(() => {
    for (const r of S.rooms) if (!made.has(r)) {
      made.add(r); const B = new Map(), step = r.step; r.step = function () {
        const a = performance.now(); for (const p of r.players.values()) if (!B.has(p)) { const s = p.socket, b = Lv.make(r, p, 'hard', Math.random); p.socket = s; p.bot = false; B.set(p, b); }
        for (const b of B.values()) { b.p.ack = 0; b.tick(); } think += performance.now() - a; return step.apply(r, arguments);
      }; const on = r.onInput; r.onInput = function (p, d) { return d && d[2] === 0.123456 ? true : on.apply(r, arguments); };
    }
  }, 50);
  let c0, t0, k0; process.on('message', (m) => { if (m === 'go') { c0 = process.cpuUsage(); t0 = performance.now(); k0 = think; } else if (m === 'end') { const c = process.cpuUsage(c0), t = performance.now() - t0; process.send({ cpu: (c.user + c.system) / 1000 / t * 100, think: (think - k0) / t * 100, mem: process.memoryUsage().rss / 1048576, players: S.rooms.map((r) => r.size) }); } });
} else (async () => {
  const secs = +(process.argv[2] || 20), rooms = +(process.argv[3] || 1), PORT = 4000 + process.pid % 900, io = require('socket.io-client');
  const srv = require('child_process').fork(__filename, ['--srv'], { env: Object.assign({}, process.env, { PORT: String(PORT), PA_DB: 'off', LOG_LEVEL: 'silent', HOST: '127.0.0.1' }) });
  await new Promise((r) => setTimeout(r, 1500)); const L = []; let bytes = 0;
  const { cast } = { cast: require(R + 'shared/characters.js').visible(false).map((c) => c.id) };
  for (let i = 0; i < rooms * 16; i++) {
    const s = io('http://127.0.0.1:' + PORT, { transports: ['websocket'], forceNew: true }); L.push(s); s.on('sp', (cb) => cb && cb());
    await new Promise((ok) => s.on('connect', ok)); const r = await new Promise((ok) => s.emit('join', { name: 'p' + i, mode: 'ffa', map: 'city', loadout: { c: cast[i % 16], t: 'frag', e: {} } }, ok)); if (!r.ok) throw new Error(r.error);
    s.io.engine.transport.ws.on ? s.io.engine.transport.ws.on('message', (d) => { bytes += d.length + (d.length > 125 ? 4 : 2); }) : 0;
  }
  let seq = 0; setInterval(() => { seq++; for (const s of L) s.emit('i', [seq, 0, 0.123456, 0]); }, 1000 / 30);      // 真人的輸入：只算收下來的成本，不影響代打
  await new Promise((r) => setTimeout(r, 4000)); bytes = 0; srv.send('go'); await new Promise((r) => setTimeout(r, secs * 1000)); const b = bytes;
  srv.once('message', (m) => { console.log(JSON.stringify({ rooms, players: m.players, cpuPct: +(m.cpu - m.think).toFixed(1), botThinkPct: +m.think.toFixed(1), memMB: Math.round(m.mem), kbPerPlayer: +(b / secs / L.length / 1024).toFixed(1) })); srv.kill(); process.exit(0); }); srv.send('end');
})();
