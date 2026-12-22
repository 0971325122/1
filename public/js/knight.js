/*
 * PIXEL ARENA - 半人馬重甲騎士的角色圖（V0.9.5，角色資料 look.knight；測試用角色「品牌經理」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。
 * 造型是半人馬式的四足：前面是披著重甲的上半身（頭盔、頭冠、兩片肩甲、兩隻手），後面拖著馬一樣的後半身——
 * 四條腿從身體兩側伸出來，背上披著一大片金線黑布（馬衣）和破碎的披風；雙手握著比身體還長的雙頭巨錘。
 * 做法和 public/js/tall.js（狼之時刻）一樣是「把身體拆成立體的形狀、擺好姿勢、朝 8 個方向各投影一次，近的（高的）蓋住遠的，
 * 再照光的方向分成暗、中、亮、反光四階，最後描外框」，只是鏡頭在正上方。巨錘直接畫在角色圖裡（武器資料的 body: true），揮擊、砸地都是姿勢。
 * 這裡只算每個形狀的「表面」（一圈一圈的點），不是把整塊體積掃一遍，所以算得很快。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Knight.build(look) 回傳
 *   { cell: 48, ax, ay（玩家的位置在格子裡的哪一點 = 格子正中間，也就是前腳那一帶）, mid / span（預覽置中用）,
 *     poses, dirs: 8, w, h, data（RGBA，寬 poses × 48、高 8 × 48）, solid（同樣大小，1 = 有畫東西：做全白的剪影、外圈的金光用）,
 *     info[方向][姿勢] = { head 頭, hammer 錘頭的中心, hand 左手, chest 胸口, rump 後半身的尾端, hooves [四隻蹄] }（那一格裡的位置 [x, y]）,
 *     head[方向][姿勢]（= info 的 head；頭像和預覽用，和 tall.js 同一個欄位） }
 * public/js/sprites.js 把 data 貼到 canvas 上；public/js/gilded.js 照 POSE 挑姿勢、照 info 放錘頭的星芒和電弧。
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 顏色照 look：coat 甲、accent 金線與金飾、glow 輪廓和發光的細節、lining 披風內襯。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Knight = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var SC = 0.85;                                     // 整個人的大小（模型從胸口到後半身尾端 24 單位 → 畫出來大約 21 px）
  var TILT = 0;                                      // 鏡頭從正上方往下壓幾度（0 = 正上方：俯視）
  var CY = Math.cos(TILT), CZ = Math.sin(TILT);      // 畫面的 y = 地面的 y × CY − 高度 × CZ
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來）
  /*
   * 姿勢（圖集的欄）：
   *   0、1 站著（巨錘提在右手邊、錘頭朝前；1 是吸氣）　2 ~ 5 走路（四條腿對角輪流跨出去）
   *   6 舉到背後（往下砸的預備）、7 砸在身前　8 往右後方拉開（橫掃的預備）、9 掃到左前方
   *   10 伸手（施放：左手往前伸，右手把錘橫在身側）
   *   11 衝鋒：錘舉在背後、12 衝鋒：錘砸在身前　13 躍起：四腿收起來、錘舉在背後　14 下墜：錘往前揮　15 落地：四腿張開、錘頭砸在身前
   */
  var POSE = { IDLE: 0, IDLE2: 1, WALK: 2, OVER_UP: 6, OVER_DOWN: 7, SWEEP_BACK: 8, SWEEP_FRONT: 9, CAST: 10, CHARGE_UP: 11, CHARGE_DOWN: 12, VAULT_UP: 13, VAULT_DOWN: 14, LAND: 15 }, POSES = 16;
  var SHAFT = 27;                                    // 錘柄多長（握把底端到錘頭中心）
  var BODY = 26;                                     // 身體多長（從胸口到後半身的尾端，不算飄在後面的布）：巨錘比它還長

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
   *   lean 上半身往前探多少、bob 整個身體壓低多少、twist 肩膀轉多少（正 = 左肩往前）、
   *   hoof[0 左前, 1 右前, 2 左後, 3 右後] 每隻蹄往前（正）或往後（負）跨多少、splay 四條腿往外張開多少、tuck 四條腿收起來（躍起）、
   *   ham { g 右手握在哪裡, d 錘柄的方向（從握把底端指向錘頭）, grip 右手離握把底端多遠, two 左手握在右手前面多遠（0 = 左手不握） }、
   *   lh 左手的位置（左手不握錘的時候）、flow 馬衣和披風往後飄多遠、sway 往旁邊甩多少
   */
  function poseOf(i) {
    var P = {
      lean: 0, bob: 0, twist: 0, hoof: [0, 0, 0, 0], splay: 0, tuck: 0,
      ham: { g: [2.5, 7.0, 15], d: norm([0.97, 0.24, 0.04]), grip: 12, two: 0 },      // 提在右手邊，錘頭朝前
      lh: [3.2, -6.4, 14], flow: 0, sway: 0
    }, w, up;
    if (i === POSE.IDLE2) { P.lh = [3.4, -6.6, 14]; P.flow = 0.8; P.ham.g = [2.8, 7.2, 15]; }
    else if (i >= POSE.WALK && i < POSE.WALK + 4) {      // 走路：對角的兩條腿一起跨（左前 + 右後、右前 + 左後）
      w = i - POSE.WALK;
      P.hoof = w === 0 ? [3.2, -2.6, -2.6, 3.2] : (w === 2 ? [-2.6, 3.2, 3.2, -2.6] : (w === 1 ? [0.6, -0.4, -0.4, 0.6] : [-0.4, 0.6, 0.6, -0.4]));
      P.lean = 0.5; P.flow = 2.0; P.sway = w === 0 ? 1.0 : (w === 2 ? -1.0 : 0); P.twist = w === 0 ? 0.07 : (w === 2 ? -0.07 : 0);
      P.ham = { g: [2.6 + (w === 0 ? 0.6 : (w === 2 ? -0.6 : 0)), 7.0, 15], d: norm([0.97, 0.22, 0.04]), grip: 12, two: 0 };
      P.lh = [w === 0 ? 1.8 : (w === 2 ? 4.2 : 3.0), -6.4, 14];
    } else if (i === POSE.OVER_UP) {                     // 舉到背後：雙手握著，錘頭在右肩後面
      P.lean = -0.8; P.hoof = [1.6, 1.6, -0.6, -0.6]; P.flow = 0.6;
      P.ham = { g: [0.2, 2.6, 29], d: norm([-0.9, 0.3, 0.3]), grip: 9, two: 4.5 };
    } else if (i === POSE.OVER_DOWN) {                   // 砸在身前：上半身往前探，錘頭砸在正前方
      P.lean = 2.4; P.bob = 1.0; P.hoof = [2.4, 2.4, -1.4, -1.4]; P.flow = 2.4;
      P.ham = { g: [3.8, 1.2, 15], d: norm([1, -0.02, -0.2]), grip: 12.5, two: 4.5 };
    } else if (i === POSE.SWEEP_BACK) {                  // 橫掃的預備：錘拉到右後方
      P.twist = -0.5; P.hoof = [1.4, -0.6, 0.6, -1.2]; P.sway = -1.6;
      P.ham = { g: [0.4, 6.2, 16], d: norm([-0.42, 0.9, 0.05]), grip: 13, two: 4.5 };
    } else if (i === POSE.SWEEP_FRONT) {                 // 掃到左前方
      P.lean = 1.2; P.twist = 0.55; P.hoof = [-0.6, 2.4, -1.2, 0.8]; P.flow = 2.0; P.sway = 2.2;
      P.ham = { g: [4.8, -1.4, 16], d: norm([0.78, -0.62, -0.03]), grip: 13, two: 4.5 };
    } else if (i === POSE.CAST) {                        // 伸手：左手往前伸，右手把錘橫在身側
      P.lean = 0.6; P.twist = 0.28; P.hoof = [1.8, 0.4, -0.4, -0.4]; P.flow = 1.2;
      P.ham = { g: [0.8, 7.0, 15], d: norm([-0.3, 0.95, 0.06]), grip: 14, two: 0 };
      P.lh = [9.6, -2.0, 19];
    } else if (i === POSE.CHARGE_UP || i === POSE.CHARGE_DOWN) {      // 衝鋒：四條腿一下伸開、一下收攏（奔跑），錘一下舉在背後、一下砸在身前
      up = i === POSE.CHARGE_UP;
      P.lean = up ? 1.0 : 2.8; P.bob = up ? 0 : 0.8; P.flow = 4.5;
      P.hoof = up ? [4.4, 4.0, -4.2, -4.6] : [-2.4, -2.0, 2.6, 3.0];
      P.ham = up ? { g: [0.4, 2.8, 29], d: norm([-0.88, 0.34, 0.3]), grip: 9, two: 4.5 } : { g: [3.8, 1.2, 15], d: norm([1, 0, -0.2]), grip: 12.5, two: 4.5 };
    } else if (i === POSE.VAULT_UP) {                    // 躍起：四條腿收到身體底下，錘舉在背後拉滿
      P.lean = -1.2; P.tuck = 1; P.flow = 1.6;
      P.ham = { g: [0, 2.2, 30], d: norm([-0.93, 0.2, 0.3]), grip: 8, two: 4.5 };
    } else if (i === POSE.VAULT_DOWN) {                  // 下墜：上半身往前撲，錘往前揮下去，前腿伸出去準備落地
      P.lean = 2.8; P.hoof = [4.6, 4.6, -3.6, -3.6]; P.flow = 4.5;
      P.ham = { g: [3.8, 1.2, 17], d: norm([1, -0.02, -0.12]), grip: 12.5, two: 4.5 };
    } else if (i === POSE.LAND) {                        // 落地：四條腿往外張開撐住，錘頭砸在身前
      P.lean = 2.6; P.bob = 1.8; P.splay = 1.6; P.hoof = [2.0, 2.0, -1.6, -1.6]; P.flow = 2.2;
      P.ham = { g: [3.8, 1.2, 14], d: norm([1, -0.02, -0.22]), grip: 12.5, two: 4.5 };
    }
    return P;
  }

  // 兩節的手臂：知道肩膀和手，手肘放在哪裡（pole = 手肘偏向哪一邊）
  function elbowOf(sh, hand, pole, L) {
    var ax = sub(hand, sh), d = len(ax), m = v3(sh, hand, 0.5);
    if (d >= 2 * L - 0.01) return m;
    var u = scl(ax, 1 / (d || 1)), p = sub(pole, scl(u, dot(pole, u))), pl = len(p);
    if (pl < 1e-4) return m;
    return along(m, scl(p, 1 / pl), Math.sqrt(Math.max(0, L * L - d * d / 4)));
  }

  // ---------------------------------------------------------------- 身體與巨錘
  function drawBody(F, P, C, look, info) {
    var ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s, bob = P.bob;
    var ring = function (t, a, b) { return t > a && t < b; };
    // 上半身的點：以腰（f = 1.6）為軸照 twist 轉，再往前探 lean
    function up(p) { var f = p[0] - 1.6, r = p[1]; return [1.6 + f * ct + r * st + P.lean, -f * st + r * ct, p[2] - bob]; }

    // ---- 四條腿：從身體兩側伸出去的黑甲細腿，膝蓋一點金、蹄是金的。前腿在胸口兩側，後腿在後半身兩側
    var hooves = [];
    for (i = 0; i < 4; i++) {
      s = (i & 1) ? 1 : -1; var front = i < 2, hf = P.hoof[i], sp = P.splay, tk = P.tuck;
      var top = front ? [2.4, s * 3.8, 7.6 - bob] : [-13.0, s * 4.0, 7.6 - bob];
      var knee = front ? [5.2 + hf * 0.55, s * (6.2 + sp * 0.6), 4.4] : [-16.4 + hf * 0.55, s * (6.4 + sp * 0.6), 4.8];
      var hoof = front ? [6.4 + hf, s * (7.0 + sp), 0.6] : [-15.0 + hf, s * (7.2 + sp), 0.6];
      if (tk) { knee = front ? [5.6, s * 5.4, 5.2] : [-15.0, s * 5.6, 5.4]; hoof = front ? [2.8, s * 6.0, 2.6] : [-11.6, s * 6.2, 2.8]; }      // 收腿：蹄收到身體旁邊
      F.tube(top, knee, 1.75, 1.45, C.armor, 2 + i);
      F.tube(knee, hoof, 1.45, 1.15, C.armorL, 2 + i);
      F.ball(hoof, [1.5, 1.4, 1.1], C.gold, 2 + i);
      hooves.push(hoof);
    }
    // ---- 後半身：馬一樣的軀幹（黑甲），胸口那一截在上半身底下
    F.ball([-6.4, 0, 8.4 - bob], [9.6, 4.9, 4.4], C.armor, 6);
    F.ball([-14.0, 0, 8.6 - bob], [4.3, 5.1, 4.3], C.armor, 6);
    F.ball([1.6, 0, 9.4 - bob], [4.5, 5.0, 4.6], C.armorL, 7);
    // ---- 馬衣：披在後半身上的一大片黑布，往後拖出去；布面上一格一格的金線，破碎的下襬
    var flow = P.flow, swy = P.sway;
    F.sheet(function (a, t) {
      var x = 2 * a - 1, W = lerp(5.9, 8.6 + flow * 0.12, t), tail = Math.max(0, t - 0.72) / 0.28;
      return [-2.6 - t * (17 + flow), x * W + swy * tail * tail * 1.6 + 0.5 * Math.sin(a * 9 + t * 6) * tail, 13.6 - bob - 7.8 * x * x - t * 1.2 - tail * 3.2];
    }, 40, 52, function (a, t) {
      var x = Math.abs(2 * a - 1), cut = 0.8 + 0.2 * hash(Math.floor(a * 9), 3, 1) - 0.06 * x, rip = Math.abs(((a * 5) % 1) - 0.5) < 0.07 && t > 0.6 + 0.2 * hash(Math.floor(a * 5), 9, 2);
      if (t > cut || rip) return null;                                                                  // 破掉的下襬、一條一條的裂口
      if (x < 0.07) return C.line;                                                                      // 背脊正中一道發光的金線
      if (Math.abs(x - 0.56) < 0.06 || x > 0.93) return C.gold;                                         // 兩側各一道金線、布邊
      if (Math.abs(t - 0.3) < 0.022 || Math.abs(t - 0.58) < 0.022) return C.gold;                       // 兩道橫的金線（把布面分成一格一格）
      return C.cloth;
    }, C.lining, 8);
    // ---- 上半身：從胸口立起來的軀幹（俯視只看得到肩膀那一圈），腰帶一圈金
    var T0 = 11.5 - bob, T1 = 21.2 - bob, nU = Math.ceil((T1 - T0) / ST), j;
    for (i = 0; i <= nU; i++) {
      var hu = T0 + (T1 - T0) * i / nU, hk = i / nU, topL = i === nU, rf = lerp(2.5, 3.0, hk), rr = lerp(3.4, 4.9, hk), nA = Math.ceil(6.2832 * rr / ST);
      for (j = 0; j < nA; j++) {
        var an = 6.2832 * j / nA, ca = Math.cos(an), sa = Math.sin(an), Q = up([1.6 + rf * ca, rr * sa, hu + bob]);
        F.put(Q, hk < 0.14 ? C.gold : C.armor, [ca * ct + sa * st, -ca * st + sa * ct, 0.25], 11);
      }
      if (topL) for (var q1 = -rf; q1 <= rf; q1 += ST) for (var q2 = -rr; q2 <= rr; q2 += ST) if ((q1 * q1) / (rf * rf) + (q2 * q2) / (rr * rr) <= 1) F.put(up([1.6 + q1, q2, hu + bob]), C.armorL, [0, 0, 1], 11);
    }
    // ---- 披風：從兩肩往後披在馬衣上，破碎的下緣分成兩條長尾；內襯是暗金色
    F.sheet(function (a, t) {
      var x = 2 * a - 1, sh = up([0.4, x * 4.6, 21.4]), W = 1 + 0.5 * t, tail = Math.max(0, t - 0.6) / 0.4;
      return [sh[0] - t * (12.5 + flow * 0.9) + 0.9 * x * x * t, sh[1] * W + swy * t * t * 1.4 + 0.6 * Math.sin(a * 7 + t * 4) * tail, sh[2] - t * 6.6 - 0.8 * x * x];
    }, 30, 40, function (a, t) {
      var x = Math.abs(2 * a - 1), cut = 0.62 + 0.38 * Math.pow(Math.abs(Math.sin(a * 3.1416 * 2)), 0.7) - 0.1 * hash(Math.floor(a * 11), 5, 7);
      if (t > cut) return null;                                                                         // 下緣破成兩條長尾
      if (t > cut - 0.07) return C.gold;                                                                // 披風破碎的下緣一道金邊
      return hash(Math.floor(a * 20), Math.floor(t * 16), 6) > 0.9 ? C.clothL : C.clothD;
    }, C.lining, 12);
    // ---- 肩甲：兩片大圓甲，外緣一圈金
    var shL = up([1.6, -5.9, 21.0]), shR = up([1.6, 5.9, 21.0]);
    F.ball(shL, [2.9, 2.8, 2.5], function (n, Q) { return n[1] < -0.72 ? C.gold : C.armorL; }, 13);
    F.ball(shR, [2.9, 2.8, 2.5], function (n, Q) { return n[1] > 0.72 ? C.gold : C.armorL; }, 14);
    // ---- 巨錘的位置：右手握著；左手握在前面（兩手握）或另外擺
    var H = P.ham, D = H.d, butt = along(H.g, D, -H.grip), headC = along(butt, D, SHAFT), rh = H.g, lh = H.two > 0 ? along(H.g, D, H.two) : up(P.lh);
    // ---- 手臂：上臂、前臂（護腕一圈金）、手甲
    var hands = [lh, rh], shs = [add(shL, [0, 0, -0.6]), add(shR, [0, 0, -0.6])];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var ha = hands[i], el = elbowOf(shs[i], ha, [-0.3, s * 1.0, -0.4], 5.2);
      F.tube(shs[i], el, 1.6, 1.4, C.armor, 15 + i);
      F.tube(el, ha, 1.45, 1.2, function (t) { return ring(t, 0.66, 0.88) ? C.gold : C.armorL; }, 15 + i);
      F.ball(ha, [1.45, 1.4, 1.4], C.armor, 17 + i);
    }
    if (!H.two && P.lh[0] > 8) { F.dot(add(lh, [1.5, 0, 0.6]), C.eye, 19, 2); F.dot(add(lh, [0.9, 0.9, 0.9]), C.glow, 19, 2); F.dot(add(lh, [0.9, -0.9, 0.9]), C.glow, 19, 2); }      // 伸出去的左手：掌心一點金光
    // ---- 巨錘：金色的長柄（幾道黑箍）、握把底端的金球；錘頭 = 中間的金座 + 兩邊各一塊大方塊（黑底、兩道發光的橫條）+ 頂端的金球。
    //      錘頭兩塊方塊排的方向是橫的（跟錘柄垂直、貼著地面），從上面看才是一把雙頭錘
    var hx = norm(cross(D, [0, 0, 1])), hy = cross(D, hx);
    F.tube(butt, headC, 0.6, 0.6, function (t) { var m = (t * SHAFT) % 6; return t > 0.05 && m < 0.8 ? C.armor : C.shaft; }, 20);
    F.ball(along(butt, D, -0.5), [1.1, 1.1, 1.1], C.gold, 20);
    F.box(headC, [hx, hy, D], [1.5, 2.2, 2.0], function () { return C.gold; }, 21);
    var blk = function (f, a, b) {
      if ((f >> 1) === 0) return Math.abs(a) < 0.34 && Math.abs(b) < 0.34 ? C.line : C.armorL;           // 敲人的那一面：中間一塊金
      var u2 = (f >> 1) === 1 ? a : b;                                                                  // u2 沿著錘柄
      return Math.abs(Math.abs(u2) - 0.42) < 0.16 ? C.line : C.armor;                                   // 兩道發光的橫條
    };
    F.box(along(headC, hx, 3.9), [hx, hy, D], [2.4, 2.5, 2.5], blk, 22);
    F.box(along(headC, hx, -3.9), [hx, hy, D], [2.4, 2.5, 2.5], blk, 23);
    F.ball(along(headC, D, 2.8), [1.05, 1.05, 1.05], C.gold, 21);
    // ---- 頭盔：一顆窄長的黑盔，正面一道金色的縫、兩點發光的眼睛（從上面看在盔的前緣）
    var hc = up([2.8, 0, 26.0]);
    function Hd(f, r, u) { return [hc[0] + f * ct + r * st, hc[1] - f * st + r * ct, hc[2] + u]; }
    F.ball(hc, [3.3, 3.0, 3.0], function (n) {
      var lf = n[0] * ct - n[1] * st, lr = n[0] * st + n[1] * ct;
      if (lf > 0.72 && Math.abs(lr) < 0.24) return C.line;                                              // 面甲正中的縫
      if (n[2] < 0.3) return C.gold;                                                                    // 盔緣一圈金（從上面看，頭是一個金圈圍著的黑盔）
      return C.armorL;
    }, 25);
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.dot(Hd(2.9, s * 1.5, 0.3), C.eye, 26, 3); F.dot(Hd(2.2, s * 2.3, 0.6), C.glow, 26, 3);         // 眼睛：一點白亮的光，眼尾拖一點金
    }
    // ---- 頭冠：兩根長尖角（往後上方豎起來，從上面看是頭後面兩道長刺），兩側往外彎出去的枝角，再加幾根短刺
    var horn = function (t) { return t > 0.82 ? C.glowP : C.crown; };
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.tube(Hd(-0.6, s * 1.3, 2.2), Hd(-7.2, s * 2.9, 9.5), 1.0, 0.15, horn, 27 + i);                   // 長尖角
      var a0 = Hd(-0.2, s * 2.0, 1.0), a1 = Hd(-0.6, s * 5.2, 1.8), a2 = Hd(1.4, s * 7.8, 2.6), a3 = Hd(3.6, s * 8.4, 3.2);
      var tip = function (t) { return t > 0.8 ? C.glowP : C.armorL; };
      F.tube(a0, a1, 0.7, 0.6, C.armorL, 29 + i); F.tube(a1, a2, 0.6, 0.5, C.armorL, 29 + i); F.tube(a2, a3, 0.5, 0.15, tip, 29 + i);      // 枝角：黑的（外框是金的），往外、再往前彎，尖端發光
      F.tube(a1, Hd(-3.2, s * 7.6, 2.6), 0.5, 0.12, tip, 29 + i);                                       // 枝角上往後的小叉
    }
    info.head = hc; info.hammer = headC; info.hand = lh; info.chest = up([2.2, 0, 21]); info.butt = butt;
    info.rump = [-18.3, 0, 8]; info.hooves = hooves;
  }

  function colorsOf(look) {
    var coat = hex(look.coat || '#1b1a22'), gold = hex(look.accent || '#f2c037'), glow = hex(look.glow || '#ffd84a'), lin = hex(look.lining || '#2a2418');
    var C = {
      armor: [mul(coat, 0.5), coat, mul(coat, 2.1), mul(coat, 3.6)],
      armorL: [mul(coat, 0.75), mul(coat, 1.45), mul(coat, 2.7), mul(coat, 4.4)],
      gold: [mul(gold, 0.55), mul(gold, 0.86), gold, mix(gold, [255, 255, 255], 0.55)],
      crown: [mul(gold, 0.4), mul(gold, 0.66), mul(gold, 0.92), mix(gold, [255, 255, 255], 0.4)],
      shaft: [mul(gold, 0.5), mul(gold, 0.78), gold, mix(glow, [255, 255, 255], 0.3)],
      cloth: [mul(coat, 0.4), mul(coat, 0.7), mul(coat, 1.15), mul(coat, 1.7)],
      clothD: [mul(coat, 0.28), mul(coat, 0.48), mul(coat, 0.8), mul(coat, 1.2)],
      clothL: [mul(coat, 0.6), mul(coat, 1.0), mul(coat, 1.6), mul(coat, 2.2)],
      lining: [mul(lin, 0.6), lin, mul(lin, 1.5), mul(lin, 2.0)]
    };
    C.line = fixed(mix(glow, [255, 255, 255], 0.12));      // 發光的金線（不打光）
    C.glow = fixed(glow.slice()); C.glowD = fixed(mul(glow, 0.72)); C.glowP = fixed(mix(glow, [255, 255, 255], 0.5));
    C.eye = fixed([255, 250, 214]);
    C.outline = mix(glow, [255, 255, 255], 0.25);          // 外框：一圈亮金（全身的輪廓在發光）
    return C;
  }

  /*
   * 產生整張圖集。回傳的 data 是 RGBA（寬 POSES × 48、高 8 × 48）。
   */
  /*
   * 整張要兩百多毫秒（慢的手機上好幾秒），所以可以分格畫（V0.10）：maker(look) 回傳 { step() 畫下一格，畫完回傳 true；done() 把剩下的畫完、回傳整張 }
   */
  function maker(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), info = [], head = [];
    var at = 0;
    function step() {
      if (at >= 8 * POSES) return true;
      var dir = Math.floor(at / POSES), pose = at % POSES;
      at++;
      if (!pose) { info.push([]); head.push([]); }
      {
        var F = new Frame(dir * Math.PI / 4), raw = {}, x, y, i, j, k;
        drawBody(F, poseOf(pose), C, look, raw);
        // 內框：隔壁是別的一節、而且高很多（頭在肩膀上面、上半身在後半身上面）→ 這一點壓暗，黑甲才分得出一節一節
        var shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.p[i] < 90 && F.d[j] - F.d[i] > 3.2) { shade[i] = 1; break; } }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o = ((dir * CELL + y) * w + pose * CELL + x), o4 = o * 4, on = F.d[i] > -1e8;
          if (on) {
            var sk = shade[i] ? 0.5 : 1;
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1;      // 外框：一圈亮金
          }
        }
        var one = { head: F.px(raw.head), hammer: F.px(raw.hammer), hand: F.px(raw.hand), chest: F.px(raw.chest), butt: F.px(raw.butt), rump: F.px(raw.rump), hooves: raw.hooves.map(function (q) { return F.px(q); }) };
        info[dir].push(one); head[dir].push(one.head);
      }
      return at >= 8 * POSES;
    }
    function done() {
      while (!step()) { /* 一格一格畫到完 */ }
      return { cell: CELL, ax: AX, ay: AY, mid: 24, span: 46, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, info: info, head: head };
    }
    return { step: step, done: done };
  }
  function build(look) { return maker(look).done(); }

  return { build: build, maker: maker, CELL: CELL, AX: AX, AY: AY, POSES: POSES, POSE: POSE, SHAFT: SHAFT, BODY: BODY };
});
