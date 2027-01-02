/*
 * PIXEL ARENA - 角色「傷害控制」的畫面（V0.71）：姿勢、消防斧與匕首、糾正的電弧、處決的殘影、緊急醫療、免疫的提示、倒下
 *
 * 伺服器的事件、快照格式寫在 server/minilove.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/coif.js（PA.Coif；沒有那個檔也不會出錯，只是沒有專屬姿勢）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Minilove（找「V0.71」）：
 *   render.js   tallPose → pose()；liftOf → lift()；drawPlayer → under() / over()；畫屍體 → corpse()；render() → drawTop()
 *   game.js     cs 事件 → onSkill()；M 開頭的事件 → onEvent()；命中 → onHit()；揮擊的弧 → swing()；匕首出手 → onShot()；updateVis() → ambient()；frameBody() → update()；HUD → hudOf()；resetWorld → reset()
 *   effects.js  子彈 → knife()
 *
 * 畫法：會動的東西逐格重畫（電弧每一格重新算折線、殘影每一下換一個姿勢、刀光分四格），不平移、縮放、淡掉同一張圖。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Coif, RS = PA.Residue;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [], KINDS = { rectify: 1, purge: 1, medkit: 1 }, D2R = Math.PI / 180;
  // 顏色：Z 電弧（亮 → 暗）、K 鋼、F 火（亮 → 暗）、H 醫療（亮 → 暗）、R 斧柄的紅
  var Z = ['#ffffff', '#c8f0ff', '#6fd0ff', '#2f7fd6', '#173a78'], K = ['#ffffff', '#d8dfe8', '#9aa6b8', '#5a6478'], F = ['#fff0b0', '#ffb24a', '#ff6a2c', '#8c2a18'], H = ['#ffffff', '#c9ffd8', '#6fe08f', '#2f7d4c'], R = ['#ff8a80', '#e5484d', '#c8312b', '#6e1a1c'];
  var errSeen = {}, calls = {}, bits = [], shots = [], ghosts = [], MAX = 220;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isAgent(c) { return !!c && !!c.look && c.look.head === 'coif'; }
  function mineW(w) { return !!w && (w.id === 'redaxe' || w.id === 'secknife' || w.id === 'axefire'); }
  function px(g, x, y, s) { g.fillRect(Math.round(x), Math.round(y), s || 1, s || 1); }
  function aided(id) { var l = Net().aid || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i][1]; return 0; }

  // ---------------------------------------------------------------- 姿勢
  function pose(e, v, now) {
    if (!MD) return -1; var P = MD.POSE, w = WP[e.w], kn = !!(w && w.knife), t = now + (v.idle || 0), a, mv;
    if (v.moving) v.dcMv = now; mv = v.dcMv !== undefined && now - v.dcMv >= 0 && now - v.dcMv < 0.09;
    if (e.act === ACT.PURGE) { if (v.dcE === undefined) v.dcE = now; return P.EXEC + Math.max(0, chop(now - v.dcE)) % 8; }
    a = now - (v.dcZ === undefined ? -9 : v.dcZ); if (a >= 0 && a < 0.36) return P.SHOCK + (a < 0.05 ? 0 : a < 0.24 ? 1 : 2);
    if (e.act === ACT.MEDIC) { if (v.dcM0 === undefined || now - v.dcM0 > 1.5) v.dcM0 = now; a = now - v.dcM0; return P.MEND + (a < 0.12 ? 0 : a < 0.27 ? 1 : 2); }
    a = now - (v.dcM === undefined ? -9 : v.dcM); if (a >= 0 && a < 0.22) return P.MEND + 3;
    if (kn) {
      a = now - (v.shotT === undefined ? -9 : v.shotT); if (a >= 0 && a < 0.3) return P.THROW + (a < 0.04 ? 0 : a < 0.15 ? 1 : 2);
      return mv ? P.KMOVE + Math.floor(t * 7.4) % 6 : P.KIDLE + Math.floor(t * 2.1) % 4;
    }
    a = now - v.swingT; if (a >= 0 && a < 0.72 && WP[v.swingW] && WP[v.swingW].burn) return P.SLASH + (a < 0.2 ? 0 : a < 0.29 ? 1 : a < 0.38 ? 2 : a < 0.54 ? 3 : 4);
    return mv ? P.MOVE + Math.floor(t * 7.4) % 6 : P.IDLE + Math.floor(t * 2.1) % 4;
  }
  // 處決：第幾個半下（偶數 = 舉起來、奇數 = 砍到）。十二下，第一下 0.14 秒砍到，之後每 0.116 秒一下
  function chop(a) { return Math.floor((a - 0.14) / 0.1164 * 2 + 1 + 1e-6); }
  function lift() { return MD ? MD.LIFT : 8; }
  function marked(e, ch) { return !!(ch && ch.coif) || (e.alive !== false && aided(e.id) > 0); }
  function infoOf(ch, dir, p) { return ch && ch.info && ch.info[dir] ? ch.info[dir][p] : null; }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: K, s: 1, g: 0, drag: 2.4, k: 0 }, i; for (i in o) b[i] = o[i]; if (b.wait) b.t = -b.wait; bits.push(b); }
  function sparks(x, y, n, speed, dur, o, dir, spread) { if (low()) n = Math.ceil(n * 0.5); for (var i = 0; i < n; i++) { var a = dir === undefined ? rnd(0, TAU) : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x + Math.cos(a) * 2, y + Math.sin(a) * 2, Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.6, 1), o); } }
  function shot(k, x, y, dur, o) { if (shots.length > 70) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur, a: 0, r: 0, seed: (Math.random() * 999) | 0 }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  // 一條折線電弧：每一格（seed + 第幾格）重新折一次
  function zigzag(g, x0, y0, x1, y1, seed, amp, col, sz) {
    var d = Math.hypot(x1 - x0, y1 - y0) || 1, n = Math.max(2, Math.round(d / 7)), nx = -(y1 - y0) / d, ny = (x1 - x0) / d, i, k, px0 = x0, py0 = y0, x, y, j, m, o; g.fillStyle = col;
    for (i = 1; i <= n; i++) { k = i / n; o = i === n ? 0 : (hash(seed, i) - 0.5) * 2 * amp; x = x0 + (x1 - x0) * k + nx * o; y = y0 + (y1 - y0) * k + ny * o; m = Math.max(1, Math.ceil(Math.max(Math.abs(x - px0), Math.abs(y - py0)))); for (j = 0; j <= m; j++) px(g, px0 + (x - px0) * j / m, py0 + (y - py0) * j / m, sz); px0 = x; py0 = y; }
  }
  // 眼睛：老大哥看著（fr 0 ~ 3：張開、睜大、瞇、閉上）
  var EYE = [['...www...', '.ww.b.ww.', '...www...'], ['..wwwww..', '.w..b..w.', 'w..bkb..w', '.w..b..w.', '..wwwww..'], ['.wwwwwww.', 'w..bkb..w', '.wwwwwww.'], ['.........', 'wwwwwwwww', '.........']];
  function eye(g, x, y, fr, col) { var l = EYE[fr], i, j, c; for (j = 0; j < l.length; j++) for (i = 0; i < l[j].length; i++) { c = l[j][i]; if (c === '.') continue; g.fillStyle = c === 'w' ? col : c === 'b' ? Z[2] : '#10131c'; g.fillRect(Math.round(x) - 4 + i, Math.round(y) - (l.length >> 1) + j, 1, 1); } }
  function cross(g, x, y, s, a, b) { g.fillStyle = a; g.fillRect(x - s, y - s * 3 + s, s * 2 + 1, s * 4 + 1); g.fillRect(x - s * 2, y - s + s, s * 4 + 1, s * 2); g.fillStyle = b; g.fillRect(x, y, 1, 1); }

  var DRAW = {
    // 糾正：從出發點閃到身邊的一道電
    bolt: function (g, s, fr) { zigzag(g, s.x, s.y, s.x1, s.y1, s.seed + fr * 17, 7 - fr, Z[Math.min(3, fr + 1)], fr < 2 ? 2 : 1); if (fr < 3) zigzag(g, s.x, s.y, s.x1, s.y1, s.seed + fr * 31 + 5, 11, Z[Math.min(4, fr + 2)], 1); if (fr < 2) zigzag(g, s.x, s.y, s.x1, s.y1, s.seed + fr * 17, 7 - fr, Z[0], 1); },
    // 電在人身上亂竄：一格一格換位置
    zap: function (g, s, fr) { for (var i = 0; i < 5 - fr; i++) { var a = hash(s.seed + i, fr + s.n) * TAU, r = 5 + hash(i, s.seed + fr) * 12, b = a + 0.9 + hash(s.seed, i + fr); zigzag(g, s.x + Math.cos(a) * 3, s.y + Math.sin(a) * 3, s.x + Math.cos(b) * r, s.y + Math.sin(b) * r, s.seed + i * 7 + fr * 3, 4, Z[Math.min(3, 1 + (i & 1) + (fr > 2 ? 1 : 0))], 1); } },
    // 接觸的那一下：十字閃光
    flash: function (g, s, fr) { var r = [9, 13, 8, 3][fr], i; g.fillStyle = Z[fr === 0 ? 0 : fr]; for (i = -r; i <= r; i++) { px(g, s.x + i, s.y, 1); px(g, s.x, s.y + i, 1); } if (fr < 2) { g.fillStyle = Z[0]; g.fillRect(s.x - 2, s.y - 2, 5, 5); } },
    // 斧頭劈過去的一刀（四格：細、滿、碎、只剩尾巴）
    cut: function (g, s, fr) {
      var n = 26, i, a0 = s.a - s.half * s.dir, sw = s.half * 2 * s.dir, k, th, a, j, from = [0.35, 0, 0.25, 0.6][fr], to = [0.9, 1, 1, 1][fr];
      for (i = 0; i <= n; i++) { k = i / n; if (k < from || k > to || (fr > 1 && hash(i, s.seed) < (fr - 1) * 0.35)) continue; a = a0 + sw * k; th = Math.round(Math.sin(Math.min(1, k * 1.1) * Math.PI) * s.th * (fr === 0 ? 0.5 : fr === 1 ? 1 : 0.6)); for (j = 0; j <= th; j++) { g.fillStyle = j === th || j === 0 ? K[Math.min(3, fr + (j ? 0 : 2))] : s.hot && j < 2 ? R[Math.min(3, fr + 1)] : K[Math.min(3, fr + 1)]; px(g, s.x + Math.cos(a) * (s.r - j), s.y + Math.sin(a) * (s.r - j), 1); } }
    },
    eye: function (g, s, fr) { eye(g, s.x, s.y, [0, 1, 2, 3][fr], s.c || '#eef2f8'); },
    // 醫療包打開：一圈小十字往外
    mend: function (g, s, fr) { for (var i = 0; i < 6; i++) { var a = i * TAU / 6 + s.seed, r = [5, 10, 14, 17][fr]; if (fr === 3 && i & 1) continue; cross(g, Math.round(s.x + Math.cos(a) * r), Math.round(s.y + Math.sin(a) * r), fr === 1 ? 1 : fr === 2 && i & 1 ? 1 : 0, H[Math.min(3, fr + (fr ? 0 : 1))], H[0]); } var q = [3, 2, 1, 0][fr]; if (q) cross(g, s.x, s.y - 2, q, fr ? H[1] : H[0], '#e5484d'); },
    // 遞過去的醫療包
    pack: function (g, s, fr) { var k = (fr + 1) / 4, x = Math.round(s.x + (s.x1 - s.x) * k), y = Math.round(s.y + (s.y1 - s.y) * k - Math.sin(k * Math.PI) * 9); g.fillStyle = '#14121c'; g.fillRect(x - 4, y - 3, 9, 7); g.fillStyle = '#f2f1ec'; g.fillRect(x - 3, y - 2, 7, 5); g.fillStyle = '#d8312b'; if (fr & 1) { g.fillRect(x, y - 2, 1, 5); g.fillRect(x - 2, y, 5, 1); } else { g.fillRect(x - 1, y - 1, 3, 3); } }
  };
  function drawTop(g, cam, now, ents) {
    var i, j, s, m; g.globalAlpha = 1;
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.t < 0 || !DRAW[s.k] || !seen(s.x, s.y, 130)) continue; if (s.who) for (j = 0; ents && j < ents.length; j++) if (ents[j].id === s.who) { s.x = Math.round(ents[j].x); s.y = Math.round(ents[j].y) + (s.up || 0); } DRAW[s.k](g, s, Math.min(3, Math.floor(s.t / s.dur * 4))); }
    for (i = 0; i < bits.length; i++) { m = bits[i]; if (m.t < 0) continue; g.fillStyle = m.c[Math.min(m.c.length - 1, Math.floor(m.t / m.dur * m.c.length))]; if (m.k === 1) { var x = Math.round(m.x), y = Math.round(m.y); g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); } else g.fillRect(Math.round(m.x), Math.round(m.y), m.s, m.s); }
  }
  function update(dt) {
    var i, m; if (dt <= 0) return;
    for (i = bits.length - 1; i >= 0; i--) { m = bits[i]; m.t += dt; if (m.t >= m.dur) { bits.splice(i, 1); continue; } if (m.t < 0) continue; m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-m.drag * dt); m.vy = m.vy * Math.exp(-m.drag * dt) + m.g * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    for (i = ghosts.length - 1; i >= 0; i--) { ghosts[i].t += dt; if (ghosts[i].t >= ghosts[i].dur) ghosts.splice(i, 1); }
  }

  // ---------------------------------------------------------------- 身上的
  // 處決的殘影：畫在人的底下，每一個都是那一下的姿勢，三格越來越碎
  function under(g, e) {
    if (!ghosts.length || !isAgent(C.at(e.ch || 0))) return; var i, u, n, f, X, Y;
    for (i = 0; i < ghosts.length; i++) {
      u = ghosts[i]; if (u.id !== e.id) continue; n = u.ch.cell; f = Math.min(2, Math.floor(u.t / u.dur * 3)); g.globalAlpha = [0.6, 0.45, 0.3][f];
      if (f === 0) g.drawImage(u.ch.dark, u.p * n, u.d * n, n, n, Math.round(u.x) - u.ch.ax, Math.round(u.y) - u.ch.ay, n, n);
      else for (Y = 0; Y < n; Y += 3) for (X = 0; X < n; X += 3) if (hash(X + u.seed, Y) > f * 0.34) g.drawImage(u.ch.dark, u.p * n + X, u.d * n + Y, 3, 3, Math.round(u.x) - u.ch.ax + X, Math.round(u.y) - u.ch.ay + Y, 3, 3);
    }
    g.globalAlpha = 1;
  }
  function over(g, e, v, now, x, y, ch, p, dir) {
    var left = aided(e.id), i, a, n, I;
    if (left > 0) for (i = 0; i < 3; i++) {                // 持續回復：三個小十字輪流從腳邊往上冒，一秒一輪
      n = Math.floor((now * 1.0 + i / 3) % 1 * 6); a = i * 2.1 + Math.floor(now + i / 3) * 1.3; if (n > 4) continue;
      cross(g, Math.round(x + Math.cos(a) * 10), Math.round(y + Math.sin(a) * 7 - n * 3), n === 1 || n === 2 ? 1 : 0, H[Math.min(3, n < 3 ? 1 : n - 1)], H[0]);
    }
    if (!ch || !ch.coif) return;
    I = infoOf(ch, dir, p); if (!I) return; var S0 = I.shock, sx = S0 ? x - ch.ax + S0[0] : 0, sy = S0 ? y - ch.ay + S0[1] : 0, P = MD.POSE;
    if (S0 && p >= P.SHOCK && p < P.SHOCK + 3) { var f = Math.floor(now * 24); for (i = 0; i < 3; i++) zigzag(g, sx, sy, sx + Math.cos(e.aim + (hash(f, i) - 0.5) * 1.8) * 11, sy + Math.sin(e.aim + (hash(f, i) - 0.5) * 1.8) * 11, f * 5 + i, 3, Z[i], 1); }
    else if (S0 && Math.floor(now * 2 + e.id) % 5 === 0) { g.fillStyle = Z[1 + (Math.floor(now * 12) & 1)]; px(g, sx + (Math.floor(now * 12) & 1), sy - 1, 1); }      // 腰間的電擊器偶爾跳一下
  }
  // 平常就有的：處決每一下的殘影和刀光、裙襬掃過地面的灰
  function ambient(e, v, t, cdef) {
    if (!isAgent(cdef) || !e.alive) return;
    if (e.act === ACT.PURGE) {
      if (v.dcE === undefined) v.dcE = t; var n = chop(t - v.dcE); if (n !== v.dcN) { v.dcN = n; slice(e, v, n, t); }
    } else { v.dcN = -1; if (v.dcE !== undefined && t - v.dcE > 0.25) v.dcE = undefined; }
  }
  var CUTS = [[0.5, 1.15, 1], [-0.5, 1.15, -1], [0, 0.7, 1], [0.25, 1.35, -1]];      // [角度偏多少, 掃多寬, 往哪邊]
  function slice(e, v, n, t) {
    var ch = PA.Sprites && PA.Sprites.char ? PA.Sprites.char((e.id - 1) % 16, e.ch) : null, d = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8, me = !!e.me, k = CUTS[(n >> 1) % 4], i;
    if (ch && ch.coif && ch.dark && ghosts.length < (low() ? 8 : 26)) for (i = 0; i < (low() ? 1 : 2); i++) ghosts.push({ id: e.id, ch: ch, p: MD.POSE.EXEC + ((n + i * 3) % 8 + 8) % 8, d: (d + (i ? (n & 2 ? 1 : 7) : 0)) % 8, x: e.x + rnd(-11, 11), y: e.y + rnd(-9, 9), t: 0, dur: rnd(0.12, 0.2), seed: (Math.random() * 99) | 0 });
    if (!(n & 1) || n < 0) return;
    var x = e.x + Math.cos(e.aim) * 4, y = e.y + Math.sin(e.aim) * 4;
    shot('cut', x, y, 0.17, { a: e.aim + k[0] + rnd(-0.25, 0.25), half: k[1], dir: k[2], r: rnd(22, 30), th: 6, hot: 1 }); shot('cut', x, y, 0.13, { a: e.aim - k[0] + rnd(-0.5, 0.5), half: 0.8, dir: -k[2], r: rnd(16, 24), th: 3, hot: 0 });
    if (Audio()) Audio().play('dcchop', e.x, e.y, n >> 1, me ? 1 : 0.7); if (me) FX().shake(2.4, 0.08);
  }

  // ---------------------------------------------------------------- 武器
  function swing(e, v, r, follow) {
    var X = FX(), w = WP[v.swingW], half = w.arc * D2R / 2, p = follow ? follow() || e : e;
    X.arc(follow, e.aim - half, e.aim + half, r + 1, w.active + 0.12, w.arcColor || K[1], 5, { th: 6, t: 0.5 }); shot('cut', Math.round(p.x), Math.round(p.y), 0.24, { a: e.aim, half: half * 1.1, dir: 1, r: r + 6, th: 7, hot: 1 });
    for (var i = 0; i < 7; i++) { var a = e.aim - half + half * 2 * i / 6; bit(p.x + Math.cos(a) * (r + 2), p.y + Math.sin(a) * (r + 2), Math.cos(a + 1.2) * rnd(20, 60), Math.sin(a + 1.2) * rnd(20, 60) - 14, rnd(0.25, 0.5), { c: F }); }
  }
  function onShot(id, x, y, a, ctx) { if (Audio()) Audio().play('shot', x, y, PA.weaponConfig.index.secknife, id === ctx.me ? 1 : 0.65); sparks(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 2, 40, 0.16, { c: K }, a, 0.5); }
  // 飛行中的匕首：一邊飛一邊翻，四個角度輪流（看飛了多遠）
  function knife(g, b) {
    var f = Math.floor(b.dist / 9) % 4, a = Math.atan2(b.uy, b.ux) + f * Math.PI / 4 * (b.id & 1 ? 1 : -1), ux = Math.cos(a), uy = Math.sin(a), i, x, y;
    for (i = -4; i <= 4; i++) { x = Math.round(b.x + ux * i); y = Math.round(b.y + uy * i); g.fillStyle = i < -1 ? '#2a2c36' : i === -1 ? '#5a6478' : i === 4 ? '#ffffff' : K[1]; g.fillRect(x, y, 1, 1); if (i > -1 && i < 3) { g.fillStyle = K[2]; g.fillRect(Math.round(b.x + ux * i - uy), Math.round(b.y + uy * i + ux), 1, 1); } }
    g.fillStyle = 'rgba(216,223,232,0.35)'; for (i = 6; i < 15; i += 3) px(g, b.x - b.ux * i, b.y - b.uy * i, 1);
  }
  // kind = 技能（'' = 武器）
  function onHit(kind, w, x, y, dir, dmg, fin, mine, onMe) {
    var X = FX(), S0 = Audio(), big = mine || onMe, W0 = WP[w];
    if (kind === 'rectify') return;                        // 電擊沒有傷害：畫面在 cs 事件
    if (kind === 'purge') { X.blood(x, y, dir + rnd(-1, 1), 1.1, false); sparks(x, y, 4, 120, 0.25, { c: K }); if (S0) S0.play('melee', x, y, PA.weaponConfig.index.redaxe, big ? 0.55 : 0.35); if (big) { X.hitstop(0.012); X.shake(2.6, 0.1); } return; }
    if (W0 && W0.id === 'axefire') { for (var i = 0; i < 3; i++) bit(x + rnd(-5, 5), y + rnd(-4, 4), rnd(-10, 10), rnd(-45, -20), rnd(0.3, 0.55), { c: F, s: i ? 1 : 2 }); return; }
    if (W0 && W0.knife) { X.blood(x, y, dir, 0.7, false); sparks(x, y, 3, 90, 0.2, { c: K }, dir + Math.PI, 0.8); if (S0) S0.play('dcstick', x, y, undefined, big ? 0.9 : 0.5); X.strike(0, x, y, dir, mine, { onMe: onMe, every: 0.45 }); return; }
    X.blood(x, y, dir, Math.min(2.4, dmg / 22), true); X.impact(x, y, dir, 1.3); sparks(x, y, 9, 130, 0.45, { c: F, g: 40 }, dir, 1); if (S0) S0.play('melee', x, y, w, big ? 1 : 0.65); X.strike(2, x, y, dir, mine, { onMe: onMe, every: 1.2, col: F[0] }); if (big) { X.hitstop(0.08); X.shake(5, 0.2); }
  }

  // ---------------------------------------------------------------- 事件
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), Hd = ctx.HUD, S0 = Audio(), X = FX(), q = ctx.quiet, tv, tp, i;
    if (ck.kind === 'rectify') {
      if (ph === 6) { if (me) { Hd.toast('準心附近沒有搆得到的敵人', '#aab4c4'); if (S0 && !q) S0.play('dry'); } return true; }
      if (ph !== 1) return true; v.dcZ = t; v.has = false; tv = ctx.V(e[3]); tp = ctx.entOf(e[3]);
      if (e[3] === ctx.me) { Hd.toast(e[10] ? '被電擊，動不了' : ctx.nameOf(id) + ' 閃到你身邊', Z[2]); X.shake(6, 0.35); } else if (me) { Hd.toast(e[10] ? ck.name : ck.name + '：他不會被暈眩', Z[2]); X.shake(3, 0.16); }
      if (q) return true; var x0 = e[6], y0 = e[7], x1 = e[8], y1 = e[9], tx = tp ? tp.x : x1, ty = tp ? tp.y : y1;
      if (Math.hypot(x1 - x0, y1 - y0) > 6) { shot('bolt', x0, y0, 0.24, { x1: x1, y1: y1 }); for (i = 1; i < 6; i++) bit(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6, rnd(-25, 25), rnd(-25, 25), rnd(0.2, 0.45), { c: Z, wait: i * 0.015 }); X.dust(x0, y0 + 4, 5, 34); }
      shot('flash', Math.round((x1 + tx) / 2), Math.round((y1 + ty) / 2), 0.16); sparks((x1 + tx) / 2, (y1 + ty) / 2, 14, 150, 0.4, { c: Z });
      if (e[10]) for (i = 0; i < (low() ? 4 : 9); i++) shot('zap', Math.round(tx), Math.round(ty), 0.2, { who: e[3], n: i, t: -i * 0.16 }); else shot('zap', Math.round(tx), Math.round(ty), 0.2, { who: e[3], n: 0 });
      if (RS) RS.add('ring', { x: tx, y: ty, r: 15, th: 2, m: 'rune', at: 0.05, t: 0.5 }); if (S0) S0.play('dczap', x1, y1, undefined, me || e[3] === ctx.me ? 1 : 0.7);
      return true;
    }
    if (ck.kind === 'purge') {
      if (ph === 6) { if (me) Hd.toast('沒抓到人', '#aab4c4'); return true; }
      if (ph === 1) {
        v.dcE = t; v.dcN = -9; v.grabT = t; v.grabTarget = e[3]; tv = ctx.V(e[3]); tv.downBy = id; tp = ctx.entOf(e[3]); tv.downAng = p && tp ? Math.atan2(tp.y - p.y, tp.x - p.x) : p ? p.aim : 0;
        if (e[3] === ctx.me) { Hd.toast('被 ' + ctx.nameOf(id) + ' 抓住了', '#ff6b70'); X.shake(6, 0.3); } else if (me) Hd.toast(ck.name, R[1], 'tier');
        if (!q && p) { shot('eye', Math.round(p.x), Math.round(p.y) - 24, 0.9, { who: id, up: -24, c: '#ffffff' }); if (S0) S0.play('dcgrab', p.x, p.y, undefined, me || e[3] === ctx.me ? 1 : 0.7); X.ring(p.x, p.y, 26, 6, 0.2, R[1]); }
      } else if (ph === 2) { v.dcE = undefined; v.grabTarget = 0; tv = ctx.V(e[6]); if (tv && tv.downBy === id) tv.downBy = 0; if (!q && p) { X.dust(p.x, p.y + 4, 8, 44); if (RS) RS.mark('crack', { x: p.x + Math.cos(p.aim) * 15, y: p.y + Math.sin(p.aim) * 15 + 3, r: 9, n: 5, th: 2, m: 'stone', t: 5 }); } }
      return true;
    }
    // 緊急醫療
    if (ph === 0) { if (me) { Hd.toast('準心附近沒有搆得到的隊友', '#aab4c4'); if (S0) S0.play('dry'); } return true; }
    if (ph === 3) { v.dcM0 = t; v.dcM = undefined; if (!q && p && S0) S0.play('dcopen', p.x, p.y, undefined, me ? 1 : 0.6); if (e[3] === ctx.me) Hd.toast(ctx.nameOf(id) + ' 正在替你治療', H[2]); return true; }
    if (ph === 4) { v.dcM0 = undefined; if (me) Hd.toast(e[3] ? '被打斷了' : '他離開了', '#aab4c4'); return true; }
    if (ph === 1) { v.dcM = t; v.dcM0 = undefined; tp = ctx.entOf(e[3]); if (!q && p && tp) shot('pack', Math.round(p.x), Math.round(p.y) - 3, 0.16, { x1: tp.x, y1: tp.y }); }
    return true;
  }
  function onEvent(e, t, ctx) {
    var p, S0 = Audio(), me = e[1] === ctx.me;
    if (e[0] === 'Mim') { if (ctx.quiet) return; shot('eye', e[3], e[4] - 22, 0.5, { who: e[1], up: -22, c: e[2] === 2 ? F[1] : e[2] === 1 ? '#ffd84a' : '#eef2f8' }); if (me || Math.random() < 0.5) FX().number(e[3], e[4] - 18, '無效', '#eef2f8', 1); if (S0) S0.play('dcimm', e[3], e[4], undefined, me ? 0.8 : 0.45); return; }
    if (e[0] === 'Mhl') {
      if (me) ctx.HUD.toast('緊急醫療：' + (e[3] > 0 ? '+' + e[3] + '，' : '') + '接下來 10 秒持續回復', H[2]); if (ctx.quiet) return; p = ctx.entOf(e[1]); var x = Math.round(p ? p.x : e[4]), y = Math.round(p ? p.y : e[5]);
      shot('mend', x, y, 0.4, { who: e[1], t: -0.08 }); for (var i = 0; i < 8; i++) bit(x + rnd(-9, 9), y + rnd(-4, 8), rnd(-6, 6), rnd(-34, -14), rnd(0.5, 0.9), { c: H, k: 1, wait: 0.08 + i * 0.03 }); if (e[3] > 0) FX().number(x, y - 8, '+' + e[3], H[2], 1.3); if (S0) S0.play('dcheal', x, y, undefined, me || e[2] === ctx.me ? 1 : 0.6);
    }
  }

  // ---------------------------------------------------------------- 倒下：逐格跪下、側倒，斧頭掉在旁邊；5 秒後一塊一塊散掉
  function corpse(g, c, now, ch) {
    if (!MD || !ch || !ch.coif) return false; g.globalAlpha = 1;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, a / 0.3), sl = Math.min(5, c.push || 5) * k * (2 - k), p = MD.POSE.FALL + (a < 0.12 ? 0 : a < 0.28 ? 1 : a < 0.44 ? 2 : a < 0.62 ? 3 : 4), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f, X, Y;
    if (!c.dcT && a >= 0.44) { c.dcT = 1; FX().dust(c.x, c.y, 8, 40); if (Audio()) Audio().play('dcfall', c.x, c.y, undefined, 0.8); }
    if (a < 5) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((a - 5) / 0.13); if (f > 11) return true;
    for (Y = 0; Y < n; Y += 3) for (X = 0; X < n; X += 3) if (hash(X + 3, Y) > (f + 1) / 12) g.drawImage(ch.sheet, p * n + X, dir * n + Y, 3, 3, x + X, y + Y, 3, 3);
    return true;
  }

  // ---------------------------------------------------------------- HUD 要的東西：{ cast 施放了幾成（-1 = 沒有在施放）, aid 身上的持續回復還剩幾秒 }
  function hudOf(mm) { var l = aided(Net().myId); return l > 0 || (mm && mm.med) ? { cast: mm && mm.med ? Math.min(1, mm.med[0] / (mm.med[1] || 0.5)) : -1, aid: l } : null; }
  function reset() { bits.length = 0; shots.length = 0; ghosts.length = 0; }

  function guard(name, fn, dflt, draws) { return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[傷害控制] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  var api = { KINDS: KINDS, isMine: isMine, isAgent: isAgent, mineW: mineW, lift: lift, counts: function () { return { bits: bits.length, shots: shots.length, ghosts: ghosts.length, errors: Object.keys(errSeen), calls: calls }; } };
  api.pose = guard('pose', pose, -1); api.marked = guard('marked', marked, false); api.under = guard('under', under, undefined, true); api.over = guard('over', over, undefined, true); api.drawTop = guard('drawTop', drawTop, undefined, true);
  api.update = guard('update', update); api.ambient = guard('ambient', ambient); api.onHit = guard('onHit', onHit); api.swing = guard('swing', swing); api.onShot = guard('onShot', onShot); api.knife = guard('knife', knife); api.onSkill = guard('onSkill', onSkill, true); api.onEvent = guard('onEvent', onEvent);
  api.corpse = guard('corpse', corpse, false, true); api.hudOf = guard('hudOf', hudOf, null); api.reset = reset;
  PA.Minilove = api;
})();
