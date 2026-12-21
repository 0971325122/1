/*
 * PIXEL ARENA - 重甲騎士的角色圖（V0.9.4，角色資料 look.knight；測試用角色「品牌經理」）
 *
 * 和 public/js/tall.js（狼之時刻的 48×48）同一種畫法：從斜上方看的全身，8 個方向、程式產生、沒有外部圖片——
 * 把身體和手上的巨錘拆成立體的形狀，擺好姿勢之後朝 8 個方向各投影一次，近的蓋住遠的，再照光的方向分成暗、中、亮、反光四階，最後描外框。
 * 巨錘比人還高、揮起來伸得很遠，所以格子比較大（104×104），而且錘子直接畫在角色圖裡（武器資料的 body: true），揮擊、砸地都是姿勢。
 * 跟 tall.js 不一樣的地方：這裡只算每個形狀的「表面」（一圈一圈的點），不是把整塊體積掃一遍，形狀多、格子大也算得快。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Knight.build(look) 回傳
 *   { cell: 104, ax, ay（玩家的位置在格子裡的哪一點 = 兩腳中間）, mid（身體中段的高度，預覽置中用）, span（整個人大約多高）,
 *     poses, dirs: 8, w, h, data（RGBA，寬 poses × 104、高 8 × 104）, solid（同樣大小，1 = 有畫東西：做全白的剪影、外圈的金光用）,
 *     info[方向][姿勢] = { head 頭頂（尖角的根部）, hammer 錘頭的中心, hand 左手, chest 胸口 }（那一格裡的位置 [x, y]）,
 *     head[方向][姿勢]（= info 的 head；頭像和預覽用，和 tall.js 同一個欄位） }
 * public/js/sprites.js 把 data 貼到 canvas 上；public/js/gilded.js 照 POSE 挑姿勢、照 info 放錘頭的拖尾和電弧。
 *
 * 座標：f 往前、r 往右、u 往上（單位大約是像素；腳底 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 顏色照 look：coat 甲、accent 金線與金飾、glow 輪廓和發光的細節、lining 披風內襯。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Knight = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 104, AX = 52, AY = 72, N = CELL * CELL;
  var SC = 0.9;                                      // 整個人的大小（模型高 42 → 畫出來大約 32 px，尖角再往上 9 px）
  var TILT = 58 * Math.PI / 180;                     // 鏡頭從正上方往下壓幾度（和 tall.js 一樣）
  var CY = Math.cos(TILT), CZ = Math.sin(TILT);      // 畫面的 y = 地面的 y × CY − 高度 × CZ
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.55, LY = 0.32, LZ = 0.77;              // 光的方向（從左上、偏鏡頭這一邊照過來）
  /*
   * 姿勢（圖集的欄）：
   *   0、1 站著（巨錘立在身邊；1 是吸氣）　2 ~ 5 走路（單手提著錘）
   *   6 舉過頭（往下砸的預備）、7 砸在身前的地上　8 往右後方拉開（橫掃的預備）、9 掃到左前方
   *   10 伸手（施放：左手往前伸，右手把錘立在身後）
   *   11 衝鋒：錘舉在肩上、12 衝鋒：錘砸在身前　13 躍起：錘高舉過頭、14 下墜：錘往下揮　15 落地：蹲低、錘頭砸在地上
   */
  var POSE = { IDLE: 0, IDLE2: 1, WALK: 2, OVER_UP: 6, OVER_DOWN: 7, SWEEP_BACK: 8, SWEEP_FRONT: 9, CAST: 10, CHARGE_UP: 11, CHARGE_DOWN: 12, VAULT_UP: 13, VAULT_DOWN: 14, LAND: 15 }, POSES = 16;
  var SHAFT = 50;                                    // 錘柄多長（握把底端到錘頭中心）：站著的時候錘頭比頭冠的尖角還高

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function fixed(c) { c.fix = true; return c; }      // 不打光的顏色（發光的線、眼睛）
  function lerp(a, b, k) { return a + (b - a) * k; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function scl(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function along(a, d, k) { return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function v3(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function hash(a, b, c) { var h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // 跟 d 垂直的兩個單位向量
  function basis(d) {
    var a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = norm(cross(d, a)), e2 = cross(d, e1);
    return [e1, e2];
  }

  // ---------------------------------------------------------------- 一格的畫布：顏色、深度（近的蓋住遠的）、是哪一節（描內框用）
  function Frame(th) {
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.d = new Float32Array(N); this.c = new Uint8Array(N * 3); this.p = new Uint8Array(N);
    for (var i = 0; i < N; i++) this.d[i] = -1e9;
  }
  // 模型裡的一個點 → 這一格的像素 [x, y]（不管有沒有在格子裡）
  Frame.prototype.px = function (P) {
    var X = (P[0] * this.cs - P[1] * this.sn) * SC, Y = (P[0] * this.sn + P[1] * this.cs) * SC;
    return [Math.floor(AX + X), Math.floor(AY + Y * CY - P[2] * SC * CZ)];
  };
  // pal：[暗, 中, 亮, 反光]（照光挑一階）或不打光的單一顏色（pal.fix）；n 是那一點朝外的方向。two = 兩面都看得到的薄片：背對鏡頭就翻面、改用 back
  Frame.prototype.put = function (P, pal, n, pid, bias, back) {
    var X = (P[0] * this.cs - P[1] * this.sn) * SC, Y = (P[0] * this.sn + P[1] * this.cs) * SC, Z = P[2] * SC;
    var x = Math.floor(AX + X), y = Math.floor(AY + Y * CY - Z * CZ);
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    var i = y * CELL + x, d = Y * CZ + Z * CY + (bias || 0);
    if (d <= this.d[i]) return;
    var c;
    if (pal.fix) c = pal;
    else {
      var nX = n[0] * this.cs - n[1] * this.sn, nY = n[0] * this.sn + n[1] * this.cs, nZ = n[2];
      if (back && nY * CZ + nZ * CY < 0) { nX = -nX; nY = -nY; nZ = -nZ; pal = back; }
      var l = nX * LX + nY * LY + nZ * LZ;
      c = pal[l > 0.86 ? 3 : (l > 0.42 ? 2 : (l < -0.12 ? 0 : 1))];
    }
    this.d[i] = d; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pid;
  };
  // 一節管子（兩頭是圓的，兩頭可以不一樣粗）：A → B。mat 可以是調色盤，或 (t 沿著管子 0~1, n 朝外的方向, P) → 調色盤
  Frame.prototype.tube = function (A, B, ra, rb, mat, pid) {
    var ax = sub(B, A), L = len(ax), isFn = typeof mat === 'function';
    if (L < 1e-5) { this.ball(A, [ra, ra, ra], mat, pid); return; }
    var d = scl(ax, 1 / L), e = basis(d), e1 = e[0], e2 = e[1], nT = Math.max(1, Math.ceil(L / ST)), i, j, k;
    for (i = 0; i <= nT; i++) {
      var t = i / nT, C = along(A, d, L * t), rad = ra + (rb - ra) * t, nA = Math.max(6, Math.ceil(6.2832 * rad / ST));
      for (j = 0; j < nA; j++) {
        var an = 6.2832 * j / nA, ca = Math.cos(an), sa = Math.sin(an), n = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa], P = along(C, n, rad);
        var pal = isFn ? mat(t, n, P) : mat;
        if (pal) this.put(P, pal, n, pid);
      }
    }
    // 兩頭的圓頂
    for (k = 0; k < 2; k++) {
      var R = k ? rb : ra, O = k ? B : A, sg = k ? 1 : -1, nL = Math.max(2, Math.ceil(1.5708 * R / ST));
      if (R < 0.15) { this.put(O, isFn ? (mat(k, scl(d, sg), O) || mat(k, e1, O)) : mat, scl(d, sg), pid); continue; }
      for (i = 1; i <= nL; i++) {
        var la = 1.5708 * i / nL, rr = R * Math.cos(la), off = R * Math.sin(la) * sg, nA2 = Math.max(4, Math.ceil(6.2832 * rr / ST));
        for (j = 0; j < nA2; j++) {
          var a2 = 6.2832 * j / nA2, c2 = Math.cos(a2), s2 = Math.sin(a2);
          var n2 = norm([e1[0] * c2 * rr + e2[0] * s2 * rr + d[0] * off, e1[1] * c2 * rr + e2[1] * s2 * rr + d[1] * off, e1[2] * c2 * rr + e2[2] * s2 * rr + d[2] * off]);
          var P2 = along(O, n2, R), pal2 = isFn ? mat(k, n2, P2) : mat;
          if (pal2) this.put(P2, pal2, n2, pid);
        }
      }
    }
  };
  // 橢圓球：中心 C、三個方向的半徑 R = [f, r, u]。mat：調色盤，或 (n, P) → 調色盤
  Frame.prototype.ball = function (C, R, mat, pid) {
    var isFn = typeof mat === 'function', mx = Math.max(R[0], R[1], R[2]), nL = Math.max(4, Math.ceil(3.1416 * mx / ST)), i, j;
    for (i = 0; i <= nL; i++) {
      var la = -1.5708 + 3.1416 * i / nL, cl = Math.cos(la), sl = Math.sin(la), nA = Math.max(1, Math.ceil(6.2832 * mx * cl / ST));
      for (j = 0; j < nA; j++) {
        var lo = 6.2832 * j / nA, q = [cl * Math.cos(lo), cl * Math.sin(lo), sl];
        var P = [C[0] + R[0] * q[0], C[1] + R[1] * q[1], C[2] + R[2] * q[2]], n = norm([q[0] / R[0], q[1] / R[1], q[2] / R[2]]);
        var pal = isFn ? mat(n, P) : mat;
        if (pal) this.put(P, pal, n, pid);
      }
    }
  };
  // 方塊：中心 C、三個互相垂直的單位向量 ax、半長 h = [a, b, c]。mat (第幾面 0~5, 那一面上的座標 s、t 各 −1 ~ 1) → 調色盤
  Frame.prototype.box = function (C, ax, h, mat, pid) {
    for (var f = 0; f < 6; f++) {
      var k = f >> 1, sg = (f & 1) ? 1 : -1, i1 = (k + 1) % 3, i2 = (k + 2) % 3, n = scl(ax[k], sg), O = along(C, ax[k], h[k] * sg);
      var n1 = Math.max(1, Math.ceil(2 * h[i1] / ST)), n2 = Math.max(1, Math.ceil(2 * h[i2] / ST)), a, b;
      for (a = 0; a <= n1; a++) for (b = 0; b <= n2; b++) {
        var s = -1 + 2 * a / n1, t = -1 + 2 * b / n2, P = along(along(O, ax[i1], h[i1] * s), ax[i2], h[i2] * t), pal = mat(f, s, t);
        if (pal) this.put(P, pal, n, pid);
      }
    }
  };
  // 薄片（披風、下襬）：fn(s, t) → 點（s、t 各 0 ~ 1）；兩面都看得到（front、back 兩個調色盤，可以是 (s, t) → 調色盤，回傳 null = 那一塊是破的）
  Frame.prototype.sheet = function (fn, ns, nt, front, back, pid) {
    var isFn = typeof front === 'function', i, j, w = nt + 1, pts = new Array((ns + 1) * w);
    for (i = 0; i <= ns; i++) for (j = 0; j <= nt; j++) pts[i * w + j] = fn(i / ns, j / nt);      // 每個點只算一次，朝外的方向用隔壁的點差出來
    for (i = 0; i <= ns; i++) for (j = 0; j <= nt; j++) {
      var s = i / ns, t = j / nt, pal = isFn ? front(s, t) : front;
      if (!pal) continue;
      var n = norm(cross(sub(pts[Math.min(ns, i + 1) * w + j], pts[Math.max(0, i - 1) * w + j]), sub(pts[i * w + Math.min(nt, j + 1)], pts[i * w + Math.max(0, j - 1)])));
      this.put(pts[i * w + j], pal, n, pid, 0, typeof back === 'function' ? (back(s, t) || pal) : (back || pal));
    }
  };
  // 一顆、一條不打光的細節（金線、眼睛）：bias 讓它浮在表面上
  Frame.prototype.dot = function (P, col, pid, bias) { this.put(P, col.fix ? col : fixed(col.slice()), [0, 0, 1], pid || 99, bias === undefined ? 1.0 : bias); };
  Frame.prototype.line = function (A, B, col, pid, bias) {
    var n = Math.ceil(len(sub(B, A)) / 0.4) || 1;
    for (var i = 0; i <= n; i++) this.dot(v3(A, B, i / n), col, pid, bias);
  };

  // ---------------------------------------------------------------- 姿勢
  /*
   * 一個姿勢的資料（左 = r 負的那一邊）：
   *   lean 上身往前傾多少、bob 上身整個上下移多少、twist 肩膀轉多少（正 = 左肩往前）、head { f, u 頭的位移 }、
   *   leg[0 左, 1 右] { k 膝蓋, a 腳踝, t 腳尖 }、
   *   ham { g 右手握在哪裡（模型座標）, d 錘柄的方向（從握把底端指向錘頭）, grip 右手離握把底端多遠, two 左手握在右手前面多遠（0 = 左手不握）, roll 錘頭繞著錘柄轉多少 }、
   *   lh 左手的位置（左手不握錘的時候）、cape 披風往後飄多遠、capeUp 披風往上揚多少、skirt 下襬往後飄多遠、sway 披風往旁邊甩多少
   */
  function standLeg(s, ff) { ff = ff || 0; return { k: [0.5 + ff * 0.4, s * 2.1, 11.6], a: [-0.5 + ff, s * 2.2, 2.0], t: [2.7 + ff, s * 2.5, 1.0] }; }
  function walkLegs(i) {
    var fwd = function (s) { return { k: [3.1, s * 2.1, 11.9], a: [4.0, s * 2.2, 2.2], t: [7.0, s * 2.4, 1.8] }; };
    var back = function (s) { return { k: [-1.0, s * 2.1, 11.2], a: [-4.6, s * 2.2, 3.0], t: [-2.2, s * 2.4, 1.0] }; };
    var lift = function (s) { return { k: [2.6, s * 2.1, 12.8], a: [-0.6, s * 2.2, 4.6], t: [2.2, s * 2.4, 3.0] }; };
    var plant = function (s) { return standLeg(s, 0.2); };
    return i === 0 ? [fwd(-1), back(1)] : (i === 1 ? [plant(-1), lift(1)] : (i === 2 ? [back(-1), fwd(1)] : [lift(-1), plant(1)]));
  }
  function poseOf(i) {
    var P = {
      lean: 0, bob: 0, twist: 0, head: { f: 0, u: 0 }, leg: [standLeg(-1), standLeg(1)],
      ham: { g: [1.6, 11.2, 27.0], d: norm([0.02, 0.03, 1]), grip: 26.9, two: 0, roll: 0 },      // 立在身邊：握把底端著地，手往旁邊伸出去扶著
      lh: [1.2, -5.6, 21.5], cape: 3.2, capeUp: 0, skirt: 1.6, sway: 0
    }, w;
    if (i === POSE.IDLE2) { P.bob = 0.5; P.lh = [1.2, -5.8, 21.8]; P.cape = 3.6; P.ham.g = [1.6, 11.2, 27.5]; P.ham.grip = 27.4; }
    else if (i >= POSE.WALK && i < POSE.WALK + 4) {      // 走路：錘斜斜提在身邊，握把離地
      w = i - POSE.WALK; P.leg = walkLegs(w); P.bob = (w & 1) ? 0.5 : -0.4; P.lean = 0.9;
      P.twist = w === 0 ? 0.1 : (w === 2 ? -0.1 : 0); P.sway = w === 0 ? 1.2 : (w === 2 ? -1.2 : 0); P.cape = 6.4; P.skirt = 3.6;
      P.ham = { g: [3.0 + (w === 0 ? 0.8 : (w === 2 ? -0.8 : 0)), 9.6, 26.0 + P.bob], d: norm([0.14, 0.05, 1]), grip: 22.5, two: 0, roll: 0 };
      P.lh = [w === 0 ? -1.6 : (w === 2 ? 3.2 : 0.8), -5.8, 21.4];
    } else if (i === POSE.OVER_UP) {                     // 舉過頭：錘頭在頭頂後上方
      P.lean = -1.6; P.bob = 0.6; P.cape = 2.4; P.capeUp = 0.6;
      P.leg = [{ k: [2.6, -2.2, 11.2], a: [2.2, -2.4, 2.0], t: [5.2, -2.8, 1.0] }, { k: [-0.8, 2.3, 11.2], a: [-2.8, 2.5, 2.0], t: [0.2, 3.0, 1.0] }];
      P.ham = { g: [-0.6, 3.2, 38.0], d: norm([-0.34, 0.12, 0.93]), grip: 19, two: 6, roll: 0.4 };
    } else if (i === POSE.OVER_DOWN) {                   // 砸在身前的地上：整個人往前壓
      P.lean = 5.6; P.bob = -3.2; P.head.f = 0.8; P.head.u = -0.6; P.cape = 7.5; P.capeUp = 3.2; P.skirt = 3.2;
      P.leg = [{ k: [4.6, -2.3, 10.2], a: [4.0, -2.5, 2.0], t: [7.0, -2.9, 1.0] }, { k: [-0.4, 2.3, 10.4], a: [-4.4, 2.5, 2.4], t: [-1.6, 3.0, 1.0] }];
      P.ham = { g: [8.4, 2.6, 19.5], d: norm([1, -0.02, -0.5]), grip: 15, two: 6, roll: 0 };
    } else if (i === POSE.SWEEP_BACK) {                  // 橫掃的預備：錘拉到右後方
      P.lean = 0.6; P.bob = -0.8; P.twist = -0.42; P.cape = 3.6; P.sway = -2.4;
      P.leg = [{ k: [2.6, -2.4, 11.0], a: [2.4, -2.8, 2.0], t: [5.4, -3.2, 1.0] }, { k: [-0.6, 2.6, 10.8], a: [-2.6, 3.0, 2.0], t: [0.2, 3.8, 1.0] }];
      P.ham = { g: [-0.8, 6.6, 24.5], d: norm([-0.52, 0.84, 0.14]), grip: 15, two: 6, roll: 1.1 };
    } else if (i === POSE.SWEEP_FRONT) {                 // 掃到左前方
      P.lean = 2.4; P.bob = -1.4; P.twist = 0.5; P.head.f = 0.4; P.cape = 6.0; P.sway = 3.2; P.skirt = 2.6;
      P.leg = [{ k: [1.0, -2.6, 10.8], a: [-0.6, -3.0, 2.0], t: [2.2, -3.8, 1.0] }, { k: [3.4, 2.4, 10.6], a: [3.0, 2.6, 2.0], t: [6.0, 2.6, 1.0] }];
      P.ham = { g: [6.6, -1.6, 23.5], d: norm([0.82, -0.56, -0.08]), grip: 15, two: 6, roll: 1.1 };
    } else if (i === POSE.CAST) {                        // 伸手：左手往前伸、五指張開，右手把錘立在身後
      P.lean = 0.8; P.twist = 0.3; P.head.f = 0.3; P.cape = 4.6; P.capeUp = 0.8;
      P.leg = [{ k: [2.8, -2.2, 11.2], a: [2.6, -2.4, 2.0], t: [5.6, -2.8, 1.0] }, { k: [-0.6, 2.4, 11.2], a: [-2.6, 2.6, 2.0], t: [0.2, 3.2, 1.0] }];
      P.ham = { g: [-1.6, 10.4, 27.0], d: norm([-0.1, 0.05, 1]), grip: 25.5, two: 0, roll: 0.5 };
      P.lh = [11.0, -2.4, 31.5];
    } else if (i === POSE.CHARGE_UP || i === POSE.CHARGE_DOWN) {      // 衝鋒：上身壓低大步往前，錘一下舉在肩上、一下砸在身前
      var up = i === POSE.CHARGE_UP;
      P.lean = up ? 3.6 : 6.4; P.bob = up ? -1.6 : -3.4; P.head.f = 0.8; P.head.u = -0.4; P.cape = 12; P.capeUp = 4.2; P.skirt = 5.4;
      P.leg = up ? [{ k: [5.4, -2.2, 10.8], a: [6.0, -2.3, 2.4], t: [9.0, -2.5, 1.8] }, { k: [-2.0, 2.2, 9.6], a: [-7.2, 2.3, 5.2], t: [-9.6, 2.4, 3.2] }]
        : [{ k: [-2.0, -2.2, 9.6], a: [-7.2, -2.3, 5.2], t: [-9.6, -2.4, 3.2] }, { k: [5.4, 2.2, 10.8], a: [6.0, 2.3, 2.4], t: [9.0, 2.5, 1.8] }];
      P.ham = up ? { g: [1.6, 4.0, 36.5], d: norm([-0.3, 0.2, 0.93]), grip: 20, two: 6, roll: 0.5 } : { g: [8.0, 2.4, 20.0], d: norm([1, 0, -0.48]), grip: 15, two: 6, roll: 0 };
    } else if (i === POSE.VAULT_UP) {                    // 躍起：兩腿收起來，錘高舉過頭往後拉滿
      P.lean = -2.2; P.bob = 1.0; P.head.f = -0.4; P.head.u = 0.4; P.cape = 6.0; P.capeUp = -3.0; P.skirt = 2.0;
      P.leg = [{ k: [4.6, -2.3, 14.6], a: [0.6, -2.4, 8.0], t: [3.0, -2.6, 6.2] }, { k: [3.0, 2.3, 13.0], a: [-3.0, 2.4, 8.6], t: [-1.4, 2.6, 6.2] }];
      P.ham = { g: [-2.0, 2.2, 38.5], d: norm([-0.56, 0.06, 0.83]), grip: 21, two: 6, roll: 0.4 };
    } else if (i === POSE.VAULT_DOWN) {                  // 下墜：整個人往前撲，錘往下揮，披風往上翻
      P.lean = 6.0; P.bob = -1.4; P.head.f = 1.0; P.head.u = -0.8; P.cape = 6.0; P.capeUp = 10; P.skirt = 1.0;
      P.leg = [{ k: [2.4, -2.3, 12.4], a: [-3.4, -2.4, 7.4], t: [-5.6, -2.6, 5.0] }, { k: [-1.0, 2.3, 11.6], a: [-6.8, 2.4, 8.4], t: [-9.0, 2.6, 6.4] }];
      P.ham = { g: [8.0, 2.4, 27.0], d: norm([0.8, -0.02, -0.6]), grip: 15, two: 6, roll: 0 };
    } else if (i === POSE.LAND) {                        // 落地：單膝蹲低，錘頭砸在身前的地上
      P.lean = 5.2; P.bob = -6.2; P.head.f = 0.8; P.head.u = -1.0; P.cape = 5.4; P.capeUp = 2.0; P.skirt = 2.4;
      P.leg = [{ k: [5.6, -2.6, 8.6], a: [4.2, -2.8, 2.0], t: [7.2, -3.2, 1.0] }, { k: [1.6, 2.8, 5.6], a: [-4.8, 3.0, 2.2], t: [-6.6, 3.2, 0.9] }];
      P.ham = { g: [7.4, 2.4, 14.6], d: norm([1, -0.02, -0.36]), grip: 15, two: 6, roll: 0 };
    }
    return P;
  }

  // 兩節的手臂、腿：知道肩膀和手，手肘放在哪裡（pole = 手肘偏向哪一邊）
  function elbowOf(sh, hand, pole, L) {
    var ax = sub(hand, sh), d = len(ax), m = v3(sh, hand, 0.5);
    if (d >= 2 * L - 0.01) return m;
    var u = scl(ax, 1 / (d || 1)), p = sub(pole, scl(u, dot(pole, u))), pl = len(p);
    if (pl < 1e-4) return m;
    return along(m, scl(p, 1 / pl), Math.sqrt(Math.max(0, L * L - d * d / 4)));
  }

  // ---------------------------------------------------------------- 身體與巨錘
  function drawBody(F, P, C, look, info) {
    var HIP = 21.4 + Math.min(0, P.bob) * 0.62;      // 屁股的高度（上身壓低時跟著蹲）
    var ct = Math.cos(P.twist), st = Math.sin(P.twist);
    // 上半身的點：照高度往前傾（lean）、上下移（bob）；肩膀以上再照 twist 轉
    function up(p) {
      var k = clamp((p[2] - 21) / 12, 0, 1.3), tk = clamp((p[2] - 23) / 9, 0, 1), c = 1 + (ct - 1) * tk, s = st * tk;
      var f = p[0] * c + p[1] * s, r = -p[0] * s + p[1] * c;
      return [f + P.lean * k, r, p[2] + P.bob * clamp((p[2] - 13) / 9, 0, 1)];
    }
    var i, s, pid, fwd = [1, 0, 0];
    var ring = function (t, a, b) { return t > a && t < b; };

    // ---- 腿：細長的脛甲，膝蓋和腳踝各一圈金線，正面一道金線；尖頭的鐵靴
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var G = P.leg[i], hip = [P.lean * 0.05, s * 1.9, HIP];
      pid = 2 + i;
      F.tube(hip, G.k, 1.95, 1.65, C.armor, pid);
      F.tube(G.k, G.a, 1.7, 1.25, function (t) { return ring(t, 0.84, 1) ? C.gold : C.armorL; }, pid);
      F.ball(G.k, [2.0, 1.9, 1.9], function (n) { return n[0] > 0.72 ? C.gold : C.armorL; }, 4 + i);                 // 護膝：正面一點金
      F.tube(G.a, G.t, 1.4, 0.85, C.armor, 6 + i);                                                                     // 尖頭的鐵靴
    }
    // ---- 下襬（後面和兩側）：破碎的黑布，從腰往後飄，布面上幾道金線
    var W0 = HIP + 1.2, flow = P.skirt, swy = P.sway * 0.5;
    F.sheet(function (a, t) {
      var an = lerp(-2.25, 2.25, a), rad = lerp(3.2, 5.6 + flow * 0.25, t), bk = Math.cos(an);         // an = 0 是正後方
      return [P.lean * 0.08 - bk * rad * 0.82 - flow * t * t * (0.5 + 0.5 * bk), Math.sin(an) * rad * 1.05 + swy * t * t, W0 - t * (14.5 + 1.5 * bk) + 0.6 * Math.sin(a * 19) * t];
    }, 66, 40, function (a, t) {
      var cut = 0.72 + 0.28 * hash(Math.floor(a * 13), 3, 1), slit = Math.abs(((a * 4) % 1) - 0.5) < 0.06 && t > 0.3 + 0.4 * hash(Math.floor(a * 4), 9, 2);
      if (t > cut || slit) return null;                                                                 // 破掉的下緣、一條一條的裂口
      if (Math.abs(((a * 4 + 0.5) % 1) - 0.5) < 0.04 && t > 0.1) return C.gold;                         // 布片中間的金線
      return C.cloth;
    }, C.lining, 8);
    // ---- 正面的垂片：窄窄一條，金邊、中間交叉的金紋
    F.sheet(function (a, t) { return [P.lean * 0.08 + 2.7 + 0.7 * t - flow * 0.08 * t, lerp(-1.7, 1.7, a) * (1 - 0.25 * t) + swy * 0.5 * t * t, W0 - t * 12.5]; }, 12, 34, function (a, t) {
      if (t > 0.93 + (Math.abs(a - 0.5) < 0.2 ? 0.07 : 0)) return null;
      var x = Math.abs(a - 0.5) * 2, v = (t * 3.2) % 1;
      return x > 0.74 || Math.abs(x - Math.abs(v - 0.5) * 2) < 0.2 ? C.line : C.cloth;
    }, C.cloth, 9);
    // ---- 骨盆與腰帶
    F.ball([P.lean * 0.08, 0, HIP + 0.4], [2.5, 3.4, 2.4], function (n, Q) { return Q[2] > HIP + 1.3 ? C.gold : C.armor; }, 10);
    // ---- 軀幹：細腰、寬肩的胸甲。正面一道金線、領口的 V 字、腹部兩道橫線，兩側和背後的接縫也是金線
    var T0 = HIP + 1.0, T1 = 33.4, nU = Math.ceil((T1 - T0) / ST);
    for (i = 0; i <= nU; i++) {
      var hu = T0 + (T1 - T0) * i / nU, hk = i / nU, top = i === nU;
      var rf = hk > 0.9 ? lerp(2.9, 2.2, (hk - 0.9) / 0.1) : lerp(2.2, 2.95, Math.min(1, hk / 0.7)), rr = hk > 0.9 ? lerp(4.7, 3.6, (hk - 0.9) / 0.1) : lerp(2.9, 4.7, Math.min(1, hk / 0.8));
      var nA = Math.ceil(6.2832 * rr / ST), j;
      for (j = 0; j < nA; j++) {
        var an = 6.2832 * j / nA, ca = Math.cos(an), sa = Math.sin(an), Q = up([rf * ca, rr * sa, hu]), nrm = norm([ca / rf, sa / rr, top ? 0.8 : 0.12]);
        var xr = Math.abs(rr * sa), front = ca > 0.1, pal = C.armor;
        if (front && xr < 0.42) pal = C.line;                                                           // 正中的金線
        else if (front && hk > 0.56 && Math.abs(xr - (hk - 0.56) * 8.4) < 0.5) pal = C.line;             // 領口的 V 字
        else if (front && Math.abs(hk - 0.3) < 0.03 && xr < 2.4) pal = C.gold;                           // 腹甲的橫線
        else if (front && hk > 0.42 && hk < 0.9 && xr > 1.3) pal = C.armorL;                             // 胸甲兩片亮一點
        F.put(Q, pal, [nrm[0] * ct + nrm[1] * st, -nrm[0] * st + nrm[1] * ct, nrm[2]], 11);
      }
      if (top) for (var q1 = -rf; q1 <= rf; q1 += ST) for (var q2 = -rr; q2 <= rr; q2 += ST) if ((q1 * q1) / (rf * rf) + (q2 * q2) / (rr * rr) <= 1) F.put(up([q1, q2, hu]), C.armorL, [0, 0, 1], 11);
    }
    // ---- 披風：從兩肩披到背後，破碎的下緣往後飄；內襯是暗金色
    var cf = P.cape, cu = P.capeUp, csw = P.sway;
    F.sheet(function (a, t) {
      var r0 = lerp(-4.9, 4.9, a), sh = up([-2.3, r0, 33.0 - 1.2 * Math.abs(a - 0.5)]), wide = 1 + 0.35 * t, bil = Math.sin(a * 3.1416) * (1.2 + cf * 0.12) * t;
      return [sh[0] - (0.8 + cf * t * (0.55 + 0.45 * t)) - bil, sh[1] * wide + csw * t * t + 0.8 * Math.sin(a * 11 + t * 5) * t, sh[2] - t * (25.5 - cu) + cu * 0.35 * t * t + 0.7 * Math.sin(a * 17) * t];
    }, 46, 62, function (a, t) {
      var cut = 0.66 + 0.34 * hash(Math.floor(a * 9), 5, 7) - 0.1 * Math.abs(a - 0.5), tear = Math.abs(((a * 4.5 + 0.25) % 1) - 0.5) < 0.045 && t > 0.42 + 0.3 * hash(Math.floor(a * 4.5 + 0.25), 2, 4);
      if (t > cut || tear) return null;
      if ((Math.abs(a - 0.3) < 0.022 || Math.abs(a - 0.7) < 0.022) && t > 0.06 && t < cut - 0.08) return C.gold;      // 布面兩道金線
      return hash(Math.floor(a * 30), Math.floor(t * 22), 6) > 0.9 ? C.clothL : C.cloth;
    }, C.lining, 12);
    // ---- 肩甲：兩顆大圓甲，下緣一圈金邊
    var shL = up([0, -4.9, 32.6]), shR = up([0, 4.9, 32.6]);
    F.ball(add(shL, [0, -0.5, 0.4]), [2.7, 2.6, 2.3], function (n, Q) { return Q[2] < shL[2] - 0.9 ? C.gold : C.armorL; }, 13);
    F.ball(add(shR, [0, 0.5, 0.4]), [2.7, 2.6, 2.3], function (n, Q) { return Q[2] < shR[2] - 0.9 ? C.gold : C.armorL; }, 14);
    // ---- 巨錘的位置：右手握著；左手握在前面（兩手握）或另外擺
    var H = P.ham, D = H.d, butt = along(H.g, D, -H.grip), headC = along(butt, D, SHAFT), rh = H.g, lh = H.two > 0 ? along(H.g, D, H.two) : up(P.lh);
    // ---- 手臂：上臂、前臂（護腕一圈金）、手甲
    var hands = [lh, rh], shs = [shL, shR];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var ha = hands[i], el = elbowOf(shs[i], ha, [-0.5, s * 0.9, -0.6], 6.9);
      pid = 15 + i;
      F.tube(shs[i], el, 1.6, 1.45, C.armor, pid);
      F.tube(el, ha, 1.55, 1.25, function (t) { return ring(t, 0.7, 0.88) ? C.gold : C.armorL; }, pid);
      F.ball(ha, [1.5, 1.45, 1.5], C.armor, 17 + i);
    }
    // 伸出去的左手：掌心一點金光
    if (!H.two && P.lh[0] > 8) { F.dot(add(lh, [1.6, 0, 0]), C.glow, 19, 2); F.dot(add(lh, [1.2, 0.8, 0.6]), C.glowD, 19, 2); F.dot(add(lh, [1.2, -0.8, -0.6]), C.glowD, 19, 2); }
    // ---- 巨錘：發金光的長柄（幾道黑箍）、握把底端的金球；錘頭 = 中間的金座 + 兩邊各一塊大方塊（黑底、金框、三道金色的橫條）+ 頂端的金球
    var eB = basis(D), cr = Math.cos(H.roll), sr = Math.sin(H.roll), hx = norm(add(scl(eB[0], cr), scl(eB[1], sr))), hy = cross(D, hx);      // hx：錘頭兩塊方塊排的方向
    F.tube(butt, headC, 0.62, 0.62, function (t) { var m = (t * SHAFT) % 8; return t > 0.04 && (m < 0.9) ? C.armor : (t < 0.04 ? C.gold : C.shaft); }, 20);
    F.ball(along(butt, D, -0.6), [1.15, 1.15, 1.15], C.gold, 20);
    F.ball(along(butt, D, 1.8), [0.95, 0.95, 0.95], C.gold, 20);
    F.box(headC, [hx, hy, D], [1.7, 2.3, 3.0], function (f, a, b) { return C.gold; }, 21);       // 中間的金座
    var blk = function (f, a, b) {
      if ((f >> 1) === 0) return Math.abs(a) < 0.3 && Math.abs(b) < 0.3 ? C.line : C.armorL;             // 敲人的那一面：中間一塊金
      var u2 = (f >> 1) === 1 ? a : b;                                                                  // u2 沿著錘柄
      return Math.abs(Math.abs(u2) - 0.45) < 0.14 ? C.line : C.armor;                                   // 兩道發光的橫條
    };
    F.box(along(headC, hx, 5.0), [hx, hy, D], [3.3, 3.0, 3.4], blk, 22);
    F.box(along(headC, hx, -5.0), [hx, hy, D], [3.3, 3.0, 3.4], blk, 23);
    F.tube(along(headC, D, 3.0), along(headC, D, 5.2), 0.9, 0.5, C.gold, 21);
    F.ball(along(headC, D, 6.2), [1.25, 1.25, 1.25], C.shaft, 21);
    // ---- 脖子、護頸的金環
    var nk0 = up([0.2, 0, 33.2]), nk1 = up([0.5, 0, 36.2]);
    F.tube(nk0, nk1, 1.75, 1.35, function (t) { return t < 0.4 ? C.gold : C.armor; }, 24);
    // ---- 頭盔：窄長的盔，正面一道金色的縫、兩點發光的眼睛
    var hb = up([0.5, 0, 38.8]), hc = [hb[0] + P.head.f, hb[1], hb[2] + P.head.u];
    function Hd(f, r, u) { return [hc[0] + f * ct + r * st, hc[1] - f * st + r * ct, hc[2] + u]; }
    F.ball(hc, [2.9, 2.8, 3.4], function (n, Q) {
      var lf = (n[0] * ct - n[1] * st), lr = (n[0] * st + n[1] * ct);
      if (lf > 0.82 && Math.abs(lr) < 0.16) return C.line;                                              // 面甲正中的縫
      if (Q[2] < hc[2] - 2.3) return C.gold;                                                            // 盔緣
      return lf > 0.3 ? C.armorL : C.armor;
    }, 25);
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.dot(Hd(2.6, s * 1.1, 0.5), C.eye, 26, 2.2); F.dot(Hd(2.5, s * 1.9, 0.7), C.eye, 26, 2.2); F.dot(Hd(2.2, s * 2.5, 1.0), C.glow, 26, 2.0);     // 眼睛：兩點白亮的光，眼尾拖一點金
    }
    // ---- 頭冠：兩根直立的長尖角，兩側往外彎上去的枝角，再加幾根短刺
    var horn = function (t) { return t > 0.9 ? C.glowP : C.crown; };
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.tube(Hd(-0.3, s * 1.7, 2.2), Hd(-1.0, s * 2.7, 16.0), 1.15, 0.12, function (t) { return t > 0.88 ? C.glowP : C.crown; }, 27 + i);      // 長尖角
      var a0 = Hd(-0.4, s * 2.2, 0.8), a1 = Hd(-1.0, s * 6.4, 1.2), a2 = Hd(-1.8, s * 10.2, 3.4), a3 = Hd(-1.6, s * 11.6, 6.8), a4 = Hd(-0.8, s * 10.2, 9.2), a5 = Hd(-0.2, s * 8.4, 8.2);
      F.tube(a0, a1, 0.75, 0.62, horn, 29 + i); F.tube(a1, a2, 0.62, 0.55, C.crown, 29 + i); F.tube(a2, a3, 0.55, 0.46, C.crown, 29 + i);
      F.tube(a3, a4, 0.46, 0.36, C.crown, 29 + i); F.tube(a4, a5, 0.36, 0.14, horn, 29 + i);            // 枝角：往外、往上、尾端捲回來
      F.tube(a1, Hd(0.4, s * 7.4, 5.2), 0.5, 0.12, horn, 29 + i);                                       // 枝角上的小叉
      F.tube(a2, Hd(-3.0, s * 12.8, 1.8), 0.45, 0.1, horn, 29 + i);
      F.tube(Hd(-1.2, s * 2.6, 2.0), Hd(-2.8, s * 5.6, 9.6), 0.6, 0.1, horn, 27 + i);                   // 斜斜的短刺
    }
    F.tube(Hd(-2.2, 0, 2.0), Hd(-5.2, 0, 6.4), 0.6, 0.1, horn, 27);                                     // 後腦的一根
    info.head = Hd(0, 0, 3.6); info.hammer = headC; info.hand = lh; info.chest = up([1.5, 0, 29]); info.butt = butt;
  }

  function colorsOf(look) {
    var coat = hex(look.coat || '#1b1a22'), gold = hex(look.accent || '#f2c037'), glow = hex(look.glow || '#ffd84a'), lin = hex(look.lining || '#2a2418');
    var C = {
      armor: [mul(coat, 0.5), coat, mul(coat, 2.1), mul(coat, 3.6)],
      armorL: [mul(coat, 0.75), mul(coat, 1.45), mul(coat, 2.7), mul(coat, 4.4)],
      gold: [mul(gold, 0.55), mul(gold, 0.86), gold, mix(gold, [255, 255, 255], 0.55)],
      crown: [mul(coat, 0.6), mul(coat, 1.2), mul(coat, 2.4), mul(coat, 3.8)],
      shaft: [mul(gold, 0.5), mul(gold, 0.78), gold, mix(glow, [255, 255, 255], 0.3)],
      cloth: [mul(coat, 0.32), mul(coat, 0.56), mul(coat, 0.95), mul(coat, 1.4)],
      clothL: [mul(coat, 0.6), mul(coat, 1.0), mul(coat, 1.6), mul(coat, 2.2)],
      lining: [mul(lin, 0.6), lin, mul(lin, 1.5), mul(lin, 2.0)]
    };
    C.line = fixed(mix(glow, [255, 255, 255], 0.12));      // 發光的金線（不打光）
    C.glow = fixed(glow.slice()); C.glowD = fixed(mul(glow, 0.72)); C.glowP = fixed(mix(glow, [255, 255, 255], 0.5));
    C.eye = fixed([255, 250, 214]);
    C.outline = mix(glow, [255, 255, 255], 0.25);          // 外框：一圈亮金（全身的輪廓在發光）
    C.outlineD = mul(gold, 0.5);
    return C;
  }

  /*
   * 產生整張圖集。回傳的 data 是 RGBA（寬 POSES × 104、高 8 × 104）。
   */
  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), info = [], head = [];
    for (var dir = 0; dir < 8; dir++) {
      info.push([]); head.push([]);
      for (var pose = 0; pose < POSES; pose++) {
        var F = new Frame(dir * Math.PI / 4), raw = {}, x, y, i, j, k;
        drawBody(F, poseOf(pose), C, look, raw);
        // 內框：隔壁是別的一節、而且近很多（手臂在身體前面、腿在另一條腿前面）→ 這一點壓暗，黑甲才分得出手腳
        var shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.p[i] < 90 && F.d[j] - F.d[i] > 2.6) { shade[i] = 1; break; } }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o = ((dir * CELL + y) * w + pose * CELL + x), o4 = o * 4, on = F.d[i] > -1e8;
          if (on) {
            var sk = shade[i] ? 0.45 : 1;
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            var oc = C.outline;                                                                         // 外框：一圈亮金（全身的輪廓在發光）
            data[o4] = oc[0]; data[o4 + 1] = oc[1]; data[o4 + 2] = oc[2]; data[o4 + 3] = 255; solid[o] = 1;
          }
        }
        var one = { head: F.px(raw.head), hammer: F.px(raw.hammer), hand: F.px(raw.hand), chest: F.px(raw.chest), butt: F.px(raw.butt) };
        info[dir].push(one); head[dir].push(one.head);
      }
    }
    return { cell: CELL, ax: AX, ay: AY, mid: 51, span: 56, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, info: info, head: head };
  }

  return { build: build, CELL: CELL, AX: AX, AY: AY, POSES: POSES, POSE: POSE, SHAFT: SHAFT };
});
