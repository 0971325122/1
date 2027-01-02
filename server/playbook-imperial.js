'use strict';
/*
 * PIXEL ARENA V0.67 - 夢魘的打法資料：禁軍
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭。除了他自己的一份（BOOK.imperial），也把「別的角色遇到他怎麼打」補進每一份的 vs。
 * 什麼時候舉盾、放 Q／E／C、站在哪裡，在 server/mind-imperial.js。edge 照夢魘互打的單挑量過（他贏的比例 − 對手贏的比例；node tools/bots.js duel nightmare nightmare imperial/對手 100 7）。V0.73.1 兩套技能組改成同一格共用冷卻之後重量過一次。
 */
const { ACT } = require('../shared/weapons.js');

module.exports = function install(BOOK) {
  BOOK.imperial = {
    style: '站在隊友和敵人中間，看到遠程開火就舉盾把子彈拉過來；牢不可破留給被圍攻的隊友或解控制；長驅直入對準背後有牆、站成一排的人，人多先暴怒再衝。離得遠換第二套擲鐧，貼身把人靠向牆，被圍就龍吼',
    band: () => null,
    stance: (M, f, now) => M.impStance(f, now),
    combos: [
      { id: '暴怒揮鐧', steps: ['rage', 'hit', 'hit', 'hit'] },
      { id: '衝完補鐧', steps: ['onrush', 'hit', 'hit'] },
      { id: '龍吼接靠', steps: ['dragonroar', 'hit', 'lean', 'hit'] }
    ],
    strong: (v) => (v.c && v.rage ? 0.9 : 0),
    weak: (v) => (v.act === ACT.RSLAM ? 0.7 : v.cd('onrush') > 2 && v.cd('bastion') > 2 && !v.rage ? 0.3 : 0),
    prefer: (M, f) => (f.arm.gun ? 0.15 : 0) + (f.still > 0.5 ? 0.2 : 0),
    plan(M, f, pl, now) { M.impPlan(f, pl, now); },
    use: {
      bastion: (M, k, f, s, now) => M.impWard(k, f, now),
      rage: (M, k, f, s, now) => M.impRage(k, f, now),
      javelin: () => null,                                     // 也是按住：impCaneGo、impCane
      lean: (M, k, f, s, now) => M.impLean(k, f, now),
      dragonroar: (M, k, f, s, now) => M.impRoar(k, f, now),
      onrush: () => null                                       // 要一直按著：整個在 mind-imperial.js 的 impHold
    },
    vs: {
      vampire: { edge: 0, note: '血流全被盾拉走；爪子一下就不到 15，攻速又快，重甲擋不了多少：不要讓他貼著抓，用鐧砸退' },
      wendigo: { edge: 1, note: '他的長戟、飛戟每下只有 15；他的盾擋不住鐧，一砸就破防。啃食分三口、每口 15' },
      lich: { edge: -0.55, note: '咒言拉得到盾上；火、巨手、漩渦擋不住但是每下 15：一步一步逼過去，混亂了就開牢不可破' },
      dullahan: { edge: 1, note: '衝撞每下 15，斬首五下也才 75：他衝過來的時候在蓄力就撞不斷' },
      succubus: { edge: 0.45, note: '魅惑解不掉（放不出牢不可破），恐懼和混亂可以；暴食的渴望舉盾擋' },
      marksman: { edge: 1, note: '魔彈擋不住、拉不動，但是一發只有 15、火每跳很小：直接走過去' },
      skinwalker: { edge: 0.95, note: '撕皮的恐懼用牢不可破解；爪子快，貼著打不要拖' },
      yulefiend: { edge: 0.35, note: '盒子炸一下 15；被咬住動不了：不踩盒子' },
      miko: { edge: 0.65, note: '無我、三千大世界打很多下：展開了就往外走；結界擋不住長驅直入的人，衝得過去就衝' },
      fortuna: { edge: 0.2, way: 'close', note: '絲線全拉到盾上；道破封得住一招，混亂用牢不可破解' },
      phantom: { edge: 0.6, note: '他的重武器每下都只剩 15，佔不到便宜；長驅直入他滑得開：等他滑完那 0.4 秒再放，牢不可破留著盾擊把他撞開' },
      conductor: { edge: 0.05, way: 'close', note: '音波拉到盾上；站在台上不會動，長驅直入直接衝台' },
      goliath: { edge: 1, note: '一刀再重也只有 15：貼著他打，他舉劍的時候正好砸；不用擋' },
      banshee: { edge: 0.25, way: 'close', note: '咒言拉到盾上；蝴蝶引爆一次 15，輓歌照樣痛：吟唱的時候衝過去' },
      happyrose: { edge: -0.7, note: '花尾每下很輕；快感滿三層她的 C 直接殺我：滿了就開牢不可破清掉' },
      lindworm: { edge: 0.8, note: '爪子 15、毒每跳算：繞到頭的側面砸，長驅直入掃得到一整段身體但只算一次' },
      hound: { edge: 1, way: 'close', note: '砲彈拉到盾上炸開，爆炸每下最多 15：舉著盾走過去，一套就爆' },
      lunarknight: { edge: 0.75, note: '貫穿是真實傷害，一槍就倒：他舉槍就橫著走、或衝過去打斷。平常他的劍一下 15，我的鐧盾擋不住' },
      imperial: { edge: 0, note: '一樣的東西：鐧每下 15，看誰先把誰掃到牆上；他暴怒就舉盾退開' }
    }
  };
  // 別的角色遇到他：不用一下很痛的招，用打得密的、持續傷害、真實傷害；他舉盾就不射；看到路徑橫著走、不站在牆前；暴怒就拉開
  const VS = {
    vampire: { edge: 0, way: 'close', note: '他舉盾的時候血流全被拉走：換爪子貼到背後抓，爪子快，重甲省不了多少；流血每跳照算。暴怒就飛走' },
    wendigo: { edge: -1, note: '飛戟只有 15，不要拿來開場；我的盾擋不住他的鐧：站遠一點、他衝過來就橫著走，啃食留到他血少的時候' },
    lich: { edge: 0.55, way: 'far', note: '卷軸在他舉盾時不要射；火、漩渦這種一直燒的每跳都算，混亂會被牢不可破解掉' },
    dullahan: { edge: -1, note: '撞一下才 15：斬首五下比較划算；他在蓄力的時候撞不斷，先閃開' },
    succubus: { edge: -0.45, note: '魅惑他解不掉：飛吻、香霧照放，尾鞭慢慢磨；暴怒的七秒離遠一點' },
    marksman: { edge: -1, note: '魔彈他拉不走但是一發 15：拉開距離靠火慢慢燒，他蓄力就換位置' },
    skinwalker: { edge: -0.95, note: '爪子快：從背後貼著抓；撕皮的恐懼等他用掉牢不可破再放' },
    yulefiend: { edge: -0.35, note: '盒子一下 15：拿來咬住他就好，靠樺樹枝的流血磨' },
    miko: { edge: -0.65, note: '他舉盾時不要丟紙垂；無我、三千大世界打很多下最有用；荒魂的火每跳都算' },
    fortuna: { edge: -0.2, way: 'far', note: '絲線全被拉走：他舉盾就停手；道破封他的長驅直入，繞著他走' },
    phantom: { edge: -0.6, note: '出手密，但是每一下超過 15 的部分都白費：用出手快的那幾種、滑到背後打；他蓄力的時候往旁邊滑，暴怒先滑開' },
    conductor: { edge: -0.05, note: '音波會被拉走；看到路徑就下台，他衝台子一下就拆一大塊' },
    goliath: { edge: -1, note: '一刀 15，揮完還要站一秒：不要跟他對砍，丟隊友、等別人打' },
    banshee: { edge: -0.25, note: '咒言會被拉到盾上：等他放下盾再掛蝴蝶；輓歌一直哭每跳都算' },
    happyrose: { edge: 0.7, note: '快感疊滿直接用 C 擊殺，不受上限；他的牢不可破會把層數清掉：等他用過再疊' },
    lindworm: { edge: -0.8, note: '毒液每跳都算：吐息一直噴；他蓄力就把身體橫著離開那條線' },
    hound: { edge: -1, note: '他舉盾就停火：砲彈、飛彈都會被拉過去。拉開、繞到他搆不到的地方，等他揮鐧再打' },
    lunarknight: { edge: -0.75, note: '貫穿是真實傷害，不受上限、也拉不走：他走得慢，從遠處瞄準了一槍解決；劍只有 15，不要跟他對砍' }
  };
  for (const id in VS) if (BOOK[id]) BOOK[id].vs.imperial = VS[id];
};

// 測試用角色（比正式角色強很多）遇到他：[誰占便宜, 怎麼打]
module.exports.RIVALS = { dflt: [-0.3, '一下再重也只有 15：舉著盾慢慢走過去，長驅直入把他掃到牆上；看到直接擊殺、真實傷害的招就先走開'] };
