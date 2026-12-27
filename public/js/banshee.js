/*
 * PIXEL ARENA - 女妖的角色圖（V0.51，角色資料 look.head = 'banshee' ＋ look.tall；角色「女妖」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   黑色蕾絲喪服，長裙拖在身後，下襬和袖口鑲著灰紫色的蕾絲；黑面紗從頭頂罩到肩膀，臉的位置只看得到兩道淡藍色的淚痕。沒有腳，離地飄著。
 *   淚水分四個樣子（0／3／6／10 層）：裙襬一段比一段長；第四個樣子面紗往後上方飄起來，底下還是只有陰影和更長的淚痕。
 * 做法和 public/js/phantom.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 每一格都是重新擺、重新畫的（裙襬、面紗、手每一格位置都不一樣），不是把同一張圖平移或縮放。蝴蝶不在圖上，由 public/js/elegy.js 另外畫。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Banshee.build(look) 回傳（格式和 PA.Tall.build() 一樣，另外多一張 tag）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { head, mouth 面紗前緣（咒言從這裡飄出來）, hand 右手, off 左手, hem 裙襬的最後面 },
 *     tag：和 data 同樣大小，1 = 淚痕、2 = 蕾絲、3 = 面紗、4 = 手（測試用） }
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Banshee = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, v3 = K.v3;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 9, RING = 15;
  /*
   * 姿勢（圖集的欄）：每個樣子 27 格——飄著 6、移動 6、咒言 3（抬手、送出去、收）、放蝶 4（收在胸前、往外揮、張開、收）、吟唱 4（雙手掩面，肩膀一下一下抽動）、倒下 4；
   * 四個樣子排完之後，最後 6 格是無盡悲嘆（只有十層淚水才有）
   */
  var POSE = { IDLE: 0, MOVE: 6, CHANT: 12, CAST: 15, KEEN: 19, FALL: 23 }, PER = 27, TIERS = 4, WAIL = PER * TIERS, POSES = WAIL + 6;
  var TEAR = 50, LACE = 51, VEIL = 52, HAND = 53, TAG = {}; TAG[TEAR] = 1; TAG[LACE] = 2; TAG[VEIL] = 3; TAG[HAND] = 4;
  var TRAIN = [11, 13.5, 16, 18.6];          // 裙襬往後拖多長

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#1a1720'), lace = hex(look.lining || '#3a3348'), acc = hex(look.accent || '#5a5270'), skin = hex(look.skin || '#cfd3e2'), glow = hex(look.glow || '#bfe4ff'), hair = hex(look.hair || '#15131c');
    var C = {
      body: [[14, 12, 19], [27, 24, 35], [44, 39, 57], [84, 77, 106]], veil: [[36, 32, 48], [60, 54, 80], [88, 80, 114], [150, 141, 184]], veilD: [[28, 24, 38], [48, 42, 64], [70, 63, 92], [118, 109, 148]],
      hair: [mul(hair, 0.5), mul(hair, 0.8), [30, 27, 40], [58, 52, 74]], skin: [mul(skin, 0.52), mul(skin, 0.74), skin, mix(skin, W, 0.4)], face: [[5, 4, 9], [9, 7, 14], [14, 11, 21], [20, 17, 30]]
    };
    C.fold = [fixed(mul(coat, 0.72)), fixed([35, 31, 45]), fixed([49, 44, 63]), fixed([40, 35, 52])]; C.foldD = [fixed(mul(coat, 0.5)), fixed([24, 21, 32]), fixed([34, 30, 45]), fixed([28, 24, 37])];      // 裙子的褶：一片一個顏色，靠近腰的地方暗一階
    C.lace = fixed(mix(acc, W, 0.3)); C.laceD = fixed(mix(lace, acc, 0.4)); C.laceL = fixed(mix(acc, W, 0.55)); C.tear = fixed(glow.slice()); C.tearL = fixed(mix(glow, W, 0.65)); C.tearD = fixed(mul(glow, 0.55)); C.seam = fixed([128, 119, 160]);
    C.outline = [8, 7, 12];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  /*
   * 長裙：從腰往四周放射的一片一片，後面最長、前面最短。o = { t 第幾個樣子, sw 往旁邊擺, bl 被風往後拉多長, open 張開多少（0 ~ 1）, k 第幾格 }
   * 下襬是一圈波浪形的蕾絲；裡面再縫一道
   */
  function skirt(F, C, W0, o, info) {
    var n = 15, i, pv = null, pm = null, back = TRAIN[o.t] + o.bl;
    for (i = -n; i <= n; i++) {
      var x = i / n, ax = Math.abs(x), a = Math.PI + x * Math.PI * 0.97, c = Math.cos(a), s = Math.sin(a), g = (i + 60 + (o.k >> 1)) % 4, wave = Math.sin(i * 1.55 + o.k * 1.05) * 0.55 + (g === 0 ? -1.1 : 0);
      var L = 6.6 + (back - 6.6) * Math.pow(Math.max(0, 1 - ax * 1.9), 0.85) + 1.5 * Math.exp(-Math.pow((ax - 0.55) / 0.2, 2)) + o.open * (3.6 + 2.4 * ax) + wave;
      if (c < 0) L = Math.min(L, (19.6 + W0[0]) / Math.max(0.2, -c)); else L = Math.min(L, (19.6 - W0[0]) / Math.max(0.2, c)); L = Math.min(L, 20 / Math.max(0.3, Math.abs(s)));      // 不超出格子
      var lag = o.sw * Math.pow(L / 14, 1.5), A = [W0[0] + c * 1.4, W0[1] + s * 1.8, W0[2]], M = [W0[0] + c * L * 0.5, W0[1] + s * L * 0.5 + lag * 0.3, W0[2] - 3.4], B = [W0[0] + c * L, W0[1] + s * L * 0.9 + lag, 2.6], hem = along(B, [c, s, 0], 0.6);
      F.tube(A, M, 1.1, 1.5, C.foldD[g], 10); F.tube(M, B, 1.5, 1.2, C.fold[g], 10);
      var mid = v3(M, B, 0.62);
      if (pv) { F.line(pv, hem, C.lace, LACE, 1.7); if (L > 9.5) F.line(pm, mid, C.laceD, LACE, 1.6); }
      if (g === 2) F.dot(along(hem, [c, s, 0], 0.9), C.laceL, LACE, 1.7);      // 波浪邊的尖
      pv = hem; pm = mid; if (i === 0) info.hem = hem;
    }
  }
  // 袖子、蕾絲袖口、蒼白的手
  function arm(F, C, sh, el, ha, pid) {
    F.tube(sh, el, 1.65, 1.35, C.body, pid); var w = v3(el, ha, 0.76); F.tube(el, w, 1.35, 1.7, C.body, pid);
    F.dot(along(w, [0, 1, 0], 1.1), C.lace, LACE, 1.6); F.dot(along(w, [0, -1, 0], 1.1), C.lace, LACE, 1.6); F.dot(w, C.laceL, LACE, 1.7);
    F.ball(ha, [1.35, 1.15, 1], C.skin, HAND);
  }
  /*
   * 頭和面紗。平常：整顆頭罩在面紗下，前緣垂到胸口，兩道淚痕透出來。up（0 ~ 1）：面紗往後上方飄起來，露出來的只有一團陰影、幾綹黑髮和更長的淚痕
   */
  function head(F, C, H, P, info) {
    var ct = Math.cos(P.turn), st = Math.sin(P.turn), i, k = P.k, up = P.up;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    F.ball(at(1.6, 0, -0.6), [4.6, 3.5, 2.8], C.face, 34);
    if (up > 0) {
      F.ball(at(-0.9, 0, 0.3), [3.7, 3.5, 3.1], C.hair, 35);
      for (i = -2; i <= 2; i++) F.tube(at(1, i * 1.4, 2), at(4.4 - Math.abs(i) * 0.7, i * 1.75 + Math.sin(k + i) * 0.4, -0.6), 0.55, 0.25, C.hair, 35);
      // 飄起來的面紗：從頭頂往後一條一條，尾端往上翹
      for (i = -5; i <= 5; i++) {
        var a = Math.PI + i * 0.23, L = 11 + up * 3.4 - Math.abs(i) * 0.7 + Math.sin(k * 1.05 + i * 1.3) * 1.3, c = Math.cos(a), s = Math.sin(a), sw = Math.sin(k * 1.05 + i * 0.6) * 1.3 + P.sw * 0.5;
        var A = at(0.4 + c * 1, s * 2.8, 3), M = at(c * L * 0.5, s * L * 0.62 + sw * 0.5, 4.4 + up * 1.4), B = at(c * L, s * L * 0.9 + sw, 3.4 + up * 2.4);
        F.tube(A, M, 1.0, 0.95, i & 1 ? C.veil : C.veilD, VEIL); F.tube(M, B, 0.95, 0.4, i & 1 ? C.veil : C.veilD, VEIL); F.dot(B, C.lace, LACE, 1.2); F.dot(v3(M, B, 0.55), C.laceD, LACE, 1.3);
      }
      F.line(at(0.6, -3, 2.6), at(0.6, 3, 2.6), C.lace, LACE, 2.2);                                    // 髮箍
    } else {
      F.ball(at(-0.5, 0, 0.6), [4.5, 3.9, 3.6], function (n) { return n[0] * ct + n[1] * st > 0.42 ? C.face : C.veil; }, VEIL);      // 臉的位置是一塊陰影
      for (i = -8; i <= 8; i++) {                                                                       // 垂下來的面紗：前後都蓋到肩膀
        var a1 = i * 0.37, L1 = 6.1 + Math.cos(a1) * 0.7 + (Math.abs(a1) > 1.9 ? 1.8 : 0) + Math.sin(k * 1.05 + i * 1.7) * 0.35, c1 = Math.cos(a1), s1 = Math.sin(a1), B1 = at(c1 * L1, s1 * L1 * 0.98 + P.sw * 0.25, -3.2);
        F.tube(at(c1 * 3.4, s1 * 3.3, 1.2), B1, 1.25, 0.8, Math.abs(i) < 2 ? C.face : (i % 3 ? C.veil : C.veilD), VEIL); if (i & 1) F.dot(along(B1, [c1 * ct - s1 * st, c1 * st + s1 * ct, 0], 0.7), C.laceL, LACE, 2.4);
      }
      F.line(at(1.2, -1.8, 3.6), at(-1.8, -1.4, 3.8), C.seam, VEIL, 0.9);      // 布面上的一道光
      F.line(at(1.6, -3, 2.4), at(1.6, 3, 2.4), C.laceD, LACE, 1.0);                                                                          // 頭頂的蕾絲帶
    }
    // 兩道淚痕：從眼睛的位置往下，越往下越亮，尾端一滴。一長一短，中間隔開
    for (i = -1; i <= 1; i += 2) {
      var n = (i < 0 ? 3 : 4) + (P.t > 1 ? 1 : 0) + (up > 0.8 ? 1 : 0), f0 = up > 0 ? 3 : 2.6, j, dr = (k + (i > 0 ? 2 : 0)) % 6;
      for (j = 0; j < n; j++) F.dot(at(f0 + j, i * (1.7 + j * 0.16), 2 - j * 0.7), j === n - 1 || j === dr ? C.tearL : (j === 0 ? C.tearD : C.tear), TEAR, 4.2 + j * 0.8);
    }
    info.head = at(0, 0, 3); info.mouth = at(6.4, 0, 0);
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i, tier) {
    var P = { t: tier, lean: 0, twist: 0, low: 0, L: [[1.6, -5, 12.6], [5.8, -1.1, 11]], R: [[1.6, 5, 12.6], [5.8, 1.2, 11.4]], open: 0, sw: 0, bl: 0, head: [0.8, 0, 6], turn: 0, k: 0, up: tier === 3 ? 0.35 : 0 }, w, a, sn, cs;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i >= WAIL) {                                       // 無盡悲嘆：雙臂張開、仰頭、面紗整片揚起，裙襬被自己的哭聲吹開
      w = i - WAIL; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a); set({ t: 3, k: w, up: 1, open: 0.62 + cs * 0.3, sw: sn * 1.4, bl: 1 + cs * 0.8, lean: -1.4 - cs * 0.4, head: [-0.2 + cs * 0.3, 0, 6.6], turn: sn * 0.1 });
      P.L = [[1.4, -7.4, 15], [4 + cs * 0.6, -13 - cs * 0.8, 16.4 + sn]]; P.R = [[1.4, 7.4, 15], [4 + cs * 0.6, 13 + cs * 0.8, 16.4 - sn]]; return P;
    }
    if (i < POSE.MOVE) {
      w = i; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a); set({ k: w, sw: sn * 0.9, bl: cs * 0.5, open: 0.04 + cs * 0.04, turn: sn * 0.05 });
      P.L = [[1.6, -5, 12.6 + sn * 0.2], [5.8 + cs * 0.2, -1.1, 11]]; P.R = [[1.6, 5, 12.6 + sn * 0.2], [5.8 + cs * 0.2, 1.2, 11.4]];
    } else if (i < POSE.CHANT) {
      w = i - POSE.MOVE; a = w / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a); set({ k: w, lean: 2.2, sw: sn * 2, bl: 2.2 + cs * 1, turn: -sn * 0.06, up: tier === 3 ? 0.6 : 0 });
      P.L = [[1, -5.6, 12.4], [2.6, -6.4 - cs * 0.3, 9.4]]; P.R = [[1, 5.6, 12.4], [2.6, 6.4 + cs * 0.3, 9.4]];      // 兩手提著裙子
    } else if (i < POSE.CAST) {
      w = i - POSE.CHANT; set({ k: w * 2 + 1, lean: [-0.6, 1.4, 0.6][w], bl: [0.2, 1, 0.5][w], sw: [0.6, -0.5, 0][w], turn: [0.06, -0.05, 0][w] });
      P.R = [[[1.4, 5.4, 13], [4.6, 2.2, 14]], [[4.4, 4.6, 13.4], [10, 1.8, 13.4]], [[3.4, 5, 13], [8, 2.6, 12.4]]][w];
    } else if (i < POSE.KEEN) {
      w = i - POSE.CAST; set({ k: w + 1, lean: [-0.8, 1.8, 1.4, 0.4][w], bl: [-0.4, 1.8, 1.4, 0.6][w], open: [0, 0.2, 0.34, 0.12][w], sw: [0, 0.6, -0.4, 0][w] });
      P.L = [[[3.4, -3.4, 13.4], [5.4, 1.2, 14.4]], [[4.4, -6, 14], [10, -5.6, 14.6]], [[3, -7.4, 14], [8, -11.4, 14.4]], [[2.2, -6, 13], [6, -6, 12]]][w];
      P.R = [[[3.4, 3.4, 13.4], [5.4, -1.2, 14.8]], [[4.4, 6, 14], [10, 5.6, 14.6]], [[3, 7.4, 14], [8, 11.4, 14.4]], [[2.2, 6, 13], [6, 6, 12]]][w];
    } else if (i < POSE.FALL) {                            // 雙手掩面、身體蜷起來，肩膀一下一下抽動
      w = i - POSE.KEEN; var j = [0, 1, 0.3, 0.8][w]; set({ k: w * 2, low: 1.4 + j * 0.8, lean: 1.6 + j * 0.7, open: 0.05 + j * 0.16, sw: [0.3, -0.3, 0.5, -0.5][w], head: [1.6 + j * 0.5, 0, 5.4], up: 0 });
      P.L = [[4.4, -4.4 - j * 0.5, 14], [6.9 + j * 0.6, -1.9, 17.4]]; P.R = [[4.4, 4.4 + j * 0.5, 14], [6.9 + j * 0.6, 1.9, 17.4]];
    } else {
      w = i - POSE.FALL; set({ k: w, up: tier === 3 ? 0.35 : 0 });
      if (w === 0) set({ lean: -2, open: 0.45, bl: -2, turn: -0.25, L: [[0.4, -6.6, 14.6], [4, -10, 16]], R: [[0.4, 6.6, 14.6], [4, 10, 16]] });
      else if (w === 1) set({ low: 5, lean: 1.4, open: 0.9, bl: -1, head: [2, 0.3, 5], turn: 0.2, L: [[3, -6, 11], [7, -5.4, 6]], R: [[3, 6, 11], [7.4, 5, 6]] });
      else set({ low: 7.6, lean: 3.4 + w * 0.8, open: 1.1, bl: -2, head: [4.2, 0.4, 3.2], turn: 0.3 + w * 0.08, up: 0, L: [[5, -5.4, 7], [11, -6.4 - w, 2.4]], R: [[5, 5.4, 7], [11.6, 4.6 + w, 2.4]] });
    }
    return P;
  }

  function draw(E, C, P, info) {
    var low = P.low, T = [P.lean, 0, 14.8 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.5, v[1], Math.max(2, v[2] - low)]; }
    var hip = [P.lean * 0.2 - 0.6, 0, Math.max(3.4, 9 - low * 0.7)];
    skirt(E, C, hip, P, info);
    E.tube(hip, up(0, 0, -1.4), 2.3, 2.8, C.body, 8); E.ball(up(0.2, 0, 0), [2.7, 3.9, 2.3], C.body, 8); for (i = -1; i <= 1; i += 2) E.ball(up(0, i * 3.8, -0.1), [1.9, 1.8, 1.8], C.body, 9);
    for (i = -2; i <= 2; i++) E.dot(up(2.3 - Math.abs(i) * 0.2, i * 1.1, 1.4), i & 1 ? C.laceD : C.lace, LACE, 1.2);                              // 高領下的一排蕾絲
    arm(E, C, up(0.4, -4, -0.3), lift(P.L[0]), lift(P.L[1]), 14); arm(E, C, up(0.4, 4, -0.3), lift(P.R[0]), lift(P.R[1]), 18); info.hand = lift(P.R[1]); info.off = lift(P.L[1]);
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P, info);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };
  // kit 的 put 把不打光的顏色記成 99；這裡要認得出淚痕、蕾絲，所以記下來的還是原本的編號（見 phantom.js）
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, mouth: null, hand: null, off: null, hem: null }, tier = pose >= WAIL ? 3 : (pose / PER) | 0, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      draw(E, C, poseOf(pose >= WAIL ? pose : pose % PER, tier), info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.d[j] - F.d[i] > 2.4) shade[i] = 1; }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; var o1 = (dir * CELL + y) * w + pose * CELL + x, o4 = o1 * 4;
          if (F.d[i] > -1e8) {
            var sk = shade[i] ? 0.62 : 1; data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o1] = 1;
            tag[o1] = TAG[F.p[i] === 99 ? F.t[i] : F.p[i]] || 0;
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1;
          }
        }
        var pt = function (p) { return p ? F.px(p) : null; };
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ head: pt(info.head), mouth: pt(info.mouth), hand: pt(info.hand), off: pt(info.off), hem: pt(info.hem) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢。s = { t 時間（秒）, moving, tier 第幾個樣子（0 ~ 3）, chant 射出咒言之後幾秒, cast 放蝶之後幾秒, keen 正在吟唱, wail 正在哭（無盡悲嘆）, fall 倒下之後幾秒 }
   */
  function pick(s) {
    var t = s.t || 0, b = Math.max(0, Math.min(3, s.tier || 0)) * PER, has = function (v) { return v !== undefined && v !== null && v >= 0; };
    if (has(s.fall)) return b + POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.5 ? 2 : 3)));
    if (s.wail) return WAIL + ((t / 0.13) | 0) % 6;
    if (s.keen) return b + POSE.KEEN + ((t / 0.12) | 0) % 4;
    if (has(s.cast) && s.cast < 0.42) return b + POSE.CAST + (s.cast < 0.06 ? 0 : (s.cast < 0.14 ? 1 : (s.cast < 0.3 ? 2 : 3)));
    if (has(s.chant) && s.chant < 0.26) return b + POSE.CHANT + (s.chant < 0.04 ? 0 : (s.chant < 0.15 ? 1 : 2));
    return b + (s.moving ? POSE.MOVE + ((t / 0.11) | 0) % 6 : POSE.IDLE + ((t / 0.22) | 0) % 6);
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, PER: PER, TIERS: TIERS, WAIL: WAIL };
});
