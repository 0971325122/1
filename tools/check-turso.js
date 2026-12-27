'use strict';
/*
 * PIXEL ARENA - 檢查 Turso 連不連得上（npm run check:turso）
 *
 * 讀 .env（或目前的環境變數）裡的 TURSO_DATABASE_URL、TURSO_AUTH_TOKEN，用伺服器同一份程式：
 *   連線 → 建立缺的資料表 → 建立一位測試玩家、寫入戰績、讀回來比對 → 把測試玩家刪掉
 * 不會碰到其他玩家的資料；權杖不會印出來。
 */
const fs = require('fs');
const path = require('path');
const ENV = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV)) process.loadEnvFile(ENV);
const { TursoStore } = require('../server/turso.js');

(async () => {
  if (!(process.env.TURSO_DATABASE_URL || '').trim()) throw new Error('沒有設 TURSO_DATABASE_URL（寫在 ' + ENV + '）');
  const s = new TursoStore({ url: process.env.TURSO_DATABASE_URL, token: process.env.TURSO_AUTH_TOKEN, log: (m) => console.log('  ' + m) });
  let id = 0;
  try {
    await s.connect();
    console.log('✓ 連上了，資料表是第 ' + s.version + ' 版' + (s.applied.length ? '（這次新建 ' + s.applied.length + ' 個）' : ''));
    const h = await s.hello(null, null, '連線測試'); id = h.id;
    await s.addStats({ pid: id, mode: 'ffa', kills: 3, deaths: 1, bestStreak: 2, seconds: 60, match: 1, win: 1, weaponKills: { fists: 3 }, weaponUses: { fists: 9 } });
    const p = await s.profile(id), again = await s.hello(h.pid, h.token, '連線測試');
    if (p.kills !== 3 || p.deaths !== 1 || p.matches !== 1 || again.id !== id || again.created) throw new Error('讀回來的資料和寫進去的不一樣');
    console.log('✓ 建立玩家、寫入戰績、讀回來都正確');
    const t = []; for (let i = 0; i < 5; i++) { const t0 = performance.now(); await s.exec({ k: 'get', sql: 'SELECT 1 AS x', args: [] }); t.push(performance.now() - t0); }
    console.log('✓ 從這台電腦來回一趟約 ' + Math.round(t.sort((a, b) => a - b)[2]) + ' 毫秒');
  } finally {
    if (id) {
      const del = ['player_stats', 'loadouts', 'weapon_stats', 'mode_stats', 'unlocks'].map((n) => ({ sql: 'DELETE FROM ' + n + ' WHERE player_id = ?', args: [id] }));
      await s.transact(del.concat([{ sql: 'DELETE FROM players WHERE id = ?', args: [id] }]));
      console.log('✓ 測試玩家已刪除');
    }
    s.close();
  }
})().then(() => { console.log('Turso 可以用。'); }, (e) => { console.log('✗ ' + e.message); process.exitCode = 1; });
