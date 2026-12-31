/*
 * PIXEL ARENA - 獵犬的角色圖（V0.64，角色資料 look.head = 'hound'；角色「獵犬」，正子腦步兵戰車 A-01）
 *
 * 俯視角（從正上方看）、程式產生、沒有外部圖片。造型是自己設計的：深灰色的履帶式步兵戰車——兩條履帶、斜面的車頭、後艙的艙蓋、
 * 車尾的斜坡門；車身上漆著「A-01」和一個白色的狼頭；綠色的識別燈在車頭兩角、車身兩側、車尾兩角和砲塔上。
 * 砲塔另外一張：八角形的砲塔、長砲管、左側一個四聯裝的飛彈莢艙、前面兩側各三管煙霧彈發射器。
 *
 * **車身和砲塔分開畫、分開轉**：車身照車頭方向、砲塔照準心方向，各有 ANG 個角度。先畫一張朝右的原圖，再轉到每一個角度——
 * 每個點取九個取樣裡最多的那個顏色（不是把圖拉伸或模糊），轉完再描一圈黑框，所以每個角度都是乾淨的像素圖。
 * 車身另外有：後門四格（關著、開三分之一、三分之二、全開——斜坡板一格一格放下來，露出裡面亮著綠燈的後艙）、履帶三格（履帶紋路往後跑）、
 * 殘骸（燒黑、砲塔歪掉）。識別燈、發射管是空是滿不畫在圖上，由 public/js/kennel.js 照 LIGHTS、TUBES 的位置另外點上去（燈會閃、會一盞一盞滅掉）。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：
 *   PA.Hound.build(look)   大廳、頭像、圖鑑用的圖集（格式和 PA.Tall.build() 一樣）：64×64 的格子、8 個方向、2 個姿勢，車身和砲塔朝同一邊
 *   PA.Hound.hull(look, 第幾個角度, 後門 0 ~ 3, 履帶 0 ~ 2, 殘骸)   { w, h, ax, ay, data（RGBA）}
 *   PA.Hound.turret(look, 第幾個角度, 殘骸)                          { w, h, ax, ay, data }
 *   PA.Hound.at(車頭方向, 沿著車身往前, 往右)   車身上的一個點在畫面上偏移多少 [dx, dy]
 *   LIGHTS / TUBES / PIVOT / MUZZLE / POD / REAR：燈、發射管、砲塔的軸、砲口、飛彈莢艙、車尾門口的位置（車身或砲塔自己的座標：f 往前、r 往右，原點在中心／軸）
 * 方向：角度 = 第幾個 × (360° / ANG)，0 = 朝右，順時針（和遊戲的座標一樣，y 往下）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.Hound = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ANG = 48, TAU = Math.PI * 2, CELL = 64, AX = 32, AY = 32, LIFT = 12, RING = 30, POSES = 2;
  var HW = 52, HH = 26;                 // 車身原圖（朝右）：長 52、寬 26
  var TW = 50, TH = 26, TPX = 13, TPY = 13;      // 砲塔原圖：軸在 (13, 13)，砲口在 x = 47
  var PIVOT = [-1, 0];                  // 砲塔的軸在車身中心往後 1 px
  var MUZZLE = 35, POD = [1, -10];       // 砲口離軸多遠；飛彈莢艙（砲塔左邊）
  var REAR = 26;                        // 車尾離中心多遠（斜坡門從這裡往後放）
  // 識別燈（車身的座標 [f, r]；最後一盞在砲塔上，座標是砲塔的）：車頭左右、兩側、車尾左右、砲塔
  var LIGHTS = [{ f: 22, r: -9 }, { f: 22, r: 9 }, { f: 1, r: -9 }, { f: 1, r: 9 }, { f: -22, r: -8 }, { f: -22, r: 8 }, { f: -4, r: 3, turret: true }];
  // 煙霧彈發射管（車身的座標，在車頭兩側的側裙上）：左邊三管、右邊三管，各自從前面那一管開始射
  var TUBES = [[16, -10], [13, -10], [10, -10], [16, 10], [13, 10], [10, 10]];

  // ---------------------------------------------------------------- 顏色
  function hex(s) { return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]; }
  function mul(c, k) { return [Math.round(Math.min(255, c[0] * k)), Math.round(Math.min(255, c[1] * k)), Math.round(Math.min(255, c[2] * k))]; }
  function mix(a, b, k) { return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)]; }
  // 調色盤的編號（0 = 透明）
  var O = 1, TR0 = 2, TR1 = 3, SK = 4, A0 = 5, A1 = 6, A2 = 7, A3 = 8, LN = 9, TU0 = 10, TU1 = 11, TU2 = 12, BR = 13, BR2 = 14, WH = 15, GL = 16, IN0 = 17, IN1 = 18, RP0 = 19, RP1 = 20, POD0 = 21, GRL = 22, NPAL = 23;
  function paletteOf(look, wreck) {
    var arm = hex(look.coat || '#4b4e57'), armD = hex(look.lining || '#33353d'), tur = hex(look.vest || '#5e626d'), seam = hex(look.vestTrim || '#2a2c33'), trk = hex(look.skin || '#23252b'), brl = hex(look.hair || '#1a1b20'), grn = hex(look.accent || '#5cff7a'), W = [255, 255, 255];
    var P = new Array(NPAL);
    P[O] = [20, 18, 28]; P[TR0] = mul(trk, 0.82); P[TR1] = mix(trk, W, 0.16); P[SK] = mul(armD, 1.12);
    P[A0] = armD; P[A1] = arm; P[A2] = mix(arm, W, 0.13); P[A3] = mix(arm, W, 0.3); P[LN] = seam;
    P[TU0] = mul(tur, 0.62); P[TU1] = mix(tur, W, 0.08); P[TU2] = mix(tur, W, 0.3); P[BR] = brl; P[BR2] = mix(brl, W, 0.22);
    P[WH] = [222, 226, 233]; P[GL] = mul(grn, 0.55); P[IN0] = [16, 22, 20]; P[IN1] = mix([16, 22, 20], grn, 0.32); P[RP0] = mix(arm, W, 0.22); P[RP1] = mul(arm, 0.8); P[POD0] = mul(tur, 0.55); P[GRL] = mul(armD, 0.7);
    if (wreck) for (var i = 1; i < NPAL; i++) { var c = P[i], g = (c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2) * 0.52; P[i] = [Math.round(g + 7), Math.round(g + 3), Math.round(g)]; }      // 燒黑：偏暖的深灰
    return P;
  }

  // ---------------------------------------------------------------- 原圖（朝右）
  function grid(w, h) { return { w: w, h: h, d: new Uint8Array(w * h) }; }
  function R(G, x, y, w, h, c) { for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < G.w && j < G.h) G.d[j * G.w + i] = c; }
  var FONT = { A: ['.#.', '#.#', '###', '#.#', '#.#'], '-': ['...', '...', '###', '...', '...'], 0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'] };
  function text(G, x, y, s, c) { for (var k = 0; k < s.length; k++) { var f = FONT[s[k]]; for (var j = 0; j < 5; j++) for (var i = 0; i < 3; i++) if (f[j][i] === '#') R(G, x + k * 4 + i, y + j, 1, 1, c); } }
  // 狼頭（從正面看的剪影，6×6）
  var WOLF = ['#....#', '##..##', '######', '.####.', '.#..#.', '..##..'];
  /*
   * 車身。door 0 ~ 3 = 後門開了幾格：斜坡板從車尾往後放（原圖往左多留 10 px 給它），露出後艙。tread 0 ~ 2 = 履帶紋路的位置
   * 原圖的大小是 (10 + 52) × 26，車身從 x = 10 開始。
   */
  var PADL = 10;
  function hullArt(door, tread, wreck) {
    var G = grid(PADL + HW, HH), X = PADL, i, j;
    // 履帶：上下各 4 px，兩頭削圓
    for (j = 0; j < 2; j++) {
      var y0 = j ? 22 : 0;
      R(G, X + 1, y0, 50, 4, TR0); R(G, X, y0 + 1, 52, 2, TR0);
      for (i = (wreck ? 1 : tread); i < 51; i += 3) R(G, X + 1 + i, y0, 1, 4, TR1);
      R(G, X, y0 + 1, 1, 2, TR0);
      R(G, X + 6, j ? 22 : 2, 39, 2, SK);                // 側裙蓋住履帶靠裡面的一半
    }
    // 車體
    R(G, X + 2, 4, 47, 18, A1);
    R(G, X + 2, 4, 47, 1, A0); R(G, X + 2, 21, 47, 1, A0); R(G, X + 2, 4, 1, 18, A0);      // 四周暗一階：轉到哪個方向看起來都一樣
    R(G, X + 4, 6, 36, 14, A2);                          // 車頂的平面亮一階
    R(G, X + 16, 5, 19, 16, A1);                         // 砲塔底下那一段暗回去：砲塔才跳得出來
    // 車頭的斜面：越往前越窄，最前面一條最亮
    R(G, X + 41, 5, 5, 16, A2); R(G, X + 46, 6, 3, 14, A3); R(G, X + 49, 7, 2, 12, A2); R(G, X + 51, 9, 1, 8, A1);
    R(G, X + 40, 5, 1, 16, LN);                          // 車頂和斜面的接縫
    R(G, X + 46, 6, 1, 14, A3);
    // 車頂的接縫、艙蓋
    R(G, X + 15, 5, 1, 16, LN); R(G, X + 3, 12, 12, 1, LN);
    R(G, X + 5, 6, 8, 5, A1); R(G, X + 5, 6, 8, 1, LN); R(G, X + 5, 10, 8, 1, LN); R(G, X + 5, 6, 1, 5, LN); R(G, X + 12, 6, 1, 5, LN);      // 後艙左邊的艙蓋
    // 引擎的格柵（車頭右邊）
    for (i = 0; i < 4; i++) R(G, X + 32 + i * 2, 15, 1, 5, GRL);
    // 砲塔的座圈
    for (j = -8; j <= 8; j++) for (i = -8; i <= 8; i++) { var d2 = i * i + j * j; if (d2 <= 68 && d2 >= 46) R(G, X + 25 + i, 13 + j, 1, 1, LN); }
    R(G, X + 8, 2, 11, 2, A0); R(G, X + 8, 22, 11, 2, A0);      // 發射管的座（管口由 kennel.js 點上去）—— 注意原圖的 x 是從車尾算的：f = x − 26
    R(G, X + 34, 2, 10, 2, A0); R(G, X + 34, 22, 10, 2, A0);
    // 塗裝：車尾右邊「A-01」，車頭左邊的狼頭
    text(G, X + 3, 15, 'A-01', WH);
    for (j = 0; j < 6; j++) for (i = 0; i < 6; i++) if (WOLF[j][i] === '#') R(G, X + 34 + i, 6 + j, 1, 1, WH);
    // 車尾：門框
    R(G, X, 6, 2, 14, A0); R(G, X, 7, 1, 12, LN);
    if (door > 0) {
      // 門開了：後艙露出來（暗的艙內、亮著綠燈、兩排座位），斜坡板一格一格往後放
      var len = [0, 3, 6, 9][door];
      R(G, X, 7, 3, 12, IN0); R(G, X + 1, 8, 2, 10, IN1); R(G, X + 2, 8, 1, 2, GL); R(G, X + 2, 16, 1, 2, GL);
      R(G, X - len, 7, len, 12, RP0); R(G, X - len, 7, len, 1, RP1); R(G, X - len, 18, len, 1, RP1); R(G, X - len, 7, 1, 12, RP1);
      for (i = 2; i < len; i += 2) R(G, X - i, 9, 1, 8, RP1);      // 止滑的橫紋
    }
    if (wreck) { R(G, X + 20, 8, 9, 9, IN0); R(G, X + 22, 10, 5, 5, O); R(G, X + 30, 16, 6, 3, IN0); R(G, X + 8, 13, 4, 3, IN0); }      // 燒穿的洞
    return G;
  }
  // 砲塔（軸在 (TPX, TPY)，朝右）
  function turretArt(wreck) {
    var G = grid(TW, TH), i, j, cx = TPX, cy = TPY;
    // 八角形的本體：後面削兩個角，前面收成一個楔形接砲盾
    var span = function (j) { var a = Math.abs(j); return a <= 4 ? [-9, 10] : a === 5 ? [-9, 9] : a === 6 ? [-8, 7] : a === 7 ? [-7, 5] : [-5, 3]; };
    for (j = -8; j <= 8; j++) { var sp = span(j); R(G, cx + sp[0], cy + j, sp[1] - sp[0] + 1, 1, TU1); }
    for (j = -8; j <= 8; j++) { var s2 = span(j); R(G, cx + s2[0], cy + j, 1, 1, TU0); R(G, cx + s2[1], cy + j, 1, 1, TU0); }
    R(G, cx - 5, cy - 8, 9, 1, TU0); R(G, cx - 5, cy + 8, 9, 1, TU0);
    R(G, cx - 6, cy - 5, 14, 11, TU2);                   // 砲塔頂亮一階
    R(G, cx - 6, cy - 5, 14, 1, LN); R(G, cx - 6, cy + 5, 14, 1, LN); R(G, cx + 7, cy - 5, 1, 11, LN);
    // 艙蓋（左後）、車長的觀測儀（右後）
    R(G, cx - 5, cy - 4, 5, 4, TU1); R(G, cx - 5, cy - 4, 5, 1, LN); R(G, cx - 5, cy - 1, 5, 1, LN); R(G, cx - 5, cy - 4, 1, 4, LN); R(G, cx - 1, cy - 4, 1, 4, LN);
    R(G, cx - 5, cy + 1, 5, 4, TU0); R(G, cx - 4, cy + 2, 3, 2, BR);
    R(G, cx + 2, cy - 3, 4, 2, TU1); R(G, cx + 2, cy + 2, 4, 2, TU1);      // 砲塔頂前面的兩塊附加裝甲
    if (wreck) { R(G, cx + 11, cy, 12, 2, BR); R(G, cx - 2, cy - 2, 5, 5, IN0); return G; }      // 殘骸：砲管斷了、頂上燒穿
    // 砲盾和砲管：砲管三個像素粗（上面一條反光），砲口制退器再寬一點
    R(G, cx + 9, cy - 3, 3, 7, TU0); R(G, cx + 9, cy - 2, 2, 5, TU1);
    R(G, cx + 12, cy - 1, 23, 3, BR); R(G, cx + 12, cy - 1, 23, 1, BR2);
    R(G, cx + 30, cy - 2, 5, 5, BR); R(G, cx + 30, cy - 2, 5, 1, BR2); R(G, cx + 32, cy - 2, 1, 5, BR2);
    // 飛彈莢艙（左邊）：四聯裝，看得到四個管口
    R(G, cx - 5, cy - 12, 11, 4, POD0); R(G, cx - 5, cy - 12, 11, 1, TU0); R(G, cx - 5, cy - 12, 1, 4, TU0);
    for (i = 0; i < 4; i++) R(G, cx - 3 + i * 2, cy - 10, 1, 1, WH);
    R(G, cx + 6, cy - 11, 1, 2, BR);
    R(G, cx - 9, cy - 1, 1, 3, BR);                      // 天線的座
    return G;
  }

  // ---------------------------------------------------------------- 轉到某個角度
  /*
   * 把原圖 G（軸在 (px, py)）轉 ang，畫進 S×S 的格子正中間。每個點取 3×3 個取樣裡最多的那個顏色；轉完描一圈黑框。
   * 回傳調色盤編號（Uint8Array，S×S）。
   */
  function rotate(G, px, py, ang, S) {
    var out = new Uint8Array(S * S), c = Math.cos(ang), s = Math.sin(ang), h = S / 2, x, y, a, b, cnt = new Uint8Array(NPAL), seen = [], k, best, bn, sx, sy, u, v, q;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      seen.length = 0;
      for (b = 0; b < 3; b++) for (a = 0; a < 3; a++) {
        sx = x + (a + 0.5) / 3 - h; sy = y + (b + 0.5) / 3 - h;
        u = Math.floor(sx * c + sy * s + px + 0.5); v = Math.floor(-sx * s + sy * c + py + 0.5);      // 轉回原圖的座標
        q = u >= 0 && v >= 0 && u < G.w && v < G.h ? G.d[v * G.w + u] : 0;
        if (!cnt[q]) seen.push(q); cnt[q]++;
        if (a === 1 && b === 1) k = q;
      }
      best = k; bn = cnt[k];
      for (a = 0; a < seen.length; a++) { if (cnt[seen[a]] > bn) { bn = cnt[seen[a]]; best = seen[a]; } cnt[seen[a]] = 0; }
      out[y * S + x] = best;
    }
    // 描框：空的點旁邊有東西就塗黑
    var o2 = out.slice();
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      if (out[y * S + x]) continue;
      if ((x > 0 && out[y * S + x - 1]) || (x < S - 1 && out[y * S + x + 1]) || (y > 0 && out[(y - 1) * S + x]) || (y < S - 1 && out[(y + 1) * S + x])) o2[y * S + x] = O;
    }
    return o2;
  }
  function rgba(idx, P, S) { var d = new Uint8ClampedArray(S * S * 4), i, c; for (i = 0; i < S * S; i++) { c = idx[i]; if (!c) continue; d[i * 4] = P[c][0]; d[i * 4 + 1] = P[c][1]; d[i * 4 + 2] = P[c][2]; d[i * 4 + 3] = 255; } return d; }

  var HS = 80, TS = 72;                 // 車身的格子（斜坡板放下來最長 36 px）、砲塔的格子
  var cache = {};
  function keyOf(look) { return [look.coat, look.lining, look.vest, look.vestTrim, look.skin, look.hair, look.accent].join('|'); }
  function norm(a) { return ((Math.round(a) % ANG) + ANG) % ANG; }
  function hullIdx(a, door, tread, wreck) {
    var k = 'h' + a + ':' + door + ':' + tread + ':' + (wreck ? 1 : 0);
    return cache[k] || (cache[k] = rotate(hullArt(door, tread, wreck), PADL + HW / 2, HH / 2, a * TAU / ANG, HS));
  }
  function turretIdx(a, wreck) {
    var k = 't' + a + ':' + (wreck ? 1 : 0);
    return cache[k] || (cache[k] = rotate(turretArt(wreck), TPX, TPY, a * TAU / ANG, TS));
  }
  function hull(look, a, door, tread, wreck) { a = norm(a); return { w: HS, h: HS, ax: HS / 2, ay: HS / 2, data: rgba(hullIdx(a, door | 0, tread | 0, !!wreck), paletteOf(look, wreck), HS) }; }
  function turret(look, a, wreck) { a = norm(a); return { w: TS, h: TS, ax: TS / 2, ay: TS / 2, data: rgba(turretIdx(a, !!wreck), paletteOf(look, wreck), TS) }; }
  // 車身（或砲塔）自己的座標 → 畫面上偏移多少
  function at(ang, f, r) { var c = Math.cos(ang), s = Math.sin(ang); return [f * c - r * s, f * s + r * c]; }
  function angIndex(ang) { return norm(ang / TAU * ANG); }

  // ---------------------------------------------------------------- 大廳、頭像用的圖集（車身和砲塔朝同一邊）
  function build(look) {
    var w = CELL * POSES, h = CELL * 8, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), P = paletteOf(look, false), dir, pose, x, y, c, k, GRN = hex(look.accent || '#5cff7a');
    var headAll = [], infoAll = [];
    for (dir = 0; dir < 8; dir++) {
      headAll.push([]); infoAll.push([]);
      for (pose = 0; pose < POSES; pose++) {
        var a = dir * ANG / 8, ang = dir * Math.PI / 4, H = hullIdx(a, 0, pose ? 1 : 0, false), T = turretIdx(a, false), pv = at(ang, PIVOT[0], PIVOT[1]);
        var put = function (X, Y, col) { if (X < 0 || Y < 0 || X >= CELL || Y >= CELL) return; var q = ((dir * CELL + Y) * w + pose * CELL + X); data[q * 4] = col[0]; data[q * 4 + 1] = col[1]; data[q * 4 + 2] = col[2]; data[q * 4 + 3] = 255; solid[q] = 1; };
        for (y = 0; y < HS; y++) for (x = 0; x < HS; x++) { c = H[y * HS + x]; if (c) put(x - HS / 2 + AX, y - HS / 2 + AY, P[c]); }
        var tx = Math.round(pv[0]), ty = Math.round(pv[1]);
        for (y = 0; y < TS; y++) for (x = 0; x < TS; x++) { c = T[y * TS + x]; if (c) put(x - TS / 2 + AX + tx, y - TS / 2 + AY + ty, P[c]); }
        for (k = 0; k < LIGHTS.length; k++) { var L = LIGHTS[k], o = L.turret ? at(ang, L.f + PIVOT[0], L.r + PIVOT[1]) : at(ang, L.f, L.r); put(Math.round(AX + o[0]), Math.round(AY + o[1]), GRN); }
        for (k = 0; k < TUBES.length; k++) { var o2 = at(ang, TUBES[k][0], TUBES[k][1]); put(Math.round(AX + o2[0]), Math.round(AY + o2[1]), P[WH]); }
        headAll[dir].push([AX + tx, AY + ty]); infoAll[dir].push({ head: [AX + tx, AY + ty] });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: 0, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, head: headAll, info: infoAll, cig: null };
  }

  return {
    build: build, hull: hull, turret: turret, at: at, angIndex: angIndex, paletteOf: paletteOf,
    ANG: ANG, CELL: CELL, AX: AX, AY: AY, LIFT: LIFT, RING: RING, POSES: POSES, HS: HS, TS: TS,
    PIVOT: PIVOT, MUZZLE: MUZZLE, POD: POD, REAR: REAR, LIGHTS: LIGHTS, TUBES: TUBES, LEN: HW, WID: HH
  };
});
