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
 *
 * V0.41 團隊擊倒賽多的欄位（隊伍的部分和偷禮物一樣用 teams）：
 *   clash       規則的數字（server/clash.js 照這裡跑）
 *
 * V0.69 奪旗多的欄位：
 *   ctf         規則的數字、每張地圖的旗台位置（server/ctf.js 照這裡跑）
 *
 * V0.22 兩隊對抗的模式（偷禮物）多的欄位：
 *   teams       兩隊的名字與標記（第 0 個 = 紅隊、第 1 個 = 冰藍隊；名單裡送的是編號）
 *   maxPlayers  這個模式一間房最多幾個真人（沒寫 = 伺服器的上限）
 *   map         固定用哪一張地圖（shared/maps.js 的 only）
 *   heist       規則的數字（server/heist.js 照這裡跑）
 *   casino      （V0.56 賭場）規則的數字（server/casino.js 照這裡跑）：沒有時間限制、沒有勝負、不記戰績，隨時進出
 *   trial       true = 還在製作：只有能用測試用角色的人（單機 ?solo&test、擁有者模式、PA_TEST_CHARS）看得到、進得去；不在 order 裡，另外列在 trials
 *   event       限時活動：到 until 那一天結束（時區 tz）為止開放，之後大廳不列、也開不了新的一場；open() 判斷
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
  /*
   * 偷禮物（V0.22）：聖誕限定，兩隊對抗。背著禮物回自己的煙囪旁邊，一個一個送進去得分；分數高的隊伍獲勝，平手就延長到下一次得分。
   */
  MODES.heist = {
    id: 'heist', name: '偷禮物', desc: '聖誕限定，紅隊對冰藍隊：撿起街上和聖誕樹下的禮物，背回自己的煙囪送進去得分。5 分鐘後分數高的隊伍獲勝，平手就延長到下一次得分。倒下 5 秒後在自己的煙囪旁復活，身上的禮物會全部掉出來。',
    timeLimit: 300, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, skills: true, throwables: true, pickups: true,
    intermission: 15, rotateMap: false,
    respawn: 5, minPlayers: 1, maxPlayers: 12, map: 'yuletown',
    teams: [
      { id: 'red', name: '紅隊', mark: '聖誕帽', color: '#e8483f', light: '#ff8d7a' },
      { id: 'ice', name: '冰藍隊', mark: '鹿角', color: '#6cc6f0', light: '#c8f0ff' }
    ],
    heist: {
      teamMin: 3,            // 真人不夠的時候，電腦把每一隊補到至少幾個人
      teamMax: 6,            // 每一隊最多幾個人
      // ---- 禮物 ----
      max: 12,               // 地上最多幾個（倒下、使用移動招式掉出來的不受這個限制，但會讓新的晚一點出現）
      treeEvery: 8,          // 聖誕樹下每隔幾秒出現一個
      treeBig: 0.3,          // 樹下那一個是大禮物的機率
      scatter: 6,            // 開場先散落幾個（左右各一半、大小一樣）
      scatterEvery: 10,      // 之後每隔幾秒在街上補一個（輪流補左右兩邊，一組大小一樣）
      scatterBig: 0.2,
      small: 1, big: 3,      // 小禮物、大禮物幾分
      reach: 14,             // 離禮物多近就撿起來（px）
      carry: 3,              // 每個人最多背幾個
      slow: 0.06,            // 每背一個，移動速度減少多少
      dropLock: 1.2,         // 自己留在原地的禮物，幾秒內自己撿不回來（別人可以）
      // ---- 煙囪 ----
      zone: 48,              // 離自己的煙囪中心多近算「在旁邊」（px）
      deposit: 0.8           // 每隔幾秒送進一個
    },
    event: { name: '聖誕限定', until: '2027-01-06', tz: 8 }      // 台灣時間 2027 年 1 月 6 日結束（1 月 7 日 0 點）為止
  };
  /*
   * 團隊擊倒賽（V0.41）：紅隊對冰藍隊，打倒對方一個人得 1 分。先到目標分數（每隊人數 × each）、或時間到分數高的隊伍獲勝，平手就延長到下一次擊倒。
   */
  MODES.clash = {
    id: 'clash', name: '團隊擊倒賽', desc: '紅隊對冰藍隊，隊友互相打不到。打倒對方一個人得 1 分，先到目標分數、或時間到分數高的隊伍獲勝。',
    timeLimit: 360, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, skills: true, throwables: true, pickups: true,
    intermission: 15, rotateMap: true,
    minPlayers: 1,
    teams: [
      { id: 'red', name: '紅隊', mark: '三角旗', color: '#e8483f', light: '#ff8d7a' },
      { id: 'ice', name: '冰藍隊', mark: '燕尾旗', color: '#6cc6f0', light: '#c8f0ff' }
    ],
    clash: {
      each: 10,              // 目標分數 = 開打時每隊幾個人 × 這個數字（人越多打得越快，固定一個數字的話 8 對 8 一分多鐘就結束）；開打後有人進出也不變
      teamMin: 3,            // 真人不夠的時候，電腦把每一隊補到至少幾個人（連線）
      teamMax: 8,            // 每一隊最多幾個人
      soloMin: 1             // 單機：照選的電腦數量平分兩隊，最少可以 1 對 1
    }
  };
  /*
   * 奪旗（V0.69）：紅隊對冰藍隊。把對方旗台上的旗帶回自己的旗台得 1 分，自己的旗不在家就不能得分。先到 goal 分、或時間到分數高的贏，平手延長到下一次得分。
   */
  MODES.ctf = {
    id: 'ctf', name: '奪旗', desc: '紅隊對冰藍隊：到對方的旗台拿旗，帶回自己的旗台得 1 分。自己的旗被拿走的時候不能得分，要先搶回來。先拿到 3 分、或 8 分鐘到了分數高的隊伍獲勝，平手就延長到下一次得分。',
    timeLimit: 480, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, skills: true, throwables: true, pickups: true,
    intermission: 15, rotateMap: true,
    respawn: 6, minPlayers: 1,
    teams: [
      { id: 'red', name: '紅隊', mark: '三角旗', color: '#e8483f', light: '#ff8d7a' },
      { id: 'ice', name: '冰藍隊', mark: '燕尾旗', color: '#6cc6f0', light: '#c8f0ff' }
    ],
    ctf: {
      goal: 3,               // 先拿到幾分就贏
      teamMin: 3, teamMax: 8, soloMin: 1,      // 人數：和團隊擊倒賽一樣
      reach: 14,             // 離旗子多近算碰到（px）
      score: 18,             // 扛著旗離自己的旗台多近算帶到（px）
      slow: 0.1,             // 扛旗的人慢多少
      back: 10,              // 掉在地上幾秒沒有人碰就自己回去
      dropLock: 1.2,         // 用了會飛、瞬移的招式掉下來的旗，幾秒內自己撿不回來（別人可以；和偷禮物一樣）
      zone: 60, regen: 3,    // 自家區：離自己的旗台多近、每秒回多少生命
      // 每張地圖的兩座旗台 [左, 右]（px）。走到地圖中央的距離兩邊一樣（差 1% 以內，test/v69-ctf.js 會量）；開場哪一隊在哪一邊隨機
      stands: {
        ruins: [[96, 560], [944, 352]], city: [[72, 512], [1024, 224]], warehouse: [[152, 416], [952, 264]], base: [[64, 392], [1032, 368]],
        underground: [[104, 144], [936, 584]], opera: [[144, 172], [944, 172]], tokyo: [[104, 416], [1048, 400]],
        trench: [[66, 368], [1278, 368]]
      }
    }
  };
  /*
   * 賭場（V0.56，分五批製作中）：社交模式。沒有時間限制、沒有勝負，隨時進出；六層樓，一層一塊地圖（V0.59），門禁看會員等級。
   */
  MODES.casino = {
    id: 'casino', name: '賭場', desc: '一座六層樓的賭場，沒有時間限制、沒有勝負，隨時進出。會員等級越高，能走進去的地方越多。衝刺和技能都不耗體力。',
    timeLimit: 0, scoreLimit: 0, damageMult: 1,
    guns: true, melee: true, skills: true, throwables: true, pickups: false,
    intermission: 0, rotateMap: false,
    respawn: 10, minPlayers: 1, maxPlayers: 30, map: 'casino', trial: true,
    casino: {
      every: 2,              // 門禁每幾個 tick 算一次（1/30 秒一個）
      door: {
        near: 36,            // 離門多近算「走過來了」（px）
        touch: 13,           // 等級不夠：離門多近算「被擋住」
        hold: 0.6,           // 沒有人需要之後幾秒關上
        shove: 1.2,          // 關門時間到了，等級不夠的人還站在門口：再過幾秒推回外面
        tell: 2.5            // 同一道門隔幾秒才再說明一次
      },
      lift: { wait: 1 },     // 電梯選了樓層之後幾秒出發：那時候站在裡面的人一起走
      fall: { hurt: 8, slow: 0.5 },      // 從迴廊跳下去受多少傷（最少留 1 點生命）、落地之後慢幾秒（滑通風口也一樣）
      ajar: { every: [45, 75], last: 7 },      // 每隔幾秒有一道員工門沒關好、開著幾秒
      money: {
        start: 200,          // 每次進場的籌碼
        register: 50,        // 註冊成為生鐵會員要付多少
        drop: 0.3,           // 倒下的時候掉幾成
        pile: 60,            // 掉在地上的籌碼留幾秒
        drink: 5, heal: 10,  // 飲料機：一瓶多少、回復多少生命
        extra: 0.2, eat: 0.3 // 會吞錢的那一台：多掉一罐的機率、吞掉不給的機率
      },
      law: {
        draw: 0.35,          // 把武器拔出來要幾秒
        sheath: 7,           // 幾秒沒用武器就自己收起來
        calm: 15,            // 幾秒沒被看到就少一顆星
        again: 5,            // 同一件事一直做：隔幾秒才再多一顆星
        sight: 210,          // 警衛看得到多遠（px）
        search: 6,           // 跟丟之後在最後看到的地方找幾秒
        call: 460,           // 多近的警衛會一起來
        squad: [2, 3, 4, 6, 9],      // 1～5 顆星：幾個警衛一起追
        reach: 19, grab: 0.6,        // 貼多近算抓著、抓幾秒算抓到
        hold: 0.4,           // 被抓著的時候慢多少
        fine: 20,            // 罰金：每顆星多少籌碼
        choose: 10,          // 被抓到之後幾秒內要選；不選的話付得起就付
        grace: 4,            // 放走之後幾秒內警衛不理你
        jail: 60,            // 小黑屋關幾秒
        dig: 16, digEvery: 0.45,     // 鬆動的磚要挖幾下、兩下最少隔幾秒
        back: 25,            // 警衛倒下之後幾秒有人來接班（那段時間他守的門開著）
        dress: 15, dressed: 90       // 衣帽間換裝：多少籌碼、維持幾秒
      },
      view: { x: 420, y: 270 }      // 只傳離自己多近的人（px；畫面是 480×270，視野放大 1.5 倍時看得到 360×203）
    }
  };
  var TRIALS = ['casino'];
  var ORDER = ['ffa', 'timed', 'clash', 'ctf', 'melee', 'highdmg', 'zombie', 'boss', 'story', 'heist'];
  /*
   * 限時活動的模式現在開不開（V0.22）。now = 現在的時間（毫秒）；force：'on' 一律開、'off' 一律關，其他照日期。不是活動的模式永遠開著。
   * 由伺服器判斷（server/index.js 的 PA_EVENT、單機模式的 server/local.js），大廳照伺服器的回答顯示。
   */
  function eventEnd(id) {
    var e = MODES.hasOwnProperty(id) && MODES[id].event, d = e && String(e.until).split('-');
    return e ? Date.UTC(+d[0], +d[1] - 1, +d[2] + 1) - e.tz * 3600000 : Infinity;
  }
  function open(id, now, force) {
    if (!MODES.hasOwnProperty(id)) return false;
    if (!MODES[id].event) return true;
    return force === 'on' ? true : force === 'off' ? false : now < eventEnd(id);
  }
  /*
   * 已經拿掉的模式：只剩名字，給玩家資料、比賽紀錄裡的舊成績顯示用（get() 找不到它們，加入時會換成自由混戰）。
   *   rotation 武器輪替：V0.7 改成以角色為主（每個角色的武器固定），和「每次擊殺換下一把武器」衝突，拿掉。
   */
  var RETIRED = { rotation: '武器輪替（已移除）' };
  function name(id) { return MODES.hasOwnProperty(id) ? MODES[id].name : (RETIRED.hasOwnProperty(id) ? RETIRED[id] : String(id || '')); }
  return { list: MODES, order: ORDER, trials: TRIALS, retired: RETIRED, name: name, open: open, eventEnd: eventEnd, get: function (id) { return MODES.hasOwnProperty(id) ? MODES[id] : null; } };
});
