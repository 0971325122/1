'use strict';
/*
 * PIXEL ARENA - 測試用的假 Turso：照公開的規格（Hrana over HTTP，POST /v2/pipeline）回應，後面是一個本機的 SQLite。
 * 用來在沒有真的 Turso 帳號的情況下測 server/turso.js，也能故意出錯：
 *   faults.push('refuse')  收到就把連線切掉，什麼都沒做
 *   faults.push('lost')    做完了，但是回應之前把連線切掉（最麻煩的一種：對方不知道有沒有成功）
 *   faults.push('500')     回 HTTP 500，什麼都沒做
 *   down = true            一直切斷；delay = 毫秒，每次回應前等多久
 * 每一筆故障只用一次，照順序。log 記下每次請求的 SQL。
 */
const http = require('http');
const { DatabaseSync } = require('node:sqlite');

const val = (v) => (v.type === 'null' ? null : v.type === 'integer' ? BigInt(v.value) : v.type === 'blob' ? Buffer.from(v.base64, 'base64') : v.value);
const enc = (v) => (v === null ? { type: 'null' } : typeof v === 'bigint' ? { type: 'integer', value: String(v) } : typeof v === 'number' ? { type: 'float', value: v }
  : typeof v === 'string' ? { type: 'text', value: v } : { type: 'blob', base64: Buffer.from(v).toString('base64') });

function start(o) {
  o = o || {};
  const db = new DatabaseSync(o.file || ':memory:');
  const F = { db, token: o.token || 'fake-token', faults: [], down: false, delay: 0, log: [], requests: 0, auth: 0 };

  let stored = {};                                         // store_sql：先存起來、之後用編號引用（我們的程式不用，官方套件會用）
  function execute(s) {
    const sql = s.sql === undefined || s.sql === null ? stored[s.sql_id] : s.sql;
    F.log.push(sql);
    const st = db.prepare(sql); st.setReadBigInts(true);
    const args = (s.args || []).map(val), cols = st.columns();
    let rows = [], r = { changes: 0n, lastInsertRowid: null };
    if (cols.length) rows = st.all(...args).map((x) => cols.map((c) => enc(x[c.name])));
    else r = st.run(...args);
    return { cols: cols.map((c) => ({ name: c.name, decltype: c.type })), rows: s.want_rows === false ? [] : rows, affected_row_count: Number(r.changes),
      last_insert_rowid: r.lastInsertRowid === null ? null : String(r.lastInsertRowid), replication_index: null, rows_read: 0, rows_written: 0, query_duration_ms: 0 };
  }
  const fail = (e) => ({ message: 'SQLite error: ' + e.message, code: /constraint/i.test(e.message) ? 'SQLITE_CONSTRAINT' : 'SQLITE_ERROR' });
  function batch(b) {
    const ok = [], bad = [];
    const cond = (c) => (!c ? true : c.type === 'ok' ? !!ok[c.step] : c.type === 'error' ? !!bad[c.step] : c.type === 'not' ? !cond(c.cond)
      : c.type === 'and' ? c.conds.every(cond) : c.type === 'or' ? c.conds.some(cond) : c.type === 'is_autocommit' ? !db.isTransaction : false);
    b.steps.forEach((s, i) => {
      ok[i] = bad[i] = null;
      if (!cond(s.condition)) return;
      try { ok[i] = execute(s.stmt); } catch (e) { bad[i] = fail(e); }
    });
    return { step_results: ok, step_errors: bad };
  }
  function pipeline(reqs) {
    stored = {};
    const results = reqs.map((r) => {
      try {
        if (r.type === 'execute') return { type: 'ok', response: { type: 'execute', result: execute(r.stmt) } };
        if (r.type === 'batch') return { type: 'ok', response: { type: 'batch', result: batch(r.batch) } };
        if (r.type === 'store_sql') { stored[r.sql_id] = r.sql; return { type: 'ok', response: { type: 'store_sql' } }; }
        if (r.type === 'close_sql') { delete stored[r.sql_id]; return { type: 'ok', response: { type: 'close_sql' } }; }
        if (r.type === 'close') return { type: 'ok', response: { type: 'close' } };
        if (r.type === 'get_autocommit') return { type: 'ok', response: { type: 'get_autocommit', is_autocommit: !db.isTransaction } };
        if (r.type === 'sequence') { db.exec(r.sql); return { type: 'ok', response: { type: 'sequence' } }; }
        throw new Error('不支援 ' + r.type);
      } catch (e) { return { type: 'error', error: fail(e) }; }
    });
    if (db.isTransaction) db.exec('ROLLBACK');            // 連線關掉時沒有 COMMIT 的交易都不算
    return { baton: null, base_url: null, results };
  }

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      F.requests++;
      const fault = F.down ? 'refuse' : F.faults.shift();
      if (fault === 'refuse') { req.socket.destroy(); return; }
      const send = (code, x) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
      if (fault === '500') { send(500, { error: 'internal' }); return; }
      if (req.headers.authorization !== 'Bearer ' + F.token) { F.auth++; send(401, { error: 'Unauthorized' }); return; }
      if (req.method !== 'POST' || req.url !== '/v2/pipeline') { send(404, { error: 'not found' }); return; }
      const out = pipeline(JSON.parse(body).requests);
      if (fault === 'lost') { req.socket.destroy(); return; }
      if (F.delay) await new Promise((r) => setTimeout(r, F.delay));
      send(200, out);
    });
  });
  return new Promise((resolve) => server.listen(o.port || 0, '127.0.0.1', () => {
    F.url = 'http://127.0.0.1:' + server.address().port;
    F.stop = () => new Promise((r) => { server.close(() => { try { db.close(); } catch (e) { /* 已經關了 */ } r(); }); server.closeAllConnections(); });
    resolve(F);
  }));
}
module.exports = { start };
