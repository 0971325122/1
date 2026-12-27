/*
 * PIXEL ARENA - 賭場小東西的文字（V0.58，PA.NookLines）：按下去之後的一句話、聽來的事、名單上的名字、經理檔案裡的紀錄、落魄的賭客
 *
 *   say(代號, 數字, 其他, h) → { s 文字, c 顏色 } 或 null      h = { who(編號) 名字, num(數字), C, G }，由 nook.js 給
 *   diary(代號, 數字, h)     經理檔案裡的一行
 *   WHO                      名單上不是玩家的八個名字（server/nook.js 的 STATIC）
 * 需求：不解釋的就不要解釋——這裡只寫看到、聽到什麼，不寫它代表什麼。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../shared/nook.js'));
  else { root.PA = root.PA || {}; root.PA.NookLines = factory(root.PA.NOOK); }
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';
  var OK = '#ffe9b0', BAD = '#ff9a9e', GOOD = '#8fffb0', HEAR = '#cfe0ff', ODD = '#d8c8ff', GOLD = '#ffd34d';
  var WHO = ['白手套先生', '羅太太', '蕭十三', '沒報名字的人', '杜家二少', '紅傘小姐', '老船長', '雙胞胎（其中一個）'], KEY = ['Q', 'E', 'C'];
  var CAM = ['左上角', '右上角', '左下角', '右下角'];
  var JUNK = ['半包菸，濕了。', '一張折成紙船的帳單。', '一隻手套，左手的。', '寫著「別再來了」的紙條。', '空酒瓶，標籤被撕掉。', '一把梳子，斷了兩根齒。', '別人的藥單，一個字都看不懂。', '一張撕掉一半的照片，剩下的那一半沒有人。'];
  var WISHED = ['水面晃了一下。', '硬幣沉得很慢。', '有人在你後面嘆了口氣。', '底下已經有很多了。', '她沒有看你。'];
  var CHAT = ['「他昨天還坐在這裡。」', '「別看時鐘，這裡沒有時鐘。」', '「你有沒有覺得，樓上那個人從來不老？」', '「我媽以為我在上班。」', '「那台機器的插頭是拔掉的，你自己去看。」', '「再借我一次，最後一次。」', '「舊館？早就拆了吧。……不是嗎？」', '「教堂裡那張椅子，我摸過，是熱的。」', '「你聞到水的味道了嗎？這附近又沒有海。」', '「他把什麼押掉了？……不會吧。」', '「第三個假人，剛才是不是朝這邊？」', '「醫務室簾子後面那個人，躺多久了？」', '「說謊的時候，樓上有東西會開。」', '「有人在小黑屋裡敲了一整晚。」', '「那幅畫我認得，我爺爺家也有一張。」', '「贏了就走。我每次都這樣說。」'];
  var DEAL = ['「三成。不能再低了。」', '「簽了就不能反悔，你想清楚。」', '「他的那一份，先別讓他知道。」', '「船期改了，貨走地下。」', '「典當行那邊，我認識人。」', '「名字寫我太太的。」', '「這頓算我的，那件事也算我的。」', '「老闆？我沒見過，沒有人見過他吃東西。」'];
  var PASS = ['一個戴手套的男人走進去，走得很快。', '兩個人扶著一個人出來。', '她站在門口很久，最後還是進去了。', '有人笑著出來，笑到馬車旁邊就停了。', '一個小孩在數台階，數到一半被叫走。', '他把戒指拿下來，放進口袋，才進去。', '有人回頭看了招牌一眼。', '一把紅傘走過去，傘下好像沒有人。', '警衛抬手跟誰打了招呼，那邊沒有人。', '有人在水窪前面停下來，看了很久。', '一個老先生坐到你旁邊，又站起來走了。', '馬動了一下耳朵。'];
  var TIDE = ['玻璃響了一聲，很遠。', '有東西游過去，很大。', '水裡有一點光，然後滅了。', '你聽見自己的呼吸。', '玻璃上有一個手印，在外面那一側。'];
  var PEW = ['隔壁有人在小聲數數字。', '蠟燭往同一邊倒了一下。', '椅背上刻著一排名字，最後一個還很新。', '地板下面有腳步聲。'];
  var RIPPLE = ['魚都往同一個方向游。', '水面上的月亮，比外面的圓。', '有一片花瓣落進水裡。', '你等了很久。'];
  var DREAM = ['你夢見自己贏了，但是沒有人記得你。', '你夢見一張椅子，坐著的人沒有回頭。', '你夢見樓梯，往下走了一整晚。', '你夢見有人叫你的名字，叫得很準。', '你夢見煤油燈，和很多看不清臉的人。', '你夢見鏡子。鏡子裡的人先眨了眼。'];
  var STROKE = ['牠把頭靠過來。', '牠聞了聞你的手。', '牠往後退了半步。', '牠打了個響鼻。', '牠看著最裡面那一間。', '牠的脖子很燙。'], MIRROR = ['鏡子裡的你慢了半拍。', '衣服好像歪了一點。'];
  var DUMMY = ['它穿著上個月的款式。', '', '手指是木頭的，指甲剪過。'], POSED = ['它的手剛才是放下來的。', '它的頭朝著門口。', '它舉著一隻手，像在跟誰打招呼。', '它面向鏡子。', '它蹲著。'], CHAMP = ['「等你先打贏一個再說。」', '「我坐著，是因為沒有人讓我站起來。」', '「椅子後面有風，別開那扇門。」'];
  var DUST = ['只有灰塵。', '一箱別人的信，沒有拆過。', '一整套餐具，少一把刀。', '一雙很小的鞋。', '箱子上寫著名字，已經被劃掉了。', '一張椅子，坐墊還有凹痕。'], LIT = ['火苗晃了一下，穩住了。', '旁邊那一支自己亮了。', '蠟油滴在石頭上，跟很久以前的疊在一起。'];
  var KNOCK = ['咚、咚。', '「有人嗎？」', '「磚後面有洞。」', '「你也是被騙進來的？」', '「再挖一下就通了。」', '咚。……咚。……咚。'];
  var PHRASE = ['快走', '他在騙你', '等我', '三號桌不對勁', '樓上見', '（只畫了一張笑臉）'];

  function door(n, h) { var d = h.C.doors[n]; return d ? ((h.C.byId[d.a] || {}).name || '') : ''; }
  var RUMOR = {
    1: function (n, h) { return '「' + door(n, h) + '那扇員工門，等一下會沒關好。」'; }, 2: function (n, h) { var m = h.C.machines[n]; return m ? '「第 ' + (m.bank + 1) + ' 排的機器，今天專門吃人。」' : ''; }, 3: function (n) { return '「下一場我押 ' + (n + 1) + ' 號。別問。」'; }, 4: function (n) { return n <= 0 ? '「經理現在不在。」' : '「經理大概 ' + n + ' 秒後會離開辦公室。」'; },
    5: function (n) { return n <= 0 ? '「警衛室現在正在換班。」' : '「警衛室再 ' + n + ' 秒換班，會空一下。」'; }, 6: function (n, h) { return '「今晚贏最多的是' + h.who(n) + '。」'; }, 7: function (n) { return '「' + (CAM[n] || '') + '那支監視器是壞的。」'; }
  };
  function of(l, c) { return function (n) { return [l[((n % l.length) + l.length) % l.length], c || OK]; }; }
  function is(s, c) { return function () { return [s, c || OK]; }; }
  var SAY = {
    far: is('太遠了', BAD), notnow: is('現在不行，等一下再說', BAD), bagfull: is('口袋放不下了', BAD), theirbag: is('他的口袋滿了', BAD), nouse: is('現在用不到', BAD),
    kicked: is('它還在抖。', BAD), spat: function (n) { return ['它吐了一點東西出來：＋' + n + ' 籌碼', GOOD]; }, fellout: function (n) { return ['掉下來一罐！生命 +' + n, GOOD]; }, toe: function (n) { return ['腳好痛。生命 −' + n, BAD]; },
    empty: is('剛剛翻過了。', BAD), junk: of(JUNK), ticket: function (n) { return ['一張沒兌現的賭票，寫著 ' + n + '。', GOOD]; }, oldcoin: is('一枚沒看過的舊硬幣。', ODD), cashed: function (n) { return ['「這是上個月的。……還是算你的。」＋' + n + ' 籌碼', GOOD]; }, swept: is('這一排撿過了。', BAD),
    horsefull: is('牠還在嚼。', BAD), fed: function (n) { return [n > 2 ? '牠認得你了。' : '牠吃得很慢。', OK]; }, sugared: is('喀滋。牠把頭靠在你肩膀上。', GOOD), stroke: of(STROKE), wink: function (n) { return ['她眨了一下眼。＋' + n + ' 籌碼', GOLD]; }, wished: of(WISHED),
    shaken: function (n, x, h) { return [h.who(x) + '在搖你的機器！', BAD]; }, shookout: function (n) { return ['掉出 ' + n + ' 枚籌碼。', GOOD]; }, scolded: function (n, x, h) { return [h.who(x) + '瞪著你。', BAD]; }, bought: function (n) { return ['買了' + N.ITEMS[n].name, OK]; }, ate: function (n) { return ['生命 +' + n, GOOD]; },
    dates: is('三格停在同一天：九月初三。', ODD), olddrop: is('沒有插電的機器轉了起來。掉出一枚舊硬幣。', ODD),
    song: is('琴師點了點頭，換了一首。'), nopiano: is('現在有人在彈。', BAD), booed: is('台下噓聲一片。', BAD), quiet: is('有幾個人停下來聽。'), tipped: function (n) { return ['掌聲！小費 ' + n + ' 籌碼', GOLD]; }, treat: function (n, x, h) { return ['你請' + h.who(x) + '喝了一杯', OK]; }, treated: function (n, x, h) { return [h.who(x) + '請你喝一杯，生命 +' + n, GOOD]; },
    chatter: of(CHAT, HEAR), deal: of(DEAL, HEAR), passer: of(PASS, HEAR), tide: of(TIDE, HEAR), pew: of(PEW, HEAR), rumor: function (n, x, h) { var f = RUMOR[n]; return [f ? f(x, h) : '', HEAR]; },
    watching: function (n, x, h) { var g = h.G.GAMES[h.C.tables[n].game]; return [x.map(function (q) { var s = q[2] >= 0 && g.spots && g.spots[q[2]] ? '押' + g.spots[q[2]].name + ' ' : ''; return h.who(q[0]) + (q[1] ? '　' + s + h.num(q[1]) : '　還沒押'); }).join('　／　'), HEAR]; },
    ordered: is('領班記下來了。'), served: function (n) { return [n ? '生命 +' + n : '吃完了。', GOOD]; }, dream: of(DREAM, ODD), woke: is('你醒了。爐火還沒熄。'),
    signed: is('你簽了名。墨水是紅的。', BAD), roomsoon: is('「馬上來。」'), dealercome: is('有人敲門，是荷官，後面還跟著客人。', GOOD), service: is('有人在敲門：「需要什麼嗎？」', HEAR), checked: is('服務生用備用鑰匙開了門。', BAD),
    wall: function (n, x, h) { return [!n ? '隔壁沒有聲音。' : '隔壁有 ' + n + ' 個人：' + x[0].map(h.who).join('、') + (x[1] ? '。有人說：「' + h.num(x[1]) + '。」' : '。'), HEAR]; },
    oneflower: is('手上已經有一朵了。', BAD), nobloom: is('這一叢剛摘過。', BAD), picked: is('你摘了一朵花。'), hid: is('你躲進葉子後面。別動。', GOOD), seen: is('他正看著你，躲不掉。', BAD), wait: is('你在池邊坐下來等。'), came: function (n, x, h) { return [h.who(x) + '來了。', GOOD]; }, ripple: of(RIPPLE, HEAR), curl: is('葉子慢慢捲住你的手指，又放開。', ODD),
    lookup: is('經理抬起頭看著你。', BAD), stuck: is('拉不開。上面刻著一個「七」。', BAD), nokeep: is('這個不能放進保管箱', BAD), kept: function (n) { return [N.ITEMS[n].name + '放進箱子裡了']; }, took: function (n) { return ['拿出了' + N.ITEMS[n].name]; }, nosignal: is('畫面上找不到他。', BAD), found: function (n, x, h) { return [h.who(x) + '在' + (h.C.areas[n] || {}).name, GOOD]; },
    worn: is('你已經穿著制服了'), uniform: function (n) { return ['制服有點大。' + n + ' 秒內別讓人看清你的臉。', GOOD]; }, duty: is('「你是哪一班的？」', BAD), knocked: function (n) { return ['牆的另一邊：' + KNOCK[n], HEAR]; }, knock: function (n) { return ['你敲了牆。' + KNOCK[n]]; }, noanswer: is('沒有人回答。'), knockback: is('隔壁沒有人。牆裡面敲了回來。', ODD), hole: is('磚後面是空的——有人挖過，挖到一半。', ODD),
    lockedgate: is('鎖著。', BAD), shaft: is('送餐梯裡有人。', BAD), stink: is('你身上的味道，大概要一陣子才會散。', BAD),
    pawned: function (n) { return ['你的「' + KEY[n] + '」不在你身上。', BAD]; }, pawnin: function (n, x) { return ['他把你的「' + KEY[n] + '」裝進罐子裡，推給你 ' + x + ' 籌碼。', ODD]; }, pawnout: function (n) { return ['你的「' + KEY[n] + '」回來了。', GOOD]; }, overdue: function (n) { return ['你的「' + KEY[n] + '」過期了。', BAD]; }, jargone: is('「那一罐？已經不在我這裡了。」', BAD), nosale: is('「這個我不收。」', BAD), soldit: function (n, x) { return ['「' + N.ITEMS[n].name + '……' + x + '。」', OK]; },
    chill: function (n) { return ['你胸口一緊。有人拿走了你的「' + KEY[n] + '」。', BAD]; }, jarget: function (n, x, h) { return ['罐子是溫的。標籤上寫著' + h.who(x) + '。', ODD]; }, jarwarm: is('罐子裡的光跳了一下。', ODD), notyours: is('光沒有認出他。', BAD), gaveback: function (n, x, h) { return ['你把罐子還給了' + h.who(x) + '。', GOOD]; }, gotback: function (n, x, h) { return [h.who(x) + '把你的「' + KEY[n] + '」還給你了。', GOOD]; },
    fitted: function (n) { return ['「很適合您。」換上了' + N.RULES.outfits[n].name, GOOD]; }, plain: is('換回自己的衣服了'), fake: function (n) { return ['「從現在起，您是另一個人。」' + n + ' 秒', GOOD]; }, dummy: function (n) { return [DUMMY[n] || DUMMY[0], ODD]; }, dummymoved: of(POSED, ODD), creak: is('鏡框動了一下。', ODD), mirror: of(MIRROR, ODD),
    confession: function (n, x, h) { return ['隔壁的小房間裡，' + h.who(x) + '說：「' + (SINS[n] || SINS[20]) + '」', HEAR]; }, again: is('格子窗後面沒有聲音了。'), absolved: is('格子窗後面，有人輕輕敲了一下。', GOOD), heardyou: is('格子窗後面有人在聽。', ODD), warm: is('還是溫的。', ODD), lit: of(LIT),
    mended: is('醫生剪斷線頭，沒有抬頭。', GOOD), sober: is('「你沒有醉。」', BAD), sobered: is('很苦。頭不暈了。', GOOD), noshot: is('「你沒有那種傷口。」', BAD), dosed: is('「一次一份。」', BAD), resting: is('醫生：「他還在休息。」', ODD),
    booked: function (n) { return ['「' + n + ' 秒後上場，別走遠。」', OK]; }, waiting: is('「等另一個人。」'), nobody: is('「沒人敢來。」', BAD), noshow: is('有人沒到，這一場取消了', BAD), ringbusy: is('「等這一場打完。」', BAD), wantedring: is('「被通緝的別上來，我不想惹麻煩。」', BAD), otherside: is('不能兩邊都押', BAD), betted: function (n, x, h) { return ['押了 ' + h.num(n) + ' 在' + h.who(x), OK]; }, ringwon: function (n, x, h) { return ['押中了！拿回 ' + h.num(n), GOLD]; }, ringlost: is('押錯邊了', BAD), divebets: function (n, x, h) { return ['這一場不算，退回 ' + h.num(n), OK]; }, drawbets: function (n, x, h) { return ['打成平手，退回 ' + h.num(n), OK]; },
    dive: is('「你根本沒有打。」被看出來了', BAD), ringdraw: is('平手'), lostring: is('你輸了這一場。籌碼沒有少。', BAD), wonring: function (n, x, h) { return ['你贏了！獎金 ' + h.num(n), GOLD]; }, practice: is('你贏了。獎金要等一陣子才會再有', GOOD), champ: of(CHAMP, HEAR), champout: is('椅子是空的，還熱著。'),
    nabbed: is('燈照在你臉上。「找到了。」', BAD), searched: is('這一排剛翻過。', BAD), stoleback: function (n) { return ['找到了。你的「' + KEY[n] + '」回到你身上。', GOOD]; }, foundlot: function (n) { return ['你把' + N.ITEMS[n].name + '塞進口袋。', GOOD]; }, dust: of(DUST),
    nocoin: is('舊硬幣不夠。', BAD), crankwin: function (n) { return ['喀、喀、喀——掉出 ' + n + ' 枚。', GOLD]; }, cranksame: is('把你的那一枚還給你。'), cranklose: is('喀。什麼都沒有。', BAD), oldwin: function (n, x) { return [x + ' 點。他把 ' + n + ' 枚推過來。', GOLD]; }, oldlose: function (n, x) { return [x + ' 點。他收走 ' + n + ' 枚。', BAD]; }, pushed: function (n) { return ['他沒有說話，推過來 ' + n + ' 枚舊硬幣。', ODD]; }, nodded: is('他點了點頭。', ODD),
    emptystand: is('台子是空的'), nolot: is('現在沒有在喊價', BAD), yours: is('現在就是你出的價'), slip: function (n, x, h) { return ['「成交！」槌子剛好落下來。' + h.num(n) + ' 籌碼', BAD]; }, raised: function (n, x, h) { return ['你出 ' + h.num(n)]; }, outbid: function (n, x, h) { return ['有人出得更高，下一口要 ' + h.num(n), BAD]; }, won: function (n, x, h) { return [N.ITEMS[n].name + '是你的了（' + h.num(x) + '）', GOLD]; }, yourlot: function (n) { return ['台上那一罐，是你的「' + KEY[n] + '」。', BAD]; }, soldlot: function (n) { return ['有人正在賣你的「' + KEY[n] + '」。', BAD]; }, breath: is('布底下的東西停住了呼吸。', ODD),
    skel: function (n) { return ['鑰匙轉了一圈就化掉了。' + n + ' 秒內，每一扇門都認得你。', ODD]; }, gave: function (n, x, h) { return ['你把' + N.ITEMS[n].name + '送給' + h.who(x) + '。', GOOD]; }, got: function (n, x, h) { return [h.who(x) + '送你' + N.ITEMS[n].name + '。', GOOD]; }
  };
  // 告解：前面照犯規的種類（server/casinolaw.js 的 KINDS），20 之後是大家都有的
  var SINS = { 0: '我在裡面拔了武器。', 1: '我對人用了不該用的東西。', 2: '我走進了不該走的門。', 3: '我把人打傷了。', 4: '我從關我的地方逃出來。', 5: '我把一個人打倒了。', 6: '我把警衛打倒了。', 7: '我出千。', 8: '我搶了別人的籌碼。', 9: '我把機器拆開來看。', 10: '我裝成別人。', 11: '我躲開了該還的帳。', 12: '我騙了很多人。', 13: '我騙了整張桌子。', 20: '我說過我明天就不來了。', 21: '我把別人的東西押掉了。', 22: '我贏的時候，希望他輸。' };
  function say(code, n, x, h) { var f = SAY[code], q; if (!f) return null; q = f(n, x, h); return q && q[0] ? { s: q[0], c: q[1] || OK } : null; }

  // ---- 經理的檔案 ----
  var LOG = {
    kick: '踢了飲料機', bin: '翻垃圾桶', fed: '餵馬', wish: '對著女神像許願', shake: '搖別人的機器', oldslot: '碰了角落那台機器', piano: '上台彈琴', song: '點了一首歌', carve: '蹲下來看吧台底下', felt: '掀開桌子的絨布', stall: '在空的馬房前面站了一會兒', scope: '用望遠鏡看別人押什麼', nap: '在壁爐前睡著', signed: '在紅廳簽了名', nails: '看了紅廳桌子底下', wall: '貼在包廂的牆上', flower: '在溫室摘花', hid: '躲在植物後面', waited: '在池邊等人', lookout: '從迴廊往下看', window: '看了對面的窗戶', uniform: '從警衛室拿走一套制服', mirror: '從鏡子走出去', dummy: '跟假人對看', confess: '進了告解室', candle: '點了一支蠟燭', doctor: '去過醫務室', covered: '掀了準備室的布', crank: '搖了舊館的機器', rack: '在倉庫翻東西', nabbed: '被守夜人抓到', fake: '換了一個身分', wonring: '在拳場打贏', lostring: '在拳場打輸', crime: '犯規', kill: '打倒了人', down: '倒下了', arrest: '被警衛抓住', broke: '籌碼用完了', jackpot: '開出頭獎', expose: '當眾說了不該說的話'
  };
  function diary(code, n, h) {
    if (code === 'sat') return '在' + ((h.C.areas[n] || {}).name || '') + '坐了一會兒'; if (code === 'note') return '丟了一張紙條下樓：「' + (PHRASE[n - 1] || '') + '」'; if (code === 'pawn') return '抵押了「' + KEY[n] + '」'; if (code === 'redeem') return '贖回了「' + KEY[n] + '」'; if (code === 'file' || code === 'watch') return (code === 'file' ? '翻過' : '在螢幕上找過') + h.who(n) + (code === 'file' ? '的檔案' : ''); if (code === 'gift' || code === 'gaveback' || code === 'treat' || code === 'buyjar') return { gift: '送東西給', gaveback: '把罐子還給', treat: '請喝酒：', buyjar: '買走了一罐，主人是' }[code] + h.who(n);
    if (code === 'bid' || code === 'ringbet' || code === 'oldbet') return { bid: '拍賣出價 ', ringbet: '拳場下注 ', oldbet: '在舊館押了 ' }[code] + h.num(n); if (code === 'lot') return '標到' + (N.ITEMS[n] || {}).name; if (code === 'dressed') return '換上' + (N.RULES.outfits[n] || {}).name; if (code === 'oldbuy') return '在舊館換了' + (N.RULES.shop[n] || {}).name; if (code === 'passage') return '走了一條不在圖上的路'; return LOG[code] || '……';
  }

  // ---- 落魄的賭客：平常的話在 casinotalk.js；七條線索都看過之後，先說這一句 ----
  var LAST = '沈夜生。……那是我的名字。你替我跟他說，臉我不要了，名字還我。';
  // 裁縫店的衣服讓第一句話多客氣幾級
  function polite(lv, fit) { var q = N.RULES.outfits[fit - 1]; return q ? Math.min(11, lv + q.up) : lv; }
  return { say: say, diary: diary, WHO: WHO, SAY: SAY, SINS: SINS, PHRASE: PHRASE, KNOCK: KNOCK, KEY: KEY, LAST: LAST, polite: polite, CHAT: CHAT };
});
