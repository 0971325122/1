/*
 * PIXEL ARENA - weaponConfig：武器、技能、投擲物、裝備與 Loadout 規則（伺服器與瀏覽器共用）
 *
 * 所有戰鬥數值都集中在這個檔案，要調平衡只改這裡。
 * 伺服器用它判定，瀏覽器只拿它來顯示與預測移動速度。
 *
 * 索引（事件與快照裡的武器代號）：
 *   0~8   V0.1 的九把武器（順序不變）
 *   9     碎顱猛擊（技能，沿用 V0.1 的代號）
 *   10~16 V0.2 新武器：拳頭、消防斧、鐵鎚、長柄武器、衝鋒槍、輕機槍、左輪手槍
 *   17~19 拳頭技能：拳環暴揍、痛扁在地、超速（只當作事件代號，不能拿在手上）
 *   20~22 投擲物：破片手榴彈、閃光彈、煙霧彈（只當作事件代號）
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
 * 共通：crit 暴擊率（沒寫就用 CFG.CRIT_CHANCE）| moveMult 持有時的移動速度倍率
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.PA = root.PA || {};
    var m = factory();
    root.PA.weaponConfig = m.weaponConfig;
    root.PA.WEAPONS = m.WEAPONS; root.PA.SKILL = m.SKILL; root.PA.SKILLS = m.SKILLS;
    root.PA.THROWABLES = m.THROWABLES; root.PA.EQUIPMENT = m.EQUIPMENT; root.PA.LOADOUT = m.LOADOUT;
    root.PA.moveMods = m.moveMods; root.PA.Loadout = m.Loadout;
  }
})(typeof self !== 'undefined' ? self : this, function () {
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
      id: 'dagger', name: '匕首', type: 'melee', key: 3, trait: '高攻速', crit: 0.12,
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
      guardBreakStun: 0.8     // 舉盾硬吃碎顱猛擊會被破防，暈眩較久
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
      id: 'sniper', name: '狙擊步槍', type: 'gun', key: 8, auto: false, sniper: true, trait: '高傷害',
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
    // ------------------------------------------------------------ 9：碎顱猛擊的代號（數值在 SKILLS.skull）
    { id: 'skull_crusher', name: '碎顱猛擊', type: 'skill', skill: 'skull' },
    // ------------------------------------------------------------ V0.2 近戰（10~13）
    {
      id: 'fists', name: '拳頭', type: 'melee', key: 0, fists: true, trait: '快速連續攻擊',
      damage: 20, range: 14, arc: 80, cooldown: 0.22, windup: 0.05, active: 0.06,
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
    { id: 'smoke', name: '煙霧彈', type: 'throw', throwable: 'smoke' }
  ];
  var WIDX = {};
  WEAPONS.forEach(function (w, i) { w.idx = i; WIDX[w.id] = i; });
  var FISTS = WIDX.fists;

  /*
   * 技能。每個技能可以各自裝進三個技能欄之一，冷卻各自獨立。
   * 拳頭技能（barrage、pound、rush）的傷害以「拳頭普通攻擊傷害」為基準，改拳頭傷害就會一起變。
   */
  var SKILLS = {
    // 碎顱猛擊（V0.1 原樣保留）：按住蓄力、放開揮擊
    skull: {
      id: 'skull', w: 9, name: '碎顱猛擊', en: 'Skull Crusher', hold: true,
      desc: '按住蓄力、放開揮出大鎚，近距離 90 傷害並擊飛。揮空一樣進入冷卻。',
      chargeTime: 0.8,        // 至少要蓄力這麼久才打得出去
      maxHold: 3.0,           // 蓄滿後最多再撐這麼久，超過會自動揮出
      windup: 0.20,           // 放開後到判定開始（這段時間方向鎖定）
      active: 0.10,           // 判定持續時間
      recover: 0.35,          // 揮完後的硬直
      range: 26, arc: 90, damage: 90,
      knockback: 380, stun: 0.6,
      lunge: 150,             // 揮擊瞬間往前衝的初速
      cooldown: 8,            // 完整冷卻（揮空也一樣）
      cancelCooldown: 1.5,    // 還沒蓄滿就放開的短冷卻
      chargeMoveMult: 0.55, windupMoveMult: 0.25
    },
    // 拳環暴揍：抓住正面一名敵人壓制 3 秒，每秒自動打一拳
    barrage: {
      id: 'barrage', w: 17, name: '拳環暴揍', en: 'Knuckle Barrage', fist: true, grab: true,
      desc: '抓住正面一名敵人按倒 3 秒，每秒自動打出一次拳頭傷害（共 3 次）。',
      cooldown: 10, whiffCooldown: 2,
      range: 22, arc: 100,    // 抓取判定：正面扇形
      duration: 3.0,          // 控制時間（伺服器計時）
      hitTimes: [1.0, 2.0, 3.0],
      damageMult: 1,          // 每次傷害 = 拳頭傷害 × 這個倍率
      holdDist: 12            // 被壓制的人固定在施放者前方多遠
    },
    // 痛扁在地：按倒後自動連打四拳，最後一拳是重拳收尾
    pound: {
      id: 'pound', w: 18, name: '痛扁在地', en: 'Ground Pound Combo', fist: true, grab: true,
      desc: '把正面一名敵人壓倒，自動連打 4 拳（3 拳加 1 記重拳收尾），每拳都是拳頭傷害。',
      cooldown: 12, whiffCooldown: 2,
      range: 22, arc: 100,
      hitTimes: [0.40, 0.75, 1.10, 1.65],   // 第四下是重拳
      duration: 1.9,
      damageMult: 1,
      finisherKnockback: 200,
      holdDist: 11
    },
    // 超速：朝瞄準方向高速衝刺，撞到敵人造成拳頭傷害的三倍
    rush: {
      id: 'rush', w: 19, name: '超速', en: 'Overdrive Rush', fist: true,
      desc: '朝瞄準方向高速衝刺，撞到第一名敵人造成 300% 拳頭傷害並擊飛。沒撞到人不造成傷害。',
      cooldown: 8,
      speed: 440,             // 衝刺速度 px/s
      distance: 120,          // 最大衝刺距離
      hitRadius: 11,          // 撞擊判定半徑
      damageMult: 3,
      knockback: 340, stun: 0.25,
      recover: 0.15
    }
  };
  var SKILL = SKILLS.skull;   // V0.1 的名稱，保留給舊程式用
  var SKILL_IDS = ['skull', 'barrage', 'pound', 'rush'];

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
    skillSlots: 3,
    presetMax: 6,            // 每位玩家最多存幾組預設配置
    presetNameMax: 12,
    // 沒有任何配置的玩家（包含 V0.1 的舊玩家）自動套用這一組
    defaults: { p: 'pistol', s: 'fists', k: ['skull', 'barrage', 'rush'], t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } },
    // 內建的三組範例（規格 7.2）
    examples: [
      { name: '鐵拳', loadout: { p: 'pistol', s: 'fists', k: ['barrage', 'pound', 'rush'], t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '獵手', loadout: { p: 'sniper', s: 'dagger', k: ['skull', null, null], t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'ammo_rig' } } },
      { name: '堡壘', loadout: { p: 'lmg', s: 'shield', k: [null, null, null], t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'ammo_rig' } } }
    ]
  };

  // ---------------------------------------------------------------- Loadout 檢查（伺服器是唯一的裁判，瀏覽器用同一份函式預覽）
  function isGun(id) { var w = WEAPONS[WIDX[id]]; return !!w && w.type === 'gun'; }
  function isMelee(id) { var w = WEAPONS[WIDX[id]]; return !!w && w.type === 'melee'; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /*
   * 把任何輸入整理成合法的配置：欄位不合法就換成預設值，絕對不會超出欄位限制。
   * 回傳 { p, s, k:[3], t, e:{h,b,x} }，全部用字串 id（或 null 代表空欄）。
   */
  function normalize(raw) {
    var d = LOADOUT.defaults, out = { p: d.p, s: d.s, k: [null, null, null], t: null, e: { h: null, b: null, x: null } };
    if (!raw || typeof raw !== 'object') { out = clone(d); return out; }
    if (typeof raw.p === 'string' && isGun(raw.p)) out.p = raw.p;
    if (typeof raw.s === 'string' && isMelee(raw.s)) out.s = raw.s;
    var seen = {}, i;
    if (Array.isArray(raw.k)) {
      for (i = 0; i < LOADOUT.skillSlots; i++) {
        var k = raw.k[i];
        if (typeof k === 'string' && SKILLS.hasOwnProperty(k) && !seen[k]) { out.k[i] = k; seen[k] = 1; }
      }
    } else out.k = d.k.slice();
    if (typeof raw.t === 'string' && THROWABLES.hasOwnProperty(raw.t)) out.t = raw.t;
    else if (raw.t === undefined) out.t = d.t;
    var e = raw.e && typeof raw.e === 'object' ? raw.e : null;
    if (e) {
      ['h', 'b', 'x'].forEach(function (slot) {
        var id = e[slot];
        if (typeof id === 'string' && EQUIPMENT.hasOwnProperty(id) && EQUIPMENT[id].slot === slot) out.e[slot] = id;
      });
    } else if (raw.e === undefined) out.e = clone(d.e);
    return out;
  }
  // 嚴格檢查：完全合法才回傳 true（給測試與除錯用）
  function valid(raw) {
    if (!raw || typeof raw !== 'object') return false;
    try { return JSON.stringify(normalize(raw)) === JSON.stringify({ p: raw.p, s: raw.s, k: [raw.k[0] || null, raw.k[1] || null, raw.k[2] || null], t: raw.t || null, e: { h: (raw.e && raw.e.h) || null, b: (raw.e && raw.e.b) || null, x: (raw.e && raw.e.x) || null } }); }
    catch (err) { return false; }
  }
  // 把裝備效果合併成一組倍率
  function equipMods(lo) {
    var m = { armor: 0, absorb: 0, moveMult: 1, critTaken: 1, flashMult: 1, reserveMult: 1, throwBonus: 0, drainMult: 1, regenMult: 1 };
    if (!lo || !lo.e) return m;
    ['h', 'b', 'x'].forEach(function (slot) {
      var q = EQUIPMENT[lo.e[slot]]; if (!q) return;
      if (q.armor) { m.armor = q.armor; m.absorb = q.absorb; }
      if (q.moveMult) m.moveMult *= q.moveMult;
      if (q.critTaken !== undefined) m.critTaken = q.critTaken;
      if (q.flashMult !== undefined) m.flashMult = q.flashMult;
      if (q.reserveMult) m.reserveMult = q.reserveMult;
      if (q.throwBonus) m.throwBonus = q.throwBonus;
      if (q.drainMult) m.drainMult = q.drainMult;
      if (q.regenMult) m.regenMult = q.regenMult;
    });
    return m;
  }
  var Loadout = { normalize: normalize, valid: valid, equipMods: equipMods, isGun: isGun, isMelee: isMelee };

  /*
   * 目前狀態下的移動速度倍率與能否衝刺。伺服器與客戶端預測共用這個函式。
   *   s: { blocking, steady, swinging, sk(0 無 / 1 蓄力 / 2 以上 = 揮擊中), stunned,
   *        frozen(被壓制、壓制別人或衝刺中，移動由伺服器決定), flinch(受擊硬直時的速度倍率，0 = 沒有), eqMove(裝備的速度倍率) }
   */
  function moveMods(wIdx, s) {
    var w = WEAPONS[wIdx], m = w.moveMult, sprint = true;
    if (s.stunned || s.frozen) return { mult: 0, canSprint: false };
    if (w.shield && s.blocking) { m = w.braceMoveMult; sprint = false; }
    if (w.sniper && s.steady) { m = w.steadyMoveMult; sprint = false; }
    if (s.swinging && w.type === 'melee') { m *= w.swingMoveMult; if (w.swingMoveMult < 1) sprint = false; }
    if (s.sk === 1) { m *= SKILL.chargeMoveMult; sprint = false; }
    else if (s.sk >= 2) { m *= SKILL.windupMoveMult; sprint = false; }
    if (s.flinch) { m *= s.flinch; sprint = false; }      // s.flinch 傳 CFG.FLINCH_MULT
    if (s.eqMove) m *= s.eqMove;
    return { mult: m, canSprint: sprint };
  }

  var weaponConfig = {
    weapons: WEAPONS, index: WIDX, fists: FISTS,
    skills: SKILLS, skillIds: SKILL_IDS,
    throwables: THROWABLES, throwIds: THROW_IDS,
    equipment: EQUIPMENT, equipSlots: EQUIP_SLOTS,
    loadout: LOADOUT
  };

  return {
    weaponConfig: weaponConfig,
    WEAPONS: WEAPONS, SKILL: SKILL, SKILLS: SKILLS, THROWABLES: THROWABLES, EQUIPMENT: EQUIPMENT, LOADOUT: LOADOUT,
    moveMods: moveMods, Loadout: Loadout
  };
});
