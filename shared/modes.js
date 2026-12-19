/*
 * PIXEL ARENA - 遊戲模式設定（伺服器與瀏覽器共用）
 *
 * 每個模式都有自己獨立的一組規則，互不影響：
 *   timeLimit   一場的秒數（0 = 不限時）
 *   scoreLimit  先拿到幾次擊殺就獲勝（0 = 不看擊殺數）
 *   damageMult  傷害倍率（所有玩家相同）
 *   guns / melee / skills / throwables / pickups  這個模式允許哪些東西
 *               guns: false = 角色的槍不會帶進場（角色一把武器都不剩就改拿拳頭）；
 *               pickups: true = 彈藥、急救包、護甲、投擲物都會出現 | 'melee' = 只有急救包與護甲 | false = 地上沒有東西
 *   intermission 結算畫面停留秒數，之後自動開下一場
 *   rotateMap   每場結束後是否換下一張地圖
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.MODES = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MODES = {
    ffa: {
      id: 'ffa', name: '自由混戰', desc: 'V0.1 的原始模式：全員互為敵人，先拿到 30 次擊殺或 10 分鐘內擊殺最多的人獲勝。',
      timeLimit: 600, scoreLimit: 30, damageMult: 1,
      guns: true, melee: true, skills: true, throwables: true, pickups: true,
      intermission: 10, rotateMap: true
    },
    timed: {
      id: 'timed', name: '限時死鬥', desc: '5 分鐘內擊殺最多的人獲勝；同分比死亡數少，再同分比誰先達到。',
      timeLimit: 300, scoreLimit: 0, damageMult: 1,
      guns: true, melee: true, skills: true, throwables: true, pickups: true,
      intermission: 10, rotateMap: true
    },
    melee: {
      id: 'melee', name: '近戰競技', desc: '只能用近戰武器和技能，角色的槍不會帶進場，也沒有投擲物。先拿到 25 次擊殺的人獲勝。',
      timeLimit: 300, scoreLimit: 25, damageMult: 1,
      guns: false, melee: true, skills: true, throwables: false, pickups: 'melee',     // 只出急救包、護甲
      intermission: 10, rotateMap: true
    },
    highdmg: {
      id: 'highdmg', name: '高傷害模式', desc: '所有人的傷害都變成 2 倍，交戰很快分出勝負。只影響這個模式。',
      timeLimit: 240, scoreLimit: 30, damageMult: 2,
      guns: true, melee: true, skills: true, throwables: true, pickups: true,
      intermission: 10, rotateMap: true
    }
  };
  var ORDER = ['ffa', 'timed', 'melee', 'highdmg'];
  /*
   * 已經拿掉的模式：只剩名字，給玩家資料、比賽紀錄裡的舊成績顯示用（get() 找不到它們，加入時會換成自由混戰）。
   *   rotation 武器輪替：V0.7 改成以角色為主（每個角色的武器固定），和「每次擊殺換下一把武器」衝突，拿掉。
   */
  var RETIRED = { rotation: '武器輪替（已移除）' };
  function name(id) { return MODES.hasOwnProperty(id) ? MODES[id].name : (RETIRED.hasOwnProperty(id) ? RETIRED[id] : String(id || '')); }
  return { list: MODES, order: ORDER, retired: RETIRED, name: name, get: function (id) { return MODES.hasOwnProperty(id) ? MODES[id] : null; } };
});
