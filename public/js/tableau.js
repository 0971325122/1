/*
 * PIXEL ARENA - 劇本模式收尾用的平視畫面（V0.15）
 *
 * 和 public/js/vista.js 一樣是 480×270、程式產生、沒有外部圖片，不碰 canvas，瀏覽器和 Node 都能載入。
 * public/js/vista.js 的第 3 種以後都交給這裡畫；什麼時候演到哪裡寫在 at()，聲音照 CUES 的時間表（public/js/story.js 放）。
 *
 * 畫法：背景（牆、地板、窗）先算好存著；人每一格現畫——用幾十節圓頭的管子和橢圓拼起來，每一點記「是什麼料子（M）、多亮（L）」，
 *       最後照料子的色階換成顏色（人和東西只有五階、不用網點，邊緣是硬的；牆和地板才用網點）。
 *       動畫是一格一格的：每秒 FPS 格，時間先換成第幾格（fr）才擺姿勢，循環的動作剛好整數格（走路 8 格、一拍 6 格），位置都是整數像素。
 *      人的座標：x 左右、y 往上（腳底 0、頭頂 100）、z 往前；yaw = 面向哪裡（0 = 看著鏡頭、90 = 往右、180 = 背對）。
 *   at(kind, t)          這一刻 { shot, since 這個鏡頭開始多久, fade 0～1, wind, crowd 人聲 }
 *   warm(ms)             一次先算一點背景，算完了回傳 true
 *   draw(kind, t, out)   畫一格到 Uint32Array（480×270，RGBA）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Tableau = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var W = 480, H = 270, N = W * H, PI = Math.PI;
  var FPS = 12 / 1.41, fr = 0;                       // 一小節舞曲（1.41 秒）12 格；fr = 現在這個鏡頭的第幾格
  function frame(t) { return Math.floor(t * FPS + 1e-4); }
  function key(list, f) { return list[f < 0 ? 0 : (f >= list.length ? list.length - 1 : f)]; }      // 做一次就停在最後一格
  function loop(list, f) { return list[((f % list.length) + list.length) % list.length]; }          // 一直重複
  var LENGTH = { 3: 14, 4: 10, 5: 18, 6: 13, 7: 33 };
  // 食堂的六個鏡頭從第幾秒開始
  var CUTS = [[0, 'door'], [5.4, 'cook'], [10.4, 'wrestle'], [16, 'dance'], [21, 'medic'], [25.6, 'group']], SNAP = 28.4;      // SNAP：第幾秒停住
  // [第幾秒, 音效, 音量]
  var CUES = { 7: [[0.5, 'creak', 0.7], [1.1, 'cheer', 0.8], [2.6, 'laugh', 0.7], [3.6, 'step', 0.7], [4.45, 'drop', 0.8], [4.8, 'cheer', 0.7],
    [5.75, 'clink', 0.9], [6.22, 'clink', 0.9], [6.69, 'clink', 0.9], [7.16, 'clink', 0.9], [7.63, 'clink', 0.9], [7.87, 'drop', 0.7], [8.1, 'clink', 0.8], [8.2, 'cheer', 0.8], [8.57, 'clink', 0.8], [9.04, 'clink', 0.8], [9.4, 'laugh', 0.7], [9.51, 'clink', 0.8], [9.98, 'clink', 0.8],
    [10.8, 'laugh', 0.5], [12, 'mutter', 0.7], [13.45, 'drop', 0.9], [13.6, 'cheer', 1], [14.8, 'laugh', 0.8],
    [16.4, 'laugh', 0.7], [17.8, 'laugh', 0.7], [19, 'cheer', 0.8], [20.2, 'laugh', 0.7], [21.6, 'clink', 0.6], [22.6, 'laugh', 0.6], [23.4, 'clink', 0.6], [24.4, 'laugh', 0.7],
    [25.9, 'laugh', 0.7], [26.5, 'mutter', 0.7], [27.4, 'cheer', 1], [27.7, 'clink', 0.9]] };

  function clamp(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function rng(s) { return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var LAT = 64, lat = new Float32Array(LAT * LAT);
  (function () { var r = rng(811); for (var i = 0; i < lat.length; i++) lat[i] = r(); })();
  function vn(x, y) {
    var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = (y0 & 63) * LAT, b = ((y0 + 1) & 63) * LAT, c = x0 & 63, d = (x0 + 1) & 63, p = lat[a + c], q = lat[a + d], r = lat[b + c], s = lat[b + d];
    return p + (q - p) * fx + (r - p + (p - q - r + s) * fx) * fy;
  }

  function stair(v) { return Math.ceil(clamp(v) * 6) / 6; }      // 變亮、變暗一階一階來
  // ================================================================ 時間表
  function at(kind, t) {
    var len = LENGTH[kind], o = { shot: 'dark', k: 1, wind: 0, crowd: 0, fade: 1, since: 0 }, i;
    if (t < 0 || !len) return o;
    if (t >= len) { o.since = t - len; return o; }
    if (kind !== 7) { o.shot = 'glass'; o.since = t; o.fade = stair(t / 0.9); return o; }
    for (i = CUTS.length - 1; i > 0 && t < CUTS[i][0];) i--;
    o.shot = CUTS[i][1]; o.since = t - CUTS[i][0]; o.crowd = 1.5;
    if (!i) { o.fade = stair(t / 0.7); o.crowd *= Math.min(1, t / 2); }
    if (t > SNAP) { o.shot = 'photo'; o.since = t - SNAP; o.crowd = 1.5 * clamp(1 - o.since / 2.2); o.fade = stair(1 - (o.since - 1.5) / (len - SNAP - 1.65)); }
    return o;
  }

  // ================================================================ 料子：一個底色變成一條從暗到亮的色階
  var HEX = [], ID = {};
  function mat(name, hex, dith) { ID[name] = HEX.length; HEX.push([parseInt(hex.substr(1, 2), 16) / 255, parseInt(hex.substr(3, 2), 16) / 255, parseInt(hex.substr(5, 2), 16) / 255, dith || 0]); return ID[name]; }
  mat('out', '#0b0910'); mat('wall', '#7d5636', 1); mat('floor', '#6d4b34', 1); mat('beam', '#5a3d2b', 1); mat('sky', '#a9cfee', 1); mat('snow', '#eef5ff', 1); mat('hill', '#8199b8', 1); mat('glass', '#ffe3a0', 1);
  mat('table', '#a06b3d', 1); mat('cloth', '#b9b5aa'); mat('steel', '#8b93a3'); mat('iron', '#5b6070'); mat('bone', '#cbb894'); mat('gold', '#d6a743'); mat('foam', '#fff4d8'); mat('ale', '#d98f2e'); mat('mug', '#a8794c');
  mat('bread', '#c98a45'); mat('meat', '#9c4e2e'); mat('green', '#6f8f4a'); mat('red', '#b8402f'); mat('white', '#e9e3d3'); mat('dark', '#241c20'); mat('mouth', '#5c1f22'); mat('lip', '#7d3b32'); mat('eye', '#19151c'); mat('ember', '#ff5a34'); mat('cloak', '#2f2b38'); mat('plate', '#474a5a'); mat('fur', '#6f6459'); mat('grey', '#b9b4aa'); mat('paper', '#f4ecd8');
  mat('blush', '#d9826a'); mat('steam', '#fff3dd'); mat('room', '#59627c', 1); mat('frame', '#6b4a2c', 1);
  // 出場的人。w 多寬、h 多高、hat 頭上戴什麼
  var WHO = {
    shield: { coat: '#6d6a52', trim: '#7f8797', skin: '#d3a37c', hair: '#4a3626', boots: '#2b2724', w: 1.28, h: 1.07, hat: 'iron', armor: 1, mantle: 1 },
    recruit: { coat: '#7d7a5c', trim: '#a4513d', skin: '#e8bb95', hair: '#6b4326', boots: '#3a3029', w: 0.88, h: 0.95, hat: 'knit', scarf: 1, young: 1 },
    commander: { coat: '#445a86', trim: '#d6a743', skin: '#dcae88', hair: '#2f2a28', boots: '#242128', w: 0.98, h: 1, hat: 'part', epaulet: 1 },
    veteran: { coat: '#6d6253', trim: '#8f7a55', skin: '#cc9a7c', hair: '#c6c1b6', boots: '#2f2823', w: 1.03, h: 0.98, hat: 'grey', beard: 1, mantle: 1 },
    cook: { coat: '#8c5a43', trim: '#e6dfcb', skin: '#dfa586', hair: '#3a2a22', boots: '#2e2523', w: 1.24, h: 0.97, hat: 'cook', apron: 1, tash: 1 },
    medic: { coat: '#9aa094', trim: '#b8402f', skin: '#dfb799', hair: '#857d72', boots: '#33302f', w: 0.93, h: 0.99, hat: 'tied', strap: 1, band: 1 },
    sentry: { coat: '#4f6a5c', trim: '#b98f4a', skin: '#dfb394', hair: '#27211d', boots: '#6b4a30', w: 0.96, h: 1, hat: 'fur', scarf: 1 },
    guard1: { coat: '#566479', trim: '#7d8796', skin: '#d8a782', hair: '#3a2c22', boots: '#2b2830', w: 1, h: 1, hat: 'pot' },
    guard2: { coat: '#69655a', trim: '#6b7d64', skin: '#cf9b78', hair: '#5a3a22', boots: '#2e2925', w: 1.05, h: 1.01, hat: 'hood' },
    guard3: { coat: '#5f7080', trim: '#8f6a45', skin: '#e0b594', hair: '#8a5a30', boots: '#2b2a30', w: 0.95, h: 0.97, hat: 'cap' },
    relief1: { coat: '#a34a3a', trim: '#d9ad52', skin: '#dcab86', hair: '#4a3322', boots: '#332923', w: 1.04, h: 1.02, hat: 'pot' },
    relief2: { coat: '#b0663f', trim: '#d9ad52', skin: '#e3b896', hair: '#6d4527', boots: '#332923', w: 0.98, h: 0.99, hat: 'cap' }
  };
  Object.keys(WHO).forEach(function (k) { var q = WHO[k]; ['coat', 'trim', 'skin', 'hair', 'boots'].forEach(function (c) { q['_' + c] = mat(k + c, q[c]); }); });

  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16 - 0.5; }), LUTS = {};
  function tint(mood, c) {
    var y = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    if (mood === 'cold') return [mix(c[0], y, 0.5) * 0.66, mix(c[1], y, 0.5) * 0.78, Math.min(1, mix(c[2], y, 0.4) * 1.02 + 0.012)];
    if (mood === 'photo') return [Math.min(1, y * 1.08 + 0.02), y * 0.92 + 0.01, y * 0.7];
    if (mood === 'day') return [Math.min(1, c[0] * 0.94), c[1] * 0.94, c[2] * 0.94];
    return [Math.min(1, c[0] * 1.05), c[1] * 0.97, c[2] * 0.86];
  }
  function lut(mood) {
    if (LUTS[mood]) return LUTS[mood];
    var o = new Uint32Array(HEX.length * 64 * 16), n, i, b, k, q;
    for (n = 0; n < HEX.length; n++) {
      var h = HEX[n], tone = [], TONES = h[3] ? 7 : 5;
      for (k = 0; k < TONES; k++) {
        var v = k / (TONES - 1), c = [0, 1, 2].map(function (j) {      // 暗的偏紫、亮的偏黃
          var d = [0.035, 0.03, 0.06][j], hi = Math.min(1, h[j] * 1.12 + [0.24, 0.2, 0.1][j]);
          return v < 0.55 ? mix(h[j] * 0.1 + d * 0.8, h[j], Math.pow(v / 0.55, 1.15)) : mix(h[j], hi, (v - 0.55) / 0.45);
        }); c = tint(mood, c);
        if (n === ID.ember) c = [v, v * v * 0.42, v * v * v * 0.24];
        tone.push((255 << 24 | Math.round(clamp(c[2]) * 255) << 16 | Math.round(clamp(c[1]) * 255) << 8 | Math.round(clamp(c[0]) * 255)) >>> 0);
      }
      for (i = 0; i < 64; i++) for (b = 0; b < 16; b++) { q = Math.round(i / 63 * (TONES - 1) + BAYER[b] * (h[3] ? 0.42 : 0)); o[(n * 64 + i) * 16 + b] = tone[Math.max(0, Math.min(TONES - 1, q))]; }
    }
    return (LUTS[mood] = o);
  }

  // ================================================================ 畫在哪裡、怎麼打光
  var M = new Uint8Array(N), L = new Uint8Array(N), G = new Uint8Array(N), cx0 = 0, cy0 = 0, cx1 = W, cy1 = H, grp = 0;
  var lx = -0.42, ly = -0.62, lz = 0.66, amb = 0.3, dif = 0.58, gain = 1;
  function clip(a, b, c, d) { cx0 = a === undefined ? 0 : Math.max(0, Math.round(a)); cy0 = b === undefined ? 0 : Math.max(0, Math.round(b)); cx1 = c === undefined ? W : Math.min(W, Math.round(c)); cy1 = d === undefined ? H : Math.min(H, Math.round(d)); }
  function light(x, y, z, a, d, g) { var n = Math.sqrt(x * x + y * y + z * z); lx = x / n; ly = y / n; lz = z / n; amb = a; dif = d; gain = g === undefined ? 1 : g; }
  function setp(p, m, v, g) { M[p] = m; v *= gain; L[p] = v <= 0 ? 0 : (v >= 1 ? 255 : v * 255); G[p] = g; }
  // 圓頭的管子（兩頭可以不一樣粗）；兩頭在同一點就是一顆球
  function cap(ax, ay, bx, by, ra, rb, m, g, k, out) {
    if (out) { ra += 1.05; rb += 1.05; }
    var r = Math.max(ra, rb), x0 = Math.max(cx0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(cx1 - 1, Math.ceil(Math.max(ax, bx) + r)), y0 = Math.max(cy0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(cy1 - 1, Math.ceil(Math.max(ay, by) + r)), dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, x, y;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var px = x + 0.5 - ax, py = y + 0.5 - ay, t = q > 0 ? (px * dx + py * dy) / q : 0; t = t < 0 ? 0 : (t > 1 ? 1 : t);
      var ex = px - dx * t, ey = py - dy * t, rr = ra + (rb - ra) * t, d = ex * ex + ey * ey; if (d >= rr * rr) continue;
      paint(y * W + x, ex / rr, ey / rr, rr - Math.sqrt(d), m, g, k, out);
    }
  }
  // 橢圓；cut = 只畫這一條線以上（畫面的 y）、low = 只畫這條線以下
  function ell(cx, cy, rx, ry, m, g, k, out, cut, low) {
    if (out) { rx += 1.05; ry += 1.05; if (cut !== undefined && cut !== null) cut += 1; }
    var x0 = Math.max(cx0, Math.floor(cx - rx)), x1 = Math.min(cx1 - 1, Math.ceil(cx + rx)), y0 = Math.max(cy0, Math.floor(cy - ry)), y1 = Math.min(cy1 - 1, Math.ceil(cy + ry)), x, y;
    if (cut !== undefined && cut !== null) y1 = Math.min(y1, Math.floor(cut)); if (low !== undefined) y0 = Math.max(y0, Math.floor(low));
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) { var a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry, d = a * a + b * b; if (d >= 1) continue; paint(y * W + x, a, b, (1 - Math.sqrt(d)) * Math.min(rx, ry), m, g, k, out); }
  }
  // 上下兩頭寬度不同的一段布：身體、裙襬、桶子。belly = 中間鼓出來、rag = 下緣破破的、rt = 上面的角多圓
  function trunk(ax, ay, bx, by, wa, wb, m, g, k, out, belly, rag, rt) {
    if (out) { wa += 1; wb += 1; ay -= 1; by += 1; }
    var y0 = Math.max(cy0, Math.round(ay)), y1 = Math.min(cy1 - 1, Math.round(by + (rag || 0))), h = by - ay, x, y;
    for (y = y0; y <= y1; y++) {
      var t = (y + 0.5 - ay) / h, c = mix(ax, bx, Math.min(1.2, t)), w = mix(wa, wb, Math.min(1.1, t)) + (belly ? belly * 4 * t * (1 - t) : 0);
      if (rt && y - ay < rt) w -= rt - Math.sqrt(Math.max(0, rt * rt - (rt - (y + 0.5 - ay)) * (rt - (y + 0.5 - ay))));
      for (x = Math.max(cx0, Math.floor(c - w)); x <= Math.min(cx1 - 1, Math.ceil(c + w)); x++) {
        var a = (x + 0.5 - c) / w; if (a <= -1 || a >= 1) continue;
        if (rag && y + 0.5 > by - rag + rag * 2 * vn(x / 3.1 + 5, g) ) continue;
        paint(y * W + x, a * 0.92, -0.12, Math.min((1 - Math.abs(a)) * w, 9), m, g, k + (t > 0.55 ? -0.06 : 0), out);
      }
    }
  }
  function paint(p, nx, ny, d, m, g, k, out) {
    if (out) { M[p] = 0; L[p] = 0; G[p] = 255; return; }
    var z = 1 - nx * nx - ny * ny, v = nx * lx + ny * ly + (z > 0 ? Math.sqrt(z) : 0) * lz; v = amb + (v > 0 ? v * dif : 0) + k;
    if (d < 1 && G[p] !== g && G[p] !== 255) v *= 0.5;
    setp(p, m, v, g);
  }
  function rect(x, y, w, h, m, v) { x = Math.round(x); y = Math.round(y); for (var j = Math.max(cy0, y); j < Math.min(cy1, y + h); j++) for (var i = Math.max(cx0, x); i < Math.min(cx1, x + w); i++) setp(j * W + i, m, v, 254); }

  // ================================================================ 一個人
  // 兩節的手腳：從 s 到 h，中間那一節往 p 的方向彎
  function bend(s, h, a, b, p) {
    var d = [h[0] - s[0], h[1] - s[1], h[2] - s[2]], n = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1e-3, D = Math.min(n, a + b - 0.05), u = [d[0] / n, d[1] / n, d[2] / n], e = [s[0] + u[0] * D, s[1] + u[1] * D, s[2] + u[2] * D];
    var k = (a * a - b * b + D * D) / (2 * D), q = Math.sqrt(Math.max(0, a * a - k * k)), w = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], v = [p[0] - w * u[0], p[1] - w * u[1], p[2] - w * u[2]], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    return [[s[0] + u[0] * k + v[0] / l * q, s[1] + u[1] * k + v[1] / l * q, s[2] + u[2] * k + v[2] / l * q], e];
  }
  /*
   * o: { who, x, y 腳底在畫面的哪裡, s 一單位幾個像素, yaw, hy 頭再轉多少, nod 低頭, tilt 頭歪, lean 身體往前傾, roll 身體往旁邊歪, up 整個人離地多高, sit 坐著（屁股多高）,
   *      walk 走到第幾步, lh / rh 左右手在哪裡 [x, y, z], lf / rf 腳, li / ri 手上拿什麼, mouth 0 微笑 1 大笑 2 嚼 3 平 4 咬牙, eyes 0 張開 1 笑瞇 2 閉著, noLegs }
   */
  function person(o) {
    var q = WHO[o.who], S = o.s * q.h, wd = q.w, base = (grp = (grp + 24) % 220) + 1, list = [], yaw = (o.yaw || 0) * PI / 180, c = Math.cos(yaw), s = Math.sin(yaw), up = o.up || 0, lean = o.lean || 0, roll = o.roll || 0, step = o.walk === undefined ? null : o.walk * PI * 2;
    var hip = o.sit ? o.sit : 46 + (step === null ? 0 : Math.abs(Math.cos(step)) * 1.4 - 0.7), dh = hip - 46;
    var pt = function (p, body) {      // 身體的座標 → [畫面 x, 畫面 y, 前後]
      var x = p[0], y = p[1], z = p[2], a, b;
      if (body) { y += dh; a = y - hip; z += Math.sin(lean) * a; b = Math.cos(lean) * a; x += Math.sin(roll) * b; y = hip + Math.cos(roll) * b; }
      return [Math.round(o.x + (x * c + z * s) * S), Math.round(o.y - (y + up) * S) - (body && p[1] > 60 ? o.br || 0 : 0), z * c - x * s];
    };
    var add = function (z, f) { list.push([z, list.length, f]); };
    var limb = function (a, b, ra, rb, m, g, k, bias) { add((a[2] + b[2]) / 2 + (bias || 0), function (out) { cap(a[0], a[1], b[0], b[1], ra * S, rb * S, m, base + g, k || 0, out); }); };
    var wide = function (x, z) { return Math.sqrt(x * x * c * c + z * z * s * s) * S; };
    var ball = function (p, rx, ry, rz, m, g, k, bias, cut, low) { add(p[2] + (bias || 0), function (out) { ell(p[0], p[1], wide(rx, rz), ry * S, m, base + g, k || 0, out, cut, low); }); };
    var slab = function (a, b, wa, za, wb, zb, m, g, k, bias, belly, rag, rt) { add((a[2] + b[2]) / 2 + (bias || 0), function (out) { trunk(a[0], a[1], b[0], b[1], wide(wa, za), wide(wb, zb), m, base + g, k || 0, out, belly, rag, rt); }); };
    var i, p, r, sd;

    // ---- 腳
    if (!o.noLegs) for (i = 0; i < 2; i++) {
      sd = i ? 1 : -1; p = i ? o.lf : o.rf;
      if (!p) p = o.sit ? [sd * 6, 0, 17] : (step === null ? [sd * 6, 0, 0] : [sd * 4.6, Math.max(0, Math.sin(step + i * PI + 1.2)) * 6, Math.sin(step + i * PI) * 15]);
      var hp = [sd * 5 * wd, hip - 2, 0], an = [p[0], p[1] + 5, p[2]], kn = bend(hp, an, 22, 21, [sd * 0.25, 0.1, 1]);
      var A = pt(hp), K = pt(kn[0]), F = pt(kn[1]), B = pt([(kn[0][0] + kn[1][0]) / 2, (kn[0][1] + kn[1][1]) / 2, (kn[0][2] + kn[1][2]) / 2]), T = pt([kn[1][0] + sd, kn[1][1] - 1.6, kn[1][2] + 6.5]);
      limb(A, K, 5.6 * wd, 4.6, q._boots, 1 + i, 0.05, -1); limb(K, F, 4.5, 3.7, q._boots, 1 + i, 0.05, -1); limb(B, F, 4.7, 4.3, q._boots, 3 + i, -0.06, -0.6); limb(F, T, 3.9, 3.1, q._boots, 3 + i, -0.02, -0.4);
    }
    // ---- 身體：一件到大腿的大衣
    var sh = pt([0, 79, 0], 1), swing = o.swing || (step === null ? 0 : Math.sin(step * 2) * 1.6), hem = pt([swing * 0.6, o.sit ? 43 : 32, o.sit ? 3 : -Math.abs(swing)], 1), waist = pt([0, 51, 0], 1), wa2 = pt([0, 54.5, 0], 1), chest = pt([0, 68, 0], 1);
    slab(sh, hem, 12.4 * wd, 8 * wd, 12.4 * wd, 10 * wd, q._coat, 5, 0, 0, 0, 0, 5 * S);
    if (!q.apron) slab(wa2, waist, 12.6 * wd, 9.4 * wd, 12.8 * wd, 9.6 * wd, ID.dark, 6, 0.24, 0.2);
    if (c > 0.15 && !q.armor && !q.apron) { p = pt([0, 75, 8.6 * wd], 1); r = pt([0, 34, 10 * wd], 1); limb(p, r, 0.45, 0.45, q._trim, 6, 0.1, 1); }      // 前襟
    if (q.armor) { slab(pt([0, 78, 0], 1), pt([0, 56, 0], 1), 12.8 * wd, 9 * wd, 11 * wd, 9.6 * wd, ID.steel, 7, 0, 0.4, 0, 0, 5 * S); if (c > 0.1) limb(pt([0, 76, 9.4 * wd], 1), pt([0, 57, 10 * wd], 1), 0.5, 0.5, ID.iron, 7, -0.12, 1); }
    if (q.apron && c > -0.4) slab(pt([0, 70, 8.6 * wd], 1), pt([0, 29, 10 * wd], 1), 7.4 * wd, 2, 9.6 * wd, 2.4, q._trim, 7, 0.03, 1);
    if (q.strap) { limb(pt([-9, 78, 6], 1), pt([9.6, 52, 8.6], 1), 1.3, 1.3, ID.mug, 7, 0, c > 0 ? 2 : -2); ball(pt([12, 48, 3], 1), 5, 5, 4, ID.mug, 8, 0, 2); }
    if (q.mantle) { ball(pt([0, 77, -0.6], 1), 15.5 * wd, 7, 10.4 * wd, ID.fur, 9, 0.02, 0.6); }
    if (q.epaulet) for (sd = -1; sd <= 1; sd += 2) ball(pt([sd * 12.4, 77.5, 0], 1), 4.4, 2.5, 4.4, q._trim, 9, 0.1, 4);
    if (q.scarf) { ball(pt([0, 79.5, 1], 1), 8.2, 4, 7.6, q._trim, 9, 0.02, 1.2); limb(pt([4, 78, 7.6], 1), pt([5.4 + swing * 2, 64 + Math.abs(swing) * 1.5, 9 - swing * 2], 1), 2.4, 2.9, q._trim, 10, 0, 1.6); }
    // ---- 手
    var hand = function (n, h, item) {
      sd = n ? 1 : -1; if (!h) h = step === null ? [sd * 16 * wd, 44, 3] : [sd * 14.5 * wd, 46 + Math.abs(Math.sin(step)) * 2, Math.sin(step + (n ? 0 : PI)) * 12];
      var a = [sd * 12 * wd, 74.5, 0], e = bend(a, h, 17, 16, [sd * 0.75, -0.8, -0.35]), P = pt(a, 1), E = pt(e[0], 1), Q = pt(e[1], 1), z = (n ? 0.6 : 0.5);
      limb(P, E, 4.7, 4, q._coat, 11 + n * 2, 0.02, z); limb(E, Q, 4, 3.3, q._coat, 11 + n * 2, 0.02, z + 0.8);
      if (q.band && n) ball(pt([(a[0] + e[0][0]) / 2, (a[1] + e[0][1]) / 2, (a[2] + e[0][2]) / 2], 1), 4.9, 2.4, 4.9, ID.white, 12, 0.08, z + 0.9);
      if (q.armor) ball(P, 7.6, 6, 7, ID.steel, 12, 0.02, 3);
      limb(Q, Q, 3.5, 3.5, q._skin, 15 + n, 0.03, z + 2);
      if (item) add(Q[2] + z + (item === 'spoon' ? 3 : 1.6), function (out) { hold(item, Q, S, base + 17 + n, out, n, n ? o.la : o.ra); });
    };
    hand(0, o.rh, o.ri); hand(1, o.lh, o.li);
    // ---- 頭
    var nk = pt([0, 80, 0.5], 1), hy = yaw + (o.hy || 0) * PI / 180, hc = Math.cos(hy), hs = Math.sin(hy), tl = (o.tilt || 0) + roll * 0.6, nod = o.nod || 0, C = pt([0, 90.5, 1.6 + nod * 5], 1); C[1] = Math.round(C[1] + nod * 2.4 * S);
    var hw = function (x, z) { return Math.sqrt(x * x * hc * hc + z * z * hs * hs) * S; };
    var hp3 = function (x, y, z) { var a = y * Math.cos(nod) - z * Math.sin(nod), b = y * Math.sin(nod) + z * Math.cos(nod), u = x * hc + b * hs; return [C[0] + (u * Math.cos(tl) + a * Math.sin(tl)) * S, C[1] - (a * Math.cos(tl) - u * Math.sin(tl)) * S, C[2] + b * hc - x * hs]; };
    var hb = function (x, y, z, rx, ry, rz, m, g, k, bias, cut) { var w = hp3(x, y, z); add(w[2] + bias, function (out) { ell(w[0], w[1], hw(rx, rz), ry * S, m, base + g, k, out, cut === undefined ? undefined : hp3(0, cut, z)[1]); }); };
    limb(nk, C, 4, 4, q._skin, 18, -0.08, 0.5);
    hb(0, 0, 0.7, 7.7, 9, 8, q._skin, 19, 0.02, 6);
    for (sd = -1; sd <= 1; sd += 2) hb(sd * 7.6, -0.6, -0.4, 1.5, 2.4, 2, q._skin, 20, -0.05, 6.5);
    var hair = q._hair, hat = q.hat;
    hb(0, 1.6, -1.8, 8.4, 9.2, 8.4, hat === 'hood' ? q._coat : hair, 21, 0, hc > 0 ? 2 : 9);
    if (hat === 'part' || hat === 'tied') { hb(-1.6, 3.4, 0.6, 8.3, 7.8, 8.6, hair, 21, 0.05, 9, 5.2); hb(3, 5.6, 4.6, 5, 2.8, 4, hair, 21, 0.03, 9.4); if (hat === 'tied') hb(0, 2, -10, 3.6, 3.8, 3.6, hair, 22, 0, 3); }
    if (hat === 'grey') { hb(0, 3, 0.4, 8.5, 8, 8.7, hair, 21, 0.05, 9, 5.6); for (sd = -1; sd <= 1; sd += 2) hb(sd * 7.4, 1, 0.6, 1.8, 5, 3, hair, 21, 0, 8); }
    if (hat === 'iron') { hb(0, 2.8, 0.2, 9.1, 9.4, 9.4, ID.steel, 22, 0.03, 9.6, 3.6); hb(0, 3.4, 0.2, 9.8, 1.5, 10, ID.iron, 23, 0.05, 10); if (hc > -0.3) { var n0 = hp3(0, 4, 9.6), n1 = hp3(0, -1.4, 9.4); add(C[2] + 17, function (out) { cap(n0[0], n0[1], n1[0], n1[1], 1.05 * S, 0.85 * S, ID.iron, base + 23, 0.12, out); }); } }
    if (hat === 'pot') { hb(0, 3, 0.2, 9, 9, 9.2, ID.steel, 22, 0, 9.6, 4.2); hb(0, 4.2, 0.4, 11, 1.5, 11.4, ID.steel, 23, 0.03, 10); }
    if (hat === 'knit') { hb(0, 3.4, -0.4, 8.7, 9, 8.8, q._trim, 22, 0.02, 9.6, 4); hb(0, 4.6, 0, 9.1, 2.2, 9.2, q._trim, 23, 0.14, 10); hb(0, 13, -1, 2.6, 2.6, 2.6, ID.white, 23, 0, 10.2); }
    if (hat === 'cap') { hb(0, 3.6, -0.6, 8.9, 7, 9, q._trim, 22, 0.02, 9.6, 4.2); hb(0, 4.6, 7.2, 6.8, 1.4, 5, q._trim, 23, -0.08, 10.4); }
    if (hat === 'fur') { hb(0, 8, 0, 8.6, 5.4, 8.8, q._trim, 22, 0, 9.4); hb(0, 5, 0, 9.9, 3.4, 10, ID.fur, 23, 0.06, 10); for (sd = -1; sd <= 1; sd += 2) hb(sd * 8.2, -2, -0.6, 2.4, 5.4, 3.4, ID.fur, 23, 0.02, 8.6); }
    if (hat === 'cook') { hb(0, 5.8, 0, 8.6, 2.6, 8.8, ID.white, 22, -0.06, 9.8); hb(-3.4, 11, 0, 6.4, 5.4, 6.4, ID.white, 23, 0.02, 9.9); hb(4, 11.6, 0, 6, 5.2, 6.2, ID.white, 23, 0.04, 10); }
    if (hat === 'hood') { hb(0, 4.6, 0.2, 9.4, 8.6, 9.2, q._coat, 22, 0.03, 9.6, 5); for (sd = -1; sd <= 1; sd += 2) hb(sd * 8, -2.4, 0, 2.6, 8, 5.4, q._coat, 22, 0, 9); hb(0, -10, 2, 8, 3.4, 7.4, q._coat, 22, -0.04, 7.4); }
    // ---- 臉
    if (hc > -0.3) {
      if (q.beard) { hb(0, -6.2, 3.4, 6.6, 6, 5.6, hair, 22, 0.02, 9.4); hb(0, -2.8, 7.4, 4.6, 1.6, 2, hair, 23, 0.1, 11.5); }
      if (q.tash) hb(0, -2.9, 7.6, 4.6, 1.5, 1.8, hair, 23, 0.1, 11);
      add(C[2] + 20, function (out) { if (!out) face(o, q, S, hp3, C[2]); });
    }
    list.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    for (i = 0; i < list.length; i++) list[i][2](true);
    for (i = 0; i < list.length; i++) list[i][2](false);
  }
  function dab(p, w, h, m, v, z) { if (p[2] < z + 1.4) return; rect(Math.round(p[0] - w / 2), Math.round(p[1] - h / 2), w, h, m, v); }
  function face(o, q, S, P, z) {
    var u = Math.max(1, Math.round(S * 1.15)), sd, i, e = o.eyes || 0, mo = o.mouth || 0, a;
    for (sd = -1; sd <= 1; sd += 2) {
      a = P(sd * 3.3, 0.7, 7.2);
      if (e === 1) { dab([a[0], a[1], a[2]], u * 2, u, ID.eye, 0.1, z); dab([a[0] - u * 1.5, a[1] + u, a[2]], u, u, ID.eye, 0.1, z); dab([a[0] + u * 1.5, a[1] + u, a[2]], u, u, ID.eye, 0.1, z); }
      else if (e === 2) dab(a, u * 2 + 1, Math.max(1, u >> 1), ID.eye, 0.15, z);
      else { dab(a, u + (S > 1.3 ? 1 : 0), u + Math.round(S * 0.9), ID.eye, 0.1, z); if (S > 1.25) dab([a[0] - 0.5, a[1] - u, a[2]], 1, 1, ID.white, 0.9, z); }
      if (S > 0.9) { a = P(sd * 3.5, 3.4 + (mo === 1 ? 0.7 : (mo === 4 ? -0.9 : 0)), 7.4); dab(a, Math.round(3.4 * S), Math.max(1, Math.round(S * 0.8)), q._hair, 0.4, z); }
      if (S > 0.8 && (q.young || mo === 1)) { a = P(sd * 5, -2.6, 6); dab(a, Math.round(2.2 * S), Math.max(1, Math.round(1.2 * S)), ID.blush, 0.56, z); }
    }
    a = P(0, -1.2, 9); ell(a[0], a[1], 1.6 * S, 1.7 * S, q._skin, 250, 0.1);
    a = P(0, -5, 7.6); if (a[2] < z + 1) return;
    if (mo === 1) { ell(a[0], a[1], 3 * S, 2.4 * S, ID.mouth, 251, 0); rect(a[0] - 2 * S, a[1] - 2 * S, Math.round(4 * S), Math.max(1, Math.round(0.9 * S)), ID.white, 0.7); }
    else if (mo === 2) { ell(a[0], a[1], 1.7 * S, (0.7 + 0.7 * Math.abs(Math.sin((o.chew || 0) * PI))) * S, ID.mouth, 251, 0.05); for (sd = -1; sd <= 1; sd += 2) { a = P(sd * 5, -4, 6); if (a[2] > z + 1) ell(a[0], a[1], 2.9 * S, 2.6 * S, q._skin, 252, 0.08); } }
    else if (mo === 4) { rect(a[0] - 2.4 * S, a[1] - 0.8 * S, Math.round(4.8 * S), Math.max(2, Math.round(1.7 * S)), ID.white, 0.6); rect(a[0] - 2.4 * S, a[1], Math.round(4.8 * S), 1, ID.lip, 0.4); }
    else for (i = -2; i <= 2; i++) dab(P(i * 1.25, -5 - (mo === 3 ? 0 : (2 - Math.abs(i)) * 0.55), 7.6), Math.max(1, Math.round(1.3 * S)), Math.max(1, Math.round(0.8 * S)), ID.lip, 0.35, z);
  }
  // 手上的東西
  function hold(k, p, S, g, out, n, turn) {      // turn = 拿著的東西往哪邊歪（度；0 = 直的）
    var x = p[0], y = p[1], r = 4.2 * S, a = (turn === undefined ? -16 : turn) * PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
    if (k === 'mug') { cap(x + (n ? 1 : -1) * r * 1.35, y - 3 * S, x + (n ? 1 : -1) * r * 1.35, y + 2 * S, 1.1 * S, 1.1 * S, ID.iron, g, 0, out); trunk(x, y - 6 * S, x, y + 4.4 * S, r, r * 0.92, ID.mug, g, 0.04, out); if (!out) { rect(x - r + 1, y - 2.8 * S, Math.round(r * 2 - 2), 1, ID.iron, 0.6); rect(x - r + 1, y + 2 * S, Math.round(r * 2 - 2), 1, ID.iron, 0.6); } ell(x - 1.4 * S, y - 6.6 * S, 2.8 * S, 2.3 * S, ID.foam, g + 1, 0.05, out); ell(x + 1.8 * S, y - 6.8 * S, 2.6 * S, 2 * S, ID.foam, g + 1, 0.05, out); }
    else if (k === 'ladle') { cap(x - dx * 3 * S, y - dy * 3 * S, x + dx * 17 * S, y + dy * 17 * S, 0.95 * S, 0.95 * S, ID.steel, g, 0.05, out); ell(Math.round(x + dx * 19 * S), Math.round(y + dy * 19 * S), 4.4 * S, 3.5 * S, ID.steel, g, 0.05, out); }
    else if (k === 'spoon') { cap(x, y, x, y - 7 * S, 0.8 * S, 0.8 * S, ID.steel, g, 0.1, out); ell(x, y - 8 * S, 2 * S, 1.7 * S, ID.steel, g, 0.1, out); }
    else if (k === 'bread') { ell(x, y - 3 * S, 5 * S, 3.4 * S, ID.bread, g, 0.06, out); }
    else if (k === 'dish') { feast.roast(x, y - 3 * S, S * 1.15, out, g); }
  }

  // ================================================================ 桌上的東西（out = 描邊的那一遍）
  var feast = {
    roast: function (x, y, s, out, g) { g = g || 230; ell(x, y, 17 * s, 3.6 * s, ID.white, g, 0, out); ell(x, y - 6 * s, 11.5 * s, 7.6 * s, ID.meat, g + 1, 0.06, out); cap(x + 9 * s, y - 6 * s, x + 16 * s, y - 11 * s, 2.6 * s, 1.5 * s, ID.meat, g + 2, 0.08, out); ell(x + 17 * s, y - 12 * s, 2.2 * s, 2 * s, ID.bone, g + 2, 0.1, out); ell(x - 12 * s, y - 3 * s, 4 * s, 2.6 * s, ID.green, g + 3, 0, out); },
    loaf: function (x, y, s, out) { ell(x, y - 4 * s, 11 * s, 5.2 * s, ID.bread, 231, 0.04, out, y); if (!out) for (var i = -1; i <= 1; i++) cap(x + i * 5 * s - 1, y - 7 * s, x + i * 5 * s + 2 * s, y - 4 * s, 0.7 * s, 0.7 * s, ID.white, 231, 0); },
    pie: function (x, y, s, out) { trunk(x, y - 5 * s, x, y, 13 * s, 10 * s, ID.iron, 232, 0, out); ell(x, y - 5.5 * s, 13 * s, 3.4 * s, ID.bread, 233, 0.12, out); if (!out) { rect(x - 6 * s, y - 6 * s, Math.round(4 * s), 1, ID.meat, 0.4); rect(x + 2 * s, y - 6 * s, Math.round(4 * s), 1, ID.meat, 0.4); } },
    apples: function (x, y, s, out) { trunk(x, y - 5 * s, x, y, 10 * s, 6 * s, ID.mug, 234, 0, out); [[-5, -7], [4, -7.4], [0, -11]].forEach(function (q, i) { ell(x + q[0] * s, y + q[1] * s, 4 * s, 4 * s, ID.red, 235 + i, 0.05, out); }); },
    bowl: function (x, y, s, out) { ell(x, y - 4 * s, 8 * s, 6 * s, ID.mug, 238, 0.02, out, null, y - 5 * s); ell(x, y - 5 * s, 8 * s, 2 * s, ID.ale, 239, 0.05, out); },
    mug: function (x, y, s, out) { hold('mug', [x, y - 4.4 * s], s, 240, out, 1); },
    pot: function (x, y, s, out) { ell(x, y - 9 * s, 15 * s, 11 * s, ID.iron, 242, 0, out, null, y - 14 * s); trunk(x, y - 15 * s, x, y - 12 * s, 16 * s, 16 * s, ID.iron, 243, 0.12, out); if (!out) ell(x, y - 15 * s, 13.6 * s, 2.2 * s, ID.ale, 244, 0.05); },
    barrel: function (x, y, s, out) { trunk(x, y - 34 * s, x, y, 12 * s, 12 * s, ID.table, 245, 0, out, 3.4 * s); if (out) return; ell(x, y - 34 * s, 11.4 * s, 2.6 * s, ID.bread, 246, 0.06); [0.16, 0.36, 0.66, 0.86].forEach(function (k) { trunk(x, y - 34 * s * (1 - k), x, y - 34 * s * (1 - k) + 2.4 * s, (12 + 13.6 * k * (1 - k)) * s, (12 + 13.6 * k * (1 - k)) * s, ID.iron, 247, 0.14); }); }
  };
  function put(k, x, y, s) { x = Math.round(x); y = Math.round(y); feast[k](x, y, s, true); feast[k](x, y, s, false); }
  // 冒上來的熱氣：兩點寬、彎彎的一縷，8 格一個循環，每一格的彎法和長短都不一樣
  var WISP = [[0], [0, 1], [0, 1, 1], [1, 1, 0, 0], [1, 0, 0, 1], [0, 0, 1], [1, 1], [0]];
  function steam(x, y, t, n) { for (var i = 0; i < n; i++) { var f = (fr + i * 3) % 8, X = Math.round(x + (i - (n - 1) / 2) * 9), Y = Math.round(y - f * 3); WISP[f].forEach(function (d, j) { rect(X + d * 2, Y - j * 3, 2, 3, ID.steam, f > 5 ? 0.42 : 0.6); }); } }
  // 碰一下：往外的短線，3 格
  function knock(x, y, f, r) { if (f < 0 || f > 2) return; for (var i = 0; i < 6; i++) { var a = (i / 6 + 0.04) * PI * 2, d = (r || 8) + f * 4, L = 3 - f; for (var j = 0; j <= L; j++) rect(x + Math.cos(a) * (d + j * 2), y + Math.sin(a) * (d + j * 2) * 0.8, 2, 2, ID.foam, 0.95); } }
  function glow(cx, cy, rx, ry, k) { var x0 = Math.max(cx0, Math.floor(cx - rx)), x1 = Math.min(cx1 - 1, Math.ceil(cx + rx)), y0 = Math.max(cy0, Math.floor(cy - ry)), y1 = Math.min(cy1 - 1, Math.ceil(cy + ry)), x, y; for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) { var a = (x - cx) / rx, b = (y - cy) / ry, d = 1 - a * a - b * b; if (d > 0) { var p = y * W + x, v = L[p] + d * k * 255; L[p] = v > 255 ? 255 : v; } } }
  // 一張桌子：y = 桌面前緣
  function table(x0, x1, y, h, legs, deep) {      // deep = 桌面看得到多深
    var x, j, D = deep || 9;
    for (j = -D; j < h; j++) for (x = Math.max(0, x0 + (j < 0 ? -j * 0.5 | 0 : 0)); x < Math.min(W, x1 - (j < 0 ? -j * 0.5 | 0 : 0)); x++) {
      var p = (y + j) * W + x, g = vn(x / 23, j / 2 + 4) * 0.5 + vn(x / 5, j + 9) * 0.5, v = j < 0 ? 0.6 + g * 0.2 - (deep ? 0.1 * (-j / D) + ((j + 99) % 15 < 1 ? 0.12 : 0) : 0) : (j < 8 ? 0.4 + g * 0.14 : 0.2 + g * 0.1); if (y + j >= H || y + j < 0) continue;
      if (j >= 8 && legs) { if (x - x0 < 8 || x1 - x > 8) { if (!(x - x0 > 5 && x - x0 < 17) && !(x1 - x > 5 && x1 - x < 17)) continue; } }
      if (j === 0) v = 0.78; if (j === 8 || j === -D) v = 0.1; setp(p, ID.table, v, 253);
    }
  }

  // ================================================================ 背景：先算好存著
  var BG = {};
  function keep(name) { return BG[name] || (BG[name] = { m: new Uint8Array(N), l: new Uint8Array(N) }); }
  function load(name) { M.set(BG[name].m); L.set(BG[name].l); G.fill(0); clip(); }
  function logs(x, y, tall) {      // 一根一根疊起來的木頭
    var n = Math.floor(y / tall), f = y / tall - n, v = 0.46 + 0.2 * Math.sin((f + 0.1) * PI) - (f < 0.1 ? 0.3 : 0) - (f > 0.82 ? 0.1 : 0);
    v += (vn(x / 34 + n * 7, y / 2.2) - 0.5) * 0.16 + (vn(x / 6 + n * 3, y / 1.3) - 0.5) * 0.08; if (Math.hypot((x - (n * 97 % 480)) / 5, (f - 0.5) * 4) < 1) v -= 0.14; return v;
  }
  function planks(x, y, fy) {      // 往遠處收的地板
    var d = (y - fy + 8) / 40, u = (x - 240) / (0.6 + d), n = Math.floor(u / 34), f = u / 34 - n, v = 0.42 + (vn(n * 3.7, 2) - 0.5) * 0.16 + (vn(u / 4, y / 9 + n) - 0.5) * 0.1; if (f < 0.05) v -= 0.22; return v;
  }
  function outside(x, y, hz) {     // 門外：藍天、雪山
    if (y < hz - 26 + 20 * vn(x / 17 + 3, 1) + 8 * vn(x / 5, 7)) return [ID.sky, 0.62 + 0.3 * y / hz];
    if (y < hz) return [ID.hill, 0.7 + 0.2 * vn(x / 6, y / 5)];
    return [ID.snow, 0.86 + 0.14 * vn(x / 15, y / 6)];
  }
  // 食堂的一面牆。o = { fy 牆和地板的交界, door [x0, y0, x1], win [[x0, y0, x1, y1], …], glow [x, y, 多遠], shelf }
  var HALL = {
    door: { fy: 202, door: [196, 62, 284], win: [[52, 74, 104, 118], [376, 74, 428, 118]], glow: [240, 130, 330], base: 0.52 },
    cook: { fy: 232, win: [[40, 40, 116, 104]], glow: [420, 160, 330], shelf: [300, 74, 450], base: 0.66 },
    wrestle: { fy: 206, win: [[204, 34, 276, 88]], glow: [240, 60, 340], base: 0.62 },
    dance: { fy: 232, win: [[52, 44, 122, 106], [358, 44, 428, 106]], glow: [240, 90, 330], base: 0.62 },
    medic: { fy: 260, win: [[330, 26, 440, 118]], glow: [390, 80, 380], base: 0.6 },
    group: { fy: 216, win: [[36, 40, 104, 96], [376, 40, 444, 96]], glow: [240, 100, 340], base: 0.62 }
  };
  function hallRow(name, y) {
    var o = HALL[name], b = keep(name), x, i, m, v, q;
    for (x = 0; x < W; x++) {
      var far = Math.hypot(x - o.glow[0], (y - o.glow[1]) * 1.1) / o.glow[2], k = o.base + 0.55 * clamp(1 - far);
      if (y >= o.fy) { m = ID.floor; v = planks(x, y, o.fy) * (y < o.fy + 5 ? 0.6 : 1); } else { m = ID.wall; v = logs(x, y, 17); if ((x + 60) % 160 < 11) { m = ID.beam; v = 0.42 + 0.2 * Math.sin((x + 60) % 160 / 11 * PI) + (vn(x / 2, y / 15) - 0.5) * 0.14; if ((x + 60) % 160 === 0) v = 0.1; } if (y < 16) { m = ID.beam; v = 0.32 + (vn(x / 30, y / 2) - 0.5) * 0.12 - (y > 12 ? 0.2 : 0); } }
      v *= k;
      for (i = 0; i < (o.win || []).length; i++) {
        q = o.win[i]; if (x < q[0] - 5 || x > q[2] + 5 || y < q[1] - 5 || y > q[3] + 7) continue;
        if (x < q[0] || x > q[2] || y < q[1] || y > q[3]) { m = ID.beam; v = y > q[3] ? 0.75 : 0.45; } else { var cw = (q[2] - q[0]) / 3, ch = (q[3] - q[1]) / 2, e = ((x - q[0]) % cw) < 2 || ((y - q[1]) % ch) < 2; m = e ? ID.beam : ID.glass; v = e ? 0.4 : 0.86 + 0.14 * vn(x / 9, y / 9) - 0.12 * (y - q[1]) / (q[3] - q[1]); }
      }
      if (o.door && x >= o.door[0] - 8 && x <= o.door[2] + 8 && y >= o.door[1] - 8 && y < o.fy) {
        if (x < o.door[0] || x > o.door[2] || y < o.door[1]) { m = ID.beam; v = 0.5 + (vn(x / 3, y / 12) - 0.5) * 0.14; } else { q = outside(x, y, 146); m = q[0]; v = q[1]; }
      }
      if (o.shelf && x > o.shelf[0] && x < o.shelf[2]) {
        q = y - o.shelf[1]; if (q >= 0 && q < 5) { m = ID.table; v = q ? 0.4 : 0.7; } else if (q >= 5 && q < 9) v *= 0.6;
        if (q < 0 && q > -26) { i = Math.floor((x - o.shelf[0]) / 25); var jx = ((x - o.shelf[0]) % 25 - 12) / 8, hh = 12 + (i * 5 % 4) * 4; if (Math.abs(jx) < 1 - (q < -hh + 4 ? 0.35 : 0) && q > -hh) { m = [ID.mug, ID.green, ID.white, ID.red][i % 4]; v = 0.3 + 0.36 * (1 - Math.abs(jx + 0.35)); } }
      }
      b.m[y * W + x] = m; b.l[y * W + x] = Math.round(clamp(v) * 255);
    }
  }
  // glass 用的牆；night = 晚上。框裡是對面的房間
  var GL = { x0: 170, y0: 24, x1: 310, y1: 206, f: 9, fy: 216 };
  function glassRow(name, y) {
    var b = keep(name), night = name === 'night', x, m, v, i;
    for (x = 0; x < W; x++) {
      var ix = x >= GL.x0 && x < GL.x1 && y >= GL.y0 && y < GL.y1;
      if (ix) {                                                      // 對面：暗暗的房間，一扇門、一排床
        m = ID.room; v = 0.3 + (vn(x / 13, y / 1.6) - 0.5) * 0.08 + (y % 19 < 2 ? -0.09 : 0); if (y > 170) { m = ID.room; v = 0.24 + (vn(x / 20, y / 3) - 0.5) * 0.1 - (y - 170) * 0.001; }
        if (x > 184 && x < 214 && y > 70 && y < 170) v = night ? 0.36 + 0.1 * vn(x / 7, y / 20) : 0.62 + 0.12 * vn(x / 7, y / 20);
        if (x > 236 && y > 146 && y < 170) v = 0.36 - (y > 158 ? 0.12 : 0) + (x % 34 < 3 ? -0.14 : 0);
        i = Math.abs((x - 170) * 0.8 + (y - 24) * 0.42 - 96); if (i < 9 || Math.abs(i - 17) < 3) v += 0.045;      // 玻璃上的反光
        v *= 0.72 + 0.28 * Math.sin(PI * (x - GL.x0) / (GL.x1 - GL.x0));
      } else if (x >= GL.x0 - GL.f && x < GL.x1 + GL.f && y >= GL.y0 - GL.f && y < GL.y1 + GL.f) {
        var e = Math.min(x - GL.x0 + GL.f, GL.x1 + GL.f - 1 - x, y - GL.y0 + GL.f, GL.y1 + GL.f - 1 - y); m = ID.frame; v = 0.34 + 0.34 * Math.sin((e + 0.5) / GL.f * PI) + (vn(x / 3, y / 3) - 0.5) * 0.12; if (e < 1 || e > 7) v = 0.1; if ((x + y) % 13 === 0) v += 0.08;
      } else if (y < GL.fy) { m = ID.wall; v = logs(x, y, 18); if (x < 26 || (x > 452)) { m = ID.beam; v = 0.4 + (vn(x / 2, y / 15) - 0.5) * 0.16; } if (y > GL.fy - 8) { m = ID.beam; v = 0.46 - (y === GL.fy - 8 ? -0.2 : 0); } if (Math.abs(x - 240) < 90 && y < GL.y1 + 20 && y > 12) v *= 0.9; }
      else { m = ID.floor; v = planks(x, y, GL.fy) * (y < GL.fy + 4 ? 0.5 : 1); }
      if (!ix) { if (night) { v *= 0.62 + 0.5 * clamp(1 - Math.hypot(x - 90, y - 20) / 330); } else { var beam = clamp(1 - Math.abs(x - 60 - y * 0.62) / 70); v *= 0.74 + 0.46 * beam; } }
      b.m[y * W + x] = m; b.l[y * W + x] = Math.round(clamp(v) * 255);
    }
  }
  var jobs = [['', function (n, y) { if (y < 4) lut(['warm', 'day', 'cold', 'photo'][y]); }], ['day', glassRow], ['night', glassRow]].concat(Object.keys(HALL).map(function (k) { return [k, hallRow]; })), job = 0, row = 0;
  function warm(ms) {
    var t0 = Date.now();
    while (job < jobs.length) { jobs[job][1](jobs[job][0], row++); if (row >= H) { row = 0; job++; } if (ms !== undefined && Date.now() - t0 >= ms) break; }
    return job >= jobs.length;
  }
  function ready(name) { while (!BG[name] || job < jobs.length && jobs.map(function (q) { return q[0]; }).indexOf(name) >= job) { if (warm(50)) break; } }

  // ================================================================ 另一種身體（框裡的）。o = { x, y, s, yaw, hy, walk, arms 舉多高 0～1, nod }
  var HORN = [[5, 85, 1, 15, 94, -3], [15, 94, -3, 25, 107, -7], [25, 107, -7, 24, 122, -4], [15, 94, -3, 9, 110, 3], [25, 107, -7, 37, 114, -13], [20, 100, -5, 33, 101, 3], [24, 115, -5, 16, 125, 1]], HR = [3.2, 2.6, 2.6, 2.1, 2.1, 1.2, 2, 1.1, 2, 1.1, 1.9, 1.1, 1.5, 0.9];
  function beast(o) {
    var S = o.s, yaw = o.yaw * PI / 180, c = Math.cos(yaw), s = Math.sin(yaw), base = (grp = (grp + 24) % 220) + 1, list = [], step = o.walk === undefined ? null : o.walk * PI * 2, bob = step === null ? 0 : Math.abs(Math.cos(step)) * 1.8, i, sd;
    var hy = yaw + (o.hy || 0) * PI / 180, hc = Math.cos(hy), hs = Math.sin(hy), a = o.arms || 0;
    var pt = function (x, y, z) { return [Math.round(o.x + (x * c + z * s) * S), Math.round(o.y - (y + (y > 20 ? bob : 0)) * S) - (y > 54 ? o.br || 0 : 0), z * c - x * s]; };
    var hd = function (x, y, z) { y -= 79; var q = pt(0, 79 - (o.nod || 0) * 4, 8 + (o.nod || 0) * 4); return [q[0] + (x * hc + z * hs) * S, q[1] - y * S, q[2] + z * hc - x * hs]; };
    var add = function (z, f) { list.push([z, list.length, f]); };
    var limb = function (p, q, ra, rb, m, g, k, b) { add((p[2] + q[2]) / 2 + (b || 0), function (out) { cap(p[0], p[1], q[0], q[1], ra * S, rb * S, m, base + g, k || 0, out); }); };
    var W2 = function (x, z) { return Math.sqrt(x * x * c * c + z * z * s * s) * S; }, H2 = function (x, z) { return Math.sqrt(x * x * hc * hc + z * z * hs * hs) * S; };
    var ball = function (p, rx, ry, rz, m, g, k, b, cut, low) { add(p[2] + (b || 0), function (out) { ell(p[0], p[1], W2(rx, rz), ry * S, m, base + g, k || 0, out, cut, low); }); };
    var hb = function (p, rx, ry, rz, m, g, k, b, cut, low) { add(p[2] + (b || 0), function (out) { ell(p[0], p[1], H2(rx, rz), ry * S, m, base + g, k || 0, out, cut, low); }); };
    // 腳、破披風
    for (i = 0; i < 2; i++) { sd = i ? 1 : -1; var fz = step === null ? 0 : Math.sin(step + i * PI) * 13, fy = step === null ? 0 : Math.max(0, Math.sin(step + i * PI + 1.2)) * 5, hp = [sd * 9, 40, 0], f = [sd * 10, 5 + fy, fz], k = bend(hp, f, 19, 18, [sd * 0.4, 0, 1]); limb(pt.apply(0, hp), pt.apply(0, k[0]), 9, 8, ID.cloak, 1 + i, 0.04, -1); limb(pt.apply(0, k[0]), pt.apply(0, f), 7.6, 6.6, ID.plate, 3 + i, 0, -0.6); limb(pt.apply(0, f), pt(sd * 11, 3 + fy, fz + 8), 6, 4.6, ID.plate, 3 + i, 0.02, -0.4); }
    add(pt(0, 50, -9)[2] - 2, function (out) { var p = pt(0, 72, -9), q = pt(0, 14, -13); trunk(p[0], p[1], q[0], q[1], W2(20, 5), W2(25, 9), ID.cloak, base + 5, -0.02, out, 0, 9 * S); });
    // 身體
    ball(pt(0, 52, 0), 18, 16, 15, ID.plate, 6, 0, 0); ball(pt(0, 64, 1), 21, 15, 17, ID.plate, 7, 0.02, 0.4);
    add(pt(0, 40, 6)[2] + 1, function (out) { var p = pt(0, 48, 3), q = pt(0, 24, 5); trunk(p[0], p[1], q[0], q[1], W2(13, 13), W2(15, 12), ID.cloak, base + 8, 0.03, out, 0, 6 * S); });
    for (i = 0; i < 3; i++) if (c > 0.1) limb(pt(-13 + i, 58 - i * 6, 15), pt(13 - i, 58 - i * 6, 15), 0.7, 0.7, ID.out, 7, 0.1, 2);
    ball(pt(0, 75, -2), 21, 8, 15, ID.fur, 9, -0.05, 1.4);
    // 手：垂著，或舉起來
    for (i = 0; i < 2; i++) {
      sd = i ? 1 : -1; var sw = step === null ? 0 : Math.sin(step + (i ? 0 : PI)) * 9, h = [sd * mix(31, 23, a), mix(31, 92, a), mix(4 + sw, 13, a)], S0 = [sd * 25, 66, 0], e = bend(S0, h, 21, 19, [sd, -0.5, -0.4]), E = pt.apply(0, e[0]), Q = pt.apply(0, e[1]);
      limb(pt.apply(0, S0), E, 7.6, 6.4, ID.plate, 10 + i, 0, 1); limb(E, Q, 6.4, 5.2, ID.plate, 12 + i, 0.03, 1.5); ball(pt(sd * 24.5, 69, 0), 13, 10.4, 12, ID.plate, 14 + i, 0.05, 3);
      for (var j = -1; j <= 1; j++) { var cl = [e[1][0] + j * 2.6, e[1][1] + (a > 0.5 ? 12 : -12), e[1][2] + 4 + Math.abs(j)]; limb(Q, pt.apply(0, cl), 2.2, 0.9, ID.bone, 16 + i, -0.02, 2.4); }
    }
    // 頭：鐵盔、破開的下半截、角
    hb(hd(0, 80, 0), 10, 11.6, 10.6, ID.plate, 18, 0.03, 9);
    hb(hd(0, 73, 4), 7.4, 6, 7.8, ID.out, 19, 0.05, 11, null, hd(0, 74, 4)[1]);
    for (i = 0; i < HORN.length; i++) for (sd = -1; sd <= 1; sd += 2) { var n = HORN[i]; limb(hd(sd * n[0], n[1], n[2]), hd(sd * n[3], n[4], n[5]), HR[i * 2], HR[i * 2 + 1], ID.bone, 20, 0.02, 8 + (sd * hs < 0 ? 3 : -3)); }
    add(60, function (out) {
      if (out) return; var u = Math.max(1, Math.round(S)), z0 = hd(0, 80, 0)[2], p;
      for (var j = -2; j <= 2; j++) { p = hd(j * 2.4, 74, 9.4 - Math.abs(j)); if (p[2] > z0 + 1) cap(p[0], p[1] - 1.5 * S, p[0], p[1] + (3.4 - Math.abs(j) * 0.5) * S, 1.1 * S, 0.45 * S, ID.bone, base + 21, 0.1); }
      for (sd = -1; sd <= 1; sd += 2) { p = hd(sd * 3.9, 80.6, 9.6); if (p[2] < z0 + 1.2) continue; rect(p[0] - 1.9 * S, p[1] - 0.9 * S, Math.round(3.8 * S), Math.max(2, Math.round(1.9 * S)), ID.ember, 0.25); rect(p[0] - u / 2, p[1] - u / 2, u + 1, u, ID.ember, 1); }
    });
    list.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
    for (i = 0; i < list.length; i++) list[i][2](true); for (i = 0; i < list.length; i++) list[i][2](false);
  }

  // ================================================================ glass
  // 一塊布：top(u) = 上緣在哪裡（u = 0 左邊、1 右邊）
  function sheet(top, t) {      // t = 正在動的時候是第幾格（皺褶、下緣一格換一個樣子），不動是 0
    var x0 = GL.x0 - GL.f - 6, x1 = GL.x1 + GL.f + 6, x, y;
    for (x = x0; x < x1; x++) {
      var u = (x - x0) / (x1 - x0), y0 = top(u), low = GL.fy + 7 - 3 * Math.sin(u * 17), heap = clamp((y0 - 120) / 80), n = vn(u * 13, 3), f = Math.sin(u * 46 + vn(u * 9, 8) * 5 + (y0 < 60 ? 0 : 1) + (t ? Math.sin(t * 1.3 + u * 7) * 1.5 : 0)) * 0.5 + 0.5;
      if (t) low += Math.round(Math.sin(t * 1.7 + u * 15) * 2); if (heap > 0) low += 7 * heap;
      for (y = Math.max(0, Math.round(y0)); y < low && y < H; y++) { var d = y - y0, v = 0.34 + 0.34 * f + (n - 0.5) * 0.14 + (vn(u * 30, y / 26 + 7) - 0.5) * 0.16 - (d < 1.5 ? 0.3 : 0) - 0.1 * clamp((y - 120) / 110); if (heap > 0.3) v = mix(v, 0.44 + 0.3 * Math.sin(u * 27 + vn(u * 7, 4) * 5 + d * (Math.sin(u * 9) > 0 ? 0.17 : -0.17)) - 0.24 * clamp((y - low + 9) / 9) + (d < 3 ? 0.14 : 0), clamp(heap * 1.6 - 0.4)); setp(y * W + x, ID.cloth, v, 249); }
    }
  }
  function drop(c, u) { var k = clamp(c * 1.45 - 0.45 * u); return mix(GL.y0 - GL.f - 5, GL.fy - 7 - 7 * Math.sin(u * PI), k * k); }
  // 走過去的人：[誰, 在他前面（後面）多遠, 往上一點（遠一點）]
  var PARTY = [['relief1', 206, -5], ['commander', 170, 2], ['guard1', 140, -6], ['cook', 108, 1], ['guard2', 82, -6], ['veteran', 52, 2], ['recruit', -76, 2], ['medic', -108, -5], ['sentry', -138, 1], ['guard3', -170, -6], ['relief2', -200, 1]];
  function glass(kind, t) {
    var cover = kind >= 5, calm = kind === 4 || kind === 6, bg = cover ? 'night' : 'day', lag = calm ? 0 : 0.55, i, c = clamp((t - 0.9) / 1.15); ready(bg); load(bg);
    var X, me, him, spd = 10 * FPS, pace = FPS / 8;
    if (!cover) {
      var T0 = calm ? 1.4 : 1.6; X = function (q) { return -110 + (q - T0) * spd; };      // 一直走過去
      me = { x: X(t), yaw: 90, walk: t * pace };
      if (calm) him = { x: X(t), yaw: 90, walk: t * pace };
      else { var stopAt = T0 + (110 + 236) / spd + lag, go = 12; him = t < stopAt ? { x: X(t - lag), yaw: 90, walk: (t - lag) * pace } : (t < go ? { x: X(stopAt - lag), yaw: 90, hy: -90 * smooth(10, 11, t) } : { x: X(stopAt - lag) + (t - go) * spd, yaw: 90, hy: -90 * (1 - smooth(go, go + 0.45, t)), walk: (t - go) * pace }); }
    } else {
      var pos = function (q) {                                     // 第幾秒在哪裡、朝哪邊、手舉多高
        var out = calm ? 9.5 : 10.4, a = { x: 238, yaw: 90, arms: 0, nod: 0 };
        if (q < 4.6) { a.x = 238 - (4.6 - q) * spd; a.walk = q * pace; return a; }
        if (q > out) { a.x = 238 + (q - out) * spd; a.walk = q * pace; return a; }
        a.yaw = 90 + 90 * (smooth(4.7, 5.3, q) - smooth(out - 0.7, out - 0.1, q)); a.arms = smooth(7.7, 9, q) - smooth(out - 1, out - 0.5, q); a.nod = smooth(6.8, 7.4, q) - smooth(7.6, 8.4, q); return a;
      };
      me = pos(t); him = pos(t - lag); him.yaw = 180 - him.yaw;    // 左右相反
      if (!calm && t - lag > 10.4) { var stay = t < 15.6; him = stay ? { x: 238, yaw: 90, hy: -90 * smooth(13.4, 14.5, t) } : { x: 238 + (t - 15.6) * spd, yaw: 90, hy: -90 * (1 - smooth(15.6, 16.1, t)), walk: t * pace }; }
    }
    // 框裡
    clip(GL.x0, GL.y0, GL.x1, GL.y1); light(-0.5, -0.6, 0.6, cover ? 0.2 : 0.23, cover ? 0.42 : 0.5);
    beast({ x: him.x, y: 231, s: 1.42, yaw: him.yaw, hy: him.hy, walk: him.walk, arms: him.arms, nod: him.nod, br: him.walk === undefined ? loop([0, 0, 0, 0, 1, 1, 1, 1], (fr - Math.round(lag * FPS)) >> 1) : 0 });
    clip();
    // 布
    light(-0.45, -0.6, 0.66, cover ? 0.2 : 0.32, cover ? 0.5 : 0.6);
    var br = loop([0, 0, 0, 0, 1, 1, 1, 1], fr >> 1);
    if (!cover || t < 7.2) { var land = key([5, -3, 2, 0], fr - frame(2.05)); sheet(function (u) { return drop(c, u) + (c >= 1 ? land * Math.sin(u * PI) : 0); }, t > 0.9 && t < 2.5 ? fr : 0); }
    else { var up = smooth(7.6, 9.1, t), slip = calm ? 0 : smooth(10.7, 11.4, t); sheet(function (u) { return mix(drop(1, u), GL.y0 - GL.f - 5 + slip * (132 * smooth(0.06, 0.5, u) + 16 * u), up); }, (up > 0 && up < 1) || (slip > 0 && t < 11.8) ? fr : 0); }
    // 框前面
    if (!cover) { var all = PARTY.concat([['shield', 0, 5]]).sort(function (a, b) { return a[2] - b[2]; }); for (i = 0; i < all.length; i++) { var q = all[i], px = me.x + q[1]; if (px < -50 || px > W + 50) continue; person({ who: q[0], x: px, y: 250 + q[2], s: 1.32, yaw: 90, hy: i % 3 === 0 ? -34 : (i % 3 === 1 ? 24 : 0), walk: t * pace + (i * 3 % 8) / 8, mouth: i % 4 === 1 ? 1 : 0, eyes: i % 3 === 1 ? 1 : 0, nod: 0.05, lh: i % 5 === 2 ? [15, 62, 12] : null }); } }
    else if (me.x > -60 && me.x < W + 60) {
      var ra = me.arms || 0, low = me.nod || 0, hy2 = mix(mix(44, 34, low), 103, ra), wd = mix(15, 19, ra);
      person({ who: 'shield', x: me.x, y: 254, s: 1.36, br: me.walk === undefined ? br : 0, yaw: me.yaw, walk: me.walk, lean: low * 0.5, nod: low * 0.3, mouth: 3, rh: me.walk === undefined ? [-wd, hy2, 9] : null, lh: me.walk === undefined ? [wd, hy2, 9] : null });
    }
    return cover ? 'cold' : 'day';
  }

  // ================================================================ 食堂的六個鏡頭
  var SUN = [-0.4, -0.66, 0.62, 0.34, 0.6];
  function beams(list, k, t) {      // 從窗戶斜斜照進來的光
    for (var y = 0; y < H; y++) for (var i = 0; i < list.length; i++) { var q = list[i]; if (y < q[1]) continue; var a = Math.round(q[0] + (y - q[1]) * q[4]), b = Math.round(q[2] + (y - q[1]) * q[5]), v = k * 255 * clamp(1 - (y - q[1]) / q[3]); if (v < 1) continue; for (var x = Math.max(0, a); x < Math.min(W, b); x++) { var p = y * W + x, l = L[p] + (Math.min(x - a, b - x) < 5 ? v * 0.5 : v); L[p] = l > 255 ? 255 : l; } }
    for (i = 0; i < 34; i++) { var X = (i * 71 + (fr >> 1) * (1 + i % 2)) % W, Y = (i * 47 + 300 - (fr >> 1) * (1 + i % 2) % 300) % 210; if (((fr >> 2) + i) % 3) { p = (Y | 0) * W + (X | 0); if (L[p] > 80) { M[p] = ID.foam; L[p] = 210; } } }
  }
  function hop(t, hz, ph) { var n = Math.max(3, Math.round(FPS / hz)); return Math.sin(((fr + Math.round((ph || 0) * n)) % n) / n * PI); }      // 一次 n 格：0 → 1 → 0
  function cheerer(who, x, y, s, t, ph, o) { var a = hop(t, 1.3, ph), q = { who: who, x: x, y: y, s: s, yaw: 0, up: a * 1.5, mouth: 1, eyes: ph * 7 % 2 < 1 ? 1 : 0, rh: [-19, 88 + a * 8, 8], ri: 'mug', tilt: loop([-0.08, -0.08, 0, 0.08, 0.08, 0], Math.floor(fr / 2) + Math.round(ph * 6)), noLegs: true }; if ((fr + Math.round(ph * 40)) % 26 === 0) q.eyes = 2; for (var k in o) q[k] = o[k]; person(q); }

  var SHOT = {
    // 門推開，陽光照進來，抬著酒桶的人進門
    door: function (t) {
      var op = key([0, 0, 0, 0.04, 0.12, 0.3, 0.55, 0.8, 0.97, 1, 0.94, 0.97, 1], fr), D = HALL.door.door, x, y, p, i, w = D[2] - D[0], lit = op;
      load('door'); light(-0.1, -0.6, 0.7, 0.32, 0.52);
      // 門板往旁邊轉開；還沒開的時候屋裡暗
      var edge = Math.round(D[0] + w * (1 - op) + 7 * op);
      var out = 15 * Math.sin(op * PI / 2);      // 往屋裡轉：靠近我們的那一邊比較高
      for (x = D[0]; x < edge; x++) { var u = (x - D[0]) / Math.max(1, edge - D[0]), s = u * 5 % 1, y0 = Math.round(D[1] - out * u * 0.7), y1 = Math.round(HALL.door.fy + out * u); for (y = y0; y < y1; y++) setp(y * W + x, ID.table, (0.34 + (s < 0.1 ? -0.2 : 0) + (vn(u * 30, y / 14) - 0.5) * 0.16 + (y === y0 || y === y1 - 1 || x === edge - 1 ? -0.3 : 0) + ((y - y0 > 18 && y - y0 < 25) || (y1 - y > 22 && y1 - y < 29) ? -0.14 : 0)) * (1 - op * 0.3), 1); }
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        p = y * W + x; if (x >= edge && x <= D[2] && y >= D[1] && y < HALL.door.fy) continue;
        var k = 0.6 + 0.4 * lit; if (y >= HALL.door.fy) { var d = (y - HALL.door.fy) / 68, a = mix(edge, edge - 60, d), b = mix(D[2], D[2] + 70, d); if (x > a && x < b) k += 0.75 * lit * (1 - d * 0.4) * Math.min(1, (x - a) / 8, (b - x) / 8); } else k += 0.3 * lit * clamp(1 - Math.abs(x - 240) / 150);
        var v = L[p] * k; L[p] = v > 255 ? 255 : v;
      }
      // 從門外走進來：越近越大
      var come = function (t0, off, f) { var q = clamp((t - t0) / 3.1); if (t < t0) return; f(240 + off * mix(0.6, 1, q), mix(200, 262, q), Math.round(mix(0.98, 1.5, q) * 16) / 16, t < t0 + 3.1 ? (t - t0) * pace : undefined, q); }, pace = FPS / 8, dn = key([0, 0.1, 0.5, 1, 0.94, 1], fr - frame(4.1));      // dn：把酒桶放到地上
      come(2.4, 78, function (x, y, s, wk) { person({ who: 'relief2', x: x, y: y, s: s, yaw: 0, walk: wk, mouth: 1, eyes: 1, rh: [-20, 100 + hop(t, 2) * 5, 6] }); });
      come(1.0, 0, function (x, y, s, wk) {
        person({ who: 'relief1', x: x - 31 * s, y: y, s: s, yaw: 14, walk: wk, mouth: 1, eyes: 0, lh: [17, 40 - dn * 6, 12 + dn * 5], rh: [-15, 50 + dn * 44, 8], roll: -0.05 + dn * 0.1, lean: dn * 0.16 }); person({ who: 'relief2', x: x + 31 * s, y: y, s: s * 1.02, yaw: -14, walk: wk === undefined ? wk : wk + 0.5, mouth: 1, eyes: 1, rh: [-17, 40 - dn * 6, 12 + dn * 5], lh: [15, 50 + dn * 40, 8], roll: 0.05 - dn * 0.1, lean: dn * 0.16 });
        put('barrel', x + (wk === undefined ? 0 : loop([0, 0, 1, 1, 0, 0, -1, -1], fr)), y - 22 * s * (1 - dn) - (wk === undefined ? 0 : hop(t, 2.1) * 2 * s), s * 1.3); if (dn >= 0.9) { knock(x - 26, y - 3, fr - frame(4.1) - 3, 6); knock(x + 26, y - 3, fr - frame(4.1) - 3, 6); }
      });
      // 坐在前面的人回頭看、舉起杯子
      light(0, -0.55, 0.2, 0.24, 0.5); var g = smooth(0.9, 1.7, t);
      person({ who: 'veteran', x: 60, y: 352, s: 1.86, yaw: 160, hy: -20 * g, noLegs: true, lh: [22, 56 + 46 * g, 8], li: 'mug', roll: 0.04 }); person({ who: 'guard3', x: 426, y: 356, s: 1.84, yaw: 200, hy: 26 * g, noLegs: true, rh: [-22, 56 + 44 * smooth(1.2, 2, t), 8], ri: 'mug' });
      person({ who: 'guard1', x: 148, y: 372, s: 1.84, yaw: 172, hy: 0, noLegs: true, up: hop(t, 1.2) * 1.5 * g });
      beams([[edge, 150, D[2], 130, -0.55, 0.6]], 0.1 * lit, t);
    },
    // 上菜
    cook: function (t) {
      load('cook'); light.apply(0, SUN); var x = 262 + Math.max(0, 16 - fr) * 15, down = key([0, -0.12, 0.35, 1.06, 1], fr - 18), b = fr % 4, thud = fr === 21 ? 3 : (fr === 22 ? 1 : 0), late = fr > 21;
      // 湯勺：舉起 → 最高 → 往下 → 敲到（端著的時候敲盤子，放下之後敲鍋子）
      var LA = late ? [[-24, 82, 10, -40], [-22, 96, 8, -8], [-25, 74, 13, -72], [-24, 59, 15, -101]][b] : [[-15, 84, 12, 30], [-17, 94, 9, 6], [-10, 84, 15, 62], [-6, 78, 18, 99]][b];
      cheerer('guard2', 62, 268, 1.42, t, 0.3, { yaw: 24, hy: 14 }); cheerer('sentry', 134, 262, 1.36, t, 0.7, { yaw: 20, ri: 'mug' }); cheerer('guard1', 410, 266, 1.4, t, 0.1, { yaw: -28, hy: -10, rh: [-10, 64, 14], ri: null, lh: [19, 92 + hop(t, 1.3) * 7, 6], li: 'mug' });
      person({ who: 'cook', x: x, y: 262, s: 1.56, yaw: key([-40, -40, -26, -12, 0], fr - 15), walk: fr < 16 ? fr / 8 : undefined, mouth: 1, eyes: late || b === 3 ? 1 : 0, up: fr < 16 ? hop(t, 2.1) * 2 : 0, lean: down > 0.3 && !late ? 0.12 : 0, tilt: b === 3 ? 0.06 : -0.04, br: b === 1 ? 1 : 0, noLegs: true,
        lh: [mix(13, 15, down), mix(66, 40, down), mix(17, 14, down)], li: down < 0.9 ? 'dish' : null, rh: LA.slice(0, 3), ri: 'ladle', ra: LA[3] });
      table(0, W, 246, 24, false, 50);
      [['pie', 40, 201, 1.3], ['loaf', 92, 203, 1.35], ['mug', 124, 206, 1.4], ['pot', 204, 207, 1.25], ['apples', 352, 203, 1.35], ['roast', 412, 202, 1.25], ['bowl', 160, 208, 1.2], ['mug', 326, 207, 1.4], ['loaf', 460, 204, 1.3]].forEach(function (q, i) { put(q[0], q[1], q[2] - (i & 1 ? thud : thud >> 1), q[3]); });
      if (b === 3 && late) knock(204, 189, 0, 5); else if (b === 3) knock(x + 20, 146, 0, 4);
      if (down >= 0.9) put('roast', 276, 199, 1.8);
      put('loaf', 150, 232, 1.5); put('pie', 226, 238, 1.6); put('bowl', 304, 236, 1.6); put('mug', 352, 238, 1.7); put('apples', 398, 238, 1.5); put('bowl', 66, 238, 1.6); put('mug', 26, 236, 1.7); put('roast', 452, 242, 1.4);
      steam(204, 180, t, 3); if (late) steam(276, 176, t, 3); steam(226, 224, t, 2); beams([[40, 40, 116, 260, 0.75, 1]], 0.13, t);
    },
    // 比腕力
    wrestle: function (t) {
      load('wrestle'); light.apply(0, SUN); var i;
      // 僵持 → 被扳過去一點 → 用力一扳 → 碰到桌子（第 26 格）→ 跳起來、揉膝蓋
      var ang = fr < 18 ? loop([-0.05, -0.12, -0.16, -0.1, 0.04, 0.14, 0.2, 0.14, 0.05, -0.02], fr) : key([0.1, 0.24, 0.34, 0.36, 0.2, -0.3, -0.85, -1.3, -1.42, -1.36, -1.42], fr - 18), win = key([0, 0.35, 0.85, 1.12, 1], fr - 28), rub = key([0, 0.3, 0.75, 1], fr - 32), thud = fr === 26 ? 3 : (fr === 27 ? 1 : 0), tug = fr < 26 ? fr & 1 : 0;
      [['guard2', 122, 0.2], ['cook', 180, 0.5], ['guard1', 240, 0.8], ['medic', 298, 0.35], ['guard3', 356, 0.65]].forEach(function (q) { cheerer(q[0], q[1], 226, 1.14, t, q[2], { rh: [-17, (win > 0.5 ? 92 : 70) + hop(t, 1.6, q[2]) * 7, 9], ri: q[2] < 0.6 ? 'mug' : null, hy: (240 - q[1]) * 0.12, nod: win > 0.5 ? 0 : 0.12, noLegs: false }); });
      var cx = Math.round(240 + Math.sin(ang) * 21), cy = Math.round(168 - Math.cos(ang) * 25), S = 1.42;      // 兩隻手握在一起的地方
      var rel = function (x, y, X, Y, dir, h) { return [0, 0, 0, (X - x) * dir / (S * h), (y - Y) / (S * h)]; };
      // 老兵（左）：輸了之後揉膝蓋
      var vx = 178, vy = 246, a = rel(vx, vy, cx, cy, 1, 0.98), sit = 34;
      var bx = 302, b = rel(bx, vy, cx, cy, -1, 0.95), dh = sit - 46;
      rect(150, 199, 56, 7, ID.table, 0.5); rect(154, 206, 5, 42, ID.table, 0.3); rect(196, 206, 5, 42, ID.table, 0.3); rect(274, 201, 56, 7, ID.table, 0.5); rect(278, 208, 5, 40, ID.table, 0.3); rect(320, 208, 5, 40, ID.table, 0.3);
      person({ who: 'veteran', x: vx, y: vy, s: S, yaw: 90 - rub * 28, sit: sit, br: tug, lean: mix(0.22 + ang * 0.12, 0.42, rub), nod: rub * 0.25, hy: -rub * 26, mouth: win > 0.5 ? (rub > 0.6 ? 0 : 1) : 4, eyes: win > 0.5 ? 1 : 0, rh: rub > 0 ? [-7, mix(a[4] - dh, 48, rub) + loop([0, 1, 0, -1], fr) * rub, mix(a[3], 17, rub) + loop([-4, 0, 4, 0], fr) * rub] : [-6, a[4] - dh, a[3]], lh: [12, 60 - 8 * rub, 17] });
      person({ who: 'recruit', x: bx, y: vy, s: S, yaw: -90 + win * 62, br: tug, sit: sit + 1 + Math.min(1, win) * hop(t, 2) * 5, lean: (0.24 + ang * 0.12) * (1 - win), mouth: win > 0.3 ? 1 : 4, eyes: win > 0.3 ? 1 : 0, lh: win > 0 ? [mix(6, 20, win), mix(b[4] - dh, 104, win), mix(b[3], 4, win)] : [6, b[4] - dh - 1, b[3]], rh: win > 0 ? [-20, mix(60, 102, win), 6] : [-12, 60, 17] });
      table(198, 284, 176, 14); rect(236, 190, 10, 56, ID.table, 0.32); rect(222, 244, 38, 5, ID.table, 0.4); put('mug', 214, 173 - thud * 2, 1.1); put('mug', 270, 173 - thud, 1.1); knock(cx - 2, cy + 4, fr - 26, 7);
      if (fr < 26) for (i = 0; i < 2; i++) { var dr = (fr + i * 3) % 6; if (dr < 4) { rect(i ? 296 + dr * 2 : 184 - dr * 2, 118 + dr * dr, 2, 3, ID.sky, 0.95); } }      // 冒汗
      if (win <= 0) { var g = 200; light.apply(0, SUN); cap(cx - 3, cy, cx + 3, cy - 1, 5, 5, WHO.recruit._skin, g, 0.02, true); cap(cx - 3, cy + 1, cx - 1, cy + 2, 4.6, 4.6, WHO.veteran._skin, g, 0); cap(cx + 2, cy - 1, cx + 3, cy - 1, 4.6, 4.6, WHO.recruit._skin, g + 1, 0.04); }
      beams([[204, 34, 276, 250, -0.9, 0.3]], 0.13, t);
    },
    // 在桌上跳舞
    dance: function (t) {
      load('dance'); light.apply(0, SUN); var b = fr / 6, k = b % 2, L1 = k < 1, a = [0, 0.55, 0.95, 1, 0.75, 0.25][fr % 6], thud = fr % 6 === 0 ? 1 : 0, i;      // 一拍 6 格：落地、蹬、踢、停、收、放
      [['guard1', 44, 0.1], ['commander', 104, 0.45], ['medic', 372, 0.7], ['relief1', 434, 0.25]].forEach(function (q) { var c = 6 * hop(t, 1.42, q[2]); cheerer(q[0], q[1], 268, 1.3, t, q[2], { yaw: (240 - q[1]) * 0.12, rh: [-3 - c, 70, 15], lh: [3 + c, 70, 15], ri: null }); });
      var up = 47 / 1.36 + a * 6 - thud;
      table(136, 344, 206, 60, true);
      ell(240, 200, 24 - a * 5, 3.4, ID.out, 1, 0.12);
      person({ who: 'sentry', x: 240 + Math.sin(b * PI / 2) * 12, y: 246, s: 1.36, up: up, yaw: Math.sin(b * PI / 2) * 26, roll: Math.sin(b * PI) * 0.09, mouth: 1, eyes: 1, swing: loop([0, 1.5, 3, 2, 0, -1, 0, -1.5, -3, -2, 0, 1], fr), br: thud ? -2 : 0, tilt: Math.sin(b * PI) * 0.12, lf: L1 ? [16, 6 + a * 15, 8 + a * 8] : [6, 0, 0], rf: L1 ? [-6, 0, 0] : [-16, 6 + a * 15, 8 + a * 8], lh: [24, 70 + 14 * Math.sin(b * PI), 6], rh: [-22, 92 + a * 5, 4], ri: 'mug' });
      put('mug', 160, 203 - thud * 2, 1.2); put('bowl', 318, 203 - thud, 1.1); if (fr % 6 < 2) for (i = 0; i < 4; i++) rect(240 + [-26, -20, 20, 26][i] * (1 + fr % 6 * 0.25), 200 - (i % 2) * 2 - fr % 6 * 2, 2, 2, ID.foam, 0.6); if (a > 0.7) put('loaf', 186, 200 - a * 2, 1); else put('loaf', 186, 202, 1);
      light(0, -0.6, 0.25, 0.22, 0.5); [['veteran', 96, 0], ['guard2', 196, 0.4], ['recruit', 292, 0.7], ['cook', 392, 0.2]].forEach(function (q) { person({ who: q[0], x: q[1], y: 392, s: 1.62, yaw: 180, noLegs: true, up: hop(t, 1.42, q[2]) * 2, rh: [-10 + 8 * hop(t, 1.42, q[2]), 118, 9], lh: [10 - 8 * hop(t, 1.42, q[2]), 118, 9] }); });
      beams([[52, 44, 122, 260, 0.9, 1.2], [358, 44, 428, 260, -1.2, -0.9]], 0.11, t);
    },
    // 坐下來，大口吃
    medic: function (t) {
      load('medic'); light(0.45, -0.6, 0.66, 0.32, 0.6); var sit = key([0, 0, 0.1, 0.5, 1.08, 0.97, 1], fr), e = Math.max(0, fr - 11), k = e % 6, inn = fr < 11 ? 0 : [0, 0.4, 0.9, 1, 0.55, 0.1][k], alt = Math.floor(e / 6) % 3 === 2;      // 一口 6 格：舀、舉、張嘴、放進去、嚼、放下
      cheerer('guard3', 78, 330, 1.86, t, 0.4, { yaw: 34, hy: 12, mouth: 1, rh: [-14, 62, 15] }); cheerer('commander', 404, 326, 1.8, t, 0.8, { yaw: -30, hy: -14, lh: [16, 74 + hop(t, 0.8) * 5, 13], li: 'mug', rh: [-12, 58, 14], ri: null });
      person({ who: 'medic', x: 238, y: 356 - 26 * (1 - sit), s: 2.34, yaw: -6, noLegs: true, lean: 0.1 + 0.08 * inn, nod: 0.1 + inn * 0.1, mouth: fr < 11 ? 0 : (k === 2 ? 1 : 2), chew: fr / 2, br: fr & 1 && fr > 11 ? 1 : 0, eyes: t > 1.5 && Math.floor(t * 0.7) % 2 ? 1 : 0, rh: alt ? [-15, 54, 15] : [mix(-13, -3, inn), mix(53, 79, inn), mix(17, 13.5, inn)], ri: 'spoon', lh: alt ? [mix(14, 3, inn), mix(55, 79, inn), mix(16, 13.5, inn)] : [14, 55, 16], li: 'bread' });
      table(0, W, 238, 40);
      put('bowl', 216, 240, 2.2); put('roast', 344, 238, 1.9); put('loaf', 128, 240, 2); put('mug', 288, 243, 2); put('pie', 52, 242, 1.9); put('apples', 432, 242, 1.9); steam(216, 220, t, 3); steam(344, 210, t, 3); if (fr > 13 && (k === 4 || k === 5)) for (var j = 0; j < 4; j++) rect(232 + j * 5 - (j & 1) * 3, 172 + (k - 3) * 9 + j * 3, 2, 2, ID.bread, 0.7);      // 麵包屑
      beams([[330, 26, 440, 270, -1.25, -0.7]], 0.12, t);
    },
    // 大家靠攏
    group: function (t) {
      load('group'); light(-0.2, -0.6, 0.76, 0.36, 0.58); var inn = smooth(0, 1.4, t), up = key([0, -0.1, -0.16, 0.35, 0.9, 1.07, 1], fr - 13);
      var rows = [[['guard1', 74], ['guard2', 146], ['commander', 214], ['guard3', 282], ['guard1', 350], ['guard2', 414]], [['cook', 106], ['medic', 176], ['shield', 246], ['sentry', 320], ['guard3', 388]], [['guard3', 134], ['recruit', 206], ['veteran', 280], ['guard1', 354]]], y = [222, 246, 298], s = [1.24, 1.3, 1.34], n = 0;
      rows.forEach(function (r, j) { r.forEach(function (q, i) {
        var ph = (n++ * 0.37) % 1, side = q[1] < 240 ? -1 : 1, late = smooth(0, 1, inn * 1.6 - ph * 0.6), x = Math.round(q[1] + side * (1 - late) * 70), lift = up * (0.86 + 0.14 * hop(t, 1.5, ph)), r2 = n % 2;
        var hi = [14, mix(58, 103, lift), 12], hn = [-13, 57, 13];
        person({ who: q[0], x: x, y: y[j] + (j === 0 ? 0 : 0) - hop(t, 1.4, ph) * 1.6 * (1 - up * 0.6), s: s[j], walk: late < 0.97 && j < 2 ? fr / 8 + ph : undefined, yaw: late < 0.97 ? -side * 55 : (240 - x) * 0.05, hy: Math.sin(ph * 40) * 8, tilt: Math.sin(ph * 25) * 0.1, roll: Math.sin(ph * 17) * 0.035, mouth: ph < 0.7 ? 1 : 0, eyes: ph > 0.35 && ph < 0.8 ? 1 : 0, noLegs: j === 2, lh: r2 ? hi : [13, 57, 13], li: r2 ? 'mug' : null, rh: r2 ? hn : [-hi[0], hi[1], hi[2]], ri: r2 ? null : 'mug' });
      }); });
      beams([[36, 40, 104, 260, 0.8, 1.1], [376, 40, 444, 260, -1.1, -0.8]], 0.1, t);
    }
  };
  // 停住的那一格：一張照片，四邊留白
  function photo(k) {
    var B = 13, x, y, p, a;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      p = y * W + x; a = Math.min(x, W - 1 - x, y * 1, H - 1 - y - 8);
      if (a < B * k) { M[p] = ID.paper; L[p] = a > B * k - 2 ? 140 : 214 + (vn(x / 7, y / 7) - 0.5) * 18; } else { var u = (x - 240) / 300, v = (y - 130) / 190; L[p] = L[p] * (1 - k * 0.5 * clamp((u * u + v * v) - 0.25)); }
    }
  }

  // ================================================================ 一格
  function draw(kind, t, out) {
    var o = at(kind, t); t += Math.floor(o.since * FPS + 1e-4) / FPS - o.since + 1e-6; o = at(kind, t);      // 從這個鏡頭開始算第幾格
    var mood = 'warm', i, T, f, tb;
    if (o.shot === 'dark') { out.fill(0xff000000 >>> 0); return o; }
    grp = 0; clip(); fr = frame(o.since);
    if (kind !== 7) mood = glass(kind, t);
    else { var name = o.shot === 'photo' ? 'group' : o.shot; ready(name); if (o.shot === 'photo') fr = frame(SNAP - CUTS[5][0]); SHOT[name](o.shot === 'photo' ? SNAP - CUTS[5][0] : o.since); if (o.shot === 'photo') { fr = frame(o.since); photo(key([0.35, 0.8, 1.15, 1], fr)); if (fr > 1) mood = 'photo'; } }
    clip(); tb = lut(mood); f = Math.round(o.fade * 256);
    for (i = 0; i < N; i++) { T = L[i] * f >> 10; out[i] = tb[(M[i] * 64 + T) * 16 + ((i / W | 0) & 3) * 4 + (i % W & 3)]; }
    return o;
  }
  return { W: W, H: H, FPS: FPS, at: at, warm: warm, draw: draw, LENGTH: LENGTH, CUES: CUES };
});
