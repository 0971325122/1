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
 *
 * V0.9 合作模式（喪屍模式）多的欄位：
 *   coop        true = 房間裡的玩家同一隊，互相不會傷到（子彈穿過隊友、技能和爆炸不打隊友、抓不到隊友），一起對抗電腦控制的敵人
 *   respawn     玩家死亡後幾秒復活（沒寫 = shared/config.js 的 RESPAWN_TIME）
 *   minPlayers  幾個人就開打（沒寫 = 2）
 *   horde       敵人一波一波出現的規則（server/zombies.js 照這裡跑）；所有玩家同時倒下就結束、顯示結算
 *
 * V0.10 Boss 模式（合作打一隻 Boss）多的欄位：
 *   boss        Boss 戰的規則（server/boss.js 照這裡跑）：有哪些 Boss、開場、全隊共用的復活次數、人數對 Boss 生命的影響…
 *               每一隻 Boss 自己的數值、階段、會用哪些招式在 shared/characters.js 的 boss_*（欄位 boss）
 *
 * V0.13 劇本模式多的欄位：
 *   story       true = 照劇本演（server/story.js）：一到兩人、專用的地圖和角色，沒有勝負、不記戰績，地上沒有東西、電腦對手不進場。
 *               有哪些劇本在 shared/story.js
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
  /*
   * 喪屍模式（V0.9）：合作 PvE、無盡波次。沒有時限、沒有擊殺上限，所有玩家（含單機的電腦隊友）同時倒下才結束。
   * 喪屍本身的生命、移速、攻擊在 shared/characters.js 的 zombie（普通喪屍）、infected（特殊感染者）和
   * shared/weapons.js 的 zbite、zclaw；這裡是每一波的數量和成長幅度。
   */
  MODES.zombie = {
    id: 'zombie', name: '喪屍模式', desc: '合作 PvE：房間裡的玩家同一隊，互相不會傷到，一起對抗一波比一波多的喪屍。沒有終點，比撐到第幾波、撐了多久。死亡後 15 秒復活，所有人同時倒下就結束。',
    timeLimit: 0, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, skills: true, throwables: true, pickups: true,
    intermission: 15, rotateMap: true,
    coop: true, respawn: 15, minPlayers: 1,
    horde: {
      first: 4,              // 開打後幾秒出第 1 波
      breakTime: 8,          // 一波清完後休息幾秒再出下一波
      count: 8,              // 第 1 波幾隻（一個人的時候）
      countAdd: 4,           // 之後每一波多幾隻（第 n 波 = count + countAdd × (n − 1)）
      perPlayer: 0.5,        // 每多一名玩家，數量多這個比例（兩人 ×1.5、三人 ×2…）
      maxAlive: 36,          // 場上同時最多幾隻（多的排隊，等場上的被打倒再出來）
      spawnEvery: 0.6,       // 每隔幾秒出一批
      spawnBatch: 2,         // 一批幾隻（第 6 波起每 5 波多 1 隻）
      batchAdd: 5,
      edgeShare: 0.6,        // 從地圖邊緣出現的比例，其餘從地圖各處（都要離玩家夠遠）
      minDist: 190,          // 出現的地方離任何一名玩家至少多遠（px）
      hpGrowth: 0.08,        // 每一波喪屍的生命 +8%（第 n 波 = 基本值 × (1 + 0.08 × (n − 1))）
      damageGrowth: 0.05,    // 每一波喪屍的傷害 +5%
      speedGrowth: 0.01,     // 每一波喪屍的移速 +1%
      speedMax: 1.2,         // 移速最多成長到 ×1.2
      special: {             // 特殊感染者
        from: 2,             // 第幾波開始出現
        share: 0.15,         // 那一波的比例
        shareAdd: 0.03,      // 之後每一波多 3%
        shareMax: 0.4        // 最多佔四成
      },
      kinds: { walker: 'zombie', special: 'infected' }      // 兩種喪屍用 shared/characters.js 的哪一個角色
    }
  };
  /*
   * Boss 模式（V0.10）：合作 PvE、一場打一隻 Boss。房間裡的玩家（含單機的電腦隊友）同一隊。
   *   贏：在時限內把 Boss 的生命打到 0。
   *   輸：時間到；或復活次數用完、而且沒有人站著。
   * Boss 本身（生命、招式、每個階段會用什麼、小怪）在 shared/characters.js 的 boss_sovereign、boss_brandmgr；這裡是兩隻共用的規則。
   */
  MODES.boss = {
    id: 'boss', name: 'Boss 模式', desc: '合作 PvE：房間裡的玩家同一隊，一起打倒一隻 Boss（血宴君王或品牌經理）。Boss 有三個階段，越打越兇，大招出手前地上會先亮出預警。全隊共用復活次數，8 分鐘內打倒就獲勝；復活次數用完而且沒有人站著、或時間到就失敗。',
    timeLimit: 480, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, skills: true, throwables: true, pickups: true,
    intermission: 15, rotateMap: true,
    coop: true, respawn: 8, minPlayers: 1,
    boss: {
      list: ['boss_sovereign', 'boss_brandmgr'],      // 可以選的 Boss（shared/characters.js 的 id）；選「隨機」就從這裡抽
      first: 4,              // 開打後幾秒 Boss 才降臨（這段時間可以先找位置、撿補給）
      arrive: 2.2,           // 降臨的演出幾秒：Boss 站著不動、無敵
      minDist: 190,          // 降臨的地方離任何一名玩家至少多遠（px）
      perPlayer: 1.05,       // 每多一名玩家（含電腦隊友），Boss 的生命多這個比例（兩人 ×2.05、三人 ×3.1…）
      damagePer: 0.06,       // 每多一名玩家，Boss 造成的傷害多這個比例（人多的時候火力分散，不加的話 Boss 打不痛人）
      revives: 2,            // 全隊共用的復活次數：基本幾次
      revivesPer: 1,         // 每一名玩家再加幾次（一個人 = 3、四個人 = 6）
      shift: 2,              // 換階段的演出幾秒：Boss 無敵、放出一圈震波
      shiftRadius: 90,       // 震波的半徑（把貼身的人推開，不造成傷害）
      shiftPush: 420,
      hitCap: 200,           // Boss 一次最多受到多少傷害（擋掉「對方生命上限的幾 %」這一類的招式）
      slowMax: 0.3,          // Boss 最多被減速 30%
      rescue: 0.015,         // 隊友被血繭纏住、被釘住處決時：全隊在那段時間內打掉 Boss 生命上限的 1.5% 就救得回來
      minionMax: 8,          // 場上的小怪最多幾隻
      minionDist: 90,        // 小怪從離 Boss 多遠以內的地方爬出來
      slain: 3               // Boss 倒下之後幾秒才進結算
    }
  };
  /*
   * 劇本模式（V0.13）：一到兩人照著故事走，沒有勝負。有哪些劇本、從哪裡開始在 shared/story.js；怎麼演在 server/story.js。
   */
  MODES.story = {
    id: 'story', name: '劇本', desc: '一到兩個人照著故事走：有自己的地圖、角色和對白，沒有勝負，也不記戰績。角色由劇本決定，自己的配置在這裡用不到。',
    timeLimit: 0, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, throwables: false, pickups: false,      // 這一刻能用哪些按鍵（攻擊、技能…）由演出決定
    intermission: 0, rotateMap: false,
    coop: true, respawn: 5, minPlayers: 1, seats: 2,
    story: true
  };
  var ORDER = ['ffa', 'timed', 'melee', 'highdmg', 'zombie', 'boss', 'story'];
  /*
   * 已經拿掉的模式：只剩名字，給玩家資料、比賽紀錄裡的舊成績顯示用（get() 找不到它們，加入時會換成自由混戰）。
   *   rotation 武器輪替：V0.7 改成以角色為主（每個角色的武器固定），和「每次擊殺換下一把武器」衝突，拿掉。
   */
  var RETIRED = { rotation: '武器輪替（已移除）' };
  function name(id) { return MODES.hasOwnProperty(id) ? MODES[id].name : (RETIRED.hasOwnProperty(id) ? RETIRED[id] : String(id || '')); }
  return { list: MODES, order: ORDER, retired: RETIRED, name: name, get: function (id) { return MODES.hasOwnProperty(id) ? MODES[id] : null; } };
});
