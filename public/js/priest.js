/*
 * PIXEL ARENA - 測試用角色「神父」的角色圖（V0.36）：64×64、俯視、八個方向
 *
 * 造型：漂浮的寬大黑袍（鑲金線）、正中央一條從前襬垂到後襬的星紋飾帶、六條往外飄的黑色布帶；
 *       沒有臉，頭的位置是一輪金白色的光，正中央一個漆黑的瞳孔；背後一圈鋸齒狀的石雕光環（開口朝前），兩側是細長光線排成的半透明翅膀。
 * 全部用算的：每一格的每一個像素先轉回「面向右邊」的座標（u = 前後、v = 左右），再一層一層判斷落在哪個部位，所以八個方向長得一致。
 * 光線翅膀是半透明的，不算在「實心」裡（受擊閃白、黑影的輪廓都不包含它）。
 *
 * 這個檔案只算像素、不碰 canvas，Node 也能載入（測試用）。圖集的格式和 public/js/fortuna.js 一樣，交給 sprites.js 的 genTallSheet()。
 * 姿勢表 POSE：IDLE 起的四格是布帶飄動的循環（站著、移動都用）；WINDUP 光輪亮起；SWING_A / SWING_B 兩個方向的橫掃；RAISE 高舉；CAST 施放（布帶張開）。
 * 第二階段（V0.36 第二批）：同一張圖集往右多 10 格——P2 起的 9 格是同樣的 9 個姿勢換成第二階段的樣子（瞳孔擴大、布帶全部張開、光輪一直亮著），
 *       DARK 是進入第二階段那一刻「光輪熄滅」的樣子。第二階段的姿勢 = 原本的姿勢 + POSE.P2。
 * 特效、巨錘、釘子都不在圖裡，畫在 public/js/liturgy.js。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Priest = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 64, AX = 32, AY = 32, DIRS = 8, TAU = Math.PI * 2;
  var POSE = { IDLE: 0, WINDUP: 4, SWING_A: 5, SWING_B: 6, RAISE: 7, CAST: 8, P2: 9, DARK: 18 }, POSES = 19;
  // 每個姿勢：ph 布帶飄到哪裡、flare 布帶張開多少、glow 光輪多亮（0 平常、1 亮、2 最亮）、twist 布帶被甩向哪一邊
  var SHAPE = [
    { ph: 0, flare: 0, glow: 0, twist: 0 }, { ph: 1, flare: 0, glow: 0, twist: 0 }, { ph: 2, flare: 0, glow: 0, twist: 0 }, { ph: 3, flare: 0, glow: 0, twist: 0 },
    { ph: 1, flare: 0.35, glow: 2, twist: 0 },
    { ph: 2, flare: 0.2, glow: 1, twist: 1 },
    { ph: 0, flare: 0.2, glow: 1, twist: -1 },
    { ph: 3, flare: 0.8, glow: 2, twist: 0 },
    { ph: 1, flare: 1, glow: 2, twist: 0 }
  ];
  // 第二階段的 9 格：布帶全部張開（flare 至少 0.75）、光輪至少是亮的、瞳孔擴大（wide）；最後一格 DARK：光輪熄滅
  (function () {
    for (var i = 0; i < 9; i++) SHAPE.push({ ph: SHAPE[i].ph, flare: Math.max(0.75, SHAPE[i].flare), glow: Math.max(1, SHAPE[i].glow), twist: SHAPE[i].twist, wide: 1 });
    SHAPE.push({ ph: 0, flare: 0, glow: -1, twist: 0 });
  })();
  var RIB = [0.95, -0.95, 1.95, -1.95, 2.8, -2.8];       // 六條布帶從袍子的哪個方向長出來（弧度，0 = 正前方）
  var WING = [[1.92, 25], [2.24, 28], [2.56, 24]];        // 一邊三道光線：方向、長度

  function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function mix(a, b, k) { return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)]; }
  function wrap(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function paletteOf(look) {
    look = look || {};
    var robe = rgb(look.coat || '#15131c'), fold = rgb(look.lining || '#262231'), gold = rgb(look.trim || '#d9a83a'), star = rgb(look.accent || '#f2d27a');
    var light = rgb(look.glow || '#fff6d8'), pupil = rgb(look.hair || '#0a090e'), stone = rgb(look.vest || '#8d8779'), band = rgb(look.boots || '#0d0c12');
    return {
      robe: robe, fold: fold, deep: mix(robe, [0, 0, 0], 0.45), rim: mix(fold, [120, 104, 150], 0.3),
      gold: gold, star: star, goldD: mix(gold, [0, 0, 0], 0.42),
      light: light, warm: mix(light, gold, 0.45), pupil: pupil,
      stone: stone, stoneD: mix(stone, [0, 0, 0], 0.38), stoneK: mix(stone, [0, 0, 0], 0.66),
      band: band, bandE: mix(band, [120, 104, 150], 0.26), stole: mix(robe, [40, 34, 92], 0.4)
    };
  }

  // 一個像素落在哪裡。回傳 [顏色, 透明度]（null = 空的）。u 前後（正的是前面）、v 左右、sx / sy 螢幕上的偏移（打光用）
  function sample(u, v, sx, sy, S, C) {
    var r = Math.sqrt(u * u + v * v), ang = Math.atan2(v, u), wave = S.ph * TAU / 4, i, out = null;
    // ---- 頭：光輪和瞳孔（最上面）
    var hu = u - 1.5, hr = Math.sqrt(hu * hu + v * v), hang = Math.atan2(v, hu), R0 = S.glow > 1 ? 6.8 : (S.glow ? 6.3 : 5.8);
    var pu = hu - 0.7, pr = Math.sqrt(pu * pu + v * v);
    if (S.wide) { R0 += 1.2; if (pr < 3.3) return [C.pupil, 255]; if (pr < 4.1) return [C.gold, 255]; }      // 第二階段：瞳孔擴大，外面多一圈金邊
    if (pr < 2.05) return [C.pupil, 255];
    if (S.glow < 0) {                                                         // 光輪熄滅：只剩一圈暗掉的輪廓
      if (hr < R0 - 1.9) return [C.stoneK, 255];
      if (hr < R0) return [((Math.floor((hang + Math.PI) / TAU * 12 + 0.5)) & 1) ? C.goldD : C.stoneK, 255];
    }
    if (hr < R0 - 1.9) return [S.glow > 1 ? [255, 255, 255] : C.light, 255];
    if (hr < R0) return [((Math.floor((hang + Math.PI) / TAU * 12 + 0.5)) & 1) ? C.gold : (S.glow ? C.light : C.star), 255];
    if (S.glow > 0 && hr < R0 + (S.glow > 1 ? 3.2 : 2) + (S.wide ? 1.4 : 0) && Math.abs(Math.sin(hang * 4)) < 0.24) return [C.star, 255];      // 亮起來的時候多一圈短短的光芒
    // ---- 袍子
    var a = u > 0 ? 12.5 : 16, b = 15, e = (u / a) * (u / a) + (v / b) * (v / b);
    e /= 1 + 0.07 * Math.sin(ang * 6 + wave);                                 // 下襬微微起伏
    if (u > 0 && u < 15.6 && Math.abs(v) <= 2.6 && e > 0.9) {                 // 飾帶垂過前襬的那一小段
      return [u > 14.4 ? C.gold : (Math.abs(v) > 1.6 ? C.gold : C.stole), 255];
    }
    if (e <= 1) {
      if (Math.abs(v) <= 2.6 && e < 0.96) {                                   // 星紋飾帶：金邊、深色的底、一顆一顆的星
        if (Math.abs(v) > 1.6) return [C.gold, 255];
        var m = ((u + 40) % 4 + 4) % 4;
        return [Math.abs(v) < 0.9 && m < 1.1 ? C.star : C.stole, 255];
      }
      if (e > 0.91) return [C.rim, 255];
      if (e > 0.74 && e < 0.82) return [((Math.floor((ang + Math.PI) / TAU * 40)) % 5) ? C.gold : C.goldD, 255];      // 鑲在下襬的金線
      if (Math.abs(Math.sin(ang * 3 + 0.4)) < 0.13 && e > 0.24) return [-sx - sy > 2 ? C.fold : C.deep, 255];       // 皺褶
      return [-sx - sy > 9 && e > 0.36 ? C.fold : C.robe, 255];
    }
    // ---- 六條布帶
    if (r > 11 && r < 34) {
      for (i = 0; i < 6; i++) {
        var th = RIB[i], L = 13.5 + S.flare * 5, t = (r - 12) / L;
        if (t < 0 || t > 1) continue;
        var back = wrap(Math.PI - th), c = th + back * 0.22 * t * (1 - S.flare) + Math.sin(wave + i * 1.3 + t * 2.4) * 0.3 * t * (1 - S.flare * 0.6) + S.twist * 0.5 * t;
        var d = Math.abs(wrap(ang - c)) * r, w = 1.9 - 1.15 * t;
        if (d > w) continue;
        return [t > 0.9 ? C.gold : (d > w - 0.75 ? C.bandE : C.band), 255];
      }
    }
    // ---- 背後的石雕光環：鋸齒狀，開口朝前
    var ku = u + 5, kr = Math.sqrt(ku * ku + v * v), kang = Math.atan2(v, ku);
    if (Math.abs(wrap(kang - Math.PI)) < 2.2) {
      var tooth = (((kang + Math.PI) / TAU * 26) % 1 + 1) % 1, R = 18, Ro = R + (tooth < 0.5 ? 2.8 : 0.4);
      if (kr > R - 2.6 && kr < Ro) {
        if (kr < R - 1.7 || tooth < 0.1) return [C.stoneK, 255];
        return [-sx - sy > 4 ? C.stone : C.stoneD, 255];
      }
    }
    // ---- 光線構成的翅膀（半透明）
    for (i = 0; i < 6; i++) {
      var side = i < 3 ? 1 : -1, W0 = WING[i % 3], wa = side * (W0[0] + Math.sin(wave + i) * 0.05), len = W0[1];
      var ox = -4, oy = side * 5, dx = Math.cos(wa), dy = Math.sin(wa), px = u - ox, py = v - oy, al = px * dx + py * dy;
      if (al < 13 || al > len) continue;
      var off = Math.abs(-px * dy + py * dx), tk = al / len;
      if (off < 0.62) out = [C.light, Math.round(235 - 110 * tk)];
      else if (off < 2.1 && ((al + i * 1.7) % 6) < 0.9 && tk < 0.9) out = [C.light, Math.round(130 - 60 * tk)];      // 光線上一小截一小截的羽枝
      if (out) return out;
    }
    return null;
  }

  function build(look) {
    var C = paletteOf(look), W = POSES * CELL, H = DIRS * CELL, data = new Uint8ClampedArray(W * H * 4), solid = new Uint8Array(W * H), p, d, x, y;
    for (d = 0; d < DIRS; d++) {
      var ca = Math.cos(d * Math.PI / 4), sa = Math.sin(d * Math.PI / 4);
      for (p = 0; p < POSES; p++) {
        var S = SHAPE[p];
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          var sx = x + 0.5 - AX, sy = y + 0.5 - AY;
          if (sx * sx + sy * sy > 31.5 * 31.5) continue;
          var o = sample(sx * ca + sy * sa, -sx * sa + sy * ca, sx, sy, S, C);
          if (!o) continue;
          var k = (d * CELL + y) * W + p * CELL + x, j = k * 4;
          data[j] = o[0][0]; data[j + 1] = o[0][1]; data[j + 2] = o[0][2]; data[j + 3] = o[1];
          if (o[1] === 255) solid[k] = 1;
        }
      }
    }
    return { cell: CELL, w: W, h: H, data: data, solid: solid, ax: AX, ay: AY, up: 0, lift: LIFT, ring: RING, poses: POSES, dirs: DIRS, head: { x: AX, y: AY }, info: null };
  }
  var LIFT = 22, RING = 17;
  return { build: build, palette: paletteOf, CELL: CELL, AX: AX, AY: AY, POSE: POSE, POSES: POSES, DIRS: DIRS, LIFT: LIFT, RING: RING, UP: 0 };
});
