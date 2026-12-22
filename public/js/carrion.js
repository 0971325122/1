/*
 * PIXEL ARENA - 食腐者之王的 48×48 角色圖（俯視；角色資料 look.tall + head: 'veil'）
 *
 * 和其他角色一樣是從正上方往下看的：最上面是頭（黑色長髮從頭頂往四周垂下來，前面像簾子一樣蓋住整張臉），
 * 往下一層一層是肩上的短披、長袍的中層和下襬；下襬的邊緣化成灰綠色的霧（半透明的像素），
 * 背後往外伸出枯枝一樣的細絲，右手（r 正的那一邊）握著一根扭曲的黑杖，杖頂的彎鉤裡是魂火（火是 render.js 即時畫的，這裡只給位置）。
 *
 * 做法：一格一格算像素。模型的座標 f 往前、r 往右（單位就是像素），每個方向把格子裡的點轉回模型座標，
 * 由低到高一層一層蓋上去；每一層的邊緣都是破布條的形狀（tatter），照光的方向（左上）分成幾階，
 * 上面那一層的邊會在下面那一層投一道影子。8 個方向是同一個模型轉出來的，不會對不起來。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Carrion.build(look) 的回傳和 PA.Tall.build() 同一個格式，多：
 *   tip[方向][姿勢] = 杖頂魂火的位置 [x, y]（在那一格裡）；fire = true：這個角色的杖直接畫在圖裡，render.js 只補魂火
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Carrion = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 9, RING = 17;                   // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條抬高多少、身邊的圈畫多大
  /*
   * 姿勢（圖集的欄）：
   *   0 ~ 7 站著（一圈八格：長髮、下襬、細絲慢慢飄）　8 ~ 15 漂浮移動（下襬、長髮、細絲往後拖）
   *   16、17 施法（杖往前刺出去、收回來）　18 ~ 21 蓄力莊嚴儀式（杖舉高、兩手張開，長髮和長袍往四周揚起來）
   *   22 ~ 27 死亡（長袍一格一格塌落；27 = 剩下的一攤空袍子，屍體用）
   */
  var POSE = { IDLE: 0, MOVE: 8, CAST: 16, CAST2: 17, WIND: 18, FALL: 22, HEAP: 27 }, POSES = 28;
  var LX = -0.6, LY = -0.8;                          // 光從左上來

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  // ---------------------------------------------------------------- 一格的畫布
  function Frame(th) {
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.rgb = new Uint8Array(N * 3); this.a = new Uint8Array(N); this.id = new Uint8Array(N);      // id 0 = 空的；1 ~ 9 = 薄的東西（霧、細絲：不描邊、不算身體）；10 以上 = 身體，越大越高
  }
  Frame.prototype.set = function (i, c, id, alpha) {
    this.rgb[i * 3] = c[0]; this.rgb[i * 3 + 1] = c[1]; this.rgb[i * 3 + 2] = c[2]; this.a[i] = alpha === undefined ? 255 : alpha; this.id[i] = id;
  };
  // 每個像素問一次：fn(f, r) 回傳 [顏色, 不透明度] 或 null。(cf, cr) 中心、R 最遠幾個像素
  Frame.prototype.area = function (cf, cr, R, id, fn) {
    var cx = AX + cf * this.cs - cr * this.sn, cy = AY + cf * this.sn + cr * this.cs;
    this.box(cx - R, cy - R, cx + R, cy + R, id, fn);
  };
  // 同上，直接給這一格裡的方框（像素）
  Frame.prototype.box = function (bx0, by0, bx1, by1, id, fn) {
    var x0 = Math.max(0, Math.floor(bx0)), x1 = Math.min(CELL - 1, Math.ceil(bx1)), y0 = Math.max(0, Math.floor(by0)), y1 = Math.min(CELL - 1, Math.ceil(by1)), x, y;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var dx = x + 0.5 - AX, dy = y + 0.5 - AY, c = fn.call(this, dx * this.cs + dy * this.sn, -dx * this.sn + dy * this.cs, dx, dy);
      if (c) this.set(y * CELL + x, c.length === 2 ? c[0] : c, id, c.length === 2 ? c[1] : 255);
    }
  };
  // 模型裡的一點 → 這一格的像素座標（整數）
  Frame.prototype.at = function (f, r) { return [Math.floor(AX + f * this.cs - r * this.sn), Math.floor(AY + f * this.sn + r * this.cs)]; };
  // 一條 1 px 的細線：pts = [[f, r], …]，col(k) 或固定顏色（k 0 ~ 1 = 從頭到尾）
  Frame.prototype.thread = function (pts, col, id, alpha) {
    var total = pts.length - 1, s, i;
    for (s = 0; s < total; s++) {
      var A = this.at(pts[s][0], pts[s][1]), B = this.at(pts[s + 1][0], pts[s + 1][1]), n = Math.max(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1]), 1);
      for (i = 0; i <= n; i++) {
        var x = Math.round(lerp(A[0], B[0], i / n)), y = Math.round(lerp(A[1], B[1], i / n)), k = (s + i / n) / total;
        if (x < 0 || y < 0 || x >= CELL || y >= CELL) continue;
        var c = typeof col === 'function' ? col(k) : col; if (!c) continue;
        this.set(y * CELL + x, c, id, typeof alpha === 'function' ? alpha(k) : alpha);
      }
    }
  };
  // 一條有粗細的帶子（杖、袖子、飄帶）：wid(k) 半寬；col(k, side, d) 回傳顏色，side = 照光的那一邊是正的（-1 ~ 1）
  Frame.prototype.strip = function (pts, wid, col, id) {
    var i, total = pts.length - 1, self = this, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, W = 0;
    for (i = 0; i < pts.length; i++) { var px = AX + pts[i][0] * this.cs - pts[i][1] * this.sn, py = AY + pts[i][0] * this.sn + pts[i][1] * this.cs; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    for (i = 0; i <= 20; i++) W = Math.max(W, wid(i / 20)); W += 1.2;      // 只掃帶子蓋得到的那一塊
    this.box(x0 - W, y0 - W, x1 + W, y1 + W, id, function (f, r) {
      var best = 1e9, bk = 0, bs = 0, j;
      for (j = 0; j < total; j++) {
        var a = pts[j], b = pts[j + 1], df = b[0] - a[0], dr = b[1] - a[1], L = df * df + dr * dr || 1e-6, t = clamp(((f - a[0]) * df + (r - a[1]) * dr) / L, 0, 1);
        var qf = f - a[0] - df * t, qr = r - a[1] - dr * t, d = Math.sqrt(qf * qf + qr * qr);
        if (d < best) { best = d; bk = (j + t) / total; bs = d > 1e-4 ? ((qf * self.cs - qr * self.sn) * LX + (qf * self.sn + qr * self.cs) * LY) / d : 0; }
      }
      var w = wid(bk);
      return best <= w ? col(bk, bs * best / Math.max(0.6, w), best) : null;
    });
  };

  // 破布條的邊緣：一圈分成 n 條，每一條長短不一、中間長兩邊短（回傳 0 ~ 1 要縮短多少）
  function tatter(phi, n, seed, depth) {
    var p = ((phi / TAU) % 1 + 1) % 1 * n, i = Math.floor(p), s = p - i, len = hash(i, seed), tip = 0.3 + 0.4 * hash(i, seed + 7), e = s < tip ? (tip - s) / tip : (s - tip) / (1 - tip);
    return depth * (0.55 * len + 0.75 * e * e);
  }

  // ---------------------------------------------------------------- 整個人
  /*
   * P：t 一圈動作走到哪（0 ~ 1）、trail 往後拖多少（移動 = 1）、flare 往四周揚起來多少（蓄力 = 1）、thrust 杖往前刺多少、
   *    raise 杖舉高多少、fall 塌落多少（0 ~ 1）
   */
  function draw(F, P, C, info) {
    var w = P.t * TAU, tr = P.trail, fl = P.flare, fa = P.fall, st = 1 - fa, i, j, s;
    var lean = 1.2 * tr + 1.6 * P.thrust;            // 上半身往前傾（頭、肩膀往前移）
    function osc(k, ph) { return Math.sin(w * k + ph); }

    // ---- 霧：下襬外面一圈灰綠色的霧，一縷一縷往外飄（移動時往後拖）
    var mb = 15.2 + 2.2 * fl - 1.0 * tr + 1.5 * fa, mc = -1.6 - 4.6 * tr;
    F.area(mc, 0, 24, 1, function (f, r) {
      var df = f - mc, dr = r * (1 + 0.16 * tr), d = Math.sqrt(df * df + dr * dr); if (d < 7 || d > mb + 8.6 + 3.4 * tr) return null;
      var ph = Math.atan2(dr, df), back = -Math.cos(ph);
      var edge = mb + back * (1.4 + 3.4 * tr) + 1.5 * Math.sin(ph * 3 + w) + 1.2 * Math.sin(ph * 7 - w * 2 + 1.3) + 1.0 * Math.sin(ph * 11 + w + 4);
      if (d > edge || d < 7) return null;
      var k = (edge - d) / 6, g = Math.sin(ph * 8 + d * 0.8 - w * 2) + Math.sin(ph * 5 - d * 0.6 + w);
      if (k < 0.4) return g > 0.75 ? [C.mist[2], 80] : null;                                  // 最外面只剩幾縷
      if (k < 0.75) return g > 0.1 ? [C.mist[1], 105] : (g > -0.8 ? [C.mist[2], 70] : null);
      return [g > 1.1 ? C.mist[0] : (g > -0.4 ? C.mist[1] : C.mist[2]), 140];
    });

    // ---- 枯枝一樣的細絲：從背後往兩邊伸出去，每一根中途分岔；慢慢張合。塌落時縮回去、斷掉
    if (fa < 0.75) for (s = -1; s <= 1; s += 2) for (i = 0; i < 4; i++) {
      var a0 = (1.72 + i * 0.36) - 0.24 * fl * (3 - i) * 0.4 + 0.34 * tr * (1 - i / 4), L = (18.4 - i * 1.1 + 1.6 * fl) * (1 - fa * 1.1), sw = osc(1, i * 1.7 + (s > 0 ? 0.9 : 0)) * 0.09 + 0.05 * osc(2, i * 2.3);
      var pts = [], bf = -2.6 + i * -0.8 + lean * 0.5, br = s * (3.4 - i * 0.7), n = 6, kf = [], a, q, px = bf, py = br;
      for (j = 0; j <= n; j++) {
        q = j / n; a = a0 + sw * q * 2 + (hash(i * 13 + j, 5) - 0.5) * 0.75 * (j ? 1 : 0) + 0.25 * q * tr;
        pts.push([px, py]); kf.push([px, py, a]);
        px += Math.cos(a) * L / n; py += s * Math.sin(a) * L / n;
      }
      F.thread(pts, function (k) { return k < 0.35 ? C.twig[0] : (k < 0.72 ? C.twig[1] : C.twig[2]); }, 3, function (k) { return k > 0.85 ? 170 : 255; });
      for (j = 2; j <= 4; j++) {                       // 分岔：左右交錯
        var fk = kf[j], sd = (j + i) & 1 ? 1 : -1, bl = (4.6 - (j - 2) * 0.9) * (1 - fa), ba = fk[2] + sd * (0.75 + 0.1 * osc(1, i + j));
        F.thread([[fk[0], fk[1]], [fk[0] + Math.cos(ba) * bl * 0.5, fk[1] + s * Math.sin(ba) * bl * 0.5], [fk[0] + Math.cos(ba + sd * 0.35) * bl, fk[1] + s * Math.sin(ba + sd * 0.35) * bl]],
          function (k) { return k < 0.5 ? C.twig[1] : C.twig[2]; }, 3, function (k) { return k > 0.7 ? 150 : 235; });
      }
    }

    // ---- 一層布：中心、前後左右的半徑、破邊。folds = 皺褶有幾道；rim = 邊緣亮一階
    function cloth(id, cf, cr, rf, rb, rr, n, seed, dep, folds, pal, swayA) {
      var far = Math.max(rf, rb, rr) + swayA * 1.5;
      F.area(cf, cr, Math.min(23, far + 1), id, function (f, r, dx, dy) {
        var df = f - cf, dr = r - cr, d = Math.sqrt(df * df + dr * dr) || 1e-4; if (d > far) return null;
        var ph = Math.atan2(dr, df), c = Math.cos(ph), sn = Math.sin(ph), ra = c > 0 ? rf : rb;
        var R = 1 / Math.sqrt(c * c / (ra * ra) + sn * sn / (rr * rr)), wob = Math.sin(ph * 2 + w + seed) * swayA + Math.sin(ph * 5 - w * 2 + seed * 2) * swayA * 0.5;
        R = R * (1 - tatter(ph, n, seed, dep)) + wob;
        if (d > R) return null;
        var k = d / R, lit = (dx * LX + dy * LY - (cf * F.cs - cr * F.sn) * LX - (cf * F.sn + cr * F.cs) * LY) / d;      // 這一點朝外的方向有多對著光
        var fp = (((ph / TAU + 0.5) * folds + 0.12 * Math.sin(w + d * 0.4)) % 1 + 1) % 1, crease = Math.min(fp, 1 - fp) * TAU / folds * d;      // 離最近的一道皺褶幾個像素
        if (R - d < 1.0) return lit > 0.1 ? pal[4] : (lit > -0.5 ? pal[3] : pal[1]);                                           // 布邊：照光的那一側一道亮邊，層次才分得出來
        if (k > 0.3 && crease < 0.6) return pal[0];                                                                            // 皺褶
        if (k > 0.4 && crease < 1.7 && fp < 0.5 && lit > 0) return pal[3];                                                     // 皺褶旁邊鼓起來的那一面
        return lit > 0.1 || (lit > -0.5 && fp > 0.6) ? pal[2] : pal[1];
      });
    }
    var sp = 1 + 0.12 * fl + 0.16 * fa;              // 塌下去的袍子往四周攤開
    // 下襬（最低的一層，往後拖得最長）、中層
    cloth(12, -1.8 - 1.6 * tr, 0, 10.6 * sp - 1.4 * tr, (12.6 + 3.6 * tr) * sp, (10.8 - 1.2 * tr) * sp, 13, 3, 0.32, 9, C.hem, 0.5 + 0.4 * tr);
    cloth(14, -1.0 - 0.8 * tr, 0, 7.6 * sp, (9.4 + 2.4 * tr) * sp, (8.6 - 0.6 * tr) * sp, 9, 11, 0.24, 7, C.robe, 0.35);

    // ---- 兩條長長的飄帶：從肩膀往後垂，尾端化成灰綠
    for (s = -1; s <= 1; s += 2) {
      var rp = []; for (j = 0; j <= 6; j++) { q = j / 6; rp.push([lean * (1 - q) - 2 - q * (12.5 + 3.5 * tr) * (1 - 0.35 * fa), s * (4.6 + q * (2.6 - 2.4 * tr + 1.6 * fl)) + osc(1, q * 5 + (s > 0 ? 1.4 : 0)) * 1.5 * q]); }
      F.strip(rp, function (k) { return 1.15 - 0.4 * k; }, function (k, l) { return k > 0.84 ? C.mist[1] : (l > 0 ? C.robe[3] : C.robe[1]); }, 16);
    }

    // ---- 肩上的短披（最窄的一層：又高又瘦）、兩邊肩頭的骨扣
    if (fa < 0.7) {
      var cq = 1 - 0.5 * fa;
      cloth(18, -0.6 + lean * 0.7, 0, 5.6 * cq, 6.4 * cq, (7.0 + 0.6 * fl) * cq, 9, 23, 0.16, 7, C.cape, 0.2);
    }

    // ---- 手和杖。左手：袖子垂在身側，手指張開（蓄力、施法時伸出去）；右手握杖
    var lh = [2.6 + lean + 3.2 * P.thrust * 0.3 + 1.5 * fl, -(8.2 + 2.4 * fl + 1.4 * P.thrust)], ls = [-0.4 + lean * 0.8, -5.8];
    if (fa < 0.55) {
      F.strip([ls, [lerp(ls[0], lh[0], 0.55) - 0.6, lerp(ls[1], lh[1], 0.55) - 0.7], lh], function (k) { return 1.5 + 0.5 * k; }, function (k, l) { return k > 0.92 ? C.cape[3] : (l > 0.3 ? C.cape[2] : (l > -0.4 ? C.cape[1] : C.cape[0])); }, 20);
      for (i = -1; i <= 1; i++) F.thread([[lh[0] + 1.6, lh[1] + i * 1.0], [lh[0] + 3.2 + (i ? 0 : 0.8), lh[1] + i * (2.0 + 0.6 * fl)]], function (k) { return k > 0.6 ? C.bone[1] : C.bone[2]; }, 21);
    }
    var push = 1.5 * P.thrust, hand = [4.6 + lean * 0.5 + push - 2.2 * P.raise, 7.6 - 1.6 * P.raise], rs = [-0.2 + lean * 0.8, 5.8];
    // 杖：從身側往前斜出去的一根扭曲黑木；塌落時往旁邊倒下去
    var drop = clamp(fa * 1.5, 0, 1), sa = -0.12 + 0.2 * P.raise - 0.08 * P.thrust + 0.95 * drop, sr = drop * 4.2, back = 8.4 - 1.2 * P.raise, front = 6.6 + 0.6 * P.thrust;
    function onStaff(d, off) { var c = Math.cos(sa), n = Math.sin(sa); return [hand[0] + c * d - n * off - 4.4 * drop, hand[1] + n * d + c * off + sr - 3.4 * drop]; }
    var pole = []; for (j = 0; j <= 9; j++) { q = lerp(-back, front, j / 9); pole.push(onStaff(q, Math.sin(j * 1.9) * 0.75)); }
    if (fa < 0.55) F.strip([rs, [lerp(rs[0], hand[0], 0.5) - 0.8, lerp(rs[1], hand[1], 0.5) + 0.9], hand], function (k) { return 1.5 + 0.5 * k; }, function (k, l) { return k > 0.92 ? C.cape[3] : (l > 0.3 ? C.cape[2] : (l > -0.4 ? C.cape[1] : C.cape[0])); }, 20);
    F.strip(pole, function (k) { return 1.05 + 0.12 * Math.sin(k * 21); }, function (k, l) { return Math.sin(k * 30) > 0.72 ? C.wood[3] : (l > 0.1 ? C.wood[2] : C.wood[1]); }, 22);
    // 杖頂：兩支往前彎的枯枝，像一彎殘月，中間空出來給魂火；外側再岔出兩根小刺
    var tipD = front + 3.4;
    for (s = -1; s <= 1; s += 2) {
      F.strip([onStaff(front - 0.6, 0), onStaff(front + 0.9, s * 2.4), onStaff(front + 3.2, s * 3.6), onStaff(front + 5.8, s * 3.1), onStaff(front + 7.4, s * 1.7)], function (k) { return 1.0 - 0.45 * k; }, function (k, l) { return k > 0.8 ? C.wood[3] : (l > 0 ? C.wood[2] : C.wood[1]); }, 22);
      F.thread([onStaff(front + 1.4, s * 2.8), onStaff(front + 1.0, s * 4.8), onStaff(front + 2.0, s * 6.0)], C.wood[3], 22);
    }
    info.tip = onStaff(tipD, 0);
    if (fa < 0.5) F.area(hand[0], hand[1], 3, 24, function (f, r) { var d = Math.hypot(f - hand[0], r - hand[1]); return d < 1.5 ? (((f * 2 | 0) & 1) ? C.bone[1] : C.bone[2]) : null; });      // 枯瘦的手指扣著杖

    // ---- 頭髮：背後的長髮（從後腦一路拖到下襬）
    var hf = 1.3 + lean, hq = 1 - 0.25 * fa, bl2 = (12.6 + 2.6 * tr - 3.4 * fl) * (1 - 0.25 * fa), hs = [];
    for (j = 0; j <= 7; j++) { q = j / 7; hs.push([hf - 1.5 - q * bl2, osc(1, 2.2 + q * 3.4) * (1.0 + 0.9 * tr) * q * 1.5]); }
    F.strip(hs, function (k) { return (2.9 - 2.1 * k + 1.2 * fl * (1 - k) + 1.6 * fa * (1 - k)) * (1 + 0.14 * Math.sin(k * 15 + w)); }, function (k, l, d) {
      var g = Math.sin(l * 7.5 + k * 2.5); return g > 0.6 && k < 0.92 ? C.hair[2] : (g > -0.5 ? C.hair[1] : C.hair[0]);
    }, 26);
    for (s = -1; s <= 1; s += 2) F.thread([[hf - 2.6, s * 3.0], [hf - 5.6 - tr, s * (4.4 + fl * 1.4) + osc(1, 1 + s) * 0.8], [hf - 8.6 - 2 * tr, s * (3.6 + fl * 3.0) + osc(1, 2 + s) * 1.4]], function (k) { return k > 0.6 ? C.hair[2] : C.hair[1]; }, 26);
    // 頭頂和前面的簾子：每一縷從頭頂的髮旋往外垂，前面垂得最長、把整張臉蓋住，髮尾一縷一縷分開
    F.area(hf, 0, 14, 28, function (f, r, dx, dy) {
      var df = f - hf, dr = r, d = Math.sqrt(df * df + dr * dr) || 1e-4, ph = Math.atan2(dr, df), c = Math.cos(ph), ab = Math.abs(ph);
      var R = (c > 0 ? 5.0 + 3.0 * c * c : 4.9) * hq + 1.5 * fl * (1 - 0.4 * Math.max(0, c)) + 2.2 * fa;
      R -= tatter(ph + 0.05 * Math.sin(w + d * 0.4), 19, 31, 0.36) * R * (ab < 1.2 ? 1 : 0.55);
      R += 0.55 * Math.sin(ph * 3 + w) * (0.4 + tr * 0.5) - (tr + P.thrust) * 1.1 * Math.max(0, c);                    // 移動、施法時前面的頭髮往後貼
      if (d > R) return null;
      var lit = ((dx - (hf * F.cs)) * LX + (dy - (hf * F.sn)) * LY) / d, sp2 = (((ph / TAU + 0.5) * 15 + 0.2 * Math.sin(d * 0.7 + w)) % 1 + 1) % 1, gap = Math.min(sp2, 1 - sp2) * TAU / 15 * d;
      if (d < 1.0) return C.hair[0];                                                                                         // 髮旋
      if (d > 3.2 && gap < 0.45) return C.hair[0];                                                                          // 一縷一縷之間的縫
      if (d > 1.7 && d < 3.5 && lit > 0.3) return lit > 0.7 ? C.hair[4] : C.hair[3];                                        // 頭頂照到光的一圈亮帶
      return d > 3.4 && sp2 > 0.45 && sp2 < 0.8 ? C.hair[2] : C.hair[1];                                                     // 每一縷中間一絲亮的
    });
    // 骨冠：頭頂後半圈一根一根往外豎的骨刺（長短交錯）
    for (j = -3; j <= 3; j++) {
      a = Math.PI + j * 0.52; q = j === 0 ? 5.6 : (Math.abs(j) === 2 ? 5.4 : 4.4);
      F.thread([[hf + 0.4 + Math.cos(a) * 3.1, Math.sin(a) * 3.1], [hf + 0.4 + Math.cos(a) * q, Math.sin(a) * q]], function (k) { return k > 0.5 ? C.bone[0] : C.bone[2]; }, 30);
    }
    info.head = [hf, 0];
  }

  // look 的顏色：coat 長袍、hair 頭髮、skin 骨頭、accent 魂火和霧的灰綠、lining 枯枝
  function colorsOf(look) {
    var coat = hex(look.coat || '#232d2a'), hair = hex(look.hair || '#0d1312'), bone = hex(look.skin || '#c9c3ae'), ac = hex(look.accent || '#9fb3a2'), twig = hex(look.lining || '#4c5a52');
    function mix(a, b, k) { return [lerp(a[0], b[0], k) | 0, lerp(a[1], b[1], k) | 0, lerp(a[2], b[2], k) | 0]; }
    return {
      hem: [mul(coat, 0.3), mul(coat, 0.5), mul(coat, 0.72), mul(coat, 1.0), mix(coat, ac, 0.3)],
      robe: [mul(coat, 0.38), mul(coat, 0.68), mul(coat, 0.95), mix(coat, ac, 0.12), mix(coat, ac, 0.42)],
      cape: [mul(coat, 0.45), mul(coat, 0.86), mul(coat, 1.2), mix(coat, ac, 0.28), mix(coat, ac, 0.62)],
      hair: [mul(hair, 0.5), mix(hair, ac, 0.05), mix(hair, ac, 0.17), mix(hair, ac, 0.32), mix(hair, ac, 0.52)],
      bone: [mul(bone, 1.16), bone, mul(bone, 0.72)],
      wood: [[6, 9, 8], mul(twig, 0.42), mul(twig, 0.86), mix(twig, ac, 0.55)],
      twig: [mul(twig, 0.8), mix(twig, ac, 0.3), mix(twig, ac, 0.8)],
      mist: [mul(ac, 1.06), mul(ac, 0.74), mul(ac, 0.5)],
      outline: [7, 10, 9]
    };
  }

  // 第幾個姿勢用哪一組參數
  function poseOf(i) {
    var P = { t: 0, trail: 0, flare: 0, thrust: 0, raise: 0, fall: 0 };
    if (i < POSE.MOVE) P.t = i / 8;
    else if (i < POSE.CAST) { P.t = (i - POSE.MOVE) / 8; P.trail = 1; }
    else if (i === POSE.CAST) { P.t = 0.2; P.thrust = 1; P.flare = 0.35; }
    else if (i === POSE.CAST2) { P.t = 0.1; P.thrust = 0.45; P.flare = 0.15; }
    else if (i < POSE.FALL) { P.t = (i - POSE.WIND) / 4; P.flare = 1; P.raise = 1; }
    else { P.t = 0.3; P.fall = (i - POSE.FALL + 1) / 6; }
    return P;
  }

  /* 產生整張圖集（RGBA，寬 POSES × 48、高 8 × 48） */
  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), head = [], tip = [], dir, pose, x, y, i, k, j;
    for (dir = 0; dir < 8; dir++) {
      head.push([]); tip.push([]);
      for (pose = 0; pose < POSES; pose++) {
        var F = new Frame(dir * Math.PI / 4), info = {};
        draw(F, poseOf(pose), C, info);
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var o = (dir * CELL + y) * w + pose * CELL + x, o4 = o * 4, id = F.id[i], nb = [x > 0 ? i - 1 : -1, y > 0 ? i - CELL : -1, x < CELL - 1 ? i + 1 : -1, y < CELL - 1 ? i + CELL : -1];
          if (id >= 10) {                              // 身體：旁邊（左、上優先）有高一層的東西 → 落一道影子
            var sk = 1;
            for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.id[j] > id + 1) { var dep = F.id[j] - id; sk = Math.min(sk, k < 2 ? (dep > 5 ? 0.34 : 0.48) : (dep > 5 ? 0.5 : 0.7)); } }
            data[o4] = F.rgb[i * 3] * sk; data[o4 + 1] = F.rgb[i * 3 + 1] * sk; data[o4 + 2] = F.rgb[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else {
            var edge = false; for (k = 0; k < 4; k++) if (nb[k] >= 0 && F.id[nb[k]] >= 20) edge = true;      // 手、杖、頭伸出身體外面的部分才描外框；下襬直接化進霧裡
            if (edge) { data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1; }
            else if (id) { data[o4] = F.rgb[i * 3]; data[o4 + 1] = F.rgb[i * 3 + 1]; data[o4 + 2] = F.rgb[i * 3 + 2]; data[o4 + 3] = F.a[i]; }
          }
        }
        head[dir].push(F.at(info.head[0], info.head[1])); tip[dir].push(F.at(info.tip[0], info.tip[1]));
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, tip: tip, fire: true };
  }

  return { build: build, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
