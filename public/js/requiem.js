/*
 * PIXEL ARENA - 食腐者之王的特效（死亡：灰綠的魂火、骨白、近黑的墨綠）
 *
 * 只管「看起來怎樣」，判定、數值、範圍都在伺服器。effects.js、render.js、game.js 各在固定的幾個地方呼叫這裡：
 *   effects.js  reset / update(dt) / ground(g, cam) / top(g)、zone(g, z, …)（Net.zones 的 kind 5 ~ 7）、zoneFx(z, nowS)、bolt(g, b)／boltTrail(b)
 *   render.js   sky(g, cam, w, h)（天色變暗：畫在人的下面）、under / over（角色腳下的亡魂、杖頂的魂火和火裡的人臉、髮絲間的目光）、withered(ch, lv)／witheredFrame(f, n, lv)（凋零的人褪色的圖）、
 *               corpse(g, c, now)（自己塌落的袍子、化成灰的屍體）、riseClip（食腐者從地裡爬出來）
 *   game.js     事件：muzzle / boltHit / creep / reclaim / witherHit / witherMote / riteCall / altarRise / altarFall / broodRise / broodCrumble /
 *               stormCall / doomCall / doomCut / doomFall / ashen / kingFall；spot(…)（杖頂、手現在在世界的哪裡）；ambient(e, v, t)（身邊的亡魂、走過的地面枯萎）
 *
 * 大型特效的原則：大片的東西（法陣、鐘盤、骷髏虛影、墓碑、枯黑的地面）全部畫在人的下面那一層；蓋在人身上的只有細的、半透明的東西。
 * 重複用的圖（骷髏、墓碑、祭壇、鐘盤、枯地、亡魂）第一次用到時才畫好存起來。
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {}, FX = PA.FX, TAU = Math.PI * 2;
  var pline = FX.pline, pring = FX.pring, pdisc = FX.pdisc, seen = FX.seen;
  // 灰綠（低飽和，偏灰）、骨白、近黑的墨綠：都是由亮到暗
  var G = ['#eef0e4', '#d4dccb', '#aebfae', '#869e8b', '#5f7868', '#40544a', '#28362f', '#161e1b', '#0c1110'];
  var B = ['#f1eddf', '#d8d2bd', '#b3ab97', '#7d7667', '#4d493f'];
  var INK = '#0a0f0d', INK2 = '#141c1a';

  function q() { return PA.Settings.data.quality; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function ease(k) { return k * (2 - k); }
  function mk(w, h) { return PA.Sprites.mk(w, h); }
  function ctxOf(c) { return PA.Sprites.ctxOf(c); }
  function hx(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function hash(x, y) { var h = (x * 374761393 + y * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function px(g, x, y, w, h) { g.fillRect(Math.round(x), Math.round(y), w || 1, h || 1); }

  // ================================================================ 重複用的圖
  var cache = {};
  var jobs = [], jobT = 0, warmed = false;            // 排隊先算好的大圖
  function once(key, fn) { return cache[key] || (cache[key] = fn()); }
  function rows(list, pal) {
    var w = 0; list.forEach(function (r) { w = Math.max(w, r.length); });
    var c = mk(w, list.length), g = ctxOf(c);
    list.forEach(function (r, y) { for (var x = 0; x < r.length; x++) if (pal[r[x]]) { g.fillStyle = pal[r[x]]; g.fillRect(x, y, 1, 1); } });
    return c;
  }
  // 很小的骷髏頭：big = 7×8，不然 5×5。tone 0 亮（骨白）、1 灰綠、2 暗灰綠
  var TINY = ['.xxx.', 'xxxxx', 'xkxkx', 'xxxxx', '.xkx.'], TINY2 = ['..xxx..', '.xxxxx.', 'xxxxxxx', 'xkkxkkx', 'xkkxkkx', '.xxkxx.', '.xxxxx.', '.x.x.x.'];
  function tiny(tone, big) {
    return once('t' + tone + (big ? 'b' : ''), function () { return rows(big ? TINY2 : TINY, { x: [B[1], G[2], G[4]][tone], k: tone === 2 ? INK : INK2 }); });
  }
  // 亡魂的輪廓：空洞的眼窩、張開哀嚎的嘴、垂著的兩隻手，身體往下越拖越細（半透明；f 0 / 1 = 尾巴往兩邊擺）
  function wraith(f) {
    return once('w' + f, function () {
      var r = ['.....aaa.....', '....abbba....', '...abbbbba...', '...abbbbba...', '...akkbkka...', '...akkbkka...', '...abbkbba...', '....abbba....', '....akkka....', '....akkka....', '..aaabkbaaa..', '.abbbbbbbbba.',
        'abbabbbbbabba', 'ab.abbbbba.ba', 'a..abbbbba..a', 'a..abbbba...a', '...abbba.....', '....abba.....', '....abba.....', '.....aba.....', '......aa.....', '.......a.....'];
      if (f) r = r.map(function (s) { while (s.length < 13) s += '.'; return s.split('').reverse().join(''); });
      return rows(r, { a: 'rgba(174,191,174,0.62)', b: 'rgba(134,158,139,0.42)', k: 'rgba(10,15,13,0.85)' });
    });
  }
  // 一團霧：s 0 ~ 3（半徑 4、7、10、14），tone 0 亮 1 中 2 暗。邊緣是碎的
  function puff(s, tone) {
    return once('p' + s + tone, function () {
      var R = [4, 7, 10, 14][s], n = R * 2 + 1, c = mk(n, n), g = ctxOf(c), x, y, col = [G[2], G[3], G[5]][tone];
      g.fillStyle = col;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        var d = Math.hypot(x - R, y - R) / R, v = d + (hash(x + s * 31, y + tone * 17) - 0.5) * 0.35 + (hash((x >> 1) + s, y >> 1) - 0.5) * 0.4;
        if (v > 0.95) continue;
        g.globalAlpha = v < 0.45 ? 0.5 : (v < 0.7 ? 0.34 : 0.18); g.fillRect(x, y, 1, 1);
      }
      return c;
    });
  }
  /*
   * 骷髏頭（正面），寬 w 個像素：一格一格算出頭骨的弧面、眼窩、鼻孔、牙齒，打光、分成幾階。open = 下顎張開多少（0 ~ 0.3）。
   * mist = true：霧做的（灰綠、半透明，命中時炸開的那一種），不然是有骨頭質感的虛影
   */
  function skull(w, open, mist) {
    return once('s' + w + ':' + open + (mist ? 'm' : ''), function () {
      var h = Math.round(w * 1.24), c = mk(w, h), g = ctxOf(c), img = g.createImageData(w, h), d = img.data, x, y;
      var pal = (mist ? [INK2, G[5], G[4], G[3], G[2], G[1]] : [INK, G[6], G[5], G[4], G[3], G[2], B[1]]).map(hx), jt = 0.76 + open;
      function lerp(a, b, k) { return a + (b - a) * k; }
      function half(v) {                               // 臉的半寬（顴骨 → 上顎；下顎另外）
        if (v < 0.05) return 0; if (v < 0.42) return lerp(0.86, 0.72, (v - 0.05) / 0.37); if (v < 0.56) return lerp(0.72, 0.5, (v - 0.42) / 0.14); if (v < 0.76) return lerp(0.5, 0.44, (v - 0.56) / 0.2);
        return 0;
      }
      function jaw(v) { return v >= jt && v < jt + 0.36 ? lerp(0.5, 0.3, (v - jt) / 0.36) : 0; }
      function z(u, v) {
        var cr = u * u / 0.9 + (v + 0.3) * (v + 0.3) / 0.68, a = cr < 1 ? Math.sqrt(1 - cr) : 0, hw = half(v), b = hw && Math.abs(u) < hw ? 0.75 * Math.sqrt(1 - u * u / (hw * hw)) : 0, jw = jaw(v), j = jw && Math.abs(u) < jw ? 0.62 * Math.sqrt(1 - u * u / (jw * jw)) : 0;
        return Math.max(a, b, j);
      }
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var u = (x + 0.5) / w * 2 - 1, v = (y + 0.5) / h * 2.56 - 1.12, au = Math.abs(u), zz = z(u, v), rami = au > 0.46 && au < 0.6 && v > 0.4 && v < jt + 0.16, i = (y * w + x) * 4;
        if (zz <= 0.02 && !rami) { if (open > 0.06 && v > 0.74 && v < jt + 0.04 && au < 0.47) { d[i] = 10; d[i + 1] = 15; d[i + 2] = 13; d[i + 3] = mist ? 170 : 255; } continue; }      // 張開的嘴裡是黑的
        var e = 0.02, nx = z(u - e, v) - z(u + e, v), ny = z(u, v - e) - z(u, v + e), nl = Math.sqrt(nx * nx + ny * ny + 0.0064), s = rami ? 0.25 : clamp01(0.42 + (-0.5 * nx - 0.72 * ny) / nl * 0.45 + 0.18 * zz);
        var ey = v + 0.02 - 0.18 * (au - 0.4), e1 = (au - 0.4) * (au - 0.4) / 0.066 + ey * ey / 0.058;
        if (e1 < 1) s = -1; else if (e1 < 1.5) s *= ey < 0 ? 0.55 : 0.8;                                      // 眼窩、眉骨的陰影
        if (v > 0.2 && v < 0.5 && au < Math.min(0.15, (v - 0.16) * 0.55)) s = au < 0.03 && v > 0.36 ? 0.3 : -1;  // 鼻孔
        if (v > 0.57 && v < 0.76) { if (Math.abs(((u + 2) % 0.13) - 0.065) > 0.052) s = 0; else s = Math.min(1, s + 0.15); }     // 上排牙
        if (jaw(v) && v < jt + 0.15 && au < 0.42) { if (Math.abs(((u + 2.06) % 0.13) - 0.065) > 0.052) s = 0; else s = Math.min(1, s + 0.1); }   // 下排牙
        if (v > 0.46 && v < 0.72 && au > 0.44 && !rami) s *= 0.6;                                              // 凹下去的臉頰
        if (!mist && w > 40 && v < -0.2) {                                                                     // 頭骨上的裂痕：從頭頂往眼窩裂下去，中間分一岔
          var tri = function (q) { q = q - Math.floor(q); return Math.abs(q * 2 - 1); }, ck = 0.3 + 0.1 * tri(v * 4.3) + 0.05 * tri(v * 11 + 0.3) - 0.12 * v, cb = -0.72 + 0.42 * (u - 0.35) + 0.05 * tri(u * 9);
          if (Math.abs(u - ck) < 1.7 / w || (u > 0.36 && u < 0.66 && Math.abs(v - cb) < 1.7 / h)) s = 0.02; else if (Math.abs(u - ck - 2.4 / w) < 1 / w) s = Math.min(1, s + 0.18);
        }
        var k = s < 0 ? 0 : Math.max(1, Math.min(pal.length - 1, Math.floor(1 + s * (pal.length - 1) + (((x + y) & 1) ? 0.22 : -0.22)))), p = pal[k];
        d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = mist ? (k === 0 ? 225 : 190) : 255;
      }
      g.putImageData(img, 0, 0);
      return c;
    });
  }
  // 墓碑：v 0 圓頂、1 十字、2 斷掉的、3 尖頂、4 矮的石板、5 高的方尖碑
  function tomb(v) {
    return once('m' + v, function () {
      var W = [11, 11, 11, 10, 12, 11][v], H = [16, 17, 12, 17, 11, 27][v], c = mk(W + 2, H + 3), g = ctxOf(c), x, y, cx = (W - 1) / 2;
      function inside(x, y) {
        if (x < 0 || y < 0 || x >= W || y >= H) return false;
        if (y >= H - 2) return true;                                                                            // 底座
        if (x < 1 || x > W - 2) return v === 1 && y > 3 && y < 8;
        if (v === 0) return y > 4 || Math.hypot(x - cx, y - 4.5) <= cx - 0.6;
        if (v === 1) return Math.abs(x - cx) <= 1.6 || (y > 3 && y < 8);
        if (v === 2) return y > 2 + 4 * hash(x, 3) + (x > cx ? 2 : 0);
        if (v === 3) return y > Math.abs(x - cx) * 1.3;
        if (v === 5) return Math.abs(x - cx) <= 1.2 + Math.min(3, y * 0.16) + (y > 5 && y < 8 ? 1 : 0);
        return y > 0 || (x > 1 && x < W - 3);
      }
      for (y = -1; y <= H; y++) for (x = -1; x <= W; x++) {
        var me = inside(x, y);
        if (!me) { if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1)) { g.fillStyle = INK; g.fillRect(x + 1, y + 1, 1, 1); } continue; }
        var l = inside(x - 1, y) && inside(x, y - 1) ? 0 : 1, dk = inside(x + 1, y) ? 0 : 1, n = hash(x + v * 9, y * 3 + v);
        g.fillStyle = l ? G[2] : (dk ? G[6] : (x < cx - 0.5 ? G[4] : G[5]));
        if (!l && !dk && n > 0.86) g.fillStyle = G[6];
        if (!l && n < 0.07) g.fillStyle = G[3];
        g.fillRect(x + 1, y + 1, 1, 1);
      }
      g.fillStyle = INK2;                                                                                       // 刻的字、裂縫
      if (v === 0 || v === 3) { g.fillRect(cx - 1, 7, 4, 1); g.fillRect(cx, 9, 3, 1); g.fillRect(cx - 1, 11, 4, 1); }
      if (v === 4) { g.fillRect(4, 4, 6, 1); g.fillRect(5, 6, 4, 1); }
      if (v === 5) { g.fillRect(cx + 1, 10, 1, 3); g.fillRect(cx, 11, 3, 1); g.fillRect(cx + 1, 15, 1, 6); }
      if (v === 0 || v === 4) { g.fillRect(W - 3, 5, 1, 2); g.fillRect(W - 4, 7, 1, 2); }
      return c;
    });
  }
  // 一根骨頭（兩頭各有兩個小圓節）
  function bone(g, x0, y0, x1, y1, c0, c1) {
    g.fillStyle = INK; pline(g, x0, y0 + 1, x1, y1 + 1);
    g.fillStyle = c0 || B[1]; pline(g, x0, y0, x1, y1);
    g.fillStyle = c1 || B[0]; px(g, x0, y0 - 1); px(g, x0 - 1, y0); px(g, x1, y1 - 1); px(g, x1 + 1, y1);
  }
  /*
   * 祭壇：骸骨堆成的小丘，後面立著墓碑和方尖碑，兩側兩排肋骨往上彎起來，正中間一顆大骷髏（魂火從它頭頂和眼窩竄出來）。
   * 圖的寬高 ALT_W × ALT_H，(ALT_X, ALT_Y) = 祭壇的中心點落在圖的哪裡
   */
  var ALT_W = 78, ALT_H = 62, ALT_X = 39, ALT_Y = 46;
  function altar() {
    return once('altar', function () {
      var c = mk(ALT_W, ALT_H), g = ctxOf(c), i, j, a, r = PA.Sprites.rng(4711), im;
      function put(im, x, y) { g.drawImage(im, Math.round(x - im.width / 2), Math.round(y - im.height)); }
      function rib(x, y, s, h, w) {                    // 一根肋骨：從土裡往上、往內彎
        var k, qx, qy, lx = x, ly = y;
        for (k = 1; k <= 12; k++) { var t = k / 12; qx = x + s * (Math.sin(t * 2.5) * w - t * w * 0.35); qy = y - h * Math.sin(t * 1.62); g.fillStyle = INK; pline(g, lx + s, ly, qx + s, qy); pline(g, lx - s, ly + 1, qx - s, qy + 1); lx = qx; ly = qy; }
        lx = x; ly = y;
        for (k = 1; k <= 12; k++) { t = k / 12; qx = x + s * (Math.sin(t * 2.5) * w - t * w * 0.35); qy = y - h * Math.sin(t * 1.62); g.fillStyle = k < 4 ? B[3] : (k < 9 ? B[1] : B[0]); pline(g, lx, ly, qx, qy); lx = qx; ly = qy; }
      }
      // 底下的土丘
      for (i = 0; i < 17; i++) { var hw = Math.round(36 * Math.sqrt(1 - Math.pow((i - 8) / 9, 2))); g.fillStyle = i < 5 ? G[6] : (i < 11 ? G[7] : INK); g.fillRect(ALT_X - hw, 40 + i, hw * 2 + 1, 1); }
      for (i = 0; i < 90; i++) { a = r() * TAU; var d = Math.sqrt(r()); g.fillStyle = [G[5], G[7], B[4], INK][(r() * 4) | 0]; g.fillRect(Math.round(ALT_X + Math.cos(a) * d * 34), Math.round(48 + Math.sin(a) * d * 8), 1 + (r() * 2 | 0), 1); }
      put(tomb(5), ALT_X - 1, 42); put(tomb(3), ALT_X - 15, 43); put(tomb(1), ALT_X + 14, 43); put(tomb(2), ALT_X - 26, 47); put(tomb(0), ALT_X + 26, 48);
      for (i = 0; i < 3; i++) { rib(ALT_X - 11 - i * 7, 47 + i, -1, 25 - i * 5, 8); rib(ALT_X + 11 + i * 7, 47 + i, 1, 25 - i * 5, 8); }
      // 骨頭堆：由後往前一排一排疊
      for (j = 0; j < 4; j++) {
        for (i = 0; i < 7; i++) { var bx = ALT_X + (r() - 0.5) * (46 + j * 5), by = 44 + j * 3 + r() * 2; a = (r() - 0.5) * 1.6; bone(g, bx - Math.cos(a) * 4, by - Math.sin(a) * 3, bx + Math.cos(a) * 4, by + Math.sin(a) * 3, B[1 + (j < 2 ? 1 : 0)], B[j < 2 ? 1 : 0]); }
        for (i = 0; i < 3 + j; i++) { var sx = ALT_X + (i - (2 + j) / 2) * (15 - j) + (r() - 0.5) * 5, sy = 48 + j * 2.6 + r() * 2; im = tiny(j < 2 ? 1 : 0, true); g.fillStyle = INK; g.fillRect(Math.round(sx) - 4, Math.round(sy) - 7, 9, 8); g.drawImage(im, Math.round(sx) - 3, Math.round(sy) - 7); }
      }
      im = skull(21, 0.12, false); put(im, ALT_X, 53);
      return c;
    });
  }
  // 枯掉的一片地：發黑的土、裂紋、灰燼、骨屑，邊緣碎碎的。R 半徑、seed、den 裂紋與碎屑的密度
  function blightTex(R, seed, den) {
    return once('b' + R + ':' + seed, function () {
      var n = R * 2 + 3, c = mk(n, n), g = ctxOf(c), r = PA.Sprites.rng(seed * 977 + R), x, y, i, a, d;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        d = Math.hypot(x - R - 1, y - R - 1) / R;
        var v = d + (hash(x >> 2, (y >> 2) + seed) - 0.5) * 0.3 + (hash(x, y + seed * 7) - 0.5) * 0.18;
        if (v > 0.96) continue;
        var m = hash((x >> 1) + seed * 3, y >> 1) * 0.6 + hash(x >> 3, (y >> 3) + seed) * 0.4;
        g.globalAlpha = v > 0.8 ? 0.3 : (m > 0.62 ? 0.42 : 0.6); g.fillStyle = m > 0.5 ? G[7] : INK; g.fillRect(x, y, 1, 1);
      }
      var nc = Math.round(den * R * 0.35);
      for (i = 0; i < nc; i++) {                       // 裂紋：隨便走幾步，旁邊一點亮邊
        a = r() * TAU; d = Math.sqrt(r()) * R * 0.75; var cx = R + 1 + Math.cos(a) * d, cy = R + 1 + Math.sin(a) * d, st = 2 + (r() * 4 | 0); a = r() * TAU;
        while (st--) { var nx = cx + Math.cos(a) * 5, ny = cy + Math.sin(a) * 5; if (Math.hypot(nx - R - 1, ny - R - 1) > R * 0.92) break; g.globalAlpha = 0.35; g.fillStyle = G[4]; pline(g, cx, cy + 1, nx, ny + 1); g.globalAlpha = 0.95; g.fillStyle = INK; pline(g, cx, cy, nx, ny); cx = nx; cy = ny; a += (r() - 0.5) * 1.7; }
      }
      for (i = 0; i < den * R * R * 0.018; i++) {      // 灰燼、枯草、骨屑
        a = r() * TAU; d = Math.sqrt(r()) * R * 0.93; x = Math.round(R + 1 + Math.cos(a) * d); y = Math.round(R + 1 + Math.sin(a) * d); var kd = r();
        g.globalAlpha = 0.85;
        if (kd < 0.6) { g.fillStyle = kd < 0.25 ? G[3] : G[5]; g.fillRect(x, y, 1 + (r() * 2 | 0), 1); }
        else if (kd < 0.86) { g.fillStyle = G[5]; g.fillRect(x, y - 1, 1, 2); g.fillStyle = G[4]; g.fillRect(x + (r() < 0.5 ? 1 : -1), y - 2, 1, 1); }
        else { g.fillStyle = B[2]; g.fillRect(x, y, 2, 1); g.fillStyle = B[1]; g.fillRect(x + (r() * 2 | 0), y, 1, 1); }
      }
      return c;
    });
  }
  // 風暴的霧臂（半徑 R）：從外往裡捲的幾條灰綠色的霧，中間一個空的眼。seed 0 粗的、1 細而亮的；整張轉著畫
  function swirl(R, seed) {
    return once('v' + R + ':' + seed, function () {
      var n = R * 2 + 1, c = mk(n, n), g = ctxOf(c), x, y, arms = seed ? 5 : 3, pal = seed ? [G[4], G[3], G[2], G[1]] : [G[6], G[5], G[4], G[3]];
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        var dx = x - R, dy = y - R, d = Math.sqrt(dx * dx + dy * dy) / R; if (d > 0.99 || d < 0.07) continue;
        var v = Math.sin(arms * Math.atan2(dy, dx) + (seed ? 9 : 6.5) * Math.log(d + 0.05)) + (hash((x >> 2) + seed * 9, y >> 2) - 0.5) * 0.7 + (hash(x, y + seed) - 0.5) * 0.6, lim = seed ? 0.86 : 0.28;
        if (v < lim) continue;
        var k = Math.min(3, Math.floor((v - lim) / (1.45 - lim) * 4)), f = Math.min(1, (d - 0.07) / 0.14) * Math.min(1, (1 - d) / 0.12);
        g.globalAlpha = (0.3 + 0.15 * k) * f; g.fillStyle = pal[k]; g.fillRect(x, y, 1, 1);
      }
      return c;
    });
  }
  /*
   * 即死年的鐘盤（半徑 R）：外圈一圈刻度（十二根是骨頭）、羅馬數字、最上面 XII 的位置是一顆骷髏，內圈一圈荊棘和齒輪。指針另外畫
   */
  var NUM = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI' };
  function clockFace(R) {
    return once('c' + R, function () {
      var n = R * 2 + 13, c = mk(n, n), g = ctxOf(c), o = R + 6, i, a, k;
      function at(a, r) { return [o + Math.cos(a) * r, o + Math.sin(a) * r]; }
      function seg(a, r0, r1, da) { var p = at(a, r0), p2 = at(a + (da || 0), r1); pline(g, p[0], p[1], p2[0], p2[1]); }
      g.fillStyle = G[5]; pring(g, o, o, R - 6); pring(g, o, o, Math.round(R * 0.68)); g.fillStyle = G[4]; pring(g, o, o, Math.round(R * 0.66)); pring(g, o, o, Math.round(R * 0.36));
      for (i = 0; i < 60; i++) { if (i % 5 === 0) continue; g.fillStyle = G[4]; seg(-Math.PI / 2 + i * TAU / 60, R - 5, R - 2); }
      for (i = 0; i < 12; i++) {                       // 十二根骨頭刻度
        a = -Math.PI / 2 + i * TAU / 12; var p0 = at(a, R - 14), p1 = at(a, R - 3);
        g.fillStyle = INK; pline(g, p0[0] + 1, p0[1] + 1, p1[0] + 1, p1[1] + 1); g.fillStyle = B[1]; pline(g, p0[0], p0[1], p1[0], p1[1]);
        g.fillStyle = B[2]; k = a + Math.PI / 2; for (var e = -1; e <= 1; e += 2) { px(g, p0[0] + Math.cos(k) * e, p0[1] + Math.sin(k) * e); px(g, p1[0] + Math.cos(k) * e, p1[1] + Math.sin(k) * e); }
      }
      for (i = 1; i < 12; i++) {                       // 羅馬數字（7 個像素高）
        a = -Math.PI / 2 + i * TAU / 12; var s = NUM[i], w = 0, j, p = at(a, R * 0.78), x, y; for (j = 0; j < s.length; j++) w += s[j] === 'I' ? 2 : 6; w--;
        x = Math.round(p[0] - w / 2); y = Math.round(p[1]) - 3;
        for (j = 0; j < s.length; j++) for (k = 0; k < 2; k++) {
          var z = 1 - k; g.fillStyle = k ? B[1] : INK;
          if (s[j] === 'I') g.fillRect(x + z, y + z, 1, 7);
          else if (s[j] === 'V') { pline(g, x + z, y + z, x + 2 + z, y + 6 + z); pline(g, x + 4 + z, y + z, x + 2 + z, y + 6 + z); }
          else { pline(g, x + z, y + z, x + 4 + z, y + 6 + z); pline(g, x + 4 + z, y + z, x + z, y + 6 + z); }
          if (k) x += s[j] === 'I' ? 2 : 6;
        }
      }
      var sk = skull(17, 0.04, false); p = at(-Math.PI / 2, R * 0.79); g.drawImage(sk, Math.round(p[0] - 8), Math.round(p[1] - 11));
      for (i = 0; i < 36; i++) {                       // 內圈的荊棘
        a = i * TAU / 36; g.fillStyle = i % 3 ? G[5] : G[4]; seg(a, R * 0.66, R * (i % 3 ? 0.6 : 0.55), 0.05);
      }
      for (i = 0; i < 7; i++) { a = -Math.PI / 2 + i * TAU / 7; var A = at(a, R * 0.36), Z = at(a + 3 * TAU / 7, R * 0.36); g.fillStyle = G[5]; pline(g, A[0], A[1], Z[0], Z[1]); }
      return c;
    });
  }

  // ---------------------------------------------------------------- 化成灰：把一張圖照雜訊一塊一塊挖掉（k 0 = 完整、1 = 全沒了）
  var MASK = 212, masks = null, scr = null, scg = null;
  function makeMasks() {
    var i, x, y, mg = [], ds = [], n = 10; if (masks) return;
    masks = [];
    for (i = 0; i < n; i++) { masks.push(mk(MASK, MASK)); mg.push(ctxOf(masks[i])); ds.push(mg[i].createImageData(MASK, MASK)); }
    for (y = 0; y < MASK; y++) for (x = 0; x < MASK; x++) {
      var v = hash(x, y) * 0.35 + hash(x >> 1, y >> 1) * 0.3 + hash(x >> 2, (y >> 2) + 9) * 0.35, p = (y * MASK + x) * 4 + 3;
      for (i = 0; i < n; i++) if (v > 0.12 + i * 0.078) ds[i].data[p] = 255;
    }
    for (i = 0; i < n; i++) mg[i].putImageData(ds[i], 0, 0);
    scr = mk(MASK, MASK); scg = ctxOf(scr);
  }
  function dissolve(g, img, sx, sy, w, h, dx, dy, k, tint) {
    if (k <= 0 && !tint) { g.drawImage(img, sx, sy, w, h, dx, dy, w, h); return; }
    if (k >= 1) return;
    if (!masks) makeMasks();
    w = Math.min(w, MASK); h = Math.min(h, MASK);
    scg.globalCompositeOperation = 'source-over'; scg.globalAlpha = 1; scg.clearRect(0, 0, w, h); scg.drawImage(img, sx, sy, w, h, 0, 0, w, h);
    if (tint) { scg.globalCompositeOperation = 'source-atop'; scg.globalAlpha = tint[1]; scg.fillStyle = tint[0]; scg.fillRect(0, 0, w, h); scg.globalAlpha = 1; }
    if (k > 0) { scg.globalCompositeOperation = 'destination-in'; scg.drawImage(masks[Math.min(9, Math.floor(k * 10))], 0, 0, w, h, 0, 0, w, h); }
    scg.globalCompositeOperation = 'source-over';
    g.drawImage(scr, 0, 0, w, h, dx, dy, w, h);
  }

  // ================================================================ 活著的東西
  var PMAX = [140, 320, 560], parts = [], pN = 0, pOver = 0;
  var souls = [], wraiths = [], marks = [], skulls = [], creeps = [], husks = [], circles = [], tombs = [], phantoms = [], pillars = [];
  var skyK = 0, skyWant = 0, hands = {}, scars = {};
  // 小東西：k 0 灰燼（飄著往下掉）、1 骨片（翻滾、落地）、2 魂火的火星（往上飄）、3 霧（s = 大小）
  function pt(k, x, y, vx, vy, life, c, s) {
    var cap = PMAX[q()], p;
    if (pN < cap) { p = parts[pN] || (parts[pN] = {}); pN++; } else { pOver = (pOver + 1) % cap; p = parts[pOver]; }
    p.k = k; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.c = c; p.s = s || 0; p.ph = Math.random() * TAU;
    return p;
  }
  function ash(x, y, spx, spy, n, up) { if (!seen(x, y)) return; for (var i = 0; i < n; i++) pt(0, x + rnd(-spx, spx), y + rnd(-spy, spy), rnd(-9, 9), up ? -rnd(8, 34) : rnd(-6, 8), rnd(0.6, 1.3), [G[2], G[3], G[4], G[5]][(Math.random() * 4) | 0], Math.random() < 0.3 ? 1 : 0); }
  function chips(x, y, n, sp) { if (!seen(x, y)) return; for (var i = 0; i < n; i++) { var a = rnd(0, TAU), v = rnd(sp * 0.3, sp); pt(1, x, y, Math.cos(a) * v, Math.sin(a) * v * 0.7 - rnd(10, 40), rnd(0.45, 0.8), B[(Math.random() * 3) | 0], Math.random() < 0.5 ? 1 : 0); } }
  var RS = PA.Residue;                                  // 停留與殘留（V0.31）：材質 'ash' 灰燼
  function mist(x, y, n, sp, s, tone, life) { if (!seen(x, y)) return; for (var i = 0; i < n; i++) { var a = rnd(0, TAU), v = rnd(sp * 0.3, sp); pt(3, x, y, Math.cos(a) * v, Math.sin(a) * v * 0.8, (life || 0.7) * rnd(0.7, 1.2), tone, s); } }
  /*
   * 亡魂（一顆小骷髏頭拖著一條會擺動的尾巴）。兩種走法：
   *   自由飛：o.vx / vy / ay；沿曲線飛向一點：o.to = [x, y] 或 o.id（跟著那個人）、o.cx / cy 曲線的彎點
   * s 0 只有一點光、1 小骷髏、2 大一點的骷髏
   */
  function soul(o) {
    if (souls.length >= [26, 54, 90][q()]) return;
    o.age = -(o.delay || 0); o.ph = Math.random() * TAU; o.len = o.len || 12; o.s = o.s === undefined ? 1 : o.s; o.al = o.al || 0.9; o.x0 = o.x; o.y0 = o.y; souls.push(o);
  }
  // 畫一條尾巴 + 頭：(x, y) 頭的位置、(ux, uy) 前進的方向
  function drawSoul(g, x, y, ux, uy, len, s, al, t, ph, tone) {
    var i, n = len | 0, w, a = g.globalAlpha;
    for (i = n; i > 0; i--) {
      if (i > n * 0.6 && (i & 1)) continue;            // 尾端斷斷續續
      w = Math.sin(ph + i * 0.55 - t * 13) * 2.1 * i / n;
      g.globalAlpha = a * al * (1 - i / (n + 1)) * 0.9; g.fillStyle = i < n * 0.3 ? G[2] : (i < n * 0.65 ? G[3] : G[4]);
      px(g, x - ux * i - uy * w - (i < n * 0.4 ? 1 : 0), y - uy * i + ux * w, i < n * 0.4 ? 2 : 1, 1);
    }
    g.globalAlpha = a * al;
    if (!s) { g.fillStyle = G[1]; px(g, x - 1, y - 1, 2, 2); }
    else { var im = tiny(tone || 0, s > 1); g.drawImage(im, Math.round(x) - (im.width >> 1), Math.round(y) - (im.height >> 1)); }
    g.globalAlpha = a;
  }
  function bez(o, k) { var e = 1 - k; return [e * e * o.x0 + 2 * e * k * o.cx + k * k * o.x1, e * e * o.y0 + 2 * e * k * o.cy + k * k * o.y1]; }

  /*
   * 死亡的法陣：外圈兩道、一圈往裡長的荊棘、八顆小骷髏和刻痕、裡面一個七芒星、中心一個圈。r 半徑、rot 轉到哪
   */
  function circle(g, x, y, r, rot, col, col2, lite) {
    var i, a, a2, r2 = r * 0.7, rm = r * 0.84, n;
    if (r < 3) return;
    g.fillStyle = col; pring(g, x, y, r); if (r > 16) { g.fillStyle = col2; pring(g, x, y, r - 2); }
    g.fillStyle = col2; pring(g, x, y, r2); if (r > 30) pring(g, x, y, r2 - 2);
    n = Math.max(10, Math.round(r * 0.5));
    for (i = 0; i < n; i++) { a = rot * 0.5 + i * TAU / n; pline(g, x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2), x + Math.cos(a + 0.05) * (r - 3 - (i % 3 ? 1 : 3)), y + Math.sin(a + 0.05) * (r - 3 - (i % 3 ? 1 : 3))); }
    if (r > 22) for (i = 0; i < 8; i++) {
      a = -rot * 0.6 + i * TAU / 8; var im = tiny(r > 60 ? 1 : 2, r > 60); g.drawImage(im, Math.round(x + Math.cos(a) * rm) - (im.width >> 1), Math.round(y + Math.sin(a) * rm) - (im.height >> 1));
      if (r > 40) { g.fillStyle = col; for (n = 1; n < 4; n++) FX.glyph(g, x + Math.cos(a + n * TAU / 32) * rm, y + Math.sin(a + n * TAU / 32) * rm, i * 3 + n); }
    }
    if (!lite) { g.fillStyle = col; for (i = 0; i < 7; i++) { a = rot + i * TAU / 7; a2 = a + 3 * TAU / 7; pline(g, x + Math.cos(a) * r2, y + Math.sin(a) * r2, x + Math.cos(a2) * r2, y + Math.sin(a2) * r2); } }
    g.fillStyle = col2; pring(g, x, y, r * 0.24);
  }

  // 一團魂火：(x, y) 火的底、h 高度、w 半寬。底圓、往上收成一條擺動的火舌，核心骨白、外面灰綠；旁邊偶爾分出一小朵
  var FIRE = ['#f4f5ea', '#d3e0cd', '#a6c2a8', '#7b9a82', '#526c5b'];
  function flame(g, x, y, h, w, t, ph) {
    var j, k, hw, dx, a = g.globalAlpha, c;
    h = Math.round(h);
    for (j = 0; j < h; j++) {
      k = j / h; hw = (k < 0.3 ? w * (0.7 + k) : w * Math.pow(1 - (k - 0.3) / 0.7, 0.8)) + Math.sin(t * 15 - j * 1.1 + ph) * 0.3 * w * 0.5; dx = Math.sin(t * 8 - j * 0.5 + ph) * k * (0.7 + w * 0.35);
      hw = Math.max(0, Math.round(hw)); c = Math.round(x + dx);
      g.globalAlpha = a * (1 - 0.35 * k); g.fillStyle = k > 0.7 ? FIRE[4] : FIRE[3]; g.fillRect(c - hw, Math.round(y) - j, hw * 2 + 1, 1);
      if (hw > 0 || k < 0.75) { hw = Math.max(0, hw - 1); g.globalAlpha = a; g.fillStyle = k > 0.55 ? FIRE[2] : FIRE[1]; g.fillRect(c - hw, Math.round(y) - j, hw * 2 + 1, 1); }
      if (k < 0.42 && j > 0) { hw = Math.max(0, hw - 1); g.fillStyle = FIRE[0]; g.fillRect(c - hw, Math.round(y) - j, hw * 2 + 1, 1); }
    }
    j = (t * 1.7 + ph) % 1; if (h > 6) { g.globalAlpha = a * (1 - j) * 0.9; g.fillStyle = FIRE[2]; px(g, x + Math.sin(ph + t * 5) * w, y - h * (0.8 + j * 0.6), 1, j < 0.5 ? 2 : 1); }
    g.globalAlpha = a;
  }
  /*
   * 凋零的褪色（V0.9.5）：veinOf = 枯萎的紋路（從身體中間往外長的細枝，走幾步分一岔），一格的大小、每一格都一樣，動作換格時紋路才不會亂跳；
   * fade = 把 d（RGBA，寬 W、一格 n×n）褪成灰綠、畫上紋路。lv 1 ~ 3 越來越重
   */
  function veinOf(n, lv) {
    var vein = new Uint8Array(n * n), r = PA.Sprites.rng(97), cnt = Math.round((n > 48 ? 18 : (n > 24 ? 13 : (n > 16 ? 6 : 4))) * [0, 0.45, 0.8, 1.3][lv]), i, a, x, y, s, m;
    for (i = 0; i < cnt; i++) {
      a = r() * TAU; x = n / 2 + Math.cos(a) * n * 0.05; y = n / 2 + Math.sin(a) * n * 0.05;
      for (s = 0; s < n * 0.5; s++) { x += Math.cos(a); y += Math.sin(a); a += (r() - 0.5) * 1.1; var vx = Math.round(x), vy = Math.round(y); if (vx < 0 || vy < 0 || vx >= n || vy >= n) break; vein[vy * n + vx] = 1; if (r() < 0.22) { m = a + (r() < 0.5 ? 1.2 : -1.2); var bx = Math.round(x + Math.cos(m)), by = Math.round(y + Math.sin(m)); if (bx >= 0 && by >= 0 && bx < n && by < n) vein[by * n + bx] = 1; } }
    }
    return vein;
  }
  function fade(d, W, n, vein, lv) {
    var ds = [0, 0.6, 0.85, 1][lv], up = [0, 16, 26, 36][lv], i;
    for (i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      var l = (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15), dn = l < 22 ? 0.35 : 1, gx = l * 0.8 + up * dn, gy = l * 0.86 + (up + 5) * dn, gb = l * 0.8 + (up + 1) * dn, p = i >> 2, cx = (p % W) % n, cy = ((p / W) | 0) % n;
      d[i] = d[i] + (gx - d[i]) * ds; d[i + 1] = d[i + 1] + (gy - d[i + 1]) * ds; d[i + 2] = d[i + 2] + (gb - d[i + 2]) * ds;
      if (vein[cy * n + cx] && l > 30) { d[i] = 20 + l * 0.1; d[i + 1] = 28 + l * 0.12; d[i + 2] = 25 + l * 0.1; }
      else if (cy > 0 && vein[(cy - 1) * n + cx] && l > 30) { d[i] = Math.min(255, d[i] * 1.16); d[i + 1] = Math.min(255, d[i + 1] * 1.2); d[i + 2] = Math.min(255, d[i + 2] * 1.16); }
    }
  }
  /*
   * 杖頂的魂火裡浮現的人臉：兩個凹下去的眼窩、鼻子的影子、一張嘴。k = 浮現多少（0 ~ 1）、gape = 嘴張多大（0 ~ 1，施法時在哀嚎）。
   * (x, y) = 火的底。臉只有 7×9，跟著火一起微微晃
   */
  function face(g, x, y, k, gape, t) {
    if (k < 0.04) return;
    var a = Math.min(1, k), X = Math.round(x + Math.sin(t * 2.1) * 0.6), Y = Math.round(y) - 8 - Math.round(gape), m = Math.round(gape * 2);
    g.globalAlpha = 0.5 * a; g.fillStyle = FIRE[1]; g.fillRect(X - 2, Y - 1, 5, 7 + m); g.fillRect(X - 1, Y + 6 + m, 3, 1); g.fillRect(X - 1, Y - 2, 3, 1);       // 額頭、臉頰、下巴：比旁邊的火亮一點
    g.globalAlpha = 0.85 * a; g.fillStyle = G[6];
    g.fillRect(X - 2, Y + 1, 2, 2); g.fillRect(X + 1, Y + 1, 2, 2);                          // 眼窩
    g.globalAlpha = 0.45 * a; g.fillRect(X, Y + 3, 1, 1); g.fillRect(X - 3, Y + 3, 1, 2); g.fillRect(X + 3, Y + 3, 1, 2);      // 鼻子、凹下去的臉頰
    g.globalAlpha = 0.85 * a; g.fillRect(X - (m ? 1 : 0), Y + 5, m ? 3 : 2, 1 + m);          // 嘴
  }
  // 柔和的光暈：一格一格交錯的點，越外面越稀
  // （一個半徑、一種顏色只畫一次、存成小圖；每一幀一點一點畫要好幾百筆）
  function halo(g, x, y, r) {
    r = Math.round(r); var col = g.fillStyle, im = once('halo' + r + col, function () {
      var c = mk(r * 2 + 1, r * 2 + 1), h = ctxOf(c), i, j, d; h.fillStyle = col;
      for (j = -r; j <= r; j++) for (i = -r; i <= r; i++) { d = Math.hypot(i, j) / r; if (d <= 1 && ((i + j) & 1) === 0 && (d < 0.7 || (i & 1))) h.fillRect(r + i, r + j, 1, 1); }
      return c;
    });
    g.drawImage(im, Math.round(x) - r, Math.round(y) - r);
  }

  // ================================================================ 對外的介面
  var R = PA.Requiem = {
    G: G, B: B, posOf: null,                          // posOf(id)：game.js 給的（亡魂追著人飛用）
    tomb: tomb, skull: skull, altar: altar, wraith: wraith, clockFace: clockFace, blightTex: blightTex, flame: flame,

    reset: function () { pN = 0; souls.length = wraiths.length = marks.length = skulls.length = creeps.length = husks.length = circles.length = tombs.length = phantoms.length = pillars.length = 0; skyK = skyWant = 0; hands = {}; scars = {}; },

    update: function (dt) {
      var i, w, o, p;
      skyK += (skyWant - skyK) * Math.min(1, dt * (skyWant > skyK ? 3 : 1.6)); if (skyK < 0.004) skyK = 0; skyWant = 0;
      if (jobs.length && ++jobT % 5 === 0) jobs.shift()();      // 先算好的大圖（見 warm）
      if (dt <= 0) return;
      for (i = pN - 1; i >= 0; i--) {
        p = parts[i]; p.age += dt;
        if (p.age >= p.life) { pN--; parts[i] = parts[pN]; parts[pN] = p; continue; }
        var f = Math.exp(-(p.k === 1 ? 1.2 : 2.4) * dt); p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= f; p.vy *= f;
        if (p.k === 0) { p.vy += 16 * dt; p.x += Math.sin(p.ph + p.age * 7) * 9 * dt; } else if (p.k === 1) p.vy += 120 * dt; else if (p.k === 2) p.vy -= 40 * dt; else p.vy -= 5 * dt;
      }
      [wraiths, marks, skulls, creeps, husks, circles, tombs, phantoms, pillars].forEach(function (arr) { for (w = 0, i = 0; i < arr.length; i++) { o = arr[i]; o.age += dt; if (o.age < o.dur) arr[w++] = o; } arr.length = w; });
      for (i = 0; i < wraiths.length; i++) { o = wraiths[i]; o.x += o.vx * dt; o.y += o.vy * dt; }
      for (w = 0, i = 0; i < souls.length; i++) {
        o = souls[i]; o.age += dt; if (o.age >= o.dur) { if (o.end) o.end(o); continue; } souls[w++] = o;
        if (o.age < 0) continue;
        if (o.cx !== undefined) { if (o.id && R.posOf) { var ps = R.posOf(o.id); if (ps) { o.x1 = ps.x; o.y1 = ps.y - 2; } } }
        else { o.vx *= Math.exp(-(o.drag || 0) * dt); o.vy += (o.ay || 0) * dt; o.x += o.vx * dt; o.y += o.vy * dt; }
      }
      souls.length = w;
      for (i = 0; i < creeps.length; i++) {            // 蔓延的霧：前緣一路留下霧氣，到了那個人身上再長出一張臉
        o = creeps[i]; if (o.age < 0) continue;
        var k = Math.min(1, o.age / o.run); if (!o.hit && k >= 1) { o.hit = true; R.boltHit(o.x1, o.y1, 0.75); }
        if (k < 1 && Math.random() < 0.7) { var c = R._creepAt(o, k); mist(c[0], c[1], 1, 8, 0, (Math.random() * 2) | 0, 0.5); }
      }
      for (i = 0; i < tombs.length; i++) { o = tombs[i]; if (!o.up && o.age >= 0) { o.up = true; ash(o.x, o.y, 5, 1, 3, true); } if (!o.down && o.age > o.dur - 0.5) { o.down = true; ash(o.x, o.y - 5, 5, 5, 4); chips(o.x, o.y - 4, 1, 30); } }
    },
    _creepAt: function (o, k) { var dx = o.x1 - o.x0, dy = o.y1 - o.y0, L = Math.hypot(dx, dy) || 1, s = Math.sin(k * Math.PI) * Math.sin(k * 9 + o.ph) * 7; return [o.x0 + dx * k - dy / L * s, o.y0 + dy * k + dx / L * s]; },

    // ---------------------------------------------------------------- 畫：人的下面那一層
    ground: function (g, cam) {
      var i, o, k, a, im;
      for (i = 0; i < marks.length; i++) {             // 枯萎的地面（走過的路、風暴過後）
        o = marks[i]; if (!seen(o.x, o.y) && o.R < 40) continue; k = 1 - o.age / o.dur; im = blightTex(o.R, o.seed, 1);
        g.globalAlpha = (o.al || 0.75) * Math.min(1, o.age / 0.15 + (o.now ? 1 : 0.2)); a = Math.min(1.5, o.dur * 0.45); 
        if (o.R < 40) { g.globalAlpha *= Math.min(1, k / 0.6); g.drawImage(im, Math.round(o.x) - o.R - 1, Math.round(o.y) - o.R - 1); }      // 走過的腳印：小、很多
        else dissolve(g, im, 0, 0, im.width, im.height, Math.round(o.x) - o.R - 1, Math.round(o.y) - o.R - 1, clamp01(1 - k * o.dur / a));      // V0.31：最後一塊一塊剝掉，不是整張變淡
      }
      for (i = 0; i < circles.length; i++) {           // 一次性的法陣
        o = circles[i]; k = o.age / o.dur; g.globalAlpha = 0.85 * Math.min(1, (1 - k) / 0.5); circle(g, o.x, o.y, o.r * (o.shrink ? 1 - 0.8 * ease(k) : Math.min(1, 0.4 + o.age / 0.16 * 0.6)), o.age * o.spin, o.c, o.c2, q() === 0);
      }
      for (i = 0; i < husks.length; i++) {             // 崩解成灰的屍體
        o = husks[i]; k = o.age / o.dur; g.globalAlpha = 1;
        g.save(); g.translate(Math.round(o.x), Math.round(o.y - k * 3)); if (o.ang) g.rotate(o.ang); dissolve(g, o.img, o.sx || 0, 0, o.w, o.h, -(o.w >> 1), -(o.h >> 1), k, [G[4], Math.min(0.85, k * 4)]); g.restore();
      }
      for (i = 0; i < phantoms.length; i++) drawPhantom(g, phantoms[i], false);
      for (i = 0; i < tombs.length; i++) {             // 升起來的墓碑
        o = tombs[i]; if (o.age < 0) continue; im = tomb(o.v); var up = o.age < 0.16 ? o.age / 0.16 : (o.age > o.dur - 0.5 ? (o.dur - o.age) / 0.5 : 1), h = Math.round(im.height * up); if (h < 1) continue;
        g.globalAlpha = 0.5; g.fillStyle = INK; g.fillRect(Math.round(o.x) - 7, Math.round(o.y) - 1, 15, 3); g.globalAlpha = 1;
        g.drawImage(im, 0, 0, im.width, h, Math.round(o.x - im.width / 2) + (o.age < 0.16 ? (Math.random() * 2 | 0) : 0), Math.round(o.y) - h, im.width, h);
      }
      for (i = 0; i < wraiths.length; i++) {           // 浮現又消散的亡魂
        o = wraiths[i]; if (!seen(o.x, o.y)) continue; k = o.age / o.dur; g.globalAlpha = Math.sin(k * Math.PI) * o.al; im = wraith(Math.floor(o.age * 5 + o.f) & 1);
        g.drawImage(im, Math.round(o.x - 6 + Math.sin(o.age * 4 + o.f) * 1.2), Math.round(o.y - 11));
      }
      g.globalAlpha = 1;
    },
    // 天色變暗（即死年）：整個畫面蓋一層墨綠，畫在人的下面——人反而更清楚
    sky: function (g, cam, w, h) { if (skyK <= 0) return; g.globalAlpha = Math.min(0.55, skyK); g.fillStyle = '#060b0a'; g.fillRect(Math.floor(cam.x) - 2, Math.floor(cam.y) - 2, w + 4, h + 4); g.globalAlpha = 1; },

    // ---------------------------------------------------------------- 畫：蓋在人身上的那一層（細的、半透明的）
    top: function (g) {
      var i, o, p, k, im, t = FX.time;
      for (i = 0; i < pillars.length; i++) {           // 衝上天的光柱：很窄、很淡
        o = pillars[i]; k = o.age / o.dur; var pw = o.w * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85), ph = o.h * Math.min(1, k / 0.12), j;
        for (j = 0; j < 3; j++) { g.globalAlpha = 0.17 * (1 - k); g.fillStyle = [G[4], G[3], G[1]][j]; var ww = Math.max(1, Math.round(pw * (1 - j * 0.32))); g.fillRect(Math.round(o.x) - ww, Math.round(o.y - ph), ww * 2 + 1, Math.round(ph)); }
      }
      for (i = 0; i < phantoms.length; i++) drawPhantom(g, phantoms[i], true);
      for (i = 0; i < pN; i++) { p = parts[i]; if (p.k !== 3 || !seen(p.x, p.y)) continue; k = p.age / p.life; im = puff(Math.min(3, p.s + (k > 0.5 ? 1 : 0)), p.c); g.globalAlpha = 0.6 * (1 - k); g.drawImage(im, Math.round(p.x) - (im.width >> 1), Math.round(p.y) - (im.height >> 1)); }
      for (i = 0; i < creeps.length; i++) {            // 蔓延的霧：一條歪歪扭扭的灰綠，前面一張臉
        o = creeps[i]; if (o.age < 0) continue; k = Math.min(1, o.age / o.run); var fade = o.age > o.run ? 1 - (o.age - o.run) / (o.dur - o.run) : 1, n = 14, c, l = null, m;
        for (m = 0; m <= n * k; m++) { c = R._creepAt(o, m / n); g.globalAlpha = 0.42 * fade * (0.4 + 0.6 * m / n); im = puff(0, m & 1); g.drawImage(im, Math.round(c[0]) - 4, Math.round(c[1]) - 4); if (l) { g.globalAlpha = 0.8 * fade; g.fillStyle = m & 1 ? G[2] : G[3]; pline(g, l[0], l[1], c[0], c[1]); } l = c; }
        if (k < 1) { c = R._creepAt(o, k); g.globalAlpha = 0.95; im = tiny(0, false); g.drawImage(im, Math.round(c[0]) - 2, Math.round(c[1]) - 2); }
      }
      for (i = 0; i < skulls.length; i++) {            // 命中時炸開的骷髏形的霧：從打中的地方往上升、越脹越大、嘴張開、散掉（浮在人的上方，不蓋住人）
        o = skulls[i]; k = o.age / o.dur; im = skull([11, 15, 19, 23, 27][Math.min(4, (o.b + ease(k) * 3) | 0)], k > 0.25 ? 0.22 : 0.05, true);
        g.globalAlpha = 0.85 * (1 - 0.45 * k); dissolve(g, im, 0, 0, im.width, im.height, Math.round(o.x - im.width / 2), Math.round(o.y - 5 - im.height * 0.72 - k * 7), k < 0.3 ? 0 : (k - 0.3) / 0.75);
      }
      for (i = 0; i < souls.length; i++) {
        o = souls[i]; if (o.age < 0) continue; k = o.age / o.dur;
        if (o.cx !== undefined) {                      // 沿曲線飛：尾巴就是剛剛飛過的那一段
          var ek = k * k * (3 - 2 * k), A = bez(o, ek), Z, m, ka, kb, sw; if (!seen(A[0], A[1])) continue;
          var tl = 0.1 + 0.3 * Math.sin(k * Math.PI), al = o.al * Math.min(1, k * 8) * (k > 0.9 ? (1 - k) * 10 : 1), P = A;
          for (m = 1; m <= 14; m++) {                  // 一縷魂絲：剛剛飛過的那一段，頭粗尾細，自己還會扭
            ka = m / 14; Z = bez(o, Math.max(0, ek - tl * ka)); kb = Math.atan2(P[1] - Z[1], P[0] - Z[0]) + 1.57; sw = Math.sin(o.ph + ka * 7 - t * 9) * 2.2 * ka; Z = [Z[0] + Math.cos(kb) * sw, Z[1] + Math.sin(kb) * sw];
            if (ka < 0.6) { g.globalAlpha = al * 0.4 * (1 - ka); g.fillStyle = FIRE[3]; pline(g, P[0], P[1] + 1, Z[0], Z[1] + 1); pline(g, P[0], P[1] - 1, Z[0], Z[1] - 1); }
            g.globalAlpha = al * (1 - ka * 0.75); g.fillStyle = ka < 0.3 ? FIRE[1] : (ka < 0.65 ? FIRE[2] : FIRE[3]); pline(g, P[0], P[1], Z[0], Z[1]); P = Z;
          }
          g.globalAlpha = al; if (o.s) { im = tiny(o.tone || 0, o.s > 1); g.drawImage(im, Math.round(A[0]) - (im.width >> 1), Math.round(A[1]) - (im.height >> 1)); } else { g.fillStyle = FIRE[0]; px(g, A[0] - 1, A[1] - 1, 2, 2); }
        } else {
          if (!seen(o.x, o.y)) continue; var v = Math.hypot(o.vx, o.vy) || 1;
          drawSoul(g, o.x + Math.sin(o.ph + o.age * (o.wf || 5)) * (o.wa || 0), o.y, o.vx / v, o.vy / v, o.len, o.s, o.al * Math.min(1, k * 6) * Math.min(1, (1 - k) / 0.4), t, o.ph, o.tone);
        }
      }
      for (i = 0; i < pN; i++) {
        p = parts[i]; if (p.k === 3 || !seen(p.x, p.y)) continue; k = p.age / p.life; g.globalAlpha = Math.min(1, (1 - k) / 0.45); g.fillStyle = p.c;
        if (p.k === 0) px(g, p.x, p.y, p.s && Math.sin(p.ph + p.age * 9) > 0 ? 2 : 1, 1);
        else if (p.k === 1) { var f = Math.floor(p.age * 14 + p.ph) & 3; if (f & 1) px(g, p.x, p.y - 1, 1, 2 + p.s); else px(g, p.x - (f ? 1 : 0), p.y, 2 + p.s, 1); }
        else { px(g, p.x, p.y, p.s ? 2 : 1, p.s ? 2 : 1); }
      }
      g.globalAlpha = 1;
    },

    // ---------------------------------------------------------------- 普攻
    muzzle: function (x, y, ang) {
      if (!seen(x, y)) return;
      FX.ring(x, y, 1, 7, 0.16, G[2]);
      for (var i = 0; i < 5; i++) { var a = ang + rnd(-0.7, 0.7), s = rnd(20, 60); pt(2, x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.15, 0.35), G[1 + (i % 3)], 0); }
      mist(x + Math.cos(ang) * 3, y + Math.sin(ang) * 3, 1, 12, 0, 0, 0.35);
    },
    // 飛行中：前面一顆骷髏裹在灰綠的火裡，後面拖著一條越來越細、左右擺動的殘魂；兩縷細絲互相纏著，中間還跟著一張快散掉的臉
    bolt: function (g, b) {
      var t = FX.time, len = Math.min(30, b.dist - 4), i, k, w, c, X, Y, ph = b.id * 1.7, off = b.hx === undefined ? 0 : clamp01(1 - (b.dist - 9) / 72), bx = b.x + (b.hx || 0) * off, by = b.y + (b.hy || 0) * off, x = Math.round(bx), y = Math.round(by);
      for (c = 0; c < 3; c++) for (i = Math.round(len); i >= 0; i -= 1) {
        k = i / 30; w = Math.sin(ph + i * 0.42 - t * 16) * 3 * k; X = bx - b.ux * i - b.uy * w; Y = by - b.uy * i + b.ux * w;
        if (c === 0) { g.globalAlpha = 0.5 * (1 - k); g.fillStyle = FIRE[4]; pdisc(g, X, Y, 5 * (1 - k)); }
        else if (c === 1) { g.globalAlpha = 0.75 * (1 - k); g.fillStyle = FIRE[3]; if (k < 0.85) pdisc(g, X, Y, 3.4 * (1 - k)); }
        else if (k < 0.55) { g.globalAlpha = 0.9 * (1 - k * 1.4); g.fillStyle = FIRE[2]; pdisc(g, X, Y, 1.8 * (1 - k)); }
      }
      g.globalAlpha = 1;
      if (len > 8) { drawSoul(g, bx, by, b.ux, b.uy, len, 0, 1, t, ph + 1.6, 0); drawSoul(g, bx, by, b.ux, b.uy, len, 0, 0.9, t, ph + 4.7, 0); }
      if (len > 22) { w = Math.sin(ph + 7 - t * 16) * 2; g.globalAlpha = 0.6; g.drawImage(tiny(1, false), Math.round(bx - b.ux * 17 - b.uy * w) - 2, Math.round(by - b.uy * 17 + b.ux * w) - 2); g.globalAlpha = 1; }
      g.fillStyle = INK; g.fillRect(x - 3, y - 5, 7, 10); g.fillRect(x - 4, y - 4, 9, 7); g.drawImage(tiny(0, true), x - 3, y - 4);
      g.fillStyle = Math.floor(t * 20 + b.id) & 1 ? FIRE[0] : FIRE[2]; g.fillRect(x - 2, y - 1, 1, 1); g.fillRect(x + 2, y - 1, 1, 1);
    },
    boltTrail: function (b) {
      if (Math.random() < 0.5) pt(2, b.x - b.ux * 5 + rnd(-2, 2), b.y - b.uy * 5 + rnd(-2, 2), rnd(-8, 8), rnd(-10, 4), rnd(0.2, 0.45), G[2 + (Math.random() * 3 | 0)], 0);
      if (Math.random() < 0.4) mist(b.x - b.ux * 14 + rnd(-2, 2), b.y - b.uy * 14 + rnd(-2, 2), 1, 5, 0, 1, 0.6);
    },
    // 命中：炸開成一張骷髏形的霧。big 1 = 第一個人、0.75 = 蔓延過去的
    boltHit: function (x, y, big) {
      RS.add('pool', { x: x, y: y, r: big && big < 1 ? 10 : 15, m: 'ash', at: 0.3, t: 0.5 }); RS.add('burst', { x: x, y: y, r: big && big < 1 ? 13 : 20, n: 9, m: 'ash', at: 0.22, t: 0.5 });      // V0.31
      if (!seen(x, y)) return;
      if (skulls.length < 24) skulls.push({ x: x, y: y, age: 0, dur: big && big < 1 ? 0.42 : 0.52, b: big && big < 1 ? 0 : 1 });
      FX.ring(x, y, 2, big && big < 1 ? 8 : 12, 0.2, G[3]);
      mist(x, y, big && big < 1 ? 2 : 4, 34, 0, 1, 0.55); ash(x, y, 3, 3, 4);
    },
    // 蔓延：霧從打中的人身上爬到旁邊的人身上。pts = [x0, y0, x1, y1, …]
    creep: function (pts) {
      for (var i = 2; i < pts.length; i += 2) if (creeps.length < 24) creeps.push({ x0: pts[i - 2], y0: pts[i - 1] - 2, x1: pts[i], y1: pts[i + 1] - 2, age: -(i / 2 - 1) * 0.05, run: 0.16, dur: 0.6, ph: rnd(0, TAU) });
    },

    // ---------------------------------------------------------------- 血肉回收
    // 屍體崩解成灰，魂絲被吸進長袍。body = 那具屍體的 { img, x, y, ang }（沒有就只有魂絲）；id = 食腐者之王
    reclaim: function (x0, y0, x1, y1, body, id) {
      RS.add('pool', { x: x0, y: y0, r: 14, m: 'ash', at: 0.55, t: 1.1 });
      var i, n = q() === 0 ? 4 : 7, dx = x1 - x0, dy = y1 - y0;
      if (body && body.img && husks.length < 12) husks.push({ img: body.img, x: body.x, y: body.y, ang: body.ang, w: body.img.width, h: body.img.height, age: 0, dur: 0.75 });
      ash(x0, y0, 8, 5, 16, true); mist(x0, y0, 3, 14, 1, 1, 0.8);
      for (i = 0; i < n; i++) {
        var s = (i & 1 ? 1 : -1) * rnd(0.15, 0.55);
        soul({ x: x0 + rnd(-7, 7), y: y0 + rnd(-4, 4), x1: x1, y1: y1 - 2, id: id, cx: (x0 + x1) / 2 - dy * s + rnd(-8, 8), cy: (y0 + y1) / 2 + dx * s - rnd(8, 26), dur: rnd(0.5, 0.75), delay: i * 0.055, len: 26, s: i < 2 ? 1 : 0, al: 0.95, end: i === n - 1 || i === 2 ? function (o) { if (seen(o.x1, o.y1)) { FX.ring(o.x1, o.y1, 21, 8, 0.3, G[2]); mist(o.x1, o.y1, 2, 10, 0, 0, 0.5); } } : null });
      }
    },

    // ---------------------------------------------------------------- 凋零：褪成灰色、爬滿枯萎的紋路
    withered: function (ch, lv) {
      var w = ch._wt || (ch._wt = []); if (w[lv]) return w[lv];
      var src = ch.sheet, W = src.width, H = src.height, n = ch.cell || 16, c = mk(W, H), g = ctxOf(c), img;
      g.drawImage(src, 0, 0); img = g.getImageData(0, 0, W, H); fade(img.data, W, n, veinOf(n, lv), lv); g.putImageData(img, 0, 0);
      return (w[lv] = c);
    },
    // 用到哪一格才算哪一格的角色圖（食腐者之王自己被凋零）：只褪那一格。f = lazySheet 的一格、n 格子邊長
    witheredFrame: function (f, n, lv) {
      var w = f.wt || (f.wt = []); if (w[lv]) return w[lv];
      if (!f.data) {                                       // 裁過的大圖（站立圖）：像素從它自己的畫布拿
        var W = f.img.width, H = f.img.height, c2 = mk(W, H), g2 = ctxOf(c2), im2 = f.img.getContext('2d').getImageData(0, 0, W, H); fade(im2.data, W, 64, once('vein64:' + lv, function () { return veinOf(64, lv); }), lv); g2.putImageData(im2, 0, 0);
        return (w[lv] = c2);
      }
      var c = mk(n, n), g = ctxOf(c), img = g.createImageData(n, n);
      img.data.set(f.data); fade(img.data, n, n, once('vein' + n + ':' + lv, function () { return veinOf(n, lv); }), lv); g.putImageData(img, 0, 0);
      return (w[lv] = c);
    },
    // 凋零的人腳下：一圈枯掉的痕跡。(x, y) 腳邊、r 大小
    witherFoot: function (g, x, y, r, lv, now) {
      var i, a, n = 8 + lv * 3; g.globalAlpha = 0.1 + 0.08 * lv; g.fillStyle = INK; pdisc(g, x, y, r); g.globalAlpha = 0.35 + 0.15 * lv;
      for (i = 0; i < n; i++) { a = i * TAU / n + 0.4 * hash(i, 5); g.fillStyle = i % 3 ? G[4] : G[3]; pline(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, x + Math.cos(a + 0.2) * (r + 1 + (i + lv) % 3), y + Math.sin(a + 0.2) * (r + 1 + (i + lv) % 3) * 0.7); }
      g.globalAlpha = 1;
    },
    witherMote: function (x, y, lv) { if (seen(x, y)) pt(0, x + rnd(-5, 5), y + rnd(-8, 2), rnd(-5, 5), rnd(2, 12), rnd(0.6, 1.1), [G[1], G[2], G[3], G[4]][(Math.random() * 4) | 0], Math.random() < 0.2 + 0.15 * lv ? 1 : 0); },
    witherHit: function (x, y) { if (!seen(x, y)) return; FX.ring(x, y, 11, 4, 0.28, G[3]); ash(x, y - 2, 5, 6, 9); mist(x, y, 1, 6, 1, 2, 0.5); },

    // 被他的法術傷到（法術、風暴、即死年）：流出來的不是血，是灰和一縷被扯出來的魂。pow = 傷得多重
    drain: function (x, y, dir, pow) {
      if (!seen(x, y)) return;
      var n = Math.round(4 + 7 * Math.min(2, pow)), i;
      ash(x, y, n, 4, 12); if (pow > 0.5) { chips(x, y, Math.min(5, Math.round(pow * 2)), 50); mist(x, y, 2, 12, 1, 2, 0.6); }
      for (i = 0; i < (pow > 0.8 ? 3 : 1) && q() > 0; i++) soul({ x: x, y: y, vx: Math.cos(dir + rnd(-0.9, 0.9)) * rnd(14, 34), vy: Math.sin(dir + rnd(-0.9, 0.9)) * rnd(14, 34) - 14, ay: -26, drag: 1.8, dur: rnd(0.45, 0.8), delay: 0, len: rnd(8, 14), s: 1, tone: 0, wa: 1.5 });
    },

    // ---------------------------------------------------------------- 先把大圖算好
    /*
     * 鐘盤、骷髏虛影、風暴的霧臂、褪色的角色圖都是第一次用到時才算的，一張要 5 ~ 30 毫秒。場上一出現食腐者之王就排進佇列，
     * 每隔幾格算一張，施放的那一下才不會卡。warm(skills) 排技能的圖、warmChar(ch) 排一個角色褪色的圖（render.js 畫到誰就排誰）
     */
    warm: function (skills) {
      if (warmed) return; warmed = true; var j = jobs;
      j.push(makeMasks, function () { R.altar(); });
      [11, 15, 19, 23, 27].forEach(function (w) { j.push(function () { R.skull(w, 0.05, true); R.skull(w, 0.22, true); }); });
      (skills || []).forEach(function (k) {
        if (!k) return;
        if (k.kind === 'blight') j.push(function () { blightTex(k.radius, 6, 1); }, function () { swirl(k.radius, 0); }, function () { swirl(k.radius, 1); });
        if (k.kind === 'rite') j.push(function () { blightTex(46, 2, 1); });
        if (k.kind === 'doom') { j.push(function () { clockFace(k.radius); }, function () { blightTex(Math.round(k.radius * 0.92), 6, 1); }); [[168, 0], [160, 0], [150, 0], [150, 0.12], [150, 0.26]].forEach(function (a) { j.push(function () { skull(a[0], a[1], false); }); }); }
      });
    },
    warmChar: function (ch) { if (!warmed || ch.lazy || ch._wq || q() === 0) return; ch._wq = true; [1, 2, 3].forEach(function (lv) { jobs.push(function () { R.withered(ch, lv); }); }); },

    // ---------------------------------------------------------------- 角色本人
    /* 每一幀（updateVis）：身邊浮現又消散的亡魂、走過的地面枯萎、留下灰燼與骨屑 */
    ambient: function (e, v, t) {
      var x = e.x, y = e.y, d;
      R.warm(e.ch !== undefined ? PA.CHARACTERS.at(e.ch).skills : null);
      if (v.rqx === undefined) { v.rqx = x; v.rqy = y; v.rqN = 0; v.rqG = t + 0.5; }
      d = Math.hypot(x - v.rqx, y - v.rqy);
      if (d > 60) { v.rqx = x; v.rqy = y; }
      else if (d > 8) {
        v.rqx = x; v.rqy = y; v.rqN++;
        if (marks.length < [24, 60, 110][q()]) marks.push({ x: x + rnd(-3, 3), y: y + 6 + rnd(-1, 2), R: 10 + (v.rqN % 3), seed: 1 + (v.rqN * 5) % 7, age: 0, dur: 2.6, al: 0.62 });
        ash(x, y + 7, 11, 5, 2); if (v.rqN % 3 === 0) chips(x + rnd(-4, 4), y + 4, 1, 14);
      }
      if (t > v.rqG && q() > 0) {                      // 亡魂的輪廓：站著時多一點
        v.rqG = t + rnd(0.35, 0.8) * (v.moving ? 1.5 : 1); var a = rnd(0, TAU), r = rnd(22, 34);
        if (wraiths.length < 26 && seen(x, y)) wraiths.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.85, vx: Math.cos(a + 1.5) * 5, vy: -rnd(3, 9), age: 0, dur: rnd(1.3, 2.1), al: rnd(0.45, 0.75), f: Math.random() * 6 });
      }
      if (Math.random() < 0.05) ash(x, y, 14, 12, 1);
    },
    // 蓄力中繞著他盤旋上升的亡魂：front = 繞到前面的那幾個（畫在人的上面），不然是後面的
    spiral: function (g, x, y, now, k, front) {
      var n = q() === 0 ? 5 : 9, i, j, p, a, r, X, Y;
      for (i = 0; i < n; i++) {
        p = (now * 0.32 + i / n) % 1; var al = Math.min(1, p * 5) * Math.min(1, (1 - p) * 3) * (0.35 + 0.6 * k);
        for (j = 9; j >= 0; j--) {
          var pj = p - j * 0.012; if (pj < 0) continue; a = i * 2.4 + pj * 9 + now * 0.6; r = (42 - 11 * pj) * (0.75 + 0.25 * k); X = x + Math.cos(a) * r; Y = y + Math.sin(a) * r * 0.66 - pj * 30 * (0.4 + 0.6 * k) + 6;
          if ((Math.sin(a) >= 0) !== front) continue;
          g.globalAlpha = al * (1 - j / 11) * (front ? 0.85 : 0.75);
          if (j) { g.fillStyle = j < 4 ? G[2] : G[4]; px(g, X, Y, j < 5 ? 2 : 1, 1); } else { var im = tiny(0, i % 3 === 0); g.drawImage(im, Math.round(X) - (im.width >> 1), Math.round(Y) - (im.height >> 1)); }
        }
      }
      g.globalAlpha = 1;
    },
    // 角色圖下面：蓄力時腳下的法陣和繞到後面的亡魂
    under: function (g, x, y, now, wk) {
      if (wk > 0) {
        g.globalAlpha = 0.25 * wk; g.fillStyle = INK; pdisc(g, x, y + 4, 42); g.globalAlpha = 0.35 + 0.5 * wk; circle(g, x, y + 4, 26 + 18 * ease(wk), now * 0.7, G[2], G[4], q() === 0); g.globalAlpha = 1;
        R.spiral(g, x, y, now, wk, false);
      }
    },
    /*
     * 角色圖上面：杖頂的魂火（明滅，火裡隱約浮現人臉）、髮絲間的目光、施法那隻手上的灰、蓄力時繞到前面的亡魂。
     * f = 現在畫的那一格（位置都在裡面）、(kx, ky) = 那一格的左上角畫在哪裡；cast = 剛施法的程度 0 ~ 1、wk 蓄力 0 ~ 1
     */
    over: function (g, x, y, kx, ky, f, now, cast, wk, id) {
      var tx = kx + f.tip[0], ty = ky + f.tip[1], br = 0.6 + 0.32 * Math.sin(now * 1.9 + id) + 0.1 * Math.sin(now * 13 + id * 2), h = 11 + 4 * br + 5 * cast + 8 * wk, w = 2.7 + 0.7 * br + 1.2 * cast + 1.4 * wk, i, e, k;
      g.globalAlpha = 0.2 + 0.18 * br + 0.2 * cast + 0.2 * wk; g.fillStyle = FIRE[2]; halo(g, tx, ty - 3, 7 + 2 * br + 3 * cast + 5 * wk);
      g.globalAlpha = Math.min(1, 0.7 + 0.35 * br + cast + wk); flame(g, tx, ty + 2, h, w, now, id);
      // 人臉：平常每隔幾秒才慢慢浮現一次又散掉；蓄力、施法的時候一直都在，張嘴哀嚎
      k = Math.sin(now * 0.75 + id * 1.7); face(g, tx, ty + 2, Math.max(clamp01((k + 0.1) * 1.4) * 0.75, cast > 0 ? 0.5 + cast : 0, wk > 0 ? 0.6 + wk : 0), Math.max(cast, wk * (0.6 + 0.4 * Math.sin(now * 9))), now + id);
      // 目光：平常藏在頭髮後面，偶爾透出來一下（中間眨一次）；蓄力、施法時一直亮著
      k = (now * 0.19 + id * 0.37) % 1; k = k < 0.3 ? clamp01(Math.sin(k / 0.3 * Math.PI) * 2.2) * (k > 0.17 && k < 0.185 ? 0 : 1) * 0.8 : 0; k = Math.max(k, Math.min(1, cast * 1.6), wk > 0 ? 0.7 + 0.3 * wk : 0);
      if (k > 0.05) for (i = 0; i < 2; i++) {
        e = f.eyes[i]; g.globalAlpha = 0.3 * k; g.fillStyle = FIRE[2]; g.fillRect(kx + e[0] - 1, ky + e[1], 3, 1); g.fillRect(kx + e[0], ky + e[1] - 1, 1, 3);
        g.globalAlpha = 0.9 * k; g.fillStyle = cast + wk > 0.3 ? FIRE[0] : FIRE[1]; g.fillRect(kx + e[0], ky + e[1], 1, 1);
      }
      g.globalAlpha = 1;
      if (Math.random() < 0.08 + 0.4 * (cast + wk)) pt(2, tx + rnd(-2, 2), ty - 3, rnd(-6, 6), -rnd(8, 20), rnd(0.3, 0.6), G[1 + (Math.random() * 3 | 0)], 0);
      if ((cast > 0.35 || wk > 0) && Math.random() < 0.35) pt(0, kx + f.lh[0] + rnd(-2, 2), ky + f.lh[1] + rnd(-2, 2), rnd(-8, 8), rnd(-16, 2), rnd(0.4, 0.8), G[1 + (Math.random() * 3 | 0)], 0);      // 施法的左手：指間飄出來的灰
      if (wk > 0) R.spiral(g, x, y, now, wk, true);
    },
    /*
     * 動作 act 做到第 sec 秒的時候，那個部位在世界裡的位置（事件剛到、還沒畫到新動作的那一刻用）：what = 'tip' 杖頂的火、'lh' 左手、'rh' 握杖的手、'head'。
     * (x, y) = 人的位置、aim = 面向。漂浮的 3 px 算在裡面
     */
    spot: function (x, y, aim, act, sec, what) {
      var C = PA.Carrion, p = C.anchors(((Math.round(aim / (Math.PI / 4)) % 8) + 8) % 8, C.poseAt(act, sec))[what];
      return { x: Math.round(x) - C.AX + p[0], y: Math.round(y) - C.AY - 3 + p[1] - (what === 'tip' ? 3 : 0) };
    },
    // 自己死亡：長袍塌落（圖在 corpse() 裡一格一格換），體內的亡魂一次全部衝上天空
    kingFall: function (x, y) {
      RS.add('pool', { x: x, y: y, r: 30, m: 'ash', at: 0.6, t: 3 }); RS.add('burst', { x: x, y: y, r: 44, n: 15, m: 'ash', at: 0.5, t: 2.4 });      // V0.31
      var i, n = [10, 20, 30][q()], a;
      marks.push({ x: x, y: y + 2, R: 32, seed: 3, age: 0, dur: 7.5, al: 0.85 });
      circles.push({ x: x, y: y + 2, r: 42, age: 0, dur: 0.9, spin: 2, c: G[2], c2: G[4] });
      FX.ring(x, y, 4, 48, 0.5, G[2]); FX.ring(x, y, 3, 32, 0.7, G[4]);
      if (!seen(x, y)) return;
      pillars.push({ x: x, y: y + 2, w: 11, h: 190, age: 0, dur: 1.5 });
      for (i = 0; i < n; i++) { a = rnd(0, TAU); soul({ x: x + Math.cos(a) * rnd(0, 13), y: y + Math.sin(a) * rnd(0, 11), vx: Math.cos(a) * rnd(6, 46), vy: -rnd(30, 90), ay: -rnd(90, 190), drag: 1.1, dur: rnd(1, 1.7), delay: i < 6 ? 0 : rnd(0, 0.55), len: rnd(14, 26), s: i % 3 === 0 ? 2 : 1, tone: i % 4 === 3 ? 1 : 0, wa: rnd(1, 4), wf: rnd(4, 8) }); }
      for (i = 0; i < 5; i++) wraiths.push({ x: x + rnd(-18, 18), y: y + rnd(-10, 8), vx: rnd(-6, 6), vy: -rnd(34, 60), age: 0, dur: rnd(1, 1.6), al: 0.9, f: i });
      mist(x, y, 8, 46, 2, 1, 1.1); mist(x, y, 5, 24, 2, 2, 1.3); ash(x, y, 14, 10, 26, true); chips(x, y, 8, 70);
    },
    /*
     * 屍體：回傳 true = 這裡畫好了。sheet = 角色圖（食腐者之王自己：長袍一格一格塌落，最後剩一攤空袍子，不流血）；
     * c.ash = 被即死年帶走的時間：瞬間褪成灰、散掉，地上剩一小堆灰
     */
    corpse: function (g, c, now, ch, img) {
      var x = Math.round(c.x), y = Math.round(c.y), age = now - c.t;
      if (ch && ch.lazy) {
        var C = PA.Carrion, p = C.poseAt('FALL', age), dir = ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8, f = ch.frame(dir, p < 0 ? C.POSE.HEAP : p), n = ch.cell;
        if (p >= 0) ch.ahead(dir, p);
        g.fillStyle = 'rgba(10,8,16,0.3)'; g.fillRect(x - 13, y + 10, 27, 8);
        if (c.ash) { dissolve(g, f.img, 0, 0, n, n, x - ch.ax, y - ch.ay, clamp01((now - c.ash - 0.1) / 0.6), [G[4], 0.6]); ashPile(g, x, y, clamp01((now - c.ash) / 0.4)); }
        else g.drawImage(f.img, x - ch.ax, y - ch.ay);
        return true;
      }
      if (c.ash) {
        var k = clamp01((now - c.ash) / 0.55);
        if (k < 1) { g.save(); g.translate(x, y); g.rotate(c.ang); dissolve(g, img, 0, 0, img.width, img.height, -(img.width >> 1), -(img.height >> 1), k, [G[4], Math.min(0.9, 0.4 + k * 3)]); g.restore(); }
        ashPile(g, x, y, k);
        return true;
      }
      return false;
    },

    // ---------------------------------------------------------------- Q 莊嚴儀式
    riteCall: function (x, y, r) { circles.push({ x: x, y: y, r: r * 0.5, age: 0, dur: 0.6, spin: 3, c: G[1], c2: G[4] }); FX.ring(x, y, r, 6, 0.5, G[4]); ash(x, y, 20, 14, 10, true); },
    altarRise: function (x, y, r) {
      RS.mark('crack', { x: x, y: y + 3, r: 34, n: 9, th: 3, m: 'ash', t: 8 }); RS.add('ring', { x: x, y: y, r: r * 0.95, th: 8, m: 'ash', at: 0.5, t: 2.2 });      // V0.31
      var i, a, d;
      circles.push({ x: x, y: y, r: r, age: 0, dur: 0.9, spin: 1.5, c: G[0], c2: G[2] });
      FX.ring(x, y, 6, r + 14, 0.55, G[2]); FX.ring(x, y, 4, r, 0.4, B[1]);
      pillars.push({ x: x, y: y - 4, w: 11, h: 220, age: 0, dur: 1.3 });
      if (!seen(x, y)) return;
      FX.crack(x - 14, y + 4); FX.crack(x + 15, y + 2); FX.crack(x, y + 9);
      FX.dust(x, y + 4, 12, 80); chips(x, y, q() === 0 ? 8 : 20, 120); ash(x, y, 30, 12, 20, true); mist(x, y + 4, 7, 60, 2, 1, 1);
      for (i = 0; i < (q() === 0 ? 5 : 11); i++) { a = rnd(0, TAU); d = rnd(6, 30); soul({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.5, vx: rnd(-14, 14), vy: -rnd(30, 80), ay: -rnd(60, 140), drag: 0.8, dur: rnd(0.9, 1.5), delay: rnd(0, 0.5), len: 18, s: i % 3 ? 1 : 2, wa: 3 }); }
    },
    // kind 2 主人死了崩塌、3 蓄力被取消、4 時間到（沉回地裡）
    altarFall: function (x, y, r, kind) {
      if (kind === 3) { circles.push({ x: x, y: y, r: r * 0.7, age: 0, dur: 0.4, spin: -3, c: G[4], c2: G[5], shrink: true }); ash(x, y, 24, 16, 10); return; }
      husks.push({ img: altar(), x: x + 0.5, y: y - ALT_Y + (ALT_H >> 1), ang: 0, w: ALT_W, h: ALT_H, age: 0, dur: kind === 2 ? 0.7 : 1.1 });
      marks.push({ x: x, y: y, R: 46, seed: 2, age: 0, dur: 5, al: 0.6, now: true }); RS.add('pool', { x: x, y: y, r: 32, m: 'ash', at: 0.5, t: 2.4 });
      if (!seen(x, y)) return;
      chips(x, y - 6, kind === 2 ? 22 : 12, kind === 2 ? 110 : 60); ash(x, y - 4, 30, 14, 26, true); mist(x, y, 6, 40, 2, 1, 1); FX.dust(x, y, 10, 60);
      for (var i = 0; i < 6; i++) soul({ x: x + rnd(-20, 20), y: y + rnd(-8, 8), vx: rnd(-16, 16), vy: -rnd(20, 60), ay: -rnd(40, 90), dur: rnd(0.8, 1.3), delay: rnd(0, 0.3), len: 16, s: 1, wa: 3 });
    },
    // 食腐者從地裡爬出來：地裂開、一雙骨手撐開裂縫、土和灰往外翻
    broodRise: function (x, y) {
      RS.add('pool', { x: x, y: y + 4, r: 11, m: 'ash', at: 0.3, t: 0.9 });
      marks.push({ x: x, y: y + 4, R: 10, seed: 4, age: 0, dur: 2.2, al: 0.9 });
      if (!seen(x, y)) return;
      FX.crack(x, y + 4); FX.dust(x, y + 4, 4, 26); chips(x, y + 3, 4, 46); ash(x, y + 3, 6, 2, 7, true); mist(x, y + 3, 2, 14, 1, 2, 0.6);
    },
    // 剛爬出來的 0.5 秒：露出地面多少（0 ~ 1）；底下撐著地的骨手
    riseK: function (t) { return t >= 0 && t < 0.5 ? ease(t / 0.5) : 1; },
    riseHands: function (g, x, y, k) {
      g.fillStyle = INK; g.fillRect(x - 6, y + 4, 13, 3); g.fillRect(x - 4, y + 3, 9, 5);
      for (var s = -1; s <= 1; s += 2) { var hx0 = x + s * 7; g.fillStyle = B[2]; g.fillRect(hx0 - 1, y + 3, 3, 2); g.fillStyle = B[1]; g.fillRect(hx0 - 1, y + 1 + (k > 0.5 ? 1 : 0), 1, 2); g.fillRect(hx0 + 1, y + 1, 1, 2); }
    },
    broodCrumble: function (x, y) { if (!seen(x, y)) return; RS.add('pool', { x: x, y: y, r: 11, m: 'ash', at: 0.25, t: 1 }); FX.ring(x, y, 2, 9, 0.25, G[4]); ash(x, y - 1, 5, 6, 14, true); chips(x, y - 1, 5, 50); mist(x, y, 2, 14, 0, 2, 0.6); soul({ x: x, y: y - 2, vx: rnd(-8, 8), vy: -28, ay: -40, dur: 0.8, len: 12, s: 1, tone: 1, wa: 2, al: 0.7 }); },

    // ---------------------------------------------------------------- E 枯朽腐敗
    stormCall: function (x0, y0, x, y, r) {
      RS.add('ring', { x: x, y: y, r: r * 0.9, th: 7, m: 'ash', at: 0.42, t: 0.9 });
      var i, a;
      circles.push({ x: x, y: y, r: r, age: 0, dur: 0.6, spin: 4, c: G[2], c2: G[4] }); FX.ring(x, y, 6, r, 0.45, G[2]);
      for (i = 0; i < 4; i++) soul({ x: x0, y: y0 - 4, x1: x + rnd(-20, 20), y1: y + rnd(-14, 14), cx: (x0 + x) / 2 + rnd(-40, 40), cy: (y0 + y) / 2 + rnd(-40, 40), dur: rnd(0.3, 0.45), len: 24, s: i ? 1 : 2 });
      if (!seen(x, y)) return;
      for (i = 0; i < (q() === 0 ? 10 : 22); i++) { a = rnd(0, TAU); pt(i & 1 ? 0 : 1, x, y, Math.cos(a) * rnd(60, 190), Math.sin(a) * rnd(50, 150), rnd(0.5, 0.9), i & 1 ? G[2] : B[1], i % 4 === 0 ? 1 : 0); }
      mist(x, y, 6, 90, 2, 1, 0.8);
    },

    // ---------------------------------------------------------------- C 即死年
    doomCall: function (x0, y0, x, y, r) {
      circles.push({ x: x, y: y, r: r, age: 0, dur: 0.7, spin: -2, c: G[1], c2: G[4] }); FX.ring(x, y, r + 22, r, 0.45, B[1]); FX.ring(x, y, 2, 24, 0.35, G[1]);
      ash(x, y, r * 0.6, r * 0.6, 18, true);
      for (var i = 0; i < 6; i++) { var a = rnd(0, TAU); soul({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, x1: x, y1: y, cx: x + Math.cos(a + 1) * r * 0.8, cy: y + Math.sin(a + 1) * r * 0.8, dur: rnd(0.5, 0.8), len: 22, s: 1 }); }
    },
    // 倒數被縮短：一縷魂從打中的人身上飛進鐘的正中間，指針猛地往前一跳（指針的位置跟著剩下的時間，zone() 裡會多抖一下）
    doomCut: function (x0, y0, x, y, id) {
      soul({ x: x0, y: y0 - 4, x1: x, y1: y, cx: (x0 + x) / 2 + rnd(-20, 20), cy: (y0 + y) / 2 - 24, dur: 0.28, len: 24, s: 1 });
      FX.ring(x, y, 4, 24, 0.28, G[1]); if (hands[id]) hands[id].kick = 1;
      ash(x0, y0 - 4, 4, 4, 4);
    },
    // 倒數結束：喪鐘的一圈圈聲波、骷髏虛影從天上俯身壓下來、墓碑成片升起、灰往外推
    doomFall: function (x, y, r) {
      RS.mark('crack', { x: x, y: y, r: r * 0.5, n: 11, th: 3.5, m: 'ash', t: 8 }); RS.add('burst', { x: x, y: y, r: r * 0.92, n: 21, m: 'ash', at: 0.8, t: 2.6 }); RS.add('pool', { x: x, y: y, r: r * 0.6, m: 'ash', at: 0.9, t: 3 }); RS.add('ring', { x: x, y: y, r: r * 0.97, th: 9, m: 'ash', at: 1, t: 2.4 });      // V0.31
      var i, a, d, n, rr = PA.Sprites.rng(((x * 7 + y * 13) | 0) + 5), list = [], tries = 0;
      phantoms.push({ x: x, y: y, r: r, age: 0, dur: 1.5 }); skyK = Math.max(skyK, 0.5);
      marks.push({ x: x, y: y, R: Math.round(r * 0.92), seed: 6, age: 0, dur: 4.5, al: 0.75, now: true });
      FX.ring(x, y, 8, r + 34, 0.8, B[1]); FX.ring(x, y, 5, r + 16, 1.05, G[2]); FX.ring(x, y, 3, r, 1.3, G[4]); FX.ring(x, y, r, 10, 0.3, G[0]);
      n = [9, 15, 20][q()];
      while (list.length < n && tries++ < 300) {       // 墓碑：散在整片區域，彼此隔開
        a = rr() * TAU; d = (0.18 + 0.76 * Math.sqrt(rr())) * r; var tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * 0.95, ok = true;
        for (i = 0; i < list.length; i++) if (Math.hypot(list[i].x - tx, (list[i].y - ty) * 1.3) < 22) { ok = false; break; }
        if (ok) list.push({ x: tx, y: ty, v: (rr() * 5) | 0, age: -0.12 - d / r * 0.34, dur: 2.1 + rr() * 0.6 });
      }
      list.sort(function (p, s) { return p.y - s.y; }); list.forEach(function (o) { tombs.push(o); });
      if (!seen(x, y)) return;
      FX.dust(x, y, 16, 130); mist(x, y, q() === 0 ? 6 : 14, 150, 3, 1, 1); ash(x, y, r * 0.7, r * 0.7, q() === 0 ? 16 : 46, true); chips(x, y, 12, 130);
      for (i = 0; i < (q() === 0 ? 4 : 10); i++) { a = rnd(0, TAU); d = rnd(0.2, 0.9) * r; soul({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: rnd(-10, 10), vy: -rnd(10, 40), ay: -rnd(50, 110), dur: rnd(1, 1.6), delay: rnd(0.15, 0.7), len: 18, s: i % 4 ? 1 : 2, wa: 3 }); }
    },
    // 被直接處死的人：瞬間化成灰（屍體那一邊由 corpse() 畫），一縷魂被抽出來往上飛
    ashen: function (x, y) {
      RS.add('pool', { x: x, y: y, r: 15, m: 'ash', at: 0.4, t: 2.4 });
      FX.ring(x, y, 3, 20, 0.35, B[0]); FX.ring(x, y, 14, 2, 0.25, G[1]);
      if (!seen(x, y)) return;
      ash(x, y - 2, 7, 9, 30, true); mist(x, y, 3, 22, 1, 0, 0.8); chips(x, y, 3, 50);
      wraiths.push({ x: x, y: y - 6, vx: 0, vy: -34, age: 0, dur: 1.2, al: 1, f: 1 }); soul({ x: x, y: y - 6, vx: 0, vy: -40, ay: -120, dur: 1.1, len: 24, s: 2, wa: 2 });
    },

    // ---------------------------------------------------------------- 留在場上的三種東西（Net.zones 的 kind 5 祭壇、6 風暴、7 即死年）。top = 蓋在人身上的那一層
    zone: function (g, z, nowS, top, low, left, age) { if (z.kind === 5) zoneAltar(g, z, nowS, top, low, left, age); else if (z.kind === 6) zoneStorm(g, z, nowS, top, low, left, age); else zoneDoom(g, z, nowS, top, low, left, age); g.globalAlpha = 1; },
    zoneFx: function (z, nowS) {
      var left = z.until - nowS, age = nowS - z.born, a, d, i, n;
      if (!seen(z.x, z.y)) return;
      if (z.kind === 5) {
        if (age < z.p1) { for (i = 0; i < (q() === 0 ? 1 : 2); i++) { a = rnd(0, TAU); d = z.r * rnd(0.5, 1); var gl = rnd(0.4, 0.7); pt(2, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, -Math.cos(a) * d / gl * 1.6, -Math.sin(a) * d / gl * 1.6, gl, G[2 + (i & 1)], Math.random() < 0.2 ? 1 : 0); } if (Math.random() < 0.3) ash(z.x, z.y, z.r * 0.6, z.r * 0.6, 1, true); return; }
        if (Math.random() < 0.6) pt(2, z.x + rnd(-6, 6), z.y - rnd(16, 26), rnd(-6, 6), -rnd(20, 50), rnd(0.4, 0.8), G[1 + (Math.random() * 3 | 0)], Math.random() < 0.3 ? 1 : 0);
        if (Math.random() < 0.05) soul({ x: z.x + rnd(-8, 8), y: z.y - 14, vx: rnd(-12, 12), vy: -rnd(20, 40), ay: -rnd(30, 70), dur: rnd(1, 1.5), len: 16, s: 1, wa: 3, al: 0.8 });
        if (Math.random() < 0.35) ash(z.x, z.y, z.r * 0.7, z.r * 0.7, 1, true);
      } else if (z.kind === 6) {
        n = q() === 0 ? 2 : 4;
        for (i = 0; i < n; i++) { a = rnd(0, TAU); d = Math.sqrt(Math.random()) * z.r; var sp = 40 + (1 - d / z.r) * 60; pt(Math.random() < 0.16 ? 1 : 0, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, -Math.sin(a) * sp, Math.cos(a) * sp - 14, rnd(0.4, 0.8), Math.random() < 0.16 ? B[1] : G[2 + (Math.random() * 4 | 0)], Math.random() < 0.4 ? 1 : 0); }
        if (left < 0.12 && !scars[z.id]) { scars[z.id] = 1; marks.push({ x: z.x, y: z.y, R: z.r, seed: 6, age: 0, dur: 5, al: 0.6, now: true }); }      // 風停了：枯黑的地面留一陣子
      } else {
        var k = clamp01(age / Math.max(0.1, z.until - z.born)); n = (q() === 0 ? 0.4 : 0.8) + 1.6 * k;
        for (i = 0; i < n; i++) if (Math.random() < n - i) { a = rnd(0, TAU); d = Math.sqrt(Math.random()) * z.r; pt(Math.random() < 0.5 ? 0 : 2, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, rnd(-4, 4), -rnd(12, 34), rnd(0.6, 1.1), G[2 + (Math.random() * 3 | 0)], 0); }
      }
    }
  };

  function ashPile(g, x, y, k) {
    if (k <= 0) return; var a = g.globalAlpha; g.globalAlpha = a * k;
    g.fillStyle = INK2; g.fillRect(x - 7, y + 2, 15, 3); g.fillStyle = G[5]; g.fillRect(x - 6, y + 1, 13, 3); g.fillStyle = G[4]; g.fillRect(x - 4, y, 9, 2); g.fillStyle = G[2]; g.fillRect(x - 2, y - 1, 4, 1); g.fillRect(x - 4, y + 1, 1, 1); g.fillRect(x + 3, y + 1, 2, 1);
    g.fillStyle = B[1]; g.fillRect(x + 1, y + 1, 3, 1); g.fillRect(x - 6, y + 3, 2, 1); g.fillStyle = G[3]; g.fillRect(x - 9, y + 3, 1, 1); g.fillRect(x + 9, y + 2, 1, 1); g.globalAlpha = a;
  }

  // 祭壇
  function zoneAltar(g, z, now, top, low, left, age) {
    var x = z.x, y = z.y, r = z.r, up = age >= z.p1, k = up ? 1 : clamp01(age / Math.max(0.05, z.p1)), fade = up ? Math.min(1, left / 0.5) : 1, i, a, n, X = Math.round(x), Y = Math.round(y), t = age - z.p1;
    if (!top) {
      g.globalAlpha = (0.12 + 0.2 * k) * fade; g.fillStyle = INK; pdisc(g, x, y, r);
      if (!up) {                                       // 蓄力：巨大的法陣一筆一筆亮起來，中間的地面越裂越開
        n = Math.round(r * TAU / 1.2); g.globalAlpha = 0.95;
        for (i = 0; i <= n * k; i++) { a = -Math.PI / 2 + i / n * TAU; g.fillStyle = (i + ((now * 24) | 0)) % 7 < 4 ? G[1] : G[3]; px(g, x + Math.cos(a) * r, y + Math.sin(a) * r); }
        a = -Math.PI / 2 + k * TAU; g.drawImage(tiny(0, true), Math.round(x + Math.cos(a) * r) - 3, Math.round(y + Math.sin(a) * r) - 4);
        g.globalAlpha = 0.35 + 0.6 * k; circle(g, x, y, r * (0.45 + 0.5 * ease(k)), now * 0.45, k > 0.8 && (Math.floor(now * 16) & 1) ? G[1] : G[2], G[4], low);
        g.globalAlpha = 0.4 + 0.5 * k; g.fillStyle = INK; for (i = 0; i < 7; i++) { a = i * 0.9 + 0.3; var L = 6 + 26 * k * (0.6 + 0.4 * hash(i, 2)); pline(g, x, y, x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.35); pline(g, x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.35, x + Math.cos(a + 0.4) * L, y + Math.sin(a + 0.4) * L * 0.6); }
        if (k > 0.75) { var sh = (Math.random() * 2) | 0; g.globalAlpha = 0.9; g.fillStyle = B[2]; g.fillRect(X - 9 + sh, Y - 2, 1, 4); g.fillRect(X + 8 - sh, Y - 3, 1, 4); g.fillRect(X - 3, Y - 4 - sh, 1, 5); }      // 骨頭從裂縫裡冒出來
        return;
      }
      g.globalAlpha = 0.85 * fade; g.drawImage(blightTex(46, 2, 1), X - 47, Y - 47);
      var pulse = 0.5 + 0.5 * Math.sin(now * 2.2), total = Math.max(0.1, z.until - z.born - z.p1), fr = clamp01(left / total);
      g.globalAlpha = (0.5 + 0.22 * pulse) * fade; circle(g, x, y, r, now * 0.16, G[3], G[5], low);
      n = Math.round(r * TAU / 2); g.globalAlpha = 0.9 * fade; g.fillStyle = B[1];                                     // 外圈一道骨白的線 = 還剩多久
      for (i = 0; i < n * fr; i++) { a = -Math.PI / 2 + i / n * TAU; px(g, x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3)); }
      for (i = 0; i < 6; i++) {                        // 外圈六座墓碑，一座接一座冒出來
        a = i * TAU / 6 + 0.26; var tk = clamp01((t - 0.12 - i * 0.07) / 0.18) * Math.min(1, left / 0.35), im = tomb([0, 1, 3, 2, 0, 3][i]), h = Math.round(im.height * tk); if (h < 1) continue;
        var bx = Math.round(x + Math.cos(a) * r * 0.8), by = Math.round(y + Math.sin(a) * r * 0.8); g.globalAlpha = 0.45 * fade; g.fillStyle = INK; g.fillRect(bx - 7, by - 1, 15, 3); g.globalAlpha = 1; g.drawImage(im, 0, 0, im.width, h, bx - (im.width >> 1), by - h, im.width, h);
      }
      var rk = ease(clamp01(t / 0.45)), ah = Math.round(ALT_H * rk), jig = rk < 1 ? ((Math.random() * 3) | 0) - 1 : 0;       // 祭壇從土裡升上來：只露出上面那一截
      g.globalAlpha = 1; if (ah > 0) g.drawImage(altar(), 0, 0, ALT_W, ah, X - ALT_X + jig, Y - ALT_Y + ALT_H - ah, ALT_W, ah);
      if (rk >= 1) { g.globalAlpha = 0.9; g.fillStyle = Math.floor(now * 9) & 1 ? G[1] : G[2]; g.fillRect(X - 5, Y - 5, 2, 2); g.fillRect(X + 3, Y - 5, 2, 2); }      // 大骷髏眼窩裡的火
      var s = clamp01(t / 0.3) * fade, boost = t < 1.4 ? 1 - t / 1.4 : 0;                                              // 魂火：從頭頂和兩側竄出來（和祭壇同一層，站在旁邊的人不會被蓋住）
      g.globalAlpha = 0.35 * s; g.fillStyle = FIRE[3]; halo(g, x, y - 26, 20 + 5 * boost);
      g.globalAlpha = 0.95 * s; flame(g, x - 1, y - 16, 26 + 18 * boost + 3 * Math.sin(now * 5), 5 + 2 * boost, now, 1);
      g.globalAlpha = 0.8 * s; flame(g, x - 9, y - 12, 10, 2, now, 2); flame(g, x + 8, y - 12, 11, 2, now, 4); flame(g, x - 19, y - 6, 7, 1.4, now, 5); flame(g, x + 19, y - 6, 7, 1.4, now, 7);
      return;
    }
    if (!up) { g.globalAlpha = 0.8; flame(g, x, y + 1, 4 + 12 * k, 1 + 1.8 * k, now, 0); return; }
    // 沖天的魂火：蓋在人身上的只有一條很窄、很淡的火柱
    s = clamp01(t / 0.3) * fade; boost = t < 1.4 ? 1 - t / 1.4 : 0; var H = 80 + 60 * boost, pw;
    for (var l2 = 0; l2 < 2; l2++) { g.fillStyle = l2 ? G[1] : G[3]; for (i = 0; i < H; i++) { g.globalAlpha = (l2 ? 0.16 : 0.13) * s * (1 - i / H) * (1 + boost); pw = (l2 ? 1 : 4) + 2 * boost + Math.sin(now * 6 - i * 0.18) * 1.6 - i / H * 3; if (pw > 0) g.fillRect(Math.round(x - pw + Math.sin(now * 3 - i * 0.07) * 2), Y - 24 - i, Math.round(pw * 2) + 1, 1); } }
  }

  // 死亡風暴
  function zoneStorm(g, z, now, top, low, left, age) {
    var x = z.x, y = z.y, grow = Math.min(1, 0.3 + age / 0.35), sf = Math.min(1, left / 0.5), Rr = z.r * grow, dur = Math.max(0.1, z.until - z.born), k = clamp01(age / dur), i, j, a, d, n, seed = (z.id || 0) * 7;
    if (!top) {
      RS.zone('cstorm' + (z.id || x + ',' + y), z.until, now, [['pool', { x: x, y: y, r: z.r * 0.8, m: 'ash', dim: 1.3, al: 0.7, t: 1.6 }], ['ring', { x: x, y: y, r: z.r * 0.95, th: 9, m: 'ash', dim: 1.3, al: 0.7, t: 1.3 }]]);      // V0.31
      var tex = blightTex(z.r, 6, 1);                 // 範圍內的地面逐漸枯黑
      g.globalAlpha = 0.25 + 0.6 * Math.min(1, k * 1.5); if (grow < 1) { g.drawImage(tex, x - Rr - 1, y - Rr - 1, Rr * 2 + 2, Rr * 2 + 2); } else g.drawImage(tex, Math.round(x) - z.r - 1, Math.round(y) - z.r - 1);
      g.globalAlpha = 0.9 * sf;                        // 邊界：一圈轉動的虛線，清清楚楚
      n = Math.round(z.r * TAU / 1.5); for (i = 0; i < n; i++) { if (((i + ((now * 40) | 0)) % 9) > 5) continue; a = i / n * TAU; g.fillStyle = i % 2 ? G[2] : G[3]; px(g, x + Math.cos(a) * Rr, y + Math.sin(a) * Rr); }
      for (i = 0; i < 6; i++) { a = i * TAU / 6 - now * 0.9; g.drawImage(tiny(1, false), Math.round(x + Math.cos(a) * Rr) - 2, Math.round(y + Math.sin(a) * Rr) - 2); }
      for (j = 0; j < (low ? 1 : 2); j++) {            // 往裡捲的霧臂：粗的一層慢、細而亮的一層快
        g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(now * (j ? 2.7 : 1.5) + seed); g.scale(grow, grow); g.globalAlpha = (j ? 0.75 : 0.95) * sf; g.drawImage(swirl(z.r, j), -z.r, -z.r); g.restore();
      }
      for (i = 0; i < (low ? 3 : 7); i++) {            // 哀嚎的亡魂：被風捲著繞圈，一下濃一下淡，身後拖著霧（在人的下面）
        a = i * TAU / 7 * (i & 1 ? 1 : 1.07) + now * (1.15 + 0.1 * (i % 3)); d = Rr * (0.36 + 0.17 * (i % 4) + 0.05 * Math.sin(now * 1.7 + i * 2)); var wx = x + Math.cos(a) * d, wy = y + Math.sin(a) * d;
        for (n = 1; n < 5; n++) { g.globalAlpha = 0.34 * sf * (1 - n / 5); var wp = puff(1, 0); g.drawImage(wp, Math.round(x + Math.cos(a - n * 0.13) * d) - 7, Math.round(y + Math.sin(a - n * 0.13) * d) - 7); }
        g.globalAlpha = (0.75 + 0.25 * Math.sin(now * 3 + i * 1.9)) * sf; g.drawImage(wraith(Math.floor(now * 5 + i) & 1), Math.round(wx) - 6, Math.round(wy) - 12);
      }
      var tp = (age % Math.max(0.1, z.p1)) / Math.max(0.1, z.p1);                                                       // 每一跳一圈波紋
      g.globalAlpha = 0.5 * (1 - tp) * sf; g.fillStyle = G[2]; pring(g, x, y, Rr * (0.25 + 0.75 * tp));
      return;
    }
    n = low ? 16 : 34;                                 // 一圈圈捲著的風痕：細線，越靠近中間轉得越快
    for (i = 0; i < n; i++) {
      var h0 = hash(i, seed), h1 = hash(i, seed + 3), fr = 0.14 + 0.86 * h0; a = h1 * TAU + now * (1.5 + 2.4 * (1 - fr)); d = Rr * fr + Math.sin(now * 3 + i) * 2; var len = 0.16 + 0.26 * hash(i, 8), a1 = a - len;
      g.globalAlpha = (0.3 + 0.35 * hash(i, 4)) * sf; g.fillStyle = i % 4 === 0 ? G[0] : (i % 2 ? G[2] : G[4]); pline(g, x + Math.cos(a1) * d, y + Math.sin(a1) * d * 0.94 - 2, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.94 - 2);
    }
    for (i = 0; i < (low ? 6 : 14); i++) {             // 骨片：翻著跟風轉
      a = hash(i, seed + 11) * TAU + now * (1.7 + hash(i, 12)); d = Rr * (0.25 + 0.7 * hash(i, 13)); var bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d * 0.94 - 5 - 3 * Math.sin(now * 5 + i), fl = Math.floor(now * 9 + i) & 3;
      g.globalAlpha = 0.95 * sf; g.fillStyle = INK; px(g, bx, by + 1, 3, 1); g.fillStyle = i % 3 ? B[1] : B[0]; if (fl === 0) px(g, bx, by, 3, 1); else if (fl === 2) px(g, bx + 1, by - 1, 1, 3); else { px(g, bx, by + (fl === 1 ? 1 : -1)); px(g, bx + 1, by); px(g, bx + 2, by + (fl === 1 ? -1 : 1)); }
    }
  }

  // 死亡鐘盤
  function scythe(g, x, y, R0, a, col, colD) {        // 主指針：一把鐮刀，柄從中心伸出去，刀刃往回彎
    var c = Math.cos(a), s = Math.sin(a), i, L = R0 * 0.66, e, X0 = Math.round(x), Y0 = Math.round(y), u, v, b = Math.ceil(L + 10), sw = 0.86;
    // 刀刃：在 (角度, 半徑) 上是一片越來越窄、越來越往內彎的月牙。只掃刀刃會落在的那一塊
    var a0 = a - sw, ax = Math.min(c * L, Math.cos(a0) * L, Math.cos(a - sw / 2) * b) - 10, bx = Math.max(c * L, Math.cos(a0) * L, Math.cos(a - sw / 2) * b) + 10, ay = Math.min(s * L, Math.sin(a0) * L, Math.sin(a - sw / 2) * b) - 10, by = Math.max(s * L, Math.sin(a0) * L, Math.sin(a - sw / 2) * b) + 10;
    for (v = Math.floor(ay); v <= by; v++) for (u = Math.floor(ax); u <= bx; u++) {
      var d = Math.sqrt(u * u + v * v); if (d < L * 0.72 || d > b) continue;
      var k = Math.atan2(u * s - v * c, u * c + v * s) / sw; if (k < -0.05 || k > 1.04) continue;                           // 0 = 接在柄上、1 = 刀尖
      var kk = clamp01(k), r0 = L - 1 - 11 * kk * kk, w = 8.5 * Math.pow(1 - kk, 0.55) * Math.min(1, 0.55 + kk * 3), t = d - r0;
      if (t < -1.2 || t > w + 1.2) continue;
      g.fillStyle = t < 0 || t > w || k < 0 || k > 1 ? INK : (t < 1.3 ? B[0] : (t < w * 0.55 ? colD : B[3])); g.fillRect(X0 + u, Y0 + v, 1, 1);
    }
    for (e = -2; e <= 2; e++) { g.fillStyle = Math.abs(e) === 2 ? INK : (e < 0 ? col : colD); pline(g, x - c * 12 - s * e, y - s * 12 + c * e, x + c * (L + 3) - s * e, y + s * (L + 3) + c * e); }
    g.fillStyle = B[3]; for (i = 1; i < 6; i++) pline(g, x + c * L * i / 6 - s, y + s * L * i / 6 + c, x + c * L * i / 6 + s, y + s * L * i / 6 - c);      // 柄上一節一節的脊骨
    g.fillStyle = INK; pdisc(g, x, y, 5); g.fillStyle = B[2]; pdisc(g, x, y, 4); g.fillStyle = INK; pdisc(g, x, y, 2);
  }
  function zoneDoom(g, z, now, top, low, left, age) {
    var x = z.x, y = z.y, r = z.r, dur = Math.max(0.1, z.until - z.born), total = Math.max(0.1, z.p1 || dur), k = clamp01(1 - left / total), ap = Math.min(1, age / 0.45), X = Math.round(x), Y = Math.round(y), i, a;
    var sec = Math.max(0, Math.ceil(left - 1e-3)), frac = left - Math.floor(left), beat = frac > 0.8 ? (frac - 0.8) / 0.2 : 0, last = left < 1;
    if (top) return;                                    // 整個鐘盤都畫在人的下面
    skyWant = Math.max(skyWant, (0.1 + 0.26 * k) * (seen(x, y) ? 1 : 0));
    // 指針追著剩下的時間走：每一秒一頓；倒數被縮短時猛地往前跳、抖一下
    var H = hands[z.id] || (hands[z.id] = { a: 0, t: now, kick: 0 }), dt = Math.min(0.1, Math.max(0, now - H.t)); H.t = now;
    H.a += (k - H.a) * Math.min(1, dt * (H.kick > 0 ? 26 : 12)); H.kick = Math.max(0, H.kick - dt * 3);
    var ha = -Math.PI / 2 + H.a * TAU + (H.kick > 0 ? Math.sin(now * 60) * 0.05 * H.kick : 0);
    g.globalAlpha = (0.2 + 0.18 * k) * ap; g.fillStyle = INK; pdisc(g, x, y, r * ap);
    g.globalAlpha = 0.3 * ap; g.fillStyle = G[5]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.66, -Math.PI / 2, ha); g.closePath(); g.fill();                  // 已經走過的那一塊
    g.globalAlpha = (0.8 + 0.2 * beat) * ap; var face = clockFace(r);
    if (ap < 1) g.drawImage(face, x - (r + 6) * ap, y - (r + 6) * ap, face.width * ap, face.height * ap); else g.drawImage(face, X - r - 6, Y - r - 6);
    g.globalAlpha = 0.95 * ap; g.fillStyle = last && (Math.floor(now * 10) & 1) ? '#ffffff' : (beat > 0.5 ? G[0] : G[1]); pring(g, x, y, r * ap); g.fillStyle = G[3]; pring(g, x, y, r * ap - 1);            // 範圍的邊：最亮的一道
    if (ap >= 1) {
      g.globalAlpha = 0.75; a = -Math.PI / 2 + H.a * TAU * 5; g.fillStyle = INK; pline(g, x + 1, y + 1, x + Math.cos(a) * r * 0.5 + 1, y + Math.sin(a) * r * 0.5 + 1); g.fillStyle = G[2]; pline(g, x - Math.cos(a) * 8, y - Math.sin(a) * 8, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5);      // 快的那一根
      g.globalAlpha = 0.95; scythe(g, x, y, r, ha, B[1], B[2]);
      g.globalAlpha = 0.95; R.digit(g, x, y + r * 0.27, Math.min(9, sec), 5 + (beat > 0.3 ? 1 : 0), last && (Math.floor(now * 14) & 1) ? '#ffffff' : (beat > 0.3 ? B[0] : B[1]), INK);      // 還剩幾秒：刻在地上，站在上面的人不會被蓋住
      for (i = 0; i < 12; i++) if (H.a * 12 >= i) { a = -Math.PI / 2 + i * TAU / 12; var tx = x + Math.cos(a) * (r - 2), ty = y + Math.sin(a) * (r - 2); g.globalAlpha = 0.3; g.fillStyle = G[3]; halo(g, tx, ty - 3, 7); g.globalAlpha = 0.95; flame(g, tx, ty + 3, i % 3 ? 11 : 15, i % 3 ? 2.4 : 3.2, now, i * 1.7); }            // 走過的刻度一個一個點起魂火
    }
    if (left < 1.1) { var pk = 1 - left / 1.1; g.globalAlpha = 0.34 * pk; var im = skull(168, 0, false); g.drawImage(im, X - 84, Math.round(Y - 104 - 34 * (1 - pk))); }                                  // 最後一秒：天上的骷髏慢慢浮現
  }
  // 骷髏虛影：從天上俯身壓下來（往下沉、變小一點），張開嘴，然後散成灰。大部分畫在人的下面，蓋在人身上的只有很淡的一層
  function drawPhantom(g, o, top) {
    var t = o.age, dn = clamp01(t / 0.16), W = t < 0.05 ? 168 : (t < 0.11 ? 160 : 150), op = t < 0.16 ? 0 : (t < 0.24 ? 0.12 : 0.26), im = skull(W, op, false), k = clamp01((t - 0.55) / 0.9), y = o.y - 104 * (W / 168) + 14 * dn * dn;
    if (top) { if (t > 0.6) return; g.globalAlpha = 0.13 * (1 - t / 0.6); g.drawImage(im, Math.round(o.x - W / 2), Math.round(y)); return; }
    g.globalAlpha = (t < 0.16 ? 0.34 + 0.4 * dn : 0.74 - 0.3 * k); dissolve(g, im, 0, 0, im.width, im.height, Math.round(o.x - W / 2), Math.round(y), k);
    if (t > 0.1 && t < 0.9) { g.globalAlpha = 0.9 * (1 - k); flame(g, o.x - W * 0.2, y + W * 0.62, 16, 5, FX.time, 1); flame(g, o.x + W * 0.2, y + W * 0.62, 16, 5, FX.time, 3); }                     // 眼窩裡的火
  }
  // 倒數的數字：3×5 的像素字，s 倍大，外面一圈框
  var DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111'];
  R.digit = function (g, cx, cy, d, s, col, ol) {
    var b = DIG[d] || DIG[0], x0 = Math.round(cx - 1.5 * s), y0 = Math.round(cy - 2.5 * s), i, p, r;
    for (p = 0; p < 2; p++) { g.fillStyle = p ? col : ol; for (i = 0; i < 15; i++) if (b.charAt(i) === '1') { r = p ? 0 : 1; g.fillRect(x0 + (i % 3) * s - r, y0 + ((i / 3) | 0) * s - r, s + 2 * r, s + 2 * r); } }
  };
})();
