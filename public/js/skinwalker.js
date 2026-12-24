/*
 * PIXEL ARENA - 皮行者的角色圖（V0.17，角色資料 look.head = 'skinwalker' ＋ look.tall；角色「皮行者」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是原創的（不使用任何真實部族的服飾或圖騰）：
 *   一個瘦長、駝背的東西，披著一張不合身的人皮——皮在頭頂和背後裂開，用黑線胡亂縫著，縫隙裡是暗紅的肉和一節一節的脊骨；
 *   皮自己的兩條袖子是空的，連著軟趴趴的手指，垂在身後晃；臉皮拉得太長，兩個眼洞裡透出光。
 *   真正的手臂太長，肘關節往後、往外反折，像蟲子一樣高高架起來，末端是三根骨爪；膝蓋也是反的。
 * 做法和 public/js/marksman.js 一樣：把身體拆成立體的形狀，擺好姿勢，朝 8 個方向各從正上方投影一次，高的蓋住低的，再打光、描框。
 * 每一格姿勢都是重新擺、重新畫的（不是把同一張圖平移或縮放）。骨爪直接畫在角色圖裡（武器資料的 body: true）。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Skinwalker.build(look) 回傳（格式和 PA.Tall.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢] = 頭的中心,
 *     info[方向][姿勢] = { head, eyes [兩個眼洞], claws [左手三根爪尖…, 右手三根爪尖…], hands [左, 右], rag [皮的碎片尾端…], spine 背上裂縫的中點 } }
 * public/js/sprites.js 把 data 貼到 canvas 上；public/js/guise.js 照 pick() 挑姿勢、照 info 畫特效。
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：skin 人皮、hair 皮上殘留的頭髮、coat 皮底下的肉、boots 手腳末端、accent 骨頭、trim 縫線、glow 眼洞裡的光。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Skinwalker = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來）
  var UP = 0, LIFT = 9, RING = 15;                   // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條和名字抬高多少、身邊的圈畫多大
  /*
   * 姿勢（圖集的欄）：
   *   0 ~ 3 站著（喘氣、頭一抽一抽地歪、爪子張合、空袖子晃）　4 ~ 9 走路（六格）
   *   10 ~ 12 左爪（往後拉、劃過去、收）　13 ~ 15 右爪　16 ~ 18 雙爪撲抓
   *   19 ~ 22 四足奔行（四格：收攏、蹬出去、伸展、落地）
   *   23 ~ 26 把皮穿上（拎起來、舉過頭、套下去、扯平）　27 ~ 29 撕皮（抓住胸口、扯開、整張飛掉）
   *   30、31 學舌（頭仰起來、下巴裂開）　32 ~ 36 倒下（中彈、跪下、往前趴、攤平、只剩一張皮）
   */
  var POSE = { IDLE: 0, WALK: 4, LEFT: 10, RIGHT: 13, POUNCE: 16, RUN: 19, DON: 23, SHED: 27, MIMIC: 30, FALL: 32 }, POSES = 37;

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function fixed(c) { c.fix = true; return c; }      // 不打光的顏色（火、發光的眼睛）
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function scl(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function along(a, d, k) { return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function v3(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function hash(a, b, c) { var h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function basis(d) { var a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = norm(cross(d, a)); return [e1, cross(d, e1)]; }

  // ---------------------------------------------------------------- 一格的畫布：顏色、高度（高的蓋住低的）、是哪一節（描內框用）
  function Frame(th) {
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.d = new Float32Array(N); this.c = new Uint8Array(N * 3); this.p = new Uint8Array(N);
    for (var i = 0; i < N; i++) this.d[i] = -1e9;
  }
  // 模型裡的一個點 → 這一格的像素 [x, y]（不管有沒有在格子裡）
  Frame.prototype.px = function (P) { return [Math.floor(AX + P[0] * this.cs - P[1] * this.sn), Math.floor(AY + P[0] * this.sn + P[1] * this.cs)]; };
  // pal：[暗, 中, 亮, 反光]（照光挑一階）或不打光的單一顏色（pal.fix）；n 是那一點朝外的方向
  Frame.prototype.put = function (P, pal, n, pid, bias) {
    var x = Math.floor(AX + P[0] * this.cs - P[1] * this.sn), y = Math.floor(AY + P[0] * this.sn + P[1] * this.cs);
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    var i = y * CELL + x, d = P[2] + (bias || 0);
    if (d <= this.d[i]) return;
    var c;
    if (pal.fix) c = pal;
    else {
      var l = (n[0] * this.cs - n[1] * this.sn) * LX + (n[0] * this.sn + n[1] * this.cs) * LY + n[2] * LZ;
      c = pal[l > 0.9 ? 3 : (l > 0.5 ? 2 : (l < 0.05 ? 0 : 1))];
    }
    this.d[i] = d; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pal.fix ? 99 : pid;
  };
  // 一節管子（兩頭是圓的，兩頭可以不一樣粗）：A → B。mat 可以是調色盤，或 (t 沿著管子 0~1, n 朝外的方向, P) → 調色盤。只算上半圈（從上面看不到下半圈）
  Frame.prototype.tube = function (A, B, ra, rb, mat, pid) {
    var ax = sub(B, A), L = len(ax), isFn = typeof mat === 'function';
    if (L < 1e-5) { this.ball(A, [ra, ra, ra], mat, pid); return; }
    var d = scl(ax, 1 / L), e = basis(d), e1 = e[0], e2 = e[1], nT = Math.max(1, Math.ceil(L / ST)), i, j, k;
    for (i = 0; i <= nT; i++) {
      var t = i / nT, C = along(A, d, L * t), rad = ra + (rb - ra) * t, nA = Math.max(6, Math.ceil(6.2832 * rad / ST));
      for (j = 0; j < nA; j++) {
        var an = 6.2832 * j / nA, ca = Math.cos(an), sa = Math.sin(an), n = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa];
        if (n[2] < -0.05) continue;
        var P = along(C, n, rad), pal = isFn ? mat(t, n, P) : mat;
        if (pal) this.put(P, pal, n, pid);
      }
    }
    for (k = 0; k < 2; k++) {                          // 兩頭的圓頂
      var R = k ? rb : ra, O = k ? B : A, sg = k ? 1 : -1, nL = Math.max(2, Math.ceil(1.5708 * R / ST));
      if (R < 0.15) { var p0 = isFn ? mat(k, [0, 0, 1], O) : mat; if (p0) this.put(O, p0, [0, 0, 1], pid); continue; }
      for (i = 1; i <= nL; i++) {
        var la = 1.5708 * i / nL, rr = R * Math.cos(la), off = R * Math.sin(la) * sg, nA2 = Math.max(4, Math.ceil(6.2832 * rr / ST));
        for (j = 0; j < nA2; j++) {
          var a2 = 6.2832 * j / nA2, c2 = Math.cos(a2), s2 = Math.sin(a2);
          var n2 = norm([e1[0] * c2 * rr + e2[0] * s2 * rr + d[0] * off, e1[1] * c2 * rr + e2[1] * s2 * rr + d[1] * off, e1[2] * c2 * rr + e2[2] * s2 * rr + d[2] * off]);
          if (n2[2] < -0.05) continue;
          var P2 = along(O, n2, R), pal2 = isFn ? mat(k, n2, P2) : mat;
          if (pal2) this.put(P2, pal2, n2, pid);
        }
      }
    }
  };
  // 橢圓球（上半顆）：中心 C、三個方向的半徑 R = [f, r, u]。mat：調色盤，或 (n, P) → 調色盤
  Frame.prototype.ball = function (C, R, mat, pid) {
    var isFn = typeof mat === 'function', mx = Math.max(R[0], R[1], R[2]), nL = Math.max(3, Math.ceil(1.5708 * mx / ST)), i, j;
    for (i = 0; i <= nL; i++) {
      var la = 1.5708 * i / nL, cl = Math.cos(la), sl = Math.sin(la), nA = Math.max(1, Math.ceil(6.2832 * mx * cl / ST));
      for (j = 0; j < nA; j++) {
        var lo = 6.2832 * j / nA, q = [cl * Math.cos(lo), cl * Math.sin(lo), sl];
        var P = [C[0] + R[0] * q[0], C[1] + R[1] * q[1], C[2] + R[2] * q[2]], n = norm([q[0] / R[0], q[1] / R[1], q[2] / R[2]]);
        var pal = isFn ? mat(n, P) : mat;
        if (pal) this.put(P, pal, n, pid);
      }
    }
  };
  // 一顆、一條不打光的細節（火、眼睛、帽子上的羽毛）：bias 讓它浮在表面上
  Frame.prototype.dot = function (P, col, pid, bias) { this.put(P, col.fix ? col : fixed(col.slice()), [0, 0, 1], pid || 99, bias === undefined ? 1.2 : bias); };
  Frame.prototype.line = function (A, B, col, pid, bias) {
    var n = Math.ceil(len(sub(B, A)) / 0.4) || 1;
    for (var i = 0; i <= n; i++) { var c = typeof col === 'function' ? col(i / n) : col; if (c) this.dot(v3(A, B, i / n), c, pid, bias); }
  };

  // ---------------------------------------------------------------- 顏色
  function colorsOf(look) {
    var skin = hex(look.skin || '#c9a88c'), hair = hex(look.hair || '#3b2b2c'), meat = hex(look.coat || '#7a2f2c'), dark = hex(look.boots || '#2a1a1c'), bone = hex(look.accent || '#e8dcc0'),
      thread = hex(look.trim || '#4a3a34'), glow = hex(look.glow || '#ffd9a0'), W = [255, 255, 255], ash = [120, 104, 104];
    var C = {
      // [暗, 中, 亮, 反光]：朝上的面是「亮」那一階
      skin: [mul(skin, 0.5), mul(skin, 0.72), mul(skin, 0.94), mix(skin, W, 0.18)],
      skinD: [mix(skin, ash, 0.5).map(function (v) { return v * 0.5 | 0; }), mix(skin, ash, 0.5).map(function (v) { return v * 0.68 | 0; }), mix(skin, ash, 0.4).map(function (v) { return v * 0.84 | 0; }), mix(skin, ash, 0.3)],
      scalp: [mul(skin, 0.58), mul(skin, 0.82), mix(skin, W, 0.08), mix(skin, W, 0.34)],
      meat: [mul(meat, 0.42), mul(meat, 0.66), mul(meat, 0.95), mul(meat, 1.3)],
      limb: [mul(meat, 0.36), mul(meat, 0.58), mix(meat, dark, 0.2), mix(meat, skin, 0.3)],
      claw: [mul(dark, 0.8), mul(dark, 1.4), mul(dark, 2.1), mul(dark, 3)],
      bone: [mul(bone, 0.5), mul(bone, 0.74), mul(bone, 0.96), mix(bone, W, 0.5)],
      hair: [mul(hair, 0.55), mul(hair, 0.8), hair, mul(hair, 1.35)]
    };
    C.boneF = fixed(bone.slice()); C.boneD = fixed(mul(bone, 0.66)); C.thread = fixed(mul(thread, 0.6)); C.slit = fixed(mul(meat, 0.5)); C.wet = fixed(mix(meat, [255, 120, 100], 0.35)); C.eye = fixed(glow.slice()); C.eyeL = fixed(mix(glow, W, 0.5));
    C.socket = fixed([26, 14, 14]); C.tooth = fixed(mix(bone, W, 0.3));
    C.outline = [14, 8, 10];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 一隻真正的手臂：肩 sh → 反折的肘 el（高高架在後面、外側）→ 手 ha，末端三根骨爪朝 d 的方向張開 spread
  function arm(F, C, sh, el, ha, d, spread, s, pid, info) {
    F.tube(sh, el, 1.55, 1.15, C.limb, pid);
    F.ball(el, [1.5, 1.5, 1.5], C.bone, pid + 1);                                            // 頂出來的肘骨
    F.tube(el, ha, 1.2, 1.0, function (t) { return t > 0.7 ? C.claw : (t > 0.3 && t < 0.42 ? C.skin : C.limb); }, pid);      // 前臂上還黏著一圈皮
    F.ball(ha, [1.7, 1.6, 1.3], C.claw, pid + 2);
    d = norm(d);
    var sd = norm([-d[1], d[0], 0]);
    for (var i = -1; i <= 1; i++) {
      var dr = norm(along(d, sd, i * spread)), L = i ? 5 : 6, m = along(along(ha, sd, i * 1.1), dr, L * 0.55), tip = along(along(m, dr, L * 0.5), sd, -i * 0.7 * spread);
      F.tube(along(ha, sd, i * 1.1), m, 0.62, 0.55, C.bone, pid + 3); F.line(m, tip, C.boneF, pid + 3, 0.6);
      tip[2] -= 0.4; info.claws.push(tip);
    }
    info.hands.push(ha);
  }
  // 反折的腿：髖 → 往後頂的膝 → 往前踩的腳
  function leg(F, C, s, g, hip, pid) {
    F.tube(hip, g.k, 1.7, 1.3, C.limb, pid); F.ball(g.k, [1.3, 1.3, 1.3], C.bone, pid + 1);
    F.tube(g.k, g.a, 1.25, 0.95, function (t) { return t > 0.45 && t < 0.62 ? C.skinD : C.limb; }, pid);
    F.tube(g.a, [g.a[0] + 3, g.a[1] + s * 0.5, g.a[2] - 0.4], 1.05, 0.7, C.claw, pid + 1);
  }
  function legs(a, b) { return [{ k: [-4.4 + a * 0.55, -3.4, 7], a: [0.4 + a, -3.6, 1.6] }, { k: [-4.4 + b * 0.55, 3.4, 7], a: [0.4 + b, 3.6, 1.6] }]; }
  // 皮自己的一條空袖子：扁扁的、末端是軟掉的手指
  function sleeve(F, C, A, M, B, pid, info) {
    F.tube(A, M, 1.35, 1.15, C.skin, pid); F.tube(M, B, 1.1, 0.8, C.skinD, pid);
    var d = norm(sub(B, M)), sd = [-d[1], d[0], 0];
    for (var i = -1; i <= 1; i++) { var e = along(along(B, d, i ? 2 : 2.7), sd, i * 1.5); F.line(along(B, sd, i * 0.7), e, fixed(C.skin[2].slice()), pid, 0.6); F.dot(e, fixed(C.skin[1].slice()), pid, 0.7); }
    info.rag.push(along(B, d, 2.4));
  }
  // 裂縫：暗紅的肉，兩邊用黑線縫著；gap 裂多開（0 = 縫緊了）
  function seam(F, C, A, B, gap, stitches, pid) {
    var d = norm(sub(B, A)), sd = norm([-d[1], d[0], 0]), i;
    for (i = -gap; i <= gap + 0.01; i += 0.45) F.line(along(A, sd, i * 0.7), along(B, sd, i), Math.abs(i) < 0.3 && gap > 0.6 ? C.wet : C.slit, pid, 1.0);
    for (i = 0; i < stitches; i++) { var m = v3(A, B, (i + 0.5) / stitches); F.line(along(m, sd, -1 - gap), along(m, sd, 1 + gap), C.thread, pid, 1.7); }
  }
  // 頭：H 中心、turn 往旁邊歪多少、jaw 下巴裂開多少、bare = 臉皮掉了（撕皮之後：只剩肉和骨頭）
  function skull(F, C, H, turn, jaw, bare, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    F.tube(at(-2.2, 0, -0.6), at(2.8, 0, -0.4), 3.0, 2.4, bare ? C.meat : function (t, n) { return t < 0.52 && n[2] > -0.1 ? C.hair : C.scalp; }, 16);      // 拉長的頭，後半邊還黏著頭髮
    F.tube(at(2.4, 0, -1), at(4.6 + jaw * 0.6, 0, -2), 1.8, 1.2, bare ? C.bone : C.scalp, 17);           // 垂下來的臉
    if (jaw) { F.tube(at(3.2, -1.4 - jaw * 0.4, -1.6), at(6 + jaw, -1.2 - jaw * 0.5, -2), 0.7, 0.4, C.bone, 18); F.tube(at(3.2, 1.4 + jaw * 0.4, -1.6), at(6 + jaw, 1.2 + jaw * 0.5, -2), 0.7, 0.4, C.bone, 18);
      F.line(at(3.8, 0, -0.4), at(5.8 + jaw, 0, -1.2), C.slit, 18, 1.4); for (i = -1; i <= 1; i += 2) F.dot(at(5 + jaw * 0.6, i * 0.9, -1), C.tooth, 18, 2); }
    if (!bare) {
      // 後腦殘留的一撮撮長髮，往後面兩邊垂
      F.tube(at(-2.6, -1.5, 1), at(-7, -3.4, -2.4), 1.0, 0.35, C.hair, 19); F.tube(at(-2.8, 1.3, 1), at(-6.4, 3.4, -2.4), 0.9, 0.35, C.hair, 19); F.tube(at(-1, 2, 1), at(-3.4, 4.2, -2), 0.7, 0.3, C.hair, 19);
      F.line(at(3, 0.2, 2.6), at(0.4, 0, 2.8), C.slit, 20, 1); F.dot(at(2.2, 0.9, 2.4), C.thread, 20, 1.4); F.dot(at(1, -0.9, 2.4), C.thread, 20, 1.4);      // 額頭上縫起來的一道
    } else { F.line(at(2.4, 0, 2.2), at(-4, 0, 2), C.boneD, 20, 1); for (i = 0; i < 3; i++) F.dot(at(1.6 - i * 1.9, (i & 1 ? 1.2 : -1.2), 1.8), C.wet, 20, 1.2); }
    info.eyes = [at(4, -1.6, 0.4), at(4, 1.6, 0.4)];
    for (i = 0; i < 2; i++) { var e = info.eyes[i]; F.dot(at(3, i ? 1.6 : -1.6, 0.4), C.socket, 20, 2.4); F.dot(at(3.2, i ? 2.4 : -2.4, 0), C.socket, 20, 2.6); F.dot(e, C.eyeL, 20, 3.2); }
    info.head = at(0, 0, 2);
  }

  // ---------------------------------------------------------------- 姿勢
  // 手臂的寫法：[肘, 手, 爪子的方向, 張開]
  function rest(k, s) { return [[-5.4 - k * 0.4, s * (10.4 + k * 0.3), 25], [6.2 + k * 0.5, s * (9.4 - k * 0.3), 9], [1, -s * 0.22, 0], 0.34 + k * 0.1]; }
  function poseOf(i) {
    var P = { lean: 0, twist: 0, low: 0, legs: legs(0.6, -0.8), L: rest(0, -1), R: rest(0, 1), sway: 0, puff: 0, head: [5.6, 0, 2.6], turn: 0, jaw: 0, gap: 0.8, skin: 1 }, w, a;
    if (i < POSE.WALK) {
      w = i; P.L = rest([0, 0.6, 1.2, 0.6][w], -1); P.R = rest([0.8, 0.2, 0, 0.8][w], 1); P.sway = [0, 0.7, 1.2, 0.5][w]; P.turn = [0, 0.05, 0.42, 0.36][w]; P.head = [5.6, [0, 0, 0.8, 0.7][w], 2.6]; P.gap = [0.8, 0.95, 1.1, 0.95][w]; P.puff = [0, 0.3, 0.5, 0.2][w];
    } else if (i < POSE.LEFT) {
      w = i - POSE.WALK; a = (w + 0.25) / 6 * 6.2832; var sn = Math.sin(a), cs = Math.cos(a);
      P.legs = [{ k: [-4.6 + sn * 3, -3.4, 7 + Math.max(0, cs) * 1.5], a: [0.4 + sn * 6.2, -3.4, 1.6 + Math.max(0, cs) * 2.4] }, { k: [-4.6 - sn * 3, 3.4, 7 + Math.max(0, -cs) * 1.5], a: [0.4 - sn * 6.2, 3.4, 1.6 + Math.max(0, -cs) * 2.4] }];
      P.L = [[-6 - sn * 1.6, -10.6, 25], [5.4 - sn * 4.6, -9.6, 9], [1, 0.2, 0], 0.32]; P.R = [[-6 + sn * 1.6, 10.6, 25], [5.4 + sn * 4.6, 9.6, 9], [1, -0.2, 0], 0.32];
      P.lean = 1.2; P.twist = sn * 0.16; P.sway = -sn * 2.2; P.puff = 0.6; P.head = [6, sn * 0.7, 2.2]; P.turn = -sn * 0.14;
    } else if (i < POSE.POUNCE) {
      var right = i >= POSE.RIGHT, s = right ? 1 : -1; w = (i - POSE.LEFT) % 3;
      P.legs = right ? legs(-3, 3.6) : legs(3.6, -3); P.lean = [0.4, 2.6, 1.8][w]; P.twist = s * [0.42, -0.5, -0.32][w]; P.turn = -s * [0.1, -0.16, 0][w]; P.jaw = [0, 1, 0.5][w]; P.sway = -s * [1.4, -2.4, -1][w]; P.puff = [0.3, 1.1, 0.6][w]; P.gap = [0.9, 1.3, 1][w];
      var act = [[[-9.6, s * 9, 27], [-2.4, s * 14.8, 22], [0.5, s * 1, 0], 0.5], [[4.4, s * 10, 25], [14.6, s * 1.2, 15], [0.82, -s * 0.7, 0], 0.5], [[2, s * 9, 24], [11, -s * 5.4, 12], [0.4, -s * 1, 0], 0.36]][w];
      var off = [[-6.4, -s * 10.4, 24], [3.4, -s * 9.2, 10], [1, s * 0.2, 0], 0.3];
      if (right) { P.R = act; P.L = off; } else { P.L = act; P.R = off; }
    } else if (i < POSE.RUN) {
      w = i - POSE.POUNCE; P.lean = [-1.4, 4, 3][w]; P.low = [2, 1, 2][w]; P.jaw = [0.4, 1.6, 0.8][w]; P.legs = [legs(-2.4, -2), legs(-5.4, -4.6), legs(-2.4, -3)][w]; P.puff = [0.2, 1.6, 0.8][w]; P.gap = [0.8, 1.6, 1.2][w];
      P.L = [[[-9.6, -9.4, 27], [-4.6, -14.6, 25], [0.5, -0.9, 0], 0.55], [[4, -10.4, 25], [9.8, -5.6, 16], [1, 0.16, 0], 0.55], [[4, -9.4, 23], [10, -1.8, 9], [0.9, 0.5, 0], 0.3]][w];
      P.R = [[[-9.6, 9.4, 27], [-4.6, 14.6, 25], [0.5, 0.9, 0], 0.55], [[4, 10.4, 25], [9.8, 5.6, 16], [1, -0.16, 0], 0.55], [[4, 9.4, 23], [10, 1.8, 9], [0.9, -0.5, 0], 0.3]][w];
    } else if (i < POSE.DON) {
      // 四足：身體放低、拉長，手腳輪流往前抓地
      w = i - POSE.RUN; P.low = 9; P.quad = true; P.lean = [0, 2, 3, 1.4][w]; P.head = [7.4, 0, 1.4]; P.jaw = [0.3, 0.9, 1.2, 0.6][w]; P.puff = [0.8, 1.6, 2, 1.2][w]; P.sway = [1.2, -0.6, -1.4, 0.8][w]; P.gap = [1, 1.3, 1.5, 1.2][w];
      var hf = [1.6, 9, 13.4, 7][w], hb = [3.6, -7.6, -12.6, -3][w];
      P.L = [[-2 + hf * 0.24, -11.6, 17], [hf, -7.2, 1.8], [1, -0.1, 0], 0.4]; P.R = [[-2.8 + hf * 0.24, 11.6, 17], [hf - 2.2, 7.2, 1.8], [1, 0.1, 0], 0.4];
      P.legs = [{ k: [-9 + hb * 0.16, -5.4, 9], a: [-3 + hb * 0.8, -4.8, 1.6] }, { k: [-9 + hb * 0.16, 5.4, 9], a: [-4.4 + hb * 0.8, 4.8, 1.6] }];
    } else if (i < POSE.SHED) {
      w = i - POSE.DON; P.don = w; P.skin = 0; P.legs = legs(1, -1.4); P.lean = [0.6, -1, 0, 0.6][w]; P.head = [4.2, 0, 2]; P.turn = [0.1, 0, 0, -0.2][w];
      P.L = [[[0, -11.6, 24], [10.4, -5.4, 18], [1, 0.3, 0], 0.2], [[-2, -11.4, 26], [5.4, -7.4, 33], [0.6, 0.7, 0], 0.2], [[-5.4, -11, 25], [0.4, -8.4, 28], [0.1, 1, 0], 0.2], [[-5, -11.4, 24], [3.6, -6.2, 21], [0.4, 0.9, 0], 0.2]][w];
      P.R = [[[0, 11.6, 24], [10.4, 5.4, 18], [1, -0.3, 0], 0.2], [[-2, 11.4, 26], [5.4, 7.4, 33], [0.6, -0.7, 0], 0.2], [[-5.4, 11, 25], [0.4, 8.4, 28], [0.1, -1, 0], 0.2], [[-5, 11.4, 24], [3.6, 6.2, 21], [0.4, -0.9, 0], 0.2]][w];
    } else if (i < POSE.MIMIC) {
      w = i - POSE.SHED; P.shed = w; P.skin = w === 2 ? 0 : 1; P.legs = legs(2.2, -2.8); P.lean = [0.8, -1.6, -1][w]; P.jaw = [0.6, 2, 2.4][w]; P.gap = [1.4, 3, 0][w]; P.head = [4.6, 0, [2, 3.4, 3.6][w]]; P.puff = [0.4, 2.4, 0][w]; P.sway = 0;
      P.L = [[[-1, -11, 24], [5, -2, 25], [0, 1, 0], 0.4], [[-4.4, -11.4, 27], [3.4, -15, 25], [0.4, -1, 0], 0.5], [[-6.4, -10.6, 27], [-1.4, -15.2, 24], [-0.1, -1, 0], 0.6]][w];
      P.R = [[[-1, 11, 24], [5, 2, 25], [0, -1, 0], 0.4], [[-4.4, 11.4, 27], [3.4, 15, 25], [0.4, 1, 0], 0.5], [[-6.4, 10.6, 27], [-1.4, 15.2, 24], [-0.1, 1, 0], 0.6]][w];
    } else if (i < POSE.FALL) {
      w = i - POSE.MIMIC; P.lean = -0.6; P.head = [4, w ? 0.5 : -0.5, 3.6]; P.turn = w ? 0.34 : -0.2; P.jaw = w ? 2.6 : 1.2; P.L = [[-3, -11.2, 25], [7, -4.6, 22], [0.5, 0.9, 0], 0.4]; P.R = rest(0.6, 1); P.gap = 1.1; P.sway = w ? 1 : -0.6;
    } else {
      w = i - POSE.FALL;
      if (w === 0) { P.lean = -2.6; P.twist = 0.4; P.jaw = 1.8; P.turn = -0.5; P.L = [[-8, -11, 25], [-1, -16, 20], [0.4, -1, 0], 0.6]; P.R = [[-7, 11, 26], [2, 14, 22], [0.6, 0.8, 0], 0.6]; P.puff = 1.4; P.gap = 1.5; }
      else { P.low = 8; P.lean = 1.6; P.legs = [{ k: [4.4, -4, 3], a: [-3.4, -4.6, 1.4] }, { k: [3.4, 4, 3], a: [-4.6, 4.6, 1.4] }]; P.L = [[0, -11.4, 14], [9.6, -9.4, 2], [1, 0, 0], 0.5]; P.R = [[-1, 11.4, 14], [8.4, 10, 2], [1, 0.1, 0], 0.5]; P.head = [6, 0.6, 0.4]; P.turn = 0.4; P.jaw = 1; P.gap = 1.8; }
    }
    return P;
  }
  function drawStand(F, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 20 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s, q = P.quad ? 1 : 0;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    var hip = [P.lean * 0.4 - (q ? 8 : 2.4), 0, 11 - low * 0.35];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; leg(F, C, s, P.legs[i], [hip[0], s * 2, hip[2] - 1], 2 + i * 2); }
    // 瘦長的身體：骨盆、腰、胸廓
    F.tube(hip, up(-1.6, 0, -2), 2.8, 3.3, C.meat, 7);
    F.ball(up(0, 0, -1.4), [3.8, 4.7, 3.4], C.meat, 8);
    if (P.skin) {
      // 披著的皮：肩膀上皺成一團的皮、背上裂開一道縫，下緣撕成長短不一的碎片，兩條空袖子
      for (i = 0; i < 5; i++) {
        var k = i - 2, L = [7, 9.4, 8, 10.4, 6.4][i] + P.puff * 1.6, A = up(-2.4, k * 1.7, -2.2), B = [hip[0] - (q ? 1 : 0) - L * 0.62, k * (2 + P.puff * 0.7) + P.sway * (0.7 + (i & 1) * 0.5), Math.max(2, 6 - low * 0.4 + P.puff * 1.8)];
        F.tube(A, B, 1.6, 0.6, function (t, n) { return Math.abs(n[1]) > 0.8 || t > 0.86 ? C.skinD : C.skin; }, 9 + (i & 1)); info.rag.push(B);
      }
      F.ball(up(-0.6, -2.5 - P.gap * 0.3, 0.2), [3.9, 2.5, 2.3], C.skin, 11); F.ball(up(-0.6, 2.5 + P.gap * 0.3, 0.2), [3.9, 2.5, 2.3], C.skin, 12);
      seam(F, C, up(2.2, 0, 1.8), up(-6, 0, 0), P.gap, 4, 13);
      for (i = 0; i < 4; i++) F.dot(up(1 - i * 1.9, 0, 2.2 - i * 0.4), i & 1 ? C.boneD : C.boneF, 13, 1.5);      // 裂縫裡的脊骨
      for (i = 0; i < 2; i++) {
        s = i ? 1 : -1; if (P.shed === 1) { sleeve(F, C, up(-1, s * 5, 0), up(-3, s * 10, 3), up(-1, s * 14.4, 6), 14 + i, info); continue; }
        sleeve(F, C, up(-1.6, s * 5.2, -0.6), up(-6.2 - P.puff, s * (7.2 + P.puff * 0.5) + P.sway * 0.5, -5 + P.puff), up(-11.2 - P.puff * 1.4, s * 6.2 + P.sway * 1.3, -10 + low * 0.5 + P.puff * 2), 14 + i, info);
      }
    } else {
      // 沒有皮：肋骨和脊骨露在外面
      F.line(up(2.4, 0, 1.6), [hip[0] - 1, 0, hip[2] + 2.8], C.boneD, 13, 1.8);
      for (i = 0; i < 4; i++) { F.dot(up(1.6 - i * 1.9, 0, 2), C.boneF, 13, 2.6); for (s = -1; s <= 1; s += 2) { F.line(up(1.4 - i * 1.8, s * 0.8, 1.6), up(0.4 - i * 1.8, s * (4.2 - i * 0.5), -0.2), C.boneF, 13, 1.4); } }
      F.dot(up(0.4, -2, 1.4), C.wet, 13, 1); F.dot(up(-2.4, 1.7, 1), C.wet, 13, 1);
    }
    var H = up(P.head[0], P.head[1], P.head[2]);
    F.tube(up(1.4, 0, 0.4), [H[0] - 1.4, H[1], H[2] - 1], 1.7, 1.5, P.skin ? C.skinD : C.meat, 15);      // 往前伸的長脖子
    skull(F, C, H, P.turn, P.jaw, !P.skin, info);
    arm(F, C, up(0.4, -4.6, 0), P.L[0].map(function (v, j) { return j === 2 ? v - low : v + (j ? 0 : P.lean * 0.5); }), [P.L[1][0] + P.lean * 0.6, P.L[1][1], q ? P.L[1][2] : Math.max(2, P.L[1][2] - low)], P.L[2], P.L[3], -1, 22, info);
    arm(F, C, up(0.4, 4.6, 0), P.R[0].map(function (v, j) { return j === 2 ? v - low : v + (j ? 0 : P.lean * 0.5); }), [P.R[1][0] + P.lean * 0.6, P.R[1][1], q ? P.R[1][2] : Math.max(2, P.R[1][2] - low)], P.R[2], P.R[3], 1, 28, info);
    if (P.don !== undefined) held(F, C, P.don, info);
    if (P.shed === 2) for (i = 0; i < 5; i++) {                                               // 撕碎的皮往外飛
      var an = i * 1.2566 + 0.5, r = 12.5 + (i & 1) * 3, c = [Math.cos(an) * r - 2, Math.sin(an) * r, 12]; F.tube(c, [c[0] + Math.cos(an + 1) * 3.4, c[1] + Math.sin(an + 1) * 3.4, 10], 1.6, 0.7, i & 1 ? C.skinD : C.skin, 40 + i); info.rag.push(c);
    }
    info.spine = up(-2, 0, 2);
  }
  // 正要穿上的那一張皮：0 拎在身前（整個人形軟軟地垂著）、1 舉過頭頂、2 套下來蓋住頭和肩、3 往下扯平
  function held(F, C, w, info) {
    var i, s, y = [18, 34, 33, 27][w], x = [12, 6, 2.4, 0.6][w];
    function flap(A, B, a, b) { F.tube(A, B, a, b, function (t, n) { return Math.abs(n[1]) > 0.8 ? C.skinD : C.skin; }, 44); info.rag.push(B); }
    if (w < 2) {
      F.ball([x + 2.6, 0, y], [2.4, 2.2, 1.6], C.scalp, 45); F.dot([x + 3.2, -0.9, y + 1.6], C.socket, 46, 1); F.dot([x + 3.2, 0.9, y + 1.6], C.socket, 46, 1); F.tube([x + 1, 0, y + 0.6], [x - 0.6, 0, y], 0.9, 0.6, C.hair, 46);
      flap([x, 0, y - 1], [x - (w ? 9 : 4), 0, y - 4], 3.6, 2.2);
      for (i = 0; i < 2; i++) { s = i ? 1 : -1; flap([x, s * 3, y - 1], [x + (w ? -2 : 3), s * (w ? 8.6 : 8), y - 3], 1.4, 0.8); flap([x - (w ? 8 : 3), s * 1.6, y - 4], [x - (w ? 14 : 6), s * 3.4, y - 6], 1.5, 0.8); }
    } else {
      F.ball([x + 3, 0, y - 1], [w === 2 ? 4.6 : 3.4, w === 2 ? 4.4 : 3.1, 2.4], C.scalp, 45); seam(F, C, [x + 5, 0, y + 1.2], [x - 0.6, 0, y + 1.2], 0.3, 3, 46);
      for (i = 0; i < 5; i++) { s = i - 2; flap([x - 0.4, s * 2, y - 2], [x - (w === 2 ? 6 : 9.4) - (i & 1) * 1.6, s * (w === 2 ? 3.4 : 2.6), y - 7], 2.2, 0.8); }
    }
  }
  // 倒下的後三格：往前趴、攤平，最後身體化掉，只剩一張皮
  function drawFall(F, C, w, info) {
    var i, s, B = [4, 2, 0.6][w];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      if (w < 2) { leg(F, C, s, { k: [-10, s * (4.6 + w), 2 + B], a: [-15.6, s * (3 + w * 2), 1.4] }, [-5, s * 2, 3 + B], 2 + i * 2); arm(F, C, [3, s * 4.4, 3 + B], [5 + w, s * (11.6 + w * 0.8), 5 + B - w * 2], [13 + w, s * (7.6 + w * 1.4), 1.8], [1, s * 0.1, 0], 0.5 + w * 0.2, s, i ? 28 : 22, info); }
      sleeve(F, C, [1, s * 5, 3], [-1 + w * 2, s * (9.6 + w * 0.6), 2], [3 + w * 3, s * (13.4 + w * 0.7), 1.4], 14 + i, info);
      F.tube([-7, s * 2.4, 2], [-15 - w * 0.6, s * (4.2 + w * 0.8), 1.4], 2.1, 1.0, C.skinD, 9 + i);
    }
    F.tube([4, 0, 2.6 + B], [-7.6, 0, 2.2 + B * 0.8], 4.3, 3.2, w === 2 ? C.skinD : C.skin, 11);
    seam(F, C, [3.6, 0, 6.6 + B * 1.4], [-7, 0, 5 + B], [1.8, 2.2, 2.6][w], w === 2 ? 0 : 3, 13);
    if (w < 2) { for (i = 0; i < 5; i++) F.dot([2.6 - i * 2, 0, 7 + B * 1.4], C.boneF, 13, 2.4); skull(F, C, [9.4, w ? 0.6 : 0, 3 + B], w ? 0.7 : 0.3, 1.4, false, info); }
    else {                                                                                  // 空的臉皮：眼洞和嘴是黑的
      F.ball([9.6, 0.8, 2], [3.4, 2.9, 1.2], C.scalp, 16); F.dot([10.8, -0.6, 3], C.socket, 20, 1.6); F.dot([10.8, 2, 3], C.socket, 20, 1.6); F.line([12.2, 0, 2], [12.2, 1.6, 2], C.socket, 20, 1.6);
      F.tube([7, 0, 2.6], [3.6, -4.4, 2], 1.0, 0.4, C.hair, 19); F.tube([7, 1.6, 2.6], [4, 5.4, 2], 1.0, 0.4, C.hair, 19); info.head = [9.6, 0.8, 3];
    }
    info.spine = [-2, 0, 6];
  }

  /*
   * 產生整張圖集。回傳的 data 是 RGBA（寬 POSES × 48、高 8 × 48）。
   */
  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), head = [], infoAll = [];
    for (var dir = 0; dir < 8; dir++) {
      head.push([]); infoAll.push([]);
      for (var pose = 0; pose < POSES; pose++) {
        var F = new Frame(dir * Math.PI / 4), info = { head: null, eyes: null, claws: [], hands: [], rag: [], spine: null }, x, y, i, j, k;
        if (pose >= POSE.FALL + 2) drawFall(F, C, pose - POSE.FALL - 2, info); else drawStand(F, C, pose, info);
        // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗，才分得出皮、手臂和頭
        var shade = new Uint8Array(N);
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
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1;      // 外框
          }
        }
        var pt = function (p) { return p ? F.px(p) : null; }, pts = function (a) { return a ? a.map(pt) : null; };
        head[dir].push(pt(info.head));
        infoAll[dir].push({ head: pt(info.head), eyes: pts(info.eyes), claws: pts(info.claws), hands: pts(info.hands), rag: pts(info.rag), spine: pt(info.spine) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, run 四足奔行, swing { step 第幾段, k 做到幾成 0 ~ 1 }, don 穿皮做到幾成 0 ~ 1, shed 撕皮之後幾秒, mimic 學舌之後幾秒, fall 倒下幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, fr = function (per, n) { return ((t / per) | 0) % n; };
    if (s.fall !== undefined && s.fall !== null) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.24 ? 1 : (s.fall < 0.4 ? 2 : (s.fall < 1 ? 3 : 4))));
    if (s.don !== undefined && s.don !== null) return POSE.DON + Math.max(0, Math.min(3, (s.don * 4) | 0));
    if (s.shed !== undefined && s.shed !== null && s.shed < 0.4) return POSE.SHED + (s.shed < 0.06 ? 0 : (s.shed < 0.16 ? 1 : 2));
    if (s.run) return POSE.RUN + fr(0.055, 4);
    if (s.swing) return [POSE.LEFT, POSE.RIGHT, POSE.POUNCE][s.swing.step % 3] + (s.swing.k < 0.32 ? 0 : (s.swing.k < 0.68 ? 1 : 2));
    if (s.mimic !== undefined && s.mimic !== null && s.mimic < 0.6) return POSE.MIMIC + fr(0.09, 2);
    if (s.moving) return POSE.WALK + (s.phase !== undefined ? ((s.phase | 0) % 6 + 6) % 6 : fr(0.09, 6));
    return POSE.IDLE + [0, 0, 1, 0, 1, 2, 3, 2][fr(0.3, 8)];
  }

  // kit：畫法的工具（V0.21 public/js/yulefiend.js 也用同一套）
  return { kit: { Frame: Frame, hex: hex, mul: mul, mix: mix, fixed: fixed, along: along, norm: norm, sub: sub, v3: v3, hash: hash }, build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
