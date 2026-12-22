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
      enabled: false, reason, version: 0,
      hello() { return null; }, profile() { return null; }, saveLoadouts() { return null; },
      setTitle() { return null; }, addStats() { return null; }, recordMatch() {}, useLoadout() {}, loadoutAt() { return null; },
      leaderboard() { return []; }, recentMatches() { return []; }, touchName() {}, close() {}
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

  // ------------------------------------------------------------------ 身分
  /*
   * 以 pid + token 登入；沒有、或對不上，就建立一位新玩家（回傳新的 token，只會出現這一次）。
   * 回傳 { id, pid, token?, created }
   */
  hello(pid, token, name) {
    const t = nowSec();
    if (typeof pid === 'string' && typeof token === 'string' && /^[a-f0-9]{12}$/.test(pid) && /^[a-f0-9]{32}$/.test(token)) {
      const row = this.q('SELECT id, pid, token_hash FROM players WHERE pid = ?').get(pid);
      if (row && crypto.timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(sha(token)))) {
        this.q('UPDATE players SET name = ?, last_seen = ? WHERE id = ?').run(name, t, row.id);
        this.ensureRows(row.id);
        return { id: row.id, pid: row.pid, created: false };
      }
    }
    let newPid;
    do { newPid = crypto.randomBytes(6).toString('hex'); } while (this.q('SELECT 1 AS x FROM players WHERE pid = ?').get(newPid));
    const newToken = crypto.randomBytes(16).toString('hex');
    const r = this.q('INSERT INTO players (pid, token_hash, name, created_at, last_seen) VALUES (?, ?, ?, ?, ?)').run(newPid, sha(newToken), name, t, t);
    const id = Number(r.lastInsertRowid);
    this.ensureRows(id);
    return { id, pid: newPid, token: newToken, created: true };
  }

  // 舊玩家（在比較早的資料結構下建立的）缺的資料列，這裡補上預設值
  ensureRows(id) {
    this.q('INSERT OR IGNORE INTO player_stats (player_id) VALUES (?)').run(id);
    const n = this.q('SELECT COUNT(*) AS n FROM loadouts WHERE player_id = ?').get(id).n;
    if (!n) {
      this.q('INSERT INTO loadouts (player_id, slot, name, data, uses, updated_at) VALUES (?, 0, ?, ?, 0, ?)')
        .run(id, '預設配置', JSON.stringify(Loadout.normalize(null)), nowSec());
    }
    this.checkUnlocks(id);
  }

  touchName(id, name) { this.q('UPDATE players SET name = ?, last_seen = ? WHERE id = ?').run(name, nowSec(), id); }

  // ------------------------------------------------------------------ 讀取
  profile(id) {
    const p = this.q('SELECT id, pid, name, title, active_loadout, created_at FROM players WHERE id = ?').get(id);
    if (!p) return null;
    const s = this.q('SELECT kills, deaths, best_streak, play_seconds, matches, wins, xp, best_wave FROM player_stats WHERE player_id = ?').get(id)
      || { kills: 0, deaths: 0, best_streak: 0, play_seconds: 0, matches: 0, wins: 0, xp: 0, best_wave: 0 };
    const level = PROGRESS.levelOf(s.xp);
    const weapons = this.q('SELECT weapon, kills, uses FROM weapon_stats WHERE player_id = ? ORDER BY kills DESC, uses DESC').all(id)
      .map(r => ({ id: r.weapon, kills: r.kills, uses: r.uses }));
    const modes = this.q('SELECT mode, kills, deaths, matches, wins FROM mode_stats WHERE player_id = ?').all(id)
      .map(r => ({ mode: r.mode, kills: r.kills, deaths: r.deaths, matches: r.matches, wins: r.wins }));
    const loadouts = this.q('SELECT slot, name, data, uses FROM loadouts WHERE player_id = ? ORDER BY slot').all(id).map(r => {
      let d = null; try { d = JSON.parse(r.data); } catch (e) { d = null; }
      return { slot: r.slot, name: r.name, data: Loadout.normalize(d, { testChars: true }), uses: r.uses };      // 測試用角色存著沒關係，能不能帶進場在加入時才檢查
    });
    let fav = null;
    for (const l of loadouts) if (l.uses > 0 && (!fav || l.uses > fav.uses)) fav = l;
    const unlocks = this.q('SELECT item FROM unlocks WHERE player_id = ? ORDER BY unlocked_at, item').all(id).map(r => r.item);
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
  leaderboard(sort, limit) {
    const order = {
      kills: 's.kills DESC, s.deaths ASC',
      kd: '(CAST(s.kills AS REAL) / MAX(s.deaths, 1)) DESC, s.kills DESC',
      streak: 's.best_streak DESC, s.kills DESC',
      wins: 's.wins DESC, s.kills DESC',
      xp: 's.xp DESC, s.kills DESC',
      wave: 's.best_wave DESC, s.kills DESC'
    }[sort] || 's.kills DESC, s.deaths ASC';
    limit = Math.max(1, Math.min(50, int(limit) || 20));
    return this.db.prepare(
      'SELECT p.name, p.title, s.kills, s.deaths, s.best_streak, s.matches, s.wins, s.xp, s.best_wave ' +
      'FROM player_stats s JOIN players p ON p.id = s.player_id ' +
      'WHERE s.kills > 0 OR s.deaths > 0 OR s.best_wave > 0 ORDER BY ' + order + ', p.id ASC LIMIT ?'
    ).all(limit).map((r, i) => ({
      rank: i + 1, name: r.name, title: r.title, kills: r.kills, deaths: r.deaths,
      kd: r.deaths ? Math.round(r.kills / r.deaths * 100) / 100 : r.kills,
      bestStreak: r.best_streak, matches: r.matches, wins: r.wins, level: PROGRESS.levelOf(r.xp),
      bestWave: r.best_wave || 0
    }));
  }

  recentMatches(limit) {
    limit = Math.max(1, Math.min(20, int(limit) || 10));
    return this.q('SELECT mode, map, reason, duration, ended_at, winner_name, players, wave FROM matches ORDER BY id DESC LIMIT ?').all(limit).map(r => {
      let players = []; try { players = JSON.parse(r.players); } catch (e) { players = []; }
      return { mode: r.mode, map: r.map, reason: r.reason, duration: r.duration, endedAt: r.ended_at, winner: r.winner_name, players, wave: r.wave || 0 };
    });
  }

  // ------------------------------------------------------------------ 寫入
  /*
   * 儲存整組預設配置。伺服器會重新整理每一組（欄位數量、武器類型、技能不重複…），
   * 所以不管客戶端送什麼，存進去的一定是合法配置。
   */
  saveLoadouts(id, list, active) {
    if (!Array.isArray(list) || !list.length) return null;
    list = list.slice(0, L.presetMax);
    const old = {};
    this.q('SELECT slot, data, uses FROM loadouts WHERE player_id = ?').all(id).forEach(r => { old[r.slot] = r; });
    const t = nowSec();
    this.db.exec('BEGIN');
    try {
      this.q('DELETE FROM loadouts WHERE player_id = ?').run(id);
      list.forEach((it, i) => {
        const data = JSON.stringify(Loadout.normalize(it && it.data, { testChars: true }));
        const uses = old[i] && old[i].data === data ? old[i].uses : 0;     // 內容改過的配置，使用次數重新算
        this.q('INSERT INTO loadouts (player_id, slot, name, data, uses, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, i, cleanPresetName(it && it.name, i), data, uses, t);
      });
      const a = Number.isInteger(active) && active >= 0 && active < list.length ? active : 0;
      this.q('UPDATE players SET active_loadout = ? WHERE id = ?').run(a, id);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return this.profile(id);
  }

  // 用某一組配置進入對戰：使用次數 +1，並記為目前選用的配置
  useLoadout(id, slot) {
    if (!Number.isInteger(slot) || slot < 0) return;
    const r = this.q('UPDATE loadouts SET uses = uses + 1 WHERE player_id = ? AND slot = ?').run(id, slot);
    if (r.changes) this.q('UPDATE players SET active_loadout = ? WHERE id = ?').run(slot, id);
  }

  loadoutAt(id, slot) {
    const r = this.q('SELECT data FROM loadouts WHERE player_id = ? AND slot = ?').get(id, slot);
    if (!r) return null;
    try { return Loadout.normalize(JSON.parse(r.data), { testChars: true }); } catch (e) { return null; }
  }

  setTitle(id, item) {
    if (item !== '' && !(UNLOCK_BY_ID[item] && this.q('SELECT 1 AS x FROM unlocks WHERE player_id = ? AND item = ?').get(id, item))) return null;
    this.q('UPDATE players SET title = ? WHERE id = ?').run(item === '' ? '' : UNLOCK_BY_ID[item].name, id);
    return this.profile(id);
  }

  /*
   * 把房間算出來的統計增量寫進資料庫。delta 來自 Room.flushStats()：
   *   { pid(資料庫編號), mode, kills, deaths, bestStreak, seconds, weaponKills{id:n}, weaponUses{id:n}, match, win, wave(喪屍模式) }
   * 回傳這次新解鎖的項目。
   * V0.9 合作模式（喪屍模式，模式資料的 coop）：打倒的是喪屍不是人，所以擊殺、死亡、連殺、武器擊殺數只記在那個模式自己的統計（mode_stats），
   *   不算進總擊殺、K/D、最高連殺和稱號；場數、遊玩時間照算；最高波數（best_wave）取最大值；經驗值 = 場數 × match + 撐到的波數 × wave。
   */
  addStats(d) {
    if (!d || !Number.isInteger(d.pid)) return null;
    const id = d.pid;
    if (!this.q('SELECT 1 AS x FROM players WHERE id = ?').get(id)) return null;
    const kills = int(d.kills), deaths = int(d.deaths), secs = int(d.seconds), match = d.match ? 1 : 0, win = d.win ? 1 : 0;
    const coop = !!(MODES.get(d.mode) && MODES.get(d.mode).coop), wave = coop ? int(d.wave) : 0;
    const xp = coop ? match * PROGRESS.XP.match + wave * PROGRESS.XP.wave + win * PROGRESS.XP.win      // win：Boss 模式（V0.10）打倒 Boss；喪屍模式永遠是 0
      : kills * PROGRESS.XP.kill + match * PROGRESS.XP.match + win * PROGRESS.XP.win;
    const pk = coop ? 0 : kills, pd = coop ? 0 : deaths, ps = coop ? 0 : int(d.bestStreak);      // 算進總數的擊殺、死亡、連殺
    this.db.exec('BEGIN');
    try {
      this.q('INSERT OR IGNORE INTO player_stats (player_id) VALUES (?)').run(id);
      this.q('UPDATE player_stats SET kills = kills + ?, deaths = deaths + ?, best_streak = MAX(best_streak, ?), ' +
        'play_seconds = play_seconds + ?, matches = matches + ?, wins = wins + ?, xp = xp + ?, best_wave = MAX(best_wave, ?) WHERE player_id = ?')
        .run(pk, pd, ps, secs, match, win, xp, wave, id);
      const mode = MODES.get(d.mode) ? d.mode : 'ffa';
      if (kills || deaths || match) {
        this.q('INSERT OR IGNORE INTO mode_stats (player_id, mode) VALUES (?, ?)').run(id, mode);
        this.q('UPDATE mode_stats SET kills = kills + ?, deaths = deaths + ?, matches = matches + ?, wins = wins + ? WHERE player_id = ? AND mode = ?')
          .run(kills, deaths, match, win, id, mode);
      }
      const names = new Set(Object.keys(d.weaponKills || {}).concat(Object.keys(d.weaponUses || {})));
      for (const w of names) {
        if (!/^[a-z_]{1,24}$/.test(w)) continue;
        this.q('INSERT OR IGNORE INTO weapon_stats (player_id, weapon) VALUES (?, ?)').run(id, w);
        this.q('UPDATE weapon_stats SET kills = kills + ?, uses = uses + ? WHERE player_id = ? AND weapon = ?')
          .run(coop ? 0 : int((d.weaponKills || {})[w]), int((d.weaponUses || {})[w]), id, w);
      }
      this.q('UPDATE players SET last_seen = ? WHERE id = ?').run(nowSec(), id);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return this.checkUnlocks(id);
  }

  // 依照目前的統計，補上已經達成但還沒登記的解鎖項目
  checkUnlocks(id) {
    const s = this.q('SELECT kills, best_streak, wins, xp FROM player_stats WHERE player_id = ?').get(id);
    if (!s) return [];
    const have = new Set(this.q('SELECT item FROM unlocks WHERE player_id = ?').all(id).map(r => r.item));
    const level = PROGRESS.levelOf(s.xp);
    const fresh = [];
    for (const u of PROGRESS.UNLOCKS) {
      if (have.has(u.id)) continue;
      let v = 0;
      if (u.type === 'level') v = level;
      else if (u.type === 'kills') v = s.kills;
      else if (u.type === 'streak') v = s.best_streak;
      else if (u.type === 'wins') v = s.wins;
      else if (u.type === 'weapon') {
        for (const w of u.weapons) { const r = this.q('SELECT kills FROM weapon_stats WHERE player_id = ? AND weapon = ?').get(id, w); if (r) v += r.kills; }
      }
      if (v >= u.need) {
        this.q('INSERT OR IGNORE INTO unlocks (player_id, item, unlocked_at) VALUES (?, ?, ?)').run(id, u.id, nowSec());
        fresh.push(u.id);
      }
    }
    return fresh;
  }

  // 比賽紀錄：summary 來自 Room.endMatch()
  recordMatch(s) {
    if (!s) return;
    const players = (s.players || []).slice(0, 16).map(p => ({ name: p.name, kills: int(p.kills), deaths: int(p.deaths) }));
    this.q('INSERT INTO matches (room, mode, map, reason, duration, ended_at, winner_id, winner_name, players, wave) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(String(s.room), String(s.mode), String(s.map), String(s.reason), int(s.duration), nowSec(),
        s.winner && Number.isInteger(s.winner.pid) ? s.winner.pid : null, s.winner ? s.winner.name : null, JSON.stringify(players), int(s.wave));
  }

  close() { try { this.db.close(); } catch (e) { /* 已經關了 */ } this.enabled = false; }
}

module.exports = { Store, listMigrations, VERSION: CFG.VERSION };
