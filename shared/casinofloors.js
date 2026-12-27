/*
 * PIXEL ARENA - 賭場的休閒樓層（V0.59；伺服器與瀏覽器共用）
 *
 * shared/casino.js 在每一層原本的東西擺好之後叫這裡，寫法和 shared/casinomore.js 一樣（座標是那一層的格子）。使用者的需求原話在 docs/casino/leisure-spec.md。
 *   ground    大廳東側的公共電梯、東北角的樓梯間
 *   second    畫廊（往北多 26 排）、樓梯間
 *   roof      空中泳池（往東加寬）、樓梯間
 *   basement  釣魚碼頭（往南加長）、樓梯間
 *   third     三樓・熱鬧層：中庭、百匯餐廳、桌遊室、甜點店、撞球室、遊藝場、舞廳、放映室
 *   fourth    四樓・安靜層：走廊、小露台、旅館、浴場、圖書室
 *   cab       電梯裡面（電梯在走的時候，人在這裡）
 *   TRAVEL    新的樓層連接
 *
 * 公共電梯：link 的 id 是 'pub'，三層樓各一間一樣大的車廂（3×6 格，門都在西邊），加上「電梯裡」那一間。規則在 server/cab.js。
 * 樓梯間：每一層一間，往上、往下各一座樓梯（link 的 id 是 well1 ～ well5）；出樓梯間的門要看那一層的等級，樓梯間裡面誰都能走。
 *
 * 新的地板字元：1 中庭  2 百匯  3 桌遊室  4 甜點店  5 遊藝場  6 撞球室  7 舞廳  8 放映室  9 樓梯間  0 電梯車廂
 *   B 安靜層的地毯  F 露台  I 圖書室  J 旅館  N 客房  R 浴場的磁磚  U 熱水池  Y 畫廊  @ 泳池邊  & 泳池的水  % 碼頭的木板  $ 湖水（走不下去、看得過去）
 * 新的門：lift 電梯門（只有車廂停在這一層才開）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CASINO_FLOORS = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// 樓梯間：r = 範圍（6×4 以上），up／down = 樓梯的 id（沒有就不寫）。樓梯靠裡面那一邊，落腳的地方靠門
function well(F, id, r, o) {
  F.area(id, '樓梯間', 0, '9', [r], { kind: 'stair', size: (r[2] - r[0] + 1) + '×' + (r[3] - r[1] + 1) });
  (o.links || []).forEach((q) => F.link(q.id, q.name, q.r, id, { gate: 0, to: q.to, walk: 1, land: q.land, wide: 0.4 }));
}
// 公共電梯的車廂：左上角 (x, y)，3×6 格，門在西邊
function shaft(F, id, x, y, out, gate) {
  F.area(id, '公共電梯', gate, '0', [[x, y, x + 2, y + 5]], { kind: 'cab', size: '3×6', single: 1 });
  F.door('pub' + F.id, [x - 1, y + 1, x - 1, y + 4], 0, out, id, 'lift');
  F.link('pub', '公共電梯', [x, y, x + 2, y + 5], id, { gate, need: gate, lift: 1, pub: 1, to: 'G / 3 / 4' });
  F.prop('callpad', x - 1.4, y + 0.2, 0.6, 0.8, { soft: 1 });
}

// ================================================================== 地面層：大廳東側的電梯、東北角的樓梯間
function ground(G) {
  shaft(G, 'pubG', 94, 56, 'hall', 0);
  well(G, 'wellG', [83, 46, 86, 52], { links: [{ id: 'well1', name: '往地下 ↓', r: [85, 46, 86, 47], to: 'B', land: [86, 49.6] }, { id: 'well2', name: '往二樓 ↑', r: [83, 46, 84, 47], to: '2', land: [84, 49.6] }] });
  G.door('wellGd', [83, 53, 86, 55], 0, 'hall', 'wellG', 'gate').leaf = 0.8;
}

// ================================================================== 二樓：畫廊在北邊，樓梯間 → 畫廊 → 梯廳
function second(S) {
  S.area('museum', '畫廊', 5, 'Y', [[1, -24, 44, -3]], { size: '44×22' });
  S.door('museumS', [32, -2, 33, 0], 6, 'museum', 'landing');
  S.fill([10, -18, 15, -17], '#'); S.fill([10, -10, 15, -9], '#'); S.fill([22, -18, 27, -17], '#'); S.fill([22, -10, 27, -9], '#');      // 掛畫的短牆
  well(S, 'well2F', [47, -9, 54, -4], { links: [{ id: 'well3', name: '往三樓 ↑', r: [53, -9, 54, -7], to: '3', land: [51.4, -7.4] }, { id: 'well2', name: '往大廳 ↓', r: [53, -6, 54, -4], to: 'G', land: [51.4, -4.6] }] });
  S.door('museumE', [45, -8, 46, -5], 5, 'well2F', 'museum');
  // 畫：n = 第幾幅。牆上的畫掛在朝南的那一面
  [[4, -24.3, 0], [9, -24.3, 1], [16, -24.3, 2], [23, -24.3, 3], [30, -24.3, 4], [38, -24.3, 5], [12.9, -16.3, 6], [24.9, -16.3, 7], [12.9, -8.3, 8], [24.9, -8.3, 9]].forEach(([x, y, n]) => S.prop('paint', x, y, n === 2 || n === 3 ? 4.4 : 3, 1, { soft: 1, n }));
  S.prop('bust', 37, -14, 1.8, 1.8, { round: 1, n: 0 }); S.prop('bust', 5, -13.4, 1.8, 1.8, { round: 1, n: 1 }); S.prop('bust', 31, -6, 1.8, 1.8, { round: 1, n: 2 });
  for (const [x, y] of [[18.6, -13.4], [36.6, -19.4]]) S.prop('bench', x, y, 4, 1.1);
  S.prop('velvet', 19.6, -21.8, 11, 0.4, { soft: 1 }); S.npc('館員', 41, -11, { dir: 4 });
}

// ================================================================== 頂樓：空中泳池
function roof(R) {
  R.area('skypool', '空中泳池', 7, '@', [[42, 1, 90, 23]], { size: '49×23' });
  R.fill([52, 7, 79, 17], '&');
  R.door('poolW', [39, 7, 41, 10], 10, 'skypool', 'foyer');
  well(R, 'wellR', [60, 27, 67, 31], { links: [{ id: 'well5', name: '往四樓 ↓', r: [60, 27, 61, 31], to: '4', land: [63.4, 29.5] }] });
  R.door('poolS', [63, 24, 66, 26], 7, 'wellR', 'skypool');
  for (let i = 0; i < 7; i++) R.prop('lounger', 54 + i * 3.9, 3.6, 1.5, 3, { n: i });
  for (const x of [46, 86]) R.prop('parasol', x, 5, 3, 3, { round: 1, soft: 1 }); for (const x of [46, 86]) R.prop('stable', x, 5, 1.2, 1.2, { round: 1 });
  R.prop('poolbar', 47, 19.4, 6.4, 1.3); R.npc('救生員', 81.6, 12.4, { dir: 4 }); R.prop('guardseat', 83.4, 12.4, 1.6, 1.6);
  for (const [x, y] of [[43, 1.8], [89.4, 1.8], [89.4, 22.4], [43, 13], [57, 22.4], [73, 22.4]]) R.prop('plant', x, y, 1.2, 1.2);
  R.prop('skyrail', 66, 22.8, 0.1, 0.1, { soft: 1 });
}

// ================================================================== 地下室：釣魚碼頭
function basement(B, NO) {
  { const b = B.props.find((o) => o.t === 'bench' && Math.abs(o.x - 71.4) < 0.1 && o.y > 27); b.x = 67.9; b.w = 3; }      // 原本靠南牆的長椅讓出樓梯間的門
  well(B, 'wellB', [69, 31, 74, 35], { links: [{ id: 'well1', name: '往大廳 ↑', r: [69, 34, 74, 35], to: 'G', land: [72, 32.6] }] });
  B.door('wellBd', [70, 29, 73, 30], 0, 'under', 'wellB');
  B.area('dock', '釣魚碼頭', 0, '%', [[62, 31, 65, 47], [20, 48, 74, 51], [26, 52, 29, 60], [42, 52, 45, 62], [58, 52, 61, 60]], { size: '55×20（含湖面）' });
  B.door('dockN', [62, 29, 65, 30], 0, 'under', 'dock');
  B.fill([20, 52, 25, 66], '$'); B.fill([30, 52, 41, 66], '$'); B.fill([46, 52, 57, 66], '$'); B.fill([62, 52, 74, 66], '$'); B.fill([26, 61, 29, 66], '$'); B.fill([42, 63, 45, 66], '$'); B.fill([58, 61, 61, 66], '$');
  // 往下水道的鐵門（員工用）
  B.areas.find((A) => A.id === 'sewer').rects.push([77, 50, 79, 54], [80, 52, 89, 54]); B.fill([77, 50, 79, 54], 'K'); B.fill([80, 52, 89, 54], 'K'); B.door('dockE', [75, 50, 76, 51], NO, 'dock', 'sewer', 'staff');
  B.prop('baitshop', 70.4, 48.6, 5.6, 1.3); B.npc('碼頭老人', 66.8, 48.8, { dir: 4 });
  for (const [x, y] of [[22, 48.6], [38, 48.6], [52, 48.6]]) B.prop('crate', x, y, 1.6, 1.4); for (const [x, y] of [[34, 48.5], [48, 48.5]]) B.prop('bench', x, y, 4, 1.1);
  for (const [x, y] of [[26.3, 53.4], [42.3, 53.4], [58.3, 53.4], [29.7, 60.4], [45.7, 62.4], [61.7, 60.4], [62.4, 40]]) B.prop('docklamp', x, y, 0.5, 0.5, { soft: 1 });
  B.prop('rowboat', 34.6, 57, 6, 2.6, { soft: 1 }); B.prop('fishrack', 26, 48.4, 3.4, 0.9);
}

// ================================================================== 三樓・熱鬧層 130×70
function third(F) {
  // 中庭：兩層樓高的挑空，中間是噴水池和沙發
  F.area('atrium', '三樓中庭', 1, '1', [[46, 23, 93, 48], [67, 49, 72, 60]], { kind: 'main', size: '48×26' });
  F.prop('fount3', 70, 35.5, 9, 9, { round: 1 });
  for (const [x, y, w, h] of [[58.6, 32, 1.4, 5], [58.6, 39, 1.4, 5], [81.4, 32, 1.4, 5], [81.4, 39, 1.4, 5], [66, 27.4, 5, 1.4], [74, 27.4, 5, 1.4], [66, 43.8, 5, 1.4], [74, 43.8, 5, 1.4]]) F.prop('sofa', x, y, w, h);
  for (const [x, y] of [[61.4, 27.6], [78.6, 27.6], [61.4, 43.6], [78.6, 43.6]]) F.prop('palm', x, y, 2, 2, { round: 1 });
  F.prop('directory', 65.4, 47.4, 2.2, 0.9); F.prop('skylight', 70, 35.5, 26, 16, { soft: 1 });
  for (const [x, y] of [[47, 24], [92.4, 24], [47, 47.6], [92.4, 47.4]]) F.prop('plant', x, y, 1.1, 1.1);
  shaft(F, 'pub3', 74, 52, 'atrium', 1);
  well(F, 'well3F', [67, 63, 72, 67], { links: [{ id: 'well4', name: '往四樓 ↑', r: [67, 66, 69, 67], to: '4', land: [68.4, 64.6] }, { id: 'well3', name: '往二樓 ↓', r: [70, 66, 72, 67], to: '2', land: [71.4, 64.6] }] });
  F.door('well3d', [68, 61, 71, 62], 1, 'well3F', 'atrium');

  // 百匯餐廳：上面是開放式廚房和一長條取餐檯，下面是長桌和圓桌
  F.area('buffet', '百匯餐廳', 1, '2', [[1, 1, 44, 30]], { size: '44×30' });
  F.door('buffetE', [45, 25, 45, 28], 1, 'atrium', 'buffet');
  F.prop('range', 14, 1.7, 22, 1.4); F.prop('range', 34.4, 1.7, 13, 1.4); F.prop('pass', 22.4, 5.4, 38, 1);
  for (let i = 0; i < 8; i++) F.prop('dish', 6 + i * 4.7, 9.2, 4.3, 1.6, { n: i });
  for (const [x, y] of [[9.4, 14.4], [22.4, 14.4], [9.4, 19.6], [22.4, 19.6]]) F.prop('ltable', x, y, 10, 1.8);
  for (const [x, y] of [[33, 14.6], [39.6, 14.6], [33, 20], [39.6, 20], [6, 25.4], [13, 26.2], [20, 25.4], [27, 26.2]]) F.prop('rtable', x, y, 2.4, 2.4, { round: 1 });
  F.prop('till', 41.8, 23.4, 2.4, 1.2); F.prop('trayrack', 43.6, 11, 1.2, 3); F.prop('rope', 36.6, 24, 6, 0.35); F.prop('trash3', 2, 29.4, 1.4, 1.4);
  F.npc('主廚', 22.4, 3.6, { dir: 2 }); F.npc('收銀員', 41.8, 22, { dir: 2 });

  // 桌遊室：木頭書櫃、地毯、六張圓桌
  F.area('den', '桌遊室', 1, '3', [[17, 33, 44, 52]], { size: '28×20' });
  F.door('denE', [45, 40, 45, 43], 1, 'atrium', 'den');
  for (const x of [20.4, 27]) F.prop('bookcase', x, 33.4, 6, 1, { n: x | 0 }); F.prop('bookcase', 17.5, 46.8, 1, 6, { n: 3 }); F.prop('losers', 33.8, 32.6, 6, 1, { soft: 1 });
  F.door('denN', [39, 31, 42, 32], 1, 'buffet', 'den', 'open', '3');
  for (let i = 0; i < 6; i++) F.prop('nuot', 22.6 + (i % 3) * 7.7, i < 3 ? 39.4 : 47.4, 3.4, 3.4, { round: 1, n: i });
  F.prop('gameshelf', 18, 37.6, 1.2, 4); F.prop('armchair', 43.4, 34.6, 1.5, 1.5); F.prop('armchair', 43.4, 51.2, 1.5, 1.5); F.npc('桌遊室老闆', 34, 34.6, { dir: 2 });

  // 甜點店
  F.area('sweets', '甜點店', 1, '4', [[47, 51, 64, 66]], { size: '18×16' });
  F.door('sweetsN', [53, 49, 56, 50], 1, 'atrium', 'sweets');
  F.door('sweetsE', [65, 56, 66, 59], 1, 'atrium', 'sweets');
  F.prop('cakecase', 53, 62.4, 9, 1.4); F.prop('cakeshelf', 53, 66.3, 11, 0.8); F.prop('cakecase', 61.6, 62.4, 4, 1.4, { n: 1 });
  for (const [x, y] of [[49.4, 54.4], [49.4, 58.4], [59.6, 54], [62.6, 57.6], [56, 57]]) F.prop('stable', x, y, 1.5, 1.5, { round: 1 });
  F.npc('甜點師', 53, 64.4, { dir: 6 });

  // 遊藝場
  F.area('arcade', '遊藝場', 1, '5', [[85, 1, 128, 20]], { size: '44×20' });
  F.door('arcadeS', [87, 21, 90, 22], 1, 'atrium', 'arcade');
  for (let i = 0; i < 4; i++) F.prop('mole', 97 + i * 4.6, 7.4, 2.6, 2, { n: i });
  for (let i = 0; i < 5; i++) F.prop('claw', 96.4 + i * 3.4, 1.9, 2, 1.8, { n: i });
  for (let i = 0; i < 3; i++) F.prop('punch', 98 + i * 6, 13.4, 1.6, 1.6, { n: i });
  for (let i = 0; i < 6; i++) F.prop('arcab', 86 + (i % 3) * 2.6, i < 3 ? 2 : 8.6, 1.8, 1.8, { n: i });
  F.prop('prize', 123.6, 10.4, 1.4, 9); F.prop('plushwall', 127.9, 10.4, 0.8, 12); F.prop('puncher', 117, 15.6, 3, 3, { n: 0, soft: 1 }); F.npc('兌獎員', 125.6, 10.4, { dir: 4 });
  F.prop('claw', 113.4, 1.9, 2, 1.8, { n: 5 }); F.prop('claw', 116.8, 1.9, 2, 1.8, { n: 6 });

  // 撞球室
  F.area('cueroom', '撞球室', 1, '6', [[96, 26, 128, 46]], { size: '33×21' });
  F.door('cueroomW', [94, 34, 95, 37], 1, 'atrium', 'cueroom');
  F.door('cueroomN', [120, 21, 123, 25], 1, 'arcade', 'cueroom');
  for (let i = 0; i < 4; i++) F.prop('billiard', 104 + (i & 1) * 13.4, i < 2 ? 31.6 : 40.8, 7, 3.8, { n: i });
  F.prop('cuerack', 112, 26.4, 6, 0.8); F.prop('chalkboard', 104, 26.4, 5, 0.8); F.prop('sofa', 98.6, 45.6, 4, 1.3); F.prop('sofa', 127.4, 36, 1.3, 4); F.npc('計分員', 116.6, 28.4, { dir: 2 });

  // 舞廳
  F.area('dance', '舞廳', 2, '7', [[47, 1, 82, 20]], { size: '36×20' });
  F.door('danceS', [62, 21, 65, 22], 2, 'atrium', 'dance');
  F.door('danceE', [83, 11, 84, 14], 2, 'arcade', 'dance');
  F.prop('booth', 64.5, 2.4, 8, 1.6); F.prop('speaker', 57.6, 2, 2, 1.8); F.prop('speaker', 71.4, 2, 2, 1.8); F.prop('dancefloor', 64.5, 11, 18, 11, { soft: 1 }); F.prop('disco', 64.5, 10.6, 3, 3, { soft: 1, round: 1 });
  for (const [x, y] of [[50, 6], [50, 12], [79, 6], [79, 12]]) F.prop('stable', x, y, 1.6, 1.6, { round: 1 }); F.prop('sofa', 47.8, 17, 1.3, 5); F.prop('sofa', 81.4, 18, 1.3, 4); F.npc('DJ', 64.5, 1.4 + 2.8, { dir: 2 });

  // 放映室：銀幕在北邊
  F.area('cinema', '放映室', 1, '8', [[80, 51, 111, 68]], { size: '32×18' });
  F.door('cinemaN', [83, 49, 86, 50], 1, 'atrium', 'cinema');
  F.door('cinemaE', [108, 47, 111, 50], 1, 'cueroom', 'cinema');
  F.prop('screen', 98, 51.2, 18, 0.8); for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) F.prop('cseat', 92 + i * 6.4, 56 + r * 2.7, 5.4, 1.1, { n: r * 3 + i });
  F.prop('projector', 98.4, 67.4, 1.8, 1.4); F.prop('popcorn', 81.8, 58, 1.6, 3); F.npc('放映師', 101, 66.8, { dir: 6 });
}

// ================================================================== 四樓・安靜層 100×60
function fourth(F, NO) {
  F.area('quiet', '安靜層走廊', 3, 'B', [[1, 27, 98, 32], [62, 33, 67, 46]], { kind: 'main', size: '98×6' });
  for (const x of [8, 30, 56, 76, 92]) F.prop('plant', x, 32.5, 1.1, 1.1); for (const x of [26, 58, 86]) F.prop('bench', x, 27.5, 3.6, 0.9);
  F.prop('floorclock', 44, 27.4, 1.2, 1);
  shaft(F, 'pub4', 69, 36, 'quiet', 3);
  well(F, 'well4F', [62, 49, 67, 53], { links: [{ id: 'well5', name: '往頂樓 ↑', r: [62, 52, 64, 53], to: 'R', land: [63.4, 50.6] }, { id: 'well4', name: '往三樓 ↓', r: [65, 52, 67, 53], to: '3', land: [66.4, 50.6] }] });
  F.door('well4d', [63, 47, 66, 48], 3, 'well4F', 'quiet');

  // 小露台：看得到外場的招牌
  F.area('terrace', '小露台', 3, 'F', [[42, 35, 57, 44]], { size: '16×10' });
  F.door('terraceN', [48, 33, 51, 34], 3, 'quiet', 'terrace', 'open', 'F');
  F.fill([42, 45, 57, 53], '~'); F.notes.push({ t: 'city4', name: '外場的招牌（只能看）', r: [42, 46, 57, 53] });
  F.prop('bench', 45.4, 40, 4, 1.1); F.prop('bench', 54, 40, 4, 1.1); F.prop('plant', 42.8, 35.8, 1.2, 1.2); F.prop('plant', 57.2, 35.8, 1.2, 1.2); F.prop('windbell', 50, 36.6, 0.6, 0.6, { soft: 1 });

  // 旅館：前廳和五間客房
  F.area('hotel', '旅館', 3, 'J', [[58, 17, 98, 24]], { size: '41×8' });
  F.door('hotelS', [70, 25, 73, 26], 3, 'quiet', 'hotel');
  F.prop('desk4', 65.4, 19.8, 4.2, 1.3); F.prop('keyrack', 65.4, 17, 4, 0.6, { soft: 1 }); F.npc('旅館櫃檯', 65.4, 18.3, { dir: 2 }); F.prop('sofa', 90, 23.6, 4, 1.3); F.prop('sofa', 60, 23.6, 4, 1.3); F.prop('sofa', 80, 23.6, 4, 1.3); F.prop('plant', 58.8, 17.8, 1.1, 1.1); F.prop('luggage', 97, 23.4, 2, 1.6);
  for (let i = 0; i < 5; i++) {
    const x = 58 + i * 8, id = 'suite' + (i + 1), w = i === 4 ? 8 : 6;
    F.area(id, '客房 40' + (i < 3 ? i + 1 : i + 2), 3, 'N', [[x, 2, x + w, 14]], { size: (w + 1) + '×13', single: 1 }); F.door(id + 'd', [x + 2, 15, x + 4, 16], 3, 'hotel', id).lock = 1;
    F.prop('hbed', x + 1.9, 4.2, 2.8, 4, { n: i }); F.prop('nightlamp', x + 4, 2.9, 0.9, 0.9); F.prop('hdesk', x + 5.8, 8, 1.5, 3); F.prop('window4', x + (w + 1) / 2, 1.6, 3, 0.8, { soft: 1, n: i });
  }

  // 浴場：更衣的地方、熱水池、蒸氣室
  F.area('bath', '浴場', 4, 'R', [[1, 35, 38, 58]], { size: '38×24' });
  F.door('bathN', [18, 33, 21, 34], 4, 'quiet', 'bath');
  F.door('bathE', [39, 38, 41, 41], 4, 'terrace', 'bath');
  F.fill([5, 44, 24, 54], 'U'); F.fill([13, 48, 16, 50], 'R'); F.prop('rockpile', 15, 49.5, 3.4, 2.4, { round: 1 });
  F.fill([28, 44, 28, 58], '#'); F.fill([28, 44, 38, 44], '#'); F.fill([28, 49, 28, 52], 'R'); F.area('sauna', '蒸氣室', 4, 'R', [[29, 45, 38, 58]], { part: 'bath' });
  for (const y of [47, 55.6]) F.prop('saunabench', 33.6, y, 8, 1.2); F.prop('hotstone', 36.6, 51.4, 2, 2, { round: 1 });
  F.prop('towels', 7, 35.5, 8, 0.9); F.prop('locker4', 30.4, 35.6, 12, 1); for (let i = 0; i < 4; i++) F.prop('stool4', 7 + i * 3, 40.4, 0.9, 0.9, { round: 1 }); F.prop('desk4', 25, 38.4, 4, 1.2, { n: 1 }); F.npc('浴場老闆娘', 25, 37, { dir: 2 });

  // 圖書室
  F.area('library', '圖書室', 8, 'I', [[1, 1, 38, 24]], { size: '38×24' });
  F.door('libraryS', [18, 25, 21, 26], 8, 'quiet', 'library');
  // 書架後面的員工走道，通旅館
  F.area('stackway', '書架後面的走道', NO, 'u', [[42, 18, 54, 21]], { kind: 'staff' }); F.door('libraryE', [39, 19, 41, 20], NO, 'library', 'stackway', 'staff'); F.door('hotelW', [55, 19, 57, 20], NO, 'hotel', 'stackway', 'staff');
  F.prop('bookcase', 9, 1.4, 14, 1, { n: 5 }); F.prop('bookcase', 30, 1.4, 14, 1, { n: 6 });
  for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) F.prop('stacks', 7.4 + i * 9.4, 6 + r * 4.2, 7, 1.4, { n: r * 2 + i });
  for (const [x, y] of [[29, 7], [29, 13.4]]) F.prop('rdesk', x, y, 8, 2); F.prop('globe', 36.4, 3.6, 1.8, 1.8, { round: 1 }); F.prop('armchair', 36.8, 10.6, 1.5, 1.5); F.prop('armchair', 36.8, 14.6, 1.5, 1.5); F.prop('fire4', 32, 23.9, 4, 1); F.prop('desk4', 14, 21, 5, 1.3, { n: 2 }); F.npc('圖書管理員', 14, 19.6, { dir: 2 });
}

// ================================================================== 電梯裡面
function cab(F) {
  F.area('cab', '電梯裡', 0, '0', [[4, 2, 6, 7]], { kind: 'cab', single: 1 });
  F.link('pub', '公共電梯', [4, 2, 6, 7], 'cab', { gate: 0, need: 0, lift: 1, pub: 1, to: 'G / 3 / 4' });
}

const TRAVEL = [
  { id: 'pub', a: ['G', 'pub'], b: ['3', 'pub'], t: 9 }, { id: 'pub', a: ['3', 'pub'], b: ['4', 'pub'], t: 6 }, { id: 'pub', a: ['G', 'pub'], b: ['4', 'pub'], t: 11 }, { id: 'pub', a: ['G', 'pub'], b: ['L', 'pub'], t: 1 },
  { id: 'well1', a: ['B', 'well1'], b: ['G', 'well1'], t: 1 }, { id: 'well2', a: ['G', 'well2'], b: ['2', 'well2'], t: 1 }, { id: 'well3', a: ['2', 'well3'], b: ['3', 'well3'], t: 1 }, { id: 'well4', a: ['3', 'well4'], b: ['4', 'well4'], t: 1 }, { id: 'well5', a: ['4', 'well5'], b: ['R', 'well5'], t: 1 }
];

return { ground, second, roof, basement, third, fourth, cab, TRAVEL };
});
