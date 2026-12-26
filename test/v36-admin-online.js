'use strict';
/*
 * PIXEL ARENA V0.36.2 - 線上伺服器（server/index.js）的管理員入口：輸入代碼 → 這條連線變成管理員 → 送指令
 *
 * 伺服器在這個行程裡直接載入；socket.io 換成一個很小的替身（只把「有人連上來」交給測試），所以不用真的開連線，也不用先裝套件。
 * 管理員代碼、擁有者代碼都是每次執行當場隨機產生的，只放在這個行程的環境變數裡——跟主機上的 PA_ADMIN_CODE 無關，這個檔案裡沒有任何代碼。
 *
 *   執行： npm run test:admin
 */
const crypto = require('crypto');
const Module = require('module');
const ADMIN = crypto.randomBytes(12).toString('hex'), OWNER = crypto.randomBytes(8).toString('hex');
process.env.PA_ADMIN_CODE = ADMIN; process.env.PA_OWNER_CODE = OWNER; process.env.PORT = '0'; process.env.HOST = '127.0.0.1'; process.env.PA_DB = '';
process.env.TRUST_PROXY = '1'; process.env.RENDER = 'true';      // 跟線上一樣：Render 的代理後面
delete process.env.PA_TEST_HOOKS; delete process.env.PA_TEST_CHARS; delete process.env.LOG_LEVEL;

class Server { constructor() { Server.last = this; this.h = {}; } on(n, f) { this.h[n] = f; } close(cb) { if (cb) cb(); } emit() {} to() { return { emit() {} }; } }
const load = Module._load;
Module._load = function (request) { return request === 'socket.io' ? { Server } : load.apply(this, arguments); };

const out = [], keep = console.log;
console.log = (...a) => { out.push(a.join(' ')); };
require('../server/index.js');
Module._load = load;

let pass = 0, failed = 0;
const ok = (c, m) => { keep((c ? '  ✓ ' : '  ✗ ') + m); if (c) pass++; else failed++; };
const mk = (ip, headers) => { const s = { id: 'sock-' + Math.random(), h: {}, handshake: { headers: headers || {}, address: ip }, on(n, f) { this.h[n] = f; }, emit() {}, timeout() { return { emit() {} }; }, disconnect() { this.gone = true; }, join() {}, leave() {} }; Server.last.h.connection(s); return s; };
const call = (s, n, d) => { let r; s.h[n](d, (x) => { r = x; }); return r; };

setTimeout(() => {
  keep('PIXEL ARENA V0.36.2 線上伺服器的管理員入口測試');
  keep('\n■ 輸入管理員代碼 → 這條連線變成管理員 → 每一條指令都檢查');
  const a = mk('198.51.100.1');
  ok(call(a, 'caps', {}).adminSet === false, '沒有擁有者代碼的連線：不告訴它這台有沒有設管理員代碼');
  const caps = call(a, 'caps', { tk: OWNER });
  ok(caps.testChars && caps.adminSet === true && caps.admin === false, '擁有者：看得到「管理員代碼」那一列，還不是管理員');
  ok(!a.h.dbg, '線上沒有開 PA_TEST_HOOKS：沒有 dbg 這個入口');
  ok(call(a, 'adm', { a: 'run', line: 'god' }).ok === false, '還沒進場：拒絕');
  const j = call(a, 'join', { name: '神父', loadout: { c: 'priest' }, tk: OWNER });
  ok(j && j.ok && j.ch === 'priest', '用擁有者代碼以神父進場');
  const r1 = call(a, 'adm', { a: 'run', line: 'god' });
  ok(r1.ok === false && r1.denied === true, '非管理員（神父，但還沒輸入管理員代碼）：拒絕');
  ok(call(a, 'adm', { a: 'auth', code: OWNER }).ok === false && call(a, 'adm', { a: 'run', line: 'god' }).denied === true, '拿擁有者代碼當管理員代碼：不通過，指令照樣被拒絕');
  ok(call(a, 'adm', { a: 'auth', code: ADMIN }).ok === true, '輸入管理員代碼：通過');
  const r2 = call(a, 'adm', { a: 'run', line: 'god' });
  ok(r2.ok === true && r2.tm === true, '通過之後：指令執行，這一場是測試場');
  ok(call(a, 'caps', { tk: OWNER }).admin === true, 'caps 回報這條連線是管理員');
  let badOk = true;
  for (const bad of [null, 5, 'run', {}, { a: 5 }, { a: 'run' }, { a: 'run', line: 7 }, { a: 'nope' }, { a: 'run', line: { toString() { return 'god'; } } }, { a: 'auth' }, { a: 'auth', code: { length: 5 } }]) {
    let r; try { a.h.adm(bad, (x) => { r = x; }); } catch (e) { r = { crash: e.message }; }
    if (!r || r.ok !== false || r.crash) { badOk = false; keep('      格式不對的封包沒有被拒絕：' + JSON.stringify(bad) + ' → ' + JSON.stringify(r)); }
  }
  ok(badOk, '格式不對的封包都被拒絕、沒有出錯');
  ok(call(a, 'adm', { a: 'auth', code: ADMIN }).ok === true && call(a, 'adm', { a: 'out' }).ok && call(a, 'adm', { a: 'run', line: 'god off' }).denied === true, '登出之後：拒絕');

  const b = mk('198.51.100.2');
  call(b, 'join', { name: '另一個神父', loadout: { c: 'priest' }, tk: OWNER });
  ok(call(b, 'adm', { a: 'run', line: 'god' }).denied === true, '另一條連線沒有驗證過：拒絕（管理員身分一條連線一條連線算）');
  ok(call(b, 'adm', { a: 'run', line: 'god', admin: true, ctx: { admin: true } }).denied === true, '封包裡自己寫 admin: true 沒有用');
  const v = mk('198.51.100.5'); call(v, 'caps', { tk: OWNER });
  call(v, 'join', { name: '吸血鬼', loadout: { c: 'vampire' }, tk: OWNER });
  ok(call(v, 'adm', { a: 'auth', code: ADMIN }).ok === true && call(v, 'adm', { a: 'run', line: 'god' }).denied === true, '是管理員、但沒有使用神父：拒絕');

  keep('\n■ 記住這台裝置（V0.40.1）');
  { const o = (ip) => { const s = mk(ip); call(s, 'caps', { tk: OWNER }); return s; }, k = o('198.51.100.6'), r0 = call(k, 'adm', { a: 'auth', code: ADMIN }), r = call(k, 'adm', { a: 'auth', code: ADMIN, keep: true });
    ok(r0.ok && r0.pass === undefined && r.ok && typeof r.pass === 'string' && r.pass.indexOf(ADMIN) < 0, '有勾才發通行證，裡面沒有代碼'); global.PASS = r.pass;
    const n = o('198.51.100.7'); call(n, 'join', { name: '記住的神父', loadout: { c: 'priest' }, tk: OWNER });
    ok(call(n, 'adm', { a: 'auth', pass: r.pass }).ok === true && call(n, 'adm', { a: 'run', line: 'god' }).ok === true, '下一次連線用通行證：不用再輸入代碼，指令可以用');
    const bad = call(n, 'adm', { a: 'auth', pass: r.pass.slice(0, -4) + '0000' }); ok(bad.ok === false && bad.reason === 'pass' && call(n, 'adm', { a: 'run', line: 'god' }).denied === true, '改過的通行證：不收，管理員身分也沒了');
    const w = mk('198.51.100.8'); ok(call(w, 'adm', { a: 'auth', pass: r.pass }).reason === 'owner', '拿到通行證、但沒有擁有者代碼：不收');
    const v2 = o('198.51.100.8'); call(v2, 'join', { name: '吸血鬼二', loadout: { c: 'vampire' }, tk: OWNER }); ok(call(v2, 'adm', { a: 'auth', pass: r.pass }).ok && call(v2, 'adm', { a: 'run', line: 'god' }).denied === true, '用通行證進來、但沒有使用神父：指令照樣被拒絕'); }

  keep('\n■ 連續輸入錯誤會暫時鎖住');
  const own = (ip, headers) => { const s = mk(ip, headers); call(s, 'caps', { tk: OWNER }); return s; };
  const z = mk('198.51.100.9'), zr = call(z, 'adm', { a: 'auth', code: ADMIN });
  ok(zr.ok === false && zr.reason === 'owner', '沒有通過擁有者代碼的連線：連管理員代碼都不能試（對的也不收）');
  call(a, 'adm', { a: 'auth', code: ADMIN }); call(a, 'caps', { tk: '' });
  ok(call(a, 'adm', { a: 'run', line: 'god' }).denied === true, '擁有者代碼清掉之後，管理員身分也跟著沒了');
  const c = own('198.51.100.3'); let last;
  for (let i = 0; i < 5; i++) last = call(c, 'adm', { a: 'auth', code: 'guess' + i });
  ok(last.reason === 'locked' && last.wait > 0, '同一個 IP 連錯 5 次：鎖住');
  ok(call(c, 'adm', { a: 'auth', code: ADMIN }).ok === false, '鎖住的時候輸入對的代碼也不收');
  ok(call(own('198.51.100.3'), 'adm', { a: 'auth', code: ADMIN }).reason === 'locked', '同一個 IP 換一條連線也還是鎖著');
  ok(call(own('198.51.100.4'), 'adm', { a: 'auth', code: ADMIN }).ok === true, '別的 IP 不受影響');
  // 假造來源：每一次都換 X-Forwarded-For，Cloudflare 填的真正 IP 沒變
  for (let i = 0; i < 5; i++) last = call(own('10.0.0.1', { 'x-forwarded-for': '203.0.113.' + i + ', 198.51.100.20', 'cf-connecting-ip': '198.51.100.20' }), 'adm', { a: 'auth', code: 'forge' + i });
  ok(last.reason === 'locked', '每次都假造不同的 X-Forwarded-For：一樣在第 5 次鎖住（看的是 CF-Connecting-IP）');
  // 真的有很多個 IP：加起來錯 20 次就全部鎖住（前面已經錯了 1 + 2 + 5 + 5 次；登入成功不歸零）
  let n = 0; for (let i = 0; i < 20; i++) { n++; if (call(own('198.51.100.' + (100 + i)), 'adm', { a: 'auth', code: 'many' + i }).reason === 'locked') break; }
  ok(n === 7 && call(own('198.51.100.200'), 'adm', { a: 'auth', code: ADMIN }).reason === 'locked', '一直換 IP：加起來錯 20 次，全部的 IP 都鎖住', n);

  keep('\n■ 伺服器的紀錄');
  const all = out.join('\n');
  ok(/管理員指令 \{.*"cmd":"god ".*"ok":true/.test(all) && /管理員指令 \{.*"cmd":"god ".*"ok":false/.test(all) && /"name":"神父"/.test(all) && /"ip":"198\.51\.100\.1"/.test(all) && /\[\d{4}-\d\d-\d\dT[\d:.]+Z\] 管理員指令/.test(all), '主機的紀錄裡有：時間、誰、哪個 IP、什麼指令、有沒有執行');
  ok(/管理員登入 \{.*"ok":true/.test(all) && /管理員登入 \{.*"ok":false/.test(all) && /暫時鎖定/.test(all), '登入成功、失敗、鎖定也有記');
  ok(all.indexOf(ADMIN) < 0 && all.indexOf(OWNER) < 0 && all.indexOf(global.PASS) < 0 && ['guess', 'forge', 'many'].every((s) => all.indexOf(s) < 0), '紀錄裡沒有任何代碼和通行證，也沒有猜錯時輸入的字');
  ok(/管理員模式：已設定管理員代碼/.test(all), '啟動時只說「已設定」，不印代碼');

  keep('\n結果：' + pass + ' 項通過，' + failed + ' 項失敗');
  process.exit(failed ? 1 : 0);
}, 300);
