/*
 * PIXEL ARENA V0.72 - 選角階段的預設詞：真人點隊友頭像之後可以說哪幾句
 *
 * 送出去的只有代號和一個 id（角色或定位），不送文字；伺服器（server/draft.js）和瀏覽器（public/js/pickteam.js）用同一份把它變成字。
 * 「收到」「不要」直接用 V0.42 的那兩句（shared/lines.js 的 KINDS）。電腦怎麼回在 server/draft.js，進場前的評估在 server/draft-eval.js。
 *
 * ASK 的每一筆：id、arg（要再選什麼：'char' 角色、'role' 定位、'' 不用）、menu 選單上的字、say(名字) 說出口的整句、man: true = 只對真人說
 * 代號就是陣列的位置，只能往後加。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lines.js'));
  else { root.PA = root.PA || {}; root.PA.PICKLINES = factory(root.PA.LINES); }
})(typeof self !== 'undefined' ? self : this, function (LINES) {
  'use strict';
  var word = function (id) { return LINES.KINDS[LINES.CODE[id]].saw; };
  var ASK = [null,
    { id: 'char', arg: 'char', menu: '你換成（角色）…', say: function (n) { return '你換成' + n; } },
    { id: 'role', arg: 'role', menu: '你換成（定位）…', say: function (n) { return '你換成' + n + '定位'; } },
    { id: 'lack', arg: 'role', menu: '我們缺…', say: function (n) { return '我們缺' + n; } },
    { id: 'mine', arg: 'char', menu: '我要玩…，你換一個', say: function (n) { return '我要玩' + n + '，你換一個'; } },
    { id: 'done', arg: '', menu: '就這樣，確認', say: function () { return '就這樣，確認'; } },
    { id: 'aye', arg: '', menu: word('aye'), man: true, say: function () { return word('aye'); } },
    { id: 'nope', arg: '', menu: word('nope'), man: true, say: function () { return word('nope'); } }
  ];
  var CODE = {}; ASK.forEach(function (a, i) { if (a) { a.code = i; CODE[a.id] = i; } });
  return { ASK: ASK, CODE: CODE, SECS: 60 };      // SECS：選角最多幾秒
});
