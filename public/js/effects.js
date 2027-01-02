/*
 * PIXEL ARENA - 特效：血液粒子與血跡、彈道、火花、塵土、爆炸、煙霧、殘影、震動、傷害數字
 * 這裡只管「看起來怎樣」，所有判定都在伺服器。
 *
 * V0.2 的效能做法（16 人混戰也不掉幀）：
 *   - 粒子、血跡、子彈都有上限（依特效品質），物件重複使用，不在每幀配置或 splice
 *   - 鏡頭外的特效直接省略粒子（只留一小塊血跡），遠處看不到的東西不花時間
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG;
  var S = function () { return PA.Settings.data; };

  var DECAL_MAX = [150, 400, 900], PART_MAX = [250, 600, 1200], QMULT = [0.5, 1, 1.4];
  var BULLET_MAX = 400, NUMBER_MAX = 80, GHOST_MAX = 48;

  var parts = [], pN = 0, pOver = 0;          // 粒子池：前 pN 個是活的
  var decs = [], dN = 0, dOver = 0;           // 地面痕跡池：前 dN 個是活的（維持先後順序）
  var bullets = [], bN = 0;                   // 視覺子彈池
  var trails = [], rings = [], arcs = [], numbers = [], flashes = [], blasts = [], ghosts = [];
  var shakeT = 0, shakeDur = 0, shakeMag = 0, shakeX = 0, shakeY = 0, shakeA = 0, shakeP = 0;
  var slowT = 0;          // 慢動作剩餘秒數
  var stopT = 0;          // 命中停頓剩餘秒數（特效時間暫停）
  // 停頓的額度（V0.30）：每次停頓從這裡扣，照真實時間慢慢補回來。連打、好幾個人同時打中自己時，加起來最多佔三成的時間，不會一直卡住
  var STOP_MAX = 0.24, BANK_MAX = 0.26, BANK_FILL = 0.3, stopBank = BANK_MAX;
  var shafts = [];                    // 長桿刺出去、掃過去的那一片（V0.44）
  var stabs = [], contacts = [];      // 命中的那一瞬間：停頓中唯一會動的亮光（照真實時間走）
  var RS = PA.Residue;    // 停留與殘留（public/js/residue.js，V0.30）
  var zoomT = 0;          // 鏡頭衝擊（靠 CSS 放大）
  var vx0 = -1e9, vy0 = -1e9, vx1 = 1e9, vy1 = 1e9;     // 目前鏡頭範圍（加一點邊界），範圍外的粒子不產生
  var smokeCv = null, smokeG = null, fogCv = null, fogG = null;
  var implosions = [], voids = [];            // 坍縮：正在往內塌的圈、結算那一下的黑洞
  var VOID = ['#07060b', '#14121c', '#2a1a26', '#5a0c18', '#8c1220', '#e5484d'];
  // 目前畫面看得到多大的世界範圍（像素）。平常就是 CFG.VIEW_W × VIEW_H；
  // 全員——處刑！蓄力、瞄準眉心開啟時 game.js 會把它放大（視野擴大），畫面、特效、觸控都讀這裡。
  var View = PA.View = { w: CFG.VIEW_W, h: CFG.VIEW_H, z: 1, res: 1 };      // res = 畫布的一個世界像素用幾個像素畫（平常 1；場上有站立圖的角色時 2 ~ 4，見 game.js 的 updateZoom）
  var CRIMSON = ['#ffd0d6', '#ff6b7a', '#e5484d', '#c8102e', '#8c1220', '#5a0c18'];      // 吸血鬼：血紅色，由亮到暗
  var ICE = ['#ffffff', '#dff4ff', '#9fd8ff', '#5fb0e8', '#3a78b8', '#24486e'];              // 溫迪戈：冰藍色，由亮到暗
  var FIRE = ['#ffffff', '#fff6d0', '#ffe9a0', '#ffc94a', '#ff9a2e', '#f0621e', '#c9341a', '#6b2b1f', '#3a2a2a'];
  // 巫妖（V0.8）：青綠色的靈火、深紫的奧術（陰影放的那一份用這一組），都是由亮到暗
  var SOUL = ['#f2fff9', '#b8ffe6', '#5dffc4', '#1fd69a', '#0f9a78', '#0a5a52', '#0b2f33'];
  var ARCANE = ['#f0e6ff', '#c9a8ff', '#b48cff', '#7a4fd0', '#4a2c8a', '#2a1850', '#140b26'];
  var sigils = [], hands = [];                // 一次性的法陣（地上轉一下就淡掉）、安息之臂的手
  var globs = [], curtains = [];              // V0.8.1（吸血鬼）：飛行中的血團（血液擴散）、開幕的布幕
  var dimCv = null, dimG = null;
  var boltEnd = [];                          // 食腐者之王的法術：畫面上先消失、還在等伺服器命中事件的那幾顆 [id, 武器索引]
  var zaps = [];                             // 一閃一閃的雷絲（FX.zap）
  // 沿著弧線流進身體裡的一串血珠（FX.bloodFlow：V0.9.4 血宴君王的抽血、收割血跡、御膳吸血）。原本是 V0.9.1 食腐者之王的血肉回收加的，
  // 食腐者之王重畫之後（V0.9.5）不用了，但血宴君王還在用，所以這一份留著；FLOW = 它的三個顏色（亮 → 暗）
  var flows = [], FLOW = ['#ffc0c8', '#c8102e', '#7a0a1c'];
  // V0.9.4（血宴君王）：金色（由亮到暗）；長鞭（whips）、血之冊封的處決演出（pins）
  var GOLD = ['#fff6d0', '#ffe9a0', '#f2c037', '#d9a441', '#a97f1c', '#5c4410'];
  var whips = [], pins = [];
  // 符文：3×3 的小筆劃（[dx, dy, dx, dy, …]），法陣的字、咒言、咒印都用這一組
  var GLYPHS = [
    [0, -1, 0, 0, 0, 1, 1, -1], [-1, -1, 0, 0, 1, 1, 1, -1], [-1, 0, 0, 0, 1, 0, 0, 1], [0, -1, -1, 0, 1, 0, 0, 1],
    [-1, -1, -1, 0, -1, 1, 0, 0, 1, 1], [0, -1, 1, 0, 0, 1, -1, 1], [-1, 1, 0, 0, 1, -1, 1, 1], [-1, -1, 0, -1, 1, -1, 0, 0, 0, 1],
    [-1, -1, 1, -1, 0, 0, -1, 1, 1, 1], [0, -1, -1, 0, 0, 1, 1, 1]
  ];
  function glyph(g, x, y, i) {
    var p = GLYPHS[((i % GLYPHS.length) + GLYPHS.length) % GLYPHS.length], k;
    x = Math.round(x); y = Math.round(y);
    for (k = 0; k < p.length; k += 2) g.fillRect(x + p[k], y + p[k + 1], 1, 1);
  }
  /*
   * 法陣：外圈（大的兩道）、內圈、兩圈之間一圈符文（跟外圈反方向轉）、內圈裡一個六芒星、中心一個小圈。
   * rot 轉到哪（弧度）、col 主色、col2 副色、seed 符文從哪一個開始、lite = true 不畫六芒星（小的或要省的時候）
   */
  function sigil(g, x, y, r, rot, col, col2, seed, lite) {
    var i, a, n, k, big = r >= 13, r2 = r * (big ? 0.7 : 0.62), rm;
    if (r < 2) { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), 1, 1); return; }
    g.fillStyle = col; pring(g, x, y, r);
    g.fillStyle = col2; if (big) pring(g, x, y, r - 2); pring(g, x, y, r2);
    if (big) {
      n = Math.max(5, Math.round(r * 0.4)); rm = (r - 2 + r2) / 2;
      g.fillStyle = col;
      for (i = 0; i < n; i++) { a = -rot * 0.6 + i * 6.2832 / n; glyph(g, x + Math.cos(a) * rm, y + Math.sin(a) * rm, i * 3 + (seed || 0)); }
    }
    if (!lite && r >= 7) {
      g.fillStyle = col;
      for (k = 0; k < 2; k++) for (i = 0; i < 3; i++) {
        a = rot + k * 1.0472 + i * 2.0944;
        pline(g, x + Math.cos(a) * r2, y + Math.sin(a) * r2, x + Math.cos(a + 2.0944) * r2, y + Math.sin(a + 2.0944) * r2);
      }
    }
    g.fillStyle = col2; pring(g, x, y, Math.max(1, r * 0.2));
  }

  // 一道雷：從 (x0, y0) 到 (x1, y1) 折成好幾段，每一幀重新折一次（一閃一閃）。jag 折出去多遠；core = true 中間幾段白色；thick = true 粗一點
  var zp = [];
  function zapDraw(g, x0, y0, x1, y1, jag, core, thick) {
    var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) || 1, n = Math.max(2, Math.min(28, Math.round(L / 5))), nx = -dy / L, ny = dx / L, i, t, off, col = g.fillStyle;
    zp.length = 0; zp.push(x0, y0);
    for (i = 1; i < n; i++) { t = i / n; off = (Math.random() * 2 - 1) * jag * (0.35 + 0.65 * Math.sin(t * Math.PI)); zp.push(x0 + dx * t + nx * off, y0 + dy * t + ny * off); }
    zp.push(x1, y1);
    if (thick) for (i = 2; i < zp.length; i += 2) pline(g, zp[i - 2] + 1, zp[i - 1], zp[i] + 1, zp[i + 1]);
    for (i = 2; i < zp.length; i += 2) pline(g, zp[i - 2], zp[i - 1], zp[i], zp[i + 1]);
    if (core) { g.fillStyle = '#ffffff'; for (i = 4; i < zp.length - 2; i += 4) pline(g, zp[i - 2], zp[i - 1], zp[i], zp[i + 1]); g.fillStyle = col; }
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function q() { var v = S().quality; return v === 0 || v === 1 ? v : 2; }
  function seen(x, y) { return x >= vx0 && x <= vx1 && y >= vy0 && y <= vy1; }
  function bloodCol() { return PA.PAL.blood[Math.random() * 4 | 0]; }

  /*
   * 圈、線、圓盤一個像素一個像素算，但是同一排（或同一直行）相連的併成一塊再畫（V0.75）：畫出來一模一樣，指令少一半以上。
   * 整個在遊戲畫面外的直接不畫；g.world = 遊戲的那張畫布、而且現在的座標就是世界座標（sprites.js 的 smart 記的；移動、旋轉過或畫在別的畫布上的不能照鏡頭的範圍省）
   */
  function off(g, x0, y0, x1, y1) { return g.world && (x1 < cx0 || x0 > cx1 || y1 < cy0 || y0 > cy1); }
  var cx0 = -1e9, cy0 = -1e9, cx1 = 1e9, cy1 = 1e9;      // 這一幀鏡頭看得到的範圍（drawGround 設）
  // 低解析度畫布上的整數像素線，避免抗鋸齒把像素糊掉
  function pline(g, x0, y0, x1, y1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy, n = 0, ax = x0, ay = y0, px, py, wide = dx >= dy;      // ax, ay = 這一段從哪裡開始
    if (off(g, x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, x0 < x1 ? x1 : x0, y0 < y1 ? y1 : y0)) return;
    while (n++ < 2000) {
      px = x0; py = y0;
      if (x0 !== x1 || y0 !== y1) {
        var e2 = err * 2;
        if (e2 > -dy) { err -= dy; x0 += sx; }
        if (e2 < dx) { err += dx; y0 += sy; }
        if (n < 2000 && (wide ? y0 === ay : x0 === ax)) continue;
      }
      if (wide) g.fillRect(px < ax ? px : ax, ay, Math.abs(px - ax) + 1, 1); else g.fillRect(ax, py < ay ? py : ay, 1, Math.abs(py - ay) + 1);
      if (px === x1 && py === y1) break;
      ax = x0; ay = y0;
    }
  }
  function pring(g, cx, cy, r) {
    cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r);
    if (r <= 0) { g.fillRect(cx, cy, 1, 1); return; }
    if (off(g, cx - r, cy - r, cx + r, cy + r)) return;
    var l = ringOf[r] || (ringOf[r] = ringRuns(r)), i, n = l.length;
    for (i = 0; i < n; i += 4) g.fillRect(cx + l[i], cy + l[i + 1], l[i + 2], l[i + 3]);
  }
  // 半徑 r 的圈分成幾塊：[x, y, 寬, 高…]。有幾個點本來就會畫兩次（半透明的時候比較深），照樣多畫一次
  var ringOf = {};
  function ringRuns(r) {
    var cnt = {}, out = [], x = r, y = 0, e = 1 - r, S = 4096, k, i, j, n, used = {};
    function dot(a, b) { var q = (b + 2048) * S + a + 2048; cnt[q] = (cnt[q] || 0) + 1; }
    while (x >= y) { dot(x, y); dot(-x, y); dot(x, -y); dot(-x, -y); dot(y, x); dot(-y, x); dot(y, -x); dot(-y, -x); y++; if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; } }
    var keys = Object.keys(cnt).map(Number).sort(function (a, b) { return a - b; });
    function run(step) {
      for (i = 0; i < keys.length; i++) {
        k = keys[i]; if (used[k] || used[k - step] === undefined && cnt[k - step] && !used[k - step]) continue;
        n = 1; while (cnt[k + n * step] && !used[k + n * step]) n++;
        if (n < 2 && step === 1) continue;
        for (j = 0; j < n; j++) used[k + j * step] = 1;
        out.push(k % S - 2048, Math.floor(k / S) - 2048, step === 1 ? n : 1, step === 1 ? 1 : n);
      }
    }
    run(1); run(S);
    keys.forEach(function (q) { for (j = 1; j < cnt[q]; j++) out.push(q % S - 2048, Math.floor(q / S) - 2048, 1, 1); });
    return out;
  }
  // 實心像素圓（一列一列畫，邊緣不會糊）
  function pdisc(g, cx, cy, r) {
    cx = Math.round(cx); cy = Math.round(cy); r = Math.round(r);
    if (r <= 0) { g.fillRect(cx, cy, 1, 1); return; }
    if (off(g, cx - r, cy - r, cx + r, cy + r)) return;
    for (var dy = -r, w = 0, y0 = -r, v; dy <= r + 1; dy++) {      // 一樣寬的幾列併成一塊
      v = dy > r ? -1 : Math.sqrt(r * r - dy * dy) | 0;
      if (v !== w) { if (dy > y0) g.fillRect(cx - w, cy + y0, w * 2 + 1, dy - y0); w = v; y0 = dy; }
    }
  }

  // 從池子拿一顆粒子。滿了就輪流覆蓋舊的，不再配置新物件。
  function spawn(t, x, y, vx, vy, life, drag, c, big) {
    var cap = PART_MAX[q()], p;
    if (pN >= cap) { if (pOver >= cap) pOver = 0; p = parts[pOver++]; }
    else { p = parts[pN] || (parts[pN] = {}); pN++; }
    p.t = t; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.drag = drag; p.c = c; p.big = !!big;
    return p;
  }

  // kind: 0 血跡（size 0~6 對應 Sprites.splats 的形狀）、1 地面裂痕、2 爆炸焦痕
  function decal(kind, x, y, size, variant, life) {
    var cap = DECAL_MAX[q()], d;
    if (dN >= cap) { if (dOver >= cap) dOver = 0; d = decs[dOver++]; }
    else { d = decs[dN] || (decs[dN] = {}); dN++; }
    d.fade = 1.5; d.k = kind; d.x = Math.round(x); d.y = Math.round(y); d.s = size; d.v = variant; d.born = FX.time; d.life = life;
    return d;
  }
  // 離牆和家具 r 像素以上、最近的一塊空地；附近沒有就回傳 null
  function onFloor(x, y, r) {
    var M = PA.MAP, d, a, nx, ny;
    if (!M.circleBlocked(x, y, r)) return [x, y];
    for (d = 3; d <= 18; d += 3) for (a = 0; a < 6.28; a += 0.785) { nx = x + Math.cos(a) * d; ny = y + Math.sin(a) * d; if (!M.circleBlocked(nx, ny, r)) return [nx, ny]; }
    return null;
  }
  function addDecal(x, y, size, variant) {
    if (!S().blood) return;
    if (PA.MAP && PA.MAP.theme === 'pass') { var fl = onFloor(x, y, 6 + size); if (!fl) return; x = fl[0]; y = fl[1]; }      // 關隘（V0.13）：屋裡的牆是切開的，血要留在地板上
    decal(0, x, y, size, variant === undefined ? (Math.random() * 4 | 0) : variant, S().stainTime * rnd(0.8, 1.1));
  }
  // 轉彎中的子彈（V0.67）走一步：二次曲線，終點是那個人現在的盾面
  function bendStep(b, dt, players) {
    var B = b.bend, i, p = null, k, j, d, sx, sy, cx, cy, nx, ny; B.t += dt;
    for (i = 0; players && i < players.length; i++) if (players[i].id === B.q) p = players[i];
    if (p) { B.sx = p.x + Math.cos(p.aim) * 11; B.sy = p.y + Math.sin(p.aim) * 11; } else if (B.sx === undefined) { B.sx = B.x0 + B.ux * 30; B.sy = B.y0 + B.uy * 30; }
    sx = B.sx; sy = B.sy; d = Math.max(10, Math.sqrt((sx - B.x0) * (sx - B.x0) + (sy - B.y0) * (sy - B.y0)) * 0.55); cx = B.x0 + B.ux * d; cy = B.y0 + B.uy * d;
    k = Math.min(1, B.t / B.dur); j = 1 - k; nx = j * j * B.x0 + 2 * j * k * cx + k * k * sx; ny = j * j * B.y0 + 2 * j * k * cy + k * k * sy;
    if (Math.abs(nx - b.x) + Math.abs(ny - b.y) > 0.3) { b.ang = Math.atan2(ny - b.y, nx - b.x); b.ux = Math.cos(b.ang); b.uy = Math.sin(b.ang); }
    b.x = nx; b.y = ny;
    if (Math.random() < 0.7 && seen(nx, ny)) spawn('spark', nx, ny, rnd(-8, 8), rnd(-8, 8), rnd(0.08, 0.2), 4, Math.random() < 0.5 ? '#c9d0dc' : '#ffffff', false);
  }
  function trail(x0, y0, x1, y1) {
    if (trails.length < 40) trails.push({ x0: x0, y0: y0, x1: x1, y1: y1, age: 0, dur: 0.12 });
    streak(x0, y0, x1, y1, RS.cur ? null : 'dust', 0.1);
  }
  // 彈道的殘留：沿路一段一段的（V0.30），最多 14 段
  function streak(x0, y0, x1, y1, m, at) {
    var L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0), n = Math.max(1, Math.min(14, Math.round(L / 26))), i;
    for (i = 0; i < n; i++) RS.add('thrust', { x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n, r: Math.min(24, L / n), a: a, th: 2.5, m: m, at: at, t: 0.4 });
  }
  var ARC_BURST = 0.62, BLAST_MAT = ['ember', 'dust', 'mist', 'rune', 'arcane'];
  // 把陣列裡 age >= dur 的項目原地拿掉（不產生新陣列）
  function expire(arr, dt) {
    var w = 0, i, o;
    for (i = 0; i < arr.length; i++) { o = arr[i]; o.age += dt; if (o.age < o.dur) arr[w++] = o; }
    arr.length = w;
  }

  function drawShaft(g, s) {
    var c = s.f(); if (!c) return;
    var k = Math.min(1, s.age / s.dur * 1.5), a0 = s.a - s.side * s.half, a = s.half ? a0 + s.side * s.half * 2 * k : s.a, r = s.half ? s.r : Math.max(8, s.r * k), ca = Math.cos(a), sa = Math.sin(a), h = s.hw, fade = 1 - s.age / s.dur * 0.6, i, j;
    function bar(w) { g.beginPath(); g.moveTo(c.x - sa * w, c.y + ca * w); g.lineTo(c.x + ca * r - sa * w, c.y + sa * r + ca * w); g.lineTo(c.x + ca * r + sa * w, c.y + sa * r - ca * w); g.lineTo(c.x + sa * w, c.y - ca * w); g.closePath(); g.fill(); }
    if (s.half && k > 0.05) {                              // 掃過去的那一片：戟桿後面拖著的寒氣
      g.globalAlpha = 0.24 * fade; g.fillStyle = s.c; g.beginPath(); g.moveTo(c.x, c.y); g.arc(c.x, c.y, r, a0, a, s.side < 0); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(a0) * r, c.y + Math.sin(a0) * r); i = Math.sin(a0) * h * s.side; j = -Math.cos(a0) * h * s.side; g.lineTo(c.x + Math.cos(a0) * r + i, c.y + Math.sin(a0) * r + j); g.lineTo(c.x + i, c.y + j); g.closePath(); g.fill();
    }
    g.globalAlpha = 0.34 * fade; g.fillStyle = s.c; bar(h);
    g.globalAlpha = 0.34 * fade; bar(h * 0.45);
    g.fillStyle = '#dff4ff'; g.globalAlpha = 0.9 * fade; for (i = -1; i <= 1; i += 2) pline(g, c.x + ca * 8 - sa * h * i, c.y + sa * 8 + ca * h * i, c.x + ca * r - sa * h * i, c.y + sa * r + ca * h * i);
    g.fillStyle = '#ffffff'; pline(g, c.x + ca * 9, c.y + sa * 9, c.x + ca * r, c.y + sa * r);
    g.globalAlpha = 1;
  }

  var FX = PA.FX = {
    time: 0,
    pline: pline, pring: pring, pdisc: pdisc,

    reset: function () {
      pN = dN = bN = 0; pOver = dOver = 0;
      trails.length = rings.length = arcs.length = numbers.length = flashes.length = blasts.length = ghosts.length = 0;
      implosions.length = voids.length = 0; sigils.length = hands.length = 0; globs.length = curtains.length = 0; zaps.length = 0;
      whips.length = pins.length = 0; flows.length = 0;
      if (PA.Requiem) PA.Requiem.reset();
      RS.reset(); stabs.length = shafts.length = contacts.length = 0; stopBank = BANK_MAX;
      shakeT = shakeMag = 0; shakeX = shakeY = 0; slowT = stopT = zoomT = 0;
    },

    // 每幀由 game.js 告知鏡頭位置：鏡頭外的地方不產生粒子
    view: function (cam) {
      vx0 = cam.x - 48; vy0 = cam.y - 48; vx1 = cam.x + View.w + 48; vy1 = cam.y + View.h + 48;
    },
    seen: seen,

    // ---------------------------------------------------------------- 血
    // dir: 攻擊行進方向；power: 0.3（擦傷）~ 3（重擊），由傷害換算，傷害越高噴得越多越遠
    blood: function (x, y, dir, power, melee) {
      if (!S().blood || FX.dry) return;                    // FX.dry（V0.64）：被打的是車，不會噴血（game.js 在處理那一下的時候設的）
      if (!seen(x, y)) { addDecal(x + Math.cos(dir) * 3, y + Math.sin(dir) * 3, power > 1.6 ? 3 : (power > 0.8 ? 2 : 1)); return; }
      var n = Math.round((melee ? 9 : 5) * power * S().bloodAmount * QMULT[q()]);
      n = Math.max(1, Math.min(90, n));
      for (var i = 0; i < n; i++) {
        var back = !melee && Math.random() < 0.25;                 // 少量往回噴
        var a = (back ? dir + Math.PI : dir) + rnd(-1, 1) * (melee ? 0.9 : 0.45);
        var sp = rnd(25, 110) * (0.6 + power * 0.35) * (back ? 0.5 : 1);
        spawn('blood', x + rnd(-2, 2), y + rnd(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.18, 0.5), 5, bloodCol(), Math.random() < 0.25 * power);
      }
      addDecal(x + Math.cos(dir) * 3, y + Math.sin(dir) * 3, power > 1.6 ? 3 : (power > 0.8 ? 2 : 1));
    },
    // 死亡：一灘血加上向四周噴濺。heavy（爆炸、重擊致死）時更多、更遠。
    bloodPool: function (x, y, heavy) {
      if (!S().blood || FX.dry) return;
      addDecal(x - 5, y - 3, 6); addDecal(x - 3 + rnd(-2, 2), y - 2 + rnd(-2, 2), 3);
      if (heavy) { addDecal(x + rnd(-9, 9), y + rnd(-7, 7), 3); addDecal(x + rnd(-11, 11), y + rnd(-9, 9), 2); }
      if (!seen(x, y)) return;
      var n = Math.round((heavy ? 40 : 22) * S().bloodAmount * QMULT[q()]);
      for (var i = 0; i < n; i++) {
        var a = rnd(0, Math.PI * 2), sp = rnd(20, heavy ? 190 : 120);
        spawn('blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.6), 5, bloodCol(), Math.random() < 0.35);
      }
    },
    drip: function (x, y) { if (S().blood && !FX.dry) addDecal(x + rnd(-2, 2), y + rnd(-2, 2), Math.random() < 0.5 ? 4 : 5); },

    // ---------------------------------------------------------------- 火花、塵土、彈殼
    sparks: function (x, y, dir, n, col) {
      if (!seen(x, y)) return;
      n = Math.round(n * QMULT[q()]);
      for (var i = 0; i < n; i++) {
        var a = dir + rnd(-1.1, 1.1), sp = rnd(40, 160);
        spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.08, 0.25), 6, col || (Math.random() < 0.5 ? '#ffe9a0' : '#f2c037'));
      }
    },
    dust: function (x, y, n, spread) {
      if (!seen(x, y)) return;
      n = Math.round(n * QMULT[q()]);
      for (var i = 0; i < n; i++) {
        var a = rnd(0, Math.PI * 2), sp = rnd(8, spread || 40);
        spawn('dust', x + rnd(-2, 2), y + rnd(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.25, 0.6), 4, Math.random() < 0.5 ? '#8a8d98' : '#6b6e7a', Math.random() < 0.5);
      }
    },
    casing: function (x, y, ang) {
      if (q() === 0 || !seen(x, y)) return;
      var a = ang + Math.PI / 2 + rnd(-0.4, 0.4), sp = rnd(30, 60);
      spawn('casing', x, y, Math.cos(a) * sp, Math.sin(a) * sp, 1.6, 7, '#d9a441');
    },
    gather: function (x, y) {   // 蓄力時往身上聚集的光點
      if (!seen(x, y)) return;
      var a = rnd(0, Math.PI * 2), d = rnd(12, 18);
      spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d * 3.2, -Math.sin(a) * d * 3.2, 0.28, 0, Math.random() < 0.5 ? '#ffb347' : '#fff1c0');
    },
    beam: function (x, y) {     // 重生光柱
      if (!seen(x, y)) return;
      for (var i = 0; i < 14; i++) spawn('spark', x + rnd(-5, 5), y - rnd(0, 26), 0, rnd(30, 70), rnd(0.2, 0.45), 0, Math.random() < 0.5 ? '#9fe8ff' : '#e8fbff');
    },
    sparkle: function (x, y, col) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 10; i++) { var a = rnd(0, 6.28), sp = rnd(15, 50); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 15, rnd(0.25, 0.5), 3, col || '#8fffb0'); }
    },
    // 重擊砸在地上的裂痕（V0.30 起畫在 residue.js）：剛裂開時縫裡透著材質的光，一秒多冷卻成暗色。m 材質、r 多大（都可以不給）
    crack: function (x, y, m, r) { RS.mark('crack', { x: x, y: y, r: r || 12, th: 2, m: m || (RS.cur ? null : 'stone'), t: 7 }); },

    // ---------------------------------------------------------------- V0.2：重擊、暴擊、爆炸、閃光、煙霧、殘影
    // 重擊（重武器、連段收尾、技能終結）：白色衝擊環 + 火花 + 揚塵
    impact: function (x, y, dir, power) {
      if (!seen(x, y)) return;
      FX.ring(x, y, 2, 10 + power * 8, 0.16 + power * 0.04, '#ffffff');
      FX.sparks(x, y, dir, 4 + power * 5, '#fff1c0');
      FX.dust(x, y, 3 + power * 4, 30 + power * 20);
    },
    // 暴擊：放射狀的亮黃星芒
    crit: function (x, y) {
      if (!seen(x, y)) return;
      var n = q() === 0 ? 6 : 10;
      for (var i = 0; i < n; i++) { var a = i * Math.PI * 2 / n, sp = rnd(70, 120); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.16, 5, i & 1 ? '#fff27a' : '#ff7ae0', true); }
      FX.ring(x, y, 1, 9, 0.12, '#fff27a');
    },
    // 護甲吸收：藍色碎片
    armor: function (x, y, dir) { FX.sparks(x, y, dir + Math.PI, 5, '#7fc8ff'); },
    // 破片手榴彈爆炸。radius 是伺服器設定的傷害半徑，只用來決定畫多大。
    explosion: function (x, y, radius) {
      RS.mark('scorch', { x: x, y: y, r: Math.max(9, Math.round((radius || 60) * 0.34)), m: 'stone', t: 8 });
      RS.mark('crack', { x: x, y: y, r: Math.max(12, Math.round((radius || 60) * 0.4)), th: 2, m: 'stone', t: 7 });
      RS.add('pool', { x: x, y: y - 3, r: (radius || 60) * 0.42, m: 'dust', at: 0.24, t: 1.1 });
      if (!seen(x, y)) return;
      var r = radius || 60, i, a, sp, n;
      blasts.push({ x: x, y: y, r: r * 0.34, age: 0, dur: 0.22, k: 0 });
      FX.ring(x, y, 4, r, 0.28, '#fff1c0'); FX.ring(x, y, 2, r * 0.7, 0.22, '#f08a3c'); FX.ring(x, y, 6, r * 0.45, 0.34, '#e5484d');
      n = Math.round(26 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.28); sp = rnd(90, 300); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.4), 5, Math.random() < 0.5 ? '#ffe9a0' : '#f08a3c', Math.random() < 0.4); }
      n = Math.round(22 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.28); sp = rnd(15, 90); spawn('dust', x + rnd(-6, 6), y + rnd(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp - 12, rnd(0.5, 1.2), 3, Math.random() < 0.5 ? '#4b4d5b' : '#6b6e7a', true); }
    },
    // 閃光彈：很亮的一下加上快速擴散的白環
    flashbang: function (x, y, radius) {
      RS.add('burst', { x: x, y: y, r: 30, n: 13, m: 'white', at: 0.2, t: 0.9 }); RS.mark('scorch', { x: x, y: y, r: 8, m: 'stone', t: 5 });      // V0.31
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: 16, age: 0, dur: 0.16, k: 1 });
      FX.ring(x, y, 4, Math.min(radius || 120, 120), 0.3, '#ffffff'); FX.ring(x, y, 2, 40, 0.2, '#cfe9ff');
      for (var i = 0; i < 12; i++) { var a = rnd(0, 6.28), sp = rnd(60, 200); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.1, 0.3), 5, '#ffffff'); }
    },
    // 煙霧彈落地：噴出第一口煙（之後的煙霧區由 drawSmoke 依伺服器資料畫）
    smokePop: function (x, y) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 14; i++) { var a = rnd(0, 6.28), sp = rnd(20, 70); spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.5, 1), 3, Math.random() < 0.5 ? '#b4b7c0' : '#8a8d98', true); }
    },
    // 超速衝刺的殘影。sheet 是角色圖集，sx/sy 是這一格在圖集裡的位置。
    // n / ax / ay：格子邊長、玩家的位置在格子裡的哪一點（高個子角色是 48 格，位置照圖集給的 ax / ay；不給 = 16 格、位置在正中間）；dur：留多久
    ghost: function (sheet, sx, sy, x, y, n, ax, ay, dur) {
      if (!seen(x, y)) return;
      var gh;
      if (ghosts.length >= GHOST_MAX) { gh = ghosts[0]; for (var i = 1; i < ghosts.length; i++) ghosts[i - 1] = ghosts[i]; ghosts[ghosts.length - 1] = gh; }
      else { gh = {}; ghosts.push(gh); }
      gh.img = sheet; gh.sx = sx; gh.sy = sy; gh.x = Math.round(x); gh.y = Math.round(y); gh.age = 0; gh.dur = dur || 0.22;
      gh.n = n || 16; gh.ax = ax === undefined ? gh.n >> 1 : ax; gh.ay = ay === undefined ? gh.n >> 1 : ay;
    },
    // 衝刺時腳下往後噴的塵土與光點
    dashTrail: function (x, y, dir) {
      if (!seen(x, y)) return;
      var a = dir + Math.PI + rnd(-0.5, 0.5), sp = rnd(30, 90);
      spawn('dust', x + rnd(-2, 2), y + 4 + rnd(-1, 1), Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.4), 4, '#8a8d98', true);
      if (q() > 0) spawn('spark', x + rnd(-3, 3), y + rnd(-3, 3), Math.cos(a) * sp * 1.5, Math.sin(a) * sp * 1.5, 0.14, 4, Math.random() < 0.5 ? '#9fe8ff' : '#ffffff');
    },

    // ---------------------------------------------------------------- V0.9.2：狼之時刻（黑影、紫光、金色的火）
    // 菸頭冒出的一縷煙：幾顆淡灰的煙慢慢往上飄、左右晃
    smokeWisp: function (x, y) {
      if (!seen(x, y)) return;
      spawn('dust', x + rnd(-0.5, 0.5), y - 1, rnd(-3, 3), -rnd(7, 13), rnd(0.9, 1.6), 0.6, Math.random() < 0.5 ? '#c4c7d2' : '#9a9da8', false);
    },
    // 化成黑影衝刺時沿路掉下來的黑紫碎影
    shadowTrail: function (x, y, dir) {
      if (!seen(x, y)) return;
      var a = dir + Math.PI + rnd(-0.6, 0.6), sp = rnd(20, 80);
      spawn('dust', x + rnd(-6, 6), y + rnd(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.45), 4, Math.random() < 0.6 ? '#0e0a18' : '#2a1850', true);
      if (q() > 0) spawn('arc', x + rnd(-7, 7), y + rnd(-7, 7), Math.cos(a) * sp * 0.6, Math.sin(a) * sp * 0.6, rnd(0.15, 0.3), 3, '', false);
    },
    // 衝出去的那一下：腳下一圈紫光、往後噴一把黑影
    shadowBurst: function (x, y, dir) {
      RS.add('cone', { x: x, y: y, r: 32, a: dir + Math.PI, half: 0.7, m: 'shade', at: 0.16, t: 1 }); RS.add('pool', { x: x, y: y, r: 14, m: 'shade', at: 0.18, t: 0.9 });      // V0.31
      if (!seen(x, y)) return;
      FX.ring(x, y, 3, 18, 0.2, ARCANE[2]); FX.ring(x, y, 2, 10, 0.14, '#ffffff');
      for (var i = 0; i < 12; i++) { var a = dir + Math.PI + rnd(-0.9, 0.9), sp = rnd(40, 150); spawn(i & 1 ? 'arc' : 'dust', x + rnd(-5, 5), y + rnd(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.45), 4, '#120d1e', true); }
    },
    // 恐嚇：一聲低吼——幾圈紫色的聲波往外推到 r，身邊的塵土被震開
    roar: function (x, y, r) {
      RS.add('ring', { x: x, y: y, r: r * 0.94, th: 7, m: 'shade', at: 0.48, t: 1.1 }); RS.add('ring', { x: x, y: y, r: r * 0.6, th: 6, m: 'shade', at: 0.38, t: 1 }); RS.add('pool', { x: x, y: y, r: 20, m: 'shade', at: 0.3, t: 1.2 });      // V0.31：聲波過後斷斷續續的兩圈
      FX.sigilAt(x, y + 2, 18, 0.5, ARCANE[2], ARCANE[4], 5);
      if (!seen(x, y)) return;
      FX.ring(x, y, 6, r, 0.5, ARCANE[2]); FX.ring(x, y, 4, r - 3, 0.5, ARCANE[3]); FX.ring(x, y, 4, r * 0.78, 0.4, ARCANE[1]); FX.ring(x, y, 2, r * 0.78 - 3, 0.4, ARCANE[2]);
      FX.ring(x, y, 2, r * 0.5, 0.3, '#ffffff'); FX.ring(x, y, 8, r * 0.3, 0.22, ARCANE[3]);
      blasts.push({ x: x, y: y - 1, r: 14, age: 0, dur: 0.16, k: 3 });
      FX.dust(x, y + 2, 12, 90);
      for (var i = 0; i < 26; i++) { var a = i * 0.2417 + rnd(-0.08, 0.08), sp = r * rnd(1.6, 2.6); spawn(i % 3 ? 'arc' : 'spark', x + Math.cos(a) * 8, y + Math.sin(a) * 8, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.25, 0.5), 3.5, ARCANE[1], i & 1); }
    },
    // 被震懾的人：一圈紫光往身上收，頭上冒出幾點紫火
    muteHit: function (x, y) {
      RS.add('pool', { x: x, y: y + 2, r: 11, m: 'shade', at: 0.28, t: 0.8 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 16, 3, 0.3, ARCANE[2]); FX.ring(x, y, 3, 11, 0.22, ARCANE[0]);
      for (var i = 0; i < 7; i++) { var a = rnd(0, 6.283), sp = rnd(20, 70); spawn('arc', x, y - 6, Math.cos(a) * sp, Math.sin(a) * sp - 24, rnd(0.25, 0.5), 3, '', i & 1); }
    },
    // 暗黑強襲：從出發點到落點一道黑影（一串殘影似的黑霧、紫色的電光），落點一圈紫光
    shadowDash: function (x0, y0, x1, y1) {
      RS.add('pool', { x: x0, y: y0, r: 16, m: 'shade', at: 0.2, t: 1.1 }); if (Math.hypot(x1 - x0, y1 - y0) > 16) RS.add('thrust', { x: x0, y: y0, r: Math.hypot(x1 - x0, y1 - y0), a: Math.atan2(y1 - y0, x1 - x0), th: 11, m: 'shade', at: 0.18, t: 1.2 });      // V0.31
      var d = Math.hypot(x1 - x0, y1 - y0), n = Math.min(36, Math.max(4, Math.round(d / 5))), i, k;
      FX.zap(x0, y0 - 3, x1, y1 - 3, ARCANE[1], 0.16, 3, 1); FX.zap(x0, y0 + 3, x1, y1 + 2, ARCANE[3], 0.2, 4, 1);
      if (seen(x0, y0)) { FX.ring(x0, y0, 14, 3, 0.22, ARCANE[3]); for (i = 0; i < 10; i++) spawn('dust', x0 + rnd(-8, 8), y0 + rnd(-8, 8), rnd(-14, 14), -rnd(6, 30), rnd(0.3, 0.6), 2, '#0e0a18', true); }
      for (i = 1; i < n; i++) {
        k = i / n;
        if (!seen(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)) continue;
        spawn('dust', x0 + (x1 - x0) * k + rnd(-5, 5), y0 + (y1 - y0) * k + rnd(-6, 6), rnd(-8, 8), -rnd(4, 18), 0.18 + 0.3 * k, 2, i & 1 ? '#0e0a18' : '#2a1850', true);
        if (i % 3 === 0) spawn('arc', x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + rnd(-6, 6), rnd(-10, 10), -rnd(10, 30), 0.2 + 0.25 * k, 2, '', false);
      }
      if (seen(x1, y1)) { FX.ring(x1, y1, 3, 22, 0.26, ARCANE[1]); FX.ring(x1, y1, 2, 12, 0.18, '#ffffff'); blasts.push({ x: x1, y: y1 - 1, r: 7, age: 0, dur: 0.14, k: 3 }); }
    },
    // 暗黑強襲的每一下：黑紫的衝擊；最後一腳多兩圈、黑影往踢出去的方向炸開
    assaultHit: function (x, y, dir, side, fin) {
      if (fin) { RS.add('burst', { x: x, y: y, r: 36, n: 13, m: 'shade', at: 0.28, t: 2.2 }); RS.add('cone', { x: x, y: y, r: 52, a: dir, half: 0.5, m: 'shade', at: 0.24, t: 2 }); RS.mark('crack', { x: x, y: y, r: 20, n: 7, th: 2.5, m: 'shade', t: 7 }); } else RS.add('cone', { x: x, y: y, r: 24, a: dir + side * 0.5, half: 0.6, m: 'shade', at: 0.1, t: 0.5 });      // V0.31
      if (!seen(x, y)) return;
      var i, a, sp;
      FX.ring(x, y, 2, fin ? 26 : 12, fin ? 0.3 : 0.16, fin ? '#ffffff' : ARCANE[1]);
      if (fin) { FX.ring(x, y, 3, 18, 0.24, ARCANE[2]); FX.ring(x, y, 4, 34, 0.36, ARCANE[3]); }
      for (i = 0; i < (fin ? 18 : 6); i++) {
        a = dir + rnd(-0.8, 0.8) + (fin ? 0 : side * 0.5); sp = rnd(60, fin ? 240 : 140);
        spawn(i % 3 === 0 ? 'spark' : 'arc', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.14, 0.34), 4, i & 1 ? ARCANE[0] : '#ffffff', fin && (i & 1));
      }
      if (fin) for (i = 0; i < 10; i++) { a = dir + rnd(-0.5, 0.5); sp = rnd(40, 160); spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.25, 0.5), 3, '#0e0a18', true); }
    },
    // 踢腿掃過去：腳尖的地方揚起一點塵土和紫色的火星
    kickSweep: function (x, y, dir) {
      if (!seen(x, y)) return;
      FX.dust(x, y, 4, 34);
      for (var i = 0; i < 5; i++) { var a = dir + rnd(-0.7, 0.7), sp = rnd(40, 120); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.12, 0.24), 4, i & 1 ? ARCANE[1] : '#ffffff', false); }
    },
    // 熱身完畢發動：腳下的法陣竄起一團金色的火、兩圈金光，身邊飄著金色的火星
    rally: function (x, y) {
      RS.add('ring', { x: x, y: y, r: 26, th: 7, m: 'gold', at: 0.4, t: 2.2 }); RS.add('pool', { x: x, y: y, r: 18, m: 'ember', at: 0.4, t: 2.4 }); RS.mark('scorch', { x: x, y: y + 2, r: 13, m: 'ember', t: 6 });      // V0.31
      FX.sigilAt(x, y, 16, 0.9, '#ffe08a', '#e0b040', 4);
      if (!seen(x, y)) return;
      FX.ring(x, y, 4, 30, 0.42, '#e0b040'); FX.ring(x, y, 24, 6, 0.3, '#ffffff'); FX.ring(x, y, 2, 18, 0.26, '#ffe08a');
      blasts.push({ x: x, y: y - 1, r: 12, age: 0, dur: 0.2, k: 3 });
      for (var i = 0; i < 30; i++) spawn(i % 4 === 0 ? 'fire' : 'spark', x + rnd(-10, 10), y + rnd(-9, 9), rnd(-22, 22), -rnd(40, 170), rnd(0.35, 0.8), 1.6, i & 1 ? '#ffe08a' : '#e0b040', i % 3 === 0);
    },
    // 熱身完畢的無敵期間：身上不斷往上竄的金色火星
    rallyMote: function (x, y) {
      if (!seen(x, y)) return;
      spawn('spark', x + rnd(-9, 9), y + rnd(-9, 9), rnd(-8, 8), -rnd(30, 70), rnd(0.25, 0.5), 2, Math.random() < 0.5 ? '#ffe08a' : '#ffffff', Math.random() < 0.3);
    },

    // ---------------------------------------------------------------- V0.3：火焰、落地重擊、蓄力氣場、處刑
    // 一團火：往 dir 方向噴，spread 是散開的角度（弧度），speed 是速度上限。火會往上飄，顏色從白燒到暗紅再變煙。
    flame: function (x, y, dir, n, spread, speed, big) {
      if (!seen(x, y)) return;
      n = Math.max(1, Math.round(n * QMULT[q()]));
      for (var i = 0; i < n; i++) {
        var a = dir + rnd(-1, 1) * (spread === undefined ? 0.5 : spread), sp = rnd(0.25, 1) * (speed || 90);
        spawn('fire', x + rnd(-2, 2), y + rnd(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp - 8, rnd(0.25, 0.6), 3.2, '', big || Math.random() < 0.55);
      }
    },
    // 炎龍貫拳衝刺中：身後拖一條火龍
    fireTrail: function (x, y, dir, power) {
      if (!seen(x, y)) return;
      var n = Math.max(1, Math.round((3 + 3 * (power || 1)) * QMULT[q()])), i, a, sp, off;
      for (i = 0; i < n; i++) {
        a = dir + Math.PI + rnd(-0.55, 0.55); sp = rnd(20, 110); off = rnd(-5, 5);
        spawn('fire', x - Math.sin(dir) * off + rnd(-1, 1), y + Math.cos(dir) * off + rnd(-1, 1), Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.3, 0.75), 2.6, '', Math.random() < 0.7);
      }
      if (q() > 0 && Math.random() < 0.6) spawn('spark', x, y, Math.cos(dir + rnd(-1.4, 1.4)) * rnd(60, 160), Math.sin(dir + rnd(-1.4, 1.4)) * rnd(60, 160), 0.2, 4, Math.random() < 0.5 ? '#ffe9a0' : '#ff9a2e');
    },
    // 炎龍貫拳打中人、衝到底：往前炸開一大團火
    fireBurst: function (x, y, dir, power) {
      RS.add('cone', { x: x, y: y, r: 34 + 14 * power, a: dir, half: 0.75, m: 'ember', at: 0.24, t: 1.1 }); RS.mark('scorch', { x: x, y: y, r: 9 + 5 * power, m: 'ember', t: 6 });      // V0.31
      var d = decal(2, x, y, Math.round(5 + 4 * power), 0, Math.max(6, S().stainTime * 0.6)); d.seed = Math.random() * 1000 | 0;
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: 9 + 7 * power, age: 0, dur: 0.2, k: 0 });
      FX.flame(x, y, dir, 22 + 22 * power, 0.75, 170 + 60 * power, true);
      FX.flame(x, y, dir + Math.PI, 8 + 6 * power, 1.3, 60);
      FX.ring(x, y, 3, 22 + 14 * power, 0.26, '#ffe9a0'); FX.ring(x, y, 2, 14 + 8 * power, 0.2, '#ff9a2e');
      FX.sparks(x, y, dir, 10 + 8 * power, '#ffe9a0');
    },
    // 蓄力氣場。kind: 0 全員——處刑！（紅白氣流往上衝）、1 炎龍貫拳（拳頭上的火越燒越大）、2 抽筋剝皮（刀光一閃一閃）
    aura: function (x, y, kind, k, dir) {
      if (!seen(x, y)) return;
      var a, d;
      if (kind === 0) {
        a = rnd(0, 6.28); d = rnd(4, 9 + 8 * k);
        spawn('spark', x + Math.cos(a) * d, y + 5 + Math.sin(a) * d * 0.45, 0, -rnd(40, 80 + 90 * k), rnd(0.2, 0.42), 0.6, Math.random() < 0.4 ? '#ffffff' : (Math.random() < 0.5 ? '#ff5a5f' : '#ffb347'), k > 0.6 && Math.random() < 0.5);
        if (k >= 1 && Math.random() < 0.5) spawn('dust', x + rnd(-10, 10), y + 6, rnd(-14, 14), -rnd(5, 22), rnd(0.3, 0.6), 2, '#8a8d98', true);
      } else if (kind === 1) {
        var fx = x + Math.cos(dir) * 6, fy = y + Math.sin(dir) * 6;
        spawn('fire', fx + rnd(-2, 2), fy + rnd(-2, 2), rnd(-12, 12), -rnd(14, 30 + 50 * k), rnd(0.2, 0.3 + 0.3 * k), 2, '', Math.random() < 0.3 + 0.5 * k);
        if (k >= 1) spawn('fire', x + rnd(-6, 6), y + rnd(-2, 6), rnd(-10, 10), -rnd(30, 70), rnd(0.25, 0.5), 2, '', true);
      } else {
        a = dir + rnd(-0.9, 0.9); d = rnd(6, 14);
        spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d * 2, -Math.sin(a) * d * 2, 0.18, 0, Math.random() < 0.5 ? '#ff5a5f' : '#f4f4ec');
      }
    },
    // 超級跳躍起跳：腳下炸開一圈塵土
    launch: function (x, y) {
      RS.add('ring', { x: x, y: y + 3, r: 22, th: 6, m: 'dust', at: 0.2, t: 1 });
      var d = decal(1, x, y, 0, 0, 6); d.seed = Math.random() * 1000 | 0;
      if (!seen(x, y)) return;
      FX.ring(x, y, 3, 26, 0.24, '#ffffff'); FX.ring(x, y, 2, 16, 0.3, '#8a8d98');
      FX.dust(x, y + 4, 18, 90);
      for (var i = 0; i < 10; i++) spawn('spark', x + rnd(-5, 5), y + rnd(-2, 4), rnd(-20, 20), -rnd(80, 220), rnd(0.15, 0.35), 2, Math.random() < 0.5 ? '#ffffff' : '#ff5a5f');
    },
    // 全員——處刑！落地：整個圓圈範圍都震起來。radius 是伺服器設定的傷害半徑，只用來決定畫多大。
    slam: function (x, y, radius) {
      var r = radius || 64, i, a, sp, n, d;
      RS.mark('crack', { x: x, y: y, r: r * 0.65, n: 10, th: 3, m: 'stone', t: 8 }); RS.add('burst', { x: x, y: y, r: r * 0.95, n: 18, m: 'dust', dim: 1, at: 0.32, t: 2.4 }); RS.add('pool', { x: x, y: y, r: r * 0.6, m: 'dust', dim: 1, at: 0.4, t: 2.8 });      // V0.31
      d = decal(2, x, y, Math.round(r * 0.32), 0, Math.max(10, S().stainTime)); d.seed = Math.random() * 1000 | 0;
      n = q() === 0 ? 4 : 7;
      for (i = 0; i < n; i++) { a = i * 6.283 / n + rnd(-0.3, 0.3); sp = r * rnd(0.3, 0.8); d = decal(1, x + Math.cos(a) * sp, y + Math.sin(a) * sp, 0, 0, 9); d.seed = Math.random() * 1000 | 0; }
      d = decal(1, x, y, 0, 0, 10); d.seed = Math.random() * 1000 | 0;
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: r * 0.42, age: 0, dur: 0.26, k: 1 });
      blasts.push({ x: x, y: y, r: r * 0.3, age: 0, dur: 0.34, k: 0 });
      FX.ring(x, y, 6, r + 6, 0.34, '#ffffff'); FX.ring(x, y, 4, r, 0.42, '#ff5a5f'); FX.ring(x, y, 3, r * 0.72, 0.3, '#ffe9a0');
      FX.ring(x, y, 2, r * 1.35, 0.55, '#8a8d98'); FX.ring(x, y, 8, r * 0.5, 0.5, '#e5484d');
      n = Math.round(46 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(120, 380); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.45), 5, Math.random() < 0.4 ? '#ffffff' : (Math.random() < 0.5 ? '#ffe9a0' : '#ff5a5f'), Math.random() < 0.5); }
      n = Math.round(54 * QMULT[q()]);
      for (i = 0; i < n; i++) {                              // 一整圈往外翻的塵土和碎石
        a = rnd(0, 6.283); d = rnd(0, r); sp = rnd(30, 150);
        spawn('dust', x + Math.cos(a) * d, y + Math.sin(a) * d, Math.cos(a) * sp, Math.sin(a) * sp - rnd(0, 30), rnd(0.5, 1.3), 3, Math.random() < 0.5 ? '#4b4d5b' : (Math.random() < 0.5 ? '#6b6e7a' : '#8a8d98'), true);
      }
      n = Math.round(16 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = rnd(r * 0.2, r); spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(-10, 10), -rnd(60, 190), rnd(0.25, 0.55), 2.2, '#b4b7c0', true); }   // 往上彈的碎石
    },
    // 抽筋剝皮的處刑：刀劃過去的血線。fin = 最後那一刀
    slash: function (x, y, dir, fin) {
      if (!seen(x, y)) return;
      var n = fin ? 16 : 7, len = fin ? 16 : 9, i, k;
      for (i = 0; i < n; i++) {
        k = i / (n - 1) - 0.5;
        spawn('spark', x + Math.cos(dir) * k * len * 2, y + Math.sin(dir) * k * len * 2, Math.cos(dir) * 30, Math.sin(dir) * 30, rnd(0.1, 0.22), 2, i & 1 ? '#ffffff' : '#ff5a5f', fin);
      }
      if (fin) { FX.ring(x, y, 2, 24, 0.26, '#e5484d'); FX.ring(x, y, 1, 14, 0.18, '#ffffff'); }
    },
    // 瞄準眉心開啟：槍口一圈紅光往內收
    focus: function (x, y) {
      if (!seen(x, y)) return;
      FX.ring(x, y, 20, 4, 0.22, '#ff3b40'); FX.ring(x, y, 12, 2, 0.16, '#ffffff');
    },

    // ---------------------------------------------------------------- 坍縮（角色技能）與死亡黑霧：黑色為主，暗紅點綴
    // 按住瞄準時身上的氣場：黑紅色的碎屑往身上聚
    darkAura: function (x, y) {
      if (!seen(x, y)) return;
      var a = rnd(0, 6.283), d = rnd(9, 18);
      spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d * 3, -Math.sin(a) * d * 3, 0.3, 0, VOID[1 + (Math.random() * 4 | 0)], Math.random() < 0.35);
    },
    // 開始坍縮：半徑 r 的空間在 dur 秒內往圓心塌。地面變暗、一圈一圈往內收、碎屑被吸進去；結算由 collapseEnd 接手。
    collapse: function (x, y, r, dur) {
      if (implosions.length < 12) implosions.push({ x: x, y: y, r: r, age: 0, dur: Math.max(0.1, dur || 0.45), seed: Math.random() * 1000 | 0 });
      if (!seen(x, y)) return;
      var n = Math.round(44 * QMULT[q()]), i, a, d, life;
      for (i = 0; i < n; i++) {                              // 從圈的邊緣被吸往圓心，剛好在結算那一刻抵達
        a = rnd(0, 6.283); d = r * rnd(0.55, 1.15); life = (dur || 0.45) * rnd(0.6, 1);
        spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d / life, -Math.sin(a) * d / life, life, 0, VOID[(Math.random() * VOID.length) | 0], Math.random() < 0.5);
      }
      FX.ring(x, y, r + 10, r, 0.2, '#e5484d');
    },
    // 坍縮結算：黑洞一口氣縮到底，白光一閃，再往外彈一圈
    collapseEnd: function (x, y, r) {
      RS.add('pool', { x: x, y: y, r: r * 0.75, m: 'void', dim: 2.2, at: 0.3, t: 2.6 }); RS.add('burst', { x: x, y: y, r: r, n: 15, m: 'void', dim: 1.4, at: 0.32, t: 2.2 }); RS.mark('crack', { x: x, y: y, r: r * 0.55, n: 9, th: 3, m: 'void', t: 8 });      // V0.31
      var d = decal(2, x, y, Math.max(8, Math.round(r * 0.3)), 0, Math.max(10, S().stainTime)); d.seed = Math.random() * 1000 | 0;
      if (!seen(x, y)) return;
      voids.push({ x: x, y: y, r: r, age: 0, dur: 0.32 });
      FX.ring(x, y, r, 2, 0.14, '#ffffff'); FX.ring(x, y, r * 0.7, 1, 0.2, '#e5484d');
      FX.ring(x, y, 3, r * 1.25, 0.4, '#14121c'); FX.ring(x, y, 2, r * 0.9, 0.34, '#8c1220');
      var n = Math.round(30 * QMULT[q()]), i, a, sp;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(40, 190); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.25, 0.6), 4, VOID[(Math.random() * VOID.length) | 0], Math.random() < 0.5); }
      n = Math.round(18 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(10, 60); spawn('dust', x + rnd(-r, r) * 0.5, y + rnd(-r, r) * 0.5, Math.cos(a) * sp, Math.sin(a) * sp - 8, rnd(0.5, 1.1), 3, Math.random() < 0.6 ? '#14121c' : '#2a1a26', true); }
    },
    // 被坍縮打中的人：整個人被往圓心扯，身上炸出黑紅碎屑
    voidHit: function (x, y, dir) {
      RS.add('cone', { x: x, y: y, r: 26, a: dir, half: 0.7, m: 'void', at: 0.14, t: 0.9 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 16, 2, 0.18, '#e5484d'); FX.ring(x, y, 9, 1, 0.14, '#ffffff');
      for (var i = 0; i < 14; i++) { var a = dir + rnd(-0.7, 0.7), sp = rnd(60, 220); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.4), 4, VOID[1 + (Math.random() * 5 | 0)], Math.random() < 0.5); }
    },
    // 死亡黑霧冒出來的那一下
    fogBurst: function (x, y, r) {
      RS.add('ring', { x: x, y: y, r: r * 0.9, th: 7, m: 'void', at: 0.42, t: 1.1 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 4, r, 0.45, '#14121c'); FX.ring(x, y, 2, r * 0.6, 0.3, '#5a0c18');
      for (var i = 0; i < 26; i++) { var a = rnd(0, 6.283), sp = rnd(20, 110); spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.5, 1.1), 3, Math.random() < 0.7 ? '#14121c' : '#2a1a26', true); }
    },
    // 在黑霧裡受傷：身上冒黑煙
    fogHurt: function (x, y) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 4; i++) spawn('dust', x + rnd(-3, 3), y + rnd(-3, 3), rnd(-10, 10), -rnd(14, 34), rnd(0.3, 0.6), 2, Math.random() < 0.6 ? '#14121c' : '#5a0c18', Math.random() < 0.5);
    },

    // ---------------------------------------------------------------- 吸血鬼（V0.5）：永恆血夜、血宴的增益與減益。血紅色為主。
    // 永恆血夜發動的那一下：腳下炸開一圈血浪，血往四面八方噴，地上留一大片血
    bloodNight: function (x, y, r) {
      var i, a, sp, d, n;
      if (S().blood) for (i = 0; i < 12; i++) { a = i * 0.5236 + rnd(-0.2, 0.2); d = r * rnd(0.25, 0.95); addDecal(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.random() < 0.4 ? 6 : 3); }
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: r * 0.2, age: 0, dur: 0.2, k: 1 });
      blasts.push({ x: x, y: y, r: r * 0.34, age: 0, dur: 0.42, k: 2 });
      FX.ring(x, y, 6, r + 10, 0.4, '#ffffff'); FX.ring(x, y, 4, r, 0.5, '#e5484d'); FX.ring(x, y, 3, r * 0.72, 0.42, '#c8102e');
      FX.ring(x, y, 10, r * 0.5, 0.6, '#8c1220'); FX.ring(x, y, 2, r * 1.2, 0.7, '#5a0c18');
      n = Math.round(70 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(90, 340); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.25, 0.65), 3.2, CRIMSON[(Math.random() * 5) | 0], Math.random() < 0.5); }
      n = Math.round(26 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(50, 200); spawn('blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.3, 0.7), 3, bloodCol(), Math.random() < 0.5); }
      n = Math.round(18 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = rnd(0, r * 0.7); spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(-8, 8), -rnd(50, 150), rnd(0.35, 0.8), 2, CRIMSON[1 + (Math.random() * 3 | 0)], true); }   // 往上甩的血珠
    },
    // 永恆血夜施放中：每一幀呼叫。血從身上沿著放射狀的河道往外流（河道本身由 render.js 畫在地上），偶爾有血珠往上飄；牆擋得住
    // 永恆血夜結束（V0.30）：滿地的血河一下子退掉，留下一大片血霧和放射狀的血痕，兩三秒才散完
    bloodNightEnd: function (x, y, r) {
      RS.add('burst', { x: x, y: y, r: r * 0.95, n: 14, m: 'blood', dim: 1, al: 0.8, t: 2.6 }); RS.add('pool', { x: x, y: y, r: r * 0.62, m: 'mist', dim: 1, al: 0.7, t: 3 });
      RS.mark('crack', { x: x, y: y, r: r * 0.4, n: 7, th: 2.5, m: 'blood', t: 8 });
    },
    bloodRiver: function (x, y, r) {
      if (!seen(x, y)) return;
      var MAP = PA.MAP, n = q() === 0 ? 1 : (q() === 1 ? 3 : 4), i, a, d0, life, sp, ex, ey, hit, reach;
      for (i = 0; i < n; i++) {
        a = ((Math.random() * 14) | 0) * 0.4488 + rnd(-0.14, 0.14) + FX.time * 0.12;
        d0 = rnd(3, r * 0.45); reach = r;
        ex = x + Math.cos(a) * r; ey = y + Math.sin(a) * r;
        hit = MAP && MAP.raycast ? MAP.raycast(x, y, ex, ey) : null;
        if (hit) reach = Math.hypot(hit.x - x, hit.y - y);
        if (reach <= d0 + 2) continue;
        life = rnd(0.4, 0.8) * (reach - d0) / r + 0.1; sp = (reach - d0) / life;
        spawn(Math.random() < 0.05 ? 'blood' : 'spark', x + Math.cos(a) * d0, y + Math.sin(a) * d0, Math.cos(a) * sp, Math.sin(a) * sp, life, 0.4, CRIMSON[1 + (Math.random() * 4 | 0)], Math.random() < 0.4);
      }
      if (Math.random() < 0.45) { a = rnd(0, 6.283); d0 = rnd(0, r * 0.85); spawn('spark', x + Math.cos(a) * d0, y + Math.sin(a) * d0, rnd(-6, 6), -rnd(24, 60), rnd(0.35, 0.7), 1.5, CRIMSON[(Math.random() * 3) | 0], Math.random() < 0.3); }
      if (Math.random() < 0.5) spawn('spark', x + rnd(-5, 5), y + rnd(-6, 3), rnd(-14, 14), -rnd(30, 70), rnd(0.25, 0.5), 2, CRIMSON[1 + (Math.random() * 2 | 0)], true);   // 身上往上竄的血氣
    },
    // 被血河碰到的人：血被抽出來，飛向吸血鬼（tx, ty）
    bloodDrain: function (x, y, tx, ty) {
      if (!seen(x, y) && !seen(tx, ty)) return;
      FX.ring(x, y, 2, 9, 0.22, '#e5484d');
      var n = q() === 0 ? 3 : 6, i, life, sx, sy;
      for (i = 0; i < n; i++) {
        life = rnd(0.28, 0.5); sx = x + rnd(-3, 3); sy = y + rnd(-4, 3);
        spawn('spark', sx, sy, (tx - sx) / life + rnd(-18, 18), (ty - sy) / life + rnd(-18, 18), life, 0, CRIMSON[1 + (Math.random() * 3 | 0)], i < 2);
      }
    },
    // 增益、減益出現的那一下。good：增益（光圈往外擴、粒子往上）；不是：減益（光圈往內收、粒子往下掉）
    statusBurst: function (x, y, col, good) {
      if (!seen(x, y)) return;
      var i, a, d;
      if (good) { FX.ring(x, y, 3, 17, 0.4, col); FX.ring(x, y, 2, 11, 0.28, '#ffffff'); }
      else { FX.ring(x, y, 18, 4, 0.4, col); FX.ring(x, y, 12, 3, 0.3, '#14121c'); }
      for (i = 0; i < 12; i++) {
        a = rnd(0, 6.283); d = rnd(4, 10);
        if (good) spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6 + 3, Math.cos(a) * 14, -rnd(30, 80), rnd(0.35, 0.7), 2, col, i & 1);
        else spawn('spark', x + Math.cos(a) * d * 1.6, y - rnd(6, 14), -Math.cos(a) * 16, rnd(20, 60), rnd(0.3, 0.6), 1, col, i & 1);
      }
    },
    // 帶著增益或減益的人身上持續冒的小東西。kind：'petal' 花瓣慢慢飄、'wisp' 一縷煙往上、'drip' 往下滴、'ember' 黑紅的火星往上竄
    mote: function (x, y, kind, col) {
      if (!seen(x, y)) return;
      if (kind === 'petal') spawn('dust', x + rnd(-8, 8), y + rnd(-9, 3), rnd(-9, 9), -rnd(5, 14), rnd(0.7, 1.2), 1, col, Math.random() < 0.3);
      else if (kind === 'wisp') spawn('dust', x + rnd(-5, 5), y + rnd(-7, 2), rnd(-5, 5), -rnd(14, 28), rnd(0.5, 0.9), 2, col, Math.random() < 0.4);
      else if (kind === 'drip') spawn('spark', x + rnd(-4, 4), y + rnd(-5, 1), 0, rnd(16, 32), rnd(0.3, 0.5), 0, col, false);
      else spawn('spark', x + rnd(-6, 6), y + rnd(-4, 5), rnd(-10, 10), -rnd(26, 54), rnd(0.3, 0.6), 2, col, Math.random() < 0.5);
    },
    // 紅翼蝠王起飛、落地：一圈紅光，黑紅的碎影四散（像一群蝙蝠炸開）
    batBurst: function (x, y, land) {
      if (!seen(x, y)) return;
      RS.add('pool', { x: x, y: y, r: land ? 15 : 18, m: 'mist', at: 0.16, t: 0.9 });      // V0.30：起飛、落地各留一團血霧；飛行的路上不留（看不到人的時候不能洩漏）
      if (land) { FX.ring(x, y, 14, 3, 0.2, '#e5484d'); FX.ring(x, y, 8, 2, 0.14, '#ffd0d6'); }
      else { FX.ring(x, y, 3, 16, 0.24, '#e5484d'); FX.ring(x, y, 2, 10, 0.16, '#14121c'); }
      for (var i = 0; i < 14; i++) {
        var a = rnd(0, 6.283), sp = rnd(30, 120);
        spawn('spark', x + rnd(-3, 3), y + rnd(-6, 2), Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.2, 0.45), 4, i % 3 ? CRIMSON[2 + (Math.random() * 3 | 0)] : '#14121c', i & 1);
      }
    },
    // ---------------------------------------------------------------- 吸血鬼 V0.7.1：夜宴的血流、猩紅之爪、體液循環、飢餓狂暴、流血
    // 夜宴開火：杯口噴出一小團血霧（沒有彈殼）
    streamMuzzle: function (x, y, ang) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 3; i++) { var a = ang + rnd(-0.5, 0.5), sp = rnd(30, 90); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.08, 0.18), 3, CRIMSON[1 + (Math.random() * 3 | 0)], i === 0); }
    },
    // 血流打到牆：牆上一小攤血，往回濺幾滴
    splat: function (x, y, dir) {
      if (S().blood) addDecal(x - Math.cos(dir) * 2, y - Math.sin(dir) * 2, Math.random() < 0.3 ? 2 : 1);
      if (!seen(x, y)) return;
      for (var i = 0; i < 4; i++) { var a = dir + Math.PI + rnd(-1.1, 1.1), sp = rnd(20, 70); spawn('blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.35), 5, bloodCol(), false); }
    },
    // 猩紅之爪發動：爪子那一側炸開一圈猩紅，血絲往外甩
    scarlet: function (x, y, ang) {
      if (!seen(x, y)) return;
      RS.add('pool', { x: x, y: y, r: 17, m: 'mist', at: 0.2, t: 1 }); RS.add('claw', { x: x, y: y, r: 24, a: ang, half: 1.1, th: 3, gap: 6, m: 'blood', at: 0.16, t: 0.9 });      // V0.30：爪子染紅的那一下，身前撕開三道、腳下一圈血霧
      var hx = x + Math.cos(ang) * 7, hy = y + Math.sin(ang) * 7 - 2, i, a, sp;
      FX.ring(hx, hy, 2, 16, 0.24, '#ff2a3c'); FX.ring(x, y, 4, 20, 0.32, '#8c1220'); FX.ring(hx, hy, 1, 9, 0.16, '#ffd0d6');
      for (i = 0; i < 16; i++) { a = ang + rnd(-1.3, 1.3); sp = rnd(40, 150); spawn('spark', hx, hy, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.45), 3, i % 4 ? '#ff2a3c' : '#ffd0d6', i & 1); }
    },
    // 猩紅之爪打中：多一道猩紅的爪痕，血噴得多一點
    scarletHit: function (x, y, dir) {
      if (!seen(x, y)) return;
      FX.ring(x, y, 2, 11, 0.14, '#ff2a3c');
      for (var i = 0; i < 7; i++) { var a = dir + rnd(-0.6, 0.6), sp = rnd(60, 160); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.12, 0.28), 4, i & 1 ? '#ff2a3c' : '#8c1220', i < 2); }
    },
    // 體液循環：身邊一圈血往身上收回去，中間亮一下
    transfuse: function (x, y) {
      if (!seen(x, y)) return;
      RS.add('ring', { x: x, y: y + 2, r: 20, th: 6, m: 'mist', at: 0.3, t: 1 }); RS.add('pool', { x: x, y: y + 2, r: 11, m: 'blood', at: 0.35, t: 0.8 });      // V0.30
      var n = Math.round(18 * QMULT[q()]), i, a, d, life;
      FX.ring(x, y, 22, 3, 0.4, '#c8102e'); FX.ring(x, y, 2, 12, 0.3, '#ffd0d6');
      for (i = 0; i < n; i++) {
        a = rnd(0, 6.283); d = rnd(14, 24); life = rnd(0.25, 0.42);
        spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, -Math.cos(a) * d / life, -Math.sin(a) * d * 0.8 / life, life, 0, CRIMSON[1 + (Math.random() * 4 | 0)], i < 4);
      }
      for (i = 0; i < 6; i++) spawn('spark', x + rnd(-5, 5), y + rnd(-4, 4), rnd(-10, 10), -rnd(30, 60), rnd(0.3, 0.55), 2, '#ff6b7a', true);
    },
    // 飢餓狂暴發動：一圈暗紅的衝擊往外推，身上冒出血氣
    frenzy: function (x, y) {
      if (!seen(x, y)) return;
      RS.add('burst', { x: x, y: y, r: 32, n: 13, m: 'blood', at: 0.24, t: 1.1 }); RS.add('pool', { x: x, y: y, r: 22, m: 'mist', at: 0.26, t: 1.2 });      // V0.30
      var i, a, sp;
      blasts.push({ x: x, y: y, r: 9, age: 0, dur: 0.2, k: 1 });
      FX.ring(x, y, 4, 30, 0.32, '#ff1f3d'); FX.ring(x, y, 3, 18, 0.26, '#14121c'); FX.ring(x, y, 2, 40, 0.45, '#8c1220');
      for (i = 0; i < 22; i++) { a = rnd(0, 6.283); sp = rnd(60, 180); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.5), 3, i % 3 ? CRIMSON[2 + (Math.random() * 3 | 0)] : '#14121c', i & 1); }
    },

    // ---------------------------------------------------------------- 吸血鬼 V0.8.1：血液擴散、杯中滿溢、硬血甲冑、開幕
    // 血液擴散射出去的那一下：杯口噴出一大口濃血，往後甩幾滴
    globLaunch: function (x, y, ang) {
      if (!seen(x, y)) return;
      RS.add('cone', { x: x, y: y, r: 26, a: ang, half: 0.5, m: 'blood', at: 0.12, t: 0.8 });      // V0.30
      var i, a, sp;
      FX.ring(x, y, 2, 12, 0.2, '#ff2a3c'); FX.ring(x, y, 1, 7, 0.14, '#ffd0d6');
      for (i = 0; i < 12; i++) { a = ang + rnd(-0.7, 0.7); sp = rnd(40, 130); spawn(i < 3 ? 'blood' : 'spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.12, 0.3), 4, CRIMSON[1 + (Math.random() * 4 | 0)], i < 4); }
      for (i = 0; i < 4; i++) { a = ang + Math.PI + rnd(-0.6, 0.6); sp = rnd(20, 60); spawn('blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.3), 5, bloodCol(), false); }
    },
    // 飛行中的血團：收到伺服器的 gb 事件時加進來，照起點、終點、速度自己往前飛（畫在 drawTop）；炸開或消失的事件來了就拿掉
    addGlob: function (id, o, x0, y0, x1, y1, speed) {
      var len = Math.hypot(x1 - x0, y1 - y0);
      if (globs.length >= 24) globs.shift();
      globs.push({ id: id, o: o, x: x0, y: y0, x0: x0, y0: y0, ux: len > 0 ? (x1 - x0) / len : 1, uy: len > 0 ? (y1 - y0) / len : 0, len: len, sp: speed || 260, age: 0 });
    },
    endGlob: function (id) { for (var i = 0; i < globs.length; i++) if (globs[i].id === id) { var gb = globs[i]; streak(gb.x0, gb.y0, gb.x, gb.y, 'blood', 0); globs.splice(i, 1); return; } },      // V0.30：飛過的路上留一條血痕
    // 炸開：一圈血浪往外推，血往四面八方噴（牆擋住的方向不噴），地上留一大攤
    globBurst: function (x, y, r) {
      var MAP = PA.MAP, i, a, d, sp, n, hit, reach;
      if (S().blood) for (i = 0; i < 9; i++) {
        a = i * 0.698 + rnd(-0.25, 0.25); d = r * rnd(0.15, 0.8);
        hit = MAP && MAP.raycast ? MAP.raycast(x, y, x + Math.cos(a) * d, y + Math.sin(a) * d) : null;
        if (hit) d = Math.max(0, Math.hypot(hit.x - x, hit.y - y) - 3);
        addDecal(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.random() < 0.45 ? 6 : 3);
      }
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: r * 0.22, age: 0, dur: 0.18, k: 1 });
      RS.add('burst', { x: x, y: y, r: r * 0.95, n: 15, m: 'blood', at: 0.26, t: 1.1 });      // V0.30：炸開的血濺成一圈（留在場上的血霧結束時另外轉成殘留，見 drawMists）
      FX.ring(x, y, 3, r + 6, 0.32, '#ffd0d6'); FX.ring(x, y, 4, r, 0.4, '#e5484d'); FX.ring(x, y, 2, r * 0.7, 0.34, '#c8102e'); FX.ring(x, y, r * 0.9, r * 0.4, 0.5, '#5a0c18');
      n = Math.round(46 * QMULT[q()]);
      for (i = 0; i < n; i++) {
        a = rnd(0, 6.283); reach = r;
        hit = MAP && MAP.raycast ? MAP.raycast(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r) : null;
        if (hit) reach = Math.hypot(hit.x - x, hit.y - y);
        if (reach < 4) continue;
        sp = rnd(0.6, 1.6) * reach / 0.3;
        spawn(i % 4 ? 'spark' : 'blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.18, 0.34), 3.4, CRIMSON[1 + (Math.random() * 4 | 0)], i & 1);
      }
      n = Math.round(14 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = rnd(0, r * 0.6); spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(-8, 8), -rnd(40, 120), rnd(0.35, 0.7), 2, CRIMSON[(Math.random() * 3) | 0], true); }   // 往上甩的血珠
    },
    // 站在血霧裡被燙到的那一跳：身上冒一點血氣
    mistHit: function (x, y) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 3; i++) spawn('dust', x + rnd(-4, 4), y + rnd(-5, 2), rnd(-6, 6), -rnd(14, 30), rnd(0.3, 0.55), 2, CRIMSON[2 + (Math.random() * 3 | 0)], i === 0);
    },
    // 杯中滿溢（被動的第四項增益）到了的那一下：腳下炸開一圈金邊的血浪，血像從杯口滿出來一樣往上噴、再往四周灑下
    overflow: function (x, y) {
      if (!seen(x, y)) return;
      RS.add('burst', { x: x, y: y, r: 34, n: 17, m: 'blood', at: 0.3, t: 2.2 }); RS.add('pool', { x: x, y: y, r: 26, m: 'mist', at: 0.34, t: 2.4 }); RS.mark('crack', { x: x, y: y + 2, r: 22, n: 7, th: 2.5, m: 'blood', t: 8 });      // V0.30
      var i, a, sp, n = Math.round(40 * QMULT[q()]);
      blasts.push({ x: x, y: y, r: 10, age: 0, dur: 0.22, k: 1 });
      FX.ring(x, y, 4, 34, 0.45, '#f2c037'); FX.ring(x, y, 3, 26, 0.38, '#ff2a3c'); FX.ring(x, y, 22, 4, 0.5, '#8c1220'); FX.ring(x, y, 2, 14, 0.25, '#ffffff');
      for (i = 0; i < n; i++) {                            // 噴泉：往上衝、再往外落
        a = -Math.PI / 2 + rnd(-0.6, 0.6); sp = rnd(80, 190);
        spawn(i % 5 ? 'spark' : 'blood', x + rnd(-3, 3), y - 4, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.4, 0.8), 1.6, i % 6 ? CRIMSON[1 + (Math.random() * 3 | 0)] : '#f2c037', i & 1);
      }
      for (i = 0; i < 16; i++) { a = i * 0.3927; spawn('spark', x + Math.cos(a) * 12, y + Math.sin(a) * 8 + 3, Math.cos(a) * 40, Math.sin(a) * 26 - 20, rnd(0.3, 0.55), 2.5, i & 1 ? '#f2c037' : '#ffd0d6', true); }   // 一圈金色的杯緣
    },
    // 硬血甲冑擋下傷害：猩紅的晶片從被打的地方崩出來；broke = 這一下把甲冑打光了（碎得比較多）
    hardblood: function (x, y, dir, broke) {
      if (!seen(x, y)) return;
      RS.add('cone', { x: x, y: y, r: broke ? 26 : 16, a: dir + Math.PI, half: 1, m: 'blood', at: 0.1, t: broke ? 0.9 : 0.4 });      // V0.30
      var i, a, sp, n = broke ? 18 : 8;
      FX.ring(x, y, 2, broke ? 16 : 10, 0.2, '#ff2a3c'); if (broke) FX.ring(x, y, 12, 3, 0.3, '#5a0c18');
      for (i = 0; i < n; i++) { a = dir + Math.PI + rnd(-1.3, 1.3); sp = rnd(40, broke ? 160 : 110); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.2, 0.45), 4, i % 3 ? '#ff2a3c' : (i & 1 ? '#ffd0d6' : '#5a0c18'), true); }
    },
    /*
     * 開幕（R 的終結技）：
     *   openingStart  閃到目標面前：出發的地方到落點一道血紅的殘影；目標上方降下一對猩紅的布幕往兩邊拉開、一圈花瓣（drawTop 畫布幕，finishAt 秒後落幕）
     *   openingSlash  每一刀：一道猩紅的斜線（左右交錯）；fin = 最後一擊：交叉的兩道大斬痕、血往四面炸開、布幕落下
     */
    openingStart: function (x0, y0, x1, y1, tx, ty, finishAt) {
      var i, k, n, d = Math.hypot(x1 - x0, y1 - y0);
      if (seen(x0, y0)) { FX.ring(x0, y0, 12, 2, 0.25, '#ff2a3c'); for (i = 0; i < 10; i++) spawn('spark', x0 + rnd(-4, 4), y0 + rnd(-6, 3), rnd(-30, 30), rnd(-30, 30), rnd(0.2, 0.4), 3, i & 1 ? '#c8102e' : '#14121c', i < 3); }
      n = Math.min(24, Math.round(d / 5));
      for (i = 1; i < n; i++) { k = i / n; if (seen(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)) spawn('spark', x0 + (x1 - x0) * k + rnd(-2, 2), y0 + (y1 - y0) * k - 3 + rnd(-3, 3), rnd(-8, 8), rnd(-8, 8), 0.15 + 0.25 * k, 2, i % 3 ? '#ff2a3c' : '#ffd0d6', i % 4 === 0); }
      streak(x0, y0, x1, y1, 'mist', 0.16);                // V0.30
      if (seen(tx, ty)) RS.add('pool', { x: tx, y: ty + 2, r: 30, m: 'mist', at: 0.4, t: 1.2 });
      if (curtains.length >= 6) curtains.shift();
      curtains.push({ x: tx, y: ty, age: 0, fin: finishAt || 1.3, dur: (finishAt || 1.3) + 0.6 });
      if (!seen(tx, ty)) return;
      FX.ring(tx, ty, 30, 10, 0.45, '#ff2a3c'); FX.ring(tx, ty, 3, 26, 0.4, '#ffd0d6'); FX.ring(tx, ty, 2, 16, 0.3, '#f2c037');
      for (i = 0; i < Math.round(20 * QMULT[q()]); i++) spawn('dust', tx + rnd(-26, 26), ty - rnd(14, 34), rnd(-12, 12), rnd(6, 22), rnd(0.8, 1.5), 0.8, i % 3 ? (i & 1 ? '#c8102e' : '#ff6b7a') : '#f2c037', i % 4 === 0);   // 花瓣
    },
    openingSlash: function (x, y, dir, side, fin) {
      if (!seen(x, y)) return;
      var i, k, a = dir + side * 0.75, n = fin ? 22 : 12, len = fin ? 22 : 13;
      for (i = 0; i < n; i++) {
        k = i / (n - 1) - 0.5;
        spawn('spark', x + Math.cos(a) * k * len * 2, y + Math.sin(a) * k * len * 2, Math.cos(a) * 26, Math.sin(a) * 26, rnd(0.12, 0.26), 2, i % 3 ? '#ff2a3c' : '#ffffff', fin || i % 4 === 0);
      }
      if (!fin) {
        RS.add('thrust', { x: x - Math.cos(a) * len * 1.2, y: y - Math.sin(a) * len * 1.2, r: len * 2.4, a: a, th: 5, m: 'blood', at: 0.1, t: 0.9 });      // V0.30：每一刀在地上留一道
        FX.ring(x, y, 2, 12, 0.16, '#ff2a3c'); return;
      }
      for (i = -1; i <= 1; i += 2) RS.add('thrust', { x: x - Math.cos(dir + i * 0.75) * 32, y: y - Math.sin(dir + i * 0.75) * 32, r: 64, a: dir + i * 0.75, th: 9, m: 'blood', at: 0.16, t: 2.6 });
      RS.add('pool', { x: x, y: y, r: 36, m: 'mist', at: 0.3, t: 2.8 }); RS.add('burst', { x: x, y: y, r: 44, n: 15, m: 'blood', at: 0.3, t: 2.2 }); RS.mark('crack', { x: x, y: y, r: 26, n: 7, th: 3, m: 'blood', t: 8 });
      a = dir - 0.75;                                      // 交叉的另一道
      for (i = 0; i < n; i++) { k = i / (n - 1) - 0.5; spawn('spark', x + Math.cos(a) * k * len * 2, y + Math.sin(a) * k * len * 2, Math.cos(a) * 26, Math.sin(a) * 26, rnd(0.12, 0.26), 2, i % 3 ? '#ff2a3c' : '#ffffff', true); }
      blasts.push({ x: x, y: y, r: 12, age: 0, dur: 0.22, k: 1 });
      FX.ring(x, y, 3, 40, 0.42, '#ffffff'); FX.ring(x, y, 4, 32, 0.5, '#ff2a3c'); FX.ring(x, y, 2, 22, 0.36, '#f2c037'); FX.ring(x, y, 30, 6, 0.5, '#5a0c18');
      for (i = 0; i < Math.round(30 * QMULT[q()]); i++) { var b = rnd(0, 6.283), sp = rnd(70, 230); spawn(i % 4 ? 'spark' : 'blood', x, y, Math.cos(b) * sp, Math.sin(b) * sp, rnd(0.2, 0.5), 3, i % 5 ? CRIMSON[1 + (Math.random() * 3 | 0)] : '#f2c037', i & 1); }
      for (i = 0; i < curtains.length; i++) if (Math.hypot(curtains[i].x - x, curtains[i].y - y) < 40 && curtains[i].age < curtains[i].fin) curtains[i].age = curtains[i].fin;   // 布幕跟著落下
    },

    // 硬血術被打掉、護甲被飢餓剝掉：暗紅的碎片四散
    shards: function (x, y, col) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 12; i++) { var a = rnd(0, 6.283), sp = rnd(40, 130); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.25, 0.5), 4, i & 1 ? col : '#14121c', true); }
    },

    // ---------------------------------------------------------------- 溫迪戈（V0.6）：毀滅之戟、寒氣、進食。冰藍色為主，進食是血紅色。
    // 毀滅之戟蓄力中：冰屑往舉起來的戟尖聚（tx, ty = 戟尖），k = 蓄了多少（0~1）
    frostGather: function (tx, ty, k) {
      if (!seen(tx, ty)) return;
      var a = rnd(0, 6.283), d = rnd(8, 16 + 8 * k), life = rnd(0.18, 0.32);
      spawn('spark', tx + Math.cos(a) * d, ty + Math.sin(a) * d, -Math.cos(a) * d / life, -Math.sin(a) * d / life, life, 0, ICE[1 + (Math.random() * 3 | 0)], Math.random() < 0.3 + 0.4 * k);
    },
    // 擲出去的那一下：手邊一圈冰環，往後噴一把冰屑
    spearThrow: function (x, y, dir) {
      if (!seen(x, y)) return;
      RS.add('cone', { x: x, y: y, r: 34, a: dir + Math.PI, half: 0.8, m: 'chill', at: 0.18, t: 1 }); RS.add('ring', { x: x, y: y + 3, r: 18, th: 5, m: 'chill', at: 0.2, t: 0.9 });      // V0.30
      FX.ring(x, y, 3, 20, 0.22, '#dff4ff'); FX.ring(x, y, 2, 12, 0.16, '#9fd8ff');
      for (var i = 0; i < 14; i++) { var a = dir + Math.PI + rnd(-0.8, 0.8), sp = rnd(40, 160); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.45), 4, ICE[1 + (Math.random() * 4 | 0)], i & 1); }
    },
    // 飛行中的長戟：每一幀呼叫，後面拖一條冰霧和碎冰
    // from（V0.30）：這把長戟自己記著上一段霜痕留在哪（每飛 24 px 留一段）
    // hw（V0.44）：打得到多寬（離飛行的那條線幾個像素），霜痕畫一樣寬
    spearTrail: function (x, y, dir, from, hw) {
      if (from) { if (from.rx === undefined) { from.rx = x; from.ry = y; } else if (Math.hypot(x - from.rx, y - from.ry) >= 24) { RS.add('shaft', { x: from.rx, y: from.ry + 7, r: 26, a: dir, half: 0, th: (hw || 14) * 2, m: 'chill', at: 0.05, t: 1 }); RS.add('thrust', { x: from.rx, y: from.ry + 7, r: 30, a: dir, th: 7, m: 'ice', at: 0.05, t: 0.6 }); from.rx = x; from.ry = y; } }
      if (!seen(x, y)) return;
      var bx = -Math.cos(dir), by = -Math.sin(dir), n = q() === 0 ? 1 : 3, i;
      for (i = 0; i < n; i++) spawn('spark', x + bx * rnd(0, 14) + rnd(-2, 2), y + by * rnd(0, 14) + rnd(-2, 2), bx * rnd(10, 60) + rnd(-12, 12), by * rnd(10, 60) + rnd(-12, 12), rnd(0.18, 0.4), 3, ICE[1 + (Math.random() * 4 | 0)], Math.random() < 0.4);
      if (Math.random() < 0.6) spawn('dust', x + bx * 6, y + by * 6, rnd(-6, 6), -rnd(4, 14), rnd(0.3, 0.6), 2, Math.random() < 0.5 ? '#dff4ff' : '#9fd8ff', true);
    },
    // 被長戟穿過去的人：一道冰藍的貫穿線、碎冰從背後噴出去
    spearHit: function (x, y, dir) {
      if (!seen(x, y)) return;
      RS.add('cone', { x: x, y: y, r: 34, a: dir, half: 0.45, m: 'ice', at: 0.14, t: 1 });      // V0.30
      trail(x - Math.cos(dir) * 12, y - Math.sin(dir) * 12, x + Math.cos(dir) * 16, y + Math.sin(dir) * 16);
      FX.ring(x, y, 2, 16, 0.2, '#dff4ff'); FX.ring(x, y, 2, 9, 0.14, '#ffffff');
      for (var i = 0; i < 16; i++) { var a = dir + rnd(-0.5, 0.5), sp = rnd(70, 240); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.4), 4, ICE[(Math.random() * 5) | 0], Math.random() < 0.5); }
    },
    // 長戟落地：一圈衝擊往外炸開，地面裂開結霜，冰刺從地上竄起來
    spearLand: function (x, y, r) {
      RS.mark('crack', { x: x, y: y, r: r * 0.62, n: 8, th: 3, m: 'ice', t: 8 }); RS.mark('scorch', { x: x, y: y, r: 12, m: 'ice', t: 8 });      // V0.30：結著冰的大裂痕
      RS.add('burst', { x: x, y: y, r: r, n: 17, m: 'ice', at: 0.3, t: 1.2 }); RS.add('ring', { x: x, y: y, r: r * 0.9, th: 7, m: 'chill', at: 0.34, t: 1.2 });
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: r * 0.3, age: 0, dur: 0.16, k: 1 });
      FX.ring(x, y, 4, r + 6, 0.3, '#ffffff'); FX.ring(x, y, 3, r, 0.38, '#9fd8ff'); FX.ring(x, y, 2, r * 0.7, 0.3, '#5fb0e8'); FX.ring(x, y, 8, r * 1.2, 0.5, '#24486e');
      var n = Math.round(46 * QMULT[q()]), i, a, sp, dd;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(80, 300); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.55), 3.4, ICE[(Math.random() * 5) | 0], Math.random() < 0.5); }
      n = Math.round(20 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); dd = rnd(4, r * 0.85); spawn('spark', x + Math.cos(a) * dd, y + Math.sin(a) * dd, rnd(-6, 6), -rnd(60, 170), rnd(0.25, 0.6), 2.5, ICE[(Math.random() * 3) | 0], true); }   // 往上竄的冰刺
      n = Math.round(14 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(20, 80); spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 6, rnd(0.5, 1.0), 3, Math.random() < 0.5 ? '#dff4ff' : '#9fd8ff', true); }
    },
    // 長戟從地上拔起來飛回去 / 回到手上：一圈往內收的冰光
    spearCatch: function (x, y) {
      if (!seen(x, y)) return;
      RS.add('pool', { x: x, y: y, r: 11, m: 'chill', at: 0.16, t: 0.8 });      // V0.30
      FX.ring(x, y, 16, 3, 0.2, '#9fd8ff'); FX.ring(x, y, 9, 2, 0.14, '#ffffff');
      for (var i = 0; i < 8; i++) { var a = rnd(0, 6.283), sp = rnd(20, 80); spawn('spark', x, y - 2, Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.2, 0.4), 4, ICE[1 + (Math.random() * 3 | 0)], i & 1); }
    },
    // 站在寒氣裡的人：腳邊結霜、身上飄冰晶
    frostMote: function (x, y) {
      if (!seen(x, y)) return;
      spawn('spark', x + rnd(-6, 6), y + rnd(-6, 5), rnd(-6, 6), rnd(4, 16), rnd(0.35, 0.7), 1, ICE[1 + (Math.random() * 2 | 0)], Math.random() < 0.3);
      if (Math.random() < 0.4) spawn('dust', x + rnd(-5, 5), y + 4, rnd(-10, 10), -rnd(2, 8), rnd(0.4, 0.8), 2, '#dff4ff', false);
    },
    // 食人巫術：屍體的血肉被扯出來，一塊一塊飛進溫迪戈嘴裡（tx, ty）
    devour: function (x, y, tx, ty) {
      if (!seen(x, y) && !seen(tx, ty)) return;
      RS.add('pool', { x: x, y: y, r: 17, m: 'blood', at: 0.25, t: 1.2 }); RS.add('pool', { x: tx, y: ty + 2, r: 15, m: 'mist', at: 0.4, t: 1 });      // V0.30
      FX.ring(x, y, 3, 14, 0.3, '#c8102e'); FX.ring(tx, ty, 14, 3, 0.35, '#e5484d');
      var n = q() === 0 ? 10 : 22, i, life, sx, sy;
      for (i = 0; i < n; i++) {
        life = rnd(0.3, 0.75); sx = x + rnd(-5, 5); sy = y + rnd(-4, 4);
        spawn(i % 3 === 0 ? 'blood' : 'spark', sx, sy, (tx - sx) / life + rnd(-26, 26), (ty - 4 - sy) / life + rnd(-26, 26) - 30 * life, life, 0, i % 4 === 0 ? '#ffd0d6' : CRIMSON[2 + (Math.random() * 3 | 0)], i % 2 === 0);
      }
      if (S().blood) for (i = 0; i < 4; i++) addDecal(x + rnd(-7, 7), y + rnd(-6, 6), Math.random() < 0.4 ? 6 : 3);
    },
    // 進食中：嘴邊的血往下滴、碎肉四濺（每隔一小段時間呼叫一次）
    chew: function (x, y, dir) {
      if (!seen(x, y)) return;
      var mx = x + Math.cos(dir) * 4, my = y + Math.sin(dir) * 4 - 3, i;
      for (i = 0; i < 3; i++) spawn('blood', mx + rnd(-2, 2), my + rnd(-1, 2), rnd(-26, 26), rnd(-30, 20), rnd(0.25, 0.5), 2, bloodCol(), i === 0);
      spawn('spark', mx, my, rnd(-8, 8), rnd(18, 40), rnd(0.3, 0.5), 0, '#c8102e', false);
      if (S().blood && Math.random() < 0.5) addDecal(mx + rnd(-3, 3), y + 5 + rnd(-2, 2), 4);
    },
    // 食人巫術殺夠多人、生命上限提高的那一下：血紅的光柱往上衝，一圈一圈往外擴
    gorge: function (x, y) {
      if (!seen(x, y)) return;
      FX.ring(x, y, 4, 30, 0.5, '#e5484d'); FX.ring(x, y, 3, 20, 0.4, '#ffd0d6'); FX.ring(x, y, 2, 40, 0.65, '#8c1220');
      for (var i = 0; i < 30; i++) { var a = rnd(0, 6.283), d = rnd(2, 10); spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6 + 3, Math.cos(a) * 12, -rnd(50, 170), rnd(0.4, 0.9), 1.5, CRIMSON[(Math.random() * 4) | 0], i & 1); }
    },

    // ---------------------------------------------------------------- 喪屍模式 V0.9
    // 喪屍從地裡爬出來：地面裂開、泥土往上噴，一圈帶顏色（喪屍的 accent）的瘴氣
    // 一道雷：col 顏色、dur 秒、jag 折出去多遠、w = 2 粗一點、中間幾段白色
    zap: function (x0, y0, x1, y1, col, dur, jag, w) { if (zaps.length < 80 && (seen(x0, y0) || seen(x1, y1))) zaps.push({ x0: x0, y0: y0, x1: x1, y1: y1, c: col, dur: dur || 0.12, age: 0, jag: jag || 3, w: w || 1 }); },
    zombieRise: function (x, y, col) {
      RS.add('pool', { x: x, y: y + 3, r: 11, m: 'rot', at: 0.3, t: 0.9 });
      if (!seen(x, y)) return;
      FX.crack(x, y + 3);
      FX.ring(x, y + 3, 2, 12, 0.35, col || '#9cc26a');
      var n = q() === 0 ? 6 : 14, i, a;
      for (i = 0; i < n; i++) {
        a = rnd(0, 6.283);
        spawn('dust', x + Math.cos(a) * rnd(1, 5), y + 3 + Math.sin(a) * rnd(1, 3), Math.cos(a) * rnd(10, 30), -rnd(20, 70), rnd(0.35, 0.7), 3, i % 3 === 0 ? '#4a3b2a' : '#6b5a40', i & 1);
      }
      for (i = 0; i < 5; i++) spawn('spark', x + rnd(-4, 4), y + rnd(-2, 4), rnd(-6, 6), -rnd(12, 30), rnd(0.4, 0.8), 1, col || '#9cc26a', false);
    },
    // 被普通喪屍咬住（減速中）：傷口濺血、一點綠色的腐氣
    zombieBite: function (x, y, dir) {
      if (!seen(x, y)) return;
      for (var i = 0; i < 4; i++) { var a = dir + rnd(-0.8, 0.8), sp = rnd(15, 45); spawn('blood', x, y - 2, Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.2, 0.45), 3, bloodCol(), i === 0); }
      spawn('spark', x + rnd(-2, 2), y - 3, rnd(-8, 8), -rnd(10, 25), rnd(0.3, 0.5), 1, '#9cc26a', false);
    },

    // ---------------------------------------------------------------- 溫迪戈 V0.7.2：無止境的飢餓、主動的食人巫術（啃食）、超速進擊（盾擊）
    // 飢餓升級的那一下（lv = 升到第幾級）：血紅的光柱往上衝、一圈一圈往外擴、地面裂開，黑紅的碎屑往外噴；等級越高越大越兇
    hungerUp: function (x, y, lv) {
      RS.mark('crack', { x: x, y: y, r: 18 + 5 * lv, n: 6 + lv, th: 2 + lv * 0.5, m: 'ice', t: 8 });      // V0.30：等級越高裂得越大
      RS.add('burst', { x: x, y: y, r: 26 + 7 * lv, n: 13, m: 'blood', at: 0.4, t: 2 + 0.25 * lv }); RS.add('pool', { x: x, y: y, r: 20 + 5 * lv, m: 'chill', at: 0.45, t: 2 + 0.25 * lv });
      if (!seen(x, y)) return;
      var s = 1 + 0.3 * Math.max(0, lv - 1), i, a, d, sp, n;
      blasts.push({ x: x, y: y, r: 8 + 3 * lv, age: 0, dur: 0.22, k: 1 });
      FX.ring(x, y, 4, 30 * s, 0.5, '#e5484d'); FX.ring(x, y, 3, 20 * s, 0.4, '#ffd0d6'); FX.ring(x, y, 2, 42 * s, 0.7, '#8c1220');
      if (lv >= 3) FX.ring(x, y, 52 * s, 6, 0.5, '#5a0c18');                 // 第 3 級起多一圈往內收的暗紅（像把周圍吸進去）
      n = Math.round((26 + 10 * lv) * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = rnd(2, 10); spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6 + 3, Math.cos(a) * 14 * s, -rnd(60, 180 + 30 * lv), rnd(0.45, 1.0), 1.5, CRIMSON[(Math.random() * 4) | 0], i & 1); }
      n = Math.round((10 + 6 * lv) * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(60, 170) * s; spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.25, 0.55), 4, i % 3 ? '#14121c' : '#8c1220', true); }
    },
    // 有飢餓等級的溫迪戈身上一直冒的東西（每隔一小段時間呼叫一次；r = 身體多大）：第 3 級起黑紅的火星往上竄，第 4 級多一縷血霧
    hungerMote: function (x, y, lv, r) {
      if (!seen(x, y)) return;
      spawn('spark', x + rnd(-r, r), y + rnd(-r * 0.6, r * 0.4), rnd(-8, 8), -rnd(26, 60), rnd(0.3, 0.65), 2, Math.random() < 0.5 ? '#c8102e' : '#14121c', Math.random() < 0.5);
      if (lv >= 4 && Math.random() < 0.5) spawn('dust', x + rnd(-r, r), y + rnd(-r * 0.5, r * 0.3), rnd(-6, 6), -rnd(10, 24), rnd(0.5, 0.9), 2, '#5a0c18', true);
    },
    // 啃食抓到人（x, y = 溫迪戈；tx, ty = 被撲倒的人）：一圈血紅往內收，撲倒的地方揚起塵土、噴一把血
    gnawGrab: function (x, y, tx, ty, dir) {
      if (!seen(x, y) && !seen(tx, ty)) return;
      RS.add('cone', { x: tx, y: ty, r: 24, a: dir, half: 0.9, m: 'blood', at: 0.16, t: 0.9 });      // V0.30
      FX.ring(tx, ty, 18, 3, 0.3, '#c8102e'); FX.ring(tx, ty, 10, 2, 0.2, '#ffd0d6');
      FX.dust(tx, ty + 3, 8, 50);
      for (var i = 0; i < 10; i++) { var a = dir + rnd(-1.2, 1.2), sp = rnd(30, 110); spawn('blood', tx, ty, Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.2, 0.45), 4, bloodCol(), i < 3); }
    },
    // 咬一口（x, y = 被咬的人；tx, ty = 溫迪戈）：血噴出來，碎肉往溫迪戈的嘴裡飛
    gnawBite: function (x, y, tx, ty, dir) {
      if (!seen(x, y)) return;
      RS.add('pool', { x: x, y: y + 2, r: 13, m: 'blood', at: 0.14, t: 1 }); RS.add('cone', { x: x, y: y, r: 22, a: Math.random() * 6.28, half: 0.6, m: 'blood', at: 0.12, t: 0.8 });      // V0.30
      FX.ring(x, y, 2, 12, 0.18, '#e5484d');
      var n = q() === 0 ? 6 : 14, i, a, sp, life;
      for (i = 0; i < n; i++) {
        if (i & 1) { a = dir + rnd(-1.4, 1.4); sp = rnd(40, 150); spawn('blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.2, 0.5), 4, bloodCol(), i < 4); }
        else { life = rnd(0.2, 0.4); spawn('spark', x + rnd(-3, 3), y + rnd(-3, 3), (tx - x) / life + rnd(-20, 20), (ty - 4 - y) / life + rnd(-20, 20), life, 0, CRIMSON[1 + (Math.random() * 4 | 0)], i < 4); }
      }
      if (S().blood) addDecal(x + rnd(-4, 4), y + rnd(-3, 3), Math.random() < 0.5 ? 3 : 1);
    },
    // 超速進擊發動：盾前炸開一圈冰藍的衝擊，腳下噴一圈塵土
    onslaught: function (x, y, dir) {
      if (!seen(x, y)) return;
      RS.add('ring', { x: x, y: y, r: 30, th: 7, m: 'chill', at: 0.3, t: 1.1 }); RS.add('cone', { x: x + Math.cos(dir) * 10, y: y + Math.sin(dir) * 10, r: 34, a: dir, half: 1, m: 'ice', at: 0.2, t: 1 });      // V0.30
      var sx = x + Math.cos(dir) * 10, sy = y + Math.sin(dir) * 10, i, a, sp;
      FX.ring(sx, sy, 2, 18, 0.24, '#ffffff'); FX.ring(x, y, 4, 26, 0.34, '#9fd8ff'); FX.ring(x, y, 3, 36, 0.45, '#3a78b8');
      FX.dust(x, y + 4, 12, 70);
      for (i = 0; i < 18; i++) { a = dir + rnd(-1.3, 1.3); sp = rnd(50, 170); spawn('spark', sx, sy, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.18, 0.4), 4, ICE[(Math.random() * 4) | 0], i & 1); }
    },
    // 超速進擊中：盾前的氣流往身後吹（每隔一小段時間呼叫一次；moving = 正在跑，跑起來氣流更快、腳下揚塵）
    rushWind: function (x, y, dir, moving) {
      if (!seen(x, y)) return;
      var side = Math.random() < 0.5 ? 1 : -1, off = rnd(4, 11), d0 = rnd(8, 14), px = -Math.sin(dir) * off * side, py = Math.cos(dir) * off * side;
      var sp = moving ? rnd(90, 160) : rnd(40, 80);
      spawn('spark', x + Math.cos(dir) * d0 + px, y + Math.sin(dir) * d0 + py, -Math.cos(dir) * sp, -Math.sin(dir) * sp, rnd(0.12, 0.24), 1, Math.random() < 0.4 ? '#ffffff' : '#9fd8ff', false);
      if (moving && Math.random() < 0.35) spawn('dust', x - Math.cos(dir) * 4 + rnd(-3, 3), y + 5 + rnd(-1, 1), -Math.cos(dir) * rnd(20, 50), -Math.sin(dir) * rnd(20, 50), rnd(0.25, 0.45), 4, '#8a8d98', true);
    },
    // 盾擊：盾前一圈冰藍的衝擊往前炸開（hit = 撞到人：更大、多揚一把塵土）
    bash: function (x, y, dir, hit) {
      if (!seen(x, y)) return;
      RS.add('cone', { x: x, y: y, r: hit ? 26 : 16, a: dir, half: 0.75, m: hit ? 'ice' : 'chill', at: 0.1, t: hit ? 0.5 : 0.35 });      // V0.30
      var i, a, sp;
      FX.ring(x, y, 2, hit ? 14 : 9, 0.16, hit ? '#ffffff' : '#9fd8ff');
      for (i = 0; i < (hit ? 14 : 6); i++) { a = dir + rnd(-0.9, 0.9); sp = rnd(50, hit ? 200 : 110); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.12, 0.3), 4, ICE[(Math.random() * 4) | 0], i < 3); }
      if (hit) FX.dust(x, y + 3, 6, 60);
    },

    // ---------------------------------------------------------------- 巫妖（V0.8）：法陣、符文、青綠色的靈火。陰影放的那一份（dark）用深紫色、小一號
    SOUL: SOUL, ARCANE: ARCANE, sigil: sigil, glyph: glyph,
    // 地上一個轉一下就淡掉的法陣。spin 轉速（弧度/秒）、grow = 一開始從小長到大
    sigilAt: function (x, y, r, dur, col, col2, spin, grow) {
      if (sigils.length >= 48) sigils.shift();
      sigils.push({ x: x, y: y, r: r, age: 0, dur: dur, c: col || SOUL[2], c2: col2 || SOUL[4], spin: spin === undefined ? 1.6 : spin, grow: grow !== false, seed: (Math.random() * 97) | 0 });
    },
    // 一把靈火往四周噴（n 顆，speed 速度上限）；pal = 用哪一組顏色
    soulBurst: function (x, y, n, speed, pal) {
      if (!seen(x, y)) return;
      n = Math.max(1, Math.round(n * QMULT[q()]));
      for (var i = 0; i < n; i++) { var a = rnd(0, 6.283), sp = rnd(0.2, 1) * (speed || 120); spawn(pal === ARCANE ? 'arc' : 'soul', x + rnd(-2, 2), y + rnd(-2, 2), Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.3, 0.7), 3, '', Math.random() < 0.5); }
    },
    // 幾個符文往上飄（法陣上、咒印引爆時）
    runes: function (x, y, n, spread, col) {
      if (!seen(x, y)) return;
      for (var i = 0; i < n; i++) { var p = spawn('rune', x + rnd(-spread, spread), y + rnd(-spread, spread) * 0.7, rnd(-10, 10), -rnd(18, 46), rnd(0.5, 1.0), 1.2, col || SOUL[2], false); p.gl = (Math.random() * 10) | 0; }
    },
    // 施法的那一下（在巫妖或陰影身上）：腳下一個法陣、一圈光、符文往上飄
    lichCast: function (x, y, dark) {
      var P = dark ? ARCANE : SOUL;
      FX.sigilAt(x, y + 3, dark ? 12 : 17, dark ? 0.5 : 0.7, P[2], P[4], dark ? -3 : 3);
      if (!seen(x, y)) return;
      FX.ring(x, y + 3, 3, dark ? 14 : 22, 0.3, P[1]);
      FX.runes(x, y - 2, dark ? 3 : 6, 9, P[1]);
      FX.soulBurst(x, y, dark ? 5 : 10, 70, P);
    },
    // 燎原烈火放出去的那一下：起點一個法陣，一大口靈火往前噴成扇形
    fireWave: function (x, y, ang, arc, r, dark) {
      var rm = dark ? 'arcane' : 'rune'; RS.add('runes', { x: x + Math.cos(ang) * r * 0.55, y: y + Math.sin(ang) * r * 0.55, r: r * 0.42, m: rm, dim: 0.5, at: 0.45, t: 1.2 }); RS.mark('scorch', { x: x, y: y + 2, r: dark ? 8 : 13, m: rm, t: 5 });      // V0.31
      var P = dark ? ARCANE : SOUL, half = arc * Math.PI / 360, n = Math.round((dark ? 26 : 60) * QMULT[q()]), i, a, sp;
      FX.sigilAt(x, y + 2, dark ? 12 : 18, 0.9, P[1], P[3], 4);
      if (!seen(x, y)) return;
      blasts.push({ x: x + Math.cos(ang) * 8, y: y + Math.sin(ang) * 8, r: dark ? 6 : 10, age: 0, dur: 0.2, k: dark ? 4 : 3 });
      for (i = 0; i < n; i++) { a = ang + rnd(-1, 1) * half; sp = rnd(0.35, 1) * r * 1.9; spawn(dark ? 'arc' : 'soul', x + Math.cos(a) * 6, y + Math.sin(a) * 6, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.3, 0.6), 1.6, '', Math.random() < 0.6); }
      FX.ring(x, y, 4, 26, 0.3, P[0]);
    },
    // 古老的窸窣放出去的那一下：腳下的法陣、一圈黑影往外衝
    whisperBurst: function (x, y, r, dark) {
      RS.add('ring', { x: x, y: y, r: r * 0.92, th: 7, m: 'arcane', dim: 0.9, at: 0.45, t: 1.1 }); RS.add('runes', { x: x, y: y, r: r * (dark ? 0.4 : 0.75), m: 'arcane', at: 0.4, t: 1.2 }); if (!dark) RS.add('pool', { x: x, y: y, r: r * 0.4, m: 'arcane', dim: 1.5, al: 0.7, at: 0.4, t: 1.2 });      // V0.31
      FX.sigilAt(x, y + 2, dark ? 12 : 18, 0.8, ARCANE[2], ARCANE[4], -2.4);
      if (!seen(x, y)) return;
      var n = Math.round((dark ? 14 : 30) * QMULT[q()]), i, a, sp;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(0.5, 1) * r * 1.6; spawn('dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.5, 0.9), 1.2, Math.random() < 0.6 ? '#0c0816' : ARCANE[5], true); }
      FX.ring(x, y, 4, r * 0.5, 0.4, ARCANE[3]); FX.ring(x, y, 2, r * 0.3, 0.3, '#0c0816');
    },
    // 安息之臂施放：指定地點一圈光往內收（大法陣本身照伺服器的清單畫）
    armsCall: function (x, y, r, dark) {
      var P = dark ? ARCANE : SOUL;
      if (!seen(x, y)) return;
      FX.ring(x, y, r + 14, r, 0.4, P[1]); FX.ring(x, y, r * 0.5, 4, 0.5, P[3]);
      FX.runes(x, y, dark ? 4 : 10, r * 0.7, P[2]);
    },
    // 安息之臂的一隻手：小法陣亮起 warn 秒後捶下來（之後的動畫都在這裡自己跑）
    hand: function (x, y, r, warn, dark) {
      if (hands.length >= 48) hands.shift();
      hands.push({ x: x, y: y, r: r, warn: Math.max(0.05, warn), age: 0, dur: Math.max(0.05, warn) + 0.75, dark: !!dark, hit: false, seed: (Math.random() * 97) | 0 });
    },
    // 扭曲之火施放：指定地點空間往內縮一下
    vortexCall: function (x, y, r, dark) {
      var P = dark ? ARCANE : SOUL;
      if (!seen(x, y)) return;
      FX.ring(x, y, r, 3, 0.3, P[1]); FX.ring(x, y, r * 0.6, 2, 0.25, '#ffffff');
      var n = Math.round((dark ? 12 : 28) * QMULT[q()]), i, a, d, life;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = r * rnd(0.6, 1.1); life = rnd(0.2, 0.35); spawn(dark ? 'arc' : 'soul', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d / life, -Math.sin(a) * d / life, life, 0, '', i & 1); }
    },
    // 響徹雲霄的恐懼：一整圈的大法陣閃一下，紫黑色的波一圈一圈往外推到底
    dread: function (x, y, r, dark) {
      RS.add('ring', { x: x, y: y, r: r * 0.95, th: 7, m: 'arcane', dim: 0.9, at: 0.45, t: 1.2 }); RS.add('runes', { x: x, y: y, r: r * (dark ? 0.45 : 0.8), m: 'arcane', at: 0.35, t: 1.2 }); if (!dark) RS.add('pool', { x: x, y: y, r: r * 0.4, m: 'arcane', dim: 1.4, al: 0.7, at: 0.35, t: 1.2 });      // V0.31
      FX.sigilAt(x, y, r, dark ? 0.5 : 0.8, ARCANE[2], ARCANE[4], dark ? -0.8 : 0.8, false);
      FX.sigilAt(x, y, r * 0.45, dark ? 0.5 : 0.9, ARCANE[1], ARCANE[3], -2.2);
      if (!seen(x, y) && !seen(x + r, y) && !seen(x - r, y) && !seen(x, y + r) && !seen(x, y - r)) return;
      blasts.push({ x: x, y: y, r: dark ? 8 : 14, age: 0, dur: 0.22, k: 4 });
      FX.ring(x, y, 6, r, 0.45, ARCANE[1]); FX.ring(x, y, 4, r * 0.8, 0.55, ARCANE[3]); FX.ring(x, y, 3, r * 0.55, 0.4, '#ffffff'); FX.ring(x, y, 10, r * 1.08, 0.7, ARCANE[5]);
      var n = Math.round((dark ? 30 : 80) * QMULT[q()]), i, a, sp;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(0.5, 1) * r * 2.2; spawn(i % 3 ? 'arc' : 'dust', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.35, 0.7), 1.4, i % 3 ? '' : '#0c0816', true); }
      FX.runes(x, y, dark ? 4 : 12, r * 0.5, ARCANE[1]);
    },
    // 陷入混亂的人身上炸出一圈紫光
    dreadHit: function (x, y) {
      RS.add('pool', { x: x, y: y + 2, r: 11, m: 'arcane', at: 0.25, t: 0.8 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 14, 3, 0.3, ARCANE[2]); FX.ring(x, y, 3, 12, 0.25, ARCANE[0]);
      for (var i = 0; i < 8; i++) { var a = rnd(0, 6.283), sp = rnd(30, 90); spawn('arc', x, y - 4, Math.cos(a) * sp, Math.sin(a) * sp - 20, rnd(0.25, 0.5), 3, '', i & 1); }
    },
    // 融合之線施放：指定地點的法陣、往外甩出去的靈線
    tether: function (x, y, r, dark) {
      var rm = dark ? 'arcane' : 'rune'; RS.add('ring', { x: x, y: y, r: r * 0.95, th: 7, m: rm, dim: 0.9, at: 0.35, t: dark ? 1.2 : 2 }); RS.add('runes', { x: x, y: y, r: r * 0.8, m: rm, at: 0.35, t: dark ? 1.2 : 2.4 });      // V0.31
      var P = dark ? ARCANE : SOUL;
      FX.sigilAt(x, y, r, dark ? 0.45 : 0.7, P[1], P[4], 1.2, false);
      FX.sigilAt(x, y, 16, 0.8, P[0], P[3], -3);
      if (!seen(x, y)) return;
      FX.ring(x, y, 4, r, 0.35, P[1]);
      for (var i = 0; i < 12; i++) { var a = i * 0.5236, sp = r * 2.4; spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3, 2.5, i & 1 ? P[1] : '#ffffff', false); }
    },
    // 被靈線串上的人：一圈光往身上收
    tetherHit: function (x, y) {
      RS.add('pool', { x: x, y: y + 2, r: 12, m: 'rune', at: 0.25, t: 0.9 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 16, 4, 0.3, SOUL[1]); FX.ring(x, y, 3, 10, 0.2, '#ffffff');
    },
    // 空間巫術：出發點（x0, y0）和落點（x1, y1）各一個法陣和一道光柱，中間一串殘影
    blink: function (x0, y0, x1, y1) {
      RS.add('pool', { x: x0, y: y0 + 3, r: 15, m: 'arcane', at: 0.3, t: 1.1 }); RS.add('runes', { x: x1, y: y1 + 3, r: 26, m: 'rune', at: 0.5, t: 1.2 }); RS.add('runes', { x: x0, y: y0 + 3, r: 22, m: 'arcane', at: 0.5, t: 1.2 }); RS.mark('scorch', { x: x1, y: y1 + 3, r: 9, m: 'rune', t: 5 });      // V0.31：出發點和落點本來就各有一個法陣，中間不留
      var i, k, n, d = Math.hypot(x1 - x0, y1 - y0);
      FX.sigilAt(x0, y0 + 3, 15, 1.1, ARCANE[2], ARCANE[4], -3.2);
      FX.sigilAt(x1, y1 + 3, 15, 1.1, SOUL[2], ARCANE[3], 3.2);
      if (seen(x0, y0)) {
        FX.ring(x0, y0, 16, 2, 0.25, ARCANE[1]);
        for (i = 0; i < 16; i++) spawn('arc', x0 + rnd(-6, 6), y0 + rnd(-4, 6), rnd(-10, 10), -rnd(40, 150), rnd(0.3, 0.6), 1.5, '', i & 1);
      }
      if (seen(x1, y1)) {
        blasts.push({ x: x1, y: y1 - 2, r: 8, age: 0, dur: 0.18, k: 3 });
        FX.ring(x1, y1, 2, 20, 0.3, SOUL[1]); FX.ring(x1, y1, 3, 12, 0.22, '#ffffff');
        for (i = 0; i < 18; i++) spawn('soul', x1 + rnd(-6, 6), y1 + rnd(-4, 6), rnd(-12, 12), -rnd(40, 160), rnd(0.3, 0.65), 1.5, '', i & 1);
        FX.runes(x1, y1 - 2, 5, 8, SOUL[1]);
      }
      n = Math.min(26, Math.round(d / 9));
      for (i = 1; i < n; i++) { k = i / n; if (seen(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)) spawn(i & 1 ? 'arc' : 'soul', x0 + (x1 - x0) * k + rnd(-2, 2), y0 + (y1 - y0) * k - 4 + rnd(-3, 3), rnd(-6, 6), -rnd(4, 20), 0.25 + 0.3 * k, 1, '', false); }
    },
    // 換技能組：卷軸翻頁，一圈那一套顏色的光
    setSwap: function (x, y, second) {
      RS.add('ring', { x: x, y: y + 2, r: 15, th: 5, m: second ? 'arcane' : 'rune', at: 0.2, t: 0.8 }); RS.add('runes', { x: x, y: y + 2, r: 19, m: second ? 'arcane' : 'rune', at: 0.2, t: 0.9 });
      var P = second ? ARCANE : SOUL;
      if (!seen(x, y)) return;
      FX.ring(x, y, 3, 16, 0.25, P[1]); FX.ring(x, y, 14, 6, 0.3, P[3]);
      FX.runes(x, y - 4, 4, 7, P[1]);
    },
    // 咒言從卷軸飛出去的那一下、打到東西的那一下
    runeMuzzle: function (x, y, ang, dark) {
      if (!seen(x, y)) return;
      var P = dark ? ARCANE : SOUL;
      FX.ring(x, y, 1, 6, 0.14, P[1]);
      for (var i = 0; i < 4; i++) { var a = ang + rnd(-0.7, 0.7), sp = rnd(30, 80); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.1, 0.22), 3, P[1 + (i & 1)], false); }
    },
    runeHit: function (x, y, dark) {
      if (!seen(x, y)) return;
      var P = dark ? ARCANE : SOUL;
      FX.ring(x, y, 1, 7, 0.16, P[1]);
      var p = spawn('rune', x, y - 2, rnd(-8, 8), -rnd(14, 30), 0.4, 1.5, P[1], false); p.gl = (Math.random() * 10) | 0;
      for (var i = 0; i < 5; i++) { var a = rnd(0, 6.283), sp = rnd(20, 70); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.1, 0.25), 4, P[1 + (i % 3)], false); }
    },
    // 刻下一層咒印：一個符文落在身上，一圈細細的光
    markOn: function (x, y, n) {
      if (!seen(x, y)) return;
      FX.ring(x, y - 2, 9, 3, 0.2, SOUL[2]);
      if (n >= 3) { FX.ring(x, y - 2, 3, 13, 0.25, SOUL[0]); FX.runes(x, y - 6, 3, 6, SOUL[0]); }
    },
    // 引爆咒印（n 層）：符文一個一個炸開，層數越多越大
    markBoom: function (x, y, n) {
      RS.add('burst', { x: x, y: y, r: 12 + 6 * n, n: 9 + 2 * n, m: 'rune', at: 0.18, t: 0.8 + 0.1 * n }); RS.add('runes', { x: x, y: y, r: 12 + 7 * n, m: 'rune', at: 0.25, t: 1 + 0.1 * n });      // V0.31
      FX.sigilAt(x, y + 2, 8 + 3 * n, 0.45, SOUL[0], SOUL[2], 6);
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y - 2, r: 4 + 2 * n, age: 0, dur: 0.18, k: 3 });
      FX.ring(x, y - 2, 2, 10 + 5 * n, 0.25, SOUL[0]); FX.ring(x, y - 2, 2, 6 + 3 * n, 0.2, SOUL[2]);
      var i, a, sp, p, m = 4 * n;
      for (i = 0; i < m; i++) { a = i * 6.283 / m; sp = rnd(50, 110); p = spawn('rune', x, y - 2, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.3, 0.55), 3.5, i & 1 ? SOUL[0] : SOUL[2], false); p.gl = i; }
      FX.soulBurst(x, y - 2, 6 * n, 140, SOUL);
    },
    // 巫妖的技能打中人：一把靈火（或陰影的紫火）從傷口噴出去，不是只有血
    soulHit: function (x, y, dir, power, dark) {
      if (!seen(x, y)) return;
      var n = Math.max(2, Math.round(6 * power * QMULT[q()])), i, a, sp;
      FX.ring(x, y, 2, 6 + 5 * power, 0.16, dark ? ARCANE[1] : SOUL[1]);
      for (i = 0; i < n; i++) { a = dir + rnd(-0.9, 0.9); sp = rnd(40, 140) * (0.6 + 0.3 * power); spawn(dark ? 'arc' : 'soul', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.2, 0.45), 3, '', i < 2); }
    },
    // 陰影：kind 0 被打散（黑影四散）、1 重新凝聚（黑影往中間聚）、2 挨打（抖一下）、3 跟著瞬移
    shadePuff: function (x, y, kind) {
      if (kind === 0) RS.add('pool', { x: x, y: y, r: 14, m: 'arcane', dim: 1.4, at: 0.25, t: 1 });
      if (kind === 1) FX.sigilAt(x, y + 3, 11, 0.6, ARCANE[2], ARCANE[4], -3);
      if (!seen(x, y)) return;
      var i, a, d, life, n = kind === 2 ? 5 : 16;
      if (kind === 1 || kind === 3) {
        FX.ring(x, y, 14, 3, 0.3, ARCANE[2]);
        for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = rnd(10, 18); life = rnd(0.22, 0.4); spawn('dust', x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d / life, -Math.sin(a) * d / life, life, 0, i & 1 ? '#0c0816' : ARCANE[5], true); }
      } else {
        if (kind === 0) { FX.ring(x, y, 3, 16, 0.3, ARCANE[3]); FX.ring(x, y, 2, 10, 0.2, '#0c0816'); }
        for (i = 0; i < n; i++) { a = rnd(0, 6.283); d = rnd(20, kind === 0 ? 90 : 50); spawn('dust', x + rnd(-3, 3), y + rnd(-5, 3), Math.cos(a) * d, Math.sin(a) * d - 10, rnd(0.35, 0.7), 3, i % 3 ? '#0c0816' : ARCANE[4], true); }
      }
    },
    // 帶著狀態的人身上持續冒的小東西（每隔一小段時間呼叫一次）：0 巫妖眼窩和卷軸的靈火、1 陰影的黑煙、2 被窸窣罩住、3 混亂、4 站在火裡
    lichMote: function (x, y, kind) {
      if (!seen(x, y)) return;
      if (kind === 0) spawn('soul', x + rnd(-2, 2), y + rnd(-2, 1), rnd(-5, 5), -rnd(12, 30), rnd(0.3, 0.55), 2, '', false);
      else if (kind === 1) spawn('dust', x + rnd(-4, 4), y + rnd(-6, 4), rnd(-6, 6), -rnd(6, 18), rnd(0.4, 0.8), 2, Math.random() < 0.7 ? '#0c0816' : ARCANE[5], Math.random() < 0.4);
      else if (kind === 2) spawn('dust', x + rnd(-6, 6), y + rnd(-10, 0), rnd(-10, 10), rnd(-8, 8), rnd(0.4, 0.8), 2, Math.random() < 0.7 ? '#0c0816' : ARCANE[4], true);
      else if (kind === 3) spawn('arc', x + rnd(-5, 5), y + rnd(-10, -2), rnd(-16, 16), -rnd(10, 30), rnd(0.25, 0.5), 2, '', false);
      else spawn('soul', x + rnd(-4, 4), y + rnd(-2, 5), rnd(-6, 6), -rnd(20, 44), rnd(0.3, 0.6), 2, '', Math.random() < 0.4);
    },
    /*
     * 留在場上的法術每一幀冒的粒子（zones = Net.zones 的格式；清單裡的每一個都呼叫一次）：
     * 燃燒的地面一直往上竄靈火、漩渦把火星捲進去、安息之臂的法陣飄符文、擴散中的黑影拖著黑煙。牆擋得住的地方不冒（跟伺服器的判定一致）。
     */
    zoneFx: function (z, nowS) {
      var left = z.until - nowS, age = nowS - z.born, MAP = PA.MAP, P = z.shade ? ARCANE : SOUL, pt = z.shade ? 'arc' : 'soul', n, i, a, d, x, y;
      if (left <= 0) return;
      if (z.kind >= 5) { if (PA.Requiem) PA.Requiem.zoneFx(z, nowS); return; }      // 食腐者之王的祭壇、死亡風暴、鐘盤
      if (z.kind === 1) {
        var front = Math.min(z.r, age * z.p1 + 4), half = z.arc * Math.PI / 360, spreading = age * z.p1 < z.r;
        n = (z.shade ? 1 : 2) + (spreading ? 3 : 0); if (q() === 0) n = Math.ceil(n / 2);
        for (i = 0; i < n; i++) {
          a = z.ang + rnd(-1, 1) * half; d = spreading && i >= 2 ? front - rnd(0, 8) : Math.sqrt(Math.random()) * front;
          x = z.x + Math.cos(a) * d; y = z.y + Math.sin(a) * d;
          if (!seen(x, y) || (MAP && MAP.lineOfSight && !MAP.lineOfSight(z.x, z.y, x, y))) continue;
          spawn(pt, x, y, rnd(-6, 6) + (spreading ? Math.cos(a) * 30 : 0), -rnd(16, 50) + (spreading ? Math.sin(a) * 30 : 0), rnd(0.3, 0.7), 1.6, '', Math.random() < (left < 1 ? 0.2 : 0.55));
        }
      } else if (z.kind === 2) {
        if (age < z.p1 || !seen(z.x, z.y)) return;
        n = q() === 0 ? 1 : (z.shade ? 1 : 3);
        for (i = 0; i < n; i++) {                              // 從邊上被捲進去：切線方向加一點往內
          a = rnd(0, 6.283); d = z.r * rnd(0.7, 1.05); var life = rnd(0.35, 0.6), tx = -Math.sin(a), ty = Math.cos(a);
          spawn(Math.random() < 0.25 ? 'arc' : pt, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, tx * d * 1.6 - Math.cos(a) * d / life, ty * d * 1.6 - Math.sin(a) * d / life, life, 1.2, '', Math.random() < 0.4);
        }
        if (Math.random() < 0.5) spawn(pt, z.x + rnd(-3, 3), z.y + rnd(-3, 3), rnd(-10, 10), -rnd(30, 80), rnd(0.3, 0.55), 1.5, '', true);
      } else if (z.kind === 3) {
        if (Math.random() < (z.shade ? 0.1 : 0.3)) { a = rnd(0, 6.283); d = Math.sqrt(Math.random()) * z.r; FX.runes(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, 1, 1, P[2]); }
      } else if (z.kind === 4) {
        if (age > z.p1) return;
        var f = z.r * Math.min(1, age / z.p1);
        n = q() === 0 ? 2 : 5;
        for (i = 0; i < n; i++) { a = rnd(0, 6.283); x = z.x + Math.cos(a) * f; y = z.y + Math.sin(a) * f; if (seen(x, y)) spawn('dust', x, y, Math.cos(a) * rnd(10, 40), Math.sin(a) * rnd(10, 40) - 6, rnd(0.4, 0.8), 2, Math.random() < 0.7 ? '#0c0816' : ARCANE[5], true); }
      }
    },

    // ---------------------------------------------------------------- 血宴君王（V0.9.4）：血紅與金色。事件的格式在 server/monarch.js 開頭
    GOLD: GOLD, CRIMSON: CRIMSON,
    // 一把血珠和金屑往四周噴（n 顆、速度上限 speed、gold = 金屑佔幾成）
    royalSpray: function (x, y, n, speed, gold) {
      if (!seen(x, y)) return;
      n = Math.max(1, Math.round(n * QMULT[q()]));
      for (var i = 0; i < n; i++) { var a = rnd(0, 6.283), sp = rnd(0.25, 1) * speed; spawn(i % 5 === 0 ? 'blood' : 'spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 14, rnd(0.2, 0.55), 3.2, Math.random() < (gold || 0) ? GOLD[1 + (Math.random() * 3 | 0)] : CRIMSON[1 + (Math.random() * 4 | 0)], i & 1); }
    },
    // 一串血珠沿著弧線從 (x0, y0) 流進 (x1, y1)（不墜王座抽血、收割血跡、御膳吸血）
    bloodFlow: function (x0, y0, x1, y1, n) {
      if (flows.length > 40 || (!seen(x0, y0) && !seen(x1, y1))) return;
      var mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0, side = Math.random() < 0.5 ? -1 : 1;
      flows.push({ x0: x0, y0: y0, x1: x1, y1: y1 - 4, cx: mx - dy * 0.3 * side, cy: my + dx * 0.3 * side - 10, age: 0, dur: 0.4, n: n || 7 });
    },
    // 君主之刃打中：一道猩紅的斬痕、幾點金屑
    kingSlash: function (x, y, dir, fin) {
      var kl = fin ? 48 : 30, ka = dir + 1.2; RS.add('thrust', { x: x - Math.cos(ka) * kl / 2, y: y - Math.sin(ka) * kl / 2, r: kl, a: ka, th: fin ? 6 : 4, m: 'blood', at: 0.08, t: fin ? 0.5 : 0.4 });      // V0.31
      if (!seen(x, y)) return;
      var a = dir + 1.2, n = fin ? 16 : 9, len = fin ? 16 : 10, i, k;
      for (i = 0; i < n; i++) { k = i / (n - 1) - 0.5; spawn('spark', x + Math.cos(a) * k * len * 2, y + Math.sin(a) * k * len * 2, Math.cos(dir) * 30, Math.sin(dir) * 30, rnd(0.1, 0.22), 2, i % 4 === 0 ? GOLD[1] : (i & 1 ? '#ff2a3c' : '#ffd0d6'), fin); }
      FX.ring(x, y, 2, fin ? 16 : 10, 0.15, '#ff2a3c');
    },
    // 擲出凝血矛的那一下：手邊一圈血光，往後甩一把血珠
    spearCast: function (x, y, ang) {
      RS.add('cone', { x: x, y: y, r: 20, a: ang + Math.PI, half: 0.7, m: 'blood', at: 0.08, t: 0.4 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 2, 11, 0.16, '#ff2a3c'); FX.ring(x, y, 1, 6, 0.1, '#ffd0d6');
      for (var i = 0; i < 9; i++) { var a = ang + Math.PI + rnd(-0.9, 0.9), sp = rnd(30, 110); spawn(i < 2 ? 'blood' : 'spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.15, 0.32), 4, CRIMSON[1 + (Math.random() * 4 | 0)], i & 1); }
    },
    // 血矛貫穿一個人：一道穿過去的亮線、血從背後噴出去
    spearPierce: function (x, y, dir, small) {
      RS.add('thrust', { x: x - Math.cos(dir) * 8, y: y - Math.sin(dir) * 8, r: small ? 24 : 38, a: dir, th: small ? 3 : 6, m: 'blood', dim: small ? 1.2 : 0.01, at: 0.06, t: 0.5 });      // V0.31
      if (!seen(x, y)) return;
      trail(x - Math.cos(dir) * 10, y - Math.sin(dir) * 10, x + Math.cos(dir) * 14, y + Math.sin(dir) * 14);
      FX.ring(x, y, 2, small ? 9 : 13, 0.16, '#ff2a3c');
      for (var i = 0; i < (small ? 6 : 12); i++) { var a = dir + rnd(-0.45, 0.45), sp = rnd(60, 200); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.12, 0.3), 4, CRIMSON[(Math.random() * 5) | 0], i & 1); }
    },
    // 血矛飛到底或撞到牆：碎成一把血晶
    spearShatter: function (x, y, dir, small) {
      RS.add('cone', { x: x, y: y, r: small ? 14 : 20, a: dir + Math.PI, half: 0.9, m: 'blood', at: 0.08, t: 0.45 });
      if (S().blood) addDecal(x, y, small ? 1 : 2);
      for (var i = 0; i < (small ? 4 : 8); i++) { var a = dir + Math.PI + rnd(-1.2, 1.2), sp = rnd(20, 90); spawn('spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.15, 0.35), 4, i % 3 ? CRIMSON[2 + (Math.random() * 3 | 0)] : '#ffd0d6', true); }
    },
    // 回復溢出來變成溢血護盾：血珠從腳下往上浮、在身邊繞成一圈
    shieldGain: function (x, y, n) {
      if (!seen(x, y)) return;
      FX.ring(x, y - 2, 20, 13, 0.3, '#ff6b7a'); FX.ring(x, y - 2, 4, 14, 0.25, '#ffd0d6');
      for (var i = 0; i < Math.min(14, 4 + (n >> 2)); i++) { var a = rnd(0, 6.283); spawn('spark', x + Math.cos(a) * 13, y + Math.sin(a) * 7 + 4, -Math.sin(a) * 30, -rnd(20, 50), rnd(0.3, 0.55), 1.5, i % 4 ? '#ff6b7a' : '#ffd0d6', i < 4); }
    },
    // 溢血護盾擋下傷害：被打的地方濺起一片血膜；broke = 這一下把護盾打光了
    shieldHit: function (x, y, dir, broke) {
      if (broke) { RS.add('burst', { x: x, y: y, r: 24, n: 11, m: 'blood', at: 0.2, t: 1 }); RS.add('pool', { x: x, y: y, r: 14, m: 'mist', at: 0.24, t: 1 }); }      // V0.31
      if (!seen(x, y)) return;
      var i, a, sp, n = broke ? 20 : 8;
      FX.ring(x, y, 3, broke ? 20 : 11, 0.2, '#ff6b7a'); if (broke) { FX.ring(x, y, 16, 3, 0.3, CRIMSON[4]); blasts.push({ x: x, y: y, r: 7, age: 0, dur: 0.16, k: 2 }); }
      for (i = 0; i < n; i++) { a = dir + Math.PI + rnd(-1.4, 1.4); sp = rnd(40, broke ? 170 : 110); spawn(i % 3 ? 'spark' : 'blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp - 16, rnd(0.2, 0.45), 4, i % 3 ? '#ff6b7a' : '#ffd0d6', i & 1); }
    },
    // 不墜王座：進入狀態的那一下——腳下炸開一個金紅的大法陣、一道金光從天上打下來、血和金屑往上衝
    undyingStart: function (x, y, r) {
      RS.mark('crack', { x: x, y: y + 3, r: 34, n: 8, th: 3, m: 'blood', t: 8 }); RS.add('burst', { x: x, y: y, r: r * 0.7, n: 16, m: 'blood', at: 0.45, t: 2.4 }); RS.add('pool', { x: x, y: y, r: r * 0.45, m: 'mist', at: 0.5, t: 2.8 });      // V0.31
      FX.sigilAt(x, y + 3, 30, 1.0, GOLD[2], CRIMSON[3], 2.4);
      FX.ring(x, y, 6, r, 0.6, CRIMSON[2]); FX.ring(x, y, 4, r * 0.6, 0.45, GOLD[2]); FX.ring(x, y, 2, 26, 0.3, '#ffffff'); FX.ring(x, y, r, 10, 0.7, CRIMSON[4]);
      blasts.push({ x: x, y: y - 4, r: 16, age: 0, dur: 0.4, k: 2 });
      FX.zap(x, y - 90, x, y - 6, GOLD[1], 0.25, 4, 2); FX.zap(x, y - 90, x, y - 6, '#ffffff', 0.15, 2, 2);
      if (!seen(x, y)) return;
      FX.crack(x, y + 3);
      var i, a, n = Math.round(40 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); spawn('spark', x + Math.cos(a) * rnd(2, 12), y + Math.sin(a) * rnd(1, 6) + 3, Math.cos(a) * 16, -rnd(60, 200), rnd(0.4, 0.95), 1.4, i % 3 ? CRIMSON[(Math.random() * 4) | 0] : GOLD[1 + (Math.random() * 2 | 0)], i & 1); }
    },
    // 不墜王座抽血的每一跳：被抽的人身上一圈紅，血沿著弧線流向君王
    undyingDrain: function (x, y, tx, ty) { FX.ring(x, y, 2, 9, 0.2, CRIMSON[2]); FX.bloodFlow(x, y - 3, tx, ty, 6); },
    undyingEnd: function (x, y) {
      RS.add('ring', { x: x, y: y + 2, r: 22, th: 6, m: 'mist', at: 0.3, t: 1.1 });
      if (!seen(x, y)) return;
      FX.ring(x, y, 26, 6, 0.4, GOLD[2]); FX.ring(x, y, 4, 22, 0.35, '#ffd0d6');
      for (var i = 0; i < 12; i++) { var a = rnd(0, 6.283); spawn('spark', x + Math.cos(a) * 9, y + Math.sin(a) * 5 + 3, Math.cos(a) * 10, -rnd(20, 60), rnd(0.3, 0.6), 2, i & 1 ? GOLD[1] : '#ff6b7a', i < 4); }
    },
    // 血稅：收割一灘血跡（血從地上流進身體裡）、層數增加的那一下
    harvestTake: function (x0, y0, x1, y1) {
      FX.bloodFlow(x0, y0, x1, y1 - 4, 5);
      if (seen(x0, y0)) { FX.ring(x0, y0, 7, 2, 0.25, CRIMSON[2]); for (var i = 0; i < 4; i++) spawn('spark', x0 + rnd(-3, 3), y0 + rnd(-2, 2), rnd(-8, 8), -rnd(20, 44), rnd(0.2, 0.4), 2, CRIMSON[1 + (Math.random() * 3 | 0)], false); }
    },
    harvestUp: function (x, y, n, full) {
      if (!seen(x, y)) return;
      FX.ring(x, y - 2, 12, 5, 0.22, full ? GOLD[2] : CRIMSON[2]);
      if (full) { FX.ring(x, y, 4, 34, 0.5, GOLD[1]); FX.ring(x, y, 3, 22, 0.4, '#ffffff'); FX.royalSpray(x, y - 6, 26, 150, 0.5); FX.sigilAt(x, y + 3, 20, 0.6, GOLD[2], CRIMSON[3], 4); }
    },
    // 暴君的脈搏：層數增加的那一下——像心跳一樣往外推一圈
    furyPulse: function (x, y, n, max) { if (seen(x, y)) { FX.ring(x, y, 5, 10 + n * 2, 0.2, n >= max ? GOLD[2] : '#ff2a3c'); if (n >= max) FX.ring(x, y, 3, 22, 0.3, '#ffd0d6'); } },
    // 血之冊封：開始處決演出（pins 畫在 drawGround / drawTop）；結束的那一下（killed：死了；convert：會倒戈）
    investStart: function (x, y, dur, lx, ly) {
      if (pins.length >= 8) pins.shift();
      pins.push({ x: x, y: y, age: 0, dur: dur || 1.6, seed: (Math.random() * 97) | 0 });
      FX.zap(lx, ly - 22, x, y - 30, GOLD[1], 0.3, 6, 2); FX.zap(lx, ly - 22, x, y - 30, '#ff2a3c', 0.22, 9, 1);        // 君王頭上的王冠打出一道金紅的光，落在目標頭上
      FX.ring(x, y + 3, 40, 22, 0.4, GOLD[2]); FX.ring(x, y + 3, 4, 26, 0.3, '#ffffff');
      if (seen(x, y)) for (var i = 0; i < 6; i++) { var a = i * 1.0472 + 0.35; FX.crack(x + Math.cos(a) * 18, y + 4 + Math.sin(a) * 9); }
      FX.royalSpray(x, y, 14, 120, 0.5);
    },
    investEnd: function (x, y, killed, convert) {
      if (killed) { RS.mark('crack', { x: x, y: y + 3, r: 32, n: 9, th: 3, m: 'blood', t: 8 }); RS.add('burst', { x: x, y: y, r: 56, n: 17, m: 'blood', at: 0.4, t: 2.6 }); RS.add('pool', { x: x, y: y, r: 38, m: 'mist', at: 0.45, t: 3 }); }      // V0.31
      for (var i = pins.length - 1; i >= 0; i--) if (Math.hypot(pins[i].x - x, pins[i].y - y) < 30) pins.splice(i, 1);
      if (!killed) { FX.ring(x, y, 22, 4, 0.3, GOLD[4]); return; }
      blasts.push({ x: x, y: y - 4, r: 20, age: 0, dur: 0.5, k: 2 }); blasts.push({ x: x, y: y - 4, r: 9, age: 0, dur: 0.2, k: 1 });
      FX.ring(x, y, 4, 60, 0.55, '#ffffff'); FX.ring(x, y, 6, 46, 0.6, GOLD[2]); FX.ring(x, y, 3, 34, 0.45, '#ff2a3c'); FX.ring(x, y, 50, 8, 0.6, CRIMSON[4]);
      FX.sigilAt(x, y + 3, 34, 0.9, GOLD[2], CRIMSON[3], -3);
      var a, n;
      for (i = 0; i < 6; i++) { a = i * 1.0472 + 0.35; FX.zap(x + Math.cos(a) * 20, y + 4 + Math.sin(a) * 10, x, y - 5, i & 1 ? '#ff2a3c' : GOLD[1], rnd(0.15, 0.3), 3, 2); }
      FX.zap(x, y - 110, x, y - 4, '#ffffff', 0.2, 4, 2); FX.zap(x, y - 110, x, y - 4, GOLD[2], 0.32, 8, 2);
      FX.royalSpray(x, y - 4, 60, 260, 0.35);
      if (!seen(x, y)) return;
      if (S().blood) for (i = 0; i < 8; i++) { a = i * 0.785; addDecal(x + Math.cos(a) * rnd(6, 26), y + Math.sin(a) * rnd(4, 18), Math.random() < 0.4 ? 6 : 3); }
      n = Math.round(24 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); spawn('spark', x + Math.cos(a) * rnd(0, 14), y + Math.sin(a) * rnd(0, 8), rnd(-10, 10), -rnd(60, 190), rnd(0.4, 0.9), 1.5, i % 3 ? GOLD[1 + (Math.random() * 3 | 0)] : '#ffffff', i & 1); }     // 王冠碎成金屑往上衝
      if (convert) { FX.runes(x, y - 6, 8, 14, GOLD[1]); FX.ring(x, y, 30, 70, 0.8, CRIMSON[3]); }
    },
    // 眷屬重生：腳下一圈金紅的法陣、頭上落下一頂小王冠的光
    thrallRise: function (x, y) {
      RS.add('pool', { x: x, y: y + 2, r: 18, m: 'mist', at: 0.4, t: 1.2 });
      FX.sigilAt(x, y + 3, 16, 0.8, CRIMSON[2], GOLD[3], 3);
      FX.ring(x, y, 26, 6, 0.5, CRIMSON[2]); FX.ring(x, y, 3, 18, 0.35, GOLD[2]);
      FX.zap(x, y - 60, x, y - 10, GOLD[1], 0.25, 3, 1);
      FX.royalSpray(x, y - 4, 16, 110, 0.4);
    },
    // 夜翼君臨：起飛（一圈血光、黑紅的碎影炸開）、落地血爆（一大圈血浪、地面裂開、血和碎影往四周噴）
    wingLaunch: function (x, y) {
      RS.add('pool', { x: x, y: y, r: 20, m: 'mist', at: 0.2, t: 1 });      // V0.31：起飛和落地各留一團，路上不留
      if (!seen(x, y)) return;
      FX.ring(x, y, 4, 26, 0.26, '#ff2a3c'); FX.ring(x, y, 3, 16, 0.2, '#14121c'); FX.ring(x, y, 2, 34, 0.4, CRIMSON[4]);
      FX.dust(x, y + 4, 8, 60);
      for (var i = 0; i < 26; i++) { var a = rnd(0, 6.283), sp = rnd(40, 170); spawn('spark', x + rnd(-4, 4), y + rnd(-8, 2), Math.cos(a) * sp, Math.sin(a) * sp - 30, rnd(0.2, 0.5), 4, i % 3 ? CRIMSON[2 + (Math.random() * 3 | 0)] : '#14121c', i & 1); }
    },
    wingLand: function (x, y, r) {
      RS.mark('crack', { x: x, y: y + 2, r: r * 0.5, n: 8, th: 3, m: 'blood', t: 7 }); RS.add('burst', { x: x, y: y, r: r * 0.95, n: 16, m: 'blood', dim: 0.8, at: 0.3, t: 1.2 }); RS.add('pool', { x: x, y: y, r: r * 0.6, m: 'mist', at: 0.34, t: 1.2 });      // V0.31
      var i, a, sp, n;
      FX.crack(x, y + 2);
      if (S().blood) for (i = 0; i < 7; i++) { a = i * 0.9 + rnd(-0.2, 0.2); addDecal(x + Math.cos(a) * r * rnd(0.2, 0.8), y + Math.sin(a) * r * rnd(0.2, 0.8), Math.random() < 0.4 ? 6 : 3); }
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: r * 0.32, age: 0, dur: 0.2, k: 1 }); blasts.push({ x: x, y: y, r: r * 0.5, age: 0, dur: 0.4, k: 2 });
      FX.ring(x, y, 5, r + 8, 0.32, '#ffffff'); FX.ring(x, y, 4, r, 0.4, '#ff2a3c'); FX.ring(x, y, 3, r * 0.7, 0.32, CRIMSON[3]); FX.ring(x, y, 8, r * 1.25, 0.55, CRIMSON[5]); FX.ring(x, y, 3, r * 0.5, 0.3, GOLD[2]);
      n = Math.round(54 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(80, 300); spawn(i % 5 ? 'spark' : 'blood', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.55), 3.4, i % 4 ? CRIMSON[(Math.random() * 5) | 0] : '#14121c', i & 1); }
      n = Math.round(16 * QMULT[q()]);
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); sp = rnd(4, r * 0.8); spawn('spark', x + Math.cos(a) * sp, y + Math.sin(a) * sp, rnd(-6, 6), -rnd(60, 160), rnd(0.3, 0.7), 2.4, CRIMSON[(Math.random() * 3) | 0], true); }
      FX.dust(x, y + 3, 14, 110);
    },
    // 御膳：撲出去（起點一圈、沿路一道血影）、咬住（血噴出來）、每一口（血被吸進君王嘴裡）
    pounce: function (x0, y0, x1, y1) {
      RS.add('pool', { x: x0, y: y0 + 2, r: 13, m: 'mist', at: 0.18, t: 0.9 }); if (Math.hypot(x1 - x0, y1 - y0) > 16) RS.add('thrust', { x: x0, y: y0, r: Math.hypot(x1 - x0, y1 - y0), a: Math.atan2(y1 - y0, x1 - x0), th: 8, m: 'blood', at: 0.14, t: 0.9 });      // V0.31
      var i, k, n = Math.min(26, Math.round(Math.hypot(x1 - x0, y1 - y0) / 5));
      if (seen(x0, y0)) { FX.ring(x0, y0, 12, 3, 0.2, '#ff2a3c'); FX.dust(x0, y0 + 4, 6, 50); }
      for (i = 1; i < n; i++) { k = i / n; if (seen(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)) spawn('spark', x0 + (x1 - x0) * k + rnd(-3, 3), y0 + (y1 - y0) * k - 5 + rnd(-5, 5), rnd(-10, 10), rnd(-10, 10), 0.12 + 0.3 * k, 2, i % 3 ? '#c8102e' : '#14121c', i % 4 === 0); }
    },
    feedLatch: function (x, y, tx, ty) {
      RS.add('burst', { x: tx, y: ty, r: 24, n: 11, m: 'blood', at: 0.2, t: 1 });
      if (!seen(tx, ty)) return;
      FX.ring(tx, ty, 3, 18, 0.22, '#ff2a3c'); FX.ring(tx, ty, 2, 10, 0.15, '#ffffff');
      for (var i = 0; i < 16; i++) { var a = rnd(0, 6.283), sp = rnd(40, 150); spawn(i < 4 ? 'blood' : 'spark', tx, ty - 2, Math.cos(a) * sp, Math.sin(a) * sp - 14, rnd(0.2, 0.45), 3.5, CRIMSON[1 + (Math.random() * 4 | 0)], i & 1); }
    },
    feedBite: function (x, y, tx, ty, dir) {
      RS.add('cone', { x: tx, y: ty, r: 22, a: dir + Math.PI, half: 0.8, m: 'blood', at: 0.1, t: 0.5 });
      FX.bloodFlow(tx, ty - 2, x, y - 2, 8); FX.bloodFlow(tx, ty - 2, x, y - 2, 6);
      if (!seen(tx, ty)) return;
      FX.ring(tx, ty, 2, 10, 0.16, '#ff2a3c');
      for (var i = 0; i < 6; i++) { var a = dir + Math.PI + rnd(-0.9, 0.9), sp = rnd(30, 100); spawn('blood', tx, ty - 2, Math.cos(a) * sp, Math.sin(a) * sp - 10, rnd(0.2, 0.4), 3, bloodCol(), i === 0); }
    },
    // 繭中謁見：血絲甩出去纏住目標（一道猩紅的鞭影打過去再收回來）；處刑結束血繭炸開
    cocoonLash: function (x0, y0, x1, y1, hit) {
      if (Math.hypot(x1 - x0, y1 - y0) > 12) RS.add('thrust', { x: x0, y: y0, r: Math.hypot(x1 - x0, y1 - y0), a: Math.atan2(y1 - y0, x1 - x0), th: hit ? 6 : 4, m: 'blood', at: 0.26, t: hit ? 1.1 : 0.8 });      // V0.31
      FX.zap(x0, y0 - 6, x1, y1 - 4, '#ff2a3c', 0.28, 5, 2); FX.zap(x0, y0 - 6, x1, y1 - 4, CRIMSON[4], 0.38, 9, 1); FX.zap(x0, y0 - 6, x1, y1 - 4, '#ffd0d6', 0.16, 3, 1);
      if (seen(x1, y1)) { FX.ring(x1, y1, 2, hit ? 16 : 8, 0.2, '#ff2a3c'); if (hit) FX.royalSpray(x1, y1 - 3, 14, 130, 0.15); }
      if (seen(x0, y0)) FX.ring(x0, y0, 14, 4, 0.2, CRIMSON[3]);
    },
    cocoonBurst: function (x, y, killed) {
      RS.mark('crack', { x: x, y: y + 2, r: 34, n: 9, th: 3, m: 'blood', t: 8 }); RS.add('burst', { x: x, y: y, r: 60, n: 18, m: 'blood', at: 0.42, t: 2.7 }); RS.add('pool', { x: x, y: y, r: 42, m: 'mist', at: 0.48, t: 3 });      // V0.31
      FX.crack(x, y + 2);
      blasts.push({ x: x, y: y - 6, r: 22, age: 0, dur: 0.5, k: 2 }); blasts.push({ x: x, y: y - 6, r: 10, age: 0, dur: 0.22, k: 1 });
      FX.ring(x, y, 5, 64, 0.6, '#ffffff'); FX.ring(x, y, 6, 50, 0.65, '#ff2a3c'); FX.ring(x, y, 4, 36, 0.5, GOLD[2]); FX.ring(x, y, 56, 10, 0.7, CRIMSON[5]);
      FX.sigilAt(x, y + 3, 30, 0.9, CRIMSON[2], GOLD[3], -3);
      FX.royalSpray(x, y - 6, killed ? 80 : 40, 280, 0.2);
      if (!seen(x, y)) return;
      var i, a, d;
      if (S().blood) for (i = 0; i < 12; i++) { a = i * 0.5236 + rnd(-0.2, 0.2); d = rnd(6, 42); addDecal(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, Math.random() < 0.45 ? 6 : 3); }
      for (i = 0; i < Math.round(30 * QMULT[q()]); i++) { a = rnd(0, 6.283); d = rnd(0, 30); spawn('blood', x + Math.cos(a) * d, y - 30 + Math.sin(a) * d * 0.4, rnd(-14, 14), rnd(40, 150), rnd(0.35, 0.8), 0.6, bloodCol(), i & 1); }      // 血雨落下來
    },
    /*
     * 血繭（畫在施放的人身上，render.js 叫；age = 開始了幾秒、dur = 一共幾秒）：
     * top = false 畫地上那一層（一片暗紅、一個越轉越快的法陣、幾條繫在地上的血絲的影子）；
     * top = true 畫繭本身：一顆血絲織成的橢圓，織紋一道一道往上爬、跟著心跳一脹一縮，幾條血絲繫在地上，最後一秒裂開透出白光
     */
    drawCocoon: function (g, x, y, age, dur, nowS, top) {
      var k = Math.min(1, age / dur), grow = Math.min(1, 0.15 + age / 0.4), beat = (age * 1.25) % 1, pulse = beat < 0.12 ? beat / 0.12 : Math.max(0, 1 - (beat - 0.12) / 0.4), i, a;
      var cx = Math.round(x), cy = Math.round(y) - 7, rx = Math.round((13 + pulse * 1.5) * grow), ry = Math.round((17 + pulse * 2) * grow), last = dur - age;
      if (!top) {
        g.globalAlpha = 0.34 + 0.2 * k; g.fillStyle = '#07060b'; pdisc(g, x, y + 3, 30 * grow);
        g.globalAlpha = 0.16 + 0.2 * k + 0.12 * pulse; g.fillStyle = CRIMSON[4]; pdisc(g, x, y + 3, 20 * grow);
        g.globalAlpha = 0.9; sigil(g, x, y + 3, 31 * grow, age * (0.8 + 2.2 * k), CRIMSON[2], GOLD[3], 5, false);
        g.globalAlpha = 0.6; g.fillStyle = CRIMSON[5];
        for (i = 0; i < 6; i++) { a = i * 1.0472 + 0.5; pline(g, x + Math.cos(a) * 9, y + 3 + Math.sin(a) * 5, x + Math.cos(a) * 30 * grow, y + 3 + Math.sin(a) * 17 * grow); }
        g.globalAlpha = 1;
        return;
      }
      for (i = 0; i < 6; i++) {                             // 繫在地上的血絲
        a = i * 1.0472 + 0.5;
        g.fillStyle = (i + Math.floor(nowS * 6)) % 3 ? CRIMSON[4] : CRIMSON[3];
        pline(g, cx + Math.cos(a) * rx * 0.8, cy + Math.sin(a) * ry * 0.5, x + Math.cos(a) * 30 * grow, y + 3 + Math.sin(a) * 17 * grow);
      }
      for (var dy = -ry; dy <= ry; dy++) {                  // 繭：一列一列畫，織紋是斜的、慢慢往上爬
        var w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry)))), dx;
        for (dx = -w; dx <= w; dx++) {
          var edge = dx === -w || dx === w || Math.abs(dy) === ry, weave = (((dx * 2 + dy * 3 + Math.floor(nowS * 14)) % 9) + 9) % 9, col;
          if (edge) col = '#14121c';
          else if (weave < 2) col = pulse > 0.5 ? '#ff6b7a' : '#e5484d';
          else if (weave === 4 || ((dx - dy * 2 + 40) % 11) === 0) col = CRIMSON[5];
          else col = dx < -w * 0.3 ? CRIMSON[3] : CRIMSON[4];
          if (last < 1 && ((dx * 7 + dy * 5 + 99) % 13) < Math.round(6 * (1 - last))) col = (Math.floor(nowS * 22) & 1) ? '#ffffff' : GOLD[0];      // 最後一秒：裂縫裡透出光
          g.fillStyle = col; g.fillRect(cx + dx, cy + dy, 1, 1);
        }
      }
      g.fillStyle = '#ffd0d6'; g.fillRect(cx - Math.round(rx * 0.45), cy - Math.round(ry * 0.55), 2, 3);                     // 高光
      g.globalAlpha = 0.5 * pulse; g.fillStyle = '#ff2a3c'; pring(g, cx, cy, Math.max(rx, ry) + 2 + Math.round(4 * (1 - pulse)));      // 心跳的一圈
      g.globalAlpha = 1;
    },
    /*
     * 傾杯成河（render.js 叫）：
     *   drawTorrentAim  蓄力中的路徑預警：一條長方形的虛線框越來越亮，裡面一道一道的箭頭往外跑（k = 蓄了多少）
     *   drawTorrent     噴出來的血流：一條翻騰的血河，亮帶往外衝，邊上濺著血珠，盡頭一團浪花（age = 噴了幾秒）
     */
    drawTorrentAim: function (g, x, y, ang, len, width, k, nowS) {
      var ux = Math.cos(ang), uy = Math.sin(ang), hw = width / 2, d, i, blink = k > 0.8 && (Math.floor(nowS * 14) & 1);
      g.globalAlpha = 0.1 + 0.2 * k; g.fillStyle = CRIMSON[4];
      for (d = 8; d < len; d += 2) pline(g, x + ux * d - uy * hw, y + uy * d + ux * hw, x + ux * d + uy * hw, y + uy * d - ux * hw);
      g.globalAlpha = 0.5 + 0.45 * k; g.fillStyle = blink ? '#ffffff' : '#ff2a3c';
      for (d = 8; d < len; d += 3) { if (((d + Math.floor(nowS * 40)) % 12) >= 6) continue; g.fillRect(Math.round(x + ux * d - uy * hw), Math.round(y + uy * d + ux * hw), 1, 1); g.fillRect(Math.round(x + ux * d + uy * hw), Math.round(y + uy * d - ux * hw), 1, 1); }
      pline(g, x + ux * len - uy * hw, y + uy * len + ux * hw, x + ux * len + uy * hw, y + uy * len - ux * hw);
      g.globalAlpha = 0.35 + 0.5 * k; g.fillStyle = GOLD[2];
      for (i = 0; i < 6; i++) {                              // 往外跑的箭頭
        d = ((nowS * 160 + i * len / 6) % Math.max(20, len - 14)) + 10;
        pline(g, x + ux * d, y + uy * d, x + ux * (d - 5) - uy * 4, y + uy * (d - 5) + ux * 4); pline(g, x + ux * d, y + uy * d, x + ux * (d - 5) + uy * 4, y + uy * (d - 5) - ux * 4);
      }
      g.globalAlpha = 1;
    },
    drawTorrent: function (g, x, y, ang, len, width, nowS, age) {
      var hw = width / 2, open = Math.min(1, age / 0.18), d, w, band, L = len * open, lo = q() === 0, st = lo ? 2 : 1;
      if (L < 4) return;
      g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(ang);
      for (d = 5; d < L; d += st) {
        w = hw * Math.min(1, 0.3 + d / 46) * (1 + 0.1 * Math.sin(d * 0.13 - nowS * 11)) * (d > L - 10 ? 1 + (d - L + 10) * 0.035 : 1);
        g.globalAlpha = 0.9; g.fillStyle = CRIMSON[5]; g.fillRect(d, -w - 1, st, w * 2 + 2);
        g.fillStyle = CRIMSON[4]; g.fillRect(d, -w, st, w * 2);
        band = (((d - nowS * 260) % 34) + 34) % 34;
        g.fillStyle = band < 9 ? '#e5484d' : CRIMSON[3]; g.fillRect(d, -w * 0.72, st, w * 1.44);
        if (band < 4) { g.fillStyle = '#ff6b7a'; g.fillRect(d, -w * 0.35, st, w * 0.7); }
      }
      g.globalAlpha = 0.95;
      for (var j = 0; j < 4; j++) {                          // 幾道翻騰的亮線，沿著血流扭動
        g.fillStyle = j & 1 ? '#ff6b7a' : '#ffd0d6';
        for (d = 8 + j * 3; d < L - 4; d += 2) {
          if ((((d - nowS * 300 + j * 17) % 40) + 40) % 40 > 16) continue;
          g.fillRect(d, Math.round(Math.sin(d * 0.07 + j * 1.9 - nowS * 9) * hw * 0.62 * Math.min(1, d / 40)), 2, 1);
        }
      }
      g.fillStyle = '#ffd0d6'; g.globalAlpha = 0.9;          // 源頭：一團亮光
      g.fillRect(3, -3, 6, 6); g.fillStyle = '#ffffff'; g.fillRect(4, -1, 4, 2);
      g.restore();
      g.globalAlpha = 1;
      var ex = x + Math.cos(ang) * L, ey = y + Math.sin(ang) * L, fl = Math.floor(nowS * 18) & 1;      // 盡頭的浪花
      g.fillStyle = CRIMSON[4]; pdisc(g, ex, ey, hw * 0.75 + fl);
      g.fillStyle = '#e5484d'; pdisc(g, ex, ey, hw * 0.5);
      g.fillStyle = fl ? '#ffd0d6' : '#ff6b7a'; pdisc(g, ex, ey, hw * 0.25 + 1);
    },
    // 血流沿路濺出來的血珠、盡頭的浪花（每一幀呼叫一次）
    torrentSpray: function (x, y, ang, len, width) {
      var ux = Math.cos(ang), uy = Math.sin(ang), n = q() === 0 ? 2 : 5, i, d, side, ex = x + ux * len, ey = y + uy * len;
      for (i = 0; i < n; i++) {
        d = rnd(10, len); side = Math.random() < 0.5 ? -1 : 1;
        if (seen(x + ux * d, y + uy * d)) spawn('spark', x + ux * d - uy * side * width * 0.5, y + uy * d + ux * side * width * 0.5, ux * rnd(60, 160) - uy * side * rnd(10, 60), uy * rnd(60, 160) + ux * side * rnd(10, 60) - 10, rnd(0.15, 0.35), 3, CRIMSON[1 + (Math.random() * 4 | 0)], Math.random() < 0.3);
      }
      if (seen(ex, ey)) {
        for (i = 0; i < n; i++) { d = ang + rnd(-1.5, 1.5); spawn(i ? 'spark' : 'blood', ex, ey, Math.cos(d) * rnd(30, 130), Math.sin(d) * rnd(30, 130) - 12, rnd(0.2, 0.45), 3, CRIMSON[(Math.random() * 5) | 0], i & 1); }
        if (S().blood && Math.random() < 0.08) addDecal(ex + rnd(-8, 8), ey + rnd(-8, 8), Math.random() < 0.3 ? 6 : 3);
      }
      if (S().blood && Math.random() < 0.05) { d = rnd(20, len); addDecal(x + ux * d + rnd(-width, width) * 0.4, y + uy * d + rnd(-width, width) * 0.4, 2); }
    },
    torrentStart: function (x, y, ang) {
      RS.add('cone', { x: x, y: y, r: 34, a: ang, half: 0.7, m: 'blood', at: 0.25, t: 1 });
      if (!seen(x, y)) return;
      blasts.push({ x: x + Math.cos(ang) * 8, y: y + Math.sin(ang) * 8, r: 10, age: 0, dur: 0.2, k: 2 });
      FX.ring(x, y, 4, 30, 0.3, '#ff2a3c'); FX.ring(x, y, 3, 18, 0.22, '#ffffff'); FX.ring(x, y, 2, 40, 0.45, CRIMSON[4]);
      for (var i = 0; i < 24; i++) { var a = ang + rnd(-0.6, 0.6), sp = rnd(120, 360); spawn(i < 5 ? 'blood' : 'spark', x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.2, 0.45), 3, CRIMSON[(Math.random() * 5) | 0], i & 1); }
    },
    // 蓄力中：血珠從四周往身上（升空的蓄力是往頭頂）聚
    royalGather: function (x, y, k, grand) {
      if (!seen(x, y)) return;
      var a = rnd(0, 6.283), d = rnd(14, 26 + 14 * k), life = rnd(0.2, 0.36);
      spawn('spark', x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, -Math.cos(a) * d / life, -Math.sin(a) * d * 0.7 / life, life, 0, grand && Math.random() < 0.4 ? GOLD[1 + (Math.random() * 2 | 0)] : CRIMSON[1 + (Math.random() * 4 | 0)], Math.random() < 0.3 + 0.4 * k);
    },
    // 升空的那一下：腳下炸開、血和塵土往上噴，一圈一圈往外推（grand = 暴政：再大一號、帶金色）
    ascend: function (x, y, grand) {
      RS.add('ring', { x: x, y: y + 3, r: grand ? 48 : 34, th: 8, m: 'mist', at: 0.4, t: grand ? 2 : 1.2 }); RS.add('burst', { x: x, y: y + 3, r: grand ? 36 : 24, n: 13, m: grand ? 'gold' : 'blood', at: 0.3, t: grand ? 2 : 1.1 });      // V0.31
      FX.crack(x, y + 3);
      FX.sigilAt(x, y + 3, grand ? 34 : 24, 0.8, grand ? GOLD[2] : CRIMSON[2], grand ? CRIMSON[3] : CRIMSON[4], grand ? 4 : 3);
      if (!seen(x, y)) return;
      blasts.push({ x: x, y: y, r: grand ? 16 : 11, age: 0, dur: 0.24, k: 2 });
      FX.ring(x, y, 4, grand ? 54 : 38, 0.45, grand ? GOLD[1] : '#ff2a3c'); FX.ring(x, y, 3, grand ? 36 : 24, 0.32, '#ffffff'); FX.ring(x, y, 2, grand ? 70 : 50, 0.6, CRIMSON[4]);
      FX.dust(x, y + 4, grand ? 18 : 12, 100);
      var n = Math.round((grand ? 50 : 32) * QMULT[q()]), i, a;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); spawn('spark', x + Math.cos(a) * rnd(2, 12), y + Math.sin(a) * rnd(1, 6) + 3, Math.cos(a) * 18, -rnd(70, grand ? 260 : 200), rnd(0.35, 0.85), 1.6, grand && i % 3 === 0 ? GOLD[1 + (Math.random() * 2 | 0)] : CRIMSON[(Math.random() * 4) | 0], i & 1); }
    },
    // 升空中身上一直滴下來的血（每隔一小段時間呼叫一次）
    aloftDrip: function (x, y, lift, grand) {
      if (!seen(x, y)) return;
      spawn('spark', x + rnd(-8, 8), y - lift + rnd(-2, 6), rnd(-4, 4), rnd(40, 90), rnd(0.2, 0.4), 0, grand && Math.random() < 0.3 ? GOLD[2] : CRIMSON[2 + (Math.random() * 3 | 0)], Math.random() < 0.3);
      if (Math.random() < 0.3) FX.ring(x + rnd(-10, 10), y + 4 + rnd(-3, 3), 1, 5, 0.25, CRIMSON[3]);
    },
    descend: function (x, y) { if (seen(x, y)) { FX.ring(x, y + 3, 4, 22, 0.3, CRIMSON[3]); FX.dust(x, y + 4, 8, 60); } },
    // 一條長鞭（follow 回傳施放的人現在的位置；鞭梢落在 (x1, y1)；hit = 有沒有打到人）
    lash: function (follow, x1, y1, hit, grand) {
      if (whips.length >= 40) whips.shift();
      whips.push({ f: follow, x1: x1, y1: y1, age: 0, dur: grand ? 0.4 : 0.34, hit: !!hit, grand: !!grand, side: Math.random() < 0.5 ? -1 : 1, done: false });
    },
    lashHit: function (x, y, hit, grand) {
      if (hit) RS.add('burst', { x: x, y: y, r: grand ? 22 : 16, n: 9, m: 'blood', at: 0.14, t: 0.5 });      // V0.31
      if (!seen(x, y)) return;
      FX.ring(x, y, 2, hit ? (grand ? 18 : 13) : 8, 0.18, hit ? '#ffffff' : CRIMSON[3]); if (hit) FX.ring(x, y, 3, grand ? 24 : 16, 0.26, grand ? GOLD[2] : '#ff2a3c');
      if (grand || hit) FX.crack(x, y + 2); else FX.dust(x, y + 2, 2, 24);
      var n = hit ? (grand ? 14 : 9) : 4, i, a;
      for (i = 0; i < n; i++) { a = rnd(0, 6.283); spawn(hit && i < 3 ? 'blood' : 'spark', x, y - 2, Math.cos(a) * rnd(30, 140), Math.sin(a) * rnd(30, 110) - 16, rnd(0.15, 0.4), 3.5, grand && i % 3 === 0 ? GOLD[1] : CRIMSON[1 + (Math.random() * 4 | 0)], i & 1); }
    },
    // 環列儀仗射出一輪：身邊一圈血光、每一支長槍的位置一點亮光
    pikeVolley: function (x, y, list) {
      if (!seen(x, y)) return;
      FX.ring(x, y - 16, 6, 24, 0.22, '#ffd0d6'); FX.ring(x, y - 16, 4, 16, 0.16, '#ff2a3c'); FX.ring(x, y + 3, 10, 30, 0.3, CRIMSON[4]);
      for (var i = 1; i < list.length; i += 2) { var a = list[i]; spawn('spark', x + Math.cos(a) * 14, y - 16 + Math.sin(a) * 14, Math.cos(a) * 60, Math.sin(a) * 60, 0.14, 2, GOLD[1], true); }
    },
    ring: function (x, y, r0, r1, dur, col) { if (rings.length < 64 && seen(x, y)) rings.push({ x: x, y: y, r0: r0, r1: r1, dur: dur, age: 0, c: col }); },
    flash: function (x, y, ang, size) { if (flashes.length < 64 && seen(x, y)) flashes.push({ x: x, y: y, ang: ang, s: size, age: 0, dur: 0.06 }); },
    // 揮擊弧光。follow 是函式，回傳目前中心點 {x, y}
    // res：掃完之後留在地上的刀痕（V0.30）。不給 = 照這道弧自己的樣子；null = 不留；物件 = 換一種形狀，例如 { s: 'claw', th: 3 }
    arc: function (follow, a0, a1, r, dur, col, thick, res) { if (arcs.length < 48) arcs.push({ f: follow, a0: a0, a1: a1, r: r, dur: dur, age: 0, c: col, th: thick || 2, m: RS.cur ? RS.cur.main : RS.byColor(col), res: res }); },
    // 刺出去的一下（V0.30）：一道從手上往前衝的亮光，衝到底換成地上的一條刺痕。from 從離身體多遠開始
    stab: function (follow, a, from, len, dur, col, thick, res) { if (stabs.length < 24) stabs.push({ f: follow, a: a, d0: from, len: len, dur: dur, age: 0, c: col, th: thick || 3, m: RS.cur ? RS.cur.main : RS.byColor(col), res: res }); },

    /*
     * 長桿打得到的地方（V0.44，戟與盾）：畫出來的就是伺服器 meleeArc 的 shaft 那一塊，一樣長、一樣寬。
     * half = 左右各掃過多少（0 = 往前刺）、side 從哪一邊開始掃（1 從逆時針那一側）、r 多長、hw 半寬。打完在地上留一片一樣大的霜
     */
    shaft: function (follow, a, half, side, r, hw, dur, col) {
      if (shafts.length < 16) shafts.push({ f: follow, a: a, half: half, side: side, r: r, hw: hw, age: 0, dur: dur, c: col, m: RS.cur ? (half ? RS.cur.soft : RS.cur.main) : RS.byColor(col) });      // 橫掃那一大片用淡的寒氣，不要蓋住地面
    },

    // ---------------------------------------------------------------- 視覺子彈
    // dark：陰影射的（V0.8；從陰影的位置出發，畫成紫色、小一點）
    addBullet: function (id, owner, w, x, y, ang, dark) {
      var W = PA.WEAPONS[w], b;
      if (bN >= BULLET_MAX) return;
      b = bullets[bN] || (bullets[bN] = {}); bN++;
      b.id = id; b.o = owner; b.w = w; b.bend = null; b.ux = Math.cos(ang); b.uy = Math.sin(ang);
      b.x = b.sx = x + b.ux * 9; b.y = b.sy = y + b.uy * 9; b.sp = W.bulletSpeed; b.dist = 9; b.max = W.range;
      b.st = !!W.stream;                                   // 血流（夜宴，V0.7.1）：畫成一串血珠，沿路滴血
      b.rn = !!W.rune; b.dk = !!dark; b.gl = (Math.random() * 10) | 0;      // 咒言（卷軸，V0.8）：畫成一串發光的符文
      b.bo = !!W.bolt;                                     // 雷球（法術，V0.9.1）：青色的核、紅青兩色的雷纏著、拖著青光
      b.mw = !!W.maw;                                      // 巨口（暴食的渴望，V0.12）：一張張合的暗紫色大嘴，畫在 public/js/allure.js
      b.mo = !!W.moth; b.mt = 1;                           // 咒言（女妖，V0.51）：畫在 public/js/elegy.js；mt = 1 生蝶、2 死蝶
      b.wv = !!W.wave;                                     // 音波（指揮棒，V0.47）：畫在 public/js/ensemble.js
      b.ft = !!W.thread || W.id === 'covenant';           // 福爾圖娜的絲線、盟約（V0.33）：畫在 public/js/destiny.js
      b.sd = W.id === 'shide'; b.ang = ang; b.evil = false;                // 紙垂（V0.27）：畫在 public/js/kagura.js；evil = 荒魂時散出去的（燒著）
      // 彈道的殘留（V0.30）：自己有畫法的（食腐者之王、巨口）不留；狙擊步槍是整條線，不是一段一段
      b.ang0 = ang; b.rd = 40; b.rm = b.bo ? 'ash' : b.mw ? 'allure' : W.sniper ? null : (b.st || W.spear ? 'blood' : (b.rn ? (dark ? 'arcane' : 'rune') : (b.sd ? 'paper' : (b.ft ? 'silk' : (b.mo ? 'elegy' : 'dust')))));
      b.sr = !!W.spear; b.pc = !!W.pierce; b.kn = !!W.knife; b.pk = !!W.proj;      // 血矛（V0.9.4）：畫成一支矛；貫穿的不會碰到人就消失；pk = 技能射出去的長槍（細一點、亮一點）
      return b;
    },
    // V0.67（禁軍）：這顆子彈被舉著的盾拉過去——dur 秒內沿著一條弧線（一開始照原本的方向）飛到 who 的盾面上
    bendBullet: function (id, who, dur) { for (var i = 0; i < bN; i++) if (bullets[i].id === id) { var b = bullets[i]; b.bend = { q: who, t: 0, dur: Math.max(0.05, dur), x0: b.x, y0: b.y, ux: b.ux, uy: b.uy }; b.rm = null; return; } },
    markBullet: function (id, evil) { for (var i = 0; i < bN; i++) if (bullets[i].id === id) { bullets[i].evil = !!evil; return; } },      // V0.27：荒魂時散出去的紙垂是燒著的
    // 回傳那一發的武器編號（找不到 = -1）：打到牆的時候畫血跡還是火花看它
    endBullet: function (id, x, y) {
      for (var i = 0; i < bN; i++) if (bullets[i].id === id) {
        var b = bullets[i], w = b.w;
        if (PA.WEAPONS[b.w].sniper) trail(b.sx, b.sy, x, y);
        bN--; bullets[i] = bullets[bN]; bullets[bN] = b;
        return w;
      }
      for (i = 0; i < boltEnd.length; i++) if (boltEnd[i][0] === id) { w = boltEnd[i][1]; boltEnd.splice(i, 1); return w; }      // 畫面上已經先碰到人消失的法術：命中的霧還是要炸開
      return -1;
    },

    // 一般浮動文字（「擋下」之類）
    number: function (x, y, text, col, size) {
      var n = { x: x + rnd(-3, 3), y: y - 8, vy: -26, text: text, c: col, s: size || 1, age: 0, dur: 0.9 };
      if (numbers.length >= NUMBER_MAX) { for (var i = 1; i < numbers.length; i++) numbers[i - 1] = numbers[i]; numbers.length--; }
      numbers.push(n);
      return n;
    },
    // 傷害數字：設定裡關掉「傷害數字」就不顯示（回傳 null）
    dmg: function (x, y, text, col, size) { return S().dmgNumbers === false ? null : FX.number(x, y, text, col, size); },

    // 震動（V0.30）：來回擺、照平方慢慢收到零，不會突然停。比現在還小的不蓋掉正在震的
    shake: function (mag, dur) {
      if (!S().shake) return;
      var k = shakeT > 0 ? shakeT / shakeDur : 0;
      if (mag < shakeMag * k * k) return;
      shakeMag = mag; shakeDur = shakeT = dur * 1.7; shakeA = Math.random() * 6.283; shakeP = 0;
    },
    slowmo: function (dur) { if (S().slowmo) slowT = Math.max(slowT, dur); zoomT = 0.22; },
    /*
     * 命中停頓：自己的畫面停一瞬間（輸入、移動預測、快照照常）。設定裡關掉「命中停頓與慢動作」就不會有。
     * dur：輕 0.04、重 0.07、連段最後一下 0.1、大招 0.14 ~ 0.18（FX.STOP）；every = 這把武器幾秒打一下，比 0.3 秒快的照比例縮短。
     * 額度用完就停短一點、甚至不停（stopBank）。回傳這次真的多停了幾秒
     */
    STOP: { light: 0.04, heavy: 0.07, finish: 0.1, big: 0.14, ult: 0.18, heft: 0.24, titan: 0.34 },      // heft（V0.45）：歌利亞的大劍，全遊戲最重的一下
    hitstop: function (dur, every) {
      if (!S().slowmo) return 0;
      if (every > 0 && every < 0.3) dur *= Math.max(0.35, every / 0.3);
      if (dur > STOP_MAX) stopBank = Math.max(stopBank, dur);                        // V0.50：歌利亞勇士的巨劍——唯一超過上限的一下，兩秒才一次，不吃平常的額度
      var more = Math.min(Math.min(Math.max(STOP_MAX, dur > STOP_MAX ? dur : 0), dur) - Math.max(0, stopT), stopBank);
      if (more <= 0 || (stopT <= 0 && more < 0.01)) return 0;
      stopBank -= more; stopT = Math.max(0, stopT) + more;
      if (dur >= 0.07 && zoomT < 0.1) zoomT = 0.1;
      return more;
    },
    // 打中的那一瞬間：一道亮光和十字星芒，停頓時只有它在動（血、碎屑、衝擊波等停頓結束才噴出來）。level 0 輕、1 重、2 收尾、3 大招
    contact: function (x, y, dir, level, col) {
      if (!seen(x, y)) return;
      if (contacts.length >= 12) contacts.shift();
      contacts.push({ x: x, y: y, a: dir, l: level || 0, c: col || '#ffe9a0', age: 0, dur: 0.07 + 0.03 * (level || 0) });
    },
    get shakeX() { return shakeX; }, get shakeY() { return shakeY; },
    get zoom() { return zoomT > 0 ? 1 + 0.035 * Math.min(1, zoomT / 0.22) : 1; },
    get slow() { return slowT > 0; },
    get stopped() { return stopT > 0; },

    // ---------------------------------------------------------------- 更新
    // players: 目前畫面上的玩家（給視覺子彈做「碰到人就消失」用）
    update: function (realDt, players) {
      var dt = realDt, i, p, w, cap, MAP = PA.MAP;
      stopBank = Math.min(BANK_MAX, stopBank + BANK_FILL * realDt);
      for (w = 0, i = 0; i < contacts.length; i++) { contacts[i].age += realDt; if (contacts[i].age < contacts[i].dur) contacts[w++] = contacts[i]; }
      contacts.length = w;
      if (stopT > 0) { stopT -= realDt; dt = 0; }
      else if (slowT > 0) { slowT -= realDt; dt = realDt * 0.3; }
      if (zoomT > 0) zoomT -= realDt;
      FX.time += dt;
      if (shakeT > 0) {
        shakeT -= realDt;
        var k = Math.max(0, shakeT / shakeDur); k = k * k * shakeMag; shakeP += Math.min(0.05, realDt) * 58;
        shakeX = Math.round(Math.cos(shakeA) * Math.cos(shakeP) * k + rnd(-0.35, 0.35) * k);
        shakeY = Math.round(Math.sin(shakeA) * Math.cos(shakeP * 1.13) * k + rnd(-0.35, 0.35) * k);
        if (shakeT <= 0) { shakeMag = 0; shakeX = shakeY = 0; }
      }
      // 飛行中的血團（V0.8.1）：照真實時間往前飛（命中停頓、慢動作也不停，才跟得上伺服器）；飛到底等炸開的事件，太久沒來就自己消失
      for (w = 0, i = 0; i < globs.length; i++) {
        var gb = globs[i], gd;
        gb.age += realDt; gd = Math.min(gb.len, gb.sp * gb.age);
        gb.x = gb.x0 + gb.ux * gd; gb.y = gb.y0 + gb.uy * gd;
        if (gb.age * gb.sp < gb.len + gb.sp * 0.6) globs[w++] = gb;
        if (realDt > 0 && seen(gb.x, gb.y) && Math.random() < 0.6) spawn(Math.random() < 0.15 ? 'blood' : 'spark', gb.x + rnd(-1.5, 1.5), gb.y + rnd(-1.5, 1.5), -gb.ux * rnd(10, 40) + rnd(-12, 12), -gb.uy * rnd(10, 40) + rnd(-12, 12) + 8, rnd(0.15, 0.3), 2, CRIMSON[1 + (Math.random() * 4 | 0)], false);
      }
      globs.length = w;
      RS.update(dt, realDt);
      if (dt <= 0) return;
      expire(curtains, dt);

      cap = PART_MAX[q()]; if (pN > cap) pN = cap;        // 調低品質後立刻收斂
      var walls = PA.MAP && PA.MAP.theme === 'pass' ? PA.MAP : null;      // 關隘（V0.13）：血滴碰到牆就停住，不會飛到屋外的雪地上
      for (i = pN - 1; i >= 0; i--) {
        p = parts[i]; p.age += dt;
        var f = Math.exp(-p.drag * dt);
        if (walls && p.t === 'blood' && walls.circleBlocked(p.x + p.vx * dt, p.y + p.vy * dt, 1)) p.vx = p.vy = 0;
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= f; p.vy *= f;
        if (p.t === 'fire') p.vy -= 70 * dt;                  // 火往上飄
        else if (p.t === 'soul' || p.t === 'arc') p.vy -= 46 * dt;   // 靈火也往上飄，慢一點
        if (p.age >= p.life) {
          if (p.t === 'blood') addDecal(p.x, p.y, p.big ? (Math.random() < 0.5 ? 1 : 2) : (Math.random() < 0.6 ? 5 : 4));
          pN--; parts[i] = parts[pN]; parts[pN] = p;      // 跟最後一顆活的交換，物件留在池子裡
        }
      }

      cap = DECAL_MAX[q()]; if (dN > cap) dN = cap;
      // 快滿了：最舊的幾塊提早開始淡掉（V0.30），不會等到滿了才突然被蓋掉
      for (i = 0, w = dN - Math.round(cap * 0.8); i < w; i++) { p = decs[i]; if (p.fade > 0.6 && p.life - (FX.time - p.born) > 0.6) { p.fade = 0.6; p.life = FX.time - p.born + 0.6; } }
      for (w = 0, i = 0; i < dN; i++) {                   // 原地壓縮，順序不變
        p = decs[i];
        if (FX.time - p.born <= p.life) { if (w !== i) { decs[i] = decs[w]; decs[w] = p; } w++; }
      }
      dN = w;

      for (i = bN - 1; i >= 0; i--) {
        var b = bullets[i], step = b.sp * dt, gone = false;
        if (b.bend) { bendStep(b, dt, players); if (b.bend.t > b.bend.dur + 0.2) { bN--; bullets[i] = bullets[bN]; bullets[bN] = b; } continue; }      // V0.67：轉彎打在盾上；等伺服器的 be 事件收掉
        if (b.dist + step >= b.max) { step = b.max - b.dist; gone = true; }
        var nx = b.x + b.ux * step, ny = b.y + b.uy * step;
        var hit = MAP ? MAP.raycast(b.x, b.y, nx, ny) : null;
        if (hit) { nx = hit.x; ny = hit.y; gone = true; }
        else if (players && !b.pc) {                          // 貫穿的（V0.9.4 血矛）穿過人繼續飛
          for (var j = 0; j < players.length; j++) {
            var pl = players[j]; if (!pl.alive || pl.id === b.o) continue;
            var dx = pl.x - nx, dy = pl.y - ny; if (dx * dx + dy * dy < 36) { gone = true; break; }
          }
        }
        b.x = nx; b.y = ny; b.dist += step;
        if (b.rm && b.dist >= b.rd) { b.rd = b.dist + 30; RS.add('thrust', { x: nx - b.ux * 24, y: ny - b.uy * 24, r: 20, a: b.ang0, th: b.sr ? 4 : 2.5, m: b.rm, at: 0.05, t: b.sr ? 0.5 : 0.35 }); }      // 彈道的殘留（V0.30）
        if (b.st && Math.random() < 0.3 && seen(nx, ny)) spawn('spark', nx, ny, b.ux * 30 + rnd(-10, 10), b.uy * 30 + rnd(-10, 10) + 12, rnd(0.12, 0.26), 2, CRIMSON[2 + (Math.random() * 3 | 0)], false);   // 血流沿路甩出的血珠
        if (b.rn && Math.random() < 0.45 && seen(nx, ny)) spawn(b.dk ? 'arc' : 'soul', nx - b.ux * 4, ny - b.uy * 4, rnd(-8, 8), rnd(-14, 4), rnd(0.15, 0.3), 2, '', false);     // 咒言沿路掉下來的靈火
        if (b.bo && PA.Requiem && seen(nx, ny)) PA.Requiem.boltTrail(b);     // 食腐者之王的法術：沿路掉魂火和霧
        if (b.sr && Math.random() < (b.pk ? 0.35 : 0.6) && seen(nx, ny)) spawn(Math.random() < 0.2 ? 'blood' : 'spark', nx - b.ux * 6, ny - b.uy * 6, -b.ux * rnd(10, 40) + rnd(-10, 10), -b.uy * rnd(10, 40) + rnd(-10, 10) + 6, rnd(0.12, 0.3), 2, CRIMSON[1 + (Math.random() * 4 | 0)], false);   // 血矛沿路甩出的血珠
        if (gone) {
          if (PA.WEAPONS[b.w].sniper) trail(b.sx, b.sy, nx, ny);
          if (b.sr && seen(nx, ny)) FX.spearShatter(nx, ny, Math.atan2(b.uy, b.ux), b.pk);      // 血矛飛到底或撞牆：碎成一把血晶
          if (b.bo) { boltEnd.push([b.id, b.w]); if (boltEnd.length > 12) boltEnd.shift(); }      // 食腐者之王的法術：等伺服器的命中事件
          if (b.mw && PA.Allure && (hit || b.dist >= b.max - 0.5)) PA.Allure.mawEnd(nx, ny, hit ? 0 : 2);      // 巨口（V0.12）撞到牆：咬一口；飛到底：散掉（咬到人的那一口在命中事件）
          bN--; bullets[i] = bullets[bN]; bullets[bN] = b;
        }
      }
      expire(trails, dt); expire(rings, dt); expire(flashes, dt);
      for (w = 0, i = 0; i < arcs.length; i++) {            // 揮擊弧光（V0.30）：刀尖掃到底就換成地上的刀痕（停留 → 剝落），不再從尾巴縮掉
        var ac = arcs[i], at0; ac.age += dt;
        if (ac.age < ac.dur * ARC_BURST) { arcs[w++] = ac; continue; }
        if (ac.res === null || !(at0 = ac.f())) continue;
        var ar = ac.res || {};
        RS.add(ar.s || 'arc', { x: at0.x, y: at0.y, r: ac.r + (ar.dr || 0), a: (ac.a0 + ac.a1) / 2, half: Math.abs(ac.a1 - ac.a0) / 2, th: ar.th || ac.th + 1, gap: ar.gap, m: ar.m || ac.m, t: ar.t || 0.45 });
      }
      arcs.length = w;
      for (w = 0, i = 0; i < stabs.length; i++) {
        ac = stabs[i]; ac.age += dt; if (ac.age < ac.dur) { stabs[w++] = ac; continue; }
        if (ac.res === null || !(at0 = ac.f())) continue;
        ar = ac.res || {}; var sc = Math.cos(ac.a), sn = Math.sin(ac.a);
        RS.add('thrust', { x: at0.x + sc * ac.d0, y: at0.y + sn * ac.d0, r: ac.len - ac.d0, a: ac.a, th: ar.th || ac.th + 2, m: ar.m || ac.m, t: ar.t || 0.45 });
      }
      stabs.length = w;
      for (w = 0, i = 0; i < shafts.length; i++) {
        ac = shafts[i]; ac.age += dt; if (ac.age < ac.dur) { shafts[w++] = ac; continue; }
        if ((at0 = ac.f())) RS.add('shaft', { x: at0.x, y: at0.y, r: ac.r, a: ac.a, half: ac.half, th: ac.hw * 2, m: ac.m, t: 0.5 });
      }
      shafts.length = w;
      for (w = 0, i = 0; i < blasts.length; i++) {          // 爆發的核心燒完：留一團暗下來的火、血霧、靈火
        var bz = blasts[i]; bz.age += dt; if (bz.age < bz.dur) { blasts[w++] = bz; continue; }
        if (bz.k !== 1) RS.add('pool', { x: bz.x, y: bz.y, r: bz.r * 1.1, m: BLAST_MAT[bz.k], t: 0.9 });
      }
      blasts.length = w; expire(ghosts, dt);
      expire(zaps, dt);
      if (PA.Requiem) PA.Requiem.update(dt);
      // V0.9.4：長鞭抽到底的那一下放衝擊；處決演出每一拍一圈
      for (w = 0, i = 0; i < whips.length; i++) {
        var wp = whips[i]; wp.age += dt;
        if (!wp.done && wp.age >= 0.09) { wp.done = true; FX.lashHit(wp.x1, wp.y1, wp.hit, wp.grand); }
        if (wp.age < wp.dur) whips[w++] = wp;
      }
      whips.length = w;
      for (w = 0, i = 0; i < pins.length; i++) {
        var pn = pins[i], pa0 = pn.age; pn.age += dt;
        if (Math.floor(pn.age / 0.4) !== Math.floor(pa0 / 0.4) && pn.age < pn.dur && seen(pn.x, pn.y)) FX.ring(pn.x, pn.y + 3, 24, 6, 0.35, GOLD[2]);
        if (pn.age < pn.dur + 0.6) pins[w++] = pn;         // 演出結束後多留一下，等伺服器的處決事件來收
      }
      pins.length = w;
      for (w = 0, i = 0; i < flows.length; i++) {           // 流進身體裡的血珠（FX.bloodFlow）：沿路掉一點紅火花
        var fo = flows[i]; fo.age += dt; if (fo.age < fo.dur) flows[w++] = fo;
        var fk2 = Math.min(1, fo.age / fo.dur * 1.5), fe = 1 - fk2;
        if (fk2 < 1 && Math.random() < 0.5) spawn('spark', fe * fe * fo.x0 + 2 * fe * fk2 * fo.cx + fk2 * fk2 * fo.x1, fe * fe * fo.y0 + 2 * fe * fk2 * fo.cy + fk2 * fk2 * fo.y1, rnd(-12, 12), rnd(-16, 6), rnd(0.15, 0.3), 2, Math.random() < 0.3 ? FLOW[0] : FLOW[1], false);
      }
      flows.length = w;
      for (w = 0, i = 0; i < implosions.length; i++) {       // 塌到底之後多留一小段（等伺服器的結算事件），不會中間空一拍
        var im = implosions[i]; im.age += dt; if (im.age < im.dur + 0.2) implosions[w++] = im;
      }
      implosions.length = w; expire(voids, dt);
      expire(sigils, dt);
      for (w = 0, i = 0; i < hands.length; i++) {            // 安息之臂的手：到了 warn 秒捶下來的那一下放衝擊、塵土、震動
        var hd = hands[i]; hd.age += dt;
        if (!hd.hit && hd.age >= hd.warn) {
          hd.hit = true;
          if (seen(hd.x, hd.y)) {
            var HP = hd.dark ? ARCANE : SOUL;
            var hm = hd.dark ? 'arcane' : 'rune'; FX.crack(hd.x, hd.y, hm, hd.r * 0.8); RS.add('burst', { x: hd.x, y: hd.y, r: hd.r * 1.05, n: 11, m: hm, at: 0.2, t: hd.dark ? 0.8 : 1.1 });      // V0.31
            FX.ring(hd.x, hd.y, 3, hd.r + 3, 0.22, '#ffffff'); FX.ring(hd.x, hd.y, 2, hd.r * 0.7, 0.3, HP[2]);
            FX.dust(hd.x, hd.y + 2, hd.dark ? 5 : 10, 70);
            FX.soulBurst(hd.x, hd.y, hd.dark ? 4 : 9, 110, HP);
            FX.shake(hd.dark ? 1.5 : 3.2, 0.16);
            if (PA.Audio) PA.Audio.play('slam', hd.x, hd.y, undefined, hd.dark ? 0.3 : 0.55);
          }
        }
        if (hd.age < hd.dur) hands[w++] = hd;
      }
      hands.length = w;
      for (w = 0, i = 0; i < numbers.length; i++) {
        var n = numbers[i]; n.age += dt; n.y += n.vy * dt; n.vy *= Math.exp(-3 * dt);
        if (n.age < n.dur) numbers[w++] = n;
      }
      numbers.length = w;
    },

    // ---------------------------------------------------------------- 繪製（g 是低解析度畫布，已經平移到世界座標）
    drawGround: function (g, cam) {
      var sp = PA.Sprites.splatSheet, i, d, al, was = -1, sy; cx0 = cam.x; cy0 = cam.y; cx1 = cam.x + View.w; cy1 = cam.y + View.h;
      for (i = 0; i < dN; i++) {
        d = decs[i];
        if (d.x < cam.x - 24 || d.y < cam.y - 24 || d.x > cam.x + View.w + 24 || d.y > cam.y + View.h + 24) continue;
        al = Math.max(0, Math.min(1, (d.life - (FX.time - d.born)) / d.fade)) * 0.9;      // 最後 1.5 秒才慢慢淡掉
        if (al !== was) g.globalAlpha = was = al;
        sy = sp.at[d.v] || sp.at[0]; sy = sy[d.s] || sy[0];
        g.drawImage(sp.img, sy[0], sy[1], sy[2], sy[3], d.x - (sy[2] >> 1), d.y - (sy[3] >> 1), sy[2], sy[3]);
      }
      g.globalAlpha = 1;
      RS.draw(g, cam, View.w, View.h);                    // 停留與殘留（V0.30）：血跡的上面、其他東西（會傷人的區域、預警、人物、子彈）的下面
      // 坍縮中的地面：整圈暗下來，越接近結算越黑
      for (i = 0; i < implosions.length; i++) {
        var im = implosions[i], ik = Math.min(1, im.age / im.dur);
        g.globalAlpha = 0.32 + 0.48 * ik; g.fillStyle = '#07060b'; pdisc(g, im.x, im.y, im.r);
        g.globalAlpha = 0.5 * ik; pdisc(g, im.x, im.y, im.r * (0.35 + 0.3 * ik));
      }
      g.globalAlpha = 1;
      // 一次性的法陣（V0.8）：從小長到大、轉一下、淡掉
      for (i = 0; i < sigils.length; i++) {
        var sg = sigils[i], sk = sg.age / sg.dur, sr = sg.r * (sg.grow ? Math.min(1, 0.35 + sg.age / 0.14 * 0.65) : 1);
        if (sg.x + sg.r < cam.x || sg.y + sg.r < cam.y || sg.x - sg.r > cam.x + View.w || sg.y - sg.r > cam.y + View.h) continue;
        g.globalAlpha = Math.min(1, (1 - sk) / 0.4) * 0.92;
        sigil(g, sg.x, sg.y, sr, sg.age * sg.spin, sg.c, sg.c2, sg.seed, sg.r > 60 && q() === 0);
      }
      // 安息之臂每隻手的小法陣：亮起來 → 快捶下來時紅白閃 → 捶完淡掉
      for (i = 0; i < hands.length; i++) {
        var hn = hands[i], hk = hn.age / hn.warn, HP2 = hn.dark ? ARCANE : SOUL, hot = hk > 0.7 && hk < 1;
        if (!seen(hn.x, hn.y)) continue;
        g.globalAlpha = hk < 1 ? 0.12 + 0.2 * hk : 0.25 * Math.max(0, 1 - (hn.age - hn.warn) / 0.5);
        g.fillStyle = HP2[4]; pdisc(g, hn.x, hn.y, hn.r);
        g.globalAlpha = hk < 1 ? 0.45 + 0.5 * hk : Math.max(0, 1 - (hn.age - hn.warn) / 0.5);
        sigil(g, hn.x, hn.y, hn.r * Math.min(1, 0.4 + hk), hn.age * 5, hot && (Math.floor(hn.age * 22) & 1) ? '#ffffff' : HP2[2], HP2[4], hn.seed, true);
      }
      g.globalAlpha = 1;
      // 血之冊封的處決演出（V0.9.4）：腳下一個金紅的法陣越轉越快，整片地暗下來
      for (i = 0; i < pins.length; i++) {
        var pg = pins[i], pk0 = Math.min(1, pg.age / pg.dur);
        if (!seen(pg.x, pg.y)) continue;
        g.globalAlpha = 0.3 + 0.25 * pk0; g.fillStyle = '#07060b'; pdisc(g, pg.x, pg.y + 3, 22);
        g.globalAlpha = 0.14 + 0.2 * pk0; g.fillStyle = CRIMSON[4]; pdisc(g, pg.x, pg.y + 3, 15);
        g.globalAlpha = 0.9; sigil(g, pg.x, pg.y + 3, 23 * Math.min(1, 0.3 + pg.age / 0.25), pg.age * (1.2 + 3 * pk0), GOLD[2], CRIMSON[3], pg.seed, false);
      }
      g.globalAlpha = 1;
      // 彈殼落在地上
      for (i = 0; i < pN; i++) { var p = parts[i]; if (p.t === 'casing') { g.fillStyle = p.c; g.globalAlpha = Math.min(1, (p.life - p.age) * 3); g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); } }
      // 衝刺殘影（在玩家腳下那一層）
      for (i = 0; i < ghosts.length; i++) {
        var gh = ghosts[i];
        g.globalAlpha = 0.55 * (1 - gh.age / gh.dur);
        g.drawImage(gh.img, gh.sx, gh.sy, gh.n, gh.n, gh.x - gh.ax, gh.y - gh.ay, gh.n, gh.n);
      }
      g.globalAlpha = 1;
      if (PA.Requiem) PA.Requiem.ground(g, cam);          // 食腐者之王：枯萎的地面、墓碑、骷髏虛影、亡魂的輪廓
    },

    drawTop: function (g) {
      var i, p, k, held = stopT > 0;                       // held：停頓中，這期間才生出來的血、碎屑、衝擊波先不畫，等停頓結束才噴出來
      // 飛行中的血團（V0.8.1）：一團濃稠的暗紅，外圈一圈鮮紅、一點高光，邊緣一鼓一鼓的
      for (i = 0; i < globs.length; i++) {
        var gb = globs[i]; if (!seen(gb.x, gb.y)) continue;
        var pul = Math.sin(FX.time * 30 + gb.id) > 0 ? 1 : 0, gx = Math.round(gb.x), gy = Math.round(gb.y) - 3;
        g.fillStyle = 'rgba(10,8,16,0.35)'; g.fillRect(gx - 3, gy + 6, 6, 2);                     // 影子
        g.fillStyle = '#5a0c18'; pdisc(g, gx, gy, 4 + pul);
        g.fillStyle = '#c8102e'; pdisc(g, gx, gy, 3);
        g.fillStyle = '#ff2a3c'; pdisc(g, gx + Math.round(gb.ux), gy + Math.round(gb.uy), 2);
        g.fillStyle = '#ffd0d6'; g.fillRect(gx - 1, gy - 2, 1, 1);
        g.fillStyle = '#8c1220'; pline(g, gx - gb.ux * 4, gy - gb.uy * 4, gx - gb.ux * 9, gy - gb.uy * 9);         // 拖在後面的一條血
      }
      // 開幕的布幕（V0.8.1）：目標兩側一對猩紅的布幕、上面一條金色的帷頭。先往兩邊拉開，最後一擊時落下淡出
      for (i = 0; i < curtains.length; i++) {
        var cu = curtains[i]; if (!seen(cu.x, cu.y)) continue;
        var op = Math.min(1, cu.age / 0.3), down = cu.age > cu.fin ? Math.min(1, (cu.age - cu.fin) / 0.5) : 0;
        var part = 4 + 14 * op * (2 - op), cw = 14, top = Math.round(cu.y - 30), h = 34, side, x0, col, fold, sway = Math.sin(cu.age * 5) * 0.8;
        g.globalAlpha = 0.9 * (1 - down);
        for (side = -1; side <= 1; side += 2) {
          x0 = Math.round(cu.x + side * part - (side < 0 ? cw : 0));
          for (fold = 0; fold < cw; fold++) {
            col = (fold % 4 === 0) ? '#5a0c18' : ((fold % 4 === 1) ? '#8c1220' : '#c8102e');
            var hh = h - Math.round(Math.abs(Math.sin((fold + cu.age * 6) * 0.9)) * 2 + down * 16 + (side < 0 ? fold : cw - 1 - fold) * 0.25 * op);
            g.fillStyle = col; g.fillRect(x0 + fold + Math.round(sway * (fold / cw)), top + Math.round(down * 18), 1, Math.max(1, hh));
          }
          g.fillStyle = '#f2c037'; g.fillRect(x0, top + Math.round(down * 18) + 4, cw, 1);           // 繫布幕的金繩
        }
        g.fillStyle = '#8c1220'; g.fillRect(Math.round(cu.x - part - cw - 2), top - 3, Math.round((part + cw + 2) * 2), 4);     // 帷頭
        g.fillStyle = '#f2c037'; g.fillRect(Math.round(cu.x - part - cw - 2), top + 1, Math.round((part + cw + 2) * 2), 1);
        for (k = -2; k <= 2; k++) { g.fillStyle = k & 1 ? '#ffd0d6' : '#f2c037'; g.fillRect(Math.round(cu.x + k * 7), top + 2, 1, 2); }   // 帷頭下的流蘇
        if (down < 1 && op > 0.5) {                        // 從上面打下來的一束光
          g.globalAlpha = 0.1 * (1 - down) * (0.8 + 0.2 * Math.sin(cu.age * 9)); g.fillStyle = '#ffd0d6';
          for (k = 0; k < 26; k++) g.fillRect(Math.round(cu.x - 3 - k * 0.45), top + 2 + k, Math.round(6 + k * 0.9), 1);
        }
      }
      g.globalAlpha = 1;
      // 狙擊彈道殘影
      for (i = 0; i < trails.length; i++) { var t = trails[i]; g.globalAlpha = (1 - t.age / t.dur) * 0.7; g.fillStyle = '#e8f4ff'; pline(g, t.x0, t.y0, t.x1, t.y1); }
      g.globalAlpha = 1;
      // 子彈
      for (i = 0; i < bN; i++) {
        var b = bullets[i], W = PA.WEAPONS[b.w], len = W.sniper ? 14 : (W.pellets > 1 ? 4 : (b.st ? 9 : 7));
        if (!seen(b.x, b.y)) continue;
        len = Math.min(len, b.dist - 8);
        if (len < 1) len = 1;
        if (b.rn) {                                        // 咒言：一串發光的符文，最前面那一個最亮
          var RP = b.dk ? ARCANE : SOUL, rj, rn = b.dk ? 2 : 3;
          g.fillStyle = RP[4]; pline(g, b.x - b.ux * Math.min(14, b.dist - 8), b.y - b.uy * Math.min(14, b.dist - 8), b.x, b.y);
          for (rj = rn - 1; rj >= 0; rj--) {
            if (b.dist - 8 < rj * 5) continue;
            g.fillStyle = rj === 0 ? RP[0] : (rj === 1 ? RP[1] : RP[2]);
            glyph(g, b.x - b.ux * rj * 5, b.y - b.uy * rj * 5, b.gl + rj * 3 + ((FX.time * 14) | 0) * (rj ? 0 : 1));
          }
          continue;
        }
        if (b.bo) { if (PA.Requiem) PA.Requiem.bolt(g, b); continue; }      // 食腐者之王的法術：一顆骷髏拖著殘魂
        if (b.mw && PA.Allure) { PA.Allure.maw(g, b); continue; }           // 暴食的渴望（V0.12）：長滿利齒的巨口
        if (b.mo && PA.Elegy) { PA.Elegy.bullet(g, b); continue; }          // 咒言（V0.51）：一行黑色的字
        if (b.wv && PA.Ensemble) { PA.Ensemble.bullet(g, b); continue; }    // 音波（V0.47）
        if (b.kn && PA.Minilove) { PA.Minilove.knife(g, b); continue; }     // 匕首（V0.71）：一邊飛一邊翻
        if (b.ft && PA.Destiny) { PA.Destiny.bullet(g, b); continue; }      // 絲線、盟約（V0.33）
        if (b.sd && PA.Kagura) { PA.Kagura.bullet(g, b); continue; }        // 紙垂（V0.27）
        if (b.sr) {                                        // 血矛（V0.9.4）：暗紅的矛身、一截發亮的矛尖、尖端一點白，後面拖一道淡淡的血光
          var sl = Math.min(b.pk ? 11 : 17, b.dist - 6); if (sl < 2) sl = 2;
          g.globalAlpha = 0.45; g.fillStyle = CRIMSON[4]; pline(g, b.x - b.ux * (sl + 7), b.y - b.uy * (sl + 7), b.x - b.ux * sl, b.y - b.uy * sl);
          g.globalAlpha = 1;
          g.fillStyle = b.pk ? CRIMSON[3] : CRIMSON[4]; pline(g, b.x - b.ux * sl, b.y - b.uy * sl, b.x - b.ux * 5, b.y - b.uy * 5);
          if (!b.pk) pline(g, b.x - b.ux * sl - b.uy, b.y - b.uy * sl + b.ux, b.x - b.ux * 6 - b.uy, b.y - b.uy * 6 + b.ux);
          g.fillStyle = '#ff2a3c'; pline(g, b.x - b.ux * 6, b.y - b.uy * 6, b.x, b.y);
          g.fillStyle = b.pk ? GOLD[1] : '#ffd0d6'; pline(g, b.x - b.ux * 2, b.y - b.uy * 2, b.x, b.y);
          g.fillStyle = '#c8102e'; g.fillRect(Math.round(b.x - b.ux * 5 - b.uy * 2), Math.round(b.y - b.uy * 5 + b.ux * 2), 1, 1); g.fillRect(Math.round(b.x - b.ux * 5 + b.uy * 2), Math.round(b.y - b.uy * 5 - b.ux * 2), 1, 1);
          continue;
        }
        if (b.st) {                                        // 血流：暗紅的尾巴、鮮紅的血珠、一點亮光
          g.fillStyle = '#5a0c18'; pline(g, b.x - b.ux * len, b.y - b.uy * len, b.x - b.ux * (len * 0.45), b.y - b.uy * (len * 0.45));
          g.fillStyle = '#c8102e'; pline(g, b.x - b.ux * (len * 0.5), b.y - b.uy * (len * 0.5), b.x, b.y);
          g.fillStyle = '#e5484d'; g.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 2, 2);
          g.fillStyle = '#ffd0d6'; g.fillRect(Math.round(b.x), Math.round(b.y) - 1, 1, 1);
          continue;
        }
        g.fillStyle = '#f2c037'; pline(g, b.x - b.ux * len, b.y - b.uy * len, b.x, b.y);
        g.fillStyle = '#fff6d0'; pline(g, b.x - b.ux * (len * 0.4), b.y - b.uy * (len * 0.4), b.x, b.y);
      }
      // 槍口火光
      for (i = 0; i < flashes.length; i++) {
        if (held && flashes[i].age === 0) continue;
        var f = flashes[i], fx = Math.round(f.x), fy = Math.round(f.y), s = f.s;
        g.fillStyle = '#fff6d0'; g.fillRect(fx - 1, fy - 1, 3, 3);
        g.fillStyle = '#f2c037';
        pline(g, fx, fy, fx + Math.cos(f.ang) * (3 + s), fy + Math.sin(f.ang) * (3 + s));
        pline(g, fx, fy, fx + Math.cos(f.ang + 0.7) * (1 + s), fy + Math.sin(f.ang + 0.7) * (1 + s));
        pline(g, fx, fy, fx + Math.cos(f.ang - 0.7) * (1 + s), fy + Math.sin(f.ang - 0.7) * (1 + s));
      }
      // 揮擊弧光
      for (i = 0; i < arcs.length; i++) {
        var a = arcs[i], c = a.f(); if (!c) continue;
        var prog = a.age / a.dur, head = a.a0 + (a.a1 - a.a0) * Math.min(1, prog * 1.6), tail = a.a0;
        var steps = Math.max(2, Math.abs(head - tail) * a.r / 1.2 | 0);
        g.globalAlpha = 1 - prog * 0.6;
        for (k = 0; k <= steps; k++) {
          var ang = tail + (head - tail) * k / steps, near = k / steps;
          for (var th = 0; th < a.th; th++) {
            g.fillStyle = (th === 0 && near > 0.5) ? '#ffffff' : a.c;
            g.fillRect(Math.round(c.x + Math.cos(ang) * (a.r - th)), Math.round(c.y + Math.sin(ang) * (a.r - th)), 1, 1);
          }
        }
      }
      for (i = 0; i < shafts.length; i++) drawShaft(g, shafts[i]);
      for (i = 0; i < stabs.length; i++) {
        var sb = stabs[i], sc = sb.f(); if (!sc) continue;
        var sk3 = Math.min(1, sb.age / sb.dur * 1.4), s1 = sb.d0 + (sb.len - sb.d0) * sk3, s0 = sb.d0 + (s1 - sb.d0) * 0.3, ca3 = Math.cos(sb.a), sa3 = Math.sin(sb.a);
        g.globalAlpha = 1; g.fillStyle = sb.c;
        for (k = -(sb.th >> 1); k <= sb.th >> 1; k++) pline(g, sc.x + ca3 * (s0 + Math.abs(k) * 4) - sa3 * k, sc.y + sa3 * (s0 + Math.abs(k) * 4) + ca3 * k, sc.x + ca3 * (s1 - Math.abs(k) * 3) - sa3 * k, sc.y + sa3 * (s1 - Math.abs(k) * 3) + ca3 * k);
        g.fillStyle = '#ffffff'; pline(g, sc.x + ca3 * (s0 + s1) / 2, sc.y + sa3 * (s0 + s1) / 2, sc.x + ca3 * s1, sc.y + sa3 * s1);
      }
      g.globalAlpha = 1;
      // 坍縮：外圈紅白閃爍，一圈圈往內收（越來越快），放射狀的裂痕被扯向圓心，中心一顆越來越大的黑核
      for (i = 0; i < implosions.length; i++) {
        var im = implosions[i], ik = Math.min(1, im.age / im.dur), rr = PA.Sprites.rng(im.seed), j, ph;
        g.globalAlpha = 0.9; g.fillStyle = (Math.floor(im.age * 24) & 1) ? '#ffffff' : '#e5484d'; pring(g, im.x, im.y, im.r * (1 - 0.12 * ik * ik));
        for (j = 0; j < 4; j++) {
          ph = (ik * ik * 3.2 + j / 4) % 1;
          g.globalAlpha = 0.25 + 0.6 * ph; g.fillStyle = j & 1 ? '#8c1220' : '#14121c';
          pring(g, im.x, im.y, im.r * (1 - ph)); if (j & 1) pring(g, im.x, im.y, im.r * (1 - ph) - 1);
        }
        g.globalAlpha = 0.85; g.fillStyle = '#07060b';
        for (j = 0; j < 12; j++) {
          var ia = rr() * 6.283, i0 = im.r * (1 - ik * (0.5 + 0.5 * rr())), i1 = Math.max(2, i0 - im.r * (0.16 + 0.3 * ik));
          pline(g, im.x + Math.cos(ia) * i0, im.y + Math.sin(ia) * i0, im.x + Math.cos(ia) * i1, im.y + Math.sin(ia) * i1);
        }
        g.globalAlpha = 1; g.fillStyle = '#07060b'; pdisc(g, im.x, im.y, 2 + 7 * ik);
        g.fillStyle = '#e5484d'; pring(g, im.x, im.y, 3 + 7 * ik);
      }
      // 坍縮結算：黑洞從整圈縮成一點
      for (i = 0; i < voids.length; i++) {
        var vd = voids[i], vp = vd.age / vd.dur, vr = vd.r * Math.pow(1 - vp, 2.2);
        g.globalAlpha = 0.94; g.fillStyle = '#07060b'; pdisc(g, vd.x, vd.y, vr);
        g.globalAlpha = 1; g.fillStyle = vp < 0.2 ? '#ffffff' : '#e5484d'; pring(g, vd.x, vd.y, vr + 1); if (vp < 0.2) pring(g, vd.x, vd.y, vr + 2);
      }
      g.globalAlpha = 1;
      // 安息之臂的手（V0.8）：捶下來之前從小法陣裡伸出來，捶在地上停一下，再沉回去。圖放大兩倍（巨手）
      for (i = 0; i < hands.length; i++) {
        var hh = hands[i], hs = PA.Sprites.graveHand ? PA.Sprites.graveHand(hh.dark) : null, hx = Math.round(hh.x), hy = Math.round(hh.y);
        if (!hs || !seen(hh.x, hh.y)) continue;
        var up = (hh.age - (hh.warn - 0.2)) / 0.16, after = hh.age - hh.warn, im, iw, ih, vis;
        g.imageSmoothingEnabled = false;
        if (after < 0) {
          if (up <= 0) continue;
          im = hs.reach; iw = im.width; ih = im.height; vis = Math.max(1, Math.round(ih * Math.min(1, up)));
          g.globalAlpha = 1;
          g.drawImage(im, 0, 0, iw, vis, hx - iw, hy - vis * 2 + 2, iw * 2, vis * 2);      // 從地裡往上伸：先露出手指
        } else {
          im = hs.slam; iw = im.width; ih = im.height;
          var sink = Math.max(0, (after - 0.32) / 0.4), sv = Math.max(1, Math.round(ih * (1 - sink)));
          g.globalAlpha = Math.max(0, 1 - sink * sink);
          if (after < 0.07) { g.fillStyle = '#ffffff'; g.globalAlpha = 0.5; pdisc(g, hx, hy, hh.r * 0.8); g.globalAlpha = 1; }
          g.drawImage(im, 0, ih - sv, iw, sv, hx - iw, hy - ih + (ih - sv) * 2 + (after < 0.05 ? -2 : 0), iw * 2, sv * 2);      // 沉回去：從手指那一頭開始消失
        }
      }
      g.globalAlpha = 1;
      // 爆炸核心：先白、再黃、最後橘紅，越來越大越來越淡
      for (i = 0; i < blasts.length; i++) {
        if (held && blasts[i].age === 0) continue;
        var bl = blasts[i], bp = bl.age / bl.dur, br = bl.r * (0.45 + 0.55 * bp);
        g.globalAlpha = 1 - bp * bp;
        if (bl.k === 1) { g.fillStyle = '#ffffff'; pdisc(g, bl.x, bl.y, br * 1.4); }
        else if (bl.k === 2) {                            // 血色的核心（永恆血夜）
          g.fillStyle = bp < 0.5 ? '#c8102e' : '#8c1220'; pdisc(g, bl.x, bl.y, br);
          g.fillStyle = bp < 0.3 ? '#ffd0d6' : '#ff6b7a'; pdisc(g, bl.x, bl.y, br * 0.55);
        }
        else if (bl.k === 3 || bl.k === 4) {              // 靈火（3）／奧術（4）的核心（巫妖，V0.8）
          var BP = bl.k === 3 ? SOUL : ARCANE;
          g.fillStyle = bp < 0.5 ? BP[2] : BP[4]; pdisc(g, bl.x, bl.y, br);
          g.fillStyle = bp < 0.35 ? '#ffffff' : BP[1]; pdisc(g, bl.x, bl.y, br * 0.55);
        }
        else {
          g.fillStyle = bp < 0.5 ? '#f08a3c' : '#e5484d'; pdisc(g, bl.x, bl.y, br);
          g.fillStyle = bp < 0.35 ? '#ffffff' : '#ffe9a0'; pdisc(g, bl.x, bl.y, br * 0.6);
        }
      }
      g.globalAlpha = 1;
      // 雷絲（FX.zap）：每一幀重新折一次，最後一段時間變淡
      for (i = 0; i < zaps.length; i++) {
        var zz = zaps[i], zk = zz.age / zz.dur;
        if (!seen(zz.x0, zz.y0) && !seen(zz.x1, zz.y1)) continue;
        g.globalAlpha = zk > 0.6 ? (1 - zk) / 0.4 : 1; g.fillStyle = zz.c;
        zapDraw(g, zz.x0, zz.y0, zz.x1, zz.y1, zz.jag, zz.w > 1, zz.w > 1);
      }
      g.globalAlpha = 1;
      // 流進身體裡的血珠（FX.bloodFlow）：一串血珠沿著弧線流過去，最前面那一顆最亮
      for (i = 0; i < flows.length; i++) {
        var fw = flows[i], fj, fn = fw.n;
        for (fj = 0; fj < fn; fj++) {
          var ft = Math.min(1, Math.max(0, fw.age / fw.dur * 1.5 - fj / fn * 0.5)); if (ft <= 0 || ft >= 1) continue;
          var e1 = 1 - ft, qx = e1 * e1 * fw.x0 + 2 * e1 * ft * fw.cx + ft * ft * fw.x1, qy = e1 * e1 * fw.y0 + 2 * e1 * ft * fw.cy + ft * ft * fw.y1;
          if (!seen(qx, qy)) continue;
          g.globalAlpha = 0.9; g.fillStyle = fj % 3 === 0 ? FLOW[2] : FLOW[1]; pdisc(g, qx, qy, fj === 0 ? 2 : 1);
          if (fj < 2) { g.fillStyle = fj === 0 ? '#ffffff' : FLOW[0]; g.fillRect(Math.round(qx), Math.round(qy) - 1, 1, 1); }
        }
      }
      g.globalAlpha = 1;
      // 硬血長鞭（V0.9.4，苛政／暴政）：從升空的人身上甩出去一道弧線，抽到底再收回來；越靠近鞭梢越亮，沿路幾根倒刺
      for (i = 0; i < whips.length; i++) {
        var wh = whips[i], wo = wh.f ? wh.f() : null; if (!wo) continue;
        var wx0 = wo.x, wy0 = wo.y - 18, wdx = wh.x1 - wx0, wdy = wh.y1 - wy0, wl = Math.sqrt(wdx * wdx + wdy * wdy) || 1;
        if (!seen(wx0, wy0) && !seen(wh.x1, wh.y1)) continue;
        var wcx = (wx0 + wh.x1) / 2 - wdy / wl * wl * 0.28 * wh.side, wcy = (wy0 + wh.y1) / 2 + wdx / wl * wl * 0.28 * wh.side - 12;
        var wext = wh.age < 0.09 ? wh.age / 0.09 : (wh.age > 0.2 ? Math.max(0, 1 - (wh.age - 0.2) / (wh.dur - 0.2)) : 1), wn = Math.max(4, Math.round(wl / 4)), wj, lxp = wx0, lyp = wy0;
        for (wj = 1; wj <= wn * wext; wj++) {
          var wt = wj / wn, we = 1 - wt, qx2 = we * we * wx0 + 2 * we * wt * wcx + wt * wt * wh.x1, qy2 = we * we * wy0 + 2 * we * wt * wcy + wt * wt * wh.y1;
          g.fillStyle = '#14121c'; pline(g, lxp, lyp + 1, qx2, qy2 + 1); pline(g, lxp + 1, lyp + 1, qx2 + 1, qy2 + 1);      // 底下一道黑邊，鞭子才有厚度
          g.fillStyle = wt > 0.85 ? (wh.grand ? GOLD[1] : '#ffd0d6') : (wt > 0.5 ? '#ff2a3c' : (wt > 0.2 ? CRIMSON[3] : CRIMSON[4]));
          pline(g, lxp, lyp, qx2, qy2); pline(g, lxp + 1, lyp, qx2 + 1, qy2);
          if (wh.grand && wt > 0.3) { g.fillStyle = GOLD[2]; pline(g, lxp, lyp - 1, qx2, qy2 - 1); }                         // 暴政：鞭子上緣一道金
          if (wj % 3 === 0) { g.fillStyle = CRIMSON[5]; g.fillRect(Math.round(qx2 - wdy / wl * 2 * wh.side), Math.round(qy2 + wdx / wl * 2 * wh.side), 1, 1); }
          lxp = qx2; lyp = qy2;
        }
        if (wext > 0.9) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(lxp) - 1, Math.round(lyp) - 1, 3, 3); g.fillStyle = wh.grand ? GOLD[1] : '#ffd0d6'; g.fillRect(Math.round(lxp) - 2, Math.round(lyp), 5, 1); g.fillRect(Math.round(lxp), Math.round(lyp) - 2, 1, 5); }      // 鞭梢抽到底的那一下閃一個十字
      }
      // 血之冊封的處決演出（V0.9.4）：六支血槍從地上升起來圍住目標、頭上一頂王冠慢慢降下來、一道金光罩著；最後血槍一起刺進去
      for (i = 0; i < pins.length; i++) {
        var pp = pins[i], pk = Math.min(1, pp.age / pp.dur), px0 = Math.round(pp.x), py0 = Math.round(pp.y), pj;
        if (!seen(pp.x, pp.y) || pp.age > pp.dur + 0.15) continue;
        var rise = Math.min(1, pp.age / 0.35), stab = pk > 0.88 ? Math.min(1, (pk - 0.88) / 0.08) : 0;
        g.globalAlpha = 0.12 + 0.1 * Math.sin(pp.age * 14); g.fillStyle = GOLD[1];                    // 金光
        for (pj = 0; pj < 30; pj++) g.fillRect(px0 - 2 - (pj >> 3), py0 - 36 + pj, 5 + (pj >> 2), 1);
        g.globalAlpha = 1;
        for (pj = 0; pj < 6; pj++) {
          var pa = pj * 1.0472 + 0.35, bxp = pp.x + Math.cos(pa) * 18, byp = pp.y + 4 + Math.sin(pa) * 9, L = 17 * rise;
          var txp = bxp + (pp.x - bxp) * (0.25 + 0.75 * stab), typ = byp - L + (pp.y - 5 - (byp - L)) * stab + Math.sin(pp.age * 9 + pj) * (1 - stab);
          g.fillStyle = CRIMSON[4]; pline(g, bxp, byp, txp, typ); pline(g, bxp + 1, byp, txp + 1, typ);
          g.fillStyle = '#ff2a3c'; pline(g, bxp + (txp - bxp) * 0.6, byp + (typ - byp) * 0.6, txp, typ);
          g.fillStyle = (Math.floor(pp.age * 16 + pj) & 1) ? '#ffffff' : '#ffd0d6'; g.fillRect(Math.round(txp), Math.round(typ), 1, 1);
          if (rise >= 1 && !stab && ((Math.floor(pp.age * 12) + pj) % 3) === 0) { g.globalAlpha = 0.55; g.fillStyle = CRIMSON[2]; pline(g, txp, typ, pp.x, pp.y - 5); g.globalAlpha = 1; }      // 血絲纏上去
        }
        var cy0 = Math.round(pp.y - 34 + 12 * Math.min(1, pp.age / 0.6) + (stab ? 6 * stab : Math.sin(pp.age * 5) * 1.2));       // 王冠
        g.globalAlpha = 0.25 + 0.15 * Math.sin(pp.age * 10); g.fillStyle = GOLD[2]; pdisc(g, px0, cy0 + 1, 7);
        g.globalAlpha = 1;
        g.fillStyle = '#14121c'; g.fillRect(px0 - 6, cy0 - 4, 13, 8);
        g.fillStyle = GOLD[3]; g.fillRect(px0 - 5, cy0, 11, 3);
        g.fillStyle = GOLD[2]; g.fillRect(px0 - 5, cy0, 11, 1); g.fillRect(px0 - 5, cy0 - 3, 2, 3); g.fillRect(px0 - 1, cy0 - 3, 3, 3); g.fillRect(px0 + 4, cy0 - 3, 2, 3);
        g.fillStyle = GOLD[0]; g.fillRect(px0 - 5, cy0 - 3, 1, 1); g.fillRect(px0, cy0 - 3, 1, 1); g.fillRect(px0 + 5, cy0 - 3, 1, 1);
        g.fillStyle = (Math.floor(pp.age * 8) & 1) ? '#ff2a3c' : '#ffd0d6'; g.fillRect(px0 - 3, cy0 + 1, 1, 1); g.fillRect(px0, cy0 + 1, 1, 1); g.fillRect(px0 + 3, cy0 + 1, 1, 1);
        g.globalAlpha = 0.9; g.fillStyle = pk > 0.75 && (Math.floor(pp.age * 20) & 1) ? '#ffffff' : GOLD[2];                     // 倒數的圈：越收越小
        pring(g, px0, py0 + 3, 26 - 20 * pk);
        g.globalAlpha = 1;
      }
      // 衝擊波
      for (i = 0; i < rings.length; i++) { if (held && rings[i].age === 0) continue; var r = rings[i], pr = r.age / r.dur; g.globalAlpha = 1 - pr; g.fillStyle = r.c; pring(g, r.x, r.y, r.r0 + (r.r1 - r.r0) * pr); }
      g.globalAlpha = 1;
      // 粒子
      for (i = 0; i < pN; i++) {
        p = parts[i]; if (p.t === 'casing' || (held && p.age === 0)) continue;
        if (p.t === 'dust') g.globalAlpha = (1 - p.age / p.life) * 0.7;
        var sz = p.big ? 2 : 1;
        if (p.t === 'fire') {                             // 火：白 → 黃 → 橘 → 紅 → 煙，越燒越小
          var fk = p.age / p.life;
          g.fillStyle = FIRE[Math.min(FIRE.length - 1, (fk * FIRE.length) | 0)];
          if (fk > 0.78) g.globalAlpha = 0.55;
          sz = p.big ? (fk < 0.35 ? 3 : (fk < 0.7 ? 2 : 1)) : (fk < 0.5 ? 2 : 1);
        } else if (p.t === 'soul' || p.t === 'arc') {     // 靈火／奧術的火（V0.8）：白 → 亮 → 暗，越燒越小
          var sk2 = p.age / p.life, SP = p.t === 'soul' ? SOUL : ARCANE;
          g.fillStyle = SP[Math.min(SP.length - 1, (sk2 * SP.length) | 0)];
          if (sk2 > 0.8) g.globalAlpha = 0.5;
          sz = p.big ? (sk2 < 0.35 ? 3 : (sk2 < 0.7 ? 2 : 1)) : (sk2 < 0.5 ? 2 : 1);
        } else if (p.t === 'rune') {                      // 飄著的符文
          g.globalAlpha = Math.min(1, (1 - p.age / p.life) * 2.5); g.fillStyle = p.c;
          glyph(g, p.x, p.y, p.gl || 0);
          g.globalAlpha = 1;
          continue;
        } else g.fillStyle = p.c;
        g.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
        g.globalAlpha = 1;
      }
      for (i = 0; i < contacts.length; i++) {              // 命中的那一瞬間（V0.30）
        var co = contacts[i], ck = 1 - co.age / co.dur, cl = (6 + 4 * co.l) * (0.5 + 0.5 * ck), ca = co.a + 1.2, cx = co.x, cy = co.y;
        g.fillStyle = co.c; pline(g, cx - Math.cos(ca) * cl * 1.5, cy - Math.sin(ca) * cl * 1.5, cx + Math.cos(ca) * cl * 1.5, cy + Math.sin(ca) * cl * 1.5);
        if (co.l) pline(g, cx - Math.cos(co.a) * cl, cy - Math.sin(co.a) * cl, cx + Math.cos(co.a) * cl * 0.8, cy + Math.sin(co.a) * cl * 0.8);
        g.fillStyle = '#ffffff'; pline(g, cx - Math.cos(ca) * cl, cy - Math.sin(ca) * cl, cx + Math.cos(ca) * cl, cy + Math.sin(ca) * cl); pdisc(g, cx, cy, ck > 0.4 ? 1 + (co.l >> 1) : 1);
      }
      if (PA.Requiem) PA.Requiem.top(g);                  // 食腐者之王：魂絲、霧、灰燼、骨片
    },

    /*
     * 煙霧區。smokes: [{x, y, r, until}]（伺服器給的位置、半徑與結束時間），nowS: 與 until 同一個基準的秒數。
     * 畫在玩家上面，把裡面的東西蓋住；自己站在煙裡時，身邊留一小圈看得到的範圍（peek = {x, y, r} 或 null）。
     * 伺服器本來就不會把煙霧另一邊的人送過來，這裡只是讓畫面看起來一致。
     */
    drawSmoke: function (g, cam, smokes, nowS, peek) {
      if (!smokes || !smokes.length) return;
      var i, j, s, any = false, total = (PA.THROWABLES && PA.THROWABLES.smoke) ? PA.THROWABLES.smoke.duration : 9;
      if (!smokeCv) { smokeCv = document.createElement('canvas'); smokeG = smokeCv.getContext('2d'); }
      if (smokeCv.width !== View.w + 32 || smokeCv.height !== View.h + 32) { smokeCv.width = View.w + 32; smokeCv.height = View.h + 32; }   // 視野放大時跟著變大
      var ox = cam.x - 16, oy = cam.y - 16, puffs = q() === 0 ? 6 : 10;
      smokeG.setTransform(1, 0, 0, 1, 0, 0);
      smokeG.globalCompositeOperation = 'source-over'; smokeG.globalAlpha = 1;
      smokeG.clearRect(0, 0, smokeCv.width, smokeCv.height);
      for (i = 0; i < smokes.length; i++) {
        s = smokes[i];
        var left = s.until - nowS; if (left <= 0) continue;
        if (s.x + s.r * 1.4 < ox || s.y + s.r * 1.4 < oy || s.x - s.r * 1.4 > ox + smokeCv.width || s.y - s.r * 1.4 > oy + smokeCv.height) continue;
        var grow = Math.min(1, Math.max(0.25, (total - left) / 0.6)), fade = Math.min(1, left / 1.2);
        var rr = PA.Sprites.rng(((s.x * 31 + s.y * 17) | 0) + 7), R = s.r * grow;
        smokeG.globalAlpha = fade * (s.ours ? 0.3 : 1);      // 自己人放的煙霧彈（V0.64）看得穿：畫成半透明
        for (var layer = 0; layer < 3; layer++) {         // 三層：暗、中、亮，疊出像素風的雲
          smokeG.fillStyle = layer === 0 ? '#5d6170' : (layer === 1 ? '#8a8d98' : '#b4b7c0');
          rr = PA.Sprites.rng(((s.x * 31 + s.y * 17) | 0) + 7);
          for (j = 0; j < puffs; j++) {
            var pa = rr() * 6.283, pd = rr() * R * 0.62, pr = R * (0.36 + rr() * 0.26), ph = rr() * 6.283;
            var px = s.x + Math.cos(pa) * pd + Math.sin(nowS * 0.7 + ph) * 2.5 - ox, py = s.y + Math.sin(pa) * pd + Math.cos(nowS * 0.55 + ph) * 2 - oy;
            if (layer === 0) pdisc(smokeG, px, py + 1, pr);
            else if (layer === 1) pdisc(smokeG, px - 1, py - 1, pr * 0.82);
            else pdisc(smokeG, px - pr * 0.25, py - pr * 0.3, pr * 0.4);
          }
        }
        any = true;
      }
      if (!any) return;
      if (peek) {                                         // 身邊留一圈半透明的缺口
        smokeG.globalCompositeOperation = 'destination-out';
        smokeG.globalAlpha = 0.55; pdisc(smokeG, peek.x - ox, peek.y - oy, peek.r);
        smokeG.globalAlpha = 0.6; pdisc(smokeG, peek.x - ox, peek.y - oy, peek.r * 0.6);
        smokeG.globalCompositeOperation = 'source-over';
      }
      smokeG.globalAlpha = 1;
      g.globalAlpha = 0.95;
      g.drawImage(smokeCv, Math.round(ox), Math.round(oy));
      g.globalAlpha = 1;
    },

    /*
     * 角色死亡留下的黑霧。fogs: [{x, y, r, until, ch}]（伺服器給的位置、半徑、結束時間、留下霧的角色編號）。
     * 畫在玩家上面但不是全黑：裡面的人影還看得到（它只會讓人受傷，不擋視線）。邊緣有一圈暗紅的虛線標出會受傷的範圍。
     */
    drawFog: function (g, cam, fogs, nowS) {
      if (!fogs || !fogs.length) return;
      var i, j, f, any = false;
      if (!fogCv) { fogCv = document.createElement('canvas'); fogG = fogCv.getContext('2d'); }
      if (fogCv.width !== View.w + 32 || fogCv.height !== View.h + 32) { fogCv.width = View.w + 32; fogCv.height = View.h + 32; }
      var ox = cam.x - 16, oy = cam.y - 16, puffs = q() === 0 ? 7 : 12;
      fogG.setTransform(1, 0, 0, 1, 0, 0); fogG.globalAlpha = 1;
      fogG.clearRect(0, 0, fogCv.width, fogCv.height);
      for (i = 0; i < fogs.length; i++) {
        f = fogs[i];
        var left = f.until - nowS; if (left <= 0) continue;
        if (f.x + f.r * 1.4 < ox || f.y + f.r * 1.4 < oy || f.x - f.r * 1.4 > ox + fogCv.width || f.y - f.r * 1.4 > oy + fogCv.height) continue;
        var chr = PA.CHARACTERS ? PA.CHARACTERS.at(f.ch) : null, total = (chr && chr.death && chr.death.duration) || 5;
        var grow = Math.min(1, Math.max(0.3, (total - left) / 0.45)), fade = 1, R = f.r * grow, rr;
        RS.zone('fog' + f.x + ',' + f.y, f.until, nowS, [['pool', { x: f.x, y: f.y, r: f.r * 0.9, m: 'soot', dim: 1.6, al: 0.6, t: 1.1 }]]);
        fogG.globalAlpha = fade;
        for (var layer = 0; layer < 3; layer++) {
          fogG.fillStyle = layer === 0 ? '#07060b' : (layer === 1 ? '#14121c' : '#2a1a26');
          rr = PA.Sprites.rng(((f.x * 31 + f.y * 17) | 0) + 11);
          for (j = 0; j < puffs; j++) {
            var pa = rr() * 6.283, pd = rr() * R * 0.66, pr = R * (0.34 + rr() * 0.24), ph = rr() * 6.283;
            var px = f.x + Math.cos(pa) * pd + Math.sin(nowS * 0.9 + ph) * 3 - ox, py = f.y + Math.sin(pa) * pd + Math.cos(nowS * 0.7 + ph) * 2.5 - oy;
            if (layer === 0) pdisc(fogG, px, py + 1, pr);
            else if (layer === 1) pdisc(fogG, px - 1, py - 1, pr * 0.7);
            else pdisc(fogG, px - pr * 0.25, py - pr * 0.3, pr * 0.28);
          }
        }
        any = true;
      }
      if (!any) return;
      fogG.globalAlpha = 1;
      g.globalAlpha = 0.8;
      g.drawImage(fogCv, Math.round(ox), Math.round(oy));
      // 範圍線和往上飄的暗紅火星（直接畫在主畫布上）
      for (i = 0; i < fogs.length; i++) {
        f = fogs[i];
        var lf = f.until - nowS; if (lf <= 0) continue;
        var n = Math.max(12, Math.round(f.r * 6.283 / 2)), k2;
        g.globalAlpha = 0.75; g.fillStyle = '#8c1220';
        for (k2 = 0; k2 < n; k2++) { if (((k2 + ((nowS * 6) | 0)) % 4) >= 2) continue; var an = k2 * 6.283 / n; g.fillRect(Math.round(f.x + Math.cos(an) * f.r), Math.round(f.y + Math.sin(an) * f.r), 1, 1); }
        var r2 = PA.Sprites.rng(((f.x * 13 + f.y * 7) | 0) + 3);
        g.fillStyle = '#e5484d';
        for (k2 = 0; k2 < 9; k2++) {
          var ea = r2() * 6.283, ed = r2() * f.r * 0.8, ep = (nowS * (0.5 + r2() * 0.6) + r2()) % 1;
          g.globalAlpha = (1 - ep) * 0.8;
          g.fillRect(Math.round(f.x + Math.cos(ea) * ed), Math.round(f.y + Math.sin(ea) * ed - ep * 12), 1, 1);
        }
      }
      g.globalAlpha = 1;
    },

/*
     * 寒氣（溫迪戈的毀滅之戟落地後留下的）：畫在地上、人的腳下。一片淡藍的霜、幾塊比較白的冰面、邊界一圈慢慢轉的虛線、
     * 一顆一顆閃爍的冰晶、貼著地面往外飄的冷霧。frosts: [{x, y, r, until, born}]，nowS 和 until 同一個時間基準。
     */
    drawFrost: function (g, cam, frosts, nowS) {
      if (!frosts || !frosts.length) return;
      var i, j, f, a, d;
      for (i = 0; i < frosts.length; i++) {
        f = frosts[i];
        var left = f.until - nowS; if (left <= 0) continue;
        if (f.x + f.r + 8 < cam.x || f.y + f.r + 8 < cam.y || f.x - f.r - 8 > cam.x + View.w || f.y - f.r - 8 > cam.y + View.h) continue;
        var age = nowS - (f.born || nowS), grow = Math.min(1, 0.35 + age / 0.25), fade = 1, R = f.r * grow;      // V0.30：還會緩速的時候不變淡，結束的那一刻直接換成殘留
        RS.zone('frost' + f.x + ',' + f.y, f.until, nowS, [['pool', { x: f.x, y: f.y, r: f.r * 0.9, m: 'chill', dim: 1.6, al: 0.6, t: 1.2 }], ['burst', { x: f.x, y: f.y, r: f.r * 0.6, n: 13, m: 'ice', dim: 1.6, al: 0.7, t: 1.1 }]]);
        var rr = PA.Sprites.rng(((f.x * 29 + f.y * 13) | 0) + 5);
        g.globalAlpha = 0.2 * fade; g.fillStyle = '#5fb0e8'; pdisc(g, f.x, f.y, R);
        g.globalAlpha = 0.16 * fade; g.fillStyle = '#9fd8ff'; pdisc(g, f.x, f.y, R * 0.72);
        g.fillStyle = '#dff4ff';
        for (j = 0; j < 6; j++) {                               // 幾塊比較白的冰面
          a = rr() * 6.283; d = rr() * R * 0.6;
          g.globalAlpha = (0.14 + 0.06 * Math.sin(nowS * 2 + j)) * fade; pdisc(g, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, R * (0.12 + rr() * 0.14));
        }
        var n = Math.max(16, Math.round(R * 6.283 / 2)), ph = (nowS * 7) | 0;
        g.globalAlpha = 0.85 * fade; g.fillStyle = '#dff4ff';
        for (j = 0; j < n; j++) { if (((j + ph) % 4) >= 2) continue; a = j * 6.283 / n; g.fillRect(Math.round(f.x + Math.cos(a) * R), Math.round(f.y + Math.sin(a) * R), 1, 1); }
        g.globalAlpha = 0.5 * fade; g.fillStyle = '#5fb0e8';
        for (j = 0; j < n; j++) { if (((j + n - ph % n) % 6) >= 2) continue; a = j * 6.283 / n; g.fillRect(Math.round(f.x + Math.cos(a) * (R - 3)), Math.round(f.y + Math.sin(a) * (R - 3)), 1, 1); }
        for (j = 0; j < (q() === 0 ? 10 : 22); j++) {           // 冰晶：十字形，一閃一閃
          a = rr() * 6.283; d = Math.sqrt(rr()) * R * 0.92;
          var tw = (nowS * (0.7 + rr() * 0.9) + rr()) % 1, cx = Math.round(f.x + Math.cos(a) * d), cy = Math.round(f.y + Math.sin(a) * d);
          if (tw > 0.55) continue;
          g.globalAlpha = (1 - tw / 0.55) * fade; g.fillStyle = '#ffffff'; g.fillRect(cx, cy, 1, 1);
          if (tw < 0.25) { g.fillStyle = '#9fd8ff'; g.fillRect(cx - 1, cy, 1, 1); g.fillRect(cx + 1, cy, 1, 1); g.fillRect(cx, cy - 1, 1, 1); g.fillRect(cx, cy + 1, 1, 1); }
        }
        for (j = 0; j < 8; j++) {                               // 冷霧：貼著地面慢慢往外飄
          a = rr() * 6.283; var mp = (nowS * (0.25 + rr() * 0.3) + rr()) % 1;
          d = R * (0.25 + 0.8 * mp);
          g.globalAlpha = 0.3 * (1 - mp) * fade; g.fillStyle = '#dff4ff';
          g.fillRect(Math.round(f.x + Math.cos(a) * d) - 1, Math.round(f.y + Math.sin(a) * d * 0.9), 3, 1);
        }
      }
      g.globalAlpha = 1;
    },

    /*
     * 血液擴散留下的血霧（V0.8.1）。mists: Net.mists 的格式 [{x, y, r, until, born, o}]，nowS 和 until 同一個時間基準。
     * top = false：畫在地上（一攤冒泡的濃血、邊緣一圈慢慢轉的虛線）；top = true：飄在人身上的血氣
     */
    drawMists: function (g, cam, mists, nowS, top) {
      if (!mists || !mists.length) return;
      var i, j, m, a, d;
      for (i = 0; i < mists.length; i++) {
        m = mists[i];
        var left = m.until - nowS; if (left <= 0) continue;
        if (m.x + m.r + 8 < cam.x || m.y + m.r + 8 < cam.y || m.x - m.r - 8 > cam.x + View.w || m.y - m.r - 8 > cam.y + View.h) continue;
        var age = nowS - (m.born || nowS), grow = Math.min(1, 0.4 + age / 0.2), fade = 1, R = m.r * grow;
        if (!top) RS.zone('mist' + m.x + ',' + m.y, m.until, nowS, [['pool', { x: m.x, y: m.y, r: m.r * 0.95, m: 'mist', dim: 1.4, al: 0.65, t: 1.2 }]]);
        var rr = PA.Sprites.rng(((m.x * 31 + m.y * 17) | 0) + 9);
        if (!top) {
          g.globalAlpha = 0.26 * fade; g.fillStyle = '#5a0c18'; pdisc(g, m.x, m.y, R);
          g.globalAlpha = 0.18 * fade; g.fillStyle = '#8c1220'; pdisc(g, m.x, m.y, R * 0.74);
          for (j = 0; j < 7; j++) {                            // 一團一團比較濃的血
            a = rr() * 6.283 + nowS * 0.3 * (j & 1 ? 1 : -1); d = rr() * R * 0.62;
            g.globalAlpha = (0.16 + 0.07 * Math.sin(nowS * 3 + j)) * fade; g.fillStyle = '#c8102e'; pdisc(g, m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, R * (0.12 + rr() * 0.12));
          }
          var n = Math.max(16, Math.round(R * 6.283 / 2)), ph = (nowS * 6) | 0;
          g.globalAlpha = 0.8 * fade; g.fillStyle = '#e5484d';
          for (j = 0; j < n; j++) { if (((j + ph) % 4) >= 2) continue; a = j * 6.283 / n; g.fillRect(Math.round(m.x + Math.cos(a) * R), Math.round(m.y + Math.sin(a) * R), 1, 1); }
          for (j = 0; j < (q() === 0 ? 6 : 14); j++) {         // 冒泡：鼓起來、破掉
            a = rr() * 6.283; d = Math.sqrt(rr()) * R * 0.9;
            var bt = (nowS * (0.8 + rr()) + rr()) % 1, bx = Math.round(m.x + Math.cos(a) * d), by = Math.round(m.y + Math.sin(a) * d);
            if (bt > 0.6) continue;
            g.globalAlpha = (bt < 0.45 ? 0.75 : 0.75 * (1 - (bt - 0.45) / 0.15)) * fade;
            g.fillStyle = bt < 0.45 ? '#ff6b7a' : '#ffd0d6';
            if (bt < 0.45) g.fillRect(bx, by, 1, 1); else { g.fillRect(bx - 1, by, 1, 1); g.fillRect(bx + 1, by, 1, 1); g.fillRect(bx, by - 1, 1, 1); }
          }
        } else {
          for (j = 0; j < (q() === 0 ? 6 : 12); j++) {         // 往上飄的血氣
            a = rr() * 6.283; var mp = (nowS * (0.35 + rr() * 0.4) + rr()) % 1;
            d = Math.sqrt(rr()) * R * 0.9;
            g.globalAlpha = 0.32 * (1 - mp) * fade; g.fillStyle = j % 3 ? '#c8102e' : '#ff6b7a';
            g.fillRect(Math.round(m.x + Math.cos(a) * d) - 1, Math.round(m.y + Math.sin(a) * d - mp * 12), 3, 1);
          }
        }
      }
      g.globalAlpha = 1;
    },

    /*
     * 巫妖留在場上的法術（V0.8）。zones: Net.zones 的格式 [{kind, x, y, r, until, born, o, shade, ang, arc, p1}]，nowS 和 until 同一個時間基準。
     * top = false：畫在地上、人的腳下（燃燒的地面、漩渦、安息之臂的大法陣、黑影罩住的範圍）；
     * top = true ：畫在人的上面（擴散中的黑影、漩渦的核心、火浪的前緣）。陰影放的那一份（shade）用深紫色、淡一點。
     *   1 燃燒的地面  扇形：一片焦黑、滿地跳動的火舌、蔓延中的前緣一道亮線；牆擋住的地方不畫（照地圖自己算一次，記在那一筆上）
     *   2 漩渦        暗下來的圓、往中心轉進去的四條旋臂、一圈圈往內收的環、中心一顆亮核
     *   3 安息之臂    一整片慢慢轉的大法陣（手和小法陣是另外的事件）
     *   4 黑影        一圈往外衝的黑影，每一團裡有一雙眼睛
     */
    // king = true：只畫食腐者之王的那三種（祭壇、風暴、鐘盤），畫在最底下，不蓋住別人留在地上的法術和預警；地上那一層（top = false）分兩次畫
    drawZones: function (g, cam, zones, nowS, top, king) {
      if (!zones || !zones.length) return;
      var i, j, z, a, d, MAP = PA.MAP, low = q() === 0;
      for (i = 0; i < zones.length; i++) {
        z = zones[i]; if (!top && (z.kind >= 5) !== !!king) continue;
        var left = z.until - nowS, age = nowS - z.born; if (left <= 0 || age < 0) continue;
        if (z.x + z.r + 12 < cam.x || z.y + z.r + 12 < cam.y || z.x - z.r - 12 > cam.x + View.w || z.y - z.r - 12 > cam.y + View.h) continue;
        if (z.kind >= 5) { if (PA.Requiem) PA.Requiem.zone(g, z, nowS, top, low, left, age); continue; }      // 食腐者之王的祭壇、死亡風暴、鐘盤（public/js/requiem.js）
        var P = z.shade ? ARCANE : SOUL, dim = z.shade ? 0.6 : 1, x = z.x, y = z.y;
        if (z.kind === 1) {
          var half = z.arc * Math.PI / 360, front = Math.min(z.r, age * z.p1 + 4), spreading = age * z.p1 < z.r, fade = 1;
          if (!top) RS.zone('fire' + (z.id || x + ',' + y), z.until, nowS, [['fan', { x: x, y: y, r: z.r * 0.94, a: z.ang, half: half * 0.94, m: z.shade ? 'arcane' : 'rune', dim: 1.6, al: 0.6, t: 1.1 }]]);
          if (!z._ray) {                                     // 每一條射線最遠燒到哪（牆擋得住）、每一朵火舌的位置：只算一次
            var NR = Math.max(8, Math.round(z.arc / 5)), rr = PA.Sprites.rng(((z.x * 31 + z.y * 17) | 0) + (z.id || 0) * 7), nf = Math.min(110, Math.round(z.r * z.r * half / 150));
            z._ray = [];
            for (j = 0; j <= NR; j++) {
              a = z.ang - half + 2 * half * j / NR;
              var hit = MAP && MAP.raycast ? MAP.raycast(x, y, x + Math.cos(a) * z.r, y + Math.sin(a) * z.r) : null;
              z._ray.push(a, hit ? Math.max(0, Math.hypot(hit.x - x, hit.y - y) - 1) : z.r);
            }
            z._fl = [];
            for (j = 0; j < nf; j++) {
              a = z.ang + (rr() * 2 - 1) * half; d = Math.sqrt(rr()) * z.r;
              var fx = x + Math.cos(a) * d, fy = y + Math.sin(a) * d;
              if (MAP && MAP.lineOfSight && !MAP.lineOfSight(x, y, fx, fy)) continue;
              z._fl.push(fx, fy, d, rr() * 6.283, 2.6 + rr() * 3.4, rr());
            }
          }
          if (!top) {
            g.globalAlpha = 0.42 * fade * dim; g.fillStyle = z.shade ? '#140b26' : '#0b2f33';
            g.beginPath(); g.moveTo(x, y);
            for (j = 0; j < z._ray.length; j += 2) { d = Math.min(front, z._ray[j + 1]); g.lineTo(x + Math.cos(z._ray[j]) * d, y + Math.sin(z._ray[j]) * d); }
            g.closePath(); g.fill();
            for (j = 0; j < z._fl.length; j += 6) {            // 火舌：一根一根，高矮不停地跳
              if (z._fl[j + 2] > front || (low && (j / 6) % 2)) continue;
              var ph = Math.sin(nowS * z._fl[j + 4] + z._fl[j + 3]), h = 2 + Math.round((ph + 1) * 2), bx = Math.round(z._fl[j]), by = Math.round(z._fl[j + 1]), wide = z._fl[j + 5] > 0.4 ? 2 : 1;
              g.globalAlpha = 0.92 * dim;
              g.fillStyle = P[5]; g.fillRect(bx - 1, by, wide + 2, 1);                                   // 火舌底下一小塊燒黑的地
              g.fillStyle = P[3]; g.fillRect(bx, by - 2, wide, 2);                                       // 根部
              if (h >= 3) { g.fillStyle = P[2]; g.fillRect(bx, by - Math.min(h, 4), wide, Math.min(h, 4) - 2); }
              if (h >= 5) { g.fillStyle = P[1]; g.fillRect(bx + wide - 1, by - h, 1, h - 4); }          // 竄高的那一截：細、亮
              if (h >= 6) { g.fillStyle = P[0]; g.fillRect(bx + wide - 1, by - h, 1, 1); }
            }
            g.globalAlpha = 0.5 * fade * dim; g.fillStyle = P[3];      // 邊界：兩條細細的虛線
            for (d = 6; d < front; d += 3) {
              if (d <= z._ray[1]) g.fillRect(Math.round(x + Math.cos(z._ray[0]) * d), Math.round(y + Math.sin(z._ray[0]) * d), 1, 1);
              if (d <= z._ray[z._ray.length - 1]) g.fillRect(Math.round(x + Math.cos(z._ray[z._ray.length - 2]) * d), Math.round(y + Math.sin(z._ray[z._ray.length - 2]) * d), 1, 1);
            }
          } else if (spreading) {                             // 蔓延中的前緣：一道白亮的火線
            var steps = Math.max(6, Math.round(front * 2 * half / 1.4));
            for (j = 0; j <= steps; j++) {
              a = z.ang - half + 2 * half * j / steps;
              var ri = Math.min(z._ray.length / 2 - 1, Math.round(j / steps * (z._ray.length / 2 - 1)));
              if (front > z._ray[ri * 2 + 1]) continue;
              var wob = Math.sin(j * 0.9 + nowS * 26) * 1.5;
              g.globalAlpha = dim; g.fillStyle = (j + ((nowS * 30) | 0)) & 1 ? '#ffffff' : P[1];
              g.fillRect(Math.round(x + Math.cos(a) * (front + wob)), Math.round(y + Math.sin(a) * (front + wob)), 1, 2);
              g.globalAlpha = 0.7 * dim; g.fillStyle = P[2];
              g.fillRect(Math.round(x + Math.cos(a) * (front - 3 + wob)), Math.round(y + Math.sin(a) * (front - 3 + wob)), 1, 2);
            }
          }
        } else if (z.kind === 2) {
          var on = age >= z.p1, grow = on ? 1 : Math.max(0.15, age / Math.max(0.05, z.p1)), vf = 1, R = z.r * grow, rot = nowS * 3.4;
          if (!top) {
            RS.zone('vortex' + (z.id || x + ',' + y), z.until, nowS, [['pool', { x: x, y: y, r: z.r * 0.7, m: z.shade ? 'arcane' : 'rune', dim: 1.6, al: 0.6, t: 1.1 }], ['runes', { x: x, y: y, r: z.r * 0.9, m: z.shade ? 'arcane' : 'rune', dim: 0.8, t: 1.2 }]]);
            g.globalAlpha = 0.34 * vf * dim; g.fillStyle = '#07141a'; pdisc(g, x, y, R);
            g.globalAlpha = 0.26 * vf * dim; g.fillStyle = z.shade ? '#140b26' : '#0b2f33'; pdisc(g, x, y, R * 0.55);
            g.globalAlpha = 0.75 * vf * dim; sigil(g, x, y, R, -nowS * 1.5, P[2], P[4], z.id || 0, true);
            for (j = 0; j < 3; j++) {                          // 一圈圈往內收：空間被往裡扯
              var cp = (nowS * 1.1 + j / 3) % 1;
              g.globalAlpha = (0.2 + 0.55 * cp) * vf * dim; g.fillStyle = j & 1 ? ARCANE[3] : P[3]; pring(g, x, y, R * (1 - cp));
            }
            for (j = 0; j < 4; j++) {                          // 四條旋臂：越靠近中心越亮、轉得越緊
              for (d = 0; d < 1; d += low ? 0.05 : 0.018) {
                a = rot + j * 1.5708 + d * 4.6; var sr = R * (1 - d);
                g.globalAlpha = (0.35 + 0.6 * d) * vf * dim; g.fillStyle = d > 0.8 ? '#ffffff' : (d > 0.5 ? P[1] : (d > 0.25 ? P[2] : P[4]));
                g.fillRect(Math.round(x + Math.cos(a) * sr), Math.round(y + Math.sin(a) * sr), d > 0.45 ? 2 : 1, d > 0.45 ? 2 : 1);
              }
            }
          } else if (on) {                                     // 中心的亮核，外面一圈扭曲的光
            var pl = Math.floor(nowS * 18) & 1;
            g.globalAlpha = vf * dim; g.fillStyle = P[2]; pdisc(g, x, y, 4 + pl);
            g.fillStyle = pl ? '#ffffff' : P[0]; pdisc(g, x, y, 2);
            g.globalAlpha = 0.8 * vf * dim; g.fillStyle = ARCANE[2]; pring(g, x, y, 7 + pl);
            g.globalAlpha = 0.85 * vf * dim; g.fillStyle = (Math.floor(nowS * 9) & 1) ? P[1] : P[3];
            for (j = 0; j < 40; j++) { if (((j + ((nowS * 14) | 0)) % 4) >= 2) continue; a = j * 0.15708; g.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R), 1, 1); }
          }
        } else if (z.kind === 3) {
          if (top) continue;
          RS.zone('arms' + (z.id || x + ',' + y), z.until, nowS, [['pool', { x: x, y: y, r: z.r * 0.8, m: z.shade ? 'arcane' : 'rune', dim: 1.7, al: 0.6, t: z.shade ? 1.2 : 2.4 }], ['runes', { x: x, y: y, r: z.r * 0.95, m: z.shade ? 'arcane' : 'rune', dim: 0.8, t: z.shade ? 1.2 : 2.6 }]]);      // V0.31
          var ak = Math.min(1, age / Math.max(0.05, z.p1 * 0.7)), af = Math.min(1, left / 0.5), pulse = 0.5 + 0.5 * Math.sin(nowS * 5);
          g.globalAlpha = (0.1 + 0.06 * pulse) * af * dim; g.fillStyle = P[4]; pdisc(g, x, y, z.r * ak);
          g.globalAlpha = (0.6 + 0.3 * pulse) * af * dim; sigil(g, x, y, z.r * ak, nowS * 0.5, P[2], P[4], z.id || 0, low);
          g.globalAlpha = (0.5 + 0.3 * (1 - pulse)) * af * dim; sigil(g, x, y, z.r * ak * 0.42, -nowS * 1.3, P[1], P[3], (z.id || 0) + 4, false);
        } else if (z.kind === 4) {
          var sp = Math.min(1, age / Math.max(0.05, z.p1)), f = z.r * sp, wf = sp < 1 ? 1 : Math.max(0, left / Math.max(0.05, z.until - z.born - z.p1));
          if (!top) { g.globalAlpha = 0.3 * wf * dim; g.fillStyle = '#07050d'; pdisc(g, x, y, f); continue; }
          var nb = low ? 18 : 34, rb = PA.Sprites.rng(((z.x * 13 + z.y * 7) | 0) + (z.id || 0) * 3);
          for (j = 0; j < nb; j++) {                           // 一團一團的黑影，跟著前緣往外衝；每隔幾團有一雙眼睛
            a = j * 6.2832 / nb + Math.sin(nowS * 2.2 + j) * 0.12; d = f - rb() * 16 * sp + Math.sin(nowS * 7 + j * 1.7) * 2;
            if (d < 3) continue;
            var sx = x + Math.cos(a) * d, sy = y + Math.sin(a) * d, br = 2 + ((rb() * 3) | 0);
            g.globalAlpha = 0.82 * wf * dim; g.fillStyle = '#0c0816'; pdisc(g, sx, sy, br);
            g.globalAlpha = 0.5 * wf * dim; g.fillStyle = ARCANE[5]; pdisc(g, sx - Math.cos(a) * 4, sy - Math.sin(a) * 4, br - 1);
            if (j % 3 === 0 && (Math.floor(nowS * 5 + j) % 4)) { g.globalAlpha = wf * dim; g.fillStyle = j % 6 ? ARCANE[1] : SOUL[2]; g.fillRect(Math.round(sx) - 1, Math.round(sy), 1, 1); g.fillRect(Math.round(sx) + 1, Math.round(sy), 1, 1); }
          }
          g.globalAlpha = 0.7 * wf * dim; g.fillStyle = ARCANE[3];
          for (j = 0; j < 60; j++) { if (((j + ((nowS * 10) | 0)) % 3) === 0) continue; a = j * 0.10472; g.fillRect(Math.round(x + Math.cos(a) * f), Math.round(y + Math.sin(a) * f), 1, 1); }
        }
      }
      g.globalAlpha = 1;
    },

    /*
     * 融合之線（V0.8）：把串在一起的人用發光的靈線一個接一個連起來（三個人以上頭尾也接上），線上有亮點來回跑；每個人腳下一個小圈。
     * links: [{until, o, share, ids}]；pos(id) 回傳那個人現在的位置（不在畫面上、已經倒下就回傳 null）。畫在人的腳下那一層。
     */
    drawLinks: function (g, links, pos, nowS) {
      if (!links || !links.length) return;
      var i, j, k, L, pts = [];
      for (i = 0; i < links.length; i++) {
        L = links[i];
        var left = L.until - nowS; if (left <= 0) continue;
        var fade = Math.min(1, left / 0.5), strong = L.share >= 60;
        pts.length = 0;
        for (j = 0; j < L.ids.length; j++) { var p = pos(L.ids[j]); if (p) pts.push(p); }
        for (j = 0; j < pts.length; j++) {
          g.globalAlpha = 0.75 * fade; g.fillStyle = (Math.floor(nowS * 8 + j) & 1) ? SOUL[1] : SOUL[3]; pring(g, pts[j].x, pts[j].y + 3, 8);
          g.globalAlpha = 0.35 * fade; g.fillStyle = '#ffffff'; pring(g, pts[j].x, pts[j].y + 3, 6);
        }
        if (pts.length < 2) continue;
        var segs = pts.length === 2 ? 1 : pts.length;
        for (j = 0; j < segs; j++) {
          var A = pts[j], B = pts[(j + 1) % pts.length], dx = B.x - A.x, dy = B.y - A.y, len = Math.sqrt(dx * dx + dy * dy);
          if (len < 2) continue;
          var ux = dx / len, uy = dy / len, n = Math.ceil(len);
          for (k = 0; k <= n; k++) {
            var s = k / n, sag = Math.sin(s * Math.PI) * Math.sin(nowS * 6 + j * 2 + s * 9) * 1.6, px = A.x + dx * s - uy * sag, py = A.y + dy * s + ux * sag;
            var run = (((k - nowS * 90) % 18) + 18) % 18;
            g.globalAlpha = (run < 4 ? 1 : 0.7) * fade; g.fillStyle = run < 2 ? '#ffffff' : (run < 4 ? SOUL[0] : (strong ? SOUL[1] : SOUL[2]));
            g.fillRect(Math.round(px), Math.round(py), 1, 1);
            if (strong && (k & 1)) { g.globalAlpha = 0.35 * fade; g.fillStyle = ARCANE[2]; g.fillRect(Math.round(px), Math.round(py) + 1, 1, 1); }      // 陰影加強過的線：底下多一道紫
          }
        }
      }
      g.globalAlpha = 1;
    },

    /*
     * 被「古老的窸窣」罩住的人自己的畫面（V0.8）：身邊 sight 像素以外全部暗下來，黑暗裡偶爾有一雙眼睛眨一下。
     * 伺服器本來就不會把看不到的敵人送過來，這裡只是讓畫面一致。k = 0 ~ 1（剛被罩住時淡入、快結束時淡出）。
     */
    drawDim: function (g, cam, x, y, sight, k, nowS) {
      if (!(k > 0)) return;
      if (!dimCv) { dimCv = document.createElement('canvas'); dimG = dimCv.getContext('2d'); }
      if (dimCv.width !== View.w || dimCv.height !== View.h) { dimCv.width = View.w; dimCv.height = View.h; }
      var cx = x - cam.x, cy = y - cam.y, i, r = PA.Sprites.rng(((nowS / 1.4) | 0) * 7919 + 13), ph = (nowS / 1.4) % 1;
      dimG.setTransform(1, 0, 0, 1, 0, 0); dimG.globalCompositeOperation = 'source-over'; dimG.globalAlpha = 1;
      dimG.clearRect(0, 0, dimCv.width, dimCv.height);
      dimG.fillStyle = '#05030b'; dimG.fillRect(0, 0, dimCv.width, dimCv.height);
      for (i = 0; i < 16; i++) {                               // 黑暗裡的眼睛
        var ex = r() * dimCv.width, ey = r() * dimCv.height, on = ph > r() * 0.5 && ph < 0.55 + r() * 0.4;
        if (!on || (ex - cx) * (ex - cx) + (ey - cy) * (ey - cy) < (sight + 14) * (sight + 14)) continue;
        dimG.fillStyle = i % 3 ? ARCANE[2] : SOUL[2];
        dimG.fillRect(Math.round(ex) - 2, Math.round(ey), 1, 1); dimG.fillRect(Math.round(ex) + 1, Math.round(ey), 1, 1);
      }
      dimG.globalCompositeOperation = 'destination-out';
      dimG.globalAlpha = 0.35; pdisc(dimG, cx, cy, sight + 12);
      dimG.globalAlpha = 0.5; pdisc(dimG, cx, cy, sight + 5);
      dimG.globalAlpha = 1; pdisc(dimG, cx, cy, sight - 3);
      dimG.globalCompositeOperation = 'source-over';
      g.globalAlpha = 0.93 * Math.min(1, k);
      g.drawImage(dimCv, Math.round(cam.x), Math.round(cam.y));
      g.globalAlpha = 0.8 * Math.min(1, k); g.fillStyle = ARCANE[4];      // 看得到的範圍邊上一圈紫色的虛線
      for (i = 0; i < 72; i++) { if (((i + ((nowS * 6) | 0)) % 3) === 0) continue; g.fillRect(Math.round(x + Math.cos(i * 0.0873) * (sight + 1)), Math.round(y + Math.sin(i * 0.0873) * (sight + 1)), 1, 1); }
      g.globalAlpha = 1;
    },

    // 高解析度覆蓋層：傷害數字。toScreen(wx, wy) 回傳螢幕像素
    drawOverlay: function (og, toScreen, scale) {
      for (var i = 0; i < numbers.length; i++) {
        var n = numbers[i], p = toScreen(n.x, n.y), k = n.age / n.dur;
        var pop = k < 0.12 ? 1 + (0.12 - k) * 5 : 1;
        var px = Math.max(10, Math.round(scale * 5.2 * n.s * pop));
        og.font = '900 ' + px + 'px "Courier New", "Noto Sans TC", monospace';
        og.textAlign = 'center'; og.textBaseline = 'middle';
        og.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        og.lineWidth = Math.max(2, px / 5); og.strokeStyle = n.o || '#14121c'; og.strokeText(n.text, p.x, p.y);
        og.fillStyle = n.c; og.fillText(n.text, p.x, p.y);
      }
      og.globalAlpha = 1;
    },

    counts: function () {
      return {
        particles: pN, decals: dN, bullets: bN, numbers: numbers.length, ghosts: ghosts.length, rings: rings.length,
        particleCap: PART_MAX[q()], decalCap: DECAL_MAX[q()], pooled: parts.length
      };
    }
  };
})();
