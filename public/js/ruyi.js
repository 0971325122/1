/*
 * PIXEL ARENA - 如意的角色圖（V0.68，角色資料 look.head = 'ruyi' ＋ look.tall；角色「如意」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   一團人形的光。全身只有一種白，沒有五官、衣服、線條、明暗；認得出是人，靠的只有輪廓——
 *   頭在前面、細細的脖子、肩膀、兩條鬆鬆張開的手臂、收窄的腰、拖在後面的兩條腿（它是飄著走的，身體往前傾，所以從正上方看得到全身）。
 *   輪廓外面一圈柔光：最裡面是淡藍白，往外兩階越來越淡、也越來越藍，所以在淺色的地面上邊緣照樣看得出來。
 * 做法：身體拆成一節一節的膠囊（兩頭可以不一樣粗），每個姿勢擺好骨架、轉到八個方向，再算每個像素離輪廓多遠——裡面 = 白、外面照距離 = 第幾階的光。
 * 每一格都是重新擺、重新算的，不是把同一張圖平移、縮放。沒有打光，所以每個方向是同一個輪廓轉過去的。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Ruyi.build(look) 回傳（格式和 PA.Lunar.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid（只有身體，不含光）, head[方向][姿勢],
 *     info[方向][姿勢] = { head 頭的中心, chest 胸口（光從這裡裂開）, hands [左, 右], feet [左, 右], cracks 裂縫的末端 [[x, y] …]（只有肝腸寸斷的姿勢有） } }
 * 座標：f 往前、r 往右（單位 = 像素）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：skin 身體的白、trim 最裡面那一階的光、glow 外面兩階的光、accent 裂縫。
 * 另外 PA.Ruyi.down(look, dead) 回傳倒地的小圖 { w: 20, h: 14, data }。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Ruyi = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 48, AX = 24, AY = 24, TAU = Math.PI * 2;
  var UP = 0, LIFT = 13, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   站著 4（浮著，手臂和腿像在水裡一樣慢慢飄）　移動 8（身體更往前傾，兩條腿一前一後地擺成波浪）
   *   丟東西 3（收、甩、回）　如意寶珠 4（雙手合在胸前、往兩邊打開、舉開、收）
   *   高山流水擋下 2（縮一下、舒開）　斷弦 2（伯牙絕弦觸發：身體一震、手垂下來）
   *   肝腸寸斷 6（從胸口裂開：一道、三道、七道，然後一塊一塊往外散）　倒下 5（散成一團光，越來越小）
   */
  var POSE = { IDLE: 0, MOVE: 4, THROW: 12, PEARL: 15, EASE: 19, SNAP: 21, SEVER: 23, FALL: 29 }, POSES = 34;
  var GLOW = [0.95, 1.95, 3.1], ALPHA = [232, 168, 96];      // 三階光：離輪廓多遠以內、多不透明

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function colorsOf(look) {
    look = look || {}; var glow = hex(look.glow || '#8fb6e6'), rim = hex(look.trim || '#dcebff');
    return { body: hex(look.skin || '#ffffff'), rim: [rim, mix(rim, glow, 0.85), mix(glow, [40, 66, 116], 0.55)], crack: hex(look.accent || '#9cc4f4') };
  }

  // ---------------------------------------------------------------- 骨架
  // 預設的樣子；每個姿勢改其中幾個點。左手 L、右手 R：[手肘, 手]；腿：[膝, 腳]
  function poseOf(i) {
    var P = { head: [10.4, 0], sh: 5.5, twist: 0, hip: [-4.4, 0], L: [[-1.4, -9.6], [-7, -8.6]], R: [[-1.4, 9.6], [-7, 8.6]], LL: [[-10.2, -2.6], [-17, -2.9]], RL: [[-10.2, 2.6], [-17, 2.9]], k: 1, parts: 0, crack: 0, cw: 0.62, fade: 0, seed: i }, w, a, s, c;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i < POSE.MOVE) {
      a = i / 4 * TAU; s = Math.sin(a); c = Math.cos(a);
      set({ head: [10.4 + s * 0.35, c * 0.3], L: [[-1.4 + s * 0.4, -9.6 - c * 0.4], [-7 + s * 0.8, -8.8 - c * 0.9]], R: [[-1.4 - c * 0.4, 9.6 + s * 0.4], [-7 - c * 0.8, 8.8 + s * 0.9]], LL: [[-10.2, -2.6 - s * 0.3], [-16.8 - c * 0.7, -2.9 - s * 0.6]], RL: [[-10.2, 2.6 - c * 0.3], [-16.8 + s * 0.7, 2.9 - c * 0.6]] });
    } else if (i < POSE.THROW) {                            // 飄著走：波浪從肩膀傳到腳，手臂往後收
      w = i - POSE.MOVE; a = w / 8 * TAU; s = Math.sin(a); c = Math.cos(a);
      set({ head: [11.6, -s * 0.5], twist: s * 0.1, hip: [-4.6, s * 0.7], L: [[-2.2 + s * 1.1, -8.9], [-8.2 + s * 2.2, -8 - c * 0.7]], R: [[-2.2 - s * 1.1, 8.9], [-8.2 - s * 2.2, 8 - c * 0.7]],
        LL: [[-10.8 + c * 0.6, -1.7 + c * 1.1], [-17.8 + s * 1.5, -1.3 - s * 1.9]], RL: [[-10.8 - c * 0.6, 1.7 + c * 1.1], [-17.8 - s * 1.5, 1.3 - s * 1.9]] });
    } else if (i < POSE.PEARL) {                            // 丟東西：右手往後收 → 甩到前面 → 回來
      w = i - POSE.THROW; set([{ twist: 0.42, R: [[-3.4, 10.6], [-7.4, 14]], L: [[3.6, -9], [8, -8.8]] }, { twist: -0.5, head: [11.2, -0.6], R: [[6.4, 7.8], [14, 5.2]], L: [[-4, -8.4], [-8.4, -8]] }, { twist: -0.2, R: [[4.4, 9.2], [9.4, 9.6]], L: [[-2.4, -9], [-6.6, -9.4]] }][w]);
    } else if (i < POSE.EASE) {                             // 如意寶珠：雙手在胸前合攏 → 往兩邊打開 → 舉到最開 → 收
      w = i - POSE.PEARL; set([{ head: [10.8, 0], L: [[3.2, -8.4], [5.4, -3.2]], R: [[3.2, 8.4], [5.4, 3.2]] }, { L: [[5, -9.4], [10.6, -9.4]], R: [[5, 9.4], [10.6, 9.4]] }, { head: [10, 0], L: [[2.6, -11], [6.2, -16.4]], R: [[2.6, 11], [6.2, 16.4]], LL: [[-9.2, -3.2], [-13.8, -4]], RL: [[-9.2, 3.2], [-13.8, 4]] }, { L: [[0.4, -10.4], [-1, -14.2]], R: [[0.4, 10.4], [-1, 14.2]] }][w]);
    } else if (i < POSE.SNAP) {                             // 高山流水：水一樣地讓過去
      w = i - POSE.EASE; set(w ? { head: [10.8, -0.8], twist: -0.2, L: [[-2, -10], [-5.6, -13]], R: [[2, 9.8], [0.6, 13.6]] } : { head: [9.4, 0.9], twist: 0.26, L: [[1.4, -8.6], [-1.6, -11]], R: [[-3, 8.2], [-7.4, 8]] });
    } else if (i < POSE.SEVER) {                            // 斷弦：肩膀一縮、頭低下去 → 兩手垂到後面
      w = i - POSE.SNAP; set(w ? { head: [8.8, 1.4], sh: 5, L: [[-3, -8.2], [-9, -8.6]], R: [[-3, 8.2], [-9, 8.6]] } : { head: [11.2, -1], sh: 6.2, twist: -0.16, L: [[1, -10.4], [-0.6, -14]], R: [[1, 10.4], [-0.6, 14]] });
    } else if (i < POSE.FALL) {                             // 肝腸寸斷：胸口往外裂，碎片被光推開
      w = i - POSE.SEVER; var o = [0, 0.3, 0.65, 0.85, 1, 1][w];
      set({ head: [10.4 - o, 0], L: [[1.4 + o * 1.4, -9.8 - o * 0.6], [1 + o * 3, -13.6 - o * 1.6]], R: [[1.4 + o * 1.4, 9.8 + o * 0.6], [1 + o * 3, 13.6 + o * 1.6]], LL: [[-9.8, -3.2 - o], [-15.6, -4 - o * 2]], RL: [[-9.8, 3.2 + o], [-15.6, 4 + o * 2]], crack: [1, 3, 5, 7, 7, 7][w], parts: [0, 0, 0, 1, 2.6, 4.4][w], k: [1, 1, 1, 1, 0.94, 0.84][w], cw: [0.62, 0.62, 0.7, 0.95, 1.25, 1.7][w] });
    } else {                                                // 倒下：往後一仰，輪廓散開、縮小
      w = i - POSE.FALL; set([{ head: [8, 1.8], twist: 0.3, L: [[4, -9.6], [8.6, -12.4]], R: [[1, 10], [3.4, 14.2]] }, { head: [6.8, 2.8], twist: 0.42, hip: [-4, -1], L: [[2, -10], [4, -14.4]], R: [[-2, 9.6], [-5, 13]], LL: [[-8.6, -4], [-12.4, -6.8]], RL: [[-9, 2], [-14, 3]] }, {}, {}, {}][w]);
      if (w >= 2) set({ head: [6.4, 3], twist: 0.46, hip: [-4, -1.2], L: [[1.4, -10], [3, -14.4]], R: [[-2.4, 9.4], [-6, 12.4]], LL: [[-8.4, -4.4], [-11.8, -7.8]], RL: [[-9, 2], [-14, 3.4]], k: [0, 0, 0.94, 0.84, 0.7][w], parts: [0, 0, 0.6, 1.6, 2.6][w], fade: [0, 0, 0.22, 0.5, 0.78][w] });
    }
    return P;
  }
  // 姿勢 → 一節一節的膠囊 [x0, y0, x1, y1, 前端半徑, 後端半徑, 第幾塊]（塊 = 散開時往哪個方向飛）
  function bonesOf(P) {
    var ct = Math.cos(P.twist), st = Math.sin(P.twist), k = P.k, B = [];
    function T(f, r) { return [f * ct - r * st, f * st + r * ct]; }
    function seg(a, b, ra, rb, id) { B.push([a[0], a[1], b[0], b[1], ra * k, rb * k, id]); }
    var sl = T(1.4, -P.sh), sr = T(1.4, P.sh), chest = [1, 0], h = P.hip;
    seg(P.head, [P.head[0] - 0.5, P.head[1]], 3.3, 3.1, 0); seg([P.head[0] - 2.6, P.head[1] * 0.7], [2.4, 0], 1.3, 1.9, 0);      // 頭、脖子
    seg(sl, chest, 2.1, 2.9, 1); seg(sr, chest, 2.1, 2.9, 2);                                       // 肩膀
    seg(chest, h, 3.5, 2.1, 3);                                                                     // 胸到腰
    seg(sl, P.L[0], 1.9, 1.45, 1); seg(P.L[0], P.L[1], 1.45, 0.95, 1); seg(sr, P.R[0], 1.9, 1.45, 2); seg(P.R[0], P.R[1], 1.45, 0.95, 2);
    seg([h[0] - 0.4, h[1] - 1.1], P.LL[0], 1.8, 1.4, 4); seg(P.LL[0], P.LL[1], 1.4, 0.8, 4); seg([h[0] - 0.4, h[1] + 1.1], P.RL[0], 1.8, 1.4, 5); seg(P.RL[0], P.RL[1], 1.4, 0.8, 5);
    return B;
  }
  var OUT = [[1, 0.05], [0.25, -1], [0.25, 1], [-0.3, 0.1], [-0.9, -0.6], [-0.9, 0.6]];      // 每一塊散開的方向
  // 裂縫：從胸口往外的七道折線，第 n 道走哪個方向、多長
  var CRACK = [[0.1, 11.5], [2.6, 10], [-1.75, 9.5], [1.7, 9.5], [-2.7, 11], [0.95, 7], [-0.85, 7]];
  function cracksOf(P) {
    var out = [], i, j;
    for (i = 0; i < P.crack; i++) { var a = CRACK[i][0], L = CRACK[i][1] * (P.crack < 7 && i === P.crack - 1 ? 0.7 : 1), pts = [[1, 0]]; for (j = 1; j <= 4; j++) { var d = L * j / 4, off = (hash(i * 7 + j, 3) - 0.5) * 2.6 * (j < 4 ? 1 : 0.4); pts.push([1 + Math.cos(a) * d - Math.sin(a) * off, Math.sin(a) * d + Math.cos(a) * off]); } out.push(pts); }
    return out;
  }
  function segDist(x, y, b) {      // 到一節膠囊的距離（負的 = 在裡面）
    var dx = b[2] - b[0], dy = b[3] - b[1], l2 = dx * dx + dy * dy, t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - b[0]) * dx + (y - b[1]) * dy) / l2)) : 0, qx = x - b[0] - dx * t, qy = y - b[1] - dy * t;
    return Math.sqrt(qx * qx + qy * qy) - (b[4] + (b[5] - b[4]) * t);
  }
  function lineDist(x, y, a, b) { return segDist(x, y, [a[0], a[1], b[0], b[1], 0, 0]); }

  function build(look) {
    var C = colorsOf(look), w = CELL * POSES, h = CELL * 8, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), headAll = [], infoAll = [], dir, pose;
    for (dir = 0; dir < 8; dir++) { headAll.push([]); infoAll.push([]); }
    for (pose = 0; pose < POSES; pose++) {
      var P = poseOf(pose), B = bonesOf(P), K = cracksOf(P), i, j;
      if (P.parts) B = B.map(function (b) { var o = OUT[b[6]], m = P.parts; return [b[0] + o[0] * m, b[1] + o[1] * m, b[2] + o[0] * m, b[3] + o[1] * m, b[4], b[5], b[6]]; });
      for (dir = 0; dir < 8; dir++) {
        var th = dir * Math.PI / 4, cs = Math.cos(th), sn = Math.sin(th), x, y;
        var px = function (q) { return [Math.max(0, Math.min(CELL - 1, Math.floor(AX + q[0] * cs - q[1] * sn))), Math.max(0, Math.min(CELL - 1, Math.floor(AY + q[0] * sn + q[1] * cs)))]; };
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          var X = x + 0.5 - AX, Y = y + 0.5 - AY, f = X * cs + Y * sn, r = -X * sn + Y * cs, d = 99, v, o1 = (dir * CELL + y) * w + pose * CELL + x, o4 = o1 * 4, col = null, al = 0;
          for (i = 0; i < B.length; i++) { v = segDist(f, r, B[i]); if (v < d) d = v; }
          if (P.fade && hash((x >> 1) + dir * 31, y >> 1) < P.fade) d = d <= -0.08 ? 2.6 : d + 1;      // 散掉的地方只剩光
          if (d <= -0.08) {
            col = C.body; al = 255;
            for (i = 0; i < K.length && al; i++) for (j = 0; j < 4; j++) { v = lineDist(f, r, K[i][j], K[i][j + 1]); if (v < P.cw) { col = C.crack; if (v < 0.5 && P.crack >= 5) al = 120; break; } }
            solid[o1] = 1;
          } else for (i = 0; i < 3; i++) if (d <= GLOW[i] - 0.08) { col = C.rim[i]; al = ALPHA[i]; break; }
          if (!col || x === 0 || y === 0 || x === CELL - 1 || y === CELL - 1) { solid[o1] = 0; continue; }
          data[o4] = col[0]; data[o4 + 1] = col[1]; data[o4 + 2] = col[2]; data[o4 + 3] = al;
        }
        headAll[dir].push(px(P.head));
        infoAll[dir].push({ head: px(P.head), chest: px([1, 0]), hands: [px(P.L[1]), px(P.R[1])], feet: [px(P.LL[1]), px(P.RL[1])], cracks: K.map(function (q) { return px(q[4]); }) });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: headAll, info: infoAll, cig: null };
  }

  // 倒在地上的小圖（20×14，記分板、屍體用）：同一個人形橫躺著、頭在右邊；死了就只剩一圈光和零星的白
  function down(look, dead) {
    var C = colorsOf(look), W = 20, H = 14, data = new Uint8ClampedArray(W * H * 4), B = [[15.4, 7, 15.4, 7, 2.3, 2.3], [13, 7, 11, 7, 1, 1.8], [10.6, 4.4, 10.6, 9.6, 1.3, 1.3], [10.4, 7, 6.6, 7, 2.3, 1.6], [10.4, 4.2, 6.4, 3.2, 1.1, 0.7], [10.4, 9.8, 7, 11.2, 1.1, 0.7], [6.4, 6.4, 2.2, 5.6, 1.2, 0.7], [6.4, 7.7, 2, 8.8, 1.2, 0.7]], x, y, i;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var d = 99, o = (y * W + x) * 4, c = null, a = 0; for (i = 0; i < B.length; i++) d = Math.min(d, segDist(x + 0.5, y + 0.5, B[i]));
      if (d <= 0) { c = dead && hash(x, y) < 0.55 ? C.rim[1] : C.body; a = dead ? 170 : 255; } else if (d <= 1) { c = C.rim[0]; a = dead ? 90 : ALPHA[0]; } else if (d <= 1.9) { c = C.rim[1]; a = dead ? 50 : ALPHA[1]; }
      if (c) { data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = a; }
    }
    return { w: W, h: H, data: data };
  }

  return { build: build, down: down, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
