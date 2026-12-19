/*
 * PIXEL ARENA - 玩家成長設定：經驗值、等級與解鎖項目（伺服器與瀏覽器共用）
 *
 * 公平性：解鎖的只有「稱號」（顯示在玩家資料與排行榜上），沒有任何戰鬥數值。
 * 所有武器、技能、裝備從一開始就全部開放，不需要解鎖也不能付費取得。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.PROGRESS = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var XP = { kill: 10, match: 20, win: 50, wave: 5 };   // 每次擊殺、每打完一場、每贏一場得到的經驗值；wave：喪屍模式（V0.9）每撐到一波（那個模式的擊殺不給經驗值）
  var LEVEL_BASE = 100;                        // 升到第 n+1 級總共需要 LEVEL_BASE * n * (n + 1) / 2 經驗值
  function xpForLevel(level) { var n = Math.max(0, level - 1); return LEVEL_BASE * n * (n + 1) / 2; }
  function levelOf(xp) {
    var lv = 1;
    while (xpForLevel(lv + 1) <= xp && lv < 99) lv++;
    return lv;
  }
  // type: level 等級 | kills 總擊殺 | streak 最高連殺 | wins 勝場 | weapon 指定武器或技能的擊殺數
  var UNLOCKS = [
    { id: 'rookie', name: '新兵', desc: '第一次進入競技場', type: 'level', need: 1 },
    { id: 'brawler', name: '街頭打手', desc: '達到 3 級', type: 'level', need: 3 },
    { id: 'veteran', name: '老手', desc: '達到 5 級', type: 'level', need: 5 },
    { id: 'hunter', name: '廢墟獵人', desc: '達到 8 級', type: 'level', need: 8 },
    { id: 'legend', name: '競技場傳說', desc: '達到 12 級', type: 'level', need: 12 },
    { id: 'kills100', name: '百人斬', desc: '累計 100 次擊殺', type: 'kills', need: 100 },
    { id: 'streak5', name: '連殺機器', desc: '單次生命連續擊殺 5 人', type: 'streak', need: 5 },
    { id: 'champion', name: '常勝軍', desc: '贏得 10 場比賽', type: 'wins', need: 10 },
    { id: 'ironfist', name: '鐵拳', desc: '用拳頭與拳頭技能擊殺 25 人', type: 'weapon', need: 25, weapons: ['fists', 'barrage', 'pound', 'rush', 'execute', 'dragon'] },
    { id: 'executioner', name: '處刑人', desc: '用全員——處刑！擊殺 10 人', type: 'weapon', need: 10, weapons: ['execute'] },
    { id: 'skinner', name: '剝皮刀', desc: '用抽筋剝皮擊殺 10 人', type: 'weapon', need: 10, weapons: ['flay'] }
  ];
  return { XP: XP, LEVEL_BASE: LEVEL_BASE, xpForLevel: xpForLevel, levelOf: levelOf, UNLOCKS: UNLOCKS };
});
