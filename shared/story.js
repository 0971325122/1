/*
 * PIXEL ARENA - 劇本模式（V0.13）：伺服器與瀏覽器都要用到的設定
 *   SCRIPTS  有哪些劇本（大廳照這裡列）。scenes = 可以從哪裡開始（玩到過才會在大廳出現；第一個是從頭）
 *   POSE     演員的姿勢代號（快照 sy.hd）；畫法在 public/js/garrison.js
 *   ITEM     手上拿的東西（sy.it）；MARK 地上的東西（sy.mk）；ACT 做一下就過去的動作（事件 'act'）；畫法在 public/js/garrison.js、public/js/frontier.js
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
      rev: 2,                                                // 場景重新排過就加一：瀏覽器裡照舊的排法記的進度不再用
      finale: 'bowl',                                        // 會用到收尾畫面的那一場（先把圖準備好）
      note: '可以一個人玩，也可以兩個人一起：先進去的是盾衛，後進去的是新兵。',
      scenes: [
        { id: 'morning', name: '第一天早晨' },
        { id: 'patrol', name: '巡牆' },
        { id: 'supper', name: '晚飯' },
        { id: 'night', name: '深夜' },
        { id: 'wake', name: '醒來' },
        { id: 'day2', name: '第二天早晨' },
        { id: 'post', name: '第二天下午' },
        { id: 'horn', name: '第二天入夜' },
        { id: 'pot', name: '第二天深夜' },
        { id: 'third', name: '第三天早晨' },
        { id: 'wall', name: '第三天下午' },
        { id: 'watch', name: '第三天入夜' },
        { id: 'late', name: '第三天深夜' },
        { id: 'fourth', name: '第四天早晨' },
        { id: 'shut', name: '第四天傍晚' },
        { id: 'listen', name: '第四天深夜' },
        { id: 'day3', name: '第五天清晨' },
        { id: 'knock', name: '第五天上午' },
        { id: 'gate', name: '第五天傍晚' },
        { id: 'bowl', name: '第五天夜裡' }
      ]
    },
    // V0.23～V0.28
    scrawl: {
      id: 'scrawl', name: '字很醜', en: 'Ugly Handwriting', map: 'pass',
      blurb: '一本病歷，一間醫務室，和一個很努力的人。',
      rev: 1, finale: '',
      note: '可以一個人玩，也可以兩個人一起：先進去的是軍醫，後進去的是新兵。',
      scenes: [
        { id: 'dawn', name: '三十天前' },
        { id: 'eaves', name: '三十天前，夜裡' },
        { id: 'clinic', name: '二十九天前' },
        { id: 'copy', name: '二十九天前，夜裡' },
        { id: 'rounds', name: '二十八天前' },
        { id: 'book', name: '八天前' },
        { id: 'door', name: '八天前，深夜' },
        { id: 'fever', name: '五天前，夜裡' },
        { id: 'slip', name: '五天前，天亮前' },
        { id: 'ward', name: '前一天' },
        { id: 'eve', name: '前一天，夜裡' },
        { id: 'roll', name: '當天' },
        { id: 'broth', name: '當天，晚上' },
        { id: 'deep', name: '當天，深夜' },
        { id: 'hush', name: '當天，半夜' }
      ]
    },
    // V0.70：solo = 只能一個人玩；plain = 沒有「結尾過場」的選項
    kannazuki: {
      id: 'kannazuki', name: '神無月', en: 'The Month Without Gods', map: 'shrine', solo: true, plain: true,
      blurb: '十月，眾神都去了出雲。山上的神社裡，只剩一位留下來看家。',
      rev: 1, finale: '',
      note: '一個人玩。每天一段，從十月一日到十月最後一夜。',
      scenes: [
        { id: 'kz1', name: '十月一日' },
        { id: 'kz1b', name: '十月一日，傍晚' },
        { id: 'kz2', name: '十月三日' },
        { id: 'kz2b', name: '十月三日，傍晚' },
        { id: 'kz3', name: '十月八日' },
        { id: 'kz3b', name: '十月八日，入夜' },
        { id: 'kz4', name: '十月十三日' },
        { id: 'kz4b', name: '十月十三日，夜裡' },
        { id: 'kz5', name: '十月二十日' },
        { id: 'kz5b', name: '十月二十日，傍晚' },
        { id: 'kz6', name: '十月二十七日' },
        { id: 'kz6b', name: '十月二十七日，入夜' },
        { id: 'kz7', name: '十月三十一日' },
        { id: 'kz7b', name: '十月三十一日，深夜' }
      ]
    }
  };
  var POSE = {
    NONE: 0, SIT: 1, EAT: 2, CARRY: 3, SHOVEL: 4, LIE: 5, KNEEL: 6, WARM: 7,
    POUR: 8, STIR: 9, CUP: 10, HANDS: 11, WRITE: 12, HIT: 13, DRINK: 14,
    SNOWED: 15, CLIMB: 16, PUSH: 17, COWER: 18, READ: 19, GROUND: 20,
    TOAST: 21, CHEER: 22, GULP: 23,
    PRONE: 24, LISTEN: 25, SEW: 26, PULL: 27,               // V0.23：趴著、貼著牆站、拿針、兩手舉過頭
    FEVER: 28, WOBBLE: 29,                                  // V0.24：躺著喘（手上的東西是 WRAP = 額頭上敷著布）、站不太穩
    COVER: 30,                                              // V0.25：躺著，被子拉到頭上
    // V0.70（圖在 public/js/shrinefolk.js）：掃地、跪坐、鞠躬、拍手、閉著眼、端著托盤、抱著鏡子、跳舞、舉著御幣、晾東西、繫繩子、擦、坐在地上哭、驚嚇、吃東西、撲過來
    SWEEP: 31, SEIZA: 32, BOW: 33, CLAP: 34, SENSE: 35, TRAY: 36, MIRROR: 37, DANCE: 38, SCAN: 39, HANG: 40, ROPE: 41, WIPE: 42, WEEP: 43, STARTLE: 44, MUNCH: 45, LUNGE: 46
  };
  var ITEM = {
    NONE: 0, SWORD: 1, SPEAR: 2, AXE: 3, CLEAVER: 4, LADLE: 5, STOOL: 6, BAR: 7,
    PACK: 8, PLANK: 9, BOWL: 10, BOOK: 11, JERKY: 12, MUG: 13,
    ROLL: 14, BASIN: 15, SALVE: 16, WRAP: 17,               // V0.23：一大捲布、一盆熱水、小藥罐、一小包布
    SNOW: 18,                                                // V0.24：一盆雪
    CART: 19, BOOTS: 20                                      // V0.25：推著一台車、抱著一雙靴子
  };
  var MARK = { BOWL: 1, DENT: 2, BOOK: 3, SCRAPE: 4, BLOOD: 5, TABLE: 6, STOOL: 7, PLANKS: 8, EMPTY: 9, GEAR: 10,
    GLASS: 11, STAND: 12, NOTE: 13, STEAM: 14, BROTH: 15, COT: 16, SPLIT: 17,
    AJAR: 18, SHUT: 19, LIT: 20, VIALS: 21, ROLL: 22, HOLE: 23, DEEP: 24, LAID: 25, MOUND: 26, TUB: 27, TRAY: 28, PUDDLE: 29, WRAP: 30, SNOW: 31, CANDLE: 32, BOOTS: 33, CART: 34 };      // 牆上的鏡子、小桌和本子、門邊的紙條、冒著熱氣的鍋、打開的鍋、掀開的被子、斷掉的床板；V0.23：開著、關著、亮著的窗，空瓶子、一捲布、挖了一點、挖深了、放進去了、蓋起來了、水盆、托盤、窗邊飄進來的雪、一小包布；V0.24：一盆雪、一支蠟燭；V0.25：一雙靴子
  // V0.23 特寫（快照 sy.cu，第幾種；畫法在 public/js/closeup.js）
  var SHOT = { HANDS: 1, MIRROR: 2, WRITE: 3, PAGE: 4, BOOK: 5, CUT: 6, FEVER: 7, SLIP: 8, VIGIL: 9, PANE: 10, BOWL: 11, HAND: 12, ROOM: 13, FADE: 14, LEDGER: 15 };      // V0.24：躺著的人的臉、一張字條；V0.25：另一個躺著的人、從窗戶看出去
  var ACT = { STRIKE: 1, KNOCK: 2, SHOVE: 3, FALTER: 4 };                  // V0.28：手抬起來，又放下
  // 收尾時蓋住整個畫面的圖（快照 sy.vs，第幾種）；SHOW = 每一種伺服器等幾秒（要比 public/js/vista.js 的 LENGTH 長一點）
  var VISTA = { ROAD: 1, CLOSE: 2, GLASS: 3, GLASS_EVEN: 4, COVER: 5, COVER_EVEN: 6, FEAST: 7 };
  var SHOW = [0, 9.2, 13.4, 15, 11, 19, 14, 34];
  // 結尾過場的選項：每個人各用自己的（存在瀏覽器的設定 ending，大廳和設定視窗都改得到；進場後送給伺服器）。第一個是預設；tips = 選了那一個才多顯示的一句
  var CLOSING = {
    name: '結尾過場', list: [['full', '完整'], ['mild', '溫和']], note: '溫和：適合不想被嚇到的人',
    tips: { mild: '在特殊橋段時請依據引導進行選擇' }
  };
  /*
   * V0.70：蓋住整個畫面、一格一格畫的過場（快照 sy.kz.film = [哪一種, 參數, 第幾次]；畫法在 public/js/kannaart.js）。REEL = 每一種幾秒（伺服器等這麼久）；skip = 可以跳過
   */
  var FILM = { OPEN: 1, BURN: 2, PAGES: 3, RING: 4, FAR: 5, HOME: 6, SEAT: 7, WHITE: 8 };
  var REEL = [0, 46, 1.5, 9.5, 8.5, 6, 31, 24, 15], SKIP = { 1: 1, 3: 1 };
  var ORDER = ['winter', 'scrawl', 'kannazuki'];
  return { SCRIPTS: SCRIPTS, FILM: FILM, REEL: REEL, SKIP: SKIP, ORDER: ORDER, POSE: POSE, ITEM: ITEM, MARK: MARK, ACT: ACT, SHOT: SHOT, VISTA: VISTA, SHOW: SHOW, CLOSING: CLOSING, get: function (id) { return SCRIPTS.hasOwnProperty(id) ? SCRIPTS[id] : null; } };
});
