/*
 * PIXEL ARENA - weaponConfig：武器、技能、投擲物、裝備與 Loadout 規則（伺服器與瀏覽器共用）
 *
 * 所有戰鬥數值都集中在這個檔案，要調平衡只改這裡。
 * 伺服器用它判定，瀏覽器只拿它來顯示與預測移動速度。
 *
 * 索引（事件與快照裡的武器代號）：
 *   0~8   V0.1 的九把武器（順序不變）
 *   9     V0.1 的碎顱猛擊（V0.3 已拿掉，這一格只是佔位）
 *   10~16 V0.2 新武器：拳頭、消防斧、鐵鎚、長柄武器、衝鋒槍、輕機槍、左輪手槍
 *   17~19 拳頭技能：拳環暴揍、痛扁在地、超速（只當作事件代號，不能拿在手上）
 *   20~22 投擲物：破片手榴彈、閃光彈、煙霧彈（只當作事件代號）
 *   23~26 V0.3 新技能：全員——處刑！、炎龍貫拳、抽筋剝皮、瞄準眉心（只當作事件代號）
 *   27    V0.4 角色專屬技能（所有角色共用這一個代號；是哪個角色的技能看擊殺者的角色）
 *   28    利刃：測試用角色「利刃」的專屬長刀（charOnly：只有那個角色能拿，不會出現在配置和地上）
 *   29    黑霧：角色死亡效果造成的傷害與擊殺（只當作事件代號）
 *   30    飢渴：角色被動的減益把自己扣到死（只當作事件代號；V0.5 吸血鬼）
 *   31    利爪：吸血鬼多帶的專屬近戰武器（charOnly；V0.5.4）
 *   32    戟與盾：溫迪戈的專屬武器（charOnly；V0.6）——左鍵長戟、右鍵舉盾
 *
 * 時間單位：秒；距離單位：像素；角度單位：度（arc、spread）
 *
 * 近戰欄位：
 *   damage 傷害 | range 攻擊距離 | arc 揮擊扇形角度 | cooldown 兩次攻擊的間隔
 *   windup 出手到判定開始 | active 判定持續時間 | knockback 擊退初速 | stun 命中後暈眩秒數
 *   chain  連段：每一段可以調整 kb（擊退倍率）、stun（額外暈眩）、arc（額外角度）、lunge（往前踏的距離）、
 *          fin（終結技，命中時有較強的頓幀）。傷害不變，只改手感。
 * 槍械欄位：
 *   damage 單發（霰彈為單顆彈丸）| cooldown 射擊間隔 | mag 彈匣 | reserve 備彈 | reload 裝填秒數
 *   bulletSpeed 子彈速度 | range 最大射程 | spread 靜止散布 | moveSpread 移動時額外散布
 *   bloom 連射時每發增加的散布 | bloomMax 上限 | kick 後座力（畫面震動與槍身後退的幅度）
 *   pellets 每次射出的彈丸數 | auto 是否全自動 | knockback 命中擊退
 * 盾牌（shield: true 的近戰武器）：passiveArc 只要拿在手上就有的減傷角度（0 = 沒有，要舉起來才擋）、braceArc 按住右鍵舉盾時擋住的角度、
 *   brace*  舉盾時各種傷害剩下的倍率（0 = 完全免疫）、braceMoveMult 舉盾時的移動速度倍率、braceKnockback 舉盾時受到的擊退倍率、
 *   guardBreakStun 舉盾硬吃破防技能時的暈眩秒數（0 = 不會被破防）
 * 近戰選用：leech 吸血——每造成 1 點傷害回復多少生命（0.15 = 造成的傷害的 15%；零頭會留著湊下一點）
 * 共通：crit 暴擊率（沒寫就用 CFG.CRIT_CHANCE）| moveMult 持有時的移動速度倍率
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./characters.js'));
  else {
    root.PA = root.PA || {};
    var m = factory(root.PA.CHARACTERS);
    root.PA.weaponConfig = m.weaponConfig;
    root.PA.WEAPONS = m.WEAPONS; root.PA.SKILL = m.SKILL; root.PA.SKILLS = m.SKILLS;
    root.PA.THROWABLES = m.THROWABLES; root.PA.EQUIPMENT = m.EQUIPMENT; root.PA.LOADOUT = m.LOADOUT;
    root.PA.moveMods = m.moveMods; root.PA.Loadout = m.Loadout;
    root.PA.ACT = m.ACT; root.PA.SKILL_BY_CODE = m.SKILL_BY_CODE; root.PA.skillsFor = m.skillsFor; root.PA.execAt = m.execAt;
  }
})(typeof self !== 'undefined' ? self : this, function (CHARS) {
  'use strict';

  var WEAPONS = [
    // ------------------------------------------------------------ V0.1 近戰（0~4）
    {
      id: 'bat', name: '球棍', type: 'melee', key: 1, trait: '擊退',
      damage: 30, range: 21, arc: 110, cooldown: 0.50, windup: 0.13, active: 0.10,
      knockback: 240, stun: 0.15, moveMult: 0.97, swingMoveMult: 0.6,
      chain: [{}, {}, { kb: 1.5, stun: 0.15, lunge: 5, fin: true }]
    },
    {
      id: 'katana', name: '武士刀', type: 'melee', key: 2, trait: '快速揮砍',
      damage: 35, range: 27, arc: 120, cooldown: 0.40, windup: 0.07, active: 0.08,
      knockback: 70, stun: 0, moveMult: 0.96, swingMoveMult: 0.7,
      chain: [{}, {}, { arc: 40, lunge: 9, kb: 1.6, fin: true }]
    },
    {
      id: 'dagger', name: '匕首', type: 'melee', key: 3, trait: '高攻速', crit: 0.12, skills: ['flay'],
      damage: 20, range: 15, arc: 70, cooldown: 0.14, windup: 0.04, active: 0.06,
      knockback: 25, stun: 0, moveMult: 1.0, swingMoveMult: 1.0,
      chain: [{}, {}, {}, { lunge: 10, kb: 3, fin: true }]
    },
    {
      id: 'machete', name: '砍刀', type: 'melee', key: 4, trait: '高單次傷害',
      damage: 45, range: 21, arc: 100, cooldown: 0.80, windup: 0.20, active: 0.10,
      knockback: 130, stun: 0.1, moveMult: 0.95, swingMoveMult: 0.55,
      chain: [{}, { kb: 1.5, lunge: 6, fin: true }]
    },
    {
      id: 'shield', name: '防暴盾', type: 'melee', key: 5, shield: true, trait: '防禦及盾擊',
      damage: 15, range: 17, arc: 80, cooldown: 0.70, windup: 0.10, active: 0.10,
      knockback: 210, stun: 0.25, moveMult: 0.72, swingMoveMult: 0.6,
      // 被動：只要拿在手上，正面 passiveArc 度內的傷害會被削減
      passiveArc: 120, passiveBullet: 0.35, passiveMelee: 0.6,
      // 舉盾（按住右鍵）：正面 braceArc 度內大幅減傷，但移動很慢、不能衝刺也不能攻擊
      braceArc: 140, braceBullet: 0.0, braceSniper: 0.3, braceMelee: 0.3, braceSkill: 0.6,
      braceMoveMult: 0.45, braceKnockback: 0.3,
      guardBreakStun: 0.8     // 舉盾硬吃重擊技能（全員——處刑！）會被破防，暈眩較久
    },
    // ------------------------------------------------------------ V0.1 槍械（5~8）
    {
      id: 'pistol', name: '手槍', type: 'gun', key: 6, auto: false, trait: '半自動',
      damage: 20, cooldown: 0.22, mag: 12, reserve: 48, reload: 1.1,
      bulletSpeed: 430, range: 330, spread: 2, moveSpread: 3, pellets: 1, moveMult: 1.0,
      bloom: 0.6, bloomMax: 3, kick: 2, knockback: 18
    },
    {
      id: 'rifle', name: '步槍', type: 'gun', key: 7, auto: true, trait: '全自動',
      damage: 15, cooldown: 0.10, mag: 30, reserve: 120, reload: 1.7,
      bulletSpeed: 500, range: 380, spread: 4, moveSpread: 4, pellets: 1, moveMult: 0.92,
      bloom: 0.35, bloomMax: 3, kick: 2, knockback: 18
    },
    {
      id: 'sniper', name: '狙擊步槍', type: 'gun', key: 8, auto: false, sniper: true, trait: '高傷害', skills: ['headshot'],
      damage: 85, cooldown: 1.4, mag: 5, reserve: 15, reload: 2.4,
      bulletSpeed: 950, range: 640, spread: 0.4, moveSpread: 7, pellets: 1, moveMult: 0.85,
      steadyMoveMult: 0.5,    // 按住右鍵穩定瞄準：移動時不再有額外散布，但走得很慢
      bloom: 0, bloomMax: 0, kick: 4, knockback: 90
    },
    {
      id: 'shotgun', name: '霰彈槍', type: 'gun', key: 9, auto: false, trait: '多彈丸',
      damage: 12, cooldown: 0.85, mag: 6, reserve: 24, reload: 2.0,
      bulletSpeed: 400, range: 170, spread: 16, moveSpread: 2, pellets: 8, moveMult: 0.92,
      falloffStart: 40, falloffEnd: 150, minDamage: 3,   // 距離越遠每顆彈丸越弱
      bloom: 0, bloomMax: 0, kick: 3.5, knockback: 14
    },
    // ------------------------------------------------------------ 9：V0.1 碎顱猛擊的代號。V0.3 把這個技能拿掉了，
    // 這一格只留著佔位，後面武器的編號才不會變（舊的戰績紀錄也還查得到名字）。
    { id: 'skull_crusher', name: '碎顱猛擊', type: 'retired' },
    // ------------------------------------------------------------ V0.2 近戰（10~13）
    {
      id: 'fists', name: '拳頭', type: 'melee', key: 0, fists: true, trait: '靠技能輸出',
      // V0.3：普通攻擊調弱（20 → 10），主要輸出改靠拳頭技能。技能傷害的基準另外放在 FIST_SKILL_BASE，不跟著變。
      skillPool: ['barrage', 'pound', 'rush', 'execute', 'dragon'], skillPick: 3,
      damage: 10, range: 14, arc: 80, cooldown: 0.22, windup: 0.05, active: 0.06,
      knockback: 45, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      chain: [{}, {}, {}, { kb: 3.2, lunge: 6, stun: 0.1, fin: true }]   // 左、右、左、右勾拳收尾
    },
    {
      id: 'fireaxe', name: '消防斧', type: 'melee', key: 0, trait: '重型近戰',
      damage: 45, range: 24, arc: 120, cooldown: 0.95, windup: 0.22, active: 0.10,
      knockback: 200, stun: 0.12, moveMult: 0.93, swingMoveMult: 0.5,
      chain: [{}, { stun: 0.15, kb: 1.3, fin: true }]
    },
    {
      id: 'hammer', name: '鐵鎚', type: 'melee', key: 0, trait: '重擊',
      damage: 50, range: 20, arc: 90, cooldown: 1.05, windup: 0.28, active: 0.10,
      knockback: 300, stun: 0.3, moveMult: 0.90, swingMoveMult: 0.45,
      chain: [{}, { kb: 1.4, fin: true }]
    },
    {
      id: 'polearm', name: '長柄武器', type: 'melee', key: 0, thrust: true, trait: '長攻擊距離',
      damage: 30, range: 38, arc: 36, cooldown: 0.60, windup: 0.14, active: 0.08,
      knockback: 110, stun: 0, moveMult: 0.94, swingMoveMult: 0.6,
      chain: [{}, {}, { arc: 84, kb: 1.5, fin: true }]                   // 刺、刺、橫掃
    },
    // ------------------------------------------------------------ V0.2 槍械（14~16）
    {
      id: 'smg', name: '衝鋒槍', type: 'gun', key: 0, auto: true, trait: '高射速',
      damage: 12, cooldown: 0.07, mag: 32, reserve: 128, reload: 1.5,
      bulletSpeed: 460, range: 250, spread: 5, moveSpread: 2, pellets: 1, moveMult: 0.98,
      bloom: 0.45, bloomMax: 5, kick: 1.5, knockback: 10
    },
    {
      id: 'lmg', name: '輕機槍', type: 'gun', key: 0, auto: true, trait: '持續火力',
      damage: 18, cooldown: 0.115, mag: 60, reserve: 120, reload: 3.4,
      bulletSpeed: 480, range: 420, spread: 5, moveSpread: 7, pellets: 1, moveMult: 0.78,
      bloom: 0.3, bloomMax: 4, kick: 2.5, knockback: 22
    },
    {
      id: 'revolver', name: '左輪手槍', type: 'gun', key: 0, auto: false, trait: '高單發傷害', crit: 0.10,
      damage: 40, cooldown: 0.50, mag: 6, reserve: 30, reload: 2.0,
      bulletSpeed: 520, range: 360, spread: 1.2, moveSpread: 5, pellets: 1, moveMult: 0.97,
      bloom: 2.5, bloomMax: 5, kick: 3.5, knockback: 45
    },
    // ------------------------------------------------------------ 17~22：技能與投擲物的事件代號
    { id: 'knuckle_barrage', name: '拳環暴揍', type: 'skill', skill: 'barrage' },
    { id: 'ground_pound', name: '痛扁在地', type: 'skill', skill: 'pound' },
    { id: 'overdrive_rush', name: '超速', type: 'skill', skill: 'rush' },
    { id: 'frag', name: '破片手榴彈', type: 'throw', throwable: 'frag' },
    { id: 'flash', name: '閃光彈', type: 'throw', throwable: 'flash' },
    { id: 'smoke', name: '煙霧彈', type: 'throw', throwable: 'smoke' },
    // ------------------------------------------------------------ 23~26：V0.3 新技能的事件代號（只能加在最後，前面的編號不能動）
    { id: 'execution_dive', name: '全員——處刑！', type: 'skill', skill: 'execute' },
    { id: 'dragon_fist', name: '炎龍貫拳', type: 'skill', skill: 'dragon' },
    { id: 'flay', name: '抽筋剝皮', type: 'skill', skill: 'flay' },
    { id: 'headshot', name: '瞄準眉心', type: 'skill', skill: 'headshot' },
    // ------------------------------------------------------------ 27：V0.4 角色專屬技能造成的傷害與擊殺（技能本身定義在 shared/characters.js）
    { id: 'char_skill', name: '角色技能', type: 'skill', skill: 'charskill' },
    // ------------------------------------------------------------ 28：角色專屬武器（charOnly = 哪個角色的；配置選不到、地上不會出現、別的角色拿不了）
    // 利刃：測試用角色「利刃」的長刀。數值是給測試用的，沒有考慮平衡。
    {
      id: 'blade', name: '利刃', type: 'melee', key: 0, charOnly: 'blade', trait: '測試角色專屬', crit: 0.15,
      damage: 60, range: 32, arc: 130, cooldown: 0.32, windup: 0.06, active: 0.08,
      knockback: 90, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      arcColor: '#e5484d',                                               // 刀光的顏色
      chain: [{}, {}, { arc: 50, lunge: 12, kb: 2, fin: true }]          // 兩刀橫斬，第三刀踏前大迴旋
    },
    // ------------------------------------------------------------ 29：角色死亡效果（黑霧）造成的傷害與擊殺（效果本身定義在 shared/characters.js 的 death）
    { id: 'death_fog', name: '黑霧', type: 'skill', skill: 'deathfog' },
    // ------------------------------------------------------------ 30：角色被動的減益（持續扣血）把自己扣到死（被動本身定義在 shared/characters.js 的 passive）
    { id: 'starvation', name: '飢渴', type: 'skill', skill: 'starve' },
    // ------------------------------------------------------------ 31：利爪（V0.5.4）——吸血鬼多帶的專屬近戰武器（角色資料的 extraWeapon）。
    // 傷害一般、出手快、打中會吸血。配置選不到、地上不會出現、別的角色拿不了。
    {
      id: 'claws', name: '利爪', type: 'melee', key: 0, charOnly: 'vampire', trait: '吸血鬼專屬・吸血',
      damage: 22, range: 18, arc: 100, cooldown: 0.20, windup: 0.05, active: 0.06,
      knockback: 40, stun: 0, moveMult: 1.0, swingMoveMult: 0.9,
      leech: 0.15,                                                       // 吸血：造成的傷害的 15% 變成自己的生命
      arcColor: '#e5484d',                                               // 爪痕的顏色
      chain: [{}, {}, {}, { lunge: 8, kb: 2.5, fin: true }]              // 左右連抓三下，第四下撲上去
    },
    // ------------------------------------------------------------ 32：戟與盾（V0.6）——溫迪戈的專屬武器（角色資料的 weapon：只能用這一把）。
    // 左鍵用長戟刺（攻擊距離比長柄武器還遠），右鍵舉盾：正面 180° 內免疫攻擊（比防暴盾的 140° 寬），但走得很慢、不能衝刺。
    // 長戟被「毀滅之戟」擲出去、還沒飛回來的期間不能攻擊，盾照樣可以舉。
    {
      id: 'halberd', name: '戟與盾', type: 'melee', key: 0, charOnly: 'wendigo', thrust: true, shield: true, trait: '溫迪戈專屬・長距離・舉盾',
      damage: 38, range: 50, arc: 30, cooldown: 0.75, windup: 0.18, active: 0.08,
      knockback: 160, stun: 0, moveMult: 1.0, swingMoveMult: 0.55,
      chain: [{}, {}, { arc: 80, kb: 1.6, fin: true }],                  // 刺、刺、橫掃
      // 盾：平常掛在手上沒有減傷（passiveArc 0），按住右鍵舉起來才擋。舉盾時正面 braceArc 度內的子彈、近戰、技能、爆炸全部免疫，抓取也抓不到。
      passiveArc: 0, passiveBullet: 1, passiveMelee: 1,
      braceArc: 180, braceBullet: 0, braceSniper: 0, braceMelee: 0, braceSkill: 0,
      braceMoveMult: 0.5, braceKnockback: 0,
      guardBreakStun: 0                                                  // 不會被破防
    }
  ];
  var WIDX = {};
  WEAPONS.forEach(function (w, i) { w.idx = i; WIDX[w.id] = i; });
  var FISTS = WIDX.fists;

  /*
   * 技能（V0.3）：技能跟著武器走，手上拿哪把武器就能用哪把的技能，按 Q / E / C 施放（V0.4 起第二欄從 F 改成 E；V 是角色專屬技能）。
   *   - 武器資料的 skills 是這把武器固定帶的技能（照順序放進 Q、E、C）；
   *     skillPool 是可以挑的技能清單（目前只有拳頭：5 個裡面在配置選 3 個）。
   *   - 冷卻記在玩家身上（每個技能各自計時），換武器、撿武器、丟武器都不會重置。
   *   - 每個技能的 code 是送給客戶端的代號（事件與快照裡的「動作」都用它），w 是擊殺訊息用的武器編號。
   *   - 拳頭技能（barrage、pound、rush）的傷害以 FIST_SKILL_BASE 為基準，不跟著拳頭普通攻擊的傷害變。
   */
  var FIST_SKILL_BASE = 20;   // V0.2 的拳頭傷害。拳環暴揍、痛扁在地、超速沿用 V0.2 的數值，就是以這個為基準。
  var SKILLS = {
    // 拳環暴揍：抓住正面一名敵人壓制 3 秒，每秒自動打一拳
    barrage: {
      id: 'barrage', code: 1, w: 17, name: '拳環暴揍', en: 'Knuckle Barrage', weapon: 'fists', grab: true,
      desc: '抓住正面一名敵人按倒 3 秒，每秒自動打一拳，每拳 20 傷害（共 3 次）。',
      cooldown: 10, whiffCooldown: 2,
      range: 22, arc: 100,    // 抓取判定：正面扇形
      duration: 3.0,          // 控制時間（伺服器計時）
      hitTimes: [1.0, 2.0, 3.0],
      damageMult: 1,          // 每次傷害 = FIST_SKILL_BASE × 這個倍率
      holdDist: 12            // 被壓制的人固定在施放者前方多遠
    },
    // 痛扁在地：按倒後自動連打四拳，最後一拳是重拳收尾
    pound: {
      id: 'pound', code: 2, w: 18, name: '痛扁在地', en: 'Ground Pound Combo', weapon: 'fists', grab: true,
      desc: '把正面一名敵人壓倒，自動連打 4 拳（3 拳加 1 記重拳收尾），每拳 20 傷害。',
      cooldown: 12, whiffCooldown: 2,
      range: 22, arc: 100,
      hitTimes: [0.40, 0.75, 1.10, 1.65],   // 第四下是重拳
      duration: 1.9,
      damageMult: 1,
      finisher: true,
      finisherKnockback: 200,
      holdDist: 11
    },
    // 超速：朝瞄準方向高速衝刺，撞到敵人造成 60 傷害
    rush: {
      id: 'rush', code: 3, w: 19, name: '超速', en: 'Overdrive Rush', weapon: 'fists', dash: true,
      desc: '朝瞄準方向高速衝刺，撞到第一名敵人造成 60 傷害並擊飛。沒撞到人不造成傷害。',
      cooldown: 8,
      speed: 440,             // 衝刺速度 px/s
      distance: 120,          // 最大衝刺距離
      hitRadius: 11,          // 撞擊判定半徑
      damageMult: 3,
      knockback: 340, stun: 0.25,
      recover: 0.15
    },
    // 全員——處刑！：按住蓄力（最多 5 秒），放開後超級跳躍到準心的圓圈處，落地大範圍傷害。
    // V0.4：不用蓄滿就能放開（威力照蓄力比例打折，見下面的 execAt）；蓄力中按右鍵取消。
    execute: {
      id: 'execute', code: 4, w: 23, name: '全員——處刑！', en: 'Execution Dive', weapon: 'fists', charge: true, hold: true, leap: true,
      desc: '按住蓄力（蓄滿要 5 秒），蓄力時看得更遠，準心的圓圈就是落點。放開就高高跳起砸向落點：蓄越久跳得越遠、圈越大、越痛，蓄滿最多 90 傷害、擊飛並暈眩。蓄力中按右鍵取消。',
      chargeTime: 5.0,        // 蓄滿需要的時間
      minCharge: 0.5,         // 至少蓄這麼久才跳得出去；更早放開 = 取消
      maxHold: 3.0,           // 蓄滿後最多再撐這麼久，超過會自動跳
      cancelCooldown: 2,      // 取消（按右鍵、太早放開、被打暈）後的短冷卻
      cooldown: 20,           // 蓄滿跳出去的冷卻
      cooldownMin: 8,         // 剛過 minCharge 就放開的冷卻；中間照蓄力比例
      powerMin: 0.3,          // 剛過 minCharge 就放開時，傷害與擊退剩下的比例（蓄滿 = 1）
      chargeMoveMult: 0.45,
      viewZoom: 1.5,          // 蓄力時畫面拉遠到幾倍（越蓄越遠）
      rangeMin: 30, rangeMax: 210,   // 落點離自己的最近、最遠距離（蓄滿時）
      rangeEarly: 70,                // 沒蓄力時最遠只能跳這麼遠；越蓄越遠，蓄滿到 rangeMax
      airMin: 0.45, airMax: 0.7,     // 滯空時間（跳得越遠越久）。滯空時打不到也抓不到。
      radius: 64, fullRadius: 22,    // 蓄滿時的落地傷害範圍；fullRadius 以內吃滿傷害，往外遞減
      radiusMin: 30,                 // 沒蓄力時的傷害範圍；越蓄越大
      damageMax: 90, damageMin: 40,  // 蓄滿時圓心與邊緣的傷害
      knockback: 420, stun: 0.7,
      recover: 0.5            // 落地後的硬直
    },
    // 炎龍貫拳：蓄力直拳，整條直線上的敵人都會被打穿
    dragon: {
      id: 'dragon', code: 5, w: 24, name: '炎龍貫拳', en: 'Flame Dragon Fist', weapon: 'fists', charge: true, hold: true, dash: true, pierce: true,
      desc: '按住蓄力（最多 1.2 秒），放開後帶著火焰往前直衝一拳，貫穿路上所有敵人。蓄越久衝越遠、越痛（40～80 傷害）。',
      chargeTime: 1.2,        // 蓄滿需要的時間
      minCharge: 0.3,         // 至少蓄這麼久才打得出去
      maxHold: 2.0,
      cancelCooldown: 1,
      cooldown: 9,
      chargeMoveMult: 0.5,
      speed: 560,
      distanceMin: 60, distanceMax: 130,
      hitRadius: 13,
      damageMin: 40, damageMax: 80,
      knockback: 380, stun: 0.3,
      recover: 0.3
    },
    // 抽筋剝皮（匕首）：蓄力 2 秒後抓住身邊的對手處刑
    flay: {
      id: 'flay', code: 6, w: 25, name: '抽筋剝皮', en: 'Flay', weapon: 'dagger', charge: true, hold: true, grab: true,
      desc: '按住蓄力 2 秒，蓄滿時抓住正面貼身的對手做處刑動作，三刀共 80 傷害。蓄滿後沒有人在身邊可以繼續按住等人靠近。',
      chargeTime: 2.0,
      minCharge: 2.0,
      maxHold: 2.5,           // 蓄滿後最多再按住這麼久
      cancelCooldown: 1.5,
      cooldown: 14, whiffCooldown: 4,
      chargeMoveMult: 0.75,
      range: 20, arc: 120,
      hitTimes: [0.35, 0.7, 1.2],
      damages: [15, 15, 50],  // 每一下的固定傷害（共 80）
      duration: 1.35,
      finisher: true,
      finisherKnockback: 160,
      holdDist: 11
    },
    // 瞄準眉心（狙擊步槍）：開啟後看得更遠、出現對手也看得到的瞄準雷射，期間命中必定暴擊
    headshot: {
      id: 'headshot', code: 7, w: 26, name: '瞄準眉心', en: 'Dead Center', weapon: 'sniper', toggle: true,
      desc: '開啟 5 秒：畫面拉遠、槍口射出一道對手也看得到的雷射。這段時間用狙擊步槍射中的每一發都必定暴擊。再按一次提早關閉。',
      duration: 5,
      cooldown: 12,           // 從技能結束開始算
      moveMult: 0.6,
      viewZoom: 1.35
    }
  };
  var SKILL_IDS = ['barrage', 'pound', 'rush', 'execute', 'dragon', 'flay', 'headshot'];

  /*
   * 全員——處刑！在蓄力比例 k（0 = 剛開始、1 = 蓄滿）放開時的實際數值。伺服器判定、畫面上的落點圓圈、
   * 觸控的落點距離、電腦對手都用這一個函式，數字才會一致。
   *   full        是否蓄滿（蓄滿才會破防）
   *   range       這時候最遠能跳多遠
   *   radius / fullRadius   傷害範圍 / 吃滿傷害的範圍
   *   damageMax / damageMin 圓心 / 邊緣的傷害
   *   knockback / stun / cooldown
   */
  function execAt(k) {
    var c = SKILLS.execute;
    k = k >= 1 ? 1 : (k > 0 ? k : 0);
    var s = c.powerMin + (1 - c.powerMin) * k;
    return {
      k: k, full: k >= 1, power: s,
      range: c.rangeEarly + (c.rangeMax - c.rangeEarly) * k,
      radius: c.radiusMin + (c.radius - c.radiusMin) * k,
      fullRadius: c.fullRadius * (0.6 + 0.4 * k),
      damageMax: c.damageMax * s, damageMin: c.damageMin * s,
      knockback: c.knockback * s, stun: c.stun * (0.4 + 0.6 * k),
      cooldown: c.cooldownMin + (c.cooldown - c.cooldownMin) * k
    };
  }
  var SKILL_BY_CODE = {};
  SKILL_IDS.forEach(function (id) { SKILL_BY_CODE[SKILLS[id].code] = SKILLS[id]; });
  var SKILL = null;           // V0.1 的碎顱猛擊已經拿掉；名稱留著，舊程式讀到的是 null

  /*
   * 玩家「正在做什麼」的代號（快照每位玩家那一列的第 8 個數字，0 = 沒事）。
   * 畫面要靠它知道對方在蓄哪一招、是不是在空中、有沒有開瞄準雷射；移動速度的預測也用它。
   */
  var ACT = {
    NONE: 0,
    CHARGE_EXECUTE: 1, CHARGE_DRAGON: 2, CHARGE_FLAY: 3,
    CHAR_HOLD: 12,     // 按住角色專屬技能瞄準中（kind: 'collapse'）
    CHAR_CAST: 13,     // 角色專屬技能持續施放中（kind: 'bloodnight'：可以移動，不能攻擊）
    CHAR_WIND: 15,     // 角色專屬技能蓄力中、時間到自動放出去（kind: 'hurl'：毀滅之戟舉起長戟的那 1 秒）
    BAT: 14,           // 角色的飛行（紅翼蝠王）：飛行途中位置由伺服器決定，打不到也抓不到
    AIR: 4,            // 全員——處刑！的滯空
    DRAGON: 5,         // 炎龍貫拳衝出去
    FOCUS: 6,          // 瞄準眉心開啟中
    RUSH: 7, BARRAGE: 8, POUND: 9, FLAY: 10,
    LAND: 11           // 全員——處刑！落地硬直
  };
  var CHARGE_ACT = { execute: ACT.CHARGE_EXECUTE, dragon: ACT.CHARGE_DRAGON, flay: ACT.CHARGE_FLAY };
  var ACT_CHARGE = {}; ACT_CHARGE[ACT.CHARGE_EXECUTE] = SKILLS.execute; ACT_CHARGE[ACT.CHARGE_DRAGON] = SKILLS.dragon; ACT_CHARGE[ACT.CHARGE_FLAY] = SKILLS.flay;

  var FIST_POOL = WEAPONS[FISTS].skillPool;
  var FIST_DEFAULT = ['barrage', 'rush', 'dragon'];      // 沒選過的人預設帶這三個

  /*
   * 把任何輸入整理成合法的「拳頭技能三選」：一定剛好 3 個、不重複、都在拳頭的技能清單裡。
   * 舊配置的轉換也在這裡：已經拿掉的技能（碎顱猛擊）和空欄會換成還沒選到的拳頭技能，其餘的位置不動。
   */
  function fistPicks(raw) {
    var out = [null, null, null], seen = {}, i, j;
    if (Array.isArray(raw)) {
      for (i = 0; i < 3; i++) {
        var k = raw[i];
        if (typeof k === 'string' && FIST_POOL.indexOf(k) >= 0 && !seen[k]) { out[i] = k; seen[k] = 1; }
      }
    }
    var fill = FIST_DEFAULT.concat(FIST_POOL);
    for (i = 0; i < 3; i++) {
      if (out[i]) continue;
      for (j = 0; j < fill.length; j++) if (!seen[fill[j]]) { out[i] = fill[j]; seen[fill[j]] = 1; break; }
    }
    return out;
  }

  var NO_SKILLS = [null, null, null];
  /*
   * 手上這把武器現在的技能列 [Q, E, C]（沒有技能的位置是 null）。伺服器與瀏覽器共用。
   *   wIdx   武器編號
   *   fistK  這位玩家為拳頭選的三個技能
   */
  function skillsFor(wIdx, fistK) {
    var w = WEAPONS[wIdx];
    if (!w) return NO_SKILLS;
    if (w.skillPool) return fistK && fistK.length === 3 ? fistK : fistPicks(fistK);
    if (w.skills) return [w.skills[0] || null, w.skills[1] || null, w.skills[2] || null];
    return NO_SKILLS;
  }

  // 投擲物：都有攜帶數量上限與投擲冷卻
  var THROWABLES = {
    frag: {
      id: 'frag', w: 20, code: 1, name: '破片手榴彈', desc: '丟出後 1.6 秒爆炸，範圍傷害隨距離衰減，牆與掩體擋得住。',
      count: 2, cooldown: 1.0, speed: 250, drag: 2.2, fuse: 1.6,
      radius: 62, damageMax: 80, damageMin: 15, fullRadius: 12, knockback: 260, stun: 0.15
    },
    flash: {
      id: 'flash', w: 21, code: 2, name: '閃光彈', desc: '丟出後 1.2 秒引爆，看得到它的人短暫失去大部分視覺資訊，但仍然可以操作。',
      count: 2, cooldown: 1.0, speed: 270, drag: 2.2, fuse: 1.2,
      radius: 150, blindMax: 2.6, blindMin: 0.6, backFactor: 0.4, hideDist: 46
    },
    smoke: {
      id: 'smoke', w: 22, code: 3, name: '煙霧彈', desc: '丟出後 1 秒散出一團煙霧，持續 9 秒，擋住視線，不造成傷害。',
      count: 2, cooldown: 1.0, speed: 230, drag: 2.4, fuse: 1.0,
      radius: 46, duration: 9, revealDist: 26
    }
  };
  var THROW_IDS = ['frag', 'flash', 'smoke'];

  /*
   * 裝備：頭部、身體、特殊各一格。每一件都有代價或只在特定情況有用，
   * 所有玩家可選的清單完全相同，沒有任何付費或解鎖才能用的戰鬥加成。
   */
  var EQUIPMENT = {
    helmet: { id: 'helmet', slot: 'h', name: '普通頭盔', desc: '被暴擊時多受的傷害減半。', critTaken: 0.5 },
    tac_helmet: { id: 'tac_helmet', slot: 'h', name: '戰術頭盔', desc: '閃光彈的致盲時間減少 55%。', flashMult: 0.45 },
    light_vest: { id: 'light_vest', slot: 'b', name: '輕型防彈背心', desc: '護甲 30：受到的傷害有一半先由護甲吸收。不影響移動。', armor: 30, absorb: 0.5 },
    heavy_vest: { id: 'heavy_vest', slot: 'b', name: '重型防彈背心', desc: '護甲 60，但移動速度降低 8%。', armor: 60, absorb: 0.5, moveMult: 0.92 },
    ammo_rig: { id: 'ammo_rig', slot: 'x', name: '彈藥攜行裝備', desc: '備彈多 50%，投擲物多帶 1 顆。', reserveMult: 1.5, throwBonus: 1 },
    mobility: { id: 'mobility', slot: 'x', name: '移動輔助裝備', desc: '衝刺消耗的體力少 30%，體力回復快 25%。', drainMult: 0.7, regenMult: 1.25 }
  };
  var EQUIP_SLOTS = { h: '頭部', b: '身體', x: '特殊' };

  // 整體戰鬥規則（暴擊、連擊等基礎值在 shared/config.js）
  var LOADOUT = {
    skillSlots: 3,           // 拳頭技能要選幾個
    presetMax: 6,            // 每位玩家最多存幾組預設配置
    presetNameMax: 12,
    // 沒有任何配置的玩家（包含 V0.1 的舊玩家）自動套用這一組
    defaults: { p: 'pistol', s: 'fists', k: FIST_DEFAULT.slice(), t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, c: CHARS.defaultId },
    // 內建的三組範例（規格 7.2）
    examples: [
      { name: '鐵拳', loadout: { p: 'pistol', s: 'fists', k: ['barrage', 'pound', 'rush'], t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, c: CHARS.defaultId } },
      { name: '獵手', loadout: { p: 'sniper', s: 'dagger', k: ['execute', 'dragon', 'rush'], t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'ammo_rig' }, c: CHARS.defaultId } },
      { name: '堡壘', loadout: { p: 'lmg', s: 'shield', k: FIST_DEFAULT.slice(), t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'ammo_rig' }, c: CHARS.defaultId } }
    ]
  };

  // ---------------------------------------------------------------- Loadout 檢查（伺服器是唯一的裁判，瀏覽器用同一份函式預覽）
  function isGun(id) { var w = WEAPONS[WIDX[id]]; return !!w && w.type === 'gun'; }
  function isMelee(id) { var w = WEAPONS[WIDX[id]]; return !!w && w.type === 'melee' && !w.charOnly; }      // 角色專屬武器不能放進配置
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /*
   * 把任何輸入整理成合法的配置：欄位不合法就換成預設值，絕對不會超出欄位限制。
   * 回傳 { p, s, k:[3], t, e:{h,b,x}, c }，全部用字串 id（或 null 代表空欄）。
   * k 在 V0.3 是「為拳頭選的三個技能」（一定剛好 3 個）；舊版存下來的配置會在這裡自動轉換。
   * c 是角色（V0.4）：舊配置沒有這一欄、或寫的角色已經不存在，就自動套用預設角色。
   * opts.testChars：測試用角色（characters.js 的 test: true）算不算合法。不給 = 看 CHARS 的總開關；
   *   伺服器在「加入房間」時明確傳 true / false（看這個人有沒有測試權限），存檔時傳 true（存著沒關係，進場時才把關）。
   */
  function normalize(raw, opts) {
    var tc = opts && opts.testChars !== undefined ? !!opts.testChars : undefined;
    var d = LOADOUT.defaults, out = { p: d.p, s: d.s, k: d.k.slice(), t: null, e: { h: null, b: null, x: null }, c: CHARS.defaultId };
    if (!raw || typeof raw !== 'object') { out = clone(d); return out; }
    if (typeof raw.p === 'string' && isGun(raw.p)) out.p = raw.p;
    if (typeof raw.s === 'string' && isMelee(raw.s)) out.s = raw.s;
    out.k = fistPicks(raw.k);
    if (typeof raw.t === 'string' && THROWABLES.hasOwnProperty(raw.t)) out.t = raw.t;
    else if (raw.t === undefined) out.t = d.t;
    var e = raw.e && typeof raw.e === 'object' ? raw.e : null;
    if (e) {
      ['h', 'b', 'x'].forEach(function (slot) {
        var id = e[slot];
        if (typeof id === 'string' && EQUIPMENT.hasOwnProperty(id) && EQUIPMENT[id].slot === slot) out.e[slot] = id;
      });
    } else if (raw.e === undefined) out.e = clone(d.e);
    if (CHARS.allowed(raw.c, tc)) out.c = raw.c;
    return out;
  }
  // 嚴格檢查：完全合法才回傳 true（給測試與除錯用）
  function valid(raw) {
    if (!raw || typeof raw !== 'object') return false;
    try { return JSON.stringify(normalize(raw)) === JSON.stringify({ p: raw.p, s: raw.s, k: [raw.k[0] || null, raw.k[1] || null, raw.k[2] || null], t: raw.t || null, e: { h: (raw.e && raw.e.h) || null, b: (raw.e && raw.e.b) || null, x: (raw.e && raw.e.x) || null }, c: raw.c }); }
    catch (err) { return false; }
  }
  // 把裝備效果和角色數值合併成一組倍率（沒有配置的玩家 = 預設角色、沒有裝備）
  function equipMods(lo) {
    var cm = CHARS.mods(lo && lo.c);
    var m = { armor: 0, absorb: 0, moveMult: cm.moveMult, critTaken: 1, flashMult: 1, reserveMult: 1, throwBonus: 0, drainMult: cm.drainMult, regenMult: cm.regenMult, maxHp: cm.maxHp, stMax: cm.stMax };
    if (!lo || !lo.e) return m;
    ['h', 'b', 'x'].forEach(function (slot) {
      var q = EQUIPMENT[lo.e[slot]]; if (!q) return;
      if (q.armor) { m.armor = q.armor; m.absorb = q.absorb; }
      if (q.moveMult) m.moveMult *= q.moveMult;
      if (q.critTaken !== undefined) m.critTaken = q.critTaken;
      if (q.flashMult !== undefined) m.flashMult = q.flashMult;
      if (q.reserveMult) m.reserveMult = q.reserveMult;
      if (q.throwBonus) m.throwBonus = q.throwBonus;
      if (q.drainMult) m.drainMult *= q.drainMult;
      if (q.regenMult) m.regenMult *= q.regenMult;
    });
    return m;
  }
  var Loadout = { normalize: normalize, valid: valid, equipMods: equipMods, isGun: isGun, isMelee: isMelee, fistPicks: fistPicks };

  /*
   * 目前狀態下的移動速度倍率與能否衝刺。伺服器與客戶端預測共用這個函式。
   *   s: { blocking, steady, swinging, act(正在做的動作代號，見 ACT), stunned,
   *        frozen(被壓制、壓制別人或衝刺中，移動由伺服器決定), flinch(受擊硬直時的速度倍率，0 = 沒有),
   *        eqMove(裝備 × 角色 × 角色技能強化 × 角色被動 × 寒氣的速度倍率), holdMove(按住角色技能瞄準、持續施放、或蓄力時的速度倍率) }
   */
  function moveMods(wIdx, s) {
    var w = WEAPONS[wIdx], m = w.moveMult, sprint = true;
    if (s.stunned || s.frozen) return { mult: 0, canSprint: false };
    if (w.shield && s.blocking) { m = w.braceMoveMult; sprint = false; }
    if (w.sniper && s.steady) { m = w.steadyMoveMult; sprint = false; }
    if (s.swinging && w.type === 'melee') { m *= w.swingMoveMult; if (w.swingMoveMult < 1) sprint = false; }
    if (s.act) {
      if (s.act === ACT.AIR || s.act === ACT.LAND || s.act === ACT.BAT) return { mult: 0, canSprint: false };
      if (ACT_CHARGE[s.act]) { m *= ACT_CHARGE[s.act].chargeMoveMult; sprint = false; }
      else if (s.act === ACT.FOCUS) { m *= SKILLS.headshot.moveMult; sprint = false; }
      else if (s.act === ACT.CHAR_HOLD) { m *= s.holdMove || 1; sprint = false; }      // 按住角色技能瞄準：倍率是角色技能的 holdMoveMult
      else if (s.act === ACT.CHAR_CAST) m *= s.holdMove || 1;                           // 持續施放角色技能（永恆血夜）：倍率是角色技能的 moveMult，照樣可以衝刺
      else if (s.act === ACT.CHAR_WIND) { m *= s.holdMove || 1; sprint = false; }       // 角色技能蓄力中（毀滅之戟）：倍率是角色技能的 chargeMoveMult
    }
    if (s.flinch) { m *= s.flinch; sprint = false; }      // s.flinch 傳 CFG.FLINCH_MULT
    if (s.eqMove) m *= s.eqMove;
    return { mult: m, canSprint: sprint };
  }

  var weaponConfig = {
    weapons: WEAPONS, index: WIDX, fists: FISTS,
    skills: SKILLS, skillIds: SKILL_IDS, skillByCode: SKILL_BY_CODE, fistSkillBase: FIST_SKILL_BASE,
    fistPool: FIST_POOL, fistDefault: FIST_DEFAULT, act: ACT, chargeAct: CHARGE_ACT, charSkillW: WIDX.char_skill, deathFogW: WIDX.death_fog, starveW: WIDX.starvation,
    throwables: THROWABLES, throwIds: THROW_IDS,
    equipment: EQUIPMENT, equipSlots: EQUIP_SLOTS,
    loadout: LOADOUT
  };

  return {
    weaponConfig: weaponConfig,
    WEAPONS: WEAPONS, SKILL: SKILL, SKILLS: SKILLS, THROWABLES: THROWABLES, EQUIPMENT: EQUIPMENT, LOADOUT: LOADOUT,
    ACT: ACT, SKILL_BY_CODE: SKILL_BY_CODE, FIST_SKILL_BASE: FIST_SKILL_BASE,
    moveMods: moveMods, skillsFor: skillsFor, execAt: execAt, Loadout: Loadout, CHARACTERS: CHARS
  };
});
