/*
 * PIXEL ARENA - 聖誕魔人的角色圖（V0.21，角色資料 look.head = 'yulefiend' ＋ look.tall；角色「聖誕魔人」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是原創的：
 *   一頭高大的山羊角惡魔，彎角往兩旁、往後長，角上纏著一串壞掉的彩燈；長長的吻部、垂出來的長舌、一對黃眼睛；
 *   破爛的紅色聖誕袍，領口和袖口的白毛髒成灰黃，下襬撕成長短不一的布條，補著墨綠的補丁；底下是羊蹄；
 *   背上一個大麻袋，袋口的繩子勒在左肩、左手抓著——裡面有東西一直在頂；腰間掛著生鏽的鈴鐺；右手是一把樺樹枝。
 * 做法和 public/js/skinwalker.js 一樣（用它的 kit）：把身體拆成立體的形狀，擺好姿勢，朝 8 個方向各從正上方投影一次，高的蓋住低的，再打光、描框。
 * 每一格都是重新擺、重新畫的（麻袋的鼓包、舌頭、鈴鐺、布條每一格的位置都不一樣），不是把同一張圖平移或縮放。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Yulefiend.build(look) 回傳（格式和 PA.Tall.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢], info[方向][姿勢] = { head, eyes [兩隻], tip 樺樹枝的尾端, bell 鈴鐺, sack 麻袋中間, bulbs 角上的燈泡… } }
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：skin 毛皮、hair 鬃毛、coat 袍子、lining 髒掉的白毛、boots 羊蹄、pack 麻袋、trim 墨綠、accent 鈴鐺、sheath 角、glow 眼睛。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Yulefiend = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, sub = K.sub, v3 = K.v3, hash = K.hash;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var UP = 0, LIFT = 10, RING = 17;
  /*
   * 姿勢（圖集的欄）：
   *   0 ~ 5 站著（麻袋六格蠕動、舌頭晃、鈴鐺晃）　6 ~ 11 走路（六格）
   *   12 ~ 14 樺樹枝由右往左　15 ~ 17 由左往右　18 ~ 20 舉高重抽
   *   21 ~ 23 彎腰把東西放在地上（煙囪、禮物、陷阱）　24 ~ 27 拆禮物（拿在手上搖、扯緞帶、撕開、探頭看）
   *   28 ~ 31 聖誕驚魂夜（張開雙臂、仰頭長笑）　32 ~ 35 化成黑煙（從下面開始散；鑽出來的時候倒著播）　36 ~ 40 倒下
   */
  var POSE = { IDLE: 0, WALK: 6, LEFT: 12, RIGHT: 15, SMASH: 18, PUT: 21, OPEN: 24, NIGHT: 28, SMOKE: 32, FALL: 36 }, POSES = 41;

  function pal4(c, a, b, d, e) { return [mul(c, a), mul(c, b), mul(c, d), mul(c, e)]; }
  function colorsOf(look) {
    var W = [255, 255, 255], fur = hex(look.skin || '#6b5a55'), hair = hex(look.hair || '#2a2326'), red = hex(look.coat || '#a3212b'), wool = hex(look.lining || '#d9d2c4'),
      hoof = hex(look.boots || '#1d181b'), sack = hex(look.pack || '#6d5638'), green = hex(look.trim || '#1f4a38'), rust = hex(look.accent || '#b9823a'), horn = hex(look.sheath || '#c9b9a0'), glow = hex(look.glow || '#ffd24a');
    var C = {
      fur: pal4(fur, 0.34, 0.5, 0.68, 0.92), hair: pal4(hair, 0.6, 0.85, 1.15, 1.6),
      red: pal4(red, 0.42, 0.66, 0.98, 1.25), redD: pal4(red, 0.3, 0.48, 0.7, 0.86), wool: [mul(wool, 0.5), mul(wool, 0.72), mul(wool, 0.92), mix(wool, W, 0.3)],
      hoof: pal4(hoof, 0.8, 1.3, 2, 3), sack: pal4(sack, 0.48, 0.72, 1, 1.26), sackD: pal4(sack, 0.36, 0.54, 0.74, 0.92), green: pal4(green, 0.6, 0.95, 1.35, 1.8),
      rust: pal4(rust, 0.45, 0.72, 1, 1.4), horn: pal4(horn, 0.42, 0.64, 0.9, 1.12), hornD: pal4(horn, 0.3, 0.46, 0.64, 0.8), birch: [[120, 112, 104], [176, 168, 156], [222, 216, 204], [245, 241, 232]],
      smoke: [[16, 14, 20], [28, 25, 34], [44, 40, 52], [62, 58, 72]], box: pal4([176, 34, 44], 0.5, 0.78, 1, 1.25)
    };
    C.eye = fixed(glow.slice()); C.eyeL = fixed(mix(glow, W, 0.5)); C.dark = fixed([18, 10, 12]); C.tongue = fixed([206, 58, 84]); C.tongueD = fixed([146, 34, 58]); C.twig = fixed([112, 76, 58]); C.twigD = fixed([72, 48, 40]); C.twigL = fixed([188, 164, 142]);
    C.rope = fixed(mul(wool, 0.62)); C.thread = fixed([38, 28, 22]); C.mark = fixed([48, 42, 40]); C.leaf = fixed(mul(green, 1.7)); C.berry = fixed([226, 44, 52]); C.ribbon = fixed([232, 196, 92]); C.tooth = fixed(mix(wool, W, 0.3));
    C.bulb = [fixed([255, 86, 74]), fixed([96, 226, 130]), fixed([255, 214, 96])]; C.bulbOff = fixed([70, 62, 60]);
    C.outline = [12, 8, 10];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 羊腿：反折的膝、分成兩瓣的蹄
  function leg(F, C, s, g, hip, pid) {
    F.tube(hip, g.k, 2.3, 1.6, C.fur, pid); F.tube(g.k, g.a, 1.5, 1.1, C.hair, pid);
    for (var i = -1; i <= 1; i += 2) F.tube([g.a[0], g.a[1] + i * 0.7, g.a[2]], [g.a[0] + 2.8, g.a[1] + i * 1, g.a[2] - 0.6], 1.15, 0.8, C.hoof, pid + 1);
  }
  function legs(a, b) { return [{ k: [-3.4 + a * 0.5, -4.2, 7], a: [1.6 + a, -4.4, 1.6] }, { k: [-3.4 + b * 0.5, 4.2, 7], a: [1.6 + b, 4.4, 1.6] }]; }
  // 手臂：袍子的寬袖、髒白毛的袖口、毛手
  function arm(F, C, sh, el, ha, pid) {
    F.tube(sh, el, 3, 2.6, C.red, pid); F.tube(el, v3(el, ha, 0.62), 2.6, 2.4, C.red, pid);
    F.ball(v3(el, ha, 0.7), [2.5, 2.5, 2.1], C.wool, pid + 1); F.ball(ha, [1.9, 1.9, 1.6], C.fur, pid + 2);
  }
  // 一把樺樹枝：白樹皮的握把（黑色橫紋）、緞帶、散開的細枝。d 往哪個方向、bend 甩動時枝條往旁邊彎多少
  function rod(F, C, ha, d, bend, info) {
    d = norm(d);
    var sd = norm([-d[1], d[0], 0]), a = along(ha, d, -2.6), b = along(ha, d, 2.6), i;
    F.tube(a, b, 0.95, 1.1, C.birch, 30);
    F.dot(along(a, d, 1), C.mark, 30, 1.4); F.dot(along(a, d, 4.6), C.mark, 30, 1.5);
    F.line(along(b, sd, -1.2), along(b, sd, 1.2), C.berry, 31, 2.4); F.dot(along(b, sd, 1.9), C.berry, 31, 2.4);
    for (i = -2; i <= 2; i++) {
      var L = 9 - Math.abs(i) * 0.8 + (i & 1) * 1, m = along(along(b, d, L * 0.5), sd, i * 0.7 + bend * 0.8), e = along(along(b, d, L), sd, i * 1.0 + bend * 2.4);
      F.line(along(b, sd, i * 0.36), m, i & 1 ? C.twig : C.twigL, 32, 1.4); F.line(m, e, i & 1 ? C.twigD : C.twig, 32, 1.2);
      if (i === -2 || i === 2) F.dot(along(m, sd, i < 0 ? -0.9 : 0.9), C.twig, 32, 1.3);
    }
    info.tip = along(b, d, 7.6);
  }
  // 麻袋：k = 第幾格（0 ~ 5）；裡面的東西從不同的地方頂出來。grab = 左手抓著袋口的位置
  var LUMPS = [[[-3, -5, 1.4], [-2, 5, 0.6], [2, -1, 0.9]], [[-5, -3, 1.8], [0, 6, 1.1], [1, 1, 0.5]], [[-6, 1, 2], [2, 5, 1.6], [2, -4, 0.8]], [[-4, 4, 1.7], [-1, -6, 1], [3, 0, 1.5]], [[-1, 6, 2], [-5, -2, 1], [2, -4, 1.8]], [[2, 4, 1.2], [-3, -6, 1.9], [-5, 2, 1]]];
  function sack(F, C, O, grab, k, squash, info) {
    k = ((k | 0) % 6 + 6) % 6;
    var R = [7 + (k % 3 === 1 ? 0.5 : 0) + squash, 7.7 - (k % 3 === 1 ? 0.5 : 0) + squash, 7 - squash * 1.2], i, L = LUMPS[k];
    F.ball(O, R, function (n, P) { var q = P[1] - O[1] + (P[0] - O[0]) * 0.35; return n[2] < 0.25 || Math.abs(q - 3.4) < 0.35 ? C.sackD : C.sack; }, 9);
    for (i = 0; i < 3; i++) {                                              // 頂出來的鼓包
      var l = L[i]; F.ball([O[0] + l[0], O[1] + l[1], O[2] + R[2] * 0.42], [2.2 + l[2] * 0.55, 2.2 + l[2] * 0.5, 2.4 + l[2]], C.sack, 10 + i);
    }
    var h = L[k % 3], hx = O[0] + h[0], hy = O[1] + h[1], hu = O[2] + R[2];      // 隔著布按出來的手印（三根指頭）
    if (k & 1) for (i = -1; i <= 1; i++) F.line([hx - 1.4, hy + i * 1.3, hu], [hx + 0.6, hy + i * 1.1, hu], fixed(C.sack[3].slice()), 13, 2.6);
    // 補丁和縫線
    F.ball([O[0] - 1.6, O[1] + 1.8 - (k % 2) * 0.5, O[2] + R[2] * 0.62], [2, 1.7, 2.7], C.green, 14);
    F.dot([O[0] - 3.6, O[1] + 1.8, O[2] + R[2]], C.thread, 14, 2.4); F.dot([O[0] + 0.4, O[1] + 1.8, O[2] + R[2]], C.thread, 14, 2.4);
    // 袋口：從袋子收到左肩、被左手抓著
    if (grab) { var nk = [O[0] + 5.4, O[1] - 2.6, O[2] + 5.4]; F.tube([O[0] + 2.6, O[1] - 1.6, O[2] + 4.6], nk, 3, 1.5, C.sack, 15); F.tube(nk, grab, 1.4, 1.5, C.sackD, 15); F.line([nk[0], nk[1] - 1.4, nk[2]], [nk[0], nk[1] + 1.4, nk[2]], C.rope, 16, 2.2); }
    info.sack = [O[0], O[1], O[2] + R[2]];
  }
  // 頭：H 中心、turn 歪多少、tl 舌頭多長、ts 舌尖往旁邊甩多少、back 仰頭（0 ~ 1：吻部縮短、嘴張開）、lit 哪一顆燈亮
  function head(F, C, H, turn, tl, ts, back, lit, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i, s;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    var sn = 5.6 - back * 2.2;
    F.ball(at(-0.6, 0, 0), [3.7, 3.5, 3.2], C.fur, 17);
    F.tube(at(1.4, 0, -0.4), at(sn, 0, -1.6 + back * 2), 2.5, 1.7, C.fur, 18);                           // 長長的吻部
    F.tube(at(-3.6, 0, 0.8), at(1, 0, 2.2), 1.7, 1.1, C.hair, 19);                                       // 鬃毛
    if (back) { F.ball(at(sn - 0.4, 0, 0.6), [2.2, 1.8, 1.4], C.dark, 20); F.dot(at(sn + 1.2, -1, 2), C.tooth, 20, 2); F.dot(at(sn + 1.2, 1, 2), C.tooth, 20, 2); F.dot(at(sn - 1.6, 0, 2), C.tongue, 20, 2.4); }
    else { F.dot(at(sn + 0.8, -0.8, 0), C.dark, 20, 2); F.dot(at(sn + 0.8, 0.8, 0), C.dark, 20, 2); }
    // 舌頭：從嘴裡垂出來，越往外越晃
    if (tl > 0) { var t0 = at(sn + 0.6, 0, -2), t1 = at(sn + tl * 0.55, ts * 0.4, -2.6), t2 = at(sn + tl, ts, -4); F.tube(t0, t1, 0.95, 0.9, C.tongue, 22); F.tube(t1, t2, 0.9, 0.55, function (t) { return t > 0.8 ? C.tongueD : C.tongue; }, 22); F.line(t0, t1, C.tongueD, 22, 1); }
    // 角：從頭頂往兩旁撐開，再往後彎，一節一節的橫紋
    info.bulbs = [];
    for (s = -1; s <= 1; s += 2) {
      var h0 = at(-0.4, s * 2.9, 2), h1 = at(1.2, s * 6.6, 5.4), h2 = at(-1.8, s * 10.6, 7), h3 = at(-7.6, s * 10, 6), rib = function (t) { return ((t * 4 + 0.5) | 0) % 3 === 2 ? C.hornD : C.horn; };
      F.tube(h0, h1, 1.5, 1.35, rib, 23); F.tube(h1, h2, 1.35, 1.1, C.horn, 23); F.tube(h2, h3, 1.1, 0.35, function (t) { return t > 0.75 ? C.hornD : C.horn; }, 23);
      F.line(at(2.4, s * 5.6, 7), at(-0.4, s * 5.6, 7), C.thread, 24, 1.8); F.line(at(0.6, s * 9.4, 8), at(-2, s * 8.2, 8), C.thread, 24, 1.8);                                    // 纏在角上的電線和燈泡
      for (i = 0; i < 2; i++) { var b = i ? at(-4.6, s * 11.6, 8) : at(2.6, s * 7.4, 7), id = (s > 0 ? 2 : 0) + i, on = (id + lit) % 3 !== 0; F.dot(b, on ? C.bulb[id % 3] : C.bulbOff, 24, 3.4); if (on) info.bulbs.push(b); }
    }
    info.eyes = [at(2.4, -1.7, 1.6), at(2.4, 1.7, 1.6)];
    for (i = 0; i < 2; i++) { F.dot(at(1.4, i ? 2.1 : -2.1, 1.6), C.dark, 25, 5); F.dot(at(3, i ? 1.7 : -1.7, 1.6), C.eye, 25, 5); F.dot(info.eyes[i], C.eyeL, 25, 5.4); }
    info.head = at(0, 0, 3);
  }
  function giftBox(F, C, O, open, info) {
    var x = O[0], y = O[1], u = O[2], i, j;
    for (i = -2.6; i <= 2.6; i += 0.4) for (j = -2.6; j <= 2.6; j += 0.4) F.put([x + i, y + j, u + 4], open ? (Math.abs(i) > 1.9 || Math.abs(j) > 1.9 ? C.box : C.dark) : (Math.abs(i) < 0.6 || Math.abs(j) < 0.6 ? C.ribbon : C.box), [0, 0, 1], 40);
    if (!open) { F.dot([x - 0.9, y - 0.9, u + 5], C.ribbon, 41, 2); F.dot([x + 0.9, y + 0.9, u + 5], C.ribbon, 41, 2); }
    info.box = [x, y, u + 4];
  }

  // ---------------------------------------------------------------- 姿勢：每一隻手 = [肘, 手]
  function base() {
    return { lean: 0, twist: 0, low: 0, legs: legs(1, -1.4), L: [[1.4, -10.4, 20], [4.6, -7.4, 23]], R: [[1.6, 10.8, 18], [7.4, 9.6, 14]], rod: [1, -0.12, -0.05], bend: 0, sk: 0, sq: 0, sway: 0, puff: 0, head: [5.4, 0, 4.4], turn: 0, tl: 4.6, ts: 0, back: 0, lit: 0, bell: 0, grab: true, box: null, sx: 0 };
  }
  function poseOf(i) {
    var P = base(), w, a, sn, cs;
    P.sk = i % 6; P.lit = i % 3;
    if (i < POSE.WALK) {
      w = i; a = w / 6 * 6.2832; sn = Math.sin(a);
      P.sway = sn * 0.9; P.ts = [0, 0.7, 1.4, 0.8, -0.4, -1][w]; P.tl = [4.4, 4.8, 5.2, 5, 4.6, 4.2][w]; P.turn = [0, 0.04, 0.1, 0.06, -0.06, -0.08][w]; P.bell = sn; P.lean = Math.cos(a) * 0.3; P.sq = [0, 0.2, 0.4, 0.2, 0, -0.1][w]; P.R[1] = [7.4 + sn * 0.5, 9.6, 14]; P.bend = sn * 0.3;
    } else if (i < POSE.LEFT) {
      w = i - POSE.WALK; a = (w + 0.25) / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a);
      P.legs = [{ k: [-3.4 + sn * 3, -4.2, 7 + Math.max(0, cs) * 1.5], a: [1.6 + sn * 6.4, -4.2, 1.6 + Math.max(0, cs) * 2.6] }, { k: [-3.4 - sn * 3, 4.2, 7 + Math.max(0, -cs) * 1.5], a: [1.6 - sn * 6.4, 4.2, 1.6 + Math.max(0, -cs) * 2.6] }];
      P.lean = 0.8; P.twist = sn * 0.12; P.sway = -sn * 2; P.puff = 0.6; P.ts = -sn * 1.8; P.tl = 4.4 + Math.abs(cs) * 0.8; P.turn = -sn * 0.08; P.bell = -sn * 1.8; P.sx = sn * 0.9; P.R = [[1.6 - sn * 1.6, 10.8, 18], [7 - sn * 2.6, 9.8, 14]]; P.bend = sn * 0.8; P.sq = Math.abs(sn) * 0.4;
    } else if (i < POSE.PUT) {
      var smash = i >= POSE.SMASH, right = i >= POSE.RIGHT && !smash; w = (i - POSE.LEFT) % 3;
      P.legs = right ? legs(3.6, -3) : legs(-2.6, 3.8); P.tl = [3, 6, 5.4][w]; P.lean = [-0.6, 2.4, 1.6][w]; P.puff = [0.3, 1.6, 0.8][w];
      if (smash) { P.R = [[[-2, 10, 28], [-1.6, 6.6, 34]], [[4, 8, 24], [6.4, 3.6, 15]], [[3.6, 8, 18], [6, 3.4, 8]]][w]; P.rod = [[-1, 0.5, 0.2], [1, -0.16, 0.1], [1, -0.1, -0.1]][w]; P.bend = [0, 0, 0.8][w]; P.twist = [0.3, -0.3, -0.24][w]; P.back = w ? 0 : 0.5; P.lean = [-1.6, 3.4, 3][w]; P.sq = [0, 0.8, 0.4][w]; }
      else if (right) { P.R = [[[3, 7.6, 22], [8.6, -2.8, 20]], [[4.2, 9.4, 20], [6.2, 6, 17]], [[2, 10.6, 19], [3, 10.6, 15]]][w]; P.rod = [[0.4, -1, 0], [1, 0.36, 0], [0.2, 1, 0]][w]; P.bend = [0.6, -1.6, -1][w]; P.twist = [-0.42, 0.3, 0.42][w]; P.ts = [1.4, -2.4, -1.2][w]; }
      else { P.R = [[[-1.6, 10.4, 21], [0.6, 10.8, 20]], [[4.2, 9.4, 20], [6.2, 5, 17]], [[4.4, 6.8, 20], [8, -3.4, 15]]][w]; P.rod = [[0, 1, 0.1], [1, -0.3, 0], [0.3, -1, 0]][w]; P.bend = [-0.4, 1.7, 1.1][w]; P.twist = [0.42, -0.34, -0.46][w]; P.ts = [-1.4, 2.4, 1.2][w]; }
    } else if (i < POSE.OPEN) {
      w = i - POSE.PUT; P.low = [2, 5, 2.4][w]; P.lean = [2, 4.2, 1.6][w]; P.legs = legs(2.4, -3.4); P.grab = false; P.L = [[[5, -9.4, 18], [9, -3.4, 14]], [[6, -9, 16], [11.6, -3.8, 5]], [[4, -9.8, 18], [8.4, -7.4, 14]]][w]; P.R = [[[2, 9.6, 19], [1.4, 10.4, 15]], [[1.6, 9.6, 17], [0, 10.4, 12]], [[2, 10, 18], [2.4, 10.2, 14]]][w]; P.rod = [-0.6, 0.9, 0]; P.tl = 5.4; P.puff = 0.8; P.sq = w === 1 ? 0.7 : 0.2;
    } else if (i < POSE.NIGHT) {
      w = i - POSE.OPEN; P.grab = false; P.norod = true; P.tl = [5, 3.6, 5.4, 6][w]; P.turn = [0.18, -0.1, 0.06, 0][w]; P.lean = [0, 0.4, 0.6, 1.4][w]; P.box = [[11.4, 0.6, 15], [11.2, -0.4, 14], [11.4, 0, 14], [11.8, 0, 13]][w]; P.open = w > 1;
      P.L = [[[5, -9.8, 18], [10, -3.4, 15.6]], [[4, -10.4, 19], [9.4, -5, 17]], [[4, -10.8, 18], [9, -7.6, 17]], [[5, -10, 17], [11, -3.8, 14]]][w]; P.R = [[[5, 9.8, 18], [10.6, 3.8, 15.6]], [[4.4, 9.8, 18], [10.6, 2.8, 18]], [[4, 10.8, 18], [9, 7.8, 18]], [[5, 10, 17], [11, 3.8, 14]]][w];
    } else if (i < POSE.SMOKE) {
      w = i - POSE.NIGHT; P.back = [0.5, 1, 0.8, 1][w]; P.grab = false; P.lean = [-0.6, -1.8, -1.4, -1.8][w]; P.legs = legs(2.4, -2.4); P.tl = [3, 0, 0, 0][w]; P.puff = [0.8, 2.4, 1.8, 2.4][w]; P.head = [4.2, 0, 5.6]; P.turn = [0, -0.1, 0.12, 0.02][w]; P.sq = [0, 0.8, 0.3, 0.8][w]; P.sway = [0, 1.4, -1.4, 0.8][w];
      P.L = [[[1, -10, 22], [6, -12, 25]], [[0, -10.6, 24], [2.4, -15.6, 29]], [[0, -10.6, 24], [3.6, -15, 28]], [[-0.6, -10.6, 24], [1.6, -15.8, 29]]][w]; P.R = [[[1, 10, 22], [6, 10, 25]], [[0, 10.4, 24], [4.4, 11.4, 29]], [[0, 10.4, 24], [5.4, 10.6, 28]], [[-0.6, 10.4, 24], [3.6, 11.8, 29]]][w]; P.rod = [0.9, 0.4, 0.4];
    } else if (i < POSE.FALL) {
      w = i - POSE.SMOKE; P.smoke = w; P.lean = 0.6; P.puff = 1 + w * 0.6; P.tl = 3; P.low = w * 1.4;
    } else {
      w = i - POSE.FALL;
      if (w === 0) { P.lean = -2.4; P.twist = 0.36; P.back = 0.8; P.tl = 0; P.turn = -0.3; P.grab = false; P.L = [[-1, -10.6, 22], [3, -14.4, 22]]; P.R = [[-1, 9.6, 22], [4, 10.4, 20]]; P.rod = [0.7, 0.8, 0]; P.puff = 1.4; }
      else { P.low = 8; P.lean = 2; P.grab = false; P.norod = true; P.legs = [{ k: [4, -4.6, 3], a: [-3, -5, 1.4] }, { k: [3, 4.6, 3], a: [-4, 5, 1.4] }]; P.L = [[3, -11, 14], [9.6, -8.6, 2.6]]; P.R = [[3, 11, 14], [9, 9.4, 2.6]]; P.tl = 6; P.ts = 1.4; P.head = [6.6, 0.4, 2.4]; P.turn = 0.2; P.puff = 1; P.sq = 1.2; }
    }
    return P;
  }
  function drawStand(F, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 21 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    var hip = [P.lean * 0.4 - 1, 0, 11 - low * 0.35];
    for (i = 0; i < 2; i++) leg(F, C, i ? 1 : -1, P.legs[i], [hip[0], (i ? 1 : -1) * 2.8, hip[2] - 1], 1 + i * 2);
    // 袍子：身體、往外散開的破布條（長短不一，有的尾端還留著白毛）
    F.tube(hip, up(-0.4, 0, -2), 5, 5.6, C.red, 5);
    for (i = 0; i < 9; i++) {
      var an = 0.5 + i * 0.66, L = 8.6 + [1.4, -0.8, 2.2, 0.4, 1.8, 0, 2, -0.6, 1.2][i] * 0.7 + P.puff * 0.8, c0 = Math.cos(an), s0 = Math.sin(an);
      F.tube([hip[0] + c0 * 4, s0 * 4.6, hip[2]], [hip[0] + c0 * L * 0.94, s0 * L + P.sway * 0.6, Math.max(2.4, 6 - low * 0.4)], 2.4, 1.2, i % 3 === 1 ? C.redD : C.red, 6 + (i & 1));
      if (i % 3 !== 2) F.ball([hip[0] + c0 * L * 0.95, s0 * L + P.sway * 0.6, Math.max(2.6, 6.2 - low * 0.4)], [1.5, 1.5, 1.4], C.wool, 8);
    }
    F.ball(up(0, 0, -1), [5.2, 7.6, 3.8], function (n, Q) { return Math.abs(Q[1] - T[1]) < 0.5 && Q[0] < T[0] ? C.redD : C.red; }, 5);      // 背上的縫
    for (s = -1; s <= 1; s += 2) F.ball(up(0.2, s * 6.8, -0.4), [3.6, 3.2, 3], C.red, 26);                                                // 肩
    F.ball(up(1.6, 6.8, 1.6), [1.6, 1.5, 1.3], C.green, 27); F.dot(up(0.2, 6.8, 2.4), C.thread, 27, 1.6); F.dot(up(3, 6.8, 2.2), C.thread, 27, 1.6);
    for (i = 0; i < 5; i++) { var a2 = 2.1 + i * 0.52; F.ball(up(1.6 + Math.cos(a2) * 4.6, Math.sin(a2) * 5, 1.2), [1.4, 1.5, 1.2], C.wool, 28); }      // 毛領（後半圈；前面被頭和角蓋住）
    F.dot(up(-2.4, -2.2, 3), C.leaf, 29, 1.8); F.dot(up(-3, -1.2, 3), C.leaf, 29, 1.8); F.dot(up(-1.8, -3, 3), C.leaf, 29, 1.8); F.dot(up(-2.2, -1.6, 3), C.berry, 29, 2.4);      // 冬青
    // 腰間的鈴鐺
    var B = [hip[0] - 3.4 + P.bell * 0.9, 9.9 + P.bell * 0.4, 22 - low]; F.line([hip[0] - 1, 6.4, 21 - low], B, C.rope, 33, 1); F.ball(B, [1.9, 1.9, 1.9], C.rust, 34); F.dot([B[0], B[1], B[2] + 1.6], C.dark, 34, 1.4); info.bell = B;
    var L1 = P.L[1], gr = P.grab ? [L1[0] - 0.4, L1[1] + 0.4, L1[2] - low] : null;
    sack(F, C, [T[0] * 0.5 - 9.6 + (P.grab ? 0 : -0.6), -1 + P.sx, 15 - low * 0.7 - (P.grab ? 0 : 1.4)], gr, P.sk, P.sq, info);
    if (!P.grab) F.tube(up(-5, -2.6, 1), up(-0.8, -5.4, 2), 1.4, 1.6, C.sackD, 15);                        // 手放開的時候袋口掛在肩上
    function lift(v) { return [v[0] + P.lean * 0.6, v[1], Math.max(2, v[2] - low)]; }
    arm(F, C, up(0.4, -6.8, -0.4), lift(P.L[0]), lift(L1), 35);
    arm(F, C, up(0.4, 6.8, -0.4), lift(P.R[0]), lift(P.R[1]), 38);
    if (P.box) giftBox(F, C, [P.box[0] + P.lean * 0.6, P.box[1], P.box[2]], P.open, info);
    if (!P.norod) rod(F, C, lift(P.R[1]), P.rod, P.bend, info); else F.tube(up(-3, 7, 0), up(-9, 5, -2), 1, 0.8, C.birch, 30);      // 沒拿在手上的時候插在背後
    head(F, C, up(P.head[0], P.head[1], P.head[2]), P.turn, P.tl, P.ts, P.back, P.lit, info);
    if (P.smoke !== undefined) smoke(F, C, P.smoke);
  }
  // 化成黑煙：一格比一格多的身體換成翻滾的煙團
  function smoke(F, C, w) {
    var i, n = [6, 11, 15, 12][w];
    if (w > 1) F.all.forEach(function (Q) { for (i = 0; i < N; i++) if (Q.d[i] > -1e8 && hash(i % CELL, (i / CELL) | 0, 5) < [0, 0, 0.62, 1][w]) Q.d[i] = -1e9; });
    for (i = 0; i < n; i++) {
      var an = i * 2.4 + w * 0.8, r = [15, 11.5, 9.5, 8][w] * Math.sqrt((i + 0.6) / n) + w, R = [2.6, 3.4, 4.2, 3.4][w] * (0.7 + hash(i, w, 3) * 0.6);
      F.ball([Math.cos(an) * r - 1.6, Math.sin(an) * r, 12 + w * 8 + (i % 3) * 3], [R, R, R], C.smoke, 44 + (i % 4));
      if (i % 4 === 0) F.dot([Math.cos(an) * r, Math.sin(an) * r, 40 + w * 8], fixed([224, 92, 40]), 48, 4);
    }
  }
  function drawFall(F, C, w, info) {
    var i, s, B = [3.6, 1.8, 0.8][w];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; leg(F, C, s, { k: [-7.4, s * (5 + w), 2.4 + B * 0.4], a: [-12.6 - w * 0.4, s * (4 + w * 1.6), 1.4] }, [-3, s * 2.8, 3 + B], 1 + i * 2); arm(F, C, [2.4, s * 6.6, 3 + B], [6 + w, s * (12 + w * 0.6), 3 + B * 0.6], [12 + w * 1.2, s * (9.6 + w), 2], 35 + i * 3); }
    for (i = 0; i < 9; i++) { var an = 0.7 + i * 0.62, L = 9.6 + (i % 3) + w * 0.8; F.tube([Math.cos(an) * 4 - 2, Math.sin(an) * 5, 3], [Math.cos(an) * L - 3, Math.sin(an) * L, 1.6], 2.4, 1.2, i % 3 ? C.red : C.redD, 6 + (i & 1)); if (i % 3 === 0) F.ball([Math.cos(an) * L - 3, Math.sin(an) * L, 2], [1.5, 1.5, 1.2], C.wool, 8); }
    F.ball([-0.6, 0, 2.4 + B], [6, 7.6, 3 + B * 0.5], C.red, 5); F.ball([2, 6.4, 4 + B], [1.6, 1.5, 1.3], C.green, 27);
    for (i = 0; i < 7; i++) { var a2 = 1.2 + i * 0.62; F.ball([4 + Math.cos(a2) * 3.4, Math.sin(a2) * 4.6, 4 + B], [1.6, 1.6, 1.3], C.wool, 28); }
    sack(F, C, [-9 - w * 0.3, -3 - w * 1.4, 5.6 - w * 0.8], null, w * 2, 0.4 + w * 0.8, info);             // 麻袋滾到一旁，還在動
    F.ball([1.6, 12.6 + w, 2], [1.9, 1.9, 1.9], C.rust, 34); info.bell = [1.6, 12.6 + w, 3];
    rod(F, C, [6, 13 + w * 0.6, 1.6], [1, -0.1, 0], 0.4, info);
    head(F, C, [9 + w * 0.4, 0.6, 3 + B], 0.24 + w * 0.12, 6 + w * 0.8, 1.6 + w, 0, w, info);
    if (w === 2) for (i = 0; i < 2; i++) { F.dot(info.eyes[i], C.dark, 25, 5); }
  }

  // 一個姿勢的八個方向一起畫：形狀上的點只算一次，再分別落到八格上（一個方向一個方向算要三倍的時間）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, eyes: null, tip: null, bell: null, sack: null, bulbs: [], box: null };
      if (pose >= POSE.FALL + 2) drawFall(E, C, pose - POSE.FALL - 2, info); else drawStand(E, C, pose, info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k;
        var shade = new Uint8Array(N);                 // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.d[j] - F.d[i] > 2.4) shade[i] = 1; }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o = ((dir * CELL + y) * w + pose * CELL + x), o4 = o * 4;
          if (F.d[i] > -1e8) {
            var sk = shade[i] ? 0.5 : 1;
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1;
          }
        }
        var pt = function (p) { return p ? F.px(p) : null; };
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ head: pt(info.head), eyes: info.eyes ? info.eyes.map(pt) : null, tip: pt(info.tip), bell: pt(info.bell), sack: pt(info.sack), bulbs: info.bulbs.map(pt), box: pt(info.box) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, swing { step 第幾段, k 做到幾成 0 ~ 1 }, put 放下東西之後幾秒, open 拆禮物做到幾成 0 ~ 1, night 施放驚魂夜之後幾秒,
   *   smoke 化成煙做到幾成 0 ~ 1, out 鑽出來之後幾秒, fall 倒下之後幾秒 }（沒有就不給）
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, fr = function (per, n) { return ((t / per) | 0) % n; }, cl = function (v, n) { return Math.max(0, Math.min(n - 1, v | 0)); };
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.24 ? 1 : (s.fall < 0.4 ? 2 : (s.fall < 1 ? 3 : 4))));
    if (has(s.smoke)) return POSE.SMOKE + cl(s.smoke * 5, 4);
    if (has(s.out) && s.out < 0.28) return POSE.SMOKE + 3 - cl(s.out / 0.07, 4);
    if (has(s.open)) return POSE.OPEN + (s.open < 0.45 ? (fr(0.07, 2)) : (s.open < 0.75 ? 2 : 3));
    if (has(s.night) && s.night < 1.1) return POSE.NIGHT + (s.night < 0.12 ? 0 : 1 + fr(0.09, 3));
    if (s.swing) return [POSE.LEFT, POSE.RIGHT, POSE.SMASH][s.swing.step % 3] + (s.swing.k < 0.32 ? 0 : (s.swing.k < 0.62 ? 1 : 2));
    if (has(s.put) && s.put < 0.3) return POSE.PUT + (s.put < 0.06 ? 0 : (s.put < 0.2 ? 1 : 2));
    if (s.moving) return POSE.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : fr(0.1, 6));
    return POSE.IDLE + fr(0.17, 6);
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
