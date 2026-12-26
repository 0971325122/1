/*
 * PIXEL ARENA - 角色「樂團指揮」（V0.47）用到的東西的像素影格：指揮台（一階一階升起、裂開）、沒有臉的樂手、音符、音波、節拍器
 *
 * 只算像素、不碰 canvas（Node 也能載入，測試用）：每個函式回傳 { w, h, d（RGBA） }（用 mikoart.js 的 Pix）。貼到畫面上、存起來重複用的是 ensemble.js。
 * 動畫全部是一格一格算出來的，不是移動、縮放、淡入淡出同一張圖。配色只有深藍、銀、黑。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./mikoart.js')); else root.PA.EnsembleArt = factory(root.PA.MikoArt); })(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  var Pix = M.Pix, hash = M.hash, TAU = Math.PI * 2, INK = '#070912';
  var B = ['#0d1426', '#18244a', '#2a3f7c', '#4a68b8', '#7fa6e8'], S = ['#4c566e', '#8791aa', '#c9d3e6', '#eef2fa', '#ffffff'], K = ['#05070d', '#0b0f1c', '#141b30', '#22304f'];

  /*
   * 指揮台，從正上方看：三層圓階，外面一圈銀邊、深藍的檯面、正中間一塊亮的木板，前面（畫面下方）一座譜架。st 0 ~ 6：地上一圈線 → 一層一層往裡面長；crack 0 ~ 3 裂開多少
   */
  var PODN = 47, STAGE = 7;
  function podium(st, crack) {
    var P = Pix(PODN, PODN), c = (PODN - 1) / 2, x, y, R = [21.5, 17.5, 13.5], up = Math.min(3, st / 2);
    for (y = 0; y < PODN; y++) for (x = 0; x < PODN; x++) {
      var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx), seg = (a + Math.PI) / TAU * 24, lit = -dx * 0.6 - dy * 0.8, k = -1, i;
      if (d > R[0] + 0.6) { if (st > 1 && d < R[0] + 1.6 + up * 0.6 && lit < 0) P.set(x, y, K[0], 0.45); continue; }      // 右下方的影子：越高越長
      for (i = 0; i < 3; i++) if (d <= R[i] && up > i) k = i;                                                       // 踩在第幾層
      if (k < 0) { if (d > R[0] - 1.2 && (seg | 0) % (st ? 1 : 2) === 0) P.set(x, y, st ? S[1] : B[3]); else if (st && d < R[0] - 1.2 && hash(x >> 1, y >> 1) < 0.18 + st * 0.3) P.set(x, y, B[0]); continue; }
      var e = R[k] - d;
      if (e < 1.1) P.set(x, y, lit > 4 ? S[3] : (lit > -6 ? S[2] : S[0]));                                         // 每一層的銀邊
      else if (k < 2) P.set(x, y, e < 2.2 ? K[2] : (Math.abs(seg - Math.round(seg)) < 0.07 ? K[1] : B[1]));
      else if (e < 3) P.set(x, y, B[2]); else if (e < 4) P.set(x, y, B[1]);
      else P.set(x, y, (Math.round(x) % 5 === 0) ? K[2] : (hash(x, y >> 2) < 0.25 ? B[1] : '#223260'));            // 檯面的木板
    }
    if (st >= 6) {                                                                                                // 譜架：一塊斜的黑板、兩頁白紙、五條線
      P.rect(c - 7, c + 15, 15, 6, K[0]); P.rect(c - 6, c + 16, 6, 4, S[3]); P.rect(c + 1, c + 16, 6, 4, S[2]); for (x = 0; x < 5; x++) { P.set(c - 5 + x, c + 17, S[0]); P.set(c - 5 + x, c + 19, S[0]); P.set(c + 2 + x, c + 17, S[0]); P.set(c + 2 + x, c + 19, S[0]); } P.set(c - 4, c + 18, K[0]); P.set(c + 4, c + 18, K[0]);
    }
    for (var j = 0; j < crack * 3; j++) {                                                                         // 裂痕：從邊緣往裡面走
      var a0 = j * 2.4 + 0.6, r = 21, px = c + Math.cos(a0) * r, py = c + Math.sin(a0) * r, n = 5 + crack * 4; for (i = 0; i < n; i++) { P.set(px, py, K[0]); if (i % 3 === 1) P.set(px + 1, py, S[1]); a0 += (hash(j, i) - 0.5) * 0.9; px -= Math.cos(a0) * 1.3; py -= Math.sin(a0) * 1.3; }
    }
    return P;
  }

  /*
   * 沒有臉的樂手，從正上方看：一顆黑色的頭、肩膀，手上一樣樂器。全身都是剪影，只有邊緣一點深藍，演奏的時候樂器上才有一點銀光。
   * kind 0 小提琴、1 大提琴、2 長笛、3 法國號、4 定音鼓、5 低音提琴；q 面朝哪裡（0 ~ 15）；f 0 靜止、1 ~ 4 演奏；a 0 ~ 5 從地上浮出來多少（5 = 完整）
   */
  var MUSN = 27, KINDS = 6;
  function musician(kind, q, f, a) {
    var P = Pix(MUSN, MUSN), c = (MUSN - 1) / 2, th = q / 16 * TAU, ca = Math.cos(th), sa = Math.sin(th), play = f > 0, bow = play ? [0, 2, 1, -1, -2][f] : 0, x, y;
    function cell(u, v) {                                   // u 往前、v 往右（樂手自己的方向）。回傳顏色
      var hd = Math.hypot(u + 0.5, v * 0.96); if (hd < 3) return hd > 2.2 ? K[2] : (u > 0.6 && Math.abs(v) < 1.4 ? K[1] : K[0]);      // 頭：前面也沒有臉
      switch (kind) {
        case 0: if (Math.abs((v + 3.4) * 0.8 + (u - 4.6) * 0.6) < 1.5 && u > 1.6 && u < 8 && v < 0.6) return play && u > 5 ? B[2] : K[3]; if (Math.abs(u - 5.4 - (v + bow) * 0.35) < 0.6 && Math.abs(v + bow - 0.6) < 5) return play ? S[2] : S[0]; break;
        case 1: if (u > 3.2 && Math.hypot((u - 6.4) * 0.8, v * 1.1) < 3.5) return Math.hypot((u - 6.4) * 0.8, v * 1.1) > 2.6 ? K[1] : (Math.abs(v) < 0.6 ? S[0] : B[1]); if (Math.abs(u - 7.4) < 0.6 && Math.abs(v - 1.6 + bow) < 5) return play ? S[2] : S[0]; break;
        case 2: if (Math.abs(u - 3.6) < 0.7 && v > -1.6 && v < 7.6) return play && ((v | 0) + f) % 3 === 0 ? S[3] : (v > 1 ? S[1] : S[0]); break;
        case 3: { var h = Math.hypot(u - 4.4, v - 4.2); if (h < 3.8) return h > 2.7 ? (play && f % 2 ? S[2] : S[0]) : (h < 1.3 ? K[0] : B[1]); if (u > 2 && u < 4.6 && Math.abs(v - 1.6) < 0.7) return S[0]; break; }
        case 4: { for (var s = -1; s <= 1; s += 2) { var t = Math.hypot(u - 6.4, v - s * 4); if (t < 3.9) return t > 3 ? S[0] : (play && ((f % 2 ? 1 : -1) === s) && t < 1.3 ? S[3] : B[1]); } if (u > 1.6 && u < 4.4 && Math.abs(Math.abs(v) - 2.6) < 0.6) return S[1]; break; }
        case 5: if (u > 2.6 && Math.hypot((u - 6.8) * 0.7, v) < 4.2) return Math.hypot((u - 6.8) * 0.7, v) > 3.2 ? K[1] : (Math.abs(v) < 0.6 ? S[0] : K[3]); if (Math.abs(u - 8.6) < 0.6 && Math.abs(v - 2 + bow) < 5.4) return play ? S[1] : S[0]; break;
      }
      var arm = Math.abs(Math.abs(v) - 4.6 + (u - 0.5) * 0.5); if (u > 0.6 && u < 4.6 && arm < 1.2) return K[1];
      var sh = Math.hypot((u + 0.8) * 1.5, v * 0.86); if (sh < 5) return sh > 4.1 ? K[2] : K[1];                          // 肩膀
      var tail = Math.hypot((u + 3.4) * 0.8, v); if (u < -1 && tail < 3.4) return K[0];                                      // 椅背、衣襬
      return null;
    }
    for (y = 0; y < MUSN; y++) for (x = 0; x < MUSN; x++) {
      var dx = x - c, dy = y - c, u = dx * ca + dy * sa, v = -dx * sa + dy * ca, col = cell(u, v), n; if (!col) continue;
      if (a < 5) { n = hash(x >> 1, y >> 1) * 0.55 + Math.hypot(dx, dy) / 26; if (n > (a + 1) / 5.4) continue; if (n > a / 5.4) col = B[(x + y) & 1 ? 1 : 2]; }      // 從腳下的一灘黑影長出來
      P.set(x, y, col);
    }
    return P;
  }

  // 音符：k 0 四分、1 八分、2 兩個連在一起的八分、3 高音譜記號；f 0 ~ 4：第 3 格起從尾巴開始散掉
  var NOTE = [
    ['...o.', '...o.', '...o.', '...o.', '.ooo.', 'oooo.', '.oo..'],
    ['...o..', '...oo.', '...o.o', '...o.o', '.ooo..', 'oooo..', '.oo...'],
    ['..oooooo', '..oooooo', '..o....o', '..o....o', '..o....o', 'ooo..ooo', 'ooo..ooo', '.o....o.'],
    ['...oo..', '..o..o.', '..o..o.', '...oo..', '..oo...', '.o.oo..', 'o.o..o.', 'o.o..o.', '.o.oo..', '...o...', '.o.o...', '..o....']], FADE = 5;
  function note(k, f, dark) {
    var N = NOTE[k], w = N[0].length + 2, P = Pix(w, N.length + 2), x, y, c = dark ? [K[3], K[2], K[1]] : [S[3], S[2], B[4]];
    for (y = 0; y < N.length; y++) for (x = 0; x < N[y].length; x++) if (N[y][x] === 'o') { var h = hash(x * 3 + k, y * 5); if (f > 2 && h < (f - 2) * 0.36) continue; P.set(x + 1, y + 1, f > 2 ? (dark ? K[2] : B[3]) : (y < N.length / 3 ? c[0] : (h < 0.5 ? c[1] : c[2]))); }
    if (f < 3 && !dark) P.ink(INK);
    return P;
  }
  // 音波：往前推的三道弧。q 0 ~ 15、f 0 ~ 2（弧的間隔、斷開的地方每一格不同）
  function wave(q, f) {
    var n = 23, P = Pix(n, n), c = 11, th = q / 16 * TAU, i, j;
    for (i = 0; i < 3; i++) { var r = 9.5 - i * 3 - f * 0.7, half = 0.86 - i * 0.12; for (j = -20; j <= 20; j++) { var a = th + j / 20 * half; if ((j + i * 5 + f * 7 + 60) % 11 === 0) continue; P.set(c + Math.cos(a) * r - Math.cos(th) * 1, c + Math.sin(a) * r - Math.sin(th) * 1, i ? (i === 1 ? S[2] : B[4]) : S[4]); if (!i && Math.abs(j) < 13) P.set(c + Math.cos(a) * (r - 1) - Math.cos(th), c + Math.sin(a) * (r - 1) - Math.sin(th), S[2]); } }
    return P;
  }
  // 節拍器：急板的前搖，頭上一座小節拍器，擺針每一格換一邊。f 0 ~ 3
  function metro(f) {
    var P = Pix(11, 13), i, j; for (j = 0; j < 11; j++) for (i = -Math.floor(1.5 + j * 0.32); i <= Math.floor(1.5 + j * 0.32); i++) P.set(5 + i, 1 + j, j > 8 ? B[2] : B[1]);
    var t = [-0.5, -0.2, 0.2, 0.5][f]; P.line(5, 9, 5 + Math.sin(t) * 8, 9 - Math.cos(t) * 8, 0, S[4]); P.set(5 + Math.sin(t) * 5, 9 - Math.cos(t) * 5, S[3]); P.ink(INK); return P;
  }
  return { Pix: Pix, hash: hash, B: B, S: S, K: K, PODN: PODN, STAGE: STAGE, MUSN: MUSN, KINDS: KINDS, FADE: FADE, NOTES: NOTE.length, podium: podium, musician: musician, note: note, wave: wave, metro: metro };
});
