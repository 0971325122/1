/*
 * PIXEL ARENA - 魔彈射手的角色圖（V0.16，角色資料 look.head = 'marksman' ＋ look.tall；測試用角色「魔彈射手」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是原創的：
 *   寬簷帽（帽簷前緣微微收尖、帽冠上一道摺痕、一圈金色帽帶、右邊插一根往後掃的長羽毛），帽簷底下只看得到兩點藍光；
 *   深藍黑色的長外套——兩層短披肩、金色的滾邊、衣襬在身後開衩成四片；一束灰白的長髮從帽子後面垂下來；
 *   雙手拿著一把比身體還長的獵槍（木頭槍托、刻了金紋的機匣、細長的槍管），槍身燒著藍黑色的火（會動的火由 devilshot.js 一格一格畫，這裡只有火的根）。
 * 做法和 public/js/rider.js 一樣：把身體拆成立體的形狀（管子、橢圓球、圓盤），擺好姿勢，朝 8 個方向各從正上方投影一次，高的蓋住低的，
 * 再照光的方向分成暗、中、亮、反光四階，最後描外框。每一格姿勢都是重新擺、重新畫的（不是把同一張圖平移或縮放）。獵槍直接畫在角色圖裡（武器資料的 body: true）。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Marksman.build(look) 回傳（格式和 PA.Tall.build() 一樣）
 *   { cell: 48, ax, ay（玩家的位置在格子裡的哪一點 = 格子正中間）, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid（1 = 有畫東西）,
 *     head[方向][姿勢] = 帽子的中心（頭像用）,
 *     info[方向][姿勢] = { hat 帽子, muzzle 槍口, barrel [槍管上的三個點], hand 左手, eyes [兩點藍光], tail 衣襬尾端, hem [衣襬四片的尖端] } }
 * public/js/sprites.js 把 data 貼到 canvas 上；public/js/devilshot.js 照 pick() 挑姿勢、照 info 畫火。
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 顏色照 look：coat 外套、trim 披肩和衣襬的亮面、accent 金色、pack 帽子、hair 頭髮、sheath 槍托、boots 靴子、flame 火、glow 火的芯和眼睛、skin 臉。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Marksman = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來）
  var UP = 0, LIFT = 9, RING = 15;                   // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條和名字抬高多少、身邊的圈畫多大
  /*
   * 姿勢（圖集的欄）：
   *   0 ~ 3 站著（獵槍斜抱在身前；呼吸、衣襬和羽毛輕輕擺）　4 ~ 7 走路
   *   8 ~ 11 瞄準（槍托抵肩、槍管朝前；四格循環）　12、13 畫法陣（左手離開槍身，往前伸出去劃）
   *   14 ~ 16 前搖（身體往前壓、衣襬被風掀起來，一格比一格開）　17、18 開槍（後座：槍口上揚、身體往後仰，再收回來）
   *   19 ~ 22 凝聚技能（槍豎在身側，左手舉起來托著法陣；四格循環）　23、24 第七發掉頭（回頭、一手按著帽子往後退）
   *   25 ~ 29 倒下（中彈、膝蓋彎下去、帽子飛掉、往後倒、躺平）
   */
  var POSE = { IDLE: 0, WALK: 4, AIM: 8, DRAW: 12, CAST: 14, FIRE: 17, SKILL: 19, DOOM: 23, FALL: 25 }, POSES = 30;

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

  // 圓盤（帽簷）：中心 C、兩個方向的半徑、往下垂多少（邊緣比中間低）、整個傾斜（往前 tf、往右 tr）；mat(k 離中心多遠 0 ~ 1, 角度) → 調色盤
  Frame.prototype.disc = function (C, rf, rr, droop, tf, tr, mat, pid) {
    var mx = Math.max(rf, rr), nR = Math.ceil(mx / ST), i, j;
    for (i = 0; i <= nR; i++) {
      var k = i / nR, nA = Math.max(1, Math.ceil(6.2832 * mx * k / ST));
      for (j = 0; j < nA; j++) {
        var a = 6.2832 * j / nA, ca = Math.cos(a), sa = Math.sin(a), pt = 1 + 0.12 * Math.max(0, ca) * Math.max(0, ca) * k;      // 前緣微微收尖
        var f = ca * rf * k * pt, r = sa * rr * k, u = -droop * k * k - f * tf - r * tr;
        var pal = mat(k, a); if (!pal) continue;
        this.put([C[0] + f, C[1] + r, C[2] + u], pal, norm([ca * 0.32 * k + tf * 0.8, sa * 0.32 * k + tr * 0.8, 1]), pid);
      }
    }
  };

  // ---------------------------------------------------------------- 顏色
  function colorsOf(look) {
    var coat = hex(look.coat || '#1f2740'), trim = hex(look.trim || '#46598c'), gold = hex(look.accent || '#d8b45a'), hat = hex(look.pack || '#2a2f45'), hair = hex(look.hair || '#8c93a8'),
      wood = hex(look.sheath || '#4a3a34'), boots = hex(look.boots || '#12141f'), flame = hex(look.flame || '#3f6bff'), core = hex(look.glow || '#a9c4ff'), skin = hex(look.skin || '#d9b79c'), W = [255, 255, 255];
    var C = {
      // [暗, 中, 亮, 反光]：朝上的面是「亮」那一階
      coat: [mul(coat, 0.55), mul(coat, 0.82), mul(coat, 1.12), mix(coat, trim, 0.5)],
      coatD: [mul(coat, 0.42), mul(coat, 0.6), mul(coat, 0.82), mul(coat, 1.05)],
      cape: [mul(coat, 0.7), mul(coat, 1.05), mix(coat, trim, 0.42), mix(coat, trim, 0.85)],
      capeL: [mix(coat, trim, 0.2), mix(coat, trim, 0.5), mix(coat, trim, 0.78), mix(trim, W, 0.16)],
      gold: [mul(gold, 0.5), mul(gold, 0.74), gold, mix(gold, W, 0.45)],
      hat: [mul(hat, 0.66), mul(hat, 1.02), mix(hat, trim, 0.36), mix(hat, trim, 0.8)],
      hatD: [mul(hat, 0.5), mul(hat, 0.72), mul(hat, 0.95), mul(hat, 1.2)],
      hatEdge: [mix(hat, trim, 0.4), mix(hat, trim, 0.9), mix(trim, W, 0.22), mix(trim, W, 0.42)],
      crown: [mul(hat, 0.8), mix(hat, trim, 0.4), mix(hat, trim, 0.85), mix(trim, W, 0.28)],
      hair: [mul(hair, 0.5), mul(hair, 0.76), hair, mix(hair, W, 0.45)],
      wood: [mul(wood, 0.55), mul(wood, 0.85), mix(wood, [190, 130, 84], 0.28), mix(wood, [220, 170, 120], 0.5)],
      steel: [[34, 38, 54], [58, 64, 88], [96, 106, 140], [190, 202, 232]],
      boots: [mul(boots, 0.7), boots, mul(boots, 2), mul(boots, 3)],
      glove: [mul(boots, 0.9), mul(boots, 1.7), mul(boots, 2.6), mul(boots, 3.6)],
      pants: [mul(coat, 0.36), mul(coat, 0.52), mul(coat, 0.7), mul(coat, 0.9)],
      skin: [mul(skin, 0.6), mul(skin, 0.84), skin, mix(skin, W, 0.3)]
    };
    C.goldF = fixed(gold.slice()); C.goldL = fixed(mix(gold, W, 0.5)); C.flame = fixed(flame.slice()); C.core = fixed(core.slice()); C.flameD = fixed(mix(flame, [8, 10, 26], 0.62)); C.white = fixed([240, 246, 255]);
    C.crease = fixed(mul(hat, 0.62)); C.feather = fixed(mix(flame, core, 0.45)); C.featherD = fixed(mix(flame, [16, 20, 50], 0.35)); C.featherL = fixed(mix(core, W, 0.35)); C.eye = fixed(mix(core, W, 0.35)); C.lid = fixed(mul(skin, 0.45));
    C.outline = [7, 8, 14];
    return C;
  }

  // ---------------------------------------------------------------- 獵槍：S 槍托抵著的位置（尾端）、ang 槍口朝哪裡（0 = 正前方，正的往右）、pitch 槍口往上翹多少、k 看起來多長（豎起來的時候短）
  var STOCK = 6, BODY = 4.6, BARREL = 14.8;
  function rifle(F, C, S, ang, pitch, info, cold) {
    var d = norm([Math.cos(ang), Math.sin(ang), pitch || 0]), side = norm([-d[1], d[0], 0]), i;
    var g0 = along(S, d, STOCK), g1 = along(g0, d, BODY), mz = along(g1, d, BARREL);
    F.tube([S[0], S[1], S[2] - 0.6], along(S, d, STOCK * 0.55), 1.7, 1.35, C.wood, 21);      // 槍托（尾端寬、往前收）
    F.tube(along(S, d, STOCK * 0.55), g0, 1.2, 1.1, C.wood, 21);
    F.line(along(S, side, -1.2), along(S, side, 1.2), C.goldF, 21, 1.4);                     // 槍托尾端的金底板
    F.tube(g0, g1, 1.3, 1.25, C.steel, 22);                                                  // 機匣
    F.dot(along(g0, d, 1.2), C.goldF, 22, 1.8); F.dot(along(g0, d, 2.4), C.goldL, 22, 1.8); F.dot(along(g0, d, 3.6), C.goldF, 22, 1.8);      // 刻在上面的金紋
    F.dot(along(along(g0, d, 1.4), side, 1.7), C.goldF, 22, 1.2);                            // 擊錘
    F.tube(g1, along(g1, d, 5.4), 1.15, 1.0, C.wood, 23);                                    // 護木
    F.tube(along(g1, d, 5), mz, 0.82, 0.72, C.steel, 24);                                    // 槍管
    F.dot(along(g1, d, 5.4), C.goldF, 24, 1.4); F.dot(along(g1, d, 10.4), C.goldF, 24, 1.4);
    F.ball(mz, [1.05, 1.05, 1.0], C.steel, 24);
    if (!cold) for (i = 0; i < 6; i++) {                                                     // 火的根：貼著槍管兩側一點一點的藍（會動的火由 devilshot.js 蓋上去）
      var q = along(along(g1, d, 3 + i * 2.1), side, i & 1 ? 1.05 : -1.05);
      F.dot(q, i % 3 === 1 ? C.core : (i & 1 ? C.flame : C.flameD), 25, 0.8);
    }
    info.muzzle = along(mz, d, 0.8); info.barrel = [along(g1, d, 3), along(g1, d, 7.4), along(g1, d, 11.8)];
    return { grip: along(S, d, STOCK + 0.4), fore: along(g1, d, 2.6) };
  }

  // 外套的衣襬：身後開衩的四片，邊緣滾一條金線；spread 張開多少、lenK 多長、lift 掀起來多高、sway 往旁邊甩
  function hem(F, C, T, spread, lenK, lift, sway, info) {
    info.hem = [];
    for (var i = 0; i < 4; i++) {
      var q = i - 1.5, L = (i === 0 || i === 3 ? 4.2 : 6) * lenK, A = [T[0] - 1.6, T[1] + q * 2.5, 14], B = [T[0] - 3 - L, T[1] + q * (3.1 + spread * 1.9) + sway * (1 + (i & 1) * 0.35), 3 + lift * (i === 0 || i === 3 ? 1 : 0.75)];
      F.tube(A, B, 2.5, 1.7, function (t, n) { return t > 0.9 ? C.cape : (Math.abs(n[1]) > 0.86 ? C.coatD : C.coat); }, 8 + (i & 1));
      var dr = norm([B[0] - A[0], B[1] - A[1], 0]), sd = [-dr[1], dr[0], 0];
      F.line(along(B, sd, -1.5), along(B, sd, 1.5), C.goldF, 8 + (i & 1), 2.1);              // 下緣的滾邊
      if (i === 0 || i === 3) F.line(along(v3(A, B, 0.45), sd, i ? 2 : -2), along(B, sd, i ? 1.6 : -1.6), C.goldF, 8 + (i & 1), 1.6);
      info.hem.push([B[0] - 1, B[1], B[2]]);
    }
    info.tail = [T[0] - 4 - 6 * lenK, T[1] + sway, 4];
  }

  // 帽子：H 中心、tilt [往前傾, 往右傾]、turn 臉往旁邊轉多少（羽毛跟著轉）、plume 羽毛擺到哪裡
  function hat(F, C, H, tilt, turn, plume, info, bare) {
    var ct = Math.cos(turn), st = Math.sin(turn);
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u - (f * tilt[0] + r * tilt[1])]; }
    F.disc(H, 7.3, 6.6, 1.1, tilt[0], tilt[1], function (k, a) {
      if (k > 0.88) return C.hatEdge;
      if (k > 0.52 && k < 0.62) return C.hatD;                                               // 帽冠的影子落在帽簷上
      return Math.abs(Math.sin(a * 1.5 + 0.6)) < 0.07 && k > 0.62 ? C.hatD : C.hat;
    }, 16);
    F.ball(at(-0.2, 0, 0.2), [3.5, 3.2, 3.4], C.crown, 17);
    for (var i = 0; i < 60; i++) { var a = i / 60 * 6.2832; F.dot(at(-0.2 + Math.cos(a) * 3.7, Math.sin(a) * 3.4, 0.6), Math.cos(a + turn) * LX + Math.sin(a + turn) * LY > 0.3 ? C.goldL : C.goldF, 18, 2.2); }      // 金色帽帶
    F.line(at(2, 0, 3), at(-2.4, 0, 3), C.crease, 18, 1.2);                                   // 帽冠的摺痕
    F.dot(at(2.2, -0.9, 2.4), C.crease, 18, 1.2); F.dot(at(2.2, 0.9, 2.4), C.crease, 18, 1.2);
    // 羽毛：從右側的帽帶往後掃，尾端超出帽簷
    var p0 = at(0.4, 3.3, 1.6), p1 = at(-4.2, 5.2 + plume * 0.5, 2.6), p2 = at(-9.4, 5.6 + plume * 1.5, 1.8);
    F.line(p0, p1, C.feather, 19, 1.8); F.line(p1, p2, function (t) { return t > 0.7 ? C.featherL : C.feather; }, 19, 1.8);
    F.line([p0[0] - 1, p0[1] + 0.9, p0[2]], [p1[0], p1[1] + 1, p1[2]], C.featherD, 19, 1.6); F.line([p1[0], p1[1] - 1, p1[2]], [p2[0] + 1.6, p2[1] - 0.9, p2[2]], C.featherD, 19, 1.6);
    // 帽簷底下的兩點藍光：在前緣露出來一點
    info.eyes = [at(7.7, -1.9, -0.6), at(7.7, 1.9, -0.6)];
    if (!bare) { F.dot(info.eyes[0], C.eye, 20, 3); F.dot(info.eyes[1], C.eye, 20, 3); }
    info.hat = at(0, 0, 3);
  }

  // ---------------------------------------------------------------- 站著的姿勢
  function legs(a, b) { return [{ k: [1 + a * 0.45, -2.5, 6], a: [1.6 + a, -2.8, 1.6] }, { k: [1 + b * 0.45, 2.5, 6], a: [1.6 + b, 2.8, 1.6] }]; }
  function poseOf(i) {
    // S 槍托、ang 槍口方向、left：左手（null = 托著護木）、right：右手（null = 握著槍）
    var P = { lean: 0, twist: 0, br: 1, legs: legs(0.4, -0.6), S: [-1.4, 5.6, 16], ang: -0.55, pitch: 0, left: null, right: null, spread: 0.35, len: 1, lift: 0, sway: 0, tilt: [0, 0], turn: 0, plume: 0, hair: 0 }, w;
    if (i < POSE.WALK) {
      w = i; P.br = [1, 1.03, 1.06, 1.03][w]; P.sway = [0, 0.5, 0.8, 0.2][w]; P.plume = [0, 0.4, 0.9, 0.5][w]; P.S = [-1.4, 5.6 + [0, 0.1, 0.3, 0.1][w], 16]; P.ang = -0.55 + [0, 0.01, 0.03, 0.02][w]; P.hair = [0, 0.4, 0.8, 0.4][w]; P.len = [1, 1.02, 1.04, 1.02][w];
    } else if (i < POSE.AIM) {
      w = i - POSE.WALK;
      P.legs = [legs(5.2, -6.4), legs(-0.6, 0.6), legs(-6.4, 5.2), legs(0.6, -0.6)][w];
      P.lean = 1; P.twist = [0.16, 0, -0.16, 0][w]; P.S = [-1.2 + [0.3, 0, -0.3, 0][w], 5.6, 16]; P.ang = -0.62 + [0.05, 0, -0.05, 0][w]; P.sway = [1.7, 0.6, -1.7, -0.6][w]; P.len = [1.14, 1.06, 1.14, 1.06][w]; P.lift = [2, 1, 2, 1][w]; P.spread = [0.6, 0.4, 0.6, 0.4][w]; P.plume = [1.4, 0.2, -0.8, 0.2][w]; P.hair = [1.4, 0.3, -1.4, -0.3][w];
    } else if (i < POSE.DRAW) {
      w = i - POSE.AIM; P.lean = -0.8; P.twist = 0.3; P.legs = legs(3.4, -4.2); P.S = [-4.4, 4.2, 19]; P.ang = -0.09; P.br = [1, 1.02, 1.04, 1.02][w]; P.sway = [0.2, 0.9, 1.2, 0.6][w]; P.spread = [0.5, 0.6, 0.75, 0.6][w]; P.lift = [0.6, 1.2, 1.8, 1.2][w]; P.plume = [0, 0.7, 1.2, 0.5][w]; P.tilt = [0.05, 0.03]; P.turn = 0.05; P.hair = [0, 0.5, 1, 0.5][w];
    } else if (i < POSE.CAST) {
      w = i - POSE.DRAW; P.lean = -0.4; P.twist = 0.12; P.legs = legs(3.2, -3.8); P.S = [-4.6, 5.2, 17]; P.ang = 0.1; P.left = w ? [10.6, -3.4, 20] : [8.6, -6.2, 20]; P.spread = 0.8; P.lift = 2 + w; P.sway = w ? -0.8 : 0.8; P.plume = w ? 0.9 : 0.2; P.hair = w ? -0.6 : 0.6;
    } else if (i < POSE.FIRE) {
      w = i - POSE.CAST; P.lean = -0.4 + w * 0.3; P.twist = 0.32; P.legs = legs(4 + w * 0.4, -5); P.S = [-4.8, 4.2, 19]; P.ang = -0.08; P.spread = 0.8 + w * 0.35; P.lift = 3 + w * 1.8; P.len = 1.04 + w * 0.07; P.sway = [0.8, -0.6, 0.7][w]; P.plume = [0.8, 1.5, 0.6][w]; P.tilt = [0.08, 0.03]; P.hair = [0.8, -0.8, 0.8][w];
    } else if (i < POSE.SKILL) {
      w = i - POSE.FIRE; P.lean = w ? -1.4 : -2.8; P.twist = w ? 0.36 : 0.46; P.legs = legs(3.6, -5); P.S = [w ? -5.4 : -6.8, 4.3, 19.5]; P.ang = w ? -0.08 : -0.12; P.pitch = w ? 0.12 : 0.34; P.spread = w ? 0.9 : 1.35; P.lift = w ? 3 : 5; P.len = w ? 1.02 : 0.92; P.sway = w ? 0.8 : -1.2; P.plume = w ? 0.4 : -1.4; P.tilt = w ? [0, 0] : [-0.14, 0.03]; P.hair = w ? 0.4 : -1.2;
    } else if (i < POSE.DOOM) {
      w = i - POSE.SKILL; P.legs = legs(1.6, -2.4); P.twist = -0.18; P.S = [1.6, 6.4, 9]; P.ang = 0.34; P.pitch = 1.7; P.right = [3.0, 6.9, 13]; P.left = [[6.2, -4.8, 21], [6.8, -4.6, 22], [7.2, -4.2, 23], [6.8, -4.6, 22]][w]; P.spread = [0.7, 1, 1.25, 1][w]; P.lift = [2, 3.4, 4.6, 3.4][w]; P.sway = [0.8, -0.3, -0.9, 0.3][w]; P.plume = [0.4, 1.2, 0.8, 0][w]; P.tilt = [-0.05, -0.03]; P.hair = [0.6, -0.4, -0.8, 0.4][w];
    } else if (i < POSE.FALL) {
      w = i - POSE.DOOM; P.lean = w ? -1.8 : -1; P.twist = w ? -0.42 : -0.26; P.legs = w ? legs(3.4, -5.4) : legs(-3, 2.4); P.S = [-7.6, 5.4, 9]; P.ang = 0.3; P.pitch = -0.1; P.right = [2.6, 9, 11]; P.left = [2.6, -5.6, 26]; P.spread = 0.9; P.lift = w ? 3 : 2; P.sway = w ? 1.4 : -1.2; P.plume = w ? 1.4 : -0.6; P.tilt = [-0.12, -0.06]; P.turn = w ? -0.5 : -0.3; P.hair = w ? 1.2 : -1;
    } else {
      w = i - POSE.FALL;                                                                     // 倒下的前兩格還站著、跪著，後三格在 drawFall
      if (w === 0) { P.lean = -2.6; P.twist = 0.5; P.legs = legs(2.4, -3); P.S = [-8, 5.4, 15]; P.ang = 0.3; P.right = [2, 9, 15]; P.left = [3.4, -9, 17]; P.spread = 1.3; P.lift = 4; P.sway = 1.6; P.tilt = [-0.26, 0.08]; P.plume = -1.8; P.hair = 1.6; P.bare = true; }
      else { P.low = 6; P.lean = -1.2; P.twist = 0.2; P.legs = [{ k: [5.4, -3, 4], a: [-0.6, -3.2, 1.4] }, { k: [4.8, 3, 4], a: [-1.4, 3.2, 1.4] }]; P.S = [-9.4, 9, 5]; P.ang = 0.12; P.right = [3.2, 7.8, 6]; P.left = [4.6, -6.4, 7]; P.spread = 1.7; P.lift = 0; P.len = 0.94; P.sway = -0.6; P.tilt = [-0.34, -0.2]; P.plume = 1.6; P.hair = 0.4; P.bare = true; P.hatOff = [-3.4, 1.8, 2]; }
    }
    return P;
  }
  function arm(F, C, sh, ha, s, pid) {
    var el = [(sh[0] + ha[0]) / 2 - 0.8, (sh[1] + ha[1]) / 2 + s * 1.5, (sh[2] + ha[2]) / 2 - 0.5];
    F.tube(sh, el, 1.8, 1.6, C.coat, pid);
    F.tube(el, ha, 1.6, 1.4, function (t) { return t > 0.62 && t < 0.8 ? C.gold : (t >= 0.8 ? C.glove : C.coat); }, pid);      // 袖口一圈金邊、黑手套
    F.ball(ha, [1.5, 1.5, 1.3], C.glove, pid + 2);
  }
  function drawStand(F, C, pi, info) {
    var P = poseOf(pi), low = P.low || 0, T = [0.2 + P.lean, 0, 20 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var G = P.legs[i];
      F.tube([P.lean * 0.3, s * 2.2, 8 - low * 0.6], G.k, 2.0, 1.8, C.pants, 2 + i);
      F.tube(G.k, G.a, 1.8, 1.5, C.boots, 2 + i);
      F.ball([G.a[0] + 1.3, G.a[1], G.a[2]], [2.3, 1.5, 1.3], C.boots, 4 + i);
      F.dot([G.a[0] + 0.2, G.a[1], G.a[2] + 1.6], C.goldF, 4 + i, 0.4);                      // 靴扣
    }
    hem(F, C, [T[0], 0], P.spread, P.len, P.lift, P.sway, info);
    F.ball([T[0] - 0.4, 0, 13 - low], [4.2, 4.6, 4], C.coat, 7);
    F.line([T[0] + 3.2, -2.6, 15.6 - low], [T[0] + 3.2, 2.6, 15.6 - low], C.goldF, 7, 0.8);     // 腰帶
    F.ball(up(0, 0, -3), [4.4, 5.4 * P.br, 4], C.coat, 10);
    // 兩層短披肩：下面一層大、上面一層小，邊緣各一圈金線
    F.ball(up(-0.8, 0, -2), [5.0, 8.7 * P.br, 3.6], function (n) { return n[2] < 0.36 ? C.gold : C.cape; }, 11);
    F.ball(up(-0.5, 0, 0), [4.4, 7.2 * P.br, 2.6], function (n) { return n[2] < 0.3 ? C.coatD : C.capeL; }, 12);
    // 頭髮：一束灰白的長髮從帽子後面垂到背上
    var hb = up(-3.4, P.hair * 0.2, 4), hm = up(-6.6, P.hair * 0.9, 3), he = up(-9.6, P.hair * 1.6, 0.6);
    F.tube(hb, hm, 1.5, 1.25, C.hair, 14); F.tube(hm, he, 1.25, 0.5, C.hair, 14); F.dot([hm[0], hm[1], hm[2] + 1.2], C.goldF, 14, 0.8);
    var R = rifle(F, C, P.S, P.ang, P.pitch, info), lh = P.left || R.fore, rh = P.right || R.grip;
    arm(F, C, up(0.6, -5 * P.br, -1.2), lh, -1, 26); arm(F, C, up(0.2, 5 * P.br, -1.2), rh, 1, 27);
    info.hand = lh;
    var H = up(0.7, 0, 7.4); F.ball([H[0], H[1], H[2] - 2.4], [3, 2.9, 3], C.hair, 15);
    if (P.hatOff) { F.ball([H[0] + 0.4, H[1], H[2] - 1.4], [2.7, 2.6, 2.6], function (n) { return n[0] > 0.45 ? C.skin : C.hair; }, 15); H = [H[0] + P.hatOff[0], H[1] + P.hatOff[1], H[2] + P.hatOff[2]]; }
    hat(F, C, H, P.tilt, P.turn, P.plume, info, P.bare);
  }

  // 倒下的後三格：往後倒（頭朝後、腳朝前），外套攤開，帽子落在一旁，獵槍掉在身邊；槍上的火一格比一格小，最後熄掉
  function drawFall(F, C, w, info) {
    var B = [4.5, 2, 1][w], hu = [9, 4.6, 3.4][w], hf = [-6, -8.4, -8.8][w], open = [0.7, 0.95, 1][w], i, s;
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.tube([3, s * 2, 3 + B], [w ? 8 : 6.8, s * (2.6 + w * 0.3), w ? 3 : 6], 2, 1.8, C.pants, 2 + i);
      F.tube([w ? 8 : 6.8, s * (2.6 + w * 0.3), w ? 3 : 6], [12.6, s * (3 + w * 0.6), 2], 1.8, 1.5, C.boots, 2 + i);
      F.ball([14, s * (3.2 + w * 0.7), 2.2], [1.6, 1.5, 1.8], C.boots, 4 + i);
    }
    info.hem = [];
    for (i = 0; i < 5; i++) {                                                                // 攤在地上的外套
      var q = i - 2, A = [-1, q * 1.8, 1.4], E = [7.4 - Math.abs(q) * 0.9, q * (3.2 + open * 1.5), 1];
      F.tube(A, E, 2.8, 2.1, C.coatD, 8 + (i & 1)); F.line([E[0] + 1.3, E[1] - 1.5, 2], [E[0] + 1.3, E[1] + 1.5, 2], C.goldF, 8, 1.2); info.hem.push(E);
    }
    F.tube([3, 0, 3.4 + B], [-4.4, 0, 3.8 + B * 1.4], 4.2, 4.6, C.coat, 10);
    F.line([3.4, 0, 8 + B], [-3.6, 0, 9 + B * 1.4], C.goldF, 10, 1);                           // 前襟的金線
    F.ball([-4.4, 0, 4 + B * 1.3], [3, 6.2, 3.2], function (n) { return n[2] < 0.42 ? C.gold : C.capeL; }, 11);
    arm(F, C, [-4, -5, 4 + B], [-2.4 - w, -11.2 - w * 0.6, 2 + B * 0.6], -1, 26); arm(F, C, [-4, 5, 4 + B], [0.4 + w, 10.2 + w * 0.4, 2 + B * 0.6], 1, 27);
    F.ball([hf, 0, hu], [2.9, 2.8, 2.8], function (n) { return n[0] < -0.35 || Math.abs(n[1]) > 0.8 ? C.hair : C.skin; }, 15);
    for (i = 0; i < 3; i++) F.tube([hf - 1.6, (i - 1) * 1.4, hu - 0.6], [hf - 5.2 - (i & 1), (i - 1) * 3, 1.4], 1.2, 0.5, C.hair, 14);      // 散開的頭髮
    F.dot([hf + 0.6, -1.1, hu + 3], C.lid, 15, 1.4); F.dot([hf + 0.6, 1.1, hu + 3], C.lid, 15, 1.4);
    rifle(F, C, [[-10.5, 10.4, 4], [-11, 12.2, 2], [-11.2, 12.6, 1.6]][w], [0.1, 0.06, 0.04][w], 0, info, w === 2);
    hat(F, C, [[-12, 4.6, 11], [-13.4, 6.8, 4], [-13.6, 7.6, 2]][w], [[0.3, -0.5], [0.16, 0.14], [0.05, 0.05]][w], [0.9, 1.6, 1.8][w], [-1.6, -2.6, -2.2][w], info, true);
    info.hand = [-3, -11, 3]; info.tail = [8, 0, 2]; info.eyes = null;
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
        var F = new Frame(dir * Math.PI / 4), info = { hat: null, muzzle: null, barrel: null, hand: null, eyes: null, tail: null, hem: null }, x, y, i, j, k;
        if (pose >= POSE.FALL + 2) drawFall(F, C, pose - POSE.FALL - 2, info); else drawStand(F, C, pose, info);
        // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗，深色的外套才分得出帽子、披肩、手和衣襬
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
        head[dir].push(pt(info.hat));
        infoAll[dir].push({ hat: pt(info.hat), muzzle: pt(info.muzzle), barrel: pts(info.barrel), hand: pt(info.hand), eyes: pts(info.eyes), tail: pt(info.tail), hem: pts(info.hem) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, phase 走路的進度（幾步；沒給就照時間算）, act: 'aim' / 'draw' / 'cast' / 'skill' / 'doom' / null, k 前搖做到幾成 0 ~ 1, fire 開槍之後幾秒, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, fr = function (per, n) { return ((t / per) | 0) % n; };
    if (s.fall !== undefined && s.fall !== null) return POSE.FALL + Math.min(4, s.fall < 0.1 ? 0 : (s.fall < 0.26 ? 1 : (s.fall < 0.4 ? 2 : (s.fall < 0.56 ? 3 : 4))));
    if (s.act === 'doom') return POSE.DOOM + fr(0.16, 2);
    if (s.fire !== undefined && s.fire !== null && s.fire < 0.26) return POSE.FIRE + (s.fire < 0.12 ? 0 : 1);
    if (s.act === 'skill') return POSE.SKILL + fr(0.11, 4);
    if (s.act === 'cast') return POSE.CAST + ((s.k || 0) < 0.3 ? 0 : (fr(0.09, 2) ? 1 : 2));
    if (s.act === 'draw') return POSE.DRAW + fr(0.16, 2);
    if (s.act === 'aim') return POSE.AIM + fr(0.24, 4);
    if (s.moving) return POSE.WALK + (s.phase !== undefined ? ((s.phase | 0) % 4 + 4) % 4 : fr(0.12, 4));
    return POSE.IDLE + fr(0.42, 4);
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
