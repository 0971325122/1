/*
 * PIXEL ARENA - 角色「歌利亞」（V0.45）用到的東西的像素影格：舉劍的範圍、一整圈的重斬、牆上的裂痕、碎石、落地的衝擊、頭上的請求、拖地的火花
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d（RGBA） }（用 mikoart.js 的 Pix）。貼到畫面上、存起來重複用的是 colossus.js。
 * 動畫全部是一格一格算出來的，不是移動、縮放、淡入淡出同一張圖。配色：黑鐵、磨亮的刃、塵土；勇士歌利亞是暗紅。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./mikoart.js')); else root.PA.GoliathArt = factory(root.PA.MikoArt); })(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  var Pix = M.Pix, hash = M.hash, TAU = Math.PI * 2, INK = '#0b0b0f';
  var S = ['#33353f', '#5e626f', '#8d93a4', '#c9ccd6', '#ffffff'], D = ['#232126', '#3f3b42', '#5f5a62', '#86808a', '#b3adb6'], E = ['#5a120c', '#a3241a', '#d23a22', '#ff7a3c', '#ffd9a0'], FOE = ['#6e1414', '#c8322c', '#ff7a6a', '#ffd6cc'], OWN = ['#4a5468', '#8b9ab4', '#c9d6ea', '#ffffff'];
  function wrap(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }      // 轉到 −π ~ π（V0.75：一張圖要算上萬次，不用三角函數）

  /*
   * 舉劍時地上的範圍：q 方向 0 ~ 63、k 舉到幾成（0 ~ STEP，由裡往外填滿）、R 半徑、half 半個角度、foe 1 = 敵人的（紅）、0 = 自己和隊友的（鐵灰）
   * 滿的那一格整圈邊線全亮：下一刻就揮出來了
   */
  var STEP = 7;
  function sector(q, k, R, half, foe) {
    var n = Math.ceil(R * 2 + 5), P = Pix(n, n), c = (n - 1) / 2, a0 = q / 64 * TAU, C = foe ? FOE : OWN, x, y, full = k >= STEP, lim = R * k / STEP;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy); if (d > R + 0.5 || d < 11) continue;
      var da = Math.abs(wrap(Math.atan2(dy, dx) - a0)), side = (half - da) * d; if (side < 0) continue;
      var edge = d > R - 1 || side < 1.1, tick = (x + y) % 6 < 4;
      if (edge) { if (full || tick) P.set(x, y, full ? C[3] : C[2], full ? 255 : 215); continue; }
      if (d > R - 4 || side < 3.4) { if ((x + y) & 1) P.set(x, y, C[1], full ? 190 : 110); continue; }
      if (d < lim) { if (Math.abs(d - lim) < 1.4 && !full) P.set(x, y, C[2], 190); else if (((x >> 1) + (y >> 1)) % 3 === 0) P.set(x, y, C[1], full ? 150 : 100); }
      else if ((x + y * 3) % 11 === 0) P.set(x, y, C[1], 70);
    }
    return P;
  }

  /*
   * 重斬：從右往左掃過去的一大片。f 0 ~ 6：頭三格往前長、刀尖最亮、後面拖著一片鐵灰；後四格從起點開始碎成塵土。q 方向 0 ~ 31，red = 勇士歌利亞（刃上帶一線暗紅）
   */
  var CLEAVE = 7;
  function cleave(q, f, R, half, red) {
    var n = Math.ceil(R * 2 + 7), P = Pix(n, n), c = (n - 1) / 2, a0 = q / 32 * TAU, x, y, head = [0.4, 0.8, 1, 1, 1, 1, 1][f], tail = [0, 0, 0.06, 0.26, 0.48, 0.68, 0.84][f];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy); if (d > R + 1 || d < R * 0.3) continue;
      var da = wrap(Math.atan2(dy, dx) - a0); if (Math.abs(da) > half + 0.04) continue;
      var u = (half - da) / (half * 2); if (u > head || u < tail) continue;                   // u：0 = 右邊起點、1 = 左邊終點
      var k = (u - tail) / Math.max(0.05, head - tail), th = R * 0.46 * Math.pow(k, 0.55) + 2, g = R - d + hash(Math.round(u * 26), 5) * 1.6; if (g > th || g < 0) continue;
      if (f > 2 && hash((x >> 1) + 17, (y >> 1) + f * 5) < (f - 2) * 0.2) continue;
      var w = g / th, front = (head - u) * half * 2 * d;
      if (f > 4) P.set(x, y, hash(x, y + f) < 0.4 ? D[1] : D[2], 220);
      else if (front < 2.4 && f < 3) P.set(x, y, S[4]);
      else if (g < 2) P.set(x, y, f > 2 ? S[2] : S[4]);
      else if (g < 4) P.set(x, y, red ? E[f > 2 ? 1 : 2] : S[3]);
      else if (w < 0.42) P.set(x, y, f > 2 ? S[1] : S[2], 235);
      else if (w < 0.72) P.set(x, y, S[f > 2 ? 0 : 1], 200);
      else if ((x + y) & 1) P.set(x, y, f > 2 ? D[1] : S[0], 170);
    }
    return P;
  }

  /*
   * 牆上的裂痕：從撞到的地方往牆裡面炸開。q = 往牆裡的方向 0 ~ 15、f 0 ~ 3 長到哪裡（3 = 長完，之後一直是這一張）、old 0 ~ 2 = 慢慢被灰塵補上
   */
  var CRACK = 4;
  function wallcrack(q, f, old) {
    var n = 45, P = Pix(n, n), c = 22, a0 = q / 16 * TAU, i, j, L = [7, 13, 18, 20][f];
    function set(x, y, col) { x = Math.round(x); y = Math.round(y); var in0 = (x - c) * Math.cos(a0) + (y - c) * Math.sin(a0); if (in0 < -2) return; if (old && hash(x, y) < old * 0.33) return; P.set(x, y, col); }
    for (i = 0; i < 7; i++) {
      var a = a0 + (i - 3) * 0.42 + (hash(i, 3) - 0.5) * 0.24, x = c, y = c, l = L * (0.6 + 0.4 * hash(i, 8)), bend = 0;
      for (j = 0; j < l; j++) {
        if (j % 4 === 0) bend = (hash(i, j + 11) - 0.5) * 1.3; x += Math.cos(a + bend); y += Math.sin(a + bend); set(x, y, INK); if (j < l * 0.6) set(x + 1, y, D[0]); if (j < l * 0.8) set(x, y + 1, D[3]);
        if (j === 7 && i & 1) { var b = a + (hash(i, 2) < 0.5 ? 0.9 : -0.9), k, xx = x, yy = y; for (k = 0; k < l * 0.4; k++) { xx += Math.cos(b); yy += Math.sin(b); set(xx, yy, INK); set(xx, yy + 1, D[2]); } }
      }
    }
    for (i = 0; i < 40; i++) { a = hash(i, 21) * TAU; var r = Math.sqrt(hash(i, 22)) * (4 + f); set(c + Math.cos(a) * r, c + Math.sin(a) * r, hash(i, 23) < 0.5 ? D[0] : INK); }      // 中間撞凹的一塊
    return P;
  }
  // 掉下來的碎石：k 哪一塊 0 ~ 4、f 翻到哪一面 0 ~ 3
  function chunk(k, f) {
    var P = Pix(9, 9), i, R = [3.4, 2.6, 2, 1.6, 2.8][k], a0 = f / 4 * TAU + k;
    for (i = 0; i < 81; i++) { var x = i % 9 - 4, y = (i / 9 | 0) - 4, d = Math.sqrt(x * x + y * y), a = Math.atan2(y, x) + a0, r = R * (0.72 + 0.34 * Math.abs(Math.cos(a * 1.5 + k))); if (d <= r) P.set(x + 4, y + 4, y + x * 0.5 < -r * 0.3 ? D[4] : (y > r * 0.3 ? D[1] : D[2 + ((x + y + f) & 1)])); }
    P.ink(INK); return P;
  }

  /*
   * 落地的衝擊：f 0 ~ 7。頭兩格是一圈亮的邊，接著地面翹起來的土塊往外推，最後剩散開的灰。R 半徑，foe 同 sector（隊友看是鐵灰、敵人看是紅邊）
   */
  var LAND = 8;
  function land(f, R, foe) {
    var n = Math.ceil(R * 2 + 9), P = Pix(n, n), c = (n - 1) / 2, x, y, r = R * [0.34, 0.66, 0.88, 1, 1, 1, 1, 1][f], C = foe ? FOE : OWN;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx), nz = hash(Math.round(a * 9) + 50, 7) * 5, g = r - d; if (g < 0 || d > R + 1) continue;
      if (f < 4) {
        if (g < 1.6) P.set(x, y, f < 2 ? '#ffffff' : C[2]); else if (g < 7 + nz) { if (hash(x >> 1, (y >> 1) + f) < 0.72) P.set(x, y, D[g < 3 ? 4 : (g < 5 ? 3 : 2)]); } else if (f < 2 && d < 13) P.set(x, y, f ? D[4] : '#ffffff'); else if (hash(x, y + f * 3) < 0.1 - f * 0.02) P.set(x, y, D[2], 200);
      } else if (g < 14 + nz && hash((x >> 1) + 9, (y >> 1) + f * 3) < 0.55 - (f - 4) * 0.13 && (g > (f - 4) * 2.4)) P.set(x, y, D[Math.max(0, 3 - (f - 4) - (g > 8 ? 1 : 0))], 230 - (f - 4) * 40);
    }
    if (f < 6) for (y = 0; y < 14; y++) { a = y / 14 * TAU + hash(y, 4) * 0.3; for (x = 0; x < 5 + hash(y, 9) * 6; x++) { d = r * 0.5 + x + f * 2; if (d < R) P.set(c + Math.cos(a) * d, c + Math.sin(a) * d, x < 2 ? D[3] : D[1]); } }      // 往外裂開的地面
    return P;
  }

  // 頭上的請求：一隻鐵手往上托、一個往上的箭頭。f 0 ~ 3 箭頭一格一格往上，left 0 ~ 8 外框剩下幾段（倒數）
  var ASK = 4;
  function ask(f, left) {
    var P = Pix(25, 23), i, j, hand = ['...........', '.oo.oo.oo..', 'oGGoGGoGGoo', 'oGGoGGoGGGo', 'oGGGGGGGGGo', 'oGgGGGGGGgo', '.oGGGGGGgo.', '..ogggggo..', '...ooooo...'], C = { o: INK, G: S[3], g: S[1] };
    for (i = 0; i < 25; i++) for (j = 0; j < 20; j++) if (!((i < 2 || i > 22) && (j < 2 || j > 17))) P.set(i, j, (i < 1 || i > 23 || j < 1 || j > 18) ? INK : '#191a21', 240);
    for (i = 0; i < 3; i++) for (j = -i; j <= i; j++) P.set(12 + j, 19 + 2 - i + (i ? 0 : 0), i === 2 ? '#191a21' : '#191a21');
    for (i = 0; i < 80; i++) { var k = i / 80, side = Math.floor(k * 4), t = k * 4 - side, x = side === 0 ? 2 + t * 20 : (side === 1 ? 22 : (side === 2 ? 22 - t * 20 : 2)), y = side === 0 ? 2 : (side === 1 ? 2 + t * 15 : (side === 2 ? 17 : 17 - t * 15)); P.set(x, y, k < left / 8 ? '#f2c25a' : '#3a3b45'); }
    for (j = 0; j < 9; j++) for (i = 0; i < 11; i++) if (C[hand[j].charAt(i)]) P.set(7 + i, 8 + j, C[hand[j].charAt(i)]);
    var up = 7 - f; for (i = 0; i < 3; i++) for (j = -i; j <= i; j++) P.set(12 + j, up + i - 1 < 4 ? 4 + i : up + i - 1, f === 3 ? '#fff2c8' : '#f2c25a');
    return P;
  }
  // 劍尖磨地：一小撮火花，f 0 ~ 2
  function grit(f, k) { var P = Pix(13, 13), i, a, r; for (i = 0; i < 6 - f; i++) { a = hash(i, k) * TAU; r = 1 + f * 2 + hash(i, k + 5) * 2.4; P.set(6 + Math.cos(a) * r, 6 + Math.sin(a) * r, f === 0 ? E[4] : (f === 1 ? E[3] : E[1])); } if (!f) P.set(6, 6, '#ffffff'); return P; }

  return { sector: sector, STEP: STEP, cleave: cleave, CLEAVE: CLEAVE, wallcrack: wallcrack, CRACK: CRACK, chunk: chunk, land: land, LAND: LAND, ask: ask, ASK: ASK, grit: grit, S: S, D: D, E: E, FOE: FOE, OWN: OWN, hash: hash };
});
