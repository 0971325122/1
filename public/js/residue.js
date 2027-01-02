/*
 * PIXEL ARENA - 特效的停留與殘留（V0.30）
 *
 * 每個攻擊、技能的特效分三段：
 *   1. 爆發：原本的特效（effects.js 和各角色自己的檔案），最亮、最快。
 *   2. 停留：形狀留在地上 0.1 ～ 0.25 秒，邊緣慢慢變形，不縮小。
 *   3. 消散：顏色照材質的六階色由亮到暗，邊緣一塊一塊剝下來變成碎屑再飄走。
 * 2、3 由這個檔案負責，全部畫在地面那一層（人物、子彈、預警的下面），沒有判定，伺服器不知道它存在。
 *
 * 做法：一個殘留 = 形狀 × 材質。形狀（SHAPES）決定有哪些像素、哪裡是核心哪裡是邊緣；材質（MATS）決定顏色、碎屑長什麼樣子、往哪裡飄。
 * 每一格影格都是真的重新算一次像素（不是把同一張圖淡掉、縮小），第一次用到才算；同一個殘留的全部影格在背景一次算好、排成一張圖，之後只貼圖。
 *
 * ---- 新角色怎麼設定自己的殘留 ----
 *   1. MATS 加一筆材質（或沿用現有的），BY_CHAR 寫這個角色用哪一種。做完這一步，走共用函式的普攻弧光、子彈、命中就會用它。
 *   2. 每一招在自己的特效函式裡呼叫（時間單位是秒，at = 爆發多久，殘留從那時候開始算）：
 *        PA.Residue.add('arc',  { x, y, r, a, half, th, m: 'ice', at: 0.1, t: 0.4 })     普攻刀光、彈道 t = 0.3 ～ 0.5
 *        PA.Residue.add('pool', { x, y, r, m: 'ice', at: 0.2, t: 1 })                    一般技能 t = 0.8 ～ 1.2、大招 2 ～ 3
 *        PA.Residue.mark('crack', { x, y, r, m: 'ice', t: 6 })                           地面痕跡 t = 4 ～ 8，最後 1.5 秒才淡掉
 *      t 會再乘上玩家的「特效殘留」設定。沒寫 m 就用現在的攻擊者的材質（Residue.cur，game.js 在揮擊、命中時設好）。
 *      dim = 一開始就暗幾階（會傷人的區域結束後用，才不會看起來像還在傷人）、al 透明度。
 *   3. 會傷人的區域：畫的時候每一幀呼叫 PA.Residue.zone(…)，傷害結束的那一刻自動轉成殘留。
 *
 * 不能洩漏：殘留只能在「玩家本來就看得到的特效」發生時、在那個位置產生。不要跟著人走路、飛行、偽裝或任何沒有特效的動作產生。
 *
 * 只算像素的部分（pixels、frame）不碰 canvas，Node 也能載入（測試用）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else if (typeof document === 'undefined' && typeof importScripts === 'function') {        // 在 Web Worker 裡：收到一個就算一個
    var R = factory(null);
    self.onmessage = function (e) {
      var o = R.job(e.data), done = function (b) { o.id = e.data.id; if (b) { o.bmp = b; delete o.data; self.postMessage(o, [b]); } else { o.buf = o.data.buffer; delete o.data; self.postMessage(o, [o.buf]); } };
      try { createImageBitmap(new ImageData(o.data, o.w, o.h)).then(done, function () { done(null); }); } catch (x) { done(null); }
    };
  }
  else { root.PA = root.PA || {}; root.PA.Residue = factory(root.PA); }
})(typeof self !== 'undefined' ? self : this, function (PA) {
  'use strict';
  var TAU = Math.PI * 2, SRC = typeof window !== 'undefined' && window.PA_PACKS && window.PA.asset ? window.PA.asset('/js/residue.js') : typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
  /*
   * 材質：ramp 六階色（亮 → 暗；0 只有停留的頭一格的核心會用到）；drift 碎屑整體往哪裡飄 [x, y]（像素；y 負的 = 往上）；spread 往外散多遠；
   *   block 剝落的一塊有多大；chip 碎屑的樣子：bead 圓珠、shard 尖角、spark 單顆火星、puff 稀疏的霧、flake 橫的薄片、glyph 符文；
   *   dens 實心的程度（越小越像煙霧）；heavy 碎屑落得多快（0 = 一直飄）
   */
  var MATS = {
    blood:  { ramp: ['#ff8a94', '#d8263a', '#a31526', '#75101e', '#4c0b17', '#2b0710'], drift: [0, 3], spread: 7, block: 2, chip: 'bead', dens: 0.8 },       // 吸血鬼：血珠
    mist:   { ramp: ['#ff9aa4', '#c42238', '#8c1424', '#64101d', '#430b16', '#280710'], drift: [2, -7], spread: 6, block: 4, chip: 'puff', dens: 0.55 },     // 吸血鬼：血霧
    ice:    { ramp: ['#e8f7ff', '#9fd4f2', '#5b9cc8', '#38698f', '#234660', '#152c40'], drift: [0, 1], spread: 9, block: 3, chip: 'shard', dens: 0.85 },     // 溫迪戈：碎冰
    chill:  { ramp: ['#dcf1fb', '#8fbdd6', '#5a87a3', '#3b5d75', '#263f52', '#172937'], drift: [4, -3], spread: 7, block: 4, chip: 'puff', dens: 0.5 },      // 溫迪戈：寒氣
    blue:   { ramp: ['#d8efff', '#68b4ff', '#3474d0', '#234c94', '#172f60', '#0e1c3a'], drift: [0, -9], spread: 6, block: 2, chip: 'spark', dens: 0.7 },     // 杜拉罕：幽藍火星
    thorn:  { ramp: ['#d8efff', '#7f9fe0', '#6d5f8c', '#5a4a66', '#473a50', '#30283a'], drift: [0, 1], spread: 4, block: 2, chip: 'shard', dens: 1 },       // 杜拉罕：荊棘形的斬痕（冷卻後是枯藤的灰紫）
    rune:   { ramp: ['#d6fff0', '#4fd6a8', '#279278', '#1a6456', '#11423b', '#0b2826'], drift: [0, -8], spread: 5, block: 3, chip: 'glyph', dens: 0.6 },     // 巫妖：飄散的符文
    arcane: { ramp: ['#e6d8ff', '#9a74dc', '#66449e', '#452d70', '#2d1d4a', '#1b122e'], drift: [0, -8], spread: 5, block: 3, chip: 'glyph', dens: 0.6 },     // 巫妖的陰影
    allure: { ramp: ['#ffd6ea', '#e47ab4', '#a94f8a', '#743766', '#4b2447', '#2c162c'], drift: [3, -8], spread: 6, block: 4, chip: 'puff', dens: 0.55 },     // 魅魔：粉紫煙霧
    hex:    { ramp: ['#c8d6ff', '#5b7cf0', '#3550b4', '#243680', '#172252', '#0d1430'], drift: [0, -8], spread: 5, block: 3, chip: 'spark', dens: 0.7 },     // 魔彈射手：藍黑火焰
    soot:   { ramp: ['#a8a4a8', '#6c676d', '#4a464d', '#343138', '#232126', '#151418'], drift: [2, 5], spread: 6, block: 2, chip: 'flake', dens: 0.7 },      // 聖誕魔人：煤灰、黑雪
    paper:  { ramp: ['#fffaf0', '#e4d6bc', '#b8a08a', '#8a6458', '#563c3c', '#302428'], drift: [3, -4], spread: 8, block: 2, chip: 'flake', dens: 0.65 },    // 巫女：紙屑、火星
    cloth:  { ramp: ['#d8dbe6', '#a3203a', '#5e1322', '#2e2430', '#1d1922', '#121016'], drift: [3, 5], spread: 9, block: 2, chip: 'flake', dens: 0.62 },     // 魅影：飄落的黑色碎布，邊緣帶一點暗紅（V0.43）
    iron:   { ramp: ['#d6dae6', '#8d93a4', '#5a5e6c', '#3b3d47', '#26272e', '#17181d'], drift: [0, 2], spread: 8, block: 3, chip: 'shard', dens: 0.85 },     // 歌利亞：鐵屑、翻起來的土（V0.45）
    porcelain: { ramp: ['#ffffff', '#e6e2df', '#b9b3b8', '#837d88', '#4d4854', '#26232c'], drift: [0, 3], spread: 9, block: 3, chip: 'shard', dens: 0.7 },    // 魅影：面具的碎片
    note:   { ramp: ['#ffffff', '#9fb8f0', '#4a68b8', '#2a3f7c', '#18244a', '#0b0f1c'], drift: [2, -8], spread: 10, block: 2, chip: 'spark', dens: 0.42 },     // 樂團指揮：散開的音符（V0.47）
    elegy:  { ramp: ['#dfeeff', '#8a2036', '#4a1c2c', '#2c1c28', '#1c1620', '#110e14'], drift: [3, -7], spread: 9, block: 2, chip: 'flake', dens: 0.55 },     // 女妖：燒成灰的蝴蝶（V0.51）
    petal:  { ramp: ['#ffe0e6', '#f0626a', '#b8283a', '#6e1a2a', '#3c141f', '#1f0e14'], drift: [3, 6], spread: 9, block: 2, chip: 'flake', dens: 0.6 },      // 快樂玫瑰：飄落的花瓣（V0.62）
    moonlight: { ramp: ['#ffffff', '#cfe3ff', '#8fa6c8', '#5b6a86', '#3a4254', '#22262f'], drift: [0, -6], spread: 8, block: 2, chip: 'spark', dens: 0.5 },   // 月面騎士：月白的碎光，暗下來是鋼灰（V0.66）
    venom:  { ramp: ['#d6f7a8', '#7fd04a', '#2f7d32', '#1f4a22', '#143018', '#0c1c10'], drift: [2, -4], spread: 9, block: 4, chip: 'puff', dens: 0.5 },       // 林德蠕龍：毒霧（V0.63）
    wyrmscale: { ramp: ['#e6dfc4', '#a8c47c', '#6b8f52', '#3f5a3a', '#2f4630', '#1e2c20'], drift: [0, 3], spread: 9, block: 2, chip: 'shard', dens: 0.7 },   // 林德蠕龍：剝落的鱗片（V0.63）
    chord:  { ramp: ['#ffffff', '#d6e6fb', '#9db9dc', '#657c9e', '#3f4d66', '#252c3b'], drift: [0, -10], spread: 9, block: 2, chip: 'spark', dens: 0.4 },     // 如意：斷弦散開的白光，往上飄（V0.68）
    silk:   { ramp: ['#fffdf2', '#f0cf72', '#b9913a', '#7d6230', '#4b3f2c', '#2a2520'], drift: [4, -7], spread: 8, block: 2, chip: 'flake', dens: 0.5 },      // 福爾圖娜：飄散的金絲（V0.33）
    ember:  { ramp: ['#ffe2a8', '#f0903a', '#b4522a', '#74342a', '#472826', '#2a1c1e'], drift: [0, -7], spread: 7, block: 2, chip: 'spark', dens: 0.7 },     // 火
    flesh:  { ramp: ['#ffd2b8', '#d08468', '#955044', '#673534', '#432427', '#28171b'], drift: [1, 4], spread: 7, block: 3, chip: 'flake', dens: 0.75 },    // 皮行者：撕碎的皮
    shade:  { ramp: ['#d9c8ff', '#7f5fc0', '#4b3a7a', '#322750', '#201a34', '#141021'], drift: [3, -7], spread: 7, block: 4, chip: 'puff', dens: 0.6 },      // 狼之時刻：黑影
    void:   { ramp: ['#ff9aa0', '#a02334', '#5c1826', '#38131f', '#231019', '#150b12'], drift: [0, -5], spread: 5, block: 4, chip: 'puff', dens: 0.65 },     // 利刃：黑霧
    gold:   { ramp: ['#fff6cc', '#ecc04a', '#a87c22', '#6f5118', '#463415', '#29200f'], drift: [0, -2], spread: 9, block: 2, chip: 'shard', dens: 0.7 },     // 品牌經理：黑金的碎片
    ash:    { ramp: ['#eef0e2', '#a9b89c', '#738068', '#4d5748', '#333a31', '#1f241f'], drift: [2, -5], spread: 7, block: 2, chip: 'flake', dens: 0.6 },     // 食腐者之王：灰燼
    scale:  { ramp: ['#e2fff4', '#5cd2b6', '#2f9384', '#1e6560', '#143f44', '#0d272d'], drift: [0, 3], spread: 9, block: 3, chip: 'shard', dens: 0.75 },     // 環繞世界之蛇：鱗片與水花
    rot:    { ramp: ['#e0f0b8', '#8fae5a', '#61793e', '#43532e', '#2c3621', '#1b2216'], drift: [2, -4], spread: 6, block: 3, chip: 'puff', dens: 0.6 },       // 喪屍：腐氣
    white:  { ramp: ['#ffffff', '#c9cad8', '#8d8fa0', '#5e6070', '#3d3e4b', '#25262f'], drift: [0, -3], spread: 6, block: 2, chip: 'flake', dens: 0.65 },     // 白光（斬斷空間的白痕、閃光）
    dust:   { ramp: ['#d4d0c6', '#9c988f', '#747168', '#54524e', '#3a3938', '#262628'], drift: [1, -3], spread: 7, block: 3, chip: 'puff', dens: 0.6 },      // 塵土（沒指定材質）
    stone:  { ramp: ['#8a8680', '#4a4852', '#2c2a35', '#201e28', '#181620', '#14121a'], drift: [0, 1], spread: 3, block: 2, chip: 'bead', dens: 1 }          // 一般的裂痕、焦痕
  };
  // 哪一個角色用哪一種：main 刀光與命中、soft 大面積的霧、mark 地上的裂痕
  var BY_CHAR = {
    vampire: { main: 'blood', soft: 'mist', mark: 'blood' }, wendigo: { main: 'ice', soft: 'chill', mark: 'ice' }, dullahan: { main: 'blue', soft: 'blue', mark: 'blue' },
    lich: { main: 'rune', soft: 'rune', mark: 'rune' }, succubus: { main: 'allure', soft: 'allure', mark: 'allure' }, marksman: { main: 'hex', soft: 'hex', mark: 'hex' },
    lindworm: { main: 'dust', soft: 'venom', mark: 'stone' },      // V0.63：爪子和尾巴帶起來的是塵土，毒液另外指定
    happyrose: { main: 'petal', soft: 'petal', mark: 'petal' },      // V0.62
    imperial: { main: 'iron', soft: 'dust', mark: 'stone' },      // V0.67
    damagecontrol: { main: 'iron', soft: 'dust', mark: 'stone' },      // V0.71
    ruyi: { main: 'chord', soft: 'chord', mark: 'chord' },      // V0.68
    lunarknight: { main: 'moonlight', soft: 'moonlight', mark: 'iron' },      // V0.66
    hound: { main: 'iron', soft: 'dust', mark: 'iron' },      // V0.64：金屬的碎屑
    yulefiend: { main: 'soot', soft: 'soot', mark: 'soot' }, miko: { main: 'paper', soft: 'paper', mark: 'ember' }, fortuna: { main: 'silk', soft: 'silk', mark: 'silk' }, phantom: { main: 'cloth', soft: 'cloth', mark: 'stone' }, goliath: { main: 'iron', soft: 'dust', mark: 'iron' }, paragon: { main: 'iron', soft: 'dust', mark: 'iron' }, conductor: { main: 'note', soft: 'note', mark: 'stone' }, banshee: { main: 'elegy', soft: 'elegy', mark: 'elegy' }, sovereign: { main: 'blood', soft: 'mist', mark: 'blood' }, boss_sovereign: { main: 'blood', soft: 'mist', mark: 'blood' },
    skinwalker: { main: 'flesh', soft: 'flesh', mark: 'stone' }, wolf: { main: 'shade', soft: 'shade', mark: 'shade' }, blade: { main: 'void', soft: 'void', mark: 'void' },
    brandmgr: { main: 'gold', soft: 'gold', mark: 'gold' }, boss_brandmgr: { main: 'gold', soft: 'gold', mark: 'gold' }, nailsworn: { main: 'gold', soft: 'gold', mark: 'gold' },
    carrion: { main: 'ash', soft: 'ash', mark: 'ash' }, scavenger: { main: 'ash', soft: 'ash', mark: 'ash' }, cz_guard: { main: 'dust', soft: 'dust', mark: 'dust' }, serpent: { main: 'scale', soft: 'dust', mark: 'scale' },
    zombie: { main: 'rot', soft: 'rot', mark: 'stone' }, infected: { main: 'rot', soft: 'rot', mark: 'stone' }, bloodling: { main: 'blood', soft: 'mist', mark: 'blood' },
    priest: { main: 'gold', soft: 'white', mark: 'gold' },      // 神父（V0.36）：黑金的碎片、白光
    miko2: { main: 'ember', soft: 'ember', mark: 'ember' }      // 巫女的荒魂（of() 的第二個參數 = 第幾套技能組）
  };
  var RGB = {}, colorMats = {};
  function hex(c) { return RGB[c] || (RGB[c] = [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]); }
  function str(a) { var s = '#', i, v; for (i = 0; i < 3; i++) { v = Math.max(0, Math.min(255, Math.round(a[i]))).toString(16); s += v.length < 2 ? '0' + v : v; } return s; }
  // 沒有材質的角色：照那一招自己的顏色調出六階（亮 → 暗），碎屑用塵土的樣子——至少顏色不會錯
  function byColor(c) {
    if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return 'dust';
    var k = 'c' + c.toLowerCase(); if (MATS[k]) return k;
    var a = hex(c), grey = (a[0] + a[1] + a[2]) / 3, f = [1.05, 0.8, 0.58, 0.42, 0.29, 0.19], r = [], i;
    for (i = 0; i < 6; i++) r.push(str([(a[0] * 0.8 + grey * 0.2) * f[i], (a[1] * 0.8 + grey * 0.2) * f[i], (a[2] * 0.8 + grey * 0.2) * f[i]]));
    MATS[k] = { ramp: r, drift: [1, -4], spread: 6, block: 3, chip: 'puff', dens: 0.65 }; colorMats[k] = 1;
    return k;
  }

  // ---------------------------------------------------------------- 雜訊
  function h2(x, y, s) { var h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vn(x, y, s) {                               // 平滑的雜訊 0 ~ 1
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function wrap(a) { return a - TAU * Math.round(a / TAU); }

  /*
   * 形狀：box(o) 回傳 [左, 上, 右, 下]（以出現的位置為原點），at(x, y, o, 種子) 回傳 0 ~ 1（0 邊緣、1 核心），沒有就是負的。
   * o.a 方向（弧度）、o.r 大小、o.half 半個張角、o.th 粗細。list = 直接給像素的形狀（裂痕）
   */
  function around(o) { var r = o.r * 1.15 + 3; return [-r, -r, r, r]; }
  function sectorBox(o) {                              // 扇形、弧光：只算用得到的那一塊
    var r = o.r + 3, x0 = 0, y0 = 0, x1 = 0, y1 = 0, i, a, r0 = o.th ? Math.max(0, o.r - o.th - 14) : 0, k; if (o.half >= Math.PI) return around(o);
    x0 = y0 = 1e9; x1 = y1 = -1e9;
    for (i = 0; i <= 16; i++) { a = o.a - o.half + o.half * i / 8; for (k = 0; k < 2; k++) { var R = k ? r : r0, X = Math.cos(a) * R, Y = Math.sin(a) * R; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } }
    return [x0 - 4, y0 - 4, x1 + 4, y1 + 4];
  }
  function lineBox(o) { var c = Math.cos(o.a) * o.r, s = Math.sin(o.a) * o.r, w = (o.th || 4) + 4; return [Math.min(0, c) - w, Math.min(0, s) - w, Math.max(0, c) + w, Math.max(0, s) + w]; }
  function arcAt(d, da, r, half, th, s) {              // 一道弧：中間粗、兩頭尖，粗細跟著雜訊起伏
    var k = Math.abs(da) / half; if (k > 1) return -1;
    var t = th * (1 - k * k * k * 0.85) * (0.75 + 0.5 * vn(da * 5 + 9, 1.5, s)), m = r - t * 0.5 + (vn(da * 3 + 20, 7, s) - 0.5) * 1.6;
    return 1 - Math.abs(d - m) / Math.max(0.6, t * 0.5 + 0.3);
  }
  var SHAPES = {
    arc: { box: sectorBox, at: function (x, y, o, s) { return arcAt(Math.sqrt(x * x + y * y), wrap(Math.atan2(y, x) - o.a), o.r, o.half, o.th, s); } },
    claw: { box: sectorBox, at: function (x, y, o, s) {      // 三道平行的爪痕，長短不一
      var d = Math.sqrt(x * x + y * y), da = wrap(Math.atan2(y, x) - o.a), i, b = -1, g = o.gap || 5;
      for (i = 0; i < 3; i++) b = Math.max(b, arcAt(d, da + (i - 1) * 0.1, o.r - i * g, o.half * (i === 1 ? 1 : 0.8), o.th, s + i));
      return b; } },
    thrust: { box: lineBox, at: function (x, y, o, s) {      // 刺、彈道：一條兩頭尖的長線
      var c = Math.cos(o.a), n = Math.sin(o.a), u = (x * c + y * n) / o.r, v = -x * n + y * c; if (u < 0.02 || u > 1) return -1;
      var w = o.th * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.6) * (0.7 + 0.6 * vn(u * o.r * 0.22, 3, s));
      return 1 - Math.abs(v + (vn(u * o.r * 0.1, 11, s) - 0.5) * 1.6) / Math.max(0.6, w + 0.3); } },
    shaft: { box: function (o) {                             // 長桿刺過、掃過的整片（V0.44）：一根 th 寬的直桿，左右各轉 half；邊界就是打得到的範圍
      if (!o.half) return lineBox(o); var b = sectorBox({ r: o.r, a: o.a, half: o.half }), w = o.th / 2; return [b[0] - w, b[1] - w, b[2] + w, b[3] + w]; },
    at: function (x, y, o, s) {
      var d = Math.sqrt(x * x + y * y), da = wrap(Math.atan2(y, x) - o.a), h = o.half || 0, k = da - Math.max(-h, Math.min(h, da)), u = d * Math.cos(k), v = Math.abs(d * Math.sin(k)), w = o.th / 2; if (u < 0 || u > o.r || v > w) return -1;
      return Math.min(1, (w - v + 1) / 5, (o.r - u + 1) / 6) * 0.75 + (vn(x * 0.16 + 30, y * 0.16 + 30, s) - 0.5) * 0.7; } },
    ring: { box: around, at: function (x, y, o, s) {         // 衝擊波過後的一圈：斷斷續續
      var d = Math.sqrt(x * x + y * y), a = Math.atan2(y, x), g = vn(Math.cos(a) * 3.2 + 9, Math.sin(a) * 3.2 + 9, s); if (g < 0.4) return -1;
      return (1 - Math.abs(d - o.r * (0.93 + 0.12 * vn(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5, s + 3))) / (o.th * (0.4 + g * 0.6))) * Math.min(1, (g - 0.4) * 5); } },
    pool: { box: around, at: function (x, y, o, s) {         // 一灘、一團：邊界參差不齊，中間濃
      var d = Math.sqrt(x * x + y * y), a = Math.atan2(y, x), R = o.r * (0.66 + 0.45 * vn(Math.cos(a) * 2.2 + 9, Math.sin(a) * 2.2 + 9, s)), k = 1 - d / R; if (k < 0) return -1;
      return k * 0.75 + (vn(x * 0.16 + 30, y * 0.16 + 30, s + 5) - 0.42) * 1.1; } },
    cone: { box: sectorBox, at: function (x, y, o, s) {      // 往一個方向噴出去的一把：越遠越稀
      var d = Math.sqrt(x * x + y * y), da = Math.abs(wrap(Math.atan2(y, x) - o.a)) / o.half; if (da > 1 || d < 2 || d > o.r) return -1;
      var n = vn((x * Math.cos(o.a) + y * Math.sin(o.a)) * 0.12, (-x * Math.sin(o.a) + y * Math.cos(o.a)) * 0.4 + 40, s);
      return n * 1.9 - 0.55 - d / o.r * 0.75 - da * da * 0.35; } },
    fan: { box: sectorBox, at: function (x, y, o, s) {       // 整片扇形（燒過的地面）
      var d = Math.sqrt(x * x + y * y), da = Math.abs(wrap(Math.atan2(y, x) - o.a)) / o.half; if (da > 1 || d > o.r) return -1;
      return Math.min(1 - da, 1 - d / o.r) * 1.6 + (vn(x * 0.18 + 30, y * 0.18 + 30, s) - 0.55) * 1.2; } },
    burst: { box: around, at: function (x, y, o, s) {        // 放射狀的一圈尖刺
      var d = Math.sqrt(x * x + y * y), n = o.n || 11, a = (Math.atan2(y, x) / TAU + 1) * n + (o.a || 0), i = Math.floor(a), f = Math.abs(a - i - 0.5) * 2, L = o.r * (0.55 + 0.45 * h2(i % n, 4, s)); if (d > L || d < o.r * 0.12) return -1;
      return 1 - f * d * TAU / n / Math.max(1.2, 5 * (1 - d / L)) ; } },
    scorch: { box: around, at: function (x, y, o, s) {       // 焦黑的一塊：中間黑、邊緣噴散
      var d = Math.sqrt(x * x + y * y), a = Math.atan2(y, x), R = o.r * (0.6 + 0.5 * vn(Math.cos(a) * 3.4 + 9, Math.sin(a) * 3.4 + 9, s)), k = 1 - d / R;
      return k < 0 ? -1 : Math.min(1, k * 2.2) - h2(x | 0, y | 0, s) * 0.45; } },
    strands: { box: around, list: function () { return []; } },    // 散開的金絲（V0.33；像素在 pixels 裡）
    runes: { box: around, list: function () { return []; } },      // 散在一圈裡的符文字，一個一個飄走（像素在 pixels() 裡，整個字要一起動）
    crack: { box: around, list: function (o, s) {            // 裂痕：幾條主幹折來折去往外長，路上再分岔
      var out = [], n = o.n || 5, i;
      function walk(x, y, a, L, w, dep) {
        var t = 0, seg = 0, da = 0;
        while (t < L) {
          if (seg <= 0) { seg = 3 + h2(out.length, i, s) * 5; da = (h2(out.length, i + 9, s) - 0.5) * 1.5; if (dep < 2 && t > 3 && h2(out.length, i + 17, s) < 0.45) walk(x, y, a + (h2(out.length, 3, s) < 0.5 ? -1 : 1) * (0.6 + h2(out.length, 5, s) * 0.5), (L - t) * 0.55, w * 0.6, dep + 1); }
          x += Math.cos(a + da); y += Math.sin(a + da); t++; seg--;
          var k = 1 - t / L; out.push([Math.round(x), Math.round(y), 0.25 + 0.75 * k]);
          if (w * k > 0.9) out.push([Math.round(x) + 1, Math.round(y), 0.2 + 0.6 * k]); if (w * k > 1.7) out.push([Math.round(x), Math.round(y) + 1, 0.2 + 0.6 * k]);
        }
      }
      for (i = 0; i < n; i++) walk(0, 0, (o.half < 3 ? o.a + (n > 1 ? (i / (n - 1) * 2 - 1) : 0) * o.half : o.a + i * TAU / n) + (h2(i, 2, s) - 0.5) * 0.5, o.r * (0.65 + 0.35 * h2(i, 8, s)), o.th || 2, 0);
      return out; } },
    gash: { box: lineBox, list: function (o, s) {            // 一道長長的斬痕：中間寬、兩側長出倒刺（荊棘）
      var out = [], c = Math.cos(o.a), n = Math.sin(o.a), u, v, w, i;
      for (u = 0; u <= o.r; u += 0.7) {
        var k = u / o.r, b = (vn(u * 0.13, 5, s) - 0.5) * 5 * Math.sin(k * Math.PI); w = (o.th || 3) * 0.5 * Math.sin(Math.PI * Math.min(1, k * 0.9 + 0.08));
        for (v = -w; v <= w; v += 0.7) out.push([Math.round(c * u - n * (v + b)), Math.round(n * u + c * (v + b)), 1 - Math.abs(v) / (w + 0.4) * 0.7]);
        if (o.thorn && Math.floor(u / 0.7) % 9 === 4) { var sd = Math.floor(u / 0.7) % 18 === 4 ? 1 : -1, L = 3 + h2(u * 9 | 0, 3, s) * 4; for (i = 0; i < L; i++) out.push([Math.round(c * (u - i * 0.55) - n * (b + sd * (w + i))), Math.round(n * (u - i * 0.55) + c * (b + sd * (w + i))), 0.5 - i / L * 0.4]); }
      }
      return out; } }
  };
  var GL = [[0, -1, 0, 0, 0, 1, 1, -1], [-1, -1, 0, 0, 1, 1, 1, -1], [-1, 0, 0, 0, 1, 0, 0, 1], [0, -1, 1, 0, 0, 1, -1, 1], [-1, -1, 1, -1, 0, 0, -1, 1, 1, 1]];

  // 5×5 的符文字（自己畫的，不是真的文字）
  var RUNES = ['..#...###.#.#.#..#...#...', '#...##.#.#..#..#.#.#...#.', '.###.#...#.###...#....#..', '#.#.#.###...#....#..###..', '..#...#.#.#...#.#.#...#..', '###..#....###..#..#.##...', '#..#..##...#.#.###...#...', '.#.#..#.#####..#.#..#.#..'];
  var SLIPS = ['.###..###..###..###..###.', '..##..####.####.###..#...', '.....#####.####..........', '#....####.#####.####....#', '..##..###.###..##........', '.#...###...###...#.......'];      // 沒有字的材質（巫女的紙屑）用小紙片
  /*
   * 一個殘留有哪些像素：[x, y, 深度, 什麼時候剝落（0 ~ 1）, 剝落後往哪裡飄 dx, dy, 雜訊]，七個一組。mark = 地面痕跡（碎屑飄得近）
   */
  function pixels(shape, o, mat, seed, mark) {
    var S = SHAPES[shape], M = MATS[mat], out = [], used = {}, B = M.block, x, y, i, k;
    function add(px, py, dep) {
      var key = px * 4096 + py; if (used[key]) return; used[key] = 1;
      var j = M.chip === 'shard' ? (py & 1) * (B >> 1) : 0, bx = Math.floor((px + j + 900) / B), by = Math.floor((py + 900) / (M.chip === 'flake' ? 1 : B)), a = h2(bx, by, seed), b = h2(bx, by, seed + 71), n = h2(px, py, seed + 7);
      if (M.dens < 1 && !mark && n > M.dens + dep * 0.45) return;                          // 霧和火星：邊緣稀疏，沒有清楚的邊界
      var cx = bx * B - 900 + B / 2, cy = by * (M.chip === 'flake' ? 1 : B) - 900, l = Math.sqrt(cx * cx + cy * cy) || 1, sp = M.spread * (0.3 + a) * (mark ? 0.3 : 1);
      out.push(px, py, dep, Math.max(0.02, Math.min(0.78, 0.1 + dep * 0.52 + (b - 0.5) * 0.4)), cx / l * sp + (b - 0.5) * 5 + M.drift[0] * (0.4 + a), cy / l * sp + (a - 0.5) * 5 + M.drift[1] * (0.4 + b) * (mark ? 0.4 : 1), n);
    }
    if (S.list) { var L = S.list(o, seed); for (i = 0; i < L.length; i++) add(L[i][0], L[i][1], L[i][2]); }
    else {
      var bb = S.box(o);
      for (y = Math.floor(bb[1]); y <= bb[3]; y++) for (x = Math.floor(bb[0]); x <= bb[2]; x++) { var d = S.at(x, y, o, seed); if (d >= 0) add(x, y, d > 1 ? 1 : d); }
    }
    // 金絲（V0.33）：一根一根細而彎的短絲。每一根分成幾截，從兩頭往中間一截一截鬆開、飄走
    if (shape === 'strands') for (i = 0, k = o.n || Math.max(5, Math.min(26, Math.round(o.r * 0.6))); i < k; i++) {
      var sa = i * 2.39996 + h2(i, 1, seed) * 0.9, sr = o.r * (0.2 + 0.8 * Math.sqrt((i + 0.5) / k)), px0 = Math.cos(sa) * sr, py0 = Math.sin(sa) * sr, dir = sa + 1.2 + h2(i, 2, seed) * 1.4, bend = (h2(i, 3, seed) - 0.5) * 0.36, len = 7 + (h2(i, 4, seed) * 9 | 0), t0 = 0.08 + 0.5 * h2(i, 5, seed), sg, pj, lx = 1e9, ly = 1e9;
      px0 -= Math.cos(dir) * len / 2; py0 -= Math.sin(dir) * len / 2;
      for (pj = 0; pj < len; pj++) {
        dir += bend * (1 - pj / len); px0 += Math.cos(dir); py0 += Math.sin(dir); var ix = Math.round(px0), iy = Math.round(py0); if (ix === lx && iy === ly) continue; lx = ix; ly = iy;
        var ed = Math.abs(pj / (len - 1) - 0.5) * 2; sg = (pj / 3) | 0;
        out.push(ix, iy, 0.15 + ed * 0.7, Math.min(0.78, t0 + (1 - ed) * 0.22), M.drift[0] * (0.5 + h2(i, 6, seed)) + (h2(i, sg, seed + 9) - 0.5) * 7, M.drift[1] * (0.6 + h2(i, 7, seed)) + (h2(i, sg, seed + 11) - 0.5) * 5, h2(pj, i, seed + 7) * 0.6);
      }
    }
    if (shape === 'runes') for (i = 0, k = Math.max(4, Math.min(54, Math.round(o.r * o.r / 210))); i < k; i++) {
      var ra = i * 2.39996 + h2(i, 1, seed) * 0.9, rr = o.r * (0.12 + 0.88 * Math.sqrt((i + 0.5) / k)) * (0.92 + 0.16 * h2(i, 2, seed)), qx = Math.round(Math.cos(ra) * rr), qy = Math.round(Math.sin(ra) * rr), tb = M.chip === 'glyph' ? RUNES : SLIPS, big = tb[(h2(i, 4, seed) * tb.length) | 0], rd = 0.45 + 0.75 * h2(i, 6, seed), ro = 0.16 + 0.55 * h2(i, 7, seed), rx = (h2(i, 5, seed) - 0.5) * 10 + M.drift[0], ry = M.drift[1] * 1.6 - 4 - h2(i, 11, seed) * 9, jj;
      for (jj = 0; jj < 25; jj++) if (big.charCodeAt(jj) === 35) out.push(qx + jj % 5 - 2, qy + ((jj / 5) | 0) - 2, rd, ro, rx, ry, h2(jj, i, seed + 7));
    }
    else if (M.chip === 'glyph' && out.length && !mark) for (i = 0, k = Math.min(9, 2 + out.length / 700 | 0); i < k; i++) {      // 符文：散在裡面的幾個字，最後才飄走
      var c = Math.floor(h2(i, 3, seed) * (out.length / 7)) * 7, gl = GL[i % GL.length], gx = out[c], gy = out[c + 1], ox = (h2(i, 5, seed) - 0.5) * 6, j2;
      for (j2 = 0; j2 < gl.length; j2 += 2) out.push(gx + gl[j2], gy + gl[j2 + 1], 1.2, 0.45 + h2(i, 9, seed) * 0.2, ox, -9 - h2(i, 11, seed) * 8, 0);
    }
    return out;
  }
  // 一格：hold 停留到哪（0 ~ 1，-1 = 不在停留）、fade 消散到哪（0 ~ 1）、cool 地面痕跡冷卻到哪（0 ~ 1）。put(x, y, 第幾階顏色) 收像素
  function frame(P, mat, hold, fade, cool, put, dim) {
    var M = MATS[mat], i, x, y, dep, ord, n, c, u, chip = M.chip;
    for (i = 0; i < P.length; i += 7) {
      x = P[i]; y = P[i + 1]; dep = P[i + 2]; ord = P[i + 3]; n = P[i + 6];
      if (cool >= 0) c = (1 - dep) * 1.6 + cool * 3.4 + n * 0.7;                            // 地面痕跡：剛裂開時透著材質的光，一秒多冷卻成暗色
      else if (fade <= 0) {                                                                 // 停留：邊緣慢慢鼓起來、歪掉
        if (hold > 0) { x += Math.round((vn(x * 0.17 + 5, y * 0.17 + 5, 3) - 0.5) * 3.4 * hold); y += Math.round((vn(x * 0.17 + 45, y * 0.17 + 5, 4) - 0.5) * 3.4 * hold); }
        c = 0.35 + (1 - dep) * 1.5 + hold * 0.8 + n * 0.5;
      } else c = 1.2 + (1 - dep) * 1.3 + fade * 3.4 + n * 0.8;
      if (fade > 0) {
        if (cool >= 0) c = 4 + n + fade;
        if (fade >= ord) {                                                                  // 剝下來了：整塊一起飄，越飄越稀、越暗
          u = (fade - ord) / 0.34; if (u >= 1 || n < u * u * u * 0.95) continue;
          if (chip === 'bead' || chip === 'spark') { if (n < u * 0.6 && dep < 0.6) continue; }
          var e = 1 - (1 - u) * (1 - u), fall = chip === 'bead' || chip === 'flake' ? u * u * 3 : 0, sway = chip === 'flake' || chip === 'puff' ? Math.sin(u * 5 + P[i + 4]) * 1.5 : 0;
          x = Math.round(x + P[i + 4] * e + sway); y = Math.round(y + P[i + 5] * e + fall); c += 0.7 + u;
        }
      }
      if (dim) c = Math.max(c, dim) + dim * 0.35;
      put(x, y, c < 0 ? 0 : (c > 5 ? 5 : c | 0));
    }
  }

  // ---------------------------------------------------------------- 影格：第一次用到才算，存成小畫布；太久沒用到的丟掉
  // 影格要重複用得到才划算（V0.30 量過：一直算新的，畫面會慢一倍）：方向只分 16 個、朝左的用朝右的左右翻過來畫，同樣大小的形狀共用一份
  var HOLD_N = 3, COOL_N = 6, MARK_FADE = 1.5, COOL_T = 1.3;
  var sets = {}, order = [], area = 0, AREA_MAX = [2.5e6, 6e6, 1.2e7], spent = 0, SPEND = 3, baked = 0;
  var now = typeof performance !== 'undefined' && performance.now ? function () { return performance.now(); } : function () { return Date.now(); };
  function quality() { var v = PA && PA.Settings ? PA.Settings.data.quality : 2; return v === 0 || v === 1 ? v : 2; }
  function setOf(shape, o, mat, seed, n, mark) {
    var key = shape + mat + '|' + Math.round(o.r) + ',' + (o.half ? Math.round(o.half * 10) : '') + ',' + (o.th || '') + ',' + (o.a !== undefined ? Math.round(o.a * 100) : '') + ',' + (o.n || '') + (o.thorn ? 't' : '') + (o.gap || '') + (o.dim ? 'd' + o.dim : '') + '|' + seed + '|' + n + (mark ? 'm' : '');
    var s = sets[key];
    if (s) { s.used = tick; return s; }
    s = sets[key] = { key: key, shape: shape, o: o, mat: mat, seed: seed, n: n, mark: mark, px: null, img: null, cols: 1, asked: 0, x0: 0, y0: 0, w: 0, h: 0, used: tick, area: 0 };
    order.push(s);
    return s;
  }
  function prepare(s) {
    var i, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, P = s.px = pixels(s.shape, s.o, s.mat, s.seed, s.mark);
    for (i = 0; i < P.length; i += 7) {
      var dx = P[i + 4], dy = P[i + 5];
      x0 = Math.min(x0, P[i] - 3, P[i] + dx - 3); x1 = Math.max(x1, P[i] + 3, P[i] + dx + 3); y0 = Math.min(y0, P[i + 1] - 3, P[i + 1] + dy - 3); y1 = Math.max(y1, P[i + 1] + 3, P[i + 1] + dy + 5);
    }
    if (x1 < x0) { x0 = y0 = 0; x1 = y1 = 1; }
    s.x0 = Math.floor(x0); s.y0 = Math.floor(y0); s.w = Math.ceil(x1) - s.x0 + 1; s.h = Math.ceil(y1) - s.y0 + 1;
  }
  // 一個殘留的全部影格排成一張圖（一格一格分開存的話，每多一格就要多上傳一張圖，V0.30 量過很貴）。回傳 { data, w, h, cols, fw, fh }
  function strip(s) {
    if (!s.px) prepare(s);
    var N = s.mark ? COOL_N + s.n : HOLD_N + s.n, cols = Math.max(1, Math.min(N, Math.round(Math.sqrt(N * s.h / s.w)))), W = s.w * cols, H = s.h * Math.ceil(N / cols), d = new Uint8ClampedArray(W * H * 4), ramp = MATS[s.mat].ramp.map(hex), i, bx, by;
    var put1 = function (x, y, c) { x -= s.x0; y -= s.y0; if (x < 0 || y < 0 || x >= s.w || y >= s.h) return; var k = ((by + y) * W + bx + x) * 4, r = ramp[c]; d[k] = r[0]; d[k + 1] = r[1]; d[k + 2] = r[2]; d[k + 3] = 255; };
    for (i = 0; i < N; i++) {
      var hold = -1, fade = 0, cool = -1; bx = (i % cols) * s.w; by = Math.floor(i / cols) * s.h;
      if (s.mark) { if (i < COOL_N) cool = i / (COOL_N - 1); else { cool = 1; fade = (i - COOL_N + 1) / (s.n + 1); } } else if (i < HOLD_N) hold = i / HOLD_N; else fade = (i - HOLD_N + 1) / (s.n + 1);
      frame(s.px, s.mat, hold, fade, cool, put1, s.o.dim);
    }
    return { data: d, w: W, h: H, cols: cols };
  }
  function ready1(s, img, w, h, cols) { s.img = img; s.cols = cols; s.area = w * h; area += s.area; baked++; s.px = null; }
  function toCanvas(d, w, h) { var cv = document.createElement('canvas'), g, im; cv.width = w; cv.height = h; g = cv.getContext('2d'); im = g.createImageData(w, h); im.data.set(d); g.putImageData(im, 0, 0); return cv; }
  /*
   * 影格在背景（Web Worker，就是這個檔案自己）算，畫面的執行緒只負責貼。殘留放出來的時候就先去要——爆發那 0.1 秒左右剛好夠它算完。
   * 沒有 Worker（單一檔案的單機版、測試）或 1.5 秒沒回應：在畫面的執行緒算，一幀最多花 SPEND 毫秒
   */
  var lag = 0, wk = null, wkState = 0, wait = {}, waitN = 0;
  function worker() {
    if (wkState) return wk; wkState = 1;
    try {
      if (!SRC || typeof Worker === 'undefined') return null;
      wk = new Worker(SRC); wk.onerror = function () { wk = null; };
      wk.onmessage = function (e) { var m = e.data, s = wait[m.id]; if (!s) return; delete wait[m.id]; lag = Math.max(lag * 0.98, now() - s.t0); if (s.img || sets[s.key] !== s) return; s.x0 = m.x0; s.y0 = m.y0; s.w = m.fw; s.h = m.fh; ready1(s, m.bmp || toCanvas(new Uint8ClampedArray(m.buf), m.w, m.h), m.w, m.h, m.cols); };
    } catch (e) { wk = null; }
    return wk;
  }
  function ask(s) {
    if (s.img || s.asked) return; var k = worker(); if (!k) return;
    s.asked = clock + 1e-6; s.t0 = now(); wait[++waitN] = s;
    k.postMessage({ id: waitN, shape: s.shape, o: s.o, mat: s.mat, def: colorMats[s.mat] ? MATS[s.mat] : null, seed: s.seed, n: s.n, mark: s.mark });
  }
  function image(s) {
    if (s.img) return s.img;
    ask(s); if (wk && clock - s.asked < 1.5) return null;                                    // 還在背景算：先不畫
    if (spent > SPEND) return null;                                                          // 這一幀算太久了：下一幀再算
    var t = now(), o = strip(s); ready1(s, toCanvas(o.data, o.w, o.h), o.w, o.h, o.cols); spent += now() - t;
    return s.img;
  }
  function tidy() {                                                                          // 影格太多：丟掉最久沒用的
    var max = AREA_MAX[quality()], i; if (area <= max) return;
    order.sort(function (a, b) { return b.used - a.used; });
    for (i = order.length - 1; i >= 0 && area > max * 0.7; i--) { if (order[i].used > tick - 120) break; area -= order[i].area; delete sets[order[i].key]; order.pop(); }
  }

  // ---------------------------------------------------------------- 場上的殘留：三組各有上限，滿了就讓最舊的提早開始消散（不會突然不見）
  var MAX = { small: [20, 50, 80], big: [12, 28, 44], mark: [12, 28, 48] }, SCALE = { short: 0.5, std: 1, long: 1.7 };
  var lists = { mark: [], big: [], small: [] }, zones = {}, tick = 0, clock = 0;
  // 裝置跟不上（平均一幀超過 1/45 秒）：殘留自動改用「短」、數量照低品質，跟得上了再恢復。手機掉幀比少幾片碎屑難受
  var ema = 1 / 60, slow = false;
  function feel(real) { if (!(real > 0) || real > 0.3) return; ema += (real - ema) * 0.05; if (slow ? ema < 1 / 55 : ema > 1 / 45) slow = !slow; }
  function level() { return slow ? 0 : quality(); }
  function scale() { var d = PA && PA.Settings ? PA.Settings.data : {}; return level() === 0 ? SCALE.short : (SCALE[d.residue] || 1); }
  function seen(x, y, r) { var F = PA && PA.FX; return !F || F.seen(x, y) || F.seen(x + r, y) || F.seen(x - r, y) || F.seen(x, y + r) || F.seen(x, y - r); }
  function norm(o, shape) {                                                                  // 方向、大小取整到幾種：影格才重複用得到
    var p = { r: Math.max(2, o.r > 40 ? Math.round(o.r / 8) * 8 : Math.round(o.r / 4) * 4) };
    if (o.a !== undefined && shape !== 'pool' && shape !== 'ring' && shape !== 'scorch') { var A = TAU / (shape === 'shaft' ? 32 : 16); p.a = Math.round(wrap(o.a) / A) * A; } else if (shape === 'crack' || shape === 'burst') p.a = 0;
    if (o.half !== undefined) p.half = Math.min(Math.PI, Math.round(o.half * 5) / 5); else if (shape === 'crack') p.half = 9;
    if (o.th) p.th = Math.round(o.th * 2) / 2; else if (shape === 'ring') p.th = 4; else if (shape === 'arc' || shape === 'claw' || shape === 'thrust') p.th = 3;
    if (o.n) p.n = o.n; if (o.thorn) p.thorn = 1; if (o.gap) p.gap = o.gap; if (o.dim) p.dim = o.dim;
    return p;
  }
  function put(kind, shape, o, mark) {
    var L = lists[kind], cap = MAX[kind][level()], i, m = o.m || R.cur && R.cur[mark ? 'mark' : (o.soft ? 'soft' : 'main')] || 'dust', n;
    if (!SHAPES[shape] || (slow && kind === 'small' && shape === 'cone') || !seen(o.x, o.y, o.r)) return null;      // 跟不上的時候，命中噴出去的那一小把先省掉
    if (!MATS[m]) m = byColor(m);
    if ((m === 'blood' || m === 'mist') && PA && PA.Settings && PA.Settings.data.blood === false && (mark || shape === 'cone' || shape === 'pool')) m = 'dust';      // 關掉血液效果：血的殘留換成塵土
    if (L.length >= cap) {                                                                   // 滿了：最舊的（還沒在趕的）先走
      for (i = 0, n = L.length - cap + 1; i < L.length && n > 0; i++) { if (!L[i].rush) hurry(L[i]); n--; }
      if (L.length >= cap * 1.6) L.shift();
    }
    var t = mark ? Math.max(4, Math.min(8, o.t || 6)) * scale() : (o.t || 0.4) * scale(), hold = mark ? 0 : Math.min(o.hold || (t > 1.4 ? 0.25 : (t > 0.6 ? 0.18 : 0.12)), t * 0.5);
    n = mark ? 7 : (t > 1.4 ? 14 : (t > 0.6 ? 10 : 7));
    if (o.r > 64 && !mark) n = Math.round(n * 0.64);                                         // 很大的那幾種：影格少幾格（一整條影格的面積跟半徑的平方走）
    var q = norm(o, shape), flip = false;
    if (q.a !== undefined && Math.abs(q.a) > Math.PI / 2 + 0.01) { q.a = wrap(Math.PI - q.a); flip = true; }
    if (!flip && (q.a === undefined || shape === 'burst' || shape === 'crack')) flip = Math.random() < 0.5;      // 圓的東西隨機翻面，看起來才不會每次都一樣
    var e = { set: setOf(shape, q, m, t > 1.4 || mark ? 1 + (Math.random() * 2 | 0) : 1, n, !!mark), flip: flip, x: Math.round(o.x), y: Math.round(o.y), age: -(o.at || 0), hold: hold, dur: t, mark: !!mark, rush: false, al: o.al || (mark ? 0.85 : 0.9), last: null };
    L.push(e); ask(e.set);
    return e;
  }
  // 提早消散：直接跳到消散的那一段，用 0.4 秒走完
  function hurry(e) {
    e.rush = true;
    var left = e.dur - e.age; if (left <= 0.4) return;
    if (e.mark) { e.dur = e.age + 0.4; e.quick = 0.4; }
    else { var k = e.age <= e.hold ? 0 : (e.age - e.hold) / (e.dur - e.hold), f = 0.4 / Math.max(0.05, 1 - k); e.age = k * f; e.hold = 0; e.dur = f; }
  }
  function frameOf(e) {
    var s = e.set, n = s.n;
    if (e.mark) {
      var ft = e.quick || Math.min(MARK_FADE, e.dur * 0.5), left = e.dur - e.age;
      if (left < ft) return COOL_N + Math.min(n - 1, Math.floor((1 - left / ft) * n));
      return Math.min(COOL_N - 1, Math.floor(e.age / COOL_T * COOL_N));
    }
    if (e.age < e.hold) return Math.min(HOLD_N - 1, Math.floor(e.age / e.hold * HOLD_N));
    return HOLD_N + Math.min(n - 1, Math.floor((e.age - e.hold) / (e.dur - e.hold) * n));
  }

  var R = {
    MATS: MATS, SHAPES: SHAPES, BY_CHAR: BY_CHAR, pixels: pixels, frame: frame, norm: norm, HOLD_N: HOLD_N, COOL_N: COOL_N, SCALE: SCALE, MAX: MAX,
    cur: null,                                          // 現在這一下是誰打的（那個角色的材質）；game.js 在揮擊、命中前後設好
    byColor: byColor, feel: feel,
    // 進場前先把背景執行緒叫起來、算一個小的：第一次啟動要一兩秒，不能等到打起來才開始
    warm: function () { if (!wkState && worker()) wk.postMessage({ id: 0, shape: 'pool', o: { r: 4 }, mat: 'dust', seed: 1, n: 7, mark: false }); },
    // 不用背景執行緒、當場算好（展示頁用：它的時鐘是自己推的，等背景會對不上）
    noWorker: function () { wkState = 1; wk = null; SPEND = 1e9; },
    // 在背景算的那一份：回傳整張影格和它的位置
    job: function (m) { if (m.def) MATS[m.mat] = m.def; var s = { shape: m.shape, o: m.o, mat: m.mat, seed: m.seed, n: m.n, mark: m.mark, px: null }, o = strip(s); o.x0 = s.x0; o.y0 = s.y0; o.fw = s.w; o.fh = s.h; return o; },
    // 一個角色的材質；沒有列在表裡的回傳 null（殘留照那一招自己的顏色）
    of: function (ch, set) { return ch ? (set && BY_CHAR[ch.id + '2']) || BY_CHAR[ch.id] || null : null; },
    // 刀光、技能的殘留；半徑小的、時間短的算「小的」，兩組分開算上限（連射的子彈不會把大招的殘留擠掉）
    add: function (shape, o) { return put(o.t > 0.6 || o.r > 60 ? 'big' : 'small', shape, o, false); },
    mark: function (shape, o) { return put('mark', shape, o, true); },
    /*
     * 會傷人的區域：畫它的時候每一幀叫一次。時間到（傷害結束）的那一刻就轉成殘留；還沒到就消失的（走出視野、被清掉）不留東西——不能洩漏看不到的地方。
     * key 這一塊區域的代號、until 結束的時間、t 現在（同一個時間基準的秒數）、parts [[形狀, 參數], …]
     */
    zone: function (key, until, t, parts) { if (until <= t && !zones[key]) return; var z = zones[key] || (zones[key] = {}); z.until = until; z.at = t; z.parts = parts; z.seen = clock; },
    update: function (dt, real) {
      var k, L, i, w, e; tick++; spent = 0; R.feel(real); clock += real === undefined ? dt : real; if (!(tick & 127)) tidy();
      for (k in zones) {
        var z = zones[k], left = z.until - z.at - (clock - z.seen);
        if (left <= 0) { if (clock - z.seen < 0.4) for (i = 0; i < z.parts.length; i++) { e = z.parts[i]; if (e[2]) R.mark(e[0], e[1]); else R.add(e[0], e[1]); } delete zones[k]; }
        else if (clock - z.seen > 0.12) { if (left < 0.25) { z.until = z.at; } else delete zones[k]; }
      }
      if (dt <= 0) return;
      for (k in lists) { L = lists[k]; for (w = 0, i = 0; i < L.length; i++) { e = L[i]; e.age += dt; if (e.age < e.dur) L[w++] = e; } L.length = w; }
    },
    draw: function (g, cam, vw, vh) {
      var k, L, i, e, s, im;
      for (k in lists) {
        L = lists[k];
        for (i = 0; i < L.length; i++) {
          e = L[i]; if (e.age < 0) continue;
          s = e.set; s.used = tick; im = image(s); if (!im) continue;
          if ((e.x + (e.flip ? 1 - s.x0 - s.w : s.x0) > cam.x + vw || e.y + s.y0 > cam.y + vh || e.x + (e.flip ? 1 - s.x0 : s.x0 + s.w) < cam.x || e.y + s.y0 + s.h < cam.y)) continue;
          var fi = frameOf(e), fx = (fi % s.cols) * s.w, fy = Math.floor(fi / s.cols) * s.h;
          g.globalAlpha = e.al; 
          if (e.flip) { g.save(); g.translate(e.x + 1, 0); g.scale(-1, 1); g.drawImage(im, fx, fy, s.w, s.h, s.x0, e.y + s.y0, s.w, s.h); g.restore(); } else g.drawImage(im, fx, fy, s.w, s.h, e.x + s.x0, e.y + s.y0, s.w, s.h);
        }
      }
      g.globalAlpha = 1;
    },
    reset: function () { lists.mark.length = lists.big.length = lists.small.length = 0; zones = {}; R.cur = null; R.warm(); }, get slow() { return slow; },
    lists: lists, hurry: hurry,
    counts: function () { var n = 0, k; for (k in zones) n++; return { small: lists.small.length, big: lists.big.length, mark: lists.mark.length, zones: n, sets: order.length, area: area, baked: baked, spent: spent, lag: Math.round(lag) }; }
  };
  return R;
});
