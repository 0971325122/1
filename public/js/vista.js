/*
 * PIXEL ARENA - 劇本模式收尾時蓋住整個畫面的圖（V0.13；快照 sy.vs，第幾種）
 *
 * 平視、從很遠的地方慢慢推近，480×270，程式產生、沒有外部圖片。什麼時候演到哪裡都寫在 at()，風聲、音效照同一份時間表放（public/js/story.js）。
 *
 * 畫法：景分成幾層（天和遠山、近的坡和路、最近的樹），每一層先算成「有多亮」存起來（畫面的兩倍大），推近的時候各自放大一點點，
 * 疊好之後照 4×4 的網點換成一條冷色的色階；雪和細小的亮點最後才點上去。每秒 8 格；推近是一步一步的（半秒一步），中間的那個輪廓每一步照那時候的大小重新畫。不碰 canvas，瀏覽器和 Node 都能載入：
 * 第 3 種以後由 public/js/tableau.js 畫，這裡只是轉過去。
 *   at(kind, t)            這一刻是哪一個鏡頭 { shot: 'road'|'empty'|'near'|'dark', k 推近多少, wind 0～1, fade 0～1, since 這個鏡頭開始多久 }
 *   warm(ms)               一次先算一點（每一幀叫一次，不會卡住），算完了回傳 true
 *   draw(kind, t, out)     畫一格到 Uint32Array（480×270，RGBA）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tableau.js'));
  else { root.PA = root.PA || {}; root.PA.Vista = factory(root.PA.Tableau); }
})(typeof self !== 'undefined' ? self : this, function (TB) {
  'use strict';
  var W = 480, H = 270, CX = 240, CY = 131;           // 畫面多大；往哪裡推近（路的盡頭）
  var S = 2, SW = W * S, SH = H * S;                  // 存起來的那一份比畫面大幾倍
  var CUT = 8, GAP = 0.45, STILL = 2, NEAR = 1;      // 推近到第幾秒、黑多久、空著多久、最後那一格多久
  var CALM = 6.4;                                     // 風在第幾秒完全停下來

  // ================================================================ 時間表
  function at(kind, t) {
    if (kind > 2) return TB.at(kind, t);
    var o = { shot: 'dark', k: 1, wind: 0, fade: 1, since: 0 };
    if (t < 0) return o;
    if (t < CUT) { o.shot = 'road'; o.since = t; o.fade = Math.min(1, (Math.floor(t * FPS + 1e-4) + 1) / 10); o.k = zoom(t); o.wind = gust(t); return o; }
    if (kind !== 2) { o.since = t - CUT; return o; }
    t -= CUT; if (t < GAP) { o.since = t; return o; }
    t -= GAP; if (t < STILL) { o.shot = 'empty'; o.since = t; o.k = zoom(CUT); return o; }
    t -= STILL; if (t < NEAR) { o.shot = 'near'; o.since = t; o.k = 1; return o; }
    o.since = t - NEAR; return o;
  }
  var FPS = 8;
  function zoom(t) { var a = Math.floor(t * 2 + 1e-4) / 2 / CUT; return 1 + 0.66 * a * (0.62 + 0.38 * a); }
  function gust(t) { return t >= CALM ? 0 : Math.pow(1 - t / CALM, 1.4); }
  function blown(t) { t = Math.min(t, CALM); return CALM / 2.4 * (1 - Math.pow(1 - t / CALM, 2.4)); }      // 風到現在一共吹了多遠

  // ================================================================ 雜訊
  var LAT = 128, lat = new Float32Array(LAT * LAT);
  function rng(s) { return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  (function () { var r = rng(5113); for (var i = 0; i < lat.length; i++) lat[i] = r(); })();
  function vn(x, y) {
    var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, a, b, c, d;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); x0 &= LAT - 1; y0 &= LAT - 1; var x1 = (x0 + 1) & (LAT - 1), y1 = (y0 + 1) & (LAT - 1);
    a = lat[y0 * LAT + x0]; b = lat[y0 * LAT + x1]; c = lat[y1 * LAT + x0]; d = lat[y1 * LAT + x1];
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  }
  function fbm(x, y) { return vn(x, y) * 0.54 + vn(x * 2.1 + 7, y * 2.1 + 3) * 0.29 + vn(x * 4.3 + 1, y * 4.3 + 9) * 0.17; }
  function clamp(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function capsule(x, y, ax, ay, bx, by, ra, rb) {      // 到一節圓頭管子表面的距離（裡面是負的）
    var dx = bx - ax, dy = by - ay, k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), px = x - ax - dx * k, py = y - ay - dy * k;
    return Math.sqrt(px * px + py * py) - (ra + (rb - ra) * k);
  }
  function oval(x, y, cx, cy, rx, ry) { var a = (x - cx) / rx, b = (y - cy) / ry; return (Math.sqrt(a * a + b * b) - 1) * Math.min(rx, ry); }

  // ================================================================ 景：每一層一份 { l 亮度 × 蓋住多少, a 蓋住多少 }（0～255）
  var air = new Uint8Array(SW * SH), land = layer(SW, SH), wood = layer(SW, SH), mist = new Uint8Array(512 * H), dim = new Uint8Array(W * H);
  function layer(w, h) { return { w: w, h: h, l: new Uint8Array(w * h), a: new Uint8Array(w * h) }; }
  function put(o, i, l, a) { o.l[i] = Math.round(clamp(l) * clamp(a) * 255); o.a[i] = Math.round(clamp(a) * 255); }

  function skyAt(x, y) {
    var v = mix(0.17, 0.5, smooth(0, 1, y / CY)) + 0.17 * Math.exp(-Math.pow((x - CX) / 105, 2) - Math.pow((y - 112) / 52, 2));
    return v + (fbm(x / 74 + 3, y / 34) - 0.5) * 0.17;
  }
  // 遠山：兩邊高、中間是山口
  function ridge(x, seed, low, high, jag) { var d = Math.abs(x - CX) / CX; return CY + 2 - low - high * Math.pow(d, 0.86) - (fbm(x / 30 + seed, seed) - 0.5) * jag * (0.35 + d) - (vn(x / 7 + seed, 4) - 0.5) * jag * 0.22; }
  function airRow(y) {
    var v = (y + 0.5) / S;
    for (var x = 0; x < SW; x++) {
      var u = (x + 0.5) / S, l = skyAt(u, v), n, r1 = ridge(u, 11, 20, 66, 52), r2 = ridge(u, 31, 6, 44, 40), s;
      if (v > r1) { s = vn(u / 5 + v / 9, v / 7) - 0.5 + (vn(u / 13 - v / 15, v / 15 + 5) - 0.5); l = mix(0.33 + s * 0.16, l + 0.05, smooth(r1 - 4, CY + 4, v) * 0.7); }
      if (v > r2) { s = vn(u / 4 - v / 8, v / 6 + 9) - 0.5 + (vn(u / 10 + v / 11, v / 12 + 2) - 0.5); n = 0.25 + s * 0.17; l = mix(n, l + 0.08, smooth(r2 - 4, CY + 6, v) * 0.55); }
      air[y * SW + x] = Math.round(clamp(l) * 255);
    }
  }
  // 近的坡（左右各一片）、雪地、中間一條路
  function bankY(u) { var left = u < CX, d = left ? (208 - u) / 208 : (u - 274) / 206; if (d <= 0) return 999; return CY + 5 - Math.pow(d, 0.8) * (left ? 74 : 86) - (fbm(u / 26 + (left ? 2 : 8), 6) - 0.5) * 26 * Math.min(1, d * 3) - (vn(u / 5, 13) - 0.5) * 4; }
  function landRow(y) {
    var v = (y + 0.5) / S;
    for (var x = 0; x < SW; x++) {
      var u = (x + 0.5) / S, i = y * SW + x, b = bankY(u), foot = CY + 4 + Math.abs(u - CX) * 0.16 + (vn(u / 9, 21) - 0.5) * 5, l, dz, w, r;
      if (v < b && v < foot) { put(land, i, 0, 0); continue; }
      if (v < foot) {                                       // 坡：岩石、雪、往下流的紋路
        r = fbm(u / 16 + v / 26, v / 13) - 0.5; w = vn(u / 5 - v / 6, v / 4 + 3) - 0.5;
        l = 0.22 + (r + w * 0.45 > 0.1 ? 0.21 : 0) + r * 0.16 + (v - b < 2.4 ? 0.13 : 0); l = mix(l, 0.42, smooth(foot - 34, foot, v) * 0.55);
      } else {                                              // 地面：越近越暗，雪堆的起伏照遠近壓扁
        dz = v - CY + 1; w = (u - CX) / dz; var z = 150 / dz, bend = Math.sin(z * 0.62 + 5.3) * 0.26, side = w > bend ? 1 : 0, off = Math.abs(w - bend), edge = 0.82 + (vn(z * 2.6, 40 + side * 9) - 0.5) * 0.16;
        l = mix(0.6, 0.4, smooth(0, 1, dz / 140)) + (fbm(w * 2.2 + 4, z * 1.7) - 0.5) * 0.17;
        if (off < edge) {
          l -= 0.13 * smooth(edge, edge - 0.14, off) + (fbm(w * 6, z * 5 + 3) - 0.5) * 0.1;
          if (Math.abs(off - 0.42) < 0.13) l -= 0.11 * (1 - Math.abs(off - 0.42) / 0.13) * (0.35 + vn(z * 4, 2 + side * 4));      // 兩道車轍
        } else if (off < edge + 0.3) l += 0.1 * (1 - (off - edge) / 0.3) * (0.3 + vn(z * 3, 50 + side * 7));      // 路邊推起來的雪
        if (off > 1.5 && vn(u / 3.4, v / 2) > 0.86) l -= 0.18;      // 露出來的石頭、枯草
        l = mix(l, 0.6, smooth(16, 0, dz) * 0.6);
      }
      put(land, i, l, 1);
    }
  }
  // 遠遠近近的樹：一棵 = 往下越來越寬的好幾層，枝條上壓著雪
  function fir(o, sw, sh, x, y0, tall, wide, seed, dark, white) {
    var top = Math.max(0, Math.floor((y0 - tall) * S)), end = Math.min(sh, Math.ceil(y0 * S)), py, px, tiers = Math.max(5, Math.round(tall / (tall > 120 ? 20 : 10)));
    for (py = top; py < end; py++) {
      var q = (py / S - (y0 - tall)) / tall, span = wide * (0.08 + 0.92 * q);
      for (px = Math.max(0, Math.floor((x - span * 1.2 - 2) * S)); px < Math.min(sw, (x + span * 1.2 + 2) * S); px++) {
        var u = px / S - x, tr = q * tiers - 0.62 * Math.abs(u) / span + 0.4, f = tr - Math.floor(tr), half = span * (0.36 + 0.7 * f) * (0.84 + 0.3 * vn(seed + Math.floor(tr) * 3.1, u > 0 ? 1 : 5)), e = half * (0.82 + 0.36 * vn(px / S / 2.6 + seed, py / S / 3)) - Math.abs(u), i = py * sw + px, a = clamp(e * 1.4 + 0.5); if (a <= 0) continue;
        var snow = f > 0.5 - 0.2 * vn(px / S / 4 + seed * 3, tr) && f < 0.86 && vn(px / S / 3.2 + seed, py / S / 2.2 + 4) > 0.42, l = snow ? white * (0.72 + 0.4 * vn(px / S / 2, py / S / 2)) : dark * (0.6 + 0.8 * vn(px / S / 2.2, py / S / 2.6 + 7));
        var was = o.a[i] / 255; o.l[i] = Math.round(clamp(l * a + o.l[i] / 255 * (1 - a)) * 255); o.a[i] = Math.round((a + was * (1 - a)) * 255);
      }
    }
  }
  function firs() {
    var r = rng(77), i, u, b, k;
    for (i = 0; i < 46; i++) { u = r() < 0.5 ? r() * 186 : 294 + r() * 186; b = bankY(u); k = Math.abs(u - CX) / CX; if (b > 200) continue; fir(land, SW, SH, u, b + 5 + r() * (CY - b) * 0.7, 9 + k * 17 + r() * 8, 3 + k * 5, r() * 60, 0.13, 0.4); }
    [[168, 146, 25, 8], [312, 145, 23, 7.5], [140, 153, 38, 12], [345, 154, 42, 13], [108, 164, 58, 18], [382, 166, 62, 19]].forEach(function (q, n) { fir(land, SW, SH, q[0], q[1], q[2], q[3], n * 7 + 3, 0.1, 0.42); });
    [[22, 250, 262, 60], [462, 258, 280, 66], [-34, 268, 250, 74], [516, 268, 246, 70]].forEach(function (q, n) { fir(wood, SW, SH, q[0], q[1], q[2], q[3], n * 9 + 31, 0.05, 0.3); });
  }
  // 路中間的那個輪廓：一整片黑，上緣壓著一點雪。單位：高 100，底下是 0
  var BRANCH = [[5, 85, 15, 94, 3.4, 2.8], [15, 94, 25, 107, 2.7, 2.2], [25, 107, 25, 122, 2.2, 1.3], [15, 94, 8, 110, 2.1, 1.2], [25, 107, 37, 114, 2.0, 1.1], [20, 100, 34, 100, 2.0, 1.1], [25, 115, 17, 125, 1.6, 1]];
  function shape(x, y, ph) {      // ph = 垂下來的破邊飄到第幾格
    var a = Math.abs(x), d = Math.min(capsule(a, y, 9.5, 7, 9, 34, 7.4, 9), oval(a, y, 11, 4.5, 9.5, 5)), i, e;      // 下半
    d = Math.min(d, oval(a, y, 0, 56, 21, 19), oval(a, y, 23, 66, 14.5, 11.5), oval(a, y, 9, 74, 11, 7), oval(a, y, 0, 79, 9.6, 11.5));      // 上半
    d = Math.min(d, capsule(a, y, 31, 60, 35.5, 45, 7.6, 6.2), capsule(a, y, 35.5, 45, 32, 31, 6.4, 5.4));      // 兩側
    for (i = 0; i < 3; i++) d = Math.min(d, capsule(a, y, 29.5 + i * 2.6, 29, 28 + i * 3.4, 17.5 + (i & 1) * 1.5, 2.3, 1.2));
    e = y < 48 ? Math.max(a - (15.5 + (48 - y) * 0.14), 13 + 9 * vn(x / 4.2 + 40 - (ph || 0) * 0.35, 2 + (ph || 0) * 0.5) - y) : 99; d = Math.min(d, e);      // 中間往下垂的破邊
    for (i = 0; i < BRANCH.length; i++) d = Math.min(d, capsule(a, y, BRANCH[i][0], BRANCH[i][1], BRANCH[i][2], BRANCH[i][3], BRANCH[i][4], BRANCH[i][5]));
    return d;
  }
  var TALL = 42;                                      // 還沒推近的時候，高幾個像素
  // 畫在 (mx, my)，高 tall 個像素。每一點不是有就是沒有，沒有半透明的邊
  function figure(out, mx, my, tall, ph, veil, lum) {
    var un = 100 / tall, hw = Math.ceil(tall * 0.42), top = Math.ceil(tall * 1.28), x, y;
    for (y = -top; y < 0; y++) for (x = -hw; x <= hw; x++) {
      var u = x * un, v = -(y + 0.5) * un, d = shape(u, v, ph); if (d >= 0) continue;
      var l = shape(u - un, v + un, ph) > 0 ? 0.17 : 0.035; if (v > 58 && shape(u, v + un * 1.1, ph) > 0) l = 0.4;      // 上緣的一點光、積在上緣的雪
      lum[(my + y) * W + mx + x] = Math.round((l + (0.58 - l) * veil) * 255) + 1;
    }
  }
  function mistRow(y) { for (var x = 0; x < 512; x++) { var k = x / 512, n = fbm(x / 64, y / 22) * (1 - k) + fbm((x - 512) / 64, y / 22) * k; mist[y * 512 + x] = Math.round(clamp((n - 0.36) * 2.6) * 255); } }
  function dimRow(y) { for (var x = 0; x < W; x++) { var a = (x - CX) / 300, b = (y - 128) / 190, q = a * a + b * b; dim[y * W + x] = Math.round(255 * clamp(1.08 - q * 0.82)); } }

  // ================================================================ 最後那一格：480×270，每一點是哪一種東西（mat）、多亮
  var near = { m: new Uint8Array(W * H), l: new Uint8Array(W * H) }, tallN = new Float32Array(W * H), BIG = 1.2, MY = 138;      // BIG：比原本的座標大幾倍，從 (CX, MY) 往外
  var STEEL = 0, BONE = 1, RED = 2, LIT = 3;
  function slitY(a) { return 112 - a * 0.2; }            // 橫縫往中間壓低
  function lipY(u) { return 176 + Math.abs(u) * 0.05 + (vn(u / 11 + 50, 3) - 0.5) * 26 - 9 * Math.exp(-Math.pow(u / 60, 2)); }      // 下半截的邊
  function plate(u, v) {                                 // 表面有多凸
    var a = Math.abs(u), q = 1 - Math.pow(a / 176, 2) - Math.pow((v - 120) / 260, 2), h = 150 * Math.sqrt(Math.max(0.0001, q)), s = v - slitY(a);
    h += 17 * Math.max(0, 1 - a / 17) * smooth(270, 210, v);                              // 中間一道稜
    h += 11 * smooth(-30, -17, s) * smooth(-10, -14, s) * smooth(150, 130, a);            // 橫縫上面一道厚邊
    h += 7 * smooth(12, 17, s) * smooth(30, 23, s) * smooth(140, 120, a);
    h -= 9 * Math.exp(-Math.pow((u + 92) / 24, 2) - Math.pow((v - 52) / 17, 2)) + 13 * Math.exp(-Math.pow((u - 104) / 19, 2) - Math.pow((v - 158) / 22, 2)) + 7 * Math.exp(-Math.pow((u - 58) / 13, 2) - Math.pow((v - 30) / 11, 2));      // 凹下去的地方
    h += (vn(u / 9 + 70, v / 9) - 0.5) * 2.4 + (vn(u / 3 + 20, v / 3) - 0.5) * 1.1;
    return h;
  }
  function tallRow(y) { for (var x = 0; x < W; x++) tallN[y * W + x] = plate((x + 0.5 - CX) / BIG, MY + (y + 0.5 - MY) / BIG) * BIG; }
  // 下半截裡上下兩排，長短不一。[中間, 多寬, 多長, 往哪邊歪]
  var UP = [], LOW = [];
  (function () { var r = rng(29), x; for (x = -112; x < 112; x += 11 + r() * 8) UP.push([x + r() * 3, 6.5 + r() * 4, 26 + r() * 32 * (1 - Math.abs(x) / 190), (r() - 0.5) * 9]); for (x = -100; x < 104; x += 12 + r() * 9) LOW.push([x + r() * 3, 7 + r() * 4, 24 + r() * 34, (r() - 0.5) * 9]); })();
  var CRACK = [[[-66, 124], [-74, 141], [-60, 153], [-70, 172]], [[44, 122], [52, 136], [41, 149], [50, 178]], [[84, 92], [96, 70], [88, 52], [106, 28], [98, 4]], [[-30, 92], [-22, 66], [-34, 44], [-26, 18]], [[-104, 128], [-122, 140], [-116, 158]]];
  // 張開：下排往下掉 GAPE[n] 個像素，每一格各畫一張（只有下半截不一樣，上面照抄）
  var GAPE = [0, 9, 20, 30], jaws = [near];
  function jawRow(r) {
    var n = 1 + Math.floor(r / H), y = r % H, a = y * W, b = a + W; if (!jaws[n]) jaws[n] = { m: new Uint8Array(W * H), l: new Uint8Array(W * H) };
    if (y < 150) { jaws[n].m.set(near.m.subarray(a, b), a); jaws[n].l.set(near.l.subarray(a, b), a); } else nearRow(y, jaws[n], GAPE[n]);
  }
  function nearRow(y, to, gape) {
    to = to || near; gape = gape || 0; var x, i, k, v = MY + (y + 0.5 - MY) / BIG;
    for (x = 0; x < W; x++) {
      var u = (x + 0.5 - CX) / BIG, a = Math.abs(u), p = y * W + x, s = v - slitY(a), lip = lipY(u) - gape * 0.3 * Math.exp(-Math.pow(u / 90, 2)), m = STEEL, l, q = a / 176;
      var x1 = Math.min(W - 1, x + 1), x0 = Math.max(0, x - 1), y1 = Math.min(H - 1, y + 1), y0 = Math.max(0, y - 1), nx = (tallN[y * W + x0] - tallN[y * W + x1]) / 2, ny = (tallN[y0 * W + x] - tallN[y1 * W + x]) / 2, nl = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      l = 0.15 + 0.6 * Math.max(0, (nx * -0.46 + ny * -0.62 + 0.64) * nl); l += 0.3 * Math.pow(Math.max(0, (nx * -0.3 + ny * -0.5 + 0.82) * nl), 14);
      l *= 0.74 + 0.4 * fbm(u / 26 + 9, v / 20) - (vn(u / 5 + 80, v / 13) > 0.8 ? 0.13 : 0);      // 粗糙的表面
      if (Math.abs(vn(u / 40 + 3, v / 5 + u / 60) - 0.5) < 0.012) l += 0.16;
      if (q > 0.97) l *= Math.max(0, 1 - (q - 0.97) * 14);
      l *= 1 - 0.55 * smooth(110, 180, a) - 0.25 * smooth(60, 0, v);
      if (((Math.round(a) - 22) % 27 === 0 || (Math.round(a) - 23) % 27 === 0) && Math.abs(s + 23) < 2 && a < 140) l = Math.min(1, l + 0.3);      // 一排小點
      // 兩道縫，裡面有光
      if (a > 20 && a < 132 && Math.abs(s) < 13 - 6 * Math.pow((a - 70) / 62, 2)) {
        var dx = (a - 66) / 15, dy = (s + 0.5) / 7.5, g = Math.exp(-(dx * dx + dy * dy) * 0.9), core = Math.sqrt(Math.pow((a - 66) / 6.4, 2) + Math.pow((s + 0.5) / 5.2, 2));
        m = core < 1 ? LIT : RED; l = core < 1 ? 0.55 + 0.45 * (1 - core) : 0.03 + 0.62 * g;
      } else if (Math.abs(s) < 15 && a > 18 && a < 136) l *= 0.5;
      // 裂痕
      for (i = 0; i < CRACK.length; i++) for (k = 1; k < CRACK[i].length; k++) { var c0 = CRACK[i][k - 1], c1 = CRACK[i][k], d = capsule(u + (vn(v / 4, i) - 0.5) * 5, v, c0[0], c0[1], c1[0], c1[1], 1.6, 1.3); if (d < 0) { m = RED; l = 0.2; } else if (d < 1.6 && m === STEEL) l *= 0.55; }
      // 下半截
      if (v > lip && a < 128 + (v - 176) * 0.1) {
        m = RED; l = 0.05 + 0.1 * smooth(lip + 40, lip, v) + 0.06 * vn(u / 9, v / 9);
        for (i = 0; i < UP.length; i++) { var t = UP[i], z = (v - lip + 6) / t[2]; if (z > 1) continue; var cx = t[0] + t[3] * z * z, w = t[1] * Math.pow(1 - z, 0.72); if (Math.abs(u - cx) < w) { m = BONE; l = 0.86 - 0.5 * z * 0.4 - 0.42 * Math.pow((u - cx) / w * 0.5 + 0.5, 1.6) - 0.34 * smooth(9, 0, v - lip) - 0.1 * vn(u / 2, v / 7); break; } }
        for (i = 0; i < LOW.length; i++) { t = LOW[i]; z = (264 + gape - v) / (t[2] + 14); if (z > 1 || z < 0) continue; cx = t[0] - t[3] * z * z; w = t[1] * Math.pow(1 - z, 0.72); if (Math.abs(u - cx) < w) { m = BONE; l = 0.74 - 0.42 * Math.pow((u - cx) / w * 0.5 + 0.5, 1.6) - 0.12 * vn(u / 2, v / 7) - 0.2 * smooth(228, 250, v); break; } }
      } else if (v > lip - 5 && a < 128 && m === STEEL) l = Math.min(1, l * 1.3 + 0.1);
      else if (m === STEEL && q < 0.95 && v > 146 && vn(u / 8 + 5, v / 24 + 60) * smooth(142, 190, v) > 0.47) { m = RED; l = 0.14 + l * 0.34; }      // 邊緣旁邊的顏色
      // 上面兩邊往外伸的
      if (m === STEEL || a > 150) {
        var h1 = capsule(a, v, 124, 34, 176, -6, 20, 17), h2 = capsule(a, v, 154, 14, 236, 40, 13, 7), h3 = Math.min(h1, h2), ring = Math.sqrt(Math.pow((a - 118) / 25, 2) + Math.pow((v - 38) / 23, 2));
        if (ring < 1 && ring > 0.74) { m = STEEL; l = 0.2 + 0.5 * clamp(1 - Math.abs(ring - 0.87) / 0.13) * (u < 0 ? 1 : 0.62); }      // 根部的一圈
        else if (h3 < 0) { m = BONE; l = 0.3 + 0.42 * clamp(-h3 / 13) + 0.2 * (vn((a + v) / 4, (a - v) / 26) - 0.5) - (u > 0 ? 0.13 : 0); if (h3 > -2) l *= 0.5; }
        else if (h3 < 5 && m === STEEL && q < 1) l *= 0.62;
      }
      to.m[p] = m; to.l[p] = Math.round(clamp(l) * 255);
    }
  }

  // ================================================================ 先算好：一次一列，時間到了就先停
  var jobs = [[SH, airRow], [SH, landRow], [1, firs], [H, mistRow], [H, dimRow], [H, tallRow], [H, nearRow], [H * 3, jawRow]], job = 0, row = 0;
  function warm(ms) {
    var t0 = Date.now();
    while (job < jobs.length) {
      jobs[job][1](row++);
      if (row >= jobs[job][0]) { job++; row = 0; }
      if (ms !== undefined && Date.now() - t0 >= ms) break;
    }
    return job >= jobs.length && TB.warm(ms === undefined ? ms : Math.max(1, ms - (Date.now() - t0)));
  }

  // ================================================================ 顏色
  function pack(h) { return (255 << 24 | parseInt(h.substr(5, 2), 16) << 16 | parseInt(h.substr(3, 2), 16) << 8 | parseInt(h.substr(1, 2), 16)) >>> 0; }
  function ramp(l) { return new Uint32Array(l.map(pack)); }
  var COLD = ramp(['#05060a', '#0a0d16', '#121726', '#1c2437', '#29344b', '#3a4861', '#50617b', '#6b7d97', '#8b9cb3', '#afbdcf', '#d3deea', '#eef4fa']);
  var MATS = [COLD, ramp(['#0c0a0c', '#1f1a1c', '#3b3230', '#5e5148', '#877763', '#ae9d83', '#d0c2a6', '#ece2ca']), ramp(['#050406', '#12060a', '#26080e', '#430c14', '#69121a', '#96201f', '#c93a28', '#f06a3a']), ramp(['#c93a28', '#f06a3a', '#ff9a56', '#ffcf8e', '#fff1cf'])];
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });
  var LUT = MATS.map(function (r) { var o = new Uint32Array(256 * 16), i, b, n = r.length - 1; for (i = 0; i < 256; i++) for (b = 0; b < 16; b++) o[i * 16 + b] = r[Math.min(n, Math.floor(i / 255 * n + BAYER[b]))]; return o; });
  var EYE = pack('#d8402e'), EYE2 = pack('#7c1c1c'), FLAKE = [COLD[8], COLD[10], COLD[11]];

  // ================================================================ 一格
  var flakes = [], manL = new Uint16Array(W * H);
  (function () { var r = rng(303), i; for (i = 0; i < 330; i++) { var d = i < 180 ? 0 : (i < 302 ? 1 : 2); flakes.push({ x: r() * 560, y: r() * 320, d: d, v: 9 + d * 9 + r() * 8, w: r() * 6.28, s: 54 + d * 74 + r() * 26, n: 0.4 + r() * 0.9 }); } })();
  function table(n, c, k, size) { var o = new Int32Array(n * 2), i; for (i = 0; i < n; i++) { o[i * 2] = Math.max(0, Math.min(size - 1, Math.floor((c + (i + 0.25 - c) / k) * S))); o[i * 2 + 1] = Math.max(0, Math.min(size - 1, Math.floor((c + (i + 0.75 - c) / k) * S))); } return o; }
  function road(t, o, who, out) {
    var k = o.k, ka = 1 + (k - 1) * 0.3, kw = 1 + (k - 1) * 1.75, ax = table(W, CX, ka, SW), ay = table(H, CY, ka, SH), bx = table(W, CX, k, SW), by = table(H, CY, k, SH), wx = table(W, CX, kw, SW), wy = table(H, CY, kw, SH);
    var x, y, i, off = blown(t), n8 = Math.floor(t * FPS + 1e-4), m0 = Math.floor(off * 62), m1 = Math.floor(off * 118 + t * 3), thick = 0.16 + 1.0 * o.wind, lut = LUT[0], fade = o.fade;
    // 路中間的那個輪廓：底下在 (CX + 1, CY + 20)，跟著地面一起放大
    var mx = Math.round(CX + 1 * k), my = Math.round(CY + 20 * k), tall = Math.round(TALL * k); manL.fill(0); if (who) figure(out, mx, my, tall, o.wind > 0 ? n8 % 6 : 0, 0, manL);
    for (y = 0; y < H; y++) {
      var a0 = ay[y * 2] * SW, a1 = ay[y * 2 + 1] * SW, b0 = by[y * 2] * SW, b1 = by[y * 2 + 1] * SW, w0 = wy[y * 2] * SW, w1 = wy[y * 2 + 1] * SW, my0 = y * 512;
      for (x = 0; x < W; x++) {
        var p = y * W + x, l = (air[a0 + ax[x * 2]] + air[a1 + ax[x * 2 + 1]]) / 2, al;
        i = b0 + bx[x * 2]; var j = b1 + bx[x * 2 + 1]; al = (land.a[i] + land.a[j]) / 2; if (al > 127) l = (land.l[i] + land.l[j]) / 2 * 255 / al;
        if (manL[p]) l = manL[p] - 1;
        var f = (mist[my0 + ((x + m0) & 511)] * 0.6 + mist[my0 + ((x * 0.7 + m1 | 0) & 511)] * 0.5) / 255 * thick; if (f > 0.82) f = 0.82;
        l += (148 - l) * f;
        i = w0 + wx[x * 2]; j = w1 + wx[x * 2 + 1]; al = (wood.a[i] + wood.a[j]) / 2; if (al > 127) l = (wood.l[i] + wood.l[j]) / 2 * 255 / al;
        l = l * dim[p] / 255 * fade;
        out[p] = lut[(l | 0) * 16 + (y & 3) * 4 + (x & 3)];
      }
    }
    if (who && fade > 0.6) {                               // 兩點很淡的光
      var s = Math.max(1, Math.round(k * 1.0)), ey = Math.round(my - 80.5 * tall / 100), ex = Math.max(1.5, 3.6 * tall / 100), vis = clamp(1.15 - o.wind);
      for (i = -1; i <= 1; i += 2) { x = Math.round(mx + i * ex - s / 2); for (y = 0; y < s; y++) for (j = 0; j < s; j++) out[(ey + y) * W + x + j] = vis > 0.55 ? EYE : EYE2; }
    }
    for (i = 0; i < flakes.length; i++) {
      var fl = flakes[i], len = 1 + Math.round(o.wind * (1.5 + fl.d * 2.4) * fl.n), sz = fl.d === 2 ? 2 : 1;
      x = fl.x - off * fl.s + Math.sin(t * 0.9 + fl.w) * (3 + fl.d * 2); y = fl.y + t * fl.v * (1 + o.wind * 0.8); x = ((x % 560) + 560) % 560 - 40; y = ((y % 320) + 320) % 320 - 25;
      dot(out, x | 0, y | 0, len + sz - 1, sz, FLAKE[fl.d], fade);
    }
  }
  function dot(out, x, y, w, h, c, fade) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var px = x + i, py = y + j; if (px >= 0 && py >= 0 && px < W && py < H && fade > BAYER[(py & 3) * 4 + (px & 3)]) out[py * W + px] = c; } }
  function close(o, out) {                                // 中間下面一團往外散的白氣
    var x, y, t = o.since, f8 = Math.floor(t * FPS + 1e-4), src = jaws[[0, 0, 1, 2, 3, 3, 2, 3][f8] || 0];
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        var p = y * W + x, m = src.m[p], l = src.l[p], b = (y & 3) * 4 + (x & 3);
        var dx = (x - CX) / (70 + t * 190), dy = (y - 236 + t * 26) / (30 + t * 66), f = (1 - dx * dx - dy * dy) * (0.3 + 0.9 * mist[y * 512 + ((x + 90 + (t * 46 | 0)) & 511)] / 255) * Math.min(1, t * 5) * (0.72 - 0.4 * t);
        if (f > BAYER[b] * 1.15 && m !== LIT) { out[y * W + x] = COLD[f > 0.72 ? 8 : (f > 0.45 ? 7 : 6)]; continue; }
        out[y * W + x] = LUT[m][l * 16 + b];
      }
    }
  }
  function draw(kind, t, out) {
    if (kind > 2) return TB.draw(kind, t, out);
    var o = at(kind, t); t += Math.floor(o.since * FPS + 1e-4) / FPS - o.since + 1e-6; o = at(kind, t); warm();      // 從這個鏡頭開始算第幾格
    if (o.shot === 'road' || o.shot === 'empty') road(o.shot === 'road' ? t : CUT + o.since, o, o.shot === 'road', out);
    else if (o.shot === 'near') close(o, out);
    else out.fill(COLD[0]);
    return o;
  }

  return { W: W, H: H, fps: function (kind) { return kind > 2 ? TB.FPS : FPS; }, at: at, warm: warm, draw: draw, LENGTH: [0, CUT, CUT + GAP + STILL + NEAR, TB.LENGTH[3], TB.LENGTH[4], TB.LENGTH[5], TB.LENGTH[6], TB.LENGTH[7]], CUES: TB.CUES };
});
