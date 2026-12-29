/*
 * PIXEL ARENA - 東京（V0.60，對戰地圖；伺服器與瀏覽器共用）
 *
 * 三層各是獨立的一塊，並排放在同一張地圖上，中間隔 20 格以上的實心（看不到、打不到隔壁層）：
 *   street   街道 72×48           左上       station  地鐵站 60×16   左下
 *   tower    東京塔展望台 28×28   右上（外面再留一圈 9 格的半空）
 *   car      開走的電車裡面       右下（小地圖當作地鐵站；人只有坐車的那幾秒會在這裡）
 * 樓層之間靠 links：走進去（或站在電梯裡等一下）就到另一頭。規則在 server/tokyo.js，畫面在 public/js/tokyo.js。
 *
 * 地磚字元（擋不擋人照 shared/map.js）：
 *   擋人：'X' 實心  '#' 牆、塔腳  '~' 玻璃、欄杆、天橋的扶手（擋人、不擋子彈）
 *   'V' 半空：走路會在邊緣停住；被打飛、拉扯、衝刺、瞬移出去就會掉下去（shared/map.js 的 loose）
 *   街道：'.' 柏油路  ':' 人行道  '+' 塔底廣場  'i' 小巷的石板  '_' 店裡  'v' 百貨的磁磚  'e' 電玩中心的地毯  'g' 院子  's' 神社的砂石  'n' 參道
 *   地鐵：'p' 月台  'y' 月台邊的黃線  'r' 軌道  'b' 天橋
 *   塔上：'o' 展望台裡面  'w' 露天鋼梁
 *   共用：'k' 樓梯、手扶梯、電梯的踏板（links）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.MAP_TOKYO = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var T = 16, W = 142, H = 86;
  var SX = 0, SY = 0, MX = 0, MY = 69, TX = 103, TY = 10, RX = 82;      // 各層左上角（格）；RX = 車廂那一塊往右挪幾格
  function box(id, name, x0, y0, x1, y1, o) { var b = { id: id, name: name, x0: x0, y0: y0, x1: x1, y1: y1, x: x0 * T, y: y0 * T, w: (x1 - x0 + 1) * T, h: (y1 - y0 + 1) * T }; for (var k in o) b[k] = o[k]; return b; }
  var floors = [
    box('street', '街道', 0, 0, 71, 47, { look: 0 }),
    box('station', '地鐵站', 0, MY, 59, MY + 15, { look: 1 }),
    box('tower', '東京塔展望台', TX - 10, TY - 10, TX + 37, TY + 37, { look: 2 }),
    box('car', '電車裡', RX, MY + 5, RX + 59, MY + 10, { look: 1 })
  ];
  function floorAt(x, y) { for (var i = 0; i < floors.length; i++) { var b = floors[i]; if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) return i; } return -1; }

  /*
   * 樓層連接：一頭一頭成對。r = 踏板的範圍（格，含頭尾）、land = 從另一頭過來站在哪裡、wait = 要在上面站幾秒（電梯）
   * kind：stair 樓梯、escal 手扶梯、lift 電梯
   */
  var links = [];
  function pair(id, name, kind, a, b, wait) {
    [a, b].forEach(function (q, k) { links.push({ i: links.length, id: id, name: name, kind: kind, wait: wait || 0, f: q[0], to: links.length + (k ? -1 : 1), x: q[1] * T, y: q[2] * T, w: 2 * T, h: 2 * T, cx: (q[1] + 1) * T, cy: (q[2] + 1) * T, land: { x: q[3] * T, y: q[4] * T }, tag: q[5] }); });
  }
  pair('nw', 'A1 出口', 'stair', [0, 1, 2, 4.6, 3, '地鐵'], [1, 1, MY + 2, 4.6, MY + 3, 'A1 居酒屋小巷']);
  pair('ne', 'A2 出口', 'escal', [0, 69, 2, 67.4, 3, '地鐵'], [1, 57, MY + 2, 55.4, MY + 3, 'A2 百貨・電玩']);
  pair('sw', 'B1 出口', 'escal', [0, 1, 45, 4.6, 46, '地鐵'], [1, 1, MY + 12, 4.6, MY + 13, 'B1 住宅巷']);
  pair('se', 'B2 出口', 'stair', [0, 69, 45, 67.4, 46, '地鐵'], [1, 57, MY + 12, 55.4, MY + 13, 'B2 神社']);
  pair('liftW', '電梯一', 'lift', [0, 32, 7, 30.4, 8, '展望台'], [2, TX + 16, TY + 13, TX + 19.6, TY + 14, '塔底'], 1);
  pair('liftE', '電梯二', 'lift', [0, 38, 7, 41.6, 8, '展望台'], [2, TX + 10, TY + 13, TX + 8.4, TY + 14, '塔底'], 1);
  pair('steps', '樓梯', 'stair', [0, 35, 10, 36, 13.6, '展望台'], [2, TX + 13, TY + 10, TX + 14, TY + 8.4, '塔底']);
  function linkAt(x, y) { for (var i = 0; i < links.length; i++) { var l = links[i]; if (x >= l.x && y >= l.y && x < l.x + l.w && y < l.y + l.h) return l; } return null; }

  // 軌道：兩節車廂，中間是天橋。door = 車門在第幾格（兩邊的月台都有）
  var cars = [{ x0: 2, x1: 26, door: [5, 13, 21] }, { x0: 33, x1: 57, door: [37, 45, 53] }], R0 = MY + 6, R1 = MY + 9;
  function onTrack(x, y) { if (y < R0 * T || y >= (R1 + 1) * T) return false; for (var i = 0; i < cars.length; i++) if (x >= cars[i].x0 * T && x < (cars[i].x1 + 1) * T) return true; return false; }

  var tokyo = {
    floors: floors, links: links, floorAt: floorAt, linkAt: linkAt,
    // 東京塔：hang = 走路離邊緣多近就停（px）、lip = 掉下去之前身體中心要超出邊緣多少（留一點，畫面上看起來還踩著就不會掉）
    fall: {
      lip: 3, credit: 5, sink: 0.9, land: 1.9, shadow: 1, bodyR: 22, bodyDamage: 40,      // 幾秒內打中他的算擊殺、人影縮小多久、幾秒後落地、落地前幾秒地上有影子、砸到人的範圍與傷害
      tx: (TX + 14) * T, ty: (TY + 14) * T, gx: 36 * T, gy: 8.8 * T, k: 0.42                // 塔的中心、塔底廣場的中心、位置縮小成幾倍（從哪一邊掉就落在哪一邊）
    },
    // 末班電車：every 幾秒一班、warn 進站前幾秒響鈴、gap 停好到開門、open 門開多久、shut 關門到開走、ride 坐幾秒、clear 開走之後幾秒軌道才空出來
    train: { every: 60, warn: 5, gap: 0.6, open: 5, shut: 0.5, ride: 3, clear: 1.3, slow: 0.6, cars: cars, y0: R0, y1: R1, dx: RX * T },
    onTrack: onTrack,
    // 電車在不在（伺服器的階段，見 server/tokyo.js）：車身和車門擋不擋人。瀏覽器收到快照也叫這一個，移動預測才對得上
    setTrain: function (map, ph) { for (var i = 0; i < map.doors.length; i++) { var d = map.doors[i]; map.setDoor(d.id, d.type === 'train' ? ph < 2 : ph < 2 || ph === 3); } },
    rich: { heal: 100, armor: 50, every: 35 },                                            // 塔上那個比較好的補給：生命、護甲、多久補一次
    shrine: { x: 56 * T, y: 40 * T, r: 7.5 * T },                                          // 巫女走進來，鈴鐺會自己響
    areas: [
      { f: 0, name: '塔底廣場', x0: 25, y0: 1, x1: 46, y1: 17 }, { f: 0, name: '居酒屋小巷', x0: 1, y0: 1, x1: 24, y1: 20 }, { f: 0, name: '百貨・電玩中心', x0: 47, y0: 1, x1: 70, y1: 20 },
      { f: 0, name: '中央路口', x0: 29, y0: 19, x1: 42, y1: 32 }, { f: 0, name: '便利商店・住宅巷', x0: 1, y0: 31, x1: 30, y1: 46 }, { f: 0, name: '神社', x0: 41, y0: 31, x1: 70, y1: 46 },
      { f: 1, name: '北側月台', x0: 1, y0: MY + 1, x1: 58, y1: MY + 5 }, { f: 1, name: '軌道', x0: 2, y0: R0, x1: 57, y1: R1 }, { f: 1, name: '南側月台', x0: 1, y0: MY + 10, x1: 58, y1: MY + 14 }, { f: 1, name: '天橋', x0: 28, y0: R0, x1: 31, y1: R1 },
      { f: 2, name: '圓形展望台', x0: TX + 5, y0: TY + 5, x1: TX + 22, y1: TY + 22 }, { f: 2, name: '露天鋼梁', x0: TX, y0: TY, x1: TX + 27, y1: TY + 27 }
    ],
    legs: [[27, 3], [42, 3], [27, 12], [42, 12]], core: [32, 5, 39, 11], tower: [TX, TY], station: [MX, MY]
  };

  return {
    id: 'tokyo', name: '東京', theme: 'tokyo', W: W, H: H, base: 'X', gap: 'V', tokyo: tokyo, floorAt: floorAt,
    build: function (h) {
      var fill = h.fill, set = h.set, obj = h.obj, i, j, x, y;
      function many(type, w, hh, v, pts) { for (var n = 0; n < pts.length; n += 2) obj(type, pts[n], pts[n + 1], w, hh, v + (n >> 1)); }

      // ================================================================ 街道
      fill(1, 1, 70, 46, '#');
      fill(1, 21, 70, 30, ':'); fill(1, 23, 70, 28, '.');                              // 東西向的大馬路
      fill(31, 18, 40, 46, ':'); fill(33, 18, 38, 46, '.');                            // 南北向
      fill(29, 19, 42, 32, ':'); fill(31, 21, 40, 30, '.');                            // 路口：四個角都削掉，最開闊
      fill(25, 1, 46, 17, '+'); fill(29, 18, 42, 18, '+');                             // 塔底廣場
      fill(25, 18, 28, 20, ':'); fill(43, 18, 46, 20, ':');
      tokyo.legs.forEach(function (q) { fill(q[0], q[1], q[0] + 2, q[1] + 2, '#'); });
      fill(32, 5, 39, 11, '#');                                                        // 電梯與樓梯入口
      // ---- 西北：居酒屋小巷（兩格寬）----
      fill(1, 2, 24, 3, 'i'); fill(5, 9, 24, 10, 'i'); fill(5, 4, 6, 20, 'i'); fill(13, 9, 14, 20, 'i');
      fill(8, 5, 15, 7, '_'); fill(18, 5, 23, 7, '_'); fill(9, 4, 10, 4, '_'); fill(13, 8, 14, 8, '_'); fill(20, 4, 21, 4, '_'); fill(18, 8, 19, 8, '_');      // 上面兩間：前後都有布簾
      fill(8, 12, 11, 19, '_'); fill(9, 11, 10, 11, '_'); fill(7, 16, 7, 17, '_'); fill(12, 13, 12, 14, '_');                                          // 左下：三面有門
      fill(16, 12, 23, 18, '_'); fill(20, 11, 21, 11, '_'); fill(15, 14, 15, 15, '_'); fill(18, 19, 19, 20, '_'); fill(24, 14, 24, 15, '_');                 // 右下：通到廣場和大馬路
      fill(1, 5, 3, 13, 'i'); fill(4, 6, 4, 7, 'i'); fill(4, 11, 4, 12, 'i');                                                                          // 後巷：啤酒箱、垃圾桶
      // ---- 東北：百貨與電玩中心 ----
      fill(47, 2, 70, 3, 'i'); fill(49, 5, 69, 9, 'v'); fill(52, 4, 53, 4, 'v'); fill(64, 4, 65, 4, 'v'); fill(47, 7, 48, 8, 'v');
      fill(49, 11, 60, 19, 'e'); fill(55, 10, 56, 10, 'v'); fill(47, 14, 48, 15, 'e'); fill(53, 20, 54, 20, 'e');
      fill(62, 11, 69, 19, 'v'); fill(66, 10, 67, 10, 'v'); fill(61, 14, 61, 15, 'v'); fill(65, 20, 66, 20, 'v');
      // ---- 西南：便利商店與住宅巷 ----
      fill(1, 45, 30, 46, 'i'); fill(1, 31, 3, 46, 'i'); fill(1, 40, 30, 41, 'i'); fill(14, 31, 15, 44, 'i');
      fill(17, 33, 27, 38, 'v'); fill(21, 31, 22, 32, 'v'); fill(28, 35, 30, 36, 'v'); fill(19, 39, 20, 39, 'v');                                       // 便利商店
      fill(6, 34, 11, 39, 'g'); fill(4, 36, 5, 37, 'g'); fill(12, 35, 13, 36, 'g');                                                                  // 院子
      fill(22, 42, 23, 44, 'i');                                                                                                                   // 防火巷
      // ---- 東南：夾在大樓中間的小神社 ----
      fill(50, 34, 62, 43, 's'); fill(55, 31, 56, 43, 'n'); fill(41, 40, 49, 41, 'n'); fill(63, 38, 65, 39, 'n'); fill(66, 31, 68, 46, 'i'); fill(41, 45, 70, 46, 'i'); fill(52, 44, 53, 44, 'n');
      fill(43, 33, 48, 38, '_'); fill(45, 31, 46, 32, '_'); fill(45, 39, 46, 39, '_');                                                                  // 拉麵店
      fill(58, 34, 61, 36, '#');                                                                                                                   // 拜殿

      // ---- 擺設：街道 ----
      many('taxi', 30, 14, 0, [8.5, 24.2, 21, 27.6, 52, 24.3, 63, 27.4]); many('taxi', 14, 30, 4, [34.3, 42, 37.6, 36.4]);
      many('sign', 12, 30, 0, [30.4, 25.5, 41.6, 25.5]); many('planter', 34, 11, 0, [33.4, 19.6, 38.6, 19.6]); many('kiosk', 24, 22, 0, [36, 31.3]);      // 路口：不多，最開闊
      many('barrier', 16, 6, 0, [12.5, 22.4, 15.5, 29.6, 56.5, 22.4, 59.5, 29.6]); many('barrier', 6, 16, 0, [25.5, 25, 46.5, 26.5, 4.5, 26.5, 67.5, 25]);
      many('vend', 22, 12, 0, [10, 21.38, 48.5, 21.38, 17.6, 30.62, 62, 30.62]); many('pole', 8, 8, 0, [23.6, 21.6, 49.6, 29.6, 3.4, 29.6, 69.4, 21.6, 31.4, 34, 40.6, 44]);
      many('bench', 26, 10, 0, [31, 2, 41, 2, 30, 16.6, 42, 16.6]); many('planter', 11, 34, 2, [25.4, 9.5, 46.6, 5]); many('barrier', 16, 6, 4, [36, 15.6]);
      // ---- 居酒屋小巷 ----
      many('bar', 58, 12, 0, [12.4, 5.5]); many('bar', 12, 40, 1, [23.5, 6.25]); many('stool', 14, 14, 0, [9.2, 13, 9.2, 19.5, 16.6, 18.4, 23.4, 12.6]); many('bar', 44, 12, 2, [21, 18.5]); many('bar', 12, 46, 3, [11.5, 17.5]);
      many('crate', 12, 12, 0, [1.5, 5.5, 1.5, 6.3, 1.5, 12.4, 3.5, 9]); many('bin', 14, 12, 0, [3.4, 13.5, 24.4, 3.6]);
      // ---- 百貨與電玩中心 ----
      many('counter', 40, 14, 0, [58.6, 7.2]); many('counter', 34, 13, 1, [50.2, 5.45, 68.6, 9.5]); many('rack', 30, 13, 0, [61.5, 5.45]);
      [[50.2, 12.2], [50.2, 17.6]].forEach(function (q, n) { many('arcade', 34, 14, n, q); }); many('arcade', 14, 44, 2, [54.4, 14, 57.4, 14, 60.5, 17.4]); many('arcade', 26, 14, 5, [57.2, 19.5]);
      many('claw', 16, 16, 0, [59.6, 11.6, 62.6, 11.6]); many('rack', 13, 40, 1, [69.5, 15]); many('counter', 14, 36, 2, [65.6, 14.6]); many('bench', 26, 10, 4, [62.9, 19.6]);
      // ---- 便利商店與住宅巷 ----
      many('shelf', 46, 12, 0, [22.4, 35, 22.4, 37.3]); many('counter', 13, 40, 3, [17.45, 34.4]); many('fridge', 60, 11, 0, [25.6, 33.4]);
      many('bike', 26, 11, 0, [9, 40.4, 26.4, 41.6]); many('bike', 11, 26, 2, [15.6, 32.4]); many('vend', 12, 22, 4, [1.4, 34, 1.4, 42.6]); many('pole', 8, 8, 6, [3.6, 40, 14.4, 44.4]); many('tree', 18, 18, 0, [7, 35, 10.6, 38.6]);
      many('bin', 14, 12, 2, [29.4, 45.4, 6.5, 38.6]); many('ac', 14, 11, 0, [23.5, 43.5]);
      // ---- 神社 ----
      many('lantern', 10, 10, 0, [54, 35.6, 58, 38.4, 54, 38.6, 54, 42.4, 58, 42.4]); many('tree', 22, 22, 2, [51, 35, 61.8, 42.6, 51.2, 42.8]); many('offer', 18, 10, 0, [59.9, 37.4]); many('basin', 20, 13, 0, [51, 38.6]);
      many('bar', 42, 12, 4, [47, 33.4]); many('stool', 14, 14, 5, [43.5, 37.4]); many('bin', 14, 12, 4, [66.5, 34, 48.4, 45.4]); many('ac', 14, 11, 1, [68.4, 41.5]);

      // ================================================================ 地鐵站
      fill(MX, MY, 59, MY + 15, 'X'); fill(1, MY + 1, 58, MY + 14, 'p');
      fill(1, MY + 5, 58, MY + 5, 'y'); fill(1, MY + 10, 58, MY + 10, 'y');
      fill(1, R0, 58, R1, '#'); fill(2, R0, 26, R1, 'r'); fill(33, R0, 57, R1, 'r'); fill(28, R0, 31, R1, 'b'); fill(27, R0, 27, R1, '~'); fill(32, R0, 32, R1, '~');
      many('pillar', 12, 12, 0, [10, MY + 3.4, 20, MY + 3.4, 40, MY + 3.4, 50, MY + 3.4, 10, MY + 12.6, 20, MY + 12.6, 40, MY + 12.6, 50, MY + 12.6]);
      many('bench', 40, 10, 5, [15, MY + 1.35, 45, MY + 1.35, 15, MY + 14.65, 45, MY + 14.65]); many('vend', 34, 12, 6, [26, MY + 1.4, 34, MY + 14.6]); many('board', 26, 10, 0, [30, MY + 1.35, 30, MY + 14.65]); many('bin', 14, 12, 5, [36, MY + 1.4, 23.6, MY + 14.6]);
      // 電車：平常不在（off）。牆是兩條長邊扣掉車門；leaf 是車門
      cars.forEach(function (c, n) {
        [0, 1].forEach(function (s) {
          var at = c.x0, yy = s ? (R1 + 1) - 5 / 32 : R0 + 5 / 32, k = 0;
          c.door.concat([c.x1 + 1]).forEach(function (d, m) { h.door('tr' + n + s + m, 'train', (at + d) / 2, yy, (d - at) * T, 5); if (d <= c.x1) h.door('lf' + n + s + m, 'leaf', d + 1, yy, 2 * T, 5); at = d + 2; k++; });
        });
      });
      // 開走的電車裡面（軌道正東邊 RX 格的地方，一模一樣大）
      fill(RX, MY + 5, RX + 59, MY + 10, 'X'); cars.forEach(function (c) { fill(RX + c.x0, R0, RX + c.x1, R1, 'c'); });

      // ================================================================ 東京塔展望台
      fill(TX - 9, TY - 9, TX + 36, TY + 36, 'V');
      fill(TX, TY, TX + 27, TY + 27, 'w'); fill(TX + 2, TY + 2, TX + 25, TY + 25, 'V');              // 外圍的鋼梁：兩格寬
      fill(TX + 13, TY + 2, TX + 14, TY + 25, 'w'); fill(TX + 2, TY + 13, TX + 25, TY + 14, 'w');    // 四條橋
      fill(TX, TY, TX + 4, TY + 3, 'w'); fill(TX + 23, TY + 24, TX + 27, TY + 27, 'w');              // 兩個角落的平台
      for (y = 0; y < 28; y++) for (x = 0; x < 28; x++) { var dx = x - 13.5, dy = y - 13.5, d = Math.sqrt(dx * dx + dy * dy); if (d < 9.2) set(TX + x, TY + y, d > 8.2 ? '~' : 'o'); }
      // 四個出口、碎掉的玻璃（一格變成地板，外面就是半空）
      fill(TX + 13, TY + 4, TX + 14, TY + 6, 'o'); fill(TX + 13, TY + 21, TX + 14, TY + 23, 'o'); fill(TX + 4, TY + 13, TX + 6, TY + 14, 'o'); fill(TX + 21, TY + 13, TX + 23, TY + 14, 'o');
      tokyo.broken = []; for (y = 0; y < 28; y++) for (x = 0; x < 28; x++) if (h.get(TX + x, TY + y) === '~') { var an = (Math.atan2(y - 13.5, x - 13.5) * 180 / Math.PI + 360) % 360; if ((an > 32 && an < 62) || (an > 118 && an < 140) || (an > 205 && an < 240) || (an > 300 && an < 328)) { set(TX + x, TY + y, 'o'); tokyo.broken.push([TX + x, TY + y]); } }
      fill(TX + 10, TY + 10, TX + 17, TY + 17, '#');                                                  // 電梯井
      many('scope', 9, 9, 0, [TX + 7.4, TY + 10.5, TX + 20.6, TY + 17.5, TX + 10.5, TY + 20.4, TX + 17.6, TY + 7.6]); many('bench', 26, 10, 9, [TX + 11.6, TY + 18.6]);
      many('crate', 12, 12, 4, [TX + 0.5, TY + 0.5, TX + 27.4, TY + 0.6, TX + 0.6, TY + 27.4]); many('beam', 14, 14, 0, [TX + 26.5, TY + 13.5, TX + 1.5, TY + 14.6]);

      // ================================================================ 樓層連接的踏板
      links.forEach(function (l) { fill(l.x / T, l.y / T, l.x / T + 1, l.y / T + 1, 'k'); });

      // ================================================================ 補給、重生點（全部在街道上）
      h.supply(16.6, 6.4); h.supply(63.4, 8.4); h.supply(27.5, 37.6); h.supply(61.4, 39.6); h.supply(30, MY + 13.9); h.supply(TX + 26.4, TY + 26.4);
      [2.4, 7.4, 9.6, 2.5, 22, 2.5, 9.4, 15, 22, 16.4, 6, 19.5, 26, 2, 45.4, 2, 49.4, 2.5, 60, 2.5, 68.6, 6.5, 50.4, 15, 68, 18.6, 63.4, 17, 26.6, 19.4, 45.4, 19.4, 2, 32, 2, 38, 8.4, 36.6, 24.4, 36.2, 12, 45.8, 25, 46, 33, 45.6, 39.6, 38, 44, 35.4, 51.6, 40.6, 60, 45.8, 67, 32, 67.4, 40, 50.6, 29.6].forEach(function (v, n, a) { if (!(n & 1)) h.spawn(v, a[n + 1]); });
      function items(kind, pts) { for (var n = 0; n < pts.length; n += 2) h.item(pts[n], pts[n + 1], kind); }
      items('weapon', [13, 6.6, 51.4, 8, 19, 25.5, 53, 26.2, 36, 25.5, 11.4, 41.2, 58, 40.4]);
      items('ammo', [14, 19, 52, 13.2, 36, 44, 7, 46, 64, 46]);
      items('med', [18, 13.4, 63.4, 13, 36, 17.4, 25.6, 40.6, 55.6, 36.6, 14, MY + 8, 45, MY + 8]);
      items('armor', [36, 3.4, 30, MY + 7.5, TX + 14, TY + 1]);
      items('throw', [2.4, 10.4, 58.6, 16.4, 12, 25.6, 60, 25.4, 47.4, 36, 36, 34.6, TX + 7, TY + 14]);
    }
  };
});
