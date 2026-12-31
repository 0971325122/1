/*
 * PIXEL ARENA - 角色「林德蠕龍」的畫面（V0.63）：頭的姿勢、一節一節的身體、龍鱗（剝落、長回來、血條旁的量）、前爪與尾掃、毒液吐息與地上的毒液、中毒、倒下
 *
 * 伺服器的事件、快照格式寫在 server/lindworm.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/wyrm.js（PA.Wyrm）：頭和前爪一張、身體每一節另外一張。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.WyrmFX（找「V0.63」）：
 *   render.js   tallPose → pose()；liftOf → lift()；render() → drawGround()（毒液、掉在地上的鱗片）／drawBodies()（身體：畫在所有人的下面）／drawTop()；drawPlayer → under() / over()；drawBars → bars()；畫屍體 → corpse()
 *   game.js     sw 事件 → onSwing()；揮擊判定開始 → swing()；hit → onHurt()（挨打的是林德蠕龍）／onHit()（他打中人）；lw 開頭的事件 → onEvent()；die → onDeath()；frameBody → update()、hudOf()；resetWorld → reset()
 *
 * 身體怎麼擺：快照 Net.lw 每一列 [編號, 龍鱗, 龍鱗上限, x1, y1, … x7, y7]（第 1 節最靠近頭）。先把每一節往快照的位置靠（補間），
 * 再沿著「畫面上的頭 → 第 1 節 → … → 第 7 節」這條折線重新取等距的點——自己的頭是預測的位置、別人的頭是插值過的位置，都跟伺服器的身體差一點點，這樣頭和身體才不會斷開。
 * 尾掃是純演出：那一下的時間裡，把每一節從原本的位置拉到一條繞著頭甩 270° 的鞭子上，甩完再放回去；伺服器的身體沒有動。
 *
 * 效能：身體每一節的圖（16 個方向 × 8 種樣子）是 sprites.js 事先算好的一張圖集，每一幀只貼圖——一隻 16 次（8 個黑影 + 8 節）；
 * 毒霧、泡泡、鱗片都是事先畫好的小圖（img()，第一次用到才畫、存起來）；地上的毒液一灘一張圖、每個階段兩格，用到才算。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Wyrm, RS = PA.Residue, FL = PA.CFG.FL;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [];
  // 顏色：G 鱗片（暗 → 亮）、S 鱗片底下的皮、V 毒液（暗 → 亮）、F 毒霧（偏黃綠，和地上那一灘分得開）、B 骨白、D 塵土
  var G = ['#1e2c20', '#2f4630', '#3f5a3a', '#6b8f52', '#a8c47c'], S = ['#5d6a4c', '#a9b78c', '#d3dcbc'], V = ['#143018', '#1f4a22', '#2f7d32', '#4f9a3a', '#7fd04a', '#d6f7a8'], B = ['#8f8a72', '#c9c49a', '#e6dfc4', '#ffffff'], F = ['#2c5a26', '#4a8a2e', '#78b83c', '#b4e060'], D = ['#5a554c', '#8a8478', '#b8b2a2'];
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], drops = [], bodies = {}, marks = {}, pools = {}, said = {}, MAX = 200, lastNow = 0, myHurt = -99, baked = 0;
  var TMP = new Float32Array(32), ANG = new Float32Array(16);

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function ease(k) { k = clamp01(k); return k * k * (3 - 2 * k); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // 平滑的雜訊 0 ~ 1（格子 cell px，中間補間）：一灘毒液的深淺用這個，邊緣是一個像素一個像素的，不會一塊一塊
  function smooth(x, y, cell, s) { var gx = Math.floor(x / cell), gy = Math.floor(y / cell), fx = x / cell - gx, fy = y / cell - gy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); var a = hash(gx + s, gy), b = hash(gx + 1 + s, gy), c = hash(gx + s, gy + 1), d = hash(gx + 1 + s, gy + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isWyrm(c) { return !!c && !!c.look && c.look.head === 'lindworm'; }
  function it() { return C.get('lindworm'); }
  function img(key, w, h, draw) { var s = store[key], c; if (s) return s; c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); made++; return (store[key] = c); }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function rows(g, list, pal, ox, oy) { var x, y, c; for (y = 0; y < list.length; y++) for (x = 0; x < list[y].length; x++) { c = list[y][x]; if (c !== '.') { g.fillStyle = pal[c]; g.fillRect((ox || 0) + x, (oy || 0) + y, 1, 1); } } }
  function rowOf(id) { var l = Net().lw || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function mark(id) { return marks[id] || (marks[id] = { vn: -9, im: -9, pk: -9, pkK: 0, ov: -9 }); }

  // ---------------------------------------------------------------- 小圖：鱗片、泡泡、毒霧、頭上的記號（每一格各畫一張）
  var SHARD = [['.oo..', 'oaAo.', 'oaaAo', '.oaao', '..oo.'], ['..o..', '.oAo.', '.oao.', '.oao.', '..o..'], ['..oo.', '.oAao', 'oAaao', 'oaao.', '.oo..'], ['.....', '.ooo.', 'oaAao', '.ooo.', '.....']];
  function shardImg(f) { f = ((f % 4) + 4) % 4; return img('sh' + f, 5, 5, function (g) { rows(g, SHARD[f], { o: G[0], a: G[2], A: G[3] }); }); }
  // 掉在地上的鱗片：三種樣子（平的、翻面的、裂開的）
  function dropImg(k) { return img('dp' + k, 6, 5, function (g) { rows(g, [['.oooo.', 'oaAAao', 'oaaAao', '.oaao.', '..oo..'], ['.oooo.', 'obbbbo', 'obBbbo', '.obbo.', '..oo..'], ['.oo.o.', 'oaAoao', 'oaa.ao', '.oo.o.', '......']][k % 3], { o: G[0], a: G[2], A: G[3], b: S[0], B: S[1] }); }); }
  var BUB = [['.....', '..a..', '.aAa.', '..a..', '.....'], ['.aaa.', 'a.A.a', 'a...a', 'a...a', '.aaa.'], ['a...a', '.....', '..A..', '.....', 'a...a']];
  function bubImg(f) { return img('bb' + f, 5, 5, function (g) { rows(g, BUB[f % 3], { a: V[4], A: V[5] }); }); }
  /*
   * 毒霧的一團：size 0 ~ 2（半徑 4、7、10），stage 0 ~ 4（剛噴出來最濃、最亮 → 越來越稀、越來越暗）。每一格都是重新畫的：邊緣參差、裡面一塊一塊地破掉
   */
  function rgb(h) { var v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function puffImg(size, stage, seed) {
    var r = [4, 7, 10][size], n = r * 2 + 3;
    return img('pf' + size + ',' + stage + ',' + seed, n, n, function (g) {      // 直接算像素，一次貼上去（一團最多五百多個點，一個一個畫會讓第一次噴的那一幀變慢）
      var im = g.createImageData(n, n), d = im.data, x, y, k, h, c = r + 1, hole = [0.02, 0.14, 0.34, 0.56, 0.78][stage], col, o;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        k = Math.hypot(x - c, y - c) / r; if (k > 0.72 + 0.28 * hash(Math.atan2(y - c, x - c) * 3 + seed | 0, seed + 7)) continue;
        h = hash((x >> 1) + seed * 31, (y >> 1) + stage * 17); if (h < hole + k * 0.25) continue;
        col = stage === 0 && k < 0.45 ? F[3] : (k < 0.55 - stage * 0.08 ? F[2] : (h > 0.6 ? F[1] : F[0])); if (stage >= 3 && h > 0.7) col = V[1];
        col = rgb(col); o = (y * n + x) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    });
  }
  function eyeImg(f) { return img('eye' + f, 9, 7, function (g) { rows(g, f ? ['.........', '.ooooooo.', 'owwwwwwwo', '.ooooooo.', '.........', '.........', '.........'] : ['..ooooo..', '.owwwwwo.', 'owwkkkwwo', 'owwkWkwwo', '.owwwwwo.', '..ooooo..', '.........'], { o: '#14121c', w: '#f1eddf', k: '#3a2a2a', W: '#ffffff' }); }); }
  function noImg() { return img('no', 7, 7, function (g) { rows(g, ['oo...oo', 'oro.oro', '.ororo.', '..oro..', '.ororo.', 'oro.oro', 'oo...oo'], { o: '#14121c', r: '#e5484d' }); }); }
  function dustImg(f) { return img('du' + f, 7, 7, function (g) { rows(g, [['.......', '..aaa..', '.aAAaa.', '.aAaaa.', '..aaa..', '.......', '.......'], ['..a.a..', '.aa.aa.', 'a.A..aa', '.a..a.a', '.aa.aa.', '..a.a..', '.......'], ['.a...a.', '.......', 'a..a...', '......a', '.a..a..', '.......', '...a...']][f % 3], { a: D[1], A: D[2] }); }); }

  // ---------------------------------------------------------------- 一次性的東西
  // 飄的小東西。o = { k: 'shard' 鱗片 / 'bub' 泡泡 / 'dust' 塵土 / 'pt' 一個點, c 點的顏色, s 多大, g 往下掉, land 落地之後變成地上的鱗片 }
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, k: 'pt', c: G[3], s: 1, g: 0, f0: (Math.random() * 4) | 0, spin: rnd(8, 14), drag: 2.4, land: false }, i; for (i in o) b[i] = o[i]; if (b.wait) b.t = -b.wait; bits.push(b); }
  function shot(k, x, y, dur, o) { if (shots.length > 40) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  function drop(x, y) { if (drops.length >= 48) drops.shift(); drops.push({ x: Math.round(x), y: Math.round(y), k: (Math.random() * 3) | 0, t: 0, dur: rnd(3.6, 4.8) }); }
  function shards(x, y, n, speed, land) { if (low()) n = Math.ceil(n * 0.6); for (var i = 0; i < n; i++) { var a = rnd(0, TAU), s = speed * rnd(0.4, 1); bit(x + Math.cos(a) * 3, y + Math.sin(a) * 3, Math.cos(a) * s, Math.sin(a) * s * 0.8 - 20, rnd(0.35, 0.6), { k: 'shard', g: 120, land: land && i % 2 === 0 }); } }
  function chips(x, y, dir, n) { for (var i = 0; i < n; i++) { var a = dir + Math.PI + rnd(-0.9, 0.9), s = rnd(40, 110); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.18, 0.32), { c: i & 1 ? G[4] : D[2], s: 1 + (i % 3 === 0 ? 1 : 0) }); } }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {};
  function swingOf(v, now) { var w = WP[v.swingW], dt = now - v.swingT; if (!w || dt < 0 || !(w.id === 'wyrmclaw' || w.breath)) return null; return w; }
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1; var s = PS, w = swingOf(v, now), dt = now - v.swingT, st = w && w.chain ? w.chain[v.swingStep] : null, r = rowOf(e.id); if (v.moving) v.wyMv = now;
    s.t = now + (v.idle || 0); s.moving = v.wyMv !== undefined && now - v.wyMv >= 0 && now - v.wyMv < 0.09; s.bare = !!r && r[2] > 0 && !(r[1] > 0);
    s.claw = s.tail = s.breath = s.fall = undefined; s.wind = w ? w.windup : 0.32; s.act = w ? w.active : 0.12; s.side = st && st.left ? -1 : 1;
    if (w && w.breath) s.breath = dt; else if (w && st && st.tail) s.tail = dt; else if (w) s.claw = dt;
    return MD.pick(s);
  }
  function lift() { return MD ? MD.LIFT : 9; }

  // ---------------------------------------------------------------- 身體
  function bodyRec(id) { return bodies[id] || (bodies[id] = { seg: new Float32Array(14), disp: new Float32Array(14), ang: new Float32Array(8), n: 0, has: false, at: -9, sc: -1, max: 0, grow: -99, broke: -99, swA: 0, swOn: false }); }
  // 沿著「頭 → 第 1 節 → … → 第 n 節」這條折線，從頭開始每隔 gap 取一點
  function resample(hx, hy, seg, n, gap, out) {
    var cx = hx, cy = hy, j = 0, i, left, nx, ny, d;
    for (i = 0; i < n; i++) {
      left = gap;
      while (j < n) {
        nx = seg[j * 2]; ny = seg[j * 2 + 1]; d = Math.hypot(nx - cx, ny - cy);
        if (d >= left) { cx += (nx - cx) / d * left; cy += (ny - cy) / d * left; left = 0; break; }
        left -= d; cx = nx; cy = ny; j++;
      }
      out[i * 2] = cx; out[i * 2 + 1] = cy;
    }
  }
  // 尾掃的演出：dt = 出手之後幾秒。把每一節拉到繞著頭甩的那條鞭子上
  function sweep(e, v, now, Bd, n) {
    var w = WP[v.swingW], st = w && w.chain ? w.chain[v.swingStep] : null, dt = now - v.swingT; if (!st || !st.tail || dt < 0) { Bd.swOn = false; return; }
    var t0 = w.windup - 0.13, t1 = w.windup + w.active + 0.04, t2 = t1 + 0.3;      // 甩的那 0.29 秒以判定的那一刻為中心：伺服器算傷害的時候，尾巴剛好掃到正後方 if (dt >= t2) { Bd.swOn = false; return; }
    if (!Bd.swOn || dt < t0) { Bd.swA = e.aim; Bd.swOn = true; }                           // 開始甩的那一刻朝哪裡就照那個方向甩完
    var f = dt < t0 ? 0 : (dt < t1 ? (dt - t0) / (t1 - t0) : 1), wg = dt < t0 ? ease(dt / t0) : (dt < t1 ? 1 : 1 - ease((dt - t1) / (t2 - t1))), th = Bd.swA + Math.PI / 4 + ease(f) * Math.PI * 1.5, i, a, r, o = Bd.disp;
    for (i = 0; i < n; i++) {
      a = th - 0.1 * (i + 1) * Math.sin(Math.PI * f) + (dt < t0 ? 0.12 * (n - i) * (1 - dt / t0) : 0); r = 12 + i * 14.5;
      o[i * 2] += (e.x + Math.cos(a) * r - o[i * 2]) * wg; o[i * 2 + 1] += (e.y + Math.sin(a) * r - o[i * 2 + 1]) * wg;
    }
    if (f > 0 && f < 1 && now - (v.wyDu || 0) > 0.03) { v.wyDu = now; bit(o[n * 2 - 2] + rnd(-3, 3), o[n * 2 - 1] + rnd(-3, 3), rnd(-12, 12), rnd(-18, -4), 0.36, { k: 'dust' }); }
  }
  // 這一隻現在每一節在哪裡、朝哪裡（Bd.disp、Bd.ang；ang[n] = 頸子那一節）。回傳幾節（0 = 沒有身體）
  function layout(e, v, now) {
    var r = rowOf(e.id), W0 = C.at(e.ch).wyrm || it().wyrm, Bd = bodyRec(e.id), n, i, k, dt, px, py, qx, qy;
    if (!r) { Bd.has = false; return 0; }
    if (r[1] > 0 && Bd.sc === 0 && now - Bd.grow > 2) Bd.grow = now;                     // 沒收到事件（太遠、剛進場）：照快照的量換
    Bd.sc = r[1]; Bd.max = r[2];
    n = Math.min(7, (r.length - 3) >> 1); if (n < 1) { Bd.has = false; return 0; }
    dt = Math.max(0, Math.min(0.1, now - Bd.at)); k = !Bd.has || Bd.n !== n || Math.hypot(r[3] - Bd.seg[0], r[4] - Bd.seg[1]) > 40 ? 1 : 1 - Math.exp(-dt * 22);
    for (i = 0; i < n * 2; i++) Bd.seg[i] += (r[3 + i] - Bd.seg[i]) * k;
    Bd.has = true; Bd.n = n; Bd.at = now;
    resample(e.x, e.y, Bd.seg, n, W0.gap, Bd.disp);
    sweep(e, v, now, Bd, n);
    angles(e.x, e.y, e.aim, Bd, n);
    return n;
  }
  function angles(hx, hy, aim, Bd, n) {
    var o = Bd.disp, i, px, py, qx, qy;
    for (i = 0; i < n; i++) {
      px = i ? o[i * 2 - 2] : hx; py = i ? o[i * 2 - 1] : hy; qx = o[Math.min(n - 1, i + 1) * 2]; qy = o[Math.min(n - 1, i + 1) * 2 + 1];
      if (Math.abs(px - qx) + Math.abs(py - qy) > 0.5) Bd.ang[i] = Math.atan2(py - qy, px - qx); else if (!i) Bd.ang[i] = aim;
    }
    Bd.ang[7] = n && Math.abs(hx - o[0]) + Math.abs(hy - o[1]) > 0.5 ? Math.atan2(hy - o[1], hx - o[0]) : aim;
  }
  // 第 i 節（0 = 最靠近頭的；−1 = 頸子）現在是哪一種樣子：龍鱗長回來的時候從頭往尾巴一節一節換
  function varOf(Bd, i, now, wave) {
    if (!(Bd.sc > 0)) return MD.VAR.BARE;
    var k = now - Bd.grow - (i + 2) * wave;
    return k < 0 ? MD.VAR.BARE : (k < 0.07 ? MD.VAR.SPROUT : (k < 0.17 ? MD.VAR.RISE : MD.VAR.SCALE));
  }
  var DIRK = 16 / TAU;
  function dirOf(a) { return ((Math.round(a * DIRK) % 16) + 16) % 16; }
  // 貼一整條：hx, hy = 頭；pos = 每一節的位置；ang = 每一節的方向（ang[7] = 頸子）；vr(i) = 第 i 節的樣子（−1 = 頸子），回傳 −1 = 這一節不畫
  function paint(g, Bk, hx, hy, pos, ang, n, vr, edge) {
    var c = Bk.cell, im = Bk.img, vs = Bk.vars, pass, i, v, x, y;
    for (pass = 0; pass < 2; pass++) {
      for (i = n - 1; i >= -1; i--) {
        v = vr(i); if (v < 0) continue;
        if (!pass) v = v === MD.VAR.LIMP || v === MD.VAR.LIMPBARE ? MD.VAR.EDGELIMP : MD.VAR.EDGE;
        if (i < 0) { x = (hx + pos[0]) / 2; y = (hy + pos[1]) / 2; g.drawImage(im, dirOf(ang[7]) * c, v * c, c, c, Math.round(x) - Bk.ax, Math.round(y) - Bk.ay, c, c); }
        else g.drawImage(im, dirOf(ang[i]) * c, (i * vs + v) * c, c, c, Math.round(pos[i * 2]) - Bk.ax, Math.round(pos[i * 2 + 1]) - Bk.ay, c, c);
      }
    }
  }
  var curB = null, curNow = 0, curWave = 0.12;
  function liveVar(i) { return varOf(curB, i, curNow, curWave); }

  // ---------------------------------------------------------------- 地上的毒液：一灘一張圖
  // 每一條射線被牆擋在多遠
  function rays(ox, oy, dir, range, half) {
    var NR = 13, out = new Float32Array(NR), i, a, hit, M = PA.MAP;
    for (i = 0; i < NR; i++) { a = dir - half + (i / (NR - 1)) * half * 2; hit = M && M.raycast ? M.raycast(ox, oy, ox + Math.cos(a) * range, oy + Math.sin(a) * range) : null; out[i] = hit ? Math.max(0, hit.t * range - 1) : range; }
    return out;
  }
  function poolOf(r) {
    var p = pools[r[0]]; if (p && p.ox === r[1] && p.oy === r[2]) return p;
    var half = r[5] * Math.PI / 180, range = r[4], dir = r[3], c0 = Math.cos(dir - half), s0 = Math.sin(dir - half), c1 = Math.cos(dir + half), s1 = Math.sin(dir + half), cm = Math.cos(dir), sm = Math.sin(dir);
    var xs = [0, c0 * range, c1 * range, cm * range], ys = [0, s0 * range, s1 * range, sm * range], x0 = Math.floor(Math.min.apply(null, xs)) - 3, y0 = Math.floor(Math.min.apply(null, ys)) - 3, x1 = Math.ceil(Math.max.apply(null, xs)) + 3, y1 = Math.ceil(Math.max.apply(null, ys)) + 3;
    return (pools[r[0]] = { id: r[0], ox: r[1], oy: r[2], dir: dir, range: range, half: half, mine: !!r[8], x0: x0, y0: y0, w: x1 - x0, h: y1 - y0, ray: rays(r[1], r[2], dir, range, half), im: {}, seen: 0 });
  }
  /*
   * 一格毒液：stage 0 剛噴上去（濕、亮）、1 冒泡、2 變稀、3 快乾了（只剩邊緣和幾塊暗的）；f = 0 / 1 兩格輪流（泡泡的位置不一樣）。直接算像素
   */
  function poolImg(p, stage, f) {
    var key = stage * 2 + f, c = p.im[key]; if (c) return c;
    c = document.createElement('canvas'); c.width = p.w; c.height = p.h; baked++;
    var g = c.getContext('2d'), im = g.createImageData(p.w, p.h), d = im.data, x, y, wx, wy, dist, da, ri, rl, k, h, col, o, NR = p.ray.length, thin = [0.06, 0.16, 0.42, 0.7][stage];
    var pal = (p.mine ? [[14, 28, 20], [20, 42, 28], [28, 62, 38], [46, 92, 50], [84, 140, 66]] : [[14, 34, 22], [22, 54, 32], [34, 86, 44], [62, 132, 54], [127, 208, 74]]);
    for (y = 0; y < p.h; y++) for (x = 0; x < p.w; x++) {
      wx = x + p.x0; wy = y + p.y0; dist = Math.hypot(wx, wy); if (dist < 5 || dist > p.range) continue;
      da = Math.atan2(wy, wx) - p.dir; da -= TAU * Math.round(da / TAU); if (Math.abs(da) > p.half) continue;
      ri = (da + p.half) / (p.half * 2) * (NR - 1); k = ri - Math.floor(ri); rl = p.ray[Math.floor(ri)] * (1 - k) + p.ray[Math.min(NR - 1, Math.floor(ri) + 1)] * k;
      rl *= 0.88 + 0.12 * hash((ri * 2) | 0, p.id); if (dist > rl) continue;
      var edge = Math.min(1, (rl - dist) / 7, (p.half - Math.abs(da)) * dist / 6, (dist - 5) / 6);      // 0 = 邊緣、1 = 裡面
      var big = smooth(p.x0 + x, p.y0 + y, 6, p.id * 7) * 0.7 + smooth(p.x0 + x, p.y0 + y, 3, p.id * 7 + 50) * 0.3, fine = hash(p.x0 + x, (p.y0 + y) * 3 + p.id);      // big：一團一團的深淺（平滑的）；fine：一個像素的雜點
      // 越乾越破：先從邊緣和比較薄的那幾塊開始不見
      if (big < 0.22 + thin * (1.1 - edge * 0.6) - (stage ? 0 : 0.22) || (edge < 0.3 && fine < 0.2 + stage * 0.15)) continue;
      col = pal[edge < 0.22 ? 0 : (stage >= 3 ? (big > 0.62 ? 1 : 0) : (big > 0.66 ? 3 : (big > 0.46 ? 2 : 1)))];
      if (stage < 2 && edge > 0.5 && big > 0.7 && fine > 0.8) col = pal[4];                                // 濕的時候幾點反光
      // 泡泡：一顆一顆的亮圈，兩格的位置錯開（冒泡的階段最多）
      if (stage < 3 && edge > 0.3) { var bx = Math.floor((p.x0 + x + f * 4) / 9), by = Math.floor((p.y0 + y + f * 5) / 9), bh = hash(bx + p.id, by + stage * 5 + f * 11), lx = ((p.x0 + x + f * 4) % 9 + 9) % 9 - 4, ly = ((p.y0 + y + f * 5) % 9 + 9) % 9 - 4, br = Math.abs(lx) + Math.abs(ly); if (bh > (stage === 1 ? 0.6 : 0.84)) { if (br === 2 || (br === 3 && bh > 0.9)) col = pal[4]; else if (br < 2 && stage < 2) col = br ? pal[3] : [214, 247, 168]; } }
      o = (y * p.w + x) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
    }
    g.putImageData(im, 0, 0); return (p.im[key] = c);
  }
  function view() { return PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H }; }
  function drawPools(g, cam, now) {
    var l = Net().vp || NONE, i, r, p, f, st, vw = view().w, vh = view().h;
    for (i = 0; i < l.length; i++) {
      r = l[i]; p = poolOf(r); p.seen = now;
      if (p.ox + p.x0 > cam.x + vw || p.oy + p.y0 > cam.y + vh || p.ox + p.x0 + p.w < cam.x || p.oy + p.y0 + p.h < cam.y) continue;
      f = 1 - r[6] / Math.max(0.1, r[7]); st = f < 0.12 ? 0 : (f < 0.62 ? 1 : (f < 0.84 ? 2 : 3));
      g.drawImage(poolImg(p, st, Math.floor(now * (st === 1 ? 5 : 3)) & 1), p.ox + p.x0, p.oy + p.y0);
    }
  }

  // ---------------------------------------------------------------- 地面那一層：毒液、掉在地上的鱗片
  function drawGround(g, cam, now) {
    var i, dr, f;
    g.globalAlpha = 1;
    if (Net().vp && Net().vp.length) drawPools(g, cam, now);
    for (i = 0; i < drops.length; i++) { dr = drops[i]; f = dr.t / dr.dur; if (f > 0.82 && Math.floor(dr.t * 14) & 1) continue; g.drawImage(dropImg(dr.k), dr.x - 3, dr.y - 2); }
  }
  // 每一隻的身體：在所有人的下面（屍體、地上的東西的上面）
  function drawBodies(g, cam, now, ents, vis) {
    var i, e, v, Bd, n, Bk, c, vw = view().w, vh = view().h;
    g.globalAlpha = 1;
    for (i = 0; i < ents.length; i++) {
      e = ents[i]; if (!e.alive) continue; c = C.at(e.ch); if (!isWyrm(c)) continue; v = vis && vis[e.id]; if (!v) continue;
      if (e.x < cam.x - 150 || e.y < cam.y - 150 || e.x > cam.x + vw + 150 || e.y > cam.y + vh + 150) continue;
      n = layout(e, v, now); if (!n) continue;
      Bk = PA.Sprites.wyrmBody(c.idx); Bd = bodies[e.id];
      curB = Bd; curNow = now; curWave = c.dragonscale ? c.dragonscale.wave : 0.12;
      if ((e.fl & FL.INVULN) && (Math.floor(now * 12) & 1)) g.globalAlpha = 0.45;
      paint(g, Bk, e.x, e.y, Bd.disp, Bd.ang, n, liveVar);
      g.globalAlpha = 1;
    }
    lastNow = now;
  }

  // 人的底下：踩在毒液上（自己才知道）
  function under(g, e, v, now, x, y, ch, p, dir) {
    var vn = e.me && Net().me ? Net().me.vn : null, i, k;
    if (vn && vn[1] > 0) { k = Math.floor(now * 6); for (i = 0; i < 4; i++) { g.fillStyle = (i + k) & 1 ? V[4] : V[2]; g.fillRect(Math.round(x - 6 + i * 4 + ((k + i) % 3) - 1), Math.round(y + 6 + ((i * 2 + k) % 3)), 2, 1); } }
  }
  /*
   * 蓋在人身上的：中毒（一顆一顆往上冒的綠泡泡，任何角色）、「免疫」之後頭上亮一下的鱗片、皮行者多看一眼的眼睛、翻過身體的那一下
   */
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var m = marks[e.id], vn = e.me && Net().me ? Net().me.vn : null, i, f, a, k, top = y - (liftH || 8) - (ch && ch.tall ? 13 : 9), ven = (m && now < m.vn) || (vn && vn[0] > 0);
    if (vn && vn[2] > 0 && vn[3] > 0) {                       // 往身體上擠（自己才知道）：身邊一圈，擠了多久就亮多少格，滿了就翻過去
      k = clamp01(vn[2] / vn[3]);
      for (i = 0; i < 20; i++) { a = -Math.PI / 2 + i / 20 * TAU; g.fillStyle = '#14121c'; g.fillRect(Math.round(x + Math.cos(a) * 15) - 1, Math.round(y + 2 + Math.sin(a) * 11) - 1, 3, 3); }
      for (i = 0; i < 20; i++) { a = -Math.PI / 2 + i / 20 * TAU; g.fillStyle = i / 20 < k ? (Math.floor(now * 10) & 1 ? B[3] : B[2]) : '#4a4852'; g.fillRect(Math.round(x + Math.cos(a) * 15), Math.round(y + 2 + Math.sin(a) * 11), 1, 1); }
    }
    if (ven && e.alive) for (i = 0; i < 3; i++) { f = (now * 1.3 + i * 0.37 + (e.id % 5) * 0.11) % 1; mid(g, bubImg(f < 0.55 ? 0 : (f < 0.85 ? 1 : 2)), x + [-6, 5, -1][i] + Math.round(Math.sin(now * 5 + i) * 1.2), y + 3 - f * 15 - (ch && ch.up ? ch.up : 0)); }
    if (m && now - m.pk >= 0 && now - m.pk < 0.9) mid(g, m.pkK ? noImg() : eyeImg(now - m.pk > 0.6 ? 1 : 0), x, top - 6);
    if (m && now - m.ov >= 0 && now - m.ov < 0.3) { f = (now - m.ov) / 0.3; for (i = -1; i <= 1; i += 2) { g.fillStyle = B[2]; g.fillRect(Math.round(x + i * (7 + f * 5)), Math.round(y + 4 - Math.sin(f * Math.PI) * 5), 2, 1); } }
  }
  // 頭上的血條旁邊：龍鱗的量（敵我都看得到）。(x, y) = 血條的基準點（render.js 的 drawBars）
  function bars(g, e, x, y, now) {
    var r = rowOf(e.id); if (!r || !(r[2] > 0)) return;
    var Bd = bodies[e.id], w = Math.max(r[1] > 0 ? 1 : 0, Math.round(6 * r[1] / r[2])), fresh = Bd && now - Bd.grow >= 0 && now - Bd.grow < 1 && (Math.floor(now * 10) & 1), gone = !(r[1] > 0);
    g.fillStyle = '#14121c'; g.fillRect(x + 8, y - 15, 8, 6); g.fillRect(x + 9, y - 9, 6, 1); g.fillRect(x + 11, y - 8, 2, 1);      // 一片鱗片的形狀
    g.fillStyle = gone ? '#3a3f36' : '#26302a'; g.fillRect(x + 9, y - 14, 6, 4); g.fillRect(x + 10, y - 10, 4, 1);
    if (gone) { g.fillStyle = S[1]; g.fillRect(x + 11, y - 13, 1, 1); g.fillRect(x + 12, y - 12, 1, 1); g.fillRect(x + 11, y - 11, 1, 1); return; }      // 碎了：一道裂痕
    g.fillStyle = fresh ? '#ffffff' : G[3]; g.fillRect(x + 9, y - 14, w, 4); if (w > 1) g.fillRect(x + 10, y - 10, Math.min(4, w - 1), 1);
    g.fillStyle = fresh ? '#ffffff' : G[4]; g.fillRect(x + 9, y - 14, w, 1);
  }

  // ---------------------------------------------------------------- 蓋在所有人上面的：毒霧、飄的小東西
  function breath(g, s) {
    // 毒霧：先很快地噴到底，再慢慢散開、一格一格變稀（每一團各自的方向、速度、大小是固定的，照時間換成越來越稀的那一格）
    var f = s.t / s.dur, n = s.n, i, a, sp, k, d, st, sz, NR = s.ray.length, ri, lim;
    for (i = 0; i < n; i++) {
      a = (hash(i, s.seed) - 0.5) * 2; sp = 0.35 + 0.65 * hash(i, s.seed + 3); k = s.t - hash(i, s.seed + 5) * 0.12; if (k < 0) continue;
      d = s.len * sp * (1 - Math.exp(-k * 9)) + k * 7 * sp; ri = Math.round((a + 1) / 2 * (NR - 1)); lim = s.ray[ri] - 2; if (d > lim) d = lim;
      if (d < 6) continue;
      st = Math.min(4, Math.floor(f * 5 + hash(i, s.seed + 9) * 0.9)); sz = d < s.len * 0.3 ? 0 : (hash(i, s.seed + 11) < 0.5 ? 1 : 2);
      a = s.a + a * s.half * (0.9 + k * 0.08);
      mid(g, puffImg(sz, st, i % 3), s.x + Math.cos(a) * d + Math.sin(k * 2 + i) * 1.5, s.y + Math.sin(a) * d - k * 2);
    }
  }
  function drawTop(g, cam, now, ents) {
    var i, s, m, f; g.globalAlpha = 1;
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.t < 0) continue; if (s.k === 'breath') breath(g, s); }
    for (i = 0; i < bits.length; i++) {
      m = bits[i]; if (m.t < 0) continue; f = m.t / m.dur; if (f > 0.8 && Math.floor(m.t * 24) & 1) continue;
      if (m.k === 'shard') mid(g, shardImg(m.f0 + Math.floor(m.t * m.spin)), m.x, m.y);
      else if (m.k === 'bub') mid(g, bubImg(f < 0.5 ? 0 : (f < 0.85 ? 1 : 2)), m.x, m.y);
      else if (m.k === 'dust') mid(g, dustImg(f < 0.35 ? 0 : (f < 0.7 ? 1 : 2)), m.x, m.y);
      else { g.fillStyle = m.c; g.fillRect(Math.round(m.x), Math.round(m.y), m.s, m.s); }
    }
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t, ents) {
    var i, m, k; api.now = t; if (dt <= 0) return;
    for (i = bits.length - 1; i >= 0; i--) {
      m = bits[i]; m.t += dt; if (m.t >= m.dur) { if (m.land) drop(m.x, m.y); bits.splice(i, 1); continue; } if (m.t < 0) continue;
      m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-m.drag * dt); m.vy = m.vy * Math.exp(-m.drag * dt) + m.g * dt;
    }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    for (i = drops.length - 1; i >= 0; i--) { drops[i].t += dt; if (drops[i].t >= drops[i].dur) drops.splice(i, 1); }
    if (t - (said.gc || 0) > 1) {                           // 用不到的東西收掉：離開的人、乾掉的毒液
      said.gc = t;
      for (k in pools) if (t - pools[k].seen > 1) delete pools[k];
      for (k in bodies) if (t - bodies[k].at > 5) delete bodies[k];
      for (k in marks) { m = marks[k]; if (t > m.vn && t - m.im > 2 && t - m.pk > 2 && t - m.ov > 2) delete marks[k]; }
    }
  }
  function marked(e, ch) { return !!(ch && ch.wyrm) || !!marks[e.id] || !!(e.me && Net().me && Net().me.vn); }
  function ambient(e, v, t, cdef) {
    if (!isWyrm(cdef) || !e.alive) return;
    if (e.act === ACT.AIR || !v.moving || t - (v.wyA || 0) < 0.3) return;          // 爬行：前爪扒起來的一點塵土
    v.wyA = t; var s = (Math.floor(t / 0.3) & 1) ? 1 : -1; bit(e.x + Math.cos(e.aim) * 4 - Math.sin(e.aim) * 12 * s, e.y + Math.sin(e.aim) * 4 + Math.cos(e.aim) * 12 * s + 2, rnd(-8, 8), -8, 0.3, { k: 'dust' });
  }

  // ---------------------------------------------------------------- 出手
  // sw 事件（前搖開始）：聲音
  function onSwing(id, p, w, step, t, ctx) {
    if (ctx.quiet || !p) return; var st = w.chain ? w.chain[step] : null, S0 = Audio(), me = id === ctx.me;
    if (S0) S0.play(w.breath ? 'wyrminhale' : (st && st.tail ? 'wyrmtail' : 'wyrmclaw'), p.x, p.y, w.windup, me ? 0.9 : 0.6);
  }
  // 判定開始的那一刻（game.js 的 swingBody）：爪痕、尾掃的一圈塵土。r = 這一下打多遠
  function swing(e, v, r, sw, step) {
    var X = FX(), a = e.aim, pid = e.id, follow = function () { for (var i = 0, l = PA.Game.state.ents; i < l.length; i++) if (l[i].id === pid) return l[i]; return null; }, i, half, side;
    if (sw.breath) return;                                  // 毒液吐息的霧在 lwp 事件
    if (step && step.tail) {
      r += step.range || 0;
      X.arc(follow, a + Math.PI / 4, a + Math.PI * 1.75, r - 4, sw.active + 0.16, B[1], 3, { th: 7, t: 0.6 });
      X.arc(follow, a + Math.PI / 4, a + Math.PI * 1.75, r - 12, sw.active + 0.12, G[3], 2, null);
      X.ring(e.x, e.y, 18, r, 0.3, D[2]); X.ring(e.x, e.y, 10, r * 0.7, 0.24, D[1]);
      for (i = 0; i < (low() ? 8 : 16); i++) { var da = a + Math.PI / 4 + (i + 0.5) / 16 * Math.PI * 1.5, rr = r * rnd(0.7, 1); bit(e.x + Math.cos(da) * rr, e.y + Math.sin(da) * rr, Math.cos(da) * rnd(30, 70), Math.sin(da) * rnd(30, 70) - 10, rnd(0.4, 0.7), { k: 'dust', drag: 3, wait: i * 0.008 }); }
      RS.add('ring', { x: e.x, y: e.y, r: r * 0.92, th: 9, m: 'dust', at: 0.14, t: 0.9 });
      X.dust(e.x, e.y + 4, 6, 60);
      var me = PA.Game.state.selfEnt, d = me ? Math.hypot(me.x - e.x, me.y - e.y) : 999;      // 周圍的人畫面震動
      if (d < r + 60) X.shake(e.me ? 3.5 : 5, 0.26);
      return;
    }
    half = sw.arc * Math.PI / 360; side = step && step.left ? -1 : 1;
    for (i = 0; i < 3; i++) X.arc(follow, a + side * (half + (i - 1) * 0.07), a - side * (half - (i - 1) * 0.07), r + 2 - i * 8, sw.active + 0.1, i === 0 ? B[2] : (i === 1 ? B[1] : G[3]), i === 0 ? 3 : 2, i === 0 ? { s: 'claw', th: 3.5, gap: 8, t: 0.45 } : null);
    RS.mark('claw', { x: e.x, y: e.y, r: r - 2, a: a, half: half * 0.82, th: 3.2, gap: 8, m: 'stone', t: 5 });      // 地面留下三道深痕
    X.sparks(e.x + Math.cos(a) * (r - 6), e.y + Math.sin(a) * (r - 6), a + side * 1.2, 4, D[2]);
    if (e.me) X.shake(1.2, 0.1);
  }
  // 他打中人：kind = 'claw' 前爪、'tail' 尾掃、'breath' 吐息、'venom' 中毒的一跳
  function onHit(kind, x, y, dir, dmg, fin, mine, onMe) {
    var X = FX(), S0 = Audio(), i;
    if (kind === 'venom') { for (i = 0; i < 2; i++) bit(x + rnd(-5, 5), y + rnd(-6, 2), rnd(-6, 6), -22, 0.5, { k: 'bub' }); if (onMe && S0) S0.play('venomtick', x, y, undefined, 0.5); return; }
    if (kind === 'breath') {
      for (i = 0; i < 6; i++) bit(x + rnd(-6, 6), y + rnd(-6, 4), Math.cos(dir) * rnd(10, 50) + rnd(-20, 20), Math.sin(dir) * rnd(10, 50) - 14, rnd(0.4, 0.7), { k: i & 1 ? 'bub' : 'pt', c: V[4], s: 2 });
      X.blood(x, y, dir, 0.5, false); if (S0) S0.play('venomhit', x, y, undefined, mine ? 0.8 : 0.5); X.strike(0, x, y, dir, mine, { onMe: onMe, col: V[4], soft: 1 }); if (mine) X.shake(1.4, 0.12);
      RS.add('cone', { x: x, y: y, r: 22, a: dir, half: 0.7, m: 'venom', at: 0.06, t: 0.7 }); return;
    }
    X.blood(x, y, dir, Math.min(2.4, dmg / 22), true); X.impact(x, y, dir, kind === 'tail' ? 1.8 : 1.1);
    if (kind === 'tail') { X.ring(x, y, 3, 22, 0.24, B[2]); if (S0) S0.play('dashhit', x, y, undefined, mine ? 0.9 : 0.5); X.strike(2, x, y, dir, mine, { onMe: onMe, col: B[2] }); if (mine) X.shake(5, 0.24); RS.add('cone', { x: x, y: y, r: 30, a: dir, half: 0.6, m: 'dust', at: 0.06, t: 0.6 }); }
    else { for (i = -1; i <= 1; i++) X.sparks(x - Math.sin(dir) * i * 3, y + Math.cos(dir) * i * 3, dir, 2, B[2]); if (S0) S0.play('wyrmrip', x, y, undefined, mine ? 0.9 : 0.5); X.strike(1, x, y, dir, mine, { onMe: onMe, col: B[2] }); if (mine) X.shake(2.6, 0.14); }
  }
  // 挨打的是林德蠕龍：沒有打在龍鱗上的那一下是打在肉上的聲音（打在龍鱗上的在 lws 事件）。ctx.me = 自己的編號
  function onHurt(id, x, y, dir, dmg, t, ctx) {
    if (id === ctx.me) myHurt = t; if (ctx.quiet) return;
    var Bd = bodies[id]; if (Bd && t - (Bd.stone || -9) < 0.06) return;      // 這一下已經敲在龍鱗上了
    if (t - ((Bd && Bd.flesh) || -9) < 0.07) return; if (Bd) Bd.flesh = t;
    if (Audio()) Audio().play('wyrmflesh', x, y, dmg, id === ctx.me ? 0.9 : 0.55);
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, id = e[1], me = id === ctx.me, H = ctx.HUD, p, Bd, i, n, c, DS = it().dragonscale, m;
    switch (e[0]) {
      case 'lws':                                           // 打在龍鱗上：像敲在石頭上
        Bd = bodyRec(id); if (me) myHurt = t; if (q) return;
        if (t - (Bd.stone || -9) > 0.05) { Bd.stone = t; chips(e[4], e[5], rnd(0, TAU), 4); if (S0) S0.play('wyrmstone', e[4], e[5], e[2], me ? 0.9 : 0.6); X.ring(e[4], e[5], 1, 7, 0.12, G[4]); }
        Bd.took = (t - (Bd.tookT || -9) < 0.3 ? Bd.took || 0 : 0) + e[2]; Bd.tookT = t;
        if (e[2] >= 1 && t - (Bd.numT || -9) > 0.25) { Bd.numT = t; X.dmg(e[4] + 6, e[5] - 4, '鱗 ' + Math.round(Bd.took), G[4], 0.8); Bd.took = 0; }
        return;
      case 'lwb':                                           // 整片剝落：每一節都噴出鱗片，落在地上留幾秒
        Bd = bodyRec(id); Bd.broke = t; Bd.sc = 0; if (me) { myHurt = t; H.toast(DS.name + '碎了：減傷剩 ' + Math.round(it().dragonkin.taken * 100) + '%，移速恢復', S[1], 'tier'); }
        if (q) return; p = ctx.entOf(id); n = Bd.has ? Bd.n : 0;
        shards(e[2], e[3], 7, 150, true); for (i = 0; i < n; i++) shards(Bd.disp[i * 2], Bd.disp[i * 2 + 1], i < 5 ? 4 : 2, 120, true);
        X.ring(e[2], e[3], 4, 30, 0.26, G[4]); X.ring(e[2], e[3], 2, 18, 0.2, '#ffffff'); if (S0) S0.play('wyrmcrack', e[2], e[3], undefined, me ? 1 : 0.75); if (me) X.shake(3, 0.2);
        RS.add('burst', { x: e[2], y: e[3], r: 22, m: 'wyrmscale', at: 0.12, t: 0.8 });
        return;
      case 'lwg':                                           // 長回來：從頭到尾一節一節立起來
        Bd = bodyRec(id); Bd.grow = t; Bd.sc = Bd.max || DS.max; if (me) H.toast(DS.name + '長回來了', G[4]);
        if (q) return; p = ctx.entOf(id); if (p) { X.ring(p.x, p.y, 6, 20, 0.3, G[4]); if (S0) S0.play('wyrmgrow', p.x, p.y, 9, me ? 0.9 : 0.6); }
        return;
      case 'lwi':                                           // 免疫：頭上閃一下
        mark(id).im = t; if (q) return; p = ctx.entOf(id); if (!p) return;
        X.number(p.x, p.y - 20, '免疫', B[2], 0.8); X.ring(p.x, p.y, 8, 15, 0.2, B[1]); if (S0) S0.play('wyrmimmune', p.x, p.y, undefined, me ? 0.6 : 0.4);
        return;
      case 'lwp':                                           // 噴出毒液吐息：深綠色的毒霧，散得慢
        if (q) return; n = e[6] * Math.PI / 360;
        shot('breath', e[2] + Math.cos(e[4]) * 12, e[3] + Math.sin(e[4]) * 12, 1.9, { a: e[4], len: Math.max(8, e[5] - 12), half: n, n: low() ? 16 : 30, seed: (e[2] * 7 + e[3] * 13) | 0, ray: rays(e[2], e[3], e[4], e[5], n) });
        if (S0) S0.play('wyrmbreath', e[2], e[3], undefined, me ? 1 : 0.75);
        return;
      case 'lwv':                                           // 中毒
        mark(id).vn = t + e[2];
        if (me && t - (said.vn || -9) > 5) { said.vn = t; c = WP[PA.weaponConfig.index.venombreath]; H.toast('中毒：' + e[2] + ' 秒共 ' + (c && c.breath ? c.breath.poison : 15) + ' 傷害', V[4]); }
        return;
      case 'lwo':                                           // 翻過身體
        mark(id).ov = t; if (me) H.toast('翻過去了', B[2]);
        if (q) return; p = ctx.entOf(id); if (p) { for (i = 0; i < 4; i++) bit(p.x + rnd(-6, 6), p.y + 5, rnd(-20, 20), -12, 0.34, { k: 'dust' }); if (S0) S0.play('wyrmover', p.x, p.y, undefined, me ? 0.8 : 0.5); }
        return;
      case 'lwk':                                           // 皮行者看了地上的龍鱗一眼；e[4] = 1：想剝他的皮，穿不起來
        m = mark(id); m.pk = t; m.pkK = e[4] ? 1 : 0;
        if (me && e[4]) H.toast('龍皮太長了，穿不起來', S[1]);
        return;
      case 'lwx':                                           // 歌利亞想把他擲出去：太長了
        if (me) H.toast('太長了：' + it().name + '擲不出去', '#c9c6d2'); else if (e[2] === ctx.me) H.toast('太長了，他擲不動你', '#c9c6d2');
        if (!q && S0 && (me || e[2] === ctx.me)) { p = ctx.entOf(id); if (p) S0.play('phmiss', p.x, p.y, undefined, 0.6); }
        return;
    }
  }

  // ---------------------------------------------------------------- 倒下：身體從尾巴開始一節一節癱下來，頭最後才落地
  // die 事件（game.js）：把倒下那一刻每一節的位置記在屍體上
  function onDeath(c, id, ent, t) {
    var Bd = bodies[id], n = Bd && Bd.has ? Bd.n : 0, i;
    c.wy = { seg: new Float32Array(14), ang: new Float32Array(8), n: n, bare: !(Bd && Bd.sc > 0), thud: -1, head: false };
    for (i = 0; i < n * 2; i++) c.wy.seg[i] = Bd.disp[i]; for (i = 0; i < 8; i++) c.wy.ang[i] = Bd ? Bd.ang[i] : 0;
    if (Bd) Bd.has = false;
  }
  var STEP = 0.1, HEAD_AT = 0.86;
  function corpse(g, c, now, ch) {
    if (!ch || !ch.wyrm) return false; g.globalAlpha = 1;
    var a = now - c.t, W0 = c.wy, n = W0 ? W0.n : 0, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, bare = W0 ? W0.bare : false, cell = ch.cell, p, k, f, Bk, gone;
    // 第 i 節在 (n − 1 − i) × STEP 秒的時候癱下來（尾巴先）；5 秒後從尾巴開始一節一節不見
    gone = a > 5 ? Math.floor((a - 5) / 0.1) : 0;
    if (n) {
      Bk = PA.Sprites.wyrmBody(PA.CHARACTERS.at(c.ch || 0).idx);
      k = Math.min(n, Math.floor(a / STEP));                // 已經癱下來幾節（從尾巴數）
      if (k > W0.thud && k <= n) { W0.thud = k; if (seen(c.x, c.y, 120)) { var ti = Math.max(0, n - k); bit(W0.seg[ti * 2] + rnd(-3, 3), W0.seg[ti * 2 + 1] + 3, rnd(-10, 10), -10, 0.3, { k: 'dust' }); if (Audio() && k > 0) Audio().play('wyrmthud', W0.seg[ti * 2], W0.seg[ti * 2 + 1], k, 0.5); } }
      paint(g, Bk, c.x, c.y, W0.seg, W0.ang, n, function (i) {
        if (i < 0) return gone > n ? -1 : (a >= n * STEP ? (bare ? MD.VAR.LIMPBARE : MD.VAR.LIMP) : (bare ? MD.VAR.BARE : MD.VAR.SCALE));
        if (gone > n - 1 - i) return -1;
        return a >= (n - 1 - i) * STEP ? (bare ? MD.VAR.LIMPBARE : MD.VAR.LIMP) : (bare ? MD.VAR.BARE : MD.VAR.SCALE);
      });
    }
    if (a >= HEAD_AT && W0 && !W0.head) { W0.head = true; if (seen(c.x, c.y, 60)) { FX().dust(c.x, c.y + 4, 6, 50); if (Audio()) Audio().play('wyrmfall', c.x, c.y, undefined, 0.8); } }
    p = MD.pick({ fall: a < HEAD_AT ? 0 : a - HEAD_AT + 0.16, bare: bare });
    if (gone <= n + 1) { g.drawImage(ch.sheet, p * cell, dir * cell, cell, cell, Math.round(c.x) - ch.ax, Math.round(c.y) - ch.ay, cell, cell); return true; }
    f = gone - n - 2; if (f > 7) return true;                // 頭最後散掉：一格一格剝落
    g.drawImage(img('go' + dir + ',' + p + ',' + f, cell, cell, function (gg) { var X, Y, im, d; gg.drawImage(ch.sheet, p * cell, dir * cell, cell, cell, 0, 0, cell, cell); im = gg.getImageData(0, 0, cell, cell); d = im.data; for (Y = 0; Y < cell; Y++) for (X = 0; X < cell; X++) if (hash(X >> 1, Y >> 1) < (f + 1) / 8) d[(Y * cell + X) * 4 + 3] = 0; gg.clearRect(0, 0, cell, cell); gg.putImageData(im, 0, 0); }), Math.round(c.x) - ch.ax, Math.round(c.y) - ch.ay);
    return true;
  }

  // ---------------------------------------------------------------- HUD 要的東西
  // { on 自己是林德蠕龍, sc 龍鱗, max, regen 大約幾秒後長回來（0 = 不知道或不用）, venom 中毒還剩幾秒, slow 踩在毒液上的緩速 %, sq 往身體上擠了幾秒, sqAll 要幾秒, over 翻過去還剩幾秒 }
  function hudOf(mm, now) {
    var r = rowOf(Net().myId), vn = mm && mm.vn, on = !!r && r[2] > 0; if (!on && !vn) return null;
    var DS = it().dragonscale, t = now === undefined ? api.now : now;
    return { on: on, sc: on ? r[1] : 0, max: on ? r[2] : 0, regen: on && r[1] < r[2] ? (mm && mm.dr !== undefined ? mm.dr : Math.max(0, DS.regen - (t - myHurt))) : 0, venom: vn ? vn[0] : 0, slow: vn ? vn[1] : 0, sq: vn ? vn[2] : 0, sqAll: vn ? vn[3] : 0, over: vn ? vn[4] : 0 };
  }
  function reset() { bits.length = 0; shots.length = 0; drops.length = 0; bodies = {}; marks = {}; pools = {}; said = {}; myHurt = -99; }

  function guard(name, fn, dflt, draws) { return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[林德蠕龍] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  var api = { isWyrm: isWyrm, lift: lift, rowOf: rowOf, resample: resample, puffImg: puffImg, debug: { calls: calls, errors: errSeen, bodies: function () { return bodies; }, marks: function () { return marks; }, get bits() { return bits.length; }, get shots() { return shots.length; }, get drops() { return drops.length; }, get made() { return made; }, get baked() { return baked; }, get pools() { return Object.keys(pools).length; } } };
  api.pose = guard('pose', pose, -1); api.marked = guard('marked', marked, false); api.under = guard('under', under, undefined, true); api.over = guard('over', over, undefined, true); api.bars = guard('bars', bars, undefined, true);
  api.drawGround = guard('drawGround', drawGround, undefined, true); api.drawBodies = guard('drawBodies', drawBodies, undefined, true); api.drawTop = guard('drawTop', drawTop, undefined, true);
  api.update = guard('update', update); api.ambient = guard('ambient', ambient); api.onHit = guard('onHit', onHit); api.onHurt = guard('onHurt', onHurt); api.onSwing = guard('onSwing', onSwing); api.swing = guard('swing', swing); api.onEvent = guard('onEvent', onEvent);
  api.onDeath = guard('onDeath', onDeath); api.corpse = guard('corpse', corpse, false, true); api.hudOf = guard('hudOf', hudOf, null); api.reset = reset; api.now = 0;
  PA.WyrmFX = api;
})();
