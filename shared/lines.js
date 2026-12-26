/*
 * PIXEL ARENA V0.35 - 隊友之間說的話：有哪幾種、怎麼寫
 *
 * 這個檔案只有「文字」和每一種話的基本資料（多急、多久過期、小地圖上畫什麼），伺服器和瀏覽器都載入。
 * 什麼時候說、聽到之後怎麼做在 server/mind-talk.js；怎麼送、誰聽得到在 server/radio.js；畫面在 public/js/comms.js。
 *
 * ---- 新增一種話要補什麼 ----
 *   1. KINDS 最後面加一筆（代號就是陣列的位置，只能往後加；送出去的只有代號，不送文字）：
 *        id     程式裡用的名字        saw / guess  看到的／猜的怎麼寫（猜的要有「好像」；不會是猜的就不用寫 guess）
 *        u      多急 1 ~ 5：每個人一段時間只能說一句，同時想說好幾句的時候急的先說
 *        life   幾秒之後就不算數      mark         小地圖上畫什麼（MARKS 裡的名字；沒有 = 不畫）
 *      每一句（連同後面的原因）最多 MAX 個字，標點也算；自動測試會數。
 *   2. server/mind-talk.js：SAY 加「什麼時候說」、HEAR 加「聽到之後怎麼做」。沒有 HEAR 的話只會顯示，不會影響別人的判斷。
 *   3. 小地圖上要新的圖：MARKS 加一個名字，public/js/comms.js 的 GLYPH 補上圖案。
 * ---- 新增一個角色要補什麼 ----
 *   這裡不用補。之後要讓某個角色有自己的說法，寫在 VOICE（見最下面），沒寫的句子照中性的說。
 */
(function (root) {
  'use strict';
  const MAX = 10;                       // 一句最多幾個字
  const GAP = 3;                        // 每個人幾秒最多顯示一句
  const HOLD = 2.4;                     // 頭上的短句停幾秒
  const MARKS = ['', 'foe', 'maybe', 'help', 'focus', 'ult', 'back', 'rear', 'mate'];

  const KINDS = [null,
    { id: 'spot', saw: '發現敵人', guess: '好像有敵人', u: 2, life: 4, mark: 'foe' },
    { id: 'help', saw: '需要支援', u: 5, life: 4, mark: 'help' },
    { id: 'focus', saw: '集火他', guess: '好像該集火他', u: 3, life: 5, mark: 'focus' },
    { id: 'ult', saw: '我要開大', u: 3, life: 2.5, mark: 'ult' },
    { id: 'ready', saw: '技能好了', u: 1, life: 4 },
    { id: 'spent', saw: '他的招交掉了', guess: '他的招好像交了', u: 2, life: 6 },
    { id: 'back', saw: '撤退', guess: '好像該撤退', u: 5, life: 3, mark: 'back' },
    { id: 'rear', saw: '我斷後', u: 4, life: 3.5, mark: 'rear' },
    { id: 'go', saw: '你先走', u: 4, life: 3 },
    { id: 'ok', saw: '收到', u: 1, life: 2 },
    { id: 'no', saw: '做不到', u: 1, life: 2 }
  ];
  const CODE = {}; KINDS.forEach((k, i) => { if (k) { k.code = i; CODE[k.id] = i; } });

  // 「做不到」的原因。代號只能往後加
  const WHY = [null, '血太少', '太遠了', '被纏住', '招還沒好', '背著禮物', '有人去了', '打不贏', '還能打', '在救人', '先殺這個', '看不到他', '先顧禮物'];
  const WHY_ID = ['', 'hp', 'far', 'busy', 'cd', 'gift', 'taken', 'lose', 'fine', 'save', 'better', 'blind', 'goal'];
  const WHY_CODE = {}; WHY_ID.forEach((k, i) => { if (k) WHY_CODE[k] = i; });

  /*
   * 角色自己的說法（這一批先空著，全部用上面的中性短句）。之後寫法：
   *   VOICE.vampire = { spot: { saw: '…', guess: '好像…' }, no: { saw: '…' } }
   * 只換文字，種類、急不急、什麼時候說都不變；一樣最多 MAX 個字。
   */
  const VOICE = {};

  // 一句話的文字。k 種類代號、sure 看到的（不是猜的）、why 原因代號、who 說話的人的角色 id（可省略）
  function text(k, sure, why, who) {
    const K = KINDS[k]; if (!K) return '';
    const V = (who && VOICE[who] && VOICE[who][K.id]) || K; let s = sure ? V.saw : V.guess;
    if (!s) s = sure ? K.saw : (K.guess || '好像' + K.saw);
    if (why && WHY[why]) s += '，' + WHY[why];
    return s;
  }

  /*
   * 思維鏈的用詞（單機加 &test 的思維顯示用）。大腦只記代號和數字，這裡才變成文字；記錄的格式見 server/mind-chain.js。
   * 每一項是 [代號, 數字或編號…]，n(編號) = 那個人的名字、k(編號, uid) = 他那一招的名字。
   */
  const PLAN = {
    roam: '到處找人', press: '開打', poke: '邊拉邊打', retreat: '先退開', wait: '先等一下', kite: '拉開距離', bait: '騙他先出招', farm: '先疊血宴', combo: '接著放完連段',
    last: '跑不掉了，能換多少換多少', evade: '躲開他', deny: '跑遠一點，不讓他得利', cut: '截住要跑的人', feint: '假裝要退', break: '打破結界', lure: '引他踩陷阱', ride: '騎馬去撞他', finish: '收尾', escort: '跟著隊友', hunt: '去有動靜的地方',
    loot: '去拿補給', gift: '去拿禮物', carry: '把禮物背回家', deliver: '送禮物', aid: '去幫隊友', gather: '跟隊友會合', cover: '斷後，讓隊友先走', join: '去隊友說的地方', sneak: '偷偷靠近', scout: '到處找人', swap: '換打別人'
  };
  const TRIG = {
    first: '剛遇到他', target: '換了對手', hurt: '我掉了不少血', foehp: '他掉了不少血', joined: '又來了一個敵人', gone: '有敵人離開了', mateup: '隊友到了', matedown: '隊友倒了或走了', cast: '他交了一招', recast: '他的招應該回來了',
    ready: '我的招好了', mail: '聽到隊友的話', lost: '看不到他了', stale: '打了一陣子沒有進展', time: '隔一段時間再看一次', goal: '模式的目標變了', flip: '之前說好的條件到了', clear: '附近沒有敵人了', spawn: '剛出場', swap: '有別的事更該做', chance: '他突然動不了', edge: '優劣變了'
  };
  const SEE = {
    foe: (a, n) => `${n(a[1])}，距離 ${a[2]}，血剩 ${a[3]}%`, foes: (a) => `附近有 ${a[1]} 個敵人`, mates: (a) => `旁邊有 ${a[1]} 個隊友`, me: (a) => `自己血剩 ${a[1]}%`, cast: (a, n, k) => `${a[3]} 秒前他放了「${k(a[1], a[2])}」`,
    mine: (a, n, k) => `自己的「${k(a[1], a[2])}」好了`, carry: (a) => `身上背著 ${a[1]} 個禮物`, told: (a, n) => `${n(a[1])}說：${text(a[2], a[3], a[4])}`, still: (a) => `他有 ${a[1]} 秒動不了`, clear: () => '附近看不到敵人', lead: (a) => `現在比分 ${a[1]}：${a[2]}`, revive: (a) => `全隊還剩 ${a[1]} 次復活`
  };
  const THINK = {
    adv: (a) => { const up = a[1] >= 1, v = up ? a[1] : a[2]; return '正面打，' + (up ? '我' : '他') + (v >= 10 ? '掉不到一成血，' + (up ? '他' : '我') + '就倒了' : '每掉一成血，' + (up ? '他' : '我') + '掉 ' + v + ' 成'); }, kill: (a) => `三秒內殺得掉的機會約 ${a[1]}%`, ready: (a, n, k) => `他的「${k(a[1], a[2])}」應該好了`, unseen: () => '還沒看過他出招，先當作都好了', come: () => '他正朝我來', run: () => '他想跑',
    third: (a) => `旁邊有 ${a[1]} 個人可能來撿便宜`, fix: (a) => (a[1] > 1 ? '跟他交過手：他比帳面上好打' : '跟他交過手：他比帳面上難打'), side: (a) => `算進隊友，大約 ${a[1]} 打 ${a[2]}`, come2: (a, n) => `${n(a[1])}大約 ${a[2]} 秒後會到`, heard: () => '那邊好像有人', mem: (a, n) => `${n(a[1])}剛才往那邊去了`, nothing: () => '沒有線索'
  };
  const FOR = {
    kill: '殺得掉', hp: '血太少', more: '我們人多', less: '他們人多', third: '旁邊有人等著撿便宜', nocd: '我的招還沒好', cd: '我的招好了', open: '他的招剛交掉', dead: '倒下要等很久', last: '復活次數快用完了', ahead: '快結束了，現在領先', behind: '快結束了，落後要拚', gift: '倒下禮物會掉光', goal: '這是現在的目標', off: '殺他不加分', exit: '留得住退路',
    mate: '隊友需要我', told: '隊友說的', maybe: '隊友也只是猜的', called: '我叫大家一起退', fix: '照上次跟他打的結果', soon: '隊友快到了', alone: '一個人打不贏', sure: '人到齊再打比較穩', still: '他現在動不了', strong: '他現在正強', fed: '死給他會讓他變強', near: '離得近', close: '差不多，選有退路的', keep: '沒有新情況，照原本的', far: '太遠', safe: '打不到我', slow: '傷害不高', job: '講好由我來', carrier: '他背著禮物', gone: '看不到人', noexit: '跑不掉了', key: '他的關鍵招還沒交', wall: '現在打不動他', plan: '這個角色適合這樣打', trap: '陷阱就在旁邊', ring: '結界擋在中間', unarmed: '武器不在手上', chain: '連段還沒放完', shy: '他不肯過來', guise: '他以為我是別人', feast: '血宴還沒滿', clue: '有線索可以追', pack: '一起走才不會落單', full: '不缺東西', scout: '沒有別的線索'
  };
  const FLIP = {
    hp: (a) => `自己的血掉到 ${a[1]}% 以下`, castback: (a, n, k) => `他的「${k(a[1], a[2])}」回來（約 ${a[3]} 秒後）`, join: () => '再多一個敵人', matedown: () => '隊友倒下或離開', mateup: () => '隊友到了', lost: () => '看不到他', stale: (a) => `${a[1]} 秒沒有進展`, foehp: (a) => `他的血掉到 ${a[1]}% 以下`, see: () => '看到敵人', mail: () => '隊友有新的消息', ready: (a, n, k) => `自己的「${k(a[1], a[2])}」好了`, done: () => '東西拿到了'
  };
  const AFTER = { killed: '打倒他了', died: '被他打倒了', better: '比預想的順利', same: '和預想的差不多', worse: '比預想的吃虧', left: '還沒分出高下就分開了', none: '沒有打起來', done: '做到了', met: '半路遇到敵人', next: '改做別的事', on: '繼續做同一件事', fell: '半路被打倒了' };

  const LINES = { MAX, GAP, HOLD, MARKS, KINDS, CODE, WHY, WHY_ID, WHY_CODE, VOICE, text, PLAN, TRIG, SEE, THINK, FOR, FLIP, AFTER };
  if (typeof module !== 'undefined' && module.exports) module.exports = LINES;
  else (root.PA || (root.PA = {})).LINES = LINES;
})(typeof window !== 'undefined' ? window : this);
