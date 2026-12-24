/*
 * PIXEL ARENA - 環繞世界之蛇的角色圖（V0.19，角色資料 look.head = 'serpent' ＋ look.tall；測試用角色「環繞世界之蛇」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是原創的：
 *   一個嬌小的少女，披著過大的深藍披風（下緣鑲青綠邊），深藍長髮披在披風上、髮尾轉青綠，豎瞳，臉頰和手臂上有細小的鱗片，長靴。
 *   平常看不到尾巴：腳下的影子是一條盤繞的巨蛇（coil()，另外一組逐格畫的剪影，由 public/js/leviathan.js 畫在影子那一層）。
 * 做法和 public/js/skinwalker.js 一樣：把身體拆成立體的形狀，擺好姿勢，朝 8 個方向各從正上方投影一次，高的蓋住低的，再打光、描框。
 * 每一格姿勢都是重新擺、重新畫的（不是把同一張圖平移或縮放）。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Serpent.build(look) 回傳（格式和 PA.Tall.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢] = 頭的中心,
 *     info[方向][姿勢] = { head, eyes [兩隻眼睛], hands [左, 右], foot 踢出去的腳尖（踹的姿勢才有）, tips [髮尾…] } }
 * PA.Serpent.coil(方向, 第幾格) 回傳影子的剪影 { n: 邊長, a: Uint8Array（0 = 沒有、1 = 邊、2 = 身體） }，中心是她的腳下。
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：skin 膚色、hair 頭髮、lining 髮尾、coat 披風、trim 鑲邊、boots 長靴、accent 鱗片、glow 豎瞳。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Serpent = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來）
  var UP = 0, LIFT = 7, RING = 14;                   // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條和名字抬高多少、身邊的圈畫多大
  /*
   * 姿勢（圖集的欄）：
   *   0 ~ 5 站著（呼吸、頭髮和披風飄、眨眼）　6 ~ 13 走路（八格）
   *   14 ~ 17 右腳踹（收腿、蹬出去、踩滿、收回）　18 ~ 21 左腳踹
   *   22 ~ 26 揮動巨尾（抬手、舉到最高、往下指、指著、放下）
   *   27 ~ 32 倒下（往後一晃、跪下、側倒、趴下、攤平、披風蓋住）
   */
  var POSE = { IDLE: 0, WALK: 6, KICKR: 14, KICKL: 18, POINT: 22, FALL: 27 }, POSES = 33;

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
    var skin = hex(look.skin || '#f0d9cc'), hair = hex(look.hair || '#23427e'), tip = hex(look.lining || '#37c2ad'), coat = hex(look.coat || '#1c2f66'), trim = hex(look.trim || '#3fb8a8'),
      boot = hex(look.boots || '#16203f'), scale = hex(look.accent || '#57d8c0'), glow = hex(look.glow || '#c8f26a'), W = [255, 255, 255];
    function ramp(c, a, b, k, d) { return [mul(c, a), mul(c, b), mul(c, k), mix(c, W, d)]; }
    var C = {
      // [暗, 中, 亮, 反光]：朝上的面是「亮」那一階
      skin: ramp(skin, 0.6, 0.8, 0.97, 0.3), coat: [mul(coat, 0.4), mul(coat, 0.6), mul(coat, 0.84), mul(coat, 1.02)], coatD: [mul(coat, 0.3), mul(coat, 0.42), mul(coat, 0.56), mul(coat, 0.7)],
      trim: ramp(trim, 0.5, 0.72, 0.95, 0.3), boot: [mul(boot, 0.7), mul(boot, 1.1), mul(boot, 1.6), mul(boot, 2.3)], cuff: ramp(trim, 0.4, 0.58, 0.8, 0.12), hem: ramp(mix(coat, trim, 0.45), 0.5, 0.75, 1, 0.12)
    };
    // 頭髮沿著長度變色：0 深藍 → 1 青綠（分六階，像素才不會糊成漸層）
    C.hair = [];
    for (var i = 0; i < 6; i++) { var k = Math.max(0, (i - 2) / 3), c = mix(mul(hair, 1.06), tip, k); C.hair.push([mul(c, 0.55), mul(c, 0.8), mul(c, 1.08), mul(c, 1.2)]); }
    C.hairT = [mul(hair, 0.7), mul(hair, 1), mul(hair, 1.32), mul(hair, 1.5)]; C.hairL = fixed(mul(hair, 0.56)); C.scaleP = ramp(scale, 0.5, 0.7, 0.92, 0.3); C.bootT = ramp(boot, 1, 1.5, 2.1, 0.32);
    C.shine = fixed(mix(hair, [170, 215, 255], 0.55)); C.scaleF = fixed(scale.slice()); C.scaleD = fixed(mul(scale, 0.66)); C.eye = fixed(glow.slice()); C.eyeL = fixed(mix(glow, W, 0.55)); C.slit = fixed([14, 24, 30]);
    C.white = fixed([240, 248, 244]); C.blush = fixed(mix(skin, [230, 120, 120], 0.35)); C.lid = fixed(mul(skin, 0.62)); C.skinF = fixed(mul(skin, 0.95)); C.clasp = fixed(mix(trim, W, 0.45));
    C.outline = [8, 12, 26];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 一塊布：fn(a 左右 0 ~ 1, t 上下 0 ~ 1) → 位置；mat(a, t, n) → 調色盤。法線用旁邊兩點算
  function cloth(F, fn, na, nt, mat, pid) {
    for (var i = 0; i <= na; i++) for (var j = 0; j <= nt; j++) {
      var a = i / na, t = j / nt, P = fn(a, t), n = norm(cross(sub(fn(Math.min(1, a + 0.02), t), fn(Math.max(0, a - 0.02), t)), sub(fn(a, Math.min(1, t + 0.04)), fn(a, Math.max(0, t - 0.04)))));
      if (n[2] < 0) n = scl(n, -1);
      var pal = mat(a, t, n); if (pal) F.put(P, pal, n, pid);
    }
  }
  // 過大的披風：從脖子往外撐開的一圈，前面開一道口。o = { c 中心 [f, r], top 肩膀高, hem 下緣高, sway, puff 撐開多少, ph 皺褶的相位, open 前面開多大（弧度）, back 往後拖多長 }
  function cape(F, C, o) {
    var half = Math.PI - o.open;
    function fn(a, t) {
      var phi = (a * 2 - 1) * half, bk = Math.cos(phi), e = t * t * 0.35 + t * 0.65;
      var fold = Math.sin(phi * 5 + o.ph) * 0.75 * t + Math.sin(phi * 9 - o.ph * 1.7) * 0.35 * t;
      var R = 3.1 + (6.3 + o.puff * 1.3 + (bk > 0 ? bk * o.back : bk * 0.6) + fold) * e;
      return [o.c[0] - Math.cos(phi) * R * 0.98 - (bk > 0 ? bk * t * 0.6 : 0), o.c[1] + Math.sin(phi) * R * 1.08 + o.sway * t * t * (0.4 + Math.max(0, bk)), o.top + (o.hem - o.top) * (t * 0.55 + t * t * 0.45) + fold * 0.8];
    }
    cloth(F, fn, 132, 30, function (a, t) {
      var phi = (a * 2 - 1) * half, f = Math.sin(phi * 5 + o.ph);
      if (t > 0.92) return C.trim;
      if (t > 0.8 && t < 0.86) return C.hem;
      if (a < 0.022 || a > 0.978) return C.trim;
      return f < -0.45 && t > 0.3 ? C.coatD : C.coat;
    }, 10);
    cloth(F, function (a, t) { var phi = (a * 2 - 1) * 2.5, R = 2.4 + t * 2.5; return [o.c[0] - Math.cos(phi) * R, o.c[1] + Math.sin(phi) * R * 1.12, o.top + 1.9 - t * 0.5]; }, 60, 8, function (a, t) { return t > 0.72 ? C.trim : C.coat; }, 11);      // 立起來的大領子
  }
  // 一條腿：髖 → 膝 → 腳，長靴到膝蓋上面，靴口一圈鑲邊
  function leg(F, C, hip, k, a, toe, pid, bare) {
    F.tube(hip, k, 1.5, 1.45, function (t) { return t > 0.5 ? (t < 0.72 ? C.cuff : C.boot) : (bare ? C.skin : C.coatD); }, pid);
    F.tube(k, a, bare ? 1.75 : 1.5, 1.35, bare ? function (t) { return t < 0.12 ? C.skin : (t < 0.3 ? C.cuff : C.boot); } : C.boot, pid);
    F.ball(a, [1.7, 1.7, 1.5], C.boot, pid + 1); F.tube(a, along(a, toe, 2.8), 1.55, 1.3, C.bootT, pid + 1);
  }
  // 一隻手臂：肩 → 肘 → 手。袖口外的前臂上有細鱗
  function arm(F, C, sh, el, ha, pid, info, point) {
    F.tube(sh, el, 1.45, 1.4, C.coat, pid);
    F.tube(el, ha, 1.35, 0.95, function (t, n) { return t < 0.24 ? C.trim : (n[2] > 0.1 && Math.floor(t * 9) % 2 === 0 && t < 0.85 ? C.scaleP : C.skin); }, pid + 1);
    F.ball(ha, [1.2, 1.2, 1.1], C.skin, pid + 2);
    if (point) { var d = norm(sub(ha, el)); F.tube(ha, along(ha, d, 2.8), 0.55, 0.45, C.skin, pid + 2); }
    info.hands.push(ha);
  }
  // 頭：H 中心、turn 歪多少、blink、sway 髮尾往旁邊飄多少、flow 頭髮往後拖多長、drop 髮尾多低
  function skull(F, C, H, turn, blink, sway, flow, drop, ph, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i, s;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    F.ball(at(2.2, 0, -0.2), [4.6, 4.1, 4.0], C.skin, 16);                                                     // 臉
    F.ball(at(-1.1, 0, 0.5), [4.4, 4.8, 4.5], C.hairT, 17);      // 頭髮蓋住頭頂
    // 齊眉的瀏海：一撮一撮，中間分開
    [[-3.1, -0.4], [-1.7, 0.5], [-0.35, 0.9], [1.1, 0.7], [2.4, 0.1], [3.5, -0.9]].forEach(function (b, k) { F.tube(at(0.4, b[0] * 0.8, 3.9), at(2.5 + b[1] * 1.1, b[0] * 1.08, 3.2), 1.0, 0.45, k & 1 ? C.hair[1] : C.hairT, 18 + (k & 1)); });
    for (i = 0; i < 2; i++) {                                                                                   // 臉旁邊兩束長髮，垂到胸前
      s = i ? 1 : -1; F.tube(at(1.2, s * 3.9, 1.2), at(1.9, s * 5.1, -4), 1.15, 1.0, C.hair[1], 20); F.tube(at(1.9, s * 5.1, -4), at(1.2 + flow * 0.1, s * 5.3 + sway * 0.3, -8.4), 1.0, 0.45, function (t) { return C.hair[t < 0.4 ? 3 : (t < 0.75 ? 4 : 5)]; }, 20);
    }
    // 披在披風上的長髮：七束，越往後越往青綠走，髮尾各自飄
    for (i = 0; i < 7; i++) {
      var k = i - 3, w1 = Math.sin(ph + i * 1.3) * 0.8, L = flow + [-3, -1, 0.6, 1.6, 0.4, -1.4, -3.2][i];
      var A = at(-3.2 + Math.abs(k) * 0.5, k * 1.0, 0.9 - Math.abs(k) * 0.5), M = at(-5.6 - L * 0.34, k * 1.2 + sway * 0.35 + w1 * 0.4, -2.6 - Math.abs(k) * 0.3), B = at(-6 - L * 1.02 - (i & 1 ? 1.4 : 0), k * 1.9 + sway + w1, drop - 0.4 * Math.abs(k));
      F.tube(A, M, 1.5, 1.3, C.hair[i & 1 ? 0 : 1], 21);
      F.tube(M, B, 1.25, 0.35, function (t) { return C.hair[Math.min(5, (i & 1 ? 0 : 1) + Math.floor(t * 5.4))]; }, 21);
      if (i) { var A1 = at(-4.4 + Math.abs(k - 0.5) * 0.5, (k - 0.5) * 1.0, 1), M1 = at(-5.6 - L * 0.34, (k - 0.5) * 1.2 + sway * 0.35, -2.4); F.line(A1, M1, C.hairL, 21, 1.6); F.line(M1, v3(M1, at(-6 - L, (k - 0.5) * 1.75 + sway + w1, drop), 0.62), C.hairL, 21, 1.6); }      // 一束一束之間的暗線
      if (i & 1) info.tips.push(B);
    }
    for (i = -3; i <= 3; i++) if (i !== 1) F.dot(at(-1.2 - i * i * 0.16, i * 0.95, 4.8), C.shine, 17, 1.2);                // 頭頂的一圈光
    info.eyes = [];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var e = at(5.1, s * 1.75, 1.6);
      F.dot(at(4.2, s * 1.75, 2), blink ? C.skinF : C.slit, 23, 3); F.dot(e, blink ? C.lid : C.eyeL, 23, 3.4); F.dot(at(5.1, s * 2.7, 1), blink ? C.lid : C.eye, 23, 3);
      F.dot(at(4.1, s * 3.7, 0.6), C.scaleF, 23, 2.6); F.dot(at(3.2, s * 4.0, 0), C.scaleD, 23, 2.4); F.dot(at(6.1, s * 2.4, 0), C.blush, 23, 2.4);                // 臉頰的細鱗
      info.eyes.push(e);
    }
    info.head = at(0, 0, 3);
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i) {
    // legs：[膝, 腳踝, 腳尖方向]，左、右；L、R：手臂 [肘, 手]
    var P = {
      T: [0, 0], twist: 0, low: 0, H: [0.9, 0, 0], turn: 0, blink: 0, sway: 0, flow: 11, drop: -9.6, ph: 0, puff: 0, back: 2.4, open: 0.72, capePh: 0.4, csway: 0, kick: null, point: 0,
      legs: [[[0.4, -2.1, 5.2], [0.3, -2.3, 1.5], [1, -0.12, 0]], [[0.4, 2.1, 5.2], [0.3, 2.3, 1.5], [1, 0.12, 0]]],
      L: [[2.4, -5.3, 11.6], [6, -3.2, 10]], R: [[2.4, 5.3, 11.6], [6, 3.2, 10]]
    }, w, a, s;
    if (i < POSE.WALK) {
      w = i; a = w / 6 * 6.2832; P.low = [0, 0.15, 0.4, 0.5, 0.35, 0.1][w]; P.sway = Math.sin(a) * 1.5; P.ph = a; P.capePh = 0.4 + Math.sin(a) * 0.5; P.puff = [0, 0.2, 0.45, 0.5, 0.3, 0.1][w]; P.csway = Math.sin(a - 0.8) * 0.8; P.blink = w === 5 ? 1 : 0;
      P.L[1] = [6 - P.low, -3.2 + P.low * 0.6, 10]; P.R[1] = [6 - P.low, 3.2 - P.low * 0.6, 10];
    } else if (i < POSE.KICKR) {
      w = i - POSE.WALK; a = w / 8 * 6.2832; var sn = Math.sin(a), cs = Math.cos(a);
      P.legs = [[[0.8 + sn * 3, -2.2, 5.4 + Math.max(0, cs) * 1.4], [0.2 + sn * 6.4, -2.2, 1.5 + Math.max(0, cs) * 2.4], [1, 0, 0]], [[0.8 - sn * 3, 2.2, 5.4 + Math.max(0, -cs) * 1.4], [0.2 - sn * 6.4, 2.2, 1.5 + Math.max(0, -cs) * 2.4], [1, 0, 0]]];
      P.T = [0.9, sn * 0.35]; P.twist = sn * 0.13; P.H = [1.3, 0, Math.abs(cs) * 0.5]; P.turn = -sn * 0.08; P.sway = -Math.sin(a - 0.7) * 2.2; P.flow = 11 + cs * 0.5; P.drop = -8.6 + Math.abs(sn); P.ph = a; P.puff = 0.5 + Math.abs(sn) * 0.4; P.back = 4; P.capePh = 0.4 + sn * 0.9; P.csway = -sn * 1.6;
      P.L = [[1.8 - sn * 2, -5.4, 11.6], [4.8 - sn * 3.6, -4.8, 9.6]]; P.R = [[1.8 + sn * 2, 5.4, 11.6], [4.8 + sn * 3.6, 4.8, 9.6]];
    } else if (i < POSE.POINT) {
      s = i >= POSE.KICKL ? -1 : 1; w = (i - POSE.KICKR) % 4;
      // 收腿、蹬出去（整條腿伸直、身體往後仰）、踩滿（披風被風壓往後掀）、收回
      var kn = [[4.8, s * 1.8, 10.5], [7.4, s * 0.9, 11.2], [8.2, s * 0.6, 11], [5, s * 1.6, 8]][w], an = [[3, s * 1.8, 6.6], [14.4, s * 0.5, 11.6], [16.6, s * 0.3, 11.2], [6.8, s * 1.8, 4]][w];
      P.kick = { s: s, k: kn, a: an, toe: norm([0.35, 0, w === 1 || w === 2 ? 1 : 0.1]) };
      P.legs = [[[-0.6, -s * 2.1, 5.2], [-1.6, -s * 2.5, 1.5], [0.9, -s * 0.4, 0]]];
      P.T = [[-0.4, 0], [-2.8, 0], [-3.2, 0], [-1, 0]][w]; P.twist = -s * [0.12, 0.34, 0.4, 0.16][w]; P.H = [[1.4, 0, 0], [0.4, 0, -0.6], [0.3, 0, -0.6], [1, 0, 0]][w]; P.turn = s * [0, 0.2, 0.24, 0.1][w];
      P.sway = s * [0.8, -2, -2.8, -1][w]; P.flow = [9.4, 9.8, 9.8, 11][w]; P.drop = [-9, -5.4, -4.4, -7][w]; P.ph = w * 1.4; P.puff = [0, 1.2, 1.7, 0.9][w]; P.back = [2, 3.4, 3.7, 3.4][w]; P.open = [0.72, 0.95, 1.05, 0.85][w]; P.capePh = 0.4 + w * 0.8; P.csway = -s * [0, 1.4, 2, 1][w];
      P.L = [[0, -6.8, 13], [2.6, -8.6 - (s < 0 ? 0 : 1.2) - w * 0.5, 13]]; P.R = [[0, 6.8, 13], [2.6, 8.6 + (s < 0 ? 1.2 : 0) + w * 0.5, 13]];
    } else if (i < POSE.FALL) {
      w = i - POSE.POINT; P.point = 1;
      P.R = [[[2.4, 5.6, 16], [5, 5.6, 21]], [[2.2, 5, 19.6], [4, 4.6, 26]], [[4.4, 4, 16], [10.6, 1.8, 13.6]], [[4.6, 3.8, 14.6], [11, 1.4, 11.4]], [[3.4, 4.8, 12.6], [8.2, 3, 10.4]]][w];
      P.L = [[1.6, -5.6, 11.6], [4.6, -4.6, 9.6]]; P.twist = [0.1, 0.16, -0.24, -0.26, -0.1][w]; P.turn = [0.04, 0.1, -0.06, -0.04, 0][w]; P.H = [[0.8, 0, 0.3], [0.2, 0, 0.8], [1.8, 0, -0.2], [1.8, 0, -0.3], [1.2, 0, 0]][w];
      P.sway = [0.6, 1.4, -2, -2.6, -1][w]; P.flow = [9.6, 9.8, 11.4, 12, 10.4][w]; P.drop = [-9, -7.6, -5, -5.4, -8][w]; P.ph = w * 1.1; P.puff = [0.3, 0.8, 1.6, 1.3, 0.5][w]; P.back = [2.4, 2.8, 4.2, 4, 3][w]; P.capePh = 0.4 + w * 0.7; P.csway = [0.4, 0.8, -1.4, -1.8, -0.6][w];
    } else {
      w = i - POSE.FALL;
      P.T = [[-2.2, 0], [-0.4, 0.4]][w]; P.low = [0.6, 7][w]; P.H = [[-0.6, 0.4, 0.2], [2.4, 0.6, -1]][w]; P.turn = [0.3, 0.45][w]; P.blink = 1; P.sway = [2, 1][w]; P.flow = [8.4, 9][w]; P.drop = [-5, -8][w]; P.puff = [1.2, 1.4][w]; P.back = [3, 3.4][w]; P.csway = [1.2, 0.6][w]; P.capePh = 1.4 + w;
      P.legs = [[[0.8, -2.6, 4.6 - w * 2], [2.6 - w * 7, -3, 1.4], [1, -0.3, 0]], [[1.6, 2.6, 4.6 - w * 2], [3 - w * 7, 3.2, 1.4], [1, 0.3, 0]]];
      P.L = [[1, -6.6, 13 - w * 5], [3.4, -9.4 + w * 2, 14 - w * 10]]; P.R = [[2, 6.4, 13 - w * 5], [5, 8.6 - w * 3, 13 - w * 8]];
    }
    return P;
  }
  function drawStand(F, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.T[0], P.T[1], 15.6 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, L;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    var hip = [P.T[0] * 0.5, 0, 8.6 - low * 0.8];
    for (i = 0; i < P.legs.length; i++) { L = P.legs[i]; leg(F, C, [hip[0], L[0][1] * 0.8, hip[2]], L[0], L[1], L[2], 2 + i * 2); }
    if (P.kick) { L = P.kick; leg(F, C, [hip[0] + 1, L.s * 1.6, hip[2] + 1], L.k, L.a, L.toe, 6, true); info.foot = along(L.a, [1, 0, 0], 2); }
    F.tube(hip, up(0, 0, -1), 2.5, 2.8, C.coatD, 8); F.ball(up(0, 0, -0.4), [2.7, 3.7, 2.4], C.coat, 9);
    cape(F, C, { c: [T[0] - 0.6, T[1]], top: T[2] + 1.4, hem: Math.max(1.6, 5.4 - low * 0.5 + P.puff * 1.8), sway: P.csway, puff: P.puff, ph: P.capePh, open: P.open, back: P.back });
    F.dot(up(3.2, 0, 1.2), C.clasp, 12, 2); F.dot(up(3.2, 0.9, 1), C.clasp, 12, 2);                              // 領口的扣子
    skull(F, C, up(P.H[0], P.H[1], 5.4 + P.H[2]), P.turn + P.twist * 0.4, P.blink, P.sway, P.flow, P.drop, P.ph, info);
    function pt(v) { return [v[0] + P.T[0] * 0.8, v[1], Math.max(1.4, v[2] - low * 0.4)]; }
    arm(F, C, up(0.6, -3.7, 0), pt(P.L[0]), pt(P.L[1]), 26, info, false);
    arm(F, C, up(0.6, 3.7, 0), pt(P.R[0]), pt(P.R[1]), 30, info, !!P.point);
  }
  // 倒下的後四格：側倒、趴下、攤平、披風慢慢蓋下來
  function drawFall(F, C, w, info) {
    var k = [0, 1, 1.5, 2][w], i, B = [5, 2.8, 1.6, 1.2][w];
    for (i = 0; i < 2; i++) { var s = i ? 1 : -1; leg(F, C, [-4.4, s * 1.7, 2.6], [-8 - k * 0.4, s * (2.6 + k * 0.4), 2.4], [-11.6 - k * 0.7, s * (2.2 + k * 0.8), 1.5], [-1, s * 0.3, 0], 2 + i * 2); }
    F.tube([-4.4, 0, 2.6], [2, 0.3, 2.4 + B * 0.4], 2.6, 2.9, C.coatD, 8);
    cloth(F, function (a, t) {
      var phi = (a * 2 - 1) * 2.7, f = Math.sin(phi * 5 + w * 0.8) * 0.8 * t, R = 2 + (7.4 + k * 0.9 + Math.max(0, Math.cos(phi)) * (3 + k) + f) * t;
      return [0.6 - Math.cos(phi) * R, 0.4 + Math.sin(phi) * R * 1.14, 2 + B * (1 - t) + Math.abs(f) * 0.5 + (w === 0 ? Math.sin(a * 6) * t * 1.4 : 0)];
    }, 140, 30, function (a, t) { return t > 0.92 ? C.trim : (t > 0.8 && t < 0.86 ? C.hem : (Math.sin((a * 2 - 1) * 13.5 + w * 0.8) < -0.4 && t > 0.25 ? C.coatD : C.coat)); }, 10);
    skull(F, C, [5.6 + k * 0.4, 0.5 + k * 0.3, 3.6 + B * 0.5], 0.5 + k * 0.12, 1, 2 - k * 0.5, 6.4 + k * 1.2, -2.2 - B * 0.2, w, info);
    arm(F, C, [3, -3.6, 3 + B * 0.4], [6.4, -7, 2.6], [10 + k * 0.4, -7.6, 1.6], 26, info, false); arm(F, C, [3, 3.8, 3 + B * 0.4], [5, 8, 2.6], [8, 10.2 + k * 0.3, 1.6], 30, info, false);
  }

  /*
   * 影子：一條盤起來的巨蛇，圍著她的腳下繞兩圈半，頭探在她面對的那一邊（方向 dir）。12 格一輪：身體一節一節往前滑、呼吸一樣鼓起來又縮回去，偶爾吐信。
   * 每一格都是重新算的剪影。身體中間隔著空隙，才看得出一圈一圈。
   */
  var COIL = 12, CN = 100;
  // z = 放大幾倍、sq = 上下壓扁成幾成（站立的角色圖用；不給就是原本的樣子）
  function coil(dir, fr, z, sq) {
    if (z) return coilBig(dir, fr, z, sq || 1);
    var a = new Uint8Array(CN * CN), c = CN / 2, th = dir * Math.PI / 4, ph = fr / COIL * 6.2832, i, j, x, y, TURN = 2.15 * 6.2832, n = 620, tongue = fr === 7 || fr === 8 || fr === 10;
    function blob(px, py, r, v) {
      var r2 = r * r; for (y = Math.max(0, Math.floor(py - r)); y <= Math.min(CN - 1, py + r); y++) for (x = Math.max(0, Math.floor(px - r)); x <= Math.min(CN - 1, px + r); x++) {
        var dx = x + 0.5 - px, dy = y + 0.5 - py, i2 = y * CN + x; if (dx * dx + dy * dy <= r2 && a[i2] < v) a[i2] = v;
      }
    }
    var pts = [];
    for (i = 0; i <= n; i++) {                         // 從最裡面的尾巴尖繞到外圈的脖子
      var s = i / n, an = th - 0.8 - TURN * (1 - s), R = 8 + 24 * s + Math.sin(an * 3 + ph) * (0.4 + s * 0.9), w = 0.6 + 3.1 * Math.min(1, s * 1.9) + Math.sin(s * 34 - ph * 2) * 0.4 * s;
      pts.push([c + Math.cos(an) * R, c + Math.sin(an) * R, w]);
    }
    var last = pts[n], hA = th + Math.sin(ph) * 0.1, hx = c + Math.cos(hA) * (35 + Math.sin(ph) * 1.2), hy = c + Math.sin(hA) * (35 + Math.sin(ph) * 1.2);
    for (i = 1; i <= 26; i++) { var k = i / 26, q = 1 - k, mx = c + Math.cos(th - 0.2) * 33, my = c + Math.sin(th - 0.2) * 33; pts.push([last[0] * q * q + 2 * mx * q * k + hx * k * k, last[1] * q * q + 2 * my * q * k + hy * k * k, last[2] - k * 0.9]); }
    for (i = 0; i < pts.length; i++) blob(pts[i][0], pts[i][1], pts[i][2] + 0.4, 1);
    for (i = 0; i < pts.length; i++) blob(pts[i][0], pts[i][1], pts[i][2] - 0.6, 2);
    var fa = hA + 0.12 + Math.sin(ph) * 0.12, cf = Math.cos(fa), sf = Math.sin(fa);                                  // 三角形的頭
    for (i = 0; i <= 10; i++) { var hw = [2.8, 4.2, 5.4, 6, 6, 5.6, 4.9, 4.1, 3.4, 2.7, 1.9][i]; for (j = -1; j <= 1; j += 0.1) { var X = hx + cf * (i - 3) * 0.95 - sf * hw * j, Y = hy + sf * (i - 3) * 0.95 + cf * hw * j; if (X >= 0 && Y >= 0 && X < CN && Y < CN) a[(Y | 0) * CN + (X | 0)] = Math.abs(j) > 0.85 ? 1 : 2; } }
    for (j = -1; j <= 1; j += 2) { var ex = hx + cf * 1.6 - sf * j * 2.6, ey = hy + sf * 1.6 + cf * j * 2.6; if (ex > 0 && ey > 0 && ex < CN && ey < CN) a[(ey | 0) * CN + (ex | 0)] = 3; }      // 兩隻眼睛（3）
    if (tongue) for (i = 0; i < 5; i++) for (j = -1; j <= 1; j += 2) { var tw = i > 2 ? (i - 2) * 0.8 * j : 0, tx = hx + cf * (7 + i) - sf * tw, ty = hy + sf * (7 + i) + cf * tw; if (tx >= 0 && ty >= 0 && tx < CN && ty < CN) a[(ty | 0) * CN + (tx | 0)] = 2; }
    return { n: CN, a: a };
  }

  // 同一條蛇畫大一點：邊緣重新算過，不是把小圖拉大
  function coilBig(dir, fr, z, sq) {
    var s = coil(dir, fr), n = Math.ceil(CN * z), a = new Uint8Array(n * n), c = CN / 2, x, y, i, j;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var u = (x + 0.5 - n / 2) / z + c - 0.5, v = (y + 0.5 - n / 2) / z / sq + c - 0.5, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, on = 0, dk = 0;
      if (x0 < 0 || y0 < 0 || x0 >= CN - 1 || y0 >= CN - 1) continue;
      for (j = 0; j < 2; j++) for (i = 0; i < 2; i++) { var q = s.a[(y0 + j) * CN + x0 + i], w = (i ? fx : 1 - fx) * (j ? fy : 1 - fy); if (q) on += w; if (q > 1) dk += w; }
      if (on > 0.5) a[y * n + x] = dk > 0.5 ? 2 : 1;
    }
    for (i = 0; i < CN * CN; i++) if (s.a[i] === 3) { x = Math.round((i % CN + 0.5 - c) * z + n / 2); y = Math.round((Math.floor(i / CN) + 0.5 - c) * z * sq + n / 2); for (j = 0; j < 4; j++) if (x + (j & 1) < n && y + (j >> 1) < n) a[(y + (j >> 1)) * n + x + (j & 1)] = 3; }
    return { n: n, a: a };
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
        var F = new Frame(dir * Math.PI / 4), info = { head: null, eyes: null, hands: [], tips: [], foot: null }, x, y, i, j, k;
        if (pose >= POSE.FALL + 2) drawFall(F, C, pose - POSE.FALL - 2, info); else drawStand(F, C, pose, info);
        // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗，才分得出頭髮、披風和手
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
        infoAll[dir].push({ head: pt(info.head), eyes: pts(info.eyes), hands: pts(info.hands), tips: pts(info.tips), foot: pt(info.foot) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步）, kick { left 左腳, k 做到幾成 0 ~ 1 }, point 抬手之後幾秒, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, fr = function (per, n) { return ((t / per) | 0) % n; };
    if (s.fall !== undefined && s.fall !== null) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.24 ? 1 : (s.fall < 0.36 ? 2 : (s.fall < 0.5 ? 3 : (s.fall < 0.8 ? 4 : 5)))));
    if (s.kick) return (s.kick.left ? POSE.KICKL : POSE.KICKR) + (s.kick.k < 0.3 ? 0 : (s.kick.k < 0.42 ? 1 : (s.kick.k < 0.78 ? 2 : 3)));
    if (s.point !== undefined && s.point !== null && s.point < 0.5) return POSE.POINT + (s.point < 0.06 ? 0 : (s.point < 0.15 ? 1 : (s.point < 0.22 ? 2 : (s.point < 0.42 ? 3 : 4))));
    if (s.moving) return POSE.WALK + (s.phase !== undefined ? ((s.phase | 0) % 8 + 8) % 8 : fr(0.075, 8));
    var b = fr(0.22, 23); return POSE.IDLE + (b === 22 ? 5 : b % 6 === 5 ? 0 : b % 6);
  }

  return { build: build, pick: pick, coil: coil, COIL: COIL, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
