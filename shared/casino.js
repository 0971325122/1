/*
 * PIXEL ARENA - 賭場（V0.56，社交模式專用的地圖；伺服器與瀏覽器共用）
 *
 * 四層樓放在同一張地圖裡：地面層 150×138（V0.58 往北多 28 排）、二樓 70×54、頂樓 40×33、地下室 112×56。V0.58 新增的區域、通道和擺設在 shared/casinomore.js。版面是使用者確認過的設計稿（docs/casino/ 的圖）。
 * 設計稿把四層擠在大約 260×150 裡；真正的地圖把樓層之間拉開 20 格以上（玩家看不到），穿牆的範圍招式才不會打到隔壁樓層。
 *   node docs/casino/check.js      逐條檢查（連通、出口、門禁、寬度、跑到大門幾秒）
 *   node docs/casino/draw.js       畫成設計圖
 * 規則在 server/casino.js，畫面在 public/js/casino.js（像素圖 casinoart.js）。
 *
 * 座標單位是「格」（16 px），每一層各自從左上角 (0, 0) 算起；at = 這一層放在整張地圖的哪裡。
 * 矩形一律是 [x0, y0, x1, y1]，含頭含尾。家具的座標是中心點、可以帶小數。
 *
 * 門禁 gate（由低到高）：0 所有人  1 生鐵  2 紫水晶  3 青金  4 白金  5 琥珀  6 紅寶石  7 鑽石  8 祖母綠  9 黃金  10 藍鑽  11 粉鑽  99 不開放
 * 門的 a、b：a 是外面、b 是裡面。等級只管「從 a 進 b」，從裡面出來誰都可以。
 *
 * OPEN：蓋好、走得到的樓層（第 2 批地面層、第 3 批其他三層；沒列的樓層整塊是實心的）
 *
 * 外面用得到的（座標都換成整張地圖的像素）：
 *   DEF          給 shared/maps.js 建地圖
 *   floors / areas / doors / links / props / npcs   整理過的清單。areas[i].i、doors[i].i = 第幾個（協定裡送的是這個）
 *   floorAt(x, y) → 樓層或 null    areaAt(x, y) → 區域或 null（門的位置是 null）    linkAt(x, y) → 樓層連接或 null
 *   gear(eq, lo)  賭場裡的裝備倍率：不耗體力；「移動輔助裝備」改成移速 +5%。伺服器和移動預測都用這個
 *   useAt(x, y)  站在這裡按 F 會做什麼：{ kind: 'vent' 滑下通風口 | 'jump' 翻過迴廊的欄杆（多 x、y = 落在大廳的哪裡） | 'lock' 包廂的門上鎖、開鎖（多 door） } 或 null
 *   mirror(x, y) 迴廊和大廳上下疊在一起：站在迴廊的人投影到大廳的哪裡、站在大廳挑空底下的人投影到二樓的哪裡（{ x, y, up }）；不在那裡 = null
 *   partner(link, 樓層) 同一座樓梯、電梯在另一層的那一端
 *   tables / machines   賭桌、老虎機在哪裡、位子在哪裡（第 6 批；規則在 shared/gamble.js）
 *   plan         設計稿的原始資料（docs/casino 的檢查和畫圖用）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./casinomore.js'), require('./casinofloors.js'));
  else { root.PA = root.PA || {}; root.PA.CASINO = factory(root.PA.CASINO_MORE, root.PA.CASINO_FLOORS); }
})(typeof self !== 'undefined' ? self : this, function (MORE, LEVELS) {
'use strict';
const OPEN = ['G', '2', 'R', 'B', '3', '4', 'L'], T = 16;
const W = 412, H = 242;
const RANKS = ['所有人', '生鐵', '紫水晶', '青金', '白金', '琥珀', '紅寶石', '鑽石', '祖母綠', '黃金', '藍鑽', '粉鑽'];
const NO = 99;

// up：這一層往北多幾排（V0.58）。原本的座標都不用動：多出來的那幾排是負的 y（F.y0 = −up），F.rows = 一共幾排
function floor(id, name, w, h, at, up) {
  const g = Array.from({ length: h }, () => Array(w).fill('#')), y0 = -(up || 0); for (let y = y0; y < 0; y++) g[y] = Array(w).fill('#');
  const F = { id, name, w, h, y0, rows: h - y0, at, g, areas: [], doors: [], props: [], links: [], npcs: [], notes: [] };
  F.fill = (r, c) => { for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) g[y][x] = c; };
  // 一區：id、名稱、門禁、地板字元、範圍（可以好幾塊）；o.size = 需求寫的尺寸、o.kind = 'main' 主要通道 / 'staff' 員工通道 / 'room'
  F.area = (id2, nm, gate, c, rects, o) => { rects.forEach((r) => F.fill(r, c)); F.areas.push(Object.assign({ id: id2, name: nm, gate, c, rects, kind: 'room', floor: id }, o)); };
  // 門：把牆挖開。kind：gate 一般的門禁門、main 大門、staff 員工門、secret 暗門、open 只是通道的開口、vault 圓形鐵門
  F.door = (id2, r, gate, a, b, kind, c) => { F.fill(r, c || 'D'); F.doors.push({ id: id2, r, gate, a, b, kind: kind || 'gate', floor: id }); return F.doors[F.doors.length - 1]; };
  // 家具：type、中心、寬高（格）；o.soft = 不擋人（地毯、燈光…）；o.round = 圓的
  F.prop = (t, x, y, pw, ph, o) => { F.props.push(Object.assign({ t, x, y, w: pw, h: ph }, o)); };
  F.link = (id2, nm, r, area, o) => { F.links.push(Object.assign({ id: id2, name: nm, r, area }, o)); };
  F.npc = (nm, x, y, o) => { F.npcs.push(Object.assign({ name: nm, x, y }, o)); };
  return F;
}
const ell = (F, cx, cy, rx, ry, c, only) => { for (let y = F.y0; y < F.h; y++) for (let x = 0; x < F.w; x++) { const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v <= 1 && (!only || only.includes(F.g[y][x]))) F.g[y][x] = c; } };

// ================================================================== 地面層 150×110
const G = floor('G', '地面層', 150, 110, [0, 38], 28);
{
  // ---------- 外場、後巷 ----------
  G.area('yard', '外場', 0, 'o', [[1, 91, 148, 108]], { size: '150×20', kind: 'main' });
  G.area('alley', '後巷', 0, 'y', [[1, 6, 5, 90]], { kind: 'lane', size: '寬 5' });
  G.fill([68, 91, 81, 93], 't');                                                       // 台階
  G.prop('carpet', 75, 99, 6, 11, { soft: 1 });
  G.prop('puddle', 60, 100, 9, 3, { soft: 1 }); G.prop('puddle', 92, 104, 11, 3, { soft: 1 }); G.prop('puddle', 32, 105, 8, 2.4, { soft: 1 }); G.prop('puddle', 132, 98, 7, 2.6, { soft: 1 }); G.prop('puddle', 3.4, 44, 2.6, 5, { soft: 1 });
  for (let i = 0; i < 5; i++) G.prop(i === 3 ? 'vendbad' : 'vend', 108.5 + i * 3.4, 91.8, 2, 1.6);
  for (const x of [98, 104, 130, 138]) G.prop('bench', x, 107.2, 4, 1.1, { wake: 1 });
  for (const x of [128.5, 101, 141.4]) G.prop('bin', x, x === 128.5 ? 91.7 : 107.3, 1.1, 1.1);
  for (const x of [20, 46, 64, 86, 116, 144]) { G.prop('lamp', x, 96.5, 0.7, 0.7); G.prop('lamp', x === 86 ? 82 : x - 8, 104.5, 0.7, 0.7); }
  for (let i = 0; i < 3; i++) G.prop('carriage', 15 + i * 11, 94.2, 7, 2.8);
  G.prop('neon', 75, 90.4, 34, 0.8, { soft: 1 }); G.prop('neon', 30, 90.4, 26, 0.8, { soft: 1 }); G.prop('neon', 118, 90.4, 22, 0.8, { soft: 1 });
  G.prop('crate', 1.8, 33, 1.5, 3); G.prop('bin', 5.1, 40, 1.3, 1.3); G.prop('crate', 1.8, 58, 1.5, 3); G.prop('bin', 1.7, 76, 1.3, 2.4); G.prop('crate', 5, 72, 1.6, 2.4); G.prop('crate', 5, 25, 1.6, 2);
  G.npc('車伕', 26, 97.6);
  G.npc('舊貨商', 2, 50);                                                                 // V0.57：後巷賣出千工具的人

  // ---------- 大廳：橢圓，左下註冊、右下衣帽間 ----------
  G.area('hall', '大廳', 0, 'h', [], { size: '44×36', box: [53, 54, 96, 89] });
  ell(G, 75, 72, 22, 18, 'h');
  G.fill([55, 80, 63, 88], 'h'); G.fill([86, 80, 94, 88], 'h');                          // 註冊櫃檯、衣帽間的凹室
  G.fill([57, 55, 61, 63], 'h'); G.fill([88, 55, 92, 63], 'h');                          // 左右兩側往北的走道口
  G.fill([70, 88, 79, 89], 'h');
  G.fill([68, 47, 81, 54], 't');                                                       // 大樓梯
  G.door('front', [71, 90, 78, 90], 0, 'yard', 'hall', 'main');
  G.prop('statue', 75, 72, 6, 6, { round: 1 }); G.prop('chandelier', 75, 72, 15, 12, { soft: 1, round: 1 });
  for (const [x, y] of [[64.5, 64], [85.5, 64], [64.5, 80], [85.5, 80]]) G.prop('gold', x, y, 2, 2, { round: 1 });
  G.prop('counter', 58.6, 83, 7.2, 1.2); G.prop('shelf', 58.8, 88.2, 7.6, 1);
  G.prop('counter', 91.4, 83, 7.2, 1.2); G.prop('rack', 91.2, 88.2, 7.6, 1); G.prop('rack', 91.2, 86, 5, 0.9);
  G.prop('sofa', 66.5, 71.9, 1.4, 5); G.prop('sofa', 83.6, 71.9, 1.4, 5);
  for (const x of [57.4, 92.6]) { G.prop('rope', x, 69.6, 5, 0.35); G.prop('rope', x, 74.4, 5, 0.35); }
  G.npc('註冊櫃檯', 58.6, 85); G.npc('衣帽間', 91.4, 84.6); G.npc('清潔工', 84.4, 85.6);
  G.npc('看門警衛', 55, 68.6, { guard: 1, dir: 0 }); G.npc('看門警衛', 95, 75.4, { guard: 1, dir: 4 });

  // ---------- 北廊：會員走的主通道，串起賽馬場、硬幣廳、餐廳、大廳 ----------
  G.area('north', '北廊', 1, 'n', [[9, 39, 96, 44]], { kind: 'main', size: '88×6' });
  G.door('hallNW', [57, 45, 61, 54], 1, 'hall', 'north', 'gate', 'n').leaf = 0.86;       // 走道很長，門板靠近大廳那一頭
  G.door('hallNE', [88, 45, 92, 54], 1, 'hall', 'north', 'gate', 'n').leaf = 0.86;
  for (const x of [22, 34, 46, 66, 76, 86]) G.prop('plant', x, 44.5, 1.1, 1.1);
  for (const x of [28, 40, 64, 75.5]) G.prop('bench', x, 39.4, 3.6, 0.9);

  // ---------- 硬幣廳 ----------
  G.area('coin', '硬幣廳', 1, 'c', [[12, 47, 51, 76]], { size: '40×30' });
  G.door('coinE', [52, 70, 52, 73], 1, 'hall', 'coin');
  G.door('coinN', [13, 45, 16, 46], 1, 'north', 'coin');
  const bank = (x, y, w, h) => G.prop('slots', x, y, w, h);
  bank(24, 51.5, 10, 2); bank(37, 53, 9, 2); bank(46.2, 53, 2, 8);
  bank(18, 59, 2, 9); bank(22.5, 64, 2, 8); bank(17.5, 72.6, 6, 2); bank(31, 71.6, 11, 2); bank(44.8, 65, 2, 8);
  // 賭桌：game = 玩哪一種（shared/gamble.js 的 GAMES）、min = 最低下注（不寫就照玩法）、seats = 幾個位子、lv = 這一桌要幾級（不寫就照玩法）
  G.prop('dice', 27.6, 59.5, 3.4, 2, { game: 'bigsmall' }); G.prop('dice', 33.6, 59.5, 3.4, 2, { game: 'sum7' }); G.prop('bigwheel', 40.2, 59.6, 3.6, 3.6, { round: 1, game: 'wheel54' });
  G.prop('dice', 27.6, 65.4, 3.4, 2, { game: 'chain' }); G.prop('dice', 33.6, 65.4, 3.4, 2, { game: 'last' }); G.prop('roul', 39.8, 65.6, 3.8, 2, { game: 'mini' });
  G.prop('cart', 30.5, 47.7, 3.2, 1.2);
  for (const [x, y] of [[27.6, 57.9], [33.6, 57.9], [37.6, 58.4], [27.6, 63.8], [33.6, 63.8], [39.8, 64]]) G.npc('荷官', x, y);

  // ---------- 員工通道（西段）----------
  G.area('staffW', '員工通道（西）', NO, 'u', [[8, 49, 10, 76]], { kind: 'staff' });
  G.door('staffAlley', [6, 52, 7, 53], NO, 'alley', 'staffW', 'staff');
  G.door('staffCoin', [11, 68, 11, 69], NO, 'coin', 'staffW', 'staff');

  // ---------- 賽馬場 ----------
  G.area('track', '賽馬場', 3, 'r', [[8, 1, 63, 36]], { size: '56×36' });
  G.door('trackSW', [13, 37, 16, 38], 3, 'north', 'track');
  G.door('trackSE', [55, 37, 58, 38], 3, 'north', 'track');
  G.door('stable', [6, 18, 7, 20], 3, 'alley', 'track', 'gate');
  ell(G, 37, 15.5, 19.5, 12, 's'); ell(G, 37, 15.5, 13.5, 6.5, 'g');
  {                                                                                    // 跑道內外的矮欄杆（擋人、看得過去），各留缺口
    const at = (x, y) => G.g[y][x], near = (x, y, c) => { for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (at(x + i, y + j) === c) return true; return false; }, put = [];
    for (let y = 3; y <= 28; y++) for (let x = 16; x <= 58; x++) if ((at(x, y) === 's' && near(x, y, 'r')) || (at(x, y) === 'g' && near(x, y, 's'))) put.push([x, y]);
    put.forEach(([x, y]) => { G.g[y][x] = 'f'; });
    for (const r of [[17, 14, 19, 17], [54, 14, 57, 17], [35, 25, 38, 28], [35, 19, 38, 23]]) for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) if (at(x, y) === 'f') G.g[y][x] = 's';
  }
  G.props.push({ t: 'track', x: 37, y: 15.5, w: 38, h: 23, soft: 1 });
  G.prop('fountain', 37, 15.5, 5, 3.4, { round: 1 });
  for (let i = 0; i < 6; i++) G.prop('stall', 10.6, 4.6 + i * 2.4 + (i > 5 ? 3 : 0), 5, 0.4);
  for (let i = 0; i < 3; i++) G.prop('stall', 10.6, 23 + i * 2.4, 5, 0.4);
  for (const [y, n] of [[30.4, 0], [33.6, 1]]) for (let i = 0; i < 4; i++) G.prop('stand', 22.6 + i * 8.6 + n * 1.2, y, 6.4, 1.6);
  G.prop('counter', 61.6, 14, 1.4, 14, { game: 'race' }); G.prop('board', 63.2, 25, 0.8, 5);
  G.npc('投注員', 63, 11); G.npc('馬伕', 14.6, 26);

  // ---------- 餐廳與休息室 ----------
  G.area('dining', '雅座餐廳', 4, 'e', [[66, 15, 95, 36]], { size: '30×22（含休息室）' });
  G.area('lounge', '休息室', 4, 'l', [[84, 15, 95, 25]], { part: 'dining' });
  G.fill([83, 15, 83, 26], '#'); G.fill([83, 26, 95, 26], '#'); G.fill([83, 18, 83, 21], 'l'); G.fill([87, 26, 90, 26], 'l');
  G.door('dineW', [69, 37, 72, 38], 4, 'north', 'dining');
  G.door('dineE', [79, 37, 82, 38], 4, 'north', 'dining');
  G.notes.push({ t: 'view', name: '夜景庭院（落地窗外，只能看）', r: [66, 7, 95, 13] });
  for (const [x, y] of [[69.6, 19], [74.6, 18], [79.4, 19.4], [69.4, 25], [74.8, 24.4], [79.6, 25.6], [69.8, 31], [75.4, 30.6], [81.4, 31.2]]) G.prop('dine', x, y, 1.9, 1.9, { round: 1 });
  G.prop('fire', 90, 15.5, 4, 1); G.prop('sofa', 87, 19.2, 1.3, 3.4); G.prop('sofa', 90, 18.6, 2, 1.2);
  G.prop('roul', 92, 22.8, 4.6, 2.2, { game: 'french' }); G.npc('荷官', 92, 21); G.prop('cardt', 88.6, 31.6, 5.4, 2.8, { round: 1, game: 'holdem' }); G.npc('荷官', 88.6, 29.4);
  G.npc('領班', 74.4, 35.4); G.npc('看門警衛', 77.8, 40.4, { guard: 1, dir: 2 });

  // ---------- 展示廊、拍賣廳、電梯廳 ----------
  G.area('link', '展示廊', 4, 'n', [[97, 7, 102, 20], [97, 7, 109, 11]], { kind: 'main' });
  G.door('loungeE', [96, 17, 96, 20], 4, 'dining', 'link', 'open', 'n');
  G.area('auction', '拍賣廳', 5, 'a', [[111, 4, 140, 27], [111, 1, 116, 3]], { size: '30×24（含準備室）' });
  G.fill([111, 18, 121, 27], '#');
  G.area('prep', '準備室', NO, 'u', [[111, 19, 120, 27]], {});
  G.door('aucW', [110, 7, 110, 10], 5, 'link', 'auction');
  G.door('prepIn', [121, 21, 121, 22], NO, 'auction', 'prep', 'staff');
  G.prop('podium', 124.8, 16.4, 4.6, 3.4);
  for (const [r, a0, a1, n] of [[9.4, -1.3, 0.42, 4], [12.6, -1.12, 0.3, 5], [15.8, -0.92, 0.24, 5]]) for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i + 0.5) / n; const x = 121 + Math.cos(a) * r, y = 19 + Math.sin(a) * r; if (x < 139.2 && y > 4.8 && y < 26.4) G.prop('seat', x, y, 1.5, 1, { rot: a * 180 / Math.PI + 90 }); }
  for (const [x, y] of [[113, 20.2], [116.4, 20.2], [113, 26.4], [117.6, 26.4]]) G.prop('crate', x, y, 1.6, 1.4);
  G.npc('拍賣師', 123.2, 13.6);
  G.area('lift0', '電梯廳', 2, 'v', [[124, 30, 137, 35], [138, 31, 140, 34]], { kind: 'main', size: '14×6' });
  G.door('aucS', [130, 28, 133, 29], 5, 'lift0', 'auction');
  G.prop('sofa', 126, 30.6, 3, 1.2); G.prop('plant', 124.7, 34.6, 1.1, 1.1);
  G.npc('看門警衛', 136.6, 30.8, { guard: 1, dir: 2 }); G.npc('看門警衛', 108.8, 11.2, { guard: 1, dir: 4 });

  // ---------- 二十一點區 ----------
  G.area('jack', '二十一點區', 2, 'j', [[109, 38, 142, 61]], { size: '34×24' });
  G.door('jackN', [129, 36, 132, 37], 2, 'jack', 'lift0', 'open', 'j');
  for (const [t, x, y, w, h, o] of [['jackt', 114, 44.6, 4, 2, { game: 'jack' }], ['jackt', 122, 44.6, 4, 2, { game: 'jack' }], ['roul', 130, 44.6, 4.6, 2.2, { game: 'amer' }], ['dice', 138, 44.6, 4, 2, { game: 'sicbo' }],
    ['jackt', 114, 53.8, 4, 2, { game: 'jack' }], ['cardt', 122, 54.2, 3.6, 2.6, { round: 1, game: 'thirteen' }], ['roul', 130, 53.8, 4.6, 2.2, { game: 'amer' }], ['cardt', 138, 54.2, 3.6, 2.6, { round: 1, game: 'thirteen' }]]) { G.prop(t, x, y, w, h, o); G.npc('荷官', x, y - h / 2 - 0.6); }
  for (const [x, y, a] of [[109.6, 38.6, 40], [142.4, 38.6, 140], [109.6, 61.4, -40], [142.4, 61.4, -140]]) G.prop('cctv', x, y, 1, 1, { soft: 1, rot: a });

  // ---------- 酒吧 ----------
  G.area('bar', '酒吧', 2, 'b', [[98, 65, 127, 88]], { size: '30×24' });
  G.door('barW', [97, 70, 97, 73], 2, 'hall', 'bar');
  G.door('barN', [117, 62, 120, 64], 2, 'bar', 'jack', 'open', 'b');
  G.prop('barc', 107.6, 65, 11, 10.4, { soft: 1 });                                      // 半圓吧台：畫一整個，擋人的是下面這 16 小塊
  for (let i = 0; i < 16; i++) { const a = 0.16 + (Math.PI - 0.32) * i / 15; G.prop('barp', 107.6 + Math.cos(a) * 4.9, 65 + Math.sin(a) * 4.7, 1.2, 1.2); }
  for (const [x, y] of [[106.8, 76.4], [111.4, 78.6], [115.6, 74.6], [109.6, 83.2], [114.4, 83], [123.4, 75.4], [123.6, 69.4]]) G.prop('table', x, y, 1.6, 1.6, { round: 1 });
  for (const [x, y] of [[103, 80.6], [119, 79.4]]) G.prop('cardt', x, y, 2.6, 2.6, { round: 1, game: 'bluff' });
  G.prop('stage', 124.4, 85.8, 7, 5.2, { soft: 1 }); G.prop('piano', 125.4, 86.6, 3, 2);
  G.prop('dark', 100.4, 86.2, 5.4, 5, { soft: 1 }); G.prop('table', 100, 87, 1.5, 1.4, { round: 1 });
  G.npc('情報販子', 98.7, 86.2); G.npc('酒保', 107.6, 66.6); G.npc('琴師', 122.7, 86.5);

  // ---------- 廚房、員工通道（東段）----------
  G.area('kitchen', '廚房', NO, 'k', [[98, 30, 104, 63]], { size: '7×34' });
  G.door('kitBar', [99, 64, 100, 64], NO, 'bar', 'kitchen', 'staff');
  G.door('kitBack', [103, 64, 104, 64], NO, 'bar', 'kitchen', 'staff');                 // 吧台裡面通廚房
  G.door('kitDine', [96, 32, 97, 33], NO, 'dining', 'kitchen', 'staff');
  G.prop('stove', 98.7, 50, 1.2, 9); G.prop('stove', 101.6, 41, 1.6, 7); G.prop('stove', 101.8, 56, 1.4, 5); G.prop('shelf', 101.4, 30.5, 5, 0.9);
  G.npc('廚師', 100.8, 47);
  G.area('staffE', '員工通道（東）', NO, 'u', [[106, 23, 107, 61]], { kind: 'staff' });
  G.door('kitStaff', [105, 58, 105, 59], NO, 'kitchen', 'staffE', 'staff');
  G.door('prepStaff', [108, 24, 110, 25], NO, 'prep', 'staffE', 'staff');

  // ---------- 樓層連接 ----------
  Object.assign(G.door('stairs', [68, 52, 81, 52], 6, 'hall', 'gallery', 'gate', 't'), { side: -1, rope: 1 });      // 大樓梯前的絨繩：紅寶石以上才拉開
  G.link('stairs', '大樓梯 ↑ 二樓', [69, 47, 80, 48], 'hall', { gate: 6, to: '2', walk: 1, land: [75, 50], wide: 4 });
  G.link('lift', '專用電梯', [138, 31, 140, 34], 'lift0', { gate: 7, need: 0, lift: 1, to: '2 / R / B' });
  G.link('stafflift', '員工電梯', [106, 60, 107, 61], 'staffE', { gate: NO, need: 0, lift: 1, to: 'B / 2' });
  G.link('staffstairs', '員工樓梯 ↓', [8, 74, 10, 76], 'staffW', { gate: NO, to: 'B', walk: 1, land: [9.5, 72.4] });
  G.link('vent', '通風口（屋頂滑下來）', [1, 11, 3, 12], 'alley', { gate: 0, exit: 1, land: [2.6, 13.8] });
}

// ================================================================== 二樓 70×54
LEVELS.ground(G, NO); MORE.ground(G, NO, ell);                                                                 // V0.58：典當行、裁縫店、小教堂、深海廊、舊館（shared/casinomore.js）
const S = floor('2', '二樓', 70, 54, [175, 27], 26);
{
  S.area('gallery', '迴廊', 6, 'i', [[16, 24, 53, 49]], { size: '繞挑空一圈，寬 4～5', kind: 'main' });
  S.fill([21, 28, 48, 45], '~');                                                       // 挑空：看得到樓下
  S.notes.push({ t: 'void', name: '大廳上方（挑空 28×18）', r: [21, 28, 48, 45] });
  S.area('landing', '梯廳', 6, 'i', [[32, 1, 39, 23]], { kind: 'main', size: '8×23' });
  S.area('red', '紅廳', 6, 'd', [[1, 1, 30, 22]], { size: '30×22' });
  S.door('redS', [20, 23, 23, 23], 6, 'gallery', 'red'); S.door('redE', [31, 8, 31, 11], 6, 'landing', 'red');
  for (const [x, y] of [[7.4, 7], [16, 14.6], [24.4, 6.6]]) { S.prop('pool', x, y, 9.6, 7.4, { soft: 1, round: 1 }); if (x < 24) S.prop('big', x, y, 6, 3.2, { round: 1, lv: 6, game: x < 10 ? 'holdem' : 'thirteen', min: x < 10 ? 200 : 100 }); else S.prop('roul', x, y, 5.4, 2.4, { lv: 6, game: 'french', min: 200 }); }
  S.prop('sofa', 4, 20.6, 4, 1.3); S.prop('sofa', 1.8, 14, 1.3, 4); S.prop('pillar', 9, 13, 1.4, 1.4); S.prop('pillar', 23.6, 13, 1.4, 1.4); S.prop('sofa', 28, 21, 3, 1.2);
  S.area('green', '溫室', 8, 'w', [[41, 1, 68, 22]], { size: '28×22' });
  S.door('greenW', [40, 8, 40, 11], 8, 'landing', 'green'); S.door('greenS', [47, 23, 50, 23], 8, 'gallery', 'green');
  S.prop('pond', 55.4, 11.6, 9, 5.4, { round: 1 });
  for (const [x, y, w, h] of [[44.6, 4.2, 4, 3.4], [50.6, 3.4, 4, 2.6], [58.6, 3.6, 4.4, 2.8], [65.4, 5, 3.6, 4.4], [45, 14.8, 3.2, 3], [48.6, 18.4, 2.6, 2.4], [55, 19, 5, 2.6], [62.4, 17.6, 3.4, 3.4], [66.6, 12.6, 2.6, 3], [66.4, 20.6, 3, 2.2]]) S.prop('bush', x, y, w, h, { round: 1 });
  S.prop('bench', 62.6, 9.6, 1.1, 3.6);
  // 包廂：西邊三間、東邊一間
  [[4, 24], [4, 33], [4, 42]].forEach(([x, y], i) => {
    S.area('box' + (i + 1), '包廂' + '一二三'[i], 7, 'p', [[x, y, x + 9, y + 7]], { size: '10×8' });
    S.door('box' + (i + 1) + 'd', [14, y + 3, 15, y + 4], 7, 'gallery', 'box' + (i + 1)).lock = 1; S.door('box' + (i + 1) + 's', [3, y + 3, 3, y + 4], NO, 'box' + (i + 1), 'staff2', 'secret');
    S.prop('cardt', x + 5, y + 4.4, 3, 2.4, { round: 1, lv: 7, game: ['holdem', 'thirteen', 'bluff'][i], min: [500, 200, 500][i] }); S.prop('sofa', x + 5, y + 0.7, 5, 1.2); S.prop('sofa', x + 5, y + 7.3, 5, 1.2);
  });
  S.area('box4', '包廂四', 7, 'p', [[56, 42, 65, 49]], { size: '10×8' });
  S.door('box4d', [54, 45, 55, 46], 7, 'gallery', 'box4').lock = 1; S.door('box4s', [60, 50, 61, 50], NO, 'box4', 'staff2', 'secret');
  S.prop('cardt', 60.6, 46, 3, 2.4, { round: 1, lv: 7, game: 'last', min: 500 }); S.prop('sofa', 61, 42.7, 5, 1.2); S.prop('sofa', 65.2, 46, 1.2, 4);
  S.area('boss', '經理室', NO, 'm', [[56, 26, 67, 35]], { size: '12×10', hide: 1 });      // hide：單向玻璃，外面看不到裡面的人
  S.door('bossW', [54, 33, 55, 34], NO, 'gallery', 'boss', 'gate');
  S.notes.push({ t: 'glass', name: '單向玻璃', r: [54, 27, 55, 31] });
  S.prop('desk', 62.6, 29.6, 4, 1.8); S.prop('shelf', 62, 26.4, 8, 0.9); S.prop('safe', 67, 33, 1.4, 1.4); S.npc('經理', 62.6, 28);
  S.area('staff2', '員工通道（二樓）', NO, 'u', [[1, 24, 2, 52], [1, 51, 68, 52], [67, 38, 68, 52], [66, 38, 68, 39]], { kind: 'staff' });
  S.door('bossS', [67, 36, 67, 37], NO, 'boss', 'staff2', 'staff'); S.fill([67, 36, 68, 37], 'u'); S.fill([68, 36, 68, 37], '#');
  S.doors.find((d) => d.id === 'bossS').r = [66, 36, 67, 37]; S.fill([66, 36, 67, 37], 'D');
  for (const [x, y] of [[18, 26], [51.6, 26], [18, 47.8], [51.6, 47.8]]) S.prop('plant', x - (x < 30 ? 1.4 : -1.2), y - (y < 30 ? 1.3 : -1.3), 1.2, 1.2);
  S.link('stairs', '大樓梯 ↓ 大廳', [32, 17, 35, 20], 'landing', { gate: 6, to: 'G', walk: 1, land: [34, 21.9], wide: 1.2 }); S.fill([32, 17, 35, 22], 't');
  S.link('lift', '專用電梯', [34, 1, 37, 3], 'landing', { gate: 7, need: 7, lift: 1, to: 'G / R / B' });
  S.link('stafflift', '員工電梯', [67, 51, 68, 52], 'staff2', { gate: NO, need: 0, lift: 1, to: 'G / B' });
  S.link('jump', '翻過欄杆跳下去 ↓', [33, 28, 36, 29], 'gallery', { gate: 0, one: 1 });
  S.npc('荷官', 16, 12.2); S.npc('荷官', 7.4, 4.6); S.npc('荷官', 24.4, 4.2); S.npc('看門警衛', 24.6, 24.7, { guard: 1 }); S.npc('看門警衛', 46, 24.7, { guard: 1 });
}

// ================================================================== 頂樓 40×33
MORE.second(S, NO); LEVELS.second(S, NO);
const R = floor('R', '頂樓', 92, 33, [175, 104]);
{
  R.area('long', '長桌廳', 10, 'q', [[1, 1, 28, 18]], { size: '28×18' });
  R.area('foyer', '頂樓前廳', 10, 'v', [[30, 1, 38, 17]], { kind: 'main', size: '9×17' });
  R.area('goddess', '女神之間', 11, 'z', [[27, 20, 38, 31]], { size: '12×12' });
  R.area('roof', '屋頂', 10, 'x', [[1, 20, 25, 31]], { size: '25×12' });
  R.door('longE', [29, 8, 29, 11], 10, 'foyer', 'long');
  R.door('longS', [5, 19, 8, 19], 10, 'long', 'roof', 'open'); R.door('longS2', [18, 19, 21, 19], 10, 'long', 'roof', 'open');
  R.door('godN', [32, 18, 35, 19], 11, 'foyer', 'goddess'); R.door('godW', [26, 27, 26, 29], 11, 'roof', 'goddess');
  R.notes.push({ t: 'glass', name: '整面落地窗', r: [1, 19, 28, 19] });
  R.prop('longt', 14.6, 9, 18, 2.6, { lv: 10, game: 'holdem', min: 2000 }); for (let i = 0; i < 6; i++) { R.prop('chair', 7.6 + i * 2.9, 6.9, 1, 1); R.prop('chair', 7.6 + i * 2.9, 11.1, 1, 1); }
  R.prop('fire', 14.6, 1.5, 5, 1); R.prop('plant', 1.8, 1.8, 1.4, 1.4); R.prop('plant', 28.2, 1.8, 1.4, 1.4);
  R.prop('wheel', 33, 24, 4.4, 4.4, { round: 1 }); R.prop('table', 33, 28.8, 2, 2, { round: 1 });
  R.prop('tower', 4.6, 28.4, 4.6, 4.6, { round: 1 }); R.prop('sign', 15.6, 31.3, 14, 1.2); R.prop('box', 11.6, 25, 2.4, 1.6); R.prop('box', 21.4, 24.6, 1.6, 2.2);
  R.prop('sofa', 31, 14, 1.2, 4); R.prop('plant', 38.2, 16.8, 1.2, 1.2);
  R.link('lift', '專用電梯', [33, 1, 36, 3], 'foyer', { gate: 10, need: 10, lift: 1, to: 'G / 2 / B' });
  R.link('vent', '通風口 → 後巷', [23, 29, 25, 31], 'roof', { gate: 0, one: 1, use: 1 });
  R.npc('看門警衛', 31, 6.6, { guard: 1, dir: 0 }); R.npc('看門警衛', 36.8, 16.8, { guard: 1, dir: 6 });
  R.npc('莊家', 14.6, 6.2); R.npc('女神', 36, 22);
}

// ================================================================== 地下室 60×40
MORE.roof(R, NO); LEVELS.roof(R, NO);
const B = floor('B', '地下室', 112, 68, [175, 160]);
{
  B.area('hallB', '員工通道（地下）', NO, 'u', [[1, 1, 58, 3], [1, 16, 58, 19], [1, 4, 4, 15], [55, 4, 58, 15], [42, 4, 45, 15]], { kind: 'staff', size: '寬 3～4' });
  B.area('guard', '警衛室', NO, 'G', [[12, 5, 25, 14]], { size: '14×10' });
  B.area('watch', '監控室', NO, 'M', [[28, 5, 39, 14]], { size: '12×10' });
  B.door('guardS', [17, 15, 19, 15], NO, 'hallB', 'guard', 'staff'); B.door('gw', [26, 9, 27, 11], NO, 'guard', 'watch', 'staff'); B.door('watchE', [40, 9, 41, 11], NO, 'hallB', 'watch', 'staff');
  B.prop('locker', 18.6, 5.5, 12, 0.9); B.prop('desk', 21.6, 11, 3.6, 1.6); B.prop('board', 12.4, 10, 0.7, 5); B.prop('bench', 15.6, 8.6, 3, 0.9);
  B.prop('screens', 34, 5.5, 11, 1); B.prop('desk', 34, 8.6, 7, 1.4);
  B.area('cell1', '小黑屋一', NO, 'Z', [[4, 21, 11, 28]], { size: '8×8', single: 1 }); B.area('cell2', '小黑屋二', NO, 'Z', [[14, 21, 21, 28]], { size: '8×8', single: 1 });
  B.door('cell1d', [7, 20, 8, 20], NO, 'hallB', 'cell1', 'staff'); B.door('cell2d', [17, 20, 18, 20], NO, 'hallB', 'cell2', 'staff');
  B.prop('chair', 8, 25, 1.2, 1.2); B.prop('chair', 18, 25, 1.2, 1.2); B.prop('pool', 8, 25, 5, 5, { soft: 1, round: 1 }); B.prop('pool', 18, 25, 5, 5, { soft: 1, round: 1 });
  B.area('pipes', '管線夾層', NO, 'u', [[1, 30, 27, 32], [25, 20, 27, 30], [1, 20, 2, 30]], { kind: 'staff', size: '寬 3' });
  B.door('pipeN', [25, 20, 27, 20], NO, 'hallB', 'pipes', 'open', 'u');
  B.door('pipeW', [1, 20, 2, 20], NO, 'hallB', 'pipes', 'open', 'u');
  B.door('brick1', [9, 29, 10, 29], NO, 'cell1', 'pipes', 'brick'); B.door('brick2', [19, 29, 20, 29], NO, 'cell2', 'pipes', 'brick');
  B.area('vault', '金庫・保管箱區', 9, 'V', [[30, 21, 53, 28]], { size: '24×18（含內側）' });
  B.area('inner', '金庫內側', NO, 'V', [[30, 30, 53, 38]], { single: 1 });
  B.door('round', [40, 29, 43, 29], NO, 'vault', 'inner', 'vault'); B.door('vaultN', [33, 20, 35, 20], NO, 'hallB', 'vault', 'staff');
  B.area('liftB', '會員電梯廳', 9, 'v', [[55, 21, 58, 30]], { kind: 'main', size: '4×10' });
  B.door('vaultE', [54, 23, 54, 26], 9, 'liftB', 'vault');
  for (const x of [38.4, 45.8, 51]) B.prop('boxes', x, 21.5, x > 50 ? 3.6 : 5.6, 0.9); B.prop('boxes', 30.5, 25.6, 0.9, 5); B.prop('table', 48.6, 25.4, 3, 1.4);
  for (const [x, y] of [[33, 32.6], [37, 36], [46, 36], [50, 32.6], [33, 36.4], [50.6, 36.4]]) B.prop('cash', x, y, 3, 2);
  B.link('staffstairs', '員工樓梯 ↑', [1, 16, 3, 18], 'hallB', { gate: NO, to: 'G', walk: 1, land: [5.2, 17.6] });
  B.link('stafflift', '員工電梯', [57, 16, 58, 19], 'hallB', { gate: NO, need: 0, lift: 1, to: 'G / 2' });
  B.link('lift', '專用電梯', [55, 28, 58, 30], 'liftB', { gate: 9, need: 9, lift: 1, to: 'G / 2 / R' });
  B.npc('警衛長', 44.8, 27.6, { guard: 1 }); B.npc('監控員', 34, 10.4, { guard: 1 });
}

MORE.basement(B, NO); LEVELS.basement(B, NO);

// ================================================================== V0.59：三樓、四樓、電梯裡（shared/casinofloors.js）
const L3 = floor('3', '三樓', 130, 70, [0, 170]), L4 = floor('4', '四樓', 100, 60, [310, 1]), LC = floor('L', '電梯裡', 11, 10, [310, 90]);
LEVELS.third(L3, NO); LEVELS.fourth(L4, NO); LEVELS.cab(LC);

// 樓層之間：a、b = [樓層, 連接的 id]；t = 走過去要幾秒（設計值）；one = 只能從 a 到 b
const TRAVEL = [
  { id: 'stairs', a: ['G', 'stairs'], b: ['2', 'stairs'], t: 1 },
  { id: 'lift', a: ['G', 'lift'], b: ['2', 'lift'], t: 3 }, { id: 'lift', a: ['G', 'lift'], b: ['R', 'lift'], t: 3 }, { id: 'lift', a: ['G', 'lift'], b: ['B', 'lift'], t: 3 },
  { id: 'lift', a: ['2', 'lift'], b: ['R', 'lift'], t: 3 }, { id: 'lift', a: ['2', 'lift'], b: ['B', 'lift'], t: 3 }, { id: 'lift', a: ['R', 'lift'], b: ['B', 'lift'], t: 3 },
  { id: 'stafflift', a: ['G', 'stafflift'], b: ['B', 'stafflift'], t: 3 }, { id: 'stafflift', a: ['G', 'stafflift'], b: ['2', 'stafflift'], t: 3 }, { id: 'stafflift', a: ['2', 'stafflift'], b: ['B', 'stafflift'], t: 3 },
  { id: 'staffstairs', a: ['G', 'staffstairs'], b: ['B', 'staffstairs'], t: 1 },
  { id: 'vent', a: ['R', 'vent'], b: ['G', 'vent'], t: 2, one: 1 },
  { id: 'jump', a: ['2', 'jump'], b: ['G', 'hallcenter'], t: 0.6, one: 1 }
].concat(MORE.TRAVEL, LEVELS.TRAVEL);
// 迴廊挑空的左上角 (21, 28) 對到大廳的 (61, 63)：1:1，跳下去就落在正下方
const VOID = { from: [21, 28], to: [61, 63] };

// ================================================================== 整理成遊戲用的資料（整張地圖的像素座標）
const LOW = '~fC$';                     // 擋人、看得過去的格子
const LEAF = 8;                          // 門板多厚（px）
const floors = [G, S, R, B, L3, L4, LC], STACK = [2, 5, 4, 1, 0, 3], CAB = 6, areas = [], doors = [], links = [], props = [], npcs = [], byId = {};
const areaGrid = new Uint8Array(W * H), HALL = G.areas.find((A) => A.id === 'hall'), YARD = G.areas.find((A) => A.id === 'yard');
const open = (F) => OPEN.indexOf(F.id) >= 0, gpx = (F, r) => ({ x: (F.at[0] + r[0]) * T, y: (F.at[1] + r[1]) * T, w: (r[2] - r[0] + 1) * T, h: (r[3] - r[1] + 1) * T });
floors.forEach((F, fi) => {
  F.i = fi; F.box = { x: F.at[0] * T, y: (F.at[1] + F.y0) * T, w: F.w * T, h: F.rows * T };
  F.areas.forEach((A) => { A.i = areas.length; A.f = fi; areas.push(A); byId[A.id] = A; });
  const put = (x, y, A) => { areaGrid[(F.at[1] + y) * W + F.at[0] + x] = A ? A.i + 1 : 0; };
  F.areas.forEach((A) => A.rects.forEach((r) => { for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) if (F.g[y][x] !== '#') put(x, y, A); }));
  if (F.id === 'G') {                    // 大廳是橢圓，不是矩形；大樓梯算大廳、門口的台階算外場
    for (let y = 47; y <= 89; y++) for (let x = 53; x <= 96; x++) if (F.g[y][x] === 'h' || (F.g[y][x] === 't' && y < 60)) put(x, y, HALL);
    for (let y = 91; y <= 93; y++) for (let x = 68; x <= 81; x++) put(x, y, YARD);
  }
  F.doors.forEach((d) => {
    d.i = doors.length; d.f = fi; doors.push(d);
    for (let y = d.r[1]; y <= d.r[3]; y++) for (let x = d.r[0]; x <= d.r[2]; x++) put(x, y, null);
    // 走過這道門是上下走（axis 'y'）還是左右走（'x'）：看門的兩邊是不是牆
    const wall = (x, y) => (F.g[y] || [])[x] === '#', b = gpx(F, d.r), m = d.leaf === undefined ? 0.5 : d.leaf;
    d.axis = d.ax || (wall(d.r[0] - 1, d.r[1]) && wall(d.r[2] + 1, d.r[1]) ? 'y' : 'x');
    d.box = b;
    d.leafBox = d.axis === 'y' ? { x: b.x, y: Math.round(b.y + b.h * m - LEAF / 2), w: b.w, h: LEAF } : { x: Math.round(b.x + b.w * m - LEAF / 2), y: b.y, w: LEAF, h: b.h };
    // 裡面（b）在門的哪一邊：+1 = 座標大的那一邊
    const at = d.axis === 'y' ? [(d.r[0] + d.r[2]) >> 1, d.r[3] + 1] : [d.r[2] + 1, (d.r[1] + d.r[3]) >> 1], k = areaGrid[(F.at[1] + at[1]) * W + F.at[0] + at[0]], A = k ? areas[k - 1] : null, inner = byId[d.b] || F.areas.find((q) => q.id === d.b);
    if (d.side === undefined) d.side = A && (A === inner || A.part === d.b) ? 1 : -1;
    d.shut = d.kind !== 'open' && d.kind !== 'main';      // 有門板的門；大門和通道永遠開著
  });
  F.links.forEach((l) => { l.i = links.length; l.f = fi; l.box = gpx(F, l.r); links.push(l); });
  F.props.forEach((o) => { props.push(Object.assign({}, o, { f: fi, x: (F.at[0] + o.x) * T, y: (F.at[1] + o.y) * T, w: o.w * T, h: o.h * T, open: open(F) })); });
  F.npcs.forEach((n) => { npcs.push(Object.assign({}, n, { f: fi, x: (F.at[0] + n.x) * T, y: (F.at[1] + n.y) * T, open: open(F) })); });
});
/*
 * 賭桌 tables[i] = { i, game, lv 要幾級, min 最低下注, f 第幾層, x, y, w, h, seats: [{ x, y, dir }] }；老虎機 machines = { 編號: { id, x, y, dir, bank } }
 * 位子：半月桌坐圓的那一邊、圓桌坐一圈（上面那一格留給荷官）、方桌坐下面和兩邊、轉盤站在前面兩排。擋到牆或別的家具的位子由測試檢查。
 */
const TAU = Math.PI * 2, face = (dx, dy) => ((Math.round(Math.atan2(dy, dx) / (TAU / 8)) % 8) + 8) % 8, SEATS = { bigsmall: 7, sum7: 7, mini: 7, wheel54: 12, chain: 6, last: 8, sicbo: 7, amer: 8, jack: 6, bluff: 6, thirteen: 4, french: 7, holdem: 8 }, LV = { sicbo: 2, amer: 2, jack: 2, bluff: 2, thirteen: 3, race: 3, holdem: 4, french: 4 };
function seatsOf(o, n) {
  const l = [], hw = o.w / 2 + 10, hh = o.h / 2 + 10, put = (x, y) => { const dx = x - o.x, dy = y - o.y, k = Math.max(1, Math.min((hw - 0.5) / (Math.abs(dx) || 1e-6), (hh - 0.5) / (Math.abs(dy) || 1e-6))); x = o.x + dx * k; y = o.y + dy * k; l.push({ x: Math.round(x), y: Math.round(y), dir: face(o.x - x, o.y - y) }); };      // 桌子的碰撞是方的：角落的位子往外推到不卡住
  if (o.t === 'bigwheel') { for (let r = 0; r < 2; r++) for (let i = 0; i < n / 2; i++) put(o.x + (i - (n / 2 - 1) / 2) * 17 + (r ? 4 : -4), o.y + hh + 2 + r * 17); return l; }
  if (o.t === 'jackt') { for (let i = 0; i < n; i++) { const a = Math.PI * (0.06 + 0.88 * i / (n - 1)); put(o.x + Math.cos(a) * (o.w / 2 + 9), o.y - o.h / 2 + 5 + Math.sin(a) * (o.h + 6)); } return l; }
  if (o.round) { const dealer = o.f === 0 && o.t === 'cardt' && o.w > o.h ? 1 : 0; for (let i = 0; i < n; i++) { const a = dealer ? -Math.PI / 2 + TAU * (i + 1) / (n + 1) : -Math.PI / 2 + TAU * (i + 0.5) / n; put(o.x + Math.cos(a) * hw, o.y + Math.sin(a) * hh); } return l; }
  if (o.t === 'longt') { for (let i = 0; i < n; i++) put(o.x + ((i % 4) * 2.9 - 5.55) * T, o.y + (i < 4 ? hh : -hh)); return l; }
  const m = Math.min(n, Math.floor((o.w + 6) / 17)); for (let i = 0; i < m; i++) put(o.x + (i - (m - 1) / 2) * 17, o.y + hh); for (let i = m; i < n; i++) { const k = i - m, side = k & 1 ? 1 : -1, r = k >> 1; if (r < 2) put(o.x + side * hw, o.y + (r ? -9 : 8)); else put(o.x + side * (o.w / 2 - 4), o.y - hh); } return l;
}
const tables = [], machines = {};
props.forEach((o, pi) => {
  if (o.game) { const n = SEATS[o.game] || 0, q = { i: tables.length, game: o.game, lv: o.lv || LV[o.game] || 1, min: o.min || 0, f: o.f, x: o.x, y: o.y, w: o.w, h: o.h, t: o.t, prop: pi, seats: seatsOf(o, n) }; o.table = q.i; tables.push(q); }
  if (o.t !== 'slots') return; const hz = o.w > o.h, n = Math.round((hz ? o.w : o.h) / 16), bank = o.bank = Object.keys(machines).length ? 1 + Math.max(...Object.values(machines).map((m) => m.bank)) : 0;
  for (let s = 0; s < 2; s++) for (let j = 0; j < n; j++) { const id = bank * 100 + s * 50 + j, x = hz ? o.x - o.w / 2 + (j + 0.5) * o.w / n : s ? o.x + o.w / 2 + 9 : o.x - o.w / 2 - 9, y = hz ? (s ? o.y + o.h / 2 + 9 : o.y - o.h / 2 - 9) : o.y - o.h / 2 + (j + 0.5) * o.h / n; machines[id] = { id, bank, s, j, f: o.f, x: Math.round(x), y: Math.round(y), dir: hz ? (s ? 6 : 2) : s ? 4 : 0, cx: hz ? x : s ? o.x + o.w / 2 - 7 : o.x - o.w / 2 + 7, cy: hz ? (s ? o.y + o.h / 2 - 7 : o.y - o.h / 2 + 7) : y }; }
});
const machineList = Object.values(machines);
const wakes = props.filter((o) => o.wake).map((o) => ({ x: o.x, y: o.y - 16 }));      // 長椅前面：倒下的人從這裡醒來
const front = []; for (let i = 0; i < 12; i++) front.push({ x: (G.at[0] + 71.5 + (i % 4) * 2.3) * T, y: (G.at[1] + 100.5 + Math.floor(i / 4) * 1.8) * T });      // 剛進場：紅毯前面

function floorAt(x, y) { for (let i = 0; i < floors.length; i++) { const b = floors[i].box; if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) return floors[i]; } return null; }
function areaAt(x, y) { const tx = Math.floor(x / T), ty = Math.floor(y / T); if (tx < 0 || ty < 0 || tx >= W || ty >= H) return null; const k = areaGrid[ty * W + tx], A = k ? areas[k - 1] : null; return A && A.part ? byId[A.part] : A; }
// 屬於哪一塊（休息室和雅座餐廳分開；畫面用）
function roomAt(tx, ty) { if (tx < 0 || ty < 0 || tx >= W || ty >= H) return null; const k = areaGrid[ty * W + tx]; return k ? areas[k - 1] : null; }
function linkAt(x, y) { for (let i = 0; i < links.length; i++) { const b = links[i].box; if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) return links[i]; } return null; }
function partner(l, fi) { for (let i = 0; i < links.length; i++) if (links[i].id === l.id && links[i].f === fi) return links[i]; return null; }
// 迴廊的挑空 ↔ 大廳：1:1，差一個固定的距離
const S2 = floors[1], HOLE = gpx(S2, [VOID.from[0], VOID.from[1], VOID.from[0] + 27, VOID.from[1] + 17]), DX = (S2.at[0] + VOID.from[0] - G.at[0] - VOID.to[0]) * T, DY = (S2.at[1] + VOID.from[1] - G.at[1] - VOID.to[1]) * T;
const RING = gpx(S2, [16, 24, 53, 49]);
const within = (b, x, y) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;
function mirror(x, y) {
  if (within(RING, x, y)) return { x: x - DX, y: y - DY, up: true };                      // 迴廊上的人，從大廳抬頭看
  if (within(HOLE, x + DX, y + DY) && floorAt(x, y) === G) return { x: x + DX, y: y + DY, up: false };      // 大廳裡的人，從迴廊往下看
  return null;
}
const DESK = { 註冊櫃檯: 'desk', 衣帽間: 'coat', 車伕: 'exit', 酒保: 'bar', 情報販子: 'intel', 放貸人: 'loan', 馬伕: 'groom', 經理: 'boss', 警衛長: 'vault', 舊貨商: 'fence', 裁縫: 'tailor', 醫生: 'doctor', 場主: 'ring', 櫃檯後的人: 'oldbar' }, REACH = { bar: 104, groom: 40, boss: 62, vault: 60, loan: 62, intel: 44, fence: 40, tailor: 46, doctor: 56, ring: 62, oldbar: 56 }, RESTS = { dining: 1, lounge: 1 };
function tableAt(x, y) { const F = floorAt(x, y); let best = null, bd = 30; if (!F) return null; for (const q of tables) { if (q.f !== F.i || q.game === 'race') continue; const d = Math.hypot(Math.max(Math.abs(x - q.x) - q.w / 2, 0), Math.max(Math.abs(y - q.y) - q.h / 2, 0)); if (d < bd) { bd = d; best = q; } } return best; }
function machineAt(x, y) { let best = null, bd = 15; for (const m of machineList) { const d = Math.hypot(x - m.x, y - m.y); if (d < bd) { bd = d; best = m; } } return best && floorAt(x, y) && floorAt(x, y).i === best.f ? best : null; }
function useAt(x, y) {
  const F = floorAt(x, y), l = linkAt(x, y); if (!F) return null;
  if (l && l.use) return { kind: 'vent', link: l };
  for (const d of doors) if (d.kind === 'lift' && d.f === F.i) { const b = d.leafBox, g = Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)); if (g < 46 && x < b.x) return { kind: 'call', door: d }; }      // V0.59：公共電梯的鈴
  for (const q of links) if (q.use && q.f === F.i && Math.hypot(x - Math.max(q.box.x, Math.min(q.box.x + q.box.w, x)), y - Math.max(q.box.y, Math.min(q.box.y + q.box.h, y))) <= 20) return { kind: 'vent', link: q };      // 站在旁邊也滑得下去
  if (F === S2 && within(RING, x, y) && !within(HOLE, x, y)) {
    const qx = Math.max(HOLE.x, Math.min(HOLE.x + HOLE.w, x)), qy = Math.max(HOLE.y, Math.min(HOLE.y + HOLE.h, y)), d = Math.hypot(x - qx, y - qy);
    if (d <= 15) return { kind: 'jump', x: Math.max(HOLE.x + 26, Math.min(HOLE.x + HOLE.w - 26, qx)) - DX, y: Math.max(HOLE.y + 26, Math.min(HOLE.y + HOLE.h - 26, qy)) - DY };
  }
  for (const d of doors) if (d.lock && d.f === F.i) { const b = d.leafBox, c = d.axis === 'y' ? y - b.y - b.h / 2 : x - b.x - b.w / 2; if (c * d.side > 0 && Math.hypot(x - b.x - b.w / 2, y - b.y - b.h / 2) < 44) return { kind: 'lock', door: d }; }
  // 第 5 批：註冊櫃檯、衣帽間、飲料機、鬆動的磚、離場（大門外面、馬車旁邊）
  for (const n of npcs) if (n.f === F.i && DESK[n.name] && Math.hypot(x - n.x, y - n.y) < (REACH[DESK[n.name]] || 66) && areaAt(x, y) === areaAt(n.x, n.y)) return { kind: DESK[n.name], npc: n };
  // 第 6 批：賭桌、老虎機、賽馬的投注櫃檯、雅座（坐下休息）、監控室的螢幕
  const mc = machineAt(x, y); if (mc && Math.hypot(mc.x - x, mc.y - y) < 9) return { kind: 'slot', machine: mc };
  const tb = tableAt(x, y); if (tb) return { kind: 'table', table: tb };
  if (mc) return { kind: 'slot', machine: mc };
  for (const q of tables) if (q.game === 'race' && q.f === F.i && x < q.x && q.x - x < 46 && Math.abs(y - q.y) < q.h / 2 + 8) return { kind: 'race', table: q };
  { const A = roomAt(Math.floor(x / T), Math.floor(y / T)); if (A && RESTS[A.id]) for (const o of props) if ((o.t === 'dine' || o.t === 'sofa') && o.f === F.i && Math.hypot(Math.max(Math.abs(x - o.x) - o.w / 2, 0), Math.max(Math.abs(y - o.y) - o.h / 2, 0)) < 22) return { kind: 'rest', prop: o }; if (A && A.id === 'watch') for (const o of props) if (o.t === 'screens' && Math.abs(x - o.x) < o.w / 2 && y - o.y < 76) return { kind: 'watch', prop: o }; }
  for (const o of props) if ((o.t === 'vend' || o.t === 'vendbad') && o.f === F.i && Math.abs(x - o.x) < 20 && y > o.y && y - o.y < 40) return { kind: 'vend', prop: o, bad: o.t === 'vendbad' };
  for (const d of doors) { if (d.f !== F.i) continue; const b = d.leafBox, g = Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)); if (d.kind === 'grate' && g < 26) return { kind: 'grate', door: d }; if (d.kind === 'brick' && g < 22 && (areaAt(x, y) || {}).id === d.a) return { kind: 'brick', door: d }; if (d.id === 'front' && g < 34 && (areaAt(x, y) || {}).id === 'yard') return { kind: 'exit', door: d }; }
  return null;
}
/*
 * 賽馬：第 k 匹跑了 d 圈的時候在哪裡 → { x, y, a 面向（弧度）, sp 每圈多長 }。起跑線在跑道最下面，逆時針跑；六條跑道由內往外。
 */
const TRACK = props.find((o) => o.t === 'track');
function steed(k, d) { const a = Math.PI / 2 - d * TAU, rx = (14.25 + k * 0.62) * T, ry = (7.35 + k * 0.59) * T, tx = Math.sin(a) * rx, ty = -Math.cos(a) * ry; return { x: TRACK.x + Math.cos(a) * rx, y: TRACK.y + Math.sin(a) * ry, a: Math.atan2(ty, tx), sp: Math.hypot(tx, ty) * TAU }; }
function gear(eq, lo) {
  const o = {}; for (const k in eq) o[k] = eq[k];
  o.drainMult = 0; o.regenMult = 1; o.free = true; o.phase = false;      // phase：會穿牆的角色在這裡也要走門
  if (lo && lo.e && lo.e.x === 'mobility') o.moveMult = (o.moveMult || 1) * 1.05;
  return o;
}

const DEF = {
  id: 'casino', name: '賭場', theme: 'casino', W, H, base: 'X',
  build(h) { build(h, () => true, null); }
};
/*
 * V0.59：每一層單獨載入。defOf(第幾層) = 只有那一層（二樓另外帶著看得到的大廳那一塊）的地圖；座標和整張地圖一樣，所以伺服器送來的位置不用換算。
 * 瀏覽器走進電梯或樓梯才建下一層（public/js/casino.js 的 loadFloor）；伺服器用整張的 DEF。
 */
function build(h, has, only) {
    floors.forEach((F) => { if (open(F) && has(F.i)) for (let y = F.y0; y < F.h; y++) for (let x = 0; x < F.w; x++) h.set(F.at[0] + x, F.at[1] + y, LOW.indexOf(F.g[y][x]) >= 0 ? '~' : F.g[y][x]); });
    if (only) only(h);
    props.forEach((o, i) => {
      if (!o.open || o.soft || !has(o.f)) return; let w = o.w, hh = o.h;
      if (o.rot) { const a = o.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); w = o.w * c + o.h * s; hh = o.w * s + o.h * c; }
      h.obj('casino', o.x / T, o.y / T, Math.round(w), Math.round(hh), i);
    });
    doors.forEach((d) => { if (!has(d.f)) return; const b = d.leafBox; h.door(d.id, 'gate', (b.x + b.w / 2) / T, (b.y + b.h / 2) / T, b.w, b.h, d.i); });
    front.concat(wakes).forEach((s) => h.spawn(s.x / T, s.y / T));
}
const HALLWAY = [53, 47, 96, 89];
function defOf(fi) {
  return { id: 'casino', name: '賭場', theme: 'casino', W, H, base: 'X', build(h) { build(h, (i) => i === fi, fi !== S.i ? null : (q) => { for (let y = HALLWAY[1]; y <= HALLWAY[3]; y++) for (let x = HALLWAY[0]; x <= HALLWAY[2]; x++) { const c = G.g[y][x]; q.set(G.at[0] + x, G.at[1] + y, LOW.indexOf(c) >= 0 ? '~' : c); } props.forEach((o, i) => { if (o.f === 0 && !o.soft && !o.rot && areaAt(o.x, o.y) === HALL) q.obj('casino', o.x / T, o.y / T, Math.round(o.w), Math.round(o.h), i); }); }); } };
}
return {
  DEF, defOf, STACK, CAB, W, H, T, OPEN, RANKS, NO, floors, areas, doors, links, props, npcs, byId, wakes, front, VOID,
  tables, machines, tableAt, machineAt, steed, TRACK, floorAt, areaAt, roomAt, linkAt, partner, mirror, useAt, HOLE, RING, DX, DY, gear, isOpen: (fi) => open(floors[fi]),
  plan: { W, H, RANKS, NO, floors, TRAVEL, VOID, SOLID: '#', LOW }
};
});
