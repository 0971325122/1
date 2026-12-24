/*
 * PIXEL ARENA - 環繞世界之蛇的側視角色圖（試做；俯視的那一套在 serpent.js，兩套可以切換，見設定的「環繞世界之蛇的角色圖」）
 *
 * 從側面看的全身：臉、豎瞳、長髮、大披風、長靴都看得到。48×48 的格子、程式產生、沒有外部圖片，造型是原創的。
 * 玩家的位置（ax, ay）在大腿的高度，腳底在位置下面 9 個像素，頭頂在上面 25 個像素。
 *
 * 方向：只有朝右、朝左兩面，往上往下瞄準用抬頭低頭、身體後仰前傾、踢高踢低來表現，一共 10 列：
 *   0 右、1 右下、2 下（朝右）、3 左下、4 左、5 左上、6 上（朝右）、7 右上、8 下（朝左）、9 上（朝左）
 *   前 8 列的編號和俯視的 8 個方向一樣；正上、正下該朝哪一邊由 leviathan.js 的 row() 決定（維持原本面對的那一邊，不會左右一直翻）。
 * 朝左的圖是照同一個姿勢重新畫的（光一樣從畫面左上方來），不是把朝右的圖翻過來。
 *
 * 只算像素（不碰 canvas），Node 也能載入。build(look) 回傳的格式和 PA.Serpent.build() 一樣，多 side: true。
 * 姿勢 0 ~ 32 的編號和 PA.Serpent.POSE 一樣，後面多三格受傷（HURT 33 ~ 35）。
 *
 * 畫法：座標 x 往前（面對的方向）、y 往上（地面 = 0）。一層一層畫，後畫的蓋住先畫的；每一節自己打光、描框。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.SerpentSide = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, N = CELL * CELL, AX = 24, AY = 34, FY = 43;      // FY = 地面（腳底）在格子裡的高度
  var UP = 8, LIFT = 16, RING = 13, ROWS = 10;
  var POSE = { IDLE: 0, WALK: 6, KICKR: 14, KICKL: 18, POINT: 22, FALL: 27, HURT: 33 }, POSES = 36;
  var SIDE = [1, 1, 1, -1, -1, -1, 1, 1, -1, -1], PITCH = [0, -1, -2, -1, 0, 1, 2, 1, -2, 2];      // 每一列朝哪一邊、抬頭幾階（2 正上 ~ -2 正下）

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(c, k) { return [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function v2(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }
  function rot(p, a) { var c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function bez(p, t) { var u = 1 - t; return p.length === 4 ? [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]] : [u * u * p[0][0] + 2 * u * t * p[1][0] + t * t * p[2][0], u * u * p[0][1] + 2 * u * t * p[1][1] + t * t * p[2][1]]; }

  // ---------------------------------------------------------------- 顏色：每一種 [最暗, 暗, 中, 亮]
  function colorsOf(look) {
    var skin = hex(look.skin || '#f0d9cc'), hair = hex(look.hair || '#23427e'), tip = hex(look.lining || '#37c2ad'), coat = hex(look.coat || '#1c2f66'), trim = hex(look.trim || '#3fb8a8'), boot = hex(look.boots || '#16203f'), scale = hex(look.accent || '#57d8c0'), glow = hex(look.glow || '#c8f26a'), W = [255, 255, 255];
    var C = {
      skin: [mul(mix(skin, hair, 0.28), 0.72), mul(mix(skin, hair, 0.12), 0.86), skin, mix(skin, W, 0.35)],
      coat: [mul(coat, 0.5), mul(coat, 0.76), mul(coat, 1.08), mix(mul(coat, 1.45), trim, 0.12)], inner: [mul(coat, 0.3), mul(coat, 0.4), mul(coat, 0.52), mul(coat, 0.62)],
      trim: [mul(trim, 0.45), mul(trim, 0.68), mul(trim, 0.95), mix(trim, W, 0.35)], boot: [mul(boot, 0.75), mul(boot, 1.15), mul(boot, 1.65), mul(boot, 2.5)],
      dress: [mul(coat, 0.42), mul(coat, 0.6), mix(mul(coat, 0.9), trim, 0.12), mix(coat, trim, 0.3)], hair: []
    };
    for (var i = 0; i < 6; i++) { var c = mix(mul(hair, 1.04), tip, Math.max(0, (i - 1.6) / 3.4)); C.hair.push([mul(c, 0.5), mul(c, 0.74), mul(c, 1.02), mix(mul(c, 1.25), W, 0.08)]); }
    C.shine = mix(hair, [170, 215, 255], 0.6); C.scale = scale; C.scaleD = mul(scale, 0.68); C.glow = glow; C.glowL = mix(glow, W, 0.6); C.slit = [12, 22, 30]; C.lash = mul(hair, 0.42); C.blush = mix(skin, [232, 118, 120], 0.42);
    C.mouth = mix(skin, [150, 50, 70], 0.7); C.clasp = mix(trim, W, 0.5); C.outline = [8, 12, 26];
    return C;
  }

  // ---------------------------------------------------------------- 一格的畫布：顏色、第幾層
  function Frame(side) { this.s = side; this.c = new Uint8Array(N * 3); this.o = new Uint8Array(N); this.n = 0; this.lx = -0.5 * side; }
  Frame.prototype.layer = function () { return ++this.n; };
  Frame.prototype.px = function (p) { var x = AX + p[0]; return [Math.floor(this.s > 0 ? x : CELL - 0.001 - x), Math.floor(FY - p[1])]; };
  Frame.prototype.put = function (x, y, col, o) {        // x 往前、y 往上（格子的座標，整數格）
    x = AX + x; y = FY - 1 - y; if (x < 0 || y < 0 || x >= CELL || y >= CELL) return;
    if (this.s < 0) x = CELL - 1 - x;
    var i = y * CELL + x; this.c[i * 3] = col[0]; this.c[i * 3 + 1] = col[1]; this.c[i * 3 + 2] = col[2]; this.o[i] = o === undefined ? this.n : o;
  };
  Frame.prototype.dot = function (x, y, col) { this.put(Math.floor(x), Math.floor(y), col); };
  Frame.prototype.lit = function (pal, nx, ny, bump) { var nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), l = nx * this.lx + ny * 0.52 + nz * 0.56 + (bump || 0); return pal[l > 0.83 ? 3 : (l > 0.42 ? 2 : (l > 0.08 ? 1 : 0))]; };
  // 一條會彎的管子（手、腿、一束頭髮）：pts 是 2 ~ 4 個控制點，半徑 ra → rb；mat 是調色盤或 (t 0 ~ 1, w 截面 -1 ~ 1) → 調色盤、單一顏色
  Frame.prototype.tube = function (pts, ra, rb, mat, bump) {
    var o = this.layer(), Ln = 0, S = [], i, n;
    for (i = 1; i < pts.length; i++) Ln += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]);
    n = Math.max(4, Math.min(30, Math.ceil(Ln * 1.2))); var x, y, x0 = 99, x1 = -99, y0 = 99, y1 = -99, R = Math.max(ra, rb) + 1, fn = typeof mat === 'function';
    for (i = 0; i <= n; i++) { var p = pts.length === 2 ? v2(pts[0], pts[1], i / n) : bez(pts, i / n); S.push(p); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (y = Math.floor(y0 - R); y <= y1 + R; y++) for (x = Math.floor(x0 - R); x <= x1 + R; x++) {
      var cx = x + 0.5, cy = y + 0.5, bd = 1e9, bi = -1;
      for (i = 0; i <= n; i++) { var dx = cx - S[i][0], dy = cy - S[i][1], r = lerp(ra, rb, i / n), d = Math.sqrt(dx * dx + dy * dy) / Math.max(0.3, r); if (d < bd) { bd = d; bi = i; } }
      if (bd > 1) continue;
      var t = bi / n, rr = Math.max(0.3, lerp(ra, rb, t)), nx = (cx - S[bi][0]) / rr, ny = (cy - S[bi][1]) / rr, q = S[Math.min(n, bi + 1)], q0 = S[Math.max(0, bi - 1)], tx = q[0] - q0[0], ty = q[1] - q0[1], tl = Math.sqrt(tx * tx + ty * ty) || 1, w = (nx * -ty + ny * tx) / tl;
      var m = fn ? mat(t, w) : mat; if (!m) continue;
      this.put(x, y, typeof m[0] === 'number' ? m : this.lit(m, nx * 0.9, ny * 0.9, bump), o);
    }
  };
  // 橢圓（可以轉）：mat(u, v) 的 u、v 是橢圓裡的位置 -1 ~ 1（沒轉之前）
  Frame.prototype.oval = function (C, rx, ry, a, mat, bump) {
    var o = this.layer(), R = Math.max(rx, ry) + 1, x, y, fn = typeof mat === 'function';
    for (y = Math.floor(C[1] - R); y <= C[1] + R; y++) for (x = Math.floor(C[0] - R); x <= C[0] + R; x++) {
      var q = rot([x + 0.5 - C[0], y + 0.5 - C[1]], -a), u = q[0] / rx, v = q[1] / ry; if (u * u + v * v > 1) continue;
      var m = fn ? mat(u, v) : mat; if (!m) continue;
      this.put(x, y, typeof m[0] === 'number' ? m : this.lit(m, (x + 0.5 - C[0]) / R, (y + 0.5 - C[1]) / R, bump), o);
    }
  };
  // 一片布：後緣 B、前緣 E 各是一條曲線（從上到下），中間照 fn(a 後 0 → 前 1, t 上 0 → 下 1) 上色；sag = 下緣中間垂多少
  Frame.prototype.sheet = function (B, E, sag, fn) {
    var o = this.layer(), i, j, na = 74, nt = 74;
    for (j = 0; j <= nt; j++) { var t = j / nt, b = bez(B, t), e = bez(E, t); for (i = 0; i <= na; i++) { var a = i / na, c = fn(a, t); if (c) this.put(Math.floor(lerp(b[0], e[0], a)), Math.floor(lerp(b[1], e[1], a) - sag * Math.sin(a * 3.1416) * t), c, o); } }
  };

  // ---------------------------------------------------------------- 零件
  // 一條腿：髖 → 膝 → 踝，長靴到膝蓋上面。toe = 腳掌的角度（0 = 平放）；far = 遠的那一條（暗一階）
  function leg(F, C, hip, knee, ank, toe, far) {
    var B = far ? [C.boot[0], C.boot[0], C.boot[1], C.boot[2]] : C.boot, dk = far ? -0.25 : 0;
    F.tube([hip, knee], 2.0, 1.75, function (t) { return t > 0.62 ? (t < 0.84 ? C.trim : B) : C.dress; }, dk);
    F.tube([knee, ank], 1.75, 1.45, function (t) { return t < 0.1 ? C.trim : B; }, dk);
    var f = rot([3.5, -0.35], toe), h = rot([-0.9, -0.5], toe); F.tube([add(ank, h), add(ank, f)], 1.35, 1.0, B, dk);
  }
  // 一隻手：袖子到手肘下面，前臂上一片一片細鱗；point = 伸出食指
  function arm(F, C, sh, el, ha, far, point) {
    var dk = far ? -0.25 : 0;
    F.tube([sh, el], 1.8, 1.7, C.coat, dk);
    F.tube([el, ha], 1.65, 1.15, function (t, w) { return t < 0.2 ? C.coat : (t < 0.36 ? C.trim : (w > -0.1 && Math.floor(t * 11) % 2 === 0 && t < 0.86 ? C.scale : C.skin)); }, dk);
    F.oval(ha, 1.45, 1.35, 0, C.skin, dk);
    if (point) { var d = Math.atan2(ha[1] - el[1], ha[0] - el[0]); F.tube([ha, add(ha, rot([3.4, 0], d))], 0.75, 0.6, C.skin); }
  }
  /*
   * 頭（側臉，看得到一隻眼睛）。H = 頭的中心、a = 抬頭的角度、o = { blink, hurt, hair: 髮尾往哪裡 [x, y]（離後腦）, wave, ph, ground 髮尾不能低於多少 }
   * 分兩次畫：back 是後腦和披在背後的長髮（在披風外面），front 是臉、瀏海、耳前的一束
   */
  function hairBack(F, C, H, a, o) {
    function at(x, y) { return add(H, rot([x, y], a)); }
    var i, n = 5, ord = [0, 4, 1, 3, 2];
    for (i = 0; i < n; i++) {
      var k = ord[i], sp = k - 2, w = Math.sin(o.ph + k * 1.15) * o.wave, root = at(-2.6 - (2 - Math.abs(sp)) * 0.9, 3.4 - k * 1.7);
      var E = [H[0] + o.hair[0] + sp * 1.5 + w * 0.7, H[1] + o.hair[1] + Math.abs(sp) * 1.7 + (k & 1 ? 1.2 : 0) + w * 0.4], M1 = at(-7 - (4 - k) * 0.35, 0.6 - k * 1.1), M2 = [lerp(H[0] - 5, E[0], 0.62) - w - 0.8, lerp(H[1] - 2, E[1], 0.62) + 0.6];
      if (o.ground !== undefined) { E[1] = Math.max(o.ground, E[1]); M2[1] = Math.max(o.ground, M2[1]); }
      (function (k) { F.tube([root, M1, M2, E], 2.35, 0.7, function (t, q) { var c = C.hair[Math.max(0, Math.min(5, Math.floor((t * 1.12 - 0.1) * 6.2)))]; return q > 0.62 && k > 0 ? c[0] : c; }, k & 1 ? -0.1 : 0.06); })(k);
    }
  }
  function headFront(F, C, H, a, o, info) {
    function at(x, y) { return add(H, rot([x, y], a)); }
    F.oval(at(-1.0, 0.7), 6.3, 6.2, a, C.hair[0]);                                            // 後腦
    F.oval(at(1.7, -1.1), 4.6, 4.7, a, function (u, v) { return v < -0.8 && u < -0.1 ? C.skin[1] : [C.skin[1], C.skin[2], C.skin[2], C.skin[3]]; }, 0.2);      // 臉
    var ns = at(6.1, -1.7); F.dot(ns[0], ns[1], C.skin[2]);                                    // 鼻尖
    // 眼睛：3×3，中間一條直的瞳孔，上面一道睫毛；抬頭低頭時整塊跟著移動，不歪掉
    var e = at(3.3, -0.4), ex = Math.floor(e[0]), ey = Math.floor(e[1]), i, sh = Math.round(a * 1.2);
    if (o.blink) { for (i = -1; i <= 2; i++) F.put(ex + i, ey - 1 + (o.hurt ? (i & 1 ? 1 : 0) : (i === 2 ? 1 : 0)), C.lash); }
    else {
      for (i = -1; i <= 2; i++) F.put(ex + i, ey + 1, C.lash); F.put(ex - 1, ey + 2, C.lash);
      F.put(ex, ey, C.glowL); F.put(ex + 1, ey, C.slit); F.put(ex + 2, ey, C.glow);
      F.put(ex, ey - 1, C.glow); F.put(ex + 1, ey - 1, C.slit); F.put(ex + 2, ey - 1, C.glow);
      F.put(ex, ey - 2, C.skin[1]); F.put(ex + 1, ey - 2, C.skin[1]);
    }
    var m = at(4.4, -4.1); F.dot(m[0], m[1], C.mouth); if (o.hurt) F.dot(m[0], m[1] - 1, C.mouth); else F.dot(m[0] - 1, m[1], C.skin[1]);
    var ck = at(1.0, -2.3); [[0, 0, 1], [-1, 1, 0], [1, -1, 0], [-1, -1, 1], [0, -2, 0]].forEach(function (q) { F.dot(ck[0] + q[0], ck[1] + q[1], q[2] ? C.scale : C.scaleD); });      // 臉頰的細鱗
    var bl = at(3.5, -3); F.dot(bl[0], bl[1], C.blush);
    F.tube([at(-1.6, 4.9), at(2.4, 5.6), at(5.2, 3.2)], 1.9, 1.25, C.hair[0], 0.05);
    // 瀏海：一撮一撮往前垂到眉毛，最前面那一撮翹一點
    [[-1.4, 5.2, 0.2, 1.9, 1.7], [0.8, 5.9, 1.8, 1.7, 1.7], [2.2, 5.7, 3.7, 1.9, 1.55], [3.2, 5.1, 5.7, 1.6, 1.35]].forEach(function (b, k) { F.tube([at(b[0], b[1] - 1), at(b[0] + 1.9, b[1] - 0.6), at(b[2], b[3])], b[4], 0.55, C.hair[k & 1 ? 1 : 0], k & 1 ? 0.14 : 0); });
    // 耳朵前面的一束長髮：垂到胸前，末端青綠
    var L0 = at(-1.2, 2.6), L1 = at(-0.9, -3.4), L2 = [lerp(H[0] - 0.6, H[0] + o.hair[0] * 0.3, o.lock), H[1] - 13.2 + o.lock * 4]; if (o.ground !== undefined) L2[1] = Math.max(o.ground, L2[1]);
    F.tube([L0, L1, L2], 1.75, 0.65, function (t) { return C.hair[Math.min(5, Math.floor(t * 6.4))]; }, 0.08);
    for (i = 0; i < 4; i++) { var g = at(-4.4 + i * 1.5, 4.5 + Math.sin((i + 0.6) * 0.8) * 1.0); F.dot(g[0], g[1], C.shine); }      // 頭髮上的一道光
    info.head = H; info.eyes = [[ex + 1.5, ey + 0.5]];
  }
  // 披風：NB、NF 領口的後、前；HB、HF 下緣的後、前；bow 背後鼓起來多少；ph 皺褶
  function capeOf(F, C, o, part) {
    var B = [o.nb, [lerp(o.nb[0], o.hb[0], 0.45) - 1.6 - o.bow, lerp(o.nb[1], o.hb[1], 0.4)], o.hb], E = [o.nf, [lerp(o.nf[0], o.hf[0], 0.5) + 0.9, lerp(o.nf[1], o.hf[1], 0.45)], o.hf];
    if (part === 0) { F.sheet(B, E, -0.6, function (a, t) { return t > 0.4 && t < 0.95 ? C.inner[Math.sin(a * 13 + o.ph) > 0.2 ? 2 : 1] : null; }); return; }      // 裡面那一層
    var O2 = o.open;
    F.sheet(B, E, 1.3, function (a, t) {
      if (O2 && a > 0.8 && t > 0.3 && a > 1 - (t - 0.3) * 0.34 * O2) return t > 0.93 ? null : (t > 0.86 ? null : C.dress[a > 0.95 ? 2 : 1]);      // 前面開的口：看得到裡面的深色上衣
      if (t > 0.965 && Math.floor(a * 13) % 3 === 1) return null;                   // 下緣一缺一缺
      var f = Math.sin(a * 11.5 + o.ph + t * 1.1), nx = (a * 2 - 1) * 0.8 + Math.cos(a * 11.5 + o.ph + t * 1.1) * 0.42 * t, row = Math.floor(a * 17);
      if (t > 0.93) return F.lit(C.trim, nx * 0.9, 0.1, row & 1 ? 0.12 : -0.12);
      if (t > 0.82 && t < 0.865) return C.trim[f > 0 ? 1 : 0];
      if (O2 && t > 0.3 ? a > 0.925 - (t - 0.3) * 0.34 * O2 : a > 0.93) return F.lit(C.trim, nx * 0.6, 0.2, 0.05);
      return F.lit(C.coat, nx, 0.28 - t * 0.2, f < -0.55 && t > 0.25 ? -0.36 : 0);
    });
  }
  function collar(F, C, o, a) {                         // 立起來的大領子：後面高、前面低，鑲邊；領口一顆扣子
    var b = o.nb, f = o.nf; F.tube([add(b, rot([-1.6, 3.4], a)), add(b, rot([-0.8, 0.2], a)), add(f, [-0.8, -0.6]), add(f, [0.8, 0.6])], 1.6, 1.2, function (t, w) { return w > 0.45 ? C.trim : C.coat; });
    F.dot(f[0] + 0.4, f[1] - 0.6, C.clasp); F.dot(f[0] + 0.4, f[1] - 1.6, C.trim[2]);
  }

  // ---------------------------------------------------------------- 姿勢。pt = 抬頭幾階（-2 ~ 2）
  function poseOf(i, pt) {
    var P = {
      hip: [0, 11.6], lean: 0, bob: 0, head: 0, blink: 0, hurt: 0, hair: [-7.4, -17.5], wave: 0.9, ph: 0, lock: 0.12,
      hb: [-11.2, 3.2], hf: [5.6, 3.6], bow: 1.2, cph: 0.5, open: 0.8,
      near: [[0.9, 6.4], [0.1, 1.5], 0], far: [[1.8, 6.4], [2.6, 1.6], 0], arm: [[2.6, 13.8], [5.2, 16.4]], farArm: null, point: 0
    }, w, a, sn, cs;
    P.head = [-0.42, -0.2, 0, 0.22, 0.46][pt + 2]; P.lean = [-0.09, -0.04, 0, 0.05, 0.12][pt + 2];
    if (i < POSE.WALK) {                                 // 站著：呼吸、頭髮和披風飄、眨眼
      w = i; a = w / 6 * 6.2832; P.bob = [0, 0, -0.5, -0.9, -0.6, 0][w]; P.ph = a; P.wave = 1.1; P.hair = [-7.4 + Math.sin(a) * 1.5, -17.5 + Math.cos(a) * 0.5]; P.cph = 0.5 + Math.sin(a) * 0.6; P.hb = [-11.2 - Math.sin(a - 0.8) * 1.2, 3.2 + Math.max(0, Math.sin(a - 0.8)) * 0.8]; P.blink = w === 5 ? 1 : 0;
      P.arm = [[2.6, 13.8 + P.bob], [5.2, 16.4 + P.bob * 0.7]]; P.bow = 1.2 + [0, 0.2, 0.5, 0.7, 0.4, 0.1][w];
    } else if (i < POSE.KICKR) {                         // 走路八格
      w = i - POSE.WALK; a = w / 8 * 6.2832; sn = Math.sin(a); cs = Math.cos(a);
      var foot = function (s, c) { var up = Math.max(0, c); return [[1.6 + s * 3.0 + up * 1.4, 6.5 + up * 1.4], [s * 5.8 - up * 1.4, 1.5 + up * 3.0], up > 0.2 ? -0.5 * up : (s > 0.6 ? 0.3 : (s < -0.6 ? -0.45 : 0))]; };
      P.near = foot(sn, cs); P.far = foot(-sn, -cs); P.bob = Math.abs(cs) * 1.1 - 0.4; P.lean -= 0.1; P.ph = a * 1; P.wave = 1.7; P.hair = [-11.4 - Math.abs(sn) * 0.8, -14.6 + Math.sin(a * 2 - 0.6) * 1.3]; P.lock = 0.4; P.hb = [-14 + sn * 1.0, 5 + Math.sin(a * 2) * 0.9]; P.hf = [4.4 + cs * 0.8, 4.6]; P.bow = 1.9 + Math.sin(a * 2) * 0.4; P.cph = 0.5 + sn * 1.4;
      P.arm = [[2.6 - sn * 1.6, 13.4], [5.0 - sn * 3.2, 14.8 + Math.abs(sn) * 0.8]];
    } else if (i < POSE.POINT) {                         // 踹：收腿、蹬出去、踩滿、收回。左右腳 = 近的、遠的那一條
      var nearK = i < POSE.KICKL; w = (i - POSE.KICKR) % 4;
      var th = [-0.62, -0.32, 0.03, 0.5, 0.98][pt + 2], L = [0, 13.4, 16.6, 10][w], dir = [Math.cos(th), Math.sin(th)], hx = 0.8, hy = 11.6;
      var ank = w === 0 ? [3.4, 6.2 + pt * 0.6] : [hx + dir[0] * L, Math.max(1.8, hy + dir[1] * L)], kn = w === 0 ? [5.4, 12 + pt * 0.5] : (w === 3 ? [hx + dir[0] * 6 + 0.6, hy + dir[1] * 5 + 1.6] : [hx + dir[0] * L * 0.52, hy + dir[1] * L * 0.52 + 0.5]);
      var K = [kn, ank, [0.1, th + 1.15, th + 1.45, th + 0.6][w]], St = [[-0.6, 6.2], [-1.8, 1.5], 0];
      if (nearK) { P.near = K; P.far = St; } else { P.far = K; P.near = St; }
      P.kick = nearK ? 1 : 2; P.lean += [-0.04, 0.24, 0.32, 0.12][w] + Math.max(0, pt) * 0.1 * (w ? 1 : 0); P.head -= [0, 0.16, 0.22, 0.06][w]; P.bob = [-0.8, 0, 0.4, 0][w];
      P.hair = [[-6.4, -17], [-10.4, -12.6], [-13, -9.4], [-9.6, -14.6]][w]; P.hair[0] += Math.max(0, pt) * 1.9 * (w === 1 || w === 2 ? 1 : 0); P.wave = 1.6; P.ph = w * 1.5 + (nearK ? 0 : 0.8); P.lock = [0.1, 0.5, 0.8, 0.4][w];
      P.hb = [[-10, 3.6], [-14.4, 6.2], [-16.4, 9.4], [-12.8, 5]][w]; P.hf = [[3.6, 6], [0.6, 6.6], [-0.8, 7.2], [2.2, 5]][w]; P.bow = [1, 2.4, 3, 1.8][w]; P.cph = 0.5 + w * 1.2;
      P.arm = nearK ? [[-2.8, 14.6], [-6 - w * 0.5, 13.4 + w]] : [[3.4, 15], [6.6, 17.4 + w * 0.4]]; P.farArm = nearK ? [[4.2, 16], [7.4, 18.4]] : [[-3, 15], [-6.4, 15.6]];
    } else if (i < POSE.FALL) {                          // 揮動巨尾：抬手、舉到最高、往下指、指著、放下
      w = i - POSE.POINT; P.point = 1; var dn = [-0.95, -0.72, -0.5, -0.34, -0.2][pt + 2], tip = function (r) { return [1 + Math.cos(dn) * r, 18.4 + Math.sin(dn) * r]; };
      P.arm = [[[5.4, 16.6], [10, 20.4]], [[6.2, 19.6], [10.2, 27.6]], [tip(5), tip(10)], [tip(5.4), tip(10.8)], [[4, 14.6], [8.2, 14.2]]][w];
      P.lean += [0.05, 0.12, -0.12, -0.14, -0.04][w]; P.head += [0.1, 0.24, -0.14, -0.16, 0][w]; P.bob = [0.2, 0.9, -0.8, -0.8, 0][w];
      P.hair = [[-7, -17.6], [-6.4, -18.4], [-10.6, -13], [-11.6, -12.4], [-8.6, -16.4]][w]; P.ph = w * 1.3; P.wave = [1, 1, 2, 1.8, 1.2][w]; P.lock = [0.1, 0, 0.55, 0.5, 0.2][w];
      P.hb = [[-11, 3.6], [-10.6, 4.6], [-15, 6.6], [-14.6, 5.8], [-12, 3.6]][w]; P.hf = [[5, 4.2], [4.4, 5], [5.6, 5], [5.4, 4.6], [5, 3.8]][w]; P.bow = [1.4, 1.8, 2.6, 2.4, 1.5][w]; P.cph = 0.5 + w * 0.9;
    } else if (i >= POSE.HURT) {                         // 受傷：往後一震（閉眼、手擋在前面）、彎腰、站直
      w = i - POSE.HURT; P.blink = w < 2 ? 1 : 0; P.hurt = 1; P.lean = [0.34, -0.2, -0.06][w]; P.head = [0.34, -0.42, -0.14][w]; P.bob = [-0.4, -2, -0.8][w];
      P.near = [[[2.4, 6.6], [2.2, 1.5], 0.25], [[2.4, 5.6], [0.4, 1.5], 0], [[1.4, 6.2], [0.4, 1.5], 0]][w]; P.far = [[[-1, 6.2], [-3.4, 1.6], -0.2], [[3.4, 5.6], [3, 1.6], 0], [[2.2, 6.2], [2.8, 1.6], 0]][w];
      P.hair = [[-4.6, -16.6], [-10, -13], [-8.6, -16.4]][w]; P.wave = [2.2, 1.8, 1.2][w]; P.ph = w * 1.7; P.lock = [0, 0.3, 0.2][w]; P.hb = [[-8.6, 3.2], [-13, 4.2], [-11.8, 3.4]][w]; P.hf = [[7, 5.6], [5.4, 3], [5.4, 3.4]][w]; P.bow = [0.6, 2.4, 1.5][w]; P.cph = 1 + w * 1.4;
      P.arm = [[[4.4, 17], [6.2, 21.4]], [[3.6, 12.6], [4.6, 15.4]], [[2.8, 13.4], [5.2, 15.8]]][w];
    } else {                                             // 倒下的前兩格：往後一晃、跪下
      w = i - POSE.FALL; P.blink = w; P.hurt = 1; P.lean = [0.3, -0.3][w]; P.head = [0.4, -0.62][w]; P.bob = [-0.6, -5.4][w];
      P.near = [[[2.6, 6.4], [3, 1.6], 0.3], [[3.4, 1.9], [-3.6, 1.7], -0.4]][w]; P.far = [[[-1.4, 6.2], [-4, 1.6], -0.2], [[4.4, 2.2], [-2, 1.7], -0.4]][w];
      P.hair = [[-4.4, -16.4], [-7.6, -12.6]][w]; P.wave = 2; P.ph = 1 + w * 2; P.lock = [0, 0.1][w]; P.hb = [[-8.6, 3.8], [-12.4, 1.4]][w]; P.hf = [[6, 6.6], [5.6, 1.8]][w]; P.bow = [0.4, 1.6][w]; P.cph = 2 + w;
      P.arm = [[[4.2, 18], [7, 21.4]], [[4, 9.6], [6.4, 5.6]]][w]; P.farArm = w ? [[4.6, 9], [8, 5]] : null; P.ground = 0.8;
    }
    return P;
  }
  function drawStand(F, C, pi, pt, info) {
    var P = poseOf(pi, pt), hip = [P.hip[0], P.hip[1] + P.bob];
    function up(x, y) { return add(hip, rot([x, y], P.lean)); }
    var O = { nb: up(-2.6, 8.6), nf: up(2.3, 8.1), hb: P.hb, hf: P.hf, bow: P.bow, ph: P.cph, open: P.open };
    var H = add(up(0.6, 14.6), rot([0.3, 0.2], P.head)), h = { blink: P.blink, hurt: P.hurt, hair: P.hair, wave: P.wave, ph: P.ph, lock: P.lock, ground: P.ground === undefined ? 1 : P.ground };
    function L(q, far) { leg(F, C, add(hip, [far ? 0.7 : -0.3, 0]), q[0], q[1], q[2], far); }
    capeOf(F, C, O, 0);
    if (P.farArm) arm(F, C, up(1, 6.6), P.farArm[0], P.farArm[1], true, false);
    if (P.kick !== 2) L(P.far, true);
    if (P.kick !== 1) L(P.near, false);
    F.tube([add(hip, [0.2, -0.4]), up(0.2, 7)], 3.1, 2.6, C.dress);                              // 身體（披風底下的深色上衣）
    if (P.kick === 2) L(P.far, true);
    var behind = !!P.kick || pi >= POSE.HURT;             // 披風先畫，踢出去的腿蓋在上面
    capeOf(F, C, O, 1);
    if (P.kick === 1) { L(P.near, false); }
    if (P.kick === 2) L(P.far, false);
    collar(F, C, O, P.lean);
    hairBack(F, C, H, P.head + P.lean * 0.5, h);
    if (!P.point) arm(F, C, up(behind ? 0.2 : 1.6, 6.2), P.arm[0], P.arm[1], false, false);
    headFront(F, C, H, P.head + P.lean * 0.5, h, info);
    if (P.point) arm(F, C, up(0.6, 6.4), P.arm[0], P.arm[1], false, true);
    info.hands = [P.arm[1]]; if (P.kick) info.foot = (P.kick === 1 ? P.near : P.far)[1];
  }
  // 倒下的後四格：往後倒、落地、躺平、披風慢慢蓋下來。頭在後面、腳在前面
  function drawFall(F, C, w, info) {
    var ang = [0.82, 1.32, 1.5, 1.5][w], hip = [[3, 6.6], [4.4, 3.4], [5, 2.7], [5, 2.6]][w], k = [0, 0.5, 0.85, 1][w];
    function up(x, y) { return add(hip, rot([x, y], ang)); }
    var H = up(0.4, 14.2 - w * 0.1); H[1] = Math.max(6.2, H[1]);
    leg(F, C, hip, [[8.2, 7.6], [10.2, 5.4], [10.8, 3.2], [11, 2.6]][w], [[11, 2.2], [16, 3.4], [16.8, 1.9], [17, 1.8]][w], [0.5, 1.0, 1.3, 1.3][w], true);
    leg(F, C, hip, [[7.6, 4], [9.8, 2.8], [10.2, 2.1], [10.4, 2]][w], [[9.6, 1.6], [15.2, 1.8], [15.8, 1.6], [15.8, 1.6]][w], [0.2, 0.8, 1.2, 1.25][w], false);
    F.tube([hip, up(0, 7)], 3, 2.6, C.dress);
    var h = { blink: 1, hurt: w < 2 ? 1 : 0, hair: [[-8.4, -8], [-8.4, -4.4], [-8.8, -5], [-9, -5.2]][w], wave: [2, 1.4, 0.6, 0.4][w], ph: w * 1.2, lock: [0, 0.3, 0.4, 0.4][w], ground: 1 };
    // 披風：先被風掀起來，再一格一格塌下來蓋住身體
    var tp = [[5, 13], [4.6, 9.4], [4.4, 7], [4.4, 6]][w];
    F.sheet([up(-1.6, 8), [lerp(H[0], 0, 0.5), tp[1] * 0.5], [-9 + w * 0.6, 0.6]], [up(2.4, 8), tp, [[9.6, 6.4], [11.4, 3.8], [12.4, 1.6], [12.8, 0.9]][w]], 0.6 * (1 - k), function (a, t) {
      var f = Math.sin(a * 10 + w * 1.1 + t * 2), nx = Math.cos(a * 10 + w) * 0.4;
      if (t > 0.92) return F.lit(C.trim, nx, 0.2, Math.floor(a * 15) & 1 ? 0.1 : -0.12);
      return F.lit(C.coat, nx, a * 0.7 - 0.1, f < -0.5 ? -0.34 : 0);
    });
    hairBack(F, C, H, ang * 0.86, h);
    headFront(F, C, H, ang * 0.86, h, info);
    var ha = [[-1, 12.4], [-0.6, 9], [0.8, 3.4], [1.2, 2.2]][w]; arm(F, C, up(1.4, 6), [[1.6, 10.6], [1.6, 7.2], [2.6, 5.2], [3, 4.4]][w], ha, false, false); info.hands = [ha];
  }

  function build(look) {
    var C = colorsOf(look || {}), w = POSES * CELL, h = ROWS * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), head = [], infoAll = [], copies = [], x, y, i, k;
    for (var row = 0; row < ROWS; row++) {
      head.push([]); infoAll.push([]);
      for (var pose = 0; pose < POSES; pose++) {
        // 倒下和受傷不分抬頭低頭：朝同一邊的那幾列一樣，算一次就好
        var src = SIDE[row] > 0 ? 0 : 4;
        if (pose >= POSE.FALL && row !== 0 && row !== 4) copies.push([row, src, pose]);
        else one(row, pose);
      }
    }
    copies.forEach(function (c) {
      for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) { var a = (c[0] * CELL + y) * w + c[2] * CELL + x, b = (c[1] * CELL + y) * w + c[2] * CELL + x; solid[a] = solid[b]; for (k = 0; k < 4; k++) data[a * 4 + k] = data[b * 4 + k]; }
      head[c[0]][c[2]] = head[c[1]][c[2]]; infoAll[c[0]][c[2]] = infoAll[c[1]][c[2]];
    });
    function one(row, pose) {
        var F = new Frame(SIDE[row]), info = { head: null, eyes: null, hands: [], foot: null };
        if (pose >= POSE.FALL + 2 && pose < POSE.HURT) drawFall(F, C, pose - POSE.FALL - 2, info); else drawStand(F, C, pose, PITCH[row], info);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; var o = (row * CELL + y) * w + pose * CELL + x, q = o * 4, me = F.o[i], nb = [x > 0 ? F.o[i - 1] : 0, x < CELL - 1 ? F.o[i + 1] : 0, y > 0 ? F.o[i - CELL] : 0, y < CELL - 1 ? F.o[i + CELL] : 0];
          if (me) {
            var sk = 1; for (k = 0; k < 4; k++) if (nb[k] > me + 1) sk = 0.66;      // 被上面那一層壓住的邊暗一點，一節一節才分得開
            data[q] = F.c[i * 3] * sk; data[q + 1] = F.c[i * 3 + 1] * sk; data[q + 2] = F.c[i * 3 + 2] * sk; data[q + 3] = 255; solid[o] = 1;
          } else if (nb[0] || nb[1] || nb[2] || nb[3]) { data[q] = C.outline[0]; data[q + 1] = C.outline[1]; data[q + 2] = C.outline[2]; data[q + 3] = 255; solid[o] = 1; }
        }
        var px = function (p) { return p ? F.px(p) : null; };
        head[row][pose] = px(info.head); infoAll[row][pose] = { head: px(info.head), eyes: info.eyes ? info.eyes.map(px) : null, hands: info.hands.map(px), foot: px(info.foot) };
    }
    return { side: true, cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: ROWS, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢，和 PA.Serpent.pick 一樣，多兩個：back = 往背後的方向走（腳步倒著播）、hurt = 挨打之後幾秒
   */
  function pick(s) {
    var t = s.t || 0, ph;
    if (s.fall !== undefined && s.fall !== null) return POSE.FALL + (s.fall < 0.1 ? 0 : (s.fall < 0.24 ? 1 : (s.fall < 0.36 ? 2 : (s.fall < 0.5 ? 3 : (s.fall < 0.8 ? 4 : 5)))));
    if (s.kick) return (s.kick.left ? POSE.KICKL : POSE.KICKR) + (s.kick.k < 0.3 ? 0 : (s.kick.k < 0.42 ? 1 : (s.kick.k < 0.78 ? 2 : 3)));
    if (s.point !== undefined && s.point !== null && s.point < 0.5) return POSE.POINT + (s.point < 0.06 ? 0 : (s.point < 0.15 ? 1 : (s.point < 0.22 ? 2 : (s.point < 0.42 ? 3 : 4))));
    if (s.hurt !== undefined && s.hurt !== null && s.hurt < 0.26) return POSE.HURT + (s.hurt < 0.09 ? 0 : (s.hurt < 0.19 ? 1 : 2));
    if (s.moving) { ph = Math.floor(s.phase !== undefined ? s.phase : t / 0.075); if (s.back) ph = -ph; return POSE.WALK + (ph % 8 + 8) % 8; }
    var b = ((t / 0.22) | 0) % 23; return POSE.IDLE + (b === 22 ? 5 : b % 6 === 5 ? 0 : b % 6);
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, FOOT: FY - AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE, ROWS: ROWS, SIDE: SIDE, PITCH: PITCH };
});
