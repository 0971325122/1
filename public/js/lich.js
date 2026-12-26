/*
 * PIXEL ARENA - 巫妖的角色圖（V0.37 重畫成 48×48，角色資料 look.head = 'crown' ＋ look.tall；角色「巫妖」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。設計和以前的小圖一樣：
 *   枯骨身軀披著破舊的深紫長袍——下襬一截一截參差不齊、有破洞，走動時往後拖；袍子上零星的符文發著靈火的光；寬袖子裡伸出枯骨的手，領口看得到肋骨。
 *   骷髏頭，兩個黑眼窩裡燒著青綠的火；頭上一圈殘缺的王冠——後面左邊缺了一段、尖齒有長有短、有一支斷了，正後方一顆靈火色的寶石。身邊漂浮著一卷攤開的卷軸。
 * 離地漂浮：不畫腳；浮起來的高度和影子由 render.js 處理。
 * 畫法的工具在 public/js/figure.js。只算像素，瀏覽器和 Node 都能載入：PA.Lich.maker(look).done()
 *   info[方向][姿勢] = { head, hat, eyes [兩隻], hands [左, 右], scroll 卷軸的中心（沒有卷軸的姿勢是 null）, mouth }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./figure.js'));
  else { root.PA = root.PA || {}; root.PA.Lich = factory(root.PA.Figure); }
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  var K = G.kit, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, hash = K.hash, TAU = Math.PI * 2;
  var CELL = 48, LIFT = 9, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   站著 6、移動 6、唸咒言 3、施法 4（兩手舉起、往前一推、舉著的兩格）　E.xxx = 沒有卷軸的時候（近戰競技只剩拳頭）：站著 6、移動 6、左爪 3、右爪 3
   *   受擊 2（從前面、從後面）　倒下 5（最後只剩一攤長袍、滾出去的頭骨、歪掉的王冠）
   */
  var POSE = { IDLE: 0, WALK: 6, WORD: 12, CAST: 15, E: { IDLE: 19, WALK: 25, LEFT: 31, RIGHT: 34 }, HURT: 37, FALL: 39 }, POSES = 44;

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#3b2a63'), lin = hex(look.lining || '#1c1236'), bone = hex(look.skin || '#d8d2bd'), gold = hex(look.hair || '#b9923a'), soul = hex(look.accent || '#5dffc4'), pack = hex(look.pack || '#2a1c4a');
    var C = {
      robe: [mul(coat, 0.4), mul(coat, 0.66), mul(coat, 0.96), mix(coat, [170, 150, 220], 0.24)], robeD: [mul(pack, 0.5), mul(pack, 0.82), mul(pack, 1.2), mul(pack, 1.7)], hem: [mul(lin, 0.7), mul(lin, 1.05), mul(lin, 1.5), mul(lin, 2)],
      trim: [mul(coat, 0.8), mul(coat, 1.2), mix(coat, [200, 180, 240], 0.3), mix(coat, [220, 205, 250], 0.55)], bone: [mul(bone, 0.46), mul(bone, 0.7), mul(bone, 0.96), mix(bone, W, 0.5)], gold: [mul(gold, 0.46), mul(gold, 0.74), mul(gold, 1.04), mix(gold, [255, 246, 200], 0.55)],
      paper: [[142, 104, 62], [184, 142, 88], [222, 184, 124], [240, 212, 158]], wood: [[40, 26, 18], [66, 44, 30], [98, 68, 46], [140, 102, 70]]
    };
    C.soul = fixed(soul.slice()); C.soulL = fixed(mix(soul, W, 0.6)); C.soulD = fixed(mul(soul, 0.58)); C.soulDD = fixed(mul(soul, 0.34)); C.socket = fixed([18, 12, 28]); C.boneF = fixed(mul(bone, 0.96)); C.boneD = fixed(mul(bone, 0.6)); C.boneL = fixed(mix(bone, W, 0.4)); C.tooth = fixed(mix(bone, W, 0.55));
    C.crack = fixed(mul(bone, 0.44)); C.fold = fixed(mul(lin, 0.8)); C.goldL = fixed(mix(gold, [255, 246, 200], 0.6)); C.void = fixed([13, 8, 24]);
    C.outline = [15, 10, 24];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  var TOOTH = [0.82, 1, 0.7, 0.94, 0.62, 1, 0.78, 0.98, 0.66, 0.9, 1, 0.72, 0.96, 0.64, 0.88, 1, 0.74, 0.92];
  // 破下襬的輪廓：a 0 ~ 1 繞一圈（0.5 = 正後方），每一截長短不一，尾端收尖
  function ragged(a) { var q = a * TOOTH.length, i = Math.floor(q) % TOOTH.length, f = q - Math.floor(q); return TOOTH[i] * (1 - 0.3 * Math.pow(Math.abs(f - 0.5) * 2, 1.6)); }
  // 長袍：從胸口往四周垂下來，後面拖得比較長。o = { back 往後拖多少, wide, sway, wave, lift 下襬飄起來多高 }
  function robe(E, C, up, o, k) {
    E.cloth(function (a, v) {
      var e = ragged(a); if (v > e) return null; if (v > 0.5 && hash(Math.floor(a * 26), Math.floor(v * 9), 4) < 0.075) return null;      // 破洞
      var an = a * TAU, c = Math.cos(an), s = Math.sin(an), b = Math.max(0, -c), fold = Math.sin(an * 9 + o.wave) * (0.2 + v * 0.9), r = 3.4 + v * (4.4 + o.wide + b * o.back), P = up(-0.6, 0, 0);
      return [P[0] + c * r * (c > 0 ? 0.72 : 1), P[1] + s * (r + 1.2) + o.sway * v * v * (0.4 + b), (P[2] + 1) * (1 - v) + (3 + o.lift) * v + fold * 0.8];
    }, 150, 36, function (a, v) { var e = ragged(a); return v > e - 0.12 ? C.hem : (v > e - 0.2 ? C.trim : (Math.abs(a - 0.5) < 0.012 ? C.hem : C.robe)); }, 6);
    var R = [[0.62, 0.66], [0.38, 0.6], [0.5, 0.74], [0.72, 0.5], [0.29, 0.52], [0.56, 0.42]], i;      // 袍子上的符文：一個一個輪流亮
    for (i = 0; i < R.length; i++) {
      var an = R[i][0] * TAU, c = Math.cos(an), s = Math.sin(an), b = Math.max(0, -c), v = R[i][1], r = 3.4 + v * (4.4 + o.wide + b * o.back), P = up(-0.6, 0, 0), Q = [P[0] + c * r * (c > 0 ? 0.72 : 1), P[1] + s * (r + 1.2) + o.sway * v * v * (0.4 + b), (P[2] + 1) * (1 - v) + (3 + o.lift) * v];
      var on = (i + k) % 3, col = on === 0 ? C.soul : (on === 1 ? C.soulD : C.soulDD); E.dot(Q, col, 7, 2); E.dot([Q[0] - 1, Q[1] + (i & 1 ? 1 : -1), Q[2]], col, 7, 2); if (on === 0) E.dot([Q[0] + 1, Q[1], Q[2]], C.soulL, 7, 2);
    }
  }
  function bonyHand(E, C, ha, d, spread, s, pid, info) {
    d = norm(d); var sd = norm([-d[1], d[0], 0]), i; E.ball(ha, [1.15, 1.15, 0.9], C.bone, pid);
    for (i = -1; i <= 1; i++) { var dr = norm(along(d, sd, i * spread)), a = along(along(ha, sd, i * 1.15), dr, 0.8), m = along(a, dr, 1.9), b = along(along(m, dr, 1.6), sd, -i * 0.5); E.line(a, m, C.boneF, pid + 1, 1.4); E.dot(m, C.boneL, pid + 1, 1.7); E.line(m, b, C.boneD, pid + 1, 1.4); }
    E.line(ha, along(ha, norm([d[0] * 0.6, d[1] - s, 0]), 2), C.boneD, pid + 1, 1.2); info.hands.push(ha);
  }
  // 手臂：越往袖口越寬的破袖子，袖口裡是黑的
  function sleeve(E, C, sh, el, ha, drag, pid) {
    E.tube(sh, el, 2, 2.4, C.robe, pid); var w = v3(el, ha, 0.78), d = norm([ha[0] - el[0], ha[1] - el[1], 0]), sd = [-d[1], d[0], 0], i;
    E.tube(el, w, 2.4, 2.9, C.robe, pid); E.tube(w, [w[0] + drag[0], w[1] + drag[1], w[2] - 3], 2.6, 0.9, C.robeD, pid + 1);
    for (i = -2.7; i <= 2.7; i += 0.45) { E.dot(along(along(w, d, 2 - i * i * 0.13), sd, i), C.trimF, pid + 1, 2.2); }
    E.ball(along(w, d, 1.6), [1.7, 1.7, 1.2], [C.void, C.void, C.void, C.void].map(function () { return [13, 8, 24]; }), pid + 1);
  }
  // 王冠：一圈舊金，後面左邊缺了一段；尖齒往外張，有一支斷了
  function crown(E, C, at) {
    var i, an, T = [[Math.PI, 1.1], [Math.PI - 0.78, 0.9], [Math.PI + 0.78, 0.4], [Math.PI - 1.55, 0.75], [Math.PI + 1.55, 0.85]];
    for (i = 0; i < 90; i++) {                             // 金圈只圍著後半顆頭：額頭和眼窩露出來；右後方缺了一段，露出頭骨
      an = i / 90 * TAU; if (an < 1.2 || an > TAU - 1.2 || (an > 4.1 && an < 4.6)) continue; var c = Math.cos(an), s = Math.sin(an);
      E.put(at(c * 4.1 - 0.6, s * 3.8, 1.8), C.gold, [c * 0.8, s * 0.8, 0.5], 41, 1.4); E.put(at(c * 3.5 - 0.6, s * 3.2, 2.2), C.gold, [c * 0.2, s * 0.2, 0.9], 41, 1.4);
    }
    for (i = 0; i < T.length; i++) { var a = T[i][0], L = T[i][1] * 2.3, c2 = Math.cos(a), s2 = Math.sin(a), A = at(c2 * 4 - 0.6, s2 * 3.7, 2), B = at(c2 * (4 + L) - 0.6, s2 * (3.7 + L), 4.4); E.tube(A, B, 0.7, 0.2, C.gold, 42); if (i !== 2) E.dot(B, C.goldL, 42, 1); }
    E.dot(at(-4.6, 0, 2.6), C.soul, 43, 4); E.dot(at(-4.6, -0.9, 2.4), C.soulD, 43, 4);
  }
  // 骷髏頭：眼窩裡的火、鼻孔、一排牙；jaw 下巴張開多少、fire 眼裡的火多旺（0 = 熄了）
  function skull(E, C, H, o, info) {
    var ct = Math.cos(o.turn), st = Math.sin(o.turn), i, s;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    E.ball(at(-0.6, 0, 0), [4.2, 3.8, 3.6], C.bone, 30); E.ball(at(2.2, 0, -1), [2.8, 3, 2.4], C.bone, 31);
    E.tube(at(3, -1.4, -2.6), at(4.6 + o.jaw, -1, -3), 0.9, 0.9, C.bone, 32); E.tube(at(3, 1.4, -2.6), at(4.6 + o.jaw, 1, -3), 0.9, 0.9, C.bone, 32); E.tube(at(4.6 + o.jaw, -1, -3), at(4.6 + o.jaw, 1, -3), 0.9, 0.9, C.bone, 32);      // 下巴
    for (i = -2; i <= 2; i++) E.dot(at(5, i * 0.8, -1), i & 1 ? C.socket : C.tooth, 33, 2.6);
    if (o.jaw > 0.6) { E.dot(at(5.6, 0, -1), C.soul, 33, 3); E.dot(at(5.6, -0.9, -1), C.soulD, 33, 3); E.dot(at(5.6, 0.9, -1), C.soulD, 33, 3); }
    E.dot(at(4.4, -0.3, 0.2), C.socket, 33, 2.2); E.dot(at(4.4, 0.4, 0.2), C.socket, 33, 2.2);
    info.eyes = [at(3.2, -1.7, 0.8), at(3.2, 1.7, 0.8)];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; [[2.4, 1.2], [2.4, 2.2], [3.2, 0.9], [3.2, 2.5], [4, 1.4], [4, 2.1]].forEach(function (q) { E.dot(at(q[0], s * q[1], 0.8), C.socket, 34, 2.6); }); if (o.fire) { E.dot(info.eyes[i], C.soulL, 35, 3.4); E.dot(at(3.8, s * 1.7, 0.8), C.soul, 35, 3.2); E.dot(at(3.2, s * 2.4, 0.8), C.soul, 35, 3.2); if (o.fire > 1) E.dot(at(2.4, s * 2, 1), C.soulD, 35, 3.2); } }
    E.line(at(0.8, -1.6, 3.2), at(-0.8, -0.6, 3.4), C.crack, 36, 0.8); E.line(at(-0.8, -0.6, 3.4), at(-1.4, -1.8, 3.2), C.crack, 36, 0.8);      // 頭蓋骨上的裂縫
    if (o.crown !== false) crown(E, C, at);
    info.head = at(0, 0, 3); info.hat = at(-0.5, 0, 3); info.mouth = at(5.4, 0, -1);
  }
  // 卷軸：一張攤開的舊羊皮紙，前後兩根木軸；k 哪幾個符文亮著、bend 紙拱起來多少、big 唸咒時整卷發亮
  function scroll(E, C, O, th, k, bend, lit, info) {
    var d = [Math.cos(th), Math.sin(th), 0], sd = [-d[1], d[0], 0], i, j;
    function at(f, r, u) { return [O[0] + d[0] * f + sd[0] * r, O[1] + d[1] * f + sd[1] * r, O[2] + u]; }
    E.cloth(function (a, v) { var f = (v * 2 - 1) * 4.1; if (a > 0.93 && v > 0.55 && v < 0.75) return null; return at(f, (a * 2 - 1) * 4.6, bend * (1 - Math.pow(v * 2 - 1, 2)) + Math.sin(a * 5 + k) * 0.2); }, 26, 24, C.paper, 50);
    for (i = -1; i <= 1; i += 2) { E.tube(at(i * 4.4, -5, 0.4), at(i * 4.4, 5, 0.4), 1.15, 1.15, C.wood, 51); E.tube(at(i * 4.4, -5.6, 0.4), at(i * 4.4, -5.2, 0.4), 0.8, 0.8, C.gold, 52); E.tube(at(i * 4.4, 5.6, 0.4), at(i * 4.4, 5.2, 0.4), 0.8, 0.8, C.gold, 52); }
    for (i = 0; i < 3; i++) for (j = 0; j < 7; j++) { if (hash(i, j, 9) < 0.24) continue; var on = lit || (i * 7 + j + k * 4) % 21 < 6; E.dot(at(2 - i * 2, -3 + j, bend), on ? (lit && (j + k) & 1 ? C.soulL : C.soul) : C.soulD, 53, 1.4); }
    info.scroll = O;
  }

  // ---------------------------------------------------------------- 姿勢
  function base() {
    return { lean: 0, twist: 0, low: 0, L: [[1.4, -7.4, 15], [6, -6.2, 14], [1, 0.2, 0], 0.26], R: [[1.4, 7.4, 15], [6, 6.2, 14], [1, -0.2, 0], 0.26], dl: [-2.6, -1.2], dr: [-2.6, 1.2], robe: { back: 6.4, wide: 0.6, sway: 0, wave: 0, lift: 0 }, k: 0, head: [1.6, 0, 6.6], turn: 0, jaw: 0, fire: 1,
      sc: { o: [6.6, 11.8, 17], th: 0.1, bend: 0.8, lit: false } };
  }
  function poseOf(i) {
    var P = base(), n = i >= POSE.E.IDLE && i < POSE.HURT, o = n ? POSE.E : POSE, w, a, sn, cs; if (n) P.sc = null; P.k = i % 6;
    if (i < POSE.WORD || (n && i < POSE.E.LEFT)) {
      w = (i - o.IDLE) % 6; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a); P.k = w; P.robe.wave = a; P.fire = w % 3 === 1 ? 2 : 1;
      if (i < o.WALK) { P.robe.sway = sn * 1.4; P.robe.back += cs * 0.7; P.robe.wide += sn * 0.4; P.L[1][0] += sn * 0.5; P.R[1][0] -= sn * 0.5; P.turn = [0, 0.06, 0.14, 0.08, -0.04, -0.08][w]; if (P.sc) { P.sc.o = [6.6 + sn * 0.7, 11.8 + cs * 0.4, 17]; P.sc.th = 0.1 + cs * 0.09; P.sc.bend = 0.8 + sn * 0.5; } }
      else { P.lean = 1.6; P.robe = { back: 10.4 + cs * 0.8, wide: 0.2, sway: sn * 2.4, wave: a, lift: 1.4 }; P.L = [[0, -7.6, 15], [3 + sn * 0.6, -8.4, 13], [0.6, -0.4, 0], 0.3]; P.R = [[0, 7.6, 15], [3 - sn * 0.6, 8.4, 13], [0.6, 0.4, 0], 0.3]; P.dl = [-4.4, -0.6]; P.dr = [-4.4, 0.6]; P.turn = -sn * 0.06; if (P.sc) { P.sc.o = [4.6 + cs * 0.5, 12.6, 17]; P.sc.th = -0.06 + sn * 0.1; P.sc.bend = 0.9 + cs * 0.5; } }
    } else if (!n && i < POSE.CAST) {
      w = i - POSE.WORD; P.lean = [0.4, 1.8, 1.2][w]; P.jaw = [0.6, 1.4, 1][w]; P.fire = 2; P.robe = { back: [6, 8, 7.4][w], wide: 0.6, sway: [0, -1.4, -0.6][w], wave: w * 1.3, lift: 0.6 }; P.sc = { o: [[7.4, 10.6, 18], [11.4, 7.6, 18], [9.8, 9, 18]][w], th: [-0.1, -0.24, -0.1][w], bend: [1.4, 0.4, 1][w], lit: w !== 2 }; P.L = [[1.4, -7.4, 15], [[5, -5.4, 15], [9.4, -3.4, 17], [7.6, -4.4, 16]][w], [1, 0.1, 0], [0.2, 0.44, 0.34][w]]; P.dl = [[-2.6, -1.4], [-4, -1.8], [-3.4, -1.4]][w]; P.k = w * 2;
    } else if (!n && i < POSE.E.IDLE) {
      w = i - POSE.CAST; P.lean = [-0.8, 1.8, 1, 0.8][w]; P.jaw = [0.4, 1.6, 1.2, 1.4][w]; P.fire = 2; P.turn = [0, 0, 0.04, -0.04][w]; P.robe = { back: [6.8, 9.4, 8, 8.6][w], wide: [0.4, 2.8, 2, 2.4][w], sway: [0, 0, 1.2, -1.2][w], wave: w * 1.6, lift: [0.4, 3, 2, 2.4][w] };
      P.L = [[1.6, -8, 17], [[2.4, -9.4, 21], [10, -4.6, 20], [8.6, -5.4, 20], [9, -5.2, 21]][w], [1, 0.24, 0], [0.3, 0.54, 0.44, 0.5][w]]; P.R = [[1.6, 8, 17], [[2.4, 9.4, 21], [10, 4.6, 20], [8.6, 5.4, 20], [9, 5.2, 21]][w], [1, -0.24, 0], [0.3, 0.54, 0.44, 0.5][w]]; P.dl = [-3.6, -2.4]; P.dr = [-3.6, 2.4]; P.sc = { o: [[2, 13, 19], [-0.6, 14.2, 20], [-0.4, 14, 20], [-0.4, 14.2, 20]][w], th: [0.24, 0.36, 0.3, 0.38][w], bend: [1, 1.6, 1.2, 1.5][w], lit: w > 0 };
    } else if (i < POSE.HURT) {
      var right = i >= POSE.E.RIGHT, s = right ? 1 : -1; w = (i - POSE.E.LEFT) % 3; P.lean = [-0.4, 2.8, 1.8][w]; P.twist = s * [0.36, -0.4, -0.3][w]; P.jaw = [0.4, 1.2, 0.8][w]; P.robe = { back: [5.6, 9, 8][w], wide: 0.6, sway: s * [-1, 2, 1.4][w], wave: w * 1.4, lift: 0.8 };
      var q = [[[-1.6, s * 8.4, 17], [1, s * 10.6, 18], [1, -s * 0.2, 0], 0.4], [[4.6, s * 6.6, 16], [11.4, s * 1.6, 15], [1, -s * 0.2, 0], 0.5], [[4, s * 6, 16], [9, -s * 1.4, 13], [0.8, -s * 0.6, 0], 0.3]][w], off = [[0, -s * 7.6, 15], [2.4, -s * 8.4, 13], [1, 0, 0], 0.24]; if (right) { P.R = q; P.L = off; } else { P.L = q; P.R = off; }
    } else if (i < POSE.FALL) {
      w = i - POSE.HURT; P.lean = w ? 3.2 : -2.8; P.twist = w ? -0.36 : 0.4; P.turn = w ? 0.34 : -0.5; P.jaw = 1.2; P.robe = { back: w ? 9.4 : 4.4, wide: 1.6, sway: w ? 2.4 : -2.4, wave: w * 2, lift: w ? 2.4 : 0.6 }; P.L = w ? [[2, -7.6, 15], [7.6, -7, 12], [1, 0, 0], 0.4] : [[-0.4, -8, 17], [4.6, -11.4, 19], [1, -0.4, 0], 0.5]; P.R = w ? [[1, 7.8, 15], [5.4, 9.6, 12], [1, 0.3, 0], 0.4] : [[0.4, 8, 17], [6, 10.4, 19], [1, 0.3, 0], 0.5]; P.head = [w ? 3 : -0.4, w ? 0.7 : -0.7, 6.4]; P.sc = { o: w ? [11, 10.6, 16] : [2, 13.6, 18], th: w ? -0.5 : 0.5, bend: 1.8, lit: false };
    } else { w = i - POSE.FALL; P.lean = [-2.4, 0.4][w]; P.low = [0.6, 7][w]; P.jaw = 1.6; P.turn = [-0.4, -0.7][w]; P.fire = [2, 1][w]; P.robe = { back: [4.6, 6][w], wide: [2, 4][w], sway: -1.4, wave: w * 2, lift: 0 }; P.L = [[-0.4, -8, 17], [[4, -12, 20], [6, -11, 8]][w], [1, -0.4, 0], 0.5]; P.R = [[0.4, 8, 17], [[5, 11.4, 21], [7, 10.4, 8]][w], [1, 0.3, 0], 0.5]; P.head = [[0, -0.6, 6.4], [2.6, -1, 4.6]][w]; P.sc = { o: [[3.4, 13, 16], [6, 13.4, 6]][w], th: [0.8, 1.2][w], bend: [1.8, 0.4][w], lit: false }; }
    return P;
  }
  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 17 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function mv(v) { return [v[0] + P.lean * 0.4, v[1], Math.max(2.4, v[2] - low * 0.8)]; }
    robe(E, C, up, P.robe, P.k);
    E.ball(up(0, 0, 0), [3.6, 5, 2.8], C.robeD, 9);
    for (i = 0; i < 3; i++) for (s = -1; s <= 1; s += 2) E.line(up(3.4 - i * 0.9, 0, 1.8), up(2.4 - i * 0.9, s * 2.2, 1.8), i & 1 ? C.boneD : C.boneF, 10, 1.2);      // 領口裡的肋骨
    for (s = -1; s <= 1; s += 2) { E.ball(up(-0.8, s * 5, 0.4), [3.6, 3.2, 2.5], C.robe, 11); for (i = -4; i <= 4; i++) E.dot(up(-0.8 + Math.sin(i * 0.3) * 3.3, s * (5 + Math.cos(i * 0.3) * 2.8), 1.7), C.trimF, 12, 0.7); E.tube(up(0.2, s * 7.6, 0), up(-1.6, s * 9.4, -2.4), 1.1, 0.3, C.robeD, 11); }      // 披在肩上的破斗篷、鬆脫的布條
    info.hands = [];
    sleeve(E, C, up(0.2, -5, -0.4), mv(P.L[0]), mv(P.L[1]), P.dl, 14); bonyHand(E, C, mv(P.L[1]), P.L[2], P.L[3], -1, 20, info); sleeve(E, C, up(0.2, 5, -0.4), mv(P.R[0]), mv(P.R[1]), P.dr, 16); bonyHand(E, C, mv(P.R[1]), P.R[2], P.R[3], 1, 22, info);
    if (P.sc) scroll(E, C, [P.sc.o[0], P.sc.o[1], P.sc.o[2] + 8], P.sc.th, P.k, P.sc.bend, P.sc.lit, info); else info.scroll = null;
    skull(E, C, up(P.head[0], P.head[1], P.head[2]), P, info);
  }
  // 倒下的後三格：骨頭散了，長袍塌成一攤，頭骨往前滾、王冠掉在旁邊，眼裡的火熄了
  function drawFall(E, C, w, info) {
    var B = [4, 1.8, 0.8][w], sp = [0.84, 1, 1.05][w], i;
    E.cloth(function (a, v) { var e = ragged(a); if (v > e) return null; if (v > 0.5 && hash(Math.floor(a * 26), Math.floor(v * 9), 4) < 0.08) return null; var an = a * TAU, r = 1 + v * 14 * sp; return [-2.6 + Math.cos(an) * r, Math.sin(an) * r * 0.88, 1 + B * (1 - v) * 1.6 + Math.sin(an * 7 + v * 5 + w * 0.6) * (0.5 + 0.7 * v)]; }, 170, 44, function (a, v) { return v > ragged(a) - 0.1 ? C.hem : (v > ragged(a) - 0.17 ? C.trim : (v < 0.24 ? C.hem : C.robe)); }, 6);
    for (i = 0; i < 4; i++) E.line([-0.6 - i * 1.5, -2.6 + (i & 1) * 0.4, 5 + B], [-0.6 - i * 1.5, 2.6, 5 + B], i & 1 ? C.boneD : C.boneF, 10, 1);      // 露出來的肋骨
    info.hands = []; bonyHand(E, C, [3.4, -9.6 - w * 0.4, 3], [0.8, -0.7, 0], 0.5, -1, 20, info); bonyHand(E, C, [1.4, 10 + w * 0.4, 3], [1, 0.4, 0], 0.5, 1, 22, info);
    var H = [[8, 0.6, 3.4], [11.6, 1.8, 3], [12.6, 2.4, 3]][w]; skull(E, C, H, { turn: [0.3, 0.9, 1.1][w], jaw: 1, fire: w ? 0 : 1, crown: w === 0 }, info);
    if (w) { var O = [7.4 + w * 0.5, -6.6 - w * 0.6, 2]; crown(E, C, function (f, r, u) { return [O[0] + f * 0.8 + r * 0.5, O[1] + r * 0.8 - f * 0.5, O[2] + u * 0.6]; }); }
    scroll(E, C, [-3.6, 14.4 + w * 0.2, 2], 1.4, 0, 0.2, false, info); info.eyes = w ? null : info.eyes;
  }

  function maker(look) {
    var C = colorsOf(look || {}); C.trimF = fixed(C.trim[2].slice());
    return G.maker({ cell: CELL, poses: POSES, lift: LIFT, ring: RING, line: C.outline, draw: function (E, i, info) { if (i >= POSE.FALL + 2) drawFall(E, C, i - POSE.FALL - 2, info); else drawStand(E, C, i, info); } });
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, empty 沒有卷軸, word 剛唸出一句幾秒, cast 剛施法幾秒, swing { step 第幾下, k 做到幾成 0 ~ 1 }（空手）, hurt 0 從前面 / 1 從後面, fall 倒下幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, o = s.empty ? POSE.E : POSE;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.28 ? 1 : (s.fall < 0.42 ? 2 : (s.fall < 0.58 ? 3 : 4))));
    if (has(s.hurt)) return POSE.HURT + s.hurt;
    if (!s.empty && has(s.cast) && s.cast < 0.6) return POSE.CAST + (s.cast < 0.06 ? 0 : (s.cast < 0.2 ? 1 : 2 + (((s.cast / 0.1) | 0) & 1)));
    if (s.empty && s.swing) return (s.swing.step & 1 ? POSE.E.RIGHT : POSE.E.LEFT) + (s.swing.k < 0.3 ? 0 : (s.swing.k < 0.65 ? 1 : 2));
    if (!s.empty && has(s.word) && s.word < 0.26) return POSE.WORD + (s.word < 0.04 ? 0 : (s.word < 0.15 ? 1 : 2));
    return s.moving ? o.WALK + ((t / 0.11) | 0) % 6 : o.IDLE + ((t / 0.2) | 0) % 6;
  }
  return { maker: maker, build: function (look) { return maker(look).done(); }, pick: pick, CELL: CELL, AX: 24, AY: 24, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, DASH: POSE.WALK + 1, LIE: POSE.FALL + 4, DOWN: POSE.FALL + 1 };
});
