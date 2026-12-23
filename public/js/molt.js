/*
 * PIXEL ARENA - 劇本模式：東西裂開、碎掉的像素影格（V0.15）
 *
 * 每秒 FPS 格，每一格一點一點算出來：一點不是有就是沒有，沒有半透明的邊、沒有平滑的旋轉。不碰 canvas，瀏覽器和 Node 都能載入。
 *   PA.Molt.pane(圖, w, h, 第幾格, out, OW, OH, ox, oy)   一塊板子：裂痕長出來 → 裂成一片一片 → 翻著面往下掉 → 碎光。回傳 false = 演完了
 *   PA.Molt.shell(前, 後, S, 第幾格)                      一張角色圖（S×S）的外層剝落，露出底下的另一張。回傳這一格（Uint32Array）
 *   PA.Molt.reach(第幾格)                                 兩隻手抬到面前：{ d 多前面, w 多開, c 指尖收幾成 }；null = 演完了
 * 圖都是 Uint32Array（一點一個 RGBA）；0 = 空的。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Molt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FPS = 10, DARK = 0xff120c0d >>> 0, EDGE = 0xfff6ece2 >>> 0;
  function rnd(k) { var h = Math.imul((k | 0) ^ 0x5bd1e995, 1540483477); h ^= h >>> 13; h = Math.imul(h, 1540483477); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  // 切成 n 片：每一點離哪個中心最近；edge = 兩片的交界
  function shatter(w, h, n, seed) {
    var pts = [], id = new Uint8Array(w * h), edge = new Uint8Array(w * h), i, x, y;
    for (i = 0; i < n; i++) pts.push([rnd(seed + i * 7) * w, rnd(seed + i * 13 + 3) * h]);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var b = 1e9, k = 0; for (i = 0; i < n; i++) { var dx = x - pts[i][0], dy = (y - pts[i][1]) * 1.15, d = dx * dx + dy * dy; if (d < b) { b = d; k = i; } } id[y * w + x] = k; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; edge[i] = (x + 1 < w && id[i + 1] !== id[i]) || (y + 1 < h && id[i + w] !== id[i]) ? 1 : 0; }
    return { pts: pts, id: id, edge: edge };
  }

  // ---------------------------------------------------------------- 一塊板子
  var CRACK = 5, LAST = 23, TURN = [1, 0.72, 0.3, -0.3, -0.72, -1, -0.72, -0.3, 0.3, 0.72], cut = null;      // TURN：翻一圈每一格有多寬（負的 = 背面）
  function pane(src, w, h, f, out, OW, OH, ox, oy) {
    out.fill(0); if (f >= LAST) return false;
    if (!cut || cut.w !== w || cut.h !== h) { cut = shatter(w, h, 17, 41); cut.w = w; cut.h = h; }
    var x, y, i, p, hx = w * 0.62, hy = h * 0.4;
    var set = function (x, y, c) { x += ox; y += oy; if (x >= 0 && y >= 0 && x < OW && y < OH) out[y * OW + x] = c; };
    if (f < CRACK) {                                       // 裂痕從一個地方往外長；底下的板子還在
      var R = [7, 20, 38, 70, 400][f];
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; if (!cut.edge[i] || Math.hypot(x - hx, y - hy) > R) continue; set(x, y, DARK); if (f > 1 && y > 0 && !cut.edge[i - w]) set(x, y - 1, f > 2 ? EDGE : 0xff9a8e84 >>> 0); }
      return true;
    }
    var t = f - CRACK;
    for (p = 0; p < cut.pts.length; p++) {
      var c = cut.pts[p], wait = Math.floor(rnd(p * 31) * 4), q = Math.max(0, t - wait), vx = (c[0] - hx) * 0.07 + (rnd(p * 11) - 0.5) * 2, X = Math.round((c[0] - hx) * 0.05 + vx * q), Y = Math.round((c[1] - hy) * 0.05 + q * q * 0.62 - q * 0.8);
      var turn = q ? TURN[Math.floor(q * (0.6 + rnd(p * 5) * 0.8)) % TURN.length] : 1, a = Math.abs(turn), half = Math.ceil(w * 0.3 * a) + 1, gone = q - 9;      // 最後幾格一點一點碎掉
      for (y = 0; y < h; y++) for (var dx = -half; dx <= half; dx++) {
        x = Math.round(c[0] + dx / a); if (x < 0 || x >= w) continue; i = y * w + x; if (cut.id[i] !== p) continue;
        if (gone > 0 && rnd(i * 3 + p) * 6 < gone) continue;
        var rim = cut.edge[i] || x === 0 || y === 0, v = turn < 0 ? 0xff2e221c >>> 0 : src[i];
        set(Math.round(c[0]) + dx + X, y + Y, rim ? (turn < 0 ? 0xff5a4a40 >>> 0 : (q < 1 ? EDGE : 0xffb4a498 >>> 0)) : v);
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- 外層剝落
  var SHELL = 17, FLY = [1, 3, 5, 8, 10];
  function shell(from, to, S, f) {
    var o = new Uint32Array(S * S), n = 9, x, y, i, p, m = S / 2, pts = [], id = new Uint8Array(S * S);
    for (p = 0; p < n; p++) { var a = p * 2.4, r = 1 + 3.6 * Math.sqrt(p); pts.push([m + Math.cos(a) * r, m + Math.sin(a) * r]); }
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) { var b = 1e9; for (p = 0; p < n; p++) { var d = Math.pow(x - pts[p][0], 2) + Math.pow(y - pts[p][1], 2); if (d < b) { b = d; id[y * S + x] = p; } } }
    // 第幾片什麼時候掉：外面的先掉
    var off = function (p) { return 5 + Math.floor((n - 1 - p) * 0.95); }, reach = f < 5 ? 0 : 5 + (f - 4) * 2.4;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      i = y * S + x; var on = from[i] >>> 24, far = Math.hypot(x - m, y - m);
      if (to[i] >>> 24 && (on ? f >= off(id[i]) : far + rnd(i) * 3 < reach)) o[i] = to[i];
      if (on && f < off(id[i])) {
        var e = f > 0 && ((x + 1 < S && id[i + 1] !== id[i]) || (y + 1 < S && id[i + S] !== id[i])) && Math.abs(far - 2) < f * 3.4;
        o[i] = e ? DARK : (f > 2 && x > 0 && y > 0 && (id[i - 1] !== id[i] || id[i - S] !== id[i]) && Math.abs(far - 2) < f * 3.4 && rnd(i) < 0.45 ? 0xffd8c8bc >>> 0 : from[i]);
      }
    }
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {      // 飛出去的碎片：越遠越碎、越灰
      i = y * S + x; if (!(from[i] >>> 24)) continue; p = id[i]; var k = f - off(p); if (k < 0 || k > 4 || rnd(i * 5 + 2) * 5.4 < k + 0.6) continue;
      var ux = pts[p][0] - m, uy = pts[p][1] - m, l = Math.hypot(ux, uy) || 1, X = Math.round(x + ux / l * FLY[k]), Y = Math.round(y + uy / l * FLY[k]); if (X < 0 || Y < 0 || X >= S || Y >= S) continue;
      var v = from[i], g = ((v & 255) + (v >> 8 & 255) + (v >> 16 & 255)) / 3 | 0; o[Y * S + X] = k < 2 ? v : (255 << 24 | Math.min(255, g + 34) << 16 | Math.min(255, g + 18) << 8 | g) >>> 0;
    }
    return o;
  }
  // 低頭看：抬起來、停住、指尖收放兩次、放下
  var HAND = [[5, 10, 0], [8, 8, 0], [10, 6, 0], [11, 5, 0], [11, 5, 0], [11, 5, 0], [11, 5, 1], [11, 5, 2], [10, 5, 2], [11, 5, 1], [11, 5, 0], [11, 5, 0], [11, 5, 1], [10, 5, 2], [10, 5, 2], [10, 6, 1], [8, 8, 0], [5, 10, 0]];
  function reach(f) { var q = HAND[f]; return q ? { d: q[0], w: q[1], c: q[2] } : null; }

  return { FPS: FPS, CRACK: CRACK, LAST: LAST, SHELL: SHELL, REACH: HAND.length, pane: pane, shell: shell, reach: reach };
});
