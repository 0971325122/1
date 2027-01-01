/*
 * PIXEL ARENA - 測試用角色「利刃」重做的畫面（V0.65）：國度、豎著的長刀、寫在身上的算式、空洞、趨同性消耗的雜訊、原地的那一個自己、畫面錯開一格
 *
 * 伺服器的事件、快照格式寫在 server/blade.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/blademan.js。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Realm（找「V0.65」）：
 *   render.js  地面 → ground()；畫人之前 → echoes()；最上層 → top()；畫面空間 → screen()
 *   game.js    Z 開頭的事件 → onEvent()；命中 → onHit()；resetWorld → reset()；每一幀給 HUD → hudOf()
 *   net.js     快照的 rq / vq / eq（放在 Net.eq2）/ ec / cq 存在 Net 上；Zh 的那一個快照不內插（直接出現，中間沒有過程）
 *
 * 顏色：純黑為主，邊緣是暗紅色的雜訊。
 * 國度很大（直徑 520 px），所以不是每一幀重畫：切成 4×4 的小塊，照「什麼時候淹到、什麼時候退掉」排好順序，每一幀只補上、擦掉剛輪到的那幾塊，
 * 畫在自己的一張畫布上，再整張貼出去。表面的漣漪、浮出來的算式、邊緣的雜訊都是事先算好的小圖，只貼看得到的。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CHARACTERS, TAU = Math.PI * 2, NONE = [];
  function FX() { return PA.FX; }
  function Net() { return PA.Net; }
  var K = ['#020103', '#09060b', '#120c14', '#1c1018'], R = ['#2b0a12', '#56121f', '#8c1220', '#c4283a', '#ff7480'];
  var B = 4, SIZE = 544, HALF = SIZE / 2, RAD = 260;      // 一塊幾 px、國度畫布的邊長；小塊是照半徑 260 排的，別的半徑照比例縮放
  var store = {}, made = 0, errSeen = {}, worlds = {}, pits = {}, fx = [], bits = [], tears = [], rowT = {}, order = null, MAXBITS = 90;

  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function play(n, x, y, arg, vol) { var a = PA.Audio; if (a) a.play(n, x, y, arg, vol); }
  function hash(a, b, c) { var h = (a * 374761393 + b * 668265263 + (c || 0) * 974634777) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function guard(name, fn) { return function () { try { return fn.apply(null, arguments); } catch (e) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[Realm.' + name + ']', e); } } }; }
  function img(key, w, h, draw) { var s = store[key], c; if (s) return s; c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); made++; return (store[key] = c); }
  function px(g, x, y, c, w, h) { g.fillStyle = c; g.fillRect(x, y, w || 1, h || 1); }
  function inView(x, y, m) { var v = ground.cam, W = PA.View; return !v || !W || (x > v.x - m && y > v.y - m && x < v.x + W.w + m && y < v.y + W.h + m); }

  // ---------------------------------------------------------------- 算式：系統的字縮到很小再取門檻值，變成一格一格的像素字
  var LINES = ['∂Ψ/∂t = −iĤΨ', '∇×F = 0', 'Σ pₙ ln pₙ', 'lim x→0', '∮ dS ≥ 0', 'det(A−λI)=0', '∫ ρ dV → 0', 'x ∈ ∅', 'f(x) = f(y)', '∀ε ∃δ', 'n → ∞', 'P(A|A) = 1'];
  // level 0 ~ 3：浮出來幾成（一排一排的點陣，不是淡入）；col 顏色
  function strip(i, level, col) {
    return img('s' + i + ':' + level + ':' + col, 84, 11, function (g0) {
      var g = reader();
      g.font = '9px "Cambria Math", "DejaVu Sans", "Noto Sans", serif'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(LINES[i], 1, 6);
      var im = g.getImageData(0, 0, 84, 11), d = im && im.data; g.clearRect(0, 0, 84, 11); g = g0; var on = [], x, y, w = 8; if (!d || !d.length) return;
      for (y = 0; y < 11; y++) for (x = 0; x < 84; x++) if (d[(y * 84 + x) * 4 + 3] > 105) { on.push(x, y); if (x > w) w = x; }
      strip.w[i] = w + 2;
      var keep = function (a, b) { return level >= 3 || ((a + b * 2) % 4) <= level; }, k;
      g.fillStyle = col; for (k = 0; k < on.length; k += 2) if (keep(on[k], on[k + 1])) g.fillRect(on[k], on[k + 1], 1, 1);
    });
  }
  strip.w = [];
  // 讀像素專用的小畫布（放在 CPU 上，讀回來才不會卡）
  function reader() { if (!reader.g) { var c = document.createElement('canvas'); c.width = 84; c.height = 11; reader.g = c.getContext('2d', { willReadFrequently: true }); } return reader.g; }

  // 寫在身上的那幾行：3×5 的小字（自己畫的點陣），行跟行之間留一格，寫滿四行也分得清楚
  var TINY = { x: '.../#.#/.#./#.#/...', f: '.##/.#./###/.#./.#.', '(': '.#/#./#./#./.#', ')': '#./.#/.#/.#/#.', '=': '.../###/.../###/...', '0': '###/#.#/#.#/#.#/###', '1': '.#./##./.#./.#./###', '/': '..#/..#/.#./#../#..', '∂': '.##/..#/###/#.#/###', t: '.#./###/.#./.#./.##', '<': '..#/.#./#../.#./..#', 'Σ': '###/#../.#./#../###', p: '.../##./#.#/##./#..', '→': '...../...#./#####/...#./.....', '∞': '...../##.##/#.#.#/##.##/.....', '∫': '.##/.#./.#./.#./##.', d: '..#/..#/.##/#.#/.##', n: '.../##./#.#/#.#/#.#', '-': '.../.../###/.../...', y: '#.#/#.#/.##/..#/##.' };
  var ROWS = ['∂x/∂t<0', 'Σp=1', '∫dx→0', 'f(x)=x', 'n→∞', 'x=y', 'p(1-p)', 'x-x=0', 't→0'];
  function row(i, level, col) {
    i %= ROWS.length;
    return img('r' + i + ':' + level + ':' + col, 44, 7, function (g) {
      var on = [], x = 1, k, j, a, q; for (k = 0; k < ROWS[i].length; k++) { q = TINY[ROWS[i][k]].split('/'); for (j = 0; j < 5; j++) for (a = 0; a < q[j].length; a++) if (q[j][a] === '#' && (level >= 3 || (x + a + j * 2) % 4 <= level)) on.push(x + a, 1 + j); x += q[0].length + 1; }
      row.w[i] = x; for (k = 0; k < on.length; k += 2) px(g, on[k] - 1, on[k + 1] - 1, K[0], 3, 3); for (k = 0; k < on.length; k += 2) px(g, on[k], on[k + 1], col);
    });
  }
  row.w = [];

  // ---------------------------------------------------------------- 國度
  // 每一小塊什麼時候淹到（u：擴散的幾成）、什麼時候退掉（w：消退的幾成）。所有國度共用一份
  function tongue(a) { return 1 + 0.16 * Math.max(0, Math.sin(a * 5 + 0.7) + 0.6 * Math.sin(a * 11 + 2)); }      // 有幾道舌頭先湧出去
  var parts = [], partJ = -99;
  // 一次只算 rows 排（事先準備的時候分很多次做完；還沒做完就要用，就一口氣做完）
  function blockRows(rows) {
    var n = Math.floor(HALF / B), i, j; if (partJ === -99) partJ = -n;
    for (; partJ < n && rows > 0; partJ++, rows--) for (j = partJ, i = -n; i < n; i++) {
      var x = i * B + B / 2, y = j * B + B / 2, d = Math.hypot(x, y); if (d > RAD + 6) continue;
      var a = Math.atan2(y, x), jit = hash(i, j, 7), edge = RAD - 3 + 3 * Math.sin(a * 9 + 1) + 3 * Math.sin(a * 17 + 2) + 2 * Math.sin(a * 31); if (d > edge) continue;
      var dd = Math.min(1, d / (RAD * tongue(a)));
      parts.push({ x: x - B / 2, y: y - B / 2, u: Math.max(0, 1 - Math.sqrt(1 - dd) - 0.03 * jit), w: Math.max(0, 1 - d / RAD) + (jit - 0.5) * 0.07 });
    }
    return partJ >= n;
  }
  function blocks() {
    if (order) return order;
    blockRows(1e9); order = { grow: parts, fade: null };
    parts.sort(function (p, q) { return p.u - q.u; }); return order;
  }
  function fades() { var O = blocks(); return O.fade || (O.fade = O.grow.slice().sort(function (p, q) { return p.w - q.w; })); }
  function tile() {
    return img('tile', 96, 96, function (g) {
      var x, y, v; g.fillStyle = K[0]; g.fillRect(0, 0, 96, 96);
      // 幾乎全黑，只有幾道像液體流過的細紋（兩端接得起來，鋪開看不出接縫）
      for (y = 0; y < 96; y++) for (x = 0; x < 96; x++) {
        v = Math.sin((x + 11 * Math.sin(y / 96 * TAU) + 5 * Math.sin(y / 96 * TAU * 3)) / 96 * TAU) + Math.sin((y + 13 * Math.sin(x / 96 * TAU) + 4 * Math.sin(x / 96 * TAU * 4)) / 96 * TAU * 2);
        if (Math.abs(v - 0.35) < 0.035) px(g, x, y, K[1]); else if (Math.abs(v + 0.8) < 0.025) px(g, x, y, hash(x, y, 2) > 0.7 ? R[0] : K[1]);
      }
    });
  }
  // 國度的畫布：用完洗乾淨留著給下一次
  var pool = [];
  function plate() { var cv = document.createElement('canvas'); cv.width = cv.height = SIZE; var g = cv.getContext('2d'); made++; g.translate(HALF, HALF); return { cv: cv, g: g }; }
  function giveBack(w) { if (w.plate && pool.length < 2) { w.g.clearRect(-HALF, -HALF, SIZE, SIZE); pool.push(w.plate); } }
  function worldOf(r, now) {
    var w = worlds[r[0]]; if (w) { w.seen = now; return w; }
    var p = pool.pop() || plate(), cv = p.cv, g = p.g;
    return (worlds[r[0]] = { cv: cv, g: g, plate: p, t0: now - r[4], gi: 0, fi: 0, holes: [], seen: now, pat: g.createPattern ? g.createPattern(tile(), 'repeat') : null });
  }
  function inHole(w, x, y, m) { for (var i = 0; i < w.holes.length; i++) { var h = w.holes[i]; if (Math.hypot(x - h.x, y - h.y) < h.r + (m || 0)) return true; } return false; }
  function fill(w, list, from, test, erase) {
    var g = w.g, i = from, b, any = false; g.beginPath();
    for (; i < list.length && test(list[i]); i++) { b = list[i]; if (!erase && inHole(w, b.x, b.y)) continue; g.rect(b.x, b.y, B, B); any = true; }
    if (any) { g.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; g.fillStyle = erase || !w.pat ? K[0] : w.pat; g.fill(); g.globalCompositeOperation = 'source-over'; }
    return i;
  }
  // 現在的半徑（和伺服器的 realmR 一樣）
  function radius(r, t) { if (t < r[5]) { var k = 1 - t / r[5]; return r[3] * (1 - k * k); } return t < r[6] ? r[3] : r[3] * Math.max(0, 1 - (t - r[6]) / r[7]); }

  function dust(f) {                                       // 邊緣的雜訊：一撮暗紅的點，四格慢慢變
    return img('dust' + f, 16, 16, function (g) {
      for (var i = 0; i < 26; i++) { var a = hash(i, f, 3) * TAU, d = Math.pow(hash(i, 5, 4), 0.7) * 7, v = hash(i, 9, 5); px(g, 8 + Math.cos(a) * d + hash(i, f, 6) * 2 - 1 | 0, 8 + Math.sin(a) * d + hash(f, i, 6) * 2 - 1 | 0, v > 0.9 ? R[3] : v > 0.55 ? R[2] : v > 0.25 ? R[1] : K[0], v > 0.7 ? 2 : 1, 1); }
    });
  }
  function ripple(f) {                                     // 表面的漣漪：六格，一圈扁的波紋往外推開
    return img('rip' + f, 44, 22, function (g) {
      var r = 4 + f * 3, n = 40, i; for (i = 0; i < n; i++) if (f < 4 || i % 2) px(g, 22 + Math.cos(i / n * TAU) * r | 0, 11 + Math.sin(i / n * TAU) * r * 0.45 | 0, i % 5 === 0 ? R[1] : f < 3 ? '#2a1a26' : K[3], 2, 1);
      if (f < 2) px(g, 20, 10, '#3a2230', 4, 2);
    });
  }
  // 豎著的長刀：ang 刀身指向哪裡（90 = 直直往上）；up 從地面冒出來幾成
  function sword(ang, up) {
    return img('sw' + ang + ':' + up, 84, 56, function (g) {
      var L = 38, a = ang / 180 * Math.PI, ux = Math.cos(a), uy = -Math.sin(a), vx = -uy, vy = ux, i, x, y, n = Math.round(L * up);
      for (i = 0; i < n; i++) {
        var s = i + (L - n) * 0; x = 42 + ux * s; y = 46 + uy * s * 0.98;
        if (s < 26) { px(g, Math.round(x - vx), Math.round(y - vy), '#15141b', 2, 2); px(g, Math.round(x), Math.round(y), s % 9 === 4 ? '#8d93a8' : '#4b4e5e'); px(g, Math.round(x + vx), Math.round(y + vy), '#c9cddc'); if (s < 5) px(g, Math.round(x + vx), Math.round(y + vy), R[2]); }
        else if (s < 28) { for (var j = -4; j <= 4; j++) px(g, Math.round(x + vx * j), Math.round(y + vy * j), j % 2 ? '#2a2c38' : '#70748a'); }
        else { px(g, Math.round(x - vx), Math.round(y - vy), '#0e0d13', 2, 2); px(g, Math.round(x), Math.round(y), s % 3 ? '#17161d' : R[2], 1, 2); }
      }
    });
  }

  // ---------------------------------------------------------------- 事先準備：房間裡有人用這一類角色，就一幀做一點，真的打開國度的時候才不會卡
  var todo = null;
  function warm() {
    var ro = Net().roster || {}, id, i, k, any = false; if (todo && !todo.length) return;
    for (id in ro) if (C.at(ro[id].ch).paradigm) { any = true; break; } if (!any) return;
    if (!todo) {
      todo = []; var job = function (f) { var b = Array.prototype.slice.call(arguments, 1); todo.push(function () { f.apply(null, b); return true; }); };
      todo.push(function () { return blockRows(10); }); job(blocks); job(fades); job(tile); job(function () { if (!pool.length) pool.push(plate()); });
      for (i = 0; i < 4; i++) { job(dust, i); for (k = 1; k < 5; k++) job(hole, k, i); } for (i = 0; i < 6; i++) job(ripple, i); for (i = 0; i < 7; i++) job(split, i); for (i = 0; i < 8; i++) job(fold, i);
      [0.3, 0.6, 0.85, 1].forEach(function (u) { job(sword, 90, u); }); [82, 66, 42, 14, 2, 6, 0].forEach(function (u) { job(sword, u, 1); });
      for (i = 0; i < LINES.length; i++) for (k = 0; k < 4; k++) job(strip, i, k, k > 1 ? R[2] : R[1]);
      for (i = 0; i < ROWS.length; i++) { job(row, i, 3, R[4]); job(row, i, 3, '#ffd0d4'); }
    }
    if (todo[0]()) todo.shift();
  }

  function ground(g, cam, now) {
    ground.cam = cam; warm();
    var list = Net().rq || NONE, i, j, k, id;
    for (i = 0; i < list.length; i++) drawRealm(g, list[i], now);
    for (id in worlds) if (now - worlds[id].seen > 0.5) { leave(worlds[id]); giveBack(worlds[id]); delete worlds[id]; }
    // 空洞：打開兩格、合起來三格，中間一圈一圈往裡轉
    list = Net().vq || NONE;
    for (i = 0; i < list.length; i++) {
      var v = list[i], o = pits[v[0]] || (pits[v[0]] = { t0: now, x: v[1], y: v[2] }); o.seen = now; if (!inView(v[1], v[2], 30)) continue;
      j = now - o.t0; k = Math.max(1, Math.min(4, v[4] < 0.24 ? Math.ceil(v[4] / 0.06) : j < 0.12 ? 2 + Math.floor(j / 0.06) : 4));
      g.drawImage(hole(k, Math.floor(now * 7) % 4), v[1] - 26, v[2] - 26);
    }
    for (id in pits) { o = pits[id]; if (now - o.seen > 0.1) { delete pits[id]; if (PA.Residue) PA.Residue.add('pool', { x: o.x, y: o.y, r: 18, m: 'void', dim: 1, at: 0, t: 1 }); } }
  }
  // 消退完：中心留一攤黑，照殘留規則慢慢剝掉
  function leave(w) { if (w.x !== undefined && PA.Residue && Net().joined) PA.Residue.add('pool', { x: w.x, y: w.y, r: 34, m: 'void', dim: 1, at: 0, t: 1.6 }); }
  function drawRealm(g, r, now) {
    var w = worldOf(r, now), t = now - w.t0, x = r[1], y = r[2], O = blocks(), sc = r[3] / RAD, i, k, q = low();
    if (t < r[4] - 0.3 || t > r[4] + 0.3) { w.t0 = now - r[4]; t = r[4]; }      // 和伺服器差太多（分頁剛回來）：對回去
    w.x = x; w.y = y;
    for (i = 9; i + 2 < r.length; i += 3) if (w.holes.length < (i - 9) / 3 + 1) w.holes.push({ x: (r[i] - x) / sc, y: (r[i + 1] - y) / sc, r: r[i + 2] / sc, t: now, k: 0 });
    for (i = 0; i < w.holes.length; i++) { var h = w.holes[i]; if (h.k < 1) { h.k = Math.min(1, (now - h.t) / 0.2 + 0.2); cut(w, O, h); } }
    if (w.gi < O.grow.length) { k = t / r[5]; w.gi = fill(w, O.grow, w.gi, function (b) { return b.u <= k; }, false); }
    if (t > r[6]) { k = (t - r[6]) / r[7]; w.fi = fill(w, fades(), w.fi, function (b) { return b.w <= k; }, true); }
    var rad = radius(r, t); if (!inView(x, y, r[3] + 20)) return;
    g.globalAlpha = 0.9; g.drawImage(w.cv, x - HALF * sc, y - HALF * sc, SIZE * sc, SIZE * sc); g.globalAlpha = 1;
    // 漣漪、浮出來又沉下去的算式：位置每一輪換一次
    var n = q ? 8 : 18, j, P, m, f, a, d, sx, sy, im;
    for (j = 0; j < n; j++) {
      var eq = j % 2 === 1; P = eq ? 3.1 : 1.5; m = Math.floor(t / P + j * 0.37); f = t / P + j * 0.37 - m;
      a = hash(r[0], j, m) * TAU; d = Math.sqrt(hash(j, m, r[0])) * (r[3] - 34); if (d > rad - 26) continue;
      sx = x + Math.cos(a) * d; sy = y + Math.sin(a) * d; if (!inView(sx, sy, 50) || inHole(w, (sx - x) / sc, (sy - y) / sc, 20)) continue;
      if (!eq) { im = ripple(Math.min(5, Math.floor(f * 6))); g.drawImage(im, Math.round(sx) - 22, Math.round(sy) - 11); continue; }
      k = Math.floor(hash(m, j, 3) * LINES.length); i = f < 0.16 ? Math.floor(f / 0.04) : f > 0.8 ? Math.max(0, 3 - Math.floor((f - 0.8) / 0.05)) : 3;
      im = strip(k, i, i > 1 ? R[2] : R[1]); g.drawImage(im, Math.round(sx - (strip.w[k] || 40) / 2), Math.round(sy) - 5);
    }
    // 邊緣的雜訊
    n = Math.max(8, Math.round(rad * TAU / (q ? 20 : 11))); var fr = Math.floor(now * 4);
    for (j = 0; j < n; j++) { a = j / n * TAU; d = Math.min(r[3] - 3 * sc + 4 * Math.sin(a * 9 + 1), t < r[5] ? rad * tongue(a) : rad); sx = x + Math.cos(a) * d; sy = y + Math.sin(a) * d; if (inView(sx, sy, 10) && !inHole(w, (sx - x) / sc, (sy - y) / sc)) g.drawImage(dust((fr + j * 3) % 4), Math.round(sx) - 8, Math.round(sy) - 8); }
    for (i = 0; i < w.holes.length; i++) { h = w.holes[i]; n = Math.round(h.r * sc * h.k * TAU / 13); for (j = 0; j < n; j++) { a = j / n * TAU; sx = x + (h.x + Math.cos(a) * h.r * h.k) * sc; sy = y + (h.y + Math.sin(a) * h.r * h.k) * sc; if (Math.hypot(sx - x, sy - y) < rad && inView(sx, sy, 10)) g.drawImage(dust((fr + j) % 4), Math.round(sx) - 8, Math.round(sy) - 8); } }
  }
  // 中心的長刀：從黑色裡升起來；時間到慢慢倒下。畫在屍體的上面、人的下面
  function blades(g, now) {
    var l = Net().rq || NONE, i, r, w, t, k, sw, fr = Math.floor(now * 4) % 4;
    for (i = 0; i < l.length; i++) {
      r = l[i]; w = worlds[r[0]]; if (!w || !inView(r[1], r[2], 60)) continue; t = now - w.t0; if (t < 0.3 || inHole(w, 0, 0) || radius(r, t) < 6) continue;
      k = t - r[6]; sw = t < 0.5 ? sword(90, [0.3, 0.6, 0.85][Math.min(2, Math.floor((t - 0.3) / 0.067))]) : k < 0 ? sword(90, 1) : sword([82, 66, 42, 14, 2, 6, 0][Math.min(6, Math.floor(k / 0.055))], 1);
      g.drawImage(sw, r[1] - 42, r[2] - 46); if (k < 0.1) g.drawImage(dust(fr), r[1] - 8, r[2] - 5);
    }
  }
  function cut(w, O, h) {
    var g = w.g, L = O.grow, i, b, r = h.r * h.k; g.beginPath();
    for (i = 0; i < L.length; i++) { b = L[i]; if (Math.hypot(b.x + 2 - h.x, b.y + 2 - h.y) < r - 2 * hash(b.x, b.y, 8)) g.rect(b.x, b.y, B, B); }
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fill(); g.globalCompositeOperation = 'source-over';
  }
  function hole(k, f) {
    return img('hole' + k + ':' + f, 52, 52, function (g) {
      var r = [0, 6, 12, 17, 20][k], x, y, d, a; for (y = -26; y < 26; y++) for (x = -26; x < 26; x++) {
        d = Math.hypot(x + 0.5, y + 0.5); a = Math.atan2(y, x); var e = r + 2 * Math.sin(a * 7 + f * 1.57) + hash(x, y, f) * 2 - 1;
        if (d < e - 2) { var s = Math.sin(a * 2 + d * 0.5 - f * 1.57); px(g, 26 + x, 26 + y, s > 0.93 && d > 4 ? R[0] : K[0]); } else if (d < e + 2 && hash(x, y, f + 9) > 0.4) px(g, 26 + x, 26 + y, hash(y, x, f) > 0.75 ? R[3] : R[2]);
      }
    });
  }

  // ---------------------------------------------------------------- 原地的那一個：真的自己，所以照一般的人畫（draw = render.js 的 drawPlayer）
  var pair = [];
  function doubles() { return pair; }                     // 這一幀還留在原地的那幾個（render.js 畫血條用：兩個都是真的，兩個都有血條）
  function echoes(g, now, ents, draw) {
    blades(g, now); pair.length = 0;
    var l = Net().ec || NONE, i, e, c, k;
    for (i = 0; i < l.length; i++) {
      e = find(ents, l[i][0]); if (!e || !e.alive || Math.hypot(e.x - l[i][1], e.y - l[i][2]) < 2) continue;
      c = {}; for (k in e) c[k] = e[k]; c.x = l[i][1]; c.y = l[i][2]; pair.push(c); draw(c);
    }
  }

  // ---------------------------------------------------------------- 最上層：身上的算式、消耗的雜訊、坍縮、裂開的身體
  function find(ents, id) { for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }
  function top(g, cam, now, ents) {
    var N = Net(), l = N.eq2 || NONE, i, j, k, e, r, o, im, alive = {};
    for (i = 0; i < l.length; i++) {
      r = l[i]; alive[r[0]] = 1; e = find(ents, r[0]); o = rowT[r[0]] || (rowT[r[0]] = []);
      for (j = 0; j < r[1]; j++) if (o[j] === undefined) o[j] = now; o.length = r[1];
      if (!e || !e.alive || !inView(e.x, e.y, 60)) continue;
      for (j = 0; j < r[1]; j++) {
        k = (r[0] * 5 + j * 2) % ROWS.length; im = row(k, r[2] < 0.15 ? 1 : r[2] < 0.3 ? 2 : 3, j === r[1] - 1 && now - o[j] < 0.25 ? '#ffd0d4' : R[4]);
        var w = row.w[k], wn = Math.min(44, Math.ceil((now - o[j]) / 0.16 * w)); if (wn > 0) g.drawImage(im, 0, 0, wn, 7, Math.round(e.x - w / 2), Math.round(e.y) + 6 - j * 7, wn, 7);
      }
    }
    for (k in rowT) if (!alive[k]) delete rowT[k];
    // 趨同性消耗：細小的黑色雜訊從對方流向他
    l = N.cq || NONE; var tk = Math.floor(now * 12);
    for (i = 0; i < l.length; i++) {
      o = find(ents, l[i][0]); if (!o) continue;
      for (j = 1; j < l[i].length; j++) {
        e = find(ents, l[i][j]); if (!e || !e.alive) continue;
        var dx = o.x - e.x, dy = o.y - e.y, d = Math.hypot(dx, dy) || 1, n = Math.min(low() ? 22 : 56, 16 + Math.ceil(d / 2.6)), t, s;
        for (k = 0; k < n; k++) { t = (k / n + now * 0.5) % 1; s = (hash(k, tk, 1) - 0.5) * 7 * Math.sin(t * Math.PI) + Math.sin(t * 9 + now * 3) * 2; r = hash(k, 3, l[i][j]); px(g, Math.round(e.x + dx * t - dy / d * s), Math.round(e.y + dy * t + dx / d * s), r > 0.82 ? R[3] : r > 0.55 ? R[1] : K[0], r > 0.4 ? 2 : 1, 1); }
      }
    }
    for (i = fx.length - 1; i >= 0; i--) { o = fx[i]; k = Math.floor((now - o.t) / o.f); if (k >= o.n) { fx.splice(i, 1); continue; } if (k >= 0) { im = o.draw(k); g.drawImage(im, Math.round(o.x) - (im.width >> 1), Math.round(o.y) - (im.height >> 1)); } }
    for (i = bits.length - 1; i >= 0; i--) { o = bits[i]; t = now - o.t; if (t > o.d) { bits.splice(i, 1); continue; } px(g, Math.round(o.x + o.vx * t), Math.round(o.y + o.vy * t), t > o.d * 0.6 ? K[0] : o.c, o.s, o.s); }
  }
  function bit(x, y, vx, vy, d, c, s, now) { if (bits.length < MAXBITS) bits.push({ x: x, y: y, vx: vx, vy: vy, d: d, c: c, s: s || 1, t: now }); }
  // 坍縮範式：40 px 的一圈往中心收，筆畫碎片跟著被吸進去，八格
  function fold(k) {
    return img('fold' + k, 104, 104, function (g) {
      var r = [44, 38, 31, 24, 17, 11, 6, 3][k], i, a, d;
      for (i = 0; i < 230; i++) { a = hash(i, 1, 2) * TAU + k * 0.16; d = r + (hash(i, 2, 3) - 0.3) * (k < 5 ? 9 : 4); px(g, 52 + Math.cos(a) * d | 0, 52 + Math.sin(a) * d | 0, hash(i, 4, 4) > 0.8 ? R[3] : hash(i, 4, 4) > 0.45 ? R[2] : K[0], i % 3 ? 2 : 3, 2); }
      for (i = 0; i < 26; i++) { a = i / 26 * TAU + k * 0.2; d = Math.max(2, r + 6 + hash(i, 7, 7) * 10 - k); if (d < 50) { px(g, 52 + Math.cos(a) * d | 0, 52 + Math.sin(a) * d | 0, R[4 - (k > 2 ? 1 : 0)], i % 2 ? 3 : 1, i % 2 ? 1 : 3); } }
      if (k > 1) { var q = Math.min(20, (k - 1) * 5), x, y; for (y = -q; y <= q; y++) { x = Math.sqrt(q * q - y * y) | 0; px(g, 52 - x, 52 + y, K[0], x * 2 + 1, 1); } }
    });
  }
  // 身體裂開：五道裂縫從中間往外爬，黑色從縫裡擠出來，七格
  function split(k) {
    return img('split' + k, 72, 72, function (g) {
      for (var i = 0; i < 6; i++) {
        var a = i / 6 * TAU + 0.4, x = 36, y = 36, n = Math.min(16, 4 + k * 3), j, w = Math.min(5, 1 + k);
        for (j = 0; j < n; j++) { a += (hash(i, j, 1) - 0.5) * 1.1; x += Math.cos(a) * 1.7; y += Math.sin(a) * 1.7; px(g, x - (w >> 1) | 0, y - (w >> 1) | 0, K[0], w, w); if (k < 4) px(g, x | 0, y | 0, j > n - 4 ? R[4] : R[3]); }
      }
      if (k > 3) { var q = (k - 3) * 6; for (j = -q; j <= q; j++) { x = Math.sqrt(q * q - j * j) + hash(j, k, 2) * 4 | 0; px(g, 36 - x, 36 + j, K[0], x * 2, 1); } }
    });
  }

  // ---------------------------------------------------------------- 非線性移動：出現的那一瞬間，周圍的畫面錯開一格（0.08 秒，錯開之後就停住，沒有動畫）
  var TEAR = 0.08;
  function screen(g, cam, w, h, now) {
    for (var i = tears.length - 1; i >= 0; i--) {
      var o = tears[i], t = now - o.t; if (t > TEAR) { tears.splice(i, 1); continue; } if (t < 0) continue;
      var S = (PA.View && PA.View.res) || 1, x = Math.round(o.x - cam.x) - 44, y = Math.round(o.y - cam.y) - 36, j, sy, cv = g.canvas; if (!cv) continue;
      for (j = 0; j < 9; j++) { sy = y + j * 8; var x0 = Math.max(4, x), x1 = Math.min(w - 4, x + 88); if (sy < 0 || sy + 8 > h || x1 <= x0) continue; g.drawImage(cv, x0 * S, sy * S, (x1 - x0) * S, 8 * S, x0 + (j % 2 ? 4 : -4), sy, x1 - x0, 8); }
    }
  }

  // ---------------------------------------------------------------- 事件
  function onEvent(e, now, ctx) {
    var quiet = ctx.quiet, me = ctx.me, i, a, d, f = FX();
    switch (e[0]) {
      case 'Zr': if (quiet) break;
        fx.push({ x: e[3], y: e[4], t: now, f: 0.045, n: 7, draw: split }); play('realmopen', e[3], e[4]); if (f && inView(e[3], e[4], 120)) f.shake(4, 0.3); break;
      case 'Zf': if (!quiet) play('realmfall', e[3], e[4]); break;
      case 'Zc': if (!quiet) play('realmcut', e[3], e[4]); break;
      case 'Zh': if (quiet) break;
        tears.push({ x: e[4], y: e[5], t: now + (e[1] === me ? 0 : 0.066) }); play('hop', e[4], e[5], undefined, e[1] === me ? 1 : 0.8); break;
      case 'Zq': if (!quiet) { var p = ctx.posOf ? ctx.posOf(e[1]) : null; if (p) play('eqn', p.x, p.y, e[3], e[2] === me || e[1] === me ? 1 : 0.5); } break;
      case 'Zp': if (quiet) break;
        fx.push({ x: e[2], y: e[3], t: now, f: 0.04, n: 8, draw: fold }); play('fold', e[2], e[3]);
        if (PA.Residue) PA.Residue.add('pool', { x: e[2], y: e[3], r: e[4] * 0.8, m: 'void', at: 0.3, t: 1.1 });
        if (f && inView(e[2], e[3], 60)) f.shake(3, 0.18); break;
      case 'Zv': if (e[1] === 0 && f && f.endBullet) f.endBullet(e[2], e[3], e[4], 9); if (quiet) break;
        for (i = 0; i < 5; i++) { a = Math.random() * TAU; d = rnd(5, 10); bit(e[3] + Math.cos(a) * d, e[4] + Math.sin(a) * d, -Math.cos(a) * d * 5, -Math.sin(a) * d * 5, 0.18, i % 2 ? R[2] : K[0], 1, now); } play('gulp1', e[3], e[4], undefined, 0.5); break;
    }
  }
  // 命中：kind = realm 國度的每一跳、converge 趨同性消耗、paradigm 坍縮範式
  function onHit(kind, x, y, now) { var n = kind === 'paradigm' ? 10 : kind === 'realm' ? 3 : 1, i; for (i = 0; i < n; i++) bit(x + rnd(-6, 6), y + rnd(-7, 6), rnd(-8, 8), rnd(-22, -6), rnd(0.25, 0.5), i % 3 ? R[1] : R[3], i % 2 + 1, now); }

  // ---------------------------------------------------------------- 給 HUD 的（game.js 每一幀；mm = Net.me）
  function hudOf(mm) {
    if (!mm || !(mm.hop || mm.rs || Net().eq2 && Net().eq2.length)) return null;
    var l = Net().eq2 || NONE, i, n = 0; for (i = 0; i < l.length; i++) if (l[i][0] === Net().myId) n = l[i];
    return { hop: mm.hop || null, rs: mm.rs || null, rows: n ? n[1] : 0, rowsLeft: n ? n[2] : 0 };
  }
  function reset() { for (var id in worlds) giveBack(worlds[id]); worlds = {}; pits = {}; fx.length = bits.length = tears.length = 0; rowT = {}; }

  PA.Realm = {
    ground: guard('ground', ground), echoes: guard('echoes', echoes), doubles: doubles, top: guard('top', top), screen: guard('screen', screen),
    onEvent: guard('onEvent', onEvent), onHit: guard('onHit', onHit), hudOf: guard('hudOf', hudOf), reset: reset,
    counts: function () { return { made: made, worlds: Object.keys(worlds).length, fx: fx.length, bits: bits.length, tears: tears.length, errors: Object.keys(errSeen), todo: todo ? todo.length : -1 }; }
  };
})();
