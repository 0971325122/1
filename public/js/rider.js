/*
 * PIXEL ARENA - 無頭騎士的角色圖（V0.11，角色資料 look.head = 'headless' ＋ look.tall；角色「杜拉罕」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。同一張圖集裡有兩組姿勢：
 *   走路的：沒有頭——頸部的斷口是一圈鐵領，中間一團幽藍的火；兩片殘破的肩甲、拖在身後撕成一條一條的披風，雙手握著一把纏滿荊棘的大劍。
 *   騎馬的：夢魘馬（黑色的馬身、鬃毛和尾巴是藍火、眼睛發藍光），騎士坐在馬背上，披風蓋在馬屁股上往後飄；
 *           平常大劍垂在右手邊、劍尖朝後，衝撞（狂野狩獵）時像騎槍一樣平舉朝前。
 * 做法和 public/js/knight.js 一樣：把身體拆成立體的形狀（管子、橢圓球），擺好姿勢，朝 8 個方向各從正上方投影一次，高的蓋住低的，
 * 再照光的方向分成暗、中、亮、反光四階，最後描外框。只算每個形狀的表面，所以算得快。大劍和馬直接畫在角色圖裡（武器資料的 body: true）。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Rider.build(look) 回傳（格式和 PA.Tall.build() 一樣）
 *   { cell: 48, ax, ay（玩家的位置在格子裡的哪一點 = 格子正中間 = 騎士的身體中心）, up, lift, ring,
 *     poses, dirs: 8, w, h, data（RGBA，寬 poses × 48、高 8 × 48）, solid（1 = 有畫東西）,
 *     head[方向][姿勢] = 頸部斷口在那一格裡的位置 [x, y]（火從這裡冒出來；頭像也用它）,
 *     info[方向][姿勢] = { neck 斷口, tip 劍尖, hilt 握把, mane [鬃毛上的幾個點], tail 尾巴的尖端, hooves [露在身體外面的馬蹄], eyes [馬的兩隻眼睛] }（騎馬的姿勢才有後四樣） }
 * public/js/sprites.js 把 data 貼到 canvas 上；public/js/wildhunt.js 照 POSE 挑姿勢、照 info 畫會動的火。
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 顏色照 look：coat 盔甲、lining 披風、accent 幽藍的火、glow 火的芯、trim 荊棘、skin 鐵色（劍刃、甲片的反光）、hair 馬的毛色、boots 靴子。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Rider = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來）
  var UP = 0, LIFT = 9, RING = 16;                   // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條和名字抬高多少、身邊的圈畫多大
  var LIFT_RIDE = 13;                                // 騎在馬上時血條再抬高一點（馬頭會伸到前面）
  var BLADE = 15.5;                                  // 劍刃多長（護手到劍尖）
  /*
   * 姿勢（圖集的欄）：
   *   0、1 站著（大劍斜握在身前；1 是吸氣）　2 ~ 5 走路　6 架式（剛出過手：劍尖朝前）
   *   7 橫斬 A 的預備（劍拉到右後方）、8 橫斬 A 砍完（劍停在左前方）　9、10 橫斬 B（左右相反）
   *   11 重劈的預備（劍舉過頭、劍尖朝後）、12 重劈（劍直直劈在身前）
   *   13 ~ 16 騎馬奔跑（四格：收腿、蹬出去、騰空、落地）　17、18 騎馬站著　19、20 衝撞（奔跑的中間兩格，大劍平舉朝前）
   *   21 從前面被打（整個人往後仰、劍被震開）、22 從後面被打（往前栽）、23 騎在馬上被打（V0.30）
   */
  var POSE = { IDLE: 0, IDLE2: 1, WALK: 2, READY: 6, CUT_A_WIND: 7, CUT_A: 8, CUT_B_WIND: 9, CUT_B: 10, CHOP_WIND: 11, CHOP: 12, RIDE: 13, RIDE_IDLE: 17, CHARGE: 19, HURT: 21, HURT_FWD: 22, HURT_RIDE: 23 }, POSES = 24;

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
  // 一顆、一條不打光的細節（火、眼睛、荊棘的刺）：bias 讓它浮在表面上
  Frame.prototype.dot = function (P, col, pid, bias) { this.put(P, col.fix ? col : fixed(col.slice()), [0, 0, 1], pid || 99, bias === undefined ? 1.2 : bias); };
  Frame.prototype.line = function (A, B, col, pid, bias) {
    var n = Math.ceil(len(sub(B, A)) / 0.4) || 1;
    for (var i = 0; i <= n; i++) { var c = typeof col === 'function' ? col(i / n) : col; if (c) this.dot(v3(A, B, i / n), c, pid, bias); }
  };

  // ---------------------------------------------------------------- 顏色
  function colorsOf(look) {
    var coat = hex(look.coat || '#262a3a'), steel = hex(look.skin || '#8f98ad'), cape = hex(look.lining || '#141722'), flame = hex(look.accent || '#5fb4ff'),
      core = hex(look.glow || '#bfe6ff'), thorn = hex(look.trim || '#4a3a52'), horse = hex(look.hair || '#15161f'), boots = hex(look.boots || '#101118');
    var C = {
      // [暗, 中, 亮, 反光]：朝上的面是「亮」那一階，所以主色放在第三格
      armor: [mul(coat, 0.5), mul(coat, 0.78), mul(coat, 1.12), mix(coat, steel, 0.6)],
      plate: [mul(coat, 0.62), mul(coat, 0.95), mix(coat, steel, 0.34), mix(coat, steel, 0.85)],      // 肩甲、護手：亮一點，邊緣反鐵光
      under: [mul(coat, 0.36), mul(coat, 0.52), mul(coat, 0.7), mul(coat, 0.9)],                       // 甲片底下的鎖子甲、腿
      cape: [mul(cape, 0.55), mul(cape, 0.8), mul(cape, 1.15), mul(cape, 1.5)],
      capeEdge: [mul(cape, 0.8), mul(cape, 1.2), mix(cape, flame, 0.14), mix(cape, flame, 0.24)],       // 披風撕破的邊：沾一點藍光
      boots: [mul(boots, 0.7), boots, mul(boots, 1.9), mul(boots, 3)],
      steel: [mul(steel, 0.42), mul(steel, 0.66), steel, mix(steel, [255, 255, 255], 0.55)],
      steelD: [mul(steel, 0.3), mul(steel, 0.46), mul(steel, 0.62), mul(steel, 0.85)],
      grip: [[30, 22, 26], [46, 34, 38], [66, 50, 54], [90, 70, 74]],
      horse: [mul(horse, 0.7), mix(horse, [52, 62, 104], 0.3), mix(horse, [64, 78, 132], 0.52), mix(horse, flame, 0.45)],      // 黑馬：亮面帶藍（和騎士的鐵灰分開）
      horseD: [mul(horse, 0.5), mul(horse, 0.85), mix(horse, [52, 62, 104], 0.3), mix(horse, [64, 78, 132], 0.5)],
      hoof: [[14, 14, 20], [26, 28, 40], [48, 54, 76], [80, 96, 130]]
    };
    C.flame = fixed(flame.slice()); C.core = fixed(core.slice()); C.white = fixed([245, 252, 255]); C.flameD = fixed(mix(flame, [20, 40, 110], 0.55));
    C.thorn = fixed(thorn.slice()); C.thornL = fixed(mix(thorn, [200, 170, 220], 0.4)); C.thornD = fixed(mul(thorn, 0.55));
    C.rim = fixed(mix(coat, steel, 0.75)); C.eye = fixed(mix(core, [255, 255, 255], 0.4));
    C.outline = [8, 9, 14];
    return C;
  }

  // ---------------------------------------------------------------- 大劍：G 握的位置（右手）、ang 劍尖朝哪裡（0 = 正前方，正的往右）、pitch 劍尖往上翹多少
  function sword(F, C, G, ang, pitch, info) {
    var d = norm([Math.cos(ang), Math.sin(ang), pitch || 0]), side = norm([-d[1], d[0], 0]);
    var pom = along(G, d, -2.6), guard = along(G, d, 2.2), b0 = along(G, d, 2.8), tip = along(b0, d, BLADE), i;
    F.tube(pom, guard, 0.8, 0.8, C.grip, 21);                                               // 握把
    F.ball(pom, [1.2, 1.2, 1.2], C.steelD, 21);                                             // 劍首
    F.tube(along(guard, side, -3.4), along(guard, side, 3.4), 0.9, 0.9, C.steel, 22);       // 護手
    F.dot(along(guard, side, -3.6), C.thornL, 22, 0.8); F.dot(along(guard, side, 3.6), C.thornL, 22, 0.8);
    F.tube(b0, along(b0, d, BLADE * 0.8), 2.1, 1.7, function (t, n) { return n[2] > 0.95 ? C.steelD : C.steel; }, 23);      // 劍刃：寬，中間一道血槽
    F.tube(along(b0, d, BLADE * 0.8), tip, 1.7, 0.35, C.steel, 23);                         // 劍尖
    // 荊棘：一條藤繞著劍刃纏上去（只在跨過劍刃的地方看得到），兩邊隔一段長一根刺
    for (i = 0; i <= 44; i++) {
      var t = i / 44, ph = t * 13.5, s = Math.sin(ph), w = 2.3 * (1 - t * 0.35), Pv = along(along(b0, d, BLADE * t * 0.86), side, s * w);
      if (Math.cos(ph) > -0.15) F.dot([Pv[0], Pv[1], Pv[2] + 0.4], Math.abs(s) > 0.8 ? C.thornD : C.thorn, 24, 2.4);
      if (Math.abs(s) > 0.9 && (i & 1)) F.dot(along([Pv[0], Pv[1], Pv[2]], side, (s > 0 ? 1 : -1) * 1.3), C.thornL, 24, 2.4);      // 刺
    }
    info.tip = tip; info.hilt = G;
  }

  // 披風：從兩肩往後拖，撕成一條一條；flow 越大越往後飄（走路、騎馬），sway 往旁邊甩
  function cape(F, C, base, lenK, sway, drop, seed) {
    for (var i = 0; i < 6; i++) {
      var y = -5 + i * 2, h = hash(i, seed, 17), L = (6 + h * 5.5) * lenK * (i === 0 || i === 5 ? 0.7 : 1);
      var A = [base[0] - 1.5, base[1] + y * 0.86, base[2]], B = [base[0] - 3 - L, base[1] + y * 1.25 + sway * (0.5 + h), Math.max(1.2, base[2] - drop * (0.7 + h * 0.5))];
      F.tube(A, B, 1.9, 0.5, function (t) { return t > 0.8 ? C.capeEdge : C.cape; }, 9);
    }
  }

  // ---------------------------------------------------------------- 騎士的上半身：T = 胸口的位置、P 這個姿勢的資料（lean、twist、breath、arm[左, 右]）
  function torso(F, C, T, P, info) {
    var ct = Math.cos(P.twist || 0), st = Math.sin(P.twist || 0), BR = P.breath ? 1.05 : 1, i, s;
    function up(p) { var f = p[0] * ct + p[1] * st, r = -p[0] * st + p[1] * ct; return [T[0] + f, T[1] + r, T[2] + p[2]]; }
    // 軀幹：胸甲（一顆圓頂），中間一道稜線，下襬是腿甲的甲片
    F.ball(up([0, 0, -4]), [4.8, 5.4 * BR, 4.4], function (n, Pp) {
      var loc = sub(Pp, T), fr = loc[0] * ct - loc[1] * st, rr = loc[0] * st + loc[1] * ct;
      if (Math.abs(rr) < 0.55 && fr > -1) return C.plate;                                    // 胸口的稜線
      if (fr > 2.6 && (Math.floor((rr + 9) * 0.9) & 1)) return C.under;                      // 前面：一片一片的甲片
      return C.armor;
    }, 7);
    // 肩甲：兩片大的，往外翹一根斷掉的尖角
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.ball(up([0, s * 6.1 * BR, -2.6]), [3.4, 3.0, 2.9], function (n) { return n[2] > 0.9 ? C.plate : C.armor; }, 10 + i);
      F.tube(up([-0.4, s * 7.4, -0.6]), up([-2.6 + (i ? 0 : 0.8), s * (10.4 - (i ? 1.2 : 0)), 0.8]), 1.1, 0.2, C.plate, 10 + i);      // 尖角（左邊那根斷得比較短）
      F.dot(up([1.6, s * 6.4, 0.6]), C.rim, 10 + i, 0.5);
    }
    // 手臂：甲片的袖子、鐵護手
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var A = P.arm[i], sh = up([0.2, s * 5.4 * BR, -3.2]), ha = A.h, el = A.e || [(sh[0] + ha[0]) / 2 - 1.2, (sh[1] + ha[1]) / 2 + s * 1.8, (sh[2] + ha[2]) / 2];
      F.tube(sh, el, 1.75, 1.55, C.armor, 12 + i);
      F.tube(el, ha, 1.55, 1.35, function (t) { return t > 0.6 ? C.plate : C.armor; }, 12 + i);
      F.ball(ha, [1.6, 1.6, 1.4], C.plate, 14 + i);
    }
    // 頸部的斷口：一圈鐵領，中間是黑的，一團幽藍的火從裡面冒出來（會動的火由 wildhunt.js 畫在上面，這裡只有火的根）
    var nk = up([0.4, 0, 1.2]);
    F.ball([nk[0], nk[1], nk[2] - 1.2], [2.5, 2.5, 1.6], C.steelD, 16);
    for (i = 0; i < 10; i++) { var a = i / 10 * 6.2832; F.dot([nk[0] + Math.cos(a) * 2.1, nk[1] + Math.sin(a) * 2.1, nk[2] + 0.4], (i % 3) ? C.rim : fixed(C.steel[3].slice()), 16, 0.3); }
    // 火往上竄，舉過頭的手臂和劍蓋不住它（bias 給大一點）
    F.dot([nk[0], nk[1], nk[2] + 0.8], C.core, 17, 9); F.dot([nk[0] + 0.9, nk[1], nk[2] + 0.8], C.flame, 17, 9); F.dot([nk[0] - 0.9, nk[1], nk[2] + 0.8], C.flame, 17, 9);
    F.dot([nk[0], nk[1] + 0.9, nk[2] + 0.8], C.flame, 17, 9); F.dot([nk[0], nk[1] - 0.9, nk[2] + 0.8], C.flameD, 17, 9);
    info.neck = nk;
  }

  // ---------------------------------------------------------------- 走路的
  function standLeg(s, ff) { return { k: [1.2 + (ff || 0) * 0.4, s * 2.6, 6], a: [2.2 + (ff || 0), s * 2.9, 1.6] }; }
  function walkLegs(i) {
    var fwd = function (s) { return { k: [3.6, s * 2.6, 6.2], a: [7.2, s * 2.8, 1.8] }; };
    var back = function (s) { return { k: [-1.8, s * 2.6, 5.8], a: [-6.4, s * 2.8, 2.2] }; };
    var lift = function (s) { return { k: [2.6, s * 2.6, 6.8], a: [0.4, s * 2.8, 3] }; };
    var plant = function (s) { return standLeg(s, -1.4); };
    return i === 0 ? [fwd(-1), back(1)] : (i === 1 ? [plant(-1), lift(1)] : (i === 2 ? [back(-1), fwd(1)] : [lift(-1), plant(1)]));
  }
  // 握劍：右手在 G，左手在握把後段
  function grip(G, ang) { var d = [Math.cos(ang), Math.sin(ang), 0]; return [{ h: [G[0] - d[0] * 1.9, G[1] - d[1] * 1.9, G[2]] }, { h: [G[0] + d[0] * 0.6, G[1] + d[1] * 0.6, G[2]] }]; }
  function footPose(i) {
    var P = { lean: 0, twist: 0, breath: 0, legs: [standLeg(-1), standLeg(1)], G: [3.4, 3.2, 13], ang: -0.5, pitch: 0, cape: 1, sway: 0, drop: 9 }, w;
    if (i === POSE.IDLE2) { P.breath = 1; P.G = [3.4, 3.4, 13]; P.ang = -0.46; P.sway = 0.6; }
    else if (i >= POSE.WALK && i < POSE.WALK + 4) {
      w = i - POSE.WALK; P.legs = walkLegs(w); P.lean = 0.6; P.twist = w === 0 ? 0.14 : (w === 2 ? -0.14 : 0);
      P.G = [3.2, 3.6 + (w & 1 ? 0.4 : 0), 13]; P.ang = -0.42 + (w === 1 ? 0.05 : (w === 3 ? -0.05 : 0)); P.cape = 1.25; P.sway = [1.6, 0.6, -1.6, -0.6][w]; P.drop = 7.5;
    } else if (i === POSE.READY) { P.lean = 0.8; P.G = [2.8, 2.4, 14]; P.ang = -0.12; P.legs = [{ k: [2.4, -2.8, 6], a: [3.6, -3.2, 1.6] }, { k: [-1, 2.8, 6], a: [-3.2, 3.2, 1.8] }]; }
    else if (i === POSE.CUT_A_WIND) { P.twist = -0.5; P.lean = 0.4; P.G = [1.6, 4.4, 15]; P.ang = 2.0; P.sway = -1.2; P.legs = [{ k: [2.8, -2.8, 6], a: [4.6, -3.2, 1.6] }, { k: [-1.2, 2.8, 6], a: [-3.6, 3.4, 1.8] }]; }
    else if (i === POSE.CUT_A) { P.twist = 0.55; P.lean = 1.6; P.G = [3.2, -1.0, 14]; P.ang = -1.05; P.sway = 2.2; P.cape = 1.2; P.legs = [{ k: [1.2, -2.8, 6], a: [0.4, -3.4, 1.6] }, { k: [3, 2.6, 6], a: [5.6, 2.8, 1.6] }]; }
    else if (i === POSE.CUT_B_WIND) { P.twist = 0.5; P.lean = 0.4; P.G = [1.6, -4.4, 15]; P.ang = -2.0; P.sway = 1.2; P.legs = [{ k: [-1.2, -2.8, 6], a: [-3.6, -3.4, 1.8] }, { k: [2.8, 2.8, 6], a: [4.6, 3.2, 1.6] }]; }
    else if (i === POSE.CUT_B) { P.twist = -0.55; P.lean = 1.6; P.G = [3.2, 1.0, 14]; P.ang = 1.05; P.sway = -2.2; P.cape = 1.2; P.legs = [{ k: [3, -2.6, 6], a: [5.6, -2.8, 1.6] }, { k: [1.2, 2.8, 6], a: [0.4, 3.4, 1.6] }]; }
    else if (i === POSE.CHOP_WIND) { P.lean = -1.2; P.G = [-1.0, 3.6, 24]; P.ang = 2.95; P.pitch = 0.1; P.cape = 0.85; P.legs = [{ k: [2.2, -2.8, 6], a: [3.2, -3.4, 1.6] }, { k: [-1.4, 2.8, 6], a: [-4, 3.4, 1.8] }]; }
    else if (i === POSE.CHOP) { P.lean = 2.6; P.G = [2.6, 0.6, 12]; P.ang = 0; P.pitch = -0.12; P.cape = 1.45; P.drop = 6; P.legs = [{ k: [4.2, -2.8, 6], a: [7, -3.2, 1.6] }, { k: [-1.8, 2.8, 5.6], a: [-6.2, 3.2, 2] }]; }
    else if (i === POSE.HURT) { P.twist = 0.5; P.lean = -2.8; P.G = [-1.4, 1.2, 16]; P.ang = 1.15; P.cape = 0.7; P.sway = -2.6; P.drop = 5; P.legs = [{ k: [3.4, -3, 6.4], a: [6.4, -3.8, 2.6] }, { k: [-2.2, 3, 5.6], a: [-6.4, 4, 1.8] }]; }
    else if (i === POSE.HURT_FWD) { P.twist = -0.45; P.lean = 3.2; P.G = [2.0, 3.0, 9]; P.ang = 0.7; P.pitch = -0.1; P.cape = 1.35; P.sway = 2.8; P.drop = 5; P.legs = [{ k: [3.6, -3, 5.4], a: [5.6, -3.8, 1.6] }, { k: [-2.4, 3, 5], a: [-6.8, 3.4, 3] }]; }
    return P;
  }
  function drawFoot(F, C, pi, info) {
    var P = footPose(pi), T = [0.6 + P.lean, 0, 20], i, s;
    for (i = 0; i < 2; i++) {                            // 腿、靴子（大部分藏在身體底下，跨步時才伸出來）
      s = i ? 1 : -1; var G = P.legs[i];
      F.tube([P.lean * 0.3, s * 2.4, 8], G.k, 2.1, 1.9, C.under, 2 + i);
      F.tube(G.k, G.a, 1.9, 1.6, C.boots, 2 + i);
      F.ball([G.a[0] + 1.2, G.a[1], G.a[2]], [2.2, 1.6, 1.4], C.boots, 4 + i);
    }
    cape(F, C, [T[0] - 1.6, 0, 15], P.cape, P.sway, P.drop, 3);
    F.ball([P.lean * 0.3, 0, 9], [3.2, 4.6, 3], C.under, 6);                                // 腰、腿甲
    P.arm = grip(P.G, P.ang);
    torso(F, C, T, P, info);
    sword(F, C, P.G, P.ang, P.pitch, info);
  }

  // ---------------------------------------------------------------- 騎馬的
  // 奔跑的四格：每條腿的蹄子在哪裡（f）。0 收腿（都在身體底下）、1 蹬出去、2 騰空（前腳伸到最前、後腳甩到最後）、3 落地
  var GALLOP = [{ ff: 5.5, hf: -6, bob: 0, neck: 0.6 }, { ff: 13, hf: -14, bob: 0.8, neck: 1.2 }, { ff: 17.5, hf: -17.5, bob: 1.4, neck: 1.6 }, { ff: 11, hf: -10, bob: 0.5, neck: 0.2 }];
  function drawHorse(F, C, g, sway, turn, info) {
    var B = g.bob, i, s, k;
    // 腿：從肩和胯往前、往後伸；蹄子露在身體外面的才算「看得到」（火從那裡冒出來）
    info.hooves = [];
    for (i = 0; i < 4; i++) {
      var front = i < 2; s = (i & 1) ? 1 : -1;
      var lead = (i & 1) ? 0 : 1.6, hf = front ? g.ff - lead : g.hf + lead, ext = Math.min(1, Math.abs(hf - (front ? 5.5 : -6)) / 10);
      var at = front ? [6.5, s * 3.6, 6 + B] : [-9.5, s * 4, 6 + B], hoof = [hf, s * (front ? 3.6 + ext * 1.6 : 4.2 + ext * 0.8), 1.2];      // 伸出去的時候往外張一點（才不會被脖子和尾巴蓋住）
      F.tube(at, [(at[0] + hoof[0]) / 2, (at[1] + hoof[1]) / 2, 4.6], 1.8, 1.4, C.horseD, 30 + i);
      F.tube([(at[0] + hoof[0]) / 2, (at[1] + hoof[1]) / 2, 4.6], hoof, 1.4, 1.1, C.horseD, 30 + i);
      F.ball(hoof, [1.7, 1.5, 1.1], C.hoof, 30 + i);
      if (ext > 0.55) { info.hooves.push(hoof); F.dot([hoof[0], hoof[1], hoof[2] + 1.2], C.core, 34, 0.4); F.dot([hoof[0] - (front ? 1 : -1), hoof[1], hoof[2] + 1.2], C.flame, 34, 0.4); F.dot([hoof[0], hoof[1] + s, hoof[2] + 1.2], C.flame, 34, 0.4); }
    }
    // 身體：一節圓筒，前面是胸、後面是屁股
    F.tube([-9.5, 0, 9 + B], [7, 0, 9.4 + B], 5.4, 5.2, C.horse, 35);
    F.ball([-10.4, 0, 9.2 + B], [4.6, 5.9, 4.6], C.horse, 35);
    F.ball([7.6, 0, 9.4 + B], [3.8, 5.2, 4.6], C.horse, 35);
    // 脖子、頭（往前伸，奔跑時跟著點頭）：turn 把頭轉向旁邊一點（站著的時候）
    var n0 = [8.4, 0, 11 + B], n1 = [13.6 + g.neck * 0.4, turn * 0.8, 13.6 + B], h1 = [19.2 + g.neck * 0.5, turn * 2.2, 11.6 + B];
    F.tube(n0, n1, 3.0, 2.3, C.horse, 36);
    F.tube(n1, h1, 2.3, 1.45, function (t, n) { return t > 0.8 ? C.horseD : C.horse; }, 37);
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.tube([n1[0] - 0.6, n1[1] + s * 1.5, n1[2] + 1.6], [n1[0] - 1.8, n1[1] + s * 2.3, n1[2] + 3.6], 0.9, 0.2, C.horseD, 37);        // 耳朵
    }
    F.line([n1[0] + 1.2, n1[1], n1[2] + 2.4], [h1[0] - 0.4, h1[1], h1[2] + 1.6], function (t) { return t < 0.75 ? fixed(C.steel[1].slice()) : fixed(C.steel[2].slice()); }, 37, 0.3);      // 馬臉上一道鐵面甲
    var hd = norm(sub(h1, n1)), hs = norm([-hd[1], hd[0], 0]), eyeC = along(n1, hd, 2.4);
    info.eyes = [];
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var ey = [eyeC[0] + hs[0] * s * 1.9, eyeC[1] + hs[1] * s * 1.9, eyeC[2] + 1.6]; F.dot(ey, C.eye, 38, 1.5); info.eyes.push(ey); }
    F.dot([h1[0] + hd[0] * 1.0 + hs[0] * 0.9, h1[1] + hd[1] * 1.0 + hs[1] * 0.9, h1[2] + 1], C.flameD, 38, 1); F.dot([h1[0] + hd[0] * 1.0 - hs[0] * 0.9, h1[1] + hd[1] * 1.0 - hs[1] * 0.9, h1[2] + 1], C.flameD, 38, 1);      // 鼻孔噴著藍火
    // 鬃毛：沿著脖子的一排藍火，一撮一撮往後倒（會動的火由 wildhunt.js 補）
    info.mane = [];
    for (k = 0; k <= 5; k++) {
      var mp = v3([n0[0] - 0.6, n0[1], n0[2] + 3.2], [n1[0] - 0.4, n1[1], n1[2] + 2.6], k / 5), back = 1.6 + hash(k, 3, 9) * 1.6 + g.neck * 0.8, sd = sway * (0.3 + hash(k, 7, 1) * 0.6);
      F.dot(mp, C.core, 39, 1.4); F.dot([mp[0], mp[1] + 0.8, mp[2]], C.flame, 39, 1.3); F.dot([mp[0], mp[1] - 0.8, mp[2]], C.flame, 39, 1.3);
      F.line([mp[0] - 0.6, mp[1] + sd * 0.3, mp[2]], [mp[0] - back, mp[1] + sd, mp[2] - 0.4], function (t) { return t < 0.5 ? C.flame : C.flameD; }, 39, 1.2);
      if (k === 0 || k === 2 || k === 4) info.mane.push(mp);
    }
    // 尾巴：一道拖在後面的藍火
    var t0 = [-14, 0, 22 + B], t1 = [-18 - g.neck * 0.6, sway * 1.6, 21 + B], t2 = [-21.6 - g.neck * 0.3, sway * 2.6, 20 + B];      // 畫得比披風高：不會被蓋住
    t2[0] = Math.max(-20.4, t2[0]);
    F.tube(t0, t1, 1.5, 0.9, function (t) { return t < 0.3 ? C.flameD : C.flame; }, 40);      // 中間一道長的，兩邊各一撮短的
    F.tube(t1, t2, 0.9, 0.2, C.flame, 40);
    F.tube([t0[0] + 0.6, 1.6, t0[2]], [t1[0] + 1.6, sway * 1.2 + 3.2, t1[2]], 1.0, 0.2, C.flameD, 40);
    F.tube([t0[0] + 0.6, -1.6, t0[2]], [t1[0] + 2.4, sway * 1.2 - 3.0, t1[2]], 1.0, 0.2, C.flameD, 40);
    F.dot([t0[0] - 1, t0[1], t0[2] + 2.6], C.core, 40, 1); F.dot([(t0[0] + t1[0]) / 2, (t0[1] + t1[1]) / 2, t0[2] + 2.6], C.core, 40, 1);
    info.tail = t2;
  }
  function drawRide(F, C, pi, info) {
    var hurt = pi === POSE.HURT_RIDE; if (hurt) pi = POSE.RIDE_IDLE;
    var charge = pi >= POSE.CHARGE, idle = pi >= POSE.RIDE_IDLE && !charge, gi = charge ? (pi - POSE.CHARGE ? 2 : 1) : (idle ? 0 : pi - POSE.RIDE);
    var g = idle ? { ff: 5.5, hf: -6, bob: 0, neck: 0 } : GALLOP[gi], sway = idle ? (pi - POSE.RIDE_IDLE ? -1 : 1) : [1.2, -0.4, -1.2, 0.4][gi], turn = hurt ? 1.6 : idle ? (pi - POSE.RIDE_IDLE ? 0.9 : -0.3) : 0, B = g.bob, i, s;
    drawHorse(F, C, g, sway, turn, info);
    var lean = hurt ? -2.6 : charge ? 2.6 : (idle ? 0 : 1.2 + g.neck * 0.4), T = [-1.4 + lean, 0, 24 + B];
    // 騎士：跨坐在馬背上——大腿貼著馬身往前下方伸，靴子踩在馬腹兩側
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.tube([-2, s * 3.2, 15 + B], [2.6, s * 5.6, 11.5 + B], 2.1, 1.8, C.under, 2 + i);
      F.tube([2.6, s * 5.6, 11.5 + B], [1.2, s * 6.3, 6.5 + B], 1.8, 1.5, C.boots, 2 + i);
      F.ball([2.4, s * 6.4, 6 + B], [2.0, 1.5, 1.3], C.boots, 4 + i);
    }
    cape(F, C, [T[0] - 1.6, 0, 19 + B], idle ? 0.8 : (charge ? 1.15 : 1.0), sway * 1.3, idle ? 5 : 3.2, 5);
    F.ball([-1.6 + lean * 0.3, 0, 15 + B], [3, 4.2, 3], C.under, 6);
    var G = hurt ? [2.4, 2.6, 17 + B] : charge ? [1.4, 7.4, 18 + B] : [1.4 + lean * 0.5, 7.6, 16.5 + B], ang = hurt ? 2.5 : charge ? 0.04 : 2.86 - (idle ? 0 : sway * 0.03);
    var P = { twist: hurt ? 0.5 : charge ? -0.18 : 0, breath: idle && pi - POSE.RIDE_IDLE ? 1 : 0, arm: [{ h: [5.4 + lean, -1.2, 17.5 + B] }, { h: [G[0], G[1], G[2]] }] };      // 左手抓著韁繩、右手握劍
    torso(F, C, T, P, info);
    sword(F, C, G, ang, charge ? 0 : -0.1, info);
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
        var F = new Frame(dir * Math.PI / 4), info = { neck: null, tip: null, hilt: null, mane: null, tail: null, hooves: null, eyes: null }, x, y, i, j, k;
        if (pose >= POSE.RIDE && pose !== POSE.HURT && pose !== POSE.HURT_FWD) drawRide(F, C, pose, info); else drawFoot(F, C, pose, info);
        // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗，一身黑才分得出肩甲、身體、披風和馬
        var shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.d[j] - F.d[i] > 2.6) shade[i] = 1; }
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
        var pt = function (p) { return p ? F.px(p) : null; }, pts = function (a) { return a ? a.map(pt) : null; };
        var out = { neck: pt(info.neck), tip: pt(info.tip), hilt: pt(info.hilt), mane: pts(info.mane), tail: pt(info.tail), hooves: pts(info.hooves), eyes: pts(info.eyes) };
        head[dir].push(out.neck); infoAll[dir].push(out);
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, cig: null };
  }

  return { build: build, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, LIFT_RIDE: LIFT_RIDE, RING: RING, POSES: POSES, POSE: POSE, BLADE: BLADE };
});
