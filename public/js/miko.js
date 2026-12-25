/*
 * PIXEL ARENA - 巫女的角色圖（V0.27，角色資料 look.head = 'miko' ＋ look.tall；角色「巫女」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是原創的：
 *   和魂：白色小袖、寬大的袖子鑲著緋紅的滾邊，緋紅袴；黑長髮在背後用紅白紙繩束成一把；右手是一支御幣（木桿、兩串白色紙垂），腳邊飄著幾張符紙。
 *   荒魂：衣襬轉為黑紅、雙眼發紅、紙垂燒了起來、腳邊的符紙焦黑捲邊，背後多了一把收在鞘裡的長刀（三千大世界的最後一斬才拔出來）。
 * 做法和 public/js/yulefiend.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 每一格都是重新擺、重新畫的（袖子、紙垂、頭髮、符紙、袴的裙褶每一格位置都不一樣），不是把同一張圖平移或縮放。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Miko.build(look) 回傳（格式和 PA.Tall.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { head, eyes [兩隻], tip 御幣的尾端, shide [紙垂的尾端 ×2], hand 右手, blade [刀鍔, 刀尖]（拔出來的那幾格才有）, tie 紙繩 } }
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Miko = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, hash = K.hash;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var UP = 0, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）。和魂在前、荒魂在後，同名的姿勢相差 A（A.xxx）：
   *   站著 6　走路 6　由右往左 3　由左往右 3　第三下甩出紙垂 3
   *   和魂才有：甩出符咒 3、神樂 8（繞著圈跳）、清淨事祓 5（詠唱 3、揮下 2）　切換 4（轉身，衣襬從一種顏色翻成另一種；切回和魂時倒著播）
   *   荒魂才有：森羅炎象 3、無我 4（左右左右）、三千大世界 17（展開 2、合掌蓄力 4、第一斬 3、第二斬 3、握刀 1、拔刀 2、收刀 2）
   *   倒下：和魂 4、荒魂 4
   */
  var POSE = { IDLE: 0, WALK: 6, LEFT: 12, RIGHT: 15, FAN: 18, CAST: 21, DANCE: 24, HARAE: 32, TURN: 37,
    A: { IDLE: 41, WALK: 47, LEFT: 53, RIGHT: 56, FAN: 59, HOMURA: 62, MUGA: 65, SET: 69, HOLD: 71, SWEEP: 75, PRESS: 78, GRIP: 81, DRAW: 82, REST: 84 }, FALL: 86, FALL2: 90 }, POSES = 94;

  function pal4(c, a, b, d, e) { return [mul(c, a), mul(c, b), mul(c, d), mul(c, e)]; }
  function colorsOf(look) {
    var W = [255, 255, 255], skin = hex(look.skin || '#f3d9c4'), hair = hex(look.hair || '#1d1a24'), coat = hex(look.coat || '#f7f2ea'), fold = hex(look.lining || '#cfc6bd'), red = hex(look.pants || '#c8202f'),
      tabi = hex(look.boots || '#efe6da'), cord = hex(look.accent || '#d8152b'), gold = hex(look.trim || '#f3d68a'), sheath = hex(look.sheath || '#241a20'), glow = hex(look.glow || '#ff3a2e');
    var C = {
      skin: pal4(skin, 0.6, 0.8, 0.98, 1.06), hair: [mul(hair, 0.55), mul(hair, 0.95), mul(hair, 1.5), mix(hair, [150, 150, 200], 0.42)],
      coat: [mul(fold, 0.62), mul(fold, 0.92), coat, W.slice()], red: pal4(red, 0.42, 0.66, 0.98, 1.26), redD: pal4(red, 0.3, 0.46, 0.7, 0.88),
      black: [[14, 9, 13], [28, 17, 23], [46, 26, 33], [82, 40, 46]], tabi: pal4(tabi, 0.6, 0.8, 1, 1.05), wood: [[86, 56, 36], [128, 86, 54], [178, 128, 82], [214, 170, 118]],
      sheath: [mul(sheath, 0.6), mul(sheath, 1), [96, 40, 48], [170, 74, 78]], steel: [[120, 128, 146], [178, 186, 204], [232, 238, 248], [255, 255, 255]]
    };
    C.trim = fixed(red.slice()); C.trimD = fixed([52, 14, 20]); C.cordR = fixed(cord.slice()); C.cordW = fixed([255, 250, 244]); C.gold = fixed(gold.slice()); C.goldD = fixed(mul(gold, 0.66));
    C.eye = fixed([52, 38, 44]); C.eyeA = fixed(glow.slice()); C.eyeAL = fixed([255, 206, 178]); C.lip = fixed([206, 74, 78]);
    C.paper = fixed([255, 253, 246]); C.paperD = fixed([206, 200, 196]); C.seal = fixed(mul(cord, 0.95)); C.burn = [fixed([255, 238, 170]), fixed([255, 158, 48]), fixed([232, 66, 26]), fixed([96, 22, 22])]; C.char = fixed([58, 34, 34]); C.charD = fixed([30, 18, 22]);
    C.fold = fixed([150, 140, 150]); C.edge = fixed([255, 255, 255]); C.edgeD = fixed([188, 200, 222]);
    C.outline = [16, 10, 16];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 紙垂：從桿子的尾端垂下兩串，四折的閃電形。d 往哪個方向甩、w 擺動、fire = 荒魂（燒起來，越外面越紅，尾端焦黑）
  function shide(F, C, tip, d, w, fire, k, info) {
    d = norm(d); var sd = norm([-d[1], d[0], 0]), s, i; info.shide = [];
    for (s = -1; s <= 1; s += 2) {
      var P = along(tip, sd, s * 1.5);
      for (i = 0; i < 4; i++) {                                                   // 四片方形的紙，一片接一片錯開
        var O = along(along(P, d, 1.05), sd, s * (i & 1 ? -0.85 : 0.95) + w * (0.18 + i * 0.2)); O[2] -= 0.4;
        var c = fire ? C.burn[Math.min(3, i + ((k + (s > 0 ? 1 : 0)) % 3 === 2 ? 1 : 0))] : ((i + (s > 0 ? 1 : 0)) & 1 ? C.paperD : C.paper), p, q;
        for (p = -1.1; p <= 1.1; p += 0.44) for (q = -0.85; q <= 0.85; q += 0.42) F.dot(along(along(O, d, p), sd, q), !fire && p > 0.8 ? C.fold : c, 60, 1.6);
        P = along(O, d, 1.05);
      }
      info.shide.push(P);
      if (fire) { F.dot(along(along(P, d, 1 + (k + s + 3) % 3 * 0.6), sd, s * 0.8), C.burn[(k + (s > 0 ? 1 : 0)) % 2], 61, 3); F.dot(along(along(P, d, -3), sd, s * 2.2), C.burn[1 + k % 2], 61, 2.6); }
    }
  }
  function gohei(F, C, ha, d, sw, fire, k, info) {
    d = norm(d); var a = along(ha, d, -3), b = along(ha, d, 4.6);
    F.tube(a, b, 0.7, 0.7, C.wood, 58); F.dot(b, C.gold, 59, 1.8); F.dot(along(b, d, -1), C.cordR, 59, 1.8);
    shide(F, C, b, sw.d || d, sw.w || 0, fire, k, info); info.tip = b;
  }
  // 手臂和大袖子：袖口往下垂、往後拖；drag = 袖子尾端往哪裡甩
  function arm(F, C, sh, el, ha, drag, dark, pid) {
    F.tube(sh, el, 2.3, 2.5, C.coat, pid);
    var cuff = v3(el, ha, 0.72), t = [cuff[0] + drag[0], cuff[1] + drag[1], cuff[2] - 3.2];
    F.tube(el, cuff, 2.5, 2.7, C.coat, pid);
    F.tube(cuff, t, 2.5, 1.9, C.coat, pid + 1);                                    // 垂下來的袖兜
    var d = norm([ha[0] - el[0], ha[1] - el[1], 0]), sd = [-d[1], d[0], 0], i;
    for (i = -2.4; i <= 2.4; i += 0.45) F.dot(along(along(cuff, d, 1.7 - i * i * 0.1), sd, i), dark ? C.trimD : C.trim, pid + 1, 2.7);      // 袖口的滾邊
    F.line(t, along(t, [drag[0], drag[1], 0], 0.32), dark ? C.trimD : C.trim, pid + 1, 2.4);
    F.ball(ha, [1.35, 1.35, 1.1], C.skin, pid + 2);
  }
  // 袴：一片一片的裙褶往外散開；flare 張多開、sw 往旁邊擺、mixA = 0 緋紅 / 1 黑紅 / 之間（切換的時候一片一片換）
  function hakama(F, C, hip, flare, sw, low, mixA, turn) {
    var i, n = 11;
    for (i = 0; i < n; i++) {
      var a = i / n * 6.2832 + 0.28, c = Math.cos(a), s = Math.sin(a), L = 7.4 + flare + (i % 3 === 0 ? 0.7 : 0) + (i & 1) * 0.3, hem = Math.max(1.6, 3.6 - low * 0.2 + flare * 0.5);
      var a2 = a + turn, c2 = Math.cos(a2), s2 = Math.sin(a2), dark = i / n < mixA;
      var mat = dark ? function (t) { return t > 0.74 ? C.black : (t > 0.5 ? C.redD : C.red); } : (i & 1 ? C.redD : C.red);
      F.tube([hip[0] + c * 2.6, hip[1] + s * 3, hip[2]], [hip[0] + c2 * L * 0.92 - 0.6, hip[1] + s2 * L + sw, hem], 1.7, 1.5, mat, 5 + (i & 1));
      if (dark) F.dot([hip[0] + c2 * (L + 1) * 0.92 - 0.6, hip[1] + s2 * (L + 1) + sw, hem + 1], i & 1 ? C.burn[2] : C.trimD, 7, 0.8);
    }
  }
  // 腳邊的符紙：三張繞著身體慢慢飄，每一格的位置、朝向、翹起來的角都不一樣
  function papers(F, C, k, R, dark) {
    for (var i = 0; i < 3; i++) {
      var a = i * 2.094 + k * 0.349 + 0.5, r = R + Math.sin(k * 1.05 + i * 2) * 1.1, x = Math.cos(a) * r, y = Math.sin(a) * r, u = 2 + ((k + i * 2) % 3) * 0.6, th = a + 1.1 + ((k + i) % 6) * 0.22, c = Math.cos(th), s = Math.sin(th), p, q, tilt = (k + i) % 3 - 1;
      for (p = -2.3; p <= 2.3; p += 0.42) for (q = -1.15; q <= 1.15; q += 0.42) {
        var col = Math.abs(q) < 0.36 && Math.abs(p) < 1.5 ? (dark ? C.burn[2] : C.seal) : (dark ? (p > 1.3 ? C.burn[1 + (k + i) % 2] : (p > 0.4 ? C.charD : C.char)) : (p * tilt > 1.2 ? C.paperD : C.paper));
        F.put([x + p * c - q * s, y + p * s + q * c, u + p * tilt * 0.3], col, [0, 0, 1], 70);
      }
    }
  }
  // 頭：從正上方看是黑髮的圓頂、中分線、瀏海底下露出一點臉；後面的長髮用紅白紙繩束起來，往後拖成一把
  function head(F, C, H, turn, hs, hl, evil, shut, wild, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    // 髮束：頸後 → 紙繩 → 散開的髮尾
    var b0 = at(-3, 0, 0.4), b1 = at(-5.4, hs * 0.25, -0.6), b2 = at(-10 - hl * 0.4, hs * 0.8, -1.4), b3 = at(-15.4 - hl * 0.7, hs * 1.6, -3);
    F.tube(b0, b1, 2.6, 1.7, C.hair, 30); F.tube(b1, b2, 1.7, 2.3, C.hair, 30); F.tube(b2, b3, 2.4, 0.8, C.hair, 30); F.line(b1, v3(b2, b3, 0.4), fixed(C.hair[3].slice()), 30, 2.6);
    if (wild) for (i = -1; i <= 1; i += 2) F.tube(b1, at(-9 - hl * 0.5, hs * 0.7 + i * (3 + wild), -2.6), 1.3, 0.4, C.hair, 31);
    var n = norm([b1[0] - b0[0], b1[1] - b0[1], 0]), sd = [-n[1], n[0], 0];
    for (i = -2.1; i <= 2.1; i += 0.4) { F.dot(along(b1, sd, i), C.cordR, 32, 3); F.dot(along(along(b1, n, 1), sd, i), C.cordW, 32, 3); F.dot(along(along(b1, n, 2), sd, i), C.cordR, 32, 3); }
    for (i = -1; i <= 1; i += 2) { var kn = along(b1, sd, i * 2.1); F.line(kn, along(along(kn, sd, i * 1.9), n, 1.2 + hs * i * 0.2), C.cordW, 32, 3); F.dot(along(along(kn, sd, i * 2.2), n, 1.8), C.cordR, 32, 3); }      // 紙繩的兩個尾巴
    info.tie = b1;
    F.ball(at(1.8, 0, -0.9), [3.4, 3, 2.6], C.skin, 33);                              // 臉
    F.ball(at(-0.4, 0, 0.3), [3.9, 3.8, 3.3], C.hair, 34);                              // 頭頂
    for (i = -1; i <= 1; i += 2) F.tube(at(0.6, i * 3.2, 0.2), at(3, i * 3.1, -3), 1.1, 0.7, C.hair, 35);      // 兩側的鬢髮
    F.line(at(-2.6, 0, 3.3), at(2, 0, 3), fixed(C.hair[0].slice()), 34, 0.8);           // 中分線
    F.line(at(-1.8, -2, 3), at(0.6, -2.4, 2.7), fixed(C.hair[3].slice()), 34, 0.8);     // 一道髮光
    info.eyes = [at(3.9, -1.4, 0), at(3.9, 1.4, 0)];
    for (i = 0; i < 2; i++) {
      if (shut) F.line(at(3.4, (i ? 1 : -1) * 0.8, 0), at(3.4, (i ? 1 : -1) * 2, 0), C.eye, 36, 5);
      else if (evil) { F.dot(info.eyes[i], C.eyeAL, 36, 5.4); F.dot(at(3.2, (i ? 1 : -1) * 2, 0), C.eyeA, 36, 5); F.dot(at(4.2, (i ? 1 : -1) * 1.6, 0), C.eyeA, 36, 5); }
      else F.dot(info.eyes[i], C.eye, 36, 5);
    }
    info.head = at(0, 0, 3);
  }
  // 長刀：收在鞘裡斜背在背上；拔出來之後鞘還在，刀在右手
  function sheathOn(F, C, up, out) {
    var a = up(-1.4, 7.2, 5), b = up(-9.4, -12.2, 1.4), d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    F.tube(a, b, 1.15, 0.95, C.sheath, 40); F.dot(b, C.goldD, 41, 2); F.line(along(a, d, 5), along(a, d, 6.4), C.cordR, 41, 2.2); F.line(along(a, d, 11), along(a, d, 11.8), C.goldD, 41, 2.2);
    if (!out) { F.line(along(a, [-d[1], d[0], 0], -1.8), along(a, [-d[1], d[0], 0], 1.8), C.gold, 42, 2.8); F.tube(a, along(a, d, -5.6), 1.1, 0.95, function (t) { return ((t * 5) | 0) & 1 ? C.black : C.red; }, 42); }
  }
  function sword(F, C, ha, d, L, info) {
    d = norm(d); var g = along(ha, d, 1.6), sd = [-d[1], d[0], 0], i;
    F.tube(along(ha, d, -3), g, 0.85, 0.85, C.black, 43); F.line(along(g, sd, -1.8), along(g, sd, 1.8), C.gold, 44, 2.4);
    for (i = 0; i <= L; i += 0.4) { var b = along(along(g, d, i), sd, Math.sin(i / L * 1.5) * 1.1); F.dot(b, C.edge, 45, 2); if (i < L - 1.4) F.dot(along(b, sd, -0.8), C.edgeD, 45, 1.8); }
    info.blade = [g, along(g, d, L)];
  }

  // ---------------------------------------------------------------- 姿勢
  function base(A) {
    return { A: A, lean: 0, twist: 0, yaw: 0, low: 0, feet: [[1, 0], [-0.6, 0]], flare: 0, sw: 0, ht: 0, L: [[1.6, -7, 15], [5, -4.6, 13.4]], R: [[1.6, 7.2, 15], [6.2, 6.2, 14]], dl: [-2.6, -0.8], dr: [-2.6, 0.8],
      wand: [1, -0.16, 0.05], sh: { w: 0 }, k: 0, head: [0.8, 0, 6.4], turn: 0, hs: 0, hl: 0, shut: false, wild: 0, papers: 14.4, mixA: A ? 1 : 0, out: false, sword: null, hide: false };
  }
  function poseOf(i) {
    var A = (i >= POSE.A.IDLE && i < POSE.FALL) || i >= POSE.FALL2, o = A ? POSE.A : POSE, P = base(A), w, a, sn, cs;
    P.k = i % 6;
    if (i >= o.IDLE && i < o.WALK) {
      w = i - o.IDLE; a = w / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); P.k = w;
      P.flare = 0.2 + sn * 0.3; P.sw = cs * 0.4; P.hs = sn * 1.2; P.hl = cs * 0.5; P.L[1] = [5 + sn * 0.3, -4.6, 13.4 + cs * 0.3]; P.R[1] = [6.2, 6.2 + sn * 0.4, 14]; P.sh = { w: sn * 0.9 }; P.dl = [-2.6 - cs * 0.5, -0.8 - sn * 0.5]; P.dr = [-2.6 + cs * 0.5, 0.8 - sn * 0.5]; P.head[0] = 0.8 + cs * 0.15; P.turn = [0, 0.05, 0.1, 0.05, -0.04, -0.06][w]; P.shut = !A && w === 3;
      if (A) { P.wild = 0.6 + sn * 0.5; P.head[0] = 1.3; P.lean = 0.4; P.L = [[0.6, -7.4, 15], [3.4 + sn * 0.3, -7.6, 11.4]]; P.R = [[0.8, 7.4, 15], [5.4, 7.6, 11.6 + cs * 0.3]]; P.wand = [1, 0.34, -0.2]; }
    } else if (i >= o.WALK && i < o.LEFT) {
      w = i - o.WALK; a = (w + 0.3) / 6 * 6.2832; sn = Math.sin(a); cs = Math.cos(a); P.k = w;
      P.feet = [[sn * 5.4, Math.max(0, cs) * 1.6], [-sn * 5.4, Math.max(0, -cs) * 1.6]]; P.lean = A ? 1.6 : 0.8; P.twist = sn * 0.1; P.flare = 0.5; P.sw = -sn * 1.3; P.ht = sn * 0.12; P.hs = -sn * 2.2; P.hl = 1.4 + Math.abs(cs) * 0.6; P.turn = -sn * 0.06;
      P.L = [[1.4 + sn * 0.8, -7, 15], [5 + sn * 1.8, -5, 13]]; P.R = [[1.4 - sn * 0.8, 7.2, 15], [6 - sn * 1.6, 6.6, 13.6]]; P.dl = [-3.6, -1.2 - sn]; P.dr = [-3.6, 1.2 - sn]; P.sh = { d: [-0.2 + (A ? 0 : 0.2), 1, 0], w: sn * 1.2 }; P.papers = 15; if (A) P.wild = 1.2 + sn * 0.6;
    } else if (i >= o.LEFT && i < o.FAN) {
      var right = i >= o.RIGHT; w = (i - o.LEFT) % 3; P.feet = right ? [[2.6, 0], [-2.6, 0]] : [[-2.4, 0], [2.8, 0]]; P.lean = [-0.4, 1.8, 1.2][w]; P.flare = [0.2, 1.4, 0.9][w];
      if (right) { P.R = [[[2.6, 5, 16], [7, -4.4, 15]], [[3.4, 6.6, 15], [8.8, 3.4, 14]], [[1.4, 8, 15], [4.8, 10, 13.4]]][w]; P.wand = [[0.5, -1, 0.1], [1, 0.2, 0], [0.25, 1, 0]][w]; P.sh = [{ d: [0.3, -1, 0], w: 1 }, { d: [0.55, -0.9, 0], w: -2.6 }, { d: [0.8, 0.6, 0], w: -1.8 }][w]; P.twist = [-0.36, 0.22, 0.4][w]; P.hs = [1.6, -2.6, -3.2][w]; P.dr = [[-2.6, 2.4], [-1.4, -3.4], [0.6, -3.6]][w]; P.ht = [0.1, -0.2, -0.26][w]; }
      else { P.R = [[[-0.6, 8, 16], [2, 11, 15]], [[3.4, 7, 15], [8.8, 3.8, 14]], [[3.6, 5, 15], [6.6, -4, 13.4]]][w]; P.wand = [[-0.2, 1, 0.1], [1, 0.1, 0], [0.3, -1, 0]][w]; P.sh = [{ d: [-0.4, 1, 0], w: -1 }, { d: [0.6, 0.9, 0], w: 2.6 }, { d: [0.8, -0.6, 0], w: 1.8 }][w]; P.twist = [0.36, -0.24, -0.4][w]; P.hs = [-1.6, 2.6, 3.2][w]; P.dr = [[-3, -1.4], [-1.2, 3.6], [0.4, 3.8]][w]; P.ht = [-0.1, 0.2, 0.26][w]; }
      P.L = [[0, -7.4, 15], [2, -8.4, 13]]; P.dl = [-2.6, 1.4 - w]; if (A) P.wild = 1.6;
    } else if (i >= o.FAN && i < (A ? o.HOMURA : o.CAST)) {
      w = i - o.FAN; P.lean = [-1.4, 2.6, 2][w]; P.feet = [[-3, 0], [3.4, 0]]; P.flare = [0.6, 2, 1.4][w]; P.twist = [0.2, -0.1, -0.16][w]; P.R = [[[-1.4, 7, 19], [-1.8, 5, 25]], [[4, 5.6, 17], [10, 1.6, 15]], [[4, 5.8, 15], [9.6, 1.2, 12]]][w]; P.L = [[[-1, -7.6, 17], [1.6, -10, 20]], [[1, -8, 15], [0.6, -11, 13]], [[0.4, -8, 15], [-0.6, -10.4, 12.6]]][w];
      P.wand = [[-1, 0.2, 0.5], [1, 0, 0], [1, 0.05, -0.2]][w]; P.sh = [{ d: [-1, 0.2, 0], w: 0.6 }, { d: [1, 0, 0], w: 0 }, { d: [1, 0, 0], w: 1.4 }][w]; P.hs = [0, 0.6, -0.8][w]; P.hl = [-0.6, 2.4, 1.6][w]; P.dr = [[-1.6, 2.4], [-4.6, 1.6], [-3.6, 1.4]][w]; P.dl = [[-3, -1], [-3, 1.6], [-3.2, 0.8]][w]; if (A) P.wild = 2;
    } else if (!A && i < POSE.DANCE) {
      w = i - POSE.CAST; P.lean = [-0.6, 2.2, 1.4][w]; P.flare = [0.8, 1.8, 1.2][w]; P.L = [[[1.6, -6.4, 18], [4, -2.4, 22]], [[3.8, -6.6, 17], [10.4, -4, 18]], [[3.4, -7, 16], [9.4, -6.6, 16]]][w]; P.R = [[[1.4, 7, 16], [4.4, 4, 19]], [[0.4, 8, 16], [1.6, 11, 17]], [[0.4, 8, 15], [2.2, 10.4, 15]]][w];
      P.wand = [[0.6, -0.6, 0.6], [0.2, 1, 0.2], [0.5, 1, 0]][w]; P.sh = [{ d: [0, -1, 0], w: 1 }, { d: [-0.6, 1, 0], w: 2 }, { d: [0, 1, 0], w: -1 }][w]; P.dl = [[-3, -1], [-4, -2.4], [-3, -2]][w]; P.dr = [[-3, 1], [-3.4, -0.4], [-3, 0.6]][w]; P.hl = [0, 1.8, 1][w]; P.papers = [12, 17, 16][w];
    } else if (!A && i < POSE.HARAE) {
      // 神樂：一圈八格，袖子和髮束往外甩，左右腳輪流踏
      w = i - POSE.DANCE; a = w / 8 * 6.2832; sn = Math.sin(a * 2); cs = Math.cos(a * 2); P.yaw = a; P.k = w; P.flare = 2 + cs * 0.7; P.ht = -0.34; P.feet = [[sn * 3, Math.max(0, cs) * 2.4], [-sn * 3, Math.max(0, -cs) * 2.4]]; P.lean = sn * 0.5;
      P.L = [[[0.6, -7.4, 17 + cs], [3.4 + sn, -11.2, 18 + cs * 3]], [[2.6, -7, 17], [7.6, -7.4, 20]]][w & 1]; P.R = [[[1.4, 7.4, 17], [5 - sn, 9.8, 18 - cs * 3]], [[-0.4, 7.8, 17], [0.4, 11.6, 19]]][w & 1]; P.dl = [-1.4, 4.2]; P.dr = [-4.4, -2.2]; P.wand = w & 1 ? [0.2, 1, 0.3] : [1, 0.5, 0.2]; P.sh = { d: w & 1 ? [-1, 0.5, 0] : [0.2, -1, 0], w: cs * 1.6 }; P.hs = -3.4 - cs * 0.8; P.hl = 1; P.turn = [0.1, -0.1, 0.14, 0, -0.1, 0.12, 0, -0.14][w]; P.shut = w % 4 === 1; P.papers = 16.4;
    } else if (!A && i < POSE.TURN) {
      w = i - POSE.HARAE;
      if (w < 3) { P.shut = true; P.flare = 0.6 + w * 0.3; P.L = [[2.4, -6, 16], [6.6, -1, 17 + w * 0.8]]; P.R = [[2.4, 6, 16], [6.4, 1.2, 17.6 + w * 0.8]]; P.wand = [0.25 + w * 0.1, 0.05, 1]; P.sh = { d: [[1, 0.8, 0], [0.8, -0.8, 0], [1, 0.2, 0]][w], w: [1, -1, 0.4][w] }; P.dl = [-3.6, -2.2]; P.dr = [-3.6, 2.2]; P.hs = [0.6, -0.4, 0.2][w]; P.hl = 0.4 + w * 0.5; P.papers = 13 - w * 0.8; P.head[0] = 1.4; }
      else { w -= 3; P.lean = [2.8, 2.2][w]; P.low = [1.4, 1][w]; P.flare = [2.6, 1.8][w]; P.L = [[1.6, -7.6, 15], [[3, -11.4, 15], [2, -10.6, 13]][w]]; P.R = [[4, 5.4, 16], [[10, 0.6, 14], [9.4, 3, 11.6]][w]]; P.wand = [1, [-0.1, 0.4][w], -0.1]; P.sh = { d: [[1, -0.7, 0], [0.8, -0.9, 0]][w], w: [2.2, -1.4][w] }; P.dl = [-3, 1.8]; P.dr = [[-4.6, 1.8], [-3.6, 3]][w]; P.hs = [2, -1.6][w]; P.hl = [2.6, 1.4][w]; P.papers = [18, 17.4][w]; }
    } else if (!A && i < POSE.A.IDLE) {
      w = i - POSE.TURN; P.yaw = [0.5, 1.9, 3.5, 5.3][w]; P.flare = [1, 2.6, 2.8, 1.4][w]; P.ht = -0.4; P.mixA = [0.2, 0.45, 0.72, 1][w]; P.A = w > 1; P.hs = -3.6; P.hl = 1.2; P.L = [[1.4, -6.6, 16], [[4.6, -2, 16], [2, -8.8, 15], [1.6, -9.6, 15], [3, -8, 13]][w]]; P.R = [[1.6, 6.8, 16], [[5.4, 2, 17], [3, 9, 18], [3.4, 9.8, 17], [5, 8, 13]][w]]; P.dl = [-1.6, 3.6]; P.dr = [-3.6, -2.4]; P.wand = [[0.5, 0, 1], [0.3, 1, 0.3], [0.6, 1, 0], [1, 0.4, -0.1]][w]; P.sh = { d: [[1, 0.6, 0], [-0.4, 1, 0], [0.2, 1, 0], [1, 0.6, 0]][w], w: [1, 2, 2, 1][w] }; P.shut = w < 2; P.papers = [12.6, 15, 16.4, 15][w];
    } else if (A && i < o.MUGA) {
      w = i - o.HOMURA; P.lean = [-1.2, 3, 2.4][w]; P.twist = [0.5, -0.3, -0.5][w]; P.feet = [[-3.4, 0], [3.6, 0]]; P.flare = [0.8, 2.6, 2][w]; P.R = [[[-2.4, 7.4, 16], [-3.6, 11, 16]], [[4, 6.4, 16], [10.6, 1.8, 15]], [[4, 4, 15], [7.6, -5.4, 13.6]]][w]; P.L = [[[2.6, -6, 16], [6.4, -1.6, 17]], [[-0.6, -8, 15], [-1.4, -11, 13]], [[-1, -8, 15], [-3, -10, 13]]][w]; P.wand = [[-0.6, 1, 0], [1, -0.1, 0], [0.4, -1, 0]][w]; P.sh = [{ d: [-1, 0.6, 0], w: 1 }, { d: [0.5, 1, 0], w: 3 }, { d: [0.9, 0.2, 0], w: 2.4 }][w]; P.hs = [-2.4, 3, 3.8][w]; P.hl = [0.4, 2, 1.4][w]; P.dr = [[-2.4, 1], [-2, 4.4], [0, 4.4]][w]; P.wild = 2.4;
    } else if (A && i < o.SET) {
      w = i - o.MUGA; var sd = w & 1 ? -1 : 1; P.lean = 3; P.low = 1; P.twist = -sd * (w > 1 ? 0.2 : 0.42); P.feet = [[sd * 4, 0], [-sd * 4, 0]]; P.flare = 2 + (w > 1 ? 0.8 : 0); P.R = [[[3.6, 6, 15], [9.6, w > 1 ? -3 : -6, 14]], [[2.6, 7.8, 15], [7.4, w > 1 ? 9.4 : 11, 13]]][w & 1]; P.L = [[-1, -8, 15], [w > 1 ? -4 : -2.4, -10.6, 13]]; P.wand = [w > 1 ? 0.8 : 0.3, -sd, 0]; P.sh = { d: [w > 1 ? 1 : 0.4, sd * (w > 1 ? 0.5 : 1), 0], w: sd * 3 }; P.hs = sd * (w > 1 ? 2.2 : 3.8); P.hl = 2.4; P.dr = [-1.6, sd * 4.2]; P.dl = [-4, 1]; P.wild = 3; P.papers = 17; P.shut = true;
    } else if (A && i < POSE.FALL) {
      if (i < o.HOLD) { w = i - o.SET; P.low = w * 1; P.flare = 1.4 + w * 0.8; P.L = [[[0.8, -7.6, 17], [3, -10.8, 20]], [[2, -6.6, 16], [6.4, -2, 16]]][w]; P.R = [[[0.8, 7.6, 17], [3, 10.8, 20]], [[2, 6.6, 16], [6.4, 2, 16]]][w]; P.wand = [[0.6, 0.8, 0.4], [0.3, 0, 1]][w]; P.sh = { d: [[0.4, 1, 0], [1, 0.6, 0]][w], w: 1 }; P.wild = 1 + w; P.papers = 15 + w * 2; }
      else if (i < o.SWEEP) { w = i - o.HOLD; sn = Math.sin(w / 4 * 6.2832); cs = Math.cos(w / 4 * 6.2832); P.k = w; P.low = 1.4; P.shut = w < 2; P.flare = 2.2 + sn * 0.5; P.L = [[2.2, -6, 16], [6.8, -0.9, 16.4 + sn * 0.4]]; P.R = [[2.2, 6, 16], [6.8, 1, 16.6 + sn * 0.4]]; P.wand = [0.24, cs * 0.12, 1]; P.sh = { d: [1, sn, 0], w: cs * 1.6 }; P.hs = sn * 2; P.hl = 2 + cs; P.wild = 3 + cs * 0.8; P.dl = [-3, -2 - sn]; P.dr = [-3, 2 - sn]; P.papers = 16.6 + cs; P.head[0] = 1.6; }
      else if (i < o.PRESS) { w = i - o.SWEEP; P.lean = [-1, 2.4, 2][w]; P.twist = [-0.6, 0.3, 0.62][w]; P.feet = [[3.4, 0], [-3.4, 0]]; P.flare = 2.8; P.R = [[[3, 3.4, 17], [6, -7.4, 17]], [[4, 6, 16], [10.6, 1, 15]], [[1.4, 8, 15], [4.6, 11.6, 14]]][w]; P.L = [[-1, -7.6, 15], [-2.8, -10.4, 14]]; P.wand = [[0.2, -1, 0], [1, 0, 0], [0.1, 1, 0]][w]; P.sh = [{ d: [-0.4, -1, 0], w: 1 }, { d: [0.5, -1, 0], w: -3 }, { d: [0.9, 0, 0], w: -2.6 }][w]; P.hs = [2, -3.4, -4][w]; P.hl = 2; P.dr = [[-1, -3], [-2, -4.4], [0.4, -4.4]][w]; P.wild = 3; P.papers = 18; }
      else if (i < o.GRIP) { w = i - o.PRESS; P.lean = [-1.6, 3, 2.6][w]; P.low = [0, 3.4, 3][w]; P.feet = [[-3.4, 0], [4, 0]]; P.flare = [1.6, 3.4, 2.8][w]; P.R = [[[-0.6, 6, 21], [0.4, 2, 28]], [[4.6, 4.6, 14], [10.4, 0.8, 8]], [[4.6, 4.8, 14], [10, 1, 7.4]]][w]; P.L = [[[-0.6, -6, 21], [0.6, -1.4, 28]], [[4.6, -4.6, 14], [9.8, -1, 8]], [[2.4, -7, 14], [5.6, -8.6, 8]]][w]; P.wand = [[-0.7, 0, 1], [1, 0, -0.3], [1, 0, -0.35]][w]; P.sh = [{ d: [-1, 0.3, 0], w: 1 }, { d: [1, 0, 0], w: 0 }, { d: [1, 0.2, 0], w: 2 }][w]; P.hs = [0, 1, -1][w]; P.hl = [-0.6, 2.4, 1.6][w]; P.wild = [2, 4, 3][w]; P.papers = [16, 18.4, 18][w]; }
      else if (i < o.DRAW) { P.lean = 1; P.low = 2.6; P.twist = -0.7; P.shut = true; P.feet = [[4.4, 0], [-4.4, 0]]; P.flare = 1.4; P.R = [[-1, 7.4, 17], [-3.8, 8, 19]]; P.L = [[2.8, -6.4, 14], [5.4, -7, 11]]; P.wand = null; P.hs = 0.4; P.hl = 0.4; P.papers = 17; P.wild = 1; }
      else if (i < o.REST) { w = i - o.DRAW; P.lean = [3.4, 3][w]; P.low = 2.8; P.twist = [0.1, 0.5][w]; P.feet = [[5, 0], [-5, 0]]; P.flare = [3.4, 2.8][w]; P.R = [[[4, 6, 15], [10, 2.4, 13]], [[2.6, 8, 15], [6, 11, 13]]][w]; P.L = [[-1.6, -7.8, 14], [-5, -10, 13]]; P.wand = null; P.sword = [[1, 0.02, 0], [0.5, 1, 0]][w]; P.out = true; P.hs = [-1, -4][w]; P.hl = 3; P.dr = [[-4.6, 1], [-3.4, -3.4]][w]; P.dl = [-4, 1.4]; P.wild = 3.6; P.papers = 19; }
      else { w = i - o.REST; P.lean = [1.4, 0.4][w]; P.low = [1.8, 0.6][w]; P.flare = [1.6, 0.8][w]; P.R = [[[1.6, 7.6, 15], [4.6, 9.8, 11]], [[-0.8, 7.6, 17], [-3.4, 7.8, 18]]][w]; P.sword = [[0.4, 1, -0.3], null][w]; P.out = w === 0; P.wand = null; P.shut = true; P.hs = [-1.6, 0.6][w]; P.wild = 1.2; }
      if (i < o.GRIP) P.shut = P.shut && i >= o.HOLD;
    } else {
      w = i - (A ? POSE.FALL2 : POSE.FALL); P.k = w;
      if (w === 0) { P.lean = -2.4; P.twist = 0.3; P.flare = 1.6; P.L = [[-0.6, -7.8, 16], [2.6, -11.4, 17]]; P.R = [[-0.6, 7.8, 16], [2.4, 11.2, 17]]; P.wand = [0.6, 1, 0.3]; P.sh = { d: [1, 0.6, 0], w: 2 }; P.hs = -1; P.hl = -0.8; P.turn = -0.3; P.papers = 16.6; }
      else { P.low = 6; P.lean = 2.2; P.flare = 3.6; P.shut = true; P.L = [[4, -7, 12], [8, -6.4, 5]]; P.R = [[4, 7, 12], [8, 6.6, 5]]; P.wand = [1, 0.4, 0]; P.sh = { d: [1, 0.8, 0], w: 1 }; P.hs = 1.2; P.hl = 1; P.head = [2.4, 0.3, 5]; P.turn = 0.16; P.papers = 17.4; }
    }
    return P;
  }

  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.6 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, A = P.A;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.5, v[1], Math.max(2, v[2] - low)]; }
    E.yaw = 0; papers(E, C, P.k + (A ? 3 : 0), P.papers, A); E.yaw = P.yaw;
    var hip = [P.lean * 0.35 - 0.4, 0, 8.4 - low * 0.4];
    for (i = 0; i < 2; i++) { var s = i ? 1 : -1, q = P.feet[i]; E.tube([q[0] - 1, s * 2.4, 1.3 + q[1]], [q[0] + 1.8, s * 2.5, 1.2 + q[1]], 1.4, 1.2, C.tabi, 2); }
    hakama(E, C, hip, P.flare, P.sw, low, P.mixA, P.ht);
    E.tube(hip, up(-0.2, 0, -1.4), 3.4, 3.8, C.coat, 8);
    for (i = -3.4; i <= 3.4; i += 0.4) { E.dot([hip[0] - 2.6, i, hip[2] + 3], A ? C.trimD : C.trim, 9, 1.8); }      // 袴的腰帶
    E.ball(up(0, 0, 0), [3.5, 5.1, 2.8], C.coat, 8);
    for (i = -1; i <= 1; i += 2) { E.ball(up(0, i * 4.6, -0.2), [2.6, 2.4, 2.2], C.coat, 10); E.line(up(3, i * 0.4, 1.4), up(-0.6, i * 2.9, 2.6), C.trim, 11, 1.2); }      // 肩、交領的緋紅
    if (A && P.mixA > 0.7) sheathOn(E, C, up, P.out);
    arm(E, C, up(0.2, -4.8, 0), lift(P.L[0]), lift(P.L[1]), P.dl, A, 12);
    arm(E, C, up(0.2, 4.8, 0), lift(P.R[0]), lift(P.R[1]), P.dr, A, 16);
    info.hand = lift(P.R[1]);
    if (P.sword) sword(E, C, lift(P.R[1]), P.sword, 11.5, info);
    if (P.wand) gohei(E, C, lift(P.R[1]), P.wand, P.sh, A, P.k, info);
    else if (P.sword || P.out || pi === POSE.A.GRIP || pi > POSE.A.DRAW) { var gi = {}; gohei(E, C, up(2.6, -3.4, 1), [-0.4, -1, -0.2], { d: [-0.5, -1, 0], w: 0 }, A, P.k, gi); }      // 拔刀的時候御幣插在腰間
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P.turn, P.hs, P.hl, A, P.shut, P.wild, info);
  }
  function drawFall(E, C, w, A, info) {
    var i, s, B = [2, 0.8][w];
    E.yaw = 0; papers(E, C, w + (A ? 3 : 0), 17 + w, A);
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; E.tube([-11 - w, s * (2.4 + w), 1.4], [-13.6 - w, s * (3 + w), 1.2], 1.3, 1.1, C.tabi, 2); }
    for (i = 0; i < 9; i++) { var an = 1.9 + i * 0.3, L = 9.4 + (i % 3) * 0.8 + w; E.tube([-2, (i - 4) * 0.8, 2.6 + B], [-2 + Math.cos(an) * L, Math.sin(an) * L * 0.9, 1.6], 2, 1.6, A ? function (t) { return t > 0.6 ? C.black : C.red; } : (i & 1 ? C.redD : C.red), 5 + (i & 1)); }
    E.tube([-2, 0, 2.6 + B], [3.6, 0, 3 + B], 4, 4.4, C.coat, 8);
    for (i = -3.4; i <= 3.4; i += 0.4) E.dot([-2.4, i, 6 + B], A ? C.trimD : C.trim, 9, 1.4);
    if (A) { E.tube([-6, 8 + w, 2], [8, 11.6 + w, 2], 1.1, 0.9, C.sheath, 40); E.dot([5, 10.8 + w, 3], C.gold, 41, 2); E.tube([8, 11.6 + w, 2], [12, 12.6 + w, 2], 0.9, 0.8, C.black, 42); }
    arm(E, C, [3.4, -4.4, 3 + B], [6.4 + w, -8.4 - w, 3], [10.6 + w, -9.6 - w, 2], [-3.4, -2.4], A, 12);
    arm(E, C, [3.4, 4.4, 3 + B], [7.4 + w, 7.4, 3], [12 + w, 6.4 + w, 2], [-3, 3], A, 16);
    gohei(E, C, [13 + w, 7.4 + w, 1.8], [0.5, 1, 0], { d: [0.8, 0.6, 0], w: 1 }, A && w === 0, w, info);
    // 頭朝旁邊，長髮散開
    for (i = -2; i <= 2; i++) E.tube([6.4, i * 0.8, 3 + B], [1.4 - Math.abs(i) - w * 0.6, i * (3 + w * 0.6) - 1.4, 5.4], 1.6, 0.6, C.hair, 30 + (i & 1));
    head(E, C, [8.4 + w * 0.3, 0.4, 3.4 + B], 0.4 + w * 0.12, 2, -2, false, true, 0, info);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）；yaw = 整個人轉了多少（神樂、切換）
  function Eight() { this.all = []; this.yaw = 0; this.c = 1; this.s = 0; this.last = 0; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.rot = function (P) { if (this.yaw !== this.last) { this.last = this.yaw; this.c = Math.cos(this.yaw); this.s = Math.sin(this.yaw); } return this.yaw ? [P[0] * this.c - P[1] * this.s, P[0] * this.s + P[1] * this.c, P[2]] : P; };
  Eight.prototype.put = function (P, pal, n, pid, bias) { P = this.rot(P); n = this.rot(n); for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, eyes: null, tip: null, shide: null, hand: null, blade: null, tie: null };
      if (pose >= POSE.FALL2 + 2) drawFall(E, C, pose - POSE.FALL2 - 2, true, info); else if (pose >= POSE.FALL + 2 && pose < POSE.FALL2) drawFall(E, C, pose - POSE.FALL - 2, false, info); else drawStand(E, C, pose, info);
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
            var sk = shade[i] ? 0.62 : 1;
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o4 / 4] = 1;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o4 / 4] = 1;
          }
        }
        var pt = function (p) { return p ? F.px(E.rot(p)) : null; };
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ head: pt(info.head), eyes: info.eyes ? info.eyes.map(pt) : null, tip: pt(info.tip), shide: info.shide ? info.shide.map(pt) : null, hand: pt(info.hand), blade: info.blade ? info.blade.map(pt) : null, tie: pt(info.tie) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { set 第幾套（1 = 荒魂）, t 時間（秒）, moving, phase 走路的進度（幾步）, swing { step 第幾段, k 做到幾成 0 ~ 1 }, dance 跳了幾秒, harae 詠唱做到幾成 0 ~ 1, swept 揮下御幣之後幾秒,
   *   cast 甩出符咒之後幾秒, homura 揮出烈焰做到幾成 0 ~ 1, muga 無我中的一刀 { n 第幾下, k 0 ~ 1 }, world 三千大世界過了幾秒, times 那一招的時間表 { t1, t2, draw, t3, warn }, turn 切換做到幾成 0 ~ 1（配 set = 切換之後的那一套）, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, A = s.set === 1, o = A ? POSE.A : POSE, has = function (v) { return v !== undefined && v !== null; }, cl = function (v, n) { return Math.max(0, Math.min(n - 1, v | 0)); }, w;
    if (has(s.fall)) return (A ? POSE.FALL2 : POSE.FALL) + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.46 ? 2 : 3)));
    if (has(s.world)) {
      var q = POSE.A, T = s.times, u = s.world;
      if (u < T.warn) return q.SET + (u < T.warn * 0.5 ? 0 : 1);
      if (u < T.t1 - 0.14) return q.HOLD + (((u - T.warn) / 0.22) | 0) % 4;
      if (u < T.t1 + 0.5) { w = u - T.t1; return q.SWEEP + (w < 0 ? 0 : (w < 0.1 ? 1 : 2)); }
      if (u < T.t2 - 0.3) return q.HOLD + (((u - T.t1) / 0.18) | 0) % 4;
      if (u < Math.min(T.t2 + 0.5, T.draw - 0.14)) { w = u - T.t2; return q.PRESS + (w < 0 ? 0 : (w < 0.16 ? 1 : 2)); }
      if (u < T.draw) return q.GRIP;
      if (u < T.t3) return q.DRAW + (u - T.draw < 0.1 ? 0 : 1);
      return q.REST + (u - T.t3 < 0.3 ? 0 : 1);
    }
    if (has(s.turn)) { w = cl(s.turn * 4, 4); return POSE.TURN + (A ? w : 3 - w); }
    if (has(s.dance)) return POSE.DANCE + ((s.dance / 0.11) | 0) % 8;
    if (has(s.harae)) return POSE.HARAE + (s.harae < 0.2 ? 0 : (s.harae < 0.4 ? 1 : 1 + ((s.harae * 10) | 0) % 2));
    if (has(s.swept) && s.swept < 0.34) return POSE.HARAE + (s.swept < 0.14 ? 3 : 4);
    if (has(s.homura)) return POSE.A.HOMURA + (s.homura < 0.62 ? 0 : (s.homura < 1.2 ? 1 : 2));
    if (s.muga) return POSE.A.MUGA + (s.muga.n & 1) + (s.muga.k < 0.45 ? 2 : 0);
    if (s.swing) return [o.LEFT, o.RIGHT, o.FAN][s.swing.step % 3] + (s.swing.k < 0.32 ? 0 : (s.swing.k < 0.62 ? 1 : 2));
    if (has(s.cast) && s.cast < 0.34) return (A ? POSE.A.FAN : POSE.CAST) + (s.cast < 0.07 ? 0 : (s.cast < 0.2 ? 1 : 2));
    if (s.moving) return o.WALK + (has(s.phase) ? ((s.phase | 0) % 6 + 6) % 6 : ((t / 0.09) | 0) % 6);
    return o.IDLE + ((t / 0.2) | 0) % 6;
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
