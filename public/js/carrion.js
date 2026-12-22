/*
 * PIXEL ARENA - 食腐者之王的 64×64 角色圖（俯視；角色資料 look.tall + head: 'veil'）
 *
 * 和其他角色一樣是從正上方往下看的。由低到高：下襬化成的霧 → 長袍四層（下襬、外袍、內袍、肩上的短披，每一層都有自己的皺褶和破邊）→
 * 背後往兩側展開的枯枝（像一頂王冠、也像一對翅膀）→ 兩隻寬袖、細長枯瘦的手指 → 扭曲的黑杖 → 一縷一縷分開的長髮（前面那幾縷把整張臉遮住）→ 骨刺冠。
 * 杖頂的魂火和火裡的人臉、髮絲間透出來的兩點目光是即時畫的（public/js/requiem.js 的 R.over），這裡只給位置。
 *
 * 做法：一格一格算像素。模型的座標 f 往前、r 往右（單位就是像素，玩家的位置是 0, 0 = 格子正中間），8 個方向是同一個模型轉出來的。
 * 布：每一點算出表面朝哪裡（往外傾斜 + 皺褶的起伏），照左上方來的光分成六階；高的東西會在右下方投影子（shadowPass）。
 *
 * 動作（ACTS）：每一個動作是一串關鍵姿勢（KEYS），中間照 smoothstep 補出來。長髮、長袍、枯枝各用自己的時鐘（hp／rp／tp），
 * 站著一圈 24 格裡長髮飄 3 次、長袍 2 次、枯枝 1 次，起點也錯開，所以三樣不會同時擺到底。
 *
 * 8 個方向 × 153 格一次全部算完要一秒多，所以不做整張圖集：要用到哪一格才算那一格（一格 1 ~ 2 毫秒）。
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：
 *   PA.Carrion.frame(look, dir, pose) → { data（64×64 的 RGBA）, solid（1 = 身體；霧和枯枝不算）}
 *   PA.Carrion.anchors(dir, pose)     → { tip 魂火的底, eyes [左眼, 右眼], head, lh 左手, rh 右手 }：在那一格裡的位置 [x, y]
 *   PA.Carrion.poseAt(動作, 秒)       → 第幾格（動作做完了回傳 -1；會重複的動作一直轉）
 * 存起來、貼到 canvas 上在 public/js/sprites.js 的 lazySheet。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Carrion = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 64, AX = 32, AY = 32, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 20, RING = 24;                  // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條抬高多少、身邊的圈畫多大
  var LX = -0.5, LY = -0.62, LZ = 0.6;               // 光從左上來

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smooth(k) { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [clamp(a[0] * k | 0, 0, 255), clamp(a[1] * k | 0, 0, 255), clamp(a[2] * k | 0, 0, 255)]; }
  function mix(a, b, k) { return [lerp(a[0], b[0], k) | 0, lerp(a[1], b[1], k) | 0, lerp(a[2], b[2], k) | 0]; }

  // ================================================================ 動作
  /*
   * 姿勢的欄位（沒寫的 = REST 的值）：
   *   trail 往後拖（移動 = 1）　flare 長袍往四周揚起　twist 長袍扭轉（弧度）　lean 上半身往前幾 px　turn 上半身轉幾度（弧度，正 = 往右）
   *   hair 長髮往外揚起　push 前面的頭髮往後（正）／往前（負）甩　wing 枯枝張開（0 平常、1 全開、負 = 收攏）
   *   rh / lh 右手（握杖）／左手的位置 [f, r]　sa 杖的角度（正 = 往外）　el 杖舉起來幾弧度（從正上方看會變短）　slide 手握在杖的哪裡
   *   la 左手手指朝哪裡（弧度，0 = 正前方、負 = 往左外側）　open 手指張開 0 ~ 1　point 只伸食指　fall 塌落
   */
  var REST = { trail: 0, flare: 0, twist: 0, lean: 0, turn: 0, hair: 0, push: 0, wing: 0, rf: 5.5, rr: 13, sa: -0.1, el: 0, slide: 0, lf: 4.2, lr: -13.2, la: -0.1, open: 0.25, point: 0, fall: 0 };
  /*
   * 每個動作：n 幾格、dur 幾秒、loop 會不會重複、keys [走到哪 0 ~ 1, 那時候的姿勢]。
   * 站、走、舉著杖蓄力是一圈一圈轉的；其他的都是「一下打出去（快）→ 停住（重）→ 慢慢收回來」。
   * 傷害、施放都是伺服器決定的，動作從收到事件的那一刻開始，所以第一格就是打出去的樣子，沒有前搖。
   */
  var ACTS = {
    IDLE: { n: 24, dur: 4.8, loop: true, keys: [[0, {}], [0.5, { lean: 0.35, lf: 4.6, open: 0.4, wing: 0.12 }], [1, {}]] },
    MOVE: { n: 24, dur: 2.0, loop: true, keys: [[0, { trail: 1, lean: 2.2, push: 0.45, wing: -0.35, rf: 4.4, rr: 12.4, sa: -0.08, lf: 0.6, lr: -13.4, la: -0.5, open: 0.3 }], [0.5, { trail: 1, lean: 2.7, push: 0.55, wing: -0.2, rf: 5, rr: 12.2, sa: -0.1, lf: -0.4, lr: -13.8, la: -0.7, open: 0.45 }], [1, { trail: 1, lean: 2.2, push: 0.45, wing: -0.35, rf: 4.4, rr: 12.4, sa: -0.08, lf: 0.6, lr: -13.4, la: -0.5, open: 0.3 }]] },
    // 起步、停下：長袍先留在原地才被拖著走；停下來時整件袍子往前盪過頭再落回去
    START: { n: 5, dur: 0.32, keys: [[0, { trail: 0.15, lean: 1.4, push: 0.2, wing: -0.1 }], [1, { trail: 1, lean: 2.2, push: 0.45, wing: -0.35, rf: 4.4, rr: 12.4, sa: -0.08, lf: 0.6, lr: -13.4, la: -0.5, open: 0.3 }]] },
    STOP: { n: 7, dur: 0.5, keys: [[0, { trail: 0.75, lean: 0.8, push: -0.2, wing: -0.1, rf: 4.8, rr: 12.6, sa: -0.08, lf: 1.6, lr: -13.4, la: -0.4, open: 0.4 }], [0.5, { trail: -0.18, lean: -0.9, push: -0.75, flare: 0.22, wing: 0.25, lf: 3.6, lr: -13.6, la: -0.25, open: 0.5 }], [1, {}]] },
    // 普攻：杖往前刺出去、左手往後張開，頓住，慢慢收回來（最後微微往後拉，連續打的時候剛好接下一下）
    BOLT: { n: 10, dur: 0.66, keys: [[0, { lean: 2.6, turn: -0.16, rf: 6.4, rr: 11, sa: -0.26, slide: 2, lf: -1.5, lr: -14.6, la: -1.2, open: 1, push: 0.9, flare: 0.25, wing: 0.55 }], [0.18, { lean: 2.4, turn: -0.14, rf: 6.1, rr: 11.2, sa: -0.25, slide: 2, lf: -1.4, lr: -15, la: -1.25, open: 1, push: 1, flare: 0.4, wing: 0.7 }], [0.7, { lean: -0.7, turn: 0.1, rf: 3.2, rr: 13.2, sa: 0.02, lf: 3.6, lr: -13.4, la: -0.3, open: 0.5, push: -0.3, flare: 0.1, wing: 0.1 }], [1, {}]] },
    BOLT_MOVE: { n: 10, dur: 0.66, keys: [[0, { trail: 0.8, lean: 3.6, turn: -0.16, rf: 5.4, rr: 11, sa: -0.24, slide: 2, lf: -2.5, lr: -14.4, la: -1.6, open: 1, push: 1, wing: 0.25 }], [0.18, { trail: 0.8, lean: 3.5, turn: -0.14, rf: 5.2, rr: 11.2, sa: -0.23, slide: 2, lf: -2.6, lr: -14.8, la: -1.6, open: 1, push: 1, wing: 0.35 }], [0.7, { trail: 1, lean: 1.6, turn: 0.08, rf: 3.4, rr: 13, sa: 0.02, lf: 0.4, lr: -13.6, la: -0.6, open: 0.5, push: 0.3, wing: -0.1 }], [1, { trail: 1, lean: 2.2, push: 0.45, wing: -0.35, rf: 4.4, rr: 12.4, sa: -0.08, lf: 0.6, lr: -13.4, la: -0.5, open: 0.3 }]] },
    // 蓄力莊嚴儀式：先慢慢把杖舉直、兩手張開（RISE），再舉著、長髮長袍枯枝都往四周揚起來（WIND）
    RISE: { n: 9, dur: 0.95, keys: [[0, { lean: 0.6, flare: 0.1 }], [0.35, { lean: 1.6, rf: 7.5, rr: 11, el: 0.45, lf: 7, lr: -11.6, la: 0.1, open: 0.5, flare: -0.1, wing: -0.15 }], [1, { lean: -0.6, rf: 8.2, rr: 8.4, sa: -0.22, el: 1.02, lf: 6.8, lr: -14.4, la: -0.75, open: 1, flare: 0.85, hair: 0.85, wing: 0.95, push: 0.2 }]] },
    WIND: { n: 12, dur: 1.6, loop: true, keys: [[0, { lean: -0.6, rf: 8.2, rr: 8.4, sa: -0.22, el: 1.02, lf: 6.8, lr: -14.4, la: -0.75, open: 1, flare: 0.85, hair: 0.85, wing: 0.95, push: 0.2 }], [0.5, { lean: -1, rf: 8.8, rr: 8.2, sa: -0.25, el: 1.12, lf: 7.6, lr: -14.8, la: -0.65, open: 0.85, flare: 1, hair: 1, wing: 1.1, push: 0.3 }], [1, { lean: -0.6, rf: 8.2, rr: 8.4, sa: -0.22, el: 1.02, lf: 6.8, lr: -14.4, la: -0.75, open: 1, flare: 0.85, hair: 0.85, wing: 0.95, push: 0.2 }]] },
    // Q 莊嚴儀式放出來：整個人往前一沉，杖往下一頓、左手掌心往下壓住地面，停很久才直起身
    RITE: { n: 12, dur: 0.95, keys: [[0, { lean: 4.2, rf: 5.8, rr: 9.6, sa: -0.3, slide: 3, lf: 12.6, lr: -7.4, la: -0.1, open: 1, flare: 0.7, hair: 0.2, push: -1, wing: 0.5 }], [0.14, { lean: 4.8, rf: 5.6, rr: 9.4, sa: -0.32, slide: 3.4, lf: 13, lr: -7.2, la: -0.1, open: 1, flare: 1.15, hair: 0.3, push: -1.2, wing: 1.15 }], [0.5, { lean: 4.4, rf: 5.6, rr: 9.8, sa: -0.3, slide: 3, lf: 12.4, lr: -7.8, la: -0.1, open: 0.8, flare: 0.3, push: -0.9, wing: 0.7 }], [1, {}]] },
    // E 枯朽腐敗：上半身從右往左擰，左手張開畫一個大弧把風捲起來，長袍跟著扭，慢半拍才轉回來
    BLIGHT: { n: 12, dur: 0.95, keys: [[0, { lean: 1.6, turn: 0.42, lf: 12.8, lr: 1.5, la: 0.7, open: 1, rf: 1.5, rr: 13, sa: 0.3, twist: 0.1, push: 0.3, wing: 0.2 }], [0.16, { lean: 1.8, turn: 0.05, lf: 14.6, lr: -7, la: -0.1, open: 1, rf: 0.5, rr: 13.2, sa: 0.42, twist: 0.65, flare: 0.4, wing: 0.6, hair: 0.3 }], [0.36, { lean: 0.6, turn: -0.42, lf: 7.6, lr: -16.2, la: -0.9, open: 1, rf: 3, rr: 13.8, sa: 0.3, twist: 1.05, flare: 0.7, wing: 0.95, hair: 0.6 }], [0.62, { lean: 0, turn: -0.4, lf: 2.4, lr: -16.6, la: -1.3, open: 0.9, rf: 4.8, rr: 13.4, sa: 0.12, twist: 0.45, flare: 0.35, wing: 0.6, hair: 0.3 }], [1, {}]] },
    // C 即死年：杖直直舉起，左手只伸一根食指指過去（宣判），枯枝全開，停住，慢慢放下
    DOOM: { n: 14, dur: 1.15, keys: [[0, { lean: 0.6, rf: 6.4, rr: 12.4, sa: -0.05, el: 0.9, lf: 11, lr: -5.5, la: 0.1, open: 0.4, point: 1, flare: 0.3, wing: 0.7, hair: 0.4, push: 0.4 }], [0.12, { lean: 2, turn: 0.18, rf: 5.4, rr: 13, sa: 0, el: 1.15, lf: 15.4, lr: -4.4, la: 0.12, open: 0.3, point: 1, flare: 0.8, wing: 1.2, hair: 0.8, push: 0.2 }], [0.58, { lean: 2.3, turn: 0.2, rf: 5.2, rr: 13.2, sa: 0, el: 1.1, lf: 15.8, lr: -4.2, la: 0.12, open: 0.3, point: 1, flare: 0.5, wing: 1.1, hair: 0.45, push: -0.2 }], [1, {}]] },
    // 死亡：身體一僵、枯枝折斷往內縮，杖脫手倒下，長袍由上往下塌掉往四周攤開，最後只剩一攤空袍子和散開的長髮
    FALL: { n: 14, dur: 1.2, keys: [[0, { lean: -1.4, flare: 0.5, hair: 0.7, wing: 0.9, open: 1, lf: 5, lr: -15, la: -1, fall: 0.04 }], [0.25, { lean: -0.6, flare: 0.3, hair: 0.5, wing: -0.3, open: 0.6, lf: 5.6, lr: -14.4, la: -0.5, fall: 0.3 }], [0.62, { lean: 1.2, flare: 0.1, hair: 0.2, wing: -0.6, lf: 6.6, lr: -14.6, fall: 0.78 }], [1, { lean: 1.6, wing: -0.8, lf: 7, lr: -15, fall: 1 }]] }
  };
  var POSE = {}, LIST = [], POSES = 0, KEYS = Object.keys(REST);
  Object.keys(ACTS).forEach(function (name) { var a = ACTS[name], i; a.at = POSE[name] = POSES; for (i = 0; i < a.n; i++) LIST.push([name, i]); POSES += a.n; });
  POSE.HEAP = POSE.FALL + ACTS.FALL.n - 1;           // 塌落的最後一格：一攤空袍子（屍體用）
  POSE.DOWN = POSE.FALL + 4;                         // 塌到一半（被人壓在地上用）

  // 這一格的姿勢：關鍵姿勢之間補出來，加上三個各走各的時鐘
  function poseOf(pose) {
    var it = LIST[pose], a = ACTS[it[0]], k = a.loop ? it[1] / a.n : (a.n > 1 ? it[1] / (a.n - 1) : 0), ks = a.keys, i = 0, P = {}, A, B, q, j, t;
    while (i < ks.length - 2 && k > ks[i + 1][0]) i++;
    A = ks[i]; B = ks[i + 1]; q = smooth((k - A[0]) / (B[0] - A[0] || 1));
    for (j = 0; j < KEYS.length; j++) { t = KEYS[j]; P[t] = lerp(A[1][t] === undefined ? REST[t] : A[1][t], B[1][t] === undefined ? REST[t] : B[1][t], q); }
    // 長髮、長袍、枯枝的時鐘（弧度）。會重複的動作裡走整數圈才接得起來
    var turns = it[0] === 'IDLE' ? [3, 2, 1] : (it[0] === 'MOVE' ? [3, 2, 1] : (it[0] === 'WIND' ? [2, 1, 1] : [0.8, 0.5, 0.3]));
    P.hp = k * turns[0] * TAU; P.rp = k * turns[1] * TAU + 1.9; P.tp = k * turns[2] * TAU + 4.1;
    P.act = it[0]; P.k = k;
    return P;
  }
  function poseAt(name, t) {
    var a = ACTS[name]; if (!a || t < 0) return -1;
    var i = Math.floor(t / a.dur * a.n + 1e-6);
    return a.loop ? a.at + i % a.n : (i >= a.n ? -1 : a.at + i);
  }

  // ================================================================ 一格的畫布
  // h = 高度（決定誰蓋住誰、投不投影子）；kind 0 空的、1 薄的東西（霧、枯枝：不描邊、不算身體）、2 布（不描邊，化進霧裡）、3 要描外框的（手、杖、頭髮、冠）
  function Frame(dir) {
    var th = dir * Math.PI / 4;
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.rgb = new Uint8Array(N * 3); this.a = new Uint8Array(N); this.h = new Float32Array(N); this.kind = new Uint8Array(N);
  }
  Frame.prototype.set = function (i, c, h, kind, alpha) {
    this.rgb[i * 3] = c[0]; this.rgb[i * 3 + 1] = c[1]; this.rgb[i * 3 + 2] = c[2]; this.a[i] = alpha === undefined ? 255 : alpha; this.h[i] = h; this.kind[i] = kind;
  };
  // 疊上去一層半透明的顏色（畫在布上面的薄東西）
  Frame.prototype.tint = function (i, c, k) { for (var j = 0; j < 3; j++) this.rgb[i * 3 + j] = lerp(this.rgb[i * 3 + j], c[j], k); };
  Frame.prototype.px = function (f, r) { return [AX + f * this.cs - r * this.sn, AY + f * this.sn + r * this.cs]; };
  Frame.prototype.at = function (p) { return [Math.floor(AX + p[0] * this.cs - p[1] * this.sn), Math.floor(AY + p[0] * this.sn + p[1] * this.cs)]; };

  // 一條 1 px 的細線：pts = [[f, r], …]；col(k)、alpha(k)：k 0 ~ 1 = 從頭到尾。fat(k) = true 的地方加粗成 2 px
  Frame.prototype.thread = function (pts, col, h, kind, alpha, fat) {
    var total = pts.length - 1, s, i, A, B, n, x, y, k, c, a, o;
    for (s = 0; s < total; s++) {
      A = this.px(pts[s][0], pts[s][1]); B = this.px(pts[s + 1][0], pts[s + 1][1]); n = Math.max(1, Math.ceil(Math.max(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1]))));
      for (i = 0; i <= n; i++) {
        x = Math.floor(lerp(A[0], B[0], i / n)); y = Math.floor(lerp(A[1], B[1], i / n)); k = (s + i / n) / total;
        c = typeof col === 'function' ? col(k) : col; if (!c) continue;
        a = alpha ? alpha(k) : 255;
        for (o = 0; o < (fat && fat(k) ? 2 : 1); o++) {
          var X = o ? (Math.abs(B[1] - A[1]) > Math.abs(B[0] - A[0]) ? x + 1 : x) : x, Y = o && X === x ? y + 1 : y;
          if (X < 0 || Y < 0 || X >= CELL || Y >= CELL) continue;
          var j = Y * CELL + X; if (this.h[j] > h) continue;
          if (a < 255 && this.a[j] === 255) this.tint(j, c, a / 255); else this.set(j, c, h, kind, a);
        }
      }
    }
  };
  // 一條有粗細的帶子：pts 折線、wid(k) 半寬、col(k, u, lit, d)：u -1 ~ 1 = 橫著走到哪、lit = 這一邊對著光多少（-1 ~ 1）
  Frame.prototype.strip = function (pts, wid, col, h, kind) {
    var i, m = pts.length, total = m - 1, X = [], Y = [], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, W = 0, x, y, j;
    for (i = 0; i < m; i++) { var q = this.px(pts[i][0], pts[i][1]); X.push(q[0]); Y.push(q[1]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (i = 0; i <= 12; i++) W = Math.max(W, wid(i / 12)); W += 1;
    x0 = Math.max(0, Math.floor(x0 - W)); y0 = Math.max(0, Math.floor(y0 - W)); x1 = Math.min(CELL - 1, Math.ceil(x1 + W)); y1 = Math.min(CELL - 1, Math.ceil(y1 + W));
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var idx = y * CELL + x; if (this.h[idx] > h) continue;
      var best = 1e9, bk = 0, bx = 0, by = 0, sd = 1, px = x + 0.5, py = y + 0.5;
      for (j = 0; j < total; j++) {
        var dx = X[j + 1] - X[j], dy = Y[j + 1] - Y[j], L = dx * dx + dy * dy || 1e-6, t = ((px - X[j]) * dx + (py - Y[j]) * dy) / L; t = t < 0 ? 0 : (t > 1 ? 1 : t);
        var qx = px - X[j] - dx * t, qy = py - Y[j] - dy * t, d = qx * qx + qy * qy;
        if (d < best) { best = d; bk = (j + t) / total; bx = qx; by = qy; sd = dx * qy - dy * qx < 0 ? -1 : 1; }
      }
      best = Math.sqrt(best); var w = wid(bk);
      if (best > w) continue;
      var c = col(bk, sd * best / Math.max(0.7, w), best > 0.01 ? (bx * LX + by * LY) / best / 0.8 * Math.min(1, best / Math.max(0.7, w)) : 0, best);
      if (c) this.set(idx, c, h, kind);
    }
  };
  // 圓片：fn(df, dr, d) 回傳顏色或 null
  Frame.prototype.disc = function (cf, cr, R, h, kind, fn) {
    var c = this.px(cf, cr), x0 = Math.max(0, Math.floor(c[0] - R)), x1 = Math.min(CELL - 1, Math.ceil(c[0] + R)), y0 = Math.max(0, Math.floor(c[1] - R)), y1 = Math.min(CELL - 1, Math.ceil(c[1] + R)), x, y;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var dx = x + 0.5 - c[0], dy = y + 0.5 - c[1], d = Math.sqrt(dx * dx + dy * dy); if (d > R || this.h[y * CELL + x] > h) continue;
      var o = fn(dx * this.cs + dy * this.sn, -dx * this.sn + dy * this.cs, d, dx, dy); if (o) this.set(y * CELL + x, o, h, kind);
    }
  };

  /*
   * 一層布。o：h 高度、cf cr 中心、rf rb rs 前／後／側的半徑、n 破布條幾條、dep 破得多深、seed、folds 皺褶幾道、amp 皺褶多深、
   * pal 六階（暗 → 亮）、ph 時鐘、sway 邊緣擺動幾 px、rot 整層轉多少、twist 皺褶往旁邊擰多少、crum 塌下去的亂皺
   */
  Frame.prototype.cloth = function (o) {
    var far = Math.max(o.rf, o.rb, o.rs) + o.sway * 1.6 + 2.6 * (o.crum || 0) + 1, c = this.px(o.cf, o.cr), x0 = Math.max(0, Math.floor(c[0] - far)), x1 = Math.min(CELL - 1, Math.ceil(c[0] + far)), y0 = Math.max(0, Math.floor(c[1] - far)), y1 = Math.min(CELL - 1, Math.ceil(c[1] + far)), x, y;
    var cs = this.cs, sn = this.sn, f1 = o.folds, f2 = Math.round(o.folds * 1.62), tip = [], len = [], i;
    for (i = 0; i < o.n; i++) { tip.push(0.28 + 0.44 * hash(i, o.seed + 7)); len.push((0.45 + 1.1 * o.crum) * hash(i, o.seed) + 0.1 * Math.sin(o.ph + i * 1.7)); }
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var idx = y * CELL + x, dx = x + 0.5 - c[0], dy = y + 0.5 - c[1], d = Math.sqrt(dx * dx + dy * dy); if (d > far || d < 0.01) continue;
      if (this.h[idx] > o.h) continue;
      var df = dx * cs + dy * sn, dr = -dx * sn + dy * cs, p0 = Math.atan2(dr, df), cp = Math.cos(p0), sp = Math.sin(p0), ra = cp > 0 ? o.rf : o.rb, R = 1 / Math.sqrt(cp * cp / (ra * ra) + sp * sp / (o.rs * o.rs));
      var pt = p0 - o.rot - o.twist * (d / R) * 1.5;
      // 破邊：一圈分成 n 條布條，每一條長短、尖端的位置都不一樣
      var u = ((pt / TAU) % 1 + 1) % 1 * o.n, si = Math.floor(u) % o.n, s = u - Math.floor(u), e = s < tip[si] ? (tip[si] - s) / tip[si] : (s - tip[si]) / (1 - tip[si]);
      var edge = R * (1 - o.dep * (len[si] + 0.8 * e * e)) + o.sway * (Math.sin(2 * p0 + o.ph) + 0.6 * Math.sin(3 * p0 - 2 * o.ph + o.seed)) + o.crum * (1.5 * Math.sin(2 * p0 + 1) + 1.1 * Math.sin(5 * p0 + o.seed));
      if (d > edge) continue;
      var k = d / edge, g = k < 0.2 ? 0 : Math.min(1, (k - 0.2) / 0.55), w1 = f1 * pt + o.seed + 0.45 * Math.sin(o.ph + d * 0.22), w2 = f2 * pt + o.seed * 2.3 - 0.4 * Math.sin(o.ph * 1 + d * 0.2);
      var z = 0.8 * Math.sin(w1) + 0.2 * Math.sin(w2), st = o.amp * g * (0.8 * f1 * Math.cos(w1) + 0.2 * f2 * Math.cos(w2)) / d;      // 皺褶的起伏、往旁邊的斜率
      var sr = 0.3 + 0.62 * k * k - 0.25 * g * z * 0.6;
      if (o.crum) { var q1 = Math.sin(x * 0.9 + y * 0.55 + o.seed) + Math.sin(x * 0.45 - y * 0.95 + o.seed * 3), q2 = Math.cos(x * 0.6 + y * 0.8 + o.seed * 2); st += o.crum * 0.5 * q1; sr = lerp(sr, 0.35 + 0.5 * q2, o.crum * 0.7); }
      var ux = dx / d, uy = dy / d, nx = sr * ux - st * -uy, ny = sr * uy - st * ux, lit = (nx * LX + ny * LY + LZ) / Math.sqrt(nx * nx + ny * ny + 1);
      lit += 0.1 * g * (z - 0.3);                      // 皺褶的谷底暗、脊線亮
      var rim = edge - d;
      if (rim < 1) lit += 0.26; else if (rim < 2) lit -= 0.1;                       // 布邊一道薄薄的亮線，裡面壓一道暗的，層次才分得出來
      lit = (lit - 0.08) / 0.92;
      var t = lit < 0.2 ? 0 : (lit < 0.38 ? 1 : (lit < 0.55 ? 2 : (lit < 0.72 ? 3 : (lit < 0.88 ? 4 : 5))));
      if (o.fray && rim < 1.6 && hash(x * 7 + 3, y * 13 + o.seed) < 0.3) { this.set(idx, o.fray, o.h, 2, 190); continue; }      // 下襬最外面零零落落化成霧
      this.set(idx, o.pal[t], o.h, 2);
    }
  };

  // ================================================================ 整個人
  var R_HEM = 17;                                    // 下襬的半徑（量體型用）
  // 位置：手、杖、頭、眼睛（draw 和 anchors 共用，特效才會跟圖對得起來）
  function rig(P) {
    var c = Math.cos(P.turn), s = Math.sin(P.turn), fa = P.fall;
    function U(f, r) { return [f * c - r * s + P.lean, f * s + r * c]; }      // 上半身：轉身、往前傾
    var g = { U: U }, drop = smooth((fa - 0.05) / 0.6), co = Math.cos(P.el), breathe = 0.35 * Math.sin(P.rp * 1 - 0.8);
    g.rh = U(P.rf + breathe - 3 * drop, P.rr - 0.8 + 0.6 * drop); g.lh = U(P.lf - breathe, P.lr);
    var sa = P.sa + P.turn * 0.6 + 0.62 * drop, sc = Math.cos(sa), ss = Math.sin(sa), of = -5 * drop, or = 1.2 * drop;
    g.sa = sa; g.back = (13.5 + P.slide) * lerp(co, 1, drop); g.front = (9.3 - P.slide * 0.3) * lerp(co, 1, drop);
    g.S = function (d, o) { return [g.rh[0] + sc * d - ss * o + of, g.rh[1] + ss * d + sc * o + or]; };
    g.prong = lerp(0.9, 0.58, Math.sin(P.el) * (1 - drop));                      // 舉直的時候杖頂的爪子也縮短
    g.tip = g.S(g.front + 5.2 * g.prong, 0);
    g.hd = U(2.2, 0); g.ha = P.turn * 0.8;                                     // 頭
    var ec = Math.cos(g.ha), es = Math.sin(g.ha), ef = 7.4 - 0.9 * Math.max(0, P.push);
    g.E = function (f, r) { return [g.hd[0] + f * ec - r * es, g.hd[1] + f * es + r * ec]; };
    g.eyes = [g.E(ef, -2.3), g.E(ef, 2.3)];
    return g;
  }

  function draw(F, P, C) {
    var g = rig(P), U = g.U, fa = P.fall, tr = P.trail, fl = P.flare, i, j, k, s, q, a, pts, live = 1 - fa;
    var spread = 1 + 0.17 * fl + 0.16 * fa, tw = P.twist;

    // ---- 霧：下襬外面一縷一縷往外飄的灰綠（移動時往後拖）
    var mc = -1.8 - 5.2 * tr, mb = 18.6 + 2.6 * fl - 1.4 * tr + 3 * fa, far = mb + 11 + 4 * tr, m0 = F.px(mc, 0), x, y;
    for (y = Math.max(0, Math.floor(m0[1] - far)); y < Math.min(CELL, m0[1] + far); y++) for (x = Math.max(0, Math.floor(m0[0] - far)); x < Math.min(CELL, m0[0] + far); x++) {
      var dx = x + 0.5 - m0[0], dy = y + 0.5 - m0[1], df = dx * F.cs + dy * F.sn, dr = (-dx * F.sn + dy * F.cs) * (1 + 0.14 * tr), d = Math.sqrt(df * df + dr * dr); if (d < 11 || d > far) continue;
      var ph = Math.atan2(dr, df) - tw * 0.5, back = -Math.cos(ph), ed = mb + (back > 0 ? back * back * back * (4.5 + 4 * tr) : back * 2) + 1.9 * Math.sin(ph * 3 + P.rp) + 1.5 * Math.sin(ph * 7 - P.rp * 2 + 1.3) + 1.3 * Math.sin(ph * 13 + P.rp + 4);
      if (d > ed) continue;
      var mk = (ed - d) / 7.5, w = Math.sin(ph * 9 + d * 0.62 - P.rp * 2) + Math.sin(ph * 5 - d * 0.5 + P.rp) + 0.5 * Math.sin(ph * 17 + d * 0.3);
      var c = null, al = 0;
      if (mk < 0.3) { if (w > 0.95) { c = C.mist[2]; al = 62; } }
      else if (mk < 0.62) { if (w > 0.25) { c = C.mist[1]; al = 92; } else if (w > -0.7) { c = C.mist[2]; al = 58; } }
      else { c = w > 1.25 ? C.mist[0] : (w > -0.3 ? C.mist[1] : C.mist[2]); al = 132; }
      s = Math.min(x, y, CELL - 1 - x, CELL - 1 - y); if (s < 5) al = al * s / 5 | 0;                  // 快到格子邊就淡掉，看不出被切
      if (c && al > 6) F.set(y * CELL + x, c, 0.5, 1, al);
    }

    // ---- 枯枝：從背後兩側長出來，一根一根往外、往後彎，中途分岔，合起來像一頂王冠、也像一對翅膀
    if (fa < 0.8) for (s = -1; s <= 1; s += 2) for (i = 0; i < TW.length; i++) branch(F, P, C, U, s, i);

    // ---- 長袍：下襬（最寬，往後拖得最長）、外袍；肩上的短披在後面
    F.cloth({ h: 2, cf: -1.2 - 1.6 * tr, cr: 0, rf: 13.6 * spread - 1.6 * tr, rb: (20.5 + 3.2 * tr) * spread, rs: (R_HEM - 1.8 * tr) * spread, n: 15, dep: 0.23, seed: 3, folds: 8, amp: 1.15, pal: C.hem, ph: P.rp, sway: 0.6 + 0.45 * tr + 0.2 * fl, rot: tw * 0.35, twist: tw, crum: fa * 0.8, fray: C.mist[2] });
    F.cloth({ h: 5, cf: -0.6 - 0.8 * tr + P.lean * 0.2, cr: 0, rf: 10 * spread - 0.6 * tr, rb: (14.6 + 2.2 * tr) * spread, rs: (12.2 - 0.8 * tr) * spread, n: 11, dep: 0.13, seed: 11, folds: 6, amp: 1.2, pal: C.robe, ph: P.rp + 1.1, sway: 0.45 + 0.2 * tr, rot: tw * 0.7, twist: tw * 0.7, crum: fa * 0.9 });

    // ---- 兩條破飄帶：從肩膀往後斜斜垂下去，尾端化成灰綠
    for (s = -1; s <= 1; s += 2) {
      pts = [];
      for (j = 0; j <= 7; j++) { q = j / 7; pts.push([P.lean * 0.7 * (1 - q) - 2 - q * (15.5 + 4.5 * tr) * (1 - 0.25 * fa) + 2 * fl * q, s * (7.4 + q * 4.6 * (1 - 1.1 * tr) + 2.6 * fl * q) + Math.sin(P.rp + s * 0.8 - q * 3.4) * 2 * q * (0.8 + 0.5 * tr) - tw * 8 * q]); }
      F.strip(pts, function (kk) { return 1.35 * (1 - 0.45 * kk) + 0.2 * Math.sin(kk * 17 + s); }, function (kk, u, l) { return kk > 0.9 ? C.mist[1] : (l > 0.3 ? C.cape[4] : (l > -0.3 ? C.cape[2] : C.cape[0])); }, 7.4, 2);
    }

    // ---- 兩隻寬袖和手（畫在短披下面，看起來是從披肩裡伸出來的）
    for (s = -1; s <= 1; s += 2) sleeve(F, P, C, g, s);

    // ---- 肩上的短披：最窄的一層（又高又瘦）、兩邊肩頭的骨扣
    var cq = 1 - 0.25 * fa, mc2 = U(-0.8, 0);
    F.cloth({ h: 9, cf: mc2[0], cr: mc2[1], rf: 7.2 * cq, rb: 8.4 * cq, rs: (9.6 + 0.7 * fl) * cq, n: 9, dep: 0.16, seed: 23, folds: 6, amp: 0.7, pal: C.cape, ph: P.rp + 2.6, sway: 0.22, rot: P.turn, twist: tw * 0.3, crum: fa * 0.7 });
    if (fa < 0.6) for (s = -1; s <= 1; s += 2) { q = U(1.4, s * 7); F.disc(q[0], q[1], 1.6, 9.5, 2, function (f, r, dd) { return dd < 0.8 ? C.bone[2] : (dd < 1.5 ? (f * LX * F.cs > 0.2 ? C.bone[0] : C.bone[1]) : null); }); }

    // ---- 杖（握在右手）
    staff(F, P, C, g);
    if (fa < 0.5) gripHand(F, P, C, g);
    if (fa < 0.62) openHand(F, P, C, g);

    hair(F, P, C, g);
  }

  // 一根枯枝。i 0 最前面（往兩側平伸）→ 4 最後面（往正後方）：[往哪裡長, 多長, 往前勾多少]
  var TW = [[1.42, 22.5, 0.4], [1.78, 25.6, 0.42], [2.14, 26.6, 0.32], [2.5, 24.6, 0.18], [2.86, 20.8, 0.05]];
  function branch(F, P, C, U, s, i) {
    var T = TW[i], fa = P.fall, open = P.wing, n = 9, j, q, px, py, a, L = T[1] * (1 + 0.02 * open) * (1 - fa * 1.05), kf = [], pts = [];
    var lag = P.tp - i * 0.7 + (s > 0 ? 0.5 : 0), a0 = T[0] - 0.3 * open * (1 - i / 6) + s * 0.24 * P.twist + 0.42 * P.trail * (1 - i / 5) + 0.06 * Math.sin(lag);
    var o = U(-2 - i * 0.7, s * (5 - i * 0.7)); px = o[0]; py = o[1];
    for (j = 0; j <= n; j++) {
      q = j / n;
      // 先往外伸，再慢慢往前勾回來（像鹿角），末端的擺動比根部慢半拍；中間有折過的節
      a = a0 - T[2] * q * q * 1.7 * (1 - 0.6 * P.trail) + 0.17 * q * Math.sin(lag - q * 1.6) + (hash(i * 13 + j, 5) - 0.5) * 0.42 * (j > 0 ? 1 : 0) + (fa > 0.1 ? (hash(i + j * 3, 9) - 0.5) * 3 * fa : 0);
      pts.push([px, py]); kf.push([px, py, a]);
      px += Math.cos(a) * L / n; py += s * Math.sin(a) * L / n;
    }
    var fade = 1 - clamp((fa - 0.35) / 0.4, 0, 1);
    // 分岔：左右交錯，三根；最裡面那根大的再長一小根
    for (j = 5; j <= 8; j++) {
      if (j === 8 && i !== 1 && i !== 2) continue;
      var K = kf[j], sd = (j + i) & 1 ? 1 : -1, bl = [0, 0, 0, 0, 0, 8, 6.2, 4.8, 3.4][j] * (0.8 + 0.4 * hash(i, j)) * (1 - fa) * L / 27, ba = K[2] + sd * (0.66 + 0.1 * Math.sin(lag + j)), m = [K[0] + Math.cos(ba) * bl * 0.5, K[1] + s * Math.sin(ba) * bl * 0.5], e = [m[0] + Math.cos(ba - sd * 0.45) * bl * 0.55, m[1] + s * Math.sin(ba - sd * 0.45) * bl * 0.55];
      F.thread([[K[0], K[1]], m, e], function (k) { return k < 0.45 ? C.twig[1] : (k < 0.85 ? C.twig[2] : C.twig[3]); }, 1.4, 1, function (k) { return (k > 0.75 ? 165 : 235) * fade; });
    }
    F.thread(pts, function (k) { return k < 0.62 ? C.twig[0] : (k < 0.76 ? C.twig[1] : (k < 0.92 ? C.twig[2] : C.twig[3])); }, 1.6, 1, function (k) { return (k > 0.93 ? 180 : 255) * fade; }, function (k) { return k < 0.66; });
  }

  // 袖子：從肩膀到手腕越來越寬，袖口破破爛爛、裡面是黑的
  function sleeve(F, P, C, g, s) {
    var U = g.U, sh = U(0, s * 7), fa = P.fall, hd = s > 0 ? (fa > 0.3 ? U(P.rf + 1, P.rr + 1.5) : g.rh) : g.lh, wf = lerp(hd[0], sh[0], 0.12), wr = lerp(hd[1], sh[1], 0.12), sag = 1.4 + 0.5 * Math.sin(P.rp + s);
    var mid = [lerp(sh[0], wf, 0.55) - sag, lerp(sh[1], wr, 0.55) + s * 0.8], end = [wf, wr], dx = wf - mid[0], dy = wr - mid[1], L = Math.sqrt(dx * dx + dy * dy) || 1; dx /= L; dy /= L;
    // 垂下來的破袖口：三條，往身體後面拖
    for (var i = -1; i <= 1; i++) {
      var bf = wf - dy * i * 2.2 - dx * 1.2, br = wr + dx * i * 2.2 - dy * 1.2, ln = 5 + 2.2 * hash(i + 2, s + 4) + 2 * P.trail;
      F.strip([[bf, br], [bf - ln * 0.5, br + s * 0.8 + 0.6 * Math.sin(P.rp + i)], [bf - ln, br + s * (0.6 - 1.4 * P.trail) + 1.1 * Math.sin(P.rp + i - 1)]], function (k) { return 1.25 * (1 - 0.6 * k); }, function (k, u, l) { return k > 0.85 ? C.mist[2] : (l > 0.2 ? C.robe[3] : C.robe[1]); }, 7.6, 2);
    }
    F.strip([sh, mid, end], function (k) { return (2.2 + 1.5 * k) * (1 - 0.25 * fa) + (k > 0.8 ? 0.3 * Math.sin(k * 60) : 0); }, function (k, u, l) {
      if (k > 0.93) return u > -0.72 && u < 0.72 && fa < 0.5 ? C.void : C.cape[4];                  // 袖口的邊、裡面的黑
      if (k > 0.86) return C.cape[l > 0 ? 4 : 2];
      var fd = Math.sin(k * 15 + u * 2.2);                                                           // 袖子上一圈一圈的橫褶
      return C.cape[l > 0.45 ? (fd > 0.2 ? 4 : 3) : (l > -0.2 ? (fd > 0.4 ? 3 : 2) : (fd > 0.6 ? 1 : 0))];
    }, 8, 2);
  }

  // 張開的左手：手掌、四根又細又長的手指（有指節）和拇指。open 張開多少、point 只伸食指
  function openHand(F, P, C, g) {
    var h = g.lh, a = P.la + P.turn, o = P.open, pt = P.point, sh = 1 - 0.8 * clamp((P.fall - 0.3) / 0.3, 0, 1), i, c0 = Math.cos(a), s0 = Math.sin(a);
    F.strip([[h[0] - c0 * 1.6, h[1] - s0 * 1.6], [h[0] + c0 * 0.8, h[1] + s0 * 0.8]], function () { return 1.3 * sh; }, function (k, u, l) { return l > 0.1 ? C.bone[2] : C.bone[3]; }, 11, 3);
    for (i = 0; i < 4; i++) {                          // i 0 食指（靠身體內側）→ 3 小指
      var off = (1.5 - i) * 1.05, fan = (1.5 - i) * (0.2 + 0.24 * o), len = ([6, 6.8, 6.2, 5][i]) * (0.72 + 0.34 * o) * sh, curl = (1 - o) * 0.5;
      if (pt > 0.5) { if (i === 0) { len = 9 * sh; fan = 0.02; curl = 0; } else { len = 2.3 * sh; fan *= 0.5; } }
      var b = [h[0] + c0 * 1.4 - s0 * off, h[1] + s0 * 1.4 + c0 * off], a1 = a + fan, a2 = a1 + curl * (i < 2 ? 0.7 : 0.4), m = [b[0] + Math.cos(a1) * len * 0.52, b[1] + Math.sin(a1) * len * 0.52];
      F.thread([b, m, [m[0] + Math.cos(a2) * len * 0.52, m[1] + Math.sin(a2) * len * 0.52]], function (k) { return k < 0.2 ? C.bone[2] : (k > 0.45 && k < 0.58 ? C.bone[2] : (k > 0.85 ? C.bone[0] : C.bone[1])); }, 11, 3);
    }
    if (pt < 0.5) { var ta = a + 1 + 0.35 * o; F.thread([[h[0] - s0 * 1.4, h[1] + c0 * 1.4], [h[0] - s0 * 1.4 + Math.cos(ta) * 3.8 * sh, h[1] + c0 * 1.4 + Math.sin(ta) * 3.8 * sh]], function (k) { return k > 0.7 ? C.bone[0] : C.bone[2]; }, 11, 3); }
  }
  // 握杖的右手：四根手指一節一節扣在杖上
  function gripHand(F, P, C, g) {
    F.strip([g.S(-2.4, 0.9), g.S(2.2, 0.9)], function () { return 1.5; }, function (k, u, l) { return l > 0 ? C.bone[1] : C.bone[2]; }, 12, 3);
    for (var i = 0; i < 4; i++) { var d = -2.1 + i * 1.4; F.thread([g.S(d, 1.6), g.S(d + 0.3, -0.2), g.S(d + 0.1, -2)], function (k) { return k > 0.75 ? C.bone[0] : (i & 1 ? C.bone[1] : C.bone[2]); }, 12.5, 3); }
  }

  // 黑杖：兩股擰在一起的枯木（斜的木紋、樹瘤、短刺），頂端三根爪子一樣的枝圍著魂火
  function staff(F, P, C, g) {
    var S = g.S, len = g.front + g.back, pts = [], j, q, d, s, pr = g.prong, short = len < 18;
    for (j = 0; j <= 12; j++) { q = j / 12; d = lerp(-g.back, g.front, q); pts.push(S(d, (Math.sin(q * 11.5 + 0.6) * 0.95 + Math.sin(q * 23) * 0.3) * (0.4 + 0.6 * (1 - Math.abs(q - 0.55))))); }
    // 杖身上的短刺和斷枝
    [[0.14, 1, 2.6], [0.8, 1, 2.8], [0.9, -1, 2.6]].forEach(function (t) { var a = S(lerp(-g.back, g.front, t[0]), t[1] * 1.1), b = S(lerp(-g.back, g.front, t[0]) + 1.7, t[1] * (1.1 + t[2])); F.thread([a, b], function (k) { return k > 0.6 ? C.wood[4] : C.wood[2]; }, 10, 3); });
    F.strip(pts, function (k) { return 1.45 + 0.35 * Math.max(0, Math.sin(k * 19 + 0.8)) - 0.45 * Math.max(0, 0.25 - k) * 4 * 0.9; }, function (k, u, l) {
      var gr = Math.sin(k * (short ? 20 : 34) + u * 2.6);                                            // 斜斜繞上去的木紋
      if (gr < -0.72) return C.wood[1];
      return gr > 0.6 && l > -0.2 ? C.wood[4] : (l > 0.2 ? C.wood[3] : C.wood[2]);
    }, 10, 3);
    var f = g.front;
    F.strip([S(f - 1.8, 0), S(f + 1, 0)], function () { return 2.1; }, function (k, u, l) { return Math.sin(k * 9 + u * 3) > 0.6 ? C.wood[4] : (l > 0 ? C.wood[3] : C.wood[2]); }, 10.2, 3);       // 杖頂的樹瘤
    for (s = -1; s <= 1; s += 2) {
      F.strip([S(f - 0.4, s * 0.8), S(f + 1.2 * pr, s * 3.4), S(f + 4.4 * pr, s * 4.9), S(f + 7.8 * pr, s * 4.4), S(f + 10.4 * pr, s * 2.3)], function (k) { return 1.25 - 0.75 * k; }, function (k, u, l) { return k > 0.86 ? C.wood[4] : (Math.sin(k * 20 + u * 2) < -0.7 ? C.wood[1] : (l > 0 ? C.wood[3] : C.wood[2])); }, 10.4, 3);
      F.thread([S(f + 1.6 * pr, s * 3.8), S(f + 1.2 * pr, s * 6.4), S(f + 2.8 * pr, s * 8)], function (k) { return k > 0.6 ? C.wood[4] : C.wood[3]; }, 10.3, 3);
      F.thread([S(f + 5.2 * pr, s * 4.9), S(f + 6.6 * pr, s * 6.9)], C.wood[4], 10.3, 3);
    }
  }

  /*
   * 長髮：後面 7 縷一路垂到下襬、兩側各 3 縷蓋過肩膀、前面 7 縷像簾子一樣把臉遮住（眼睛在中間兩道縫的後面）。
   * 每一縷有自己的粗細、長短、擺動的起點，中間一絲亮、兩邊暗；底下先鋪一層黑（縫隙裡看到的就是它）。
   */
  function hair(F, P, C, g) {
    var fa = P.fall, tr = P.trail, up = P.hair, E = g.E, i, hq = 1 - 0.38 * fa, thin = 1 - 0.35 * fa, H = C.hair;
    function lock(a, r0, L, w, h, seed, amp, bend) {
      var pts = [], j, q, sw, aa;
      for (j = 0; j <= 7; j++) {
        q = j / 7; sw = Math.sin(P.hp + seed * 1.7 - q * 2.6) * amp * q; aa = a + bend * q;
        var rr = r0 + L * q; pts.push(E(Math.cos(aa) * rr - Math.sin(aa) * sw, Math.sin(aa) * rr + Math.cos(aa) * sw));
      }
      F.strip(pts, function (k) { return thin * w * (k < 0.55 ? 1 : 1 - 0.8 * (k - 0.55) / 0.45) + 0.1; }, function (k, u, l) {
        if (k > 0.94) return H[4];                                                                     // 髮尾一點灰綠
        var c = l > 0.35 ? 3 : (l < -0.45 ? 0 : 1); if (Math.abs(u) < 0.42 && k > 0.12 && k < 0.8) c = Math.sin(k * 7 + seed) > 0.1 ? 3 : 2;
        return H[c];
      }, h, 3);
    }
    // 後面的長髮（移動時拖得更長；揚起來時往兩邊散開）
    for (i = -2; i <= 2; i++) {
      var ab = Math.abs(i), a = Math.PI + i * (0.2 + 0.3 * up + 0.12 * fa - 0.05 * tr) - P.twist * 0.25, L = (13.5 - ab * 2.6 + (hash(i + 5, 3) - 0.5) * 2 + 4 * tr - 1 * up) * (1 - 0.3 * fa);
      lock(a, 3.4, L, 1.3 - ab * 0.18, 13 - ab * 0.1, i + 4, 1.5 + 0.7 * tr, i * 0.05);
    }
    // 兩側蓋過肩膀的
    for (var s = -1; s <= 1; s += 2) for (i = 0; i < 3; i++) lock(s * (1.5 + i * 0.36 + 0.28 * tr), 3.6, (3.6 + i * 1.7 + 2.6 * up + 4 * fa) * hq, 1.15, 13.2 + i * 0.1, i * 2 + s, 0.8 + 0.4 * tr, s * (0.42 + 0.2 * tr - 0.5 * up));
    // 頭：先鋪一塊黑，臉藏在裡面
    F.disc(E(1.2, 0)[0], E(1.2, 0)[1], 6.2 * hq, 14, 3, function (f, r, d) { return C.void; });
    if (fa < 0.7) { var fc = E(5.4, 0); F.disc(fc[0], fc[1], 3.4, 14, 3, function () { return C.void; }); }
    // 前面的簾子：外側的先畫、中間的最後畫；中間那縷和旁邊兩縷之間留兩道縫（眼睛）
    var push = P.push, fr = [[1.28, 7.2, 1.1], [-1.28, 7.2, 1.1], [0.92, 8.6, 1.2], [-0.92, 8.6, 1.2], [0.5, 9.8, 1.15], [-0.5, 9.8, 1.15], [0, 10.4, 1.3]];
    for (i = 0; i < fr.length; i++) { var t = fr[i], fL = t[1] * (1 - 0.17 * push) + 1.6 * up * 0.5 + 1 * fa; lock(t[0] * (1 + 0.1 * up + 0.16 * Math.max(0, push) + 0.25 * fa), 1.6, fL * hq, t[2], 14.4 + i * 0.05, i * 1.3 + 9, 0.75 + 0.3 * Math.abs(push), 0); }
    // 頭頂：從髮旋往外梳的一絲一絲，照到光的那一圈比較亮
    var top = E(0.2, 0), ha = g.ha;
    F.disc(top[0], top[1], 5.1 * hq, 15, 3, function (f, r, d, dx, dy) {
      var p = Math.atan2(r, f) - ha + 0.14 * Math.sin(d * 0.8), w = ((p / TAU + 1) * 21) % 1, l = d > 0.01 ? (dx * LX + dy * LY) / d / 0.8 : 0;
      if (d > 4.4 * hq && w < 0.45) return null;                                                      // 邊緣一絲一絲分開
      if (d < 0.9) return H[0];
      if (w < 0.24) return H[0];
      if (d > 1.7 && d < 3.9 && l > 0.25) return l > 0.72 && w > 0.5 ? H[5] : H[4];
      return l > -0.1 && w > 0.6 ? H[3] : (l < -0.6 ? H[1] : H[2]);
    });
    // 骨刺冠：頭頂後半圈一根一根往外豎的骨刺，長短交錯
    if (fa < 0.85) for (i = -2; i <= 2; i++) {
      var ca = Math.PI + i * 0.5, ro = (i & 1 ? 6 : 7.4) - 2 * fa;
      F.thread([E(Math.cos(ca) * 4, Math.sin(ca) * 4), E(Math.cos(ca) * ro, Math.sin(ca) * ro)], function (k) { return k > 0.7 ? C.bone[1] : (k > 0.3 ? C.bone[2] : C.bone[3]); }, 16, 3);
    }
  }

  // ================================================================ 收尾：投影、外框
  var SHX = [1, 2, 1, 0, 2, 3], SHY = [1, 2, 0, 1, 1, 3], SHM = [0.6, 1.7, 0.6, 0.6, 1.4, 2.8];      // 往左上找有沒有比自己高的東西；要高過多少才算
  function finish(F, C) {
    var out = new Uint8ClampedArray(N * 4), solid = new Uint8Array(N), x, y, i, k, j, o;
    for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
      i = y * CELL + x; o = i * 4; var kd = F.kind[i];
      if (kd >= 2) {
        var h = F.h[i], sh = 1;
        for (k = 0; k < 6; k++) {
          if (x < SHX[k] || y < SHY[k]) continue; j = i - SHY[k] * CELL - SHX[k];
          if (F.kind[j] > 1 && F.h[j] > h + SHM[k]) { sh = Math.min(sh, k === 0 || k === 2 || k === 3 ? 0.5 : (k === 5 ? 0.78 : 0.64)); }
        }
        // 貼著上面那一層的邊（不管哪個方向）再壓一點暗，層次才分得開
        if (sh > 0.6 && ((x < CELL - 1 && F.kind[i + 1] > 1 && F.h[i + 1] > h + 1.7) || (y < CELL - 1 && F.kind[i + CELL] > 1 && F.h[i + CELL] > h + 1.7))) sh = 0.56;
        out[o] = F.rgb[i * 3] * sh; out[o + 1] = F.rgb[i * 3 + 1] * sh; out[o + 2] = F.rgb[i * 3 + 2] * sh; out[o + 3] = F.a[i]; solid[i] = 1;
        continue;
      }
      // 手、杖、頭髮伸到身體外面的部分描一圈外框；布直接化進霧裡
      if ((x > 0 && F.kind[i - 1] === 3) || (x < CELL - 1 && F.kind[i + 1] === 3) || (y > 0 && F.kind[i - CELL] === 3) || (y < CELL - 1 && F.kind[i + CELL] === 3)) { out[o] = C.outline[0]; out[o + 1] = C.outline[1]; out[o + 2] = C.outline[2]; out[o + 3] = 235; solid[i] = 1; }
      else if (kd) { out[o] = F.rgb[i * 3]; out[o + 1] = F.rgb[i * 3 + 1]; out[o + 2] = F.rgb[i * 3 + 2]; out[o + 3] = F.a[i]; }
    }
    return { data: out, solid: solid };
  }

  // look 的顏色：coat 長袍、hair 頭髮、skin 骨頭、accent 魂火和霧的灰綠、lining 枯枝
  var colCache = null, colKey = '';
  function colorsOf(look) {
    look = look || {};
    var key = [look.coat, look.hair, look.skin, look.accent, look.lining].join(); if (key === colKey) return colCache;
    var coat = hex(look.coat || '#3a4a44'), hr = hex(look.hair || '#0d1211'), bone = hex(look.skin || '#cfc8b2'), ac = hex(look.accent || '#9fb3a2'), twig = hex(look.lining || '#56655c');
    colKey = key;
    return (colCache = {
      hem: [mul(coat, 0.3), mul(coat, 0.5), mul(coat, 0.74), mul(coat, 1), mix(coat, ac, 0.2), mix(coat, ac, 0.46)],
      robe: [mul(coat, 0.34), mul(coat, 0.6), mul(coat, 0.92), mix(coat, ac, 0.16), mix(coat, ac, 0.38), mix(coat, ac, 0.68)],
      cape: [mul(coat, 0.4), mul(coat, 0.7), mul(coat, 1.04), mix(coat, ac, 0.26), mix(coat, ac, 0.5), mix(coat, ac, 0.8)],
      hair: [mul(hr, 0.4), mul(hr, 0.9), mix(hr, ac, 0.08), mix(hr, ac, 0.23), mix(hr, ac, 0.4), mix(hr, ac, 0.62)],
      bone: [mul(bone, 1.14), mul(bone, 0.92), mul(bone, 0.64), mul(bone, 0.4)],
      wood: [[7, 10, 9], mul(twig, 0.36), mul(twig, 0.6), mul(twig, 0.92), mix(twig, ac, 0.55)],
      twig: [mul(twig, 0.42), mix(mul(twig, 0.8), bone, 0.06), mix(mul(twig, 1.02), bone, 0.16), mix(ac, bone, 0.35)],
      mist: [mul(ac, 1.06), mul(ac, 0.74), mul(ac, 0.5)],
      void: [5, 8, 7], outline: [7, 10, 9]
    });
  }

  function frame(look, dir, pose) { var C = colorsOf(look), F = new Frame(dir); draw(F, poseOf(pose), C); return finish(F, C); }
  var ancs = [];
  function anchors(dir, pose) {
    var k = dir * POSES + pose; if (ancs[k]) return ancs[k];
    var g = rig(poseOf(pose)), F = { cs: Math.cos(dir * Math.PI / 4), sn: Math.sin(dir * Math.PI / 4) }, at = Frame.prototype.at;
    return (ancs[k] = { tip: at.call(F, g.tip), eyes: [at.call(F, g.eyes[0]), at.call(F, g.eyes[1])], head: at.call(F, g.hd), lh: at.call(F, g.lh), rh: at.call(F, g.rh) });
  }

  return { frame: frame, anchors: anchors, poseAt: poseAt, poseOf: poseOf, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, ACTS: ACTS, DIRS: 8 };
});
