'use strict';
/*
 * PIXEL ARENA - 玩家資料存在 Turso（雲端的 SQLite）
 *
 * 用途：主機的磁碟重啟就清空的時候（Render 免費方案），把玩家資料放在外面。查詢和計算的邏輯在 server/store.js 的 StoreLogic，這裡只管怎麼送。
 *   TURSO_DATABASE_URL   資料庫網址（libsql://…turso.io）
 *   TURSO_AUTH_TOKEN     權杖。等於這個資料庫的密碼：只放在主機的環境變數，不寫進程式、紀錄、錯誤訊息
 * 有設 PA_DB 的時候以 PA_DB 為準、不連 Turso（自動測試都會設 PA_DB，不會寫進真的資料庫）。
 *
 * 連線方式：Turso 的 SQL over HTTP（POST /v2/pipeline，https://docs.turso.tech/sdk/http/reference），用 Node 內建的 fetch，不用另外裝套件。
 * 一個 yield 出來的操作 = 一次請求，每次都在同一個請求裡關掉連線，所以沒有跨請求的交易。
 *
 * 要記得的：
 *   - 連不上的時候不會改存到本機檔案。改存的話，玩家的瀏覽器會拿到新的身分、把 Turso 上的舊身分蓋掉，之後就找不回來了。
 *     所以連上之前 enabled 是 false（遊戲照常可玩），背景每隔一段時間再試；連上之後某一次失敗，就只有那一次失敗。
 *   - addStats／recordMatch／useLoadout／touchName／casinoSave 排隊依序寫，失敗了留在隊伍裡重試。每一筆有代號（once），記在 write_log 表：
 *     送出去之後斷線、不知道有沒有寫進去時，帶同一個代號重送，不會算兩次。
 *   - 對戰的迴圈不等資料庫：房間交出統計就繼續跑。
 */
const fs = require('fs');
const crypto = require('crypto');
const { logic, listMigrations, nowSec } = require('./store.js');

const TIMEOUT_MS = 4000;             // 一次請求最多等多久
const QUEUE_MAX = 2000;              // 還沒寫進去的最多留幾筆（連不上很久的時候，從最舊的開始丟）
const RETRY_MS = [500, 1000, 2000, 5000, 10000, 30000];
const CACHE_MS = 5000;               // 排行榜和比賽紀錄：這段時間內重複問就給同一份（免得有人一直重新整理把額度用完）
const LOG_KEEP = 3 * 86400;          // write_log 留幾秒

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// retry：等一下再試可能會成功（網路、逾時、對面忙）；sent：可能已經執行了，只是沒收到回應
class TursoError extends Error {
  constructor(message, o) { super(message); this.name = 'TursoError'; Object.assign(this, { retry: false, sent: false, code: '' }, o); }
}

// libsql://、turso://、https:// 都收；http:// 只收本機（測試用），免得權杖沒加密就送出去
function cleanUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim().replace(/^(libsql|turso|wss):/i, 'https:')); } catch (e) { throw new TursoError('TURSO_DATABASE_URL 的格式不對（應該像 libsql://名稱-帳號.turso.io）'); }
  const local = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new TursoError('TURSO_DATABASE_URL 要用 libsql:// 或 https://');
  return u.origin;
}

// ---------------------------------------------------------------- 值的編碼
function encode(v) {
  if (v === null) return { type: 'null' };
  if (typeof v === 'string') return { type: 'text', value: v };
  if (typeof v === 'number' && Number.isSafeInteger(v)) return { type: 'integer', value: String(v) };
  if (typeof v === 'number' && Number.isFinite(v)) return { type: 'float', value: v };
  throw new TursoError('不能存進資料庫的值：' + typeof v);
}
function decode(v) {
  if (v.type === 'integer') return Number(v.value);
  if (v.type === 'null') return null;
  if (v.type === 'blob') return Buffer.from(v.base64, 'base64');
  return v.value;
}
function rowsOf(result) {
  return result.rows.map((r) => { const o = {}; result.cols.forEach((c, i) => { o[c.name] = decode(r[i]); }); return o; });
}
const stmt = (op, rows) => ({ sql: op.sql, args: op.args.map(encode), want_rows: rows });

// Migration 檔拆成一句一句（一次請求的每一步只能放一句）。註解拿掉；引號裡的 ; 和 -- 不算
function splitSql(text) {
  const out = []; let cur = '', q = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === q) q = ''; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === '-' && text[i + 1] === '-') { while (i < text.length && text[i] !== '\n') i++; cur += '\n'; continue; }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

class TursoStore {
  /* opts: { url, token, log, timeout, retry: [毫秒…], upTo: 只執行到第幾號 Migration（測試用） } */
  constructor(opts) {
    this.url = cleanUrl(opts.url);
    this.token = String(opts.token || '').trim();
    if (!this.token) throw new TursoError('有設 TURSO_DATABASE_URL，但是沒有設 TURSO_AUTH_TOKEN');
    this.log = opts.log || function () {};
    this.timeout = opts.timeout || TIMEOUT_MS;
    this.retry = opts.retry || RETRY_MS;
    this.upTo = opts.upTo;
    this.kind = 'turso'; this.enabled = false; this.reason = '還沒連上 Turso'; this.version = 0; this.applied = [];
    this.queue = []; this.pumping = false; this.closing = false; this.closed = false;
    this.cache = new Map();
  }

  // ---------------------------------------------------------------- 送出去
  async post(requests) {
    let res, body;
    try {
      res = await fetch(this.url + '/v2/pipeline', {
        method: 'POST', headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: requests.concat([{ type: 'close' }]) }), signal: AbortSignal.timeout(this.timeout)
      });
      body = await res.text();
    } catch (e) {
      const slow = e && (e.name === 'TimeoutError' || e.name === 'AbortError'), why = e && e.cause && e.cause.code;
      throw new TursoError(slow ? 'Turso 沒有在 ' + this.timeout / 1000 + ' 秒內回應' : '連不上 Turso' + (why ? '（' + why + '）' : ''), { retry: true, sent: true, slow });
    }
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) throw new TursoError('Turso 不接受這個權杖（TURSO_AUTH_TOKEN 不對、過期，或不是這個資料庫的），HTTP ' + res.status);
      if (res.status === 404) throw new TursoError('找不到這個 Turso 資料庫（TURSO_DATABASE_URL 不對，或資料庫被刪掉了），HTTP 404');
      throw new TursoError('Turso 回應 HTTP ' + res.status, { retry: res.status >= 500 || res.status === 429 || res.status === 408, sent: res.status >= 500 });
    }
    let out;
    try { out = JSON.parse(body).results; } catch (e) { out = null; }
    if (!Array.isArray(out) || out.length < requests.length) throw new TursoError('看不懂 Turso 的回應', { retry: true, sent: true });
    return out.slice(0, requests.length).map((r) => { if (r.type !== 'ok') throw sqlError(r.error); return r.response.result; });
  }

  // 斷線（例如閒置太久的連線剛好被對面關掉）馬上重送一次。重送安全的理由見 store.js 的 tx()
  async send(requests) {
    try { return await this.post(requests); }
    catch (e) { if (!e.retry || e.slow || this.closed) throw e; await sleep(50); return this.post(requests); }
  }

  // ---------------------------------------------------------------- 執行 StoreLogic 的操作
  async exec(op) {
    if (op.k === 'tx') return this.transact(op.ops, op.once);
    const ops = op.k === 'many' ? op.ops : [op];
    const res = await this.send(ops.map((o) => ({ type: 'execute', stmt: stmt(o, o.k !== 'run') })));
    const out = ops.map((o, i) => (o.k === 'run' ? undefined : o.k === 'get' ? rowsOf(res[i])[0] : rowsOf(res[i])));
    return op.k === 'many' ? out : out[0];
  }

  // 一筆交易 = 一個 batch：前一步成功才做下一步，最後沒有 COMMIT 成功就 ROLLBACK
  async transact(ops, once) {
    const list = [{ sql: 'BEGIN IMMEDIATE', args: [] }];
    if (once) list.push({ sql: 'INSERT INTO write_log (op, at) VALUES (?, ?)', args: [once, nowSec()] });
    list.push(...ops, { sql: 'COMMIT', args: [] });
    const steps = list.map((o, i) => (i ? { condition: { type: 'ok', step: i - 1 }, stmt: stmt(o, false) } : { stmt: stmt(o, false) }));
    steps.push({ condition: { type: 'not', cond: { type: 'ok', step: list.length - 1 } }, stmt: { sql: 'ROLLBACK', args: [], want_rows: false } });
    const [r] = await this.send([{ type: 'batch', batch: { steps } }]);
    const bad = r.step_errors.findIndex((e) => e);
    if (bad < 0) return;
    const err = sqlError(r.step_errors[bad]);
    if (once && bad === 1 && err.dup) return;             // 代號已經在了 = 上一次其實有寫進去
    throw err;
  }

  async drive(gen) {
    let r = gen.next();
    while (!r.done) {
      let v;
      try { v = await this.exec(r.value); } catch (e) { r = gen.throw(e); continue; }
      r = gen.next(v);
    }
    return r.value;
  }

  // ---------------------------------------------------------------- 連線與 Migration
  async connect() {
    await this.exec({ k: 'tx', ops: [
      { sql: 'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)', args: [] },
      { sql: 'CREATE TABLE IF NOT EXISTS write_log (op TEXT PRIMARY KEY, at INTEGER NOT NULL)', args: [] },
      { sql: 'DELETE FROM write_log WHERE at < ?', args: [nowSec() - LOG_KEEP] }
    ] });
    const versions = async () => new Set((await this.exec({ k: 'all', sql: 'SELECT version FROM schema_migrations', args: [] })).map((r) => r.version));
    let done = await versions();
    for (const m of listMigrations()) {
      if (done.has(m.version) || (this.upTo && m.version > this.upTo)) continue;
      const ops = splitSql(fs.readFileSync(m.file, 'utf8')).map((sql) => ({ sql, args: [] }));
      ops.unshift({ sql: 'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', args: [m.version, m.name, nowSec()] });
      try { await this.transact(ops); }
      catch (e) {
        if (e.retry) throw e;
        done = await versions();                          // 新舊兩台伺服器同時啟動：另一台剛好先做完了，或是上一次其實有寫進去
        if (!done.has(m.version)) throw new TursoError('Migration ' + m.name + ' 失敗：' + e.message);
        continue;
      }
      done.add(m.version); this.applied.push(m.name);
      this.log('Turso 已執行 Migration ' + m.name);
    }
    this.version = Math.max(0, ...done);
    this.enabled = !this.closed; this.reason = '';
  }

  // 啟動時叫一次：第一次的結果出來就回來（連不上也不會丟例外），之後在背景一直試到連上為止
  async start() {
    let n = 0, said = '';
    const attempt = async () => {
      try { await this.connect(); this.log('已連上 Turso，玩家資料第 ' + this.version + ' 版結構'); return true; }
      catch (e) {
        this.reason = e.message;
        if (said !== e.message) { said = e.message; this.log('Turso 無法使用，玩家資料先不保存，會繼續重試：' + e.message); }
        return false;
      }
    };
    if (await attempt()) return true;
    (async () => { while (!this.closed) { await sleep(this.retry[Math.min(n++, this.retry.length - 1)]); if (this.closed || await attempt()) return; } })();
    return false;
  }

  // ---------------------------------------------------------------- 排隊的寫入
  later(name, args) {
    return new Promise((resolve, reject) => {
      if (this.closed) { reject(new TursoError('資料庫已經關閉')); return; }
      if (this.queue.length >= QUEUE_MAX) { const old = this.queue.splice(1, 1)[0]; this.log('Turso 太久沒有回應，丟掉一筆最舊的紀錄（' + old.name + '）'); old.reject(new TursoError('等太久，丟掉了')); }
      this.queue.push({ name, args, once: crypto.randomBytes(12).toString('hex'), resolve, reject });
      if (!this.pumping) this.pump();
    });
  }
  async pump() {
    let fails = 0;
    this.pumping = true;
    while (this.queue.length && !this.closed) {
      const j = this.queue[0];
      try {
        const v = await this.drive(logic[j.name](...j.args, j.once));
        this.queue.shift(); this.cache.clear();
        if (fails) this.log('Turso 恢復了，繼續寫入（還有 ' + this.queue.length + ' 筆）');
        fails = 0; j.resolve(v);
      } catch (e) {
        if (e.retry) {
          if (!fails) this.log('寫入 Turso 失敗，稍後重試（' + this.queue.length + ' 筆等著寫）：' + e.message);
          await this.pause(this.closing ? 200 : this.retry[Math.min(fails, this.retry.length - 1)]); fails++;
          continue;
        }
        this.queue.shift(); this.log('寫入 Turso 失敗（' + j.name + '），這一筆沒有存：' + e.message); j.reject(e);
      }
    }
    this.pumping = false;             // 跟上面「隊伍空了」的判斷之間不能有 await，不然這時候排進來的那一筆沒有人寫
  }
  // 重試前的等待；關閉伺服器時會被叫醒，馬上再試
  pause(ms) { return new Promise((r) => { const t = setTimeout(r, ms); this.wake = () => { clearTimeout(t); r(); }; }); }
  // 等到現在排著的都寫完，最多等 ms 毫秒。回傳還剩幾筆
  async settle(ms) {
    const until = Date.now() + ms, last = this.queue[this.queue.length - 1];
    while (last && this.queue.includes(last) && Date.now() < until) await sleep(10);
    return this.queue.length;
  }
  // 關閉伺服器前：把還沒寫的寫完
  async drain(ms) {
    this.closing = true;
    if (this.wake) this.wake();
    const left = await this.settle(ms);
    if (left) this.log('關閉前還有 ' + left + ' 筆紀錄來不及寫進 Turso');
    return left;
  }
  close() { this.closed = true; this.enabled = false; }

  // ---------------------------------------------------------------- 對外的方法（和 Store 同名，回傳 Promise）
  cached(name, args) {
    const key = name + JSON.stringify(args), hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.p;
    const p = this.drive(logic[name](...args)), it = { at: Date.now(), p };
    if (this.cache.size > 50) this.cache.clear();
    this.cache.set(key, it);
    p.catch(() => { if (this.cache.get(key) === it) this.cache.delete(key); });
    return p;
  }
  leaderboard(sort, limit) { if (!/^(kd|streak|wins|xp|wave)$/.test(sort)) sort = 'kills'; return this.cached('leaderboard', [sort, limit]); }
  recentMatches(limit) { return this.cached('recentMatches', [limit]); }
  // 沒有內容的統計（離開房間、關閉伺服器時常見）不用送
  addStats(d) {
    if (d && !d.kills && !d.deaths && !d.bestStreak && !d.seconds && !d.match && !d.win && !d.wave && !Object.keys(d.weaponKills || {}).length && !Object.keys(d.weaponUses || {}).length) return Promise.resolve([]);
    return this.later('addStats', [d]);
  }
  recordMatch(s) { return this.later('recordMatch', [s]); }
  useLoadout(id, slot) { return this.later('useLoadout', [id, slot]); }
  touchName(id, name) { return this.later('touchName', [id, name]); }
  casinoSave(id, d) { return this.later('casinoSave', [id, d]); }
}
for (const m of ['hello', 'profile', 'saveLoadouts', 'loadoutAt', 'casinoOf']) TursoStore.prototype[m] = function (...args) { return this.drive(logic[m](...args)); };
TursoStore.prototype.setTitle = async function (...args) { const r = await this.drive(logic.setTitle(...args)); this.cache.clear(); return r; };

function sqlError(e) {
  const msg = String((e && e.message) || '不明的錯誤'), code = String((e && e.code) || '');
  return new TursoError(msg, { code, retry: /BUSY|LOCKED/i.test(code) || /database is locked/i.test(msg), dup: /CONSTRAINT/i.test(code) || /UNIQUE constraint/i.test(msg) });
}

// 照環境變數決定要不要用 Turso。沒有要用回傳 null
function fromEnv(env, log) {
  const url = (env.TURSO_DATABASE_URL || '').trim();
  if (!url) return null;
  if (env.PA_DB !== undefined) { log('PA_DB 和 TURSO_DATABASE_URL 都有設：以 PA_DB 為準，不連 Turso'); return null; }
  return new TursoStore({ url, token: env.TURSO_AUTH_TOKEN, log });
}

module.exports = { TursoStore, TursoError, fromEnv, splitSql, cleanUrl };
