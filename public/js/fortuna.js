/*
 * PIXEL ARENA - 福爾圖娜的角色圖（V0.33，角色資料 look.head = 'fortuna' ＋ look.tall；角色「福爾圖娜」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。外觀照使用者給的人物設定重新畫成像素圖：
 *   銀白色長直髮長到腰下、髮尾往外飄；白色短披風、金色滾邊、胸前一枚金色橫扣、下襬兩側是尖角；黑西裝外套、白袖口、黑蝴蝶結、黑百褶裙；
 *   不對稱長襪——**她自己的右腳白色、左腳黑色**，黑色樂福鞋。站著雙手抱胸，攻擊時單手伸出、從指尖射出絲線。
 * 做法和 public/js/miko.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 八個方向都是同一個立體的人轉過去再投影，沒有任何一個方向是左右翻轉來的，所以左右腳不會畫反（test/v33-fortuna.js 每個方向、每個姿勢都檢查）。
 * 每一格都是重新擺、重新畫的（頭髮、披風、裙褶、腳每一格位置都不一樣），不是把同一張圖平移或縮放。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Fortuna.build(look) 回傳（格式和 PA.Tall.build() 一樣，另外多一張 sock）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { head, eyes [兩隻], hand 射出絲線的那隻手的指尖, feet [右腳（白）, 左腳（黑）], tips [披風的兩個尖角], back 背後輪盤的中心 },
 *     sock：和 data 同樣大小，1 = 這個像素是右腳的白襪、2 = 左腳的黑襪（測試用） }
 * 座標：f 往前、r 往右（她自己的右手邊）、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Fortuna = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var UP = 0, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   站著 6（雙手抱胸，第 4 格閉眼）　走路 6　射出絲線 3（右手：抬起、伸出、收）　盟約 3（左手伸出）
   *   指引／道破 3（右手舉高、往前指、停住）　修正 6（披風從兩側整個揚起、張開、再落下）　倒下 4
   */
  var POSE = { IDLE: 0, WALK: 6, SHOOT: 12, PACT: 15, CAST: 18, AMEND: 21, FALL: 27 }, POSES = 31;
  var SOCK_R = 50, SOCK_L = 51;                       // 白襪（右腳）、黑襪（左腳）的像素記號

  function colorsOf(look) {
    var W = [255, 255, 255], skin = hex(look.skin || '#f3dccb'), hair = hex(look.hair || '#dde2ea'), cape = hex(look.vest || '#f6f4ef'), gold = hex(look.vestTrim || '#d9a83a'), inn = hex(look.lining || '#a9a3ba'),
      coat = hex(look.coat || '#26262f'), skirt = hex(look.pants || '#1b1b23'), shoe = hex(look.boots || '#121217'), eye = hex(look.glow || '#5f7a72');
    var C = {
      skin: [mul(skin, 0.7), mul(skin, 0.86), skin, mix(skin, W, 0.4)],
      hair: [[112, 120, 146], [160, 169, 192], hair, W.slice()], hairD: [[96, 104, 130], [134, 143, 168], [186, 194, 212], [226, 231, 240]],
      cape: [[158, 152, 172], [206, 202, 212], cape, W.slice()], capeD: [[138, 132, 156], [178, 172, 188], [224, 221, 226], [246, 244, 242]], inner: [mul(inn, 0.62), mul(inn, 0.84), inn, mix(inn, W, 0.3)],
      gold: [mul(gold, 0.55), mul(gold, 0.8), gold, mix(gold, [255, 246, 190], 0.6)],
      coat: [mul(coat, 0.5), coat, [58, 58, 72], [96, 96, 116]], skirt: [mul(skirt, 0.55), skirt, [46, 46, 58], [74, 74, 90]], skirtD: [mul(skirt, 0.4), mul(skirt, 0.75), [32, 32, 41], [50, 50, 62]],
      white: [[170, 166, 184], [214, 211, 222], [248, 247, 250], W.slice()], sockW: [[176, 174, 196], [220, 219, 232], [250, 250, 255], W.slice()], sockB: [[20, 18, 24], [34, 31, 40], [58, 53, 66], [92, 86, 104]],
      shoe: [mul(shoe, 0.7), [34, 28, 32], [62, 50, 54], [128, 108, 108]]
    };
    C.goldF = fixed(gold.slice()); C.goldL = fixed(mix(gold, [255, 246, 190], 0.6)); C.goldD = fixed(mul(gold, 0.62)); C.part = fixed([150, 158, 182]); C.shine = fixed(W.slice()); C.eye = fixed(mul(eye, 0.62)); C.lash = fixed([58, 56, 66]); C.tie = fixed([20, 20, 26]); C.cuff = fixed([250, 249, 252]);
    C.outline = [30, 26, 40];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 一條腿：裙襬底下的膝 → 襪子 → 樂福鞋。white = 右腳
  function leg(F, C, hip, q, s, info) {
    var white = s > 0, kn = [hip[0] + 1.8 + q[0] * 0.42, s * (2.9 + (q[2] || 0) * 0.5), 6.4], an = [q[0], s * (3.6 + (q[2] || 0)), 1.9 + q[1]], out = q[3] === undefined ? 0.22 : q[3];
    F.tube([hip[0], s * 2.2, hip[2]], kn, 2, 1.8, C.skin, 3);
    F.tube(kn, an, 1.75, 1.45, white ? C.sockW : C.sockB, white ? SOCK_R : SOCK_L);
    F.ball([an[0] + 0.5, an[1] + s * 0.1, an[2] + 0.1], [1.7, 1.45, 1.1], white ? C.sockW : C.sockB, white ? SOCK_R : SOCK_L);       // 鞋口露出來的腳背
    var toe = [an[0] + 3.3, an[1] + s * out * 3.3, Math.max(0.9, an[2] - 0.8)];
    F.tube([an[0] + 1.9, an[1] + s * out * 1.6, Math.max(1, an[2] - 0.5)], toe, 1.5, 1.25, C.shoe, 4); F.dot([toe[0] - 0.7, toe[1] - s * 0.3, toe[2] + 1.3], fixed([150, 132, 130]), 4, 0.8);
    F.tube([an[0] - 1.4, an[1], 1], [an[0], an[1], 1], 1.3, 1.3, C.shoe, 4);
    info.feet[white ? 0 : 1] = [an[0] + 1, an[1], an[2]];
  }
  // 百褶裙：一片一片的裙褶
  function skirt(F, C, hip, flare, sw) {
    for (var i = 0; i < 14; i++) {
      var a = i / 14 * 6.2832 + 0.22, c = Math.cos(a), s = Math.sin(a), L = 5.9 + flare + (i & 1) * 0.35;
      F.tube([hip[0] + c * 2.4, hip[1] + s * 2.8, hip[2]], [hip[0] + c * L * 0.94, hip[1] + s * L + sw, 6.6 + flare * 0.5], 1.4, 1.2, i & 1 ? C.skirtD : C.skirt, 5 + (i & 1));
    }
  }
  // 袖子：黑西裝，手腕一圈白袖口、一點金色袖釦
  function arm(F, C, sh, el, ha, pid) {
    F.tube(sh, el, 1.9, 1.75, C.coat, pid); var w = v3(el, ha, 0.68), d = norm([ha[0] - el[0], ha[1] - el[1], ha[2] - el[2]]);
    F.tube(el, w, 1.75, 1.5, C.coat, pid); F.tube(w, v3(el, ha, 0.86), 1.65, 1.55, C.white, pid + 1); F.dot(along(w, d, 0.6), C.goldF, pid + 1, 2.4);
    F.ball(ha, [1.3, 1.3, 1.05], C.skin, pid + 2);
  }
  // 伸出去的手：指尖往前
  function point(F, C, ha, d, info) { d = norm(d); var t = along(ha, d, 2.6); F.tube(ha, t, 0.75, 0.45, C.skin, 22); info.hand = t; }
  /*
   * 白披風：從領口往外放射的一片一片，蓋住肩膀和背後，下襬鑲一圈金邊，兩側各一個尖角。
   * open 揚起多少（0 = 垂著、1 = 整片掀到兩旁，看得到淡紫灰的內襯）；sw 往旁邊擺、bl 被風往後吹多少、k 第幾格（褶子每一格換位置）
   */
  function cape(F, C, N0, open, sw, bl, k, info) {
    var n = 15, i, tips = [], pv = null;
    for (i = -n; i <= n; i++) {
      var x = i / n, ax = Math.abs(x), s = x < 0 ? -1 : 1, ph = x * (1.86 + open * 0.5), pk = Math.exp(-Math.pow((ax - 0.66) / 0.17, 2));      // ph：從正後方算起的角度；pk：尖角
      var L = 10.6 - ax * 1.7 - (ax > 0.86 ? (ax - 0.86) * 12 : 0) + pk * (6.4 + open * 2.6) + bl * (1 - ax * 0.5) + Math.sin(i * 1.7 + k * 1.05) * 0.45 + open * 2.4;
      var lift = open * (6 + 6 * ax), a = Math.PI + ph, c = Math.cos(a), sn = Math.sin(a); if (Math.abs(sn) > 0.1) L = Math.min(L, (19.5 - Math.abs(sw)) / Math.abs(sn));       // 夾住：張到最開的尖角不超出格子
      var A = [N0[0] + c * 2.2, N0[1] + sn * 3, N0[2]], M = [N0[0] + c * L * 0.56, N0[1] + sn * L * 0.6 + sw * 0.4, N0[2] - 2.4 + lift * 0.7], B = [N0[0] + c * L, N0[1] + sn * L * 0.98 + sw, Math.max(3, N0[2] - 7.6 + lift)];
      var rib = (i + 40 + (k >> 1)) % 4 === 0, m = rib ? C.capeD : C.cape, inn = open > 0.45 && ax < 0.42;
      F.tube(A, M, 1.0, 1.05, inn ? C.inner : m, 10); F.tube(M, B, 1.05, 0.95, inn ? C.inner : m, 10);
      var hem = along(B, [c, sn, 0], 0.75);
      if (pv) F.line(pv, hem, i % 5 === 0 ? C.goldL : C.goldF, 11, 1.8);                                          // 下襬的金邊（連成一條線）
      pv = hem;
      if (ax === 1) { F.line(along(A, [0, 0, 1], 0.4), M, C.goldF, 11, 1.6); F.line(M, B, C.goldF, 11, 1.6); }                              // 前緣的金邊
      if (pk > 0.96) { var T = along(B, [c, sn, 0], 2.3); F.line(B, T, C.goldF, 11, 1.8); F.dot(along(B, [c, sn, 0], 1.2), C.goldL, 11, 2); if (!tips[s < 0 ? 0 : 1]) tips[s < 0 ? 0 : 1] = T; }
    }
    info.tips = tips;
  }
  /*
   * 頭和長直髮：從正上方看是銀白的圓頂、偏一邊的分線、額前的瀏海；長髮蓋在披風上往後垂到腰下，髮尾分成一綹一綹往外飄。
   * hs 髮尾往旁邊擺、hl 往後拖多長、sp 張多開、k 第幾格
   */
  function head(F, C, H, turn, hs, hl, sp, k, shut, info, flat) {
    var ct = Math.cos(turn), st = Math.sin(turn), i, dn = flat ? 0 : 1;          // flat = 趴著：頭髮攤在披風上，不往下垂
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    for (i = -3; i <= 3; i++) {
      var a = Math.abs(i), w = Math.sin(k * 1.05 + i * 1.3) * 0.7, m1 = at(-5.6, i * 1.25 + hs * 0.25, (-1.4 - a * 0.25) * dn), m2 = at(-10.4 - hl * 0.5 + a * 0.3, i * (1.62 + sp * 0.32) + hs * 0.7 + w * 0.5, (-3.4 - a * 0.3) * dn), e = at(-15 - hl + a * 1.15, i * (2.05 + sp * 0.95) + hs * 1.25 + w, (-5.4 - a * 0.4) * dn), mt = i & 1 ? C.hairD : C.hair;
      F.tube(at(-1.4, i * 0.95, 0.6 - a * 0.2), m1, 1.5, 1.35, mt, 30 + (i & 1)); F.tube(m1, m2, 1.35, 1.2, mt, 30 + (i & 1)); F.tube(m2, e, 1.15, 0.3, mt, 30 + (i & 1));
      if (a > 1) { var c2 = at(-13.4 - hl * 0.8 + a * 1.2, i * (2.5 + sp * 1.3) + hs * 1.3 + w, (-5.6 - a * 0.4) * dn); F.tube(m2, c2, 0.8, 0.25, C.hair, 32); }      // 往外飄的一綹
    }
    F.line(at(-5, 0.4, 0.4), at(-9, 0.8 + hs * 0.5, -1.2), C.shine, 33, 1);
    F.ball(at(1.7, 0, -1), [3.3, 3, 2.6], C.skin, 34);                                   // 臉
    F.ball(at(-0.5, 0, 0.2), [4, 3.95, 3.3], C.hair, 35);                                // 頭頂
    for (i = -1; i <= 1; i += 2) { F.tube(at(0.8, i * 3.3, 0), at(3.4, i * 3.7 + hs * 0.1, -4.4), 1.15, 0.75, C.hair, 36); F.tube(at(3.4, i * 3.7 + hs * 0.1, -4.4), at(5.6, i * 4.1 + hs * 0.3, -7.4), 0.75, 0.3, C.hairD, 36); }      // 垂到胸前的兩綹
    F.tube(at(1.4, -0.8, 2.3), at(3.7, -1.9, 0.7), 0.9, 0.45, C.hair, 37); F.tube(at(1.4, 0.9, 2.3), at(3.9, 0.5, 0.6), 0.9, 0.4, C.hair, 37); F.tube(at(1.2, 1.7, 2), at(3.3, 2.5, 0.4), 0.8, 0.4, C.hairD, 37);      // 瀏海
    F.line(at(-3, 0.6, 3), at(1.6, 0.9, 3), C.part, 35, 0.8);                              // 分線
    F.line(at(-2, -2.2, 2.8), at(0.2, -2.4, 2.6), C.shine, 35, 0.9);                       // 髮光
    info.eyes = [at(4.1, -1.3, 0), at(4.1, 1.5, 0)];
    for (i = 0; i < 2; i++) { var s = i ? 1.5 : -1.3; if (shut) F.line(at(3.9, s - 0.5, 0), at(3.9, s + 0.5, 0), C.lash, 38, 5); else F.dot(info.eyes[i], C.eye, 38, 5); }
    info.head = at(0, 0, 3);
  }

  // ---------------------------------------------------------------- 姿勢
  // 腳 [往前, 抬高, 往外張, 腳尖往外]：[右腳（白）, 左腳（黑）]
  var FOLD_L = [[5.6, -6.2, 13], [9.4, 3, 13.9]], FOLD_R = [[5.4, 6.2, 12.4], [7.6, -3.6, 12.5]];
  function poseOf(i) {
    var P = { lean: 0, twist: 0, low: 0, feet: [[5.6, 0, 2.2, 0.4], [5.4, 0, 2.2, 0.4]], flare: 0, sw: 0, L: FOLD_L, R: FOLD_R, hand: null, open: 0, csw: 0, cbl: 0, head: [0.4, 0, 6.4], turn: 0, hs: 0, hl: 0, sp: 0.3, k: i % 6, shut: false, back: -9 }, w, a, sn, cs;
    if (i < POSE.WALK) {
      w = i; a = w / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); P.k = w; P.flare = 0.15 + sn * 0.15; P.hs = sn * 1.1; P.hl = cs * 0.5; P.sp = 0.35 + cs * 0.2; P.csw = sn * 0.6; P.cbl = cs * 0.4; P.head = [0.4 + cs * 0.15, 0, 6.4]; P.turn = [0, 0.05, 0.12, 0.1, 0.02, -0.04][w]; P.shut = w === 3;
      P.L = [[5.6, -6.2, 13 + sn * 0.2], [9.4 + sn * 0.2, 3, 13.9]]; P.R = [[5.4, 6.2, 12.4 + sn * 0.2], [7.6 + sn * 0.2, -3.6, 12.5]];
    } else if (i < POSE.SHOOT) {
      w = i - POSE.WALK; a = (w + 0.25) / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); P.k = w;
      // 兩隻腳輪流往前跨：前面那隻伸到最遠，後面那隻還露在披風前面，一白一黑同時看得到
      P.feet = [[8.7 + sn * 2.9, Math.max(0, cs) * 1.6, 0.9, 0.08], [8.7 - sn * 2.9, Math.max(0, -cs) * 1.6, 0.9, 0.08]]; P.lean = 1; P.twist = sn * 0.12; P.flare = 0.3; P.sw = -sn * 0.8; P.hs = -sn * 2.6; P.hl = 1.2 + Math.abs(cs) * 0.7; P.sp = 0.5 + Math.abs(cs) * 0.35; P.csw = -sn * 1.7; P.cbl = 1.3 + Math.abs(cs) * 0.8; P.turn = -sn * 0.06;
      P.L = [[0.6 + sn * 1.4, -7, 12.4], [3.6 + sn * 3, -7, 9.6]]; P.R = [[0.6 - sn * 1.4, 7, 12.4], [3.6 - sn * 3, 7, 9.6]];
    } else if (i < POSE.CAST) {
      var left = i >= POSE.PACT; w = (i - POSE.SHOOT) % 3; var s = left ? -1 : 1;
      var act = [[[2, s * 6.8, 15.6], [5, s * 4.8, 17.6]], [[5, s * 5.4, 15.6], [11.4, s * 2.6, 15.4]], [[4.4, s * 6, 14.8], [10, s * 4, 14]]][w], off = [[2, -s * 6.8, 13], [5.2, -s * 5.2, 11.4]];
      if (left) { P.L = act; P.R = off; } else { P.R = act; P.L = off; }
      P.hand = [[0.7, -s * 0.2, 0.7], [1, -s * 0.05, 0], [1, s * 0.12, -0.1]][w]; P.lean = [-0.4, 1.4, 0.8][w]; P.twist = s * [0.16, -0.24, -0.1][w]; P.feet = left ? [[8.8, 0, 0.8], [5.8, 0, 0.8]] : [[5.8, 0, 0.8], [8.8, 0, 0.8]]; P.hs = s * [0.8, -1.8, -0.8][w]; P.hl = [-0.2, 1.8, 0.8][w]; P.sp = [0.3, 0.9, 0.6][w]; P.csw = s * [0.6, -1.4, -0.6][w]; P.cbl = [0, 1.8, 0.8][w]; P.flare = [0.2, 0.6, 0.3][w]; P.k = w * 2;
    } else if (i < POSE.AMEND) {
      w = i - POSE.CAST; P.R = [[[1, 6.8, 17], [1.6, 5, 23]], [[5, 5, 17], [11.6, 1.4, 17.4]], [[5, 5.2, 16.6], [11.2, 2, 16.4]]][w]; P.L = [[[1.6, -7, 13], [4.4, -6.6, 10.8]], [[0.4, -7.4, 13], [1.4, -9.4, 10.6]], [[0.8, -7.2, 13], [2.4, -8.6, 10.6]]][w]; P.hand = [[0.1, 0, 1], [1, 0, 0], [1, 0.05, 0]][w];
      P.lean = [-0.8, 1.6, 1.2][w]; P.open = [0.1, 0.3, 0.2][w]; P.hs = [0, -1, 0.8][w]; P.hl = [-0.4, 2.2, 1.4][w]; P.sp = [0.6, 1.4, 1.1][w]; P.cbl = [0.4, 1.8, 1.2][w]; P.csw = [0, 0.6, -0.5][w]; P.feet = [[5.8, 0, 1.2], [8.6, 0, 1]]; P.twist = [0.14, -0.2, -0.16][w]; P.flare = 0.6; P.k = w * 2 + 1;
    } else if (i < POSE.FALL) {
      // 修正：蹲低蓄力 → 雙手往外一揮，披風整個揚起 → 張到最開（停兩格，飄） → 落下
      w = i - POSE.AMEND; P.open = [0.12, 0.6, 1, 0.92, 0.6, 0.22][w]; P.low = [1.6, 0, 0, 0, 0, 0.4][w]; P.shut = w < 2; P.k = w; P.feet = [[7, 0, 1.6], [7, 0, 1.6]];
      P.L = [[[3, -5.6, 13], [6.4, -1.2, 12]], [[1.6, -7, 15], [4.8, -9.4, 16]], [[0.8, -7.8, 16], [2.6, -12.4, 18]], [[0.8, -7.8, 16], [3, -12.2, 18.4]], [[1.2, -7.6, 15], [4, -11, 15.4]], [[2.6, -6.6, 13], [6, -5.4, 12.4]]][w];
      P.R = [[[3, 5.6, 13], [6.4, 1.2, 12.6]], [[1.6, 7, 15], [4.8, 9.4, 16]], [[0.8, 7.8, 16], [2.6, 12.4, 18]], [[0.8, 7.8, 16], [3, 12.2, 18.4]], [[1.2, 7.6, 15], [4, 11, 15.4]], [[2.6, 6.6, 13], [6, 5.4, 12.4]]][w];
      P.hs = [0, 0.4, -0.6, 0.8, -0.4, 0][w]; P.hl = [-0.6, 1, 1.8, 1.4, 0.8, 0][w]; P.sp = [0.3, 1.3, 2.2, 2, 1.3, 0.5][w]; P.cbl = [0, 0.6, 0, 0.6, 0.4, 0][w]; P.csw = [0, 0, 0.4, -0.5, 0.3, 0][w]; P.flare = [0.2, 1, 1.6, 1.4, 0.8, 0.3][w]; P.lean = [1, 0, -0.6, -0.6, 0, 0.4][w];
    } else {
      w = i - POSE.FALL; P.k = w;
      if (w === 0) { P.lean = -2; P.twist = 0.26; P.L = [[-0.4, -7.4, 15], [2.6, -10.6, 16]]; P.R = [[-0.4, 7.4, 15], [2.8, 10.4, 16]]; P.hl = -1.4; P.sp = 1.4; P.turn = -0.3; P.open = 0.35; P.feet = [[8, 0, 1.2], [5.4, 0, 1.2]]; P.flare = 0.8; }
      else { P.low = 6; P.lean = 1.4; P.shut = true; P.L = [[4, -6.6, 12], [7.6, -5.6, 6]]; P.R = [[4, 6.6, 12], [7.8, 6, 6]]; P.feet = [[7.4, 0, 2.6, 0.4], [6.4, 0, 3, 0.4]]; P.head = [2, 0.4, 5]; P.turn = 0.2; P.hl = 0.4; P.sp = 1.2; P.hs = 1; P.flare = 1.6; P.open = 0.15; }
    }
    return P;
  }

  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.4 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.5, v[1], Math.max(2, v[2] - low)]; }
    var hip = [P.lean * 0.3 - 0.2, 0, 8.6 - low * 0.4];
    leg(E, C, hip, P.feet[0], 1, info); leg(E, C, hip, P.feet[1], -1, info);                  // 右腳（白）、左腳（黑）
    skirt(E, C, hip, P.flare, P.sw);
    E.tube(hip, up(0, 0, -1.2), 3, 3.5, C.coat, 8); E.ball(up(0.2, 0, 0), [3.4, 4.8, 2.6], C.coat, 8);
    for (i = -1; i <= 1; i += 2) E.ball(up(0, i * 4.4, 0), [2.2, 2.1, 2], C.coat, 9);
    E.line(up(3.4, 0, 1), up(2.4, 0, 2.4), C.cuff, 12, 1.4); E.dot(up(4.2, 0, 0.6), C.goldF, 12, 1.2);
    cape(E, C, up(0.4, 0, 2.6), P.open, P.csw, P.cbl, P.k, info);
    for (i = -2.4; i <= 2.4; i += 0.4) E.dot(up(4.9, i, 2.2), Math.abs(i) > 1.7 ? C.goldL : C.goldF, 13, 2.6);      // 胸前的金色橫扣
    E.dot(up(5.7, -0.7, 1.6), C.tie, 13, 2.2); E.dot(up(5.7, 0.7, 1.6), C.tie, 13, 2.2); E.dot(up(6.4, -1.1, 1), C.tie, 13, 2); E.dot(up(6.4, 1.1, 1), C.tie, 13, 2);      // 蝴蝶結的兩條尾巴
    arm(E, C, up(0.6, -4.8, -0.4), lift(P.L[0]), lift(P.L[1]), 14); arm(E, C, up(0.6, 4.8, -0.4), lift(P.R[0]), lift(P.R[1]), 18);
    var act = lift(pi >= POSE.PACT && pi < POSE.CAST ? P.L[1] : P.R[1]);
    if (P.hand) point(E, C, act, P.hand, info); else info.hand = act;
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P.turn, P.hs, P.hl, P.sp, P.k, P.shut, info);
    info.back = [P.back, 0, 12];
  }
  function drawFall(E, C, w, info) {
    var B = [1.6, 0.6][w], i;
    leg(E, C, [-3, 0, 3], [-8.6 - w, 0.2, 0.6 + w * 0.6, 0.5], 1, info); leg(E, C, [-3, 0, 3], [-7.4 - w, 0.2, 1.2 + w, 0.5], -1, info);
    // 鞋尖朝後（趴著）：leg() 的鞋尖往前畫，這裡把整條腿反過來，左右照樣是她自己的左右
    for (i = 0; i < 9; i++) { var an = 1.8 + i * 0.34, L = 6.6 + (i & 1) * 0.4 + w * 0.6; E.tube([-2, (i - 4) * 0.7, 2.6 + B], [-2 + Math.cos(an) * L * 0.7, Math.sin(an) * L * 0.9, 2.2], 1.6, 1.3, i & 1 ? C.skirtD : C.skirt, 5 + (i & 1)); }
    E.tube([-2, 0, 2.6 + B], [3.4, 0, 3 + B], 3.4, 4, C.coat, 8);
    arm(E, C, [3.4, -4.2, 3 + B], [6.6 + w, -8, 2.8], [10.4 + w, -8.6 - w, 1.8], 14); arm(E, C, [3.4, 4.2, 3 + B], [7.2 + w, 7, 2.8], [11.4 + w, 5.6 + w, 1.8], 18); info.hand = [11.4 + w, 5.6 + w, 1.8];
    cape(E, C, [4, 0, 9.4 + B], 0.1, [0.8, 1.8][w], [-1.4, -2.2][w], w * 2, info);
    head(E, C, [7.6, 0.4, 9 + B], 0.3 + w * 0.12, 1.6 + w, -1.8, 1 + w * 0.4, w, true, info, true);
    info.back = [-6, 0, 6];
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), sock = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, eyes: null, hand: null, feet: [null, null], tips: null, back: null };
      if (pose >= POSE.FALL + 2) drawFall(E, C, pose - POSE.FALL - 2, info); else drawStand(E, C, pose, info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.d[j] - F.d[i] > 2.2) shade[i] = 1; }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o4 = ((dir * CELL + y) * w + pose * CELL + x) * 4;
          if (F.d[i] > -1e8) {
            var sk = shade[i] ? (F.p[i] === SOCK_R ? 0.86 : 0.62) : 1;
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o4 / 4] = 1;
            if (F.p[i] === SOCK_R) sock[o4 / 4] = 1; else if (F.p[i] === SOCK_L) sock[o4 / 4] = 2;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o4 / 4] = 1;
          }
        }
        var pt = function (p) { return p ? F.px(p) : null; };
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ head: pt(info.head), eyes: info.eyes ? info.eyes.map(pt) : null, hand: pt(info.hand), feet: info.feet.map(pt), tips: info.tips ? info.tips.map(pt) : null, back: pt(info.back) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, sock: sock, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, shot 射出絲線之後幾秒, pact 射出盟約之後幾秒, cast 指引／道破之後幾秒, amend 修正之後幾秒, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; };
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.46 ? 2 : 3)));
    if (has(s.amend) && s.amend < 0.95) return POSE.AMEND + (s.amend < 0.1 ? 0 : (s.amend < 0.2 ? 1 : (s.amend < 0.7 ? 2 + ((s.amend / 0.1) | 0) % 2 : (s.amend < 0.82 ? 4 : 5))));
    if (has(s.cast) && s.cast < 0.4) return POSE.CAST + (s.cast < 0.08 ? 0 : (s.cast < 0.24 ? 1 : 2));
    if (has(s.pact) && s.pact < 0.34) return POSE.PACT + (s.pact < 0.05 ? 0 : (s.pact < 0.22 ? 1 : 2));
    if (has(s.shot) && s.shot < 0.34) return POSE.SHOOT + (s.shot < 0.05 ? 0 : (s.shot < 0.22 ? 1 : 2));
    if (s.moving) return POSE.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.09) | 0) % 6);
    return POSE.IDLE + ((t / 0.22) | 0) % 6;
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
