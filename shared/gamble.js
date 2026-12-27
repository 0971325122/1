/*
 * PIXEL ARENA - 賭場的會員等級與賭局規則（V0.56 第 6 批；伺服器與瀏覽器共用，全部是純計算，不碰畫面、不碰房間）
 *
 * 籌碼只能在遊戲裡使用，不能用錢買，也不能換成任何現實的東西。
 * 結果一律由伺服器產生（server/gamble.js）；瀏覽器拿這一份來寫說明牌、算「押中會拿回多少」、播放賽馬。
 *
 * 要調整數字只要改這三塊：TIERS（會員等級）、RULES（籌碼、秒數、信用扣多少…）、GAMES（每一種玩法的最低下注、人數、賠率）。
 *
 *   TIERS[等級]  0 遊客 ～ 11 粉鑽。credit 升到這一級要多少信用、max 每局最多下注多少（粉鑽沒有上限）
 *   cap(等級)    每局下注上限；99 = 試走用的「全部門都開」，當作粉鑽
 *   GAMES[玩法]  name、tier 最低等級、min 最低下注、seats 幾個位子、kind：
 *       spots  押格子的（大小、總和、骰寶、三種輪盤、倍率轉盤）：spots = 每一格 { id, name, pay }、draw(rnd) 開獎、back(第幾格, 結果) 拿回押注的幾倍（0 = 輸）、all() 每一種結果和機率
 *       jack 黑傑克   slots 老虎機   race 賽馬   chain 接龍   last 淘汰   bluff 吹牛   thirteen 十三張   holdem 德州撲克
 *   risk(玩法, 押注)  這一局算多少信用：押在互相抵銷的位置只算差額
 *   牌：0 ～ 51，牌面 = c % 13（0 = 2 … 12 = A），花色 = floor(c / 13)（0 梅花 1 方塊 2 紅心 3 黑桃）
 *   five(牌)、three(牌)、best(5 ～ 7 張) → 分數，越大越好；kindOf(分數) → 牌型的名字
 *   arrange(13 張) → [前 3, 中 5, 後 5]；legal(排好的) 後面有沒有大於前面
 *   賽馬：raceOdds(六匹馬) → 賠率；run(賽事, 第幾匹, 幾秒) → 跑到哪裡。伺服器和瀏覽器算出來一樣
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.GAMBLE = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// ================================================================== 會員等級
const TIERS = [
  { name: '遊客', credit: 0, max: 0, card: '翹角的紙貼', open: '外場的飲料機，和在大廳逛' },
  { name: '生鐵', credit: 0, max: 50, card: '粗糙的黑鐵片', open: '硬幣廳、寄放物品' },
  { name: '紫水晶', credit: 500, max: 150, card: '有裂紋的淡紫', open: '酒吧、二十一點區、可以點酒' },
  { name: '青金', credit: 1500, max: 400, card: '深藍灑金點', open: '賽馬場、可以自己開桌邀人' },
  { name: '白金', credit: 4000, max: 1000, card: '乾淨的銀白', open: '餐廳與休息室、坐下回復生命、罰金九折' },
  { name: '琥珀', credit: 10000, max: 2500, card: '封著小蟲', open: '拍賣廳' },
  { name: '紅寶石', credit: 25000, max: 6000, card: '深紅發燙', open: '紅廳與高級玩法、輕微犯規可抵銷一次' },
  { name: '鑽石', credit: 60000, max: 15000, card: '折出七彩', open: '私人包廂、專用電梯、指定荷官' },
  { name: '祖母綠', credit: 150000, max: 40000, card: '刻著徽記', open: '溫室、購買情報' },
  { name: '黃金', credit: 400000, max: 100000, card: '厚重純金', open: '金庫保管箱、雇用警衛 3 分鐘' },
  { name: '藍鑽', credit: 1000000, max: 300000, card: '幽藍冷光', open: '頂樓長桌廳' },
  { name: '粉鑽', credit: Infinity, max: Infinity, card: '粉色耳釘', open: '女神之間。全場同時最多一人' }
];
const TOP = 10;                          // 靠信用最多升到藍鑽；粉鑽只由老闆邀請
const cap = (lv) => (lv >= 11 ? Infinity : TIERS[Math.max(0, lv | 0)].max);
const tierName = (lv) => TIERS[Math.max(0, Math.min(11, lv | 0))].name;
// 這麼多信用是第幾級（已經註冊的人最低是生鐵）
function tierOf(credit) { let n = 1; for (let i = 2; i <= TOP; i++) if (credit >= TIERS[i].credit) n = i; return n; }

const RULES = {
  start: { lich: 1000, conductor: 500, other: 200 },      // 進場的籌碼：巫妖、樂團指揮、其他人
  bet: 15,                               // 對莊家的桌子：下注倒數幾秒
  rake: 0.03,                            // 玩家對賭：賭場抽多少
  think: 15,                             // 輪到你的時候最多想幾秒
  save: 45,                              // 信用有變的時候，隔幾秒存一次
  hedge: 0.25,                           // 押注的保底：最壞的 25% 情況還拿得回來的部分不算信用（大和小都押 → 只剩差額）
  penalty: {                             // 扣信用：至少 min，或現在信用的 rate（取大的）
    cheat: { min: 300, rate: 0.15 },     // 出千被抓
    rob: { min: 200, rate: 0.08 },       // 搶劫：把人打倒、撿走他掉的籌碼
    debt: { min: 200, rate: 0.05 },      // 欠債不還
    slander: { min: 60, rate: 0.02 }     // 誣賴別人被揭穿；高階誣賴低階扣三倍
  },
  slander: { top: 3, look: 60, review: 18, near: 260 },      // 高階誣賴低階扣幾倍、只看最近幾秒的事、幾秒後調出紀錄、多近的人算證人
  coat: { lv: 1 }, order: { lv: 2 }, host: { lv: 3 }, rest: { lv: 4, heal: 5 }, pardon: { lv: 6 }, dealer: { lv: 7 }, broker: { lv: 8 }, box: { lv: 9 }, hire: { lv: 9, cost: 1000, last: 180 }, expel: { lv: 9 },
  drinks: [                              // 吧台（紫水晶以上）
    { id: 'wine', name: '熱紅酒', cost: 10, note: '回復 30 生命', heal: 30 },
    { id: 'coffee', name: '冰咖啡', cost: 15, note: '60 秒內移速 +8%', speed: 0.08, last: 60 },
    { id: 'round', name: '請大家喝一杯', cost: 50, note: '附近的人各回復 20 生命，工作人員會記得你', heal: 20, treat: true }
  ],
  intel: [                               // 情報販子（祖母綠以上）
    { id: 'horse', name: '下一場哪一匹狀態最好', cost: 200 },
    { id: 'slots', name: '哪一台老虎機正在對人做局', cost: 300 },
    { id: 'door', name: '哪一扇員工門等一下會沒關好', cost: 150 }
  ],
  tip: 20,                               // 向馬伕打聽一匹馬的狀態
  fine: { lv: 4, mult: 0.9 },            // 白金以上罰金九折
  pink: { profit: 1000000 },             // 藍鑽會員這一趟淨賺這麼多、而且場上沒有粉鑽 → 老闆會送邀請來
  // 老虎機的做局
  rig: {
    from: 480, to: 510,                  // 坐下時暗中決定的數字：在這台機器上淨贏到這裡，下一把開始做局
    streak: 3, all: 900,                 // 連續贏走幾台 → 接下來幾秒每一台都做局
    win: 0.055, near: 0.5,               // 做局的時候：中小獎的機會、只差一格的機會
    drink: 9,                            // 每幾把服務生送一杯免費飲料
    settle: 500                          // 私下找經理：賠多少
  },
  crowd: 20,                             // 一次贏到押注上限的幾分之一以上算「大獎」（附近的人圍過來）
  nights: 8                              // 場上的夢魘賭客最多幾位（真人多的時候會少一點）
};

// ================================================================== 小工具
const pick = (rnd, n) => Math.min(n - 1, Math.floor(rnd() * n));      // 0 ～ n − 1
function shuffle(l, rnd) { for (let i = l.length - 1; i > 0; i--) { const j = pick(rnd, i + 1), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const deck = (n) => { const l = []; for (let k = 0; k < (n || 1); k++) for (let c = 0; c < 52; c++) l.push(c); return l; };

// ================================================================== 押格子的玩法
const S = (id, name, pay, hit, o) => Object.assign({ id, name, pay, hit }, o);      // hit(結果) → 中了沒
const die = (r) => 1 + pick(r, 6), sum = (o) => o.reduce((a, b) => a + b, 0), same = (o) => o[0] === o[1] && o[1] === o[2];
const dice3 = () => { const l = []; for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) for (let c = 1; c < 7; c++) l.push([[a, b, c], 1 / 216]); return l; };
const dice2 = () => { const l = []; for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) l.push([[a, b], 1 / 36]); return l; };
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL54 = [['x1', '1 倍', 1, 24], ['x2', '2 倍', 2, 15], ['x5', '5 倍', 5, 7], ['x10', '10 倍', 10, 4], ['x20', '20 倍', 20, 2], ['moon', '月亮', 40, 1], ['crown', '王冠', 40, 1]];
// 倍率轉盤 54 格的排法：同一種盡量分開
const RIM = (() => { const l = Array(54).fill(-1); [6, 5, 4, 3, 2, 1].forEach((k) => { const n = WHEEL54[k][3]; for (let i = 0; i < n; i++) { let q = Math.round((i + 0.37 * k) * 54 / n) % 54; while (l[q] >= 0) q = (q + 1) % 54; l[q] = k; } }); return l.map((k) => (k < 0 ? 0 : k)); })();
// 輪盤上數字的順序（真的輪盤就是這樣排的）
const ORDER_EU = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const ORDER_US = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2];      // 37 = 00
const ORDER_MINI = [0, 7, 4, 9, 2, 11, 6, 1, 8, 3, 10, 5, 12];
const numName = (n) => (n === 37 ? '00' : String(n));

function outside(top) {                  // 外圍：紅黑、單雙、大小（0 和 00 都不算）
  const half = top / 2;
  return [S('red', '紅', 1, (o) => o >= 1 && o <= top && isRed(o, top), { even: 1 }), S('black', '黑', 1, (o) => o >= 1 && o <= top && !isRed(o, top), { even: 1 }), S('odd', '單', 1, (o) => o >= 1 && o <= top && o % 2 === 1, { even: 1 }), S('evenn', '雙', 1, (o) => o >= 1 && o <= top && o % 2 === 0, { even: 1 }),
    S('low', '1～' + half, 1, (o) => o >= 1 && o <= half, { even: 1 }), S('high', (half + 1) + '～' + top, 1, (o) => o > half && o <= top, { even: 1 })];
}
function isRed(n, top) { return top === 12 ? n % 2 === 1 : RED.has(n); }
const straight = (l, pay) => l.map((n) => S('n' + n, numName(n), pay, (o) => o === n, { num: n }));
const groups = () => [0, 1, 2].map((k) => S('d' + k, ['第一打 1～12', '第二打 13～24', '第三打 25～36'][k], 2, (o) => o >= 1 && o <= 36 && Math.floor((o - 1) / 12) === k)).concat([0, 1, 2].map((k) => S('c' + k, ['第一列', '第二列', '第三列'][k], 2, (o) => o >= 1 && o <= 36 && (o - 1) % 3 === k)));
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const wheelAll = (n) => () => range(0, n - 1).map((o) => [o, 1 / n]);

const TOTAL = { 4: 60, 5: 30, 6: 18, 7: 12, 8: 8, 9: 7, 10: 6, 11: 6, 12: 7, 13: 8, 14: 12, 15: 18, 16: 30, 17: 60 };
const GAMES = {
  bigsmall: {
    name: '大小', tier: 1, min: 5, seats: 7, kind: 'spots', dice: 3, spin: 2.6,
    how: ['莊家搖三顆骰子，你猜總點數。', '4～10 是小、11～17 是大，猜中拿回兩倍。', '三顆一樣的時候莊家通吃。'],
    odds: [['小 4～10', '1:1'], ['大 11～17', '1:1'], ['三顆相同', '莊家通吃']], edge: 2.8,
    spots: [S('small', '小', 1, (o) => !same(o) && sum(o) <= 10, { note: '4～10' }), S('big', '大', 1, (o) => !same(o) && sum(o) >= 11, { note: '11～17' })],
    draw: (r) => [die(r), die(r), die(r)], all: dice3, call: (o) => (same(o) ? '三個 ' + o[0] + '，莊家通吃' : sum(o) + ' 點，' + (sum(o) >= 11 ? '大' : '小'))
  },
  sum7: {
    name: '總和', tier: 1, min: 5, seats: 7, kind: 'spots', dice: 2, spin: 2.4,
    how: ['莊家搖兩顆骰子，猜加起來比 7 大還是小。', '小於 7 或大於 7 拿回兩倍，剛好 7 拿回五倍。'],
    odds: [['小於 7', '1:1'], ['剛好 7', '4:1'], ['大於 7', '1:1']], edge: 16.7,
    spots: [S('under', '小於 7', 1, (o) => sum(o) < 7, { note: '2～6' }), S('seven', '剛好 7', 4, (o) => sum(o) === 7), S('over', '大於 7', 1, (o) => sum(o) > 7, { note: '8～12' })],
    draw: (r) => [die(r), die(r)], all: dice2, call: (o) => sum(o) + ' 點' + (sum(o) === 7 ? '，剛好 7！' : '')
  },
  sicbo: {
    name: '骰寶', tier: 2, min: 10, seats: 7, kind: 'spots', dice: 3, spin: 2.8,
    how: ['三顆骰子，可以同時押很多格。', '越難中的賠越多：指定三顆都是同一個數字，賠 180 倍。', '押大小遇到三顆相同算輸。'],
    odds: [['大、小', '1:1'], ['總和 4、17', '60:1'], ['5、16', '30:1'], ['6、15', '18:1'], ['7、14', '12:1'], ['8、13', '8:1'], ['9、12', '7:1'], ['10、11', '6:1'], ['指定對子', '10:1'], ['任意三同', '30:1'], ['指定三同', '180:1']], edge: [2.7, 19],
    spots: [S('small', '小', 1, (o) => !same(o) && sum(o) <= 10, { note: '4～10' }), S('big', '大', 1, (o) => !same(o) && sum(o) >= 11, { note: '11～17' })]
      .concat(range(4, 17).map((n) => S('s' + n, String(n), TOTAL[n], (o) => sum(o) === n, { sum: n })))
      .concat(range(1, 6).map((n) => S('p' + n, '對 ' + n, 10, (o) => o.filter((q) => q === n).length >= 2, { pip: n, k: 2 })))
      .concat([S('t0', '任意三同', 30, same)]).concat(range(1, 6).map((n) => S('t' + n, '三個 ' + n, 180, (o) => same(o) && o[0] === n, { pip: n, k: 3 }))),
    draw: (r) => [die(r), die(r), die(r)], all: dice3, call: (o) => o.slice().sort().join('、') + '，' + sum(o) + ' 點' + (same(o) ? '，三同！' : sum(o) >= 11 ? '，大' : '，小')
  },
  mini: {
    name: '迷你輪盤', tier: 1, min: 5, seats: 7, kind: 'spots', wheel: ORDER_MINI, top: 12, spin: 2.8, bet: 8,
    how: ['小輪盤只有 0～12，節奏最快。', '押中單一號碼拿回十二倍，押紅黑、單雙、大小拿回兩倍。', '開出 0 的時候只有押 0 的人贏。'],
    odds: [['單一號碼', '11:1'], ['紅黑、單雙、大小', '1:1']], edge: 7.7,
    spots: straight(range(0, 12), 11).concat(outside(12)), draw: (r) => pick(r, 13), all: wheelAll(13), call: (o) => o + (o ? '，' + (isRed(o, 12) ? '紅' : '黑') : '')
  },
  wheel54: {
    name: '倍率轉盤', tier: 1, min: 5, seats: 12, kind: 'spots', rim: RIM, spin: 5,
    how: ['大轉盤共 54 格，指針停在哪一格就開哪一種。', '押中什麼就賠多少倍，月亮和王冠各只有一格，賠 40 倍。', '全場可以一起押。'],
    odds: WHEEL54.map((q) => [q[1] + '（' + q[3] + ' 格）', q[2] + ':1']), edge: [11, 24.1],
    spots: WHEEL54.map((q, k) => S(q[0], q[1], q[2], (o) => RIM[o] === k, { note: q[3] + ' 格' })),
    draw: (r) => pick(r, 54), all: () => range(0, 53).map((o) => [o, 1 / 54]), call: (o) => WHEEL54[RIM[o]][1] + '！'
  },
  amer: {
    name: '美式輪盤', tier: 2, min: 10, seats: 8, kind: 'spots', wheel: ORDER_US, top: 36, spin: 5,
    how: ['輪盤有 1～36，加上 0 和 00。', '押中單一號碼拿回三十六倍；紅黑、單雙、大小兩倍；打和列三倍。', '開出 0 或 00，外圍全輸。'],
    odds: [['單一號碼', '35:1'], ['打、列', '2:1'], ['紅黑、單雙、大小', '1:1']], edge: 5.3,
    spots: straight(range(0, 37), 35).concat(outside(36), groups()), draw: (r) => pick(r, 38), all: wheelAll(38), call: (o) => numName(o) + (o >= 1 && o <= 36 ? '，' + (RED.has(o) ? '紅' : '黑') : '')
  },
  french: {
    name: '法式輪盤', tier: 4, min: 50, seats: 7, kind: 'spots', wheel: ORDER_EU, top: 36, spin: 5.4, quiet: true, half: true,
    how: ['這張輪盤只有一個 0，賠率和美式一樣。', '押紅黑、單雙、大小的時候開出 0，退回一半。', '這裡很安靜，請小聲一點。'],
    odds: [['單一號碼', '35:1'], ['打、列', '2:1'], ['紅黑、單雙、大小', '1:1'], ['開出 0', '外圍退一半']], edge: [1.35, 2.7],
    spots: straight(range(0, 36), 35).concat(outside(36), groups()), draw: (r) => pick(r, 37), all: wheelAll(37), call: (o) => String(o) + (o ? '，' + (RED.has(o) ? '紅' : '黑') : '，外圍退一半')
  },
  jack: {
    name: '黑傑克', tier: 2, min: 10, seats: 6, kind: 'jack', decks: 6,
    how: ['手上的牌比莊家接近 21 點就贏，超過 21 點就輸。', 'A 算 1 或 11，人頭牌算 10；前兩張就 21 點叫黑傑克，賠 3:2。', '莊家 17 點以上停牌。'],
    odds: [['黑傑克', '3:2'], ['贏', '1:1'], ['平手', '退回'], ['莊家', '17 點停牌']], edge: 0.5
  },
  slots: {
    name: '老虎機', tier: 1, min: 5, seats: 1, kind: 'slots', stakes: [5, 20, 50],
    how: ['投 5、20 或 50 籌碼，拉下拉桿。', '三個一樣就中獎，兩顆櫻桃也有小獎。', '三個 7 是頭獎。'], edge: 8
  },
  race: {
    name: '賽馬', tier: 3, min: 20, seats: 99, kind: 'race',
    how: ['每 3 分鐘一場，六匹夢魘馬。', '獨贏押第一名、位置押前兩名、連贏押中前兩名是哪兩匹。', '腳力、耐力、脾氣寫在看板上，今天的狀態要自己看或打聽。'], edge: 10
  },
  chain: {
    name: '接龍', tier: 1, min: 5, seats: 6, kind: 'chain', need: 2, worst: 2,
    how: ['輪流擲兩顆骰子，點數要大於或等於上一個人。', '做不到就出局，還要補一份賭注進獎池。', '最後剩下的人全拿。'], odds: [['最後剩下的人', '獎池全拿'], ['賭場抽成', '3%']]
  },
  last: {
    name: '淘汰', tier: 1, min: 5, seats: 8, kind: 'last', need: 2, worst: 1,
    how: ['所有人同時擲兩顆骰子，點數最低的出局。', '最低的平手就他們幾個重擲。', '一路到剩一個人，全拿。'], odds: [['最後剩下的人', '獎池全拿'], ['賭場抽成', '3%']]
  },
  bluff: {
    name: '吹牛', tier: 2, min: 10, seats: 6, kind: 'bluff', need: 2, worst: 1, dice: 5,
    how: ['每人五顆蓋住的骰子，輪流喊「全場有幾個幾點」，一次要比一次大。', '1 點可以當任何點數。', '不信就開，喊錯或開錯的人少一顆，沒有骰子就出局。'], odds: [['最後剩下的人', '獎池全拿'], ['賭場抽成', '3%']]
  },
  thirteen: {
    name: '十三張', tier: 3, min: 20, seats: 4, kind: 'thirteen', need: 4, worst: 18, time: 60,
    how: ['十三張牌排成前三張、中五張、後五張，後面要比前面大。', '三道各自和每一家比，一道算一份賭注。', '三道全贏某一家叫「打槍」，那一家加倍。'], odds: [['贏一道', '1 份'], ['打槍', '6 份'], ['最多輸', '18 份'], ['賭場抽成', '贏家的 3%']]
  },
  holdem: {
    name: '德州撲克', tier: 4, min: 50, seats: 8, kind: 'holdem', need: 2, worst: 2,
    how: ['每人兩張底牌，桌上最後會有五張公共牌，湊出最大的五張。', '輪到你可以跟注、加注或棄牌。', '仔細看別人的小動作，有真有假。'], odds: [['攤牌最大', '贏得獎池'], ['大盲注', '最低下注'], ['小盲注', '一半'], ['賭場抽成', '3%']]
  }
};
Object.keys(GAMES).forEach((id) => {
  const g = GAMES[id]; g.id = id; if (g.kind !== 'spots') return; g.at = {}; g.spots.forEach((s, i) => { s.i = i; g.at[s.id] = i; });
  // 拿回押注的幾倍：0 = 輸、1 + 賠率 = 贏；法式輪盤開出 0 的時候外圍退一半
  g.back = (i, o) => { const s = g.spots[i]; return s.hit(o) ? 1 + s.pay : g.half && s.even && o === 0 ? 0.5 : 0; };
});

/*
 * 這一局算多少信用。bets = { 第幾格: 多少 }（或 Map）。
 * 每下注 1 籌碼得 1 點，但押在互相抵銷的位置只算差額：把所有結果從最差排到最好，看第 25% 的地方還拿得回多少，那一部分等於沒有真的押出去。
 */
function risk(g, bets) {
  const l = bets instanceof Map ? [...bets] : Object.keys(bets).map((k) => [+k, bets[k]]); let total = 0; for (const q of l) total += q[1]; if (l.length < 2) return total;
  const r = (g.table || (g.table = g.all())).map(([o, p]) => { let back = 0; for (const [i, n] of l) back += g.back(i, o) * n; return [back, p]; }).sort((a, b) => a[0] - b[0]);
  return floorBack(r, total);
}
function floorBack(r, total) { let k = 0; for (const [back, p] of r) { k += p; if (k > RULES.hedge + 1e-9) return Math.max(0, Math.round(total - back)); } return total; }

// ================================================================== 老虎機
// 三個轉輪各自獨立，每個轉輪 32 格。符號的順序 = 由大到小
const REEL = [
  { id: 'seven', name: '7', n: 2, three: 200 }, { id: 'bar', name: 'BAR', n: 3, three: 60 }, { id: 'bell', name: '鈴鐺', n: 5, three: 25 },
  { id: 'grape', name: '葡萄', n: 6, three: 14 }, { id: 'lemon', name: '檸檬', n: 7, three: 9 }, { id: 'cherry', name: '櫻桃', n: 9, three: 6 }
];
const STOPS = REEL.reduce((a, q) => a + q.n, 0), TWO = { 0: 6, 5: 2 };      // 剛好兩個 7 拿回 6 倍、兩顆櫻桃拿回 2 倍
function stop(rnd) { let k = pick(rnd, STOPS); for (let i = 0; i < REEL.length; i++) { k -= REEL[i].n; if (k < 0) return i; } return 5; }
// 拿回投的幾倍
function slotBack(r) { if (r[0] === r[1] && r[1] === r[2]) return REEL[r[0]].three; for (const k of [0, 5]) if (r.filter((q) => q === k).length === 2) return TWO[k]; return 0; }
const slotSpin = (rnd) => [stop(rnd), stop(rnd), stop(rnd)];
// 做局的時候：幾乎都沒中，常常只差一格，偶爾給兩顆櫻桃
function slotRig(rnd) {
  const q = rnd(), R = RULES.rig; let r;
  if (q < R.win) { r = [5, 5, 5]; r[pick(rnd, 3)] = 1 + pick(rnd, 4); return r; }
  if (q < R.win + R.near) { const k = pick(rnd, 5), miss = (k + (rnd() < 0.5 ? 1 : REEL.length - 1)) % REEL.length; return k === 0 ? [0, miss === 5 ? 1 : 1, 2] : [k, k, miss === k ? (k + 1) % 5 : miss]; }      // 前兩個一樣、最後一個差一格（兩個 7 會中獎，所以 7 只出一個）
  do r = slotSpin(rnd); while (slotBack(r)); return r;
}
GAMES.slots.odds = REEL.map((q) => ['三個 ' + q.name, q.three + ' 倍']).concat([['兩個 7', '6 倍'], ['兩顆櫻桃', '2 倍']]);
const slotReturn = () => { let e = 0; const p = REEL.map((q) => q.n / STOPS); for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) for (let c = 0; c < 6; c++) e += p[a] * p[b] * p[c] * slotBack([a, b, c]); return e; };

// ================================================================== 黑傑克
const jackOf = (c) => { const r = c % 13; return r === 12 ? 11 : r >= 8 ? 10 : r + 2; };
function points(cards) { let n = 0, a = 0; for (const c of cards) { const v = jackOf(c); n += v; if (v === 11) a++; } while (n > 21 && a) { n -= 10; a--; } return { n, soft: a > 0 }; }
const isJack = (cards) => cards.length === 2 && points(cards).n === 21;
// 基本打法（六副牌、莊家 17 點都停、分牌後可以加倍）：'h' 要牌、's' 停牌、'd' 加倍、'p' 分牌
function basic(cards, up, canDouble, canSplit) {
  const { n, soft } = points(cards), u = jackOf(up), D = (alt) => (canDouble ? 'd' : alt);
  if (canSplit && cards.length === 2 && jackOf(cards[0]) === jackOf(cards[1])) {
    const v = jackOf(cards[0]);
    if (v === 11 || v === 8 || (v === 9 && u !== 7 && u < 10) || (v === 7 && u <= 7) || (v === 6 && u <= 6) || (v === 4 && (u === 5 || u === 6)) || ((v === 2 || v === 3) && u <= 7)) return 'p';
  }
  if (soft) {
    if (n >= 19) return 's'; if (n === 18) return u >= 3 && u <= 6 ? D('s') : u <= 8 ? 's' : 'h';
    if (n === 17) return u >= 3 && u <= 6 ? D('h') : 'h'; if (n >= 15) return u >= 4 && u <= 6 ? D('h') : 'h'; return u === 5 || u === 6 ? D('h') : 'h';
  }
  if (n >= 17) return 's'; if (n >= 13) return u <= 6 ? 's' : 'h'; if (n === 12) return u >= 4 && u <= 6 ? 's' : 'h';
  if (n === 11) return u <= 10 ? D('h') : 'h'; if (n === 10) return u <= 9 ? D('h') : 'h'; if (n === 9) return u >= 3 && u <= 6 ? D('h') : 'h'; return 'h';
}
const dealerHits = (cards) => points(cards).n < 17;

// ================================================================== 撲克牌型。分數 = 牌型 × 16^5 + 依序比的五個點數（1 ～ 13，沒有的是 0）
const KIND = ['高牌', '一對', '兩對', '三條', '順子', '同花', '葫蘆', '鐵支', '同花順'];
const kindOf = (s) => KIND[Math.floor(s / 1048576)], catOf = (s) => Math.floor(s / 1048576);
const code = (cat, l) => { let s = cat; for (let i = 0; i < 5; i++) s = s * 16 + (l[i] === undefined ? 0 : l[i] + 1); return s; };
function runTop(mask) { for (let h = 12; h >= 4; h--) if (((mask >> (h - 4)) & 31) === 31) return h; return (mask & 0x100F) === 0x100F ? 3 : -1; }      // A2345 是最小的順子
function best(cards) {
  const n = new Uint8Array(13), sm = [0, 0, 0, 0], sn = [0, 0, 0, 0]; let mask = 0; for (const c of cards) { const r = c % 13, s = (c / 13) | 0; n[r]++; sm[s] |= 1 << r; sn[s]++; mask |= 1 << r; }
  let f = -1; for (let s = 0; s < 4; s++) if (sn[s] >= 5) f = s; if (f >= 0) { const h = runTop(sm[f]); if (h >= 0) return code(8, [h]); }
  const four = [], trip = [], pair = [], one = []; for (let r = 12; r >= 0; r--) { if (n[r] === 4) four.push(r); else if (n[r] === 3) trip.push(r); else if (n[r] === 2) pair.push(r); else if (n[r] === 1) one.push(r); }
  const rest = (k, not) => { const l = []; for (let r = 12; r >= 0 && l.length < k; r--) for (let i = 0; i < n[r] && l.length < k; i++) if (not.indexOf(r) < 0) l.push(r); return l; };
  if (four.length) return code(7, [four[0]].concat(rest(1, [four[0]]))); if (trip.length && (trip.length > 1 || pair.length)) return code(6, [trip[0], trip.length > 1 && (!pair.length || trip[1] > pair[0]) ? trip[1] : pair[0]]);
  if (f >= 0) { const l = []; for (let r = 12; r >= 0 && l.length < 5; r--) if ((sm[f] >> r) & 1) l.push(r); return code(5, l); }
  const h = runTop(mask); if (h >= 0) return code(4, [h]); if (trip.length) return code(3, [trip[0]].concat(rest(2, [trip[0]]))); if (pair.length > 1) return code(2, [pair[0], pair[1]].concat(rest(1, [pair[0], pair[1]]))); if (pair.length) return code(1, [pair[0]].concat(rest(3, [pair[0]])));
  void one; return code(0, rest(5, []));
}
const five = best;
// 前面三張：只有三條、一對、高牌（三張的順子和同花不算）
function three(cards) { const r = cards.map((c) => c % 13).sort((a, b) => b - a); if (r[0] === r[2]) return code(3, [r[0]]); if (r[0] === r[1]) return code(1, [r[0], r[2]]); if (r[1] === r[2]) return code(1, [r[1], r[0]]); return code(0, r); }
const legal = (a) => a && a.length === 3 && three(a[0]) <= five(a[1]) && five(a[1]) <= five(a[2]);
// 贏過一個排得不錯的對手的機會（分位點，tools/casino-odds.js 模擬出來的）：每一道 [分數, 有幾成會贏]
const ROW = [
  [[0, 0], [code(0, [10]), 0.06], [code(0, [11]), 0.13], [code(0, [12]), 0.28], [code(1, [0]), 0.5], [code(1, [4]), 0.61], [code(1, [8]), 0.73], [code(1, [10]), 0.81], [code(1, [11]), 0.87], [code(1, [12]), 0.94], [code(3, [0]), 0.985], [code(8, [12]), 1]],
  [[0, 0], [code(1, [0]), 0.04], [code(1, [6]), 0.1], [code(1, [10]), 0.17], [code(1, [12]), 0.24], [code(2, [3]), 0.32], [code(2, [8]), 0.45], [code(2, [11]), 0.56], [code(3, [0]), 0.67], [code(3, [8]), 0.73], [code(4, [4]), 0.78], [code(4, [10]), 0.86], [code(5, [8]), 0.92], [code(6, [0]), 0.965], [code(7, [0]), 0.99], [code(8, [12]), 1]],
  [[0, 0], [code(2, [3]), 0.02], [code(3, [0]), 0.05], [code(4, [4]), 0.1], [code(4, [9]), 0.2], [code(5, [7]), 0.3], [code(5, [11]), 0.45], [code(6, [0]), 0.6], [code(6, [6]), 0.75], [code(6, [11]), 0.87], [code(7, [0]), 0.92], [code(8, [4]), 0.97], [code(8, [12]), 1]]
];
function odd(i, s) { const l = ROW[i]; for (let k = 1; k < l.length; k++) if (s <= l[k][0]) { const a = l[k - 1], b = l[k]; return a[1] + (b[1] - a[1]) * (s - a[0]) / (b[0] - a[0] || 1); } return 1; }
/*
 * 自動排牌：先把 1287 種五張、286 種三張的分數各算一次，再把所有合法的排法（七萬多種）查表比一次。大約 2 毫秒。
 */
const FIVES = [], THREES = []; for (let m = 0; m < 8192; m++) { let n = 0; for (let q = m; q; q &= q - 1) n++; if (n === 5) FIVES.push(m); else if (n === 3) THREES.push(m); }
function arrange(cards) {
  const v5 = new Float64Array(8192), w5 = new Float64Array(8192), w2 = new Float64Array(8192), of = (m) => { const l = []; for (let i = 0; i < 13; i++) if ((m >> i) & 1) l.push(cards[i]); return l; };
  for (const m of FIVES) { const s = five(of(m)); v5[m] = s; w5[m] = odd(1, s); w2[m] = odd(2, s); } let top = -1, ans = null;
  for (const f of THREES) { const s = three(of(f)), a = odd(0, s), left = 8191 ^ f; if (a + 2 <= top) continue; for (const m of FIVES) { if (m & f) continue; const b = left ^ m; if (v5[m] > v5[b] || s > v5[m]) continue; const w = a + w5[m] + w2[b] + a * w5[m] * w2[b] * 1.5; if (w > top) { top = w; ans = [f, m, b]; } } }
  const by = (l) => l.sort((x, y) => (y % 13) - (x % 13) || y - x); return ans.map((m) => by(of(m)));
}
// 兩家比：回傳 a 贏 b 幾份（負的是輸）。bad = 沒有照規則排（倒水）：三道全輸
function duel(a, b, badA, badB) {
  if (badA || badB) return badA && badB ? 0 : badA ? -6 : 6; let n = 0; for (let i = 0; i < 3; i++) { const x = i ? five(a[i]) : three(a[i]), y = i ? five(b[i]) : three(b[i]); n += x > y ? 1 : x < y ? -1 : 0; } return Math.abs(n) === 3 ? n * 2 : n;
}

// ================================================================== 吹牛：喊的 [幾個, 幾點（2 ～ 6）]；1 點可以當任何點數
const higher = (b, a) => !a || b[0] > a[0] || (b[0] === a[0] && b[1] > a[1]);
const countFace = (all, face) => all.reduce((n, d) => n + (d === face || d === 1 ? 1 : 0), 0);
// 別人手上 n 顆裡面至少有 k 顆算數的機會（每一顆三分之一）
function atLeast(n, k) { if (k <= 0) return 1; if (k > n) return 0; let p = Math.pow(2 / 3, n), s = 0; for (let i = 0; i <= n; i++) { if (i >= k) s += p; p = p * (n - i) / (i + 1) / 2; } return s; }

// ================================================================== 賽馬
/*
 * 六匹馬各有腳力、耐力、脾氣（1 ～ 5，看板上寫著）和今天的狀態（−2 ～ 2，不公開）。
 * 強度 = 四項加起來；第一名的機會 = 自己的強度 ÷ 大家的強度，抽走第一名之後第二名再照剩下的比，依此類推。
 * 賠率只看公開的三項（狀態當作平均），再扣一成：不打聽的人平均輸 10%，看得出狀態的人佔便宜。
 *
 * 一場的樣子：先抽名次，再把整場跑出來。第一段（前兩圈）由開跑時的種子決定；剩最後一圈的時候才抽名次、決定誰衝線——所以騎在馬上的杜拉罕前兩圈騎得好不好會影響結果。
 */
const RACE = { every: 180, run: 41, turn: 26, laps: 3, n: 6, shut: 4, first: 60, edge: 0.1, rider: 1.35, take: 0.35 };      // every 幾秒一場、turn 第幾秒抽名次、shut 開跑前幾秒停止下注、first 第一場在開房後幾秒、rider 騎得最好時強度乘幾倍
const HORSES = ['夜煙', '黑檀', '灰燼', '鐵蹄', '月蝕', '長嘆', '無眠', '殘響', '暗潮', '白夢', '斷鐘', '薄暮', '荒火', '霜鬃', '空谷', '遲雷'];
const FORM = ['很差', '不好', '普通', '不錯', '很好'];
const power = (h, form) => Math.exp(0.26 * (h[1] - 3) + 0.2 * (h[2] - 3) + 0.12 * (h[3] - 3) + 0.12 * form);
// 今天的六匹馬：[名字編號, 腳力, 耐力, 脾氣]
function stable(rnd) { const l = shuffle(range(0, HORSES.length - 1), rnd).slice(0, RACE.n); return l.map((k) => [k, 1 + pick(rnd, 5), 1 + pick(rnd, 5), 1 + pick(rnd, 5)]); }
const formOf = (rnd) => pick(rnd, 5) - 2;
// 照強度抽名次
function finishOrder(w, rnd) { const left = w.map((_, i) => i), o = []; while (left.length) { let s = 0; for (const i of left) s += w[i]; let k = rnd() * s, j = 0; for (; j < left.length - 1; j++) { k -= w[left[j]]; if (k < 0) break; } o.push(left.splice(j, 1)[0]); } return o; }
// 押哪一格：0 ～ 5 獨贏、6 ～ 11 位置、12 ～ 26 連贏
const PAIRS = []; for (let a = 0; a < RACE.n; a++) for (let b = a + 1; b < RACE.n; b++) PAIRS.push([a, b]);
const raceSpot = (i) => (i < 6 ? { t: 'win', a: i } : i < 12 ? { t: 'place', a: i - 6 } : { t: 'pair', a: PAIRS[i - 12][0], b: PAIRS[i - 12][1] });
const RACE_SPOTS = 12 + PAIRS.length;
const raceHit = (i, o) => { const s = raceSpot(i); return s.t === 'win' ? o[0] === s.a : s.t === 'place' ? o[0] === s.a || o[1] === s.a : (o[0] === s.a && o[1] === s.b) || (o[0] === s.b && o[1] === s.a); };
// 每一種（第一名, 第二名）的機會；form 不給 = 不知道狀態（取 400 種狀態的平均，種子固定所以大家算出來一樣）
function raceChance(hs, form, boost) {
  const N = RACE.n, P = new Float64Array(N * N), one = (f, k) => { let s = 0; const w = hs.map((h, i) => { const v = power(h, f[i]) * (boost && boost[i] || 1); s += v; return v; }); for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (a !== b) P[a * N + b] += k * w[a] / s * w[b] / (s - w[a]); };
  if (form) one(form, 1); else { const r = mulberry(20261227), K = 400; for (let i = 0; i < K; i++) one(hs.map(() => formOf(r)), 1 / K); } return P;
}
// 二十七格各是幾倍（含本金）
function raceOdds(hs, boost) {
  const P = raceChance(hs, null, boost), N = RACE.n, l = []; for (let i = 0; i < RACE_SPOTS; i++) { let p = 0; for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (a !== b && raceHit(i, [a, b])) p += P[a * N + b]; l.push(Math.max(1.1, Math.min(400, Math.round((1 - RACE.edge) / p * 10) / 10))); } return l;
}
// 賽馬押很多格的時候算多少信用
function raceRisk(hs, odds, bets, boost) { const l = [...bets]; let total = 0; for (const q of l) total += q[1]; if (l.length < 2) return total; const P = raceChance(hs, null, boost), N = RACE.n, r = []; for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (a !== b) { let back = 0; for (const [i, n] of l) if (raceHit(i, [a, b])) back += n * odds[i]; r.push([back, P[a * N + b]]); } r.sort((x, y) => x[0] - y[0]); return floorBack(r, total); }

/*
 * 第 k 匹馬在開跑後 t 秒跑了幾圈。R = { seed 開跑時的種子, hs 六匹馬, order 名次（剩最後一圈才有）, seed2 }。R 的路線算一次之後記在 R.way。
 * 途中的意外：0 失蹄（一下子慢下來）、1 兩匹互相衝撞、2 突然加速。只影響過程，名次照抽出來的。
 */
function wayOf(R) {
  if (R.way && R.way.done === !!R.order) return R.way; const r = mulberry(R.seed), N = RACE.n, T1 = RACE.turn, W = R.way || (R.way = { at2: [], wob: [], inc: [] });
  if (!W.at2.length) {
    for (let k = 0; k < N; k++) { W.at2.push(1.985 + (r() - 0.5) * 0.12 + (R.hs[k][1] - 3) * 0.012); W.wob.push([0.35 + r() * 0.4, r() * 6.28, 0.006 + r() * 0.008]); }
    for (let i = 0; i < 2; i++) { const a = pick(r, N), b = (a + 1 + pick(r, N - 1)) % N, kind = pick(r, 3); W.inc.push({ t: 5 + i * 9 + r() * 6, kind, a, b: kind === 1 ? b : -1 }); }
  }
  if (R.order && !W.end) {
    const q = mulberry(R.seed2); W.end = []; let t = RACE.run - 3 + q() * 0.8; R.order.forEach((k, i) => { if (i) t += 0.16 + q() * q() * 0.9; W.end[k] = t; });
    const last = R.order[R.order.length - 1], lead = R.order[0]; if (q() < 0.8) W.inc.push({ t: T1 + 2.5 + q() * 2, kind: q() < 0.5 ? 0 : 1, a: last, b: -1 }); const c = W.inc[W.inc.length - 1]; if (c.t > T1 && c.kind === 1) c.b = R.order[4]; W.inc.push({ t: T1 + 5 + q() * 3, kind: 2, a: lead, b: -1 });
  }
  W.done = !!R.order; return W;
}
const bump = (u, a, b) => (u <= 0 || u >= a + b ? 0 : u < a ? (1 - Math.cos(u / a * Math.PI)) / 2 : (1 + Math.cos((u - a) / b * Math.PI)) / 2);
function run(R, k, t) {
  const W = wayOf(R), T1 = RACE.turn; if (t <= 0) return 0; let d;
  const w = W.wob[k], v2 = W.at2[k] / (T1 - 0.8);                                      // 前兩圈的平均速度（起跑的 1.6 秒在加速）
  if (t < T1 || !W.end) { d = t < 1.6 ? v2 * t * t / 3.2 : v2 * (t - 0.8); d += Math.sin(t * w[0] + w[1]) * w[2] * Math.min(1, t * t / 9) * Math.max(0, Math.min(1, (T1 - t) / 3)); if (t >= T1) d = W.at2[k] + v2 * (t - T1); }
  else if (t < W.end[k]) { const L = W.end[k] - T1, u = (t - T1) / L, u2 = u * u, u3 = u2 * u, ve = (RACE.laps - W.at2[k]) / L * 1.12; d = (2 * u3 - 3 * u2 + 1) * W.at2[k] + (u3 - 2 * u2 + u) * L * v2 + (3 * u2 - 2 * u3) * RACE.laps + (u3 - u2) * L * ve; }
  else { const u = t - W.end[k]; d = RACE.laps + (1 - Math.exp(-u / 3.2)) * 0.2 + Math.min(0, 0); }
  const end = W.end ? W.end[k] : T1; for (const c of W.inc) { if (c.a !== k && c.b !== k) continue; const fit = c.t < T1 ? T1 : end, long = Math.min(5, fit - c.t - 0.8); if (long > 1) d += bump(t - c.t, 0.9, long) * (c.kind === 2 ? 0.032 : c.kind === 1 ? -0.02 : -0.03); }
  return d;
}
// 這一刻正在發生的意外（給畫面和播報用）：{ kind, a, b, t } 或 null
function incident(R, t) { for (const c of wayOf(R).inc) if (t >= c.t && t < c.t + 2.2) return c; return null; }

return {
  TIERS, TOP, RULES, GAMES, cap, tierName, tierOf, risk, pick, shuffle, mulberry, deck,
  isRed, numName, RIM, WHEEL54, REEL, STOPS, slotBack, slotSpin, slotRig, slotReturn,
  jackOf, points, isJack, basic, dealerHits,
  KIND, kindOf, catOf, best, five, three, legal, arrange, duel, code,
  higher, countFace, atLeast,
  RACE, HORSES, FORM, PAIRS, RACE_SPOTS, stable, formOf, power, finishOrder, raceSpot, raceHit, raceChance, raceOdds, raceRisk, run, wayOf, incident
};
});
