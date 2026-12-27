/*
 * PIXEL ARENA - 角色「魅魔」的畫面（V0.12）：姿勢與型態、尾鞭、巨口、魅惑、六個技能、升階變身、換技能組
 *
 * 伺服器的事件、快照格式寫在 server/succubus.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 每個人身上的狀態（魅惑、卑賤之物、俯首、被奪取、慾望幾層、貪求第幾階、高貴的品格、奪取的加成、香霧）在快照另外的 sx 清單，
 * net.js 放在每個人的 e.lx（位元見 shared/characters.js 的 LURE）。角色圖是另一個檔 public/js/lilim.js（PA.Lilim）：這裡只把狀態交給
 * PA.Lilim.pick() 換成姿勢編號；那個檔不在（或還沒有 pick，或 sprites.js 給的圖集沒有帶 info）時 pose() 回 -1，render.js 就照一般高個子角色的姿勢畫。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Allure：
 *   render.js   tallPose() → pose()；liftOf() → lift()；floatOf() → floatH()（第二型態離地漂浮）；drawPlayer() 畫人之前 under()、之後 over()；
 *               draw() 的地面層 drawGround()（深淵、香霧、龜裂、落點預警）、最上層 drawTop()
 *   effects.js  巨口子彈 → maw()
 *   game.js     cs 事件 → onSkill()；crv / stl / chm / chx / lch / abj / bow / env / dsr / dsx / kis / pit 事件 → onEvent()；st 事件 → onSwap()；
 *               shot / be 事件 → muzzle() / mawEnd()；onHit() → onHit()；swingFx() → swing()；die → onDeath()；updateVis() → ambient()；
 *               每一幀 update()；resetWorld → reset()
 *
 * 畫法（V0.9.6 的規矩：大的、留在場上的東西不要每一幀一格一格重畫）：
 *   - 粒子是自己的一小池（最多 PMAX 顆）：光點一顆一次 fillRect；愛心、黑羽、唇印、王冠、巨口是先畫好的小圖，一顆一次 drawImage；
 *   - 深淵（底、旋臂兩層）、香霧是第一次要畫的時候照半徑算好存起來（ImageData），之後每一幀只是轉著貼兩三次；
 *   - 地面的龜裂是地面痕跡（residue.js，V0.31）；
 *   - 鞭痕、衝擊波、預警圈、光束、影手用畫布的圓弧和線。
 * 每個進入點都包了 guard()：出錯只記一次、不往外丟，畫布的狀態還回去——特效壞了也不會讓畫面停住。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, LB = C.lure, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  var RS = PA.Residue;                                  // 停留與殘留（V0.31）：材質 'allure' 粉紫煙霧，第二套每一招用自己的主色
  // 從魅魔指向目標的那一道（傲慢、嫉妒）：光收掉之後留在地上
  function streak(p, x, y, th, m, at, t) { if (!p) return; var L = Math.hypot(x - p.x, y - p.y); if (L > 24) RS.add('thrust', { x: p.x, y: p.y, r: L, a: Math.atan2(y - p.y, x - p.x), th: th, m: m, at: at, t: t }); }
  // 第一套（誘惑）：粉紅、玫紅；深淵：粉紫；第二套每一招自己的主色：傲慢暗金、暴怒猩紅、嫉妒墨綠；巨口：暗紫；黑羽
  var PK = ['#3a0f2a', '#8c1f5a', '#d63b84', '#ff6fb5', '#ffb3d9', '#fff0f8'];
  var VIO = ['#14081f', '#4a1a6b', '#8a3cc8', '#c85cff', '#e9b8ff'];
  var GLD = ['#3a2a08', '#7a5a14', '#c9a23a', '#f2d06a', '#fff4c0'];
  var RED = ['#2a0508', '#7a0c16', '#e0182d', '#ff5a5f', '#ffd0d6'];
  var GRN = ['#06140e', '#0f3a26', '#1f6b4a', '#3fae7a', '#a8f0c8'];
  var ABJ = ['#3a0714', '#7a0c2a', '#b0306a'];
  var KIND_COL = { kiss: PK[3], abyss: VIO[3], haze: PK[4], pride: GLD[3], wrath: RED[3], envy: GRN[3] };
  var KINDS = { kiss: 1, abyss: 1, haze: 1, pride: 1, wrath: 1, envy: 1 };
  var CAST = { kiss: 0.36, abyss: 0.42, pride: 0.4, envy: 0.5, maw: 0.24, swap: 0.4, stage: 0.8 };      // 短動作各播多久（秒）

  var PMAX = 240, parts = [], pN = 0;
  var arcs = [], waves = [], beams = [], arms = [], kisses = [], warns = [], pops = [], streams = [];
  var glyphs = {}, pitImg = {}, hazeImg = {}, glowImg = null, errSeen = {}, calls = {};
  var pitMoteT = 0, edgeK = 0, PS = { form: 1, set: 0, t: 0, moving: false, swing: null, cast: null, charge: null, air: null }, PSW = { step: 0, k: 0 }, PCA = { kind: '', k: 0 };

  function seen(x, y) { var f = FX(); return f && f.seen ? f.seen(x, y) : true; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function colorOf(kind) { return KIND_COL[kind] || PK[3]; }
  function stageOf(lx) { return ((lx || 0) >> LB.STAGE_SHIFT) & LB.STAGE_MASK; }
  function desireOf(lx) { return ((lx || 0) >> LB.DESIRE_SHIFT) & LB.DESIRE_MASK; }
  // 第二型態：被動 craving 升到有 form 的那一階，或「高貴的品格」生效中
  function form2(e, cdef) { return !!cdef && !!cdef.craving && (!!((e.lx || 0) & LB.NOBLE) || !!C.cravingMods(cdef.craving, stageOf(e.lx)).form); }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }

  // ---------------------------------------------------------------- 先畫好的小圖（第一次用到才畫）
  // 每一張：幾列字串 + 這個字元是什麼顏色。同一張圖可以有好幾種配色（variant）
  var DEF = {
    h3: ['a.a', 'aaa', '.a.'],
    h5: ['.a.a.', 'abaaa', 'aaaaa', '.aaa.', '..a..'],
    h7: ['.aa.aa.', 'abbaaaa', 'abaaaaa', '.aaaaa.', '..aaa..', '...a...'],
    h9: ['.aaa.aaa.', 'abbaaaaaa', 'abaaaaaaa', 'aaaaaaaaa', '.aaaaaaa.', '..aaaaa..', '...aaa...', '....a....'],
    lip: ['.aa...aa.', 'aabaaabaa', 'aaaaaaaaa', '.kkkkkkk.', '.aaaaaaa.', '..aaaaa..'],
    fe: ['.k.', 'kpk', 'kpk', 'kkk', 'kpk', '.k.', '.k.', '.p.'],
    cr: ['a...a...a', 'ab.aba.ba', 'abaabaaba', 'aaaaaaaaa', 'adadadada', 'kkkkkkkkk'],
    hand: ['..kkk....', '.kggkkkk.', 'kgGGggggk', 'kgGGGkkk.', 'kgGGGgggk', 'kgGGGkkk.', 'kgGGggggk', '.kggkkkk.', '..kkk....'],
    mawO: ['....kkkkkk......', '..kkLLLLLLkk....', '.kLLPPePPPPPkk..', 'kLPPPPPPPPPPPPk.', 'kPPmmwPwPwPwPwk.', 'kPm...w.w.w.w...', 'kPm.............',
      'kPm...w.w.w.w...', 'kPPmmwPwPwPwPwk.', 'kPPPPPPPPPPPPPk.', '.kPPPPPPPPPPkk..', '..kkPPPPPPkk....', '....kkkkkk......'],
    mawC: ['................', '....kkkkkk......', '..kkLLLLLLkk....', '.kLLPPePPPPPkk..', 'kLPPPPPPPPPPPPk.', 'kPPPwPwPwPwPwPk.', 'kPmwPwPwPwPwPwk.',
      'kPPPwPwPwPwPwPk.', 'kPPPPPPPPPPPPPk.', '.kPPPPPPPPPPkk..', '..kkPPPPPPkk....', '....kkkkkk......', '................']
  };
  var PAL = {
    p: { a: PK[3], b: PK[5] },                           // 粉紅
    r: { a: PK[2], b: PK[4] },                           // 玫紅
    w: { a: PK[5], b: '#ffffff' },                       // 亮白（閃一下）
    d: { a: '#5a2a4a', b: '#7a3a62' },                   // 還沒亮的那一格（慾望層數）
    lip: { a: '#e0245e', b: '#ff9cc2', k: '#7a0c3a' },
    fe: { k: '#14121c', p: '#5b3a8a' },
    cr: { a: GLD[2], b: GLD[4], d: GLD[1], k: GLD[0] },
    hand: { k: GRN[0], g: GRN[2], G: GRN[1] },
    maw: { k: '#14081f', P: '#5a2390', L: '#a04ce0', m: '#2a0b3d', w: '#f4f4ec', e: '#ff6fe0' }
  };
  function glyph(name, variant) {
    var key = name + ':' + variant, c = glyphs[key], rows, pal, g, x, y, col;
    if (c) return c;
    rows = DEF[name]; pal = PAL[variant];
    c = mk(rows[0].length, rows.length); g = c.getContext('2d');
    for (y = 0; y < rows.length; y++) for (x = 0; x < rows[y].length; x++) { col = pal[rows[y].charAt(x)]; if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } }
    glyphs[key] = c;
    return c;
  }
  function heartOf(size) { return size >= 9 ? 'h9' : (size >= 7 ? 'h7' : (size >= 5 ? 'h5' : 'h3')); }
  // 一格一格算好的大圖（ImageData）：fn(x, y, o) 把顏色寫進 o = [r, g, b, a]，回傳 false = 透明
  function paint(w, h, fn) {
    var c = mk(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data, o = [0, 0, 0, 0], x, y, i;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (fn(x, y, o)) { i = (y * w + x) * 4; d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3]; }
    g.putImageData(im, 0, 0);
    return c;
  }
  function mix(o, c0, c1, k, a) { o[0] = c0[0] + (c1[0] - c0[0]) * k; o[1] = c0[1] + (c1[1] - c0[1]) * k; o[2] = c0[2] + (c1[2] - c0[2]) * k; o[3] = a; return true; }
  var C_PIT0 = [20, 8, 31], C_PIT1 = [74, 26, 107], C_PIT2 = [138, 60, 200], C_RIM = [200, 92, 255], C_ARM = [233, 184, 255], C_CORE = [255, 111, 224], C_TEN = [16, 6, 26];
  // 深淵（半徑 r）：[底——暗紫的坑、邊緣一圈粉紫、九條往裡伸的暗影, 旋臂——三條往中心捲的光]
  function pitOf(r) {
    var key = r | 0, im = pitImg[key], n;
    if (im) return im;
    n = key * 2 + 1;
    im = pitImg[key] = [
      paint(n, n, function (x, y, o) {
        var dx = x - key, dy = y - key, d = Math.sqrt(dx * dx + dy * dy) / key, a, fr, wd;
        if (d > 1) return false;
        if (d > 0.94) return ((x + y) & 1) && d > 0.975 ? false : mix(o, C_RIM, C_ARM, (d - 0.94) / 0.06, 210);
        if (d > 0.58) {                                    // 邊緣的暗影：像手、像藤蔓，越靠外越粗，歪歪扭扭地往裡伸
          a = Math.atan2(dy, dx) / 6.2832 * 9 + 9; fr = a - Math.floor(a); wd = (d - 0.58) * 0.62;
          if (Math.abs(fr - 0.5 - Math.sin(d * 11 + Math.floor(a) * 2.1) * 0.16) < wd) return mix(o, C_TEN, C_PIT1, d < 0.64 ? 0.5 : 0, 225);
        }
        if (d > 0.8 && ((x + y) & 1)) return false;        // 外圈用棋盤格淡出去
        return d < 0.55 ? mix(o, C_PIT0, C_PIT1, d / 0.55, 205) : mix(o, C_PIT1, C_PIT2, (d - 0.55) / 0.45, 170);
      }),
      paint(n, n, function (x, y, o) {
        var dx = x - key, dy = y - key, d = Math.sqrt(dx * dx + dy * dy) / key, v;
        if (d > 0.9) return false;
        if (d < 0.09) return mix(o, C_CORE, C_ARM, d / 0.09, 230);
        v = Math.sin(3 * Math.atan2(dy, dx) - d * 9);
        if (v < 0.45 || ((x ^ y) & 1 && v < 0.8)) return false;
        return mix(o, C_RIM, C_ARM, (v - 0.45) / 0.55, 60 + 150 * (1 - d));
      })
    ];
    return im;
  }
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], C_HZ0 = [255, 111, 181], C_HZ1 = [255, 179, 217];
  // 香霧（半徑 r）：一片稀稀的粉紅，邊緣濃一點（對手要看得出範圍）
  function hazeOf(r) {
    var key = r | 0, im = hazeImg[key], n;
    if (im) return im;
    n = key * 2 + 1;
    im = hazeImg[key] = paint(n, n, function (x, y, o) {
      var dx = x - key, dy = y - key, d = Math.sqrt(dx * dx + dy * dy) / key, nz, dens, rim;
      if (d > 1) return false;
      nz = Math.sin(x * 0.11 + y * 0.05) * Math.cos(y * 0.13 - x * 0.04) + 0.5 * Math.sin((x + y) * 0.21);
      rim = d > 0.95;
      dens = rim ? 0.62 : (1 - d * d) * 0.26 + 0.14 + nz * 0.13;
      if (dens * 16 <= BAYER[(x & 3) + ((y & 3) << 2)]) return false;
      return mix(o, C_HZ0, C_HZ1, nz > 0.3 ? 1 : 0, rim ? 150 : 84);
    });
    return im;
  }
  // 第二型態腳下的光（離地漂浮：地上一片淡淡的紫，中間一點金）
  function bakeGlow() {
    return paint(41, 29, function (x, y, o) {
      var dx = (x - 20) / 20, dy = (y - 14) / 14, d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1 || (((x + y) & 1) && d > 0.5)) return false;
      o[0] = d < 0.3 ? 242 : 138; o[1] = d < 0.3 ? 192 : 60; o[2] = d < 0.3 ? 55 : 200; o[3] = d < 0.3 ? 46 : 40;
      return true;
    });
  }
  // ---------------------------------------------------------------- 粒子
  // kind：0 往上飄的光點、1 火花（直線飛）、2 愛心（小圖，往上飄、左右晃）、3 黑羽（小圖，慢慢落下）、4 飄落的光點（一閃一閃）、5 往下滴的血
  function spawn(x, y, vx, vy, life, col, size, kind, drag) {
    var p;
    if (pN >= PMAX) return;
    p = parts[pN] || (parts[pN] = {}); pN++;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.age = 0; p.life = life; p.c = col; p.s = size || 1; p.k = kind || 0; p.d = drag || 0; p.ph = Math.random() * 6.28;
  }
  function sparks(x, y, dir, n, speed, spread, pal) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = dir + rnd(-spread, spread), s = speed * rnd(0.4, 1); spawn(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.12, 0.28), pal[2 + (i % 3)], i % 4 === 0 ? 2 : 1, 1, 6); }
  }
  function hearts(x, y, n, speed, size, variant) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.2832, s = speed * rnd(0.4, 1); spawn(x, y, Math.cos(a) * s, Math.sin(a) * s - 14, rnd(0.45, 0.8), variant || (i & 1 ? 'p' : 'r'), size || (i % 3 === 0 ? 7 : 5), 2, 3.5); }
  }
  function feathers(x, y, n, speed) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.2832, s = speed * rnd(0.3, 1); spawn(x, y, Math.cos(a) * s, Math.sin(a) * s - 20, rnd(0.6, 1.1), 'fe', 8, 3, 3); }
  }
  function glitter(x, y, n, r, pal) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.2832, d = Math.random() * r; spawn(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, rnd(-4, 4), rnd(6, 16), rnd(0.5, 1), pal[3 + (i % 2)], 1, 4, 0); }
  }
  function burst(x, y, n, speed, life, pal) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.2832, s = speed * rnd(0.35, 1); spawn(x, y, Math.cos(a) * s, Math.sin(a) * s - 6, life * rnd(0.6, 1), pal[1 + (i % 4)], i % 3 === 0 ? 2 : 1, 1, 4.5); }
  }

  // ---------------------------------------------------------------- 留在畫面上一下子的東西
  function addArc(x, y, a0, a1, r, dur, col, th) { if (arcs.length < 16 && seen(x, y)) arcs.push({ x: x, y: y, a0: a0, a1: a1, r: r, dur: dur, age: 0, c: col, th: th }); }
  function addWave(x, y, r0, r1, dur, col, lw) { if (waves.length < 12 && seen(x, y)) waves.push({ x: x, y: y, r0: r0, r1: r1, dur: dur, age: 0, c: col, lw: lw || 2 }); }
  function addPop(kind, x, y, dur, a, fid) { if (pops.length >= 24) pops.shift(); pops.push({ k: kind, x: x, y: y, age: 0, dur: dur, a: a || 0, fid: fid || 0 }); }
  // 一縷光從 (x0, y0) 流向某個人（tid；人不在畫面上就流向 tx, ty）
  function addStream(x0, y0, tid, tx, ty, pal, n, dur) { if (streams.length >= 12) streams.shift(); streams.push({ x0: x0, y0: y0, tid: tid, tx: tx, ty: ty, age: 0, dur: dur || 0.5, pal: pal, n: n || 7, bend: rnd(-18, 18) }); }
  function expire(a, dt, done) { var w = 0, i, o; for (i = 0; i < a.length; i++) { o = a[i]; o.age += dt; if (o.age < o.dur) a[w++] = o; else if (done) done(o); } a.length = w; }

  // ---------------------------------------------------------------- 姿勢與型態
  function infoOf(ch, dir, p) { if (ch && ch.stand) return ch.frame(dir, p).info || null; return ch && ch.info && ch.info[dir] ? ch.info[dir][p] : null; }
  // info 裡的一個點：[x, y] 或 [[x, y], …] 都接受
  function pt(a, i) { if (!a) return null; if (typeof a[0] === 'number') return i ? null : a; return a[i || 0] && typeof a[i || 0][0] === 'number' ? a[i || 0] : null; }
  function setCast(v, kind, t) { v.alCast = kind; v.alCastT = t; }
  function mvOf(v, now) { if (v.moving) v.alMvT = now; return v.alMvT !== undefined && now - v.alMvT >= 0 && now - v.alMvT < 0.1; }
  // 把這個人現在的狀態交給 PA.Lilim.pick() 換成姿勢編號。角色圖那個檔不在：回 -1（render.js 照一般高個子角色的姿勢）
  function pose(e, v, now, fl, cdef) {
    var L = PA.Lilim, s = PS, sw, st, tot, ct, cd, k, p, sh;
    if (!L || typeof L.pick !== 'function') return -1;
    sh = PA.Sprites && PA.Sprites.char ? PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch) : null;
    if (!sh || !sh.info) return -1;                        // 這個人的圖集不是 PA.Lilim 畫的那一張（沒有帶 info）：姿勢編號對不上，照一般高個子的
    cdef = cdef || C.at(e.ch);
    s.form = form2(e, cdef) ? 2 : 1; s.set = C.setOfBits(cdef, e.ps || 0) ? 1 : 0; s.t = now + (v.idle || 0); s.moving = mvOf(v, now);
    s.swing = null; s.cast = null; s.charge = null; s.air = null;
    sw = W[v.swingW]; st = now - v.swingT;
    if (sw && sw.type === 'melee' && sw.body && st >= 0) { tot = sw.windup + sw.active + 0.16; if (st < tot) { PSW.step = (v.swingStep || 0) % 3; PSW.k = st / tot; s.swing = PSW; } }
    ct = v.alCastT === undefined ? -1 : now - v.alCastT; cd = CAST[v.alCast] || 0;
    if (v.alShotT !== undefined && now - v.alShotT >= 0 && now - v.alShotT < CAST.maw && !(ct >= 0 && ct < now - v.alShotT)) { PCA.kind = 'maw'; PCA.k = (now - v.alShotT) / CAST.maw; s.cast = PCA; }
    else if (cd > 0 && ct >= 0 && ct < cd) { PCA.kind = v.alCast; PCA.k = ct / cd; s.cast = PCA; }
    if (e.act === ACT.CHAR_WIND) { k = C.windSkill(cdef); s.charge = clamp01((now - v.chargeT) / ((k && k.charge) || 1)); }
    if (e.act === ACT.WRATH) s.air = clamp01(v.airK || 0);
    p = L.pick(s);
    return typeof p === 'number' && p >= 0 ? p : -1;
  }
  // 第二型態離地多高（上下輕輕晃；剛變身的半秒慢慢浮起來）。倒地、躍起俯衝時落回地上
  function floatH(e, v, now, cdef) {
    if (!form2(e, cdef) || (e.fl & FL.DOWN) || e.act === ACT.WRATH) return 0;
    var L = PA.Lilim, base = L && typeof L.FLOAT === 'number' ? L.FLOAT : 4;
    var k = v && v.alFormT !== undefined ? clamp01((now - v.alFormT) / 0.5) : 1;
    return Math.max(0, Math.round((base + Math.sin(now * 2.6 + (v ? v.idle : 0) * 3) * 1.3) * k));
  }
  // 血條、名字抬多高
  function lift(e) {
    var L = PA.Lilim, cdef = C.at(e.ch), b = L && typeof L.LIFT === 'number' ? L.LIFT : (PA.Tall ? PA.Tall.LIFT : 8);
    return b + (form2(e, cdef) ? (L && typeof L.FLOAT === 'number' ? L.FLOAT : 4) : 0);
  }

  // ---------------------------------------------------------------- 畫在人身上的
  function dring(g, x, y, r, n, ph, len) {               // 一圈轉動的短線（n 段）
    for (var i = 0; i < n; i++) { var a = ph + i / n * 6.2832; g.fillRect(Math.round(x + Math.cos(a) * r) - (len >> 1), Math.round(y + Math.sin(a) * r * 0.72), len, 1); }
  }
  // 腳下：第二型態的光、技能組的顏色；奪取的加成（墨綠的光）；被奪取（墨綠的鎖鏈）；被魅惑（一圈粉紅）
  function under(g, e, v, now, x, y, ch, p, dir, gx, gy, cdef) {
    var lx = e.lx || 0, fy = gy + 5;
    if (cdef && cdef.craving && form2(e, cdef)) {
      if (!glowImg) glowImg = bakeGlow();
      g.drawImage(glowImg, gx - 20, gy - 6);
      g.globalAlpha = 0.55 + 0.2 * Math.sin(now * 3); g.fillStyle = C.setOfBits(cdef, e.ps || 0) ? VIO[3] : PK[3]; dring(g, gx, fy, 11, 6, now * 1.6, 2);
      g.fillStyle = GLD[3]; dring(g, gx, fy, 14, 3, -now * 1.1, 1);
      g.globalAlpha = 1;
    }
    if (lx & LB.ENVY) { g.globalAlpha = 0.7; g.fillStyle = GRN[3]; dring(g, gx, fy, 10, 6, now * 3.2, 2); g.fillStyle = GRN[2]; dring(g, gx, fy, 13, 4, -now * 2.4, 2); g.globalAlpha = 1; }
    if (lx & LB.ENVIED) { g.globalAlpha = 0.85; g.fillStyle = GRN[0]; dring(g, gx, fy, 9, 8, now * 1.4, 3); g.fillStyle = GRN[2]; dring(g, gx, fy, 9, 8, now * 1.4 + 0.39, 1); g.globalAlpha = 1; }
    if (lx & LB.CHARM) { g.globalAlpha = 0.5 + 0.3 * Math.sin(now * 9); g.fillStyle = PK[3]; dring(g, gx, fy, 8, 5, -now * 2, 2); g.globalAlpha = 1; }
  }
  /*
   * 身上、頭上：
   *   被魅惑——兩隻眼睛變成小愛心（有角色圖的 info 就照它，沒有就照頭的位置和朝向估；背對鏡頭時看不到眼睛），一條淡淡的粉紅光絲連到魅惑他的人；
   *   慾望層數——頭上一排三顆小愛心，亮幾顆就是幾層；俯首——頭上一頂往下壓的暗金王冠，兩邊垂著鎖鏈；
   *   卑賤之物——身上暗紅的荊棘紋；被奪取——身上纏著墨綠的暗影；被飛吻打中——身上一個唇印
   */
  function over(g, e, v, now, x, y, ch, p, dir, liftH, cdef, ents) {
    var lx = e.lx || 0, I = infoOf(ch, dir, p), x0 = x - (ch.ax || 0), y0 = y - (ch.ay || 0), top = y - 20 - (liftH || 0), i, k, hd, ex, ey, q;
    hd = I ? pt(I.head, 0) : null;
    var hx = hd ? x0 + hd[0] : x, hy = hd ? y0 + hd[1] : y - 1;
    if (lx & LB.CHARM) {
      q = v.charmBy ? entIn(ents, v.charmBy) : null;
      if (q && q.alive) {                                  // 連到魅惑他的人的光絲
        g.globalAlpha = 0.28 + 0.12 * Math.sin(now * 7); g.strokeStyle = PK[3]; g.lineWidth = 1;
        g.beginPath(); g.moveTo(hx, hy); g.quadraticCurveTo((hx + q.x) / 2, (hy + q.y) / 2 - 10 + Math.sin(now * 3) * 4, q.x, q.y - 4); g.stroke();
        g.globalAlpha = 1;
      }
      var big = ch.stand, hg = glyph('h3', (Math.floor(now * 6) & 1) ? 'p' : 'r');
      if (I && I.eyes && pt(I.eyes, 0)) { for (i = 0; i < 2; i++) { k = pt(I.eyes, i); if (k) g.drawImage(hg, x0 + k[0] - (big ? 1.5 : 1), y0 + k[1] - (big ? 1.5 : 1)); } }
      else if (!big && Math.sin(e.aim) > -0.5) {                   // 沒有 info 的角色：頭的前面、左右各一顆
        ex = Math.cos(e.aim) * 2.4; ey = Math.sin(e.aim) * 2.4;
        g.drawImage(hg, Math.round(hx + ex - Math.sin(e.aim) * 2.2) - 1, Math.round(hy + ey + Math.cos(e.aim) * 2.2) - 2);
        g.drawImage(hg, Math.round(hx + ex + Math.sin(e.aim) * 2.2) - 1, Math.round(hy + ey - Math.cos(e.aim) * 2.2) - 2);
      }
    }
    if (v.kissT !== undefined && now - v.kissT >= 0 && now - v.kissT < 1.2) {      // 唇印：印上去的那一下放大一點，之後淡掉
      k = (now - v.kissT) / 1.2; g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      g.drawImage(glyph('lip', 'lip'), x - 4, y - 3 - (k < 0.08 ? 1 : 0)); g.globalAlpha = 1;
    }
    if (lx & LB.ABJECT) {                                  // 卑賤之物：三道暗紅的荊棘紋繞著身體爬
      for (i = 0; i < 3; i++) {
        var aa = now * 1.3 + i * 2.094, ax = Math.round(x + Math.cos(aa) * 6), ay = Math.round(y + Math.sin(aa) * 4) - 1;
        g.fillStyle = ABJ[1]; g.fillRect(ax - 1, ay, 3, 1); g.fillRect(ax, ay - 1, 1, 3);
        g.fillStyle = (Math.floor(now * 8 + i) & 1) ? ABJ[2] : ABJ[0]; g.fillRect(ax + (i & 1 ? 1 : -1), ay - 1, 1, 1); g.fillRect(ax, ay, 1, 1);
      }
    }
    if (lx & LB.ENVIED) {                                  // 被奪取：兩道墨綠的暗影斜斜纏在身上
      g.globalAlpha = 0.8;
      for (i = 0; i < 2; i++) { var sy = y - 3 + i * 5 + Math.round(Math.sin(now * 5 + i * 2) * 1.2); g.fillStyle = GRN[0]; g.fillRect(x - 6, sy, 12, 2); g.fillStyle = GRN[2]; g.fillRect(x - 5 + ((Math.floor(now * 10) + i * 3) % 9), sy, 2, 1); }
      g.globalAlpha = 1;
    }
    if (lx & LB.BOW) {                                     // 俯首：王冠一下一下往下壓
      var bt = v.bowT === undefined ? 9 : now - v.bowT, drop = bt >= 0 && bt < 0.22 ? Math.round(14 * (1 - bt / 0.22)) : 0, press = Math.round(Math.abs(Math.sin(now * 4.5)) * 2);
      var cy = top - 5 - drop + press;
      g.drawImage(glyph('cr', 'cr'), x - 4, cy);
      g.fillStyle = GLD[1]; g.fillRect(x - 5, cy + 6, 1, 2); g.fillRect(x + 5, cy + 6, 1, 2); g.fillStyle = GLD[2]; g.fillRect(x - 5, cy + 8, 1, 2); g.fillRect(x + 5, cy + 8, 1, 2);
      top -= 9;
    }
    k = desireOf(lx);
    if (k) {                                               // 慾望：三格，亮幾顆就是幾層
      for (i = 0; i < 3; i++) g.drawImage(glyph('h5', i < k ? ((Math.floor(now * 5) & 1) && i === k - 1 ? 'w' : 'p') : 'd'), x - 8 + i * 6, top - 4 - (i < k ? (Math.floor(now * 5 + i) & 1) : 0));
    }
    // 魅魔自己：眼睛的光跟著技能組變（第一套嫵媚的粉、第二套冷冽的淡紫），不時閃一下
    if (cdef && cdef.craving && I && I.eyes && (Math.floor(now * 2.2 + e.id) % 5 === 0)) {
      g.fillStyle = C.setOfBits(cdef, e.ps || 0) ? '#d9e4ff' : PK[5];
      for (i = 0; i < 2; i++) { k = pt(I.eyes, i); if (k) g.fillRect(x0 + k[0], y0 + k[1], 1, 1); }
    }
  }

  // ---------------------------------------------------------------- 巨口子彈（effects.js 畫子彈的地方呼叫）
  function maw(g, b) {
    var open = (Math.floor(FX().time * 11 + b.id * 3) & 1) === 0, img = glyph(open ? 'mawO' : 'mawC', 'maw'), flip = b.ux < 0;
    g.save(); g.translate(Math.round(b.x), Math.round(b.y)); g.rotate(Math.atan2(b.uy, b.ux)); g.scale(1.5, flip ? -1.5 : 1.5);      // 畫大一號：是「巨口」
    g.drawImage(img, -10, -6);
    g.restore();
    if (Math.random() < 0.5) spawn(b.x - b.ux * 9 + rnd(-2, 2), b.y - b.uy * 9 + rnd(-2, 2), -b.ux * rnd(10, 30), -b.uy * rnd(10, 30) - 4, rnd(0.18, 0.34), VIO[1 + ((Math.random() * 3) | 0)], Math.random() < 0.3 ? 2 : 1, 0, 2);
  }
  // 放出巨口的那一下：手邊一圈暗紫
  function muzzle(x, y, ang, me) {
    var mx = x + Math.cos(ang) * 10, my = y + Math.sin(ang) * 10 - 2, A = Audio();
    addWave(mx, my, 2, 11, 0.16, VIO[3], 2); sparks(mx, my, ang, 6, 90, 0.7, VIO);
    if (A) A.play('mawshot', x, y, undefined, me ? 1 : 0.7);
  }
  // 巨口沒咬到人就結束了（effects.js 的視覺子彈、game.js 的 be 事件）：how = 0 撞到牆（咬一口）、2 飛到底（散成一團暗紫）
  function mawEnd(x, y, how) {
    if (!seen(x, y)) return;
    if (how === 2) { burst(x, y, 6, 40, 0.3, VIO); addWave(x, y, 6, 2, 0.16, VIO[2], 1); return; }
    addPop('bite', x, y, 0.26, Math.random() * 6.28);
    sparks(x, y, Math.random() * 6.28, 7, 80, 3.2, VIO);
    if (Audio()) Audio().play('wall', x, y, undefined, 0.3);
  }

  // ---------------------------------------------------------------- 更新
  function update(dt, t, ents) {
    var i, w, p, k, b, q, F = FX();
    // 飛吻照真實時間往前飛（命中停頓也不停，才跟得上伺服器）；飛到底等結束的事件，太久沒來就自己消失
    for (w = 0, i = 0; i < kisses.length; i++) {
      b = kisses[i]; b.age += dt;
      var step = Math.min(b.left, b.sp * dt);
      b.x += b.ux * step; b.y += b.uy * step; b.left -= step;
      if (b.left > 0 && seen(b.x, b.y) && Math.random() < 0.55) spawn(b.x - b.ux * 5 + rnd(-2, 2), b.y - b.uy * 5 + rnd(-2, 2), -b.ux * 18 + rnd(-8, 8), -b.uy * 18 - rnd(2, 12), rnd(0.3, 0.5), Math.random() < 0.5 ? 'p' : 'r', Math.random() < 0.4 ? 5 : 3, 2, 2);
      if (b.left > 0 || b.age < b.life + 0.35) kisses[w++] = b;
    }
    kisses.length = w;
    if (F && F.stopped) return;                           // 命中停頓：特效跟著定格
    for (w = 0, i = 0; i < pN; i++) {
      p = parts[i]; p.age += dt;
      if (p.age >= p.life) continue;
      if (p.d) { k = Math.exp(-p.d * dt); p.vx *= k; p.vy *= k; }
      if (p.k === 0) p.vy -= 26 * dt;
      else if (p.k === 2) { p.vy -= 34 * dt; p.x += Math.sin(p.age * 7 + p.ph) * 10 * dt; }
      else if (p.k === 3) { p.vy += 60 * dt; if (p.vy > 22) p.vy = 22; p.x += Math.sin(p.age * 5 + p.ph) * 16 * dt; }
      else if (p.k === 5) p.vy += 160 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (w !== i) { q = parts[w]; parts[w] = p; parts[i] = q; }
      w++;
    }
    pN = w;
    expire(arcs, dt); expire(waves, dt); expire(beams, dt); expire(arms, dt); expire(warns, dt); expire(pops, dt); expire(streams, dt);
    // 深淵：光點從邊緣往中心飄
    var pits = PA.Net && PA.Net.joined ? PA.Net.pits : null;
    if (pits && pits.length && t - pitMoteT > 0.045) {
      pitMoteT = t;
      for (i = 0; i < pits.length; i++) {
        b = pits[i]; if (t < b.from || !seen(b.x, b.y)) continue;
        var a = Math.random() * 6.2832, rr = b.r * rnd(0.75, 1), sp = b.r * 1.5;
        spawn(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr, -Math.cos(a + 0.5) * sp, -Math.sin(a + 0.5) * sp, rnd(0.35, 0.55), Math.random() < 0.3 ? PK[4] : VIO[3 + ((Math.random() * 2) | 0)], 1, 1, 1.5);
      }
    }
    // 自己被魅惑：畫面邊緣泛粉紅（淡入淡出）
    var mm = PA.Net && PA.Net.joined ? PA.Net.me : null, on = !!(mm && mm.cz && mm.cz[0] > 0);
    edgeK = on ? Math.min(1, edgeK + dt * 6) : Math.max(0, edgeK - dt * 3);
  }

  // ---------------------------------------------------------------- 地面層：龜裂、深淵、香霧、落點的預警
  function inView(cam, x, y, r) { return x >= cam.x - r && x <= cam.x + View.w + r && y >= cam.y - r && y <= cam.y + View.h + r; }
  function drawGround(g, cam, now, ents) {
    var i, c, k, z, e, im, n;
    var pits = PA.Net && PA.Net.joined ? PA.Net.pits : null;
    if (pits) for (i = 0; i < pits.length; i++) {         // 深淵：成形前一圈預警，成形後暗影慢慢晃、旋臂往中心捲
      z = pits[i];
      if (!inView(cam, z.x, z.y, z.r + 6)) continue;
      var x = Math.round(z.x), y = Math.round(z.y), left = z.until - now, wait = z.from - now;
      if (wait > 0) {
        k = clamp01(1 - wait / Math.max(0.05, z.from - z.born));
        g.globalAlpha = 0.35 + 0.4 * k; g.strokeStyle = (Math.floor(now * 14) & 1) ? VIO[4] : VIO[3]; g.lineWidth = 1;
        g.beginPath(); g.arc(x, y, z.r, 0, 6.2832); g.stroke();
        g.globalAlpha = 0.18 + 0.2 * k; g.fillStyle = VIO[1]; g.beginPath(); g.arc(x, y, Math.max(1, z.r * k), 0, 6.2832); g.fill();
        g.globalAlpha = 1;
        continue;
      }
      RS.zone('pit' + z.id, z.until, now, [['pool', { x: x, y: y, r: z.r * 0.9, m: VIO[2], dim: 1.8, al: 0.7, t: 1.2 }], ['ring', { x: x, y: y, r: z.r * 0.9, th: 6, m: VIO[2], dim: 1.8, al: 0.6, t: 1 }]]);      // V0.31：合起來的那一刻轉成殘留
      im = pitOf(z.r); k = clamp01((now - z.from) / 0.25);
      var fade = left < 0.4 ? clamp01(left / 0.4) : 1, sc = (0.35 + 0.65 * k) * (0.6 + 0.4 * fade);
      g.save(); g.translate(x, y); if (sc !== 1) g.scale(sc, sc);
      g.globalAlpha = 0.86 * fade; g.rotate(Math.sin(now * 1.3 + z.id) * 0.07); g.drawImage(im[0], -z.r, -z.r);
      g.globalAlpha = (0.7 + 0.25 * Math.sin(now * 5)) * fade; g.rotate(now * 1.9); g.drawImage(im[1], -z.r, -z.r);
      g.restore();
    }
    for (i = 0; ents && i < ents.length; i++) {           // 香霧：跟著魅魔走的一片粉紅，兩層往相反的方向慢慢轉
      e = ents[i];
      if (!e.alive || !((e.lx || 0) & LB.HAZE)) continue;
      var cdef = C.at(e.ch), hk = C.skillOfKind(cdef, 'haze'), hr = Math.round((hk ? hk.radius : 100) * C.skillRangeMult(cdef, stageOf(e.lx)));
      if (!inView(cam, e.x, e.y, hr + 4)) continue;
      im = hazeOf(hr);
      g.save(); g.translate(Math.round(e.x), Math.round(e.y));
      g.globalAlpha = 0.8 + 0.15 * Math.sin(now * 2.2); g.rotate(now * 0.22); g.drawImage(im, -hr, -hr);
      g.globalAlpha = 0.6; g.rotate(-now * 0.5 + 1.7); g.drawImage(im, -hr, -hr);
      g.restore();
    }
    for (i = 0; i < warns.length; i++) {                  // 暴怒的粉碎的落點：猩紅的圈越來越實、裡面一圈往內收
      z = warns[i]; k = z.age / z.dur;
      if (!inView(cam, z.x, z.y, z.r + 4)) continue;
      g.globalAlpha = 0.12 + 0.2 * k; g.fillStyle = RED[2]; g.beginPath(); g.arc(z.x, z.y, z.r, 0, 6.2832); g.fill();
      g.globalAlpha = 0.6 + 0.4 * k; g.strokeStyle = (Math.floor(now * 16) & 1) ? RED[4] : RED[3]; g.lineWidth = 1;
      g.beginPath(); g.arc(z.x, z.y, z.r, 0, 6.2832); g.stroke();
      g.strokeStyle = RED[2]; g.beginPath(); g.arc(z.x, z.y, Math.max(1, z.r * (1 - k)), 0, 6.2832); g.stroke();
    }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 最上層
  function drawTop(g, cam, now, ents) {
    var i, a, k, p, b, e, q, img, j, n;
    for (i = 0; i < kisses.length; i++) {                 // 飛吻：一枚唇印，一閃一閃
      b = kisses[i]; if (b.left <= 0) continue;
      g.drawImage(glyph('lip', 'lip'), Math.round(b.x) - 4, Math.round(b.y) - 3 - (Math.floor(now * 12) & 1));
      g.fillStyle = PK[5]; g.fillRect(Math.round(b.x + b.ux * 6), Math.round(b.y + b.uy * 6) - 1, 1, 1);
    }
    for (i = 0; i < arcs.length; i++) {                   // 鞭痕：先掃過去（前緣在動），再淡掉
      a = arcs[i]; k = a.age / a.dur;
      var sweep = Math.min(1, k / 0.35), fade = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65, a1 = a.a0 + (a.a1 - a.a0) * sweep, tail = a.a0 + (a.a1 - a.a0) * Math.max(0, sweep - 0.75 + k * 0.6);
      g.globalAlpha = fade; g.strokeStyle = a.c; g.lineWidth = a.th;
      g.beginPath(); g.arc(a.x, a.y, a.r, Math.min(tail, a1), Math.max(tail, a1), false); g.stroke();
      if (a.th > 2) { g.strokeStyle = PK[5]; g.lineWidth = 1; g.beginPath(); g.arc(a.x, a.y, a.r - 1, Math.min(tail, a1), Math.max(tail, a1), false); g.stroke(); }
    }
    for (i = 0; i < waves.length; i++) {                  // 衝擊波：一圈往外（或往內）擴
      a = waves[i]; k = a.age / a.dur;
      g.globalAlpha = 1 - k * k; g.strokeStyle = a.c; g.lineWidth = Math.max(1, a.lw * (1 - k * 0.6));
      g.beginPath(); g.arc(a.x, a.y, Math.max(0.5, a.r0 + (a.r1 - a.r0) * (1 - (1 - k) * (1 - k))), 0, 6.2832); g.stroke();
    }
    for (i = 0; i < beams.length; i++) {                  // 傲慢的指引：一道暗金的光指向目標
      b = beams[i]; k = b.age / b.dur; e = entIn(ents, b.fid); q = entIn(ents, b.tid);
      var bx0 = e ? e.x : b.x0, by0 = (e ? e.y : b.y0) - 6, bx1 = q ? q.x : b.x1, by1 = (q ? q.y : b.y1) - 2, ext = Math.min(1, k / 0.25);
      g.globalAlpha = (1 - k) * 0.85; g.strokeStyle = GLD[1]; g.lineWidth = 3;
      g.beginPath(); g.moveTo(bx0, by0); g.lineTo(bx0 + (bx1 - bx0) * ext, by0 + (by1 - by0) * ext); g.stroke();
      g.strokeStyle = (Math.floor(now * 20) & 1) ? GLD[4] : GLD[3]; g.lineWidth = 1;
      g.beginPath(); g.moveTo(bx0, by0); g.lineTo(bx0 + (bx1 - bx0) * ext, by0 + (by1 - by0) * ext); g.stroke();
    }
    for (i = 0; i < arms.length; i++) {                   // 嫉妒的奪取：一隻影手伸過去抓住，再縮回來
      b = arms[i]; e = entIn(ents, b.fid); q = entIn(ents, b.tid);
      var ax0 = e ? e.x : b.x0, ay0 = (e ? e.y : b.y0) - 4, ax1 = q ? q.x : b.x1, ay1 = (q ? q.y : b.y1) - 2;
      var ex = b.age < 0.14 ? b.age / 0.14 : (b.age < 0.36 ? 1 : Math.max(0, 1 - (b.age - 0.36) / (b.dur - 0.36)));
      var dx = ax1 - ax0, dy = ay1 - ay0, L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L, px = ax0, py = ay0;
      n = 7;
      for (j = 0; j < 2; j++) {
        g.globalAlpha = j ? 0.95 : 0.8; g.strokeStyle = j ? GRN[2] : GRN[0]; g.lineWidth = j ? 2 : 4;
        g.beginPath(); g.moveTo(ax0, ay0);
        for (k = 1; k <= n; k++) { var tt = k / n * ex, wob = Math.sin(tt * 9 + b.age * 18) * 3.2 * (1 - tt * 0.6); px = ax0 + dx * tt + nx * wob; py = ay0 + dy * tt + ny * wob; g.lineTo(px, py); }
        g.stroke();
      }
      g.globalAlpha = 1;
      g.save(); g.translate(Math.round(px), Math.round(py)); g.rotate(Math.atan2(dy, dx)); g.drawImage(glyph('hand', 'hand'), -3, -4); g.restore();
    }
    g.globalAlpha = 1;
    for (i = 0; i < pops.length; i++) {
      p = pops[i]; k = p.age / p.dur; e = p.fid ? entIn(ents, p.fid) : null;
      var x = Math.round(e ? e.x : p.x), y = Math.round(e ? e.y : p.y);
      if (p.k === 'pillar') {                             // 光柱（升階）：先粗後細，往上淡出去
        var pw = Math.max(1, Math.round(p.a * (1 - k * 0.7)));
        g.globalAlpha = 0.3 * (1 - k); g.fillStyle = PK[3]; g.fillRect(x - pw - 2, y - 86, pw * 2 + 5, 92);
        g.globalAlpha = 0.45 * (1 - k); g.fillStyle = PK[4]; g.fillRect(x - pw, y - 80, pw * 2 + 1, 86);
        g.globalAlpha = 0.8 * (1 - k); g.fillStyle = '#ffffff'; g.fillRect(x - (pw >> 1), y - 74, (pw >> 1) * 2 + 1, 80);
        g.fillStyle = GLD[3]; g.fillRect(x - pw - 2, y + 5, pw * 2 + 5, 1);
      } else if (p.k === 'hbreak') {                      // 愛心碎裂：先整顆亮一下，再裂成兩半往兩邊掉
        img = glyph('h9', k < 0.25 ? 'w' : 'p');                 // 畫成兩倍大（18×16）
        if (k < 0.25) g.drawImage(img, 0, 0, 9, 8, x - 9, y - 8, 18, 16);
        else { var off = Math.round((k - 0.25) * 16), dn = Math.round((k - 0.25) * (k - 0.25) * 30); g.globalAlpha = 1 - (k - 0.25) / 0.75; g.drawImage(img, 0, 0, 5, 8, x - 9 - off, y - 8 + dn, 10, 16); g.drawImage(img, 5, 0, 4, 8, x + 1 + off, y - 6 + dn, 8, 16); }
      } else if (p.k === 'hform') {                       // 黑羽聚成愛心：後半段愛心亮出來，再淡掉
        if (k > 0.45) { var hs = k < 0.58 ? 1 : 2; g.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2; g.drawImage(glyph('h9', k < 0.62 ? 'w' : 'p'), 0, 0, 9, 8, x - Math.round(4.5 * hs), y - 4 * hs - Math.round((k - 0.45) * 8), 9 * hs, 8 * hs); }
      } else if (p.k === 'bite') {                        // 咬合：張開的嘴一口合上
        g.save(); g.translate(x, y); g.rotate(p.a); g.scale(2, Math.cos(p.a) < 0 ? -2 : 2); g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3; g.drawImage(glyph(k < 0.35 ? 'mawO' : 'mawC', 'maw'), -8, -6); g.restore();
      } else if (p.k === 'crown') {                       // 王冠從上面砸下來（之後頭上的標記照狀態畫）
        g.globalAlpha = Math.min(1, k * 4); g.drawImage(glyph('cr', 'cr'), x - 4, y - 30 - Math.round(22 * (1 - k) * (1 - k)));
      } else if (p.k === 'heart') {                       // 一顆大愛心冒出來、往上飄
        g.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4; g.drawImage(glyph('h9', (Math.floor(now * 10) & 1) ? 'p' : 'r'), x - 4, y - 4 - Math.round(k * 12));
      }
      g.globalAlpha = 1;
    }
    for (i = 0; i < streams.length; i++) {                // 一縷光流向某個人：沿著一道彎彎的路，一顆接一顆
      b = streams[i]; k = b.age / b.dur; q = entIn(ents, b.tid);
      var sx1 = q ? q.x : b.tx, sy1 = (q ? q.y : b.ty) - 3, mx = (b.x0 + sx1) / 2 + (sy1 - b.y0) / 6 + 0, my = (b.y0 + sy1) / 2 - 10 + b.bend;
      for (j = 0; j < b.n; j++) {
        var u = k * 1.6 - j * 0.09; if (u <= 0 || u >= 1) continue;
        var iu = 1 - u;
        g.fillStyle = b.pal[j === 0 ? b.pal.length - 1 : (j < 3 ? 3 : 2)];
        g.fillRect(Math.round(iu * iu * b.x0 + 2 * iu * u * mx + u * u * sx1), Math.round(iu * iu * b.y0 + 2 * iu * u * my + u * u * sy1), j < 2 ? 2 : 1, j < 2 ? 2 : 1);
      }
    }
    for (i = 0; i < pN; i++) {
      p = parts[i];
      if (p.x < cam.x - 6 || p.x > cam.x + View.w + 6 || p.y < cam.y - 6 || p.y > cam.y + View.h + 6) continue;
      k = p.age / p.life;
      if (p.k === 2 || p.k === 3) {                       // 愛心、黑羽：一顆一張小圖
        if (k > 0.7) g.globalAlpha = (1 - k) / 0.3;
        img = p.k === 2 ? glyph(heartOf(p.s), p.c) : glyph('fe', 'fe');
        g.drawImage(img, Math.round(p.x) - (img.width >> 1), Math.round(p.y) - (img.height >> 1));
        if (k > 0.7) g.globalAlpha = 1;
        continue;
      }
      if (p.k === 4 && ((Math.floor(p.age * 14 + p.ph) & 3) === 0)) continue;      // 飄落的光點：一閃一閃
      g.fillStyle = p.c;
      n = (p.k === 0 || p.k === 1) && k > 0.6 ? 1 : p.s;
      g.fillRect(Math.round(p.x), Math.round(p.y), n, p.k === 5 ? n + 1 : n);
    }
    if (edgeK > 0.01) {                                   // 自己被魅惑：畫面四邊泛粉紅，跟著心跳一脹一縮
      var beat = 0.75 + 0.25 * Math.sin(now * 7), vw = View.w, vh = View.h, th = 5;
      g.fillStyle = PK[3];
      for (j = 0; j < 5; j++) {
        g.globalAlpha = 0.11 * (1 - j / 5) * edgeK * beat;
        g.fillRect(cam.x, cam.y, vw, th * (5 - j)); g.fillRect(cam.x, cam.y + vh - th * (5 - j), vw, th * (5 - j));
        g.fillRect(cam.x, cam.y, th * (5 - j), vh); g.fillRect(cam.x + vw - th * (5 - j), cam.y, th * (5 - j), vh);
      }
      g.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- 每一幀跟著人的小東西（game.js 的 updateVis：只有畫面裡的人會進來）
  function ambient(e, v, t, cdef) {
    var lx = e.lx || 0, st = stageOf(lx), f2, k, a, d, hk, hr;
    if (cdef && cdef.craving) {
      f2 = form2(e, cdef);
      if (f2 && v.alForm === 1) v.alFormT = t;            // 剛變成第二型態：慢慢浮起來
      v.alForm = f2 ? 2 : 1; v.alStage = st;
      if (f2) {                                           // 第二型態：身邊黑紫的光點、不時一點金色的微光
        if (t - (v.alT || 0) > 0.16) { v.alT = t; spawn(e.x + rnd(-9, 9), e.y + rnd(-4, 6), rnd(-4, 4), -rnd(6, 16), rnd(0.5, 0.9), Math.random() < 0.6 ? VIO[1 + ((Math.random() * 2) | 0)] : '#14121c', Math.random() < 0.3 ? 2 : 1, 0, 0.5); }
        if (t - (v.alT2 || 0) > 0.45) { v.alT2 = t; spawn(e.x + rnd(-10, 10), e.y - rnd(2, 14), 0, rnd(2, 8), rnd(0.4, 0.7), GLD[3 + ((Math.random() * 2) | 0)], 1, 4, 0); }
      } else if (t - (v.alT || 0) > 1.5 && !v.moving) {   // 第一型態：偶爾飄一顆小愛心
        v.alT = t + rnd(0, 0.8); spawn(e.x + rnd(-6, 6), e.y - 8, rnd(-3, 3), -8, 0.9, Math.random() < 0.5 ? 'p' : 'r', 3, 2, 0.5);
      }
      if (e.act === ACT.CHAR_WIND) {                      // 粉紅慾望蓄力：粉紅的光點往身上聚，越蓄越多
        hk = C.windSkill(cdef); k = hk ? clamp01((t - v.chargeT) / (hk.charge || 1)) : 0;
        if (t - (v.alT3 || 0) > 0.05 - 0.03 * k) {
          v.alT3 = t; a = Math.random() * 6.2832; d = rnd(20, 30);
          spawn(e.x + Math.cos(a) * d, e.y - 4 + Math.sin(a) * d, -Math.cos(a) * d * 3, -Math.sin(a) * d * 3, 0.3, PK[3 + ((Math.random() * 3) | 0)], Math.random() < 0.4 ? 2 : 1, 1, 0);
        }
        if (e.me && k > 0.6 && t - (v.rumbleT || 0) > 0.12) { v.rumbleT = t; FX().shake(0.6, 0.1); }
      }
      if (e.act === ACT.WRATH && Math.random() < 0.8) spawn(e.x + rnd(-4, 4), e.y - (v.airH || 0) + rnd(-4, 4), rnd(-10, 10), rnd(10, 40), rnd(0.2, 0.4), RED[2 + ((Math.random() * 3) | 0)], Math.random() < 0.4 ? 2 : 1, 1, 2);      // 躍起俯衝：拖著猩紅的火星
      if (lx & LB.HAZE) {                                 // 香霧裡飄落的光點、偶爾一顆愛心
        hk = C.skillOfKind(cdef, 'haze'); hr = (hk ? hk.radius : 100) * C.skillRangeMult(cdef, st);
        if (t - (v.alT4 || 0) > 0.05) {
          v.alT4 = t; a = Math.random() * 6.2832; d = Math.sqrt(Math.random()) * hr;
          if (seen(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d)) {
            if (Math.random() < 0.12) spawn(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, rnd(-3, 3), -6, 0.9, Math.random() < 0.5 ? 'p' : 'r', 3, 2, 0.5);
            else spawn(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d - 8, rnd(-3, 3), rnd(6, 14), rnd(0.6, 1), PK[3 + ((Math.random() * 3) | 0)], 1, 4, 0);
          }
        }
      }
      if ((lx & LB.ENVY) && t - (v.alT5 || 0) > 0.12) { v.alT5 = t; spawn(e.x + rnd(-8, 8), e.y + rnd(-2, 6), rnd(-4, 4), -rnd(10, 22), rnd(0.4, 0.7), GRN[2 + ((Math.random() * 3) | 0)], 1, 0, 0.5); }
    }
    if ((lx & LB.CHARM) && t - (v.alC || 0) > 0.2) {       // 被魅惑：頭上一顆顆往上冒的愛心
      v.alC = t; spawn(e.x + rnd(-4, 4), e.y - 12, rnd(-5, 5), -rnd(12, 20), rnd(0.6, 0.9), Math.random() < 0.6 ? 'p' : 'r', Math.random() < 0.35 ? 5 : 3, 2, 0.5);
    }
    if ((lx & LB.ABJECT) && t - (v.alA || 0) > 0.17) { v.alA = t; spawn(e.x + rnd(-5, 5), e.y + rnd(-4, 2), 0, rnd(4, 14), rnd(0.3, 0.5), ABJ[(Math.random() * 3) | 0], 1, 5, 0); }      // 卑賤之物：暗紅的血一滴滴落下
    if ((lx & LB.ENVIED) && t - (v.alE || 0) > 0.22) { v.alE = t; spawn(e.x + rnd(-6, 6), e.y + rnd(-6, 4), rnd(-3, 3), -rnd(4, 12), rnd(0.4, 0.7), Math.random() < 0.5 ? GRN[0] : GRN[1], 2, 0, 0.5); }
    if ((lx & LB.BOW) && t - (v.alB || 0) > 0.3) { v.alB = t; spawn(e.x + rnd(-6, 6), e.y - 16, 0, rnd(8, 18), rnd(0.3, 0.5), GLD[2 + ((Math.random() * 2) | 0)], 1, 4, 0); }
  }

  // ---------------------------------------------------------------- 普攻、命中
  // 尾鞭的鞭痕（game.js 的 swingFx）：抽、抽，第三下轉身橫掃（大一圈、兩層）
  function swing(e, v, r) {
    var sw = W[v.swingW], step = (v.swingStep || 0) % 3, half = (sw.arc + (sw.chain && sw.chain[step] && sw.chain[step].arc || 0)) * Math.PI / 360, a = e.aim, side = step === 1 ? -1 : 1;
    var tx, ty;
    if (step === 2) {
      RS.add('arc', { x: e.x, y: e.y, r: r + 2, a: a, half: half, th: 7, m: 'allure', at: 0.2, t: 0.5 }); RS.add('arc', { x: e.x, y: e.y, r: r - 7, a: a, half: half * 0.8, th: 4, m: 'allure', at: 0.16, t: 0.4 });      // V0.31：鞭痕留下來的粉紫煙
      addArc(e.x, e.y, a - half, a + half, r + 2, 0.26, PK[3], 3); addArc(e.x, e.y, a - half, a + half, r - 4, 0.2, PK[2], 2); addArc(e.x, e.y, a + half, a - half * 0.2, r + 5, 0.3, PK[4], 1);
      tx = e.x + Math.cos(a + half) * r; ty = e.y + Math.sin(a + half) * r;
      hearts(tx, ty, 2, 40, 3); sparks(tx, ty, a + half + 1.2, 5, 90, 0.9, PK);
    } else {
      RS.add('arc', { x: e.x, y: e.y, r: r + 1, a: a, half: half, th: 4.5, m: 'allure', at: 0.15, t: 0.4 });
      addArc(e.x, e.y, a + side * half, a - side * half, r + 1, 0.2, PK[3], 3);
      addArc(e.x, e.y, a + side * half, a - side * half, r - 3, 0.15, PK[2], 1);
      tx = e.x + Math.cos(a - side * half) * r; ty = e.y + Math.sin(a - side * half) * r;
      sparks(tx, ty, a - side * 1.4, 3, 70, 0.7, PK);
      if (seen(tx, ty)) spawn(tx, ty, rnd(-6, 6), -10, 0.5, 'p', 3, 2, 1);      // 尾巴尖甩出一顆小愛心
    }
  }
  /*
   * 命中（game.js 的 onHit）：kind = 'whip' 尾鞭、'maw' 巨口，或技能的 kind。
   * fin = 收尾的那一下；mine = 自己打的或自己挨的；near = 離鏡頭近；victim = 挨打的是自己
   */
  function onHit(kind, hx, hy, dir, dmg, fin, mine, near, victim) {
    var F = FX(), A = Audio();
    if (kind === 'whip') {
      sparks(hx, hy, dir, 4, 80, 0.9, PK); if (seen(hx, hy)) spawn(hx, hy - 3, rnd(-8, 8), -14, 0.5, fin ? 'w' : 'p', fin ? 5 : 3, 2, 1);
      if (fin) { addWave(hx, hy, 2, 14, 0.18, PK[4], 2); hearts(hx, hy, 3, 50, 3); }
      return;
    }
    if (kind === 'maw') { addPop('bite', hx, hy, 0.26, dir); sparks(hx, hy, dir, 6, 90, 1.4, VIO); if (A) A.play('mawbite', hx, hy, undefined, mine ? 0.9 : 0.5); return; }
    if (kind === 'kiss') {                                // 飛吻打中：愛心炸開（唇印在 kis 事件）
      hearts(hx, hy, 8, 70); addWave(hx, hy, 2, 16, 0.22, PK[3], 2); addWave(hx, hy, 1, 9, 0.16, PK[5], 1);
      if (A) A.play('kiss', hx, hy, undefined, mine ? 1 : 0.6);
      F.strike(1, hx, hy, dir, mine, { onMe: victim, col: PK[4] }); RS.add('burst', { x: hx, y: hy, r: 22, n: 11, m: 'allure', at: 0.2, t: 1 }); RS.add('pool', { x: hx, y: hy, r: 13, m: 'allure', at: 0.22, t: 1.1 });      // V0.31
      if (mine) F.shake(2.5, 0.16);
      return;
    }
    if (kind === 'abyss') { burst(hx, hy, 3, 40, 0.3, VIO); if (victim && A) A.play('hit', hx, hy, dmg, 0.45); return; }      // 深淵的每一跳：不震動
    if (kind === 'haze') {                                // 慾望滿了被抽走生命
      hearts(hx, hy, 10, 80, 5, 'r'); addWave(hx, hy, 14, 3, 0.25, PK[2], 2);
      if (A) A.play('charm', hx, hy, undefined, mine ? 0.9 : 0.5);
      F.strike(1, hx, hy, dir, mine, { onMe: victim, col: PK[4] }); RS.add('burst', { x: hx, y: hy, r: 26, n: 12, m: 'allure', at: 0.24, t: 2 }); RS.add('pool', { x: hx, y: hy, r: 16, m: 'allure', at: 0.26, t: 2.2 });      // V0.31
      if (mine) F.shake(4, 0.22);
      return;
    }
    if (kind === 'pride') {
      sparks(hx, hy, dir, 8, 110, 3.2, GLD); addWave(hx, hy, 2, 14, 0.2, GLD[3], 2);
      if (A) A.play('crit', hx, hy, undefined, mine ? 0.8 : 0.45);
      F.strike(1, hx, hy, dir, mine, { onMe: victim, col: GLD[3] }); RS.add('burst', { x: hx, y: hy, r: 20, n: 9, m: 'gold', at: 0.16, t: 0.9 }); RS.add('cone', { x: hx, y: hy, r: 26, a: dir, half: 0.5, m: 'gold', at: 0.12, t: 0.9 });      // V0.31
      if (mine) F.shake(2.5, 0.15);
      return;
    }
    if (kind === 'wrath') {                               // 被砸中：猩紅的火星往外噴，頓一下
      sparks(hx, hy, dir, 12, 160, 1.1, RED); burst(hx, hy, 8, 90, 0.4, RED); addWave(hx, hy, 3, 20, 0.2, '#ffffff', 2);
      if (A) A.play('dashhit', hx, hy, undefined, mine ? 1 : 0.6);
      F.strike(3, hx, hy, dir, mine, { onMe: victim, col: RED[3] }); RS.add('cone', { x: hx, y: hy, r: 34, a: dir, half: 0.7, m: RED[2], at: 0.12, t: 1 });      // V0.31
      if (mine) F.shake(7, 0.3); else if (near) F.shake(3, 0.22);
      return;
    }
    if (kind === 'envy') {
      sparks(hx, hy, dir + Math.PI, 8, 90, 1.6, GRN); burst(hx, hy, 6, 50, 0.4, GRN);
      if (A) A.play('grab', hx, hy, undefined, mine ? 0.9 : 0.5);
      F.strike(1, hx, hy, dir, mine, { onMe: victim, col: GRN[3] }); RS.add('pool', { x: hx, y: hy, r: 17, m: GRN[2], at: 0.2, t: 2 }); RS.add('burst', { x: hx, y: hy, r: 24, n: 9, m: GRN[2], at: 0.2, t: 1.8 });      // V0.31
      if (mine) F.shake(3, 0.18);
    }
  }
  // 倒下：身上的標記清掉
  function onDeath(id, v) { if (v) { v.charmBy = 0; v.kissT = undefined; v.alForm = 1; v.alFormT = undefined; } }

  // ---------------------------------------------------------------- 事件
  // 換技能組（game.js 的 st）：換到第二套——愛心碎裂成黑羽；換回第一套——黑羽聚成愛心
  function onSwap(id, p, second, t, ctx) {
    var v = ctx.V(id), i, a, d, x = p.x, y = p.y - 10;
    setCast(v, 'swap', t);
    if (ctx.quiet) return;
    RS.add('ring', { x: p.x, y: p.y + 2, r: 17, th: 6, m: second ? 'shade' : 'allure', at: 0.24, t: 0.9 });      // V0.31
    if (second) {
      addPop('hbreak', x, y, 0.5); feathers(x, y, 14, 70); addWave(x, y, 3, 18, 0.25, VIO[2], 2); burst(x, y, 8, 60, 0.4, VIO);
    } else {
      addPop('hform', x, y, 0.6); addWave(x, y, 20, 3, 0.3, PK[3], 2);
      for (i = 0; i < 12 && seen(x, y); i++) { a = i / 12 * 6.2832; d = rnd(18, 26); spawn(x + Math.cos(a) * d, y + Math.sin(a) * d, -Math.cos(a) * d * 3.2, -Math.sin(a) * d * 3.2 + 60, 0.3, 'fe', 8, 3, 0); }
      hearts(x, y, 4, 30, 3);
    }
  }
  /*
   * 六種技能的 cs 事件（回傳 true = 這裡處理掉了）。階段和後面的欄位見 server/succubus.js 開頭
   */
  function onSkill(e, cph, ck, t, ctx) {
    var id = e[1], v = ctx.V(id), p = ctx.entOf(id), F = FX(), A = Audio(), me = id === ctx.me, q = ctx.quiet, kd = ck.kind, tp, tv, x, y, r, i, a;
    if (!isMine(ck)) return false;
    if (cph === 0) { if (me) { ctx.HUD.toast(ck.name + '現在不能用', '#aab4c4'); if (A) A.play('dry'); } return true; }
    if (cph === 6) { if (me) { ctx.HUD.toast(ck.name + '：準心附近沒有目標', '#aab4c4'); if (A) A.play('dry'); } return true; }
    if (kd === 'kiss') {                                  // 誘惑：['cs', id, 1, 0, 格, uid, 方向, x, y, 最遠, 速度, 編號]
      if (cph !== 1) return true;
      setCast(v, 'kiss', t);
      if (kisses.length < 12) kisses.push({ id: e[11], o: id, x: e[7], y: e[8] - 5, ux: Math.cos(e[6]), uy: Math.sin(e[6]), left: e[9] || ck.range, sp: e[10] || ck.speed, age: 0, life: (e[9] || ck.range) / (e[10] || ck.speed) });
      if (me) ctx.HUD.toast(ck.name, ck.color);
      if (q) return true;
      x = e[7] + Math.cos(e[6]) * 8; y = e[8] - 5 + Math.sin(e[6]) * 8;
      hearts(x, y, 3, 36, 3); addWave(x, y, 1, 8, 0.16, PK[4], 1); RS.add('cone', { x: x, y: y, r: 18, a: e[6], half: 0.6, m: 'allure', at: 0.14, t: 0.8 });
      if (A) A.play('kiss', e[7], e[8], undefined, me ? 1 : 0.6);
      return true;
    }
    if (kd === 'abyss') {                                 // 魅惑的深淵：['cs', id, 1, 0, 格, uid, 圓心 x, y, 半徑, 幾秒後成形, 持續, 編號]（之後照快照的清單畫）
      if (cph !== 1) return true;
      setCast(v, 'abyss', t);
      if (me) ctx.HUD.toast(ck.name, ck.color);
      if (q) return true;
      x = e[6]; y = e[7]; r = e[8] || ck.radius;
      if (p) addStream(p.x, p.y - 6, 0, x, y, VIO, 8, 0.3);
      addWave(x, y, r, r * 0.3, e[9] || 0.35, VIO[3], 2);
      for (i = 0; i < 10 && seen(x, y); i++) { a = i / 10 * 6.2832; spawn(x + Math.cos(a) * r, y + Math.sin(a) * r, -Math.cos(a) * r * 2.4, -Math.sin(a) * r * 2.4, 0.36, VIO[3 + (i & 1)], 2, 1, 0); }
      if (A) { A.play('focus', x, y, undefined, me ? 0.8 : 0.5); A.play('smoke', x, y, undefined, 0.6); if (!me && ctx.near(x, y, r + 60)) A.play('warn'); }
      return true;
    }
    if (kd === 'haze') {
      if (cph === 5) {                                    // 開始蓄力
        v.chargeT = t; v.windUid = e[5] === undefined ? -1 : e[5];
        if (me) ctx.HUD.toast(ck.name + '　蓄力中（' + (PA.Touch && PA.Touch.active ? '按「取消」' : '右鍵') + '取消）', ck.color);
        if (p && !q) { addWave(p.x, p.y, 24, 5, 0.3, PK[3], 2); if (A) A.play('charge', p.x, p.y, undefined, me ? 0.9 : 0.6); if (!me && ctx.near(p.x, p.y, 240) && A) A.play('warn'); }
        return true;
      }
      if (cph === 4) { v.windUid = -1; if (me) ctx.HUD.toast(e[3] === 1 ? ck.name + '　已取消' : ck.name + '被打斷了', '#aab4c4'); return true; }
      if (cph === 32) {                                   // 香霧散出來：['cs', id, 32, 持續秒數, 格, uid, 半徑]
        v.windUid = -1;
        if (me) ctx.HUD.toast(ck.name + '　' + (e[3] || ck.duration) + ' 秒（霧裡的敵人每 ' + ck.every + ' 秒一層慾望，滿 ' + ck.stacks + ' 層觸發）', ck.color);
        if (!p || q) return true;
        r = e[6] || ck.radius; v.hazeR = r;
        addWave(p.x, p.y, 6, r, 0.45, PK[3], 3); addWave(p.x, p.y, 4, r * 0.6, 0.32, PK[5], 1);
        hearts(p.x, p.y - 4, 8, 90); burst(p.x, p.y, 14, 120, 0.5, PK);
        if (A) { A.play('smoke', p.x, p.y, undefined, me ? 1 : 0.6); A.play('charm', p.x, p.y, undefined, me ? 0.8 : 0.5); }
        if (me) F.shake(2.5, 0.18);
        return true;
      }
      if (cph === 33) { if (me && !e[3]) ctx.HUD.toast(ck.name + '結束', '#aab4c4'); if (p && !q) { addWave(p.x, p.y, 30, 6, 0.3, PK[2], 1); r = v.hazeR || ck.radius; RS.add('pool', { x: p.x, y: p.y, r: r * 0.9, m: 'allure', dim: 2, al: 0.6, t: 2.4 }); RS.add('ring', { x: p.x, y: p.y, r: r * 0.95, th: 8, m: 'allure', dim: 2, al: 0.6, t: 2.2 }); } return true; }      // V0.31：香霧散掉的那一刻轉成殘留
      return true;
    }
    if (kd === 'pride' || kd === 'envy') {                // ['cs', id, 1, 目標, 格, uid, 目標 x, y（envy 再多一個：搶到幾個）]
      if (cph !== 1) return true;
      setCast(v, kd, t);
      tp = ctx.entOf(e[3]); x = tp ? tp.x : e[6]; y = tp ? tp.y : e[7];
      if (me) ctx.HUD.toast(ck.name, ck.color);
      if (q) return true;
      if (kd === 'pride') {                               // 一道暗金的光指過去，王冠砸在他頭上
        if (beams.length < 6) beams.push({ fid: id, tid: e[3], x0: p ? p.x : x, y0: p ? p.y : y, x1: x, y1: y, age: 0, dur: 0.4 });
        addWave(x, y, 16, 4, 0.25, GLD[3], 2); streak(p, x, y, 5, 'gold', 0.36, 0.9);
        if (A) A.play('focus', x, y, undefined, me ? 0.9 : 0.6);
      } else {                                            // 影手伸過去抓住
        if (arms.length < 4) arms.push({ fid: id, tid: e[3], x0: p ? p.x : x, y0: p ? p.y : y, x1: x, y1: y, age: 0, dur: 0.6 });
        addWave(x, y, 18, 5, 0.3, GRN[2], 2); streak(p, x, y, 9, GRN[2], 0.5, 1.8);
        if (A) A.play('whiff', x, y, undefined, me ? 0.8 : 0.5);
      }
      return true;
    }
    // 暴怒的粉碎
    if (cph === 30) {                                     // 躍起：['cs', id, 30, 砸向誰, 格, uid, 起點 x, y, 落點 x, y, 滯空秒數, 半徑]
      v.leap = { x0: e[6], y0: e[7], x1: e[8], y1: e[9], t0: t, dur: e[10] || ck.leapTime, top: 30 + Math.min(14, Math.hypot(e[8] - e[6], e[9] - e[7]) * 0.1) };
      v.swingT = -9;
      if (me) ctx.HUD.toast(ck.name, ck.color);
      if (q) return true;
      if (warns.length < 6) warns.push({ x: e[8], y: e[9], r: e[11] || ck.radius, age: 0, dur: (e[10] || ck.leapTime) + 0.03 });
      RS.add('ring', { x: e[6], y: e[7] + 3, r: 16, th: 6, m: RED[2], at: 0.2, t: 0.9 });
      addWave(e[6], e[7] + 3, 4, 18, 0.22, RED[3], 2); F.dust(e[6], e[7] + 4, 8, 60); burst(e[6], e[7], 8, 70, 0.35, RED);
      if (A) A.play('leap', e[6], e[7], undefined, me ? 1 : 0.7);
      if (me) F.shake(3, 0.16); else if (ctx.near(e[8], e[9], (e[11] || ck.radius) + 60) && A) A.play('warn');
      return true;
    }
    if (cph === 31) {                                     // 落地：['cs', id, 31, 打中幾人, 格, uid, x, y, 半徑, 生命越低多出來的傷害 %]
      x = e[6]; y = e[7]; r = e[8] || ck.radius;
      var pw = clamp01((e[9] || 0) / Math.max(1, (ck.lowHp || 0.5) * 100)), R = Math.round(r * (0.95 + 0.35 * pw));      // 生命越低、多出來的傷害越多：龜裂越大、越震
      v.leap = null; v.landT = t; v.airH = 0;
      if (q) return true;
      RS.mark('crack', { x: x, y: y + 3, r: R, n: 9 + Math.round(3 * pw), th: 3 + pw, m: RED[2], t: 6 + 2 * pw }); RS.add('burst', { x: x, y: y + 3, r: r * 0.95, n: 15, m: RED[2], at: 0.28, t: 1.2 }); RS.add('pool', { x: x, y: y + 3, r: r * 0.55, m: 'dust', dim: 1, at: 0.34, t: 1.2 });      // V0.31：龜裂改成地面痕跡（先透著猩紅的光、慢慢冷卻成黑縫）
      addWave(x, y + 3, 5, r, 0.3, RED[3], 4); addWave(x, y + 3, 3, r * 0.7, 0.24, '#ffffff', 2); if (pw > 0.3) addWave(x, y + 3, 8, r * (1.1 + 0.3 * pw), 0.4, RED[2], 2);
      burst(x, y, 16 + Math.round(12 * pw), 150 + 60 * pw, 0.5, RED); F.dust(x, y + 5, 12, 90);
      for (i = 0; i < 8; i++) { a = i / 8 * 6.2832 + 0.3; sparks(x + Math.cos(a) * r * 0.5, y + 3 + Math.sin(a) * r * 0.4, a, 2, 120, 0.4, RED); }
      if (A) { A.play('slambig', x, y, undefined, 0.7 + 0.3 * pw); A.play('explode', x, y, undefined, 0.35 + 0.25 * pw); }
      if (me) { F.shake(9 + 6 * pw, 0.36 + 0.2 * pw); F.hitstop(F.STOP.big); if (!e[3]) ctx.HUD.toast('沒砸到人', '#aab4c4'); }
      else if (ctx.near(x, y, 130)) F.shake(6 + 4 * pw, 0.4); else if (ctx.near(x, y, 300)) F.shake(2.5 + 2 * pw, 0.3);
      return true;
    }
    return true;
  }

  function stageText(cdef, st) { var T = cdef.craving.tiers[st - 1]; return T ? T.name : '第 ' + st + ' 階段'; }
  /*
   * 魅魔這一類的其他事件（game.js 的 onEvent 交過來）：
   *   crv 升階、stl 第二套還鎖著、chm / chx 魅惑與結束、lch 回復生命、abj 卑賤之物、bow 俯首、env 奪取、dsr / dsx 慾望層數與抽取、kis 飛吻結束、pit 深淵消失
   */
  function onEvent(e, t, ctx) {
    var type = e[0], id = e[1], v = ctx.V(id), p = ctx.entOf(id), F = FX(), A = Audio(), me = id === ctx.me, q = ctx.quiet, cdef, o, i, a, x, y;
    switch (type) {
      case 'crv': {                                       // ['crv', 玩家, 現在第幾階, 擊殺幾人, 原因, 1 = 這一次獲得了 noble 的狀態]
        var st = e[2] | 0, was = v.alStage === undefined ? st - 1 : v.alStage, noble = !!e[5];
        cdef = ctx.charOfId(id); v.alStage = st;
        if (!cdef.craving || st <= was || st < 2) return;
        var T = cdef.craving.tiers[st - 1], nb = cdef.noble, col = noble && nb ? nb.color : cdef.craving.color;
        if (noble) { v.alFormT = t; v.alForm = 2; }
        setCast(v, 'stage', t);
        if (me) {
          if (ctx.HUD.stageUp) ctx.HUD.stageUp(st, cdef);
          else ctx.HUD.toastNext(cdef.craving.stack + '　' + stageText(cdef, st) + (noble && nb ? '　獲得「' + nb.state + '」' : '') + (T && T.note ? '\n' + T.note : ''), col, 'tier');
        }
        if (!p || q) return;
        x = p.x; y = p.y;
        if (noble) {                                      // 變身：光柱、愛心和黑紫的羽毛一起爆開、一圈粉紅一圈金
          RS.add('burst', { x: x, y: y + 2, r: 40, n: 15, m: 'allure', at: 0.5, t: 2.4 }); RS.add('pool', { x: x, y: y + 2, r: 24, m: 'allure', at: 0.55, t: 2.8 }); RS.mark('scorch', { x: x, y: y + 3, r: 14, m: 'allure', t: 6 });      // V0.31
          addPop('pillar', x, y, 0.9, 8); addWave(x, y, 4, 46, 0.45, PK[3], 4); addWave(x, y, 4, 30, 0.35, '#ffffff', 2); addWave(x, y, 8, 60, 0.6, GLD[3], 2);
          hearts(x, y - 6, 10, 110); feathers(x, y - 6, 16, 110); burst(x, y - 4, 14, 130, 0.6, VIO); glitter(x, y - 20, 10, 24, GLD);
        } else {                                          // 第三階段：猩紅與金的兩圈往裡收、再往外炸
          RS.add('burst', { x: x, y: y + 2, r: 42, n: 17, m: RED[2], at: 0.45, t: 2.2 }); RS.add('ring', { x: x, y: y + 2, r: 34, th: 8, m: 'gold', at: 0.45, t: 2.2 });
          addPop('pillar', x, y, 0.6, 5); addWave(x, y, 44, 6, 0.3, RED[2], 3); addWave(x, y, 6, 50, 0.5, GLD[3], 3); addWave(x, y, 4, 34, 0.4, PK[3], 2);
          hearts(x, y - 6, 8, 120, 5, 'r'); burst(x, y - 4, 16, 140, 0.55, GLD); feathers(x, y - 6, 8, 90);
        }
        if (seen(x, y)) { F.number(x, y - 26, stageText(cdef, st), PK[4], 1.2); if (noble && nb) F.number(x, y - 38, nb.state, GLD[3], 1.25); }
        if (A) { A.play('stageup', x, y, undefined, me ? 1 : 0.6); A.play('charged', x, y, undefined, me ? 0.8 : 0.5); }
        if (me) { F.shake(noble ? 6 : 4.5, 0.4); F.hitstop(0.06); } else if (ctx.near(x, y, 240)) F.shake(2.5, 0.3);
        return;
      }
      case 'stl': if (me) { ctx.HUD.toast(e[3] > 0 ? '還要 ' + e[3] + ' 層淚水' : '第 ' + (e[2] || 2) + ' 階段解鎖第二組技能', '#aab4c4'); if (A) A.play('dry'); } return;
      case 'chm': {                                       // ['chm', 被魅惑的人, 幾秒, 誰, 來源]
        v.charmBy = e[3] || 0; v.charmT = t;
        cdef = e[3] ? ctx.charOfId(e[3]) : null;
        var cn = (cdef && cdef.charm && cdef.charm.name) || '魅惑';
        if (me) { ctx.HUD.toast('被 ' + ctx.nameOf(e[3]) + ' ' + cn + '：' + (Math.round(e[2] * 10) / 10) + ' 秒內不能操作', PK[3]); if (!q) { if (A) A.play('warn'); F.shake(3, 0.2); } }
        else if (e[3] === ctx.me) ctx.HUD.toast(cn + '了 ' + ctx.nameOf(id) + '（' + (Math.round(e[2] * 10) / 10) + ' 秒）', PK[4]);
        if (!p || q) return;
        addPop('heart', p.x, p.y - 14, 0.6); hearts(p.x, p.y - 8, 6, 60); addWave(p.x, p.y, 16, 5, 0.26, PK[3], 2);
        if (seen(p.x, p.y)) F.number(p.x, p.y - 22, cn, PK[4], 1.1);
        if (A) A.play('charm', p.x, p.y, undefined, me || e[3] === ctx.me ? 1 : 0.5);
        return;
      }
      case 'chx': v.charmBy = 0; if (v.fled) { v.fled = false; return; } if (p && !q) { addWave(p.x, p.y - 6, 3, 12, 0.2, PK[4], 1); hearts(p.x, p.y - 10, 2, 30, 3, 'd'); } return;
      case 'lch': {                                       // ['lch', 回復的人, 回復多少, 從誰身上, 來源（0 魅惑期間的傷害、1 武器的 hitHeal）]
        o = ctx.entOf(e[3]);
        if (!p || q) return;
        if (o) addStream(o.x, o.y - 4, id, p.x, p.y, e[4] ? VIO : PK, e[4] ? 5 : 7, e[4] ? 0.35 : 0.5);
        if (seen(p.x, p.y)) F.number(p.x + (e[4] ? 6 : -6), p.y - 10, '+' + (e[2] || 0), e[4] ? VIO[4] : PK[4], 0.85);
        return;
      }
      case 'abj': {                                       // ['abj', 被施加的人, 幾秒, 誰]
        cdef = e[3] ? ctx.charOfId(e[3]) : null;
        var an = (cdef && cdef.abject && cdef.abject.state) || '流血';
        if (me) ctx.HUD.toast(an + '：流血、移動變慢（' + (e[2] || 0) + ' 秒）', ABJ[2]);
        if (!p || q) return;
        for (i = 0; i < 6 && seen(p.x, p.y); i++) { a = i / 6 * 6.2832; sparks(p.x + Math.cos(a) * 5, p.y + Math.sin(a) * 4, a, 2, 60, 0.3, ['', '', ABJ[0], ABJ[1], ABJ[2]]); }
        addWave(p.x, p.y, 12, 4, 0.22, ABJ[2], 2);
        if (seen(p.x, p.y)) F.number(p.x, p.y - 18, an, ABJ[2], 0.95);
        return;
      }
      case 'bow': {                                       // ['bow', 被烙印的人, 幾秒, 誰]
        v.bowT = t;
        if (me) { ctx.HUD.toast('被 ' + ctx.nameOf(e[3]) + ' 烙上「俯首」：' + (e[2] || 0) + ' 秒內受到他的傷害增加', GLD[3]); if (A && !q) A.play('warn'); }
        if (!p || q) return;
        sparks(p.x, p.y - 14, -1.57, 6, 60, 3.2, GLD);
        if (seen(p.x, p.y)) F.number(p.x, p.y - 26, '俯首', GLD[3], 1);
        return;
      }
      case 'env': {                                       // ['env', 施放者, 目標, 幾秒, 搶到幾個限時增益, 自己的加成 %]
        o = ctx.entOf(e[2]);
        var ek = C.skillOfKind(ctx.charOfId(id), 'envy'), en = ek ? ek.name : '奪取';
        if (me) ctx.HUD.toast(en + '：傷害與移速 +' + (e[5] || 0) + '%（' + (e[3] || 0) + ' 秒）' + (e[4] ? '　搶到 ' + e[4] + ' 個增益' : ''), GRN[4]);
        else if (e[2] === ctx.me) ctx.HUD.toast('被 ' + ctx.nameOf(id) + ' 的' + en + '抓住：傷害與移速降低（' + (e[3] || 0) + ' 秒）' + (ek && ek.mute ? '，技能封鎖 ' + ek.mute + ' 秒' : ''), GRN[3]);
        if (q || !o) return;
        for (i = 0; i <= Math.min(2, e[4] || 0); i++) addStream(o.x + rnd(-4, 4), o.y - 4 + rnd(-4, 4), id, p ? p.x : o.x, p ? p.y : o.y, GRN, 8, 0.55 + i * 0.12);      // 墨綠的光從目標流回魅魔（每搶到一個多一縷）
        if (p) { addWave(p.x, p.y, 4, 20, 0.3, GRN[3], 2); burst(p.x, p.y, 8, 60, 0.4, GRN); }
        if (A) A.play('charged', o.x, o.y, undefined, me || e[2] === ctx.me ? 0.8 : 0.4);
        return;
      }
      case 'dsr': {                                       // ['dsr', 目標, 現在幾層慾望, 誰]
        if (!p || q || !e[2]) return;
        if (seen(p.x, p.y)) spawn(p.x, p.y - 16, 0, -16, 0.5, 'w', 5, 2, 1);
        addWave(p.x, p.y - 14, 2, 8, 0.18, PK[4], 1);
        if (me && e[2] === 1) ctx.HUD.toast('在香霧裡累積慾望：滿了會被魅惑並抽走生命', PK[4]);
        return;
      }
      case 'dsx': {                                       // ['dsx', 目標, 誰, 抽走多少, 回復多少]
        o = ctx.entOf(e[2]);
        if (e[2] === ctx.me) ctx.HUD.toast('慾望滿了：抽走 ' + ctx.nameOf(id) + ' ' + (e[3] || 0) + ' 生命，回復 ' + (e[4] || 0), PK[4]);
        if (!p || q) return;
        addPop('hbreak', p.x, p.y - 16, 0.45); hearts(p.x, p.y - 12, 8, 90, 5);
        if (o) { addStream(p.x, p.y - 4, e[2], o.x, o.y, PK, 9, 0.55); addStream(p.x, p.y - 8, e[2], o.x, o.y, PK, 6, 0.7); if (e[4] && seen(o.x, o.y)) F.number(o.x, o.y - 14, '+' + e[4], PK[4], 1.1); }
        return;
      }
      case 'kis': {                                       // ['kis', 主人, 階段（2 打中、0 消失）, x, y, 飛吻的編號, 打中誰]
        for (i = 0; i < kisses.length; i++) if (kisses[i].id === e[5] && kisses[i].o === id) { kisses.splice(i, 1); break; }
        if (q) return;
        if (e[2] === 2) { if (e[6]) ctx.V(e[6]).kissT = t; }      // 唇印印在他身上（愛心炸開在 hit 事件）
        else { RS.add('pool', { x: e[3], y: e[4], r: 9, m: 'allure', at: 0.16, t: 0.5 }); addWave(e[3], e[4] - 5, 2, 9, 0.2, PK[3], 1); hearts(e[3], e[4] - 5, 3, 30, 3); }
        return;
      }
      case 'pit': {                                       // ['pit', 主人, 0, x, y, 深淵的編號]：合起來
        if (q) return;
        o = null; var ps = PA.Net ? PA.Net.pits : null;
        for (i = 0; ps && i < ps.length; i++) if (ps[i].id === e[5]) o = ps[i];
        addWave(e[3], e[4], o ? o.r : 60, 4, 0.3, VIO[3], 2); burst(e[3], e[4], 10, 60, 0.4, VIO);
        return;
      }
    }
  }

  function reset() {
    var i;
    pN = 0; arcs.length = waves.length = beams.length = arms.length = kisses.length = warns.length = pops.length = streams.length = 0;
    edgeK = 0;
  }
  // 出錯只記一次、畫布狀態還回去（draws = 這個函式會動到畫布）
  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Allure.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }

  PA.Allure = {
    kinds: KINDS, isMine: isMine, colorOf: colorOf, form2: form2, PK: PK,
    pose: guard('pose', pose, false, -1), lift: guard('lift', lift, false, 8), floatH: guard('floatH', floatH, false, 0),
    under: guard('under', under, true), over: guard('over', over, true), maw: guard('maw', maw, true),
    drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true),
    update: guard('update', update, false), ambient: guard('ambient', ambient, false),
    swing: guard('swing', swing, false), onHit: guard('onHit', onHit, false), muzzle: guard('muzzle', muzzle, false), mawEnd: guard('mawEnd', mawEnd, false),
    onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent, false), onSwap: guard('onSwap', onSwap, false), onDeath: guard('onDeath', onDeath, false),
    reset: reset,
    debug: {
      calls: calls, glyph: glyph, pitOf: pitOf, hazeOf: hazeOf,
      get parts() { return pN; }, get pops() { return pops.length; }, get kisses() { return kisses.length; },
      get waves() { return waves.length; }, get edge() { return edgeK; }, get streams() { return streams.length; }
    }
  };
})();
