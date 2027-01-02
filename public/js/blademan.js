/*
 * PIXEL ARENA - 利刃的角色圖（V0.37 重畫成 48×48，角色資料 look.head = 'mask' ＋ look.tall；測試用角色「利刃」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。設計和以前的小圖一樣：
 *   全身黑色的長風衣（下襬從後面開衩、走路時左右甩）、防毒面具（兩片紅色鏡片、前面一顆濾毒罐），
 *   面具兩側的軟管繞過肩膀接到背後的裝置，後腦再一條直接下去；裝置上兩顆紅燈；左腰一支暗紅的刀鞘。
 *   長刀太長，和身體分開畫（見 katana()）。
 * 畫法的工具在 public/js/figure.js。只算像素，瀏覽器和 Node 都能載入：PA.Blademan.maker(look).done()
 *   info[方向][姿勢] = { head, hat, eyes [兩片鏡片], hands [左, 右], core 瞄準時掌心前面的黑核, lamps [兩顆紅燈] }，wp[姿勢] = 長刀怎麼拿 { a 和準心差幾度（弧度）, p 往上翹多少 }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./figure.js'));
  else { root.PA = root.PA || {}; root.PA.Blademan = factory(root.PA.Figure); }
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  var K = G.kit, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, TAU = Math.PI * 2;
  var CELL = 48, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   站著 6、走路 6　由右往左斬 4、由左往右斬 4　第三刀踏前大迴旋 6（整個人轉一圈）　坍縮恐懼：瞄準 4（左手伸向前方）、放出去 3（往回一握）
   *   受擊 2（從前面、從後面）　倒下 5
   */
  var POSE = { IDLE: 0, WALK: 6, CUT_A: 12, CUT_B: 16, SPIN: 20, AIM: 26, CRUSH: 30, HURT: 33, FALL: 35 }, POSES = 40;

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#34333f'), mask = hex(look.hair || '#16151c'), skin = hex(look.skin || '#1c1b23'), boots = hex(look.boots || '#0e0d13'), pack = hex(look.pack || '#4a4d5a'), sheath = hex(look.sheath || '#a01426'), belt = hex(look.accent || '#17161d'), cold = [150, 154, 184];
    var C = {
      coat: [mul(coat, 0.38), mul(coat, 0.66), mul(coat, 1), mix(coat, cold, 0.34)], under: [mul(coat, 0.28), mul(coat, 0.42), mul(coat, 0.6), mul(coat, 0.9)], lapel: [mul(coat, 0.7), mul(coat, 1), mix(coat, cold, 0.22), mix(coat, cold, 0.5)],
      mask: [mul(mask, 0.7), mul(mask, 1.3), mul(mask, 2.2), mix(mask, cold, 0.5)], metal: [[42, 44, 56], [70, 74, 90], [112, 118, 138], [186, 194, 214]], hose: [[28, 28, 36], [48, 48, 60], [80, 80, 96], [130, 132, 152]], hoseD: [[18, 18, 24], [30, 30, 38], [48, 48, 58], [72, 72, 86]],
      pack: [mul(pack, 0.46), mul(pack, 0.74), mul(pack, 1.02), mix(pack, W, 0.34)], glove: [mul(skin, 0.7), mul(skin, 1.3), mul(skin, 2.1), mix(skin, cold, 0.45)], boots: [mul(boots, 0.7), mul(boots, 1.3), mul(boots, 2.4), mul(boots, 3.6)], sheath: [mul(sheath, 0.36), mul(sheath, 0.58), mul(sheath, 0.82), mix(sheath, W, 0.16)],
      steel: [[96, 104, 126], [156, 166, 188], [214, 222, 238], W.slice()], wrap: [[60, 8, 18], [100, 14, 28], [150, 24, 42], [196, 60, 72]]
    };
    C.lens = fixed([229, 60, 68]); C.lensL = fixed([255, 176, 170]); C.lensD = fixed([120, 16, 28]); C.seam = fixed(mul(coat, 0.3)); C.edge = fixed(mix(coat, cold, 0.42)); C.belt = fixed(mul(belt, 0.8)); C.buckle = fixed([150, 156, 176]); C.lamp = fixed([255, 56, 64]); C.lampD = fixed([122, 14, 28]); C.slot = fixed([14, 13, 18]); C.shine = fixed([255, 255, 255]);
    C.core = fixed([7, 6, 11]); C.coreR = fixed([170, 24, 40]);
    C.outline = [10, 9, 14];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 風衣的下襬：從腰往下、往後拖，正後方開衩成兩片；flap = 走路時兩片一前一後
  function skirt(E, C, hip, o) {
    E.cloth(function (a, v) {
      var an = 0.62 + a * (TAU - 1.24), c = Math.cos(an), s = Math.sin(an), b = Math.max(0, -c), side = s < 0 ? -1 : 1, gap = Math.abs(s) < 0.2 && c < 0 ? v : 0; if (gap > 0.42) return null;      // 後面的開衩
      if (v > 1 - 0.1 * Math.abs(Math.sin(an * 3))) return null;
      var fold = Math.sin(an * 7 + o.wave) * v * 0.9, r = 3.2 + v * (3.6 + o.wide + b * (o.back + side * o.flap)); return [hip[0] + c * r * (c > 0 ? 0.8 : 1), hip[1] + s * (r + 0.8) + o.sway * v * b, hip[2] + 1 - v * (hip[2] - 2.6 - o.lift * b) + fold * 0.7];
    }, 120, 30, function (a, v) { return v > 0.86 ? C.lapel : C.coat; }, 6);
  }
  function hosePipe(E, C, pts, pid) {                      // 一節一節的軟管
    for (var i = 0; i < pts.length - 1; i++) E.tube(pts[i], pts[i + 1], 0.95, 0.95, function (t) { return (Math.floor(t * 4 + i * 4) & 1) ? C.hose : C.hoseD; }, pid);
  }
  function arm(E, C, sh, el, ha, pid) {
    E.tube(sh, el, 2.1, 1.9, C.coat, pid); E.tube(el, v3(el, ha, 0.72), 1.9, 1.75, C.coat, pid); E.tube(v3(el, ha, 0.7), v3(el, ha, 0.82), 1.9, 1.9, C.lapel, pid + 1); E.ball(ha, [1.6, 1.5, 1.3], C.glove, pid + 2);
  }
  function mask(E, C, H, o, up, info) {
    var ct = Math.cos(o.turn), st = Math.sin(o.turn), i, s, k = o.tilt || 0;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    E.ball(at(-0.4, 0, 0), [4.2, 3.7, 3.5], C.mask, 30);
    E.line(at(1.4 - k, 0, 3.4), at(-4, 0, 1.6), C.slot, 31, 0.9); E.line(at(-1, -3.4, 1.4), at(-1, 3.4, 1.4), C.slot, 31, 2.2); E.dot(at(-1, 0, 3.4), C.buckle, 31, 1.4);      // 面具的綁帶、頭頂的扣子
    E.ball(at(2.4 - k, 0, -0.8), [2.4, 3, 2.6], C.metal, 32); E.tube(at(4 - k, 0, -1.6), at(6.2 - k, 0, -2.2), 1.7, 1.6, C.metal, 33); E.dot(at(6.8 - k, 0, -1.4), C.slot, 34, 1.4); E.dot(at(5.6 - k, 0, -0.4), C.shine, 34, 0.6);      // 口鼻的罩子、濾毒罐
    info.eyes = [at(3.1 - k, -1.9, 1), at(3.1 - k, 1.9, 1)];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; [[2.4, 1.3], [2.4, 2.4], [3.4, 1.2], [3.2, 2.6], [2.2, 1.9]].forEach(function (q) { E.dot(at(q[0] - k, s * q[1], 1), C.lensD, 35, 2.4); }); E.dot(info.eyes[i], C.lens, 35, 3); E.dot(at(2.7 - k, s * 1.6, 1.2), C.lensL, 35, 3.2); E.dot(at(3.6 - k, s * 2, 0.9), C.lens, 35, 3); }
    // 軟管：面具兩側 → 繞過肩膀 → 背後的裝置；後腦一條直接下去
    for (s = -1; s <= 1; s += 2) hosePipe(E, C, [at(2 - k, s * 3, -1.4), at(0.4, s * 5.2, -1.6), up(-1.4, s * 5.6, 3.4), up(-4, s * 3.6, 2.6)], 36);
    hosePipe(E, C, [at(-3.6, 0, 0.6), at(-5, 0, -1), up(-5, 0, 3)], 37);
    info.head = at(0, 0, 3); info.hat = at(-0.6, 0, 3);
  }

  // ---------------------------------------------------------------- 姿勢
  function base() {
    return { yaw: 0, lean: 0, twist: 0, low: 0, feet: [[1.2, 0], [-0.8, 0]], L: [[0.6, -7.6, 14], [3.6, -7.8, 10.4]], R: [[-0.4, 7.8, 14], [2.6, 8.6, 11]], sk: { back: 5, wide: 0.6, sway: 0, wave: 0, lift: 0, flap: 0 }, wp: { a: 0.5, p: -0.22 }, head: [1.6, 0, 6.4], turn: 0, tilt: 0, core: 0, lamp: 0 };
  }
  function legs(sn, cs) { return [[sn * 5.4, Math.max(0, cs) * 1.7], [-sn * 5.4, Math.max(0, -cs) * 1.7]]; }
  function poseOf(i) {
    var P = base(), w, a, sn, cs;
    if (i < POSE.WALK) { w = i; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a); P.sk.wave = a; P.sk.sway = sn * 0.9; P.sk.back += cs * 0.4; P.R[1][1] += sn * 0.3; P.wp.a += sn * 0.03; P.turn = [0, 0.05, 0.14, 0.1, -0.05, -0.1][w]; P.head[0] += cs * 0.15; P.lamp = w < 3 ? 1 : 0; }
    else if (i < POSE.CUT_A) { w = i - POSE.WALK; a = (w + 0.3) / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a); P.feet = legs(sn, cs); P.lean = 1.6; P.twist = sn * 0.12; P.turn = -sn * 0.06; P.sk = { back: 8, wide: 0.5, sway: -sn * 2, wave: a, lift: 1.4, flap: sn * 1.6 }; P.L[1][0] += sn * 3; P.L[0][0] += sn * 1.2; P.R[1] = [1.4 - sn * 0.8, 8.8, 11]; P.wp = { a: 0.9 - sn * 0.06, p: -0.2 }; P.lamp = w & 1; }
    else if (i < POSE.SPIN) {
      var B = i >= POSE.CUT_B, s = B ? -1 : 1; w = (i - POSE.CUT_A) % 4; P.feet = s > 0 ? [[-3.2, 0], [4, 0]] : [[4, 0], [-3.2, 0]]; P.lean = [0, 2.6, 3, 2][w]; P.twist = s * [0.56, 0.2, -0.34, -0.5][w]; P.turn = -s * [0.4, 0.14, -0.2, -0.26][w];
      P.R = s > 0 ? [[[-2.8, 8.4, 15], [-0.6, 10.8, 16]], [[2.6, 7.8, 15], [8.6, 6.8, 15]], [[4.6, 5.6, 15], [10.2, -0.6, 14]], [[4, 3.4, 14], [6.8, -6, 12]]][w] : [[[4, 4, 15], [5, -4.4, 15]], [[4.4, 5, 15], [9.8, -2.6, 15]], [[3.6, 7.6, 15], [9.6, 5, 14]], [[0.6, 8.8, 14], [3.6, 11.4, 12]]][w];
      P.L = [[-0.4, -7.8, 14], [[2.6, -8.4, 12], [-0.6, -10, 13], [-2, -10.4, 13], [-1.4, -9.8, 12]][w]]; P.wp = { a: s * [1.5, 0.75, -0.55, -1.5][w], p: 0 }; P.sk = { back: [5.4, 7.4, 8, 7][w], wide: [0.6, 1.4, 1.6, 1][w], sway: s * [-2, 0.6, 3.4, 4.2][w], wave: w * 1.2, lift: 1.4, flap: 0 }; P.lamp = 1;
    } else if (i < POSE.AIM) {
      w = i - POSE.SPIN; P.yaw = [0.9, 0, -1.6, -3.2, -4.8, -6.1][w]; P.lean = [-0.6, 3, 1.4, 1, 1.6, 2.6][w]; P.low = [1.4, 0.6, 0, 0, 0.4, 1.6][w]; P.feet = [[3.6, 0], [-3.6, 0]]; P.twist = -0.3; P.turn = 0.3; P.R = [[4, 6.6, 15], [10.2, 3, 15]]; P.L = [[1, -7.8, 15], [4, -9.4, 15]]; P.wp = { a: -0.35, p: 0 }; P.sk = { back: 6.4, wide: 3.4, sway: 3.4, wave: w * 1.3, lift: 3.4, flap: 0 }; P.lamp = 1;
      if (!w) { P.R = [[-1, 8.4, 15], [1, 11, 15]]; P.wp = { a: 1.3, p: 0 }; } if (w === 5) { P.R = [[4.4, 5, 14], [9, -2, 12]]; P.wp = { a: -0.6, p: 0 }; }
    } else if (i < POSE.HURT) {
      P.R = [[-2.4, 8, 14], [-3, 9.8, 11]]; P.wp = { a: 2.1, p: -0.2 }; P.feet = [[3.4, 0], [-3.4, 0]]; P.lamp = 1;
      if (i < POSE.CRUSH) { w = i - POSE.AIM; a = w / 4 * TAU; P.lean = 1; P.twist = 0.3; P.turn = -0.24; P.L = [[4.6, -6.6, 16], [10.4 + Math.sin(a) * 0.3, -2.6, 17]]; P.core = 1 + (w & 1) * 0.5; P.sk = { back: 5.6, wide: 1.2, sway: Math.sin(a), wave: a, lift: 1, flap: 0 }; }
      else { w = i - POSE.CRUSH; P.lean = [2.4, 0, -0.4][w]; P.twist = [0.5, 0.1, 0][w]; P.turn = [-0.4, 0, 0][w]; P.L = [[[6, -5.6, 16], [12.6, -1.4, 17]], [[3, -7.4, 15], [6.6, -3.4, 15]], [[2, -7.8, 15], [5.4, -5, 13]]][w]; P.core = w ? 0 : 1; P.sk = { back: [7.4, 5, 5][w], wide: [1.4, 2.4, 1.4][w], sway: 0, wave: w * 1.4, lift: [2, 2.4, 1][w], flap: 0 }; }
    } else if (i < POSE.FALL) {
      w = i - POSE.HURT; P.lean = w ? 3.4 : -2.8; P.twist = w ? -0.4 : 0.42; P.turn = w ? 0.36 : -0.5; P.tilt = w ? -0.4 : 0.7; P.feet = w ? [[3.4, 0], [-4.4, 1]] : [[4.4, 1], [-3, 0]]; P.L = w ? [[2, -7.8, 14], [7.4, -7.6, 10]] : [[-0.4, -8.2, 15], [4.4, -11.4, 16]]; P.R = w ? [[1, 8, 14], [5, 10.4, 10]] : [[0, 8.4, 15], [4, 12, 15]]; P.wp = { a: w ? 1 : 0.8, p: 0 }; P.sk = { back: w ? 8 : 3, wide: 1.6, sway: w ? 2.4 : -2.4, wave: w * 2, lift: w ? 3 : 0.6, flap: 0 }; P.head = [w ? 3 : -0.2, w ? 0.7 : -0.7, 6.2];
    } else { w = i - POSE.FALL; P.lean = [-2.4, 1][w]; P.low = [0.6, 7][w]; P.twist = [0.36, 0.1][w]; P.turn = [-0.46, -0.2][w]; P.tilt = [0.7, 0][w]; P.feet = [[[4, 1], [-3, 0]], [[3, 0], [-1, 0]]][w]; P.L = [[-0.2, -8, 14], [[4, -11, 15], [6.6, -7.4, 5]][w]]; P.R = [[0, 8, 14], [[4, 11.4, 14], [6, 9, 5]][w]]; P.wp = { a: [1, 0.7][w], p: [0, 0][w] }; P.sk = { back: [3.6, 5.4][w], wide: [1.6, 3][w], sway: -1.2, wave: w, lift: 0, flap: 0 }; P.head = [[0, -0.6, 6.2], [3, -0.3, 5]][w]; }
    return P;
  }
  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 15.4 - low], ct = Math.cos(P.twist + P.yaw), st = Math.sin(P.twist + P.yaw), cy = Math.cos(P.yaw), sy = Math.sin(P.yaw), i, s;
    function rot(v) { return [v[0] * cy - v[1] * sy, v[0] * sy + v[1] * cy, v[2]]; }      // yaw = 整個人轉（大迴旋）
    var T2 = rot(T); function up(f, r, u) { return [T2[0] + f * ct - r * st, T2[1] + f * st + r * ct, T2[2] + u]; }
    function mv(v) { return rot([v[0] + P.lean * 0.4, v[1], Math.max(2.2, v[2] - low * 0.7)]); }
    var hip = rot([P.lean * 0.4 - 0.6, 0, 9.4 - low * 0.5]);
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var q = P.feet[i]; E.tube(rot([P.lean * 0.4 - 0.6, s * 2, 9.4 - low * 0.5]), rot([q[0], s * 2.6, 3 + q[1]]), 1.9, 1.6, C.under, 2 + i); E.tube(rot([q[0] - 0.8, s * 2.7, 1.6 + q[1]]), rot([q[0] + 2.8, s * 2.9, 1.3 + q[1]]), 1.6, 1.2, C.boots, 4 + i); }
    // 下襬跟著整個人轉：用身體自己的座標畫，再轉過去
    var put = E.put; if (P.yaw) E.put = function (p, pal, n, pid, bias) { return put.call(E, rot(p), pal, rot(n), pid, bias); };
    skirt(E, C, [P.lean * 0.4 - 0.6, 0, 9.4 - low * 0.5], P.sk);
    E.tube([-1.4 + P.lean * 0.3, -5.6, 11 - low * 0.5], [-12.4 + P.lean * 0.3, -8.6 + P.sk.sway * 0.3, 7 - low * 0.4], 1.05, 0.85, C.sheath, 20); E.dot([-12.6 + P.lean * 0.3, -8.6 + P.sk.sway * 0.3, 7.6 - low * 0.4], C.buckle, 21, 1); E.tube([-1.4 + P.lean * 0.3, -5.6, 11.2 - low * 0.5], [-0.4 + P.lean * 0.3, -5.3, 11.4 - low * 0.5], 1.5, 1.5, C.metal, 21);      // 左腰的刀鞘
    if (P.yaw) E.put = put;
    E.tube(hip, up(0, 0, -1.6), 3.6, 4, C.coat, 7); E.ball(up(0, 0, 0), [3.7, 5.3, 3], C.coat, 8);
    for (i = -1; i <= 1; i += 2) { E.ball(up(-0.2, i * 4.9, 0.1), [2.9, 2.7, 2.3], C.coat, 9); E.tube(up(3.4, i * 0.8, 1), up(0.6, i * 3.2, 2.4), 0.9, 1.1, C.lapel, 10); }      // 肩膀、立起來的領子
    E.line(up(3.6, 0, 1), up(1.4, 0, 2.6), C.seam, 10, 1.2);
    // 背後的裝置：方的鐵盒、散熱縫、兩顆紅燈
    E.tube(up(-4, -2.2, 0.8), up(-4, 2.2, 0.8), 2.2, 2.2, C.pack, 12); E.line(up(-3.2, -1.6, 3), up(-3.2, 1.6, 3), C.slot, 13, 0.6); E.line(up(-5.4, -1, 2.4), up(-5.4, 1, 2.4), C.slot, 13, 1); info.lamps = [up(-4.6, -2.2, 3), up(-4.6, 2.2, 3)]; for (i = 0; i < 2; i++) E.dot(info.lamps[i], P.lamp ? C.lamp : C.lampD, 13, 2.4);
    info.hands = [mv(P.L[1]), mv(P.R[1])];
    arm(E, C, up(0.2, -5, -0.2), mv(P.L[0]), info.hands[0], 14); arm(E, C, up(0.2, 5, -0.2), mv(P.R[0]), info.hands[1], 17);
    if (P.core) {                                            // 瞄準：左手張開，掌心前面一顆黑核
      var h = info.hands[0], O = [h[0] + 3.4, h[1] + 0.9, h[2] + 1]; info.core = O;
      for (i = -1; i <= 1; i++) E.line([h[0] + 0.8, h[1] + i * 1.2, h[2] + 0.4], [h[0] + 2.4, h[1] + i * 1.9, h[2] + 0.4], fixed(C.glove[2].slice()), 18, 1.4);
      for (i = 0; i < 18; i++) { var a = i / 18 * TAU; E.dot([O[0] + Math.cos(a) * 2.1, O[1] + Math.sin(a) * 2.1, O[2]], i % 3 === (pi & 1) ? C.lamp : C.coreR, 19, 2); } E.ball(O, [1.5, 1.5, 1.5], [C.core, C.core, C.core, C.core].map(function () { return [7, 6, 11]; }), 19);
    } else info.core = null;
    mask(E, C, up(P.head[0], P.head[1], P.head[2]), { turn: P.turn + P.yaw, tilt: P.tilt }, up, info);
    if (P.wp) info.wp = { a: P.wp.a + P.yaw, p: P.wp.p };
  }
  // 倒下的後三格：往前趴倒，風衣攤開，背後裝置的燈熄了，刀脫手
  function drawFall(E, C, w, info) {
    var i, s, B = [2.6, 1, 0.4][w], sp = [0.9, 1, 1.05][w];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; E.tube([-6, s * 2.2, 3 + B * 0.6], [-11, s * (3 + w * 0.5), 2.4], 1.9, 1.5, C.under, 2 + i); E.tube([-11.4, s * (3.2 + w * 0.5), 2.2], [-14.6, s * (3.8 + w * 0.7), 1.8], 1.6, 1.2, C.boots, 4 + i); }
    E.cloth(function (a, v) { var u = a * 2 - 1; if (Math.abs(u) < 0.07 && v > 0.45) return null; if (v > 1 - 0.12 * Math.abs(Math.sin(u * 7))) return null; return [-1.6 - v * 9.6 * sp, u * (4.4 + v * 5.4 * sp), (5 + B) * (1 - v) + 1.6 + Math.sin(u * 9 + w) * v * 0.7]; }, 70, 40, function (a, v) { return v > 0.86 ? C.lapel : C.coat; }, 6);
    E.tube([-2.4, -7.4, 3 + B * 0.5], [-12.6, -10 - w * 0.4, 2.4], 1.25, 1, C.sheath, 20);
    E.tube([-2, 0, 3.4 + B], [3.2, 0, 3.8 + B], 4, 4.8, C.coat, 8);
    function up(f, r, u) { return [2.4 + f, r, 6 + B + u]; }
    E.tube(up(-4, -2.2, 0), up(-4, 2.2, 0), 2.1, 2.1, C.pack, 12); E.line(up(-3.2, -1.6, 2), up(-3.2, 1.6, 2), C.slot, 13, 0.6); info.lamps = [up(-4.6, -2.2, 2), up(-4.6, 2.2, 2)]; for (i = 0; i < 2; i++) E.dot(info.lamps[i], w > 1 ? C.lampD : C.lamp, 13, 2.4);
    info.hands = [[9 + w * 0.6, -8.6 - w * 0.5, 2.2], [10.4 + w * 0.4, 7.4 + w * 0.4, 2.2]]; info.grip = [8.4 + w, 11 + w * 0.8, 2]; info.core = null;
    arm(E, C, [3.4, -4.6, 3.4 + B], [6.4, -8.4, 3], info.hands[0], 14); arm(E, C, [3.4, 4.6, 3.4 + B], [8, 7.8, 3], info.hands[1], 17);
    mask(E, C, [8 + w * 0.3, 0.5 * w, 3.6 + B], { turn: [0.16, 0.5, 0.6][w], tilt: 0 }, function (f, r, u) { return [2.6 + f, r, 5 + B + u * 0.4]; }, info); info.wp = { a: 0.5, p: 0 };
  }

  function maker(look) {
    var C = colorsOf(look || {});
    return G.maker({ cell: CELL, poses: POSES, lift: LIFT, ring: RING, line: C.outline, draw: function (E, i, info) { if (i >= POSE.FALL + 2) drawFall(E, C, i - POSE.FALL - 2, info); else drawStand(E, C, i, info); } });
  }
  // 長刀（單獨一層）：原點 = 右手握的地方。暗紅纏帶的長柄、小圓鍔、微微往回彎的長刃。ang 刀尖指的方向、p 往上翹多少
  var LEN = 26, BUTT = 6;
  function katana(look, ang, p) {
    var C = colorsOf(look || {});
    return G.single(80, 1, ang, C.outline, function (E) {
      var d = norm([1, 0, p]), O = [0, 0, 12], i, n = 0.4, t, b, w;
      E.tube(along(O, d, -BUTT), along(O, d, 1.6), 0.95, 0.95, function (q) { return (Math.floor(q * 6) & 1) ? C.under : C.wrap; }, 5); E.dot(along(O, d, -BUTT - 0.6), C.buckle, 6, 1);
      E.line([O[0] + 2.2 * d[0], -2, O[2]], [O[0] + 2.2 * d[0], 2, O[2]], fixed(C.metal[2].slice()), 7, 2); E.line([O[0] + 2.8 * d[0], -1.4, O[2]], [O[0] + 2.8 * d[0], 1.4, O[2]], fixed(C.metal[1].slice()), 7, 2);
      for (i = 3; i <= LEN; i += n) { t = (i - 3) / (LEN - 3); b = along(O, d, i); w = -Math.sin(t * 1.5) * 1.5; var q = i > LEN - 2.4 ? (LEN - i) / 2.4 : 1;
        E.dot([b[0], w + 0.9 * q, b[2]], fixed([150, 160, 184]), 8, 1.4); E.dot([b[0], w, b[2]], fixed([212, 220, 236]), 8, 1.5); E.dot([b[0], w - 0.9 * q, b[2]], C.shine, 8, 1.6); }
    }, look, 'k' + p);
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, swing { step 第幾刀, k 做到幾成 0 ~ 1 }, aim 按住瞄準, crush 放出去幾秒, hurt 0 從前面 / 1 從後面, fall 倒下幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, w;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.26 ? 1 : (s.fall < 0.38 ? 2 : (s.fall < 0.52 ? 3 : 4))));
    if (has(s.hurt)) return POSE.HURT + s.hurt;
    if (s.aim) return POSE.AIM + ((t / 0.12) | 0) % 4;
    if (s.swing) { w = s.swing.k; if (s.swing.step % 3 === 2) return POSE.SPIN + Math.min(5, w < 0.16 ? 0 : 1 + (((w - 0.16) / 0.84 * 5) | 0)); return (s.swing.step % 3 === 1 ? POSE.CUT_B : POSE.CUT_A) + (w < 0.22 ? 0 : (w < 0.36 ? 1 : (w < 0.54 ? 2 : 3))); }
    if (has(s.crush) && s.crush < 0.4) return POSE.CRUSH + (s.crush < 0.12 ? 0 : (s.crush < 0.26 ? 1 : 2));
    return s.moving ? POSE.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.09) | 0) % 6) : POSE.IDLE + ((t / 0.22) | 0) % 6;
  }
  return { maker: maker, build: function (look) { return maker(look).done(); }, katana: katana, pick: pick, CELL: CELL, AX: 24, AY: 24, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, DASH: POSE.WALK + 1, LIE: POSE.FALL + 4, DOWN: POSE.FALL + 3 };
});
