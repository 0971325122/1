'use strict';
/*
 * PIXEL ARENA V0.63 - 夢魘的打法資料：林德蠕龍
 *
 * 格式和欄位的說明都在 server/playbook.js 開頭。這個檔案除了牠自己的一份（BOOK.lindworm），也把「別的角色遇到牠怎麼打」補進每一份的 vs。
 * 牠沒有技能（沒有新的 kind）；前爪、尾掃、吐息怎麼出手，身體怎麼橫在路上、龍鱗碎了怎麼退，在 server/mind-wyrm.js。
 * edge 照夢魘互打的單挑勝率填：（牠贏的比例 − 對手贏的比例），node tools/bots.js duel nightmare nightmare lindworm/每個角色 100 11 量的（填之前的那一版；逾時不算誰贏）。
 *
 * reason（推理特色，這一版只有牠有；接點在 server/mind-reason.js 的 reasonOwn）：
 *   when(M, now)            這個角色自己的特別時機：回傳 { q 題目, who } 或 null
 *   clues(M, c, f, now, clue)  多看到的線索
 *   blind(M, c, f, now)     盲點：{ 線索代號: 打幾折 }
 */
module.exports = function install(BOOK) {
  BOOK.lindworm = {
    style: '手比誰都長（前爪 80、尾掃 120、吐息 160），但是走得最慢：不追人，讓人自己走進來。第三下尾掃朝背後，出手之後把頭轉開。有隊友就把身體橫在他前面的走道；龍鱗碎了、沒被纏住就退到掩體後等它長回來',
    // 一律走進前爪的距離（吐息只在走過去的路上用）。不往後退著打：身體留在走過的路上，往後退等於把身體送到他面前、頭卻搆不到他
    band: (M) => { const R = M.wyrmReach(); return [R * 0.3, R - 8]; },
    // 沒有技能，連段只有武器：走過去的路上先噴一口再換前爪；前爪、前爪、尾掃（第三下朝背後，怎麼出手在 mind-wyrm.js 的 wyrmSwing）
    combos: [
      { id: '吐了再抓', steps: ['w:venombreath', 'hit', 'w:wyrmclaw', 'hit'] },
      { id: '兩爪一尾', steps: ['hit', 'hit', 'hit'] }
    ],
    strong: () => 0,
    weak: () => 0,
    prefer: (M, f) => M.wyrmPrefer(f),
    hold: (M, f, now) => M.wyrmSwing(f, now), swingOnly: true,
    plan(M, f, pl, now) { M.wyrmPlan(f, pl, now); },
    reason: { when: (M, now) => M.wyrmOwnWhen(now), clues: (M, c, f, now, clue) => M.wyrmOwnClues(c, f, now, clue), blind: (M) => M.wyrmOwnBlind() },
    vs: {
      vampire: { edge: -0.6, note: '利爪貼上來比我快三倍：前爪打得到就打，尾掃把他推出去；夜宴在 210 px 外磨的時候不追，靠著牆等' },
      wendigo: { edge: -0.85, note: '盾擋得住爪子和吐息：等他揮戟、盾放下來的時候出手；尾掃推不動他（不屈）' },
      dullahan: { edge: 0.7, note: '撞不暈我，但是撞得開：他騎馬過來就先把尾掃留著，下馬的那一刻掃' },
      lich: { edge: -0.9, note: '混亂、變暗都沒用，咒印照樣疊、照樣炸：他瞬移走了不追，靠著牆等龍鱗長回來' },
      succubus: { edge: 0.9, note: '魅惑、香霧對我沒用：她只能用鞭子和暴食磨；走進 80 px 就抓，不追' },
      marksman: { edge: 0.9, note: '魔彈無視護甲，身體又長、很好瞄：躲到牆後，等他走過來找角度' },
      skinwalker: { edge: 0.9, note: '恐懼沒用，撲倒照樣有效：他貼上來就掃；皮太長，他穿不走' },
      yulefiend: { edge: 0.25, note: '驚惶、流血都沒用；盒子照樣會吞：身體很長，繞開地上的盒子' },
      miko: { edge: 0.3, note: '結界關得住我、三千大世界砍得到我，只是綁不住：她放招的時候退出圈，不要站著硬吃' },
      fortuna: { edge: -0.1, note: '道破沒有東西可以封；金線保得住她的隊友：先打沒被連著的人' },
      phantom: { edge: 0.25, note: '他比我快太多：不轉身追，等他進來；環繞的時候尾掃掃得到一整圈' },
      conductor: { edge: 0.1, note: '台上的人打不動、也不用怕我的吐息：守著路，等他下台' },
      goliath: { edge: -0.7, note: '大劍無視護甲、一刀就破龍鱗：不要站在他舉劍的正面，他揮完站著的那一秒才進去' },
      banshee: { edge: -0.55, note: '混亂、暈眩沒用，蝴蝶照樣停、照樣炸：十隻之前把她逼到牆角；她在 230 px 外就不追' },
      happyrose: { edge: -0.95, note: '快感照樣疊得上來，滿三層她的 C 是直接處決，鱗片擋不住：身上兩層就退出 130 px；笑聲穿牆，躲牆後沒用' },
      lindworm: { edge: 0, note: '一樣的東西：打尾巴那一頭，他的爪子搆不到；先把對方龍鱗打碎的人贏' }
    }
  };

  // 別的角色遇到牠
  const VS = {
    vampire: { edge: 0.6, note: '控制都沒用，流血也沒用：利爪貼著尾巴那一頭打，他轉過來就飛走；龍鱗碎了不要停手，10 秒沒挨打會全部長回來' },
    wendigo: { edge: 0.85, note: '舉盾擋得住爪子和吐息；毀滅之戟暈不了他，但是打得很痛：對著整條身體擲' },
    dullahan: { edge: -0.7, note: '衝撞暈不了他，但是撞得開：他擋路就撞開；連斬砍身體也算' },
    lich: { edge: 0.9, way: 'far', band: [176, 236], note: '窸窣、恐懼對他沒用，不要放；卷軸打身體也算，咒印照疊照炸。站在 170 px 外，他追不上' },
    succubus: { edge: -0.9, note: '飛吻、香霧魅惑不了他：只用傷害的招，暴食的渴望在 170 px 外磨' },
    marksman: { edge: -0.9, way: 'far', note: '身體很長，法陣隨便畫都打得到；魔彈無視護甲。不要讓他走進 160 px' },
    skinwalker: { edge: -0.9, note: '撕皮的恐懼沒用；撲倒有效。打尾巴那一頭，他轉身很慢' },
    yulefiend: { edge: -0.25, note: '樺樹枝的流血沒用、傷害照算；盒子吞得下他：放在他一定要走的路上' },
    miko: { edge: -0.3, note: '綁不住他，傷害照算：三千大世界照砍；結界可以把他關在外面' },
    fortuna: { edge: 0.1, way: 'far', band: [176, 240], note: '道破沒有東西可以封，不要對他放；絲線在 170 px 外打身體' },
    phantom: { edge: -0.25, note: '他轉身慢：滑到尾巴那一頭打；尾掃是第三下，數著他的爪子' },
    conductor: { edge: -0.1, way: 'far', band: [170, 180], note: '音波在 170 px 外打；叫隊友不要把控制丟在他身上，從兩邊一起打' },
    goliath: { edge: 0.7, note: '大劍無視護甲，一刀破龍鱗：正面走過去砍；他推不動重甲' },
    banshee: { edge: 0.55, way: 'far', band: [176, 222], note: '哭聲亂不了他，蝴蝶照樣停、照樣炸：站在 170 px 外掛蝶，他追不上' },
    happyrose: { edge: 0.95, note: '定身、緩速沒用，快感照樣疊：三層之後 C 直接處決，鱗片擋不住' }
  };
  for (const id in VS) if (BOOK[id]) BOOK[id].vs.lindworm = VS[id];
};

// 測試用角色（比正式角色強很多）遇到牠：[誰占便宜, 怎麼打]
module.exports.RIVALS = {
  dflt: [-0.5, '我走得比他慢，跑不掉也追不上：靠著牆等他過來，前爪和尾掃打得到就打，龍鱗碎了退到牆後']
};
