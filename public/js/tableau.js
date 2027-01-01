/*
 * PIXEL ARENA - 劇本模式收尾用的平視畫面（V0.15）
 *
 * 和 public/js/vista.js 一樣是 480×270、程式產生、沒有外部圖片，不碰 canvas，瀏覽器和 Node 都能載入。
 * public/js/vista.js 的第 3 種以後都交給這裡畫；什麼時候演到哪裡寫在 at()，聲音照 CUES 的時間表（public/js/story.js 放）。
 *
 * 畫法和 vista.js 同一套（使用者指定）：整個畫面共用一條 12 階的色階（食堂是暖的、玻璃那一段是冷的），料子只偏一點自己的顏色，明暗全部用 4×4 的網點，沒有描邊，四周壓暗。
 *       背景（牆、地板、窗）先算好存著；人和東西每一格現畫——管子、橢圓、一圈一圈的衣服疊出「每一點離鏡頭多近（Z）」，再從 Z 打光（shade：主光、影子、凹處、背後的光、鐵的反光），布、毛、鐵、木頭各有自己的紋路。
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

  // ================================================================ 料子：[顏色, 多亮]。每個場景一條從暗到亮的色階，料子只把色階往自己的顏色帶一點，整個畫面才是同一種光
  var HEX = [], ID = {};
  function mat(name, hex, own, alb) { var c = [parseInt(hex.substr(1, 2), 16) / 255, parseInt(hex.substr(3, 2), 16) / 255, parseInt(hex.substr(5, 2), 16) / 255], y = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; ID[name] = HEX.length; HEX.push([c[0] / y, c[1] / y, c[2] / y, own === undefined ? 0.5 : own, alb || Math.min(1.12, 0.42 + y * 0.95)]); return ID[name]; }
  mat('out', '#0b0910', 0, 0.12); mat('wall', '#7d5636', 0.2, 1); mat('floor', '#6d4b34', 0.2, 0.92); mat('beam', '#5a3d2b', 0.2, 1); mat('sky', '#8fc0ea', 0.95, 1); mat('snow', '#e8f0fa', 0.7, 1); mat('hill', '#7f9cc4', 0.9, 1); mat('glass', '#ffe9b4', 0.1, 1);
  mat('table', '#a06b3d', 0.3, 0.95); mat('cloth', '#a9aeb8', 0.3, 0.92); mat('steel', '#8b93a3', 0.6, 0.92); mat('iron', '#5b6070', 0.55, 0.62); mat('bone', '#cbb894', 0.75, 0.95); mat('gold', '#d6a743', 0.6, 1); mat('foam', '#fff4d8', 0.2, 1.12); mat('ale', '#d98f2e', 0.6, 0.9); mat('mug', '#a8794c', 0.35, 0.85);
  mat('bread', '#c98a45', 0.5, 0.95); mat('meat', '#9c4e2e', 0.6, 0.8); mat('green', '#6f8f4a', 0.5, 0.75); mat('red', '#b8402f', 0.65, 0.78); mat('white', '#e9e3d3', 0.25, 1.02); mat('dark', '#2a2024', 0.3, 0.36); mat('mouth', '#5c1f22', 0.6, 0.3); mat('lip', '#94503f', 0.6, 0.62); mat('eye', '#19151c', 0.2, 0.16); mat('ember', '#ff5a34', 1, 1); mat('cloak', '#2f2b38', 0.3, 0.42); mat('plate', '#5a6274', 0.3, 0.74); mat('fur', '#6f6459', 0.35, 0.66); mat('paper', '#f4ecd8', 0.3, 1);
  mat('blush', '#dc8468', 0.6, 0.9); mat('room', '#59627c', 0.2, 1); mat('frame', '#6b4a2c', 0.35, 1); mat('gore', '#69121a', 1, 0.3); mat('steam', '#fff3dd', 0.1, 1);
  // 出場的人。w 多寬、h 多高、hat 頭上戴什麼
  var WHO = {
    shield: { coat: '#6d6a52', trim: '#7f8797', skin: '#c99a76', hair: '#3a2a20', boots: '#2b2724', w: 1.26, h: 1.07, hat: 'iron', armor: 1, mantle: 1, jaw: 1.1 },
    recruit: { coat: '#7d7a5c', trim: '#a4413a', skin: '#e0b28e', hair: '#5b3a22', boots: '#3a3029', w: 0.86, h: 0.95, hat: 'knit', scarf: 1, young: 1, jaw: 0.9 },
    commander: { coat: '#3f5688', trim: '#d6a743', skin: '#d6a784', hair: '#241f1e', boots: '#242128', w: 0.98, h: 1, hat: 'part', epaulet: 1, jaw: 1 },
    veteran: { coat: '#6d5a48', trim: '#8f7a55', skin: '#c08f70', hair: '#cfcabf', boots: '#2f2823', w: 1.03, h: 0.98, hat: 'grey', beard: 1, mantle: 1, jaw: 1 },
    cook: { coat: '#8c5a43', trim: '#e6dfcb', skin: '#d59a7a', hair: '#30221c', boots: '#2e2523', w: 1.24, h: 0.97, hat: 'cook', apron: 1, tash: 1, jaw: 1.16 },
    medic: { coat: '#b4b3a2', trim: '#a83a30', skin: '#d8ae8d', hair: '#8b8378', boots: '#33302f', w: 0.92, h: 0.99, hat: 'tied', strap: 1, band: 1, jaw: 0.95 },
    sentry: { coat: '#47695a', trim: '#b98f4a', skin: '#d8aa88', hair: '#27211d', boots: '#6b4a30', w: 0.96, h: 1, hat: 'fur', scarf: 1, jaw: 0.96 },
    courier: { coat: '#8a6238', trim: '#3f6f86', skin: '#dba488', hair: '#5a3826', boots: '#3a2c22', w: 0.94, h: 0.99, hat: 'part', scarf: 1, jaw: 0.95 },
    guard1: { coat: '#505f78', trim: '#7d8796', skin: '#cf9d78', hair: '#3a2c22', boots: '#2b2830', w: 1, h: 1, hat: 'pot', jaw: 1.02 },
    guard2: { coat: '#69655a', trim: '#6b7d64', skin: '#c6926f', hair: '#4a3020', boots: '#2e2925', w: 1.05, h: 1.01, hat: 'hood', stubble: 1, jaw: 1.06 },
    guard3: { coat: '#5f6c74', trim: '#8f6a45', skin: '#dcae8c', hair: '#8a5a30', boots: '#2b2a30', w: 0.95, h: 0.97, hat: 'cap', jaw: 0.95 },
    relief1: { coat: '#a3483a', trim: '#d9ad52', skin: '#d2a07a', hair: '#4a3322', boots: '#332923', w: 1.04, h: 1.02, hat: 'pot', stubble: 1, jaw: 1.04 },
    relief2: { coat: '#a8623c', trim: '#d9ad52', skin: '#d8ab88', hair: '#6d4527', boots: '#332923', w: 0.98, h: 0.99, hat: 'cap', jaw: 1 }
  };
  var SOFT = {}; SOFT[ID.blush] = 1;                                      // 皮膚：影子不要那麼硬
  Object.keys(WHO).forEach(function (k) { var q = WHO[k]; ['coat', 'trim', 'skin', 'hair', 'boots'].forEach(function (c) { q['_' + c] = mat(k + c, q[c], c === 'skin' ? 0.4 : 0.6, c === 'skin' ? 0.93 : 0); if (c === 'skin') SOFT[q._skin] = 1; }); });

  // 色階：和 vista.js 一樣 12 階、4×4 網點
  function rgb(h) { return [parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255]; }
  var RAMP = {
    warm: ['#070405', '#120a0a', '#20120f', '#321c14', '#482a1b', '#623a22', '#80502d', '#a06a3a', '#bf8a4d', '#d9ae6c', '#edd095', '#fbeec6'].map(rgb),
    cold: ['#05060a', '#0a0d16', '#121726', '#1c2437', '#29344b', '#3a4861', '#50617b', '#6b7d97', '#8b9cb3', '#afbdcf', '#d3deea', '#eef4fa'].map(rgb),
    photo: ['#0c0806', '#1a120d', '#2a1f17', '#3d2f23', '#524131', '#695541', '#826b53', '#9c8468', '#b59d80', '#cdb79a', '#e2d0b6', '#f3e6cf'].map(rgb),
    ember: ['#050406', '#12060a', '#26080e', '#430c14', '#69121a', '#96201f', '#c93a28', '#f06a3a', '#ff9a56', '#ffcf8e', '#fff1cf', '#fff1cf'].map(rgb)
  }, STEPS = 11, OWN = { warm: 1, cold: 0.42, photo: 0 };
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; }), LUTS = {};
  function lut(mood) {
    if (LUTS[mood]) return LUTS[mood];
    var o = new Uint32Array(HEX.length * 64 * 16), R = RAMP[mood], n, i, b, k;
    for (n = 0; n < HEX.length; n++) {
      var h = HEX[n], tone = [], hot = (n === ID.ember || n === ID.gore) && mood !== 'photo', own = n === ID.bone && mood === 'cold' ? 0.7 : h[3] * OWN[mood];
      for (k = 0; k <= STEPS; k++) { var c = hot ? RAMP.ember[k] : R[k], y = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, w = hot ? 0 : own * (k > 9 ? 0.7 : 1); tone.push((255 << 24 | byte(mix(c[2], y * h[2], w)) << 16 | byte(mix(c[1], y * h[1], w)) << 8 | byte(mix(c[0], y * h[0], w))) >>> 0); }
      for (i = 0; i < 64; i++) for (b = 0; b < 16; b++) o[(n * 64 + i) * 16 + b] = tone[Math.min(STEPS, Math.floor(Math.min(1, i / 63 * h[4]) * STEPS + BAYER[b]))];
    }
    return (LUTS[mood] = o);
  }
  function byte(v) { return Math.round(clamp(v) * 255); }

  // ================================================================ 畫面的每一點：料子 M、多亮 L、離鏡頭多近 Z、哪一個東西 I、打過光沒有 F（0 不用打、1 還沒、2 打好了）
  var M = new Uint8Array(N), L = new Uint8Array(N), Z = new Float32Array(N), I = new Uint16Array(N), F = new Uint8Array(N), B = new Float32Array(N), DIM = new Float32Array(N);
  (function () { for (var i = 0; i < N; i++) { var a = (i % W - 240) / 300, b = ((i / W | 0) - 128) / 190; DIM[i] = clamp(1.12 - (a * a + b * b) * 0.62); } })();
  var cx0 = 0, cy0 = 0, cx1 = W, cy1 = H, cur = 0, lay = 0, bx0 = W, by0 = H, bx1 = 0, by1 = 0, BLEND = 2.6;
  var lx = -0.42, ly = -0.62, lz = 0.66, amb = 0.2, dif = 0.7, rx = 0.6, ry = -0.5, rim = 0.35;
  function clip(a, b, c, d) { cx0 = a === undefined ? 0 : Math.max(0, Math.round(a)); cy0 = b === undefined ? 0 : Math.max(0, Math.round(b)); cx1 = c === undefined ? W : Math.min(W, Math.round(c)); cy1 = d === undefined ? H : Math.min(H, Math.round(d)); }
  // 主光從哪裡來、暗的地方多亮、主光多強；後面打過來的光從哪一邊、多強
  function light(x, y, z, a, d, X, Y, r) { shade(); var n = Math.sqrt(x * x + y * y + z * z); lx = x / n; ly = y / n; lz = z / n; amb = a; dif = d; if (X !== undefined) { n = Math.sqrt(X * X + Y * Y); rx = X / n; ry = Y / n; rim = r; } }
  function thing() { cur++; lay += 16; }                // 開始畫下一樣東西：蓋在前面畫的上面
  function setp(p, m, v) { M[p] = m; L[p] = v <= 0 ? 0 : (v >= 1 ? 255 : v * 255); F[p] = 0; I[p] = 0; Z[p] = lay; }
  function rect(x, y, w, h, m, v) { x = Math.round(x); y = Math.round(y); for (var j = Math.max(cy0, y); j < Math.min(cy1, y + h); j++) for (var i = Math.max(cx0, x); i < Math.min(cx1, x + w); i++) setp(j * W + i, m, v); }
  // 一點表面：同一樣東西裡面近的蓋住遠的，同一種料子接起來的地方抹圓
  function plot(p, z, m, b) {
    if (I[p] === cur && F[p] === 1) { var d = z - Z[p]; if (M[p] === m && d < BLEND && d > -BLEND) { var k = BLEND - Math.abs(d); z = Math.max(z, Z[p]) + k * k / (4 * BLEND); if (d < 0) b = B[p]; } else if (d <= 0) return; }
    M[p] = m; Z[p] = z; I[p] = cur; F[p] = 1; B[p] = b;
  }
  function touch(x0, y0, x1, y1) { if (x0 < bx0) bx0 = x0; if (y0 < by0) by0 = y0; if (x1 > bx1) bx1 = x1; if (y1 > by1) by1 = y1; }
  // 表面的樣子：u 沿著、v 橫著（跟著東西走，不是跟著畫面走），s = 哪一件；回傳凸出來多少個像素
  var SKIN = 0, WOOL = 1, STEEL = 2, FUR = 3, HIDE = 4, WOOD = 5, LUMP = 6, SLEEVE = 7;
  function grain(k, u, v, s) {
    if (!k) return 0;
    if (k === WOOL) return (vn(u / 7 + s, v / 3.4) - 0.5) * 1.7 + (vn(u / 2 + s, v / 1.7 + 9) - 0.5) * 0.7;
    if (k === SLEEVE) return Math.sin(u * 0.62 + vn(v / 4 + s, u / 9) * 5) * 0.55 + (vn(u / 3 + s, v / 2.4) - 0.5) * 1.1;
    if (k === STEEL) return (vn(u / 6 + s, v / 6) - 0.5) * 1.3 + (vn(u / 2 + s, v / 2 + 5) - 0.5) * 0.6;
    if (k === FUR) return (vn(u / 5 + s, v / 1.5) - 0.5) * 2.6 + (vn(u / 2.4 + s, v / 1.1 + 4) - 0.5) * 1.5;
    if (k === HIDE) return (vn(u / 5 + s, v / 4) - 0.5) * 1.2;
    if (k === WOOD) return (vn(u / 14 + s, v / 1.4) - 0.5) * 1.1;
    if (k === LUMP) return (vn(u / 3.4 + s, v / 3.4) - 0.5) * 2.2;
    return 0;
  }
  // 一節圓頭的管子，a、b = [x, y, 近]
  function tube(a, b, ra, rb, m, tex, seed, bias) {
    var r = Math.max(ra, rb), hairy = tex === FUR ? 1.6 : 0, x0 = Math.max(cx0, Math.floor(Math.min(a[0], b[0]) - r - hairy)), x1 = Math.min(cx1 - 1, Math.ceil(Math.max(a[0], b[0]) + r + hairy)), y0 = Math.max(cy0, Math.floor(Math.min(a[1], b[1]) - r - hairy)), y1 = Math.min(cy1 - 1, Math.ceil(Math.max(a[1], b[1]) + r + hairy)), dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, len = Math.sqrt(q), x, y; if (x0 > x1 || y0 > y1) return; touch(x0, y0, x1, y1); seed = seed || 0; bias = bias || 0;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var px = x + 0.5 - a[0], py = y + 0.5 - a[1], t = q > 0.5 ? (px * dx + py * dy) / q : 0, tt = t; t = t < 0 ? 0 : (t > 1 ? 1 : t);
      var ex = px - dx * t, ey = py - dy * t, rr = ra + (rb - ra) * t, d = ex * ex + ey * ey, side = len > 0.7 ? (px * dy - py * dx) / len : px, up = len > 0.7 ? tt * len : py; if (hairy) rr += (vn(up / 1.6 + seed, side / 1.6) - 0.45) * 3; if (rr <= 0 || d >= rr * rr) continue;
      plot(y * W + x, a[2] + (b[2] - a[2]) * t + Math.sqrt(rr * rr - d) + grain(tex, up, side, seed), m, bias);
    }
  }
  // 一顆橢圓的球；cut = 只畫這條線以上、low = 只畫這條線以下、ang = 歪多少
  function ball(c, ax, ay, az, m, tex, seed, bias, cut, low, ang) {
    var hairy = tex === FUR ? 1.2 : 0, R = ang ? Math.max(ax, ay) : 0, wx = R || ax, wy = R || ay, x0 = Math.max(cx0, Math.floor(c[0] - wx - hairy)), x1 = Math.min(cx1 - 1, Math.ceil(c[0] + wx + hairy)), y0 = Math.max(cy0, Math.floor(c[1] - wy - hairy)), y1 = Math.min(cy1 - 1, Math.ceil(c[1] + wy + hairy)), x, y, ca = Math.cos(ang || 0), sa = Math.sin(ang || 0); if (cut !== undefined && cut !== null) y1 = Math.min(y1, Math.floor(cut)); if (low !== undefined) y0 = Math.max(y0, Math.floor(low)); if (x0 > x1 || y0 > y1) return; touch(x0, y0, x1, y1); seed = seed || 0; bias = bias || 0;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      var u = x + 0.5 - c[0], v = y + 0.5 - c[1], a = (u * ca + v * sa) / ax, b = (v * ca - u * sa) / ay, d = a * a + b * b; if (hairy) d *= 1 - (vn(u / 1.7 + seed, v / 1.7) - 0.5) * 0.42; if (d >= 1) continue;
      plot(y * W + x, c[2] + az * Math.sqrt(1 - d) + grain(tex, v, u, seed), m, bias);
    }
  }
  // 一圈一圈疊起來的東西：衣服、斗篷、桶子。prof = 由上到下 [x, y, 近, 半寬, 半深]
  // o: yaw 轉到哪一邊（弧度）、fold 皺褶多深（上、下）、nf 幾道、rag 下緣多破、span 只有前面這麼寬、stave 一片一片拼的、slit 中間一條縫、sway 皺褶往旁邊盪多少
  function robe(prof, m, tex, seed, o, bias) {
    o = o || {}; seed = seed || 0; bias = bias || 0; var n = prof.length, top = prof[0][1], end = prof[n - 1][1], y0 = Math.max(cy0, Math.floor(top)), y1 = Math.min(cy1 - 1, Math.ceil(end + (o.rag || 0))), j = 0, y, x, yaw = o.yaw || 0, nf = o.nf || 9; if (y0 > y1) return;
    for (y = y0; y <= y1; y++) {
      var yy = y + 0.5; while (j < n - 2 && yy > prof[j + 1][1]) j++;
      var A = prof[j], C = prof[j + 1], t = clamp((yy - A[1]) / Math.max(0.01, C[1] - A[1])), k = t * t * (3 - 2 * t) * 0.6 + t * 0.4, cx = mix(A[0], C[0], t), cz = mix(A[2], C[2], t), hw = mix(A[3], C[3], k), hd = mix(A[4], C[4], k), T = (yy - top) / (end - top), fo = o.fold ? mix(o.fold[0], o.fold[1], T) : 0, X0 = Math.max(cx0, Math.floor(cx - hw - 1)), X1 = Math.min(cx1 - 1, Math.ceil(cx + hw + 1)); if (X0 > X1) continue; touch(X0, y, X1, y);
      for (x = X0; x <= X1; x++) {
        var a = (x + 0.5 - cx) / hw; if (tex === FUR) a *= 1 - (vn(yy / 1.7 + seed, x > cx ? 3 : 8) - 0.5) * 0.16; if (a <= -1 || a >= 1) continue;
        var th = Math.asin(a) - yaw, z = cz + hd * Math.sqrt(1 - a * a); if (th < -PI) th += 2 * PI; else if (th > PI) th -= 2 * PI; if (o.span && Math.abs(th) > o.span) continue;
        if (o.rag && yy > end - o.rag + o.rag * 2 * vn(th * 5 + seed, 2)) continue;
        if (fo) z += fo * Math.sin(th * nf + (o.sway || 0) * T + vn(th * 2 + seed, T * 3) * 4) * (0.7 + 0.6 * vn(th * 3 + seed, 7));
        if (o.stave) { var f = th * o.stave - Math.floor(th * o.stave); if (f < 0.13) z -= 1.3; }
        if (o.slit && Math.abs(th) < 0.07) z -= 1.5;
        if (o.ridge) z += o.ridge * Math.max(0, 1 - Math.abs(th) / 0.3);
        if (o.lame) { f = (yy - top) / o.lame; f -= Math.floor(f); if (f < 0.16) z -= 1; else if (f < 0.4) z += 0.5; }
        plot(y * W + x, z + grain(tex, yy - top, th * hw * 0.8, seed), m, bias);
      }
    }
  }
  // 直接改表面的料子（眼睛、嘴）：只改得到這樣東西看得見的那一面
  function dab(p, w, h, m, b) { var X = Math.round(p[0] - w / 2), Y = Math.round(p[1] - h / 2), x, y, i; for (y = Math.max(cy0, Y); y < Math.min(cy1, Y + h); y++) for (x = Math.max(cx0, X); x < Math.min(cx1, X + w); x++) { i = y * W + x; if (I[i] === cur && F[i] === 1 && Z[i] < p[2] + 4) { M[i] = m; B[i] = b || 0; } } }
  function pit(p, ax, ay, m, b, deep) { for (var y = Math.max(cy0, Math.floor(p[1] - ay)); y <= Math.min(cy1 - 1, p[1] + ay); y++) for (var x = Math.max(cx0, Math.floor(p[0] - ax)); x <= Math.min(cx1 - 1, p[0] + ax); x++) { var u = (x + 0.5 - p[0]) / ax, v = (y + 0.5 - p[1]) / ay, i = y * W + x; if (u * u + v * v < 1 && I[i] === cur && F[i] === 1 && Z[i] < p[2] + 5) { M[i] = m; B[i] = b; Z[i] -= deep || 0; } } }

  // 打光：從 Z 算出每一點朝哪裡，再看往光的那一邊有沒有東西擋著
  var RAY = [2, 4, 7, 11, 16, 23];
  function shade() {
    if (bx1 < bx0) return;
    var x, y, p, i, k, h = Math.sqrt(lx * lx + ly * ly) || 1e-3, ux = lx / h, uy = ly / h, rise = lz / h, ox = [], oy = []; for (i = 0; i < RAY.length; i++) { ox[i] = Math.round(ux * RAY[i]); oy[i] = Math.round(uy * RAY[i]); }
    for (y = by0; y <= by1; y++) for (x = bx0; x <= bx1; x++) {
      p = y * W + x; if (F[p] !== 1) continue;
      var z = Z[p], c = I[p], a = x > 0 && I[p - 1] === c ? Z[p - 1] : z - 2.2, b = x < W - 1 && I[p + 1] === c ? Z[p + 1] : z - 2.2, d = y > 0 && I[p - W] === c ? Z[p - W] : z - 2.2, e = y < H - 1 && I[p + W] === c ? Z[p + W] : z - 2.2;
      var nx = (a - b) / 2, ny = (d - e) / 2; nx = nx > 3 ? 3 : (nx < -3 ? -3 : nx); ny = ny > 3 ? 3 : (ny < -3 ? -3 : ny);
      var nl = 1 / Math.sqrt(nx * nx + ny * ny + 1), dot = (nx * lx + ny * ly + lz) * nl, sh = 1, occ = 0;
      if (dot > 0) for (i = 0; i < RAY.length; i++) { var X = x + ox[i], Y = y + oy[i]; if (X < 0 || Y < 0 || X >= W || Y >= H) break; k = Z[Y * W + X] - z - RAY[i] * rise; if (k > 0.8 && k < 60 && F[Y * W + X]) { if (k > 3) { sh = 0.18; break; } sh = 0.55; } }
      // 旁邊有比較近的東西：凹下去的地方暗一點
      if (y > 3 && x > 3 && x < W - 4 && y < H - 4) { k = Z[p - 3] - z; if (k > 1.5) occ += k > 5 ? 1 : 0.6; k = Z[p + 3] - z; if (k > 1.5) occ += k > 5 ? 1 : 0.6; k = Z[p - 3 * W] - z; if (k > 1.5) occ += k > 5 ? 1 : 0.6; k = Z[p + 3 * W] - z; if (k > 1.5) occ += k > 5 ? 0.7 : 0.4; }
      var m = M[p], v = amb * (0.72 + 0.4 * nl - ny * nl * 0.25) + (dot > 0 ? dot * dif * sh : 0), back = (nx * rx + ny * ry) * nl; if (back > 0.45) v += (back - 0.45) * 1.8 * rim;
      if ((m === ID.steel || m === ID.plate || m === ID.iron || m === ID.gold) && dot > 0) v += Math.pow(Math.max(0, (nx * lx * 0.7 + ny * ly * 0.7 + 0.86) * nl), 16) * 0.3 * sh;
      if (SOFT[m]) v = 0.16 + 0.8 * (amb * 0.9 + dif * (0.35 + 0.65 * Math.max(0, dot) * Math.max(0.6, sh))) * (1 - 0.06 * occ) + B[p] + (back > 0.45 ? (back - 0.45) * rim : 0); else v = v * (1 - 0.17 * occ) + B[p]; L[p] = v <= 0 ? 0 : (v >= 1 ? 255 : v * 255); F[p] = 2;
    }
    bx0 = W; by0 = H; bx1 = 0; by1 = 0;
  }
  // 地上的影子
  function under(cx, cy, ax, ay, k) { for (var y = Math.max(0, Math.floor(cy - ay)); y < Math.min(H, cy + ay); y++) for (var x = Math.max(0, Math.floor(cx - ax)); x < Math.min(W, cx + ax); x++) { var u = (x - cx) / ax, v = (y - cy) / ay, d = 1 - u * u - v * v; if (d > 0 && !F[y * W + x]) L[y * W + x] *= 1 - k * Math.min(1, d * 1.6); } }

  // ================================================================ 一個人
  // 兩節的手腳：從 s 到 h，中間那一節往 p 的方向彎
  function bend(s, h, a, b, p) {
    var d = [h[0] - s[0], h[1] - s[1], h[2] - s[2]], n = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) || 1e-3, D = Math.min(n, a + b - 0.05), u = [d[0] / n, d[1] / n, d[2] / n], e = [s[0] + u[0] * D, s[1] + u[1] * D, s[2] + u[2] * D];
    var k = (a * a - b * b + D * D) / (2 * D), q = Math.sqrt(Math.max(0, a * a - k * k)), w = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], v = [p[0] - w * u[0], p[1] - w * u[1], p[2] - w * u[2]], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
    return [[s[0] + u[0] * k + v[0] / l * q, s[1] + u[1] * k + v[1] / l * q, s[2] + u[2] * k + v[2] / l * q], e];
  }
  /*
   * o: { who, x, y 腳底在畫面的哪裡, s 一單位幾個像素, yaw, hy 頭再轉多少, nod 低頭, tilt 頭歪, lean 身體往前傾, roll 身體往旁邊歪, up 整個人離地多高, sit 坐著（屁股多高）,
   *      walk 走到第幾步, lf rf 腳（左右是畫面看著他正面時的右左）, lh rh 手 [x, y, z], li ri 手上的東西, la ra 東西往哪邊歪, mouth 1 笑開 2 嚼 3 閉著 4 咬牙, eyes 1 笑瞇 2 眨, chew, swing 衣襬盪多少, br 呼吸, noLegs }
   */
  function person(o) {
    thing(); var q = WHO[o.who], S = o.s * q.h, wd = q.w, sd0 = q._coat * 1.7, base = lay, yaw = (o.yaw || 0) * PI / 180, c = Math.cos(yaw), s = Math.sin(yaw), up = o.up || 0, lean = o.lean || 0, roll = o.roll || 0, step = o.walk === undefined ? null : o.walk * PI * 2; BLEND = 1.7 * S;
    var hip = o.sit ? o.sit : 46 + (step === null ? 0 : Math.abs(Math.cos(step)) * 1.4 - 0.7), dh = hip - 46;
    var pt = function (p, body) {      // 身體的座標 → [畫面 x, 畫面 y, 近]
      var x = p[0], y = p[1], z = p[2], a, b;
      if (body) { y += dh; a = y - hip; z += Math.sin(lean) * a; b = Math.cos(lean) * a; x += Math.sin(roll) * b; y = hip + Math.cos(roll) * b; }
      return [Math.round(o.x + (x * c + z * s) * S), Math.round(o.y - (y + up) * S) - (body && p[1] > 60 ? o.br || 0 : 0), base + (z * c - x * s) * S];
    };
    var wide = function (x, z) { return Math.sqrt(x * x * c * c + z * z * s * s) * S; };
    var ring = function (y, x, z, ox, oz) { var p = pt([ox || 0, y, oz || 0], 1); return [p[0], p[1], p[2], wide(x, z), wide(z, x)]; };
    var i, p, r, sd, swing = o.swing || (step === null ? 0 : Math.sin(step * 2) * 1.6);

    // ---- 腳
    if (!o.noLegs) for (i = 0; i < 2; i++) {
      sd = i ? 1 : -1; p = i ? o.lf : o.rf;
      if (!p) p = o.sit ? [sd * 6, 0, 17] : (step === null ? [sd * 6, 0, sd * 1.5] : [sd * 4.6, Math.max(0, Math.sin(step + i * PI + 1.2)) * 6, Math.sin(step + i * PI) * 15]);
      var hp = [sd * 5 * wd, hip - 2, 0], an = [p[0], p[1] + 5, p[2]], kn = bend(hp, an, 22, 21, [sd * 0.25, 0.1, 1]);
      var A = pt(hp), K = pt(kn[0]), E = pt(kn[1]), T = pt([kn[1][0] + sd * 1.4, kn[1][1] - 2.2, kn[1][2] + 7]), bt = [(kn[0][0] + kn[1][0]) / 2, (kn[0][1] + kn[1][1]) / 2 + 2, (kn[0][2] + kn[1][2]) / 2], U = pt(bt);
      tube(A, K, 6 * wd * S, 4.6 * S, q._boots, SLEEVE, sd0 + i * 9, 0.05); tube(K, U, 4.7 * S, 4.2 * S, q._boots, SLEEVE, sd0 + i * 9 + 3, 0.05);
      tube(U, E, 4.4 * S, 3.5 * S, ID.dark, HIDE, i, 0.02); ball(U, 5 * S, 1.8 * S, 5 * S, ID.fur, FUR, i); tube(E, T, 3.4 * S, 2.7 * S, ID.dark, HIDE, i + 4, 0.03);
    }
    // ---- 大衣：肩膀窄、腰收起來、下襬張開，皺褶越往下越深
    var hem = o.sit ? 41 : 30, hz = o.sit ? 4 : -Math.abs(swing) * 0.7, fat = q.apron || q.armor ? 1.05 : 1;
    robe([ring(83, 5, 5), ring(80, 9.4 * wd, 6.4), ring(76, 12 * wd, 7.6 * wd), ring(68, 11.8 * wd, 8.6 * wd), ring(56, 10.2 * wd * fat, 8 * wd * fat), ring(50, 11.4 * wd * fat, 9 * wd * fat), ring(hem, 13.6 * wd, 11 * wd, swing * 0.8, hz)], q._coat, WOOL, sd0, { yaw: yaw, fold: [0.12 * S, 1.5 * S], nf: 10, rag: 1.4 * S, slit: !q.armor && !q.apron, sway: swing * 0.5 });
    robe([ring(85.5, 5.6, 5.8, 0, 0.6), ring(80, 7.4, 6.8, 0, 0.6)], q._coat, WOOL, sd0 + 5, { yaw: yaw, slit: 1 }, 0.05);      // 立起來的領子
    if (!q.apron) { robe([ring(55.4, 10.9 * wd * fat, 8.8 * wd * fat), ring(51.6, 11.1 * wd * fat, 9 * wd * fat)], ID.dark, HIDE, 2, { yaw: yaw }, 0.07); if (c > 0.3) { p = pt([0, 53.5, 9.6 * wd], 1); ball(p, 2.2 * S * c, 1.9 * S, 1.6 * S, ID.gold, SKIN); } }
    if (!q.armor && !q.apron) for (i = 0; i < 3; i++) if (c > 0.35) { p = pt([2.4, 74 - i * 6, 8.7 * wd - (i ? 0 : 0.6)], 1); ball(p, 0.95 * S, 0.95 * S, S, q._trim, SKIN, 0, 0.12); }
    if (q.armor) { robe([ring(80, 8 * wd, 6.6), ring(75, 12.2 * wd, 9.8 * wd), ring(68, 12.6 * wd, 11 * wd), ring(56, 11.4 * wd, 10.4 * wd)], ID.steel, STEEL, 7, { yaw: yaw, ridge: 2.2 * S, lame: 7 * S }); robe([ring(54, 11.8 * wd, 10.6 * wd), ring(40, 13.8 * wd, 13 * wd, 0, o.sit ? 3 : 0)], ID.iron, STEEL, 17, { yaw: yaw, lame: 4.4 * S, span: 1.25 }); }
    if (q.apron) robe([ring(73, 10 * wd, 10.4 * wd), ring(56, 11.4 * wd, 10.8 * wd), ring(50, 12.6 * wd, 11.8 * wd), ring(hem + 1, 14.4 * wd, 14 * wd, 0, hz)], q._trim, WOOL, 21, { yaw: yaw, span: 0.92, fold: [0.1, 0.9 * S], nf: 7 });
    if (q.strap) { p = [pt([-8, 80, 4.5], 1), pt([-3.5, 71, 9.2], 1), pt([4, 60, 9.6], 1), pt([10, 52, 7.5], 1)]; for (i = 0; i < 3; i++) if (c > 0) tube(p[i], p[i + 1], 1.2 * S, 1.2 * S, ID.dark, HIDE, 3, 0.1); r = pt([12.6, 46, 2.5], 1); robe([[r[0], r[1] - 5 * S, r[2], wide(4.4, 3), 3.4 * S], [r[0], r[1] + 5 * S, r[2], wide(5, 3.2), 3.8 * S]], ID.mug, HIDE, 4, { yaw: yaw }); }
    if (q.mantle) robe([ring(86, 5.6, 6, 0, 0.4), ring(82, 9.6 * wd, 8.4 * wd), ring(76, 14.8 * wd, 11 * wd), ring(70, 15.2 * wd, 11.6 * wd)], ID.fur, FUR, 9, { yaw: yaw, rag: 2.4 * S, fold: [0.3, 1.1 * S], nf: 12 }, q.armor ? -0.03 : 0.03);
    if (q.epaulet) for (sd = -1; sd <= 1; sd += 2) { p = pt([sd * 11.6, 78.6, 0], 1); ball(p, wide(4.6, 4), 1.9 * S, 4 * S, ID.gold, LUMP, 1); robe([[p[0], p[1], p[2], wide(4.6, 4), 4 * S], [p[0], p[1] + 3.4 * S, p[2], wide(4.9, 4.2), 4.2 * S]], ID.gold, SKIN, 2, { stave: 5, yaw: yaw }); }
    if (q.scarf) { robe([ring(86.6, 5.8, 6, 0, 1), ring(83, 8.2, 8, 0, 1), ring(79, 7.6, 7.6, 0, 1.4)], q._trim, WOOL, 11, { yaw: yaw, fold: [0.5 * S, 0.8 * S], nf: 3 }, 0.03); p = pt([3.4, 80, 8.4], 1); r = pt([4.6 + swing * 1.6, 70, 10.4], 1); var r2 = pt([5 + swing * 3, 61 + Math.abs(swing) * 1.5, 10.6], 1); tube(p, r, 2.2 * S, 2.6 * S, q._trim, WOOL, 12, 0.02); tube(r, r2, 2.6 * S, 2.8 * S, q._trim, WOOL, 12, 0.02); }
    // ---- 手
    var arm = function (n, h, item) {
      sd = n ? 1 : -1; if (!h) h = step === null ? [sd * 15.5 * wd, 45, 4] : [sd * 14.5 * wd, 46 + Math.abs(Math.sin(step)) * 2, Math.sin(step + (n ? 0 : PI)) * 12];
      var a = [sd * 11.4 * wd, 75, 0], e = bend(a, h, 17, 16, [sd * 0.75, -0.8, -0.35]), P = pt(a, 1), E = pt(e[0], 1), Q = pt(e[1], 1), k, V = [Q[0] - E[0], Q[1] - E[1], Q[2] - E[2]], vl = Math.sqrt(V[0] * V[0] + V[1] * V[1] + V[2] * V[2]) || 1, C = [Q[0] - V[0] / vl * 2.6 * S, Q[1] - V[1] / vl * 2.6 * S, Q[2] - V[2] / vl * 2.6 * S];
      tube(P, E, 5.1 * S, 4.1 * S, q._coat, SLEEVE, sd0 + 20 + n * 7, 0.01); tube(E, C, 4.2 * S, 3.3 * S, q._coat, SLEEVE, sd0 + 40 + n * 7, 0.01); tube([(E[0] + C[0] * 5) / 6, (E[1] + C[1] * 5) / 6, (E[2] + C[2] * 5) / 6], C, 3.9 * S, 3.9 * S, q._coat, WOOL, sd0 + 3, 0.06);
      if (q.band && n) { k = [(P[0] + E[0]) / 2, (P[1] + E[1]) / 2, (P[2] + E[2]) / 2]; ball(k, 5.4 * S, 2.6 * S, 5.4 * S, ID.white, WOOL, 2); dab([k[0], k[1], k[2] + 6 * S], Math.round(3 * S), Math.max(1, Math.round(S)), ID.red); dab([k[0], k[1], k[2] + 6 * S], Math.max(1, Math.round(S)), Math.round(3 * S), ID.red); }
      if (q.armor) { ball([P[0], P[1] - S, P[2]], 7.4 * S, 5.6 * S, 7 * S, ID.steel, STEEL, 30 + n); ball([P[0] + V[0] * 0, P[1] + 3.4 * S, P[2]], 6.6 * S, 4.4 * S, 6.6 * S, ID.steel, STEEL, 34 + n, -0.03); tube([(E[0] * 2 + C[0]) / 3, (E[1] * 2 + C[1]) / 3, (E[2] * 2 + C[2]) / 3], C, 4.6 * S, 4 * S, ID.iron, STEEL, 38 + n, 0.04); }
      ball([Q[0] + V[0] / vl * 1.4 * S, Q[1] + V[1] / vl * 1.4 * S, Q[2] + V[2] / vl * 1.4 * S], 2.9 * S, 3.2 * S, 2.9 * S, q._skin, SKIN, 0, 0.02);
      if (item) hold(item, Q, S, n, n ? o.la : o.ra);
      for (k = 0; k < 3; k++) ball([Q[0] - sd * 0.4 * S, Q[1] + (k * 1.9 - 1.9) * S, Q[2] + 2 * S + (item ? 4 * S : 0)], 2.5 * S, 1.1 * S, 1.8 * S, q._skin, SKIN, 0, 0.03);      // 手指
    };
    arm(0, o.rh, o.ri); arm(1, o.lh, o.li);
    // ---- 頭
    var HS = S * 0.9, hy = yaw + (o.hy || 0) * PI / 180, hc = Math.cos(hy), hs = Math.sin(hy), tl = (o.tilt || 0) + roll * 0.6, nod = o.nod || 0, nk = pt([0, 79, 0.5], 1), C = pt([0, 91.5, 1.8 + nod * 5], 1); C[1] = Math.round(C[1] + nod * 2.4 * S);
    var hp3 = function (x, y, z) { var a = y * Math.cos(nod) - z * Math.sin(nod), b = y * Math.sin(nod) + z * Math.cos(nod), u = x * hc + b * hs; return [C[0] + (u * Math.cos(tl) + a * Math.sin(tl)) * HS, C[1] - (a * Math.cos(tl) - u * Math.sin(tl)) * HS, C[2] + (b * hc - x * hs) * HS]; };
    var hb = function (x, y, z, ax, ay, az, m, tex, seed, bias, cut) { ball(hp3(x, y, z), Math.sqrt(ax * ax * hc * hc + az * az * hs * hs) * HS, ay * HS, Math.sqrt(az * az * hc * hc + ax * ax * hs * hs) * HS, m, tex, seed, bias, cut === undefined ? undefined : hp3(0, cut, z)[1]); };
    var ht = function (a, b, ra, rb, m, tex, seed, bias) { tube(hp3(a[0], a[1], a[2]), hp3(b[0], b[1], b[2]), ra * HS, rb * HS, m, tex, seed, bias); };
    var sk = q._skin, hair = q._hair, hat = q.hat, J = q.jaw, open = o.mouth === 1 ? 1.6 : 0; BLEND = 1.3 * HS;
    tube(nk, hp3(0, -4, -1), 4 * S, 3.8 * S, sk, SKIN, 0, -0.05);
    hb(0, 2.2, -0.6, 7, 8.4, 8, sk, SKIN);
    hb(0, -4 - open * 0.4, 2.2, 5.6 * J, 5.4 + open * 0.4, 5.6, sk, SKIN); hb(0, -8 - open, 4.8, 2.6 * J, 2, 2.6, sk, SKIN);      // 下巴
    for (sd = -1; sd <= 1; sd += 2) { hb(sd * 7.1, 0, -0.8, 1.2, 2.3, 1.8, sk, SKIN, 0, -0.04); hb(sd * 4.1, -1.6 + open * 0.3, 4.6, 2.4 + (o.mouth === 2 ? 0.7 : 0), 2 + (o.mouth === 2 ? 0.8 : 0), 2.6, sk, SKIN, 0, q.young || open ? 0.03 : 0); ht([sd * 1.2, 3.2, 7], [sd * 5, 3.4, 5], 1.05, 0.9, sk, SKIN, 0, 0.02); }
    ht([0, 2.6, 7.2], [0, -1.2, 9], 0.8, 1.3, sk, SKIN, 0, 0.03);
    if (hat === 'hood') hb(0, 2, -1.6, 8, 9.2, 8.2, q._coat, WOOL, 3); else if (hat === 'part' || hat === 'tied' || hat === 'grey') hb(0, 3.4, -2.6, 7.8, 8.2, 7.6, hair, FUR, sd0); else hb(0, 0.4, -2.2, 7.5, 6.8, 6.6, hair, FUR, sd0);
    if (hat === 'part' || hat === 'tied') { hb(-1, 7.4, 0.8, 7.6, 4.2, 7.4, hair, FUR, sd0 + 2, 0.02, 4.6); hb(3.2, 7.2, 4.6, 4, 2.4, 3.2, hair, FUR, sd0 + 4, 0.04); if (hat === 'tied') hb(0, 2, -10, 3, 3.4, 3.4, hair, FUR, 5); }
    if (hat === 'grey') { hb(0, 7.2, 0, 7.8, 4.4, 7.6, hair, FUR, sd0 + 2, 0.02, 5); for (sd = -1; sd <= 1; sd += 2) hb(sd * 6.8, 0, 0.2, 1.6, 5, 2.8, hair, FUR, sd0 + 3); }
    if (hat === 'iron') { hb(0, 4, 0, 8.7, 8.8, 9, ID.steel, STEEL, 40, 0, 3.4); if (hc < 0.5) hb(0, 0.6, -3, 8.8, 7.4, 8, ID.steel, STEEL, 41, 0.02); robeHat(hp3(0, 3.2, hc < 0 ? -1.6 : 0), 9.6, 10.6, 1.7, ID.iron); if (hc < 0) ht([0, 12.4, -2], [0, 4, -10.4], 1, 1, ID.iron, STEEL, 6, 0.04); ht([0, 4.6, 9], [0, -1, 9.8], 1.1, 0.9, ID.iron, STEEL, 4, 0.05); ht([0, 12.4, -2], [0, 6, 8.4], 0.9, 0.9, ID.iron, STEEL, 5, 0.04); }
    if (hat === 'pot') { hb(0, 4.4, 0, 8.4, 8, 8.8, ID.steel, STEEL, 44, -0.02, 4.4); robeHat(hp3(0, 4.4, 0.3), 11, 11.4, 1.3, ID.steel); }
    if (hat === 'knit') { hb(0, 6, -0.6, 8, 7.4, 8, q._trim, WOOL, 46, 0, 5); robeHat(hp3(0, 5.4, -0.2), 8.6, 8.8, 2.3, q._trim, WOOL); hb(0, 14, -1, 2.4, 2.3, 2.4, ID.white, FUR, 6); }
    if (hat === 'cap') { hb(0, 6.2, -0.8, 8.4, 5.2, 8.6, q._trim, WOOL, 48, 0, 5); hb(0, 4.8, 7.4, 5.8, 0.9, 4.4, q._trim, HIDE, 3, -0.04); }
    if (hat === 'fur') { hb(0, 9, -0.4, 7.8, 4.6, 8, q._trim, WOOL, 50); robeHat(hp3(0, 6, 0), 9, 9.2, 3, ID.fur, FUR); for (sd = -1; sd <= 1; sd += 2) hb(sd * 7.6, -1.6, -0.8, 2, 5.4, 3, ID.fur, FUR, 8); }
    if (hat === 'cook') { robeHat(hp3(0, 6.6, -0.4), 7.9, 8.1, 2.6, ID.white, WOOL); hb(-2.6, 11.4, -0.6, 6, 4.8, 6.4, ID.white, LUMP, 3); hb(3.6, 11.8, -0.4, 5.6, 4.6, 6, ID.white, LUMP, 9); }
    if (hat === 'hood') { hb(0, 6, -0.4, 8.6, 6.4, 8.6, q._coat, WOOL, 52, 0.02, 5.4); for (sd = -1; sd <= 1; sd += 2) ht([sd * 7.4, 5, 2.4], [sd * 5.4, -9, 2.6], 2, 2.4, q._coat, WOOL, 54, 0.02); }
    function robeHat(p, x, z, h, m, tex) { var w = Math.sqrt(x * x * hc * hc + z * z * hs * hs) * HS, d = Math.sqrt(z * z * hc * hc + x * x * hs * hs) * HS; ball([p[0], p[1], p[2]], w, h * HS, d, m, tex === undefined ? STEEL : tex, 60, 0.03, undefined, undefined, -tl); }
    // ---- 臉
    if (hc > -0.3) face(o, q, HS, hp3);
    if (q.beard) { hb(0, -7, 3.6, 5.8, 5.4, 5.2, hair, FUR, 70, 0.02); hb(0, -11.4, 4, 3.8, 4, 3.8, hair, FUR, 72); }
    if (q.beard || q.tash) for (sd = -1; sd <= 1; sd += 2) ht([sd * 0.6, -3.2, 8.4], [sd * 4.2, -4.4 + (o.mouth === 1 ? 0.8 : 0), 6.4], 1.2, 0.7, hair, FUR, 74, 0.03);
    if (hc > -0.3 && q.beard && o.mouth === 1) smile(hp3(0, -5, 9.6), 2.2 * HS, 1.9 * HS);
  }
  function face(o, q, S, P) {
    var u = Math.max(1, Math.round(S)), sd, a, e = o.eyes || 0, mo = o.mouth || 0, i, w, h, x;
    for (sd = -1; sd <= 1; sd += 2) {
      a = P(sd * 3.1, 1.2, 6.4); pit(a, 1.9 * S, S, q._skin, -0.03, 0);      // 眼窩
      if (e === 1) { w = Math.max(1, Math.round(1.5 * S)); for (x = -w; x <= w; x++) dab([a[0] + x, a[1] + (Math.abs(x) > w * 0.55 ? 1 : 0) - 0.5, a[2]], 1, S > 1.6 ? 2 : 1, ID.eye); }
      else if (e === 2) dab(a, Math.round(2.6 * S), 1, ID.eye);
      else if (S > 1.6) { dab(a, Math.round(2.8 * S), Math.round(1.2 * S), ID.white, -0.1); dab([a[0] + 0.5, a[1], a[2]], u + 1, Math.round(1.4 * S), ID.eye); dab([a[0], a[1] - S * 0.9, a[2]], Math.round(3.1 * S), 1, ID.eye); dab([a[0], a[1] - 1, a[2]], 1, 1, ID.white, 0.1); }
      else dab(a, 2, 2, ID.eye);
      i = mo === 4 ? [2.9, 4] : (e === 1 || mo === 1 ? [5.2, 4] : [4.6, 4]); a = P(sd * 1.9, i[0], 7.4); h = P(sd * 4.9, i[1], 5.8);      // 眉毛：開心的時候中間往上抬
      tube(a, h, 0.5 * S, 0.4 * S, q._hair, SKIN, 0, 0.02);
      if (q.young || mo === 1) pit(P(sd * 4.6, -2, 5.6), 1.4 * S, 0.9 * S, ID.blush, 0, 0);
    }
    dab(P(0, -2, 9.6), Math.max(2, Math.round(1.8 * S)), 1, q._skin, -0.13);      // 鼻子底下
    if (q.stubble) pit(P(0, -6.4, 6.4), 4.4 * S, 3 * S, q._skin, -0.06, 0);
    if (q.beard) return; a = P(0, -4.4, 7.6);
    if (mo === 1) smile(a, 2.7 * S, 2.6 * S);
    else if (mo === 2) { i = 0.6 + 0.6 * Math.abs(Math.sin((o.chew || 0) * PI)); pit(a, 1.4 * S, i * S, ID.mouth, 0.1, 0.4); dab([a[0], a[1] + (i + 0.6) * S, a[2]], Math.round(2 * S), 1, ID.lip); }
    else if (mo === 4) { dab(a, Math.round(3.8 * S), Math.max(1, Math.round(1.2 * S)), ID.white, -0.1); dab([a[0], a[1] + S, a[2]], Math.round(3.4 * S), 1, ID.lip); }
    else { w = Math.max(2, Math.round(1.7 * S)); for (x = -w; x <= w; x++) dab([a[0] + x, a[1] - (mo !== 3 && Math.abs(x) > w * 0.6 ? 1 : 0), a[2]], 1, 1, ID.mouth, 0.22); dab([a[0], a[1] + S, a[2]], Math.round(2 * S), 1, ID.lip, 0.02); }
  }
  // 笑開的嘴：兩邊往上翹，上面一排牙
  function smile(p, w, h) { for (var x = -Math.round(w); x <= w; x++) { var k = x / (w + 0.5), top = Math.round(p[1] - k * k * h * 0.42), low = Math.round(p[1] + h * (0.75 * Math.sqrt(1 - k * k)) - k * k * h * 0.2), y; for (y = top; y <= low; y++) dab([p[0] + x + 0.5, y + 0.5, p[2] + 2], 1, 1, y === top || (y === top + 1 && h > 4) ? ID.white : (y > low - h * 0.3 && h > 3 ? ID.lip : ID.mouth), y === top ? 0.1 : 0.14); } }
  // 手上的東西
  function hold(k, p, S, n, turn) {      // turn = 拿著的東西往哪邊歪（度；0 = 直的）
    var x = p[0], y = p[1], z = p[2] + 1.5 * S, a = (turn === undefined ? -16 : turn) * PI / 180, dx = Math.sin(a), dy = -Math.cos(a), sd = n ? 1 : -1;
    if (k === 'mug') tankard(x, y + 4.6 * S, z, S, sd);
    else if (k === 'ladle') { tube([x - dx * 3 * S, y - dy * 3 * S, z], [x + dx * 17 * S, y + dy * 17 * S, z], 0.9 * S, 0.8 * S, ID.steel, SKIN); ball([Math.round(x + dx * 19 * S), Math.round(y + dy * 19 * S), z], 4.2 * S, 3.4 * S, 3 * S, ID.steel, STEEL, 2); ball([Math.round(x + dx * 19 * S), Math.round(y + dy * 19 * S) - S, z + 1.4 * S], 2.8 * S, 1.6 * S, 1.8 * S, ID.iron, SKIN); }
    else if (k === 'spoon') { tube([x, y, z], [x, y - 7 * S, z], 0.7 * S, 0.6 * S, ID.steel, SKIN); ball([x, y - 8 * S, z], 1.9 * S, 1.6 * S, 1.4 * S, ID.steel, SKIN); }
    else if (k === 'bread') { ball([x, y - 3 * S, z], 5 * S, 3.4 * S, 3 * S, ID.bread, LUMP, 5); }
    else if (k === 'dish') { feast.roast(x, y - 3 * S, S * 1.15, z); }
  }
  function tankard(x, y, z, S, sd) {      // y = 杯底
    var r = 4.1 * S; tube([x + sd * r * 1.05, y - 7.4 * S, z], [x + sd * r * 1.62, y - 5 * S, z], 0.8 * S, 0.8 * S, ID.iron, SKIN); tube([x + sd * r * 1.62, y - 5 * S, z], [x + sd * r * 1.05, y - 2 * S, z], 0.8 * S, 0.8 * S, ID.iron, SKIN);
    robe([[x, y - 10 * S, z, r * 0.92, r], [x, y, z, r, r * 1.06]], ID.mug, WOOD, 3, { stave: 2.6 });
    [8.4, 2.6].forEach(function (h) { robe([[x, y - h * S, z, r * 1.04, r * 1.14], [x, y - (h - 1.2) * S, z, r * 1.05, r * 1.15]], ID.iron, SKIN, 0, null, 0.08); });
    ball([x - 1.6 * S, y - 10.4 * S, z + S], 2.8 * S, 1.9 * S, 2.8 * S, ID.foam, LUMP, 2); ball([x + 1.7 * S, y - 10.8 * S, z + S], 2.6 * S, 1.8 * S, 2.6 * S, ID.foam, LUMP, 6); ball([x - 2.4 * S, y - 8.6 * S, z + 3 * S], 1 * S, 1.9 * S, 1.6 * S, ID.foam, SKIN);
  }

  // ================================================================ 桌上的東西
  var feast = {
    roast: function (x, y, s, z) { z = z || lay; ball([x, y - s, z], 17 * s, 3.6 * s, 6 * s, ID.steel, STEEL, 3); ball([x - 1.5 * s, y - 6.6 * s, z + 3 * s], 11 * s, 7 * s, 8 * s, ID.meat, LUMP, 4, 0.05); ball([x + 5 * s, y - 5 * s, z + 6 * s], 6 * s, 4.4 * s, 5 * s, ID.meat, LUMP, 8, 0.05); tube([x + 8 * s, y - 5.6 * s, z + 7 * s], [x + 14 * s, y - 10 * s, z + 6 * s], 2.6 * s, 1.1 * s, ID.meat, LUMP, 9, 0.04); tube([x + 14 * s, y - 10 * s, z + 6 * s], [x + 17 * s, y - 12 * s, z + 6 * s], 0.9 * s, 1.3 * s, ID.bone, SKIN); for (var i = 0; i < 4; i++) ball([x - (13 - i * 1.6) * s, y - (2.6 + i % 2 * 1.6) * s, z + 7 * s], 2.6 * s, 1.9 * s, 2 * s, ID.green, LUMP, i); },
    loaf: function (x, y, s) { ball([x, y - 4 * s, lay], 11 * s, 5 * s, 7 * s, ID.bread, LUMP, 3, 0, y); for (var i = -1; i <= 1; i++) tube([x + i * 5 * s - 1, y - 7.4 * s, lay + 6 * s], [x + i * 5 * s + 2 * s, y - 4 * s, lay + 7 * s], 0.7 * s, 0.7 * s, ID.white, SKIN, 0, -0.02); },
    pie: function (x, y, s) { robe([[x, y - 5 * s, lay, 12.6 * s, 8 * s], [x, y, lay, 10 * s, 7 * s]], ID.iron, STEEL, 2, { stave: 5 }); ball([x, y - 5.6 * s, lay + 2 * s], 12.8 * s, 3.4 * s, 8 * s, ID.bread, LUMP, 7, 0.04); for (var i = -1; i <= 1; i++) tube([x + i * 5 * s - 1.4 * s, y - 6.8 * s, lay + 9 * s], [x + i * 5 * s + 1.4 * s, y - 5 * s, lay + 10 * s], 0.7 * s, 0.7 * s, ID.meat, SKIN, 0, -0.05); },
    apples: function (x, y, s) { [[-5, -7], [4, -7.4], [0, -11]].forEach(function (q, i) { ball([x + q[0] * s, y + q[1] * s, lay - i], 3.9 * s, 3.8 * s, 3.9 * s, ID.red, SKIN); }); robe([[x, y - 5 * s, lay, 10 * s, 6 * s], [x, y, lay, 6 * s, 5 * s]], ID.mug, WOOD, 4); },
    bowl: function (x, y, s) { ball([x, y - 4 * s, lay], 8 * s, 5 * s, 6 * s, ID.mug, WOOD, 2, 0, y, y - 4.6 * s); ball([x, y - 4.8 * s, lay], 8 * s, 1.9 * s, 3 * s, ID.ale, LUMP, 5, 0.03); },
    mug: function (x, y, s) { tankard(x, y, lay, s, 1); },
    pot: function (x, y, s) { ball([x, y - 9 * s, lay], 15 * s, 10 * s, 11 * s, ID.iron, STEEL, 6, 0.02, y, y - 14 * s); ball([x, y - 14.4 * s, lay], 15.8 * s, 2.8 * s, 6 * s, ID.iron, STEEL, 8, 0.1); ball([x, y - 14.8 * s, lay + 5 * s], 13 * s, 1.8 * s, 3 * s, ID.ale, LUMP, 5); },
    barrel: function (x, y, s) { robe([[x, y - 34 * s, lay, 11 * s, 9 * s], [x, y - 26 * s, lay, 13.6 * s, 11 * s], [x, y - 17 * s, lay, 14.8 * s, 12 * s], [x, y - 8 * s, lay, 13.6 * s, 11 * s], [x, y, lay, 11 * s, 9 * s]], ID.table, WOOD, 6, { stave: 3.4 }); ball([x, y - 34 * s, lay], 10.6 * s, 2.6 * s, 4 * s, ID.table, WOOD, 7, 0.08); [[32, 11.8], [25, 14], [11, 14.4], [4, 12.4]].forEach(function (q) { robe([[x, y - q[0] * s, lay, q[1] * s, q[1] * 0.88 * s], [x, y - (q[0] - 2.4) * s, lay, (q[1] + (q[0] > 17 ? 0.5 : -0.5)) * s, q[1] * 0.88 * s]], ID.iron, STEEL, 9, null, 0.06); }); }
  };
  function put(k, x, y, s) { thing(); BLEND = 1; under(x, y, 15 * s, 3.4 * s, 0.5); feast[k](Math.round(x), Math.round(y), s); }
  // 冒上來的熱氣：8 格一個循環，一點一點散開
  function steam(x, y, t, n) { shade(); for (var i = 0; i < n; i++) { var f = (fr + i * 3) % 8, X = Math.round(x + (i - (n - 1) / 2) * 9), Y = Math.round(y - f * 3); for (var j = 0; j < 9; j++) { var w = 1 + j * 0.45, c = X + Math.sin(j * 0.7 + f * 0.8 + i) * (1 + j * 0.3); for (var a = Math.floor(c - w); a <= c + w; a++) { var b = Y - j * 2, k; for (k = 0; k < 2; k++) { var p = (b - k) * W + a; if (b - k < 0 || a < 0 || a >= W) continue; var v = L[p] + 62 * (1 - Math.abs(a - c) / (w + 0.5)) * (1 - f / 9) * (1 - j / 10); L[p] = v > 255 ? 255 : v; } } } } }
  // 碰一下：往外的短線，3 格
  function knock(x, y, f, r) { if (f < 0 || f > 2) return; shade(); for (var i = 0; i < 7; i++) { var a = (i / 7 + 0.04) * PI * 2, d = (r || 8) + f * 4, n = 3 - f; for (var j = 0; j <= n; j++) rect(x + Math.cos(a) * (d + j * 2), y + Math.sin(a) * (d + j * 2) * 0.8, 1 + (j < 2 ? 1 : 0), 1, ID.foam, 0.95 - j * 0.12); } }
  // 一張桌子：y = 桌面前緣
  function table(x0, x1, y, h, legs, deep) {      // deep = 桌面看得到多深
    shade(); lay += 16; var x, j, D = deep || 9;
    for (j = -D; j < h; j++) for (x = Math.max(0, x0 + (j < 0 ? -j * 0.5 | 0 : 0)); x < Math.min(W, x1 - (j < 0 ? -j * 0.5 | 0 : 0)); x++) {
      var p = (y + j) * W + x, g = vn(x / 23, j / 2 + 4) * 0.5 + vn(x / 5, j + 9) * 0.5, v = j < 0 ? 0.42 + g * 0.24 - (deep ? 0.12 * (-j / D) + ((j + 99) % 15 < 1 ? 0.14 : 0) : 0) : (j < 8 ? 0.27 + g * 0.16 : 0.12 + g * 0.1); if (y + j >= H || y + j < 0) continue;
      if (j >= 8 && legs) { if (x - x0 < 8 || x1 - x > 8) { if (!(x - x0 > 5 && x - x0 < 17) && !(x1 - x > 5 && x1 - x < 17)) continue; } }
      if (j < 0 && vn(x / 40 + 9, j / 9) > 0.72) v -= 0.06; if (j === 0) v = 0.58 + g * 0.12; if (j === 8) v = 0.06; if (j > 8 && j < 13) v *= 0.55; setp(p, ID.table, v);
    }
  }

  // ================================================================ 背景：先算好存著
  var BG = {};
  function keep(name) { return BG[name] || (BG[name] = { m: new Uint8Array(N), l: new Uint8Array(N) }); }
  function load(name) { M.set(BG[name].m); L.set(BG[name].l); Z.fill(0); I.fill(0); F.fill(0); cur = 0; lay = 40; clip(); }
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
      if (y >= o.fy) { m = ID.floor; v = planks(x, y, o.fy) * (y < o.fy + 5 ? 0.6 : 1.15); } else { m = ID.wall; v = logs(x, y, 17); if ((x + 60) % 160 < 11) { m = ID.beam; v = 0.42 + 0.2 * Math.sin((x + 60) % 160 / 11 * PI) + (vn(x / 2, y / 15) - 0.5) * 0.14; if ((x + 60) % 160 === 0) v = 0.1; } if (y < 16) { m = ID.beam; v = 0.32 + (vn(x / 30, y / 2) - 0.5) * 0.12 - (y > 12 ? 0.2 : 0); } }
      v *= k;
      for (i = 0; i < (o.win || []).length; i++) {
        q = o.win[i]; if (x < q[0] - 5 || x > q[2] + 5 || y < q[1] - 5 || y > q[3] + 7) continue;
        if (x < q[0] || x > q[2] || y < q[1] || y > q[3]) { m = ID.beam; v = y > q[3] ? 0.75 : 0.45; } else { var cw = (q[2] - q[0]) / 3, ch = (q[3] - q[1]) / 2, e = ((x - q[0]) % cw) < 2 || ((y - q[1]) % ch) < 2; m = e ? ID.beam : ID.glass; v = e ? 0.34 : 1 + 0.16 * vn(x / 9, y / 9) - 0.14 * (y - q[1]) / (q[3] - q[1]); }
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
  var jobs = [['', function (n, y) { if (y < 3) lut(['warm', 'cold', 'photo'][y]); }], ['day', glassRow], ['night', glassRow]].concat(Object.keys(HALL).map(function (k) { return [k, hallRow]; })), job = 0, row = 0;
  function warm(ms) {
    var t0 = Date.now();
    while (job < jobs.length) { jobs[job][1](jobs[job][0], row++); if (row >= H) { row = 0; job++; } if (ms !== undefined && Date.now() - t0 >= ms) break; }
    return job >= jobs.length;
  }
  function ready(name) { while (!BG[name] || job < jobs.length && jobs.map(function (q) { return q[0]; }).indexOf(name) >= job) { if (warm(50)) break; } }

  // ================================================================ 另一種身體（框裡的）。o = { x, y, s, yaw, hy, walk, arms 舉多高 0～1, nod }；比例照 vista.js 路中間的那個輪廓
  var HORN = [[5, 85, 1, 15, 94, -3], [15, 94, -3, 25, 107, -7], [25, 107, -7, 24, 122, -4], [15, 94, -3, 9, 110, 3], [25, 107, -7, 37, 114, -13], [20, 100, -5, 33, 101, 3], [24, 115, -5, 16, 125, 1]], HR = [3.2, 2.6, 2.6, 2.1, 2.1, 0.8, 2, 0.7, 2, 0.7, 1.9, 0.7, 1.5, 0.6];
  function beast(o) {
    thing(); var S = o.s, base = lay, yaw = o.yaw * PI / 180, c = Math.cos(yaw), s = Math.sin(yaw), step = o.walk === undefined ? null : o.walk * PI * 2, bob = step === null ? 0 : Math.abs(Math.cos(step)) * 1.8, i, j, sd; BLEND = 2 * S;
    var hy = yaw + (o.hy || 0) * PI / 180, hc = Math.cos(hy), hs = Math.sin(hy), a = o.arms || 0;
    var pt = function (x, y, z) { return [Math.round(o.x + (x * c + z * s) * S), Math.round(o.y - (y + (y > 20 ? bob : 0)) * S) - (y > 54 ? o.br || 0 : 0), base + (z * c - x * s) * S]; };
    var hd = function (x, y, z) { y -= 79; var q = pt(0, 79 + 6 * Math.abs(s) - (o.nod || 0) * 4, 8 + 7 * Math.abs(s) + (o.nod || 0) * 4);      // 側著站的時候頭往前伸，不會被肩膀擋住
      return [q[0] + (x * hc + z * hs) * S, q[1] - y * S, q[2] + (z * hc - x * hs) * S]; };
    var W2 = function (x, z) { return Math.sqrt(x * x * c * c + z * z * s * s) * S; }, H2 = function (x, z) { return Math.sqrt(x * x * hc * hc + z * z * hs * hs) * S; };
    var ring = function (y, x, z, oz) { var p = pt(0, y, oz || 0); return [p[0], p[1], p[2], W2(x, z), W2(z, x)]; };
    // 腳、破披風
    for (i = 0; i < 2; i++) {
      sd = i ? 1 : -1; var fz = step === null ? 0 : Math.sin(step + i * PI) * 13, fy = step === null ? 0 : Math.max(0, Math.sin(step + i * PI + 1.2)) * 5, f = [sd * 10, 5 + fy, fz], k = bend([sd * 9, 40, 0], f, 19, 18, [sd * 0.4, 0, 1]), K = pt.apply(0, k[0]), A = pt.apply(0, f);
      tube(pt(sd * 9, 40, 0), K, 9 * S, 7.6 * S, ID.cloak, FUR, 1 + i); tube(K, A, 7 * S, 6 * S, ID.plate, STEEL, 3 + i); ball(K, 7.4 * S, 6 * S, 8 * S, ID.plate, STEEL, 5 + i, 0.03); tube(A, pt(sd * 11, 3 + fy, fz + 9), 6 * S, 4.4 * S, ID.plate, STEEL, 7 + i);
    }
    robe([ring(78, 14, 6, -8), ring(62, 21, 7, -10), ring(36, 23, 8, -12), ring(15, 26, 10, -14)], ID.cloak, WOOL, 5, { yaw: yaw, rag: 9 * S, fold: [0.6 * S, 2.6 * S], nf: 8, sway: step === null ? 0 : Math.sin(step) * 0.8 });
    // 身體
    robe([ring(80, 13, 10), ring(72, 21, 15, 1), ring(62, 21.5, 17, 2), ring(50, 16.5, 14, 1), ring(38, 16, 13)], ID.plate, STEEL, 6, { yaw: yaw, ridge: 3 * S, lame: 9 * S });
    robe([ring(47, 17, 14.4, 0.5), ring(42, 17.4, 14.8, 0.5)], ID.dark, HIDE, 3, { yaw: yaw }, 0.06); robe([ring(43, 15.6, 14.4, 1), ring(22, 17, 15, 3)], ID.cloak, FUR, 8, { yaw: yaw, rag: 7 * S, fold: [0.6 * S, 2 * S], nf: 9 });
    robe([ring(86, 11, 9, -3), ring(80, 20, 15, -2), ring(71, 23, 17, -1)], ID.fur, FUR, 9, { yaw: yaw, rag: 5 * S, fold: [0.5 * S, 1.8 * S], nf: 11 }, -0.04);
    // 手：垂著，或舉起來
    for (i = 0; i < 2; i++) {
      sd = i ? 1 : -1; var sw = step === null ? 0 : Math.sin(step + (i ? 0 : PI)) * 9, h = [sd * mix(31, 23, a), mix(31, 92, a), mix(4 + sw, 13, a)], S0 = [sd * 25, 66, 0], e = bend(S0, h, 21, 19, [sd, -0.5, -0.4]), E = pt.apply(0, e[0]), Q = pt.apply(0, e[1]);
      tube(pt.apply(0, S0), E, 7.8 * S, 6.2 * S, ID.cloak, FUR, 10 + i, 0.03); tube(E, Q, 6.8 * S, 5.4 * S, ID.plate, STEEL, 12 + i, 0.02); ball(E, 6.8 * S, 5.6 * S, 7 * S, ID.plate, STEEL, 22 + i, 0.02);
      ball(pt(sd * 25, 70 - 2 * Math.abs(s), 0), W2(13, 12), 9.2 * S, W2(12, 13), ID.plate, STEEL, 14 + i, 0.04); ball(pt(sd * 27, 62, 0), W2(10.6, 11), 6.4 * S, W2(11, 10.6), ID.plate, STEEL, 24 + i); tube(pt(sd * 30, 76, 0), pt(sd * 35, 86, -1), 2.4 * S, 0.7 * S, ID.bone, WOOD, 2);
      ball(Q, 5 * S, 5 * S, 5 * S, ID.cloak, FUR, 26 + i, 0.04);
      for (j = -1; j <= 1; j++) { var up = a > 0.5 ? 1 : -1, m1 = [e[1][0] + j * 2.8, e[1][1] + up * 6, e[1][2] + 5]; tube(Q, pt.apply(0, m1), 2 * S, 1.7 * S, ID.cloak, HIDE, 3, 0.06); tube(pt.apply(0, m1), pt(e[1][0] + j * 3.6, e[1][1] + up * 14, e[1][2] + 5 + (a > 0.5 ? 0 : 1)), 1.6 * S, 0.5 * S, ID.bone, WOOD, 16 + i); }
    }
    // 頭：鐵盔（中間一道稜、兩道縫、釘子），下半截破開，上下兩排牙，角的根部套著鐵圈
    BLEND = 1.2 * S;
    var hb = function (x, y, z, rx, ry, rz, m, t, g, b, cut, low) { ball(hd(x, y, z), H2(rx, rz), ry * S, H2(rz, rx), m, t, g, b, cut === undefined ? undefined : hd(0, cut, z)[1], low === undefined ? undefined : hd(0, low, z)[1]); };
    for (i = 0; i < HORN.length; i++) for (sd = -1; sd <= 1; sd += 2) { var n = HORN[i]; tube(hd(sd * n[0], n[1], n[2]), hd(sd * n[3], n[4], n[5]), HR[i * 2] * S, HR[i * 2 + 1] * S, ID.bone, WOOD, 20 + i); }
    hb(0, 71, 1, 7, 6.4, 8, ID.gore, LUMP, 3, 0.06); tube(hd(0, 76, -2), pt(0, 74, 0), 7 * S, 9 * S, ID.fur, FUR, 31, -0.03);
    hb(0, 81, 0, 9.8, 11.4, 10.6, ID.plate, STEEL, 18, 0.04, 73.6); if (hc > -0.2) tube(hd(0, 92, 2), hd(0, 74, 11), 1.5 * S, 1.2 * S, ID.plate, STEEL, 19, 0.08);
    for (sd = -1; sd <= 1; sd += 2) { tube(hd(sd * 5, 86, -0.5), hd(sd * 8, 88.4, -1.2), 3.9 * S, 3.6 * S, ID.iron, STEEL, 21, 0.06); tube(hd(sd * 1.4, 82.6, 10.4), hd(sd * 8, 85, 6.4), 1.1 * S, S, ID.plate, STEEL, 23, 0.06); }
    if (hc < -0.1) return;
    for (j = -3; j <= 3; j++) { var tz = 10.4 - Math.abs(j) * 0.9; tube(hd(j * 2.1, 74.6, tz), hd(j * 2.1 + (j & 1 ? 0.4 : -0.3), 74.6 - (j & 1 ? 5.4 : 3.6), tz - 0.6), 1.1 * S, 0.3 * S, ID.bone, SKIN, 0, 0.1); if (j > -3 && j < 3) tube(hd(j * 2.3 + 0.8, 65.8, 8.4 - Math.abs(j) * 0.6), hd(j * 2.3 + 0.6, 69.6 + (j & 1), 8.8 - Math.abs(j) * 0.6), 0.9 * S, 0.3 * S, ID.bone, SKIN); }
    for (sd = -1; sd <= 1; sd += 2) for (j = 0; j < 5; j++) { var p = hd(sd * (2 + j * 1.35), 80.2 + j * 0.42, 10.6 - j * 0.62), hot = j === 1 || j === 2; pit(p, 1.1 * S, 1.25 * S, ID.gore, -0.12, 1.5); if (hot) dab(p, Math.max(2, Math.round(1.2 * S)), Math.max(2, Math.round(1.1 * S)), ID.ember, j === 1 ? 0.75 : 0.5); }
  }

  // ================================================================ glass
  // 一塊布：top(u) = 上緣在哪裡（u = 0 左邊、1 右邊）
  function sheet(top, t) {      // t = 正在動的時候是第幾格（皺褶、下緣一格換一個樣子），不動是 0
    var x0 = GL.x0 - GL.f - 6, x1 = GL.x1 + GL.f + 6, x, y;
    for (x = x0; x < x1; x++) {
      var u = (x - x0) / (x1 - x0), y0 = top(u), low = GL.fy + 7 - 3 * Math.sin(u * 17), heap = clamp((y0 - 120) / 80), n = vn(u * 13, 3), f = Math.sin(u * 46 + vn(u * 9, 8) * 5 + (y0 < 60 ? 0 : 1) + (t ? Math.sin(t * 1.3 + u * 7) * 1.5 : 0)) * 0.5 + 0.5;
      if (t) low += Math.round(Math.sin(t * 1.7 + u * 15) * 2); if (heap > 0) low += 7 * heap;
      for (y = Math.max(0, Math.round(y0)); y < low && y < H; y++) { var d = y - y0, v = 0.34 + 0.34 * f + (n - 0.5) * 0.14 + (vn(u * 30, y / 26 + 7) - 0.5) * 0.16 - (d < 1.5 ? 0.3 : 0) - 0.1 * clamp((y - 120) / 110); if (heap > 0.3) v = mix(v, 0.46 + 0.17 * Math.sin(u * 27 + vn(u * 7, 4) * 5 + d * (Math.sin(u * 9) > 0 ? 0.17 : -0.17)) - 0.24 * clamp((y - low + 9) / 9) + (d < 3 ? 0.14 : 0), clamp(heap * 1.6 - 0.4)); setp(y * W + x, ID.cloth, v, 249); }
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
    clip(GL.x0, GL.y0, GL.x1, GL.y1); light(-0.5, -0.6, 0.6, cover ? 0.2 : 0.22, cover ? 0.62 : 0.68, 0.9, -0.4, 0.42);
    beast({ x: him.x, y: 231, s: 1.42, yaw: him.yaw, hy: him.hy, walk: him.walk, arms: him.arms, nod: him.nod, br: him.walk === undefined ? loop([0, 0, 0, 0, 1, 1, 1, 1], (fr - Math.round(lag * FPS)) >> 1) : 0 });
    clip(); shade(); F.fill(0);      // 框裡的東西不替框外面的擋光
    // 布
    light(-0.5, -0.6, 0.6, cover ? 0.17 : 0.22, cover ? 0.6 : 0.68, 0.8, -0.5, 0.3);
    var br = loop([0, 0, 0, 0, 1, 1, 1, 1], fr >> 1);
    if (!cover || t < 7.2) { var land = key([5, -3, 2, 0], fr - frame(2.05)); sheet(function (u) { return drop(c, u) + (c >= 1 ? land * Math.sin(u * PI) : 0); }, t > 0.9 && t < 2.5 ? fr : 0); }
    else { var up = smooth(7.6, 9.1, t), slip = calm ? 0 : smooth(10.7, 11.4, t); sheet(function (u) { return mix(drop(1, u), GL.y0 - GL.f - 5 + slip * (132 * smooth(0.06, 0.5, u) + 16 * u), up); }, (up > 0 && up < 1) || (slip > 0 && t < 11.8) ? fr : 0); }
    // 框前面
    if (!cover) { var all = PARTY.concat([['shield', 0, 5]]).sort(function (a, b) { return a[2] - b[2]; }); for (i = 0; i < all.length; i++) { var q = all[i], px = me.x + q[1]; if (px < -50 || px > W + 50) continue; person({ who: q[0], x: px, y: 250 + q[2], s: 1.32, yaw: 90, hy: i % 3 === 0 ? -34 : (i % 3 === 1 ? 24 : 0), walk: t * pace + (i * 3 % 8) / 8, mouth: i % 4 === 1 ? 1 : 0, eyes: i % 3 === 1 ? 1 : 0, nod: 0.05, lh: i % 5 === 2 ? [15, 62, 12] : null }); } }
    else if (me.x > -60 && me.x < W + 60) {
      var ra = me.arms || 0, low = me.nod || 0, hy2 = mix(mix(44, 34, low), 103, ra), wd = mix(15, 19, ra);
      person({ who: 'shield', x: me.x, y: 254, s: 1.36, br: me.walk === undefined ? br : 0, yaw: me.yaw, walk: me.walk, lean: low * 0.5, nod: low * 0.3, mouth: 3, rh: me.walk === undefined ? [-wd, hy2, 9] : null, lh: me.walk === undefined ? [wd, hy2, 9] : null });
    }
    return 'cold';
  }

  // ================================================================ 食堂的六個鏡頭
  var SUN = [-0.4, -0.66, 0.62, 0.3, 0.72, 0.6, -0.5, 0.5];
  function beams(list, k, t) {      // 從窗戶斜斜照進來的光，裡面有慢慢飄的煙
    shade(); for (var y = 0; y < H; y++) for (var i = 0; i < list.length; i++) { var q = list[i]; if (y < q[1]) continue; var a = Math.round(q[0] + (y - q[1]) * q[4]), b = Math.round(q[2] + (y - q[1]) * q[5]), v = k * 255 * clamp(1 - (y - q[1]) / q[3]); if (v < 1) continue; for (var x = Math.max(0, a); x < Math.min(W, b); x++) { var p = y * W + x, l = L[p] + Math.min(1, (Math.min(x - a, b - x) + 1) / 9) * v * (0.35 + 1.5 * vn((x - fr) / 26, (y + fr * 0.5) / 15)); L[p] = l > 255 ? 255 : l; } }
    for (i = 0; i < 34; i++) { var X = (i * 71 + (fr >> 1) * (1 + i % 2)) % W, Y = (i * 47 + 300 - (fr >> 1) * (1 + i % 2) % 300) % 210; if (((fr >> 2) + i) % 3) { p = (Y | 0) * W + (X | 0); if (L[p] > 50) { M[p] = ID.foam; L[p] = 190; } } }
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
      under(178, 246, 40, 6, 0.5); under(302, 246, 40, 6, 0.5); under(240, 248, 34, 5, 0.6); [[150, 199], [274, 201]].forEach(function (q) { rect(q[0] + 4, q[1] + 6, 5, 42, ID.table, 0.26); rect(q[0] + 46, q[1] + 6, 5, 42, ID.table, 0.26); rect(q[0] + 4, q[1] + 6, 1, 42, ID.table, 0.44); rect(q[0] + 46, q[1] + 6, 1, 42, ID.table, 0.44); table(q[0], q[0] + 56, q[1], 6, false, 3); });
      person({ who: 'veteran', x: vx, y: vy, s: S, yaw: 90 - rub * 28, sit: sit, br: tug, lean: mix(0.22 + ang * 0.12, 0.42, rub), nod: rub * 0.25, hy: -rub * 26, mouth: win > 0.5 ? (rub > 0.6 ? 0 : 1) : 4, eyes: win > 0.5 ? 1 : 0, rh: rub > 0 ? [-7, mix(a[4] - dh, 48, rub) + loop([0, 1, 0, -1], fr) * rub, mix(a[3], 17, rub) + loop([-4, 0, 4, 0], fr) * rub] : [-6, a[4] - dh, a[3]], lh: [12, 60 - 8 * rub, 17] });
      person({ who: 'recruit', x: bx, y: vy, s: S, yaw: -90 + win * 62, br: tug, sit: sit + 1 + Math.min(1, win) * hop(t, 2) * 5, lean: (0.24 + ang * 0.12) * (1 - win), mouth: win > 0.3 ? 1 : 4, eyes: win > 0.3 ? 1 : 0, lh: win > 0 ? [mix(6, 20, win), mix(b[4] - dh, 104, win), mix(b[3], 4, win)] : [6, b[4] - dh - 1, b[3]], rh: win > 0 ? [-20, mix(60, 102, win), 6] : [-12, 60, 17] });
      table(198, 284, 176, 14); rect(236, 190, 10, 56, ID.table, 0.24); rect(236, 190, 2, 56, ID.table, 0.46); rect(222, 244, 38, 5, ID.table, 0.22); rect(222, 244, 38, 1, ID.table, 0.5); put('mug', 214, 173 - thud * 2, 1.1); put('mug', 270, 173 - thud, 1.1); knock(cx - 2, cy + 4, fr - 26, 7);
      if (fr < 26) for (i = 0; i < 2; i++) { var dr = (fr + i * 3) % 6; if (dr < 4) { rect(i ? 296 + dr * 2 : 184 - dr * 2, 118 + dr * dr, 2, 3, ID.sky, 0.95); } }      // 冒汗
      if (win <= 0) { thing(); BLEND = 1; tube([cx - 4, cy + 1, lay], [cx + 1, cy + 1, lay], 4.4, 4.2, WHO.veteran._skin, SKIN); tube([cx, cy - 2, lay + 1], [cx + 4, cy - 1, lay + 1], 3.8, 4, WHO.recruit._skin, SKIN, 0, 0.04); for (i = 0; i < 4; i++) tube([cx - 3, cy - 3 + i * 2, lay + 4], [cx + 2, cy - 4 + i * 2, lay + 4], 1.2, 1, i & 1 ? WHO.recruit._skin : WHO.veteran._skin, SKIN, 0, i & 1 ? 0.04 : -0.02); }
      beams([[204, 34, 276, 250, -0.9, 0.3]], 0.13, t);
    },
    // 在桌上跳舞
    dance: function (t) {
      load('dance'); light.apply(0, SUN); var b = fr / 6, k = b % 2, L1 = k < 1, a = [0, 0.55, 0.95, 1, 0.75, 0.25][fr % 6], thud = fr % 6 === 0 ? 1 : 0, i;      // 一拍 6 格：落地、蹬、踢、停、收、放
      [['guard1', 44, 0.1], ['commander', 104, 0.45], ['medic', 372, 0.7], ['relief1', 434, 0.25]].forEach(function (q) { var c = 6 * hop(t, 1.42, q[2]); cheerer(q[0], q[1], 268, 1.3, t, q[2], { yaw: (240 - q[1]) * 0.12, rh: [-3 - c, 70, 15], lh: [3 + c, 70, 15], ri: null }); });
      var up = 47 / 1.36 + a * 6 - thud;
      table(136, 344, 206, 60, true);
      under(240, 201, 30 - a * 6, 4.5, 0.75);
      person({ who: 'sentry', x: 240 + Math.sin(b * PI / 2) * 12, y: 246, s: 1.36, up: up, yaw: Math.sin(b * PI / 2) * 26, roll: Math.sin(b * PI) * 0.09, mouth: 1, eyes: 1, swing: loop([0, 1.5, 3, 2, 0, -1, 0, -1.5, -3, -2, 0, 1], fr), br: thud ? -2 : 0, tilt: Math.sin(b * PI) * 0.12, lf: L1 ? [16, 6 + a * 15, 8 + a * 8] : [6, 0, 0], rf: L1 ? [-6, 0, 0] : [-16, 6 + a * 15, 8 + a * 8], lh: [24, 70 + 14 * Math.sin(b * PI), 6], rh: [-22, 92 + a * 5, 4], ri: 'mug' });
      put('mug', 160, 203 - thud * 2, 1.2); put('bowl', 318, 203 - thud, 1.1); if (fr % 6 < 2) for (i = 0; i < 4; i++) rect(240 + [-26, -20, 20, 26][i] * (1 + fr % 6 * 0.25), 200 - (i % 2) * 2 - fr % 6 * 2, 2, 2, ID.foam, 0.6); if (a > 0.7) put('loaf', 186, 200 - a * 2, 1); else put('loaf', 186, 202, 1);
      light(0, -0.6, 0.25, 0.22, 0.5); [['veteran', 96, 0], ['guard2', 196, 0.4], ['recruit', 292, 0.7], ['cook', 392, 0.2]].forEach(function (q) { person({ who: q[0], x: q[1], y: 392, s: 1.62, yaw: 180, noLegs: true, up: hop(t, 1.42, q[2]) * 2, rh: [-10 + 8 * hop(t, 1.42, q[2]), 118, 9], lh: [10 - 8 * hop(t, 1.42, q[2]), 118, 9] }); });
      beams([[52, 44, 122, 260, 0.9, 1.2], [358, 44, 428, 260, -1.2, -0.9]], 0.11, t);
    },
    // 坐下來，大口吃
    medic: function (t) {
      load('medic'); light(0.45, -0.6, 0.66, 0.32, 0.6); var sit = key([0, 0, 0.1, 0.5, 1.08, 0.97, 1], fr), e = Math.max(0, fr - 11), k = e % 6, inn = fr < 11 ? 0 : [0, 0.4, 0.9, 1, 0.55, 0.1][k], alt = Math.floor(e / 6) % 3 === 2;      // 一口 6 格：舀、舉、張嘴、放進去、嚼、放下
      cheerer('guard3', 78, 330, 1.86, t, 0.4, { yaw: 34, hy: 12, mouth: 1, rh: [-14, 62, 15] }); cheerer('commander', 404, 326, 1.8, t, 0.8, { yaw: -30, hy: -14, lh: [16, 74 + hop(t, 0.8) * 5, 13], li: 'mug', rh: [-12, 58, 14], ri: null });
      person({ who: 'medic', x: 238, y: 356 - 26 * (1 - sit), s: 2.34, yaw: -6, noLegs: true, lean: 0.1 + 0.08 * inn, nod: 0.1 + inn * 0.1, mouth: fr < 11 ? 0 : (k === 2 ? 1 : 2), chew: fr / 2, br: fr & 1 && fr > 11 ? 1 : 0, eyes: fr > 13 ? 1 : 0, rh: alt ? [-15, 54, 15] : [mix(-13, -3, inn), mix(53, 79, inn), mix(17, 13.5, inn)], ri: 'spoon', lh: alt ? [mix(14, 3, inn), mix(55, 79, inn), mix(16, 13.5, inn)] : [14, 55, 16], li: 'bread' });
      table(0, W, 238, 40);
      put('bowl', 216, 240, 2.2); put('roast', 344, 238, 1.9); put('loaf', 128, 240, 2); put('mug', 288, 243, 2); put('pie', 52, 242, 1.9); put('apples', 432, 242, 1.9); steam(216, 220, t, 3); steam(344, 210, t, 3); if (fr > 13 && (k === 4 || k === 5)) for (var j = 0; j < 4; j++) rect(232 + j * 5 - (j & 1) * 3, 172 + (k - 3) * 9 + j * 3, 2, 2, ID.bread, 0.7);      // 麵包屑
      beams([[330, 26, 440, 270, -1.25, -0.7]], 0.12, t);
    },
    // 大家靠攏
    group: function (t) {
      load('group'); light(-0.2, -0.6, 0.76, 0.36, 0.58); var inn = smooth(0, 1.4, t), up = key([0, -0.1, -0.16, 0.35, 0.9, 1.07, 1], fr - 13);
      var rows = [[['guard1', 74], ['guard2', 146], ['commander', 214], ['guard3', 282], ['guard1', 350], ['guard2', 414]], [['cook', 106], ['medic', 176], ['shield', 246], ['sentry', 320], ['guard3', 388]], [['guard3', 134], ['recruit', 206], ['veteran', 280], ['guard1', 354]]], y = [220, 246, 316], s = [1.24, 1.3, 1.4], n = 0;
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
      if (a < B * k) { M[p] = ID.paper; L[p] = Math.min(255, (a > B * k - 2 ? 120 : 226 + (vn(x / 7, y / 7) - 0.5) * 18) / DIM[p]); } else { var u = (x - 240) / 300, v = (y - 130) / 190; L[p] = L[p] * (1 - k * 0.5 * clamp((u * u + v * v) - 0.25)); }
    }
  }

  // ================================================================ 一格
  function draw(kind, t, out) {
    var o = at(kind, t); t += Math.floor(o.since * FPS + 1e-4) / FPS - o.since + 1e-6; o = at(kind, t);      // 從這個鏡頭開始算第幾格
    var mood = 'warm', i, T, f, tb;
    if (o.shot === 'dark') { out.fill(0xff000000 >>> 0); return o; }
    clip(); fr = frame(o.since);
    if (kind !== 7) mood = glass(kind, t);
    else { var name = o.shot === 'photo' ? 'group' : o.shot; ready(name); if (o.shot === 'photo') fr = frame(SNAP - CUTS[5][0]); if (o.shot === 'photo' && BG.still) load('still'); else SHOT[name](o.shot === 'photo' ? SNAP - CUTS[5][0] : o.since); if (o.shot === 'photo') { if (!BG.still) { shade(); keep('still').m.set(M); BG.still.l.set(L); } fr = frame(o.since); photo(key([0.35, 0.8, 1.15, 1], fr)); if (fr > 1) mood = 'photo'; } }
    clip(); tb = lut(mood); f = Math.round(o.fade * 256);
    shade(); for (i = 0; i < N; i++) { T = Math.min(255, L[i] * DIM[i]) * f >> 10; out[i] = tb[(M[i] * 64 + T) * 16 + ((i / W | 0) & 3) * 4 + (i % W & 3)]; }
    return o;
  }
  // 其他平視的畫面共用這一套畫法（V0.23：public/js/closeup.js）：open() 清空、開始畫；close(色階, 多亮, 輸出) 打光、上色
  var kit = {
    W: W, H: H, FPS: FPS, ID: ID, WHO: WHO, SOFT: SOFT, SKIN: SKIN, WOOL: WOOL, STEEL: STEEL, FUR: FUR, HIDE: HIDE, WOOD: WOOD, LUMP: LUMP, SLEEVE: SLEEVE,
    mat: mat, clip: clip, light: light, thing: thing, rect: rect, tube: tube, ball: ball, robe: robe, dab: dab, pit: pit, under: under, person: person, vn: vn, rng: rng, clamp: clamp, mix: mix, key: key, loop: loop, smooth: smooth,
    ramp: function (name, hexes, own) { RAMP[name] = hexes.map(rgb); OWN[name] = own; delete LUTS[name]; }, keep: function (o) { o.m.set(M); o.l.set(L); }, load: function (o) { M.set(o.m); L.set(o.l); Z.fill(0); I.fill(0); F.fill(0); cur = 0; lay = 40; clip(); }, shade: shade, setp: setp,      // V0.70
    blend: function (v) { BLEND = v; }, near: function () { return lay; }, frame: function (f) { fr = f; },
    each: function (f) { for (var y = cy0; y < cy1; y++) for (var x = cx0; x < cx1; x++) { var p = y * W + x, v = f(x, y); if (v) setp(p, v[0], v[1]); } },
    open: function () { M.fill(ID.out); L.fill(0); Z.fill(0); I.fill(0); F.fill(0); cur = 0; lay = 40; bx0 = W; by0 = H; bx1 = 0; by1 = 0; clip(); },
    close: function (mood, fade, out) { clip(); shade(); var tb = lut(mood), f = Math.round(fade * 256), i, T; for (i = 0; i < N; i++) { T = Math.min(255, L[i] * DIM[i]) * f >> 10; out[i] = tb[(M[i] * 64 + T) * 16 + ((i / W | 0) & 3) * 4 + (i % W & 3)]; } }
  };
  return { W: W, H: H, FPS: FPS, at: at, warm: warm, draw: draw, LENGTH: LENGTH, CUES: CUES, kit: kit };
});
