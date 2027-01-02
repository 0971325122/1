/*
 * PIXEL ARENA - 戰壕（V0.73，對戰地圖；伺服器與瀏覽器共用）
 *
 * 陰天的一次大戰前線，84 × 46 格，左右對稱：只寫左半邊，名字有 M 的工具會自動在右半邊放一份鏡射的。
 *
 *   西 第三道（預備，x 2～5）→ 第二道（支援，x 14～18）→ 第一道（前線，x 23～27）→ 無人區（x 29～54）→ 東邊鏡射
 *   前兩道是折線形的（中間和兩端往前凸）；三道之間南北各有一條折線形的交通壕。戰壕之間的空地從木梯爬出去走得到。
 *
 * 地磚字元（擋不擋人照 shared/map.js 的規則）：
 *   擋人：'X' 外框  '#' 沙袋矮牆（擋人、擋子彈；這個遊戲的牆本來就不擋視線）  '~' 重機槍的射口（擋人、不擋子彈）
 *   可以走：'m' 泥地  'n' 無人區的爛泥  'k' 戰壕底（木板步道）  'l' 木梯、出入口  'p' 積水（只有樣子和腳步濺水，不影響移動）
 *           'w' 鐵絲網（走得過去，但是慢、會受傷）
 * 沙袋牆不是一格一格寫的：先挖戰壕，緊貼著戰壕的泥地自動變成沙袋，再開木梯的缺口。
 *
 * trench（這張地圖才有的規則，單位 px、秒；伺服器在 server/trench.js 用、夢魘在 server/mind-trench.js、畫面在 public/js/trenchwar.js）：
 *   wire     鐵絲網：slow 移動速度倍率、dps 每秒幾點傷害
 *   crater   彈坑：rim 坑緣多寬（px，在這一圈裡走得慢）、slow 坑緣的移動速度倍率、cover 蹲在坑裡的人，坑外射來的子彈傷害倍率
 *   craters  一開始就有的彈坑 [x, y, 半徑]；炮擊炸出來的接在後面（map.war 的清單，每個房間各一份）
 *   mortar   迫擊炮：first 開打後幾秒第一次、every 每隔幾秒一次、shells 一次幾發、inTrench 其中幾發落在戰壕裡、last 幾秒內落完、warn 落地前幾秒出現紅圈、
 *            r 半徑、max 中心傷害、min 邊緣傷害、knock 擊退、credit 幾秒內最後打中他的人得到擊殺、pit 炸出來的彈坑半徑、
 *            near 落點離任何一座出生點至少多遠
 *   gun      重機槍：reach 走到多近可以上槍、arc 射界幾度、damage、rate 每秒幾發、knock 擊退、range 射程、speed 子彈多快、spread 散布（度）、
 *            heat 連續射擊幾秒過熱、cool 過熱之後停火幾秒、rest 不打的時候從滿到零要降溫幾秒、shield 防盾擋正面幾度、push 被推開多遠就算離開槍
 *   guns     兩挺的位置：x, y 槍架、sx, sy 人站的地方、mx 槍口、face 朝哪裡（弧度）
 *   rich     中央那個比較好的補給：heal 回復、armor 護甲、every 幾秒一次、i 第幾個補給箱
 *   nml      無人區的範圍（格）、lines 三道戰壕的名字和範圍（夢魘找躲的地方、俯視圖用）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.MAP_TRENCH = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var W = 84, H = 46, T = 16, CX = W / 2, CY = H / 2, GRID = 64;

  // 左半邊一開始就有的彈坑（格、格、半徑 px）；MID 是中線上的
  var PITS = [31, 8.2, 22, 36.8, 6.6, 28, 31.2, 15.4, 21, 38.4, 14.6, 30, 35.6, 22.9, 25, 31.2, 30.6, 21, 38.4, 31.4, 30, 36.8, 39.4, 28, 31, 37.8, 22];
  var MID = [42, 9.4, 22, 42, 36.6, 22];
  // 戰壕之間的空地也挨過幾發
  var BACK = [10, 6.6, 17, 9.6, 39.2, 17];
  var craters = [], i;
  for (i = 0; i < PITS.length; i += 3) craters.push([PITS[i] * T, PITS[i + 1] * T, PITS[i + 2]], [(W - PITS[i]) * T, PITS[i + 1] * T, PITS[i + 2]]);
  for (i = 0; i < MID.length; i += 3) craters.push([MID[i] * T, MID[i + 1] * T, MID[i + 2]]);
  for (i = 0; i < BACK.length; i += 3) craters.push([BACK[i] * T, BACK[i + 1] * T, BACK[i + 2]], [(W - BACK[i]) * T, BACK[i + 1] * T, BACK[i + 2]]);

  var trench = {
    wire: { slow: 0.5, dps: 3 },
    crater: { rim: 6, slow: 0.7, cover: 0.5 },
    craters: craters,
    mortar: { first: 60, every: 60, shells: 14, inTrench: 3, last: 6, warn: 2, r: 40, max: 60, min: 15, knock: 260, credit: 5, pit: [17, 23], near: 90 },
    gun: { reach: 20, arc: 120, damage: 4, rate: 20, knock: 11, range: 360, speed: 720, spread: 3, heat: 15, cool: 5, rest: 5, shield: 70, push: 12 },
    guns: [
      { x: 28.5 * T, y: CY * T, sx: 27.45 * T, sy: CY * T, mx: 29.3 * T, face: 0 },
      { x: (W - 28.5) * T, y: CY * T, sx: (W - 27.45) * T, sy: CY * T, mx: (W - 29.3) * T, face: Math.PI }
    ],
    rich: { heal: 60, armor: 40, every: 25, i: 2 },
    nml: { x0: 29, y0: 1, x1: 54, y1: 44 },
    tank: { x: CX * T, y: CY * T, w: 74, h: 40 },
    lines: [
      { id: 'front', name: '第一道戰壕', x0: 23, x1: 27 }, { id: 'support', name: '第二道戰壕', x0: 14, x1: 18 }, { id: 'reserve', name: '第三道戰壕', x0: 2, x1: 5 }
    ]
  };

  // 這一排的戰壕往前凸幾格（中間和兩端 2、其餘 0）
  function jut(y) { return y <= 7 || (y >= 18 && y <= 27) || y >= 38 ? 2 : 0; }

  /*
   * 這張地圖的地形（每個房間、每個瀏覽器各一份，接在地圖物件的 war 上）：
   *   list            所有彈坑 [x, y, 半徑]，前 base 個是一開始就有的，後面是這一局炸出來的（只會往後加，cut(n) 只留前 n 個）
   *   add(x, y, r)    多一個彈坑        pitAt(x, y) 站在哪一個彈坑裡（-1 = 沒有）
   *   wired(x, y)     站在鐵絲網上      slow(x, y)  走在這裡的速度倍率（shared/map.js 的 stepPlayer 每一步問，伺服器和移動預測用同一份）
   *   band(x, y)      在第幾道戰壕：0 前線、1 支援、2 預備，-1 = 不在戰壕裡        nml(x, y) 在無人區
   */
  function makeWar(map) {
    var K = trench, C = K.crater, list = [], cell = {}, base;
    function keys(x, y, r, f) { for (var j = Math.floor((y - r) / GRID); j <= Math.floor((y + r) / GRID); j++) for (var k = Math.floor((x - r) / GRID); k <= Math.floor((x + r) / GRID); k++) f(j * 1000 + k); }
    function add(x, y, r) { var n = list.push([x, y, r]) - 1; keys(x, y, r + C.rim, function (q) { (cell[q] || (cell[q] = [])).push(n); }); return n; }
    function near(x, y) { return cell[Math.floor(y / GRID) * 1000 + Math.floor(x / GRID)]; }
    function tile(x, y) { var row = map.tiles[Math.floor(y / T)]; return row ? row[Math.floor(x / T)] : 'X'; }
    function pitAt(x, y) { var l = near(x, y), n, o; if (l) for (n = 0; n < l.length; n++) { o = list[l[n]]; if ((x - o[0]) * (x - o[0]) + (y - o[1]) * (y - o[1]) < o[2] * o[2]) return l[n]; } return -1; }
    function slow(x, y) {
      if (tile(x, y) === 'w') return K.wire.slow;
      var l = near(x, y), n, o, d; if (!l) return 1;
      for (n = 0; n < l.length; n++) {                     // 坑緣：只有這一圈慢；被別的坑蓋過去的那一段不算
        o = list[l[n]]; d = Math.sqrt((x - o[0]) * (x - o[0]) + (y - o[1]) * (y - o[1])); if (d > o[2] || d < o[2] - C.rim) continue;
        for (var q = 0; q < l.length; q++) if (q !== n && Math.sqrt((x - list[l[q]][0]) * (x - list[l[q]][0]) + (y - list[l[q]][1]) * (y - list[l[q]][1])) < list[l[q]][2] - C.rim) return 1;
        return C.slow;
      }
      return 1;
    }
    K.craters.forEach(function (o) { add(o[0], o[1], o[2]); }); base = list.length;
    return {
      K: K, list: list, base: base, add: add, pitAt: pitAt, slow: slow,
      cut: function (n) { if (list.length <= n) return; list.length = n; for (var q in cell) cell[q] = cell[q].filter(function (k) { return k < n; }); },      // 只留前 n 個
      wired: function (x, y) { return tile(x, y) === 'w'; },
      band: function (x, y) { var c = tile(x, y); if (c !== 'k' && c !== 'l') return -1; var tx = x / T; if (tx > CX) tx = W - tx; return tx < 7 ? 2 : tx < 12 ? -1 : tx < 20 ? 1 : tx < 29 ? 0 : -1; },
      nml: function (x) { return x >= K.nml.x0 * T && x < (K.nml.x1 + 1) * T; }
    };
  }

  return {
    id: 'trench', name: '戰壕', theme: 'trench', W: W, H: H, base: 'm', trench: trench, makeWar: makeWar,
    build: function (h) {
      var fill = h.fill, set = h.set, get = h.get, obj = h.obj, x, y, k;
      function setM(tx, ty, c) { set(tx, ty, c); set(W - 1 - tx, ty, c); }
      function fillM(x0, y0, x1, y1, c) { fill(x0, y0, x1, y1, c); fill(W - 1 - x1, y0, W - 1 - x0, y1, c); }
      function objM(type, cx, cy, w, hh, v, v2) { obj(type, cx, cy, w, hh, v || 0); obj(type, W - cx, cy, w, hh, v2 === undefined ? v || 0 : v2); }
      function supplyM(a, b) { h.supply(a, b); h.supply(W - a, b); }
      function spawnM(a, b) { h.spawn(a, b); h.spawn(W - a, b); }
      function itemM(kind, pts) { for (var n = 0; n < pts.length; n += 2) { h.item(pts[n], pts[n + 1], kind); h.item(W - pts[n], pts[n + 1], kind); } }

      // ================================================================ 戰壕
      fill(29, 1, W - 30, H - 2, 'n');                                       // 無人區
      fillM(2, 2, 5, 43, 'k');                                               // 第三道（預備）：直的、寬一格，出生點都在這裡
      for (y = 2; y <= 43; y++) { k = jut(y); fillM(14 + k, y, 16 + k, y, 'k'); fillM(23 + k, y, 25 + k, y, 'k'); }      // 第二道、第一道：折線
      [7, 17, 27, 37].forEach(function (q) { fillM(14, q, 18, q + 1, 'k'); fillM(23, q, 27, q + 1, 'k'); });                // 轉折的地方挖寬，車也轉得過去
      // 交通壕：南北各一條，走到一半轉個彎（南邊是北邊上下顛倒）
      [[6, 10, 10, 12], [9, 10, 11, 16], [10, 14, 13, 16], [17, 10, 20, 12], [18, 10, 20, 16], [18, 14, 22, 16]].forEach(function (b) {
        fillM(b[0], b[1], b[2], b[3], 'k'); fillM(b[0], H - 1 - b[3], b[2], H - 1 - b[1], 'k');
      });
      // 緊貼著戰壕的泥地堆上沙袋
      var wall = [];
      for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
        if (get(x, y) === 'k') continue; var near = false;
        for (var b = -1; b <= 1 && !near; b++) for (var a = -1; a <= 1; a++) if (get(x + a, y + b) === 'k') { near = true; break; }
        if (near) wall.push([x, y]);
      }
      wall.forEach(function (q) { set(q[0], q[1], '#'); });
      fillM(7, 13, 7, 16, '#'); fillM(7, 29, 7, 32, '#');                    // 兩道沙袋中間只剩一格寬的縫：填起來
      // 木梯和出入口（都是兩格寬）
      fillM(6, 4, 6, 5, 'l'); fillM(6, 22, 6, 23, 'l'); fillM(6, 40, 6, 41, 'l');                                     // 第三道 → 後方空地
      fillM(15, 5, 15, 6, 'l'); fillM(15, 20, 15, 21, 'l'); fillM(15, 24, 15, 25, 'l'); fillM(15, 39, 15, 40, 'l');      // 第二道 → 後方空地
      fillM(19, 3, 19, 4, 'l'); fillM(19, 22, 19, 23, 'l'); fillM(19, 41, 19, 42, 'l');                                // 第二道 → 兩道之間
      fillM(24, 5, 24, 6, 'l'); fillM(24, 19, 24, 20, 'l'); fillM(24, 25, 24, 26, 'l'); fillM(24, 39, 24, 40, 'l');      // 兩道之間 → 第一道
      fillM(28, 4, 28, 5, 'l'); fillM(26, 11, 26, 12, 'l'); fillM(28, 19, 28, 20, 'l'); fillM(28, 25, 28, 26, 'l'); fillM(26, 33, 26, 34, 'l'); fillM(28, 40, 28, 41, 'l');      // 第一道 → 無人區
      fillM(27, 9, 28, 16, 'n'); fillM(27, 29, 28, 36, 'n');                 // 第一道往後縮的兩段，前面也是無人區
      fillM(28, 22, 28, 23, '~');                                            // 重機槍的射口

      // ================================================================ 無人區：鐵絲網、積水
      [[32, 3, 33, 9], [32, 12, 33, 17], [32, 28, 33, 33], [32, 36, 33, 42], [38, 9, 39, 10], [38, 35, 39, 36], [37, 18, 38, 19], [37, 26, 38, 27]].forEach(function (q) { fillM(q[0], q[1], q[2], q[3], 'w'); });
      [[34, 11, 36, 12], [35, 33, 36, 34], [30, 20, 31, 20], [39, 41, 41, 42], [40, 3, 41, 4], [9, 21, 11, 22], [20, 7, 21, 8], [20, 36, 21, 37]].forEach(function (q) { fillM(q[0], q[1], q[2], q[3], 'p'); });
      // ---- 外框 ----
      fill(0, 0, W - 1, 0, 'X'); fill(0, H - 1, W - 1, H - 1, 'X'); fill(0, 0, 0, H - 1, 'X'); fill(W - 1, 0, W - 1, H - 1, 'X');
      fillM(1, 1, 1, 44, '#');

      // ================================================================ 擺設
      obj('tank', CX, CY, trench.tank.w, trench.tank.h, 0);                  // 正中央擱淺的坦克：無人區唯一的大掩體
      objM('stump', 30.4, 4.4, 11, 11, 0, 1); objM('stump', 35, 17.2, 11, 11, 1, 2); objM('stump', 40.2, 12.2, 11, 11, 2, 0);
      objM('stump', 35, 28.8, 11, 11, 2, 1); objM('stump', 40.2, 33.8, 11, 11, 0, 2); objM('stump', 30.4, 41.6, 11, 11, 1, 0);
      objM('hedgehog', 34.9, 10, 13, 13, 0); objM('hedgehog', 34.9, 36, 13, 13, 0);
      // 戰壕裡靠牆的東西（留得下兩格寬的路）
      objM('ammo', 2.45, 9.5, 13, 20, 0); objM('ammo', 2.45, 36.5, 13, 20, 1); objM('stove', 5.5, 17, 12, 13, 0); objM('bunk', 2.45, 28.4, 13, 28, 0); objM('bunk', 2.45, 20, 13, 28, 1);
      objM('ammo', 14.45, 12.6, 13, 20, 1); objM('ammo', 14.45, 33.4, 13, 20, 0); objM('crate', 25.5, 15.2, 12, 12, 0); objM('crate', 25.5, 30.8, 12, 12, 1);
      objM('ammo', 25.45, 22.95, 13, 20, 0);                                 // 重機槍的彈藥箱
      // 戰壕之間的空地
      objM('howitzer', 9.6, 26.6, 34, 24, 0); objM('tent', 9.4, 18.6, 30, 22, 0); objM('crates', 8, 2.6, 26, 15, 0); objM('crates', 8, 43.3, 26, 15, 1);
      objM('barrel', 11.6, 7.9, 9, 9, 0); objM('barrel', 11.6, 37.6, 9, 9, 0); objM('stump', 21.3, 28.6, 11, 11, 2, 0); objM('stump', 21.2, 2.4, 11, 11, 0, 1); objM('stump', 21.2, 43.4, 11, 11, 1, 2);

      // ================================================================ 補給、重生點、物品
      supplyM(17.9, 27.3);                                                   // 第二道各一處
      h.supply(CX, CY - 2.0);                                                // 坦克殘骸北側：比較好的那一處（trench.rich）
      spawnM(3.5, 3.2); spawnM(4.7, 6.4); spawnM(4.7, 10.6); spawnM(3.2, 13.8); spawnM(4.9, 19.6); spawnM(4.2, 22.9); spawnM(4.9, 26.3); spawnM(3.2, 31.9); spawnM(4.7, 35.2); spawnM(4.7, 39.4); spawnM(3.5, 42.7);

      itemM('weapon', [8.4, 7.4, 20.5, 24.6, 30.4, 24.8, 36.8, 41.6]);
      itemM('ammo', [15.4, 9.6, 15.4, 36.2, 24.4, 13.2]);
      itemM('med', [24.4, 32.4, 26, 3.4, 17, 19.2, 36.6, 23]);
      itemM('armor', [21, 20.4, 9.5, 8.4]);
      itemM('throw', [26, 42.4, 9.4, 37.4, 20.6, 5.6, 36.7, 6.5]);
    }
  };
});
