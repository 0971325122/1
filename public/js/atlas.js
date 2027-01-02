/*
 * PIXEL ARENA - 角色圖集的像素（V0.74）：哪個角色的圖由哪個檔案算、算好之後怎麼做出全白、黑影、金光三張剪影。
 * 只算像素、不碰 canvas，所以三個地方共用同一份：畫面（sprites.js，貼到 canvas 上）、背景執行緒（quartworker.js，先算好再交出來）、伺服器（server/index.js，用 FILES 算每個檔案的版本）。
 *   kind(look)            這個外觀是哪一種：{ m 模組名、f 檔案、e 黑影的邊、i 黑影的裡面、flag 圖集上的記號 }；不是大張圖集的角色（小圖、用到才算的）回傳 null
 *   build(look, lv)       算整張圖集（要先載入 f 那幾個檔案）
 *   paint(look, T)        → { white, dark, halo, ix, pal }：剪影的像素，和「每個像素是第幾種顏色」（超過 255 種是 null，見 sprites.js 的 cellPixels）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else { root.PA = root.PA || {}; root.PA.Atlas = factory(root.PA); }
})(typeof self !== 'undefined' ? self : this, function (PA) {
  'use strict';
  function K(m, f, e, i, flag) { return { m: m, f: f, e: e, i: i, flag: flag, quart: false }; }
  function Q(m, f) { return { m: m, f: ['skinwalker.js', 'figure.js'].concat(f), quart: true }; }
  // 48×48 以上的角色（look.tall），照頭部造型分
  var TALL = {
    headless: K('Rider', ['rider.js'], [95, 180, 255], [10, 16, 36], 'rider'),                                // 無頭騎士（V0.11）：同一張圖集裡有走路和騎馬兩組姿勢；黑影的邊是幽藍的
    succubus: K('Lilim', ['lilim.js'], [255, 111, 181], [26, 10, 30], 'lilim'),                               // 魅魔（V0.12）：兩個型態的姿勢；粉紅的邊
    marksman: K('Marksman', ['marksman.js'], [63, 107, 255], [8, 12, 30], 'marksman'),                        // 魔彈射手（V0.16）：藍的邊
    skinwalker: K('Skinwalker', ['skinwalker.js'], [154, 58, 50], [24, 12, 12], 'skinwalker'),                // 皮行者（V0.17）：乾掉的血
    serpent: K('Serpent', ['serpent.js'], [87, 216, 192], [8, 16, 36], 'serpent'),                            // 環繞世界之蛇（V0.19，俯視的那一張）：青綠的邊
    yulefiend: K('Yulefiend', ['skinwalker.js', 'yulefiend.js'], [192, 32, 44], [14, 10, 14], 'yulefiend'),   // 聖誕魔人（V0.21）：暗紅的邊
    miko: K('Miko', ['skinwalker.js', 'miko.js'], [255, 74, 58], [20, 8, 12], 'miko'),                        // 巫女（V0.27）：和魂、荒魂兩組姿勢；緋紅的邊
    fortuna: K('Fortuna', ['skinwalker.js', 'fortuna.js'], [232, 189, 82], [20, 18, 24], 'fortuna'),          // 福爾圖娜（V0.33）：金色的邊
    priest: K('Priest', ['priest.js'], [217, 168, 58], [13, 12, 18], ''),                                     // 神父（V0.36）：64×64，金色的邊
    phantom: K('Phantom', ['skinwalker.js', 'phantom.js'], [200, 38, 64], [26, 8, 14], 'phantom'),            // 魅影（V0.43）：暗紅的邊
    maestro: K('Maestro', ['skinwalker.js', 'maestro.js'], [127, 166, 232], [8, 10, 20], 'maestro'),          // 樂團指揮（V0.47）：銀藍的邊
    banshee: K('Banshee', ['skinwalker.js', 'banshee.js'], [143, 196, 236], [11, 9, 16], 'banshee'),          // 女妖（V0.51）：淡藍的邊
    rose: K('Rose', ['skinwalker.js', 'rose.js'], [255, 143, 176], [30, 8, 16], 'rose'),                      // 快樂玫瑰（V0.62）：粉紅的邊
    lindworm: K('Wyrm', ['skinwalker.js', 'wyrm.js'], [127, 208, 74], [10, 20, 12], 'wyrm'),                  // 林德蠕龍（V0.63）：只有頭和前爪，身體另外畫；後一半是龍鱗掉光的樣子；毒液的綠
    hound: K('Hound', ['hound.js'], [138, 92, 200], [14, 10, 24], 'hound'),                                   // 獵犬（V0.64）：64×64，車身和砲塔朝同一邊的圖（對戰裡由 kennel.js 分開畫）
    lunar: K('Lunar', ['skinwalker.js', 'lunar.js'], [188, 216, 255], [12, 15, 26], 'lunar'),                 // 月面騎士（V0.66）：月白的邊
    imperial: K('Imperial', ['skinwalker.js', 'imperial.js'], [201, 48, 44], [14, 12, 16], 'imperial'),       // 禁軍（V0.67）：暗紅的邊；tag 留著給暴怒的紅光用
    ruyi: K('Ruyi', ['ruyi.js'], [220, 235, 255], [143, 182, 230], 'ruyi'),                                   // 如意（V0.68）：一團人形的光。身體本來就是全白，所以「閃白」改成閃淡藍；黑影也只是一層半透明的光
    coif: K('Coif', ['skinwalker.js', 'coif.js'], [200, 49, 43], [14, 12, 18], 'coif'),                       // 傷害控制（V0.71）：斧柄的紅（處決的殘影用這一張）
    slick: Q('Vampire', ['vampire.js']), antler: Q('Wendigo', ['wendigo.js']), crown: Q('Lich', ['lich.js']), mask: Q('Blademan', ['blademan.js']),      // 最早的四個角色（V0.37）、歌利亞、歌利亞勇士：剪影第一次用到才在畫面上做
    goliath: Q('Goliath', ['goliath.js']), paragon: Q('Paragon', ['goliath.js', 'paragon.js'])
  }, PLAIN = K('Tall', ['tall.js'], [138, 92, 200], [14, 10, 24], ''), KNIGHT = { m: 'Knight', f: ['knight.js'], knight: true, quart: false };
  var FLAGS = ['rider', 'lilim', 'marksman', 'skinwalker', 'serpent', 'yulefiend', 'miko', 'fortuna', 'phantom', 'banshee', 'rose', 'hound', 'wyrm', 'lunar', 'imperial', 'ruyi', 'coif'];      // maestro 排在後面（sprites.js 照原本的順序放）

  function kind(look) {
    if (!look) return null; if (look.knight) return KNIGHT;
    if (!look.tall || look.head === 'veil') return null;      // 食腐者之王：用到哪一格才算哪一格
    return Object.prototype.hasOwnProperty.call(TALL, look.head) ? TALL[look.head] : PLAIN;
  }
  function build(look, lv) { var k = kind(look), M = PA[k.m]; return k.quart ? M.maker(look, lv).done() : M.build(look); }

  function index(data) {
    var n = data.length / 4, ix = new Uint8Array(n), pal = new Uint8ClampedArray(1024), pm = {}, pn = 1, last = -1, li = 0, i, k, c;
    for (i = 0; i < n; i++) {
      k = i * 4; if (!data[k + 3]) continue; c = (data[k] << 16) | (data[k + 1] << 8) | data[k + 2];
      if (c !== last) { last = c; li = pm[c]; if (!li) { if (pn > 255) return { ix: null, pal: null }; li = pm[c] = pn++; pal[li * 4] = data[k]; pal[li * 4 + 1] = data[k + 1]; pal[li * 4 + 2] = data[k + 2]; pal[li * 4 + 3] = 255; } }
      ix[i] = li;
    }
    return { ix: ix, pal: pal };
  }
  // 全白的剪影、黑影（裡面一種顏色，邊上一圈另一種；每一格的邊界也算邊）
  function silhouettes(T, k) {
    var W = T.w, n = T.cell, total = W * T.h, S = T.solid, ry = k.flag === 'ruyi', w = new Uint8ClampedArray(total * 4), d = new Uint8ClampedArray(total * 4), i, j, x, y, edge, c;
    for (i = 0; i < total; i++) {
      if (!S[i]) continue;
      j = i * 4; x = i % W % n; y = ((i / W) | 0) % n;
      w[j] = w[j + 1] = w[j + 2] = w[j + 3] = 255; if (ry) { w[j] = 128; w[j + 1] = 178; w[j + 2] = 240; }
      edge = x === 0 || x === n - 1 || y === 0 || y === n - 1 || !S[i - 1] || !S[i + 1] || !S[i - W] || !S[i + W]; c = edge ? k.e : k.i;
      d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = ry ? (edge ? 220 : 120) : 255;
    }
    return { white: w, dark: d, halo: null };
  }
  function hex(c) { var n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  // 重甲騎士（V0.9.5）：全白的剪影，和外圈的金光——每一格各自往外擴（不會擴到隔壁那一格），離剪影 1 / 2 / 3 個像素各一階
  function aura(T, look) {
    var W = T.w, n = T.cell, total = W * T.h, S = T.solid, w = new Uint8ClampedArray(total * 4), h = new Uint8ClampedArray(total * 4), gc = hex(look.glow || '#ffd84a'), lvl = new Uint8Array(total), i, k, x, y, j, pass, marks, from, cx, cy;
    for (i = 0; i < total; i++) if (S[i]) { k = i * 4; w[k] = w[k + 1] = w[k + 2] = w[k + 3] = 255; lvl[i] = 9; }
    for (pass = 1; pass <= 3; pass++) {
      from = pass === 1 ? 9 : pass - 1; marks = [];
      for (y = 0; y < T.h; y++) for (x = 0; x < W; x++) {
        i = y * W + x; if (lvl[i]) continue; cx = x % n; cy = y % n;
        if ((cx > 0 && lvl[i - 1] === from) || (cx < n - 1 && lvl[i + 1] === from) || (cy > 0 && lvl[i - W] === from) || (cy < n - 1 && lvl[i + W] === from)) marks.push(i);
      }
      for (k = 0; k < marks.length; k++) { lvl[marks[k]] = pass; j = marks[k] * 4; h[j] = gc[0]; h[j + 1] = gc[1]; h[j + 2] = gc[2]; h[j + 3] = pass === 1 ? 120 : (pass === 2 ? 56 : 22); }
    }
    return { white: w, dark: null, halo: h };
  }
  function paint(look, T) {
    var k = kind(look), I = index(T.data), P = k.quart ? { white: null, dark: null, halo: null } : k.knight ? aura(T, look) : silhouettes(T, k);
    P.ix = I.ix; P.pal = I.pal; return P;
  }

  var FILES = ['atlas.js'], h; [PLAIN, KNIGHT].concat(Object.keys(TALL).map(function (a) { return TALL[a]; })).forEach(function (t) { t.f.forEach(function (f) { if (FILES.indexOf(f) < 0) FILES.push(f); }); });
  return { kind: kind, build: build, paint: paint, FLAGS: FLAGS, FILES: FILES };
});
