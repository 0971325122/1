/*
 * PIXEL ARENA - 歌利亞的角色圖（V0.45，角色資料 look.head = 'goliath' ＋ look.tall；角色「歌利亞」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、8 個方向、程式產生、沒有外部圖片。
 *   黑鐵重甲的無名巨人——兩片方厚的大肩甲和頸甲、胸甲連成一整塊，剪影就是一塊黑鐵；頭盔是一個圓桶，只有正面一道細縫，縫裡什麼也沒有。
 *   和溫迪戈區分：沒有鹿角、沒有盾、沒有鏽斑，只有刀劍留下的淺痕。放大 1.74 倍（溫迪戈吃滿級是 1.45，角色圖再乘 1.25），是全角色最大的一個。
 *   大劍幾乎和他等長，和身體分開畫（blade()），平常拖在右後方，勇士歌利亞的時候扛在肩上。
 * 甲片之間的縫用同一個記號色 SEAM 畫：平常看起來就是黑的，勇士歌利亞作用中由 colossus.js 找出這些像素、蓋上暗紅的光，結束時一階一階暗掉。
 * 畫法的工具在 public/js/figure.js。只算像素，瀏覽器和 Node 都能載入：PA.Goliath.maker(look).done()
 *   info[方向][姿勢] = { head, hat 頭飾放哪裡, hands [左, 右], grip 大劍握在哪裡, slit [細縫的兩端], palm 抓著隊友的手 }，wp[姿勢] = 大劍怎麼拿 { a 和準心差幾度（弧度）, p 往上翹多少, back 畫在身體底下 }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./figure.js'));
  else { root.PA = root.PA || {}; root.PA.Goliath = factory(root.PA.Figure); }
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  var K = G.kit, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, hash = K.hash, TAU = Math.PI * 2;
  var SCALE = 1.74, CELL = 80, LIFT = 22, RING = 29, SEAM = [9, 6, 7];
  /*
   * 姿勢（圖集的欄）：
   *   站著 4、走路 6（大劍拖在地上）　扛在肩上：站著 4、走路 6　舉劍 3、舉著 2　揮出 4　收劍 3　抓起隊友 3、擲出 2　低吼 3　受擊 2（從前面、從後面）　倒下 5
   */
  var POSE = { IDLE: 0, WALK: 4, SHOULDER: 10, SHOULDERWALK: 14, RAISE: 20, HOLD: 23, CLEAVE: 25, RECOVER: 29, HOIST: 32, TOSS: 35, ROAR: 37, HURT: 40, FALL: 42 }, POSES = 47;

  function colorsOf(look) {
    var coat = hex(look.coat || '#23242b'), edge = hex(look.accent || '#5e626f'), trim = hex(look.vestTrim || '#4b4e5a'), pack = hex(look.pack || '#2f313b'), cold = [150, 160, 184];
    var C = {
      iron: [mul(coat, 0.56), mul(coat, 0.94), mul(coat, 1.36), mix(trim, edge, 0.6)], plate: [mul(coat, 0.7), mul(coat, 1.2), mul(coat, 1.72), mix(edge, cold, 0.36)], dark: [mul(coat, 0.46), mul(coat, 0.8), mul(coat, 1.16), mul(pack, 1.5)],
      mail: [[15, 15, 19], [26, 26, 32], [40, 41, 49], [62, 64, 74]], boots: [[14, 14, 18], [28, 29, 35], [48, 50, 58], [84, 88, 100]], wrap: [[24, 17, 17], [40, 28, 27], [60, 43, 39], [84, 62, 54]],
      steel: [[52, 55, 66], [88, 93, 108], [138, 145, 163], [206, 213, 226]], blade: [[36, 38, 46], [62, 65, 77], [96, 101, 116], [150, 157, 175]]
    };
    C.ridge = fixed(mix(edge, cold, 0.55)); C.rim = fixed(mix(trim, edge, 0.7)); C.nick = fixed(mix(edge, cold, 0.2)); C.rivet = fixed(mix(edge, cold, 0.75)); C.seam = fixed(SEAM); C.slit = fixed([3, 3, 5]); C.edge = fixed([222, 228, 238]); C.fuller = fixed([44, 46, 56]); C.edge2 = fixed(mix(edge, cold, 0.7));
    C.hotEdge = fixed([255, 236, 190]); C.outline = [10, 10, 14];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 鐵的表面偶爾有一道淺淺的刀痕：照形狀上的位置決定，轉身、走路時不會跳來跳去
  function worn(C, pal, seed) { return function (a, n) { var q = typeof a === 'number' ? [a * 5, n[1] * 3] : [a[0] * 4.4, a[1] * 4.4]; return hash(Math.round(q[0]) + 5, Math.round(q[1]) + 9, seed) < 0.05 ? [C.nick, C.nick, C.nick, C.nick].map(function (c) { return c.slice(0, 3); }) : pal; }; }
  // 一塊方方的厚鐵板：中間平、邊緣一圈斜角。at(前後, 左右, 高) → 位置，A、B 是半長、半寬，H 是厚度
  function slab(E, C, at, A, B, H, mat, pid) {
    E.cloth(function (a, v) { var x = a * 2 - 1, y = v * 2 - 1, m = Math.max(Math.abs(x), Math.abs(y)), k = Math.pow(m, 7), c = Math.abs(x * y); return at(x * A * (1 - c * 0.1), y * B * (1 - c * 0.1), H * (1 - k)); }, Math.ceil(A * 4.4), Math.ceil(B * 4.4), function (a, v) {
      var x = Math.abs(a * 2 - 1), y = Math.abs(v * 2 - 1); if (hash(Math.round(a * A * 2.6), Math.round(v * B * 2.6), pid) < 0.035 && Math.max(x, y) < 0.7) return [C.nick, C.nick, C.nick, C.nick].map(function (c) { return c.slice(0, 3); }); return mat;
    }, pid);
    var i, n = Math.ceil(A * 3), q; for (i = 0; i <= n; i++) { q = (i / n * 2 - 1) * 0.86; E.dot(at(q * A, -B * 0.86, H * 0.62), C.rim, pid, 0.5); E.dot(at(q * A, B * 0.86, H * 0.62), C.rim, pid, 0.5); }
    n = Math.ceil(B * 3); for (i = 0; i <= n; i++) { q = (i / n * 2 - 1) * 0.86; E.dot(at(-A * 0.86, q * B, H * 0.62), C.ridge, pid, 0.5); E.dot(at(A * 0.86, q * B, H * 0.62), C.ridge, pid, 0.5); }
  }
  // 圓桶頭盔：平頂、頂上一道稜線、正面一條細縫
  function helm(E, C, H, o, info) {
    var ct = Math.cos(o.turn), st = Math.sin(o.turn), k = o.tilt || 0, i;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    E.ball(at(0, 0, -2), [5.2, 5, 3.6], C.iron, 40);                                                                  // 桶身
    E.cloth(function (a, v) { var an = a * TAU, r = v * 4.5; return at(Math.cos(an) * r - k * 0.6, Math.sin(an) * r, 2.6 - Math.pow(v, 7) * 1.6); }, 72, 14, C.plate, 41);      // 平頂
    for (i = 0; i < 40; i++) { var an = i / 40 * TAU; E.dot(at(Math.cos(an) * 4.4 - k * 0.6, Math.sin(an) * 4.4, 2), C.rim, 42, 0.8); }
    E.line(at(3.8 - k, 0, 2.8), at(-4.2, 0, 2.8), C.ridge, 42, 1.1);      // 頂上一道稜線
    E.tube(at(4 - k, -3, 0.4), at(4 - k, 3, 0.4), 1.5, 1.5, C.plate, 41);                                              // 面甲往前凸出來
    E.line(at(4.9 - k, -3.3, 1), at(4.9 - k, 3.3, 1), C.edge2, 43, 3.6); E.line(at(4.2 - k, -3, 1), at(4.2 - k, 3, 1), C.slit, 43, 4.4); E.line(at(3.6 - k, -2.8, 1), at(3.6 - k, 2.8, 1), C.slit, 43, 4.2);      // 細縫：裡面什麼也看不到
    E.dot(at(-2.6, -2.6, 2), C.rivet, 42, 1); E.dot(at(-2.6, 2.6, 2), C.rivet, 42, 1);
    info.slit = [at(4.6 - k, -2.8, 0), at(4.6 - k, 2.8, 0)]; info.head = at(0, 0, 3); info.hat = at(-0.6, 0, 3);
  }
  function arm(E, C, sh, el, ha, pid) {
    E.tube(sh, el, 3.4, 3, C.mail, pid); E.ball(el, [3.2, 3.2, 2.8], C.plate, pid + 1); E.tube(el, v3(el, ha, 0.84), 3, 2.9, worn(C, C.iron, pid), pid);
    E.tube(v3(el, ha, 0.5), v3(el, ha, 0.68), 3.4, 3.4, C.plate, pid + 1); E.ball(ha, [2.9, 2.9, 2.3], C.plate, pid + 2); E.dot([ha[0], ha[1], ha[2] + 2.2], C.rim, pid + 2, 0.6);
  }
  // 肩甲：又方又厚，兩層疊著，和頸甲之間只留一道縫
  function pauldron(E, C, up, s) {
    slab(E, C, function (f, r, u) { return up(f - 0.6, s * 11.4 + r, u - 1.6); }, 6.6, 3.6, 3.4, C.iron, 26 + s);            // 外面那一層：低一點
    slab(E, C, function (f, r, u) { return up(f - 0.4, s * 8 + r, u + 0.6); }, 7, 3.4, 3.6, C.plate, 30 + s);                 // 裡面那一層：高一點
    E.line(up(5.4, s * 11.3, 3), up(-6.4, s * 11.3, 3), C.seam, 34, 1.2);                                               // 兩層之間的縫
    E.dot(up(3.4, s * 8.6, 4.6), C.rivet, 34, 0.8); E.dot(up(-4.2, s * 8.6, 4.6), C.rivet, 34, 0.8);
  }

  // ---------------------------------------------------------------- 姿勢
  // 大劍拖在右後方：手在身側、劍尖碰著地
  function base() { return { lean: 0, twist: 0, low: 0, feet: [[2, 0], [-1.4, 0]], L: [[1, -12.4, 14], [4.4, -12, 9.6]], R: [[-1.4, 12.4, 14], [-3.6, 13, 9.4]], wp: { a: 2.66, p: -0.24, back: 1 }, head: [2.6, 0, 6.6], turn: 0, tilt: 0, br: 0, skirt: 0 }; }
  function shoulder(P) { P.R = [[2.6, 11.6, 13], [6.4, 9.2, 17]]; P.wp = { a: 2.9, p: 0.16 }; P.lean = 0.8; }
  // 走路：步子又大又沉，整個人左右晃
  function walk(P, w, amp) { var a = (w + 0.3) / 6 * TAU, sn = Math.sin(a), cs = Math.cos(a); P.feet = [[sn * 5.8 * amp, Math.max(0, cs) * 2], [-sn * 5.8 * amp, Math.max(0, -cs) * 2]]; P.lean += 1; P.twist = sn * 0.16; P.turn = -sn * 0.1; P.skirt = -sn; P.br = Math.abs(cs) * 0.4; P.low = Math.abs(sn) * 0.8; return [sn, cs]; }
  function poseOf(i) {
    var P = base(), w, a, q;
    if (i < POSE.WALK) { a = i / 4 * TAU; P.br = 0.5 + Math.sin(a) * 0.5; P.turn = [0, 0.05, 0.08, 0.03][i]; P.head[0] += Math.cos(a) * 0.3; P.L[1][1] -= Math.sin(a) * 0.3; }
    else if (i < POSE.SHOULDER) { q = walk(P, i - POSE.WALK, 1); P.L[1][0] += q[0] * 3; P.L[0][0] += q[0] * 1.2; P.R[1][0] -= q[0] * 1.2; P.wp.a = 2.66 - q[0] * 0.06; }
    else if (i < POSE.SHOULDERWALK) { shoulder(P); w = i - POSE.SHOULDER; a = w / 4 * TAU; P.br = 0.5 + Math.sin(a) * 0.7; P.turn = [0, -0.05, -0.08, -0.03][w]; P.R[1][2] += Math.sin(a) * 0.4; P.head[0] += 0.4; }
    else if (i < POSE.RAISE) { shoulder(P); q = walk(P, i - POSE.SHOULDERWALK, 1.15); P.L[1][0] += q[0] * 4; P.L[0][0] += q[0] * 1.6; P.R[1][0] -= q[0] * 0.8; P.wp.a = 2.9 - q[0] * 0.04; P.lean += 0.8; }
    else if (i < POSE.HOLD) {                               // 從地上把劍拖起來、舉到右後方高處
      w = i - POSE.RAISE; P.feet = [[-3.4, 0], [4.6, 0]]; P.twist = [0.24, 0.5, 0.66][w]; P.lean = [1.4, 0.2, -1][w]; P.low = [2.4, 1.4, 0.4][w]; P.R = [[[-2.4, 12.6, 13], [-3, 12.4, 11]], [[-4, 11.6, 16], [-3, 11.6, 17]], [[-5, 10.6, 18], [-4, 9.4, 22]]][w]; P.L = [[[4, -8.6, 13], [4.4, 6.4, 11]], [[3, -8, 15], [2.4, 6.6, 17]], [[2, -7.6, 17], [0.4, 5, 23]]][w]; P.wp = { a: [2.3, 2.05, 1.86][w], p: [-0.14, 0.2, 0.44][w] };
    } else if (i < POSE.CLEAVE) { w = i - POSE.HOLD; P.feet = [[-4 + w * 0.6, 0], [5 - w * 0.5, w * 0.8]]; P.twist = 0.74; P.lean = -1.4; P.low = 0.4 + w * 0.5; P.br = 1; P.R = [[-5.2, 10.2, 18], [-4.6, 8.6, 23]]; P.L = [[1.6, -7.4, 17], [-0.4, 4.2, 24]]; P.wp = { a: 1.82 + w * 0.05, p: 0.48 }; P.turn = -0.5; }
    else if (i < POSE.RECOVER) {                            // 整個人轉過去的一刀
      w = i - POSE.CLEAVE; P.feet = [[-4.6, 0], [6, 0]]; P.lean = [2, 4, 4.4, 3][w]; P.twist = [0.62, 0.24, -0.3, -0.7][w]; P.low = [0.6, 1.8, 2.4, 2.4][w]; P.turn = -P.twist * 0.6; P.R = [[[2, 11, 15], [7.4, 9.6, 14]], [[6, 8.4, 14], [12, 4.4, 12]], [[7, 5, 13], [12.4, -2.4, 11]], [[5.4, 1.4, 13], [8.4, -8.6, 11]]][w]; P.L = [[[5, -6.6, 15], [7, 5, 14]], [[6.4, -7, 14], [9.6, 0.4, 12]], [[5.4, -8.4, 13], [8.4, -6, 11]], [[1.4, -10.4, 13], [3.6, -11.4, 11]]][w]; P.wp = { a: [1.16, 0.42, -0.46, -1.2][w], p: 0 }; P.skirt = [1.6, 0.4, -1.6, -2.2][w];
    } else if (i < POSE.HOIST) {                            // 收劍：劍尖砸在左前方的地上，再拖回右後方
      w = i - POSE.RECOVER; P.lean = [3.4, 2.4, 1][w]; P.low = [3, 2, 0.8][w]; P.twist = [-0.6, -0.16, 0.2][w]; P.feet = [[-4, 0], [5.4 - w * 1.6, 0]]; P.R = [[[4.6, 2.4, 12], [7.4, -7.4, 8.4]], [[5.4, 8, 12], [10, 3.4, 9]], [[1, 12, 13], [2.4, 13, 9.4]]][w]; P.L = [[[1.2, -10.6, 13], [2.8, -11.2, 8.6]], [[4, -9.6, 13], [8, -4.6, 9]], [[2, -12, 14], [4.8, -11, 9.4]]][w]; P.wp = { a: [-1.36, -0.1, 1.42][w], p: [-0.2, -0.22, -0.24][w] };
    } else if (i < POSE.TOSS) { w = i - POSE.HOIST; P.lean = [3, 1, -1][w]; P.low = [3.4, 1.4, 0][w]; P.twist = [0.14, -0.1, -0.34][w]; P.feet = [[3.6, 0], [-3.4, 0]]; P.L = [[[6, -9.6, 12], [13, -6.4, 10]], [[4.4, -11, 16], [8.4, -8.6, 21]], [[-0.6, -11.6, 20], [0.4, -8.4, 28]]][w]; P.palm = 1; P.tilt = [0, 0.2, 0.5][w]; }
    else if (i < POSE.ROAR) { w = i - POSE.TOSS; P.lean = [4, 2.6][w]; P.low = [1.6, 1][w]; P.twist = [0.42, 0.3][w]; P.feet = [[-3.4, 0], [5, 0]]; P.L = [[[7, -9, 18], [14.4, -4.4, 20]], [[6, -9.6, 15], [12.6, -5.6, 14]]][w]; }
    else if (i < POSE.HURT) { w = i - POSE.ROAR; shoulder(P); P.lean = [2, -1.2, -0.8][w]; P.low = [2.6, 0, 0.4][w]; P.br = [0, 1.6, 1.1][w]; P.tilt = [-0.2, 0.9, 0.7][w]; P.feet = [[3.8, 0], [-3.8, 0]]; P.L = [[[2, -12, 14], [6, -9, 11]], [[0.6, -14, 15], [3, -17, 13]], [[1, -13.6, 14], [4, -16.4, 12]]][w]; P.wp = [{ a: 2.6, p: 0.1 }, { a: 2.9, p: 0.3 }, { a: 2.9, p: 0.22 }][w]; }
    else if (i < POSE.FALL) { w = i - POSE.HURT; P.lean = w ? 2.4 : -1.6; P.twist = w ? -0.2 : 0.2; P.turn = w ? 0.24 : -0.3; P.tilt = w ? -0.2 : 0.6; P.L[1] = w ? [6, -11.4, 9] : [2.6, -13.4, 11]; P.wp.a = w ? 2.5 : 2.74; }
    else { w = i - POSE.FALL; P.lean = [-1.4, 2.4][w]; P.low = [2, 9][w]; P.twist = [0.24, 0.1][w]; P.turn = [-0.3, -0.12][w]; P.tilt = [0.6, 0][w]; P.L = [[1, -12, 12], [[4, -14, 12], [7, -12, 4]][w]]; P.R = [[0, 12, 12], [[-1, 14, 10], [4, 13, 4]][w]]; P.wp = { a: [2.3, 1.3][w], p: [-0.24, 0][w] }; P.head = [[1.6, 0, 6.4], [3.4, 0, 5]][w]; }
    return P;
  }
  // more（V0.50）：再往身上加東西的函式 (E, C, up, P)，paragon.js 用來多畫幾道透光的縫
  function drawStand(E, C, pi, info) { drawBody(E, C, poseOf(pi), info); }
  function drawBody(E, C, P, info, more) {
    var low = P.low, T = [P.lean, 0, 18 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function mv(v) { return [v[0] + P.lean * 0.35, v[1], Math.max(3, v[2] - low * 0.6)]; }
    var hip = [P.lean * 0.35 - 0.6, 0, 11 - low * 0.55];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var q = P.feet[i]; E.tube([hip[0], s * 4, hip[2]], [q[0], s * 5, 4.4 + q[1]], 3.7, 3.2, C.mail, 2 + i); E.ball([q[0] + 0.6, s * 4.8, 6.4 + q[1]], [3, 3, 2.4], C.plate, 4 + i); E.tube([q[0] - 1.8, s * 5.1, 2.4 + q[1]], [q[0] + 4.4, s * 5.4, 2 + q[1]], 2.9, 2.5, C.boots, 4 + i); E.line([q[0] + 2.4, s * 3.4, 4.6 + q[1]], [q[0] + 2.4, s * 7.2, 4.4 + q[1]], C.rim, 5, 0.6); }
    E.tube(hip, up(0, 0, -3), 5.8, 6.4, C.dark, 7);
    for (i = 0; i < 6; i++) { var an = 0.9 + i * 0.9, c = Math.cos(an), n = Math.sin(an); E.tube([hip[0] + c * 4.6, hip[1] + n * 6, hip[2] + 1.4], [hip[0] + c * 7.6 - 0.4, hip[1] + n * 8.6 + P.skirt, hip[2] - 4], 3.2, 2.6, worn(C, C.iron, 31 + i), 8 + (i & 1)); }      // 腰間幾塊寬寬的甲片
    E.ball(up(0, 0, 0), [6.6 + P.br * 0.2, 9, 4.2 + P.br * 0.4], worn(C, C.iron, 1), 12);
    slab(E, C, function (f, r, u) { return up(f - 4.2, r, u + 0.4); }, 3.8, 6, 4 + P.br * 0.3, C.iron, 13);              // 背甲
    slab(E, C, function (f, r, u) { return up(f + 4.6, r, u - 0.6); }, 3.2, 6, 3.4, C.iron, 14);                         // 胸甲
    E.line(up(-7.4, 0, 4), up(-3, 0, 4.4), C.seam, 15, 1.6); E.line(up(5, 0, 3), up(7.2, 0, 2.6), C.seam, 15, 1.6);
    for (s = -1; s <= 1; s += 2) E.line(up(-7.4, s * 4.6, 4), up(-3, s * 4.6, 4.2), C.seam, 15, 1.4);
    for (i = 0; i < 16; i++) { var gn = i / 16 * TAU; E.tube(up(1 + Math.cos(gn) * 4.8, Math.sin(gn) * 5.2, 3), up(1 + Math.cos(gn) * 5.2, Math.sin(gn) * 5.6, 5), 1.5, 1.2, C.plate, 15); }      // 頸甲：一圈墊高的鐵
    for (i = 0; i < 26; i++) { gn = i / 26 * TAU; E.dot(up(1 + Math.cos(gn) * 6.5, Math.sin(gn) * 6.7, 4.4), C.seam, 15, 1.6); }
    info.hands = [mv(P.L[1]), mv(P.R[1])]; info.grip = info.hands[1]; if (P.palm) info.palm = info.hands[0];
    arm(E, C, up(0, -9.4, -1), mv(P.L[0]), info.hands[0], 16); arm(E, C, up(0, 9.4, -1), mv(P.R[0]), info.hands[1], 20);
    pauldron(E, C, up, -1); pauldron(E, C, up, 1);
    helm(E, C, up(P.head[0], P.head[1], P.head[2]), P, info);
    if (more) more(E, C, up, P);
    if (P.wp) info.wp = P.wp;
  }
  // 倒下的後三格：往前轟然倒地，大劍脫手摔在右手邊
  function drawFall(E, C, w, info) {
    var i, s, B = [3, 1.2, 0.6][w];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; E.tube([-4, s * 4, 5 + B], [-10.4, s * (4.8 + w * 0.4), 3.6], 3.7, 3, C.mail, 2 + i); E.tube([-10.4, s * (5 + w * 0.4), 3], [-13.6, s * (5.8 + w * 0.5), 2.6], 2.9, 2.5, C.boots, 4 + i); }
    for (i = 0; i < 5; i++) E.tube([-3, (i - 2) * 2.8, 6 + B], [-7.4, (i - 2) * 3.4, 4.6 + B * 0.4], 3, 2.4, worn(C, C.iron, 31 + i), 8 + (i & 1));
    E.tube([-3, 0, 5.4 + B], [3.6, 0, 6 + B], 6.4, 7.8, worn(C, C.iron, 1), 12); E.ball([-0.4, 0, 8.6 + B], [6.2, 6.6, 4.2], worn(C, C.plate, 2), 13); slab(E, C, function (f, r, u) { return [f - 2.6, r, u + 9.6 + B]; }, 4.6, 6, 3.6, C.iron, 13); E.line([-6.6, 0, 13 + B], [1, 0, 13.4 + B], C.seam, 14, 1);
    function up(f, r, u) { return [2.4 + f, r, 9.4 + B * 0.7 + u]; }
    info.hands = [[8.6 + w * 0.8, -13.4 - w * 0.4, 3], [9.4 + w * 0.6, 12.6 + w * 0.6, 3]]; info.grip = [5 + w * 0.6, 17 + w, 2];
    arm(E, C, [3.4, -9, 6 + B], [6, -13, 4.6], info.hands[0], 16); arm(E, C, [3.4, 9, 6 + B], [6.4, 12.6, 4.6], info.hands[1], 20);
    pauldron(E, C, up, -1); pauldron(E, C, up, 1);
    helm(E, C, [9.4 + w * 0.3, -0.2 * w, 6 + B], { turn: [-0.08, -0.16, -0.2][w], tilt: 0 }, info);
    info.slit = null; info.wp = { a: 0.14, p: 0 };
  }

  function maker(look) {
    var C = colorsOf(look || {});
    return G.maker({ cell: CELL, scale: SCALE, poses: POSES, lift: LIFT, ring: RING, line: C.outline, draw: function (E, i, info) { if (i >= POSE.FALL + 2) drawFall(E, C, i - POSE.FALL - 2, info); else drawStand(E, C, i, info); } });
  }
  /*
   * 大劍（單獨一層）：原點 = 右手握的地方，劍柄在後面 8、劍尖在前面 36（放大 1.74 倍；V0.47.1 加長，揮出去時劍尖到得了 80 px）。沒有裝飾的一大片黑鐵，兩側的刃磨亮，中間一道血槽，刃上幾個缺口。
   * ang 劍尖指的方向、p 往上翹多少
   */
  var LEN = 36, BUTT = 8, HALF = 3.5;
  function blade(look, ang, p) { return bladeOf(look, ang, p, { cell: 180, scale: SCALE, len: LEN, butt: BUTT, half: HALF }); }
  // B（V0.50）：{ cell 畫布多大, scale, len, butt, half 半個刃寬, cut 劍尖那一頭有多長插在地裡（不畫）, hot 刃燒紅到第幾階 0 ~ 2 }
  function bladeOf(look, ang, p, B) {
    var C = colorsOf(look || {}), LEN = B.len, BUTT = B.butt, HALF = B.half, cut = B.cut || 0, HOT = B.hot ? [[60, 14, 10], [110, 24, 16], [150, 36, 22], [226, 84, 34]] : null, HE = B.hot > 1 ? [[90, 18, 12], [178, 42, 26], [236, 88, 40], [255, 184, 104]] : [[70, 16, 12], [140, 30, 20], [205, 58, 32], [255, 136, 70]];
    return G.single(B.cell, B.scale, ang, C.outline, function (E) {
      var d = norm([1, 0, p]), O = [0, 0, 20], a = along(O, d, -BUTT), h = along(O, d, 1.6), sd = [0, 1, 0], i;
      E.tube(a, h, 1.3, 1.3, C.wrap, 5); for (i = 0; i < 4; i++) E.tube(along(a, d, 1.6 + i * 1.9), along(a, d, 2.2 + i * 1.9), 1.55, 1.55, C.dark, 6); E.ball(a, [2, 2, 1.8], C.steel, 7);
      E.tube(along(h, sd, -6), along(h, sd, 6), 1.4, 1.4, C.plate, 8); E.ball(along(h, sd, -6), [1.7, 1.7, 1.5], C.steel, 9); E.ball(along(h, sd, 6), [1.7, 1.7, 1.5], C.steel, 9);      // 護手
      E.cloth(function (u, v) {
        var x = 2.8 + u * (LEN - 2.8), s, w; if (cut && x > LEN - cut) return null; s = v * 2 - 1, w = HALF * (u < 0.1 ? 0.8 + u * 2 : (u > 0.88 ? 1 - (u - 0.88) / 0.12 * 0.9 : 1)); return along(along(along(O, d, x), sd, s * w), [0, 0, 1], 0.9 * (1 - Math.abs(s)));
      }, Math.round(96 * LEN / 36), 26, function (u, v) {
        var s = Math.abs(v * 2 - 1), k = Math.round(u * LEN / 0.9); if (s > 0.8 && hash(k >> 1, v > 0.5 ? 3 : 8, 2) < 0.1) return null;      // 缺口
        if (HOT && (s > 0.62 || u > 0.94)) return HE; if (HOT && s < 0.16 && u < 0.72) return HE; if (HOT && hash(k, Math.round(v * 5), 9) < 0.3) return HOT;
        if (s > 0.74 || u > 0.95) return C.steel; if (s < 0.16 && u < 0.72) return [C.fuller, C.fuller, C.fuller, C.fuller].map(function (c) { return c.slice(0, 3); }); return hash(k, Math.round(v * 5), 4) < 0.06 ? C.steel : C.blade;
      }, 10);
      E.line(along(along(O, d, 4), sd, -HALF * 0.94), along(along(O, d, LEN - 5 - cut), sd, -HALF * 0.94), B.hot ? C.hotEdge : C.edge, 11, 0.5);
    }, look, 'b' + [p, B.cell, B.scale, B.len, B.butt, B.half, cut, B.hot || 0].join());
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, champ 勇士歌利亞（扛在肩上）, raise 舉劍做到幾成 0 ~ 1, cleave 揮出做到幾成, recover 揮完幾秒, slow 收劍一共幾秒,
   *   hoist 抓著隊友幾秒, toss 擲出去幾秒, roar 低吼幾秒, hurt 0 從前面 / 1 從後面, fall 倒下幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, w;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.16 ? 0 : (s.fall < 0.42 ? 1 : (s.fall < 0.56 ? 2 : (s.fall < 0.7 ? 3 : 4))));
    if (has(s.cleave)) return POSE.CLEAVE + Math.max(0, Math.min(3, Math.floor(s.cleave * 4)));
    if (has(s.raise)) return s.raise < 0.16 ? POSE.RAISE : (s.raise < 0.34 ? POSE.RAISE + 1 : (s.raise < 0.56 ? POSE.RAISE + 2 : POSE.HOLD + ((t / 0.11) | 0) % 2));
    if (has(s.hoist)) return POSE.HOIST + (s.hoist < 0.08 ? 0 : (s.hoist < 0.2 ? 1 : 2));
    if (has(s.toss) && s.toss < 0.3) return POSE.TOSS + (s.toss < 0.12 ? 0 : 1);
    if (has(s.hurt)) return POSE.HURT + s.hurt;
    w = s.slow || 0.9; if (has(s.recover) && s.recover < w) return POSE.RECOVER + (s.recover < w * 0.45 ? 0 : (s.recover < w * 0.75 ? 1 : 2));
    if (has(s.roar) && s.roar < 0.7) return POSE.ROAR + (s.roar < 0.12 ? 0 : (s.roar < 0.5 ? 1 : 2));
    w = s.moving ? (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.14) | 0) % 6) : 0;
    if (s.champ) return s.moving ? POSE.SHOULDERWALK + w : POSE.SHOULDER + ((t / 0.3) | 0) % 4;
    return s.moving ? POSE.WALK + w : POSE.IDLE + ((t / 0.42) | 0) % 4;
  }
  var parts = { colorsOf: colorsOf, body: drawBody, fall: drawFall, bladeOf: bladeOf, base: base, shoulder: shoulder, walk: walk, poseOf: poseOf };      // V0.50：歌利亞勇士（paragon.js）用同一套甲
  return { parts: parts, maker: maker, build: function (look) { return maker(look).done(); }, blade: blade, pick: pick, CELL: CELL, SCALE: SCALE, SEAM: SEAM, LEN: LEN, BUTT: BUTT, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, DASH: POSE.WALK + 1, LIE: POSE.FALL + 4, DOWN: POSE.FALL + 3 };
});
