/*
 * PIXEL ARENA - 賭場休閒樓層的資料（V0.59；伺服器與瀏覽器共用）
 *
 * 要調整數字只要改 RULES、DISHES。規則在 server/lounge*.js、server/nuo.js，畫面在 public/js/lounge*.js、nuo.js；版面在 shared/casinofloors.js。
 * 使用者的需求原話在 docs/casino/leisure-spec.md。撞球室、遊藝場、舞廳、放映室、甜點店、旅館、浴場、圖書室、畫廊、空中泳池、釣魚碼頭的內容是製作端設計的（使用者說的「照舊」的那一份沒有收到）。
 *
 *   SPOTS   按得到的東西，接在 shared/nook.js 的清單後面（同一套 F／H 操作；有 lu 的歸這裡管）：[id, 第幾層, x, y, 多近, 顯示的字, 參數] 或貼著擺設的
 *   MENUS   選單的種類（協定送第幾種）      SAY 的代號直接用字串
 *   film(t) 放映室現在在放哪一部、放到第幾秒      song(t) 舞廳現在第幾首      special(t) 主廚今日特餐是哪一種
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./casino.js'));
  else { root.PA = root.PA || {}; root.PA.LOUNGE = factory(root.PA.CASINO); }
})(typeof self !== 'undefined' ? self : this, function (C) {
'use strict';
const T = C.T;
function hash(a, b) { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const RULES = {
  // ---- 百匯餐廳（15 籌碼、30 分鐘、一次三樣、效果 3 分鐘、最多兩種、請出去 10 分鐘：使用者指定）----
  buffet: { cost: 15, last: 1800, plate: 3, fx: 180, kinds: 2, bite: 2.6, stock: 8, refill: 45, gulp: 1.6, ban: 600, slow: 0.93 },      // bite 一樣吃幾秒；stock 每一盤幾份、幾秒補一份；gulp 溫迪戈整盤掃光要幾秒；slow 端著盤子走多快
  spill: { cool: 4, r: 13 },                                              // 端著盤子衝刺撞到人：幾秒內只灑一次、多近算撞到
  mate: { again: 300 },                                                   // 同桌吃完一餐：同一對人幾秒後才再算一次
  // ---- 桌遊室 ----
  nuo: { think: 15, seats: 8, fill: 14, show: 9, drawn: 6, bot: [1.1, 2.6], hat: 300, late: 0.6 },      // 每次出牌幾秒、一桌幾個位子、開局前等幾秒、打完公布幾秒、抽到能出的牌幾秒內決定、夢魘想幾秒、小丑帽戴幾秒、喊得及的機會（杜拉罕）
  // ---- 甜點店 ----
  sweets: [{ name: '草莓蛋糕', cost: 12, heal: 18, gift: 1 }, { name: '焦糖布丁', cost: 8, heal: 12, gift: 1 }, { name: '黑森林', cost: 16, heal: 25, gift: 1 }, { name: '彩虹雪糕', cost: 10, heal: 10, fast: 0.05, last: 60 }],
  // ---- 撞球室、遊藝場、舞廳、放映室 ----
  cue: { cost: 10, prize: 16, think: 25 }, arcade: { cost: 3 }, mole: { sec: 20 }, claw: { win: 0.05 }, punch: { cool: 1.2 },
  prizes: [{ name: '小熊玩偶', cost: 18, item: 'bear' }, { name: '發光的骰子', cost: 12, item: 'glowdice' }, { name: '紙皇冠', cost: 8, wear: 1 }, { name: '一把糖', cost: 3, heal: 15 }],
  dance: { bar: 32, song: 48, heal: 1 }, film: { len: 60, corn: 6, heal: 12 },
  // ---- 四樓 ----
  hotel: { cost: 60, last: 1200, sleep: 6 }, bath: { heal: 4, soak: 12, cost: 10 }, library: { read: 7, warn: 3, out: 90 },
  // ---- 畫廊、泳池、碼頭 ----
  pool: { slow: 0.62, heal: 2 }, fish: { cost: 5, wait: [4, 14], bite: 1.3, reel: 9 }
};

// 百匯的八個大盤子：fx = 吃了的效果（FX），前六樣是使用者指定的
const DISHES = [
  { id: 'steak', name: '牛排', fx: 'hp', note: '最大生命 +10' }, { id: 'soup', name: '熱湯', fx: 'regen', note: '每秒回復 1 生命' }, { id: 'coffee', name: '咖啡', fx: 'nerve', note: '出千的時機稍微變寬' }, { id: 'salad', name: '沙拉', fx: 'calm', note: '疑心下降更快' },
  { id: 'garlic', name: '蒜味麵包', fx: 'garlic', note: '別人不想靠近你' }, { id: 'chef', name: '主廚今日特餐', fx: 'chef', note: '？' }, { id: 'fish', name: '清蒸魚', fx: 'feet', note: '走得稍微快一點' }, { id: 'fruit', name: '水果盤', fx: '', note: '生命 +20', heal: 20 }
];
const dishAt = {}; DISHES.forEach((d, i) => { dishAt[d.id] = i; });
const FX = { hp: { hp: 10 }, regen: { regen: 1 }, nerve: { nerve: 0.035 }, calm: { calm: 2.5 }, garlic: { near: 44 }, feet: { speed: 1.05 }, chef: {} }, FXS = Object.keys(FX);
// 主廚今日特餐：每 20 分鐘換一種。不說明，吃了才知道
const SPECIALS = [{ id: 'sprint', speed: 1.14 }, { id: 'hiccup' }, { id: 'glow', seen: 1.35 }, { id: 'soft', seen: 0.75 }, { id: 'hearty', hp: 25 }, { id: 'nothing' }];
const special = (t) => Math.floor(hash(Math.floor(Math.max(0, t) / 1200) + 3, 77) * SPECIALS.length) % SPECIALS.length;

// 電梯的鏡子裡看不到這幾位
const NOMIRROR = { vampire: 1, sovereign: 1, phantom: 1, banshee: 1 };

const MENUS = ['nuo', 'sweets', 'prize', 'share', 'hotel', 'service', 'books', 'cue', 'film', 'claw', 'nuorule'];
const ITEMS = [{ id: 'cake', name: '一盒甜點', gift: 1, use: 1 }, { id: 'bear', name: '小熊玩偶', gift: 1, keep: 1 }, { id: 'glowdice', name: '發光的骰子', gift: 1, keep: 1 }, { id: 'catch', name: '一條魚', gift: 1 }, { id: 'bottle', name: '瓶子裡的紙條', use: 1, keep: 1 }];

// 放映室：四部片輪流放，每一部 60 秒
const FILMS = ['夜車', '月亮上的賭徒', '沒有觀眾的人', '第一把牌'];
const film = (t) => { const n = Math.floor(Math.max(0, t) / RULES.film.len); return { n: n % FILMS.length, u: Math.max(0, t) - n * RULES.film.len, k: n }; };
const song = (t) => { const n = Math.floor(Math.max(0, t) / RULES.dance.song); return { n: n % 3, u: Math.max(0, t) - n * RULES.dance.song, k: n }; };

// ================================================================== 按得到的東西（shared/nook.js 會來叫：spot、by 是它的工具）
function spots(spot, by, SPOTS) {
  const n0 = SPOTS.length, F = { G: 0, S: 1, R: 2, B: 3, three: 4, four: 5 };
  // 電梯裡、三樓中庭
  spot('mirror2', 6, 5.5, 2.2, 22, '照鏡子'); spot('coin3', F.three, 70, 41, 30, '丟一枚籌碼'); by('coin3', 'fount3', 15, '丟一枚籌碼'); by('dir', 'directory', 18, '看樓層表');
  by('sit', 'sofa', 13, '坐下', { in: { atrium: 1, dance: 1, cueroom: 1, hotel: 1 } }); by('sit', 'armchair', 13, '坐下');
  // 百匯餐廳
  by('till', 'till', 34, '付錢'); by('dish', 'dish', 15, '夾一份'); by('sweep', 'dish', 15, '整盤吃光'); by('eat', 'ltable', 15, '坐下吃'); by('eat', 'rtable', 15, '坐下吃'); by('bus', 'trash3', 16, '把盤子收掉');
  // 桌遊室
  by('nuo', 'nuot', 17, '坐下玩 nuo'); by('losers', 'losers', 30, '看照片'); by('game', 'gameshelf', 15, '看看架上');
  // 甜點店
  by('sweets', 'cakecase', 24, '買甜點', { if: (p) => !p.n }); by('saved', 'cakecase', 24, '看那一塊', { if: (p) => p.n === 1 }); by('sit', 'stable', 14, '坐下', { in: { sweets: 1, dance: 1, skypool: 1 } });
  // 撞球室、遊藝場、舞廳、放映室
  by('cue', 'billiard', 15, '打撞球'); by('cues', 'cuerack', 16, '挑一支球桿');
  by('mole', 'mole', 16, '打地鼠'); by('claw', 'claw', 18, '夾娃娃'); by('punch', 'punch', 15, '打一拳'); by('arcab', 'arcab', 15, '玩一場'); by('prize', 'prize', 24, '換獎品');
  spot('dance', F.three, 64.5, 11, 90, '跳舞'); by('dj', 'booth', 22, '點歌');
  by('seat8', 'cseat', 12, '坐下看'); by('corn', 'popcorn', 20, '買爆米花'); by('reel', 'projector', 20, '看看片盒');
  // 旅館、浴場、圖書室、露台
  by('desk', 'desk4', 34, '訂房', { if: (p) => !p.n }); by('bed4', 'hbed', 13, '躺下睡覺'); by('window4', 'window4', 26, '看窗外'); by('service', 'hdesk', 14, '叫客房服務'); by('clock', 'floorclock', 20, '看鐘');
  spot('soak', F.four, 15, 46, 60, '泡進去'); spot('soak', F.four, 15, 52.6, 60, '泡進去'); by('steam', 'saunabench', 13, '坐下'); by('stone', 'hotstone', 15, '淋一勺水'); by('towel', 'towels', 16, '拿一條浴巾');
  by('book', 'stacks', 14, '抽一本書'); by('book', 'bookcase', 15, '抽一本書', { in: { library: 1 } }); by('read', 'rdesk', 15, '看桌上那一本'); by('globe', 'globe', 15, '轉一下');
  spot('sign4', F.four, 46, 44, 34, '看外場的招牌'); spot('sign4', F.four, 53.6, 44, 34, '看外場的招牌'); by('chime', 'windbell', 20, '碰一下風鈴');
  // 畫廊、空中泳池、碼頭
  by('paint', 'paint', 26, '看畫', { arg: (p) => p.n }); by('bust', 'bust', 15, '看雕像', { arg: (p) => p.n });
  by('lounger', 'lounger', 14, '躺下'); by('poolbar', 'poolbar', 24, '點一杯'); spot('rim', F.R, 84.6, 22.4, 26, '靠著玻璃往下看'); spot('rim', F.R, 50, 22.4, 26, '靠著玻璃往下看');
  for (const [x, y] of [[28, 59.6], [44, 61.6], [60, 59.6]]) spot('fish', F.B, x, y, 34, '釣魚'); by('bait', 'baitshop', 24, '賣魚、買餌'); by('rack8', 'fishrack', 16, '看晾著的魚'); spot('dark', F.B, 72.6, 50.6, 24, '看水面');
  for (let i = n0; i < SPOTS.length; i++) SPOTS[i].lu = 1;
}

return { RULES, DISHES, dishAt, FX, FXS, SPECIALS, special, NOMIRROR, MENUS, ITEMS, FILMS, film, song, spots, hash };
});
