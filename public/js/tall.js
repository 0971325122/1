/*
 * PIXEL ARENA - 48×48 的高個子角色圖（V0.9.2 加入；V0.9.3 改成俯視，角色資料 look.tall）
 *
 * 和其他角色一樣是**從正上方看的**（俯視），只是格子是 48×48：畫得比較大、細節比較多，
 * 出拳、踢腿、衝刺、吼這些動作直接畫在角色圖裡（手腳會伸出身體外面，所以格子要大）。8 個方向、程式產生、沒有外部圖片。
 * （V0.9.2 的第一版是從斜上方看的全身；使用者看過後說「應該為俯視角」，V0.9.3 重畫。）
 *
 * 做法：把身體拆成一節一節的立體形狀（圓柱、橢圓球、細線），擺好姿勢之後朝 8 個方向各從正上方投影一次，
 * 高的蓋住低的（頭蓋住肩膀、肩膀蓋住腿），再照光的方向（左上）分成暗、中、亮三階，最後描外框——
 * 所以 8 個方向、每個姿勢都是同一個模型轉出來的，不會對不起來。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Tall.build(look) 回傳
 *   { cell: 48, ax, ay（玩家的位置在格子裡的哪一點 = 身體的正中間，也就是格子正中間）, up, lift, ring（render.js 用，見下面）,
 *     poses, dirs: 8, w, h, data（RGBA，寬 poses × 48、高 8 × 48）, solid（同樣大小，1 = 有畫東西：做全白、全黑的剪影用）,
 *     cig[方向][姿勢] = 菸頭在那一格裡的位置 [x, y]（沒有叼菸就是 null）, head[方向][姿勢] = 頭的位置 }
 * public/js/sprites.js 把 data 貼到 canvas 上；render.js 照 POSE 挑姿勢。
 *
 * 座標：f 往前、r 往右、u 往上（腳底 u = 0；畫出來 1 個單位 = SC 個像素）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 目前只有一種造型（head: 'wolf'，狼之時刻）；之後的 48×48 角色照 look 的顏色和 head 加在 drawBody 裡。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Tall = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var SC = 1.4;                                      // 一個單位畫成幾個像素（肩膀連手臂大約 18 px 寬，一般角色大約 10 px）
  var TILT = 0;                                      // 鏡頭從正上方往下壓幾度（0 = 正上方的俯視；V0.9.2 的第一版是 58）
  var CY = Math.cos(TILT), CZ = Math.sin(TILT);      // 畫面的 y = 地面的 y × CY − 高度 × CZ
  var ST = 0.4;                                      // 取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.46, LY = -0.46, LZ = 0.76;             // 光的方向：從左上照下來（和其他角色圖一樣）
  var T_SPEC = 0.985, T_LIGHT = 0.9, T_DARK = 0.34;  // 照到多少算反光／亮面／暗面（朝正上方的面是 LZ = 0.76，算中間那一階；暗面只留給很陡的側面，整體才平）
  var UP = 0, LIFT = 8, RING = 15;                   // render.js 用：身上的特效要往上移幾個像素（俯視 = 0）、血條和名字抬高多少、身邊的圈畫多大
  /*
   * 姿勢（圖集的欄）：
   *   0、1 站著（雙手插口袋；1 是吸氣：肩膀撐開一點）　2 ~ 5 走路（雙手插口袋）　6 架式（剛出過手：雙拳舉在身前）
   *   7 左拳、8 右拳（肩膀轉過去、整隻手臂打出去）　9 踢（右腿往前掃）　10 衝刺（上身往前壓、兩手往後甩、步子跨得很大）
   *   11 吼（仰頭張嘴、兩手往兩邊張開）　12 ~ 15 架式走路
   */
  var POSE = { IDLE: 0, IDLE2: 1, WALK: 2, GUARD: 6, PUNCH_L: 7, PUNCH_R: 8, KICK: 9, DASH: 10, ROAR: 11, GUARD_WALK: 12 }, POSES = 16;

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function tones(base, dk, lk, sk) { var b = hex(base); return [mul(b, dk), b, mul(b, lk), mul(b, sk || lk)]; }      // [暗, 中, 亮, 反光]
  function lerp(a, b, k) { return a + (b - a) * k; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function v3(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function hash(a, b, c) { var h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  // ---------------------------------------------------------------- 一格的畫布：顏色、深度（高的蓋住低的）、是哪一節（描內框用）
  function Frame(th) {
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.d = new Float32Array(N); this.c = new Uint8Array(N * 3); this.p = new Uint8Array(N);
    for (var i = 0; i < N; i++) this.d[i] = -1e9;
  }
  // 模型裡的一個點 → 這一格的像素；回傳索引（畫面外 = -1）
  Frame.prototype.at = function (f, r, u) {
    var X = (f * this.cs - r * this.sn) * SC, Y = (f * this.sn + r * this.cs) * SC, Z = u * SC;
    var px = Math.floor(AX + X), py = Math.floor(AY + Y * CY - Z * CZ);
    if (px < 0 || py < 0 || px >= CELL || py >= CELL) return -1;
    this._d = Y * CZ + Z * CY;                       // 離鏡頭多近（俯視 = 多高；越大越近）
    this._x = px; this._y = py;
    return py * CELL + px;
  };
  // pal：[暗, 中, 亮, 反光]（照光挑一階）或單一顏色（fix = true：不打光）；(nf, nr, nu) 是那一點朝外的方向
  Frame.prototype.put = function (f, r, u, pal, nf, nr, nu, pid, fix, bias) {
    var i = this.at(f, r, u); if (i < 0) return;
    var d = this._d + (bias || 0);
    if (d <= this.d[i]) return;
    var c;
    if (fix) c = pal;
    else {
      var nX = nf * this.cs - nr * this.sn, nY = nf * this.sn + nr * this.cs, l = nX * LX + nY * LY + nu * LZ;
      c = pal[l > T_SPEC ? 3 : (l > T_LIGHT ? 2 : (l < T_DARK ? 0 : 1))];
    }
    this.d[i] = d; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pal.ns ? 95 : pid;      // ns：這個顏色不要被內框壓暗（背心、襯衫）
  };
  // 一節圓柱（兩頭是圓的，兩頭可以不一樣粗）：A → B。mat(t, f, r, u, nf, nr, nu) 回傳 pal（可以照位置換顏色）
  Frame.prototype.capsule = function (A, B, ra, rb, mat, pid) {
    var R = Math.max(ra, rb), f0 = Math.min(A[0], B[0]) - R, f1 = Math.max(A[0], B[0]) + R, r0 = Math.min(A[1], B[1]) - R, r1 = Math.max(A[1], B[1]) + R, u0 = Math.min(A[2], B[2]) - R, u1 = Math.max(A[2], B[2]) + R;
    var df = B[0] - A[0], dr = B[1] - A[1], du = B[2] - A[2], L2 = df * df + dr * dr + du * du || 1e-6, isFn = typeof mat === 'function', f, r, u;
    for (f = f0; f <= f1; f += ST) for (r = r0; r <= r1; r += ST) for (u = u0; u <= u1; u += ST) {
      var t = ((f - A[0]) * df + (r - A[1]) * dr + (u - A[2]) * du) / L2; t = t < 0 ? 0 : (t > 1 ? 1 : t);
      var qf = f - A[0] - df * t, qr = r - A[1] - dr * t, qu = u - A[2] - du * t, d = Math.sqrt(qf * qf + qr * qr + qu * qu), rad = ra + (rb - ra) * t;
      if (d > rad || d < rad - 1.0) continue;
      var k = d > 1e-4 ? 1 / d : 0, pal = isFn ? mat(t, f, r, u, qf * k, qr * k, qu * k) : mat;
      if (pal) this.put(f, r, u, pal, qf * k, qr * k, d > 1e-4 ? qu * k : 1, pid, pal.fix);
    }
  };
  // 橢圓球：中心 C、三個方向的半徑 R = [f, r, u]。half = true：只算上半顆（俯視時下半顆本來就看不到）
  Frame.prototype.ball = function (C, R, mat, pid, half) {
    var isFn = typeof mat === 'function', f, r, u, minR = Math.min(R[0], R[1], R[2]), inner = Math.max(0, 1 - 1.0 / minR);
    for (f = -R[0]; f <= R[0]; f += ST) for (r = -R[1]; r <= R[1]; r += ST) for (u = half ? 0 : -R[2]; u <= R[2]; u += ST) {
      var a = f / R[0], b = r / R[1], c = u / R[2], v = a * a + b * b + c * c;
      if (v > 1 || v < inner * inner) continue;
      var nf = a / R[0], nr = b / R[1], nu = c / R[2], nl = Math.sqrt(nf * nf + nr * nr + nu * nu) || 1;
      var pal = isFn ? mat(0, C[0] + f, C[1] + r, C[2] + u, nf / nl, nr / nl, nu / nl) : mat;
      if (pal) this.put(C[0] + f, C[1] + r, C[2] + u, pal, nf / nl, nr / nl, nu / nl, pid, pal.fix);
    }
  };
  // 一顆、一條不打光的細節（鍊子、耳環、眼睛、菸）：bias 讓它浮在表面上
  Frame.prototype.dot = function (P, col, pid, bias) { this.put(P[0], P[1], P[2], col, 0, 0, 1, pid || 99, true, bias || 1.2); };
  Frame.prototype.line = function (A, B, col, pid, n, bias) {
    n = n || Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 0.3) || 1;
    for (var i = 0; i <= n; i++) { var c = typeof col === 'function' ? col(i / n) : col; if (c) this.dot(v3(A, B, i / n), c, pid, bias); }
  };

  // ---------------------------------------------------------------- 姿勢
  /*
   * 一個姿勢的資料（左 = r 負的那一邊）：
   *   lean 上身往前傾多少（肩膀的位置；負的 = 往後仰）、bob 上身整個上下移多少、twist 肩膀轉多少（正 = 左肩往前）、
   *   breath 吸氣（肩膀撐開一點）、head { f, u 頭的位移, pitch 鼻子往上抬多少, open 張嘴 }、sway 鬃毛往旁邊甩多少、
   *   arm[0 左, 1 右] { e 手肘, h 手, hide 手藏在口袋裡 }（站直時的座標，會跟著 lean / bob / twist 動）、
   *   leg[0 左, 1 右] { k 膝蓋, a 腳踝, t 腳尖 }
   */
  function standLeg(s, ff) { ff = ff || 0; return { k: [1.0 + ff * 0.4, s * 2.0, 10.6], a: [1.8 + ff, s * 2.2, 1.8], t: [5.3 + ff, s * 2.5, 1.0] }; }
  function pocketArm(s, k) { return { e: [-1.4, s * (4.8 + (k || 0)), 24.6], h: [2.0, s * 3.4, 20.7], hide: true }; }
  function guardArm(s, lead) { return lead ? { e: [2.8, s * 4.8, 25.4], h: [7.0, s * 2.9, 29.6] } : { e: [1.4, s * 5.2, 25.2], h: [5.0, s * 3.2, 28.6] }; }
  // 走路的四格：0 左腳在前、1 交會（右腳抬起來）、2 右腳在前、3 交會（左腳抬起來）
  function walkLegs(i) {
    var fwd = function (s) { return { k: [3.2, s * 2.0, 10.9], a: [4.6, s * 2.1, 2.0], t: [7.6, s * 2.3, 1.7] }; };
    var back = function (s) { return { k: [-1.4, s * 2.0, 10.3], a: [-5.2, s * 2.1, 2.7], t: [-2.8, s * 2.3, 0.9] }; };
    var lift = function (s) { return { k: [2.3, s * 2.0, 11.6], a: [-0.6, s * 2.1, 4.0], t: [2.0, s * 2.3, 2.6] }; };
    var plant = function (s) { return standLeg(s, -1.6); };
    return i === 0 ? [fwd(-1), back(1)] : (i === 1 ? [plant(-1), lift(1)] : (i === 2 ? [back(-1), fwd(1)] : [lift(-1), plant(1)]));
  }
  function poseOf(i) {
    var P = { lean: 0, bob: 0, twist: 0, breath: 0, head: { f: 0, u: 0, pitch: 0, open: false }, sway: 0, arm: [pocketArm(-1), pocketArm(1)], leg: [standLeg(-1), standLeg(1)] }, w;
    if (i === POSE.IDLE2) { P.breath = 1; P.arm = [pocketArm(-1, 0.45), pocketArm(1, 0.45)]; P.sway = 0.35; }
    else if (i >= POSE.WALK && i < POSE.WALK + 4) {
      w = i - POSE.WALK; P.leg = walkLegs(w); P.lean = 0.5;
      P.twist = w === 0 ? 0.2 : (w === 2 ? -0.2 : 0); P.sway = [1.1, 0.5, -1.1, -0.5][w];       // 鬃毛跟著步子左右甩，比身體慢半拍
    } else if (i === POSE.GUARD) {
      P.lean = 0.8; P.twist = 0.12; P.arm = [guardArm(-1, true), guardArm(1, false)];
      P.leg = [{ k: [2.2, -2.2, 10.2], a: [2.4, -2.4, 1.8], t: [5.3, -2.8, 1.0] }, { k: [-0.6, 2.3, 10.0], a: [-3.0, 2.5, 1.8], t: [-0.4, 3.3, 1.0] }];
    } else if (i === POSE.PUNCH_L || i === POSE.PUNCH_R) {         // 出拳的那一邊肩膀往前轉，整隻手臂打直；另一隻手收在身前
      var L = i === POSE.PUNCH_L;
      P.lean = 1.8; P.twist = L ? 0.55 : -0.55; P.head.f = 0.4;
      P.arm = L ? [{ e: [5.8, -3.0, 28.6], h: [10.8, -2.0, 28.4], fwd: true }, { e: [0.4, 5.2, 25.6], h: [3.6, 3.6, 28.0] }]
        : [{ e: [0.4, -5.2, 25.6], h: [3.6, -3.6, 28.0] }, { e: [5.8, 3.0, 28.6], h: [11.2, 2.0, 28.4], fwd: true }];
      P.leg = L ? [{ k: [3.6, -2.2, 9.6], a: [3.8, -2.4, 1.8], t: [6.7, -2.8, 1.0] }, { k: [-0.8, 2.3, 10.0], a: [-4.2, 2.5, 2.2], t: [-1.6, 3.2, 0.9] }]
        : [{ k: [2.4, -2.2, 9.8], a: [2.4, -2.4, 1.8], t: [5.3, -2.8, 1.0] }, { k: [-0.4, 2.3, 9.8], a: [-4.4, 2.5, 2.4], t: [-1.8, 3.2, 0.9] }];
    } else if (i === POSE.KICK) {                      // 右腿往前掃：小腿甩出去，上身往後仰，右手往後擺保持平衡
      P.lean = -2.2; P.twist = -0.4; P.head.f = -0.2;
      P.arm = [{ e: [2.0, -5.0, 25.6], h: [5.0, -2.8, 28.8] }, { e: [-3.2, 5.8, 25.4], h: [-6.0, 7.2, 23.0] }];
      P.leg = [{ k: [-0.4, -2.2, 10.4], a: [-1.6, -2.4, 1.8], t: [1.2, -3.2, 1.0] }, { k: [5.8, 1.8, 15.2], a: [11.4, 1.2, 9.2], t: [13.8, 1.0, 10.4] }];
    } else if (i === POSE.DASH) {                      // 整個人往前撲：上身壓低，兩手往後甩，步子跨得很大
      P.lean = 3.4; P.bob = -3; P.head.f = 0.8; P.head.pitch = -0.3;
      P.arm = [{ e: [-3.4, -5.4, 27.4], h: [-7.6, -6.0, 27.0] }, { e: [-3.4, 5.4, 27.4], h: [-7.6, 6.0, 26.4] }];
      P.leg = [{ k: [5.4, -2.0, 9.6], a: [6.4, -2.1, 2.2], t: [9.4, -2.3, 1.6] }, { k: [-2.6, 2.0, 8.6], a: [-7.4, 2.1, 5.0], t: [-9.8, 2.2, 3.0] }];
    } else if (i === POSE.ROAR) {                      // 吼：兩腳站開、胸口挺出去、仰頭張嘴，兩手往兩邊張開
      P.lean = -0.8; P.breath = 1; P.head.f = -0.9; P.head.u = 0.5; P.head.pitch = 3.4; P.head.open = true;
      P.arm = [{ e: [0.2, -6.6, 25.4], h: [2.8, -9.2, 22.4] }, { e: [0.2, 6.6, 25.4], h: [2.8, 9.2, 22.4] }];
      P.leg = [{ k: [0.8, -3.2, 10.4], a: [0.2, -4.2, 1.8], t: [3.0, -5.0, 1.0] }, { k: [0.8, 3.2, 10.4], a: [0.2, 4.2, 1.8], t: [3.0, 5.0, 1.0] }];
    } else if (i >= POSE.GUARD_WALK && i < POSE.GUARD_WALK + 4) {
      w = i - POSE.GUARD_WALK; P.leg = walkLegs(w); P.lean = 1.0;
      P.twist = 0.12 + (w === 0 ? 0.14 : (w === 2 ? -0.14 : 0));
      P.arm = [guardArm(-1, true), guardArm(1, false)]; P.sway = [0.9, 0.4, -0.9, -0.4][w];
    }
    return P;
  }

  // ---------------------------------------------------------------- 身體（head: 'wolf'），從正上方看
  function drawBody(F, P, C, look, info) {
    var HIP = 19.4 + Math.min(0, P.bob) * 0.6;       // 屁股的高度（上身壓低時跟著蹲一點）
    var ct = Math.cos(P.twist), st = Math.sin(P.twist), BR = P.breath ? 1.06 : 1;
    // 上半身的點：照高度往前傾（lean）、上下移（bob）；肩膀以上再照 twist 轉（noTwist：打出去的那隻手朝正前方，不跟著轉）
    function up(p, noTwist) {
      var k = clamp((p[2] - 19) / 11, 0, 1.3), tk = noTwist ? 0 : clamp((p[2] - 21) / 8, 0, 1), c = 1 + (ct - 1) * tk, s = st * tk;
      var f = p[0] * c + p[1] * s, r = -p[0] * s + p[1] * c;
      return [f + P.lean * k, r, p[2] + P.bob * clamp((p[2] - 12) / 8, 0, 1)];
    }
    var i, s, pid;

    // ---- 腿、鞋（褲子：深棕；鞋：黑皮鞋，鞋尖一點反光）。俯視時腿平常藏在身體下面，只露出鞋尖；跨步、踢腿才伸出來
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var G = P.leg[i], hip = [P.lean * 0.05, s * 1.8, HIP];
      pid = 2 + i;
      F.capsule(hip, G.k, 1.9, 1.7, C.pants, pid);
      F.capsule(G.k, G.a, 1.7, 1.4, function (t) { return t > 0.9 ? C.boots : C.pants; }, pid);
      F.capsule(G.a, G.t, 1.5, 1.2, C.boots, 4 + i);
    }
    // ---- 骨盆：褲子；上面蓋著夾克的下襬（上身往前壓的時候屁股會露出來）
    F.ball([P.lean * 0.08, 0, HIP + 0.3], [2.4, 3.5, 2.5], function (t, f, r, u) { return u > HIP + 0.9 ? C.coat : C.pants; }, 6, true);
    // ---- 腰鍊：掛在左前腰，垂在夾克外面（手插口袋時掛在手邊，其他時候貼著身體）
    var WC = P.arm[0].hide ? [[3.0, -4.9], [3.9, -4.5], [4.7, -3.9]] : [[3.5, -3.8], [4.3, -3.2], [5.0, -2.4]];
    for (i = 0; i < WC.length; i++) F.dot([P.lean * 0.4 + WC[i][0], WC[i][1], HIP + 2.4], i === 1 ? C.goldL : C.gold, 9, 0.2);
    // ---- 軀幹：一顆圓頂（從上面看到的是肩膀、背和胸口）。黑皮夾克敞開，前面露出紫襯衫和紫底銀紋的背心
    var tc = up([1.3, 0, 26.4]), TF = 4.0 * BR, TR = 4.2 * BR, tw = P.twist;
    F.ball(tc, [TF, TR, 5.0], function (t, f, r, u) {
      var df = f - tc[0], dr = r - tc[1], a = Math.atan2(dr, df) + tw, aa = Math.abs(a), v = (df * df) / (TF * TF) + (dr * dr) / (TR * TR);
      if (aa < 1.3 && v > 0.08) {                                                             // 敞開的前襟
        if (aa > 1.08) return C.lapel;                                                        // 夾克的門襟（兩道亮邊，從脖子往前斜出去）
        if (v < 0.26) return aa < 0.35 ? C.fur : C.shirt;                                     // 襯衫的領口，中間露出一點胸口的毛
        if (aa < 0.1) return C.vestD;                                                         // 背心的排扣
        var hx = Math.floor(a * 5 + 20), hu = Math.floor(v * 7);
        return ((hx + hu) & 1) && hash(hx, hu, 7) > 0.5 ? C.trim : C.vest;                    // 紫底銀紋
      }
      if (v > 0.84 && aa > 2.3) return C.coatD;                                               // 背後的下襬（羅紋）
      return C.coat;
    }, 7, true);
    // ---- 項鍊：金色粗鍊，繞著脖子垂在胸口（頭和鼻子蓋住中間，兩邊露出來）
    for (i = -11; i <= 11; i++) {
      var ca = i / 11 * 1.3, cv = 0.52 + 0.2 * Math.cos(ca * 1.1), cz = tc[2] + 5.0 * Math.sqrt(Math.max(0, 1 - cv * cv)) * 0.98;
      F.dot([tc[0] + Math.cos(ca - tw) * TF * cv, tc[1] + Math.sin(ca - tw) * TR * cv, cz], (i & 1) ? C.goldM : C.gold, 9);
    }
    // ---- 手臂：夾克的袖子、袖口一圈羅紋、黑色的手
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var A = P.arm[i], sh = up([-0.2, s * 3.7 * BR, 29.4]), el = up(A.e, A.fwd), ha = up(A.h, A.fwd);
      pid = 10 + i;
      F.capsule(sh, el, 1.85, 1.6, C.coat, pid);
      F.capsule(el, ha, 1.6, 1.35, function (t) { return t > 0.78 ? C.coatD : C.coat; }, pid);
      if (!A.hide) F.ball(ha, [1.6, 1.5, 1.5], C.fur, 12 + i);
    }
    // ---- 頭：狼頭（黑毛）、長鼻子、兩隻往後外張的尖耳朵、後腦一道長鬃毛
    var hd = P.head, hb = up([-1.3, 0, 36.6]), hc = [hb[0] + hd.f, hb[1], hb[2] + hd.u];
    function H(f, r, u) { return [hc[0] + f, hc[1] + r, hc[2] + u]; }
    // 鬃毛：從後腦沿著後頸一路往後拖過整個背、拖到身體後面，越後面越細，兩邊幾撮翹出去；中間一道斷斷續續的反光
    var sw = P.sway, m0 = H(-2.7, 0, 1.2), m1 = H(-4.2, sw * 0.2, 0.6), m2 = up([-6.4, sw * 0.6, 31.6]), m3 = up([-8.4, sw * 1.2, 29.2]), m4 = up([-10.4, sw * 2.0, 27.4]);
    F.capsule(m0, m1, 1.3, 1.8, C.mane, 14); F.capsule(m1, m2, 1.8, 1.7, C.mane, 14); F.capsule(m2, m3, 1.7, 1.0, C.mane, 14); F.capsule(m3, m4, 1.0, 0.3, C.mane, 14);
    F.capsule(H(-3.4, -1.0, 0.8), H(-5.2, -2.9 + sw * 0.3, 0), 0.8, 0.2, C.mane, 14);                                 // 翹出去的幾撮（左右交錯）
    F.capsule(H(-4.0, 1.0, 0.6), H(-6.0, 2.7 + sw * 0.3, -0.2), 0.8, 0.2, C.mane, 14);
    F.capsule(up([-6.8, sw * 0.7 - 1.2, 31.0]), up([-8.6, sw * 1.0 - 2.9, 30.0]), 0.8, 0.2, C.mane, 14);
    F.capsule(up([-7.8, sw * 1.0 + 1.0, 30.0]), up([-9.8, sw * 1.5 + 2.4, 29.0]), 0.8, 0.2, C.mane, 14);
    var hiM = function (k) { return (Math.floor(k * 3.4) & 1) ? null : C.maneHi; };
    F.line([m1[0], m1[1] - 0.4, m1[2] + 1.8], [m2[0], m2[1] - 0.4, m2[2] + 1.7], hiM, 14, 0, 0.6);
    F.line([m2[0], m2[1] - 0.3, m2[2] + 1.7], [m3[0], m3[1] - 0.2, m3[2] + 1.0], hiM, 14, 0, 0.6);
    F.ball(hc, [3.4, 3.1, 3.0], C.fur, 15, true);
    // 鼻子：往前伸的長吻，鼻樑一道亮邊，鼻頭全黑
    var sn0 = H(2.0, 0, -0.5), sn1 = H(8.7, 0, -1.7 + hd.pitch);
    F.capsule(sn0, sn1, 1.75, 1.0, function (t, f, r, u, nf, nr, nu) { return t > 0.86 ? C.nose : (nu > 0.9 && t > 0.12 ? C.furL : C.fur); }, 16);
    if (hd.open) {                                                                                                    // 張嘴：仰著頭，上顎抬起來，露出暗紅的嘴和白牙
      F.capsule(H(2.4, 0, -2.2), H(7.6, 0, -4.2), 1.5, 0.9, C.fur, 16);                                               // 下巴
      F.capsule(H(3.6, 0, -1.4), H(7.0, 0, -2.6), 1.15, 0.8, C.mouthT, 17);
      F.dot(H(7.4, 0.8, -2.2), C.fang, 17); F.dot(H(7.4, -0.8, -2.2), C.fang, 17); F.dot(H(6.2, 1.0, -1.8), C.fang, 17); F.dot(H(6.2, -1.0, -1.8), C.fang, 17);
    }
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      var e0 = H(-0.9, s * 2.3, 1.2), e1 = H(-3.3, s * 5.1, 2.4);
      F.capsule(e0, e1, 1.35, 0.15, C.ear, 15);                                                                    // 耳朵（往後外張的尖三角）
      F.line(v3(e0, e1, 0.12), v3(e0, e1, 0.6), C.earIn, 15, 0, 2.4);                                              // 耳朵裡面：一道淺色
      F.dot(H(2.2, s * 1.9, 1.6), C.eye, 20, 2.2);                                                                    // 眼睛：一點琥珀色的光
    }
    F.dot(H(-1.3, -4.6, 2.0), C.gold, 21, 3.2); F.dot(H(-0.8, -5.1, 1.8), C.goldL, 21, 3.2);                           // 左耳的金耳環：掛在耳朵外緣
    // ---- 菸：叼在右邊嘴角、斜斜往外，菸頭一點火光
    if (look.cig && !hd.open) {
      var c0 = H(7.2, 1.0, -1.2 + hd.pitch * 0.8), c1 = H(9.2, 3.1, -1.6 + hd.pitch);
      F.line(c0, c1, C.cig, 22);
      F.dot(c1, C.ember, 22, 2.4);
      info.cig = c1;
    }
    info.head = H(0, 0, 3.0);
  }

  // 顏色（[暗, 中, 亮, 反光]）：狼頭和鬃毛是最黑的；夾克畫成偏藍的深灰（黑皮革的反光），從上面看才分得出頭、鬃毛和肩膀
  function colorsOf(look) {
    var fur = hex(look.hair || '#17151c'), furL = hex(look.skin || '#34313d'), coat = look.coat || '#3a3c4b', gold = look.accent || '#e0b040';
    var C = {
      fur: [mul(furL, 0.46), mul(furL, 0.85), mul(furL, 1.28), mul(furL, 1.75)], furL: [mul(furL, 0.85), mul(furL, 1.3), mul(furL, 1.75), mul(furL, 2.2)],
      mane: [mul(fur, 0.5), mul(fur, 0.9), mul(fur, 1.4), mul(furL, 0.9)],
      coat: tones(coat, 0.72, 1.4, 1.9), coatD: tones(coat, 0.5, 0.85, 1.1), lapel: tones(coat, 1.1, 1.6, 2.0),
      shirt: tones(look.shirt || '#6a3fa8', 0.8, 1.2, 1.4), vest: tones(look.vest || '#8a5cc8', 0.82, 1.2, 1.35), vestD: tones(look.vest || '#8a5cc8', 0.42, 0.7, 0.9),
      trim: tones(look.vestTrim || '#c9c6d6', 0.62, 1.15, 1.25),
      pants: tones(look.pants || '#4a352e', 0.8, 1.45, 1.8), boots: tones(look.boots || '#121116', 0.7, 2.6, 5.0),
      nose: [[6, 5, 8], [10, 9, 13], [40, 37, 48], [84, 80, 98]]
    };
    C.ear = C.fur; C.maneHi = mul(furL, 1.1); C.earIn = [128, 96, 116];
    C.gold = hex(gold); C.goldL = mix(hex(gold), [255, 255, 255], 0.5); C.goldM = mix(hex(gold), [255, 255, 255], 0.25); C.goldD = mul(hex(gold), 0.6);
    C.eye = [255, 244, 190]; C.cig = [232, 228, 216]; C.ember = [255, 138, 60]; C.fang = [240, 236, 224];
    C.mouthT = [[110, 14, 24], [150, 22, 34], [190, 40, 52], [190, 40, 52]];
    C.outline = [10, 9, 14];
    C.shirt.ns = C.vest.ns = C.vestD.ns = C.trim.ns = true;      // 背心和襯衫只露出一小塊，不要被頭的影子壓暗
    return C;
  }

  /*
   * 產生整張圖集。回傳的 data 是 RGBA（寬 POSES × 48、高 8 × 48）。
   */
  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), cig = [], head = [];
    for (var dir = 0; dir < 8; dir++) {
      cig.push([]); head.push([]);
      for (var pose = 0; pose < POSES; pose++) {
        var F = new Frame(dir * Math.PI / 4), info = { cig: null, head: null }, x, y, i, j, k;
        drawBody(F, poseOf(pose), C, look, info);
        // 內框：隔壁是別的一節、而且高很多（頭在肩膀上面、身體在腿上面）→ 這一點壓暗，一身黑才分得出頭、身體和手腳
        var shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.p[i] < 90 && F.d[j] - F.d[i] > 3.2) { shade[i] = Math.max(shade[i], F.p[j] === 15 || F.p[j] === 16 ? 2 : 1); } }      // 頭（15、16）的邊描深一點：一身黑裡最要認得出來的是狼頭
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o = ((dir * CELL + y) * w + pose * CELL + x), o4 = o * 4, on = F.d[i] > -1e8;
          if (on) {
            var sk = shade[i] === 2 ? 0.36 : (shade[i] ? 0.56 : 1);
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1;      // 外框
          }
        }
        var pt = function (p) { if (!p) return null; var X = (p[0] * F.cs - p[1] * F.sn) * SC, Y = (p[0] * F.sn + p[1] * F.cs) * SC; return [Math.floor(AX + X), Math.floor(AY + Y * CY - p[2] * SC * CZ)]; };
        cig[dir].push(pt(info.cig)); head[dir].push(pt(info.head));
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, cig: cig, head: head };
  }

  return { build: build, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
