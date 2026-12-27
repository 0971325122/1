'use strict';
/*
 * PIXEL ARENA - 玩家資料儲存（SQLite + Migration）
 *
 * V0.1 沒有資料庫：玩家的暱稱與設定只存在瀏覽器的 localStorage。
 * V0.2 用 Node.js 內建的 node:sqlite（Node 22.5 以上）把玩家資料存成一個檔案，不需要另外安裝資料庫。
 *
 * - 資料表一律用 server/migrations/NNN_*.sql 建立與修改，依編號執行一次，執行紀錄在 schema_migrations。
 * - Migration 只新增資料表與欄位，不刪除、不改名舊欄位；新欄位都有預設值，舊玩家自動套用。
 * - 玩家身分是匿名的：伺服器發一組公開 ID 與一把只有該瀏覽器知道的金鑰（資料庫只存金鑰的雜湊值），沒有帳號密碼。
 * - 所有統計數字都只來自伺服器自己算出來的戰鬥結果，客戶端沒有任何寫入統計的管道。
 * - 資料庫打不開（Node 太舊、PA_DB=off、磁碟唯讀）時遊戲照常可玩，只是不保存資料，API 會老實回報 db:false。
 *
 * 資料可以存在兩個地方，查詢和計算的邏輯只有一份（StoreLogic）：
 *   Store        本機的 SQLite 檔案（這個檔案），所有方法同步、直接回傳結果。
 *   TursoStore   雲端的 Turso（server/turso.js），同一組方法，但回傳 Promise。
 * StoreLogic 的方法是 generator：要碰資料庫的時候 yield 一個「操作」（下面的 get／all／run／many／tx），由各自的 exec() 執行後把結果送回來。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const CFG = require('../shared/config.js');
const { Loadout, weaponConfig } = require('../shared/weapons.js');
const MODES = require('../shared/modes.js');
const PROGRESS = require('../shared/progress.js');

const MIGRATION_DIR = path.join(__dirname, 'migrations');
const L = weaponConfig.loadout;
const UNLOCK_BY_ID = {};
PROGRESS.UNLOCKS.forEach(u => { UNLOCK_BY_ID[u.id] = u; });

function sha(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function nowSec() { return Math.floor(Date.now() / 1000); }
let lastRev = 0; function casinoRev() { lastRev = Math.max(lastRev + 1, Date.now()); return lastRev; }      // 賭場資料寫入的先後（V0.56）
function int(v) { v = Number(v); return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0; }

function listMigrations() {
  return fs.readdirSync(MIGRATION_DIR)
    .filter(f => /^\d{3}_.+\.sql$/.test(f)).sort()
    .map(f => ({ version: parseInt(f.slice(0, 3), 10), name: f, file: path.join(MIGRATION_DIR, f) }));
}

function cleanPresetName(raw, i) {
  let s = typeof raw === 'string' ? raw : '';
  s = s.replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, L.presetNameMax).join('');
  return s || ('配置 ' + (i + 1));
}

// ------------------------------------------------------------------ 操作（StoreLogic 只用這五種）
const get = (sql, ...args) => ({ k: 'get', sql, args });        // 一列，沒有就是 undefined
const all = (sql, ...args) => ({ k: 'all', sql, args });        // 全部的列
const run = (sql, ...args) => ({ k: 'run', sql, args });        // 寫入
const many = (...ops) => ({ k: 'many', ops });                  // 好幾個查詢一次送出去（Turso 只跑一趟網路），結果照順序放在陣列
/*
 * 好幾個寫入包成一筆交易：全部成功或全部不算。
 * once：這一筆的代號（只有 TursoStore 會給）。網路斷在一半時不知道對面有沒有收到，只能重送；帶著代號重送，同一筆不會算兩次。
 *   沒有給 once 的交易和寫入，重做一次的結果必須一樣（Turso 那邊可能會重送）。
 */
const tx = (ops, once) => ({ k: 'tx', ops, once: once || null });

class StoreLogic {
  // ------------------------------------------------------------------ 身分
  /*
   * 以 pid + token 登入；沒有、或對不上，就建立一位新玩家（回傳新的 token，只會出現這一次）。
   * 回傳 { id, pid, token?, created }
   */
  *hello(pid, token, name) {
    const t = nowSec();
    if (typeof pid === 'string' && typeof token === 'string' && /^[a-f0-9]{12}$/.test(pid) && /^[a-f0-9]{32}$/.test(token)) {
      const row = yield get('SELECT id, pid, token_hash FROM players WHERE pid = ?', pid);
      if (row && crypto.timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(sha(token)))) {
        yield* this.ensureRows(row.id, run('UPDATE players SET name = ?, last_seen = ? WHERE id = ?', name, t, row.id));
        return { id: row.id, pid: row.pid, created: false };
      }
    }
    // 先放再查編號：pid 是隨機的，重送一次也只會有一筆；真的跟別人撞到（金鑰對不上）就換一個
    const newToken = crypto.randomBytes(16).toString('hex'), hash = sha(newToken);
    let newPid, row;
    do {
      newPid = crypto.randomBytes(6).toString('hex');
      yield run('INSERT OR IGNORE INTO players (pid, token_hash, name, created_at, last_seen) VALUES (?, ?, ?, ?, ?)', newPid, hash, name, t, t);
      row = yield get('SELECT id, token_hash FROM players WHERE pid = ?', newPid);
    } while (!row || row.token_hash !== hash);
    const id = row.id;
    yield* this.ensureRows(id);
    return { id, pid: newPid, token: newToken, created: true };
  }

  // 舊玩家（在比較早的資料結構下建立的）缺的資料列，這裡補上預設值。first：同一筆交易裡要先做的寫入
  *ensureRows(id, first) {
    yield tx((first ? [first] : []).concat([
      run('INSERT OR IGNORE INTO player_stats (player_id) VALUES (?)', id),
      run('INSERT INTO loadouts (player_id, slot, name, data, uses, updated_at) SELECT ?, 0, ?, ?, 0, ? WHERE NOT EXISTS (SELECT 1 FROM loadouts WHERE player_id = ?)',
        id, '預設配置', JSON.stringify(Loadout.normalize(null)), nowSec(), id)
    ]));
    yield* this.checkUnlocks(id);
  }

  // ------------------------------------------------------------------ 賭場的會員資料（V0.56）
  *casinoOf(id) { const r = yield get('SELECT level, credit, debt, best, total, grudge, knack, nook FROM casino_members WHERE player_id = ?', id); return r ? { level: r.level, credit: r.credit, debt: r.debt, best: r.best, total: r.total, grudge: r.grudge, knack: r.knack, nook: r.nook } : { level: 0, credit: 0, debt: 0, best: 0, total: 0, grudge: 0, knack: '', nook: '' }; }
  // 等級和信用會升也會降，所以整筆蓋過去；d.rev 是寫的先後，比較舊的（重送、晚到的）不會蓋掉比較新的。最高淨賺只會往上
  *casinoSave(id, d) { yield run('INSERT INTO casino_members (player_id, level, credit, debt, best, total, grudge, knack, nook, rev, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET level = excluded.level, credit = excluded.credit, debt = excluded.debt, best = MAX(best, excluded.best), total = excluded.total, grudge = excluded.grudge, knack = CASE WHEN length(excluded.knack) = 0 THEN knack ELSE excluded.knack END, nook = CASE WHEN length(excluded.nook) = 0 THEN nook ELSE excluded.nook END, rev = excluded.rev, updated_at = excluded.updated_at WHERE excluded.rev >= rev', id, int(d.level), int(d.credit), int(d.debt), int(d.best), Number.isSafeInteger(d.total) ? d.total : 0, d.grudge ? 1 : 0, typeof d.knack === 'string' && d.knack.length < 2000 ? d.knack : '', typeof d.nook === 'string' && d.nook.length < 2000 ? d.nook : '', casinoRev(), nowSec()); }

  *touchName(id, name) { yield run('UPDATE players SET name = ?, last_seen = ? WHERE id = ?', name, nowSec(), id); }

  // ------------------------------------------------------------------ 讀取
  *profile(id) {
    const [p, sr, ws, ms, ls, us] = yield many(
      get('SELECT id, pid, name, title, active_loadout, created_at FROM players WHERE id = ?', id),
      get('SELECT kills, deaths, best_streak, play_seconds, matches, wins, xp, best_wave FROM player_stats WHERE player_id = ?', id),
      all('SELECT weapon, kills, uses FROM weapon_stats WHERE player_id = ? ORDER BY kills DESC, uses DESC', id),
      all('SELECT mode, kills, deaths, matches, wins FROM mode_stats WHERE player_id = ?', id),
      all('SELECT slot, name, data, uses FROM loadouts WHERE player_id = ? ORDER BY slot', id),
      all('SELECT item FROM unlocks WHERE player_id = ? ORDER BY unlocked_at, item', id));
    if (!p) return null;
    const s = sr || { kills: 0, deaths: 0, best_streak: 0, play_seconds: 0, matches: 0, wins: 0, xp: 0, best_wave: 0 };
    const level = PROGRESS.levelOf(s.xp);
    const weapons = ws.map(r => ({ id: r.weapon, kills: r.kills, uses: r.uses }));
    const modes = ms.map(r => ({ mode: r.mode, kills: r.kills, deaths: r.deaths, matches: r.matches, wins: r.wins }));
    const loadouts = ls.map(r => {
      let d = null; try { d = JSON.parse(r.data); } catch (e) { d = null; }
      return { slot: r.slot, name: r.name, data: Loadout.normalize(d, { testChars: true }), uses: r.uses };      // 測試用角色存著沒關係，能不能帶進場在加入時才檢查
    });
    let fav = null;
    for (const l of loadouts) if (l.uses > 0 && (!fav || l.uses > fav.uses)) fav = l;
    const unlocks = us.map(r => r.item);
    return {
      pid: p.pid, name: p.name, title: p.title, createdAt: p.created_at,
      level, xp: s.xp, xpLevel: PROGRESS.xpForLevel(level), xpNext: PROGRESS.xpForLevel(level + 1),
      kills: s.kills, deaths: s.deaths, kd: s.deaths ? Math.round(s.kills / s.deaths * 100) / 100 : s.kills,
      bestStreak: s.best_streak, playSeconds: s.play_seconds, matches: s.matches, wins: s.wins,
      bestWave: s.best_wave || 0,
      weapons, modes, loadouts,
      active: Math.min(p.active_loadout, Math.max(0, loadouts.length - 1)),
      favLoadout: fav ? { slot: fav.slot, name: fav.name, uses: fav.uses } : null,
      unlocks
    };
  }

  /*
   * 排行榜：只列出資料庫裡真的有對戰紀錄的玩家（至少一次擊殺或死亡，或玩過喪屍模式）。沒有人就回傳空陣列。
   * sort: kills | kd | streak | wins | xp | wave（V0.9 喪屍模式撐到的最高波數）
   */
  *leaderboard(sort, limit) {
    const order = {
      kills: 's.kills DESC, s.deaths ASC',
      kd: '(CAST(s.kills AS REAL) / MAX(s.deaths, 1)) DESC, s.kills DESC',
      streak: 's.best_streak DESC, s.kills DESC',
      wins: 's.wins DESC, s.kills DESC',
      xp: 's.xp DESC, s.kills DESC',
      wave: 's.best_wave DESC, s.kills DESC'
    }[sort] || 's.kills DESC, s.deaths ASC';
    limit = Math.max(1, Math.min(50, int(limit) || 20));
    return (yield all(
      'SELECT p.name, p.title, s.kills, s.deaths, s.best_streak, s.matches, s.wins, s.xp, s.best_wave ' +
      'FROM player_stats s JOIN players p ON p.id = s.player_id ' +
      'WHERE s.kills > 0 OR s.deaths > 0 OR s.best_wave > 0 ORDER BY ' + order + ', p.id ASC LIMIT ?', limit
    )).map((r, i) => ({
      rank: i + 1, name: r.name, title: r.title, kills: r.kills, deaths: r.deaths,
      kd: r.deaths ? Math.round(r.kills / r.deaths * 100) / 100 : r.kills,
      bestStreak: r.best_streak, matches: r.matches, wins: r.wins, level: PROGRESS.levelOf(r.xp),
      bestWave: r.best_wave || 0
    }));
  }

  *recentMatches(limit) {
    limit = Math.max(1, Math.min(20, int(limit) || 10));
    return (yield all('SELECT mode, map, reason, duration, ended_at, winner_name, players, wave FROM matches ORDER BY id DESC LIMIT ?', limit)).map(r => {
      let players = []; try { players = JSON.parse(r.players); } catch (e) { players = []; }
      return { mode: r.mode, map: r.map, reason: r.reason, duration: r.duration, endedAt: r.ended_at, winner: r.winner_name, players, wave: r.wave || 0 };
    });
  }

  // ------------------------------------------------------------------ 寫入
  /*
   * 儲存整組預設配置。伺服器會重新整理每一組（欄位數量、武器類型、技能不重複…），
   * 所以不管客戶端送什麼，存進去的一定是合法配置。
   */
  *saveLoadouts(id, list, active) {
    if (!Array.isArray(list) || !list.length) return null;
    list = list.slice(0, L.presetMax);
    const old = {};
    (yield all('SELECT slot, data, uses FROM loadouts WHERE player_id = ?', id)).forEach(r => { old[r.slot] = r; });
    const t = nowSec();
    const ops = [run('DELETE FROM loadouts WHERE player_id = ?', id)];
    list.forEach((it, i) => {
      const data = JSON.stringify(Loadout.normalize(it && it.data, { testChars: true }));
      const uses = old[i] && old[i].data === data ? old[i].uses : 0;     // 內容改過的配置，使用次數重新算
      ops.push(run('INSERT INTO loadouts (player_id, slot, name, data, uses, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, i, cleanPresetName(it && it.name, i), data, uses, t));
    });
    const a = Number.isInteger(active) && active >= 0 && active < list.length ? active : 0;
    ops.push(run('UPDATE players SET active_loadout = ? WHERE id = ?', a, id));
    yield tx(ops);
    return yield* this.profile(id);
  }

  // 用某一組配置進入對戰：使用次數 +1，並記為目前選用的配置
  *useLoadout(id, slot, once) {
    if (!Number.isInteger(slot) || slot < 0) return;
    yield tx([
      run('UPDATE loadouts SET uses = uses + 1 WHERE player_id = ? AND slot = ?', id, slot),
      run('UPDATE players SET active_loadout = ? WHERE id = ? AND EXISTS (SELECT 1 FROM loadouts WHERE player_id = ? AND slot = ?)', slot, id, id, slot)
    ], once);
  }

  *loadoutAt(id, slot) {
    const r = yield get('SELECT data FROM loadouts WHERE player_id = ? AND slot = ?', id, slot);
    if (!r) return null;
    try { return Loadout.normalize(JSON.parse(r.data), { testChars: true }); } catch (e) { return null; }
  }

  *setTitle(id, item) {
    if (item !== '' && !(UNLOCK_BY_ID[item] && (yield get('SELECT 1 AS x FROM unlocks WHERE player_id = ? AND item = ?', id, item)))) return null;
    yield run('UPDATE players SET title = ? WHERE id = ?', item === '' ? '' : UNLOCK_BY_ID[item].name, id);
    return yield* this.profile(id);
  }

  /*
   * 把房間算出來的統計增量寫進資料庫。delta 來自 Room.flushStats()：
   *   { pid(資料庫編號), mode, kills, deaths, bestStreak, seconds, weaponKills{id:n}, weaponUses{id:n}, match, win, wave(喪屍模式) }
   * 回傳這次新解鎖的項目。
   * V0.9 合作模式（喪屍模式，模式資料的 coop）：打倒的是喪屍不是人，所以擊殺、死亡、連殺、武器擊殺數只記在那個模式自己的統計（mode_stats），
   *   不算進總擊殺、K/D、最高連殺和稱號；場數、遊玩時間照算；最高波數（best_wave）取最大值；經驗值 = 場數 × match + 撐到的波數 × wave。
   */
  *addStats(d, once) {
    if (!d || !Number.isInteger(d.pid)) return null;
    const id = d.pid;
    if (!(yield get('SELECT 1 AS x FROM players WHERE id = ?', id))) return null;
    const kills = int(d.kills), deaths = int(d.deaths), secs = int(d.seconds), match = d.match ? 1 : 0, win = d.win ? 1 : 0;
    const coop = !!(MODES.get(d.mode) && MODES.get(d.mode).coop), wave = coop ? int(d.wave) : 0;
    const xp = coop ? match * PROGRESS.XP.match + wave * PROGRESS.XP.wave + win * PROGRESS.XP.win      // win：Boss 模式（V0.10）打倒 Boss；喪屍模式永遠是 0
      : kills * PROGRESS.XP.kill + match * PROGRESS.XP.match + win * PROGRESS.XP.win;
    const pk = coop ? 0 : kills, pd = coop ? 0 : deaths, ps = coop ? 0 : int(d.bestStreak);      // 算進總數的擊殺、死亡、連殺
    const ops = [
      run('INSERT OR IGNORE INTO player_stats (player_id) VALUES (?)', id),
      run('UPDATE player_stats SET kills = kills + ?, deaths = deaths + ?, best_streak = MAX(best_streak, ?), ' +
        'play_seconds = play_seconds + ?, matches = matches + ?, wins = wins + ?, xp = xp + ?, best_wave = MAX(best_wave, ?) WHERE player_id = ?',
      pk, pd, ps, secs, match, win, xp, wave, id)
    ];
    const mode = MODES.get(d.mode) ? d.mode : 'ffa';
    if (kills || deaths || match) {
      ops.push(run('INSERT OR IGNORE INTO mode_stats (player_id, mode) VALUES (?, ?)', id, mode));
      ops.push(run('UPDATE mode_stats SET kills = kills + ?, deaths = deaths + ?, matches = matches + ?, wins = wins + ? WHERE player_id = ? AND mode = ?',
        kills, deaths, match, win, id, mode));
    }
    const names = new Set(Object.keys(d.weaponKills || {}).concat(Object.keys(d.weaponUses || {})));
    for (const w of names) {
      if (!/^[a-z_]{1,24}$/.test(w)) continue;
      ops.push(run('INSERT OR IGNORE INTO weapon_stats (player_id, weapon) VALUES (?, ?)', id, w));
      ops.push(run('UPDATE weapon_stats SET kills = kills + ?, uses = uses + ? WHERE player_id = ? AND weapon = ?',
        coop ? 0 : int((d.weaponKills || {})[w]), int((d.weaponUses || {})[w]), id, w));
    }
    ops.push(run('UPDATE players SET last_seen = ? WHERE id = ?', nowSec(), id));
    yield tx(ops, once);
    return yield* this.checkUnlocks(id);
  }

  // 依照目前的統計，補上已經達成但還沒登記的解鎖項目
  *checkUnlocks(id) {
    const [s, items, ws] = yield many(
      get('SELECT kills, best_streak, wins, xp FROM player_stats WHERE player_id = ?', id),
      all('SELECT item FROM unlocks WHERE player_id = ?', id),
      all('SELECT weapon, kills FROM weapon_stats WHERE player_id = ?', id));
    if (!s) return [];
    const have = new Set(items.map(r => r.item)), wk = new Map(ws.map(r => [r.weapon, r.kills]));
    const level = PROGRESS.levelOf(s.xp);
    const fresh = [];
    for (const u of PROGRESS.UNLOCKS) {
      if (have.has(u.id)) continue;
      let v = 0;
      if (u.type === 'level') v = level;
      else if (u.type === 'kills') v = s.kills;
      else if (u.type === 'streak') v = s.best_streak;
      else if (u.type === 'wins') v = s.wins;
      else if (u.type === 'weapon') for (const w of u.weapons) v += wk.get(w) || 0;
      if (v >= u.need) fresh.push(u.id);
    }
    if (fresh.length) yield tx(fresh.map(item => run('INSERT OR IGNORE INTO unlocks (player_id, item, unlocked_at) VALUES (?, ?, ?)', id, item, nowSec())));
    return fresh;
  }

  // 比賽紀錄：summary 來自 Room.endMatch()
  *recordMatch(s, once) {
    if (!s) return;
    const players = (s.players || []).slice(0, 16).map(p => ({ name: p.name, kills: int(p.kills), deaths: int(p.deaths) }));
    yield tx([run('INSERT INTO matches (room, mode, map, reason, duration, ended_at, winner_id, winner_name, players, wave) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      String(s.room), String(s.mode), String(s.map), String(s.reason), int(s.duration), nowSec(),
      s.winner && Number.isInteger(s.winner.pid) ? s.winner.pid : null, s.winner ? s.winner.name : null, JSON.stringify(players), int(s.wave))], once);
  }
}

class Store {
  /*
   * opts: { file: 資料庫檔案路徑, upTo: 只執行到第幾號 Migration（測試用）, log: function }
   * 失敗會丟出例外；請用 Store.open() 取得「打不開就停用」的版本。
   */
  constructor(opts) {
    opts = opts || {};
    // node:sqlite 在 Node 22 還會印一行「實驗性功能」的警告，這裡只把那一行擋掉
    const emit = process.emitWarning;
    process.emitWarning = function (w) { if (/SQLite/i.test(String((w && w.message) || w))) return; return emit.apply(process, arguments); };
    let DatabaseSync;
    try { DatabaseSync = require('node:sqlite').DatabaseSync; } finally { process.emitWarning = emit; }
    this.file = opts.file;
    this.log = opts.log || function () {};
    if (this.file !== ':memory:') fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.db = new DatabaseSync(this.file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;');
    this.enabled = true;
    this.kind = 'sqlite';
    this.applied = this.migrate(opts.upTo);
    this.stmts = {};
  }

  static open(opts) {
    opts = opts || {};
    const log = opts.log || function () {};
    if (opts.file === 'off' || opts.file === '') return Store.disabled('已用 PA_DB=off 關閉');
    try { return new Store(opts); }
    catch (e) {
      log('資料庫無法使用，玩家資料這次不會保存：' + (e && e.message));
      return Store.disabled(e && e.code === 'ERR_UNKNOWN_BUILTIN_MODULE' ? '這個 Node.js 版本沒有內建 SQLite（需要 22.5 以上）' : String(e && e.message));
    }
  }

  // 停用時的替身：所有查詢回傳空資料，寫入什麼都不做
  static disabled(reason) {
    return {
      enabled: false, kind: 'off', reason, version: 0,
      hello() { return null; }, profile() { return null; }, saveLoadouts() { return null; },
      setTitle() { return null; }, addStats() { return null; }, recordMatch() {}, useLoadout() {}, loadoutAt() { return null; },
      leaderboard() { return []; }, recentMatches() { return []; }, touchName() {}, casinoOf() { return null; }, casinoSave() {}, close() {}
    };
  }

  q(sql) { return this.stmts[sql] || (this.stmts[sql] = this.db.prepare(sql)); }

  // ------------------------------------------------------------------ Migration
  migrate(upTo) {
    const db = this.db;
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
    const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version));
    const pending = listMigrations().filter(m => !done.has(m.version) && (!upTo || m.version <= upTo));
    // 升級既有的資料庫前先留一份備份檔（檔名帶著升級前的版本號，每次升級各留一份，不會自動刪）
    if (pending.length && done.size && this.file !== ':memory:') {
      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        fs.copyFileSync(this.file, this.file + '.before-migration-' + String(pending[0].version).padStart(3, '0') + '.bak');
      } catch (e) { this.log('升級前備份失敗（繼續升級）：' + e.message); }
    }
    const applied = [];
    for (const m of pending) {
      const sql = fs.readFileSync(m.file, 'utf8');
      db.exec('BEGIN');
      try {
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(m.version, m.name, nowSec());
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw new Error('Migration ' + m.name + ' 失敗：' + e.message);
      }
      applied.push(m.name);
      this.log('已執行 Migration ' + m.name);
    }
    const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
    this.version = row && row.v ? row.v : 0;
    return applied;
  }

  // ------------------------------------------------------------------ 執行 StoreLogic 的操作（同步）
  exec(op) {
    if (op.k === 'get') return this.q(op.sql).get(...op.args);
    if (op.k === 'all') return this.q(op.sql).all(...op.args);
    if (op.k === 'run') return this.q(op.sql).run(...op.args);
    if (op.k === 'many') return op.ops.map(o => this.exec(o));
    this.db.exec('BEGIN');
    try { for (const o of op.ops) this.exec(o); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  drive(gen) {
    let r = gen.next();
    while (!r.done) {
      let v;
      try { v = this.exec(r.value); } catch (e) { r = gen.throw(e); continue; }
      r = gen.next(v);
    }
    return r.value;
  }

  close() { try { this.db.close(); } catch (e) { /* 已經關了 */ } this.enabled = false; }
}

// 對外的方法：StoreLogic 有的，Store 都有一個同名、直接回傳結果的版本
const logic = new StoreLogic();
const METHODS = ['hello', 'touchName', 'profile', 'leaderboard', 'recentMatches', 'saveLoadouts', 'useLoadout', 'loadoutAt', 'setTitle', 'addStats', 'recordMatch', 'casinoOf', 'casinoSave'];
for (const m of METHODS) Store.prototype[m] = function (...args) { return this.drive(logic[m](...args)); };

module.exports = { Store, METHODS, logic, listMigrations, nowSec, VERSION: CFG.VERSION };
