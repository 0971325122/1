/*
 * PIXEL ARENA V0.55 - 選角畫面的重點資訊：每個角色一句話玩法、難度、輸出／控制／輔助、代表色
 *
 * 只放「別的檔案算不出來」的東西：生命、速度直接看 shared/characters.js 的數值（bars() 換算成 0～1），定位在 shared/roles.js，
 * 技能和完整數值用圖鑑的內容。瀏覽器和 Node 都能載入（test/pick.js 檢查每個正式角色都有寫）。
 *
 * ---- 新增一個正式角色要補什麼 ----
 *   DATA 加一筆：
 *     play  一句話玩法，20 個字以內
 *     hard  難度 1～3（顆星）
 *     dmg / ctl / sup   輸出、控制、輔助 1～5
 *     tone  選角畫面整個場景共用的那一條低彩度色階往哪個顏色帶；key = 唯一鮮明的代表色
 *   還要一起做選角動畫（使用者的規定）。沒有寫的角色（測試用角色）照 GUESS 顯示，不列一句話和難度。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.PickInfo = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DATA = {
    vampire: { play: '越吸血越強，太久沒見血會變弱', hard: 2, dmg: 4, ctl: 2, sup: 1, tone: '#7a2a34', key: '#e0243c' },
    wendigo: { play: '舉盾走在最前面，吃掉越多人越強', hard: 1, dmg: 3, ctl: 3, sup: 2, tone: '#5f86a8', key: '#9fe0ff' },
    lich: { play: '躲在後面放大範圍法術，被貼近就危險', hard: 3, dmg: 4, ctl: 5, sup: 2, tone: '#3f7f74', key: '#4df0c0' },
    dullahan: { play: '騎馬衝散人群，砍完就走', hard: 2, dmg: 4, ctl: 3, sup: 1, tone: '#3a5a94', key: '#5fb4ff' },
    succubus: { play: '先魅惑再用技能收頭，階段越高越可怕', hard: 2, dmg: 3, ctl: 5, sup: 1, tone: '#7d4478', key: '#ff6fb5' },
    marksman: { play: '站定慢慢瞄準，子彈能飛到戰場任何地方', hard: 3, dmg: 5, ctl: 1, sup: 1, tone: '#2f3f70', key: '#5a8cff' },
    skinwalker: { play: '剝下別人的皮混進人群，從背後下手', hard: 3, dmg: 3, ctl: 2, sup: 1, tone: '#8f846c', key: '#e8dcb8' },
    yulefiend: { play: '先放好煙囪和假禮物，再把人引進來', hard: 2, dmg: 3, ctl: 4, sup: 1, tone: '#7c2c2a', key: '#ff3b30' },
    miko: { play: '和魂封路淨化，荒魂換成近身爆發', hard: 3, dmg: 4, ctl: 4, sup: 3, tone: '#96483a', key: '#ff5a3c' },
    fortuna: { play: '用絲線連住隊友，替他們擋下致命傷', hard: 3, dmg: 2, ctl: 3, sup: 5, tone: '#8a7038', key: '#f2c037' },
    phantom: { play: '每次出手換一種武器，滑步貼近再收割', hard: 3, dmg: 5, ctl: 2, sup: 1, tone: '#80808a', key: '#f4f0e6' },
    goliath: { play: '走最慢、一刀最痛，靠隊友把人按住', hard: 2, dmg: 5, ctl: 3, sup: 2, tone: '#8a5a34', key: '#ff8a3c' },
    conductor: { play: '登上指揮台演奏，讓全隊一起變強', hard: 3, dmg: 1, ctl: 3, sup: 5, tone: '#7c879a', key: '#e6ecf8' },
    banshee: { play: '普攻把蝴蝶掛到人身上，再用技能引爆', hard: 2, dmg: 4, ctl: 3, sup: 1, tone: '#5c7c94', key: '#bfe6ff' },
    happyrose: { play: '快感疊三層，C 殺一個或 R 亂一群', hard: 2, dmg: 3, ctl: 5, sup: 1, tone: '#7a2a34', key: '#ff8fb0' },
    lindworm: { play: '把身體橫在路上擋人，靠手長和硬撐住', hard: 1, dmg: 2, ctl: 4, sup: 3, tone: '#3f5a3a', key: '#7fd04a' },
    hound: { play: '躲在隊友後面開火，放煙牆、把人載走', hard: 3, dmg: 4, ctl: 2, sup: 4, tone: '#4b4e57', key: '#5cff7a' },
    damagecontrol: { play: '閃過去電暈再抓來劈，隊友殘血就治療', hard: 2, dmg: 5, ctl: 3, sup: 3, tone: '#3a3c4a', key: '#e5484d' },
    ruyi: { play: '不能攻擊，用寶珠護全隊，必要時犧牲自己', hard: 3, dmg: 1, ctl: 1, sup: 5, tone: '#4a5f80', key: '#8ab8ee' },
    imperial: { play: '舉盾把子彈全拉過來，蓄力衝進人堆', hard: 2, dmg: 3, ctl: 4, sup: 5, tone: '#3a3e4a', key: '#ff5a3c' },
    lunarknight: { play: '舉盾吸收法術，強光打斷施法，長槍穿牆', hard: 3, dmg: 3, ctl: 4, sup: 3, tone: '#3b3f4a', key: '#cfe3ff' }
  };
  var GUESS = { play: '', hard: 0, dmg: 0, ctl: 0, sup: 0, tone: '#5c5a68', key: '#c9c6d2' };
  function clamp(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  // 五條長條 0～1。生命照倍數算（70 = 最短、300 = 滿）：差 30 對血薄的人比較有感；速度 40～104 px/s
  function bars(c) {
    var q = DATA[c.id] || GUESS, s = c.stats;
    return [
      { id: 'hp', name: '生命', v: 0.12 + 0.88 * clamp(Math.log(s.hp / 70) / Math.log(300 / 70)), num: s.hp },
      { id: 'spd', name: '速度', v: 0.08 + 0.92 * clamp((s.speed - 40) / 64), num: s.speed },
      { id: 'dmg', name: '輸出', v: q.dmg / 5 }, { id: 'ctl', name: '控制', v: q.ctl / 5 }, { id: 'sup', name: '輔助', v: q.sup / 5 }
    ];
  }
  return { DATA: DATA, bars: bars, has: function (id) { return DATA.hasOwnProperty(id); }, get: function (id) { return DATA.hasOwnProperty(id) ? DATA[id] : GUESS; } };
});
