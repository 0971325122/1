/*
 * PIXEL ARENA V0.55 - 選角畫面的全螢幕背景（640×360）
 *
 * 第一批先用「放大的角色圖」：俯視的角色站在一圈光裡，地板從正上方看，跟角色圖同一個角度。之後的批次會一個一個換成平視的動畫。
 * 光和地板的畫法照 public/js/tableau.js 那一套：整個畫面共用一條 12 階的低彩度色階、4×4 網點、四周壓暗；左右特別暗，介面疊在上面才看得清楚。
 *
 * 角色圖用事先畫好的 public/art/pick.png（tools/pick-art.js 產生）；載不到、或角色換了別的樣子（環繞世界之蛇的俯視）才當場算。
 *
 *   load(f)          載入那張圖，好了（或失敗了）叫 f
 *   face(canvas, id) 畫頭像
 *   still(id)        這個角色的畫面（canvas，算過的留著，最多 KEEP 張）
 *   ready(id)        算過了沒有
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var W = 640, H = 360, KEEP = 24, STEPS = 11;
  var CX = 320, CY = 166, MAXW = 250, MAXH = 226;      // 角色的中心、最多多大：手機橫拿上下會各裁掉一條，下面還有一排按鈕
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });
  var cache = {}, order = [], tmp = null;

  function clamp(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function mk() { var c = document.createElement('canvas'); c.width = W; c.height = H; return c; }
  function hash(x, y) { var h = Math.imul(x * 374761393 + y * 668265263 | 0, 1274126177); h ^= h >>> 15; return ((Math.imul(h, 2246822519) ^ (h >>> 13)) >>> 0) / 4294967296; }
  // 一條色階：接近黑 → 壓低彩度的主色 → 偏白
  function ramp(tone) {
    var t = rgb(tone), g = t[0] * 0.3 + t[1] * 0.59 + t[2] * 0.11, o = [], i, k;
    t = t.map(function (v) { return g + (v - g) * 0.72; });
    for (i = 0; i <= STEPS; i++) {
      k = i / STEPS;
      o.push(t.map(function (v, n) {
        var lo = [7, 6, 11][n], hi = 236 + (v - g) * 0.12;
        return Math.max(0, Math.min(255, Math.round(k < 0.62 ? lo + (v - lo) * Math.pow(k / 0.62, 1.25) : v + (hi - v) * (k - 0.62) / 0.38)));
      }));
    }
    return o;
  }
  // ---- 事先畫好的角色圖
  var sheet = null, state = 0, waits = [];           // state：0 還沒載、1 載入中、2 好了、3 載不到
  function load(f) {
    var A = PA.PickArt; if (!A) state = 3;
    if (state >= 2) { if (f) f(); return; }
    if (f) waits.push(f); if (state) return;
    state = 1; sheet = new window.Image();
    sheet.onload = function () { state = 2; waits.splice(0).forEach(function (q) { q(); }); };
    sheet.onerror = function () { state = 3; waits.splice(0).forEach(function (q) { q(); }); };
    sheet.src = A.url;
  }
  function baked(id) { var a = state === 2 && PA.PickArt.at[id]; return a && !(id === 'serpent' && PA.Settings.data.serpentView === 'top') ? a : null; }
  function scaleOf(w, h) { return Math.max(1, Math.min(8, Math.floor(Math.min(MAXW / w, MAXH / h)))); }
  // 角色圖一個像素畫成幾個：先照原本的大小畫一次，量出實際佔多大
  function measure(id) {
    var c = tmp || (tmp = mk()), g = c.getContext('2d', { willReadFrequently: true }), d, x, y, x0 = W, y0 = H, x1 = -1, y1 = -1;
    g.clearRect(0, 0, W, H); PA.Sprites.drawChar(c, id, 0, 0, 2, 0, 1);
    d = g.getImageData(0, 0, W, H).data;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 120) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return { k: 5, dx: 0, dy: 0 };
    var k = scaleOf(x1 - x0 + 1, y1 - y0 + 1);
    return { k: k, dx: Math.round(((x0 + x1 + 1) / 2 - W / 2) * k), dy: Math.round(((y0 + y1 + 1) / 2 - H / 2) * k) };
  }
  // 地板：石板的大小跟著角色圖的倍率，看起來才是同一個世界；中間一圈光從上面照下來
  function floor(g, tone, k) {
    var im = g.createImageData(W, H), d = im.data, R = ramp(tone), T = 16 * k, x, y, i = 0;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++, i += 4) {
      var u = x - CX + T / 2 + T * 8, v = y - CY + T / 2 + T * 8, tx = Math.floor(u / T), ty = Math.floor(v / T), fx = u - tx * T, fy = v - ty * T;
      var px = Math.floor(u / k), py = Math.floor(v / k), n = hash(tx, ty), l = 0.5 + (n - 0.5) * 0.12 + (hash(px, py) - 0.5) * 0.05;
      if (fx < k || fy < k) l *= 0.5;                                      // 縫
      else if (fx < k * 2 || fy < k * 2) l *= 1.16;                       // 受光的邊
      else if (fx >= T - k || fy >= T - k) l *= 0.82;
      var a = (x - CX) / 178, b = (y - CY) / 150, q = Math.sqrt(a * a + b * b);
      var side = clamp(1.25 - Math.abs(x - CX) / 268);                     // 左右留暗
      l *= 0.07 + 1.12 * Math.pow(clamp(1.12 - q), 1.5) + 0.12 * side;
      var c = R[Math.min(STEPS, Math.floor(clamp(l) * STEPS + BAYER[(y & 3) * 4 + (x & 3)]))];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }
  function build(id) {
    var c = mk(), g = c.getContext('2d'), s, m = { k: 5, dx: 0, dy: 0 }, a = baked(id);
    g.imageSmoothingEnabled = false;
    if (a) { var b = a.b, k = scaleOf(b[2], b[3]); floor(g, PA.PickInfo.get(id).tone, k); g.drawImage(sheet, b[0], b[1], b[2], b[3], Math.round(CX - b[2] * k / 2), Math.round(CY - b[3] * k / 2), b[2] * k, b[3] * k); return c; }
    s = mk();
    try { m = measure(id); } catch (e) { /* 量不到就用預設的大小 */ }
    floor(g, PA.PickInfo.get(id).tone, m.k);
    try { PA.Sprites.drawChar(s, id, 0, 0, 2, 0, m.k); g.drawImage(s, CX - W / 2 - m.dx, CY - H / 2 - m.dy); } catch (e) { /* 畫不出來就只有地板 */ }
    return c;
  }
  PA.PickStage = {
    W: W, H: H, load: load,
    get waiting() { return state < 2; },               // 角色圖還沒載好：先不要畫（不然會當場去算）
    face: function (c, id) {
      var a = baked(id), n = PA.PickArt ? PA.PickArt.face : 26, g; if (!a) { PA.Sprites.drawIcon(c, 'char', id); return; }
      g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, c.width, c.height); g.drawImage(sheet, a.f[0], a.f[1], n, n, 0, 0, c.width, c.height);
    },
    ready: function (id) { return !!cache[id]; },
    still: function (id) {
      var i = order.indexOf(id); if (i >= 0) order.splice(i, 1);
      order.push(id);
      if (!cache[id] && !baked(id) && PA.Packs && !PA.Packs.hasChar(PA.CHARACTERS.get(id).idx)) { PA.Packs.ready(PA.Packs.ofChar(PA.CHARACTERS.get(id).idx), function () {}); return build(id); }      // 沒有事先畫好的圖、程式也還沒載（測試用角色）：先只有地板，不留著
      if (!cache[id]) { cache[id] = build(id); while (order.length > KEEP) delete cache[order.shift()]; }
      return cache[id];
    },
    // 角色圖換了樣子（環繞世界之蛇的站立／俯視）：重算
    drop: function () { cache = {}; order = []; }
  };
})();
