/*
 * PIXEL ARENA - 劇本的特寫（V0.23）：手、鏡子裡的臉、寫字、書（快照 sy.cu，第幾種見 shared/story.js 的 SHOT）
 *
 * 480×270、逐格畫（每秒 8.51 格）；畫法、料子、打光、色階全部用 public/js/tableau.js 的同一套（PA.Tableau.kit）：12 階色階、4×4 網點、從深度打光、沒有描邊。
 * 只算像素，瀏覽器和 Node 都能載入：
 *   PA.Closeup.at(cu, t)            第 t 秒是哪一格 { f 第幾格, id 這一格的代號（同樣的代號 = 同一張圖） }
 *   PA.Closeup.draw(cu, f, sk, out) 畫那一格到 out（Uint32Array，480×270）。sk = [裂了幾道, 縫好幾道]（sy.sk；沒有 = 0）
 *   PA.Closeup.pen(cu, f)           寫字的時候寫到第幾成（0～1）；字是疊在上面的手寫字（public/js/story.js）
 * cu 的格式（最後一欄都是第幾次，換了才重新開始）：
 *   [HANDS] ／ [MIRROR, 樣子（0 照著、1 縫、2 練表情、3 第一次、4 撐不住）, 哪一種表情 × 4 + 練過幾次（0～3）, 裂了幾道, 縫好幾道] ／ [WRITE, 第幾種字跡, 寫什麼]
 *   [FEVER, 0 敷上一塊布 ／ 1 手被抓住 ／ 2 手背貼著額頭] ／ [SLIP, 0 在寫 ／ 1 塞進口袋, 寫什麼]（V0.24）
 *   [VIGIL, 0 扶著頭喝兩口 ／ 1 手背貼著額頭] ／ [PANE]（V0.25；MIRROR 多兩種樣子：5 縫好一道又裂一道、6 對著鏡子說一句話；WRITE 的第 5 種字跡 = 前面的早就寫好了，只加最後兩個字）
 *   [BOWL, 0 捧著 ／ 1 握緊 ／ 2 拿到嘴邊又放下]（V0.26；PAGE 多一種：2 攤開在桌上，沒有人在翻）
 *   [HAND] 手抬起來，又放下 ／ [ROOM, 鏡子裡有沒有人] 空的房間 ／ [FADE] 鏡子 ／ [LEDGER, 第幾種字跡, 這一頁寫什麼, 上一頁寫什麼] 自己翻過一頁（V0.28）
 *   [PAGE, 0 捏著頁角 ／ 1 要撕、停住, 那一頁寫什麼] ／ [BOOK, [每一格底下的字]] ／ [CUT, 第幾步, 0 看著 ／ 1 停在半空 ／ 2 動手]（第 6 步 = 只有臉：0 被問了、1 做完了）
 */
// 在瀏覽器的背景執行緒裡跑（這個檔案同時也是 Web Worker）：先把要用的兩個檔載進來
if (typeof importScripts === 'function' && typeof window === 'undefined') importScripts('/shared/story.js', 'tableau.js');
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tableau.js').kit, require('../../shared/story.js'));
  else { root.PA = root.PA || {}; root.PA.Closeup = factory(root.PA.Tableau.kit, root.PA.STORY); }
})(typeof self !== 'undefined' ? self : this, function (K, STORY) {
  'use strict';
  var S = STORY.SHOT, ID = K.ID, W = K.W, H = K.H, tube = K.tube, ball = K.ball, dab = K.dab, pit = K.pit, rect = K.rect, key = K.key, loop = K.loop, mix = K.mix, clamp = K.clamp, vn = K.vn, WHO = K.WHO, FAR = 1e5;
  K.mat('pale', '#a7a39c', 0.35, 0.88); K.SOFT[ID.pale] = 1; K.mat('nail', '#7a2a2c', 0.8, 0.55); K.mat('claw', '#cfc4ae', 0.5, 0.95); K.mat('thread', '#1c171d', 0.2, 0.2); K.mat('gap', '#241318', 0.5, 0.22); K.mat('page', '#efe6cf', 0.35, 1.04); K.mat('ink', '#2b2a36', 0.3, 0.26); K.mat('hide', '#6b3f2b', 0.5, 0.7); K.mat('linen', '#ddd6c6', 0.3, 1); K.mat('sclera', '#e4dccb', 0.3, 0.98); K.mat('gauze', '#e6dfcf', 0.3, 1); K.SOFT[ID.gauze] = 1; K.mat('iris', '#6b4a30', 0.5, 0.5); K.SOFT[ID.sclera] = K.SOFT[ID.iris] = 1;

  // ================================================================ 手：c 手腕 [x, y]、s 多大、ang 手指朝哪裡（度，-90 = 往上）、side 1 = 大拇指在右邊、curl 每一根彎多少（0 伸直～1 握起來）、back 看到的是手背
  var FINGERS = [[-0.62, 0.92, 0.86], [-0.22, 1.02, 1], [0.2, 1, 0.94], [0.58, 0.9, 0.74]];      // 大拇指那一邊往外數
  function hand(c, s, ang, side, o) {
    o = o || {}; K.thing(); K.blend(1.6 * s); var a = ang * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), z0 = K.near() + (o.z || 0), sk = o.skin || WHO.medic._skin, thin = o.thin || 1, i, j;
    var P = function (u, v, w) { return [c[0] + (u * ca - v * sa * side) * s, c[1] + (u * sa + v * ca * side) * s, z0 + (w || 0) * s]; };      // u 往指尖、v 往小指那一邊、w 往鏡頭
    if (o.sleeve !== null) { tube(P(-46, 0, -3), P(-7, 0, 0), 9.4 * s, 7.6 * s, o.sleeve || WHO.medic._coat, K.SLEEVE, 7 + side); tube(P(-10, 0, 0.6), P(-6, 0, 0.6), 8.2 * s, 8.2 * s, o.sleeve || WHO.medic._coat, K.WOOL, 3, 0.05); } else tube(P(-46, 0, -3), P(0, 0, 0), 5.4 * s * thin, 4.6 * s * thin, sk, K.SKIN);
    ball(P(1, 0, 0), 5.2 * s * thin, 5.2 * s * thin, 4.6 * s, sk, K.SKIN); ball(P(9, 0.2, 0.4), 8.4 * s * thin, 8 * s * thin, 4.8 * s, sk, K.SKIN); ball(P(5, -4.2 * thin, 1.4), 4.4 * s * thin, 3.8 * s * thin, 4 * s, sk, K.SKIN);
    var cur = o.curl || [0, 0, 0, 0, 0], long = o.long || 1;
    for (i = 0; i < 4; i++) {
      var q = FINGERS[i], k = clamp(cur[i + 1]), v = q[0] * 8.6 * thin, sp = (o.spread === undefined ? 0.16 : o.spread) * q[0], u = 14.6 * q[1], L = [7.4, 5.4, 4.2], w = 1.4, bend = 0, p = P(u, v, w), n, r = 2.75 * thin;
      for (j = 0; j < 3; j++) { bend += k * [1.15, 1.5, 1.1][j]; var d = L[j] * q[2] * long, uu = u + Math.cos(bend) * Math.cos(sp) * d, vv = v + Math.sin(sp) * d * Math.cos(bend), ww = w + Math.sin(bend) * d * (o.back ? -0.55 : 0.9); n = P(uu, vv, ww); tube(p, n, (r - j * 0.28) * s, (r - 0.24 - j * 0.28) * s, sk, K.SKIN, 0, j * 0.012); if (j < 2) ball(n, (r - j * 0.2) * s, (r - j * 0.2) * s, (r - 0.1) * s, sk, K.SKIN); p = n; u = uu; v = vv; w = ww; }
      if (o.back && k < 0.45) { n = P(u - 0.4, v, w); pit([n[0], n[1], FAR], 1.6 * s, 1.6 * s, o.nail || ID.claw, 0.02, 0); if (o.blood) { n = P(u + 0.7, v, w); pit([n[0], n[1], FAR], 1.7 * s, 1.1 * s, ID.nail, 0, 0); n = P(u - 1.2, v + 1.3, w); pit([n[0], n[1], FAR], 0.7 * s, 1.2 * s, ID.nail, 0, 0); } }
    }
    k = clamp(cur[0]); p = P(5, -7 * thin, 1.6); n = P(11 - k * 2, (-12.4 + k * 5) * thin, 2.4 + k * 3); tube(p, n, 3.5 * s * thin, 2.9 * s * thin, sk, K.SKIN); u = P(16.4 - k * 3, (-14 + k * 11) * thin, 2.6 + k * 5); tube(n, u, 2.8 * s * thin, 2.3 * s * thin, sk, K.SKIN, 0, 0.02);
    if (o.back) { pit([u[0], u[1], FAR], 1.6 * s, 1.6 * s, o.nail || ID.claw, 0.02, 0); if (o.blood) pit([u[0], u[1] + 1.2 * s, FAR], 1.5 * s, 0.9 * s, ID.nail, 0, 0); }
    return { P: P, thumb: u, tip: p };
  }

  // ================================================================ 臉。o: { x, y, s, yaw, tilt, open 眼睛開多少 [左, 右], gaze [x, y], brow [內, 外], corner 嘴角 [左, 右], jaw 嘴巴開多少, skew 整張臉歪多少 [x, y], hang 右半邊往下垂, sweat, cracks, sewn, going 正在縫的那一道縫到幾成, wide 裂得多開 }
  // 裂開的地方：一段一段的折線（臉的座標；0 = 正中間、鼻梁上面）
  var RIPS = [[[6.4, 5.4], [5.4, 2.6], [5.9, 0.4], [4.7, -2.4], [5.1, -4.8]], [[-5.8, -1.6], [-4.6, -3.6], [-4.9, -5.8], [-3.2, -7.8]], [[-1.8, 7.0], [-2.4, 5.4], [-1.4, 4.4], [-1.9, 2.6]], [[2.2, -6.2], [2.9, -7.8], [1.8, -9.4]], [[-6.4, 3.4], [-5.6, 1.4], [-6.0, -0.4]], [[1.6, 6.8], [2.6, 5.6], [2.0, 4.2]], [[-2.6, -5.6], [-3.4, -7.2], [-2.4, -9]], [[4.2, 6.9], [4.8, 5.8], [4.0, 4.8]], [[-6.9, -2.6], [-6.0, -4.4], [-6.2, -6.2]]];
  function along(path, t) { var n = path.length - 1, i = Math.min(n - 1, Math.floor(t * n)), k = t * n - i; return [mix(path[i][0], path[i + 1][0], k), mix(path[i][1], path[i + 1][1], k), path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]]; }
  function face(o) {
    var s = o.s || 7, ya = (o.yaw || 0) * Math.PI / 180, cy = Math.cos(ya), sy = Math.sin(ya), ti = o.tilt || 0, ct = Math.cos(ti), st = Math.sin(ti), base, q = o.who ? WHO[o.who] : WHO.medic, sk = o.skin || q._skin, hair = q._hair, i, x, a, e, k, sd, op = o.jaw || 0, skew = o.skew || [0, 0];
    K.thing(); K.blend(1.3 * s); base = K.near();
    var P = function (x0, y0, z0) { var u = x0 * cy + z0 * sy, w = z0 * cy - x0 * sy; return [o.x + (u * ct + y0 * st) * s, o.y - (y0 * ct - u * st) * s, base + w * s]; };
    var B = function (x0, y0, z0, ax, ay, az, m, tex, seed, bias, cut) { ball(P(x0, y0, z0), ax * s, ay * s, az * s, m, tex || K.SKIN, seed || 0, bias || 0, cut === undefined ? undefined : P(0, cut, z0)[1]); };
    // 肩膀、領子、脖子
    ball(P(0, -29, -3), 21 * s, 12 * s, 9 * s, q._coat, K.WOOL, 31); tube(P(-8, -17, 0), P(8, -17, 0), 3.4 * s, 3.4 * s, q._coat, K.WOOL, 12, 0.03); tube(P(0, -20, -2), P(0, -6, -1.6), 4.4 * s, 4 * s, sk, K.SKIN, 0, -0.05);
    tube(P(-9, -14, -0.5), P(-1.6, -19, 4), 2.6 * s, 2.4 * s, q._coat, K.WOOL, 14, 0.04); tube(P(9, -14, -0.5), P(1.6, -19, 4), 2.6 * s, 2.4 * s, q._coat, K.WOOL, 15, 0.04);
    B(0, 2.2, -0.6, 7, 8.4, 8, sk); B(0, -4 - op * 0.5, 2.2, 5.2, 5.4 + op * 0.5, 5.6, sk); B(0, -8.2 - op, 4.6, 2.7, 2.1, 2.7, sk);
    for (sd = -1; sd <= 1; sd += 2) { B(sd * 7.1, 0, -0.8, 1.2, 2.3, 1.8, sk, K.SKIN, 0, -0.04); k = o.corner ? o.corner[sd < 0 ? 0 : 1] : 0; B(sd * 4.2, -1.8 + k * 0.35, 4.6, 2.2 + Math.max(0, k) * 0.24, 1.9 + Math.max(0, k) * 0.2, 2.6, sk); a = P(sd * 1.2, 3.2, 7); tube(a, P(sd * 5, 3.4, 5), 1.05 * s, 0.9 * s, sk, K.SKIN, 0, 0.02); }
    tube(P(0, 2.6, 7.2), P(0, -1.0, 9), 0.75 * s, 1.15 * s, sk, K.SKIN, 0, 0.03); B(-1, -1.3, 7.9, 0.8, 0.75, 1, sk); B(1, -1.3, 7.9, 0.8, 0.75, 1, sk);
    B(0, 4.4, -3.4, 7.7, 7.6, 7.2, hair, K.FUR, 5); B(-1.2, 8.2, 0.4, 7.3, 3.8, 7, hair, K.FUR, 7, 0.02, 5.6); B(3.4, 7.8, 4.0, 3.9, 2.2, 3.2, hair, K.FUR, 9, 0.04, 5.4); tube(P(-6.8, 4.6, 1), P(-6.9, -0.4, 0.4), 0.9 * s, 0.4 * s, hair, K.FUR, 3); tube(P(6.8, 4.6, 1), P(6.9, 0, 0.4), 0.9 * s, 0.4 * s, hair, K.FUR, 4);
    // 眼睛
    var F = function (x0, y0, h) { return P(x0 + skew[0], y0 + skew[1] - (o.hang && x0 > 0 ? o.hang * h : 0), 7); }, put = function (p, w, h, m, b) { dab([p[0], p[1], FAR], w, h, m, b); };
    for (sd = -1; sd <= 1; sd += 2) {
      e = o.open ? o.open[sd < 0 ? 0 : 1] : 1; a = F(sd * 3.1, 1.2, 1); pit([a[0], a[1], FAR], 2.3 * s, 1.5 * s, sk, -0.08, 0.6);
      if (skew[0] || o.hang && sd > 0) { k = P(sd * 3.1, 1.2, 7); pit([k[0], k[1], FAR], 1.8 * s, 1.1 * s, ID.gap, 0, 3); }                     // 對不準：洞的後面是黑的
      var ew = 1.75 * s, eh = Math.max(0.6, 1.05 * s * e), g = o.gaze || [0, 0];
      if (e > 0.12) { pit([a[0], a[1], FAR], ew, eh, ID.sclera, -0.12, 0); x = [a[0] + g[0] * s, a[1] + g[1] * s]; pit([x[0], x[1], FAR], 0.85 * s, Math.min(0.95 * s, eh), ID.iris, 0, 0); pit([x[0], x[1], FAR], 0.42 * s, Math.min(0.5 * s, eh), ID.eye, 0, 0); put([x[0] - 0.4 * s, x[1] - 0.4 * s], Math.max(1, Math.round(s * 0.24)), Math.max(1, Math.round(s * 0.24)), ID.paper, 0.2); }
      for (x = -Math.round(ew); x <= ew; x++) { k = Math.sqrt(Math.max(0, 1 - x * x / (ew * ew))); put([a[0] + x, a[1] - k * eh], 1, Math.max(1, Math.round(s * 0.24)), ID.eye); if (e > 0.12) put([a[0] + x, a[1] + k * eh], 1, 1, sk, -0.2); }
      k = o.brow ? o.brow : [0, 0]; tube(F(sd * 1.7, 3.6 + k[0], 0.6).slice(0, 2).concat(base + 8.6 * s), F(sd * 5, 4.0 + k[1], 0.6).slice(0, 2).concat(base + 6.6 * s), 0.55 * s, 0.35 * s, hair, K.FUR, 6 + sd);
      if (o.tired !== 0) for (x = -Math.round(1.5 * s); x <= 1.5 * s; x++) put([a[0] + x, a[1] + 1.7 * s + 0.35 * s * Math.sqrt(1 - x * x / (2.4 * s * s))], 1, 1, sk, -0.13);
    }
    for (sd = -1; sd <= 1; sd += 2) { a = P(sd * 0.75, -1.9, 9); pit([a[0], a[1], FAR], 0.34 * s, 0.22 * s, ID.mouth, 0, 0); }
    // 嘴：兩邊嘴角各自往上往下
    var cl = o.corner ? o.corner[0] : 0, cr = o.corner ? o.corner[1] : 0, mw = (2.6 + Math.max(0, (cl + cr) * 0.35)) * s, M0 = F(0, -4.6, 0.4);
    for (x = -Math.round(mw); x <= mw; x++) {
      k = x / mw; var lift = (k < 0 ? cl : cr) * k * k * 0.8 * s - (o.hang && k > 0 ? o.hang * k * 0.8 * s : 0), y0 = M0[1] - lift, h = op * s * 0.8 * Math.sqrt(Math.max(0, 1 - k * k));
      if (h > 1) { put([M0[0] + x, y0 + h / 2], 1, Math.round(h), ID.mouth); if (o.teeth !== 0 && h > 2.2) put([M0[0] + x, y0 + h * 0.2], 1, Math.max(1, Math.round(h * 0.34)), ID.white, x % Math.round(s * 0.8) === 0 ? -0.3 : -0.06); }
      put([M0[0] + x, y0], 1, Math.max(1, Math.round(s * 0.2)), ID.mouth, 0.06); if (Math.abs(k) < 0.7) put([M0[0] + x, y0 + h + 0.55 * s], 1, 1, ID.lip, 0.02);
    }
    for (sd = -1; sd <= 1; sd += 2) { k = sd < 0 ? cl : cr; if (k > 0.4) for (i = 0; i < 9; i++) { a = P(sd * (3.1 + i * 0.12 + k * 0.4), -1.6 - i * 0.34, 7); put(a, 1, 1, sk, -0.14); } }      // 法令紋
    // 裂開的地方、縫好的地方
    var n0 = Math.min(o.sewn || 0, 6), nn = (o.sewn || 0) + (o.cracks || 0), r;
    for (i = 0; i < Math.min(nn, RIPS.length); i++) {
      var path = RIPS[i], raw = i >= n0, part = i === n0 && o.going !== undefined ? o.going : (raw ? 0 : 1), wide = (o.wide || 1) * (o.tear !== undefined && i === nn - 1 ? 1.9 : 1), t, m = Math.round(30 * s / 7);
      for (var pass = 0; pass < 2; pass++) for (k = 0; k <= m; k++) {      // 先翻起來的邊、再黑的縫
        t = k / m; r = along(path, t); a = P(r[0], r[1], 6); var gap = t >= part && (o.tear === undefined || i < nn - 1 || t <= o.tear) ? (0.1 + 0.2 * Math.sin(t * Math.PI) * (0.7 + 0.5 * vn(t * 9, i * 5))) * s * wide : 0;
        if (raw && gap > 0) pit([a[0], a[1], FAR], pass ? gap : gap + 1.4, pass ? gap : gap + 0.9, pass ? ID.gap : sk, pass ? 0 : 0.1, 0); else if (pass) put(a, 1, 1, sk, -0.24);
      }
      for (k = 0; k < 7; k++) { t = (k + 0.5) / 7; if (t > part) continue; r = along(path, t); a = P(r[0], r[1], 6); var l = Math.hypot(r[2], r[3]) || 1, nx = r[3] / l, ny = r[2] / l; for (x = -3; x <= 3; x++) put([a[0] + nx * x * s * 0.17, a[1] + ny * x * s * 0.17], Math.max(1, Math.round(s * 0.18)), Math.max(1, Math.round(s * 0.18)), ID.thread); }
    }
    if (o.sweat) for (i = 0; i < o.sweat.length; i++) { a = P(o.sweat[i][0], o.sweat[i][1], 7); pit([a[0], a[1], FAR], 0.32 * s, 0.5 * s, ID.steam, -0.1, -0.6); }
    return P;
  }

  // ================================================================ 底：木頭牆、桌面、暗的地板
  function boards(y0, m, v, h) { K.each(function (x, y) { if (y < y0) return null; var r = Math.floor((y - y0) / h), e = (y - y0) % h, g = vn(x / 38 + r * 7, y / 2.2) - 0.5; return [m, v * (e < 1.5 ? 0.45 : (e < 3 ? 1.12 : 1)) + g * 0.1 * v]; }); }

  var DRAW = {};
  // ---------------------------------------------------------------- 自己的手：抬起來、翻過來、慢慢握
  DRAW[S.HANDS] = function (cu, f) {
    K.light(-0.5, -0.7, 0.6, 0.16, 0.66, 0.7, -0.4, 0.3); boards(0, ID.floor, 0.2, 26); K.each(function (x, y) { var d = Math.hypot((x - 70) / 130, (y - 40) / 90); return d < 0.8 && vn(x / 9, y / 7) > 0.35 + d * 0.5 ? [ID.snow, 0.52 - d * 0.3] : null; });      // 飄進來的雪
    var up = key([1, 0.82, 0.55, 0.3, 0.12, 0.03, 0], f), sh = loop([0, 1, 0, -1, 0, 0, 1, 0], f), c = f < 17 ? 0.12 : key([0.12, 0.3, 0.55, 0.7, 0.72, 0.6, 0.34, 0.14], f - 17), o = { skin: ID.pale, sleeve: null, thin: 0.84, long: 1.42, back: f < 24 || f > 30, blood: 1 };
    K.under(150, 196, 90, 60, 0.4); K.under(330, 196, 90, 60, 0.4);
    hand([164, 236 + up * 90 + sh], 3.3, -98, 1, Object.assign({ curl: [0.1, c, c * 0.9, c, c * 1.1] }, o)); hand([318, 232 + up * 100 - sh], 3.3, -82, -1, Object.assign({ curl: [0.1, c * 0.9, c, c, c] }, o));
    return 'cold';
  };
  // ---------------------------------------------------------------- 鏡子
  // 四種練過幾次的樣子：一邊嘴角先動、另一邊慢好幾格 → 兩邊一起
  var LAG = [[9, 2.6, -0.5], [5, 2.4, 0.3], [2, 2.2, 1], [0, 2, 1.7]];
  function mirror(mode, arg, cracks, sewn, f) {
    var o = { x: 240, y: 124, s: 7.2, cracks: cracks, sewn: sewn, gaze: [0, 0.05], open: [0.86, 0.86] }, i, k, q;
    K.light(-0.62, -0.42, 0.62, 0.2, 0.66, 0.7, -0.4, 0.22); boards(0, ID.wall, 0.24, 34);
    rect(112, 0, 256, 262, ID.frame, 0.3); rect(116, 0, 248, 258, ID.frame, 0.52); rect(120, 0, 240, 3, ID.frame, 0.7); rect(126, 6, 228, 246, ID.out, 0.4); K.clip(128, 8, 352, 250);
    K.each(function (x, y) { return [ID.room, 0.2 + 0.1 * (1 - (x + y) / 700) + ((x + y * 0.7) % 170 < 26 ? 0.05 : 0) + (vn(x / 30, y / 26) - 0.5) * 0.05]; });
    var bl = f % 34; if (bl === 20 || bl === 22) o.open = [0.4, 0.55]; else if (bl === 21) o.open = [0.05, 0.1];      // 眨眼：兩隻眼睛不太一樣快
    if (mode === 1) { o.gaze = [0.5, 0.3]; o.going = clamp((f - 4) / 58); o.open = [0.8, 0.72]; o.tilt = -0.05; }
    else if (mode === 2) {
      k = arg >> 2; q = LAG[arg & 3]; var l = clamp((f - 5) / 5), r = clamp((f - 5 - q[0]) / 5);
      l = Math.ceil(l * 4) / 4; r = Math.ceil(r * 4) / 4;
      if (k === 0) { o.corner = [l * q[1], r * (q[1] + q[2]) - (1 - r) * 0.2]; o.open = [mix(0.9, arg & 2 ? 0.5 : 0.92, l), mix(0.9, arg & 2 ? 0.5 : 0.98, r)]; o.jaw = arg & 2 ? l * 0.7 : r * 1.5; o.brow = [0.2 * l, (arg & 3) < 2 ? 0 : 0.4 * r]; }
      else if (k === 1) { o.brow = [-l * 0.9, l * (0.3 + 0.2 * (3 - (arg & 3)))]; o.corner = [-l * 1.2, -r * 1.2]; o.open = [mix(0.9, 0.62, l), mix(0.9, 0.62, r)]; }
      else { var n = [0, 0.2, 0.7, 1, 1, 0.7, 0.2, 0], p = [0, 0.5, 1, 1, 1, 1, 0.4, 0]; q = f > 4 ? loop((arg & 3) < 2 ? p : n, Math.floor((f - 5) / ((arg & 3) < 1 ? 2 : 1))) : 0; if (f > 5 + 8 * 3 * ((arg & 3) < 1 ? 2 : 1)) q = 0; o.y += q * 13; o.gaze = [0, -q * 0.3]; }
    } else if (mode === 3) {                                 // 第一次：整張都是歪的，兩隻手把它拉正
      k = key([1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.8, 0.86, 0.6, 0.66, 0.34, 0.4, 0.4, 0.12, 0.2, 0.2, 0, 0], f - 2); o.skew = [k * 2.3, -k * 1.7]; if (k < 0.02) o.skew = [0, 0]; o.hang = k * 2.4; o.corner = [k * -0.6, -k]; o.open = f < 26 ? [0.9, 0.9] : (f < 28 ? [0.05, 0.1] : o.open); o.gaze = [0, f > 30 ? 0 : 0.2]; o.tilt = k * 0.08;
    } else if (mode === 5) {                                 // 縫好一道，旁邊又裂一道
      o.going = clamp((f - 4) / 40); o.gaze = f < 48 ? [0.5, 0.3] : [-0.35, 0.1]; o.open = f < 48 ? [0.8, 0.72] : [0.96, 0.9]; o.tilt = f < 48 ? -0.05 : 0;
      if (f >= 50) { o.cracks = cracks + 1; o.tear = clamp((f - 49) / 7); o.x += loop([0, 1, 0, -1], f < 58 ? f : 0); }
    } else if (mode === 6) {                                 // 說一句話：嘴型一個字一個字換，講完想笑，笑不出來
      o.jaw = key([0, 0, 0, 0, 0, 0, 0.9, 1.1, 0.4, 0.7, 1.2, 0.5, 0.2, 0.9, 1.0, 0.4, 0.8, 0.6, 0.1, 0], f); o.teeth = 0; k = key([0, 0.4, 1, 1.5, 1.7, 1.7, 1.7, 1.2, 0.5, 0, -0.4, -0.6], f - 24); o.corner = [k, k * (k > 0 ? 0.5 : 1)]; o.brow = [k < 0 ? 0.4 : 0.1, 0]; if (f > 34) o.gaze = [0, 0.5];
    } else if (mode === 4) { k = Math.min(1, f / 14); o.wide = 1 + Math.ceil(k * 6) / 6 * 3.4; o.cracks = Math.max(4, cracks); o.hang = Math.ceil(k * 5) / 5 * 1.5; o.open = [1, 1]; o.gaze = loop([[0, 0], [0.2, 0], [-0.2, 0.1], [0, 0.1]], f >> 1); o.x += loop([0, 1, 0, -1], f); }
    var P = face(o);
    if (mode === 1 || mode === 5 && f < 46) {                 // 拿針的手：一針 8 格——靠過來、穿進去、往外拉線
      var t = o.going, r2 = along(RIPS[Math.min(sewn, 6)], t), a = P(r2[0], r2[1], 9), u = (f - 4) % 8, out = [16, 7, 2, 0, 8, 22, 36, 28][(u + 8) % 8], hx = a[0] + 12 + out * 0.8, hy = a[1] + 18 + out;
      K.thing(); if (u > 3) for (i = 0; i <= 14; i++) dabline(mix(a[0], hx - 9, i / 14), mix(a[1], hy - 11, i / 14) + Math.sin(i / 14 * Math.PI) * 3);
      hand([hx + 66, hy + 74], 3.4, -131, -1, { curl: [0.95, 0.62, 0.8, 0.95, 1], back: 1 }); K.thing(); tube([hx - 2, hy - 2, K.near() + 40], [hx - 13, hy - 17, K.near() + 40], 1, 0.7, ID.steel, K.SKIN, 0, 0.3);
    } else if (mode === 3 && f < 25) {
      k = key([90, 60, 34, 14, 4, 0], f); q = o.skew; hand([124 - k + q[0] * 6, 214 + k * 0.4 - q[1] * 5], 3.5, -56, 1, { curl: [0.2, 0.16, 0.1, 0.16, 0.24], back: 1, spread: 0.3 }); hand([356 + k + q[0] * 6, 214 + k * 0.4 - q[1] * 3], 3.5, -124, -1, { curl: [0.2, 0.16, 0.1, 0.16, 0.24], back: 1, spread: 0.3 });
    }
    K.clip(); return 'warm';
  }
  function dabline(x, y) { ball([x, y, K.near() + 6], 0.9, 0.9, 1, ID.thread, K.SKIN); }
  DRAW[S.MIRROR] = function (cu, f) { return mirror(cu[1], cu[2], cu[3], cu[4], f); };

  // ---------------------------------------------------------------- 寫字、翻頁：桌上攤開的本子
  function book(x0, y0, x1, y1, lines) {
    boards(0, ID.table, 0.34, 40); K.under((x0 + x1) / 2 + 8, (y0 + y1) / 2 + 12, (x1 - x0) * 0.58, (y1 - y0) * 0.62, 0.6); rect(x0 - 6, y0 - 4, x1 - x0 + 12, y1 - y0 + 9, ID.hide, 0.42); rect(x0 - 6, y0 - 4, x1 - x0 + 12, 1, ID.hide, 0.7);
    K.clip(x0, y0, x1, y1); K.each(function (x, y) { var g = Math.abs(x - 240), v = 0.8 - Math.max(0, 1 - g / 16) * 0.4 + (vn(x / 24, y / 20) - 0.5) * 0.045 - (y - y0) / (y1 - y0) * 0.06; return [ID.page, v]; });
    if (lines) for (var y = y0 + 34; y < y1 - 14; y += 34) K.each(function (px, py) { return py === y ? [ID.ink, 0.5] : null; }); K.clip();
  }
  function pen(cu, f) { if (cu[0] === S.SLIP) return clamp((f - 5) / 38); if (cu[1] === 5) { var all = Math.max(3, (cu[2] || '').length); return mix((all - 2) / all, 1, clamp((f - 22) / 12)); } var real = cu[1] > 2; return clamp((f - 5) / (real ? 34 : 28)); }
  DRAW[S.WRITE] = function (cu, f) {
    K.light(0.5, -0.62, 0.62, 0.24, 0.6); book(36, 14, 444, 262, true);
    var n = Math.max(1, (cu[2] || '').length), p = pen(cu, f) * n, i = Math.min(n - 1, Math.floor(p)), per = Math.min(11, n), col = i % per, row = Math.floor(i / per), u = p >= n ? 1 : p - Math.floor(p), stiff = cu[1] === 0 ? 1 : (cu[1] === 1 ? 0.5 : 0.2);
    var wob = f % 3 - 1, x = 84 + (col + 0.2 + u * 0.7) * 30 + wob * stiff * 2, y = 100 + row * 46 + loop([-8, 6, -4, 9, 0], f) * (p >= n ? 0 : 1), away = p >= n || f < 5 ? (f < 5 ? 5 - f : Math.max(0, Math.min(5, f - 38))) * 9 : 0; if (cu[1] === 5 && f < 22) { y -= loop([-8, 6, -4, 9, 0], f); if (f > 4) away = 5 + loop([0, 0, 1, 1], f >> 1); } x += away; y += away * 1.2;
    var h = hand([x + 74, y + 34], 3.5, -158, -1, { curl: [0.9, 0.66, 0.74, 0.86, 0.95], back: 1 }); K.thing(); tube([x, y, K.near() + 30], [x + 44, y - 26 + stiff * 8, K.near() + 60], 1.6, 2.6, ID.frame, K.WOOD, 3, 0.1); tube([x - 2, y + 1, K.near() + 30], [x + 5, y - 3, K.near() + 33], 0.7, 1.5, ID.iron, K.SKIN); return h && 'warm';
  };
  DRAW[S.PAGE] = function (cu, f) {
    K.light(0.5, -0.62, 0.62, 0.24, 0.6); book(36, 14, 444, 262, false);
    if (cu[1] === 2) {                                       // 攤開在桌上：剛被放下的那一頁自己慢慢躺平
      var lift = key([1, 0.94, 0.82, 0.66, 0.5, 0.36, 0.26, 0.18, 0.12, 0.08, 0.05, 0.03, 0.02], f - 3), edge = 444 - lift * 56 + (f > 16 ? loop([0, 0, 1, 2, 1, 0], f >> 1) * -2 : 0);
      K.each(function (x, y) { if (x < 246 || x > 443 || y < 14 || y > 261) return null; var d = x - edge - Math.sin((y - 14) / 247 * 3.14) * 9 * lift; if (d > 0) return [ID.page, 0.42 + Math.min(0.2, d / 130)]; if (d > -8 - 60 * lift) return [ID.page, 0.93 - (d + 8 + 60 * lift) / (8 + 60 * lift) * 0.3 * (0.2 + lift)]; return null; });
      return 'warm';
    }
    var st = cu[1], pull = st ? key([0, 0.3, 0.7, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.86, 0.6, 0.6, 0.34, 0.16, 0.08, 0], f) : 0, tr = st && f > 3 && f < 21 ? loop([0, 1, -1, 1, 0, -1], f) : 0, come = st ? 0 : key([70, 44, 22, 8, 2, 0], f), go = st ? key([0, 0, 2, 6, 14, 14], f - 27) : 0;
    // 那一頁：靠右下角的地方被掀起來，底下是下一頁
    var cx = 418 - pull * 34 + tr, cy = 232 - pull * 40 + tr;
    if (pull > 0.02) { K.each(function (x, y) { if (x < 246 || x > 443 || y < 14 || y > 261) return null; var d = (x - cx) + (y - cy) * 0.8; if (d > 0 && y > 130) return [ID.page, d < 5 ? 0.3 : 0.56]; if (d > -26 * pull && y > 120) return [ID.page, 0.98 + d / 80]; return null; }); }
    var k = clamp(0.62 + (st && f > 27 ? -0.05 * (f - 27) : 0)); if (st && f > 32) k = 0.3;
    hand([cx + 50 + come + go, cy + 26 + come * 0.7 + go], 3.6, -152 + tr, -1, { curl: [0.86, k, 0.72, 0.84, 0.92], back: 1 }); return 'warm';
  };

  // ---------------------------------------------------------------- 書上的六張圖（線條畫；底下的字是疊上去的）
  DRAW[S.BOOK] = function (cu) {
    K.light(0.4, -0.6, 0.7, 0.3, 0.55); book(20, 6, 460, 266, false);
    var L = function (x0, y0, x1, y1, w) { var n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)), i; for (i = 0; i <= n; i++) rect(mix(x0, x1, i / n) - (w || 2) / 2, mix(y0, y1, i / n) - (w || 2) / 2, w || 2, w || 2, ID.ink, 0.9); }, O = function (x, y, rx, ry, a0, a1, w) { var n = 40, i, a, b; a0 = a0 || 0; a1 = a1 === undefined ? 6.283 : a1; for (i = 0; i < n; i++) { a = mix(a0, a1, i / n); b = mix(a0, a1, (i + 1) / n); L(x + Math.cos(a) * rx, y + Math.sin(a) * ry, x + Math.cos(b) * rx, y + Math.sin(b) * ry, w); } };
    var knife = function (x, y) { L(x, y, x + 34, y, 2); L(x + 34, y, x + 42, y + 7, 2); L(x + 42, y + 7, x, y + 8, 2); L(x, y, x, y + 8, 2); L(x - 24, y + 1, x, y + 1, 2); L(x - 24, y + 7, x, y + 7, 2); L(x - 24, y + 1, x - 24, y + 7, 2); };
    var foot = function (x, y) { L(x - 44, y - 12, x - 8, y - 14); L(x - 44, y + 14, x - 14, y + 15); O(x - 10, y + 6, 8, 10, 1.2, 3.4); L(x - 8, y - 14, x + 26, y + 1); L(x - 8, y + 16, x + 30, y + 14); for (var i = 0; i < 3; i++) O(x + 30, y + 3 + i * 5, 5, 3, -1.4, 1.5); };
    var C = [[98, 60], [240, 60], [382, 60], [98, 172], [240, 172], [382, 172]], c;
    C.forEach(function (q, i) { rect(q[0] - 62, q[1] - 42, 124, 1, ID.ink, 0.7); rect(q[0] - 62, q[1] + 42, 124, 1, ID.ink, 0.7); rect(q[0] - 62, q[1] - 42, 1, 85, ID.ink, 0.7); rect(q[0] + 62, q[1] - 42, 1, 85, ID.ink, 0.7); for (var n = 0; n <= i; n++) rect(q[0] - 56 + n * 5, q[1] - 37, 2, 7, ID.ink, 0.9); });
    c = C[0]; O(c[0], c[1] + 10, 34, 8); L(c[0] - 34, c[1] + 10, c[0] - 26, c[1] + 32); L(c[0] + 34, c[1] + 10, c[0] + 26, c[1] + 32); L(c[0] - 26, c[1] + 32, c[0] + 26, c[1] + 32); knife(c[0] - 4, c[1] - 6); for (var i = 0; i < 3; i++) { O(c[0] - 18 + i * 18, c[1] - 18, 3, 5, 1.5, 4.7, 1); O(c[0] - 18 + i * 18, c[1] - 27, 3, 5, -1.5, 1.5, 1); }
    c = C[1]; foot(c[0], c[1] + 4); L(c[0] - 26, c[1] - 12, c[0] - 24, c[1] + 22, 4); L(c[0] - 25, c[1] - 12, c[0] - 38, c[1] - 28, 2); L(c[0] - 25, c[1] - 12, c[0] - 12, c[1] - 29, 2);
    c = C[2]; O(c[0], c[1], 24, 30); O(c[0] - 9, c[1] - 8, 4, 2, 0, 3.14); O(c[0] + 9, c[1] - 8, 4, 2, 0, 3.14); L(c[0], c[1] - 4, c[0] - 2, c[1] + 3); rect(c[0] - 26, c[1] + 10, 52, 8, ID.ink, 0.9); rect(c[0] - 24, c[1] + 12, 48, 4, ID.page, 0.8);
    c = C[3]; foot(c[0] - 6, c[1] + 6); for (i = 0; i < 6; i++) rect(c[0] + 17, c[1] - 14 + i * 7, 2, 4, ID.ink, 0.9); knife(c[0] + 14, c[1] - 28);
    c = C[4]; foot(c[0] - 6, c[1] + 8); K.each(function (x, y) { var d = Math.hypot((x - c[0] - 20) / 19, (y - c[1] - 10) / 17); return d < 1 ? [d > 0.88 ? ID.ink : ID.page, d > 0.88 ? 0.9 : 0.86] : null; }); L(c[0] + 20, c[1] - 34, c[0] + 20, c[1] - 14, 3); L(c[0] + 12, c[1] - 22, c[0] + 20, c[1] - 13, 3); L(c[0] + 28, c[1] - 22, c[0] + 20, c[1] - 13, 3);
    c = C[5]; foot(c[0] - 6, c[1] + 6); for (i = 0; i < 6; i++) L(c[0] - 14 + i * 7, c[1] - 12 + i * 2, c[0] - 8 + i * 6, c[1] + 22, 2); L(c[0] + 4, c[1] - 6, c[0] + 26, c[1] - 26, 2); return 'warm';
  };

  // ---------------------------------------------------------------- 只有手和臉：床單和布條蓋著，看不到底下
  function sheet() { K.light(0.45, -0.64, 0.62, 0.22, 0.62); K.each(function (x, y) { var u = x * 0.9 + y * 0.42 + vn(x / 90, y / 60) * 70, a = Math.sin(u / 23) * 0.5 + Math.sin(u / 9.7 + 1.3) * 0.22; return y < 30 ? [ID.wall, 0.2 + (y % 15 < 2 ? -0.08 : 0)] : [ID.linen, 0.5 + a * 0.13 + (vn(x / 7, y / 5) - 0.5) * 0.03 - (y < 56 ? (56 - y) / 110 : 0)]; }); }
  function serious(f, o) { var bl = f % 30; return face(Object.assign({ x: 240, y: 128, s: 7.6, gaze: [0.1, 0.55], open: bl === 18 || bl === 19 ? [0.08, 0.1] : [0.64, 0.64], brow: [-0.45, 0.1], corner: [-0.5, -0.5] }, o)); }
  function room() { K.light(0.5, -0.5, 0.66, 0.2, 0.66, -0.7, -0.4, 0.2); boards(0, ID.wall, 0.2, 36); }
  var WIPE = [[-4.6, 6.0], [2.2, 5.2]];
  DRAW[S.CUT] = function (cu, f, sk) {
    var n = cu[1], st = cu[2], c = sk ? sk[0] : 0, w = sk ? sk[1] : 0, k, i, a, h, z, FC = { cracks: c, sewn: w, sweat: n > 2 && n < 6 ? WIPE : (n > 0 && n < 6 ? WIPE.slice(0, 1) : null) };
    if (n === 6) { room(); serious(f, Object.assign(FC, st ? { gaze: [0, 0.1], open: f % 30 === 18 ? [0.1, 0.1] : [0.86, 0.86], brow: [0, 0], corner: [Math.min(1.2, Math.max(0, f - 8) * 0.2), Math.min(1.3, Math.max(0, f - 11) * 0.2)], y: 128 + key([0, 0, 0, 3, 8, 8, 4, 0], f - 14) } : { gaze: f < 6 ? [0.1, 0.55] : key([[0.5, 0.2], [0.6, 0], [0.6, 0], [0.6, 0], [0.6, 0], [0.6, 0], [0.6, 0], [0.2, 0.3], [0, 0.6]], Math.floor((f - 6) / 3)), brow: [0.1, 0.1] })); return 'warm'; }
    if (st === 0) { room(); serious(f, FC); return 'warm'; }
    if (st === 1) {                                          // 手伸出去，停在半空，收回來
      sheet(); k = key([60, 34, 14, 4, 0, 0, 0, 0, 0, 0, 8, 22, 40, 60], f); hand([300 + k, 230 + k * 0.6 + (f > 3 && f < 10 ? loop([0, 1, 0, -1], f) : 0)], 3.8, -128, -1, { curl: [0.3, 0.3, 0.36, 0.42, 0.5], back: 1 }); return 'warm';
    }
    if (n === 3 && f >= 12) { room(); k = f - 12; serious(1, Object.assign(FC, k < 2 ? { open: [0.02, 0.02], brow: [-1, 0], corner: [-1.4, -1.4] } : (k < 9 ? { open: [0.9, 0.9], gaze: [0.1, 0.6], brow: [0.3, 0.3], corner: [-0.9, -0.9], jaw: k > 4 ? 0.4 : 0, teeth: 0 } : { open: [0.5, 0.5], gaze: [0, 0.7] }))); return 'warm'; }
    sheet();
    if (n === 0) {                                           // 刀放進熱水裡
      K.thing(); ball([210, 236, K.near()], 128, 46, 30, ID.iron, K.STEEL, 3); ball([210, 214, K.near() + 8], 118, 26, 8, ID.iron, K.SKIN, 0, 0.14); K.each(function (x, y) { var u = (x - 210) / 108, v = (y - 214) / 20; return u * u + v * v < 1 ? [ID.sky, 0.34 + (Math.abs(Math.hypot(u, v) * 5 - (f % 6) * 0.8) < 0.3 ? 0.2 : 0)] : null; });
      a = key([-44, -26, -8, 6, 12, 12, 12, 12, 12, 12, 12, 0, -14], f); K.thing(); z = K.near(); K.clip(0, 0, W, 214); tube([226, 200 + a, z], [270, 146 + a, z], 7, 6, ID.steel, K.STEEL, 5); K.clip(); tube([270, 146 + a, z + 3], [296, 114 + a, z + 3], 6, 6.6, ID.frame, K.WOOD, 3); hand([348, 88 + a], 3.4, 156, -1, { curl: [0.9, 0.9, 0.9, 0.95, 0.95], back: 1 });
      for (i = 0; i < 6; i++) { h = (f * 5 + i * 23) % 120; if (h > 8) { a = 150 + i * 24 + loop([0, 3, 5, 3, 0, -3], Math.floor(h / 12)); for (z = 0; z < 5; z++) rect(a + loop([0, 3, 5, 4, 1], z), 190 - h - z * 6, 3 - (z >> 2), 5, ID.steam, 0.6 - h / 260); } }
    } else if (n === 1) {                                    // 布條：兩隻手往兩邊拉緊
      k = key([0, 6, 16, 26, 34, 38, 36, 38, 40, 40], f); K.thing(); ball([240, 176, K.near()], 60, 26, 24, ID.gauze, K.WOOL, 6, -0.12); K.thing(); z = K.near() + 26; tube([240, 166, z], [186 - k, 150, z], 5, 5, ID.gauze, K.WOOL, 4); tube([240, 166, z], [294 + k, 150, z], 5, 5, ID.gauze, K.WOOL, 5); tube([240, 158, z - 2], [240, 196, z - 6], 7, 7, ID.gauze, K.WOOL, 6, -0.02); ball([240, 166, z + 3], 9, 8, 8, ID.gauze, K.LUMP, 2);
      hand([116 - k, 190], 3.5, -28, 1, { curl: [0.9, 0.9, 0.95, 1, 1], back: 1 }); hand([364 + k, 190], 3.5, -152, -1, { curl: [0.9, 0.9, 0.95, 1, 1], back: 1 });
    } else if (n === 2) {                                    // 遞過去的一截木頭
      k = key([110, 74, 40, 14, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], f); a = f > 9 ? Math.min(70, (f - 9) * 16) : 0; hand([360 + k, 210 + k * 0.4], 3.7, -160, -1, { curl: f > 9 ? [0.4, 0.4, 0.4, 0.5, 0.6] : [0.86, 0.72, 0.8, 0.9, 1], back: 1 }); K.thing(); z = K.near() + 14; tube([204 + k - a, 176 + k * 0.4, z], [300 + k - a, 188 + k * 0.4, z], 10, 10, ID.frame, K.WOOD, 8); ball([204 + k - a, 176 + k * 0.4, z], 5, 10, 9, ID.bread, K.WOOD, 4, 0.05);
      if (f > 6) hand([70 + key([-80, -50, -20, 0], f - 7) - a, 214], 3.6, -20, 1, { curl: [0.7, 0.7, 0.76, 0.86, 0.95], back: 1, sleeve: WHO.sentry._coat, skin: WHO.sentry._skin });
    } else if (n === 3) {                                    // 刀往下，出了畫面
      k = key([-20, -14, -10, -10, -10, -10, -10, 4, 30, 74, 120, 150], f); i = f > 1 && f < 7 ? loop([0, 1, 0, -1], f) : 0; K.thing(); z = K.near(); tube([232 + i, 236 + k, z], [250 + i, 158 + k, z], 9, 8, ID.steel, K.STEEL, 5); tube([250 + i, 158 + k, z + 3], [258 + i, 118 + k, z + 3], 7, 7.6, ID.frame, K.WOOD, 3); hand([300 + i, 82 + k], 3.6, 132, -1, { curl: [0.92, 0.9, 0.92, 0.95, 1], back: 1 }); hand([120, 262 + Math.max(0, k)], 3.6, -40, 1, { curl: [0.2, 0.3, 0.3, 0.36, 0.4], back: 1 });
    } else if (n === 4) {                                    // 兩隻手疊著往下壓
      k = key([-34, -14, 0, 4, 5, 3, 5, 6, 4, 6, 5, 6], f); K.thing(); ball([240, 214, K.near()], 78, 40 - k * 0.6, 26, ID.gauze, K.WOOL, 6); ball([214, 196, K.near() + 8], 34, 16, 14, ID.gauze, K.LUMP, 3); hand([172, 122 + k], 3.8, 62, -1, { curl: [0.2, 0.2, 0.2, 0.2, 0.26], back: 1 }); hand([312, 126 + k], 3.8, 122, 1, { curl: [0.2, 0.16, 0.2, 0.22, 0.3], back: 1, z: 20 });
    } else {                                                 // 一圈一圈包起來
      a = f * 0.62; K.thing(); z = K.near(); tube([90, 190, z], [330, 182, z], 40, 34, ID.gauze, K.WOOL, 6); for (i = 0; i < Math.min(9, 1 + Math.floor(f / 3)); i++) { k = 300 - i * 22; K.thing(); ball([k + 6, 186, z + 1], 20, 43, 39, ID.gauze, K.WOOL, 9 + i, i & 1 ? 0.06 : 0); } i = Math.min(8, Math.floor(f / 3)); h = [306 - i * 22 + Math.cos(a) * 16, 182 - Math.sin(a) * 70]; tube([306 - i * 22, 160, z + 34], [h[0], h[1], z + 40], 5, 5, ID.gauze, K.WOOL, 3, 0.04); ball([h[0], h[1], z + 44], 13, 13, 12, ID.gauze, K.WOOL, 5, 0.03);
      hand([h[0] + 62, h[1] + 34], 3.6, -150, -1, { curl: [0.8, 0.74, 0.8, 0.86, 0.95], back: 1, z: 40 }); hand([70, 236], 3.6, -36, 1, { curl: [0.3, 0.2, 0.2, 0.26, 0.3], back: 1, z: 30 });
    }
    return 'warm';
  };

  // ---------------------------------------------------------------- 躺著的人（V0.24）：從床邊往下看，枕頭、被子，一張燒紅的臉
  function sick(f, o) {
    K.light(0.5, -0.55, 0.62, 0.2, 0.64); K.each(function (x, y) { var a = Math.sin((x * 0.5 + y + vn(x / 80, y / 50) * 50) / 21); return [ID.linen, 0.36 + a * 0.06 + (vn(x / 7, y / 5) - 0.5) * 0.03]; });
    K.thing(); K.blend(20); ball([240, 96, K.near()], 176, 104, 30, ID.linen, K.WOOL, 4, 0.04); K.thing(); ball([240, 104, K.near() + 10], 84, 86, 6, ID.linen, K.WOOL, 6, -0.1);      // 枕頭，中間陷下去
    var br = o.still ? 0 : o.calm ? loop([0, 0, 1, 1, 2, 2, 2, 1, 1, 0], f >> 1) : loop([0, 1, 3, 4, 3, 1], f), P = face(Object.assign({ who: 'courier', x: 240, y: 112, s: 7.2, tilt: -0.1, brow: [-0.5, 0.5], corner: [-0.5, -0.5], sweat: o.calm ? null : [[-5.4, 3.2], [4.9, 2.6]] }, o.face)), i, a;
    if (!o.calm) for (i = -1; i < 2; i += 2) { a = P(i * 4.5, -1.6, 7); for (var n = 0; n < 5; n++) dab([a[0] - 9 + n * 4 - (n & 1), a[1] - 5 + (n % 3) * 4, FAR], 5, 2, ID.lip, 0.08); }      // 臉頰是紅的
    if (o.cloth !== undefined) { K.thing(); K.blend(3); a = o.cloth; var z = K.near() + 6; ball([a[0], a[1], z], 52, 15, 8, ID.gauze, K.WOOL, 5, 0.06); ball([a[0] - 3, a[1] - 4, z + 3], 48, 8, 6, ID.gauze, K.WOOL, 8, 0.1); }
    K.thing(); K.blend(10); ball([240, 282 - br, K.near() + 10], 236, 62 + br, 34, ID.cloth, K.WOOL, 12, -0.04); tube([24, 232 - br, K.near() + 14], [456, 232 - br, K.near() + 14], 11, 11, ID.linen, K.WOOL, 9, 0.04);      // 被子拉到胸口
    return P;
  }
  DRAW[S.FEVER] = function (cu, f) {
    var st = cu[1], k, bl = f % 34, pant = loop([0.2, 0.9, 1.5, 0.9, 0.3, 0.1], f);
    if (st === 0) {                                          // 布先貼在手上，放下去、壓一壓、手收回來
      k = key([120, 84, 50, 24, 8, 0, 0, 0, 0, 2, 16, 44, 86, 130], f); var on = f > 4;
      sick(f, { face: { open: [0.05, 0.05], jaw: pant, teeth: 0 }, cloth: on ? [238, 62] : [238 + k * 0.9, 62 - k * 0.3] });
      hand([318 + k, 92 - k * 0.3 + (f > 5 && f < 9 ? loop([0, 3], f) : 0)], 3.5, -164, -1, { curl: [0.2, 0.2, 0.22, 0.26, 0.34], back: 1, z: 30 }); return 'warm';
    }
    if (st === 1) {                                          // 他的手從被子裡伸上來，抓住
      k = key([110, 70, 36, 12, 0, 0], f - 8); var tug = f > 14 ? loop([0, 1, 2, 1, 0, 0], f) : 0;
      sick(f, { face: { open: f < 5 ? [0.05, 0.05] : (bl === 25 ? [0.1, 0.1] : [0.5, 0.42]), gaze: [0.55, f > 12 ? -0.15 : 0.3], jaw: pant * 0.6, teeth: 0, brow: [0.5, -0.1] }, cloth: [238, 62] });
      hand([392 - tug, 196 + tug], 3.5, -168, -1, { curl: [0.3, 0.3, 0.36, 0.42, 0.5], back: 1, z: 20 });
      hand([330 - k * 0.2 - tug, 258 + k + tug], 3.3, -34, 1, { curl: f > 12 ? [0.72, 0.7, 0.76, 0.8, 0.84] : [0.2, 0.24, 0.24, 0.3, 0.36], back: 1, z: 46, sleeve: WHO.courier._coat, skin: WHO.courier._skin }); return 'warm';
    }
    k = key([120, 80, 44, 18, 4, 0], f);                     // 手背貼上去，停著
    sick(f, { calm: 1, face: { open: [0.03, 0.03], corner: [0, 0], brow: [0, 0] } }); hand([334 + k, 98 - k * 0.3], 3.5, -170, -1, { curl: [0.3, 0.26, 0.3, 0.34, 0.4], back: 1, z: 30 }); return 'cold';
  };
  // ---------------------------------------------------------------- 另一個躺著的人（V0.25）
  DRAW[S.VIGIL] = function (cu, f) {
    var k, bl = f % 34, q = WHO.sentry;
    if (!cu[1]) {                                            // 一隻手托著後腦，杯子湊過去，兩口
      var up = key([0, 0.2, 0.5, 0.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.8, 0.5, 0.2, 0], f - 2), sip = (f > 9 && f < 14) || (f > 16 && f < 21), t = key([0, 0, 0.5, 1, 1, 0.8, 0.3, 0.4, 0.9, 1, 0.9, 0.4, 0], f - 8), z;
      k = key([150, 104, 62, 30, 10, 0], f) + key([0, 0, 20, 60, 110, 160], f - 22);
      sick(f, { calm: 1, face: { who: 'sentry', y: 116 - up * 12, open: f > 23 ? (bl === 28 ? [0.1, 0.1] : [0.6, 0.6]) : (sip ? [0.05, 0.05] : [0.5, 0.5]), gaze: [0.35, f > 23 ? -0.1 : 0.4], jaw: sip ? 0.5 : 0.1, teeth: 0, corner: f > 27 ? [Math.min(1.1, (f - 27) * 0.3), Math.min(1.1, (f - 27) * 0.3)] : [0, 0], brow: [0.2, 0] } });
      hand([118, 214 - up * 16], 3.5, -42, 1, { curl: [0.4, 0.5, 0.5, 0.56, 0.6], back: 1 });
      K.thing(); z = K.near() + 18; var cx = 268 + k, cy = 158 - k * 0.2 - t * 4; tube([cx, cy, z], [cx + 30 - t * 6, cy + 20 + t * 8, z], 17, 14, ID.mug, K.WOOD, 4); ball([cx - 5, cy - 4, z + 11], 13, 16, 8, ID.mug, K.WOOD, 2, 0.12); ball([cx - 7, cy - 5, z + 15], 9, 12, 7, ID.dark, K.SKIN, 0, -0.1); tube([cx + 8, cy + 14, z + 8], [cx + 17, cy - 9, z + 8], 2, 2, ID.iron, K.SKIN, 0, 0.1);
      hand([cx + 82, cy + 40], 3.4, -164, -1, { curl: [0.6, 0.72, 0.76, 0.82, 0.9], back: 1, z: 20 }); return 'warm';
    }
    k = key([130, 92, 58, 30, 12, 4, 0], f - 3);             // 手背貼上去。被子沒有在動
    sick(0, { calm: 1, still: 1, face: { who: 'sentry', skin: ID.pale, open: [0.03, 0.03], corner: [0, 0], brow: [0, 0], tired: 1 } });
    hand([334 + k, 98 - k * 0.3 + (f > 26 && f < 31 ? loop([0, 1], f) : 0)], 3.5, -170, -1, { curl: f > 24 ? [0.4, 0.4, 0.44, 0.48, 0.52] : [0.3, 0.26, 0.3, 0.34, 0.4], back: 1, z: 30 }); return 'cold';
  };
  // ---------------------------------------------------------------- 捧著一碗湯（V0.26）
  DRAW[S.BOWL] = function (cu, f) {
    var m = cu[1], up = m === 2 ? key([0, 0.2, 0.5, 0.8, 1, 1, 1, 1, 1, 1, 0.8, 0.5, 0.2, 0], f - 2) : 0, sh = m === 1 && f > 6 ? loop([0, 1, 0, -1], f) : 0, g = m === 1 ? key([0, 0.1, 0.24, 0.36, 0.42, 0.42], f - 3) : 0, X = 240 + sh, Y = 142 - up * 22, s = 1 + up * 0.16, i;
    K.light(0.45, -0.66, 0.62, 0.2, 0.64, -0.6, -0.4, 0.26); boards(0, ID.table, 0.36, 44); K.under(248, 176 + up * 20, 150 - up * 20, 84 - up * 16, 0.62 - up * 0.2);
    K.thing(); ball([X, Y + 14, K.near() + 6], 116 * s, 88 * s, 34, ID.mug, K.WOOD, 4); K.thing(); var z = K.near() + 8; ball([X, Y, z], 106 * s, 76 * s, 9, ID.mug, K.WOOD, 7, 0.12); K.thing(); ball([X, Y + 2, z + 8], 96 * s, 67 * s, 5, ID.dark, K.SKIN, 0, 0.02);
    // 湯面：一圈一圈慢慢轉，油花、一塊浮在上面的東西
    K.each(function (x, y) { var u = (x - X) / (90 * s), v = (y - Y - 4) / (61 * s), d = Math.hypot(u, v), a = Math.atan2(v, u); if (d > 1) return null; var r = Math.sin(d * 13 - (f % 34) * PI2 / 34 * (m === 1 ? 2 : 1) + Math.sin(a * 2) * 0.7), oil = vn(x / 13 + 4, y / 9 + (f >> 3) * 0.12); return [oil > 0.76 && d < 0.9 ? ID.gold : ID.hide, 0.44 + r * 0.045 - d * 0.1 + (oil > 0.76 ? 0.1 : 0)]; });
    var a = (f >> 2) * 0.05; K.thing(); K.blend(8); var mx = X - 22 + Math.cos(a) * 9, my = Y + 8 + Math.sin(a) * 5, mz = K.near() + 14; ball([mx, my, mz], 27, 15, 6, ID.bread, K.WOOL, 5, -0.2); ball([mx + 19, my - 5, mz], 15, 11, 5, ID.bread, K.WOOL, 8, -0.26); ball([X + 40 - Math.sin(a) * 6, Y - 20, mz], 10, 6, 4, ID.green, K.WOOL, 2);
    // 兩隻手
    var c = 0.38 + g * 0.5; for (i = 0; i < 2; i++) { var sd = i ? 1 : -1; hand([X + sd * (138 * s - g * 14), Y + 44 + g * 4], 3.7, i ? -148 : -32, i ? -1 : 1, { curl: [0.5 + g * 0.5, c, c + 0.05, c + 0.1, c + 0.16], back: 1, z: 26 }); }
    // 熱氣：一縷一縷往上飄，越高越散
    for (i = 0; i < 7; i++) { var q = ((f % 34) / 34 + i / 7) % 1, w = 5 + q * 17; dabs(X - 62 + i * 21 + Math.sin(q * 5 + i * 1.7) * 13, Y - 24 - q * 118, w, 0.3 * (1 - q), f + i * 5); }
    return m === 1 ? 'cold' : 'warm';
  };
  var PI2 = Math.PI * 2;
  // 一小團淡淡的霧：用網點疊在上面，不蓋掉底下的東西
  function dabs(x, y, r, k, n) { K.each(function (px, py) { var d = Math.hypot((px - x) / r, (py - y) / (r * 1.5)); return d < 1 && ((px * 7 + py * 13 + n * 3) & 15) / 16 < k * (1 - d) * 2 ? [ID.steam, 0.62] : null; }); }
  // ---------------------------------------------------------------- 從窗戶看出去（V0.25）：雪地上，有人推著一台蓋著布的車走過去
  // 每一格走 3 個像素；中間停下來一次，把布拉好
  var STOP = [38, 62];
  DRAW[S.PANE] = function (cu, f) {
    var i, x, y, go = f < STOP[0] ? f : (f < STOP[1] ? STOP[0] : f - (STOP[1] - STOP[0])), X = 62 + go * 3.4, still = f >= STOP[0] && f < STOP[1], st = f - STOP[0], gy = 212, z, a;
    K.light(0.55, -0.5, 0.6, 0.12, 0.6, -0.7, -0.4, 0.2);
    K.each(function (px, py) { if (py > 150) return [ID.snow, 0.3 + (py - 150) / 420 + (vn(px / 40, py / 8) - 0.5) * 0.08]; var h = 118 + vn(px / 46, 3) * 14; if (py > h && py < 150) return [ID.wall, 0.1 + (px % 26 < 2 || (py - 118) % 11 < 1.4 ? -0.05 : 0)]; return [ID.sky, 0.1 + py / 1100]; });      // 夜空、對面的牆、雪地
    K.each(function (px, py) { var d = Math.hypot((px - X - 118) / 92, (py - gy + 4) / 30); return d < 1 && py > 150 ? [ID.snow, 0.34 + (py - 150) / 420 + (1 - d) * (1 - d) * 0.8 + (1 - d) * 0.14] : null; });                       // 車上那盞燈照著的地方
    K.under(X + 66, gy + 6, 118, 12, 0.6);
    // 車
    K.thing(); z = K.near(); a = go * 0.21; for (i = 0; i < 2; i++) { x = X + 58 + i * 74; K.thing(); ball([x, gy - 12, z], 14, 14, 4, ID.frame, K.WOOD, 3); ball([x, gy - 12, z + 3], 10, 10, 3, ID.dark, K.SKIN); for (var n = 0; n < 4; n++) tube([x + Math.cos(a + n * 0.785) * 12, gy - 12 + Math.sin(a + n * 0.785) * 12, z + 6], [x - Math.cos(a + n * 0.785) * 12, gy - 12 - Math.sin(a + n * 0.785) * 12, z + 6], 1.5, 1.5, ID.frame, K.WOOD, 2); ball([x, gy - 12, z + 8], 3, 3, 3, ID.iron, K.STEEL); }
    K.thing(); z = K.near(); tube([X + 26, gy - 52, z], [X + 158, gy - 27, z], 3.4, 3.4, ID.frame, K.WOOD, 7); tube([X + 44, gy - 26, z], [X + 160, gy - 26, z], 5, 5, ID.frame, K.WOOD, 5);
    var tug = still ? loop([0, 0, 1, 2, 2, 1, 0, 0], st >> 1) : 0, jog = !still && go % 6 === 3 ? 1 : 0;
    K.thing(); K.blend(14); ball([X + 98, gy - 34 - jog, z + 2], 54, 15, 18, ID.linen, K.WOOL, 4); ball([X + 72, gy - 42 - jog, z + 4], 20, 14, 16, ID.linen, K.WOOL, 6); ball([X + 140, gy - 40 - jog, z + 4], 12, 15, 14, ID.linen, K.WOOL, 9);
    K.blend(9); tube([X + 52, gy - 27 - jog + tug * 0.5, z + 12], [X + 150, gy - 27 - jog, z + 12], 11, 11, ID.linen, K.WOOL, 3, -0.02); for (i = 0; i < 6; i++) tube([X + 52 + i * 19, gy - 26 - jog, z + 13], [X + 49 + i * 19.8, gy - 17 - jog - (i & 1) * 3 + (i < 2 ? tug : 0), z + 13], 9, 5.4, ID.linen, K.WOOL, 3, -0.03);      // 垂下來的布
    K.thing(); tube([X + 158, gy - 30, z], [X + 162, gy - 78, z], 1.8, 1.8, ID.iron, K.SKIN); ball([X + 162, gy - 70 + (still ? 0 : loop([0, 1], go >> 2)), z + 6], 6, 8, 6, ID.glass, K.SKIN, 0, 0.7);      // 燈
    // 人
    K.person({ who: 'cook', x: X, y: gy, s: 1.16, yaw: still ? 62 : 82, walk: still ? undefined : go / 8, nod: still ? 0.32 : 0.12, rh: still ? [-4, 46 + tug, 24] : [-8, 46, 24], lh: still ? [8, 44 - tug, 27] : [8, 46, 24] });
    for (i = 0; i < 46; i++) { x = (i * 97 + 480 * 40 - f * (2 + i % 3)) % 480; y = (i * 53 + f * (4 + i % 4)) % 262; dab([x, y, FAR], 1 + (i % 5 === 0 ? 1 : 0), 1 + (i % 5 === 0 ? 1 : 0), ID.snow, 0.2); }
    // 窗框
    var W0 = [[0, 0, 480, 26], [0, 236, 480, 34], [0, 0, 46, 270], [434, 0, 46, 270]]; W0.forEach(function (r) { K.each(function (px, py) { return px >= r[0] && px < r[0] + r[2] && py >= r[1] && py < r[1] + r[3] ? [ID.wall, 0.1 + (vn(px / 30, py / 3) - 0.5) * 0.05] : null; }); });
    [[40, 20, 400, 8], [40, 234, 400, 10], [40, 20, 8, 222], [432, 20, 8, 222], [236, 28, 7, 206], [48, 116, 384, 5]].forEach(function (r) { rect(r[0], r[1], r[2], r[3], ID.frame, 0.2); rect(r[0], r[1], r[2], 1, ID.frame, 0.4); }); rect(48, 231, 384, 3, ID.snow, 0.42);
    return 'cold';
  };
  // ---------------------------------------------------------------- 一張字條（V0.24）
  function rowsOf(t) { return (t || '').match(/[^。]*。/g) || [t || '']; }
  function spot(cu, i) { var r = rowsOf(cu[2]), j = 0; while (j < r.length - 1 && i >= r[j].length) { i -= r[j].length; j++; } return [118 + i * 25, 112 + j * 46]; }
  DRAW[S.SLIP] = function (cu, f) {
    if (!cu[1]) {
      K.light(0.5, -0.62, 0.62, 0.24, 0.6); boards(0, ID.table, 0.34, 40); K.under(246, 146, 170, 92, 0.6);
      K.each(function (x, y) { var u = x - 240 + (y - 136) * 0.05, v = y - 136 - (x - 240) * 0.05; return Math.abs(u) < 148 + vn(y / 5, 3) * 3 && Math.abs(v) < 72 + (v > 0 ? vn(x / 4, 7) * 5 : 0) ? [ID.page, 0.82 + (vn(x / 24, y / 20) - 0.5) * 0.05 - Math.abs(u) / 1500] : null; });      // 從本子上撕下來的一角
      var n = Math.max(1, (cu[2] || '').length), p = pen(cu, f) * n, i = Math.min(n - 1, Math.floor(p)), at = spot(cu, i), u2 = p >= n ? 1 : p - Math.floor(p), aw = f < 5 ? (5 - f) * 9 : (p >= n ? Math.min(6, f - 44) * 12 : 0), x = at[0] - 8 + u2 * 18 + aw, y = at[1] + loop([-6, 5, -3, 7, 0], f) * (p >= n ? 0 : 1) + aw * 1.1;
      hand([x + 74, y + 34], 3.5, -158, -1, { curl: [0.9, 0.66, 0.74, 0.86, 0.95], back: 1 }); K.thing(); tube([x, y, K.near() + 30], [x + 44, y - 22, K.near() + 60], 1.6, 2.6, ID.frame, K.WOOD, 3, 0.1); tube([x - 2, y + 1, K.near() + 30], [x + 5, y - 3, K.near() + 33], 0.7, 1.5, ID.iron, K.SKIN); return 'warm';
    }
    // 大衣的胸口：斜背的帶子、一個口袋；手拿著摺好的紙，塞進去、拍一下、收回來
    K.light(0.45, -0.6, 0.64, 0.2, 0.62); var q = WHO.courier, br = loop([0, 0, 1, 1, 2, 2, 1, 1], f >> 1), k = key([130, 96, 62, 32, 12, 0], f), dn = key([0, 0, 6, 16, 28, 40, 50, 54], f - 5), out = key([0, 0, 24, 60, 104, 150], f - 19), pat = f > 14 && f < 19 ? loop([0, 8, 0, 0], f - 15) : 0, z;
    K.each(function (x, y) { return [ID.out, 0.4]; }); K.thing(); K.blend(30); ball([240, 176 - br, K.near()], 300, 210 + br, 44, q._coat, K.WOOL, 5); K.thing(); z = K.near(); tube([250, -10, z - 6], [246, 280, z + 2], 5, 5, q._coat, K.WOOL, 8, -0.14); tube([60, -20, z + 6], [204, 290, z + 6], 13, 13, ID.hide, K.HIDE, 3); for (i = 0; i < 4; i++) { K.thing(); ball([250, 34 + i * 70 - br, K.near() + 2], 7, 7, 5, ID.bone, K.SKIN); }
    K.thing(); z = K.near(); rect(286, 128 - br, 112, 4, q._coat, 0.1);                                       // 口袋口：黑的一條縫
    if (f < 15) { K.clip(0, 0, W, 130 - br); K.thing(); var px = 342 + k, py = 92 + dn - k * 0.5; K.each(function (x, y) { var a = x - px + (y - py) * 0.12, b = y - py - (x - px) * 0.12; return Math.abs(a) < 34 && Math.abs(b) < 25 ? [ID.page, Math.abs(b + 4) < 1 ? 0.5 : 0.92 - (b > -4 ? 0.08 : 0)] : null; }); K.clip(); }
    K.thing(); K.blend(24); for (i = 0; i < 5; i++) tube([298, 142 + i * 18 - br, K.near() + 1], [386, 142 + i * 18 - br, K.near() + 1], 13, 13, q._coat, K.WOOL, 11 + i * 0, 0.05); for (i = 0; i < 13; i++) { rect(290 + i * 8, 135 - br, 4, 1, ID.bone, 0.5); rect(290 + i * 8, 221 - br, 4, 1, ID.bone, 0.45); if (i < 11) { rect(289, 138 + i * 8 - br, 1, 4, ID.bone, 0.5); rect(394, 138 + i * 8 - br, 1, 4, ID.bone, 0.45); } } K.clip(0, 0, W, f > 7 && f < 15 ? 132 - br : H);
    hand([412 + k + out, 62 + dn * 0.9 - k * 0.5 + pat + (f > 13 ? 34 : 0) - out * 0.4], 3.5, 156, -1, { curl: f < 15 ? [0.7, 0.42, 0.46, 0.6, 0.72] : [0.2, 0.2, 0.2, 0.24, 0.3], back: 1, z: 40 }); K.clip(); return 'cold';
  };

  // ---------------------------------------------------------------- 手抬起來，停在半空，又放下（V0.28）。前面是一面盾
  DRAW[S.HAND] = function (cu, f) {
    var up = key([0, 0.1, 0.3, 0.55, 0.78, 0.92, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.96, 0.86, 0.7, 0.5, 0.3, 0.14, 0.04, 0], f), t = key([0, 0, 0, 0, 0, 0.1, 0.3, 0.55, 0.75, 0.85, 0.85, 0.85, 0.85, 0.7, 0.4, 0.15, 0], f), sh = f > 6 && f < 14 ? loop([0, 1, -1, 1, 0, -1], f) : 0, z, i;
    K.light(-0.5, -0.66, 0.6, 0.12, 0.6, 0.7, -0.3, 0.16); boards(0, ID.wall, 0.16, 34); K.under(232, 150, 190, 170, 0.5);
    // 盾：往前逼近一點點
    var g = key([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5], f); K.thing(); z = K.near(); K.blend(6);
    ball([232, 116, z], 128 + g * 1.5, 168 + g * 1.5, 26, ID.frame, K.WOOD, 5); K.thing(); z = K.near();
    for (i = 0; i < 26; i++) { var a = i / 26 * PI2, b = (i + 1) / 26 * PI2; tube([232 + Math.cos(a) * (124 + g * 1.5), 116 + Math.sin(a) * (164 + g * 1.5), z - 6], [232 + Math.cos(b) * (124 + g * 1.5), 116 + Math.sin(b) * (164 + g * 1.5), z - 6], 7, 7, ID.iron, K.STEEL); }
    tube([232, -52, z + 2], [232, 284, z + 2], 9, 9, ID.iron, K.STEEL); tube([106, 116, z + 2], [358, 116, z + 2], 8, 8, ID.iron, K.STEEL); K.thing(); ball([232, 116, K.near() + 4], 34, 36, 22, ID.iron, K.STEEL);
    for (i = 0; i < 4; i++) ball([232 + (i & 1 ? 74 : -74), 116 + (i & 2 ? 0 : 0) + (i < 2 ? -3 : 3), K.near()], 4, 4, 4, ID.steel, K.SKIN);
    // 手：抬到一半指節繃起來，再鬆開
    hand([330 + sh, 380 - up * 176 + sh], 4.3, -104 - t * 5, -1, { curl: [0.16 + t * 0.3, 0.1 + t * 0.42, 0.08 + t * 0.4, 0.1 + t * 0.44, 0.14 + t * 0.46], back: 1, spread: 0.18 + t * 0.26, z: 40 });
    return 'cold';
  };
  // ---------------------------------------------------------------- 空的房間（V0.28）：蠟燭燒到底、熄掉、冒一縷煙。cu[1] = 鏡子裡還留著一張臉
  var OUT = 40;
  DRAW[S.ROOM] = function (cu, f) {
    var lit = f < OUT ? loop([1, 0.96, 1.02, 0.92, 1, 0.9], f >> 1) * key([1, 1, 1, 0.94, 0.88, 0.8, 0.7, 0.56, 0.4, 0.24], f >> 2) : 0, FX = 326, FY = 146, i, x, y, q, z, w;
    K.light(-0.62, -0.5, 0.6, 0.1 + lit * 0.06, 0.56, 0.6, -0.3, 0.18);
    K.each(function (px, py) {
      var glow = lit * Math.max(0, 1 - Math.hypot(px - FX, (py - FY) * 1.2) / 190); glow = glow * glow * 0.5;
      if (py < 186) { var r = Math.floor(py / 27), e = py % 27; return [ID.wall, (0.17 + glow + (vn(px / 40 + r * 7, py / 2.4) - 0.5) * 0.045) * (e < 1.4 ? 0.5 : (e < 3 ? 1.14 : 1))]; }
      var d = (py - 186) / 84, u = (px - 240) / (0.7 + d) / 46, s = ((u % 1) + 1) % 1, m = Math.abs((px - 150 - d * 70) / (66 + d * 40)) < 1 && d > 0.18 && Math.abs((px - 150 - d * 70) % (33 + d * 20)) > 2 ? 0.16 : 0;
      return [ID.floor, (0.15 + d * 0.05 + m + glow * 0.8 + (vn(u * 2, py / 9) - 0.5) * 0.04) * (s < 0.03 ? 0.5 : 1)];
    });
    rect(0, 184, 480, 3, ID.frame, 0.2);
    // 窗：外面在下雪
    rect(44, 34, 92, 96, ID.frame, 0.3); K.each(function (px, py) { return px >= 50 && px < 130 && py >= 40 && py < 124 ? [ID.sky, 0.34 + (py - 40) / 460] : null; });
    for (i = 0; i < 22; i++) { x = 50 + ((i * 37 + 4000 - f * (1 + i % 2)) % 80); y = 40 + ((i * 53 + f * (2 + i % 3)) % 84); rect(x, y, i % 6 ? 1 : 2, i % 6 ? 1 : 2, ID.snow, 0.8); }
    rect(88, 40, 4, 84, ID.frame, 0.26); rect(50, 80, 80, 4, ID.frame, 0.26); rect(50, 120, 80, 4, ID.snow, 0.6); rect(40, 130, 100, 5, ID.frame, 0.36);
    // 鏡子
    rect(188, 22, 104, 120, ID.frame, 0.28 + lit * 0.1); rect(190, 24, 100, 116, ID.frame, 0.46 + lit * 0.1); rect(196, 30, 88, 104, ID.out, 0.4); K.clip(197, 31, 283, 133);
    K.each(function (px, py) { return [ID.room, 0.2 + ((px + py * 0.7) % 90 < 12 ? 0.05 : 0) + (vn(px / 14, py / 12) - 0.5) * 0.05 + lit * 0.05]; });
    if (cu[1]) face({ x: 240, y: 84, s: 3.05, corner: [2.2, 2.7], open: [0.5, 0.5], jaw: 0.6, gaze: [0, 0.05], brow: [0.2, 0.3], cracks: cu[2] || 0, sewn: cu[3] || 0 });
    K.clip();
    // 藥架：只剩一瓶
    for (i = 0; i < 2; i++) { rect(356, 74 + i * 42, 100, 5, ID.frame, 0.4 + lit * 0.1); rect(356, 79 + i * 42, 100, 2, ID.out, 0.4); } rect(352, 40, 5, 88, ID.frame, 0.34); rect(455, 40, 5, 88, ID.frame, 0.26);
    K.thing(); z = K.near(); tube([426, 113, z], [426, 100, z], 5.4, 5.4, ID.glass, K.SKIN); tube([426, 100, z], [426, 94, z], 2.4, 2.2, ID.glass, K.SKIN); tube([426, 94, z], [426, 91, z], 2.6, 2.6, ID.bread, K.WOOD);
    // 桌子、闔上的本子、蠟燭
    K.under(256, 246, 140, 14, 0.5); K.thing(); z = K.near(); for (i = 0; i < 2; i++) tube([164 + i * 184, 176, z], [162 + i * 188, 246, z], 5, 4.4, ID.frame, K.WOOD, 3 + i);
    rect(146, 160, 220, 9, ID.table, 0.5 + lit * 0.12); rect(146, 160, 220, 1, ID.table, 0.8); rect(146, 169, 220, 10, ID.table, 0.26); rect(146, 179, 220, 2, ID.out, 0.3);
    rect(214, 149, 62, 3, ID.hide, 0.56); rect(216, 152, 60, 6, ID.page, 0.5 + lit * 0.12); rect(214, 158, 62, 3, ID.hide, 0.34); for (i = 0; i < 2; i++) rect(217, 153 + i * 2, 58, 1, ID.page, 0.36);
    rect(FX - 9, 158, 19, 3, ID.iron, 0.5); rect(FX - 5, 152 , 11, 6, ID.linen, 0.6 + lit * 0.2); rect(FX - 7, 156, 4, 3, ID.linen, 0.6); rect(FX, 149, 1, 3, ID.out, 0.2);
    if (f < OUT) { w = lit < 0.5 ? 1 : 2; for (i = 0; i < (lit < 0.5 ? 4 : 8); i++) rect(FX - (i < 5 ? w - 1 : 0) + (i > 4 && (f >> 1) & 1 ? 1 : 0), 148 - i, i < 5 ? w * 2 - 1 : 1, 1, i < 3 ? ID.gold : ID.paper, 1); }
    else for (i = 0; i < 26; i++) { q = f - OUT - i * 0.5; if (q < 0 || q - i * 1.3 > 34) continue; dabs(FX + Math.sin(i * 0.42 + (f >> 1) * 0.5) * (1 + i * 0.22), 147 - i * 3.6, 2.4 + i * 0.28, 0.62 * (1 - i / 27), f + i); }
    // 椅子：拉開著，沒有人坐
    K.under(398, 250, 46, 9, 0.5); K.thing(); z = K.near(); tube([374, 206, z], [370, 250, z], 3, 2.6, ID.frame, K.WOOD, 1); tube([420, 206, z], [424, 250, z], 3, 2.6, ID.frame, K.WOOD, 2); tube([384, 206, z - 4], [383, 240, z - 4], 2.6, 2.2, ID.frame, K.WOOD, 1); tube([414, 206, z - 4], [416, 240, z - 4], 2.6, 2.2, ID.frame, K.WOOD, 1);
    K.thing(); tube([374, 204, z + 6], [420, 204, z + 6], 5, 5, ID.table, K.WOOD, 6); tube([416, 204, z], [424, 146, z], 3, 3, ID.frame, K.WOOD, 4); tube([400, 200, z - 4], [408, 146, z - 4], 2.6, 2.6, ID.frame, K.WOOD, 4); tube([407, 152, z], [425, 152, z], 3.4, 3.4, ID.table, K.WOOD, 2); tube([405, 166, z], [423, 166, z], 2.6, 2.6, ID.table, K.WOOD, 2);
    return lit > 0.3 ? 'warm' : 'cold';
  };
  // ---------------------------------------------------------------- 鏡子（V0.28）：那張臉一點一點不見，從外面往裡面，嘴角最後
  var TWO = {}, GONE = [26, 116];
  DRAW[S.FADE] = function (cu, f, sk, none) {
    K.light(-0.62, -0.42, 0.62, 0.16, 0.6, 0.7, -0.4, 0.2); boards(0, ID.wall, 0.18, 34);
    rect(112, 0, 256, 262, ID.frame, 0.24); rect(116, 0, 248, 258, ID.frame, 0.42); rect(120, 0, 240, 3, ID.frame, 0.6); rect(126, 6, 228, 246, ID.out, 0.4); K.clip(128, 8, 352, 250);
    K.each(function (x, y) { return [ID.room, 0.18 + 0.08 * (1 - (x + y) / 700) + ((x + y * 0.7) % 170 < 26 ? 0.05 : 0) + (vn(x / 30, y / 26) - 0.5) * 0.05]; });
    if (!none) face({ x: 240, y: 124, s: 7.2, cracks: cu[1], sewn: cu[2], corner: [2.2, 2.7], open: [0.5, 0.5], jaw: 0.6, gaze: [0, 0.05], brow: [0.2, 0.4] });
    K.clip(); return 'cold';
  };
  function fading(cu, f, sk, out) {
    var id = cu.slice(0, 3).join(), q = TWO[id], i, x, y, k = clamp((f - GONE[0]) / (GONE[1] - GONE[0])), B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    if (!q) { TWO = {}; q = TWO[id] = [0, 1].map(function (n) { var px = new Uint32Array(W * H); K.open(); K.frame(0); K.close(DRAW[S.FADE](cu, 0, sk, n), 1, px); return px; }); }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) { i = y * W + x; if (k <= 0 || q[0][i] === q[1][i]) { out[i] = q[0][i]; continue; } var d = Math.hypot((x - 240) / 150, (y - 152) / 150), v = 1 - Math.min(1, d) * 0.62 - vn(x / 17, y / 15) * 0.16 - B[(y & 3) * 4 + (x & 3)] / 16 * 0.2; out[i] = k >= 1 || v < k * 1.02 ? q[1][i] : q[0][i]; }
  }
  // ---------------------------------------------------------------- 攤開在桌上的本子，自己翻過一頁（V0.28）
  var LEAF = [443, 440, 424, 392, 342, 284, 240, 188, 132, 84, 52, 37];
  function edge(f) { return key(LEAF, f); }
  DRAW[S.LEDGER] = function (cu, f) {
    K.light(0.5, -0.62, 0.62, 0.24, 0.6); book(36, 14, 444, 262, false);
    var e = edge(f), turn = cu[3] && f < LEAF.length - 1, m = Math.abs(e - 240), lift = turn ? Math.sqrt(Math.max(0, 1 - Math.pow(m / 204, 2))) : 0;
    if (turn) {
      K.each(function (x, y) {
        if (y < 14 || y > 261) return null; var bow = Math.sin((y - 14) / 247 * 3.14) * 10 * lift, r = e > 240 ? e - bow : e + bow, a = e > 240 ? x - 240 : 240 - x, b = Math.abs(r - 240);
        if (a < 0) return null; if (a > b) { var s = a - b; return s < 16 + lift * 46 && a < 204 ? [ID.page, 0.44 + Math.min(0.34, s / (16 + lift * 46) * 0.34)] : null; }
        var k = a / Math.max(8, b); return [ID.page, clamp((e > 240 ? 0.92 : 0.7) - Math.abs(k - 0.55) * 0.34 * lift - (k > 0.96 ? -0.1 : 0))];
      });
      if (lift > 0.3) for (var i = 0; i < 40; i++) { var yy = 14 + i * 6.2; dab([e > 240 ? e - Math.sin(i / 40 * 3.14) * 10 * lift : e + Math.sin(i / 40 * 3.14) * 10 * lift, yy, FAR], 2, 7, ID.paper, 0.05); }
    }
    return 'warm';
  };

  // 每一種做到第幾格就停住（之後重複哪幾格）：[長度, 從第幾格開始重複]
  function span(cu) { var k = cu[0]; if (k === S.HANDS) return [40, 32]; if (k === S.MIRROR) return cu[1] === 1 ? [66, 65] : cu[1] === 5 ? [66, 65] : cu[1] === 6 ? [44, 43] : (cu[1] === 0 ? [34, 0] : (cu[1] === 2 ? [68, 34] : [40, 39])); if (k === S.WRITE) return [44, 43]; if (k === S.FEVER) return cu[1] === 1 ? [44, 24] : [44, 14]; if (k === S.VIGIL) return cu[1] ? [40, 39] : [44, 30]; if (k === S.PANE) return [118, 117]; if (k === S.HAND) return [27, 26]; if (k === S.ROOM) return [112, 111]; if (k === S.FADE) return [130, 129]; if (k === S.LEDGER) return [14, 13]; if (k === S.BOWL) return cu[1] === 2 ? [51, 17] : [34, cu[1] ? 14 : 0]; if (k === S.SLIP) return cu[1] ? [28, 27] : [54, 53]; if (k === S.PAGE) return cu[1] === 2 ? [41, 29] : cu[1] ? [36, 35] : [6, 5]; if (k === S.BOOK) return [1, 0]; return cu[2] === 0 ? [30, 0] : (cu[1] === 6 ? [40, 39] : [30, 29]); }
  function at(cu, t) { var f = Math.max(0, Math.floor(t * K.FPS + 1e-4)), q = span(cu); if (f >= q[0]) f = q[1] + (f - q[1]) % (q[0] - q[1]); return { f: f, id: cu.slice(0, -1).join() + '/' + f }; }
  function draw(cu, f, sk, out) { if (cu[0] === S.FADE) return fading(cu, f, sk, out); K.open(); K.frame(f); var fn = DRAW[cu[0]], mood = fn ? fn(cu, f, sk) : 'warm'; K.close(mood, f < 2 && cu[0] !== S.LEDGER && cu[0] !== S.CUT && cu[0] !== S.BOOK ? 0.5 + f * 0.25 : 1, out); }
  return { W: W, H: H, FPS: K.FPS, at: at, draw: draw, pen: pen, spot: spot, span: span, edge: edge };
});
if (typeof importScripts === 'function' && typeof window === 'undefined') self.onmessage = function (m) { var q = m.data, px = new Uint32Array(480 * 270); self.PA.Closeup.draw(q.cu, q.f, q.sk, px); self.postMessage({ id: q.id, px: px }, [px.buffer]); };
