/*
 * PIXEL ARENA - 歌利亞勇士的角色圖（V0.50，角色資料 look.head = 'paragon' ＋ look.tall；測試用角色「歌利亞勇士」）
 *
 * 俯視角、8 個方向、程式產生、沒有外部圖片。和歌利亞同一套黑鐵重甲（零件直接用 public/js/goliath.js 的 parts），放大 2.08 倍（歌利亞 1.74），格子 96×96，是全遊戲最高大的人形角色。
 *   和後輩不一樣的地方：甲上多幾道縫，縫裡永遠透著暗紅的光（記號色 SEAM 的像素由 colossus.js 蓋上光，越戰越勇幾層就亮到哪一階）；巨劍平常就扛在肩上，比整個人還長。
 *   巨劍和身體分開畫（blade()），長度超過格子，不會被裁掉。揮完那兩秒劍砍在左前方的地裡：cut = 劍尖那一頭有多長埋在地下，一次一次往外拔就越來越短。
 * 只算像素，瀏覽器和 Node 都能載入：PA.Paragon.maker(look).done()；回傳的格式和 PA.Goliath 一樣，wp[姿勢] 多 cut。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./figure.js'), require('./goliath.js'));
  else { root.PA = root.PA || {}; root.PA.Paragon = factory(root.PA.Figure, root.PA.Goliath); }
})(typeof self !== 'undefined' ? self : this, function (G, GO) {
  'use strict';
  var X = GO.parts, TAU = Math.PI * 2, SCALE = 2.08, CELL = 96, LIFT = 28, RING = 35, SEAM = GO.SEAM;
  /*
   * 姿勢（圖集的欄；最多 42 個，整張圖才不會超過 4096 寬，舊手機放得下）：
   *   站著 4、走路 6（劍一直扛在肩上）　舉劍 3、舉著 2　揮出 4　劍砍進地裡 1、拔兩輪各 3、拔鬆了 1　扛回肩上 2　抓起隊友 3、擲出 3　受擊 2（從前面、從後面）　倒下 5
   */
  var POSE = { IDLE: 0, WALK: 4, RAISE: 10, HOLD: 13, CLEAVE: 15, BURY: 19, FREE: 27, HOIST: 29, TOSS: 32, HURT: 35, FALL: 37 }, POSES = 42;
  // 拔劍的那八格：身體往前壓、蹲低握住、往後仰著拔……cut 一次比一次短
  var PULL = [
    { lean: 5, low: 4.2, twist: -0.62, tilt: -0.4, R: [[6, 4, 11], [12.4, -6.4, 7.4]], L: [[4.4, -10, 11], [10.4, -11, 7.6]], a: -1.1, p: -0.42, cut: 25, feet: [[-5, 0], [7, 0]] },
    { lean: 3.8, low: 5, twist: -0.5, tilt: -0.3, R: [[6, 4.6, 11], [11.8, -5.4, 7.6]], L: [[4.6, -10, 11], [10.2, -10.4, 7.8]], a: -1.06, p: -0.42, cut: 24, feet: [[-2.6, 0], [6, 0]] },
    { lean: 0.4, low: 3.4, twist: -0.42, tilt: 0.3, R: [[4.4, 5, 12.4], [10, -5.6, 9.4]], L: [[3, -9.8, 12.4], [8.2, -10.4, 9.6]], a: -1.02, p: -0.42, cut: 22, feet: [[-2.6, 0], [6.4, 0]] },
    { lean: -3, low: 3, twist: -0.36, tilt: 0.9, R: [[2.4, 5.6, 13.4], [8.2, -5.8, 10.8]], L: [[1, -9.8, 13.4], [6.2, -10.6, 11]], a: -0.96, p: -0.4, cut: 20, feet: [[-3.4, 0], [6.8, 0]] },
    { lean: 3.2, low: 5.2, twist: -0.48, tilt: -0.3, R: [[5.6, 4.6, 11.2], [11, -5.4, 8.2]], L: [[4.2, -10, 11.2], [9.4, -10.4, 8.4]], a: -1.08, p: -0.36, cut: 17, feet: [[-3.4, 0], [6.8, 0]] },
    { lean: -0.6, low: 3.4, twist: -0.38, tilt: 0.4, R: [[3.8, 5.2, 12.8], [9.2, -5.8, 10.4]], L: [[2.4, -9.8, 12.8], [7.2, -10.6, 10.6]], a: -1.02, p: -0.34, cut: 13, feet: [[-4, 0], [7, 0]] },
    { lean: -4, low: 2.6, twist: -0.3, tilt: 1, R: [[1.4, 6, 14], [7, -6.2, 12.4]], L: [[0, -9.8, 14], [5, -11, 12.6]], a: -0.94, p: -0.28, cut: 9, feet: [[-4.6, 0], [7, 0]] },
    { lean: -5, low: 1.2, twist: -0.2, tilt: 1.2, R: [[0, 7, 15.6], [5.4, -5, 15.4]], L: [[-1, -9.8, 15.4], [3.4, -10.4, 15.6]], a: -1.2, p: -0.06, cut: 0, feet: [[-7, 0], [5, 0]] }
  ];
  function poseOf(i) {
    var P = X.base(), w, a, q; X.shoulder(P); P.wp = { a: 2.86, p: 0.2 };
    if (i < POSE.WALK) { a = i / 4 * TAU; P.br = 0.6 + Math.sin(a) * 0.8; P.turn = [0, -0.05, -0.08, -0.03][i]; P.R[1][2] += Math.sin(a) * 0.4; P.head[0] += Math.cos(a) * 0.3; P.feet = [[2.6, 0], [-2, 0]]; }
    else if (i < POSE.RAISE) { q = X.walk(P, i - POSE.WALK, 1.12); P.L[1][0] += q[0] * 4.4; P.L[0][0] += q[0] * 1.8; P.R[1][0] -= q[0] * 0.8; P.wp.a = 2.86 - q[0] * 0.05; P.lean += 0.4; }
    else if (i < POSE.HOLD) {                               // 從肩上甩起來、兩手舉到右後方高處
      w = i - POSE.RAISE; P.feet = [[-3.6, 0], [5, 0]]; P.twist = [0.2, 0.54, 0.76][w]; P.lean = [2, 0, -1.6][w]; P.low = [2.6, 1.4, 0.4][w];
      P.R = [[[2, 12, 14], [4, 10.6, 18]], [[-3, 12, 17], [-1.6, 11, 21]], [[-5, 10.6, 18], [-4, 9.4, 23]]][w]; P.L = [[[4, -8.6, 13], [6.4, 4.4, 14]], [[3, -8, 15], [3, 6, 19]], [[2, -7.6, 17], [0.4, 5, 24]]][w]; P.wp = { a: [2.6, 2.3, 2.08][w], p: [0.24, 0.34, 0.44][w] }; P.turn = [-0.1, -0.3, -0.5][w];
    } else if (i < POSE.CLEAVE) { w = i - POSE.HOLD; P.feet = [[-4.4 + w * 0.6, 0], [5.6 - w * 0.5, w * 0.8]]; P.twist = 0.86; P.lean = -2; P.low = 0.4 + w * 0.5; P.br = 1.2; P.R = [[-5.2, 10.2, 18], [-4.8, 8.6, 24]]; P.L = [[1.6, -7.4, 17], [-0.6, 4.2, 25]]; P.wp = { a: 1.98 + w * 0.05, p: 0.46 }; P.turn = -0.6; }
    else if (i < POSE.BURY) {                               // 整個人連腳步一起甩過去的一刀
      w = i - POSE.CLEAVE; P.feet = [[[-5, 0], [6.6, 0]], [[-4, 0], [7, 0]], [[-5.4, 0], [6, 0]], [[-5.4, 0], [6, 0]]][w]; P.lean = [2.4, 5, 5.4, 4.4][w]; P.twist = [0.8, 0.26, -0.44, -0.9][w]; P.low = [0.4, 2, 2.8, 3.2][w]; P.turn = -P.twist * 0.6;
      P.R = [[[1.6, 11, 15], [7, 10.4, 15]], [[6.4, 8.4, 14], [12.8, 3.8, 12]], [[7.4, 4.6, 13], [12.6, -4.4, 11]], [[5, 0.8, 12.6], [7.2, -10.4, 10]]][w]; P.L = [[[5, -6.4, 15], [6.6, 5.8, 15]], [[6.6, -7, 14], [10.2, -0.4, 12]], [[5.2, -8.6, 13], [8.2, -8, 11]], [[0.8, -10.6, 12.6], [2.2, -12.6, 10]]][w]; P.wp = { a: [1.34, 0.36, -0.74, -1.62][w], p: 0 }; P.skirt = [1.8, 0.4, -1.8, -2.6][w];
    } else if (i < POSE.FREE) { q = PULL[i - POSE.BURY]; for (w in q) if (w === 'R' || w === 'L' || w === 'feet') P[w] = q[w].map(function (v) { return v.slice(); }); else if (w === 'lean' || w === 'low' || w === 'twist' || w === 'tilt') P[w] = q[w]; P.wp = { a: q.a, p: q.p, cut: q.cut }; P.turn = -0.3 - q.twist * 0.4; P.skirt = -1.4; }
    else if (i < POSE.HOIST) { w = i - POSE.FREE; P.lean = [-1, 0.6][w]; P.low = [0.6, 0.4][w]; P.twist = [-0.34, 0.1][w]; P.feet = [[-2, 0], [3.4, 0]]; P.R = [[[2.4, 4, 17], [4, -2.4, 21]], [[2.4, 10, 15], [5, 6.6, 20]]][w]; P.L = [[[1.4, -10.4, 15], [4, -7.6, 18]], [[1, -12.6, 14], [4.6, -11, 11]]][w]; P.wp = { a: [-2.1, -2.9][w], p: [0.4, 0.34][w] }; }
    else if (i < POSE.TOSS) { w = i - POSE.HOIST; P.lean = [4, 1.4, -2.6][w]; P.low = [4.4, 1.6, 0][w]; P.twist = [0.24, -0.16, -0.6][w]; P.feet = [[[4.4, 0], [-3.6, 0]], [[4, 0], [-4, 0]], [[5.4, 0], [-5.4, 0]]][w]; P.L = [[[7, -9.6, 12], [14, -6, 9]], [[4.4, -11, 17], [8.4, -8.6, 23]], [[-3, -11.8, 21], [-3.4, -8, 30]]][w]; P.palm = 1; P.tilt = [0, 0.3, 0.9][w]; }
    else if (i < POSE.HURT) { w = i - POSE.TOSS; P.lean = [6.4, 5.6, 3][w]; P.low = [2.6, 2.4, 1.2][w]; P.twist = [0.72, 0.6, 0.3][w]; P.turn = -P.twist * 0.5; P.feet = [[-6, 0], [7, 0]]; P.L = [[[8, -8.4, 19], [15.6, -3, 21]], [[8, -8.6, 15], [15.4, -3.6, 12]], [[6, -10, 13], [12, -7, 10]]][w]; P.skirt = [2, 1.4, 0.4][w]; }
    else if (i < POSE.FALL) { w = i - POSE.HURT; P.lean = w ? 2.4 : -1.4; P.twist = w ? -0.18 : 0.18; P.turn = w ? 0.2 : -0.26; P.tilt = w ? -0.2 : 0.6; P.L[1] = w ? [6, -11.4, 9] : [2.6, -13.4, 11]; P.wp.a = w ? 2.78 : 2.96; }
    else { w = i - POSE.FALL; P.lean = [-2, 2.4][w]; P.low = [2, 9.4][w]; P.twist = [0.26, 0.1][w]; P.turn = [-0.3, -0.12][w]; P.tilt = [0.8, 0][w]; P.L = [[1, -12, 12], [[4, -14, 12], [7, -12, 4]][w]]; P.R = [[0, 12, 12], [[-1, 14, 10], [4, 13, 4]][w]]; P.wp = { a: [2.3, 1.3][w], p: [-0.2, 0][w] }; P.head = [[1.6, 0, 6.4], [3.4, 0, 5]][w]; }
    return P;
  }
  // 比後輩多的縫：肩甲橫著裂開兩道、胸甲和背甲各兩道斜的、頭盔兩側
  function seams(E, C, up, P) {
    var s, S = C.seam;
    for (s = -1; s <= 1; s += 2) {
      E.line(up(2.8, s * 5.8, 5.6), up(2, s * 10.6, 5.4), S, 34, 1.5); E.line(up(-3.4, s * 5.8, 5.6), up(-2.4, s * 10.6, 5.4), S, 34, 1.5); E.line(up(4.6, s * 12.4, 2.6), up(-1, s * 14, 2.6), S, 34, 1.6);
      E.line(up(7, s * 1.6, 3), up(5.2, s * 5, 3.2), S, 34, 1.6); E.line(up(-7, s * 1.4, 4.4), up(-4.4, s * 3.8, 4.6), S, 34, 1.6);
      E.line(up(P.head[0] + 1.4, s * 4.5, P.head[2] + 1.6), up(P.head[0] - 2.6, s * 4.1, P.head[2] + 1.6), S, 44, 1.6);
    }
  }
  function maker(look) {
    var C = X.colorsOf(look || {});
    return G.maker({ cell: CELL, scale: SCALE, poses: POSES, lift: LIFT, ring: RING, line: C.outline, draw: function (E, i, info) { if (i >= POSE.FALL + 2) X.fall(E, C, i - POSE.FALL - 2, info); else X.body(E, C, poseOf(i), info, seams); } });
  }
  // 巨劍：從手到劍尖 59（放大 2.08 倍 = 123 px，揮出去的時候剛好到 150 px）。cut 埋在地裡多長；hot 刃燒紅到第幾階（0 平常、1 ~ 2 越戰越勇五層）
  var LEN = 59, BUTT = 11, HALF = 5;
  function blade(look, ang, p, hot, cut) { return X.bladeOf(look, ang, p, { cell: 270, scale: SCALE, len: LEN, butt: BUTT, half: HALF, cut: cut || 0, hot: hot || 0 }); }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, raise 舉劍做到幾成 0 ~ 1, cleave 揮出做到幾成, bury 拔劍做到幾成,
   *   hoist 抓著隊友幾秒, toss 擲出去幾秒, hurt 0 從前面 / 1 從後面, fall 倒下幾秒 }
   */
  var HEAVE = [1, 2, 3, 3, 1, 2, 3, 3, 4, 5, 6, 6, 4, 5, 6, 6];      // 拔四次：前兩次在深的地方、後兩次快出來了
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, u;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.2 ? 0 : (s.fall < 0.5 ? 1 : (s.fall < 0.66 ? 2 : (s.fall < 0.82 ? 3 : 4))));
    if (has(s.cleave)) return POSE.CLEAVE + Math.max(0, Math.min(3, Math.floor(s.cleave * 4)));
    if (has(s.raise)) return s.raise < 0.16 ? POSE.RAISE : (s.raise < 0.34 ? POSE.RAISE + 1 : (s.raise < 0.56 ? POSE.RAISE + 2 : POSE.HOLD + ((t / 0.11) | 0) % 2));
    if (has(s.bury)) { u = s.bury; if (u < 0.1) return POSE.BURY; if (u > 0.96) return POSE.FREE + 1; if (u > 0.91) return POSE.FREE; if (u > 0.85) return POSE.BURY + 7; return POSE.BURY + HEAVE[Math.min(15, Math.floor((u - 0.1) / 0.75 * 16))]; }
    if (has(s.hoist)) return POSE.HOIST + (s.hoist < 0.1 ? 0 : (s.hoist < 0.22 ? 1 : 2));
    if (has(s.toss) && s.toss < 0.42) return POSE.TOSS + (s.toss < 0.12 ? 0 : (s.toss < 0.28 ? 1 : 2));
    if (has(s.hurt)) return POSE.HURT + s.hurt;
    if (s.moving) return POSE.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.14) | 0) % 6);
    return POSE.IDLE + ((t / 0.36) | 0) % 4;
  }
  return { maker: maker, build: function (look) { return maker(look).done(); }, blade: blade, pick: pick, CELL: CELL, SCALE: SCALE, SEAM: SEAM, LEN: LEN, BUTT: BUTT, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, DASH: POSE.WALK + 1, LIE: POSE.FALL + 4, DOWN: POSE.FALL + 3 };
});
