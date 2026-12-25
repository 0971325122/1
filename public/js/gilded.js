/*
 * PIXEL ARENA - 黑金特效與重甲騎士的畫面（V0.9.5，測試用角色「品牌經理」）
 *
 * 這個角色的畫面全部集中在這裡，其他檔案（render.js、game.js、hud.js）只在幾個固定的地方呼叫 PA.Gilded（找「V0.9.5」）。
 * 伺服器那一邊對應的是 server/brandmgr.js，事件格式寫在那個檔案的開頭。這裡的每一段只看角色資料的欄位和技能的 kind，
 * 所以之後 Boss 版、轉成正式角色都沿用同一套：
 *   - 金色預警（'tg' 事件）：圓、扇形、長條；時間到剛好填滿。任何技能都可以用
 *   - 被動「保存的使命」（domain）：腳下的神域光圈、輪廓的金光、身邊的電弧，層數越高越大越亮
 *   - 被動「黑之誓約」（oath）：背後浮著的釘子（幾次追擊就幾根）、釘子追擊的飛行與命中
 *   - 武器的 slam：砸地、沿著揮擊方向跑的地裂
 *   - 技能 verdict / impale / crusade / sever 的演出，被釘住的人身上的金釘
 * 自己有一小池粒子（金色的火星、往上飄的光點、黑金的碎片、光柱），不佔用 effects.js 的粒子池；小的圓環、電弧、震動、殘影借用 PA.FX 的。
 * V0.9.6：留在場上的東西（地裂、大法陣、神域光圈、釘子）都是出現時畫一次到離屏畫布、之後每一幀只貼圖；大的震波、揮擊的弧光、預警的填色用畫布自己的圓弧（見下面「預先畫好的圖」）。
 *         之後加特效請照這個做法：半徑或長度大的東西不要每一幀一格一格重畫，一幀幾千次 fillRect 在慢一點的裝置上畫面會整個卡住。
 * 時間一律用 performance.now() / 1000（和 game.js 的 nowS、render 的 st.now 同一個鐘），所以預警和伺服器的判定對得起來。
 * V0.10.1：追加被動 relic（約定之錘：錘頭的三種樣子蓋在角色圖上、升階的變形）、「釘的標記」和啟示的緩速（任何角色身上都可能有：drawMarked）、
 *         技能 revelation（一圈衝擊波）、vow（鎖鏈與符文環繞全身）、proclaim（留在場上的黑金神域：地面、插在地上的金釘、正中央的巨錘投影）、
 *         被動 laststand 觸發的演出。都在檔案後半「V0.10.1」那一段。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, ACT = PA.ACT, C = PA.CHARACTERS, W = PA.WEAPONS, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  var FX = null;                                     // PA.FX（effects.js 比這個檔案晚載入也沒關係，用的時候才拿）
  function fx() { return FX || (FX = PA.FX); }
  var RS = PA.Residue;                               // 停留與殘留（V0.31）：材質 'gold' 黑金的碎片。金光淡掉之後，地上的裂痕留著
  var GOLD = ['#fffbe0', '#ffef9e', '#ffd84a', '#f2c037', '#b8860b', '#6b4a08'], INK = '#0c0a10', INK2 = '#1b1a22';
  var KINDS = { verdict: 1, impale: 1, crusade: 1, sever: 1, revelation: 1, vow: 1, proclaim: 1 };
  var TAU = Math.PI * 2;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rng(seed) { seed = (seed | 0) || 1; return function () { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; }; }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function seen(x, y) { var f = fx(); return f && f.seen ? f.seen(x, y) : true; }
  function qual() { var s = PA.Settings && PA.Settings.data; return s && (s.quality === 0 || s.quality === 1) ? s.quality : 2; }
  var QM = [0.4, 0.7, 1];
  function charOf(e) { return C.at(e.ch || 0); }
  function domainOf(e) { return C.domainOfBits(charOf(e), e.ps || 0); }
  function chaseOf(e) { return C.oathOfBits(charOf(e), e.ps || 0); }

  // ---------------------------------------------------------------- 粒子（自己的一小池）
  // t：0 火星（受重力）、1 往上飄的光點、2 黑金的碎片（受重力、落地消失）、3 光柱（一條往上拉長再淡掉的直線）
  var parts = [], PMAX = [220, 420, 700];
  function spawn(t, x, y, vx, vy, life, c, size) {
    var cap = PMAX[qual()], p;
    if (parts.length >= cap) { p = parts[(Math.random() * parts.length) | 0]; } else { p = {}; parts.push(p); }
    p.t = t; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.c = c; p.s = size || 1;
  }
  function sparks(x, y, n, speed, up) {
    if (!seen(x, y)) return;
    n = Math.max(1, Math.round(n * QM[qual()]));
    for (var i = 0; i < n; i++) { var a = rnd(0, TAU), sp = rnd(speed * 0.3, speed); spawn(0, x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.7 - (up || 0), rnd(0.18, 0.5), GOLD[(Math.random() * 4) | 0], Math.random() < 0.25 ? 2 : 1); }
  }
  function shards(x, y, n, speed) {
    if (!seen(x, y)) return;
    n = Math.max(1, Math.round(n * QM[qual()]));
    for (var i = 0; i < n; i++) { var a = rnd(0, TAU), sp = rnd(speed * 0.3, speed); spawn(2, x, y, Math.cos(a) * sp, -rnd(60, 190), rnd(0.35, 0.8), Math.random() < 0.5 ? INK : (Math.random() < 0.5 ? GOLD[3] : INK2), Math.random() < 0.4 ? 2 : 1); }
  }
  function motes(x, y, n, r) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) spawn(1, x + rnd(-r, r), y + rnd(-r * 0.5, r * 0.5), rnd(-5, 5), -rnd(14, 44), rnd(0.4, 1.0), GOLD[1 + ((Math.random() * 3) | 0)], 1);
  }
  function pillar(x, y, h, life) { if (seen(x, y)) spawn(3, x, y, 0, -h / life, life, GOLD[1], 1); }
  // 一道金色的電弧（借用 FX 的 zap：一條一格一格折的亮線，很快就消失）
  function arc(x0, y0, x1, y1, dur, jag) { var f = fx(); if (f && f.zap) f.zap(x0, y0, x1, y1, Math.random() < 0.3 ? GOLD[0] : GOLD[2], dur || 0.09, jag || 3, false); }
  // 圓環：小的借用 FX 的（一格一格點的像素圓）；半徑大的震波每一幀要點上千格，改成自己畫（waves：畫布的圓弧，一圈一次呼叫）
  function ring(x, y, r0, r1, dur, col) {
    var f = fx(); if (!f) return;
    if (Math.max(r0, r1) <= BIG + 8) { f.ring(x, y, r0, r1, dur, col || GOLD[2]); return; }
    if (waves.length < 40 && seen(x, y)) waves.push({ x: x, y: y, r0: r0, r1: r1, age: 0, dur: dur, c: col || GOLD[2] });
  }
  // 揮擊的弧光（原本借用 FX.arc：一條弧一幀要點幾百格，巨錘一次揮五六條）：自己畫，一條一次呼叫
  function addSweep(follow, a0, a1, r, dur, col, th) { if (sweeps.length < 40) sweeps.push({ f: follow, a0: a0, a1: a1, r: r, age: 0, dur: dur, c: col, th: th || 2 }); }

  // ---------------------------------------------------------------- 留在場上的東西
  var tgs = [];        // 預警 { shape, x, y, a, b, ang, t0, dur, follow, o }
  var hails = [];      // 釘雨 { x, y, r, t0 第一波落下, n, every, drops: [{ x, y, at, hit }] }
  var fallen = [];     // 插在地上的釘子（落下來的、從地裡伸出來的）{ x, y, t0, dur, h 多高, rise 幾秒伸到頂, big }
  var rifts = [];      // 地裂（一組一組的）{ cr: [{ pts 折線, br 分岔 }…], ox, oy 從哪裡裂開, R 最遠裂到多遠, t0, run 幾秒裂到底, dur 留多久, len, head 要不要畫跑在最前面的那一點,
                       //   bx, by, bw, bh 整組的範圍, cv 預先畫好的圖（左半 = 剛裂開的亮金、右半 = 之後的暗金；第一次要畫的時候才畫） }
  var chases = [];     // 釘子追擊 { o, t, n, at: [每一根釘到的時間], from: [每一根出發的位置 dx, dy] }
  var flashes = [];    // 整片的金光（最大那一擊）{ x, y, r, t0, dur }
  var waves = [];      // 大的震波 { x, y, r0, r1, age, dur, c }
  var sweeps = [];     // 揮擊的弧光 { f 跟著誰, a0, a1, r, age, dur, c, th 幾格粗 }
  var sigs = [];       // 地上的大法陣 { x, y, r, age, dur, c, c2, spin, grow, seed, half, size, cv 預先畫好的圖（左半 = 不會轉的圈、右半 = 會轉的符文和三角形） }
  function reset() {
    var i;
    for (i = 0; i < rifts.length; i++) giveCanvas(rifts[i].cv);
    for (i = 0; i < sigs.length; i++) giveCanvas(sigs[i].cv);
    for (i = 0; i < fields.length; i++) freeField(fields[i]);
    parts.length = 0; tgs.length = 0; hails.length = 0; fallen.length = 0; rifts.length = 0; chases.length = 0; flashes.length = 0; waves.length = 0; sweeps.length = 0; sigs.length = 0;
    fields.length = 0; warns.length = 0;
  }

  /*
   * 預先畫好的圖（V0.9.6）。地裂、大法陣、神域光圈原本每一幀都一格一格重畫——品牌經理在場時一幀平均五六千次繪圖呼叫、
   * 特效疊起來三萬多次（其他角色大約一千次），電腦慢一點畫面就整個卡住。改成：出現的時候畫一次到離屏的小畫布，之後每一幀只貼一張圖；
   * 很大的圓、很長的線改用畫布自己的圓弧和線段（一次呼叫）。離屏畫布用完放回池子重複用，不會一直配置新的。
   */
  var BIG = 26;        // 半徑比這個大的圓不再一格一格點
  var pool = [];
  function takeCanvas(w, h) {
    var i, c;
    w = Math.max(32, Math.ceil(w / 32) * 32); h = Math.max(32, Math.ceil(h / 32) * 32);
    for (i = 0; i < pool.length; i++) { c = pool[i]; if (c.width >= w && c.height >= h && c.width * c.height <= w * h * 3) { pool.splice(i, 1); return c; } }
    c = document.createElement('canvas'); c.width = w; c.height = h;
    return c;
  }
  function giveCanvas(c) { if (c && pool.length < 20) pool.push(c); }
  function ctx2(c) { var g = c.getContext('2d'); g.imageSmoothingEnabled = false; return g; }
  // 一片實心的圓、一條線：大的、長的用畫布自己的（一次呼叫），小的照舊一格一格點（保住像素風的邊緣）
  function disc(g, x, y, r) { if (!(r > 0)) return; if (r <= BIG) { fx().pdisc(g, x, y, r); return; } g.beginPath(); g.arc(Math.round(x) + 0.5, Math.round(y) + 0.5, r, 0, TAU); g.fill(); }
  function seg(g, x0, y0, x1, y1, col) {
    g.fillStyle = col;
    if (!(Math.abs(x1 - x0) + Math.abs(y1 - y0) > 36)) { fx().pline(g, x0, y0, x1, y1); return; }
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x0) + 0.5, Math.round(y0) + 0.5); g.lineTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5); g.stroke();
  }
  // 半徑固定的大圓環（預警的外圈）：同一個半徑、同一個顏色只畫一次，存起來重複貼——像素和原本一格一格點的一模一樣
  var ringCache = {}, ringCount = 0;
  function ringAt(g, x, y, r, col) {
    r = Math.round(r);
    if (!(r > 0)) return;
    if (r <= 3) { g.fillStyle = col; fx().pring(g, x, y, r); return; }      // V0.10.1：小圈也存起來（原本半徑 26 以下每一幀一格一格點）
    var key = r + col, c = ringCache[key];
    if (!c) {
      if (ringCount >= 48) { ringCache = {}; ringCount = 0; }
      c = document.createElement('canvas'); c.width = c.height = r * 2 + 3;
      var cg = ctx2(c); cg.fillStyle = col; fx().pring(cg, r + 1, r + 1, r);
      ringCache[key] = c; ringCount++;
    }
    g.drawImage(c, Math.round(x) - r - 1, Math.round(y) - r - 1);
  }

  // 一條裂痕：從 (x, y) 沿著 ang 走 len，一路左右抖；回傳折線的點
  function crackLine(x, y, ang, len, r, jag) {
    var pts = [[x, y]], d = 0, ux = Math.cos(ang), uy = Math.sin(ang);
    while (d < len) { d = Math.min(len, d + 4 + r() * 5); var o = d >= len ? 0 : (r() - 0.5) * 2 * jag; pts.push([x + ux * d - uy * o, y + uy * d + ux * o]); }
    return pts;
  }
  // 一條裂痕的形狀：主幹一條、兩邊幾條短的分岔
  function crackOf(x, y, ang, len, seed, wide) {
    var r = rng(seed), main = crackLine(x, y, ang, len, r, wide ? 4 : 2.5), br = [], i;
    for (i = 1; i < main.length - 1; i++) {
      if (r() < (wide ? 0.75 : 0.55)) {
        var side = r() < 0.5 ? 1 : -1, ba = ang + side * (0.5 + r() * 0.7), bl = (wide ? 8 : 5) + r() * (wide ? 12 : 7);
        br.push([main[i][0], main[i][1], main[i][0] + Math.cos(ba) * bl, main[i][1] + Math.sin(ba) * bl, i / (main.length - 1)]);
      }
    }
    return { pts: main, br: br };
  }
  // 一組地裂（一條，或是從同一點往四周裂開的好幾條）：算出範圍，圖等第一次要畫的時候才畫
  function pushRift(cr, ox, oy, run, dur, len, head) {
    var i, j, p, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, R = 0, d;
    for (i = 0; i < cr.length; i++) {
      for (j = 0; j < cr[i].pts.length; j++) { p = cr[i].pts[j]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; d = Math.hypot(p[0] - ox, p[1] - oy); if (d > R) R = d; }
      for (j = 0; j < cr[i].br.length; j++) { p = cr[i].br[j]; if (p[2] < x0) x0 = p[2]; if (p[2] > x1) x1 = p[2]; if (p[3] < y0) y0 = p[3]; if (p[3] > y1) y1 = p[3]; d = Math.hypot(p[2] - ox, p[3] - oy); if (d > R) R = d; }
    }
    if (!isFinite(x0 + y0 + x1 + y1 + R) || x1 - x0 > 480 || y1 - y0 > 480) return;       // 座標不是數字、或大得不合理：不畫（不該發生）
    if (rifts.length > 40) giveCanvas(rifts.shift().cv);
    rifts.push({ cr: cr, ox: ox, oy: oy, R: R, t0: performance.now() / 1000, run: run, dur: dur, len: len, head: !!head,
      bx: Math.floor(x0) - 3, by: Math.floor(y0) - 3, bw: Math.ceil(x1 - x0) + 8, bh: Math.ceil(y1 - y0) + 9, cv: null });
  }
  // 把一組地裂畫到離屏的畫布上（只畫這一次）：左半是剛裂開的亮金，右半是之後的暗金
  function bakeRift(G) {
    var f = fx(), c = takeCanvas(G.bw * 2, G.bh), g = ctx2(c), v, i, j, cr, b, dx, dy = -G.by;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, c.width, c.height);
    for (v = 0; v < 2; v++) {
      dx = -G.bx + v * G.bw;
      for (i = 0; i < G.cr.length; i++) {
        cr = G.cr[i];
        g.globalAlpha = 0.5; g.fillStyle = GOLD[4];                                         // 裂縫兩邊的金光
        for (j = 0; j < cr.pts.length - 1; j++) f.pline(g, cr.pts[j][0] + dx, cr.pts[j][1] + dy + 1, cr.pts[j + 1][0] + dx, cr.pts[j + 1][1] + dy + 1);
        g.globalAlpha = 1; g.fillStyle = v ? GOLD[2] : GOLD[0];
        for (j = 0; j < cr.pts.length - 1; j++) f.pline(g, cr.pts[j][0] + dx, cr.pts[j][1] + dy, cr.pts[j + 1][0] + dx, cr.pts[j + 1][1] + dy);
        g.globalAlpha = 0.85; g.fillStyle = v ? GOLD[3] : GOLD[1];
        for (j = 0; j < cr.br.length; j++) { b = cr.br[j]; f.pline(g, b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy); }
      }
    }
    g.globalAlpha = 1;
    G.cv = c;
  }
  // 地裂：一條。run = 從頭裂到尾幾秒（0 = 一出現就是整條）
  function addRift(x, y, ang, len, run, dur, seed, wide) { pushRift([crackOf(x, y, ang, len, seed, wide)], x, y, run, dur, len, true); }
  // 以 (x, y) 為中心往四周裂開的一圈裂痕（n 條、長 r）：整圈是一組，一起淡掉
  function addBurst(x, y, r, n, dur, seed, run) {
    var rr = rng(seed), i, cr = [], sum = 0;
    for (i = 0; i < n; i++) { var ang = i * TAU / n + (rr() - 0.5) * 0.5, len = r * (0.6 + rr() * 0.4); sum += dur * (0.8 + rr() * 0.4); cr.push(crackOf(x, y, ang, len, (seed + i * 131) | 0, r > 50)); }
    if (n > 0) pushRift(cr, x, y, run || 0.12, sum / n, r, false);
  }
  // 地上的大法陣（原本借用 FX.sigilAt：半徑一百多的法陣每一幀要點幾千格）：出現時畫一次，之後只貼圖、轉動用畫布的旋轉
  function addSigil(x, y, r, dur, col, col2, spin, grow) {
    if (!(r > 1) || !isFinite(x + y + r) || !(dur > 0)) return;
    if (sigs.length >= 12) giveCanvas(sigs.shift().cv);
    var half = Math.ceil(r) + 3;
    sigs.push({ x: x, y: y, r: r, age: 0, dur: dur, c: col, c2: col2, spin: spin, grow: grow !== false, seed: (Math.random() * 97) | 0, half: half, size: half * 2 + 1, cv: null });
  }
  function sigilRings(r) { var big = r >= 13; return [r, big ? r - 2 : -1, r * (big ? 0.7 : 0.62), Math.max(1, r * 0.2)]; }      // FX.sigil 畫的那幾道圈的半徑
  function bakeSigil(S) {
    var f = fx(), h = S.half, size = S.size, c = takeCanvas(size * 2, size), g = ctx2(c), rs = sigilRings(S.r), i;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, c.width, c.height);
    for (i = 0; i < 4; i++) if (rs[i] > 0) { g.fillStyle = i ? S.c2 : S.c; f.pring(g, h, h, rs[i]); }      // 左半：不會轉的圈
    g.save(); g.beginPath(); g.rect(size, 0, size, size); g.clip();                                         // 右半：整個法陣畫一次，再把圈擦掉，剩下會轉的符文和三角形
    if (f.sigil) f.sigil(g, size + h, h, S.r, 0, S.c, S.c2, S.seed, S.r > 60 && qual() === 0);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000000';
    for (i = 0; i < 4; i++) if (rs[i] > 0) f.pring(g, size + h, h, rs[i]);
    g.restore(); g.globalCompositeOperation = 'source-over';
    S.cv = c;
  }
  // 腳下的神域光圈：每一種層數預先畫好一張（三格：不會動的光和圈、會轉的符文、會轉的刻度）
  var auras = {};
  function auraOf(n) {
    var A = auras[n]; if (A) return A;
    var f = fx(), R = 11 + 5 * n, h = R + 11, size = h * 2 + 1, c = document.createElement('canvas'), g, i, a;
    c.width = size * 3; c.height = size; g = ctx2(c);
    g.globalAlpha = 0.055 + 0.02 * n; g.fillStyle = GOLD[2]; f.pdisc(g, h, h, R - 1);
    g.globalAlpha = 0.5 + 0.12 * n; g.fillStyle = GOLD[2]; f.pring(g, h, h, R);
    if (n >= 2) { g.globalAlpha = 0.55; g.fillStyle = GOLD[3]; f.pring(g, h, h, R - 4); }
    if (n >= 3) {
      var rs = sigilRings(R - 3);
      g.globalAlpha = 0.39; for (i = 0; i < 4; i++) if (rs[i] > 0) { g.fillStyle = i ? GOLD[4] : GOLD[2]; f.pring(g, h, h, rs[i]); }
      g.globalAlpha = 0.85; g.fillStyle = GOLD[0]; f.pring(g, h, h, R + 5);
      g.globalAlpha = 1;
      g.save(); g.beginPath(); g.rect(size, 0, size, size); g.clip();
      if (f.sigil) f.sigil(g, size + h, h, R - 3, 0, GOLD[2], GOLD[4], 3, true);
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000000';
      for (i = 0; i < 4; i++) if (rs[i] > 0) f.pring(g, size + h, h, rs[i]);
      g.restore(); g.globalCompositeOperation = 'source-over';
      g.fillStyle = GOLD[1];
      for (i = 0; i < 12; i++) { a = i * TAU / 12; f.pline(g, size * 2 + h + Math.cos(a) * (R + 5), h + Math.sin(a) * (R + 5), size * 2 + h + Math.cos(a) * (R + 9), h + Math.sin(a) * (R + 9)); }
    }
    g.globalAlpha = 1;
    return (auras[n] = { c: c, h: h, size: size, R: R });
  }
  function addNail(x, y, t0, dur, h, rise, big) { if (fallen.length > 160) fallen.shift(); fallen.push({ x: x, y: y, t0: t0, dur: dur, h: h, rise: rise || 0, big: !!big }); }

  // ---------------------------------------------------------------- 畫圖的小工具（g 是低解析度的畫布，已經平移到世界座標）
  // 一根釘子：尖端在 (x, y)，往 (ux, uy) 的反方向伸出去 len（頭在那一端）。黑身、亮金的邊、釘頭一小橫
  function drawNail(g, x, y, ux, uy, len, hot) {
    var f = fx(), hx = x - ux * len, hy = y - uy * len;
    g.fillStyle = hot ? GOLD[1] : GOLD[3]; f.pline(g, x + uy, y - ux, hx + uy, hy - ux);
    g.fillStyle = INK; f.pline(g, x, y, hx, hy);
    g.fillStyle = hot ? GOLD[0] : GOLD[2]; g.fillRect(Math.round(x), Math.round(y), 1, 1);
    g.fillStyle = GOLD[2]; f.pline(g, hx - uy * 1.5, hy + ux * 1.5, hx + uy * 1.5, hy - ux * 1.5);  // 釘頭
  }
  // 插在地上的一根直立的釘子（從地面往上 h）：粗一點的那種（big）是技能把人釘住的那一根
  function drawSpike(g, x, y, h, big, a) {
    x = Math.round(x); y = Math.round(y); h = Math.round(h);
    if (h < 1) return;
    g.globalAlpha = a;
    if (big) {
      g.fillStyle = GOLD[3]; g.fillRect(x - 2, y - h, 5, h);
      g.fillStyle = INK; g.fillRect(x - 1, y - h, 3, h);
      g.fillStyle = GOLD[1]; g.fillRect(x, y - h, 1, h);
      g.fillStyle = GOLD[0]; g.fillRect(x - 3, y - h - 2, 7, 2); g.fillRect(x - 1, y - h - 4, 3, 2);      // 釘頭
      g.fillStyle = GOLD[2]; g.fillRect(x - 3, y - h, 7, 1);
    } else {
      g.fillStyle = GOLD[3]; g.fillRect(x - 1, y - h, 3, h);
      g.fillStyle = INK; g.fillRect(x, y - h, 1, h);
      g.fillStyle = GOLD[0]; g.fillRect(x - 2, y - h - 1, 5, 1); g.fillRect(x, y - h - 2, 1, 1);
    }
    g.globalAlpha = 1;
  }
  function dring(g, x, y, r, gap, phase) {
    var n = Math.max(8, Math.round(r * 2.4)), i, a;
    for (i = 0; i < n; i++) { if (((i + Math.floor(phase)) % (gap * 2)) >= gap) continue; a = i / n * TAU; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1); }
  }

  // 插在地上的釘子、背後浮著的釘子也一樣預先畫好（V0.9.6）：每一種高度、每一個方向只畫一次，之後一根一次貼圖
  var spikeCache = {}, nailCache = {};
  function spikeAt(g, x, y, h, big, a) {
    x = Math.round(x); y = Math.round(y); h = Math.round(h);
    if (!(h >= 1) || !(a > 0)) return;
    if (h > 40) { drawSpike(g, x, y, h, big, a); return; }
    var key = (big ? 'B' : 'S') + h, c = spikeCache[key];
    if (!c) { c = document.createElement('canvas'); c.width = 7; c.height = h + 5; drawSpike(ctx2(c), 3, h + 4, h, big, 1); spikeCache[key] = c; }
    g.globalAlpha = a > 1 ? 1 : a; g.drawImage(c, x - 3, y - h - 4); g.globalAlpha = 1;
  }
  function nailImg(ang) {                               // 尖端朝 ang 的一根釘子（32 個方向），圖的正中間 = 釘身的中點
    var q = ((Math.round(ang / (TAU / 32)) % 32) + 32) % 32, c = nailCache[q];
    if (!c) { var a = q * TAU / 32; c = document.createElement('canvas'); c.width = c.height = 25; drawNail(ctx2(c), 12 + Math.cos(a) * 4, 12 + Math.sin(a) * 4, Math.cos(a), Math.sin(a), 8, true); nailCache[q] = c; }
    return c;
  }

  // ---------------------------------------------------------------- 預警
  function drawTelegraph(g, T, t, ents) {
    var f = fx(), k = clamp01((t - T.t0) / T.dur), x = T.x, y = T.y, i, a, blink = (Math.floor(t * (k > 0.7 ? 18 : 9)) & 1), late = k > 0.75;
    if (T.follow) { for (i = 0; i < ents.length; i++) if (ents[i].id === T.follow && ents[i].alive) { x = T.x = ents[i].x; y = T.y = ents[i].y; break; } }
    var edge = late && blink ? GOLD[0] : GOLD[2];
    if (T.shape === 1) {                                 // 圓：外圈兩道線、一圈轉動的虛線，裡面一塊越脹越大的金光，時間到剛好填滿
      var r = T.a;
      g.globalAlpha = 0.10 + 0.06 * blink; g.fillStyle = GOLD[3]; disc(g, x, y, r);
      g.globalAlpha = 0.16 + 0.22 * k; g.fillStyle = GOLD[2]; disc(g, x, y, Math.max(1, r * k));
      g.globalAlpha = 0.95; ringAt(g, x, y, r, edge);
      g.globalAlpha = 0.5; ringAt(g, x, y, Math.max(1, r - 2), GOLD[3]);
      g.globalAlpha = 0.8; g.fillStyle = GOLD[1]; dring(g, x, y, r + 3, 3, t * 26);
      if (r >= 30) {                                     // 大圈：十字準線和四個角的刻度
        g.globalAlpha = 0.55; g.fillStyle = GOLD[2];
        for (i = 0; i < 8; i++) { a = i * TAU / 8 + t * 0.6; f.pline(g, x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6), x + Math.cos(a) * (r - 1), y + Math.sin(a) * (r - 1)); }
        g.globalAlpha = 0.35; seg(g, x - r * k, y, x + r * k, y, GOLD[2]); seg(g, x, y - r * k, x, y + r * k, GOLD[2]);
      } else { g.globalAlpha = 0.9; g.fillStyle = GOLD[0]; g.fillRect(Math.round(x) - 1, Math.round(y), 3, 1); g.fillRect(Math.round(x), Math.round(y) - 1, 1, 3); }
    } else if (T.shape === 2) {                          // 扇形：兩條邊、外緣的弧，裡面從頂點往外填
      var half = T.b * Math.PI / 360, R = T.a, a0 = T.ang - half, a1 = T.ang + half;
      g.globalAlpha = 0.10 + 0.05 * blink; g.fillStyle = GOLD[3]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a0, a1); g.closePath(); g.fill();
      g.globalAlpha = 0.14 + 0.2 * k; g.fillStyle = GOLD[2]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, Math.max(1, R * k), a0, a1); g.closePath(); g.fill();
      g.globalAlpha = 0.95;
      seg(g, x, y, x + Math.cos(a0) * R, y + Math.sin(a0) * R, edge); seg(g, x, y, x + Math.cos(a1) * R, y + Math.sin(a1) * R, edge);
      if (R > BIG) { g.strokeStyle = edge; g.lineWidth = 1; g.beginPath(); g.arc(Math.round(x) + 0.5, Math.round(y) + 0.5, R, a0, a1); g.stroke(); }      // 外緣的弧
      else { g.fillStyle = edge; for (a = a0; a <= a1; a += 1 / R) g.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R), 1, 1); }
      g.globalAlpha = 0.6; g.fillStyle = GOLD[1];
      for (i = 1; i <= 3; i++) { var rr = R * i / 4; for (a = a0; a <= a1; a += 3 / rr) g.fillRect(Math.round(x + Math.cos(a + t * 0.8 * (i & 1 ? 1 : -1) % (3 / rr)) * rr), Math.round(y + Math.sin(a) * rr), 1, 1); }
    } else {                                             // 長條：兩條邊線、前緣一道線，裡面一排往前跑的箭頭，從起點往前填
      var L = T.a, hw = T.b, ux = Math.cos(T.ang), uy = Math.sin(T.ang), nx = -uy, ny = ux, d;
      var quad = function (len) { g.beginPath(); g.moveTo(x + nx * hw, y + ny * hw); g.lineTo(x + ux * len + nx * hw, y + uy * len + ny * hw); g.lineTo(x + ux * len - nx * hw, y + uy * len - ny * hw); g.lineTo(x - nx * hw, y - ny * hw); g.closePath(); g.fill(); };
      g.globalAlpha = 0.09 + 0.05 * blink; g.fillStyle = GOLD[3]; quad(L);
      g.globalAlpha = 0.13 + 0.18 * k; g.fillStyle = GOLD[2]; quad(Math.max(1, L * k));
      g.globalAlpha = 0.95;
      seg(g, x + nx * hw, y + ny * hw, x + ux * L + nx * hw, y + uy * L + ny * hw, edge); seg(g, x - nx * hw, y - ny * hw, x + ux * L - nx * hw, y + uy * L - ny * hw, edge);
      seg(g, x + ux * L + nx * hw, y + uy * L + ny * hw, x + ux * L - nx * hw, y + uy * L - ny * hw, edge);
      g.globalAlpha = 0.7; g.fillStyle = GOLD[1];
      for (d = (t * 70) % 22; d < L - 4; d += 22) {       // 箭頭
        f.pline(g, x + ux * d + nx * hw * 0.6, y + uy * d + ny * hw * 0.6, x + ux * (d + 7), y + uy * (d + 7));
        f.pline(g, x + ux * d - nx * hw * 0.6, y + uy * d - ny * hw * 0.6, x + ux * (d + 7), y + uy * (d + 7));
      }
    }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 姿勢（public/js/knight.js 的 POSE）
  function gv(v) { return v.g || (v.g = { landT: -9, strikeT: -9, charge: false, strikeN: 0, arcT: 0, moteT: 0, fireT: -9, ghostT: 0, gainT: -9, relicT: -9, vowEnd: 0, lockEnd: 0, slowT: 0, markEnd: 0 }); }
  function pose(e, v, t, fl) {
    var KP = PA.Knight.POSE, s = gv(v), act = e.act, sw = W[v.swingW], st = t - v.swingT;
    if (act === ACT.VAULT) return (v.airK || 0) < 0.5 ? KP.VAULT_UP : KP.VAULT_DOWN;
    if (t - s.landT >= 0 && t - s.landT < 0.42) return KP.LAND;
    if (act === ACT.DECREE) return KP.CAST;
    if (act === ACT.CRUSADE) {
      if (v.castKind === 'vow') return KP.OVER_DOWN;                                                  // V0.10.1 誓約：以錘抵地
      if (v.castKind === 'proclaim') return t - (v.castT || 0) < 0.36 ? KP.OVER_UP : KP.LAND;          //         保存神域的宣告：舉起來、插進地面
      if (!s.charge) return KP.OVER_UP;                  // 舉錘（啟示也是：敲下去的那一刻換成上面的落地姿勢）
      return t - s.strikeT >= 0 && t - s.strikeT < 0.075 ? KP.CHARGE_DOWN : KP.CHARGE_UP;
    }
    if (sw && sw.slam && st >= 0 && st < sw.windup + sw.active + 0.2) {
      var sweep = (v.swingStep & 1) === 1;
      if (st < sw.windup * 0.85) return sweep ? KP.SWEEP_BACK : KP.OVER_UP;
      return sweep ? KP.SWEEP_FRONT : KP.OVER_DOWN;
    }
    if (v.moving) return KP.WALK + (Math.floor(v.walk * 0.62) & 3);
    return ((t * 1.0 + v.idle) % 2) < 1 ? KP.IDLE : KP.IDLE2;
  }
  // 那一格裡的某個點（info 的 head / hammer / hand / chest）在世界座標的哪裡
  function spot(ch, dir, p, x, y, key) { var o = ch.info && ch.info[dir] && ch.info[dir][p]; o = o && o[key]; return o ? [x - ch.ax + o[0], y - ch.ay + o[1]] : [x, y - 20]; }

  // ---------------------------------------------------------------- 角色本身：腳下的神域光圈、輪廓的金光、背後的釘子
  // 背後浮著的第 i 根釘子（一共 n 根）相對於角色的位置：俯視——在背後（面向的反方向）排成一道拱，懸在後半身上方，慢慢地一前一後浮動
  function nailSlot(e, i, n, t) {
    var back = e.aim + Math.PI, span = Math.min(2.5, 0.4 + n * 0.23), a = back + (n > 1 ? (i / (n - 1) - 0.5) * span : 0), rad = 15 + (n > 5 ? 2 : 0) + Math.sin(t * 2.4 + i * 1.3) * 1.2;
    return [Math.cos(a) * rad, Math.sin(a) * rad, a];
  }
  function drawNailsBehind(g, e, v, t, x, y) {
    var n = chaseOf(e), i, s = gv(v);
    if (!n) return;
    for (i = 0; i < n; i++) {
      var p = nailSlot(e, i, n, t), out = t - s.fireT - i * 0.05;       // 剛射出去的那幾根先不見，過一下再一根一根浮回來
      if (out >= 0 && out < 0.45) continue;
      var k = out >= 0.45 && out < 0.7 ? (out - 0.45) / 0.25 : 1, nx = x + p[0], ny = y + p[1];
      g.globalAlpha = 0.25 + 0.75 * k;
      g.drawImage(nailImg(e.aim), Math.round(nx) - 12, Math.round(ny) - 12);      // 尖端朝前（面向的方向），隨時可以射出去
    }
    g.globalAlpha = 1;
  }
  function under(g, e, v, t, x, y, ch, p, dir, fx0, fy0) {
    var f = fx(), n = domainOf(e), s = gv(v), i, a, gy = fy0 + 1, R = 11 + 5 * n, pul = 0.5 + 0.5 * Math.sin(t * 3.2);
    // ---- 腳下的神域光圈（畫在腳底的位置，不跟著跳起來）：1 層一圈、2 層兩圈加一片淡淡的光、3 層三圈加一個轉動的法陣
    if (n > 0) {
      var A = auraOf(n), ax = Math.round(fx0), ay = Math.round(gy);
      g.globalAlpha = 1; g.drawImage(A.c, 0, 0, A.size, A.size, ax - A.h, ay - A.h, A.size, A.size);      // 不會動的那一層：淡淡的光、一到三道圈、法陣的圈（預先畫好的）
      g.globalAlpha = 0.7; g.fillStyle = GOLD[1]; dring(g, fx0, gy, R + 2, 2, t * 14);
      if (n >= 2) { g.globalAlpha = 0.55; g.fillStyle = GOLD[1]; dring(g, fx0, gy, R - 7, 3, -t * 10); }
      if (n >= 3) {                                        // 轉動的符文和外圈的刻度：貼預先畫好的圖，用畫布的旋轉
        g.save(); g.translate(ax + 0.5, ay + 0.5);
        g.rotate(-t * 0.54); g.globalAlpha = 0.32 + 0.14 * pul; g.drawImage(A.c, A.size, 0, A.size, A.size, -A.h - 0.5, -A.h - 0.5, A.size, A.size);
        g.rotate(-t * 0.16); g.globalAlpha = 0.6; g.drawImage(A.c, A.size * 2, 0, A.size, A.size, -A.h - 0.5, -A.h - 0.5, A.size, A.size);
        g.restore();
      } else for (i = 0; i < 4 * n; i++) { a = i * TAU / (4 * n) + t * 0.5; g.globalAlpha = 0.8; g.fillStyle = GOLD[1]; g.fillRect(Math.round(fx0 + Math.cos(a) * (R - 2)), Math.round(gy + Math.sin(a) * (R - 2)), 1, 1); }
      g.globalAlpha = 1;
    }
    // ---- 輪廓的金光：剪影往外擴的那一圈疊上去（加亮），一脹一縮；層數越高疊越多層、越亮
    if (ch.halo) {
      var cell = ch.cell, sx = p * cell, sy = dir * cell, dx = x - ch.ax, dy = y - ch.ay, gain = t - s.gainT < 0.6 ? 1 - (t - s.gainT) / 0.6 : 0;
      g.globalCompositeOperation = 'lighter';
      if (s.vowEnd > t || s.lockEnd > t) gain = Math.max(gain, 0.35 + 0.15 * pul);      // V0.10.1：誓約生效中、生命鎖住的期間，輪廓的金光更亮
      g.globalAlpha = Math.min(1, 0.28 + 0.07 * n + 0.1 * pul + 0.5 * gain); g.drawImage(ch.halo, sx, sy, cell, cell, dx, dy, cell, cell);
      if (n >= 2 || gain > 0) { g.globalAlpha = 0.04 + 0.03 * n + 0.3 * gain; g.drawImage(ch.halo, sx, sy, cell, cell, dx - 1, dy, cell, cell); g.drawImage(ch.halo, sx, sy, cell, cell, dx + 1, dy, cell, cell); }
      if (n >= 3 || gain > 0.4) { g.globalAlpha = 0.08 + 0.05 * pul + 0.3 * gain; g.drawImage(ch.halo, sx, sy, cell, cell, dx, dy - 1, cell, cell); g.drawImage(ch.halo, sx, sy, cell, cell, dx, dy + 1, cell, cell); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
  }
  function over(g, e, v, t, x, y, ch, p, dir) {
    drawNailsBehind(g, e, v, t, x, y);                                // 背後的釘子懸在身體上方（俯視：蓋在人的上面）
    // 錘頭上一顆閃爍的星芒
    var h = spot(ch, dir, p, x, y, 'hammer'), k = (Math.floor(t * 9 + e.id) % 5), s = gv(v), tier = relicOf(e);
    if (tier > 0 || t - s.relicT < 0.42) drawRelic(g, e, s, t, tier, h, spot(ch, dir, p, x, y, 'butt'));      // V0.10.1 約定之錘：錘頭的樣子
    if (C.vowOfBits(e.ps || 0)) drawVow(g, e, s, t, x, y);                                                 //         誓約：鎖鏈與符文
    if (s.lockEnd > t) { g.globalAlpha = 0.5 + 0.3 * Math.sin(t * 10); g.fillStyle = '#ffffff'; dring(g, x, y, 19, 2, t * 30); g.globalAlpha = 1; }      // 生命鎖住：一圈急轉的白光
    if (k < 2) { g.globalAlpha = 0.9; g.fillStyle = GOLD[0]; g.fillRect(h[0] - 1 - k, h[1], 3 + 2 * k, 1); g.fillRect(h[0], h[1] - 1 - k, 1, 3 + 2 * k); g.globalAlpha = 1; }
  }
  // 每一幀：身邊竄出的細小電弧、往上飄的光點（層數越高越多）；衝鋒時的金色殘影
  function ambient(e, v, t) {
    var s = gv(v), n = domainOf(e), ch, dir, p, c0, i;
    if (!seen(e.x, e.y)) return;
    if (t - s.arcT > 0.16 - 0.03 * n) {
      s.arcT = t;
      if (Math.random() < 0.4 + 0.15 * n) {
        var a0 = rnd(0, TAU), r0 = rnd(5, 12), a1 = a0 + rnd(-1.2, 1.2), r1 = r0 + rnd(5, 9 + 3 * n), cx = e.x - Math.cos(e.aim) * rnd(0, 10), cy = e.y - Math.sin(e.aim) * rnd(0, 10) - (v.airH || 0);
        arc(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, 0.08, 2);
      }
      if ((n >= 2 || relicOf(e) >= 3) && Math.random() < (relicOf(e) >= 3 ? 0.7 : 0.3)) {                // 錘頭也在放電（V0.10.1：約定之錘第 3 階放得更兇）
        ch = PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch); dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8; p = pose(e, v, t, e.fl); c0 = spot(ch, dir, p, Math.round(e.x), Math.round(e.y) - (v.airH || 0), 'hammer');
        arc(c0[0], c0[1], c0[0] + rnd(-9, 9), c0[1] + rnd(-9, 9), 0.08, 2);
      }
    }
    if (t - s.moteT > 0.11) { s.moteT = t; if (Math.random() < 0.35 + 0.2 * n) motes(e.x - Math.cos(e.aim) * rnd(0, 12), e.y - Math.sin(e.aim) * rnd(0, 12), 1, 8 + 2 * n); if (n >= 3 && Math.random() < 0.3) pillar(e.x + rnd(-14, 14), e.y + rnd(-3, 5), rnd(10, 22), 0.4); }
    if ((e.act === ACT.CRUSADE && s.charge) || e.act === ACT.VAULT) {
      if (t - s.ghostT > 0.035) {
        s.ghostT = t; ch = PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch); dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8; p = pose(e, v, t, e.fl);
        fx().ghost(ch.halo || ch.white, p * ch.cell, dir * ch.cell, e.x, e.y - (v.airH || 0), ch.cell, ch.ax, ch.ay, 0.26);
        for (i = 0; i < 2; i++) spawn(0, e.x + rnd(-8, 8), e.y + rnd(-8, 8) - (v.airH || 0), -Math.cos(e.aim) * rnd(20, 70), -Math.sin(e.aim) * rnd(20, 70), rnd(0.15, 0.35), GOLD[1 + ((Math.random() * 3) | 0)], 1);
      }
    }
  }
  // 被釘住的人：一根金釘從腳下穿過身體，腳邊一圈裂痕的光；快鬆開的時候一閃一閃
  function drawNailed(g, e, x, y, t, left) {
    var f = fx(), blink = left !== undefined && left < 0.4 && (Math.floor(t * 16) & 1);
    g.globalAlpha = 0.55; g.fillStyle = GOLD[3]; f.pring(g, x, y + 3, 7); g.fillStyle = GOLD[1]; dring(g, x, y + 3, 9, 2, t * 12);
    spikeAt(g, x, y + 5, 20, true, blink ? 0.45 : 0.95);
    g.globalAlpha = 0.8; g.fillStyle = GOLD[0];
    for (var i = 0; i < 3; i++) { var a = t * 5 + i * 2.1; g.fillRect(Math.round(x + Math.cos(a) * 6), Math.round(y - 5 + Math.sin(a) * 3), 1, 1); }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 一次性的特效
  // 錘頭砸在地上：一圈金色的裂痕、火星、碎片、塵土、震動（power 0 ~ 1.5）
  function smash(x, y, power, seed) {
    var f = fx();
    addBurst(x, y, 9 + 12 * power, 5 + Math.round(3 * power), 1.6, seed || ((Math.random() * 9999) | 0), 0.08);
    RS.mark('crack', { x: x, y: y, r: 9 + 12 * power, n: 5 + Math.round(3 * power), th: 1.5 + power, m: 'gold', t: 4 + 2 * power }); RS.add('burst', { x: x, y: y, r: 10 + 13 * power, n: 9, m: 'gold', dim: 1, at: 0.2, t: 0.5 });
    if (!seen(x, y)) return;
    ring(x, y, 2, 10 + 14 * power, 0.22, GOLD[0]); ring(x, y, 2, 6 + 9 * power, 0.3, GOLD[2]);
    sparks(x, y, 10 + 14 * power, 150 + 80 * power, 30); shards(x, y, 4 + 6 * power, 90);
    f.dust(x, y + 2, Math.round(4 + 5 * power), 40 + 30 * power);
    for (var i = 0; i < 2 + 2 * power; i++) { var a = rnd(0, TAU), r = rnd(8, 16 + 10 * power); arc(x, y - 2, x + Math.cos(a) * r, y - 2 + Math.sin(a) * r * 0.6, 0.1, 3); }
    f.shake(1.6 + 2.2 * power, 0.14 + 0.08 * power);
  }
  // 落地的大衝擊：一圈一圈往外的金色震波、放射狀的地裂、光柱、整片的金光。big = 強化版最後那一擊
  function impact(x, y, radius, big, hits) {
    var f = fx(), i, a, n = big ? 16 : 9, seed = (Math.random() * 9999) | 0, now = performance.now() / 1000;
    addBurst(x, y, radius * 0.95, n, big ? 3.2 : 2.2, seed, 0.16);
    if (big) addBurst(x, y, radius * 0.5, 8, 2.6, seed + 77, 0.1);
    flashes.push({ x: x, y: y, r: radius, t0: now, dur: big ? 0.5 : 0.3 });
    if (big) for (i = 0; i < 2; i++) {                    // 一圈一圈往外冒的金釘
      var rr = radius * (i ? 0.82 : 0.45), cnt = i ? 16 : 9;
      for (a = 0; a < cnt; a++) { var an = a * TAU / cnt + i * 0.3; addNail(x + Math.cos(an) * rr, y + Math.sin(an) * rr * 0.92, now + 0.04 + i * 0.09 + a * 0.004, 0.7 + i * 0.15, i ? 16 : 22, 0.07, !i); }
    }
    RS.mark('crack', { x: x, y: y, r: radius * 0.7, n: big ? 12 : 9, th: big ? 3.5 : 2.5, m: 'gold', t: big ? 8 : 7 }); RS.add('burst', { x: x, y: y, r: radius * 0.95, n: big ? 21 : 15, m: 'gold', dim: big ? 1.9 : 1.4, at: 0.38, t: big ? 2.6 : 1.2 }); RS.add('pool', { x: x, y: y, r: radius * 0.6, m: 'dust', dim: 1, at: 0.44, t: big ? 3 : 1.2 });
    if (!seen(x, y)) return;
    ring(x, y, 4, radius + 8, 0.36, GOLD[0]); ring(x, y, 3, radius, 0.44, GOLD[2]); ring(x, y, 2, radius * 0.7, 0.32, GOLD[1]); ring(x, y, 6, radius * 1.3, 0.6, GOLD[4]);
    if (big) { ring(x, y, 10, radius * 1.6, 0.8, GOLD[3]); ring(x, y, 2, radius * 0.4, 0.5, '#ffffff'); ring(x, y, 1, radius * 1.1, 0.26, '#ffffff'); }
    sparks(x, y, big ? 90 : 44, big ? 420 : 300, 40); shards(x, y, big ? 34 : 14, big ? 200 : 140);
    f.dust(x, y + 2, big ? 26 : 12, radius * 1.4);
    for (i = 0; i < (big ? 14 : 6); i++) { a = rnd(0, TAU); var d = rnd(radius * 0.3, radius); arc(x, y - 4, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, big ? 0.16 : 0.12, 4); pillar(x + Math.cos(a) * d * 0.8, y + Math.sin(a) * d * 0.7, rnd(18, big ? 60 : 34), rnd(0.3, 0.6)); }
    f.shake(big ? 12 : 6.5, big ? 0.55 : 0.3);
    if (hits || big) f.hitstop(big ? f.STOP.ult : f.STOP.big);
    if (big) f.slowmo(0.35);
    if (PA.Audio) { PA.Audio.play('slam', x, y, undefined, big ? 1 : 0.8); if (big) PA.Audio.play('boom', x, y, undefined, 0.9); }
  }
  // 巨錘的揮擊：金色的拖尾（兩段連段：往下砸是一道窄而亮的弧，橫掃是一大片）；錘頭經過的地方甩出火星
  function swing(e, v, range) {
    var f = fx(), sweep = (v.swingStep & 1) === 1, aim = e.aim, n = domainOf(e), r = range, side = sweep ? 1 : -1;
    var follow = function () { return e.alive ? e : null; };
    var half = sweep ? 1.15 : 0.55, tier = relicOf(e), a0 = aim - side * half, a1 = aim + side * half;
    RS.add('arc', { x: e.x, y: e.y, r: r + 2, a: aim, half: half, th: 7, m: 'gold', dim: 0.7, at: 0.2, t: 0.5 }); if (tier >= 2) RS.add('arc', { x: e.x, y: e.y, r: r + 11, a: aim, half: half, th: 4, m: 'gold', dim: 0.7, at: 0.24, t: 0.5 });
    addSweep(follow, a0, a1, r + 3, 0.22, GOLD[4], 4); addSweep(follow, a0, a1, r + 1, 0.2, GOLD[2], 3); addSweep(follow, a0, a1, r - 1, 0.17, GOLD[0], 2);
    addSweep(follow, a0, a1, r * 0.62, 0.16, INK, 2); addSweep(follow, a0 + side * 0.15, a1, r * 0.8, 0.18, GOLD[3], 1);
    if (n >= 2) addSweep(follow, a0, a1, r + 6, 0.26, GOLD[3], 1);
    // V0.10.1 約定之錘：第 2 階拖尾更寬；第 3 階揮動時帶著雷鳴般的金色電弧
    if (tier >= 2) addSweep(follow, a0, a1, r + 9, 0.28, GOLD[1], 2);
    if (tier >= 3) {
      addSweep(follow, a0, a1, r + 13, 0.32, '#ffffff', 1); addSweep(follow, a0 + side * 0.1, a1, r * 0.45, 0.2, GOLD[4], 3);
      if (seen(e.x, e.y)) {
        for (var z = 0; z < 4; z++) { var za = a0 + (a1 - a0) * (z + 0.5) / 4; arc(e.x + Math.cos(za) * r * 0.5, e.y + Math.sin(za) * r * 0.5, e.x + Math.cos(za + rnd(-0.3, 0.3)) * (r + rnd(8, 20)), e.y + Math.sin(za + rnd(-0.3, 0.3)) * (r + rnd(8, 20)), 0.14, 4); }
        if (PA.Audio) PA.Audio.play('explode', e.x, e.y, undefined, 0.22);
      }
    }
    for (var i = 0; i < 6 + 2 * n; i++) { var a = a0 + (a1 - a0) * Math.random(), d = r * rnd(0.7, 1.05); spawn(0, e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, Math.cos(a) * rnd(20, 90), Math.sin(a) * rnd(20, 90) - 10, rnd(0.15, 0.4), GOLD[(Math.random() * 3) | 0], 1); }
  }
  // 一批釘子從天上落在一塊地方（釘雨的一波、一排釘子）：每一根在 at 的時候著地
  function dropNail(x, y, at, big) { addNail(x, y, at, big ? 1.1 : 0.55, big ? 24 : 12, -0.11, big); }

  // ---------------------------------------------------------------- 事件
  function onTelegraph(e, t) {                           // ['tg', 施放者, 形狀, x, y, a, b, 方向, 幾秒, 跟著誰]
    if (tgs.length > 24) tgs.shift();
    tgs.push({ o: e[1], shape: e[2], x: e[3], y: e[4], a: e[5], b: e[6] || 0, ang: e[7] || 0, t0: t, dur: Math.max(0.05, e[8] || 0.3), follow: e[9] || 0 });
  }
  function onRift(e, t) {                                // ['sq', 主人, x, y, 方向, 長度, 速度, 寬度]
    var x = e[2], y = e[3], ang = e[4], len = e[5], sp = e[6] || 400;
    var wd = e[7] || 24, tier = e[8] || 0, ux = Math.cos(ang), uy = Math.sin(ang), d, k;      // V0.10.1：約定之錘升階之後衝擊波更寬（多兩道裂痕）；第 3 階沿路竄出金釘
    smash(x, y, 0.7 + 0.15 * tier, (x * 31 + y * 17) | 0);
    if (len > 2) addRift(x, y, ang, len, len / sp, 1.5, (x * 13 + y * 7 + len) | 0, tier >= 1);
    if (len > 2) { RS.mark('gash', { x: x, y: y, a: ang, r: len, th: 3 + tier, m: 'gold', at: len / sp * 0.6, t: 5 }); RS.add('thrust', { x: x, y: y, r: len, a: ang, th: Math.min(18, wd * 0.5), m: 'gold', dim: 1.4, at: len / sp + 0.1, t: 0.5 }); }
    if (len > 2 && tier >= 1) for (k = -1; k <= 1; k += 2) addRift(x - uy * k * wd * 0.3, y + ux * k * wd * 0.3, ang, len * 0.92, len / sp, 1.3, (x * 5 + y * 11 + len + k * 7) | 0, false);
    if (len > 2 && tier >= 3) {
      for (d = 8, k = 0; d < len && k < 16; d += 12, k++) addNail(x + ux * d - uy * rnd(-wd * 0.32, wd * 0.32), y + uy * d + ux * rnd(-wd * 0.32, wd * 0.32), t + d / sp, 0.55, 12 + rnd(0, 9), 0.06, (k % 4) === 3);
      if (seen(x, y)) for (k = 0; k < 3; k++) { d = rnd(0.2, 0.9) * len; arc(x + ux * d, y + uy * d, x + ux * d + rnd(-10, 10), y + uy * d - rnd(10, 26), 0.14, 4); }
    }
    if (PA.Audio && seen(x, y)) PA.Audio.play('slam', x, y, undefined, 0.55);
  }
  function onChase(e, t, ctx) {                          // ['nl', 主人, 目標, 幾根, 第一根幾秒後, 每一根隔幾秒]
    var o = ctx.entOf(e[1]), n = e[3], i, at = [], from = [];
    if (o) { var s = gv(ctx.V(e[1])); s.fireT = t + Math.max(0, e[4] - 0.16); for (i = 0; i < n; i++) { var p = nailSlot(o, i, n, t); from.push([p[0], p[1]]); } }
    for (i = 0; i < n; i++) at.push(t + e[4] + e[5] * i);
    if (chases.length > 30) chases.shift();
    chases.push({ o: e[1], t: e[2], n: n, at: at, from: from, ox: o ? o.x : 0, oy: o ? o.y : 0, done: 0 });
  }
  function onNailed(e, t, ctx) {                         // ['np', 被釘住的人, 幾秒, 誰釘的, x, y]
    var x = e[4], y = e[5];
    addBurst(x, y + 3, 12, 5, 1.4, (x * 7 + y * 3) | 0, 0.05); RS.mark('crack', { x: x, y: y + 3, r: 14, n: 6, m: 'gold', t: 5 });
    if (seen(x, y)) { ring(x, y + 3, 2, 14, 0.25, GOLD[0]); sparks(x, y - 4, 14, 160, 50); shards(x, y, 5, 80); arc(x, y + 4, x + rnd(-8, 8), y - 28, 0.12, 3); if (PA.Audio) PA.Audio.play('wall', x, y, undefined, 0.7); }
    if (e[1] === ctx.me) {
      ctx.HUD.toast('被金釘釘住：' + (Math.round(e[2] * 10) / 10) + ' 秒內不能移動、不能放技能（可以普攻）', GOLD[2]);
      fx().shake(4, 0.22); if (PA.Audio) PA.Audio.play('warn');
    }
  }
  function onDomain(e, t, ctx) {                         // ['gd', 玩家, 現在幾層, 原本幾層, 原因]
    var p = ctx.entOf(e[1]), ch = ctx.charOfId(e[1]), D = ch.domain, up = e[2] > e[3];
    if (p && up) {
      gv(ctx.V(e[1])).gainT = t;
      if (seen(p.x, p.y)) {
        var R = 16 + 6 * e[2]; RS.add('ring', { x: p.x, y: p.y + 2, r: R, th: 6, m: 'gold', dim: 1.4, at: 0.45, t: 1.1 });
        ring(p.x, p.y + 2, 4, R + 12, 0.45, GOLD[0]); ring(p.x, p.y + 2, 2, R, 0.55, GOLD[2]); ring(p.x, p.y + 2, R + 20, 6, 0.4, GOLD[3]);
        sparks(p.x, p.y - 4, 26, 220, 60); motes(p.x, p.y, 14, 16);
        for (var i = 0; i < 8; i++) { var a = i * TAU / 8; pillar(p.x + Math.cos(a) * R, p.y + 2 + Math.sin(a) * R * 0.6, rnd(22, 46), rnd(0.35, 0.7)); arc(p.x, p.y - 2, p.x + Math.cos(a) * (R + 6), p.y + Math.sin(a) * (R + 6) * 0.6, 0.14, 4); }
        if (fx().sigilAt) fx().sigilAt(p.x, p.y + 2, R, 0.8, GOLD[2], GOLD[4], 2.4, true);
        fx().number(p.x, p.y - 30, (D ? D.stack : '') + ' ×' + e[2], GOLD[1], 1.2);
        if (PA.Audio) PA.Audio.play('charged', p.x, p.y, undefined, e[1] === ctx.me ? 1 : 0.6);
      }
    }
    if (e[1] === ctx.me && D && up) {
      var ev = null, evs = C.evolving(ch); for (var k = 0; k < evs.length; k++) if (e[2] >= evs[k].evolveAt && e[3] < evs[k].evolveAt) ev = evs[k];      // V0.10.1：強化版也可能在技能組裡
      ctx.HUD.toast(D.stack + ' ' + e[2] + ' 層' + (ev ? '　' + ev.key + ' 換成「' + ev.evolve.name + '」' : ''), GOLD[1]);
      if (ev) fx().shake(5, 0.3);
    }
  }
  function onOath(e, t, ctx) {                           // ['ob', 玩家, 現在幾層, 原本幾層, 原因]
    var p = ctx.entOf(e[1]), O = ctx.charOfId(e[1]).oath;
    if (!O || e[2] <= e[3]) return;
    if (p && seen(p.x, p.y)) { ring(p.x, p.y, 26, 4, 0.35, GOLD[2]); sparks(p.x, p.y, 14, 140, 30); fx().number(p.x, p.y - 36, O.stack + ' +' + (e[2] - e[3]), GOLD[2], 1); }
    if (e[1] === ctx.me) ctx.HUD.toast(O.stack + ' ' + e[2] + ' 層　每次攻擊追加 ' + C.pursuits(O, e[2]) + ' 次釘子追擊', GOLD[2]);
  }
  /*
   * 四種技能的 'cs' 事件（階段見 server/brandmgr.js）。回傳 true = 這個事件處理掉了。
   * ctx：{ V, entOf, charOfId, nameOf, me, quiet, HUD }
   */
  // 一片釘雨：e 是 'cs' 事件（第 6 個起：圓心 x、y、半徑、預警秒數、幾波、每波隔幾秒）
  function addHail(e, ck, t) {
    var hx = e[6], hy = e[7], hr = e[8] || ck.radius, n = e[10] || ck.nails, every = e[11] || ck.interval, t0 = t + (e[9] || ck.warn), r = rng((hx * 31 + hy * 17) | 0), drops = [], i, a;
    for (i = 0; i < n; i++) for (a = 0; a < 4; a++) { var da = r() * TAU, dd = Math.sqrt(r()) * (hr - 3); drops.push({ x: hx + Math.cos(da) * dd, y: hy + Math.sin(da) * dd * 0.92, at: t0 + i * every + a * every * 0.22, hit: false }); }
    if (hails.length > 12) hails.shift();
    hails.push({ x: hx, y: hy, r: hr, t0: t0, end: t0 + n * every + 0.3, drops: drops });
  }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], v = ctx.V(id), s = gv(v), p = ctx.entOf(id), f = fx(), quiet = ctx.quiet, i, a, mine = id === ctx.me;
    if (ph === 0) return false;
    if (ph === 1) {                                      // 發動：畫面上打出這一招的名字；伸手的那一隻手亮起來
      v.castT = t; v.castKind = ck.kind; s.charge = false; s.strikeN = 0;
      if (ctx.charOfId(id).announce && !quiet && (mine || (p && seen(p.x, p.y)))) ctx.HUD.banner(ck.name, ck.en, ctx.charOfId(id), ck.kind === 'sever' || ck.kind === 'proclaim', mine);
      if (p && !quiet) {
        ring(p.x, p.y, 22, 5, 0.25, GOLD[2]); motes(p.x, p.y, 8, 12);
        if (PA.Audio) { PA.Audio.play('chargebig', p.x, p.y, undefined, mine ? 0.9 : 0.6); if (!mine && seen(p.x, p.y)) PA.Audio.play('warn'); }
      }
      if (ck.kind === 'verdict') {                       // 後面：圓心 x、y、半徑、預警秒數、幾波、每波隔幾秒
        var hx = e[6], hy = e[7], hr = e[8] || ck.radius, n = e[10] || ck.nails, every = e[11] || ck.interval;
        addHail(e, ck, t);
        if (p && !quiet) arc(p.x + Math.cos(p.aim) * 10, p.y + Math.sin(p.aim) * 10, hx, hy, 0.18, 6);      // 伸出去的手到落點一道電光
        if (!quiet) addSigil(hx, hy, hr, (e[9] || ck.warn) + n * every, GOLD[2], GOLD[4], 1.8, false);
      } else if (ck.kind === 'impale') {                 // 數字 = 目標；後面：目標的 x、y、預警秒數
        s.target = e[3];
        if (p && !quiet) arc(p.x + Math.cos(p.aim) * 10, p.y + Math.sin(p.aim) * 10, e[6], e[7], 0.2, 5);
        if (e[3] === ctx.me) { ctx.HUD.toast('被 ' + ctx.nameOf(id) + ' 指定了：金釘要從腳下刺出來', GOLD[2]); if (PA.Audio) PA.Audio.play('warn'); }
      } else if (ck.kind === 'revelation') {             // V0.10.1：後面 x、y、半徑、舉錘秒數——範圍裡先長出一個法陣
        if (!quiet) addSigil(e[6], e[7], (e[8] || ck.radius) * 0.4, (e[9] || ck.cast) + 0.1, GOLD[2], GOLD[4], 3.4, true);
      } else if (ck.kind === 'vow') {                    //          後面 x、y、持續秒數（鎖鏈的演出在 'vw' 事件）
        if (mine) ctx.HUD.toast(ck.name + '：' + Math.round(e[8] || ck.duration) + ' 秒內受到的傷害 −' + Math.round((1 - ck.taken) * 100) + '%、不會被打斷，釘子追擊命中回復生命', GOLD[1]);
      } else if (ck.kind === 'proclaim') {               //          後面 x、y、半徑、插錘秒數、1 = 被動觸發的
        if (!quiet && !e[10]) { addSigil(e[6], e[7], (e[8] || ck.radius) * 0.5, (e[9] || ck.cast) + 0.1, GOLD[1], GOLD[3], 2.8, true); if (p) for (i = 0; i < 6; i++) pillar(p.x + rnd(-12, 12), p.y + rnd(-2, 6), rnd(30, 70), rnd(0.3, 0.6)); }
      }
      return true;
    }
    if (ph === 7) { if (mine) { ctx.HUD.toast(ck.name + '：' + (ctx.charOfId(id).oath ? ctx.charOfId(id).oath.stack : '層數') + '還差 ' + e[3] + ' 層', '#aab4c4'); if (PA.Audio) PA.Audio.play('dry'); } return true; }      // V0.10.1 誓約：層數不夠
    if (ph === 19) {                                     // V0.10.1 啟示：敲下去（x、y、半徑、擴散速度）
      s.landT = t; v.landT = t;
      if (!quiet) shockwave(e[6], e[7] + 2, e[8] || ck.radius, e[9] || ck.speed, t);
      return true;
    }
    if (ph === 17) {                                     // V0.10：Boss 的「審判！」同時對準好幾個人，這是多出來的那幾片（後面的數字和階段 1 的釘雨一樣）
      if (ck.kind === 'verdict') { addHail(e, ck, t); if (!quiet) addSigil(e[6], e[7], e[8] || ck.radius, (e[9] || ck.warn) + (e[10] || ck.nails) * (e[11] || ck.interval), GOLD[2], GOLD[4], 1.8, false); }
      return true;
    }
    if (ph === 6) { if (mine) { ctx.HUD.toast(ck.name + '：準心附近沒有目標', '#aab4c4'); if (PA.Audio) PA.Audio.play('dry'); } return true; }
    if (ph === 10) {                                     // 釘子刺出來了：數字 = 釘到誰（0 = 落空）；後面 x、y
      addNail(e[6], e[7] + 5, t, e[3] ? 0.5 : 0.8, 30, 0.07, true);
      if (!quiet) { RS.add('burst', { x: e[6], y: e[7] + 3, r: 26, n: 11, m: 'gold', dim: 1, at: 0.24, t: 1 }); smash(e[6], e[7] + 3, 0.9); for (i = 0; i < 4; i++) pillar(e[6] + rnd(-6, 6), e[7] + rnd(0, 6), rnd(20, 40), rnd(0.25, 0.5)); if (PA.Audio) PA.Audio.play('slam', e[6], e[7], undefined, 0.7); }
      return true;
    }
    if (ph === 11) {                                     // 躍起：起點 x、y、落點 x、y、滯空秒數、落地衝擊的半徑
      var big = ck.kind === 'sever';
      v.leap = { x0: e[6], y0: e[7], x1: e[8], y1: e[9], t0: t, dur: e[10] || 0.6, rad: e[11] || 0, pow: 1, top: big ? 96 : 0 };
      s.charge = false;
      if (!quiet) {
        smash(e[6], e[7] + 3, big ? 1.2 : 0.8); ring(e[6], e[7] + 2, 4, big ? 40 : 26, 0.3, GOLD[0]);
        for (i = 0; i < (big ? 10 : 5); i++) pillar(e[6] + rnd(-10, 10), e[7] + rnd(-2, 6), rnd(30, big ? 90 : 50), rnd(0.3, 0.6));
        if (PA.Audio) PA.Audio.play('dash', e[6], e[7], undefined, mine ? 1 : 0.6);
        if (big) addSigil(e[8], e[9], e[11] || ck.slamRadius, e[10] || 0.8, GOLD[1], GOLD[3], 3.2, true);
      }
      return true;
    }
    if (ph === 12) {                                     // 落地：數字 = 打中幾人；後面 x、y、半徑
      s.landT = t; v.landT = t;                          // v.leap 留著（game.js 過一下自己會清）：命中停頓的那一瞬間畫面上的人還在「滯空」，沒有它會被畫回半空中
      if (!quiet) impact(e[6], e[7] + 3, e[8] || ck.slamRadius, ck.kind === 'sever', e[3]);
      if (mine && ck.kind === 'sever' && !e[3]) ctx.HUD.toast(ck.name + '　沒有砸到任何人', '#aab4c4');
      return true;
    }
    if (ph === 13) {                                     // 一排釘子落下：數字 = 釘住幾人；後面方向、距離、角度、[編號, x, y, …]
      var ang = e[6], R = e[7] || ck.pinRange, half = (e[8] || ck.pinArc) * Math.PI / 360, list = e[9] || [], px0 = p ? p.x : 0, py0 = p ? p.y : 0, rr = rng((px0 * 3 + py0 * 5) | 0), row, cnt;
      for (row = 0; row < 3; row++) {                    // 三排，從近到遠一排一排落下
        cnt = 5 + row * 3;
        for (i = 0; i < cnt; i++) { a = ang - half * 0.92 + (half * 1.84) * (cnt > 1 ? i / (cnt - 1) : 0.5); var d = R * (0.34 + row * 0.3) + (rr() - 0.5) * 8; dropNail(px0 + Math.cos(a) * d, py0 + Math.sin(a) * d, t + row * 0.045 + i * 0.008, false); }
      }
      RS.add('cone', { x: px0, y: py0, r: R, a: ang, half: half, m: 'gold', dim: 1.6, at: 0.4, t: 1.2 });
      for (i = 0; i + 2 < list.length; i += 3) dropNail(list[i + 1], list[i + 2] + 5, t, true);
      if (!quiet && p) { f.shake(4.5, 0.22); if (PA.Audio) PA.Audio.play('slam', px0 + Math.cos(ang) * R * 0.5, py0 + Math.sin(ang) * R * 0.5, undefined, 0.8); }
      return true;
    }
    if (ph === 14) {                                     // 開始衝鋒：方向、x、y
      s.charge = true; s.strikeT = -9;
      if (!quiet) { smash(e[7], e[8] + 3, 0.6); ring(e[7], e[8], 18, 4, 0.2, GOLD[1]); if (PA.Audio) PA.Audio.play('dash', e[7], e[8], undefined, mine ? 0.9 : 0.55); }
      return true;
    }
    if (ph === 15) {                                     // 一錘：數字 = 打中幾人；後面 x、y、第幾錘
      s.strikeT = t; s.strikeN = e[8] || 0;
      var sx0 = e[6], sy0 = e[7], sa = p ? p.aim : 0, reach = ck.strikeRange * (p ? C.domainMods(ctx.charOfId(id).domain, domainOf(p)).range : 1), tipx = sx0 + Math.cos(sa) * reach * 0.8, tipy = sy0 + Math.sin(sa) * reach * 0.8;
      if (!quiet) {
        var side = (s.strikeN & 1) ? 1 : -1, hf = ck.strikeArc * Math.PI / 360, fo = function () { return p && p.alive ? p : { x: sx0, y: sy0 }; };
        RS.add('arc', { x: sx0, y: sy0, r: reach + 1, a: sa, half: hf, th: 7, m: 'gold', dim: 0.7, at: 0.16, t: 0.8 }); addSweep(fo, sa - side * hf, sa + side * hf, reach + 2, 0.16, GOLD[2], 3); addSweep(fo, sa - side * hf, sa + side * hf, reach, 0.13, GOLD[0], 2); addSweep(fo, sa - side * hf, sa + side * hf, reach * 0.6, 0.12, INK, 2);
        smash(tipx, tipy, e[3] ? 0.75 : 0.5, (tipx * 31 + tipy * 17) | 0);
        if (PA.Audio) PA.Audio.play(e[3] ? 'slam' : 'swing', tipx, tipy, undefined, e[3] ? 0.6 : 0.5);
      }
      return true;
    }
    if (ph === 16) { s.charge = false; s.landT = ck.hasLeap ? -9 : t - 0.12; return true; }      // 衝完：沒有躍起的那一種，錘砸在地上喘一下
    if (ph === 2) { s.charge = false; if (v.castKind === ck.kind) v.castKind = null; if (e[3] === 2 && mine) ctx.HUD.toast(ck.name + '被打斷了', '#aab4c4'); return true; }
    return true;
  }
  // 打中人的那一下（game.js 的 onHit 交過來的；回傳 true = 這裡畫過了，不用再畫一般的受擊特效）。kind：'nail' 釘子追擊、'maul' 巨錘和它的衝擊波
  function onHit(kind, x, y, dir, dmg, fin) {
    if (!seen(x, y)) return true;
    if (kind === 'nail') {
      addNail(x + rnd(-3, 3), y + rnd(2, 6), performance.now() / 1000, 0.35, 11, -0.06, false);
      sparks(x, y - 6, 6, 120, 30); ring(x, y, 1, 7, 0.14, GOLD[1]);
      if (PA.Audio) PA.Audio.play('wall', x, y, undefined, 0.35);
      return true;
    }
    sparks(x, y - 4, 12, 220, 30); shards(x, y - 4, 4, 100); ring(x, y - 2, 2, 14, 0.2, GOLD[0]);
    for (var i = 0; i < 2; i++) { var a = dir + rnd(-0.9, 0.9); arc(x, y - 4, x + Math.cos(a) * rnd(10, 20), y - 4 + Math.sin(a) * rnd(10, 20), 0.1, 3); }
    return false;
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t, ents) {
    var i, w, p, f = fx();
    for (w = 0, i = 0; i < parts.length; i++) {
      p = parts[i]; p.age += dt;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t === 0) { p.vy += 260 * dt; p.vx *= Math.exp(-3 * dt); }
      else if (p.t === 2) { p.vy += 420 * dt; p.vx *= Math.exp(-2 * dt); }
      else if (p.t === 1) p.vx *= Math.exp(-2 * dt);
      parts[w++] = p;
    }
    parts.length = w;
    for (w = 0, i = 0; i < tgs.length; i++) if (t - tgs[i].t0 < tgs[i].dur + 0.12) tgs[w++] = tgs[i];
    tgs.length = w;
    // 釘雨：每一根在它該著地的時候落下來（提早 0.11 秒從天上出現）
    for (w = 0, i = 0; i < hails.length; i++) {
      var h = hails[i], any = false;
      for (var j = 0; j < h.drops.length; j++) {
        var d = h.drops[j];
        if (d.hit) continue;
        if (t >= d.at - 0.12) { d.hit = true; dropNail(d.x, d.y, d.at, false); } else any = true;
      }
      if (any || t < h.end) hails[w++] = h;
      else { RS.add('pool', { x: h.x, y: h.y, r: h.r * 0.9, m: 'gold', dim: 1.2, al: 0.7, t: 1.2 }); RS.add('burst', { x: h.x, y: h.y, r: h.r * 0.8, n: 13, m: 'gold', dim: 1.2, al: 0.7, t: 1 }); RS.mark('crack', { x: h.x, y: h.y, r: h.r * 0.6, n: 7, m: 'gold', t: 5 }); }      // V0.31：最後一根釘下去的那一刻轉成殘留
      if (f && t >= h.t0 && t < h.end && seen(h.x, h.y) && Math.random() < 0.3) { f.shake(0.9, 0.08); if (PA.Audio && Math.random() < 0.5) PA.Audio.play('wall', h.x, h.y, undefined, 0.3); }
    }
    hails.length = w;
    // 落下來的釘子著地的那一刻：火星、小裂痕
    for (w = 0, i = 0; i < fallen.length; i++) {
      var n = fallen[i];
      if (!n.land && n.rise < 0 && t >= n.t0) { n.land = true; if (seen(n.x, n.y)) { sparks(n.x, n.y, n.big ? 12 : 4, n.big ? 170 : 110, 20); if (n.big) { ring(n.x, n.y, 2, 14, 0.22, GOLD[0]); shards(n.x, n.y, 5, 90); addBurst(n.x, n.y, 10, 4, 1.2, (n.x * 5 + n.y * 3) | 0, 0.04); } else if (Math.random() < 0.4) addRift(n.x, n.y, rnd(0, TAU), rnd(4, 8), 0.03, 0.9, (n.x * 11 + n.y) | 0, false); } }
      if (!n.land && n.rise > 0 && t >= n.t0) { n.land = true; if (seen(n.x, n.y)) { sparks(n.x, n.y, 6, 130, 40); shards(n.x, n.y, 3, 70); } }
      if (t < n.t0 + n.dur + 0.25) fallen[w++] = n;
    }
    fallen.length = w;
    for (w = 0, i = 0; i < rifts.length; i++) {
      var r = rifts[i], ra = t - r.t0;
      if (ra < r.run + r.dur) rifts[w++] = r; else giveCanvas(r.cv);                       // 淡完了：畫布還回池子
      if (ra < r.run) for (var ci = 0; ci < r.cr.length; ci++) {                           // 還在裂：最前面那一點冒火星
        if (Math.random() >= 0.6) continue;
        var rp = r.cr[ci].pts, pi = Math.max(0, Math.min(rp.length - 1, Math.floor(ra / r.run * (rp.length - 1))));
        if (seen(rp[pi][0], rp[pi][1])) { sparks(rp[pi][0], rp[pi][1], 2, 110, 40); if (Math.random() < 0.25) arc(rp[pi][0], rp[pi][1], rp[pi][0] + rnd(-8, 8), rp[pi][1] - rnd(6, 16), 0.08, 2); }
      }
    }
    rifts.length = w;
    // 震波、弧光、大法陣跟著特效的時間走（命中停頓時不動、慢動作時變慢，和 FX 的圓環一樣）
    var fdt = f && f.stopped ? 0 : (f && f.slow ? dt * 0.3 : dt);
    for (w = 0, i = 0; i < waves.length; i++) { waves[i].age += fdt; if (waves[i].age < waves[i].dur) waves[w++] = waves[i]; }
    waves.length = w;
    for (w = 0, i = 0; i < sweeps.length; i++) { sweeps[i].age += fdt; if (sweeps[i].age < sweeps[i].dur) sweeps[w++] = sweeps[i]; }
    sweeps.length = w;
    for (w = 0, i = 0; i < sigs.length; i++) { sigs[i].age += fdt; if (sigs[i].age < sigs[i].dur) sigs[w++] = sigs[i]; else giveCanvas(sigs[i].cv); }
    sigs.length = w;
    for (w = 0, i = 0; i < chases.length; i++) if (t < chases[i].at[chases[i].at.length - 1] + 0.2) chases[w++] = chases[i];
    chases.length = w;
    for (w = 0, i = 0; i < flashes.length; i++) if (t - flashes[i].t0 < flashes[i].dur) flashes[w++] = flashes[i];
    flashes.length = w;
    updateFields(dt, t);                                  // V0.10.1：神域
  }

  // 地上的那一層：預警、地裂、整片的金光（畫在人的底下）
  function drawGround(g, cam, t, ents) {
    var f = fx(), i, j, r, k, a;
    if (fields.length || warns.length) drawFields(g, cam, t);      // V0.10.1：神域的地面（最底下，預警和地裂都蓋在它上面）
    for (i = 0; i < sigs.length; i++) {                   // 大法陣：從小長到大、轉一下、淡掉（貼預先畫好的圖）
      var S = sigs[i], sc = S.grow ? Math.min(1, 0.35 + S.age / 0.14 * 0.65) : 1, sx = Math.round(S.x), sy = Math.round(S.y), sh = S.half, sz = S.size;
      if (S.x + S.r < cam.x || S.y + S.r < cam.y || S.x - S.r > cam.x + View.w || S.y - S.r > cam.y + View.h) continue;
      if (!S.cv) bakeSigil(S);
      g.globalAlpha = Math.min(1, (1 - S.age / S.dur) / 0.4) * 0.92;
      g.save(); g.translate(sx + 0.5, sy + 0.5); if (sc < 1) g.scale(sc, sc);
      g.drawImage(S.cv, 0, 0, sz, sz, -sh - 0.5, -sh - 0.5, sz, sz);
      g.rotate(S.age * S.spin); g.drawImage(S.cv, sz, 0, sz, sz, -sh - 0.5, -sh - 0.5, sz, sz);
      g.restore();
    }
    for (i = 0; i < rifts.length; i++) {                  // 地裂：貼預先畫好的圖；還在裂的時候從裂開的那一點往外露出來
      r = rifts[i];
      var age = t - r.t0, run = r.run > 0 ? clamp01(age / r.run) : 1, fade = age < r.run ? 1 : clamp01(1 - (age - r.run) / r.dur), hot = age < r.run + 0.25;
      if (r.bx + r.bw < cam.x || r.bx > cam.x + View.w || r.by + r.bh < cam.y || r.by > cam.y + View.h) continue;
      if (!r.cv) bakeRift(r);
      g.globalAlpha = Math.min(1, fade * 1.25);
      if (run < 1) {
        g.save(); g.beginPath(); g.arc(r.ox, r.oy, run * r.R + 2, 0, TAU); g.clip();
        try { g.drawImage(r.cv, hot ? 0 : r.bw, 0, r.bw, r.bh, r.bx, r.by, r.bw, r.bh); } finally { g.restore(); }      // 裁切一定要還回去，不然之後整個畫面都只剩這一圈
        if (r.head && r.len > 24) { var hpts = r.cr[0].pts, hn = hpts.length - 1, hp = hpts[Math.min(hn, Math.ceil(run * hn))]; g.globalAlpha = 1; g.fillStyle = '#ffffff'; f.pdisc(g, hp[0], hp[1], 2); g.fillStyle = GOLD[1]; f.pring(g, hp[0], hp[1], 4); }      // 跑在最前面的那一點
      } else g.drawImage(r.cv, hot ? 0 : r.bw, 0, r.bw, r.bh, r.bx, r.by, r.bw, r.bh);
    }
    g.globalAlpha = 1;
    for (i = 0; i < flashes.length; i++) {
      var fl = flashes[i]; k = clamp01((t - fl.t0) / fl.dur);
      g.globalAlpha = 0.42 * (1 - k); g.fillStyle = GOLD[1]; disc(g, fl.x, fl.y, fl.r * (0.5 + 0.5 * k));
      g.globalAlpha = 0.5 * (1 - k); g.fillStyle = '#ffffff'; disc(g, fl.x, fl.y, fl.r * 0.35 * (1 - k));
    }
    g.globalAlpha = 1;
    for (i = 0; i < tgs.length; i++) { var T = tgs[i]; if (t - T.t0 <= T.dur) drawTelegraph(g, T, t, ents || []); else { g.globalAlpha = 0.5 * clamp01(1 - (t - T.t0 - T.dur) / 0.12); if (T.shape === 1) ringAt(g, T.x, T.y, T.a, '#ffffff'); g.globalAlpha = 1; } }
  }
  // 蓋在人身上的那一層：落下來、插在地上的釘子，飛行中的追擊釘，粒子
  function drawTop(g, cam, t, ents) {
    var f = fx(), i, j, k, n, p;
    for (i = 0; i < waves.length; i++) {                  // 大的震波：一圈一次呼叫
      var wv = waves[i], wk = wv.age / wv.dur, wr = wv.r0 + (wv.r1 - wv.r0) * wk;
      if (!(wr > 0)) continue;
      g.globalAlpha = 1 - wk; g.strokeStyle = wv.c; g.lineWidth = 1.5; g.beginPath(); g.arc(Math.round(wv.x) + 0.5, Math.round(wv.y) + 0.5, wr, 0, TAU); g.stroke();
    }
    for (i = 0; i < sweeps.length; i++) {                 // 揮擊的弧光：頭跑得比尾巴快，前半段最外緣是白的
      var sw = sweeps[i], sc0 = sw.f(); if (!sc0) continue;
      var sp = sw.age / sw.dur, shd = sw.a0 + (sw.a1 - sw.a0) * Math.min(1, sp * 1.6), stl = sw.a0 + (sw.a1 - sw.a0) * Math.max(0, sp * 1.6 - 0.6), scx = Math.round(sc0.x) + 0.5, scy = Math.round(sc0.y) + 0.5;
      if (Math.abs(shd - stl) < 0.01 || !(sw.r - sw.th / 2 > 0)) continue;
      g.globalAlpha = 1 - sp * 0.6;
      g.strokeStyle = sw.c; g.lineWidth = sw.th; g.beginPath(); g.arc(scx, scy, sw.r - (sw.th - 1) / 2, stl, shd, shd < stl); g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.arc(scx, scy, sw.r, (stl + shd) / 2, shd, shd < stl); g.stroke();
    }
    g.globalAlpha = 1;
    if (fields.length) drawFieldTops(g, cam, t);          // V0.10.1：神域正中央的巨錘投影
    for (i = 0; i < fallen.length; i++) {
      n = fallen[i];
      if (n.x < cam.x - 20 || n.x > cam.x + View.w + 20 || n.y < cam.y - 60 || n.y > cam.y + View.h + 80) continue;
      var age = t - n.t0;
      if (n.rise < 0) {                                  // 從天上落下來的
        if (age < n.rise) continue;
        if (age < 0) { k = 1 - age / n.rise; var fy = n.y - (1 - k) * 90; g.globalAlpha = 0.5; g.fillStyle = GOLD[2]; g.fillRect(Math.round(n.x), Math.round(fy - n.h - 16), 1, 14); spikeAt(g, n.x, fy, n.h, n.big, 1); continue; }      // 落下途中拖著一道光
        spikeAt(g, n.x, n.y, n.h * (age < 0.05 ? 0.8 : 0.7), n.big, clamp01((n.dur - age) / 0.2 + 0.0001));
      } else if (age >= 0) spikeAt(g, n.x, n.y, n.h * (n.rise > 0 ? clamp01(age / n.rise) : 1), n.big, clamp01((n.dur - age) / 0.2));      // 從地裡伸出來的
    }
    // 釘子追擊：每一根從主人背後射出去，追著目標現在的位置，在該釘到的那一刻到
    for (i = 0; i < chases.length; i++) {
      var c = chases[i], o = null, q = null;
      for (j = 0; j < (ents ? ents.length : 0); j++) { if (ents[j].id === c.o) o = ents[j]; if (ents[j].id === c.t) q = ents[j]; }
      if (o) { c.ox = o.x; c.oy = o.y; }
      if (!q || !q.alive) continue;
      for (j = 0; j < c.n; j++) {
        var fly = 0.15, tt = (t - (c.at[j] - fly)) / fly;
        if (tt < 0 || tt >= 1) continue;
        var sx = c.ox + (c.from[j] ? c.from[j][0] : 0), sy = c.oy + (c.from[j] ? c.from[j][1] : 0), tx = q.x, ty = q.y - 2, e2 = tt * tt;
        var mx = (sx + tx) / 2, my = Math.min(sy, ty) - 22, x = (1 - e2) * (1 - e2) * sx + 2 * (1 - e2) * e2 * mx + e2 * e2 * tx, y = (1 - e2) * (1 - e2) * sy + 2 * (1 - e2) * e2 * my + e2 * e2 * ty;
        var e3 = Math.max(0, e2 - 0.08), x0 = (1 - e3) * (1 - e3) * sx + 2 * (1 - e3) * e3 * mx + e3 * e3 * tx, y0 = (1 - e3) * (1 - e3) * sy + 2 * (1 - e3) * e3 * my + e3 * e3 * ty, dl = Math.hypot(x - x0, y - y0) || 1;
        g.globalAlpha = 0.5; g.fillStyle = GOLD[2]; f.pline(g, x0, y0, x0 - (x - x0) / dl * 10, y0 - (y - y0) / dl * 10);      // 拖尾
        g.globalAlpha = 1; drawNail(g, x, y, (x - x0) / dl, (y - y0) / dl, 9, true);
      }
    }
    g.globalAlpha = 1;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (p.x < cam.x - 4 || p.x > cam.x + View.w + 4 || p.y < cam.y - 70 || p.y > cam.y + View.h + 4) continue;
      k = 1 - p.age / p.life;
      if (p.t === 3) { var hh = Math.round(-p.vy * p.age * 0.9) + 2; g.globalAlpha = 0.75 * k; g.fillStyle = p.c; g.fillRect(Math.round(p.x), Math.round(p.y) - hh, 1, hh); g.globalAlpha = 0.9 * k; g.fillStyle = GOLD[0]; g.fillRect(Math.round(p.x), Math.round(p.y) - hh, 1, 2); continue; }
      g.globalAlpha = p.t === 2 ? 1 : Math.min(1, k * 1.6); g.fillStyle = p.t === 0 && k > 0.7 ? GOLD[0] : p.c;
      g.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
    }
    g.globalAlpha = 1;
  }

  // ================================================================== V0.10.1：追加的兩個被動、釘的標記、第二套技能組
  // 畫法照 V0.9.6 的規矩：留在場上的大東西（神域的地面、插在地上的金釘、巨錘的投影、錘頭的三種樣子、身上的鎖鏈）都是畫一次存起來，每一幀只貼圖。
  function relicOf(e) { return C.relicOfBits(charOf(e), e.ps || 0); }

  // ---------------------------------------------------------------- 約定之錘：錘頭的三種樣子（蓋在角色圖原本的錘頭上）
  // u 沿著錘柄（正 = 柄的前端）、w 橫向（兩塊錘頭排的方向），單位是原本那把錘的像素；回傳顏色或 null
  var HEAD_SCALE = [1, 1, 1.45, 1.9], HEAD_DIRS = 24, headCache = {};
  function headPixel(u, w, tier, s) {
    var aw = Math.abs(w), au = Math.abs(u), e = 0.9 / s, lim;
    if (tier >= 3) {                                     // 完全展開：兩端的翼板（黑底、金邊、一道暗金線）、前後四根尖刺、頂端的長尖
      if (aw > 5.4 && aw <= 7.8 + e) { lim = 3.6 - (aw - 5.4); if (au <= lim + e) return au > lim || aw > 7.8 ? GOLD[3] : (Math.abs(au - lim * 0.45) < e * 0.55 ? GOLD[4] : INK); }
      if (au > 2.1 && au <= 4.4 && Math.abs(aw - 3.3) <= 1.2 - (au - 2.1) * 0.5) return au > 3.6 ? GOLD[1] : GOLD[3];
      if (u > 2.1 && u <= 4.8 && aw <= 0.9 - (u - 2.1) * 0.3) return GOLD[1];
    }
    if (aw <= 5.4 + e && au <= 2.1 + e) {
      if (aw > 5.4 || au > 2.1) return GOLD[3];                                            // 外面一圈金邊（黑色的錘面不縮小）
      if (aw <= 1.3) return tier >= 3 && aw < 0.6 && au < 0.8 ? '#ffffff' : GOLD[2];      // 中間的金座（第 3 階：一顆白亮的核）
      if (Math.abs(u - 0.9 * Math.sin(w * 2.6)) < 0.55 / s) return GOLD[0];               // 裂縫：橫過錘頭的一道鋸齒，透出金光
      if (tier >= 2 && Math.abs(au - 1.25) < 0.5 / s) return GOLD[4];                      // 兩道暗金的橫條
      if (tier >= 3) return ((Math.floor((w + 9) * 1.3) + Math.floor((u + 9) * 1.3)) & 1) ? INK : '#2a2008';      // 黑金交織
      return INK;
    }
    if (tier < 3 && u > 2.1 && u <= 3.2 && aw <= 0.9) return GOLD[2];                       // 頂端的金球
    return null;
  }
  // glow：只留會發光的那幾格（裂縫、核），疊上去用
  function headImg(tier, ang, glow) {
    var q = ((Math.round(ang / (TAU / HEAD_DIRS)) % HEAD_DIRS) + HEAD_DIRS) % HEAD_DIRS, key = tier * 100 + q + (glow ? 1000 : 0), c = headCache[key];
    if (c) return c;
    var s = HEAD_SCALE[tier] || 1, half = Math.ceil(8.4 * s) + 2, size = half * 2 + 1, a = q * TAU / HEAD_DIRS, ca = Math.cos(a), sa = Math.sin(a), x, y, g, col;
    c = document.createElement('canvas'); c.width = c.height = size; g = ctx2(c);
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) {
      col = headPixel(((x - half) * ca + (y - half) * sa) / s, (-(x - half) * sa + (y - half) * ca) / s, tier, s);
      if (col && (!glow || col === GOLD[0] || col === '#ffffff')) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }
    c.half = half;
    return (headCache[key] = c);
  }
  // 畫在人身上（over）：錘頭的樣子、裂縫的光、繞著錘身飛的金釘
  function drawRelic(g, e, s, t, tier, h, b) {
    var ang = Math.atan2(h[1] - b[1], h[0] - b[0]), mt = t - s.relicT, show = tier, i, n, rad, a, hi, hx = Math.round(h[0]), hy = Math.round(h[1]);
    if (mt >= 0 && mt < 0.42 && (Math.floor(mt / 0.07) & 1)) show = tier - 1;      // 升階的那一瞬間：新舊兩個樣子交替閃（變形）
    if (show > 0) {
      hi = headImg(show, ang, false);
      g.globalAlpha = 1; g.drawImage(hi, hx - hi.half, hy - hi.half);
      hi = headImg(show, ang, true);                     // 裂縫的光一明一滅
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = clamp01(0.35 + 0.35 * Math.sin(t * 6 + e.id));
      g.drawImage(hi, hx - hi.half, hy - hi.half); g.drawImage(hi, hx - hi.half, hy - hi.half - 1);
      if (mt >= 0 && mt < 0.8) { hi = headImg(show, ang, false); g.globalAlpha = 0.8 * (1 - mt / 0.8); g.drawImage(hi, hx - hi.half, hy - hi.half); }      // 剛升階：整個錘頭亮一下
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
    if (tier >= 2) {                                     // 第 2 階起：金釘繞著錘身飛轉
      n = tier >= 3 ? 4 : 3; rad = tier >= 3 ? 21 : 14;
      for (i = 0; i < n; i++) { a = t * 3.4 + i * TAU / n; g.drawImage(nailImg(a + Math.PI / 2), Math.round(hx + Math.cos(a) * rad) - 12, Math.round(hy + Math.sin(a) * rad * 0.85) - 12); }
    }
  }
  // ['pv', 玩家, 現在幾層, 原本幾層, 現在第幾階, 原本第幾階, 原因]
  function onRelic(e, t, ctx) {
    var p = ctx.entOf(e[1]), ch = ctx.charOfId(e[1]), R = ch.relic, up = e[4] > e[5], mine = e[1] === ctx.me, i, a;
    if (!R) return;
    if (p && e[2] > e[3] && !up && seen(p.x, p.y)) { motes(p.x, p.y, 6, 10); ring(p.x, p.y, 18, 6, 0.3, GOLD[3]); }
    if (!up) return;
    gv(ctx.V(e[1])).relicT = t;
    var T = R.tiers[e[4] - 1];
    if (p && seen(p.x, p.y)) {
      var hx = p.x + Math.cos(p.aim) * 16, hy = p.y + Math.sin(p.aim) * 16, pw = e[4];
      flashes.push({ x: hx, y: hy, r: 18 + 10 * pw, t0: t, dur: 0.35 }); RS.add('burst', { x: hx, y: hy, r: 18 + 9 * pw, n: 11, m: 'gold', dim: 1, at: 0.32, t: 1.2 + 0.4 * pw });
      ring(hx, hy, 3, 20 + 10 * pw, 0.35, GOLD[0]); ring(hx, hy, 30 + 10 * pw, 4, 0.3, GOLD[2]); ring(p.x, p.y + 2, 6, 30 + 8 * pw, 0.5, GOLD[3]);
      sparks(hx, hy, 20 + 14 * pw, 240, 60); shards(hx, hy, 6 + 4 * pw, 130);
      for (i = 0; i < 4 + 3 * pw; i++) { a = rnd(0, TAU); arc(hx, hy, hx + Math.cos(a) * rnd(14, 22 + 8 * pw), hy + Math.sin(a) * rnd(14, 22 + 8 * pw), 0.14, 4); pillar(hx + Math.cos(a) * rnd(4, 16), hy + Math.sin(a) * rnd(2, 10), rnd(18, 34 + 10 * pw), rnd(0.3, 0.6)); }
      addSigil(p.x, p.y + 2, 20 + 6 * pw, 0.9, GOLD[2], GOLD[4], 2.6, true);
      fx().number(p.x, p.y - 34, R.name + '「' + (T ? T.name : '') + '」', GOLD[0], 1.4);
      fx().shake(2.5 + 1.5 * pw, 0.25);
      if (PA.Audio) { PA.Audio.play('charged', p.x, p.y, undefined, mine ? 1 : 0.6); if (pw >= 3) PA.Audio.play('slambig', p.x, p.y, undefined, mine ? 0.8 : 0.5); }
    }
    if (mine && T) ctx.HUD.toast(R.name + ' 第 ' + e[4] + ' 階「' + T.name + '」　' + T.note, GOLD[1]);
  }

  // ---------------------------------------------------------------- 釘的標記、啟示的緩速（任何角色身上都可能有；render.js 在畫完人之後呼叫 drawMarked）
  var markCv = null, shackleCv = null;
  function markImg() {
    if (markCv) return markCv;
    var c = document.createElement('canvas'), g, f = fx(); c.width = c.height = 13; g = ctx2(c);
    g.fillStyle = INK; f.pdisc(g, 6, 6, 5);
    g.fillStyle = GOLD[2]; f.pring(g, 6, 6, 5);
    g.fillStyle = GOLD[4]; f.pring(g, 6, 6, 3);
    g.fillStyle = GOLD[0]; g.fillRect(6, 2, 1, 8); g.fillRect(4, 2, 5, 1); g.fillRect(5, 1, 3, 1);      // 一根釘：釘頭在上、尖端朝下
    g.fillStyle = '#ffffff'; g.fillRect(6, 10, 1, 1);
    return (markCv = c);
  }
  function shackleImg() {                                // 腳邊的一圈鎖鏈（緩速）
    if (shackleCv) return shackleCv;
    var c = document.createElement('canvas'), g, i, a; c.width = 23; c.height = 13; g = ctx2(c);
    for (i = 0; i < 16; i++) { a = i * TAU / 16; g.fillStyle = (i & 1) ? GOLD[2] : GOLD[4]; g.fillRect(Math.round(11 + Math.cos(a) * 10), Math.round(6 + Math.sin(a) * 5), (i & 1) ? 2 : 1, (i & 1) ? 1 : 2); }
    return (shackleCv = c);
  }
  function drawMarked(g, e, v, x, y, t) {
    var s = gv(v);
    if (s.slowT > t) { g.globalAlpha = 0.55 + 0.3 * Math.sin(t * 9); g.drawImage(shackleImg(), Math.round(x) - 11, Math.round(y) + 1); }
    if (C.markOfBits(e.ps || 0)) {
      var bob = Math.round(Math.sin(t * 4 + e.id) * 1.5), blink = s.markEnd && s.markEnd - t < 1.2 && (Math.floor(t * 10) & 1);
      g.globalAlpha = blink ? 0.4 : 0.95; g.drawImage(markImg(), Math.round(x) + 5, Math.round(y) - 21 + bob);
    }
    g.globalAlpha = 1;
  }
  function onMark(e, t, ctx) {                           // ['nm', 被標記的人, 幾秒, 誰刻的, 1 = 新刻上去的]
    var q = ctx.entOf(e[1]), s = gv(ctx.V(e[1]));
    s.markEnd = t + (e[2] || 0);
    if (!e[4]) return;
    if (q && !ctx.quiet && seen(q.x, q.y)) { ring(q.x, q.y - 4, 16, 3, 0.25, GOLD[1]); sparks(q.x, q.y - 14, 6, 110, 30); dropNail(q.x + 8, q.y - 4, t + 0.02, false); if (PA.Audio) PA.Audio.play('wall', q.x, q.y, undefined, 0.5); }
    if (e[1] === ctx.me) ctx.HUD.toast('被刻上釘的標記：' + Math.round(e[2]) + ' 秒內釘子追擊會優先飛向你、傷害更高', GOLD[2]);
  }
  function onMarkBurst(e, t, ctx) {                      // ['nmx', 被標記的人, 誰刻的]
    var q = ctx.entOf(e[1]);
    gv(ctx.V(e[1])).markEnd = 0;
    if (!q || ctx.quiet || !seen(q.x, q.y)) return;
    flashes.push({ x: q.x, y: q.y, r: 22, t0: t, dur: 0.3 });
    RS.add('burst', { x: q.x, y: q.y, r: 25, n: 11, m: 'gold', dim: 1, at: 0.26, t: 1.2 });
    ring(q.x, q.y, 2, 26, 0.3, GOLD[0]); ring(q.x, q.y, 2, 16, 0.4, GOLD[2]);
    sparks(q.x, q.y - 6, 26, 260, 50); shards(q.x, q.y - 4, 8, 130);
    for (var i = 0; i < 5; i++) { var a = rnd(0, TAU); arc(q.x, q.y - 6, q.x + Math.cos(a) * rnd(12, 24), q.y - 6 + Math.sin(a) * rnd(12, 24), 0.12, 3); pillar(q.x + rnd(-8, 8), q.y + rnd(-2, 6), rnd(20, 44), rnd(0.3, 0.5)); }
    if (PA.Audio) PA.Audio.play('explode', q.x, q.y, undefined, 0.5);
  }
  function onSlow(e, t, ctx) {                           // ['sl', 被減速的人, 幾秒, 百分比, 誰]
    var q = ctx.entOf(e[1]);
    gv(ctx.V(e[1])).slowT = t + (e[2] || 0);
    if (q && !ctx.quiet && seen(q.x, q.y)) { ring(q.x, q.y + 3, 18, 5, 0.3, GOLD[3]); fx().number(q.x, q.y - 24, '緩速', GOLD[2], 0.8); }
    if (e[1] === ctx.me) { ctx.HUD.toast('被「啟示」震住：移動速度 −' + e[3] + '%（' + Math.round(e[2] * 10) / 10 + ' 秒）', GOLD[2]); if (PA.Audio) PA.Audio.play('warn'); }
  }

  // ---------------------------------------------------------------- 誓約：鎖鏈與金色符文環繞全身
  var vowCv = null;
  function vowImg() {                                    // 左格 = 一圈鎖鏈，右格 = 一圈符文
    if (vowCv) return vowCv;
    var c = document.createElement('canvas'), g, f = fx(), i, a, x, y, S = 65, H = 32; c.width = S * 2; c.height = S; g = ctx2(c);
    for (i = 0; i < 36; i++) {                           // 鎖鏈：一節亮、一節暗
      a = i * TAU / 36; x = Math.round(H + Math.cos(a) * 24); y = Math.round(H + Math.sin(a) * 24);
      if (i & 1) { g.fillStyle = INK; g.fillRect(x - 1, y - 1, 3, 3); g.fillStyle = GOLD[2]; g.fillRect(x, y - 1, 1, 3); g.fillRect(x - 1, y, 3, 1); }
      else { g.fillStyle = GOLD[4]; g.fillRect(x - 1, y, 3, 1); g.fillStyle = GOLD[1]; g.fillRect(x, y, 1, 1); }
    }
    for (i = 0; i < 8; i++) {                            // 符文：八個小記號
      a = i * TAU / 8 + 0.2; x = Math.round(S + H + Math.cos(a) * 29); y = Math.round(H + Math.sin(a) * 29);
      g.fillStyle = GOLD[1];
      if (i % 4 === 0) { g.fillRect(x, y - 2, 1, 5); g.fillRect(x - 1, y - 2, 3, 1); }
      else if (i % 4 === 1) { g.fillRect(x - 1, y - 1, 3, 1); g.fillRect(x - 1, y + 1, 3, 1); g.fillRect(x, y - 2, 1, 5); }
      else if (i % 4 === 2) { f.pring(g, x, y, 2); g.fillRect(x, y, 1, 1); }
      else { g.fillRect(x - 1, y - 2, 1, 5); g.fillRect(x + 1, y - 2, 1, 5); g.fillRect(x, y, 1, 1); }
    }
    c.S = S; c.H = H;
    return (vowCv = c);
  }
  function drawVow(g, e, s, t, x, y) {
    var c = vowImg(), S = c.S, H = c.H, left = s.vowEnd - t, a = left < 1 && left > 0 && (Math.floor(t * 10) & 1) ? 0.45 : 1;
    g.save(); g.translate(Math.round(x) + 0.5, Math.round(y) - 1.5);
    g.rotate(t * 1.5); g.globalAlpha = 0.9 * a; g.drawImage(c, 0, 0, S, S, -H - 0.5, -H - 0.5, S, S);
    g.rotate(-t * 2.6); g.globalAlpha = (0.55 + 0.25 * Math.sin(t * 5)) * a; g.drawImage(c, S, 0, S, S, -H - 0.5, -H - 0.5, S, S);
    g.restore(); g.globalAlpha = 1;
  }
  function onVow(e, t, ctx) {                            // ['vw', 玩家, 階段（1 開始、0 結束、2 回復）, 數字]
    var p = ctx.entOf(e[1]), s = gv(ctx.V(e[1])), mine = e[1] === ctx.me, i, a;
    if (e[2] === 1) {
      s.vowEnd = t + (e[3] || 0);
      if (p && !ctx.quiet && seen(p.x, p.y)) {
        RS.add('ring', { x: p.x, y: p.y + 2, r: 25, th: 6, m: 'gold', dim: 1.4, at: 0.45, t: 1.1 }); RS.mark('scorch', { x: p.x, y: p.y + 3, r: 12, m: 'gold', t: 5 });
        ring(p.x, p.y, 40, 8, 0.4, GOLD[0]); ring(p.x, p.y, 6, 26, 0.5, GOLD[3]); addSigil(p.x, p.y + 2, 24, 1.0, GOLD[2], GOLD[4], -2.2, true);
        sparks(p.x, p.y - 4, 22, 200, 50); motes(p.x, p.y, 12, 16);
        for (i = 0; i < 8; i++) { a = i * TAU / 8; pillar(p.x + Math.cos(a) * 18, p.y + 2 + Math.sin(a) * 12, rnd(20, 40), rnd(0.35, 0.6)); }
        fx().shake(3, 0.2);
        if (PA.Audio) PA.Audio.play('charged', p.x, p.y, undefined, mine ? 1 : 0.6);
      }
    } else if (e[2] === 0) {
      if (s.vowEnd > 0 && p && !ctx.quiet && seen(p.x, p.y)) { RS.add('burst', { x: p.x, y: p.y, r: 24, n: 11, m: 'gold', dim: 1, at: 0.26, t: 1 }); ring(p.x, p.y, 8, 30, 0.3, GOLD[4]); shards(p.x, p.y - 4, 12, 140); }
      if (s.vowEnd > 0 && mine) ctx.HUD.toast('誓約結束', '#aab4c4');
      s.vowEnd = 0;
    } else if (e[2] === 2) {
      if (p && !ctx.quiet && seen(p.x, p.y)) { fx().number(p.x + rnd(-6, 6), p.y - 26, '+' + e[3], '#8fffb0', 0.8); motes(p.x, p.y, 3, 8); }
    }
  }

  // ---------------------------------------------------------------- 啟示：一圈金色衝擊波
  function shockwave(x, y, R, sp, t) {
    var dur = Math.max(0.12, R / Math.max(60, sp)), f = fx(), i, a, seed = (x * 29 + y * 13) | 0;
    addBurst(x, y, R * 0.6, 12, 2.0, seed, dur * 0.7);
    addSigil(x, y, R * 0.45, 0.9, GOLD[1], GOLD[3], 2.4, true);
    flashes.push({ x: x, y: y, r: R * 0.55, t0: t, dur: 0.28 });
    RS.mark('crack', { x: x, y: y, r: R * 0.45, n: 10, th: 3, m: 'gold', t: 7 }); RS.add('ring', { x: x, y: y, r: R * 0.95, th: 6, m: 'gold', dim: 2, at: dur, t: 1.2 }); RS.add('burst', { x: x, y: y, r: R * 0.6, n: 17, m: 'gold', dim: 1, at: 0.3, t: 1.1 });
    if (!seen(x, y)) return;
    for (i = 0; i < 3 && waves.length < 40; i++) waves.push({ x: x, y: y, r0: 4, r1: R, age: -0.05 * i, dur: dur, c: i ? (i === 1 ? GOLD[2] : GOLD[4]) : GOLD[0] });
    if (waves.length < 40) waves.push({ x: x, y: y, r0: R * 0.5, r1: R * 1.15, age: -dur, dur: 0.35, c: GOLD[3] });
    sparks(x, y, 46, 320, 40); shards(x, y, 14, 150); f.dust(x, y + 2, 14, R);
    for (i = 0; i < 8; i++) { a = i * TAU / 8 + rnd(-0.2, 0.2); arc(x, y - 3, x + Math.cos(a) * R * rnd(0.3, 0.7), y + Math.sin(a) * R * rnd(0.3, 0.7), 0.14, 4); pillar(x + Math.cos(a) * R * 0.3, y + Math.sin(a) * R * 0.25, rnd(20, 44), rnd(0.3, 0.55)); }
    f.shake(7, 0.32); f.hitstop(f.STOP.heavy);
    if (PA.Audio) { PA.Audio.play('slam', x, y, undefined, 0.9); PA.Audio.play('slambig', x, y, undefined, 0.6); }
  }

  // ---------------------------------------------------------------- 保存神域的宣告：留在場上的黑金神域
  var fields = [];     // { o, x, y, r, t0, until, auto, endT（開始收掉的時間，0 = 還在）, how, cv 地面, nv 插在地上的金釘, pend: [{ x, y, at, st }], stuck: [[x, y]], half, size, seed, moteT }
  var warns = [];      // 神域裡每一根金釘落下以前的小預警 { x, y, r, t0, dur }
  var godCv = null;
  function fieldOf(o) { for (var i = 0; i < fields.length; i++) if (fields[i].o === o && !fields[i].endT) return fields[i]; return null; }
  function freeField(F) { giveCanvas(F.cv); giveCanvas(F.nv); F.cv = F.nv = null; }
  function addField(o, x, y, r, t0, until, auto) {
    var half = Math.ceil(r) + 8;
    if (fields.length >= 6) freeField(fields.shift());
    var F = { o: o, x: x, y: y, r: r, t0: t0, until: until, auto: !!auto, endT: 0, how: 0, cv: null, nv: null, pend: [], stuck: [], half: half, size: half * 2 + 1, seed: ((x * 7 + y * 3) | 0) & 1023, moteT: 0 };
    fields.push(F);
    return F;
  }
  // 地面：三格——不會轉的圈與輻條、會轉的符文、會轉的外圈（虛線、刻度、朝內的釘）
  function bakeField(F) {
    var f = fx(), h = F.half, size = F.size, r = Math.round(F.r), c = takeCanvas(size * 3, size), g = ctx2(c), i, a, rs = sigilRings(r * 0.7), q = qual(), n;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = GOLD[3]; f.pring(g, h, h, r); g.fillStyle = GOLD[4]; f.pring(g, h, h, r - 2); f.pring(g, h, h, Math.round(r * 0.42));
    g.fillStyle = GOLD[2]; f.pring(g, h, h, Math.round(r * 0.7)); g.fillStyle = GOLD[4]; f.pring(g, h, h, Math.round(r * 0.7) - 2);
    n = q === 0 ? 8 : 16;
    for (i = 0; i < n; i++) {                            // 輻條：從內圈到中圈，一長一短
      a = i * TAU / n; g.fillStyle = (i & 1) ? GOLD[4] : GOLD[3];
      f.pline(g, h + Math.cos(a) * r * 0.44, h + Math.sin(a) * r * 0.44, h + Math.cos(a) * r * ((i & 1) ? 0.56 : 0.69), h + Math.sin(a) * r * ((i & 1) ? 0.56 : 0.69));
    }
    for (i = 0; i < 4; i++) { a = i * TAU / 4 + TAU / 8; g.fillStyle = GOLD[1]; f.pdisc(g, h + Math.cos(a) * r * 0.85, h + Math.sin(a) * r * 0.85, 2); g.fillStyle = GOLD[3]; f.pring(g, h + Math.cos(a) * r * 0.85, h + Math.sin(a) * r * 0.85, 5); }
    g.save(); g.beginPath(); g.rect(size, 0, size, size); g.clip();                                         // 第二格：會轉的符文（整個法陣畫一次，再把圈擦掉）
    if (f.sigil) f.sigil(g, size + h, h, r * 0.7, 0, GOLD[2], GOLD[4], F.seed, q === 0);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000000';
    for (i = 0; i < 4; i++) if (rs[i] > 0) f.pring(g, size + h, h, rs[i]);
    g.restore(); g.globalCompositeOperation = 'source-over';
    var ox = size * 2 + h;                                                                                  // 第三格：外圈
    g.fillStyle = GOLD[1]; dring(g, ox, h, r + 3, 4, 0);
    n = q === 0 ? 12 : 24;
    for (i = 0; i < n; i++) {
      a = i * TAU / n;
      if (i % 3 === 0) drawNail(g, ox + Math.cos(a) * (r - 14), h + Math.sin(a) * (r - 14), -Math.cos(a), -Math.sin(a), 9, false);      // 朝內的釘
      else { g.fillStyle = GOLD[3]; f.pline(g, ox + Math.cos(a) * (r - 6), h + Math.sin(a) * (r - 6), ox + Math.cos(a) * (r - 1), h + Math.sin(a) * (r - 1)); }
    }
    F.cv = c;
  }
  // 一根金釘插進地面：畫進這片神域自己的那一層（之後每一幀只貼一張圖）
  function stickNail(F, x, y) {
    if (!F.nv) { F.nv = takeCanvas(F.size, F.size + 16); var g0 = ctx2(F.nv); g0.setTransform(1, 0, 0, 1, 0, 0); g0.globalAlpha = 1; g0.globalCompositeOperation = 'source-over'; g0.clearRect(0, 0, F.nv.width, F.nv.height); }
    drawSpike(ctx2(F.nv), x - F.x + F.half, y - F.y + F.half + 16, 9, false, 1);
    if (F.stuck.length < 160) F.stuck.push([x, y]);
  }
  // 插在神域正中央的巨錘投影（從側面看的一把立著的錘：錘頭在上、柄插進地面）
  function godImg() {
    if (godCv) return godCv;
    var c = document.createElement('canvas'), g, i; c.width = 35; c.height = 58; g = ctx2(c);
    g.fillStyle = GOLD[4]; g.fillRect(16, 18, 3, 38); g.fillStyle = GOLD[2]; g.fillRect(17, 18, 1, 38);      // 柄
    g.fillStyle = INK; for (i = 0; i < 5; i++) g.fillRect(16, 24 + i * 7, 3, 2);
    g.fillStyle = GOLD[3]; g.fillRect(14, 54, 7, 2); g.fillRect(12, 56, 11, 2);                              // 插進地面的地方
    g.fillStyle = GOLD[3]; g.fillRect(1, 3, 33, 16);                                                         // 錘頭：金邊
    g.fillStyle = INK; g.fillRect(2, 4, 31, 14);
    for (i = 0; i < 31; i++) if (((i >> 1) & 1) === 0) { g.fillStyle = '#3a2c08'; g.fillRect(2 + i, 4 + ((i >> 2) & 1) * 7, 1, 7); }      // 黑金交織
    g.fillStyle = GOLD[1]; g.fillRect(2, 8, 31, 1); g.fillRect(2, 13, 31, 1);                                // 兩道發光的橫條
    g.fillStyle = GOLD[2]; g.fillRect(13, 3, 9, 16); g.fillStyle = GOLD[0]; g.fillRect(16, 6, 3, 10); g.fillStyle = '#ffffff'; g.fillRect(17, 9, 1, 4);      // 中間的金座和核
    g.fillStyle = GOLD[2]; g.fillRect(0, 6, 2, 10); g.fillRect(33, 6, 2, 10);                                // 兩端
    g.fillStyle = GOLD[1]; g.fillRect(16, 0, 3, 3); g.fillRect(17, -1, 1, 2);
    return (godCv = c);
  }
  // ['df', 主人, 階段（1 展開、2 結束並引爆、0 消失）, x, y, 半徑, 幾秒／打中幾人, 1 = 被動觸發的]
  function onField(e, t, ctx) {
    var x = e[3], y = e[4], r = e[5], F, i, a, f = fx(), mine = e[1] === ctx.me;
    if (e[2] === 1) {
      F = fieldOf(e[1]); if (F) { F.endT = t; F.how = 0; }
      addField(e[1], x, y, r, t, t + (e[6] || 8), e[7]);
      addBurst(x, y, r * 0.62, 14, 3.2, (x * 17 + y * 5) | 0, 0.22);
      flashes.push({ x: x, y: y, r: r * 0.75, t0: t, dur: 0.45 });
      if (!ctx.quiet && seen(x, y)) {
        for (i = 0; i < 3 && waves.length < 40; i++) waves.push({ x: x, y: y, r0: 6, r1: r + 6, age: -0.07 * i, dur: 0.4, c: i ? (i === 1 ? GOLD[2] : GOLD[4]) : GOLD[0] });
        sparks(x, y, 70, 380, 50); shards(x, y, 22, 180); f.dust(x, y + 2, 18, r);
        for (i = 0; i < 16; i++) { a = i * TAU / 16; pillar(x + Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97, rnd(26, 70), rnd(0.4, 0.8)); if (i & 1) arc(x, y - 6, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, 0.18, 5); }
        RS.mark('crack', { x: x, y: y, r: r * 0.4, n: 9, th: 3, m: 'gold', t: 8 }); f.shake(10, 0.5); f.hitstop(f.STOP.big);
        if (PA.Audio) { PA.Audio.play('slambig', x, y, undefined, mine ? 1 : 0.7); PA.Audio.play('toll', x, y, undefined, mine ? 0.9 : 0.6); }
      }
      if (mine) { var D = ctx.charOfId(e[1]).domain; ctx.HUD.toast('神域展開 ' + Math.round(e[6] || 0) + ' 秒：站在裡面' + (D ? '視為「' + D.stack + '」' + D.max + ' 層' : '') + '，敵人減速、金釘不斷落下', GOLD[1]); }
      return;
    }
    F = fieldOf(e[1]);
    if (e[2] === 2) {
      if (!ctx.quiet) impact(x, y + 3, r * 0.8, true, e[6]);                 // 和強化 C 最後那一擊同一個等級的大衝擊
      if (F && !ctx.quiet && seen(x, y)) {
        for (i = 0; i < F.stuck.length; i++) { var q = F.stuck[i]; pillar(q[0], q[1], rnd(24, 64), rnd(0.3, 0.6)); if (i < 50) sparks(q[0], q[1] - 3, 3, 170, 50); }      // 地上的每一根金釘都炸開
        for (i = 0; i < 2 && waves.length < 40; i++) waves.push({ x: x, y: y, r0: r * 0.3, r1: r * (1.05 + 0.3 * i), age: -0.06 * i, dur: 0.5, c: i ? GOLD[3] : '#ffffff' });
      }
      if (mine && !e[6]) ctx.HUD.toast('神域結束　沒有炸到任何人', '#aab4c4');
    }
    if (F && !ctx.quiet) { RS.add('ring', { x: x, y: y, r: r * 0.95, th: 9, m: 'gold', dim: 1, at: 0.3, t: 2.4 }); if (e[2] !== 2) RS.add('pool', { x: x, y: y, r: r * 0.7, m: 'gold', dim: 1.2, al: 0.7, at: 0.2, t: 1.2 }); }      // V0.31
    if (F) { F.endT = t; F.how = e[2]; F.pend.length = 0; }
  }
  // ['dn', 主人, 0, 神域的 x, y, 神域的半徑, 預警秒數, 每一根的半徑, [x, y, …]]
  function onFieldNails(e, t, ctx) {
    var F = fieldOf(e[1]), list = e[8] || [], warn = e[6] || 0.4, r = e[7] || 14, i;
    if (!F) F = addField(e[1], e[3], e[4], e[5], t, t + 8, 0);               // 沒看到展開（剛走進視野）：補一片，剩下的時間等快照的 gf 來對
    for (i = 0; i + 1 < list.length; i += 2) {
      if (warns.length < 48) warns.push({ x: list[i], y: list[i + 1], r: r, t0: t, dur: warn });
      if (F.pend.length < 64) F.pend.push({ x: list[i], y: list[i + 1], at: t + warn, st: 0 });
    }
  }
  function onLastStand(e, t, ctx) {                      // ['ls', 玩家, 生命鎖幾秒, 保存神域降到幾層]
    var p = ctx.entOf(e[1]), s = gv(ctx.V(e[1])), mine = e[1] === ctx.me, ch = ctx.charOfId(e[1]), L = ch.laststand, i, a, f = fx();
    s.lockEnd = t + (e[2] || 0);
    if (p && !ctx.quiet && seen(p.x, p.y)) {
      flashes.push({ x: p.x, y: p.y, r: 70, t0: t, dur: 0.6 });
      for (i = 0; i < 3 && waves.length < 40; i++) waves.push({ x: p.x, y: p.y, r0: 90 - 20 * i, r1: 6, age: -0.05 * i, dur: 0.35, c: i ? GOLD[2] : '#ffffff' });      // 往身上收攏的光
      sparks(p.x, p.y - 6, 60, 360, 70); motes(p.x, p.y, 20, 22);
      for (i = 0; i < 12; i++) { a = i * TAU / 12; pillar(p.x + Math.cos(a) * 20, p.y + 2 + Math.sin(a) * 14, rnd(40, 90), rnd(0.5, 0.9)); arc(p.x, p.y - 4, p.x + Math.cos(a) * 34, p.y - 4 + Math.sin(a) * 26, 0.2, 5); }
      f.number(p.x, p.y - 40, L ? L.name : '', '#ffffff', 1.8);
      RS.add('burst', { x: p.x, y: p.y, r: 60, n: 19, m: 'gold', dim: 1, at: 0.4, t: 2.6 }); RS.add('pool', { x: p.x, y: p.y, r: 30, m: 'gold', dim: 1.4, at: 0.45, t: 3 });
      f.shake(9, 0.5); f.hitstop(f.STOP.big); f.slowmo(0.4);
      if (PA.Audio) { PA.Audio.play('toll', p.x, p.y, undefined, 1); PA.Audio.play('charged', p.x, p.y, undefined, 1); }
    }
    if (mine) ctx.HUD.toast((L ? L.name : '') + '：' + Math.round(e[2]) + ' 秒內生命鎖在 1 點以上' + (ch.domain ? '　' + ch.domain.stack + '降回 ' + e[3] + ' 層' : ''), '#fff2a8');
    else if (ch.boss && !ctx.quiet) ctx.HUD.toast(ch.name + '還沒倒下！撐過神域的 ' + Math.round(e[2]) + ' 秒，再補一下', '#fff2a8');      // Boss 的最後一搏：全隊都看得到
  }
  // 每一幀：神域裡落下的金釘、飄起來的光點；和快照的清單對一下（中途走進視野的補上、該消失而沒收到事件的收掉）
  function updateFields(dt, t) {
    var gf = PA.Net && PA.Net.gf, i, j, F, w, k, p;
    if (gf) for (i = 0; i < gf.length; i++) {
      F = fieldOf(gf[i][0]);
      if (!F) F = addField(gf[i][0], gf[i][1], gf[i][2], gf[i][3], t - 1, t + gf[i][4], 0);
      F.until = t + gf[i][4]; F.seenT = t;
    }
    for (w = 0, i = 0; i < fields.length; i++) {
      F = fields[i];
      if (!F.endT && (t > F.until + 1.2 || (F.seenT && t - F.seenT > 1.2 && t - F.t0 > 1.5))) { F.endT = t; F.how = 0; F.pend.length = 0; }      // 沒收到結束的事件（離開視野）：自己收掉
      if (F.endT && t - F.endT > 0.55) { freeField(F); continue; }
      for (k = 0, j = 0; j < F.pend.length; j++) {
        p = F.pend[j];
        if (p.st === 0 && t >= p.at - 0.12) { p.st = 1; dropNail(p.x, p.y, p.at, false); }
        if (p.st === 1 && t >= p.at + 0.3) { stickNail(F, p.x, p.y); continue; }
        F.pend[k++] = p;
      }
      F.pend.length = k;
      if (!F.endT && t - F.moteT > 0.09 && seen(F.x, F.y)) {
        F.moteT = t;
        var a = rnd(0, TAU), d = Math.sqrt(Math.random()) * F.r;
        spawn(1, F.x + Math.cos(a) * d, F.y + Math.sin(a) * d, rnd(-4, 4), -rnd(16, 40), rnd(0.5, 1.1), GOLD[1 + ((Math.random() * 3) | 0)], 1);
        if (Math.random() < 0.12) { a = rnd(0, TAU); pillar(F.x + Math.cos(a) * F.r, F.y + Math.sin(a) * F.r, rnd(14, 34), rnd(0.3, 0.6)); }
        if (Math.random() < 0.06) { a = rnd(0, TAU); arc(F.x, F.y - 30, F.x + Math.cos(a) * rnd(20, 60), F.y + Math.sin(a) * rnd(14, 40), 0.1, 4); }
      }
      fields[w++] = F;
    }
    fields.length = w;
    for (w = 0, i = 0; i < warns.length; i++) if (t - warns[i].t0 < warns[i].dur + 0.08) warns[w++] = warns[i];
    warns.length = w;
  }
  // 地上的那一層（畫在預警和地裂的底下）：黑色的底、轉動的法陣、插在地上的金釘、每一根金釘的小預警
  function drawFields(g, cam, t) {
    var i, F, a, ko, x, y, h, sz, W2, k;
    for (i = 0; i < fields.length; i++) {
      F = fields[i];
      if (F.x + F.r + 8 < cam.x || F.y + F.r + 8 < cam.y || F.x - F.r - 8 > cam.x + View.w || F.y - F.r - 8 > cam.y + View.h) continue;
      if (!F.cv) bakeField(F);
      ko = clamp01((t - F.t0) / 0.3); ko = 1 - (1 - ko) * (1 - ko);
      a = F.endT ? clamp01(1 - (t - F.endT) / (F.how === 2 ? 0.5 : 0.3)) : 1;
      if (!F.endT && F.until - t < 1) a *= 0.7 + 0.3 * Math.abs(Math.sin(t * 12));      // 快結束了：一閃一閃
      x = Math.round(F.x); y = Math.round(F.y); h = F.half; sz = F.size;
      g.globalAlpha = 0.36 * a; g.fillStyle = '#060509'; g.beginPath(); g.arc(x + 0.5, y + 0.5, F.r * ko, 0, TAU); g.fill();      // 黑色的底
      g.globalAlpha = (0.07 + 0.03 * Math.sin(t * 2.4)) * a; g.fillStyle = GOLD[2]; g.beginPath(); g.arc(x + 0.5, y + 0.5, F.r * 0.42 * ko, 0, TAU); g.fill();
      g.save(); g.translate(x + 0.5, y + 0.5); if (ko < 1) g.scale(ko, ko);
      g.globalAlpha = 0.8 * a; g.drawImage(F.cv, 0, 0, sz, sz, -h - 0.5, -h - 0.5, sz, sz);
      g.rotate(t * 0.22); g.globalAlpha = (0.5 + 0.12 * Math.sin(t * 3)) * a; g.drawImage(F.cv, sz, 0, sz, sz, -h - 0.5, -h - 0.5, sz, sz);
      g.rotate(-t * 0.37); g.globalAlpha = 0.75 * a; g.drawImage(F.cv, sz * 2, 0, sz, sz, -h - 0.5, -h - 0.5, sz, sz);
      g.scale(0.42, 0.42); g.rotate(-t * 0.5); g.globalAlpha = 0.7 * a; g.drawImage(F.cv, sz, 0, sz, sz, -h - 0.5, -h - 0.5, sz, sz);      // 內圈：同一張符文縮小、反著轉
      g.restore();
      if (F.nv) { g.globalAlpha = a; g.drawImage(F.nv, 0, 0, sz, sz + 16, x - h, y - h - 16, sz, sz + 16); }
    }
    for (i = 0; i < warns.length; i++) {                  // 金釘的小預警：一圈線、裡面越脹越滿
      W2 = warns[i]; k = clamp01((t - W2.t0) / W2.dur);
      if (W2.x + 20 < cam.x || W2.y + 20 < cam.y || W2.x - 20 > cam.x + View.w || W2.y - 20 > cam.y + View.h) continue;
      g.globalAlpha = 0.16 + 0.3 * k; g.fillStyle = GOLD[2]; g.beginPath(); g.arc(Math.round(W2.x) + 0.5, Math.round(W2.y) + 0.5, Math.max(1, W2.r * k), 0, TAU); g.fill();
      g.globalAlpha = k > 0.7 && (Math.floor(t * 18) & 1) ? 1 : 0.8; ringAt(g, W2.x, W2.y, W2.r, k > 0.7 ? GOLD[0] : GOLD[2]);
    }
    g.globalAlpha = 1;
  }
  // 蓋在人身上的那一層：插在神域正中央的巨錘投影（展開時從天上砸下來，結束時拔起來）
  function drawFieldTops(g, cam, t) {
    var i, F, c = null, age, dy, a;
    for (i = 0; i < fields.length; i++) {
      F = fields[i];
      if (F.x + 20 < cam.x || F.y + 8 < cam.y || F.x - 20 > cam.x + View.w || F.y - 150 > cam.y + View.h) continue;
      c = c || godImg(); age = t - F.t0; dy = 0; a = 0.94;
      if (age < 0.16) dy = -Math.round((1 - age / 0.16) * 70);                                       // 砸下來
      if (F.endT) { var ek = clamp01((t - F.endT) / 0.45); dy = -Math.round(ek * ek * 90); a = 0.94 * (1 - ek); }      // 拔起來
      if (a <= 0) continue;
      g.globalAlpha = a; g.drawImage(c, Math.round(F.x) - 17, Math.round(F.y) - 55 + dy);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * (0.22 + 0.16 * Math.sin(t * 5)); g.drawImage(c, Math.round(F.x) - 17, Math.round(F.y) - 55 + dy);
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
  }

  /*
   * 這個角色的特效出錯不能拖垮整個畫面（game.js 的畫面迴圈丟一次例外，那一幀後面的東西就都不畫了）：
   * 每個進入點包一層——出錯只在主控台記一次（前端煙霧測試會把它當成失敗）、回傳預設值；會畫圖的那幾個另外把畫布的狀態存起來、最後還回去。
   */
  var warned = {};
  function guard(name, fn, draws, fallback) {
    return function (g) {
      if (draws) g.save();
      try { return fn.apply(this, arguments); }
      catch (e) { if (!warned[name]) { warned[name] = true; if (window.console && console.error) console.error('[PA.Gilded.' + name + ']', e); } return fallback; }
      finally { if (draws) g.restore(); }
    };
  }
  PA.Gilded = {
    GOLD: GOLD, kinds: KINDS, reset: reset, update: guard('update', update), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true),
    pose: guard('pose', pose, false, 0), under: guard('under', under, true), over: guard('over', over, true), ambient: guard('ambient', ambient), drawNailed: guard('drawNailed', drawNailed, true),
    swing: guard('swing', swing), smash: guard('smash', smash), impact: guard('impact', impact),
    onTelegraph: guard('onTelegraph', onTelegraph), onRift: guard('onRift', onRift), onChase: guard('onChase', onChase), onNailed: guard('onNailed', onNailed), onDomain: guard('onDomain', onDomain), onOath: guard('onOath', onOath),
    onSkill: guard('onSkill', onSkill, false, true), onHit: guard('onHit', onHit, false, false),
    // V0.10.1
    drawMarked: guard('drawMarked', drawMarked, true), onRelic: guard('onRelic', onRelic), onMark: guard('onMark', onMark), onMarkBurst: guard('onMarkBurst', onMarkBurst), onSlow: guard('onSlow', onSlow),
    onVow: guard('onVow', onVow), onField: guard('onField', onField), onFieldNails: guard('onFieldNails', onFieldNails), onLastStand: guard('onLastStand', onLastStand),
    slowed: function (v, t) { return !!(v && v.g && v.g.slowT > t); },
    debug: { headImg: headImg, godImg: godImg, markImg: markImg, vowImg: vowImg, shackleImg: shackleImg },      // 看圖用（測試、調整外觀）
    counts: function () { return { parts: parts.length, tgs: tgs.length, hails: hails.length, nails: fallen.length, rifts: rifts.length, chases: chases.length, waves: waves.length, sweeps: sweeps.length, sigs: sigs.length, pool: pool.length, fields: fields.length, warns: warns.length }; }
  };
})();
