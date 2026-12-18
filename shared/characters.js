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
 *     head    頭部造型：'hair' 頭髮 | 'cap' 鴨舌帽 | 'helmet' 鋼盔 | 'hood' 兜帽 | 'mask' 防毒面具
 *     skin    膚色        hair   髮色        boots  鞋子顏色        pack  背包顏色
 *     accent  肩帶與帽子的強調色（外套本身永遠是玩家自己的顏色，場上才分得出誰是誰）
 *     build   體型：1 = 標準，0.85 ~ 1.2（只影響畫出來的肩寬，不影響判定大小）
 *     coat    外套顏色（寫了就不用玩家自己的顏色；場上只能靠名字和血條認人，所以只給特殊角色用）
 *     longCoat  true = 長風衣（下襬拖到腳邊）    hoses  true = 頭部和背後接著軟管    sheath  腰間刀鞘的顏色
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
  var BASE_LOOK = { head: null, skin: null, hair: null, boots: null, pack: null, accent: null, build: 1, coat: null, longCoat: null, hoses: null, sheath: null };
  var HEADS = ['hair', 'cap', 'helmet', 'hood', 'mask'];
  // 每一種技能的欄位與預設值
  var KINDS = {
    dash: { speed: 440, distance: 110, damage: 0, hitRadius: 11, knockback: 260, stun: 0.2, pierce: false, recover: 0.15 },
    heal: { amount: 30, over: 0 },
    buff: { duration: 4, moveMult: 1, damageTaken: 1, damageDealt: 1 },
    blast: { radius: 44, damage: 30, knockback: 260, stun: 0.3 },
    collapse: { radius: 56, range: 200, hpFrac: 1, delay: 0.45, pull: 260, viewZoom: 1.5, holdMoveMult: 0.6, maxHold: 8, cancelCooldown: 0.5, recover: 0.2, pure: true, walls: false }
  };
  var KIND_NAMES = { dash: '衝刺', heal: '回復', buff: '強化', blast: '範圍', collapse: '坍縮' };
  var KIND_COLORS = { dash: '#9fe8ff', heal: '#8fffb0', buff: '#f2c037', blast: '#ff8a3c', collapse: '#8c1220' };
  var KIND_HOLD = { collapse: true };      // 這幾種是「按住瞄準、放開施放」
  var DEATHS = { fog: { radius: 52, duration: 5, dps: 40, tick: 0.25 } };
  var DEATH_COLORS = { fog: '#0c0b12' };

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
        coat: color(l.coat), longCoat: l.longCoat ? true : null, hoses: l.hoses ? true : null, sheath: color(l.sheath)
      },
      test: !!raw.test,
      weapon: typeof raw.weapon === 'string' && /^[a-z0-9_]{1,24}$/.test(raw.weapon) ? raw.weapon : null,
      skill: null, death: null
    };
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

  return {
    list: list, byId: byId, defaultId: 'default', base: BASE_STATS, baseLook: BASE_LOOK,
    kinds: KINDS, kindNames: KIND_NAMES,
    has: has, get: get, at: at, mods: mods,
    enableTest: enableTest, allowed: allowed, visible: visible, get testEnabled() { return testOn; },
    // 執行時再加一個角色（測試用；正式的角色請直接寫在上面的清單）
    define: add
  };
});
