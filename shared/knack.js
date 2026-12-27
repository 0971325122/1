/*
 * PIXEL ARENA - 賭場的角色專屬千術：招式、數字、契約的條款（V0.57；伺服器與瀏覽器共用，全部是純資料和純計算）
 *
 * 使用者的需求原話在 docs/casino/cheat-spec-2.md。共同的規則由 server/knack.js 跑，各角色的效果在 server/knack-*.js，畫面在 public/js/knack.js。
 * 沿用一般千術的手感、疑心、破綻、指認（shared/cheat.js）；指認的時候選「專屬」。
 *
 *   KNACKS[第幾招] = { i, id, char 哪個角色, name, note, tell 破綻的動作, size, arg 還要選什麼, last 作用幾秒, tag 作用中別人看得到的樣子 }
 *       順序不能動（協定送的是第幾招）；arg：who 哪一個人、mate 同桌的一個人、face 表情、horse 哪一匹馬、terms 契約
 *   of(角色) → 這個角色的招            LINKS 魅魔的連招
 *   契約：GOODS 好處、PRICE 代價、TRAPS 暗藏的條款。每一條都有 plain（說清楚的寫法）和 paper（真的印在紙上的寫法），where = 藏在紙上哪裡。
 *       paper(契約) → 紙上全部的字：[{ kind 'good'／'price'／'trap', text, where, id }]。暗藏的條款一定在裡面，只是字小、藏在花紋裡、或說得繞口
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.KNACK = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const RULES = {
  cool: 300, link: 20, lv: 1,                               // 每一招冷卻幾秒、連招要在前一招結束後幾秒內接上、幾級會員才能用
  susp: [16, 24, 42], seen: { watch: [0.25, 0.6, 0.95], free: [0.035, 0.105, 0.5], more: 0.06, top: 0.97 },      // 疑心和露餡的機會 [完美, 普通, 失手]：都比一般千術高，失手特別明顯
  blame: { credit: 40, bonus: 2 },                          // 抓對了：信用和賭注都是一般的兩倍（多出來的那一份從罰款裡出）
  fine: 0.6, star: 4, lock: 1800, warden: 0.35, thrown: 0.12, away: 600,      // 被抓：罰身上幾成、幾星、這一招鎖幾秒、警衛長親自出面的機會、直接被打出去的機會、第二次被抓幾秒內不能進門
  // ---- 各招的數字 ----
  wine: { last: 60, loose: 1.7, wait: 12, npc: 0.75 },      // 美酒：對方幾秒內小動作變明顯幾倍、幾秒內要回答、夢魘答應的機會
  airs: { last: 60, up: 2 },                                // 貴族姿態：幾秒、當成高幾級
  pulse: { right: 0.8, armor: 0.5, last: 8 },               // 血液感知：準確度、隔著重甲的準確度
  loom: { last: 15, fold: 0.45, small: 0.5 },               // 威懾：幾秒、夢魘多幾成機會棄牌、下注變幾成
  patrol: { last: 20, camera: 0.5, near: 70 },              // 巡視：幾秒、監視器的疑心打幾折
  mask: { last: 75, body: 20 },                             // 假頭：表情維持幾秒、身體離開幾秒
  steed: { lead: 15, power: 5, slow: 0.05, ransom: 200, meet: 0.25, eyes: 0.15, rest: 1200, again: { meet: 0.25, eyes: 0.3, odd: 1 } },      // 夢魘馬：帶進馬廄幾秒、實力幾倍、放慢、贖回來多少籌碼、馬伕在的時候被撞見的機會、跑的時候眼睛被看出來的機會；rest 秒內每多換過一次，被撞見、被看出來、換馬時露餡各加多少（odd 是倍數）
  night: { last: 60, wait: 14, npc: 0.6, gift: 40 },        // 美妙夜晚：離桌幾秒、幾秒內要回答、夢魘答應的機會、對方拿到多少籌碼
  charm: { last: 8, long: 15 },                             // 魅惑：幾秒、接在假醉酒後面變幾秒
  rash: { last: 20, more: 1.8, twice: 2.6 },                // 意外衝動：幾秒、夢魘下注變幾倍、接在美妙夜晚後面變幾倍
  tipsy: { last: 60, soft: 0.5 },                           // 假醉酒：幾秒、疑心打幾折
  guise: { last: 180, ask: 20 },                            // 借來的身分：最多幾秒；本人在同一個房間裡，每 ask 秒可能被識破一次
  opera: { last: 5 },                                       // 歌劇魅影：熄燈幾秒
  gent: { last: 60, purse: 0.05, twice: 0.75 },             // 優雅紳士：好感幾秒、最多摸走身上幾成、對同一個人第二次被懷疑的機會
  pact: { last: 1800, wait: 40, traps: 2, sum: [50, 100, 200, 400], share: 0.5, rounds: 3, keep: 60, look: 3 }      // 契約：最長幾秒、幾秒內要決定、最多藏幾條、好處的籌碼、分走幾成、幾局、對方至少留多少籌碼、長按幾秒放大
};
const K = (id, char, name, tell, size, arg, last, tag, note) => ({ id, char, name, tell, size, arg, last, tag, note });
const KNACKS = [
  K('wine', 'vampire', '卡奧爾美酒', 30, 0.9, 'mate', 0, '', '請同桌的一個人喝一杯。喝下去之後他的小動作變得明顯，抓人也慢半拍'),
  K('airs', 'vampire', '貴族姿態', 31, 0.9, '', 60, '', '60 秒內警衛和客人把你當成高兩級的會員；指認你要有證據'),
  K('pulse', 'vampire', '血液感知', 32, 1, 'mate', 0, '', '聽一個人的心跳，判斷他是心虛還是有把握'),
  K('loom', 'wendigo', '威懾', 33, 1.1, '', 15, '', '站起來俯視整張桌子。15 秒內別人比較會棄牌、縮手，也不敢先指認你'),
  K('patrol', 'wendigo', '軍官的巡視', 34, 1, 'body', 20, '', '自稱來檢查。警衛會讓開，也可以要一個人把手攤開'),
  K('mask', 'dullahan', '假頭', 35, 0.9, 'face', 75, '', '戴上做得很像的頭，擺出你要的表情；或把頭留在座位上，身體去別的地方'),
  K('steed', 'dullahan', '夢魘馬', 36, 1.1, 'horse', 0, '', '把自己的馬換進下一場賽馬：實力是原本那一匹的五倍，賠率不變。20 分鐘內一直換，會越來越容易被認出來'),
  K('night', 'succubus', '美妙夜晚', 37, 1, 'who', 0, '', '邀一個人離開賭桌，到包廂坐一會兒。之後你會知道他的一件事'),
  K('charm', 'succubus', '魅惑', 38, 0.9, 'who', 8, '', '讓一個人的注意力停在你身上：荷官會露牌、警衛不看這張桌子、夢魘看不見別人的動作'),
  K('rash', 'succubus', '意外衝動', 39, 1.05, '', 20, '', '讓同桌的人一時衝動，加大下注或跟到底'),
  K('tipsy', 'succubus', '假醉酒', 40, 0.85, '', 60, '', '裝作喝醉。60 秒內出千的疑心減半'),
  K('pact', 'marksman', '惡魔契約', 41, 1, 'terms', 0, '', '對一個人提出契約：寫好處、寫代價，還能藏兩條不太公平的'),
  K('guise', 'skinwalker', '借來的身分', 42, 1, 'who', 180, '', '變成場上另一個人，最多 3 分鐘。做的事先算在他頭上'),
  K('opera', 'phantom', '歌劇魅影', 43, 0.9, '', 5, '', '全場熄燈 5 秒。這段時間做一招一般千術不會留下破綻，也能換到另一個空位'),
  K('gent', 'phantom', '優雅紳士', 44, 0.95, 'near', 0, '', '替人拉椅子、行禮，順手換一張牌、一顆骰子，或摸走一點籌碼')
];
const byId = {}; KNACKS.forEach((q, i) => { q.i = i; byId[q.id] = q; });
const of = (char) => KNACKS.filter((q) => q.char === char);
const LINKS = { charm: 'tipsy', night: 'charm', rash: 'night' };      // 這一招接在哪一招後面有加成
const FACES = ['面無表情', '很有把握', '快要哭了'];
const HEARTLESS = { lich: 1, dullahan: 1 }, ARMORED = { goliath: 1 }, FEARLESS = { goliath: 1, fortuna: 1 };

// ================================================================== 惡魔契約
const GOODS = [
  { id: 'sum', name: '立刻得到一筆籌碼', plain: (v) => '立誓之時，乙方即得籌碼 ' + v + '。' },
  { id: 'debt', name: '替他還債', plain: () => '甲方代乙方清償所有欠債。' },
  { id: 'win', name: '下一局必中一次', plain: () => '下一局，乙方必中一次。' },
  { id: 'star', name: '清掉一星通緝', plain: () => '甲方替乙方抹去一顆通緝星。' }
];
const PRICE = [
  { id: 'share', name: '分走之後三局贏的一半', plain: () => '此後三局，乙方所贏，甲方取其半。' },
  { id: 'favor', name: '欠他一次幫忙', plain: () => '乙方欠甲方一次幫忙。' }
];
// 暗藏的條款：where = 藏在哪裡（邊框的花紋、花體字的縫、頁尾的註腳、印章的外圈）；paper = 印在紙上的繞口寫法，意思一定和 plain 一樣
const TRAPS = [
  { id: 'climb', name: '贏得越多，抽成越高', where: 'border', plain: '乙方贏得越多，甲方抽得越多：每多贏一局，多抽一成五。', paper: '前項所稱「半」者，乙方每勝一局即遞增一成五，至八成為止。' },
  { id: 'pawn', name: '違約時，抵押的技能歸他', where: 'foot', plain: '乙方違約時，一項技能暫歸甲方：在契約期限內不能使用。', paper: '乙方如有違誤，其所長之一技，於本約期限內由甲方保管，乙方不得取用。' },
  { id: 'blame', name: '有人指認他時，由簽約的人承擔', where: 'seal', plain: '有人指認甲方出千時，由乙方代為承擔一次。', paper: '甲方遭人指摘之時，其責以乙方之名受之，一次為限。' },
  { id: 'when', name: '「下一局」由他決定是哪一局', where: 'vine', plain: '契約裡的「下一局」是哪一局，由甲方決定。', paper: '本約凡稱「下一局」者，以甲方指明之局為準。' }
];
const WHERE = { border: '邊框的花紋裡', foot: '最下面的註腳', seal: '印章的外圈', vine: '標題旁邊的藤蔓裡' };
const fits = (c, i) => { const q = TRAPS[i]; return !!q && (q.id !== 'climb' || c.price === 0) && (q.id !== 'when' || c.good === 2 || c.price === 0); };      // 用得上的條款才藏得進去（沒有分成就沒有「抽成越高」）
// 一份契約：{ good 第幾種, sum 多少, price 第幾種, traps [第幾條…] }；不合規定回傳 null
function clean(c) { if (!c || !GOODS[c.good] || !PRICE[c.price] || !Array.isArray(c.traps)) return null; const l = [...new Set(c.traps)].filter((i) => Number.isInteger(i) && TRAPS[i]); if (l.length !== c.traps.length || l.length > RULES.pact.traps) return null; const o = { good: c.good, sum: c.good === 0 ? c.sum : 0, price: c.price, traps: l }; if (o.good === 0 && RULES.pact.sum.indexOf(o.sum) < 0) return null; return l.every((i) => fits(o, i)) ? o : null; }
// 紙上全部的字
function paper(c) { const l = [{ kind: 'good', id: GOODS[c.good].id, text: GOODS[c.good].plain(c.sum), where: '' }, { kind: 'price', id: PRICE[c.price].id, text: PRICE[c.price].plain(), where: '' }, { kind: 'note', id: 'term', text: '本約至多三十分鐘；任一方離場，即告終止。', where: '' }]; for (const i of c.traps) l.push({ kind: 'trap', id: TRAPS[i].id, text: TRAPS[i].paper, plain: TRAPS[i].plain, where: TRAPS[i].where, i }); return l; }

return { RULES, KNACKS, byId, of, LINKS, FACES, HEARTLESS, ARMORED, FEARLESS, GOODS, PRICE, TRAPS, WHERE, fits, clean, paper };
});
