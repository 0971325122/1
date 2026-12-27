/*
 * PIXEL ARENA - 歌劇院（V0.54，對戰地圖；伺服器與瀏覽器共用）
 *
 * 演出進行到一半，人突然全部不見了。左右對稱：只寫左半邊，名字有 M 的工具會自動在右半邊放一份鏡射的。
 *
 *   北   後台走道（y 1～3）→ 佈景區（y 5～7，窄）→ 舞台（y 9～15）→ 樂池（y 17～19，下沉）
 *   中   觀眾席大廳（x 10～57、y 21～35），正中央上方是大水晶燈
 *   東西 各四間包廂（x 5～8）：一邊有門通側廊；面向大廳那一邊兩端是欄杆（子彈過得去、人過不去）、中間是開口，看得到也走得下去；包廂之間也相通
 *   南   入口大廳（y 37～44）：衣帽間在左、售票處在右
 *   外圈 側廊 x 1～3、x 64～66，加上後台走道和入口大廳，繞得成一整圈
 *
 * 地磚字元（擋不擋人照 shared/map.js 的規則）：
 *   擋人：'X' 外框  '#' 牆  '~' 欄杆、舞台的邊、樂池的邊、寄物的櫃台（擋人、不擋子彈）
 *   可以走：'r' 大廳的地毯  'a' 走道的地毯  'w' 舞台的木地板  'd' 後台的木板  'q' 樂池  't' 階梯
 *           'b' 包廂  'h' 側廊  'm' 入口大廳的大理石  'k' 道具間、化妝間、衣帽間、售票處
 * 畫法在 public/js/operahouse.js。
 *
 * opera（這張地圖才有的規則，單位 px、秒；伺服器在 server/opera.js 用、夢魘在 server/mind-opera.js、畫面在 public/js/operahouse.js）：
 *   lamp    大水晶燈：x, y 位置、hp 耐久、r 多近算飛過它（子彈、法術、投擲物）、sway / snap 剩幾成開始搖晃、鏈條斷裂、
 *           fall 落地要幾秒、hitR / hitDamage 直接砸中、splashR / splashDamage 濺射、wreck 殘骸留幾秒、back 落地後幾秒換一盞新的、lower 新的降下來要幾秒、
 *           body 殘骸的大小（十字形的兩塊）
 *   mask    半邊面具：armor 特殊護甲、first 開場幾秒後第一個、again 被撿走後（和第二個）隔幾秒、max 場上最多幾個、spots 可能出現的位置
 *   areas   各區域的名字和範圍（格；俯視圖、測試用）
 *   hall    大廳的範圍（水晶燈掉下來之後變暗的地方）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.MAP_OPERA = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var W = 68, H = 46, T = 16;
  var LAMP = [34, 28.5];
  // 半邊面具可能出現的位置（左半邊；中線上的只有一個）
  var SPOTS = [
    6.6, 6.4, /* 道具間 */ 21.5, 6.6, /* 佈景區 */ 24, 12.4, /* 舞台 */ 23, 18.6, /* 樂池 */ 11.9, 18, /* 階梯 */
    13, 28.5, 22, 24.8, 22, 32.2, /* 大廳 */ 6.9, 18.6, 6.9, 23.6, 6.9, 28.6, 6.9, 33.6, /* 包廂 */
    2.2, 18, 2.2, 39.2, /* 側廊 */ 11.6, 42.4, /* 衣帽間 */ 24.5, 39.2 /* 入口大廳 */
  ], MID = [34, 2.4, 34, 13.6, 34, 39.6];
  var spots = [], i;
  for (i = 0; i < SPOTS.length; i += 2) spots.push({ x: SPOTS[i] * T, y: SPOTS[i + 1] * T }, { x: (W - SPOTS[i]) * T, y: SPOTS[i + 1] * T });
  for (i = 0; i < MID.length; i += 2) spots.push({ x: MID[i] * T, y: MID[i + 1] * T });

  var opera = {
    lamp: {
      x: LAMP[0] * T, y: LAMP[1] * T, hp: 200, r: 46, sway: 0.5, snap: 0.25,
      fall: 0.6, hitR: 40, hitDamage: 130, splashR: 160, splashDamage: 40, knock: 260,
      wreck: 15, back: 75, lower: 4, body: [[46, 26], [26, 46]]
    },
    mask: { armor: 30, first: 20, again: [30, 45], max: 2, spots: spots },
    hall: { x0: 10, y0: 21, x1: 57, y1: 35 },
    areas: [
      { id: 'back', name: '後台走道', x0: 1, y0: 1, x1: 66, y1: 3 }, { id: 'props', name: '道具間', x0: 5, y0: 5, x1: 12, y1: 12 }, { id: 'dress', name: '化妝間', x0: 55, y0: 5, x1: 62, y1: 12 },
      { id: 'dock', name: '佈景區', x0: 14, y0: 5, x1: 53, y1: 7 }, { id: 'stage', name: '舞台', x0: 14, y0: 9, x1: 53, y1: 15 }, { id: 'pit', name: '樂池', x0: 14, y0: 17, x1: 53, y1: 19 },
      { id: 'stairW', name: '左階梯', x0: 10, y0: 14, x1: 13, y1: 20 }, { id: 'stairE', name: '右階梯', x0: 54, y0: 14, x1: 57, y1: 20 },
      { id: 'hall', name: '觀眾席大廳', x0: 10, y0: 21, x1: 57, y1: 35 },
      { id: 'w1', name: '西包廂一', x0: 5, y0: 17, x1: 8, y1: 20 }, { id: 'w2', name: '西包廂二', x0: 5, y0: 22, x1: 8, y1: 25 }, { id: 'w3', name: '西包廂三', x0: 5, y0: 27, x1: 8, y1: 30 }, { id: 'w4', name: '西包廂四', x0: 5, y0: 32, x1: 8, y1: 35 },
      { id: 'e1', name: '東包廂一', x0: 59, y0: 17, x1: 62, y1: 20 }, { id: 'e2', name: '東包廂二', x0: 59, y0: 22, x1: 62, y1: 25 }, { id: 'e3', name: '東包廂三', x0: 59, y0: 27, x1: 62, y1: 30 }, { id: 'e4', name: '東包廂四', x0: 59, y0: 32, x1: 62, y1: 35 },
      { id: 'sideW', name: '西側廊', x0: 1, y0: 4, x1: 3, y1: 44 }, { id: 'sideE', name: '東側廊', x0: 64, y0: 4, x1: 66, y1: 44 },
      { id: 'coat', name: '衣帽間', x0: 5, y0: 41, x1: 13, y1: 44 }, { id: 'ticket', name: '售票處', x0: 54, y0: 41, x1: 62, y1: 44 }, { id: 'foyer', name: '入口大廳', x0: 4, y0: 37, x1: 63, y1: 44 }
    ]
  };

  return {
    id: 'opera', name: '歌劇院', theme: 'opera', W: W, H: H, base: 'h', opera: opera,
    build: function (h) {
      var fill = h.fill, obj = h.obj;
      function fillM(x0, y0, x1, y1, c) { fill(x0, y0, x1, y1, c); fill(W - 1 - x1, y0, W - 1 - x0, y1, c); }
      function objM(type, cx, cy, w, hh, v, v2) { obj(type, cx, cy, w, hh, v || 0); obj(type, W - cx, cy, w, hh, v2 === undefined ? v || 0 : v2); }
      function supplyM(x, y) { h.supply(x, y); h.supply(W - x, y); }
      function spawnM(x, y) { h.spawn(x, y); h.spawn(W - x, y); }
      function itemM(k, pts) { for (var i = 0; i < pts.length; i += 2) { h.item(pts[i], pts[i + 1], k); h.item(W - pts[i], pts[i + 1], k); } }
      var i, y;

      // ================================================================ 牆和地板
      fill(4, 4, W - 5, H - 2, '#');                   // 中間整塊先當實心，再把房間挖出來；外圈（側廊、後台走道）留著 'h'
      fill(1, 1, W - 2, 3, 'd');                       // 後台走道
      // ---- 後台：道具間（左）、化妝間（右）、佈景區 ----
      fillM(5, 5, 12, 12, 'k');
      fillM(8, 4, 9, 4, 'd'); fillM(4, 7, 4, 8, 'h'); fillM(13, 9, 13, 10, 'd');       // 門：後台走道、側廊、舞台側翼
      fill(14, 5, W - 15, 7, 'd');
      fillM(17, 4, 18, 4, 'd'); fillM(29, 4, 30, 4, 'd');                             // 佈景區通後台走道
      fillM(14, 8, 16, 8, 'd'); fillM(25, 8, 27, 8, 'd');                             // 佈景區通舞台
      // ---- 舞台、樂池、左右的階梯 ----
      fill(14, 9, W - 15, 15, 'w');
      fillM(4, 14, 9, 15, 'h');                        // 側廊通舞台兩側的短走道
      fillM(10, 14, 13, 20, 't');
      fill(14, 16, W - 15, 16, '~');                   // 舞台的邊
      fill(14, 17, W - 15, 19, 'q');
      fill(14, 20, W - 15, 20, '~');                   // 樂池的圍欄
      // ---- 大廳 ----
      fill(10, 21, W - 11, 35, 'r');
      fillM(10, 21, 12, 35, 'a'); fill(32, 21, 35, 35, 'a'); fill(10, 27, W - 11, 29, 'a');
      // ---- 包廂：左右各四間 ----
      for (i = 0; i < 4; i++) {
        y = 17 + i * 5;
        fillM(5, y, 8, y + 3, 'b'); fillM(9, y, 9, y + 3, '~'); fillM(9, y + 1, 9, y + 2, 't'); fillM(4, y + 1, 4, y + 2, 'h');
        if (i) fillM(5, y - 1, 6, y - 1, 'b');         // 包廂之間的門
      }
      // ---- 入口大廳、衣帽間、售票處 ----
      fill(4, 37, W - 5, 39, 'm'); fill(15, 40, W - 16, 44, 'm');
      fillM(10, 36, 12, 36, 'a'); fill(31, 36, 36, 36, 'a');                          // 大廳的三道門
      fillM(5, 41, 13, 44, 'k'); fillM(4, 42, 4, 43, 'k'); fillM(14, 42, 14, 43, 'k');
      fillM(8, 40, 11, 40, '~');                       // 櫃台的窗口
      // ---- 外框 ----
      fill(0, 0, W - 1, 0, 'X'); fill(0, H - 1, W - 1, H - 1, 'X'); fill(0, 0, 0, H - 1, 'X'); fill(W - 1, 0, W - 1, H - 1, 'X');

      // ================================================================ 擺設
      // ---- 觀眾席：八排、中間和兩側有走道；正中央（水晶燈底下）是一條橫的走道 ----
      [23.4, 26.2, 30.8, 33.6].forEach(function (cy, n) { objM('seats', 16.6, cy, 112, 12, n); objM('seats', 27.6, cy, 118, 12, n + 1); });
      // ---- 樂池：樂器還留在座位上（都靠著舞台那一邊，南邊留一條路）----
      objM('stand', 17, 17.42, 26, 13, 0); objM('stand', 21.5, 17.42, 26, 13, 1); objM('stand', 26, 17.42, 26, 13, 2);
      obj('piano', 31.2, 17.5, 38, 16, 0); obj('harp', 36.2, 17.45, 18, 14, 0);
      // ---- 舞台：只有幾件道具，視野最開闊 ----
      objM('urn', 21, 10, 14, 14, 0); obj('throne', 34, 10.1, 22, 18, 0); objM('trunk', 28.4, 14.1, 24, 13, 0, 1);
      // ---- 佈景區：佈景板上下交錯，走起來要拐彎 ----
      objM('flat', 20, 5.45, 8, 14, 0); objM('flat', 23, 7.55, 8, 14, 1); objM('flat', 28.2, 7.55, 8, 14, 2); objM('flat', 32, 5.45, 30, 13, 3);
      // ---- 道具間（左）、化妝間（右）----
      obj('crates', 5.75, 9.6, 22, 30, 0); obj('rack', 11, 5.45, 40, 13, 0); obj('statue', 9.2, 9, 16, 16, 0); obj('crates', 11.6, 12.3, 36, 20, 1);
      obj('vanity', W - 5.5, 9.8, 14, 34, 0); obj('vanity', W - 11, 5.45, 40, 13, 1); obj('dress', W - 9.2, 9, 16, 16, 0); obj('rack', W - 11.6, 12.5, 36, 13, 1);
      // ---- 後台走道、側廊：靠牆的雜物、長椅、花盆 ----
      objM('trunk', 13, 1.45, 24, 13, 1, 0); objM('ropes', 24.5, 1.4, 14, 12, 0); objM('trunk', 31, 3.55, 24, 13, 0, 1);
      objM('urn', 1.45, 6.4, 13, 13, 1); objM('bench', 1.4, 15, 11, 34, 0); objM('urn', 3.55, 21.4, 13, 13, 1); objM('bench', 1.4, 26.4, 11, 34, 0); objM('urn', 3.55, 31.4, 13, 13, 1); objM('bench', 1.4, 38.4, 11, 34, 0);
      // ---- 包廂的椅子（靠著牆）----
      for (i = 0; i < 4; i++) objM('chair', 8.45, 17.45 + i * 5, 12, 12, i);
      // ---- 入口大廳 ----
      objM('column', 19, 41, 14, 14, 0); objM('column', 26, 41, 14, 14, 0); obj('statue', 34, 42.6, 22, 22, 1); objM('bench', 22.5, 44.6, 34, 11, 1);
      objM('column', 29.6, 37.5, 12, 14, 1); objM('urn', 15.45, 44.5, 13, 13, 0);
      obj('rack', 9, 44.45, 60, 13, 2); obj('booth', W - 9, 44.45, 60, 13, 0);

      // ---- 舞台兩側固定的布幕：擋視線，不擋子彈和人 ----
      h.veil(18, 12.5, 9, 112); h.veil(W - 18, 12.5, 9, 112);

      // ---- 水晶燈的殘骸：平常不在（off），掉下來才擋人，由 server/opera.js 開關 ----
      opera.lamp.body.forEach(function (b, n) { h.door('wreck' + n, 'wreck', LAMP[0], LAMP[1], b[0], b[1]); });

      // ================================================================ 補給、重生點
      supplyM(12.4, 7.3); supplyM(30.8, 21.5); supplyM(5.5, 35.45);
      spawnM(2, 2); spawnM(2, 11.5); spawnM(2, 23.6); spawnM(2, 34.4); spawnM(2, 43.4);
      spawnM(6.4, 12.2); spawnM(6, 43.2); spawnM(20, 2.6); spawnM(16, 18.4); spawnM(2, 28.9); spawnM(18.5, 43.4); spawnM(11.3, 33.2);

      itemM('weapon', [16, 12, 11.4, 23.6, 22, 28.5, 17, 38.4]);
      itemM('ammo', [16, 6.2, 22, 34.8]); h.item(34, 34.9, 'ammo');
      itemM('med', [10.8, 10.9, 28, 18.8, 6.8, 24.4, 25.4, 28.5]);
      itemM('armor', [30.5, 6.6]); h.item(34, 24, 'armor'); h.item(34, 33, 'armor');
      itemM('throw', [15.6, 14.4, 11.4, 25.6, 30.4, 28.5, 2.2, 31.4]);
    }
  };
});
