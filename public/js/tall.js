/*
 * PIXEL ARENA - 48×48 的高個子角色圖（V0.9.2，角色資料 look.tall）
 *
 * 一般角色的圖是從正上方看的（public/js/sprites.js 的 genCharSheet，16 ~ 32 格）；這裡是另一種：
 * 從斜上方看的全身（頭、上衣、褲子、鞋都看得到），格子 48×48，一樣是 8 個方向、程式產生、沒有外部圖片。
 * 做法：把身體拆成一節一節的立體形狀（圓柱、橢圓球、細線），擺好姿勢之後朝 8 個方向各投影一次，
 * 近的蓋住遠的，再照光的方向分成暗、中、亮三階，最後描外框——所以 8 個方向、每個姿勢都是同一個模型，不會對不起來。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Tall.build(look) 回傳
 *   { cell: 48, ax, ay（玩家的位置在格子裡的哪一點 = 兩腳中間）, poses, dirs: 8, w, h,
 *     data（RGBA，寬 poses × 48、高 8 × 48）, solid（同樣大小，1 = 有畫東西：做全白、全黑的剪影用）,
 *     cig[方向][姿勢] = 菸頭在那一格裡的位置 [x, y]（沒有叼菸就是 null）, head[方向][姿勢] = 頭頂的位置 }
 * public/js/sprites.js 把 data 貼到 canvas 上；render.js 照 POSE 挑姿勢。
 *
 * 座標：f 往前、r 往右、u 往上（單位大約是像素；腳底 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 目前只有一種頭（head: 'wolf'，狼之時刻）；之後的高個子角色照 look 的顏色和 head 加在 drawBody 裡。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Tall = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 39, N = CELL * CELL;
  var SC = 0.88;                                     // 整個人的大小（模型高 40 → 畫出來大約 31 px）
  var TILT = 58 * Math.PI / 180;                     // 鏡頭從正上方往下壓幾度（0 = 正上方、90 = 正側面）
  var CY = Math.cos(TILT), CZ = Math.sin(TILT);      // 畫面的 y = 地面的 y × CY − 高度 × CZ
  var ST = 0.5;                                      // 取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.55, LY = 0.32, LZ = 0.77;              // 光的方向（從左上、偏鏡頭這一邊照過來）
  /*
   * 姿勢（圖集的欄）：
   *   0、1 站著（雙手插口袋；1 是吸氣）　2 ~ 5 走路（雙手插口袋）　6 架式（剛出過手：雙拳舉在胸前）
   *   7 左拳、8 右拳（整個人往前壓、拳頭往前下方打）　9 踢（右腿往前掃）　10 衝刺（上身壓低、兩手往後甩）
   *   11 吼（仰頭、兩手張開）　12 ~ 15 架式走路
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

  // ---------------------------------------------------------------- 一格的畫布：顏色、深度（近的蓋住遠的）、是哪一節（描內框用）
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
    this._d = Y * CZ + Z * CY;                       // 離鏡頭多近（越大越近）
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
      c = pal[l > 0.86 ? 3 : (l > 0.42 ? 2 : (l < -0.12 ? 0 : 1))];
    }
    this.d[i] = d; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pid;
  };
  // 一節圓柱（兩頭是圓的，兩頭可以不一樣粗）：A → B。mat(t, f, r, u, nf, nr, nu) 回傳 pal（可以照位置換顏色）
  Frame.prototype.capsule = function (A, B, ra, rb, mat, pid) {
    var R = Math.max(ra, rb), f0 = Math.min(A[0], B[0]) - R, f1 = Math.max(A[0], B[0]) + R, r0 = Math.min(A[1], B[1]) - R, r1 = Math.max(A[1], B[1]) + R, u0 = Math.min(A[2], B[2]) - R, u1 = Math.max(A[2], B[2]) + R;
    var df = B[0] - A[0], dr = B[1] - A[1], du = B[2] - A[2], L2 = df * df + dr * dr + du * du || 1e-6, isFn = typeof mat === 'function', f, r, u;
    for (f = f0; f <= f1; f += ST) for (r = r0; r <= r1; r += ST) for (u = u0; u <= u1; u += ST) {
      var t = ((f - A[0]) * df + (r - A[1]) * dr + (u - A[2]) * du) / L2; t = t < 0 ? 0 : (t > 1 ? 1 : t);
      var qf = f - A[0] - df * t, qr = r - A[1] - dr * t, qu = u - A[2] - du * t, d = Math.sqrt(qf * qf + qr * qr + qu * qu), rad = ra + (rb - ra) * t;
      if (d > rad || d < rad - 1.1) continue;
      var k = d > 1e-4 ? 1 / d : 0, pal = isFn ? mat(t, f, r, u, qf * k, qr * k, qu * k) : mat;
      if (pal) this.put(f, r, u, pal, qf * k, qr * k, d > 1e-4 ? qu * k : 1, pid, pal.fix);
    }
  };
  // 橢圓球：中心 C、三個方向的半徑 R = [f, r, u]
  Frame.prototype.ball = function (C, R, mat, pid) {
    var isFn = typeof mat === 'function', f, r, u, minR = Math.min(R[0], R[1], R[2]), inner = Math.max(0, 1 - 1.1 / minR);
    for (f = -R[0]; f <= R[0]; f += ST) for (r = -R[1]; r <= R[1]; r += ST) for (u = -R[2]; u <= R[2]; u += ST) {
      var a = f / R[0], b = r / R[1], c = u / R[2], v = a * a + b * b + c * c;
      if (v > 1 || v < inner * inner) continue;
      var nf = a / R[0], nr = b / R[1], nu = c / R[2], nl = Math.sqrt(nf * nf + nr * nr + nu * nu) || 1;
      var pal = isFn ? mat(0, C[0] + f, C[1] + r, C[2] + u, nf / nl, nr / nl, nu / nl) : mat;
      if (pal) this.put(C[0] + f, C[1] + r, C[2] + u, pal, nf / nl, nr / nl, nu / nl, pid, pal.fix);
    }
  };
  // 直立的柱子（軀幹）：高度 u0 ~ u1，每一層是一個橢圓（中心在 cf(u)、半徑 rf(u) × rr(u)），頂端封起來
  Frame.prototype.column = function (u0, u1, cf, rfF, rrF, mat, pid) {
    var f, r, u;
    for (u = u0; u <= u1 + 1e-6; u += ST) {
      var c = cf(u), rf = rfF(u), rr = rrF(u), top = u > u1 - ST;
      for (f = -rf; f <= rf; f += ST) for (r = -rr; r <= rr; r += ST) {
        var v = (f * f) / (rf * rf) + (r * r) / (rr * rr);
        if (v > 1 || (!top && v < 0.4)) continue;
        var nf = f / (rf * rf), nr = r / (rr * rr), nl = Math.sqrt(nf * nf + nr * nr) || 1, edge = v > 0.62;
        var pal = mat(u, c + f, r, Math.atan2(r, f), v);
        if (pal) this.put(c + f, r, u, pal, edge ? nf / nl : nf / nl * 0.4, edge ? nr / nl : nr / nl * 0.4, edge ? 0.15 : 0.9, pid, pal.fix);
      }
    }
  };
  // 一顆、一條不打光的細節（鍊子、耳環、眼睛、菸）：bias 讓它浮在表面上
  Frame.prototype.dot = function (P, col, pid, bias) { this.put(P[0], P[1], P[2], col, 0, 0, 1, pid || 99, true, bias || 1.2); };
  Frame.prototype.line = function (A, B, col, pid, n) {
    n = n || Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 0.4) || 1;
    for (var i = 0; i <= n; i++) this.dot(v3(A, B, i / n), typeof col === 'function' ? col(i / n) : col, pid);
  };

  // ---------------------------------------------------------------- 姿勢
  /*
   * 一個姿勢的資料（左 = r 負的那一邊）：
   *   lean 上身往前傾多少（肩膀的位置；負的 = 往後仰）、bob 上身整個上下移多少、twist 肩膀轉多少（正 = 左肩往前）、
   *   head { f, u 頭的位移, pitch 鼻子往上抬多少, open 張嘴 }、sway 鬃毛往旁邊甩多少、
   *   arm[0 左, 1 右] { e 手肘, h 手, hide 手藏在口袋裡 }（站直時的座標，會跟著 lean / bob / twist 動）、
   *   leg[0 左, 1 右] { k 膝蓋, a 腳踝, t 腳尖 }
   */
  function standLeg(s, ff) { ff = ff || 0; return { k: [0.4 + ff * 0.4, s * 2.0, 10.6], a: [-0.4 + ff, s * 2.1, 1.8], t: [2.5 + ff, s * 2.4, 1.0] }; }
  function pocketArm(s, k) { return { e: [-1.1 - (k || 0), s * 5.7, 24.6], h: [1.1, s * 4.0, 20.7], hide: true }; }
  function guardArm(s, lead) { return lead ? { e: [2.2, s * 4.9, 25.4], h: [5.4, s * 2.3, 29.6] } : { e: [0.7, s * 5.3, 25.2], h: [3.6, s * 2.7, 28.6] }; }
  // 走路的四格：0 左腳在前、1 交會（右腳抬起來）、2 右腳在前、3 交會（左腳抬起來）
  function walkLegs(i) {
    var fwd = function (s) { return { k: [2.9, s * 2.0, 10.9], a: [3.7, s * 2.1, 2.0], t: [6.6, s * 2.3, 1.7] }; };
    var back = function (s) { return { k: [-1.0, s * 2.0, 10.3], a: [-4.2, s * 2.1, 2.7], t: [-1.9, s * 2.3, 0.9] }; };
    var lift = function (s) { return { k: [2.3, s * 2.0, 11.6], a: [-0.6, s * 2.1, 4.0], t: [2.0, s * 2.3, 2.6] }; };
    var plant = function (s) { return standLeg(s, 0.2); };
    return i === 0 ? [fwd(-1), back(1)] : (i === 1 ? [plant(-1), lift(1)] : (i === 2 ? [back(-1), fwd(1)] : [lift(-1), plant(1)]));
  }
  function poseOf(i) {
    var P = { lean: 0, bob: 0, twist: 0, head: { f: 0, u: 0, pitch: 0, open: false }, sway: 0, arm: [pocketArm(-1), pocketArm(1)], leg: [standLeg(-1), standLeg(1)] }, w;
    if (i === POSE.IDLE2) { P.bob = 0.5; P.arm = [pocketArm(-1, 0.3), pocketArm(1, 0.3)]; }
    else if (i >= POSE.WALK && i < POSE.WALK + 4) {
      w = i - POSE.WALK; P.leg = walkLegs(w); P.bob = (w & 1) ? 0.4 : -0.4; P.lean = 0.6;
      P.twist = w === 0 ? 0.12 : (w === 2 ? -0.12 : 0); P.sway = w === 0 ? 0.8 : (w === 2 ? -0.8 : 0);
    } else if (i === POSE.GUARD) {
      P.lean = 0.9; P.bob = -0.6; P.arm = [guardArm(-1, true), guardArm(1, false)];
      P.leg = [{ k: [2.2, -2.1, 10.2], a: [1.8, -2.2, 1.8], t: [4.7, -2.5, 1.0] }, { k: [-0.4, 2.2, 10.0], a: [-2.2, 2.3, 1.8], t: [0.5, 2.9, 1.0] }];
    } else if (i === POSE.PUNCH_L || i === POSE.PUNCH_R) {
      var L = i === POSE.PUNCH_L;
      P.lean = 4.2; P.bob = -2.4; P.twist = L ? 0.42 : -0.42; P.head.f = 0.6; P.head.u = -0.4;
      P.arm = L ? [{ e: [5.0, -3.2, 25.8], h: [10.2, -1.4, 21.6] }, { e: [-0.6, 5.5, 25.6], h: [1.6, 3.8, 28.0] }]
        : [{ e: [-0.6, -5.5, 25.6], h: [1.6, -3.8, 28.0] }, { e: [5.0, 3.2, 25.8], h: [10.6, 1.2, 21.2] }];
      P.leg = L ? [{ k: [3.6, -2.1, 9.6], a: [3.0, -2.2, 1.8], t: [5.9, -2.5, 1.0] }, { k: [-0.6, 2.2, 10.0], a: [-3.4, 2.3, 2.2], t: [-0.8, 2.8, 0.9] }]
        : [{ k: [2.4, -2.1, 9.8], a: [1.8, -2.2, 1.8], t: [4.7, -2.5, 1.0] }, { k: [-0.2, 2.2, 9.8], a: [-3.6, 2.3, 2.4], t: [-1.0, 2.8, 0.9] }];
    } else if (i === POSE.KICK) {                      // 右腿往前掃：膝蓋抬起來、小腿甩出去，上身往後仰，右手往後擺保持平衡
      P.lean = -2.6; P.bob = 0.2; P.twist = -0.3; P.head.f = -0.3;
      P.arm = [{ e: [1.6, -5.0, 25.6], h: [4.2, -2.6, 28.8] }, { e: [-2.6, 5.9, 25.4], h: [-4.8, 6.8, 22.0] }];
      P.leg = [{ k: [-0.2, -2.1, 10.4], a: [-1.0, -2.2, 1.8], t: [1.8, -2.8, 1.0] }, { k: [5.6, 1.9, 15.2], a: [11.2, 1.6, 9.2], t: [13.6, 1.5, 11.4] }];
    } else if (i === POSE.DASH) {                      // 整個人往前撲：上身壓得很低，兩手往後甩，步子跨得很大
      P.lean = 6.4; P.bob = -3.6; P.head.f = 1.2; P.head.u = -1.2; P.head.pitch = -0.4; P.sway = 0;
      P.arm = [{ e: [-3.0, -5.3, 27.4], h: [-7.2, -5.6, 27.0] }, { e: [-3.0, 5.3, 27.4], h: [-7.2, 5.6, 26.4] }];
      P.leg = [{ k: [5.4, -2.0, 9.6], a: [5.8, -2.1, 2.2], t: [8.8, -2.3, 1.6] }, { k: [-2.2, 2.0, 8.6], a: [-7.0, 2.1, 5.0], t: [-9.4, 2.2, 3.0] }];
    } else if (i === POSE.ROAR) {                      // 吼：兩腳站開、胸口挺出去、仰頭張嘴，兩手往兩邊張開
      P.lean = -1.4; P.bob = 0.3; P.head.f = -0.6; P.head.u = 0.5; P.head.pitch = 2.4; P.head.open = true;
      P.arm = [{ e: [0.4, -7.2, 25.4], h: [2.2, -9.0, 21.4] }, { e: [0.4, 7.2, 25.4], h: [2.2, 9.0, 21.4] }];
      P.leg = [{ k: [0.6, -2.9, 10.4], a: [-0.2, -3.6, 1.8], t: [2.6, -4.2, 1.0] }, { k: [0.6, 2.9, 10.4], a: [-0.2, 3.6, 1.8], t: [2.6, 4.2, 1.0] }];
    } else if (i >= POSE.GUARD_WALK && i < POSE.GUARD_WALK + 4) {
      w = i - POSE.GUARD_WALK; P.leg = walkLegs(w); P.bob = ((w & 1) ? 0.3 : -0.5) - 0.4; P.lean = 1.2;
      P.arm = [guardArm(-1, true), guardArm(1, false)]; P.sway = w === 0 ? 0.6 : (w === 2 ? -0.6 : 0);
    }
    return P;
  }

  // ---------------------------------------------------------------- 身體（head: 'wolf'）
  function drawBody(F, P, C, look, info) {
    var HIP = 19.4 + Math.min(0, P.bob) * 0.6;       // 屁股的高度（上身壓低時跟著蹲一點）
    var ct = Math.cos(P.twist), st = Math.sin(P.twist);
    // 上半身的點：照高度往前傾（lean）、上下移（bob）；肩膀以上再照 twist 轉
    function up(p) {
      var k = clamp((p[2] - 19) / 11, 0, 1.3), tk = clamp((p[2] - 21) / 8, 0, 1), c = 1 + (ct - 1) * tk, s = st * tk;
      var f = p[0] * c + p[1] * s, r = -p[0] * s + p[1] * c;
      return [f + P.lean * k, r, p[2] + P.bob * clamp((p[2] - 12) / 8, 0, 1)];
    }
    var i, s, pid;

    // ---- 腿、鞋（褲子：深棕；鞋：黑皮鞋，鞋尖一點反光）
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var G = P.leg[i], hip = [P.lean * 0.05, s * 1.8, HIP];
      pid = 2 + i;
      F.capsule(hip, G.k, 1.85, 1.6, C.pants, pid);
      F.capsule(G.k, G.a, 1.6, 1.3, function (t) { return t > 0.9 ? C.boots : C.pants; }, pid);
      F.capsule(G.a, G.t, 1.35, 1.15, C.boots, 4 + i);
    }
    // ---- 骨盆：褲子；兩側和後面蓋著夾克的下襬
    F.ball([P.lean * 0.08, 0, HIP + 0.3], [2.4, 3.5, 2.5], function (t, f, r, u) { return u > HIP + 0.9 ? (f > 0.6 && Math.abs(r) < 2.6 ? C.belt : C.coat) : C.pants; }, 6);
    // ---- 軀幹：黑皮夾克敞開，裡面是紫襯衫和紫銀花紋的背心
    var T0 = HIP + 0.8, T1 = 31.0 + P.bob, tw = P.twist;
    function tk(u) { return clamp((u - T0) / (T1 - T0), 0, 1); }
    F.column(T0, T1, function (u) { return P.lean * clamp((u - P.bob - 19) / 11, 0, 1.3); },
      function (u) { var k = tk(u); return k > 0.9 ? lerp(2.6, 1.9, (k - 0.9) / 0.1) : lerp(2.25, 2.75, Math.min(1, k / 0.7)); },
      function (u) { var k = tk(u); return k > 0.9 ? lerp(4.7, 3.5, (k - 0.9) / 0.1) : lerp(3.3, 4.7, Math.min(1, k / 0.85)); },
      function (u, f, r, ang, v) {
        var k = tk(u), a = ang + tw * k, front = Math.cos(a) > 0.05, rr = Math.sin(a) * lerp(3.3, 4.7, k), open = lerp(2.3, 3.2, k);
        if (front && Math.abs(rr) < open && v > 0.3) {
          if (Math.abs(rr) > open - 0.55) return C.lapel;                                    // 夾克的門襟（一條灰亮的邊）
          if (k > 0.7) return Math.abs(rr) < (k - 0.74) * 4.6 ? C.fur : C.shirt;              // 襯衫的領口敞開，露出一點胸口的毛
          if (Math.abs(rr) < 0.3) return C.vestD;                                            // 背心的排扣
          var hx = Math.floor((rr + 9) * 1.25), hu = Math.floor(u * 1.25);
          return ((hx + hu) & 1) && hash(hx, hu, 7) > 0.25 ? C.trim : C.vest;                // 紫底銀紋
        }
        if (k < 0.1) return C.coatD;                                                         // 夾克的下襬（羅紋）
        return hash(Math.floor(a * 3.2), Math.floor(u * 0.8), 3) > 0.86 ? C.sheen : C.coat;  // 皮面零星的反光
      }, 7);
    // ---- 脖子、項鍊（金色粗鍊，垂在胸口）
    var neck0 = up([0.2, 0, 30.6]), neck1 = up([0.7, 0, 33.4]);
    F.capsule(neck0, neck1, 1.7, 1.5, C.fur, 8);
    for (i = -9; i <= 9; i++) {
      var ck = i / 9, cu = 31.4 - 4.2 * (1 - ck * ck), cr = 2.9 * ck, cfz = 2.2 + (1 - Math.abs(ck)) * 0.7, cp = up([cfz, cr, cu]);
      F.dot(cp, (i & 1) ? C.goldL : C.gold, 9);
      if (Math.abs(ck) < 0.7) F.dot([cp[0], cp[1], cp[2] - 0.6], (i & 1) ? C.goldD : C.gold, 9);
    }
    // ---- 腰鍊：從左前腰垂下去、繞回左後腰
    for (i = 0; i <= 12; i++) {
      var wk = i / 12, wf = lerp(2.5, -1.6, wk), wr = -lerp(2.3, 3.6, Math.sin(wk * Math.PI) * 0.5 + wk * 0.5), wu = HIP + 1.4 - 3.9 * Math.sin(wk * Math.PI);
      F.dot([wf + P.lean * 0.08, wr, wu], (i & 1) ? C.goldL : C.gold, 9);
    }
    F.dot([2.5 + P.lean * 0.08, 0, HIP + 1.5], C.goldL, 9);                                  // 皮帶扣
    // ---- 手臂：夾克的袖子、袖口一圈羅紋、黑色的手
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var A = P.arm[i], sh = up([0, s * 4.5, 29.6]), el = up(A.e), ha = up(A.h);
      pid = 10 + i;
      F.capsule(sh, el, 1.75, 1.5, C.coat, pid);
      F.capsule(el, ha, 1.5, 1.3, function (t) { return t > 0.8 ? C.coatD : C.coat; }, pid);
      if (!A.hide) F.ball(ha, [1.5, 1.4, 1.5], C.fur, 12 + i);
    }
    // ---- 頭：狼頭（黑毛）、長鼻子、兩隻尖耳朵、後腦一道長鬃毛
    var hd = P.head, hb = up([0.6, 0, 36.6]), hc = [hb[0] + hd.f, hb[1], hb[2] + hd.u];
    function H(f, r, u) { return [hc[0] + f, hc[1] + r, hc[2] + u]; }
    // 鬃毛：從頭頂沿著後腦、後頸一路拖到背上，髮尾往外翹；一絲一絲的反光
    var mane = function (t, f, r, u) { return hash(Math.floor(r * 2.3 + 20), Math.floor(u * 0.7), 5) > 0.62 ? C.maneL : C.mane; };
    var m0 = H(-1.4, 0, 2.9), m1 = H(-3.9, P.sway * 0.3, -0.4), m2 = up([-4.6, P.sway * 0.7, 30.4]), m3 = up([-5.3, P.sway * 1.2, 25.6]), m4 = up([-4.8, P.sway * 1.8, 20.6]);
    F.capsule(m0, m1, 2.1, 2.9, mane, 14); F.capsule(m1, m2, 2.9, 2.7, mane, 14); F.capsule(m2, m3, 2.7, 2.0, mane, 14); F.capsule(m3, m4, 2.0, 0.4, mane, 14);
    F.capsule(H(-0.6, 0, 3.4), H(-3.2, P.sway * 0.2, 4.6), 1.3, 0.3, mane, 14);                                       // 頭頂往後豎起來的一撮
    F.capsule(H(-2.6, 0, 2.2), H(-6.4, P.sway * 0.4, 3.4), 1.2, 0.2, mane, 14);                                      // 翹起來的幾撮
    F.capsule(up([-5.0, P.sway * 0.8 - 1.3, 29.6]), up([-7.6, P.sway - 2.0, 28.0]), 1.1, 0.2, mane, 14);
    F.capsule(up([-5.4, P.sway * 1.0 + 1.1, 26.6]), up([-7.8, P.sway * 1.3 + 1.8, 24.2]), 1.1, 0.2, mane, 14);
    F.capsule(up([-5.2, P.sway * 1.4 - 0.6, 23.4]), up([-6.9, P.sway * 1.8 - 1.2, 20.6]), 0.9, 0.2, mane, 14);
    F.ball(hc, [3.4, 2.95, 3.05], C.fur, 15);
    var sn0 = H(2.4, 0, -0.5), sn1 = H(8.4, 0, -1.7 + hd.pitch);
    F.capsule(sn0, sn1, 1.8, 1.0, function (t, f, r, u, nf, nr, nu) { return t > 0.88 ? C.nose : (nu > 0.55 ? C.furL : C.fur); }, 16);
    if (hd.open) {                                                                                                    // 張嘴：下巴往下掉，嘴裡暗紅、兩排白牙
      var jw = H(7.0, 0, -4.4 + hd.pitch * 0.4);
      F.capsule(H(2.2, 0, -1.9), jw, 1.3, 0.7, C.fur, 16);
      F.capsule(H(3.2, 0, -1.8 + hd.pitch * 0.2), H(6.6, 0, -3.0 + hd.pitch * 0.6), 1.0, 0.7, C.mouthT, 17);
      F.dot(H(7.4, 0.7, -2.4 + hd.pitch * 0.9), C.fang, 17); F.dot(H(7.4, -0.7, -2.4 + hd.pitch * 0.9), C.fang, 17); F.dot(H(6.6, 0.6, -3.6 + hd.pitch * 0.5), C.fang, 17); F.dot(H(6.6, -0.6, -3.6 + hd.pitch * 0.5), C.fang, 17);
    }
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.capsule(H(-0.9, s * 1.7, 2.1), H(-1.6, s * 2.8, 7.4), 1.45, 0.25, C.fur, 18 + i);                              // 耳朵
      F.dot(H(-0.4, s * 2.1, 4.0), C.earIn, 18 + i); F.dot(H(-0.5, s * 2.3, 5.0), C.earIn, 18 + i);
      F.dot(H(2.9, s * 1.95, 0.9), C.eye, 20);                                                                         // 眼睛：一點細細的光
    }
    F.dot(H(-1.0, -3.2, 3.0), C.goldL, 21); F.dot(H(-1.0, -3.6, 2.2), C.gold, 21); F.dot(H(-1.0, -3.2, 1.5), C.goldD, 21); F.dot(H(-0.4, -3.4, 2.2), C.gold, 21);   // 左耳的金耳環
    // ---- 菸：叼在嘴角，菸頭一點火光
    if (look.cig && !hd.open) {
      var c0 = H(7.6, 0, -2.9 + hd.pitch * 0.8), c1 = H(10.6, 0, -3.9 + hd.pitch);
      F.line(c0, c1, C.cig, 22);
      F.dot(c1, C.ember, 22, 2.4);                                                                                     // 菸頭的火光（蓋在最上面：從正側面看整根菸一樣近）
      info.cig = c1;
    }
    info.head = H(0, 0, 4.0);
  }

  function colorsOf(look) {
    var fur = look.hair || '#17151c', furL = look.skin || '#34313d', coat = look.coat || '#1f1e26', gold = look.accent || '#e0b040';
    var C = {
      fur: [mul(hex(fur), 0.62), hex(fur), hex(furL), mul(hex(furL), 1.5)], furL: [hex(fur), hex(furL), mul(hex(furL), 1.5), mul(hex(furL), 1.9)],
      mane: [mul(hex(fur), 0.42), mul(hex(fur), 0.7), mul(hex(fur), 1.15), mul(hex(furL), 1.0)], maneL: [mul(hex(furL), 0.9), mul(hex(furL), 1.35), mul(hex(furL), 1.8), mul(hex(furL), 2.2)],
      coat: tones(coat, 0.72, 1.7, 2.7), coatD: tones(coat, 0.55, 1.25, 1.7), sheen: [mul(hex(coat), 1.5), mul(hex(coat), 2.2), mul(hex(coat), 2.9), mul(hex(coat), 3.5)],
      lapel: tones(coat, 1.3, 2.4, 3.2),
      shirt: tones(look.shirt || '#6a3fa8', 0.68, 1.28, 1.5), vest: tones(look.vest || '#8a5cc8', 0.66, 1.22, 1.4), vestD: tones(look.vest || '#8a5cc8', 0.42, 0.7, 0.9),
      trim: tones(look.vestTrim || '#c9c6d6', 0.62, 1.15, 1.25),
      pants: tones(look.pants || '#3a2b27', 0.66, 1.4, 1.75), boots: tones(look.boots || '#121116', 0.6, 2.4, 4.6),
      nose: [[8, 7, 10], [14, 12, 18], [52, 48, 62], [96, 92, 112]], belt: [[12, 10, 12], [24, 20, 22], [44, 38, 40], [70, 62, 62]]
    };
    ['gold', 'goldL', 'goldD', 'eye', 'earIn', 'cig', 'ember', 'mouth', 'fang'].forEach(function (k) { C[k] = null; });
    C.gold = hex(gold); C.goldL = mix(hex(gold), [255, 255, 255], 0.5); C.goldD = mul(hex(gold), 0.6);
    C.eye = [236, 220, 160]; C.earIn = mul(hex(furL), 1.6); C.cig = [232, 228, 216]; C.ember = [255, 138, 60]; C.mouth = [150, 22, 34]; C.fang = [240, 236, 224];
    C.mouthT = [[110, 14, 24], [150, 22, 34], [190, 40, 52], [190, 40, 52]];
    C.outline = [10, 9, 14];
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
        // 內框：隔壁是別的一節、而且近很多（手臂在身體前面、腿在另一條腿前面）→ 這一點壓暗，黑衣服才分得出手腳
        var shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.p[i] < 90 && F.d[j] - F.d[i] > 2.4) { shade[i] = 1; break; } }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o = ((dir * CELL + y) * w + pose * CELL + x), o4 = o * 4, on = F.d[i] > -1e8;
          if (on) {
            var sk = shade[i] ? 0.5 : 1;
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1;      // 外框
          }
        }
        var pt = function (p) { if (!p) return null; F.at(p[0], p[1], p[2]); var X = (p[0] * F.cs - p[1] * F.sn) * SC, Y = (p[0] * F.sn + p[1] * F.cs) * SC; return [Math.floor(AX + X), Math.floor(AY + Y * CY - p[2] * SC * CZ)]; };
        cig[dir].push(pt(info.cig)); head[dir].push(pt(info.head));
      }
    }
    return { cell: CELL, ax: AX, ay: AY, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, cig: cig, head: head };
  }

  return { build: build, CELL: CELL, AX: AX, AY: AY, POSES: POSES, POSE: POSE };
});
