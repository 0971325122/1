/*
 * PIXEL ARENA - 魅魔的角色圖（V0.12，角色資料 look.head = 'succubus' ＋ look.tall；角色「魅魔」）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。同一張圖集裡有兩個型態：
 *   第一型態：一對往前彎的角、往後伸的尖耳、深紫的頭髮（一束搭在左肩前面）、露出來的肩膀和背（背上交叉的綁帶）、黑色皮革束身衣和過肘的長手套、
 *             過膝長靴（邁步時才露出來）、背後半收的蝙蝠翼、拖在身後的長尾（尾端是一顆愛心）、金色的手環、耳環和腰鍊。
 *   第二型態：角長成一圈王冠（前面一對長角、後面三根，角尖鑲金，底下一道金箍）、雙翼完全展開（指骨的尖鑲金）、黑紫相間鑲金邊的禮裝
 *             （從上面看是一大片裙襬）、長髮往後飄、離地漂浮（沒有邁步的腿）。
 * 做法和 public/js/rider.js 一樣：把身體拆成立體的形狀（管子、橢圓球、一片一片的翼膜），擺好姿勢，從正上方投影，高的蓋住低的，
 * 再照光的方向分成暗、中、亮、反光四階，最後描外框。尾鞭的揮擊、飛吻、指、抓這些動作直接畫在角色圖裡（武器資料的 body: true）。
 * 省時間的地方：只投影朝右（0°）和朝右下（45°）兩個方向，其餘六個方向是這兩張各轉 90°、180°、270°（像素一格對一格）再重新打光。
 *
 * 這個檔案只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Lilim.build(look) 回傳（格式和 PA.Tall.build() / PA.Rider.build() 一樣）
 *   { cell: 48, ax, ay（玩家的位置在格子裡的哪一點 = 格子正中間 = 肩膀的中心）, up, lift, ring, float,
 *     poses, dirs: 8, w, h, data（RGBA，寬 poses × 48、高 8 × 48）, solid（1 = 有畫東西）,
 *     head[方向][姿勢] = 頭的位置 [x, y],
 *     info[方向][姿勢] = { head, eyes: [[x, y], [x, y]]（看不到 = null）, hand（主要那隻手）, tail（尾巴尖的愛心）, wingL, wingR（翼尖） } }
 * PA.Lilim.pick(狀態) 照型態、技能組、動作挑姿勢（說明在函式前面）；PA.Lilim.info 就是上面那個 info（還沒 build 過的話會先算一次）。
 *
 * 座標：f 往前、r 往右、u 往上（地面 u = 0）。身體用「模型單位」（畫出來 1 單位 = SCL 個像素），雙翼的指骨和尾巴伸得遠、要算好不能超出格子，
 * 所以直接用像素寫（PXU 換回模型單位）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針，跟其他角色圖一樣）。
 * 顏色照 look：skin 皮膚、hair 頭髮、coat 黑色皮革、boots 長靴、accent 金屬飾件、glow 發光的眼睛、shirt 角和尾巴、pack 翼膜、
 *              lining 第二型態禮裝的紫、trim 第二型態的鑲金。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Lilim = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL;
  var SCL = 1.15;                                    // 模型的一個單位畫成幾個像素
  var ST = 0.36;                                     // 表面取樣的間距（畫出來比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來）
  var UP = 0, LIFT = 9, RING = 15;                   // render.js 用：身上的特效往上移幾個像素（俯視 = 0）、血條和名字抬高多少、身邊的圈畫多大
  var FLOAT = 5;                                     // 第二型態離地漂浮：畫面上整個人抬高幾個像素（影子留在地上；這張圖本身沒有抬高）
  var RMAX = 20.8;                                   // 伸出去的東西離格子中心最遠幾個像素（再遠會碰到格子的邊）
  var HEART = 4.9;                                   // 尾巴尖的愛心多大（像素）
  var PID_EYE = 98;                                  // 眼睛那兩個像素的記號（判斷眼睛有沒有被手或角蓋住）

  /*
   * 姿勢（圖集的欄）。第一型態 22 格（0 ~ 21），第二型態先是同樣的 22 格（POSE.F2 + 同一個編號），後面再接它才有的 15 格：
   *   IDLE 0~3      嫵媚的站姿（一手叉腰、一手撥著肩上的頭髮，尾巴尖的愛心在身邊晃）；第二型態是飄在原地
   *   WALK 4~7      走路（扭腰、邁步，長靴露出來）；第二型態是飄著前進（裙襬、長髮、尾巴往後飄，雙翼慢慢拍）
   *   WHIP_A_WIND 8、WHIP_A 9      尾鞭第 1 段：尾巴甩到右後方蓄勢 → 從右邊抽到正前方
   *   WHIP_B_WIND 10、WHIP_B 11    尾鞭第 2 段：左右相反
   *   SWEEP_WIND 12、SWEEP_MID 13、SWEEP 14   尾鞭第 3 段：轉身橫掃（尾巴從右後 → 右前方伸到最長 → 掃到左前方）
   *   KISS 15、KISS_SEND 16        飛吻：手到唇邊 → 往前送出去
   *   ABYSS 17      伸手往地上一指（另一手揚在身後）
   *   CHARGE 18~20  粉紅慾望蓄力：雙臂抱在身前 → 半開 → 完全張開、仰頭
   *   GATHER 21     升階變身的前半：抱住自己、低頭、雙翼往前裹住身體
   * 只有第二型態有的（編號是絕對的，不用再加 F2）：
   *   COLD 44、45        冷冽的站姿（雙手抱胸、下巴抬高、尾巴筆直垂在身後、雙翼往前張成銳角）
   *   COLD_FLOAT 46~49   冷冽的姿態飄著前進
   *   BURST 50           升階變身的後半：雙臂往兩邊甩開、仰頭、雙翼和裙襬張到最大
   *   PRIDE 51           傲慢的指引：一手叉腰，一手居高臨下地往前一指
   *   ENVY 52            嫉妒的奪取：整個人往前探，雙手成爪往前抓
   *   MAW 53             暴食的渴望開火：雙掌並在身前往前一推
   *   SWAP 54、55        換技能組的轉身：背過身、雙翼裹起來 → 轉回來、雙翼甩開
   *   AIR 56~58          暴怒的粉碎滯空：躍起（雙臂、雙翼高舉）→ 最高點（右拳拉到腦後）→ 俯衝（雙翼後掠、右拳往前砸）
   */
  var LIST1 = [['IDLE', 4], ['WALK', 4], ['WHIP_A_WIND', 1], ['WHIP_A', 1], ['WHIP_B_WIND', 1], ['WHIP_B', 1], ['SWEEP_WIND', 1], ['SWEEP_MID', 1], ['SWEEP', 1],
    ['KISS', 1], ['KISS_SEND', 1], ['ABYSS', 1], ['CHARGE', 3], ['GATHER', 1]];
  var LIST2 = [['COLD', 2], ['COLD_FLOAT', 4], ['BURST', 1], ['PRIDE', 1], ['ENVY', 1], ['MAW', 1], ['SWAP', 2], ['AIR', 3]];
  var POSE = {}, FRAMES = [], POSES;
  (function () {
    var i, j, form;
    for (form = 1; form <= 2; form++) for (i = 0; i < LIST1.length; i++) {
      if (form === 1) POSE[LIST1[i][0]] = FRAMES.length;
      for (j = 0; j < LIST1[i][1]; j++) FRAMES.push({ form: form, name: LIST1[i][0], i: j });
    }
    POSE.F2 = FRAMES.length / 2;
    for (i = 0; i < LIST2.length; i++) { POSE[LIST2[i][0]] = FRAMES.length; for (j = 0; j < LIST2[i][1]; j++) FRAMES.push({ form: 2, name: LIST2[i][0], i: j }); }
    POSES = FRAMES.length;
  })();

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function fixed(c) { c = c.slice(); c.fix = true; return c; }      // 不打光的顏色（金屬飾件、發光的眼睛）
  function flat(c, sh) { var p = [c, c, c, c]; if (sh) p.sh = sh; return p; }      // 平塗（哪個方向都是同一個顏色），但會被上面的東西壓暗
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function scl(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function along(a, d, k) { return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function v3(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function basis(d) { var a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = norm(cross(d, a)); return [e1, cross(d, e1)]; }
  function mir(p) { return [p[0], -p[1], p[2]]; }
  function PXU(p) { return [p[0] / SCL, p[1] / SCL, p[2]]; }      // 用像素寫的點 → 模型單位（高度不變）

  // ---------------------------------------------------------------- 一格的畫布：每個像素記高度（高的蓋住低的）、用哪一組顏色、表面朝哪裡、是哪一節（描內框用）
  function Frame(th) {
    this.cs = Math.cos(th); this.sn = Math.sin(th);
    this.sc = 1; this.ss = 0;                        // 整個人另外轉多少（換技能組的轉身）
    this.d = new Float32Array(N); this.pal = new Array(N); this.nx = new Float32Array(N); this.ny = new Float32Array(N); this.nz = new Float32Array(N); this.p = new Uint8Array(N);
    this.oob = 0;                                    // 畫到格子外面的點有幾個（檢查用：姿勢不能伸出格子）
    for (var i = 0; i < N; i++) this.d[i] = -1e9;
  }
  // 模型裡的一個點 → 這一格的像素 [x, y]（不管有沒有在格子裡）
  Frame.prototype.px = function (P) {
    var f = P[0] * this.sc - P[1] * this.ss, r = P[0] * this.ss + P[1] * this.sc;
    return [Math.floor(AX + (f * this.cs - r * this.sn) * SCL), Math.floor(AY + (f * this.sn + r * this.cs) * SCL)];
  };
  // pal：[暗, 中, 亮, 反光]（之後照光挑一階）或不打光的單一顏色（pal.fix）；n 是那一點朝外的方向
  Frame.prototype.put = function (P, pal, n, pid, bias) {
    var f = P[0] * this.sc - P[1] * this.ss, r = P[0] * this.ss + P[1] * this.sc;
    var x = Math.floor(AX + (f * this.cs - r * this.sn) * SCL), y = Math.floor(AY + (f * this.sn + r * this.cs) * SCL);
    if (x < 0 || y < 0 || x >= CELL || y >= CELL) { this.oob++; return; }
    var i = y * CELL + x, d = P[2] + (bias || 0);
    if (d <= this.d[i]) return;
    this.d[i] = d; this.pal[i] = pal; this.p[i] = pid;
    this.nx[i] = n[0] * this.sc - n[1] * this.ss; this.ny[i] = n[0] * this.ss + n[1] * this.sc; this.nz[i] = n[2];
  };
  // 一節管子（兩頭是圓的，兩頭可以不一樣粗）：A → B。mat 可以是調色盤，或 (t 沿著管子 0~1, n 朝外的方向, P) → 調色盤。只算上半圈（從上面看不到下半圈）
  Frame.prototype.tube = function (A, B, ra, rb, mat, pid) {
    var ax = sub(B, A), L = len(ax), isFn = typeof mat === 'function';
    if (L < 1e-5) { this.ball(A, [ra, ra, ra], isFn ? mat(0, [0, 0, 1], A) : mat, pid); return; }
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
  // 一條彎的管子（尾巴、角、頭髮）：通過 pts 每一點的平滑曲線，粗細從 r0 到 r1。mat：調色盤，或 (t 0~1) → 調色盤。回傳尾端的方向
  Frame.prototype.rope = function (pts, r0, r1, mat, pid) {
    var n = pts.length, poly = [], i, j, isFn = typeof mat === 'function';
    for (i = 0; i < n - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)], steps = Math.max(1, Math.ceil(len(sub(p2, p1)) / 0.35));
      for (j = 0; j < steps; j++) {
        var t = j / steps, t2 = t * t, t3 = t2 * t, q = [0, 0, 0], c;
        for (c = 0; c < 3; c++) q[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3);
        poly.push(q);
      }
    }
    poly.push(pts[n - 1]);
    for (i = 0; i < poly.length; i++) { var k = i / (poly.length - 1), rad = r0 + (r1 - r0) * k, pal = isFn ? mat(k) : mat; if (pal) this.ball(poly[i], [rad, rad, rad], pal, pid); }
    return norm(sub(poly[poly.length - 1], poly[Math.max(0, poly.length - 5)]));
  };
  // 一片翼膜：O（翼的手腕）到 A、B（兩根指骨的尖）之間的三角形；外緣往裡凹（scal）。mat(s 從 A 到 B, t 從 O 到外緣) → 調色盤。平塗（表面一律朝上）
  Frame.prototype.fan = function (O, A, B, mat, pid, scal) {
    var la = len(sub(A, O)), lb = len(sub(B, O)), lab = len(sub(B, A)), nS = Math.max(2, Math.ceil(lab / ST)), nT = Math.max(2, Math.ceil(Math.max(la, lb) / ST)), i, j;
    for (i = 0; i <= nS; i++) {
      var s = i / nS, E = v3(v3(A, B, s), O, (scal || 0) * 4 * s * (1 - s));
      for (j = 0; j <= nT; j++) { var t = j / nT, pal = mat(s, t); if (pal) this.put(v3(O, E, t), pal, [0, 0, 1], pid); }
    }
  };
  // 一顆平的愛心：Cn 中心、d 尖端朝哪裡、w 大小（模型單位；寬大約 1.14 w、長大約 1.1 w）。兩瓣在靠 −d 的那一頭，中間有凹口
  Frame.prototype.heart = function (Cn, d, w, pal, palL, pid) {
    var s = [-d[1], d[0], 0], a, b, h = w * 0.5, stp = ST / h;
    for (a = -1.2; a <= 1.2; a += stp) for (b = -1.25; b <= 1.05; b += stp) {
      var y = -b, q = a * a + y * y - 1;
      if (q * q * q - a * a * y * y * y > 0) continue;
      this.put([Cn[0] + d[0] * b * h + s[0] * a * h, Cn[1] + d[1] * b * h + s[1] * a * h, Cn[2]], (a < -0.2 && y > 0.2 && y < 0.85) ? palL : pal, [0, 0, 1], pid);
    }
  };
  // 一顆、一條不打光的細節（金屬飾件、眼睛）：bias 讓它浮在表面上
  Frame.prototype.dot = function (P, col, pid, bias) { this.put(P, col, [0, 0, 1], pid || 99, bias === undefined ? 1.2 : bias); };
  Frame.prototype.line = function (A, B, col, pid, bias) {
    var n = Math.ceil(len(sub(B, A)) / 0.3) || 1;
    for (var i = 0; i <= n; i++) { var c = typeof col === 'function' ? col(i / n) : col; if (c) this.dot(v3(A, B, i / n), c, pid, bias); }
  };

  // ---------------------------------------------------------------- 顏色
  function colorsOf(look) {
    var skin = hex(look.skin || '#f3cdbd'), hair = hex(look.hair || '#4a2c6e'), coat = hex(look.coat || '#1a1620'), boots = hex(look.boots || '#100d15'), gold = hex(look.accent || '#d8b45a'),
      glow = hex(look.glow || '#ff6fe0'), horn = hex(look.shirt || '#c62b47'), wing = hex(look.pack || '#7d2a5c'), gown = hex(look.lining || '#6b2a9a'), trim = hex(look.trim || '#f2c037');
    var W = [255, 255, 255], heart = mix(glow, [240, 40, 96], 0.6);
    var C = {
      // [暗, 中, 亮, 反光]：朝上的面是「亮」那一階，所以主色放在第三格
      skin: [mul(skin, 0.62), mul(skin, 0.82), skin, mix(skin, W, 0.45)],
      hair: [mul(hair, 0.5), mul(hair, 0.76), hair, mix(hair, glow, 0.4)],
      hairL: [mul(hair, 0.7), hair, mul(hair, 1.3), mix(hair, glow, 0.55)],                              // 搭在肩上的那一束、髮尾：亮一點
      leather: [mul(coat, 0.6), mul(coat, 1.05), mul(coat, 1.75), mix(coat, [206, 190, 226], 0.5)],      // 黑色皮革：亮面帶一點紫，邊緣反光
      boots: [mul(boots, 0.8), mul(boots, 1.4), mul(boots, 2.4), mix(boots, [206, 190, 226], 0.55)],
      horn: [mul(horn, 0.5), mul(horn, 0.74), horn, mix(horn, W, 0.3)],
      hornL: [mul(horn, 0.8), horn, mix(horn, skin, 0.5), mix(horn, skin, 0.8)],                         // 角尖
      tail: [mul(horn, 0.42), mul(horn, 0.6), mul(horn, 0.8), horn],
      gown: [mul(gown, 0.5), mul(gown, 0.76), gown, mix(gown, W, 0.3)],
      gownK: [mix(mul(coat, 0.6), gown, 0.08), mix(coat, gown, 0.14), mix(mul(coat, 1.75), gown, 0.2), mix(coat, gown, 0.6)],      // 禮裝黑的那幾片（帶一點紫）
      trim: [mul(trim, 0.55), mul(trim, 0.8), trim, mix(trim, W, 0.6)]
    };
    C.glove = [mul(coat, 0.9), mul(coat, 1.5), mix(mul(coat, 2.3), gown, 0.12), mix(coat, [214, 198, 232], 0.6)];      // 手套：比束身衣亮一點，伸出去的手臂才看得出來
    C.gloveK = [mix(mul(coat, 0.9), gown, 0.15), mix(mul(coat, 1.5), gown, 0.25), mix(mul(coat, 2.2), gown, 0.35), mix(coat, [214, 198, 232], 0.6)];
    C.skin.sh = 0.8;                                   // 皮膚被上面的東西壓暗的時候淡一點（不然看起來髒）
    // 平塗的：翼膜（一片深一片淺）、翼的外緣、愛心
    C.wingA = flat(wing, 0.66); C.wingB = flat(mul(wing, 0.72), 0.66); C.wingE = flat(mul(wing, 0.48), 0.7);
    var w2 = mix(wing, gown, 0.42);
    C.wing2A = flat(w2, 0.66); C.wing2B = flat(mul(w2, 0.74), 0.66); C.wing2E = flat(mul(w2, 0.5), 0.7);
    C.heart = flat(heart, 0.8); C.heartL = flat(mix(heart, W, 0.6), 0.9);
    C.bone = fixed(mul(wing, 0.4)); C.boneL = fixed(mix(wing, skin, 0.5));
    C.gold = fixed(gold); C.goldL = fixed(mix(gold, W, 0.5)); C.goldD = fixed(mul(gold, 0.62));
    C.trimF = fixed(trim); C.trimL = fixed(mix(trim, W, 0.55)); C.trimD = fixed(mul(trim, 0.6));
    C.eye = fixed(glow); C.eyeCold = fixed(mix(glow, [190, 214, 255], 0.62)); C.lips = fixed([204, 48, 100]);
    C.lace = fixed(mul(coat, 1.2));
    C.outline = [12, 8, 16];
    return C;
  }

  // ---------------------------------------------------------------- 姿勢
  /*
   * 一個姿勢的資料（左 = r 負的那一邊；手臂、頭、雙翼是「上半身」的，會跟著 lean / twist 動；腿、尾巴、裙襬是「下半身」的，跟著 hip 動）：
   *   lean 上身往前傾多少、twist 肩膀轉多少（正 = 右肩往前）、hip 屁股往右擺多少、bob 上身上下移多少、spin 整個人轉多少（轉身）、
   *   head { f, r 頭的位移, tilt 下巴抬高（臉露出來比較多）, down 低頭（看不到臉） }、eyes 'warm' 嫵媚的粉紫／'cold' 冷冽的淡紫／null、
   *   arm[0 左, 1 右] { e 手肘, h 手 }、main 主要那隻手是哪一邊、claw 手指張成爪、point 食指指出去、
   *   leg[0 左, 1 右] { k 膝蓋, a 腳踝, t 腳尖 }（第二型態沒有）、
   *   tail [尾巴上的幾個點…, 尾端]（像素）、
   *   wing { open 張開多少（0 收攏、1 完全展開）, sweep 翼尖往前（正）往後（負）掠多少, lift 翼尖抬高, wrap 往前裹住身體多少 }、
   *   skirt { trail 往後飄多少, ph 裙襬的波浪轉到哪裡, wide 多張開多少 }、hair 頭髮往旁邊甩多少、stream 長髮往後飄多少
   */
  function armHip(s) { return { e: [-2.8, s * 8.0, 19.5], h: [1.8, s * 4.7, 16.4] }; }                       // 手叉腰：手肘往外後方頂出去
  function armHair(s) { return { e: [2.9, s * 6.7, 20.5], h: [4.9, s * 3.9, 24.8] }; }                       // 手抬到鎖骨邊，撥著搭在肩上的那束頭髮
  function armDown(s, k) { return { e: [-0.8 + (k || 0) * 1.6, s * 6.2, 19], h: [0.4 + (k || 0) * 3.6, s * 6.7, 15] }; }      // 垂在身側（k：往前或往後擺）
  function armCross(s) { return s < 0 ? { e: [0.8, -6.3, 19.5], h: [5.4, 2.0, 21] } : { e: [0.8, 6.3, 19.5], h: [5.9, -1.6, 20.2] }; }      // 雙手抱胸
  function legPlant(s, hip) { return { k: [-1.0, hip + s * 2.0, 7], a: [-1.6, hip + s * 2.2, 1.6], t: [0.6, hip + s * 2.6, 0.8] }; }
  // 走路的四格（貓步：兩腳幾乎踩在同一條線上）：0 左腳在前、1 交會、2 右腳在前、3 交會
  function walkLegs(i, hip) {
    var fwd = function (s) { return { k: [3.6, hip + s * 2.0, 7.8], a: [6.6, hip + s * 2.2, 1.8], t: [9.4, hip + s * 2.2, 1.0] }; };
    var back = function (s) { return { k: [-3.2, hip + s * 2.0, 7], a: [-7.2, hip + s * 2.0, 2.4], t: [-5.0, hip + s * 2.4, 0.8] }; };
    var lift = function (s) { return { k: [2.6, hip + s * 1.6, 8.6], a: [0.4, hip + s * 1.6, 3.4], t: [2.6, hip + s * 1.8, 2.2] }; };
    var plant = function (s) { return { k: [0.2, hip + s * 1.6, 7], a: [-0.8, hip + s * 1.6, 1.6], t: [1.8, hip + s * 1.9, 0.8] }; };
    return i === 0 ? [fwd(-1), back(1)] : (i === 1 ? [plant(-1), lift(1)] : (i === 2 ? [back(-1), fwd(1)] : [lift(-1), plant(1)]));
  }
  function lunge(hip) { return [{ k: [3.4, hip - 1.7, 7.6], a: [6.2, hip - 1.9, 1.6], t: [8.8, hip - 2.1, 0.8] }, { k: [-2.6, hip + 2.0, 7], a: [-5.8, hip + 2.4, 1.8], t: [-3.6, hip + 3.2, 0.8] }]; }
  function mirArm(a) { return { e: mir(a.e), h: mir(a.h) }; }
  function mirPose(P) {                                // 左右相反的同一個動作（尾鞭第 2 段）
    P.twist = -P.twist; P.hip = -P.hip; P.head.r = -P.head.r; P.hair = -P.hair;
    P.arm = [mirArm(P.arm[1]), mirArm(P.arm[0])]; P.main = 1 - P.main;
    P.tail = P.tail.map(mir);
    if (P.leg) P.leg = [1, 0].map(function (i) { var g = P.leg[i]; return { k: mir(g.k), a: mir(g.a), t: mir(g.t) }; });
    return P;
  }
  function poseOf(fr) {
    var f2 = fr.form === 2, nm = fr.name, i = fr.i, sw, w;
    var P = {
      form: fr.form, lean: 0, twist: 0, hip: 0, bob: 0, spin: 0,
      head: { f: 0, r: 0, tilt: 0, down: 0 }, eyes: 'warm',
      arm: [armHair(-1), armHip(1)], main: 1, claw: false, point: false,
      leg: null, tail: null,
      wing: { open: f2 ? 1 : 0.32, sweep: 0, lift: 0, wrap: 0 },
      skirt: { trail: 0, ph: 0, wide: 0 }, hair: 0, stream: 0
    };
    function legs(L) { if (!f2) P.leg = L; }
    if (nm === 'IDLE') {
      // 嫵媚的站姿：重心放在右腳、屁股往右擺，右手叉腰、左手撥頭髮；尾巴繞到右邊，尾端的愛心翹在身邊左右晃
      sw = [0, 1, 0, -1][i]; w = [1, 0, -1, 0][i];
      P.hip = 1.0; P.twist = 0.16 + w * 0.05; P.head.r = -0.4 + w * 0.3; P.hair = sw * 0.5;
      legs([legPlant(-1, P.hip), legPlant(1, P.hip)]);
      P.tail = [[-9.5, 1.2, 13], [-14.6, 4.0 + sw * 0.5, 15], [-14.6 - w * 0.5, 10.0 + sw * 0.9, 24], [-9.8 + sw * 0.5 + w * 1.1, 12.6 + sw * 1.6, 31]];
      P.wing.open += (i & 1) ? 0.04 : 0; P.wing.lift = (i & 1) ? 0.5 : 0;
      P.skirt.ph = i * 1.571;
      if (f2) { P.bob = (i === 1) ? 0.5 : 0; P.wing.sweep = -2 + sw * 0.6; P.stream = 0.3; P.tail = [[-11, 1.2, 14], [-15.6, 4.4 + sw * 0.5, 16], [-14.4 - w * 0.5, 10.4 + sw * 0.9, 20], [-9.6 + sw * 0.5 + w * 1.1, 12.4 + sw * 1.6, 23]]; }
    } else if (nm === 'WALK') {
      w = i; sw = [1, 0, -1, 0][w];
      if (!f2) {
        // 扭腰走：屁股左右擺、肩膀反方向轉，右手叉腰，左手跟著步子前後擺；尾巴在身後甩
        P.hip = sw * 1.0 + (w === 1 ? 0.4 : (w === 3 ? -0.4 : 0)); P.twist = -sw * 0.17; P.lean = 0.5; P.hair = -sw * 0.8 + (w === 1 ? -0.4 : (w === 3 ? 0.4 : 0));
        P.leg = walkLegs(w, P.hip * 0.5);
        P.arm = [armDown(-1, -sw * 0.9), armHip(1)];
        P.tail = [[-9, -sw * 2.2, 13], [-13.2, sw * 2.8, 13], [-16, -sw * 2.4 + (w === 1 ? 1.4 : (w === 3 ? -1.4 : 0)), 13.5]];
        P.wing.open = 0.32 + (w & 1 ? 0.05 : 0); P.wing.sweep = -0.6;
      } else {
        // 飄著前進：上身往前傾，裙襬、長髮、尾巴往後飄，雙翼慢慢拍
        P.lean = 1.1; P.hip = sw * 0.4; P.hair = -sw * 0.8; P.stream = 1;
        P.arm = [{ e: [-2.4, -6.9, 21], h: [-4.9, -8.4, 18.5] }, armHip(1)];
        P.tail = [[-10, -sw * 1.6, 14], [-14, sw * 2.2, 14], [-17.0, -sw * 1.8 + (w === 1 ? 1.2 : (w === 3 ? -1.2 : 0)), 14.5]];
        P.wing.sweep = [1.6, 0.2, -1.6, -0.2][w]; P.wing.lift = [1.2, 0, -0.6, 0][w];
        P.skirt.trail = 1; P.skirt.ph = w * 1.571;
      }
    } else if (nm === 'COLD' || nm === 'COLD_FLOAT') {
      // 冷冽：站得筆直、雙手抱胸、下巴抬高；尾巴筆直垂在身後只有尾端微微一動；雙翼往前張成銳角
      sw = nm === 'COLD' ? (i ? 1 : -1) * 0.5 : [1, 0, -1, 0][i] * 0.9;
      P.eyes = 'cold'; P.arm = [armCross(-1), armCross(1)]; P.head.f = -1.2; P.head.tilt = 0.8;
      P.tail = [[-9.5, 0, 14], [-13.6, 0, 14], [-17.2, sw, 14.5]];
      P.wing.sweep = 4.2; P.wing.lift = 1.2;
      P.skirt.wide = -0.5; P.skirt.ph = 0.6;
      if (nm === 'COLD_FLOAT') { P.lean = 0.7; P.stream = 1; P.skirt.trail = 0.9; P.skirt.ph = i * 1.571; P.wing.sweep = 3.4 + (i & 1 ? 0.5 : 0); P.hair = -sw * 0.4; }
    } else if (nm === 'WHIP_A_WIND' || nm === 'WHIP_B_WIND') {
      // 尾鞭的預備：右肩往後拉，尾巴甩到右後方翹起來
      P.twist = -0.45; P.lean = -0.3; P.hip = -0.6; P.hair = 0.8;
      P.arm = [{ e: [3.0, -5.4, 21], h: [6.0, -2.8, 23] }, { e: [-2.8, 7.0, 21], h: [-4.8, 9.2, 19.5] }];
      legs(lunge(P.hip));
      P.tail = [[-8.6, 3.6, 15], [-10.0, 10.2, 19], [-3.6, 15.4, 21]];
      P.wing.open += f2 ? 0 : 0.08; P.wing.sweep = -0.8; P.skirt.ph = 1; P.skirt.wide = 0.3;
      if (nm === 'WHIP_B_WIND') mirPose(P);
    } else if (nm === 'WHIP_A' || nm === 'WHIP_B') {
      // 抽出去：右肩往前送，尾巴沿著右邊繞到正前方，伸到最長
      P.twist = 0.5; P.lean = 0.9; P.hip = 0.5; P.hair = -0.9;
      P.arm = [{ e: [-2.8, -7.0, 21], h: [-5.2, -8.8, 19.5] }, { e: [3.8, 5.0, 22], h: [7.2, 2.0, 23] }];
      legs(lunge(P.hip));
      P.tail = [[-6.4, 5.8, 16], [1.4, 10.6, 19], [9.8, 8.6, 20.5], [15.8, 2.6, 20.5]];
      P.wing.sweep = 0.8; P.skirt.ph = 2.4; P.skirt.wide = 0.4; P.skirt.trail = 0.4;
      if (nm === 'WHIP_B') mirPose(P);
    } else if (nm === 'SWEEP_WIND') {
      // 橫掃的預備：身體轉到底、蹲低，尾巴甩到右後方
      P.twist = -0.95; P.lean = -0.2; P.bob = -1; P.hip = -0.8; P.hair = 1.2;
      P.arm = [{ e: [2.6, -4.6, 22], h: [4.2, 1.8, 23] }, { e: [-3.2, 7.4, 21], h: [-6.4, 8.8, 20] }];
      legs(lunge(P.hip));
      P.tail = [[-9, 4.4, 15], [-9.4, 11.6, 19], [-1.4, 15.9, 21]];
      P.wing.open += f2 ? 0 : 0.14; P.wing.sweep = -1.2; P.skirt.ph = 0.4; P.skirt.wide = 0.5;
    } else if (nm === 'SWEEP_MID') {
      // 轉到一半：雙臂張開，尾巴伸到右前方最遠的地方
      P.twist = 0.1; P.lean = 1.2; P.hair = -0.4;
      P.arm = [{ e: [-1.0, -7.8, 22], h: [-2.4, -11.0, 21] }, { e: [1.0, 7.4, 22], h: [3.6, 10.0, 21] }];
      legs([{ k: [1.6, -3.0, 7.4], a: [2.4, -4.6, 1.6], t: [5.0, -5.4, 0.8] }, { k: [-1.0, 3.0, 7], a: [-2.6, 4.8, 1.6], t: [-0.2, 5.8, 0.8] }]);
      P.tail = [[-5, 7, 16], [4, 12.4, 19.5], [11.4, 11.2, 20.5]];
      P.wing.open += f2 ? 0 : 0.2; P.wing.lift = 1; P.skirt.ph = 1.9; P.skirt.wide = 1.0;
    } else if (nm === 'SWEEP') {
      // 掃完：右肩整個轉到前面，尾巴掃到左前方
      P.twist = 1.0; P.lean = 0.8; P.hip = 0.6; P.hair = -1.4;
      P.arm = [{ e: [-3.2, -6.8, 21], h: [-6.0, -8.2, 20] }, { e: [4.2, 3.2, 22], h: [6.8, -3.0, 23] }];
      legs(lunge(P.hip));
      P.tail = [[-3, 6.4, 16], [6.4, 7, 19.5], [12, -2, 20.5], [9.0, -13, 20.5]];
      P.wing.open += f2 ? 0 : 0.14; P.wing.sweep = 1.0; P.skirt.ph = 3.3; P.skirt.wide = 0.8;
    } else if (nm === 'KISS' || nm === 'KISS_SEND') {
      // 飛吻：左手叉腰、右手到唇邊 → 手往前送出去（掌心朝上）；尾巴尖的愛心高高翹在左邊
      w = nm === 'KISS_SEND';
      P.twist = 0.12; P.hip = -1.0; P.lean = w ? 0.9 : 0.2; P.head.f = w ? 0.4 : 0.2; P.head.r = 0.3;
      P.arm = [armHip(-1), w ? { e: [6.2, 3.8, 24], h: [11.6, 1.6, 25.5] } : { e: [4.0, 5.2, 22], h: [6.0, 1.1, 28.8] }];
      legs([legPlant(-1, P.hip), legPlant(1, P.hip)]);
      P.tail = f2 ? [[-11, -1, 14], [-15.2, -4.6, 16], [-13.6, -10.6, 20], [-8.0 + (w ? 1.5 : 0), -12.4, 23]]
        : [[-9.5, -1, 13], [-14.2, -4.4, 15], [-13.8, -10.4, 24], [-8.0 + (w ? 1.5 : 0), -12.6, 31]];
      P.wing.open += w && !f2 ? 0.08 : 0; P.wing.lift = w ? 0.8 : 0; P.skirt.ph = w ? 2 : 1;
    } else if (nm === 'ABYSS') {
      // 往地上一指：右臂往前下方伸出去，左手揚在身後，尾巴貼著地面掃
      P.lean = 0.5; P.twist = 0.22;
      P.arm = [{ e: [-1.8, -7.0, 24], h: [-1.0, -9.4, 28] }, { e: [5.6, 4.6, 20], h: [10.6, 3.2, 16.5] }];
      P.point = true;
      legs(lunge(0));
      P.tail = [[-9, 2, 13], [-13.4, -1.2, 13], [-16.4, 2.2, 13]];
      P.wing.open += f2 ? 0 : 0.12; P.wing.lift = 0.8; P.skirt.ph = 2.7;
    } else if (nm === 'CHARGE') {
      // 粉紅慾望蓄力：抱在身前 → 半開 → 完全張開、仰頭；雙翼跟著慢慢張開，尾巴越翹越高
      legs([legPlant(-1, 0), legPlant(1, 0)]);
      if (i === 0) {
        P.arm = [{ e: [1.5, -5.9, 20], h: [5.2, 1.2, 21] }, { e: [1.5, 5.9, 20], h: [5.6, -1.0, 20] }]; P.head.f = -0.6;
        P.wing.open += f2 ? -0.16 : -0.1; P.tail = [[-8.6, 3.4, 13], [-10.4, 9, 15], [-5.4, 13, 19]]; P.skirt.wide = -0.6;
      } else if (i === 1) {
        P.arm = [{ e: [1.5, -6.8, 21], h: [4.8, -8.0, 22] }, { e: [1.5, 6.8, 21], h: [4.8, 8.0, 22] }];
        P.wing.open += f2 ? -0.06 : 0.06; P.tail = [[-9.4, 2, 13], [-13.6, 6, 16], [-10.6, 12.2, 22]]; P.skirt.ph = 1;
      } else {
        P.arm = [{ e: [0.4, -8.0, 22.5], h: [2.4, -11.6, 24.5] }, { e: [0.4, 8.0, 22.5], h: [2.4, 11.6, 24.5] }]; P.head.f = -0.8; P.head.tilt = 0.7; P.lean = -0.3;
        P.wing.open += f2 ? 0 : 0.26; P.wing.lift = 1.6; P.tail = [[-9.6, 0, 14], [-14, 0.8, 18], [-16.2, -0.6, 26]]; P.skirt.ph = 2; P.skirt.wide = 0.6;
      }
    } else if (nm === 'GATHER') {
      // 變身的前半：抱住自己、低頭、雙翼往前裹住身體，尾巴繞在腳邊
      P.bob = -1.5; P.head.down = 1; P.head.f = 0.4; P.eyes = null;
      P.arm = [{ e: [1.6, -5.6, 20], h: [5.0, 1.8, 21.5] }, { e: [1.6, 5.6, 20], h: [5.2, -1.6, 20.5] }];
      legs([legPlant(-1, 0), legPlant(1, 0)]);
      P.tail = [[-7.6, 5, 11], [-2.4, 10.4, 11], [5, 9.6, 13]];
      P.wing.wrap = 1; P.skirt.wide = -1.2;
    } else if (nm === 'BURST') {
      // 變身的後半：雙臂往兩邊甩開、仰頭，雙翼和裙襬張到最大，尾巴高高揚起
      P.lean = -0.6; P.head.f = -0.8; P.head.tilt = 1;
      P.arm = [{ e: [-0.5, -8.0, 25], h: [-1.4, -12.0, 29] }, { e: [-0.5, 8.0, 25], h: [-1.4, 12.0, 29] }];
      P.tail = [[-10, 0, 15], [-14, 1.6, 19], [-16.2, -1, 25]];
      P.wing.lift = 2.4; P.wing.sweep = 1.6; P.skirt.wide = 1.6; P.skirt.ph = 0.8;
    } else if (nm === 'PRIDE') {
      // 傲慢的指引：站得很挺、下巴抬高，左手叉腰，右手居高臨下地往前一指；雙翼高高往前張
      P.eyes = 'cold'; P.lean = -0.5; P.head.f = -1.0; P.head.tilt = 1;
      P.arm = [armHip(-1), { e: [6.0, 2.8, 24.5], h: [11.8, 0.7, 22.5] }]; P.point = true;
      P.tail = [[-9.5, 0, 14], [-13.6, 0, 15], [-17, 0, 18]];
      P.wing.sweep = 2.6; P.wing.lift = 2; P.skirt.wide = -0.3; P.skirt.ph = 0.6;
    } else if (nm === 'ENVY') {
      // 嫉妒的奪取：整個人往前探，雙手成爪往前抓，雙翼往後掠
      P.eyes = 'cold'; P.lean = 2.0; P.twist = 0.25; P.head.f = 0.4; P.claw = true; P.stream = 1;
      P.arm = [{ e: [5.0, -5.8, 22], h: [10.0, -4.6, 21.5] }, { e: [6.4, 4.2, 23], h: [12.4, 2.2, 22.5] }];
      P.tail = [[-9.5, -2, 14], [-13.2, 3, 14], [-16.2, -3, 14.5]];
      P.wing.open = 0.82; P.wing.sweep = -2.6; P.skirt.trail = 1.2; P.skirt.ph = 2.2;
    } else if (nm === 'MAW') {
      // 暴食的渴望：雙掌並在身前往前一推（巨口從兩掌之間射出去），上身往後仰一點
      P.lean = -0.3; P.head.f = -0.4;
      P.arm = [{ e: [5.0, -5.4, 23], h: [9.8, -2.8, 23.5] }, { e: [5.0, 5.4, 23], h: [9.8, 2.8, 23.5] }];
      P.tail = [[-10, 1, 14], [-14, -2, 16], [-15.6, 3, 21]];
      P.wing.lift = 1.2; P.wing.sweep = 0.6; P.skirt.ph = 1.3; P.skirt.wide = 0.3;
    } else if (nm === 'SWAP') {
      // 換技能組的轉身：背過身去、雙翼裹起來、裙襬甩開 → 轉回來、雙翼甩開
      if (i === 0) {
        P.spin = 2.5; P.twist = 0.5; P.arm = [armCross(-1), armCross(1)]; P.eyes = null; P.head.down = 0.5; P.hair = 1.6;
        P.tail = [[-6.4, 7, 14], [2, 11.4, 16], [9.6, 9.4, 18]];
        P.wing.wrap = 0.75; P.skirt.wide = 1.2; P.skirt.ph = 2.6;
      } else {
        P.spin = -0.7; P.twist = -0.3; P.arm = [{ e: [-0.6, -7.6, 22], h: [0.6, -10.8, 20] }, { e: [-0.6, 7.6, 22], h: [0.6, 10.8, 20] }]; P.hair = -1.6;
        P.tail = [[-7, -6.4, 14], [-13, -7, 16], [-15.6, -1.6, 19]];
        P.wing.lift = 1.4; P.wing.sweep = 0.8; P.skirt.wide = 0.9; P.skirt.ph = 4.2;
      }
    } else if (nm === 'AIR') {
      P.eyes = 'cold';
      if (i === 0) {                                   // 躍起：雙臂、雙翼高舉
        P.arm = [{ e: [1.4, -6.4, 26], h: [3.4, -8.2, 30.5] }, { e: [1.4, 6.4, 26], h: [3.4, 8.2, 30.5] }];
        P.tail = [[-9.6, 0, 13], [-12.6, 0, 12], [-15, 0, 11]];
        P.wing.lift = 2.6; P.wing.sweep = 2.8; P.skirt.wide = -1.0;
      } else if (i === 1) {                            // 最高點：右拳拉到腦後，左手指著落點
        P.lean = -0.5; P.twist = -0.3; P.head.tilt = 0.4;
        P.arm = [{ e: [5.0, -3.8, 24], h: [10.0, -1.6, 23] }, { e: [-2.8, 7.0, 27], h: [-3.6, 5.0, 32.5] }];
        P.tail = [[-10, 2, 14], [-14, -1, 15], [-17, 1.6, 16]];
        P.wing.lift = 1.2; P.skirt.wide = 0.8; P.skirt.ph = 1.4;
      } else {                                         // 俯衝：上身壓到最前面，右拳往前砸，雙翼往後掠
        P.lean = 3.0; P.twist = 0.3; P.head.f = 0.6; P.stream = 1.4;
        P.arm = [{ e: [-3.2, -6.4, 22], h: [-7.4, -7.4, 21] }, { e: [7.0, 3.4, 22], h: [12.6, 1.2, 19.5] }];
        P.tail = [[-10.6, 0, 15], [-14.6, 0, 15], [-17.4, 0, 15]];
        P.wing.open = 0.6; P.wing.sweep = -3.6; P.skirt.trail = 1.8; P.skirt.ph = 0.5;
      }
    }
    return P;
  }

  // ---------------------------------------------------------------- 雙翼：收攏、完全展開、往前裹住身體三種擺法（右翼；左翼是鏡像），照 open / wrap 在中間取
  // w = 翼的手腕（模型單位）；t = 四根指骨的尖（像素，從最外面那一根數到最靠背的）
  var WING_FOLD = { w: [-3.2, 4.4, 27], t: [[-8.5, 8.6, 23], [-11.6, 6.4, 22], [-12.2, 3.6, 21], [-9.6, 1.6, 20.5]] };
  var WING_FULL = { w: [-1.6, 8.6, 28], t: [[2.0, 20.2, 25], [-6.6, 19.4, 24], [-12.2, 14.4, 23], [-11.6, 6.4, 22]] };
  var WING_WRAP = { w: [-1.0, 6.2, 27], t: [[7.4, 6.4, 24], [4.2, 10.2, 23], [-2.4, 10.8, 22], [-7.4, 6.8, 21]] };
  function wingOf(Wg) {
    var o = clamp(Wg.open, 0, 1), wr = clamp(Wg.wrap || 0, 0, 1), k = 0.35 + o * 0.65, i;
    var w = v3(v3(WING_FOLD.w, WING_FULL.w, o), WING_WRAP.w, wr), t = [];
    for (i = 0; i < 4; i++) {
      var q = v3(v3(WING_FOLD.t[i], WING_FULL.t[i], o), WING_WRAP.t[i], wr);
      q[0] += (Wg.sweep || 0) * (1 - wr) * k * [1, 0.7, 0.35, 0.1][i];           // 掠：越外面的指骨動得越多
      q[2] += (Wg.lift || 0) * (1 - wr) * [1, 0.8, 0.5, 0.2][i];
      var d = Math.sqrt(q[0] * q[0] + q[1] * q[1]);                              // 翼尖不能伸出格子：離中心太遠就拉回來
      if (d > RMAX - 0.4) { q[0] *= (RMAX - 0.4) / d; q[1] *= (RMAX - 0.4) / d; }
      t.push(PXU(q));
    }
    return { w: w, t: t };
  }

  // ---------------------------------------------------------------- 畫一格
  function draw(F, C, P, info) {
    var f2 = P.form === 2, ct = Math.cos(P.twist), st = Math.sin(P.twist), i, s;
    F.sc = Math.cos(P.spin || 0); F.ss = Math.sin(P.spin || 0);
    // 上半身的點：照高度往前傾（lean）、照 twist 轉、上下移（bob）；越靠近腰越跟著屁股擺（hip）
    function U(p) {
      var k = clamp((p[2] - 13) / 10, 0, 1.25), f = p[0] * ct + p[1] * st, r = -p[0] * st + p[1] * ct;
      return [f + P.lean * k, r + P.hip * (1 - clamp((p[2] - 13) / 9, 0, 1)), p[2] + P.bob];
    }
    var hip = P.hip, HIPC = [-1.6, hip, 12.5];

    // ---- 腿、長靴（第一型態）：大腿上半截是皮膚（高衩），過膝的黑長靴，靴口一顆金扣。平常藏在身體底下，邁步才伸出來
    if (P.leg) for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var G = P.leg[i], hj = [-1.2, hip + s * 1.9, 12];
      F.tube(hj, G.k, 1.75, 1.45, function (t) { return t < 0.45 ? C.skin : C.boots; }, 2 + i);
      F.tube(G.k, G.a, 1.4, 1.05, C.boots, 2 + i);
      F.tube(G.a, G.t, 1.15, 0.5, C.boots, 4 + i);
      var bk = v3(hj, G.k, 0.56); F.dot([bk[0], bk[1], bk[2] + 1.6], C.gold, 91, 0.4);
    }
    if (!f2) {
      // ---- 屁股：束身衣的下半截
      F.ball(HIPC, [3.2, 3.9, 3.6], C.leather, 6);
    } else {
      // ---- 禮裝的裙襬（第二型態）：從腰往下張開的一大片，黑紫相間、下襬一圈金邊；下襬是波浪形的，往後飄的時候後面拖得比較長
      var SK = P.skirt, sc0 = [-1.4 - SK.trail * 0.6 + P.lean * 0.2, hip, 0], nA = 200, nT = 34, j;
      for (i = 0; i < nA; i++) {
        var a = i / nA * 6.2832, cA = Math.cos(a), sA = Math.sin(a), wv = Math.sin(5 * a + SK.ph);
        var Rh = (9.2 + SK.wide) * (1 + 0.08 * wv) + (cA < 0 ? -cA * SK.trail * 2.4 : 0), hu = 4.4 + 1.2 * wv, panel = (Math.floor(a / 6.2832 * 12 + 0.5) % 3) !== 0;
        var rp = 0.5 * Math.cos(5 * a + SK.ph), nn = norm([cA * 0.6 - sA * rp, sA * 0.6 + cA * rp, 0.8]);
        for (j = 0; j <= nT; j++) {
          var tt = j / nT, rr = 3.0 + (Rh - 3.0) * Math.pow(tt, 0.8);
          F.put([sc0[0] + cA * rr, sc0[1] + sA * rr * 0.94, 17 - (17 - hu) * tt], tt > 0.88 ? C.trim : (panel ? C.gown : C.gownK), nn, 7);
        }
      }
    }

    // ---- 尾巴：從尾椎往後拖，尾端一顆愛心（尾端離中心太遠會把愛心擠出格子：整條往回縮）
    var TR = [-4.4, hip, 13.5], lastPx = P.tail[P.tail.length - 1], rad = Math.sqrt(lastPx[0] * lastPx[0] + lastPx[1] * lastPx[1]), lim = RMAX - HEART, tk = rad > lim ? lim / rad : 1;
    var tpts = [TR].concat(P.tail.map(function (p) { var q = PXU([p[0] * tk, p[1] * tk, p[2]]); q[1] += hip * 0.5; return q; })), last = tpts[tpts.length - 1];
    var td = F.rope(tpts, 0.62, 0.45, C.tail, 8), th2 = norm([td[0], td[1], 0]), hw = HEART / SCL;
    var hc = along(last, th2, hw * 0.5);
    F.heart([hc[0], hc[1], hc[2] + 0.6], th2, hw, C.heart, C.heartL, 9);
    info.tail = hc;

    // ---- 軀幹：束身衣（第二型態換成禮裝的上身）；背上開一個 V 字，露出背，兩條交叉的綁帶；後腰一條金鍊
    var T0 = U([-1.0, 0, 20]), TF = 3.8, TRr = 4.5, body = f2 ? C.gownK : C.leather;
    F.ball(T0, [TF, TRr, 5.2], function (n, Pp) {
      var lf = (Pp[0] - T0[0]) * ct - (Pp[1] - T0[1]) * st, lr = Math.abs((Pp[0] - T0[0]) * st + (Pp[1] - T0[1]) * ct);
      if (lf < 0.2 && lr < 2.9 + lf * 0.55) return C.skin;
      if (f2 && lf < -1.0 && lr > 2.2 + lf * 0.3) return C.gown;
      return body;
    }, 10);
    F.line(U([-1.4, -1.7, 25.4]), U([-4.0, 1.0, 24.2]), f2 ? C.trimD : C.lace, 93, 0.3); F.line(U([-1.4, 1.7, 25.4]), U([-4.0, -1.0, 24.2]), f2 ? C.trimD : C.lace, 93, 0.3);
    for (i = -2; i <= 2; i++) F.dot(U([-4.55 + Math.abs(i) * 0.22, i * 1.15, 22.4]), (i & 1) ? (f2 ? C.trimF : C.gold) : (f2 ? C.trimL : C.goldL), 91, 0.6);
    // 肩膀
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.ball(U([-0.6, s * 4.6, 22.2]), [1.7, 1.7, 1.5], C.skin, 12 + i);
    }

    // ---- 手臂：過肘的長手套（第一型態黑色皮革、第二型態黑紫），手套口一圈金邊；上臂露在外面
    var hands = [];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var A = P.arm[i], sh = U([-0.6, s * 4.7, 22.6]), el = U(A.e), ha = U(A.h);
      var glove = f2 ? C.gloveK : C.glove;
      F.tube(sh, el, 1.2, 1.1, function (t) { return t > 0.5 && t < 0.72 ? C.trim : (t >= 0.72 ? glove : C.skin); }, 14 + i);
      F.tube(el, ha, 1.1, 0.95, function (t) { return !f2 && t > 0.66 && t < 0.86 ? C.trim : glove; }, 14 + i);      // 第一型態：手腕一圈金環
      F.ball(ha, [1.25, 1.25, 1.15], glove, 16 + i);
      hands.push(ha);
      var fd = norm(sub(ha, el)), fs = norm([-fd[1], fd[0], 0]);
      if (P.claw) for (var c = -1; c <= 1; c++) F.tube(along(ha, fs, c * 0.9), add(along(ha, fd, 2.3), scl(fs, c * 1.7)), 0.55, 0.15, glove, 16 + i);      // 張開的爪
      if (P.point && i === P.main) F.tube(ha, along(ha, fd, 2.4), 0.6, 0.2, glove, 16 + i);                                                       // 伸出去的食指
    }
    info.hand = P.claw || P.point ? along(hands[P.main], norm(sub(hands[P.main], U(P.arm[P.main].e))), 2) : hands[P.main];

    // ---- 雙翼：從肩胛骨長出來。一根臂骨到「手腕」，四根指骨從手腕散開，中間是翼膜（外緣往裡凹成一個一個弧）
    var Wg = wingOf(P.wing);
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      var flip = function (p) { return U([p[0], p[1] * s, p[2]]); }, root = flip([-3.2, 2.0, 22.6]), wr = flip(Wg.w), tips = Wg.t.map(flip), inner = flip([-5.4, 1.1, 20.5]), kf;
      for (kf = 0; kf < 4; kf++) {
        var Bp = kf < 3 ? tips[kf + 1] : inner, mA = f2 ? C.wing2A : C.wingA, mB = f2 ? C.wing2B : C.wingB;
        (function (pa) { F.fan(wr, tips[kf], Bp, function (sv, tv) { return tv > 0.88 ? (f2 ? C.wing2E : C.wingE) : pa; }, 20 + i, kf < 3 ? 0.24 : 0.08); })((kf & 1) ? mB : mA);
      }
      F.fan(root, wr, inner, function () { return f2 ? C.wing2B : C.wingB; }, 20 + i, 0);    // 臂骨和背之間的那一片
      F.line(root, wr, C.bone, 96, 0.5);
      F.line(wr, tips[0], C.bone, 96, 0.5);                                                // 前緣那一根指骨
      for (kf = 0; kf < (f2 ? 3 : 1); kf++) F.dot([tips[kf][0], tips[kf][1], tips[kf][2] + 0.4], f2 ? C.trimF : C.boneL, 91, 0.8);      // 指骨的尖（第二型態鑲金）
      F.dot([wr[0], wr[1], wr[2] + 0.4], f2 ? C.trimL : C.goldL, 91, 0.8);                  // 手腕上的爪
      info[i ? 'wingR' : 'wingL'] = tips[0];
    }

    // ---- 頭：位置跟著上半身動，臉永遠朝正前方
    var hd = P.head, hb = U([1.6, 0, 29.6]), HC = [hb[0] + hd.f, hb[1] + hd.r, hb[2]], dn = hd.down || 0;
    function H(f, r, u) { return [HC[0] + f, HC[1] + r, HC[2] + u]; }
    if (!f2) {
      // 第一型態：一束頭髮搭在左肩前面
      F.rope([H(-1.2, -2.8, -0.4), U([1.2, -5.2 + P.hair * 0.3, 24.8]), U([4.0, -4.6 + P.hair * 0.6, 21.8])], 1.5, 0.5, C.hairL, 31);
    } else {
      // 第二型態：頭髮放下來，長長地往後飄
      var hs = P.hair, sm = P.stream || 0;
      F.rope([H(-2.4, 0, 0), U([-6.0 - sm * 0.8, hs * 0.6, 27]), U([-9.0 - sm * 1.6, hs * 1.5, 25]), U([-11.0 - sm * 2.2, hs * 2.4, 24])], 2.4, 0.5, function (t) { return t > 0.72 ? C.hairL : C.hair; }, 31);
    }
    // 尖耳：往後外方伸出去，左耳一顆金耳環
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; F.tube(H(-0.4, s * 3.1, -0.6), H(-3.2, s * 5.2, 0), 1.0, 0.15, C.skin, 32); }
    F.dot(H(-1.6, -4.3, 0.8), C.gold, 91, 0.8);
    // 頭：前面是臉（額頭、鼻子），其餘是頭髮；低頭的時候只看得到頭頂
    var faceAt = 0.5 - hd.tilt * 0.7 + dn * 4;
    F.ball(HC, [3.7, 3.5, 3.3], function (n, Pp) {
      var lf = Pp[0] - HC[0], lr = Math.abs(Pp[1] - HC[1]);
      return lf > faceAt + lr * lr * 0.12 && lr < 2.3 ? C.skin : C.hair;
    }, 33);
    if (dn < 0.4) {
      var ef = 2.0 - hd.tilt * 0.2, ec = P.eyes === 'cold' ? C.eyeCold : C.eye;
      info.eyeP = [H(ef, -1.3, 0), H(ef, 1.3, 0)];
      if (P.eyes) { F.dot(H(ef, -1.3, 1.6), ec, PID_EYE, 2.5); F.dot(H(ef, 1.3, 1.6), ec, PID_EYE, 2.5); }
      F.dot(H(3.45 - hd.tilt * 0.1, 0, 0.2), C.lips, 94, 1.5);                               // 嘴唇
    }
    // 角
    if (!f2) {
      // 第一型態：一對從頭頂兩側往外、再往前彎的角
      for (i = 0; i < 2; i++) {
        s = i ? 1 : -1;
        F.rope([H(-1.4, s * 2.4, 2.4), H(-2.2, s * 4.4, 4.2), H(-0.8, s * 5.7, 4.8), H(1.4, s * 5.5, 4.6)], 0.78, 0.25, function (t) { return t > 0.72 ? C.hornL : C.horn; }, 34 + i);
      }
    } else {
      // 第二型態：角長成一圈王冠——前面一對往前彎的長角、後面三根往後翹的角，角尖都是金的，底下一道金箍
      for (i = 0; i < 2; i++) {
        s = i ? 1 : -1;
        F.rope([H(-1.2, s * 2.3, 2.4), H(-2.0, s * 4.8, 4.4), H(0.2, s * 6.6, 5.2), H(3.4, s * 6.2, 5.0)], 1.0, 0.3, function (t) { return t > 0.74 ? C.trim : C.horn; }, 34 + i);      // 前面那一對：比第一型態長
        F.tube(H(-2.2, s * 2.0, 2.4), H(-5.6, s * 4.6, 5.0), 0.8, 0.2, function (t) { return t > 0.66 ? C.trim : C.horn; }, 34 + i);                                               // 後面那一對
      }
      F.tube(H(-2.8, 0, 2.6), H(-6.2, 0, 5.4), 0.8, 0.2, function (t) { return t > 0.66 ? C.trim : C.horn; }, 36);                                                                  // 正後方一根
      for (i = 0; i < 20; i++) { var ga = i / 20 * 6.2832; if (Math.cos(ga) > 0.3 && dn < 0.4) continue; F.dot(H(Math.cos(ga) * 2.9 - 0.6, Math.sin(ga) * 2.7, 2.0), (i & 1) ? C.trimF : C.trimD, 91, 0.6); }      // 金箍（臉前面那一段不畫）
    }
    info.head = HC;
  }

  var infoLast = null, lastLook = null;
  /*
   * 產生整張圖集。回傳的 data 是 RGBA（寬 POSES × 48、高 8 × 48）。
   */
  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), head = [], infoAll = [], oob = 0, dir, pose, base, k, x, y, i, j, q;
    for (dir = 0; dir < 8; dir++) { head.push(new Array(POSES)); infoAll.push(new Array(POSES)); }
    for (pose = 0; pose < POSES; pose++) for (base = 0; base < 2; base++) {
      var th0 = base * Math.PI / 4, F = new Frame(th0), P = poseOf(FRAMES[pose]), info = { head: null, eyeP: null, hand: null, tail: null, wingL: null, wingR: null };
      draw(F, C, P, info);
      oob += F.oob;
      // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗，才分得出頭、肩膀、翼和尾巴
      var shade = new Uint8Array(N);
      for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
        i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
        var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
        for (q = 0; q < 4; q++) { j = nb[q]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.d[j] - F.d[i] > 2.6) shade[i] = 1; }
      }
      // 眼睛有沒有露出來（被手、角蓋住就不算）
      var eyes = null;
      if (info.eyeP && P.eyes) {
        var e0 = F.px(info.eyeP[0]), e1 = F.px(info.eyeP[1]);
        var seen = function (e) { return e[0] >= 0 && e[1] >= 0 && e[0] < CELL && e[1] < CELL && F.p[e[1] * CELL + e[0]] === PID_EYE; };
        if (seen(e0) || seen(e1)) eyes = [e0, e1];
      }
      var pts = { head: F.px(info.head), hand: F.px(info.hand), tail: F.px(info.tail), wingL: F.px(info.wingL), wingR: F.px(info.wingR) };
      // 這一張轉 0°、90°、180°、270° 就是四個方向：像素一格對一格搬過去，光照那個方向重新算
      for (k = 0; k < 4; k++) {
        dir = base + k * 2;
        var cs = Math.cos(k * Math.PI / 2), sn = Math.sin(k * Math.PI / 2), tcs = Math.cos(th0), tsn = Math.sin(th0);
        var rot = function (p) { var X = p[0], Y = p[1], t; for (var n = 0; n < k; n++) { t = X; X = CELL - 1 - Y; Y = t; } return [clamp(X, 0, CELL - 1), clamp(Y, 0, CELL - 1)]; };
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x;
          var on = F.d[i] > -1e8, edge = !on && ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8));
          if (!on && !edge) continue;
          var X = x, Y = y, t0, n0;
          for (n0 = 0; n0 < k; n0++) { t0 = X; X = CELL - 1 - Y; Y = t0; }
          var o = ((dir * CELL + Y) * w + pose * CELL + X), o4 = o * 4, c;
          if (on) {
            var pal = F.pal[i], sk = 1;
            if (pal.fix) c = pal;
            else {
              // 表面的方向先轉到這一張的畫面上（th0），再多轉 k × 90°
              var sx = F.nx[i] * tcs - F.ny[i] * tsn, sy = F.nx[i] * tsn + F.ny[i] * tcs, l = (sx * cs - sy * sn) * LX + (sx * sn + sy * cs) * LY + F.nz[i] * LZ;
              c = pal[l > 0.9 ? 3 : (l > 0.5 ? 2 : (l < 0.05 ? 0 : 1))];
              if (shade[i]) sk = pal.sh || 0.56;
            }
            data[o4] = c[0] * sk; data[o4 + 1] = c[1] * sk; data[o4 + 2] = c[2] * sk; data[o4 + 3] = 255; solid[o] = 1;
          } else { data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o] = 1; }
        }
        var out = { head: rot(pts.head), eyes: eyes ? [rot(eyes[0]), rot(eyes[1])] : null, hand: rot(pts.hand), tail: rot(pts.tail), wingL: rot(pts.wingL), wingR: rot(pts.wingR) };
        head[dir][pose] = out.head; infoAll[dir][pose] = out;
      }
    }
    infoLast = infoAll; lastLook = look;
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, float: FLOAT, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, cig: null, oob: oob };
  }

  /*
   * 狀態 → 姿勢編號。s 的欄位都可以不給：
   *   form   1 | 2                第幾型態（預設 1）
   *   set    0 | 1                現在第幾套技能組：0 = 嫵媚的站姿與走姿，1 = 冷冽的（只有第二型態有冷冽的姿勢；第一型態照嫵媚的畫）
   *   t      秒                   動畫時鐘（站著的呼吸／尾巴擺動、走路循環照它算）
   *   moving true | false
   *   swing  null | { step: 0|1|2, k: 0~1 }   尾鞭揮擊中：第幾段、這一下從出手到收招的進度（前 30% 是預備；第 3 段 30% ~ 55% 是轉到一半）
   *   cast   null | { kind, k: 0~1 }          短的施放動作：'kiss'（前 40% 手在唇邊）、'abyss'、'pride'、'envy'、'maw'、'swap'（前一半背過身）、
   *                                           'stage'（升階變身：前 40% 抱住自己，之後甩開——甩開的那一格一定是第二型態；from = 變身前是第幾型態，不給就照 form）
   *   charge null | 0~1           粉紅慾望蓄力中（雙臂慢慢張開，三格）
   *   air    null | 0~1           暴怒的粉碎滯空中（0 起跳 → 1 俯衝落地前，三格）
   * 幾個同時給的時候：變身 > 滯空 > 其他施放 > 蓄力 > 揮擊 > 移動 > 站著。
   * 第一型態沒有的動作（pride / envy / maw / swap / 滯空）挑最接近的頂著：pride、envy → 往地上一指，maw → 飛吻送出去，滯空 → 雙臂張開，swap → 照常站著或走。
   */
  function pick(s) {
    s = s || {};
    var f2 = s.form === 2, B = f2 ? POSE.F2 : 0, t = +s.t || 0, k, c = s.cast;
    function num(v) { return typeof v === 'number' && isFinite(v); }
    if (c && c.kind === 'stage') { k = num(c.k) ? c.k : 0; return k < 0.4 ? ((c.from || s.form) === 2 ? POSE.F2 : 0) + POSE.GATHER : POSE.BURST; }
    if (num(s.air)) return f2 ? POSE.AIR + (s.air < 0.3 ? 0 : (s.air < 0.65 ? 1 : 2)) : POSE.CHARGE + 2;
    if (c && c.kind) {
      k = num(c.k) ? c.k : 0;
      if (c.kind === 'kiss') return B + (k < 0.4 ? POSE.KISS : POSE.KISS_SEND);
      if (c.kind === 'abyss') return B + POSE.ABYSS;
      if (c.kind === 'pride') return f2 ? POSE.PRIDE : POSE.ABYSS;
      if (c.kind === 'envy') return f2 ? POSE.ENVY : POSE.ABYSS;
      if (c.kind === 'maw') return f2 ? POSE.MAW : POSE.KISS_SEND;
      if (c.kind === 'swap' && f2) return POSE.SWAP + (k < 0.5 ? 0 : 1);
    }
    if (num(s.charge)) return B + POSE.CHARGE + (s.charge < 0.34 ? 0 : (s.charge < 0.67 ? 1 : 2));
    if (s.swing) {
      k = num(s.swing.k) ? s.swing.k : 1;
      if (s.swing.step === 2) return B + (k < 0.3 ? POSE.SWEEP_WIND : (k < 0.55 ? POSE.SWEEP_MID : POSE.SWEEP));
      if (s.swing.step === 1) return B + (k < 0.3 ? POSE.WHIP_B_WIND : POSE.WHIP_B);
      return B + (k < 0.3 ? POSE.WHIP_A_WIND : POSE.WHIP_A);
    }
    var cold = f2 && s.set === 1;
    if (s.moving) return (cold ? POSE.COLD_FLOAT : B + POSE.WALK) + (Math.floor(t * (f2 ? 5 : 7)) & 3);
    return cold ? POSE.COLD + (Math.floor(t * 1.4) & 1) : B + POSE.IDLE + (Math.floor(t * 2.6) & 3);
  }

  var api = { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, FLOAT: FLOAT, POSES: POSES, POSE: POSE, FRAMES: FRAMES };
  // info[方向][姿勢]：每一格裡頭、眼睛、手、尾巴尖、翼尖的位置（只跟姿勢有關、跟顏色無關；還沒 build 過就先算一次）
  Object.defineProperty(api, 'info', { enumerable: true, get: function () { if (!infoLast) build(lastLook || {}); return infoLast; } });
  return api;
});
