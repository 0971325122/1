'use strict';
/*
 * PIXEL ARENA V0.71 - 夢魘的打法資料：傷害控制
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭。除了她自己的一份（BOOK.damagecontrol），也把「別的角色遇到她怎麼打」補進每一份的 vs。
 * 什麼時候放 Q／E／V、站在哪裡，在 server/mind-minilove.js。edge 照夢魘互打的單挑量過（她贏的比例 − 對手贏的比例；node tools/bots.js duel nightmare nightmare damagecontrol/對手 100 7）。
 */
const N = (edge, note, way) => (way ? { edge, way, note } : { edge, note });
module.exports = function install(BOOK) {
  BOOK.damagecontrol = {
    style: '遠處丟匕首把流血疊到三層，走近了換消防斧；糾正和處決都好了就閃過去暈住、當場抓來劈。隊友殘血先用醫療包',
    band: () => null,
    combos: [
      { id: '糾正接處決', steps: ['rectify', 'purge', 'hit'] },
      { id: '處決補斧', steps: ['purge', 'hit', 'hit'] },
      { id: '糾正補斧', steps: ['rectify', 'hit', 'hit'] }
    ],
    strong: (v) => (v.cd('rectify') < 0.3 && v.cd('purge') < 0.3 ? 0.45 : 0),
    weak: (v) => (v.cd('rectify') > 3 && v.cd('purge') > 3 ? 0.5 : 0),
    prefer: (M, f) => (f.hpe <= 125 ? 0.2 : 0) + (f.arm.gun ? 0.12 : 0),
    plan(M, f, pl, now) { M.dcPlan(f, pl, now); },
    use: { rectify: (M, k, f, s, now) => M.dcZap(k, f, s, now), purge: (M, k, f, s, now) => M.dcPurge(k, f, s, now) },
    vs: {
      vampire: N(0.94, '血流打我只剩五成五；爪子照痛：他貼上來就處決，永恆血夜開了就走開'),
      wendigo: N(0.46, '盾擋得住匕首和斧頭，擋不住處決：貼著他抓；飛戟算遠程，少受四成五'),
      lich: N(0.94, '控制全部沒用，咒言也打折：閃過去處決', 'close'),
      dullahan: N(0.88, '撞得飛我、暈不了我：他下馬、連斬的時候用糾正打斷'),
      succubus: N(0.94, '魅惑、恐懼都沒用：直接走過去處決', 'close'),
      marksman: N(0.95, '火燒不到我、魔彈打折：貼上去處決', 'close'),
      skinwalker: N(0.95, '撕皮嚇不到我：他撲過來就抓住他'),
      yulefiend: N(0.9, '盒子抓得住我，炸不傷我；燈飾纏不住：照樣貼上去'),
      miko: N(0.68, '絲線、火都沒用；結界擋得住人：等結界沒了再閃過去'),
      fortuna: N(0.95, '絲線打折，混亂沒用；道破封得住一招', 'close'),
      phantom: N(0.42, '他會滑步和環繞：等他滑完再用糾正'),
      conductor: N(0.82, '音波打折；指揮台替他擋處決：先拆台再抓'),
      goliath: N(-0.54, '一刀很重、暈不了舉劍的他：揮完那一秒進去處決'),
      banshee: N(0.7, '咒言打折、暈不了我；蝴蝶照樣會疊：快點閃過去處決', 'close'),
      happyrose: N(-0.48, '混亂沒用，快感滿了她的 C 照樣殺我：滿兩層就先抓住她'),
      lindworm: N(-0.38, '電不暈牠、匕首被身體擋掉：繞到頭旁邊處決'),
      hound: N(0.95, '炸不傷、燒不到我，砲彈打折：走過去用斧頭拆', 'close'),
      lunarknight: N(0.1, '貫穿是真實傷害：他舉槍就用糾正打斷；盾擋斧頭，擋不住處決'),
      imperial: N(0.2, '每下最多 15：斧頭沒用；處決一下才 10，壓不到，就靠這一招'),
      ruyi: N(0.9, '電不暈也抓不住他：斧頭直接砍', 'close'),
      damagecontrol: N(0, '誰先抓到誰就贏：電不暈她，走進三十步內直接處決')
    }
  };
  // 別的角色遇到她：控制、爆炸、火都沒有用，射出去的打折；改用近戰、抓取、真實傷害。Q、E 都好了就站到 120 以外
  const VS = {
    vampire: N(-0.94, '血流只剩五成五：爪子貼著抓，血宴滿了開永恆血夜；她的糾正好了先站遠'),
    wendigo: N(-0.46, '啃食抓得住她，暈不了她；盾擋不住她的處決：不要站著舉盾'),
    lich: N(-0.94, '混亂、變暗拖不住她：用巨手和靈線的傷害，被貼上就瞬移', 'far'),
    dullahan: N(-0.88, '撞得飛她、暈不了她：撞開就走，斬首留到她的處決交掉'),
    succubus: N(-0.94, '魅惑、恐懼沒用：靠尾鞭和深淵的傷害磨，別讓她走到身邊', 'far'),
    marksman: N(-0.95, '火點不著她、子彈打折：用貫穿魔彈，離她一百二十步以上', 'far'),
    skinwalker: N(-0.95, '撕皮嚇不到她：從背後貼著抓，抓完就走'),
    yulefiend: N(-0.9, '盒子咬得住她（抓取算數），爆炸沒用：咬住了用樺樹枝抽'),
    miko: N(-0.68, '絲線綁不住她：無我和三千大世界的刀打得到，結界留著擋她走過來'),
    fortuna: N(-0.95, '道破封她的處決；絲線打折，離遠一點', 'far'),
    phantom: N(-0.42, '滑步留給她的糾正；近的那幾種武器都打得到她'),
    conductor: N(-0.82, '站在台上她處決不了我：台子的血看好，被貼上就換位置'),
    goliath: N(0.54, '一刀砍得飛她：她貼過來就舉劍，揮完那一秒最危險'),
    banshee: N(-0.7, '咒言打折、暈不住她：死蝶引爆照樣痛，離她遠一點', 'far'),
    happyrose: N(0.48, '混亂沒用，C 照樣殺得掉她：疊滿三層就放'),
    lindworm: N(0.38, '爪子和尾掃最有用；她電不暈我，但是抓得到頭'),
    hound: N(-0.95, '砲彈打折、炸不傷、燒不著：不要讓她靠近車，一直倒車拉開', 'far'),
    lunarknight: N(-0.1, '貫穿是真實傷害，一槍就倒：離她遠一點再舉槍，被電就斷了'),
    imperial: N(-0.2, '她的斧頭每下只有 15，處決一下 10、重甲幾乎擋不了：看她的電擊好了就別站在她旁邊'),
    ruyi: N(-0.9, '她電不暈也抓不住我，斧頭照樣痛：躲在隊友後面')
  };
  for (const id in VS) if (BOOK[id]) BOOK[id].vs.damagecontrol = VS[id];
};
// 測試用角色（比正式角色強很多）遇到她：[誰占便宜, 怎麼打]
module.exports.RIVALS = { dflt: [-0.3, '控制、爆炸、火都沒有用，射出去的東西也打折：貼上去用近戰打，她的電擊和處決好了就先讓開'] };
