'use strict';
/*
 * PIXEL ARENA - V0.2 測試共用工具
 *
 * 和 V0.1 的 run-tests.js 同一套做法：真的把伺服器跑起來，用真正的 Socket.IO 連線當玩家。
 * 機器人只會送「按了哪些鍵、瞄準哪裡」，和瀏覽器走同一條協定；沒有任何本地模擬玩家。
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { io } = require('socket.io-client');
const { performance } = require('perf_hooks');
const CFG = require('../shared/config.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'test-output');
const STEP = 1000 / CFG.TICK_RATE;
const IN = CFG.IN, FL = CFG.FL;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = { passed: 0, failed: 0, skipped: 0, failures: [] };

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function near(v, target, tol, what) { assert(Math.abs(v - target) <= tol, `${what}：預期約 ${target}（±${tol}），實際 ${Math.round(v * 100) / 100}`); }

async function test(name, fn) {
  const t0 = Date.now();
  try {
    const note = await fn();
    R.passed++;
    console.log(`  ✓ ${name}${note ? '　→ ' + note : ''}  (${Date.now() - t0} ms)`);
  } catch (e) {
    R.failed++; R.failures.push(name + '：' + e.message);
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
// 這台電腦缺了要比對的資料時用：照實印出來，不算通過也不算失敗
function skip(name, why) { R.skipped++; console.log(`  － ${name}（略過：${why}）`); }
function group(title) { console.log('\n■ ' + title); }
function finish(extra) {
  console.log(`\n結果：${R.passed} 項通過，${R.failed} 項失敗${R.skipped ? `，${R.skipped} 項略過` : ''}`);
  if (R.failures.length) { console.log('失敗項目：'); R.failures.forEach((f) => console.log('  - ' + f)); }
  if (extra) console.log(extra);
  setTimeout(() => process.exit(R.failed ? 1 : 0), 300);
}

function dbFile(name) {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, name);
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(f + suffix); } catch (e) { /* 沒有就算了 */ } }
  return f;
}

// ---------------------------------------------------------------- 伺服器子行程
function startServer(port, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server/index.js'], {
      cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(port), LOG_LEVEL: 'silent', PA_DB: 'off', PA_WEB: 'raw' }, env || {}), stdio: ['ignore', 'pipe', 'pipe']
    });
    let err = '', done = false;
    child.stderr.on('data', (d) => { err += d; });
    child.on('exit', (code) => { if (code && !done) reject(new Error('伺服器結束，代碼 ' + code + '\n' + err)); });
    const t0 = Date.now();
    (function poll() {
      getJson(port, '/healthz').then(() => { done = true; resolve({ child, port, stderr: () => err, stop: () => stopServer(child) }); }, () => {
        if (Date.now() - t0 > 8000) reject(new Error('伺服器 8 秒內沒有啟動\n' + err)); else setTimeout(poll, 100);
      });
    })();
  });
}
function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) { resolve(child.exitCode); return; }
    child.on('exit', (code) => resolve(code));
    child.kill('SIGTERM');
    setTimeout(() => resolve('timeout'), 3000);
  });
}
function getJson(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
function getRaw(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', body: b }));
    }).on('error', reject);
  });
}

// ---------------------------------------------------------------- 機器人玩家（真實連線）
class Bot {
  constructor(name, port, opts) {
    opts = opts || {};
    this.name = name; this.port = port;
    this.bits = 0; this.once = 0; this.aim = 0; this.seq = 0;
    this.events = []; this.snap = null; this.me = null; this.roster = null; this.id = 0; this.room = '';
    this.items = []; this.smokes = []; this.grenades = []; this.match = null;
    this.snapCount = 0; this.bytes = 0; this.timer = null; this.sending = true;
    this.answerPing = opts.answerPing === true;        // 瀏覽器端會回應伺服器心跳（量延遲用）。測試預設不回應，命中判定才不會被延遲補償影響；網路測試再打開
    this.kicked = ''; this.unlocks = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.socket = io('http://127.0.0.1:' + this.port, { transports: ['websocket'], forceNew: true, reconnection: false });
      this.socket.on('connect', resolve);
      this.socket.on('connect_error', reject);
      this.socket.on('kick', (m) => { this.kicked = m; });
      this.socket.on('unlock', (l) => { this.unlocks = this.unlocks.concat(l); });
      this.socket.on('sp', (cb) => { if (this.answerPing && typeof cb === 'function') cb(); });
      this.socket.on('s', (s) => {
        this.snap = s; this.me = s.me; this.snapCount++;
        if (this.measure) this.bytes += JSON.stringify(s).length;
        if (s.ro) this.roster = s.ro;
        if (s.it) this.items = s.it;
        if (s.sm) this.smokes = s.sm;
        this.grenades = s.g || [];
        this.match = s.m;
        if (s.e) { const t = Date.now(); for (const e of s.e) { e.t = t; this.events.push(e); } }
        if (this.onSnap) this.onSnap(s);
      });
    });
  }
  call(ev, data) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('伺服器沒有回應 ' + ev)), 3000);
      const cb = (r) => { clearTimeout(t); resolve(r); };
      if (data === undefined) this.socket.emit(ev, cb); else this.socket.emit(ev, data, cb);
    });
  }
  async hello(creds) {
    if (!this.socket) await this.connect();
    const r = await this.call('hello', Object.assign({ name: this.name }, creds || this.creds || {}));
    if (r && r.ok && r.pid) this.creds = { pid: r.pid, token: r.token || (creds || this.creds || {}).token };
    this.profile = r && r.profile;
    return r;
  }
  startInputs() {
    // 和瀏覽器端一樣：依照時鐘固定每秒送 30 筆輸入
    const t0 = performance.now(); let sent = 0;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      const due = Math.floor((performance.now() - t0) / STEP);
      if (due - sent > 3) sent = due - 3;
      while (sent < due) {
        sent++;
        if (!this.sending || !this.socket.connected) continue;
        // aimD 有設的話送四個數字（V0.3：準心離自己多遠，全員——處刑！的落點用），沒設就照舊送三個
        this.socket.emit('i', this.aimD == null ? [++this.seq, this.bits | this.once, this.aim] : [++this.seq, this.bits | this.once, this.aim, this.aimD]);
        this.once = 0;
      }
    }, 5);
  }
  async join(opts) {
    if (!this.socket) await this.connect();
    const res = await this.call('join', Object.assign({ name: this.name }, opts || {}));
    if (res.ok) {
      this.id = res.id; this.room = res.room; this.joinName = res.name; this.info = res; this.rk = res.rk;
      this.startInputs();
    }
    return res;
  }
  leave() { if (this.timer) clearInterval(this.timer); this.timer = null; if (this.socket) this.socket.disconnect(); }
  // 模擬網路突然斷掉（不是玩家自己按離開）：直接關掉底層連線
  drop() { if (this.timer) clearInterval(this.timer); this.timer = null; if (this.socket) this.socket.io.engine.close(); }
  dbg(d) { return this.call('dbg', d); }
  async tp(x, y, aim) { this.aim = aim === undefined ? this.aim : aim; return this.dbg({ cmd: 'tp', x, y, aim: this.aim }); }
  state() { return this.dbg({ cmd: 'state' }); }
  reset() { return this.dbg({ cmd: 'reset' }); }
  // 等到活著（上一個測試可能把這個人打倒了，要等 3 秒重生）再回復滿狀態
  async ready() {
    for (let i = 0; i < 120; i++) { const st = await this.state(); if (st.alive) break; await sleep(50); }
    this.bits = 0; this.once = 0;
    return this.reset();
  }
  async weapon(i) { this.socket.emit('w', i); await sleep(380); }      // 換武器後 0.3 秒才能攻擊
  async tap(bit) { this.once |= bit; await sleep(STEP * 2.5); }
  async hold(bits, ms) { this.bits |= bits; await sleep(ms); this.bits &= ~bits; }
  clear() { this.events.length = 0; }
  ev(type, f) { return this.events.filter((e) => e[0] === type && (!f || f(e))); }
  row(id) { return this.snap ? this.snap.p.find((r) => r[0] === (id || this.id)) : null; }
  flags(id) { const r = this.row(id); return r ? r[6] : 0; }
  async waitFor(pred, ms, what) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (pred()) return Date.now() - t0; await sleep(10); }
    throw new Error('等不到：' + what + '（' + ms + ' ms）');
  }
}

// ---------------------------------------------------------------- 在地圖上找測試用的位置
function finder(MAP) {
  function boxFree(x0, y0, x1, y1, avoidItems) {
    for (const r of MAP.rects) if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0) return false;
    if (avoidItems) {
      for (const it of MAP.items) if (it.x > x0 - 22 && it.x < x1 + 22 && it.y > y0 - 22 && it.y < y1 + 22) return false;
      for (const s of MAP.supplies) if (s.x > x0 - 26 && s.x < x1 + 26 && s.y > y0 - 26 && s.y < y1 + 26) return false;
    }
    return x0 > 8 && y0 > 8 && x1 < MAP.PW - 8 && y1 < MAP.PH - 8;
  }
  return {
    boxFree,
    // 一條長 len 的橫向空地（上下各留 16 px）
    lane(len, avoidItems) {
      for (let y = 40; y < MAP.PH - 40; y += 8) for (let x = 40; x < MAP.PW - len - 40; x += 8) {
        if (boxFree(x - 16, y - 16, x + len + 16, y + 16, avoidItems)) return { x, y };
      }
      throw new Error('找不到夠長的空地');
    },
    // 一塊 w x h 的空地（回傳左上角）
    area(w, h, avoidItems) {
      for (let y = 30; y < MAP.PH - h - 30; y += 8) for (let x = 30; x < MAP.PW - w - 30; x += 8) {
        if (boxFree(x - 8, y - 8, x + w + 8, y + h + 8, avoidItems)) return { x, y };
      }
      return null;
    },
    // 左右兩邊都有空地的直立薄掩體（會擋人、擋子彈、擋爆炸）
    thinWall(side, avoidItems) {
      side = side || 60;
      for (let i = MAP.objStart; i < MAP.rects.length; i++) {
        const r = MAP.rects[i];
        if (r.w > 8 || r.h < 14) continue;
        const cy = r.y + r.h / 2;
        if (boxFree(r.x - side, cy - 7, r.x, cy + 7, avoidItems) && boxFree(r.x + r.w, cy - 7, r.x + r.w + side, cy + 7, avoidItems)) return { r, cy };
      }
      throw new Error('找不到可用的路障');
    }
  };
}

module.exports = { ROOT, OUT, STEP, IN, FL, CFG, R, sleep, assert, near, test, skip, group, finish, dbFile, startServer, stopServer, getJson, getRaw, Bot, finder };
