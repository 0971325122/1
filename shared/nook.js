/*
 * PIXEL ARENA - 賭場的小東西：每一區能做什麼、藏著什麼、什麼時候會變（V0.58；伺服器與瀏覽器共用，純資料和純計算）
 *
 * 使用者的需求原話在 docs/casino/expand-spec.md。規則在 server/nook*.js，畫面在 public/js/nook*.js。要調整數字只要改 RULES。
 *
 *   SPOTS[第幾個] = { i, id, f 第幾層, x, y（整張地圖的像素）, r 多近才按得到, act 提示的動詞, arg }      協定送的是第幾個，所以順序由這個檔決定
 *   near(x, y)        站在這裡按得到的東西（近的在前面）。F 沒有別的用途時第一個是 F、第二個是 T；F 已經有用途（賭桌、飲料機…）時第一個是 T
 *   pick(x, y, o)     同上，再去掉現在按不到的（allow）：伺服器和瀏覽器用同一個，才不會按到不一樣的東西
 *   turn(t)           現在輪到哪一件事 { id, n 第幾輪, u 這一段過了幾秒 }：一次只發生一件（SLOT 秒一段），每一輪的順序不一樣
 *   rain(t) rush(t) away(t) gap(t)   下雨、硬幣廳人多、經理不在、警衛室換班的空檔（0 = 沒有；大於 0 = 正在發生）
 *   cams(t)           二十一點區四支監視器 [{ a 看著哪裡（弧度）, dead 壞掉的那一支 }]；watched(x, y, t) 這個位置有沒有被拍到
 *   late(t)           夜有多深 0 ～ 1：越晚酒吧越吵、聽到的事越多、越不可靠
 *   fish(t)           深海廊有多亮 0 ～ 1：魚游過去才亮一下
 * t = 房間的時間（伺服器 room.time、瀏覽器共用的時鐘），所以每個人看到的是同一件事。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./casino.js'), require('./lounge.js'));
  else { root.PA = root.PA || {}; root.PA.NOOK = factory(root.PA.CASINO, root.PA.LOUNGE); }
})(typeof self !== 'undefined' ? self : this, function (C, LOUNGE) {
'use strict';
const T = 16, TAU = Math.PI * 2;

const RULES = {
  // ---- 外場、大廳 ----
  kick: { cost: 0, drop: 0.12, back: 0.35, hurt: 2, cool: 8 },            // 踢飲料機：掉一罐的機會、會吞錢的那一台把錢吐回來的機會、腳痛扣多少生命、同一台隔幾秒
  bin: { sec: 1.4, ticket: 0.2, coin: 0.03, cool: 100, worth: [6, 30] },  // 垃圾桶、看台下：翻幾秒、有賭票的機會、有舊硬幣的機會、同一個隔幾秒、賭票值多少
  stand: { sec: 1.2, ticket: 0.07, cool: 60 },
  sit: { heal: 1, every: 1, talk: [6, 11] },                              // 坐著：每秒回復多少、每隔幾秒聽到一句
  wish: { cost: 1, back: 0.04, gives: 12 },                               // 許願：1 枚籌碼、女神眨眼的機會、給多少
  feed: { cost: 2 }, sugar: 3,
  hatch: 20,                                                             // 女神像底下的門開著幾秒
  // ---- 硬幣廳、酒吧、二十一點 ----
  shake: { cool: 4, coin: 0.05, angry: 4, window: 30 },                   // 搖機器：隔幾秒、掉硬幣的機會、30 秒內第幾次警衛會過來
  floor: { every: [16, 34], most: 4, worth: [1, 3], last: 70 },           // 地上的硬幣：隔幾秒多一枚、最多幾枚、一枚多少、留幾秒
  rush: { slow: 0.78, sight: 0.5 },                                       // 人多的時候：走多慢、警衛在硬幣廳看得到多遠（乘上）
  snacks: [{ name: '爆米花', cost: 4, heal: 10 }, { name: '焦糖蘋果', cost: 7, heal: 20 }, { name: '一包方糖', cost: 3, item: 'sugar' }],
  song: { cost: 5, last: 90 }, treat: { cost: 12, heal: 25 },
  play: { notes: 10, cool: 90, tip: 30, boo: 0.35, slack: 0.16, beat: 0.62 },      // 上台彈琴：幾個音、隔幾秒才能再彈、彈得最好的小費、低於幾成會被噓、差幾秒內算準、一拍幾秒
  cam: { reach: 230, half: 0.62 },                                        // 監視器看得到多遠、張開多少（弧度，一半）
  lie: 0.7,                                                              // 酒吧最晚的時候，聽到的事有幾成是假的
  // ---- 賽馬場 ----
  sand: { step: 0.17, clean: 6, power: 0.09 },                            // 每跑一場沙地多亂多少、跑幾場整一次地、最亂的時候耐力每一級多佔多少便宜
  // ---- 餐廳、拍賣廳、紅廳、包廂 ----
  meals: [{ name: '熱湯', cost: 12, heal: 40 }, { name: '烤羊排', cost: 30, heal: 90 }, { name: '甜點', cost: 18, heal: 30, speed: 0.06, last: 45 }],
  nap: { heal: 8, wake: 14 }, hush: 9,                                    // 壁爐前打瞌睡每秒回多少、睡幾秒、不該出現的人走進來琴聲停幾秒
  auction: { show: 45, lot: 26, rest: 40, lots: 3, step: 0.18, slip: 1.4, resale: 0.55 },      // 預展幾秒、一件幾秒、三件之後休息幾秒、一次加幾成、槌子落下那一刻舉手要付幾倍、典當行收幾成
  red: { deep: 0.5, most: 8 },                                            // 一次輸掉身上幾成以上算「重要的東西」、牆最多深幾階
  room: { cost: 24, heal: 60, wait: 6 }, knock: { quiet: 75, answer: 18 },  // 叫餐、幾秒沒動靜服務生來敲門、幾秒沒回應就開門
  // ---- 溫室、迴廊、經理室、頂樓 ----
  creep: { reach: 150, speed: 0.55 }, petals: 8,                          // 會長的植物：最長幾 px、每秒長多少；有人說謊之後花開幾秒
  hide: { near: 26 }, lookout: 8, note: { last: 90, most: 8 },
  // ---- 監控室、警衛室、小黑屋 ----
  find: 12, uniform: { last: 120 }, gap: 20, dig: { more: 10 },           // 找到人標幾秒、制服穿幾秒、換班空幾秒、鑽過磚之後的洞還要挖幾下（上一個人留下的進度會保留）
  // ---- 典當行、裁縫店、小教堂、醫務室 ----
  pawn: { sums: [120, 220, 420], due: 900, fee: 0.2, late: 1.5, move: 120 },      // 抵押 Q／E／C 拿多少、幾秒內要贖、利息、過期之後幾倍、幾秒後搬去倉庫
  outfits: [{ name: '乾淨的襯衫', cost: 30, look: 'tweed', up: 1 }, { name: '深色西裝', cost: 90, look: 'navy', up: 2 }, { name: '絲絨禮服', cost: 260, look: 'wine', up: 3 }, { name: '燕尾服與高帽', cost: 900, look: 'tophat', up: 5 }, { name: '舊館的禮服', cost: 0, look: 'oldgown', up: 6, old: 1 }],
  fake: { cost: 220, last: 240, near: 13 }, mirror: { aim: -2.55, wide: 0.24 },   // 假身分的衣服；鏡子要朝哪個方向推（弧度）、差多少以內
  confess: { near: 90, cool: 0 },
  doctor: { per: 0.5, sober: 8, shot: 60, drug: { heal: 3, last: 30 } },   // 每點生命多少籌碼、解酒、輪盤的傷口、藥效每秒回多少、幾秒
  // ---- 拳場、倉庫、舊館、下水道 ----
  ring: { open: 26, fight: 75, over: 7, purse: [60, 110, 380], cool: 240, rake: 0.05, house: 60, hit: 0.12, seen: 0.55, champ: 2.2 },      // 下注幾秒、最多打幾秒、公布幾秒；獎金 [打贏玩家, 夢魘, 冠軍]；莊家先在兩邊各放多少；輸家造成的傷害不到對手生命幾成算「沒有認真打」、被看出來的機會；冠軍的生命幾倍
  depot: { pick: 4, hear: { run: 150, walk: 46, open: 120 }, speed: [38, 74], catch: 15, lamp: 62 },
  smell: 75,                                                             // 從下水道出來臭幾秒
  old: { level: 3, gift: 3, bet: [1, 2, 5], back: 0.49, crank: 1 },        // 賭場等級到幾級木板鬆開、第一次進舊館給幾枚、一次押幾枚、贏的機會
  shop: [{ name: '煤油燈', cost: 6, item: 'lamp' }, { name: '老懷錶', cost: 9, item: 'watch' }, { name: '沒有號碼的鑰匙', cost: 10, item: 'skel' }, { name: '舊館的禮服', cost: 14, outfit: 4 }],
  skel: 25, bag: 6
};

// 線索（存在會員資料裡，一個位元一條）。前四條是落魄的賭客，後三條是老闆
const CLUES = ['iou', 'photo', 'box', 'jar', 'faces', 'sign', 'hatch'], ALL = (1 << CLUES.length) - 1;
// 口袋裡的東西：keep = 可以放進保管箱帶到下一次；worth = 典當行收多少（拍賣買來的照成交價）
const ITEMS = [
  { id: 'flower', name: '一朵花', gift: 1 }, { id: 'sugar', name: '方糖' }, { id: 'key', name: '生鏽的鑰匙', keep: 1 }, { id: 'lamp', name: '煤油燈', keep: 1 }, { id: 'watch', name: '老懷錶', keep: 1 }, { id: 'skel', name: '沒有號碼的鑰匙', keep: 1, use: 1 }, { id: 'ticket', name: '沒兌現的賭票' },
  { id: 'l0', name: '會走錯的座鐘', keep: 1, gift: 1, lot: 180 }, { id: 'l1', name: '裝著雪的玻璃球', keep: 1, gift: 1, lot: 120 }, { id: 'l2', name: '沒有人認得的錢幣', keep: 1, gift: 1, lot: 150 }, { id: 'l3', name: '缺了一顆的珍珠項鍊', keep: 1, gift: 1, lot: 300 }, { id: 'l4', name: '左手的手套', keep: 1, gift: 1, lot: 90 }, { id: 'l5', name: '畫著門的畫', keep: 1, gift: 1, lot: 260 },
  { id: 'jar', name: '一罐光', lot: 200 }
];
ITEMS.push(...LOUNGE.ITEMS);      // V0.59：休閒樓層的東西（只能加在最後，保管箱裡存的是編號）
const itemAt = {}; ITEMS.forEach((q, i) => { q.i = i; itemAt[q.id] = i; });

// 選單（協定送第幾種）：tailor 裁縫 doctor 醫生 confess 告解 song 點歌、彈琴 snack 零食車 meal 點餐 bell 包廂的鈴 rail 迴廊的欄杆 knock 敲牆 file 經理的抽屜 find 監控室找人 keep 保管箱 ring 拳場 oldt 舊館的賭桌 oldbar 舊館的櫃檯 sign 紅廳簽名 pawn 典當行
const MENUS = ['tailor', 'doctor', 'confess', 'song', 'snack', 'meal', 'bell', 'rail', 'knock', 'file', 'find', 'keep', 'ring', 'oldt', 'oldbar', 'sign', 'pawn'];

// ================================================================== 按得到的東西
const SPOTS = [];
const px = (f, x, y) => { const F = C.floors[f]; return [(F.at[0] + x) * T, (F.at[1] + y) * T]; };
function spot(id, f, x, y, r, act, arg) { const q = px(f, x, y); SPOTS.push({ i: SPOTS.length, id, f, x: q[0], y: q[1], r, act, arg: arg === undefined ? 0 : arg }); }
// 貼著一件擺設的：離擺設的邊多近（r）都算
function by(id, t, r, act, o) { let n = 0; C.props.forEach((p, k) => { if (p.t !== t || (o && o.in && !o.in[(C.areaAt(p.x, p.y) || C.areaAt(p.x, p.y + 20) || {}).id]) || (o && o.if && !o.if(p, n))) { if (p.t === t) n++; return; } SPOTS.push({ i: SPOTS.length, id, f: p.f, x: p.x, y: p.y, w: p.w, h: p.h, r, act, arg: o && o.arg ? o.arg(p, n) : n, prop: k }); n++; }); }
{
  // 外場
  by('kick', 'vend', 20, '踢一腳', { arg: () => 0 }); by('kick', 'vendbad', 20, '踢一腳', { arg: () => 1 }); spot('iou', 0, 120.4, 91.8, 9, '伸手進去');
  by('sit', 'bench', 13, '坐下'); by('bin', 'bin', 16, '翻一翻'); by('horse', 'carriage', 0, '餵馬'); SPOTS.filter((q) => q.id === 'horse').forEach((q) => { q.x += 48; q.y += 4; q.w = q.h = 0; q.r = 27; });
  // 大廳
  by('hatch', 'statue', 16, '推開'); by('wish', 'statue', 24, '丟一枚籌碼許願'); by('names', 'winners', 24, '看名單'); by('sit', 'sofa', 13, '坐下', { in: { hall: 1, lift0: 1, red: 1, foyer: 1 } });
  // 硬幣廳
  by('shake', 'slots', 17, '搖一搖'); by('snack', 'cart', 26, '買零食'); by('oldslot', 'oldslot', 15, '拉一下');
  // 酒吧
  by('song', 'piano', 30, '點歌、彈琴'); by('carve', 'barc', 14, '看吧台底下'); by('sit', 'table', 15, '坐下聽', { in: { bar: 1 } });
  // 二十一點區
  { const B = C.props.findIndex((p) => p.t === 'jackt' && Math.abs(p.x - px(0, 122, 0)[0]) < 9); by('felt', 'jackt', 11, '掀起絨布', { if: (p) => p === C.props[B] }); }
  C.tables.forEach((t) => { if ((C.areaAt(t.seats[0] ? t.seats[0].x : t.x, t.seats[0] ? t.seats[0].y : t.y) || {}).id === 'jack') SPOTS.push({ i: SPOTS.length, id: 'dealer', f: t.f, x: t.x, y: t.y, w: t.w, h: t.h, r: 24, act: '跟荷官說話、看一局', arg: t.i }); });
  // 賽馬場
  spot('stall0', 0, 11, 5.8, 38, '看看這一間'); for (const k of [1, 2, 3, 4, 6, 7]) spot('stroke', 0, 11.4, 5.8 + (k > 5 ? (k - 6) * 2.4 + 18.4 : k * 2.4), 34, '摸摸馬', k);
  by('stand', 'stand', 11, '撿廢票'); by('scope', 'scope', 18, '拿起望遠鏡');
  // 餐廳、休息室
  by('meal', 'dine', 17, '點餐'); by('nap', 'fire', 26, '打瞌睡', { in: { dining: 1 } }); spot('faces', 0, 86, 16, 24, '看畫'); spot('faces', 0, 94, 16, 24, '看畫');
  // 拍賣廳
  by('look', 'pedestal', 17, '靠近看'); by('bid', 'seat', 15, '舉手'); by('covered', 'covered', 16, '掀開布');
  // 紅廳、包廂
  by('nails', 'big', 15, '看桌子底下'); by('bell', 'callbell', 20, '搖鈴'); spot('wall', 1, 5, 33.4, 13, '貼著牆');
  // 溫室
  by('flower', 'bush', 14, '摘一朵', { if: (p, n) => n !== 9 }); by('hide', 'bush', 14, '躲進去'); by('pool', 'pond', 13, '坐在池邊'); by('creeper', 'creeper', 15, '摸摸葉子');
  // 迴廊、經理室、頂樓
  for (let i = 0; i < 6; i++) { spot('rail', 1, 23.4 + i * 4.5, 27.4, 40, '靠著欄杆'); spot('rail', 1, 23.4 + i * 4.5, 46.6, 40, '靠著欄杆'); } for (let i = 0; i < 4; i++) { spot('rail', 1, 20.4, 30.4 + i * 4.4, 40, '靠著欄杆'); spot('rail', 1, 49.6, 30.4 + i * 4.4, 40, '靠著欄杆'); }
  { const D = C.props.findIndex((p) => p.t === 'desk' && p.f === 1); by('file', 'desk', 20, '拉開抽屜', { if: (p) => p === C.props[D] }); }
  for (let i = 0; i < 5; i++) spot('city', 2, 3 + i * 5.6, 18.2, 30, '看夜景'); by('window', 'telescope', 16, '拿起望遠鏡'); by('signback', 'sign', 14, '繞到後面看'); spot('wind', 2, 2, 23, 26, '吹風'); spot('wind', 2, 9.4, 30.4, 24, '吹風'); spot('wind', 2, 22, 30.6, 18, '吹風');
  // 金庫、監控室、警衛室、小黑屋
  { const V = C.props.findIndex((p) => p.t === 'boxes' && p.h > p.w); by('oldbox', 'boxes', 14, '拉拉看那一格', { if: (p) => p === C.props[V] }); by('keep', 'boxes', 16, '放東西', { if: (p) => p !== C.props[V] }); }
  by('find', 'screens', 60, '切換畫面找人'); by('locker', 'locker', 16, '打開置物櫃'); by('roster', 'board', 16, '看班表', { if: (p) => p.f === 3 }); spot('knock', 3, 11.4, 24.6, 15, '敲牆', 0); spot('knock', 3, 14.6, 24.6, 15, '敲牆', 1);
  // 典當行、裁縫店、小教堂、醫務室
  by('jar', 'oldjar', 13, '看那一罐'); by('jars', 'jars', 15, '看罐子', { if: (p) => p.h > p.w }); by('dummy', 'dummy', 13, '看看它'); spot('mirror', 0, 37.5, 80, 15, '照鏡子');
  by('confess', 'confess', 14, '走進去'); by('cushion', 'prieststool', 14, '摸摸坐墊'); by('candle', 'altar', 14, '點一支蠟燭'); by('sit', 'pew', 12, '坐下'); by('patient', 'curtain', 14, '拉開簾子'); by('sit', 'bed', 14, '躺下');
  // 拳場、倉庫、舊館
  by('fight', 'poster', 22, '看海報'); by('champ', 'champ', 24, '跟他說話'); by('gong', 'gong', 14, '敲一下'); by('rack', 'rack2', 13, '翻找'); by('trunk', 'trunks', 13, '打開');
  by('crank', 'crank', 15, '搖一下'); by('oldt', 'oldt', 16, '坐下'); by('photo', 'photos', 26, '看照片');
  LOUNGE.spots(spot, by, SPOTS);      // V0.59 休閒樓層
}
const byFloor = C.floors.map((F, i) => SPOTS.filter((q) => q.f === i));
const reach = (q, x, y) => (q.w ? Math.hypot(Math.max(Math.abs(x - q.x) - q.w / 2, 0), Math.max(Math.abs(y - q.y) - q.h / 2, 0)) : Math.hypot(x - q.x, y - q.y));
function near(x, y) {
  const F = C.floorAt(x, y), l = []; if (!F) return l; for (const q of byFloor[F.i]) { if (Math.abs(x - q.x) > 120 || Math.abs(y - q.y) > 170) continue; const d = reach(q, x, y); if (d <= q.r) l.push([d - (q.w ? 0 : q.r * 0.4), q]); }
  return l.sort((a, b) => a[0] - b[0] || a[1].i - b[1].i).map((q) => q[1]);
}

// 現在按不按得到：o = { lv 會員等級, hatch 女神像底下的門開著, lot 正在喊價, show 拍賣品擺出來了 }
function allow(q, o) { return q.id === 'hatch' ? o.lv === 11 || !!o.hatch : q.id === 'bid' ? !!o.lot : q.id === 'look' ? !!o.show : true; }
const pick = (x, y, o) => near(x, y).filter((q) => allow(q, o));

// ================================================================== 會變的東西：一次一件
function hash(a, b) { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const SLOT = 40, TURNS = ['thrown', 'rush', 'rain', 'away', 'camfix', 'shift'], orders = {};
function orderOf(n) { if (orders[n]) return orders[n]; const l = TURNS.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(hash(n * 7 + i, 91) * (i + 1)), q = l[i]; l[i] = l[j]; l[j] = q; } if (n > 0) { const p = orderOf(n - 1); if (p[p.length - 1] === l[0]) l.push(l.shift()); } return (orders[n] = l); }
function turn(t) { t = Math.max(0, t); const k = Math.floor(t / SLOT), n = Math.floor(k / TURNS.length); return { id: orderOf(n)[k % TURNS.length], n, k, u: t - k * SLOT }; }
const window1 = (id, a, b) => (t) => { const q = turn(t); return q.id === id && q.u >= a && q.u < b ? q.u - a + 0.001 : 0; };
const rain = window1('rain', 1, 39), rush = window1('rush', 2, 38), away = window1('away', 2, 38), gap = window1('shift', 6, 6 + RULES.gap), thrown = window1('thrown', 4, 20);
// 再過幾秒會輪到（警衛室的班表、老懷錶）
function until(id, t) { for (let k = 0; k < TURNS.length * 2 + 1; k++) { const b = (Math.floor(Math.max(0, t) / SLOT) + k) * SLOT, q = turn(b + 0.01); if (q.id === id) { const at = b + (id === 'shift' ? 6 : 2); if (at + (id === 'shift' ? RULES.gap : 34) > t) return Math.max(0, at - t); } } return 0; }
const late = (t) => { const u = (Math.max(0, t) % 2400) / 1500; return u >= 1 ? 1 : u; };
// 監視器：每 40 秒轉一次方向（轉的時候花 2 秒）；壞掉的那一支輪到 camfix 的時候突然修好，換另一支壞掉
const CAMS = C.props.filter((p) => p.t === 'cctv').map((p) => ({ x: p.x, y: p.y, a: p.rot * Math.PI / 180 }));
function deadCam(t) { const q = turn(t); let n = q.n; if (!(q.id === 'camfix' && q.u >= 3) && orderOf(q.n).indexOf('camfix') >= q.k % TURNS.length) n--; return ((Math.floor(hash(n + 5, 17) * 997) % 4) + 4) % 4; }
function camAim(i, k) { return CAMS[i].a + [-0.42, 0, 0.42][Math.floor(hash(k, i * 5 + 2) * 3)]; }
function cams(t) { t = Math.max(0, t); const k = Math.floor(t / 40), u = Math.min(1, (t - k * 40) / 2), d = deadCam(t); return CAMS.map((c, i) => { const a = camAim(i, k), b = camAim(i, k - 1); return { x: c.x, y: c.y, a: b + (a - b) * u, dead: i === d }; }); }
function watched(x, y, t) { const A = C.areaAt(x, y); if (!A || A.id !== 'jack') return false; for (const c of cams(t)) { if (c.dead) continue; const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy); if (d > RULES.cam.reach) continue; if (d < 20) return true; const a = Math.atan2(dy, dx) - c.a; if (Math.cos(a) > Math.cos(RULES.cam.half)) return true; } return false; }
// 深海廊：兩群魚輪流游過去
function fish(t) { const a = ((t + 3) % 13) / 5, b = ((t + 9) % 21) / 6, f = (u) => (u >= 1 ? 0 : Math.sin(u * Math.PI)); return Math.max(f(a), f(b)); }
// 從下水道、賭票之外，每個人進來時假人的姿勢都不一樣
const pose = (visit, i) => Math.floor(hash(visit * 13 + i, 41) * 5);

// 賽馬：沙地多亂（0 ～ 1）讓耐力好的多佔一點便宜
const sandPower = (h, wear) => 1 + RULES.sand.power * wear * (h[2] - 3);

return { RULES, CLUES, ALL, ITEMS, itemAt, MENUS, SPOTS, near, pick, allow, reach, hash, SLOT, TURNS, turn, rain, rush, away, gap, thrown, until, late, cams, watched, deadCam, fish, pose, sandPower };
});
