/*
 * PIXEL ARENA - 林德蠕龍的角色圖（V0.63，角色資料 look.head = 'lindworm' ＋ look.tall；角色「林德蠕龍」）
 *
 * 俯視角（從正上方看）、程式產生、沒有外部圖片。造型是自己設計的（北歐傳說裡的林德蠕龍：沒有翅膀、沒有後腳、只有一對前爪的長蛇龍）：
 *   楔形的頭，吻部往前收窄，兩支往後彎的骨角、臉頰兩根短棘，眉骨底下一對琥珀色的眼睛；頭後面一圈粗壯的頸，兩側各伸出一隻前爪（上臂、前臂、三根骨白的爪）。
 *   青苔色的鱗片一片壓著一片（深淺相間、後緣一道暗的），背上一排深色的棘。鱗片掉光之後露出底下比較淺的皮，一圈一圈的皮紋，棘只剩矮矮的突起。
 * 兩張圖：
 *   build(look)  頭和前爪——48×48 的格子、8 個方向，玩家的位置在頭的正中間（格子正中間）。圖集的前一半是有龍鱗的樣子、後一半是龍鱗掉光的樣子（姿勢編號 + HALF）。
 *                格式和 PA.Tall.build() 一樣：{ cell, ax, ay, up, lift, ring, poses, dirs, w, h, data（RGBA）, solid, head[方向][姿勢], info[方向][姿勢] = { head, mouth 嘴尖, clawR, clawL 爪尖 } }
 *   body(look)   身體的每一節——28×28 的格子、16 個方向、7 節（越後面越細，最後一節是尾巴尖）。每一節六種樣子（VAR）：
 *                有龍鱗、沒龍鱗、新鱗片立起來（亮）、新鱗片剛冒出來、癱下來（有龍鱗）、癱下來（沒龍鱗），再加兩張只有輪廓的黑影（平常的、癱下來的）。
 *                前六種都沒有描外框：畫的時候先把每一節的黑影貼一遍、再把每一節的圖貼一遍，外框就只會出現在整條身體的最外面，節和節之間不會有黑線。
 *                { cell: 28, ax: 14, ay: 14, dirs: 16, segs, vars: 8, w, h, data, solid }：第 s 節、第 v 種、方向 d 的那一格在 (d × cell, (s × vars + v) × cell)。
 * 做法和 public/js/rose.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，從正上方投影，高的蓋住低的，再打光、描框。
 * 有龍鱗和沒龍鱗是同一個姿勢同時畫出來的兩張（每個形狀各有兩套顏色和花紋），所以兩種樣子的輪廓一模一樣、換的時候不會跳。
 * 每一格姿勢都是重新擺、重新畫的（出爪、張嘴、倒下每一格的手臂和下顎都在不同的位置），不是把同一張圖平移或縮放。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入。public/js/sprites.js 把 data 貼到 canvas 上；public/js/wyrmfx.js 照 pick() 挑姿勢、把每一節擺到快照給的位置上。
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（身體是 × 22.5°；0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Wyrm = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 9, RING = 16;
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（和 kit 一樣：從畫面的左上方照下來）
  /*
   * 姿勢（圖集的欄；龍鱗掉光的樣子 = 編號 + HALF）：
   *   0 ~ 3 趴著（喘氣，第 3 格吐信）　4 ~ 9 爬行（兩隻前爪輪流往前扒，六格）
   *   10 ~ 13 右爪（往後拉高、伸出去、橫著掃過、收）　14 ~ 17 左爪　18 ~ 21 尾掃（兩爪撐地、頭跟著身體甩過去）
   *   22 ~ 25 毒液吐息（吸氣、張嘴、噴、合上）　26 ~ 29 倒下（仰頭、歪倒、落地、攤平）
   */
  var POSE = { IDLE: 0, MOVE: 4, RCLAW: 10, LCLAW: 14, TAIL: 18, BREATH: 22, FALL: 26 }, HALF = 30, POSES = 60;
  var BCELL = 28, BAX = 14, SEGS = 7, DIRS = 16, VAR = { SCALE: 0, BARE: 1, RISE: 2, SPROUT: 3, LIMP: 4, LIMPBARE: 5, EDGE: 6, EDGELIMP: 7 }, VARS = 8;
  var RAD = [6.6, 6.5, 6.2, 5.6, 4.8, 3.8, 2.6, 0.9];   // 每一節前端的半徑（最後一個 = 尾巴尖）
  var EYE = 50, CLAW = 51, MAW = 52, TAG = {};
  TAG[EYE] = 1; TAG[CLAW] = 2; TAG[MAW] = 3;

  // ---------------------------------------------------------------- 一格的畫布：同一個姿勢同時畫兩張（有龍鱗／沒龍鱗）
  // 顏色 pal：[暗, 中, 亮, 反光] 或不打光的單一顏色（fix）。pal.alt = 沒龍鱗那一張用的顏色（沒寫 = 一樣）；pal.only = 1 只畫在有龍鱗那一張、2 只畫在沒龍鱗那一張
  function Duo(th) {
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.d = new Float32Array(N); this.c = new Uint8Array(N * 3); this.p = new Uint8Array(N);
    this.d2 = new Float32Array(N); this.c2 = new Uint8Array(N * 3); this.p2 = new Uint8Array(N);
    for (var i = 0; i < N; i++) this.d[i] = this.d2[i] = -1e9;
  }
  ['tube', 'ball', 'dot', 'line', 'px'].forEach(function (k) { Duo.prototype[k] = Frame.prototype[k]; });
  Duo.prototype.put = function (P, pal, n, pid, bias) {
    var x = Math.floor(AX + P[0] * this.cs - P[1] * this.sn), y = Math.floor(AY + P[0] * this.sn + P[1] * this.cs);
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    var i = y * CELL + x, d = P[2] + (bias || 0), a = pal.alt || pal, lv = -1, c, l;
    if (pal.only !== 2 && d > this.d[i]) {
      if (pal.fix) c = pal; else { l = (n[0] * this.cs - n[1] * this.sn) * LX + (n[0] * this.sn + n[1] * this.cs) * LY + n[2] * LZ; lv = l > 0.9 ? 3 : (l > 0.5 ? 2 : (l < 0.05 ? 0 : 1)); c = pal[lv]; }
      this.d[i] = d; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pal.fix ? 90 + (TAG[pid] || 9) : pid;
    }
    if (pal.only !== 1 && d > this.d2[i]) {
      if (a.fix) c = a; else { if (lv < 0) { l = (n[0] * this.cs - n[1] * this.sn) * LX + (n[0] * this.sn + n[1] * this.cs) * LY + n[2] * LZ; lv = l > 0.9 ? 3 : (l > 0.5 ? 2 : (l < 0.05 ? 0 : 1)); } c = a[lv]; }
      this.d2[i] = d; this.c2[i * 3] = c[0]; this.c2[i * 3 + 1] = c[1]; this.c2[i * 3 + 2] = c[2]; this.p2[i] = a.fix ? 90 + (TAG[pid] || 9) : pid;
    }
  };
  // 八個（或十六個）方向一起畫
  function Many(n) { this.all = []; for (var i = 0; i < n; i++) this.all.push(new Duo(i * TAU / n)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Many.prototype[k] = Frame.prototype[k]; });
  Many.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < this.all.length; i++) this.all[i].put(P, pal, n, pid, bias); };

  // ---------------------------------------------------------------- 顏色
  function fx(c, alt, only) { var o = fixed(c.slice()); if (alt) o.alt = alt; if (only) o.only = only; return o; }
  function colorsOf(look) {
    var W = [255, 255, 255], sc = hex(look.skin || '#3f5a3a'), sp = hex(look.hair || '#243527'), hi = hex(look.coat || '#6b8f52'), bare = hex(look.lining || '#a9b78c'), belly = hex(look.vest || '#c9c49a'),
      bone = hex(look.vestTrim || '#e6dfc4'), dk = hex(look.pants || '#2f4630'), dk2 = hex(look.boots || '#1e2c20'), ven = hex(look.accent || '#7fd04a'), eye = hex(look.glow || '#f2b632');
    var C = {};
    // 沒龍鱗的皮：兩階深淺（一圈一圈的皮紋）
    C.bareA = [mul(bare, 0.5), mul(bare, 0.76), bare, mix(bare, W, 0.3)];
    C.bareB = [mul(bare, 0.44), mul(bare, 0.66), mul(bare, 0.88), mix(bare, W, 0.12)];
    C.bareD = [mul(bare, 0.38), mul(bare, 0.56), mul(bare, 0.74), mul(bare, 0.9)];
    function pal(a, alt) { a.alt = alt; return a; }
    // 鱗片：背上兩排亮的甲片（A）、甲片之間和底下的底色（B）、兩側暗一階的（F）、背脊那一條（R）。alt = 鱗片掉光之後同一個位置的皮
    C.sA = pal([mul(hi, 0.5), mul(hi, 0.78), hi, mix(hi, W, 0.3)], C.bareA);
    C.sB = pal([mul(sc, 0.55), mul(sc, 0.8), sc, mix(sc, hi, 0.5)], C.bareB);
    C.sF = pal([dk2, mul(sc, 0.62), mul(sc, 0.84), mix(sc, hi, 0.25)], C.bareD);
    C.sR = pal([dk2, mul(sp, 0.85), sp, mix(sp, sc, 0.5)], C.bareD);
    // 頭上的甲片亮一點
    C.hA = pal([mul(hi, 0.55), mul(hi, 0.84), mix(hi, W, 0.1), mix(hi, W, 0.4)], C.bareA);
    C.hB = pal([mul(sc, 0.6), mul(sc, 0.9), mix(sc, hi, 0.3), mix(hi, W, 0.05)], C.bareB);
    C.jaw = pal([mul(belly, 0.5), mul(belly, 0.72), mul(belly, 0.92), belly], [mul(belly, 0.55), mul(belly, 0.78), belly, mix(belly, W, 0.3)]);
    C.belly = [mul(belly, 0.5), mul(belly, 0.72), mul(belly, 0.94), mix(belly, W, 0.25)]; C.bellyB = [mul(belly, 0.42), mul(belly, 0.62), mul(belly, 0.8), mul(belly, 0.96)];
    C.bone = [mul(bone, 0.5), mul(bone, 0.76), bone, mix(bone, W, 0.5)]; C.boneD = [mul(bone, 0.42), mul(bone, 0.62), mul(bone, 0.82), bone];
    C.hand = pal([dk2, mul(sc, 0.7), mul(sc, 0.92), mix(sc, hi, 0.4)], C.bareD);
    // 不打光的
    C.spine = fx(sp, fx(mul(bare, 0.6)));                                      // 背上的棘（沒龍鱗：只剩矮矮的一點，顏色淡）
    C.spineHi = fx(mix(hi, W, 0.3), null, 1); C.tipHi = fx(mix(hi, W, 0.7), null, 1);                                // 棘的亮邊：只有有龍鱗的時候
    C.clawTip = fx(mix(bone, W, 0.45)); C.claw = fx(bone); C.clawD = fx(mul(bone, 0.66));
    C.eye = fx(eye); C.eyeHi = fx(mix(eye, W, 0.6)); C.eyeShut = fx(dk2, fx(mul(bare, 0.4))); C.brow = fx(dk2, fx(mul(bare, 0.5)));
    C.nose = fx(dk2, fx(mul(bare, 0.42))); C.maw = fx([44, 14, 26]); C.mawD = fx([24, 8, 16]); C.ven = fx(ven); C.venHi = fx(mix(ven, W, 0.55)); C.venD = fx(mul(ven, 0.6));
    C.tongue = fx([196, 62, 84]); C.tooth = fx(mix(bone, W, 0.3));
    // 新鱗片立起來的那兩格
    var up = mix(hi, W, 0.42);
    C.rA = pal([hi, mix(hi, W, 0.2), up, mix(up, W, 0.55)], C.bareA); C.rB = pal([mul(sc, 0.8), mix(sc, hi, 0.5), hi, up], C.bareB); C.rF = pal([mul(sc, 0.62), mul(sc, 0.9), mix(sc, hi, 0.4), hi], C.bareD); C.rR = pal([sp, mix(sp, hi, 0.4), hi, up], C.bareD);
    C.tip = fx(mix(hi, W, 0.15), null, 2); C.tipD = fx(mul(sc, 1.05), null, 2);      // 剛冒出來的鱗片尖：只畫在沒龍鱗那一張上
    // 癱下來的：暗一階，翻出來的肚皮
    function dim(p) { return [mul(p[0], 0.8), mul(p[1], 0.8), mul(p[2], 0.82), mul(p[3], 0.84)]; }
    C.dA = pal(dim(C.sA), dim(C.bareA)); C.dB = pal(dim(C.sB), dim(C.bareB)); C.dF = pal(dim(C.sF), dim(C.bareD)); C.dR = pal(dim(C.sR), dim(C.bareD));
    C.dBelly = dim(C.belly); C.dBellyB = dim(C.bellyB);
    C.SK = { A: C.sA, B: C.sB, F: C.sF, R: C.sR }; C.RS = { A: C.rA, B: C.rB, F: C.rF, R: C.rR }; C.DS = { A: C.dA, B: C.dB, F: C.dF, R: C.dR };
    C.outline = [18, 26, 20];
    return C;
  }

  // ---------------------------------------------------------------- 鱗片的花紋
  /*
   * 從上面看的背：正中間一條深色的背脊，兩邊各一排亮的甲片（一片 step px 長，後緣露出一點底色），再往外是暗一階的側面（一圈一圈的）。
   * u = 沿著身體的位置（px）、ang = −1（左邊緣）～ 1（右邊緣）。S = { A, B, F, R }
   */
  function skin(S, u, ang, step) {
    var q = u / step + 40, row = Math.floor(q), fu = q - row, a = Math.abs(ang);
    if (a < 0.17) return S.R;
    if (a < 0.68) return fu < 0.3 ? S.B : S.A;
    return (row & 1) ? S.F : S.B;
  }
  // 一節管子的材質。belly：癱下來，右半邊翻出肚皮
  function scaled(S, a, b, step, belly, bellyB) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy, b[2] - a[2]) || 1, hl = Math.hypot(dx, dy) || 1, sx = -dy / hl, sy = dx / hl, off = (a[0] * dx + a[1] * dy) / hl;
    return function (t, n) {
      var u = t * L + off, ang = Math.atan2(n[0] * sx + n[1] * sy, Math.max(0.01, n[2])) / 1.5708;
      if (belly && ang > 0.4) return (Math.floor(u / 2.2 + 40) & 1) ? belly : bellyB;
      return skin(S, u, belly ? ang - 0.3 : ang, step);
    };
  }
  // 一顆球的材質（頸）：照模型裡的位置
  function plated(S, step, R) { return function (n, P) { return skin(S, P[0], P[1] / R, step); }; }

  // ---------------------------------------------------------------- 頭和前爪
  /*
   * P = { H 頭的位置 [f, r, u], turn 頭往右轉多少, jaw 嘴張開 0 ~ 1, glow 嘴裡的毒液多亮 0 ~ 1, tongue 吐信, eyes: 0 張開 1 閉上, neck 頸子脹多大,
   *       R / L 右、左前爪 { e 手肘 [f, r, u], w 手腕, ca 爪子朝哪裡（0 = 正前方，正的 = 往外）, cl 爪子多長, fan 三根張多開 }, limp 癱了 }
   */
  function arm(F, C, side, A, P, info) {
    var S = [-3.4, side * 4.8, 4.2], E = [A.e[0], side * A.e[1], A.e[2]], Wp = [A.w[0], side * A.w[1], A.w[2]], pid = side > 0 ? 40 : 41, i;
    F.tube(S, E, 2.6, 2.2, scaled(C.SK, S, E, 2.6), pid);
    F.tube(E, Wp, 2.2, 1.8, scaled(C.SK, E, Wp, 2.6), pid);
    F.dot([E[0] - 1.2, E[1] + side * 1.6, E[2] + 0.6], C.clawD, 9, 0.6);                      // 手肘後面一根短棘
    F.ball(Wp, [2.4, 2.4, 1.9], C.hand, pid + 2);
    var tips = [];
    for (i = -1; i <= 1; i++) {
      var a = (A.ca + i * (A.fan === undefined ? 0.42 : A.fan)) * side, len = (A.cl || 5) * (i === 0 ? 1 : 0.86), cx = Math.cos(a), sy = Math.sin(a);
      var B0 = [Wp[0] + cx * 1.4, Wp[1] + sy * 1.4, Wp[2] + 0.4], B1 = [Wp[0] + cx * (1.4 + len), Wp[1] + sy * (1.4 + len), Math.max(0.6, Wp[2] - 1.2)];
      F.line(B0, B1, function (q) { return q > 0.72 ? C.clawTip : (q < 0.3 ? C.clawD : C.claw); }, CLAW, 2.4);
      F.line([B0[0] - sy * 0.7, B0[1] + cx * 0.7, B0[2]], [B0[0] + cx * len * 0.45 - sy * 0.7, B0[1] + sy * len * 0.45 + cx * 0.7, B0[2] - 0.4], C.clawD, CLAW, 2.2);      // 爪根粗一點
      tips.push(B1);
    }
    if (side > 0) info.clawR = tips[1]; else info.clawL = tips[1];
  }
  function head(F, C, P, info) {
    var ct = Math.cos(P.turn), st = Math.sin(P.turn), H = P.H, i, jaw = P.jaw || 0, nk = P.neck || 1;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    // 頸：頭後面一圈粗壯的肉（身體的第一節從這底下接出去）
    F.ball([-4.4, 0, 0], [5 * nk, 5.9 * nk, 5 * nk], plated(C.SK, 3, 5.9 * nk), 10);
    F.tube([-4.2, 0, 3.4], at(-2.4, 0, -0.8), 4.6, 4.3, scaled(C.SK, [-4.2, 0, 0], at(-2.4, 0, 0), 3), 10);
    for (i = 0; i < 2; i++) { F.dot([-6 - i * 3, 0, 4.9 * nk], C.clawD, 9, 1.4); F.dot([-5 - i * 3, 0, 4.9 * nk], C.claw, 9, 1.6); F.dot([-4 - i * 3, 0, 4.9 * nk], C.clawTip, 9, 1.8); }      // 頸上的棘
    // 下顎：張嘴的時候往前、往下伸出來
    if (jaw > 0.05) {
      var J0 = at(2.4, 0, -3.2), J1 = at(10 + jaw * 3, 0, -3.6 - jaw * 0.6);
      F.tube(J0, J1, 3.9, 2.7, C.jaw, 22);
      var jf;
      for (jf = 5.6; jf <= 10 + jaw * 3 + 1.6; jf += 0.45) {                                   // 嘴裡：暗紅的喉嚨，正中間一道毒液的光
        var wj = 2.5 - (jf - 5.6) * 0.12, jr;
        for (jr = -wj; jr <= wj + 0.01; jr += 0.45) {
          var edge = Math.abs(jr) > wj - 0.7, core = Math.abs(jr) < 0.9 * (P.glow || 0) + 0.01 && P.glow > 0;
          F.dot(at(jf, jr, 0.4), core ? (P.glow > 0.7 && Math.abs(jr) < 0.5 ? C.venHi : C.ven) : (edge ? C.mawD : (P.glow > 0.4 ? C.venD : C.maw)), MAW, 0.2);
        }
      }
      for (i = -1; i <= 1; i += 2) { F.dot(at(10.4 + jaw * 3, i * 1.9, 0.4), C.tooth, 9, 1.6); F.dot(at(8 + jaw * 2, i * 2.6, 0.4), C.tooth, 9, 1.6); }      // 下排的牙
    }
    // 頭骨和吻部（上顎）：張嘴的時候往上抬、縮短
    function crown(n, Q) { var lf = (Q[0] - H[0]) * ct + (Q[1] - H[1]) * st, lr = -(Q[0] - H[0]) * st + (Q[1] - H[1]) * ct, a = Math.abs(lr); return a < 1.2 ? C.hA : (a < 3.6 ? (lf > -2.4 && lf < -1.4 ? C.sF : C.hB) : C.sF); }      // 頭頂：中間一道亮的，兩邊暗一階，後腦一道接縫
    F.ball(at(-0.8, 0, -0.4), [5.3, 5.1, 4.6], crown, 20);
    var S0 = at(2.4, 0, 0), S1 = at(12 - jaw * 3.6, 0, -1.2 + jaw * 2.4);
    F.tube(S0, S1, 4.2, 2.3, function (t, n) { var lat = Math.abs(-n[0] * st + n[1] * ct); return lat < 0.42 ? C.hA : (lat < 0.8 ? C.hB : C.sF); }, 21);
    F.dot(at(12.4 - jaw * 3.6, -1.2, 0.8 + jaw * 2.4), C.nose, 9, 1); F.dot(at(12.4 - jaw * 3.6, 1.2, 0.8 + jaw * 2.4), C.nose, 9, 1);      // 鼻孔
    if (jaw > 0.4) for (i = -1; i <= 1; i += 2) F.dot(at(11.8 - jaw * 3.6, i * 2.1, 0 + jaw * 2.4), C.tooth, 9, 1.4);                       // 上排的獠牙
    for (i = 0; i < 2; i++) { F.dot(at(-1.4 - i * 2.4, 0, 4.4), C.spine, 9, 1.4); }   // 頭頂的棘
    // 眉骨和眼睛
    for (i = -1; i <= 1; i += 2) {
      F.line(at(0.6, i * 4.8, 2.6), at(4.8, i * 3.9, 2.4), C.brow, 9, 1.6);
      if (P.eyes === 1) F.line(at(1.8, i * 3.7, 2.4), at(3.8, i * 3.3, 2.3), C.eyeShut, 9, 1.8);
      else { F.dot(at(2, i * 3.8, 2.4), C.eye, EYE, 2); F.dot(at(2.9, i * 3.5, 2.4), C.eye, EYE, 2); F.dot(at(3.7, i * 3.2, 2.4), C.eyeHi, EYE, 2.2); }
      // 角：從後腦往後、往外彎，尖端再往裡收
      var h0 = at(-2.8, i * 3.1, 2.8), h1 = at(-8.4, i * 5.3, 4.4), h2 = at(-14, i * 3.8, 5);
      F.tube(h0, h1, 1.6, 1.1, C.bone, 30 + (i > 0 ? 1 : 0)); F.tube(h1, h2, 1.1, 0.35, C.bone, 30 + (i > 0 ? 1 : 0));
      // 臉頰的短棘
      F.tube(at(-0.6, i * 4.8, -0.8), at(-4.4, i * 8.4, -1.6), 1.15, 0.3, C.boneD, 32);
    }
    if (P.tongue) { var t0 = at(12 - jaw * 2, 0, -2), t1 = at(15.4 - jaw * 1.5 + (P.limp ? -1 : 0), P.limp ? 1.2 : 0, -2.4); F.line(t0, t1, C.tongue, 9, 0.4); F.dot([t1[0] + ct * 1.2 - st * 0.9, t1[1] + st * 1.2 + ct * 0.9, t1[2]], C.tongue, 9, 0.4); F.dot([t1[0] + ct * 1.2 + st * 0.9, t1[1] + st * 1.2 - ct * 0.9, t1[2]], C.tongue, 9, 0.4); }
    info.head = at(0, 0, 4); info.mouth = at(12.4 + jaw * 2, 0, 0);
  }

  var REST = { e: [-5, 10, 5.2], w: [2.4, 11.8, 2.8], ca: 0.12, cl: 5, fan: 0.42 };
  function A(o) { var r = { e: REST.e, w: REST.w, ca: REST.ca, cl: REST.cl, fan: REST.fan }, k; for (k in o) r[k] = o[k]; return r; }
  function poseOf(i) {
    var P = { H: [1.4, 0, 6.2], turn: 0, jaw: 0, glow: 0, tongue: false, eyes: 0, neck: 1, R: A(), L: A(), limp: false }, w, a, sn, cs, sd, atk, oth;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i < POSE.MOVE) {                                   // 趴著：頸子一脹一縮，爪子慢慢張合；第 3 格吐信
      w = i; sn = [0, 1, 0, -1][w];
      set({ neck: 1 + sn * 0.045, H: [1.4 + sn * 0.3, 0, 6.2 + sn * 0.3], tongue: w === 3 });
      P.R = A({ fan: 0.42 + sn * 0.07, w: [1.6 + sn * 0.3, 12.6, 2.8] }); P.L = A({ fan: 0.42 - sn * 0.05, w: [1.6 - sn * 0.2, 12.6, 2.8] });
    } else if (i < POSE.RCLAW) {                           // 爬行：兩隻前爪輪流往前扒（往前的那一隻抬高），頭跟著左右擺
      w = i - POSE.MOVE; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ H: [1.8, sn * 0.7, 6.2], turn: sn * 0.09 });
      P.R = A({ e: [-5.2 + sn * 2.4, 10.8 + (cs > 0 ? 0.8 : 0), 5.4 + Math.max(0, cs) * 2], w: [2 + sn * 4.6, 12.8, 2.8 + Math.max(0, cs) * 2.6], ca: 0.1 - sn * 0.1 });
      P.L = A({ e: [-5.2 - sn * 2.4, 10.8 + (cs < 0 ? 0.8 : 0), 5.4 + Math.max(0, -cs) * 2], w: [2 - sn * 4.6, 12.8, 2.8 + Math.max(0, -cs) * 2.6], ca: 0.1 + sn * 0.1 });
    } else if (i < POSE.TAIL) {                            // 前爪：往後拉高 → 伸出去 → 橫著掃過 → 收
      sd = i < POSE.LCLAW ? 1 : -1; w = (i - POSE.RCLAW) % 4;
      if (w === 0) { atk = A({ e: [-7.6, 11.6, 9.5], w: [-8.4, 16, 12], ca: 2.1, cl: 5.2, fan: 0.5 }); oth = A({ e: [-4, 10.2, 5], w: [4.2, 11.2, 2.8] }); set({ H: [0.4, sd * 0.5, 6.2], turn: sd * 0.26 }); }
      else if (w === 1) { atk = A({ e: [2.6, 12.2, 8.5], w: [12.4, 12.6, 7.4], ca: -0.22, cl: 7.2, fan: 0.52 }); oth = A({ e: [-5, 10.4, 5], w: [2.6, 12, 2.8] }); set({ H: [3.2, 0, 6.2], turn: -sd * 0.1, jaw: 0.3 }); }
      else if (w === 2) { atk = A({ e: [4.8, 6.4, 7], w: [14.2, -1.2, 5.8], ca: -1.05, cl: 7.2, fan: 0.5 }); oth = A({ e: [-5.6, 10.6, 5], w: [1, 12.4, 2.8] }); set({ H: [3.2, -sd * 0.6, 6.2], turn: -sd * 0.3, jaw: 0.3 }); }
      else { atk = A({ e: [-0.6, 9.2, 6.2], w: [7.4, 6.2, 4], ca: -0.45, cl: 5.6 }); oth = A(); set({ H: [2.2, -sd * 0.3, 6.2], turn: -sd * 0.12 }); }
      if (sd > 0) { P.R = atk; P.L = oth; } else { P.L = atk; P.R = oth; }
    } else if (i < POSE.BREATH) {                          // 尾掃：兩爪往前撐住地面，頭跟著身體甩過去
      w = i - POSE.TAIL; a = [0.52, 0.16, -0.52, -0.16][w];
      set({ H: [0.6, a * 2.2, 5.8], turn: a, neck: 1.07, jaw: w === 1 || w === 2 ? 0.25 : 0 });
      P.R = A({ e: [-1.8, 12.2, 5], w: [6.4 - a * 3, 15.2, 2.6], ca: 0.5, cl: 5.4, fan: 0.5 }); P.L = A({ e: [-1.8, 12.2, 5], w: [6.4 + a * 3, 15.2, 2.6], ca: 0.5, cl: 5.4, fan: 0.5 });
    } else if (i < POSE.FALL) {                            // 毒液吐息：頭往後縮、頸子鼓起來 → 嘴張到最大 → 往前噴 → 合上
      w = i - POSE.BREATH;
      if (w === 0) set({ H: [-0.8, 0, 6.6], neck: 1.16, jaw: 0.12 });
      else if (w === 1) set({ H: [1.6, 0, 6.2], neck: 1.08, jaw: 1, glow: 0.6 });
      else if (w === 2) set({ H: [3, 0, 6], neck: 0.95, jaw: 1, glow: 1 });
      else set({ H: [2, 0, 6.2], neck: 1, jaw: 0.5, glow: 0.35 });
      P.R = A({ e: [-6, 11.6, 5], w: [-0.4 + w * 0.5, 14.6, 2.6], ca: 0.35, fan: 0.5 }); P.L = A({ e: [-6, 11.6, 5], w: [-0.4 + w * 0.5, 14.6, 2.6], ca: 0.35, fan: 0.5 });
    } else {                                               // 倒下：仰頭張嘴 → 歪向一邊、前爪軟掉 → 頭落地 → 攤平
      w = i - POSE.FALL;
      if (w === 0) { set({ H: [-1.6, 0, 8], turn: 0.16, jaw: 0.85, neck: 1.05 }); P.R = A({ e: [-6.6, 11.6, 8], w: [-3.2, 16.4, 9], ca: 1.2, fan: 0.6 }); P.L = A({ e: [-6.6, 11.6, 8], w: [-3.2, 16.4, 9], ca: 1.2, fan: 0.6 }); }
      else if (w === 1) { set({ H: [0.4, 1, 6], turn: 0.48, jaw: 0.55 }); P.R = A({ e: [-7.6, 11.4, 4.4], w: [-9.6, 16.4, 2.6], ca: 2.5, fan: 0.3 }); P.L = A({ e: [-6.4, 11.6, 4.6], w: [-2, 15.6, 2.6], ca: 0.9, fan: 0.3 }); }
      else if (w === 2) { set({ H: [1, 2, 4.6], turn: 0.78, jaw: 0.6, eyes: 1, tongue: true, limp: true, neck: 0.97 }); P.R = A({ e: [-8, 10.4, 3.4], w: [-11.4, 14, 2.2], ca: 2.7, fan: 0.22, cl: 4.4 }); P.L = A({ e: [-7, 11, 3.6], w: [-5.6, 16, 2.2], ca: 1.5, fan: 0.22, cl: 4.4 }); }
      else { set({ H: [1, 2.8, 3.8], turn: 0.94, jaw: 0.34, eyes: 1, tongue: true, limp: true, neck: 0.94 }); P.R = A({ e: [-8.2, 9.8, 3], w: [-12.2, 12.6, 2], ca: 2.9, fan: 0.16, cl: 4.2 }); P.L = A({ e: [-7.4, 10.6, 3], w: [-7.6, 15.6, 2], ca: 1.9, fan: 0.16, cl: 4.2 }); }
    }
    return P;
  }
  function draw(E, C, P, info) { arm(E, C, 1, P.R, P, info); arm(E, C, -1, P.L, P, info); head(E, C, P, info); }

  // ---------------------------------------------------------------- 把一格寫進圖集：描外框、上面那一層壓下來的影子
  // 從 48×48 的畫布取 (x0, y0) 起 n×n 的那一塊，寫到 data 的 (ox, oy)
  function emit(d, c, p, C, data, solid, tag, W, ox, oy, x0, y0, n, mode) {      // mode：0 連外框、1 不描外框、2 只要黑影（連外框那一圈）
    var x, y, i, j, k, o1, o4, X, Y;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      X = x0 + x; Y = y0 + y; i = Y * CELL + X; o1 = (oy + y) * W + ox + x; o4 = o1 * 4;
      if (mode === 2) { if (d[i] > -1e8 || (X > 0 && d[i - 1] > -1e8) || (X < CELL - 1 && d[i + 1] > -1e8) || (Y > 0 && d[i - CELL] > -1e8) || (Y < CELL - 1 && d[i + CELL] > -1e8)) { data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1; } continue; }
      if (d[i] > -1e8) {
        var sk = 1;
        if (p[i] < 90) { var nb = [X > 0 ? i - 1 : -1, X < CELL - 1 ? i + 1 : -1, Y > 0 ? i - CELL : -1, Y < CELL - 1 ? i + CELL : -1]; for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && d[j] > -1e8 && p[j] !== p[i] && p[j] < 90 && d[j] - d[i] > 1.5) sk = 0.66; } }
        data[o4] = c[i * 3] * sk; data[o4 + 1] = c[i * 3 + 1] * sk; data[o4 + 2] = c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o1] = 1; if (tag) tag[o1] = p[i] >= 90 ? p[i] - 90 : 0;
      } else if (!mode && ((X > 0 && d[i - 1] > -1e8) || (X < CELL - 1 && d[i + 1] > -1e8) || (Y > 0 && d[i - CELL] > -1e8) || (Y < CELL - 1 && d[i + CELL] > -1e8))) {
        data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1;
      }
    }
  }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [], d8, pose, dir, v;
    for (d8 = 0; d8 < 8; d8++) { headAll.push(new Array(POSES)); infoAll.push(new Array(POSES)); }
    for (pose = 0; pose < HALF; pose++) {
      var E = new Many(8), info = { head: null, mouth: null, clawR: null, clawL: null };
      draw(E, C, poseOf(pose), info);
      for (dir = 0; dir < 8; dir++) {
        var F = E.all[dir], pt = function (q) { return q ? F.px(q) : null; }, io = { head: pt(info.head), mouth: pt(info.mouth), clawR: pt(info.clawR), clawL: pt(info.clawL) };
        emit(F.d, F.c, F.p, C, data, solid, tag, w, pose * CELL, dir * CELL, 0, 0, CELL, 0);
        emit(F.d2, F.c2, F.p2, C, data, solid, tag, w, (pose + HALF) * CELL, dir * CELL, 0, 0, CELL, 0);
        for (v = 0; v < 2; v++) { headAll[dir][pose + v * HALF] = io.head; infoAll[dir][pose + v * HALF] = io; }
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, half: HALF, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  // ---------------------------------------------------------------- 身體的每一節
  // kind：0 平常（有龍鱗／沒龍鱗）、1 新鱗片立起來（亮的／剛冒出來的）、2 癱下來
  function segment(E, C, s, kind) {
    var big = kind === 2 ? 1.06 : 1, rf = RAD[s] * big, rr = (s === SEGS - 1 ? RAD[s + 1] : (RAD[s] * 0.3 + RAD[s + 1] * 0.7)) * big, tailTip = s === SEGS - 1;
    var hgt = kind === 2 ? 0.2 : 0.6, a = [tailTip ? -7.5 : -5, 0, hgt], b = [5, 0, hgt], S = kind === 1 ? C.RS : (kind === 2 ? C.DS : C.SK), i, step = 3;
    E.tube(a, b, rr, rf, kind === 2 ? scaled(S, a, b, step, C.dBelly, C.dBellyB) : scaled(S, a, b, step), 10);
    // 背上的棘：沿著背脊每隔 step px 一根（往後倒的小尖：前面亮、後面暗）；鱗片掉光之後只剩一個暗點。癱下來的歪到一邊
    var lean = kind === 2 ? -0.5 : 0, f;
    for (f = Math.ceil((a[0] + 1) / step) * step; f <= b[0] - 0.5; f += step) {
      var t = (f - a[0]) / (b[0] - a[0]), r = rr + (rf - rr) * t, y = Math.sin(lean) * r, z = hgt + Math.cos(lean) * r;
      if (r < 1.3) continue;
      if (s >= SEGS - 2) { E.dot([f, y, z], C.claw, 9, 1.5); continue; }                    // 尾巴那兩節：只剩一個小點
      E.dot([f + 1, y, z], C.clawTip, 9, 1.8); E.dot([f, y, z], C.claw, 9, 1.6); E.dot([f - 1, y, z], C.clawD, 9, 1.4);
      if (kind === 1) E.dot([f + 2, y, z], C.tipHi, 9, 1.9);
    }
    if (kind === 1) {                                      // 剛冒出來的鱗片尖：沒龍鱗的皮上兩排小亮點（就是甲片要長出來的位置）
      for (i = -1; i <= 1; i += 2) for (f = a[0] + 2; f <= b[0]; f += step) { var rad = rr + (rf - rr) * ((f - a[0]) / (b[0] - a[0])), tr = i * rad * 0.62, zz = hgt + Math.sqrt(Math.max(0.1, rad * rad - tr * tr)); if (rad > 2) { E.dot([f, tr, zz], C.tip, 9, 0.9); E.dot([f - 1, tr, zz], C.tipD, 9, 0.8); } }
    }
  }
  function body(look) {
    look = look || {};
    var C = colorsOf(look), w = DIRS * BCELL, h = SEGS * VARS * BCELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), s, kind, dir, off = AX - BAX;
    for (s = 0; s < SEGS; s++) for (kind = 0; kind < 3; kind++) {
      var E = new Many(DIRS); segment(E, C, s, kind);
      for (dir = 0; dir < DIRS; dir++) {
        var F = E.all[dir], v0 = kind === 0 ? VAR.SCALE : (kind === 1 ? VAR.RISE : VAR.LIMP);
        emit(F.d, F.c, F.p, C, data, solid, null, w, dir * BCELL, (s * VARS + v0) * BCELL, off, off, BCELL, 1);
        emit(F.d2, F.c2, F.p2, C, data, solid, null, w, dir * BCELL, (s * VARS + v0 + 1) * BCELL, off, off, BCELL, 1);
        if (kind !== 1) emit(F.d, F.c, F.p, C, data, solid, null, w, dir * BCELL, (s * VARS + (kind ? VAR.EDGELIMP : VAR.EDGE)) * BCELL, off, off, BCELL, 2);
      }
    }
    return { cell: BCELL, ax: BAX, ay: BAX, dirs: DIRS, segs: SEGS, vars: VARS, w: w, h: h, data: data, solid: solid, rad: RAD };
  }

  /*
   * 照狀態挑頭的姿勢。s = { t 時間（秒）, moving, bare 龍鱗掉光了, claw 出爪之後幾秒（side：1 右爪、−1 左爪）, tail 尾掃之後幾秒, breath 吐息之後幾秒,
   *                         wind / act 這一下的前搖、判定各幾秒, fall 倒下之後幾秒（頭開始倒的那一刻起算） }
   */
  function pick(s) {
    var t = s.t || 0, add = s.bare ? HALF : 0, has = function (v) { return v !== undefined && v !== null && v >= 0; }, wd = s.wind || 0.32, ac = s.act || 0.12, k;
    if (has(s.fall)) return add + POSE.FALL + (s.fall < 0.16 ? 0 : (s.fall < 0.32 ? 1 : (s.fall < 0.5 ? 2 : 3)));
    if (has(s.breath) && s.breath < wd + ac + 0.3) { k = s.breath; return add + POSE.BREATH + (k < wd - 0.1 ? 0 : (k < wd ? 1 : (k < wd + ac + 0.08 ? 1 + (((k / 0.07) | 0) & 1) : 3))); }
    if (has(s.tail) && s.tail < wd + ac + 0.26) { k = s.tail; return add + POSE.TAIL + (k < wd - 0.06 ? 0 : (k < wd + 0.04 ? 1 : (k < wd + ac + 0.06 ? 2 : 3))); }
    if (has(s.claw) && s.claw < wd + ac + 0.2) { k = s.claw; return add + (s.side < 0 ? POSE.LCLAW : POSE.RCLAW) + (k < wd - 0.06 ? 0 : (k < wd + 0.05 ? 1 : (k < wd + ac + 0.04 ? 2 : 3))); }
    return add + (s.moving ? POSE.MOVE + ((t / 0.1) | 0) % 6 : POSE.IDLE + ((t / 0.3) | 0) % 4);
  }

  return { build: build, body: body, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, HALF: HALF, POSE: POSE, BCELL: BCELL, BAX: BAX, SEGS: SEGS, DIRS: DIRS, VAR: VAR, VARS: VARS, RAD: RAD };
});
