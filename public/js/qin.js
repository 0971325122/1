/*
 * PIXEL ARENA - 角色「如意」的畫面（V0.68）：姿勢、倒下。角色圖是 public/js/ruyi.js（PA.Ruyi；沒有那個檔也不會出錯，只是沒有專屬姿勢）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Qin（找「V0.68」）：
 *   render.js   tallPose → pose()；liftOf → lift()；畫屍體 → corpse()
 * 會動的東西逐格重畫，不平移、縮放、淡掉同一張圖。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, MD = PA.Ruyi, errSeen = {};
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  var LIGHT = ['#ffffff', '#dcebff', '#9cc4f4', '#5f86bc'];

  // ---------------------------------------------------------------- 姿勢
  function pose(e, v, now) {
    if (!MD) return -1; var P = MD.POSE, t = now + (v.idle || 0), mv;
    if (v.moving) v.ryMv = now; mv = v.ryMv !== undefined && now - v.ryMv >= 0 && now - v.ryMv < 0.12;
    if (mv) return P.MOVE + Math.floor(t * 9) % 8;
    return P.IDLE + Math.floor(t * 2.4) % 4;
  }
  function lift() { return MD ? MD.LIFT : 13; }

  // ---------------------------------------------------------------- 倒下：往後一仰，輪廓一塊一塊散成光點往上飄，最後什麼都不剩（沒有屍體，也不留血）
  function corpse(g, c, now, ch) {
    if (!MD || !ch || !ch.ruyi) return false;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, x = Math.round(c.x), y = Math.round(c.y), f, i;
    if (a < 0.75) { f = a < 0.12 ? 0 : a < 0.26 ? 1 : a < 0.42 ? 2 : a < 0.58 ? 3 : 4; g.drawImage(ch.sheet, (MD.POSE.FALL + f) * n, dir * n, n, n, x - ch.ax, y - ch.ay, n, n); }
    for (i = 0; i < 34; i++) {                             // 光點：各自的時間、各自往上飄，越遠越藍，一顆一顆滅掉
      var s = 0.18 + hash(i, 3) * 0.5, life = 0.7 + hash(i, 5) * 1.1, k = (a - s) / life; if (k < 0 || k >= 1) continue;
      var r = 3 + hash(i, 7) * 12, an = hash(i, 9) * 6.2832; g.fillStyle = LIGHT[Math.min(3, Math.floor(k * 4))];
      g.fillRect(x + Math.round(Math.cos(an) * r + Math.sin(a * 3 + i) * 2), y + Math.round(Math.sin(an) * r * 0.8 - k * (14 + hash(i, 11) * 20)), k < 0.35 && i % 3 === 0 ? 2 : 1, k < 0.35 && i % 3 === 0 ? 2 : 1);
    }
    return true;
  }

  function guard(name, fn, dflt) { return function () { try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[如意] ' + name + '：', err); } return dflt; } }; }
  PA.Qin = { pose: guard('pose', pose, -1), lift: lift, corpse: guard('corpse', corpse, false), errors: errSeen };
})();
