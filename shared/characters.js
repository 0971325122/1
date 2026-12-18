/*
 * PIXEL ARENA - 角色設定檔（V0.4，伺服器與瀏覽器共用同一份）
 *
 * 每個角色有自己的外觀、數值和一個專屬技能（按 V 施放，和武器技能 Q / E / C 分開、另外疊加）。
 * 要新增角色：在下面的 CHARACTERS 加一筆資料就好，外觀、技能、數值都在這一筆裡定義，其他檔案不用改。
 * 沒寫的欄位會自動用預設角色的值，所以只要寫跟預設不一樣的地方。
 *
 * ── 一筆角色資料 ─────────────────────────────────────────────
 *   id      代號（英數與底線，存在配置裡的就是它；定下來之後不要改，不然舊配置會找不到）
 *   name    顯示名稱        en  英文名（選用）        desc  一句話介紹
 *
 *   stats   數值（沒寫的沿用預設）
 *     hp            生命值上限                （預設 100）
 *     speed         基礎移動速度 px/秒        （預設 80）
 *     stamina       體力上限                  （預設 100）
 *     staminaRegen  不衝刺時每秒回復的體力    （預設 24）
 *     staminaDrain  衝刺時每秒消耗的體力      （預設 36）
 *
 *   look    外觀（沒寫或 null = 照玩家編號自動決定，也就是 V0.3 以前的樣子）
 *     head    頭部造型：'hair' 頭髮 | 'cap' 鴨舌帽 | 'helmet' 鋼盔 | 'hood' 兜帽 | 'mask' 防毒面具 | 'slick' 後梳短髮（露出額頭和整張臉）| 'antler' 鹿角鐵盔（整顆頭包住，兩側長出一對鹿角）
 *     skin    膚色        hair   髮色        boots  鞋子顏色        pack  背包顏色
 *     accent  肩帶與帽子的強調色（外套本身永遠是玩家自己的顏色，場上才分得出誰是誰）
 *     build   體型：1 = 標準，0.85 ~ 1.2（只影響畫出來的肩寬，不影響判定大小）
 *     coat    外套顏色（寫了就不用玩家自己的顏色；場上只能靠名字和血條認人，所以只給特殊角色用）
 *     longCoat  true = 長風衣（下襬拖到腳邊）    hoses  true = 頭部和背後接著軟管    sheath  腰間刀鞘的顏色
 *     cape    true = 高領披風（披在肩上、拖到身後，走路會擺動）    lining  披風內襯的顏色（領口內側和下襬邊緣看得到）
 *     size    整個人畫多大：1 = 標準，最大 1.5（溫迪戈是 1.25，比一般角色大一圈；只影響畫出來的樣子，不影響判定大小）
 *     plate   true = 厚重的舊鎧甲（兩片大肩甲、胸背的鐵板、鏽斑）
 *
 *   skill   專屬技能（null = 沒有）。先選一種 kind，再填那一種的數字：
 *     共通：name 名稱、en 英文名、desc 說明、cooldown 冷卻秒數、color 特效顏色、
 *           icon 12×12 的圖示（12 個字串，字元對照 public/js/sprites.js 的圖示調色盤；不寫就用 kind 的預設圖示）
 *     kind: 'dash'   朝瞄準方向衝刺
 *           speed 速度 px/秒、distance 距離、damage 撞到人的傷害（0 = 純位移）、hitRadius 撞擊半徑、
 *           knockback 擊退、stun 暈眩秒數、pierce 是否貫穿（true = 路上每個人都撞）、recover 結束後的硬直
 *     kind: 'heal'   回復生命
 *           amount 回復量、over 花幾秒回完（0 = 立刻）
 *     kind: 'buff'   一段時間內強化自己
 *           duration 持續秒數、moveMult 移動速度倍率、damageTaken 受到的傷害倍率、damageDealt 造成的傷害倍率
 *     kind: 'blast'  以自己為中心的範圍衝擊
 *           radius 半徑、damage 傷害、knockback 擊退、stun 暈眩秒數（牆與掩體擋得住）
 *     kind: 'collapse'  按住瞄準、放開施放：按住時視野擴大，準心上出現一個圓圈；放開後那個位置向內坍縮
 *           radius 圓圈半徑、range 圓心最遠離自己多遠、hpFrac 傷害 = 對方生命上限 × 這個比例（1 = 100%）、
 *           delay 放開後幾秒才結算（坍縮動畫的長度，對手可以趁這段時間跑出圓圈）、pull 把人往圓心拉的力道、
 *           viewZoom 按住時視野放大幾倍、holdMoveMult 按住時的移動速度倍率、maxHold 最多按住幾秒（到了自動放出去）、
 *           cancelCooldown 按右鍵取消後的冷卻、recover 放出去後的硬直、
 *           pure 是否為固定傷害（true = 不受護甲、盾牌、模式傷害倍率影響）、walls 牆是否擋得住（false = 穿牆）
 *     kind: 'bloodnight'  消耗被動的層數，一段時間內以自己為中心不斷向四周散出血河（要搭配 passive 的 'bloodfeast'）
 *           cost 需要並消耗幾層、duration 持續秒數、radius 血河的半徑（跟著自己移動）、dps 碰到的敵人每秒失去多少生命、
 *           tick 每隔幾秒結算一次、moveMult 施放期間的移動速度倍率（期間不能攻擊、不能放武器技能、不能丟投擲物）、
 *           damageTaken 施放期間自己受到的傷害倍率（1 = 不變，0.4 = 減傷 60%；固定傷害不受影響）、
 *           pure 是否為固定傷害（true = 不受護甲、盾牌、模式傷害倍率影響）、walls 牆是否擋得住
 *     kind: 'hurl'  蓄力後把手上的專屬武器朝準心擲出去：直線飛行、穿透路上所有敵人，落地爆開一圈衝擊並留下一片寒氣，過幾秒自己飛回手上
 *           charge 按下後蓄力幾秒才擲出去（蓄力中方向跟著準心，對手看得到方向提示）、chargeMoveMult 蓄力時的移動速度倍率、
 *           cancelCooldown 蓄力中按右鍵取消（或被打暈、被抓住而中斷）後的冷卻、recover 擲出去後的硬直、
 *           range 最遠飛多遠、minRange 最近飛多遠（落點 = 準心的位置，夾在這兩個數字之間；牆與掩體會提早擋下來）、speed 飛行速度 px/秒、
 *           hitRadius 飛行路徑的寬度（離路徑這麼近就算打中）、damage 飛過去時打中每個人的傷害、knockback 擊退、
 *           blastRadius 落地衝擊的半徑、blastDamage 衝擊的傷害、blastStun 衝擊的暈眩秒數、blastKnockback 衝擊的擊退（牆擋得住）、
 *           frostTime 寒氣留在原地幾秒、frostRadius 寒氣的半徑、frostSlow 寒氣裡的敵人移動速度減少多少（0.4 = −40%；施放者自己不受影響）、
 *           stay 落地後幾秒自動飛回手上、returnSpeed 飛回來的速度、returnDamage 飛回途中打中每個人的傷害（飛回來時穿牆、每人一次）、
 *           武器不在手上的期間不能用它攻擊（盾照樣可以舉）。冷卻從擲出去開始算。
 *
 *   resist  被動「不屈」這一類（null = 沒有）：被打中時的控制效果打折
 *           name 名稱、en 英文名、desc 說明、
 *           knockback 受到的擊退倍率（0 = 完全不會被擊退）、stun 暈眩時間倍率（0.5 = 減半）、flinch 受擊硬直時間倍率
 *
 *   devour  被動「食人巫術」這一類（null = 沒有）：擊殺敵人時把對方吃掉回復生命，同一條命殺夠多人後生命上限提高
 *           name 名稱、en 英文名、desc 說明、color 顏色、
 *           heal 每次擊殺回復「生命上限 × 這個比例」（0.5 = 50%）、time 花幾秒吃完（生命在這段時間內慢慢回上來；被打死就沒了）、
 *           after 同一條命的擊殺數「超過」這個數字就獲得加成（3 = 第 4 個擊殺時）、hpBonus 加成：生命上限加多少（死亡後歸零）
 *
 *   passive 被動（null = 沒有）。目前只有一種：
 *     kind: 'bloodfeast'  造成傷害累積層數，層數到門檻就有增益；太久沒造成傷害會一項一項加上減益
 *           name 名稱、en 英文名、desc 說明、stack 層數叫什麼（例如「血宴」）、color 顏色
 *           per 每造成多少傷害得 1 層、max 層數上限
 *           starve 幾秒沒造成傷害就多一項減益（之後每過這麼多秒再多一項）、decay 有減益時每秒流失幾層、
 *           stepDown 有增益時，幾秒沒造成傷害就掉回上一階段（層數降到最高那一項增益的門檻以下，然後重新計時）；
 *                    增益掉光之後才開始照 starve 算減益。0 = 不掉階（沒造成傷害滿 starve 秒直接開始有減益，增益靠層數流失才會消失）
 *           lethal 減益的持續扣血會不會把自己扣到死（false = 最少剩 1）
 *           killHeal 每擊殺一名敵人回復多少生命（0 = 沒有；不會超過當下的生命上限）
 *           buffs   增益清單，每一項 { at: 幾層開始生效, name, desc, ...效果 }，層數夠的全部一起生效（累加）
 *           debuffs 減益清單，照順序一項一項加上去（第 1 項在 starve 秒、第 2 項在 starve × 2 秒…），每一項 { name, desc, ...效果 }
 *           效果欄位（增益、減益共用，沒寫 = 沒有這個效果）：
 *             armorMult 護甲值倍率（1.3 = +30%）、noArmor true = 移除護甲（生效期間也撿不了護甲片）、
 *             hpMult 生命上限倍率（1.15 = +15%）、hpAdd 生命上限加減多少點、moveAdd 移動速度加減多少（0.05 = +5%、-0.1 = −10%）、
 *             damageAdd 每一次攻擊多幾點傷害、meleeRange 近戰攻擊距離加幾 px、attackSpeed 攻擊速度倍率（1.25 = +25%）、
 *             regen 每秒自動回復多少生命、drain 每秒失去多少生命、
 *             leech 每造成 1 點傷害回復多少生命（0.1 = 每造成 10 點傷害回復 1 生命）
 *           再次造成傷害時所有減益立刻清除；死亡後層數歸零。
 *
 *   extraWeapon  多帶一把專屬武器的代號（shared/weapons.js 裡 charOnly 是這個角色的那一把）。跟 weapon 不一樣：配置裡的主武器、副武器
 *           照帶，這一把是另外多出來的一格（撿武器不會把它換掉，也不會掉在地上）。武器輪替模式不帶。
 *
 *   flight  飛行（null = 沒有）：按空白鍵朝準心飛一小段，飛的時候無視牆與掩體、不會被任何攻擊打到，落在準心方向上站得下人的地方
 *           name 名稱、en 英文名、desc 說明、color 顏色、cooldown 冷卻秒數、
 *           need 至少要有幾層被動的層數才能飛（沒有被動的角色不看）、cost 每飛一次消耗幾層（0 = 不消耗）、
 *           range 最遠飛多遠、minRange 最短飛多遠、speed 飛行速度 px/秒、recover 落地後的硬直
 *
 *   weapon  專屬武器的代號（shared/weapons.js 裡 charOnly 是這個角色的那一把）。有寫的話這個角色只能用這一把：
 *           配置裡的主武器、副武器都不會帶進場，也不能撿地上的武器。沒寫 = 照配置。
 *
 *   death   死亡效果（null = 沒有）。目前只有一種：
 *     kind: 'fog'  倒下的地方留下一片霧，進去的敵人持續受傷（自己重生後走進去不會受傷）
 *           radius 半徑、duration 持續秒數、dps 每秒傷害、tick 每隔幾秒結算一次、color 顏色
 *
 *   test    true = 測試用角色：預設不會出現在角色選單，也不能帶進場。要開啟：
 *           伺服器設環境變數 PA_TEST_CHARS（見 README）；單機模式在網址加 &test。
 *
 * 所有判定（冷卻、命中、傷害、回復）都在伺服器；瀏覽器只照這份資料畫外觀、圖示和特效。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CHARACTERS = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 預設數值：和 shared/config.js 的 MAX_HP、BASE_SPEED、STAMINA_* 相同（V0.3 以前每個人都是這組）
  var BASE_STATS = { hp: 100, speed: 80, stamina: 100, staminaRegen: 24, staminaDrain: 36 };
  var BASE_LOOK = { head: null, skin: null, hair: null, boots: null, pack: null, accent: null, build: 1, coat: null, longCoat: null, hoses: null, sheath: null, cape: null, lining: null, size: 1, plate: null };
  var HEADS = ['hair', 'cap', 'helmet', 'hood', 'mask', 'slick', 'antler'];
  // 每一種技能的欄位與預設值
  var KINDS = {
    dash: { speed: 440, distance: 110, damage: 0, hitRadius: 11, knockback: 260, stun: 0.2, pierce: false, recover: 0.15 },
    heal: { amount: 30, over: 0 },
    buff: { duration: 4, moveMult: 1, damageTaken: 1, damageDealt: 1 },
    blast: { radius: 44, damage: 30, knockback: 260, stun: 0.3 },
    collapse: { radius: 56, range: 200, hpFrac: 1, delay: 0.45, pull: 260, viewZoom: 1.5, holdMoveMult: 0.6, maxHold: 8, cancelCooldown: 0.5, recover: 0.2, pure: true, walls: false },
    bloodnight: { cost: 80, duration: 5, radius: 90, dps: 40, tick: 0.25, moveMult: 1, damageTaken: 1, pure: true, walls: true },
    hurl: {
      charge: 1, chargeMoveMult: 0.5, cancelCooldown: 2, recover: 0.25, range: 240, minRange: 60, speed: 420, hitRadius: 10, damage: 120, knockback: 160,
      blastRadius: 46, blastDamage: 60, blastStun: 1, blastKnockback: 220, frostTime: 4, frostRadius: 46, frostSlow: 0.4,
      stay: 3, returnSpeed: 520, returnDamage: 60
    }
  };
  var KIND_NAMES = { dash: '衝刺', heal: '回復', buff: '強化', blast: '範圍', collapse: '坍縮', bloodnight: '血河', hurl: '投擲' };
  var KIND_COLORS = { dash: '#9fe8ff', heal: '#8fffb0', buff: '#f2c037', blast: '#ff8a3c', collapse: '#8c1220', bloodnight: '#c8102e', hurl: '#9fd8ff' };
  var KIND_HOLD = { collapse: true };      // 這幾種是「按住瞄準、放開施放」
  var DEATHS = { fog: { radius: 52, duration: 5, dps: 40, tick: 0.25 } };
  var DEATH_COLORS = { fog: '#0c0b12' };
  // 被動：每一種的數字欄位與預設值；增益、減益每一項可以寫的效果與「沒有這個效果」時的值
  var PASSIVES = { bloodfeast: { per: 10, max: 100, starve: 7, stepDown: 0, decay: 2, killHeal: 0, lethal: true } };
  var PASSIVE_COLORS = { bloodfeast: '#c8102e' };
  var EFFECTS = { armorMult: 1, hpMult: 1, hpAdd: 0, moveAdd: 0, damageAdd: 0, meleeRange: 0, attackSpeed: 1, regen: 0, drain: 0, leech: 0, noArmor: false };
  var TIER_MAX = 4;          // 增益、減益各最多幾項（狀態用位元送給瀏覽器：增益佔第 0~3 位，減益佔第 4~7 位）

  // ================================================================== 角色清單：新增角色就在這裡加一筆
  var CHARACTERS = [
    {
      id: 'default', name: '預設角色', en: 'Standard',
      desc: '標準體格，沒有專屬技能。數值和 V0.3 以前完全一樣。',
      stats: { hp: 100, speed: 80, stamina: 100, staminaRegen: 24, staminaDrain: 36 },
      look: {},          // 全部照玩家編號自動決定
      skill: null
    },
    /*
     * 利刃（測試用角色，test: true）：只給製作者自己測試，數值沒有考慮平衡。
     * 預設不會出現在角色選單；怎麼開啟見上面的 test 說明。所有數字都在這一筆和 shared/weapons.js 的「利刃」長刀。
     */
    {
      id: 'blade', name: '利刃', en: 'Blade', test: true,
      desc: '測試用角色。全身黑色長風衣、防毒面具，頭上和背後接著軟管。只能用專屬長刀「利刃」，不能帶槍、不能撿武器。',
      stats: { hp: 200, speed: 104 },                    // 生命 200；移速 = 預設 80 × 1.3
      weapon: 'blade',                                   // 專屬武器（數值在 shared/weapons.js）
      look: {
        head: 'mask', coat: '#34333f', longCoat: true, hoses: true, sheath: '#a01426',
        skin: '#1c1b23', hair: '#16151c', boots: '#0e0d13', pack: '#4a4d5a', accent: '#17161d', build: 1.08
      },
      skill: {
        kind: 'collapse', name: '坍縮恐懼', en: 'Collapsing Dread', color: '#8c1220',
        desc: '按住 V：視野擴大，準心出現一個圓圈。放開後那裡的空間向內塌陷，圈內的敵人受到等於自己生命上限 100% 的傷害。按住時按右鍵取消。',
        cooldown: 6,            // 冷卻秒數（從放出去開始算）
        radius: 56,             // 坍縮範圍的半徑
        range: 200,             // 圓心最遠離自己多遠
        hpFrac: 1,              // 傷害 = 對方生命上限 × 1（100%）
        delay: 0.45,            // 放開後 0.45 秒才結算（空間塌陷的動畫）
        pull: 260,              // 往圓心拉的力道
        viewZoom: 1.5, holdMoveMult: 0.6, maxHold: 8, cancelCooldown: 0.5, recover: 0.2,
        pure: true,             // 固定傷害：不受護甲、盾牌、模式倍率影響
        walls: false,           // 穿牆
        icon: ['..R..oo..R..', '.R.oooooo.R.', '..ookkkkoo..', '.ookkRRkkoo.', '.okkRooRkko.', 'ookRooooRkoo', 'ookRooooRkoo', '.okkRooRkko.', '.ookkRRkkoo.', '..ookkkkoo..', '.R.oooooo.R.', '..R..oo..R..']
      },
      // 死亡時在原地留下一片黑霧
      death: { kind: 'fog', radius: 52, duration: 5, dps: 40, tick: 0.25, color: '#0c0b12' }
    },
    /*
     * 吸血鬼（V0.5，正式角色）：靠造成傷害累積「血宴」，層數越高越強；太久沒打到人就會越來越虛弱。
     * 所有數字都在這一筆：被動的門檻與效果在 passive，V 鍵「永恆血夜」在 skill。
     */
    {
      id: 'vampire', name: '吸血鬼', en: 'Vampire',
      desc: '蒼白的皮膚、黑色後梳短髮，披著暗紅內襯的黑色高領披風。打到人就累積「血宴」，層數越高越強；太久沒見血會越來越虛弱。',
      stats: { hp: 100, speed: 80 },                     // 生命 100、移速正常（和預設角色一樣）
      extraWeapon: 'claws',                              // 多帶一把專屬近戰武器「利爪」（V0.5.4；數值在 shared/weapons.js）
      // 被動「紅翼蝠王」（V0.5.4）：有血宴時按空白鍵化成蝙蝠朝準心飛一小段，無視障礙、飛的時候不會被攻擊到
      flight: {
        name: '紅翼蝠王', en: 'Crimson Bat King', color: '#c8102e',
        desc: '擁有血宴時，按空白鍵化成紅翼蝙蝠朝準心飛一小段：無視牆與掩體，飛行途中不會被任何攻擊打到。',
        need: 1,                // 至少要有 1 層血宴才能飛
        cost: 0,                // 每飛一次消耗幾層（0 = 不消耗，只看有沒有血宴）
        cooldown: 5,            // 冷卻秒數（從起飛開始算）
        range: 80,              // 最遠飛 80 px（5 格）
        minRange: 24,           // 準心貼在身上時至少也飛這麼遠
        speed: 320,             // 飛行速度 px/秒（飛滿 80 px 是 0.25 秒）
        recover: 0.08           // 落地後的硬直
      },
      look: {
        head: 'slick', skin: '#f0ecf2', hair: '#1c1a24', coat: '#34313e', cape: true, lining: '#8e1322',
        boots: '#0f0e14', pack: '#34313e', accent: '#8e1322', build: 0.96
      },
      passive: {
        kind: 'bloodfeast', name: '血之歡喜', en: 'Sanguine Delight', stack: '血宴', color: '#c8102e',
        desc: '每造成 10 點傷害獲得 1 層「血宴」（上限 100 層），層數到門檻就獲得增益。有增益時，每 7 秒沒造成傷害就掉回上一階段；增益掉光之後，每 11 秒沒造成傷害多一項減益，這時血宴每秒流失 2 層。再次造成傷害時重新計時、清除所有減益。擊殺敵人會回復少量生命。死亡後血宴歸零。',
        killHeal: 15,           // 每擊殺一名敵人回復 15 生命（V0.5.2；不會超過當下的生命上限）
        per: 10,                // 每造成 10 點傷害得 1 層
        max: 100,               // 層數上限
        stepDown: 7,            // 有增益時：7 秒沒造成傷害就掉回上一階段（層數降到最高那一項增益的門檻 − 1），然後重新計時（V0.5.3）
        starve: 11,             // 增益掉光之後：11 秒沒造成傷害 → 第 1 項減益；22 秒 → 第 2 項；33 秒 → 第 3 項（V0.5.1：原本是 7 秒）
        decay: 2,               // 有減益時每秒流失 2 層
        lethal: true,           // 減益的持續扣血可以把自己扣到死（false = 最少剩 1）
        buffs: [
          { at: 15, name: '硬血術', en: 'Hardened Blood', desc: '護甲 +30%', armorMult: 1.3 },
          { at: 35, name: '飽腹感', en: 'Satiety', desc: '最大生命 +15%，移速 +5%，所有攻擊傷害 +2', hpMult: 1.15, moveAdd: 0.05, damageAdd: 2 },
          { at: 60, name: '優雅的晚宴', en: 'Elegant Supper', desc: '近戰攻擊範圍增加，生命自動恢復，攻擊速度 +25%，所有傷害再 +2，每造成 10 點傷害恢復 1 生命', meleeRange: 6, regen: 2, attackSpeed: 1.25, damageAdd: 2, leech: 0.1 }
        ],
        debuffs: [
          { name: '血渴', en: 'Thirst', desc: '移速 −10%，最大生命 −10', moveAdd: -0.10, hpAdd: -10 },
          { name: '迫切的飢餓', en: 'Urgent Hunger', desc: '每秒 −2 生命，移除護甲', drain: 2, noArmor: true },
          { name: '劇烈的渴望', en: 'Violent Craving', desc: '最大生命 −30，移速 −20%，每秒 −5 生命', hpAdd: -30, moveAdd: -0.20, drain: 5 }
        ]
      },
      skill: {
        kind: 'bloodnight', name: '永恆血夜', en: 'Eternal Blood Night', color: '#c8102e',
        desc: '需要 80 層血宴，施放時消耗 80 層。5 秒內以自己為中心不斷向四周散出血河（牆擋得住），碰到的敵人每秒失去 40 生命，失去的生命照樣轉換成血宴。施放期間可以移動，但不能攻擊，自己受到的傷害大幅減少。',
        cooldown: 20,           // 冷卻秒數（從施放開始算）
        cost: 80,               // 需要並消耗的血宴層數
        duration: 5,            // 持續秒數
        radius: 90,             // 血河的半徑（以自己為中心，跟著自己移動）
        dps: 40,                // 碰到的敵人每秒失去的生命
        tick: 0.25,             // 每 0.25 秒結算一次（每次 dps × tick）
        moveMult: 1,            // 施放期間的移動速度倍率（1 = 正常）
        damageTaken: 0.4,       // 施放期間自己受到的傷害 ×0.4（減傷 60%，V0.5.2；固定傷害不受影響）
        pure: true,             // 固定傷害：直接扣生命，不受護甲、盾牌、模式倍率影響
        walls: true,            // 牆與掩體擋得住
        icon: ['....RRRR....', '..RRrrrrRR..', '.RrrrRRrrrR.', '.RrRRkkRRrR.', 'RrrRkkkkRrrR', 'RrRkkwwkkRrR', 'RrRkkwwkkRrR', 'RrrRkkkkRrrR', '.RrRRkkRRrR.', '.RrrrRRrrrR.', '..RRrrrrRR..', '....RRRR....']
      }
    },
    /*
     * 溫迪戈（V0.6，正式角色，重裝定位）：披著厚重舊鎧甲的巨人，頭盔上一對鹿角，一手長戟、一手大盾。
     * 所有數字都在這一筆和 shared/weapons.js 的「戟與盾」：兩個被動在 resist、devour，V 鍵「毀滅之戟」在 skill。
     */
    {
      id: 'wendigo', name: '溫迪戈', en: 'Wendigo',
      desc: '披著厚重舊鎧甲的巨人戰士，頭盔上長著一對鹿角，一手持長戟、一手持大盾。走得慢、血厚、打不退；殺了人就把對方吃掉回血。只能用專屬的戟與盾，不能帶槍、不能撿武器。',
      stats: { hp: 150, speed: 72 },                     // 生命 150；移速 = 預設 80 × 0.9（−10%）
      weapon: 'halberd',                                 // 專屬武器「戟與盾」：左鍵長戟、右鍵舉盾（數值在 shared/weapons.js）
      look: {
        head: 'antler', coat: '#4a4d59', plate: true, size: 1.25, build: 1.2,
        skin: '#2b2a33', hair: '#d8d0bc', boots: '#1c1b22', pack: '#34353f', accent: '#6b4a3a'      // hair = 鹿角的顏色（骨白）；accent = 鏽斑
      },
      // 被動「不屈」：不會被擊退，暈眩和硬直時間減少
      resist: {
        name: '不屈', en: 'Unyielding',
        desc: '不會被擊退；暈眩和受擊硬直的時間減半。',
        knockback: 0,           // 受到的擊退 ×0（完全不會被擊退、也不會被拉走）
        stun: 0.5,              // 暈眩時間 ×0.5
        flinch: 0.5             // 受擊硬直時間 ×0.5
      },
      // 被動「溫迪戈的食人巫術」：殺死敵人時食用對方回血；同一條命殺死超過三名敵人後生命上限 +50
      devour: {
        name: '溫迪戈的食人巫術', en: 'Wendigo Cannibal Rite', color: '#c8102e',
        desc: '殺死敵人時食用對方，回復生命上限 50% 的生命。同一條命殺死超過三名敵人後，生命上限 +50（死亡後歸零）。',
        heal: 0.5,              // 每次擊殺回復生命上限的 50%
        time: 0.8,              // 花 0.8 秒吃完（生命在這段時間內回上來）
        after: 3,               // 同一條命的擊殺數超過 3（第 4 個擊殺）就獲得加成
        hpBonus: 50             // 加成：生命上限 +50
      },
      skill: {
        kind: 'hurl', name: '毀滅之戟', en: 'Halberd of Ruin', color: '#9fd8ff',
        desc: '蓄力 1 秒後朝準星擲出長戟：直線飛行、穿透路上所有敵人，每人 120 傷害。落地時爆開一圈衝擊（60 傷害、暈眩 1 秒），原地留下寒氣 4 秒，裡面的敵人移速 −40%。長戟 3 秒後自動飛回手上，飛回途中再次傷害路上的敵人。長戟不在手上時不能攻擊，只能舉盾。蓄力中按右鍵取消。',
        cooldown: 12,           // 冷卻秒數（從擲出去開始算）
        charge: 1,              // 蓄力 1 秒後擲出
        chargeMoveMult: 0.5,    // 蓄力時的移動速度倍率
        cancelCooldown: 2,      // 蓄力中取消或被打斷後的冷卻
        recover: 0.25,          // 擲出去後的硬直
        range: 240,             // 最遠飛 240 px（15 格）
        minRange: 60,           // 準心貼在身上時至少也飛這麼遠
        speed: 420,             // 飛行速度 px/秒
        hitRadius: 10,          // 飛行路徑的寬度
        damage: 120,            // 飛過去時打中每個人的傷害
        knockback: 160,
        blastRadius: 46,        // 落地衝擊的半徑
        blastDamage: 60,        // 衝擊傷害
        blastStun: 1,           // 衝擊暈眩 1 秒
        blastKnockback: 220,
        frostTime: 4,           // 寒氣留 4 秒
        frostRadius: 46,        // 寒氣的半徑（和衝擊一樣大）
        frostSlow: 0.4,         // 寒氣裡的敵人移速 −40%
        stay: 3,                // 落地 3 秒後自動飛回手上
        returnSpeed: 520,       // 飛回來的速度 px/秒
        returnDamage: 60,       // 飛回途中打中每個人的傷害
        icon: ['.........ww.', '........wwGw', '..c....wGGw.', '.c.c..wGgw..', '..c..oGgo...', '....oGgo.c..', '...oGgo.c.c.', '..oGgo...c..', '.oGgo.......', 'oGgo...c....', 'ogo...c.c...', '.o.....c....']
      }
    }
    /*
     * 範例（拿掉註解就會多一個角色，大廳會自動出現）：
     * {
     *   id: 'runner', name: '快腿', en: 'Runner', desc: '血比較薄，但跑得快、體力多。',
     *   stats: { hp: 85, speed: 88, stamina: 130 },
     *   look: { head: 'cap', accent: '#3fd2c8', build: 0.9 },
     *   skill: { kind: 'dash', name: '滑步', en: 'Slide', desc: '往瞄準方向滑出一段距離，不造成傷害。', cooldown: 6, distance: 90, speed: 480 }
     * }
     */
  ];
  // ==================================================================

  var list = [], byId = {};
  function num(v, d, lo, hi) { v = typeof v === 'number' && isFinite(v) ? v : d; return Math.max(lo, Math.min(hi, v)); }
  function str(v, d) { return typeof v === 'string' && v ? v : d; }
  function color(v) { return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null; }

  // 把一筆資料整理成完整的角色（補上沒寫的欄位、把數字限制在合理範圍）
  function build(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[a-z0-9_]{1,24}$/.test(raw.id)) throw new Error('角色的 id 只能用小寫英數與底線：' + (raw && raw.id));
    var s = raw.stats || {}, l = raw.look || {};
    var c = {
      id: raw.id, name: str(raw.name, raw.id), en: str(raw.en, ''), desc: str(raw.desc, ''),
      stats: {
        hp: Math.round(num(s.hp, BASE_STATS.hp, 1, 1000)),
        speed: num(s.speed, BASE_STATS.speed, 10, 400),
        stamina: num(s.stamina, BASE_STATS.stamina, 1, 1000),
        staminaRegen: num(s.staminaRegen, BASE_STATS.staminaRegen, 0, 1000),
        staminaDrain: num(s.staminaDrain, BASE_STATS.staminaDrain, 0, 1000)
      },
      look: {
        head: HEADS.indexOf(l.head) >= 0 ? l.head : null,
        skin: color(l.skin), hair: color(l.hair), boots: color(l.boots), pack: color(l.pack), accent: color(l.accent),
        build: num(l.build, 1, 0.85, 1.2),
        coat: color(l.coat), longCoat: l.longCoat ? true : null, hoses: l.hoses ? true : null, sheath: color(l.sheath),
        cape: l.cape ? true : null, lining: color(l.lining),
        size: num(l.size, 1, 1, 1.5), plate: l.plate ? true : null
      },
      test: !!raw.test,
      weapon: typeof raw.weapon === 'string' && /^[a-z0-9_]{1,24}$/.test(raw.weapon) ? raw.weapon : null,
      extraWeapon: typeof raw.extraWeapon === 'string' && /^[a-z0-9_]{1,24}$/.test(raw.extraWeapon) ? raw.extraWeapon : null,
      skill: null, death: null, passive: null, flight: null, resist: null, devour: null
    };
    var rs = raw.resist;
    if (rs && typeof rs === 'object') {
      c.resist = { name: str(rs.name, '不屈'), en: str(rs.en, ''), desc: str(rs.desc, ''), knockback: num(rs.knockback, 1, 0, 10), stun: num(rs.stun, 1, 0, 10), flinch: num(rs.flinch, 1, 0, 10) };
    }
    var dv = raw.devour;
    if (dv && typeof dv === 'object') {
      c.devour = {
        name: str(dv.name, '進食'), en: str(dv.en, ''), desc: str(dv.desc, ''), color: color(dv.color) || '#c8102e',
        heal: num(dv.heal, 0.5, 0, 10), time: num(dv.time, 0.8, 0, 30), after: Math.round(num(dv.after, 3, 0, 100000)), hpBonus: Math.round(num(dv.hpBonus, 0, 0, 100000))
      };
    }
    var fl = raw.flight;
    if (fl && typeof fl === 'object') {
      c.flight = {
        name: str(fl.name, '飛行'), en: str(fl.en, ''), desc: str(fl.desc, ''), color: color(fl.color) || '#c8102e',
        cooldown: num(fl.cooldown, 5, 0, 600), need: Math.round(num(fl.need, 1, 0, 100000)), cost: Math.round(num(fl.cost, 0, 0, 100000)),
        range: num(fl.range, 80, 8, 2000), minRange: num(fl.minRange, 24, 0, 2000), speed: num(fl.speed, 320, 20, 5000), recover: num(fl.recover, 0.08, 0, 5)
      };
    }
    var pv = raw.passive;
    if (pv && typeof pv === 'object') {
      if (!PASSIVES.hasOwnProperty(pv.kind)) throw new Error('角色「' + raw.id + '」的被動 kind 不認得：' + pv.kind + '（可用：' + Object.keys(PASSIVES).join('、') + '）');
      var pd = PASSIVES[pv.kind], po = {
        kind: pv.kind, name: str(pv.name, '被動'), en: str(pv.en, ''), desc: str(pv.desc, ''), stack: str(pv.stack, '層'),
        color: color(pv.color) || PASSIVE_COLORS[pv.kind], buffs: [], debuffs: []
      };
      for (var pf in pd) if (pd.hasOwnProperty(pf)) po[pf] = typeof pd[pf] === 'boolean' ? (pv[pf] === undefined ? pd[pf] : !!pv[pf]) : num(pv[pf], pd[pf], 0, 100000);
      po.per = Math.max(0.01, po.per); po.max = Math.max(1, Math.round(po.max));
      var tier = function (t, isBuff) {
        var o = { name: str(t && t.name, isBuff ? '增益' : '減益'), en: str(t && t.en, ''), desc: str(t && t.desc, '') };
        if (isBuff) o.at = Math.round(num(t && t.at, 0, 0, po.max));
        for (var ef in EFFECTS) if (EFFECTS.hasOwnProperty(ef)) {
          if (typeof EFFECTS[ef] === 'boolean') o[ef] = !!(t && t[ef]);
          else o[ef] = num(t && t[ef], EFFECTS[ef], ef === 'hpAdd' || ef === 'moveAdd' ? -100000 : 0, 100000);
        }
        return o;
      };
      (Array.isArray(pv.buffs) ? pv.buffs : []).slice(0, TIER_MAX).forEach(function (t) { po.buffs.push(tier(t, true)); });
      (Array.isArray(pv.debuffs) ? pv.debuffs : []).slice(0, TIER_MAX).forEach(function (t) { po.debuffs.push(tier(t, false)); });
      po.buffs.sort(function (a, b) { return a.at - b.at; });
      c.passive = po;
    }
    var dt = raw.death;
    if (dt && typeof dt === 'object') {
      if (!DEATHS.hasOwnProperty(dt.kind)) throw new Error('角色「' + raw.id + '」的死亡效果 kind 不認得：' + dt.kind + '（可用：' + Object.keys(DEATHS).join('、') + '）');
      var dd = DEATHS[dt.kind], dout = { kind: dt.kind, color: color(dt.color) || DEATH_COLORS[dt.kind] };
      for (var df in dd) if (dd.hasOwnProperty(df)) dout[df] = num(dt[df], dd[df], df === 'tick' ? 0.05 : 0, 100000);
      c.death = dout;
    }
    var k = raw.skill;
    if (k && typeof k === 'object') {
      if (!KINDS.hasOwnProperty(k.kind)) throw new Error('角色「' + raw.id + '」的技能 kind 不認得：' + k.kind + '（可用：' + Object.keys(KINDS).join('、') + '）');
      var def = KINDS[k.kind], out = {
        kind: k.kind, kindName: KIND_NAMES[k.kind], hold: !!KIND_HOLD[k.kind],
        name: str(k.name, KIND_NAMES[k.kind]), en: str(k.en, ''), desc: str(k.desc, ''),
        cooldown: num(k.cooldown, 10, 0.5, 600),
        color: color(k.color) || KIND_COLORS[k.kind],
        icon: Array.isArray(k.icon) && k.icon.length ? k.icon.map(String) : null
      };
      for (var f in def) if (def.hasOwnProperty(f)) out[f] = typeof def[f] === 'boolean' ? !!k[f] : num(k[f], def[f], 0, 100000);
      if (k.kind === 'bloodnight') {
        if (!c.passive || c.passive.kind !== 'bloodfeast') throw new Error('角色「' + raw.id + "」的技能 'bloodnight' 要搭配 passive 的 'bloodfeast'（它消耗的是被動的層數）");
        out.tick = Math.max(0.05, out.tick); out.cost = Math.round(Math.min(out.cost, c.passive.max));
      }
      if (k.kind === 'hurl') {
        if (!c.weapon) throw new Error('角色「' + raw.id + "」的技能 'hurl' 要搭配專屬武器（weapon）：擲出去的就是那一把");
        out.speed = Math.max(20, out.speed); out.returnSpeed = Math.max(20, out.returnSpeed); out.minRange = Math.min(out.minRange, out.range); out.frostSlow = Math.min(0.95, out.frostSlow);
      }
      c.skill = out;
    }
    return c;
  }

  function add(raw) {
    var c = build(raw);
    if (byId.hasOwnProperty(c.id)) throw new Error('角色 id 重複：' + c.id);
    c.idx = list.length;
    list.push(c); byId[c.id] = c;
    return c;
  }
  CHARACTERS.forEach(add);
  if (!byId['default']) add({ id: 'default', name: '預設角色' });
  var DEFAULT = byId['default'];

  function has(id) { return typeof id === 'string' && byId.hasOwnProperty(id); }
  /*
   * 測試用角色的開關。清單（list）永遠包含所有角色，編號才會每一台都一樣；
   * 「能不能選、能不能帶進場」另外看這裡：allowed(id) 給配置檢查用，visible() 給角色選單用。
   * 伺服器：PA_TEST_CHARS=1 時整台開啟；設成一組通關字串時不開這個總開關，改成逐一檢查加入的人有沒有帶對字串。
   * 瀏覽器：連上伺服器後問一次，伺服器說可以才打開。
   */
  var testOn = false;
  function enableTest(on) { testOn = !!on; return testOn; }
  function allowed(id, test) { return has(id) && (!byId[id].test || (test === undefined ? testOn : !!test)); }
  function visible(test) { return list.filter(function (c) { return allowed(c.id, test); }); }
  // 找不到（舊配置沒有這個欄位、角色被拿掉了）一律回預設角色
  function get(id) { return has(id) ? byId[id] : DEFAULT; }
  function at(idx) { return list[idx] || DEFAULT; }

  /*
   * 角色數值換算成移動與體力的倍率（合併進裝備的倍率，伺服器與瀏覽器的移動預測共用）：
   *   maxHp 生命上限、stMax 體力上限、moveMult 移動速度倍率、drainMult / regenMult 體力消耗與回復倍率
   */
  function mods(id) {
    var s = get(id).stats;
    return {
      maxHp: s.hp, stMax: s.stamina,
      moveMult: s.speed / BASE_STATS.speed,
      drainMult: s.staminaDrain / BASE_STATS.staminaDrain,
      regenMult: s.staminaRegen / BASE_STATS.staminaRegen
    };
  }

  /*
   * 被動的狀態（伺服器與瀏覽器共用，所以兩邊算出來的生命上限、移動速度一定一樣）。
   * 狀態是一個整數：第 0~3 位 = 第幾項增益生效中，第 4~7 位 = 第幾項減益生效中。
   *   passiveMask(P, 層數, 減益有幾項)  → 狀態
   *   passiveMods(P, 狀態)              → 這個狀態下所有效果加總
   *       { armorMult, noArmor, hpMult, hpAdd, moveMult, damageAdd, meleeRange, attackSpeed, regen, drain }
   *   passiveMaxHp(P, 狀態, 原本的生命上限) → 這個狀態下的生命上限（最少 1）
   */
  function passiveMask(P, layers, stage) {
    var m = 0, i;
    if (!P) return 0;
    for (i = 0; i < P.buffs.length; i++) if (layers >= P.buffs[i].at) m |= (1 << i);
    for (i = 0; i < P.debuffs.length && i < stage; i++) m |= (1 << (TIER_MAX + i));
    return m;
  }
  var NO_MODS = { armorMult: 1, noArmor: false, hpMult: 1, hpAdd: 0, moveMult: 1, damageAdd: 0, meleeRange: 0, attackSpeed: 1, regen: 0, drain: 0, leech: 0 };
  function passiveMods(P, mask) {
    if (!P || !mask) return NO_MODS;
    var o = { armorMult: 1, noArmor: false, hpMult: 1, hpAdd: 0, moveMult: 1, damageAdd: 0, meleeRange: 0, attackSpeed: 1, regen: 0, drain: 0, leech: 0 }, i, t;
    for (i = 0; i < TIER_MAX * 2; i++) {
      if (!(mask & (1 << i))) continue;
      t = i < TIER_MAX ? P.buffs[i] : P.debuffs[i - TIER_MAX];
      if (!t) continue;
      o.armorMult *= t.armorMult; o.hpMult *= t.hpMult; o.attackSpeed *= t.attackSpeed;
      o.hpAdd += t.hpAdd; o.moveMult += t.moveAdd; o.damageAdd += t.damageAdd; o.meleeRange += t.meleeRange; o.regen += t.regen; o.drain += t.drain; o.leech += t.leech;
      if (t.noArmor) o.noArmor = true;
    }
    o.moveMult = Math.max(0.1, o.moveMult); o.attackSpeed = Math.max(0.1, o.attackSpeed);
    return o;
  }
  function passiveMaxHp(P, mask, baseHp) {
    if (!P || !mask) return baseHp;
    var m = passiveMods(P, mask);
    return Math.max(1, Math.round(baseHp * m.hpMult) + m.hpAdd);
  }

  return {
    list: list, byId: byId, defaultId: 'default', base: BASE_STATS, baseLook: BASE_LOOK,
    kinds: KINDS, kindNames: KIND_NAMES, tierMax: TIER_MAX,
    has: has, get: get, at: at, mods: mods,
    passiveMask: passiveMask, passiveMods: passiveMods, passiveMaxHp: passiveMaxHp,
    enableTest: enableTest, allowed: allowed, visible: visible, get testEnabled() { return testOn; },
    // 執行時再加一個角色（測試用；正式的角色請直接寫在上面的清單）
    define: add
  };
});
