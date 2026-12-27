/*
 * PIXEL ARENA - 休閒樓層的文字（V0.59，PA.LoungeLines）：一句話的提示、頭上冒出來的話、桌遊室的台詞
 *
 *   say(代號, 數字, 其他) → { s, c } 只給本人的提示（server/lounge*.js 的 tell）
 *   speak(誰, 代號, 數字) → 頭上冒出來的話：誰 = 角色 id 或 '' （工作人員）；沒有寫就不說（server/lounge.js 的 speak）
 */
(function () {
  'use strict';
  var PA = window.PA, L = PA.LOUNGE, GOOD = '#ffe9b0', BAD = '#ff9a9e', NICE = '#8fffb0', GOLD = '#ffd34d', ODD = '#c9b8f0';
  function dish(i) { var d = L.DISHES[i]; return d ? d.name : '東西'; }
  function who(id) { return PA.Pit ? PA.Pit.who(id) : '別人'; }
  function chr(id) { if (/^p\d+$/.test(id)) return who(+id.slice(1)); var c = PA.CHARACTERS.get ? PA.CHARACTERS.get(id) : null; return c ? '夢魘 ' + c.name : '夢魘'; }
  function num(n) { return PA.Pit ? PA.Pit.num(n) : n; }
  var HORSE = function (n) { return '「' + (n + 1) + ' 號馬今天最有精神。」'; }, FISH = ['盲眼的小魚', '銀背魚', '黑鰭', '會發光的鰻魚'];
  var SAY = {
    // 電梯、中庭
    mirror: ['鏡子裡的你看起來有點累。', GOOD], nomirror: ['鏡子裡只有空空的電梯。', ODD], fount: function (n) { return ['水面閃了一下：＋' + n + ' 籌碼', GOLD]; }, wish3: function (n) { return [['撲通。', '硬幣轉了幾圈才沉下去。', '底下的硬幣比你想的還多。', '水面映出樓上的燈。'][n], GOOD]; },
    // 百匯
    pass: function (n) { return ['吃到飽，' + n + ' 分鐘。一次最多端三樣', NICE]; }, paid: function (n) { return ['付過了，還能吃 ' + n + ' 分鐘', GOOD]; }, payfirst: function (n) { return ['先到門口的櫃檯付 ' + n + ' 籌碼', BAD]; }, banned: function (n) { return ['「今天真的沒有菜了。」' + n + ' 分鐘後再來', BAD]; },
    plateful: function (n) { return ['盤子滿了，最多端 ' + n + ' 樣', BAD]; }, emptydish: function (n) { return ['「' + dish(n) + '」被拿光了，等廚房補', BAD]; }, took: function (n, k) { return ['夾了' + dish(n) + '（' + k + '／3）。找張桌子坐下吃', GOOD]; }, raw: ['主廚看了你一眼，換了一塊全生的', ODD], nogarlic: ['光是靠近就不舒服，你把它放了回去', BAD],
    noplate: ['先去取餐檯夾菜', BAD], garlicky: ['這一桌有蒜味。你換了一張桌子', BAD], ate: function (n) { var d = L.DISHES[n]; return [d.name + '：' + d.note, NICE]; }, chefate: ['主廚今日特餐……好像有什麼不一樣了', ODD], worn: ['有一樣東西的效果退了', '#c8c0d4'], mates: function (n) { return n > 1 ? ['和 ' + n + ' 個人同桌吃完一餐', NICE] : ['有人陪著吃完一餐', NICE]; },
    fond: function (n, id) { return [chr(id) + '對你的好感 ' + '♥'.repeat(Math.max(0, Math.min(5, n))), '#ff9ac8']; }, whisper: function (n, id) { var k = Math.floor(n / 10000), v = n % 10000, C = PA.CASINO, m, d; if (k === 3) return [who(id) + '壓低聲音：' + HORSE(v), GOLD]; if (k === 1) { d = C.doors[v]; return [who(id) + '壓低聲音：「' + ((C.byId[d.a] || {}).name || '') + '那扇員工門等一下會沒關好。」', GOLD]; } if (k === 2) { m = C.machines[v]; if (m && PA.Casino) PA.Casino.setDest(m.x, m.y); return [who(id) + '壓低聲音：「有一台機器在做局。」地上的箭頭會帶你過去', GOLD]; } return [who(id) + '壓低聲音：「經理 ' + v + ' 秒後會離開辦公室。」', GOLD]; },
    bussed: function (n) { return n ? ['盤子收掉了', GOOD] : ['手上沒有盤子', GOOD]; }, spilled: function (n, id) { return ['撞到' + who(id) + '，' + dish(n) + '灑了一地', BAD]; }, splat: function (n, id) { return [who(id) + '的' + dish(n) + '灑在你身上', BAD]; }, shared: function (n, id) { return ['把' + dish(n) + '分給了' + who(id), NICE]; }, given: function (n, id) { return [who(id) + '分給你一份' + dish(n), NICE]; }, shown: function (n) { return ['你把整條取餐檯吃光了。被客氣地請了出來，' + n + ' 分鐘內不能再進去', BAD]; }, takeout: ['盤子帶出來了，效果出了餐廳一樣有', GOOD], timeup: ['吃到飽的時間到了', GOOD],
    // 甜點店
    sweet: function (n, h) { return [(L.RULES.sweets[n] || {}).name + '：生命 +' + h, NICE]; }, boxed: ['包成一盒放進口袋，可以送人（按 N）', NICE], bagfull: ['口袋滿了', BAD], far: ['太遠了', BAD],
    // 桌遊室
    hat: function (n) { return ['你輸了。小丑帽要戴 ' + n + ' 分鐘，拿不下來', BAD]; }, hatoff: ['小丑帽掉了下來', NICE], nuowin: ['你第一個出完！', GOLD], slowcard: ['時間到，自動抽了一張', BAD], nocrew: ['現在找不到人陪你打', BAD], tablefull: ['這一桌滿了', BAD], handsfull: ['手上端著盤子，先放下', BAD], shelf: function (n) { return [['一盒少了兩顆棋的西洋棋。', '拼圖。盒子上的圖案是這間桌遊室，桌邊坐著一個人。', '規則書被人撕掉最後一頁。', '骰子每一面都是六。', '一副 nuo，裡面多了一張沒有圖案的牌。'][n], ODD]; },
    // 遊藝場
    tickets: function (n) { return ['拿到 ' + n + ' 張彩票', GOLD]; }, notickets: ['這次沒有彩票', BAD], fewtix: function (n) { return ['彩票不夠，要 ' + n + ' 張', BAD]; }, clawwin: ['夾到了！一隻小熊', GOLD], clawslip: ['夾起來了……又掉了', BAD], clawmiss: ['夾了個空', BAD], record: function (n) { return ['新紀錄 ' + n + '！', GOLD]; }, punched: function (n) { return ['力道 ' + n, GOOD]; }, prized: function (n) { return ['換到了' + L.RULES.prizes[n].name, NICE]; },
    // 舞廳、放映室
    danced3: function (n, m) { return ['踩中 ' + n + ' 拍，整個舞池都在看你' + (m ? '' : ''), GOLD]; }, danced2: function (n) { return ['踩中 ' + n + ' 拍', NICE]; }, danced1: function (n) { return ['踩中 ' + n + ' 拍，下次會更好', GOOD]; }, dj: function (n) { return ['「現在放的是《' + ['午夜之前', '籌碼落地', '別回頭'][n] + '》。」', GOOD]; }, film: function (n) { return ['現在放映：《' + L.FILMS[n] + '》', GOOD]; }, seenfilm: function (n) { return ['《' + L.FILMS[n] + '》演完了', GOOD]; }, corn: function (n) { return ['爆米花：生命 +' + n, NICE]; },
    // 撞球
    cuepick: function (n) { return [['這一支有點彎。', '這一支剛剛好。', '握把上刻著一個名字，被磨掉了一半。', '這一支比看起來重。'][n], GOOD]; }, cuebusy: ['這一桌有人在打', BAD], cuewait: ['等人來打……（Esc 不等了）', GOOD], cuenobody: ['沒有人來，錢退給你', GOOD], cuewin: function (n) { return ['你贏了！＋' + n + ' 籌碼', GOLD]; }, cuelose: ['你輸了這一局', BAD],
    // 旅館
    checkin: function (n, m) { return ['你的房間是 40' + (n < 3 ? n + 1 : n + 2) + '，' + m + ' 分鐘。倒下的話會在自己床上醒來', NICE]; }, checkout: ['退房了', GOOD], fullhouse: ['今晚客滿', BAD], taken: ['這間有人住了', BAD], notmybed: ['這不是你的床', BAD], liedown: ['躺下了……別動，一下就睡著', GOOD], wokebed: ['你在旅館的床上醒來', NICE], noservice: ['要在自己的房間才能叫', BAD], ordered: ['「馬上送到。」', GOOD], coming: ['已經在路上了', GOOD], served: function (n) { return ['有人敲門，推車留在門口。生命 +' + n, NICE]; }, left: ['你不在房間，推車又推走了', BAD], expired: ['退房時間到了', GOOD], clock404: ['四點四分。它一直都是四點四分', ODD],
    // 浴場、圖書室
    towel: ['拿了一條浴巾。水池每秒回復生命', NICE], hastowel: ['你已經有一條了', GOOD], needtowel: ['櫃檯的人看著你：「先拿浴巾。」', BAD], soaking: ['水很燙，剛剛好', NICE], stepin: ['走進水裡就行', GOOD], soggy: ['盤子裡的東西泡湯了', BAD], washed: ['身上的臭味洗掉了', NICE], steam: ['坐著別動，出一身汗', GOOD], stone: ['嘶——。蒸氣把整間都蓋住了', GOOD], stonehot: ['石頭還在冒煙', GOOD],
    shush: function (n) { return ['「噓。」再 ' + n + ' 次就要請你出去', BAD]; }, hushout: function (n) { return ['被請出了圖書室，' + n + ' 秒後才能再進去', BAD]; }, stillout: function (n) { return ['圖書管理員指了指門口。還要 ' + n + ' 秒', BAD]; }, globe: function (n) { return [['停在一片沒有名字的海。', '有一個地方被人用指甲刮掉了。', '轉了很久才停。', '這座城市在上面，但是位置不對。', '它自己多轉了半圈。'][n], ODD]; },
    // 畫廊、泳池、碼頭
    bust: function (n) { return [['石膏像。眼睛的方向好像和剛才不一樣。', '眼睛的位置綁著一條紅布。', '這一座沒有臉。'][n], ODD]; }, lounger: ['躺下來，天上沒有星星，只有招牌的光', GOOD], pooldrink: function (n) { return ['加了小傘的那一種。生命 +' + n, NICE]; }, tooearly: ['太早提竿了', BAD], gotaway: ['魚跑掉了', BAD], slipped: ['線鬆了一下，沒了', BAD], snapped: ['線被咬斷了', BAD], boot: ['一隻左腳的靴子。裡面有水', GOOD], wetticket: ['一張泡爛的賭票，號碼還看得清楚', NICE], coinup: ['一枚舊硬幣', GOLD], bottle: ['一個瓶子，裡面有張紙條（按 N 打開）', GOLD],
    fished: function (i, g) { return [FISH[i] + '，' + num(g) + ' 公克', NICE]; }, bigfish: function (i, g) { return [FISH[i] + '，' + num(g) + ' 公克！今晚最大的一條', GOLD]; }, letgo: function (i) { return ['口袋滿了，把' + FISH[i] + '放了回去', GOOD]; }, soldfish: function (n, m) { return ['賣掉 ' + n + ' 條魚，＋' + num(m) + ' 籌碼', GOLD]; }, bait: ['「釣到什麼都收。靴子不收。」', GOOD], rack8: function (n) { return [['都是同一種魚，眼睛都朝著你。', '最邊邊那一條還在動。', '繩子上綁著日期。'][n], ODD]; }
  };
  function say(code, n, x) { var q = SAY[code]; if (!q) return null; if (typeof q === 'function') q = q(n, x); return { s: q[0], c: q[1] || GOOD }; }

  // 頭上冒出來的話。工作人員（誰 = ''）、每個角色吃東西的樣子、打牌的台詞（n_ 開頭）；'*' = 其他人
  var SPEAK = {
    '': { enjoy: '「慢慢吃，別客氣。」', goodbye: '「先生……今天就先到這裡，好嗎？」', closed: '「沒了。真的，一粒米都沒了。」', pale: '（主廚的臉白了）', notyet: '「您的位子……還沒好。」', rawsteak: '「全生的，對吧。我懂。」', key: '「您的鑰匙。早餐到天亮都有。」', shush: ['「噓。」', '「請安靜。」', '「……出去。」'], smoke: '（機器冒煙了）', lean: '（靠過來）' },
    vampire: { raw: '「剛剛好，還是冷的。」', garlic: '「失禮了，我換一桌。」', n_four: '「失禮了。」', n_ouch: '「……有意思。」', n_won: '「承讓。」', n_caught: '「您忘了說。」', hey: '「這件外套，比你貴。」', thanks: '「有心了。」' },
    wendigo: { more: ['「還有嗎？」', '「再來。」', '「就這樣？」', '「……餓。」'], n_again: '「操，又是我？」', n_ouch: '「操。」', n_won: '「吃飯去了。」', hey: '「那個，你還吃嗎？」', thanks: '「你人不錯。」', n_caught: '「你沒喊！」' },
    lich: { ribs: ['（從肋骨間掉了出來）', '「……刀叉。拿正。」', '「餐巾，謝謝。」'], n_four: '「四。慢慢抽。」', n_ouch: '「時間，我有的是。」', n_won: '「結束了。」', thanks: '「多謝。擺盤不錯。」', hey: '「小心骨頭。」' },
    dullahan: { neck: ['（放在脖子旁邊，想了一下）', '（又放回去了）'], n_slam: '（拍桌！）', n_ouch: '（握緊了拳頭）', n_won: '（舉起一隻手）', thanks: '（點了點……肩膀）', hey: '（轉過身來）' },
    banshee: { sorry: '「對不起。」', n_ouch: '「……嗚。」', n_won: '「我以為我會輸的。」', thanks: '「……謝謝你。」', hey: '「沒關係，反正會乾的。」' },
    skinwalker: { chew: ['（看著隔壁桌，慢慢咀嚼）', '（下巴停了一下，又開始動）', '「好……吃。」'], n_won: '「你……贏了？」', thanks: '「謝……謝。」', hey: '「小……心。」' },
    succubus: { n_four: '「這張，我特地留給你的。」', n_ouch: '「誰捨得對我這樣？」', n_won: '「別難過嘛。」', n_caught: '「忘了說，對不對？」', thanks: '「你餵我？」', hey: '「弄濕了呢。」' },
    miko: { n_whorev: '「幹，誰出反轉的？」', n_ouch: '「幹！」', n_won: '「嗯。」', n_caught: '「沒喊！抓到了！」', thanks: '「……（點頭）」', hey: '「看路！」' },
    conductor: { n_late: '「你慢了半拍，抽兩張。」', n_beat: '「你慢了半拍，抽兩張。」', n_ouch: '「不在拍子上。」', n_won: '「收。」', thanks: '「這一口，節奏對了。」', hey: '「走路也要數拍子。」' },
    goliath: { n_ouch: '「哼。」', n_won: '「贏了！」', thanks: '「好！」', hey: '「沒感覺。」' }, fortuna: { n_ouch: '「我早就知道了。」', n_won: '「這也早就知道了。」', thanks: '「你會走運的。」' }, marksman: { n_ouch: '「記下了。」', n_won: '「第七張。」' }, yulefiend: { n_ouch: '「你上了壞孩子名單。」', n_won: '「禮物我收下了。」', thanks: '「乖孩子。」' }, phantom: { n_ouch: '「演得好。」', n_won: '「謝幕。」', thanks: '「安可。」' },
    '*': { n_ouch: '「……」', n_won: '「好了。」', n_caught: '「你沒喊 uno！」', n_oops: '「……記錯了。」', n_four: '「加四。」', n_again: '「又來？」', n_whorev: '「誰出反轉的？」', n_late: '「快一點。」', n_beat: '「抽兩張。」', thanks: '「謝了。」', hey: '「喂！」', hic: '嗝！', garlic: '「好重的味道。」', lean: '（靠過來）', sorry: '「對不起。」', more: '「再來。」' }
  };
  function speak(id, key, n) { var q = SPEAK[id] && SPEAK[id][key]; if (q === undefined) q = id === '' ? null : SPEAK['*'][key]; if (!q) return ''; return typeof q === 'string' ? q : key === 'shush' ? q[Math.min(q.length, Math.max(1, n)) - 1] : q[Math.floor(Math.random() * q.length)]; }
  PA.LoungeLines = { say: say, speak: speak, dish: dish, chr: chr, SAY: SAY, SPEAK: SPEAK };
})();
