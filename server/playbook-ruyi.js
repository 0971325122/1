'use strict';
/*
 * PIXEL ARENA V0.68 - 夢魘的打法資料：如意
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭。除了他自己的一份（BOOK.ruyi），也把「別的角色遇到他怎麼打」補進每一份的 vs。
 * 站在哪裡、什麼時候放寶珠和肝腸寸斷，在 server/mind-ruyi.js。他沒有攻擊能力、進不了單挑的模式，edge 不是量出來的：對誰都是 −1，別人對他照「多快搆得到他」給 0.8 ~ 1。
 */
module.exports = function install(BOOK) {
  const N = (note) => ({ edge: -1, note });
  BOOK.ruyi = {
    style: '跟在隊友背後，不站前線；寶珠看準開戰前放，肝腸寸斷留給隊友被控住、全隊要衝的時候；被追就往最耐打的隊友身邊跑',
    band: () => null,
    combos: [],
    strong: () => 0,
    weak: (v) => (v.cd('pearl') > 6 ? 0.8 : 0.5),
    prefer: () => 0,
    use: { pearl: () => null, rend: () => null },              // 整個在 mind-ruyi.js 的 ruAct
    vs: {
      vampire: N('會飛過來、爪子很快：看到他展翅就先往坦克身邊靠'),
      wendigo: N('抓不住我，但是戟很痛：不要跟隊友站成一條直線'),
      lich: N('漩渦、窸窣對我沒用，火照樣痛：走出去就好。隊友被混亂了是放肝腸寸斷的好時機'),
      dullahan: N('撞不飛我，斬首會痛：他衝過來就繞到隊友另一邊'),
      succubus: N('魅惑不了我；隊友被魅惑、被香霧罩住時用肝腸寸斷解掉'),
      marksman: N('一發魔彈就半條命：一直待在牆後面，不走長直線'),
      skinwalker: N('嚇不到我，但是他專挑落單的：不要離開隊友'),
      yulefiend: N('盒子咬不住我：可以走前面幫隊友踩陷阱'),
      miko: N('絲線綁不住我；她的淨化會把寶珠清掉：她用過淨化再補'),
      fortuna: N('道破封不了我的技能；隊友被標記時先補寶珠'),
      phantom: N('他會直接衝到我面前：緊貼隊友，被打到六成就考慮把自己還給大家'),
      conductor: N('站在台上的人很遠：寶珠照放，等隊友拆台'),
      goliath: N('一刀就倒：看到舉劍就離開隊友身邊，不要被一起掃到'),
      banshee: N('蝴蝶停不到我身上；隊友身上蝴蝶快滿了就是放肝腸寸斷的時候'),
      happyrose: N('快感疊不上我；隊友快感滿三層時用肝腸寸斷清掉，她的 C 就殺不了人'),
      lindworm: N('吐息照樣痛、毒不會留：不要站在隊友正後方，會被一起噴到'),
      hound: N('自動砲打得很遠：躲在牆後面，不站在隊友旁邊吃爆炸'),
      lunarknight: N('強光照不瞎我；貫穿是真實傷害、寶珠擋不住：看到舉槍就躲到牆後'),
      imperial: N('鐧推不動我；長驅直入照樣很痛：不要站在他和隊友連成的線上'),
      ruyi: N('誰都打不了誰：比誰的寶珠放得準，肝腸寸斷留到他用完')
    }
  };
  const VS = {
    vampire: { edge: 0.95, way: 'close', note: '直接飛過去用爪子抓：他不會還手，血宴疊得很快' },
    wendigo: { edge: 0.85, note: '寒氣、暈眩對他沒用：用長戟直接砍，飛戟當傷害丟' },
    lich: { edge: 0.85, note: '只有燎原烈火和普攻有用；窸窣、混亂、漩渦留給他的隊友' },
    dullahan: { edge: 0.95, note: '撞不飛也撞不暈：騎過去下馬斬首' },
    succubus: { edge: 0.8, note: '魅惑不了：用普攻和尾鞭打，控制留給別人' },
    marksman: { edge: 1, way: 'far', note: '血很少：從遠處一發、兩發就倒，先打他' },
    skinwalker: { edge: 1, note: '他跟在人後面、又不會還手：繞到後面爪子直接抓，恐懼不用放' },
    yulefiend: { edge: 0.8, note: '陷阱咬不住他：用樺樹枝追著打' },
    miko: { edge: 0.85, note: '絲線、定身無效；清淨事祓可以把他們全隊的寶珠清掉，留著等他放完再用' },
    fortuna: { edge: 0.85, way: 'far', note: '道破、盟約對他沒用：絲線一直射，把他標成命運目標讓隊友打' },
    phantom: { edge: 1, note: '鎖定他：滑步貼上去，他跑不快也不會反擊' },
    conductor: { edge: 0.8, way: 'far', note: '音波直接打；干擾留給其他人' },
    goliath: { edge: 0.95, note: '一刀砍下去，寶珠也擋不完；推不動他沒關係' },
    banshee: { edge: 0.85, note: '蝴蝶停不上去：輓歌、哀悼當傷害用，蝴蝶疊在他隊友身上' },
    happyrose: { edge: 0.8, note: '快感疊不上去，C 對他沒用：用花尾抽，或先處理別人' },
    lindworm: { edge: 0.9, note: '爪子和吐息的傷害照算：手長，從隊友旁邊就搆得到他' },
    hound: { edge: 1, way: 'far', note: '自動砲、飛彈直接打：煙牆後面也不用怕他還手' },
    lunarknight: { edge: 0.95, note: '強光沒用；貫穿是真實傷害，不扣寶珠直接打在身上：瞄準他' },
    imperial: { edge: 0.85, way: 'close', note: '撞不飛、暈不了：用鐧和盾擊直接打，長驅直入留給站在一起的人' }
  };
  for (const id in VS) if (BOOK[id]) BOOK[id].vs.ruyi = VS[id];
};
// 測試用角色遇到他
module.exports.RIVALS = { dflt: [0.5, '沒有攻擊能力、也不吃任何控制：直接用傷害打，先把他打掉再處理其他人'] };
