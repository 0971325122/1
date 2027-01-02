'use strict';
/*
 * PIXEL ARENA - 伺服器進入點
 *   - 靜態檔案（public/ 與 shared/）
 *   - Socket.IO 即時連線（沿用 V0.1 的架構）
 *   - 房間管理：每房最多 16 人；依遊戲模式（與指定的地圖）分房，滿了自動開新房
 *   - 固定 30Hz 的權威模擬迴圈
 *   - 玩家資料（本機的 SQLite 檔案，或雲端的 Turso）：身分、Loadout、統計、排行榜
 *   - 伺服器心跳（量測延遲供延遲補償使用）、斷線保留與重新連線、異常封包處理
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const CFG = require('../shared/config.js');
const MODES = require('../shared/modes.js');
const MAPS = require('../shared/maps.js');
const { Loadout } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const { Room } = require('./room.js');
const Draft = require('./draft.js');
const { cleanOptions: cleanStory } = require('./story.js');
const { Store } = require('./store.js');
const Turso = require('./turso.js');
const Atlas = require('../public/js/atlas.js');      // 只用檔案清單

// ---------------------------------------------------------------- 環境變數
function envInt(name, def, min, max) {
  const v = parseInt(process.env[name], 10);
  if (!Number.isFinite(v)) return def;
  return Math.max(min, Math.min(max, v));
}
const PORT = envInt('PORT', 3000, 0, 65535);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_PLAYERS = envInt('MAX_PLAYERS_PER_ROOM', 16, 2, 16);
const MAX_ROOMS = envInt('MAX_ROOMS', 20, 1, 200);
const RESUME_WINDOW = envInt('RESUME_WINDOW', CFG.RESUME_WINDOW, 0, 600);   // 斷線後保留角色幾秒
const MAX_CONN_PER_IP = envInt('MAX_CONN_PER_IP', 0, 0, 1000);      // 0 = 不限制
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '').trim();          // 空字串 = 只允許同源
const TEST_HOOKS = process.env.PA_TEST_HOOKS === '1';
const QUIET = process.env.LOG_LEVEL === 'silent';
const ROOT = path.join(__dirname, '..');
const DB_FILE = process.env.PA_DB === undefined ? path.join(ROOT, 'data', 'pixel-arena.db') : process.env.PA_DB.trim();
// 只有測試掛鉤開啟時才能改暴擊模式（讓測試能驗證固定傷害）；正式環境一律是 normal
const CRIT_MODE = TEST_HOOKS && ['off', 'always'].indexOf(process.env.PA_TEST_CRIT) >= 0 ? process.env.PA_TEST_CRIT : 'normal';
// 測試用角色（shared/characters.js 裡 test: true 的角色，例如「利刃」）。預設關閉：角色選單看不到，硬塞進配置也帶不進場。
//   PA_TEST_CHARS=1              這台伺服器上每個人都選得到（在自己電腦上測試用）
//   PA_TEST_CHARS=<通關字串>      只有網址帶 ?test=<通關字串> 的人選得到（線上只開給自己；字串至少 4 個字）
//
// 擁有者模式（V0.4.2）：PA_OWNER_CODE=<擁有者代碼>（至少 4 個字）。在大廳「設定 → 擁有者模式」輸入這組代碼的人就能用測試用角色，
// 不用改網址。跟 PA_TEST_CHARS=<通關字串> 是同一件事的兩個名字（兩個都設的話以 PA_OWNER_CODE 為準）；代碼只存在主機的環境變數，不寫在程式裡。
// 防猜：同一個 IP 在 10 分鐘內猜錯 8 次，接下來 10 分鐘一律當成錯的（猜對也不行）。
const TEST_CHARS_RAW = (process.env.PA_TEST_CHARS || '').trim();
const OWNER_CODE_RAW = (process.env.PA_OWNER_CODE || '').trim();
const TEST_CHARS_ALL = TEST_CHARS_RAW === '1';
const TEST_CHARS_KEY = OWNER_CODE_RAW.length >= 4 ? OWNER_CODE_RAW : (!TEST_CHARS_ALL && TEST_CHARS_RAW.length >= 4 ? TEST_CHARS_RAW : '');
if (TEST_CHARS_ALL) CHARS.enableTest(true);
// 管理員模式（V0.36.2）：PA_ADMIN_CODE=<管理員代碼>（至少 8 個字，不能跟擁有者代碼一樣）。神父的控制台和管理員參考書要先在「設定 → 擁有者模式」輸入這組代碼。
// 代碼只存在主機的環境變數：讀進來就交給 server/admin-gate.js（只留雜湊），這裡之後不再碰它；不寫進程式、文件、紀錄。
// 防猜：要先輸入擁有者代碼才能試；同一個 IP 10 分鐘內錯 5 次 → 鎖 15 分鐘；換再多 IP，全部加起來錯 20 次也鎖。每一條指令伺服器都再檢查「這條連線是管理員、正在使用神父」（server/admin.js）。
// 不需要、也不要為了這個打開 PA_TEST_HOOKS。
const adminGate = require('./admin-gate.js').createGate({
  code: process.env.PA_ADMIN_CODE, ownerCode: TEST_CHARS_KEY,
  onLock(ip, all) { log(all ? '管理員代碼輸入錯誤太多次（所有 IP 加起來），全部暫時鎖定' : '管理員代碼輸入錯誤太多次，暫時鎖定', ip); }
});
const OWNER_TRIES = 8, OWNER_WINDOW_MS = 10 * 60 * 1000;
const ownerFails = new Map();          // IP -> { n, since, until }
function ownerLocked(ip) { const f = ownerFails.get(ip); return !!f && f.until > Date.now(); }
// ip 有給就計算猜錯次數（真的連線都會給）
function testAllowed(tk, ip) {
  if (TEST_CHARS_ALL) return true;
  if (!TEST_CHARS_KEY || typeof tk !== 'string' || !tk) return false;
  if (ip && ownerLocked(ip)) return false;
  const a = Buffer.from(tk, 'utf8'), b = Buffer.from(TEST_CHARS_KEY, 'utf8');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok && ip) {
    const now = Date.now();
    let f = ownerFails.get(ip);
    if (!f || now - f.since > OWNER_WINDOW_MS) { f = { n: 0, since: now, until: 0 }; ownerFails.set(ip, f); }
    if (++f.n >= OWNER_TRIES) { f.until = now + OWNER_WINDOW_MS; f.n = 0; f.since = now; log('擁有者代碼猜錯太多次，暫時鎖定', ip); }
    if (ownerFails.size > 5000) ownerFails.clear();
  } else if (ok && ip) ownerFails.delete(ip);
  return ok;
}
// 限時活動的模式（V0.22，shared/modes.js 的 event）：平常照日期開關（台灣時間），PA_EVENT=on 一律開、PA_EVENT=off 一律關。
// 關掉之後大廳看不到、直接送封包也開不了；正在打的那一場打完才散。測試掛鉤開啟時可以用 PA_EVENT_NOW（毫秒）假裝現在的時間。
const EVENT_FORCE = ['on', 'off'].indexOf((process.env.PA_EVENT || '').trim().toLowerCase()) >= 0 ? process.env.PA_EVENT.trim().toLowerCase() : 'auto';
const EVENT_SHIFT = TEST_HOOKS && Number.isFinite(Number(process.env.PA_EVENT_NOW)) && process.env.PA_EVENT_NOW ? Number(process.env.PA_EVENT_NOW) - Date.now() : 0;
function eventNow() { return Date.now() + EVENT_SHIFT; }
function modeOpen(id) { return MODES.open(id, eventNow(), EVENT_FORCE); }
function eventCaps() { const o = {}; for (const id of MODES.order) if (MODES.get(id).event) o[id] = modeOpen(id); return o; }
const HEARTBEAT_MS = 2000;       // 伺服器心跳間隔
const BAD_PACKET_LIMIT = 20;     // 累積這麼多個格式不合法的封包就斷線

function log() { if (!QUIET) console.log.apply(console, ['[' + new Date().toISOString() + ']'].concat([].slice.call(arguments))); }

// 玩家資料放哪裡：有設 TURSO_DATABASE_URL（而且沒設 PA_DB）就用 Turso，不然用本機檔案。Turso 設錯了或連不上都不會改用本機檔案，理由見 server/turso.js。
// Turso 的方法回傳 Promise、本機檔案的直接回傳結果，所以下面一律用 await（或 Promise.resolve）接；store.enabled 之後可能從 false 變成 true（連上了）。
const store = (() => {
  try { const t = Turso.fromEnv(process.env, log); if (t) return t; }
  catch (e) { log('Turso 的設定有問題，玩家資料這次不會保存：' + e.message); return Store.disabled(e.message); }
  return Store.open({ file: DB_FILE, log });
})();
const quiet = (p) => Promise.resolve(p).catch(() => { /* 寫入失敗不影響對戰；turso.js 自己會記 */ });

// ---------------------------------------------------------------- 靜態檔案
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg'      // V0.36.2：〈震怒之日〉的錄音檔（public/audio/dies-irae.mp3）
};

// 檔案內容的雜湊（V0.74）：同一個檔案沒改過就記著。拿來當 ETag（沒變就回 304，不用重傳），也給瀏覽器判斷存起來的角色圖集還能不能用
const tags = new Map();
function tagOf(file, st) {
  const k = st.mtimeMs + ':' + st.size, o = tags.get(file); if (o && o.k === k) return o.tag;
  const tag = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('base64url').slice(0, 16);
  tags.set(file, { k, tag }); return tag;
}
// 算角色圖集的每一個檔案現在是哪一版（清單在 public/js/atlas.js）：瀏覽器把算好的圖集存起來，版本不一樣才重算
function artVersions() { const o = {}; for (const f of Atlas.FILES) { try { const p = path.join(ROOT, 'public', 'js', f); o[f] = tagOf(p, fs.statSync(p)); } catch (e) { /* 少了這一個：那幾個角色就不存 */ } } return o; }

/*
 * 打包好的前端（V0.74，tools/build-web.js）：開起來的時候比對過，和原始檔一致才用。
 *   網址帶著對的版本號（?v=）→ 瀏覽器可以一直留著；沒帶 → 每次問一下，沒變回 304。照瀏覽器收得下的送 br 或 gz（事先壓好的，不用現場壓）
 */
const WEB = (() => {
  if (process.env.PA_WEB === 'raw') return null;
  let w = null; try { w = require('../tools/build-web.js').open(); } catch (e) { w = { stale: e.message }; }
  if (w && w.stale) { log('前端改過，打包好的那一份不用（送原始檔）：' + w.stale); w = null; }
  return w;
})();
function accepts(req, k) { return String(req.headers['accept-encoding'] || '').split(',').some((t) => { const p = t.trim().split(';'); return p[0].trim() === k && !/q=0(\.0*)?$/.test((p[1] || '').trim()); }); }
function sendBuilt(req, res, url, query) {
  const e = WEB && Object.prototype.hasOwnProperty.call(WEB.files, url) ? WEB.files[url] : null; if (!e) return false;
  const enc = e.br && accepts(req, 'br') ? 'br' : e.gz && accepts(req, 'gzip') ? 'gzip' : '', tag = '"' + e.h + '"', head = { ETag: tag, 'Cache-Control': query === 'v=' + e.h ? 'public, max-age=31536000, immutable' : 'no-cache', Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff' };
  if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim().replace(/^W\//, '') === tag)) { res.writeHead(304, head); res.end(); return true; }
  head['Content-Type'] = MIME[path.extname(url).toLowerCase()] || 'application/octet-stream'; head['Content-Length'] = enc === 'br' ? e.br : enc ? e.gz : e.n; if (enc) head['Content-Encoding'] = enc;
  res.writeHead(200, head); if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(e.own ? path.join(ROOT, 'public', url) : path.join(WEB.dir, e.f + (enc === 'br' ? '.br' : enc ? '.gz' : ''))).on('error', () => res.destroy()).pipe(res); return true;
}

function sendFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 Not Found'); return; }
    let tag; try { tag = '"' + tagOf(file, st) + '"'; } catch (e) { tag = ''; }
    if (tag && String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim().replace(/^W\//, '') === tag)) { res.writeHead(304, { ETag: tag, 'Cache-Control': 'no-cache' }); res.end(); return; }      // 中間的代理壓縮過會把它改成 W/"…"
    res.writeHead(200, {
      ETag: tag,
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(file).pipe(res);
  });
}
// 單機模式（V0.2.2）：把對戰程式打包成瀏覽器能載入的一個檔案（第一次有人要的時候才產生，之後用快取）
let soloSim = null;
function sendSoloSim(res) {
  try { if (soloSim === null) soloSim = Buffer.from(require('../tools/solo-bundle.js').bundle(ROOT), 'utf8'); }
  catch (e) { log('單機模式打包失敗：' + (e && e.message)); res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('500 單機模式打包失敗'); return; }
  // V0.22：單機模式的限時活動也照伺服器的開關和時間（瀏覽器自己的時鐘不算數），所以前面多送一行
  const head = Buffer.from('self.PA_EVENT = ' + JSON.stringify({ force: EVENT_FORCE, now: eventNow() }) + ';\n', 'utf8');
  res.writeHead(200, { 'Content-Type': MIME['.js'], 'Content-Length': head.length + soloSim.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.write(head); res.end(soloSim);
}
function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const rooms = [];
let roomSeq = 1;

function totalPlayers() { return rooms.reduce((n, r) => n + r.liveCount, 0); }

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  const parts = (req.url || '/').split('?');
  let url;
  try { url = decodeURIComponent(parts[0]); } catch (e) { res.writeHead(400); res.end(); return; }
  if (url === '/healthz' || url === '/api/status') {
    sendJson(res, {
      ok: true, version: CFG.VERSION, uptime: Math.round(process.uptime()),
      players: totalPlayers(),
      rooms: rooms.map(r => ({ id: r.id, players: r.liveCount, max: r.maxPlayers, mode: r.mode.id, map: r.map.id, state: r.match.state })),
      maxPlayersPerRoom: MAX_PLAYERS, maxRooms: MAX_ROOMS,
      db: !!store.enabled, schema: store.enabled ? store.version : 0, dbKind: store.kind      // dbKind：sqlite 本機檔案、turso 雲端、off 沒有存
    });
    return;
  }
  if (url === '/api/leaderboard') {
    let sort = 'kills';
    try { sort = new URLSearchParams(parts[1] || '').get('sort') || 'kills'; } catch (e) { sort = 'kills'; }
    (async () => {
      try { sendJson(res, { ok: true, db: !!store.enabled, sort, rows: store.enabled ? await store.leaderboard(sort, 20) : [] }); }
      catch (e) { log('讀取排行榜失敗', e.message); sendJson(res, { ok: false, db: true, sort, rows: [] }); }
    })();
    return;
  }
  if (url === '/api/art') { sendJson(res, { files: artVersions() }); return; }
  if (url === '/solo/sim.js') { sendSoloSim(res); return; }
  // 單機模式的限時活動照伺服器的開關和時間（打包好的對戰程式是固定的檔案，這一行另外問）
  if (url === '/solo/event.js') { res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end('self.PA_EVENT = ' + JSON.stringify({ force: EVENT_FORCE, now: eventNow() }) + ';\n'); return; }
  if (url === '/') url = '/index.html';
  if (sendBuilt(req, res, url, parts[1] || '')) return;
  let base, rel;
  if (url.startsWith('/shared/')) { base = path.join(ROOT, 'shared'); rel = url.slice('/shared/'.length); }
  else { base = path.join(ROOT, 'public'); rel = url.slice(1); }
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); res.end(); return; }   // 擋掉 ../ 路徑
  sendFile(req, res, file);
});

// ---------------------------------------------------------------- Socket.IO
const ioOpts = {
  maxHttpBufferSize: 8192,            // 客戶端訊息都很小（最大的是儲存 Loadout），超過就拒收
  pingInterval: 5000, pingTimeout: 8000,      // 斷線偵測：最慢約 13 秒內發現
  perMessageDeflate: false,
  serveClient: true
};
if (CORS_ORIGIN) ioOpts.cors = { origin: CORS_ORIGIN === '*' ? '*' : CORS_ORIGIN.split(',').map(s => s.trim()) };
const io = new Server(server, ioOpts);

/*
 * 這條連線的 IP（連線數上限、擁有者代碼和管理員代碼的鎖定都看它）。
 * X-Forwarded-For 最左邊那一個是連線的人自己寫得進去的：代理只會往後面加，不會把他寫的拿掉（2026-12-26 在 Render 上實際試過，改這個標頭就繞得過連線數上限）。
 *   Render（平台會自己設環境變數 RENDER）：前面是 Cloudflare，看它每一次都重新填的 CF-Connecting-IP。沒有這個標頭才退回最左邊那一個。
 *   其他一層的反向代理（Nginx、Caddy）：看最右邊那一個，也就是代理自己加上去的。CF-Connecting-IP 在這裡不能信，因為沒有人會把假的換掉。
 */
const ON_RENDER = !!process.env.RENDER;
function clientIp(socket) {
  if (TRUST_PROXY) {
    const h = socket.handshake.headers, cf = h['cf-connecting-ip'];
    if (ON_RENDER && cf) return String(cf).trim();
    if (h['x-forwarded-for']) { const xf = String(h['x-forwarded-for']).split(',').map((s) => s.trim()).filter(Boolean); if (xf.length) return ON_RENDER ? xf[0] : xf[xf.length - 1]; }
  }
  return socket.handshake.address || 'unknown';
}
const ipCount = new Map();
const socketsByPlayer = new Map();     // 資料庫玩家編號 -> socket（用來通知解鎖）

function cleanName(raw) {
  let s = typeof raw === 'string' ? raw : '';
  s = s.replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, CFG.NAME_MAX).join('');
  if (!s) s = '玩家' + Math.floor(100 + Math.random() * 900);
  return s;
}

const hooks = {
  onStats(delta) {
    if (!store.enabled) return;
    quiet(Promise.resolve(store.addStats(delta)).then((fresh) => {
      const s = socketsByPlayer.get(delta.pid);
      if (s && fresh && fresh.length) s.emit('unlock', fresh);
    }));
  },
  onMatchEnd(summary) { if (store.enabled) quiet(store.recordMatch(summary)); },
  onCasino(pid, d) { if (store.enabled && pid) quiet(store.casinoSave(pid, d)); },      // V0.56：賭場的會員等級、帶走多少籌碼
  // V0.36.2：管理員指令的紀錄——誰、什麼時候、哪個房間、什麼指令、有沒有執行。寫進主機的紀錄（Render 的 Logs 頁看得到），不受 LOG_LEVEL 影響
  onAdmin(e) {
    console.log('[' + e.at + '] 管理員指令 ' + JSON.stringify({ room: e.room, mode: e.mode, player: e.id, name: e.name, pid: e.pid, ip: e.ip, cmd: e.cmd, ok: e.ok, note: e.note }));
  }
};

/*
 * 找一間可以加入的房間。分房的鍵 = 模式 + 指定的地圖（沒指定就是「輪流換圖」的房）+ 是否為測試相容房。
 * 有指定地圖：只進那張圖的房。沒指定（快速加入）：同一個模式裡還有空位的房都可以，挑人最多的那間，
 * 這樣不指定地圖的人會被排去和已經在玩的人一起，不會各自開空房。
 * 都滿了就開新的；整台伺服器的房間數到上限就拒絕。
 */
// V0.10：Boss 模式再照「打哪一隻 Boss」分房（隨機也算一種）
function findRoom(mode, mapId, legacy, boss, look) {
  const group = legacy ? 'legacy' : (MODES.get(mode).boss ? mode + ':' + (boss || 'random') : mode);
  const key = group + '|' + (mapId || '*');
  if (mapId) { for (const r of rooms) if (r.key === key && !r.full) return r; }
  else {
    let best = null;
    for (const r of rooms) if (r.group === group && !r.full && (!best || r.size > best.size)) best = r;
    if (best) return best;
  }
  if (look || rooms.length >= MAX_ROOMS) return null;
  const r = new Room('R' + (roomSeq++), {
    maxPlayers: MAX_PLAYERS, testHooks: TEST_HOOKS, mode, map: mapId || null, boss, legacy, critMode: CRIT_MODE, hooks, resumeWindow: RESUME_WINDOW,
    eventOpen: () => modeOpen(mode)      // V0.22：限時活動結束了就不再開下一場
  });
  r.key = key; r.group = group;
  rooms.push(r);
  log('開新房間', r.id, key);
  return r;
}

// V0.13：劇本模式的房間。一個人玩 = 自己一間；兩個人玩 = 找一間還在等人、而且劇本和暗號都一樣的，沒有就開一間等
function findStory(o) {
  if (o.seats === 2) for (const r of rooms) if (r.story && !r.full && !r.story.started && r.story.seats === 2 && r.story.script === o.script && r.story.code === o.code) return r;
  if (rooms.length >= MAX_ROOMS) return null;
  const r = new Room('R' + (roomSeq++), { maxPlayers: o.seats, testHooks: TEST_HOOKS, mode: 'story', story: o, critMode: CRIT_MODE, hooks, resumeWindow: RESUME_WINDOW });
  r.key = r.group = 'story:' + r.id;
  rooms.push(r);
  log('開新房間', r.id, 'story:' + o.script, o.seats + ' 人');
  return r;
}

io.on('connection', (socket) => {
  const ip = clientIp(socket);
  if (MAX_CONN_PER_IP > 0) {
    const n = (ipCount.get(ip) || 0) + 1;
    if (n > MAX_CONN_PER_IP) { socket.emit('kick', '同一個 IP 的連線數太多'); socket.disconnect(true); return; }
    ipCount.set(ip, n);
  }

  let room = null, player = null;
  let picker = null;                   // V0.72：還在選角（server/draft.js）；這時候 room 已經是要進的那一間、player 還是 null
  let ident = null;                    // { id, pid }：這條連線登入的資料庫玩家
  let helloing = null;                 // 正在登入（Turso 要等網路）：加入房間要等它，不然這一場的戰績會沒有主人
  let joinNo = 0, joining = false;     // 加入房間的途中離開或斷線：joinNo 變了，那一次加入就作廢
  let bad = 0;
  let isAdmin = false;                 // V0.36.2：這條連線通過了管理員代碼（只有下面的 adm / auth 會改成 true）
  let isOwner = false;                 // V0.40：這條連線能用測試用角色（caps 檢查過）。不是的話連管理員代碼都不能試

  // 每秒訊息數上限：輸入最多 90 筆，其他最多 40 筆；灌爆就斷線
  let winStart = Date.now(), nIn = 0, nOther = 0;
  function allow(isInput) {
    const t = Date.now();
    if (t - winStart >= 1000) { winStart = t; nIn = 0; nOther = 0; }
    if (isInput) { if (++nIn > 90) { if (nIn > 600) socket.disconnect(true); return false; } }
    else { if (++nOther > 40) { if (nOther > 200) socket.disconnect(true); return false; } }
    return true;
  }
  // 格式不合法的封包：單筆直接忽略；累積太多代表不是正常的客戶端，斷線
  function badPacket() {
    if (++bad > BAD_PACKET_LIMIT) { socket.emit('kick', '收到太多不合法的封包'); socket.disconnect(true); }
  }
  function fn(cb) { return typeof cb === 'function' ? cb : function () {}; }

  // ---- 伺服器心跳：定時 ping，客戶端回應後得到往返延遲（延遲補償用；不回應的客戶端就不做回溯）
  const hb = setInterval(() => {
    const t0 = performance.now();
    socket.timeout(4000).emit('sp', (err) => {
      if (err || !player) return;
      const rtt = performance.now() - t0;
      player.rtt = player.rtt === null ? rtt : player.rtt * 0.7 + rtt * 0.3;
    });
  }, HEARTBEAT_MS);

  // ---- 玩家資料
  socket.on('hello', (data, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (!data || typeof data !== 'object') { badPacket(); cb({ ok: false, error: '格式不正確' }); return; }
    const name = cleanName(data.name);
    if (!store.enabled) { cb({ ok: true, db: false, name, reason: store.reason }); return; }
    const before = helloing;
    const mine = helloing = (async () => {
      if (before) await before;                // 連續送兩次：一次一次來
      const h = await store.hello(data.pid, data.token, name);
      if (!socket.connected) return;
      if (ident) socketsByPlayer.delete(ident.id);
      ident = { id: h.id, pid: h.pid };
      socketsByPlayer.set(h.id, socket);
      const out = { ok: true, db: true, name, pid: h.pid, created: h.created, profile: await store.profile(h.id) };
      if (h.token) out.token = h.token;          // 只有新建立時才會回傳一次
      cb(out);
    })().catch((e) => { log('hello 失敗', e.message); cb({ ok: false, db: true, error: '讀取玩家資料失敗' }); })
      .then(() => { if (helloing === mine) helloing = null; });
  });

  socket.on('profile', async (cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (!store.enabled || !ident) { cb({ ok: false, db: !!store.enabled }); return; }
    if (player) { try { room.flushStats(player, false, false); } catch (e) { /* 忽略 */ } }   // 先把這場到目前為止的統計寫進去
    const id = ident.id;
    try {
      if (store.settle) await store.settle(2500);        // Turso：剛剛交出去的統計寫完再讀
      cb({ ok: true, profile: await store.profile(id) });
    } catch (e) { log('讀取玩家資料失敗', e.message); cb({ ok: false, db: true, error: '讀取玩家資料失敗' }); }
  });

  socket.on('saveLoadouts', async (data, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (!data || typeof data !== 'object' || !Array.isArray(data.list)) { badPacket(); cb({ ok: false, error: '格式不正確' }); return; }
    if (!store.enabled || !ident) { cb({ ok: false, db: !!store.enabled, error: '這台伺服器沒有開啟資料儲存' }); return; }
    if (!data.list.length) { cb({ ok: false, error: '至少要有一組配置' }); return; }
    try { cb({ ok: true, profile: await store.saveLoadouts(ident.id, data.list, data.active) }); }
    catch (e) { log('saveLoadouts 失敗', e.message); cb({ ok: false, error: '儲存失敗' }); }
  });

  socket.on('title', async (item, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (typeof item !== 'string' || item.length > 24) { badPacket(); cb({ ok: false }); return; }
    if (!store.enabled || !ident) { cb({ ok: false }); return; }
    try {
      const pr = await store.setTitle(ident.id, item);
      cb(pr ? { ok: true, profile: pr } : { ok: false, error: '還沒解鎖這個稱號' });
    } catch (e) { log('換稱號失敗', e.message); cb({ ok: false, error: '儲存失敗' }); }
  });

  socket.on('board', async (data, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    const sort = data && typeof data.sort === 'string' ? data.sort : 'kills';
    if (!store.enabled) { cb({ ok: true, db: false, sort, rows: [], matches: [] }); return; }
    try {
      const [rows, matches] = await Promise.all([store.leaderboard(sort, 20), store.recentMatches(8)]);
      cb({ ok: true, db: true, sort, rows, matches });
    } catch (e) { log('讀取排行榜失敗', e.message); cb({ ok: false, db: true, error: '讀取排行榜失敗' }); }
  });

  // ---- 這條連線能不能用測試用角色（大廳用它決定角色選單要不要顯示；真正把關在加入房間時）
  socket.on('caps', (data, cb) => {
    if (!allow(false)) return;
    const tk = data && typeof data === 'object' ? data.tk : undefined;
    const on = testAllowed(tk, ip);
    isOwner = on; if (!on) isAdmin = false;
    // codeSet：這台伺服器有沒有設擁有者代碼（大廳用它決定要不要顯示「這台伺服器沒有開放」）；locked：猜錯太多次，暫時鎖定
    // adminSet（V0.36.2）：這台伺服器有沒有設管理員代碼——只告訴已經能用測試用角色的人（設定頁用它決定要不要顯示「管理員代碼」那一列）
    fn(cb)({ ok: true, testChars: on, all: TEST_CHARS_ALL, codeSet: !!TEST_CHARS_KEY, events: eventCaps(), locked: !on && ownerLocked(ip), adminSet: on && adminGate.enabled, admin: on && isAdmin });
  });

  // ---- 等一下會進哪一間房、裡面有哪些角色（V0.74）：瀏覽器在按「開始對戰」的時候先把這些角色的圖準備好，進場才不會頓
  //   只看、不開房。cast：角色編號；all：還不知道（要開新房而且會有電腦補位）→ 全部都準備。皮行者一律算在裡面，才看不出房間裡有沒有他
  socket.on('cast', (data, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (!data || typeof data !== 'object') { badPacket(); cb({ ok: false }); return; }
    const M = MODES.get(data.mode) ? MODES.get(data.mode) : MODES.get('ffa'), mapId = !M.map && typeof data.map === 'string' && MAPS.byId[data.map] ? data.map : null;
    const r = player && room ? room : M.story ? null : findRoom(M.id, mapId, false, M.boss && typeof data.boss === 'string' && M.boss.list.indexOf(data.boss) >= 0 ? data.boss : null, true);
    const set = new Set(); if (r) { for (const p of r.players.values()) if (!p.zb) set.add(p.chr.idx); set.add(CHARS.get('skinwalker').idx); }
    cb({ ok: true, cast: [...set], all: !r && !!(M.heist || M.clash || M.ctf) });
  });

  // ---- 進出房間
  // 本機檔案：從頭到尾同步，跟以前一樣。Turso：可能要等登入完成、等讀配置，等的時候這個人還沒有進房間
  socket.on('join', async (data, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (joining) { cb({ ok: false, error: '正在加入房間' }); return; }
    const no = ++joinNo;
    if (helloing) {
      joining = true; await helloing; joining = false;
      if (no !== joinNo) { cb({ ok: false, error: '已經離開了' }); return; }
    }
    if (player || picker) { cb({ ok: false, error: '已經在房間裡了' }); return; }
    if (data !== undefined && data !== null && typeof data !== 'object') { badPacket(); cb({ ok: false, error: '格式不正確' }); return; }
    data = data || {};
    const name = cleanName(data.name);

    // 斷線重連：用上次加入時拿到的金鑰接回原本的角色（戰績、配置都還在）
    if (data.resume && typeof data.resume === 'object' && typeof data.resume.rk === 'string') {
      const r0 = rooms.find(r => r.id === data.resume.room);
      const p0 = r0 ? r0.resumePlayer(data.resume.rk, socket) : null;
      if (p0) {
        room = r0; player = p0;
        if (ident && p0.pid !== ident.id) p0.pid = ident.id;
        log('重新連線', r0.id, '#' + p0.id, p0.name);
        cb(Object.assign({ ok: true, resumed: true, id: p0.id, room: r0.id, name: p0.name, max: r0.maxPlayers, tick: r0.tick,
          tickRate: CFG.TICK_RATE, version: CFG.VERSION, rk: p0.rk }, r0.info(p0)));
        return;
      }
    }

    // 沒有指定模式：正式環境 = 自由混戰；測試掛鉤開啟時 = V0.1 相容房（讓 V0.1 的測試原封不動地跑）
    const legacy = TEST_HOOKS && data.mode === undefined;
    // 存在資料庫裡的那一組配置。要在找房間之前拿到：等網路的時候，找好的房間可能會滿或關掉
    let saved = null;
    if (store.enabled && ident && Number.isInteger(data.slot) && (!legacy || data.loadout)) {
      try {
        saved = store.loadoutAt(ident.id, data.slot);
        if (saved && typeof saved.then === 'function') { joining = true; saved = await saved; }
      } catch (e) { log('讀取配置失敗，改用瀏覽器送來的那一份', e.message); saved = null; }
      joining = false;
      if (no !== joinNo) { cb({ ok: false, error: '已經離開了' }); return; }
    }
    const mode = MODES.get(data.mode) ? data.mode : 'ffa';
    if (!legacy && MODES.get(mode).trial && !testAllowed(data.tk, ip)) { cb({ ok: false, error: '「' + MODES.get(mode).name + '」還在製作中，還沒開放' }); return; }      // V0.56
    if (!legacy && !modeOpen(mode)) { cb({ ok: false, error: '「' + MODES.get(mode).name + '」的活動已經結束了', events: eventCaps() }); return; }      // V0.22
    const mapId = !MODES.get(mode).map && typeof data.map === 'string' && MAPS.byId[data.map] ? data.map : null;
    const M = MODES.get(mode), boss = M.boss && typeof data.boss === 'string' && M.boss.list.indexOf(data.boss) >= 0 ? data.boss : null;      // Boss 模式（V0.10）
    const r = !legacy && M.story ? findStory(cleanStory(data.story)) : findRoom(mode, mapId, legacy, boss);
    if (!r) { cb({ ok: false, error: '伺服器滿了，請稍後再試' }); return; }

    // 配置：客戶端送「要用哪一組」或直接送內容，伺服器一律重新整理成合法配置
    let loadout = null;
    if (!legacy || data.loadout) {
      let src = data.loadout && typeof data.loadout === 'object' ? data.loadout : null;
      if (saved) src = saved;
      loadout = Loadout.normalize(src, { testChars: testAllowed(data.tk, ip) });      // 測試用角色：沒有權限的人會被換回預設角色
    }
    // V0.72：從大廳按「開始」的先選角；「快速加入」、劇本、測試相容房直接進場。進了還在選角的房間 = 房間現在就開打
    if (data.pick && !legacy && !M.story) {
      const m = { sock: socket, name, loadout, tests: testAllowed(data.tk, ip), enter: (q) => { picker = null; const res = enter(r, name, q.loadout, data, q.slot, q.team); q.player = player; return res; } };
      room = r; picker = m; log('選角', r.id, name); cb({ ok: true, pick: Draft.open(r, m, { level: 'normal', rnd: Math.random }) }); return;
    }
    Draft.live(r);
    const res = enter(r, name, loadout, data, data.slot);
    cb(res || { ok: false, error: '房間滿了，請再試一次' });
  });

  // 真的進場，回傳給瀏覽器的那一份（null = 進不去）。team（V0.72）：選角的時候已經分好的隊伍；slot：用的是玩家資料裡的第幾組配置
  function enter(r, name, loadout, data, slot, team) {
    const rk = crypto.randomBytes(12).toString('hex');
    const p = r.addPlayer(socket, name, { loadout, pid: ident ? ident.id : null, rk, team });
    if (!p) { room = null; return null; }
    room = r; player = p;
    if (r.casino && store.enabled && ident) quiet(Promise.resolve(store.casinoOf(ident.id)).then((d) => { if (r.casino && r.players.get(socket.id) === p) r.casino.member(p, d); }));      // V0.56：讀出會員等級
    if (r.casino) r.casino.enter(p, { test: testAllowed(data.tk, ip), nodb: !(store.enabled && ident) });      // V0.56：能用測試用角色的人可以自己調會員等級試走
    if (r.story) r.story.onMessage(p, ['ending', data.story && data.story.ending]);      // V0.13：結尾過場的設定，每個人各自一份（之後改了再送一次）
    if (store.enabled && ident) {
      try { quiet(store.touchName(ident.id, name)); if (Number.isInteger(slot) && slot >= 0) quiet(store.useLoadout(ident.id, slot)); } catch (e) { /* 不影響加入 */ }
    }
    log('加入', r.id, '#' + p.id, name, '(' + r.size + '/' + r.maxPlayers + ')');
    return Object.assign({ ok: true, id: p.id, room: r.id, name, max: r.maxPlayers, tick: r.tick, tickRate: CFG.TICK_RATE,
      version: CFG.VERSION, rk }, r.info(p));
  }

  function leaveRoom(keep) {
    joinNo++;
    if (picker) {      // V0.72：選角中離開或斷線，位子讓出來（重新連上之後瀏覽器會自己再進來選）
      const m = picker; picker = null; m.draft.drop(m);
      if (room.size === 0) { const i = rooms.indexOf(room); if (i >= 0) rooms.splice(i, 1); }
      room = null; return;
    }
    if (!player) return;
    log(keep ? '連線中斷（保留 ' + RESUME_WINDOW + ' 秒）' : '離開', room.id, '#' + player.id, player.name);
    if (keep) room.detachPlayer(socket.id); else room.removePlayer(socket.id);
    if (room.size === 0) {
      const i = rooms.indexOf(room);
      if (i >= 0) { rooms.splice(i, 1); log('關閉空房間', room.id); }
    }
    room = null; player = null;
  }

  socket.on('leave', (cb) => { if (!allow(false)) return; leaveRoom(false); fn(cb)({ ok: true }); });

  socket.on('pk', (d) => { if (picker && allow(false) && picker.draft.take(picker, d) === false) badPacket(); });      // V0.72：選角（格式在 server/draft.js 開頭）
  socket.on('i', (data) => { if (player && allow(true) && room.onInput(player, data) === false) badPacket(); });
  socket.on('w', (idx) => { if (player && allow(false) && room.onSwitch(player, idx) === false) badPacket(); });
  socket.on('r', () => { if (player && allow(false)) room.onReload(player); });
  socket.on('u', () => { if (player && allow(false)) room.onUse(player); });
  socket.on('k', (id) => { if (player && allow(false) && room.onPick(player, id) === false) badPacket(); });      // V0.21：聖誕魔人的煙囪選單選了哪一座
  socket.on('y', (d) => { if (player && allow(false) && room.story && room.story.onMessage(player, d) === false) badPacket(); });      // V0.13：劇本裡從畫面上點的（台詞往下、關文件…）
  socket.on('z', (d) => { if (player && allow(false) && room.casino && room.casino.onMessage(player, d) === false) badPacket(); });      // V0.56：賭場（格式在 server/casino.js 開頭）
  // V0.42：真人說話（標記、輪盤、隊長的指令）。格式和檢查在 server/orders.js；回應 { ok } 或 { ok: 0, why }
  socket.on('c', (d, cb) => { if (!player || !allow(false)) return; const r = room.onSay(player, d); if (r === false) badPacket(); else fn(cb)(r); });
  socket.on('pg', (t, cb) => { if (allow(false) && typeof cb === 'function') cb(t); });
  if (TEST_HOOKS) socket.on('dbg', (d, cb) => { if (player && typeof cb === 'function') cb(room.debug(player, d)); });
  /*
   * V0.36.2 管理員指令（神父的控制台）。不看 PA_TEST_HOOKS。
   *   { a: 'auth', code }  輸入管理員代碼 → 這條連線變成管理員（斷線就沒了，重連要再輸入一次）。回 { ok } 或 { ok: false, reason, left, wait }
   *                        多帶 keep: true（記住這台裝置）→ 回的多一個 pass：30 天的通行證，瀏覽器存這個、不存代碼（V0.40.1）
   *   { a: 'auth', pass }  用通行證代替代碼。失效了回 reason: 'pass'
   *                        這條連線要先通過擁有者代碼（caps），不然不比對、回 reason: 'owner'（V0.40）
   *   { a: 'out' }         這條連線不再是管理員
   *   { a: 'run', line }   一行指令。檢查和執行都在 server/admin.js 的 adminRun()——那裡每一次都重新檢查「是管理員、正在使用神父」
   * isAdmin 只由上面的 auth 設定，玩家送什麼都改不到它。
   */
  socket.on('adm', (d, cb) => {
    if (!allow(false)) return;
    cb = fn(cb);
    if (!d || typeof d !== 'object' || typeof d.a !== 'string') { badPacket(); cb({ ok: false, msg: '格式不正確' }); return; }
    if (d.a === 'auth') {
      const byPass = d.pass !== undefined;
      const r = !isOwner ? { ok: false, reason: 'owner' } : byPass ? adminGate.checkPass(d.pass) : adminGate.check(ip, d.code);
      isAdmin = r.ok === true;
      console.log('[' + new Date().toISOString() + '] 管理員登入 ' + JSON.stringify({ ip, ok: isAdmin, by: byPass ? '記住的裝置' : '代碼', keep: isAdmin && !byPass && d.keep === true, reason: r.reason || '', player: player ? player.id : 0, name: player ? player.name : '' }));
      cb(r.ok ? (!byPass && d.keep === true ? { ok: true, pass: adminGate.issue() } : { ok: true }) : { ok: false, reason: r.reason, left: r.left, wait: r.wait ? Math.ceil(r.wait / 1000) : 0 });
    } else if (d.a === 'out') { isAdmin = false; cb({ ok: true }); }
    else if (d.a === 'run') {
      if (!player || !room) { cb({ ok: false, msg: '要先進入對戰' }); return; }
      if (typeof d.line !== 'string') { badPacket(); cb({ ok: false, msg: '格式不正確' }); return; }
      cb(room.adminRun(player, d.line, { admin: isAdmin, ip }));
    } else { badPacket(); cb({ ok: false, msg: '格式不正確' }); }
  });

  socket.on('disconnect', (reason) => {
    clearInterval(hb);
    if (MAX_CONN_PER_IP > 0) {
      const n = (ipCount.get(ip) || 1) - 1;
      if (n <= 0) ipCount.delete(ip); else ipCount.set(ip, n);
    }
    if (ident && socketsByPlayer.get(ident.id) === socket) socketsByPlayer.delete(ident.id);
    // 客戶端自己呼叫 disconnect() 是主動離開；其他原因（網路斷掉、逾時、關閉分頁）先保留角色等重連
    leaveRoom(reason !== 'client namespace disconnect' && reason !== 'server namespace disconnect');
  });
});

// ---------------------------------------------------------------- 模擬迴圈（固定步長，會自己補償計時誤差）
const STEP_MS = 1000 / CFG.TICK_RATE;
let last = performance.now(), acc = 0, sinceSweep = 0;
const loop = setInterval(() => {
  const t = performance.now();
  acc += t - last; last = t;
  if (acc > STEP_MS * 8) acc = STEP_MS * 8;      // 卡頓太久就放棄追趕
  while (acc >= STEP_MS) {
    acc -= STEP_MS;
    for (const r of rooms) {
      try { Draft.tick(r, 1 / CFG.TICK_RATE); if (r.draft) continue; r.step(); r.broadcast(); }      // V0.72：大家還在選角，房間先不推進
      catch (e) { console.error('[' + new Date().toISOString() + '] 房間 ' + r.id + ' 模擬出錯', e); }
    }
    for (const r of rooms.slice()) if (r.shut) {      // V0.22：限時活動結束、最後一場也打完了：請大家回大廳（斷線事件會把人移出房間）
      log('活動結束，關閉房間', r.id);
      for (const p of [...r.players.values()]) if (p.socket && typeof p.socket.disconnect === 'function') { p.socket.emit('kick', r.shut); p.socket.disconnect(true); }
      const i = rooms.indexOf(r); if (i >= 0) rooms.splice(i, 1);
    }
    if (++sinceSweep >= CFG.TICK_RATE) {         // 每秒清一次空房間（保留中的斷線玩家到期後才會算空）
      sinceSweep = 0;
      for (let i = rooms.length - 1; i >= 0; i--) {
        if (rooms[i].size === 0) { log('關閉空房間', rooms[i].id); rooms.splice(i, 1); }
      }
    }
  }
}, 8);

const ready = store.start ? store.start() : null;         // Turso：先試著連一次再開始收人，連不上也照樣開
const listen = () => server.listen(PORT, HOST, () => {
  const addr = server.address();
  log('PIXEL ARENA v' + CFG.VERSION + ' 已啟動：http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + addr.port +
    '（每房 ' + MAX_PLAYERS + ' 人，最多 ' + MAX_ROOMS + ' 房' + (TEST_HOOKS ? '，測試掛鉤已開啟' : '') +
    (TEST_CHARS_ALL ? '，測試用角色：所有人可選' : (TEST_CHARS_KEY ? '，擁有者模式：輸入擁有者代碼的人可用測試用角色' : ((TEST_CHARS_RAW && TEST_CHARS_RAW !== '0') || OWNER_CODE_RAW ? '，擁有者代碼太短（至少 4 個字），擁有者模式沒有開啟' : ''))) +
    (adminGate.enabled ? '，管理員模式：已設定管理員代碼' : (adminGate.why === 'short' ? '，管理員代碼太短（至少 8 個字），管理員模式沒有開啟' : (adminGate.why === 'same' ? '，管理員代碼不能跟擁有者代碼一樣，管理員模式沒有開啟' : ''))) +
    '，玩家資料：' + (store.enabled ? (store.kind === 'turso' ? 'Turso' : 'SQLite') + ' 第 ' + store.version + ' 版結構' : '未保存（' + store.reason + '）') + '）');
});
if (ready) ready.then(listen); else listen();

function shutdown() {
  log('收到關閉訊號，正在停止…');
  clearInterval(loop);
  for (const r of rooms) for (const p of r.players.values()) { if (!p.gone) { try { r.flushStats(p, false, false); } catch (e) { /* 忽略 */ } } }
  io.emit('kick', '伺服器重新啟動中，請稍後重新整理');
  let leaving = false;
  const bye = async () => {
    if (leaving) return; leaving = true;
    if (store.drain) await store.drain(8000);        // Turso：還在排隊的戰績寫完再走（Render 會等 30 秒）
    store.close(); process.exit(0);
  };
  io.close(bye);
  setTimeout(bye, 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

module.exports = { server, io, rooms, store };
