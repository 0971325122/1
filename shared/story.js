/*
 * PIXEL ARENA - 劇本模式（V0.13）：伺服器與瀏覽器都要用到的設定
 *   SCRIPTS  有哪些劇本（大廳照這裡列）。scenes = 可以從哪裡開始（玩到過才會在大廳出現；第一個是從頭）
 *   POSE     演員的姿勢代號（快照 sy.hd）；畫法在 public/js/garrison.js
 * 劇本怎麼演在 server/story.js、server/story-winter.js；專用的地圖在 shared/pass.js。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.STORY = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SCRIPTS = {
    winter: {
      id: 'winter', name: '長冬', en: 'The Long Winter', map: 'pass',
      blurb: '大雪封山，北境的關隘裡，一小隊守軍等著冬天過去。',
      note: '可以一個人玩，也可以兩個人一起：先進去的是盾衛，後進去的是新兵。故事還沒寫完，目前是開頭的部分。',
      scenes: [
        { id: 'morning', name: '第一天早晨' },
        { id: 'patrol', name: '巡牆' },
        { id: 'supper', name: '晚飯' },
        { id: 'night', name: '深夜' },
        { id: 'wake', name: '醒來' }
      ]
    }
  };
  var POSE = {
    NONE: 0, SIT: 1, EAT: 2, CARRY: 3, SHOVEL: 4, LIE: 5, KNEEL: 6, WARM: 7,
    POUR: 8, STIR: 9, CUP: 10, HANDS: 11, WRITE: 12, HIT: 13, DRINK: 14
  };
  var ORDER = ['winter'];
  return { SCRIPTS: SCRIPTS, ORDER: ORDER, POSE: POSE, get: function (id) { return SCRIPTS.hasOwnProperty(id) ? SCRIPTS[id] : null; } };
});
