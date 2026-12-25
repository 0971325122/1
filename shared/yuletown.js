/*
 * PIXEL ARENA - 都市街區・聖誕版（V0.22，「偷禮物」模式專用的地圖；伺服器與瀏覽器共用）
 *
 * 以 shared/maps.js 的「都市街區」為底：取它的左半邊（停車場、超市、百貨公司、加油站、餐廳、兩條橫街、西路）鏡射到右邊，
 * 所以左右完全對稱，兩隊的路一樣長、掩體一樣多。改掉的只有：公寓拆成兩隊放煙囪的廣場、百貨公司縮短一點、正中央的十字路口之間改成放大聖誕樹的廣場。
 * 原本的都市街區沒有動；這一張不在 shared/maps.js 的清單和輪替裡（選不到、別的模式不會換到），用 PA.MAPS.get('yuletown') 拿。
 * 只寫左半邊，fillM／objM 這一類有 M 的會自動在右半邊放一份鏡射的。紅隊的煙囪在最左邊、冰藍隊的在最右邊。
 *
 * 地磚字元（擋不擋人照 shared/map.js 的規則）：
 *   擋人：'X' 外框的屋頂  '#' 店面的牆
 *   可以走：'.' 馬路（壓過的雪）  ':' 人行道  '+' 石板廣場  '_' 店裡的地板  'c' 停車場、加油站  'g' 花圃的厚雪
 * 畫法在 public/js/yuletown.js。
 *
 * heist（模式用的位置，單位 px，伺服器在 server/heist.js 用）：
 *   stacks   兩隊的煙囪 [{x, y}]（第 0 個紅隊、第 1 個冰藍隊）
 *   spawns   兩隊各自的復活點 [[{x, y}…], […]]
 *   tree     大聖誕樹的中心和樹冠半徑；under = 樹下出現禮物的位置
 *   scatter  散落的位置，兩個一組左右對稱（第 2n 個在左、第 2n+1 個在右）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.MAP_YULETOWN = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var W = 68, H = 46, T = 16;
  function at(x, y) { return { x: x * T, y: y * T }; }
  function mir(x, y) { return { x: (W - x) * T, y: y * T }; }

  // 左半邊的位置（格；中心點）
  var HOME = [5, 23];
  var SPAWN = [2, 18.9, 5.4, 18.6, 8, 20.6, 8, 25.4, 5.4, 27.4, 2, 27.1];
  var SCATTER = [6.6, 10.6, 24, 3.4, 19, 8.4, 24.4, 14.2, 18.6, 25.4, 24.4, 31.6, 19, 42.4, 27, 37.6, 8.4, 40.4, 29.4, 33.6];
  var TREE = [34, 23], TREE_R = 36, RING = 62;

  var heist = { stacks: [at(HOME[0], HOME[1]), mir(HOME[0], HOME[1])], spawns: [[], []], tree: { x: TREE[0] * T, y: TREE[1] * T, r: TREE_R }, under: [], scatter: [] }, i, a;
  for (i = 0; i < SPAWN.length; i += 2) { heist.spawns[0].push(at(SPAWN[i], SPAWN[i + 1])); heist.spawns[1].push(mir(SPAWN[i], SPAWN[i + 1])); }
  for (i = 0; i < SCATTER.length; i += 2) heist.scatter.push(at(SCATTER[i], SCATTER[i + 1]), mir(SCATTER[i], SCATTER[i + 1]));
  for (i = 0; i < 8; i++) { a = (i + 0.5) * Math.PI / 4; heist.under.push({ x: Math.round(heist.tree.x + Math.cos(a) * RING), y: Math.round(heist.tree.y + Math.sin(a) * RING) }); }

  return {
    id: 'yuletown', name: '都市街區（聖誕）', theme: 'yule', W: W, H: H, base: ':', heist: heist,
    build: function (h) {
      var fill = h.fill, set = h.set, obj = h.obj;
      function fillM(x0, y0, x1, y1, c) { fill(x0, y0, x1, y1, c); fill(W - 1 - x1, y0, W - 1 - x0, y1, c); }
      function hollowM(x0, y0, x1, y1, c) { fillM(x0, y0, x1, y1, '#'); fillM(x0 + 1, y0 + 1, x1 - 1, y1 - 1, c || '_'); }
      function objM(type, cx, cy, w, hh, v) { obj(type, cx, cy, w, hh, v || 0); obj(type, W - cx, cy, w, hh, v || 0); }
      function supplyM(x, y) { h.supply(x, y); h.supply(W - x, y); }
      function itemM(x, y, k) { h.item(x, y, k); h.item(W - x, y, k); }
      var i;

      // ---------- 外框 ----------
      fill(0, 0, W - 1, 0, 'X'); fill(0, H - 1, W - 1, H - 1, 'X'); fill(0, 0, 0, H - 1, 'X'); fill(W - 1, 0, W - 1, H - 1, 'X');

      // ---------- 馬路（和都市街區一樣，都是 4 格寬）----------
      fill(1, 13, W - 2, 16, '.');                   // 北街
      fill(1, 29, W - 2, 32, '.');                   // 南街
      fillM(11, 1, 14, 44, '.');                     // 西路、東路
      fill(32, 1, 35, 44, '.');                      // 中央路

      // ---------- 西北：停車場 ----------
      fillM(1, 1, 10, 12, 'c');
      fillM(1, 12, 4, 12, '#'); fillM(9, 11, 10, 12, '#');
      // ---------- 北：超市 ----------
      hollowM(17, 1, 29, 10);
      fillM(22, 10, 24, 10, '_'); fillM(29, 5, 29, 6, '_'); fillM(17, 6, 17, 7, '_');
      // ---------- 西：兩隊的家（原本的公寓拆掉，煙囪在中間，北、東、南都進得來）----------
      fillM(1, 17, 9, 28, '+');
      // ---------- 中：百貨公司（四面都有門，中間是電梯井）----------
      hollowM(16, 18, 25, 27);
      fillM(20, 18, 22, 18, '_'); fillM(19, 27, 21, 27, '_'); fillM(16, 22, 16, 23, '_'); fillM(25, 22, 25, 23, '_');
      fillM(20, 22, 21, 23, '#');
      // ---------- 正中央：大聖誕樹的廣場 ----------
      fill(27, 17, 40, 28, '+');
      // ---------- 西南：加油站（角落是小賣部）----------
      fillM(1, 33, 10, 44, 'c');
      hollowM(1, 40, 6, 44); fillM(6, 41, 6, 42, '_');
      // ---------- 南：餐廳（用餐區和廚房）----------
      hollowM(16, 35, 30, 44);
      fillM(23, 36, 23, 40, '#');
      fillM(18, 35, 19, 35, '_'); fillM(26, 35, 27, 35, '_'); fillM(16, 39, 16, 40, '_'); fillM(30, 39, 30, 40, '_');

      // ================================================================ 物件
      // 煙囪（隊伍的）：前端照位置畫，v = 隊伍
      obj('hearth', HOME[0], HOME[1], 32, 32, 0); obj('hearth', W - HOME[0], HOME[1], 32, 32, 1);
      // 大聖誕樹：三塊疊成八角形，和畫出來的樹冠一樣大（人不會走到樹底下被蓋住）
      obj('xtree', TREE[0], TREE[1], 70, 28, 0); obj('xtree', TREE[0], TREE[1], 28, 70, 1); obj('xtree', TREE[0], TREE[1], 52, 52, 1);

      // ---- 家門口的樹籬：擋住百貨公司側門直射煙囪的視線，兩側都繞得過去 ----
      objM('hedge', 9.6, 23, 10, 40);
      objM('pine', 9.4, 18, 14, 14); objM('pine', 9.4, 28, 14, 14);
      // ---- 停車場 ----
      objM('car', 1.95, 2.05, 14, 30, 0); objM('car', 5.5, 2.05, 14, 30, 2); objM('car', 8.5, 2.05, 14, 30, 1);
      objM('car', 2.05, 6.5, 30, 14, 3); objM('car', 2.05, 9.5, 30, 14, 1);
      // ---- 超市的貨架 ----
      objM('shelf', 21, 4, 14, 62, 0); objM('shelf', 26.5, 8, 14, 60, 1);
      // ---- 百貨公司的櫃台 ----
      objM('shelf', 18.2, 19.45, 38, 10, 1); objM('shelf', 23.6, 26.5, 38, 10, 0);
      // ---- 廣場 ----
      objM('bank', 28.9, 18.6, 28, 12); objM('bank', 28.9, 27.4, 28, 12);
      objM('post', 30.9, 17.7, 6, 6); objM('post', 30.9, 28.3, 6, 6);
      objM('snowman', 27.4, 23, 12, 12);
      // ---- 加油站 ----
      objM('pump', 4, 36.5, 24, 12, 0); objM('pump', 8, 36.5, 24, 12, 1);
      objM('barrel', 8.3, 44.4, 10, 10); objM('crate', 9.6, 44.4, 14, 14, 0);
      // ---- 餐廳 ----
      objM('shelf', 20.4, 38.4, 30, 14, 2); objM('shelf', 26.6, 40.8, 30, 14, 3);
      objM('barrel', 17.4, 43.5, 10, 10); objM('barrel', 29.5, 43.5, 10, 10);
      // ---- 路上的車 ----
      objM('car', 6, 14, 30, 14, 0); objM('car', 24, 15.9, 30, 14, 1);
      objM('car', 8, 31.8, 30, 14, 2); objM('car', 26, 30.2, 30, 14, 0);
      objM('car', 12, 7, 14, 30, 1); objM('car', 13.9, 22, 14, 30, 2); objM('car', 12.1, 38, 14, 30, 0);
      // ---- 中央路兩頭：市集的攤子、雪堆 ----
      objM('stall', 31.4, 4, 34, 18, 1); objM('stall', 31.4, 42.2, 34, 18, 2);
      objM('bank', 31, 10.6, 12, 28); objM('bank', 31, 37, 12, 28);

      // ---------- 重生點（模式用 heist.spawns 分隊；這裡是同一批點，給電腦對手晃和檢查用）----------
      heist.spawns[0].concat(heist.spawns[1]).forEach(function (s) { h.spawn(s.x / T, s.y / T); });

      // ---------- 補給 ----------
      supplyM(18.45, 2.45); supplyM(5.4, 43.4);
      itemM(27.6, 2.8, 'med'); itemM(15.4, 28.2, 'med'); itemM(10.2, 34.4, 'med');
      itemM(18.4, 14.4, 'armor'); itemM(7.4, 7.6, 'ammo'); itemM(28.4, 31.6, 'ammo');
      itemM(23.4, 20, 'throw'); itemM(21.6, 33.8, 'throw');
    }
  };
});
