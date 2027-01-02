'use strict';
/*
 * PIXEL ARENA V0.34.1 - 夢魘的打法資料：一個人遇到特別強的角色（測試用角色）
 *
 * 分級照使用者寫的「夢魘信息交流」需求第五節。這是戰術分級，和劇情實力無關；**Boss 模式完全不套用**（server/mind-rival.js 的 rival 一開始就擋掉）。
 * 靠外觀辨認：看到的是「他看起來是哪個角色」，穿著皮的皮行者騙得到。
 *
 * ---- 每個角色一筆 RIVALS.角色id = { … } ----
 *   tier    'strong' 較強：不單獨硬打，只拖延、只躲；被逼到死角才放手一搏
 *           'even'   一般：先拉開；「我克制他、關鍵技能都好了、他殘血或剛交大招」三樣都有才單獨動手，條件不成立就脫離
 *           'weak'   較弱：我相對克制他就直接上，不克制就保持距離消耗
 *           'lethal' 特別小心：碰到就會死，永遠隔著距離
 *           沒有寫在這裡的測試用角色一律算 'even'（OTHER）
 *   note    一句話的重點（給人看）
 *   big     哪幾招算他的「大招」（技能 kind），交出去之後 gap 秒內算「剛交大招」
 *   shun    這種時候絕對不接戰：(v) => true（v 是他現在的樣子，見 mind-link.js 的 viewOf）
 *   whiff   true = 拿近戰武器的人要等他揮出去（落空）才靠近
 *   near    不管怎樣都不走進幾 px 以內
 *   band    沒有遠程手段、又躲不掉的時候，保持在哪個距離斜著走
 *   finish  打得死他的那一下，要離他多遠才出手（做不到就先不殺）
 *   low     他的生命低於幾成要先退開：{ at 幾成, time 退幾秒 }
 *   duck    他突然冒出來（一陣子沒看到、一出現就在他搆得到的距離）的頭幾秒一定先閃
 *   shy     他的生命愈低、愈要多離他幾 px（剩 0 的時候）
 *   haste   牆擋不住、一抓就沒命的招：離開他的路線看得多重（平常 0.95），這時候掩護幾乎不算數。沒寫 = 照平常
 *   maul    true = 揮完要拔劍的巨劍（V0.50）：不走上面那一套，照 server/mind-maul.js 的節奏打
 *   avoid   場上哪些東西旁邊不要待：{ 'zone5' 祭壇…: [多離幾 px, 站在裡面每秒大概值多少] }
 *   sight   true = 他的招要看得到人才放得出來（躲在牆後面就安全）；false = 牆擋不住，要離得夠遠
 *   vs      每個正式角色對他的優劣：{ 角色id: [edge −1 ~ 1, 怎麼打] }。edge > 0 = 相對克制。
 *           是量出來的：一名夢魘單挑電腦操作的他，看打掉他幾成的命、活多久（node tools/bots.js rival nightmare all all）。
 *           「克制」是和其他角色比，不是打得贏
 *
 * 原文提到、但是遊戲裡還沒有的東西先跳過，做出來之後補在這裡：利刃的「國度」「算式」「非線性移動」。
 * 神父（V0.40 補上）只有「一個人遇到他」的部分；需求另外寫的「全上或全跑」要隊友配合，還沒做。
 * 要隊友配合的部分（呼叫、集合、分工、自由對戰找人合作）不在這裡：mind-rival.js 只留一個數人頭的接點 backing()。
 */
const RIVALS = {
  // ------------------------------------------------------------------ 較強
  brandmgr: {
    tier: 'strong', note: '保存神域三層的時候不接戰；巨錘落空的那一下才靠近。審判的預警出來就走開，金釘要看得到人才釘得到：一直待在牆後面',
    big: ['impale', 'crusade', 'sever', 'proclaim'], gap: 4, sight: true, whiff: true,
    shun: (v) => v.domain >= 3,
    vs: {
      banshee: [-0.4, '審判的範圍出來就走：黑蝶最遠 220 px，比金釘近；他衝過來先放白蝶拖慢'],
      vampire: [-0.5, '血流 210 px，他每一招都比我遠：打一下就躲'], wendigo: [-0.4, '盾擋不住金釘；飛戟趁他落地的時候丟'], lich: [-0.4, '窸窣、恐懼先放，趁他看不到、放不出招的時候走'],
      dullahan: [-0.5, '騎馬走得掉：不要回頭撞他'], succubus: [-0.5, '飛吻留到他衝過來才送'], marksman: [-0.6, '離他一整個畫面以上再瞄準'], skinwalker: [-0.6, '四足奔行拿來逃'],
      yulefiend: [-0.1, '驚惶讓他少打、多吃傷害：煙囪輪流鑽，陷阱放在他追過來的路上'], miko: [-0.4, '結界先關住他再走'], fortuna: [-0.3, '道破封他的金釘，撐不住就結盟十五秒'], conductor: [-0.6, '站在台上不會動，釘雨和砸地全吃：不要登台，跟著隊友走'], phantom: [-0.4, '審判、巨錘看到預警就橫著滑；環繞繞在他身上只吃一半，打完馬上滑走'], goliath: [-0.6, '跑不掉也追不到：待在牆後面，他的巨錘落空才舉劍']
    }
  },
  priest: {
    tier: 'strong', note: '免疫所有控制，牆和盾都擋不住：不要浪費控制技能，只能拉開距離。他走得不快，巨錘 70 px 以內才打得到；身上有兩根釘就先離開，永久刪除要離他 300 px 以上才會斷',
    big: ['judgment', 'torment', 'erase'], gap: 4, sight: false, haste: 2,
    vs: {
      banshee: [-0.5, '他不會混亂也不會暈，生蝶滿了只讓他多受一成傷害：專心疊死蝶，看到巨錘就橫著走'],
      vampire: [-0.5, '紅翼蝠王留著躲審判和巨錘，飛完就走'], wendigo: [-0.7, '盾擋不住他，走得又慢：不要被看到'], lich: [-0.3, '恐懼和變暗對他沒有用，空間巫術留著逃'], dullahan: [-0.2, '騎馬跑得掉，撞不動他，不要回頭'],
      succubus: [-0.5, '魅惑不到他，只剩躍起來能逃'], marksman: [-0.5, '瞄準要站著不動，他穿牆過來就是一錘'], skinwalker: [-0.3, '四足奔行拿來逃，恐懼嚇不走他'], yulefiend: [-0.4, '驚惶對他沒有用：煙囪放遠一點，鑽過去就走'],
      miko: [-0.4, '結界關不住他，束縛也沒有用；神樂清得掉身上的釘'], fortuna: [-0.5, '他不能結盟，道破也封不到：一直走'], conductor: [-0.7, '刪除連台子一起沒了，還可以活一次：離他遠一點再登台'], phantom: [-0.4, '他免疫控制、又穿牆：滑步拿來躲審判和巨錘，不要跟他換'], goliath: [-0.6, '控制不了他，走得又慢：巨錘落下的那一秒舉劍換一刀，不要站著等釘子']
    }
  },
  serpent: {
    tier: 'strong', note: '看到地上的影子就離開中心，不要走直線；巨尾無視牆壁，但是她要看得到人才砸得準',
    big: [], gap: 0, sight: false,
    vs: {
      banshee: [-0.1, '她走得慢：在 220 px 上掛蝶，影子出來就換方向'],
      vampire: [-0.5, '繞著掩體走，她砸完那一下再探頭打'], wendigo: [-0.4, '不要直直走過去：每一步都在影子裡'], lich: [-0.1, '一樣遠的地方她砸不準走動的人：窸窣讓她看不到，火和巨手放在她站的地方'],
      dullahan: [-0.4, '騎馬跑出影子綽綽有餘；貼到 40 px 以內她只能用踹的'], succubus: [-0.4, '飛吻打斷她抬手的那一下沒有用，尾巴照樣砸下來'], marksman: [-0.3, '隔著一整張地圖瞄她：她不知道我在哪'],
      skinwalker: [-0.5, '貼身她會把人踹到牆上'], yulefiend: [-0.2, '煙囪鑽得比影子快'], miko: [-0.4, '結界擋不住尾巴，只擋得住她走過來'], fortuna: [0, '絲線比尾巴慢不了多少：一直換方向走，線照打'], conductor: [-0.6, '尾巴一直砸在台子上：不要登台，邊走邊打'], phantom: [-0.2, '影子出來就橫著滑；貼到 40 px 以內她只剩踹'], goliath: [-0.3, '踹不動我，也踹不斷舉劍：貼上去換刀，影子落下來就停手走開']
    }
  },
  // ------------------------------------------------------------------ 一般
  carrion: {
    tier: 'even', note: '他穿牆、慢慢飄：祭壇立起來就離開那一圈，等食腐者散掉再打本體；即死年的鐘盤倒數完之前一定要走出去',
    big: ['rite', 'blight', 'doom'], gap: 6, sight: true,
    avoid: { zone5: [46, 22] },
    vs: {
      banshee: [-0.2, '他飄得過牆、血又厚：邊退邊掛蝶，不要站在屍體旁邊讓他回血'],
      vampire: [0.6, '血流比他的法術好打中：繞著他打，血宴疊起來就壓得過他'], wendigo: [0.1, '走得比他慢：飛戟等他站著蓄力再丟'], lich: [1, '他慢、身體大目標固定：三層咒印引爆幾輪就倒'],
      dullahan: [-0.4, '他一直退到牆裡面，追不到'], succubus: [0.3, '尾巴和飛吻都打得中：深淵放在他腳下'], marksman: [-0.2, '他穿牆，子彈穿不過去：在空曠的地方射'],
      skinwalker: [-0.5, '貼上去會吃滿凋零'], yulefiend: [0.1, '驚惶貼著他，陷阱放在屍體旁邊'], miko: [0.3, '清淨事祓清得掉風暴、祭壇的食腐者和身上的凋零'], fortuna: [0, '磨不死他，他也抓不到我'], conductor: [-0.3, '凋零上不了台上的人，風暴照樣拆台：離他兩個掩體再登台'], phantom: [0.2, '他慢、又飄得過牆：滑進去打兩下就滑出來，凋零疊了就等它掉'], goliath: [-0.4, '他會穿牆：等他走進劍下，風暴裡不要待']
    }
  },
  sovereign: {
    tier: 'even', note: '不留在血跡附近；生命低於三成退開三秒（他會抽身邊所有人的血）；蓄力三秒的招走出去就好',
    big: ['feed', 'cocoon', 'torrent', 'lash', 'pikes'], gap: 3, sight: true,
    low: { at: 0.32, time: 3 }, avoid: { stain: [14, 7] },
    vs: {
      banshee: [-0.4, '他兩秒飛一次：白蝶留著等他落地；蓄力的三秒是疊蝴蝶的時間'],
      vampire: [-0.4, '他回血比我快，不要換血'], wendigo: [-0.2, '盾擋得住矛和劍，擋不住撲擊'], lich: [-0.3, '恐懼先讓他放不出招，再走'], dullahan: [-0.5, '他打不動也撞不倒'], succubus: [-0.5, '他撲過來的時候飛吻來不及'],
      marksman: [-0.5, '他兩秒飛一次，站著瞄準就是送'], skinwalker: [-0.6, '爪子刮不動他'], yulefiend: [0.1, '驚惶讓他每一下少五點、又走不快：煙囪輪流鑽，等他撲空'], miko: [0.1, '結界關得住他，飛也飛不出來'], fortuna: [-0.4, '結盟十五秒，道破封他的撲擊'], conductor: [-0.6, '台上釘不住我，長鞭照樣打：他飛過來之前先下台'], phantom: [-0.4, '蓄力的時候環繞他，放出來之前滑走；血跡旁邊不要待'], goliath: [-0.5, '撲過來咬人的時候舉劍，被抓住那一刀照樣揮得出去']
    }
  },
  // V0.50：電腦不會選他，量的時候用固定腳本代替（tools/bots.js 的 scripted）。vs 的 edge 在這裡只給挑目標、說明用，什麼時候動手看他的劍
  paragon: {
    tier: 'even', maul: true, note: '不正面換血：騙他揮空，趁他拔劍的兩秒全部上去打，時間到就退。舉劍的時候躲到牆後、繞到背後或用位移，不要直直往後跑；控制留到他拔劍才放。三層以上全隊拉開等時間過去，拿盾的不要擋他',
    big: [], gap: 0, sight: true, whiff: true,
    vs: {
      banshee: [-0.2, '重甲擋不住法術，他又追不上：看到舉劍先出去，拔劍的兩秒把死蝶疊滿'],
      vampire: [0.4, '血流 210 px 他搆不到：一直退一直射，拔劍的時候換利爪抓一輪'], wendigo: [-0.2, '盾不要舉，擋得住也會被推去撞牆：他拔劍的時候戳兩下，飛戟留到那時候丟'], lich: [0.5, '卷軸 250 px 全部打得中：漩渦、巨手、恐懼都等他拔劍'], dullahan: [-0.4, '撞不動他，但拔劍的時候撞得暈：騎馬繞到背後，砍完就走'],
      succubus: [-0.4, '飛吻等他拔劍才送，躍起留著逃'], marksman: [-0.3, '離他一個畫面瞄準，他走近就換地方'], skinwalker: [-0.5, '爪子只有拔劍的兩秒抓得到，抓完就四足跑走'], yulefiend: [0, '煙囪放在他旁邊：他一揮完就鑽過去抽，舉劍再鑽走'], miko: [-0.2, '結界關不住他，但揮不到圈外：引他揮空再上，三千大世界等他拔劍才展開'],
      fortuna: [-0.1, '絲線每下都打得中：離他 170 px 一直退'], phantom: [-0.3, '看到舉劍就滑出去，拔劍再滑進來打；環繞只在拔劍的時候用'], goliath: [0, '他拔劍要兩秒，我舉劍只要九分：等他揮空再舉，不要跟他對砍'], conductor: [-0.4, '台子撐不過四刀：看到他走近就下台']
    }
  },
  // ------------------------------------------------------------------ 較弱
  wolf: {
    tier: 'weak', note: '暗黑強襲看得到人、220 px 以內就會閃到身後，一套 116：那一招還在就不要站在他看得到的地方。放完要等 18 秒',
    big: ['assault'], gap: 14, sight: true,
    vs: {
      banshee: [-0.4, '他不會被暈，只會混亂：白蝶拖慢之後一直退，不要讓他貼上來'],
      vampire: [-0.4, '等他強襲放完再出來磨'], wendigo: [0, '血夠厚撐得過一套強襲，盾對他沒有用：等他強襲放完再砍'], lich: [-0.3, '恐懼讓他三秒放不出招，趁那時候捶他'],
      dullahan: [-0.1, '他不會被暈，但是撞得開：撞完就騎馬走，不要停下來跟他換拳'], succubus: [-0.4, '魅惑對他有用：強襲放完才敢送'], marksman: [-0.4, '離他 230 px 以外、隔著牆瞄準'],
      skinwalker: [-0.4, '拳頭比爪子快'], yulefiend: [0.6, '驚惶讓拳頭少痛三成，血又夠厚：直接上，陷阱放在腳邊'], miko: [-0.1, '拳頭換得過，超速加強襲換不過：供奉攢著，等他兩招都放完再打一輪'], fortuna: [-0.2, '道破先封強襲'], conductor: [-0.6, '他一輪強襲打不動台上的人：看到他衝過來就留在台上，打完再下來'], phantom: [-0.1, '他不會被暈，但是會流血、會被拉：等他強襲放完再切進去'], goliath: [0, '踢不動我：等他強襲閃到身後，舉劍打不斷']
    }
  },
  // ------------------------------------------------------------------ 特別小心
  blade: {
    tier: 'lethal', note: '坍縮 0.45 秒就把圈裡的人直接弄死，牆也擋不住：最好離他 260 px 以上，或讓他看不到。用掉之後有六秒空檔。生命愈低愈要拉開，不衝上去收頭',
    big: ['collapse'], gap: 5, sight: false, near: 120, band: [150, 220], finish: 280, shy: 60, duck: 0.5, haste: 2.4,
    vs: {
      banshee: [-0.3, '坍縮碰到就倒：一直橫著走，掛完蝶就躲到牆後'],
      vampire: [-0.5, '紅翼蝠王留著躲坍縮；他坍縮用掉的六秒裡打一下'], wendigo: [-0.4, '飛戟 300 px 剛好收得掉'], lich: [-0.4, '卷軸 250 px，坍縮用掉才打；空間巫術留著躲'], dullahan: [-0.3, '騎著馬跑得出圈'], succubus: [-0.5, '躍起來的時候坍縮打不到'],
      marksman: [-0.1, '全地圖都打得到他：隔著牆收掉他最安全'], skinwalker: [-0.5, '爪子要貼到他身上才打得到，不要靠近'], yulefiend: [-0.3, '鑽煙囪剛好躲得掉坍縮'], miko: [-0.5, '離他遠一點，三千大世界開了他打不到我'], fortuna: [-0.3, '結盟之後他打不到我'], conductor: [-0.2, '坍縮打的是台子：在台上可以替隊友白吃一次坍縮'], phantom: [-0.3, '坍縮的圈一出現就滑：最近也要 120 px 以外，用掉的六秒裡才切進去'], goliath: [-0.6, '走不出圈：讓他看不到，不要讓他靠近 260 px']
    }
  }
};
// 沒有寫的測試用角色
const OTHER = { tier: 'even', note: '沒有資料的角色：先拉開看看', big: [], gap: 4, sight: true, vs: {} };

// V0.62：正式角色多了快樂玫瑰——每個測試用角色對她的那一句（還沒量過勝率）
{ const rose = require('./playbook-rose.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.happyrose) RIVALS[id].vs.happyrose = rose.slice(); }
// V0.63：林德蠕龍也是（還沒量過勝率）
{ const wyrm = require('./playbook-wyrm.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.lindworm) RIVALS[id].vs.lindworm = wyrm.slice(); }
// V0.64：正式角色多了獵犬——每個測試用角色對它的那一句（還沒量過勝率）
{ const hd = require('./playbook-hound.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.hound) RIVALS[id].vs.hound = hd.slice(); }
// V0.71：傷害控制
{ const dc = require('./playbook-minilove.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.damagecontrol) RIVALS[id].vs.damagecontrol = dc.slice(); }
// V0.68：如意
{ const ry = require('./playbook-ruyi.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.ruyi) RIVALS[id].vs.ruyi = ry.slice(); }
// V0.67：正式角色多了禁軍——每個測試用角色對他的那一句（還沒量過勝率）
{ const ig = require('./playbook-imperial.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.imperial) RIVALS[id].vs.imperial = ig.slice(); }
// V0.66：正式角色多了月面騎士——每個測試用角色對他的那一句（還沒量過勝率）
{ const ln = require('./playbook-lunar.js').RIVALS.dflt; for (const id in RIVALS) if (RIVALS[id].vs && !RIVALS[id].vs.lunarknight) RIVALS[id].vs.lunarknight = ln.slice(); }
module.exports = { RIVALS, OTHER, of: (c) => (c ? RIVALS[c.id] || (c.test && !c.npc ? OTHER : null) : null) };
