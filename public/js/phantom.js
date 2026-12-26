/*
 * PIXEL ARENA - 魅影的角色圖（V0.43，角色資料 look.head = 'phantom' ＋ look.tall；角色「魅影」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   高瘦男子，往後梳的黑髮；黑色晚禮服、V 領裡的白襯衫、白手套；立領長披風垂到腳後，暗紅的內襯從領口和下襬翻出來；
 *   素白面具遮住**他自己的右半邊**臉；右手一支銀頭短杖。面具碎掉之後（苦痛的傷痕）：面具沒了，右臉三道紅色的傷痕，披風的下襬撕成一條一條、有破洞。
 * 做法和 public/js/fortuna.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 沒有任何一個方向是左右翻轉來的，所以面具一定在同一邊。每一格都是重新擺、重新畫的（披風、髮尾、腳每一格位置都不一樣），不是把同一張圖平移或縮放。
 * 出手的姿勢裡短杖不在圖上：抽到的武器由 public/js/masque.js 照 info 的 hand、grip 另外畫。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Phantom.build(look) 回傳（格式和 PA.Tall.build() 一樣，另外多一張 tag）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { head, hand 右手, off 左手, hem 披風下襬的中間, cane 杖頭（出手的姿勢沒有） },
 *     tag：和 data 同樣大小，1 = 面具、2 = 傷痕、3 = 暗紅內襯、4 = 白手套（測試用） }
 * 座標：f 往前、r 往右（他自己的右手邊）、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Phantom = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var UP = 0, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄；後半段 SCARRED 起是面具碎掉之後的同一組）：
   *   站著 6（杖拄在身前，第 5 格轉一下杖頭）　走路 6　單手揮 4（後拉、出、過、收）　雙手揮 4　直刺 3（後拉、刺出、收）　開槍 3（抬手、後座、收）　重砸 4（高舉、砸、停、收）
   *   滑步 3（壓低、貼地、收）　解放 4（雙手抓住臉、往外撕開、披風炸開、落下）　倒下 4
   */
  var POSE = { IDLE: 0, WALK: 6, SLASH: 12, HEAVY: 16, THRUST: 20, SHOOT: 23, SMASH: 26, SLIDE: 30, FREE: 33, FALL: 37 }, SCARRED = 41, POSES = SCARRED * 2;
  var MASK = 50, SCARP = 51, LINING = 52, GLOVE = 53, TAG = {}; TAG[MASK] = 1; TAG[SCARP] = 2; TAG[LINING] = 3; TAG[GLOVE] = 4;

  function colorsOf(look) {
    var W = [255, 255, 255], skin = hex(look.skin || '#e6cdbd'), hair = hex(look.hair || '#1c1a22'), coat = hex(look.coat || '#1b1a22'), red = hex(look.lining || '#7c1424'), white = hex(look.shirt || '#f2f1f4'), mask = hex(look.vest || '#f4f2ee'),
      silver = hex(look.vestTrim || '#c9ccd6'), pants = hex(look.pants || '#16151c'), shoe = hex(look.boots || '#0f0e14');
    var C = {
      skin: [mul(skin, 0.62), mul(skin, 0.82), skin, mix(skin, W, 0.35)], hair: [[12, 11, 15], [22, 21, 28], [36, 35, 46], [86, 86, 112]],
      coat: [mul(coat, 0.7), [34, 34, 44], [58, 58, 74], [104, 104, 130]], lapel: [[24, 22, 30], [40, 38, 50], [66, 63, 80], [120, 118, 142]],
      cape: [[16, 12, 20], [30, 24, 36], [46, 38, 55], [72, 62, 86]], capeD: [[11, 8, 14], [20, 16, 25], [32, 26, 39], [50, 42, 60]],
      red: [mul(red, 0.5), mul(red, 0.76), red, mix(red, [255, 90, 100], 0.42)], pants: [mul(pants, 0.6), pants, [38, 37, 48], [62, 60, 76]], shoe: [mul(shoe, 0.7), [26, 25, 33], [54, 52, 66], [150, 148, 172]],
      glove: [[158, 156, 172], [212, 211, 222], white, W.slice()], mask: [[172, 168, 178], [218, 215, 220], mask, W.slice()], silver: [mul(silver, 0.45), mul(silver, 0.72), silver, W.slice()], wood: [[42, 30, 30], [74, 54, 50], [112, 84, 76], [160, 128, 116]]
    };
    C.shirt = fixed(white.slice()); C.shirtD = fixed([190, 188, 202]); C.eye = fixed([22, 14, 18]); C.scar = fixed(hex(look.glow || '#b8203a')); C.scarD = fixed(mul(red, 0.8)); C.redF = fixed(mix(red, [255, 80, 90], 0.22)); C.redD = fixed(mul(red, 0.72)); C.shine = fixed([148, 146, 172]); C.sheen = fixed([92, 89, 112]); C.tie = fixed([232, 230, 238]); C.sil = fixed(silver.slice()); C.silL = fixed(W.slice());
    C.outline = [9, 8, 13];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 一條腿：西裝褲 → 亮面皮鞋
  function leg(F, C, hip, q, s) {
    var kn = [hip[0] + 1.6 + q[0] * 0.42, s * (2.4 + (q[2] || 0) * 0.5), 6.6 + q[1] * 0.4], an = [q[0], s * (2.9 + (q[2] || 0)), 1.9 + q[1]];
    F.tube([hip[0], s * 1.9, hip[2]], kn, 1.9, 1.6, C.pants, 3); F.tube(kn, an, 1.6, 1.25, C.pants, 3);
    var toe = [an[0] + 3.7, an[1] + s * 0.5, Math.max(0.8, an[2] - 0.9)]; F.tube([an[0] - 1, an[1], Math.max(0.9, an[2] - 0.8)], toe, 1.35, 0.9, C.shoe, 4); F.dot([toe[0] - 0.9, toe[1], toe[2] + 1], fixed([176, 174, 196]), 4, 0.7);
  }
  // 袖子、白袖口、白手套
  function arm(F, C, sh, el, ha, pid) {
    F.tube(sh, el, 1.75, 1.5, C.coat, pid); var w = v3(el, ha, 0.72); F.tube(el, w, 1.5, 1.25, C.coat, pid); F.tube(w, v3(el, ha, 0.84), 1.4, 1.35, C.glove, pid + 1);
    F.ball(ha, [1.55, 1.5, 1.2], C.glove, GLOVE);
  }
  /*
   * 立領長披風：從領口往後放射的一片一片。內襯是暗紅的：領口裡面、前緣翻出來的邊、下襬掀起來的時候看得到。
   * o = { open 揚起多少, sw 往旁邊擺, bl 被風往後拉多長, wrap 往前包多少, k 第幾格（褶子每一格換位置）, torn 破了 }
   */
  function cape(F, C, N0, o, info) {
    var n = 14, i, pv = null, pr = null;
    for (i = -n; i <= n; i++) {
      var x = i / n, ax = Math.abs(x), ph = x * (1.02 + o.open * 0.9 + o.wrap), L = 17 - ax * 5.4 + o.bl * (1 - ax * 0.5) + Math.sin(i * 1.55 + o.k * 1.05) * 0.6 + o.open * 2.6;
      var rag = 0; if (o.torn) { rag = [0.2, 0.9, 0.5, 0.1, 0.3, 0.95, 0.7][(i + 28) % 7]; L -= rag > 0.6 ? 6.4 * rag : (rag > 0.4 ? 1.6 : -0.8); }
      var lift = o.open * (5 + 6 * ax), a = Math.PI + ph, c = Math.cos(a), s = Math.sin(a); if (Math.abs(s) > 0.1) L = Math.min(L, (16 - Math.abs(o.sw)) / Math.abs(s)); if (c < -0.1) L = Math.min(L, 18 / -c);
      var A = [N0[0] + c * 1.6, N0[1] + s * 3.8, N0[2]], M = [N0[0] + c * L * 0.52, N0[1] + s * L * 0.62 + o.sw * 0.35, N0[2] - 3 + lift * 0.6], B = [N0[0] + c * L, N0[1] + s * L * 0.96 + o.sw, Math.max(2.4, N0[2] - 9.4 + lift)];
      var fold = (i + 42 + (o.k >> 1)) % 4, m = fold === 0 ? C.capeD : C.cape, hem = along(B, [c, s, 0], 0.7);
      F.tube(A, M, 1.0, 1.15, m, 10); 
      if (o.torn && rag > 0.6) F.tube(M, v3(M, B, 0.5), 0.8, 0.25, m, 10); else F.tube(M, B, o.torn ? 0.85 : 1.15, o.torn ? 0.4 : 0.9, m, 10);
      if (fold === 2) F.line(v3(A, M, 0.5), v3(M, B, 0.7), C.sheen, 10, 0.9);                                // 褶子頂上的一道光
      // 下襬翻出來的暗紅內襯：每隔幾片露一段，掀起來的時候整圈都是
      if (o.open > 0.35 || (fold > 0 && Math.abs(o.sw) + o.bl > 0.9) || ax > 0.72) F.tube(v3(M, B, o.open > 0.35 ? 0.5 : 0.8), hem, 0.8, 0.55, C.red, LINING);
      if (pv && !(o.torn && (rag > 0.62 || pr > 0.62))) F.line(pv, hem, i % 3 ? C.redD : C.redF, LINING, 1.4);
      pv = hem; pr = rag;
      if (ax === 1) { F.line(along(A, [0, 0, 1], 0.4), M, C.redF, LINING, 1.6); F.line(M, hem, C.redF, LINING, 1.6); }      // 前緣
      if (i === 0) info.hem = hem;
    }
    // 立領：兩片尖尖的領子豎在頭的兩邊，裡面是紅的
    for (i = -1; i <= 1; i += 2) {
      var p0 = [N0[0] - 3.6, N0[1] + i * 1.2, N0[2] + 3], p1 = [N0[0] - 0.6, N0[1] + i * 5.2, N0[2] + 3.4], p2 = [N0[0] + 4.2, N0[1] + i * 6.4, N0[2] + 2.8];
      F.tube(p0, p1, 1.1, 1.05, C.cape, 13); F.tube(p1, p2, 1.0, 0.35, C.cape, 13); F.tube([p0[0] + 1.2, p0[1], p0[2] - 0.6], [p1[0] + 0.6, p1[1] - i * 1.3, p1[2] - 0.4], 0.8, 0.8, C.red, LINING); F.tube([p1[0] + 0.6, p1[1] - i * 1.3, p1[2] - 0.4], [p2[0] - 0.6, p2[1] - i * 1, p2[2] - 0.4], 0.8, 0.4, C.red, LINING); F.line([p0[0] + 0.8, p0[1], p0[2] + 0.9], [p1[0] + 0.2, p1[1] - i * 0.9, p1[2] + 0.7], C.redF, LINING, 1.4); F.line([p1[0] + 0.2, p1[1] - i * 0.9, p1[2] + 0.7], [p2[0] - 0.4, p2[1] - i * 0.8, p2[2] + 0.6], C.redF, LINING, 1.4);
    }
  }
  // 頭：從正上方看是往後梳的黑髮（幾道梳痕的反光），前面露出一圈臉；右半邊是白面具，碎掉之後是三道傷痕
  function head(F, C, H, turn, k, torn, shut, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    F.ball(at(2.5, 0, -0.8), [3.7, 3.1, 2.6], C.skin, 34);
    F.tube(at(5.5, -0.2, -1.2), at(6.3, -0.2, -1.6), 0.7, 0.5, C.skin, 34);                     // 鼻尖
    if (!torn) {                                                                          // 面具：右半邊臉，邊緣往外翻一點
      F.ball(at(3.1, 1.7, 0.1), [3.5, 2.3, 2.5], C.mask, MASK); F.tube(at(4.6, 0.4, 0.6), at(6, 0.4, -0.6), 0.6, 0.5, C.mask, MASK); F.line(at(5, 1.5, 1.2), at(4.8, 2.4, 1.2), C.eye, 38, 3.2); F.dot(at(3.4, 2.8, 1.7), C.silL, 38, 2.2);
    } else {
      F.ball(at(3, 1.6, -0.4), [3, 1.9, 2.2], C.skin, 36);
      F.line(at(5.2, 0.9, 1), at(2.6, 2.9, 1.6), C.scar, SCARP, 3.2); F.line(at(4.6, 2.2, 0.8), at(3.4, 0.9, 1.7), C.scar, SCARP, 3.2); F.line(at(3.4, 3.1, 0.9), at(1.9, 2.1, 1.8), C.scarD, SCARP, 3); F.dot(at(4.9, 1.8, 1.2), C.eye, 38, 3.4);
    }
    if (shut) F.line(at(4.8, -2, 1), at(4.8, -1.1, 1), C.eye, 38, 3); else F.dot(at(5, -1.6, 1), C.eye, 38, 3);
    F.ball(at(-0.9, 0, 0.35), [3.7, 3.4, 3.2], C.hair, 35);
    for (i = -2; i <= 2; i++) { var e = at(-5.4 - (i & 1) * 0.6, i * 1.25 + Math.sin(k * 1.05 + i) * 0.4, -1.6); F.tube(at(-2.6, i * 1.3, 1.6), e, 1.1, 0.35, C.hair, 35); }      // 梳到腦後的髮尾
    F.line(at(1.4, -1.2, 3), at(-3, -1.5, 2.4), C.shine, 35, 0.9); F.line(at(1.6, 0.5, 3.1), at(-2.2, 0.5, 3), C.sheen, 35, 0.9); F.line(at(1, 1.8, 2.7), at(-2.6, 1.9, 2.2), C.sheen, 35, 0.9);
    if (torn) { F.tube(at(1.6, 0.9, 2.2), at(4.3, 1, 1.9), 0.6, 0.25, C.hair, 37); F.tube(at(1.4, -0.7, 2.4), at(4, -0.9, 1.8), 0.6, 0.25, C.hair, 37); }      // 落到額前的兩綹
    info.head = at(0, 0, 3);
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i) {
    var P = { lean: 0, twist: 0, low: 0, feet: [[5.6, 0, 0.5], [5, 0, 0.5]], L: [[-0.4, -5.8, 13], [1.6, -5.6, 9]], R: [[1.4, 6, 13.2], [6.4, 4.6, 12.2]], cane: true, tip: [15, 9.4, 0.6], open: 0, sw: 0, bl: 0, wrap: 0.1, head: [0.7, 0, 6.4], turn: 0, k: i % 6, shut: false }, w, a, sn, cs;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i < POSE.WALK) {
      w = i; a = w / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); set({ k: w, sw: sn * 0.7, bl: cs * 0.35, shut: w === 3, turn: [0, 0.04, 0.1, 0.12, 0.04, -0.02][w] });
      P.L = [[-0.6, -5.8, 13 + sn * 0.2], [1.2 + sn * 0.2, -5.9, 9]]; P.R = [[1.4, 6, 13.2 + sn * 0.2], [6.5, 4.6 + cs * 0.12, 12.2 + sn * 0.2]]; P.tip = w === 4 ? [16.4, 6.6, 2.4] : (w === 5 ? [16, 8, 1.4] : [15, 9.4, 0.6]);
    } else if (i < POSE.SLASH) {
      w = i - POSE.WALK; a = (w + 0.25) / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a);
      set({ k: w, feet: [[5.6 + sn * 4.6, Math.max(0, cs) * 1.8, 0], [5.6 - sn * 4.6, Math.max(0, -cs) * 1.8, 0]], lean: 1.4, twist: sn * 0.1, sw: -sn * 1.8, bl: 2.4 + Math.abs(cs) * 1.1, wrap: -0.06, turn: -sn * 0.05 });
      P.L = [[0.2 + sn * 1.6, -5.9, 12.6], [2.6 + sn * 3.4, -5.7, 9.4]]; P.R = [[0.8 - sn * 1.2, 6, 13], [5 - sn * 2, 5.8, 11.8]]; P.tip = [-4.6 - sn * 3, 11.6, 6.4];      // 走路時杖尖離地，夾在身側晃
    } else if (i < POSE.THRUST) {
      var two = i >= POSE.HEAVY; w = (i - POSE.SLASH) % 4; set({ cane: false, k: w * 2 + 1, lean: [-0.6, 2, 2.2, 0.8][w], twist: [0.42, 0.06, -0.42, -0.2][w], sw: [1.6, -0.6, -2.4, -1][w], bl: [0.6, 1.8, 2.2, 1][w], open: two ? [0.1, 0.24, 0.3, 0.1][w] : [0, 0.12, 0.16, 0][w], feet: [[4.4, 0, 0.6], [8.4, 0, 0.6]] });
      P.R = [[[-1.4, 7, 14.4], [-2.6, 9.6, 15]], [[4.6, 6, 14], [10.4, 3.4, 13.4]], [[5, 1.6, 14.4], [8.2, -5, 13.4]], [[4.6, 3.4, 13.4], [8.8, -1.4, 12.2]]][w];
      P.L = two ? [[[1.6, -3, 14.6], [-0.4, 7.6, 14.6]], [[4.8, -4, 14], [9, 1, 13]], [[3.6, -6, 14], [7, -6.6, 13]], [[4.2, -4.6, 13.4], [7.8, -3.4, 12]]][w] : [[[2.4, -6, 13], [5.6, -4.6, 12]], [[-0.8, -6.6, 13], [-1.6, -8.6, 11]], [[-1.6, -6.4, 13], [-3.4, -8, 11]], [[-0.6, -6.2, 13], [0.6, -7.2, 10]]][w];
    } else if (i < POSE.SHOOT) {
      w = i - POSE.THRUST; set({ cane: false, k: w * 2, lean: [-1, 3, 1.2][w], twist: [0.36, -0.34, -0.12][w], sw: [1, -0.8, -0.4][w], bl: [0.4, 3.2, 1.6][w], feet: [[4, 0, 0.4], [9.6, 0, 0.2]] });
      P.R = [[[-2.4, 6.6, 13], [0.8, 6.4, 13.2]], [[6.4, 4, 14], [13, 1.2, 14]], [[4.4, 5, 13.4], [9.4, 3, 13]]][w]; P.L = [[[2.8, -5.6, 13], [6.8, -3, 13]], [[-1.8, -6.4, 13], [-4, -8, 11.4]], [[-0.8, -6.4, 13], [0, -7.6, 10.6]]][w];
    } else if (i < POSE.SMASH) {
      w = i - POSE.SHOOT; set({ cane: false, k: w * 2 + 1, lean: [0.2, -0.8, 0][w], twist: [-0.26, -0.3, -0.12][w], sw: [-0.2, 0.4, 0.2][w], bl: [0.4, 1.4, 0.6][w], feet: [[4.4, 0, 0.6], [7.6, 0, 0.6]] });
      P.R = [[[4.4, 5, 14], [11, 2.4, 14.6]], [[3.4, 5.6, 14.6], [9, 3, 16.4]], [[3.6, 5.6, 13.6], [8.4, 4.4, 12.8]]][w]; P.L = [[-1.6, -6, 13], [-3.2, -4.4, 10]];      // 另一隻手背在身後
    } else if (i < POSE.SLIDE) {
      w = i - POSE.SMASH; set({ cane: false, k: w + 2, lean: [-1.8, 2.6, 2.8, 1][w], low: [0, 1.6, 1.8, 0.6][w], twist: [0.2, -0.12, -0.12, 0][w], bl: [-0.6, 2.6, 1.8, 0.8][w], open: [0.05, 0.34, 0.2, 0][w], feet: [[4.4, 0, 1], [8.6, 0, 1]] });
      P.R = [[[-1.6, 5.4, 18], [-2.6, 3.4, 23]], [[5, 4.6, 14.6], [11, 1.6, 11]], [[5, 4.6, 14], [11, 1.8, 9.6]], [[4.4, 5, 13.4], [8.8, 3, 11.4]]][w]; P.L = [[[-1.2, -5.4, 17], [-2.8, -0.6, 21.6]], [[4.4, -4.6, 14.4], [9.4, -0.6, 11.4]], [[4.4, -4.6, 14], [9.4, -0.6, 10]], [[1.6, -6, 13], [4, -5.6, 10]]][w];
    } else if (i < POSE.FREE) {
      w = i - POSE.SLIDE; set({ k: w * 2, low: [2.4, 3.2, 1.2][w], lean: [3, 4, 1.8][w], bl: [4.4, 6, 3][w], wrap: [-0.3, -0.46, -0.1][w], sw: [0.4, -0.5, 0.3][w], feet: [[[11, 0, 0.4], [0.6, 0, 0.6]], [[12.6, 0, 0.6], [-1.6, 0.6, 0.8]], [[8, 0, 0.4], [4, 0, 0.4]]][w] });
      P.R = [[[-1, 6.4, 13], [-3, 8.4, 10.6]], [[-2.4, 6.6, 13], [-6, 8.6, 10.4]], [[0.8, 6, 13], [4, 6.2, 12]]][w]; P.L = [[[3.4, -5.6, 13], [7.6, -4, 11.6]], [[4.4, -5.2, 13], [9.4, -3, 11.4]], [[1.4, -6, 13], [4, -5.6, 10]]][w]; P.tip = [[-8.6, 11.4, 9.4], [-12.4, 11, 9.6], [7.4, 8.4, 5]][w];
    } else if (i < POSE.FALL) {
      w = i - POSE.FREE; set({ cane: false, k: w, open: [0.05, 0.6, 0.8, 0.4][w], low: [1.6, 0, 0, 0.4][w], lean: [1.6, -0.8, -1.4, 0][w], bl: [0, 1.4, 1.2, 0.8][w], sw: [0, 0, 0.5, -0.4][w], shut: w === 0, feet: [[5.6, 0, 1.6], [5.6, 0, 1.6]] });
      P.R = [[[4.6, 4.6, 14.6], [7, 1.6, 17]], [[2.4, 6.6, 15.6], [6.4, 9, 17.4]], [[0.4, 7.4, 16], [2.4, 12.4, 18]], [[1.6, 6.8, 14], [4.6, 9, 13]]][w]; P.L = [[[4.6, -4.6, 14.6], [7, -1.6, 17]], [[2.4, -6.6, 15.6], [6.4, -9, 17.4]], [[0.4, -7.4, 16], [2.4, -12.4, 18]], [[1.6, -6.8, 14], [4.6, -9, 13]]][w];
    } else {
      w = i - POSE.FALL; set({ cane: false, k: w });
      if (w === 0) set({ lean: -2.4, twist: 0.3, L: [[-0.4, -7, 15], [3, -10, 16]], R: [[-0.4, 7, 15], [3, 10, 16]], open: 0.35, bl: -1.6, turn: -0.35, feet: [[8, 0, 0.8], [4.6, 0, 0.8]] });
      else set({ low: 6, lean: 1.8, shut: true, L: [[4, -6.2, 11], [7.4, -5, 5.6]], R: [[4, 6.2, 11], [7.8, 5.6, 5.6]], feet: [[7, 0, 2], [6, 0, 2.4]], head: [2.4, 0.4, 5], turn: 0.24, bl: 0.6, open: 0.18, sw: 1 });
    }
    return P;
  }

  // 銀頭短杖：手握著杖頭下面，另一端是金屬尖。杖頭一顆銀球
  function cane(F, C, ha, tip, info) {
    var d = norm([tip[0] - ha[0], tip[1] - ha[1], tip[2] - ha[2]]), top = along(ha, d, -3.2);
    F.tube(ha, tip, 0.85, 0.7, C.wood, 24); F.line(along(tip, d, -1.6), tip, C.sil, 25, 1); F.ball(top, [1.7, 1.7, 1.5], C.silver, 26); F.dot(along(top, [0, 0, 1], 1.3), C.silL, 26, 0.6); info.cane = top;
  }
  function drawStand(E, C, pi, torn, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.8 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.5, v[1], Math.max(2, v[2] - low)]; }
    var hip = [P.lean * 0.3 - 0.2, 0, 8.8 - low * 0.4];
    leg(E, C, hip, P.feet[0], 1); leg(E, C, hip, P.feet[1], -1);
    for (i = -1; i <= 1; i += 2) E.tube([hip[0] - 1, i * 1.5, hip[2]], [hip[0] - 6.4 - P.bl * 0.4, i * 2 + P.sw * 0.4, 5], 1.6, 0.8, C.coat, 7);      // 燕尾
    E.tube(hip, up(0, 0, -1.2), 2.6, 3.1, C.coat, 8); E.ball(up(0.2, 0, 0), [3.1, 4.4, 2.5], C.coat, 8);
    for (i = -1; i <= 1; i += 2) E.ball(up(0, i * 4, 0), [2, 1.9, 1.9], C.coat, 9);
    E.line(up(3.4, -0.7, 1), up(2.2, -0.9, 2.2), C.shirt, 12, 1.5); E.line(up(3.6, 0, 1), up(2.2, 0, 2.3), C.shirt, 12, 1.5); E.line(up(3.4, 0.7, 1), up(2.2, 0.9, 2.2), C.shirtD, 12, 1.5); E.dot(up(3.9, -0.7, 1.4), C.tie, 12, 2); E.dot(up(3.9, 0.7, 1.4), C.tie, 12, 2);
    E.line(up(3.2, -1.7, 1), up(1.6, -2.1, 2), C.sheen, 12, 1.4); E.line(up(3.2, 1.7, 1), up(1.6, 2.1, 2), C.sheen, 12, 1.4);      // 亮面的翻領
    cape(E, C, up(-1.6, 0, 2), { open: P.open, sw: P.sw, bl: P.bl, wrap: P.wrap, k: P.k, torn: torn }, info);
    arm(E, C, up(0.4, -4.4, -0.3), lift(P.L[0]), lift(P.L[1]), 14); arm(E, C, up(0.4, 4.4, -0.3), lift(P.R[0]), lift(P.R[1]), 18);
    info.hand = lift(P.R[1]); info.off = lift(P.L[1]);
    if (P.cane) cane(E, C, info.hand, [P.tip[0] + P.lean * 0.5, P.tip[1], P.tip[2]], info);
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P.turn, P.k, torn, P.shut, info);
  }
  // 趴倒：臉朝下，披風整片攤在背上
  function drawFall(E, C, w, torn, info) {
    var B = [1.6, 0.6][w];
    leg(E, C, [-3, 0, 3], [-9.4 - w, 0.2, 0.6 + w * 0.6], 1); leg(E, C, [-3, 0, 3], [-8 - w, 0.2, 1 + w], -1);
    E.tube([-2, 0, 2.6 + B], [3.4, 0, 3 + B], 3, 3.6, C.coat, 8);
    arm(E, C, [3.4, -4, 3 + B], [6.6 + w, -7.4, 2.8], [10.8 + w, -8 - w, 1.8], 14); arm(E, C, [3.4, 4, 3 + B], [7.4 + w, 6.4, 2.8], [12 + w, 5 + w, 1.8], 18); info.hand = [12 + w, 5 + w, 1.8]; info.off = [10.8 + w, -8 - w, 1.8];
    cape(E, C, [4, 0, 9.6 + B], { open: 0.12, sw: [0.8, 1.8][w], bl: [0, 1.4][w], wrap: 0, k: w * 2, torn: torn }, info);
    head(E, C, [7.6, 0.4, 9 + B], 0.3 + w * 0.12, w, torn, true, info);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };
  // kit 的 put 把不打光的顏色記成 99；這裡要認得出面具、傷痕、內襯，所以記下來的還是原本的編號
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, hand: null, off: null, hem: null, cane: null }, torn = pose >= SCARRED, pi = pose % SCARRED, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      if (pi >= POSE.FALL + 2) drawFall(E, C, pi - POSE.FALL - 2, torn, info); else drawStand(E, C, pi, torn, info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.d[j] - F.d[i] > 2.4) shade[i] = 1; }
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
        infoAll[dir].push({ head: pt(info.head), hand: pt(info.hand), off: pt(info.off), hem: pt(info.hem), cane: pt(info.cane) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  // 每一種武器用哪一組出手的姿勢（照格子 form.no：手斧、錐、手半劍、槍、錘子、大劍、長槍、鞭子、鐮刀）
  var FORM = ['SLASH', 'THRUST', 'SLASH', 'SHOOT', 'SMASH', 'HEAVY', 'THRUST', 'SLASH', 'HEAVY'];
  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度, scar 面具碎了, no 正在用哪一種武器（-1 = 沒有）, step 出手到第幾格（0 後拉、1 出、2 過、3 收）,
   *                    slide 滑步之後幾秒, free 斬斷思維之後幾秒, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, b = s.scar ? SCARRED : 0, k;
    if (has(s.fall)) return b + POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.46 ? 2 : 3)));
    if (has(s.slide) && s.slide < 0.2) return b + POSE.SLIDE + (s.slide < 0.03 ? 0 : (s.slide < 0.12 ? 1 : 2));
    if (s.no >= 0) { k = FORM[s.no]; return b + POSE[k] + Math.min(k === 'THRUST' || k === 'SHOOT' ? 2 : 3, k === 'THRUST' || k === 'SHOOT' ? (s.step > 1 ? s.step - 1 : s.step) : s.step); }
    if (has(s.free) && s.free < 0.5) return b + POSE.FREE + (s.free < 0.1 ? 0 : (s.free < 0.18 ? 1 : (s.free < 0.36 ? 2 : 3)));
    if (s.moving) return b + POSE.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.085) | 0) % 6);
    return b + POSE.IDLE + ((t / 0.24) | 0) % 6;
  }

  return { build: build, pick: pick, FORM: FORM, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, SCARRED: SCARRED, POSE: POSE };
});
