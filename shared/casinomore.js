/*
 * PIXEL ARENA - 賭場擴建的版面（V0.58；伺服器與瀏覽器共用）
 *
 * shared/casino.js 在每一層原本的東西擺好之後叫這裡，把新區域、新通道、新擺設加進去。座標和寫法和 casino.js 一樣（那一層的格子；地面層往北多了 28 排，是負的 y）。
 * 使用者的需求原話在 docs/casino/expand-spec.md；可以按 F／T 的小東西（藏起來的、會變的）在 shared/nook.js，規則在 server/nook*.js。
 *
 *   ground  典當行、裁縫店（＋鏡子後面的員工通道）、小教堂、深海廊、舊館；外場往地下的樓梯、水溝蓋、酒吧往拳場的樓梯、送餐梯
 *   second  溫室的通風口、包廂四的送餐梯、每間包廂的叫人鈴、會自己長的植物
 *   roof    望遠鏡
 *   basement  地下前廳、醫務室、地下拳場、抵押品倉庫、下水道
 *   TRAVEL  新的樓層連接。連接的 pair = 另一端的 id（不寫就是同一個 id）；use = 站在旁邊按 F；one = 只能單向；key = 要有鑰匙；solo = 一次只能塞一個人
 *
 * 新的地板字元：P 典當行  T 裁縫店  S 小教堂  L 深海廊  O 舊館  W 地下前廳  H 醫務室  Q 拳場  A 擂台帆布  E 倉庫  K 下水道；C 擂台的鐵籠（擋人、看得過去）
 * 新的門：boards 釘著木板（賭場等級夠高才鬆開）  mirror 試衣鏡（要特定角度推）  grate 鐵柵（按 F 拉開）  cage 擂台的門（比賽才開）
 * notes 的 sea = 玻璃外面的水
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CASINO_MORE = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// ================================================================== 地面層
function ground(G, NO) {
  // ---------- 外場：往地下的樓梯、水溝蓋、落魄的賭客 ----------
  G.link('under', '往地下 ↓', [47, 91, 50, 93], 'yard', { gate: 0, to: 'B', walk: 1, land: [49, 95.4], wide: 0.8 });
  G.prop('stairrail', 46.6, 92.5, 0.6, 3); G.prop('stairrail', 51.4, 92.5, 0.6, 3); G.prop('poster', 45.2, 90.4, 2, 0.8, { soft: 1 }); G.prop('poster', 53, 90.4, 2, 0.8, { soft: 1, n: 1 });
  G.link('sewer2', '水溝蓋', [109, 100, 110, 101], 'yard', { gate: 0, exit: 1, land: [110, 103.2] });
  G.npc('落魄的賭客', 126.3, 94.8);

  // ---------- 典當行：後巷口。中間一排鐵窗，後面整牆玻璃罐 ----------
  G.area('pawn', '典當行', 0, 'P', [[8, 78, 21, 89]], { size: '14×12' });
  G.door('pawnW', [6, 83, 7, 86], 0, 'alley', 'pawn');
  G.door('pawnB', [22, 79, 23, 80], NO, 'pawn', 'staffT', 'staff');
  G.prop('jars', 14.6, 78.5, 12, 1); G.prop('grille', 15, 82.1, 14, 1); G.prop('jars', 21.4, 85.4, 1, 4.6);
  G.prop('oldjar', 21.3, 88.9, 1, 1); G.prop('bench', 13.6, 89.4, 4, 0.9); G.prop('scales', 10.4, 82.1, 1.4, 1, { soft: 1 }); G.prop('oillamp', 17.8, 82, 0.6, 0.6, { soft: 1 });
  G.npc('放貸人', 14, 80.7);

  // ---------- 裁縫店：大廳西側 ----------
  G.area('tailor', '裁縫店', 1, 'T', [[37, 78, 52, 89]], { size: '16×12' });
  G.door('tailorE', [53, 78, 54, 81], 1, 'hall', 'tailor');
  G.prop('rack', 46, 78.6, 9, 1); G.prop('rack', 42.6, 88.8, 9.4, 1); G.prop('shelf', 50, 88.8, 4.6, 1); G.prop('counter', 49.8, 85.2, 4.8, 1.1);
  G.prop('dais', 40.4, 80.4, 4, 3.2, { soft: 1 }); for (let i = 0; i < 3; i++) G.prop('dummy', 39.2 + i * 2.9, 85, 1, 1, { round: 1, n: i });
  G.npc('裁縫', 46.4, 81.6);
  // 鏡子後面：員工通道，角落的樓梯往地下
  G.area('staffT', '員工通道（裁縫店後面）', NO, 'u', [[24, 79, 34, 81], [27, 82, 30, 86]], { kind: 'staff' });
  G.door('mirror', [35, 79, 36, 80], NO, 'tailor', 'staffT', 'mirror');
  G.link('cellar', '員工樓梯 ↓', [27, 85, 30, 86], 'staffT', { gate: NO, to: 'B', walk: 1, land: [29, 83.4], wide: 0.6 });

  // ---------- 小教堂：外場東側，比賭場還早蓋的石頭房子 ----------
  G.area('chapel', '小教堂', 0, 'S', [[130, 69, 147, 88]], { size: '18×20' });
  G.door('chapelS', [137, 89, 140, 90], 0, 'yard', 'chapel');
  G.prop('altar', 139, 71.2, 5, 1.4); G.prop('prieststool', 143.8, 71.6, 1.2, 1.2); G.prop('confess', 131.5, 85.8, 2.8, 2.6);
  for (let r = 0; r < 4; r++) { G.prop('pew', 134.1, 75.4 + r * 2.5, 5.2, 1); G.prop('pew', 143.9, 75.4 + r * 2.5, 5.2, 1); }
  for (const [x, y] of [[135.6, 70.6], [142.4, 70.4], [130.7, 78], [147.3, 78], [130.7, 82.4], [147.3, 82.4], [146.8, 88.2]]) G.prop('candles', x, y, 0.9, 0.9, { soft: 1 });
  G.link('crypt', '地窖的門', [131, 70, 133, 71], 'chapel', { gate: NO, use: 1, key: 1, pair: 'crypt2', land: [132.4, 73.2] });

  // ---------- 深海廊：賽馬場 ↔ 拍賣廳 ----------
  G.area('deep', '深海廊', 5, 'L', [[65, -1, 108, 4]], { size: '44×10（含玻璃外的水）' });
  G.door('deepW', [64, 1, 64, 4], 5, 'track', 'deep'); G.door('deepE', [109, 1, 110, 4], 5, 'auction', 'deep');
  G.notes.push({ t: 'sea', name: '玻璃外面的水', r: [65, -4, 108, -2] }, { t: 'sea', name: '', r: [65, 5, 108, 5] }, { t: 'sea', name: '', r: [65, 6, 94, 6] });
  for (const x of [75, 97]) G.prop('bench', x, -0.5, 4, 0.8);
  G.link('gvent2', '通風口（從溫室下來）', [86, -1, 87, 0], 'deep', { gate: 0, exit: 1, land: [87, 1.8] });

  // ---------- 舊館：最北邊，賭場還沒翻修前的樣子 ----------
  G.area('old', '舊館', NO, 'O', [[14, -26, 53, -3]], { size: '40×24' });
  G.door('boards', [32, -2, 35, 0], NO, 'track', 'old', 'boards');
  for (const [x, y] of [[23, -17.6], [33.6, -18.6], [44.4, -17.2], [28.4, -10], [39.6, -10.4]]) G.prop('oldt', x, y, 3.4, 2.6, { round: 1 });
  for (let i = 0; i < 7; i++) G.prop('crank', 15.6, -20 + i * 2.2, 1.4, 1.4, { n: i }); for (let i = 0; i < 7; i++) G.prop('crank', 52.4, -20 + i * 2.2, 1.4, 1.4, { n: i + 7, flip: 1 });
  G.prop('oldbar', 47.4, -23.2, 9, 1.1); G.prop('oldshelf', 47.4, -25.6, 9, 0.8); G.prop('photos', 33.6, -26, 9, 1, { soft: 1 }); G.prop('pillar2', 28.4, -14.2, 1.4, 1.4); G.prop('pillar2', 39.6, -14.2, 1.4, 1.4);
  for (const [x, y] of [[19, -25.2], [27.4, -25.2], [40, -25.2], [18.6, -4], [28.8, -4], [38.4, -4], [48.6, -4], [28.4, -14.2], [39.6, -14.2]]) G.prop('kero', x, y, 0.7, 0.7, { soft: 1 });
  G.npc('櫃檯後的人', 47.4, -24.4, { hush: 1 }); G.npc('看不清臉的人', 33.6, -20.6, { hush: 1 });
  G.link('crypt2', '往小教堂', [15, -25, 17, -24], 'old', { gate: NO, use: 1, key: 1, pair: 'crypt', land: [17, -22.2] });

  // ---------- 酒吧往拳場的樓梯、廚房的送餐梯 ----------
  G.link('ringstairs', '往拳場 ↓', [125, 65, 127, 67], 'bar', { gate: 2, to: 'B', walk: 1, land: [123, 66.5] });
  G.link('dumb', '送餐梯', [98, 58, 99, 59], 'kitchen', { gate: NO, use: 1, solo: 1, pair: 'dumb2', to: '2', land: [100.6, 60] });

  // ---------- 原有區域多出來的擺設 ----------
  G.prop('winners', 68, 86.9, 2.8, 0.8); G.prop('oldslot', 13, 75.3, 1.4, 1.4);
  [84.7, 86, 87.3, 92.9, 94.2, 95.4].forEach((x, i) => G.prop('portrait', x, 14.6, 1, 0.9, { soft: 1, n: i }));
  G.prop('scope', 57.8, 29.4, 0.8, 0.8); G.prop('covered', 118.4, 23.4, 2.4, 1.9);
  for (let i = 0; i < 3; i++) G.prop('pedestal', 119 + i * 3.2, 5.2, 1.3, 1.1, { n: i });
}

// ================================================================== 二樓
function second(S, NO) {
  S.link('gvent', '通風口', [67, 1, 68, 2], 'green', { gate: 8, use: 1, one: 1, pair: 'gvent2' });
  S.link('dumb2', '送餐梯', [64, 42, 65, 43], 'box4', { gate: NO, use: 1, solo: 1, pair: 'dumb', to: 'G', land: [63.9, 44.6] });
  [[12.4, 25], [12.4, 34], [12.4, 43], [57, 48.6]].forEach(([x, y], i) => S.prop('callbell', x, y, 0.8, 0.8, { soft: 1, n: i }));
  S.prop('creeper', 42.2, 21.4, 1.6, 1.6, { round: 1 });
}
// ================================================================== 頂樓
function roof(R) { R.prop('telescope', 23.8, 21.6, 0.9, 0.9); }

// ================================================================== 地下室
function basement(B, NO) {
  const hall = B.areas.find((A) => A.id === 'hallB'); hall.rects.push([59, 1, 92, 3]); B.fill([59, 1, 92, 3], 'u');      // 員工通道往東延長
  B.link('cellar', '員工樓梯 ↑', [90, 1, 92, 3], 'hallB', { gate: NO, to: 'G', walk: 1, land: [88.2, 2.5] });

  B.area('under', '地下前廳', 0, 'W', [[61, 19, 74, 28]], { size: '14×10', kind: 'main' });
  B.link('under', '往外場 ↑', [61, 24, 63, 27], 'under', { gate: 0, to: 'G', walk: 1, land: [65.4, 26] });
  B.prop('bench', 71.4, 27.9, 4, 0.9); B.prop('poster', 64, 18.6, 2, 0.8, { soft: 1 }); B.prop('poster', 72.6, 18.6, 2, 0.8, { soft: 1, n: 1 }); B.prop('bulb', 68, 23, 1, 1, { soft: 1 });

  // ---------- 醫務室 ----------
  B.area('infirm', '醫務室', 0, 'H', [[61, 5, 74, 16]], { size: '14×12' });
  B.door('infS', [66, 17, 69, 18], 0, 'under', 'infirm'); B.door('infN', [66, 4, 67, 4], NO, 'infirm', 'hallB', 'staff');
  B.prop('bed', 62.6, 7.4, 3, 1.6); B.prop('bed', 62.6, 10.6, 3, 1.6); B.prop('bed', 62.6, 13.8, 3, 1.6); B.prop('curtain', 72.4, 7, 5.2, 4);
  B.prop('cabinet', 74.2, 12.4, 1, 4); B.prop('desk', 71, 14, 3.6, 1.4); B.npc('醫生', 71, 12.4);

  // ---------- 地下拳場 ----------
  B.area('ring', '地下拳場', 2, 'Q', [[77, 23, 110, 48]], { size: '34×26' });
  B.door('ringW', [75, 24, 76, 27], 2, 'under', 'ring'); B.fill([86, 29, 101, 42], 'C');
  B.area('cage', '擂台', NO, 'A', [[87, 30, 100, 41]], { part: 'ring', size: '14×12' }); B.door('cageS', [92, 42, 95, 42], NO, 'ring', 'cage', 'cage', 'A').ax = 'y';
  for (const x of [84.6, 92, 105.6]) B.prop('bleach', x, 24.2, 6, 1.6); for (const y of [32, 39.4]) { B.prop('bleach', 80, y, 1.6, 6); B.prop('bleach', 107.4, y, 1.6, 6); }
  B.prop('betdesk', 84.6, 46.4, 4.4, 1.2); B.prop('champ', 108.4, 46.4, 1.8, 1.8); B.prop('gong', 97.6, 44, 0.9, 0.9); B.prop('crate', 90.4, 47.8, 3, 1.2);
  for (const [x, y] of [[90, 33], [97, 33], [93.5, 38]]) B.prop('bulb', x, y, 1, 1, { soft: 1 });
  B.npc('場主', 84.6, 47.9); B.npc('擂台冠軍', 106.6, 46);
  B.link('ringstairs', '往酒吧 ↑', [77, 46, 79, 48], 'ring', { gate: 2, to: 'G', walk: 1, land: [81, 47.4] });

  // ---------- 抵押品倉庫 ----------
  B.area('depot', '抵押品倉庫', NO, 'E', [[77, 5, 102, 20]], { size: '26×16' });
  B.door('depN', [88, 4, 89, 4], NO, 'hallB', 'depot', 'staff'); B.door('depS', [99, 21, 100, 22], NO, 'ring', 'depot', 'staff');
  for (const y of [8.4, 12.2, 16]) for (const x of [82.8, 96.2]) B.prop('rack2', x, y, 9, 1.4, { n: y * 3 + x | 0 });
  B.prop('trunks', 78.4, 19.6, 2.4, 1.6); B.prop('sheet', 84.6, 19.7, 3.6, 1.5); B.prop('sheet', 92.6, 19.8, 2.4, 1.3); B.prop('trunks', 101.8, 5.8, 1.6, 1.6);

  // ---------- 下水道 ----------
  B.area('sewer', '下水道', NO, 'K', [[90, 52, 110, 54]], { kind: 'staff', size: '寬 3' });
  B.door('grate', [104, 49, 106, 51], NO, 'ring', 'sewer', 'grate').leaf = 0.14;
  B.link('sewer', '往上爬 ↑', [90, 52, 91, 54], 'sewer', { gate: NO, use: 1, one: 1, pair: 'sewer2', to: 'G' });
}

const TRAVEL = [
  { id: 'under', a: ['G', 'under'], b: ['B', 'under'], t: 1 }, { id: 'ringstairs', a: ['G', 'ringstairs'], b: ['B', 'ringstairs'], t: 1 }, { id: 'cellar', a: ['G', 'cellar'], b: ['B', 'cellar'], t: 1 },
  { id: 'crypt', a: ['G', 'crypt'], b: ['G', 'crypt2'], t: 2 }, { id: 'dumb', a: ['G', 'dumb'], b: ['2', 'dumb2'], t: 2.5 },
  { id: 'sewer', a: ['B', 'sewer'], b: ['G', 'sewer2'], t: 2, one: 1 }, { id: 'gvent', a: ['2', 'gvent'], b: ['G', 'gvent2'], t: 2, one: 1 }
];

return { ground, second, roof, basement, TRAVEL };
});
