/*
 * PIXEL ARENA - 吸血鬼的角色圖（V0.37 重畫成 48×48，角色資料 look.head = 'slick' ＋ look.tall；角色「吸血鬼」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。設計和以前的小圖一樣：
 *   蒼白的皮膚、往後梳得服貼的黑色短髮（前額一個美人尖）、兩點暗紅的眼睛；暗紅內襯的黑色高領披風——領子豎在腦後、裡面是紅的，下襬像蝙蝠翅膀一樣一段一段凹進去。
 *   三把武器各有自己的拿法：利爪（兩手的長爪；「猩紅之爪」時整副變長、變成發亮的猩紅）、夜宴（右手一隻盛滿血的銀杯，杯口朝前潑出血流）、硬血長矛（矛太長，和身體分開畫，見 spear()）。
 * 畫法的工具在 public/js/figure.js。只算像素，瀏覽器和 Node 都能載入：PA.Vampire.maker(look).done()
 *   info[方向][姿勢] = { head, eyes [兩隻], hands [左, 右], claws [爪尖…], cup 杯口, tie 領口的紅寶石 }，wp[姿勢] = 長矛怎麼拿 { a 和準心差幾度（弧度）, p 往上翹多少 }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./figure.js'));
  else { root.PA = root.PA || {}; root.PA.Vampire = factory(root.PA.Figure); }
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  var K = G.kit, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, pal4 = G.pal4, TAU = Math.PI * 2;
  var CELL = 48, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   利爪：站著 6、走路 6、右爪 3、左爪 3、撲擊 3；S.xxx = 猩紅之爪的同一組（爪子又長又亮）
   *   夜宴：站著 4、走路 6、潑血 2（連射時輪流）、甩出血團 3　長矛：站著 4、走路 6、刺 4、橫掃 4
   *   發動技能 3（兩手交叉往外一張）、喝血 3（體液循環）、永恆血夜 4（張開披風）、開幕 5（按住、右砍、左砍、拉滿、交叉斬下）
   *   受擊 2（從前面、從後面）、倒下 5
   */
  var POSE = { IDLE: 0, WALK: 6, RIGHT: 12, LEFT: 15, LUNGE: 18, S: { IDLE: 21, WALK: 27, RIGHT: 33, LEFT: 36, LUNGE: 39 }, CUP: 42, CUPWALK: 46, POUR: 52, GLOB: 54, SPEAR: 57, SPEARWALK: 61, STAB: 67, SWEEP: 71, CAST: 75, DRINK: 78, NIGHT: 81, OPEN: 85, HURT: 90, FALL: 92 }, POSES = 97;

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#34313e'), lin = hex(look.lining || '#8e1322'), skin = hex(look.skin || '#f0ecf2'), hair = hex(look.hair || '#1c1a24'), boots = hex(look.boots || '#0f0e14');
    var C = {
      cape: [mul(coat, 0.4), mul(coat, 0.68), mul(coat, 1.02), mix(coat, [150, 146, 190], 0.34)], suit: [mul(coat, 0.32), mul(coat, 0.5), mul(coat, 0.74), mul(coat, 1.2)],
      lin: [mul(lin, 0.44), mul(lin, 0.72), mul(lin, 1.0), mul(lin, 1.36)], linD: [mul(lin, 0.32), mul(lin, 0.54), mul(lin, 0.8), mul(lin, 1.05)],
      skin: [mix(mul(skin, 0.6), [120, 96, 150], 0.3), mix(mul(skin, 0.82), [150, 130, 180], 0.22), skin, W.slice()], hair: [mul(hair, 0.5), mul(hair, 0.9), mul(hair, 1.5), mix(hair, [140, 144, 190], 0.5)],
      boots: pal4(boots, 0.7, 1.1, 1.9, 3), silver: [[84, 88, 108], [140, 146, 168], [204, 210, 226], W.slice()], shaft: [[58, 6, 18], [98, 10, 28], [142, 16, 38], [206, 48, 66]], shaftD: [[34, 6, 14], [54, 8, 18], [78, 10, 24], [120, 22, 38]], red: [[96, 8, 22], [168, 14, 36], [214, 26, 48], [255, 96, 104]]
    };
    C.cuff = fixed([222, 218, 232]); C.cuffD = fixed([150, 146, 170]); C.gem = fixed([255, 52, 70]); C.gemL = fixed([255, 196, 202]); C.eye = fixed([214, 22, 44]); C.eyeL = fixed([255, 92, 100]); C.brow = fixed([96, 74, 104]);
    C.hairD = fixed(mul(hair, 0.55)); C.hairL = fixed(mix(hair, [150, 154, 200], 0.42)); C.nail = fixed([232, 226, 214]); C.nailD = fixed([150, 138, 140]); C.tip = fixed([176, 14, 36]);
    C.scar = fixed([255, 42, 60]); C.scarL = fixed([255, 208, 214]); C.scarD = fixed([150, 6, 28]); C.blood = fixed([200, 18, 42]); C.bloodL = fixed([255, 110, 120]); C.bloodD = fixed([118, 8, 24]); C.shirt = fixed([232, 230, 240]); C.fang = fixed([255, 255, 255]); C.mouth = fixed([92, 8, 20]);
    C.ear = fixed(mix(mul(skin, 0.84), [160, 130, 180], 0.2)); C.earD = fixed(mix(mul(skin, 0.62), [120, 90, 150], 0.3)); C.cutD = fixed([52, 20, 32]); C.outline = [14, 11, 18];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 披風：從兩肩往後披。o = { len 拖多長, wide 張多開, sway 往旁邊甩, low 下襬離地多高, wave 皺褶的相位, open 兩片往前張（血夜、撲擊時像翅膀） }
  function cape(E, C, up, o) {
    var L = o.len, W = o.wide;
    E.cloth(function (a, v) {
      var u = a * 2 - 1, au = Math.abs(u); if (v > hem(u)) return null;
      var fold = Math.sin(u * Math.PI * 4 + Math.sin(o.wave) * 0.9) * (0.2 + v * 0.75), top = up(-1.6 + (1 - au) * -0.5 + au * au * (0.8 + o.open), u * 7.1, 1.5 - au * au * 1.4);
      var bk = -2.2 - L * v * (1 - 0.18 * au) + au * au * o.open * 6 * v, side = u * (W * v) + o.sway * v * v;
      return [top[0] + bk * v + (1 - v) * 0, top[1] + side + fold * 0.18, top[2] * (1 - v * 0.96) + o.low * v + fold * 0.9 + 0.6];
    }, 74, 44, function (a, v) {
      var u = Math.abs(a * 2 - 1);
      return v > hem(a * 2 - 1) - 1.25 / L || (u > 0.95 && v > 0.3) ? C.lin : C.cape;
    }, 9);
  }
  // 下襬的輪廓：四段往內凹的弧，兩段之間是尖的（蝙蝠翅膀）
  function hem(u) { var q = Math.abs(u) * 2, f = q - Math.floor(q); return 1 - 0.12 * u * u - 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, f)), 0.7); }
  // 豎起來的高領：圍著後腦，裡面是紅的、外緣一圈黑，前面兩個尖角
  function collar(E, C, H, turn, puff) {
    E.cloth(function (a, v) {
      var u = a * 2 - 1, an = Math.PI + u * 1.95 + turn, r = 3.5 + v * (2.5 + puff + Math.pow(Math.abs(u), 4) * 1.6);
      return [H[0] - 0.5 + Math.cos(an) * r * 1.02, H[1] + Math.sin(an) * r, H[2] - 3.4 + v * 4.4];
    }, 60, 12, function (a, v) { return v > 0.8 ? C.cape : (v > 0.4 ? C.lin : C.linD); }, 24);
  }
  // 頭：額頭很高、頭髮往後梳得服貼；turn 往旁邊轉、open 張嘴露出尖牙、back 往後仰
  function head(E, C, H, o, info) {
    var ct = Math.cos(o.turn), st = Math.sin(o.turn), i, s, bk = o.back || 0;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    var line = 0.5 - bk * 1.6;
    E.ball(H, [4.3, 3.6, 3.5], function (n, P) {
      var x = P[0] - H[0], y = P[1] - H[1], f = x * ct + y * st, r = -x * st + y * ct, a = Math.abs(r);
      return f > line + (a < 0.7 ? 1.25 : 0) - (a > 2.5 ? -0.9 : a * 0.12) ? C.skin : C.hair;
    }, 30);
    for (i = -2; i <= 2; i++) E.line(at(line - 0.2 - Math.abs(i) * 0.1, i * 1.05, 3.2 - Math.abs(i) * 0.5), at(-3.6 + Math.abs(i) * 0.35, i * 0.72, 1.6), i & 1 ? C.hairL : C.hairD, 30, 0.9);      // 一道一道往後梳的髮流
    E.tube(at(-3, 0, 0.4), at(-4.9, 0, -1), 2.2, 1.1, C.hair, 30);
    for (s = -1; s <= 1; s += 2) { E.line(at(0.2, s * 3.5, 0), at(-1, s * 4.5, 0.6), C.ear, 31, 1); E.dot(at(-1.8, s * 4.9, 0.8), C.earD, 31, 1); }      // 尖耳朵
    info.eyes = [at(3.1 - bk, -1.45, 1.2), at(3.1 - bk, 1.45, 1.2)];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; if (o.shut) E.line(at(3 - bk, s * 0.9, 1.2), at(3 - bk, s * 2.1, 1.2), C.brow, 32, 3); else { E.dot(info.eyes[i], C.eyeL, 32, 3); E.dot(at(3 - bk, s * 2.3, 1), C.eye, 32, 3); E.dot(at(2.2 - bk, s * 1.9, 1.6), C.brow, 32, 2.4); } }
    if (o.open) { E.line(at(4.1, -1, -0.6), at(4.1, 1, -0.6), C.mouth, 33, 3.4); E.dot(at(4.7, -0.9, -0.6), C.fang, 33, 3.6); E.dot(at(4.7, 0.9, -0.6), C.fang, 33, 3.6); }
    info.head = at(0, 0, 3);
  }
  // 手臂：黑禮服的袖子、白袖口、蒼白的手
  function arm(E, C, sh, el, ha, pid) {
    E.tube(sh, el, 1.9, 1.65, C.suit, pid); var w = v3(el, ha, 0.7); E.tube(el, w, 1.65, 1.4, C.suit, pid);
    E.tube(w, v3(el, ha, 0.84), 1.45, 1.4, [C.cuffD, C.cuffD, C.cuff, C.cuff], pid + 1); E.ball(ha, [1.55, 1.45, 1.2], C.skin, pid + 2);
  }
  // 一隻手的長爪：d 往哪個方向伸、spread 張多開、red = 猩紅之爪
  function claws(E, C, ha, d, spread, red, s, info) {
    d = norm(d); var sd = norm([-d[1], d[0], 0]), i, L, a, b, m;
    for (i = -1; i <= 1; i++) {
      var dr = norm(along(d, sd, i * spread)); L = (red ? 7.4 : 5) - Math.abs(i) * 0.9; a = along(along(ha, sd, i * 1.55), dr, 0.7); m = along(a, dr, L * 0.55); b = along(along(m, dr, L * 0.45), sd, -i * 0.45); b[2] -= 0.5;
      if (red) { E.line(along(a, sd, i * 0.6), along(m, sd, i * 0.5), C.scarD, 40, 1.4); E.line(a, m, C.scarL, 41, 2.2); E.line(m, b, C.scar, 41, 2.2); }
      else { E.line(a, m, C.nail, 41, 1.8); E.line(m, b, C.tip, 41, 1.8); }
      info.claws.push(b);
    }
    E.tube(ha, along(ha, norm([d[0], d[1] - s * 0.9, 0]), 1.7), 0.6, 0.4, C.skin, 42);      // 拇指
  }
  // 銀杯：從正上方看是一圈銀邊、裡面滿滿的血；tip 往前傾倒多少（0 端平、1 杯口朝前潑）
  function cup(E, C, ha, d, tip, k, info) {
    d = norm(d); var O = along(ha, d, 1.4 + tip * 1.8), i, a, r, sd = [-d[1], d[0], 0]; O = [O[0], O[1], O[2] + 1.6];
    if (tip > 0.2) E.tube(along(O, d, -4.6), along(O, d, -1.2), 0.65, 0.8, C.silver, 44); if (tip > 0.2) E.ball(along(O, d, -4.8), [1.1, 1.7, 1], C.silver, 44);      // 杯腳、杯座
    E.ball([O[0], O[1], O[2] - 0.8], [2.7, 2.7, 2], C.silver, 45);
    var c = along(O, d, tip * 1.1), sq = 1 - tip * 0.35;
    for (r = 0; r <= 2.8; r += 0.36) for (i = 0; i < 26; i++) { a = i / 26 * TAU; var P = along(along(c, d, Math.cos(a) * r * sq), sd, Math.sin(a) * r), q = r > 2.2 ? (Math.cos(a - 2.4) > 0.3 ? fixed([255, 255, 255]) : fixed([168, 176, 198])) : (r > 1.7 ? C.bloodD : C.blood); E.dot([P[0], P[1], O[2] + 1], q, 46, 2.4); }
    a = k * 1.57; E.dot([c[0] + Math.cos(a) * 0.8, c[1] + Math.sin(a) * 0.8, O[2] + 1.2], C.bloodL, 46, 2.8); E.dot([c[0] + Math.cos(a) * 0.8 - 0.8, c[1] + Math.sin(a) * 0.8, O[2] + 1.2], C.bloodL, 46, 2.8);
    if (tip > 0.6) for (i = 0; i < 6; i++) E.dot(along(along(c, d, 2.4 + i * 0.7), sd, Math.sin(i * 1.7 + k * 2) * 0.9), i & 1 ? C.blood : C.bloodL, 46, 2);      // 潑出去的血
    info.cup = along(c, d, 2.4);
  }

  // ---------------------------------------------------------------- 姿勢。手的寫法：[肘, 手, 爪子的方向, 張多開]
  function base() {
    return { lean: 0, twist: 0, low: 0, feet: [[1.2, 0], [-0.6, 0]], L: [[0.6, -8, 13], [4.4, -8.4, 10], [1, 0.15, 0], 0.2], R: [[0.6, 8, 13], [4.4, 8.4, 10], [1, -0.15, 0], 0.2], cape: { len: 10, wide: 3.6, sway: 0, low: 2.4, wave: 0, open: 0 },
      head: [1.2, 0, 6.6], turn: 0, back: 0, open: false, shut: false, puff: 0, cl: 1, red: false, cup: null, wp: null };
  }
  function legs(sn, cs) { return [[sn * 5, Math.max(0, cs) * 1.6], [-sn * 5, Math.max(0, -cs) * 1.6]]; }
  function idle(P, w, n) { var a = w / n * TAU; P.cape.wave = a; P.cape.sway = Math.sin(a) * 1.5; P.cape.len += Math.cos(a) * 0.9; P.head[0] += Math.cos(a) * 0.12; P.turn = [0, 0.05, 0.12, 0.06, -0.05, -0.08][w % 6]; return a; }
  function walk(P, w) {
    var a = (w + 0.3) / 6 * TAU, sn = Math.sin(a), cs = Math.cos(a); P.feet = legs(sn, cs); P.lean = 1; P.twist = sn * 0.12; P.turn = -sn * 0.06;
    P.cape = { len: 13.4 + Math.abs(cs) * 0.8, wide: 4.4, sway: -sn * 3, low: 3.6, wave: a, open: 0 }; return [sn, cs];
  }
  function poseOf(i) {
    var P = base(), w, a, q, red = i >= POSE.S.IDLE && i < POSE.CUP, o = red ? POSE.S : POSE; P.red = red;
    if (i < POSE.CUP) {
      if (i < o.WALK) { w = i - o.IDLE; a = idle(P, w, 6); P.L[1] = [4.4 + Math.sin(a) * 0.3, -8.4, 10]; P.R[1] = [4.4 - Math.sin(a) * 0.3, 8.4, 10]; P.L[3] = P.R[3] = 0.2 + (w === 2 || w === 3 ? 0.14 : 0); if (red) { P.lean = 0.8; P.L[1][0] += 1.6; P.R[1][0] += 1.6; P.L[3] = P.R[3] = 0.3; } }
      else if (i < o.RIGHT) { w = i - o.WALK; q = walk(P, w); P.L = [[0.2 + q[0] * 1.4, -8.2, 13], [4 + q[0] * 3.4, -8.6, 10.4], [1, 0.1, 0], 0.22]; P.R = [[0.2 - q[0] * 1.4, 8.2, 13], [4 - q[0] * 3.4, 8.6, 10.4], [1, -0.1, 0], 0.22]; }
      else if (i < o.LUNGE) {
        var right = i < o.LEFT, s = right ? 1 : -1; w = (i - o.RIGHT) % 3; P.feet = right ? [[-2.8, 0], [3.2, 0]] : [[3.2, 0], [-2.8, 0]]; P.lean = [-0.2, 2.4, 1.6][w]; P.twist = s * [0.4, -0.4, -0.5][w]; P.turn = -s * [0.3, -0.24, -0.3][w]; P.open = w === 1;
        q = [[[-2.4, s * 8.6, 15], [-0.6, s * 13, 16], [0.5, s * 1, 0], 0.36], [[4.4, s * 7.4, 15], [10.6, s * 3, 14], [1, -s * 0.5, 0], 0.4], [[4.6, s * 5, 14], [8.4, -s * 4.4, 12], [0.4, -s * 1, 0], 0.26]][w];
        var off = [[-1.6, -s * 8.2, 13], [0.8, -s * 9.6, 11], [1, s * 0.1, 0], 0.24]; if (right) { P.R = q; P.L = off; } else { P.L = q; P.R = off; }
        P.cape = { len: [10, 13.6, 12][w], wide: [4, 5.4, 4.6][w], sway: s * [-1.6, 3.6, 4.4][w], low: 4, wave: w * 1.4 + (right ? 0 : 2), open: 0 };
      } else {
        w = i - o.LUNGE; P.feet = [[-3.6, 0], [4, 0]]; P.lean = [-1.6, 4.2, 3][w]; P.low = [1.6, 0.6, 1.4][w]; P.open = w < 2;
        P.L = [[[-3, -8.6, 17], [-2, -12.6, 20], [0.7, -0.7, 0], 0.44], [[5, -7.4, 16], [10.4, -4, 14], [1, 0.3, 0], 0.44], [[5, -6.6, 14], [8.8, 0.6, 10], [0.7, 0.8, 0], 0.26]][w]; P.R = [[[-3, 8.6, 17], [-2, 12.6, 20], [0.7, 0.7, 0], 0.44], [[5, 7.4, 16], [10.4, 4, 14], [1, -0.3, 0], 0.44], [[5, 6.6, 14], [8.8, -0.6, 11.4], [0.7, -0.8, 0], 0.26]][w];
        P.cape = { len: [8.4, 14.4, 13][w], wide: [6.4, 9, 6][w], sway: 0, low: [6, 8, 4][w], wave: w * 1.2, open: [0.6, 0.4, 0][w] };
      }
    } else if (i < POSE.SPEAR) {
      P.cl = 0; P.cup = { d: [1, -0.1, 0], tip: 0, k: i };
      if (i < POSE.CUPWALK) { w = i - POSE.CUP; a = idle(P, w, 4); P.R = [[2, 7.8, 14], [8, 5.6, 15 + Math.sin(a) * 0.3], [1, 0, 0], 0]; P.L = [[-1.4, -7.8, 13], [2.8, -8.4, 10.4], [1, 0.2, 0], 0.14]; P.turn += 0.12; }
      else if (i < POSE.POUR) { w = i - POSE.CUPWALK; q = walk(P, w); P.R = [[2, 7.8, 14], [8 + q[1] * 0.3, 5.8, 15], [1, 0, 0], 0]; P.L = [[0.2 + q[0] * 1.4, -8, 13], [3.4 + q[0] * 3, -8.4, 10.4], [1, 0.1, 0], 0.16]; }
      else if (i < POSE.GLOB) { w = i - POSE.POUR; P.lean = 1.8 - w * 0.5; P.twist = -0.22; P.R = [[4.4, 6, 15], [9.4 - w * 0.5, 2.6, 15], [1, 0, 0], 0]; P.cup = { d: [1, -0.04, 0], tip: 1, k: w }; P.L = [[-1.6, -8, 14], [-1, -10.6, 14], [0.8, -0.5, 0], 0.3]; P.cape = { len: 11.4 + w, wide: 4.6, sway: w ? 1 : -1, low: 3.4, wave: w * 2, open: 0 }; }
      else { w = i - POSE.GLOB; P.lean = [-1.4, 3.2, 2.4][w]; P.feet = [[3, 0], [-3.4, 0]]; P.twist = [0.5, -0.4, -0.5][w]; P.R = [[[-1.6, 8.4, 16], [-3, 11.6, 17], [0, 1, 0], 0], [[5, 6.4, 16], [11, 2.4, 16], [1, 0, 0], 0], [[4.6, 5, 14], [9.4, -3.4, 13], [0.6, -1, 0], 0]][w]; P.cup = { d: [[-0.2, 1, 0], [1, 0, 0], [0.8, -0.8, 0]][w], tip: [0, 1, 0.5][w], k: w }; P.L = [[1, -8, 14], [4, -8, 14], [1, 0.2, 0], 0.3]; P.cape = { len: [10, 14, 12.6][w], wide: 5, sway: [-2, 3.4, 4][w], low: 4, wave: w, open: 0 }; }
    } else if (i < POSE.CAST) {
      P.cl = 0; P.R = [[-1.6, 8.4, 14], [2, 7.4, 13], [1, 0, 0], 0]; P.L = [[3, -6.6, 14], [8.4, 2.6, 13.4], [1, 0, 0], 0]; P.wp = { a: -0.42, p: 0.5, g2: 7.2 };
      if (i < POSE.SPEARWALK) { w = i - POSE.SPEAR; a = idle(P, w, 4); P.R[1][0] += Math.sin(a) * 0.3; }
      else if (i < POSE.STAB) { w = i - POSE.SPEARWALK; q = walk(P, w); P.R[1][0] += q[0] * 0.8; P.L[1][0] += q[0] * 0.8; P.wp.a = -0.42 + q[0] * 0.05; }
      else if (i < POSE.SWEEP) { w = i - POSE.STAB; P.feet = [[3.8, 0], [-3.8, 0]]; P.lean = [-1.4, 3.4, 3.8, 1.4][w]; P.twist = [0.4, -0.3, -0.34, -0.1][w]; P.R[1] = [[-3.4, 5, 13], [6.6, 3, 13], [7.6, 3, 13], [3, 4, 13]][w]; P.R[0] = [[-5, 7.4, 14], [2, 6.8, 14], [2.6, 6.8, 14], [-0.6, 7, 14]][w]; P.L[1] = [[3.4, 1.4, 13.4], [11, 1.2, 13.4], [11.6, 1, 13.4], [8, 1.4, 13.4]][w]; P.wp = { a: 0, p: 0, g2: [6.6, 4.6, 4.2, 5.4][w] }; P.open = w === 1 || w === 2; P.cape = { len: [9.4, 14.6, 14, 12][w], wide: 5, sway: [-1, 1, 1.4, 0][w], low: 4, wave: w * 1.3, open: 0 }; }
      else { w = i - POSE.SWEEP; P.feet = [[-3, 0], [3.8, 0]]; P.lean = [0, 2.4, 2.4, 1.8][w]; P.twist = [0.6, 0.2, -0.3, -0.56][w]; P.R[1] = [[1, 7.4, 14], [6, 5.4, 14], [7.6, 0.4, 14], [5, -4.4, 13]][w]; P.R[0] = [[-2.4, 8.4, 15], [1.6, 7.6, 15], [3, 5.4, 15], [3, 2, 14]][w]; P.L[1] = [[0.6, 1.4, 13.4], [3.4, 0.4, 13.4], [4, -4.6, 13.4], [0.6, -8, 13]][w]; P.L[0] = [[2, -5, 14], [1.4, -6.4, 14], [0.4, -7.6, 14], [-1.4, -8, 13]][w]; P.wp = { a: [1.05, 0.5, -0.35, -1.05][w], p: 0, g2: 0 }; P.open = w === 1 || w === 2; P.cape = { len: 13, wide: [4.4, 5.6, 6.4, 6][w], sway: [-3, -1, 3.4, 5][w], low: 4.4, wave: w * 1.2, open: 0 }; }
    } else if (i < POSE.DRINK) {
      w = i - POSE.CAST; P.lean = [0.6, 1.6, 0.8][w]; P.back = [0, 0.8, 0.5][w]; P.open = w > 0; P.puff = [0, 0.8, 0.4][w];
      P.L = [[[2.6, -6.4, 15], [6.6, 1.4, 16], [0.6, 1, 0], 0.3], [[1.4, -8.6, 16], [6.4, -11.4, 17], [0.9, -0.5, 0], 0.5], [[1, -8.6, 15], [5.4, -10.6, 14], [1, -0.2, 0], 0.4]][w]; P.R = [[[2.6, 6.4, 15], [6.6, -1.4, 17], [0.6, -1, 0], 0.3], [[1.4, 8.6, 16], [6.4, 11.4, 17], [0.9, 0.5, 0], 0.5], [[1, 8.6, 15], [5.4, 10.6, 14], [1, 0.2, 0], 0.4]][w];
      P.cape = { len: [8, 13, 12][w], wide: [2.6, 9, 6.6][w], sway: 0, low: [2, 7, 4][w], wave: w * 1.5, open: [0, 0.5, 0.2][w] };
    } else if (i < POSE.NIGHT) {
      w = i - POSE.DRINK; P.back = [0.3, 1, 0.8][w]; P.shut = w > 0; P.lean = [0.4, -0.8, -0.6][w]; P.R = [[3.4, 6.4, 16], [6.4, 1, 20], [-0.2, -1, 0], 0.2]; P.L = [[1, -8, 14], [4.4, -3.4, 14], [0.3, 1, 0], 0.24]; P.cape = { len: 9.4 + w, wide: 4 + w * 0.8, sway: 0, low: 3, wave: w * 1.6, open: 0 }; P.puff = 0.3;
    } else if (i < POSE.OPEN) {
      w = i - POSE.NIGHT; a = w / 4 * TAU; q = Math.sin(a); P.back = 0.9; P.open = true; P.puff = 1 + q * 0.2; P.L = [[0.6, -8.8, 17], [4 + q * 0.5, -13.4, 19 + q * 0.6], [0.7, -0.7, 0], 0.5]; P.R = [[0.6, 8.8, 17], [4 + q * 0.5, 13.4, 19 - q * 0.6], [0.7, 0.7, 0], 0.5]; P.cape = { len: 13 + q, wide: 11, sway: Math.cos(a) * 1.4, low: 9 + q, wave: a, open: 0.75 };
    } else if (i < POSE.HURT) {
      w = i - POSE.OPEN; P.red = true; P.low = 3.4; P.lean = [2.4, 3.4, 3.4, 0.2, 4][w]; P.feet = [[4.4, 0], [-4.6, 0]]; P.open = w > 0; P.twist = [0, -0.5, 0.5, 0, 0][w];
      P.L = [[[3, -7.4, 14], [8.4, -4.4, 8], [1, 0.4, 0], 0.3], [[-1, -8, 15], [1, -11.6, 15], [0.7, -0.6, 0], 0.4], [[5, -6, 14], [10, 2, 9], [0.5, 1, 0], 0.4], [[-3, -8.8, 18], [-3.4, -13.4, 22], [0.4, -1, 0], 0.5], [[5.4, -6.2, 13], [10.4, 3, 8], [0.5, 1, 0], 0.34]][w];
      P.R = [[[3, 7.4, 14], [8.4, 4.4, 8], [1, -0.4, 0], 0.3], [[5, 6, 14], [10, -2, 9], [0.5, -1, 0], 0.4], [[-1, 8, 15], [1, 11.6, 15], [0.7, 0.6, 0], 0.4], [[-3, 8.8, 18], [-3.4, 13.4, 22], [0.4, 1, 0], 0.5], [[5.4, 6.2, 13], [10.4, -3, 9.4], [0.5, -1, 0], 0.34]][w];
      P.cape = { len: [12, 13, 13, 10, 14.6][w], wide: [5, 5.4, 5.4, 9.4, 6][w], sway: [0, 3, -3, 0, 0][w], low: [3, 4, 4, 8, 5][w], wave: w, open: [0, 0, 0, 0.6, 0][w] };
    } else if (i < POSE.FALL) {
      w = i - POSE.HURT; P.shut = true; P.lean = w ? 3.4 : -2.8; P.twist = w ? -0.36 : 0.4; P.turn = w ? 0.3 : -0.4; P.back = w ? 0 : 0.8; P.feet = w ? [[3, 0], [-4, 1]] : [[4, 1], [-3, 0]]; P.L = w ? [[2, -8, 13], [7.6, -7.4, 9], [1, 0, 0], 0.4] : [[-0.6, -8.6, 16], [5.4, -12.4, 17], [1, -0.4, 0], 0.5]; P.R = w ? [[1, 8.4, 13], [5.4, 10.4, 9], [1, 0.3, 0], 0.4] : [[0.4, 8.6, 16], [7, 10.8, 17], [1, 0.3, 0], 0.5]; P.cape = { len: w ? 13 : 7.4, wide: 6, sway: w ? 2.6 : -2.6, low: w ? 7 : 3, wave: w * 2, open: w ? 0 : 0.4 }; P.head = [w ? 2.6 : -0.4, w ? 0.6 : -0.6, 6.4];
    } else { w = i - POSE.FALL; P.shut = w > 0; P.open = w === 0; P.lean = [-2.8, -1.6][w]; P.low = [0.6, 6][w]; P.twist = [0.36, 0.2][w]; P.turn = [-0.4, -0.6][w]; P.back = 0.9; P.L = [[[-0.6, -8.6, 16], [4.4, -13, 18], [0.8, -0.6, 0], 0.5], [[0, -8.4, 12], [3.4, -12, 8], [0.8, -0.6, 0], 0.4]][w]; P.R = [[[2.4, 7.4, 16], [5.4, 2.4, 17], [0.2, -1, 0], 0.4], [[3, 7, 12], [5.6, 3, 13], [0.2, -1, 0], 0.3]][w]; P.feet = [[[4, 1], [-3, 0]], [[3, 0], [2, 0]]][w]; P.cape = { len: [8, 11][w], wide: [6, 8.4][w], sway: -1.6, low: 2.4, wave: w * 1.6, open: 0.3 }; P.head = [[-0.4, -0.5, 6.4], [-0.8, -0.8, 6]][w]; }
    return P;
  }
  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.8 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function mv(v) { return [v[0] + P.lean * 0.4, v[1], Math.max(2, v[2] - low * 0.7)]; }
    var hip = [P.lean * 0.4 - 0.4, 0, 9 - low * 0.5];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var q = P.feet[i]; E.tube([hip[0], s * 2, hip[2]], [q[0], s * 2.5, 3 + q[1]], 1.9, 1.5, C.suit, 2 + i); E.tube([q[0] - 0.6, s * 2.6, 1.6 + q[1]], [q[0] + 2.8, s * 2.8, 1.3 + q[1]], 1.5, 1.1, C.boots, 4 + i); }
    E.tube(hip, up(0, 0, -1.6), 3.2, 3.6, C.suit, 7);
    cape(E, C, up, P.cape);
    E.ball(up(0.2, 0, 0), [3.5, 5, 2.9], C.suit, 8);
    for (i = -1; i <= 1; i += 2) E.ball(up(-0.9, i * 4.7, 0.3), [3.3, 3, 2.4], C.cape, 10);      // 披在肩上的披肩
    E.line(up(3.3, -0.5, 1.6), up(2.4, -0.4, 2.4), C.shirt, 12, 0.6); E.line(up(3.3, 0.5, 1.6), up(2.4, 0.4, 2.4), C.shirt, 12, 0.6); info.tie = up(4, 0, 2); E.dot(info.tie, C.gem, 13, 1.4);
    info.claws = []; info.hands = [mv(P.L[1]), mv(P.R[1])];
    arm(E, C, up(0.4, -4.9, -0.2), mv(P.L[0]), info.hands[0], 14); arm(E, C, up(0.4, 4.9, -0.2), mv(P.R[0]), info.hands[1], 18);
    if (P.cl) { claws(E, C, info.hands[0], P.L[2], P.L[3], P.red, -1, info); claws(E, C, info.hands[1], P.R[2], P.R[3], P.red, 1, info); }
    else if (P.cup) { cup(E, C, info.hands[1], P.cup.d, P.cup.tip, P.cup.k, info); if (P.L[3]) claws(E, C, info.hands[0], P.L[2], P.L[3] * 0.8, false, -1, { claws: [] }); }
    var H = up(P.head[0], P.head[1], P.head[2]); collar(E, C, H, P.turn * 0.4 + P.twist * 0.6, P.puff); head(E, C, H, P, info);
    if (P.wp) info.wp = P.wp;
  }
  // 倒下的後三格：仰面倒在攤開的披風上（頭在後面），一格比一格攤得更開
  function drawFall(E, C, w, info) {
    var i, s, B = [2.4, 1, 0.4][w], sp = [0.9, 1, 1.06][w];
    E.cloth(function (a, v) {
      var u = a * 2 - 1, an = u * 2.5 + Math.PI, r = (4 + v * 9.6 * sp) * (1 - 0.13 * Math.abs(Math.cos(an * 4.5)) * v); return [-0.6 + Math.cos(an) * r * 1.02, Math.sin(an) * r * 0.98, 1.2 + (1 - v) * 1.6 + Math.sin(an * 9 + w) * 0.7 * v];
    }, 110, 30, function (a, v) { return v > 0.9 ? C.cape : (v > 0.34 ? C.lin : C.linD); }, 6);
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; E.tube([3, s * 2, 3 + B], [8.6, s * (2.6 + w * 0.4), 2.6 + (w ? 0 : 1.6)], 2, 1.6, C.suit, 2 + i); E.tube([9, s * (2.8 + w * 0.4), 2.6], [13.4, s * (3.4 + w * 0.7), 2.2], 1.5, 1.3, C.boots, 4 + i); }
    E.tube([3.4, 0, 3 + B], [-3.4, 0, 3.6 + B], 3.4, 4.3, C.suit, 8); E.line([-2.8, 0, 8 + B], [1.6, 0, 7 + B], C.shirt, 12, 0.4); E.dot([-3.6, 0, 8.4 + B], C.gem, 13, 1);
    info.claws = []; info.hands = [[1 + w * 0.5, -10.4 - w * 0.7, 2.4], [-0.6 - w, 10.8 + w * 0.6, 2.4]];
    arm(E, C, [-3.4, -4.4, 3.4 + B], [-2.4, -8.4, 3.4], info.hands[0], 14); arm(E, C, [-3.4, 4.4, 3.4 + B], [-4, 8.6, 3.4], info.hands[1], 18);
    claws(E, C, info.hands[0], [0.8, -0.8, 0], 0.4, false, -1, info); claws(E, C, info.hands[1], [0.4, 1, 0], 0.4, false, 1, info);
    head(E, C, [-8.4 - w * 0.3, 0.3 * w, 4 + B], { turn: [0.1, 0.24, 0.3][w], shut: true, back: 0.6 }, info);
  }

  function maker(look) {
    var C = colorsOf(look || {});
    return G.maker({ cell: CELL, poses: POSES, lift: LIFT, ring: RING, line: C.outline, draw: function (E, i, info) { if (i >= POSE.FALL + 2) drawFall(E, C, i - POSE.FALL - 2, info); else drawStand(E, C, i, info); } });
  }
  // 硬血長矛（單獨一層）：原點 = 右手握的地方。ang 矛尖指的方向、p 往上翹多少（翹起來的時候從上面看比較短）
  var LEN = 26, BUTT = 13;
  function spear(look, ang, p) {
    var C = colorsOf(look || {});
    return G.single(96, 1, ang, C.outline, function (E) {
      var d = norm([1, 0, p]), a = [-BUTT * d[0], 0, -BUTT * d[2] + 14], b = [LEN * d[0], 0, LEN * d[2] + 14], sd = [0, 1, 0], i, n = v3(a, b, 0.8);
      E.tube(a, n, 1.15, 1.25, function (t) { var q = (t * 11) % 1; return q < 0.24 ? C.shaftD : C.shaft; }, 5);                                             // 矛身：凝固的血一節一節
      for (i = 0; i < 6; i++) E.dot(along(v3(a, n, 0.1 + i * 0.16), sd, i & 1 ? 1.5 : -1.5), C.scarD, 6, 0.6);                                            // 結塊的血痂
      E.tube(along(n, sd, -2.7), along(n, sd, 2.7), 0.7, 0.7, C.red, 7); E.tube(along(n, sd, -2.7), along(along(n, sd, -4), d, 2.6), 0.7, 0.2, C.red, 7); E.tube(along(n, sd, 2.7), along(along(n, sd, 4), d, 2.6), 0.7, 0.2, C.red, 7);      // 兩側的倒刺
      E.tube(n, v3(n, b, 0.45), 1.5, 2.1, C.red, 8); E.tube(v3(n, b, 0.45), b, 2.1, 0.2, C.red, 8); E.line(v3(n, b, 0.05), v3(n, b, 0.92), C.scarL, 9, 2.4); E.dot(b, C.scarL, 9, 1);
    }, look, 's' + p);
  }

  /*
   * 照狀態挑姿勢。s = { hold 'claws' | 'cup' | 'spear', red 猩紅之爪, t 時間（秒）, moving, phase 走路的進度（幾步）, swing { step 第幾下, k 做到幾成 0 ~ 1 }, pour 剛潑出一發幾秒, glob 甩出血團幾秒,
   *   cast 發動技能幾秒, drink 體液循環幾秒, night 永恆血夜, open { k: 'hold' | 'right' | 'left' | 'wind' | 'fin' }, hurt 0 從前面 / 1 從後面, fall 倒下幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, has = function (v) { return v !== undefined && v !== null; }, o = s.red ? POSE.S : POSE, w;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.24 ? 1 : (s.fall < 0.36 ? 2 : (s.fall < 0.5 ? 3 : 4))));
    if (has(s.hurt)) return POSE.HURT + s.hurt;
    if (s.open) return POSE.OPEN + ['hold', 'right', 'left', 'wind', 'fin'].indexOf(s.open.k);
    if (s.night) return POSE.NIGHT + ((t / 0.13) | 0) % 4;
    if (s.swing) {
      w = s.swing.k;
      if (s.hold === 'spear') return s.swing.step % 3 === 2 ? POSE.SWEEP + (w < 0.44 ? 0 : (w < 0.56 ? 1 : (w < 0.7 ? 2 : 3))) : POSE.STAB + (w < 0.44 ? 0 : (w < 0.6 ? 1 : (w < 0.8 ? 2 : 3)));
      return (s.swing.step % 4 === 3 ? o.LUNGE : (s.swing.step & 1 ? o.LEFT : o.RIGHT)) + (w < 0.28 ? 0 : (w < 0.62 ? 1 : 2));
    }
    if (has(s.glob) && s.glob < 0.34) return POSE.GLOB + (s.glob < 0.06 ? 0 : (s.glob < 0.2 ? 1 : 2));
    if (has(s.cast) && s.cast < 0.4) return POSE.CAST + (s.cast < 0.08 ? 0 : (s.cast < 0.26 ? 1 : 2));
    if (has(s.drink) && s.drink < 0.5) return POSE.DRINK + (s.drink < 0.1 ? 0 : (s.drink < 0.3 ? 1 : 2));
    if (s.hold === 'cup' && has(s.pour) && s.pour < 0.17) return POSE.POUR + (((t / 0.09) | 0) & 1);
    w = s.moving ? (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.09) | 0) % 6) : 0;
    if (s.hold === 'cup') return s.moving ? POSE.CUPWALK + w : POSE.CUP + ((t / 0.26) | 0) % 4;
    if (s.hold === 'spear') return s.moving ? POSE.SPEARWALK + w : POSE.SPEAR + ((t / 0.26) | 0) % 4;
    return s.moving ? o.WALK + w : o.IDLE + ((t / 0.2) | 0) % 6;
  }
  return { maker: maker, build: function (look) { return maker(look).done(); }, spear: spear, pick: pick, CELL: CELL, AX: 24, AY: 24, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, DASH: POSE.WALK + 1, LIE: POSE.FALL + 4, DOWN: POSE.FALL + 3 };
});
