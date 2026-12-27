/*
 * PIXEL ARENA V0.35 - 隊友之間說的話：有哪幾種、怎麼寫
 *
 * 這個檔案只有「文字」和每一種話的基本資料（多急、多久過期、小地圖上畫什麼），伺服器和瀏覽器都載入。
 * 什麼時候說、聽到之後怎麼做在 server/mind-talk.js；怎麼送、誰聽得到在 server/radio.js；畫面在 public/js/comms.js。
 *
 * ---- 新增一種話要補什麼 ----
 *   1. KINDS 最後面加一筆（代號就是陣列的位置，只能往後加；送出去的只有代號，不送文字）：
 *        id     程式裡用的名字        saw / guess  看到的／猜的怎麼寫（猜的要有「好像」；不會是猜的就不用寫 guess）
 *        num    有這一欄 = 這句話會帶一個數字：(數字, 是不是看到的) => 整句話（剩幾發、幾秒後好、哪一套戰術）
 *        chain  true = 接著同一個人的上一句說下去（倒數、停），不受「幾秒最多一句」限制，畫面上換掉同一個短句的字
 *        now    true = 不用排隊、馬上顯示（V0.42：真人說的話有自己的限制，在 server/orders.js；回覆指令的人都要看得到）
 *        man    真人的標記和情報（V0.42）      cmd  隊長的指令      re  回覆指令      pub  自由混戰的公開短句（只有這一種在混戰裡說得出去）
 *        aim    要指著一個人才說得出口：'foe' 敵人、'mate' 隊友；at: true = 說的是那個地方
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
  const MARKS = ['', 'foe', 'maybe', 'help', 'focus', 'ult', 'back', 'rear', 'mate', 'warn', 'play', 'eye', 'flag', 'care', 'trap', 'post'];
  const STAY = 4;                       // 真人的標記留幾秒（V0.42）

  // 女妖罵隊友（V0.51；使用者寫的三句，沒有髒話）：0 他血很少、1 他一個人衝進人堆、2 他倒下了
  const JEER = ['我先替你哭吧', '你的輓歌寫好了', '連死都死得難看'];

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
    { id: 'no', saw: '做不到', u: 1, life: 2 },
    // ---- V0.38 特殊呼叫：敵方角色（什麼時候說、聽到之後怎麼做在 server/mind-call.js）----
    { id: 'grown', saw: '別單獨打他', guess: '好像別單獨打他', u: 4, life: 5, mark: 'warn' },
    { id: 'eating', saw: '他在吃，現在打', guess: '他好像在吃', u: 5, life: 2.5, mark: 'focus' },
    { id: 'brim', saw: '血快滿了', guess: '血好像快滿了', u: 4, life: 5, mark: 'warn' },
    { id: 'marked', saw: '我三層了', u: 4, life: 4, mark: 'help' },
    { id: 'horse', saw: '馬來了，散開', u: 5, life: 3, mark: 'warn' },
    { id: 'changed', saw: '她變了', guess: '她好像變了', u: 4, life: 5, mark: 'warn' },
    { id: 'lover', saw: '我是愛人', num: (n) => '我是愛人，剩' + n + '發', u: 3, life: 5, mark: 'help' },
    { id: 'dry', saw: '他不敢開了', guess: '他好像不敢開了', u: 4, life: 5, mark: 'focus' },
    { id: 'silent', saw: '你走路沒聲音', guess: '他好像是皮行者', u: 4, life: 5, mark: 'warn' },
    { id: 'flues', saw: '離煙囪遠點', u: 5, life: 5, mark: 'warn' },
    { id: 'ara', saw: '注意腳下', u: 3, life: 4, mark: 'warn' },
    { id: 'world', saw: '別進去，等她收招', u: 5, life: 5, mark: 'warn' },
    { id: 'seer', saw: '先殺後面那個', u: 3, life: 5, mark: 'focus' },
    // ---- 自己人 ----
    { id: 'askcc', saw: '誰有控制', u: 1, life: 3 },
    { id: 'havecc', saw: '我有', num: (n) => (n > 0 ? n + '秒後好' : '我有'), u: 1, life: 4 },
    { id: 'nocc', saw: '沒了', u: 1, life: 3 },
    { id: 'mine', saw: '讓我收', u: 4, life: 3, mark: 'focus' },
    { id: 'trade', saw: '值得換', u: 5, life: 3, mark: 'focus' },
    { id: 'leave', saw: '不用救我', u: 5, life: 4 },
    { id: 'tieme', saw: '給我連結', u: 3, life: 5 },
    { id: 'seal', saw: '等我封', u: 4, life: 3, mark: 'play' },
    // ---- 模式 ----
    { id: 'bigmove', saw: '大招要來了', u: 5, life: 3, mark: 'warn' },
    { id: 'rescue', saw: '我去救，幫我擋', u: 5, life: 4, mark: 'help' },
    { id: 'onelife', saw: '剩一次復活', u: 5, life: 5 },
    { id: 'breach', saw: '後面破了', u: 5, life: 4, mark: 'warn' },
    { id: 'gate', saw: '我守門', u: 3, life: 6, mark: 'rear' },
    { id: 'full', saw: '我背滿了，護送', u: 4, life: 5, mark: 'help' },
    // ---- 戰術（server/mind-play.js；有哪幾套在下面的 PLAYS）----
    { id: 'play', saw: '戰術', num: (n) => (PLAYS[n] && PLAYS[n].say) || '戰術：' + (PLAYS[n] ? PLAYS[n].name : ''), u: 4, life: 4, mark: 'play' },
    { id: 'can', saw: '可以', num: (n) => (n > 0 ? '差' + n + '秒' : '可以'), u: 3, life: 3 },
    { id: 'count', saw: '三、二、一', num: (n) => (n ? '三、二、一' : '好，開始'), u: 5, life: 2.5, chain: true },
    { id: 'halt', saw: '停', u: 5, life: 2, chain: true },
    { id: 'yours', saw: '聽你的', u: 3, life: 2 },
    { id: 'scatter', saw: '散開', u: 5, life: 2.5, mark: 'warn' },
    // ---- V0.42 真人說的話：標記（短按中鍵）、情報輪盤（長按）。伺服器怎麼檢查在 server/orders.js，夢魘怎麼解讀在 server/mind-order.js ----
    { id: 'look', saw: '注意他', u: 4, life: STAY, mark: 'eye', man: true, now: true, aim: 'foe' },
    { id: 'going', saw: '想去這裡', u: 3, life: STAY, mark: 'flag', man: true, now: true, at: true },
    { id: 'care', saw: '照顧他', u: 4, life: STAY, mark: 'care', man: true, now: true, aim: 'mate' },
    { id: 'trap', saw: '小心', u: 4, life: STAY, mark: 'trap', man: true, now: true, at: true },
    { id: 'sweep', saw: '先清掉這個', u: 4, life: STAY, mark: 'eye', man: true, now: true, aim: 'foe' },
    { id: 'here', saw: '這裡有人', u: 4, life: STAY, mark: 'eye', man: true, now: true, at: true },
    { id: 'aidme', saw: '幫我', u: 5, life: STAY, mark: 'help', man: true, now: true },
    { id: 'charge', saw: '我要上了', u: 4, life: STAY, mark: 'flag', man: true, now: true },
    { id: 'leaving', saw: '我要退了', u: 4, life: STAY, mark: 'back', man: true, now: true },
    { id: 'myult', saw: '我的大招好了', u: 3, life: STAY, mark: 'ult', man: true, now: true },
    { id: 'upto', saw: '不知道，交給你們', u: 3, life: 3, man: true, now: true },
    { id: 'boom', saw: '他要放大招了', u: 5, life: 3, mark: 'warn', man: true, now: true },
    // ---- 隊長的指令（戰術用上面的 play，帶著 to、cmd 也算）----
    { id: 'follow', saw: '跟我', u: 5, life: STAY, mark: 'flag', cmd: true, now: true },
    { id: 'hold', saw: '守這裡', u: 5, life: STAY, mark: 'post', cmd: true, now: true, at: true },
    { id: 'strike', saw: '集火他', u: 5, life: STAY, mark: 'focus', cmd: true, now: true, aim: 'foe' },
    { id: 'fall', saw: '撤退', u: 5, life: STAY, mark: 'back', cmd: true, now: true },
    { id: 'spread', saw: '散開', u: 5, life: 3, mark: 'warn', cmd: true, now: true },
    { id: 'free', saw: '自由行動', u: 5, life: 2.5, cmd: true, now: true },
    // ---- 回覆指令 ----
    { id: 'aye', saw: '收到', u: 3, life: 2, re: true, now: true },
    { id: 'late', saw: '差幾秒', num: (n) => (n > 0 ? '差' + n + '秒' : '差幾秒'), u: 3, life: 2, re: true, now: true },
    { id: 'cant', saw: '做不到', u: 3, life: 3, re: true, now: true },
    { id: 'okay', saw: '好', u: 2, life: 2, re: true, now: true },
    // ---- 自由混戰的公開短句（server/mind-pub.js）：看得到說話的人才看得到，沒有約束力 ----
    { id: 'gang', saw: '先打他', u: 4, life: STAY, mark: 'eye', pub: true, now: true, aim: 'foe' },
    { id: 'with', saw: '一起？', u: 3, life: 3, pub: true, now: true },
    { id: 'yes', saw: '好', u: 3, life: 3, pub: true, now: true },
    { id: 'nope', saw: '不要', u: 3, life: 3, pub: true, now: true },
    { id: 'truce', saw: '停火', u: 4, life: 3, pub: true, now: true },
    { id: 'behind', saw: '後面有人', u: 4, life: 3, pub: true, now: true },
    { id: 'keepoff', saw: '別過來', u: 4, life: 3, pub: true, now: true },
    { id: 'thanks', saw: '謝了', u: 2, life: 3, pub: true, now: true },
    // ---- V0.43 魅影：看到他的面具碎了（移速、攻速變快）----
    { id: 'quick', saw: '他變快了', guess: '他好像變快了', u: 4, life: 4, mark: 'warn' },
    // ---- V0.45 歌利亞：請隊友讓我丟出去、控場的人把敵人留在他劍下、敵方的歌利亞開大 ----
    { id: 'toss', saw: '我丟你過去', u: 4, life: 3, mark: 'flag' },
    { id: 'pinned', saw: '幫你按住了', u: 5, life: 2.5, mark: 'focus' },
    { id: 'champ', saw: '他開大劍，散開', guess: '他好像開大劍了', u: 5, life: 4, mark: 'warn' },
    // ---- V0.47 樂團指揮（什麼時候說、聽到之後怎麼做在 server/mind-band.js）：登台、守台、急板、沒有對上拍子、從頭再奏、下台、叫大家別管他；敵方的指揮台 ----
    { id: 'places', saw: '守著指揮台', u: 4, life: 5, mark: 'post' },
    { id: 'stagehand', saw: '我守指揮台', u: 3, life: 4, mark: 'post' },
    { id: 'forte', saw: '趁現在上', u: 5, life: 4, mark: 'play' },
    { id: 'offbeat', saw: '沒對上拍子', u: 1, life: 3 },
    { id: 'capo', saw: '全部重來', u: 5, life: 3, mark: 'back' },
    { id: 'curtain', saw: '我下台了', u: 4, life: 3 },
    { id: 'forsake', saw: '別管我，先走', u: 5, life: 4, mark: 'back' },
    { id: 'smash', saw: '先拆台', u: 5, life: 5, mark: 'focus' },
    // ---- V0.49 定位與分工（server/mind-role.js）：接手站前面、有人繞到後排旁邊 ----
    { id: 'front', saw: '我頂前面', u: 4, life: 3, mark: 'rear' },
    { id: 'sneak', saw: '後面有人', u: 5, life: 3, mark: 'warn' },
    // ---- V0.49 識破（server/mind-foil.js）：一個人單獨露面、正面只剩坦克、歌利亞抓起了人、被融合之線串住 ----
    { id: 'fishy', saw: '他在釣魚', guess: '好像在釣魚', u: 4, life: 4, mark: 'eye' },
    { id: 'core', saw: '要挖後排，靠攏', guess: '好像要挖後排', u: 5, life: 4, mark: 'warn' },
    { id: 'lob', saw: '他要丟人過來', u: 5, life: 2, mark: 'warn' },
    { id: 'strung', saw: '被串住，分開', u: 5, life: 3, mark: 'warn' },
    // ---- V0.50 歌利亞勇士：劍砍進地裡拔不出來、越戰越勇三層以上 ----
    { id: 'wedged', saw: '他在拔劍，現在打', guess: '他好像在拔劍', u: 5, life: 2, mark: 'focus' },
    { id: 'rage', saw: '他殺紅眼了，拉開', guess: '他好像殺紅眼了', u: 5, life: 5, mark: 'warn' },
    // ---- V0.51 女妖（server/mind-moth.js）：身上停了死蝶的人叫大家離遠一點、敵方的女妖開始哭、快滿的敵人；女妖罵隊友 ----
    { id: 'swarm', saw: '我有死蝶，離遠點', u: 4, life: 3, mark: 'warn' },
    { id: 'hush', saw: '她要哭了，打斷她', guess: '她好像要哭了', u: 5, life: 2, mark: 'focus' },
    { id: 'ripe', saw: '他快滿了', u: 3, life: 4, mark: 'focus' },
    { id: 'jeer', saw: '我先替你哭吧', num: (n) => JEER[n] || JEER[0], u: 1, life: 3 }
  ];
  /*
   * 輪盤（V0.42）：每一頁有哪幾句，照順時針排，第一個在正上方。隊長的指令頁後面會再接上「現在用得出來的戰術」（最多 TACTS 個，代號由伺服器給）。
   * boss = Boss 模式的情報頁（第一句換掉）；pub = 自由混戰
   */
  const WHEEL = {
    info: ['here', 'aidme', 'charge', 'leaving', 'myult', 'upto'], boss: ['boom', 'aidme', 'charge', 'leaving', 'myult', 'upto'],
    cmd: ['follow', 'hold', 'strike', 'fall', 'spread', 'free'], pub: ['gang', 'with', 'yes', 'nope', 'truce', 'behind', 'keepoff', 'thanks']
  };
  const TACTS = 2;
  // 說不出去的原因（server/orders.js 回的代號 → 畫面上的提示）
  const DENY = {
    fast: '說太快了', quiet: '說太多了，先停一下', dead: '倒下的時候不能說話', wait: '還沒開打', unseen: '你現在看不到他', out: '那裡不在地圖上', foe: '那不是敵人', mate: '那不是隊友', target: '先指著一個人', nocap: '只有隊長能下指令', taken: '已經有隊長了',
    human: '只能交給真人隊友', gone: '這套戰術現在用不出來了', none: '現在沒有要回的事', alone: '沒有隊友', mode: '這個模式不能這樣說'
  };
  // 戰術的名稱。代號就是陣列的位置，只能往後加；怎麼打寫在 server/playbook-plays.js
  const PLAYS = [null,
    { id: 'fake', name: '假跑' }, { id: 'pinch', name: '夾' }, { id: 'bait', name: '釣魚' }, { id: 'swap', name: '換班' }, { id: 'draw', name: '騙招' }, { id: 'stay', name: '賣我' }, { id: 'scatter', name: '散' },
    { id: 'lock', name: '關門' }, { id: 'twice', name: '兩次大世界' }, { id: 'ram', name: '撞進去' }, { id: 'ceiling', name: '天花板' }, { id: 'wall', name: '城牆' }, { id: 'feast', name: '開飯' }, { id: 'finale', name: '謝幕' }, { id: 'inside', name: '自己人' }, { id: 'dark', name: '關燈' }, { id: 'look', name: '看這邊' }, { id: 'solo', name: '獨舞' },
    // V0.49：看定位的八套、依模式的三套（server/playbook-squad.js）
    { id: 'dig', name: '挖心' }, { id: 'turn', name: '轉火' }, { id: 'cross', name: '十字' }, { id: 'block', name: '封路' }, { id: 'net', name: '收網' }, { id: 'decoy', name: '引開' }, { id: 'starve', name: '餓他' }, { id: 'allin', name: '梭哈' }, { id: 'empty', name: '搬空' }, { id: 'grind', name: '絞肉機' }, { id: 'shift', name: '輪班' },
    // V0.49：角色組合的十套（server/playbook-combo.js）。say = 喊的時候不說「戰術：名稱」，改說這一句
    { id: 'cannon', name: '砲彈' }, { id: 'cell', name: '死牢' }, { id: 'verdict', name: '重判' }, { id: 'rouse', name: '甦醒' }, { id: 'domino', name: '骨牌' }, { id: 'courier', name: '快遞' }, { id: 'herd', name: '趕羊' }, { id: 'bath', name: '血池' }, { id: 'tempo', name: '聽拍子' }, { id: 'encore', name: '重來', say: '放手打，我拉你們' }
  ];
  // 建議給真人的戰術：分到這個位置的人要做什麼（V0.42；只有不用特定技能的位置會分給真人。沒有寫的 = 照平常打）
  const JOB = {
    fake: { a: '一起往後跑', b: '一起往後跑', c: '一起往後跑' }, pinch: { a: '從正面拖住他', b: '繞到他旁邊', c: '繞到他旁邊' }, bait: { a: '露面引他過來', b: '先躲起來', c: '先躲起來' }, swap: { a: '退下來', b: '換你上前' },
    draw: { a: '引他先出招', b: '先等一下', c: '先等一下' }, stay: { a: '留下來擋', b: '先走', c: '先走' }, lock: { b: '進結界打他', c: '進結界打他' }, wall: { a: '舉盾走前面', b: '躲在他後面打', c: '躲在他後面打' }, feast: { a: '收掉他', b: '停手留給他' }, inside: { b: '從反方向上', c: '從反方向上' }, dark: { b: '貼上去', c: '貼上去' }, look: { b: '一起打他', c: '一起打他' }, solo: { a: '親手收掉他', b: '控制他，留給他收' },
    dig: { a: '正面拖住他們', b: '繞過去打他', c: '繞過去打他' }, turn: { a: '改打他', b: '改打他', c: '改打他' }, cross: { a: '在這一邊打', b: '到另一邊打' }, block: { b: '從正面壓上', c: '從正面壓上' }, net: { a: '一起往前推', b: '一起往前推', c: '一起往前推' }, decoy: { b: '打後面的人', c: '打後面的人' },
    starve: { a: '先退，別給他收', b: '擋住他' }, allin: { c: '大招全放' }, empty: { a: '去搬禮物', b: '拖住他們', c: '拖住他們' }, grind: { a: '堵住這裡', b: '站在後面打', c: '站在後面打' }, shift: { a: '退下去回血', b: '換你吸引他' },
    cannon: { b: '讓他丟你過去', c: '從正面一起上' }, cell: { b: '進結界砍他', c: '進結界打他' }, verdict: { b: '現在砍他', c: '一起打他' }, rouse: { a: '勇士完再開一次' }, domino: { a: '先把他們串住', b: '打這一個就好', c: '打這一個就好' }, courier: { c: '從正面拖住他' },
    herd: { b: '等他跑過來' }, bath: { a: '把人吸在一起' }, tempo: { a: '對準拍子打', b: '對準拍子打', c: '對準拍子打' }, encore: { b: '放手打', c: '放手打' }
  };
  const PLAY = {}; PLAYS.forEach((p, i) => { if (p) { p.code = i; PLAY[p.id] = i; } });
  const CODE = {}; KINDS.forEach((k, i) => { if (k) { k.code = i; CODE[k.id] = i; } });

  // 「做不到」的原因。代號只能往後加
  const WHY = [null, '血太少', '太遠了', '被纏住', '招還沒好', '背著禮物', '有人去了', '打不贏', '還能打', '在救人', '先殺這個', '看不到他', '先顧禮物', '聽不懂', '敵人太多', '走不掉'];
  const WHY_ID = ['', 'hp', 'far', 'busy', 'cd', 'gift', 'taken', 'lose', 'fine', 'save', 'better', 'blind', 'goal', 'huh', 'many', 'stuck'];
  const WHY_CODE = {}; WHY_ID.forEach((k, i) => { if (k) WHY_CODE[k] = i; });

  /*
   * 角色自己的說法（這一批先空著，全部用上面的中性短句）。之後寫法：
   *   VOICE.vampire = { spot: { saw: '…', guess: '好像…' }, no: { saw: '…' } }
   * 只換文字，種類、急不急、什麼時候說都不變；一樣最多 MAX 個字。
   */
  const VOICE = {
    // 樂團指揮（V0.47）：嚴格、簡短
    conductor: {
      places: { saw: '各就各位' }, forte: { saw: '現在，強奏' }, offbeat: { saw: '漏拍了' }, capo: { saw: '從頭來過' }, curtain: { saw: '演出結束' }, forsake: { saw: '演出結束，走' },
      help: { saw: '太慢了，過來' }, go: { saw: '你，下去' }, ok: { saw: '繼續' }, no: { saw: '不行' }, back: { saw: '收，退後' }, focus: { saw: '全體，他', guess: '好像該打他' }, spot: { saw: '有雜音', guess: '好像有雜音' }, ready: { saw: '下一首好了' }
    }
  };

  // 一句話的文字。k 種類代號、sure 看到的（不是猜的）、why 原因代號、who 說話的人的角色 id（可省略）
  // num：這句話帶的數字（剩幾發、幾秒、哪一套戰術…；沒有 = undefined 或 null）
  function text(k, sure, why, who, num) {
    const K = KINDS[k]; if (!K) return '';
    const V = (who && VOICE[who] && VOICE[who][K.id]) || K; let s = sure ? V.saw : V.guess;
    if (!s) s = sure ? K.saw : (K.guess || '好像' + K.saw);
    if (sure && V === K && K.num && typeof num === 'number') s = K.num(num);
    if (why && WHY[why]) s += '，' + WHY[why];
    return s;
  }

  /*
   * 思維鏈的用詞（單機加 &test 的思維顯示用）。大腦只記代號和數字，這裡才變成文字；記錄的格式見 server/mind-chain.js。
   * 每一項是 [代號, 數字或編號…]，n(編號) = 那個人的名字、k(編號, uid) = 他那一招的名字。
   */
  const PLAN = {
    roam: '到處找人', press: '開打', poke: '邊拉邊打', retreat: '先退開', wait: '先等一下', kite: '拉開距離', bait: '騙他先出招', farm: '先疊血宴', combo: '接著放完連段',
    last: '跑不掉了，能換多少換多少', evade: '躲開他', deny: '跑遠一點，不讓他得利', cut: '截住要跑的人', feint: '假裝要退', break: '打破結界', lure: '引他踩陷阱', ride: '騎馬去撞他', finish: '收尾', escort: '跟著隊友', flank: '繞到他側面', lurk: '躲起來等他進來', lead: '引他過來', fake: '一起假裝撤退', behind: '躲在隊友後面打', shield: '舉盾走在前面', relief: '退到隊友後面換手', strike: '照戰術一起上', hold: '先等大家到位', spare: '留給隊友收', spread: '散開，不站在一起', guard: '守住入口', hunt: '去有動靜的地方',
    loot: '去拿補給', gift: '去拿禮物', carry: '把禮物背回家', deliver: '送禮物', aid: '去幫隊友', follow: '跟著隊長', post: '守在隊長說的地方', push: '跟著隊友一起上', guide: '陪隊友去他想去的地方', ward: '守在隊友旁邊', gather: '跟隊友會合', cover: '斷後，讓隊友先走', join: '去隊友說的地方', sneak: '偷偷靠近', scout: '到處找人', swap: '換打別人', camp: '一起到補給旁邊整隊'
  };
  const TRIG = {
    first: '剛遇到他', target: '換了對手', hurt: '我掉了不少血', foehp: '他掉了不少血', joined: '又來了一個敵人', gone: '有敵人離開了', mateup: '隊友到了', matedown: '隊友倒了或走了', cast: '他交了一招', recast: '他的招應該回來了',
    ready: '我的招好了', mail: '聽到隊友的話', lost: '看不到他了', stale: '打了一陣子沒有進展', time: '隔一段時間再看一次', goal: '模式的目標變了', flip: '之前說好的條件到了', clear: '附近沒有敵人了', spawn: '剛出場', swap: '有別的事更該做', chance: '他突然動不了', edge: '優劣變了'
  };
  const SEE = {
    foe: (a, n) => `${n(a[1])}，距離 ${a[2]}，血剩 ${a[3]}%`, foes: (a) => `附近有 ${a[1]} 個敵人`, mates: (a) => `旁邊有 ${a[1]} 個隊友`, me: (a) => `自己血剩 ${a[1]}%`, cast: (a, n, k) => `${a[3]} 秒前他放了「${k(a[1], a[2])}」`,
    mine: (a, n, k) => `自己的「${k(a[1], a[2])}」好了`, carry: (a) => `身上背著 ${a[1]} 個禮物`, told: (a, n) => `${n(a[1])}說：${text(a[2], a[3], a[4], '', a[5])}`, still: (a) => `他有 ${a[1]} 秒動不了`, clear: () => '附近看不到敵人', lead: (a) => `現在比分 ${a[1]}：${a[2]}`, revive: (a) => `全隊還剩 ${a[1]} 次復活`
  };
  const THINK = {
    adv: (a) => { const up = a[1] >= 1, v = up ? a[1] : a[2]; return '正面打，' + (up ? '我' : '他') + (v >= 10 ? '掉不到一成血，' + (up ? '他' : '我') + '就倒了' : '每掉一成血，' + (up ? '他' : '我') + '掉 ' + v + ' 成'); }, kill: (a) => `三秒內殺得掉的機會約 ${a[1]}%`, ready: (a, n, k) => `他的「${k(a[1], a[2])}」應該好了`, unseen: () => '還沒看過他出招，先當作都好了', come: () => '他正朝我來', run: () => '他想跑',
    third: (a) => `旁邊有 ${a[1]} 個人可能來撿便宜`, fix: (a) => (a[1] > 1 ? '跟他交過手：他比帳面上好打' : '跟他交過手：他比帳面上難打'), side: (a) => `算進隊友，大約 ${a[1]} 打 ${a[2]}`, come2: (a, n) => `${n(a[1])}大約 ${a[2]} 秒後會到`, heard: () => '那邊好像有人', mem: (a, n) => `${n(a[1])}剛才往那邊去了`, nothing: () => '沒有線索',
    mripe: (a, n) => n(a[1]) + '身上快滿了（生蝶 ' + a[2] + '、死蝶 ' + a[3] + '）', mnear: (a, n) => '有 ' + a[2] + ' 個人站得夠近，會被' + n(a[1]) + '傳染', mnext: (a, n) => '下一個倒下的大概是' + n(a[1]) + '，就在他現在站的地方', mdead: (a) => '我身上有 ' + a[1] + ' 隻死蝶，靠近隊友會傳過去'
  };
  const FOR = {
    kill: '殺得掉', hp: '血太少', more: '我們人多', less: '他們人多', third: '旁邊有人等著撿便宜', nocd: '我的招還沒好', cd: '我的招好了', open: '他的招剛交掉', dead: '倒下要等很久', last: '復活次數快用完了', ahead: '快結束了，現在領先', behind: '快結束了，落後要拚', gift: '倒下禮物會掉光', goal: '這是現在的目標', off: '殺他不加分', exit: '留得住退路',
    mate: '隊友需要我', told: '隊友說的', maybe: '隊友也只是猜的', called: '我叫大家一起退', fix: '照上次跟他打的結果', soon: '隊友快到了', alone: '一個人打不贏', sure: '人到齊再打比較穩', still: '他現在動不了', strong: '他現在正強', fed: '死給他會讓他變強', near: '離得近', close: '差不多，選有退路的', keep: '沒有新情況，照原本的', far: '太遠', safe: '打不到我', slow: '傷害不高', job: '講好由我來', carrier: '他背著禮物', gone: '看不到人', noexit: '跑不掉了', key: '他的關鍵招還沒交', wall: '現在打不動他', plan: '這個角色適合這樣打', trap: '陷阱就在旁邊', ring: '結界擋在中間', unarmed: '武器不在手上', chain: '連段還沒放完', shy: '他不肯過來', guise: '他以為我是別人', feast: '血宴還沒滿', clue: '有線索可以追', call: '隊友喊的', lone: '沒有隊友在旁邊，不單獨打他', free: '他現在騰不出手', ebb: '拖過去他的血宴就會掉', seal3: '身上三層咒印，等它過期', dance: '她的神龕快來了', ram: '等他從馬上下來', night: '煙囪會抓人', spare: '講好留給隊友收', walk: '護送背滿禮物的隊友', regroup: '隊友快復活了，先退回去等人到齊', pack: '一起走才不會落單', order: '隊長的指令', asked: '真人隊友說的', deal: '跟他說好先停火', lied: '他騙過我', full: '不缺東西', scout: '沒有別的線索', quick: '他剛變快，先拉開', champ: '他開了勇士歌利亞，先散開', stage: '隊友在指揮台上', smash: '拆掉敵方的指揮台', r_wait: '分工：還沒開戰，先等', r_swap: '分工：血不夠，換人站前面', r_step: '分工：前面沒有人頂，先退一步', r_far: '分工：拉開才架得起來', r_out: '分工：招交完了，先退出來', r_heal: '分工：換我退下去補血', r_up: '分工：他們少人，一起壓上去',
    r_storm: '他正強，拉開等時間過去', r_ebb: '他的強勢剛結束，反打', r_draw: '先騙他把招交出來', r_dry: '他的招交完了，趁現在', r_awe: '不正面硬闖，等他先出手', r_spent: '強勢過了，先退下來', r_nest: '開過槍，換個地方', r_vip: '守在要保護的人旁邊', r_chief: '我指揮，不接戰', r_den: '在佈置好的地方等他們來',
    r_fishy: '可能是釣魚，不追', r_tight: '可能要挖後排，靠在一起', r_strung: '被線串住，先離開', r_safe: '領先又快結束了，守住就好', wedged: '他在拔劍', rage: '他殺紅眼了，等他冷下來', empty: '騙他揮空', moth: '蝴蝶快滿了', moths: '先把蝴蝶疊滿', spreadm: '身上有死蝶，離隊友遠點', grave: '剛死過人，別站那裡', wail: '她在哭，打斷她',
  };
  const FLIP = {
    hp: (a) => `自己的血掉到 ${a[1]}% 以下`, castback: (a, n, k) => `他的「${k(a[1], a[2])}」回來（約 ${a[3]} 秒後）`, join: () => '再多一個敵人', matedown: () => '隊友倒下或離開', mateup: () => '隊友到了', lost: () => '看不到他', stale: (a) => `${a[1]} 秒沒有進展`, foehp: (a) => `他的血掉到 ${a[1]}% 以下`, see: () => '看到敵人', mail: () => '隊友有新的消息', ready: (a, n, k) => `自己的「${k(a[1], a[2])}」好了`, done: () => '東西拿到了'
  };
  const AFTER = { killed: '打倒他了', died: '被他打倒了', better: '比預想的順利', same: '和預想的差不多', worse: '比預想的吃虧', left: '還沒分出高下就分開了', none: '沒有打起來', done: '做到了', met: '半路遇到敵人', next: '改做別的事', on: '繼續做同一件事', fell: '半路被打倒了' };

  PLAYS.forEach((p) => { if (p) FOR['p_' + p.id] = '戰術：' + p.name; });      // 照戰術走的時候，理由就是那一套的名字

  const LINES = { MAX, GAP, HOLD, STAY, MARKS, WHEEL, TACTS, DENY, JOB, KINDS, CODE, PLAYS, PLAY, WHY, WHY_ID, WHY_CODE, VOICE, text, PLAN, TRIG, SEE, THINK, FOR, FLIP, AFTER };
  if (typeof module !== 'undefined' && module.exports) module.exports = LINES;
  else (root.PA || (root.PA = {})).LINES = LINES;
})(typeof window !== 'undefined' ? window : this);
