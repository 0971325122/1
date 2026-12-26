/*
 * PIXEL ARENA - 共用常數（伺服器與瀏覽器共用同一份）
 * 這個檔案同時可以被 Node 的 require() 和瀏覽器的 <script> 載入。
 *
 * V0.2：新增技能 2/3 與投擲鍵、控制/衝刺旗標、暴擊與連擊、護甲、拾取、
 *       延遲補償與斷線重連的參數。V0.1 的數值全部保留。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CFG = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    VERSION: '0.47.1',
    TICK_RATE: 30,            // 伺服器每秒模擬次數（同時也是快照頻率）
    DT: 1 / 30,
    TILE: 16,                 // 一格地磚的像素大小
    PLAYER_R: 5,              // 玩家碰撞半徑（走路撞牆用）
    HIT_R: 6,                 // 玩家受擊半徑（子彈、近戰判定用）
    MAX_HP: 100,
    BASE_SPEED: 80,           // 基礎移動速度 px/s
    SPRINT_MULT: 1.55,
    STAMINA_MAX: 100,
    STAMINA_DRAIN: 36,        // 衝刺每秒消耗
    STAMINA_REGEN: 24,        // 不衝刺時每秒回復
    STAMINA_RECOVER: 25,      // 體力歸零後要回到這個值才能再衝刺
    RESPAWN_TIME: 3,          // 死亡後幾秒重生
    SPAWN_INVULN: 2,          // 重生後的無敵秒數（開火、揮擊或放技能會提早結束）
    KNOCKBACK_DECAY: 9,       // 擊退速度的衰減係數
    NAME_MAX: 14,
    SUPPLY_RADIUS: 20,        // 補給箱互動距離
    SUPPLY_RESPAWN: 20,       // 補給箱被用掉後幾秒重新出現
    SUPPLY_HEAL: 40,
    VIEW_W: 480,              // 遊戲內部解析度（放大後顯示）
    VIEW_H: 270,

    // ---- V0.2：街機化戰鬥 ----
    CRIT_CHANCE: 0.05,        // 基礎暴擊率（武器可在 weaponConfig 另外指定 crit）
    CRIT_MULT: 1.5,           // 暴擊傷害倍率
    COMBO_WINDOW: 2.5,        // 幾秒內沒有新的有效命中，連擊就中斷
    CHAIN_WINDOW: 0.55,       // 近戰連段：上一下揮完後幾秒內再揮才會接到下一段
    FLINCH_TIME: 0.14,        // 被近戰、技能或爆炸打中後的短暫硬直（只減速、不鎖操作）
    FLINCH_MULT: 0.55,
    GRAB_IMMUNE: 2.0,         // 被抓取技能放開後，幾秒內不能再被抓（避免無限控制）
    ACT_LOCK: 0.2,            // 抓取技能結束後雙方的收招時間

    SKILL_BUFFER: 0.2,        // 技能與投擲鍵的按鍵緩衝（按下後這段時間內只要條件允許就會發動）
    BLOOM_DECAY: 6,           // 連射散布每秒回復的角度
    ARMOR_ABSORB: 0.5,        // 護甲吸收傷害的比例（裝備沒有另外指定時）
    GRENADE_BOUNCE: 0.45,     // 投擲物撞牆反彈後保留的速度比例

    // ---- V0.2：拾取（V0.7 起沒有地面武器：武器跟著角色，地圖上的武器點不出東西）----
    ITEMS: {
      ammo: { respawn: 15, frac: 0.5 },              // 彈藥包：每把槍補「備彈上限 × frac」
      med: { respawn: 20, heal: 40 },                // 急救包
      armor: { respawn: 30, amount: 30, max: 60 },   // 護甲片
      'throw': { respawn: 20 },                      // 投擲物（輪流出三種）
      // 死亡時會掉落的東西：一個彈藥包（武器、護甲、投擲物不掉）
      dropOnDeath: { ammo: true },
      dropMax: 40                                    // 地上最多同時存在幾個掉落物
    },
    PICKUP_RADIUS: 13,        // 走過去自動撿（急救包、彈藥、投擲物、裝備）
    DROP_LIFETIME: 25,        // 死亡掉落物留在地上的秒數

    // ---- V0.2：網路 ----
    LAG_COMP_MAX: 0.25,       // 延遲補償最多回溯的秒數
    INTERP_TICKS: 2.5,        // 客戶端畫其他玩家時延後的 tick 數（延遲補償也要算進去）
    RESUME_WINDOW: 30,        // 斷線後幾秒內重新連上可以接回原本的戰績
    EVENT_RANGE: 620,         // 位置型事件只送給這個距離內的玩家（封包節流）

    // 輸入位元（客戶端每一步送一個整數）
    // SKILL / SKILL2 / SKILL3 = 角色的主動技能 Q / E / C（V0.7 起跟著角色，不跟著武器）；FLY = 角色的飛行，空白鍵（V0.5.4）
    // CSKILL 是 V 鍵：V0.4～V0.6 是角色專屬技能，V0.7 起技能都在 Q / E / C、這一位沒有作用；
    //        V0.8 起是角色的「附屬技能」（角色資料的 aux，例如巫妖的空間巫術），沒有附屬技能的角色按了照樣沒反應
    // SWAP 是 X 鍵（V0.8）：有兩套技能組的角色（角色資料的 sets，例如巫妖）按一下換一套；其他角色按了沒反應
    // ULT 是 R 鍵（V0.8.1）：角色的「終結技」（角色資料的 ult，例如吸血鬼的開幕）；R 原本的裝填照樣有（瀏覽器兩個都送）
    IN: { UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8, SPRINT: 16, FIRE: 32, ALT: 64, SKILL: 128, SKILL2: 256, SKILL3: 512, THROW: 1024, CSKILL: 2048, FLY: 4096, SWAP: 8192, ULT: 16384 },
    IN_MAX: 32767,
    // 快照中的玩家狀態旗標
    FL: {
      ALIVE: 1, INVULN: 2, BLOCK: 4, RELOAD: 8, CHARGE: 16, CHARGED: 32, MOVING: 64, SPRINT: 128,
      STUN: 256, SWING: 512, SKILL_WINDUP: 1024, SKILL_STRIKE: 2048,
      GRAB: 4096,             // 正在用抓取技能壓制別人
      DOWN: 8192,             // 被壓制在地，不能移動也不能攻擊
      DASH: 16384,            // 超速衝刺中
      FLINCH: 32768,          // 受擊硬直（短暫減速）
      BUFF: 65536,            // 角色技能的強化效果作用中（V0.4）
      CHILL: 131072,          // 站在別人的寒氣裡，移動變慢（V0.6：溫迪戈的毀滅之戟）
      EMPOWER: 262144,        // 手上的武器正在被角色技能強化（V0.7.1：吸血鬼的猩紅之爪）
      FRENZY: 524288,         // 飢餓狂暴中（V0.7.1：吸血鬼）
      BLEED: 1048576,         // 身上在流血（V0.7.1：被猩紅之爪打中）
      ONSLAUGHT: 2097152,     // 超速進擊中：自動舉盾、跑得比較快、攻擊鍵改成盾擊（V0.7.2：溫迪戈）
      // ---- V0.8：巫妖 ----
      CURSE1: 4194304,        // 身上的咒印層數（兩個位元合起來是 0 ~ 3 層；古老巫術）
      CURSE2: 8388608,
      WHISPER: 16777216,      // 被「古老的窸窣」罩住：視野變暗、移動變慢
      FEAR: 33554432,         // 混亂（響徹雲霄的恐懼）：受到的傷害增加、不能施放技能
      LINK: 67108864,         // 被「融合之線」串著：受到的傷害會傳給串在一起的其他人
      // ---- V0.8.1 ----
      HBLOOD: 134217728,      // 身上的「硬血甲冑」還有剩（吸血鬼的杯中滿溢：多一條特殊護甲條）
      // ---- V0.9.1：測試用角色「食腐者之王」----
      WITHER1: 268435456,     // 身上的凋零（枯朽法術）有多重：兩個位元合起來 0 ~ 3（1 = 1 ~ 2 層、2 = 3 ~ 4 層、3 = 疊滿）
      WITHER2: 536870912,
      // ---- V0.9.2：狼之時刻 ----
      MUTE: 1073741824        // 被震懾（恐嚇）：不能使用技能（第 30 位；第 31 位在位元運算裡是負數，留著不用）
      // V0.9.4（血宴君王）的「被釘住」沒有旗標位元可以用了，放在快照的角色狀態那一欄（第 9 欄）：PA.CHARACTERS.pinBit / pinOfBits()
      // V0.9.5（品牌經理）沒有加新的旗標：32 位元已經用完了。「被釘子釘住」「保存神域幾層」「釘子追擊幾次」放在快照每位玩家那一列的
      // 第 9 欄（角色狀態）的第 20 ~ 26 位，見 shared/characters.js 的 brandBits / nailedOfBits / domainOfBits / oathOfBits
      // V0.11（杜拉罕）一樣放在那一欄：第 29 位 = 騎在馬上、第 30 位 = 被破防（暫時不能舉盾，任何角色），見 shared/characters.js 的 riderBits / mountedOfBits / brokenOfBits
      // V0.12（魅魔）旗標和那一欄都沒有空位了：魅惑、卑賤之物、俯首、慾望層數、魅魔的階段…放在快照另外的 sx 清單（[[玩家, 位元], …]），見 shared/characters.js 的 LURE / lureBits / lureOf
    }
  };
});
