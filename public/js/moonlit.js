/*
 * PIXEL ARENA - 角色「月面騎士」的畫面（V0.66）：姿勢、月長石的亮度、精神穩定場、劍痕、強光、躍進連擊、長槍、倒下
 *
 * 伺服器的事件、快照格式寫在 server/lunar.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/lunar.js（PA.Lunar；沒有那個檔也不會出錯，只是沒有專屬姿勢）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Moonlit（找「V0.66」）：
 *   render.js   tallPose → pose()；liftOf → lift()；drawPlayer → under() / over()；畫屍體 → corpse()；render() → drawTop() / drawScreen()
 *   game.js     cs 事件 → onSkill()；K 開頭的事件 → onEvent()；命中 → onHit() / onBlock()；揮擊的弧 → swing()；updateVis() → ambient()；
 *               frameBody() → update()；HUD → hudOf()；resetWorld → reset()；updateCamera → camera()
 *
 * 畫法：所有會動的東西都是逐格換圖（每一格各畫一張、或每一格重新算哪些像素亮），不是把同一張圖平移、縮放、淡掉。
 *   小圖第一次用到才畫、存起來（img()）；強光的扇形每放一次現算四格（要照牆的位置裁掉）。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Lunar, RS = PA.Residue, FL = PA.CFG.FL;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [], KINDS = { decon: 1, escalate: 1, transfix: 1 };
  // 顏色：M 月光（暗 → 亮）、ST 鋼（暗 → 亮）、MK 混濁的灰
  var M = ['#2a3550', '#5f7aa8', '#9cc0ff', '#cfe3ff', '#ffffff'], ST = ['#20232c', '#3b3f4a', '#6b7385', '#9aa3b5', '#dfe6ee'], MK = ['#4d4f58', '#6a6c74', '#8d8f96', '#aeb0b6'], WARN = '#ff8a94';
  var FC = [M[4], M[3], M[2], M[1]];                       // 一個特效的四格各用哪一階（亮 → 暗）
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], lances = [], said = {}, MAX = 240, humT = -9, flashes = 0;
  // 連擊六下：命中停頓幾秒、震動多大、打擊的亮光幾級（越後面越重，最後一下最重）
  var HIT_STOP = [0.035, 0.035, 0.05, 0.055, 0.065, 0.14], HIT_SHAKE = [1.2, 1.4, 2.2, 2.8, 3.2, 6.5], HIT_LV = [0, 0, 1, 1, 2, 3], HIT_HOLD = 0.1;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isKnight(c) { return !!c && !!c.look && c.look.head === 'lunar'; }
  function img(key, w, h, draw) { var s = store[key], c; if (s) return s; c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); made++; return (store[key] = c); }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function rows(g, list, pal) { var x, y, c; for (y = 0; y < list.length; y++) for (x = 0; x < list[y].length; x++) { c = list[y][x]; if (c !== '.') { g.fillStyle = pal[c]; g.fillRect(x, y, 1, 1); } } }
  function px(g, x, y, s) { g.fillRect(Math.round(x), Math.round(y), s || 1, s || 1); }
  function entIn(ents, id) { for (var i = 0; ents && i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }

  // ---------------------------------------------------------------- 光澤：Net.mst = [[月面騎士, 光澤, 混濁還剩幾秒], …]
  function mstOf(id) { var l = Net().mst || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  // 月長石現在亮不亮（沒有資料的當作亮著：穿著他的皮的皮行者看起來也是亮的，不會露餡）
  function lit(id) { var m = mstOf(id); return !m || !(m[2] > 0); }
  // 亮度分五級：0 混濁、1 快沒了 … 4 滿的
  function levelOf(id, cdef) { var m = mstOf(id), mx = cdef && cdef.luster ? cdef.luster.max : 100; if (!m) return 4; if (m[2] > 0) return 0; return m[1] >= mx * 0.75 ? 4 : (m[1] >= mx * 0.5 ? 3 : (m[1] >= mx * 0.25 ? 2 : 1)); }
  function foe(e) {
    var N = Net(), r = N.roster ? N.roster[e.id] : null, m = N.roster ? N.roster[N.myId] : null;
    if (!r || e.me) return false;
    if (N.mode && N.mode.teams) return !(m && r.team !== undefined && r.team === m.team);
    return !((N.mode && N.mode.coop && !r.npc) || (r.mo > 0 && r.mo === N.myId) || (r.lord > 0 && (r.lord === N.myId || (m && r.lord === m.lord))) || (m && m.lord > 0 && m.lord === e.id));
  }

  // ---------------------------------------------------------------- 小圖
  // 月光的小星芒：五格（一個點 → 小十字 → 大十字 → 斜的 → 四個角），照壽命一格一格播
  var SPARK = [['.....', '.....', '..W..', '.....', '.....'], ['.....', '..a..', '.aWa.', '..a..', '.....'], ['..a..', '..A..', 'aAWAa', '..A..', '..a..'], ['a...a', '.A.A.', '..W..', '.A.A.', 'a...a'], ['.....', '.a.a.', '.....', '.a.a.', '.....']];
  function sparkImg(f) { f = Math.max(0, Math.min(4, f | 0)); return img('sp' + f, 5, 5, function (g) { rows(g, SPARK[f], { a: M[2], A: M[3], W: M[4] }); }); }
  // 混濁時掉下來的碎光：灰白的小片，三格翻面
  var CHIP = [['.oo.', 'oaAo', '.oo.', '....'], ['.o..', 'oAo.', 'oao.', '.o..'], ['....', '.oo.', 'oAao', '.oo.']];
  function chipImg(f) { f = ((f % 3) + 3) % 3; return img('ch' + f, 4, 4, function (g) { rows(g, CHIP[f], { o: MK[0], a: MK[2], A: MK[3] }); }); }
  /*
   * 月長石的光：lv 0 混濁（灰白、不發光，裡面一小團雲慢慢換位置）、1 只剩一點暗光、2 ~ 4 越來越亮，外面一圈一格一格閃的光暈；
   * f 0 ~ 2 = 光暈的三格，3 ~ 5 = 滿的時候偶爾閃一下的星芒。small = 盾面那一顆（小一號）。圖 11×11，正中間那一格對著月長石。
   */
  function gemImg(lv, f, small) {
    return img('g' + lv + ',' + f + (small ? 's' : ''), 11, 11, function (g) {
      var R = (small ? [0, 0, 1.7, 2.5, 3.3] : [0, 0, 2.3, 3.3, 4.5])[lv], x, y, d, k;
      if (lv >= 2) for (y = 0; y < 11; y++) for (x = 0; x < 11; x++) {
        d = Math.hypot(x - 5, y - 5); if (d <= 1.1 || d > R + 0.3) continue;
        if (hash(x * 13 + y, (f % 3) * 7 + lv) < (lv === 4 ? 0.6 : 0.42) * (1 - d / (R + 1.4)) + (d < 2.1 ? 0.28 : 0)) { g.fillStyle = d < 2.1 ? M[3] : (lv >= 3 ? M[2] : M[1]); g.fillRect(x, y, 1, 1); }
      }
      if (lv === 0) { g.fillStyle = MK[2]; g.fillRect(5, 5, 1, 1); g.fillStyle = MK[1]; k = f % 3; g.fillRect(5 + [1, 0, -1][k], 5 + [0, 1, 0][k], 1, 1); g.fillStyle = MK[3]; if (k === 1) g.fillRect(4, 5, 1, 1); return; }
      if (lv >= 3) { g.fillStyle = M[3]; g.fillRect(4, 5, 3, 1); g.fillRect(5, 4, 1, 3); }
      g.fillStyle = lv === 1 ? '#a4aebf' : (lv === 2 ? M[3] : M[4]); g.fillRect(5, 5, 1, 1);
      if (f >= 3) { k = [2, 4, 3][f - 3]; g.fillStyle = M[4]; g.fillRect(5 - k, 5, k * 2 + 1, 1); g.fillRect(5, 5 - k, 1, k * 2 + 1); if (f === 4) { g.fillStyle = M[3]; g.fillRect(3, 3, 1, 1); g.fillRect(7, 3, 1, 1); g.fillRect(3, 7, 1, 1); g.fillRect(7, 7, 1, 1); } }
    });
  }
  // 舉起月長石的那一下：三格的大星芒（最亮 → 十字 → 收掉）
  function flareImg(f) {
    return img('fl' + f, 15, 15, function (g) {
      var k = [7, 5, 2][f], i; g.fillStyle = M[4]; g.fillRect(7 - k, 7, k * 2 + 1, 1); g.fillRect(7, 7 - k, 1, k * 2 + 1);
      if (f === 0) { g.fillRect(6, 6, 3, 3); g.fillStyle = M[3]; for (i = 2; i <= 5; i++) { g.fillRect(7 - i, 7 - i, 1, 1); g.fillRect(7 + i, 7 - i, 1, 1); g.fillRect(7 - i, 7 + i, 1, 1); g.fillRect(7 + i, 7 + i, 1, 1); } }
      else if (f === 1) { g.fillStyle = M[3]; g.fillRect(6, 6, 1, 1); g.fillRect(8, 6, 1, 1); g.fillRect(6, 8, 1, 1); g.fillRect(8, 8, 1, 1); }
    });
  }
  // 槍尖的月光：三格（別人只看得到這個和舉槍的姿勢，看不到瞄準線）
  function tipImg(f) { return img('tp' + f, 7, 7, function (g) { rows(g, [['...a...', '...A...', '..AWA..', 'aAWWWAa', '..AWA..', '...A...', '...a...'], ['.......', '.a.A.a.', '..AWA..', '.AWWWA.', '..AWA..', '.a.A.a.', '.......'], ['.......', '...a...', '..aWa..', '.aWWWa.', '..aWa..', '...a...', '.......']][f % 3], { a: M[2], A: M[3], W: M[4] }); }); }

  // ---------------------------------------------------------------- 一次性的東西
  // 飄的小東西。o = { k 樣子（-1 一個點、0 星芒、1 混濁的碎片、2 一道越來越短的線）, c 顏色, s 點多大, g 往下掉, a / len 線的方向和長度, wait 晚一點才出現 }
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, k: 0, c: M[3], s: 1, g: 0, f0: (Math.random() * 3) | 0, drag: 2.2, a: 0, len: 0 }, i; for (i in o) b[i] = o[i]; if (b.wait) b.t = -b.wait; bits.push(b); }
  function sparks(x, y, n, speed, dur, o, dir, spread) { if (low()) n = Math.ceil(n * 0.55); for (var i = 0; i < n; i++) { var a = dir === undefined ? i / n * TAU + rnd(-0.3, 0.3) : dir + rnd(-spread, spread), s = speed * rnd(0.4, 1); bit(x + Math.cos(a) * 2, y + Math.sin(a) * 2, Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.7, 1.15), o); } }
  function shot(k, x, y, dur, o) { if (shots.length > 60) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur, who: 0, a: 0, i: 0, r: 0, seed: (Math.random() * 999) | 0 }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  function say(x, y, text, col, size) { if (FX() && FX().number && seen(x, y, 30)) FX().number(x, y, text, col, size || 0.8); }

  // ---------------------------------------------------------------- 畫點、弧、線的小工具（都不用透明度做動畫）
  function dots(g, x, y, r, n, col, every, ph, sz) { var i, a; g.fillStyle = col; for (i = 0; i < n; i++) { if (every && (i + (ph || 0)) % every) continue; a = i / n * TAU; px(g, x + Math.cos(a) * r, y + Math.sin(a) * r, sz); } }
  function arcDots(g, x, y, r, a0, a1, col, sz, every, ph) { var n = Math.max(2, Math.round(Math.abs(a1 - a0) * r / 1.6)), i, a; g.fillStyle = col; for (i = 0; i <= n; i++) { if (every && (i + (ph || 0)) % every) continue; a = a0 + (a1 - a0) * i / n; px(g, x + Math.cos(a) * r, y + Math.sin(a) * r, sz); } }
  function ray(g, x, y, a, r0, r1, col, sz, every) { var d, c = Math.cos(a), s = Math.sin(a); g.fillStyle = col; for (d = r0; d <= r1; d++) { if (every && (d % every)) continue; px(g, x + c * d, y + s * d, sz); } }
  // 一道刀光：四格——細的一整條、中間粗兩頭尖、斷成一截一截、剩幾個點
  function streak(g, cx, cy, ang, L, f, seed, col) {
    var c = Math.cos(ang), s = Math.sin(ang), d, w, h = L / 2;
    for (d = -h; d <= h; d++) {
      if (f === 2 && ((Math.floor(d + h) >> 1) % 3 === 0)) continue; if (f === 3 && hash(Math.floor(d + h), seed) > 0.22) continue;
      w = f === 1 ? (Math.abs(d) < h * 0.45 ? 3 : 2) : (f === 0 && Math.abs(d) < h * 0.3 ? 2 : 1);
      g.fillStyle = col || (f === 1 && Math.abs(d) >= h * 0.45 ? M[3] : FC[f]); g.fillRect(Math.round(cx + c * d) - (w >> 1), Math.round(cy + s * d) - (w >> 1), w, w);
    }
  }

  /*
   * 強光：前方 arc 度、range 內的扇形，四格（整片亮、開始有洞、只剩一道一道的光、邊緣的碎光）。牆擋得住：先朝 33 個方向各量到牆有多遠，扇形照這個裁。
   * 每放一次現算（一個像素只算一次，四格一起填），回傳四張畫布和左上角的位置。
   */
  var RGB = [[95, 122, 168], [156, 192, 255], [207, 227, 255], [255, 255, 255]];
  function makeFlash(x, y, a, range, arcDeg) {
    var half = arcDeg * Math.PI / 360, MAP = PA.MAP, NR = 33, far = [], i, d, ra, r, x0 = 0, y0 = 0, x1 = 0, y1 = 0, X, Y;
    for (i = 0; i < NR; i++) { ra = a - half + 2 * half * i / (NR - 1); r = range; if (MAP && MAP.circleBlocked) for (d = 8; d <= range; d += 4) if (MAP.circleBlocked(x + Math.cos(ra) * d, y + Math.sin(ra) * d, 1)) { r = d; break; } far.push(r); }
    for (i = 0; i <= 16; i++) { ra = a - half + 2 * half * i / 16; X = Math.cos(ra) * range; Y = Math.sin(ra) * range; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
    x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1; var w = Math.ceil(x1) - x0 + 2, h = Math.ceil(y1) - y0 + 2, cv = [], cx = [], im = [], f;
    for (f = 0; f < 4; f++) { cv[f] = document.createElement('canvas'); cv[f].width = w; cv[f].height = h; cx[f] = cv[f].getContext('2d'); im[f] = cx[f].createImageData(w, h); }
    function put(ff, o, col) { var D = im[ff].data, c = RGB[col]; D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255; }
    for (Y = 0; Y < h; Y++) for (X = 0; X < w; X++) {
      var dx = X + x0, dy = Y + y0, rr = Math.sqrt(dx * dx + dy * dy); if (rr < 5 || rr > range) continue;
      var da = Math.atan2(dy, dx) - a; da -= TAU * Math.round(da / TAU); if (Math.abs(da) > half) continue;
      var ri = Math.round((da / half + 1) / 2 * (NR - 1)), mr = far[ri]; if (rr > mr) continue;
      var k = rr / mr, ed = Math.abs(da) / half, n = hash(dx + 400, dy + 400), n2 = hash(dy + 70, dx + 900), o = (Y * w + X) * 4;
      if (k < 0.4 || ((dx + dy) & 1) === 0) put(0, o, k > 0.93 || ed > 0.93 ? 2 : 3);            // 第一格：中間整片白，外面是一格隔一格的白（看得到底下的人）
      if (n < 0.78 - k * 0.3) put(1, o, n2 < 0.5 ? 3 : 2);                                        // 第二格：開始有洞
      if ((hash(ri, 5) < 0.55 && n < 0.5) || n < 0.08) put(2, o, n2 < 0.4 ? 2 : 1);               // 第三格：只剩一道一道的光
      if ((k > 0.78 && n < 0.28) || n < 0.03) put(3, o, n2 < 0.5 ? 1 : 0);                        // 第四格：邊緣碎成光粒
    }
    for (f = 0; f < 4; f++) cx[f].putImageData(im[f], 0, 0);
    flashes++; return { imgs: cv, x: Math.round(x) + x0, y: Math.round(y) + y0, far: far };
  }

  // ---------------------------------------------------------------- 角色圖的姿勢（照 public/js/lunar.js 的 pick()）
  var PS = {};
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1; var s = PS, w = WP[v.swingW], mm = e.me ? Net().me : null, ck; if (v.moving) v.lkMv = now;
    s.t = now + (v.idle || 0); s.moving = v.lkMv !== undefined && now - v.lkMv >= 0 && now - v.lkMv < 0.09; s.fall = undefined;
    s.guard = !!(fl & FL.BLOCK) && !!WP[e.w] && !!WP[e.w].luster;
    s.slash = w && w.luster && now - v.swingT >= 0 ? now - v.swingT : undefined; s.slashLen = w ? w.windup + w.active + 0.2 : 0.46;
    s.raise = v.lkRaise !== undefined && now - v.lkRaise >= 0 ? now - v.lkRaise : undefined;
    s.throwT = v.lkThrow !== undefined && now - v.lkThrow >= 0 && now - v.lkThrow < 0.4 ? now - v.lkThrow : undefined;
    if (e.act === ACT.LANCE) { if (v.lkAim === undefined) v.lkAim = now; s.aim = mm && mm.lnc ? mm.lnc[0] : Math.max(0, now - v.lkAim); } else { s.aim = undefined; if (v.lkAim !== undefined && now - v.lkAim > 0.25) v.lkAim = undefined; }
    if (e.act === ACT.MLEAP) s.leap = v.lkLeap ? clamp01((now - v.lkLeap.t) / v.lkLeap.dur) : 0.5; else s.leap = undefined;
    if (e.act === ACT.ESCALATE) {                          // 每打一下（cs 階段 7）換成「打到底」的那一格，停一下再換成下一下「出手前」的那一格
      var hi = v.lkHitI === undefined ? (mm && mm.lcb ? mm.lcb[1] - 1 : -1) : v.lkHitI, ht = now - (v.lkHitT === undefined ? -9 : v.lkHitT);
      ck = cdef ? C.skillOfKind(cdef, 'escalate') : null; var nH = ck && ck.hits ? ck.hits.length : 6;
      if (hi >= 0 && (ht < HIT_HOLD || hi >= nH - 1)) { s.hitI = hi; s.hitP = 1; } else { s.hitI = Math.min(nH - 1, hi + 1); s.hitP = 0; }
    } else s.hitI = undefined;
    return MD.pick(s, s.t);
  }
  function lift() { return MD ? MD.LIFT : 8; }
  function marked(e, ch) { return !!(ch && ch.lunar); }
  // 現在這一格的月長石、劍尖、槍尖在格子裡的哪裡
  function infoOf(ch, dir, p) { var I = ch && ch.info && ch.info[dir] ? ch.info[dir][p] : null; return I || null; }

  // 人的底下：精神穩定場——半徑 radius 的一圈很淡的月光（五亮三暗的虛線，一格一格往前轉），圈裡幾顆明滅的光點；混濁時熄滅
  function under(g, e, v, now, x, y, ch, p, dir) {
    var cdef = C.at(e.ch), F = cdef.calmfield, R, n, st, i, k, a, r;
    if (!F || !lit(e.id) || e.act === ACT.MLEAP) return;
    R = F.radius; n = low() ? 64 : 112; st = Math.floor(now * 3); g.globalAlpha = 0.5;
    for (i = 0; i < n; i++) { k = (i + st) % 8; if (k > 4) continue; a = i / n * TAU; g.fillStyle = k > 0 && k < 4 ? M[2] : M[1]; px(g, x + Math.cos(a) * R, y + Math.sin(a) * R, k > 0 && k < 4 ? 2 : 1); }
    for (i = 0; i < 5; i++) { k = Math.floor(now * 1.5 + i * 0.37); if ((k + i) % 3) continue; a = hash(i + e.id * 7, k) * TAU; r = (0.25 + hash(i + 31, k) * 0.7) * R; g.fillStyle = (Math.floor(now * 6) + i) & 1 ? M[2] : M[1]; px(g, x + Math.cos(a) * r, y + Math.sin(a) * r, 1); }
    g.globalAlpha = 1;
  }
  /*
   * 蓋在人身上的：胸口和盾面的月長石（照光澤分五級）、舉盾時盾前的一道弧（亮著 = 吸收得了法術）、舉起月長石的星芒、槍尖的月光；
   * 快樂玫瑰的玩家把準心指到他身上：頭上的「月長石」（不能當目標）
   */
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var cdef = C.at(e.ch), I = infoOf(ch, dir, p), lv = levelOf(e.id, cdef), on = lv > 0, f, ph, gx, gy, w = WP[e.w], N = Net(), rt;
    if (I) {
      ph = (now + e.id * 0.37) % 2.6; f = lv === 4 && ph < 0.3 ? 3 + Math.floor(ph / 0.1) : Math.floor(now * (on ? 6 : 1.5) + e.id) % 3;
      if (I.shield) mid(g, gemImg(lv, f, true), x - ch.ax + I.shield[0], y - ch.ay + I.shield[1]);
      if (I.gem) { gx = x - ch.ax + I.gem[0]; gy = y - ch.ay + I.gem[1]; mid(g, gemImg(lv, f, false), gx, gy); rt = v.lkRaise !== undefined ? now - v.lkRaise : 9; if (rt >= 0 && rt < 0.27) mid(g, flareImg(Math.floor(rt / 0.09)), gx, gy); }
      if (I.lance && e.act === ACT.LANCE) mid(g, tipImg(Math.floor(now * 9)), x - ch.ax + I.lance[0], y - ch.ay + I.lance[1]);
    }
    // 銀白的肩甲（V0.66.2）：兩邊輪流閃一下星芒（和選角動畫一樣），五格；混濁的時候不閃
    if (I && on && I.paulR && !low()) { f = (now * 0.62 + e.id * 0.29) % 2; gx = f < 1 ? I.paulR : I.paulL; f = (f % 1) * 7; if (gx && f < 1.8) mid(g, sparkImg(Math.floor(f / 0.36)), x - ch.ax + gx[0], y - ch.ay + gx[1]); }
    if ((e.fl & FL.BLOCK) && w && w.luster && w.braceArc > 0) { f = Math.floor(now * 8); arcDots(g, x, y, 16, e.aim - w.braceArc * Math.PI / 360, e.aim + w.braceArc * Math.PI / 360, on ? M[2] : ST[2], 1, 2, f); if (on) arcDots(g, x, y, 17, e.aim - 0.5, e.aim + 0.5, M[3], 1, 3, f); }
    // 快樂玫瑰的準心指著他（40 px 內）：月長石還亮著就不能選
    if (!e.me && on && N.char && PA.Game && PA.Game.aimPoint && C.skillOfKind(N.char, 'pop') && cdef.moonstone && foe(e)) {
      var ap = PA.Game.aimPoint();
      if (ap && Math.hypot(ap.x - e.x, ap.y - e.y) < 40) { dots(g, x, y - (liftH || 8) - 6, 6, 12, M[3], 2, Math.floor(now * 8)); if (now - (said['pop' + e.id] || -9) > 0.7) { said['pop' + e.id] = now; say(e.x, e.y - (liftH || 8) - 8, cdef.moonstone.name, cdef.moonstone.color, 0.8); } }
    }
  }

  // ---------------------------------------------------------------- 蓋在所有人上面的一次性特效
  var DRAW = {
    // 強光的扇形（四格）
    flash: function (g, s, f) { if (s.fr) g.drawImage(s.fr.imgs[f], s.fr.x, s.fr.y); },
    // 被強光照到：頭上爆一下（小十字 → 八道光 → 一圈點 → 四個點）
    dazz: function (g, s, f) {
      var i; if (f === 0) { g.fillStyle = M[4]; g.fillRect(s.x - 1, s.y - 1, 3, 3); g.fillRect(s.x - 4, s.y, 9, 1); g.fillRect(s.x, s.y - 4, 1, 9); }
      else if (f === 1) for (i = 0; i < 8; i++) ray(g, s.x, s.y, i * TAU / 8 + 0.2, 2, i & 1 ? 6 : 9, i & 1 ? M[3] : M[4], 1);
      else if (f === 2) dots(g, s.x, s.y, 9, 16, M[3], 2, s.seed, 1); else dots(g, s.x, s.y, 11, 8, M[2], 2, s.seed, 1);
    },
    // 施法被打斷：一個圓環被一道斜線劈開，兩半錯開、散掉
    cut: function (g, s, f) {
      var i, a, off = [0, 1, 3, 5][f], sx, sy; g.fillStyle = f < 2 ? WARN : '#b8606a';
      for (i = 0; i < 20; i++) { if (f === 3 && i % 3) continue; a = i / 20 * TAU; sx = Math.cos(a) * 6; sy = Math.sin(a) * 6; if (Math.abs(sx + sy) < 1.5) continue; px(g, s.x + sx + (sx + sy > 0 ? off : -off), s.y + sy + (sx + sy > 0 ? -off : off) * 0.5, 1); }
      if (f < 2) { g.fillStyle = M[4]; for (i = -7; i <= 7; i++) px(g, s.x + i, s.y - i, f === 0 ? 2 : 1); }
    },
    // 盾吸收法術：盾前一圈一圈往外的月白波紋
    ripple: function (g, s, f) { var r = 13 + f * 4, hw = 1.1 - f * 0.12; arcDots(g, s.x, s.y, r, s.a - hw, s.a + hw, FC[f], f === 0 ? 2 : 1, f < 2 ? 0 : 2, s.seed); if (f < 3) arcDots(g, s.x, s.y, r - 4, s.a - hw * 0.7, s.a + hw * 0.7, FC[f + 1], 1, 2, s.seed + f); },
    // 月長石擋下了：頭上一圈小光環（字另外用浮動文字）
    ward: function (g, s, f) { dots(g, s.x, s.y, 5 + f, 12, FC[Math.min(3, f)], f < 2 ? 0 : 2, s.seed + f, 1); if (f < 2) { g.fillStyle = M[4]; g.fillRect(s.x, s.y - 2 + f, 1, 1); } },
    // 落地鎖定：目標腳下四個角往內收的框
    lock: function (g, s, f) { var h = [15, 12, 10, 10][f], c = f === 3 ? M[2] : M[3], i, sx, sy; g.fillStyle = c; for (i = 0; i < 4; i++) { sx = i & 1 ? 1 : -1; sy = i & 2 ? 1 : -1; g.fillRect(s.x + sx * h - (sx > 0 ? 3 : 0), s.y + sy * h, 4, 1); g.fillRect(s.x + sx * h, s.y + sy * h - (sy > 0 ? 3 : 0), 1, 4); } if (f < 2) { g.fillStyle = M[4]; g.fillRect(s.x, s.y, 1, 1); } },
    // 落地：一圈往外的衝擊（越外面越稀）
    land: function (g, s, f) { dots(g, s.x, s.y + 3, 7 + f * 5, 14 + f * 6, f < 2 ? ST[4] : ST[3], f < 2 ? 0 : 2, s.seed, f === 0 ? 2 : 1); if (f < 2) dots(g, s.x, s.y + 3, 4 + f * 4, 10, M[3], 2, s.seed + 1, 1); },
    // 混濁：地上那一圈月光斷掉、熄滅
    douse: function (g, s, f) { dots(g, s.x, s.y, s.r, 72, f < 2 ? MK[2] : MK[1], 2 + f, s.seed, 1); },
    // 重新亮起：一圈月光從身上往外推到原來的位置
    relight: function (g, s, f) { dots(g, s.x, s.y, s.r * [0.3, 0.6, 0.85, 1][f], 24 + f * 16, FC[Math.min(3, f + 1)], 2, s.seed + f, f === 0 ? 2 : 1); },
    // 連擊的六下：斬、反方向斬、肘擊（短的星形衝擊）、膝撞（往上頂的兩道震波）、反手一刀（更長更粗）、迴旋踢（一大道弧加踹飛的風）
    hit: function (g, s, f) {
      var i = s.i, a = s.a, k, c = Math.cos(a), sn = Math.sin(a);
      if (i === 0) streak(g, s.x, s.y, a + 1.05, 28, f, s.seed);
      else if (i === 1) streak(g, s.x, s.y, a - 1.05, 28, f, s.seed);
      else if (i === 2) { for (k = 0; k < 5; k++) ray(g, s.x, s.y, a + (k - 2) * 0.55, 2 + f * 2, 6 + f * 3, f < 2 ? M[4] : ST[3], f === 0 ? 2 : 1, f === 3 ? 2 : 0); if (f < 2) dots(g, s.x, s.y, 3 + f * 2, 8, ST[4], 0, 0, 1); }
      else if (i === 3) { arcDots(g, s.x - c * 4, s.y - sn * 4, 7 + f * 4, a - 0.9, a + 0.9, FC[f], f < 2 ? 2 : 1, f === 3 ? 2 : 0, s.seed); arcDots(g, s.x - c * 4, s.y - sn * 4, 12 + f * 5, a - 0.6, a + 0.6, f < 2 ? ST[4] : ST[3], 1, f < 1 ? 0 : 2, s.seed); }
      else if (i === 4) { streak(g, s.x, s.y, a + 2.25, 38, f, s.seed); if (f === 1) streak(g, s.x + c * 2, s.y + sn * 2, a + 2.25, 22, 0, s.seed, M[4]); }
      else {
        var sw = [0.35, 0.7, 1, 1][f] * 3.6, a0 = a - 1.8;
        arcDots(g, s.ox, s.oy, s.r, a0, a0 + sw, FC[f], f === 1 ? 3 : (f === 0 ? 2 : 1), f === 3 ? 3 : 0, s.seed); if (f < 3) arcDots(g, s.ox, s.oy, s.r - 3, a0 + sw * 0.25, a0 + sw, FC[Math.min(3, f + 1)], 1, f === 2 ? 2 : 0, s.seed);
        for (k = -2; k <= 2; k++) ray(g, s.x - sn * k * 4, s.y + c * k * 4, a, 4 + f * 6, 12 + f * 9 - Math.abs(k) * 3, f < 2 ? M[4] : M[2], 1, f >= 2 ? 2 : 0);      // 踹出去的風
      }
    },
    // 長槍穿過牆：牆面炸開一圈月白的裂光（亮點 → 一圈加裂痕 → 更大的虛線圈 → 散掉的點）
    wall: function (g, s, f) {
      var k, a; if (f === 0) { g.fillStyle = M[4]; g.fillRect(s.x - 2, s.y - 1, 5, 3); g.fillRect(s.x - 1, s.y - 2, 3, 5); }
      else { dots(g, s.x, s.y, 2 + f * 4, 10 + f * 6, FC[f], f === 1 ? 0 : 2, s.seed, f === 1 ? 2 : 1); for (k = 0; k < 6; k++) { a = hash(k, s.seed) * TAU; ray(g, s.x, s.y, a, f * 3, 5 + f * 4 + hash(k + 9, s.seed) * 4, FC[f], 1, f === 3 ? 2 : 0); } }
    },
    // 貫穿一個人：沿著槍的方向一道粗光、垂直的一道短光、一圈
    pierce: function (g, s, f) { streak(g, s.x, s.y, s.a, 46, f, s.seed); streak(g, s.x, s.y, s.a + Math.PI / 2, 16, Math.min(3, f + 1), s.seed + 3); if (f > 0) dots(g, s.x, s.y, 4 + f * 5, 12 + f * 4, FC[f], f === 1 ? 0 : 2, s.seed, 1); }
  };

  // 飛行中的長槍：槍身、槍尖的光，後面拖一道筆直的月白光痕（離槍越遠的那一段越舊：粗白 → 細 → 斷成點 → 沒了）
  function drawLance(g, L, now) {
    var ux = Math.cos(L.a), uy = Math.sin(L.a), d, age, x, y, c, w, d0 = Math.max(0, L.d - 660), f = Math.floor(now * 30);
    for (d = d0 - (d0 % 3); d < L.d - 4; d += 3) {
      age = (L.d - d) / L.speed + L.over; if (age > 0.42) continue;
      x = L.x + ux * d; y = L.y + uy * d; if (!seen(x, y, 4)) continue;
      if (age < 0.07) { c = M[4]; w = 3; } else if (age < 0.15) { c = M[3]; w = 2; } else if (age < 0.27) { c = M[2]; w = ((d / 3) & 1) ? 2 : 1; } else { if (hash(d, 7) > 0.5 - (age - 0.27) * 2) continue; c = M[1]; w = 1; }
      g.fillStyle = c; g.fillRect(Math.round(x) - (w >> 1), Math.round(y) - (w >> 1), w, w);
    }
    if (L.done) return;
    x = L.x + ux * L.d; y = L.y + uy * L.d; if (!seen(x, y, 40)) return;
    g.fillStyle = ST[0]; for (d = 4; d <= 26; d += 2) g.fillRect(Math.round(x - ux * d) - 1, Math.round(y - uy * d) - 1, 3, 3);
    for (d = 26; d >= 0; d--) { g.fillStyle = d < 6 ? M[4] : (d < 9 ? M[3] : (d % 6 === 0 ? ST[4] : ST[3])); px(g, x - ux * d, y - uy * d, d < 3 ? 2 : 1); }
    mid(g, tipImg(f), x + ux * 2, y + uy * 2);
  }
  /*
   * 自己的瞄準線（只有自己看得到）：從自己往準心方向一直到射程盡頭，穿過牆；細的月白虛線慢慢往前流，槍展開完之前是一排稀疏的暗點。
   * 線穿進牆的地方標一個小菱形，盡頭一個大一點的菱形。
   */
  function aimLine(g, me, now) {
    var k = Net().char ? C.skillOfKind(Net().char, 'transfix') : null; if (!k) return;
    var ln = Net().me && Net().me.lnc, ready = !ln || ln[0] >= ln[1], ux = Math.cos(me.aim), uy = Math.sin(me.aim), MAP = PA.MAP, ph = Math.floor(now * 10), d, x, y, inside = false, b, n = 0;
    for (d = 24; d < k.range; d += 3) {
      x = me.x + ux * d; y = me.y + uy * d; n++;
      if (MAP && MAP.circleBlocked && (n & 1)) { b = !!MAP.circleBlocked(x, y, 0.5); if (b && !inside && seen(x, y, 6)) { g.fillStyle = M[4]; g.fillRect(Math.round(x) - 2, Math.round(y), 5, 1); g.fillRect(Math.round(x), Math.round(y) - 2, 1, 5); g.fillStyle = M[2]; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); } inside = b; }
      if (!seen(x, y, 4)) continue;
      if (ready) { if (((n - ph) % 5 + 5) % 5 >= 3) continue; g.fillStyle = inside ? M[2] : M[3]; g.fillRect(Math.round(x), Math.round(y), 2, 2); }
      else { if (n % 3) continue; g.fillStyle = M[1]; g.fillRect(Math.round(x), Math.round(y), 1, 1); }
    }
    x = Math.round(me.x + ux * k.range); y = Math.round(me.y + uy * k.range);
    if (seen(x, y, 8)) { g.fillStyle = ready ? M[4] : M[1]; for (d = -3; d <= 3; d++) { g.fillRect(x + d, y - (3 - Math.abs(d)), 1, 1); g.fillRect(x + d, y + (3 - Math.abs(d)), 1, 1); } }
  }
  function drawTop(g, cam, now, ents) {
    var i, s, m, f, e; g.globalAlpha = 1;
    for (i = 0; ents && i < ents.length; i++) if (ents[i].me && ents[i].alive && ents[i].act === ACT.LANCE) aimLine(g, ents[i], now);
    for (i = 0; i < lances.length; i++) drawLance(g, lances[i], now);
    for (i = 0; i < shots.length; i++) {
      s = shots[i]; if (s.t < 0 || !DRAW[s.k]) continue;
      if (s.who) { e = entIn(ents, s.who); if (e) { s.x = Math.round(e.x + (s.dx || 0)); s.y = Math.round(e.y + (s.dy || 0)); } }
      if (!seen(s.x, s.y, s.k === 'flash' ? 240 : 60)) continue;
      DRAW[s.k](g, s, Math.min(3, Math.floor(s.t / s.dur * 4)));
    }
    for (i = 0; i < bits.length; i++) {
      m = bits[i]; if (m.t < 0) continue; f = m.t / m.dur;
      if (m.k === 0) mid(g, sparkImg(Math.floor(f * 5)), m.x, m.y);
      else if (m.k === 1) mid(g, chipImg(m.f0 + Math.floor(m.t * 9)), m.x, m.y);
      else if (m.k === 2) ray(g, m.x, m.y, m.a, 0, Math.round(m.len * [1, 0.6, 0.3, 0.1][Math.min(3, Math.floor(f * 4))]), f < 0.5 ? m.c : M[1], 1);
      else { if (f > 0.75 && Math.floor(m.t * 24) & 1) continue; g.fillStyle = m.c; g.fillRect(Math.round(m.x), Math.round(m.y), m.s, m.s); }
    }
  }
  // 整個畫面：被瞄準線掃到的那一聲低鳴——畫面四邊很淡的一閃（四格，越來越窄、越來越稀；不告訴他線在哪裡）
  function drawScreen(g, cam, W, H, now) {
    var a = now - humT, f, band, i, n, sd; if (a < 0 || a >= 0.6) return;
    f = Math.floor(a / 0.15); band = [12, 9, 6, 3][f]; sd = f * 17; g.globalAlpha = 0.45; g.fillStyle = f < 2 ? M[2] : M[1];
    for (i = 0, n = Math.floor(W / 6); i < n; i++) { if (hash(i, sd) < 0.5) g.fillRect(i * 6, Math.floor(hash(i, sd + 1) * band), 2, 2); if (hash(i, sd + 2) < 0.5) g.fillRect(i * 6, H - 2 - Math.floor(hash(i, sd + 3) * band), 2, 2); }
    for (i = 0, n = Math.floor(H / 6); i < n; i++) { if (hash(i, sd + 4) < 0.5) g.fillRect(Math.floor(hash(i, sd + 5) * band), i * 6, 2, 2); if (hash(i, sd + 6) < 0.5) g.fillRect(W - 2 - Math.floor(hash(i, sd + 7) * band), i * 6, 2, 2); }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t) {
    var i, m, L, ux, uy, x, y, S0 = Audio(), MAP = PA.MAP; api.now = t; if (dt <= 0) return;
    for (i = bits.length - 1; i >= 0; i--) { m = bits[i]; m.t += dt; if (m.t >= m.dur) { bits.splice(i, 1); continue; } if (m.t < 0) continue; m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-m.drag * dt); m.vy = m.vy * Math.exp(-m.drag * dt) + m.g * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    // 長槍：照速度沿直線飛（自己在畫面上模擬，不靠快照）；經過每個穿牆的地方炸一圈裂光；飛到盡頭化成往上飄的月光
    for (i = lances.length - 1; i >= 0; i--) {
      L = lances[i]; ux = Math.cos(L.a); uy = Math.sin(L.a);
      if (L.done) { L.over += dt; if (L.over > 0.45) lances.splice(i, 1); continue; }
      if (L.stop > 0) { L.stop -= dt; continue; }
      L.d = Math.min(L.range, L.d + L.speed * dt);
      while (L.wi < L.walls.length && L.d >= L.walls[L.wi]) {
        x = L.x + ux * L.walls[L.wi]; y = L.y + uy * L.walls[L.wi]; L.wi++;
        shot('wall', Math.round(x), Math.round(y), 0.3, {}); sparks(x, y, 7, 90, 0.45, { k: 0 }); sparks(x, y, 5, 70, 0.3, { k: -1, c: M[3], s: 1 }, L.a, 0.5);
        if (S0) S0.play('lkwall', x, y, undefined, L.mine ? 0.9 : 0.7, 700); RS.add('burst', { x: x, y: y, r: 14, m: 'moonlight', at: 0.12, t: 0.7 });
      }
      x = L.x + ux * L.d; y = L.y + uy * L.d;
      if (L.d >= L.range || (MAP && (x < -8 || y < -8 || x > MAP.PW + 8 || y > MAP.PH + 8))) {
        L.done = true; L.over = 0;
        for (m = 0; m < (low() ? 8 : 16); m++) bit(x - ux * m * 1.7 + rnd(-2, 2), y - uy * m * 1.7 + rnd(-2, 2), rnd(-8, 8), rnd(-34, -14), rnd(0.6, 1.1), { k: m % 3 ? 0 : -1, c: M[3], s: 1, wait: m * 0.02, drag: 0.8 });
        if (S0) S0.play('lkfade', x, y, undefined, L.mine ? 0.8 : 0.6, 700);
      }
    }
  }
  function ambient(e, v, t, cdef) {
    if (!isKnight(cdef) || !e.alive) return;
    var lv = levelOf(e.id, cdef), a;
    if (lv === 0 && t - (v.lkA || 0) > 0.45) { v.lkA = t; bit(e.x + rnd(-5, 5), e.y + rnd(-5, 3), rnd(-5, 5), 6, 0.9, { k: 1, g: 26, drag: 1.2 }); }      // 混濁：碎光一片一片掉
    else if (lv >= 3 && t - (v.lkA || 0) > (lv === 4 ? 1.6 : 2.8)) { v.lkA = t; bit(e.x + Math.cos(e.aim) * 6 + rnd(-4, 4), e.y + Math.sin(e.aim) * 6 + rnd(-4, 4), rnd(-4, 4), -9, 0.7, { k: 0, drag: 1 }); }
    if (e.act === ACT.MLEAP && t - (v.lkT || 0) > 0.025) {      // 躍起：身後一道一道越來越短的殘影線
      v.lkT = t; a = e.aim + Math.PI;
      bit(e.x + rnd(-7, 7), e.y + rnd(-7, 7), 0, 0, 0.16, { k: 2, a: a, len: rnd(8, 14), c: Math.random() < 0.5 ? M[3] : ST[4], drag: 0 });
    }
    if (e.act === ACT.LANCE && t - (v.lkL || 0) > 0.3) { v.lkL = t; bit(e.x + Math.cos(e.aim) * 14 + rnd(-3, 3), e.y + Math.sin(e.aim) * 14 + rnd(-3, 3), rnd(-5, 5), -12, 0.5, { k: 0, drag: 1 }); }
  }
  // 自己躍起的那一小段：位置由伺服器帶著走，快照之間會一格一格跳——照起點、落點、騰空的時間補成平滑的（只改畫面上畫在哪裡）
  function place(ents, t, V) {
    var i, e, L, k;
    for (i = 0; ents && i < ents.length; i++) { e = ents[i]; if (!e.me || e.act !== ACT.MLEAP) continue; L = V(e.id).lkLeap; if (!L) return; k = clamp01((t - L.t) / L.dur); e.x = L.x0 + (L.x1 - L.x0) * k; e.y = L.y0 + (L.y1 - L.y0) * k; return; }
  }
  // 舉槍瞄準時鏡頭往瞄準方向偏多少（讓路徑看得遠一點；自己還留在畫面裡）。hw / hh = 畫面的半寬、半高
  function camera(me, aim, hw, hh) {
    var k = Net().char ? C.skillOfKind(Net().char, 'transfix') : null; if (!k) return null;
    var ux = Math.cos(aim), uy = Math.sin(aim), d = Math.min(k.range / 2, Math.abs(ux) > 0.01 ? (hw - 56) / Math.abs(ux) : 1e9, Math.abs(uy) > 0.01 ? (hh - 56) / Math.abs(uy) : 1e9);
    CAM.x = ux * Math.max(0, d); CAM.y = uy * Math.max(0, d); return CAM;
  }
  var CAM = { x: 0, y: 0 };

  // ---------------------------------------------------------------- 劍、命中
  // 劍揮出去（game.js 的 swingBody）：一道月白的弧，裡面一道細的白線
  function swing(e, v, r, follow) {
    var X = FX(), w = WP[v.swingW], half = w.arc * Math.PI / 360; follow = follow || function () { return e; };
    X.arc(follow, e.aim - half, e.aim + half, r + 2, w.active + 0.12, w.arcColor || M[3], 3, { th: 4, t: 0.4 });
    X.arc(follow, e.aim - half * 0.8, e.aim + half * 0.8, r - 2, w.active + 0.08, w.arcColor2 || M[4], 1);
  }
  // 舉盾擋下普攻（子彈、近戰）：鋼的火花和一聲悶的金屬聲
  function onBlock(x, y, dir, mine) { var S0 = Audio(); sparks(x, y, 5, 80, 0.25, { k: -1, c: ST[4], s: 1 }, dir + Math.PI, 0.9); if (S0) S0.play('lkblock', x, y, undefined, mine ? 0.9 : 0.5); }
  // 打中：kind = 技能（'' = 劍或精神穩定場）、w = 武器代號
  function onHit(kind, w, x, y, dir, dmg, fin, mine, onMe, att, t, ctx) {
    var X = FX(), S0 = Audio(), Wd = WP[w], p;
    if (w === PA.weaponConfig.moonfieldW) { bit(x + rnd(-3, 3), y + rnd(-3, 3), 0, -16, 0.4, { k: 0 }); return; }      // 精神穩定場燒召喚物：一顆往上飄的月光，不噴血、不震動
    if (kind === 'escalate') {                             // 連擊的每一下：停頓、震動、聲音在 cs 階段 7（知道是第幾下），這裡只有血和殘留
      X.blood(x, y, dir, Math.min(1.6, dmg / 14), true); if (fin) { X.blood(x, y, dir + 0.5, 1.1, true); X.blood(x, y, dir - 0.5, 1.1, true); X.impact(x, y, dir, 1.6); }
      RS.add('cone', { x: x, y: y, r: fin ? 30 : 16, a: dir, half: 0.6, m: 'moonlight', at: 0.05, t: fin ? 0.6 : 0.35 }); return;
    }
    if (kind === 'transfix') {                             // 被長槍貫穿：血往前後噴；停頓在 Klh
      X.blood(x, y, dir, 3, true); X.blood(x, y, dir + Math.PI, 1.6, true); X.impact(x, y, dir, 2);
      RS.add('cone', { x: x, y: y, r: 38, a: dir, half: 0.35, m: 'moonlight', at: 0.06, t: 0.8 }); if (mine) X.shake(6, 0.3); return;
    }
    // 劍
    X.blood(x, y, dir, Math.min(1.8, dmg / 24), true); if (S0) S0.play('melee', x, y, w, mine ? 1 : 0.6);
    X.strike(dmg >= 28 ? 1 : 0, x, y, dir, mine, { onMe: onMe, every: Wd ? Wd.cooldown : 0.65, col: M[3] }); if (att === ctx.me) X.shake(1.5 + dmg / 18, 0.12);
    RS.add('cone', { x: x, y: y, r: Math.min(30, 12 + dmg * 0.4), a: dir, half: 0.6, m: 'moonlight', at: 0.04, t: 0.4 });
    p = att ? ctx.entOf(att) : null;                       // 砍到人回復光澤：幾顆月光從傷口飛回他身上（混濁的時候不回復，就沒有）
    if (p && Wd && Wd.luster > 0 && lit(att)) for (var i = 0; i < 3; i++) bit(x, y, (p.x - x) * 3.2 + rnd(-20, 20), (p.y - y) * 3.2 + rnd(-20, 20), 0.28, { k: i ? -1 : 0, c: M[3], s: 1, wait: i * 0.03, drag: 0.5 });
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio(), q = ctx.quiet, X = FX(), tg, i, a, x, y, s, fr;
    if (ck.kind === 'decon') {
      if (ph === 0) { if (me) { H.toast(mstOf(id) && mstOf(id)[2] > 0 ? '混濁中：' + ck.name + '放不出來' : '光澤不夠（還差 ' + e[3] + '）', '#c9c6d2'); if (S0 && !q) S0.play('lkdeny', undefined, undefined, undefined, 0.6); } return true; }
      if (ph !== 1) return true; v.lkRaise = t; if (q) return true;
      x = e[6]; y = e[7]; a = e[8]; fr = null; try { if (seen(x, y, e[9] + 20)) fr = makeFlash(x, y, a, e[9], e[10]); } catch (err) { fr = null; }
      s = shot('flash', x, y, 0.34, { fr: fr, a: a });
      for (i = 0; i < (low() ? 8 : 16); i++) { var ba = a + (i / 15 - 0.5) * e[10] * Math.PI / 180, br = (fr ? fr.far[Math.round(i / 15 * (fr.far.length - 1))] : e[9]) - 4; bit(x + Math.cos(ba) * br, y + Math.sin(ba) * br, Math.cos(ba) * 40, Math.sin(ba) * 40 - 6, rnd(0.4, 0.7), { k: 0, wait: 0.2 + i * 0.008, drag: 2.5 }); }
      if (S0) S0.play('lkflash', x, y, undefined, me ? 1 : 0.8); if (me) X.shake(2, 0.14);
      RS.add('fan', { x: x, y: y, r: e[9] * 0.85, a: a, half: e[10] * Math.PI / 360, m: 'moonlight', at: 0.25, t: 0.45, dim: 2 });
      return true;
    }
    if (ck.kind === 'escalate') {
      if (ph === 30) {                                     // 躍起：起跳的塵、聲音；殘影線在 ambient
        v.lkLeap = { t: t, dur: Math.max(0.05, e[10] || ck.leapTime), x0: e[6], y0: e[7], x1: e[8], y1: e[9] }; v.lkHitI = undefined; v.lkHitT = undefined; if (q) return true;
        X.dust(e[6], e[7] + 4, 7, 34); shot('land', Math.round(e[6]), Math.round(e[7]), 0.2, {}); if (S0) S0.play('lkleap', e[6], e[7], undefined, me ? 0.9 : 0.6);
      } else if (ph === 1 || ph === 6) {                   // 落地：衝擊圈；有鎖定到人，他腳下一個收進來的框
        v.lkLeap = null; v.lkHitI = -1; v.lkHitT = -9; if (q) return true;
        x = e[6]; y = e[7]; X.dust(x, y + 4, ph === 1 ? 9 : 6, 40); shot('land', Math.round(x), Math.round(y), 0.26, {}); if (S0) S0.play('lkland', x, y, ph === 1 ? 1 : 0, me ? 0.9 : 0.6);
        if (ph === 1) { shot('lock', Math.round(x), Math.round(y), 0.36, { who: e[3] }); if (me || e[3] === ctx.me) X.shake(2.2, 0.14); if (e[3] === ctx.me) H.toast('被 ' + ctx.nameOf(id) + ' 鎖定了：' + ck.name, ST[4]); }
      } else if (ph === 7) {                               // 打了一下：第幾下畫不同的特效；自己出手或自己挨打才停頓、震動
        i = Math.max(0, Math.min(5, e[3] | 0)); v.lkHitI = i; v.lkHitT = t; if (q) return true;
        tg = ctx.entOf(e[6]); if (!p && !tg) return true;
        a = p && tg && Math.hypot(tg.x - p.x, tg.y - p.y) > 0.5 ? Math.atan2(tg.y - p.y, tg.x - p.x) : (p ? p.aim : 0);
        x = tg ? tg.x : p.x + Math.cos(a) * 14; y = tg ? tg.y : p.y + Math.sin(a) * 14;
        shot('hit', Math.round(x), Math.round(y), i === 5 ? 0.3 : 0.18, { i: i, a: a, ox: p ? Math.round(p.x) : Math.round(x), oy: p ? Math.round(p.y) : Math.round(y), r: p ? Math.max(14, Math.hypot(x - p.x, y - p.y) + 6) : 20 });
        if (!e[7]) { if (S0) S0.play('lkwhiff', x, y, i, me ? 0.7 : 0.4); return true; }      // 沒打到（被擋下、無敵）：只有破風聲
        if (S0) S0.play('lkhit', x, y, i, me || e[6] === ctx.me ? 1 : 0.6);
        X.contact(x, y, a, HIT_LV[i], i === 2 || i === 3 ? ST[4] : M[3]);
        if (i >= 2 && i !== 4) sparks(x, y, i === 5 ? 9 : 4, i === 5 ? 150 : 80, 0.3, { k: -1, c: ST[4], s: 1 }, a, 0.8); else sparks(x, y, 3, 70, 0.3, { k: 0 }, a, 0.9);
        if (i === 5) { X.dust(x, y + 3, 6, 50); if (X.ring) X.ring(x, y, 4, 22, 0.2, M[4]); }
        if (me || e[6] === ctx.me) { X.hitstop(HIT_STOP[i] * (me ? 1 : 0.75)); X.shake(HIT_SHAKE[i], 0.1 + i * 0.02); }
      } else if (ph === 2) { v.lkHitT = -9; if (me && e[7] === 1) H.toast(ck.name + '：被打斷了', '#c9c6d2'); }
      return true;
    }
    // transfix
    if (ph === 3) { v.lkAim = t; v.lkThrow = undefined; if (!q && p && S0) S0.play('lkdraw', p.x, p.y, undefined, me ? 0.9 : 0.6); }
    else if (ph === 4) { v.lkAim = undefined; if (me) H.toast(e[3] ? ck.name + '：收槍（冷卻 ' + ck.cancelCooldown + ' 秒）' : ck.name + '：被打斷了（冷卻 ' + ck.breakCooldown + ' 秒）', '#c9c6d2'); if (!q && p && S0) S0.play('lkstow', p.x, p.y, undefined, me ? 0.7 : 0.4); }
    else if (ph === 1) { v.lkThrow = t; v.lkAim = undefined; }
    return true;
  }
  var WARD = ['', '混亂', '魅惑', '恐懼', '驚惶', '蝴蝶', ''];
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, id = e[1], me = id === ctx.me, H = ctx.HUD, p, c, i, a, L, x, y;
    switch (e[0]) {
      case 'Kab':                                          // 盾吸收了法術
        if (q) return; p = ctx.entOf(id); a = p ? p.aim : e[5] + Math.PI; x = p ? p.x : e[3]; y = p ? p.y : e[4];
        shot('ripple', Math.round(x), Math.round(y), 0.28, { a: a, who: id });
        for (i = 0; i < 4; i++) bit(e[3] + rnd(-4, 4), e[4] + rnd(-4, 4), (x + Math.cos(a) * 10 - e[3]) * 3, (y + Math.sin(a) * 10 - e[4]) * 3, 0.24, { k: i & 1 ? 0 : -1, c: M[3], s: 1, wait: i * 0.02, drag: 0.5 });
        say(x + Math.cos(a) * 12, y + Math.sin(a) * 12 - 6, '吸收 ' + e[2], M[2], 0.8); if (S0) S0.play('lkabsorb', x, y, e[2], me ? 0.9 : 0.6); return;
      case 'Kmk':                                          // 進入混濁 / 混濁結束
        c = ctx.charOfId(id); p = ctx.entOf(id);
        if (me) H.toast(e[2] ? (c.luster ? c.luster.name : '光澤') + '耗盡：混濁 ' + (c.luster ? c.luster.murky : 4) + ' 秒（盾吸收不了法術，兩個被動失效）' : '月長石重新亮起', e[2] ? MK[3] : M[3], e[2] ? 'tier' : undefined);
        if (q || !p) return;
        if (e[2]) { for (i = 0; i < (low() ? 5 : 10); i++) bit(p.x + rnd(-6, 6), p.y + rnd(-6, 4), rnd(-22, 22), rnd(-30, -6), rnd(0.6, 1), { k: 1, g: 90, drag: 1, wait: i * 0.02 }); if (c.calmfield) shot('douse', Math.round(p.x), Math.round(p.y), 0.3, { r: c.calmfield.radius, who: id }); if (S0) S0.play('lkmurk', p.x, p.y, undefined, me ? 1 : 0.6); }
        else { sparks(p.x, p.y, 8, 60, 0.6, { k: 0 }); if (c.calmfield) shot('relight', Math.round(p.x), Math.round(p.y), 0.32, { r: c.calmfield.radius, who: id }); if (S0) S0.play('lkclear', p.x, p.y, undefined, me ? 0.9 : 0.5); }
        return;
      case 'Kim':                                          // 月長石擋下了控制 / 不能當目標
        if (q) return; c = ctx.charOfId(id); p = ctx.entOf(id); x = p ? p.x : e[2]; y = p ? p.y : e[3];
        shot('ward', Math.round(x), Math.round(y - lift() - 10), 0.4, { who: id, dy: -lift() - 10 });
        say(x, y - lift() - 8, (c.moonstone ? c.moonstone.name : '月長石') + (WARD[e[4]] ? '：' + WARD[e[4]] + '無效' : ''), M[3], 0.8); if (S0) S0.play('lkward', x, y, undefined, me ? 0.8 : 0.5); return;
      case 'Kdz':                                          // 強光照到一個人
        if (id === ctx.me) H.toast('被強光照到：致盲、沉默、恐慌' + (e[3] ? '，施法中斷' : ''), M[3], 'tier'); else if (e[2] === ctx.me && e[3]) H.toast('打斷了 ' + ctx.nameOf(id) + ' 的施法', M[3]);
        if (q) return; p = ctx.entOf(id); if (!p) return;
        shot('dazz', Math.round(p.x), Math.round(p.y - 12), 0.26, { who: id, dy: -12 }); sparks(p.x, p.y - 10, 5, 60, 0.4, { k: 0 });
        if (e[3]) { shot('cut', Math.round(p.x), Math.round(p.y - 14), 0.4, { who: id, dy: -14, t: -0.1 }); if (S0) S0.play('lkbreak', p.x, p.y, undefined, id === ctx.me || e[2] === ctx.me ? 0.9 : 0.5); }
        return;
      case 'Khm':                                          // 被瞄準線掃到（只有本人收得到）：一聲低鳴，不帶方向
        if (id !== ctx.me) return; humT = t; if (S0 && !q) S0.play('lkhum', undefined, undefined, undefined, 1); return;
      case 'Klt':                                          // 長槍擲出：['Klt', 編號, 誰, x, y, 方向, 射程, 速度, [穿牆的地方…]]
        if (q) return; L = { id: e[1], own: e[2], mine: e[2] === ctx.me, x: e[3], y: e[4], a: e[5], range: e[6], speed: Math.max(100, e[7]), walls: e[8] || NONE, wi: 0, d: 0, stop: 0, done: false, over: 0 };
        if (lances.length > 8) lances.shift(); lances.push(L);
        sparks(L.x + Math.cos(L.a) * 12, L.y + Math.sin(L.a) * 12, 6, 120, 0.3, { k: -1, c: M[4], s: 1 }, L.a, 0.4); X.dust(L.x, L.y + 4, 5, 30);
        if (S0) S0.play('lkthrow', L.x, L.y, undefined, L.mine ? 1 : 0.8, 900); if (L.mine) X.shake(3.5, 0.16); return;
      case 'Klh':                                          // 貫穿了一個人：['Klh', 編號, 被貫穿的人, 月面騎士, x, y]
        if (q) return; a = 0; for (i = 0; i < lances.length; i++) if (lances[i].id === e[1]) { a = lances[i].a; lances[i].stop = Math.max(lances[i].stop, 0.05); }
        shot('pierce', e[4], e[5], 0.24, { a: a }); sparks(e[4], e[5], 8, 140, 0.4, { k: 0 }, a, 0.5); if (X.ring) X.ring(e[4], e[5], 3, 24, 0.22, M[4]);
        if (S0) S0.play('lkpierce', e[4], e[5], undefined, e[3] === ctx.me || e[2] === ctx.me ? 1 : 0.7, 700);
        X.contact(e[4], e[5], a, 3, M[4]); if (e[3] === ctx.me || e[2] === ctx.me) { X.hitstop(X.STOP.big * (e[2] === ctx.me ? 0.75 : 1)); X.shake(6.5, 0.28); }
        RS.add('burst', { x: e[4], y: e[5], r: 26, m: 'moonlight', at: 0.14, t: 0.9 }); return;
    }
  }

  // ---------------------------------------------------------------- 倒下：四格逐格播完；幾秒後碎成月光一塊一塊散掉
  function corpse(g, c, now, ch) {
    if (!MD || !ch || !ch.lunar) return false; g.globalAlpha = 1;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, a / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p = MD.pick({ fall: a }), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f, X, Y;
    if (a < 5) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((a - 5) / 0.13); if (f > 11) return true; if (c.lkF !== f) { c.lkF = f; bit(c.x + rnd(-12, 12), c.y + rnd(-10, 10), rnd(-10, 10), rnd(-22, -6), rnd(0.6, 1), { k: f & 1 ? 0 : -1, c: M[2], s: 1, drag: 1 }); }
    g.drawImage(img('go' + dir + ',' + p + ',' + f, n, n, function (gg) { gg.drawImage(ch.sheet, p * n, dir * n, n, n, 0, 0, n, n); for (Y = 0; Y < n; Y += 2) for (X = 0; X < n; X += 2) { var r = Math.hypot(X - n / 2, Y - n / 2) / 22; if (hash(X, Y) * 0.6 + (1 - r) * 0.5 < (f + 1) / 11) gg.clearRect(X, Y, 2, 2); } }), x, y); return true;
  }

  // ---------------------------------------------------------------- HUD 要的東西：{ on, n 光澤, max, murk 混濁還剩幾秒, murkAll, block 舉盾中（不回復）, regen, aim 瞄準了幾秒（-1 = 沒有）, draw, combo 連擊中 }
  function hudOf(mm) {
    var N = Net(), ch = N.char, L = ch && ch.luster, lu = mm && mm.lu; if (!L || !lu) return null;
    return { on: true, n: lu[0], max: lu[1] || L.max, murk: lu[2] || 0, murkAll: lu[3] || L.murky, block: !!(N.mine && (N.mine[6] & FL.BLOCK)), regen: L.regen, aim: mm.lnc ? mm.lnc[0] : -1, draw: mm.lnc ? mm.lnc[1] : 0, combo: !!mm.lcb };
  }
  function reset() { bits.length = 0; shots.length = 0; lances.length = 0; said = {}; humT = -9; }

  function guard(name, fn, dflt, draws) { return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[月面騎士] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  var api = { KINDS: KINDS, isMine: isMine, isKnight: isKnight, lift: lift, lit: lit, levelOf: levelOf, gemImg: gemImg, sparkImg: sparkImg, tipImg: tipImg, HIT_STOP: HIT_STOP,
    counts: function () { return { bits: bits.length, shots: shots.length, lances: lances.length, made: made, flashes: flashes, errors: Object.keys(errSeen), calls: calls, hum: humT }; } };
  api.pose = guard('pose', pose, -1); api.marked = guard('marked', marked, false); api.under = guard('under', under, undefined, true); api.over = guard('over', over, undefined, true); api.drawTop = guard('drawTop', drawTop, undefined, true); api.drawScreen = guard('drawScreen', drawScreen, undefined, true);
  api.update = guard('update', update); api.ambient = guard('ambient', ambient); api.onHit = guard('onHit', onHit); api.onBlock = guard('onBlock', onBlock); api.swing = guard('swing', swing); api.onSkill = guard('onSkill', onSkill, true); api.onEvent = guard('onEvent', onEvent);
  api.corpse = guard('corpse', corpse, false, true); api.hudOf = guard('hudOf', hudOf, null); api.camera = guard('camera', camera, null); api.place = guard('place', place); api.reset = reset; api.now = 0;
  PA.Moonlit = api;
})();
