/*
 * PIXEL ARENA - 中板（樂團指揮的 E）的拍點（V0.48）：錄音裡每一個重拍在第幾秒
 *
 * 真人演奏的速度會浮動，所以不是固定間隔，是從剪好的錄音（public/audio/conductor-moderato.mp3）量出來的一張表。
 * 伺服器判定（server/maestro.js）、畫面的脈動（public/js/ensemble.js）、夢魘對拍子（server/mind-band.js）、載不到錄音時的合成版（public/js/score.js）、試聽頁都用這一份。
 * **不要手改**：重剪錄音就跑 node tools/conductor-audio.js，它會重寫下面這張表。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.PA = root.PA || {}; root.PA.BEATS = factory(); } })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var T = [/* 拍點開始 */
    0.120, 1.142, 2.152, 3.150, 4.114, 5.112, 6.099, 7.074, 8.084, 9.071, 10.023, 11.010,
    12.032, 13.007, 13.982, 14.911, 15.910, 16.885, 17.837, 18.800, 19.776, 20.786, 21.726, 22.667,
    23.595, 24.582, 25.581, 26.556, 27.531, 28.483, 29.447, 30.387, 31.374, 32.338, 33.290, 34.242,
    35.171, 36.134, 37.086, 38.050, 38.979, 39.907, 40.825, 41.730, 42.682, 43.565, 44.505, 45.480,
    46.421, 47.384, 48.278, 49.230, 50.136, 51.099, 52.005, 52.922, 53.851, 54.815, 55.720, 56.626,
    57.520, 58.460, 59.366, 60.318, 61.235
    /* 拍點結束 */];
  // 離 t 最近的是第幾拍（0 起）
  function nearest(t) { var a = 0, b = T.length - 1, m; while (b - a > 1) { m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; } return Math.abs(t - T[a]) <= Math.abs(T[b] - t) ? a : b; }
  // t 秒時離最近的拍子差幾秒（負的 = 還沒到）
  function off(t) { return t - T[nearest(t)]; }
  // t 之後（含）的下一拍在第幾秒；沒有了 = Infinity
  function next(t) { var i = nearest(t); if (T[i] < t) i++; return i < T.length ? T[i] : Infinity; }
  // 第幾拍（可以有小數，合成版照這個走）→ 第幾秒
  function at(n) { var i = Math.max(0, Math.min(T.length - 2, Math.floor(n))); return T[i] + (n - i) * (T[i + 1] - T[i]); }
  return { T: T, nearest: nearest, off: off, next: next, at: at };
});
