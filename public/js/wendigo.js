/*
 * PIXEL ARENA - 溫迪戈的角色圖（V0.37 重畫成 48×48，角色資料 look.head = 'antler' ＋ look.tall；角色「溫迪戈」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、8 個方向、程式產生、沒有外部圖片。設計和以前的小圖一樣：
 *   披著厚重舊鎧甲的巨人——兩片大肩甲、背上的鐵板、到處是鏽斑；整顆頭包在鐵盔裡，面甲的橫縫裡兩點冰藍的光，頭盔兩側各一支分岔的鹿角。
 *   左手一面大盾、右手長戟（長戟太長，和身體分開畫，見 halberd()）。
 * 「無止境的飢餓」一級一張圖集，越高級越大、越猙獰：
 *   1 面甲縫裡的光從冰藍變成血紅，面甲和胸口沾滿血　2 鹿角變長、多一根分岔，鎧甲裂開透出暗紅的光　3 肩甲長出骨刺、眼睛的光變大　4 鹿角長成一大叢、面甲裂開露出一排尖牙、裂縫的光變亮
 * 第 0、1 級是 48×48 的格子；第 2 級起人變大（1.25、1.35、1.45 倍，和 shared/characters.js 的 hunger 一樣），格子放大成 64×64、第 4 級 72×72 才裝得下鹿角。
 * 畫法的工具在 public/js/figure.js。只算像素，瀏覽器和 Node 都能載入：PA.Wendigo.maker(look, 第幾級).done()
 *   info[方向][姿勢] = { head, hat 頭飾放哪裡, eyes [兩隻], hands [左, 右], grip 長戟握在哪裡, shield [盾的兩端], mouth }，wp[姿勢] = 長戟怎麼拿 { a 和準心差幾度（弧度）, p 往上翹多少 }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./figure.js'));
  else { root.PA = root.PA || {}; root.PA.Wendigo = factory(root.PA.Figure); }
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  var K = G.kit, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, hash = K.hash, TAU = Math.PI * 2;
  var SCALE = [1, 1, 1.25, 1.35, 1.45], CELLS = [48, 48, 64, 64, 72], LIFTS = [11, 11, 14, 16, 18], RINGS = [17, 17, 21, 23, 25];
  /*
   * 姿勢（圖集的欄）：
   *   站著 4、走路 6　舉盾：站著 2、走路 6　長戟：刺 4、橫掃 4　盾擊 3　毀滅之戟：蓄力 3、擲出 2　進食 4　啃食（E）4　仰頭吼 3（超速進擊、升級）
   *   空手（劇本裡不拿武器的時候）：站著 4、走路 6、蹲下 2　受擊 2（從前面、從後面）　倒下 5
   */
  var POSE = { IDLE: 0, WALK: 4, BRACE: 10, BRACEWALK: 12, STAB: 18, SWEEP: 22, BASH: 26, WIND: 29, THROW: 32, EAT: 34, GNAW: 38, ROAR: 42, BARE: 45, BAREWALK: 49, KNEEL: 55, HURT: 57, FALL: 59 }, POSES = 64;

  function colorsOf(look, lv) {
    var W = [255, 255, 255], coat = hex(look.coat || '#4a4d59'), bone = hex(look.hair || '#d8d0bc'), rust = hex(look.accent || '#6b4a3a'), boots = hex(look.boots || '#1c1b22'), pack = hex(look.pack || '#34353f'), cold = [178, 194, 222];
    var C = {
      iron: [mul(coat, 0.44), mul(coat, 0.74), mul(coat, 1.12), mix(coat, cold, 0.62)], plate: [mul(coat, 0.56), mul(coat, 0.9), mix(coat, cold, 0.26), mix(coat, cold, 0.8)], dark: [mul(pack, 0.4), mul(pack, 0.66), mul(pack, 0.96), mul(pack, 1.4)],
      rust: [mul(rust, 0.5), mul(rust, 0.76), mul(rust, 1.0), mul(rust, 1.24)], bone: [mul(bone, 0.46), mul(bone, 0.7), mul(bone, 0.95), mix(bone, W, 0.45)], boots: [mul(boots, 0.6), mul(boots, 1.1), mul(boots, 1.8), mul(boots, 2.6)],
      leather: [[30, 22, 22], [50, 37, 35], [74, 55, 50], [100, 78, 68]], steel: [[70, 76, 94], [116, 124, 146], [176, 186, 208], [240, 246, 255]], wrap: [[52, 8, 16], [92, 14, 26], [134, 20, 36], [176, 40, 54]], meat: [[90, 10, 20], [146, 22, 36], [196, 44, 56], [240, 116, 116]]
    };
    C.under = fixed([24, 23, 30]); C.ridge = fixed(mix(coat, cold, 0.72)); C.seam = fixed(mul(coat, 0.3)); C.rivet = fixed(mix(coat, cold, 0.9)); C.slit = fixed([12, 11, 16]); C.boneF = fixed(mul(bone, 0.98)); C.boneD = fixed(mul(bone, 0.6));
    C.eye = fixed(lv >= 3 ? [255, 92, 72] : (lv ? [240, 44, 52] : [159, 216, 255])); C.eyeL = fixed(lv >= 3 ? [255, 214, 170] : (lv ? [255, 140, 130] : [232, 248, 255])); C.eyeD = fixed(lv ? [110, 12, 20] : [48, 92, 140]);
    C.gore = fixed([126, 12, 24]); C.goreL = fixed([178, 24, 38]); C.crack = fixed(lv >= 4 ? [255, 112, 58] : [184, 38, 32]); C.crackD = fixed(lv >= 4 ? [190, 44, 28] : [96, 16, 20]); C.tooth = fixed([240, 232, 212]); C.maw = fixed([58, 6, 14]);
    C.stripe = fixed([128, 20, 34]); C.stripeD = fixed([84, 12, 22]);
    C.outline = [13, 12, 17];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 鎧甲的表面：照形狀上的位置（不是照畫面）決定哪裡生鏽，所以轉身、走路時鏽斑不會跳來跳去
  function rusty(C, pal, seed, rate) { return function (a, n) { return (typeof a === 'number' ? hash(Math.round(a * 5) + 3, Math.round(n[1] * 2.4) + 7, seed) : hash(Math.round(a[0] * 3.2) + 7, Math.round(a[1] * 3.2) + 7, seed)) < rate ? C.rust : pal; }; }
  // 鹿角：主幹往外、往後，末端往前彎；一節一節 [從第幾點, 前後, 左右, 高, 粗]
  function antler(E, C, at, s, lv, seed) {
    var big = lv >= 2 ? 1.12 : 1, red = lv >= 2;
    function seg(a, b, r0, r1, tip) {
      var A = at(a[0], s * a[1], a[2]), B = at(b[0], s * b[1], b[2]); E.tube([A[0], A[1], A[2] - 2.6], [B[0], B[1], B[2] - 2.6], r0 + 0.85, r1 + 0.75, C.under, 49); E.tube(A, B, r0, r1, C.bone, 50 + seed);
      if (tip) { E.dot(B, red ? C.goreL : C.boneF, 51 + seed, 1.4); if (red) E.dot(v3(A, B, 0.72), C.gore, 51 + seed, 1.4); }
    }
    var b0 = [-0.6, 3.2, 1.6], b1 = [-3.4 * big, 7.4 * big, 4], b2 = [-3 * big, 11.6 * big, 5.4], b3 = [0.6 * big, 15.4 * big, 6.4];
    seg(b0, b1, 0.95, 0.75); seg(b1, b2, 0.75, 0.6); seg(b2, b3, 0.6, 0.3, true);
    seg(v3(b0, b1, 0.55), [2.2 * big, 7 * big, 5.4], 0.6, 0.28, true);                     // 往前的分岔
    seg(b1, [-7.2 * big, 10 * big, 5.2], 0.6, 0.28, true);                                 // 往後的短枝
    if (lv >= 2) { seg(v3(b1, b2, 0.6), [2.6, 12, 6.4], 0.55, 0.28, true); seg(b2, [-6.8, 15.2, 6.6], 0.55, 0.28, true); }
    if (lv >= 4) { seg([1.6, 7.6, 5.2], [5.6, 9.6, 6.6], 0.5, 0.25, true); seg([1.8, 12, 6.2], [5.4, 13.8, 7], 0.5, 0.25, true); seg([-7.2, 10.6, 5.2], [-10.8, 9.2, 6.6], 0.5, 0.25, true); seg([-6.6, 15, 6.6], [-9.8, 15.6, 7], 0.5, 0.25, true); seg([-2.4, 5.6, 3.6], [-6.8, 5.2, 7], 0.55, 0.25, true); }
  }
  // 鐵盔：頭頂一道稜線，面甲一條橫縫、裡面兩點光；tilt 往後仰（吼、受擊）
  function helm(E, C, H, o, lv, info) {
    var ct = Math.cos(o.turn), st = Math.sin(o.turn), i, s, k = o.tilt || 0;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    E.ball(H, [4.8, 4.3, 3.8], rusty(C, C.plate, 3, 0.08), 40);
    E.tube(at(1.6 - k, -2.2, -0.4), at(1.6 - k, 2.2, -0.4), 2.5, 2.5, C.plate, 41);        // 面甲
    E.tube(at(3 - k, 0, -0.6), at(4.8 - k, 0, -2), 2.1, 1, C.plate, 41);                   // 往前突出來的下半
    E.line(at(4.2 - k, 0, 2.4), at(-3.8, 0, 2.6), C.ridge, 42, 1.4);                       // 稜線
    for (s = -1; s <= 1; s += 2) E.line(at(1.4 - k, s * 2.4, 2.6), at(-3, s * 2.2, 1.8), C.seam, 42, 0.9);
    E.line(at(3.1 - k, -2.7, 1.2), at(3.1 - k, 2.7, 1.2), C.slit, 43, 2.6); E.line(at(3.9 - k, -1.9, 0.8), at(3.9 - k, 1.9, 0.8), C.slit, 43, 2.8);
    info.eyes = [at(3.6 - k, -1.6, 1), at(3.6 - k, 1.6, 1)];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; E.dot(info.eyes[i], C.eyeL, 44, 4); E.dot(at(3.6 - k, s * 2.5, 1), C.eye, 44, 3.9); if (lv >= 3) { E.dot(at(3.6 - k, s * 0.8, 1), C.eye, 44, 3.9); E.dot(at(2.7 - k, s * 2.2, 1.2), C.eye, 44, 3.9); } }
    if (lv >= 1) [[4.8, 0.6], [4.8, -1], [4, -2.6], [2.2, 3], [4.2, 2.6], [1.6, -2.8]].forEach(function (q, j) { E.dot(at(q[0] - k, q[1], 0), j & 1 ? C.goreL : C.gore, 44, 3); });
    if (lv >= 2) { E.line(at(1.6, 1.2, 3), at(-0.6, 1.8, 3), C.crack, 44, 1.6); E.line(at(-0.6, 1.8, 3), at(-2.4, 1, 2.6), C.crackD, 44, 1.6); E.line(at(0.4, -1.4, 3), at(-1.8, -2, 2.6), C.crack, 44, 1.6); }
    var open = lv >= 4 || (o.open && o.sh && o.sh.back);                                                          // 裂開的嘴、一排尖牙
    if (open) { E.ball(at(5.6 - k, 0, -1.4), [1.9, 2.7, 1.2], [C.maw, C.maw, C.maw, C.maw].map(function () { return [58, 6, 14]; }), 45); for (i = -2; i <= 2; i++) { E.dot(at(5 - k, i * 1.1, 0), C.tooth, 46, 3); if (i & 1) E.dot(at(7 - k, i * 1.1, 0), C.tooth, 46, 3); } }
    info.mouth = at(6 - k, 0, 0);
    antler(E, C, at, -1, lv, 0); antler(E, C, at, 1, lv, 4);
    info.head = at(0, 0, 3); info.hat = at(-0.6, 0, 3);
  }
  // 大盾：O 盾面的中間、ang 朝哪裡、lean 上緣往裡靠多少（從上面才看得到盾面）、back = 背在背上（平放）
  function shield(E, C, O, ang, lean, info) {
    var d = [Math.cos(ang), Math.sin(ang), 0], sd = [-d[1], d[0], 0];
    E.cloth(function (a, v) {                                                               // v 0 上緣 → 1 下緣
      var u = (a * 2 - 1), w = 8.6 * (v < 0.72 ? 1 : 1 - (v - 0.72) * 0.9), cv = 1.7 * (1 - u * u), P = along(along(O, sd, u * w), d, cv - lean + v * (lean * 2 + 1.1)); return [P[0], P[1], O[2] + 8 - v * 15];
    }, 56, 34, function (a, v, n) {
      var u = Math.abs(a * 2 - 1); if (u > 0.9 || v < 0.09) return C.steel; if (v > 0.93) return C.dark;
      if (u < 0.12) return C.plate; if (v > 0.42 && v < 0.62) return [C.stripeD, C.stripeD, C.stripe, C.stripe]; return hash(Math.round(a * 11), Math.round(v * 6), 5) < 0.13 ? C.rust : C.iron;
    }, 34);
    for (var i = -1; i <= 1; i += 2) { E.dot(along(along(O, sd, i * 5), d, 0.9 - lean + (lean * 2 + 1.1) * 0.26).map(function (q, j) { return j === 2 ? O[2] + 5 : q; }), C.rivet, 35, 2); E.dot(along(along(O, sd, i * 5), d, 0.9 - lean + (lean * 2 + 1.1) * 0.8).map(function (q, j) { return j === 2 ? O[2] - 3.4 : q; }), C.rivet, 35, 2); }
    E.tube(along(along(O, sd, -7.6), d, -lean), along(along(O, sd, 7.6), d, -lean), 0.01, 0.01, C.steel, 34);
    info.shield = [along(O, sd, -8), along(O, sd, 8)];
  }
  function arm(E, C, sh, el, ha, pid) {
    E.tube(sh, el, 2.4, 2.1, C.dark, pid); E.ball(el, [2.4, 2.4, 2.2], C.plate, pid + 1); E.tube(el, v3(el, ha, 0.8), 2.1, 2, rusty(C, C.iron, pid, 0.12), pid);
    E.tube(v3(el, ha, 0.56), v3(el, ha, 0.72), 2.4, 2.4, C.plate, pid + 1); E.ball(ha, [2.1, 2.1, 1.8], C.iron, pid + 2);
  }
  function pauldron(E, C, up, s, lv) {
    E.ball(up(-0.5, s * 8, -1.4), [4.6, 4, 3.4], rusty(C, C.iron, 11 + s, 0.16), 26); E.ball(up(-0.2, s * 7, 0.6), [4.2, 3.6, 3], rusty(C, C.plate, 21 + s, 0.1), 27);
    for (var i = -5; i <= 5; i++) { var an = i * 0.24; E.dot(up(-0.2 + Math.sin(an) * 4, s * (7 + Math.cos(an) * 3.3), 1.6 - Math.abs(i) * 0.1), i % 5 === 0 ? C.seam : C.ridge, 28, 0.6); }      // 外緣的亮邊
    E.dot(up(1.6, s * 7.4, 3), C.rivet, 28, 0.8); E.dot(up(-2, s * 7.4, 3), C.rivet, 28, 0.8);
    if (lv >= 2) { E.line(up(2, s * 5.8, 3), up(0.4, s * 7.2, 3.4), C.crack, 28, 1); E.line(up(0.4, s * 7.2, 3.4), up(-1.2, s * 6.4, 3.2), C.crack, 28, 1); E.line(up(0.4, s * 7.2, 3.4), up(0.8, s * 9, 2.4), C.crackD, 28, 1); }
    if (lv >= 3) [[1.4, 9, 2.6, 12.6], [-1.4, 9.2, -2.6, 13], [-3.6, 7.4, -6.6, 10]].forEach(function (q) { E.tube(up(q[0], s * q[1], 1), up(q[2], s * q[3], 3), 1.3, 0.25, C.bone, 29); });      // 骨刺
  }

  // ---------------------------------------------------------------- 姿勢
  function base() {
    return { lean: 0, twist: 0, low: 0, feet: [[1.6, 0], [-0.8, 0]], L: [[2, -9.4, 14], [6.4, -7.4, 13]], R: [[0.4, 9.8, 14], [5, 10.4, 13]], sh: { o: [7.4, -10, 12], a: -0.8, l: 2 }, wp: { a: 0.06, p: 0.62 }, head: [1.8, 0, 6.4], turn: 0, tilt: 0, open: false, br: 0, skirt: 0, meat: 0 };
  }
  function legs(sn, cs) { return [[sn * 5.4, Math.max(0, cs) * 1.8], [-sn * 5.4, Math.max(0, -cs) * 1.8]]; }
  function walk(P, w) { var a = (w + 0.3) / 6 * TAU, sn = Math.sin(a), cs = Math.cos(a); P.feet = legs(sn, cs); P.lean = 0.9; P.twist = sn * 0.13; P.turn = -sn * 0.08; P.skirt = -sn; P.br = Math.abs(cs) * 0.3; return [sn, cs]; }
  function poseOf(i) {
    var P = base(), w, a, q;
    if (i < POSE.WALK) { a = i / 4 * TAU; P.br = 0.5 + Math.sin(a) * 0.5; P.head[0] += Math.cos(a) * 0.3; P.turn = [0, 0.06, 0.1, 0.04][i]; P.R[1][1] += Math.sin(a) * 0.3; P.sh.o = [7.4 + Math.sin(a) * 0.4, -10, 12]; P.wp.a += Math.sin(a) * 0.02; }
    else if (i < POSE.BRACE) { w = i - POSE.WALK; q = walk(P, w); P.L[1][0] += q[0] * 1.2; P.sh.o = [7.4 + q[0] * 1.3, -10 + q[1] * 0.3, 12]; P.sh.a = -0.8 + q[0] * 0.08; P.R[1][0] -= q[0] * 1.6; P.R[0][0] -= q[0] * 0.8; P.wp.a = 0.06 - q[0] * 0.05; }
    else if (i < POSE.STAB) {
      if (i < POSE.BRACEWALK) { w = i - POSE.BRACE; P.br = w; P.feet = [[3, 0], [-3.4, 0]]; } else { q = walk(P, i - POSE.BRACEWALK); P.feet[0][0] *= 0.7; P.feet[1][0] *= 0.7; P.twist *= 0.5; }
      P.low = 2; P.lean = 1.8; P.L = [[4.6, -7.8, 14], [8.8, -2.6, 13]]; P.sh = { o: [12.6 + (q ? q[1] * 0.3 : -P.br * 0.3), -0.6, 11], a: 0, l: 1.6 }; P.R = [[-2.6, 10, 14], [-1.6, 11, 14]]; P.wp = { a: 0.62, p: 0.7 }; P.head = [2.2, 0, 5.4];
    } else if (i < POSE.SWEEP) {
      w = i - POSE.STAB; P.feet = [[4.4, 0], [-4.4, 0]]; P.lean = [-1.8, 3.6, 4, 1.4][w]; P.twist = [0.5, -0.34, -0.38, -0.08][w]; P.R = [[[-7, 8.6, 15], [-6.2, 7.6, 14]], [[4, 8, 15], [10.4, 5, 14]], [[4.6, 7.8, 15], [11.6, 4.8, 14]], [[1.4, 9, 14], [6.4, 7.6, 13.4]]][w]; P.wp = { a: 0, p: 0 }; P.sh = { o: [[7.4, -10.4, 12], [2.4, -12.6, 12], [2.2, -12.8, 12], [5.4, -11.6, 12]][w], a: [-0.6, -1.3, -1.35, -1][w], l: 2 }; P.L = [[1, -9.4, 14], [[6, -7.6, 13], [1.8, -9.8, 13], [1.6, -10, 13], [4.4, -8.6, 13]][w]]; P.skirt = [0.6, -1, -1, 0][w]; P.open = w === 1 || w === 2;
    } else if (i < POSE.BASH) {
      w = i - POSE.SWEEP; P.feet = [[-3.6, 0], [4.6, 0]]; P.lean = [0.2, 2.8, 3, 2.2][w]; P.twist = [0.7, 0.24, -0.34, -0.62][w]; P.R = [[[-3.4, 10, 15], [0.6, 11.4, 15]], [[3, 9.4, 15], [8.6, 7.6, 15]], [[5, 6.4, 15], [10.4, 0.6, 14]], [[4.4, 2.6, 14], [7.6, -5, 13]]][w]; P.wp = { a: [1.05, 0.5, -0.35, -1.05][w], p: 0 }; P.sh = { o: [[7, -10, 12], [3, -12, 12], [-1, -12.8, 12], [-4.4, -12.4, 12]][w], a: [-0.7, -1.2, -1.7, -2.1][w], l: 2 }; P.L = [[0.6, -9.4, 14], [[5.6, -7.8, 13], [2.2, -9.4, 13], [-0.8, -10, 13], [-3.4, -9.6, 13]][w]]; P.skirt = [1.6, 0.6, -1.4, -2][w]; P.open = w === 1 || w === 2;
    } else if (i < POSE.WIND) {
      w = i - POSE.BASH; P.low = [2.6, 1.6, 1.8][w]; P.lean = [0.4, 5, 4.2][w]; P.feet = [[5.4, 0], [-5, 0]]; P.twist = [-0.2, 0.3, 0.26][w]; P.L = [[2, -7.6, 14], [[6, -2.8, 13], [12, -1.6, 13], [10.8, -1.8, 13]][w]]; P.sh = { o: [[9.4, -0.6, 11], [14.4, 0, 12], [13.8, -0.2, 11.4]][w], a: 0, l: [0.8, 2.4, 2][w] }; P.R = [[-3.4, 9.8, 14], [-2.8, 11, 14]]; P.wp = { a: 0.7, p: 0.7 }; P.open = w === 1; P.head = [[1.6, 0, 5], [2.4, 0, 5.4], [2.2, 0, 5.4]][w];
    } else if (i < POSE.EAT) {
      w = i - POSE.WIND;
      if (w < 3) { P.feet = [[5, 0], [-5.4, 0]]; P.lean = [-0.8, -2, -2.8][w]; P.twist = [0.34, 0.5, 0.6][w]; P.tilt = [0, 0.3, 0.6][w]; P.R = [[[-3.6, 9.8, 18], [0, 9.4, 21]], [[-5.4, 9.6, 20], [-2.8, 8.4, 24]], [[-7, 9, 21], [-5.4, 7.6, 25]]][w]; P.wp = { a: 0.04, p: 0 }; P.sh = { o: [[7, -10.4, 11], [8, -9.4, 11], [8.6, -9, 11]][w], a: -0.7, l: 2.2 }; P.L = [[2, -9.2, 14], [[6, -7.6, 13], [7, -7, 13], [7.4, -6.6, 13]][w]]; P.open = w === 2; }
      else { w -= 3; P.feet = [[-4.6, 0], [5.4, 0]]; P.lean = [4.4, 3.4][w]; P.twist = [-0.5, -0.6][w]; P.R = [[[5, 7, 17], [12, 3, 17]], [[5, 5.4, 15], [10.6, -1, 12]]][w]; P.wp = null; P.sh = { o: [0, -12.6, 12], a: -1.7, l: 2 }; P.L = [[-0.6, -9.6, 14], [-0.4, -9.8, 13]]; P.open = true; P.skirt = -1.6; }
    } else if (i < POSE.ROAR) {
      // 進食、啃食：盾和長戟背到背上，兩手空出來
      w = (i - POSE.EAT) % 4; P.sh = { o: [-8, 0, 21], a: Math.PI, l: 5.4, back: 1 }; P.wp = { a: 2.5, p: 0.3, back: 1 }; P.grip = [1, -1.4, 24]; P.open = w & 1 ? false : true;
      if (i < POSE.GNAW) { P.low = 3; P.lean = 1.4; P.head = [3 + (w & 1) * 0.9, [0, 0.4, 0, -0.4][w], 4.6]; P.turn = [0.1, -0.12, -0.1, 0.12][w]; P.L = [[3.6, -8.4, 14], [[11, -2.8, 15], [12.2, -3.8, 13], [11, -2.8, 15], [10, -2.2, 16]][w]]; P.R = [[3.6, 8.4, 14], [[11, 2.8, 15], [10, 2.2, 16], [11, 2.8, 15], [12.2, 3.8, 13]][w]]; P.meat = 1 + w; P.br = w & 1; }
      else { P.low = 6.6; P.lean = 4; P.feet = [[-3, 0], [-5.4, 0]]; P.head = [[3.4, 0, 3.6], [5.2, 0.4, 1.4], [4.6, -0.6, 1.8], [2.8, 0, 4.4]][w]; P.turn = [0, 0.1, -0.12, 0.06][w]; P.lean = 3; P.tilt = w === 3 ? 0.6 : 0; P.L = [[4, -9, 12], [10, -5.6, 6]]; P.R = [[4, 9, 12], [10, 5.6, 6]]; P.meat = w === 3 ? 9 : 0; }
    } else if (i < POSE.BARE) {
      w = i - POSE.ROAR; P.tilt = [0.2, 1, 0.8][w]; P.open = w > 0; P.lean = [1.4, -1, -0.6][w]; P.low = [2.4, 0, 0.4][w]; P.br = [0, 1, 0.7][w]; P.feet = [[3.4, 0], [-3.4, 0]]; P.L = [[0.8, -10, 15], [[5, -7.6, 13], [2.4, -13, 16], [3, -12.6, 15]][w]]; P.sh = { o: [[7, -9.6, 12], [2.6, -14.6, 14], [3.6, -14, 13]][w], a: [-0.7, -1.2, -1.1][w], l: 2 }; P.R = [[0.6, 10, 15], [[5, 9.6, 13], [3.4, 13.4, 17], [3.8, 13, 16]][w]]; P.wp = { a: [0.1, 0.5, 0.42][w], p: 0.6 };
    } else if (i < POSE.HURT) {
      P.sh = null; P.wp = null; P.L = [[0.6, -9.6, 13], [3.6, -10.4, 9]]; P.R = [[0.6, 9.6, 13], [3.6, 10.4, 9]];
      if (i < POSE.BAREWALK) { w = i - POSE.BARE; a = w / 4 * TAU; P.br = 0.5 + Math.sin(a) * 0.5; P.head[0] += Math.cos(a) * 0.3; P.turn = [0, 0.06, 0.1, 0.04][w]; }
      else if (i < POSE.KNEEL) { q = walk(P, i - POSE.BAREWALK); P.L[1][0] += q[0] * 4; P.L[0][0] += q[0] * 1.6; P.R[1][0] -= q[0] * 4; P.R[0][0] -= q[0] * 1.6; }
      else { w = i - POSE.KNEEL; P.low = 7; P.lean = 2; P.br = w; P.feet = [[4.4, 0], [-5, 0]]; P.L = [[4, -8.6, 11], [8.4, -4 - w * 0.4, 7]]; P.R = [[4, 8.6, 11], [8.4 + w * 0.6, 4, 7]]; P.head = [3, 0, 5]; }
    } else if (i < POSE.FALL) {
      w = i - POSE.HURT; P.lean = w ? 3.6 : -3; P.twist = w ? -0.4 : 0.44; P.turn = w ? 0.34 : -0.44; P.tilt = w ? -0.4 : 0.9; P.feet = w ? [[4, 0], [-5, 1]] : [[5, 1], [-3.6, 0]]; P.sh = w ? { o: [9, -9, 11], a: -0.4, l: 2 } : { o: [4.6, -13, 13], a: -1.2, l: 2 }; P.L = [[1, -9.6, 14], w ? [7.4, -7, 13] : [3.6, -10.8, 14]]; P.R = [[0, 10, 14], w ? [6, 11, 11] : [2, 13, 15]]; P.wp = { a: w ? 0.5 : 0.2, p: w ? 0.3 : 0.8 }; P.head = [w ? 3.4 : 0.2, w ? 0.8 : -0.8, 6.2]; P.open = true;
    } else { w = i - POSE.FALL; P.open = true; P.lean = [-2.6, 1.4][w]; P.low = [1, 8][w]; P.twist = [0.4, 0.16][w]; P.turn = [-0.5, -0.24][w]; P.tilt = [0.9, 0.2][w]; P.sh = [{ o: [3.6, -13.4, 12], a: -1.3, l: 2.4 }, { o: [4, -12.6, 6], a: -1.2, l: 4 }][w]; P.L = [[0, -9.6, 14], [[2.6, -11.4, 13], [4, -11, 7]][w]]; P.R = [[0, 10, 14], [[3, 12, 13], [7.4, 9, 4]][w]]; P.wp = { a: [0.6, 1.1][w], p: [0.4, 0][w] }; P.head = [[0.4, -0.6, 6], [2.8, -0.6, 4.6]][w]; }
    return P;
  }
  function drawStand(E, C, pi, lv, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 18 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function mv(v) { return [v[0] + P.lean * 0.35, v[1], Math.max(2.4, v[2] - low * 0.6)]; }
    var hip = [P.lean * 0.35 - 0.6, 0, 11 - low * 0.55];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var q = P.feet[i]; E.tube([hip[0], s * 3, hip[2]], [q[0], s * 3.6, 4 + q[1]], 2.7, 2.2, C.dark, 2 + i); E.tube([q[0] - 1.4, s * 3.7, 2 + q[1]], [q[0] + 3.4, s * 4, 1.6 + q[1]], 2.1, 1.7, C.boots, 4 + i); E.line([q[0] + 1.6, s * 2.4, 3.4 + q[1]], [q[0] + 1.6, s * 5.4, 3.2 + q[1]], C.ridge, 5, 0.6); }
    E.tube(hip, up(0, 0, -3), 4.4, 5, C.dark, 7);
    for (i = 0; i < 7; i++) { var an = 1.0 + i * 0.714, c = Math.cos(an), n = Math.sin(an); E.tube([hip[0] + c * 3.4, hip[1] + n * 4.4, hip[2] + 1], [hip[0] + c * 7 - 0.6 + (c < 0 ? -0.6 : 0), hip[1] + n * 7 + P.skirt, hip[2] - 4.4], 2.2, 1.7, i % 3 === 1 ? C.leather : rusty(C, C.iron, 31 + i, 0.2), 8 + (i & 1)); }      // 腰間一片一片的甲片和皮裙
    E.ball(up(0, 0, 0), [5 + P.br * 0.2, 6.8, 3.8 + P.br * 0.4], rusty(C, C.iron, 1, 0.12), 12);
    E.ball(up(-2.8, 0, 0.4), [3.4, 4.8, 3.6], rusty(C, C.dark, 2, 0.2), 13);                         // 背上的鐵板
    E.line(up(-5.6, 0, 2.2), up(-1.6, 0, 4), C.ridge, 14, 0.8); for (s = -1; s <= 1; s += 2) { E.line(up(-5, s * 2.6, 2), up(-1.6, s * 3.6, 3.4), C.seam, 14, 0.8); E.dot(up(-4.4, s * 3.6, 2.2), C.rivet, 14, 1); }
    if (lv >= 1) [[4.6, 0.8], [4.4, -1.6], [3.8, 2.8], [4.8, -0.2]].forEach(function (g, j) { E.dot(up(g[0], g[1], 1.4), j & 1 ? C.gore : C.goreL, 14, 1.4); });
    if (lv >= 2) { E.line(up(-1.8, 2.2, 4), up(-3.6, 1, 3.6), C.crack, 14, 1.4); E.line(up(-3.6, 1, 3.6), up(-5.2, 1.8, 2.4), C.crackD, 14, 1.4); E.line(up(-2, -2.6, 4), up(-4.4, -1.8, 3.2), C.crack, 14, 1.4); }
    info.hands = [mv(P.L[1]), mv(P.R[1])]; info.grip = P.grip ? up(P.grip[0], P.grip[1], P.grip[2] - 18) : info.hands[1];
    arm(E, C, up(0, -7, -1), mv(P.L[0]), info.hands[0], 16); arm(E, C, up(0, 7, -1), mv(P.R[0]), info.hands[1], 20);
    pauldron(E, C, up, -1, lv); pauldron(E, C, up, 1, lv);
    if (P.sh) shield(E, C, P.sh.back ? up(P.sh.o[0], P.sh.o[1], P.sh.o[2] - 18) : mv(P.sh.o), P.sh.a, P.sh.l, info);
    if (P.meat > 0 && P.meat < 9) { var m = v3(info.hands[0], info.hands[1], 0.5), k = P.meat; E.tube([m[0] - 0.6, m[1] - 2.4, m[2] + 1.6], [m[0] + 0.8, m[1] + 2.2, m[2] + 1.8], 2.2 - k * 0.2, 1.8 - (k & 1) * 0.3, C.meat, 36); E.tube([m[0] + 0.8, m[1] + 2.2, m[2] + 2], [m[0] + 1.6, m[1] + 4.6, m[2] + 1.6], 0.7, 0.8, C.bone, 37); }      // 撕下來的一塊肉，骨頭露在外面
    helm(E, C, up(P.head[0], P.head[1], P.head[2]), P, lv, info);
    if (P.meat) for (i = 0; i < 4; i++) E.dot(along(info.mouth, [1, (i - 1.5) * 0.9, -0.4], 0.8 + ((pi + i) & 1)), i & 1 ? C.gore : C.goreL, 47, 3.4);
    if (P.wp) info.wp = P.wp;
  }
  // 倒下的後三格：往前轟然倒地，盾壓在身邊、長戟脫手
  function drawFall(E, C, w, lv, info) {
    var i, s, B = [2.6, 1, 0.4][w];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; E.tube([-5, s * 3.2, 4 + B], [-11.4, s * (3.8 + w * 0.5), 3], 2.7, 2.1, C.dark, 2 + i); E.tube([-11.4, s * (4 + w * 0.5), 2.6], [-14, s * (4.8 + w * 0.6), 2.2], 2.1, 1.7, C.boots, 4 + i); }
    for (i = 0; i < 5; i++) E.tube([-3.4, (i - 2) * 2, 5 + B], [-8, (i - 2) * 2.6, 4 + B * 0.4], 2.2, 1.7, i & 1 ? C.leather : rusty(C, C.iron, 31 + i, 0.2), 8 + (i & 1));
    E.tube([-3.4, 0, 4.4 + B], [3.6, 0, 5 + B], 5, 6, rusty(C, C.iron, 1, 0.14), 12); E.ball([0, 0, 7 + B], [5.4, 4.8, 3.8], rusty(C, C.dark, 2, 0.2), 13); E.line([-5, 0, 9 + B], [4, 0, 11 + B], C.ridge, 14, 0.8);
    if (lv >= 2) { E.line([2, 2, 11 + B], [-1.6, 1, 10.6 + B], C.crackD, 14, 1.2); E.line([0, -2.4, 11 + B], [-3, -1.6, 10 + B], C.crackD, 14, 1.2); }
    function up(f, r, u) { return [2.4 + f, r, 8 + B * 0.7 + u]; }
    info.hands = [[9 + w, -11 - w * 0.4, 2.6], [12 + w * 0.4, 8.4 + w * 0.6, 2.6]]; info.grip = [6 + w, 13.4 + w, 2];
    arm(E, C, [3.4, -7, 5 + B], [6.4, -11, 4], info.hands[0], 16); arm(E, C, [3.4, 7, 5 + B], [8.4, 10, 4], info.hands[1], 20);
    pauldron(E, C, up, -1, lv); pauldron(E, C, up, 1, lv);
    shield(E, C, [-3, -11.6 - w * 0.2, 2 - w], -1.35, 3.6, info);
    helm(E, C, [8 + w * 0.3, -0.3 * w, 5 + B], { turn: [-0.12, -0.2, -0.24][w], tilt: 0, open: lv > 0 }, lv, info);
    if (w) for (i = 0; i < 9; i++) E.dot([11 + hash(i, 3, 1) * 5, -4 + hash(i, 5, 2) * 7, 0.4], i & 1 ? C.gore : C.goreL, 1, 0);
    info.eyes = null; info.wp = { a: 0.24, p: 0 };
  }

  function maker(look, lv) {
    lv = Math.max(0, Math.min(4, lv || 0)); var C = colorsOf(look || {}, lv);
    return G.maker({ cell: CELLS[lv], scale: SCALE[lv], poses: POSES, lift: LIFTS[lv], ring: RINGS[lv], line: C.outline, draw: function (E, i, info) { if (i >= POSE.FALL + 2) drawFall(E, C, i - POSE.FALL - 2, lv, info); else drawStand(E, C, i, lv, info); } });
  }
  /*
   * 長戟（單獨一層）：原點 = 右手握的地方，尾端在後面 13、尖端在前面 33（一共 46）。黑鐵長桿、暗紅纏帶，前端一片斧刃、一根長刺，背面一個倒鉤。
   * ang 戟尖指的方向、p 往上翹多少、lv 第幾級（跟著人變大）、cut 前端幾個像素不畫（插在地裡）
   */
  var LEN = 33, BUTT = 13;
  function halberd(look, ang, p, lv, cut) {
    var C = colorsOf(look || {}, 0), k = SCALE[lv || 0];
    return G.single(144, k, ang, C.outline, function (E) {
      var put = E.put; if (cut) E.put = function (P, pal, n, pid, bias) { if (P[0] < LEN - cut) put.call(E, P, pal, n, pid, bias); };
      var d = norm([1, 0, p]), O = [0, 0, 16], a = along(O, d, -BUTT), b = along(O, d, LEN), sd = [0, 1, 0], h = along(O, d, LEN - 11.5), i;
      E.tube(a, h, 1.05, 1.05, C.dark, 5); E.ball(a, [1.5, 1.5, 1.5], C.steel, 6); E.line(along(a, d, 1), along(h, d, -5), C.seam, 5, 0.3);
      for (i = 0; i < 4; i++) E.tube(along(h, d, -5.4 + i * 1.3), along(h, d, -4.8 + i * 1.3), 1.4, 1.4, C.wrap, 7);
      E.tube(along(h, d, -0.4), along(h, d, 5.6), 1.5, 1.3, C.iron, 8);                                                  // 戟頭的鐵套
      E.tube(along(h, d, 5), b, 1.35, 0.15, C.steel, 9); E.line(along(h, d, 5.6), along(b, d, -1), C.rivet, 9, 1.4);      // 長刺
      E.cloth(function (u, v) { var w = 1 + v * 6, c = (u * 2 - 1); return along(along(along(h, d, 2.6 + c * (1.5 + v * 3.1)), sd, w - (1 - Math.abs(c)) * v * -0.9), [0, 0, 1], 0.8 - v * 0.5); }, 30, 22, function (u, v) { return v > 0.76 ? C.steel : (v > 0.62 ? C.dark : C.plate); }, 10);      // 斧刃
      E.tube(along(along(h, d, 2.4), sd, -1), along(along(h, d, 1.4), sd, -4.6), 1, 0.7, C.plate, 11); E.tube(along(along(h, d, 1.4), sd, -4.6), along(along(h, d, -1.6), sd, -5.4), 0.7, 0.2, C.steel, 11);      // 倒鉤
    }, look, 'h' + p + ',' + (lv || 0) + ',' + (cut || 0));
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, bare 沒拿武器, kneel 蹲著, block 舉著盾, swing { step 第幾下, k 做到幾成 0 ~ 1 }, bash 盾擊做到幾成, wind 蓄力做到幾成, thrown 擲出去幾秒,
   *   eat 進食中, gnaw 啃食中 { bite 上一口幾秒前 }, roar 吼幾秒, hurt 0 從前面 / 1 從後面, fall 倒下幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, w;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.34 ? 1 : (s.fall < 0.46 ? 2 : (s.fall < 0.6 ? 3 : 4))));
    if (has(s.hurt)) return POSE.HURT + s.hurt;
    if (s.gnaw) return POSE.GNAW + (s.gnaw.bite >= 0 && s.gnaw.bite < 0.09 ? 1 : (s.gnaw.bite >= 0 && s.gnaw.bite < 0.17 ? 2 : (s.gnaw.bite >= 0 && s.gnaw.bite < 0.27 ? 3 : 0)));
    if (s.eat) return POSE.EAT + ((t / 0.1) | 0) % 4;
    if (has(s.wind)) return POSE.WIND + (s.wind < 0.18 ? 0 : (s.wind < 0.45 ? 1 : 2));
    if (has(s.thrown) && s.thrown < 0.3) return POSE.THROW + (s.thrown < 0.12 ? 0 : 1);
    if (has(s.bash)) return POSE.BASH + (s.bash < 0.22 ? 0 : (s.bash < 0.62 ? 1 : 2));
    if (s.swing) { w = s.swing.k; return s.swing.step % 3 === 2 ? POSE.SWEEP + (w < 0.5 ? 0 : (w < 0.6 ? 1 : (w < 0.72 ? 2 : 3))) : POSE.STAB + (w < 0.5 ? 0 : (w < 0.62 ? 1 : (w < 0.82 ? 2 : 3))); }
    if (has(s.roar) && s.roar < 0.5) return POSE.ROAR + (s.roar < 0.08 ? 0 : (s.roar < 0.3 ? 1 : 2));
    w = s.moving ? (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.1) | 0) % 6) : 0;
    if (s.bare) return s.kneel ? POSE.KNEEL + ((t / 0.5) | 0) % 2 : (s.moving ? POSE.BAREWALK + w : POSE.BARE + ((t / 0.3) | 0) % 4);
    if (s.block) return s.moving ? POSE.BRACEWALK + w : POSE.BRACE + ((t / 0.45) | 0) % 2;
    return s.moving ? POSE.WALK + w : POSE.IDLE + ((t / 0.3) | 0) % 4;
  }
  return { maker: maker, build: function (look, lv) { return maker(look, lv).done(); }, halberd: halberd, pick: pick, CELL: 48, CELLS: CELLS, SCALE: SCALE, LEN: LEN, BUTT: BUTT, LIFT: LIFTS[0], LIFTS: LIFTS, RINGS: RINGS, POSES: POSES, POSE: POSE, DASH: POSE.WALK + 1, LIE: POSE.FALL + 4, DOWN: POSE.FALL + 3 };
});
