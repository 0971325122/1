/*
 * PIXEL ARENA - 快樂玫瑰的角色圖（V0.62，角色資料 look.head = 'rose' ＋ look.tall；角色「快樂玫瑰」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   一朵大紅花當頭——外圈十片花瓣、內圈七片比較亮的花瓣，一層疊一層，中間是黃色的花心，花心兩邊各一顆黑眼睛（帶一點白色的反光）。
 *   花底下沒有手腳，只有一條彎彎的綠色藤尾拖在身後，越往後越細，尾端捲起來；兩側長著一根一根白色的軟刺。整個浮在空中。
 * 做法和 public/js/banshee.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 每一格都是重新擺、重新畫的（花瓣開合、藤尾的彎法、軟刺的位置每一格都不一樣），不是把同一張圖平移或縮放。快感的小花瓣、技能的特效不在圖上，由 public/js/bloom.js 另外畫。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Rose.build(look) 回傳（格式和 PA.Tall.build() 一樣，另外多一張 tag）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { head 花心, tip 尾尖, eyeL, eyeR },
 *     tag：和 data 同樣大小，1 = 眼睛、2 = 軟刺、3 = 花心、4 = 花瓣、5 = 藤尾（測試用） }
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Rose = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, v3 = K.v3;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 9, RING = 15;
  /*
   * 姿勢（圖集的欄）：飄著 6（第 5 格眨眼）、移動 6、甩尾 4（往後捲、抽出去、掃過、收）、直刺 3（縮、刺到底、收）、笑 4、盯著人蓄力 4、花瓣炸開 2、倒下 4
   */
  var POSE = { IDLE: 0, MOVE: 6, WHIP: 12, THRUST: 16, LAUGH: 19, SWELL: 23, BURST: 27, FALL: 29 }, POSES = 33;
  var EYE = 50, THORN = 51, GLINT = 52, LID = 53, BLUSH = 54, PETAL = 20, PETAL2 = 21, CORE = 30, VINE = 10, TAG = {};
  TAG[EYE] = 1; TAG[GLINT] = 1; TAG[LID] = 1; TAG[THORN] = 2; TAG[CORE] = 3; TAG[PETAL] = 4; TAG[PETAL2] = 4; TAG[VINE] = 5; TAG[VINE + 1] = 5;

  function colorsOf(look) {
    var W = [255, 255, 255], red = hex(look.skin || '#d8303a'), redD = hex(look.hair || '#9c1f2a'), vine = hex(look.coat || '#5fae4c'), vineD = hex(look.lining || '#3d7a36'), core = hex(look.vest || '#f2b632'), thorn = hex(look.vestTrim || '#f4f7ea'), pink = hex(look.accent || '#ff8fb0');
    var C = {
      // [暗, 中, 亮, 反光]
      petal: [mul(redD, 0.78), redD, red, mix(red, W, 0.22)],                                   // 外圈
      petalB: [mul(redD, 0.62), mul(redD, 0.9), mul(red, 0.9), mix(red, W, 0.12)],               // 外圈隔一片暗一點：看得出一片一片
      inner: [redD, mul(red, 0.95), mix(red, W, 0.14), mix(red, W, 0.4)],                         // 內圈
      innerB: [mul(redD, 0.9), mul(red, 0.86), mix(red, W, 0.06), mix(red, W, 0.3)],
      core: [mul(core, 0.6), mul(core, 0.82), core, mix(core, W, 0.45)],
      vine: [mul(vineD, 0.7), vineD, vine, mix(vine, W, 0.3)], vineB: [mul(vineD, 0.6), mul(vineD, 0.9), mul(vine, 0.9), mix(vine, W, 0.18)]
    };
    C.eye = fixed([16, 12, 20]); C.glint = fixed([255, 255, 255]); C.lid = fixed(mul(redD, 0.5)); C.thorn = fixed(thorn.slice()); C.thornD = fixed(mix(thorn, vine, 0.35)); C.blush = fixed(pink.slice()); C.fleck = fixed(mix(red, W, 0.3));
    C.outline = [38, 14, 22];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 通過一串控制點的平滑曲線（Catmull-Rom），取 n 段
  function curve(pts, n) {
    var out = [], m = pts.length - 1, i, j;
    for (i = 0; i <= n; i++) {
      var t = i / n * m, s = Math.min(m - 1, Math.floor(t)), u = t - s, p0 = pts[Math.max(0, s - 1)], p1 = pts[s], p2 = pts[s + 1], p3 = pts[Math.min(m, s + 2)], q = [0, 0, 0];
      for (j = 0; j < 3; j++) q[j] = 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u * u + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u * u * u);
      out.push(q);
    }
    return out;
  }
  /*
   * 藤尾：沿著控制點畫一節一節的管子，越往後越細；每隔一節往兩側各長一根白色的軟刺（一左一右輪流長一點）。o = { k 第幾格（軟刺錯開）, fat 整條多粗, limp 軟刺垂下來 }
   */
  function tail(F, C, pts, o, info) {
    var c = curve(pts, 22), n = c.length - 1, i, fat = o.fat || 1;
    for (i = 0; i <= n; i++) { var rr = Math.hypot(c[i][0], c[i][1]); if (rr > 18.4) { c[i][0] *= 18.4 / rr; c[i][1] *= 18.4 / rr; } }      // 不超出格子（斜的方向也一樣）
    for (i = 0; i < n; i++) {
      var t = i / n, ra = (2.5 - 1.7 * t) * fat, rb = (2.5 - 1.7 * (i + 1) / n) * fat;
      F.tube(c[i], c[i + 1], ra, rb, (i >> 1) & 1 ? C.vine : C.vineB, VINE + ((i >> 1) & 1));
      if (i < 2 || i > n - 2 || (i + o.k) % 2) continue;
      var dx = c[i + 1][0] - c[i][0], dy = c[i + 1][1] - c[i][1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, sd, len = (2.9 - 1.5 * t) * (o.limp ? 0.7 : 1);
      for (sd = -1; sd <= 1; sd += 2) {
        var l2 = len * (((i >> 1) + (sd > 0 ? 1 : 0) + o.k) % 2 ? 1 : 0.72), A = [c[i][0] + nx * sd * ra * 0.7, c[i][1] + ny * sd * ra * 0.7, c[i][2] + 0.4], B = [c[i][0] + nx * sd * (ra + l2) - dx / L * 0.5, c[i][1] + ny * sd * (ra + l2) - dy / L * 0.5, c[i][2] - (o.limp ? 1.2 : 0.2)];
        F.line(A, B, function (q) { return q > 0.55 ? C.thorn : C.thornD; }, THORN, 0.6);
      }
    }
    info.tip = c[n];
  }
  /*
   * 花：H = 花心的位置。P = { turn 轉頭, open 花瓣張開多少（0 = 平常；正的往外伸、負的收起來）, flut 每一片各自的擺動, k 第幾格, back 被風往後吹, droop 垂下來, eyes: 0 張開 1 眨眼 2 笑 3 睜大, lose 掉了幾片 }
   */
  function flower(F, C, H, P, info) {
    var ct = Math.cos(P.turn), st = Math.sin(P.turn), i, k = P.k, NO = 10, NI = 7;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    // 花萼：花底下的一小圈綠
    F.ball(at(-1, 0, -4.2), [3.4, 3.4, 1.6], C.vineB, VINE);
    for (i = 0; i < NO; i++) {                             // 外圈
      if (P.lose && (i * 3 + 1) % NO < P.lose) continue;
      var a = (i + 0.5) / NO * TAU, c = Math.cos(a), s = Math.sin(a), w = Math.sin(k * 1.05 + i * 2.2) * P.flut, L = 8.4 + P.open * 1.6 + w - (c > 0 ? P.back * c * 1.6 : P.back * c * 1.3), dr = P.droop * (1 + 0.3 * Math.sin(i * 1.7));
      var A = at(c * 2.2, s * 2.2, -1.8 - dr * 0.3), B = at(c * L, s * L, -2.9 - dr * 1.6 + P.open * 0.3);
      F.tube(A, B, 2.2, 2.75, i & 1 ? C.petal : C.petalB, PETAL);
      F.dot(at(c * (L + 1.6), s * (L + 1.6), -2.6 - dr * 1.6), C.fleck, PETAL, 0.2);      // 花瓣尖上的一點亮
    }
    for (i = 0; i < NI; i++) {                             // 內圈：轉半片，比較亮、比較高
      if (P.lose && (i * 2) % NI < P.lose - 1) continue;
      var a1 = (i + 0.15) / NI * TAU + 0.2, c1 = Math.cos(a1), s1 = Math.sin(a1), w1 = Math.sin(k * 1.05 + i * 1.6 + 1) * P.flut * 0.7, L1 = 5.0 + P.open * 1.0 + w1 - P.back * c1 * 0.8, dr1 = P.droop * 0.7;
      F.tube(at(c1 * 1.2, s1 * 1.2, 0.1 - dr1 * 0.2), at(c1 * L1, s1 * L1, -0.7 - dr1 + P.open * 0.25), 1.7, 2.15, i & 1 ? C.inner : C.innerB, PETAL2);
    }
    F.ball(at(0.3, 0, 0.6), [2.5, 2.5, 1.9], C.core, CORE);                     // 黃色的花心
    F.dot(at(-0.5, -0.6, 2.7), fixed([255, 236, 170]), CORE, 0.3);
    // 眼睛：花心兩邊各一顆，稍微靠前
    for (i = -1; i <= 1; i += 2) {
      var ef = 1.7, er = i * 4.7, eu = 2.2, ea, eb;
      if (P.eyes === 1) F.line(at(ef - 0.2, er - 1.3, eu), at(ef - 0.2, er + 1.3, eu), C.eye, LID, 2.6);                                   // 眨眼：一條線
      else if (P.eyes === 2) { F.line(at(ef - 0.7, er - 1.5, eu), at(ef + 0.9, er, eu), C.eye, EYE, 2.6); F.line(at(ef + 0.9, er, eu), at(ef - 0.7, er + 1.5, eu), C.eye, EYE, 2.6); }      // 笑：彎起來
      else {
        var big = P.eyes === 3 ? 1.75 : 1.3;                                                                                                 // 一顆圓圓的黑眼睛
        for (ea = -big; ea <= big + 0.01; ea += 0.4) for (eb = -big; eb <= big + 0.01; eb += 0.4) if (ea * ea + eb * eb <= big * big + 0.1) F.dot(at(ef + ea, er + eb * 0.85, eu), C.eye, EYE, 2.6);
        F.dot(at(ef + big * 0.45, er - big * 0.4, eu), C.glint, GLINT, 3.4);                                                                 // 反光
      }
      if (P.eyes === 2 || P.eyes === 3) F.dot(at(ef - 1.6, er + i * 1.5, eu - 0.6), C.blush, BLUSH, 1.6);                                    // 臉紅
      if (i < 0) info.eyeL = at(ef, er, eu); else info.eyeR = at(ef, er, eu);
    }
    info.head = at(0, 0, 3);
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i) {
    var P = { H: [3.2, 0, 14.5], turn: 0, open: 0, flut: 0.45, back: 0, droop: 0, eyes: 0, k: i, lose: 0, fat: 1, limp: false, T: null }, w, a, sn, cs;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i < POSE.MOVE) {                                   // 飄著：頭上下浮、藤尾慢慢擺，尾端勾起來
      w = i; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ H: [3.2 + cs * 0.3, sn * 0.4, 14.5 + sn * 0.7], turn: sn * 0.07, open: cs * 0.25, eyes: w === 4 ? 1 : 0 });
      P.T = [[-1, 0, 10.5], [-7, 3.2 * sn, 8.6], [-12.5, -4.2 * Math.sin(a + 1.1), 6.8], [-17, 3.4 * Math.sin(a + 2.1), 5.4], [-19.5, 5.5 + 2 * cs, 4.8], [-16.2, 8.2 + 1.6 * cs, 4.6], [-14.2, 5.6 + 1.2 * cs, 4.9]];
    } else if (i < POSE.WHIP) {                            // 移動：頭往前傾，花瓣被風往後吹，藤尾拉直、一道波往後傳
      w = i - POSE.MOVE; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ H: [5.2, sn * 0.5, 14 + cs * 0.4], turn: -sn * 0.05, back: 0.85 + cs * 0.15, flut: 0.6 });
      P.T = [[0.5, 0, 10.5], [-6, 2.4 * sn, 8.8], [-11, 3.6 * Math.sin(a - 1.2), 7.2], [-16, 4.2 * Math.sin(a - 2.4), 5.8], [-19.6, 4.4 * Math.sin(a - 3.3), 5], [-21.6, 3.8 * Math.sin(a - 4), 4.6]];
    } else if (i < POSE.THRUST) {                          // 甩尾抽擊：往右後方捲 → 從右邊抽到前面 → 掃到左前 → 收回身後
      w = i - POSE.WHIP; set({ k: w * 3 + 1 });
      if (w === 0) { set({ turn: 0.22, H: [2.2, -0.6, 14.5], open: -0.3 }); P.T = [[-1, 0, 10.5], [-7, 5, 9.6], [-10.5, 12, 9.4], [-5.5, 17.6, 9.6], [1.5, 16.6, 9.8], [3.2, 12.4, 9.8]]; }
      else if (w === 1) { set({ turn: -0.16, H: [4.4, 0.6, 14.5], open: 0.5, back: 0.4 }); P.T = [[-1, 0, 10.5], [-5.5, 6.5, 10.2], [1, 14.6, 10.8], [10, 16, 11.2], [17.5, 11, 11.4], [21.4, 3.4, 11.4]]; }
      else if (w === 2) { set({ turn: -0.34, H: [4, 1, 14.5], open: 0.3 }); P.T = [[-1, 0, 10.5], [-6.5, 1, 10], [-5, -8.6, 10.4], [4, -15.4, 10.8], [13.4, -14.6, 11], [19.6, -8.2, 11]]; }
      else { set({ turn: -0.12, H: [3.2, 0.4, 14.5] }); P.T = [[-1, 0, 10.5], [-7.4, -4.4, 9.4], [-13.6, -8.6, 7.8], [-18.4, -4.6, 6.2], [-19.4, 2.2, 5.4], [-15.6, 4.8, 5]]; }
    } else if (i < POSE.LAUGH) {                           // 直刺：藤尾縮成一圈 → 從身邊筆直刺到最前面 → 抽回來
      w = i - POSE.THRUST; set({ k: w * 2 });
      if (w === 0) { set({ H: [1.6, 0, 14.8], open: -0.4, turn: 0.1 }); P.T = [[-1, 0, 10.5], [-8.4, 3.4, 9.4], [-11.4, -3.6, 8.8], [-6.2, -8.6, 8.8], [-0.4, -6.4, 9.2], [-2.2, -2.4, 9.4]]; }
      else if (w === 1) { set({ H: [4.8, 0.8, 14.2], open: 0.4, back: 0.5, turn: -0.08, eyes: 3 }); P.T = [[-1, 0, 10.5], [-8.6, -2, 9.6], [-7.2, -8, 9.6], [2.4, -8.4, 10.4], [12.6, -5, 11], [22.4, -1.2, 11.2]]; }
      else { set({ H: [3.6, 0.4, 14.5], open: 0.1 }); P.T = [[-1, 0, 10.5], [-8.6, -1, 9.4], [-10.6, -7.4, 8.8], [-3, -10.4, 9.2], [6.4, -8, 9.8], [11.6, -3.6, 10]]; }
    } else if (i < POSE.SWELL) {                           // 笑：整朵花一開一合、左右甩，眼睛彎起來，藤尾抖個不停
      w = i - POSE.LAUGH; var o1 = [1.1, -0.5, 1.4, -0.2][w], t1 = [0.26, -0.1, -0.28, 0.08][w];
      set({ k: w * 2 + 1, H: [3.2, t1 * 3, 14.5 + o1 * 0.6], turn: t1, open: o1, flut: 0.9, eyes: 2 });
      P.T = [[-1, 0, 10.5], [-6.6, 4.4 * t1 * 3, 9], [-11.4, -5.2 * t1 * 3 + 1, 7.4], [-15.6, 4.6 * t1 * 3 - 1, 6], [-18.6, -3.4 * t1 * 3, 5.2], [-16.4 + o1, 6.4 * t1 * 3 + 3, 5]];
    } else if (i < POSE.BURST) {                           // 蓄力：頭往前伸、盯著對方，花瓣一圈一圈脹，藤尾緊緊捲成一圈
      w = i - POSE.SWELL; a = w / 4 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ k: w * 2, H: [6 + cs * 0.4, 0, 14.2 + sn * 0.3], open: 0.5 + cs * 0.55, flut: 0.95, eyes: 3, fat: 1.06 });
      P.T = [[1.5, 0, 10.5], [-5.4, 2.4 + sn, 9.2], [-11.4, 6.4, 8], [-15.4, 1.4 + cs, 7], [-12.4, -4.4, 6.4], [-7.2, -2.6 - sn, 6.2], [-8.6, 1.4, 6.2]];
    } else if (i < POSE.FALL) {                            // 引爆：花瓣整圈往外炸開
      w = i - POSE.BURST; set({ k: w * 5 + 2, H: [3.2, 0, 15.4 - w * 0.8], open: w ? 1.5 : 2.5, flut: 1.2, eyes: 2 });
      P.T = w ? [[-1, 0, 10.5], [-7, 4, 9], [-12, 7.6, 7.6], [-17.4, 4.4, 6.2], [-18.6, -2.4, 5.4], [-14.6, -5.4, 5]] : [[-1, 0, 10.5], [-7, -3.4, 9.4], [-13, -6.6, 8.2], [-18.6, -2.4, 7], [-19.4, 4.6, 6.2], [-15.2, 7.4, 6]];
    } else {                                               // 倒下：往後一仰 → 花瓣垂下來 → 趴在地上、掉了幾片 → 攤平
      w = i - POSE.FALL; set({ k: w * 3, flut: 0.2 });
      if (w === 0) { set({ H: [1, 0, 15.6], turn: -0.3, open: 0.9, eyes: 3 }); P.T = [[-2.4, 0, 11], [-8.4, -4.4, 9.6], [-14.4, -2.4, 8], [-18.4, 3.6, 6.6], [-16.4, 8.6, 6]]; }
      else if (w === 1) { set({ H: [4.4, 0.6, 9.4], turn: 0.2, droop: 0.9, eyes: 1 }); P.T = [[0.4, 0.4, 6.4], [-6.4, 3.4, 5.4], [-12.4, 1.4, 4.4], [-17.4, -3.4, 3.6], [-20.4, -1.4, 3.2]]; P.limp = true; }
      else if (w === 2) { set({ H: [6, 0.8, 5.6], turn: 0.34, droop: 1.5, eyes: 1, lose: 2 }); P.T = [[1.4, 0.6, 3.4], [-5.4, 2.4, 3], [-11.4, -0.6, 2.8], [-16.4, -4.4, 2.6], [-20.6, -4.6, 2.4]]; P.limp = true; }
      else { set({ H: [6.6, 1, 4.4], turn: 0.4, droop: 1.9, open: 0.6, eyes: 1, lose: 4 }); P.T = [[2, 0.8, 2.8], [-5, 1.4, 2.6], [-11, -2.6, 2.4], [-16.6, -5.4, 2.3], [-21, -6.6, 2.2]]; P.limp = true; }
    }
    return P;
  }

  function draw(E, C, P, info) {
    tail(E, C, P.T, P, info);
    flower(E, C, P.H, P, info);
    if (P.lose) {                                          // 掉在旁邊的花瓣
      var sp = [[9.5, -8.5], [10.4, 7.6], [1.4, 12.6], [-3.6, -12.4]], i;
      for (i = 0; i < Math.min(sp.length, P.lose); i++) E.tube([P.H[0] + sp[i][0] - 1.4, P.H[1] + sp[i][1] - 0.6, 1.2], [P.H[0] + sp[i][0] + 1.4, P.H[1] + sp[i][1] + 0.6, 1.2], 1.5, 1.9, i & 1 ? C.petal : C.petalB, PETAL);
    }
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };
  // kit 的 put 把不打光的顏色記成 99；這裡要認得出眼睛、軟刺，所以記下來的還是原本的編號（見 banshee.js）
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, tip: null, eyeL: null, eyeR: null }, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      draw(E, C, poseOf(pose), info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.d[j] - F.d[i] > 1.5) shade[i] = 1; }      // 上面那一層壓下來的影子：看得出花瓣一層疊一層
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; var o1 = (dir * CELL + y) * w + pose * CELL + x, o4 = o1 * 4;
          if (F.d[i] > -1e8) {
            var sk = shade[i] ? 0.66 : 1; data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o1] = 1;
            tag[o1] = TAG[F.p[i] === 99 ? F.t[i] : F.p[i]] || 0;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1;
          }
        }
        var pt = function (p) { return p ? F.px(p) : null; };
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ head: pt(info.head), tip: pt(info.tip), eyeL: pt(info.eyeL), eyeR: pt(info.eyeR) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, whip 甩尾之後幾秒（whipLen 整下多長）, thrust 直刺之後幾秒, laugh 笑了幾秒, swell 正在蓄力, burst 引爆之後幾秒, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null && v >= 0; };
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.5 ? 2 : 3)));
    if (s.swell) return POSE.SWELL + ((t / 0.11) | 0) % 4;
    if (has(s.burst) && s.burst < 0.3) return POSE.BURST + (s.burst < 0.14 ? 0 : 1);
    if (has(s.thrust) && s.thrust < 0.34) return POSE.THRUST + (s.thrust < 0.05 ? 0 : (s.thrust < 0.2 ? 1 : 2));
    if (has(s.laugh) && s.laugh < 0.8) return POSE.LAUGH + ((s.laugh / 0.1) | 0) % 4;
    if (has(s.whip)) { var L = s.whipLen || 0.5, k = s.whip / L; if (k < 1) return POSE.WHIP + (k < 0.42 ? 0 : (k < 0.62 ? 1 : (k < 0.8 ? 2 : 3))); }
    return s.moving ? POSE.MOVE + ((t / 0.11) | 0) % 6 : POSE.IDLE + ((t / 0.22) | 0) % 6;
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
