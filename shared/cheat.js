/*
 * PIXEL ARENA - 賭場的一般千術與抓千：招式、工具、數字（V0.57；伺服器與瀏覽器共用，全部是純計算，不碰畫面、不碰房間）
 *
 * 這是遊戲效果，不是現實的教學：每一招只寫「在遊戲裡會發生什麼」。使用者的需求原話在 docs/casino/cheat-spec-1.md。
 * 規則由 server/cheat.js 跑（效果分在 cheat-card／cheat-dice／cheat-wheel／cheat-race.js），畫面在 public/js/cheat.js。要調整數字只要改這個檔。
 *
 *   TRICKS[第幾招] = { i, id, name, cat, grade, games, tell, as, size, arg, note }      順序不能動（協定送的是第幾招）；要加新的加在最後
 *       cat    牌 card／骰子 dice／輪盤 wheel／賽馬 race（指認的時候選的就是這四類）；grade 0 不算出千、1 輕微、2 一般、3 重罪
 *       games  哪幾種玩法用得到          tell 露餡時別人看到的動作、as 沒露餡時長得像的普通動作（TELLS 的代碼）
 *       size   這一招的破綻有多大（1 = 標準）      arg 還要選什麼：who 哪一個人、say 哪一種暗號、face 骰子的哪一面、spot 輪盤的哪一格、color 紅或黑、horse 哪一匹馬
 *   TELLS[代碼] = { id, name }      動作的圖和聲音在 public/js/cheatart.js；name 只給測試和除錯看，畫面上不會把它寫出來
 *   TOOLS[第幾種] = { id, name, cost, uses, note }      在後巷買；佔口袋
 *   zone(rnd, 等級)      手感小遊戲：幾秒、最準的地方在哪裡、完美和普通各多寬
 *   timing(zone, 秒)     0 完美、1 普通、2 失手
 *   seen(…)              這一次會不會露餡的機率          gain(…) 疑心加多少
 *   level(熟練的點數)    0 ～ 3 級
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CHEAT = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const CARDS = ['jack', 'thirteen', 'holdem'], HOUSE_DICE = ['bigsmall', 'sum7', 'sicbo'], OWN_DICE = ['chain', 'last', 'bluff'], WHEELS = ['mini', 'amer', 'french'];
const CATS = ['card', 'dice', 'wheel', 'race', 'knack'], CAT_NAME = { card: '牌', dice: '骰子', wheel: '輪盤', race: '賽馬', knack: '專屬' };

const RULES = {
  play: { dur: [1.2, 1.9], at: [0.5, 0.86], perfect: 0.032, good: 0.13, perfectLv: 0.01, goodLv: 0.03, slack: 0.45 },      // 手感：一條幾秒、最準的點落在哪一段、完美和普通的半寬（佔整條幾成）、每一級各加寬多少；slack 網路誤差最多差幾秒
  seen: { watch: [0.16, 0.4, 0.85], free: [0.03, 0.1, 0.45], more: 0.06, top: 0.95, lv: 0.14 },      // 露餡的機率 [完美, 普通, 失手]：有人盯著、沒人盯著；多一個人盯著 +more；每一級熟練度打幾折
  susp: {
    base: [0, 7, 13, 24], mult: [0.6, 1, 1.5], watch: 1.6, camera: 1.35, streak: 1.3, run: 3, again: 2, seen: 6,      // 疑心：輕微／一般／重罪各加多少；[完美, 普通, 失手]；被盯著、監視器、連贏 run 局以上、同一桌連續用同一招各乘多少；露餡再加
    fall: 0.2, hide: 0.3, warn: 70, calm: 15, back: 45, full: 100      // 每秒自己降多少；藏著牌或骰子的時候每秒升多少；幾分荷官會看你一眼、之後幾秒沒再出手就降到 back；幾分警衛過來
  },
  blame: { window: 5, slack: 1.5, near: 260, credit: 20, wrong: 20, lock: 30, gap: 3, ask: 10, witness: 60, min: 10 },      // 指認：看到動作後幾秒內、多給幾秒網路和選單的時間、多近；對了加幾點信用、錯了扣幾點、幾秒內不能再指認；差幾級以上要證據；ask 沒有證據的時候幾秒後才能再說；witness 錄影和目擊算幾秒；min 沒有賭注的時候至少算多少
  check: { cost: 10, every: 180 },                          // 驗牌、驗骰、驗輪盤：費用、每一桌隔幾秒
  deal: { half: 0.5, wait: 14, hold: 10 },                  // 私下談：好處給幾成、對方有幾秒可以想、談不攏之後幾秒內還能公開指認
  fine: [null, { rate: 0, credit: 50, star: 0 }, { rate: 0.2, credit: 200, star: 1 }, { rate: 0.4, credit: 1000, star: 3 }],      // 被抓到：罰身上籌碼幾成、扣幾點信用、幾星通緝（輕微、一般、重罪）
  ban: 3,                                                   // 今晚第幾次被抓開始，那張桌子整晚不讓你坐
  search: { run: 14, clean: 35, away: 120 },                // 警衛過來搜身：幾秒內沒碰到你算你跑掉、什麼都沒搜到疑心降到多少、請你離開這張桌子幾秒
  door: 0.22,                                               // 帶著工具走大門，被守門人搜到的機會
  bag: 3,                                                   // 口袋放幾樣工具
  learn: [5, 15, 40], got: [2, 1, 0],                       // 熟練度：幾點升一級；完美、普通、失手各給幾點
  gaze: 30, sway: 0.15, fear: 10,                           // 心理施壓：冷卻、夢魘改變決定的機會、影響幾秒
  marks: 4, once: 2,                                        // 半摺角：每副牌最多幾張、一次摺幾張
  control: 2, order: 10, force: 0.7, regret: 20,            // 控牌幾張、假洗保留幾張、迫派的成功率、對方幾秒後覺得不對勁
  bribe: { cost: 6, min: 40, last: 300, no: 0.12 },         // 買通荷官：最低下注的幾倍、至少多少、幾秒、荷官不肯收的機會
  bias: 1 / 4, load: 1 / 2, feel: { bias: 0.08, load: 1 },  // 動過手腳的骰子開出那一面的機會；別人拿起來會發現的機會
  house: { free: 4, load: 1, bias: 0.00015, triple: { load: 0.6, bias: 0.03, plain: 0 }, soft: 0.3 },      // 莊家的骰子：換上去幾局之內沒事，之後荷官每一局拿起來會發現的機會（偏心的是「超過幾局的平方 × 這個數」：放越久越危險）；開出三同荷官會驗骰子，驗得出來的機會；soft 有人付錢驗骰的時候，偏心的骰子驗得出來的機會
  arc: { mini: 3, amer: 6, french: 6 }, pull: 2,            // 磁力：幾個相鄰的格子（迷你輪盤只有 13 格，所以是 3 格）、機率變幾倍
  peek: 12, late: 1, guess: [0.75, 0.6],                    // 加速球：看到幾格、幾秒可以補注、真的落在那幾格裡的機會（完美、普通）
  rig: { last: 300, color: 0.75 },                          // 作弊輪盤：幾秒、指定的顏色的機會
  groom: { cost: 20, refuse: 0.35, away: [70, 22], brush: 15, stare: 18 },      // 馬伕：打聽的價錢、這一場不收錢的機會、每幾秒走開一次、走開幾秒、幫忙刷馬要幾秒、假馬主在他面前站幾秒會被認出來
  rumor: { hurt: 0.72, fit: 1.35, trust: 0.8, bust: 0.1, every: 15 },      // 假情報：大家以為的強度乘多少；有多少機會大家會信；每隔 every 秒有多少機會被拆穿
  odds: { least: 0.5, press: 1.45, fee: 0.1 },              // 誤導賠率：至少押等級上限的幾成、那匹馬看起來強幾倍、撤注的手續費
  owner: { full: 1.6, slow: 0.45 },                         // 假馬主：全力跑、故意放慢，強度乘多少
  honest: { goliath: 0, miko: 0, skinwalker: 0.85, phantom: 0.8, succubus: 0.8, dullahan: 0.55, yulefiend: 0.5, wendigo: 0.4, marksman: 0.4, vampire: 0.35, banshee: 0.3, fortuna: 0.25, conductor: 0.2, lich: 0.15 }      // 夢魘多想出千（0 = 絕對不會）
};

// ================================================================== 動作：1 ～ 49 是破綻，51 以上是人人都會做的小動作
const TELLS = {
  1: { id: 'glance', name: '抓耳朵的時候往同伴看了一眼' }, 2: { id: 'nail', name: '指甲在牌角壓了一下' }, 3: { id: 'cuff', name: '袖口露出一角白色' }, 4: { id: 'flick', name: '手上的牌閃了一下' },
  5: { id: 'hold', name: '洗牌的時候有兩張沒有跟著動' }, 6: { id: 'block', name: '一整疊牌沒有散開' }, 7: { id: 'under', name: '牌從最底下滑出來' }, 8: { id: 'shift', name: '最上面那張往後縮了一下' }, 9: { id: 'push', name: '有一張牌被推得特別前面' },
  10: { id: 'click', name: '手掌裡兩聲骰子碰撞' }, 11: { id: 'lean', name: '骰子停下來之前多晃了一下' }, 12: { id: 'thud', name: '骰子落桌悶悶一聲' }, 13: { id: 'cover', name: '手掌一直沒有打開' }, 14: { id: 'flat', name: '搖骰子的聲音很單調' },
  15: { id: 'bend', name: '球在最後不自然地轉了一下' }, 16: { id: 'shrill', name: '球的聲音特別尖' }, 17: { id: 'seam', name: '輪盤轉起來頓了一下' }, 18: { id: 'straw', name: '鞋底沾著稻草' }, 19: { id: 'whisper', name: '說完話一直看你的反應' }, 20: { id: 'slip', name: '投注單撕掉又重寫' }, 21: { id: 'rein', name: '牽馬的手勢不對' },
  // 專屬千術的破綻（shared/knack.js）
  30: { id: 'fullcup', name: '他的杯子一口都沒少' }, 31: { id: 'shine', name: '胸前的卡片顏色不對' }, 32: { id: 'redeye', name: '盯著脖子，瞳孔泛紅' }, 33: { id: 'hush', name: '整張桌子突然安靜' }, 34: { id: 'oldrank', name: '說的軍階早就不存在了' }, 35: { id: 'stare', name: '一直沒有眨眼' }, 36: { id: 'blueeye', name: '馬的眼睛有藍火' },
  37: { id: 'collar', name: '領口歪了' }, 38: { id: 'pink', name: '頭上飄著淡淡的粉色' }, 39: { id: 'rash', name: '好幾個人一起衝動' }, 40: { id: 'dryhem', name: '酒打翻了，裙子卻是乾的' }, 41: { id: 'blueflame', name: '藍黑色的火' }, 42: { id: 'glint', name: '卡片反光的方向不對' }, 43: { id: 'rose', name: '桌上多了一朵玫瑰' }, 44: { id: 'glove', name: '手套少了一隻' },
  51: { id: 'ear', name: '抓抓耳朵' }, 52: { id: 'cup', name: '摸摸杯子' }, 53: { id: 'tug', name: '拉一下袖子' }, 54: { id: 'look', name: '看一眼手上的牌' }, 55: { id: 'riffle', name: '把牌理一理' }, 56: { id: 'stack', name: '疊籌碼' }, 57: { id: 'rattle', name: '搖搖骰子' }, 58: { id: 'lean2', name: '往前看輪盤' }, 59: { id: 'read', name: '看投注單' }, 60: { id: 'hair', name: '撥頭髮' }, 61: { id: 'brush', name: '拍拍衣服' }
};
const PLAIN = [51, 52, 53, 56, 60, 61];                       // 老實坐著的人也會隨機做這幾種

// ================================================================== 二十二招
const T = (id, name, cat, grade, games, tell, as, size, arg, note) => ({ id, name, cat, grade, games, tell, as, size, arg, note });
const TRICKS = [
  T('gaze', '心理施壓', 'card', 0, CARDS.concat(['bluff']), 0, 0, 0, 'who', '盯著一個人。不算出千，沒有風險'),
  T('sign', '隨意手勢', 'card', 1, CARDS, 1, 51, 0.7, 'say', '對同伴打暗號，其他人只看到你抓耳朵、摸杯子'),
  T('crimp', '半摺角', 'card', 1, CARDS, 2, 54, 0.85, '', '在手上的牌做記號，之後從背面就認得出來'),
  T('palm', '藏牌', 'card', 2, CARDS, 3, 53, 1, '', '把一張牌藏進袖口，之後再用'),
  T('swap', '換牌', 'card', 2, CARDS, 4, 54, 1.25, '', '把手上一張換成藏起來的牌，或桌邊的棄牌'),
  T('stack', '抽洗控牌', 'card', 2, CARDS, 5, 55, 1, '', '下一次發牌，控制兩張牌的位置'),
  T('block', '假洗切牌', 'card', 2, CARDS, 6, 55, 0.95, '', '看起來洗過了，最上面 10 張的順序沒有變'),
  T('under', '發底牌', 'card', 2, CARDS, 7, 55, 1.1, 'who', '把最底下那一張發給你指定的人'),
  T('second', '發第二張', 'card', 2, CARDS, 8, 55, 1.05, '', '留住最上面那一張給自己'),
  T('force', '迫派', 'card', 2, CARDS, 9, 55, 0.95, 'who', '讓一個人自己「選到」你要他拿的爛牌'),
  T('dswap', '換骰', 'dice', 2, HOUSE_DICE.concat(OWN_DICE), 10, 57, 1.15, '', '把桌上的一顆骰子換成你帶的；再做一次就是換回來。放越久越容易被發現'),
  T('bias', '偏心', 'dice', 2, HOUSE_DICE.concat(OWN_DICE), 11, 57, 0.6, 'face', '指定一面，開出的機會變成四分之一'),
  T('load', '灌鉛骰', 'dice', 2, HOUSE_DICE.concat(OWN_DICE), 12, 57, 1.1, 'face', '指定一面，開出的機會變成二分之一；拿起來就知道有問題'),
  T('dsteal', '偷骰', 'dice', 2, ['last', 'bluff'], 13, 57, 1.05, '', '藏起一顆。吹牛開盅時改一顆，淘汰時重擲一顆'),
  T('dfake', '假搖骰', 'dice', 2, OWN_DICE, 14, 57, 0.95, '', '看起來在搖，其實保留上一次的點數'),
  T('magnet', '磁力控制', 'wheel', 2, WHEELS, 15, 58, 1, 'spot', '選一格，球比較容易落在它旁邊'),
  T('fastball', '加速球', 'wheel', 2, WHEELS, 16, 58, 1.1, '', '球轉起來之後看得到大概落在哪，有 1 秒補注'),
  T('rigwheel', '作弊輪盤', 'wheel', 3, WHEELS, 17, 58, 1.2, 'color', '五分鐘內，一種顏色開得特別多'),
  T('inside', '內幕下注', 'race', 2, ['race'], 18, 59, 0.9, 'horse', '知道一匹馬今天真正的狀態'),
  T('rumor', '假情報', 'race', 1, ['race'], 19, 59, 0.9, 'rumor', '放話說一匹馬受傷或狀態極好，賠率跟著變'),
  T('oddsplay', '誤導賠率', 'race', 1, ['race'], 20, 59, 0.85, 'horse', '用大注把一匹馬的賠率壓低，再撤掉改押別匹'),
  T('owner', '假馬主', 'race', 3, ['race'], 21, 59, 1.1, 'order', '掛名一匹馬，叫牠全力跑或放慢')
];
const byId = {}; TRICKS.forEach((q, i) => { q.i = i; byId[q.id] = q; });
const SIGNS = ['牌很好', '牌很爛', '跟下去', '放棄吧'];

const TOOLS = [
  { id: 'dice', name: '假骰子', cost: 60, uses: 0, cat: 'dice', note: '換骰用。先用「偏心」或「灌鉛骰」決定哪一面' },
  { id: 'spare', name: '備用牌', cost: 50, uses: 3, cat: 'card', note: '三張大牌，不用藏牌就能換牌' },
  { id: 'magnet', name: '磁鐵', cost: 80, uses: 0, cat: 'wheel', note: '磁力控制用' },
  { id: 'ball', name: '加速球', cost: 60, uses: 3, cat: 'wheel', note: '加速球用，磨得掉，只能用三次' },
  { id: 'papers', name: '假身分', cost: 150, uses: 1, cat: 'race', note: '假馬主用，一場一份。還要先到衣帽間換裝' }
];
const toolAt = {}; TOOLS.forEach((q, i) => { q.i = i; toolAt[q.id] = i; });

// 為什麼現在用不了（瀏覽器照代碼寫字）
const LACK = {
  deal: 1, dice: 2, card: 3, magnet: 4, ball: 5, bribe: 6, hand: 7, before: 8, wait: 9, marks: 10, groom: 11, dress: 12, papers: 13, bet: 14, shut: 15, on: 16, mate: 17, holding: 18, tuned: 19, liar: 20, last: 21, seat: 22, lock: 23, foe: 24, away: 25
};

// ================================================================== 純計算
const pick = (rnd, n) => Math.min(n - 1, Math.floor(rnd() * n));
function level(xp) { let n = 0; for (const q of RULES.learn) if (xp >= q) n++; return n; }
function zone(rnd, lv) { const P = RULES.play; return { dur: Math.round((P.dur[0] + rnd() * (P.dur[1] - P.dur[0])) * 100) / 100, at: Math.round((P.at[0] + rnd() * (P.at[1] - P.at[0])) * 1000) / 1000, p: P.perfect + P.perfectLv * lv, g: P.good + P.goodLv * lv }; }
function timing(z, sec) { const d = Math.abs(sec / z.dur - z.at); return d <= z.p ? 0 : d <= z.g ? 1 : 2; }
// t 手感（0 完美 1 普通 2 失手）、w 幾個人盯著、lv 熟練度、size 這一招的破綻多大、k 其他加成（喝醉、重複的手勢…）
function seen(t, w, lv, size, k) { const S = RULES.seen, b = w > 0 ? S.watch[t] + S.more * (w - 1) : S.free[t]; return Math.min(S.top, b * (1 - S.lv * (t === 2 ? 0 : lv)) * size * (k || 1)); }
// o = { grade, t, watch, camera, run, again, seen, mult }
function gain(o) { const S = RULES.susp; return (S.base[o.grade] * S.mult[o.t] * (o.watch ? S.watch : 1) * (o.camera ? 1 + (S.camera - 1) * +o.camera : 1) * (o.run >= S.run ? S.streak : 1) * (o.again ? S.again : 1) + (o.seen ? S.seen : 0)) * (o.mult === undefined ? 1 : o.mult); }
// 動過手腳的骰子：kind = bias／load，face = 哪一面
function fakeDie(rnd, kind, face) { const p = RULES[kind] || 1 / 6; if (rnd() < p) return face; const n = 1 + pick(rnd, 5); return n >= face ? n + 1 : n; }
// 輪盤上以第 i 格（在輪盤上的位置）為中心的 n 格
function arc(order, at, n) { const l = [], N = order.length, from = at - Math.floor((n - 1) / 2); for (let i = 0; i < n; i++) l.push(order[((from + i) % N + N) % N]); return l; }

return { RULES, CATS, CAT_NAME, TRICKS, byId, TELLS, PLAIN, SIGNS, TOOLS, toolAt, LACK, CARDS, HOUSE_DICE, OWN_DICE, WHEELS, level, zone, timing, seen, gain, fakeDie, arc };
});
