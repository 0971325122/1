'use strict';
/*
 * PIXEL ARENA V0.36.2 - 管理員代碼的比對（只有線上的伺服器 server/index.js 用；單機版不打包這個檔案）
 *
 * 代碼只從主機的環境變數 PA_ADMIN_CODE 讀進來，交給 createGate()。這個檔案、其他任何檔案、文件、測試和紀錄裡都沒有它的內容：
 *   ・讀進來之後只留它的 SHA-256，原本的字串不存；
 *   ・比對用固定時間的比較（crypto.timingSafeEqual），不會因為「前面幾個字對了」而比較久；
 *   ・不管對錯，都不把輸入的字寫進紀錄。
 *
 * 連續輸入錯誤會暫時鎖住（照 IP 算）：10 分鐘內錯 5 次 → 鎖 15 分鐘；鎖住的期間連正確的代碼也不收。
 * 不管從幾個 IP 來，10 分鐘內加起來錯 20 次 → 全部鎖 15 分鐘（V0.40）：換 IP、假造來源也只有這麼多次機會。
 * 能走到這裡的只有已經通過擁有者代碼的連線（server/index.js），所以外人沒辦法故意把這一道鎖住。
 * 記住這台裝置（V0.40.1）：輸入對的代碼時可以要一張通行證 issue()，瀏覽器存的是它、不是代碼；KEEP_MS（30 天）後失效，之後要再輸入代碼。
 *   內容是「到期時間 + 亂數 + 簽章」。簽章的鑰匙從管理員代碼和擁有者代碼算出來，所以不用存任何東西，伺服器重開照樣認得，換掉任何一組代碼就全部失效。
 *   鑰匙用 scrypt 算（故意很慢）：就算有人拿到一張通行證，要拿它回頭猜代碼，每猜一次都要花這麼久。
 *   通行證猜不到，所以不對的不算錯誤次數；鎖住的時候有通行證的裝置照樣進得來（別人亂猜不會把本人擋在外面）。
 *
 * 代碼太短（少於 8 個字）或跟擁有者代碼一樣 → 管理員功能整個不開（why 說原因；伺服器啟動時會印出來，不印代碼）。
 */
const crypto = require('crypto');

const MIN_LEN = 8, TRIES = 5, ALL_TRIES = 20, WINDOW_MS = 10 * 60 * 1000, LOCK_MS = 15 * 60 * 1000, INPUT_MAX = 200;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000, PASS = /^1\.(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/;
const digest = (s) => crypto.createHash('sha256').update(s, 'utf8').digest();

function createGate(o) {
  o = o || {};
  const code = typeof o.code === 'string' ? o.code.trim() : '';
  const other = typeof o.ownerCode === 'string' ? o.ownerCode.trim() : '';
  const why = !code ? 'unset' : code.length < MIN_LEN ? 'short' : (other && code === other ? 'same' : '');
  const key = why ? null : digest(code);
  const signKey = why ? null : crypto.scryptSync(code, 'pixel-arena admin pass v1|' + other, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const sign = (body) => crypto.createHmac('sha256', signKey).update(body, 'utf8').digest();
  const clock = typeof o.now === 'function' ? o.now : Date.now;
  const fails = new Map();           // IP -> { n, since, until }
  const all = { n: 0, since: 0, until: 0 };      // 所有 IP 加起來
  const waitOf = (ip) => { const f = fails.get(ip); return Math.max(0, (f ? f.until : 0) - clock(), all.until - clock()); };
  // 回傳 { ok } 或 { ok: false, reason: 'off' 沒開 | 'locked' 鎖住中（wait 還要幾毫秒）| 'wrong' 不對（left 還能錯幾次；0 = 這一次之後鎖住了）}
  function check(ip, input) {
    ip = typeof ip === 'string' && ip ? ip : '?';
    if (!key) return { ok: false, reason: 'off' };
    const wait = waitOf(ip);
    if (wait > 0) return { ok: false, reason: 'locked', wait };
    const good = typeof input === 'string' && input.length > 0 && input.length <= INPUT_MAX && crypto.timingSafeEqual(digest(input.trim()), key);
    if (good) { fails.delete(ip); return { ok: true }; }
    const now = clock();
    let f = fails.get(ip);
    if (!f || now - f.since > WINDOW_MS) { f = { n: 0, since: now, until: 0 }; fails.set(ip, f); }
    f.n++;
    if (now - all.since > WINDOW_MS) { all.n = 0; all.since = now; }
    if (++all.n >= ALL_TRIES) { all.until = now + LOCK_MS; all.n = 0; all.since = now; if (typeof o.onLock === 'function') o.onLock(ip, true); return { ok: false, reason: 'locked', wait: LOCK_MS, left: 0 }; }
    if (fails.size > 5000) { for (const [k, v] of fails) if (v.until <= now && now - v.since > WINDOW_MS) fails.delete(k); }
    if (f.n >= TRIES) { f.until = now + LOCK_MS; f.n = 0; f.since = now; if (typeof o.onLock === 'function') o.onLock(ip, false); return { ok: false, reason: 'locked', wait: LOCK_MS, left: 0 }; }
    return { ok: false, reason: 'wrong', left: TRIES - f.n };
  }
  // 發一張通行證（只有剛剛輸入對代碼的時候，server/index.js 才會叫）
  function issue() {
    if (!key) return '';
    const body = '1.' + (clock() + KEEP_MS) + '.' + crypto.randomBytes(16).toString('hex');
    return body + '.' + sign(body).toString('hex');
  }
  // 驗一張通行證：{ ok } 或 { ok: false, reason: 'off' | 'pass' 失效了或不是這台發的 }
  function checkPass(input) {
    if (!key) return { ok: false, reason: 'off' };
    const m = typeof input === 'string' && input.length <= INPUT_MAX ? PASS.exec(input) : null;
    if (!m) return { ok: false, reason: 'pass' };
    const good = crypto.timingSafeEqual(Buffer.from(m[3], 'hex'), sign('1.' + m[1] + '.' + m[2])), left = +m[1] - clock();
    return good && left > 0 && left <= KEEP_MS ? { ok: true } : { ok: false, reason: 'pass' };
  }
  return { enabled: !!key, why, check, issue, checkPass, locked: (ip) => waitOf(typeof ip === 'string' && ip ? ip : '?') > 0 };
}

module.exports = { createGate, MIN_LEN, TRIES, ALL_TRIES, WINDOW_MS, LOCK_MS, KEEP_MS };
