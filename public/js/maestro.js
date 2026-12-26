/*
 * PIXEL ARENA - 樂團指揮的角色圖（V0.47，角色資料 look.head = 'maestro' ＋ look.tall；角色「樂團指揮」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   銀灰色的短髮（從旋渦往四周梳，後頸剪得很短）；深藍燕尾服，背後兩片長長的燕尾，銀線滾邊；白背心、白領結、白手套；右手一支白色的細指揮棒。
 * 做法和 public/js/phantom.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 沒有任何一個方向是左右翻轉來的，所以指揮棒一定在右手。每一格都是重新擺、重新畫的，不是把同一張圖平移或縮放。
 * 腳下的指揮台、身後沒有臉的樂手不在這裡，在 public/js/ensemble.js。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Maestro.build(look) 回傳（格式和 PA.Tall.build() 一樣，另外多一張 tag）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { head, hand 右手, off 左手, tip 指揮棒尖 }, tag：1 = 銀灰頭髮、2 = 指揮棒、3 = 燕尾、4 = 白手套（測試用） }
 * 座標：f 往前、r 往右（他自己的右手邊）、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Maestro = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var UP = 0, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）：站著 6（棒子垂在身側，偶爾用棒尖點兩下掌心）　走路 6　揮棒 4（普攻：收、甩、過、收）　登台 4（低頭、整領結、兩手慢慢抬起來）
   *   台上等待 4（兩手停在胸前）　指揮 8（畫拍子：下、左、右、上，兩手一起動，燕尾跟著擺）　舉棒 3（從頭再奏：右手舉過頭，左手張開）　暈眩、倒下 4
   */
  var POSE = { IDLE: 0, WALK: 6, WAVE: 12, RISE: 16, READY: 20, BEAT: 24, HIGH: 32, FALL: 35 }, POSES = 39;
  var HAIR = 50, BATON = 51, TAIL = 52, GLOVE = 53, TAG = {}; TAG[HAIR] = 1; TAG[BATON] = 2; TAG[TAIL] = 3; TAG[GLOVE] = 4;

  function colorsOf(look) {
    var W = [255, 255, 255], skin = hex(look.skin || '#e8d2c2'), hair = hex(look.hair || '#b4bac6'), coat = hex(look.coat || '#1d2a4e'), line = hex(look.lining || '#c9d3e6'), white = hex(look.shirt || '#f4f5f8'), vest = hex(look.vest || '#e6eaf2'), pants = hex(look.pants || '#171c30'), shoe = hex(look.boots || '#0e1018');
    var C = {
      skin: [mul(skin, 0.62), mul(skin, 0.82), skin, mix(skin, W, 0.35)], hair: [mul(hair, 0.44), mul(hair, 0.7), hair, mix(hair, W, 0.55)],
      coat: [mul(coat, 0.55), [22, 32, 62], [40, 57, 104], [82, 106, 168]], tail: [mul(coat, 0.5), [18, 27, 54], [33, 48, 90], [66, 88, 146]], lapel: [[13, 17, 34], [24, 32, 60], [44, 58, 100], [104, 126, 184]],
      pants: [mul(pants, 0.6), pants, [36, 42, 68], [62, 70, 104]], shoe: [mul(shoe, 0.7), [26, 28, 40], [54, 58, 78], [150, 156, 184]],
      glove: [[158, 164, 182], [214, 218, 230], white, W.slice()], vest: [mul(vest, 0.6), mul(vest, 0.82), vest, W.slice()], baton: [[176, 182, 200], [226, 230, 240], W.slice(), W.slice()], cork: [[84, 62, 48], [132, 100, 76], [176, 140, 108], [214, 184, 150]]
    };
    C.sil = fixed(line.slice()); C.silD = fixed(mul(line, 0.62)); C.white = fixed(W.slice()); C.shirt = fixed(white.slice()); C.shirtD = fixed([186, 194, 212]); C.eye = fixed([20, 24, 40]); C.brow = fixed(mul(hair, 0.66)); C.shine = fixed(mix(hair, W, 0.75)); C.sheen = fixed([74, 98, 158]); C.part = fixed(mul(hair, 0.55)); C.btn = fixed(mix(line, W, 0.4));
    C.outline = [8, 10, 20];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  function leg(F, C, hip, q, s) {
    var kn = [hip[0] + 1.6 + q[0] * 0.42, s * (2.2 + (q[2] || 0) * 0.5), 6.6 + q[1] * 0.4], an = [q[0], s * (2.7 + (q[2] || 0)), 1.9 + q[1]];
    F.tube([hip[0], s * 1.8, hip[2]], kn, 1.9, 1.6, C.pants, 3); F.tube(kn, an, 1.6, 1.25, C.pants, 3);
    var toe = [an[0] + 3.6, an[1] + s * 0.5, Math.max(0.8, an[2] - 0.9)]; F.tube([an[0] - 1, an[1], Math.max(0.9, an[2] - 0.8)], toe, 1.35, 0.9, C.shoe, 4); F.dot([toe[0] - 0.9, toe[1], toe[2] + 1], fixed([176, 182, 206]), 4, 0.7);
  }
  // 袖子、銀袖扣、白手套
  function arm(F, C, sh, el, ha, pid) {
    F.tube(sh, el, 1.8, 1.5, C.coat, pid); var w = v3(el, ha, 0.7); F.tube(el, w, 1.5, 1.3, C.coat, pid); F.tube(w, v3(el, ha, 0.86), 1.45, 1.4, C.glove, GLOVE); F.dot([w[0], w[1], w[2] + 1.5], C.btn, 22, 1);
    F.ball(ha, [1.6, 1.55, 1.25], C.glove, GLOVE);
  }
  // 兩片燕尾：從腰後往後分開，尾端尖尖的。sw 往旁邊擺、bl 被帶起來多長、sp 分多開
  function tails(F, C, at, P) {
    // 腰後先是一整片，過了腰才從中間開衩：兩片靠得很近，只有甩起來的時候才分得開
    for (var s = -1; s <= 1; s += 2) {
      var g = 1.45 + P.sp * 0.35, a = [at[0], s * 1.9, at[2]], m = [at[0] - 4.6 - P.bl * 0.3, s * g + P.sw * 0.35, at[2] - 1.6 + P.bl * 0.2], e = [at[0] - 8.6 - P.bl * 0.8, s * (g - 0.1 + P.sp * 0.25) + P.sw, Math.max(2.2, at[2] - 4.4 + P.bl * 0.5)];
      F.tube(a, m, 2.5, 1.95, C.tail, TAIL); F.tube(m, e, 1.95, 0.95, C.tail, TAIL);
      F.line([m[0] - 0.6, m[1] + s * 1.5, m[2] + 1], [e[0] - 0.4, e[1] + s * 0.7, e[2] + 0.6], C.silD, 21, 0.8); F.line([e[0] - 0.7, e[1] + s * 0.7, e[2] + 0.6], [e[0] - 0.7, e[1] - s * 0.6, e[2] + 0.6], C.silD, 21, 0.8);      // 下襬的銀線
      F.dot([at[0] - 1.4, s * 1.5, at[2] + 2.4], C.btn, 21, 1.2);                                                                                 // 腰後兩顆銀扣
    }
    F.line([at[0] - 2.4, P.sw * 0.2, at[2] + 1.9], [at[0] - 6.4, P.sw * 0.7, at[2] - 0.6], C.lapel[0].fix ? C.lapel[0] : fixed(C.lapel[0].slice()), 21, 0.7);      // 開衩
  }
  // 頭：從正上方看是銀灰短髮，髮旋在後面一點，往四周一束一束；前面露出額頭、眉毛、鼻子
  function head(F, C, H, turn, k, shut, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    F.ball(at(2.5, 0, -0.7), [3.9, 3, 2.7], C.skin, 34); F.tube(at(5.4, 0, -1.1), at(6.2, 0, -1.5), 0.7, 0.5, C.skin, 34);
    for (i = -1; i <= 1; i += 2) { F.ball(at(0.3, i * 3.4, -1.2), [0.9, 0.7, 1.1], C.skin, 34); F.line(at(4.6, i * 0.9, 1.2), at(4.2, i * 2.1, 1.2), C.brow, 38, 2.6); if (!shut) F.dot(at(5.1, i * 1.5, 0.9), C.eye, 38, 2.8); }
    F.ball(at(-0.8, 0, 0.3), [3.6, 3.3, 3.1], C.hair, HAIR);
    // 旁分：分線在左邊，頭髮往右、往後梳，光落在左上
    F.tube(at(1.6, -1.8, 2.2), at(3.3, 1.2, 1.8), 1.1, 0.7, C.hair, HAIR); F.tube(at(1, 0.4, 2.5), at(2.7, 2.5, 1.5), 1.1, 0.5, C.hair, HAIR);
    F.line(at(2.8, -1.9, 2.4), at(-0.6, -1.7, 3.1), C.part, HAIR, 0.9);
    F.line(at(1.8, -0.7, 3), at(-1.6, -0.5, 3.4), C.shine, HAIR, 0.9); F.line(at(1.4, 0.9, 3), at(-0.6, 1.1, 3.1), C.shine, HAIR, 0.7);
    F.line(at(-2.4, 1.6, 2.6), at(-3.8, 0.8, 1.6), C.part, HAIR, 0.6); F.line(at(-2.4, -1.4, 2.6), at(-3.8, -0.8, 1.6), C.part, HAIR, 0.6);
    info.head = at(0, 0, 3);
  }
  // 指揮棒：軟木的握柄、白色的細桿；尖端一個亮點
  function baton(F, C, ha, tip, info) {
    var d = norm([tip[0] - ha[0], tip[1] - ha[1], tip[2] - ha[2]]);
    F.tube(along(ha, d, -1.8), along(ha, d, 1), 0.95, 0.8, C.cork, 24); F.tube(along(ha, d, 1), tip, 0.62, 0.5, C.baton, BATON); F.line(along(ha, d, 1), tip, C.white, BATON, 1.4); info.tip = tip;
  }

  // ---------------------------------------------------------------- 姿勢
  // 指揮的八格：右手、左手的位置和棒尖。畫的是「下、裡、外、上」四拍，每拍兩格
  var CR = [[[9, 4.4, 13], [16, 4.6, 7]], [[9.6, 3.6, 12], [16.6, 2, 8]], [[8.4, 1.6, 14], [13.6, -5, 12]], [[8, 3, 14.6], [14.4, -2.6, 13]], [[7.6, 8.4, 14.6], [12.4, 14.4, 12]], [[7.6, 7.6, 15.4], [13, 13, 14]], [[6, 6, 19], [9.8, 8.6, 25]], [[6.8, 5.4, 18], [11.6, 7, 23]]];
  var CL = [[8.6, -4.6, 12.4], [9, -3.8, 12], [7.6, -7.6, 13.6], [7.4, -7, 14], [6.8, -9, 14], [6.8, -8.2, 14.6], [5.4, -6.8, 18], [6, -6, 17]];
  function poseOf(i) {
    var P = { lean: 0, twist: 0, low: 0, feet: [[4.4, 0, 0.3], [4.6, 0, 0.3]], L: [[-0.6, -5.8, 13], [1.4, -5.9, 9.2]], R: [[-0.4, 5.9, 13], [1.6, 6.2, 9.4]], tip: [8.4, 8, 4.4], sw: 0, bl: 0, sp: 0.4, head: [0.7, 0, 6.4], turn: 0, k: i % 6, shut: false }, w, a, sn, cs;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i < POSE.WALK) {
      w = i; a = w / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); set({ sw: sn * 0.6, bl: cs * 0.3, shut: w === 3, turn: [0, 0.04, 0.1, 0.1, 0.02, -0.04][w] });
      P.L = [[1, -5.6, 13 + sn * 0.2], [5.8, -3.4 + cs * 0.1, 11 + sn * 0.2]]; P.R = [[0.6, 5.9, 13 + sn * 0.2], [6.2, 4.2, 11.4 + sn * 0.2]]; P.tip = w === 4 ? [6.4, -4.4, 12.6] : (w === 5 ? [8.6, -3.4, 14] : [10.6, -2.6 + sn * 0.5, 13 + cs * 0.3]);      // 棒子橫在身前，尖端搭著左手
    } else if (i < POSE.WAVE) {
      w = i - POSE.WALK; a = (w + 0.25) / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a);
      set({ k: w, feet: [[4.8 + sn * 4.4, Math.max(0, cs) * 1.8, 0], [4.8 - sn * 4.4, Math.max(0, -cs) * 1.8, 0]], lean: 1, twist: sn * 0.09, sw: -sn * 1.7, bl: 1.8 + Math.abs(cs) * 1.3, sp: 0.8 + Math.abs(sn) * 0.6, turn: -sn * 0.05 });
      P.L = [[0.2 + sn * 1.6, -5.9, 12.6], [2.6 + sn * 3.4, -5.8, 9.6]]; P.R = [[0.2 - sn * 1.6, 5.9, 12.8], [2.6 - sn * 3, 6.2, 10]]; P.tip = [-3.6 - sn * 3, 9.8, 5.6];
    } else if (i < POSE.RISE) {
      w = i - POSE.WAVE; set({ k: w * 2 + 1, lean: [-0.6, 1.8, 2, 0.6][w], twist: [0.34, -0.04, -0.34, -0.12][w], sw: [1.4, -0.8, -2.2, -0.8][w], bl: [0.4, 1.8, 1.8, 0.8][w], sp: 0.9, feet: [[3.2, 0, 0.5], [7.4, 0, 0.5]] });
      P.R = [[[0.4, 7.4, 14.6], [3.4, 9.4, 17]], [[4.6, 5.8, 14], [10, 4, 14]], [[4.8, 2.4, 14], [9, -2.6, 13]], [[3, 5, 13], [7.4, 2.8, 12]]][w]; P.tip = [[-3, 14.4, 20], [18.4, 4.6, 13], [13.4, -10.4, 11.6], [13, -2.6, 13]][w];
      P.L = [[[2, -5.8, 13], [5.4, -4.6, 11.4]], [[-0.6, -6.4, 13], [-1.8, -8.6, 11]], [[-1.2, -6.4, 13], [-3, -8, 11]], [[-0.4, -6, 13], [1, -7, 10]]][w];
    } else if (i < POSE.READY) {
      w = i - POSE.RISE; set({ k: w, turn: [0, 0.02, 0, 0][w], shut: w < 2, head: [[2.2, 0, 5.4], [1.4, 0, 6], [0.8, 0, 6.4], [0.6, 0, 6.5]][w], bl: [0, 0.2, 0.6, 1][w], sp: [0.4, 0.5, 0.9, 1.2][w] });
      P.R = [[[0.4, 5.9, 12.8], [4.6, 5, 9]], [[2.4, 5.4, 13.4], [5.6, 1.8, 14.6]], [[3, 6, 14], [7.4, 6, 14.4]], [[2.6, 6.8, 15.4], [7, 7.4, 17.4]]][w]; P.tip = [[9.6, 1.4, 3.6], [9.8, -2.4, 18], [14, 4, 12.4], [13, 7.6, 21]][w];
      P.L = [[[0.4, -5.9, 12.8], [4.6, -5, 9]], [[2.4, -5.4, 13.4], [5.6, -1.6, 14.4]], [[3, -6, 14], [7.2, -6, 13.4]], [[2.6, -6.8, 15], [6.8, -8, 16.4]]][w];
    } else if (i < POSE.BEAT) {
      w = i - POSE.READY; a = w / 4 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); set({ k: w, shut: w === 2, bl: 0.5 + cs * 0.3, sw: sn * 0.6, sp: 0.8, turn: sn * 0.03 });
      P.R = [[3, 5.8, 13.6 + sn * 0.2], [8, 4.4, 13 + sn * 0.3]]; P.tip = [14.8, 2.6 + sn * 0.6, 14 + sn * 0.5]; P.L = [[2.6, -5.8, 13.4 + sn * 0.2], [7.4, -5, 12.2 - sn * 0.3]];
    } else if (i < POSE.HIGH) {
      w = i - POSE.BEAT; var r = CR[w], l = CL[w]; set({ k: w, lean: [1.4, 1, 0.4, 0.2, 0.4, 0.2, -0.8, -0.4][w], twist: [0, 0.03, 0.22, 0.14, -0.2, -0.12, 0, 0][w], sw: [0, 0.4, 1.8, 1.4, -1.8, -1.2, 0, 0.2][w], bl: [2, 1.4, 1, 0.8, 1, 0.8, 0.2, 1][w], sp: [1.4, 1.2, 1, 0.9, 1, 0.9, 0.5, 1][w], turn: [0, 0.02, 0.14, 0.1, -0.14, -0.1, 0, 0][w], head: [[1.6, 0, 6], [1.2, 0, 6.2], [0.8, 0, 6.4], [0.7, 0, 6.4], [0.8, 0, 6.4], [0.7, 0, 6.4], [0.2, 0, 6.8], [0.5, 0, 6.6]][w] });
      P.R = [v3([0.4, 5, 14.4], r[0], 0.5).concat(), r[0]]; P.R[0][1] += 1.4; P.tip = r[1]; P.L = [v3([0.4, -5, 14.4], l, 0.5), l]; P.L[0][1] -= 1.4;
    } else if (i < POSE.FALL) {
      w = i - POSE.HIGH; set({ k: w * 2, lean: [-0.8, -1, -0.9][w], bl: [1, 2.4, 3][w], sp: [1.2, 1.8, 2.2][w], sw: [0, 0.5, -0.5][w], shut: true, head: [-0.2, 0, 6.8] });
      P.R = [[1.6, 5.8, 18], [3.4, 3.8, 24]]; P.tip = [[8.4, 0.4, 29], [5.6, 1.4, 33], [3, 0.6, 33]][w]; P.L = [[2, -7.4, 16.4], [5, -11, 17.4 + w * 0.3]];
    } else {
      w = i - POSE.FALL; set({ k: w });
      if (w === 0) set({ lean: -2.2, twist: 0.26, L: [[-0.4, -7, 15], [3, -10, 16]], R: [[-0.4, 7, 15], [3, 10, 16]], tip: [10, 14, 17], bl: -1.2, turn: -0.3, feet: [[7.4, 0, 0.8], [3.6, 0, 0.8]] });
      else set({ low: 6, lean: 1.8, shut: true, L: [[4, -6.2, 11], [7.4, -5, 5.6]], R: [[4, 6.2, 11], [7.8, 5.6, 5.6]], tip: [14, 9, 3], feet: [[6.4, 0, 2], [5.4, 0, 2.4]], head: [2.4, 0.4, 5], turn: 0.22, bl: 0.6, sp: 1.6, sw: 1 });
    }
    return P;
  }

  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.8 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.5, v[1], Math.max(2, v[2] - low)]; }
    var hip = [P.lean * 0.3 - 0.2, 0, 8.8 - low * 0.4];
    leg(E, C, hip, P.feet[0], 1); leg(E, C, hip, P.feet[1], -1);
    tails(E, C, [hip[0] - 0.6, 0, hip[2] + 1.6], P);
    E.tube(hip, up(0, 0, -1.2), 2.7, 3.1, C.coat, 8); E.ball(up(-0.4, 0, 0), [3.9, 4.8, 2.5], C.coat, 8);
    for (i = -1; i <= 1; i += 2) { E.ball(up(-0.1, i * 4.6, -0.1), [2.4, 2.1, 1.9], C.coat, 9); E.line(up(-1.2, i * 3.2, 1.9), up(1.2, i * 5, 1.4), C.sheen, 9, 0.8); }
    E.ball(up(2.5, 0, -0.4), [1.4, 1.7, 1.9], C.vest, 11);                                                                                           // 白背心
    E.line(up(3.6, -0.5, 1.2), up(2, -0.6, 2.3), C.shirt, 12, 1.5); E.line(up(3.6, 0.5, 1.2), up(2, 0.6, 2.3), C.shirt, 12, 1.5); for (i = -1; i <= 1; i += 2) { E.dot(up(3.8, i * 0.9, 1.7), C.white, 12, 2.2); E.dot(up(3.6, i * 1.7, 1.7), C.white, 12, 2.2); }      // 領結
    E.dot(up(3.8, 0, 1.7), C.shirtD, 12, 2.4);
    for (i = -1; i <= 1; i += 2) { E.line(up(3.2, i * 2.2, 1.2), up(0.6, i * 2.4, 2.3), C.silD, 12, 1.3); E.line(up(0.6, i * 2.4, 2.3), up(-1.8, i * 1.2, 2.2), C.sil, 12, 1.1); }                                       // 翻領的銀線，繞過後頸
    arm(E, C, up(0.4, -4.4, -0.3), lift(P.L[0]), lift(P.L[1]), 14); arm(E, C, up(0.4, 4.4, -0.3), lift(P.R[0]), lift(P.R[1]), 18);
    info.hand = lift(P.R[1]); info.off = lift(P.L[1]);
    baton(E, C, info.hand, lift(P.tip), info);
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P.turn, P.k, P.shut, info);
  }
  // 趴倒：臉朝下，兩片燕尾攤在背後，棒子脫手
  function drawFall(E, C, w, info) {
    var B = [1.6, 0.6][w];
    leg(E, C, [-3, 0, 3], [-9.4 - w, 0.2, 0.6 + w * 0.6], 1); leg(E, C, [-3, 0, 3], [-8 - w, 0.2, 1 + w], -1);
    tails(E, C, [-0.6, 0, 6 + B], { sw: [0.6, 1.8][w], bl: [0.4, 0][w], sp: [1.4, 2.6][w] });
    E.tube([-2, 0, 2.8 + B], [3.4, 0, 3.2 + B], 3.1, 3.6, C.coat, 8); E.line([-2, 0, 6.6 + B], [3, 0, 7 + B], C.sheen, 9, 1); for (var i = -1; i <= 1; i += 2) E.line([3.8, i * 2.4, 6 + B], [1, i * 3.2, 6 + B], C.silD, 9, 1);
    arm(E, C, [3.4, -4, 3.2 + B], [6.6 + w, -7.4, 2.8], [10.8 + w, -8 - w, 1.8], 14); arm(E, C, [3.4, 4, 3.2 + B], [7.4 + w, 6.4, 2.8], [12 + w, 5 + w, 1.8], 18); info.hand = [12 + w, 5 + w, 1.8]; info.off = [10.8 + w, -8 - w, 1.8];
    baton(E, C, [12 + w, 9 + w, 1.2], [14.6 + w * 0.6, 14, 1], info);
    head(E, C, [7.6, 0.4, 5.8 + B], 0.3 + w * 0.12, w, true, info);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };
  // kit 的 put 把不打光的顏色記成 99；這裡要認得出頭髮、指揮棒，所以記下來的還是原本的編號
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, hand: null, off: null, tip: null }, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      if (pose >= POSE.FALL + 2) drawFall(E, C, pose - POSE.FALL - 2, info); else drawStand(E, C, pose, info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.d[j] - F.d[i] > 2.4 && F.p[j] !== BATON) shade[i] = 1; }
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
        infoAll[dir].push({ head: pt(info.head), hand: pt(info.hand), off: pt(info.off), tip: pt(info.tip) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度, wave 揮棒之後幾秒, rise 指揮台升到幾成（0 ~ 1）, stage 在台上, beat 現在拍到哪裡（0 ~ 4，沒有在演奏 = 沒有這一項）,
   *                    high 舉棒之後幾秒, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; };
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.46 ? 2 : 3)));
    if (has(s.high)) return POSE.HIGH + (s.high < 0.14 ? 0 : 1 + (((s.high - 0.14) / 0.16 | 0) & 1));
    if (has(s.wave) && s.wave < 0.34) return POSE.WAVE + (s.wave < 0.05 ? 0 : (s.wave < 0.12 ? 1 : (s.wave < 0.22 ? 2 : 3)));
    if (has(s.rise)) return POSE.RISE + Math.max(0, Math.min(3, (s.rise * 4) | 0));
    if (has(s.beat)) return POSE.BEAT + ((Math.floor(s.beat * 2) % 8) + 8) % 8;
    if (s.stage) return POSE.READY + ((t / 0.4) | 0) % 4;
    if (s.moving) return POSE.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.09) | 0) % 6);
    return POSE.IDLE + ((t / 0.26) | 0) % 6;
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
