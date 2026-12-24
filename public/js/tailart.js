/*
 * PIXEL ARENA - 巨尾的像素影格（V0.19，測試用角色「環繞世界之蛇」的第二把武器）
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入；畫到畫面上、存起來重複用、粒子和聲音在 public/js/leviathan.js。
 * 每一格都是把尾巴當成一條立體的管子重新擺、重新畫的（不是把同一張圖平移、縮放、淡入淡出）：
 *   尾巴躺在一個直立的平面裡，從洞口開始，每一小段照「仰角」往前接；揚起、砸下、沉回去都是改仰角和露出地面多長。
 *   破土之後先往上竄，再整條彎到落點的正上方（高高懸著），然後從上往下砸在自己的影子上。
 *   從高處的斜上方看（高度會往畫面上方推），表面有青綠的菱形鱗片、深藍的背脊和背棘、淺色的腹甲。
 *
 * PA.TailArt.tail(方向 0 ~ 15, 第幾格)  → { x, y, w, h, data（RGBA）, gx, gy, gw, gh, ground（RGBA：地上的洞和影子） }，x / y / gx / gy 是左上角離落點多遠
 *   方向：洞在落點的哪一邊（× 22.5°，0 = 右邊，順時針）。格數見 F：RISE 破土揚起、FALL 砸下、HOLD 砸在地上（鱗片一陣波動）、SINK 沉回地底
 * PA.TailArt.omen(方向, 第幾格)      → 砸下之前落點的影子（OMEN 格）：一條躺在地上的巨尾，尾巴越靠近地面、影子越大越黑；外面淡淡一圈是打得到的範圍
 * PA.TailArt.cracks(方向, 款式, 階段)   → 地裂：階段 0 ~ 3 砸下前慢慢裂開、4 砸下後的樣子、5 ~ 9 一塊一塊補平
 * PA.TailArt.splash(款式, 第幾格)      → 砸下時往外炸開的塵土和水花（SPLASH 格）
 * PA.TailArt.erupt(第幾格)          → 洞口破土時往上噴的土塊和水（ERUPT 格，中心是洞口）
 * PA.TailArt.ring(半徑, 種類)         → 範圍圈（一圈鱗片）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.TailArt = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var R = 100, HOLE = 236;                           // 落點的半徑、洞口離落點多遠
  var LEN = 480, FAT = 47;                           // 舉到最高時露出地面的長度（躺平時大約 360）、最粗的地方的半徑（直徑約是落點範圍的一半）
  var KZ = 0.56, VN = Math.sqrt(1 + KZ * KZ);        // 高度往畫面上方推幾成
  var F = { RISE: 0, FALL: 9, HOLD: 16, SINK: 20, N: 30 };      // FALL 的最後一格（HOLD - 1）= 砸到地上的那一格
  var OMEN = 10, SPLASH = 12, ERUPT = 9, DIRS = 16;
  var BX = 660, BY = 780, OX = 330, OY = 480;        // 共用的大畫布、落點在哪裡
  var depth = null, buf = null, gmask = null;

  function hex(s) { return [parseInt(s.substr(1, 2), 16), parseInt(s.substr(3, 2), 16), parseInt(s.substr(5, 2), 16)]; }
  function ramp(a) { return a.map(hex); }
  var TEAL = ramp(['#08272f', '#0f4a50', '#187a74', '#2bab98', '#62dcbf', '#b8f8e0']), NAVY = ramp(['#060b1c', '#0b1534', '#122350', '#1b3672', '#2d549c', '#6f9ad8']),
    BELLY = ramp(['#1c4a4c', '#3c7f78', '#6fb8a2', '#a9e2c6', '#d9f7e2', '#f4fff4']), DIRT = ramp(['#1e1a1c', '#362e2c', '#544840', '#776655', '#9c8871', '#c4b092']), LINE = hex('#041018');
  function hash(a, b, c) { var h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function ease(k) { k = k < 0 ? 0 : (k > 1 ? 1 : k); return k * k * (3 - 2 * k); }
  // 髒掉的範圍（只清、只讀這一塊）：b 尾巴、g 地上的影子和洞
  var bb = [BX, BY, -1, -1], gb = [BX, BY, -1, -1];
  function wipe(a, v, b) { for (var y = b[1]; y <= b[3]; y++) a.fill(v, y * BX + b[0], y * BX + b[2] + 1); b[0] = BX; b[1] = BY; b[2] = b[3] = -1; }
  function init() { if (!depth) { depth = new Float32Array(BX * BY).fill(-1e9); buf = new Uint8Array(BX * BY * 3); gmask = new Uint8Array(BX * BY); } wipe(depth, -1e9, bb); wipe(gmask, 0, gb); }

  // ---------------------------------------------------------------- 尾巴的姿勢
  // vis 露出地面幾成、up 揚起幾成（0 = 躺在地上）、arch 彎到落點上方幾成（0 = 直直往上、1 = 橫在正上方）、lag 尾尖慢多少、wave 砸在地上之後的波動、curl 尾尖往上翹多少
  function poseOf(f) {
    var i;
    if (f < F.FALL) { i = f; return { vis: [0.1, 0.2, 0.32, 0.45, 0.59, 0.73, 0.86, 0.95, 1][i], up: 1, arch: [0, 0, 0.05, 0.16, 0.36, 0.6, 0.82, 0.96, 1][i], curl: [0, 0.1, 0.2, 0.35, 0.5, 0.6, 0.55, 0.45, 0.35][i], lag: 0, wave: 0, hole: [0.45, 0.72, 0.9, 1, 1, 1, 1, 1, 1][i] }; }
    if (f < F.HOLD) { i = f - F.FALL; return { vis: VIS[i], up: [0.93, 0.82, 0.68, 0.5, 0.3, 0.11, 0][i], arch: 1, curl: [0.4, 0.55, 0.7, 0.75, 0.6, 0.3, 0][i], lag: [0, 0.04, 0.08, 0.12, 0.12, 0.06, 0][i], wave: 0, hole: 1 }; }
    if (f < F.SINK) { i = f - F.HOLD; return { vis: LIE, up: 0, arch: 0, curl: 0, lag: 0, wave: [1.4, 2.5, 3.6, 4.7][i], hole: 1 }; }
    i = f - F.SINK; return { vis: LIE * [0.97, 0.9, 0.81, 0.71, 0.6, 0.48, 0.36, 0.24, 0.13, 0.04][i], up: [0.02, 0.04, 0.07, 0.11, 0.17, 0.25, 0.36, 0.5, 0.65, 0.8][i], arch: 0, curl: [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.7, 0.8, 0.8, 0.8][i], lag: 0, wave: 0, hole: [1, 1, 1, 1, 0.98, 0.94, 0.88, 0.78, 0.6, 0.36][i] };
  }
  // 砸下的每一格露出地面幾成：一邊往下落、一邊縮回洞裡一點，尾尖就會一直停在落點的正上方，不會往前伸
  var LIE = 0.75, VIS = [0.97, 0.96, 0.891, 0.805, 0.759, 0.752, LIE];
  // 身體在 s（0 = 洞口那一頭、1 = 尾尖）的半徑
  function fat(s) { return s < 0.655 ? FAT - s * 3 : (FAT - 3.2) * Math.pow(Math.max(0, 1 - Math.pow((s - 0.655) / 0.346, 1.55)), 0.85) + 1.2; }

  // 中心線：一串 { q 離洞口多遠（往落點那邊）, z 高度, a 仰角, s, r }
  function spine(P) {
    var out = [], ds = 0.5, s0 = 1 - P.vis, q = 0, z = -6, end = LEN * P.vis, pa = null;
    for (var u = 0; u <= end; u += ds) {
      var s = s0 + u / LEN, k = u / LEN, r = fat(s);
      var kl = u / 360, flat = kl < 0.165 ? 1.3 * (1 - kl / 0.165) : (kl < 0.38 ? -0.36 * Math.sin((kl - 0.165) / 0.215 * 3.1416) : 0);
      var raised = 1.5 + Math.sin(k * 5) * 0.1, over = 1.52 - 1.52 * ease((u - 70) / 175) + P.curl * Math.max(0, k - 0.66) * 1.5;
      raised += (over - raised) * P.arch; if (!P.arch) raised += P.curl * Math.max(0, k - 0.35) * 1.5;
      var up = P.lag ? ease(P.up + (k - 0.45) * P.lag) : P.up, a = flat + (raised - flat) * up; if (a > 1.52 && P.arch > 0.9) a = 1.52;
      if (P.lag && k > 0.5) a -= (k - 0.5) * P.lag * 0.5;
      q += Math.cos(a) * ds; z += Math.sin(a) * ds;
      var bend = pa === null ? 0 : Math.abs(a - pa) / ds; pa = a; ds = 0.95 / (1 + r * bend);      // 彎得越厲害、切得越細，外側才不會有縫
      var lie = r * 0.5; if (z < lie && k > 0.2) z += (lie - z) * 0.12;
      var zz = z; if (P.wave) zz += Math.max(0, 1 - Math.abs(k * 5.2 - P.wave)) * 9;
      out.push({ q: q, z: zz, a: a, s: s, r: r });
    }
    return out;
  }

  function put(sx, sy, d, c) {
    sx |= 0; sy |= 0; if (sx < 0 || sy < 0 || sx >= BX || sy >= BY) return;
    var i = sy * BX + sx; if (d <= depth[i]) return;
    depth[i] = d; if (sx < bb[0]) bb[0] = sx; if (sx > bb[2]) bb[2] = sx; if (sy < bb[1]) bb[1] = sy; if (sy > bb[3]) bb[3] = sy;
    i *= 3; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
  }
  // 照光挑一階（左上方照下來）；bump 是紋路讓它亮幾階、暗幾階
  function lit(pal, nx, ny, nz, bump) { var l = nx * -0.42 + ny * -0.36 + nz * 0.83, k = Math.floor(1.1 + l * 3.4 + bump); return pal[k < 0 ? 0 : (k > 5 ? 5 : k)]; }

  function ballAt(x, y, z, r, pal, seed) {
    var tw = hash(seed, 1, 1) * 6, sq0 = 0.16 + hash(seed, 2, 1) * 0.14;
    for (var i = 0, n = Math.ceil(r * r * 6) + 8; i < n; i++) {
      var u = 1 - 1.5 * (i + 0.5) / n, w = i * 2.399963, c = Math.sqrt(1 - u * u), nx = c * Math.cos(w), ny = c * Math.sin(w), nz = u;
      if (ny * KZ + nz < 0) continue;
      var sq = 1 + sq0 * Math.sin(3 * Math.atan2(ny, nx) + tw), X = x + nx * r * sq, Y = y + ny * r * sq, Z = z + nz * r * sq * 0.8;
      if (Z < 0) continue;
      put(OX + X, OY + Y - Z * KZ, (Y * KZ + Z) / VN, lit(pal, nx, ny, nz, -0.6));
    }
  }

  // 一整格的尾巴。cx、cy = 洞口（離落點），(dx, dy) = 從洞口指向落點的方向
  function drawTail(P, dx, dy, seed) {
    var pts = spine(P), sx = -dy, sy = dx, i, j, hx = -dx * HOLE, hy = -dy * HOLE, vy = KZ / VN, vz = 1 / VN;
    for (i = 0; i < pts.length; i++) {
      var p = pts[i], ca = Math.cos(p.a), sa = Math.sin(p.a), big = 1 + Math.max(0, p.z) / 400, r = p.r * big;
      var X = hx + dx * p.q, Y = hy + dy * p.q, Z = p.z, tx = dx * ca, ty = dy * ca, tz = sa, nx = -dx * sa, ny = -dy * sa, nz = ca;      // T 往尾尖、N 背脊那一邊
      if (Z + r < 0) continue;
      var vt = vy * ty + vz * tz, ax = -vt * tx, ay = vy - vt * ty, az = vz - vt * tz, al = Math.sqrt(ax * ax + ay * ay + az * az);                    // A：朝向鏡頭的那一面
      if (al < 0.08) { ax = nx; ay = ny; az = nz; al = 1; }
      ax /= al; ay /= al; az /= al;
      var bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax, nW = Math.max(4, Math.ceil(r * 2 / 0.88)), full = vt > 0.45, phi0, sgn;
      var aN = ax * nx + ay * ny + az * nz, aS = ax * sx + ay * sy, taper = i ? Math.max(0, (pts[i - 1].r - p.r) * 1.2) : 0, tp = 0.45 + taper, nl = 1 / Math.sqrt(1 + tp * tp), bN = bx * nx + by * ny + bz * nz, bS = bx * sx + by * sy, along = p.s * LEN;
      phi0 = Math.atan2(aS, aN); sgn = aN * bS - aS * bN > 0 ? 1 : -1;
      if (full) nW = Math.ceil(r * 6.2832 / 0.95);      // 尾巴朝著鏡頭：整圈都看得到（圓錐）
      for (j = 0; j <= nW; j++) {
        var w, c, th; if (full) { th = j / nW * 6.2832 - 3.1416; w = Math.sin(th); c = Math.cos(th); } else { w = j / nW * 2 - 1; c = Math.sqrt(Math.max(0, 1 - w * w)); th = Math.asin(w); }
        var Nx = c * ax + w * bx, Ny = c * ay + w * by, Nz = c * az + w * bz;
        var Pz = Z + Nz * r; if (Pz < 0) continue;
        var px = X + Nx * r, py = Y + Ny * r;
        if (full) { Nx += tx * tp; Ny += ty * tp; Nz += tz * tp; if (Ny * vy + Nz * vz < 0) continue; Nx *= nl; Ny *= nl; Nz *= nl; }
        var phi = phi0 + sgn * th, pal, bump = 0; if (phi > 3.1416) phi -= 6.2832; else if (phi < -3.1416) phi += 6.2832; var ap = phi < 0 ? -phi : phi;
        if (ap > 2.35) {                              // 腹甲：一片一片橫的
          pal = BELLY; var bb = along / 8.5; bb -= Math.floor(bb); bump = bb < 0.2 ? -1.6 : (bb < 0.42 ? 0.5 : -0.1);
        } else if (ap < 0.5 + 0.06 * Math.sin(along * 0.37)) {      // 深藍背脊：大片的盾鱗，中間一條稜
          pal = NAVY; var nb = along / 15; nb -= Math.floor(nb); bump = ap < 0.07 ? 1 : (nb < 0.13 + ap * 0.25 ? -1.4 : (nb < 0.4 ? 0.45 : 0));
        } else {                                      // 菱形的鱗片，一排一排錯開
          pal = TEAL; var u = along / 9.5, row = Math.floor(u), fu = u - row, v = phi * p.r / 11 + (row & 1) * 0.5 + 40, fv = v - Math.floor(v), dv = Math.abs(fv - 0.5) * 2;
          bump = fu < 0.16 + dv * 0.34 ? -1.35 : (fu > 0.42 && fu < 0.7 && dv < 0.42 ? 0.85 : 0);
          if (hash(row, Math.floor(v), 7) < 0.13) bump += 0.6;
          if (ap < 0.72) bump -= 0.5; else if (ap > 2.1) bump += 0.35;
        }
        if (Pz < 9) bump -= 0.9;                       // 貼著地面的地方暗一點
        put(OX + px, OY + py - Pz * KZ, (py * KZ + Pz) / VN, lit(pal, Nx, Ny, Nz, bump));
      }
      // 背棘：一根一根往尾尖倒
      var kn = Math.floor(along / 17);
      if (i && kn !== Math.floor(pts[i - 1].s * LEN / 17) && p.s < 0.95) {
        var H = 6 + p.r * 0.2;
        for (j = 0; j <= 26; j++) {
          var t = j / 26, wr = (1 - t) * (1.4 + p.r * 0.075), e = r - 2 + H * t, bk = t * t * 6;
          for (var m = -1; m <= 1.01; m += 0.16) {
            var qx = X + nx * e + tx * bk + sx * m * wr * 0.5 + tx * m * wr, qy = Y + ny * e + ty * bk + sy * m * wr * 0.5 + ty * m * wr, qz = Z + nz * e + tz * bk + tz * m * wr;
            if (qz > 0) put(OX + qx, OY + qy - qz * KZ, (qy * KZ + qz) / VN + 0.6, NAVY[t > 0.72 ? 5 : (m < -0.1 ? 4 : 2)]);
          }
        }
      }
      // 影子：只畫靠近地面的那一段（懸在空中的影子就是落點的影子，另外由 omen 畫）
      if (i % 9 === 0 && Z > -r && Z < 60) shadowDisc(X + Math.max(0, Z) * 0.3, Y + Math.max(0, Z) * 0.16, r * (Z < 0 ? Math.max(0.2, 1 + Z / r) : 1));
    }
    // 洞口一圈翻起來的土塊
    if (P.hole > 0.1) for (i = 0; i < 26; i++) {
      var an = i / 26 * 6.2832 + hash(i, seed, 3) * 0.16, rr = (FAT + 5 + hash(i, seed, 4) * 7) * P.hole, br = (3 + hash(i, seed, 5) * 5.5) * Math.min(1, P.hole * 1.1);
      ballAt(hx + Math.cos(an) * rr, hy + Math.sin(an) * rr * 0.94, br * 0.3, br, DIRT, i * 7 + seed);
    }
  }
  function dirty(x0, y0, x1, y1) { gb[0] = Math.max(0, Math.min(gb[0], x0 | 0)); gb[1] = Math.max(0, Math.min(gb[1], y0 | 0)); gb[2] = Math.min(BX - 1, Math.max(gb[2], Math.ceil(x1))); gb[3] = Math.min(BY - 1, Math.max(gb[3], Math.ceil(y1))); }
  function shadowDisc(x, y, r) {
    dirty(OX + x - r - 1, OY + y - r - 1, OX + x + r + 1, OY + y + r + 1);
    var X = OX + x, Y = OY + y, y0 = Math.max(0, Math.floor(Y - r * 0.8)), y1 = Math.min(BY - 1, Math.ceil(Y + r * 0.8));
    for (var j = y0; j <= y1; j++) { var h = (j + 0.5 - Y) / (r * 0.8), k = 1 - h * h; if (k <= 0) continue; k = Math.sqrt(k) * r; for (var i = Math.max(0, Math.round(X - k)), e = Math.min(BX - 1, Math.round(X + k)); i < e; i++) gmask[j * BX + i] |= 1; }
  }
  // 地上的洞：gmask 2 = 洞裡、4 = 洞的邊
  function holeAt(x, y, r, seed) {
    if (r < 3) return;
    dirty(OX + x - r - 5, OY + y - r - 5, OX + x + r + 5, OY + y + r + 5);
    for (var j = -r - 3; j <= r + 3; j++) for (var i = -r - 3; i <= r + 3; i++) {
      var d = Math.sqrt(i * i + j * j * 1.13), a = Math.atan2(j, i), e = r + (hash(Math.floor((a + 3.2) * 4.2), seed, 9) - 0.5) * 6, X = Math.floor(OX + x + i), Y = Math.floor(OY + y + j);
      if (X < 0 || Y < 0 || X >= BX || Y >= BY) continue;
      if (d < e - 4) gmask[Y * BX + X] |= 2; else if (d < e) gmask[Y * BX + X] |= 4;
    }
  }
  function bounds(b) { return b[2] < 0 ? { x: 0, y: 0, w: 1, h: 1 } : { x: b[0], y: b[1], w: b[2] - b[0] + 1, h: b[3] - b[1] + 1 }; }

  function tail(dir, f) {
    init();
    var th = dir / DIRS * 6.2832, dx = -Math.cos(th), dy = -Math.sin(th), P = poseOf(f), x, y, i, o;
    drawTail(P, dx, dy, dir);
    holeAt(-dx * HOLE, -dy * HOLE, Math.round((FAT + 6) * P.hole), dir);
    // 補針孔、描外框
    var b = bounds(bb), w = b.w + 2, h = b.h + 2, data = new Uint8ClampedArray(w * h * 4);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var X = b.x - 1 + x, Y = b.y - 1 + y; if (X < 1 || Y < 1 || X >= BX - 1 || Y >= BY - 1) continue;
      i = Y * BX + X; o = (y * w + x) * 4;
      if (depth[i] > -1e8) { data[o] = buf[i * 3]; data[o + 1] = buf[i * 3 + 1]; data[o + 2] = buf[i * 3 + 2]; data[o + 3] = 255; continue; }
      var l = depth[i - 1] > -1e8, r = depth[i + 1] > -1e8, u = depth[i - BX] > -1e8, d = depth[i + BX] > -1e8;
      if ((l && r) || (u && d)) { var s = (l && r ? i - 1 : i - BX) * 3; data[o] = buf[s]; data[o + 1] = buf[s + 1]; data[o + 2] = buf[s + 2]; data[o + 3] = 255; }
      else if (l || r || u || d) { data[o] = LINE[0]; data[o + 1] = LINE[1]; data[o + 2] = LINE[2]; data[o + 3] = 255; }
    }
    var g = bounds(gb), gd = new Uint8ClampedArray(g.w * g.h * 4);
    for (y = 0; y < g.h; y++) for (x = 0; x < g.w; x++) {
      var m = gmask[(g.y + y) * BX + g.x + x]; if (!m) continue; o = (y * g.w + x) * 4;
      if (m & 2) { gd[o] = 6; gd[o + 1] = 9; gd[o + 2] = 16; gd[o + 3] = 245; } else if (m & 4) { gd[o] = 40; gd[o + 1] = 32; gd[o + 2] = 30; gd[o + 3] = 235; } else { gd[o] = 5; gd[o + 1] = 10; gd[o + 2] = 24; gd[o + 3] = 108; }
    }
    return { x: b.x - 1 - OX, y: b.y - 1 - OY, w: w, h: h, data: data, gx: g.x - OX, gy: g.y - OY, gw: g.w, gh: g.h, ground: gd };
  }

  // ---------------------------------------------------------------- 方形的小畫布（中心 = 落點或洞口）
  function Sq(n) { this.n = n; this.d = new Uint8ClampedArray(n * n * 4); }
  Sq.prototype.set = function (x, y, c, a) { x = Math.floor(x + this.n / 2); y = Math.floor(y + this.n / 2); if (x < 0 || y < 0 || x >= this.n || y >= this.n) return; var i = (y * this.n + x) * 4; this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a === undefined ? 255 : a; };
  Sq.prototype.blob = function (x, y, r, c, a) { for (var j = Math.ceil(-r); j <= r; j++) for (var i = Math.ceil(-r); i <= r; i++) if (i * i + j * j <= r * r + 0.3) this.set(x + i, y + j, c, a); };
  Sq.prototype.out = function () { return { x: -this.n / 2, y: -this.n / 2, w: this.n, h: this.n, data: this.d }; };

  // 砸下之前的影子：一條躺在落點上的巨尾。剛開始尾巴還高，影子小、邊緣散；越接近砸下越大、越黑、邊緣越清楚。
  // 外面淡淡的一圈 = 打得到的範圍，從中心張開
  function omen(dir, f) {
    var S = new Sq(420), k = (f + 1) / OMEN, th = dir / DIRS * 6.2832, ct = Math.cos(th), st = Math.sin(th), rr = 34 + (R - 34) * ease(k * 1.7), x, y, c = [4, 8, 20];
    var P = spine(poseOf(F.HOLD - 1)), len = P[P.length - 1].q, wide = 0.5 + 0.5 * k, soft = 15 * (1 - k) + 1.5, prof = [], i, from = HOLE - 118 * ease(0.35 + k * 0.65) - 18;
    for (i = 0; i < P.length; i++) prof[Math.max(0, Math.round(P[i].q))] = P[i].r;
    for (i = 1; i < prof.length; i++) if (prof[i] === undefined) prof[i] = prof[i - 1];
    for (y = -209; y < 209; y++) for (x = -209; x < 209; x++) {
      var d = Math.sqrt(x * x + y * y), q = HOLE - (x * ct + y * st), v = Math.abs(-x * st + y * ct), al = 0;
      if (d < rr) { al = 44 + 30 * k; if (d > rr - 3) al = (Math.floor(Math.atan2(y, x) * 14) & 1) ? 150 : 90; }
      if (q > from && q < len + 2) {
        // 頭尾兩端收圓；邊緣用網點散開
        var w = (prof[Math.max(0, Math.min(prof.length - 1, Math.round(q)))] || 1) * wide, e = w - v; if (q < from + 40) e = Math.min(e, w - Math.sqrt(v * v + (from + 40 - q) * (from + 40 - q)));
        if (e > soft || (e > 0 && e / soft > BAYER[(y & 3) * 4 + (x & 3)])) al = 158 + 76 * k;
      }
      if (al) S.set(x, y, c, al);
    }
    return S.out();
  }
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });

  // 地裂：以落點為中心往外裂的主縫和岔縫，加上一條尾巴砸出來的凹痕（最粗的一道）
  function cracks(dir, v, stage) {
    var S = new Sq(320), th = dir / DIRS * 6.2832, grow = stage < 4 ? [0.22, 0.4, 0.58, 0.74][stage] : 1, gone = stage > 4 ? (stage - 4) / 6 : 0, seed = v * 97 + 11, i, j;
    var dark = [14, 14, 22], lip = [150, 138, 118], wet = [42, 150, 140];
    if (stage >= 4) for (i = -106; i < 124; i++) {      // 尾巴壓出來的淺溝，印著一排排鱗片
      var hw = FAT * 0.84 * Math.pow(Math.min(1, (i + 108) / 96), 0.78) * Math.min(1, (128 - i) / 24);
      for (j = -Math.floor(hw); j <= hw; j++) {
        var row = Math.floor(i / 9), fu = i / 9 - row, fv = Math.abs(((j / 11 + (row & 1) * 0.5) % 1 + 1) % 1 - 0.5) * 2, X = Math.cos(th) * i - Math.sin(th) * j, Y = Math.sin(th) * i + Math.cos(th) * j;
        if (Math.abs(j) > hw - 2) S.set(X, Y, dark, 150); else S.set(X, Y, dark, fu < 0.2 + fv * 0.3 ? 120 : 58);
      }
    }
    function crack(x, y, a, len, w, depthN) {
      for (var u = 0; u < len; u += 0.7) {
        a += (hash(Math.floor(u / 5), depthN * 31 + Math.floor(a * 7), seed) - 0.5) * 0.34; x += Math.cos(a) * 0.7; y += Math.sin(a) * 0.7;
        var r = w * (1 - u / len);
        if (r > 0.9) S.set(x + r + 1, y + r + 1, lip, 110); S.blob(x, y, r, dark, 240);
        if (r > 1.6 && stage <= 4) S.set(x, y, wet, 220);
        if (depthN < 2 && hash(Math.floor(u * 1.43), depthN + Math.floor(len), seed + 5) < 0.045) crack(x, y, a + (hash(Math.floor(u), 5, seed) < 0.5 ? -1 : 1) * (0.5 + hash(Math.floor(u), 6, seed) * 0.7), (len - u) * 0.55, r * 0.7, depthN + 1);
      }
    }
    var n = 11;
    for (i = 0; i < n; i++) { var a0 = i / n * 6.2832 + hash(i, 1, seed) * 0.4, L = (58 + hash(i, 2, seed) * 52) * grow; crack(Math.cos(a0) * 4, Math.sin(a0) * 4, a0, L, (1.9 + hash(i, 3, seed) * 2.6) * (0.5 + grow * 0.5), 0); }
    if (stage >= 4) for (i = 0; i < 40; i++) { var ra = hash(i, 7, seed) * 6.2832, rd = 24 + hash(i, 8, seed) * 82, rr = 1 + hash(i, 9, seed) * 2.2; S.blob(Math.cos(ra) * rd + 1, Math.sin(ra) * rd + 1.4, rr, dark, 150); S.blob(Math.cos(ra) * rd, Math.sin(ra) * rd, rr, DIRT[3], 255); S.set(Math.cos(ra) * rd - rr * 0.4, Math.sin(ra) * rd - rr * 0.5, DIRT[5]); }
    // 補平：從外圈開始，一小塊一小塊不見
    if (gone) for (var y = 0; y < S.n; y++) for (var x = 0; x < S.n; x++) { var ddx = x - S.n / 2, ddy = y - S.n / 2; if (hash(x >> 2, y >> 2, seed) * 0.75 + Math.min(1, Math.sqrt(ddx * ddx + ddy * ddy) / 130) * 0.35 > 1.05 - gone * 1.05) S.d[(y * S.n + x) * 4 + 3] = 0; }
    return S.out();
  }

  // 砸下時往外炸開：一圈塵土（一團一團滾出去、散掉）＋一圈水花（往外拋的水滴和水柱）
  function splash(v, f) {
    var S = new Sq(320), t = (f + 0.6) / SPLASH, i, seed = v * 53 + 3, k, a, d, r;
    var WATER = [[232, 255, 248], [150, 240, 220], [72, 200, 184], [30, 128, 132]], DUST = [DIRT[5], DIRT[4], DIRT[3], DIRT[2]];
    if (f < 7) {                                       // 貼著地面往外跑的兩道震波
      for (k = 0; k < 2; k++) { r = (k ? 52 : 74) + t * (k ? 84 : 112); for (a = 0; a < 6.2832; a += 0.7 / r) if (hash(Math.floor(a * 26), f + k * 20, seed) > t * 1.25) S.blob(Math.cos(a) * r, Math.sin(a) * r * 0.94, f < 3 ? 1.6 : 0.8, k ? WATER[1] : WATER[0], 235); }
    }
    for (i = 0; i < 84; i++) {                         // 塵土
      a = i / 84 * 6.2832 + hash(i, 1, seed) * 0.12; d = 56 + (34 + hash(i, 2, seed) * 60) * (1 - Math.pow(1 - t, 2.4)); r = (4.5 + hash(i, 3, seed) * 8) * (t < 0.3 ? 0.55 + t * 1.5 : 1.2 - (t - 0.3) * 1.35);
      if (r < 0.8) continue;
      var X = Math.cos(a) * d, Y = Math.sin(a) * d * 0.94 - t * 14 * hash(i, 4, seed), q = Math.min(3, Math.floor(t * 3 + hash(i, 5, seed) * 1.4));
      for (var jj = Math.ceil(-r); jj <= r; jj++) for (var ii = Math.ceil(-r); ii <= r; ii++) { var dd = ii * ii + jj * jj; if (dd > r * r || (t > 0.45 && (ii + jj + f & 1)) || (dd > r * r * 0.6 && hash(ii + 30, jj + 30, i + f) < 0.35)) continue; S.set(X + ii, Y + jj, DUST[Math.max(0, Math.min(3, q + (ii + jj > r * 0.55 ? 2 : (ii + jj < -r * 0.5 ? -1 : 0))))], 228); }
    }
    for (i = 0; i < 150; i++) {                        // 水花
      a = hash(i, 11, seed) * 6.2832; var sp = 46 + hash(i, 12, seed) * 104, hz = 40 + hash(i, 13, seed) * 95, life = 0.55 + hash(i, 14, seed) * 0.45; if (t > life) continue;
      var u = t / life; d = 34 + sp * u; var z = hz * 4 * u * (1 - u) * 0.62, len = f < 4 ? 5 - f : 1.4;
      for (k = 0; k < len; k++) S.blob(Math.cos(a) * (d - k * 1.7), Math.sin(a) * (d - k * 1.7) * 0.94 - z + k * (0.5 - u) * 2.2, Math.max(0, (hash(i, 15, seed) * 2.3 + 0.7) * (1 - u * 0.7) - k * 0.2), WATER[Math.min(3, Math.floor(k * 0.7 + hash(i, 16, seed) * 2.2))]);
    }
    return S.out();
  }
  // 破土：土塊和水從洞口往上噴
  function erupt(f) {
    var S = new Sq(200), t = (f + 0.7) / ERUPT, i;
    for (i = 0; i < 80; i++) {
      var a = hash(i, 21, 5) * 6.2832, sp = 18 + hash(i, 22, 5) * 66, hz = 40 + hash(i, 23, 5) * 105, r = (1 + hash(i, 24, 5) * 3.6) * (1 - t * 0.55), water = hash(i, 25, 5) < 0.4;
      var d = 26 + sp * t, z = hz * 4 * t * (1 - t) * 0.66, X = Math.cos(a) * d, Y = Math.sin(a) * d * 0.9 - z;
      if (t > 0.65 + hash(i, 26, 5) * 0.4) continue;
      if (water) S.blob(X, Y, r * 0.6, i & 1 ? [150, 240, 220] : [52, 176, 164]); else { S.blob(X, Y, r, DIRT[2]); S.blob(X - r * 0.25, Y - r * 0.3, r * 0.55, DIRT[4]); }
    }
    return S.out();
  }

  // 範圍圈：外圈一節一節的鱗片，內圈（中心一半）虛線。kind 0 = 可以揮、1 = 還在冷卻
  function ring(r, inner, kind) {
    var S = new Sq(Math.ceil(r + 5) * 2), n = Math.round(r * 6.2832 / 11), i, c = kind ? [96, 122, 140] : [87, 216, 192], w = kind ? [70, 90, 110] : [190, 255, 236], al = kind ? 130 : 220, a, k;
    for (i = 0; i < n; i++) {
      var a0 = i / n * 6.2832, step = 6.2832 / n;
      for (k = 0; k < 26; k++) { var t = k / 26, dv = Math.abs(t - 0.4) / 0.6, o = 3.6 * (1 - dv * dv); if (t > 0.82) continue; a = a0 + t * step; S.set(Math.cos(a) * r, Math.sin(a) * r, c, al); S.set(Math.cos(a) * (r + o), Math.sin(a) * (r + o), t > 0.25 && t < 0.55 ? w : c, al); }
    }
    for (a = 0; a < 6.2832; a += 0.5 / inner) if (Math.floor(a * inner / 5) % 2 === 0) S.set(Math.cos(a) * inner, Math.sin(a) * inner, c, al * 0.7 | 0);
    for (i = 0; i < 4; i++) for (k = 0; k < 4; k++) S.set(Math.cos(i * 1.5708) * (3 + k), Math.sin(i * 1.5708) * (3 + k), w, al);
    return S.out();
  }

  return { tail: tail, omen: omen, cracks: cracks, splash: splash, erupt: erupt, ring: ring, F: F, OMEN: OMEN, SPLASH: SPLASH, ERUPT: ERUPT, DIRS: DIRS, HOLE: HOLE, R: R, FAT: FAT, LEN: LEN, spine: spine, poseOf: poseOf, BOX: [-OX, -OY, BX - OX, BY - OY], hash: hash };
});
// 在瀏覽器的背景執行緒裡跑的時候（leviathan.js 用 Worker 載入同一個檔）：收到要哪一格就算好送回去，不佔畫面的時間
if (typeof importScripts === 'function' && typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = function (m) {
    var q = m.data, A = self.PA.TailArt, T = A[q.fn].apply(null, q.args), b = [T.data.buffer];
    if (T.ground) b.push(T.ground.buffer);
    self.postMessage({ key: q.key, T: T }, b);
  };
}
