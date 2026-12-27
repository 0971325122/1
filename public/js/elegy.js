/*
 * PIXEL ARENA - 角色「女妖」的畫面（V0.51）：姿勢、身邊的蝴蝶、咒言、停在敵人身上的生蝶與死蝶、引爆與連鎖、三個技能、無盡悲嘆、小白花、倒下
 *
 * 伺服器的事件、快照格式寫在 server/banshee.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/banshee.js（PA.Banshee）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Elegy（找「V0.51」）：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() → under()、over()；draw()：drawGround()（人的底下）、drawBloom()（小白花）、drawTop()（最上層）、drawScreen()；屍體 → corpse()
 *   game.js     shot 事件 → onShot()；cs 事件 → onSkill()；v 開頭的事件 → onEvent()；onHit() → onHit()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()
 *   effects.js  畫子彈 → bullet()
 *
 * 手稿背面（V0.53，第二組技能）的畫面在 public/js/verso.js，由這裡轉過去。
 * 小白花只從 Net.me.gv 來，伺服器只送給本人。蝴蝶是逐格的像素圖（四格拍翅膀），每一格第一次用到才畫、存起來（img()）。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Banshee, RS = PA.Residue, FL = PA.CFG.FL;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [], KINDS = { condole: 1, lament: 1, keening: 1, resound: 2, rewrite: 2, stillsong: 2 }, VS = PA.Verso;      // 2 = 手稿背面的，畫在 verso.js（V0.53）
  // 顏色：L 生蝶（暗 → 亮）、D 死蝶（黑 → 暗紅 → 亮紅）、K 夜色和墨
  var L = ['#2c4660', '#5f8fb8', '#8fc4ec', '#bfe4ff', '#f4fbff'], D = ['#0f0a10', '#241119', '#4a1522', '#8a2036', '#d2445c'], K = ['#0b0910', '#1a1622', '#3a3348', '#6e6590', '#b3a9d2'];
  var errSeen = {}, calls = {}, store = {}, made = 0, moths = [], bits = [], shots = [], dark = 0, landed = {}, MAX = 190;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isBanshee(c) { return !!c && !!c.look && c.look.head === 'banshee'; }
  function her() { return C.get('banshee'); }
  function tearsOf(e, c) { return c && c.tears ? C.tearsOfBits(c, e.ps || 0) : 0; }
  function tierOf(n) { var m = C.tearMods(her(), n); return m ? Math.min(3, m.stage) : 0; }
  function img(key, w, h, draw) { var s = store[key], c; if (s) return s; c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); made++; return (store[key] = c); }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }

  // ---------------------------------------------------------------- 蝴蝶：俯視、四格拍翅膀（張開、半收、收起、半收）。W 翅膀外緣、w 翅膀、s 斑點、b 身體
  var BIG = [
    ['WW.....WW', 'WwwW.WwwW', 'WwswbwswW', '.WwwbwwW.', '..WwbwW..', '.WwsbswW.', '.WwW.WwW.', '..W...W..'],
    ['.WW...WW.', '.WwW.WwW.', '.WwwbwwW.', '..WwbwW..', '..WwbwW..', '..WsbsW..', '..Ww.wW..', '...W.W...'],
    ['...W.W...', '...WbW...', '...wbw...', '...wbw...', '...wbw...', '...WbW...', '....b....', '.........']
  ], TINY = [['W...W', 'WwbwW', '.wbw.', 'WwbwW', '.W.W.'], ['.W.W.', '.WbW.', '.wbw.', '.WbW.', '..b..'], ['..W..', '..b..', '..b..', '..W..', '.....']], FLAP = [0, 1, 2, 1];
  // k：0 生蝶、1 死蝶、2 燒成灰的；tiny = 小隻的
  function mothImg(k, f, tiny) {
    f = FLAP[((f % 4) + 4) % 4]; return img('m' + k + f + (tiny ? 't' : ''), 11, 11, function (g) {
      var rows = (tiny ? TINY : BIG)[f], P = [{ W: L[4], w: L[3], s: L[1], b: L[0], o: 'rgba(95,143,184,0.34)' }, { W: D[3], w: D[1], s: D[4], b: D[2], o: 'rgba(210,68,92,0.24)' }, { W: K[3], w: K[1], s: K[2], b: K[0], o: 'rgba(11,9,16,0)' }][k], ox = (11 - rows[0].length) >> 1, oy = (11 - rows.length) >> 1, x, y, c;
      g.fillStyle = P.o; for (y = 0; y < rows.length; y++) for (x = 0; x < rows[y].length; x++) if (rows[y][x] !== '.') { g.fillRect(ox + x - 1, oy + y, 3, 1); g.fillRect(ox + x, oy + y - 1, 1, 3); }
      for (y = 0; y < rows.length; y++) for (x = 0; x < rows[y].length; x++) { c = rows[y][x]; if (c !== '.') { g.clearRect(ox + x, oy + y, 1, 1); g.fillStyle = P[c]; g.fillRect(ox + x, oy + y, 1, 1); } }
    });
  }
  // 小白花：三格搖曳；gone 0 ~ 3 = 花瓣掉了幾片。五片花瓣各 3×3，外面描一圈深色（地上多半有血和掉落的東西，不描看不到）
  var STEM = [[0, 0], [0, 0], [0, 0], [1, 0], [1, 0], [1, 0], [1, 0]], PETAL = [[0, -3], [3, -1], [-3, -1], [2, 2], [-2, 2]];
  function flowerImg(f, gone) {
    return img('fl' + f + gone, 17, 21, function (g) {
      var px = {}, s = f - 1, i, x, y, k; function p(a, b, c) { px[a + ',' + b] = c; }
      for (i = 0; i < 7; i++) p(8 + STEM[i][0] * s, 19 - i, i % 2 ? '#5f8a6c' : '#3f5f4c'); p(6, 17, '#5f8a6c'); p(7, 18, '#3f5f4c'); p(10, 16, '#5f8a6c'); p(9, 17, '#3f5f4c');
      for (i = gone; i < 5; i++) for (y = -1; y < 2; y++) for (x = -1; x < 2; x++) if (!(x && y) || (x * PETAL[i][0] <= 0 && y * PETAL[i][1] <= 0)) p(8 + s + PETAL[i][0] + x, 8 + PETAL[i][1] + y, x * PETAL[i][0] + y * PETAL[i][1] < 0 ? '#cfdcec' : '#ffffff');
      for (y = -1; y < 2; y++) for (x = -1; x < 2; x++) if (!(x && y)) p(8 + s + x, 8 + y, x || y ? '#ffe9a8' : '#e0b45c');
      g.fillStyle = '#14161f'; for (k in px) { x = +k.split(',')[0]; y = +k.split(',')[1]; g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); }
      for (k in px) { g.fillStyle = px[k]; g.fillRect(+k.split(',')[0], +k.split(',')[1], 1, 1); }
    });
  }
  // 一個字（咒言的筆畫）：3×4 的小字，每一個都不一樣
  function glyph(g, x, y, n, col) { var i; g.fillStyle = col; for (i = 0; i < 12; i++) if (i % 3 === 1 ? hash(n, i) < 0.72 : hash(n, i + 7) < 0.46) g.fillRect(x + i % 3, y + (i / 3 | 0), 1, 1); }

  // ---------------------------------------------------------------- 一次性的東西
  // 飛出去的蝴蝶。o = { k 種類, tiny, home [x, y] 往這裡飛, id 跟著誰, up 一直往上, z 晃的幅度, wait 晚幾秒 }
  function moth(x, y, vx, vy, dur, o) { if (moths.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 60)) return; var m = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, k: 0, f0: (Math.random() * 4) | 0, s: Math.random() * TAU, z: 1, drag: 1.1, fps: rnd(11, 16) }, i; for (i in o) m[i] = o[i]; if (m.wait) m.t = -m.wait; moths.push(m); }
  function swarm(x, y, n, speed, dur, o, dir, spread) { if (low()) n = Math.ceil(n * 0.55); for (var i = 0; i < n; i++) { var a = dir === undefined ? i / n * TAU + rnd(-0.25, 0.25) : dir + rnd(-spread, spread), s = speed * rnd(0.45, 1); moth(x + Math.cos(a) * 4, y + Math.sin(a) * 4, Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.7, 1.1), Object.assign({ tiny: Math.random() < 0.55 }, o)); } }
  function bit(x, y, vx, vy, dur, o) { if (bits.length < 170 && seen(x, y)) { var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: K[3], s: 1, g: 0, n: -1 }, i; for (i in o) b[i] = o[i]; bits.push(b); } }
  function ash(x, y, n, speed) { for (var i = 0; i < n; i++) { var a = Math.random() * TAU, s = speed * rnd(0.3, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s - 12, rnd(0.5, 1.2), { c: [D[4], D[3], K[3], K[2], K[1]][(Math.random() * 5) | 0], s: Math.random() < 0.35 ? 2 : 1, g: -18 }); } }
  function words(x, y, n, speed, dir, spread) { for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.4, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.35, 0.8), { n: (Math.random() * 90) | 0, c: Math.random() < 0.6 ? K[0] : K[2] }); } }
  function shot(k, x, y, dur, o) { if (shots.length > 60) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {};
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1; var s = PS; if (v.moving) v.bsMv = now;
    s.t = now + (v.idle || 0); s.moving = v.bsMv !== undefined && now - v.bsMv >= 0 && now - v.bsMv < 0.09; s.tier = tierOf(tearsOf(e, cdef)); s.chant = v.bsSh !== undefined ? now - v.bsSh : undefined; s.cast = v.bsCa !== undefined ? now - v.bsCa : undefined;
    s.keen = e.act === ACT.KEEN; s.wail = e.act === ACT.WAIL; s.fall = undefined; return MD.pick(s);
  }
  function lift() { return MD ? MD.LIFT : 8; }
  function mothsOn(id) { var l = Net().mo || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function marked(e, ch) { return !!(ch && ch.banshee) || VS.marked(e.id) || !!(Net().mo && Net().mo.length && mothsOn(e.id)); }

  // 人的底下：吟唱的時候一圈一圈的字往她收進來；十層淚水腳下一圈淚水的漣漪
  function under(g, e, v, now, x, y, ch, p, dir) {
    if (!ch || !ch.banshee) return; var c = C.at(e.ch), n = tearsOf(e, c), i, a, r, f;
    if (n >= c.tears.max) { f = Math.floor(now * 6) % 9; for (var k = 0; k < 2; k++) { r = 8 + ((f + k * 4) % 9) * 1.8; g.fillStyle = r > 18 ? L[0] : L[1]; for (i = 0; i < 26; i++) { if (hash(i, k + (f >> 1)) < (r - 6) / 22) continue; a = i / 26 * TAU; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + 7 + Math.sin(a) * r * 0.62), 1, 1); } } }
    if (e.act === ACT.KEEN && !C.setOfBits(c, e.ps || 0)) { f = now * 1.6 % 1; for (i = 0; i < 18; i++) { a = i / 18 * TAU + (i & 1) * 0.12; r = 13 + (1 - (f + (i % 3) / 3) % 1) * 34; glyph(g, Math.round(x + Math.cos(a) * r) - 1, Math.round(y + Math.sin(a) * r) - 2, i + Math.floor(now * 1.6) * 7, r < 26 ? L[4] : r < 36 ? K[4] : K[3]); } }
  }
  // 圍著她轉的蝴蝶：一圈歪歪扭扭的軌跡，一白一黑。n 隻
  function orbitOf(i, n, now, wide) { var w = 0.55 + hash(i, 3) * 0.5, a = now * w * (i & 1 ? 1 : -1) + i / n * TAU, r = (14 + hash(i, 5) * 8) * wide + Math.sin(now * 1.7 + i * 2.1) * 3; return [Math.cos(a) * r, Math.sin(a) * r * 0.86 - 5 + Math.sin(now * 2.6 + i) * 3]; }
  // 停在身上的位置：左右肩、背、腰…八個固定的點，生蝶在前半、死蝶在後半，輪流
  var SPOT = [[-6, -9], [5, -4], [-3, 0], [7, -11], [6, 2], [-7, -3], [1, -12], [0, -5], [-9, -7], [9, -7]];
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    VS.over(g, e, v, now, x, y);
    var m = mothsOn(e.id), i, q, n, f, k;
    if (m && !(e.act === ACT.AIR || e.act === ACT.BAT)) {
      for (k = 0; k < 2; k++) for (i = 0; i < m[1 + k]; i++) {
        q = SPOT[(i * 2 + k) % 10]; n = m[1 + k]; f = Math.floor(now * (n >= 3 ? 17 : 5) + i * 1.7 + k * 0.8); if (n < 3 && f % 9 > 4) f = 0;      // 平常停著、偶爾拍一下；快滿的時候一直拍
        if (m[3 + k] < 1.2 && Math.floor(now * 9) % 3 === 0) continue;                                                        // 快散掉了：一閃一閃
        mid(g, mothImg(k, f, false), x + q[0] + (n >= 3 ? (Math.floor(now * 22 + i) & 1) : 0), y + q[1] - (n >= 3 ? 1 : 0));
      }
    }
    if (!ch || !ch.banshee || (e.fl & FL.DOWN)) return;
    var c = C.at(e.ch), t = tearsOf(e, c), wail = e.act === ACT.WAIL; n = wail ? 16 : Math.min(12, 3 + Math.floor(t * 0.8) + (t >= c.tears.max ? 1 : 0)); if (low()) n = Math.ceil(n * 0.6);
    for (i = 0; i < n; i++) { q = orbitOf(i, n, now + (v.idle || 0), wail ? 1.55 : 0.92 + t * 0.03); mid(g, mothImg(i & 1, Math.floor(now * 11 + i * 1.3), i % 3 !== 0), x + q[0], y + q[1]); }
  }

  // 咒言（effects.js 畫子彈的時候叫）：一行黑色的字，最前面一個字的顏色看得出附的是哪一種
  function bullet(g, b) {
    var n = Math.min(7, 1 + Math.floor(b.dist / 7)), i, d, x, y, s = (b.id || 1) * 13, w;
    for (i = n - 1; i >= 0; i--) { d = i * 4.6; x = b.x - b.ux * d; y = b.y - b.uy * d + Math.sin(b.dist * 0.09 - i * 0.7) * 1.3; w = Math.round(x) - 1; g.fillStyle = i ? 'rgba(179,169,210,0.42)' : (b.mt === 2 ? 'rgba(210,68,92,0.6)' : 'rgba(191,228,255,0.62)'); g.fillRect(w - 1, Math.round(y) - 3, 5, 6); glyph(g, w, Math.round(y) - 2, s + i, i ? K[0] : (b.mt === 2 ? D[0] : L[0])); }
  }

  // ---------------------------------------------------------------- 小白花（只有自己看得到）：畫在屍體和掉落物的上面、人的下面，花莖插在他倒下的位置
  function drawBloom(g, cam, now) {
    var l = Net().me && Net().me.gv || NONE, i, o; g.globalAlpha = 1;
    for (i = 0; i < l.length; i++) { o = l[i]; if (seen(o[0], o[1], 24)) g.drawImage(flowerImg([0, 1, 2, 1][Math.floor(now * 2.4 + i) % 4], o[2] < 0.6 ? 3 : o[2] < 1.2 ? 2 : o[2] < 1.8 ? 1 : 0), Math.round(o[0]) - 8, Math.round(o[1]) - 19); }
  }
  // ---------------------------------------------------------------- 地上：Q 的預告
  function drawGround(g, cam, now) {
    var i, s, f, a, r, k; g.globalAlpha = 1;
    for (i = 0; i < shots.length; i++) {
      s = shots[i]; if (s.k !== 'pit') continue; f = clamp01(s.t / s.dur); k = Math.max(20, Math.round(s.r * 0.9)); g.fillStyle = D[3];
      for (a = 0; a < k; a++) { if ((a + Math.floor(s.t * 40)) % 5 > 2) continue; r = a / k * TAU; g.fillRect(Math.round(s.x + Math.cos(r) * s.r), Math.round(s.y + Math.sin(r) * s.r), 2, 1); } g.fillStyle = D[2]; r = s.r * (1 - f); for (a = 0; a < k; a += 2) g.fillRect(Math.round(s.x + Math.cos(a / k * TAU) * r), Math.round(s.y + Math.sin(a / k * TAU) * r), 1, 1);
    }
  }
  // ---------------------------------------------------------------- 蓋在人身上的：哭聲的波、飛著的蝴蝶、灰燼
  function wave(g, s) {
    var f = s.t / s.dur, i, j, n, a, r; for (j = 0; j < s.n; j++) { r = s.r * clamp01(f * 1.35 - j * 0.12); if (r < 6 || r >= s.r) continue; n = Math.round(r * 1.5); g.fillStyle = [s.c, s.c2, K[3]][j % 3]; for (i = 0; i < n; i++) { if (hash(i >> 1, j + 3) < 0.04 + f * 0.5) continue; a = i / n * TAU; var rr = r + Math.sin(a * 9 + j * 2 + s.t * 14) * 2.4; g.fillRect(Math.round(s.x + Math.cos(a) * rr), Math.round(s.y + Math.sin(a) * rr), j < 2 ? 2 : 1, j < 2 ? 2 : 1); } }
  }
  function drawTop(g, cam, now, ents) {
    var i, s, m, f, x, y; g.globalAlpha = 1; VS.drawTop(g, cam, now);
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.t >= 0 && s.k === 'wave' && seen(s.x, s.y, s.r)) wave(g, s); }
    for (i = 0; i < bits.length; i++) { m = bits[i]; f = m.t / m.dur; x = Math.round(m.x); y = Math.round(m.y); if (m.n >= 0) { if (f > 0.7 && (m.n & 1)) continue; glyph(g, x, y, m.n, m.c); } else { g.fillStyle = f > 0.6 ? K[1] : m.c; g.fillRect(x, y, f > 0.5 ? 1 : m.s, f > 0.5 ? 1 : m.s); } }
    for (i = 0; i < moths.length; i++) {
      m = moths[i]; if (m.t < 0) continue; f = m.t / m.dur; if (f > 0.8 && Math.floor(m.t * 26) & 1) continue;
      mid(g, mothImg(m.burn && f > 0.45 ? 2 : m.k, m.f0 + Math.floor(m.t * m.fps), m.tiny || f > 0.86), m.x + Math.sin(m.t * 9 + m.s) * 2.4 * m.z, m.y + Math.cos(m.t * 7 + m.s) * 1.8 * m.z);
    }
  }
  /*
   * 整個畫面（無盡悲嘆）：天色分三階暗下來，蝴蝶一群一群橫過畫面。哭的人在畫面附近才有；畫面中間留一塊看得清楚的地方
   */
  function wailer(ents) { var i, me = Net().mine, e; if (!ents || !me) return null; for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.act === ACT.WAIL && e.alive && Math.hypot(e.x - me[1], e.y - me[2]) < 330) return e; } return null; }
  function drawScreen(g, cam, W, H, now, ents) {
    VS.drawScreen(g, cam, W, H, now); g.globalAlpha = 1;
    var e = wailer(ents), i, n, x, y, r, q, big; dark += ((e ? 1 : 0) - dark) * 0.07; if (dark < 0.03) { dark = e ? dark : 0; return; }
    q = Math.ceil(dark * 3) / 3; g.globalAlpha = 1; g.fillStyle = 'rgba(9,9,24,' + (0.5 * q).toFixed(2) + ')'; g.fillRect(0, 0, W, H);
    n = Math.round((low() ? 40 : 130) * dark);
    for (i = 0; i < n; i++) {
      r = 26 + hash(i, 1) * 46; big = hash(i, 2) < 0.4; x = ((hash(i, 3) * (W + 60) + now * r * (i & 1 ? 1 : -0.8)) % (W + 60) + W + 60) % (W + 60) - 30; y = ((hash(i, 4) * (H + 40) - now * (8 + hash(i, 5) * 20)) % (H + 40) + H + 40) % (H + 40) - 20; y += Math.sin(now * 2 + i) * 9;
      if (Math.hypot(x - W / 2, (y - H / 2) * 1.2) < 56) continue; mid(g, mothImg(i & 1, Math.floor(now * 12 + i * 1.7), !big), x, y);
    }
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t, ents) {
    var i, m, h, d; api.now = t; VS.update(dt, t, ents); if (dt <= 0) return;
    for (i = moths.length - 1; i >= 0; i--) {
      m = moths[i]; m.t += dt; if (m.t >= m.dur) { if (m.burn) ash(m.x, m.y, 2, 16); moths.splice(i, 1); continue; } if (m.t < 0) continue;
      if (m.home) { h = m.home; d = Math.hypot(h[0] - m.x, h[1] - m.y) || 1; m.vx += ((h[0] - m.x) / d * m.pull - m.vx) * Math.min(1, dt * 7); m.vy += ((h[1] - m.y) / d * m.pull - m.vy) * Math.min(1, dt * 7); if (d < 5) { m.t = m.dur; } }
      else { m.vx *= Math.exp(-m.drag * dt); m.vy *= Math.exp(-m.drag * dt); if (m.up) m.vy -= m.up * dt; } m.x += m.vx * dt; m.y += m.vy * dt;
    }
    for (i = bits.length - 1; i >= 0; i--) { m = bits[i]; m.t += dt; if (m.t >= m.dur) { bits.splice(i, 1); continue; } m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-2.4 * dt); m.vy = m.vy * Math.exp(-2.4 * dt) + m.g * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
  }
  function ambient(e, v, t, cdef) {
    if (!isBanshee(cdef) || !e.alive) return;
    if (v.moving && t - (v.bsA || 0) > 0.32) { v.bsA = t; bit(e.x - Math.cos(e.aim) * 9 + rnd(-4, 4), e.y - Math.sin(e.aim) * 9 + rnd(-3, 5), 0, -4, 0.7, { c: Math.random() < 0.5 ? K[2] : L[1] }); }
    if (e.act === ACT.WAIL && t - (v.bsW || 0) > 0.07) { v.bsW = t; swarm(e.x, e.y - 6, 1, 70, 1.6, { k: Math.random() < 0.5 ? 0 : 1, up: 14 }); bit(e.x + rnd(-6, 6), e.y - 8, rnd(-10, 10), 26, 0.6, { c: L[3] }); }
    if (e.act === ACT.KEEN && t - (v.bsW || 0) > 0.16) { v.bsW = t; bit(e.x + Math.cos(e.aim) * 8 + rnd(-3, 3), e.y + Math.sin(e.aim) * 8, 0, 20, 0.5, { c: L[3] }); }
  }

  // ---------------------------------------------------------------- 打中：深灰的字碎掉。w = 武器代號、kind = 技能
  function onHit(kind, w, x, y, dir, dmg, fin, mine, onMe) {
    var X = FX(), S0 = Audio(), burst = w === PA.weaponConfig.mothW;
    if (burst) { ash(x, y, fin ? 8 : 4, fin ? 70 : 40); X.strike(dmg >= 30 ? 2 : 0, x, y, dir, mine, { onMe: onMe, every: 0.12, col: D[4] }); if (mine) X.shake(dmg >= 30 ? 4 : 1.2, 0.16); return; }
    words(x, y, kind ? 4 : 3, 60, dir, 0.9); X.blood(x, y, dir, Math.min(1.4, dmg / 26), false);
    if (S0) S0.play(kind ? 'hit' : 'mothhit', x, y, dmg, mine ? 0.9 : 0.5); X.strike(dmg >= 28 ? 1 : 0, x, y, dir, mine, { onMe: onMe, every: kind ? 0.2 : 0.5, soft: kind ? 0 : 1, col: kind === 'condole' ? D[4] : L[3] }); if (mine) X.shake(0.7 + dmg / 22, 0.1);
    RS.add('cone', { x: x, y: y, r: Math.min(30, 11 + dmg * 0.4), a: dir, half: 0.6, m: 'elegy', at: 0.05, t: 0.6 });
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onShot(id, wi, x, y, a, t, ctx) {
    var v = ctx.V(id); v.bsSh = t; if (ctx.quiet) return; words(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 2, 26, a, 0.8); if (Audio()) Audio().play('dirge', x, y, undefined, id === ctx.me ? 0.8 : 0.55);
  }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio(), q = ctx.quiet, i, n, a, r;
    if (KINDS[ck.kind] === 2) return VS.onSkill(e, ph, ck, t, ctx);
    if (ck.kind === 'condole') {
      if (ph !== 1) return true; v.bsCa = t; if (q) return true; shot('pit', e[6], e[7], e[3], { r: e[8] }); n = low() ? 8 : 16;
      for (i = 0; i < n; i++) { a = i / n * TAU + rnd(-0.1, 0.1); r = e[8] * rnd(0.9, 1.15); moth(e[6] + Math.cos(a) * r, e[7] + Math.sin(a) * r, 0, 0, e[3] + 0.05, { k: 1, home: [e[6], e[7]], pull: r / Math.max(0.1, e[3]) * 1.25, tiny: i & 1, z: 0.5 }); }
      if (S0) S0.play('blackswarm', e[6], e[7], undefined, me ? 1 : 0.7); return true;
    }
    if (ck.kind === 'lament') {
      if (ph !== 1) return true; v.bsCa = t; if (q || !p) return true; n = low() ? 12 : 26;
      for (i = 0; i < n; i++) { a = e[6] + (i / (n - 1) - 0.5) * e[8] * Math.PI / 180 + rnd(-0.05, 0.05); r = e[7] * rnd(0.72, 1.02); moth(p.x + Math.cos(a) * 10, p.y + Math.sin(a) * 10, Math.cos(a) * r * 3.1, Math.sin(a) * r * 3.1, rnd(0.5, 0.85), { k: 0, tiny: i % 3 === 0, drag: 3.1, wait: (i % 4) * 0.03 }); }
      if (S0) S0.play('whiteswarm', p.x, p.y, undefined, me ? 1 : 0.7); RS.add('fan', { x: p.x, y: p.y, r: e[7] * 0.9, a: e[6], half: e[8] * Math.PI / 360, m: 'elegy', dim: 1.6, at: 0.3, t: 0.8 }); return true;
    }
    // 輓歌、無盡悲嘆
    if (ph === 5) { if (me) H.toast(ck.name + '：吟唱 1 秒', ck.color); if (!q && p && S0) S0.play('keen', p.x, p.y, undefined, me ? 1 : 0.85); }
    else if (ph === 8) { v.bsN = 0; if (H.banner && (me || p)) H.banner(ck.endless.name, ck.endless.en, ctx.charOfId(id), true, me); if (!q && p) { swarm(p.x, p.y, 26, 150, 1.5, { up: 12 }); swarm(p.x, p.y, 20, 120, 1.7, { k: 1, up: 12 }); if (S0) S0.play('keen', p.x, p.y, undefined, 1); } }
    else if (ph === 4) { if (me) H.toast(e[3] ? '停下來了' : ck.name + ' 被打斷了', '#c9c6d2'); if (!q && p && S0) S0.play('phmiss', p.x, p.y, undefined, me ? 0.8 : 0.4); }
    else if (ph === 2 && e[6]) { if (me) H.toast(ck.endless.name + ' 被打斷了', '#c9c6d2'); if (!q && p) swarm(p.x, p.y, 10, 90, 1.1, { k: 2, up: -30 }); }
    return true;
  }
  var ILL = ['移速 −25%', '視野變暗', '流血', '攻速 −15%', '受到的治療減半', '不能舉盾'];
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, id = e[1], me = id === ctx.me, H = ctx.HUD, p, i, n, by = e[2] === ctx.me, st;
    switch (e[0]) {
      case 'vst': case 'vhy': VS.onEvent(e, t, ctx); return;
      case 'vma': if (q) return; p = ctx.entOf(id); if (!p) return; i = e[3] === 2 ? 1 : 0; n = SPOT[((e[4] - 1) * 2 + i) % 10]; moth(p.x + rnd(-16, 16), p.y - 18, 0, 0, 0.22, { k: i, home: [p.x + n[0], p.y + n[1]], pull: 110, z: 0.6 }); if (S0 && (me || by) && t - (landed.t || 0) > 0.05) { landed.t = t; S0.play('mothland', p.x, p.y, e[4], me || by ? 0.7 : 0.3); } if (me && e[4] === 3) H.toast(i ? '身上的死蝶快滿了：離隊友遠一點' : '身上的生蝶快滿了', i ? D[4] : L[3]); return;
      case 'vml':                                         // 生蝶一起飛起來
        if (me) H.toast(e[5] ? '哀傷：受到的傷害 +10%' : '生蝶一起飛了起來：混亂', L[3]); if (q) return; for (i = 0; i < 9; i++) moth(e[3] + rnd(-8, 8), e[4] + rnd(-8, 4), rnd(-46, 46), rnd(-30, -4), rnd(0.8, 1.4), { k: 0, up: 46, tiny: i % 3 === 0 }); X.ring(e[3], e[4], 4, 24, 0.3, L[4]); X.ring(e[3], e[4], 2, 15, 0.24, L[2]);
        if (S0) S0.play('mothbloom', e[3], e[4], undefined, me || by ? 1 : 0.6); RS.add('ring', { x: e[3], y: e[4], r: 17, th: 5, m: 'elegy', at: 0.12, t: 0.8 }); return;
      case 'vmd':                                         // 死蝶燒成灰燼炸開，往四周飛出去
        if (q) return; n = her().moths.spread; swarm(e[3], e[4], 12, n * 3.4, 0.42, { k: 1, burn: 1, drag: 2.4 }); ash(e[3], e[4], 16, 120); X.ring(e[3], e[4], 6, n, 0.28, D[3]); X.ring(e[3], e[4], 3, n * 0.55, 0.22, D[4]);
        if (S0) S0.play('mothburst', e[3], e[4], e[5], me || by ? 1 : 0.65); if (by) X.shake(3 + Math.min(3, e[5]), 0.18); RS.add('burst', { x: e[3], y: e[4], r: 30, m: 'elegy', at: 0.2, t: 1.4 }); RS.mark('scorch', { x: e[3], y: e[4] + 3, r: 14, m: 'elegy', t: 3 }); return;
      case 'vmi': if (me && (e[4] > 1.2 || t - (landed.ill || -9) > 1.2)) { landed.ill = t; H.toast(ILL[e[3]] + (e.length > 5 ? '、' + ILL[e[5]] : '') + '（' + e[4] + ' 秒）', '#b3a9d2'); } return;      // 普攻的每一發都附：不要一直跳
      case 'vcd':
        if (q) return; n = e[4]; swarm(e[2], e[3], 28, n * 3.2, 0.62, { k: 1, drag: 2.6 }); ash(e[2], e[3], 18, 110); X.ring(e[2], e[3], 6, n, 0.26, D[4]); X.ring(e[2], e[3], 4, n * 0.7, 0.22, D[2]); st = e[6] || NONE;
        for (i = 0; i + 1 < st.length; i += 2) { swarm(st[i], st[i + 1], 9, 80, 1, { k: 1, up: 34 }); X.ring(st[i], st[i + 1], 3, 18, 0.34, '#ffffff'); if (S0 && !i) S0.play('mothbloom', st[i], st[i + 1], undefined, 0.5); }      // 亡者身上湧出來的
        if (S0) S0.play('mothburst', e[2], e[3], 0, me ? 0.9 : 0.6); RS.add('burst', { x: e[2], y: e[3], r: n * 0.85, m: 'elegy', at: 0.24, t: 1.2 }); return;
      case 'vsp': if (q) return; i = e[6] === 5 ? 1 : 0; X.ring(e[2], e[3], 4, e[4], 0.2, K[4]); X.ring(e[2], e[3], 2, e[4] * 0.6, 0.16, i ? D[4] : L[3]); words(e[2], e[3], 9, 130); swarm(e[2], e[3], 4, e[4] * 4, 0.34, { k: i, burn: i, drag: 3 }); if (S0) S0.play('mothhit', e[2], e[3], undefined, by || me ? 0.6 : 0.35); RS.add('ring', { x: e[2], y: e[3], r: e[4] * 0.8, th: 5, m: 'elegy', at: 0.12, t: 0.5 }); return;      // 普攻在落點炸開（V0.53）
      case 'vkw':
        if (q) return; n = e[6]; shot('wave', e[2], e[3], e[5] ? 0.6 : 0.72, { r: e[4], n: e[5] === 1 ? 3 : 5, c: L[4], c2: e[5] ? D[4] : L[2] }); swarm(e[2], e[3], e[5] === 1 ? 16 : 28, e[4] * 1.9, 1, { drag: 1.5 }); swarm(e[2], e[3], e[5] === 1 ? 12 : 18, e[4] * 1.7, 1, { k: 1, drag: 1.5 }); words(e[2], e[3], 14, e[4] * 1.4);
        if (S0) S0.play('wail', e[2], e[3], e[5] ? n : 1, me ? 1 : 0.9); X.shake((e[5] === 1 ? 2.5 : 5) * (me || nearMe(e[2], e[3], e[4] + 60) ? 1 : 0.4), 0.3); RS.add('ring', { x: e[2], y: e[3], r: e[4] * 0.92, th: 8, m: 'elegy', at: 0.4, t: 1.1 }); return;
      case 'vtr':
        p = her().tears; st = C.tearMods(her(), e[2]).stage;
        if (me && e[3] > 0) { if (e[4]) H.toast(p.stages[st].name + '\n' + p.stages[st].note, '#cfe4f8', 'tier'); if (S0) S0.play(e[4] ? 'elegypage' : 'teardrop', undefined, undefined, undefined, 0.9); }
        else if (!me && e[4] && e[3] > 0 && st === 3) H.toast(ctx.nameOf(id) + ' 的輓歌寫完了', D[4]);
        if (q) return; p = ctx.entOf(id); if (p && e[3] > 0) { moth(e[5], e[6], 0, 0, 0.9, { k: 0, home: [p.x, p.y - 8], pull: 170 }); if (e[4]) { swarm(p.x, p.y, 18, 110, 1.3, { up: 16 }); swarm(p.x, p.y, 12, 90, 1.4, { k: 1, up: 16 }); X.ring(p.x, p.y, 6, 44, 0.45, L[4]); } } return;
    }
  }
  function nearMe(x, y, r) { var m = Net().mine; return !!m && Math.hypot(m[1] - x, m[2] - y) < r; }

  // ---------------------------------------------------------------- 倒下：四格逐格播完，停一下，從邊緣開始散成蝴蝶
  function corpse(g, c, now, ch) {
    if (!ch || !ch.banshee) return false; g.globalAlpha = 1;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, a / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p = MD.pick({ fall: a, tier: c.tear || 0 }), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f, X, Y;
    if (a < 5) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((a - 5) / 0.13); if (f > 11) return true; if (c.bsF !== f) { c.bsF = f; for (X = 0; X < 2; X++) moth(c.x + rnd(-13, 13), c.y + rnd(-11, 11), rnd(-20, 20), rnd(-24, -6), rnd(1, 1.8), { k: (f + X) & 1, up: 22, tiny: f % 3 === 0 }); }
    g.drawImage(img('go' + dir + ',' + p + ',' + f, n, n, function (gg) { gg.drawImage(ch.sheet, p * n, dir * n, n, n, 0, 0, n, n); for (Y = 0; Y < n; Y += 2) for (X = 0; X < n; X += 2) { var r = Math.hypot(X - n / 2, Y - n / 2) / 22; if (hash(X, Y) * 0.6 + (1 - r) * 0.5 < (f + 1) / 11) gg.clearRect(X, Y, 2, 2); } }), x, y); return true;
  }

  // ---------------------------------------------------------------- HUD 要的東西。沒有這些欄位 = 0
  function hudOf(mm) {
    var b = mm && mm.bn, m = mothsOn(Net().myId), c = her().tears; if (!b && !m && !(mm && (mm.eb || mm.gr || mm.bx))) return null;
    return { on: !!b, verso: VS.hudOf(mm), need: b ? Math.max(0, (her().sets.lockTears || 0) - b[0]) : 0, tears: b ? b[0] : 0, bursts: b ? b[1] : 0, horde: b ? b[2] : 0, next: b ? b[3] : 0, left: b ? b[4] : 0, stage: b ? C.tearMods(her(), b[0]).stage : 0, endless: !!b && b[0] >= c.max, life: m ? m[1] : 0, death: m ? m[2] : 0, lifeT: m ? m[3] : 0, deathT: m ? m[4] : 0, no: mm.eb ? mm.eb[0] : 0, half: mm.eb ? mm.eb[1] : 0, grief: mm.gr || 0 };
  }
  // 翻面（X）：紙頁翻過去，字散開
  function onSwap(id, p, back, t, ctx) { words(p.x, p.y - 6, 14, 100); swarm(p.x, p.y - 4, 8, 90, 0.8, { k: back ? 1 : 0, up: 10 }); FX().ring(p.x, p.y, back ? 20 : 4, back ? 4 : 20, 0.25, back ? '#7fd4ea' : L[3]); if (Audio()) Audio().play('elegypage', p.x, p.y, undefined, id === ctx.me ? 0.8 : 0.4); }
  function reset() { VS.reset(); moths.length = 0; bits.length = 0; shots.length = 0; dark = 0; }

  function guard(name, fn, dflt, draws) { return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[女妖] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  var api = { KINDS: KINDS, isMine: isMine, isBanshee: isBanshee, lift: lift, mothImg: mothImg, tierOf: tierOf, debug: { calls: calls, errors: errSeen, get moths() { return moths.length; }, get bits() { return bits.length; }, get shots() { return shots.length; }, get made() { return made; }, get dark() { return dark; } } };
  api.pose = guard('pose', pose, -1); api.marked = guard('marked', marked, false); api.under = guard('under', under, undefined, true); api.over = guard('over', over, undefined, true); api.bullet = guard('bullet', bullet, undefined, true); api.drawBloom = guard('drawBloom', drawBloom, undefined, true); api.drawGround = guard('drawGround', drawGround, undefined, true); api.drawTop = guard('drawTop', drawTop, undefined, true); api.drawScreen = guard('drawScreen', drawScreen, undefined, true);
  api.update = guard('update', update); api.ambient = guard('ambient', ambient); api.onHit = guard('onHit', onHit); api.onShot = guard('onShot', onShot); api.onSkill = guard('onSkill', onSkill, true); api.onEvent = guard('onEvent', onEvent); api.corpse = guard('corpse', corpse, false, true); api.hudOf = guard('hudOf', hudOf, null); api.onSwap = guard('onSwap', onSwap); api.overlay = guard('overlay', VS.overlay, undefined, true); api.reset = reset; api.now = 0;
  PA.Elegy = api;
})();
