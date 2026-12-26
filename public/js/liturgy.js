/*
 * PIXEL ARENA - 測試用角色「神父」的畫面（V0.36）：姿勢、光之巨錘、錘影、釘與 Close、審判、受刑吧、Shift+Delete、「無效」、系統視窗
 *
 * 伺服器的事件、快照格式寫在 server/priest.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/priest.js（PA.Priest）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Liturgy（找「V0.36」）：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → under()、over()；draw()：drawGround()（人的底下）、drawTop()（最上層）；名字 → mapClosed()
 *   game.js     cs 事件 → onSkill()；x 開頭的事件 → onEvent()；die 事件 → erased()；frameBody() → update()；resetWorld → reset()；腳步聲看角色資料的 silent
 *   net.js      移動預測 → closed(3)（衝刺被關掉）；switchWeapon() → closed(4)
 *
 * 特效照 V0.30 的三段：爆發在這裡畫（金白的方塊和光粒），停留與消散交給 PA.Residue（材質 gold / white）。沒有任何會一直閃的東西：
 * 預警是穩定的影子和虛線，光輪亮起只換一次姿勢，「無效」同一種效果連續中只跳一次。
 * 效能：巨錘每個角度第一次用到才算、貼到小畫布上存起來；粒子最多 170 顆；系統視窗是幾個 DOM 元素，只在內容變的時候才改。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CHARACTERS, MD = PA.Priest, WP = PA.WEAPONS, RS = PA.Residue;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, D2R = Math.PI / 180;
  var KINDS = { judgment: 1, torment: 1, erase: 1 };
  var FN_NAMES = ['技能 Q', '技能 E', '技能 C', '衝刺', '換武器', '小地圖與隊友標示'];
  // 金白、漆黑
  var LIGHT = '#fff6d8', WHITE = '#ffffff', GOLD = '#d9a83a', GOLD2 = '#f2d27a', GOLDD = '#8a6a22', INK = '#0d0c12', INK2 = '#262231', PAPER = '#f4f1e6';
  var PAL = [WHITE, LIGHT, GOLD2, GOLD], PALK = [INK, INK2, GOLD, GOLDD];
  var HW = 144, HC = 72, HSTEPS = 32;                    // 巨錘的小畫布：邊長、中心、一圈分幾個角度
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], erasedAt = {}, wins = {}, winBox = null, cssOn = false;
  var nailsBy = {}, closedBy = {}, heldBy = {}, eraseOn = {}, myClosed = [0, 0, 0, 0, 0, 0], slotCls = [false, false, false];
  // 第二階段（V0.36 第二批）：phaseBy[id] = [1 轉場 / 2 第二階段, 護盾, 護盾上限, 樂曲播了幾秒]（快照的 xs.p）；riseAt[id] = 進入的那一刻；quietTo = 全場安靜到什麼時候
  var phaseBy = {}, riseAt = {}, quietTo = 0, scaledSt = {};
  var RING_TEXT = 'DIES IRAE·DIES ILLA·SOLVET SAECLUM IN FAVILLA·', RING_R = 29;
  var FONT = { A: '010101111101101', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', I: '111010010010111', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', '·': '000000010000000' };

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isPriest(c) { return !!c && !!c.look && c.look.head === 'priest'; }
  function charOf(e) { return C.at(e.ch || 0); }
  function hammerOf(c) { var i, w; for (i = 0; c && c.weapons && i < c.weapons.length; i++) { w = WP[PA.weaponConfig ? PA.weaponConfig.index[c.weapons[i]] : -1]; if (w && w.hammer) return w; } return null; }
  function play(n, x, y, arg, vol) { var a = Audio(); if (a) a.play(n, x, y, arg, vol); }

  // ---------------------------------------------------------------- 粒子（方塊、光粒）與一次性的東西
  function bit(x, y, vx, vy, dur, col, size, gv) { if (bits.length < 170 && seen(x, y)) bits.push({ x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: col, s: size || 1, g: gv || 0 }); }
  function burst(x, y, n, speed, pal, dir, spread, gv, big) {
    for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.3, 1); bit(x + rnd(-2, 2), y + rnd(-2, 2), Math.cos(a) * s, Math.sin(a) * s, rnd(0.25, 0.6), pal[(Math.random() * pal.length) | 0], big && Math.random() < 0.5 ? 3 : (Math.random() < 0.5 ? 2 : 1), gv || 0); }
  }
  function shot(k, x, y, dur, o) { if (shots.length > 40) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  // ---------------------------------------------------------------- 巨錘的圖：q = 第幾個角度、grow 0 ~ 2 = 光線拼到哪裡、3 = 完成
  function hammerImg(q, grow, dark) {
    q = ((q % HSTEPS) + HSTEPS) % HSTEPS;
    var key = (dark ? 'k' : 'h') + q + ',' + grow, cv = store[key];
    if (cv) return cv;
    var g, im, d, x, y, a = q / HSTEPS * TAU, ca = Math.cos(a), sa = Math.sin(a), col, lim = grow >= 3 ? 99 : 26 + grow * 22;
    cv = document.createElement('canvas'); cv.width = cv.height = HW; g = cv.getContext('2d'); im = g.createImageData(HW, HW); d = im.data;
    for (y = 0; y < HW; y++) for (x = 0; x < HW; x++) {
      var dx = x + 0.5 - HC, dy = y + 0.5 - HC, al = dx * ca + dy * sa, off = Math.abs(-dx * sa + dy * ca);
      if (al < 13 || al > 70.5 || off > 17.5 || al > lim) continue;
      col = null;
      var head = al >= 50 && off <= 17.5, edge = head && (al < 51.6 || al > 68.9 || off > 15.9);
      if (grow < 3) {                                    // 還在拼：只有光線（輪廓和握柄的芯）
        if (edge || (!head && off < 0.8) || (head && Math.abs(off - 10) < 0.8)) col = [255, 246, 216, 255];
      } else if (dark) {                                 // 第二階段：漆黑的錘身、金色的裂縫
        if (head) {
          var crack = Math.abs(off - 4 - (al - 60) * 0.7) < 0.75 || Math.abs(off - 9 + (al - 55) * 0.5) < 0.7 || (Math.abs(al - 61.5) < 0.7 && off < 7) || Math.abs(off + (al - 66) * 1.2 - 3) < 0.7;
          if (edge) col = [217, 168, 58, 255];
          else if (crack) col = off < 6 ? [255, 246, 216, 255] : [242, 210, 122, 255];
          else if (off > 12.4) col = [38, 34, 49, 255];
          else col = [13, 12, 18, 255];
        } else if (al < 16.5) { if (off < 2.6) col = [217, 168, 58, 255]; }
        else if (off < 1.7) col = off < 0.7 ? [242, 210, 122, 255] : [13, 12, 18, 255];
      } else if (head) {
        if (edge) col = [138, 106, 34, 255];
        else if (off > 12.4) col = [255, 255, 255, 255];                       // 兩頭的錘面
        else if (Math.abs(off - 10.6) < 1.4) col = [217, 168, 58, 255];        // 兩道金箍
        else if (al < 53.4 || al > 67) col = [242, 210, 122, 255];
        else col = off < 2 && al > 57 && al < 63 ? [13, 12, 18, 255] : [255, 246, 216, 255];      // 錘身，正中央一個黑色的方印
      } else if (al < 16.5) { if (off < 2.6) col = [217, 168, 58, 255]; }      // 握柄的尾端
      else if (off < 1.7) col = off < 0.7 ? [255, 246, 216, 255] : [217, 168, 58, 255];
      if (!col) continue;
      var j = (y * HW + x) * 4; d[j] = col[0]; d[j + 1] = col[1]; d[j + 2] = col[2]; d[j + 3] = col[3];
    }
    g.putImageData(im, 0, 0); made++;
    return (store[key] = cv);
  }
  // dark = 第二階段的黑金巨錘；m = 放大幾倍（第二階段的範圍變大，巨錘跟著變大）
  function drawHammer(g, x, y, ang, grow, back, dark, m) {
    var q = Math.round(ang / TAU * HSTEPS), a = q / HSTEPS * TAU, b = back || 0, im = hammerImg(q, grow, dark);
    if (m && m !== 1) g.drawImage(im, Math.round(x - Math.cos(a) * b - HC * m), Math.round(y - Math.sin(a) * b - HC * m), Math.round(HW * m), Math.round(HW * m));
    else g.drawImage(im, Math.round(x - Math.cos(a) * b) - HC, Math.round(y - Math.sin(a) * b) - HC);
  }
  // 第二階段的那一段巨錘：距離、落點、半徑照範圍的倍率放大（伺服器也是這樣算）
  function reachOf(id, c) { return phaseBy[id] && c && c.duty ? c.duty.reach : 1; }
  function stepOf(w, i, m) {
    var st = w.hammer.steps[i] || w.hammer.steps[0], key, o, k;
    if (m === 1) return st;
    key = w.id + ':' + i + ':' + m; o = scaledSt[key];
    if (!o) { o = scaledSt[key] = {}; for (k in st) o[k] = st[k]; o.range = st.range * m; o.ahead = st.ahead * m; o.radius = st.radius * m; if (st.push) o.push = st.push * m; }
    return o;
  }
  // 「保存」護盾外面那一圈字：一個字一張小圖（亮的、暗的各一張）
  function glyph(ch, dim) {
    var key = 'g' + (dim ? 1 : 0) + ch, cv = store[key], bitsOf = FONT[ch], g, i;
    if (cv || !bitsOf) return cv || null;
    cv = document.createElement('canvas'); cv.width = 3; cv.height = 5; g = cv.getContext('2d'); g.fillStyle = dim ? 'rgba(138,106,34,0.55)' : GOLD2;
    for (i = 0; i < 15; i++) if (bitsOf.charAt(i) === '1') g.fillRect(i % 3, (i / 3) | 0, 1, 1);
    made++;
    return (store[key] = cv);
  }
  function ringText(g, x, y, now, frac, r) {
    var L = RING_TEXT.length, i, a, im, lit = Math.ceil(frac * L - 0.001), spin = now * 0.55;
    for (i = 0; i < L; i++) {
      im = glyph(RING_TEXT.charAt(i), i >= lit); if (!im) continue;
      a = spin + i / L * TAU;
      g.drawImage(im, Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 2);
    }
  }

  // 巨錘碎成光粒：沿著握柄和錘頭撒
  function shatter(x, y, ang, n, dark, m) {
    var ca = Math.cos(ang), sa = Math.sin(ang), i, al, off, pal = dark ? PALK : PAL;
    m = m || 1;
    for (i = 0; i < n; i++) {
      if (i % 3) { al = rnd(50, 70) * m; off = rnd(-17, 17) * m; } else { al = rnd(16, 50) * m; off = rnd(-1, 1); }
      bit(x + ca * al - sa * off, y + sa * al + ca * off, ca * rnd(-20, 50) - sa * off * 2, sa * rnd(-20, 50) + ca * off * 2 - 18, rnd(0.25, 0.6), pal[(Math.random() * 4) | 0], Math.random() < 0.4 ? 2 : 1, 0);
    }
  }

  // ---------------------------------------------------------------- 角色圖的姿勢
  function act(v, k, t) { v.ltK = k; v.ltT = t; }
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1;
    if (PA.DiesIrae && cdef && cdef.diesirae) PA.DiesIrae.warm();      // 場上有神父：先把樂曲的錄音下載好（只會做一次）
    var P = MD.POSE, h = v.ltHm, u, k = v.ltK, t = v.ltT === undefined ? -1 : now - v.ltT, ph = phaseBy[e.id], b = ph ? P.P2 : 0, ra = riseAt[e.id];
    if (ph && ph[0] === 1) {                             // 進入第二階段的轉場：光輪熄滅，再亮起、布帶張開
      u = ra === undefined ? 0 : now - ra;
      return u < 0.55 ? P.DARK : P.P2 + P.CAST;
    }
    if (h) {
      u = now - h.t0;
      if (u >= 0 && u < h.wind) return b + (h.st.smash ? P.RAISE : P.WINDUP);
      if (u >= h.wind && u < h.wind + 0.24) return b + (h.st.smash ? P.CAST : (h.st.back ? P.SWING_B : P.SWING_A));
    }
    if (eraseBy(e.id) || (k === 'torment' && t >= 0 && t < v.ltHold)) return b + P.CAST;
    if (k === 'cast' && t >= 0 && t < 0.45) return b + P.CAST;
    if (k === 'flash' && t >= 0 && t < 0.14) return b + P.WINDUP;
    return b + P.IDLE + (Math.floor(now * 4.5 + (v.idle || 0)) & 3);
  }
  function lift() { return MD ? MD.LIFT : 12; }
  function eraseBy(id) { for (var k in eraseOn) if (eraseOn[k][2] === id) return true; return false; }
  function marked(e, ch) { return !!nailsBy[e.id] || !!closedBy[e.id] || !!heldBy[e.id] || !!eraseOn[e.id] || isPriest(charOf(e)); }

  // ---------------------------------------------------------------- 地面：錘影、審判的範圍
  // 一片扇形的影子（half >= π 就是整個圓）：一列一列的橫條
  function shade(g, cx, cy, r, aim, half, col) {
    var ca = Math.cos(aim), sa = Math.sin(aim), ch = Math.cos(half), full = half >= Math.PI - 0.01, dy, dx, xr, x0, on, d;
    g.fillStyle = col;
    for (dy = -r; dy <= r; dy += 2) {
      xr = Math.floor(Math.sqrt(r * r - dy * dy));
      if (full) { g.fillRect(Math.round(cx - xr), Math.round(cy + dy), xr * 2, 2); continue; }
      for (on = false, x0 = 0, dx = -xr; dx <= xr + 2; dx += 2) {
        d = Math.sqrt(dx * dx + dy * dy);
        var inside = dx <= xr && (d < 6 || (dx * ca + dy * sa) / d >= ch);
        if (inside && !on) { on = true; x0 = dx; }
        else if (!inside && on) { on = false; g.fillRect(Math.round(cx + x0), Math.round(cy + dy), dx - x0, 2); }
      }
    }
  }
  function dashes(g, cx, cy, r, a0, a1, n, col, spin) {
    g.fillStyle = col;
    for (var i = 0; i < n; i++) { if ((i + (spin | 0)) % 3 === 2) continue; var a = a0 + (a1 - a0) * (i / n); g.fillRect(Math.round(cx + Math.cos(a) * r) - 1, Math.round(cy + Math.sin(a) * r) - 1, 2, 2); }
  }
  function drawGround(g, cam, now, ents, vis) {
    var i, e, v, h, u, s, f, k;
    for (i = 0; ents && i < ents.length; i++) {
      e = ents[i]; v = vis && vis[e.id]; h = v && v.ltHm;
      if (!h || !e.alive) continue;
      u = now - h.t0;
      if (u < 0 || u >= h.wind) continue;                // 錘影只在前搖的時候
      k = Math.min(1, u / 0.12);
      if (h.st.smash) {
        var cx = e.x + Math.cos(e.aim) * h.st.ahead, cy = e.y + Math.sin(e.aim) * h.st.ahead;
        shade(g, cx, cy, Math.round(h.st.radius * (0.55 + 0.45 * k)), 0, Math.PI, 'rgba(8,6,12,0.34)');
        dashes(g, cx, cy, h.st.radius, 0, TAU, 36, GOLD, Math.floor(u * 6));
      } else {
        shade(g, e.x, e.y, Math.round(h.st.range * (0.6 + 0.4 * k)), e.aim, h.st.arc * D2R / 2, 'rgba(8,6,12,0.3)');
        dashes(g, e.x, e.y, h.st.range, e.aim - h.st.arc * D2R / 2, e.aim + h.st.arc * D2R / 2, 26, GOLD, 0);
      }
    }
    for (i = 0; i < shots.length; i++) {
      s = shots[i];
      if (s.k === 'pillar' && s.t < s.warn) {            // 光柱的預告：落點一圈虛線往裡收
        dashes(g, s.x, s.y, Math.round(s.r * (1 - 0.35 * s.t / s.warn)), 0, TAU, 40, LIGHT, Math.floor(s.t * 12));
        continue;
      }
      if (s.k !== 'judg') continue;
      f = s.t / s.warn;
      if (s.t < s.warn + s.n * s.gap) {                  // 預兆：範圍的影子、一圈虛線、三個落點
        shade(g, s.x, s.y, Math.round(s.r * Math.min(1, 0.5 + f)), 0, Math.PI, 'rgba(8,6,12,0.3)');
        dashes(g, s.x, s.y, s.r, 0, TAU, 48, GOLD, Math.floor(s.t * 5));
        for (k = s.hit; k < s.n; k++) { var p = spotOf(s, k); g.fillStyle = INK; g.fillRect(Math.round(p.x) - 4, Math.round(p.y) - 4, 8, 8); g.fillStyle = k === s.hit ? LIGHT : GOLD; g.fillRect(Math.round(p.x) - 3, Math.round(p.y) - 3, 6, 1); g.fillRect(Math.round(p.x) - 3, Math.round(p.y) + 2, 6, 1); g.fillRect(Math.round(p.x) - 3, Math.round(p.y) - 3, 1, 6); g.fillRect(Math.round(p.x) + 2, Math.round(p.y) - 3, 1, 6); }
      }
    }
  }
  // 審判的第 k 根釘落在範圍裡的哪裡（只是畫面；範圍裡的人每一根都會被打到）
  function spotOf(s, k) { var a = s.rot + k * TAU / Math.max(1, s.n), d = s.n > 1 ? s.r * 0.42 : 0; return { x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d }; }

  // ---------------------------------------------------------------- 人的底下、上面
  function under(g, e, v, now, x, y, ch, p, dir) {
    if (heldBy[e.id]) {                                  // 被固定在半空：腳下一個金色的方框
      g.fillStyle = 'rgba(8,6,12,0.35)'; g.fillRect(x - 9, y + 9, 19, 3);
      g.fillStyle = GOLD; var i;
      for (i = -12; i <= 12; i += 4) { g.fillRect(x + i, y - 13, 2, 1); g.fillRect(x + i, y + 13, 2, 1); g.fillRect(x - 13, y + i, 1, 2); g.fillRect(x + 13, y + i, 1, 2); }
    }
  }
  function nail(g, x, y, len) { g.fillStyle = INK; g.fillRect(x - 1, y - len, 3, len); g.fillStyle = GOLD; g.fillRect(x - 2, y - len - 2, 5, 2); g.fillRect(x, y - len, 1, len - 1); }
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var n = nailsBy[e.id], er = eraseOn[e.id], top = y - 22 - (liftH || 0), h = v.ltHm, u, i, hold = heldBy[e.id];
    if (hold) y -= 3;
    if (n) { for (i = 0; i < n[0] && i < 3; i++) nail(g, x + (i - (Math.min(3, n[0]) - 1) / 2) * 7, y - 2 - (i === 1 ? 3 : 0), 8); }
    if (hold) { g.fillStyle = GOLD2; g.fillRect(x - 6, y - 26, 1, 14); g.fillRect(x + 6, y - 26, 1, 14); g.fillRect(x, y - 30, 1, 14); }
    if (closedBy[e.id]) {                                // 頭上一個關掉的小視窗
      var wx = x - 6, wy = top - 10;
      g.fillStyle = INK; g.fillRect(wx, wy, 13, 10); g.fillStyle = GOLD; g.fillRect(wx + 1, wy + 1, 11, 2); g.fillStyle = PAPER; g.fillRect(wx + 1, wy + 3, 11, 6);
      g.fillStyle = INK; for (i = 0; i < 4; i++) { g.fillRect(wx + 4 + i, wy + 4 + i, 1, 1); g.fillRect(wx + 8 - i, wy + 4 + i, 1, 1); }
    }
    if (er) {                                            // Shift+Delete 的進度條：一格一格填
      var bw = 34, bx = x - 17, by = top - (closedBy[e.id] ? 20 : 8), f = clamp01(1 - er[0] / er[1]), cells = Math.floor(f * 10 + 0.001);
      g.fillStyle = INK; g.fillRect(bx - 1, by - 1, bw + 2, 7); g.fillStyle = GOLD; g.fillRect(bx, by, bw, 5); g.fillStyle = INK; g.fillRect(bx + 1, by + 1, bw - 2, 3);
      g.fillStyle = PAPER; for (i = 0; i < cells; i++) g.fillRect(bx + 2 + i * 3, by + 1, 2, 3);
    }
    var ph = phaseBy[e.id], dark = false, m = 1;
    if (ph) {                                            // 第二階段：「保存」——一圈轉動的金色文字（護盾剩幾成就亮幾成的字；破了就沒有）
      var ru = riseAt[e.id] === undefined ? 9 : now - riseAt[e.id];
      var cd = charOf(e);
      dark = ph[0] === 2 || ru >= 0.55; m = cd && cd.duty ? cd.duty.reach : 1;
      if (ph[1] > 0 && dark) ringText(g, x, y, now, ph[2] > 0 ? ph[1] / ph[2] : 0, Math.round(RING_R * Math.min(1, 0.35 + Math.max(0, ru - 0.55) * 1.6)));
    }
    if (!h) return;
    u = now - h.t0;
    var A = e.aim, half = (h.st.arc || 0) * D2R / 2, side = h.st.back ? -1 : 1, grow, ang, back = 0, yy = y, done = h.wind + 0.3;
    if (u < 0 || u > done) { if (u > done) v.ltHm = null; return; }
    grow = u < h.form ? Math.min(2, Math.floor(u / h.form * 3)) : 3;
    if (h.st.smash) {                                    // 高舉在頭上，最後一下往前砸到落點
      var k2 = clamp01((u - (h.wind - 0.09)) / 0.09);
      ang = A; back = 46 * m * (1 - k2); yy = y - Math.round(12 * (1 - k2));
    } else {
      var k1 = clamp01((u - (h.wind - 0.06)) / 0.13); k1 = k1 * k1 * (3 - 2 * k1);
      ang = A - side * half * 0.92 + side * half * 1.84 * k1;
    }
    if (u > h.wind + 0.2 && !h.gone) { h.gone = true; shatter(x, yy, ang, 26, dark, m); play('ltshatter', e.x, e.y, undefined, e.me ? 0.5 : 0.3); return; }
    if (h.gone) return;
    drawHammer(g, x, yy, ang, grow, back, dark, m);
  }

  // ---------------------------------------------------------------- 最上層：落下的釘、敲釘的巨錘、刪除、粒子
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }
  function drawTop(g, cam, now, ents) {
    var i, s, f, e, k, p, o;
    for (i = 0; i < shots.length; i++) {
      s = shots[i];
      switch (s.k) {
        case 'judg':                                     // 三根黑金方釘：落下、插在地上、最後碎掉
          for (k = 0; k < s.n; k++) {
            var land = s.warn + k * s.gap, u = s.t - land; p = spotOf(s, k);
            if (u < -0.16 || u > 0.9) continue;
            var drop = u < 0 ? Math.round(-u / 0.16 * 150) : 0, len = u < 0 ? 30 : Math.max(8, 30 - Math.round(u * 24)), px = Math.round(p.x), py = Math.round(p.y) - drop;
            g.fillStyle = INK; g.fillRect(px - 4, py - len, 8, len); g.fillStyle = GOLD; g.fillRect(px - 4, py - len, 2, len); g.fillRect(px - 6, py - len - 4, 12, 4);
            g.fillStyle = LIGHT; g.fillRect(px - 5, py - len - 4, 10, 1);
            if (u < 0) { g.fillStyle = 'rgba(255,246,216,0.5)'; g.fillRect(px - 1, py - len - 40, 2, 34); }      // 落下時拖著的一道光
          }
          break;
        case 'pound':                                    // 受刑吧：巨錘一下一下敲
          e = entIn(ents, s.id); if (e && e.alive) { s.x = e.x; s.y = e.y; }
          f = s.t / s.dur; o = f < 0.3 ? f / 0.3 : 1;
          drawHammer(g, s.x + s.side * 4, s.y - 8 - Math.round((1 - o) * 26), -Math.PI / 2 + s.side * (1.15 - o * 0.75), 3, 60, s.dark);
          break;
        case 'gone':                                     // 永久刪除：從腳開始一格一格變成方塊消失
          drawGone(g, s);
          break;
        case 'pillar':                                   // 巨錘第三段的光柱：一道細線落下 → 整根亮起 → 變細消失（只亮一次，不閃）
          u = s.t - s.warn;
          if (u < 0) { g.fillStyle = 'rgba(255,246,216,0.55)'; g.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 420, 2, Math.round(420 * (s.t / s.warn))); break; }
          f = clamp01(u / 0.42); k = Math.max(2, Math.round(s.r * 0.9 * (1 - f) * (1 - f)));
          g.fillStyle = f < 0.3 ? 'rgba(255,255,255,0.85)' : 'rgba(255,246,216,' + (0.7 * (1 - f)).toFixed(2) + ')'; g.fillRect(Math.round(s.x) - k, Math.round(s.y) - 420, k * 2, 420);
          g.fillStyle = 'rgba(217,168,58,' + (0.8 * (1 - f)).toFixed(2) + ')'; g.fillRect(Math.round(s.x) - k - 2, Math.round(s.y) - 420, 2, 420); g.fillRect(Math.round(s.x) + k, Math.round(s.y) - 420, 2, 420);
          break;
        case 'ring':                                     // 往外擴的一圈方塊（只擴一次，不閃）
          if (s.t < 0) break;                            // 還沒開始（排在後面的那一圈）
          f = s.t / s.dur; g.fillStyle = s.c;
          for (k = 0; k < s.n; k++) { var a = k / s.n * TAU + s.rot, r = s.r0 + (s.r1 - s.r0) * (1 - (1 - f) * (1 - f)), z = f < 0.6 ? 2 : 1; g.fillRect(Math.round(s.x + Math.cos(a) * r) - 1, Math.round(s.y + Math.sin(a) * r) - 1, z, z); }
          break;
      }
    }
    for (i = 0; i < bits.length; i++) { o = bits[i]; g.fillStyle = o.c; f = o.t < o.dur * 0.6 ? o.s : 1; g.fillRect(Math.round(o.x), Math.round(o.y), f, f); }
  }
  function dust(s, half, yy) { for (var i = -half; i <= half; i += 4) if (Math.random() < 0.75) bit(s.x + i, yy, rnd(-8, 8), rnd(-46, -18), rnd(0.3, 0.6), Math.random() < 0.5 ? PAPER : (Math.random() < 0.5 ? GOLD : INK), Math.random() < 0.6 ? 3 : 2, 0); }
  function drawGone(g, s) {
    var S = PA.Sprites, ch = S && S.char ? S.char(s.color, s.ch, s.lv) : null, cell, ax, ay, src, sx = 0, sy = 0, f = clamp01(s.t / s.dur), B = 4, rows, gone, keep, kf;
    if (!ch) return;
    if (ch.stand) {                                      // 站著的大圖（環繞世界之蛇，V0.20）：裁過、比例也不同，用它自己的 blit，露出來的部分用裁切
      kf = ch.frame(s.dir, 0); if (!kf) return;
      rows = Math.ceil(kf.h / B); gone = Math.floor(f * (rows + 1)); keep = Math.max(0, kf.h - gone * B); ay = s.y - ch.ay + kf.y;
      if (keep > 0) { g.save(); g.beginPath(); g.rect(Math.round(s.x - ch.ax + kf.x) - 1, Math.round(ay) - 1, Math.ceil(kf.w) + 2, keep + 1); g.clip(); ch.blit(g, kf, s.x, s.y); g.restore(); }
      if (gone !== s.row) { s.row = gone; dust(s, Math.min(20, kf.w / 2 - 1), ay + keep); }
      return;
    }
    cell = ch.cell || 16; ax = ch.ax === undefined ? cell / 2 : ch.ax; ay = ch.ay === undefined ? cell / 2 : ch.ay;
    if (ch.lazy && ch.frame) { kf = ch.frame(s.dir, 0); src = kf && kf.img; } else { src = ch.sheet; sy = s.dir * cell; }
    if (!src) return;
    rows = Math.ceil(cell / B); gone = Math.floor(f * (rows + 1)); keep = Math.max(0, cell - gone * B);
    if (keep > 0) g.drawImage(src, sx, sy, cell, keep, Math.round(s.x - ax), Math.round(s.y - ay), cell, keep);
    if (gone !== s.row) {                                // 這一列剛被刪掉：變成一排方塊往上飄
      s.row = gone; dust(s, Math.min(14, cell / 2 - 2), s.y - ay + keep);
    }
  }

  // ---------------------------------------------------------------- 系統視窗（只有當事人自己的畫面）
  var CSS = '#lt-wins{position:absolute;left:50%;top:17%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:calc(var(--u,10px)*0.5);pointer-events:none;z-index:40}' +
    '.lt-win{min-width:calc(var(--u,10px)*19);max-width:86vw;background:#0d0c12;border:2px solid #d9a83a;box-shadow:4px 4px 0 rgba(0,0,0,.55);color:#f4f1e6;font-size:calc(var(--u,10px)*1.05);line-height:1.45}' +
    '.lt-win .tt{background:#d9a83a;color:#0d0c12;padding:0 calc(var(--u,10px)*0.6);display:flex;justify-content:space-between;font-size:.85em;letter-spacing:.06em}' +
    '.lt-win .bd{padding:calc(var(--u,10px)*0.5) calc(var(--u,10px)*0.9);white-space:pre-line;text-align:center}' +
    '.lt-win .bar{height:calc(var(--u,10px)*0.5);margin:0 calc(var(--u,10px)*0.9) calc(var(--u,10px)*0.6);background:#262231;border:1px solid #8a6a22}' +
    '.lt-win .bar i{display:block;height:100%;width:0;background:#f4f1e6}' +
    '.lt-win.fail{border-color:#f4f1e6}.lt-win.fail .tt{background:#f4f1e6}' +
    '.lt-closed{filter:grayscale(1) brightness(.55);outline:2px solid #d9a83a;outline-offset:-2px}';
  function box() {
    if (winBox) return winBox;
    var d = document, host = d.getElementById && (d.getElementById('hud') || d.body), st;
    if (!host || !d.createElement) return null;
    if (!cssOn) { cssOn = true; st = d.createElement('style'); st.textContent = CSS; (d.head || host).appendChild(st); }
    winBox = d.createElement('div'); winBox.id = 'lt-wins'; host.appendChild(winBox);
    return winBox;
  }
  // 開一個視窗（同一個 key 再開 = 換內容、重新計時）。fill：true = 進度條從空填到滿（刪除）、false = 從滿倒數到空（Close）、null = 沒有進度條
  function win(key, title, text, secs, fill, fail) {
    var b = box(), w = wins[key], d = document, tt, x;
    if (!b) return;
    if (!w) {
      w = wins[key] = { el: d.createElement('div') };
      tt = d.createElement('div'); tt.className = 'tt'; w.tl = d.createElement('span'); x = d.createElement('span'); x.textContent = '×'; tt.appendChild(w.tl); tt.appendChild(x);
      w.bd = d.createElement('div'); w.bd.className = 'bd'; w.bar = d.createElement('div'); w.bar.className = 'bar'; w.fi = d.createElement('i'); w.bar.appendChild(w.fi);
      w.el.appendChild(tt); w.el.appendChild(w.bd); w.el.appendChild(w.bar); b.appendChild(w.el);
    }
    w.el.className = 'lt-win' + (fail ? ' fail' : ''); w.tl.textContent = title; w.bd.textContent = text;
    w.bar.style.display = fill === null ? 'none' : ''; w.t = 0; w.dur = secs; w.fill = fill; w.pc = -1;
  }
  function unwin(key) { var w = wins[key]; if (!w) return; if (w.el.parentNode) w.el.parentNode.removeChild(w.el); delete wins[key]; }
  function tickWins(dt) {
    var k, w, pc;
    for (k in wins) {
      w = wins[k]; w.t += dt;
      if (w.t >= w.dur) { unwin(k); continue; }
      if (w.fill === null) continue;
      pc = Math.round((w.fill ? w.t / w.dur : 1 - w.t / w.dur) * 20) * 5;      // 一格 5%，不是每一幀都改
      if (pc !== w.pc) { w.pc = pc; w.fi.style.width = pc + '%'; }
    }
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t) {
    var i, b, k, N = Net(), xs = N && N.xs, me = N ? N.myId : 0, l, on;
    for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; } b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * dt; b.vx *= Math.exp(-2.4 * dt); }
    for (i = shots.length - 1; i >= 0; i--) { b = shots[i]; b.t += dt; if (b.t >= b.dur) shots.splice(i, 1); }
    for (k in erasedAt) if (t - erasedAt[k] > 2) delete erasedAt[k];
    // 快照：誰身上有釘、被 Close、被固定、正在被刪除
    nailsBy = {}; closedBy = {}; heldBy = {}; eraseOn = {}; phaseBy = {};
    for (i = 0; i < 6; i++) myClosed[i] = 0;
    var music = -1;                                      // 樂曲已經播了幾秒（-1 = 沒有人在第二階段）
    if (xs) {
      for (l = xs.p || [], i = 0; i < l.length; i++) { phaseBy[l[i][0]] = [l[i][1], l[i][2], l[i][3], l[i][4]]; if (l[i][1] === 2 && l[i][4] > music) music = l[i][4]; }
      for (l = xs.n || [], i = 0; i < l.length; i++) nailsBy[l[i][0]] = [l[i][1], l[i][2]];
      for (l = xs.c || [], i = 0; i < l.length; i++) { closedBy[l[i][0]] = (closedBy[l[i][0]] || 0) + 1; if (l[i][0] === me && l[i][1] >= 0 && l[i][1] < 6) myClosed[l[i][1]] = l[i][2]; }
      for (l = xs.h || [], i = 0; i < l.length; i++) heldBy[l[i][0]] = l[i][1];
      for (l = xs.e || [], i = 0; i < l.length; i++) eraseOn[l[i][0]] = [l[i][2], l[i][3], l[i][1]];
    }
    for (i = 0; i < 3; i++) {                            // 被關掉的那一格技能：變暗、加框（只在變的時候改）
      on = myClosed[i] > 0;
      if (on !== slotCls[i]) { slotCls[i] = on; var el = document.getElementById && document.getElementById('hud-skill-' + i); if (el && el.classList) { box(); if (on) el.classList.add('lt-closed'); else el.classList.remove('lt-closed'); } }
    }
    for (k in riseAt) if (!phaseBy[k] && t - riseAt[k] > 2) delete riseAt[k];
    if (quietTo && t >= quietTo) { quietTo = 0; var au = Audio(); if (au && au.duck) au.duck(1); }      // 全場安靜結束
    if (PA.DiesIrae) PA.DiesIrae.sync(music >= 0, music);                                            // 〈震怒之日〉：全場同步；沒有人在第二階段就立刻中斷
    tickWins(dt);
  }
  function closed(f) { return myClosed[f] > 0; }
  function mapClosed() { return myClosed[5] > 0; }
  function erased(id, t) { return erasedAt[id] !== undefined && t - erasedAt[id] < 0.5; }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), H = ctx.HUD;
    if (ph === 6) { if (me) { H.toast(ck.kind === 'torment' ? ck.name + '：準心要指在身上有釘的敵人附近' : ck.name + '：準心要指在敵人附近', '#c9c6d2'); play('dry'); } return true; }
    if (ph !== 1) return true;
    act(v, 'cast', t);
    if (me) H.toast(ck.name, ck.color);
    return true;
  }
  function onEvent(e, t, ctx) {
    var id = e[1], v = ctx.V(id), p = ctx.entOf(id), me = id === ctx.me, q, qp, c, w, st, i, s, x, y, F = FX();
    switch (e[0]) {
      case 'xw':                                         // 出手：光輪亮、錘影出現、光線拼成巨錘
        c = ctx.charOfId(id); w = hammerOf(c); if (!w) break;
        st = stepOf(w, e[2], reachOf(id, c));
        v.ltHm = { t0: t, st: st, step: e[2], wind: e[3], form: w.hammer.form, gone: false };
        if (!ctx.quiet && p) { play('ltform', p.x, p.y, undefined, me ? 0.8 : 0.5); burst(p.x, p.y - 4, 5, 40, PAL, undefined, 0, -30); }
        break;
      case 'xh':                                         // 打下去
        if (ctx.quiet) break;
        x = e[3]; y = e[4];
        c = ctx.charOfId(id); w = hammerOf(c); st = w ? stepOf(w, e[2], reachOf(id, c)) : null; if (!st) break;
        if (st.smash) {
          play('ltsmash', x, y, undefined, me ? 1 : 0.7);
          shot('ring', x, y, 0.32, { r0: 8, r1: st.push || st.radius, n: 28, c: LIGHT, rot: 0 });
          burst(x, y, 22, 150, PAL, undefined, 0, 140, true); burst(x, y, 8, 80, PALK, undefined, 0, 160, true);
          if (F && (me || e[6] > 0)) F.shake(me ? 5 : 3, 0.3);
          if (RS) { RS.add('pool', { x: x, y: y, r: st.radius * 0.8, m: 'white', at: 0.08, t: 0.9 }); RS.mark('crack', { x: x, y: y, r: st.radius * 0.6, m: 'gold', t: 6 }); }
        } else {
          play('ltswing', x, y, undefined, me ? 0.9 : 0.55);
          if (e[6] > 0) play('ltbell', x, y, e[2], me ? 0.9 : 0.6);
          var half = st.arc * D2R / 2, side = st.back ? -1 : 1;
          for (i = 0; i < 9; i++) { var a = e[5] + side * (-half + i / 8 * 2 * half); bit(x + Math.cos(a) * st.range, y + Math.sin(a) * st.range, Math.cos(a) * 30, Math.sin(a) * 30, 0.3, PAL[i & 3], 2, 0); }
          if (RS) RS.add('arc', { x: x, y: y, r: st.range - 6, a: e[5], half: half, th: 10, m: 'gold', at: 0.1, t: 0.45 });
        }
        break;
      case 'xi':                                         // 免疫：光輪閃一下，「無效」
        act(v, 'flash', t);
        if (!ctx.quiet && p && F) { F.number(p.x, p.y - lift() - 6, '無效', LIGHT, 1); play('ltdeny', p.x, p.y, undefined, me ? 0.7 : 0.5); shot('ring', p.x, p.y, 0.25, { r0: 8, r1: 20, n: 16, c: GOLD2, rot: 0.2 }); }
        break;
      case 'xn':                                         // 釘的數量變了
        if (!ctx.quiet && p && e[2] > 0) { play('ltnail', p.x, p.y, e[2], id === ctx.me ? 0.8 : 0.5); burst(p.x, p.y - 8, 4, 50, PALK, -Math.PI / 2, 0.8, 120); }
        break;
      case 'xc':                                         // Close
        if (p && !ctx.quiet) { play('ltclose', p.x, p.y, undefined, me ? 1 : 0.6); shot('ring', p.x, p.y, 0.3, { r0: 6, r1: 26, n: 20, c: GOLD, rot: 0 }); burst(p.x, p.y - 10, 10, 70, PALK, undefined, 0, 60, true); if (F) F.number(p.x, p.y - 26, 'Close', GOLD2, 1); }
        if (me) win('c' + e[2], '系統維護工具', '已關閉：' + (FN_NAMES[e[2]] || '功能'), e[3], false);
        break;
      case 'xb':                                         // 按了被關掉的功能
        if (me) { ctx.HUD.toast('已關閉：' + (FN_NAMES[e[2]] || '功能'), '#c9c6d2'); play('dry'); }
        break;
      case 'xj':                                         // 審判
        if (e[2] === 1) {
          s = shot('judg', e[4], e[5], e[7] + e[8] * e[9] + 1, { id: e[3], r: e[6], warn: e[7], n: e[8], gap: e[9], hit: 0, rot: (e[3] * 2.4) % TAU });
          if (!ctx.quiet) play('ltwarn', e[4], e[5], undefined, me ? 0.8 : 0.6);
        } else {
          for (i = 0; i < shots.length; i++) if (shots[i].k === 'judg' && shots[i].id === e[3]) { s = shots[i]; s.hit = e[7] + 1; q = spotOf(s, e[7]); }
          if (ctx.quiet) break;
          x = q ? q.x : e[4]; y = q ? q.y : e[5];
          play('ltdrop', x, y, e[7], me ? 0.9 : 0.7);
          shot('ring', e[4], e[5], 0.3, { r0: 10, r1: e[6], n: 30, c: e[7] & 1 ? GOLD2 : LIGHT, rot: e[7] });
          burst(x, y, 12, 110, PAL, undefined, 0, 150, true); burst(x, y, 6, 70, PALK, undefined, 0, 170, true);
          if (F && (me || e[8] > 0)) F.shake(2.5, 0.18);
          if (RS) { RS.mark('crack', { x: x, y: y, r: 12, m: 'gold', t: 5 }); if (e[7] === 0) RS.add('pool', { x: e[4], y: e[5], r: e[6] * 0.7, m: 'gold', at: 0.5, t: 0.9, dim: 1 }); }
        }
        break;
      case 'xt':                                         // 受刑吧
        qp = ctx.entOf(e[3]);
        if (e[2] === 1) {
          act(v, 'torment', t); v.ltHold = e[6];
          if (!ctx.quiet && qp) { play('ltpin', qp.x, qp.y, undefined, 0.8); burst(qp.x, qp.y, 10, 60, PAL, -Math.PI / 2, 0.6, -40); }
          if (e[3] === ctx.me && e[5]) ctx.HUD.toast('被釘在半空', GOLD2);
        } else if (e[2] === 2) {
          if (ctx.quiet || !qp) break;
          shot('pound', qp.x, qp.y, 0.22, { id: e[3], side: e[4] & 1 ? 1 : -1, dark: !!phaseBy[id] });
          play('ltbell', qp.x, qp.y, e[4], 0.9);
          burst(qp.x, qp.y - 6, 9, 100, PAL, undefined, 0, 120, true);
          if (F && (me || e[3] === ctx.me)) F.shake(3, 0.16);
          if (e[4] === e[5] && RS) RS.add('pool', { x: qp.x, y: qp.y, r: 18, m: 'gold', at: 0.1, t: 0.8 });
        } else if (v.ltK === 'torment') v.ltK = '';
        break;
      case 'xp':                                         // 第二階段：1 進入（全場都收得到）、2 「保存」受擊、3 「保存」碎了
        if (e[2] === 1) {
          riseAt[id] = t; v.ltHm = null;
          if (ctx.quiet) break;
          play('ltrise', undefined, undefined, undefined, 1);                       // 最後一聲鐘，然後全場安靜
          var au = Audio(); if (au && au.duck) { au.duck(0); quietTo = t + e[5]; }
          ctx.HUD.toast('「震怒之日」', LIGHT);
          shot('ring', e[3], e[4], 0.5, { r0: 60, r1: 10, n: 36, c: INK, rot: 0 });             // 光往裡收
          shot('ring', e[3], e[4], 0.6, { r0: 12, r1: 90, n: 44, c: GOLD2, rot: 0.3, t: -0.55 });   // 再亮起、往外擴
          burst(e[3], e[4], 16, 60, PALK, undefined, 0, -20, true);
          if (F) F.shake(me ? 6 : 3, 0.5);
        } else {
          if (ctx.quiet || !p) break;
          if (F && e[5] > 0) F.number(p.x, p.y - lift() - 8, '保存 -' + e[5], GOLD2, 1);
          if (e[2] === 2) { play('ltshield', p.x, p.y, undefined, me ? 0.9 : 0.6); burst(p.x, p.y, 5, 90, [GOLD2, GOLD, LIGHT], undefined, 0, 0); }
          else {
            play('ltbreak', p.x, p.y, undefined, 1);
            for (i = 0; i < RING_TEXT.length; i += 2) { var ga = i / RING_TEXT.length * TAU; bit(p.x + Math.cos(ga) * RING_R, p.y - lift() + Math.sin(ga) * RING_R, Math.cos(ga) * rnd(40, 110), Math.sin(ga) * rnd(40, 110), rnd(0.4, 0.8), i & 2 ? GOLD : GOLD2, 2, 90); }
            shot('ring', p.x, p.y - lift(), 0.4, { r0: RING_R, r1: RING_R + 34, n: 40, c: GOLD, rot: 0 });
            if (F) { F.number(p.x, p.y - lift() - 20, '「保存」破碎', LIGHT, 1); F.shake(4, 0.3); }
            if (me) ctx.HUD.toast('「保存」破碎：再受任何傷害就會死亡', '#ffb0a0');
          }
        }
        break;
      case 'xr':                                         // 巨錘第三段的光柱：1 預告、2 落下
        if (e[2] === 1) shot('pillar', e[3], e[4], e[6] + 0.45, { r: e[5], warn: e[6] });
        else if (!ctx.quiet) {
          play('ltpillar', e[3], e[4], undefined, me ? 1 : 0.75);
          burst(e[3], e[4], 18, 130, PAL, -Math.PI / 2, 1.2, -60, true); burst(e[3], e[4], 8, 90, PALK, undefined, 0, 150, true);
          if (F && (me || e[6] > 0)) F.shake(me ? 4 : 2.5, 0.22);
          if (RS) RS.add('pool', { x: e[3], y: e[4], r: e[5] * 0.7, m: 'white', at: 0.05, t: 0.8 });
        }
        break;
      case 'xd':                                         // Shift+Delete
        qp = ctx.entOf(e[3]);
        if (e[2] === 1) {
          if (!ctx.quiet && qp) play('lterase', qp.x, qp.y, undefined, 0.8);
          if (e[3] === ctx.me) win('del', '永久刪除', '正在永久刪除「' + ctx.nameOf(e[3]) + '」…\n此動作無法復原', e[4], true);
          if (me) ctx.HUD.toast('正在永久刪除「' + ctx.nameOf(e[3]) + '」…', PAPER);
        } else if (e[2] === 2) {
          erasedAt[e[3]] = t; if (e[3] === ctx.me) unwin('del');
          if (ctx.quiet) break;
          c = ctx.charOfId(e[3]);
          i = PA.Leviathan && PA.Leviathan.standOf(c) && qp;      // 站立圖只有正面、背面、側面，照它自己的方向挑（V0.40）；lv = 溫迪戈長到第幾級
          shot('gone', e[4], e[5], 0.9, { ch: c ? c.idx : 0, lv: qp && c && c.hunger ? C.hungerOfBits(c, qp.ps || 0) : 0, color: (((qp && qp.cid) || e[3]) - 1) % 16, dir: i ? PA.Leviathan.row(qp, ctx.V(e[3])) : qp ? ((Math.round(qp.aim / (Math.PI / 4)) % 8) + 8) % 8 : 2, row: -1 });
          play('lterased', e[4], e[5], undefined, 1);
        } else if (e[2] === 3) {
          if (e[3] === ctx.me) win('del', '永久刪除', '刪除失敗', 1.4, null, true);
          if (me) ctx.HUD.toast('刪除失敗', '#c9c6d2');
          if (!ctx.quiet && qp) { if (F) F.number(qp.x, qp.y - 28, '刪除失敗', PAPER, 1); play('ltfail', qp.x, qp.y, undefined, 0.8); }
        } else if (e[2] === 4) {
          if (!ctx.quiet && qp) { play('lterased', qp.x, qp.y, undefined, 0.9); burst(qp.x, qp.y, 18, 120, [PAPER, GOLD, INK], undefined, 0, 0, true); if (F) F.shake(4, 0.25); }
        }
        break;
    }
  }
  function reset() {
    bits.length = shots.length = 0; erasedAt = {}; nailsBy = {}; closedBy = {}; heldBy = {}; eraseOn = {}; phaseBy = {}; riseAt = {};
    if (quietTo) { quietTo = 0; var au = Audio(); if (au && au.duck) au.duck(1); }
    if (PA.DiesIrae) PA.DiesIrae.stop();
    for (var k in wins) unwin(k);
  }

  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Liturgy.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Liturgy = {
    isMine: isMine, isPriest: isPriest, marked: marked, lift: lift, closed: closed, mapClosed: mapClosed, erased: erased, fnNames: FN_NAMES,
    pose: guard('pose', pose, false, -1), under: guard('under', under, true), over: guard('over', over, true), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true),
    update: guard('update', update), onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent), reset: reset,
    debug: { calls: calls, errs: errSeen, get made() { return made; }, lists: { bits: bits, shots: shots }, store: store, wins: wins, hammer: hammerImg, phase: function (id) { return phaseBy[id] || null; }, rise: function (id) { return riseAt[id]; }, get quiet() { return quietTo; } }
  };
})();
