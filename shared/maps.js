/*
 * PIXEL ARENA - V0.2 地圖清單（伺服器與瀏覽器共用）
 *
 * shared/map.js 內建 V0.1 的「都市廢墟」，並提供地圖工廠 ruins.create(def)。
 * 這個檔案用同一個工廠再建四張新地圖，加上歌劇院（V0.54，shared/opera.js）、東京（V0.60，shared/tokyo.js）、戰壕（V0.73，shared/trench.js），然後把八張地圖整理成一份清單：
 *   list   地圖陣列（依 order 的順序）      order  地圖 id 的順序（選圖、輪替都照這個）
 *   byId   用 id 查地圖                     get(id) 查不到就回傳都市廢墟
 *   劇本的地圖（V0.13，extra）不在 list／order／byId 裡：選不到、不輪替、不套用下面的規則。
 *   get(id) 找得到它；fresh(id) 每次給一份全新的（門的狀態各自獨立，伺服器每個劇本房間一份）
 *   V0.54：room(id) = 給一個房間用的那一份：有東西會變的地圖（歌劇院掉下來的水晶燈）每個房間各一份，其他的大家共用
 *   V0.22：only = 某個模式專用的對戰地圖（聖誕街區，shared/yuletown.js）。一樣選不到、不輪替，但照對戰地圖的規則檢查
 *
 * 四張新地圖的版面各不相同（不是換皮）：
 *   city        都市街區  完整的棋盤式街道：兩條橫街、三條縱路，店面可以進出，中間有公園
 *   warehouse   工業倉庫  一整間大倉庫（貨櫃長巷、棧板區、機房、辦公室）加南邊的裝卸場
 *   base        軍事基地  有圍牆的營區在中間，外面一圈草地；四個大門加兩個破口
 *   underground 地下設施  岩層裡挖出來的環狀走廊加十字通道，正中央是反應爐大廳
 *
 * 寫地圖的規則（tools/check-map.js 會逐條檢查，改完地圖請跑 npm run check:map）：
 *   - 外框一圈全部實心；所有可以走的地方都要互相走得到，不能有封死的口袋
 *   - 門與通道至少 2 格寬；物件要嘛貼牆（縫隙小到人過不去），要嘛留 2 格以上
 *   - 重生點至少 20 個、分散在整張圖、旁邊 5 格內要有掩體、彼此至少隔 3 格
 *   - 補給箱 4～6 個；物品點至少 武器 6、彈藥 4、急救 4、護甲 2、投擲物 4
 * 座標單位是「格」（16 px），物件、重生點、物品點的座標是中心點，可以帶小數。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map.js'), require('./pass.js'), require('./yuletown.js'), require('./opera.js'), require('./casino.js'), require('./tokyo.js'), require('./shrine.js'), require('./trench.js'));
  else { root.PA = root.PA || {}; root.PA.MAPS = factory(root.PA.MAP_ENGINE, root.PA.MAP_PASS, root.PA.MAP_YULETOWN, root.PA.MAP_OPERA, root.PA.CASINO, root.PA.MAP_TOKYO, root.PA.MAP_SHRINE, root.PA.MAP_TRENCH); }
})(typeof self !== 'undefined' ? self : this, function (ruins, PASS, YULETOWN, OPERA, CASINO, TOKYO, SHRINE, TRENCH) {
  'use strict';

  // ---------- 各地圖共用的小工具 ----------
  // 外框一圈實心
  function border(h, c) {
    h.fill(0, 0, h.W - 1, 0, c); h.fill(0, h.H - 1, h.W - 1, h.H - 1, c);
    h.fill(0, 0, 0, h.H - 1, c); h.fill(h.W - 1, 0, h.W - 1, h.H - 1, c);
  }
  // 2x2 的木箱堆（四個箱子幾乎貼在一起，人穿不過去）
  function stack(h, cx, cy) {
    h.crate(cx - 0.4, cy - 0.4, 0); h.crate(cx + 0.4, cy - 0.4, 1);
    h.crate(cx - 0.4, cy + 0.4, 1); h.crate(cx + 0.4, cy + 0.4, 0);
  }
  // 一排頭尾相接的橫向貨櫃：從 cx 開始往右排 n 個
  function rowH(h, cx, cy, n, v) { for (var i = 0; i < n; i++) h.containerH(cx + i * 2.25, cy, (v + i) % 4); }
  // 一排頭尾相接的直向貨櫃：從 cy 開始往下排 n 個
  function rowV(h, cx, cy, n, v) { for (var i = 0; i < n; i++) h.containerV(cx, cy + i * 2.25, (v + i) % 4); }
  // 一排沙包（橫向 / 直向），每個沙包剛好相接
  function sandRowH(h, cx, cy, n) { for (var i = 0; i < n; i++) h.sandH(cx + i * 1.125, cy); }
  function sandRowV(h, cx, cy, n) { for (var i = 0; i < n; i++) h.sandV(cx, cy + i * 1.125); }
  // 一次放很多個點：pts = [x0, y0, x1, y1, ...]
  function spawns(h, pts) { for (var i = 0; i < pts.length; i += 2) h.spawn(pts[i], pts[i + 1]); }
  function items(h, kind, pts) { for (var i = 0; i < pts.length; i += 2) h.item(pts[i], pts[i + 1], kind); }

  // ================================================================== 地圖二：都市街區
  // 完整的街區：兩條橫街（北街、南街）和三條縱路（西路、中央路、東路）切出 4x3 個街廓。
  // 建築都貼著外框蓋，所以沒有只有一格寬的後巷；每間店至少兩個門，門寬 2～3 格。
  var CITY = {
    id: 'city', name: '都市街區', theme: 'city', W: 68, H: 46, base: ':',
    build: function (h) {
      var T = h.T, fill = h.fill, hollow = h.hollow, carH = h.carH, carV = h.carV, barH = h.barH, barV = h.barV,
        crate = h.crate, barrel = h.barrel, pillar = h.pillar, supply = h.supply;
      border(h, 'X');

      // ---------- 馬路（都是 4 格寬）----------
      fill(1, 13, 66, 16, '.');    // 北街
      fill(1, 29, 66, 32, '.');    // 南街
      fill(11, 1, 14, 44, '.');    // 西路
      fill(32, 1, 35, 44, '.');    // 中央路
      fill(53, 1, 56, 44, '.');    // 東路

      // ---------- 西北街廓：停車場 ----------
      fill(1, 1, 10, 12, 'c');
      fill(1, 12, 4, 12, '#');                       // 南側矮牆（留 4 格寬的出入口）
      fill(9, 11, 10, 12, '#');                      // 轉角的收費亭
      carV(1.95, 2.05, 0); carV(5.5, 2.05, 2); carV(8.5, 2.05, 1);   // 車頭頂著北牆停
      carH(2.05, 6.5, 3); carH(2.05, 9.5, 1);                       // 車頭頂著西牆停

      // ---------- 北側中左街廓：超市 ----------
      hollow(17, 1, 29, 10, '_');
      fill(22, 10, 24, 10, '_');                     // 南邊正門（3 格）
      fill(29, 5, 29, 6, '_');                       // 東側門
      fill(17, 6, 17, 7, '_');                       // 西側門
      crate(21, 2.5, 0); crate(21, 3.5, 1); crate(21, 4.5, 0); crate(21, 5.5, 1);       // 貨架：貼北牆往下
      crate(26.5, 6.5, 1); crate(26.5, 7.5, 0); crate(26.5, 8.5, 1); crate(26.5, 9.5, 0); // 貨架：貼南牆往上
      supply(18.45, 2.45);

      // ---------- 北側中右街廓：兩間小店，中間夾一條死巷 ----------
      hollow(37, 1, 43, 10, '_');                    // 便利商店
      fill(39, 10, 40, 10, '_'); fill(43, 5, 43, 6, '_');
      hollow(46, 1, 51, 10, '_');                    // 藥局
      fill(48, 10, 49, 10, '_'); fill(46, 6, 46, 7, '_');
      crate(38.5, 2.5, 0); crate(42.5, 9.5, 1); crate(50.5, 2.5, 1); crate(47.5, 9.5, 0);
      barrel(44.35, 1.35); barrel(44.95, 1.35); barrel(45.55, 1.4);   // 巷底的垃圾桶

      // ---------- 東北街廓：派出所（門口停一台警車）----------
      hollow(58, 1, 66, 9, '_');
      fill(61, 9, 62, 9, '_'); fill(58, 5, 58, 6, '_');
      fill(63, 2, 63, 5, '#');                       // 拘留室隔間
      crate(59.5, 2.5, 0);
      carH(60, 12.6, 2);

      // ---------- 西側街廓：公寓（中間一道隔間牆）----------
      hollow(1, 18, 9, 27, '_');
      fill(5, 19, 5, 23, '#');
      fill(9, 21, 9, 22, '_');                       // 東門
      fill(2, 18, 3, 18, '_');                       // 北門
      fill(7, 27, 8, 27, '_');                       // 南門
      crate(2.5, 26.5, 0); crate(8.5, 19.5, 1);

      // ---------- 中左街廓：百貨公司（四面都有門，中央是電梯井）----------
      hollow(16, 18, 30, 27, '_');
      fill(22, 18, 24, 18, '_'); fill(22, 27, 24, 27, '_');
      fill(16, 22, 16, 23, '_'); fill(30, 22, 30, 23, '_');
      fill(22, 22, 24, 23, '#');                     // 電梯井：擋住四個門互相對望的直線
      crate(19.5, 19.5, 0); crate(20.5, 19.5, 1); crate(26.5, 26.5, 1); crate(27.5, 26.5, 0);   // 貼牆的櫃台
      pillar(19.5, 24.5); pillar(27.5, 21.5);
      supply(17.6, 26.4);

      // ---------- 中右街廓：公園（草地、十字步道、噴水池、池塘）----------
      fill(36, 17, 52, 28, 'g');
      fill(36, 22, 52, 23, '+'); fill(44, 17, 45, 28, '+');
      fill(42, 20, 47, 25, '+');
      fill(44, 22, 45, 23, '~');                     // 噴水池
      fill(38, 25, 40, 26, '~');                     // 池塘
      fill(50, 25, 51, 26, '#');                     // 小涼亭（實心）
      pillar(39, 19.8); pillar(50.5, 19); pillar(41.5, 27.6); pillar(48.5, 18.2); pillar(37.5, 23.9);   // 樹
      barH(43, 20.3); barH(47, 25.7); barV(42.3, 24.4); barV(47.7, 21);   // 長椅
      supply(45, 21.2);

      // ---------- 東側街廓：銀行（東南角是金庫）----------
      hollow(58, 18, 66, 27, '_');
      fill(58, 22, 58, 23, '_'); fill(61, 18, 62, 18, '_');
      fill(62, 23, 65, 23, '#'); fill(62, 24, 62, 26, '#');
      fill(62, 24, 62, 25, '_');                     // 金庫門
      crate(65.5, 19.5, 0); crate(59.5, 26.5, 1);

      // ---------- 西南街廓：加油站（西南角是小賣部）----------
      fill(1, 33, 10, 44, 'c');
      hollow(1, 40, 6, 44, '_');
      fill(6, 41, 6, 42, '_');
      h.machine(4, 36.5, 0); h.machine(8, 36.5, 1);   // 加油機
      barrel(7.4, 44.6); barrel(8, 44.6); crate(9.5, 44.5, 0);
      supply(5.4, 43.4);

      // ---------- 南側中左街廓：餐廳（用餐區與廚房）----------
      hollow(16, 35, 30, 44, '_');
      fill(23, 36, 23, 40, '#');
      fill(18, 35, 19, 35, '_'); fill(26, 35, 27, 35, '_');
      fill(16, 39, 16, 40, '_'); fill(30, 39, 30, 40, '_');
      crate(20.5, 38.5, 0); crate(26.5, 40, 1);
      barrel(17.4, 43.6); barrel(29.6, 43.6);

      // ---------- 南側中右街廓：露天市場 ----------
      fill(36, 33, 52, 44, '+');
      crate(38.5, 36, 0); crate(39.5, 36, 1); crate(40.5, 36, 0);
      crate(46.5, 36, 1); crate(47.5, 36, 0); crate(48.5, 36, 1);
      crate(42.5, 40, 0); crate(43.5, 40, 1); crate(44.5, 40, 0);
      h.containerH(39.5, 44.5, 0); h.containerH(49, 44.5, 2);
      carV(51.4, 39, 3);
      barrel(45.6, 36); barrel(37, 40.4);
      supply(44, 37.6);

      // ---------- 東南街廓：修車廠（北邊是 3 格寬的鐵捲門）----------
      hollow(58, 35, 66, 44, '_');
      fill(60, 35, 62, 35, '_'); fill(58, 39, 58, 40, '_');
      carV(65.4, 37.05, 1);
      h.machine(60, 43.4, 2); crate(65.4, 43.4, 1);
      supply(59.6, 36.6);

      // ---------- 路上的車與路口的護欄 ----------
      carH(6, 14, 0); carH(24, 15.9, 1); carH(44, 14.1, 3); carH(61.5, 15.8, 0);
      carH(8, 31.8, 2); carH(26, 30.6, 0); carH(47.5, 31.4, 1); carH(63, 30.7, 3);
      carV(12, 7, 1); carV(13.9, 23, 2); carV(12.1, 38, 0);
      carV(33, 6, 3); carV(34.4, 21, 0); carV(33.6, 39, 2);
      carV(55.9, 6, 2); carV(54.1, 24, 1); carV(55.8, 40, 3);
      barH(33, 12.7); barH(34.5, 17.3); barV(31.6, 14); barV(36.4, 15.5);
      barH(34.2, 28.7); barH(33, 33.3); barV(31.6, 31); barV(36.4, 30);
      barV(10.6, 15.5); barH(12.5, 28.7); barV(57.4, 14); barH(55, 33.3);
      barrel(15.5, 12.4); barrel(52.4, 17.5); barrel(15.6, 33.5); barrel(57.4, 28.4);

      // ---------- 重生點（店裡、巷子、街角）----------
      spawns(h, [
        6.5, 10.5, 19.5, 8.5, 28, 3, 40.5, 3.5, 48.5, 3.5, 45, 3.5,
        65, 3.5, 65.5, 11, 3.5, 21, 7.5, 25.5, 18, 21.5, 28.5, 25,
        37.5, 18.5, 51.5, 27.5, 64.5, 20.5, 3.5, 42.5, 9.5, 34, 17.8, 42.5,
        28.5, 37, 37, 42, 50.5, 34.5, 61.5, 41, 16, 3, 31.6, 43.2,
        52.2, 11.5, 5, 28.6
      ]);

      // ---------- 路面標線 ----------
      h.mark('dashH', 15 * T - 1, T, 67 * T, 'lane'); h.mark('dashH', 31 * T - 1, T, 67 * T, 'lane');
      h.mark('dashV', 13 * T - 1, T, 45 * T, 'lane'); h.mark('dashV', 34 * T - 1, T, 45 * T, 'lane'); h.mark('dashV', 55 * T - 1, T, 45 * T, 'lane');
      // 斑馬線：中央路的兩個路口四面都畫，西路、東路只畫靠內側那一面
      h.mark('zebraV', 30 * T + 3, 13 * T, 17 * T); h.mark('zebraV', 36 * T + 3, 13 * T, 17 * T);
      h.mark('zebraH', 11 * T + 3, 32 * T, 36 * T); h.mark('zebraH', 17 * T + 3, 32 * T, 36 * T);
      h.mark('zebraV', 30 * T + 3, 29 * T, 33 * T); h.mark('zebraV', 36 * T + 3, 29 * T, 33 * T);
      h.mark('zebraH', 27 * T + 3, 32 * T, 36 * T); h.mark('zebraH', 33 * T + 3, 32 * T, 36 * T);
      h.mark('zebraV', 15 * T + 3, 13 * T, 17 * T); h.mark('zebraV', 15 * T + 3, 29 * T, 33 * T);
      h.mark('zebraV', 51 * T + 3, 13 * T, 17 * T); h.mark('zebraV', 51 * T + 3, 29 * T, 33 * T);
      h.mark('zebraH', 17 * T + 3, 11 * T, 15 * T); h.mark('zebraH', 27 * T + 3, 53 * T, 57 * T);

      // ---------- 物品刷新點 ----------
      items(h, 'weapon', [23.5, 5, 40, 7.5, 3.5, 25.5, 26.5, 20.5, 60, 25, 20.5, 42, 62.5, 42, 45, 26.5]);
      items(h, 'ammo', [45, 8, 7.5, 6, 42, 38, 5.5, 38.8, 66, 30.5]);
      items(h, 'med', [40, 22.5, 48.5, 8, 7.5, 20, 27, 42.5, 63, 10.8]);
      items(h, 'armor', [64.5, 25.5, 59.6, 7.5]);
      items(h, 'throw', [12.5, 14.5, 55, 30.5, 33.5, 27, 34, 10, 49.5, 21, 12.5, 43]);
    }
  };

  // ================================================================== 地圖三：工業倉庫
  // 北邊三分之二是一整間大倉庫（一條東西向、一條南北向的金屬板主通道把它分成四區），
  // 南邊是露天裝卸場；兩邊隔著一道牆，靠四個 3 格寬的裝卸門相通。
  var WAREHOUSE = {
    id: 'warehouse', name: '工業倉庫', theme: 'warehouse', W: 64, H: 44, base: 'c',
    build: function (h) {
      var fill = h.fill, hollow = h.hollow, carH = h.carH, carV = h.carV, barH = h.barH,
        crate = h.crate, barrel = h.barrel, pillar = h.pillar, machine = h.machine, supply = h.supply;
      border(h, '#');

      // ---------- 主通道（金屬板）----------
      fill(11, 15, 62, 17, '=');   // 東西向
      fill(35, 1, 37, 31, '=');    // 南北向

      // ---------- 倉庫南牆與四個裝卸門 ----------
      fill(1, 32, 62, 32, '#');
      fill(7, 32, 9, 32, '='); fill(21, 32, 23, 32, '='); fill(35, 32, 37, 32, '=');

      // ---------- 西側：兩間辦公室 ----------
      fill(1, 1, 9, 9, '_'); fill(10, 1, 10, 10, '#'); fill(1, 10, 10, 10, '#');      // 經理室
      fill(10, 4, 10, 5, '_'); fill(3, 10, 4, 10, '_');
      fill(1, 11, 9, 19, '_'); fill(10, 11, 10, 20, '#'); fill(1, 20, 10, 20, '#');   // 休息室
      fill(10, 14, 10, 15, '_'); fill(6, 20, 7, 20, '_');
      crate(1.5, 1.5, 0); crate(6, 5, 1); crate(9.5, 9.5, 0);
      crate(5, 15, 0); crate(1.5, 19.5, 1); crate(9.5, 11.5, 1);
      supply(9.5, 1.5);

      // ---------- 西南：收貨區（貼西牆疊貨櫃）----------
      h.containerH(2.1, 21.5, 0); h.containerH(2.1, 22.45, 1); h.containerH(2.1, 23.4, 3);
      stack(h, 4, 31.2);
      barrel(10.5, 21.5); barrel(10.5, 22.2);

      // ---------- 西北區：三排橫向貨櫃，缺口互相錯開 ----------
      rowH(h, 14.3, 3.5, 3, 0); rowH(h, 24, 3.5, 4, 2);
      rowH(h, 14.3, 7.5, 4, 1); rowH(h, 26.25, 7.5, 3, 3);
      rowH(h, 14.3, 11.5, 2, 2); rowH(h, 21.5, 11.5, 5, 0);

      // ---------- 東北區：四列直向貨櫃（頂著北牆），東牆邊是機具 ----------
      rowV(h, 41.5, 2.1, 3, 0); rowV(h, 41.5, 11, 2, 2);
      rowV(h, 46.5, 2.1, 2, 1); rowV(h, 46.5, 9.5, 2, 3);
      rowV(h, 51.5, 2.1, 3, 2); rowV(h, 51.5, 11, 2, 0);
      rowV(h, 56.5, 2.1, 4, 3); h.containerV(56.5, 13.2, 1);
      machine(62.25, 1.5, 0); machine(62.25, 6, 1); machine(62.25, 10.5, 2);
      supply(62.6, 13.6);

      // ---------- 西南區：棧板木箱堆與柱子 ----------
      stack(h, 15, 21); stack(h, 20, 21); stack(h, 30, 21);
      stack(h, 15, 26); stack(h, 25, 26); stack(h, 30, 26);
      pillar(17.5, 23.5); pillar(27.5, 23.5); pillar(22.5, 29);
      supply(25, 21);

      // ---------- 東南區：柱列與機房 ----------
      pillar(40.5, 20.5); pillar(44.5, 20.5); pillar(40.5, 25.5); pillar(44.5, 25.5);
      stack(h, 42.5, 31.2);
      hollow(47, 20, 63, 32, '=');                   // 機房（南牆就是倉庫南牆，東牆就是外牆）
      fill(47, 24, 47, 26, '=');                     // 西門
      fill(52, 20, 54, 20, '=');                     // 北門
      fill(54, 32, 56, 32, '=');                     // 第四個裝卸門，直接開在機房裡
      machine(59, 21.5, 0); machine(59, 22.4, 1); machine(59, 27.6, 2); machine(59, 28.5, 0);
      machine(50.5, 30.6, 1); machine(50.5, 31.5, 3);
      pillar(51, 23.5);
      supply(62.4, 21.6);

      // ---------- 主通道上的堆高機與雜物 ----------
      carH(24, 16.4, 1); carH(49, 15.7, 2);
      stack(h, 36.5, 7);
      carV(36.4, 26.5, 3);
      barrel(33.5, 14.2); barrel(34.2, 14.3); barrel(38.6, 18.6);
      crate(12, 17.5, 0);

      // ---------- 南邊裝卸場 ----------
      fill(1, 37, 62, 39, '.');                      // 貨車走的車道
      hollow(56, 38, 63, 43, '_');                   // 東南角的警衛室
      fill(56, 40, 56, 41, '_'); fill(58, 38, 59, 38, '_');
      h.containerV(19.5, 34.1, 0); carV(19.5, 36.2, 0);     // 靠在裝卸門旁的貨車（貨櫃 + 車頭）
      h.containerV(33, 34.1, 2); carV(33, 36.2, 2);
      h.containerV(48, 34.1, 1); carV(48, 36.2, 1);
      carH(4, 33.5, 3);
      rowH(h, 12, 42.4, 2, 1); rowH(h, 12, 41.5, 2, 3);     // 貼南牆的貨櫃堆
      rowH(h, 40, 42.4, 3, 0);
      h.containerV(28.5, 41.9, 2);
      barH(8, 35.6); barH(22, 35.6); barH(36, 35.6); barH(55, 35.6);
      barrel(26, 33.4); barrel(26.7, 33.4); barrel(52.3, 42.5); barrel(1.5, 38);
      crate(44.5, 36.5, 1); crate(10.5, 39.6, 0);
      supply(30.5, 40.6);

      // ---------- 重生點 ----------
      spawns(h, [
        4, 3.5, 8, 7.5, 3, 13, 8, 18, 8.5, 26, 12, 2,
        33.2, 9.5, 21.4, 3.5, 39.3, 2.2, 59.5, 5, 49, 12.5, 12.5, 23.5,
        32.8, 23.5, 22.5, 21, 39.2, 30.5, 49, 22, 61.5, 30.5, 2, 41.5,
        25.5, 41.5, 36.5, 41.6, 61, 41.5, 61, 34.5, 12, 34.5, 53.8, 13
      ]);

      // ---------- 物品刷新點 ----------
      items(h, 'weapon', [5, 7.5, 23.6, 7.5, 49, 6, 22.5, 26, 55, 26.5, 36.5, 20, 15.5, 38, 59.5, 39.8]);
      items(h, 'ammo', [12, 13, 33, 5.5, 54, 8, 42.5, 23, 2, 34.5]);
      items(h, 'med', [5, 12.5, 44, 8.5, 12.5, 30.5, 61, 26, 40.5, 38]);
      items(h, 'armor', [2.5, 8.5, 53, 30.5]);
      items(h, 'throw', [36.5, 12, 27.5, 16, 44, 16, 8.5, 29, 30.5, 34.5, 54, 40.5]);
    }
  };

  // ================================================================== 地圖四：軍事基地
  // 中間是一圈圍牆圍起來的營區，外面留一圈 4～5 格寬的草地可以繞。
  // 四個大門故意不對稱（北門偏東、南門偏西），另外北牆和南牆各有一個破口。
  var BASE = {
    id: 'base', name: '軍事基地', theme: 'base', W: 70, H: 46, base: 'g',
    build: function (h) {
      var fill = h.fill, hollow = h.hollow, carH = h.carH, carV = h.carV, barH = h.barH, barV = h.barV,
        crate = h.crate, barrel = h.barrel, pillar = h.pillar, machine = h.machine, supply = h.supply;
      border(h, 'X');

      // ---------- 圍牆與營區地面 ----------
      fill(6, 5, 63, 40, '#');
      fill(7, 6, 62, 39, 's');
      // 大門（4 格寬）與門外的引道
      fill(46, 5, 49, 5, '.'); fill(46, 1, 49, 4, '.');        // 北門
      fill(26, 40, 29, 40, '.'); fill(26, 41, 29, 44, '.');    // 南門
      fill(6, 21, 6, 24, '.'); fill(1, 21, 5, 24, '.');        // 西門
      fill(63, 21, 63, 24, '.'); fill(64, 21, 68, 24, '.');    // 東門
      // 被炸開的破口（2 格寬）
      fill(14, 5, 15, 5, 's'); fill(52, 40, 53, 40, 's');

      // ---------- 營區內的道路 ----------
      fill(7, 21, 29, 24, '.');     // 西門進來
      fill(26, 25, 29, 39, '.');    // 往南門
      fill(46, 6, 49, 20, '.');     // 北門進來
      fill(46, 21, 62, 24, '.');    // 往東門

      // ---------- 中央：閱兵場與停機坪 ----------
      fill(30, 20, 45, 31, 'c');
      fill(35, 23, 40, 28, '+');
      sandRowH(h, 31.5, 20.6, 3); sandRowH(h, 42, 31.4, 3);
      sandRowV(h, 30.6, 27.5, 3); sandRowV(h, 45.4, 22, 3);
      crate(41.5, 22, 0); crate(34, 29.5, 1); barrel(34.8, 29.5);

      // ---------- 崗哨（實心的塔）----------
      fill(7, 6, 8, 7, '#'); fill(7, 38, 8, 39, '#'); fill(61, 38, 62, 39, '#');

      // ---------- 西側：兩棟營房 ----------
      hollow(11, 9, 22, 14, '_');
      fill(15, 14, 16, 14, '_'); fill(22, 11, 22, 12, '_');
      crate(12.5, 10.5, 0); crate(15.5, 10.5, 1); crate(18.5, 10.5, 0); crate(21.5, 10.5, 1);     // 床鋪（貼北牆）
      hollow(11, 27, 22, 32, '_');
      fill(17, 27, 18, 27, '_'); fill(22, 29, 22, 30, '_');
      crate(12.5, 31.5, 1); crate(15.5, 31.5, 0); crate(18.5, 31.5, 1); crate(21.5, 31.5, 0);     // 床鋪（貼南牆）
      // 營房之間的操場
      sandRowH(h, 11.5, 17.6, 3); sandRowV(h, 19, 15.6, 2);
      barH(23.5, 19); barrel(7.35, 18.4);
      // 西南：物資堆置場
      rowH(h, 12.5, 35.5, 2, 0); h.containerH(12.5, 36.45, 2);
      stack(h, 21, 37); barrel(24.4, 33.5); barrel(24.4, 34.2);
      supply(9.5, 33.5);

      // ---------- 北側：指揮部（東西兩間，中間有隔間牆）----------
      hollow(27, 8, 43, 16, '_');
      fill(35, 9, 35, 12, '#');
      fill(30, 16, 31, 16, '_'); fill(38, 16, 39, 16, '_');
      fill(27, 11, 27, 12, '_'); fill(43, 11, 43, 12, '_');
      machine(28.8, 9.5, 0); machine(42.2, 9.5, 1);
      crate(31.5, 12.5, 0); crate(32.3, 12.5, 1); crate(39.5, 13, 0);
      supply(34.4, 9.6);
      pillar(37.5, 19.6);                                       // 旗桿
      stack(h, 24.5, 12); barrel(24.5, 17.5);

      // ---------- 東北角：軍械庫（貼著圍牆）----------
      hollow(52, 6, 62, 15, '_');
      fill(52, 10, 52, 11, '_'); fill(54, 15, 55, 15, '_');
      crate(61.5, 7.5, 0); crate(61.5, 8.5, 1); crate(61.5, 9.5, 0); crate(61.5, 14.5, 1);
      supply(53.6, 7.6);
      // 油料堆（沙包圍著油桶）
      barrel(58.5, 18); barrel(59.2, 18); barrel(58.8, 18.7);
      sandRowH(h, 57.7, 17, 3); sandRowV(h, 56.9, 17.8, 2);

      // ---------- 東南：車輛停放場 ----------
      fill(46, 28, 61, 37, '.');
      carV(48, 30, 0); carV(51, 30, 1); carV(54, 30, 2); carV(57, 30, 3);
      carV(49.5, 36, 2); carV(55.5, 36, 0);
      carH(59.6, 33.5, 1);
      barrel(46.5, 37.5); barrel(62.6, 28.4);
      supply(46.8, 33);
      sandRowH(h, 52, 26.4, 3);

      // ---------- 南側：通訊站（貼著南牆）----------
      hollow(33, 34, 42, 40, '_');
      fill(37, 34, 38, 34, '_'); fill(33, 36, 33, 37, '_'); fill(42, 36, 42, 37, '_');
      machine(34.8, 39.5, 2); machine(41.2, 39.5, 3);
      supply(37.5, 39.4);

      // ---------- 大門內外的沙包與拒馬 ----------
      sandRowV(h, 9.5, 19.4, 2); sandRowV(h, 9.5, 24.5, 2);        // 西門內
      sandRowV(h, 60.5, 19.4, 2); sandRowV(h, 60.5, 24.5, 2);      // 東門內
      sandRowV(h, 46.3, 8.4, 2); sandRowV(h, 49.7, 12.6, 2);       // 北門內（擺在車道兩側）
      sandRowH(h, 27.4, 36.5, 2); sandRowH(h, 23.6, 39.5, 2);      // 南門內（車道上一道、牆邊一道）
      barH(47.3, 16.5); barH(48.7, 18.4);
      barH(46.6, 1.25); barH(49.4, 3.4); barH(26.6, 42.6); barH(29.4, 44.7);
      barV(3.5, 22); barV(1.25, 24.2); barV(66.5, 22); barV(68.75, 24.2);
      supply(2, 19.4);

      // ---------- 圍牆外的草地：岩石與零星掩體 ----------
      fill(1, 1, 2, 2, 'X'); fill(20, 1, 22, 2, 'X'); fill(58, 3, 60, 4, 'X');
      fill(10, 43, 13, 44, 'X'); fill(40, 41, 42, 42, 'X'); fill(67, 43, 68, 44, 'X');
      fill(1, 10, 2, 12, 'X'); fill(4, 32, 5, 34, 'X');
      fill(67, 12, 68, 15, 'X'); fill(64, 31, 65, 33, 'X');
      fill(34, 3, 36, 4, 'X'); fill(54, 43, 56, 44, 'X');
      crate(9.5, 1.45, 0); crate(10.3, 1.45, 1); crate(30, 1.45, 0); crate(64.45, 8, 1);
      crate(1.45, 38, 0); crate(19, 44.55, 1); crate(47.5, 44.55, 0); crate(66.5, 38, 1);
      barrel(3.5, 16.5); barrel(17.5, 4.7); barrel(41.5, 1.35); barrel(66.5, 18.5); barrel(34, 44.65); barrel(60.5, 41.35);
      sandRowH(h, 13, 1.3, 2); sandRowH(h, 50.5, 44.6, 2); sandRowV(h, 3, 28, 2); sandRowV(h, 66.5, 27.5, 2);

      // ---------- 重生點（牆外一圈 8 個，其餘在營區內）----------
      spawns(h, [
        4, 4, 66, 3.5, 3.5, 42.5, 65.5, 42.5, 26.5, 2.5, 36.5, 43, 3, 14.5, 66.5, 36,
        20, 12.5, 13, 29, 29.5, 14.5, 41.5, 14.5, 54.5, 12.5, 35.5, 36.5,
        11, 7, 9.5, 36.8, 60, 36, 59.5, 26.5, 8.5, 16, 24.5, 8, 51, 18.5,
        44.8, 18, 31.5, 33, 44.5, 38.5, 24.5, 26.5
      ]);

      // ---------- 路面標線（營區內的車道中線）----------
      var T = h.T;
      h.mark('dashH', 23 * T - 1, T, 30 * T, 'lane'); h.mark('dashH', 23 * T - 1, 46 * T, 69 * T, 'lane');
      h.mark('dashV', 28 * T - 1, 25 * T, 45 * T, 'lane'); h.mark('dashV', 48 * T - 1, T, 21 * T, 'lane');

      // ---------- 物品刷新點 ----------
      items(h, 'weapon', [57, 12.5, 31, 10.5, 38.5, 10.5, 17, 12.5, 37.5, 25.5, 39.5, 36.5, 52.5, 33.5, 16, 29.5]);
      items(h, 'ammo', [59.5, 8.5, 15.5, 38, 33, 2, 3.5, 23, 66.5, 23, 40, 43.5]);
      items(h, 'med', [20, 29.5, 13, 12.5, 44.8, 13.5, 60, 31, 3, 6.5, 66.5, 41]);
      items(h, 'armor', [55, 8, 37.5, 38]);
      items(h, 'throw', [15, 19.5, 38, 21.5, 53.5, 19.5, 24.5, 36, 47.5, 38.5, 16, 7]);
    }
  };

  // ================================================================== 地圖五：地下設施
  // 整張圖先填滿岩層，再挖出房間與走廊：外圈是環狀走廊（西廊、東廊、北邊控制室、南邊淹水區），
  // 正中央是反應爐大廳，用四條通道接到外圈；左右兩邊各有三間房間。
  // 冷卻池與積水（'~'）擋人不擋子彈，所以可以隔著水對射。
  var UNDERGROUND = {
    id: 'underground', name: '地下設施', theme: 'underground', W: 64, H: 44, base: 'X',
    build: function (h) {
      var crate = h.crate, barrel = h.barrel, pillar = h.pillar, machine = h.machine, supply = h.supply;
      // 工具 h 只能寫格子、不能讀，所以這張圖自己另外記一份「挖了哪些格子」，最後用來決定哪裡要砌牆
      var m = [], mx, my;
      for (my = 0; my < h.H; my++) { m.push([]); for (mx = 0; mx < h.W; mx++) m[my].push('X'); }
      function fill(x0, y0, x1, y1, c) {
        h.fill(x0, y0, x1, y1, c);
        for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) m[yy][xx] = c;
      }

      // ---------- 外圈走廊（3 格寬）----------
      fill(12, 2, 14, 41, 'c');     // 西廊
      fill(49, 2, 51, 41, 'c');     // 東廊
      fill(15, 4, 20, 6, 'c'); fill(43, 4, 48, 6, 'c');         // 接北邊控制室
      fill(15, 37, 19, 39, 'c'); fill(44, 37, 48, 39, 'c');     // 接南邊淹水區

      // ---------- 北：控制室 ----------
      fill(21, 2, 42, 8, '_');
      machine(25, 2.5, 0); machine(28, 2.5, 1); machine(35.5, 2.5, 2); machine(38.5, 2.5, 0);   // 貼北牆的控制台
      crate(31.5, 5.2, 0); crate(32.3, 5.2, 1);
      pillar(26.5, 6.5); pillar(37.5, 6.5);
      supply(31.9, 2.6);

      // ---------- 中央：反應爐大廳（爐心外面一圈冷卻池）----------
      fill(23, 14, 40, 29, '=');
      fill(28, 19, 35, 24, '~');
      fill(30, 20, 33, 23, '#');
      machine(27.25, 21.5, 0); machine(36.75, 22.5, 1);         // 貼著冷卻池的操作台
      machine(31.5, 18.5, 2); machine(32.5, 25.5, 3);
      pillar(25.5, 16.5); pillar(38.5, 16.5); pillar(25.5, 27.5); pillar(38.5, 27.5);
      crate(23.5, 14.5, 0); crate(40.5, 29.5, 1); crate(40.5, 14.5, 1); crate(23.5, 29.5, 0);
      supply(34.5, 15);

      // ---------- 大廳通往外圈的四條通道（4 格寬）----------
      fill(30, 9, 33, 13, 'c');     // 北
      fill(30, 30, 33, 34, 'c');    // 南
      fill(15, 20, 22, 23, 'c');    // 西
      fill(41, 20, 48, 23, 'c');    // 東
      crate(15.5, 20.5, 0); crate(48.5, 23.5, 1); barrel(30.4, 11); barrel(33.6, 32.5);

      // ---------- 南：淹水區（三個水池，池邊走道 2～3 格寬）----------
      fill(20, 35, 43, 41, 'c');
      fill(22, 37, 26, 38, '~'); fill(37, 37, 41, 38, '~'); fill(29, 39, 34, 41, '~');
      crate(20.5, 41.5, 0); crate(43.5, 41.5, 1); barrel(28.7, 41.5); barrel(35.3, 41.5);
      supply(31.5, 38.4);

      // ---------- 西側三間：實驗室、抽水機房、宿舍 ----------
      fill(2, 2, 10, 11, '_');                       // 實驗室
      fill(11, 5, 11, 7, '_');
      crate(4.5, 5, 0); crate(5.3, 5, 1); crate(6.1, 5, 0);     // 實驗桌
      machine(2.75, 11.5, 1); crate(10.5, 2.5, 1);
      fill(2, 15, 10, 28, 'c');                      // 抽水機房（兩個積水池）
      fill(11, 17, 11, 19, 'c'); fill(11, 24, 11, 26, 'c');
      fill(4, 18, 7, 20, '~'); fill(4, 23, 7, 25, '~');
      machine(2.75, 15.5, 2); machine(10.25, 28.5, 3);
      fill(2, 32, 10, 41, '_');                      // 宿舍
      fill(11, 35, 11, 37, '_');
      crate(2.5, 32.5, 0); crate(2.5, 35.5, 1); crate(2.5, 38.5, 0); crate(2.5, 41.5, 1); crate(10.5, 32.5, 1); crate(10.5, 41.5, 0);
      fill(4, 12, 6, 14, 'c'); fill(5, 29, 7, 31, 'c');         // 三間之間的內部通道
      supply(10.5, 15.5);

      // ---------- 東側三間：倉儲、發電機房、軍械室 ----------
      fill(53, 2, 61, 11, 'c');                      // 倉儲
      fill(52, 5, 52, 7, 'c');
      h.containerH(54.1, 2.5, 0); h.containerH(60.9, 2.5, 2);
      stack(h, 58, 8);
      fill(53, 15, 61, 28, '=');                     // 發電機房
      fill(52, 17, 52, 19, '='); fill(52, 24, 52, 26, '=');
      machine(57.5, 18, 0); machine(57.5, 18.9, 1); machine(57.5, 24.5, 2); machine(57.5, 25.4, 3);
      pillar(55, 21.75); pillar(60, 21.75);
      fill(53, 32, 61, 41, '_');                     // 軍械室
      fill(52, 35, 52, 37, '_');
      crate(61.5, 32.5, 0); crate(61.5, 33.5, 1); crate(61.5, 40.5, 0); crate(61.5, 41.5, 1); crate(56.5, 37, 0);
      fill(56, 12, 58, 14, 'c'); fill(56, 29, 58, 31, 'c');     // 三間之間的內部通道
      supply(53.6, 41.4);

      // ---------- 長走廊上貼牆的雜物（左右交錯，當掩體）----------
      crate(12.5, 10.5, 0); crate(14.5, 15, 1); crate(12.5, 28, 0); crate(14.5, 32.5, 1);
      crate(51.5, 10.5, 1); crate(49.5, 15, 0); crate(51.5, 28, 1); crate(49.5, 32.5, 0);
      barrel(12.4, 2.4); barrel(51.6, 41.6); barrel(17.5, 4.4); barrel(46.5, 39.6);

      // ---------- 把緊貼著房間或走廊的岩層換成牆（'#'），其餘沒用到的地方維持實心岩層 ----------
      var x, y, dx, dy, edge;
      for (y = 1; y < h.H - 1; y++) for (x = 1; x < h.W - 1; x++) {
        if (m[y][x] !== 'X') continue;
        edge = false;
        for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) if (m[y + dy][x + dx] !== 'X') edge = true;
        if (edge) h.set(x, y, '#');
      }

      // ---------- 重生點 ----------
      spawns(h, [
        3.5, 3.5, 9, 9.5, 9.5, 22, 3, 27.5, 5, 34.5, 8.5, 40.5,
        54.5, 10.5, 60.5, 5.5, 54.5, 16.5, 60.5, 27.5, 55, 33.5, 58.5, 40.5,
        22.5, 7.5, 41.5, 4.5, 21, 36, 43, 36, 24.5, 26, 39.5, 17.5,
        13.5, 3.5, 13.5, 40.5, 50.5, 3.5, 50.5, 40.5, 19, 22.5, 45, 21.5
      ]);

      // ---------- 物品刷新點 ----------
      items(h, 'weapon', [7, 8, 57, 5.5, 55, 26.5, 58, 38.5, 31.5, 7.5, 24.5, 22.5, 39.5, 21.5, 31.5, 36.5]);
      items(h, 'ammo', [13.5, 21.5, 50.5, 21.5, 31.5, 11, 31.5, 32, 6, 38]);
      items(h, 'med', [3, 22, 60.5, 20, 24, 5, 40, 5, 28, 36]);
      items(h, 'armor', [58.5, 35, 31.5, 16.5]);
      items(h, 'throw', [18, 5, 46, 38, 31.5, 27.5, 9, 26.5, 13.5, 30, 50.5, 13]);
    }
  };

  var city = ruins.create(CITY);
  var warehouse = ruins.create(WAREHOUSE);
  var base = ruins.create(BASE);
  var underground = ruins.create(UNDERGROUND);

  // V0.54：歌劇院。opera = 水晶燈、面具這些只有這張地圖有的東西；殘骸平常不在
  function makeOpera() { var m = ruins.create(OPERA); m.opera = OPERA.opera; m.doors.forEach(function (d) { m.setDoor(d.id, true); }); return m; }
  // V0.60：東京。tokyo = 樓層、連接、電車；電車平常不在（車身是會開關的矩形，所以每個房間一份）
  function makeTokyo() { var m = ruins.create(TOKYO); m.tokyo = TOKYO.tokyo; m.doors.forEach(function (d) { m.setDoor(d.id, true); }); return m; }
  // V0.73：戰壕。trench = 炮擊、機槍、彈坑的數字；war = 這一份地圖的地形（彈坑會越炸越多，所以每個房間一份）
  function makeTrench() { var m = ruins.create(TRENCH); m.trench = TRENCH.trench; m.war = TRENCH.makeWar(m); m.ground = m.war.slow; m.homes = true; return m; }      // homes：分隊的模式復活也只在自己那一邊
  var list = [ruins, city, warehouse, base, underground, makeOpera(), makeTokyo(), makeTrench()];
  var order = [], byId = {};
  for (var i = 0; i < list.length; i++) { order.push(list[i].id); byId[list[i].id] = list[i]; }

  // 劇本的地圖（V0.13）：用到才建
  var extra = {}, made = {};
  if (PASS) extra[PASS.id] = PASS;
  if (SHRINE) extra[SHRINE.id] = SHRINE;            // V0.70（劇本）
  if (YULETOWN) extra[YULETOWN.id] = YULETOWN;      // V0.22「偷禮物」專用
  if (CASINO) extra[CASINO.DEF.id] = CASINO.DEF;    // V0.56「賭場」專用（四層並排放 289×188；門會開關，伺服器每個房間各一份）
  function fresh(id) {
    if (!extra.hasOwnProperty(id)) return null;
    var m = ruins.create(extra[id]);
    if (extra[id].heist) m.heist = extra[id].heist;      // 煙囪、大聖誕樹、禮物出現的位置
    if (CASINO && id === CASINO.DEF.id) { m.casino = CASINO; CASINO.doors.forEach(function (d) { if (!d.shut) m.setDoor(d.id, true); }); }      // V0.56：大門和通道一直開著
    return m;
  }

  return {
    list: list,
    order: order,
    byId: byId,
    extra: extra,
    fresh: fresh,
    room: function (id) { return byId[id] && byId[id].opera ? makeOpera() : byId[id] && byId[id].tokyo ? makeTokyo() : byId[id] && byId[id].trench ? makeTrench() : (byId[id] || (extra.hasOwnProperty(id) ? (made[id] || (made[id] = fresh(id))) : ruins)); },
    // V0.59：賭場的某一層（瀏覽器用；座標和整張地圖一樣）。m.floor = 第幾層
    casinoFloor: CASINO ? function (fi) { var m = ruins.create(CASINO.defOf(fi)); m.casino = CASINO; m.floor = fi; CASINO.doors.forEach(function (d) { if (d.f === fi && !d.shut) m.setDoor(d.id, true); }); return m; } : null,
    only: YULETOWN ? [YULETOWN.id] : [],
    get: function (id) { return byId[id] || (extra.hasOwnProperty(id) ? (made[id] || (made[id] = fresh(id))) : ruins); }
  };
});
